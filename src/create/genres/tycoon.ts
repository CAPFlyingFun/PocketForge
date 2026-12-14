// create/genres/tycoon.ts
// ------------------------------------------------------------
// 🏭 TYCOON / FARM, AS DATA: plots that grow a crop in stages (🌱 → 🌿 → ripe), tapped to plant (costs seed money) and to
// harvest (into the barn); a Market that sells the barn for coins; an order board ("deliver 3 🌽 for 54 🪙") that pays a
// bonus; upgrades (Buy plot, Faster growing). Won at the goal in coins; LOST when the days run out first (a day is 20
// seconds), so it can be won or lost fairly. The game's numbers are `game.vars`; one Farm node runs the clock and holds the
// game's functions (code blocks cannot share functions, so the buttons call game.ty*). A phone-shaped room, 430 x 600.
// GAME TUNING throughout.
// ------------------------------------------------------------
import type { GenreDef } from '../genreKit';
import { own, opt, set, rules, roomAt } from '../genreKit';
import type { Op } from '../../ops/types';
import { filledNumber } from '../../workflows/engine';

const W = 430;
const H = 600;
/** Seconds in a day. */
const DAY = 20;
/** What a new plot costs, and the price of each speed-up (times the level it buys). GAME TUNING. */
const PLOT_COST = 50;
const FAST_COST = 60;
const FAST_MAX = 3;
const MAX_PLOTS = 6;

/** The crops: id, label, emoji, seed price, sells for, how long it grows (times the grow seconds). */
const CROPS: [string, string, string, number, number, number][] = [
  ['corn', 'corn', '🌽', 4, 12, 1],
  ['carrots', 'carrots', '🥕', 2, 7, 0.6],
  ['strawberries', 'strawberries', '🍓', 8, 24, 1.4],
  ['pumpkins', 'pumpkins', '🎃', 12, 40, 2],
];

/** The plots' places (middles): three across, two down. */
const PLOT_AT: [number, number][] = [[75, 240], [215, 240], [355, 240], [75, 370], [215, 370], [355, 370]];
const PLOT = 120;

