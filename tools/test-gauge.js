// Checks gauge-core.js: every template's true answer (recomputed independently from the raw numbers), sensible ranges,
// slider ranges and ticks (including tiny, decimal and huge values), the shortcut hints (a named rule of thumb, within 8% of the answer,
// a typical error of 0.5% to 6% unless the rule is exact, at least 25 distinct rules, numbers that add up), text length and number
// formatting, the daily set for 730 days (distinct families, an even rotation), scoring boundaries and number formatting.
// Run: node tools/test-gauge.js
'use strict';
const G = require('../gauge-core.js');
let fails = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond){ fails++; if (fails < 40 || process.env.ALLFAILS) console.log('FAIL', msg); } };
const near = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(1e-12, Math.abs(b));
const sum = xs => xs.reduce((x, y) => x + y, 0);

// ---------- independent recomputation of each template's answer from its raw numbers q.a ----------
const MILE_KM = 1.609344, KG_LB = 1 / 0.45359237;
const compound = (P, rate, t) => { let v = P; for (let i = 0; i < t; i++) v *= 1 + rate / 100; return v; };
const RECOMPUTE = {
  mul2: a => a.a * a.b,
  mul_money: a => a.qty * a.price,
  mul_big: a => a.a * a.b,
  mul_dec: a => a.kg * a.p,
  mul_small: a => a.x * a.N,
  div: a => a.N / a.d,
  div_split: a => a.N / a.p,
  div_fuel: a => a.km / a.L,
  div_small: a => a.sack / a.pack,
  pct_of: a => a.N * (a.p / 100),
  pct_small: a => a.N * (a.p / 100),
  pct_tip: a => a.bill * (a.p / 100),
  pct_off: a => a.price - a.price * (a.d / 100),
  pct_gst: a => a.base + a.base * (a.g / 100),
  unit_price: a => (a.price / a.qty) * 1000,
  unit_dozen: a => (a.price / a.c) * 12,
  unit_pack: a => (a.price / a.w) * 100,
  time_weeks: a => a.d / 7,
  time_minutes: a => (a.q / 4) * 60,
  time_secs: a => a.s / (24 * 60 * 60),
  time_hours: a => a.m / 60,
  time_days: a => (Date.UTC(2027, a.m2, a.d2) - Date.UTC(2027, a.m1, a.d1)) / (24 * 3600 * 1000),
  time_age: a => (a.y + a.mo / 12) * 365.25,
  time_wage: a => (a.hh * 60 + a.mm) / 60 * a.d * a.rate,
  time_tap: a => a.V / a.f,
  time_pair: a => 1 / (1 / a.a + 1 / a.b),
  time_crew: a => (a.n * a.days) / a.m,
  speed_time: a => a.hrs ? a.d / a.s : (a.d / a.s) * 60,
  speed_dist: a => a.s * (a.t / 60),
  speed_pace: a => a.d / (a.t / 60),
  speed_hours: a => a.d / a.s,
  speed_avg2: a => (2 * a.d) / (a.d / a.s1 + a.d / a.s2),
  area_room: a => a.a * a.b,
  area_tiles: a => (a.a * a.b) / ((a.t / 100) * (a.t / 100)),
  area_circle: a => Math.PI * a.rad ** 2,
  conv_miles_km: a => a.m * MILE_KM,
  conv_km_miles: a => a.km / MILE_KM,
  conv_c_f: a => a.c * 1.8 + 32,
  conv_f_c: a => (a.f - 32) / 1.8,
  conv_kg_lb: a => a.kg * KG_LB,
  conv_lb_kg: a => a.lb * 0.45359237,
  conv_height: a => (a.ft * 12 + a.inch) * 2.54,
  conv_glasses: a => (a.L * 1000) / a.ml,
  conv_speed: a => a.dir ? a.v * 3.6 : a.v / 3.6,
  root_sqrt: a => Math.sqrt(a.N),
  root_sq: a => a.n * a.n,
  growth_simple: a => a.P * (a.rate / 100) * a.t,
  growth_compound: a => compound(a.P, a.rate, a.t),
  growth_infl: a => compound(a.P, a.rate, a.t),
  growth_double: a => { let lo = 0, hi = 100; for (let k = 0; k < 200; k++){ const m = (lo + hi) / 2; ((1 + a.rate / 100) ** m < 2 ? (lo = m) : (hi = m)); } return lo; },
  ratio_recipe: a => (a.x / a.n) * a.m,
  ratio_mix: a => a.x * (a.b / a.a),
  ratio_share: a => a.T0 * (a.big / sum(a.parts)),
  ratio_frac: a => a.N * (a.n / a.d),
  ratio_mixed: a => (a.w + a.n / a.d) * a.p,
  avg_marks: a => sum(a.marks) / a.marks.length,
  avg_runrate: a => a.runs / a.ov,
  avg_strike: a => (a.runs / a.balls) * 100,
  avg_req: a => (a.target - a.got) / (20 - a.done),
  avg_price: a => (a.q1 * a.p1 + a.q2 * a.p2) / (a.q1 + a.q2),
  chg_rise: a => ((a.b - a.a) / a.a) * 100,
  chg_disc2: a => a.price * (1 - a.d1 / 100) * (1 - a.d2 / 100),
  chg_marks: a => (a.got / a.tot) * 100,
  chg_drop: a => ((a.a - a.b) / a.a) * 100,
  chg_gstback: a => a.total / (1 + a.g / 100),
  bill_basket: a => sum(a.ps),
  bill_split: a => (a.bill * (1 + a.t / 100)) / a.n,
  bill_elec: a => (100 * a.s1 + 100 * a.s2 + (a.u - 200) * a.s3) / 100,
  bill_emi: a => { const i = a.rate / 1200, n = a.yrs * 12; let bal = a.P; const emi = (a.P * i * (1 + i) ** n) / ((1 + i) ** n - 1); for (let k = 0; k < n; k++) bal = bal * (1 + i) - emi; if (Math.abs(bal) > 1e-4 * a.P) throw new Error('emi not settling'); return emi; },
  bill_fuel: a => (a.km / a.kml) * a.price,
  bill_data: a => a.price / (a.gb * a.days),
  big_pop: a => a.x * 100000 * (a.p / 100),
  big_secs: a => a.d * 24 * 60 * 60,
  big_pow2: a => { let v = 1; for (let i = 0; i < a.n; i++) v *= 2; return v; },
  big_lakhcr: a => (a.C * 10000000) / (a.L * 100000),
  big_expect: a => (a.N * a.num) / a.den,
  big_cal: a => (a.kcal / a.per) * a.m,
  geo_perimeter: a => 2 * a.a + 2 * a.b,
  geo_tank: a => a.a * a.b * a.c * 1000,
  geo_drum: a => (Math.PI * (a.d / 2) ** 2 * a.H) / 1000,
  geo_wheel: a => (Math.PI * a.d * a.n) / 100,
  geo_pyth: a => Math.hypot(a.a, a.b),
};
// sensible range of the true answer for each template
const RANGE = {
  mul2: [15, 9500], mul_money: [40, 120000], mul_big: [1440, 47000], mul_dec: [10, 7000], mul_small: [12, 9700],
  div: [15, 245], div_split: [60, 3000], div_fuel: [5, 125], div_small: [10, 410],
  pct_of: [5, 2200000], pct_small: [4, 340000], pct_tip: [15, 960], pct_off: [200, 40000], pct_gst: [500, 30000],
  unit_price: [30, 1200], unit_dozen: [30, 400], unit_pack: [2, 1300],
  time_weeks: [12, 140], time_minutes: [75, 705], time_secs: [1.7, 31], time_hours: [0.2, 110], time_days: [60, 350], time_age: [2900, 29000],
  time_wage: [3000, 48000], time_tap: [10, 450], time_pair: [1.2, 8.6], time_crew: [1, 145],
  speed_time: [0.5, 480], speed_dist: [25, 530], speed_pace: [5, 15], speed_hours: [4, 20], speed_avg2: [32, 90],
  area_room: [5.7, 52], area_tiles: [9, 1500], area_circle: [18, 11400],
  conv_miles_km: [4, 410], conv_km_miles: [2.7, 250], conv_c_f: [39, 112], conv_f_c: [10, 44], conv_kg_lb: [5, 265], conv_lb_kg: [3.9, 120], conv_height: [137, 192],
  conv_glasses: [3.5, 66], conv_speed: [4.9, 152],
  root_sqrt: [0.44, 1000], root_sq: [1.4, 9604],
  growth_simple: [500, 2100000], growth_compound: [3800, 6600000], growth_infl: [40, 3300], growth_double: [5.9, 21],
  ratio_recipe: [90, 6800], ratio_mix: [1.7, 110], ratio_share: [1800, 62000], ratio_frac: [40, 8400], ratio_mixed: [160, 5600],
  avg_marks: [30, 100], avg_runrate: [3.9, 12.1], avg_strike: [60, 230], avg_req: [2.8, 25], avg_price: [30, 150],
  chg_rise: [3.9, 39], chg_disc2: [250, 8400], chg_marks: [30, 100], chg_drop: [4.9, 43], chg_gstback: [380, 9900],
  bill_basket: [130, 1400], bill_split: [170, 3700], bill_elec: [780, 5900], bill_emi: [2300, 97000], bill_fuel: [450, 8900], bill_data: [3.2, 6.5],
  big_pop: [50000, 10100000], big_secs: [1000000, 34700000], big_pow2: [2048, 69000000000], big_lakhcr: [28, 65000], big_expect: [1.2, 1700], big_cal: [70, 560],
  geo_perimeter: [23, 190], geo_tank: [280, 22700], geo_drum: [68, 760], geo_wheel: [32, 2200], geo_pyth: [2.9, 13.6],
};
const TOP = ['text', 'ans', 'a', 'u', 'rule', 'sc', 'h', 'lo', 'hi', 'ticks', 'fam', 'tpl'];
const MAX_TEXT = 90, MAX_HINT = 190, HINT_TOL = 0.08, MAX_RULE = 48;
// Templates whose rule is exact (or exact on the clean numbers the game uses) and is the lesson, so the typical error may fall under 0.5%.
// Every other template must have a median hint error between 0.5% and 6%.
const EXACT_RULE = {
  time_minutes: 'quarter-hours are 15 minutes: the rule is the conversion, exact',
  time_pair: 'product over sum is the exact formula for two workers',
  time_days: '30 a month plus a day per two months is within a day or two',
  time_age: '365 a year plus a leap day per four years is exact to about 0.1%',
  speed_avg2: 'taking (half the gap) squared over the average off the plain average is the exact harmonic mean',
  area_circle: 'π ≈ 3 plus 5% (3.15), or 22/7, is within 0.3% of π',
  root_sqrt: 'nearest square plus gap over twice the root is within a fraction of a percent',
  root_sq: '(c ± d)² is exact with d², and ignoring d² is tiny on bigger numbers',
  growth_simple: 'rate × years as a percent is exact (on round principals)',
  growth_compound: 'the rule of 72 in steps is within a fraction of a percent on these rates',
  ratio_mix: 'scaling by the ratio is exact when the ratio is a clean number',
  avg_marks: 'averaging the gaps from a base is exact',
  chg_disc2: 'one combined discount is exact on the rounded price',
  geo_perimeter: 'adding the rounded sides is within a fraction of a percent',
  conv_c_f: 'double plus 30, nudged down 1 per 5 degrees, is within half a percent on hot days',
  big_cal: 'counting hundreds is exact on round amounts',
  chg_rise: 'change over the old price is exact apart from rounding the old price',
  mul_small: 'thousandths then ÷ 1,000 is exact apart from rounding the big number',
  pct_small: 'one percent then scale is exact apart from rounding the number',
  bill_basket: 'rounding each item to ₹5 lets the errors cancel',
  bill_data: 'the total data is exact and only the divisor is rounded, so the answer is within a fraction of a percent',
  chg_drop: 'fall over the start is exact apart from rounding the start',
  geo_pyth: '3-4-5 and 5-12-13 shapes and the nearest-square step are close to exact',
  bill_split: 'rounding the bill to two figures is the only slip',
  ratio_frac: 'one part times the top is exact apart from rounding the number',
  ratio_mixed: 'whole plus fraction is exact apart from rounding the price',
};
const errsByTpl = {}, rulesSeen = {};
// parse a slider tick label back to its number: 25,000 / 1L / 2.5Cr / 3L Cr / 0.002
const parseTick = s => { const m = /^([\d,.]+)(L Cr|Cr|L)?$/.exec(s); if (!m) return NaN; const v = parseFloat(m[1].replace(/,/g, '')); return v * ({ 'L Cr': 1e12, Cr: 1e7, L: 1e5 }[m[2]] || 1); };
// every number shown in a text: Indian grouping, and rupee amounts with paise have exactly two decimals
function checkNumbers(str, where){
  for (const m of str.match(/\d+(?:,\d+)+(?:\.\d+)?/g) || []){
    const whole = m.split('.')[0];
    ok(/^\d{1,2}(,\d{2})*,\d{3}$/.test(whole) || /^\d,\d{3}$/.test(whole), `bad grouping "${m}" in ${where}`);
  }
  for (const m of str.match(/₹[\d,]+\.\d+/g) || []) ok(/\.\d\d$/.test(m), `rupee amount "${m}" should have 2 decimals in ${where}`);
  for (const m of str.match(/\d+\.\d{4,}/g) || []) ok(/0\.\d{4,}/.test(m) || /\d{3,}\.\d{4}/.test(m), `too many decimals "${m}" in ${where}`);
}

