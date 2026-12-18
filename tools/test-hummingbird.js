// Checks hummingbird-core.js: the daily is the same for everyone and different each day, every generated question has the
// right whole-number answer (checked by re-reading the question text), difficulty ramps, scoring, streaks and share text.
// Run: node tools/test-hummingbird.js
'use strict';
const H = require('../hummingbird-core.js');
let fails = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('FAIL', msg); } };

// Work out a question's answer from its text alone, independent of the generator
function solve(q) {
  let m;
  if ((m = /^(\d+) \+ (\d+)$/.exec(q))) return +m[1] + +m[2];
  if ((m = /^(\d+) − (\d+)$/.exec(q))) return +m[1] - +m[2];
  if ((m = /^(\d+) × (\d+)$/.exec(q))) return +m[1] * +m[2];
  if ((m = /^(\d+) ÷ (\d+)$/.exec(q))) return +m[1] / +m[2];
  if ((m = /^Double (\d+)$/.exec(q))) return +m[1] * 2;
  if ((m = /^Half of (\d+)$/.exec(q))) return +m[1] / 2;
  if ((m = /^(\d+)% of (\d+)$/.exec(q))) return +m[1] * +m[2] / 100;
  if ((m = /^(\d+)²$/.exec(q))) return +m[1] * +m[1];
  return NaN;
}
const sameSeq = (a, b) => a.length === b.length && a.every((x, i) => x.q === b[i].q && x.a === b[i].a && x.tp === b[i].tp && x.lv === b[i].lv);

// ---- days and the daily sequence ----
ok(H.dayIndex(new Date(2026, 11, 18)) === 0, 'No. 1 is 18 Dec 2026');
ok(H.dayIndex(new Date(2026, 11, 19, 23, 59)) === 1, 'the next local day is No. 2');
ok(H.dayIndex(new Date(2027, 0, 1)) === 14, '1 Jan 2027 is day 14');
ok(sameSeq(H.dailyQuestions(0), H.dailyQuestions(0)), 'the same day gives the same sequence');
ok(sameSeq(H.dailyQuestions(41), H.dailyQuestions(41, 300)), 'default length is 300');
ok(!sameSeq(H.dailyQuestions(0), H.dailyQuestions(1)), 'different days give different sequences');
ok(H.dailyQuestions(5, 50).every((q, i) => q.q === H.dailyQuestions(5, 300)[i].q), 'a shorter sequence is a prefix of a longer one');
let distinctDays = new Set();
for (let d = 0; d < 730; d++) distinctDays.add(H.dailyQuestions(d, 12).map(q => q.q).join('|'));
ok(distinctDays.size === 730, '730 days all start differently');

// ---- every question over 10,000 generated: right answer, whole, positive, no negatives or fractions ----
const seen = { add: 0, mul: 0, div: 0, dbl: 0, pct: 0, sq: 0 }, ops = { '+': 0, '−': 0, half: 0, double: 0 };
let n = 0, maxAns = 0, big3 = 0;
const checkQ = q => {
  n++; seen[q.tp]++;
  ok(Number.isInteger(q.a) && q.a >= 1, `whole positive answer: ${q.q} = ${q.a}`);
  ok(solve(q.q) === q.a, `answer matches the text: ${q.q} = ${q.a} (text says ${solve(q.q)})`);
  ok(q.lv >= 1 && q.lv <= 10, 'level in range');
  ok(/^[\d]+$/.test(String(q.a)) && !String(q.a).startsWith('0'), 'plain digits, no leading zero');
  const nums = q.q.match(/\d+/g).map(Number);
  ok(nums.every(x => Number.isInteger(x) && x > 0), `operands are whole numbers: ${q.q}`);
  maxAns = Math.max(maxAns, q.a);
  if (q.tp === 'add') { if (q.q.includes('+')) ops['+']++; else ops['−']++; if (nums.some(x => x >= 100)) big3++; }
  if (q.tp === 'div') ok(nums[0] % nums[1] === 0 && nums[1] >= 2 && nums[1] <= 12 && q.a <= 12, `exact division fact: ${q.q}`);
  if (q.tp === 'mul') ok(nums[0] <= 12 && nums[1] <= 12, `times table up to 12: ${q.q}`);
  if (q.tp === 'sq') ok(nums[0] <= 15, `square up to 15: ${q.q}`);
  if (q.tp === 'pct') { ok([10, 20, 25, 50, 75].includes(nums[0]), `allowed percentage: ${q.q}`); ok(nums[1] % 10 === 0, `round number: ${q.q}`); }
  if (q.tp === 'dbl') { if (q.q.startsWith('Half')) { ops.half++; ok(nums[0] % 2 === 0, 'half of an even number'); } else ops.double++; }
};
for (let d = 0; d < 34; d++) H.dailyQuestions(d, 300).forEach(checkQ); // 10,200 daily questions
for (const tp of H.TOPICS.map(t => t.id)) for (let lv = 1; lv <= 10; lv++) { const r = H.rng(H.hash(tp + lv)); for (let i = 0; i < 300; i++) checkQ(H.generate(tp, lv, r)); }
ok(n >= 10000, `checked over 10,000 questions (${n})`);
ok(Object.values(seen).every(c => c > 500), 'every topic appears plenty: ' + JSON.stringify(seen));
ok(ops['+'] > 0 && ops['−'] > 0 && ops.half > 0 && ops.double > 0, 'both directions of add/subtract and doubles/halves appear');
ok(big3 > 0, 'some 3-digit add/subtract at higher levels');
ok(maxAns <= 1998, 'answers stay within four digits');