/** 🏭 Starts the farm: plots, orders, and the game's own functions the nodes call. */
const FARM_START = [
  '// 🏭 The farm: plots (pt1..6: -2 locked, -1 empty, else seconds grown), the barn, the market, orders, upgrades.',
  "const v = game.vars; const START = Number('{plots}'), DAYS = Number('{days}'), BASE = Number('{grow}');",
  'v.dleft = DAYS; v.t = 0; v.fast = 0; v.barn = 0; v.day = 1;',
  `for (let i = 1; i <= ${MAX_PLOTS}; i++) v['pt' + i] = i <= START ? -1 : -2;`,
  'game.tyGrow = function () { return BASE * v.mult * Math.pow(0.8, v.fast); };',
  'game.tyOrder = function () {',
  '  v.on = 2 + Math.floor(Math.random() * 4);',
  '  v.orew = Math.round(v.on * v.sell * 1.5);',
  '};',
  'game.tyShow = function () {',
  '  const g = game.tyGrow();',
  `  for (let i = 1; i <= ${MAX_PLOTS}; i++) {`,
  "    const p = v['pt' + i];",
  "    if (p === -2) { v['pe' + i] = '🔒'; v['pl' + i] = 'locked'; }",
  "    else if (p < 0) { v['pe' + i] = '🟫'; v['pl' + i] = 'plant (' + v.seed + ' 🪙)'; }",
  "    else if (p >= g) { v['pe' + i] = v.crop; v['pl' + i] = 'ripe: tap!'; }",
  "    else { v['pe' + i] = p < g / 3 ? '🌱' : '🌿'; v['pl' + i] = Math.ceil(g - p) + 's'; }",
  '  }',
  "  v.otext = 'ORDER: deliver ' + v.on + ' ' + v.crop + ' for ' + v.orew + ' 🪙' + (v.barn >= v.on ? '  (tap!)' : '');",
  "  v.dsecs = Math.max(0, Math.ceil(" + DAY + " - v.t));",
  '  v.day = Math.min(DAYS, DAYS - v.dleft + 1);',
  "  v.fastText = v.fast >= " + FAST_MAX + " ? '⚡ Fastest!' : '⚡ Faster growing (' + " + FAST_COST + " * (v.fast + 1) + ' 🪙)';",
  '};',
  'game.tyPlot = function (i) {',
  '  if (game.isOver) return;',
  "  const p = v['pt' + i];",
  "  if (p === -2) { game.message('🔒 Locked: press Buy plot', 1.2); return; }",
  '  if (p === -1) {',
  "    if (v.coins >= v.seed) { v.coins -= v.seed; v['pt' + i] = 0; } else game.message('Not enough 🪙 for seeds', 1.2);",
  '  } else if (p >= game.tyGrow()) {',
  "    v['pt' + i] = -1; v.barn += 1; game.message('🧺 +1 ' + v.crop, 0.6);",
  '  }',
  '  game.tyShow();',
  '};',
  'game.tyMarket = function () {',
  '  if (game.isOver) return;',
  "  if (v.barn <= 0) { game.message('The barn is empty', 1); return; }",
  "  const got = v.barn * v.sell; v.coins += got; v.barn = 0; game.message('💰 Sold for ' + got + ' 🪙', 1.2);",
  '  game.tyShow();',
  '};',
  'game.tyDeliver = function () {',
  '  if (game.isOver) return;',
  "  if (v.barn < v.on) { game.message('Need ' + v.on + ' ' + v.crop + ' in the barn', 1.4); return; }",
  "  v.barn -= v.on; v.coins += v.orew; game.message('📦 Order filled! +' + v.orew + ' 🪙', 1.4);",
  '  game.tyOrder(); game.tyShow();',
  '};',
  'game.tyBuyPlot = function () {',
  '  if (game.isOver) return;',
  `  let at = 0; for (let i = ${MAX_PLOTS}; i >= 1; i--) if (v['pt' + i] === -2) at = i;`,
  "  if (!at) { game.message('Every plot is yours', 1); return; }",
  `  if (v.coins < ${PLOT_COST}) { game.message('A plot costs ${PLOT_COST} 🪙', 1.2); return; }`,
  `  v.coins -= ${PLOT_COST}; v['pt' + at] = -1; game.message('🟫 New plot!', 1); game.tyShow();`,
  '};',
  'game.tyFaster = function () {',
  '  if (game.isOver) return;',
  `  if (v.fast >= ${FAST_MAX}) { game.message('Already as fast as it gets', 1.2); return; }`,
  `  const cost = ${FAST_COST} * (v.fast + 1);`,
  "  if (v.coins < cost) { game.message('Faster growing costs ' + cost + ' 🪙', 1.2); return; }",
  "  v.coins -= cost; v.fast += 1; game.message('⚡ Crops grow faster!', 1.2); game.tyShow();",
  '};',
  'game.tyOrder(); game.tyShow();',
].join('\n');
/** ⏱ Each step: crops grow, the day's clock runs, the labels are kept up to date. */
const FARM_STEP = [
  '// ⏱ The farm clock: crops grow; each day is ' + DAY + ' seconds; the days left run down (none left: lost).',
  'if (game.isOver) return;',
  'const v = game.vars; const g = game.tyGrow();',
  `for (let i = 1; i <= ${MAX_PLOTS}; i++) { const p = v['pt' + i]; if (p >= 0 && p < g) v['pt' + i] = Math.min(g, p + game.dt); }`,
  'v.t += game.dt;',
  `if (v.t >= ${DAY}) { v.t -= ${DAY}; v.dleft -= 1; if (v.dleft > 0) game.message('🌅 A new day', 1); }`,
  'game.tyShow();',
].join('\n');