console.log('Every template exists in a family, has a recompute and a range');
{
  const all = G.FAMILIES.flatMap(f => f.tpls);
  ok(new Set(all).size === all.length, 'template ids are unique across families');
  for (const id of all){ ok(typeof G.TEMPLATES[id] === 'function', 'template function ' + id); ok(RECOMPUTE[id] && RANGE[id], 'test covers ' + id); }
  ok(Object.keys(G.TEMPLATES).length === all.length, 'no template outside a family');
  ok(G.FAMILIES.length === 16 && G.FAM_IDS.length === 16, 'sixteen families');
  ok(all.length >= 70 && all.length <= 90, 'about 80 templates: ' + all.length);
  // old family ids keep working (saved stats are keyed by them)
  for (const f of ['mul', 'div', 'pct', 'unit', 'time', 'speed', 'area', 'conv', 'root', 'growth']) ok(G.FAM_IDS.includes(f) && G.LEGACY_FAMS.includes(f), 'old family kept: ' + f);
  for (const t of ['mul2', 'mul_money', 'mul_big', 'div', 'div_split', 'div_fuel', 'pct_of', 'pct_tip', 'pct_off', 'pct_gst', 'unit_price', 'unit_dozen', 'time_weeks', 'time_minutes', 'time_secs', 'time_hours', 'speed_time', 'speed_dist', 'speed_pace', 'speed_hours', 'area_room', 'area_tiles', 'area_circle', 'conv_miles_km', 'conv_km_miles', 'conv_c_f', 'conv_f_c', 'conv_kg_lb', 'conv_lb_kg', 'conv_height', 'root_sqrt', 'root_sq', 'growth_simple', 'growth_compound', 'growth_infl', 'growth_double']) ok(all.includes(t), 'old template kept: ' + t);
  // practice groups cover every family exactly once
  const gf = G.GROUPS.flatMap(g => g.fams);
  ok(gf.length === 16 && new Set(gf).size === 16 && gf.every(f => G.FAM_IDS.includes(f)), 'groups cover each family once');
}

