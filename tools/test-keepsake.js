// Checks keepsake-core.js and keepsake-data.js: the pools, determinism, the daily mix, no duplicate tiles and no decoy equal to a real item
// across 730 days, that every decoy is a true lookalike (its target's group, or a valid number lure), the quick-write matching (typos,
// plurals, emoji names, number formatting), scoring, the streak across missed days, the share text and the ?dayshift parse.
// Run: node tools/test-keepsake.js
'use strict';
const K = require('../keepsake-core.js');
const D = require('../keepsake-data.js');
let fails = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond){ fails++; if (fails < 40 || process.env.ALLFAILS) console.log('FAIL', msg); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const DAYS = 730;

// ---------- the pools ----------
{
  const words = D.WORD_GROUPS.flat();
  ok(words.length >= 140 && words.length <= 175, 'about 150 words, have ' + words.length);
  ok(new Set(words).size === words.length, 'every word is in one group only');
  ok(D.WORD_GROUPS.every(g => g.length >= 3 && g.length <= 5), 'word groups have 3 to 5 words');
  ok(words.every(w => /^[a-z]{2,8}$/.test(w)), 'words are lower-case letters, at most 8: ' + words.filter(w => !/^[a-z]{2,8}$/.test(w)).join(','));
  const BAD = /^(sex|nude|naked|drug|gun|bomb|kill|dead|rape|slave|nazi|racist|hell|damn|pistol|rifle|knife|poison|wine|beer|vodka|whisky|cigar)/;
  ok(!words.some(w => BAD.test(w)), 'no sensitive words');
  const pics = D.PICTURE_GROUPS.flat();
  ok(pics.length >= 70 && pics.length <= 100, 'about 80 emoji, have ' + pics.length);
  ok(D.PICTURE_GROUPS.every(g => g.length >= 3 && g.length <= 5), 'emoji groups have 3 to 5');
  ok(new Set(pics.map(p => p[0])).size === pics.length, 'every emoji in one group only');
  ok(pics.every(p => p[0].codePointAt(0) >= 0x2300 && !/\uFE0F/.test(p[0]) && [...p[0]].length === 1), 'single code point emoji, no variation selector');
  ok(pics.every(p => p.length >= 2 && p.slice(1).every(n => /^[a-z ]+$/.test(n))), 'every emoji has a plain name');
  const nm = pics.flatMap(p => p.slice(1).map(K.letters));
  ok(new Set(nm).size === nm.length, 'emoji names and aliases are all different');
  ok(pics.every(p => p[0].codePointAt(0) < 0x1FAB0 || p[0].codePointAt(0) > 0x1FAFF), 'no Unicode 13+ block (1FAB0-1FAFF)');
  ok(D.NUMBER_LABELS.every(l => l.digits.every(d => d >= 3 && d <= 5)), 'labelled numbers have 3 to 5 digits');
}

// ---------- days and the preview shift ----------
{
  eq(K.dayIndexFor(new Date(2026, 11, 20)), 0, 'day 0 is 20 Dec 2026');
  eq(K.dayIndexFor(new Date(2026, 11, 20, 23, 59, 59)), 0, 'late on day 0');
  eq(K.dayIndexFor(new Date(2026, 11, 21, 0, 0, 1)), 1, 'just after midnight');
  eq(K.dayIndexFor(new Date(2027, 2, 29)), 99, '99 days later, across a clock change');
  eq(K.dayIndexFor(new Date(2026, 11, 20), 3), 3, 'shift +3');
  eq(K.dayIndexFor(new Date(2026, 11, 22), -2), 0, 'shift -2');
  eq(K.dayLabel(0), 'No. 1', 'No. 1');
  eq(K.parseDayshift('?daily&dayshift=1'), { present: true, n: 1 }, 'dayshift=1');
  eq(K.parseDayshift('dayshift=-2'), { present: true, n: -2 }, 'dayshift=-2 without ?');
  eq(K.parseDayshift('?dayshift=+4&daily'), { present: true, n: 4 }, 'dayshift=+4');
  eq(K.parseDayshift('?dayshift=0'), { present: true, n: 0 }, 'dayshift=0 is present');
  eq(K.parseDayshift(''), { present: false, n: 0 }, 'absent');
  eq(K.parseDayshift('?daily'), { present: false, n: 0 }, 'absent with other params');
  eq(K.parseDayshift('?dayshift='), { present: false, n: 0 }, 'empty is ignored');
  eq(K.parseDayshift('?dayshift=abc'), { present: false, n: 0 }, 'text is ignored');
  eq(K.parseDayshift('?dayshift=1.5'), { present: false, n: 0 }, 'a decimal is ignored');
  eq(K.parseDayshift('?dayshift=99999'), { present: false, n: 0 }, 'too far is ignored');
  eq(K.parseDayshift(undefined), { present: false, n: 0 }, 'undefined');
  eq(K.agoNote(1), 'From yesterday', 'ago 1');
  eq(K.agoNote(3), 'From 3 days ago', 'ago 3');
}

// ---------- the daily sets: determinism, mix, no duplicates, true lookalikes ----------
const wordGroup = new Map(); D.WORD_GROUPS.forEach((g, gi) => g.forEach(w => wordGroup.set(w, gi)));
const picGroup = new Map(); D.PICTURE_GROUPS.forEach((g, gi) => g.forEach(p => picGroup.set(p[0], gi)));
const mixes = new Map(), kindCount = { w: 0, n: 0, p: 0 }, lureKinds = { swap: 0, change: 0, near: 0 };
const seenSets = new Set();
let labelled = 0, numbers = 0;
for (let day = 0; day < DAYS; day++){
  const S = K.dailySet(day), S2 = K.dailySet(day);
  ok(JSON.stringify(S) === JSON.stringify(S2), `day ${day} is deterministic`);
  const { items, tiles } = S;
  ok(items.length === 10 && tiles.length === 20, `day ${day} has 10 items and 20 tiles`);
  const c = { w: 0, n: 0, p: 0 }; items.forEach(i => c[i.k]++);
  ok(c.w >= 3 && c.w <= 5 && c.n >= 2 && c.n <= 4 && c.p >= 2 && c.p <= 4, `day ${day} mix ${JSON.stringify(c)}`);
  const mk = `${c.w}/${c.n}/${c.p}`; mixes.set(mk, (mixes.get(mk) || 0) + 1);
  items.forEach(i => kindCount[i.k]++);
  seenSets.add(JSON.stringify(items));
  // no duplicate tiles, no decoy equal to any real item
  const keys = tiles.map(K.itemKey);
  ok(new Set(keys).size === 20, `day ${day} has two identical tiles`);
  const realKeys = new Set(items.map(K.itemKey)), realNums = new Set(items.filter(i => i.k === 'n').map(i => i.v));
  const decoys = tiles.filter(t => !t.real), reals = tiles.filter(t => t.real);
  ok(decoys.length === 10 && reals.length === 10, `day ${day} 10 real and 10 decoy tiles`);
  ok(decoys.every(t => !realKeys.has(K.itemKey(t))), `day ${day} a decoy equals a real item`);
  ok(decoys.every(t => t.k !== 'n' || !realNums.has(t.v)), `day ${day} a decoy number equals a real number`);
  ok(reals.every((t, _) => K.itemKey(t) === K.itemKey(items[t.of])), `day ${day} real tiles match items`);
  ok(new Set(reals.map(t => t.of)).size === 10 && new Set(decoys.map(t => t.of)).size === 10, `day ${day} one decoy per item`);
  // every decoy is a lookalike of the item it belongs to
  decoys.forEach(t => {
    const it = items[t.of];
    ok(t.k === it.k, `day ${day} decoy kind`);
    if (t.k === 'w') ok(wordGroup.get(t.v) === wordGroup.get(it.v) && wordGroup.has(t.v) && t.v !== it.v, `day ${day} word decoy ${t.v} is not in the group of ${it.v}`);
    else if (t.k === 'p') ok(picGroup.get(t.v) === picGroup.get(it.v) && picGroup.has(t.v) && t.v !== it.v, `day ${day} picture decoy ${t.v} is not in the group of ${it.v}`);
    else {
      ok(K.isNumberLure(it, t), `day ${day} number decoy ${t.label} ${t.v} is not a lure of ${it.label} ${it.v}`);
      const a = it.v, b = t.v, d = []; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d.push(i);
      if (d.length === 1) lureKinds.change++; else if (d.length === 2 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]) lureKinds.swap++; else lureKinds.near++;
    }
  });
  // items come from the pools, from different groups; numbers 3 to 5 digits, never starting with 0
  const wg = items.filter(i => i.k === 'w').map(i => wordGroup.get(i.v)), pg = items.filter(i => i.k === 'p').map(i => picGroup.get(i.v));
  ok(wg.every(g => g !== undefined) && new Set(wg).size === wg.length, `day ${day} words come from different groups`);
  ok(pg.every(g => g !== undefined) && new Set(pg).size === pg.length, `day ${day} pictures come from different groups`);
  items.filter(i => i.k === 'p').forEach(i => ok(D.PICTURE_GROUPS.flat().some(p => p[0] === i.v && p[1] === i.name), `day ${day} picture has its name`));
  items.filter(i => i.k === 'n').forEach(i => { numbers++; if (i.label) labelled++; ok(/^[1-9]\d{2,4}$/.test(i.v), `day ${day} number ${i.v}`); });
  const labs = items.filter(i => i.k === 'n' && i.label).map(i => i.label); ok(new Set(labs).size === labs.length, `day ${day} repeated number label`);
  // numbers on the same day are clearly different from each other
  const nv = items.filter(i => i.k === 'n').map(i => i.v);
  nv.forEach((a, i) => nv.forEach((b, j) => { if (i < j) ok(!K.isLureOf(a, b), `day ${day} numbers ${a} and ${b} are too alike`); }));
  // a word never shares a name with a picture (so a quick write is never ambiguous)
  const names = tiles.flatMap(t => t.k === 'w' ? [K.letters(t.v)] : t.k === 'p' ? K.namesOf(t).map(K.letters) : []);
  ok(new Set(names).size === names.length, `day ${day} a word and a picture share a name`);
}
ok(seenSets.size >= DAYS - 2, 'daily sets differ from day to day: ' + seenSets.size);
ok(mixes.size >= 5, 'the mix varies: ' + [...mixes].map(([k, v]) => k + ':' + v).join(' '));
ok(mixes.get('4/3/3') > DAYS * 0.2, 'about 4 words, 3 numbers, 3 pictures is the commonest mix');
ok(lureKinds.swap > 50 && lureKinds.change > 50 && lureKinds.near > 20, 'number lures use all three tricks ' + JSON.stringify(lureKinds));
ok(labelled > numbers * 0.4 && labelled < numbers * 0.85, `some numbers carry a label: ${labelled}/${numbers}`);
{ // how widely the pools are used over two years
  const w = new Set(), p = new Set();
  for (let d = 0; d < DAYS; d++) K.dailySet(d).items.forEach(i => { if (i.k === 'w') w.add(i.v); if (i.k === 'p') p.add(i.v); });
  ok(w.size > 120 && p.size > 60, `pools are well used: ${w.size} words, ${p.size} pictures`);
}

