// Game icons shared by the game pages (the title ball, the Switch game grid) and anything else that wants one.
// window.GameIcons.svg(id, size?) returns an inline <svg> string: the game's mark drawn on a round, coloured ball.
// ids are the ones game-nav.js uses: hangman sudoku five trail groups mini chess cpz trainer go gpz gtrainer snake chowka
// bramble hummingbird harvest gauge rill keepsake. The artists' names also work (stelium tendril clover trellis pebble humming chesspz gopz).
(function(){
'use strict';
const COLORS = {
  hangman: '#c0393f', sudoku: '#1f7a63', five: '#d38c1f', trail: '#2e5ea6', groups: '#7457a6', mini: '#1f8796',
  chess: '#33424f', cpz: '#2b6c84', trainer: '#8a4f7d', go: '#5a6b3a', gpz: '#7a6a2e', gtrainer: '#3f6f5a',
  snake: '#4f7f2a', chowka: '#a8592c', bramble: '#9b3358', hummingbird: '#c2278f', harvest: '#80961a', gauge: '#0b78ad', rill: '#4b52c4', keepsake: '#9147c9',
};
const NAMES = {
  hangman: 'Hangman', sudoku: 'Sudoku', five: 'Stelium', trail: 'Tendril', groups: 'Clover', mini: 'Trellis',
  chess: 'Chess', cpz: 'Chess Puzzles', trainer: 'Chess Trainer', go: 'Go', gpz: 'Go Problems', gtrainer: 'Go Trainer',
  snake: 'Snake', chowka: 'Chowka Bara', bramble: 'Pebble', hummingbird: 'Hummingbird', harvest: 'Harvest', gauge: 'Gauge', rill: 'Rill', keepsake: 'Keepsake',
};
const ALIAS = { stelium: 'five', tendril: 'trail', clover: 'groups', trellis: 'mini', pebble: 'bramble', humming: 'hummingbird', chesspz: 'cpz', gopz: 'gpz' };
// Each mark is drawn in a 30 x 30 box, white on the ball (a few use the ball colour for detail).
const KNIGHT = '<path d="M8 27h14v-3H8zM10 24l1-7-3-2 2-5c3-4 8-4 10 1l2 5-5-1 1 9z" fill="#fff"/>';
const STONES = '<circle cx="10" cy="15" r="6.5" fill="#1d1d1d"/><circle cx="20" cy="15" r="6.5" fill="#fff"/>';
const STEPS = '<g fill="#fff"><rect x="21" y="21" width="2.4" height="6" rx=".6"/><rect x="24.3" y="16" width="2.4" height="11" rx=".6"/><rect x="27.6" y="10" width="2.4" height="17" rx=".6"/></g>';
const GLYPH = {
  five: '<g font-family="Inter,system-ui,sans-serif" font-weight="800" font-size="11" text-anchor="middle"><rect x="1" y="8" width="13" height="13" rx="3" fill="#fff"/><text x="7.5" y="18" fill="#d38c1f">S</text><rect x="16" y="8" width="13" height="13" rx="3" fill="#ffe6b8"/><text x="22.5" y="18" fill="#a86a0e">T</text></g>',
  groups: '<g fill="#fff"><circle cx="10" cy="10" r="6"/><circle cx="20" cy="10" r="6"/><circle cx="10" cy="20" r="6"/><circle cx="20" cy="20" r="6"/></g><circle cx="15" cy="15" r="3" fill="#7457a6"/>',
  trail: '<g fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M5 26C8 16 14 18 15 11s7-8 10-7"/><path d="M12 17c-3-1-5-4-4-7M19 9c2 2 5 2 7 0"/></g>',
  mini: '<g fill="#fff"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="11.5" y="3" width="7" height="7" rx="1.5"/><rect x="20" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="11.5" width="7" height="7" rx="1.5"/><rect x="20" y="11.5" width="7" height="7" rx="1.5"/><rect x="3" y="20" width="7" height="7" rx="1.5"/><rect x="11.5" y="20" width="7" height="7" rx="1.5"/><rect x="20" y="20" width="7" height="7" rx="1.5"/></g><rect x="11.5" y="11.5" width="7" height="7" rx="1.5" fill="#0f5a64"/>',
  bramble: '<g font-family="Inter,system-ui,sans-serif" font-weight="800" font-size="10" text-anchor="middle"><rect x="2" y="9" width="12" height="12" rx="3" fill="#fff"/><text x="8" y="18.5" fill="#9b3358">P</text><rect x="16" y="9" width="12" height="12" rx="3" fill="#f4c9d7"/><text x="22" y="18.5" fill="#6f2140">E</text></g>',
  harvest: '<g fill="#fff" stroke="#fff" stroke-width="2.5" stroke-linecap="round"><path d="M15 28V8" fill="none"/><path d="M15 10c-4-1-5-4-5-6 3 0 5 2 5 6zM15 10c4-1 5-4 5-6-3 0-5 2-5 6zM15 17c-4-1-5-4-5-6 3 0 5 2 5 6zM15 17c4-1 5-4 5-6-3 0-5 2-5 6z"/></g>',
  hummingbird: '<path d="M5 17c4-1 7-4 9-8 1 4 4 6 9 6-3 3-7 5-12 5l-6 5 2-6z" fill="#fff"/><path d="M23 15l6-2" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="20" cy="14" r="1.3" fill="#c2278f"/>',
  gauge: '<g fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"><path d="M4 22a11 11 0 0 1 22 0"/><path d="M15 22l6-8"/></g><circle cx="15" cy="22" r="2" fill="#fff"/>',
  rill: '<rect x="3" y="3" width="11" height="11" rx="2" fill="#2f3590"/><path d="M3 3l11 11" stroke="#fff" stroke-width="1.5"/><g fill="#fff"><rect x="16" y="3" width="11" height="11" rx="2"/><rect x="3" y="16" width="11" height="11" rx="2"/><rect x="16" y="16" width="11" height="11" rx="2"/></g><g font-family="Inter,system-ui,sans-serif" font-size="8" font-weight="800" fill="#4b52c4" text-anchor="middle"><text x="21.5" y="12">4</text><text x="8.5" y="25">3</text></g>',
  keepsake: '<circle cx="15" cy="18" r="9.5" fill="#fff"/><path d="M11.5 9.5L15 3.8l3.5 5.7" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 23.6c-4.6-3.2-5.9-5.2-5.9-7.2 0-1.8 1.3-3 2.9-3 1.1 0 2.3.7 3 1.8.7-1.1 1.9-1.8 3-1.8 1.6 0 2.9 1.2 2.9 3 0 2-1.3 4-5.9 7.2z" fill="#9147c9"/>',
  chess: KNIGHT,
  cpz: KNIGHT + '<path d="M25 2.5l1.3 2.7 2.9.4-2.1 2 .5 2.9-2.6-1.4-2.6 1.4.5-2.9-2.1-2 2.9-.4z" fill="#ffd66b"/>',
  trainer: '<g transform="translate(-3 0)">' + KNIGHT + '</g>' + STEPS,
  go: STONES,
  gpz: '<g stroke="#e9dcae" stroke-width="1"><path d="M3 8h24M3 15h24M3 22h24M8 3v24M15 3v24M22 3v24"/></g><circle cx="15" cy="15" r="4" fill="#1d1d1d"/><circle cx="22" cy="15" r="4" fill="#fff"/><circle cx="15" cy="8" r="4" fill="#fff"/>',
  gtrainer: '<g transform="translate(-3 0) scale(.9) translate(1.5 1.5)">' + STONES + '</g>' + STEPS,
  sudoku: '<g stroke="#fff" stroke-width="1.5" fill="none"><rect x="4" y="4" width="22" height="22" rx="2"/><path d="M11.3 4v22M18.6 4v22M4 11.3h22M4 18.6h22"/></g><text x="15" y="18" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="7" font-weight="800" fill="#fff">5</text>',
  chowka: '<g fill="#fff"><ellipse cx="10" cy="15" rx="4" ry="6"/><ellipse cx="20" cy="15" rx="4" ry="6"/></g><circle cx="10" cy="15" r="1.4" fill="#a8592c"/>',
  hangman: '<g fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><path d="M6 26h12M9 26V4h9v4"/><circle cx="18" cy="11" r="3"/><path d="M18 14v5M15 16h6"/></g>',
  snake: '<path d="M5 22h9V9h11" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>',
};
const key = id => ALIAS[id] || id;
// the ball: a coloured disc, a faint rim, and the mark at about two thirds of its width
function svg(id, size){
  const k = key(id), c = COLORS[k], g = GLYPH[k];
  if (!c || !g) return '';
  const wh = size ? ` width="${size}" height="${size}"` : '';
  return `<svg class="gn-ball-svg" viewBox="0 0 48 48"${wh} aria-hidden="true" focusable="false"><circle cx="24" cy="24" r="24" fill="${c}"/><circle cx="24" cy="24" r="22.8" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="2.4"/><g transform="translate(8.5 8.5) scale(1.03)">${g}</g></svg>`;
}
window.GameIcons = {
  svg,
  color: id => COLORS[key(id)] || '#66727b',
  name: id => NAMES[key(id)] || '',
  ids: Object.keys(COLORS),
};
})();
