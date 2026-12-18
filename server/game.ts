import { randomBytes } from 'crypto';
import { Song, Player, GameState, RoundResult, GameMode } from '../shared/types';
import { createArtist } from './artistNames';

export const MAX_PLAYERS = 12;
export const MAX_NAME_LENGTH = 30;
export const MIN_GUESS_YEAR = 1900;
export const MAX_GUESS_YEAR = 2030;

export class Game {
  private state: GameState;
  /** Hemlighet som bara värdens webbläsare känner till; ger rätt att återta spelet. */
  private hostToken: string;
  /** Senaste händelse, för städning av spel som lämnats. */
  lastActivity = Date.now();

  constructor(masterSocketId: string) {
    this.hostToken = randomBytes(24).toString('hex');
    this.state = {
      id: this.generateGameId(),
      masterSocketId,
      hostConnected: true,
      players: [],
      currentSong: null,
      songs: [],
      phase: 'setup',
      gameMode: 'before-or-after',
      themeLabel: '',
      roundNumber: 0,
      winner: null,
      startYearRange: { min: 1950, max: 2020 }
    };
  }

  private generateGameId(): string {
    // Sex tecken utan sådana som förväxlas när koden skrivs för hand (0/O, 1/I, 5/S).
    const alphabet = 'ABCDEFGHJKLMNPQRTUVWXYZ2346789';
    const bytes = randomBytes(6);
    let id = '';
    for (let i = 0; i < 6; i++) id += alphabet[bytes[i] % alphabet.length];
    return id;
  }

  touch(): void {
    this.lastActivity = Date.now();
  }

  getState(): GameState {
    return { ...this.state };
  }

  /**
   * Det som skickas till alla i rummet. Andras återanslutningsnycklar
   * hör inte dit; den egna spelaren får sin nyckel i playerJoined.
   */
  getPublicState(): GameState {
    return {
      ...this.state,
      players: this.state.players.map(({ persistentId: _p, ...rest }) => rest),
    };
  }

  /**
   * Det gästernas mobiler får se (F-63). Under en runda döljs låtens uppgifter och
   * andras svar; låtlistan skickas aldrig. Efter avslöjandet syns den aktuella låten.
   */
  getPlayerView(): GameState {
    const pub = this.getPublicState();
    const hide = pub.phase === 'playing';
    // Även id:t döljs: Apples spår-id går att slå upp.
    const mask = (song: Song): Song => hide ? { id: `runda-${pub.roundNumber}`, title: '?', artist: '?', year: 0 } : song;
    return {
      ...pub,
      songs: [],
      currentSong: pub.currentSong ? mask(pub.currentSong) : null,
      players: pub.players.map(p => ({ ...p, currentPlacement: undefined, currentGuess: hide ? undefined : p.currentGuess })),
    };
  }

  getHostToken(): string {
    return this.hostToken;
  }

  setMasterSocketId(socketId: string): void {
    this.state.masterSocketId = socketId;
  }

  setHostConnected(connected: boolean): void {
    this.state.hostConnected = connected;
  }

  getId(): string {
    return this.state.id;
  }

  getMasterSocketId(): string {
    return this.state.masterSocketId;
  }

  addPlayer(socketId: string, name: string, persistentId?: string): Player {
    const cleanName = (name ?? '').toString().trim().slice(0, MAX_NAME_LENGTH);
    if (!cleanName) {
      throw new Error('Namnet får inte vara tomt');
    }
    if (this.state.players.some(p => p.id === socketId)) {
      throw new Error('Den här anslutningen är redan en spelare');
    }
    if (this.state.players.length >= MAX_PLAYERS) {
      throw new Error(`Spelet är fullt (max ${MAX_PLAYERS} spelare)`);
    }
    const range = this.state.startYearRange || { min: 1950, max: 2020 };
    const startYear = Math.floor(Math.random() * (range.max - range.min + 1)) + range.min;

    // If joining during 'playing' phase, mark as ready so they don't block the round
    const isReady = this.state.phase === 'playing';

    const player: Player = {
      id: socketId,
      name: cleanName,
      timeline: [],
      startYear,
      score: 0,
      isReady,
      connected: true,
      persistentId: persistentId || this.generatePersistentId(),
      ...createArtist(cleanName, {
        artistNames: this.state.players.map(p => p.artistName || ''),
        colors: this.state.players.map(p => p.avatarColor || ''),
      }),
    };
    this.state.players.push(player);
    return player;
  }

