// Keepsake: a small daily memory game. Pure logic (no DOM), usable in Node and the browser. Pools live in keepsake-data.js.
//
//  - Each day you RECALL the 10 items you learned on your last learning day (an optional 30 second "quick write", then a grid of
//    20 tiles: the 10 real items and 10 lookalike decoys; pick exactly 10), then LEARN today's 10 (about 4 words, 3 numbers, 3 pictures).
//  - Daily No. 1 is 20 Dec 2026 (local date). The day's items, decoys and tile order depend only on the day number (seeded generator),
//    so everyone gets the same daily. The game stores the items and tiles it showed, so an old save never depends on this generator.
//  - Score: each correct pick is 1, an item already recalled in the quick write is 2. The quick write counts as "used" when it recalled
//    at least one item; then the day is out of 2 x the item count (20), otherwise out of the item count (10).
//  - Streak: consecutive days on which you did the recall (when one was due) and the learn. A missed day resets it, but you still recall
//    your last learning day's items.
//  - ?dayshift=N (a hidden preview aid) moves "today" by N days.
(function(root){
'use strict';
const DATA = root.KeepsakeData || (typeof require === 'function' ? require('./keepsake-data.js') : null);

const EPOCH = [2026, 11, 20];          // Daily No. 1 (month is 0-based)
const DAILY_N = 10, WRITE_SECS = 30, LEARN_SECS = 4, SEED_SALT = 0x4b53;
const KINDS = ['w', 'n', 'p'], KIND_NAME = { w: 'Words', n: 'Numbers', p: 'Pictures' };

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
    weighted(list, wf){ const ws = list.map(wf), tot = ws.reduce((x, y) => x + y, 0); let r = f() * tot; for (let i = 0; i < list.length; i++){ r -= ws[i]; if (r < 0) return list[i]; } return list[list.length - 1]; },
  };
  return R;
}

// ---------- days ----------
// whole local calendar days since 20 Dec 2026 (UTC arithmetic on the local Y/M/D, so daylight saving never shifts it), plus a preview shift
function dayIndexFor(date, shift){
  const d = date || new Date();
  const a = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()), b = Date.UTC(EPOCH[0], EPOCH[1], EPOCH[2]);
  return Math.round((a - b) / 864e5) + (shift | 0);
}
// "?daily&dayshift=1" -> { present: true, n: 1 }. Anything that is not a whole number within ten years is ignored.
function parseDayshift(search){
  const none = { present: false, n: 0 };
  try{
    const v = new URLSearchParams(search || '').get('dayshift');
    if (v == null) return none;
    const t = String(v).trim();
    if (!/^[+-]?\d{1,4}$/.test(t)) return none;
    const n = parseInt(t, 10);
    return Math.abs(n) <= 3650 ? { present: true, n } : none;
  }catch(e){ return none; }
}
const dayLabel = day => 'No. ' + (day + 1);
const agoNote = ago => ago <= 1 ? 'From yesterday' : `From ${ago} days ago`;
// What is due today: null when there is nothing to recall (day 1, or the last learning day is today or later), else where it comes from.
function recallPlan(lastLearn, today){
  if (!lastLearn || !Array.isArray(lastLearn.items) || !lastLearn.items.length || !Array.isArray(lastLearn.tiles) || !lastLearn.tiles.length) return null;
  if (!(lastLearn.day < today)) return null;
  const ago = today - lastLearn.day;
  return { from: lastLearn.day, ago, note: agoNote(ago) };
}

// ---------- text helpers ----------
const stripVS = s => String(s).replace(/\uFE0F/g, '');
const letters = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const articleFor = w => ((/^[aeiou]/i.test(w) && !/^(uni|use|usu|eu|one|ufo)/i.test(w)) || /^(hour|heir|honest)/i.test(w) ? 'an ' : 'a ') + w;
function itemText(it){ return it.k === 'n' ? (it.label ? it.label + ' ' + it.v : it.v) : it.k === 'p' ? it.v + ' ' + it.name : it.v; }
// the name(s) an item can be recalled by in the quick write (words and pictures)
function namesOf(it){ return it.k === 'w' ? [it.v] : it.k === 'p' ? [it.name].concat(it.alt || []) : []; }
const itemKey = it => it.k + ':' + (it.k === 'n' ? (it.label || '') + '|' + it.v : it.v);

// ---------- the pools, indexed ----------
const POOL = (() => {
  const wg = DATA.WORD_GROUPS, pg = DATA.PICTURE_GROUPS;
  const names = new Set();   // every name a word or picture can have, to stop a fuzzy match from "correcting" one real name into another
  wg.forEach(g => g.forEach(w => names.add(letters(w))));
  pg.forEach(g => g.forEach(p => p.slice(1).forEach(n => names.add(letters(n)))));
  return { wg, pg, names };
})();

