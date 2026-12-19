// Wardrobe: the shop catalog, the monthly weekly items, and the pixel art for every cosmetic.
// Cosmetics never touch XP, the cap or streaks. Coins come from core.mjs (coinsEarned).
import { weekStart } from './core.mjs';

/* ---------- palette ---------- */
// Sweetie-16 plus a few extras. 's' is skin, so palettes can recolor clothes without recoloring the face.
export const PAL = {
  '#': '#f4f4f4', r: '#b13e53', o: '#ef7d57', y: '#ffcd75', h: '#5d275d', s: '#ffcd75', E: '#1a1c2c', b: '#41a6f6',
  k: '#333c57', g: '#38b764', d: '#566c86', m: '#94b0c2', l: '#a7f070', t: '#257179', n: '#29366f', v: '#3b5dc9',
  c: '#73eff7', p: '#f5a3c7', w: '#8b5a2b', z: '#4a2f1f', G: '#ffd700',
};

export const svgOf = (rows, size, pal = PAL) => {
  const w = rows[0].length, h = rows.length;
  const dims = size ? `height="${size}" width="${Math.round((size * w) / h)}"` : '';
  let rects = '';
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (pal[c]) rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${pal[c]}"/>`; }));
  return `<svg viewBox="0 0 ${w} ${h}" ${dims} xmlns="http://www.w3.org/2000/svg">${rects}</svg>`;
};

// Paint a sprite (rows of chars) onto a grid. '.' leaves a pixel alone, '_' clears it.
const paint = (g, rows, x0 = 0, y0 = 0) => rows.forEach((row, j) => [...row].forEach((c, i) => {
  const y = y0 + j, x = x0 + i;
  if (c === '.' || !g[y] || x < 0 || x >= g[y].length) return;
  g[y][x] = c === '_' ? '.' : c;
}));
const grid = (w, h) => Array.from({ length: h }, () => Array(w).fill('.'));
const rowsOf = g => g.map(r => r.join(''));

/* ---------- hero ---------- */
const HERO = ['............', '............', '....hhhh....', '...hhhhhh...', '...ssssss...', '...sEssEs...', '...ssssss...', '....bbbb....', '..bbbbbbbb..', '.s.bbbbbb.s.', '.s.bbbbbb.s.', '...bb..bb...', '...bb..bb...', '..kkk..kkk..'];

// Hats paint over rows 0-4.
const HATS = {
  cap: ['............', '....rrrr....', '...rrrrrr...', '...rrrrrr...', '...kkkkkkk..'],
  beanie: ['.....##.....', '....tttt....', '...tttttt...', '...mmmmmm...'],
  wizard: ['.....nn.....', '....nnyn....', '...nynnnn...', '.nnnnnnnnnn.'],
  tricorn: ['............', '...z....z...', '..zzzzzzzz..', '.zyyyyyyyyz.'],
  santa: ['........#...', '....rrrrr...', '...rrrrrr...', '..########..'],
  antlers: ['..w.w..w.w..', '..www..www..', '...w....w...', '............', '............', '............', '.....rr.....'],
  party: ['.....b......', '.....pv.....', '....ypyp....', '...pypypy...'],
  hearts: ['.rr......rr.', '..m......m..', '...m....m...', '...pppppp...'],
  leprechaun: ['...gggggg...', '...gggggg...', '...EEGGEE...', '.gggggggggg.'],
  bunny: ['...#p..p#...', '...#p..p#...', '...##..##...'],
  flowers: ['............', '............', '...pyg#gp...'],
  bucket: ['............', '....mmmm....', '...mmmmmm...', '..mmmmmmmm..'],
  tophat: ['...nnnnnn...', '...nn#nnn...', '...rrrrrr...', '.nnnnnnnnnn.'],
  visor: ['............', '............', '............', '...rrrrrr...', '...kkkkkkk..'],
  fallbeanie: ['.....yy.....', '....oooo....', '...oooooo...', '...wwwwww...'],
  witch: ['......E.....', '.....EEE....', '....hhhhh...', '.EEEEEEEEEE.'],
  pilgrim: ['...EEEEEE...', '...EEEEEE...', '...ddGGdd...', '.EEEEEEEEEE.'],
  // level gear, kept as the prestige track
  headband: ['............', '............', '............', '............', '...rrrrrrr..', '..........r.'],
  helmet: ['............', '.....rr.....', '....mrrm....', '...mmmmmm...'],
  crown: ['............', '...y.yy.y...', '...yyrryy...', '...hhhhhh...'],
};

