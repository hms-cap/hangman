// Top bar and game menu shared by every game page. A page calls GameNav.init({ id, actions, onOpen, onClose, note, items, strip, family })
// after its own script has set up. It then:
//   - rebuilds the header bar (the markup in the page is `<header class="bar"><h1>Name</h1> ...the page's own buttons...</header>`):
//       <- Back (always index.html)   [game icon ball] Name   ... menu button
//     The page's own header buttons (#helpBtn, #statsBtn, #ratingBtn, #cluesBtn, #histBtn, #setBtn) are kept, hidden, inside
//     `.gn-legacy`, so the page's code still works; the menu shows an item for each that is visible and clicks it.
//   - opens the game menu from the ... button: How to play, Stats and the like, then the game's own actions (supplied by the
//     page; anything that throws away progress asks for a second tap first), then Switch game (a grid of round icons)
//   - draws a mode strip when the page asks for one (the page's own `#mode` strip, if any, is just styled by paper.css `.strip`):
//       strip: [{ label, active, run | href, dot }]  or  family: 'chess' | 'go'  (links across the pages of one family)
//   - paints a dot on a segment of the strip where a game is waiting (daily not done, practice in progress)
// cfg: id (see GAMES), note (string or function: a line of small print in the menu), actions (function: [{ icon, label, note,
// run, danger, confirm, leave }]), items (function or array of the same, shown with How to play and Stats), helpLabel,
// onOpen, onClose, dots (false: the page paints its own dots).
//
// Back gesture / Android back button (works for every `.sheet` element shown by removing `hidden`, and for the menu above):
//   - when a sheet opens, one history entry is pushed ({ gn: depth, sheet: id }); one entry per open sheet
//   - Back (popstate) closes the top-most open sheet through the page's own close path (see closeTop below)
//   - when a sheet closes any other way (its button, Escape, backdrop, a page action), the entry is popped again with
//     history.go(-n), so history always holds exactly one extra entry per open sheet and Back never needs two presses
//   - a sheet can say what Back does with `data-back` on the element:
//       data-back="stay"        Back does nothing while it is open (a choice that must be made), but still does not leave
//       data-back="#someId"     Back clicks that control inside the sheet (any selector, looked up inside the sheet)
//       data-back="hide"        Back just hides the sheet
//     or a page can register GameNav.sheetClose(id, fn): fn() closes the sheet the page's own way, or returns false to stay
//     With neither, Back clicks a `button[id$=Close]` / `button[id$=Cancel]` / `[data-close]` in the sheet, else taps the
//     backdrop, else sends Escape, else hides it.
//   - GameNav.settle(fn) runs fn once the history is in step (use before history.replaceState while sheets may be closing)
//   - GameNav.leaving() tells the mechanism the page is about to navigate or reload, so it leaves the history alone
// The look of the bar, the strip and the menu is in paper.css (.gn-*, .strip); the icons are in game-icons.js.
(function(){
'use strict';
const GAMES = [
  ['hangman', 'Hangman', 'hangman.html'],
  ['sudoku', 'Sudoku', 'sudoku.html'],
  ['five', 'Stelium', 'fiveletters.html'],
  ['trail', 'Tendril', 'trail.html'],
  ['groups', 'Clover', 'groups.html'],
  ['mini', 'Trellis', 'mini.html'],
  ['chess', 'Chess', 'chess.html'],
  ['cpz', 'Chess Puzzles', 'chess-puzzles.html'],
  ['trainer', 'Chess Trainer', 'chess-trainer.html'],
  ['go', 'Go', 'go.html'],
  ['gpz', 'Go Problems', 'go-problems.html'],
  ['gtrainer', 'Go Trainer', 'go-trainer.html'],
  ['snake', 'Snake', 'snake.html'],
  ['chowka', 'Chowka Bara', 'chowka.html'],
  ['bramble', 'Pebble', 'bramble.html'],
  ['hummingbird', 'Hummingbird', 'hummingbird.html'],
  ['harvest', 'Harvest', 'harvest.html'],
  ['gauge', 'Gauge', 'gauge.html'],
  ['keepsake', 'Keepsake', 'keepsake.html'],
  // ['rill', 'Rill', 'rill.html'],   // hidden for now; uncomment to bring Rill back
];
// pages of one family, for a strip that links across them
const FAMILIES = {
  chess: [['chess', 'Play', 'chess.html'], ['cpz', 'Puzzles', 'chess-puzzles.html'], ['trainer', 'Trainer', 'chess-trainer.html']],
  go: [['go', 'Play', 'go.html'], ['gpz', 'Problems', 'go-problems.html'], ['gtrainer', 'Trainer', 'go-trainer.html']],
};
const ICONS = {
  restart: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v5h5"/></svg>',
  new: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/></svg>',
  quit: '<svg viewBox="0 0 24 24"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 16l-4-4 4-4M6 12h10"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M6 21V4"/><path d="M6 4h11l-2.5 4L17 12H6"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  learn: '<svg viewBox="0 0 24 24"><path d="M4 5.5C6.2 4.4 9.2 4.4 12 6c2.8-1.6 5.8-1.6 8-.5V19c-2.2-1.1-5.2-1.1-8 .5-2.8-1.6-5.8-1.6-8-.5z"/><path d="M12 6v13.5"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  mode: '<svg viewBox="0 0 24 24"><path d="M4 7h11M4 17h7"/><circle cx="18" cy="7" r="2.5"/><circle cx="14" cy="17" r="2.5"/></svg>',
  help: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 014.8.9c0 1.7-2.4 2.2-2.4 3.8"/><circle cx="12" cy="17.2" r=".6" fill="currentColor"/></svg>',
  stats: '<svg viewBox="0 0 24 24"><path d="M5 20V11M12 20V5M19 20v-6"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01" stroke-width="2.6"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
};
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ball = id => window.GameIcons ? GameIcons.svg(id) : '';
let cfg = null, sheet = null, isOpen = false, armedBtn = null, armTimer = null, moreBtn = null, legacy = null, strip = null, swLabel = null;

function build(){
  const here = (GAMES.find(g => g[0] === cfg.id) || [])[1] || document.title;
  if (window.GameIcons) document.documentElement.style.setProperty('--game', GameIcons.color(cfg.id));
  sheet = document.createElement('div');
  sheet.className = 'sheet gnav'; sheet.id = 'gnavSheet'; sheet.hidden = true;
  sheet.innerHTML = `<div class="panel gn-pop" role="dialog" aria-label="${esc(here)}: game menu">
    <div class="gn-acts" id="gnActs"></div>
    <p class="gn-note" id="gnNote"></p>
    <span class="label gn-swh" id="gnSwh">Switch game</span>
    <div class="gn-games">${GAMES.map(([id, name, href]) => `<a class="gn-game" href="${href}" data-name="${esc(name)}" aria-label="${esc(name)}" title="${esc(name)}"${id === cfg.id ? ' aria-current="page"' : ''}>${ball(id)}</a>`).join('')}</div>
    <button class="gn-player" type="button" id="gnPlayer" hidden></button>
  </div>`;
  document.body.appendChild(sheet);
  swLabel = sheet.querySelector('#gnSwh');
  sheet.addEventListener('click', e => { if (e.target === sheet) close(); });
  // Switch player (profiles.js): close this menu, open the player list; switching reloads the page as them
  sheet.querySelector('#gnPlayer').addEventListener('click', () => { close(); window.Players && Players.open(); });
  const grid = sheet.querySelector('.gn-games');
  grid.addEventListener('click', e => { const a = e.target.closest('a'); if (a && a.getAttribute('aria-current')){ e.preventDefault(); close(); } });
  const say = e => { const a = e.target.closest && e.target.closest('.gn-game'); swLabel.textContent = a ? a.dataset.name : 'Switch game'; };
  grid.addEventListener('pointerover', say); grid.addEventListener('focusin', say);
  grid.addEventListener('pointerleave', () => { swLabel.textContent = 'Switch game'; }); grid.addEventListener('focusout', () => { swLabel.textContent = 'Switch game'; });
  buildBar(here);
  buildStrip();
  // while the menu is open, keys don't reach the game (Escape closes it)
  addEventListener('keydown', e => {
    if (!sheet || sheet.hidden) return;
    if (e.key === 'Escape'){ e.preventDefault(); close(); }
    if (e.key !== 'Tab') e.stopImmediatePropagation();
  }, true);
  paintDots();
  setInterval(paintDots, 2500);
  ['pointerup', 'keyup'].forEach(t => addEventListener(t, () => setTimeout(paintDots, 250), true));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) paintDots(); });
  addEventListener('pageshow', paintDots);
  // clearTop: a page whose own sheets are its content (Sudoku Learn/Train) keeps the bar and strip uncovered (sheet top = --gn-top)
  if (cfg.clearTop){ const fit = () => { const e = strip || document.querySelector('.bar'); document.documentElement.style.setProperty('--gn-top', Math.round(e.getBoundingClientRect().bottom + 8) + 'px'); }; document.documentElement.classList.add('gn-clear'); fit(); addEventListener('resize', fit); }
  // the bar and the strip changed the page's layout after its own script measured it
  dispatchEvent(new Event('resize'));
}