/** A big tappable box with a panel and words on it. */
const box = (name: string, cx: number, cy: number, w: number, h: number, fill: string, call: string, text: string, size: number): Op[] => [
  { op: 'node.ensure', name, look: { shape: 'rect', emoji: '', color: '#00000000', w, h } },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'code', args: { code: call } },
  { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'at', x: 'self.x', y: 'self.y', w: 'self.w', h: 'self.h', fill, alpha: 100, round: 18, border: 3, borderColor: '#ffffff' } },
  { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text, where: 'at', x: 'self.cx', y: 'self.cy', size, color: '#ffffff', font: 'rounded', align: 'center', valign: 'middle', wrap: w - 20 } },
  { op: 'copy.ensure', node: { name }, count: 1, at: [roomAt(W, H, cx, cy)] },
];

/** A plot: soil, its picture and its words. */
const plot = (i: number): Op[] => {
  const name = `Plot${i + 1}`;
  const [cx, cy] = PLOT_AT[i];
  return [
    { op: 'node.ensure', name, look: { shape: 'rect', emoji: '', color: '#00000000', w: PLOT, h: PLOT } },
    { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'code', args: { code: `game.tyPlot(${i + 1});` } },
    { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'at', x: 'self.x', y: 'self.y', w: 'self.w', h: 'self.h', fill: '#6b4a2b', alpha: 100, round: 16, border: 3, borderColor: '#c9a46b' } },
    { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: `{game.vars.pe${i + 1}}`, where: 'at', x: 'self.cx', y: 'self.cy - 10', size: 52, color: '#ffffff', font: 'rounded', align: 'center', valign: 'middle' } },
    { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: `{game.vars.pl${i + 1}}`, where: 'at', x: 'self.cx', y: 'self.cy + 42', size: 15, color: '#ffe38a', font: 'rounded', align: 'center', valign: 'middle', wrap: 108 } },
    { op: 'copy.ensure', node: { name }, count: 1, at: [roomAt(W, H, cx, cy)] },
  ];
};