// ---------- practice sets of 6, 10 and 14 ----------
for (const n of [6, 10, 14]) for (let s = 1; s <= 120; s++){
  const S = K.practiceSet(s * 7919, n), S2 = K.practiceSet(s * 7919, n);
  ok(JSON.stringify(S) === JSON.stringify(S2), `practice ${n}/${s} deterministic from its seed`);
  ok(S.items.length === n && S.tiles.length === 2 * n, `practice ${n}/${s} sizes`);
  ok(new Set(S.tiles.map(K.itemKey)).size === 2 * n, `practice ${n}/${s} duplicate tile`);
  const rk = new Set(S.items.map(K.itemKey));
  ok(S.tiles.filter(t => !t.real).every(t => !rk.has(K.itemKey(t))), `practice ${n}/${s} decoy equals a real item`);
  S.tiles.filter(t => !t.real).forEach(t => { const it = S.items[t.of]; ok(t.k === 'n' ? K.isNumberLure(it, t) : (t.k === 'w' ? wordGroup : picGroup).get(t.v) === (t.k === 'w' ? wordGroup : picGroup).get(it.v), `practice ${n}/${s} lookalike`); });
}

// ---------- the quick write ----------
{
  const items = [
    { k: 'w', v: 'tiger' }, { k: 'w', v: 'carrot' }, { k: 'w', v: 'lantern' }, { k: 'w', v: 'hoe' },
    { k: 'n', v: '4817', label: 'Locker' }, { k: 'n', v: '362', label: 'Bus' }, { k: 'n', v: '59031', label: '' },
    { k: 'p', v: '🍎', name: 'apple', alt: ['red apple'] }, { k: 'p', v: '🌭', name: 'hot dog', alt: ['hotdog'] }, { k: 'p', v: '🐆', name: 'leopard', alt: [] },
  ];
  const m = t => K.matchWrite(t, items);
  eq(m(''), [], 'empty text recalls nothing');
  eq(m('   \n ,, '), [], 'blank text recalls nothing');
  eq(m('tiger'), [0], 'exact word');
  eq(m('TIGER'), [0], 'case is ignored');
  eq(m('  Tiger,  '), [0], 'spaces and commas around a word');
  eq(m('tigers'), [0], 'plural s ignored');
  eq(m('tigr'), [0], 'one missing letter in a 5-letter word');
  eq(m('tigre'), [0], 'one swapped pair counts as one typo');
  eq(m('tiber'), [0], 'one wrong letter in a 5-letter word');
  eq(m('tibers'), [0], 'a typo and a plural');
  eq(m('carot'), [1], 'one missing letter in carrot');
  eq(m('parrot'), [], 'a real lookalike name is not a typo for carrot');
  eq(m('carpet'), [], 'carpet is not carrot');
  eq(m('lantren'), [2], 'swapped letters in lantern');
  eq(m('lantana'), [], 'lantana is not lantern');
  eq(m('hoe'), [3], 'a short word must be exact');
  eq(m('hot'), [], 'a part of a short word is nothing');
  eq(m('hoes'), [3], 'plural of a short word');
  eq(m('hue'), [], 'no typos in a word of fewer than 5 letters');
  eq(m('lion'), [], 'a word that is not there');
  eq(m('the tiger and the carrot'), [0, 1], 'words inside a sentence');
  eq(m('tiger\ncarrot\nlantern'), [0, 1, 2], 'one per line');
  eq(m('tiger, carrot lantern'), [0, 1, 2], 'commas and spaces');
  eq(m('4817'), [4], 'number by digits');
  eq(m('locker 4817'), [4], 'number with its label');
  eq(m('4,817'), [4], 'commas inside a number');
  eq(m('48 17'), [4], 'spaces inside a number');
  eq(m('4 8 1 7'), [4], 'every digit apart');
  eq(m('4871'), [], 'swapped digits are a different number');
  eq(m('48170'), [], 'an extra digit is a different number');
  eq(m('817'), [], 'a missing digit is a different number');
  eq(m('04817'), [], 'a leading zero is a different number');
  eq(m('362, 4817'), [4, 5], 'two numbers');
  eq(m('362 4817 59031'), [4, 5, 6], 'three numbers separated by spaces');
  eq(m('bus 362\nlocker 4817'), [4, 5], 'labels and numbers on lines');
  eq(m('59,031'), [6], 'five digits with a comma');
  eq(m('4817x'), [4], 'a number next to a letter');
  eq(m('1 4817'), [4], 'a stray digit before a number');
  eq(m('apple'), [7], 'a picture by its name');
  eq(m('Apples'), [7], 'a picture by a plural name');
  eq(m('red apple'), [7], 'a picture by another name');
  eq(m('🍎'), [7], 'a picture by the emoji');
  eq(m('I saw 🍎 and 🌭'), [7, 8], 'emoji inside text');
  eq(m('hot dog'), [8], 'a two-word name');
  eq(m('hotdog'), [8], 'a two-word name written as one');
  eq(m('hot, dog'), [8], 'a two-word name with a comma is still read as two words joined');
  eq(m('leopard'), [9], 'leopard is the picture 🐆');
  eq(m('leopards'), [9], 'leopards');
  eq(m('leopad'), [9], 'a typo in leopard'); eq(m('leapord'), [], 'two typos are too many');
  eq(m('🐯'), [], 'a different emoji');
  eq(m('apple tiger 362 🐆 lantern'), [0, 2, 5, 7, 9], 'a mix of everything');
}

