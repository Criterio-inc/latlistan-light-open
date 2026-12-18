/**
 * Artistnamn utan AI: gästens förnamn i ett påhittat scennamn, plus en färg.
 * Samma spel får aldrig två likadana scennamn.
 */
const PATTERNS: ((name: string) => string)[] = [
  n => `DJ ${n}`,
  n => `MC ${n}`,
  n => `Lil' ${n}`,
  n => `${n} Supreme`,
  n => `${n} & Kassettbanden`,
  n => `${n} & Vinylerna`,
  n => `The ${n} Experience`,
  n => `${n} Disco Deluxe`,
  n => `Kapten ${n}`,
  n => `${n} Royale`,
  n => `Doktor ${n}`,
  n => `${n} the Kid`,
  n => `Fantastiska ${n}`,
  n => `${n} 3000`,
  n => `${n} Turbo`,
  n => `Neon-${n}`,
  n => `${n} på Bandspelaren`,
  n => `${n} Nova`,
  n => `${n} & Glitterbandet`,
  n => `Grand Master ${n}`,
  n => `${n} Hitfabriken`,
  n => `Disco-${n}`,
  n => `${n} & The Funky Bunch`,
  n => `Elektriska ${n}`,
];

const COLORS = ['#8B5CF6', '#EC4899', '#10B981', '#3B82F6', '#F59E0B', '#EF4444', '#14B8A6', '#FBBF24', '#6366F1', '#F97316'];

export function createArtist(name: string, taken: { artistNames: string[]; colors: string[] }): { artistName: string; avatarColor: string } {
  const first = name.trim().split(/\s+/)[0] || name.trim();
  const display = first.charAt(0).toUpperCase() + first.slice(1);
  const options = PATTERNS.map(p => p(display)).filter(a => !taken.artistNames.includes(a));
  const artistName = options.length
    ? options[Math.floor(Math.random() * options.length)]
    : `${display} ${taken.artistNames.length + 1}`;
  const freeColors = COLORS.filter(c => !taken.colors.includes(c));
  const palette = freeColors.length ? freeColors : COLORS;
  return { artistName, avatarColor: palette[Math.floor(Math.random() * palette.length)] };
}
