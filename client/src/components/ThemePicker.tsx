import { useEffect, useState } from 'react';
import { Loader2, Volume2, VolumeX, Check } from 'lucide-react';
import Shell from '@/components/Shell';
import { THEMES } from '@shared/themes';
import type { GameMode } from '@shared/types';

type ThemeCount = { id: string; count: number };
type Status = { music?: { ok: boolean; message: string }; themes?: ThemeCount[] };

interface ThemePickerProps {
  onConfirm: (themes: string[], gameMode: GameMode) => void;
  /** Felmeddelande från servern; tar oss tillbaka till valet. */
  confirmError?: string | null;
  dj: { enabled: boolean; setEnabled: (on: boolean) => void; available: boolean; speak: (text: string) => Promise<void> };
}

/** Värdens första skärm: välj teman (inga valda = Blandat) och spelläge. */
export default function ThemePicker({ onConfirm, confirmError = null, dj }: ThemePickerProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [gameMode, setGameMode] = useState<GameMode>('before-or-after');
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/status').then(r => r.json()).then(setStatus).catch(() => setStatus({}));
  }, []);

  useEffect(() => {
    if (confirmError) setBusy(false);
  }, [confirmError]);

  const countFor = (id: string) => status?.themes?.find(t => t.id === id)?.count;
  const toggle = (id: string) => setSelected(prev => prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id]);

  const confirm = () => {
    if (busy) return;
    setBusy(true);
    onConfirm(selected, gameMode);
  };

  const musicLamp = status?.music && (
    <div
      title={status.music.message}
      className={`flex items-center gap-2 px-3 py-1 rounded-full border-2 text-sm font-bold ${
        status.music.ok ? 'bg-green-500/20 border-green-400 text-green-200' : 'bg-red-500/20 border-red-400 text-red-200'
      }`}
      data-testid="lamp-music"
    >
      <span className={`w-3 h-3 rounded-full ${status.music.ok ? 'bg-green-400' : 'bg-red-500'}`} />
      Låtklipp
    </div>
  );

  if (busy) {
    return (
      <Shell header={musicLamp}>
        <div className="text-center">
          <div className="bg-yellow-400 border-4 border-black/20 rounded-3xl p-10 shadow-2xl mb-8">
            <p className="font-display text-3xl sm:text-4xl text-black">Plockar fram kvällens låtar</p>
          </div>
          <Loader2 className="w-14 h-14 animate-spin text-yellow-400 mx-auto" />
        </div>
      </Shell>
    );
  }

  const mixed = selected.length === 0;

  return (
    <Shell wide header={musicLamp}>
      {status?.music && !status.music.ok && (
        <p className="mb-4 text-yellow-200 font-bold" data-testid="status-explanation">{status.music.message}</p>
      )}
      {confirmError && (
        <p className="mb-4 bg-red-600 text-white font-bold rounded-xl px-4 py-3" data-testid="text-confirm-error">{confirmError}</p>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start">
        <section className="bg-black/85 border-2 border-white/30 rounded-3xl shadow-2xl p-5">
          <p className="text-white font-bold text-xl mb-1">Välj musik</p>
          <p className="text-white/70 mb-4">Välj ett eller flera teman. Väljer du inget blir det Blandat, med lite av allt.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              onClick={() => setSelected([])}
              className={`text-left px-4 py-3 rounded-xl border-2 transition-colors sm:col-span-2 ${
                mixed ? 'bg-yellow-400 text-black border-yellow-400' : 'bg-white/5 text-white border-white/30 hover:border-white/60'
              }`}
              aria-pressed={mixed}
              data-testid="theme-blandat"
            >
              <div className="font-bold text-lg flex items-center gap-2">{mixed && <Check className="w-5 h-5" />}Blandat</div>
              <div className="text-sm opacity-80">Alla teman i en hög, från sextiotal till i dag</div>
            </button>
            {THEMES.map(theme => {
              const on = selected.includes(theme.id);
              const count = countFor(theme.id);
              return (
                <button
                  key={theme.id}
                  onClick={() => toggle(theme.id)}
                  className={`text-left px-4 py-3 rounded-xl border-2 transition-colors ${
                    on ? 'bg-yellow-400 text-black border-yellow-400' : 'bg-white/5 text-white border-white/30 hover:border-white/60'
                  }`}
                  aria-pressed={on}
                  data-testid={`theme-${theme.id}`}
                >
                  <div className="font-bold text-lg flex items-center gap-2">
                    {on && <Check className="w-5 h-5" />}
                    {theme.name}
                    {count !== undefined && <span className="ml-auto text-sm font-normal opacity-70">{count} låtar</span>}
                  </div>
                  <div className="text-sm opacity-80">{theme.description}</div>
                </button>
              );
            })}
          </div>
        </section>

        <aside className="bg-black/85 border-2 border-white/30 rounded-3xl shadow-2xl p-5 space-y-5">
          <div>
            <p className="text-white font-bold text-lg mb-3">Spelläge</p>
            <div className="grid grid-cols-1 gap-3">
              {([
                ['before-or-after', 'Före eller efter', 'Enklare: placera kortet före eller efter de kort du har'],
                ['timeline', 'Årtal', 'Svårare: gissa årtalet. Närmast får 1 poäng, exakt rätt får 2'],
              ] as [GameMode, string, string][]).map(([mode, title, desc]) => (
                <button
                  key={mode}
                  onClick={() => setGameMode(mode)}
                  className={`text-left px-4 py-3 rounded-xl border-2 transition-colors ${
                    gameMode === mode ? 'bg-yellow-400 text-black border-yellow-400' : 'bg-white/5 text-white border-white/30 hover:border-white/60'
                  }`}
                  aria-pressed={gameMode === mode}
                  data-testid={`button-mode-${mode === 'timeline' ? 'timeline' : 'before-after'}`}
                >
                  <div className="font-bold text-lg">{title}</div>
                  <div className="text-sm opacity-80">{desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-white font-bold text-lg mb-2">DJ</p>
            {dj.available ? (
              <div className="flex gap-3">
                <button
                  onClick={() => dj.setEnabled(!dj.enabled)}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-white/30 text-white hover:border-white/60"
                  data-testid="button-dj-toggle"
                >
                  {dj.enabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                  {dj.enabled ? 'DJ:n pratar' : 'DJ:n är tyst'}
                </button>
                <button
                  onClick={() => dj.speak('Hej allihop! Jag är kvällens DJ. Nu kör vi!')}
                  disabled={!dj.enabled}
                  className="px-4 py-3 rounded-xl border-2 border-white/30 text-white hover:border-white/60 disabled:opacity-40"
                  data-testid="button-dj-test"
                >
                  Provlyssna
                </button>
              </div>
            ) : (
              <p className="text-white/70 text-sm">Datorn har ingen svensk röst, så DJ:n visar sina repliker som text.</p>
            )}
          </div>

          <button
            className="font-display w-full text-xl sm:text-2xl py-5 rounded-2xl bg-yellow-400 text-black shadow-xl border-4 border-black/20 transition-transform hover:scale-[1.02]"
            onClick={confirm}
            data-testid="button-confirm-themes"
          >
            {mixed ? 'Kör Blandat' : `Kör ${selected.length === 1 ? 'temat' : `${selected.length} teman`}`}
          </button>
        </aside>
      </div>
    </Shell>
  );
}
