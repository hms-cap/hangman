// Hummingbird: pure logic for the 60-second mental-maths sprint (question generators, the daily sequence,
// practice difficulty, scoring, share text, streaks, per-topic stats). No DOM; runs in the browser (window.Hummingbird)
// and in Node (tools/test-hummingbird.js).
//
// Every question is { tp, lv, q, a, k }: topic id, difficulty level 1..10, text, whole-number answer (always >= 1), repeat key.
// A finished question in a run is { q, a, tp, lv, tries: [wrong answers], ok, sk, ms }:
//   ok = answered right (maybe after misses), sk = skipped, ms = time spent on it. Neither ok nor sk = time ran out on it.
(function (root) {
'use strict';

const EPOCH = [2026, 11, 18]; // Daily No. 1 = 18 Dec 2026 (local date)
const dayIndex = (d = new Date()) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(EPOCH[0], EPOCH[1], EPOCH[2])) / 864e5);
const DAILY_MS = 60000, DAILY_COUNT = 300, MAXLV = 10;

const TOPICS = [
  { id: 'add', name: 'Add & subtract', mark: '+ −' },
  { id: 'mul', name: 'Times tables', mark: '×' },
  { id: 'div', name: 'Division', mark: '÷' },
  { id: 'dbl', name: 'Doubles & halves', mark: '2×' },
  { id: 'pct', name: 'Percentages', mark: '%' },
  { id: 'sq', name: 'Squares', mark: 'x²' },
];
const TOPIC = Object.fromEntries(TOPICS.map(t => [t.id, t]));

// ---- seeded random numbers ----
function hash(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}
function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ri = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const clampLv = lv => Math.max(1, Math.min(MAXLV, Math.round(lv)));

// ---- generators, one per topic; each level has its own ranges ----
// add & subtract: [aLo, aHi, bLo, bHi]; subtraction is built from a sum, so answers are never negative or zero
const ADD = [null, [1, 9, 1, 9], [6, 20, 1, 9], [10, 40, 5, 19], [10, 99, 1, 9], [10, 99, 10, 60], [20, 99, 20, 99], [50, 199, 10, 99], [100, 499, 10, 99], [100, 699, 100, 399], [100, 999, 100, 899]];
function genAdd(r, lv) {
  const [aLo, aHi, bLo, bHi] = ADD[lv];
  const a = ri(r, aLo, aHi), b = ri(r, bLo, bHi);
  if (r() < 0.5) return { q: `${a} + ${b}`, a: a + b, k: `${Math.min(a, b)}+${Math.max(a, b)}` };
  const s = a + b;
  if (r() < 0.5) return { q: `${s} − ${b}`, a, k: `${s}-${b}` };
  return { q: `${s} − ${a}`, a: b, k: `${s}-${a}` };
}
// times tables: first factor from a list or range, second from a range; shown in random order
const MUL = [null,
  { as: [2, 5, 10], b: [2, 10] }, { as: [2, 3, 4, 5, 10], b: [2, 10] }, { as: [2, 3, 4, 5, 6], b: [2, 10] },
  { as: [3, 4, 5, 6, 7, 8, 9], b: [2, 9] }, { as: [2, 3, 4, 5, 6, 7, 8, 9, 10], b: [2, 10] }, { as: [4, 5, 6, 7, 8, 9, 10], b: [4, 10] },
  { as: [6, 7, 8, 9, 10, 11], b: [6, 11] }, { as: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12], b: [3, 12] }, { as: [6, 7, 8, 9, 11, 12], b: [6, 12] },
  { as: [7, 8, 9, 11, 12], b: [7, 12] }];
function factors(r, lv) {
  const m = MUL[lv], x = pick(r, m.as), y = ri(r, m.b[0], m.b[1]);
  return r() < 0.5 ? [x, y] : [y, x];
}
function genMul(r, lv) { const [x, y] = factors(r, lv); return { q: `${x} × ${y}`, a: x * y, k: `${Math.min(x, y)}x${Math.max(x, y)}` }; }
function genDiv(r, lv) { // the same tables backwards: product ÷ one factor = the other
  const [x, y] = factors(r, lv), p = x * y;
  return { q: `${p} ÷ ${x}`, a: y, k: `${p}/${x}` };
}
// doubles and halves of numbers in [lo, hi] (halves are of the even number 2 × n, so the answer is whole)
const DBL = [null, [2, 10], [6, 25], [11, 50], [15, 75], [25, 99], [35, 150], [60, 250], [100, 400], [150, 499], [250, 999]];
function genDbl(r, lv) {
  const n = ri(r, DBL[lv][0], DBL[lv][1]);
  return r() < 0.5 ? { q: `Double ${n}`, a: n * 2, k: `d${n}` } : { q: `Half of ${n * 2}`, a: n, k: `h${n * 2}` };
}
// simple percentages of round numbers (multiples of 10; 25% and 75% use multiples of 20)
const PCT = [null, { p: [50, 10], max: 100 }, { p: [50, 10], max: 200 }, { p: [50, 10, 25], max: 200 }, { p: [10, 20, 25, 50], max: 200 },
  { p: [10, 20, 25, 50, 75], max: 300 }, { p: [10, 20, 25, 50, 75], max: 500 }, { p: [10, 20, 25, 50, 75], max: 600 },
  { p: [10, 20, 25, 50, 75], max: 800 }, { p: [10, 20, 25, 50, 75], max: 1000 }, { p: [10, 20, 25, 50, 75], max: 1000 }];
