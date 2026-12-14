// create/genres/board.ts
// ------------------------------------------------------------
// 🎲 BOARD / DICE GAME, AS DATA: a winding path of rounded tiles (a snake of rows, start at the bottom, 🏁 at the top), you and
// 1-3 computer pawns taking turns. Tap the big 🎲 ROLL; the pawn hops tile by tile (a timer), then the tile does its thing:
// ⭐ bonus points, 🐍 slide back / 🪜 shortcut forward (pairs), ⏸ miss a turn, 🎁 a random event. Won by reaching 🏁 first
// (or by most points after 10 rounds); lost when a computer does. All state is on game.vars; the board is DRAWN by one code
// block (drawUnder) from the tile list, so it needs no node per tile. For testing, game.vars.rig > 0 makes YOUR dice show
// that number (computers roll 1s) and rig < 0 does the reverse. A portrait room, 430 x 600. GAME TUNING throughout.
// ------------------------------------------------------------
import type { GenreDef } from '../genreKit';
import { own, opt, set, rules, roomAt } from '../genreKit';
import type { Op } from '../../ops/types';

/** The room, a phone held upright. */
const W = 430;
const H = 600;
/** Rounds in the "most points" game. */
const ROUNDS = 10;

/** Themes: id, how it's offered, icon, background, two tile colours, the pawns (you first), the bonus tile's emoji. */
const THEMES: [string, string, string, string, string, string, string[], string][] = [
  ['garden', 'a garden', '🌻', '#2f6b3a', '#e8f5c8', '#cfe8a0', ['🐝', '🐞', '🦋', '🐛'], '🌻'],
  ['space', 'outer space', '🚀', '#14173a', '#c9d3ff', '#a8b6f0', ['🚀', '👽', '🛸', '🤖'], '⭐'],
  ['candy', 'candy land', '🍭', '#6a2d5a', '#ffe0f0', '#ffc4e1', ['🧁', '🍩', '🍪', '🍫'], '🍬'],
];

/** The shared start of every code block: the board's size, where tile i's middle is (a snake of rows from the bottom). */
const PLACE = `
const v = game.vars;
const N = Number(v.N), COLS = 6, ROWS = Math.ceil(N / COLS);
const CH = Math.min(58, 350 / ROWS), CW = 60, TS = Math.min(50, CH - 6);
const tileAt = (i) => { const r = Math.floor(i / COLS), k = i % COLS, c = r % 2 === 0 ? k : COLS - 1 - k; return { x: 35 + (c + 0.5) * CW, y: 440 - (r + 0.5) * CH }; };`;

