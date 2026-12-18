// Works out the Bramble daily target (what the computer scores over the same ten turns) off the main thread.
// The daily and practice games are always 9x9 (newSeedGame passes no size).
//   in: {id, day} or {id, seed} (a practice game)  ->  out: {id, target, plays}   plays = [{type, score, main, placements, words}]   or {id, error}
//   (placements and words, for a play, let the page replay the target's game on the board)
self.window = self;
importScripts('bramble-words.js', 'bramble-core.js');
onmessage = e => {
  const { id, day, seed } = e.data;
  try {
    const t = typeof seed === 'number' ? Bramble.practiceTarget(seed) : Bramble.dailyTarget(day);
    const h = t.state.history;
    postMessage({ id, target: t.target, plays: t.plays.map((p, i) => p.type === 'play' && h[i] ? Object.assign({}, p, { placements: h[i].placements, words: h[i].words }) : p) });
  } catch (err) {
    postMessage({ id, error: String(err && err.message || err) });
  }
};