function genPct(r, lv) {
  const c = PCT[lv], p = pick(r, c.p), step = p === 25 || p === 75 ? 20 : 10;
  const base = step * ri(r, 1, Math.floor(c.max / step));
  return { q: `${p}% of ${base}`, a: base * p / 100, k: `${p}%${base}` };
}
// squares up to 15²
const SQ = [null, [2, 5], [2, 7], [2, 9], [3, 10], [4, 12], [6, 12], [7, 12], [9, 13], [11, 14], [11, 15]];
function genSq(r, lv) { const n = ri(r, SQ[lv][0], SQ[lv][1]); return { q: `${n}²`, a: n * n, k: `s${n}` }; }

const GEN = { add: genAdd, mul: genMul, div: genDiv, dbl: genDbl, pct: genPct, sq: genSq };
function generate(tp, lv, r) {
  lv = clampLv(lv);
  const g = GEN[tp](r, lv);
  return { tp, lv, q: g.q, a: g.a, k: tp + ':' + g.k };
}

// ---- the daily: the same sequence for everyone, ramping by question index (no adaptivity) ----
const rampLevel = i => Math.min(MAXLV, 1 + Math.floor(i / 4));
const DAILY_WEIGHTS = { add: 3, mul: 3, div: 2, dbl: 1.5, pct: 1.5, sq: 1 };
function weighted(r, ids, w) {
  let tot = 0; for (const id of ids) tot += w[id];
  let x = r() * tot;
  for (const id of ids) { x -= w[id]; if (x < 0) return id; }
  return ids[ids.length - 1];
}
// next question: a topic by weight (never the same topic three times running), skipping recent repeats
function nextQuestion(r, ids, w, lvOf, recent) {
  const last2 = recent.slice(-2).map(x => x.tp);
  let allowed = ids;
  if (last2.length === 2 && last2[0] === last2[1] && ids.length > 1) allowed = ids.filter(id => id !== last2[0]);
  let q = null;
  for (let tries = 0; tries < 12; tries++) {
    const tp = weighted(r, allowed, w);
    q = generate(tp, lvOf(tp), r);
    if (!recent.slice(-12).some(x => x.k === q.k)) break;
  }
  return q;
}
function dailyQuestions(day, n = DAILY_COUNT) {
  const r = rng(hash('hummingbird:' + day)), ids = TOPICS.map(t => t.id), out = [];
  for (let i = 0; i < n; i++) {
    const base = rampLevel(i), jitter = r() < 0.2 ? 1 : 0; // now and then one a step easier, never harder than the ramp
    out.push(nextQuestion(r, ids, DAILY_WEIGHTS, () => Math.max(1, base - jitter), out));
  }
  return out;
}

// ---- practice: difficulty follows you, per topic ----
// the time an average player takes at this level: faster than this pushes the level up
const BASE_MS = { add: 3000, mul: 2500, div: 3000, dbl: 2500, pct: 3500, sq: 2500 };
const targetMs = (tp, lv) => Math.round(BASE_MS[tp] * (0.6 + 0.15 * clampLv(lv)));
// event: 'right' (first try, with the time it took), 'fixed' (right after a miss), 'miss' (a wrong answer), 'skip'
function adapt(level, tp, event, ms) {
  let d = 0;
  if (event === 'right') { const t = targetMs(tp, level); d = ms < t * 0.6 ? 0.7 : ms < t ? 0.4 : ms < t * 2 ? 0.1 : 0; }
  else if (event === 'miss') d = -0.6;
  else if (event === 'skip') d = -0.8;
  return Math.max(1, Math.min(MAXLV, +(level + d).toFixed(2)));
}
const START_LEVEL = 2;
function topicWeights(ps, ids) { // topics you do worse at come up a bit more often
  const w = {};
  for (const id of ids) { const s = ps && ps.topics && ps.topics[id]; const t = s && s.ring && s.ring.length >= 5 ? topicSummary(ps, id, START_LEVEL) : null; w[id] = 1 + (t ? (1 - t.acc) * 1.5 : 0); }
  return w;
}
function practiceQuestion(r, ids, skill, recent, ps) {
  return nextQuestion(r, ids, topicWeights(ps, ids), tp => skill[tp] || START_LEVEL, recent);
}

