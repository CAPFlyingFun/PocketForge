// create/genres/match3.ts
// ------------------------------------------------------------
// 🍬 MATCH-3 PUZZLE: a board of tiles. Tap one, tap the one next to it, and they swap -- if that lines up three or
// more of a kind, they clear, the ones above fall, new ones drop in from the top, and any new line that makes clears
// too (a combo: each step in a row scores more). Won at a score before the moves run out.
//
// Made of ordinary blocks and three small `code` blocks (the same way the merge puzzle is): a tap, a tick, and the
// first fill. The tick runs every 0.12 s and does ONE thing each time -- let the tiles fall a cell, or clear a match,
// or (nothing left to do) hand the board back to the player -- so a cascade plays out as it would on screen.
// ------------------------------------------------------------
import type { GenreDef } from '../genreKit';
import { opt, own, rules, set } from '../genreKit';
import { filledNumber } from '../../workflows/engine';

/** The board: cells this big, this many across and down; the board begins this far down the room (the score is above). GAME TUNING. */
const CELL = 56;
const COLS = 7;
const ROWS = 7;
const TOP = 64;
/** A tile is a little smaller than its cell, so there's a gap between them. */
const TILE = 48;
/** How often the board takes a step (seconds). */
const TICK = 0.12;

/** What the tiles are, by theme: six kinds each (the game uses the first {kinds}). */
const THEMES: [string, string, string[]][] = [
  ['candy', 'candy', ['🍬', '🍭', '🍫', '🍩', '🍪', '🍓']],
  ['gems', 'gems', ['💎', '🔶', '🟢', '🟣', '🔴', '⭐']],
  ['fruit', 'fruit', ['🍎', '🍊', '🍋', '🍇', '🍐', '🍓']],
];

/** What both code blocks start with: the board read from where the tiles are (K: kind of each cell, -1 empty; G: the tile). */
const READ_BOARD = [
  `const S = ${CELL}, TOP = ${TOP}, C = ${COLS}, R = ${ROWS};`,
  'const gems = game.all(\'Gem\');',
  'const K = [], G = [];',
  'for (let r = 0; r < R; r++) { K.push(new Array(C).fill(-1)); G.push(new Array(C).fill(null)); }',
  'for (const g of gems) {',
  '  const c = Math.floor(g.cx / S), r = Math.floor((g.cy - TOP) / S);',
  '  if (c >= 0 && c < C && r >= 0 && r < R) { K[r][c] = g.vars.kind; G[r][c] = g; }',
  '}',
  '// every cell that is in a line of three or more of a kind (across or down)',
  'const lines = (K) => {',
  '  const hit = new Set();',
  '  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {',
  '    const k = K[r][c];',
  '    if (k < 0) continue;',
  '    if (c + 2 < C && K[r][c + 1] === k && K[r][c + 2] === k) { hit.add(r * C + c); hit.add(r * C + c + 1); hit.add(r * C + c + 2); }',
  '    if (r + 2 < R && K[r + 1][c] === k && K[r + 2][c] === k) { hit.add(r * C + c); hit.add((r + 1) * C + c); hit.add((r + 2) * C + c); }',
  '  }',
  '  return hit;',
  '};',
  '// a swap of two next-door cells that would line something up',
  'const swapMakes = (r1, c1, r2, c2) => {',
  '  const T = K.map((row) => row.slice());',
  '  const t = T[r1][c1]; T[r1][c1] = T[r2][c2]; T[r2][c2] = t;',
  '  return lines(T).size > 0;',
  '};',
  'const aMove = () => {',
  '  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {',
  '    if (c + 1 < C && swapMakes(r, c, r, c + 1)) return true;',
  '    if (r + 1 < R && swapMakes(r, c, r + 1, c)) return true;',
  '  }',
  '  return false;',
  '};',
].join('\n');

/** 👆 A tap on a tile: the first tap picks it up; a tap on the one next to it swaps them (only if that lines something up). */
const TAP = [
  '// 👆 A TILE TAPPED: the first tap picks it; a tap on a tile next to it swaps them -- only if that lines up three or',
  '// more (else "no match there" and nothing moves); a tap anywhere else picks that one instead. Not while the board is busy.',
  'if (global.busy || global.out) return;',
  READ_BOARD,
  'const at = (g) => ({ c: Math.floor(g.cx / S), r: Math.floor((g.cy - TOP) / S) });',
  'const picked = gems.find((g) => g.vars.sel === 1);',
  'const pick = (g) => { g.vars.sel = 1; g.alpha = 0.55; };',
  'const drop = (g) => { g.vars.sel = 0; g.alpha = 1; };',
  'if (!picked) { pick(self); return; }',
  'if (picked === self) { drop(self); return; }',
  'const a = at(picked), b = at(self);',
  'drop(picked);',
  'if (Math.abs(a.c - b.c) + Math.abs(a.r - b.r) !== 1) { pick(self); return; }',
  'if (!swapMakes(a.r, a.c, b.r, b.c)) { global.note = \'No match there\'; global.noteFor = 10; return; }',
  'const px = picked.x, py = picked.y;',
  'picked.x = self.x; picked.y = self.y; self.x = px; self.y = py;',
  'global.movesLeft = Math.max(0, Number(global.movesLeft) - 1);',
  'global.combo = 0;',
  'global.busy = 1;',
].join('\n');

