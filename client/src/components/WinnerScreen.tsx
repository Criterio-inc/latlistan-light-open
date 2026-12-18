import { useEffect, useRef } from 'react';
import { Trophy, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import WinnerConfetti from './WinnerConfetti';
import Shell from '@/components/Shell';
import type { Player } from '@shared/types';

interface WinnerScreenProps {
  winner: Player;
  allPlayers: Player[];
  sharedWinners?: string[];
  onNewGame?: () => void;
}

export default function WinnerScreen({ winner, allPlayers, sharedWinners, onNewGame }: WinnerScreenProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    // Check if content overflows
    const hasOverflow = container.scrollHeight > container.clientHeight;
    if (!hasOverflow) return;

    let scrollPosition = 0;
    const scrollSpeed = 0.5; // pixels per frame
    const pauseAtEdges = 2000; // ms to pause at top/bottom
    let isPaused = true;
    let pauseTimeout: NodeJS.Timeout;

    const scroll = () => {
      if (isPaused) return;

      scrollPosition += scrollSpeed;
      const maxScroll = container.scrollHeight - container.clientHeight;

      if (scrollPosition >= maxScroll) {
        // Reached bottom, pause and reset
        container.scrollTop = maxScroll;
        isPaused = true;
        pauseTimeout = setTimeout(() => {
          scrollPosition = 0;
          container.scrollTop = 0;
          isPaused = true;
          pauseTimeout = setTimeout(() => {
            isPaused = false;
          }, pauseAtEdges);
        }, pauseAtEdges);
      } else {
        container.scrollTop = scrollPosition;
      }
    };

    // Start after initial pause
    pauseTimeout = setTimeout(() => {
      isPaused = false;
    }, pauseAtEdges);

    const intervalId = setInterval(scroll, 16); // ~60fps

    return () => {
      clearInterval(intervalId);
      clearTimeout(pauseTimeout);
    };
  }, [allPlayers]);
  return (
    <Shell wide>
      <WinnerConfetti trigger={true} />
      <div className="w-full">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">

          {/* LEFT COLUMN: Winner */}
          <Card className="p-10 bg-black border-4 border-white shadow-2xl flex flex-col items-center justify-center">
            <div className="inline-flex items-center justify-center w-40 h-40 rounded-full bg-red-500 border-4 border-white mb-6 shadow-2xl">
              <Trophy className="w-20 h-20 text-white" />
            </div>
            <h1 className="text-7xl font-black mb-4 text-white text-center font-display" >GRATTIS!</h1>
            <div className="inline-flex items-center gap-3 mb-3">
              <Sparkles className="w-8 h-8 text-red-500" />
              <h2 className="text-5xl font-black text-white text-center" data-testid="text-winner-name">
              {sharedWinners && sharedWinners.length > 1 ? sharedWinners.join(' & ') : winner.name}
            </h2>
            {sharedWinners && sharedWinners.length > 1 && (
              <p className="text-2xl text-yellow-300 font-bold text-center mt-2" data-testid="text-shared-win">Delad seger!</p>
            )}
              <Sparkles className="w-8 h-8 text-red-500" />
            </div>
            {winner.artistName && (
              <p className="text-3xl text-white/80 italic mb-3 text-center">
                "{winner.artistName}"
              </p>
            )}
            <p className="text-2xl text-white/70 font-bold text-center">vann spelet!</p>
          </Card>

          {/* RIGHT COLUMN: Final Standings */}
          <Card className="p-10 bg-black border-4 border-white shadow-2xl">
            <h3 className="text-3xl font-black mb-6 text-white">Slutställning</h3>
            <div ref={scrollContainerRef} className="space-y-4 max-h-[500px] overflow-y-auto scroll-smooth" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
              {allPlayers
                .sort((a, b) => b.score - a.score)
                .map((player, idx) => (
                  <div
                    key={player.id}
                    className={`flex items-center justify-between p-4 rounded-2xl border-2 ${
                      idx === 0 ? 'border-red-500 bg-red-500/10' : 'border-white/20 bg-white/5'
                    }`}
                    data-testid={`final-score-${idx}`}
                  >
                    <div className="flex items-center gap-4">
                      <div
                        className={`w-16 h-16 rounded-full flex items-center justify-center font-bold text-xl border-4 border-white shadow-lg ${
                          idx === 0 ? 'bg-red-500 text-white' : 'bg-white/20 text-white'
                        }`}
                        style={player.avatarColor && idx !== 0 ? { backgroundColor: player.avatarColor } : {}}
                      >
                        {idx === 0 ? '🏆' : idx + 1}
                      </div>
                      <div className="flex flex-col">
                        <span className="font-black text-2xl text-white">{player.name}</span>
                        {player.artistName && (
                          <span className="text-sm text-white/70 italic">
                            "{player.artistName}"
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-5xl font-mono font-black text-white">
                      {player.score}
                    </div>
                  </div>
                ))}
            </div>
          </Card>
        </div>

        <Button
          size="lg"
          className="w-full text-2xl py-8 mt-8 bg-red-500 hover:bg-red-600 text-white font-black border-4 border-white shadow-2xl"
          onClick={onNewGame}
          data-testid="button-new-game"
        >
          Nytt spel
        </Button>
      </div>
    </Shell>
  );
}