// ---- scoring ----
const score = res => res.filter(e => e.ok).length;
function bestRun(res) { // consecutive right answers; a miss or a skip ends the run, an answer given after a miss starts a new one
  let run = 0, best = 0;
  for (const e of res) {
    for (let i = 0; i < e.tries.length; i++) run = 0;
    if (e.ok) { run++; if (run > best) best = run; } else run = 0;
  }
  return best;
}
const clean = e => e.ok && !e.tries.length;
const outcome = e => clean(e) ? 'clean' : e.ok ? 'fixed' : e.sk ? 'skip' : 'out';
function avgSeconds(res) { const t = res.filter(e => e.ok); return t.length ? +(t.reduce((s, e) => s + e.ms, 0) / t.length / 1000).toFixed(2) : null; }
const attempted = res => res.filter(e => e.ok || e.sk || e.tries.length);
function accuracy(res) { const a = attempted(res); return a.length ? clean_count(a) / a.length : null; }
const clean_count = res => res.filter(clean).length;
const EMOJI = { clean: '🟩', fixed: '🟨', skip: '🟥', out: '🟥' };
function emojiLine(res, max = 30) {
  const e = attempted(res), s = e.slice(0, max).map(x => EMOJI[outcome(x)]).join('');
  return s + (e.length > max ? '…' : '');
}
function summary(res) { return { score: score(res), run: bestRun(res), avg: avgSeconds(res), asked: attempted(res).length, acc: accuracy(res) }; }
function shareText(day, res) {
  const s = summary(res);
  return `Hummingbird No. ${day + 1} · ${s.score} right · best run ${s.run}\n${emojiLine(res) || '—'}`;
}
function topicBreakdown(res) { // per topic: asked, first-try right, right, time on right answers
  const o = {};
  for (const e of attempted(res)) {
    const t = o[e.tp] || (o[e.tp] = { n: 0, clean: 0, ok: 0, ms: 0 });
    t.n++; if (clean(e)) t.clean++; if (e.ok) { t.ok++; t.ms += e.ms; }
  }
  return o;
}

// ---- daily stats and streak ----
const emptyDaily = () => ({ played: 0, cur: 0, max: 0, last: null, best: 0, total: 0, bestRun: 0, hist: [] });
function recordDaily(st, day, res) { // each day counts once; consecutive days build the streak
  if (st.last != null && st.last >= day) return st;
  const s = summary(res);
  st.played++; st.total += s.score; st.best = Math.max(st.best, s.score); st.bestRun = Math.max(st.bestRun, s.run);
  st.cur = st.last === day - 1 ? st.cur + 1 : 1; st.max = Math.max(st.max, st.cur); st.last = day;
  st.hist.push([day, s.score, s.run, s.avg]); if (st.hist.length > 60) st.hist.shift();
  return st;
}
const currentStreak = (st, day) => st.last != null && st.last >= day - 1 ? st.cur : 0; // a missed day breaks it

// ---- practice stats: the last 40 questions per topic ----
const RING = 40;
const emptyPractice = () => ({ runs: 0, best: { 30: 0, 60: 0, 120: 0 }, topics: {} });
function recordPractice(ps, res, limitMs) {
  ps.runs++;
  const sec = Math.round(limitMs / 1000), s = score(res);
  ps.best[sec] = Math.max(ps.best[sec] || 0, s);
  for (const e of attempted(res)) {
    const t = ps.topics[e.tp] || (ps.topics[e.tp] = { n: 0, ring: [] });
    t.n++; t.ring.push([clean(e) ? 1 : 0, e.ok ? e.ms : null]);
    if (t.ring.length > RING) t.ring.shift();
  }
  return ps;
}
function topicSummary(ps, tp, level) {
  const t = ps && ps.topics && ps.topics[tp];
  if (!t || !t.ring.length) return { n: 0, acc: 1, avgMs: null, ratio: null, level };
  const ms = t.ring.filter(x => x[1] != null).map(x => x[1]);
  const avgMs = ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : null;
  return { n: t.ring.length, acc: t.ring.reduce((a, x) => a + x[0], 0) / t.ring.length, avgMs, ratio: avgMs ? avgMs / targetMs(tp, level) : null, level };
}
function weakSpot(ps, skill) { // the topic that needs the most work, if any is clearly behind
  let best = null, bw = 0.35;
  for (const t of TOPICS) {
    const s = topicSummary(ps, t.id, Math.round(skill[t.id] || START_LEVEL));
    if (s.n < 5) continue;
    const w = (1 - s.acc) * 2 + Math.max(0, (s.ratio || 1) - 1);
    if (w > bw) { bw = w; best = t.id; }
  }
  return best;
}

const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

const API = { EPOCH, dayIndex, DAILY_MS, DAILY_COUNT, MAXLV, TOPICS, TOPIC, hash, rng, generate, rampLevel, dailyQuestions,
  targetMs, adapt, START_LEVEL, practiceQuestion, topicWeights, score, bestRun, outcome, avgSeconds, attempted, accuracy, emojiLine, summary,
  shareText, topicBreakdown, emptyDaily, recordDaily, currentStreak, emptyPractice, recordPractice, topicSummary, weakSpot, clock };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
else root.Hummingbird = API;
})(typeof window !== 'undefined' ? window : globalThis);