// ---------- scoring and the share text ----------
{
  const S = K.dailySet(5), n = 10;
  const realTile = i => S.tiles.findIndex(t => t.real && t.of === i);
  const decoyTile = i => S.tiles.findIndex(t => !t.real && t.of === i);
  // all ten right, no quick write
  let r = K.scoreRecall(S.items, S.tiles, [...Array(n).keys()].map(realTile), []);
  eq([r.score, r.max, r.correct, r.used], [10, 10, 10, false], 'all right, no quick write');
  eq(K.shareText(4, r), 'Keepsake No. 5 · 10/10\n' + '🟩'.repeat(10), 'share, all right');
  // nine right and one decoy
  r = K.scoreRecall(S.items, S.tiles, [...[...Array(9).keys()].map(realTile), decoyTile(9)], []);
  eq([r.score, r.max, r.correct], [9, 10, 9], 'nine right');
  eq(r.mixups, [{ tile: decoyTile(9), of: 9 }], 'the decoy is shown with its item');
  eq(K.shareText(0, r), 'Keepsake No. 1 · 9/10\n' + '🟩'.repeat(9) + '⬜', 'share with a miss');
  // quick write recalled 5 (double), the rest right except two decoys
  const rec = [0, 1, 2, 3, 4];
  r = K.scoreRecall(S.items, S.tiles, [...[0, 1, 2, 3, 4, 5, 6, 7].map(realTile), decoyTile(8), decoyTile(9)], rec);
  eq([r.score, r.max, r.correct, r.used, r.recalledN], [13, 20, 8, true, 5], 'quick write doubles recalled items');
  eq(K.shareText(9, r), 'Keepsake No. 10 · 13/20\n🟨🟨🟨🟨🟨🟩🟩🟩⬜⬜', 'share with quick write');
  // a recalled item counts even if its tile was somehow not in the picks
  r = K.scoreRecall(S.items, S.tiles, [], [2]);
  eq([r.score, r.max], [2, 20], 'a recalled item always counts');
  // everything recalled
  r = K.scoreRecall(S.items, S.tiles, [...Array(n).keys()].map(realTile), [...Array(n).keys()]);
  eq([r.score, r.max], [20, 20], 'perfect with the quick write');
  // nothing right
  r = K.scoreRecall(S.items, S.tiles, [...Array(n).keys()].map(decoyTile), []);
  eq([r.score, r.correct, r.mixups.length], [0, 0, 10], 'all decoys');
  eq(r.status.every(s => s === 'missed'), true, 'all missed');
  // per kind accuracy
  r = K.scoreRecall(S.items, S.tiles, S.items.map((it, i) => it.k === 'n' ? decoyTile(i) : realTile(i)), []);
  eq(r.byKind.n.ok, 0, 'numbers all wrong'); eq(r.byKind.w.ok, r.byKind.w.n, 'words all right'); eq(r.byKind.p.ok, r.byKind.p.n, 'pictures all right');
  eq(r.byKind.w.n + r.byKind.n.n + r.byKind.p.n, 10, 'kind counts add up');
}