// subtraction never goes negative, by exhaustive generation at every level
for (let lv = 1; lv <= 10; lv++) { const r = H.rng(lv); for (let i = 0; i < 2000; i++) { const q = H.generate('add', lv, r); ok(q.a > 0, 'add/sub positive at level ' + lv); } }

// ---- difficulty ramp ----
ok(H.rampLevel(0) === 1 && H.rampLevel(100) === 10, 'ramp starts at 1 and tops out at 10');
let mono = true; for (let i = 1; i < 120; i++) if (H.rampLevel(i) < H.rampLevel(i - 1)) mono = false;
ok(mono, 'ramp never goes down');
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
let blocks = [[], [], [], []];
for (let d = 0; d < 60; d++) H.dailyQuestions(d).forEach((q, i) => { ok(q.lv <= H.rampLevel(i), 'never harder than the ramp'); const b = i < 8 ? 0 : i < 24 ? 1 : i < 40 ? 2 : 3; blocks[b].push(q.lv); });
const ms = blocks.map(mean);
ok(ms[0] < ms[1] && ms[1] < ms[2] && ms[2] < ms[3], 'average level rises through the run: ' + ms.map(x => x.toFixed(1)).join(' < '));
ok(Math.max(...blocks[0]) <= 2, 'the first 8 questions are easy');
// answers get bigger with level for add/subtract and the other topics
for (const tp of ['add', 'mul', 'dbl', 'pct', 'sq']) {
  const avg = lv => { const r = H.rng(7 + lv); return mean(Array.from({ length: 800 }, () => H.generate(tp, lv, r).a)); };
  ok(avg(1) < avg(7) && avg(7) < avg(10), `${tp}: answers grow with level (${avg(1).toFixed(0)}, ${avg(7).toFixed(0)}, ${avg(10).toFixed(0)})`);
}
{ const r = H.rng(3); const l1 = Array.from({ length: 500 }, () => H.generate('mul', 1, r)); ok(l1.every(q => { const f = q.q.split(' × ').map(Number); return f.includes(2) || f.includes(5) || f.includes(10); }), 'level 1 times tables are 2, 5 and 10 only'); }
{ const first = H.dailyQuestions(9, 8); ok(first.every(q => q.a < 30 || q.tp === 'mul' || q.tp === 'div' || q.tp === 'sq'), 'daily opening answers are small'); }
// no topic three times in a row, no repeated question close together
{ let bad = 0, rep = 0; for (let d = 0; d < 30; d++) { const s = H.dailyQuestions(d); for (let i = 2; i < s.length; i++) if (s[i].tp === s[i - 1].tp && s[i].tp === s[i - 2].tp) bad++; for (let i = 0; i < s.length; i++) for (let j = Math.max(0, i - 6); j < i; j++) if (s[i].q === s[j].q) rep++; } ok(bad === 0, 'no topic three in a row'); ok(rep === 0, 'no question repeats within 6'); }

