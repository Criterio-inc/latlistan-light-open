import { Server as SocketIOServer, Socket } from 'socket.io';
import { gameManager } from './gameManager';
import type { Game } from './game';
import type { GameState } from '../shared/types';
import { songsForThemes, startYearRangeFor, themeNames, themePoolSize } from './songBank';
import { THEMES } from '../shared/themes';
import { djLine } from './dj';

/**
 * Socket-hanterare. Orkestrerar; alla spelregler bor i server/game.ts.
 *
 * Rundans slut sker på ett enda ställe, concludeRound(), och kan utlösas av
 * fyra saker: sista spelaren svarar, en spelare kopplar från så att alla
 * kvarvarande är klara, svarstiden går ut, eller värden trycker "Avslöja nu".
 * Nästa runda startas av värden (efter DJ:n), av en reservklocka, eller av
 * värdens "Hoppa över låten".
 */

const ANSWER_TIME_MS = 60_000;      // från första svaret tills rundan avslöjas automatiskt
const FALLBACK_AFTER_DJ_MS = 30_000; // om värdens klient inte går vidare efter DJ:n
const FINISHED_CLEANUP_MS = 10 * 60_000;
const IDLE_CLEANUP_MS = 2 * 60 * 60_000;

const HOST_GRACE_MS = 5 * 60_000; // värdens webbläsare får fem minuter på sig att komma tillbaka

const answerTimers = new Map<string, NodeJS.Timeout>();
const fallbackTimers = new Map<string, NodeJS.Timeout>();
const hostGraceTimers = new Map<string, NodeJS.Timeout>();

function clearAnswerTimer(gameId: string) {
  const t = answerTimers.get(gameId);
  if (t) clearTimeout(t);
  answerTimers.delete(gameId);
}

function clearFallbackTimer(gameId: string) {
  const t = fallbackTimers.get(gameId);
  if (t) clearTimeout(t);
  fallbackTimers.delete(gameId);
}

function clearHostGraceTimer(gameId: string) {
  const t = hostGraceTimers.get(gameId);
  if (t) clearTimeout(t);
  hostGraceTimers.delete(gameId);
}

function clearAllTimers(gameId: string) {
  clearAnswerTimer(gameId);
  clearFallbackTimer(gameId);
  clearHostGraceTimer(gameId);
}

function cleanupGame(gameId: string) {
  clearAllTimers(gameId);
  gameManager.deleteGame(gameId);
  console.log(`Game ${gameId} städat`);
}