// <- Back | ball Name | ...   The page's own buttons are kept (hidden) so its code still finds them.
function buildBar(here){
  const bar = document.querySelector('header.bar, .bar'); if (!bar) return;
  const h1 = bar.querySelector('h1');
  legacy = document.createElement('div'); legacy.className = 'gn-legacy'; legacy.hidden = true;
  [...bar.children].forEach(c => { if (c === h1) return; if (c.classList.contains('back')) c.remove(); else legacy.appendChild(c); });
  const back = document.createElement('a');
  back.className = 'gn-btn gn-back'; back.href = 'index.html'; back.setAttribute('aria-label', 'Back to all games');
  back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  if (h1) h1.innerHTML = `<span class="gn-ball">${ball(cfg.id)}</span><span class="gn-name">${esc(here)}</span>`;
  moreBtn = document.createElement('button');
  moreBtn.type = 'button'; moreBtn.className = 'gn-btn gn-more'; moreBtn.setAttribute('aria-label', 'Game menu'); moreBtn.setAttribute('aria-haspopup', 'dialog'); moreBtn.setAttribute('aria-expanded', 'false');
  moreBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="19" cy="12" r="2.2"/></svg>';
  moreBtn.addEventListener('click', () => isOpen ? close() : open());
  bar.classList.add('gn-bar');
  bar.prepend(back); bar.append(moreBtn, legacy);
}