// Hair paints over rows 0-8. Bald spots use skin.
const HAIR = {
  buzz: ['............', '............', '....s#ss....', '...ssssss...'],
  long: ['............', '............', '...hhhhhh...', '..hhhhhhhh..', '..h......h..', '..h......h..', '..h......h..', '..hh....hh..'],
  mohawk: ['.....hh.....', '.....hh.....', '....shhs....', '...sshhss...'],
  mullet: ['............', '............', '....hhhh....', '...hhhhhh...', '............', '............', '..h......h..', '..hh....hh..', '..hh....hh..'],
};

// Outfits recolor the shirt (rows 7-10) and legs (rows 11-12) with a pattern.
const OUTFITS = {
  flannel: { shirt: 'r', accent: 'z', pattern: 'check', pants: 'n' },
  tracksuit: { shirt: 'g', accent: '#', pattern: 'sides', pants: 'g' },
  hawaiian: { shirt: 'o', accent: 'y', pattern: 'dots', pants: 'm' },
  cycling: { shirt: 'v', accent: 'y', pattern: 'band', pants: 'E' },
  pastel: { shirt: 'p', accent: 'c', pattern: 'band', pants: 'c' },
  overalls: { shirt: 'r', accent: 'v', pattern: 'bib', pants: 'v' },
  tank: { shirt: 'c', accent: 's', pattern: 'tank', pants: 'o' },
  lifeguard: { shirt: 'r', accent: '#', pattern: 'cross', pants: 'r' },
  letterman: { shirt: 'r', accent: '#', pattern: 'sleeves', pants: 'n' },
  armor: { shirt: 'b', accent: 'm', pattern: 'armor', pants: 'b' },
};
function dressOutfit(g, o) {
  for (let y = 7; y <= 12; y++) for (let x = 0; x < 12; x++) {
    if (g[y][x] !== 'b') continue;
    let c = y >= 11 ? o.pants : o.shirt;
    if (y <= 10) {
      const p = o.pattern;
      if (p === 'check' && (x + y) % 2) c = o.accent;
      if (p === 'sides' && (x === 3 || x === 8)) c = o.accent;
      if (p === 'dots' && (x * 3 + y) % 5 === 0) c = o.accent;
      if (p === 'band' && y === 9) c = o.accent;
      if (p === 'bib' && y >= 9 && x >= 4 && x <= 7) c = o.accent;
      if (p === 'tank' && y === 8 && (x <= 3 || x >= 8)) c = o.accent;
      if (p === 'cross' && ((y === 9 && x >= 4 && x <= 7) || (x === 5 || x === 6) && y >= 8)) c = o.accent;
      if (p === 'sleeves' && y === 8 && (x <= 3 || x >= 8)) c = o.accent;
      if (p === 'armor' && (y === 9 || y === 10) && x >= 4 && x <= 7) c = (y === 10 && (x === 5 || x === 6)) ? 'y' : o.accent;
    }
    if (y >= 11 && o.pattern === 'sides' && (x === 3 || x === 8)) c = o.accent;
    g[y][x] = c;
  }
}

