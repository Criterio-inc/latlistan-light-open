import { useState, useEffect, useRef, type ReactNode } from 'react';
import { useParams } from 'wouter';
import { Loader2 } from 'lucide-react';
import Shell from '@/components/Shell';
import { useToast } from '@/hooks/use-toast';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import Timeline from '@/components/Timeline';
import ScoreDisplay from '@/components/ScoreDisplay';
import WinnerScreen from '@/components/WinnerScreen';
import { socketService, type PlayerSession } from '@/lib/socket';
import type { GameState, Player, RoundResult, Song } from '@shared/types';

/**
 * Gästens sida. Vägen in är ett namn och en kod; servern hittar på ett scennamn.
 * Anslutningen återupptas av sig själv efter nätverksglapp.
 */
type Phase = 'join' | 'connecting' | 'reconnect' | 'lobby' | 'playing' | 'gone';


function HostAwayBanner() {
  return (
    <div className="fixed top-0 inset-x-0 z-50 bg-yellow-400 text-black text-center font-bold py-2 px-4" data-testid="banner-host-away">
      Värden tappade kontakten. Spelet finns kvar, vänta en stund…
    </div>
  );
}

export default function PlayerPage() {
  const params = useParams<{ gameCode?: string }>();
  const { toast } = useToast();

  const [phase, setPhase] = useState<Phase>('join');
  const [playerName, setPlayerName] = useState(socketService.getSavedName());
  const [gameCode, setGameCode] = useState((params.gameCode || '').toUpperCase());
  const [joinError, setJoinError] = useState<string | null>(null);
  const [goneReason, setGoneReason] = useState<string | null>(null);
  const [hostAway, setHostAway] = useState(false);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [myPlayer, setMyPlayer] = useState<Player | null>(null);
  const [savedSession, setSavedSession] = useState<PlayerSession | null>(null);
  const [selectedPosition, setSelectedPosition] = useState<number | null>(null);
  const [confirmedPlacement, setConfirmedPlacement] = useState(false);
  const [yearGuess, setYearGuess] = useState('');
  const [joinedMidRound, setJoinedMidRound] = useState(false);
  /** Mitt resultat och låten från senaste avslöjandet, visas tills nästa runda börjar (F-130). */
  const [lastResult, setLastResult] = useState<RoundResult | null>(null);
  const [revealedSong, setRevealedSong] = useState<Song | null>(null);

  const phaseRef = useRef<Phase>('join');
  const listenersReady = useRef(false);
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  // ── Start: känd session? kod i adressen? ──
  useEffect(() => {
    const session = socketService.getPlayerSession();
    const codeFromUrl = (params.gameCode || '').toUpperCase();

    if (codeFromUrl && session && session.gameCode === codeFromUrl) {
      doReconnect(session);
    } else if (!codeFromUrl && session) {
      setSavedSession(session);
      setGameCode(session.gameCode);
      setPhase('reconnect');
    }


    return () => { socketService.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Klientens vy följer serverns fas i alla lägen (F-13, F-31). */
  const applyState = (state: GameState) => {
    setGameState(state);
    setHostAway(state.hostConnected === false);
    const socketId = socketService.getSocket()?.id;
    const me = state.players.find(p => p.id === socketId);
    // Den publika statusen saknar med avsikt återanslutningsnyckeln; behåll vår egen.
    if (me) setMyPlayer(prev => ({ ...me, persistentId: me.persistentId ?? prev?.persistentId }));
    socketService.touchPlayerSession();

    if (state.phase === 'lobby' || state.phase === 'setup') setPhase('lobby');
    else setPhase('playing'); // playing, reveal och finished visas alla i spelvyn
  };

  const setupListeners = () => {
    if (listenersReady.current) return;
    listenersReady.current = true;

    socketService.onGameStateUpdate(applyState);
    socketService.onGameStarted(applyState);
    socketService.onResultsRevealed(data => {
      const socketId = socketService.getSocket()?.id;
      setLastResult(data.results.find(r => r.playerId === socketId) || null);
      setRevealedSong(data.gameState.currentSong);
      applyState(data.gameState);
    });
    socketService.onRoundStarted(state => {
      setSelectedPosition(null);
      setConfirmedPlacement(false);
      setYearGuess('');
      setJoinedMidRound(false);
      setLastResult(null);
      setRevealedSong(null);
      applyState(state);
    });
    socketService.onPlayerDisconnected(data => {
      toast({ title: 'Spelare frånkopplad', description: `${data.playerName} tappade kontakten och kan komma tillbaka`, duration: 3000 });
    });
    socketService.onHostDisconnected(() => setHostAway(true));
    socketService.onHostReconnected(() => setHostAway(false));
    socketService.onGameGone(data => {
      socketService.clearPlayerSession();
      setGoneReason(data.reason);
      setPhase('gone');
    });
    socketService.onError(message => {
      if (phaseRef.current === 'connecting') {
        setJoinError(message);
        setPhase('join');
        return;
      }
      toast({ title: 'Hoppsan', description: message, variant: 'destructive' });
    });

    // Efter ett nätverksglapp: säg till servern vem vi är igen, utan att gästen behöver trycka (F-11).
    socketService.setReconnectHandler(() => {
      const session = socketService.getPlayerSession();
      if (!session) return;
      socketService.reconnectPlayer(session.gameCode, session.persistentId, data => {
        setMyPlayer(data.player);
        applyState(data.gameState);
      });
    });
  };

  const onJoined = (data: { player: Player; gameState: GameState }) => {
    setMyPlayer(data.player);
    setJoinError(null);
    setSavedSession(null);
    if (data.gameState.phase === 'playing' || data.gameState.phase === 'reveal') setJoinedMidRound(true);
    applyState(data.gameState);
  };

  const doJoin = () => {
    const name = playerName.trim();
    const code = gameCode.trim().toUpperCase();
    if (!name || !code) return;
    socketService.connect();
    setupListeners();
    setJoinError(null);
    setPhase('connecting');
    socketService.joinGame(code, name, onJoined, message => {
      setJoinError(message);
      setPhase('join');
    });
  };

  function doReconnect(session: PlayerSession) {
    socketService.connect();
    setupListeners();
    setPhase('connecting');
    socketService.reconnectPlayer(session.gameCode, session.persistentId, onJoined, message => {
      socketService.clearPlayerSession();
      setSavedSession(null);
      setGameCode(session.gameCode);
      setJoinError(message);
      setPhase('join');
    });
  }

  const startFresh = () => {
    socketService.clearPlayerSession();
    setSavedSession(null);
    setGameState(null);
    setMyPlayer(null);
    setGoneReason(null);
    setJoinError(null);
    setGameCode('');
    setPhase('join');
  };

  const handleConfirmPlacement = () => {
    if (selectedPosition === null) return;
    socketService.placeCard(selectedPosition);
    setConfirmedPlacement(true);
  };

  const handleYearGuess = () => {
    const year = parseInt(yearGuess, 10);
    if (isNaN(year) || year < 1900 || year > 2030) {
      toast({ title: 'Ogiltigt årtal', description: 'Ange ett årtal mellan 1900 och 2030', variant: 'destructive', duration: 3000 });
      return;
    }
    socketService.guessYear(year);
    setConfirmedPlacement(true);
  };

  // ── Vyer ──

  if (phase === 'gone') {
    return (
      <Shell>
        <Card className="w-full max-w-md p-10 bg-black border-4 border-white shadow-2xl relative z-30 text-center">
          <div className="text-6xl mb-4">🙈</div>
          <h1 className="text-3xl font-black mb-3 text-white font-display" >SPELET ÄR SLUT</h1>
          <p className="text-white/80 text-lg mb-6" data-testid="text-gone-reason">{goneReason || 'Spelet finns inte längre.'}</p>
          <Button size="lg" className="w-full text-xl py-6 bg-red-500 hover:bg-red-600 text-white font-black border-4 border-white" onClick={startFresh} data-testid="button-join-new">
            Gå med i ett nytt spel
          </Button>
        </Card>
      </Shell>
    );
  }

  if (phase === 'connecting') {
    return (
      <Shell>
        <Card className="w-full max-w-md p-10 bg-black border-4 border-white shadow-2xl relative z-30 text-center">
          <Loader2 className="w-16 h-16 animate-spin mx-auto mb-4 text-red-500" />
          <p className="text-xl text-white font-bold" data-testid="text-connecting">Ansluter till spelet…</p>
        </Card>
      </Shell>
    );
  }

  if (phase === 'reconnect' && savedSession) {
    return (
      <Shell>
        <Card className="w-full max-w-md p-10 bg-black border-4 border-white shadow-2xl relative z-30">
          <div className="text-center mb-8">
            <div className="text-6xl mb-4">🔄</div>
            <h1 className="text-4xl font-black mb-3 text-white font-display" >VÄLKOMMEN TILLBAKA</h1>
            <p className="text-white/70 text-lg">Vi hittade ditt senaste spel</p>
          </div>
          <div className="space-y-4">
            <div className="bg-white/10 rounded-2xl p-6 border-2 border-white/20">
              <p className="text-sm text-white/75 mb-1 font-bold">Spelare</p>
              <p className="text-xl font-bold text-white mb-3">{savedSession.playerName}</p>
              <p className="text-sm text-white/75 mb-1 font-bold">Spelkod</p>
              <p className="text-2xl font-mono font-black text-white">{savedSession.gameCode}</p>
            </div>
            <Button size="lg" className="w-full text-xl py-6 bg-red-500 hover:bg-red-600 text-white font-black border-4 border-white" onClick={() => doReconnect(savedSession)} data-testid="button-reconnect">
              Återanslut
            </Button>
            <Button size="lg" className="w-full text-lg py-4 bg-white/20 hover:bg-white/30 text-white font-bold border-2 border-white" onClick={startFresh} data-testid="button-start-new">
              Gå med i ett annat spel
            </Button>
          </div>
        </Card>
      </Shell>
    );
  }

  if (phase === 'join') {
    return (
      <Shell>
        <Card className="w-full max-w-md p-10 bg-black border-4 border-white shadow-2xl relative z-30">
          <div className="text-center mb-8">
            <h1 className="text-4xl font-black mb-2 text-white font-display" >GÅ MED</h1>
            <p className="text-white/70 text-lg">Skriv ditt namn så är du inne.</p>
          </div>
          <div className="space-y-6">
            <div>
              <label className="text-lg mb-2 block text-white font-bold" htmlFor="player-name">Vad heter du?</label>
              <Input
                id="player-name"
                value={playerName}
                onChange={e => setPlayerName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && doJoin()}
                placeholder="Ditt namn"
                maxLength={30}
                autoFocus={!playerName}
                className="text-lg bg-white text-black border-2 border-white h-12"
                data-testid="input-player-name"
              />
            </div>
            <div>
              <label className="text-lg mb-2 block text-white font-bold" htmlFor="game-code">Spelkod</label>
              <Input
                id="game-code"
                value={gameCode}
                onChange={e => setGameCode(e.target.value.toUpperCase())}
                onKeyDown={e => e.key === 'Enter' && doJoin()}
                placeholder="Koden på värdens skärm"
                className="text-lg font-mono bg-white text-black border-2 border-white h-12"
                data-testid="input-game-code"
              />
            </div>
            {joinError && (
              <p className="text-yellow-300 font-bold bg-black/60 border border-yellow-400 rounded-lg px-4 py-3" data-testid="text-join-error">{joinError}</p>
            )}
            <Button
              size="lg"
              className="w-full text-xl py-6 bg-red-500 hover:bg-red-600 text-white font-black border-4 border-white"
              onClick={doJoin}
              disabled={!playerName.trim() || !gameCode.trim()}
              data-testid="button-join"
            >
              Gå med
            </Button>
          </div>
        </Card>
      </Shell>
    );
  }

  if (phase === 'lobby' || !myPlayer || !gameState) {
    const players = gameState?.players || [];
    return (
      <Shell>
        {hostAway && <HostAwayBanner />}
        <Card className="w-full max-w-md p-8 bg-black border-4 border-white shadow-2xl relative z-30 text-center">
          <div className="text-5xl mb-3">🎮</div>
          <h1 className="text-3xl font-black mb-2 text-white font-display" >DU ÄR MED, {playerName.toUpperCase()}!</h1>
          <p className="text-lg text-white/70 mb-6" data-testid="text-lobby-status">
            {players.length === 1 ? 'Du är först här. ' : `${players.length} spelare i lobbyn. `}
            Värden startar spelet strax.
          </p>
          <div className="space-y-2 text-left mb-6" data-testid="lobby-player-list">
            {players.map((p, i) => (
              <div key={p.id} className="flex items-center gap-3 bg-white/10 rounded-xl px-3 py-2 border border-white/20">
                <div className="w-9 h-9 rounded-full flex items-center justify-center font-black text-white border-2 border-white" style={{ backgroundColor: p.avatarColor || '#8B5CF6' }}>
                  {p.name.charAt(0).toUpperCase()}
                </div>
                <span className="text-white font-bold flex-1 truncate">{p.name}{p.artistName ? <span className="text-white/75 font-normal"> "{p.artistName}"</span> : null}</span>
                <span className="text-white/75 font-mono text-sm">#{i + 1}</span>
              </div>
            ))}
          </div>
          {myPlayer?.artistName && (
            <div className="flex items-center justify-center gap-3" data-testid="text-artist-ready">
              <p className="text-white text-lg">Du spelar som <span className="font-black">"{myPlayer.artistName}"</span></p>
            </div>
          )}
        </Card>
      </Shell>
    );
  }

  if (gameState.phase === 'finished' && gameState.winner) {
    return (
      <WinnerScreen
        winner={gameState.winner}
        allPlayers={gameState.players}
        sharedWinners={gameState.sharedWinners}
        onNewGame={() => {
          socketService.clearPlayerSession();
          setGoneReason('Spelet är slut. Skanna värdens nya kod när nästa spel startar.');
          setPhase('gone');
        }}
      />
    );
  }

  const isTimelineMode = gameState.gameMode === 'timeline';
  const waitingForNextRound = joinedMidRound && gameState.phase === 'playing';
  const showReveal = gameState.phase === 'reveal' && revealedSong;
  const pointsWon = lastResult
    ? (isTimelineMode ? (lastResult.distance === 0 ? 2 : lastResult.wonRound ? 1 : 0) : (lastResult.correct ? 1 : 0))
    : 0;
  const revealGood = lastResult ? (isTimelineMode ? pointsWon > 0 : lastResult.correct) : false;

  return (
    <Shell center={false} bottomSpace>
      {hostAway && <HostAwayBanner />}
      <div className="pt-24 px-6 pb-6 relative z-10">
        <ScoreDisplay
          score={myPlayer.score}
          artistName={myPlayer.artistName}
          avatarColor={myPlayer.avatarColor}
          playerName={myPlayer.name}
        />
      </div>

      {showReveal ? (
        <div className="relative z-10 px-6">
          <Card
            className={`max-w-md mx-auto p-8 border-4 border-white shadow-2xl text-center ${lastResult ? (revealGood ? 'bg-green-700/90' : 'bg-red-800/90') : 'bg-black/90'}`}
            data-testid="reveal-card"
          >
            {lastResult ? (
              <>
                <div className="text-6xl mb-2">{revealGood ? '🎉' : '😬'}</div>
                <h2 className="text-5xl font-black text-white mb-1 font-display"  data-testid="text-reveal-verdict">
                  {isTimelineMode ? (lastResult.distance === 0 ? 'PRICK!' : lastResult.wonRound ? 'NÄRMAST!' : 'INTE DENNA GÅNG') : (lastResult.correct ? 'RÄTT!' : 'FEL')}
                </h2>
                <p className="text-white/90 text-lg mb-4" data-testid="text-reveal-points">
                  {pointsWon > 0 ? `+${pointsWon} poäng` : 'Ingen poäng'}
                </p>
              </>
            ) : (
              <p className="text-white/90 text-lg mb-4">Rätt svar den här rundan:</p>
            )}
            <div className="bg-black/50 rounded-2xl p-4 border-2 border-white/30">
              <p className="text-2xl font-black text-white">{revealedSong.title}</p>
              <p className="text-white/80">{revealedSong.artist}</p>
              <p className="text-4xl font-mono font-black text-yellow-300 mt-2" data-testid="text-reveal-year">{revealedSong.year}</p>
              {isTimelineMode && lastResult?.guessedYear !== undefined && (
                <p className="text-white/80 mt-2">Du gissade {lastResult.guessedYear}{lastResult.distance ? `, ${lastResult.distance} år ifrån` : ''}</p>
              )}
            </div>
            <p className="text-white/70 text-sm mt-4">Nästa låt kommer strax…</p>
          </Card>
        </div>
      ) : waitingForNextRound ? (
        <div className="relative z-10 px-6">
          <Card className="max-w-md mx-auto p-8 bg-black/90 border-4 border-white shadow-2xl text-center">
            <div className="text-5xl mb-3">⏳</div>
            <p className="text-2xl font-black text-white mb-2">Du är med från nästa runda</p>
            <p className="text-white/70">De andra svarar på den här låten just nu.</p>
          </Card>
        </div>
      ) : isTimelineMode ? (
        <div className="relative z-10 px-6">
          <Card className="max-w-md mx-auto p-8 bg-black/90 border-4 border-white shadow-2xl">
            <div className="text-center mb-6">
              <h2 className="text-3xl font-black text-white mb-2 font-display" >ÅRTALSLÄGE</h2>
              <p className="text-white/70 text-lg">Gissa vilket årtal låten är från!</p>
              <p className="text-white/75 text-sm mt-2">Närmast får 1 poäng, exakt rätt får 2</p>
            </div>
            {!confirmedPlacement ? (
              <div className="space-y-4">
                <div>
                  <label className="text-lg mb-2 block text-white font-bold">Årtal</label>
                  <Input
                    type="number"
                    value={yearGuess}
                    onChange={e => setYearGuess(e.target.value)}
                    placeholder="T.ex. 1985"
                    min="1900"
                    max="2030"
                    className="text-2xl text-center font-mono bg-white text-black border-2 border-white h-16"
                    data-testid="input-year-guess"
                  />
                </div>
                <Button size="lg" className="w-full text-xl py-6 bg-yellow-400 hover:bg-yellow-300 text-black font-black border-4 border-white" onClick={handleYearGuess} disabled={!yearGuess} data-testid="button-confirm-year">
                  Gissa årtal
                </Button>
              </div>
            ) : (
              <div className="text-center py-8">
                <div className="text-6xl mb-4">✓</div>
                <p className="text-2xl font-bold text-white">Din gissning är inlämnad!</p>
                <p className="text-white/70 mt-2">Du gissade {myPlayer.currentGuess ?? yearGuess}</p>
              </div>
            )}
          </Card>
        </div>
      ) : (
        <div className="relative z-10">
          <Timeline
            timeline={myPlayer.timeline}
            startYear={myPlayer.startYear}
            highlightPosition={selectedPosition ?? undefined}
            confirmedPosition={confirmedPlacement ? selectedPosition ?? undefined : undefined}
            onPlaceCard={confirmedPlacement ? undefined : setSelectedPosition}
            onConfirmPlacement={confirmedPlacement ? undefined : handleConfirmPlacement}
          />
        </div>
      )}
    </Shell>
  );
}
