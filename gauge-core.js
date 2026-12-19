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

// ---------- rule-of-thumb hints ----------
// Each template above computes its question and exact answer; the hint for it comes from H[id](a), which gets the raw numbers q.a and
// returns { rule: the named trick, sc: the working with this question's numbers, h: the number the working lands on }.
// (The `sc` and `h` the generators above carry are the older, plainer hints; wrapHints below replaces them.)
const H = {};
const F = fmtNum, hint = (rule, sc, h) => ({ rule, sc, h });
// how far x is from its friendly stand-in `base`, in whole 5% steps: 47.6 against 50 is -5
const gap5 = (x, base) => Math.round((x / base - 1) * 20) * 5;
const upDown = g => g > 0 ? 'add' : 'take off', overUnder = g => g > 0 ? 'over' : 'under';
// round-then-nudge for a product: base is the friendly number, x the real one; returns the factor to multiply by and its words
const nudgeWords = (x, base, fmt = F) => { const g = gap5(x, base); return g ? `${fmt(x)} is a bit ${overUnder(g)} ${fmt(base)}, so ${upDown(g)} ${Math.abs(g)}%` : `${fmt(x)} is close to ${fmt(base)}, so leave it`; };
// the friendly version of a price: ₹47.60 -> ₹50, ₹649 -> ₹650
const friendly = x => x < 25 ? Math.round(x) : x < 100 ? nearest(x, 5) : sig(x, 2);
// N ÷ d by a friendly divisor, nudged for the gap (a divisor 5% too big makes the answer 5% too small)
function divNudge(N, d, rule, fmt = F){
  if (d < 15){ const k = sig(1 / d, 2), h = N * k; return hint('Divide by multiplying: ÷7 ≈ ×0.14', `÷ ${F(d, 1)} ≈ × ${F(k, 3)} (1 ÷ ${F(d, 1)}): ${fmt(N)} × ${F(k, 3)} ≈ ${fmt(sig(h, 3))}`, h); }
  const rd = nearest(d, d >= 40 ? 10 : 5), g = gap5(d, rd), q = N / rd, h = q * (1 - g / 100);
  const why = g ? `${F(d, 1)} is a bit ${overUnder(g)} ${F(rd)}, so ${g > 0 ? 'take off' : 'add'} ${Math.abs(g)}%` : `${F(d, 1)} is close to ${F(rd)}`;
  if (rd === d) return hint(rule, `${fmt(N)} ÷ ${F(rd)} ≈ ${fmt(sig(q, 3))}`, q);
  return hint(rule, `${fmt(N)} ÷ ${F(rd)} ≈ ${fmt(sig(q, 3))}; ${why} → ${fmt(sig(h, 3))}`, h);
}

// a × b with b = 10t + u: ×14 = ×10 + ×4 (the better move when b is far from a ten)
const splitHint = (a, b, A, rule = 'Split the multiplier: ×14 = ×10 + ×4') => {
  const t = Math.floor(b / 10) * 10, u = b - t, a2 = Number.isInteger(a) && a >= 100 ? sig(a, 2) : a, h = a2 * b;
  return hint(rule, `${a2 === a ? '' : A + ' ≈ ' + F(a2) + '; '}${F(a2)} × ${b} = ${F(a2)} × ${t} + ${F(a2)} × ${u} = ${F(sig(a2 * t, 3), 1)} + ${F(sig(a2 * u, 3), 1)} → ${F(sig(h, 3), 1)}`, h);
};
// --- multiplication ---
H.mul2 = ({ a, b }) => {
  const A = F(a, 1), int = Number.isInteger(a);
  if (a === 25 || b === 25){ const x = a === 25 ? b : a; return hint('×25 = ×100 ÷ 4', `${x} × 100 = ${F(x * 100)}; ÷ 4 = ${F(x * 25)}`, x * 25); }
  if (b % 10 === 5){ const k = (b - 5) / 10; return hint('Tens plus half a ten', `${A} × ${b} = ${A} × ${k * 10} + ${A} × 5 = ${F(a * k * 10, 2)} + ${F(a * 5, 2)} = ${F(a * b, 2)}`, a * b); }
  if (int && a !== b && Math.abs(a - b) <= 6){ const m = (a + b) / 2, h = m * m; if (Math.abs(h - a * b) / (a * b) <= 0.05) return hint('Meet in the middle', `${a} and ${b} sit either side of ${F(m, 1)}: ${F(m, 1)}² = ${F(m * m, 2)} (a touch more than the answer)`, h); }
  const ra = nearest(a, 5), rb = nearest(b, 5), h2 = ra * rb;
  if (int && ra !== a && rb !== b && (ra > a) !== (rb > b) && Math.abs(h2 - a * b) / (a * b) <= 0.05) return hint('Round one up, one down', `${a} → ${ra} and ${b} → ${rb}: ${ra} × ${rb} = ${F(h2)}; one slip up, one down, so they mostly cancel`, h2);
  const c = nearest(b, 10), g = gap5(b, c), h = a * c * (1 + g / 100);
  if (Math.abs(b - c) / c > 0.15) return splitHint(a, b, A);
  return hint('Round one, nudge the product', `${A} × ${c} = ${F(sig(a * c, 3), 2)}; ${nudgeWords(b, c)} → ${F(sig(h, 3), 2)}`, h);
};
H.mul_money = ({ qty, price }) => {
  if (qty === 25) return hint('×25 = ×100 ÷ 4', `${R(price)} × 100 = ${R(price * 100)}; ÷ 4 = ${R(price * 25)}`, price * 25);
  const ep = price < 30 ? Math.round(price) : sig(price, 1), g = gap5(price, ep), h = qty * ep * (1 + g / 100);
  return hint('Round the price, then nudge', `${qty} × ${R(ep)} = ${R(qty * ep)}; ${nudgeWords(price, ep, R)} → ${R(sig(h, 3))}`, h);
};

H.mul_big = ({ a, b }) => {
  if (b === 25) return hint('×25 = ×100 ÷ 4', `${a} × 100 = ${F(a * 100)}; ÷ 4 = ${F(a * 25)}`, a * 25);
  const a2 = sig(a, 2), c = nearest(b, 10), g = gap5(b, c), h = a2 * c * (1 + g / 100);
  if (Math.abs(b - c) / c > 0.15) return splitHint(a, b, F(a));
  return hint('Round both, then nudge', `${a} × ${b} ≈ ${a2} × ${c} = ${F(a2 * c)}; ${nudgeWords(b, c)} → ${F(sig(h, 3))}`, h);
};
H.mul_dec = ({ kg, p }) => {
  const p2 = sig(p, 2);
  if (Number.isInteger(kg * 4)){ const q = sig(p / 4, 2), n = kg * 4; return hint('Work in quarter-kilos', `${R(p)} ÷ 4 ≈ ${R(q)} for ¼ kg; ${F(kg, 2)} kg is ${n} quarters: ${n} × ${R(q)} ≈ ${R(sig(n * q, 3))}`, n * q); }
  const w = Math.floor(kg), t = Math.round((kg - w) * 10), h = (w + t / 10) * p2;
  if (w === 0) return hint('Tenths of a kilo: ÷ 10, then × tenths', `${F(kg, 1)} kg is ${t} tenths; ${R(p2)} ÷ 10 = ${R(p2 / 10)}; × ${t} ≈ ${R(sig(h, 3))}`, h);
  return hint('Whole kilos + tenths', `${w} × ${R(p2)} = ${R(w * p2)}; 0.${t} × ${R(p2)} = ${R(p2 * t / 10)}; total ≈ ${R(sig(h, 3))}`, h);
};
H.mul_small = ({ x, N }) => {
  const N2 = sig(N, 2), th = Math.round(x * 1000), h = th * N2 / 1000;
  return hint('Thousandths, then ÷ 1,000', `${F(x, 3)} = ${th} ÷ 1,000; ${th} × ${F(N2)} = ${F(th * N2)}; ÷ 1,000 ≈ ${F(sig(h, 3), 2)}`, h);
};