// Capes show at the shoulders, flare past the legs, and hang between them.
const CAPE_PX = [[2, 8], [9, 8], [5, 11], [6, 11], [5, 12], [6, 12], [5, 13], [6, 13], [2, 11], [9, 11], [2, 12], [9, 12]];
const CAPES = {
  hero: { color: 'r' },
  cloud: { color: '#', accent: 'm', spots: [[5, 12], [2, 12], [9, 11]] },
  flame: { color: 'o', accent: 'y', spots: [[5, 13], [6, 13], [2, 12], [9, 12]] },
  galaxy: { color: 'h', accent: 'y', spots: [[6, 11], [2, 12], [5, 13]] },
  clover: { color: 'g', accent: 'l', spots: [[5, 12], [9, 11]] },
  firework: { color: 'n', accent: 'y', spots: [[5, 11], [9, 12], [6, 13]], accent2: 'r', spots2: [[2, 11], [6, 12]] },
  vampire: { color: 'E', accent: 'r', spots: [[5, 11], [6, 11]], collar: true },
  harvest: { color: 'o', accent: 'w', spots: [[6, 12], [2, 11], [9, 12]] },
  confetti: { color: 'v', accent: 'p', spots: [[5, 11], [9, 12]], accent2: 'y', spots2: [[6, 12], [2, 12]] },
  wings: { wings: true },
};
function dressCape(g, c) {
  if (c.wings) {
    for (const [x, y] of [[0, 6], [1, 7], [0, 7], [0, 8], [11, 6], [10, 7], [11, 7], [11, 8]]) g[y][x] = '#';
    for (const [x, y] of [[1, 8], [10, 8]]) g[y][x] = 'p';
    return;
  }
  for (const [x, y] of CAPE_PX) g[y][x] = c.color;
  for (const [x, y] of c.spots || []) g[y][x] = c.accent;
  for (const [x, y] of c.spots2 || []) g[y][x] = c.accent2;
  if (c.collar) { g[7][3] = 'E'; g[7][8] = 'E'; g[6][2] = 'E'; g[6][9] = 'E'; }
}

// Palettes swap clothing and hair colors. Skin stays skin.
const PALETTES = {
  gameboy: null, // handled by brightness below
  sunset: { b: 'o', v: 'r', n: 'h', t: 'r', c: 'y', g: 'o', m: 'p', k: 'z', h: 'z' },
  ice: { b: 'c', v: 'b', n: 'v', r: 'v', o: 'c', g: 't', h: '#', k: 'n', z: 'n', w: 'm' },
  neon: { b: 'p', v: 'h', n: 'h', h: 'l', r: 'c', o: 'p', k: 'h', m: 'l', g: 'c' },
};
const GB = ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'];
export function paletteFor(id) {
  if (!id || !(id in PALETTES)) return PAL;
  if (id === 'gameboy') {
    const out = {};
    for (const [k, hex] of Object.entries(PAL)) {
      const n = parseInt(hex.slice(1), 16), lum = 0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255);
      out[k] = GB[Math.min(3, Math.floor(lum / 64))];
    }
    return out;
  }
  const map = PALETTES[id], out = { ...PAL };
  for (const [from, to] of Object.entries(map)) out[from] = PAL[to];
  return out;
}