/** 🏭 A tycoon / farm: grow, harvest, sell, fill orders, upgrade; reach the goal before the days run out. */
export const tycoonGenre: GenreDef = {
  id: 'tycoon',
  icon: '🏭',
  name: 'Tycoon / farm',
  what: 'Plant crops on your plots, harvest them into the barn, sell at the market and fill orders for a bonus. Buy plots and faster growing.',
  words: 'tycoon farm factory business shop crops grow harvest production orders manage sim plots market barn',
  gameName: 'My Farm Tycoon',
  goal: 'Won by earning enough 🪙; lost when the days run out before you do (a day is 20 seconds).',
  questions: [
    { id: 'crop', ask: 'What do you grow?', kind: 'choice', default: 'corn', options: CROPS.map(([value, label, icon]) => opt(value, label, icon)) },
    { id: 'grow', ask: 'How many seconds does a crop take to grow? (corn; others are quicker or slower)', kind: 'number', default: 8, min: 2, max: 60 },
    { id: 'coins', ask: 'How many 🪙 do you start with?', kind: 'number', default: 20, min: 5, max: 500 },
    { id: 'goal', ask: 'How many 🪙 to win?', kind: 'number', default: 300, min: 30, max: 5000 },
    { id: 'days', ask: 'How many days do you have? (a day is 20 seconds)', kind: 'number', default: 10, min: 1, max: 60 },
    { id: 'plots', ask: 'How many plots do you start with?', kind: 'number', default: 3, min: 3, max: 6 },
  ],
  assemble: [
    own(`A phone-shaped room (${W} × ${H}) with 🪙 coins, 🧺 the barn, the days and the farm’s numbers kept as the game’s own`, [
      set('width', W), set('height', H), set('background', '#2f5d34'), set('showScore', false),
      { op: 'var.set', name: 'coins', value: filledNumber('{coins}') },
      { op: 'var.set', name: 'barn', value: 0 },
      { op: 'var.set', name: 'dleft', value: filledNumber('{days}') },
      { op: 'var.set', name: 'day', value: 1 },
      { op: 'var.set', name: 'dsecs', value: DAY },
      { op: 'var.set', name: 'fast', value: 0 },
      { op: 'var.set', name: 'on', value: 3 },
      { op: 'var.set', name: 'orew', value: 0 },
      { op: 'var.set', name: 'otext', value: '' },
      { op: 'var.set', name: 'fastText', value: '' },
      ...Array.from({ length: MAX_PLOTS }, (_, i): Op[] => [
        { op: 'var.set', name: `pt${i + 1}`, value: -1 },
        { op: 'var.set', name: `pe${i + 1}`, value: '🟫' },
        { op: 'var.set', name: `pl${i + 1}`, value: '' },
      ]).flat(),
    ]),
    ...CROPS.map(([value, label, icon, seed, sell, mult]) => own(`${label[0].toUpperCase()}${label.slice(1)}: ${icon} seeds ${seed} 🪙, sells for ${sell} 🪙`, [
      { op: 'var.set', name: 'crop', value: icon },
      { op: 'var.set', name: 'seed', value: seed },
      { op: 'var.set', name: 'sell', value: sell },
      { op: 'var.set', name: 'mult', value: mult },
    ], { step: 'crop', is: value })),
    own('The 🏭 farm: it grows the crops, runs the days, and says how you’re doing', [
      { op: 'node.ensure', name: 'Farm', look: { emoji: ' ', w: 4, h: 4 } },
      { op: 'block.add', node: { name: 'Farm' }, event: { type: 'create' }, block: 'code', args: { code: FARM_START } },
      { op: 'block.add', node: { name: 'Farm' }, event: { type: 'step' }, block: 'code', args: { code: FARM_STEP } },
      { op: 'block.add', node: { name: 'Farm' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '🪙 {game.vars.coins} / {goal}', where: 'pin', pin: 'tc', x: 0, y: 10, size: 26, color: '#ffe38a', font: 'rounded' } },
      { op: 'block.add', node: { name: 'Farm' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '🧺 {game.vars.barn}   📅 Day {game.vars.day} / {days}   ⏳ {game.vars.dsecs}s', where: 'pin', pin: 'tc', x: 0, y: 46, size: 18, color: '#ffffff', font: 'rounded' } },
      { op: 'copy.ensure', node: { name: 'Farm' }, count: 1, at: [roomAt(W, H, W / 2, 580)] },
    ]),
    own('The order board: fill it from the barn for a bonus', box('Order', W / 2, 135, 390, 66, '#7a3b2e', 'game.tyDeliver();', '{game.vars.otext}', 18)),
    own('Six plots in a grid (the first ones are yours; the rest are locked)', PLOT_AT.flatMap((_, i) => plot(i))),
    own('Market: sell the whole barn', box('Market', 108, 480, 190, 64, '#2f6fae', 'game.tyMarket();', '💰 Market: sell all', 19)),
    own('Buy plot: one more plot', box('BuyPlot', 322, 480, 190, 64, '#8a5a1f', 'game.tyBuyPlot();', `➕ Buy plot (${PLOT_COST} 🪙)`, 19)),
    own('Faster growing: crops grow 20% quicker each time', box('Faster', 215, 548, 390, 54, '#5b3b8a', 'game.tyFaster();', '{game.vars.fastText}', 19)),
    own('Won at {goal} 🪙; lost when the days run out', [
      rules({
        win: [{ kind: 'var', name: 'coins', value: filledNumber('{goal}') }],
        lose: [{ kind: 'var', name: 'dleft', value: 0, below: true }],
        showGoal: false,
        winText: '🏭 Your farm is a success!',
        loseText: '📅 Out of days!',
      }),
    ]),
  ],
};