/** 🎲 The start: lay out the tiles (specials on random tiles, snakes and ladders as pairs), put the pawns on 0, and define the turn machine. */
const BOARD_START = `// 🎲 THE BOARD: tiles (n normal, s bonus, k snake, l ladder, p pause, g gift, f finish), pairs of jumps, pawns on the start.
// Turn machine (v.mode): wait (your roll) / cpu (a computer is about to roll) / hop (a pawn hops one tile a beat) / land (a tile's effect shows) / over.
const v = game.vars;
const N = Number('{len}'), P = Number('{cpus}') + 1, ROUNDS = ${ROUNDS};
v.N = N; v.P = P;
v.pos = []; v.pts = []; v.skip = [];
for (let i = 0; i < P; i++) { v.pos.push(0); v.pts.push(0); v.skip.push(0); }
v.tiles = []; v.jump = [];
for (let i = 0; i < N; i++) { v.tiles.push('n'); v.jump.push(-1); }
v.tiles[N - 1] = 'f';
if (Number(v.special) === 1) {
  const spots = game.shuffle(Array.from({ length: N - 4 }, (_, i) => i + 2));
  const take = () => spots.pop();
  const pairs = Math.max(1, Math.round(N / 10));
  for (let k = 0; k < pairs; k++) {
    const h = take(), b = take();
    if (h === undefined || b === undefined) break;
    // a snake's head is up the board and its tail back down; a ladder's foot is low and its top higher
    v.tiles[h] = 'k'; v.jump[h] = Math.max(1, h - irandom(3, 7));
    v.tiles[b] = 'l'; v.jump[b] = Math.min(N - 2, b + irandom(4, 8));
  }
  const extra = (kind, n) => { for (let k = 0; k < n; k++) { const s = take(); if (s !== undefined) v.tiles[s] = kind; } };
  extra('s', Math.max(2, Math.round(N / 6))); extra('p', Math.max(1, Math.round(N / 10))); extra('g', Math.max(1, Math.round(N / 8)));
}
v.turn = 0; v.round = 0; v.t = 0; v.again = 0; v.left = 0; v.rollN = 0; v.mode = 'wait';
v.diceText = '🎲'; v.msg = 'Your turn! Tap ROLL.'; v.btn = '🎲 ROLL';
const NAMES = ['You'];
for (let i = 1; i < P; i++) NAMES.push('Bot ' + i);
v.names = NAMES;
const tileKind = (i) => v.tiles[i];
const finishNow = (who) => {
  v.mode = 'over';
  if (who === 0) { v.won = 1; v.msg = '🏁 You reached the finish first!'; v.btn = '🏆'; }
  else { v.lost = 1; v.msg = '🏁 ' + NAMES[who] + ' got there first'; v.btn = '😢'; }
};
const startTurn = () => {
  v.t = 0;
  if (v.turn === 0) { v.mode = 'wait'; v.btn = '🎲 ROLL'; if (!v.note) v.msg = 'Your turn! Tap ROLL.'; }
  else { v.mode = 'cpu'; v.btn = '…'; if (!v.note) v.msg = v.pawns[v.turn] + ' ' + NAMES[v.turn] + ' is rolling…'; }
  v.note = '';
};
// 🎲 roll (you by a tap, a computer by itself)
game.boardRoll = function () {
  if (game.isOver || (v.mode !== 'wait' && v.mode !== 'cpu')) return;
  const who = v.turn, rg = Number(v.rig);
  const die = () => (rg > 0 ? (who === 0 ? Math.min(6, rg) : 1) : rg < 0 ? (who === 0 ? 1 : 6) : irandom(1, 6));
  const a = die(), b = v.dice === 'two' ? die() : 0;
  v.rollN = a + b;
  v.diceText = '🎲 ' + a + (b ? ' + ' + b + ' = ' + (a + b) : '');
  v.left = v.rollN; v.mode = 'hop'; v.t = 0; v.btn = '…';
  v.msg = v.pawns[who] + ' ' + NAMES[who] + ' rolled ' + v.rollN + '!';
};
game.boardTap = function () { if (v.mode === 'wait') game.boardRoll(); };
// 🐾 one hop
game.boardHop = function () {
  const who = v.turn;
  v.pos[who] += 1;
  if (v.win === 'points') { v.pts[who] += 1; if (v.pos[who] >= N) { v.pos[who] = 0; v.pts[who] += 10; v.msg = '🏁 ' + NAMES[who] + ' passed the start: +10!'; } }
  else if (v.pos[who] >= N - 1) { v.pos[who] = N - 1; v.left = 0; }
  v.left -= 1;
  if (v.left <= 0) game.boardLand();
};
// 🧩 what the tile you stopped on does
game.boardLand = function () {
  const who = v.turn, at = v.pos[who], k = tileKind(at), nm = NAMES[who];
  v.mode = 'land'; v.t = 0;
  if (k === 's') { v.pts[who] += 5; v.msg = '⭐ ' + nm + ': bonus +5 points!'; }
  else if (k === 'k') { v.pos[who] = v.jump[at]; v.msg = '🐍 ' + nm + ' slid back to ' + (v.pos[who] + 1); }
  else if (k === 'l') { v.pos[who] = v.jump[at]; v.msg = '🪜 ' + nm + ' climbed up to ' + (v.pos[who] + 1) + '!'; }
  else if (k === 'p') { v.skip[who] = 1; v.msg = '⏸ ' + nm + ' will miss the next turn'; }
  else if (k === 'g') {
    const r = irandom(1, 3);
    if (r === 1) { v.pts[who] += 10; v.msg = '🎁 ' + nm + ' found +10 points!'; }
    else if (r === 2) { v.pos[who] = v.win === 'points' ? (v.pos[who] + 3) % N : Math.min(N - 1, v.pos[who] + 3); v.msg = '🎁 ' + nm + ' jumps ahead 3!'; }
    else { v.again = 1; v.msg = '🎁 ' + nm + ' rolls again!'; }
  }
  else if (k === 'f') { v.msg = '🏁 ' + nm + ' reached the finish!'; }
  if (v.win !== 'points' && v.pos[who] >= N - 1) finishNow(who);
};
// ➡️ the next player (a player who has to miss a turn is passed over); in the points game the last round ends it
game.boardNext = function () {
  if (game.isOver || v.mode === 'over') return;
  if (v.again) { v.again = 0; startTurn(); return; }
  let missed = '', guard = 0;
  do {
    v.turn += 1;
    if (v.turn >= v.P) {
      v.turn = 0; v.round += 1;
      if (v.win === 'points' && v.round >= ROUNDS) {
        let best = -1;
        for (let i = 1; i < v.P; i++) best = Math.max(best, v.pts[i]);
        v.mode = 'over';
        if (v.pts[0] >= best) { v.won = 1; v.msg = '🏆 You win with ' + v.pts[0] + ' points!'; v.btn = '🏆'; }
        else { v.lost = 1; v.msg = '😢 A bot won with ' + best + ' points'; v.btn = '😢'; }
        return;
      }
    }
    if (v.skip[v.turn]) { v.skip[v.turn] = 0; missed += NAMES[v.turn] + ' misses a turn ⏸. '; } else break;
  } while (++guard < 12);
  v.note = missed; if (missed) v.msg = missed;
  startTurn();
};
v.note = '';
startTurn();
v.note = '';`;

