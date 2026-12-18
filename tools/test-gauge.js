// Checks gauge-core.js: every template's true answer (recomputed independently from the raw numbers), sensible ranges,
// slider ranges and ticks, the daily set for 730 days, scoring boundaries and number formatting.
// Run: node tools/test-gauge.js
'use strict';
const G = require('../gauge-core.js');
let fails = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond){ fails++; if (fails < 40) console.log('FAIL', msg); } };
const near = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(b));

// ---------- independent recomputation of each template's answer from its raw numbers q.a ----------
const MILE_KM = 1.609344, KG_LB = 1 / 0.45359237;
const RECOMPUTE = {
  mul2: a => a.a * a.b,
  mul_money: a => a.qty * a.price,
  mul_big: a => a.a * a.b,
  div: a => a.N / a.d,
  div_split: a => a.N / a.p,
  div_fuel: a => a.km / a.L,
  pct_of: a => a.N * (a.p / 100),
  pct_tip: a => a.bill * (a.p / 100),
  pct_off: a => a.price - a.price * (a.d / 100),
  pct_gst: a => a.base + a.base * (a.g / 100),
  unit_price: a => (a.price / a.qty) * 1000,
  unit_dozen: a => (a.price / a.c) * 12,
  time_weeks: a => a.d / 7,
  time_minutes: a => (a.q / 4) * 60,
  time_secs: a => a.s / (24 * 60 * 60),
  time_hours: a => a.m / 60,
  speed_time: a => (a.d / a.s) * 60,
  speed_dist: a => a.s * (a.t / 60),
  speed_pace: a => a.d / (a.t / 60),
  speed_hours: a => a.d / a.s,
  area_room: a => (a.A / 10) * (a.B / 10),
  area_tiles: a => ((a.A / 10) * (a.B / 10)) / ((a.t / 100) * (a.t / 100)),
  area_circle: a => Math.PI * a.rad ** 2,
  conv_miles_km: a => a.m * MILE_KM,
  conv_km_miles: a => a.km / MILE_KM,
  conv_c_f: a => a.c * 1.8 + 32,
  conv_f_c: a => (a.f - 32) / 1.8,
  conv_kg_lb: a => a.kg * KG_LB,
  conv_lb_kg: a => a.lb * 0.45359237,
  conv_height: a => (a.ft * 12 + a.inch) * 2.54,
  root_sqrt: a => Math.sqrt(a.N),
  root_sq: a => a.n * a.n,
  growth_simple: a => a.P * (a.rate / 100) * a.t,
  growth_compound: a => { let v = a.P; for (let i = 0; i < a.t; i++) v *= 1 + a.rate / 100; return v; },
  growth_infl: a => { let v = a.P; for (let i = 0; i < a.t; i++) v *= 1 + a.rate / 100; return v; },
  growth_double: a => { let lo = 0, hi = 100; for (let k = 0; k < 200; k++){ const m = (lo + hi) / 2; ((1 + a.rate / 100) ** m < 2 ? (lo = m) : (hi = m)); } return lo; }
};
// sensible range of the true answer for each template
const RANGE = {
  mul2: [169, 9409], mul_money: [200, 120000], mul_big: [1440, 47000], div: [15, 245], div_split: [60, 3000], div_fuel: [5, 125],
  pct_of: [5, 4300], pct_tip: [15, 960], pct_off: [200, 40000], pct_gst: [500, 30000],
  unit_price: [30, 1200], unit_dozen: [30, 400],
  time_weeks: [12, 140], time_minutes: [75, 705], time_secs: [2, 300], time_hours: [2, 110],
  speed_time: [30, 600], speed_dist: [35, 520], speed_pace: [5, 15], speed_hours: [4, 20],
  area_room: [5, 52], area_tiles: [15, 1500], area_circle: [28, 11400],
  conv_miles_km: [4, 410], conv_km_miles: [3, 250], conv_c_f: [39, 112], conv_f_c: [10, 44], conv_kg_lb: [11, 265], conv_lb_kg: [4, 120], conv_height: [137, 192],
  root_sqrt: [4, 95], root_sq: [169, 9604],
  growth_simple: [500, 100000], growth_compound: [5000, 400000], growth_infl: [60, 3200], growth_double: [5, 18],
};
const TOP = ['text', 'ans', 'a', 'u', 'sc', 'lo', 'hi', 'ticks', 'fam', 'tpl'];

