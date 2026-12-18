import type { ReactNode } from 'react';

interface ShellProps {
  children: ReactNode;
  /** Sådant som hör hemma i sidhuvudet till höger om loggan: lampor, ljudknapp, spelkod. */
  header?: ReactNode;
  /** Bred layout (värdens skärmar) eller smal (gästens mobil och formulär). */
  wide?: boolean;
  /** Centrera innehållet vertikalt (formulär) eller lägg det högst upp (spelvyer). */
  center?: boolean;
  /** Extra utrymme längst ner, för gästens tidslinje som ligger fast i botten. */
  bottomSpace?: boolean;
}

/**
 * Gemensam ram för alla skärmar: bakgrund, sidhuvud med loggan, och ett innehållsområde
 * som aldrig krockar med loggan. Bakgrundsbilden och loggan finns bara här.
 */
export default function Shell({ children, header, wide = false, center = true, bottomSpace = false }: ShellProps) {
  return (
    <div className={`app-bg min-h-screen relative flex flex-col ${bottomSpace ? 'pb-80' : ''}`}>
      <header className="relative z-20 flex items-center justify-between gap-4 px-4 py-3 sm:px-8 sm:py-4">
        <a href="/" className="shrink-0 flex items-center gap-3" aria-label="Låtlistan Light, till startsidan">
          <img src="/icon-192.png" alt="" className="h-16 w-16 sm:h-24 sm:w-24 md:h-28 md:w-28 rounded-[22%] shadow-[4px_4px_0_#000] -rotate-3" />
          <span className="font-logo text-5xl sm:text-6xl md:text-7xl">LÅTLISTAN</span>
          <span className="self-start mt-2 rounded-lg bg-yellow-400 text-black font-black text-sm sm:text-base px-2 py-0.5 rotate-3 shadow-[2px_2px_0_#000]">LIGHT</span>
        </a>
        {header && <div className="flex items-center justify-end gap-3 flex-wrap min-w-0">{header}</div>}
      </header>
      <main className={`relative z-10 flex-1 flex flex-col px-4 pb-6 sm:px-8 ${center ? 'justify-center' : 'justify-start'}`}>
        <div className={`w-full mx-auto ${wide ? 'max-w-7xl' : 'max-w-xl'}`}>
          {children}
        </div>
      </main>
    </div>
  );
}
