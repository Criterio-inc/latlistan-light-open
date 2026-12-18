import { useEffect, useState } from 'react';
import { Play, Pause, SkipForward, Trophy, Disc3, AlertCircle, Radio, WifiOff, CheckCircle2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useSongPlayer } from '@/hooks/useSongPlayer';
import MusicEqualizer from './MusicEqualizer';
import type { Player, Song, RoundResult } from '@shared/types';

interface GameControlProps {
  currentSong: Song | null;
  roundNumber: number;
  players: Player[];
  onNextRound?: () => void;
  onRevealNow?: () => void;
  onSkipSong?: () => void;
  answerDeadline?: number;
  phase: 'playing' | 'reveal' | 'finished';
  isDJPlaying?: boolean;
  /** DJ:ns replik för rundan, visas som text (och läses upp om rösten är på). */
  djText?: string | null;
  results?: RoundResult[];
  gameMode?: 'before-or-after' | 'timeline';
}

export default function GameControl({ currentSong, roundNumber, players, onNextRound, onRevealNow, onSkipSong, answerDeadline, phase, isDJPlaying = false, djText = null, results = [], gameMode = 'before-or-after' }: GameControlProps) {
  const player = useSongPlayer();
  const isTimelineMode = gameMode === 'timeline';
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  // Nedräkning tills rundan avslöjas automatiskt (startar när första spelaren svarat).
  useEffect(() => {
    if (!answerDeadline || phase !== 'playing') { setSecondsLeft(null); return; }
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((answerDeadline - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [answerDeadline, phase]);

  // Klippet spelar under rundan och tystnar vid avslöjandet och när DJ:n pratar.
  useEffect(() => {
    if (isDJPlaying || phase !== 'playing' || !currentSong?.previewUrl) {
      player.pause();
      return;
    }
    player.play(currentSong.previewUrl);
  }, [currentSong?.id, currentSong?.previewUrl, phase, isDJPlaying]);

  const togglePlayback = () => {
    if (!currentSong?.previewUrl) return;
    if (player.isPlaying) player.pause();
    else player.play(currentSong.previewUrl);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[350px_1fr] gap-6">
      {/* LEFT COLUMN: Players */}
      <Card className="p-8 h-fit bg-black border-4 border-white shadow-2xl">
        <div className="space-y-4">
          {players
            .sort((a, b) => b.score - a.score)
            .map((player, idx) => (
              <div
                key={player.id}
                className={`flex items-center justify-between p-4 rounded-2xl border-2 ${
                  idx === 0 ? 'border-red-500 bg-red-500/10' : 'border-white/20 bg-white/5'
                } ${!player.connected ? 'opacity-60' : ''} hover:bg-white/10 transition-colors`}
                data-testid={`player-score-${idx}`}
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div
                    className={`w-14 h-14 rounded-full flex items-center justify-center font-bold text-white flex-shrink-0 text-xl border-3 border-white shadow-lg ${
                      idx === 0 ? 'ring-2 ring-red-500' : ''
                    }`}
                    style={{ backgroundColor: player.avatarColor || '#8B5CF6' }}
                  >
                    {player.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex flex-col min-w-0 flex-1">
                    <span className="font-black text-xl truncate text-white">{player.name}</span>
                    {player.artistName && (
                      <span className="text-sm text-white/70 italic truncate">
                        "{player.artistName}"
                      </span>
                    )}
                    <div className="flex gap-2 mt-1">
                      {!player.connected && (
                        <Badge variant="destructive" className="text-xs flex items-center gap-1">
                          <WifiOff className="w-3 h-3" />
                          Frånkopplad
                        </Badge>
                      )}
                      {player.connected && player.isReady && (
                        <Badge className="text-sm bg-green-500 text-white border-2 border-white font-black px-3 py-1">✓ Klar</Badge>
                      )}
                      {player.connected && !player.isReady && (
                        <Badge className="text-sm bg-yellow-400 text-black border-2 border-white font-black px-3 py-1">Väntar…</Badge>
                      )}
                    </div>
                  </div>
                </div>
                <div className="text-4xl font-mono font-black flex-shrink-0 ml-2 text-white">
                  {player.score}
                </div>
              </div>
            ))}
        </div>
      </Card>

      {/* RIGHT COLUMN: Game card and controls */}
      <div className="space-y-6">
        <Card className="p-8 bg-black border-4 border-white shadow-2xl">
          <div className="flex items-center justify-between mb-6 gap-4 flex-wrap">
            {/* Värdens kontroller: alltid en väg framåt */}
            <div className="flex gap-3 flex-wrap" data-testid="host-controls">
              {phase === 'playing' && (
                <>
                  <Button
                    size="lg"
                    onClick={onRevealNow}
                    disabled={isDJPlaying}
                    className="bg-yellow-400 hover:bg-yellow-300 text-black font-black border-4 border-white text-lg px-6"
                    data-testid="button-reveal-now"
                  >
                    Avslöja nu{secondsLeft !== null ? ` (${secondsLeft} s)` : ''}
                  </Button>
                  <Button
                    size="lg"
                    onClick={onSkipSong}
                    disabled={isDJPlaying}
                    className="bg-white/20 hover:bg-white/30 text-white font-bold border-2 border-white text-lg px-6"
                    data-testid="button-skip-song"
                  >
                    <SkipForward className="w-5 h-5 mr-2" />
                    Hoppa över låten
                  </Button>
                </>
              )}
              {phase === 'reveal' && (
                <Button
                  size="lg"
                  onClick={onNextRound}
                  disabled={isDJPlaying}
                  className="bg-yellow-400 hover:bg-yellow-300 text-black font-black border-4 border-white text-lg px-6"
                  data-testid="button-next-round"
                >
                  <Play className="w-5 h-5 mr-2" />
                  Nästa runda
                </Button>
              )}
            </div>
            <Badge className="text-2xl font-mono font-black px-8 py-4 bg-red-500 text-white border-4 border-white">
              {players.filter(p => p.connected && p.isReady).length}/{players.filter(p => p.connected).length} klara
            </Badge>
          </div>

        {currentSong && (
          <div className="bg-black/80 border-4 border-white rounded-3xl p-10 mb-6 shadow-2xl relative">
            {isDJPlaying ? (
              <div className="space-y-6">
                <div className="flex flex-col items-center justify-center py-6 relative">
                  {/* Red sound wave behind text */}
                  <div className="absolute inset-0 flex items-center justify-center opacity-30 scale-150">
                    <MusicEqualizer isPlaying={true} barCount={15} color="#ef4444" />
                  </div>
                  <Radio className="w-20 h-20 text-red-500 mb-4 animate-pulse relative z-10" />
                  <p className="text-4xl font-black text-red-500 mb-2 relative z-10">DJ:N PRATAR</p>
                  {djText && <p className="text-2xl text-white text-center max-w-3xl relative z-10" data-testid="text-dj-speaking">{djText}</p>}
                </div>
                <div className="flex items-center gap-6 bg-white/10 rounded-2xl p-6 border-2 border-white/20">
                  {currentSong.albumCover && (
                    <img
                      src={currentSong.albumCover}
                      alt={currentSong.title}
                      className="w-32 h-32 rounded-2xl shadow-lg border-4 border-white"
                    />
                  )}
                  <div className="flex-1">
                    <h3 className="text-2xl font-black text-white mb-2">{currentSong.title}</h3>
                    <p className="text-xl text-white/70 mb-3">{currentSong.artist}</p>
                    <div className="flex items-center gap-4">
                      <Badge className="text-2xl font-mono font-black px-6 py-2 bg-red-500 text-white border-4 border-white">
                        {currentSong.year}
                      </Badge>
                      {results.length > 0 && (
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-6 h-6 text-green-500" />
                          <span className="text-xl font-black text-white">
                            {isTimelineMode ? results.filter(r => r.wonRound).length : results.filter(r => r.correct).length}/{results.length} {isTimelineMode ? 'fick poäng' : 'rätt'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : phase === 'playing' ? (
              <div className="relative overflow-hidden">
                {player.isPlaying && (
                  <>
                    <div className="absolute inset-0 bg-gradient-to-r from-red-500/10 via-red-500/10 to-red-500/10 animate-pulse" />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="w-64 h-64 bg-red-500/10 rounded-full animate-ping" style={{ animationDuration: '2s' }} />
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="w-48 h-48 bg-red-500/10 rounded-full animate-ping" style={{ animationDuration: '1.5s', animationDelay: '0.3s' }} />
                    </div>
                  </>
                )}
                <div className="relative flex flex-col items-center justify-center py-12">
                  <div className={`text-9xl font-bold mb-6 ${player.isPlaying ? 'text-red-500 animate-pulse' : 'text-red-500/50'}`}>?</div>
                  {currentSong?.previewUrl ? (
                    <>
                      <div className="mb-6 scale-150">
                        <MusicEqualizer isPlaying={player.isPlaying} barCount={7} color="#ef4444" />
                      </div>
                      <Button
                        onClick={togglePlayback}
                        variant="outline"
                        className="bg-black/60 border-white/40 text-white hover:bg-black/80"
                        data-testid="button-toggle-playback"
                      >
                        {player.isPlaying ? <><Pause className="w-5 h-5 mr-2" />Pausa</> : <><Play className="w-5 h-5 mr-2" />Spela</>}
                      </Button>
                      {player.error && <p className="mt-4 text-lg text-yellow-300" data-testid="text-player-error">{player.error}</p>}
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-3 mb-4">
                        <AlertCircle className="w-8 h-8 text-white/70" />
                        <p className="text-2xl font-bold text-white">
                          Ingen musik till den här låten
                        </p>
                      </div>
                      <p className="text-lg text-white/70">
                        Klippet saknas. Hoppa över låten om ingen känner igen den.
                      </p>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-6">
                {djText && (
                  <div className="absolute top-3 right-3 left-3 sm:left-auto sm:max-w-md text-base font-bold text-yellow-200 bg-black/80 border border-yellow-400 rounded-lg px-3 py-2" data-testid="text-dj-line">
                    DJ: {djText}
                  </div>
                )}
                {currentSong.albumCover && (
                  <img
                    src={currentSong.albumCover}
                    alt={currentSong.title}
                    className="w-32 h-32 rounded-2xl shadow-lg border-4 border-white"
                  />
                )}
                <div className="flex-1">
                  <h3 className="text-2xl font-black text-white mb-2">{currentSong.title}</h3>
                  <p className="text-xl text-white/70 mb-3">{currentSong.artist}</p>
                  <Badge className="text-2xl font-mono font-black px-6 py-2 bg-red-500 text-white border-4 border-white">
                    {currentSong.year}
                  </Badge>
                </div>
              </div>
            )}
          </div>
        )}

        </Card>

        {/* Timeline Visualization for Timeline Mode */}
        {isTimelineMode && phase === 'reveal' && currentSong && results.length > 0 && (
          <Card className="p-3 bg-black border-4 border-white shadow-2xl">
            <h3 className="text-lg font-black text-red-500 mb-2 text-center">ÅRTAL</h3>
            <div className="relative h-20">
              {/* Timeline line - stretching wider across screen */}
              <div className="absolute top-1/2 left-2 right-2 h-1 bg-gradient-to-r from-red-500 via-white to-red-500 transform -translate-y-1/2 rounded-full shadow-lg" />

              {/* Year markers */}
              {(() => {
                const allYears = results
                  .filter(r => r.guessedYear !== undefined)
                  .map(r => ({ ...r, year: r.guessedYear!, player: players.find(p => p.id === r.playerId) }))
                  .concat([{ playerId: 'correct', playerName: '★', year: currentSong.year, correctYear: currentSong.year, wonRound: false, correct: true, placedAt: 0, player: undefined }]);

                const minYear = Math.min(...allYears.map(y => y.year)) - 3;
                const maxYear = Math.max(...allYears.map(y => y.year)) + 3;
                const yearRange = maxYear - minYear;

                return allYears.map((item, idx) => {
                  const position = ((item.year - minYear) / yearRange) * 100;
                  const isCorrectAnswer = item.playerName === '★';
                  const isExactGuess = !isCorrectAnswer && item.distance === 0; // Player guessed exactly right
                  const isWinner = item.wonRound;

                  return (
                    <div
                      key={idx}
                      className="absolute transform -translate-x-1/2 transition-all duration-500"
                      style={{
                        left: `calc(2% + ${position * 0.96}%)`,
                        top: isCorrectAnswer ? '0%' : idx % 2 === 0 ? '15%' : '50%'
                      }}
                    >
                      {/* Avatar/Marker */}
                      <div className={`relative ${isCorrectAnswer || isExactGuess ? 'scale-110 animate-pulse' : ''}`}>
                        <div
                          className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs border-2 shadow-2xl ${
                            isCorrectAnswer
                              ? 'bg-red-500 border-white text-white text-xl'
                              : isExactGuess
                              ? 'bg-green-400 border-white text-white text-lg animate-bounce'
                              : isWinner
                              ? 'bg-red-500 border-white text-white'
                              : 'bg-white/20 border-white text-white'
                          }`}
                          style={!isCorrectAnswer && !isExactGuess && item.player?.avatarColor ? { backgroundColor: item.player.avatarColor, borderColor: 'white' } : {}}
                        >
                          {isCorrectAnswer ? '★' : isExactGuess ? '★★' : item.playerName?.substring(0, 2).toUpperCase()}
                        </div>
                        {/* Name and year label */}
                        <div className="absolute top-12 left-1/2 transform -translate-x-1/2 whitespace-nowrap text-center">
                          <div className={`font-black text-xs ${isCorrectAnswer || isExactGuess ? 'text-green-400' : isWinner ? 'text-red-500' : 'text-white'}`}>
                            {isCorrectAnswer ? 'RÄTT SVAR' : item.playerName}
                            {isExactGuess && ' 🎯'}
                          </div>
                          <div className="font-mono text-sm font-black text-white bg-black px-1.5 py-0.5 rounded-lg border border-white mt-0.5">
                            {item.year}
                          </div>
                          {!isCorrectAnswer && item.distance !== undefined && (
                            <div className={`text-xs font-bold mt-0.5 ${isExactGuess ? 'text-green-400' : 'text-red-500'}`}>
                              {isExactGuess ? '+2p!' : `±${item.distance}`}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
