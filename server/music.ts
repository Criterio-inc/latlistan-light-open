import type { Song, SongSuggestion } from '../shared/types';

/**
 * Låtsökning i Apples katalog (iTunes Search API). Ingen nyckel och ingen inloggning:
 * varje träff har ett 30 sekunders klipp (previewUrl) som värdens dator spelar.
 * findSong används av scripts/verifiera-latar.ts när låtbanken byggs; spelet självt
 * slår bara upp färdiga Apple-id:n (server/songBank.ts).
 */

const SEARCH_URL = 'https://itunes.apple.com/search';
const MIN_YEAR = 1940;

interface AppleTrack {
  trackId: number;
  trackName: string;
  artistName: string;
  collectionName?: string;
  releaseDate?: string;
  previewUrl?: string;
  artworkUrl100?: string;
}

/** Versioner som inte är originalinspelningen och därför ger fel år eller fel ljud. */
const VARIANT = /\b(live|remix|remixed|karaoke|instrumental|acoustic|unplugged|demo|cover|tribute|singalong|sped up|slowed|re-recorded|reprise|(?<!radio )edit|extended|rmx|mashup|versión|en español|spanish|español|french|german|italian|english|svensk|swedish) ?(version)?\b/i;
const COMPILATION = /\b(greatest|best of|hits|collection|essential|gold|anthology|definitive|platinum)\b/i;

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/\s-\s.*$/, ' ')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9åäö ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "Titanium (feat. Sia)" → "titanium": gästartister räknas inte, annat inom parentes gör det. */
function strictTitle(text: string): string {
  return cleanTitle(text)
    .replace(/\s*[(\[](feat\.?|featuring|with)\s[^)\]]*[)\]]/gi, '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9åäö()]/g, '')
    .trim();
}

function yearOf(track: AppleTrack): number | null {
  const year = track.releaseDate ? parseInt(track.releaseDate.slice(0, 4), 10) : NaN;
  return Number.isFinite(year) && year >= MIN_YEAR && year <= new Date().getFullYear() ? year : null;
}

/** "Smells Like Teen Spirit (Remastered)" → "Smells Like Teen Spirit". Annat inom parentes står kvar. */
function cleanTitle(title: string): string {
  return title
    .replace(/\s*[(\[][^)\]]*(remaster|version|mono|stereo|single|radio|edit|mix|bonus track)[^)\]]*[)\]]/gi, '')
    .replace(/\s*[(\[]from\s[^)\]]*[)\]]/gi, '')
    .replace(/\s+-\s+.*(remaster|version|mono|stereo|single|radio|edit|mix).*$/i, '')
    .trim();
}

function toSong(track: AppleTrack, year: number): Song {
  return {
    id: String(track.trackId),
    title: cleanTitle(track.trackName),
    artist: track.artistName,
    year,
    albumCover: track.artworkUrl100?.replace('100x100bb', '600x600bb') || '',
    previewUrl: track.previewUrl,
  };
}

async function search(term: string, limit: number, timeoutMs = 8000): Promise<AppleTrack[]> {
  const url = `${SEARCH_URL}?${new URLSearchParams({ term, entity: 'song', country: 'se', limit: String(limit) })}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (res.ok) {
      const data = await res.json();
      return (data.results || []) as AppleTrack[];
    }
    // Apple strypar vid för många frågor i rad (403/429): vänta och försök igen.
    if (res.status === 403 || res.status === 429) {
      await new Promise(r => setTimeout(r, 3000 * (attempt + 1)));
      continue;
    }
    throw new Error(`Apple svarade ${res.status}`);
  }
  throw new Error('Apple begränsar sökningarna just nu');
}

/**
 * Hittar originalinspelningen av en låt i listan. Årtalet kommer från Apple och tas som
 * det vanligaste året bland träffar med rätt artist och titel.
 * Finns ingen träff inom ±2 år från listans år tas låten inte med.
 */
export async function findSong(suggestion: SongSuggestion): Promise<Song | null> {
  const tracks = await search(`${suggestion.title} ${suggestion.artist}`, 25);
  const wantTitle = normalize(suggestion.title);
  const wantArtist = normalize(suggestion.artist);

  const matches = tracks.filter(t => {
    if (!t.previewUrl || yearOf(t) === null) return false;
    // "Live and Let Die" är ingen liveinspelning: ord som redan står i listans titel räknas inte.
    if (VARIANT.test(t.trackName) && !VARIANT.test(suggestion.title)) return false;
    const title = normalize(t.trackName);
    const artist = normalize(t.artistName);
    const titleOk = title === wantTitle || title.startsWith(wantTitle) || wantTitle.startsWith(title);
    const artistOk = artist.includes(wantArtist) || wantArtist.includes(artist);
    return titleOk && artistOk;
  });
  if (matches.length === 0) return null;

  // Exakt titel (utom gästartister) går före träffar med extra parentes som "(Extended)" eller "(Mashup)".
  const strict = matches.filter(t => strictTitle(t.trackName) === strictTitle(suggestion.title));
  if (strict.length > 0) matches.splice(0, matches.length, ...strict);
  else if (matches.some(t => /[(\[]/.test(t.trackName) && !/[(\[]/.test(suggestion.title))) {
    // Bara versioner med tillägg: ta dem som har en ren titel, annars ingen.
    const plain = matches.filter(t => !/[(\[]/.test(cleanTitle(t.trackName).replace(/\s*[(\[](feat\.?|featuring|with)\s[^)\]]*[)\]]/gi, '')));
    if (plain.length === 0) return null;
    matches.splice(0, matches.length, ...plain);
  }

  // Bara år nära listans år räknas, så att nyinspelningar (Carolas Främling 1991)
  // inte tar över originalet. Bland dem vinner det vanligaste, vid lika det tidigaste.
  const counts = new Map<number, number>();
  for (const t of matches) {
    const y = yearOf(t)!;
    if (Math.abs(y - suggestion.year) <= 2) counts.set(y, (counts.get(y) || 0) + 1);
  }
  if (counts.size === 0) return null;
  const year = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];

  const sameYear = matches.filter(t => yearOf(t) === year);
  const best = sameYear.find(t => !COMPILATION.test(t.collectionName || '')) || sameYear[0];
  return toSong(best, year);
}

/** Provar att Apples katalog svarar, med tidsgräns. */
export async function checkMusic(timeoutMs = 3000): Promise<{ ok: boolean; message: string }> {
  try {
    const tracks = await search('abba dancing queen', 1, timeoutMs);
    return tracks.length > 0
      ? { ok: true, message: 'Låtsökningen hos Apple fungerar.' }
      : { ok: false, message: 'Apple svarade men hittade inga låtar.' };
  } catch (error: any) {
    return { ok: false, message: `Når inte Apples låtkatalog (${error?.message || 'okänt fel'}). Kontrollera internet.` };
  }
}