// The mode strip: the page's own #mode is only styled (class "strip" in the markup); a page without one asks for it here.
function buildStrip(){
  let items = typeof cfg.strip === 'function' ? cfg.strip() : cfg.strip;
  if (!items && cfg.family) items = FAMILIES[cfg.family].map(([id, label, href]) => ({ label, href, active: id === cfg.id }));
  if (!items) return;
  const bar = document.querySelector('.bar'); if (!bar) return;
  strip = document.createElement('div'); strip.className = 'strip'; strip.id = 'gnStrip'; strip.setAttribute('role', 'group'); strip.setAttribute('aria-label', 'Mode');
  items.forEach(it => {
    const el = document.createElement(it.href ? 'a' : 'button');
    if (it.href){ el.href = it.href; if (it.active) el.setAttribute('aria-current', 'page'); }
    else { el.type = 'button'; el.setAttribute('aria-pressed', String(!!it.active)); el.addEventListener('click', () => { if (!it.active) it.run(); }); }
    el.textContent = it.label;
    if (it.active) el.classList.add('on');
    if (it.dot){ el._dot = it.dot; const d = document.createElement('i'); d.className = 'st dot'; d.hidden = true; d.setAttribute('aria-hidden', 'true'); el.appendChild(d); }
    strip.appendChild(el);
  });
  bar.after(strip);
}

function disarm(){ clearTimeout(armTimer); if (armedBtn){ armedBtn.classList.remove('armed'); armedBtn.querySelector('b').textContent = armedBtn.dataset.label; armedBtn = null; } }