/** 🎞 A step of the board, every tick: the tiles fall a cell, or new ones come in, or a line clears, or the board is the player's again. */
const TICK_CODE = [
  '// 🎞 THE BOARD, one step a tick: (1) tiles with a hole under them fall a cell and new ones come in at the top;',
  '// (2) a full board clears every line of three or more, scoring more for each step of a combo; (3) nothing left: it is',
  '// the player\'s again -- and if there is no move to make, the tiles are shuffled; if the moves are all used, it is over.',
  'if (global.noteFor > 0) { global.noteFor -= 1; if (global.noteFor <= 0) global.note = \'\'; }',
  READ_BOARD,
  'const kinds = Number(global.kinds) || 5;',
  'let falling = false;',
  'for (let c = 0; c < C; c++) {',
  '  for (let r = R - 2; r >= 0; r--) {',
  '    if (G[r][c] && !G[r + 1][c]) { G[r][c].y += S; G[r + 1][c] = G[r][c]; K[r + 1][c] = K[r][c]; G[r][c] = null; K[r][c] = -1; falling = true; }',
  '  }',
  '  if (!G[0][c]) {',
  '    const k = irandom(0, kinds - 1);',
  '    const n = game.spawn(\'Gem\', c * S + (S - ' + TILE + ') / 2, TOP + (S - ' + TILE + ') / 2);',
  '    if (n) { n.vars.kind = k; n.emoji = n.vars.looks[k]; G[0][c] = n; K[0][c] = k; falling = true; }',
  '  }',
  '}',
  'if (falling) return;',
  'const hit = lines(K);',
  'if (hit.size) {',
  '  global.combo = Number(global.combo) + 1;',
  '  const pts = hit.size * 10 * global.combo;',
  '  global.points = Number(global.points) + pts;',
  '  game.score += pts;',
  '  for (const i of hit) { const g = G[Math.floor(i / C)][i % C]; if (g) { g.burst(\'sparks\'); g.destroy(); } }',
  '  if (global.combo > 1) { global.note = \'Combo x\' + global.combo + \'! \u{1F525}\'; global.noteFor = 10; }',
  '  return;',
  '}',
  'if (!global.busy) return;',
  'global.busy = 0; global.combo = 0;',
  'if (Number(global.points) >= Number(global.goal)) return;',
  'if (Number(global.movesLeft) <= 0) { global.out = 1; return; }',
  'if (!aMove()) {',
  '  global.note = \'No moves left: shuffled \u{1F500}\'; global.noteFor = 14;',
  '  for (let tries = 0; tries < 40; tries++) {',
  '    for (const g of gems) { g.vars.kind = irandom(0, kinds - 1); g.emoji = g.vars.looks[g.vars.kind]; }',
  '    const again = []; for (let r = 0; r < R; r++) again.push(new Array(C).fill(-1));',
  '    for (const g of gems) { const c = Math.floor(g.cx / S), r = Math.floor((g.cy - TOP) / S); again[r][c] = g.vars.kind; }',
  '    if (lines(again).size === 0) { K.splice(0, K.length, ...again); if (aMove()) break; }',
  '  }',
  '}',
].join('\n');

/** 🌱 The first fill: every cell a tile, none lining up with the ones to its left or above. */
const FIRST_FILL = [
  '// 🌱 THE FIRST FILL: a tile in every cell, none making a line of three with the two before it (so it starts calm).',
  `const S = ${CELL}, TOP = ${TOP}, C = ${COLS}, R = ${ROWS};`,
  'const kinds = Number(global.kinds) || 5;',
  'const K = [];',
  'for (let r = 0; r < R; r++) {',
  '  K.push([]);',
  '  for (let c = 0; c < C; c++) {',
  '    let k = irandom(0, kinds - 1), tries = 0;',
  '    while (tries++ < 30 && ((c >= 2 && K[r][c - 1] === k && K[r][c - 2] === k) || (r >= 2 && K[r - 1][c] === k && K[r - 2][c] === k))) k = irandom(0, kinds - 1);',
  '    K[r].push(k);',
  `    const n = game.spawn('Gem', c * S + (S - ${TILE}) / 2, TOP + r * S + (S - ${TILE}) / 2);`,
  '    if (n) { n.vars.kind = k; n.emoji = n.vars.looks[k]; }',
  '  }',
  '}',
].join('\n');