// --- division ---
H.div = ({ N, d }) => {
  if (d === 25) return hint('÷25 = ×4 ÷ 100', `${F(N)} × 4 = ${F(N * 4)}; ÷ 100 = ${F(N * 4 / 100, 2)}`, N * 4 / 100);
  if (d >= 48 && d <= 52) return hint('÷50 = ×2 ÷ 100', `${F(N)} × 2 = ${F(N * 2)}; ÷ 100 = ${F(N * 2 / 100, 1)}, then ${d > 50 ? 'a bit less' : d < 50 ? 'a bit more' : 'done'} for ${d}`, N * 2 / 100);
  if (d >= 91) return hint('Near 100: ÷100, add the gap', `${F(N)} ÷ 100 = ${F(N / 100, 2)}; ${d} is ${100 - d}% under 100, so add ${100 - d}% → ${F(N / 100 * (1 + (100 - d) / 100), 1)}`, N / 100 * (1 + (100 - d) / 100));
  return divNudge(N, d, 'Round the divisor, then nudge');
};
H.div_split = ({ N, p }) => {
  if (p === 25) return hint('÷25 = ×4 ÷ 100', `${R(N)} × 4 = ${R(N * 4)}; ÷ 100 = ${R(N * 4 / 100)}`, N * 4 / 100);
  return divNudge(N, p, 'Round the head-count, then nudge', R);
};
H.div_fuel = ({ km, L }) => {
  if (L >= 9.5 && L <= 10.5) return hint('Divide by 10: move the point', `${F(km)} ÷ 10 = ${F(km / 10, 1)}; ${F(L, 1)} L is ${Math.abs(gap5(L, 10))}% ${L > 10 ? 'over' : 'under'} 10, so the answer shifts ${L > 10 ? 'down' : 'up'} a little`, km / 10);
  return divNudge(km, L, 'Round the litres, then nudge');
};
H.div_small = ({ sack, pack }) => {
  const per = sig(1 / pack, 2), h = per * sack;
  if (pack === 0.25) return hint('Dividing by ¼ is ×4', `${F(sack, 1)} kg ÷ 0.25 = ${F(sack, 1)} × 4 = ${F(sack * 4, 1)} packs`, sack * 4);
  return hint('Packs per kilo first', `1 kg ≈ ${F(per)} packs of ${pack} kg (1 ÷ ${pack}); ${F(sack, 1)} × ${F(per)} ≈ ${F(sig(h, 3))}`, h);
};

// --- percentages ---
const PCT_RULE = { 10: 'Move the point', 20: 'Double 10%', 40: 'Four lots of 10%', 2.5: 'Quarter of 10%', 4: 'Four lots of 1%', 5: '10%, then half', 6: 'Six lots of 1%', 7.5: '10% less a quarter', 8: 'Eight lots of 1%', 9: '10% minus 1%', 11: '10% plus 1%', 12: '10% plus 2%', 12.5: 'One eighth', 14: '10% plus 4%', 15: '10%, then half again', 16: '10% plus 6%', 18: '20% minus 2%', 22: '20% plus 2%', 25: 'A quarter', 30: 'Three lots of 10%', 35: 'Three-and-a-half lots of 10%', 45: 'Half, minus 5%' };
function pctParts(p, N, fm = F){
  const t = N / 10;   // 10% of N
  switch (p){
    case 2.5: return [t / 4, `10% is ${fm(t, 1)}; a quarter of that`];
    case 4: return [N * 0.04, `1% is ${fm(N / 100, 2)}; × 4`];
    case 5: return [t / 2, `10% is ${fm(t, 1)}; half of it`];
    case 6: return [N * 0.06, `1% is ${fm(N / 100, 2)}; × 6`];
    case 7.5: return [t * 0.75, `10% is ${fm(t, 1)}; 10% less a quarter of it`];
    case 8: return [N * 0.08, `1% is ${fm(N / 100, 2)}; × 8`];
    case 9: return [t - N / 100, `10% is ${fm(t, 1)}, minus 1% (${fm(N / 100, 2)})`];
    case 11: return [t + N / 100, `10% is ${fm(t, 1)}, plus 1% (${fm(N / 100, 2)})`];
    case 12: return [t + N / 50, `10% is ${fm(t, 1)}, plus 2% (${fm(N / 50, 2)})`];
    case 12.5: return [N / 8, `half, half, half: ${fm(N / 2, 1)}, ${fm(N / 4, 1)}, ${fm(N / 8, 1)}`];
    case 14: return [t + N * 0.04, `10% is ${fm(t, 1)}, plus 4 × 1% (${fm(N * 0.04, 2)})`];
    case 15: return [t * 1.5, `10% is ${fm(t, 1)}; half of it is ${fm(t / 2, 1)}`];
    case 16: return [t + N * 0.06, `10% is ${fm(t, 1)}, plus 6 × 1% (${fm(N * 0.06, 2)})`];
    case 18: return [2 * t - N / 50, `20% is ${fm(2 * t, 1)}, minus 2% (${fm(N / 50, 2)})`];
    case 22: return [2 * t + N / 50, `20% is ${fm(2 * t, 1)}, plus 2% (${fm(N / 50, 2)})`];
    case 25: return [N / 4, `half of half`];
    case 10: return [t, `shift the point`];
    case 20: return [2 * t, `10% is ${fm(t, 1)}; double it`];
    case 40: return [4 * t, `10% is ${fm(t, 1)}; × 4`];
    case 30: return [3 * t, `10% is ${fm(t, 1)}; × 3`];
    case 35: return [3.5 * t, `10% is ${fm(t, 1)}; × 3, plus half of it`];
    case 45: return [N / 2 - t / 2, `half is ${fm(N / 2, 1)}, minus 5% (${fm(t / 2, 1)})`];
    default: return [N * p / 100, `1% is ${fm(N / 100, 2)}`];
  }
}
H.pct_of = ({ p, N }) => {
  // swap trick when the percent is a clean whole number that makes the sum easier: 8% of 25 = 25% of 8 (only when N is small)
  const N2 = sig(N, 2), [part, how] = pctParts(p, N2);
  return hint(PCT_RULE[p], `${F(N)} ≈ ${F(N2)}: ${how} → ${F(sig(part, 3), 2)}`, part);
};
H.pct_small = ({ p, N }) => {
  const N2 = sig(N, 2), h = N2 * p / 100;
  return hint('1% is ÷ 100', `1% of ${F(N2)} is ${F(N2 / 100, 2)}; ${p}% is ${p} of those ≈ ${F(sig(h, 3), 2)}`, h);
};
H.pct_tip = ({ p, bill }) => {
  const b2 = sig(bill, 2), [part, how] = pctParts(p, b2, R);
  if (p === 10) return hint('Move the point', `${R(bill)} ≈ ${R(b2)}; shift the decimal one place → ${R(b2 / 10)}`, b2 / 10);
  if (p === 20) return hint('Double 10%', `${R(bill)} ≈ ${R(b2)}; 10% is ${R(b2 / 10)}; double it → ${R(b2 / 5)}`, b2 / 5);
  return hint(PCT_RULE[p], `${R(bill)} ≈ ${R(b2)}: ${how} → ${R(sig(part, 3))}`, part);
};