// the page's own header buttons, as menu items (only those that are showing right now)
function legacyItems(){
  const out = [], L = id => legacy && legacy.querySelector('#' + id);
  const add = (el, label, icon, note) => { if (el && !el.hidden && !el.disabled) out.push({ icon, label, note, run: () => el.click() }); };
  add(L('helpBtn'), cfg.helpLabel || 'How to play', 'help');
  const rb = L('ratingBtn'), rate = L('rating');
  add(L('statsBtn') || rb, 'Stats', 'stats', rb && rate && rate.textContent.trim() ? 'Rating ' + rate.textContent.trim() : '');
  add(L('cluesBtn'), 'All clues', 'list');
  add(L('histBtn'), 'Move history', 'list');
  add(L('setBtn'), 'Settings', 'gear');
  return out;
}
const asList = v => (typeof v === 'function' ? v() : v) || [];
function drawActions(){
  const box = sheet.querySelector('#gnActs');
  const list = [...legacyItems(), ...asList(cfg.items), ...asList(cfg.actions)].filter(Boolean);
  if (window.PlayTime){ const t = PlayTime.todayIn(PlayTime.here); list.push({ icon: 'clock', label: 'Time played', note: PlayTime.fmt(t, true) + ' here today', run: () => PlayTime.open() }); }
  box.innerHTML = '';
  list.forEach(a => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'gn-act' + (a.danger ? ' danger' : ''); b.dataset.label = a.label;
    b.innerHTML = `${ICONS[a.icon] || ICONS.next}<span><b>${a.label}</b>${a.note ? `<small>${a.note}</small>` : ''}</span>`;
    b.addEventListener('click', () => {
      if (a.confirm && armedBtn !== b){ // first tap arms, second tap does it
        disarm(); armedBtn = b; b.classList.add('armed'); b.querySelector('b').textContent = a.confirm;
        armTimer = setTimeout(disarm, 3500); return;
      }
      disarm(); close(true);
      a.run();
      if (a.leave) setTimeout(() => { location.href = 'index.html'; }, 30);
    });
    box.appendChild(b);
  });
  const note = typeof cfg.note === 'function' ? cfg.note() : cfg.note;
  sheet.querySelector('#gnNote').textContent = note || '';
  sheet.querySelector('#gnNote').hidden = !note;
  const pb = sheet.querySelector('#gnPlayer'), me = window.Players && Players.current;
  pb.hidden = !window.Players;
  if (window.Players) pb.innerHTML = me ? `${Players.avatar(me)}<span class="gn-pt"><b>Playing as ${esc(me.name)}</b><small>Switch player</small></span><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>`
    : `${Players.avatar({ name: '+', color: 'blue' })}<span class="gn-pt"><b>Players</b><small>Up to ${Players.MAX} people can keep their own games here</small></span><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>`;
}
function place(){ // the menu hangs under the ... button
  const pop = sheet.querySelector('.gn-pop');
  if (!moreBtn){ pop.style.top = '12px'; pop.style.right = '12px'; return; }
  const r = moreBtn.getBoundingClientRect();
  const top = Math.round(r.bottom + 6); pop.style.top = top + 'px'; pop.style.right = Math.max(8, Math.round(innerWidth - r.right)) + 'px'; pop.style.maxHeight = Math.max(160, innerHeight - top - 10) + 'px';
}
function open(){
  if (!sheet) return;
  if (cfg.onOpen) cfg.onOpen();
  drawActions(); place(); sheet.hidden = false; isOpen = true;
  if (moreBtn) moreBtn.setAttribute('aria-expanded', 'true');
  const first = sheet.querySelector('.gn-act, .gn-game'); first && first.focus({ preventScroll: true });
}
function close(byAction){
  if (!sheet || sheet.hidden) { isOpen = false; return; }
  disarm(); sheet.hidden = true; isOpen = false;
  if (moreBtn){ moreBtn.setAttribute('aria-expanded', 'false'); if (!byAction) moreBtn.focus({ preventScroll: true }); }
  if (cfg.onClose) cfg.onClose(!!byAction);
}
addEventListener('resize', () => { if (isOpen && sheet) place(); });

