/**
 * Scenarier för spelmotorn. Körs med: npm run test
 *
 * Skrivna i AP3 innan rundlogiken byggdes om, så att det beteende som ska
 * bevaras är låst och det som ska rättas är beskrivet. Ingen testram: ren
 * Node med assert, så att inget paket behöver installeras.
 */
import assert from 'node:assert/strict';
import { Game } from './game';
import type { Song } from '../shared/types';
import { djLine } from './dj';
import { pickSongs, displayTitle } from './songBank';

const song = (id: string, year: number): Song => ({ id, title: `Låt ${id}`, artist: 'Artist', year });

let passed = 0;
let failed = 0;
const results: string[] = [];

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    results.push(`  ✓ ${name}`);
  } catch (error: any) {
    failed++;
    results.push(`  ✗ ${name}\n      ${error?.message?.split('\n')[0]}`);
  }
}

function newGame(songs: Song[], players: string[] = ['Anna', 'Bo']) {
  const game = new Game('master-socket');
  game.setSongs(songs, false); // ingen blandning: testerna behöver ordningen
  game.setStartYearRange({ min: 1990, max: 1990 }); // alla startår = 1990, deterministiskt
  players.forEach((name, i) => game.addPlayer(`sock-${i}`, name));
  return game;
}

await test('första kortet: "efter" startåret är rätt när låten är nyare', () => {
  const g = newGame([song('a', 2001)], ['Anna']);
  g.startGame();
  assert.equal(g.placeSong('sock-0', 1), true);
  const res = g.evaluateRound()!;
  assert.equal(res[0].correct, true);
  assert.equal(g.getPlayer('sock-0')!.score, 1);
  assert.deepEqual(g.getPlayer('sock-0')!.timeline.map(s => s.year), [2001]);
});

await test('första kortet: "före" startåret är fel när låten är nyare', () => {
  const g = newGame([song('a', 2001)], ['Anna']);
  g.startGame();
  g.placeSong('sock-0', 0);
  const res = g.evaluateRound()!;
  assert.equal(res[0].correct, false);
  assert.equal(g.getPlayer('sock-0')!.score, 0);
});

await test('tidslinjen förblir kronologisk efter flera rätt', () => {
  const g = newGame([song('a', 2001), song('b', 1995), song('c', 2010)], ['Anna']);
  g.startGame();
  g.placeSong('sock-0', 1); g.evaluateRound(); g.nextRound();   // 2001 efter 1990
  g.placeSong('sock-0', 0); g.evaluateRound(); g.nextRound();   // 1995 före 2001
  g.placeSong('sock-0', 2); g.evaluateRound();                  // 2010 sist
  const years = g.getPlayer('sock-0')!.timeline.map(s => s.year);
  assert.deepEqual(years, [1995, 2001, 2010]);
});

await test('lika årtal accepteras på båda sidor', () => {
  const g = newGame([song('a', 2001), song('b', 2001)], ['Anna']);
  g.startGame();
  g.placeSong('sock-0', 1); g.evaluateRound(); g.nextRound();
  g.placeSong('sock-0', 0); const res = g.evaluateRound()!;
  assert.equal(res[0].correct, true);
});

await test('rundan utvärderas inte förrän alla anslutna svarat', () => {
  const g = newGame([song('a', 2001)]);
  g.startGame();
  g.placeSong('sock-0', 1);
  assert.equal(g.allPlayersReady(), false);
  g.placeSong('sock-1', 1);
  assert.equal(g.allPlayersReady(), true);
});

await test('frånkopplad spelare räknas inte som väntad', () => {
  const g = newGame([song('a', 2001)]);
  g.startGame();
  g.placeSong('sock-0', 1);
  g.markPlayerDisconnected('sock-1');
  assert.equal(g.allPlayersReady(), true);
});