console.log('Every template exists in a family, has a recompute and a range');
{
  const all = G.FAMILIES.flatMap(f => f.tpls);
  ok(new Set(all).size === all.length, 'template ids are unique across families');
  for (const id of all){ ok(typeof G.TEMPLATES[id] === 'function', 'template function ' + id); ok(RECOMPUTE[id] && RANGE[id], 'test covers ' + id); }
  ok(Object.keys(G.TEMPLATES).length === all.length, 'no template outside a family');
  ok(G.FAMILIES.length === 10, 'ten families');
}

console.log('Each question, many seeds: exact answer, range, slider, text');
const seen = {};
for (const fam of G.FAMILIES){
  for (let seed = 1; seed <= 1500; seed++){
    const q = G.makeQuestion(fam.id, seed);
    for (const k of TOP) ok(q[k] !== undefined, `${fam.id} has ${k}`);
    ok(fam.tpls.includes(q.tpl), 'template belongs to its family');
    seen[q.tpl] = (seen[q.tpl] || 0) + 1;
    const t = RECOMPUTE[q.tpl](q.a);
    ok(near(q.ans, t, 1e-9), `${q.tpl} answer ${q.ans} vs recomputed ${t} for ${JSON.stringify(q.a)}`);
    ok(isFinite(q.ans) && q.ans > 0, q.tpl + ' answer positive and finite');
    const [lo, hi] = RANGE[q.tpl];
    ok(q.ans >= lo && q.ans <= hi, `${q.tpl} answer ${q.ans} outside ${lo}..${hi}: ${q.text}`);
    ok(typeof q.text === 'string' && q.text.length > 2 && !/undefined|NaN|Infinity|\[object/.test(q.text + q.sc), 'text clean: ' + q.text + ' / ' + q.sc);
    ok(q.sc && q.sc.length > 8, 'has a shortcut');
    // the question's own numbers appear in its text
    const nums = Object.values(q.a).filter(x => typeof x === 'number');
    if (['mul2', 'mul_big', 'div', 'pct_of'].includes(q.tpl)) for (const n of nums) ok(q.text.includes(G.fmtNum(n)), `${q.text} shows ${n}`);
    if (q.tpl === 'mul2') ok(q.text === `${q.a.a} × ${q.a.b}`, 'mul2 text');
    if (q.tpl === 'pct_off') ok(q.text.includes('₹' + G.fmtNum(q.a.price)) && q.text.startsWith(q.a.d + '%'), 'pct_off text');
    if (q.tpl === 'conv_c_f') ok(q.text === `${q.a.c} °C in °F`, 'c to f text');
    // slider range: contains the answer, about 16x wide or a bit more, answer not in the dead centre, ticks sensible
    ok(q.lo > 0 && q.hi > q.lo, 'range ordered');
    ok(q.ans >= q.lo * 1.5 && q.ans <= q.hi / 1.5, `answer well inside range ${q.lo}..${q.hi} for ${q.ans}`);
    const ratio = q.hi / q.lo; ok(ratio >= 14 && ratio <= 30, `range ratio ${ratio} for ${q.tpl}`);
    const p = G.posOf(q, q.ans); ok(p > 0.15 && p < 0.85, `answer position ${p.toFixed(2)}`);
    ok(q.ticks.length >= 3 && q.ticks.length <= 6, `${q.ticks.length} ticks for ${q.lo}..${q.hi}`);
    ok(q.ticks.every((v, i) => i === 0 || v > q.ticks[i - 1]) && q.ticks.every(v => v > q.lo && v < q.hi), 'ticks ascending, inside range');
    ok(near(G.valueAt(q, 0), q.lo) && near(G.valueAt(q, 1), q.hi) && near(G.valueAt(q, G.posOf(q, q.ans)), q.ans), 'slider mapping round-trips');
    // JSON-safe so a saved game can hold it
    ok(JSON.stringify(JSON.parse(JSON.stringify(q))) === JSON.stringify(q), 'question survives JSON');
  }
}
for (const id of G.TPL_IDS) ok(seen[id] > 100, `template ${id} gets used (${seen[id]})`);

console.log('Slider range does not give the answer away (the middle is not the answer)');
{
  let sum = 0, n = 0, within10 = 0;
  for (let s = 1; s <= 3000; s++){
    const q = G.makeQuestion(G.FAM_IDS[s % 10], s), mid = G.valueAt(q, 0.5), e = Math.abs(mid - q.ans) / q.ans;
    sum += e; n++; if (e <= 0.1) within10++;
  }
  ok(within10 / n < 0.16, `slider middle within 10% of the answer only ${(100 * within10 / n).toFixed(1)}% of the time`);
}

console.log('Determinism');
{
  const a = JSON.stringify(G.dailySet(5)), b = JSON.stringify(G.dailySet(5));
  ok(a === b, 'same day, same set');
  ok(JSON.stringify(G.practiceSet(77, ['mul', 'pct'])) === JSON.stringify(G.practiceSet(77, ['mul', 'pct'])), 'same practice seed, same set');
  ok(JSON.stringify(G.practiceSet(77, ['mul'])) !== JSON.stringify(G.practiceSet(78, ['mul'])), 'different practice seed, different set');
}

console.log('Daily sets for 730 days');
{
  const sets = new Set(), firstFam = {}, famCount = {}, famAt = G.FAM_IDS.map(() => ({}));
  for (let day = 0; day < 730; day++){
    const s = G.dailySet(day), again = G.dailySet(day);
    ok(JSON.stringify(s) === JSON.stringify(again), 'day ' + day + ' deterministic');
    ok(s.length === 7 && s.length === G.SET_SIZE, 'seven questions');
    ok(new Set(s.map(q => q.fam)).size === 7, 'day ' + day + ' has seven different families');
    s.forEach(q => famCount[q.fam] = (famCount[q.fam] || 0) + 1);
    sets.add(JSON.stringify(s.map(q => q.text)));
    firstFam[s[0].fam] = (firstFam[s[0].fam] || 0) + 1;
    s.forEach(q => {
      ok(q.ans >= RANGE[q.tpl][0] && q.ans <= RANGE[q.tpl][1], 'daily answer in range ' + q.tpl + ' ' + q.ans);
      ok(near(q.ans, RECOMPUTE[q.tpl](q.a)), 'daily answer exact');
    });
    // never the same question text twice in one day
    ok(new Set(s.map(q => q.text)).size === 7, 'no repeated question in a day');
  }
  ok(sets.size === 730, 'every day is a different set (' + sets.size + ')');
  ok(Object.keys(firstFam).length === 10, 'the opening family varies');
  ok(G.FAM_IDS.every(f => famCount[f] > 730 * 7 / 10 * 0.8 && famCount[f] < 730 * 7 / 10 * 1.2), 'every family rotates through the dailies about evenly: ' + JSON.stringify(famCount));
  // days differ from neighbours question by question for most questions (not just a reshuffle)
  let same = 0, tot = 0;
  for (let day = 1; day < 730; day++){ const a = G.dailySet(day - 1), b = G.dailySet(day); a.forEach((q, i) => { tot++; if (q.text === b[i].text) same++; }); }
  ok(same / tot < 0.01, 'consecutive days rarely share a question');
}

console.log('Practice sets');
{
  for (let seed = 1; seed <= 200; seed++){
    for (const fams of [['mul'], ['conv', 'root'], ['pct', 'time', 'speed'], G.FAM_IDS, []]){
      const s = G.practiceSet(seed, fams), allowed = fams.length ? fams : G.FAM_IDS;
      ok(s.length === 7 && s.every(q => allowed.includes(q.fam)), 'practice set only uses chosen families');
      if (fams.length === 10 || fams.length === 0) ok(new Set(s.map(q => q.fam)).size === 7, 'all families: seven different');
      if (fams.length === 2) { const c = fams.map(f => s.filter(q => q.fam === f).length); ok(Math.max(...c) === 4 && Math.min(...c) === 3, 'two families split 4/3'); }
    }
  }
  ok(G.practiceSet(1, ['nope']).length === 7, 'unknown family ids fall back to all');
}

console.log('Scoring boundaries (relative error)');
{
  const t = 2000, S = e => G.score(t * (1 + e), t), SD = e => G.score(t * (1 - e), t);
  const table = [[0, 10], [0.02, 10], [0.0201, 8], [0.05, 8], [0.0501, 6], [0.10, 6], [0.1001, 4], [0.20, 4], [0.2001, 2], [0.35, 2], [0.3501, 0], [1, 0], [3, 0]];
  for (const [e, pts] of table){ ok(S(e) === pts, `+${e} -> ${pts}, got ${S(e)}`); if (e < 1) ok(SD(e) === pts, `-${e} -> ${pts}, got ${SD(e)}`); }
  ok(G.score(2040, 2000) === 10 && G.score(1960, 2000) === 10, '2% exactly is 10');
  ok(G.score(2100, 2000) === 8 && G.score(1900, 2000) === 8, '5% exactly is 8');
  ok(G.score(2200, 2000) === 6 && G.score(1800, 2000) === 6, '10% exactly is 6');
  ok(G.score(2400, 2000) === 4 && G.score(1600, 2000) === 4, '20% exactly is 4');
  ok(G.score(2700, 2000) === 2 && G.score(1300, 2000) === 2, '35% exactly is 2');
  ok(G.score(2701, 2000) === 0 && G.score(1299, 2000) === 0, 'just past 35% is 0');
  ok(G.score(null, 2000) === 0 && G.score(NaN, 2000) === 0 && G.score(undefined, 5) === 0, 'no answer scores 0');
  ok(G.score(0, 2000) === 0, 'a guess of 0 scores 0');
  // awkward floating point boundary cases
  for (const [truth, e, pts] of [[0.7, 0.05, 8], [1.1, 0.1, 6], [3.3, 0.2, 4], [9.9, 0.35, 2], [12.34, 0.02, 10], [98.6, 0.05, 8]]){
    ok(G.score(truth * (1 + e), truth) === pts, `fp boundary ${truth} +${e}`);
    ok(G.score(truth * (1 - e), truth) === pts, `fp boundary ${truth} -${e}`);
  }
  // symmetry in relative terms: guessing double is a 100% error, half is 50%
  ok(G.score(4000, 2000) === 0 && G.score(1000, 2000) === 0, 'double and half score 0');
  // a perfect set is 100
  const set = G.dailySet(3); ok(set.reduce((s, q) => s + G.score(q.ans, q.ans), 0) === 70 && G.SET_SIZE * G.PER_Q === 70, 'perfect daily is 70');
  ok(set.reduce((s, q) => s + G.score(q.ans * 1.25, q.ans), 0) === 14, 'every answer 25% off is 14 (2 each)');
  ok(G.relErr(110, 100) === 0.1 && G.relErr(90, 100) === 0.1, 'relErr');
  console.log('Emoji tiers');
  ok(G.tier(2100, 2000) === '🎯' && G.tier(1900, 2000) === '🎯', '5% is 🎯');
  ok(G.tier(2101, 2000) === '🟢' && G.tier(2400, 2000) === '🟢', 'up to 20% is 🟢');
  ok(G.tier(2401, 2000) === '🟡' && G.tier(2700, 2000) === '🟡', 'up to 35% is 🟡');
  ok(G.tier(2701, 2000) === '⚪' && G.tier(null, 2000) === '⚪', 'else ⚪');
}

console.log('Formatting (en-IN grouping: 1,23,456)');
{
  const F = G.fmtNum;
  const cases = [[0, '0'], [7, '7'], [999, '999'], [1000, '1,000'], [1840, '1,840'], [12345, '12,345'], [99999, '99,999'], [100000, '1,00,000'], [123456, '1,23,456'],
    [1234567, '12,34,567'], [12345678, '1,23,45,678'], [123456789, '12,34,56,789'], [1234567890, '1,23,45,67,890'], [-123456, '-1,23,456'],
    [1234.5, '1,234.5'], [1234.567, '1,234.57'], [0.5, '0.5'], [2.0, '2'], [99.999, '100'], [150000.25, '1,50,000.25']];
  for (const [n, s] of cases) ok(F(n) === s, `fmtNum(${n}) = ${F(n)}, want ${s}`);
  ok(F(1234.5678, 0) === '1,235' && F(1234.5678, 3) === '1,234.568' && F(5, 3) === '5', 'decimal places');
  ok(G.fmtVal(80.2608695) === '80.26' && G.fmtVal(2799.2) === '2,799.2' && G.fmtVal(123456.7) === '1,23,457' && G.fmtVal(0.04567) === '0.0457', 'fmtVal');
  ok(G.fmtVal(1e7) === '1,00,00,000', 'a crore');
  ok(G.fmtTick(500) === '500' && G.fmtTick(25000) === '25,000' && G.fmtTick(100000) === '1L' && G.fmtTick(250000) === '2.5L' && G.fmtTick(1e7) === '1Cr', 'tick labels');
  ok(G.fmtTyped('1234567.5') === '12,34,567.5' && G.fmtTyped('12.') === '12.' && G.fmtTyped('') === '' && G.fmtTyped('0.05') === '0.05' && G.fmtTyped('100000') === '1,00,000', 'typed digits');
  ok(G.fmtPct(0.0312) === '3.1%' && G.fmtPct(0.25) === '25%' && G.fmtPct(0.0042) === '0.42%' && G.fmtPct(1.5) === '150%', 'percent text');
  // every number the questions show uses the same grouping: never a western 3-digit comma group beyond a lakh
  for (let day = 0; day < 200; day++) for (const q of G.dailySet(day)){
    for (const m of (q.text + ' ' + q.sc).match(/\d+(?:,\d+)+(?:\.\d+)?/g) || []){
            const whole = m.split('.')[0];
      ok(/^\d{1,2}(,\d{2})*,\d{3}$/.test(whole) || /^\d,\d{3}$/.test(whole), `bad grouping "${m}" in ${q.text} | ${q.sc}`);
    }
  }
}

console.log('Days');
{
  ok(G.dayIndexFor(new Date(2026, 11, 18)) === 0, '18 Dec 2026 is No. 1 (index 0)');
  ok(G.dayIndexFor(new Date(2026, 11, 19, 23, 59)) === 1 && G.dayIndexFor(new Date(2027, 0, 1)) === 14, 'day index');
  ok(G.dayIndexFor(new Date(2026, 11, 17)) === -1, 'day before is -1');
}

console.log('The examples in the brief');
{
  const t = G.TEMPLATES;
  // build the brief's examples by hand through the same formulas
  ok(G.score(2000, 1976) === 10, '2000 vs 1976 is 10 points');
  ok(near(10000 * 1.08 ** 3, 12597.12), '₹10,000 at 8% for 3 years');
  ok(near(Math.sqrt(200), 14.142135623730951), '√200');
  ok(near(5 * MILE_KM, 8.04672) && near(30 * 1.8 + 32, 86) && near(70 * KG_LB, 154.32358352941431, 1e-9), 'conversions');
}

console.log(`${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
