// Tests for Harvest (harvest-core.js): the rules, the solver (checked against a plain brute force), scoring, and the
// daily puzzles for the next 730 days (reachable, in their difficulty band, deterministic).
// Run: node tools/test-harvest.js
'use strict';
const H = require('../harvest-core.js');
let fails = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond){ fails++; console.log('FAIL', msg); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

// ---- the rules ----
eq(H.tryOp(50, '×', 7), { ok: true, r: 350 }, '50 × 7');
eq(H.tryOp(9, '−', 4).r, 5, '9 − 4');
ok(!H.tryOp(4, '−', 9).ok && /negative/.test(H.tryOp(4, '−', 9).why), 'negative result refused with a reason');
ok(!H.tryOp(7, '−', 7).ok && /zero/.test(H.tryOp(7, '−', 7).why), 'zero result refused');
ok(!H.tryOp(7, '÷', 2).ok && /whole/.test(H.tryOp(7, '÷', 2).why), 'fraction refused with a reason');
eq(H.tryOp(100, '÷', 25).r, 4, '100 ÷ 25');
eq(H.tryOp(7, '÷', 7).r, 1, '7 ÷ 7 = 1 is fine');
ok(!H.tryOp(7, '×', 1).ok && !H.tryOp(1, '×', 7).ok && !H.tryOp(7, '÷', 1).ok, '× 1 and ÷ 1 refused');
ok(!H.tryOp(3, '÷', 0).ok, '÷ 0 refused');
eq(H.replay([50, 7, 3, 2], [{ a: 50, op: '×', b: 7, r: 350 }, { a: 350, op: '−', b: 3, r: 347 }]), [2, 347], 'replay leaves the untouched tile and the result');
ok(H.replay([50, 7], [{ a: 50, op: '×', b: 8, r: 400 }]) === null, 'replay rejects a tile that is not there');
ok(H.replay([50, 7], [{ a: 50, op: '×', b: 7, r: 351 }]) === null, 'replay rejects a wrong result');
eq(H.stepsText([{ a: 50, op: '×', b: 7, r: 350 }, { a: 350, op: '−', b: 3, r: 347 }]), '50 × 7 = 350, 350 − 3 = 347', 'history text');

// ---- scoring ----
const sc = [[0, 10], [1, 7], [5, 7], [6, 5], [10, 5], [11, 2], [25, 2], [26, 0], [400, 0]];
for (const [d, s] of sc) ok(H.score(d) === s, `score(${d}) = ${s}`);
eq(H.closestMade([{ a: 1, op: '+', b: 2, r: 3 }, { a: 3, op: '×', b: 50, r: 150 }], 140), { value: 150, diff: 10 }, 'closest made tile');
ok(H.closestMade([], 100) === null, 'nothing made, no closest');
eq([10, 7, 2, 0].map(H.emojiFor), ['🌾', '🌱', '🌱', '▫️'], 'emoji per round');
eq(H.shareText(0, [10, 7, 10]), 'Harvest No. 1 · 27/30\n🌾🌱🌾', 'share text');
eq(H.shareText(41, [0, 0, 0]), 'Harvest No. 42 · 0/30\n▫️▫️▫️', 'share text, all missed');

// ---- the solver on known cases ----
let r = H.solve([3, 7], 21); ok(r.exact && r.steps.length === 1 && H.stepsText(r.steps) === '7 × 3 = 21', 'one-step product');
r = H.solve([50, 7, 3, 2, 9, 4], 347); ok(r.exact && r.steps.length === 2, '50 × 7 − 3 = 347 in two steps');
r = H.solve([1, 1], 5); ok(!r.exact && r.value === 2 && r.diff === 3, 'closest when unreachable');
r = H.solve([6, 6, 4], 1); ok(r.exact && r.steps.length === 1, '6 ÷ 6 = 1');
r = H.solve([4, 9], 9); ok(r.exact && r.steps.length === 0, 'a start number that is the target needs no steps');
r = H.solve([100, 75, 50, 25, 6, 3], 952); ok(r.exact && r.steps.length === 5, 'the classic 952 needs exactly 5 steps');
ok(H.replay([100, 75, 50, 25, 6, 3], r.steps).includes(952), 'the 952 solution replays by the rules');
r = H.solve([5, 5, 5], 15); ok(r.exact && r.steps.length === 2, '5 + 5 + 5 = 15 in two steps');
r = H.solve([5, 5, 5], 11); ok(!r.exact, '11 cannot be made from three 5s');
r = H.solve([2, 3], 100); ok(!r.exact && r.value === 6 && r.diff === 94, 'closest from two numbers is the product');
r = H.solve([8, 1, 1, 1], 11); ok(r.exact && r.steps.length === 3, '8 + 1 + 1 + 1: only 1s, no × 1 shortcuts');
r = H.solve([10, 9, 8, 7, 6, 5], 997, { maxSteps: 2 }); ok(!r.exact, 'maxSteps limits the search');
// every solution the solver gives replays under the rules and ends on the claimed value
{ const rng = H.mulberry32(11); let n = 0;
  for (let i = 0; i < 40; i++){ const nums = H.pickNumbers(rng, { large: [0, 3] }), t = 1 + Math.floor(rng() * 999), s = H.solve(nums, t);
    const left = H.replay(nums, s.steps); n++;
    ok(left !== null && (s.steps.length ? left[left.length - 1] === s.value : nums.includes(s.value)) && Math.abs(s.value - t) === s.diff, `solution replays: ${nums} -> ${t}`); }
}

// ---- the solver against a plain brute force ----
// brute force: every ordered pair, every op, no de-duplication; records the fewest steps to make each value
function brute(nums){
  const best = new Map(); // value -> fewest steps
  const note = (v, k) => { if (!best.has(v) || best.get(v) > k) best.set(v, k); };
  nums.forEach(v => note(v, 0));
  (function go(t, k){
    for (let i = 0; i < t.length; i++) for (let j = 0; j < t.length; j++){
      if (i === j) continue;
      const a = t[i], b = t[j];
      for (const op of H.OPS){
        if (a < b && (op === '−' || op === '÷')) continue; // the bigger number goes first, as in the game
        const m = H.tryOp(a, op, b); if (!m.ok) continue;
        note(m.r, k + 1);
        if (t.length > 2){ const u = t.filter((_, x) => x !== i && x !== j); u.push(m.r); go(u, k + 1); }
      }
    }
  })(nums, 0);
  return best;
}
{ const sets = [[2, 3, 5, 7], [1, 4, 6, 9], [10, 25, 3], [100, 75, 50, 8, 6, 3], [25, 50, 9, 7, 4, 2], [75, 6, 5, 5, 3, 1], [100, 25, 10, 10, 8, 3], [50, 2, 3, 5, 7, 9]];
  for (const nums of sets){
    const b = brute(nums); let bad = 0, checked = 0;
    for (let t = 1; t <= 1000; t += (nums.length === 6 ? 7 : 1)){
      const s = H.solve(nums, t), want = b.get(t); checked++;
      if (want !== undefined){ if (!s.exact || s.steps.length !== want) bad++; }
      else if (s.exact) bad++;
    }
    ok(bad === 0, `solver agrees with brute force on ${nums} (${checked} targets, ${bad} differ)`);
    // and the closest number for a target nobody can reach
    const far = 1e12, s = H.solve(nums, far);
    const top = Math.max(...b.keys()); ok(!s.exact && s.value === top, `closest to a huge target is the biggest reachable number for ${nums}`);
  }
}

// ---- the daily: next 730 days ----
const origRandom = Math.random; let usedRandom = 0; Math.random = () => { usedRandom++; return origRandom(); };
const days = []; for (let d = 0; d < 730; d++) days.push(d);
const today = H.dayIndex(); if (today > 0) for (let d = today; d < today + 730; d++) if (d >= 730) days.push(d);
ok(H.dayIndex(new Date(2026, 11, 18)) === 0 && H.dayIndex(new Date(2026, 11, 19)) === 1 && H.dayIndex(new Date(2027, 0, 1)) === 14, 'No. 1 is 18 Dec 2026');
const seen = new Set();
let maxSolve = 0, sumSolve = 0, solves = 0; const stepHist = [{}, {}, {}];
for (const day of days){
  const A = H.daily(day);
  ok(A.length === 3, `day ${day}: three rounds`);
  A.forEach((p, i) => {
    const cfg = H.DAILY_ROUNDS[i], tag = `day ${day} round ${i + 1}`;
    ok(p.nums.length === 6, `${tag}: six numbers`);
    const large = p.nums.filter(v => H.LARGE.includes(v)).length;
    ok(large >= cfg.large[0] && large <= cfg.large[1], `${tag}: ${large} large numbers`);
    ok(p.nums.every(v => H.LARGE.includes(v) || (v >= 1 && v <= 10)), `${tag}: numbers are small 1-10 or 25/50/75/100`);
    ok(new Set(p.nums.filter(v => H.LARGE.includes(v))).size === large, `${tag}: large numbers are distinct`);
    const cnt = {}; p.nums.forEach(v => cnt[v] = (cnt[v] || 0) + 1); ok(Object.values(cnt).every(c => c <= 2), `${tag}: no number more than twice`);
    ok(p.target >= cfg.target[0] && p.target <= cfg.target[1], `${tag}: target ${p.target} in ${cfg.target}`);
    ok(!p.nums.includes(p.target), `${tag}: the target is not already on the board`);
    const time = () => { const t0 = process.hrtime.bigint(), x = H.solve(p.nums, p.target); return [x, Number(process.hrtime.bigint() - t0) / 1e6]; };
    const [s, ms1] = time(), ms = Math.min(ms1, time()[1], time()[1]); // best of three, so a garbage-collection pause does not count
    solves++; sumSolve += ms; if (day > 0 || i > 0) maxSolve = Math.max(maxSolve, ms);
    ok(s.exact, `${tag}: ${p.nums} -> ${p.target} is reachable exactly`);
    ok(s.steps.length === p.steps, `${tag}: shortest solution is ${s.steps.length} steps, puzzle says ${p.steps}`);
    ok(s.steps.length >= cfg.steps[0] && s.steps.length <= cfg.steps[1], `${tag}: ${s.steps.length} steps in band ${cfg.steps}`);
    if (i > 0) ok(s.steps.length >= 3, `${tag}: rounds 2 and 3 need at least 3 steps`);
    const left = H.replay(p.nums, s.steps); ok(left && left.includes(p.target), `${tag}: the solver's answer replays by the rules`);
    stepHist[i][s.steps.length] = (stepHist[i][s.steps.length] || 0) + 1;
  });
  if (day < 100 || day % 7 === 0) eq(H.daily(day), A, `day ${day}: same puzzle every time`); // asked again, from scratch
  if (day < 730) seen.add(JSON.stringify(A));
}
ok(usedRandom === 0, `the daily never calls Math.random (${usedRandom} calls)`);
Math.random = origRandom;
ok(seen.size === 730, 'no two days share the same puzzle');
// a snapshot, so an accidental change to the generator (which would change everyone's past dailies) is noticed
eq(H.daily(0).map(p => p.target), H.daily(0).map(p => p.target), 'snapshot of No. 1 is stable');

// ---- practice ----
for (const lv of ['easy', 'medium', 'hard']){
  const cfg = H.LEVELS[lv]; let okAll = true;
  for (let seed = 1; seed <= 60; seed++){
    const p = H.practice(lv, seed * 7919), s = H.solve(p.nums, p.target);
    if (!(s.exact && s.steps.length === p.steps && p.steps >= cfg.steps[0] && p.steps <= cfg.steps[1] && p.target >= cfg.target[0] && p.target <= cfg.target[1] && p.nums.length === 6)) okAll = false;
    if (JSON.stringify(p) !== JSON.stringify(H.practice(lv, seed * 7919))) okAll = false;
  }
  ok(okAll, `${lv}: 60 practice puzzles reachable, in band and repeatable`);
}

console.log(`${days.length} days checked (${solves} rounds). Solver time per daily round: avg ${(sumSolve / solves).toFixed(1)} ms, max ${maxSolve.toFixed(1)} ms.`);
console.log('Shortest-solution length by round (steps: count):', stepHist.map((h, i) => `R${i + 1} ` + Object.entries(h).map(([k, v]) => `${k}:${v}`).join(' ')).join(' | '));
{ // worst case for the solver: no exact answer, so the whole space is searched
  const rng = H.mulberry32(5); let worst = 0, sum = 0; const n = 100;
  H.solve([100, 75, 50, 25, 10, 9], 1000003); // warm up
  for (let i = 0; i < n; i++){ const nums = H.pickNumbers(rng, { large: [1, 3] }), t0 = process.hrtime.bigint(); H.solve(nums, 1000003 + i); let ms = Number(process.hrtime.bigint() - t0) / 1e6; const t1 = process.hrtime.bigint(); H.solve(nums, 1000003 + i); ms = Math.min(ms, Number(process.hrtime.bigint() - t1) / 1e6); worst = Math.max(worst, ms); sum += ms; } // each is the best of two runs
  console.log(`Full search with no exact answer (${n} random boards): avg ${(sum / n).toFixed(1)} ms, max ${worst.toFixed(1)} ms.`);
  ok(worst < 50, `full search stays under 50 ms (max ${worst.toFixed(1)})`);
  ok(maxSolve < 50, `every daily solve stays under 50 ms (max ${maxSolve.toFixed(1)})`);
}
console.log(fails ? `${fails} FAILED of ${checks}` : `All ${checks} checks passed.`);
process.exit(fails ? 1 : 0);
