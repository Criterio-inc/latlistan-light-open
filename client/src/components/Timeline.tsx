import { Plus, Lock } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { Song } from '@shared/types';

interface TimelineProps {
  timeline: Song[];
  startYear: number;
  onPlaceCard?: (position: number) => void;
  onConfirmPlacement?: () => void;
  highlightPosition?: number;
  confirmedPosition?: number;
}

export default function Timeline({ timeline, startYear, onPlaceCard, onConfirmPlacement, highlightPosition, confirmedPosition }: TimelineProps) {
  return (
    <div className="px-2">

      <div className="flex gap-2 overflow-x-auto pb-4 snap-x snap-mandatory scrollbar-thin">
        {timeline.length === 0 ? (
          <div className="min-w-full flex items-center justify-center gap-2">
            <Card
              className={`min-w-[140px] w-[140px] h-56 flex flex-col items-center justify-center snap-start bg-black border-4 border-white shadow-xl ${
                confirmedPosition === 0 ? 'border-green-500' : highlightPosition === 0 ? 'ring-4 ring-red-500 cursor-pointer hover-elevate active-elevate-2' : 'cursor-pointer hover-elevate active-elevate-2'
              }`}
              onClick={() => confirmedPosition === undefined && onPlaceCard?.(0)}
              data-testid="slot-before-start"
            >
              {confirmedPosition === 0 ? (
                <>
                  <Lock className="w-12 h-12 text-green-500 mb-2" />
                  <p className="text-sm text-white font-bold">Före {startYear}</p>
                  <p className="text-xs text-white/75 mt-2">Låst</p>
                </>
              ) : highlightPosition === 0 ? (
                <Button
                  size="lg"
                  className="w-full text-lg py-6 bg-red-500 hover:bg-red-600 text-white font-black border-2 border-white mx-4"
                  onClick={(e) => {
                    e.stopPropagation();
                    onConfirmPlacement?.();
                  }}
                >
                  <span className="text-center">Bekräfta<br/>Före {startYear}</span>
                </Button>
              ) : (
                <>
                  <Plus className="w-12 h-12 text-white mb-2" />
                  <p className="text-sm text-white/70 font-bold">Före {startYear}</p>
                </>
              )}
            </Card>

            <Card className="min-w-[140px] w-[140px] h-56 flex flex-col items-center justify-center bg-red-500/20 border-4 border-white border-dashed shadow-xl" data-testid="card-start-year">
              <Badge className="text-xl font-mono font-black px-4 py-2 bg-red-500 text-white border-2 border-white">
                {startYear}
              </Badge>
              <p className="text-xs text-white font-bold mt-2">Startår</p>
            </Card>

            <Card
              className={`min-w-[140px] w-[140px] h-56 flex flex-col items-center justify-center snap-start bg-black border-4 border-white shadow-xl ${
                confirmedPosition === 1 ? 'border-green-500' : highlightPosition === 1 ? 'ring-4 ring-red-500 cursor-pointer hover-elevate active-elevate-2' : 'cursor-pointer hover-elevate active-elevate-2'
              }`}
              onClick={() => confirmedPosition === undefined && onPlaceCard?.(1)}
              data-testid="slot-after-start"
            >
              {confirmedPosition === 1 ? (
                <>
                  <Lock className="w-12 h-12 text-green-500 mb-2" />
                  <p className="text-sm text-white font-bold">Efter {startYear}</p>
                  <p className="text-xs text-white/75 mt-2">Låst</p>
                </>
              ) : highlightPosition === 1 ? (
                <Button
                  size="lg"
                  className="w-full text-lg py-6 bg-red-500 hover:bg-red-600 text-white font-black border-2 border-white mx-4"
                  onClick={(e) => {
                    e.stopPropagation();
                    onConfirmPlacement?.();
                  }}
                >
                  <span className="text-center">Bekräfta<br/>Efter {startYear}</span>
                </Button>
              ) : (
                <>
                  <Plus className="w-12 h-12 text-white mb-2" />
                  <p className="text-sm text-white/70 font-bold">Efter {startYear}</p>
                </>
              )}
            </Card>
          </div>
        ) : (
          <>
            <Card
              className={`min-w-[120px] w-[120px] h-56 flex flex-col items-center justify-center snap-start bg-black border-4 border-white shadow-xl ${
                confirmedPosition === 0 ? 'border-green-500' : highlightPosition === 0 ? 'ring-4 ring-red-500 cursor-pointer hover-elevate active-elevate-2' : 'cursor-pointer hover-elevate active-elevate-2'
              }`}
              onClick={() => confirmedPosition === undefined && onPlaceCard?.(0)}
              data-testid="slot-0"
            >
              {confirmedPosition === 0 ? (
                <>
                  <Lock className="w-10 h-10 text-green-500 mb-2" />
                  <p className="text-xs text-white font-bold">Före {timeline[0].year}</p>
                  <p className="text-xs text-white/75 mt-1">Låst</p>
                </>
              ) : highlightPosition === 0 ? (
                <Button
                  size="lg"
                  className="w-full text-sm py-6 bg-red-500 hover:bg-red-600 text-white font-black border-2 border-white mx-3"
                  onClick={(e) => {
                    e.stopPropagation();
                    onConfirmPlacement?.();
                  }}
                >
                  <span className="text-center leading-tight">Bekräfta<br/>Före {timeline[0].year}</span>
                </Button>
              ) : (
                <>
                  <Plus className="w-10 h-10 text-white mb-2" />
                  <p className="text-xs text-white/70 font-bold">Före {timeline[0].year}</p>
                </>
              )}
            </Card>

            {timeline.map((song, idx) => {
              const nextSong = timeline[idx + 1];
              const showPlaceholder = !nextSong || song.year !== nextSong.year;

              return (
                <div key={song.id} className="flex gap-2 snap-start">
                  <Card className="min-w-[140px] w-[140px] h-56 p-2 flex flex-col bg-black border-4 border-white shadow-xl">
                    {song.albumCover && (
                      <img
                        src={song.albumCover}
                        alt={song.title}
                        className="w-full h-24 object-cover rounded-lg mb-1 border-2 border-white"
                      />
                    )}
                    <Badge className="text-base font-mono font-black mb-1 self-start bg-red-500 text-white border-2 border-white px-2 py-1">
                      {song.year}
                    </Badge>
                    <h4 className="font-bold text-xs line-clamp-2 text-white">{song.title}</h4>
                    <p className="text-xs text-white/80 line-clamp-1">{song.artist}</p>
                  </Card>

                  {showPlaceholder && (
                    <Card
                      className={`min-w-[120px] w-[120px] h-56 flex flex-col items-center justify-center bg-black border-4 border-white shadow-xl ${
                        confirmedPosition === idx + 1 ? 'border-green-500' : highlightPosition === idx + 1 ? 'ring-4 ring-red-500 cursor-pointer hover-elevate active-elevate-2' : 'cursor-pointer hover-elevate active-elevate-2'
                      }`}
                      onClick={() => confirmedPosition === undefined && onPlaceCard?.(idx + 1)}
                      data-testid={`slot-${idx + 1}`}
                    >
                      {confirmedPosition === idx + 1 ? (
                        <>
                          <Lock className="w-10 h-10 text-green-500 mb-2" />
                          <p className="text-xs text-white font-bold text-center px-2">
                            {nextSong ? `Mellan ${song.year} och ${nextSong.year}` : `Efter ${song.year}`}
                          </p>
                          <p className="text-xs text-white/75 mt-1">Låst</p>
                        </>
                      ) : highlightPosition === idx + 1 ? (
                        <Button
                          size="lg"
                          className="w-full text-sm py-6 bg-red-500 hover:bg-red-600 text-white font-black border-2 border-white mx-3"
                          onClick={(e) => {
                            e.stopPropagation();
                            onConfirmPlacement?.();
                          }}
                        >
                          <span className="text-center leading-tight">
                            Bekräfta<br/>
                            {nextSong ? `Mellan ${song.year} och ${nextSong.year}` : `Efter ${song.year}`}
                          </span>
                        </Button>
                      ) : (
                        <>
                          <Plus className="w-10 h-10 text-white mb-2" />
                          <p className="text-xs text-white/70 font-bold text-center px-2">
                            {nextSong ? `Mellan ${song.year} och ${nextSong.year}` : `Efter ${song.year}`}
                          </p>
                        </>
                      )}
                    </Card>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}
