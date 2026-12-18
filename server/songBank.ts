import type { Song } from '../shared/types';
import { THEMES, type BankSong } from '../shared/themes';
import bankData from './data/latbank.json';

/**
 * Låtbanken: låtar som kontrollerats mot Apple i förväg (scripts/verifiera-latar.ts).
 * Inget AI och ingen nyckel. Vid spelstart väljs låtar ur de valda temana med jämn
 * spridning över decennierna, och klippadresserna fräschas upp hos Apple i ett anrop.
 */

const BANK = bankData as BankSong[];
const SONGS_PER_GAME = 40;

/** Låtar som spelats sedan servern startade, så att nästa spel helst tar andra. */
const recentlyPlayed = new Set<string>();

export function bankSummary(): { id: string; name: string; description: string; count: number }[] {
  return THEMES.map(t => ({ ...t, count: BANK.filter(s => s.themes.includes(t.id)).length }));
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Väljer låtar ur temana: en åt gången från varje decennium i tur och ordning, så att
 * tidslinjen får bredd även om ett tema har tyngdpunkt i ett årtionde. Ospelade låtar först.
 */
export function pickSongs(themeIds: string[], count = SONGS_PER_GAME): BankSong[] {
  const wanted = themeIds.length ? themeIds : THEMES.map(t => t.id);
  const pool = BANK.filter(s => s.themes.some(t => wanted.includes(t)));

  const byDecade = new Map<number, BankSong[]>();
  for (const song of shuffle(pool)) {
    const decade = Math.floor(song.year / 10) * 10;
    if (!byDecade.has(decade)) byDecade.set(decade, []);
    byDecade.get(decade)!.push(song);
  }
  // Ospelade först inom varje decennium.
  for (const list of Array.from(byDecade.values())) {
    list.sort((a, b) => Number(recentlyPlayed.has(a.appleId)) - Number(recentlyPlayed.has(b.appleId)));
  }

  const picked: BankSong[] = [];
  const decades = shuffle(Array.from(byDecade.keys()));
  while (picked.length < count && decades.some(d => byDecade.get(d)!.length > 0)) {
    for (const d of decades) {
      const song = byDecade.get(d)!.shift();
      if (song) picked.push(song);
      if (picked.length >= count) break;
    }
  }
  return shuffle(picked);
}

export function themePoolSize(themeIds: string[]): number {
  const wanted = themeIds.length ? themeIds : THEMES.map(t => t.id);
  return BANK.filter(s => s.themes.some(t => wanted.includes(t))).length;
}

/** Hämtar färska klippadresser och omslag hos Apple. Utan svar används de sparade. */
async function refreshFromApple(songs: BankSong[]): Promise<Map<string, { previewUrl?: string; albumCover?: string }>> {
  const fresh = new Map<string, { previewUrl?: string; albumCover?: string }>();
  try {
    const ids = songs.map(s => s.appleId).join(',');
    const res = await fetch(`https://itunes.apple.com/lookup?id=${ids}&country=se&entity=song`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Apple svarade ${res.status}`);
    const data: any = await res.json();
    for (const t of data.results || []) {
      if (t.trackId && t.previewUrl) {
        fresh.set(String(t.trackId), {
          previewUrl: t.previewUrl,
          albumCover: t.artworkUrl100?.replace('100x100bb', '600x600bb'),
        });
      }
    }
  } catch (error: any) {
    console.warn(`Låtbanken: kunde inte fräscha upp klippen (${error?.message || error}), använder sparade adresser`);
  }
  return fresh;
}

/** "Heroes (we could be) [feat. Tove Lo]" → "Heroes (we could be)": gästmedverkan står inte i titeln. */
export function displayTitle(title: string): string {
  return title.replace(/\s*[(\[](feat\.?|featuring|with|med)\s[^)\]]*[)\]]/gi, '').trim();
}

export async function songsForThemes(themeIds: string[]): Promise<Song[]> {
  const picked = pickSongs(themeIds);
  const fresh = await refreshFromApple(picked);
  for (const s of picked) recentlyPlayed.add(s.appleId);
  return picked.map(s => ({
    id: s.appleId,
    title: displayTitle(s.title),
    artist: s.artist,
    year: s.year,
    previewUrl: fresh.get(s.appleId)?.previewUrl || s.previewUrl,
    albumCover: fresh.get(s.appleId)?.albumCover || s.albumCover,
  }));
}

/** Årsspannet för spelarnas startkort: mitten av låtarnas år, så att ingen börjar längst ut. */
export function startYearRangeFor(songs: Song[]): { min: number; max: number } {
  const years = songs.map(s => s.year).sort((a, b) => a - b);
  if (years.length === 0) return { min: 1960, max: 2020 };
  const lo = years[Math.floor(years.length * 0.15)];
  const hi = years[Math.floor(years.length * 0.85)];
  return { min: lo, max: Math.max(lo, hi) };
}

export function themeNames(themeIds: string[]): string {
  const names = THEMES.filter(t => themeIds.includes(t.id)).map(t => t.name);
  return names.length === 0 || names.length === THEMES.length ? 'Blandat' : names.join(', ');
}
