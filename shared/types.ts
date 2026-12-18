export interface Song {
  id: string;
  title: string;
  artist: string;
  year: number;
  previewUrl?: string;
  albumCover?: string;
}

export interface SongSuggestion {
  title: string;
  artist: string;
  year: number;
}

export interface Player {
  id: string;
  name: string;
  timeline: Song[];
  startYear: number;
  score: number;
  isReady: boolean;
  connected: boolean;
  persistentId?: string;
  /** Påhittat scennamn, t.ex. "DJ Anna" (server/artistNames.ts). */
  artistName?: string;
  avatarColor?: string;
  currentPlacement?: { song: Song; position: number };
  currentGuess?: number; // For Timeline mode - the year they guessed
}

export type GameMode = 'before-or-after' | 'timeline';

export interface GameState {
  id: string;
  masterSocketId: string;
  /** false medan värdens webbläsare är frånkopplad (nådatid innan spelet raderas). */
  hostConnected: boolean;
  players: Player[];
  currentSong: Song | null;
  songs: Song[];
  phase: 'setup' | 'lobby' | 'playing' | 'reveal' | 'finished';
  gameMode: GameMode;
  /** Namnen på de valda temana, t.ex. "Rockklassiker, Hiphop & R&B" eller "Blandat". */
  themeLabel: string;
  roundNumber: number;
  winner: Player | null;
  /** Namn på alla som delade segern, om fler än en hade högst poäng. */
  sharedWinners?: string[];
  startYearRange?: { min: number; max: number };
  /** Tidpunkt (ms) då rundan avslöjas automatiskt, satt när första spelaren svarat. */
  answerDeadline?: number;
}

export interface RoundResult {
  playerId: string;
  playerName: string;
  correct: boolean;
  placedAt: number;
  correctYear: number;
  guessedYear?: number; // For Timeline mode
  distance?: number; // How far off from correct year
  wonRound?: boolean; // For Timeline mode - true if this player was closest
}

export interface SocketEvents {
  createGame: () => void;
  gameCreated: (data: { gameId: string; gameState: GameState; hostToken: string }) => void;

  /** Värden återtar sitt spel efter omladdning eller nätverksglapp. */
  reclaimGame: (data: { gameCode: string; hostToken: string }) => void;
  gameReclaimed: (data: { gameState: GameState; hostToken: string }) => void;
  hostDisconnected: (data: { graceSeconds: number }) => void;
  hostReconnected: () => void;

  /** Spelet finns inte längre (värden lämnade, ny kod, städning). */
  gameGone: (data: { reason: string }) => void;

  joinGame: (data: { gameCode: string; playerName: string; persistentId?: string }) => void;
  playerJoined: (data: { player: Player; gameState: GameState }) => void;

  reconnectPlayer: (data: { gameCode: string; persistentId: string }) => void;
  playerReconnected: (data: { player: Player; gameState: GameState }) => void;

  playerDisconnected: (data: { playerId: string; playerName: string }) => void;

  /** Värden väljer teman (tom lista = Blandat) och spelläge; servern plockar låtar ur låtbanken. */
  chooseThemes: (data: { themes: string[]; gameMode: GameMode }) => void;
  themesChosen: (data: { songCount: number; gameState: GameState }) => void;

  startGame: () => void;
  gameStarted: (gameState: GameState) => void;

  placeCard: (position: number) => void;
  cardPlaced: (data: { playerId: string; position: number }) => void;

  guessYear: (year: number) => void;
  yearGuessed: (data: { playerId: string; year: number }) => void;

  revealResults: () => void;
  resultsRevealed: (data: { results: RoundResult[]; gameState: GameState }) => void;

  /** Repliken DJ:n ska säga; värdens dator läser upp den med Macens röst. */
  djCommentary: (data: { text: string; song: Song }) => void;

  nextRound: () => void;
  skipSong: () => void;
  roundStarted: (gameState: GameState) => void;

  gameStateUpdate: (gameState: GameState) => void;
  error: (message: string) => void;
}