H.pct_off = ({ d, price }) => {
  const p2 = sig(price, 2), [off, how] = pctParts(d, p2, R), pay = p2 - off;
  const rule = d === 25 ? 'Pay three-quarters' : d === 20 ? 'Pay four-fifths' : d === 10 ? 'Pay nine-tenths' : PCT_RULE[d] + ', then subtract';
  const text = d === 25 ? `${R(price)} ≈ ${R(p2)}; ¾ of it: ${R(p2)} − ${R(off)} (a quarter) = ${R(pay)}` : d === 20 ? `${R(price)} ≈ ${R(p2)}; ÷ 5 = ${R(p2 / 5)}, × 4 = ${R(pay)}` : d === 10 ? `${R(price)} ≈ ${R(p2)}; ${R(p2)} − ${R(off)} (move the point) = ${R(pay)}` : `${R(price)} ≈ ${R(p2)}: ${how} → ${R(off)}; ${R(p2)} − ${R(off)} = ${R(pay)}`;
  return hint(rule, text, pay);
};
H.pct_gst = ({ g, base }) => {
  const b2 = sig(base, 2);
  let rule, tax, how;
  if (g === 18){ rule = 'GST 18%: a fifth, less a tenth of it'; tax = b2 / 5 * 0.9; how = `a fifth is ${R(b2 / 5)}, less a tenth of that (${R(b2 / 50)})`; }
  else if (g === 28){ rule = 'GST 28%: a quarter plus a tenth of it'; tax = b2 / 4 * 1.1; how = `a quarter is ${R(b2 / 4)}, plus a tenth of that (${R(b2 / 40)})`; }
  else if (g === 12){ rule = 'GST 12%: 10% plus a fifth of it'; tax = b2 / 10 * 1.2; how = `10% is ${R(b2 / 10)}, plus a fifth of that (${R(b2 / 50)})`; }
  else { rule = 'GST 5%: half of 10%'; tax = b2 / 20; how = `10% is ${R(b2 / 10)}; half of it`; }
  return hint(rule, `${R(base)} ≈ ${R(b2)}; ${how} = ${R(sig(tax, 3))}; total ≈ ${R(sig(b2 + tax, 3))}`, b2 + tax);
};

// --- unit price ---
H.unit_price = ({ price, qty, per }) => {
  const small = per === 'kg' ? 'g' : 'ml', k = 1000 / qty, kf = sig(k, 2), fm = { 250: ['Quarter-kilo: ×4', `${qty} ${small} is ¼ of a ${per}: double, double`], 500: ['Half-kilo: double', `${qty} ${small} is half a ${per}: double it`], 125: ['Eighth-kilo: double three times', `${qty} ${small} is ⅛ of a ${per}: double 3 times (× 8)`], 200: ['Fifth-kilo: ×5', `${qty} ${small} is ⅕ of a ${per}: × 10 ÷ 2`] }[qty];
  if (fm) return hint(fm[0], `${fm[1]}: ${R(price)} × ${F(k)} = ${R(price * k)}`, price * k);
  const h = price * kf;
  return hint('Scale up to the whole unit', `1,000 ÷ ${qty} ≈ ${F(kf)}: ${R(price)} × ${F(kf)} ≈ ${R(sig(h, 3))} per ${per}`, h);
};
H.unit_dozen = ({ price, c }) => {
  const p2 = friendly(price), f = 12 / c;
  const R1 = (rule, how, h) => hint(rule, `${R(price)} ≈ ${R(p2)}; ${how} = ${R(sig(h, 3))}`, h);
  switch (c){
    case 6: return R1('Half a dozen: double', `${R(p2)} × 2`, p2 * 2);
    case 8: return R1('Add half (12 ÷ 8)', `${R(p2)} + half (${R(p2 / 2)})`, p2 * 1.5);
    case 9: return R1('Add a third (12 ÷ 9)', `${R(p2)} + a third (${R(p2 / 3)})`, p2 * 4 / 3);
    case 10: return R1('Add a fifth (12 ÷ 10)', `${R(p2)} + a fifth (${R(p2 / 5)})`, p2 * 1.2);
    case 15: return R1('Four-fifths (12 ÷ 15)', `${R(p2)} ÷ 5 = ${R(p2 / 5)}; × 4`, p2 * 0.8);
    case 18: return R1('Two-thirds (12 ÷ 18)', `${R(p2)} ÷ 3 = ${R(p2 / 3)}; × 2`, p2 * 2 / 3);
    case 20: return R1('Three-fifths (12 ÷ 20)', `${R(p2)} ÷ 5 = ${R(p2 / 5)}; × 3`, p2 * 0.6);
    case 30: return R1('Two-fifths (12 ÷ 30)', `${R(p2)} ÷ 5 = ${R(p2 / 5)}; × 2`, p2 * 0.4);
    case 25: return R1('Half, less 4% (12 ÷ 25)', `half is ${R(p2 / 2)}, less 4%`, p2 * 0.48);
    default: { const e = sig(price / c, 2); return hint('One each, then ×12 = ×10 + ×2', `${R(price)} ÷ ${c} ≈ ${R(e)} each; 10 × ${R(e)} + 2 × ${R(e)} = ${R(sig(e * 12, 3))}`, e * 12); }
  }
};
H.unit_pack = ({ price, w }) => {
  const per = w === 50 ? 2 : 100 / w, k = sig(100 / w, 2), h = price * k;
  if (w === 125 || w === 120) return hint('Near 100: nudge', `${w} g is a bit over 100: ${R(price)} less ${Math.round((w - 100) / w * 100)}% ≈ ${R(sig(price * 100 / w, 3))}`, price * 100 / w);
  return hint('Per 100: scale by 100 ÷ pack', `100 ÷ ${w} ≈ ${F(k)}: ${R(price)} × ${F(k)} ≈ ${R(sig(h, 3))}`, h);
};