/** ⏱ Each step: the turn machine's clock (a computer thinks, a pawn hops, an effect is shown) and the HUD's tidy. */
const BOARD_STEP = `// ⏱ THE CLOCK: a computer waits a moment before it rolls, a pawn hops a tile every beat, an effect is shown for a moment.
const v = game.vars;
if (game.isOver || v.mode === 'over') return;
v.t += game.dt;
if (v.mode === 'cpu') { if (v.t >= 0.8) game.boardRoll(); }
else if (v.mode === 'hop') { if (v.t >= 0.16) { v.t = 0; game.boardHop(); } }
else if (v.mode === 'land') { if (v.t >= 0.7) { v.t = 0; game.boardNext(); } }`;

/** 🖌 The board, drawn under everything each frame: the tiles, the snake and ladder lines, the pawns, the top bar and the message. */
const BOARD_DRAW = `// 🖌 THE BOARD: every tile a rounded square (alternating colours), snake and ladder lines, the pawns hopping, then the words.
${PLACE}
const EMO = { s: v.bonus, k: '🐍', l: '🪜', p: '⏸', g: '🎁', f: '🏁' };
for (let i = 0; i < N; i++) {
  const a = tileAt(i), k = v.tiles[i];
  const fill = k === 'f' ? '#ffe38a' : i === 0 ? '#9be3a8' : (i % 2 === 0 ? v.tileA : v.tileB);
  draw.panel(a.x - TS / 2, a.y - TS / 2, TS, TS, { fill: fill, round: 10, borderW: 2, border: '#00000055' });
  draw.text(String(i + 1), a.x - TS / 2 + 4, a.y - TS / 2 + 3, { size: 10, colour: '#00000099', font: 'rounded' });
}
for (let i = 0; i < N; i++) {
  if (v.jump[i] < 0) continue;
  const a = tileAt(i), b = tileAt(v.jump[i]);
  draw.line(a.x, a.y, b.x, b.y, v.tiles[i] === 'k' ? '#d94a4a' : '#c8913a', v.tiles[i] === 'k' ? 4 : 5);
  draw.circle(b.x, b.y, 4, v.tiles[i] === 'k' ? '#d94a4a' : '#c8913a', true);
}
for (let i = 0; i < N; i++) {
  const a = tileAt(i), k = v.tiles[i];
  if (EMO[k]) draw.text(EMO[k], a.x, a.y + 2, { size: Math.round(TS * 0.5), align: 'center', valign: 'middle' });
  else if (i === 0) draw.text('GO', a.x, a.y + 2, { size: 14, colour: '#1d5a2c', font: 'rounded', align: 'center', valign: 'middle' });
}
// pawns: each on its own corner of its tile; the one that is hopping bounces
const OFF = [[-0.22, -0.2], [0.22, -0.2], [-0.22, 0.24], [0.22, 0.24]];
for (let i = 0; i < v.P; i++) {
  const a = tileAt(v.pos[i]);
  const bounce = (v.mode === 'hop' && v.turn === i) ? -Math.abs(Math.sin(v.t / 0.16 * Math.PI)) * 9 : 0;
  draw.text(v.pawns[i], a.x + OFF[i][0] * TS, a.y + OFF[i][1] * TS + bounce, { size: Math.round(TS * 0.46), align: 'center', valign: 'middle' });
}
// the top: what the game is, and who has what
draw.text(v.win === 'points' ? '⭐ Most points after ' + ${ROUNDS} + ' rounds   (round ' + Math.min(${ROUNDS}, v.round + 1) + ')' : '🏁 First to the finish wins', ${W} / 2, 22, { size: 17, colour: '#ffffff', font: 'rounded', align: 'center', valign: 'middle' });
const CWID = Math.min(100, 400 / v.P);
for (let i = 0; i < v.P; i++) {
  const cx = ${W} / 2 + (i - (v.P - 1) / 2) * CWID, on = v.turn === i && v.mode !== 'over';
  draw.panel(cx - CWID / 2 + 3, 40, CWID - 6, 38, { fill: on ? '#ffe38a' : '#ffffff', round: 12, borderW: on ? 3 : 0, border: '#ffffff' });
  draw.text(v.pawns[i] + ' ' + (v.win === 'points' ? v.pts[i] : (v.pos[i] + 1) + '/' + N), cx, 60, { size: 17, colour: '#222222', font: 'rounded', align: 'center', valign: 'middle' });
}
// the message and the dice
draw.text(v.msg, ${W} / 2, 464, { size: 17, colour: '#ffffff', font: 'rounded', align: 'center', valign: 'middle', wrap: 400 });
draw.text(v.diceText, 105, 535, { size: 24, colour: '#ffffff', font: 'rounded', align: 'center', valign: 'middle', wrap: 170 });`;

