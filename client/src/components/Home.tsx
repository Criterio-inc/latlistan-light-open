import Shell from "@/components/Shell";

interface HomeProps {
  onSelectMaster?: () => void;
  onSelectPlayer?: () => void;
}

export default function Home({ onSelectMaster, onSelectPlayer }: HomeProps) {
  return (
    <Shell>
      <div className="flex flex-col gap-4 sm:gap-6 items-stretch">
        <button
          className="font-display text-3xl sm:text-5xl py-6 sm:py-9 px-6 bg-yellow-400 text-black shadow-2xl rounded-2xl border-4 border-black/20 transition-transform hover:scale-[1.03] active:scale-[0.99]"
          onClick={onSelectMaster}
          data-testid="button-start-master"
        >
          Starta spel
        </button>

        <button
          className="font-display text-3xl sm:text-5xl py-6 sm:py-9 px-6 bg-orange-500 text-white shadow-2xl rounded-2xl border-4 border-black/20 transition-transform hover:scale-[1.03] active:scale-[0.99]"
          onClick={onSelectPlayer}
          data-testid="button-join-player"
        >
          Gå med
        </button>
        <p className="text-white/80 text-center text-sm sm:text-base">
          Värden startar spelet på datorn. Gästerna går med från mobilen genom att skanna QR-koden på skärmen.
        </p>
      </div>
    </Shell>
  );
}