// --- time ---
H.time_weeks = ({ d }) => d >= 300
  ? hint('A year is 52 weeks', `${sig(d, 2) === d ? F(d) : F(d) + ' ≈ ' + F(sig(d, 2))} days is ${(sig(d, 2) / 365).toFixed(1)} yr; × 52 ≈ ${F(sig(sig(d, 2) / 365 * 52, 2), 1)} weeks`, sig(d, 2) / 365 * 52)
  : hint('Divide by 7: × 0.14', `1 ÷ 7 ≈ 0.14 (a hair low): ${F(d)} × 0.14 ≈ ${F(sig(d * 0.14, 3), 1)} weeks`, d * 0.14);
H.time_minutes = ({ q }) => hint('Quarter-hours are 15 minutes', `${q} quarter-hours: ${q} × 10 = ${q * 10}, plus half of that (${q * 5}) = ${q * 15}`, q * 15);
H.time_secs = ({ s }) => {
  const s2 = sig(s, 2), h = s2 / 90000 * 1.04;
  return hint('A day is 90,000 s, less 4%', `${F(s)} ≈ ${F(s2)}; ÷ 90,000 = ${F(s2 / 90000, 2)}; add 4% (the day is shorter) ≈ ${F(sig(h, 3), 1)} days`, h);
};
H.time_hours = ({ m }) => {
  if (m < 60){ const t = m / 10, h = sig(t / 6, 2); return hint('Ten minutes is a sixth of an hour', `${m} min = ${F(t, 1)} tens; ${F(t, 1)} ÷ 6 ≈ ${F(h, 2)} h`, h); }
  const m2 = sig(m, 2), h = m2 / 60;
  return hint('Divide by 6, shift the point', `${F(m)} ≈ ${F(m2)}; ÷ 6 = ${F(sig(m2 / 6, 3), 1)}; shift the point once ≈ ${F(sig(h, 3), 2)} h`, h);
};
H.time_days = ({ m1, d1, m2, d2 }) => {
  const mo = m2 - m1, h = mo * 30 + (d2 - d1) + Math.round(mo / 2);
  return hint('30 a month, plus a day per two months', `${mo} months = ${mo} × 30 = ${mo * 30}, + ${Math.round(mo / 2)} for the long months, ${d2 - d1 >= 0 ? '+' : '−'} ${Math.abs(d2 - d1)} days ≈ ${h}`, h);
};
H.time_age = ({ y, mo }) => {
  const h = y * 365 + y / 4 + mo * 30;
  return hint('365 a year, plus a quarter-day each', `${y} × 365 = ${F(y * 365)}; + ${y} ÷ 4 ≈ ${Math.round(y / 4)} leap days; + ${mo} × 30 = ${mo * 30} → ${F(Math.round(h))}`, h);
};
H.time_wage = ({ hh, mm, d, rate }) => {
  const hrs = Math.round((hh + mm / 60) * 4) / 4, r2 = rate < 100 ? nearest(rate, 5) : nearest(rate, 10), h = hrs * d * r2;
  return hint('Total hours first, then × the rate', `${hh} h ${mm} min ≈ ${F(hrs)} h; × ${d} days = ${F(hrs * d)} h; × ${R(r2)}${r2 === rate ? '' : ' (≈ ' + R(rate) + ')'} ≈ ${R(sig(h, 3))}`, h);
};
H.time_tap = ({ f, V }) => divNudge(V, f, 'Round the rate, then nudge');
H.time_pair = ({ a, b }) => {
  const h = a * b / (a + b);
  return hint('Together: product ÷ sum', `${a} × ${b} = ${a * b}; ${a} + ${b} = ${a + b}; ${a * b} ÷ ${a + b} ≈ ${F(sig(h, 3), 2)} h (always under the faster one's ${Math.min(a, b)} h)`, h);
};
H.time_crew = ({ n, days, m }) => {
  const tot = n * days, h = sig(tot / m, 2);
  return hint('People × days stays fixed', `${n} × ${days} = ${tot} worker-days; ÷ ${m} workers ≈ ${F(h, 1)} days`, h);
};

// --- speed and distance ---
H.speed_time = ({ d, s, hrs }) => {
  if (hrs){ const x = divNudge(d, s, 'Round the speed, then nudge'); return hint(x.rule, x.sc + ' h', x.h); }
  if (s >= 48 && s <= 72){
    const g = gap5(s, 60), h = d * (1 - g / 100), why = g ? `${s} is ${Math.abs(g)}% ${g > 0 ? 'faster, so take off' : 'slower, so add'} ${Math.abs(g)}%` : `${s} is about 60, so no change`;
    return hint('At 60 km/h, 1 km takes 1 minute', `${d} km at 60 km/h = ${d} min; ${why} ≈ ${F(Math.round(h))} min`, h);
  }
  const k = sig(60 / s, 2), h = d * k;
  return hint('Minutes per km = 60 ÷ speed', `60 ÷ ${s} ≈ ${F(k)} min per km; ${d} × ${F(k)} ≈ ${F(Math.round(h))} min`, h);
};
H.speed_dist = ({ s, t }) => {
  const tenths = Math.round(t / 6), hrs = tenths / 10, h = s * hrs;
  return hint('6 minutes is a tenth of an hour', `${hm(t)} ≈ ${tenths} × 6 min = ${F(hrs, 1)} h; ${s} × ${F(hrs, 1)} ≈ ${F(Math.round(h))} km`, h);
};
H.speed_pace = ({ d, t }) => {
  const pace = nearest(t / d, 0.5), h = 60 / pace;
  return hint('Pace to speed: 60 ÷ min per km', `${t} ÷ ${F(d, 1)} ≈ ${F(pace, 1)} min per km; 60 ÷ ${F(pace, 1)} ≈ ${F(sig(h, 3), 1)} km/h`, h);
};
H.speed_hours = ({ d, s }) => {
  const x = divNudge(d, s, 'Round the speed, then nudge'); return hint(x.rule, x.sc.replace(/→ ([\d.,]+)$/, '→ $1 h'), x.h);
};
H.speed_avg2 = ({ d, s1, s2 }) => {
  const A = (s1 + s2) / 2, dev = (s1 - s2) ** 2 / 4 / A, h = A - sig(dev, 2);
  return hint('Average dips by (half-gap)² ÷ average', `Plain average ${F(A, 1)}; half the gap is ${F(Math.abs(s1 - s2) / 2, 1)}; its square ÷ ${F(A, 1)} ≈ ${F(sig(dev, 2), 1)}; ${F(A, 1)} − ${F(sig(dev, 2), 1)} ≈ ${F(sig(h, 3), 1)} km/h`, h);
};