  private generatePersistentId(): string {
    return Math.random().toString(36).substring(2, 15) +
           Math.random().toString(36).substring(2, 15);
  }

  removePlayer(socketId: string): void {
    this.state.players = this.state.players.filter(p => p.id !== socketId);
  }

  getPlayer(socketId: string): Player | undefined {
    return this.state.players.find(p => p.id === socketId);
  }

  getPlayerByPersistentId(persistentId: string): Player | undefined {
    return this.state.players.find(p => p.persistentId === persistentId);
  }

  markPlayerDisconnected(socketId: string): Player | undefined {
    const player = this.state.players.find(p => p.id === socketId);
    if (player) {
      player.connected = false;
    }
    return player;
  }

  reconnectPlayer(persistentId: string, newSocketId: string): Player | null {
    const player = this.state.players.find(p => p.persistentId === persistentId);
    if (!player) {
      return null;
    }

    player.id = newSocketId;
    player.connected = true;

    return player;
  }

  setThemeLabel(label: string): void {
    this.state.themeLabel = label;
  }

  setSongs(songs: Song[], shuffle = true): void {
    this.state.songs = shuffle ? [...songs].sort(() => Math.random() - 0.5) : [...songs];
  }

  setStartYearRange(range: { min: number; max: number }): void {
    this.state.startYearRange = range;
  }

  setGameMode(mode: GameMode): void {
    this.state.gameMode = mode;
  }

  setPhase(phase: GameState['phase']): void {
    this.state.phase = phase;
  }

  startGame(): boolean {
    if (this.state.players.length === 0 || this.state.songs.length === 0) {
      return false;
    }
    this.state.phase = 'playing';
    this.nextRound();
    return true;
  }

  /**
   * Vinnaren är den med högst poäng. Vid lika poäng markeras alla i toppen som
   * delad seger; `winner` blir den första av dem så att befintliga skärmar fungerar.
   */
  private finishWithLeader(): void {
    const sorted = [...this.state.players].sort((a, b) => b.score - a.score);
    if (sorted.length > 0) {
      const top = sorted[0].score;
      const leaders = sorted.filter(p => p.score === top);
      this.state.winner = leaders[0];
      this.state.sharedWinners = leaders.length > 1 ? leaders.map(p => p.name) : undefined;
    }
    this.state.phase = 'finished';
    this.state.currentSong = null;
    this.state.answerDeadline = undefined;
  }

  nextRound(): Song | null {
    if (this.state.players.some(p => p.score >= 10)) {
      this.finishWithLeader();
      return null;
    }

    if (this.state.roundNumber >= this.state.songs.length) {
      // Låtarna tar slut: den som leder vinner.
      this.finishWithLeader();
      return null;
    }

    this.state.currentSong = this.state.songs[this.state.roundNumber];
    this.state.roundNumber++;
    this.state.phase = 'playing';
    this.state.answerDeadline = undefined;

    this.state.players.forEach(player => {
      player.isReady = false;
      player.currentPlacement = undefined;
      player.currentGuess = undefined;
    });

    return this.state.currentSong;
  }

  /** Värden hoppar över låten: ingen rättning, inga poäng, nästa låt direkt. */
  skipSong(): Song | null {
    if (this.state.phase !== 'playing' && this.state.phase !== 'reveal') return null;
    this.state.players.forEach(player => {
      player.currentPlacement = undefined;
      player.currentGuess = undefined;
      player.isReady = false;
    });
    this.state.phase = 'reveal'; // så att nextRound tillåts gå vidare
    return this.nextRound();
  }

  setAnswerDeadline(at: number | undefined): void {
    this.state.answerDeadline = at;
  }