// ---------- numbers ----------
const isLureOf = (a, b) => { // is b a lookalike of a: one digit changed, two digits swapped, or a nearby number (same length)
  if (a.length !== b.length || a === b) return false;
  const d = []; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d.push(i);
  if (d.length === 1) return true;
  if (d.length === 2 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]) return true;
  return Math.abs(+a - +b) <= 30;
};
// a decoy number for a real one: same label, and a valid lure of its digits
function isNumberLure(real, decoy){
  return real.k === 'n' && decoy.k === 'n' && (real.label || '') === (decoy.label || '') && /^[1-9]\d*$/.test(decoy.v) && isLureOf(real.v, decoy.v);
}
function boringDigits(v){
  if (/^(\d)\1+$/.test(v)) return true;
  let up = 1, down = 1, run = 1;
  for (let i = 1; i < v.length; i++){ up = +v[i] === +v[i - 1] + 1 ? up + 1 : 1; down = +v[i] === +v[i - 1] - 1 ? down + 1 : 1; run = Math.max(run, up, down); }
  return run >= 4;
}
function makeNumber(R, usedLabels, taken){
  for (let t = 0; t < 80; t++){
    const lab = R.f() < 0.62 ? R.pick(DATA.NUMBER_LABELS) : null;
    if (lab && usedLabels.has(lab.label)) continue;
    const len = lab ? R.pick(lab.digits) : R.pick([3, 4, 4, 5]);
    let v = String(R.int(1, 9)); for (let i = 1; i < len; i++) v += R.int(0, 9);
    if (boringDigits(v) || taken.some(x => x === v || isLureOf(x, v))) continue;
    if (lab) usedLabels.add(lab.label);
    return { k: 'n', v, label: lab ? lab.label : '' };
  }
  return null;
}
function makeLure(R, real, forbidden){
  const v = real.v, L = v.length;
  for (let t = 0; t < 120; t++){
    const type = R.pick(['swap', 'swap', 'change', 'change', 'near']);
    let s = v;
    if (type === 'swap'){
      let i = R.int(0, L - 2), j = R.f() < 0.7 ? i + 1 : R.int(0, L - 1);
      if (i === j) continue;
      const a = s.split(''); [a[i], a[j]] = [a[j], a[i]]; s = a.join('');
    } else if (type === 'change'){
      const i = R.int(0, L - 1), a = s.split(''), cur = +a[i];
      const d = R.f() < 0.6 ? (R.f() < 0.5 ? 1 : -1) : R.int(1, 8);
      a[i] = String((cur + d + 10) % 10); s = a.join('');
    } else {
      const d = R.int(1, 30) * (R.f() < 0.5 ? -1 : 1); s = String(+v + d);
    }
    if (s.length !== L || !/^[1-9]/.test(s) || forbidden.has(s) || !isLureOf(v, s)) continue;
    return { k: 'n', v: s, label: real.label };
  }
  return null;
}

// ---------- building a set ----------
function mixOptions(n){
  const wl = Math.round(n * 0.3), wh = Math.round(n * 0.5), nl = Math.round(n * 0.2), nh = Math.round(n * 0.4);
  const tw = n * 0.4, tn = n * 0.3, tp = n * 0.3, out = [];
  for (let w = wl; w <= wh; w++) for (let m = nl; m <= nh; m++){
    const p = n - w - m;
    if (p >= nl && p <= nh) out.push({ w, n: m, p, wt: 4 / (1 + (w - tw) ** 2 + (m - tn) ** 2 + (p - tp) ** 2) });
  }
  return out;
}
// every name a tile can be called, for telling a word tile from a picture tile with the same name
const tileNames = t => t.k === 'w' ? [letters(t.v)] : t.k === 'p' ? namesOf(t).map(letters) : [];