// --- area ---
H.area_room = ({ a, b }) => {
  const b1 = Math.round(b * 2) / 2, g = gap5(b, b1), h = a * b1 * (1 + g / 100);
  return hint('Round to half a metre, then nudge', `${F(a)} × ${F(b1, 1)} = ${F(sig(a * b1, 3), 1)}; ${nudgeWords(b, b1)} → ${F(sig(h, 3), 1)} m²`, h);
};
H.area_tiles = ({ a, b, t }) => {
  const per = sig(1 / (t / 100) ** 2, 2), area = sig(a * b, 2), h = per * area;
  return hint('Tiles per square metre first', `${F(100 / t, 2)} tiles along a metre, squared ≈ ${F(per)} a m²; floor ≈ ${F(area, 1)} m²; ${F(per)} × ${F(area, 1)} ≈ ${F(sig(h, 3), 0)}`, h);
};
H.area_circle = ({ rad }) => {
  const sq = rad * rad;
  if (rad % 7 === 0){ const h = sq * 22 / 7; return hint('π ≈ 22/7 (radius a multiple of 7)', `${rad} = 7 × ${rad / 7}, so ${rad}² × 22 ÷ 7 = ${F(sq / 7)} × 22 = ${F(h)} m²`, h); }
  const h = sq * 3 * 1.05;
  return hint('π ≈ 3, then nudge up 5%', `${F(rad, 1)}² = ${F(sig(sq, 3), 1)}; × 3 = ${F(sig(sq * 3, 3), 0)}; add 5% → ${F(sig(h, 3), 0)} m²`, h);
};

// --- conversions ---
H.conv_miles_km = ({ m }) => m % 5 === 0
  ? hint('Fibonacci: 5 miles ≈ 8 km', `${m} miles is ${m / 5} lots of 5: ${m / 5} × 8 = ${F(m / 5 * 8)} km`, m / 5 * 8)
  : hint('Miles × 8 ÷ 5 (that is × 1.6)', `${F(m, 1)} × 8 = ${F(m * 8, 1)}; ÷ 5 = ${F(m * 1.6, 1)} km`, m * 1.6);
H.conv_km_miles = ({ km }) => km % 8 === 0
  ? hint('Fibonacci: 8 km ≈ 5 miles', `${km} km is ${km / 8} lots of 8: ${km / 8} × 5 = ${F(km / 8 * 5)} miles`, km / 8 * 5)
  : hint('Six-tenths, plus a little', `${F(km, 1)} × 0.6 = ${F(km * 0.6, 1)}; add 5% of that (${F(km * 0.03, 1)}) ≈ ${F(km * 0.63, 1)} miles`, km * 0.63);
H.conv_c_f = ({ c }) => {
  const dbl = 2 * c + 30;
  if (c >= 30){ const n = Math.round((c - 10) / 5); return hint('Double and add 30 (then nudge)', `${F(c, 1)} × 2 = ${F(2 * c, 1)}; + 30 = ${F(dbl, 1)}; nudge down 1 per 5° above 10: − ${n} ≈ ${F(dbl - n, 1)} °F`, dbl - n); }
  return hint('Double and add 30', `${F(c, 1)} × 2 = ${F(2 * c, 1)}; + 30 = ${F(dbl, 1)} °F (a little ${c > 10 ? 'high' : 'low'})`, dbl);
};
H.conv_f_c = ({ f }) => {
  const x = (f - 30) / 2;
  if (f >= 85){ const n = Math.round(x / 10); return hint('Subtract 30, halve (then nudge)', `${F(f, 1)} − 30 = ${F(f - 30, 1)}; half = ${F(x, 1)}; add a tenth (${n}) ≈ ${F(x + n, 1)} °C`, x + n); }
  return hint('Subtract 30, halve', `${F(f, 1)} − 30 = ${F(f - 30, 1)}; half ≈ ${F(x, 1)} °C (a touch low)`, x);
};
H.conv_kg_lb = ({ kg }) => {
  const h = sig(2.2 * kg, 2);
  return hint('Double plus 10%', `${F(kg, 1)} × 2 = ${F(2 * kg, 1)}; + 10% (${F(0.2 * kg, 1)}) ≈ ${F(h, 1)} lb`, h);
};
H.conv_lb_kg = ({ lb }) => {
  const h = sig(0.45 * lb, 2);
  return hint('Half, minus a tenth', `Half of ${F(lb, 1)} = ${F(lb / 2, 1)}; − 10% of that (${F(lb / 20, 1)}) ≈ ${F(h, 1)} kg`, h);
};
H.conv_height = ({ ft, inch }) => {
  const h = ft * 30 + inch * 2.5;
  return hint('Foot ≈ 30 cm, inch ≈ 2.5 cm', `${ft} × 30 = ${ft * 30}; ${inch} × 2.5 = ${F(inch * 2.5, 1)}; total ≈ ${F(h, 1)} cm`, h);
};
H.conv_glasses = ({ L, ml }) => {
  const per = sig(1000 / ml, 2), L2 = sig(L, 2), h = per * L2;
  return hint('Glasses per litre first', `1 L = 1,000 ml; 1,000 ÷ ${ml} ≈ ${F(per)} glasses a litre; × ${F(L2, 2)} ≈ ${F(sig(h, 2), 1)}`, h);
};
H.conv_speed = ({ v, dir }) => dir
  ? hint('Times 4, less a tenth', `${F(v, 1)} × 4 = ${F(v * 4, 1)}; − 10% (${F(v * 0.4, 1)}) ≈ ${F(sig(v * 3.6, 2), 1)} km/h`, sig(v * 3.6, 2))
  : hint('Divide by 4, add a tenth', `${F(v, 1)} ÷ 4 = ${F(v / 4, 2)}; + 10% (${F(v / 40, 2)}) ≈ ${F(sig(v / 4 * 1.1, 2), 1)} m/s`, sig(v / 4 * 1.1, 2));

// --- squares and roots ---
H.root_sqrt = ({ N }) => {
  const s = Math.sqrt(N), dp = N < 10, k = dp ? Math.round(s * 10) / 10 : s >= 100 ? sig(s, 2) : Math.round(s), x = (N - k * k) / (2 * k), h = k + x;
  return hint('Nearest square, then gap ÷ (2 × root)', `${F(k, 1)}² = ${F(k * k, 2)}; gap ${N < k * k ? '−' : ''}${F(Math.abs(N - k * k), 2)} ÷ ${F(2 * k, 1)} = ${x < 0 ? '−' : ''}${F(Math.abs(x), 2)}; √${F(N, 2)} ≈ ${F(h, dp ? 3 : 1)}`, h);
};
H.root_sq = ({ n }) => {
  const dec = !Number.isInteger(n);
  if (!dec && n % 10 === 5){ const t = (n - 5) / 10; return hint('Ends in 5: t × (t+1), then 25', `${n}²: ${t} × ${t + 1} = ${t * (t + 1)}, then tack on 25 = ${F(n * n)}`, n * n); }
  const c = dec ? Math.round(n) : nearest(n, 10), d = Math.round((n - c) * 10) / 10, ad = Math.abs(d), sg = d > 0 ? '+' : '−';
  if (ad >= (dec ? 0.35 : 4)) return hint('Square near a ten: c² ± 2cd + d²', `(${c} ${sg} ${F(ad, 1)})² = ${F(c * c)} ${sg} ${F(2 * c * ad, 1)} + ${F(ad * ad, 2)} = ${F(n * n, 2)}`, n * n);
  const h = c * c + 2 * c * d;
  return hint('Square near a ten: c² ± 2cd', `${F(n, 1)} = ${c} ${sg} ${F(ad, 1)}: ${F(c * c)} ${sg} ${F(2 * c * ad, 1)} = ${F(h, 1)}; d² (${F(ad * ad, 2)}) is tiny, so ≈ ${F(h, dec ? 2 : 0)}`, h);
};

