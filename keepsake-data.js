// Keepsake: the pools the daily and practice sets are drawn from. Plain data (no DOM), usable in Node and the browser.
//
//  WORD_GROUPS     groups of 3 to 5 lookalike words, each word in exactly one group. A lookalike is either the same kind of
//                  thing (tiger / leopard, violin / cello) or close in spelling or sound (carrot / parrot, candle / cradle).
//                  Words are concrete, easy to picture, at most 8 letters, and kept polite.
//  PICTURE_GROUPS  groups of 3 to 5 close emoji, each [emoji, name, ...other names the quick write also accepts]. Every
//                  emoji is Unicode 12 or older (so iOS and Android both draw it) and none needs a variation selector.
//  NUMBER_LABELS   the labels a number can carry ("Locker 4817") with how many digits that kind of number has.
//  FACTS           a gentle line for the break in Practice.
(function(root){
'use strict';

const WORD_GROUPS = [
  // the same kind of thing
  ['tiger', 'leopard', 'jaguar', 'cheetah', 'panther'],
  ['violin', 'cello', 'viola', 'harp'],
  ['trumpet', 'trombone', 'clarinet', 'flute', 'oboe'],
  ['hammer', 'mallet', 'wrench', 'chisel', 'pliers'],
  ['maple', 'birch', 'willow', 'cedar', 'poplar'],
  ['tulip', 'daisy', 'lily', 'orchid', 'poppy'],
  ['robin', 'sparrow', 'finch', 'wren', 'thrush'],
  ['sofa', 'couch', 'bench', 'settee', 'divan'],
  ['jacket', 'blazer', 'cardigan', 'hoodie', 'parka'],
  ['spade', 'shovel', 'trowel', 'rake', 'hoe'],
  ['river', 'creek', 'stream', 'brook', 'canal'],
  ['cliff', 'canyon', 'valley', 'mesa', 'dune'],
  ['falcon', 'eagle', 'hawk', 'osprey', 'kestrel'],
  ['beetle', 'cricket', 'mantis', 'hornet', 'locust'],
  ['rabbit', 'hare', 'gerbil', 'hamster', 'ferret'],
  ['pumpkin', 'squash', 'marrow', 'gourd'],
  ['walnut', 'almond', 'cashew', 'pecan'],
  ['bucket', 'basket', 'hamper', 'crate', 'trunk'],
  // close in spelling or sound
  ['carrot', 'parrot', 'carpet', 'carton'],
  ['lantern', 'lantana', 'lectern'],
  ['candle', 'cradle', 'handle', 'ladle'],
  ['mitten', 'kitten', 'button'],
  ['bridge', 'fridge', 'ridge', 'bridle'],
  ['castle', 'cattle', 'kettle', 'nettle'],
  ['pepper', 'copper', 'pebble', 'puppet'],
  ['barrel', 'barrow', 'burrow'],
  ['ladder', 'rudder', 'adder'],
  ['saddle', 'paddle', 'pedal', 'medal'],
  ['whale', 'wheel', 'wheat'],
  ['pear', 'pearl', 'peach', 'beach'],
  ['goose', 'moose', 'mouse', 'horse', 'house'],
  ['spoon', 'spool', 'stool', 'school'],
  ['bread', 'bead', 'thread', 'braid'],
  ['plane', 'plate', 'plant', 'plank', 'planet'],
  ['clock', 'block', 'flock', 'frock'],
  ['shell', 'shelf', 'shield'],
];

const PICTURE_GROUPS = [
  // food
  [['🍎', 'apple', 'red apple'], ['🍏', 'green apple'], ['🍅', 'tomato'], ['🍒', 'cherries', 'cherry']],
  [['🍋', 'lemon'], ['🍊', 'orange', 'tangerine'], ['🍑', 'peach'], ['🥭', 'mango']],
  [['🍇', 'grapes', 'grape'], ['🍓', 'strawberry'], ['🍉', 'watermelon'], ['🍈', 'melon']],
  [['🥕', 'carrot'], ['🌽', 'corn', 'sweetcorn'], ['🥒', 'cucumber'], ['🥦', 'broccoli']],
  [['🍞', 'bread', 'loaf'], ['🥐', 'croissant'], ['🥖', 'baguette'], ['🥨', 'pretzel']],
  // animals
  [['🐯', 'tiger'], ['🐆', 'leopard'], ['🦁', 'lion'], ['🐱', 'cat']],
  [['🐶', 'dog', 'puppy'], ['🐺', 'wolf'], ['🦊', 'fox'], ['🐻', 'bear']],
  [['🐧', 'penguin'], ['🦆', 'duck'], ['🦢', 'swan'], ['🦉', 'owl']],
  [['🐟', 'fish'], ['🐠', 'tropical fish', 'clownfish'], ['🐡', 'pufferfish'], ['🦈', 'shark']],
  [['🐝', 'bee'], ['🐞', 'ladybird', 'ladybug'], ['🦋', 'butterfly'], ['🐛', 'caterpillar']],
  // things that move
  [['⛵', 'sailboat', 'sailing boat'], ['🚤', 'speedboat'], ['🛶', 'canoe'], ['🚢', 'ship']],
  [['🚗', 'car'], ['🚕', 'taxi'], ['🚙', 'jeep'], ['🚌', 'bus']],
  [['🚁', 'helicopter'], ['🚀', 'rocket'], ['🛸', 'flying saucer', 'ufo'], ['🪂', 'parachute']],
  // sky and plants
  [['⭐', 'star'], ['🌟', 'glowing star'], ['✨', 'sparkles'], ['🌠', 'shooting star']],
  [['🌙', 'crescent moon', 'moon'], ['🌕', 'full moon'], ['🌛', 'quarter moon'], ['🌚', 'new moon']],
  [['🌹', 'rose'], ['🌷', 'tulip'], ['🌻', 'sunflower'], ['🌸', 'cherry blossom']],
  [['🌲', 'pine tree', 'evergreen'], ['🌳', 'oak tree', 'tree'], ['🌴', 'palm tree', 'palm'], ['🌵', 'cactus']],
  // things around us
  [['⚽', 'football', 'soccer ball'], ['🏀', 'basketball'], ['🏐', 'volleyball'], ['🎾', 'tennis ball']],
  [['🎸', 'guitar'], ['🎻', 'violin', 'fiddle'], ['🎺', 'trumpet', 'bugle'], ['🥁', 'drum', 'snare drum']],
  [['🎩', 'top hat'], ['👒', 'sun hat'], ['🧢', 'baseball cap'], ['🎓', 'graduation cap', 'mortarboard']],
  [['👟', 'sneaker', 'trainer'], ['👞', 'shoe'], ['👢', 'boot'], ['👡', 'sandal']],
  [['⏰', 'alarm clock'], ['⌚', 'wristwatch', 'watch'], ['⏳', 'hourglass'], ['🧭', 'compass']],
  [['🔑', 'key'], ['🔒', 'padlock', 'lock'], ['🔓', 'open padlock', 'unlocked'], ['🔔', 'bell']],
];

// A number is label + digits ("Locker 4817") or just digits. digits: how many digits that kind has.
const NUMBER_LABELS = [
  { label: 'Locker', digits: [3, 4] },
  { label: 'Bus', digits: [3] },
  { label: 'Room', digits: [3, 4] },
  { label: 'PIN', digits: [4] },
  { label: 'Seat', digits: [3] },
  { label: 'Ticket', digits: [5] },
  { label: 'Flight', digits: [3, 4] },
  { label: 'Table', digits: [3] },
  { label: 'Order', digits: [4, 5] },
  { label: 'Bay', digits: [3] },
  { label: 'Lane', digits: [3] },
];

const FACTS = [
  'Honey stored in a jar can stay good for thousands of years.',
  'An octopus has three hearts.',
  'Bananas are berries; strawberries are not.',
  'A group of crows is called a murder.',
  'Sea otters hold hands while they sleep.',
  'The Eiffel Tower grows a little taller in summer.',
  'A day on Venus is longer than its year.',
  'Wombats make cube-shaped droppings.',
  'There are more trees on Earth than stars in the Milky Way, by some counts.',
  'Your nose and ears keep growing slowly all your life.',
];

const api = { WORD_GROUPS, PICTURE_GROUPS, NUMBER_LABELS, FACTS };
root.KeepsakeData = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
