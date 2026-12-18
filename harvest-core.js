// Harvest: reach a target number from six given numbers with + − × ÷.
// Pure logic, usable in Node (module.exports) and the browser (window.HarvestCore): the rules, the exhaustive
// solver, the puzzle generators (daily and practice) and the scoring. No DOM, no Math.random in anything that
// must be repeatable (the daily is a pure function of the day index).
//
// Rules (the same in the game and in the solver):
//   - combine two numbers with an operation; the two disappear and the result joins the others
//   - results must be whole numbers above zero: no negatives, no fractions, no zero
//   - × 1 and ÷ 1 change nothing, so they are not allowed
//   - you do not have to use every number
(function(root){
'use strict';

const OPS = ['+', '−', '×', '÷'];
const LARGE = [25, 50, 75, 100];

// ---- one move ----
// Returns { ok: true, r } or { ok: false, why } with a short reason a player can read.
function tryOp(a, op, b){
  if (op === '+') return { ok: true, r: a + b };
  if (op === '−'){
    if (a < b) return { ok: false, why: `${a} − ${b} would be negative` };
    if (a === b) return { ok: false, why: `${a} − ${b} would be zero` };
    return { ok: true, r: a - b };
  }
  if (op === '×'){
    if (a === 1 || b === 1) return { ok: false, why: `× 1 changes nothing` };
    return { ok: true, r: a * b };
  }
  if (op === '÷'){
    if (b === 1) return { ok: false, why: `÷ 1 changes nothing` };
    if (b === 0 || a % b !== 0) return { ok: false, why: `${a} ÷ ${b} is not a whole number` };
    return { ok: true, r: a / b };
  }
  return { ok: false, why: 'Pick + − × or ÷' };
}
const stepText = s => `${s.a} ${s.op} ${s.b} = ${s.r}`;
const stepsText = steps => steps.map(stepText).join(', ');

// Play a list of steps ({a, op, b}) on the starting numbers. Each step removes one tile of value a and one of value b
// and puts the result at the end. Returns the tiles left, or null if a step does not fit the rules or the tiles.
function replay(nums, steps){
  const t = nums.slice();
  for (const s of steps){
    const i = t.indexOf(s.a); if (i < 0) return null; t.splice(i, 1);
    const j = t.indexOf(s.b); if (j < 0) return null; t.splice(j, 1);
    const m = tryOp(s.a, s.op, s.b);
    if (!m.ok || m.r !== s.r) return null;
    t.push(m.r);
  }
  return t;
}

// ---- scoring ----
const bandOf = d => d === 0 ? 'exact' : d <= 5 ? 'near' : d <= 25 ? 'far' : 'miss';
function score(diff){
  if (diff == null) return 0;
  if (diff === 0) return 10;
  if (diff <= 5) return 7;
  if (diff <= 10) return 5;
  if (diff <= 25) return 2;
  return 0;
}
// The closest number the player has made so far (starting numbers do not count: you have to make something).
function closestMade(steps, target){
  let best = null;
  for (const s of steps){ const d = Math.abs(s.r - target); if (!best || d < best.diff) best = { value: s.r, diff: d }; }
  return best;
}
// 🌾 exact, 🌱 close (scored something), ▫️ missed
const emojiFor = sc => sc === 10 ? '🌾' : sc > 0 ? '🌱' : '▫️';

// ---- the solver ----
// Exhaustive breadth-first search over the numbers, one step per level, so the first exact answer found is a shortest
// one. States are the sorted multiset of tiles; each distinct state is expanded once per level. The last two levels
// (three tiles or fewer left) are walked without storing anything, which keeps it fast.
//   solve(nums, target, { maxSteps }) -> { exact, value, diff, steps: [{a, op, b, r}], n }
// With no exact answer it returns the closest number it can make (starting numbers count here, with no steps), and among
// equally close ones the one that needs the fewest steps. n is the number of expansions, for curiosity.
function solve(nums, target, opts){
  const N = nums.length, maxSteps = Math.min((opts && opts.maxSteps) || N - 1, N - 1);
  const best = { diff: Infinity, k: 0, value: null, steps: [] };
  let work = 0;
  const consider = (r, k, path, step) => {
    const d = r > target ? r - target : target - r;
    if (d < best.diff || (d === best.diff && k < best.k)){
      best.diff = d; best.k = k; best.value = r;
      best.steps = path.concat(step ? [step] : []);
    }
  };
  for (const v of nums) consider(v, 0, [], null);
  const done = () => ({ exact: best.diff === 0, value: best.value, diff: best.diff, steps: best.steps, n: work });
  if (best.diff === 0 || N < 2 || maxSteps < 1) return done();

  const sorted = nums.slice().sort((x, y) => x - y);
  const chain = st => { const p = []; for (let s = st; s && s.step; s = s.par) p.push(s.step); return p.reverse(); };
  // children of a sorted state, one callback per distinct (a, op, b)
  const expand = (arr, emit) => {
    const L = arr.length;
    for (let j = L - 1; j >= 1; j--){
      if (j < L - 1 && arr[j] === arr[j + 1]) continue;
      const a = arr[j];
      for (let i = j - 1; i >= 0; i--){
        if (i < j - 1 && arr[i] === arr[i + 1]) continue;
        const b = arr[i];
        for (let o = 0; o < 4; o++){
          let r;
          if (o === 0) r = a + b;
          else if (o === 1){ if (a === b) continue; r = a - b; }
          else if (o === 2){ if (b === 1) continue; r = a * b; }
          else { if (b === 1 || a % b) continue; r = a / b; }
          emit(r, i, j, a, o, b);
        }
      }
    }
  };
  const without = (arr, i, j, r) => { // arr minus indexes i<j, plus r, kept sorted
    const out = []; let put = false;
    for (let x = 0; x < arr.length; x++){
      if (x === i || x === j) continue;
      if (!put && r <= arr[x]){ out.push(r); put = true; }
      out.push(arr[x]);
    }
    if (!put) out.push(r);
    return out;
  };
  // the last levels: walk everything under a state without storing it
  const path = [];
  const hit = (a, o, b, r, k) => { // a result made at step k
    const d = r > target ? r - target : target - r;
    if (d < best.diff || (d === best.diff && k < best.k)){ best.diff = d; best.k = k; best.value = r; best.steps = path.concat([{ a, op: OPS[o], b, r }]); }
  };
  const tail = (arr, k) => {
    const L = arr.length;
    if (L < 2 || k >= maxSteps) return;
    if (L === 2){ // the final step: two tiles, up to four results
      const b = arr[0], a = arr[1]; work++;
      hit(a, 0, b, a + b, k + 1);
      if (a !== b) hit(a, 1, b, a - b, k + 1);
      if (b !== 1){ hit(a, 2, b, a * b, k + 1); if (a % b === 0) hit(a, 3, b, a / b, k + 1); }
      return;
    }
    expand(arr, (r, i, j, a, o, b) => {
      work++;
      hit(a, o, b, r, k + 1);
      if (k + 1 < maxSteps){ path.push({ a, op: OPS[o], b, r }); tail(without(arr, i, j, r), k + 1); path.pop(); }
    });
  };

  let cur = [{ nums: sorted, par: null, step: null }];
  for (let lvl = 0; lvl < maxSteps; lvl++){
    if (cur[0].nums.length <= 3){
      for (const st of cur){ path.length = 0; for (const s of chain(st)) path.push(s); tail(st.nums, lvl); }
      break;
    }
    const next = new Map();
    for (const st of cur){
      expand(st.nums, (r, i, j, a, o, b) => {
        work++;
        const step = { a, op: OPS[o], b, r };
        const d = r > target ? r - target : target - r;
        if (d < best.diff || (d === best.diff && lvl + 1 < best.k)){ best.diff = d; best.k = lvl + 1; best.value = r; best.steps = chain(st).concat([step]); }
        if (lvl + 1 < maxSteps){
          const child = without(st.nums, i, j, r), key = child.join(',');
          if (!next.has(key)) next.set(key, { nums: child, par: st, step });
        }
      });
    }
    if (best.diff === 0 && best.k <= lvl + 1) break; // nothing deeper can be shorter
    cur = [...next.values()];
    if (!cur.length) break;
  }
  return done();
}

// ---- seeded randomness ----
function mulberry32(a){
  return function(){
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const hash32 = (...xs) => { let h = 2166136261; for (const x of xs){ h ^= x | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; h = Math.imul(h, 0x85EBCA6B); h ^= h >>> 16; } return h >>> 0; };
const randInt = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));

// ---- puzzles ----
// cfg: { large: [min, max] how many of 25/50/75/100, target: [lo, hi], steps: [lo, hi] shortest solution length }
const DAILY_ROUNDS = [
  { name: 'Seedling', large: [1, 2], target: [20, 99], steps: [2, 4] },
  { name: 'Sapling', large: [2, 2], target: [100, 499], steps: [3, 5] },
  { name: 'Orchard', large: [2, 3], target: [500, 999], steps: [4, 5] },
];
const LEVELS = {
  easy: { name: 'Easy', large: [1, 2], target: [20, 199], steps: [2, 3] },
  medium: { name: 'Medium', large: [2, 2], target: [100, 599], steps: [3, 4] },
  hard: { name: 'Hard', large: [2, 3], target: [300, 999], steps: [4, 5] },
};

function pickNumbers(rng, cfg){
  const nl = randInt(rng, cfg.large[0], cfg.large[1]), pool = LARGE.slice(), nums = [];
  for (let i = 0; i < nl; i++) nums.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  const count = {};
  while (nums.length < 6){
    const v = randInt(rng, 1, 10);
    if ((count[v] || 0) >= 2) continue; // at most two of any small number
    count[v] = (count[v] || 0) + 1; nums.push(v);
  }
  return nums.sort((x, y) => y - x);
}
// Walk forward from the numbers with random legal moves; the number made last is a target that is reachable by construction.
function randomWalk(rng, nums, k){
  const t = nums.slice(); let last = null;
  for (let s = 0; s < k; s++){
    let done = false;
    for (let tries = 0; tries < 30 && !done; tries++){
      const i = Math.floor(rng() * t.length); let j = Math.floor(rng() * (t.length - 1)); if (j >= i) j++;
      let a = t[i], b = t[j]; if (a < b){ const x = a; a = b; b = x; }
      const q = rng(), op = q < .3 ? '+' : q < .45 ? '−' : q < .85 ? '×' : '÷';
      const m = tryOp(a, op, b); if (!m.ok) continue;
      const hi = Math.max(i, j), lo = Math.min(i, j); t.splice(hi, 1); t.splice(lo, 1); t.push(m.r); last = m.r; done = true;
    }
    if (!done) return last;
  }
  return last;
}
// A puzzle whose target is in the band and whose SHORTEST solution (checked by the solver) has the wanted length.
function makePuzzle(rng, cfg){
  for (let tries = 0; tries < 20000; tries++){
    const nums = pickNumbers(rng, cfg);
    const v = randomWalk(rng, nums, randInt(rng, cfg.steps[0], cfg.steps[1]));
    if (v == null || v < cfg.target[0] || v > cfg.target[1] || nums.includes(v)) continue;
    const sol = solve(nums, v, { maxSteps: cfg.steps[1] });
    if (sol.exact && sol.steps.length >= cfg.steps[0] && sol.steps.length <= cfg.steps[1])
      return { nums, target: v, steps: sol.steps.length };
  }
  throw new Error('could not build a puzzle');
}

// ---- the daily ----
const EPOCH = [2026, 11, 18]; // Daily No. 1 = 18 Dec 2026 (local date)
const dayIndex = (d) => { d = d || new Date(); return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(EPOCH[0], EPOCH[1], EPOCH[2])) / 864e5); };
// Three rounds, the same for everyone on a day. A pure function of the day number.
function daily(day){
  return DAILY_ROUNDS.map((cfg, r) => Object.assign({ round: r + 1, name: cfg.name }, makePuzzle(mulberry32(hash32(day, r, 0x4a7d)), cfg)));
}
function practice(level, seed){
  const cfg = LEVELS[level] || LEVELS.medium;
  return makePuzzle(mulberry32(seed >>> 0), cfg);
}

// ---- sharing ----
function shareText(day, scores){
  const total = scores.reduce((a, b) => a + b, 0);
  return `Harvest No. ${day + 1} · ${total}/30\n${scores.map(emojiFor).join('')}`;
}

const API = { OPS, LARGE, tryOp, stepText, stepsText, replay, score, bandOf, closestMade, emojiFor, solve, mulberry32, hash32,
  DAILY_ROUNDS, LEVELS, pickNumbers, makePuzzle, EPOCH, dayIndex, daily, practice, shareText };
if (typeof module !== 'undefined' && module.exports) module.exports = API;
root.HarvestCore = API;
})(typeof window !== 'undefined' ? window : globalThis);