// ---- end-of-game buttons ----
// Today's daily puzzles, in the order the home screen shows them, and whether each is finished
// (same rules as the home screen: Clover counts once any level is solved, or all three are played).
// Keepsake (Memory) starts on 20 Dec 2026. The four Numbers games (Hummingbird, Harvest, Gauge, Rill) start on 18 Dec 2026; their ids with "-play" (practice) are not dailies.
const DAILIES = [
  ['five', 'Stelium', 'fiveletters.html?daily', [2026, 9, 14]],
  ['trail', 'Tendril', 'trail.html?daily', [2026, 9, 16]],
  ['cpz', 'Chess Puzzles', 'chess-puzzles.html?daily', [2026, 9, 17]],
  ['groups', 'Clover', 'groups.html?daily', [2026, 9, 16]],
  ['mini', 'Trellis', 'mini.html', [2026, 9, 24]],
  ['bramble', 'Pebble', 'bramble.html?daily', [2026, 10, 27]],
  ['hummingbird', 'Hummingbird', 'hummingbird.html?daily', [2026, 11, 18]],
  ['harvest', 'Harvest', 'harvest.html?daily', [2026, 11, 18]],
  ['gauge', 'Gauge', 'gauge.html?daily', [2026, 11, 18]],
  ['keepsake', 'Keepsake', 'keepsake.html?daily', [2026, 11, 20]],
  // ['rill', 'Rill', 'rill.html?daily', [2026, 11, 18]],   // hidden for now
];
const read = k => { try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; }catch(e){ return null; } };
const dayOf = ([y, m, d]) => { const n = new Date(); return Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(y, m, d)) / 864e5); };
function dailyDone(id){
  const D = DAILIES.find(x => x[0] === id), day = dayOf(D[3]);
  if (id === 'groups'){
    const p = read('groups-progress') || {}, lv = ['e', 'm', 'h'].map(l => p['d' + day + l]);
    return lv.some(x => x && x.done && x.won) || lv.every(x => x && x.done);
  }
  if (id === 'trail') return ['trail-daily', 'trail-daily-big'].some(k => { const t = read(k); return !!(t && t.day === day && t.done); }); // Tendril: either size counts
  if (id === 'hummingbird'){ const h = read('hb-daily'); return !!(h && h.day === day && h.status === 'done'); }
  if (id === 'harvest'){ const h = read('harvest-daily'); return !!(h && h.day === day && Array.isArray(h.rounds) && h.rounds.length && h.rounds.every(r => r && r.done)); }
  if (id === 'gauge'){ const g = read('gauge-daily'); return !!(g && g.day === day && g.done === true); }
  if (id === 'keepsake'){ const k = read('keepsake-daily'); return !!(k && k.day === day && k.done === true); }
  if (id === 'rill'){ const r = read('rill-daily'); return !!(r && r.day === day && r.done); } // done even when the solution was shown
  const s = read({ five: 'five-daily', trail: 'trail-daily', cpz: 'cpz-daily', mini: 'mini-daily', bramble: 'bramble-daily' }[id]);
  return !!(s && s.day === day && s.done);
}
// HTML for the end of a results screen: "Up next" to the next unfinished daily (if any), then Back to all games.
function endButtons(id){
  const i = DAILIES.findIndex(x => x[0] === id), daily = i >= 0;
  const order = daily ? DAILIES.slice(i + 1).concat(DAILIES.slice(0, i)) : DAILIES, next = order.find(x => !dailyDone(x[0]));
  const left = DAILIES.filter(x => !dailyDone(x[0])).length;
  const home = '<a class="btn homebtn" href="index.html"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/></svg>Back to all games</a>';
  const up = next ? `<a class="btn homebtn upnext" href="${next[2]}"><span class="label">Up next</span>${next[1]}${left > 1 ? ` <small>· ${left} daily puzzles left</small>` : ''}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>`
    : daily ? '<p class="alldone">All of today\'s daily puzzles are done. See you tomorrow!</p>' : '';
  return `<div class="endnav">${up}${home}</div>`;
}