function attempt(R, n){
  const mix = R.weighted(mixOptions(n), o => o.wt);
  const items = [], decoys = [];
  // words: each from its own group, the decoy from the same group
  R.shuffle(POOL.wg).slice(0, mix.w).forEach(g => {
    const [a, b] = R.shuffle(g);
    items.push({ k: 'w', v: a }); decoys.push({ k: 'w', v: b });
  });
  R.shuffle(POOL.pg).slice(0, mix.p).forEach(g => {
    const [a, b] = R.shuffle(g);
    const mk = p => ({ k: 'p', v: p[0], name: p[1], alt: p.slice(2) });
    items.push(mk(a)); decoys.push(mk(b));
  });
  const used = new Set(), reals = [], taken = [];
  for (let i = 0; i < mix.n; i++){ const x = makeNumber(R, used, taken); if (!x) return null; reals.push(x); taken.push(x.v); }
  const forbidden = new Set(taken);
  for (const r of reals){ const d = makeLure(R, r, forbidden); if (!d) return null; forbidden.add(d.v); items.push(r); decoys.push(d); }
  // learning order: mixed up, with each decoy kept next to its real item
  const order = R.shuffle(items.map((_, i) => i));
  const its = order.map(i => items[i]), dcs = order.map(i => decoys[i]);
  // no tile may repeat, and no word may share a name with a picture
  const seen = new Set(), names = new Set();
  for (const t of its.concat(dcs)){
    const key = itemKey(t); if (seen.has(key)) return null; seen.add(key);
    for (const nm of tileNames(t)){ if (names.has(nm)) return null; names.add(nm); }
  }
  const tiles = R.shuffle(its.map((t, i) => ({ ...t, of: i, real: true })).concat(dcs.map((t, i) => ({ ...t, of: i, real: false }))));
  return { items: its, tiles };
}
function buildSet(seed, n){
  n = n || DAILY_N;
  for (let a = 0; a < 400; a++){
    const out = attempt(rng(hash(seed, a, n)), n);
    if (out) return out;
  }
  throw new Error('Keepsake: no set for seed ' + seed);
}
const dailySet = day => buildSet(hash(day, SEED_SALT), DAILY_N);
const practiceSet = (seed, n) => buildSet(hash(seed | 0, 0x70), n || DAILY_N);

// ---------- the quick write ----------
function dl(a, b){ // edit distance where swapping two neighbouring letters counts as one
  const m = a.length, n = b.length; if (Math.abs(m - n) > 1) return 2;
  const d = []; for (let i = 0; i <= m; i++){ d.push([i]); }
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++){
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[m][n];
}
const forms = x => { const o = new Set([x]); if (x.length > 3 && x.endsWith('s')) o.add(x.slice(0, -1)); if (x.length > 4 && x.endsWith('es')) o.add(x.slice(0, -2)); if (x.length > 4 && x.endsWith('ies')) o.add(x.slice(0, -3) + 'y'); return [...o]; };
function nameMatches(cand, target){   // cand and target are letters only; plural s ignored; one typo allowed once the target has 5+ letters
  const cf = forms(cand), tf = forms(target);
  if (cf.some(c => tf.includes(c))) return true;
  if (target.length < 5) return false;
  if (POOL.names.has(cand) || cf.some(c => POOL.names.has(c))) return false;   // it is a different real name, not a typo
  return cf.some(c => c.length >= 4 && tf.some(t => t.length >= 4 && dl(c, t) <= 1));
}
// digit runs: groups of digits split only by spaces or commas may be one number ("48 17", "4,817")
function digitChains(line){
  const out = [], re = /\d+(?:[ ,\u00a0\u202f]+\d+)*/g; let m;
  while ((m = re.exec(line))){
    const toks = m[0].split(/[ ,\u00a0\u202f]+/);
    for (let i = 0; i < toks.length; i++){ let s = ''; for (let j = i; j < toks.length; j++){ s += toks[j]; out.push(s); } }
  }
  return out;
}
// Which of today's items does this free text recall? Returns the item indexes.
function matchWrite(text, items){
  const src = String(text == null ? '' : text), found = new Set();
  const lines = src.split(/\r?\n/), flat = stripVS(src);
  const chains = new Set(); lines.forEach(l => digitChains(l).forEach(c => chains.add(c)));
  // candidate phrases: runs of up to 3 words from each line
  const cands = new Set();
  lines.forEach(l => {
    const toks = l.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
    for (let i = 0; i < toks.length; i++){ let s = ''; for (let j = i; j < Math.min(toks.length, i + 3); j++){ s += toks[j]; cands.add(s); } }
  });
  items.forEach((it, idx) => {
    if (it.k === 'n'){ if (chains.has(it.v)) found.add(idx); return; }
    if (it.k === 'p' && flat.includes(stripVS(it.v))){ found.add(idx); return; }
    const targets = namesOf(it).map(letters);
    for (const c of cands){ if (targets.some(t => nameMatches(c, t))){ found.add(idx); break; } }
  });
  return [...found].sort((a, b) => a - b);
}