/* ---------- catalog ---------- */
// slot: hat, hair, outfit, cape, palette, pet, petwear, toy, bed. art: the key in the art tables above.
export const ITEMS = [
  { id: 'cap', slot: 'hat', name: 'BALL CAP', price: 40 },
  { id: 'beanie', slot: 'hat', name: 'BEANIE', price: 40 },
  { id: 'wizard', slot: 'hat', name: 'WIZARD HAT', price: 120 },
  { id: 'tricorn', slot: 'hat', name: 'PIRATE TRICORN', price: 150 },
  { id: 'buzz', slot: 'hair', name: 'BUZZ SHINE', price: 30 },
  { id: 'long', slot: 'hair', name: 'LONG HAIR', price: 50 },
  { id: 'mohawk', slot: 'hair', name: 'MOHAWK', price: 50 },
  { id: 'mullet', slot: 'hair', name: 'MULLET', price: 60 },
  { id: 'flannel', slot: 'outfit', name: 'FLANNEL', price: 60 },
  { id: 'tracksuit', slot: 'outfit', name: 'TRACKSUIT', price: 80 },
  { id: 'hawaiian', slot: 'outfit', name: 'HAWAIIAN SHIRT', price: 80 },
  { id: 'cycling', slot: 'outfit', name: 'CYCLING KIT', price: 100 },
  { id: 'cloud', slot: 'cape', name: 'CLOUD CAPE', price: 100 },
  { id: 'flame', slot: 'cape', name: 'FLAME CAPE', price: 150 },
  { id: 'galaxy', slot: 'cape', name: 'GALAXY CAPE', price: 200 },
  { id: 'gameboy', slot: 'palette', name: 'GAME BOY GREEN', price: 60 },
  { id: 'sunset', slot: 'palette', name: 'SUNSET', price: 80 },
  { id: 'ice', slot: 'palette', name: 'ICE', price: 80 },
  { id: 'neon', slot: 'palette', name: 'NEON ARCADE', price: 120 },
  // pets
  { id: 'frog', slot: 'pet', name: 'FROG', price: 120 },
  { id: 'cat', slot: 'pet', name: 'CAT', price: 150 },
  { id: 'dog', slot: 'pet', name: 'DOG', price: 150 },
  { id: 'owl', slot: 'pet', name: 'OWL', price: 180 },
  { id: 'cow', slot: 'pet', name: 'COW', price: 200 },
  { id: 'spider', slot: 'pet', name: 'SPIDER', price: 200 },
  { id: 'dragon', slot: 'pet', name: 'BABY DRAGON', price: null, earned: true },
  { id: 'bandana', slot: 'petwear', name: 'BANDANA', price: 40 },
  { id: 'bowtie', slot: 'petwear', name: 'BOW TIE', price: 40 },
  { id: 'tinyhat', slot: 'petwear', name: 'TINY HAT', price: 50 },
  { id: 'sweater', slot: 'petwear', name: 'UGLY SWEATER', price: 60 },
  { id: 'scarf', slot: 'petwear', name: 'DRAGON SCARF', price: null, earned: true },
  { id: 'ball', slot: 'toy', name: 'TENNIS BALL', price: 30 },
  { id: 'duck', slot: 'toy', name: 'RUBBER DUCK', price: 30 },
  { id: 'frisbee', slot: 'toy', name: 'FRISBEE', price: 40 },
  { id: 'box', slot: 'bed', name: 'CARDBOARD BOX', price: 30 },
  { id: 'cushion', slot: 'bed', name: 'CUSHION', price: 60 },
  { id: 'tent', slot: 'bed', name: 'TINY TENT', price: 90 },
  { id: 'gold', slot: 'bed', name: 'PILE OF GOLD', price: 200 },
];

// One item a week, themed to the month. Two per month, alternating by week. 150 coins.
export const WEEKLY_PRICE = 150;
export const MONTHLY = [
  [{ id: 'party', slot: 'hat', name: 'NEW YEAR PARTY HAT' }, { id: 'confetti', slot: 'cape', name: 'CONFETTI CAPE' }],
  [{ id: 'wings', slot: 'cape', name: 'CUPID WINGS' }, { id: 'hearts', slot: 'hat', name: 'HEART HEADBAND' }],
  [{ id: 'leprechaun', slot: 'hat', name: 'LEPRECHAUN HAT' }, { id: 'clover', slot: 'cape', name: 'CLOVER CAPE' }],
  [{ id: 'bunny', slot: 'hat', name: 'BUNNY EARS' }, { id: 'pastel', slot: 'outfit', name: 'SPRING JACKET' }],
  [{ id: 'flowers', slot: 'hat', name: 'FLOWER CROWN' }, { id: 'overalls', slot: 'outfit', name: 'GARDEN OVERALLS' }],
  [{ id: 'bucket', slot: 'hat', name: 'BUCKET HAT' }, { id: 'tank', slot: 'outfit', name: 'TANK TOP' }],
  [{ id: 'tophat', slot: 'hat', name: 'STARS TOP HAT' }, { id: 'firework', slot: 'cape', name: 'FIREWORK CAPE' }],
  [{ id: 'visor', slot: 'hat', name: 'LIFEGUARD VISOR' }, { id: 'lifeguard', slot: 'outfit', name: 'LIFEGUARD SUIT' }],
  [{ id: 'letterman', slot: 'outfit', name: 'LETTERMAN JACKET' }, { id: 'fallbeanie', slot: 'hat', name: 'FALL BEANIE' }],
  [{ id: 'witch', slot: 'hat', name: 'WITCH HAT' }, { id: 'vampire', slot: 'cape', name: 'VAMPIRE CAPE' }],
  [{ id: 'pilgrim', slot: 'hat', name: 'PILGRIM HAT' }, { id: 'harvest', slot: 'cape', name: 'HARVEST CAPE' }],
  [{ id: 'santa', slot: 'hat', name: 'SANTA HAT' }, { id: 'antlers', slot: 'hat', name: 'REINDEER ANTLERS' }],
].map(m => m.map(i => ({ ...i, price: WEEKLY_PRICE, weekly: true })));
const MONTH_NAMES = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];