/** 🍬 A match-3 puzzle: swap next-door tiles to line up three; they clear and the rest fall; reach the score in your moves. */
export const match3Genre: GenreDef = {
  id: 'match3',
  icon: '🍬',
  name: 'Match-3 puzzle',
  what: 'Swap two tiles to line up three of a kind: they clear, the rest fall, and new ones drop in. Chain combos for big points. 🍬🍭🍫',
  words: 'match match3 match-3 candy crush swap tiles gems bejeweled combo jewel puzzle three line up fall cascade',
  gameName: 'My Match-3',
  goal: 'Won by reaching the score before the moves run out; lost when the moves are all used.',
  questions: [
    { id: 'theme', ask: 'What are the tiles?', kind: 'choice', default: 'candy', options: THEMES.map(([value, label, kinds]) => opt(value, `${label}: ${kinds.slice(0, 4).join(' ')}`, kinds[0])) },
    { id: 'kinds', ask: 'How many kinds of tile? (fewer is easier)', kind: 'number', default: 5, min: 3, max: 6 },
    { id: 'moves', ask: 'How many moves do you get?', kind: 'number', default: 25, min: 5, max: 99 },
    { id: 'goal', ask: 'What score wins? (a line of three is 30)', kind: 'number', default: 400, min: 60, max: 3000 },
  ],
  assemble: [
    own(`A ${COLS} by ${ROWS} board, and what the game counts: points, moves left, combo`, [
      set('width', CELL * COLS), set('height', TOP + CELL * ROWS + 8), set('background', '#2a1f3d'), set('showScore', false),
      { op: 'var.set', name: 'points', value: 0 },
      { op: 'var.set', name: 'movesLeft', value: '{moves}' },
      { op: 'var.set', name: 'goal', value: '{goal}' },
      { op: 'var.set', name: 'kinds', value: '{kinds}' },
      { op: 'var.set', name: 'combo', value: 0 },
      { op: 'var.set', name: 'busy', value: 0 },
      { op: 'var.set', name: 'out', value: 0 },
      { op: 'var.set', name: 'note', value: '' },
      { op: 'var.set', name: 'noteFor', value: 0 },
      { op: 'node.ensure', name: 'Tray', look: { shape: 'rect', color: '#3b2c57', w: CELL * COLS, h: CELL * ROWS } },
      { op: 'copy.ensure', node: { name: 'Tray' }, count: 1, at: [[0, TOP]] },
    ]),
    ...THEMES.map(([value, label, kinds]) => own(`Tiles of ${label}: ${kinds.join(' ')}`, [
      { op: 'node.ensure', name: 'Gem', look: { emoji: kinds[0], w: TILE, h: TILE } },
      { op: 'var.set', node: { name: 'Gem' }, name: 'looks', value: kinds },
    ], { step: 'theme', is: value })),
    own('Tiles carry their kind; tap one, then the one next to it, to swap (only when that lines up three)', [
      { op: 'var.set', node: { name: 'Gem' }, name: 'kind', value: 0 },
      { op: 'var.set', node: { name: 'Gem' }, name: 'sel', value: 0 },
      { op: 'block.add', node: { name: 'Gem' }, event: { type: 'tapSelf' }, block: 'code', args: { code: TAP } },
    ]),
    own('A board that fills itself, then clears lines, drops tiles and refills, one step every moment', [
      { op: 'node.ensure', name: 'Board', look: { emoji: '🎯', w: 40, h: 40 } },
      { op: 'block.add', node: { name: 'Board' }, event: { type: 'create' }, block: 'code', args: { code: FIRST_FILL } },
      { op: 'block.add', node: { name: 'Board' }, event: { type: 'timer', param: String(TICK) }, block: 'code', args: { code: TICK_CODE } },
      { op: 'block.add', node: { name: 'Board' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '⭐ {game.vars.points} / {goal}      👆 {game.vars.movesLeft}', where: 'pin', pin: 'tc', x: 0, y: 12, size: 20, color: '#ffffff', font: 'rounded' } },
      { op: 'block.add', node: { name: 'Board' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.note}', where: 'pin', pin: 'tc', x: 0, y: 40, size: 14, color: '#ffe38a', font: 'rounded' } },
      { op: 'copy.ensure', node: { name: 'Board' }, count: 1, at: [[6, 8]] },
    ]),
    own('Won at {goal} points; lost when the moves are used and the board has settled', [
      rules({
        win: [{ kind: 'var', name: 'points', value: filledNumber('{goal}') }],
        lose: [{ kind: 'var', name: 'out', value: 1 }],
        loseText: '🍬 Out of moves!',
      }),
    ]),
  ],
};