  placeSong(playerId: string, position: number): boolean {
    if (this.state.phase !== 'playing') return false;

    const player = this.state.players.find(p => p.id === playerId);
    if (!player || !this.state.currentSong || player.isReady) return false;

    // Positionen måste peka på en plats som finns: 0..1 för första kortet, annars 0..antal kort.
    const maxPosition = player.timeline.length === 0 ? 1 : player.timeline.length;
    if (typeof position !== 'number' || !Number.isInteger(position) || position < 0 || position > maxPosition) {
      return false;
    }

    player.currentPlacement = {
      song: this.state.currentSong,
      position
    };
    player.isReady = true;
    return true;
  }

  allPlayersReady(): boolean {
    const connectedPlayers = this.state.players.filter(p => p.connected);
    return connectedPlayers.length > 0 &&
           connectedPlayers.every(p => p.isReady);
  }

  evaluateRound(): RoundResult[] | null {
    if (this.state.phase !== 'playing') {
      return null;
    }

    const results: RoundResult[] = [];

    this.state.players.forEach(player => {
      if (!player.currentPlacement || !this.state.currentSong) return;

      const { song, position } = player.currentPlacement;
      const timeline = player.timeline;

      let correct = false;

      if (timeline.length === 0) {
        // First card: position 0 = before startYear, position 1 = after startYear
        if (position === 0) {
          correct = song.year <= player.startYear;
        } else if (position === 1) {
          correct = song.year >= player.startYear;
        }
      } else if (position === 0) {
        correct = song.year <= timeline[0].year;
      } else if (position === timeline.length) {
        correct = song.year >= timeline[timeline.length - 1].year;
      } else {
        const before = timeline[position - 1];
        const after = timeline[position];
        correct = !!before && !!after && song.year >= before.year && song.year <= after.year;
      }

      if (correct) {
        player.timeline.splice(position, 0, song);
        player.score++;
      }

      results.push({
        playerId: player.id,
        playerName: player.name,
        correct,
        placedAt: position,
        correctYear: song.year
      });

      player.currentPlacement = undefined;
    });

    return results;
  }

  guessYear(playerId: string, year: number): boolean {
    if (this.state.phase !== 'playing') return false;
    if (this.state.gameMode !== 'timeline') return false;

    const player = this.state.players.find(p => p.id === playerId);
    if (!player || !this.state.currentSong || player.isReady) return false;

    if (typeof year !== 'number' || !Number.isInteger(year) || year < MIN_GUESS_YEAR || year > MAX_GUESS_YEAR) {
      return false;
    }

    player.currentGuess = year;
    player.isReady = true;
    return true;
  }

  evaluateTimelineRound(): RoundResult[] | null {
    if (this.state.phase !== 'playing') return null;
    if (!this.state.currentSong) return null;

    const correctYear = this.state.currentSong.year;
    const results: RoundResult[] = [];

    // Calculate distances for all players
    const playerGuesses = this.state.players
      .filter(p => p.currentGuess !== undefined)
      .map(p => ({
        player: p,
        guess: p.currentGuess!,
        distance: Math.abs(p.currentGuess! - correctYear)
      }));

    if (playerGuesses.length === 0) return results;

    // Find minimum distance (closest guess)
    const minDistance = Math.min(...playerGuesses.map(pg => pg.distance));

    // Award points to player(s) with closest guess
    playerGuesses.forEach(({ player, guess, distance }) => {
      const isExact = distance === 0;
      const wonRound = distance === minDistance;

      if (isExact) {
        // Exact match: 2 points
        player.score += 2;
      } else if (wonRound) {
        // Closest guess (but not exact): 1 point
        player.score += 1;
      }

      results.push({
        playerId: player.id,
        playerName: player.name,
        correct: isExact, // Exactly correct
        placedAt: 0, // Not used in timeline mode
        correctYear,
        guessedYear: guess,
        distance,
        wonRound
      });

      // Clear the guess for next round
      player.currentGuess = undefined;
    });

    return results;
  }

  checkWinner(): Player | null {
    if (!this.state.players.some(p => p.score >= 10)) return null;
    this.finishWithLeader();
    return this.state.winner;
  }

  getPlayers(): Player[] {
    return [...this.state.players];
  }
}