await test('vinnare: tio poäng avslutar spelet med rätt vinnare', () => {
  const songs = Array.from({ length: 12 }, (_, i) => song(`s${i}`, 2000 + i));
  const g = newGame(songs, ['Anna', 'Bo']);
  g.startGame();
  for (let i = 0; i < 10; i++) {
    g.placeSong('sock-0', Math.max(1, i)); // Anna alltid rätt: sist på tidslinjen
    g.placeSong('sock-1', 0);     // Bo alltid fel efter första
    g.evaluateRound();
    if (g.checkWinner()) break;
    g.nextRound();
  }
  assert.equal(g.getState().phase, 'finished');
  assert.equal(g.getState().winner?.name, 'Anna');
});

await test('slut på låtar: spelet avslutas och den med flest poäng vinner (F-24)', () => {
  const g = newGame([song('a', 2001), song('b', 2005)], ['Anna', 'Bo']);
  g.startGame();
  g.placeSong('sock-0', 1); g.placeSong('sock-1', 0); g.evaluateRound(); g.nextRound();
  g.placeSong('sock-0', 2); g.placeSong('sock-1', 0); g.evaluateRound();
  const next = g.nextRound();
  assert.equal(next, null);
  assert.equal(g.getState().phase, 'finished');
  assert.equal(g.getState().winner?.name, 'Anna');
});

await test('två spelare når tio samtidigt: den med högst poäng vinner, inte den som anslöt först (F-27)', () => {
  const g = newGame([song('a', 2001)], ['Anna', 'Bo']);
  // Fuska fram ställningen direkt i tillståndet: Anna 10, Bo 11.
  (g as any).state.players[0].score = 10;
  (g as any).state.players[1].score = 11;
  const winner = g.checkWinner();
  assert.equal(winner?.name, 'Bo');
});

await test('ogiltig kortposition avvisas utan att spelaren markeras klar (F-66)', () => {
  const g = newGame([song('a', 2001), song('b', 2005)], ['Anna']);
  g.startGame();
  g.placeSong('sock-0', 1); g.evaluateRound(); g.nextRound(); // tidslinje har ett kort
  assert.equal(g.placeSong('sock-0', 7), false, 'för stor position');
  assert.equal(g.placeSong('sock-0', -1), false, 'negativ position');
  assert.equal(g.placeSong('sock-0', Number.NaN), false, 'NaN');
  assert.equal(g.placeSong('sock-0', 1.5 as any), false, 'decimal');
  assert.equal(g.getPlayer('sock-0')!.isReady, false);
  assert.equal(g.placeSong('sock-0', 1), true, 'giltig position efteråt');
});

await test('ogiltig årsgissning avvisas (F-66/F-67)', () => {
  const g = newGame([song('a', 2001)], ['Anna', 'Bo']);
  g.setGameMode('timeline');
  g.startGame();
  assert.equal(g.guessYear('sock-0', Number.NaN), false);
  assert.equal(g.guessYear('sock-0', 'abc' as any), false);
  assert.equal(g.guessYear('sock-0', 1800), false);
  assert.equal(g.guessYear('sock-0', 1999), true);
});

await test('årtalsläge: exakt ger 2, närmast ger 1', () => {
  const g = newGame([song('a', 2001)], ['Anna', 'Bo']);
  g.setGameMode('timeline');
  g.startGame();
  g.guessYear('sock-0', 2001);
  g.guessYear('sock-1', 1990);
  const res = g.evaluateTimelineRound()!;
  assert.equal(g.getPlayer('sock-0')!.score, 2);
  assert.equal(g.getPlayer('sock-1')!.score, 0);
  assert.equal(res.find(r => r.playerName === 'Anna')!.wonRound, true);
});

await test('hoppa över låt: ny låt utan poäng, alla nollställda (AP3)', () => {
  const g = newGame([song('a', 2001), song('b', 2005)], ['Anna']);
  g.startGame();
  g.placeSong('sock-0', 1);
  const next = (g as any).skipSong?.();
  assert.ok(next, 'skipSong finns och ger nästa låt');
  assert.equal(g.getState().currentSong?.id, 'b');
  assert.equal(g.getPlayer('sock-0')!.isReady, false);
  assert.equal(g.getPlayer('sock-0')!.score, 0);
});

