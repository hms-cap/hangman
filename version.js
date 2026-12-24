// The app's version and what changed, shown on the home screen's About page (the About button above the tabs).
// Every change to the app bumps this: a fix → 1.0.1, a new feature or game change → 1.1.0, a big overhaul → 2.0.0.
// Add the new entry at the top of CHANGES, and set CACHE in sw.js to 'paper-games-v' + the same version
// (that is what makes installed copies pick up the update). tools/check-version.js checks the two match.
self.APP = {
  version: '2.11.2',
  date: '2026-12-24',
  changes: [
    { v: '2.11.2', date: '2026-12-24', notes: [
      'Sudoku: number keys are spaced further apart, and on taller phones they sit in two rows (1–5 and 6–9) so each key is about twice as wide',
      'Sudoku: a number goes in when you lift your finger on the key you pressed; sliding onto a neighbour or off the key cancels, so a slightly-off tap doesn\'t enter the wrong number',
    ] },
    { v: '2.11.1', date: '2026-12-24', notes: [
      'Keepsake: you can skip a day\'s recall if you didn\'t memorise the items. There\'s no score that day, and your streak carries on once you learn the new 10',
    ] },
    { v: '2.11.0', date: '2026-12-24', notes: [
      'Pebble: the computer now only ever gets its own rack and a reshuffled mix of the tiles it can\'t see, so it can\'t peek at your rack or the bag',
      'Pebble: Tiles left (tap Bag, or find it in the ⋯ menu) shows point values and lists the big tiles still out',
    ] },
    { v: '2.10.0', date: '2026-12-20', notes: [
      'New daily memory game, Keepsake: learn 10 words, numbers and pictures today, then pick them out from lookalikes tomorrow',
      'Keepsake has an optional quick write for double points, a practice mode with a short break, and its own Memory section on the home page',
    ] },
    { v: '2.9.0', date: '2026-12-19', notes: [
      'Gauge hints now teach a rule of thumb you can reuse, like "double plus 10%" for kg to lb, the rule of 72, or "discounts multiply, they do not add", with the working for that question',
    ] },
    { v: '2.8.1', date: '2026-12-19', notes: [
      'Gauge practice: the Start button and Untimed switch now sit at the top, above the topics',
    ] },
    { v: '2.8.0', date: '2026-12-19', notes: [
      'Gauge has twice the variety: 82 kinds of question across 16 topics, including fractions and ratios, averages and cricket, percent change, bills and shopping, big numbers and geometry',
      'Gauge numbers are richer: paise and decimals, fractions, awkward real-world values, and answers from below 1 up to crores',
      'Every Gauge question has a mental-maths shortcut that lands within 5%, and Practice groups the topics into Numbers, Money, Measures and Time, speed & sport',
    ] },
    { v: '2.7.0', date: '2026-12-19', notes: [
      'Chowka Bara for two players: the board turns at each turn so whoever is playing has their home at the bottom',
      'New Seating setting (Pass the phone, Phone on the table, Don\'t turn) that you can change mid-game from Settings or the ⋯ menu; it replaces Face to face',
    ] },
    { v: '2.6.0', date: '2026-12-19', notes: [
      'Gauge starts afresh: the daily streak is reset to zero, and today\'s daily is a brand-new set under the 2-minute rules (your scores and best times are kept)',
    ] },
    { v: '2.5.0', date: '2026-12-19', notes: [
      'Gauge: no more 30-second race. Take up to 2 minutes a question; quick good estimates score best, as points start to shrink after 15 seconds',
      'Gauge: after each answer you see how close you were and how long you took; the share line adds your total time',
      'Gauge practice has an Untimed switch for relaxed play',
    ] },
    { v: '2.4.0', date: '2026-12-18', notes: [
      'Rill is resting for now: it is off the home page and the game menu (your saves are kept)',
    ] },
    { v: '2.3.0', date: '2026-12-18', notes: [
      'Rill is quicker: the daily is a small, gentle 6×6 puzzle with easy ways in, and Practice starts on Quick (Classic and Big are still there)',
      'Rill: a digit jumps you to the next empty square, a run that adds up turns its clue green, and Practice lets you pick Gentle, Steady or Tricky',
    ] },
    { v: '2.2.0', date: '2026-12-18', notes: [
      'Finished dailies on the home page now get a sticker for how you did: a trophy, a gold star, a silver rosette, a tick, or a peek eye if you looked at the answer',
      'Pebble: after today\'s daily, start a new match or practice straight from the results, and Match opens the new game setup at once',
    ] },
    { v: '2.1.0', date: '2026-12-18', notes: [
      'Tidier home page: every game is one tile. Tap it to play today\'s daily or carry on, or tap ⋯ for Practice, Match, Learn and trainers',
      'Every game has the same top bar: ← for home, and ⋯ for help, stats and a Switch game grid',
      'One mode strip in every game, such as Daily · Practice, with a dot where a game is waiting for you',
    ] },
    { v: '2.0.0', date: '2026-12-18', notes: [
      'New home page, Today\'s paper: every daily on one page as sticker tiles, grouped into Words, Numbers and Boards, with a DONE stamp when you finish',
      'Beads across the top fill in as you finish each daily, next to your streak',
      'Paused games you can resume sit right at the top, and every other game, trainer and practice mode is below',
      'Gauge is now 7 questions with 30 seconds each, scored out of 70',
    ] },
    { v: '1.20.0', date: '2026-12-18', notes: [
      'New Numbers tab with four maths games, each with a Daily (from No. 1 today) and Practice: Hummingbird, Harvest, Gauge and Rill',
      'Hummingbird: a 60-second mental maths sprint. Harvest: combine six numbers to hit a target. Gauge: estimate answers in rupees and more. Rill: cross sums',
      'Pebble: after a Daily or Practice game, watch how the target was made, turn by turn on the board',
    ] },
    { v: '1.19.0', date: '2026-12-17', notes: [
      'Pebble: clear Resume buttons. The home tile says Resume (with whose turn it is and the score) or Resume practice when you have a game going',
      'Pebble: while you play the Daily or Practice, a Resume match button takes you straight back to your match',
    ] },
    { v: '1.18.1', date: '2026-12-17', notes: [
      'Pebble: a game against the computer no longer freezes if you leave while it is thinking; it carries on when you come back',
      'Pebble: in two-player games you can switch to Daily or Practice while the pass-the-phone screen is up',
      'Pebble: an unfinished Daily is no longer lost at midnight; it waits in Practice for you to finish',
    ] },
    { v: '1.18.0', date: '2026-12-16', notes: [
      'Pebble: the home tile now has Match and Practice buttons, so a game in progress is one tap away (Match shows whose turn it is and the score)',
      'Pebble: a dot on the Match and Practice tabs shows a game in progress, and a tick on Daily shows today\'s is done',
      'Pebble: after the Daily, Continue your match takes you straight back to your game',
    ] },
    { v: '1.17.0', date: '2026-12-06', notes: [
      'All games: your phone\'s Back gesture now closes an open sheet or menu instead of leaving the game, and Escape closes sheets everywhere',
      'Pebble: laid out like the other games, with Daily · Practice · Match at the top, a New button with a New game sheet, a line showing who you\'re playing, and the buttons at the bottom of the screen',
      'Pebble: resigning now ends the game with a result and Play again',
      'Chess and Go: Play again after a game, with the same setup',
      'Sudoku, Chowka and Snake: Look at the board after a game; Chowka\'s Quit against the computer is now called Resign',
      'Menus and buttons use the same words across the games',
    ] },
    { v: '1.16.0', date: '2026-12-06', notes: [
      'Pebble: play on a bigger 11×11 board against the computer or with a friend, with its own bonus squares and an 80-tile bag. Daily and Practice stay 9×9',
      'Pebble: stats are kept separately for each board size',
      'Pebble: fixed shuffling your tiles mid-move, which could make a placed tile move the wrong letter',
      'Pebble: in pass and play, each player keeps their own tile order between turns, and a quick Enter on the cover can no longer swap the next player\'s tiles',
    ] },
    { v: '1.15.0', date: '2026-12-06', notes: [
      'Bramble is now called Pebble. Your games, stats and streak carry over',
    ] },
    { v: '1.14.0', date: '2026-11-27', notes: [
      'Bramble: new Practice mode, the Daily as often as you like: 10 turns against a target, with fresh tiles every game',
      'Bramble Practice: replay any earlier Daily with the same tiles and target, without touching your streak',
      'Home: Sudoku is now one tile, with Learn, Train and New puzzle chips showing your progress',
    ] },
    { v: '1.13.0', date: '2026-11-27', notes: [
      'New game: Bramble, a mini word-tile board game on a 9×9 board. Play the computer (Easy, Casual, Strong or Expert), pass and play with a friend, or take the Daily',
      'Bramble Daily: 10 turns with the same tiles as everyone else, trying to beat the computer\'s target score. It counts towards your daily streak',
      'Bramble: drag or tap tiles, see your score before you play, swap tiles, get a hint, and check which tiles are still unseen',
      'Word lists: more slurs and crude words removed from Tendril and Bramble',
    ] },
    { v: '1.12.0', date: '2026-11-27', notes: [
      'Tendril: everyday words now count, including plurals and other forms (tall, gentle, teams, rating); rare words like ratel stay as bonus words',
      'Tendril: Small and Big puzzles every day: Small is 4×4 with 10 to 18 words, Big is 5×5 with 35 to 60. Finish either one to keep your streak',
      'Tendril practice: choose a Small or Big grid',
      'Tendril no longer accepts swear words, slurs, explicit words or abbreviations',
      'Puzzles you already finished stay finished, and words you found earlier as bonus now count',
      'Word lists use wordfreq by Robyn Speer (CC BY-SA 4.0) and SCOWL by Kevin Atkinson (see About)',
    ] },
    { v: '1.11.1', date: '2026-11-26', notes: [
      'Sudoku: pencil notes are now only marked when that number is already placed in the same row, column or box. The dashed outline that hinted the right number had been crossed out is gone',
    ] },
    { v: '1.11.0', date: '2026-11-25', notes: [
      'Sudoku: new Strategy training: 30 practice positions for each of the 12 techniques, from Full House to Swordfish',
      'Find the step yourself: place the number, or cross off the candidates the technique removes, then Check; Show why walks you through it',
      'Training tracks each technique, with a mastery meter (5 right first time in a row), Mixed review, and a Sudoku Training tile on the home screen',
      'Sudoku: with Show mistakes on, pencil notes that clash with a placed number turn red, and a square whose notes have lost the right number gets a dashed outline. These are never counted as mistakes',
      'Game menus no longer squash their options on small screens',
    ] },
    { v: '1.10.0', date: '2026-11-25', notes: [
      'Sudoku: new Learn mode: go through the rules and all 12 techniques step by step without starting a puzzle',
      'A new "Learn Sudoku" tile on the home screen, plus a Learn Sudoku entry in the Sudoku menu and the New puzzle screen',
      'Learn tracks what you have worked through, with ticks and a progress bar, and a Next topic button takes you straight on',
      'A new short lesson, The basics, explains the three Sudoku rules and solves one square for you',
    ] },
    { v: '1.9.0', date: '2026-11-23', notes: [
      'Sudoku: a new player rating that goes up and down with every puzzle, like a chess rating',
      'Every Sudoku puzzle now has its own difficulty rating, based on the techniques it needs',
      'Your score takes in mistakes, hints, guess-like moves and (a little) how long you took',
      'See which techniques you used after each puzzle, plus a technique profile and rating chart',
      'The level picker suggests the level that suits your rating',
    ] },
    { v: '1.8.1', date: '2026-11-19', notes: [
      'Games now open straight away with no network or a weak signal: before, a page could stay blank for a long time waiting on its fonts',
      'The handwriting and number fonts are now saved on your device, so games look right offline too',
      'With no signal the app no longer waits on every file before using its saved copy',
    ] },
    { v: '1.8.0', date: '2026-11-18', notes: [
      'Trellis practice: 29 more mini crosswords, bringing Practice up to 109 puzzles',
    ] },
    { v: '1.7.1', date: '2026-11-18', notes: [
      'Trellis: the squares no longer change shape as you type; every square stays the same size whatever letter goes in it',
    ] },
    { v: '1.7.0', date: '2026-11-18', notes: [
      'Trellis: new Practice mode with 80 extra mini crosswords, played in a shuffled order and kept apart from the daily puzzle and its streak',
      'Trellis practice options: auto-check wrong letters as you type, and starter letters (a few squares or the first letter of every word)',
      'Trellis: choose whether typing skips filled squares, and hide the timer if you prefer',
      'Trellis practice keeps its own statistics, including clean solves and your best clean time',
    ] },
    { v: '1.6.0', date: '2026-10-25', notes: [
      'Chess Trainer and Go Trainer: every level now starts with a short lesson: the idea, pictures of it on the board, and a worked example from the level\'s own drills',
      'The lesson appears the first time you start a level (or one of the opening lessons); after that, the Lesson button on the level brings it back',
    ] },
    { v: '1.5.2', date: '2026-10-24', notes: [
      'Chowka Bara: restarting during the computer\'s turn no longer carries its throw or move into the new game',
    ] },
    { v: '1.5.1', date: '2026-10-24', notes: [
      'Chowka Bara: you and the computer now throw with exactly the same single, tested throw (four fair 50/50 shells), and a shake can never change the odds',
      'Chowka Bara: see the throws for yourself: the end of each game shows how many bara and chowka each side threw, and the menu keeps a running tally against the computer',
    ] },
    { v: '1.5.0', date: '2026-10-24', notes: [
      'New daily game: Trellis, a 5 × 5 mini crossword with a new puzzle every day, a timer, check and reveal, and every past puzzle to play',
    ] },
    { v: '1.4.0', date: '2026-10-24', notes: [
      'Hangman: three ways to win, picked at random: the figure walks away, floats off on balloons spelling the word, or swings on the gallows-turned-swing',
      'Hangman: two ways to lose: an eraser rubs the figure out, or it is wiped off a chalkboard with a duster',
    ] },
    { v: '1.3.0', date: '2026-10-24', notes: [
      'Hangman: solve the word and the figure is freed: it hops, waves and walks off the page whistling',
      'Hangman: run out of guesses and a pencil eraser rubs the figure out',
    ] },
    { v: '1.2.1', date: '2026-10-24', notes: [
      'Clover: a much bigger finish, with a giant four-leaf clover and larger clovers showering down',
    ] },
    { v: '1.2.0', date: '2026-10-24', notes: [
      'Tendril: every word you find grows a flower or fruit on its vine (daisy, sunflower, cherries, strawberry and more)',
    ] },
    { v: '1.1.0', date: '2026-10-23', notes: [
      'End-of-game moments in every game except Hangman, each in its own theme:',
      'Sudoku: digits fly off the grid; Tendril: vines climb the screen; Clover: four-leaf clovers shower down',
      'Chess: a gold wave and crowns; Go: ink ripples and scattering stones; Chowka Bara: a rangoli and cowry shells',
      'Snake: the snake crumbles, with fireworks for a new best; trainers: stars for a pass, fireworks for mastery',
    ] },
    { v: '1.0.1', date: '2026-10-23', notes: [
      'About is now a button above the game tabs, next to the time played',
    ] },
    { v: '1.0.0', date: '2026-10-23', notes: [
      'First numbered version, with an About tab on the home screen',
      'Stelium: tide-pool colours, a live starfish, win and loss moments, and stats as a night sky',
      'Sudoku: wrong numbers are ringed as well as red; with Show mistakes off nothing is marked',
      'Chess, Go and Sudoku: Back to all games from the new-game screen',
      'Time played, per player, with a stats sheet',
      'Up to 5 players on one device, each with their own colour and saves',
      'Swipe between the home tabs',
    ] },
  ],
};
