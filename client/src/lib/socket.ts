import { io, Socket } from 'socket.io-client';
import type { GameState, Player, Song, RoundResult } from '@shared/types';

const SOCKET_URL = window.location.origin;

const PLAYER_ID_KEY = 'latlistan_player_id';
const PLAYER_SESSION_KEY = 'latlistan_session';
const PLAYER_NAME_KEY = 'latlistan_name';
const HOST_SESSION_KEY = 'latlistan_host';

/** Sessionen förlängs vid aktivitet; utgår efter sex timmar utan (F-12). */
const SESSION_TTL_MS = 6 * 60 * 60 * 1000;

export interface PlayerSession {
  gameCode: string;
  playerName: string;
  persistentId: string;
  timestamp: number;
}

export interface HostSession {
  gameCode: string;
  hostToken: string;
  timestamp: number;
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

class SocketService {
  private socket: Socket | null = null;
  /** Körs varje gång anslutningen återupptas: sidan säger vem den är igen. */
  private reconnectHandler: (() => void) | null = null;
  private hasConnectedOnce = false;

  connect() {
    if (!this.socket) {
      this.socket = io(SOCKET_URL, {
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        reconnectionAttempts: Infinity,
        timeout: 20000,
      });

      // För felsökning i webbläsarens konsol: latlistanSocket.io.engine.close() simulerar ett nätverksglapp.
      (window as any).latlistanSocket = this.socket;

      this.socket.on('connect', () => {
        // Första anslutningen sköts av sidan. Senare anslutningar är återanslutningar:
        // servern känner inte igen det nya socket-id:t, så sidan måste presentera sig igen (F-11).
        if (this.hasConnectedOnce && this.reconnectHandler) {
          this.reconnectHandler();
        }
        this.hasConnectedOnce = true;
      });

      this.socket.on('disconnect', (reason) => {
        console.log('Frånkopplad:', reason);
      });
    }
    return this.socket;
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.reconnectHandler = null;
    this.hasConnectedOnce = false;
  }

  getSocket() {
    return this.socket;
  }

  setReconnectHandler(handler: (() => void) | null) {
    this.reconnectHandler = handler;
  }

  // ── Värden ────────────────────────────────────────────────────────────

  createGame(callback: (data: { gameId: string; gameState: GameState; hostToken: string }) => void) {
    if (!this.socket) return;
    this.socket.off('gameCreated');
    this.socket.once('gameCreated', (data) => {
      this.saveHostSession(data.gameId, data.hostToken);
      callback(data);
    });
    this.socket.emit('createGame');
  }

  reclaimGame(
    gameCode: string,
    hostToken: string,
    onSuccess: (data: { gameState: GameState; hostToken: string }) => void,
    onFailure: () => void
  ) {
    if (!this.socket) return;
    this.socket.off('gameReclaimed');
    this.socket.off('reclaimFailed');
    this.socket.once('gameReclaimed', (data) => {
      this.socket?.off('reclaimFailed');
      onSuccess(data);
    });
    this.socket.once('reclaimFailed', () => {
      this.socket?.off('gameReclaimed');
      onFailure();
    });
    this.socket.emit('reclaimGame', { gameCode, hostToken });
  }

  saveHostSession(gameCode: string, hostToken: string) {
    const session: HostSession = { gameCode, hostToken, timestamp: Date.now() };
    localStorage.setItem(HOST_SESSION_KEY, JSON.stringify(session));
  }

  getHostSession(): HostSession | null {
    const session = readJson<HostSession>(HOST_SESSION_KEY);
    if (!session) return null;
    if (Date.now() - session.timestamp > SESSION_TTL_MS) {
      this.clearHostSession();
      return null;
    }
    return session;
  }

  clearHostSession() {
    localStorage.removeItem(HOST_SESSION_KEY);
  }

  onHostDisconnected(callback: (data: { graceSeconds: number }) => void) {
    this.socket?.on('hostDisconnected', callback);
  }

  onHostReconnected(callback: () => void) {
    this.socket?.on('hostReconnected', callback);
  }

  // ── Gästen ────────────────────────────────────────────────────────────

  getPersistentId(): string {
    let persistentId = localStorage.getItem(PLAYER_ID_KEY);
    if (!persistentId) {
      persistentId = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
      localStorage.setItem(PLAYER_ID_KEY, persistentId);
    }
    return persistentId;
  }

  getSavedName(): string {
    return localStorage.getItem(PLAYER_NAME_KEY) || '';
  }

  saveName(name: string) {
    localStorage.setItem(PLAYER_NAME_KEY, name);
  }

