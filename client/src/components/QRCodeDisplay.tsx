import { QRCodeSVG } from 'qrcode.react';
import { User } from 'lucide-react';
import { useState, useEffect } from 'react';
import Shell from '@/components/Shell';
import type { Player } from '@shared/types';

interface QRCodeDisplayProps {
  gameCode: string;
  playerCount: number;
  players: Player[];
  onStartGame?: () => void;
}

export default function QRCodeDisplay({ gameCode, playerCount, players, onStartGame }: QRCodeDisplayProps) {
  const [baseUrl, setBaseUrl] = useState<string>(window.location.origin);
  const [publicUrl, setPublicUrl] = useState<string | null>(null);

  useEffect(() => {
    // Adressen gästerna ska nå: publik tunnel om den finns, annars datorns adress på hemmanätet.
    // "localhost" duger aldrig, för det betyder "den här datorn" även på gästens mobil.
    fetch('/api/status?quick=1')
      .then(res => res.json())
      .then(data => {
        if (data.publicUrl) { setPublicUrl(data.publicUrl); setBaseUrl(data.publicUrl); }
        else if (data.lanUrl) setBaseUrl(data.lanUrl);
      })
      .catch(err => console.error('Kunde inte hämta serverstatus:', err));
  }, []);

  const joinUrl = `${baseUrl}/join/${gameCode}`;

  return (
    <Shell wide center={false}>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
        <section className="bg-black/85 border-2 border-white/30 rounded-3xl shadow-2xl p-6 sm:p-8 text-center">
          <p className="text-white/80 font-bold text-lg mb-3">Skanna med mobilkameran</p>
          <div className="inline-block p-5 bg-white rounded-2xl shadow-xl mb-6">
            <QRCodeSVG value={joinUrl} size={280} level="H" includeMargin={false} />
          </div>
          <p className="text-white/80 font-bold mb-2">Spelkod</p>
          <p className="font-mono font-black text-5xl sm:text-6xl tracking-widest text-yellow-400 mb-6" data-testid="text-game-code">{gameCode}</p>
          <button
            className={`font-display w-full text-2xl py-5 rounded-2xl bg-yellow-400 text-black shadow-xl border-4 border-black/20 transition-transform ${
              playerCount === 0 ? 'opacity-40 cursor-not-allowed' : 'hover:scale-[1.02]'
            }`}
            onClick={onStartGame}
            disabled={playerCount === 0}
            data-testid="button-start-game"
          >
            Starta spelet
          </button>
          <p className="text-white/75 text-sm mt-4">
            Eller gå till <span className="font-mono">{baseUrl}</span> och skriv in koden
          </p>
          {publicUrl && <p className="text-xs text-green-300 mt-2">✓ Publik adress aktiv: gäster kan ansluta var de än är</p>}
        </section>

        <section className="bg-black/85 border-2 border-white/30 rounded-3xl shadow-2xl p-6 sm:p-8">
          <h2 className="text-white font-bold text-lg mb-4">
            {players.length === 0 ? 'Väntar på spelare…' : `${players.length} ${players.length === 1 ? 'spelare' : 'spelare'} i lobbyn`}
          </h2>
          <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
            {players.length === 0 ? (
              <div className="text-center py-16">
                <User className="w-16 h-16 text-white/40 mx-auto mb-3" />
                <p className="text-white/75">Skanna QR-koden för att gå med</p>
              </div>
            ) : players.map((player, index) => (
              <div key={player.id} className="flex items-center gap-4 p-3 bg-white/10 rounded-2xl border border-white/20">
                <div className="relative shrink-0">
                  <div className="w-14 h-14 rounded-full border-2 border-white flex items-center justify-center text-2xl font-black text-white" style={{ backgroundColor: player.avatarColor || '#FFC107' }}>
                    {player.name.charAt(0).toUpperCase()}
                  </div>
                  {!player.connected && (
                    <div className="absolute inset-0 bg-gray-500/70 rounded-full flex items-center justify-center text-xs font-bold text-white" title="Frånkopplad">!</div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-lg font-bold text-white truncate">{player.name}</p>
                  {player.artistName && (
                    <p className="text-sm text-white/80 truncate">"{player.artistName}"</p>
                  )}
                </div>
                <span className="font-mono text-white/60">#{index + 1}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </Shell>
  );
}