// The week belongs to the month its Sunday falls in. Shows up Sunday, leaves Saturday night.
export function weeklyItem(today) {
  const ws = weekStart(today);
  const [, m, d] = ws.split('-').map(Number);
  return { ...MONTHLY[m - 1][Math.floor((d - 1) / 7) % 2], month: MONTH_NAMES[m - 1], weekOf: ws };
}
export const ALL_ITEMS = [...ITEMS, ...MONTHLY.flat()];
export const itemById = id => ALL_ITEMS.find(i => i.id === id);

/* ---------- drawing the hero ---------- */
// eq: { hat, hair, outfit, cape, palette }. Empty slots fall back to level gear.
export function heroRows(level, eq = {}) {
  const g = HERO.map(r => r.split(''));
  if (eq.hair && HAIR[eq.hair]) {
    // the base hair turns to skin, then the new hair goes on
    paint(g, ['............', '............', '....ssss....', '...ssssss...']);
    paint(g, HAIR[eq.hair]);
  }
  if (eq.cape && CAPES[eq.cape]) dressCape(g, CAPES[eq.cape]);
  else if (level >= 4) dressCape(g, CAPES.hero);
  if (eq.outfit && OUTFITS[eq.outfit]) dressOutfit(g, OUTFITS[eq.outfit]);
  else if (level >= 5) dressOutfit(g, OUTFITS.armor);
  if (level >= 3) { for (const x of [2, 3, 4, 7, 8, 9]) g[13][x] = 'r'; }
  const hat = eq.hat && HATS[eq.hat] ? eq.hat : level >= 10 ? 'crown' : level >= 7 ? 'helmet' : level >= 2 ? 'headband' : null;
  if (hat) paint(g, HATS[hat]);
  return rowsOf(g);
}

/* ---------- pets ---------- */
const PETS = {
  frog: ['........', '.##..##.', '.#E..#E.', '.gggggg.', 'gggggggg', 'ggEEEEgg', '.gllllg.', 'gg....gg'],
  cat: ['........', '.d....d.', '.dd..dd.', '.dddddd.', '.dEddEd.', '..dppd..', '.dddddd.', '.dd..ddd'],
  dog: ['........', 'z.wwww.z', 'zwwwwwwz', 'zwEwwEwz', '.wwEEww.', '..wwww..', '.wwwwww.', '.ww..ww.'],
  owl: ['w......w', 'ww....ww', 'wwwwwwww', 'w#Eww#Ew', 'wwwoowww', '.wyyyyw.', '.wyyyyw.', '..o..o..'],
  cow: ['m......m', '.######.', '.#E##E#.', '##pppp#E', '.pEppEp.', '#E####E#', '#E###EE#', '.k....k.'],
  spider: ['m......m', '.m....m.', 'm.hhhh.m', '.hrhhrh.', 'mhhhhhhm', '.hphhph.', 'm.m..m.m', 'm......m'],
  egg: ['........', '...ll...', '..llgl..', '.lgllll.', '.lllgll.', '.lgllll.', '..llll..', '........'],
  dragon: ['..#..#..', '.gggggg.', '.gEggEg.', 'tggyyggt', 'ttgyygtt', '.ggyygg.', '.gg..gg.', '.g....g.'],
};
const CRACKS = { crack1: [[3, 3], [4, 4]], crack2: [[3, 3], [4, 4], [5, 3], [2, 4], [4, 5], [5, 5]] };
const PETWEAR = {
  bandana: ['........', '........', '........', '........', '........', '..rrrr..', '...rr...'],
  bowtie: ['........', '........', '........', '........', '........', '..rhhr..'],
  tinyhat: ['...EE...', '..rrrr..'],
  sweater: ['........', '........', '........', '........', '........', '.r#gr#r.', '.#rgr#r.'],
  scarf: ['........', '........', '........', '..rrrr..', '.....r..'],
};
const TOYS = {
  ball: ['.ll.', 'l#ll', 'll#l', '.ll.'],
  duck: ['.yy.', 'yEyo', 'yyyy', '.yy.'],
  frisbee: ['....', '.rr.', 'rppr', '.rr.'],
};
const BEDS = {
  box: { rows: ['w..........w', 'wzzzzzzzzzzw', 'wwwwwwwwwwww'], y: 11 },
  cushion: { rows: ['.pppppppppp.', 'pppppppppppp', '.hhhhhhhhhh.'], y: 11 },
  tent: { rows: ['.....oo.....', '....oooo....', '...ooooooo..', '..oooooooooo', '.ooooooooooo', 'oooooooooooo', 'oooowwwwoooo', 'oooowwwwoooo', 'oooowwwwoooo', 'oooowwwwoooo'], y: 4, behind: true },
  gold: { rows: ['..yGyyGy....', '.yGyyyyGyy..', 'yyGyyGyyyGyy'], y: 11 },
};