// ---- dots on the mode strip ----
// A small dot on a segment says a game is waiting there: the daily not done yet, or a practice game in progress.
// (Pebble paints its own: cfg.dots === false.) Read from the saves, so it follows every move and finish.
const LIVE = { // practice game in progress, per game
  five: () => { const g = read('five-practice'); return !!(g && !g.done && g.guesses && g.guesses.length); },
  trail: () => { const g = read('trail-practice'); return !!(g && !g.done && g.found && g.found.length); },
  mini: () => { const g = read('mini-practice'); return !!(g && !g.done && g.fill && g.fill.some(Boolean)); },
  gauge: () => { const g = read('gauge-practice'); return !!(g && g.started && !g.done && g.ans && g.ans.length); },
  hummingbird: () => { const g = read('hb-practice-run'); return !!(g && (g.status === 'paused' || g.status === 'running')); },
  keepsake: () => { const p = read('keepsake-practice'); return !!(p && p.ln && p.rc && !(p.phase === 'recall' && p.rc.stage === 'reveal')); },
  rill: () => { const all = read('rill-practice'); return !!all && Object.values(all).some(g => g && !g.done && g.values && g.values.some(Boolean)); },
};
function gpzDailyDone(){ try{ const d = read('gpz-daily'); return !!(d && window.GoDaily && d.day === GoDaily.dayIndex() && d.done); }catch(e){ return true; } }
function paintDots(){
  try{
    const m = document.getElementById('mode');
    if (m && cfg && cfg.dots !== false){
      const id = cfg.id, mark = (key, on) => {
        const b = m.querySelector(`[data-m="${key}"]`); if (!b) return;
        let d = b.querySelector('.st.dot.gn-dot');
        if (!d){ if (!on) return; d = document.createElement('i'); d.className = 'st dot gn-dot'; d.setAttribute('aria-hidden', 'true'); b.appendChild(d); }
        d.hidden = !on;
      };
      if (DAILIES.some(x => x[0] === id)) mark('daily', !dailyDone(id));
      else if (id === 'gpz') mark('daily', !gpzDailyDone());
      if (LIVE[id]) mark('practice', LIVE[id]());
    }
    if (strip) strip.querySelectorAll('button, a').forEach(el => { if (el._dot){ const d = el.querySelector('.st.dot'); if (d) d.hidden = !el._dot(); } });
  }catch(e){}
}

// Put the end buttons into a page element (by id) for the given game.
const fillEnd = (elId, id) => { const e = document.getElementById(elId); if (e) e.innerHTML = endButtons(id); };