// --- interest and growth ---
H.growth_simple = ({ P, rate, t }) => {
  const P2 = sig(P, 2), tot = rate * t, h = P2 * tot / 100;
  if (rate === 10) return hint('10% is moving the point', `10% of ${R(P2)}${P2 === P ? '' : ' (≈ ' + R(P) + ')'} = ${R(P2 / 10)} a year; × ${t} years = ${R(sig(h, 3))}`, h);
  return hint('Rate × years = total percent', `${rate} × ${t} = ${F(tot, 1)}% in all; ${F(tot, 1)}% of ${R(P2)}${P2 === P ? '' : ' (≈ ' + R(P) + ')'} ≈ ${R(sig(h, 3))}`, h);
};
// 72 ÷ rate years per doubling: count whole doublings from the nearest one, then correct for the years left over (or short)
function stepsOf72(P, rate, t){
  const per = 72 / rate, k = Math.round(t / per), rem = t - k * per, f = 1 + Math.abs(rem) * rate / 100, h = P * 2 ** k * (rem >= 0 ? f : 1 / f);
  const lead = `Doubles every ${F(per, 1)} yrs: ${k} doubling${k === 1 ? '' : 's'} = × ${2 ** k}`;
  const tail = Math.abs(rem) < 0.05 ? '' : rem > 0 ? `; ${F(rem, 1)} yrs more adds ≈ ${F(rem * rate, 0)}%` : `; ${F(-rem, 1)} yrs too many, so ÷ ${F(f, 2)}`;
  return { h, text: `${lead}${tail} → ${R(sig(h, 2))}` };
}
H.growth_compound = ({ P, rate, t }) => {
  const x = rate / 100;
  if (t * rate >= 36 && Math.round(t * rate / 72) >= 1){ const o = stepsOf72(P, rate, t); return hint('Rule of 72 in steps', o.text, o.h); }
  const extra = t * (t - 1) / 2 * x * x, h = P * (1 + t * x + extra);
  return hint('Simple interest + a little extra', `Simple: ${t} × ${rate}% = ${F(t * rate)}%; compounding adds ≈ ${F(extra * 100, 1)}% (rate² × ${F(t * (t - 1) / 2)}) → × ${F(1 + t * x + extra, 2)} = ${R(sig(h, 3))}`, h);
};
H.growth_infl = ({ P, rate, t }) => {
  if (Math.round(t * rate / 72) >= 1){ const o = stepsOf72(P, rate, t); return hint('Prices double every 72 ÷ rate years', o.text, o.h); }
  const h = P * (1 + t * rate / 100 * 1.05);
  return hint('Rate × years, a bit extra', `${t} yrs × ${rate}% = ${t * rate}%; add a twentieth of that for compounding → ${R(sig(h, 2))}`, h);
};
H.growth_double = ({ rate }) => rate <= 6
  ? hint('Rule of 70 for small rates', `70 ÷ ${rate} = ${F(70 / rate, 1)} years`, 70 / rate)
  : hint('Rule of 72', `72 ÷ ${rate} = ${F(72 / rate, 1)} years`, 72 / rate);


// --- fractions and ratios ---
H.ratio_recipe = ({ x, n, m }) => {
  const per = sig(x / n, 2), h = per * m;
  return hint('Find one portion, then multiply', `${x} ÷ ${n} ≈ ${F(per, 1)} each; × ${m} ≈ ${F(sig(h, 3), 0)}`, h);
};
H.ratio_mix = ({ a, b, x }) => {
  const k = sig(b / a, 2), h = x * k;
  return hint('Scale the ratio', `${b} ÷ ${a} ≈ ${F(k)} parts for each part; ${F(x, 1)} × ${F(k)} ≈ ${F(sig(h, 3), 1)} L`, h);
};
H.ratio_share = ({ T0, parts, big }) => {
  const sum = parts.reduce((x, y) => x + y, 0), per = sig(T0 / sum, 2), h = per * big;
  return hint('Value of one part', `${parts.join(' + ')} = ${sum} parts; ${R(T0)} ÷ ${sum} ≈ ${R(per)} a part; × ${big} ≈ ${R(sig(h, 3))}`, h);
};
H.ratio_frac = ({ n, d, N }) => {
  const N2 = sig(N, 2);
  if (n === d - 1) return hint('Take one part away', `${F(N)} ≈ ${F(N2)}; 1/${d} is ${F(sig(N2 / d, 3))}; whole minus that ≈ ${F(sig(N2 - N2 / d, 3))}`, N2 - N2 / d);
  return hint('One part first, then × the top', `${F(N)} ≈ ${F(N2)}; 1/${d} is ${F(sig(N2 / d, 3))}; × ${n} ≈ ${F(sig(N2 * n / d, 3))}`, N2 * n / d);
};
H.ratio_mixed = ({ w, n, d, p }) => {
  const p2 = sig(p, 2), h = (w + n / d) * p2;
  return hint('Whole part + fraction part', `${R(p)} ≈ ${R(p2)}; ${w} × ${R(p2)} = ${R(w * p2)}, plus ${n}/${d} of it ≈ ${R(sig(p2 * n / d, 2))}; total ≈ ${R(sig(h, 3))}`, h);
};

// --- averages and rates ---
H.avg_marks = ({ marks }) => {
  const n = marks.length, mean = sum(marks) / n, bs = [60, 70, 80].reduce((b, c) => Math.abs(mean - c) < Math.abs(mean - b) ? c : b);
  const offs = marks.map(m => m - bs), so = offs.reduce((x, y) => x + y, 0), sg = v => (v >= 0 ? '+' : '−') + F(Math.abs(v), 1);
  return hint('Average the gaps from a base', `Base ${bs}: gaps ${offs.map(o => (o >= 0 ? '+' : '−') + Math.abs(o)).join(' ')} = ${sg(so)}; ÷ ${n} = ${sg(so / n)} → ${F(bs + so / n, 1)}`, bs + so / n);
};
const sum = xs => xs.reduce((x, y) => x + y, 0);
H.avg_runrate = ({ runs, ov }) => { const x = divNudge(runs, ov, 'Round the overs, then nudge'); return hint(x.rule, x.sc, x.h); };
H.avg_strike = ({ runs, balls }) => {
  const k = sig(100 / balls, 2), h = runs * k;
  return hint('Strike rate = runs per 100 balls', `100 ÷ ${balls} ≈ ${F(k)}; ${runs} × ${F(k)} ≈ ${F(Math.round(h))}`, h);
};
H.avg_req = ({ target, got, done }) => {
  const need = target - got, n5 = nearest(need, 5), left = 20 - done, h = n5 / left;
  return hint('Runs needed ÷ overs left', `${target} − ${got} = ${need} ≈ ${n5}; 20 − ${done} = ${left} overs; ${n5} ÷ ${left} ≈ ${F(h, 1)}`, h);
};
H.avg_price = ({ q1, p1, q2, p2 }) => {
  const w = Math.round(q2 / (q1 + q2) * 10) / 10, h = p1 + (p2 - p1) * w;
  return hint('Start low, move by the dearer share', `${F(q2)} of ${F(q1 + q2)} kg is ${F(q2 / (q1 + q2), 2)}${F(q2 / (q1 + q2), 2) === F(w, 1) ? '' : ' ≈ ' + F(w, 1)} of the total; ${p1} + ${p2 - p1} × ${F(w, 1)} ≈ ${R(sig(h, 3))}`, h);
};

