import type { Player, RoundResult, Song } from '../shared/types';

/**
 * DJ:ns repliker utan AI. Servern skriver texten av mallar med låten, rundans resultat
 * och ställningen; värdens dator läser upp den med Macens inbyggda svenska röst.
 */

const pick = <T,>(items: T[]): T => items[Math.floor(Math.random() * items.length)];

/** Mitt i en mening: ibland scennamnet, annars förnamnet. */
function label(p: Pick<Player, 'name' | 'artistName'>): string {
  return p.artistName && Math.random() < 0.35 ? p.artistName : p.name;
}

function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} och ${names[names.length - 1]}`;
}

function songLine(song: Song): string {
  const decade = Math.floor(song.year / 10) * 10;
  const decadeWord = decade >= 2000 ? `${decade}-talet` : `${String(decade).slice(2)}-talet`;
  return pick([
    `Det var ${song.artist} med ${song.title}, från ${song.year}.`,
    `${song.title}! ${song.artist}, år ${song.year}.`,
    `Ni hörde ${song.artist}. ${song.title} kom ${song.year}.`,
    `${song.year} var året, och låten var ${song.title} med ${song.artist}.`,
    `Rakt ur ${decadeWord}: ${song.artist} och ${song.title}, ${song.year}.`,
    `Där satt den. ${song.artist}, ${song.title}, ${song.year}.`,
  ]);
}

function resultLine(results: RoundResult[], players: Player[], mode: 'before-or-after' | 'timeline'): string {
  const answered = results;
  if (answered.length === 0) return 'Ingen hann svara på den. Vi kör vidare!';
  const byId = new Map(players.map(p => [p.id, p]));
  const name = (r: RoundResult) => byId.get(r.playerId) ? label(byId.get(r.playerId)!) : r.playerName;

  if (mode === 'timeline') {
    const exact = answered.filter(r => r.distance === 0);
    if (exact.length) return pick([
      `${listNames(exact.map(name))} gissade exakt rätt år! Två poäng.`,
      `Pricken över i: ${listNames(exact.map(name))} satte årtalet perfekt.`,
    ]);
    const winners = answered.filter(r => r.wonRound);
    if (winners.length) return pick([
      `Närmast kom ${listNames(winners.map(name))}.`,
      `${listNames(winners.map(name))} var närmast och tar poängen.`,
    ]);
    return 'Ingen kom riktigt nära den gången.';
  }

  const correct = answered.filter(r => r.correct);
  if (answered.length === 1) return correct.length
    ? pick([`${name(answered[0])} satte den rätt!`, `Snyggt, ${name(answered[0])}!`])
    : pick([`Den missade ${name(answered[0])}.`, `Inte den här gången, ${name(answered[0])}.`]);
  if (correct.length === answered.length) return pick([
    'Alla satte den rätt. Imponerande!',
    'Full pott, alla hade rätt!',
    'Den var visst för lätt. Alla rätt!',
  ]);
  if (correct.length === 0) return pick([
    'Ingen fick till den. Riktigt lurig!',
    'Aj då, alla missade den här.',
    'Den lurade hela rummet!',
  ]);
  if (correct.length === 1) return pick([
    `Bara ${name(correct[0])} fick rätt. Snyggt!`,
    `${name(correct[0])} var ensam om att pricka den.`,
  ]);
  return pick([
    `${correct.length} av ${answered.length} fick rätt.`,
    `${listNames(correct.map(name))} satte den rätt.`,
  ]);
}

function standingsLine(players: Player[], target: number): string {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  const leader = sorted[0];
  if (!leader || leader.score === 0) return '';
  const left = target - leader.score;
  if (left > 0 && left <= 2) return pick([
    `${leader.name} behöver bara ${left === 1 ? 'en' : 'två'} till!`,
    `Upp på tårna, ${leader.name} är ${left === 1 ? 'ett' : 'två'} kort från segern.`,
  ]);
  if (Math.random() < 0.35) {
    const tied = sorted.filter(p => p.score === leader.score);
    return tied.length > 1
      ? `Delad ledning mellan ${listNames(tied.map(p => p.name))}.`
      : `${label(leader)} leder med ${leader.score} poäng.`;
  }
  return '';
}

export function djLine(opts: {
  song: Song;
  results: RoundResult[];
  players: Player[];
  mode: 'before-or-after' | 'timeline';
  winner?: Player | null;
  target?: number;
}): string {
  const { song, results, players, mode, winner, target = 10 } = opts;
  if (winner) {
    return `${songLine(song)} Och där har vi en vinnare! Grattis ${winner.name}${winner.artistName ? `, alias ${winner.artistName}` : ''}. Tack för i kväll!`;
  }
  return [songLine(song), resultLine(results, players, mode), standingsLine(players, target)].filter(Boolean).join(' ');
}