/** 🎲 The Roll button: a tap rolls (only when it is your turn). */
const rollButton = (): Op[] => [
  { op: 'node.ensure', name: 'Roll', look: { shape: 'rect', color: '#00000000', w: 200, h: 76 } },
  { op: 'block.add', node: { name: 'Roll' }, event: { type: 'tapSelf' }, block: 'code', args: { code: 'game.boardTap();' } },
  { op: 'block.add', node: { name: 'Roll' }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'at', x: 'self.x', y: 'self.y', w: 'self.w', h: 'self.h', fill: '#e0453a', alpha: 100, round: 24, border: 3, borderColor: '#ffffff' } },
  { op: 'block.add', node: { name: 'Roll' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.btn}', where: 'at', x: 'self.cx', y: 'self.cy', size: 30, color: '#ffffff', font: 'rounded', align: 'center', valign: 'middle' } },
  { op: 'copy.ensure', node: { name: 'Roll' }, count: 1, at: [roomAt(W, H, 305, 535)] },
];

/** 🎲 A board game: roll, hop, land, race to the finish (or most points). */
export const boardGenre: GenreDef = {
  id: 'board',
  icon: '🎲',
  name: 'Board / dice game',
  what: 'Roll the dice, move round the board, land on spaces and race to the finish.',
  words: 'board game dice roll monopoly ludo snakes ladders party path spaces turns pawns',
  gameName: 'My Board Game',
  goal: 'Won by reaching the 🏁 first (or by having the most points after 10 rounds); lost when a computer does.',
  questions: [
    { id: 'theme', ask: 'What is the board like?', kind: 'choice', default: 'garden', options: THEMES.map(([value, label, icon]) => opt(value, label, icon)) },
    { id: 'cpus', ask: 'How many computer players?', kind: 'number', default: 2, min: 1, max: 3 },
    { id: 'len', ask: 'How long is the board?', kind: 'choice', default: '30', options: [opt('20', 'short (20 tiles)', '🐾'), opt('30', 'medium (30 tiles)', '🚶'), opt('40', 'long (40 tiles)', '🏃')] },
    { id: 'dice', ask: 'How many dice?', kind: 'choice', default: 'one', options: [opt('one', 'one die', '🎲'), opt('two', 'two dice', '🎲🎲')] },
    { id: 'special', ask: 'Special tiles (⭐ 🐍 🪜 ⏸ 🎁)?', kind: 'bool', default: true },
    { id: 'win', ask: 'How do you win?', kind: 'choice', default: 'first', options: [opt('first', 'first to the finish', '🏁'), opt('points', 'most points after 10 rounds', '⭐')] },
  ],
  assemble: [
    own(`A phone-shaped room (${W} × ${H}) with the board's state (pawns, tiles, turn, dice) kept as the game’s own`, [
      set('width', W), set('height', H), set('showScore', false),
      { op: 'var.set', name: 'N', value: 30 },
      { op: 'var.set', name: 'P', value: 3 },
      { op: 'var.set', name: 'dice', value: '{dice}' },
      { op: 'var.set', name: 'win', value: '{win}' },
      { op: 'var.set', name: 'special', value: 1 },
      { op: 'var.set', name: 'rig', value: 0 },
      { op: 'var.set', name: 'won', value: 0 },
      { op: 'var.set', name: 'lost', value: 0 },
      { op: 'var.set', name: 'mode', value: 'wait' },
      { op: 'var.set', name: 'turn', value: 0 },
      { op: 'var.set', name: 'round', value: 0 },
      { op: 'var.set', name: 'diceText', value: '🎲' },
      { op: 'var.set', name: 'msg', value: '' },
      { op: 'var.set', name: 'btn', value: '🎲 ROLL' },
    ]),
    own('No special tiles: a plain race', [{ op: 'var.set', name: 'special', value: 0 }], { step: 'special', is: false }),
    ...THEMES.map(([value, label, , bg, a, b, pawns, bonus]) => own(`The look: ${label}`, [
      set('background', bg),
      { op: 'var.set', name: 'tileA', value: a },
      { op: 'var.set', name: 'tileB', value: b },
      { op: 'var.set', name: 'pawns', value: pawns },
      { op: 'var.set', name: 'bonus', value: bonus },
    ], { step: 'theme', is: value })),
    own('The 🎲 board: its tiles, snakes and ladders, the pawns, and whose turn it is', [
      { op: 'node.ensure', name: 'Board', look: { emoji: ' ', w: 4, h: 4 } },
      { op: 'block.add', node: { name: 'Board' }, event: { type: 'create' }, block: 'code', args: { code: BOARD_START } },
      { op: 'block.add', node: { name: 'Board' }, event: { type: 'step' }, block: 'code', args: { code: BOARD_STEP } },
      { op: 'block.add', node: { name: 'Board' }, event: { type: 'drawUnder' }, block: 'code', args: { code: BOARD_DRAW } },
      { op: 'copy.ensure', node: { name: 'Board' }, count: 1, at: [roomAt(W, H, 10, 10)] },
    ]),
    own('A big 🎲 ROLL button: tap it on your turn', rollButton()),
    own('Won by reaching the finish first (or most points); lost when a computer does', [
      rules({
        showGoal: false,
        win: [{ kind: 'var', name: 'won', value: 1 }],
        lose: [{ kind: 'var', name: 'lost', value: 1 }],
        winText: '🎲 You won the game!',
        loseText: '🎲 A computer won this time',
      }),
    ]),
  ],
};