// --- percent change ---
H.chg_rise = ({ a, b }) => {
  const diff = b - a, a2 = sig(a, 2), h = diff / a2 * 100;
  return hint('Change ÷ the old figure', `${R(b)} − ${R(a)} = ${R(diff)}; ÷ ${R(a2)} (≈ old) ≈ ${F(sig(h / 100, 2), 3)} → ${F(sig(h, 3), 1)}%`, h);
};
H.chg_disc2 = ({ price, d1, d2 }) => {
  const p2 = sig(price, 2), tot = d1 + d2 - d1 * d2 / 100, h = p2 * (1 - tot / 100);
  return hint('Discounts multiply, they do not add', `${R(price)} ≈ ${R(p2)}; ${d1} + ${d2} − ${F(d1 * d2 / 100, 1)} = ${F(tot, 1)}% off in all (not ${d1 + d2}%) → ${R(sig(h, 3))}`, h);
};
H.chg_marks = ({ got, tot }) => {
  const k = sig(100 / tot, 2), h = got * k;
  return hint('Scale the total up to 100', `100 ÷ ${tot} ≈ ${F(k)}; ${got} × ${F(k)} ≈ ${F(sig(h, 3), 1)}%`, h);
};
H.chg_drop = ({ a, b }) => {
  const drop = a - b, a2 = sig(a, 2), h = drop / a2 * 100;
  return hint('Fall ÷ where it started', `${F(a)} − ${F(b)} = ${F(drop)}; ÷ ${F(a2)} ≈ ${F(sig(h / 100, 3), 3)} → ${F(sig(h, 3), 1)}%`, h);
};
H.chg_gstback = ({ total, g }) => {
  const t2 = sig(total, 2), f = { 5: 0.95, 12: 0.9, 18: 0.85, 28: 0.78 }[g], h = t2 * f, how = { 5: 'take off 5%', 12: 'take off 10%', 18: 'take off 15%', 28: 'take off 22%' }[g];
  return hint(`Remove ${g}%: ÷ ${F(1 + g / 100, 2)} ≈ × ${F(f, 2)}`, `${R(total)} ≈ ${R(t2)}; × ${F(f, 2)} (${how}) ≈ ${R(sig(h, 3))}`, h);
};


// --- bills and shopping ---
H.bill_basket = ({ ps }) => {
  const rs = ps.map(p => nearest(p, 5)), h = sum(rs);
  return hint('Round each to ₹5, errors cancel', `${rs.map(x => '₹' + x).join(' + ')} = ${R(h)}`, h);
};
H.bill_split = ({ bill, t, n }) => {
  const b2 = sig(bill, 2), svc = b2 * t / 100, tot = b2 + svc, h = sig(tot / n, 3);
  const how = t === 10 ? 'move the point' : t === 5 ? '10%, then half' : '10% plus a quarter of it';
  return hint('Round, add service, then split', `${R(bill)} ≈ ${R(b2)}; ${t}% = ${R(svc)} (${how}); ${R(sig(tot, 3))} ÷ ${n} ≈ ${R(h)}`, h);
};
H.bill_elec = ({ s1, s2, s3, u }) => {
  const u2 = nearest(u, 10), h = (100 * s1 + 100 * s2 + (u2 - 200) * s3) / 100;
  return hint('Price it slab by slab', `100 × ${R(s1 / 100)} = ${R(s1)}; 100 × ${R(s2 / 100)} = ${R(s2)}; ${u2 - 200} × ${R(s3 / 100)} ≈ ${R((u2 - 200) * s3 / 100)} → ≈ ${R(sig(h, 3))}`, h);
};
H.bill_emi = ({ P, rate, yrs }) => {
  const n = yrs * 12, base = P / n, intr = P / 2 * rate / 100 / 12, h = base + intr;
  return hint('EMI ≈ principal ÷ months + interest on half', `${R(P)} ÷ ${n} = ${R(sig(base, 3))}; half the loan ${R(P / 2)} × ${rate}% ÷ 12 = ${R(sig(intr, 3))}; total ≈ ${R(sig(h, 3))}`, h);
};
H.bill_fuel = ({ km, kml, price }) => {
  const L = sig(km / kml, 2), g = gap5(price, 100), h = L * 100 * (1 + g / 100);
  return hint('Litres first, × ₹100, then nudge', `${km} ÷ ${F(kml, 1)} ≈ ${F(L)} L; × ₹100 = ${R(L * 100)}; ${nudgeWords(price, 100, R)} → ${R(sig(h, 3))}`, h);
};
H.bill_data = ({ price, gb, days }) => {
  const tot = gb * days, x = divNudge(price, tot, 'Total data first, then divide', R);
  return hint(x.rule, `${F(gb, 1)} × ${days} = ${F(tot, 1)} GB; ${x.sc}`, x.h);
};