export function setupSocketHandlers(io: SocketIOServer) {
  // Spel som ingen rört på två timmar städas bort.
  setInterval(() => {
    for (const game of gameManager.getAllGames()) {
      if (Date.now() - game.lastActivity > IDLE_CLEANUP_MS) {
        io.to(game.getId()).emit('gameGone', { reason: 'Spelet avslutades efter två timmars inaktivitet.' });
        cleanupGame(game.getId());
      }
    }
  }, 10 * 60_000).unref();

  /** Skickar ett tillstånd till alla: värden får den publika vyn, gästerna spelarvyn (F-63). */
  function emitState(game: Game, event: string, wrap: (state: GameState) => unknown = s => s) {
    const gameId = game.getId();
    const master = game.getMasterSocketId();
    io.to(master).emit(event, wrap(game.getPublicState()));
    io.to(gameId).except(master).emit(event, wrap(game.getPlayerView()));
  }

  function broadcastState(game: Game) {
    emitState(game, 'gameStateUpdate');
  }

  /** Startar nästa runda eller avslutar spelet. Returnerar true om något hände. */
  function advanceRound(game: Game, reason: string): boolean {
    const gameId = game.getId();
    const phase = game.getState().phase;
    if (phase === 'finished') return false;
    if (phase !== 'reveal') return false;

    clearFallbackTimer(gameId);
    game.touch();
    const nextSong = game.nextRound();

    if (!nextSong) {
      // Slut på låtar eller någon har tio: spelet är slut. Skicka alltid slutläget (F-24).
      broadcastState(game);
      console.log(`Game ${gameId} finished (${reason})`);
      setTimeout(() => cleanupGame(gameId), FINISHED_CLEANUP_MS).unref();
      return true;
    }

    emitState(game, 'roundStarted');
    console.log(`Game ${gameId}: next round started (${reason})`);
    return true;
  }

  /** Avslutar rundan: rättar, avslöjar, DJ, reservklocka. Idempotent per runda. */
  async function concludeRound(game: Game, reason: string) {
    const gameId = game.getId();
    if (game.getState().phase !== 'playing') return;

    clearAnswerTimer(gameId);
    game.setAnswerDeadline(undefined);
    game.touch();

    const results = game.getState().gameMode === 'timeline'
      ? game.evaluateTimelineRound()
      : game.evaluateRound();
    if (!results) return;

    game.setPhase('reveal');
    emitState(game, 'resultsRevealed', state => ({ results, gameState: state }));
    console.log(`Game ${gameId}: round revealed (${reason})`);

    // Vinnare avgörs före DJ:n så att DJ:n kan gratulera.
    const winner = game.checkWinner();
    const revealedSong = game.getState().currentSong;

    if (winner) {
      broadcastState(game);
      console.log(`Game ${gameId} finished - ${winner.name} won`);
      setTimeout(() => cleanupGame(gameId), FINISHED_CLEANUP_MS).unref();
    }

    if (revealedSong) {
      const state = game.getState();
      const text = djLine({ song: revealedSong, results, players: state.players, mode: state.gameMode, winner });
      io.to(gameId).emit('djCommentary', { text, song: revealedSong });
    }

    // Reservklocka: om värdens klient inte går vidare (t.ex. tappat kontakten)
    // startar servern nästa runda. Knuten till rundnumret så att en gammal
    // klocka aldrig kan hoppa över en senare runda (F-25).
    if (!winner) {
      const roundAtArm = game.getState().roundNumber;
      clearFallbackTimer(gameId);
      fallbackTimers.set(gameId, setTimeout(() => {
        fallbackTimers.delete(gameId);
        const state = game.getState();
        if (state.phase === 'reveal' && state.roundNumber === roundAtArm) {
          advanceRound(game, 'server fallback timer');
        }
      }, FALLBACK_AFTER_DJ_MS));
    }
  }

  /** När första spelaren svarat får resten en minut, sedan avslöjas rundan ändå. */
  function armAnswerTimer(game: Game) {
    const gameId = game.getId();
    if (answerTimers.has(gameId)) return;
    const deadline = Date.now() + ANSWER_TIME_MS;
    game.setAnswerDeadline(deadline);
    answerTimers.set(gameId, setTimeout(() => {
      answerTimers.delete(gameId);
      concludeRound(game, 'answer timer');
    }, ANSWER_TIME_MS));
  }

  function requireMaster(socket: Socket): Game | null {
    const game = gameManager.getGameBySocket(socket.id);
    if (!game || game.getMasterSocketId() !== socket.id) {
      socket.emit('error', 'Bara värden kan göra det här');
      return null;
    }
    return game;
  }

  io.on('connection', (socket: Socket) => {
    console.log(`Client connected: ${socket.id}`);

    socket.on('createGame', () => {
      try {
        // Startar värden ett nytt spel medan ett gammalt lever: avsluta det gamla och säg till gästerna.
        const old = gameManager.getGameBySocket(socket.id);
        if (old && old.getMasterSocketId() === socket.id) {
          io.to(old.getId()).emit('gameGone', { reason: 'Värden startade ett nytt spel. Skanna den nya koden.' });
          socket.leave(old.getId());
          cleanupGame(old.getId());
        }
        const game = gameManager.createGame(socket.id);
        socket.join(game.getId());
        socket.emit('gameCreated', { gameId: game.getId(), gameState: game.getPublicState(), hostToken: game.getHostToken() });
        console.log(`Game created: ${game.getId()} by ${socket.id}`);
      } catch (error) {
        console.error('Error creating game:', error);
        socket.emit('error', 'Kunde inte skapa spelet. Försök igen.');
      }
    });

    // Värden återtar sitt spel efter omladdning eller nätverksglapp (F-09).
    socket.on('reclaimGame', ({ gameCode, hostToken }: { gameCode: string; hostToken: string }) => {
      try {
        const gameId = (gameCode || '').toUpperCase();
        const existing = gameManager.getGame(gameId);
        if (existing && existing.getState().phase === 'finished') {
          socket.emit('reclaimFailed');
          return;
        }
        const game = gameManager.reclaimGame(gameId, hostToken, socket.id);
        if (!game) {
          socket.emit('reclaimFailed');
          return;
        }
        clearHostGraceTimer(gameId);
        game.touch();
        socket.join(gameId);
        socket.emit('gameReclaimed', { gameState: game.getPublicState(), hostToken: game.getHostToken() });
        io.to(gameId).emit('hostReconnected');
        broadcastState(game);
        console.log(`Host reclaimed game ${gameId} with socket ${socket.id}`);
      } catch (error) {
        console.error('Error reclaiming game:', error);
        socket.emit('reclaimFailed');
      }
    });

    socket.on('joinGame', ({ gameCode, playerName, persistentId }: { gameCode: string; playerName: string; persistentId?: string }) => {
      try {
        const game = gameManager.getGame((gameCode || '').toUpperCase());
        if (!game) {
          socket.emit('error', 'Hittar inget spel med den koden. Kontrollera koden på värdens skärm.');
          return;
        }
        if (game.getState().phase === 'finished') {
          socket.emit('error', 'Det spelet är slut. Skanna en ny kod.');
          return;
        }

        // Samma mobil igen: behandla som återanslutning.
        const existing = persistentId ? game.getState().players.find(p => p.persistentId === persistentId) : undefined;
        if (existing) {
          const player = game.reconnectPlayer(existing.persistentId!, socket.id);
          if (player) {
            gameManager.addPlayerToGame(game.getId(), socket.id);
            socket.join(game.getId());
            socket.emit('playerJoined', { player, gameState: game.getPlayerView() });
            broadcastState(game);
            console.log(`Player ${player.name} rejoined game ${game.getId()} via joinGame`);
            return;
          }
        }

        let player;
        try {
          player = game.addPlayer(socket.id, playerName, persistentId);
        } catch (error: any) {
          socket.emit('error', error?.message || 'Kunde inte gå med i spelet.');
          return;
        }
        game.touch();
        gameManager.addPlayerToGame(game.getId(), socket.id);
        socket.join(game.getId());

        socket.emit('playerJoined', { player, gameState: game.getPlayerView() });
        broadcastState(game);
        console.log(`Player ${player.name} joined game ${game.getId()} as ${player.artistName}`);
      } catch (error) {
        console.error('Error joining game:', error);
        socket.emit('error', 'Kunde inte gå med i spelet. Försök igen.');
      }
    });

    socket.on('reconnectPlayer', ({ gameCode, persistentId }: { gameCode: string; persistentId: string }) => {
      try {
        const game = gameManager.getGame((gameCode || '').toUpperCase());
        if (!game) {
          socket.emit('gameGone', { reason: 'Spelet finns inte längre. Skanna en ny kod.' });
          return;
        }
        const previous = game.getPlayerByPersistentId(persistentId);
        const player = game.reconnectPlayer(persistentId, socket.id);
        if (!player) {
          socket.emit('error', 'Hittar inte din plats i spelet. Gå med på nytt.');
          return;
        }
        // Samma person från en ny anslutning: den gamla anslutningen kopplas bort (F-64).
        if (previous && previous.id !== socket.id) {
          gameManager.removeSocketMapping(previous.id);
          io.sockets.sockets.get(previous.id)?.disconnect(true);
        }
        game.touch();
        gameManager.addPlayerToGame(game.getId(), socket.id);
        socket.join(game.getId());
        socket.emit('playerReconnected', { player, gameState: game.getPlayerView() });
        broadcastState(game);
        console.log(`Player ${player.name} reconnected to game ${game.getId()}`);
      } catch (error) {
        console.error('Error reconnecting player:', error);
        socket.emit('error', 'Kunde inte återansluta. Försök igen.');
      }
    });

    socket.on('chooseThemes', async (data: { themes?: string[]; gameMode?: 'before-or-after' | 'timeline' }) => {
      try {
        const game = requireMaster(socket);
        if (!game) return;
        if (game.getState().phase !== 'setup') {
          socket.emit('error', 'Låtarna är redan valda för det här spelet.');
          return;
        }

        const known = new Set(THEMES.map(t => t.id));
        const themes = Array.isArray(data?.themes) ? data.themes.filter(t => known.has(t)) : [];
        if (themePoolSize(themes) < 20) {
          socket.emit('error', 'För få låtar i de valda temana. Välj ett tema till eller Blandat.');
          return;
        }

        game.setGameMode(data?.gameMode === 'timeline' ? 'timeline' : 'before-or-after');
        const songs = await songsForThemes(themes);
        game.setSongs(songs, false);
        game.setThemeLabel(themeNames(themes));
        game.setStartYearRange(startYearRangeFor(songs));
        game.setPhase('lobby');
        game.touch();

        socket.emit('themesChosen', { songCount: songs.length, gameState: game.getPublicState() });
        console.log(`Game ${game.getId()}: ${songs.length} låtar ur ${game.getState().themeLabel}`);
      } catch (error: any) {
        console.error('Error choosing themes:', error);
        socket.emit('error', 'Kunde inte plocka fram låtarna. Försök igen.');
      }
    });

    socket.on('startGame', () => {
      try {
        const game = requireMaster(socket);
        if (!game) return;
        if (!game.startGame()) {
          socket.emit('error', 'Kan inte starta: minst en spelare och en låtlista behövs.');
          return;
        }
        game.touch();
        emitState(game, 'gameStarted');
        console.log(`Game ${game.getId()} started`);
      } catch (error) {
        console.error('Error starting game:', error);
        socket.emit('error', 'Kunde inte starta spelet.');
      }
    });

    socket.on('placeCard', async (position: number) => {
      try {
        const game = gameManager.getGameBySocket(socket.id);
        if (!game) {
          socket.emit('gameGone', { reason: 'Du är inte med i något spel längre. Skanna koden igen.' });
          return;
        }
        if (game.getState().gameMode !== 'before-or-after') {
          socket.emit('error', 'Det här spelet är i årtalsläge.');
          return;
        }
        if (!game.placeSong(socket.id, position)) {
          socket.emit('error', 'Placeringen gick inte att registrera. Har du redan svarat, eller är rundan slut?');
          return;
        }
        game.touch();
        io.to(game.getId()).emit('cardPlaced', { playerId: socket.id, position });
        armAnswerTimer(game);
        broadcastState(game);

        if (game.allPlayersReady()) {
          await concludeRound(game, 'all players ready');
        }
      } catch (error) {
        console.error('Error placing card:', error);
        socket.emit('error', 'Placeringen misslyckades. Försök igen.');
      }
    });

    socket.on('guessYear', async (year: number) => {
      try {
        const game = gameManager.getGameBySocket(socket.id);
        if (!game) {
          socket.emit('gameGone', { reason: 'Du är inte med i något spel längre. Skanna koden igen.' });
          return;
        }
        if (game.getState().gameMode !== 'timeline') {
          socket.emit('error', 'Det här spelet är inte i årtalsläge.');
          return;
        }
        if (!game.guessYear(socket.id, year)) {
          socket.emit('error', 'Gissningen gick inte att registrera. Ange ett årtal mellan 1900 och 2030.');
          return;
        }
        game.touch();
        io.to(game.getId()).emit('yearGuessed', { playerId: socket.id, year });
        armAnswerTimer(game);
        broadcastState(game);

        if (game.allPlayersReady()) {
          await concludeRound(game, 'all players ready');
        }
      } catch (error) {
        console.error('Error guessing year:', error);
        socket.emit('error', 'Gissningen misslyckades. Försök igen.');
      }
    });

    // Värden: "Avslöja nu"
    socket.on('revealResults', async () => {
      try {
        const game = requireMaster(socket);
        if (!game) return;
        if (game.getState().phase !== 'playing') {
          socket.emit('error', 'Det finns ingen pågående runda att avslöja.');
          return;
        }
        await concludeRound(game, 'master');
      } catch (error) {
        console.error('Error revealing results:', error);
        socket.emit('error', 'Kunde inte avslöja rundan.');
      }
    });

    // Värden: "Nästa runda"
    socket.on('nextRound', () => {
      try {
        const game = requireMaster(socket);
        if (!game) return;
        const phase = game.getState().phase;
        if (phase === 'finished') return;
        if (phase !== 'reveal') {
          socket.emit('error', 'Rundan är inte avslöjad ännu.');
          return;
        }
        advanceRound(game, 'master');
      } catch (error) {
        console.error('Error starting next round:', error);
        socket.emit('error', 'Kunde inte starta nästa runda.');
      }
    });

    // Värden: "Hoppa över låten" (ingen rättning, inga poäng)
    socket.on('skipSong', () => {
      try {
        const game = requireMaster(socket);
        if (!game) return;
        const gameId = game.getId();
        clearAllTimers(gameId);
        game.touch();
        const nextSong = game.skipSong();
        if (!nextSong) {
          broadcastState(game);
          if (game.getState().phase === 'finished') {
            setTimeout(() => cleanupGame(gameId), FINISHED_CLEANUP_MS).unref();
          }
          return;
        }
        emitState(game, 'roundStarted');
        console.log(`Game ${gameId}: song skipped by master`);
      } catch (error) {
        console.error('Error skipping song:', error);
        socket.emit('error', 'Kunde inte hoppa över låten.');
      }
    });

    socket.on('disconnect', async () => {
      try {
        const game = gameManager.getGameBySocket(socket.id);
        if (game) {
          const gameId = game.getId();
          const player = game.markPlayerDisconnected(socket.id);

          if (player) {
            io.to(gameId).emit('playerDisconnected', { playerId: socket.id, playerName: player.name });
            broadcastState(game);
            console.log(`Player ${player.name} disconnected from game ${gameId}, can reconnect`);

            // Var det den sista vi väntade på? Då avgörs rundan nu (F-17).
            if (game.getState().phase === 'playing' && game.allPlayersReady()) {
              await concludeRound(game, 'last awaited player disconnected');
            }
          } else if (game.getMasterSocketId() === socket.id) {
            // Värden försvann: spelet lever fem minuter till så att värden kan återta det (F-09).
            game.setHostConnected(false);
            gameManager.removeSocketMapping(socket.id);
            io.to(gameId).emit('hostDisconnected', { graceSeconds: HOST_GRACE_MS / 1000 });
            broadcastState(game);
            clearHostGraceTimer(gameId);
            hostGraceTimers.set(gameId, setTimeout(() => {
              hostGraceTimers.delete(gameId);
              if (!game.getState().hostConnected) {
                io.to(gameId).emit('gameGone', { reason: 'Värden kom inte tillbaka. Spelet är avslutat.' });
                cleanupGame(gameId);
                console.log(`Game ${gameId} ended: host did not return`);
              }
            }, HOST_GRACE_MS));
            console.log(`Game master ${socket.id} disconnected, game ${gameId} kept for ${HOST_GRACE_MS / 1000}s`);
          }
        }
      } catch (error) {
        console.error('Error handling disconnect:', error);
      }
      console.log(`Client disconnected: ${socket.id}`);
    });
  });
}