// ---------- scoring ----------
// picks: indexes into tiles; recalled: item indexes found by the quick write (always counted as picked)
function scoreRecall(items, tiles, picks, recalled){
  const rec = new Set(recalled || []), pk = new Set(picks || []);
  const n = items.length, used = rec.size > 0;
  const status = [], byKind = { w: { n: 0, ok: 0 }, n: { n: 0, ok: 0 }, p: { n: 0, ok: 0 } };
  let score = 0, correct = 0;
  items.forEach((it, i) => {
    const ti = tiles.findIndex(t => t.real && t.of === i);
    const st = rec.has(i) ? 'recalled' : pk.has(ti) ? 'correct' : 'missed';
    status.push(st);
    score += st === 'recalled' ? 2 : st === 'correct' ? 1 : 0;
    if (st !== 'missed') correct++;
    byKind[it.k].n++; if (st !== 'missed') byKind[it.k].ok++;
  });
  // decoys picked, each with the item it imitated
  const mixups = [...pk].filter(ti => tiles[ti] && !tiles[ti].real).map(ti => ({ tile: ti, of: tiles[ti].of }));
  return { score, max: n * (used ? 2 : 1), correct, n, used, status, byKind, mixups, recalledN: rec.size };
}
const STATUS_EMOJI = { recalled: '🟨', correct: '🟩', missed: '⬜' };
const emojiLine = res => res.status.map(s => STATUS_EMOJI[s]).join('');
function shareText(day, res){ return `Keepsake ${dayLabel(day)} · ${res.score}/${res.max}\n${emojiLine(res)}`; }

// ---------- streak ----------
// st = { cur, max, last } (last = the last day you completed). Call when a day is complete (the recall if due, and the learn).
function advanceStreak(st, day){
  const s = { cur: 0, max: 0, last: null, ...(st || {}) };
  if (s.last === day) return s;
  s.cur = s.last === day - 1 ? (s.cur || 0) + 1 : 1;
  s.max = Math.max(s.max || 0, s.cur); s.last = day;
  return s;
}
const liveStreak = (st, today) => st && (st.last === today || st.last === today - 1) ? st.cur || 0 : 0;

// ---------- a memory hint ----------
const STORIES = {
  2: ['Picture {a} sitting next to {b}.', 'Imagine {a} riding on {b}.', 'See {a} hiding inside {b}.'],
  3: ['Imagine {a} riding {b} past {c}.', 'Picture {a} wearing {b} and juggling {c}.', 'See {a} hiding in {b} while {c} watches.', '{A} swapped places with {b}, and {c} laughed.'],
  4: ['{A} climbs {b}, waves at {c}, and trips over {d}.', 'Picture {a} carrying {b} to {c}, with {d} following.'],
};
function storyLine(items, seed){
  const names = items.filter(i => i.k === 'w' || i.k === 'p').map(i => i.k === 'w' ? i.v : i.name);
  if (names.length < 2) return null;
  const R = rng(hash(seed | 0, 0x57));
  const pickN = Math.min(names.length, R.pick([3, 3, 4])), use = R.shuffle(names).slice(0, Math.max(2, pickN));
  const tpl = R.pick(STORIES[use.length] || STORIES[3]);
  const [a, b, c, d] = use.map(articleFor);
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  return tpl.replace('{A}', cap(a || '')).replace('{a}', a || '').replace('{b}', b || '').replace('{c}', c || '').replace('{d}', d || '');
}

// ---------- stats ----------
// A fresh stats block; recordRecall/recordDay change it in place.
function blankStats(){ return { played: 0, cur: 0, max: 0, last: null, rn: 0, rcorrect: 0, rscore: 0, rmax: 0, best: null, kinds: { w: { n: 0, ok: 0 }, n: { n: 0, ok: 0 }, p: { n: 0, ok: 0 } } }; }
function recordRecall(s, res){
  s.rn++; s.rcorrect += res.correct; s.rscore += res.score; s.rmax += res.max;
  if (!s.best || res.score > s.best.score || (res.score === s.best.score && res.max < s.best.max)) s.best = { score: res.score, max: res.max };
  KINDS.forEach(k => { s.kinds[k].n += res.byKind[k].n; s.kinds[k].ok += res.byKind[k].ok; });
  return s;
}
function recordDay(s, day){ const a = advanceStreak(s, day); if (s.last !== day) s.played++; s.cur = a.cur; s.max = a.max; s.last = a.last; return s; }
const avgCorrect = (s, n) => s.rn ? s.rcorrect / s.rn : 0;

const api = {
  EPOCH, DAILY_N, WRITE_SECS, LEARN_SECS, KINDS, KIND_NAME,
  rng, hash, dayIndexFor, parseDayshift, dayLabel, agoNote, recallPlan,
  letters, itemText, itemKey, namesOf, articleFor,
  isLureOf, isNumberLure, mixOptions, buildSet, dailySet, practiceSet,
  matchWrite, nameMatches, scoreRecall, emojiLine, shareText,
  advanceStreak, liveStreak, storyLine, blankStats, recordRecall, recordDay, avgCorrect,
};
root.Keepsake = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