// ---- practice difficulty adapts ----
ok(H.adapt(3, 'mul', 'right', 600) > 3.5, 'a fast right answer raises the level a lot');
ok(H.adapt(3, 'mul', 'right', H.targetMs('mul', 3) * 0.9) > 3 && H.adapt(3, 'mul', 'right', H.targetMs('mul', 3) * 0.9) < H.adapt(3, 'mul', 'right', 500), 'a medium-speed right answer raises it less');
ok(H.adapt(3, 'mul', 'right', 60000) === 3, 'a very slow right answer leaves it');
ok(H.adapt(3, 'mul', 'miss') < 3 && H.adapt(3, 'mul', 'skip') < H.adapt(3, 'mul', 'miss'), 'misses lower it, skips more');
ok(H.adapt(10, 'sq', 'right', 100) === 10 && H.adapt(1, 'sq', 'skip') === 1, 'level stays within 1..10');
ok(H.adapt(3, 'add', 'fixed') === 3, 'right after a miss leaves it');
{ let lv = 2; for (let i = 0; i < 30; i++) lv = H.adapt(lv, 'add', 'right', 500); ok(lv === 10, 'fast streak climbs to the top'); for (let i = 0; i < 30; i++) lv = H.adapt(lv, 'add', 'miss'); ok(lv === 1, 'many misses fall to the bottom'); }
{ const r = H.rng(5), skill = { add: 8, mul: 1 }, rec = [];
  let lvs = { add: [], mul: [] };
  for (let i = 0; i < 400; i++) { const q = H.practiceQuestion(r, ['add', 'mul'], skill, rec, null); rec.push(q); lvs[q.tp].push(q.lv); checkQ(q); }
  ok(mean(lvs.add) === 8 && mean(lvs.mul) === 1, 'practice questions follow each topic\'s own level');
  ok(rec.every(q => ['add', 'mul'].includes(q.tp)), 'practice sticks to the chosen topics'); }
{ const r = H.rng(6), rec = []; for (let i = 0; i < 200; i++) rec.push(H.practiceQuestion(r, ['sq'], {}, rec, null)); ok(rec.every(q => q.tp === 'sq' && q.lv === H.START_LEVEL), 'one topic, starting level'); }

// ---- scoring ----
const E = (o) => Object.assign({ q: '1 + 1', a: 2, tp: 'add', lv: 1, tries: [], ok: true, sk: false, ms: 2000 }, o);
const run1 = [E(), E(), E(), E({ tries: [5], ms: 5000 }), E(), E(), E({ ok: false, sk: true }), E(), E({ ok: false, tries: [9, 8] })];
ok(H.score(run1) === 7, 'score counts right answers, including one after a miss: ' + H.score(run1));
ok(H.bestRun(run1) === 3, 'best run: three clean, then a miss breaks it (' + H.bestRun(run1) + ')');
ok(H.bestRun([E(), E(), E({ tries: [1], ms: 3 }), E(), E(), E()]) === 4, 'after a miss a new run starts with the corrected answer');
ok(H.bestRun([E({ tries: [4, 5] }), E()]) === 2, 'two misses then right: the corrected answer starts a run of 2');
ok(H.bestRun([]) === 0 && H.score([]) === 0, 'empty run scores 0');
ok(H.bestRun(Array.from({ length: 12 }, () => E())) === 12, 'twelve clean in a row');
ok(H.bestRun([E(), E(), E({ ok: false, sk: true }), E(), E(), E(), E()]) === 4, 'a skip ends a run');
ok(H.avgSeconds([E({ ms: 1000 }), E({ ms: 3000 }), E({ ok: false, sk: true, ms: 9000 })]) === 2, 'average seconds counts right answers only');
ok(H.avgSeconds([E({ ok: false, sk: true })]) === null, 'no right answers: no average');
ok(H.attempted(run1).length === 9 && H.attempted([E(), { ...E(), ok: false, tries: [] }]).length === 1, 'an untouched last question is not counted');
ok(Math.abs(H.accuracy(run1) - 6 / 9) < 1e-9, 'accuracy is first-try right over attempted');
ok(H.outcome(E()) === 'clean' && H.outcome(E({ tries: [1] })) === 'fixed' && H.outcome(E({ ok: false, sk: true })) === 'skip' && H.outcome(E({ ok: false, tries: [1] })) === 'out', 'outcomes');
ok(H.emojiLine(run1) === '🟩🟩🟩🟨🟩🟩🟥🟩🟥', 'emoji line: green, yellow after a miss, red for skips and timeouts');
ok(H.emojiLine(Array.from({ length: 40 }, () => E())).endsWith('…') && [...H.emojiLine(Array.from({ length: 40 }, () => E()))].length === 31, 'long emoji lines are cut');
ok(H.shareText(0, run1) === 'Hummingbird No. 1 · 7 right · best run 3\n🟩🟩🟩🟨🟩🟩🟥🟩🟥', 'share text: ' + JSON.stringify(H.shareText(0, run1)));
ok(H.shareText(22, []).startsWith('Hummingbird No. 23 · 0 right · best run 0'), 'share text for no answers');
{ const b = H.topicBreakdown([E({ tp: 'mul' }), E({ tp: 'mul', tries: [1] }), E({ tp: 'sq', ms: 4000 }), E({ tp: 'sq', ok: false, sk: true })]);
  ok(b.mul.n === 2 && b.mul.clean === 1 && b.mul.ok === 2 && b.sq.n === 2 && b.sq.ok === 1 && b.sq.ms === 4000, 'topic breakdown'); }