// ---- Back gesture closes sheets ----
const hooks = {};
let stack = [], depth = 0, pending = false, pendTimer = 0, leavingFlag = false, leaveTimer = 0, waiters = [];
const openSheets = () => [...document.querySelectorAll('.sheet')].filter(s => !s.hidden);
function sync(){
  const now = openSheets();
  stack = stack.filter(s => now.includes(s));
  now.forEach(s => { if (!stack.includes(s)) stack.push(s); });
}
function topSheet(){
  let best = null, bz = -Infinity;
  stack.forEach(s => { const z = parseInt(getComputedStyle(s).zIndex, 10) || 0; if (z >= bz){ best = s; bz = z; } });
  return best;
}
function flush(){
  if (pending || leavingFlag || (depth !== stack.length && !touchWait)) return;
  const w = waiters; waiters = []; w.forEach(f => { try{ f(); }catch(e){} });
}
function reconcile(){
  if (pending || leavingFlag) return;
  sync();
  const want = stack.length;
  if (depth < want){
    // Browsers skip history entries a page adds before the person has touched it, so a sheet that is open at load
    // (first-run help) gets its entry on the first tap instead
    const ua = navigator.userActivation;
    if (ua && !ua.hasBeenActive){ waitTouch(); return; }
    while (depth < want){ depth++; try{ history.pushState({ gn: depth, sheet: stack[depth - 1].id || '' }, ''); }catch(e){} }
  } else if (depth > want){
    const n = depth - want; depth = want; pending = true;
    clearTimeout(pendTimer); pendTimer = setTimeout(() => { pending = false; reconcile(); }, 800); // popstate never came: carry on
    try{ history.go(-n); }catch(e){ pending = false; }
    return;
  }
  flush();
}
let touchWait = false;
function waitTouch(){
  if (touchWait) return; touchWait = true;
  const types = ['pointerup', 'mousedown', 'keydown', 'touchend'];
  const h = () => setTimeout(() => {
    if (!navigator.userActivation.hasBeenActive) return;
    touchWait = false; types.forEach(t => removeEventListener(t, h, true)); reconcile();
  }, 0);
  types.forEach(t => addEventListener(t, h, true));
}
// Escape closes the top-most open sheet the same way Back does (closeTop below), so every page gets it without its own code.
// It stays out of the way when: the page's own handler already dealt with the key (preventDefault or stopped it, or the
// sheet it would close is already shut), the person is typing in a text field, or the sheet says data-back="stay".
let escTop = null, escGuard = false;
addEventListener('keydown', e => { if (e.key === 'Escape'){ sync(); escTop = topSheet(); } }, true); // before the page's handlers see the key
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || escGuard || leavingFlag) return;
  const t = e.target, tag = t && t.tagName;
  if (t && (t.isContentEditable || tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file)$/.test(t.type)))) return;
  sync(); const top = topSheet();
  if (!top || top.hidden || top !== escTop) return;
  escTop = null; e.preventDefault(); closeTop(top);
});
// Close one sheet the way the page itself would. Returns false when the sheet must stay.
function closeTop(s){
  const mode = s.dataset.back || '';
  if (mode === 'stay') return false;
  const hook = hooks[s.id];
  if (hook) return hook(s) !== false;
  if (s === sheet){ close(false); return true; }
  if (mode === 'hide'){ s.hidden = true; return true; }
  if (mode){ const el = s.querySelector(mode); if (el){ el.click(); return true; } }
  const btn = s.querySelector('button[id$="Close"], button[id$="Cancel"], [data-close]');
  if (btn) btn.click();
  if (!s.hidden) s.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); // tap on the backdrop
  if (!s.hidden){ escGuard = true; try{ document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })); }finally{ escGuard = false; } }
  if (!s.hidden) s.hidden = true;
  return true;
}
addEventListener('popstate', e => {
  if (leavingFlag) return;
  const d = (e.state && e.state.gn) || 0;
  if (pending){ pending = false; clearTimeout(pendTimer); depth = d; reconcile(); return; }
  sync(); depth = d;
  let n = stack.length - d;
  while (n-- > 0){
    sync(); const top = topSheet(); if (!top) break;
    if (!closeTop(top)) break;
  }
  reconcile();
});
function leaving(){ leavingFlag = true; clearTimeout(leaveTimer); leaveTimer = setTimeout(() => { leavingFlag = false; reconcile(); }, 4000); }
addEventListener('beforeunload', leaving);
addEventListener('pageshow', e => { if (e.persisted){ leavingFlag = false; clearTimeout(leaveTimer); sync(); depth = (history.state && history.state.gn) || 0; reconcile(); } });
new MutationObserver(reconcile).observe(document.documentElement, { attributes: true, attributeFilter: ['hidden'], subtree: true });
new MutationObserver(reconcile).observe(document.body || document.documentElement, { childList: true });
// a reload or return with a sheet's entry on top (its sheet is gone): step back onto the page's own entry
if (history.state && history.state.gn > 0){
  depth = history.state.gn; pending = true;
  pendTimer = setTimeout(() => { pending = false; reconcile(); }, 800);
  try{ history.go(-depth); }catch(e){ pending = false; }
}
function settle(fn){ reconcile(); if (!pending && !leavingFlag && (depth === stack.length || touchWait)) fn(); else waiters.push(fn); }

window.GameNav = {
  endButtons, dailyDone, fillEnd,
  init(c){ cfg = c; build(); },
  open, close,
  sheetClose(id, fn){ hooks[id] = fn; },
  settle, leaving,
  get isOpen(){ return isOpen && sheet && !sheet.hidden; },
};
})();
