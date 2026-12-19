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
// How a true or guessed value is shown: whole rupees above a lakh, otherwise a few decimals as the size needs.
function fmtVal(v){
  const a = Math.abs(v);
  return fmtNum(v, a >= 1e5 ? 0 : a >= 1 ? 2 : a >= 0.1 ? 3 : 4);
}
const R = n => '₹' + fmtNum(n);
// short labels for the slider ticks: 25,000 / 1L / 2.5L / 1Cr
function fmtTick(v){
  if (v >= 1e7) return fmtNum(v / 1e7, 2) + 'Cr';
  if (v >= 1e5) return fmtNum(v / 1e5, 2) + 'L';
  return fmtNum(v, v < 1 ? 3 : 2);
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

const PCT_HINT = {
  2.5: 'a quarter of 10%', 5: 'half of 10%', 7.5: 'three-quarters of 10%', 10: '10%', 12: '10% plus 2%',
  12.5: '10% plus a quarter of it', 15: '10% plus half of it', 18: '20% minus 2%', 20: 'double 10%', 25: 'a quarter',
  28: '30% minus 2%', 30: '3 × 10%', 35: '3 × 10% plus half of 10%', 40: '4 × 10%', 45: 'half, minus 5%',
};
// "7.5% of 1,840 ≈ 7.5% of 1,800 = 135 (10% is 180; 7.5% is three-quarters of 10%)"
function pctShort(p, N, fmt, label){
  const n2 = sig(N, 2), part = n2 * p / 100;
  return `${label || p + '%'} of ${fmt(N)} ≈ ${p}% of ${fmt(n2)} = ${fmt(sig(part, 3))} (10% is ${fmt(n2 / 10)}; ${p}% is ${PCT_HINT[p]})`;
}

// ---------- the templates ----------
// Each template: (r) => { text, ans, a (the raw numbers), u: {pre, suf} unit shown with the answer, sc: the mental shortcut }
const UNIT_RS = { pre: '₹', suf: '' };
const T = {};

// --- multiplication ---
T.mul2 = r => {
  const a = r.intNot(13, 97, 10), b = r.intNot(13, 97, 10), ea = easyRound(a), eb = easyRound(b);
  return { text: `${a} × ${b}`, ans: a * b, a: { a, b }, u: {}, sc: `${a} × ${b} ≈ ${ea} × ${eb} = ${fmtNum(ea * eb)}` };
};
T.mul_money = r => {
  const item = r.pick([['notebooks', 35, 185, 5], ['chairs', 650, 2400, 50], ['t-shirts', 299, 899, 10], ['LED bulbs', 80, 180, 5], ['books', 150, 650, 10], ['cricket balls', 120, 480, 10]]);
  const price = nearest(r.int(item[1], item[2]), item[3]), qty = r.int(6, 48), ep = easyRound(price), eq = easyRound(qty);
  return { text: `${qty} ${item[0]} at ${R(price)} each. Total cost?`, ans: qty * price, a: { qty, price }, u: UNIT_RS,
    sc: `${qty} × ${R(price)} ≈ ${eq} × ${R(ep)} = ${R(eq * ep)}` };
};
T.mul_big = r => {
  const a = r.intNot(120, 980, 10), b = r.intNot(12, 48, 10), ea = easyRound(a), eb = easyRound(b);
  return { text: `${a} × ${b}`, ans: a * b, a: { a, b }, u: {}, sc: `${a} × ${b} ≈ ${fmtNum(ea)} × ${eb} = ${fmtNum(ea * eb)}` };
};

// --- division ---
function divShort(N, d, fmt){
  // keep the divisor; round the quotient to 2 significant figures so the hint stays close
  const q0 = N / d, mag = Math.pow(10, Math.max(0, Math.floor(Math.log10(q0)) - 1)), q = Math.max(1, Math.round(q0 / mag) * mag);
  return `${fmt(N)} ÷ ${d} ≈ ${fmt(q * d)} ÷ ${d} = ${fmtNum(q)}`;
}
T.div = r => {
  const d = r.intNot(21, 97, 10), q = r.int(15, 240), N = d * q + r.int(1, d - 1);
  return { text: `${fmtNum(N)} ÷ ${d}`, ans: N / d, a: { N, d }, u: {}, sc: divShort(N, d, fmtNum) };
};
T.div_split = r => {
  const p = r.int(6, 45), per = r.int(60, 2500), N = Math.round(per * p / 10) * 10 + 10 * r.int(0, 3);
  return { text: `A bill of ${R(N)} is split equally among ${p} people. How much each?`, ans: N / p, a: { N, p }, u: UNIT_RS, sc: divShort(N, p, R) };
};
T.div_fuel = r => {
  const kml = r.int(10, 24), km = r.int(150, 950), L = Math.max(8, Math.round(km / kml));
  return { text: `A car covers ${km} km on ${L} litres of petrol. Kilometres per litre?`, ans: km / L, a: { km, L }, u: { suf: ' km/L' }, sc: divShort(km, L, fmtNum) };
};

// --- percentages ---
T.pct_of = r => {
  const p = r.pick([2.5, 5, 7.5, 12, 12.5, 15, 18, 25, 30, 35, 45]), N = r.intNot(250, 9500, 10);
  return { text: `${p}% of ${fmtNum(N)}`, ans: N * p / 100, a: { p, N }, u: {}, sc: pctShort(p, N, fmtNum) };
};
T.pct_tip = r => {
  const p = r.pick([5, 10, 15, 15, 20]), bill = r.int(31, 479) * 10;
  return { text: `A ${p}% tip on a bill of ${R(bill)}. How much is the tip?`, ans: bill * p / 100, a: { p, bill }, u: UNIT_RS, sc: pctShort(p, bill, R, `${p}% tip`) };
};
T.pct_off = r => {
  const d = r.pick([10, 12, 15, 20, 25, 30, 35, 40, 45]), price = r.int(4, 400) * 100 - r.pick([1, 1, 51]);
  const p2 = nearest(price, price >= 1000 ? 100 : 10), off = p2 * d / 100;
  return { text: `${d}% off ${R(price)}. What do you pay?`, ans: price * (100 - d) / 100, a: { d, price }, u: UNIT_RS,
    sc: `${R(price)} ≈ ${R(p2)}; ${d}% of that is ${R(off)} (${PCT_HINT[d]}); ${R(p2)} − ${R(off)} = ${R(p2 - off)}` };
};
T.pct_gst = r => {
  const g = r.pick([5, 12, 18, 18, 28]), base = r.int(10, 400) * 50, b2 = sig(base, 2), tax = b2 * g / 100;
  return { text: `${R(base)} plus ${g}% GST. What is the total bill?`, ans: base * (100 + g) / 100, a: { g, base }, u: UNIT_RS,
    sc: `${g}% GST on about ${R(b2)} is ${R(sig(tax, 3))} (${PCT_HINT[g]}); ${R(b2)} + ${R(sig(tax, 3))} = ${R(b2 + sig(tax, 3))}` };
};

// --- unit price ---
const UNIT_ITEMS = [
  ['rice', 'kg', 45, 110], ['toor dal', 'kg', 95, 170], ['sugar', 'kg', 42, 56], ['atta', 'kg', 36, 62], ['paneer', 'kg', 320, 460],
  ['almonds', 'kg', 700, 1100], ['tea', 'kg', 380, 900], ['ghee', 'litre', 560, 900], ['milk', 'litre', 54, 80], ['cooking oil', 'litre', 120, 200],
];
T.unit_price = r => {
  const it = r.pick(UNIT_ITEMS), per = r.int(it[2], it[3]);
  let qty, price;
  do { qty = r.pick([150, 200, 250, 300, 400, 450, 600, 750]); price = Math.round(per * qty / 1000); } while (price < 20);
  const small = it[1] === 'kg' ? 'g' : 'ml', k = 1000 / qty;
  return { text: `${R(price)} for ${qty} ${small} of ${it[0]}. Price per ${it[1]}?`, ans: price * 1000 / qty, a: { price, qty, per: it[1] }, u: { pre: '₹', suf: ' / ' + it[1] },
    sc: `${qty} ${small} is ${fmtNum(qty / 1000)} ${it[1]}, so scale up by ${fmtNum(k)}: ${R(price)} × ${fmtNum(k)} ≈ ${R(sig(price * k, 3))}` };
};
T.unit_dozen = r => {
  const it = r.pick([['eggs', 5.5, 9], ['bananas', 3.5, 8], ['oranges', 6, 14], ['lemons', 3, 9], ['mangoes', 9, 25]]);
  const c = r.pick([5, 6, 7, 8, 9, 10, 14, 15, 18, 20, 25, 30]), price = Math.max(10, Math.round(c * (it[1] + r.f() * (it[2] - it[1]))));
  const each = price / c;
  return { text: `${R(price)} for ${c} ${it[0]}. Price per dozen?`, ans: price * 12 / c, a: { price, c }, u: { pre: '₹', suf: ' / dozen' },
    sc: `${R(price)} ÷ ${c} ≈ ${R(sig(each, 2))} each; × 12 ≈ ${R(sig(each, 2) * 12)} (10 × ${R(sig(each, 2))} + 2 × ${R(sig(each, 2))})` };
};

// --- time ---
T.time_weeks = r => {
  const d = r.intNot(90, 950, 7), k = Math.round(d / 7);
  return { text: `How many weeks in ${d} days?`, ans: d / 7, a: { d }, u: { suf: ' weeks' }, sc: `${d} days ≈ ${7 * k} days = 7 × ${k}, so about ${k} weeks` };
};
T.time_minutes = r => {
  const q = r.int(5, 47), h = q / 4, w = Math.floor(h);
  return { text: `How many minutes in ${fmtNum(h)} hours?`, ans: q * 15, a: { q }, u: { suf: ' min' }, sc: `${fmtNum(h)} hours = ${w} × 60 + ${fmtNum((h - w) * 60)} = ${w * 60} + ${fmtNum((h - w) * 60)} = ${q * 15}` };
};
T.time_secs = r => {
  const s = r.int(2, 25) * 100000 + r.int(0, 99) * 1000;
  return { text: `How many days in ${fmtNum(s)} seconds?`, ans: s / 86400, a: { s }, u: { suf: ' days' },
    sc: `A day is 86,400 s, a bit under 90,000: ${fmtNum(s)} ÷ 90,000 ≈ ${fmtNum(s / 90000, 1)}, so a little more` };
};
T.time_hours = r => {
  const m = r.intNot(130, 6500, 60), k = Math.round(m / 60);
  return { text: `How many hours in ${fmtNum(m)} minutes?`, ans: m / 60, a: { m }, u: { suf: ' h' }, sc: `${fmtNum(m)} min ≈ ${fmtNum(k * 60)} min = ${k} hours` };
};

// --- speed and distance ---
T.speed_time = r => {
  let d, s;
  do { d = r.int(6, 60) * 10; s = r.pick([40, 45, 50, 60, 70, 75, 80, 90, 100, 110]); } while (d / s < 0.5 || d / s > 8);
  return { text: `${d} km at ${s} km/h. How many minutes does it take?`, ans: d / s * 60, a: { d, s }, u: { suf: ' min' },
    sc: `Each km takes 60 ÷ ${s} ≈ ${fmtNum(60 / s, 2)} min, so ${d} × ${fmtNum(60 / s, 2)} ≈ ${fmtNum(d * 60 / s, 0)} min` };
};
T.speed_dist = r => {
  const s = r.pick([45, 55, 65, 70, 75, 85, 95]), t = r.int(5, 32) * 10;
  return { text: `Driving at ${s} km/h for ${hm(t)}. How many km?`, ans: s * t / 60, a: { s, t }, u: { suf: ' km' },
    sc: `${hm(t)} = ${fmtNum(t / 60, 2)} h, so ${s} × ${fmtNum(t / 60, 2)} ≈ ${fmtNum(s * t / 60, 0)} km` };
};
T.speed_pace = r => {
  const d = r.pick([3, 5, 8, 10, 12, 15]), t = Math.round(d * (4.5 + r.f() * 4));
  return { text: `You run ${d} km in ${t} min. Average speed in km/h?`, ans: 60 * d / t, a: { d, t }, u: { suf: ' km/h' },
    sc: `Pace ≈ ${fmtNum(t / d, 1)} min per km, so 60 ÷ ${fmtNum(t / d, 1)} ≈ ${fmtNum(60 * d / t, 1)} km/h` };
};
T.speed_hours = r => {
  let d, s;
  do { d = r.int(30, 150) * 10; s = r.pick([55, 60, 65, 70, 75, 80, 85, 90]); } while (d / s < 4 || d / s > 20);
  const k = Math.round(d / s);
  return { text: `A train covers ${fmtNum(d)} km at an average ${s} km/h. How many hours?`, ans: d / s, a: { d, s }, u: { suf: ' h' },
    sc: `${s} × ${k} = ${s * k}, which is close to ${fmtNum(d)}: about ${k} hours (a little ${d > s * k ? 'more' : 'less'})` };
};

// --- area ---
T.area_room = r => {
  const A = r.int(24, 78), B = r.int(24, 66), a = A / 10, b = B / 10, ea = half(a), eb = half(b);
  return { text: `A room ${fmtNum(a)} m × ${fmtNum(b)} m. Floor area?`, ans: A * B / 100, a: { A, B }, u: { suf: ' m²' }, sc: `${fmtNum(a)} × ${fmtNum(b)} ≈ ${fmtNum(ea)} × ${fmtNum(eb)} = ${fmtNum(ea * eb)} m²` };
};
T.area_tiles = r => {
  const A = r.int(24, 90), B = r.int(24, 70), t = r.pick([30, 40, 60]), a = A / 10, b = B / 10, per = 1 / (t / 100) ** 2;
  return { text: `How many ${t} cm × ${t} cm tiles to cover a ${fmtNum(a)} m × ${fmtNum(b)} m floor? (No wastage.)`, ans: A * B / 100 * per, a: { A, B, t }, u: { suf: ' tiles' },
    sc: `${fmtNum(per, 1)} tiles per m² × about ${fmtNum(half(a) * half(b), 1)} m² ≈ ${fmtNum(per * half(a) * half(b), 0)}` };
};
T.area_circle = r => {
  const rad = r.int(3, 60);
  return { text: `A round park of radius ${rad} m. Area?`, ans: Math.PI * rad * rad, a: { rad }, u: { suf: ' m²' }, sc: `${rad}² = ${fmtNum(rad * rad)}; times π (a bit over 3) ≈ ${fmtNum(sig(rad * rad * 3.14, 3))} m²` };
};

// --- conversions (metric by default; imperial as the question type) ---
const MI = 1.609344, LB = 2.2046226218487757;
T.conv_miles_km = r => {
  const m = r.f() < 0.6 ? r.int(3, 60) : r.int(6, 50) * 5;
  return { text: `${m} miles in km`, ans: m * MI, a: { m }, u: { suf: ' km' }, sc: `1 mile ≈ 1.6 km: ${m} × 1.6 = ${fmtNum(m * 1.6, 1)}` };
};
T.conv_km_miles = r => {
  const km = r.f() < 0.6 ? r.int(5, 100) : r.int(10, 80) * 5;
  return { text: `${km} km in miles`, ans: km / MI, a: { km }, u: { suf: ' miles' }, sc: `1 km ≈ 0.6 mile (5/8): ${km} × 0.6 = ${fmtNum(km * 0.6, 1)}, a touch more` };
};
T.conv_c_f = r => {
  const c = r.int(4, 44);
  return { text: `${c} °C in °F`, ans: c * 9 / 5 + 32, a: { c }, u: { suf: ' °F' }, sc: `Double ${c} = ${2 * c}, take off 10% → ${fmtNum(1.8 * c, 1)}, add 32 = ${fmtNum(1.8 * c + 32, 1)}` };
};
T.conv_f_c = r => {
  const f = r.int(50, 110);
  return { text: `${f} °F in °C`, ans: (f - 32) * 5 / 9, a: { f }, u: { suf: ' °C' }, sc: `${f} − 32 = ${f - 32}; half is ${fmtNum((f - 32) / 2, 1)}, add a ninth → ${fmtNum((f - 32) * 5 / 9, 1)}` };
};
T.conv_kg_lb = r => {
  const kg = r.int(5, 120);
  return { text: `${kg} kg in lb`, ans: kg * LB, a: { kg }, u: { suf: ' lb' }, sc: `Double ${kg} = ${2 * kg}, add 10% (${fmtNum(kg / 5, 1)}) → ${fmtNum(2.2 * kg, 1)} lb` };
};
T.conv_lb_kg = r => {
  const lb = r.int(10, 260);
  return { text: `${lb} lb in kg`, ans: lb / LB, a: { lb }, u: { suf: ' kg' }, sc: `Half of ${lb} is ${fmtNum(lb / 2, 1)}; take off 10% → ${fmtNum(lb * 0.45, 1)} kg` };
};
T.conv_height = r => {
  const ft = r.int(4, 6), inch = ft === 4 ? r.int(6, 11) : ft === 6 ? r.int(0, 3) : r.int(0, 11), tot = ft * 12 + inch;
  return { text: `${ft} ft ${inch} in, in centimetres`, ans: tot * 2.54, a: { ft, inch }, u: { suf: ' cm' }, sc: `${tot} inches × 2.5 ≈ ${fmtNum(tot * 2.5, 0)} cm (1 foot ≈ 30 cm)` };
};

// --- squares and roots ---
T.root_sqrt = r => {
  let N;
  do { N = r.int(20, 9000); } while (Number.isInteger(Math.sqrt(N)));
  const k = Math.round(Math.sqrt(N)), plot = r.f() < 0.35;
  return { text: plot ? `A square plot has an area of ${fmtNum(N)} m². How long is a side, in metres?` : `√${fmtNum(N)}`, ans: Math.sqrt(N), a: { N }, u: plot ? { suf: ' m' } : {},
    sc: `${k}² = ${fmtNum(k * k)}, which is close to ${fmtNum(N)}: about ${fmtNum(k + (N - k * k) / (2 * k), 1)}` };
};
T.root_sq = r => {
  const n = r.intNot(13, 98, 10), c = nearest(n, 10), d = n - c, ad = Math.abs(d);
  return { text: `${n}²`, ans: n * n, a: { n }, u: {}, sc: `(${c} ${d > 0 ? '+' : '−'} ${ad})² = ${fmtNum(c * c)} ${d > 0 ? '+' : '−'} ${fmtNum(2 * c * ad)} + ${ad * ad} = ${fmtNum(n * n)}` };
};

// --- interest and growth ---
const PRINCIPALS = [5000, 10000, 12000, 15000, 20000, 25000, 40000, 50000, 75000, 100000];
T.growth_simple = r => {
  const P = r.pick(PRINCIPALS), rate = r.pick([5, 6, 7, 7.5, 8, 9, 10, 12]), t = r.int(2, 8);
  return { text: `Simple interest on ${R(P)} at ${rate}% a year for ${t} years. How much interest?`, ans: P * rate * t / 100, a: { P, rate, t }, u: UNIT_RS,
    sc: `${rate}% of ${R(P)} = ${R(P * rate / 100)} a year; × ${t} years = ${R(P * rate * t / 100)}` };
};
T.growth_compound = r => {
  const P = r.pick(PRINCIPALS), rate = r.pick([5, 6, 7, 8, 9, 10, 12]), t = r.int(2, 10), ans = P * (1 + rate / 100) ** t, simple = P * (1 + rate * t / 100);
  return { text: `${R(P)} grows at ${rate}% a year, compounded yearly, for ${t} years. How much at the end?`, ans, a: { P, rate, t }, u: UNIT_RS,
    sc: `Simple growth would give ${R(simple)}; compounding adds a bit extra (about ${R(sig(ans - simple, 2))}) → ≈ ${R(sig(ans, 3))}` };
};
T.growth_infl = r => {
  const P = r.pick([50, 100, 200, 500, 1000]), rate = r.pick([4, 5, 6, 7, 8]), t = r.pick([5, 8, 10, 12, 15]), ans = P * (1 + rate / 100) ** t;
  return { text: `Prices rise ${rate}% a year. Something that costs ${R(P)} today costs how much in ${t} years?`, ans, a: { P, rate, t }, u: UNIT_RS,
    sc: `Rule of 72: prices double in ${fmtNum(72 / rate, 1)} years, so ${t} years is ${fmtNum(t / (72 / rate), 1)} doublings, about × ${fmtNum(2 ** (t / (72 / rate)), 1)} → ≈ ${R(sig(ans, 2))}` };
};
T.growth_double = r => {
  const rate = r.pick([4, 5, 6, 7, 8, 9, 10, 12]);
  return { text: `Money grows ${rate}% a year, compounded. About how many years to double?`, ans: Math.log(2) / Math.log(1 + rate / 100), a: { rate }, u: { suf: ' years' },
    sc: `Rule of 72: 72 ÷ ${rate} = ${fmtNum(72 / rate, 1)} years` };
};

// ---------- families ----------
const FAMILIES = [
  { id: 'mul', name: 'Multiply', tpls: ['mul2', 'mul_money', 'mul_big'] },
  { id: 'div', name: 'Divide', tpls: ['div', 'div_split', 'div_fuel'] },
  { id: 'pct', name: 'Percent', tpls: ['pct_of', 'pct_tip', 'pct_off', 'pct_gst'] },
  { id: 'unit', name: 'Unit price', tpls: ['unit_price', 'unit_dozen'] },
  { id: 'time', name: 'Time', tpls: ['time_weeks', 'time_minutes', 'time_secs', 'time_hours'] },
  { id: 'speed', name: 'Speed', tpls: ['speed_time', 'speed_dist', 'speed_pace', 'speed_hours'] },
  { id: 'area', name: 'Area', tpls: ['area_room', 'area_tiles', 'area_circle'] },
  { id: 'conv', name: 'Convert', tpls: ['conv_miles_km', 'conv_km_miles', 'conv_c_f', 'conv_f_c', 'conv_kg_lb', 'conv_lb_kg', 'conv_height'] },
  { id: 'root', name: 'Squares & roots', tpls: ['root_sqrt', 'root_sq'] },
  { id: 'growth', name: 'Interest & growth', tpls: ['growth_simple', 'growth_compound', 'growth_infl', 'growth_double'] },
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
  return out.length > 6 ? out.filter(v => String(v)[0] !== '2') : out;
}
const valueAt = (q, s) => q.lo * Math.exp(Math.log(q.hi / q.lo) * Math.min(1, Math.max(0, s)));      // s in 0..1
const posOf = (q, v) => Math.min(1, Math.max(0, Math.log(v / q.lo) / Math.log(q.hi / q.lo)));

// ---------- questions ----------
function makeQuestion(famId, seed){
  const fam = famOf(famId), r = rng(seed), tpl = r.pick(fam.tpls), g = T[tpl](r);
  const rg = makeRange(g.ans, r);
  return { fam: famId, tpl, text: g.text, ans: g.ans, a: g.a, u: g.u || {}, sc: g.sc, lo: rg.lo, hi: rg.hi, ticks: rg.ticks };
}
const SET_SIZE = 7, PER_Q = 10;   // questions in a set; most points for one question (a set is out of SET_SIZE * PER_Q)
// Daily: seven questions from seven different families (which seven depends on the day), in a day-dependent order. Same for everyone.
// From Daily No. 2 (day 1) the dailies come from a fresh series (2.6.0 reset); day 0 keeps its original set.
const SERIES_FROM = 1;
function dailySet(day){
  const fresh = day >= SERIES_FROM;
  const order = rng(fresh ? hash(day, 7001, 2) : hash(day, 7001)).shuffle(FAM_IDS).slice(0, SET_SIZE);
  return order.map((f, i) => makeQuestion(f, fresh ? hash(day, i, 31337, 2) : hash(day, i, 31337)));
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
  SET_SIZE, PER_Q, FAMILIES, FAM_IDS, TPL_IDS, TEMPLATES: T, EPOCH, PCT_HINT, BANDS, UNIT: { MI, LB },
  rng, hash, makeQuestion, dailySet, practiceSet, makeRange, makeTicks, valueAt, posOf,
  score, tier, relErr, dayIndexFor,
  RULES_NOW, TIME_LIMIT, TIME_LIMIT_OLD, FULL_UNTIL, MIN_FACTOR, limitFor, speedFactor, roundHalfUp, points, answerPoints, fmtClock, fmtFactor, totalTime, shareText,
  fmtNum, fmtVal, fmtTick, fmtTyped, fmtPct, groupInt, easyRound, sig,
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.Gauge = api;
})(typeof window !== 'undefined' ? window : globalThis);