ok(H.clock(60000) === '1:00' && H.clock(59001) === '1:00' && H.clock(59000) === '0:59' && H.clock(0) === '0:00' && H.clock(-5) === '0:00', 'clock');

// ---- streak and daily stats ----
{ let st = H.emptyDaily();
  H.recordDaily(st, 0, run1); ok(st.played === 1 && st.cur === 1 && st.max === 1 && st.last === 0 && st.best === 7 && st.total === 7, 'first day');
  H.recordDaily(st, 0, run1); ok(st.played === 1, 'the same day twice counts once');
  H.recordDaily(st, 1, [E(), E()]); ok(st.cur === 2 && st.max === 2 && st.best === 7 && st.hist.length === 2, 'next day extends the streak');
  H.recordDaily(st, 2, [E()]); ok(st.cur === 3 && st.max === 3, 'third day');
  H.recordDaily(st, 5, [E()]); ok(st.cur === 1 && st.max === 3 && st.played === 4, 'a missed day restarts the streak, best kept');
  ok(H.currentStreak(st, 5) === 1 && H.currentStreak(st, 6) === 1 && H.currentStreak(st, 7) === 0, 'streak shows 0 once a day is missed');
  H.recordDaily(st, 4, [E()]); ok(st.played === 4, 'an older day is ignored');
  for (let d = 10; d < 90; d++) H.recordDaily(st, d, [E()]); ok(st.hist.length === 60 && st.cur === 80, 'history keeps the last 60 days'); }

// ---- practice stats ----
{ let ps = H.emptyPractice();
  const res = [E({ tp: 'mul' }), E({ tp: 'mul', tries: [3], ms: 6000 }), E({ tp: 'sq', ok: false, sk: true }), E({ tp: 'sq' })];
  H.recordPractice(ps, res, 60000);
  ok(ps.runs === 1 && ps.best[60] === 3 && ps.topics.mul.n === 2 && ps.topics.sq.ring.length === 2, 'practice run recorded');
  const s = H.topicSummary(ps, 'mul', 3);
  ok(s.n === 2 && s.acc === 0.5 && s.avgMs === 4000, 'topic summary: accuracy and speed');
  for (let i = 0; i < 100; i++) H.recordPractice(ps, [E({ tp: 'mul' })], 30000);
  ok(ps.topics.mul.ring.length === 40 && ps.topics.mul.n === 102, 'ring keeps the last 40');
  ok(H.topicSummary(ps, 'add', 3).n === 0, 'no data yet');
  // weak spot: division is slow and wrong, times tables are fine
  ps = H.emptyPractice();
  for (let i = 0; i < 10; i++) H.recordPractice(ps, [E({ tp: 'mul', ms: 900 }), E({ tp: 'div', tries: [1], ms: 9000 }), E({ tp: 'add', ms: 1500 })], 60000);
  ok(H.weakSpot(ps, { mul: 3, div: 3, add: 3 }) === 'div', 'weak spot is the topic with misses and slow answers');
  ok(H.weakSpot(H.emptyPractice(), {}) === null, 'no weak spot without data');
  const w = H.topicWeights(ps, ['mul', 'div']); ok(w.div > w.mul, 'weak topics come up more often'); }

console.log(fails ? `\n${fails} FAILED of ${checks} checks` : `OK: ${checks} checks passed`);
process.exit(fails ? 1 : 0);