// The pet's corner: bed, pet, its clothes and a toy, 14 x 14.
// pet: id or null. egg: { stage } for the dragon.
export function petRows(pet, eq = {}, egg = null) {
  const g = grid(14, 14);
  if (!pet) return rowsOf(g);
  const bed = BEDS[eq.bed];
  if (bed?.behind) paint(g, bed.rows, 0, bed.y);
  const hatched = pet !== 'dragon' || egg?.stage === 'hatched';
  const art = pet === 'dragon' && !hatched ? 'egg' : pet;
  const py = bed && !bed.behind ? 4 : 6;
  if (PETS[art]) paint(g, PETS[art], 2, py);
  if (art === 'egg' && CRACKS[egg?.stage]) for (const [x, y] of CRACKS[egg.stage]) g[py + y][2 + x] = 'E';
  if (hatched && eq.petwear && PETWEAR[eq.petwear] && (eq.petwear !== 'scarf' || pet === 'dragon')) paint(g, PETWEAR[eq.petwear], 2, py);
  if (bed && !bed.behind) paint(g, bed.rows, 0, bed.y);
  if (eq.toy && TOYS[eq.toy]) paint(g, TOYS[eq.toy], 10, 10);
  return rowsOf(g);
}

/* ---------- campfire ---------- */
const FIRE = {
  lit: ['......', '..o...', '..oo.o', '.ooyo.', '.oyyo.', '.oyyo.', '..yy..', 'wzwzwz', 'zwzwzw'],
  lit2: ['......', '...o..', 'o.oo..', '.oyoo.', '.oyyo.', '.oyyo.', '..yy..', 'wzwzwz', 'zwzwzw'],
  out: ['......', '......', '......', '......', '......', '..d...', '.d.d..', 'wzwzwz', 'zwzwzw'],
};
export function fireRows(state) {
  const g = grid(6, 14);
  paint(g, FIRE[state] || FIRE.out, 0, 5);
  return rowsOf(g);
}

/* ---------- shop previews ---------- */
// What a card shows: the hero wearing the item, or the pet corner with it.
export function previewRows(item, level, eq, pet, egg) {
  if (['hat', 'hair', 'outfit', 'cape', 'palette'].includes(item.slot)) return heroRows(level, { ...eq, [item.slot]: item.id });
  if (item.slot === 'pet') return petRows(item.id, {}, egg);
  return petRows(item.id === 'scarf' ? 'dragon' : pet || 'cat', { [item.slot]: item.id }, item.id === 'scarf' ? { stage: 'hatched' } : egg);
}
