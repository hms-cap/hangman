// Tests for Rill (rill-core.js and the pre-made daily list rill-daily.js).
//   node tools/test-rill.js            everything (about a minute)
//   node tools/test-rill.js --quick    skips the generator speed run and the full 730-day determinism replay
'use strict';
const path = require('path');
const R = require('../rill-core.js');
require('../rill-daily.js'); // sets globalThis.RILL_DAILY
const DAILY = globalThis.RILL_DAILY, quick = process.argv.includes('--quick');
let fails = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond){ fails++; console.log('FAIL', msg); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const grid = (p, g) => { const rows = []; for (let r = 1; r < p.n; r++) rows.push(Array.from({ length: p.n - 1 }, (_, c) => p.w[r * p.n + c + 1] ? g[r * p.n + c + 1] : '.').join('')); return rows.join('/'); };

// ---- the digit-combination tables ----
eq(R.combos(2, 16).map(R.digitsOf), [[7, 9]], '16 in 2 is 7+9');
eq(R.combos(2, 3).map(R.digitsOf), [[1, 2]], '3 in 2 is 1+2');
eq(R.combos(2, 17).map(R.digitsOf), [[8, 9]], '17 in 2 is 8+9');
eq(R.combos(3, 6).map(R.digitsOf), [[1, 2, 3]], '6 in 3 is 1+2+3');
eq(R.combos(3, 24).map(R.digitsOf), [[7, 8, 9]], '24 in 3 is 7+8+9');
eq(R.combos(9, 45).map(R.digitsOf), [[1, 2, 3, 4, 5, 6, 7, 8, 9]], '45 in 9 uses every digit');
eq(R.combos(2, 4).map(R.digitsOf), [[1, 3]], '4 in 2 is 1+3 (2+2 repeats)');
eq(R.combos(2, 10).map(R.digitsOf).sort((a, b) => a[0] - b[0]), [[1, 9], [2, 8], [3, 7], [4, 6]], '10 in 2');
eq(R.combos(4, 10).map(R.digitsOf), [[1, 2, 3, 4]], '10 in 4');
eq(R.combos(2, 2), [], '2 in 2 is impossible');
eq(R.combos(3, 5), [], '5 in 3 is impossible');
let total = 0; for (let n = 1; n <= 9; n++) for (let s = 0; s <= 45; s++) total += R.combos(n, s).length; eq(total, 511, 'every non-empty digit set is in exactly one table slot');

// ---- exact support (the tier-2 reasoning) ----
{ const out = []; ok(R.exactSupport([3, 3, 7], 6, out), 'support: possible'); eq(out, [3, 3, 4], 'two cells {1,2} and one {1,2,3} adding to 6: the third must be 3');
  ok(!R.exactSupport([1, 1], 2, []), 'support: 1+1 repeats, impossible'); }

// ---- hand-made puzzles ----
const spec = lines => R.fromSpec(lines);
{ // a 3x3: clues 4 and 6 across, 3 and 7 down
  const p = spec(['# /3 /7', '4/ . .', '6/ . .']);
  eq(p.runs.map(r => [r.dir, r.sum, r.cells.length]), [[0, 4, 2], [0, 6, 2], [1, 3, 2], [1, 7, 2]], 'spec: runs and sums');
  const lg = R.logicSolve(p, { maxTier: 1 });
  ok(lg.solved && lg.tier === 1, 'tiny puzzle: solved by combinations alone'); eq(grid(p, lg.grid), '13/24', 'tiny puzzle: the answer');
  eq(R.countSolutions(p, 5), 1, 'tiny puzzle: exactly one solution by search');
  ok(R.check(p).length === 0, 'tiny puzzle is well-formed');
}
{ // two solutions: 4 across twice, 4 down twice has 13/31 and 31/13
  const p = spec(['# /4 /4', '4/ . .', '4/ . .']);
  eq(R.countSolutions(p, 5), 2, 'ambiguous puzzle: two solutions by search');
  const lg = R.logicSolve(p); ok(!lg.solved && !lg.contradiction, 'ambiguous puzzle: logic does not pretend to solve it');
  eq(R.rate(p).unique, false, 'ambiguous puzzle: rate says not unique');
}
{ // impossible: 3 across needs 1+2 but 17 down needs 8+9
  const p = spec(['# /17 /3', '3/ . .', '10/ . .']);
  eq(R.countSolutions(p, 5), 0, 'impossible puzzle: no solutions');
  ok(R.logicSolve(p).contradiction, 'impossible puzzle: logic sees the contradiction');
}
{ // a 5x5 with a shaped hole, made by hand from the grid  98 / 762 / .41  (row by row, rows 1-3)
  const p = R.fromString('.....' + '.98..' + '.762.' + '..41.' + '.....');
  ok(R.check(p, 5).length === 0, 'hand-made 5x5 is well-formed: ' + R.check(p, 5).join(';'));
  eq(p.runs.map(r => r.sum).join(), '17,15,5,16,18,3', '5x5 clue sums');
  // the same puzzle written as clues only
  const q = spec(['# /16 /18 # #', '17/ . . /3 #', '15/ . . . #', '# 5/ . . #', '# # # # #']);
  eq(q.runs.map(r => r.sum).join(), '17,15,5,16,18,3', 'spec gives the same sums');
  eq(R.countSolutions(q, 3), 1, '5x5: one solution by search');
  const lg = R.logicSolve(q); ok(lg.solved, '5x5: logic solves it'); eq(grid(q, lg.grid), '98../762./.41./....', '5x5: the answer (unique)');
}

// ---- the 730 daily puzzles: 6x6 boards (5x5 playable), Gentle, runs of 2 to 4 ----
const D = R.SIZES[R.DAILY_SIZE];
eq(DAILY.length, 730, 'there are 730 daily puzzles');
eq([D.n, R.DAILY_LEVEL, D.maxRun], [6, 1, 4], 'the daily is 6x6, Gentle, runs up to 4');
{
  const seen = new Set(); let lv = [0, 0, 0, 0], reorder = 0, leak = 0, fours = [0, 0, 0, 0, 0], forced = 99, wmin = 99, wmax = 0, runLens = {};
  DAILY.forEach((str, day) => {
    const p = R.fromString(str), msg = 'day ' + day;
    if (str.length !== 36 || !/^[.1-9]+$/.test(str)){ ok(false, msg + ': 6x6 string of . and 1-9'); return; }
    const probs = R.check(p, D.maxRun); if (probs.length){ ok(false, msg + ': ' + probs.join('; ')); return; }
    const rt = R.rate(p);
    if (!(rt.solved && rt.unique === true)) { ok(false, msg + ': logic-solvable and unique'); return; }
    lv[rt.level]++; if (rt.level !== 1) ok(false, msg + ': difficulty ' + rt.level + ' but dailies are Gentle');
    if (seen.has(str)) ok(false, msg + ': repeats a puzzle'); seen.add(str);
    // the solver works from clues alone: rebuild the puzzle with no solution and it must reach the same grid
    const lines = []; for (let r = 0; r < p.n; r++){ const row = []; for (let c = 0; c < p.n; c++){ const i = r * p.n + c; row.push(p.w[i] ? '.' : (p.ac[i] || p.dc[i]) ? `${p.ac[i] || ''}/${p.dc[i] || ''}` : '#'); } lines.push(row.join(' ')); }
    const q = R.fromSpec(lines), lg = R.logicSolve(q);
    if (!(lg.solved && lg.grid.every((v, i) => !p.w[i] || v === p.sol[i]))){ leak++; ok(false, msg + ': clue-only copy solves to the same answer'); }
    if (lg.order.length !== p.whites || new Set(lg.order).size !== p.whites) reorder++; // hint order: every white cell once
    // exhaustive search finds the same single solution
    const sols = R.solutions(p, 2); if (sols.length !== 1 || !sols[0].every((v, i) => !p.w[i] || v === p.sol[i])) ok(false, msg + ': search finds the stored solution only');
    // Gentle means combinations alone: tier 1 solves it
    const one = R.logicSolve(p, { maxTier: 1 }); if (!one.solved) ok(false, msg + ': combinations alone solve it');
    wmin = Math.min(wmin, p.whites); wmax = Math.max(wmax, p.whites);
    if (p.whites < 13 || p.whites > 20) ok(false, msg + ': ' + p.whites + ' white squares');
    let n4 = 0; for (const r of p.runs){ runLens[r.cells.length] = (runLens[r.cells.length] || 0) + 1; if (r.cells.length < 2 || r.cells.length > 4) ok(false, msg + ': run length ' + r.cells.length); if (r.cells.length === 4) n4++; }
    if (n4 > D.maxFours) ok(false, msg + ': ' + n4 + ' runs of 4'); fours[Math.min(n4, 4)]++;
    const fr = R.forcedRuns(p); forced = Math.min(forced, fr); if (fr < D.minForced) ok(false, msg + ': only ' + fr + ' unique-combination runs');
  });
  ok(reorder === 0, 'logic order lists every white square once');
  console.log(`dailies: all ${DAILY.length} valid, unique, Gentle; ${wmin}-${wmax} white squares; runs ${JSON.stringify(runLens)}; puzzles with 0/1/2 fours ${fours.slice(0, 3).join('/')}; fewest unique-combination runs ${forced}`);
}
eq(new Date(Date.UTC(2026, 11, 18)).getUTCDay(), 5, '18 Dec 2026 is a Friday (day 0)');
eq(R.weekLevel, undefined, 'no weekday difficulty cycle any more');
eq(R.daily(0), DAILY[0], 'daily(0) is the first pre-made puzzle');
eq(R.daily(729), DAILY[729], 'daily(729) is the last pre-made puzzle');
eq(new Set(DAILY.map(s => s.replace(/[1-9]/g, '#'))).size > 20, true, 'the dailies use a good variety of board shapes');

// ---- determinism ----
{
  const days = quick ? 12 : 730, t0 = Date.now(); let same = 0;
  for (let d = 0; d < days; d++) if (R.makeDaily(d) === DAILY[d]) same++;
  eq(same, days, `rebuilding ${days} dailies from their seeds gives the stored puzzles`);
  console.log(`  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  for (const sz of ['daily', 'small', 'medium', 'large']){ const a = R.generate(sz, 12345), b = R.generate(sz, 12345), c = R.generate(sz, 12346); eq(a.str, b.str, sz + ': same seed, same puzzle'); ok(a.str !== c.str, sz + ': different seed, different puzzle'); }
  const a = R.rng(7), b = R.rng(7); eq([a(), a(), a()], [b(), b(), b()], 'rng repeats'); ok(R.mix(1, 2) !== R.mix(2, 1), 'mix is not symmetric');
  const beyond = R.daily(730); eq(beyond, R.makeDaily(730), 'a day past the list is built from its seed'); { const p = R.fromString(beyond), rt = R.rate(p); ok(rt.solved && rt.unique && rt.level === 1 && p.n === 6, 'day 730 is valid, Gentle, 6x6'); }
  { // a saved old-format (8x8) daily must still be understood by the core: any square string loads, rates and solves
    const old = '.........51.85...87593...986.162.32...51.769.297...43175...21.89', p = R.fromString(old);
    ok(p.n === 8 && R.check(p, 5).length === 0 && R.rate(p).solved, 'an old 8x8 daily string still loads and solves'); }
}

// ---- generator: every size and difficulty gives valid, unique, logic-solvable puzzles; speed ----
{
  const N = quick ? 5 : 25, rows = [];
  for (const sz of ['daily', 'small', 'medium', 'large']) for (const want of (sz === 'daily' ? [1] : [1, 2, 3])){
    if (quick && sz === 'large' && want > 1) continue;
    const S = R.SIZES[sz], times = []; let att = 0;
    for (let k = 0; k < N; k++){
      const t0 = process.hrtime.bigint(), g = R.generate(sz, 900 + k * 31, { level: want }); times.push(Number(process.hrtime.bigint() - t0) / 1e6); att += g.attempts;
      const p = R.fromString(g.str), tag = sz + ' level ' + want;
      ok(p.n === S.n, tag + ': size ' + S.n); ok(R.check(p, S.maxRun).length === 0, tag + ': well-formed ' + R.check(p, S.maxRun).join(';'));
      const rt = R.rate(p); ok(rt.solved && rt.unique === true, tag + ': unique and logic-solvable'); ok(rt.level === want && g.level === want, tag + ': difficulty is the one asked for');
      ok(p.whites >= S.minWhite - 1 && p.whites <= S.maxWhite, tag + ': ' + p.whites + ' white squares');
      if (S.maxFours != null) ok(p.runs.filter(r => r.cells.length > 3).length <= S.maxFours, tag + ': few runs of 4');
      if (S.minForced) ok(R.forcedRuns(p) >= S.minForced, tag + ': unique-combination runs to start from');
    }
    times.sort((a, b) => a - b);
    console.log(`generator ${sz.padEnd(6)} ${S.n}x${S.n} level ${want}: ${N} puzzles, median ${times[N >> 1].toFixed(0)} ms, max ${times[N - 1].toFixed(0)}, ${(att / N).toFixed(1)} tries each`);
    if (want === 1) ok(times[N >> 1] < 300, tag(sz) + ' Gentle median under 300 ms');
  }
  function tag(sz){ return sz + ' speed'; }
}
console.log(fails ? `\n${fails} FAILED of ${checks} checks` : `\nall ${checks} checks passed`);
process.exit(fails ? 1 : 0);