  joinGame(
    gameCode: string,
    playerName: string,
    onSuccess: (data: { player: Player; gameState: GameState }) => void,
    onFailure: (message: string) => void
  ) {
    if (!this.socket) return;
    const persistentId = this.getPersistentId();
    this.socket.off('playerJoined');
    const errorHandler = (message: string) => {
      this.socket?.off('playerJoined');
      onFailure(message);
    };
    this.socket.once('playerJoined', (data) => {
      this.socket?.off('error', errorHandler);
      this.saveName(playerName);
      this.savePlayerSession(gameCode, data.player.name || playerName, data.player.persistentId || persistentId);
      onSuccess(data);
    });
    this.socket.once('error', errorHandler);
    this.socket.emit('joinGame', { gameCode, playerName, persistentId });
  }

  reconnectPlayer(
    gameCode: string,
    persistentId: string,
    onSuccess: (data: { player: Player; gameState: GameState }) => void,
    onFailure?: (message: string) => void
  ) {
    if (!this.socket) return;
    this.socket.off('playerReconnected');
    const errorHandler = (message: string) => {
      this.socket?.off('playerReconnected');
      onFailure?.(message);
    };
    this.socket.once('playerReconnected', (data) => {
      this.socket?.off('error', errorHandler);
      this.touchPlayerSession();
      onSuccess(data);
    });
    if (onFailure) this.socket.once('error', errorHandler);
    this.socket.emit('reconnectPlayer', { gameCode, persistentId });
  }

  savePlayerSession(gameCode: string, playerName: string, persistentId: string) {
    const session: PlayerSession = { gameCode, playerName, persistentId, timestamp: Date.now() };
    localStorage.setItem(PLAYER_SESSION_KEY, JSON.stringify(session));
  }

  /** Förlänger sessionen; anropas vid varje spelhändelse. */
  touchPlayerSession() {
    const session = readJson<PlayerSession>(PLAYER_SESSION_KEY);
    if (session) {
      session.timestamp = Date.now();
      localStorage.setItem(PLAYER_SESSION_KEY, JSON.stringify(session));
    }
  }

  getPlayerSession(): PlayerSession | null {
    const session = readJson<PlayerSession>(PLAYER_SESSION_KEY);
    if (!session) return null;
    if (Date.now() - session.timestamp > SESSION_TTL_MS) {
      this.clearPlayerSession();
      return null;
    }
    return session;
  }

  clearPlayerSession() {
    localStorage.removeItem(PLAYER_SESSION_KEY);
  }

  // ── Spelhändelser ─────────────────────────────────────────────────────

  chooseThemes(themes: string[], gameMode: 'before-or-after' | 'timeline', callback: (data: { songCount: number; gameState: GameState }) => void) {
    if (!this.socket) return;
    this.socket.off('themesChosen');
    this.socket.once('themesChosen', callback);
    this.socket.emit('chooseThemes', { themes, gameMode });
  }

  startGame() { this.socket?.emit('startGame'); }
  placeCard(position: number) { this.socket?.emit('placeCard', position); }
  guessYear(year: number) { this.socket?.emit('guessYear', year); }
  revealResults() { this.socket?.emit('revealResults'); }
  nextRound() { this.socket?.emit('nextRound'); }
  skipSong() { this.socket?.emit('skipSong'); }

  onGameStateUpdate(callback: (gameState: GameState) => void) { this.socket?.on('gameStateUpdate', callback); }
  onGameStarted(callback: (gameState: GameState) => void) { this.socket?.on('gameStarted', callback); }
  onCardPlaced(callback: (data: { playerId: string; position: number }) => void) { this.socket?.on('cardPlaced', callback); }
  onYearGuessed(callback: (data: { playerId: string; year: number }) => void) { this.socket?.on('yearGuessed', callback); }
  onResultsRevealed(callback: (data: { results: RoundResult[]; gameState: GameState }) => void) { this.socket?.on('resultsRevealed', callback); }
  onRoundStarted(callback: (gameState: GameState) => void) { this.socket?.on('roundStarted', callback); }
  onDJCommentary(callback: (data: { text: string; song: Song }) => void) { this.socket?.on('djCommentary', callback); }
  onError(callback: (message: string) => void) { this.socket?.on('error', callback); }
  onPlayerDisconnected(callback: (data: { playerId: string; playerName: string }) => void) { this.socket?.on('playerDisconnected', callback); }
  onGameGone(callback: (data: { reason: string }) => void) { this.socket?.on('gameGone', callback); }

  off(event: string) { this.socket?.off(event); }
}

export const socketService = new SocketService();