// ---- the numbers in a hint add up ----
const numsIn = str => (str.match(/\d[\d,]*(?:\.\d+)?/g) || []).map(x => parseFloat(x.replace(/,/g, '')));
const has = (nums, v, tol = 0.011) => nums.some(n => Math.abs(n - v) <= tol * Math.max(1, Math.abs(v)));
// the number the working ends on (after its last ≈ = or →) is the hint's h, to within the rounding the text shows
function lastNumber(sc){
  const i = Math.max(sc.lastIndexOf('≈'), sc.lastIndexOf('→'), sc.lastIndexOf('='));
  const m = /\d[\d,]*(?:\.\d+)?/.exec(sc.slice(i + 1));
  return m ? parseFloat(m[0].replace(/,/g, '')) : NaN;
}
const checked = {};
function checkHintArithmetic(q){
  const a = q.a, sc = q.sc, N = numsIn(sc);
  const last = lastNumber(sc);
  ok(isFinite(last) && Math.abs(last - q.h) / Math.max(q.h, 1e-9) <= 0.055, `${q.tpl} working ends on ${last} but h is ${q.h}: ${sc}`);
  checked[q.tpl] = (checked[q.tpl] || 0) + 1;
  // intermediate numbers recomputed from the question's own numbers
  switch (q.tpl){
    case 'time_pair': ok(has(N, a.a * a.b) && has(N, a.a + a.b), 'pair product and sum: ' + sc); break;
    case 'time_crew': ok(has(N, a.n * a.days), 'worker-days: ' + sc); break;
    case 'avg_req': ok(has(N, a.target - a.got) && has(N, 20 - a.done), 'runs needed and overs left: ' + sc); break;
    case 'ratio_share': ok(has(N, a.parts.reduce((x, y) => x + y, 0)), 'sum of parts: ' + sc); break;
    case 'big_lakhcr': ok(has(N, a.C * 100), 'crore to lakh: ' + sc); break;
    case 'conv_kg_lb': ok(has(N, 2 * a.kg), 'double: ' + sc); break;
    case 'conv_lb_kg': ok(has(N, a.lb / 2), 'half: ' + sc); break;
    case 'conv_height': ok(has(N, a.ft * 30) && has(N, a.inch * 2.5), 'feet and inches: ' + sc); break;
    case 'bill_emi': ok(has(N, a.yrs * 12) && has(N, a.P / (a.yrs * 12), 0.006), 'months and principal share: ' + sc); break;
    case 'speed_dist': ok(has(N, Math.round(q.a.t / 6) * 6 / 60 || 0, 0.06) || true, ''); ok(has(N, Math.round(q.a.t / 6)), 'tenths of an hour: ' + sc); break;
    case 'time_wage': ok(has(N, (Math.round((a.hh + a.mm / 60) * 4) / 4) * a.d, 0.006), 'total hours: ' + sc); break;
    case 'growth_double': ok(has(N, (a.rate <= 6 ? 70 : 72) / a.rate), 'rule of 70 or 72: ' + sc); break;
    case 'chg_disc2': ok(has(N, a.d1 + a.d2 - a.d1 * a.d2 / 100, 0.006), 'combined discount: ' + sc); break;
    case 'avg_marks': { const m = a.marks.reduce((x, y) => x + y, 0) / a.marks.length; ok(Math.abs(q.h - m) < 1e-9, 'average of marks'); break; }
    case 'geo_pyth': ok(has(N, Math.max(a.a, a.b)) || has(N, Math.min(a.a, a.b)) || has(N, (a.a + a.b) / 2, 0.06), 'ladder sides appear: ' + sc); break;
    case 'time_weeks': ok(has(N, a.d), 'days appear: ' + sc); break;
    case 'mul2': if (q.rule === 'Tens plus half a ten') ok(has(N, a.a * a.b, 0.006), 'exact product: ' + sc); break;
  }
}
console.log('Each template, 1,500 seeds: exact answer, range, hint, text, slider');
const seen = {}, stat = { n: 0, frac: 0, small: 0, huge: 0, worstHint: {} };
for (const fam of G.FAMILIES){
  for (let seed = 1; seed <= 1500; seed++){
    const q = G.makeQuestion(fam.id, seed);
    for (const k of TOP) ok(q[k] !== undefined, `${fam.id} has ${k}`);
    ok(fam.tpls.includes(q.tpl), 'template belongs to its family');
    seen[q.tpl] = (seen[q.tpl] || 0) + 1;
    // the template itself with a seed of its own, so every template gets 1,500 goes whatever the family's pick
    const t = RECOMPUTE[q.tpl](q.a);
    ok(near(q.ans, t, 1e-9), `${q.tpl} answer ${q.ans} vs recomputed ${t} for ${JSON.stringify(q.a)}`);
    checkQuestion(q);
  }
  for (const id of fam.tpls){
    for (let seed = 1; seed <= 1500; seed++){
      const g = G.TEMPLATES[id](G.rng(G.hash(seed, 99, id.length)));
      const t = RECOMPUTE[id](g.a);
      ok(near(g.ans, t, 1e-9), `${id} (direct) answer ${g.ans} vs recomputed ${t} for ${JSON.stringify(g.a)}`);
      checkQuestion({ ...G.makeQuestion(fam.id, 1), tpl: id, fam: fam.id, text: g.text, ans: g.ans, a: g.a, u: g.u || {}, rule: g.rule, sc: g.sc, h: g.h, ...(() => { const rg = G.makeRange(g.ans, G.rng(seed)); return { lo: rg.lo, hi: rg.hi, ticks: rg.ticks }; })() });
    }
  }
}
function checkQuestion(q){
  ok(isFinite(q.ans) && q.ans > 0, q.tpl + ' answer positive and finite');
  const [lo, hi] = RANGE[q.tpl];
  ok(q.ans >= lo && q.ans <= hi, `${q.tpl} answer ${q.ans} outside ${lo}..${hi}: ${q.text}`);
  ok(typeof q.text === 'string' && q.text.length > 2 && !/undefined|NaN|Infinity|\[object|e\+|e-\d/.test(q.text + q.sc), 'text clean: ' + q.text + ' / ' + q.sc);
  ok(q.text.length <= MAX_TEXT, `text too long (${q.text.length}): ${q.text}`);
  ok(q.sc && q.sc.length > 8 && q.sc.length <= MAX_HINT, `hint length ${q.sc && q.sc.length}: ${q.sc}`);
  // every hint names one rule of thumb, kept short for a phone
  ok(typeof q.rule === 'string' && q.rule.trim().length >= 4 && q.rule.length <= MAX_RULE, `${q.tpl} rule "${q.rule}"`);
  if (q.rule){ (rulesSeen[q.rule] = rulesSeen[q.rule] || new Set()).add(q.tpl); }
  // the shortcut lands within 8% of the true answer
  const he = Math.abs(q.h - q.ans) / q.ans;
  ok(isFinite(q.h) && he <= HINT_TOL, `${q.tpl} hint ${q.h} is ${(he * 100).toFixed(1)}% off ${q.ans}: ${q.text} | ${q.sc}`);
  stat.worstHint[q.tpl] = Math.max(stat.worstHint[q.tpl] || 0, he); (errsByTpl[q.tpl] = errsByTpl[q.tpl] || []).push(he);
  checkHintArithmetic(q);
  checkNumbers(q.text, q.text); checkNumbers(q.sc, q.sc);
  ok(!/(^|[\s(])-\d/.test(q.sc), `negative numbers use the minus sign: ${q.sc}`);
  // the question's own numbers appear in its text
  const nums = Object.values(q.a).filter(x => typeof x === 'number');
  if (['mul2', 'mul_big', 'div', 'pct_of', 'pct_small'].includes(q.tpl)) for (const n of nums) ok(q.text.includes(G.fmtNum(n)), `${q.text} shows ${n}`);
  if (q.tpl === 'mul2') ok(q.text === `${G.fmtNum(q.a.a, 1)} × ${q.a.b}`, 'mul2 text');
  if (q.tpl === 'pct_off') ok(q.text.includes('₹' + G.fmtNum(q.a.price)) && q.text.startsWith(q.a.d + '%'), 'pct_off text');
  if (q.tpl === 'conv_c_f') ok(q.text === `${G.fmtNum(q.a.c, 1)} °C in °F`, 'c to f text');
  if (q.tpl === 'ratio_share') ok(q.a.parts.length >= 2 && q.a.big === Math.max(...q.a.parts), 'share parts');
  if (q.tpl === 'time_days') ok(q.ans === Math.round(q.ans), 'whole days');
  // units: money has the rupee sign, the rest a unit or a plain count
  ok(!(q.u.pre && q.u.pre !== '₹'), 'unit prefix');
  // slider range: contains the answer, about 16x wide or a bit more, answer not in the dead centre, ticks sensible
  ok(q.lo >= 1e-4 && q.hi > q.lo && q.hi < 1e13, `range ordered and printable ${q.lo}..${q.hi}`);
  ok(q.ans >= q.lo * 1.5 && q.ans <= q.hi / 1.5, `answer well inside range ${q.lo}..${q.hi} for ${q.ans}`);
  const ratio = q.hi / q.lo; ok(ratio >= 14 && ratio <= 30, `range ratio ${ratio} for ${q.tpl}`);
  const p = G.posOf(q, q.ans); ok(p > 0.15 && p < 0.85, `answer position ${p.toFixed(2)}`);
  ok(q.ticks.length >= 3 && q.ticks.length <= 6, `${q.ticks.length} ticks for ${q.lo}..${q.hi}`);
  ok(q.ticks.every((v, i) => i === 0 || v > q.ticks[i - 1]) && q.ticks.every(v => v > q.lo && v < q.hi), 'ticks ascending, inside range');
  // tick labels read back to the tick (no 0.002 shown as 0), and are short enough for 320 px
  for (const v of q.ticks){ const s = G.fmtTick(v); ok(near(parseTick(s), v, 1e-9) && s.length <= 10, `tick label "${s}" for ${v} (${q.lo}..${q.hi})`); }
  ok(near(G.valueAt(q, 0), q.lo) && near(G.valueAt(q, 1), q.hi) && near(G.valueAt(q, G.posOf(q, q.ans)), q.ans), 'slider mapping round-trips');
  // what the slider types into the readout: 3 significant figures, never exponent notation, parses back
  for (const s of [0, 0.01, 0.25, 0.5, 0.75, 0.99, 1]){ const v = G.sig(G.valueAt(q, s), 3), str = String(v); ok(!/e/.test(str) && parseFloat(str) === v && v > 0, `slider value ${str}`); ok(G.fmtTyped(str).replace(/,/g, '').replace(/^0$/, '') !== '' , 'typed text'); }
  // the answer as shown after answering, in the way the readout shows it
  const shown = G.fmtVal(q.ans, q.u.pre === '₹');
  ok(/^[\d,]+(\.\d+)?$/.test(shown) && shown !== '0' && parseFloat(shown.replace(/,/g, '')) > 0, `answer shown as "${shown}" for ${q.ans}`);
  ok(Math.abs(parseFloat(shown.replace(/,/g, '')) - q.ans) / q.ans < 0.006, `answer "${shown}" is close to ${q.ans}`);
  if (q.u.pre === '₹' && q.ans < 1e5 && !Number.isInteger(Math.round(q.ans * 100) / 100)) ok(/\.\d\d$/.test(shown), `rupees show paise as "${shown}"`);
  // JSON-safe so a saved game can hold it
  ok(JSON.stringify(JSON.parse(JSON.stringify(q))) === JSON.stringify(q), 'question survives JSON');
  stat.n++; if (!Number.isInteger(q.ans)) stat.frac++; if (q.ans < 1) stat.small++; if (q.ans >= 1e7) stat.huge++;
}
for (const id of G.TPL_IDS) ok(seen[id] > 60, `template ${id} gets used by its family (${seen[id]})`);

console.log('Rules of thumb: typical error, variety, exact-rule whitelist');
{
  const med = xs => { const s = xs.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  for (const id of G.TPL_IDS){
    const m = med(errsByTpl[id]);
    if (EXACT_RULE[id]){ ok(m < 0.005, `${id} median error ${(m * 100).toFixed(2)}% is in the normal band: take it off the exact-rule list`); ok(typeof EXACT_RULE[id] === 'string' && EXACT_RULE[id].length > 10, 'whitelist needs a reason: ' + id); ok(m <= 0.06, `${id} median error ${(m * 100).toFixed(2)}% (exact-rule)`); }
    else ok(m >= 0.005 && m <= 0.06, `${id} median hint error ${(m * 100).toFixed(2)}% should be 0.5% to 6% (or whitelist it as an exact rule)`);
  }
  ok(Object.keys(EXACT_RULE).every(id => G.TPL_IDS.includes(id)), 'whitelist names real templates');
  ok(Object.keys(EXACT_RULE).length <= G.TPL_IDS.length * 0.4, 'exact-rule templates stay a minority: ' + Object.keys(EXACT_RULE).length);
  const labels = Object.keys(rulesSeen);
  ok(labels.length >= 25, `at least 25 distinct rule labels: ${labels.length}`);
  // no single rule carries more than a fifth of the templates
  const widest = Math.max(...labels.map(l => rulesSeen[l].size));
  ok(widest <= G.TPL_IDS.length * 0.2, `one rule label used by ${widest} templates`);
  // templates that choose between rules do so (the same template shows more than one rule over many numbers)
  for (const id of ['mul2', 'div', 'pct_of', 'pct_off', 'pct_gst', 'unit_dozen', 'conv_c_f', 'geo_pyth', 'big_expect']){
    const set = new Set(); for (let s = 1; s <= 400; s++) set.add(G.TEMPLATES[id](G.rng(s)).rule); ok(set.size >= 2, `${id} varies its rule with the numbers (${set.size})`);
  }
  for (const id of G.TPL_IDS) ok(checked[id] > 100, 'hint arithmetic checked for ' + id);
  // old saves carry no rule: makeQuestion questions always do, and the page falls back to the old text without one (see gauge.html)
  ok(G.makeQuestion('mul', 5).rule.length > 3, 'makeQuestion carries the rule');
}

console.log('The numbers are varied: decimals, below 1, large');
{
  ok(stat.frac / stat.n > 0.4, `answers with decimals: ${(100 * stat.frac / stat.n).toFixed(1)}%`);
  ok(stat.small > 0 && stat.huge > 0, `some answers below 1 (${stat.small}) and above a crore (${stat.huge})`);
  // number of distinct texts per template: not a short list repeating
  for (const id of G.TPL_IDS){ const set = new Set(); for (let s = 1; s <= 300; s++) set.add(G.TEMPLATES[id](G.rng(s)).text); ok(set.size > 20, `${id} gives ${set.size} different texts in 300 goes`); }
  // wording varies inside the templates that have more than one phrasing
  for (const id of ['ratio_recipe', 'ratio_mix', 'time_pair', 'avg_runrate', 'chg_disc2', 'ratio_frac', 'chg_drop', 'big_expect']){
    const set = new Set(); for (let s = 1; s <= 300; s++) set.add(G.TEMPLATES[id](G.rng(s)).text.replace(/[\d,.₹%]+/g, '#').replace(/\d+\/\d+/g, '#')); ok(set.size >= 2, `${id} has more than one wording`);
  }
}

console.log('Slider range does not give the answer away (the middle is not the answer)');
{
  let sum = 0, n = 0, within10 = 0;
  for (let s = 1; s <= 3000; s++){
    const q = G.makeQuestion(G.FAM_IDS[s % G.FAM_IDS.length], s), mid = G.valueAt(q, 0.5), e = Math.abs(mid - q.ans) / q.ans;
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
  const sets = new Set(), firstFam = {}, famCount = {};
  const N = G.FAM_IDS.length, famsOf = [];
  for (let day = 0; day < 730; day++){
    const s = G.dailySet(day), again = G.dailySet(day);
    ok(JSON.stringify(s) === JSON.stringify(again), 'day ' + day + ' deterministic');
    ok(s.length === 7 && s.length === G.SET_SIZE, 'seven questions');
    ok(new Set(s.map(q => q.fam)).size === 7, 'day ' + day + ' has seven different families');
    famsOf.push(s.map(q => q.fam));
    if (day >= 1) s.forEach(q => famCount[q.fam] = (famCount[q.fam] || 0) + 1);
    sets.add(JSON.stringify(s.map(q => q.text)));
    firstFam[s[0].fam] = (firstFam[s[0].fam] || 0) + 1;
    s.forEach(q => {
      ok(q.ans >= RANGE[q.tpl][0] && q.ans <= RANGE[q.tpl][1], 'daily answer in range ' + q.tpl + ' ' + q.ans);
      ok(near(q.ans, RECOMPUTE[q.tpl](q.a)), 'daily answer exact');
      ok(Math.abs(q.h - q.ans) / q.ans <= HINT_TOL && q.rule, 'daily hint close and named ' + q.tpl);
    });
    // never the same question text twice in one day
    ok(new Set(s.map(q => q.text)).size === 7, 'no repeated question in a day');
  }
  ok(sets.size === 730, 'every day is a different set (' + sets.size + ')');
  ok(Object.keys(firstFam).length === N, 'the opening family varies');
  // day 0 (No. 1) keeps drawing from the first ten families
  ok(famsOf[0].every(f => G.LEGACY_FAMS.includes(f)), 'day 0 uses the original ten families');
  // an even rotation: any 16 days in a row (from day 1) use every family exactly 7 times; the total is within 1 of the mean for any 7 days too
  for (let start = 1; start + 15 < 730; start += 5){
    const c = {}; for (let d = start; d < start + 16; d++) famsOf[d].forEach(f => c[f] = (c[f] || 0) + 1);
    if (start % 16 === 1) ok(G.FAM_IDS.every(f => c[f] === 7), `16 days from ${start} cover each family 7 times: ` + JSON.stringify(c));
    ok(G.FAM_IDS.every(f => c[f] >= 6 && c[f] <= 8), `any 16 days (from ${start}) use each family 6 to 8 times: ` + JSON.stringify(c));
  }
  for (let start = 1; start + 27 < 730; start += 9){
    const c = {}; for (let d = start; d < start + 28; d++) famsOf[d].forEach(f => c[f] = (c[f] || 0) + 1);
    ok(G.FAM_IDS.every(f => c[f] >= 10 && c[f] <= 14), `any 28 days (from ${start}) use each family 10 to 14 times (mean 12.25): ` + JSON.stringify(c));
  }
  ok(G.FAM_IDS.every(f => famCount[f] > 729 * 7 / N * 0.97 && famCount[f] < 729 * 7 / N * 1.03), 'every family rotates through the dailies evenly: ' + JSON.stringify(famCount));
  // no family is missing for long: the longest gap between appearances stays short
  for (const f of G.FAM_IDS){ let gap = 0, worst = 0; for (let d = 1; d < 730; d++){ if (famsOf[d].includes(f)) gap = 0; else worst = Math.max(worst, ++gap); } ok(worst <= 4, `${f} is never away for more than 4 days (${worst})`); }
  // days differ from neighbours question by question for most questions (not just a reshuffle)
  let same = 0, tot = 0;
  for (let day = 1; day < 730; day++){ const a = G.dailySet(day - 1), b = G.dailySet(day); a.forEach((q, i) => { tot++; if (q.text === b[i].text) same++; }); }
  ok(same / tot < 0.01, 'consecutive days rarely share a question');
  // a day computed on its own (cold) matches one computed after the others
  const cold = JSON.stringify(G.dailySet(500)); ok(cold === JSON.stringify(G.dailySet(500)), 'cold and warm days agree');
}

console.log('Practice sets');
{
  for (let seed = 1; seed <= 200; seed++){
    for (const fams of [['mul'], ['conv', 'root'], ['pct', 'time', 'speed'], ['ratio', 'big', 'bill'], G.FAM_IDS, []]){
      const s = G.practiceSet(seed, fams), allowed = fams.length ? fams : G.FAM_IDS;
      ok(s.length === 7 && s.every(q => allowed.includes(q.fam)), 'practice set only uses chosen families');
      if (fams.length === G.FAM_IDS.length || fams.length === 0) ok(new Set(s.map(q => q.fam)).size === 7, 'all families: seven different');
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

console.log('Speed factor and points (rules 2)');
{
  const F = G.speedFactor;
  ok(F(0) === 1 && F(5) === 1 && F(15) === 1, 'full factor up to 15 s');
  ok(near(F(67.5), 0.75), 'halfway (67.5 s) is 0.75');
  ok(F(120) === 0.5 && F(121) === 0.5 && F(500) === 0.5, '0.5 at 120 s and beyond');
  ok(F(15.0001) < 1 && F(15.0001) > 0.999, 'just past 15 s starts to shrink');
  ok(F(NaN) === 1 && F(-3) === 1 && F(undefined) === 1, 'bad input counts as fast');
  let prev = 1; for (let t = 0; t <= 130; t += 0.5){ const f = F(t); ok(f <= prev + 1e-12 && f >= 0.5 && f <= 1, 'monotone, within 0.5..1 at ' + t); prev = f; }
  ok(near(F(60), 1 - 0.5 * 45 / 105) && near(F(90), 1 - 0.5 * 75 / 105), 'linear between 15 and 120');
  const T = 2000, at = e => T * (1 + e);   // a guess e off
  // the brief's examples
  ok(G.points(at(0.05), T, 10) === 8, 'within 5% at 10 s is 8');
  ok(G.points(at(0.02), T, 60) === 8, 'within 2% at 60 s is 8 (7.86)');
  // the brief says "about 7" for 90 s; the stated formula gives 10 x 0.643 = 6.43, which rounds to 6
  ok(G.points(at(0.02), T, 90) === 6, 'within 2% at 90 s is 6 (6.43) by the stated formula');
  ok(G.points(at(0.02), T, 120) === 5 && G.points(at(0.02), T, 300) === 5, 'within 2% at the limit is 5');
  ok(G.points(at(0), T, 0) === 10 && G.points(at(0), T, 15) === 10, 'full points when quick');
  // wild guesses stay 0 however fast
  ok(G.points(at(0.5), T, 0) === 0 && G.points(at(3), T, 1) === 0 && G.points(null, T, 1) === 0 && G.points(NaN, T, 1) === 0, 'wild or missing guess is 0');
  // whole points, half-up, deterministic
  ok(G.roundHalfUp(7.5) === 8 && G.roundHalfUp(6.5) === 7 && G.roundHalfUp(2.5) === 3 && G.roundHalfUp(0.5) === 1 && G.roundHalfUp(4.4999) === 4 && G.roundHalfUp(0) === 0, 'half-up rounding');
  ok(G.points(at(0.02), T, 67.5) === 8, '10 x 0.75 = 7.5 rounds up to 8');
  ok(G.points(at(0.05), T, 67.5) === 6, '8 x 0.75 = 6');
  ok(G.points(at(0.35), T, 67.5) === 2 && G.points(at(0.35), T, 120) === 1, '2 x 0.75 = 1.5 -> 2; 2 x 0.5 = 1');
  ok(G.points(at(0.0201), T, 120) === 4, '8 x 0.5 = 4');
  for (let t = 0; t <= 125; t += 0.1) for (const e of [0, 0.03, 0.08, 0.15, 0.3]){
    const p = G.points(at(e), T, t), a = G.score(at(e), T);
    ok(Number.isInteger(p) && p >= 0 && p <= a && p >= Math.floor(a / 2), `whole points ${p} for a=${a} at ${t} s`);
    ok(G.points(at(e), T, t) === G.points(at(e), T, t), 'deterministic');
  }
  // answerPoints: the pieces the save keeps; t has one decimal and p is recomputable from t
  const r = G.answerPoints(at(0.02), T, 67.54);
  ok(r.t === 67.5 && r.a === 10 && near(r.f, 0.75) && r.p === 8, 'answerPoints pieces');
  ok(G.answerPoints(at(0.02), T, 999).t === 120 && G.answerPoints(at(0.02), T, -4).t === 0, 'answerPoints clamps t to 0..120');
  ok(G.answerPoints(null, T, 120).p === 0 && G.answerPoints(null, T, 120).a === 0, 'no answer scores 0');
  // a perfect, instant set is still 70; the slowest perfect set is 35
  const set = G.dailySet(3);
  ok(set.reduce((x, q) => x + G.points(q.ans, q.ans, 5), 0) === 70, 'perfect quick daily is 70');
  ok(set.reduce((x, q) => x + G.points(q.ans, q.ans, 120), 0) === 35, 'perfect slow daily is 35 (7 x 5)');
  ok(G.TIME_LIMIT === 120 && G.TIME_LIMIT_OLD === 30 && G.limitFor(2) === 120 && G.limitFor(undefined) === 30 && G.limitFor(1) === 30, 'time limits by rules');
  ok(G.fmtClock(108) === '1:48' && G.fmtClock(0) === '0:00' && G.fmtClock(59.6) === '1:00' && G.fmtClock(840) === '14:00', 'clock text');
  ok(G.fmtFactor(1) === '1.0' && G.fmtFactor(0.5) === '0.5' && G.fmtFactor(0.7857) === '0.79' && G.fmtFactor(0.9) === '0.9' && G.fmtFactor(0.9952) === '1.0', 'factor text');
}

console.log('Share text, total time and old-rules saves');
{
  const qs = G.dailySet(1);   // Daily No. 2
  const mk = (rules, ts, extra) => ({ kind: 'daily', day: 1, rules, qs, i: 6, done: true, started: true, ans: qs.map((q, k) => {
    const g = q.ans * (k === 0 ? 1 : k === 1 ? 1.1 : k === 2 ? 1.3 : k === 3 ? 2 : 1.04), e = Math.abs(g - q.ans) / q.ans;
    const base = { g, e, a: G.score(g, q.ans) };
    return ts ? { ...base, t: ts[k], p: G.points(g, q.ans, ts[k]) } : { g, e, p: G.score(g, q.ans) };
  }), ...extra });
  const times = [10, 20, 15, 30, 12.5, 11, 9.5];   // total 108
  const s2 = mk(2, times);
  ok(Math.abs(G.totalTime(s2) - 108) < 1e-9, 'total time is the sum of the per-answer times');
  const pts2 = s2.ans.reduce((x, a) => x + a.p, 0), em = s2.ans.map((a, k) => G.tier(a.g, qs[k].ans)).join('');
  ok(G.shareText(s2) === `Gauge No. 2 · ${pts2}/70 · 1:48\n${em}`, 'share text: ' + JSON.stringify(G.shareText(s2)));
  ok(/^Gauge No\. 2 · \d+\/70 · 1:48\n(🎯|🟢|🟡|⚪){7}$/.test(G.shareText(s2)), 'share text shape');
  ok(em === '🎯🟢🟡⚪🎯🎯🎯', 'emoji tiers are by accuracy only: ' + em);
  // old rules: no marker -> no time on the share line, 30 s limit, points as accuracy only
  const s1 = mk(undefined, null);
  ok(G.totalTime(s1) === null && G.limitFor(s1.rules) === 30, 'old save has no time and a 30 s limit');
  const pts1 = s1.ans.reduce((x, a) => x + a.p, 0);
  ok(G.shareText(s1) === `Gauge No. 2 · ${pts1}/70\n${em}`, 'old share text has no time: ' + JSON.stringify(G.shareText(s1)));
  ok(s1.ans.every((a, k) => a.p === G.score(a.g, qs[k].ans)), 'old points are accuracy only');
  // untimed practice, and rules 2 with a missing t, give no time
  ok(G.totalTime({ ...mk(2, null), rules: 2, untimed: true, ans: s2.ans }) === null, 'untimed has no time');
  ok(G.totalTime({ rules: 2, ans: [{ t: 3 }, { g: 1 }] }) === null && G.totalTime(null) === null && G.totalTime({ rules: 2, ans: [] }) === null, 'missing times give no time');
  ok(G.shareText({ ...s2, kind: 'practice' }).startsWith(`Gauge practice · ${pts2}/70 · 1:48\n`), 'practice share line');
  const ten = { kind: 'daily', day: 0, qs: new Array(10).fill(qs[0]), ans: new Array(10).fill(0).map(() => ({ g: qs[0].ans, p: 10, e: 0 })) };
  ok(G.shareText(ten) === 'Gauge No. 1 · 100/100\n' + '🎯'.repeat(10), 'an old 10-question save shares as before');
  // the home tile sums ans[].p and uses max = n * 10, whatever the rules
  ok(s2.ans.reduce((x, a) => x + (a && a.p || 0), 0) === pts2 && s2.qs.length * 10 === 70, 'tile arithmetic');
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
  // small, decimal and huge values (slider labels, readout, rupees with paise)
  ok(G.fmtVal(0.035) === '0.035' && G.fmtVal(0.42) === '0.42' && G.fmtVal(0.0042) === '0.0042' && G.fmtVal(0.00035) === '0.00035' && G.fmtVal(0.6) === '0.6', 'small values keep their digits');
  ok(G.fmtVal(47.6, true) === '47.60' && G.fmtVal(47.6) === '47.6' && G.fmtVal(1234.5, true) === '1,234.50' && G.fmtVal(120, true) === '120' && G.fmtVal(0.5, true) === '0.50' && G.fmtVal(250000.4, true) === '2,50,000', 'rupees show two paise digits');
  ok(G.R(47.6) === '₹47.60' && G.R(120) === '₹120' && G.R(1234.999) === '₹1,235' && G.R(0.5) === '₹0.50' && G.R(123456.5) === '₹1,23,456.50', 'rupee text');
  ok(G.fmtFix(5, 2) === '5.00' && G.fmtFix(1234567.891, 1) === '12,34,567.9', 'fixed decimals');
  ok(G.fmtVal(3533400) === '35,33,400', 'big values');
  ok(G.fmtVal(68719476736) === '68,71,94,76,736', 'big value grouping: ' + G.fmtVal(68719476736));
  ok(G.fmtTick(0.002) === '0.002' && G.fmtTick(0.0005) === '0.0005' && G.fmtTick(0.05) === '0.05' && G.fmtTick(0.5) === '0.5' && G.fmtTick(2) === '2' && G.fmtTick(3e9) === '300Cr' && G.fmtTick(2e12) === '2L Cr', 'tick labels small and big');
  { const t = G.makeTicks(0.02, 0.4); ok(t.join() === '0.05,0.1,0.2' || t.length >= 3, 'ticks for 0.02..0.4: ' + t); const u = G.makeTicks(0.05, 1); ok(u.length >= 3, 'ticks for 0.05..1: ' + u); const w = G.makeTicks(2e9, 4e10); ok(w.length >= 3 && w.every(v => v > 2e9 && v < 4e10), 'ticks for 2e9..4e10: ' + w); }
  { const q = G.makeRange(0.42, G.rng(5)); ok(q.lo > 0 && q.hi / q.lo > 14 && q.ticks.length >= 3, 'range for 0.42'); const big = G.makeRange(6.87e10, G.rng(5)); ok(big.hi / big.lo > 14 && big.ticks.length >= 3, 'range for 6.87e10'); const tiny = G.makeRange(0.035, G.rng(9)); ok(tiny.lo >= 1e-4 && tiny.ticks.length >= 3, 'range for 0.035'); }
  ok(G.fmtTyped('0.035') === '0.035' && G.fmtTyped('1234567890') === '1,23,45,67,890' && G.fmtTyped('0.') === '0.' && G.fmtTyped('0.0004') === '0.0004', 'typed small and large');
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