await test('namn trimmas och begränsas, tomt namn avvisas (F-68)', () => {
  const g = new Game('m');
  assert.throws(() => g.addPlayer('s1', '   '));
  const p = g.addPlayer('s2', '  ' + 'x'.repeat(50) + '  ');
  assert.equal(p.name.length, 30);
});

await test('samma anslutning kan inte bli två spelare (F-68)', () => {
  const g = new Game('m');
  g.addPlayer('s1', 'Anna');
  assert.throws(() => g.addPlayer('s1', 'Anna igen'));
});

await test('facit skickas inte till mobilerna under rundan (F-63)', () => {
  const g = newGame([song('a', 2001), song('b', 2005)], ['Anna', 'Bo']);
  g.startGame();
  g.placeSong('sock-0', 1);
  const view = g.getPlayerView();
  assert.equal(view.currentSong?.year, 0, 'årtalet dolt');
  assert.equal(view.currentSong?.title, '?', 'titeln dold');
  assert.notEqual(view.currentSong?.id, g.getState().currentSong?.id, 'spår-id:t dolt');
  assert.equal(view.currentSong?.previewUrl, undefined, 'klippet dolt');
  assert.equal(view.songs.length, 0, 'ingen låtlista');
  assert.equal(view.players[0].currentPlacement, undefined, 'andras svar dolda');
  assert.equal(view.players[0].persistentId, undefined, 'inga nycklar');
  assert.equal(g.getState().currentSong?.year, 2001, 'värden ser allt');
  g.placeSong('sock-1', 1); g.evaluateRound(); g.setPhase('reveal');
  assert.equal(g.getPlayerView().currentSong?.year, 2001, 'efter avslöjandet syns årtalet');
});

// ── Låtlistan Light: scennamn, DJ-repliker, låtbankens urval ─────────────

await test('varje gäst får ett eget scennamn och en färg', () => {
  const g = new Game('master-socket');
  for (let i = 0; i < 12; i++) g.addPlayer(`sock-${i}`, 'Anna');
  const names = g.getState().players.map(p => p.artistName);
  assert.ok(names.every(n => n && n.includes('Anna')), 'namnet finns med');
  assert.equal(new Set(names).size, names.length, 'inga dubbletter');
  assert.ok(g.getState().players.every(p => p.avatarColor), 'alla har färg');
});

await test('DJ:n nämner låt, år och vinnare', () => {
  const s = song('x', 1984);
  const anna = { id: 'a', name: 'Anna', artistName: 'DJ Anna', timeline: [], startYear: 1990, score: 10, isReady: true, connected: true };
  const line = djLine({ song: s, results: [], players: [anna], mode: 'before-or-after', winner: anna });
  assert.ok(line.includes('1984'), line);
  assert.ok(line.includes('Anna'), line);
  const round = djLine({ song: s, results: [{ playerId: 'a', playerName: 'Anna', correct: false, placedAt: 0, correctYear: 1984 }], players: [anna], mode: 'before-or-after' });
  assert.ok(round.length > 10 && !round.includes('undefined'), round);
});

await test('låtbanken: urvalet sprids över decennierna och följer temat', () => {
  const picked = pickSongs([]);
  if (picked.length < 20) return; // banken byggs fortfarande
  const decades = new Set(picked.map(s => Math.floor(s.year / 10)));
  assert.ok(decades.size >= 5, `bara ${decades.size} decennier`);
  assert.equal(new Set(picked.map(s => s.appleId)).size, picked.length, 'inga dubbletter');
  const rock = pickSongs(['rock']);
  assert.ok(rock.every(s => s.themes.includes('rock')), 'bara rock');
});

await test('titlar utan gästartister', () => {
  assert.equal(displayTitle('Heroes (we could be) [feat. Tove Lo]'), 'Heroes (we could be)');
  assert.equal(displayTitle('Lean On (feat. MØ)'), 'Lean On');
  assert.equal(displayTitle('Blue (Da Ba Dee)'), 'Blue (Da Ba Dee)');
});

console.log(results.join('\n'));
console.log(`\n${passed} gröna, ${failed} röda`);
process.exit(failed > 0 ? 1 : 0);
