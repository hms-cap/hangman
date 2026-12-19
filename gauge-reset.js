// One-time Gauge reset (2.6.0): clears each player's Gauge daily streak and drops the saved daily, so today's
// daily starts fresh (a new set, under the 2-minute rules). Runs once per player; loaded after profiles.js by
// index.html and gauge.html. Scores, best and fastest times are kept.
(function(){
  try{
    const K = 'gauge-reset';
    if ((+localStorage.getItem(K) || 0) >= 1) return;
    const st = JSON.parse(localStorage.getItem('gauge-stats') || 'null');
    if (st && st.daily){ st.daily.cur = 0; st.daily.max = 0; delete st.daily.last; localStorage.setItem('gauge-stats', JSON.stringify(st)); }
    localStorage.removeItem('gauge-daily');
    localStorage.setItem(K, '1');
  }catch(e){}
})();
