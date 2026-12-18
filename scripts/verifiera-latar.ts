/**
 * Kontrollerar låtlistorna i latlistor/*.txt mot Apples katalog och skriver
 * server/data/latbank.json. Redan kontrollerade låtar hoppas över, så skriptet
 * kan köras igen efter att listorna fyllts på. Låtar som inte hittas med rätt
 * år (±2) hamnar i latlistor/MISSADE.txt.
 *
 *   npx tsx scripts/verifiera-latar.ts          kontrollera nya låtar
 *   npx tsx scripts/verifiera-latar.ts --alla   kontrollera om allt
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'fs';
import { join, basename } from 'path';
import { findSong } from '../server/music';
import type { BankSong } from '../shared/themes';

const ROOT = join(import.meta.dirname, '..');
const LIST_DIR = join(ROOT, 'latlistor');
const OUT = join(ROOT, 'server/data/latbank.json');
const MISSED = join(LIST_DIR, 'MISSADE.txt');
const PAUSE_MS = 3200; // Apple tål ungefär 20 frågor i minuten

const keyOf = (artist: string, title: string) => `${artist}|${title}`.toLowerCase().replace(/\s+/g, ' ').trim();

interface Wanted { artist: string; title: string; year: number; themes: string[] }

const wanted = new Map<string, Wanted>();
for (const file of readdirSync(LIST_DIR).filter(f => f.endsWith('.txt') && f !== 'MISSADE.txt').sort()) {
  const theme = basename(file, '.txt');
  for (const raw of readFileSync(join(LIST_DIR, file), 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const [artist, title, yearText] = line.split('|').map(s => s.trim());
    const year = parseInt(yearText, 10);
    if (!artist || !title || !Number.isFinite(year)) {
      console.warn(`Ogiltig rad i ${file}: ${line}`);
      continue;
    }
    const key = keyOf(artist, title);
    const prev = wanted.get(key);
    if (prev) {
      if (prev.year !== year) console.warn(`Olika år för ${artist} – ${title}: ${prev.year} och ${year}`);
      if (!prev.themes.includes(theme)) prev.themes.push(theme);
    } else {
      wanted.set(key, { artist, title, year, themes: [theme] });
    }
  }
}

const redoAll = process.argv.includes('--alla');
const previous: BankSong[] = existsSync(OUT) && !redoAll ? JSON.parse(readFileSync(OUT, 'utf8')) : [];
const done = new Map(previous.map(s => [s.listKey, s]));

const bank: BankSong[] = [];
const missed: string[] = [];
let checked = 0;
const todo = Array.from(wanted.entries()).filter(([key]) => !done.has(key)).length;
console.log(`${wanted.size} låtar i listorna, ${todo} att kontrollera hos Apple`);

const save = () => {
  bank.sort((a, b) => a.year - b.year || a.artist.localeCompare(b.artist));
  writeFileSync(OUT, JSON.stringify(bank, null, 1) + '\n');
  writeFileSync(MISSED, missed.length
    ? `# Hittades inte hos Apple med rätt år (±2). Rätta raden i listan eller ta bort den.\n${missed.join('\n')}\n`
    : '# Inga missade låtar.\n');
};

for (const [key, want] of wanted) {
  const known = done.get(key);
  if (known) {
    bank.push({ ...known, themes: want.themes });
    continue;
  }
  checked++;
  let song = null;
  for (let attempt = 0; attempt < 3 && !song; attempt++) {
    try {
      song = await findSong({ artist: want.artist, title: want.title, year: want.year });
      break;
    } catch (error: any) {
      console.log(`  … ${error?.message || error}, väntar`);
      await new Promise(r => setTimeout(r, 30_000));
    }
  }
  if (song) {
    bank.push({
      listKey: key,
      appleId: song.id,
      artist: song.artist,
      title: song.title,
      year: song.year,
      themes: want.themes,
      previewUrl: song.previewUrl,
      albumCover: song.albumCover,
    });
    const shift = song.year !== want.year ? ` (listan sa ${want.year})` : '';
    console.log(`✓ [${checked}/${todo}] ${song.artist} – ${song.title} ${song.year}${shift}`);
  } else {
    missed.push(`${want.artist} | ${want.title} | ${want.year}   (${want.themes.join(', ')})`);
    console.log(`✗ [${checked}/${todo}] ${want.artist} – ${want.title} ${want.year}`);
  }
  if (checked % 20 === 0) save();
  await new Promise(r => setTimeout(r, PAUSE_MS));
}

save();
console.log(`Klart: ${bank.length} låtar i banken, ${missed.length} missade`);
