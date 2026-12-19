// Gauge: quick "about how much?" estimates from everyday life. Pure logic (no DOM), usable in Node and the browser.
//
//  - Questions are built from templates with a seeded random generator; every question carries its template id and
//    its raw numbers (q.a), and its answer q.ans is the exact value computed from them.
//  - The daily set (7 questions, from 7 different families picked by the day, shuffled) depends only on the day number, so it is the same for everyone.
//  - Accuracy points come from the relative error: <=2% 10 points, <=5% 8, <=10% 6, <=20% 4, <=35% 2, else 0.
//  - Rules 2 (current): each question allows up to 2 minutes, and points = accuracy points x speedFactor(seconds), rounded half-up to a whole
//    number. speedFactor is 1.0 up to 15 s, then falls in a straight line to 0.5 at 120 s. A wild guess scores 0 however fast it is.
//    Rules 1 (saves made before this): a 30 s timer and accuracy points only. A save with no `rules` marker is rules 1.
//  - Numbers are shown with Indian digit grouping (en-IN): 1,23,456 and 12,34,56,789. Money uses the rupee sign.
//  - Metric by default; conversions to and from imperial are a question type.
(function(root){
'use strict';

// ---------- random numbers ----------
function mulberry32(a){
  return function(){
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(...nums){
  let h = 0x811C9DC5;
  for (const n of nums){
    h ^= (n | 0) + 0x9E3779B9; h = Math.imul(h, 0x01000193);
    h ^= h >>> 13; h = Math.imul(h, 0x85EBCA6B); h ^= h >>> 16;
  }
  return h >>> 0;
}
function rng(seed){
  const f = mulberry32(seed);
  const R = {
    f,
    int: (a, b) => a + Math.floor(f() * (b - a + 1)),
    pick: arr => arr[Math.floor(f() * arr.length)],
    shuffle(arr){ const a = arr.slice(); for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(f() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
    // an integer in [a, b] that is not a multiple of m (so the numbers are not too round)
    intNot(a, b, m){ for (let k = 0; k < 50; k++){ const v = R.int(a, b); if (v % m) return v; } return a + 1; },
    // a number in [a, b] with dp decimals, e.g. dec(1.2, 9.8, 1) -> 4.7 (not a whole number unless it has to be)
    dec(a, b, dp){ const k = 10 ** dp; for (let t = 0; t < 20; t++){ const v = R.int(Math.round(a * k), Math.round(b * k)); if (v % k) return v / k; } return R.int(Math.round(a * k), Math.round(b * k)) / k; },
  };
  return R;
}

// ---------- formatting ----------
// Indian grouping: the last three digits, then pairs. 1234567 -> 12,34,567
function groupInt(s){
  if (s.length <= 3) return s;
  return s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + s.slice(-3);
}
// fmtNum(n) up to 2 decimals (trailing zeros dropped); fmtNum(n, dp) up to dp decimals
function fmtNum(n, dp){
  if (!isFinite(n)) return String(n);
  dp = dp == null ? 2 : dp;
  let s = Math.abs(n).toFixed(dp);
  if (dp > 0) s = s.replace(/\.?0+$/, '');
  const [i, d] = s.split('.');
  const neg = n < 0 && /[1-9]/.test(s);
  return (neg ? '-' : '') + groupInt(i) + (d ? '.' + d : '');
}
// keeps trailing zeros: fmtFix(47.6, 2) = "47.60"
function fmtFix(n, dp){
  const s = Math.abs(n).toFixed(dp), [i, d] = s.split('.');
  return (n < 0 && /[1-9]/.test(s) ? '-' : '') + groupInt(i) + (d ? '.' + d : '');
}
// decimal places that show about 3 significant figures of a number below 1: 0.42 -> 3, 0.035 -> 4, 0.0042 -> 5
const smallDp = a => Math.min(8, Math.max(2, 2 - Math.floor(Math.log10(a))));
// How a true or guessed value is shown: whole rupees above a lakh, 2 decimals up to there, more as a small value needs.
// money: paise always as two digits when there are any (₹47.60)
function fmtVal(v, money){
  const a = Math.abs(v);
  if (money && a >= 0.005 && a < 1e5){ const x = Math.round(a * 100) / 100; return Number.isInteger(x) ? fmtNum(v, 0) : fmtFix(v, 2); }
  return fmtNum(v, a >= 1e5 ? 0 : a >= 1 ? 2 : a > 0 ? smallDp(a) : 2);
}
// rupees, with paise kept as two digits: 47.6 -> ₹47.60, 120 -> ₹120
const R = n => { const x = Math.round(n * 100) / 100; return '₹' + (Number.isInteger(x) ? fmtNum(x, 0) : fmtFix(x, 2)); };
// short labels for the slider ticks: 25,000 / 1L / 2.5L / 1Cr / 50,000Cr / 1L Cr
function fmtTick(v){
  if (v >= 1e12) return fmtNum(v / 1e12, 2) + 'L Cr';
  if (v >= 1e7) return fmtNum(v / 1e7, 2) + 'Cr';
  if (v >= 1e5) return fmtNum(v / 1e5, 2) + 'L';
  return fmtNum(v, v >= 1 ? 2 : smallDp(v));
}
// a typed digit string with grouping on the whole part: "1234.5" -> "1,234.5"
function fmtTyped(s){
  if (s == null || s === '') return '';
  const [i, d] = String(s).split('.');
  return groupInt(i) + (d != null ? '.' + d : '');
}
// relative error as text: 0.0312 -> "3.1%"
function fmtPct(e){
  const p = e * 100;
  return (p >= 10 ? p.toFixed(0) : p >= 1 ? p.toFixed(1) : p.toFixed(2)) + '%';
}

// ---------- rounding helpers for the mental shortcuts ----------
function sig(x, n){ return x === 0 ? 0 : Number(Number(x).toPrecision(n)); }
// the "easy" number to use in your head: 38 -> 40, 52 -> 50, 14 -> 15, 185 -> 200, 23 -> 25
function easyRound(x){
  if (x < 10) return Math.round(x);
  const e = Math.floor(Math.log10(x)), r1 = Math.round(x / 10 ** e) * 10 ** e;
  if (Math.abs(r1 - x) / x <= 0.12) return r1;
  const step = 5 * 10 ** (e - 1);
  return Math.round(x / step) * step;
}
const nearest = (x, step) => Math.round(x / step) * step;
const half = x => Math.round(x * 2) / 2;
const hm = mins => mins >= 60 ? `${Math.floor(mins / 60)} h${mins % 60 ? ' ' + (mins % 60) + ' min' : ''}` : `${mins} min`;
const f1 = x => fmtNum(x, 1), f2 = x => fmtNum(x, 2), f3 = x => fmtNum(x, 3);
// a quarter of a rupee and similar: paise added to a whole number, kept exact to 2 places
const paise = (n, r) => Math.round((n + r.pick([0, 0, 0.5, 0.25, 0.75, 0.4, 0.6, 0.2, 0.8, 0.9])) * 100) / 100;
// the numbers the shortcut text uses, as plain text with a sign: " + 3" / " − 3"
const pm = (d, x) => (d >= 0 ? ' + ' : ' − ') + x;

const PCT_HINT = {
  2.5: 'a quarter of 10%', 4: '4 × 1%', 5: 'half of 10%', 6: '6 × 1%', 7.5: 'three-quarters of 10%', 8: '8 × 1%', 9: '10% minus 1%', 10: '10%', 11: '10% plus 1%',
  12: '10% plus 2%', 12.5: '10% plus a quarter of it', 14: '10% plus 4 × 1%', 15: '10% plus half of it', 16: '10% plus 6 × 1%', 18: '20% minus 2%', 20: 'double 10%',
  22: '20% plus 2%', 25: 'a quarter', 28: '30% minus 2%', 30: '3 × 10%', 35: '3 × 10% plus half of 10%', 40: '4 × 10%', 45: 'half, minus 5%',
};
// "7.5% of 1,840 ≈ 7.5% of 1,800 = 135 (10% is 180; 7.5% is three-quarters of 10%)"
function pctShort(p, N, fmt, label){
  const n2 = sig(N, 2), part = n2 * p / 100;
  return `${label || p + '%'} of ${fmt(N)} ≈ ${p}% of ${fmt(n2)} = ${fmt(sig(part, 3))} (10% is ${fmt(n2 / 10)}; ${p}% is ${PCT_HINT[p]})`;
}

// ---------- the templates ----------
// Each template: (r) => { text, ans, a (the raw numbers), u: {pre, suf} unit shown with the answer, sc: the mental shortcut,
//                         h: the number the shortcut arrives at (within about 5% of ans; the tests check) }
const UNIT_RS = { pre: '₹', suf: '' };
const T = {};

// --- multiplication ---
T.mul2 = r => {
  const dec = r.f() < 0.3, a = dec ? r.dec(1.2, 9.8, 1) : r.intNot(13, 97, 10), b = r.intNot(13, 97, 10), c = nearest(b, 10), d = b - c, ad = Math.abs(d);
  return { text: `${fmtNum(a, 1)} × ${b}`, ans: a * b, a: { a, b }, u: {}, h: a * b,
    sc: `${fmtNum(a, 1)} × ${b} = ${fmtNum(a, 1)} × ${c}${pm(d, fmtNum(a, 1) + ' × ' + ad)} = ${fmtNum(a * c, 2)}${pm(d, fmtNum(a * ad, 2))} = ${fmtNum(a * b, 2)}` };
};
T.mul_money = r => {
  const item = r.pick([['notebooks', 35, 185, 5], ['chairs', 650, 2400, 50], ['t-shirts', 299, 899, 10], ['LED bulbs', 80, 180, 5], ['books', 150, 650, 10], ['cricket balls', 120, 480, 10], ['steel bottles', 190, 640, 10], ['pens', 6, 28, 1]]);
  let price = nearest(r.int(item[1], item[2]), item[3]);
  if (r.f() < 0.45) price = Math.round((r.int(item[1], item[2]) + r.pick([0.5, 0.25, 0.75, 0.4, 0.6, 0.9])) * 100) / 100;
  const qty = r.int(6, 48), pr = price < 30 ? 0.5 : price < 100 ? 1 : price < 400 ? 5 : 10, ep = nearest(price, pr);
  return { text: `${qty} ${item[0]} at ${R(price)} each. Total cost?`, ans: qty * price, a: { qty, price }, u: UNIT_RS, h: qty * ep,
    sc: `${qty} × ${R(price)} ≈ ${qty} × ${R(ep)} = ${R(qty * ep)}` };
};
T.mul_big = r => {
  const a = r.intNot(120, 980, 10), b = r.intNot(12, 48, 10), c = nearest(b, 10), d = b - c, ad = Math.abs(d);
  return { text: `${a} × ${b}`, ans: a * b, a: { a, b }, u: {}, h: a * b, sc: `${a} × ${b} = ${a} × ${c}${pm(d, a + ' × ' + ad)} = ${fmtNum(a * c)}${pm(d, fmtNum(a * ad))} = ${fmtNum(a * b)}` };
};
T.mul_dec = r => {
  const it = r.pick([['paneer', 320, 640], ['almonds', 650, 1100], ['tomatoes', 22, 95], ['cashews', 720, 1050], ['apples', 90, 240], ['chicken', 160, 340], ['onions', 20, 60], ['toor dal', 90, 190]]);
  const p = Math.round((r.int(it[1], it[2]) + r.pick([0, 0.5, 0.2, 0.8, 0.4, 0.6, 0.75, 0.25])) * 100) / 100;
  let kg = r.f() < 0.6 ? r.dec(0.3, 6.4, 1) : r.int(2, 24) * 0.25; if (kg === 1) kg = 1.25;
  const p2 = sig(p, p >= 1000 ? 3 : 2);
  return { text: `${fmtNum(kg, 2)} kg of ${it[0]} at ${R(p)} a kg. What does it cost?`, ans: kg * p, a: { kg, p }, u: UNIT_RS, h: kg * p2,
    sc: `${fmtNum(kg, 2)} × ${R(p)} ≈ ${fmtNum(kg, 2)} × ${R(p2)} = ${R(sig(kg * p2, 3))}` };
};
T.mul_small = r => {
  const x = r.int(11, 98) / 1000, N = r.intNot(1200, 98000, 100), N2 = sig(N, 2);
  return { text: `${fmtNum(x, 3)} × ${fmtNum(N)}`, ans: x * N, a: { x, N }, u: {}, h: x * N2,
    sc: `${fmtNum(x, 3)} is ${x * 1000} thousandths: ${x * 1000} × ${fmtNum(N2)} ÷ 1,000 ≈ ${fmtNum(sig(x * N2, 3), 2)}` };
};

// --- division ---
function divShort(N, d, fmt){
  const q = sig(N / d, 2);   // keep the divisor; round the quotient to 2 significant figures so the hint stays close
  return `${fmt(N)} ÷ ${fmtNum(d, 1)} ≈ ${fmt(sig(q * d, 7))} ÷ ${fmtNum(d, 1)} = ${fmtNum(q)}`;
}
const divH = (N, d) => sig(N / d, 2);
T.div = r => {
  const d = r.intNot(21, 97, 10), q = r.int(15, 240), N = d * q + r.int(1, d - 1);
  return { text: `${fmtNum(N)} ÷ ${d}`, ans: N / d, a: { N, d }, u: {}, h: divH(N, d), sc: divShort(N, d, fmtNum) };
};
T.div_split = r => {
  const p = r.int(6, 45), per = r.int(60, 2500), N = Math.round((Math.round(per * p / 10) * 10 + 10 * r.int(0, 3) + (r.f() < 0.4 ? r.pick([0.5, 0.25, 0.75, 0.4, 0.6]) : 0)) * 100) / 100;
  return { text: `A bill of ${R(N)} is split equally among ${p} people. How much each?`, ans: N / p, a: { N, p }, u: UNIT_RS, h: divH(N, p), sc: divShort(N, p, R) };
};
T.div_fuel = r => {
  const kml = r.int(10, 24), km = r.int(150, 950), L = Math.max(8, Math.round(km / kml * 10) / 10);
  return { text: `A car covers ${km} km on ${fmtNum(L, 1)} litres of petrol. Kilometres per litre?`, ans: km / L, a: { km, L }, u: { suf: ' km/L' }, h: divH(km, L), sc: divShort(km, L, fmtNum) };
};
T.div_small = r => {
  const sack = r.dec(8, 60, 1), pack = r.pick([0.15, 0.25, 0.35, 0.45, 0.6, 0.75]), per = sig(1 / pack, 2), s2 = sack;
  return { text: `How many ${pack} kg packs can be filled from a ${fmtNum(sack, 1)} kg sack?`, ans: sack / pack, a: { sack, pack }, u: { suf: ' packs' }, h: per * s2,
    sc: `1 kg makes about ${fmtNum(per)} packs of ${pack} kg; ${fmtNum(per)} × ${fmtNum(s2)} ≈ ${fmtNum(sig(per * s2, 3))}` };
};

// --- percentages ---
T.pct_of = r => {
  const p = r.pick([2.5, 4, 5, 6, 7.5, 8, 9, 11, 12, 12.5, 14, 15, 16, 18, 22, 25, 30, 35, 45]), m = r.f();
  const N = m < 0.6 ? r.intNot(250, 9500, 10) : m < 0.85 ? r.intNot(11000, 98000, 100) : r.intNot(110000, 4800000, 1000);
  return { text: `${p}% of ${fmtNum(N)}`, ans: N * p / 100, a: { p, N }, u: {}, h: sig(N, 2) * p / 100, sc: pctShort(p, N, fmtNum) };
};
T.pct_small = r => {
  const p = r.pick([0.2, 0.4, 0.6, 0.8, 1.5, 3.5]), N = r.intNot(2000, 9500000, 100), N2 = sig(N, 2), part = N2 * p / 100;
  return { text: `${p}% of ${fmtNum(N)}`, ans: N * p / 100, a: { p, N }, u: {}, h: part,
    sc: `${p}% of ${fmtNum(N)} ≈ ${p}% of ${fmtNum(N2)}: 1% is ${fmtNum(N2 / 100, 2)}, so ${p}% ≈ ${fmtNum(sig(part, 3), 2)}` };
};
T.pct_tip = r => {
  const p = r.pick([5, 10, 12.5, 15, 15, 20]), bill = Math.round((r.intNot(310, 4790, 10) + (r.f() < 0.4 ? r.pick([0.5, 0.25, 0.75]) : 0)) * 100) / 100;
  return { text: `A ${p}% tip on a bill of ${R(bill)}. How much is the tip?`, ans: bill * p / 100, a: { p, bill }, u: UNIT_RS, h: sig(bill, 2) * p / 100, sc: pctShort(p, bill, R, `${p}% tip`) };
};
T.pct_off = r => {
  const d = r.pick([10, 12, 15, 20, 25, 30, 35, 40, 45]), price = r.int(4, 400) * 100 - r.pick([1, 1, 51, 11, 6]);
  const p2 = nearest(price, price >= 1000 ? 100 : 10), off = p2 * d / 100;
  return { text: `${d}% off ${R(price)}. What do you pay?`, ans: price * (100 - d) / 100, a: { d, price }, u: UNIT_RS, h: p2 - off,
    sc: `${R(price)} ≈ ${R(p2)}; ${d}% of that is ${R(off)} (${PCT_HINT[d]}); ${R(p2)} − ${R(off)} = ${R(p2 - off)}` };
};
T.pct_gst = r => {
  const g = r.pick([5, 12, 18, 18, 28]), base = Math.round((r.int(10, 400) * 50 + (r.f() < 0.4 ? r.int(1, 49) : 0)) * 100) / 100, b2 = sig(base, 2), tax = sig(b2 * g / 100, 3);
  return { text: `${R(base)} plus ${g}% GST. What is the total bill?`, ans: base * (100 + g) / 100, a: { g, base }, u: UNIT_RS, h: b2 + tax,
    sc: `${g}% GST on about ${R(b2)} is ${R(tax)} (${PCT_HINT[g]}); ${R(b2)} + ${R(tax)} = ${R(b2 + tax)}` };
};

// --- unit price ---
const UNIT_ITEMS = [
  ['rice', 'kg', 45, 110], ['toor dal', 'kg', 95, 170], ['sugar', 'kg', 42, 56], ['atta', 'kg', 36, 62], ['paneer', 'kg', 320, 460],
  ['almonds', 'kg', 700, 1100], ['tea', 'kg', 380, 900], ['ghee', 'litre', 560, 900], ['milk', 'litre', 54, 80], ['cooking oil', 'litre', 120, 200],
];
T.unit_price = r => {
  const it = r.pick(UNIT_ITEMS), per = r.int(it[2], it[3]);
  let qty, price;
  do { qty = r.pick([125, 150, 175, 200, 250, 300, 350, 400, 450, 600, 650, 750, 850]); price = r.f() < 0.4 ? Math.round(per * qty / 10) / 100 : Math.round(per * qty / 1000); } while (price < 20);
  const small = it[1] === 'kg' ? 'g' : 'ml', k = Number(fmtNum(1000 / qty, 2));
  return { text: `${R(price)} for ${qty} ${small} of ${it[0]}. Price per ${it[1]}?`, ans: price * 1000 / qty, a: { price, qty, per: it[1] }, u: { pre: '₹', suf: ' / ' + it[1] }, h: price * k,
    sc: `${qty} ${small} is ${fmtNum(qty / 1000)} ${it[1]}, so scale up by ${fmtNum(k)}: ${R(price)} × ${fmtNum(k)} ≈ ${R(sig(price * k, 3))}` };
};
T.unit_dozen = r => {
  const it = r.pick([['eggs', 5.5, 9], ['bananas', 3.5, 8], ['oranges', 6, 14], ['lemons', 3, 9], ['mangoes', 9, 25]]);
  const c = r.pick([5, 6, 7, 8, 9, 10, 14, 15, 18, 20, 25, 30]), price = Math.max(10, Math.round(c * (it[1] + r.f() * (it[2] - it[1]))));
  const each = sig(price / c, 3);
  return { text: `${R(price)} for ${c} ${it[0]}. Price per dozen?`, ans: price * 12 / c, a: { price, c }, u: { pre: '₹', suf: ' / dozen' }, h: each * 12,
    sc: `${R(price)} ÷ ${c} ≈ ${R(each)} each; × 12 ≈ ${R(sig(each * 12, 3))} (10 × ${R(each)} + 2 × ${R(each)})` };
};
T.unit_pack = r => {
  const it = r.pick([['biscuits', 12, 60, 'g'], ['chips', 10, 50, 'g'], ['shampoo', 90, 320, 'ml'], ['juice', 20, 120, 'ml'], ['peanut butter', 130, 360, 'g'], ['coffee', 120, 480, 'g']]);
  const w = r.pick([38, 52, 65, 95, 120, 165, 225, 340, 425, 475]), price = Math.round((r.int(it[1], it[2]) + r.pick([0, 0, 0.5])) * 100) / 100, k = sig(100 / w, 2);
  return { text: `${R(price)} for ${w} ${it[3]} of ${it[0]}. Price per 100 ${it[3]}?`, ans: price * 100 / w, a: { price, w }, u: { pre: '₹', suf: ' / 100 ' + it[3] }, h: price * k,
    sc: `100 ${it[3]} is about ${fmtNum(k)} of the pack: ${R(price)} × ${fmtNum(k)} ≈ ${R(sig(price * k, 3))}` };
};

// --- time ---
T.time_weeks = r => {
  const d = r.intNot(90, 950, 7), k = Math.floor(d / 7), rem = d - 7 * k;
  return { text: `How many weeks in ${d} days?`, ans: d / 7, a: { d }, u: { suf: ' weeks' }, h: k + rem / 7,
    sc: `${d} = 7 × ${k} + ${rem}, so ${k} weeks and ${rem} day${rem === 1 ? '' : 's'} ≈ ${f1(k + rem / 7)} weeks` };
};
T.time_minutes = r => {
  const q = r.int(5, 47), h = q / 4, w = Math.floor(h);
  return { text: `How many minutes in ${fmtNum(h)} hours?`, ans: q * 15, a: { q }, u: { suf: ' min' }, h: q * 15, sc: `${fmtNum(h)} hours = ${w} × 60 + ${fmtNum((h - w) * 60)} = ${w * 60} + ${fmtNum((h - w) * 60)} = ${q * 15}` };
};
T.time_secs = r => {
  const s = r.int(150000, 2600000), est = s / 90000 * 1.04;
  return { text: `How many days in ${fmtNum(s)} seconds?`, ans: s / 86400, a: { s }, u: { suf: ' days' }, h: est,
    sc: `A day is 86,400 s, about 90,000 less 4%: ${fmtNum(s)} ÷ 90,000 ≈ ${f2(s / 90000)}, plus 4% ≈ ${f1(est)}` };
};
T.time_hours = r => {
  const small = r.f() < 0.25, m = small ? r.int(12, 55) : r.intNot(130, 6500, 60), k = Math.floor(m / 60), rem = m - 60 * k;
  return { text: `How many hours in ${fmtNum(m)} minutes?`, ans: m / 60, a: { m }, u: { suf: ' h' }, h: sig(m / 60, 3),
    sc: k === 0 ? `${m} ÷ 60 ≈ ${f2(sig(m / 60, 3))} h (10 minutes is a sixth of an hour)` : `${fmtNum(m)} min = ${k} × 60 + ${rem}: ${k} h and ${rem} min ≈ ${f2(sig(m / 60, 3))} h` };
};
T.time_days = r => {
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let m1, d1, m2, d2, n;
  do { m1 = r.int(0, 8); d1 = r.int(2, 27); m2 = r.int(m1 + 2, 11); d2 = r.int(2, 27); n = Math.round((Date.UTC(2027, m2, d2) - Date.UTC(2027, m1, d1)) / 864e5); } while (n < 60);
  const est = (m2 - m1) * 30.4 + (d2 - d1);
  return { text: `How many days from ${d1} ${MON[m1]} to ${d2} ${MON[m2]} (same year)?`, ans: n, a: { m1, d1, m2, d2 }, u: { suf: ' days' }, h: Math.round(est),
    sc: `${m2 - m1} months ≈ ${m2 - m1} × 30.4 = ${f1((m2 - m1) * 30.4)}${pm(d2 - d1, Math.abs(d2 - d1))} days ≈ ${fmtNum(Math.round(est))}` };
};
T.time_age = r => {
  const y = r.int(8, 78), mo = r.int(1, 11), h = y * 365 + Math.floor(y / 4) + mo * 30;
  return { text: `About how many days old is someone aged ${y} years ${mo} months?`, ans: y * 365.25 + mo * 365.25 / 12, a: { y, mo }, u: { suf: ' days' }, h,
    sc: `${y} × 365 = ${fmtNum(y * 365)}, plus a day per leap year (${Math.floor(y / 4)}), plus ${mo} × 30 = ${mo * 30} → ${fmtNum(h)}` };
};
T.time_wage = r => {
  const hh = r.int(4, 9), mm = r.pick([0, 10, 15, 20, 30, 40, 45, 50]), d = r.int(12, 27), rate = r.pick([62, 75, 84, 95, 110, 125, 140, 185]) + r.pick([0, 0.5]);
  const hrs = Math.round((hh + mm / 60) * 4) / 4, h = hrs * d * rate;
  return { text: `${hh} h ${mm} min a day for ${d} days at ${R(rate)} an hour. Total pay?`, ans: (hh + mm / 60) * d * rate, a: { hh, mm, d, rate }, u: UNIT_RS, h,
    sc: `${hh} h ${mm} min ≈ ${fmtNum(hrs)} h; ${fmtNum(hrs)} × ${d} = ${fmtNum(hrs * d)} h; × ${R(rate)} ≈ ${R(sig(h, 3))}` };
};
T.time_tap = r => {
  const f = r.dec(4.5, 18, 1), V = r.pick([200, 350, 500, 750, 1000, 1240, 1500, 2000]), est = V / f;
  return { text: `A tap runs at ${fmtNum(f, 1)} litres a minute. Minutes to fill a ${fmtNum(V)} L tank?`, ans: V / f, a: { f, V }, u: { suf: ' min' }, h: sig(est, 3),
    sc: `${fmtNum(V)} ÷ ${fmtNum(f, 1)} ≈ ${fmtNum(sig(est, 3), 1)} min (about ${fmtNum(sig(est / 60, 2))} h)` };
};
T.time_pair = r => {
  const a = r.pick([3, 4, 5, 6, 8, 10, 12, 15]);
  let b; do { b = r.pick([2, 3, 4, 5, 6, 8, 10, 12, 20]); } while (b === a);
  const L = a * b / (a + b);
  return { text: r.pick([`Tap A fills a tank in ${a} h, tap B in ${b} h. Open together: hours to fill?`, `Ravi paints a wall in ${a} h, Mina in ${b} h. Together, how many hours?`]),
    ans: 1 / (1 / a + 1 / b), a: { a, b }, u: { suf: ' h' }, h: L,
    sc: `In ${a * b} h they do ${b} + ${a} = ${a + b} jobs, so one job takes ${a * b} ÷ ${a + b} ≈ ${f2(sig(L, 3))} h` };
};
T.time_crew = r => {
  const n = r.int(4, 14), days = r.int(6, 30); let m; do { m = r.int(3, 20); } while (m === n);
  const tot = n * days;
  return { text: `${n} workers finish a job in ${days} days. How many days will ${m} workers take?`, ans: n * days / m, a: { n, days, m }, u: { suf: ' days' }, h: sig(tot / m, 3),
    sc: `${n} × ${days} = ${tot} worker-days; ÷ ${m} workers ≈ ${f1(sig(tot / m, 3))} days` };
};

// --- speed and distance ---
T.speed_time = r => {
  let d, s;
  do { d = r.int(55, 590); s = r.pick([40, 45, 48, 52, 56, 64, 72, 75, 84, 95, 105]); } while (d / s < 0.5 || d / s > 8);
  if (r.f() < 0.3){
    const q = sig(d / s, 2);
    return { text: `${d} km at ${s} km/h. How many hours does it take?`, ans: d / s, a: { d, s, hrs: 1 }, u: { suf: ' h' }, h: q, sc: `${d} ÷ ${s} ≈ ${fmtNum(q)} h (${s} × ${fmtNum(q)} = ${fmtNum(sig(s * q, 4))})` };
  }
  const pm60 = Number(fmtNum(60 / s, 2));
  return { text: `${d} km at ${s} km/h. How many minutes does it take?`, ans: d / s * 60, a: { d, s, hrs: 0 }, u: { suf: ' min' }, h: d * pm60,
    sc: `Each km takes 60 ÷ ${s} ≈ ${fmtNum(pm60, 2)} min, so ${d} × ${fmtNum(pm60, 2)} ≈ ${fmtNum(d * pm60, 0)} min` };
};
T.speed_dist = r => {
  const s = r.pick([42, 48, 56, 64, 68, 72, 78, 84, 92, 96]), t = r.int(35, 330), th = Number(fmtNum(t / 60, 2));
  return { text: `Driving at ${s} km/h for ${hm(t)}. How many km?`, ans: s * t / 60, a: { s, t }, u: { suf: ' km' }, h: s * th,
    sc: `${hm(t)} = ${fmtNum(th, 2)} h, so ${s} × ${fmtNum(th, 2)} ≈ ${fmtNum(s * th, 0)} km` };
};
T.speed_pace = r => {
  const d = r.pick([2.4, 3, 3.5, 5, 6.5, 8.2, 10, 12, 15, 21.1]), t = Math.max(8, Math.round(d * (4.5 + r.f() * 4))), pace = Number(fmtNum(t / d, 1));
  return { text: `You run ${fmtNum(d, 1)} km in ${t} min. Average speed in km/h?`, ans: 60 * d / t, a: { d, t }, u: { suf: ' km/h' }, h: 60 / pace,
    sc: `Pace ≈ ${fmtNum(pace, 1)} min per km, so 60 ÷ ${fmtNum(pace, 1)} ≈ ${fmtNum(60 / pace, 1)} km/h` };
};
T.speed_hours = r => {
  let d, s;
  do { d = r.int(300, 1500); s = r.pick([55, 58, 62, 65, 68, 72, 78, 82, 88]); } while (d / s < 4 || d / s > 20);
  const k = Math.floor(d / s), left = d - s * k, h = k + sig(left / s, 2);
  return { text: `A train covers ${fmtNum(d)} km at an average ${s} km/h. How many hours?`, ans: d / s, a: { d, s }, u: { suf: ' h' }, h,
    sc: `${s} × ${k} = ${s * k}; the ${left} km left is about ${fmtNum(sig(left / s, 2))} h more → ≈ ${fmtNum(h, 1)} h` };
};
T.speed_avg2 = r => {
  const d = r.pick([60, 90, 120, 150, 180, 240]); let s1, s2;
  do { s1 = r.pick([30, 40, 45, 48, 50, 60, 72, 80]); s2 = r.pick([30, 36, 40, 54, 60, 75, 90, 100]); } while (s1 === s2);
  const t = d / s1 + d / s2, avg = 2 * d / t;
  return { text: `${d} km out at ${s1} km/h, ${d} km back at ${s2} km/h. Average speed for the trip?`, ans: avg, a: { d, s1, s2 }, u: { suf: ' km/h' }, h: avg,
    sc: `Not the plain average (${fmtNum((s1 + s2) / 2, 1)}): times are ${f2(d / s1)} h + ${f2(d / s2)} h = ${f2(t)} h for ${2 * d} km → ≈ ${f1(avg)} km/h` };
};

// --- area ---
T.area_room = r => {
  const a = r.f() < 0.5 ? r.int(240, 780) / 100 : r.int(24, 78) / 10, b = r.f() < 0.5 ? r.int(240, 660) / 100 : r.int(24, 66) / 10;
  const b1 = Math.round(b * 10) / 10, fl = Math.floor(b1), fr = Math.round((b1 - fl) * 10) / 10, h = a * b1;
  return { text: `A room ${fmtNum(a)} m × ${fmtNum(b)} m. Floor area?`, ans: a * b, a: { a, b }, u: { suf: ' m²' }, h,
    sc: `${fmtNum(a)} × ${fmtNum(b1, 1)} = ${fmtNum(a)} × ${fl}${fr ? ' + ' + fmtNum(a) + ' × ' + fr : ''} = ${f2(a * fl)}${fr ? ' + ' + f2(a * fr) : ''} ≈ ${f1(h)} m²` };
};
T.area_tiles = r => {
  const a = r.int(24, 90) / 10, b = r.int(24, 70) / 10, t = r.pick([30, 40, 45, 50, 60, 80]), per = sig(1 / (t / 100) ** 2, 3), area = sig(a * b, 3);
  return { text: `How many ${t} cm × ${t} cm tiles to cover a ${fmtNum(a)} m × ${fmtNum(b)} m floor? (No wastage.)`, ans: a * b / (t / 100) ** 2, a: { a, b, t }, u: { suf: ' tiles' }, h: per * area,
    sc: `1 m² takes about ${fmtNum(per)} tiles; floor ≈ ${f1(area)} m²; ${fmtNum(per)} × ${f1(area)} ≈ ${fmtNum(per * area, 0)}` };
};
T.area_circle = r => {
  const rad = r.f() < 0.5 ? r.int(3, 60) : r.dec(2.5, 60, 1), sq = rad * rad;
  return { text: `A round park of radius ${fmtNum(rad, 1)} m. Area?`, ans: Math.PI * sq, a: { rad }, u: { suf: ' m²' }, h: sig(sq, 4) * 3.14,
    sc: `${fmtNum(rad, 1)}² = ${f2(sq)}; times π (3.14) ≈ ${fmtNum(sig(sq * 3.14, 3), 1)} m²` };
};

// --- conversions (metric by default; imperial as the question type) ---
const MI = 1.609344, LB = 2.2046226218487757;
T.conv_miles_km = r => {
  const m = r.f() < 0.5 ? r.int(3, 60) : r.f() < 0.5 ? r.int(6, 50) * 5 : r.dec(2.5, 60, 1);
  return { text: `${fmtNum(m, 1)} miles in km`, ans: m * MI, a: { m }, u: { suf: ' km' }, h: m * 1.6, sc: `1 mile ≈ 1.6 km: ${fmtNum(m, 1)} × 1.6 = ${f1(m * 1.6)}` };
};
T.conv_km_miles = r => {
  const km = r.f() < 0.5 ? r.int(5, 100) : r.f() < 0.5 ? r.int(10, 80) * 5 : r.dec(4, 100, 1);
  return { text: `${fmtNum(km, 1)} km in miles`, ans: km / MI, a: { km }, u: { suf: ' miles' }, h: km * 0.62, sc: `1 km ≈ 0.6 mile, a touch more (0.62): ${fmtNum(km, 1)} × 0.6 = ${f1(km * 0.6)}, plus 3% ≈ ${f1(km * 0.62)}` };
};
T.conv_c_f = r => {
  const c = r.f() < 0.3 ? r.dec(35.5, 40.5, 1) : r.int(4, 44);
  return { text: `${fmtNum(c, 1)} °C in °F`, ans: c * 9 / 5 + 32, a: { c }, u: { suf: ' °F' }, h: 1.8 * c + 32, sc: `Double ${fmtNum(c, 1)} = ${f1(2 * c)}, take off 10% → ${f1(1.8 * c)}, add 32 = ${f1(1.8 * c + 32)}` };
};
T.conv_f_c = r => {
  const f = r.f() < 0.3 ? r.dec(95, 105, 1) : r.int(50, 110);
  return { text: `${fmtNum(f, 1)} °F in °C`, ans: (f - 32) * 5 / 9, a: { f }, u: { suf: ' °C' }, h: (f - 32) * 5 / 9,
    sc: `${fmtNum(f, 1)} − 32 = ${f1(f - 32)}; half is ${f2((f - 32) / 2)}, add a ninth of that → ${f1((f - 32) * 5 / 9)}` };
};
T.conv_kg_lb = r => {
  const kg = r.f() < 0.65 ? r.int(5, 120) : r.dec(2.5, 120, 1);
  return { text: `${fmtNum(kg, 1)} kg in lb`, ans: kg * LB, a: { kg }, u: { suf: ' lb' }, h: 2.2 * kg, sc: `Double ${fmtNum(kg, 1)} = ${f1(2 * kg)}, add 10% (${f2(kg / 5)}) → ${f1(2.2 * kg)} lb` };
};
T.conv_lb_kg = r => {
  const lb = r.f() < 0.65 ? r.int(10, 260) : r.dec(8, 260, 1);
  return { text: `${fmtNum(lb, 1)} lb in kg`, ans: lb / LB, a: { lb }, u: { suf: ' kg' }, h: lb * 0.45, sc: `Half of ${fmtNum(lb, 1)} is ${f2(lb / 2)}; take off 10% → ${f1(lb * 0.45)} kg` };
};
T.conv_height = r => {
  const ft = r.int(4, 6), inch = ft === 4 ? r.int(6, 11) : ft === 6 ? r.int(0, 3) : r.int(0, 11), tot = ft * 12 + inch;
  return { text: `${ft} ft ${inch} in, in centimetres`, ans: tot * 2.54, a: { ft, inch }, u: { suf: ' cm' }, h: tot * 2.5, sc: `${tot} inches × 2.5 ≈ ${fmtNum(tot * 2.5, 0)} cm (1 foot ≈ 30 cm)` };
};
T.conv_glasses = r => {
  const L = r.dec(1.2, 9.8, 2), ml = r.pick([150, 175, 200, 220, 250, 330]), est = sig(L * 1000 / ml, 3);
  return { text: `How many ${ml} ml glasses can you fill from ${fmtNum(L, 2)} litres?`, ans: L * 1000 / ml, a: { L, ml }, u: { suf: ' glasses' }, h: est,
    sc: `${fmtNum(L, 2)} L = ${fmtNum(L * 1000)} ml; ${fmtNum(L * 1000)} ÷ ${ml} ≈ ${fmtNum(est, 1)}` };
};
T.conv_speed = r => {
  if (r.f() < 0.5){
    const v = r.int(18, 130) + r.pick([0, 0, 0.5]);
    return { text: `${fmtNum(v, 1)} km/h in metres per second`, ans: v / 3.6, a: { v, dir: 0 }, u: { suf: ' m/s' }, h: v / 4 * 1.1, sc: `Divide by 4 and add 10% (3.6 is 4 less 10%): ${fmtNum(v, 1)} ÷ 4 = ${f2(v / 4)}, +10% ≈ ${f1(v / 4 * 1.1)}` };
  }
  const v = r.dec(3.5, 42, 1);
  return { text: `${fmtNum(v, 1)} metres per second in km/h`, ans: v * 3.6, a: { v, dir: 1 }, u: { suf: ' km/h' }, h: v * 4 * 0.9, sc: `Times 4 less 10%: ${fmtNum(v, 1)} × 4 = ${f1(v * 4)}, minus 10% (${f1(v * 0.4)}) = ${f1(v * 3.6)}` };
};

// --- squares and roots ---
T.root_sqrt = r => {
  const m = r.f();
  let N, dp = 0;
  if (m < 0.15){ N = r.dec(0.2, 9.8, 2); dp = 2; }
  else if (m < 0.65) do { N = r.int(20, 9000); } while (Number.isInteger(Math.sqrt(N)));
  else do { N = r.int(12000, 990000); } while (Number.isInteger(Math.sqrt(N)));
  const s = Math.sqrt(N), k = dp ? Math.round(s * 10) / 10 : s >= 100 ? sig(s, 2) : Math.round(s), plot = !dp && N < 9000 && r.f() < 0.35, h = k + (N - k * k) / (2 * k);
  return { text: plot ? `A square plot has an area of ${fmtNum(N)} m². How long is a side, in metres?` : `√${fmtNum(N, 2)}`, ans: s, a: { N }, u: plot ? { suf: ' m' } : {}, h,
    sc: `${fmtNum(k, 1)}² = ${fmtNum(k * k, 2)}, which is close to ${fmtNum(N, 2)}: about ${fmtNum(h, dp ? 3 : 1)}` };
};
T.root_sq = r => {
  const dec = r.f() < 0.3, n = dec ? r.dec(1.2, 9.8, 1) : r.intNot(13, 98, 10), c = dec ? Math.round(n) : nearest(n, 10), d = Math.round((n - c) * 10) / 10, ad = Math.abs(d);
  return { text: `${fmtNum(n, 1)}²`, ans: n * n, a: { n }, u: {}, h: n * n,
    sc: `(${c} ${d > 0 ? '+' : '−'} ${fmtNum(ad, 1)})² = ${fmtNum(c * c)} ${d > 0 ? '+' : '−'} ${fmtNum(2 * c * ad, 2)} + ${fmtNum(ad * ad, 2)} = ${fmtNum(n * n, 2)}` };
};

// --- interest and growth ---
const PRINCIPALS = [5000, 10000, 12000, 15000, 20000, 25000, 40000, 50000, 75000, 100000];
const awkwardP = r => r.f() < 0.5 ? r.pick(PRINCIPALS) : r.f() < 0.7 ? r.int(30, 990) * 100 : r.int(11, 49) * 50000;
T.growth_simple = r => {
  const P = awkwardP(r), rate = r.pick([5, 6, 6.5, 7, 7.25, 7.5, 8, 8.4, 9, 10, 12]), t = r.int(2, 8), yr = P * rate / 100;
  return { text: `Simple interest on ${R(P)} at ${rate}% a year for ${t} years. How much interest?`, ans: P * rate * t / 100, a: { P, rate, t }, u: UNIT_RS, h: P * rate * t / 100,
    sc: `${rate}% of ${R(P)} = ${R(yr)} a year; × ${t} years = ${R(yr * t)}` };
};
T.growth_compound = r => {
  const P = awkwardP(r), rate = r.pick([5, 6, 7, 8, 9, 10, 12]), t = r.int(2, 10), x = rate / 100, ans = P * (1 + x) ** t;
  const c2 = t * (t - 1) / 2 * x * x, c3 = t * (t - 1) * (t - 2) / 6 * x ** 3, mult = 1 + t * x + c2 + c3;
  return { text: `${R(P)} grows at ${rate}% a year, compounded yearly, for ${t} years. How much at the end?`, ans, a: { P, rate, t }, u: UNIT_RS, h: P * mult,
    sc: `Growth factor ≈ 1 + ${f2(t * x)} (simple) + ${f2(c2)} + ${f2(c3)} (compounding extras) = ${f2(mult)}; ${R(P)} × ${f2(mult)} ≈ ${R(sig(P * mult, 3))}` };
};
T.growth_infl = r => {
  const P = r.f() < 0.5 ? r.pick([50, 100, 200, 500, 1000]) : r.int(35, 980), rate = r.pick([4, 5, 6, 7, 8]), t = r.pick([5, 8, 10, 12, 15]), ans = P * (1 + rate / 100) ** t;
  const dbl = t / (72 / rate), mult = 2 ** dbl;
  return { text: `Prices rise ${rate}% a year. Something that costs ${R(P)} today costs how much in ${t} years?`, ans, a: { P, rate, t }, u: UNIT_RS, h: P * mult,
    sc: `Rule of 72: prices double in ${f1(72 / rate)} years, so ${t} years is ${f1(dbl)} doublings, about × ${f1(mult)} → ≈ ${R(sig(P * mult, 2))}` };
};
T.growth_double = r => {
  const rate = r.pick([3.5, 4, 4.5, 5, 6, 6.5, 7, 7.5, 8, 9, 10, 11, 12]);
  return { text: r.pick([`Money grows ${rate}% a year, compounded. About how many years to double?`, `At ${rate}% a year, compounded, roughly how long until savings double?`]), ans: Math.log(2) / Math.log(1 + rate / 100), a: { rate }, u: { suf: ' years' }, h: 72 / rate,
    sc: `Rule of 72: 72 ÷ ${rate} = ${f1(72 / rate)} years` };
};

// ===== new families =====
// --- fractions and ratios ---
const VULGAR = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/5': '⅕', '2/5': '⅖', '3/5': '⅗', '1/6': '⅙', '5/6': '⅚', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞' };
const FRACS = Object.keys(VULGAR).map(k => k.split('/').map(Number));
T.ratio_recipe = r => {
  const it = r.pick([['rice', 'g', 120, 380], ['flour', 'g', 150, 450], ['milk', 'ml', 180, 600], ['sugar', 'g', 60, 240], ['water', 'ml', 250, 900]]);
  const n = r.pick([2, 3, 4, 5, 6]); let m; do { m = r.int(7, 15); } while (m === n);
  const x = r.int(it[2], it[3]) + (r.f() < 0.5 ? 0 : r.pick([0, 5])), per = sig(x / n, 3);
  return { text: r.pick([`A recipe for ${n} needs ${x} ${it[1]} of ${it[0]}. How much for ${m} people?`, `${x} ${it[1]} of ${it[0]} feeds ${n}. How much to feed ${m}?`]),
    ans: x * m / n, a: { x, n, m }, u: { suf: ' ' + it[1] }, h: per * m, sc: `${x} ÷ ${n} ≈ ${fmtNum(per, 2)} ${it[1]} each; × ${m} ≈ ${fmtNum(sig(per * m, 3), 1)} ${it[1]}` };
};
T.ratio_mix = r => {
  const [a, b] = r.pick([[2, 5], [3, 7], [1, 4], [3, 8], [2, 3], [5, 6], [1, 9]]), x = r.dec(1.5, 12, 1), k = sig(b / a, 2);
  return { text: r.pick([`Paint and thinner mix ${a}:${b}. Litres of thinner for ${fmtNum(x, 1)} L of paint?`, `Concentrate to water is ${a}:${b}. Litres of water for ${fmtNum(x, 1)} L of concentrate?`]),
    ans: x * b / a, a: { a, b, x }, u: { suf: ' L' }, h: x * k, sc: `${b} ÷ ${a} ≈ ${fmtNum(k)} parts per part; ${fmtNum(x, 1)} × ${fmtNum(k)} ≈ ${f1(sig(x * k, 3))} L` };
};
T.ratio_share = r => {
  const parts = r.pick([[2, 3], [3, 5], [2, 3, 5], [3, 4, 6], [1, 2, 4], [4, 5, 7], [5, 7]]), sum = parts.reduce((x, y) => x + y, 0), big = Math.max(...parts);
  const T0 = r.intNot(4000, 98000, 100), per = sig(T0 / sum, 3), who = parts.length === 2 ? 'two partners' : 'three friends';
  return { text: `${R(T0)} is shared among ${who} in the ratio ${parts.join(':')}. Biggest share?`, ans: T0 * big / sum, a: { T0, parts, big }, u: UNIT_RS, h: per * big,
    sc: `${parts.join(' + ')} = ${sum} parts; ${R(T0)} ÷ ${sum} ≈ ${R(per)} a part; × ${big} ≈ ${R(sig(per * big, 3))}` };
};
T.ratio_frac = r => {
  const [n, d] = r.pick(FRACS.filter(f => f[0] > 0)), N = r.int(300, 9500), k = Math.round(N / d), things = r.pick(['seats', 'students', 'voters', 'ml of syrup', 'packets']);
  return { text: r.pick([`${n}/${d} of ${fmtNum(N)} ${things}. How many?`, `${n}/${d} of the ${fmtNum(N)} ${things}: how many is that?`]), ans: N * n / d, a: { n, d, N }, u: {}, h: n * k,
    sc: d * k === N ? `${fmtNum(N)} = ${d} × ${k}, so 1/${d} is ${fmtNum(k)}; × ${n} = ${fmtNum(n * k)}` : `${fmtNum(N)} ≈ ${fmtNum(d * k)} = ${d} × ${k}; ${n} × ${k} = ${fmtNum(n * k)}` };
};
T.ratio_mixed = r => {
  const w = r.int(1, 5), [n, d] = r.pick(FRACS.filter(f => f[0] / f[1] < 1)), p = r.int(150, 960) + r.pick([0, 0, 0.5]), p2 = sig(p, 2), k = w + n / d;
  return { text: `${w}${VULGAR[n + '/' + d]} kg of sweets at ${R(p)} a kg. Total cost?`, ans: k * p, a: { w, n, d, p }, u: UNIT_RS, h: k * p2,
    sc: `${R(p)} ≈ ${R(p2)}; ${w} × ${R(p2)} = ${R(w * p2)}, plus ${n}/${d} of it ≈ ${R(p2 * n / d)} → ${R(sig(k * p2, 3))}` };
};

// --- averages and rates ---
T.avg_marks = r => {
  const n = r.int(4, 6), base = r.pick([60, 70, 80]), marks = Array.from({ length: n }, () => Math.min(100, Math.max(22, base + r.int(-24, 22)))), sum = marks.reduce((x, y) => x + y, 0);
  const offs = marks.map(m => m - base), so = offs.reduce((x, y) => x + y, 0), avg = sum / n;
  return { text: `Marks: ${marks.join(', ')}. What is the average?`, ans: avg, a: { marks }, u: { suf: ' marks' }, h: avg,
    sc: `Offsets from ${base}: ${offs.map(o => (o >= 0 ? '+' : '−') + Math.abs(o)).join(' ')} = ${so >= 0 ? '+' : '−'}${Math.abs(so)}; ÷ ${n} = ${f1(so / n)} → ${f1(base + so / n)}` };
};
T.avg_runrate = r => {
  const ov = r.int(8, 50), rr = 4 + r.f() * 8, runs = Math.round(ov * rr), q = sig(runs / ov, 2);
  return { text: r.pick([`${runs} runs in ${ov} overs. What is the run rate per over?`, `A team scores ${runs} in ${ov} overs. Runs per over?`]), ans: runs / ov, a: { runs, ov }, u: { suf: ' runs/over' }, h: q,
    sc: `${runs} ÷ ${ov} ≈ ${fmtNum(q)} (${ov} × ${fmtNum(q)} = ${fmtNum(sig(ov * q, 4))})` };
};
T.avg_strike = r => {
  const balls = r.int(14, 68), runs = Math.max(6, Math.round(balls * (0.7 + r.f() * 1.4))), q = sig(runs / balls, 2);
  return { text: `${runs} runs off ${balls} balls. What is the strike rate?`, ans: runs / balls * 100, a: { runs, balls }, u: {}, h: q * 100,
    sc: `${runs} ÷ ${balls} ≈ ${fmtNum(q)} runs a ball; × 100 ≈ ${fmtNum(q * 100, 0)}` };
};
T.avg_req = r => {
  const ov = 20, done = r.int(6, 15), got = Math.round(done * (5 + r.f() * 5)), target = got + r.int(40, 120), need = target - got, left = ov - done, q = sig(need / left, 2);
  return { text: `Chasing ${target} in 20 overs: ${got} after ${done}. Required runs per over?`, ans: need / left, a: { target, got, done }, u: { suf: ' runs/over' }, h: q,
    sc: `${target} − ${got} = ${need} runs in ${ov} − ${done} = ${left} overs: ${need} ÷ ${left} ≈ ${fmtNum(q)}` };
};
T.avg_price = r => {
  const p1 = r.int(30, 110), p2 = p1 + r.int(6, 40), q1 = r.pick([1, 1.5, 2, 2.5, 3, 4]), q2 = r.pick([1, 2, 2.5, 3, 4, 5]), item = r.pick(['rice', 'apples', 'onions', 'dal', 'sugar']);
  const avg = (q1 * p1 + q2 * p2) / (q1 + q2);
  return { text: `${fmtNum(q1)} kg ${item} at ${R(p1)}/kg and ${fmtNum(q2)} kg at ${R(p2)}/kg. Average price per kg?`, ans: avg, a: { q1, p1, q2, p2 }, u: { pre: '₹', suf: ' / kg' }, h: avg,
    sc: `(${fmtNum(q1)} × ${p1} + ${fmtNum(q2)} × ${p2}) ÷ ${fmtNum(q1 + q2)} = ${fmtNum(q1 * p1 + q2 * p2, 1)} ÷ ${fmtNum(q1 + q2)} ≈ ${R(sig(avg, 3))}` };
};

// --- percent change ---
T.chg_rise = r => {
  const it = r.pick([['Sugar', 'kg', 30, 99], ['Milk', 'litre', 45, 99], ['Onions', 'kg', 25, 95], ['A bus ticket', '', 15, 95], ['A thali', '', 60, 99]]);
  const a = Math.round((r.int(it[2], it[3]) + r.pick([0, 0.5, 0.6, 0.2, 0.9])) * 100) / 100, p = r.int(4, 38), b = Math.round(a * (1 + p / 100) * 100) / 100;
  const diff = Math.round((b - a) * 100) / 100, a2 = sig(a, 2), h = diff / a2 * 100;
  return { text: `${it[0]} went from ${R(a)} to ${R(b)}${it[1] ? ' a ' + it[1] : ''}. By what % did it rise?`, ans: (b - a) / a * 100, a: { a, b }, u: { suf: '%' }, h,
    sc: `Rise = ${R(b)} − ${R(a)} = ${R(diff)}; ${R(diff)} ÷ ${R(a2)} ≈ ${fmtNum(sig(h / 100, 2), 3)} → ≈ ${f1(sig(h, 3))}%` };
};
T.chg_disc2 = r => {
  const d1 = r.pick([10, 15, 20, 25, 30, 40]), d2 = r.pick([5, 10, 15, 20, 25]), price = r.int(5, 98) * 100 - r.pick([1, 1, 51, 11]), p2 = sig(price, 2);
  const s1 = sig(p2 * (1 - d1 / 100), 3), h = s1 * (1 - d2 / 100);
  return { text: r.pick([`${d1}% off ${R(price)}, then a further ${d2}% off that. Final price?`, `A ${R(price)} jacket: ${d1}% off, then ${d2}% off the new price. What do you pay?`]),
    ans: price * (1 - d1 / 100) * (1 - d2 / 100), a: { price, d1, d2 }, u: UNIT_RS, h,
    sc: `${R(price)} ≈ ${R(p2)}; −${d1}% = ${R(s1)}; −${d2}% of that = ${R(sig(h, 3))} (not ${d1 + d2}% off the start)` };
};
T.chg_marks = r => {
  const tot = r.pick([40, 50, 60, 75, 80, 120, 150, 180, 200, 240, 300, 450, 500, 600]), got = Math.max(5, Math.round(tot * (0.35 + r.f() * 0.62))), per = tot / 100, m2 = sig(got, 2);
  return { text: `You scored ${got} out of ${tot}. What percentage is that?`, ans: got / tot * 100, a: { got, tot }, u: { suf: '%' }, h: m2 / per,
    sc: `1% of ${tot} is ${fmtNum(per, 2)}; ${fmtNum(m2)} ÷ ${fmtNum(per, 2)} ≈ ${f1(sig(m2 / per, 3))}%` };
};
T.chg_drop = r => {
  const a = r.int(2000, 98000), p = r.int(5, 42), b = Math.round(a * (1 - p / 100)), drop = a - b, a2 = sig(a, 2), h = drop / a2 * 100;
  return { text: r.pick([`A village shrank from ${fmtNum(a)} to ${fmtNum(b)} people. By what % did it fall?`, `Sales dropped from ${fmtNum(a)} to ${fmtNum(b)} units. What % fall is that?`]),
    ans: (a - b) / a * 100, a: { a, b }, u: { suf: '%' }, h, sc: `Fall = ${fmtNum(drop)}; ${fmtNum(drop)} ÷ ${fmtNum(a2)} ≈ ${fmtNum(sig(h / 100, 3), 3)} → ≈ ${f1(sig(h, 3))}%` };
};
T.chg_gstback = r => {
  const g = r.pick([5, 12, 18, 28]), base = r.int(400, 9800) + r.pick([0, 0.5]), total = Math.round(base * (1 + g / 100) * 100) / 100, f = { 5: 1.05, 12: 1.1, 18: 1.2, 28: 1.3 }[g];
  return { text: `A bill is ${R(total)} with ${g}% GST included. What was the price before GST?`, ans: total / (1 + g / 100), a: { total, g }, u: UNIT_RS, h: total / f,
    sc: `Divide by ${fmtNum(1 + g / 100, 2)}${f === 1 + g / 100 ? '' : ' ≈ ' + f}: ${R(total)} ÷ ${f} ≈ ${R(sig(total / f, 3))}` };
};

// --- bills and shopping ---
T.bill_basket = r => {
  const n = r.int(4, 6), ps = Array.from({ length: n }, () => Math.round(r.int(1200, 26000) / 5) * 5 / 100), tot = ps.reduce((x, y) => x + y, 0), rs = ps.map(p => Math.round(p));
  return { text: `Basket: ${ps.map(R).join(', ')}. Total?`, ans: tot, a: { ps }, u: UNIT_RS, h: rs.reduce((x, y) => x + y, 0),
    sc: `${rs.map(x => '₹' + x).join(' + ')} = ${R(rs.reduce((x, y) => x + y, 0))} (paise roughly cancel out)` };
};
T.bill_split = r => {
  const bill = r.int(1500, 9800), n = r.int(3, 9), t = r.pick([5, 10, 10, 12.5]), b2 = sig(bill, 2), withTip = b2 * (1 + t / 100), h = sig(withTip / n, 3);
  return { text: `Dinner bill ${R(bill)} plus ${t}% service charge, split among ${n}. Each pays?`, ans: bill * (1 + t / 100) / n, a: { bill, t, n }, u: UNIT_RS, h,
    sc: `${R(bill)} ≈ ${R(b2)}; + ${t}% = ${R(sig(withTip, 4))}; ÷ ${n} ≈ ${R(h)}` };
};
T.bill_elec = r => {
  const s1 = r.int(50, 90) * 5, s2 = s1 + r.int(20, 70) * 5, s3 = s2 + r.int(20, 70) * 5, u = r.int(230, 640), u2 = nearest(u, 10);
  const h = (100 * s1 + 100 * s2 + (u2 - 200) * s3) / 100;
  return { text: `First 100 units ${R(s1 / 100)}, next 100 ${R(s2 / 100)}, then ${R(s3 / 100)}. Bill for ${u} units?`, ans: (100 * s1 + 100 * s2 + (u - 200) * s3) / 100, a: { s1, s2, s3, u }, u: UNIT_RS, h,
    sc: `100 × ${R(s1 / 100)} = ${R(s1)}; 100 × ${R(s2 / 100)} = ${R(s2)}; ${u2 - 200} × ${R(s3 / 100)} ≈ ${R((u2 - 200) * s3 / 100)} → ≈ ${R(sig(h, 3))}` };
};
T.bill_emi = r => {
  const P = r.pick([150000, 250000, 400000, 480000, 650000, 800000, 1200000, 2000000]) + r.pick([0, 0, 50000]), rate = r.pick([8, 9, 10, 11, 12]), yrs = r.int(2, 7), n = yrs * 12, i = rate / 1200;
  const emi = P * i / (1 - (1 + i) ** -n), base = P / n, intr = P * i * (n + 1) / (2 * n), h = (base + intr) * (1 + rate * yrs / 1000);
  return { text: `A ${R(P)} loan at ${rate}% for ${yrs} years. Rough monthly instalment (EMI)?`, ans: emi, a: { P, rate, yrs }, u: UNIT_RS, h,
    sc: `Principal part ${R(P)} ÷ ${n} = ${R(sig(base, 3))}; interest on the average balance (about half) ≈ ${R(sig(intr, 3))}; add ${f1(rate * yrs / 10)}% for compounding ≈ ${R(sig(h, 3))}` };
};
T.bill_fuel = r => {
  const km = r.int(120, 980), kml = r.pick([11.5, 14, 15.5, 17, 18.5, 21, 24]), price = r.pick([94.7, 96.4, 98.2, 101.5, 103.6, 105.2, 89.6]), L = km / kml, L3 = sig(L, 3);
  return { text: `A ${km} km trip at ${fmtNum(kml, 1)} km/L with petrol at ${R(price)} a litre. Fuel cost?`, ans: km / kml * price, a: { km, kml, price }, u: UNIT_RS, h: L3 * sig(price, 3),
    sc: `${km} ÷ ${fmtNum(kml, 1)} ≈ ${fmtNum(L3, 1)} litres; × ${R(sig(price, 3))} ≈ ${R(sig(L3 * sig(price, 3), 3))}` };
};
T.bill_data = r => {
  const plan = r.pick([[199, 1.5, 24], [239, 1.5, 28], [299, 2, 28], [349, 2.5, 28], [479, 1.5, 56], [719, 2, 84], [999, 3, 84], [2999, 2.5, 365]]);
  const [price, gb, days] = plan, price2 = price + r.pick([0, 0, 10, 20, 30]), tot = gb * days, h = sig(price2 / tot, 3);
  return { text: r.pick([`A ${R(price2)} plan gives ${fmtNum(gb, 1)} GB a day for ${days} days. Cost per GB?`, `${R(price2)} buys ${fmtNum(gb, 1)} GB a day for ${days} days. What does a GB cost?`]), ans: price2 / tot, a: { price: price2, gb, days }, u: { pre: '₹', suf: ' / GB' }, h,
    sc: `${fmtNum(gb, 1)} × ${days} = ${fmtNum(tot, 1)} GB; ${R(price2)} ÷ ${fmtNum(tot, 1)} ≈ ${R(h)}` };
};

// --- big numbers and chance ---
T.big_pop = r => {
  const x = r.dec(8.5, 240, 1), p = r.pick([12, 18, 22, 27, 35, 42, 8, 6]), things = r.pick(['ride the metro', 'own a two-wheeler', 'use UPI daily', 'are under 15']), x2 = sig(x, 2), h = x2 * p / 100 * 1e5;
  return { text: `A city has ${fmtNum(x, 1)} lakh people; ${p}% ${things}. How many people?`, ans: x * 1e5 * p / 100, a: { x, p }, u: { suf: ' people' }, h,
    sc: `${p}% of ${fmtNum(x2)} lakh ≈ ${fmtNum(sig(x2 * p / 100, 3), 2)} lakh = ${fmtNum(h)}` };
};
T.big_secs = r => {
  const d = r.int(12, 400), est = d * 86000;
  return { text: `How many seconds in ${d} days?`, ans: d * 86400, a: { d }, u: { suf: ' s' }, h: est,
    sc: `A day is 24 × 3,600 = 86,400 s ≈ 86,000; ${d} × 86,000 ≈ ${fmtNum(sig(est, 3))}` };
};
T.big_pow2 = r => {
  const n = r.int(11, 36), k = Math.floor(n / 10), j = n % 10, h = 2 ** j * 1000 ** k * 1.024 ** k;
  return { text: `2^${n} (${n} twos multiplied together)`, ans: 2 ** n, a: { n }, u: {}, h,
    sc: `2^10 = 1,024 ≈ 1,000 plus 2.4%. 2^${n} = 2^${10 * k} × 2^${j} ≈ ${fmtNum(1000 ** k)} × ${fmtNum(1.024 ** k, 2)} × ${2 ** j} ≈ ${fmtNum(sig(h, 3))}` };
};
T.big_lakhcr = r => {
  const C = r.int(12, 980), L = r.dec(1.2, 48, 1), h = sig(C * 100 / L, 3);
  return { text: `A ₹${C} crore fund is shared among ${fmtNum(L, 1)} lakh families. How much each?`, ans: C * 1e7 / (L * 1e5), a: { C, L }, u: UNIT_RS, h,
    sc: `₹${C} crore = ₹${fmtNum(C * 100)} lakh; ÷ ${fmtNum(L, 1)} lakh ≈ ${R(h)}` };
};
T.big_expect = r => {
  const N = r.int(300, 9800), m = r.f();
  let num, den, text, sc;
  if (m < 0.35){ num = 1; den = 6; text = r.pick([`A die is rolled ${fmtNum(N)} times. About how many sixes?`, `Roll two dice ${fmtNum(N)} times: about how many doubles?`]); }
  else if (m < 0.65){ num = 1; den = r.pick([12, 20, 36, 50]); text = `A 1-in-${den} lucky draw is tried ${fmtNum(N)} times. Expected wins?`; }
  else { const p = r.pick([0.4, 0.8, 1.2, 2.5, 3.5, 6]); num = Math.round(p * 10); den = 1000; text = `${p}% of ${fmtNum(N)} phones tested are faulty. How many?`; }
  const per = sig(N / den, 3), h = per * num;
  sc = den === 1000 ? `1% of ${fmtNum(N)} ≈ ${fmtNum(sig(N / 100, 3), 2)}; × ${num / 10} ≈ ${fmtNum(sig(h, 3), 1)}` : `${fmtNum(N)} ÷ ${den} ≈ ${fmtNum(per, 2)}${num > 1 ? ' × ' + num : ''} ≈ ${fmtNum(sig(h, 3), 1)}`;
  return { text, ans: N * num / den, a: { N, num, den }, u: {}, h, sc };
};
T.big_cal = r => {
  const it = r.pick([['Rice', 130, 100, 'g', 150, 420], ['Peanuts', 160, 28, 'g', 20, 90], ['Milk', 62, 100, 'ml', 120, 480], ['Biscuits', 120, 3, 'biscuits', 2, 9], ['Paneer', 265, 100, 'g', 40, 160], ['Dal', 116, 100, 'g', 90, 300]]);
  const m = r.int(it[4], it[5]), per = sig(it[1] / it[2], 3);
  return { text: `${it[0]}: ${it[1]} kcal per ${it[2]} ${it[3]}. How many kcal in ${m} ${it[3]}?`, ans: it[1] * m / it[2], a: { kcal: it[1], per: it[2], m }, u: { suf: ' kcal' }, h: per * m,
    sc: `${it[1]} ÷ ${it[2]} ≈ ${fmtNum(per, 2)} kcal per ${it[3] === 'biscuits' ? 'biscuit' : it[3]}; × ${m} ≈ ${fmtNum(sig(per * m, 3), 1)}` };
};

// --- geometry ---
T.geo_perimeter = r => {
  const a = r.dec(6, 55, 1), b = r.dec(4, 40, 1), s = Math.round(a + b);
  return { text: `A rectangular plot ${fmtNum(a, 1)} m × ${fmtNum(b, 1)} m. How much fencing goes round it?`, ans: 2 * (a + b), a: { a, b }, u: { suf: ' m' }, h: 2 * s,
    sc: `${fmtNum(a, 1)} + ${fmtNum(b, 1)} = ${f1(a + b)} ≈ ${s}; doubled ≈ ${2 * s} m` };
};
T.geo_tank = r => {
  const a = r.dec(0.8, 3.5, 1), b = r.dec(0.6, 2.8, 1), c = r.dec(0.6, 2.4, 1), ab = a * b;
  return { text: `A water tank ${fmtNum(a, 1)} m × ${fmtNum(b, 1)} m × ${fmtNum(c, 1)} m. How many litres does it hold?`, ans: a * b * c * 1000, a: { a, b, c }, u: { suf: ' L' }, h: ab * c * 1000,
    sc: `${fmtNum(a, 1)} × ${fmtNum(b, 1)} = ${f2(ab)}; × ${fmtNum(c, 1)} = ${f3(ab * c)} m³; 1 m³ = 1,000 L → ${fmtNum(ab * c * 1000, 0)}` };
};
T.geo_drum = r => {
  const d = r.int(40, 90), H = r.int(55, 120), area = 0.785 * d * d;
  return { text: `A drum is ${d} cm across and ${H} cm tall. About how many litres?`, ans: Math.PI * (d / 2) ** 2 * H / 1000, a: { d, H }, u: { suf: ' L' }, h: area * H / 1000,
    sc: `Base ≈ 0.785 × ${d}² = ${fmtNum(area, 0)} cm²; × ${H} cm = ${fmtNum(area * H, 0)} cm³; ÷ 1,000 ≈ ${f1(area * H / 1000)} L` };
};
T.geo_wheel = r => {
  const d = r.pick([24, 26, 50, 62, 66, 70, 76]), n = r.int(40, 900), h = 3.14 * d * n / 100;
  return { text: `A wheel ${d} cm across turns ${fmtNum(n)} times. How many metres does it roll?`, ans: Math.PI * d * n / 100, a: { d, n }, u: { suf: ' m' }, h,
    sc: `Once round ≈ 3.14 × ${d} = ${f1(3.14 * d)} cm; × ${fmtNum(n)} = ${fmtNum(3.14 * d * n, 0)} cm ≈ ${fmtNum(sig(h, 3), 1)} m` };
};
T.geo_pyth = r => {
  const a = r.dec(2.1, 9.6, 1), b = r.dec(2.1, 9.6, 1), S = a * a + b * b, k = Math.round(Math.sqrt(S)), h = k + (S - k * k) / (2 * k);
  return { text: `A ladder reaches ${fmtNum(b, 1)} m up a wall, its foot ${fmtNum(a, 1)} m away. Ladder length?`, ans: Math.sqrt(a * a + b * b), a: { a, b }, u: { suf: ' m' }, h,
    sc: `${fmtNum(a, 1)}² + ${fmtNum(b, 1)}² = ${f2(S)}; ${k}² = ${k * k}, so √${f2(S)} ≈ ${f2(h)} m` };
};

// ---------- families ----------
const FAMILIES = [
  { id: 'mul', name: 'Multiply', tpls: ['mul2', 'mul_money', 'mul_big', 'mul_dec', 'mul_small'] },
  { id: 'div', name: 'Divide', tpls: ['div', 'div_split', 'div_fuel', 'div_small'] },
  { id: 'pct', name: 'Percent', tpls: ['pct_of', 'pct_small', 'pct_tip', 'pct_off', 'pct_gst'] },
  { id: 'unit', name: 'Unit price', tpls: ['unit_price', 'unit_dozen', 'unit_pack'] },
  { id: 'time', name: 'Time & work', tpls: ['time_weeks', 'time_minutes', 'time_secs', 'time_hours', 'time_days', 'time_age', 'time_wage', 'time_tap', 'time_pair', 'time_crew'] },
  { id: 'speed', name: 'Speed', tpls: ['speed_time', 'speed_dist', 'speed_pace', 'speed_hours', 'speed_avg2'] },
  { id: 'area', name: 'Area', tpls: ['area_room', 'area_tiles', 'area_circle'] },
  { id: 'conv', name: 'Convert', tpls: ['conv_miles_km', 'conv_km_miles', 'conv_c_f', 'conv_f_c', 'conv_kg_lb', 'conv_lb_kg', 'conv_height', 'conv_glasses', 'conv_speed'] },
  { id: 'root', name: 'Squares & roots', tpls: ['root_sqrt', 'root_sq'] },
  { id: 'growth', name: 'Interest & growth', tpls: ['growth_simple', 'growth_compound', 'growth_infl', 'growth_double'] },
  // added in 2.x: more families
  { id: 'ratio', name: 'Fractions & ratios', tpls: ['ratio_recipe', 'ratio_mix', 'ratio_share', 'ratio_frac', 'ratio_mixed'] },
  { id: 'avg', name: 'Averages & sport', tpls: ['avg_marks', 'avg_runrate', 'avg_strike', 'avg_req', 'avg_price'] },
  { id: 'chg', name: 'Percent change', tpls: ['chg_rise', 'chg_disc2', 'chg_marks', 'chg_drop', 'chg_gstback'] },
  { id: 'bill', name: 'Bills & shopping', tpls: ['bill_basket', 'bill_split', 'bill_elec', 'bill_emi', 'bill_fuel', 'bill_data'] },
  { id: 'big', name: 'Big numbers & chance', tpls: ['big_pop', 'big_secs', 'big_pow2', 'big_lakhcr', 'big_expect', 'big_cal'] },
  { id: 'geo', name: 'Geometry', tpls: ['geo_perimeter', 'geo_tank', 'geo_drum', 'geo_wheel', 'geo_pyth'] },
];
// the ten families of the first release (the original Daily No. 1 drew from these)
const LEGACY_FAMS = ['mul', 'div', 'pct', 'unit', 'time', 'speed', 'area', 'conv', 'root', 'growth'];
// the practice setup shows the families in these groups
const GROUPS = [
  { name: 'Numbers', fams: ['mul', 'div', 'root', 'ratio', 'big'] },
  { name: 'Money', fams: ['pct', 'chg', 'bill', 'unit', 'growth'] },
  { name: 'Measures', fams: ['area', 'geo', 'conv'] },
  { name: 'Time, speed & sport', fams: ['time', 'speed', 'avg'] },
];
const FAM_IDS = FAMILIES.map(f => f.id);
const famOf = id => FAMILIES.find(f => f.id === id);
const TPL_IDS = FAMILIES.flatMap(f => f.tpls);

// ---------- slider range and ticks ----------
// Log scale. The range is about 0.25x to 4x the answer, shifted by a random factor so the middle of the slider is not the answer.
function sigFloor(x, n){ const e = Math.floor(Math.log10(x)) - n + 1, s = 10 ** e; return Number((Math.floor(x / s + 1e-9) * s).toPrecision(12)); }
function sigCeil(x, n){ const e = Math.floor(Math.log10(x)) - n + 1, s = 10 ** e; return Number((Math.ceil(x / s - 1e-9) * s).toPrecision(12)); }
function makeRange(ans, r){
  const j = Math.exp(Math.log(0.5) + r.f() * (Math.log(2) - Math.log(0.5)));
  const lo = sigFloor(ans * 0.25 * j, 2), hi = sigCeil(ans * 4 * j, 2);
  return { lo, hi, ticks: makeTicks(lo, hi) };
}
function makeTicks(lo, hi){
  const span = Math.log(hi / lo), out = [];
  for (let e = Math.floor(Math.log10(lo)) - 1; e <= Math.ceil(Math.log10(hi)); e++){
    for (const m of [1, 2, 5]){
      const v = Number((m * 10 ** e).toPrecision(12)), p = Math.log(v / lo) / span;
      if (p > 0.04 && p < 0.96) out.push(v);
    }
  }
  const lead = v => Math.round(v / 10 ** Math.floor(Math.log10(v) + 1e-9));
  return out.length > 6 ? out.filter(v => lead(v) !== 2) : out;
}
const valueAt = (q, s) => q.lo * Math.exp(Math.log(q.hi / q.lo) * Math.min(1, Math.max(0, s)));      // s in 0..1
const posOf = (q, v) => Math.min(1, Math.max(0, Math.log(v / q.lo) / Math.log(q.hi / q.lo)));

// ---------- questions ----------
function makeQuestion(famId, seed){
  const fam = famOf(famId), r = rng(seed), tpl = r.pick(fam.tpls), g = T[tpl](r);
  const rg = makeRange(g.ans, r);
  return { fam: famId, tpl, text: g.text, ans: g.ans, a: g.a, u: g.u || {}, sc: g.sc, h: g.h, lo: rg.lo, hi: rg.hi, ticks: rg.ticks };
}
const SET_SIZE = 7, PER_Q = 10;   // questions in a set; most points for one question (a set is out of SET_SIZE * PER_Q)
// Daily: seven questions from seven different families, in a day-dependent order. Same for everyone.
// Day 0 (No. 1) came from the first ten families. From day 1 the dailies come from a fresh series (2.6.0 reset) and, since the
// families grew to 16, from a fair rotation: the families are dealt out in shuffled "decks" of 16, seven a day, so that over any
// 16 days every family appears exactly 7 times, and a day never repeats a family (a deck's start is chosen to avoid the previous deck's end).
const SERIES_FROM = 1;
const deckCache = [];
function deck(b){
  if (deckCache[b]) return deckCache[b];
  const prev = b > 0 ? deck(b - 1) : null;
  for (let k = 0; k < 400; k++){
    const d = rng(hash(b, 7001, 3, k)).shuffle(FAM_IDS);
    if (!prev || !d.slice(0, SET_SIZE - 1).some(f => prev.slice(-(SET_SIZE - 1)).includes(f))) return (deckCache[b] = d);
  }
  return (deckCache[b] = rng(hash(b, 7001, 3)).shuffle(FAM_IDS));
}
function dailyFams(day){
  const n = FAM_IDS.length, start = (day - SERIES_FROM) * SET_SIZE, out = [];
  for (let k = 0; k < SET_SIZE; k++){ const pos = start + k; out.push(deck(Math.floor(pos / n))[pos % n]); }
  return rng(hash(day, 7002, 3)).shuffle(out);
}
function dailySet(day){
  if (day < SERIES_FROM){
    const order = rng(hash(day, 7001)).shuffle(LEGACY_FAMS).slice(0, SET_SIZE);
    return order.map((f, i) => makeQuestion(f, hash(day, i, 31337)));
  }
  return dailyFams(day).map((f, i) => makeQuestion(f, hash(day, i, 31337, 3)));
}
// Practice: seven questions from the chosen families (cycling through them in a shuffled order).
function practiceSet(seed, fams){
  const list = (fams && fams.length ? fams : FAM_IDS).filter(f => famOf(f));
  const use = list.length ? list : FAM_IDS, r = rng(hash(seed, 9001)), order = [];
  while (order.length < SET_SIZE) order.push(...r.shuffle(use));
  return order.slice(0, SET_SIZE).map((f, i) => makeQuestion(f, hash(seed, i, 424242)));
}

// ---------- scoring ----------
const BANDS = [[0.02, 10], [0.05, 8], [0.10, 6], [0.20, 4], [0.35, 2]];
const EPS = 1e-9;
function relErr(guess, truth){ return Math.abs(guess - truth) / Math.abs(truth); }
function score(guess, truth){
  if (guess == null || !isFinite(guess)) return 0;
  const e = relErr(guess, truth);
  for (const [lim, pts] of BANDS) if (e <= lim + EPS) return pts;
  return 0;
}
// ---------- speed (rules 2) ----------
const RULES_NOW = 2, TIME_LIMIT = 120, TIME_LIMIT_OLD = 30, FULL_UNTIL = 15, MIN_FACTOR = 0.5;
const limitFor = rules => (rules >= 2 ? TIME_LIMIT : TIME_LIMIT_OLD);
// 1.0 up to 15 s, then straight down to 0.5 at 120 s (0.75 at 67.5 s); bad input counts as fast
function speedFactor(seconds){
  if (typeof seconds !== 'number' || !isFinite(seconds) || seconds <= FULL_UNTIL) return 1;
  if (seconds >= TIME_LIMIT) return MIN_FACTOR;
  return 1 - (1 - MIN_FACTOR) * (seconds - FULL_UNTIL) / (TIME_LIMIT - FULL_UNTIL);
}
// whole points, halves go up: 7.5 -> 8, 6.43 -> 6 (the EPS keeps x.5 from falling to x.4999999 in floating point)
const roundHalfUp = x => Math.floor(x + 0.5 + EPS);
// final points for one answer: accuracy points x speed factor, whole number
function points(guess, truth, seconds){ return roundHalfUp(score(guess, truth) * speedFactor(seconds)); }
// everything the screen and the save need for one answer: a (accuracy points), f (factor), p (final points), t (seconds, one decimal)
function answerPoints(guess, truth, seconds){
  const t = Math.round(Math.min(TIME_LIMIT, Math.max(0, seconds)) * 10) / 10, a = score(guess, truth), f = speedFactor(t);
  return { a, f, p: roundHalfUp(a * f), t };
}
// 108 -> "1:48"
function fmtClock(sec){ const s = Math.round(sec), m = Math.floor(s / 60); return m + ':' + String(s - m * 60).padStart(2, '0'); }
// "0.786" -> "0.79", "1" -> "1.0", "0.5" -> "0.5"
function fmtFactor(f){ const s = f.toFixed(2); return s.endsWith('0') ? f.toFixed(1) : s; }
// total time of a finished set in seconds, or null when it was not timed (old rules, untimed practice)
function totalTime(save){
  if (!save || !(save.rules >= 2) || save.untimed || !Array.isArray(save.ans) || !save.ans.length) return null;
  let sum = 0;
  for (const a of save.ans){ if (!a || typeof a.t !== 'number' || !isFinite(a.t)) return null; sum += a.t; }
  return sum;
}
// the emoji for the share line: 🎯 within 5%, 🟢 within 20%, 🟡 within 35%, ⚪ otherwise (or no answer)
function tier(guess, truth){
  if (guess == null || !isFinite(guess)) return '⚪';
  const e = relErr(guess, truth);
  return e <= 0.05 + EPS ? '🎯' : e <= 0.20 + EPS ? '🟢' : e <= 0.35 + EPS ? '🟡' : '⚪';
}

// "Gauge No. 2 · 54/70 · 1:48" then the emoji; the time is left off for old-rules and untimed sets
function shareText(save){
  const pts = save.ans.reduce((x, a) => x + (a && a.p || 0), 0), max = save.qs.length * PER_Q, tt = totalTime(save);
  const head = save.kind === 'daily' ? `Gauge No. ${save.day + 1}` : 'Gauge practice';
  return `${head} · ${pts}/${max}${tt == null ? '' : ' · ' + fmtClock(tt)}\n${save.ans.map((a, k) => tier(a.g, save.qs[k].ans)).join('')}`;
}

// ---------- days ----------
const EPOCH = [2026, 11, 18]; // No. 1 = 18 Dec 2026 (month is 0-based, like Date)
function dayIndexFor(date){
  return Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()) - new Date(EPOCH[0], EPOCH[1], EPOCH[2])) / 864e5);
}

const api = {
  SET_SIZE, PER_Q, FAMILIES, FAM_IDS, LEGACY_FAMS, GROUPS, TPL_IDS, TEMPLATES: T, EPOCH, PCT_HINT, BANDS, UNIT: { MI, LB },
  rng, hash, makeQuestion, dailySet, practiceSet, makeRange, makeTicks, valueAt, posOf,
  score, tier, relErr, dayIndexFor,
  RULES_NOW, TIME_LIMIT, TIME_LIMIT_OLD, FULL_UNTIL, MIN_FACTOR, limitFor, speedFactor, roundHalfUp, points, answerPoints, fmtClock, fmtFactor, totalTime, shareText,
  fmtNum, fmtFix, fmtVal, fmtTick, R, fmtTyped, fmtPct, groupInt, easyRound, sig,
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.Gauge = api;
})(typeof window !== 'undefined' ? window : globalThis);
