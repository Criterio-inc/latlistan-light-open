import os from 'os';

/**
 * Datorns adress på hemmanätet (IPv4, inte loopback). Används för QR-koden
 * och för att öppna webbläsaren på en adress som gästernas mobiler kan nå.
 * Returnerar null om ingen hittas (t.ex. utan nätverk).
 */
export function getLanAddress(): string | null {
  const interfaces = os.networkInterfaces();
  const preferred = ['en0', 'en1', 'eth0', 'wlan0'];

  const candidates: { name: string; address: string }[] = [];
  for (const [name, entries] of Object.entries(interfaces)) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        candidates.push({ name, address: entry.address });
      }
    }
  }
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const ia = preferred.indexOf(a.name);
    const ib = preferred.indexOf(b.name);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
  return candidates[0].address;
}

export function getPort(): number {
  return parseInt(process.env.PORT || '5002', 10);
}

export function getLanUrl(): string | null {
  const ip = getLanAddress();
  return ip ? `http://${ip}:${getPort()}` : null;
}