// --- big numbers and chance ---
H.big_pop = ({ x, p }) => {
  const x2 = sig(x, 2), r = x2 * p / 100, h = r * 1e5;
  return hint('Stay in lakhs, then × 1,00,000', `${F(x, 1)} ≈ ${F(x2)} lakh; ${p}% of it = ${F(sig(r, 3), 2)} lakh = ${F(sig(h, 3))}`, h);
};
H.big_secs = ({ d }) => {
  const d2 = sig(d, 2), h = d2 * 86000;
  return hint('A day ≈ 1 lakh seconds, less 14%', `${d2 === d ? d : d + ' ≈ ' + d2} days × 1,00,000 = ${F(d2 * 1e5)}; − 14% ≈ ${F(sig(h, 3))} s`, h);
};
H.big_pow2 = ({ n }) => {
  const k = Math.floor(n / 10), j = n % 10, base = 2 ** j * 1000 ** k, h = k >= 2 ? base * (1 + 0.02 * k) : base;
  return hint('2^10 ≈ 1,000', `2^${n} = ${j ? `2^${10 * k} × 2^${j}` : `(2^10)^${k}`} ≈ 1,000^${k}${j ? ' × ' + 2 ** j : ''} = ${F(base)}${k >= 2 ? `; ${k} tens of twos is ${F(2.4 * k, 1)}% more, so add ${2 * k}% ≈ ${F(sig(h, 3))}` : ' (the true value is 2.4% more)'}`, h);
};
H.big_lakhcr = ({ C, L }) => {
  const x = divNudge(C * 100, L, 'Crore = 100 lakh', F);
  return hint('Crore = 100 lakh', `${C} Cr = ${F(C * 100)} lakh; ${x.sc.replace(/→ ([\d,.]+)$/, (m, v) => '→ ' + R(parseFloat(v.replace(/,/g, ''))))}`, x.h);
};
H.big_expect = ({ N, num, den }) => {
  const N2 = sig(N, 2);
  if (den === 1000){ const h = N2 * num / 1000; return hint('1% first, then scale', `${F(N)} ≈ ${F(N2)}; 1% is ${F(N2 / 100, 1)}; × ${num / 10} ≈ ${F(sig(h, 3), 1)}`, h); }
  if (den === 6){ const h = N2 / 6; return hint('A sixth ≈ 17%', `${F(N)} ≈ ${F(N2)}; ${F(N2)} × 0.17 ≈ ${F(sig(N2 * 0.17, 3))}`, N2 * 0.17); }
  if (den === 12){ const h = N2 / 10 * (1 - 1 / 6); return hint('A twelfth: ÷ 10, less a sixth', `${F(N)} ≈ ${F(N2)}; ÷ 10 = ${F(N2 / 10, 1)}; less a sixth of it ≈ ${F(sig(h, 3), 1)}`, h); }
  if (den === 20) return hint('A twentieth is 5%', `${F(N)} ≈ ${F(N2)}; 10% is ${F(N2 / 10, 1)}; half of it ≈ ${F(sig(N2 / 20, 3), 1)}`, N2 / 20);
  if (den === 50) return hint('A fiftieth is 2%', `${F(N)} ≈ ${F(N2)}; 1% is ${F(N2 / 100, 1)}; double it ≈ ${F(sig(N2 / 50, 3), 1)}`, N2 / 50);
  const h = N2 / 40 * 1.1;
  return hint('÷ 36 ≈ ÷ 40, plus 10%', `${F(N)} ≈ ${F(N2)}; ÷ 40 = ${F(N2 / 40, 1)}; + 10% ≈ ${F(sig(h, 3), 1)}`, h);
};
H.big_cal = ({ kcal, per, m }) => {
  if (per === 100){ const m2 = sig(m, 2), h = kcal * m2 / 100; return hint('Per 100: count the hundreds', `${m2 === m ? m : m + ' ≈ ' + m2} g is ${F(m2 / 100, 2)} lots of 100; × ${kcal} ≈ ${F(sig(h, 3), 0)} kcal`, h); }
  const r = sig(kcal / per, 2), h = r * m;
  return hint('Rate per unit first, then × amount', `${kcal} ÷ ${per} ≈ ${F(r)} kcal each; × ${m} ≈ ${F(sig(h, 3), 0)}`, h);
};

// --- geometry ---
H.geo_perimeter = ({ a, b }) => {
  const s = Math.round(a + b);
  return hint('Add two sides, then double', `${F(a, 1)} + ${F(b, 1)} = ${F(a + b, 1)} ≈ ${s}; doubled = ${2 * s} m`, 2 * s);
};
H.geo_tank = ({ a, b, c }) => {
  const ab = sig(a * b, 2), v = sig(ab * c, 3);
  return hint('1 m³ = 1,000 L', `${F(a, 1)} × ${F(b, 1)} ≈ ${F(ab)} m²; × ${F(c, 1)} ≈ ${F(v)} m³ = ${F(v * 1000)} L`, v * 1000);
};
H.geo_drum = ({ d, H: Ht }) => {
  const d2 = sig(d * d, 2), base = d2 * 0.75 * 1.05, h = base * sig(Ht, 2) / 1000;
  return hint('Circle ≈ ¾ of its square, + 5%', `${d}² ≈ ${F(d2)}; ¾ = ${F(d2 * 0.75)}, +5% ≈ ${F(sig(base, 3))} cm²; × ${F(sig(Ht, 2))} ÷ 1,000 ≈ ${F(sig(h, 3), 1)} L`, h);
};
H.geo_wheel = ({ d, n }) => {
  const n2 = sig(n, 2);
  if (d % 7 === 0){ const h = d * 22 / 7 * n2 / 100; return hint('π ≈ 22/7 (diameter a multiple of 7)', `${d} × 22 ÷ 7 = ${F(d * 22 / 7)} cm a turn; × ${F(n2)} = ${F(d * 22 / 7 * n2)} cm ≈ ${F(sig(h, 3), 1)} m`, h); }
  const h = d * 3.15 * n2 / 100;
  return hint('π ≈ 3, then nudge up 5%', `${d} × 3 = ${3 * d}, +5% ≈ ${F(d * 3.15, 1)} cm a turn; × ${F(n2)} ≈ ${F(sig(h * 100, 3))} cm ≈ ${F(sig(h, 3), 1)} m`, h);
};
H.geo_pyth = ({ a, b }) => {
  const hi = Math.max(a, b), lo = Math.min(a, b), q = lo / hi, S = a * a + b * b;
  if (q >= 0.7 && q <= 0.8) return hint('3-4-5 shape: 1¼ × the long side', `${F(lo, 1)} : ${F(hi, 1)} is near 3 : 4, so ≈ ${F(hi, 1)} × 1.25 = ${F(hi * 1.25, 1)} m`, hi * 1.25);
  if (q >= 0.92) return hint('Near-equal sides: × 1.4', `Both about ${F((a + b) / 2, 1)}; × 1.41 (square's diagonal) ≈ ${F((a + b) / 2 * 1.41, 1)} m`, (a + b) / 2 * 1.41);
  if (q >= 0.36 && q <= 0.46) return hint('5-12-13 shape: 1.08 × the long side', `${F(lo, 1)} : ${F(hi, 1)} is near 5 : 12, so ≈ ${F(hi, 1)} × 1.08 = ${F(hi * 1.08, 1)} m`, hi * 1.08);
  if (q < 0.3){ const h = hi + lo * lo / (2 * hi); return hint('Long side + short² ÷ (2 × long)', `${F(lo, 1)}² = ${F(lo * lo, 1)}; ÷ ${F(2 * hi, 1)} = ${F(lo * lo / (2 * hi), 2)}; ${F(hi, 1)} + that ≈ ${F(h, 1)} m`, h); }
  const k = Math.round(Math.sqrt(S)), h = k + (S - k * k) / (2 * k);
  return hint('Square, add, then the nearest root', `${F(a, 1)}² + ${F(b, 1)}² ≈ ${F(S, 1)}; ${k}² = ${k * k}; gap ÷ ${2 * k} ≈ ${(S - k * k) < 0 ? '−' : ''}${F(Math.abs(S - k * k) / (2 * k), 2)} → ${F(h, 1)} m`, h);
};

//HINTS-END
for (const id of Object.keys(H)){ const gen = T[id]; T[id] = r => { const g = gen(r); const x = H[id](g.a); return { ...g, ...x, sc: x.sc.replace(/(₹?[\d,.]+) ≈ \1(?![\d,.])(; |: )/, '') }; }; }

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
  return { fam: famId, tpl, text: g.text, ans: g.ans, a: g.a, u: g.u || {}, rule: g.rule, sc: g.sc, h: g.h, lo: rg.lo, hi: rg.hi, ticks: rg.ticks };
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
