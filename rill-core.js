// Rill: the rules, solver and generator for the cross-sums puzzle. No DOM in here, so tools/test-rill.js and
// tools/generate-rill.js can run it in Node (module.exports) and rill.html in the browser (window.Rill).
//
// The grid is n x n including a clue row (row 0) and a clue column (column 0). A white cell holds a digit 1-9.
// A run is a maximal row (across) or column (down) of 2 or more white cells; its digits are all different and add
// up to the clue held by the black cell just before it. Every white cell sits in exactly one across and one down run.
//
// A puzzle travels as a string of n*n characters: '.' for a black cell, '1'-'9' for a white cell's solution digit.
// The clues are worked out from it (runs and their sums), so the string is all a game needs to save.
//
//   fromString(str) / fromSpec(lines)  a puzzle: { n, w, sol, runs, runOf, ac, dc, str }
//   logicSolve(p)                      a human-style solver: no guessing, returns { solved, tier, ... }
//   countSolutions(p, limit)           exhaustive search, independent of the logic solver
//   rate(p)                            { solved, unique, level 1-3, ... }
//   generate(size, seed)               a unique, logic-solvable puzzle; same seed, same puzzle
//   daily(day)                         the quick puzzle for a day (the pre-made list, or built from the day's seed)
(function(root){
'use strict';

// ---- digit sets as bit masks (digit d is bit d-1) ----
const FULL = 511, bit = d => 1 << (d - 1);
const POP = new Uint8Array(512), SUMM = new Uint16Array(512);
for (let m = 1; m < 512; m++){ POP[m] = POP[m >> 1] + (m & 1); for (let d = 1; d <= 9; d++) if (m & bit(d)) SUMM[m] += d; }
const COMBOS = []; for (let n = 0; n <= 9; n++) COMBOS.push([]);
for (let m = 1; m < 512; m++) (COMBOS[POP[m]][SUMM[m]] ||= []).push(m);
const NONE = [];
const combos = (n, s) => (n >= 1 && n <= 9 && COMBOS[n][s]) || NONE;               // masks of n different digits adding to s
const digitsOf = m => { const a = []; for (let d = 1; d <= 9; d++) if (m & bit(d)) a.push(d); return a; };
// MINS[used][k] / MAXS[used][k]: smallest / largest total of k digits that are not in `used` (99 / -1 when there aren't k)
const MINS = new Int16Array(512 * 10).fill(99), MAXS = new Int16Array(512 * 10).fill(-1);
for (let u = 0; u < 512; u++){
  const free = []; for (let d = 1; d <= 9; d++) if (!(u & bit(d))) free.push(d);
  MINS[u * 10] = 0; MAXS[u * 10] = 0;
  for (let k = 1; k <= free.length; k++){
    let a = 0, b = 0; for (let j = 0; j < k; j++){ a += free[j]; b += free[free.length - 1 - j]; }
    MINS[u * 10 + k] = a; MAXS[u * 10 + k] = b;
  }
}

// ---- puzzles ----
function runsFor(n, w, sol){
  const runs = [], runOf = new Int16Array(n * n * 2).fill(-1);
  for (let dir = 0; dir < 2; dir++){
    for (let a = 0; a < n; a++){
      let b = 0;
      while (b < n){
        const at = k => dir === 0 ? a * n + k : k * n + a;
        if (!w[at(b)]){ b++; continue; }
        const s = b; while (b < n && w[at(b)]) b++;
        if (b - s < 2) continue;
        const cells = []; let sum = 0;
        for (let k = s; k < b; k++){ cells.push(at(k)); if (sol) sum += sol[at(k)]; }
        const id = runs.length;
        runs.push({ id, dir, cells, sum, clue: s >= 1 ? at(s - 1) : -1 });
        for (const c of cells) runOf[c * 2 + dir] = id;
      }
    }
  }
  return { runs, runOf };
}
function build(n, w, sol, sums){
  const { runs, runOf } = runsFor(n, w, sol);
  if (sums) runs.forEach((r, i) => { r.sum = sums[i]; });
  const ac = new Int16Array(n * n), dc = new Int16Array(n * n);
  for (const r of runs) if (r.clue >= 0) (r.dir === 0 ? ac : dc)[r.clue] = r.sum;
  let str = null;
  if (sol){ str = ''; for (let i = 0; i < n * n; i++) str += w[i] ? sol[i] : '.'; }
  return { n, w, sol, runs, runOf, ac, dc, str, whites: w.reduce((a, v) => a + v, 0) };
}
function fromString(str){
  const len = str.length, n = Math.round(Math.sqrt(len));
  if (n * n !== len) throw new Error('not a square grid');
  const w = new Uint8Array(len), sol = new Uint8Array(len);
  for (let i = 0; i < len; i++){ const c = str.charCodeAt(i) - 48; if (c >= 1 && c <= 9){ w[i] = 1; sol[i] = c; } }
  return build(n, w, sol);
}
// A puzzle from clues alone (no solution), for hand-made cases. One string per row, cells split by spaces:
// '.' a white cell, '#' a black cell with no clue, 'A/D' a clue cell with across clue A and down clue D (either may be empty).
function fromSpec(lines){
  const rows = lines.map(l => l.trim().split(/\s+/)), n = rows.length;
  const w = new Uint8Array(n * n), acl = new Int16Array(n * n), dcl = new Int16Array(n * n);
  rows.forEach((row, r) => { if (row.length !== n) throw new Error('row ' + r + ' has ' + row.length + ' cells, expected ' + n);
    row.forEach((t, c) => { const i = r * n + c;
      if (t === '.') w[i] = 1;
      else if (t !== '#'){ const [a, d] = t.split('/'); acl[i] = +a || 0; dcl[i] = +d || 0; } }); });
  const { runs } = runsFor(n, w, null);
  const sums = runs.map(r => r.clue >= 0 ? (r.dir === 0 ? acl : dcl)[r.clue] : 0);
  return build(n, w, null, sums);
}
// Is this a well-formed puzzle? Returns a list of problems (empty when fine).
function check(p, maxRun = 9){
  const bad = [], { n, w } = p;
  for (let i = 0; i < n * n; i++){
    const r = (i / n) | 0, c = i % n;
    if (w[i] && (r === 0 || c === 0)) bad.push('white cell in the clue row or column at ' + i);
    if (w[i] && (p.runOf[i * 2] < 0 || p.runOf[i * 2 + 1] < 0)) bad.push('cell ' + i + ' is not in both an across and a down run');
  }
  for (const r of p.runs){
    if (r.cells.length > maxRun) bad.push('run longer than ' + maxRun);
    if (r.clue < 0) bad.push('run with no clue cell');
    if (!combos(r.cells.length, r.sum).length) bad.push('impossible clue ' + r.sum + ' in ' + r.cells.length);
    if (p.sol){ let s = 0, seen = 0; for (const c of r.cells){ s += p.sol[c]; seen |= bit(p.sol[c]); } if (s !== r.sum || POP[seen] !== r.cells.length) bad.push('solution breaks a run'); }
  }
  // all white cells joined up
  const first = w.indexOf(1); if (first >= 0){
    const seen = new Uint8Array(n * n), st = [first]; seen[first] = 1; let k = 0;
    while (st.length){ const i = st.pop(); k++; for (const j of [i - 1, i + 1, i - n, i + n]) if (j >= 0 && j < n * n && w[j] && !seen[j] && !((j % n === 0 && i % n === n - 1) || (i % n === 0 && j % n === n - 1))){ seen[j] = 1; st.push(j); } }
    if (k !== p.whites) bad.push('white cells are not all connected');
  }
  return bad;
}

// ---- the logic solver ----
// Candidates are kept per white cell. Two tiers of reasoning, each applied run by run until nothing changes:
//   Tier 1  combinations: a run of n cells adding to s can only use the digit sets (combinations) of n different digits that add
//           to s. Digits outside every combination that still fits the cells go; a digit in every combination that only one cell
//           can hold goes there; a cell down to one digit removes it from the rest of its runs. Because each cell sits in two runs,
//           what one run rules out narrows the other (the crossing). A run with one combination is a "unique combination" run.
//   Tier 2  exact support: keep a digit in a cell only if the whole run can still be filled with it (different digits, right sum,
//           every cell within its own candidates). This finds what combinations miss, like two cells that share two candidates.
// A puzzle is "logic-solvable" when these alone fill every cell.
const MEMO = new Int8Array(10 * 512), SEEN = new Uint32Array(10 * 512); let STAMP = 0;
function exactSupport(cands, s, out){
  const n = cands.length; STAMP++;
  MEMO.fill(-1, 0, (n + 1) * 512);
  const fin = (k, used) => {
    if (k === n) return SUMM[used] === s ? 1 : 0;
    const key = k * 512 + used; let m = MEMO[key]; if (m >= 0) return m;
    m = 0; const rem = s - SUMM[used], left = n - k;
    if (rem >= MINS[used * 10 + left] && rem <= MAXS[used * 10 + left]){
      for (let d = 1; d <= 9 && !m; d++) if ((cands[k] & bit(d)) && !(used & bit(d)) && fin(k + 1, used | bit(d))) m = 1;
    }
    return (MEMO[key] = m);
  };
  if (!fin(0, 0)) return false;
  let layer = [0];
  for (let k = 0; k < n; k++){
    const next = []; let sup = 0; const base = (k + 1) * 512;
    for (let li = 0; li < layer.length; li++){
      const used = layer[li];
      for (let d = 1; d <= 9; d++){
        const b = bit(d);
        if ((cands[k] & b) && !(used & b) && fin(k + 1, used | b)){
          sup |= b; const u2 = used | b;
          if (SEEN[base + u2] !== STAMP){ SEEN[base + u2] = STAMP; next.push(u2); }
        }
      }
    }
    out[k] = sup; layer = next;
  }
  return true;
}

function logicSolve(p, opt){
  opt = opt || {};
  const maxTier = opt.maxTier || 2, { n, w, runs } = p, len = n * n;
  const cand = new Uint16Array(len); for (let i = 0; i < len; i++) if (w[i]) cand[i] = FULL;
  const res = { solved: false, tier: 1, tier1: 0, tier2: 0, passes: 0, contradiction: false, order: [], cand, grid: new Uint8Array(len) };
  const known = new Uint8Array(len), order = res.order;
  const note = () => { for (let i = 0; i < len; i++) if (w[i] && !known[i] && POP[cand[i]] === 1){ known[i] = 1; order.push(i); } };
  const tmp = new Array(10), cellTick = new Int32Array(len), runTick = new Int32Array(runs.length).fill(-1); let ticks = 0;
  // one run, tier 1. Returns true if something changed, -1 on a contradiction
  function tier1(r){
    const cs = r.cells, k = cs.length;
    let union = 0, fixed = 0;
    for (const c of cs){ union |= cand[c]; if (POP[cand[c]] === 1){ if (fixed & cand[c]) return -1; fixed |= cand[c]; } }
    let cu = 0, inter = FULL, any = false;
    for (const m of combos(k, r.sum)) if (!(m & ~union) && (m & fixed) === fixed){ cu |= m; inter &= m; any = true; }
    if (!any) return -1;
    let changed = false;
    for (const c of cs){
      const old = cand[c]; let nc = old & cu; if (POP[old] !== 1) nc &= ~fixed;
      if (!nc) return -1;
      if (nc !== old){ cand[c] = nc; changed = true; cellTick[c] = ++ticks; }
    }
    const req = inter & ~fixed;
    for (let d = 1; d <= 9; d++) if (req & bit(d)){
      let at = -1, cnt = 0; for (const c of cs) if (cand[c] & bit(d)){ cnt++; at = c; }
      if (!cnt) return -1;
      if (cnt === 1 && cand[at] !== bit(d)){ cand[at] = bit(d); changed = true; cellTick[at] = ++ticks; }
    }
    return changed;
  }
  function tier2(r){
    const cs = r.cells, k = cs.length;
    let latest = 0; for (const c of cs) if (cellTick[c] > latest) latest = cellTick[c];
    if (latest <= runTick[r.id]) return false; // nothing in this run has changed since it was last checked
    for (let j = 0; j < k; j++) tmp[j] = cand[cs[j]];
    const sup = new Array(k);
    if (!exactSupport(tmp.slice(0, k), r.sum, sup)) return -1;
    let changed = false;
    for (let j = 0; j < k; j++){ const nc = cand[cs[j]] & sup[j]; if (!nc) return -1; if (nc !== cand[cs[j]]){ cand[cs[j]] = nc; changed = true; cellTick[cs[j]] = ++ticks; } }
    runTick[r.id] = ticks;
    return changed;
  }
  note();
  for (;;){
    res.passes++;
    let any = false;
    for (const r of runs){ const c = tier1(r); if (c === -1){ res.contradiction = true; return finish(); } if (c){ any = true; res.tier1++; } }
    note();
    if (any) continue;
    if (maxTier < 2) break;
    for (const r of runs){ const c = tier2(r); if (c === -1){ res.contradiction = true; return finish(); } if (c){ any = true; res.tier2++; res.tier = 2; } } // then back to tier 1
    note();
    if (!any) break;
  }
  return finish();
  function finish(){
    let all = !res.contradiction;
    for (let i = 0; i < len; i++) if (w[i]){ if (POP[cand[i]] === 1) res.grid[i] = digitsOf(cand[i])[0]; else all = false; }
    res.solved = all;
    return res;
  }
}

// ---- exhaustive search (does not use the logic solver) ----
// Fills the most constrained cell first, trying every digit that keeps its two runs possible. Stops at `limit` solutions.
function solveAll(p, limit, want){
  const { n, w, runs } = p, len = n * n;
  const cells = []; for (let i = 0; i < len; i++) if (w[i]) cells.push(i);
  const used = new Int32Array(runs.length), rem = new Int32Array(runs.length), left = new Int32Array(runs.length);
  runs.forEach((r, i) => { rem[i] = r.sum; left[i] = r.cells.length; });
  const val = new Uint8Array(len), out = []; let count = 0, nodes = 0;
  const allowed = i => {
    const a = p.runOf[i * 2], d = p.runOf[i * 2 + 1]; let m = 0;
    for (let x = 1; x <= 9; x++){
      const b = bit(x); if ((used[a] | used[d]) & b) continue;
      const ra = rem[a] - x, rd = rem[d] - x, la = left[a] - 1, ld = left[d] - 1, ua = used[a] | b, ud = used[d] | b;
      if (ra < MINS[ua * 10 + la] || ra > MAXS[ua * 10 + la] || rd < MINS[ud * 10 + ld] || rd > MAXS[ud * 10 + ld]) continue;
      m |= b;
    }
    return m;
  };
  (function dfs(done){
    if (count >= limit) return;
    nodes++;
    if (done === cells.length){ count++; if (want) out.push(Uint8Array.from(val)); return; }
    let best = -1, bm = 0, bc = 99;
    for (const i of cells){
      if (val[i]) continue;
      const m = allowed(i), c = POP[m];
      if (c < bc){ best = i; bm = m; bc = c; if (c <= 1) break; }
    }
    if (bc === 0) return;
    const a = p.runOf[best * 2], d = p.runOf[best * 2 + 1];
    for (let x = 1; x <= 9 && count < limit; x++){
      const b = bit(x); if (!(bm & b)) continue;
      val[best] = x; used[a] |= b; used[d] |= b; rem[a] -= x; rem[d] -= x; left[a]--; left[d]--;
      dfs(done + 1);
      val[best] = 0; used[a] &= ~b; used[d] &= ~b; rem[a] += x; rem[d] += x; left[a]++; left[d]++;
    }
  })(0);
  return want ? out : count;
}
const countSolutions = (p, limit = 2) => solveAll(p, limit, false);
const solutions = (p, limit = 2) => solveAll(p, limit, true);

// Difficulty: level 1 needs only combinations (tier 1); level 2 needs exact support up to 9 times; level 3 needs it more often.
function rate(p, o){
  o = o || {};
  const lg = logicSolve(p), res = { solved: lg.solved, tier: lg.tier, tier2: lg.tier2, level: 0, unique: null, label: '' };
  if (lg.solved) res.level = lg.tier === 1 ? 1 : lg.tier2 <= 9 ? 2 : 3;
  res.label = ['Not solvable by logic', 'Easy', 'Medium', 'Hard'][res.level];
  if (o.unique !== false) res.unique = countSolutions(p, 2) === 1;
  return res;
}

// ---- random numbers ----
function rng(seed){ // mulberry32: the same seed always gives the same stream, in any browser or Node
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.int = k => Math.floor(f() * k);
  return f;
}
const mix = (a, b) => { let h = Math.imul((a ^ 0x9E3779B9) >>> 0, 0x85EBCA6B) ^ Math.imul((b + 0x7F4A7C15) >>> 0, 0xC2B2AE35); h ^= h >>> 13; h = Math.imul(h, 0x27D4EB2F); return (h ^ (h >>> 15)) >>> 0; };

// ---- the generator ----
const FLAT = [1, 1, 1, 1, 1, 1, 1, 1, 1];
const WT = [3, 2, 1, 1, 1, 1, 1, 2, 3]; // digit weights for the solution: more 1s, 2s, 8s and 9s mean more forced runs
// small / medium / large are the practice sizes (the ids stay, so saves keep working); the page calls them Quick, Classic and Big.
// daily is the 6x6 board (5x5 playable) for the Daily: short runs, few 4s, and at least minForced runs whose sum has only one
// digit combination (3 in two, 17 in two, 6 in three...), so there is always an easy way in.
const SIZES = {
  daily:  { n: 6,  maxRun: 4, asym: 1, splitRun: 3, mixRun: .35, maxFours: 2, minForced: 3, minWhite: 14, targetSpread: 4, maxWhite: 20, weights: WT, name: 'Quick' },
  small:  { n: 6,  maxRun: 4, asym: 1, splitRun: 3, mixRun: .5, maxFours: 3, minForced: 2, minWhite: 14, targetSpread: 5, maxWhite: 21, weights: WT, name: 'Quick' },
  medium: { n: 8,  maxRun: 4, minWhite: 28, targetSpread: 6, maxWhite: 45, weights: WT, name: 'Classic' },
  large:  { n: 10, maxRun: 4, minWhite: 40, targetSpread: 6, maxWhite: 70, weights: WT, name: 'Big' },
};
const forcedRuns = p => p.runs.reduce((a, r) => a + (combos(r.cells.length, r.sum).length === 1 ? 1 : 0), 0);
// Layout: row 0 and column 0 are black clue cells. The rest starts all white and black cells are added, in pairs turned half way
// round for a tidy look, first to split runs longer than maxRun, then at random down to a target number of white cells. A black
// cell is only added if it leaves no run of one cell and keeps the white cells joined up.
function genLayout(S, rnd){
  for (let k = 0; k < 8; k++){ const w = genLayout1(S, rnd); if (w.some(x => x)) return w; }
  return new Uint8Array(S.n * S.n);
}
function genLayout1(S, rnd){
  const n = S.n, len = n * n, w = new Uint8Array(len);
  const splitRun = S.splitRun && !(S.mixRun && rnd() < S.mixRun) ? S.splitRun : S.maxRun; // quick boards split down to 3, and now and then allow a 4
  for (let r = 1; r < n; r++) for (let c = 1; c < n; c++) w[r * n + c] = 1;
  const mir = S.asym ? (i => i) : (i => (n - ((i / n) | 0)) * n + (n - i % n)); // the half-turn partner (asym: none, for small boards where symmetry leaves too few shapes)
  const lineOK = (a, dir) => { // no white run of exactly one cell in this row (dir 0) or column (dir 1)
    let b = 1; const at = k => dir === 0 ? a * n + k : k * n + a;
    while (b < n){ if (!w[at(b)]){ b++; continue; } const s = b; while (b < n && w[at(b)]) b++; if (b - s === 1) return false; }
    return true;
  };
  const okAt = i => { const r = (i / n) | 0, c = i % n; return lineOK(r, 0) && lineOK(c, 1); };
  const connected = () => {
    let first = -1, tot = 0; for (let i = 0; i < len; i++) if (w[i]){ tot++; if (first < 0) first = i; }
    if (first < 0) return false;
    const seen = new Uint8Array(len), st = [first]; seen[first] = 1; let k = 0;
    while (st.length){ const x = st.pop(); k++; const r = (x / n) | 0, c = x % n;
      if (c > 1 && w[x - 1] && !seen[x - 1]){ seen[x - 1] = 1; st.push(x - 1); }
      if (c < n - 1 && w[x + 1] && !seen[x + 1]){ seen[x + 1] = 1; st.push(x + 1); }
      if (r > 1 && w[x - n] && !seen[x - n]){ seen[x - n] = 1; st.push(x - n); }
      if (r < n - 1 && w[x + n] && !seen[x + n]){ seen[x + n] = 1; st.push(x + n); } }
    return k === tot;
  };
  const tryBlack = i => { // blacken i and its mirror, then any cell left alone in a run of one; keep it if the grid is still good
    const keep = w.slice();
    w[i] = 0; w[mir(i)] = 0;
    for (let again = true, guard = 0; again && guard < 30; guard++){
      again = false;
      for (let x = 0; x < len; x++) if (w[x]){
        const r = (x / n) | 0, c = x % n, left = c > 1 && w[x - 1], right = c < n - 1 && w[x + 1], up = r > 1 && w[x - n], down = r < n - 1 && w[x + n];
        if (!left && !right || !up && !down){ w[x] = 0; w[mir(x)] = 0; again = true; } // alone in its row or column
      }
    }
    let wh = 0; for (let x = 0; x < len; x++) wh += w[x];
    if (wh >= S.minWhite && connected()) return true;
    w.set(keep); return false;
  };
  const longRuns = (lim = splitRun) => {
    const out = [];
    for (let dir = 0; dir < 2; dir++) for (let a = 1; a < n; a++){
      const at = k => dir === 0 ? a * n + k : k * n + a; let b = 1;
      while (b < n){ if (!w[at(b)]){ b++; continue; } const s = b; while (b < n && w[at(b)]) b++; if (b - s > lim) out.push([dir, a, s, b - s]); }
    }
    return out;
  };
  for (let guard = 0; guard < 400; guard++){
    const lr = longRuns(); if (!lr.length) break;
    const [dir, a, s, L] = lr[rnd.int(lr.length)], at = k => dir === 0 ? a * n + k : k * n + a;
    const pos = []; for (let p = 0; p < L; p++) if (p !== 1 && L - 1 - p !== 1) pos.push(p);
    for (let x = pos.length - 1; x > 0; x--){ const y = rnd.int(x + 1); [pos[x], pos[y]] = [pos[y], pos[x]]; }
    // try each split, keep the one that costs the fewest white cells (a split can strand cells in the crossing lines)
    let bestI = -1, bestW = -1;
    for (const p of pos){
      const keep = w.slice();
      if (tryBlack(at(s + p))){ let wh = 0; for (let x = 0; x < len; x++) wh += w[x]; if (wh > bestW + (rnd() < .3 ? 0 : 0) ){ bestW = wh; bestI = at(s + p); } w.set(keep); }
    }
    if (bestI >= 0) tryBlack(bestI);
  }
  const target = S.minWhite + rnd.int(Math.max(1, S.targetSpread));
  let whites = 0; for (let i = 0; i < len; i++) whites += w[i];
  const order = []; for (let i = 0; i < len; i++) if (w[i]) order.push(i);
  for (let x = order.length - 1; x > 0; x--){ const y = rnd.int(x + 1); [order[x], order[y]] = [order[y], order[x]]; }
  for (const i of order){ if (whites <= target) break; if (w[i] && tryBlack(i)){ whites = 0; for (let k = 0; k < len; k++) whites += w[k]; } }
  if (longRuns(S.maxRun).length) w.fill(0);
  return w;
}
// Fill white cells with digits so that no run repeats one (random order, backtracking). Returns the solution grid, or null.
function pickOrder(wt, rnd, allowed){ // digits in a random order, heavier weights tending to come first (plain arithmetic only, so every engine agrees)
  const left = allowed.slice(), out = [];
  while (left.length){
    let total = 0; for (const x of left) total += wt[x - 1];
    let r = rnd() * total, k = 0;
    while (k < left.length - 1 && r >= wt[left[k] - 1]){ r -= wt[left[k] - 1]; k++; }
    out.push(left[k]); left.splice(k, 1);
  }
  return out;
}
function fillDigits(n, w, runs, runOf, rnd, wt){
  const cells = []; for (let i = 0; i < n * n; i++) if (w[i]) cells.push(i);
  const used = new Int32Array(runs.length), sol = new Uint8Array(n * n); let nodes = 0;
  const go = k => {
    if (k === cells.length) return true;
    if (++nodes > 4000) return false;
    const i = cells[k], a = runOf[i * 2], d = runOf[i * 2 + 1];
    for (const x of pickOrder(wt, rnd, [1, 2, 3, 4, 5, 6, 7, 8, 9])){
      const b = bit(x); if ((used[a] | used[d]) & b) continue;
      sol[i] = x; used[a] |= b; used[d] |= b;
      if (go(k + 1)) return true;
      used[a] &= ~b; used[d] &= ~b; sol[i] = 0;
    }
    return false;
  };
  return go(0) ? sol : null;
}
// One try: a layout and a fill, then a repair loop. While the puzzle has a second solution (or the logic solver gets stuck),
// one of the cells that are still open is given a different digit, which changes the sums of its two runs, and we look again.
// Returns { puzzle, level, tier2 } or null.
function attempt(S, rnd, o){
  const w = genLayout(S, rnd);
  let whites = 0; for (let i = 0; i < w.length; i++) whites += w[i];
  if (whites < S.minWhite || whites > S.maxWhite) return null;
  const { runs, runOf } = runsFor(S.n, w, null);
  if (!runs.length) return null;
  if (S.maxFours != null && runs.filter(r => r.cells.length >= 4).length > S.maxFours) return null;
  let sol = null;
  for (let t = 0; t < 3 && !sol; t++) sol = fillDigits(S.n, w, runs, runOf, rnd, S.weights || FLAT);
  if (!sol) return null;
  const tries = o.repairs == null ? 60 : o.repairs;
  for (let t = 0; t <= tries; t++){
    const p = build(S.n, w, sol);
    if (check(p, S.maxRun).length) return null;
    const lg = logicSolve(p);
    let open = [];
    if (lg.solved){
      const level = lg.tier === 1 ? 1 : lg.tier2 <= 9 ? 2 : 3;
      if (countSolutions(p, 2) === 1){
        if (S.minForced && forcedRuns(p) < S.minForced) return null;
        if (!o.level || level === o.level || (o.orHarder && level > o.level)) return { puzzle: p, level, tier2: lg.tier2 };
        return null;
      }
    }
    if (t === tries) return null;
    // cells to change: the ones the logic left open (or, if it solved but a second solution exists, where that one differs)
    if (lg.solved){ const other = solveAll(p, 2, true).find(x => x.some((v, i) => v !== sol[i])); if (other) for (let i = 0; i < other.length; i++) if (w[i] && other[i] !== sol[i]) open.push(i); }
    else for (let i = 0; i < w.length; i++) if (w[i] && POP[lg.cand[i]] > 1) open.push(i);
    if (!open.length) return null;
    let done = false;
    for (let k = 0; k < 6 && !done; k++){
      const i = open[rnd.int(open.length)], a = runOf[i * 2], d = runOf[i * 2 + 1];
      let usedM = 0; for (const c of runs[a].cells) if (c !== i) usedM |= bit(sol[c]); for (const c of runs[d].cells) if (c !== i) usedM |= bit(sol[c]);
      const opts = []; for (let x = 1; x <= 9; x++) if (x !== sol[i] && !(usedM & bit(x))) opts.push(x);
      if (opts.length){ sol[i] = pickOrder(S.weights || FLAT, rnd, opts)[0]; done = true; }
    }
    if (!done) return null;
  }
  return null;
}
// generate('medium', seed): the same seed always gives the same puzzle. Returns { str, level, attempts } .
function generate(size, seed, o){
  o = o || {}; const S = Object.assign({}, SIZES[size], o.override); if (!SIZES[size]) throw new Error('unknown size ' + size);
  const rnd = rng(seed), max = o.maxAttempts || 20000;
  for (let a = 1; a <= max; a++){
    const r = attempt(S, rnd, o);
    if (r) return { str: r.puzzle.str, level: r.level, tier2: r.tier2, attempts: a };
  }
  throw new Error('no puzzle found for ' + size + ' seed ' + seed);
}
// The same, in slices that hand control back to the page so it stays responsive. onTick() is called between slices.
function generateAsync(size, seed, o){
  o = o || {}; const S = SIZES[size], rnd = rng(seed);
  return new Promise((resolve, reject) => {
    let a = 0;
    const slice = () => {
      const t0 = Date.now();
      while (Date.now() - t0 < 24){
        a++; const r = attempt(S, rnd, o);
        if (r) return resolve({ str: r.puzzle.str, level: r.level, tier2: r.tier2, attempts: a });
        if (a > 40000) return reject(new Error('no puzzle found'));
      }
      if (o.onTick) o.onTick(a);
      setTimeout(slice, 0);
    };
    slice();
  });
}

// ---- the daily ----
// One small Gentle puzzle a day: 6x6 (5x5 playable), runs of 2 to 4 cells (mostly 2 and 3), solved by combinations alone.
const EPOCH = [2026, 11, 18];                    // No. 1: 18 December 2026 (month is 0-based), the day index 0
const DAILY_DAYS = 730;
const DAILY_SIZE = 'daily', DAILY_LEVEL = 1;
const dailySeed = day => mix(0x52494C4C, day + 1);
function makeDaily(day){ return generate(DAILY_SIZE, dailySeed(day), { level: DAILY_LEVEL }).str; }
function daily(day, list){
  list = list || (typeof globalThis !== 'undefined' && globalThis.RILL_DAILY);
  if (list && day >= 0 && day < list.length && list[day]) return list[day];
  return makeDaily(day);
}

const api = { SIZES, combos, digitsOf, bit, POP, SUMM, fromString, fromSpec, check, logicSolve, countSolutions, solutions, rate,
              rng, mix, generate, generateAsync, attempt, genLayout, daily, makeDaily, dailySeed, forcedRuns, EPOCH, DAILY_DAYS, DAILY_SIZE, DAILY_LEVEL, exactSupport };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Rill = api;
})(typeof self !== 'undefined' ? self : this);