// ---------- recall due, and the streak across missed days ----------
{
  const day0 = K.dailySet(0);
  const ll = { day: 0, items: day0.items, tiles: day0.tiles };
  eq(K.recallPlan(null, 0), null, 'day 1: nothing to recall');
  eq(K.recallPlan(ll, 0), null, 'learned today: nothing to recall');
  eq(K.recallPlan(ll, -3), null, 'a preview in the past: nothing to recall');
  eq(K.recallPlan(ll, 1), { from: 0, ago: 1, note: 'From yesterday' }, 'next day');
  eq(K.recallPlan(ll, 3), { from: 0, ago: 3, note: 'From 3 days ago' }, 'after a missed day: still the last learning day');
  eq(K.recallPlan({ day: 0, items: [], tiles: [] }, 2), null, 'an empty save');
  // streak
  let s = K.blankStats();
  [0, 1, 2].forEach(d => K.recordDay(s, d));
  eq([s.cur, s.max, s.last, s.played], [3, 3, 2, 3], 'three days in a row');
  K.recordDay(s, 2); eq([s.cur, s.played], [3, 3], 'the same day twice changes nothing');
  K.recordDay(s, 5); eq([s.cur, s.max, s.last, s.played], [1, 3, 5, 4], 'a missed day resets the streak, the best stays');
  K.recordDay(s, 6); K.recordDay(s, 7); K.recordDay(s, 8); K.recordDay(s, 9);
  eq([s.cur, s.max], [5, 5], 'a new best streak');
  eq(K.liveStreak(s, 9), 5, 'live streak on the day'); eq(K.liveStreak(s, 10), 5, 'live streak the day after'); eq(K.liveStreak(s, 11), 0, 'live streak after a miss');
  eq(K.advanceStreak(null, 4), { cur: 1, max: 1, last: 4 }, 'first ever day');
  // stats
  const st = K.blankStats(), S = K.dailySet(1);
  const rt = i => S.tiles.findIndex(t => t.real && t.of === i);
  K.recordRecall(st, K.scoreRecall(S.items, S.tiles, [...Array(10).keys()].map(rt), []));
  K.recordRecall(st, K.scoreRecall(S.items, S.tiles, [...Array(10).keys()].map(rt), [0, 1, 2, 3, 4]));
  eq([st.rn, st.rcorrect, st.rscore, st.rmax], [2, 20, 25, 30], 'recall totals');
  eq(st.best.score + '/' + st.best.max, '15/20', 'best is the highest score');
  eq(st.kinds.w.n + st.kinds.n.n + st.kinds.p.n, 20, 'kind totals');
}

// ---------- the memory hint ----------
{
  let n = 0;
  for (let d = 0; d < 60; d++){
    const line = K.storyLine(K.dailySet(d).items, d); ok(typeof line === 'string' && line.length > 10 && !/[{}]/.test(line), `story ${d}: ${line}`); n++;
    ok(!/\ba [aeio]/i.test(line) && !/\ban [^aeiouh]/i.test(line), `story article: ${line}`);
  }
  eq(K.storyLine([{ k: 'n', v: '123', label: '' }], 1), null, 'no hint without words or pictures');
}

console.log(`keepsake: ${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
