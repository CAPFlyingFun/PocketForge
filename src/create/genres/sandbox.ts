// create/genres/sandbox.ts
// ------------------------------------------------------------
// 🧱 SANDBOX / BUILDING, AS DATA: a side-on world of blocks (8 columns x 10 rows of 48 px) -- grass, dirt, stone with glowing
// crystals in it, and two trees. A bar at the bottom holds the ⛏ pick and four blocks (dirt 🟫, stone ⬜, wood 🟧, glass 🔷)
// with how many you have. Tap a block with the pick to break it (it goes in your pocket); tap an empty square with a block
// chosen to place one. A BLUEPRINT (a hut, a tower or a bridge) is ghosted in the sky: fill every square with the right block
// to win ("Built 12 / 18"). Lost when the time runs out (0 minutes: a very long time, so there is still a way to lose).
//
// The world is one 2D list on game.vars (`grid[row][col]`: 0 air, 1 grass, 2 dirt, 3 stone, 4 wood, 5 glass, 6 leaves,
// 7 crystal) and is drawn every frame by a `drawUnder` code block (draw.rect); a tap anywhere is read as a place on that
// grid (`tapScreen` + game.pointer). GAME TUNING throughout.
// ------------------------------------------------------------
import type { GenreDef } from '../genreKit';
import { opt, own, rules, set, looks, roomAt } from '../genreKit';

/** The room (a phone held upright), the grid inside it and the palette bar under it. */
const W = 430;
const H = 600;
const COLS = 8;
const ROWS = 10;
const S = 48;
const GX = (W - COLS * S) / 2; // 23
const GY = 60;
/** The palette: five slots (pick, dirt, stone, wood, glass), 74 wide, 78 apart, from y 546. */
const PX = 20;
const PW = 74;
const PSTEP = 78;
const PY = 546;
const PH = 50;

/** A blueprint, as the rows of the grid it stands on: S stone, W wood, G glass, D dirt, '.' nothing. Each row is eight wide. */
const bp = (rows: Record<number, string>): string[] => Array.from({ length: ROWS }, (_, r) => rows[r] ?? '.'.repeat(COLS));
const PLANS: [string, string, string, string[]][] = [
  ['hut', 'a hut', '🛖', bp({ 2: '.WWWWWW.', 3: '.WG..GW.', 4: '.WG..GW.', 5: '.SS..SS.' })],
  ['tower', 'a tower', '🗼', bp({ 1: '..WWWW..', 2: '..SGGS..', 3: '..D..D..', 4: '..SGGS..', 5: '..SSSS..' })],
  ['bridge', 'a bridge', '🌉', bp({ 2: '.WWWWWW.', 3: '.G....G.', 4: '.S....S.', 5: '.S....S.' })],
];
/** The worlds: sky, then the colours of the top soil, the dirt, the stone and the leaves. */
const WORLDS: [string, string, string, string[]][] = [
  ['meadow', 'a green meadow', '#8fd3f4', ['#5fbf4a', '#8b5a2b', '#8a8f98', '#2e8b3d']],
  ['desert', 'a hot desert', '#f7d9a0', ['#eacb6e', '#c68e4a', '#a89577', '#4a9a4a']],
  ['snow', 'a snowy land', '#cfe3f3', ['#f4f8fc', '#7d8896', '#9aa3b0', '#2f6f5a']],
];
/** How many of each block you start with. */
const STARTS: [string, string, number][] = [['none', 'nothing (gather it all)', 0], ['few', 'a few of each', 4], ['lots', 'lots of each', 12]];

/** 🧱 Starts the world: the blocks, the pocket, the blueprint's count, and the game's own functions (sbTap, sbCount). */
const SB_START = [
  '// 🧱 THE WORLD: grid[row][col] of block numbers (0 air, 1 grass, 2 dirt, 3 stone, 4 wood, 5 glass, 6 leaves, 7 crystal).',
  '// sbTap(x, y) is what a tap does (palette or square); sbCount() counts how much of the blueprint is built right.',
  `const R = ${ROWS}, C = ${COLS}, S = ${S}, GX = ${GX}, GY = ${GY}, PX = ${PX}, PW = ${PW}, PSTEP = ${PSTEP}, PY = ${PY};`,
  'const v = game.vars;',
  'const g = []; for (let r = 0; r < R; r++) g.push(new Array(C).fill(0));',
  'for (let c = 0; c < C; c++) { g[6][c] = 1; g[7][c] = 2; g[8][c] = 3; g[9][c] = 3; }',
  '// glowing crystals in the stone: they give glass',
  'for (const [r, c] of [[8, 1], [9, 3], [8, 4], [9, 6], [8, 7]]) g[r][c] = 7;',
  '// two trees at the edges of the world: a trunk and a few leaves',
  'for (const c of [0, 7]) { for (let r = 2; r <= 5; r++) g[r][c] = 4; g[1][c] = 6; }',
  'v.grid = g;',
  '// your pocket, by block number (2 dirt, 3 stone, 4 wood, 5 glass)',
  'v.inv = [0, 0, 0, 0, 0, 0]; for (let i = 2; i <= 5; i++) v.inv[i] = Number(v.start);',
  'v.sel = 0; v.won = 0; v.lost = 0; v.built = 0;',
  "const ID = { S: 3, W: 4, G: 5, D: 2 };",
  'let total = 0; const need = [0, 0, 0, 0, 0, 0];',
  "for (const row of v.bp) for (const ch of String(row)) { if (ch !== '.') { total += 1; need[ID[ch]] += 1; } }",
  'v.total = total;',
  "v.need = [[4, '🟧'], [3, '⬜'], [5, '🔷'], [2, '🟫']].filter((p) => need[p[0]] > 0).map((p) => p[1] + need[p[0]]).join('  ');",
  'const mins = Number(v.limit) || 0;',
  'v.left = mins > 0 ? mins * 60 : 999 * 60;',
  "v.clock = mins > 0 ? '' : '∞';",
  '// what breaking each block gives: [block number it gives, how many]',
  'const DROP = [null, [2, 1], [2, 1], [3, 1], [4, 2], [5, 1], [4, 1], [5, 1]];',
  'game.sbCount = function () {',
  '  let n = 0;',
  "  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const ch = String(v.bp[r]).charAt(c); if (ch !== '.' && v.grid[r][c] === ID[ch]) n += 1; }",
  '  v.built = n;',
  '  if (n >= v.total && !v.lost && !v.won) { v.won = 1; game.score += 100; }',
  '};',
  'game.sbTap = function (x, y) {',
  '  if (v.won || v.lost || game.isOver) return;',
  '  if (y >= PY) {',
  '    const i = Math.floor((x - PX) / PSTEP);',
  '    if (i >= 0 && i < 5 && x - PX - i * PSTEP <= PW) v.sel = i === 0 ? 0 : i + 1;',
  '    return;',
  '  }',
  '  const c = Math.floor((x - GX) / S), r = Math.floor((y - GY) / S);',
  '  if (c < 0 || c >= C || r < 0 || r >= R) return;',
  '  const b = v.grid[r][c], mx = GX + c * S + S / 2, my = GY + r * S + S / 2;',
  '  if (v.sel === 0) {',
  '    if (b === 0) return;',
  '    v.inv[DROP[b][0]] += DROP[b][1]; v.grid[r][c] = 0;',
  "    game.burst('sparks', mx, my);",
  '  } else if (b === 0) {',
  "    if (v.inv[v.sel] > 0) { v.inv[v.sel] -= 1; v.grid[r][c] = v.sel; } else game.message('None left: break some first', 0.8);",
  '  }',
  '  game.sbCount();',
  '};',
  'game.sbCount();',
].join('\n');

/** ⏱ Each step: the clock runs down (out of time: lost), and the count is kept right. */
const SB_STEP = [
  '// ⏱ THE CLOCK: runs down while you build; out of time is a loss (0 minutes set: a very long time).',
  'const v = game.vars;',
  'if (!v.grid || game.isOver) return;',
  'game.sbCount();',
  'if (v.won || v.lost) return;',
  'v.left -= game.dt;',
  'if (v.left <= 0) { v.lost = 1; return; }',
  "if (Number(v.limit) > 0) { const s = Math.ceil(v.left); v.clock = '⏱ ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }",
].join('\n');

/** 🖌 The world, the ghost of the blueprint, the palette and the top lines, drawn under everything each frame. */
const SB_DRAW = [
  '// 🖌 THE WORLD: each block a coloured square; the blueprint ghosted over the empty squares; the palette bar and the lines at the top.',
  `const R = ${ROWS}, C = ${COLS}, S = ${S}, GX = ${GX}, GY = ${GY}, PX = ${PX}, PW = ${PW}, PSTEP = ${PSTEP}, PY = ${PY}, PH = ${PH};`,
  'const v = game.vars;',
  'if (!v.grid || !v.theme) return;',
  "const COL = [null, v.theme[0], v.theme[1], v.theme[2], '#c07a2c', '#9fdcff', v.theme[3], v.theme[2]];",
  "const GHOST = { S: 'rgba(150,155,165,0.5)', W: 'rgba(215,140,50,0.5)', G: 'rgba(130,210,255,0.5)', D: 'rgba(130,85,50,0.5)' };",
  "const ID = { S: 3, W: 4, G: 5, D: 2 };",
  '// the blocks',
  'for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {',
  '  const b = v.grid[r][c]; if (!b) continue;',
  '  const x = GX + c * S, y = GY + r * S;',
  '  draw.rect(x, y, S, S, COL[b], true);',
  "  draw.rect(x, y, S, S, 'rgba(0,0,0,0.28)', false);",
  "  if (b === 4) { draw.line(x + 8, y + 14, x + S - 8, y + 14, 'rgba(90,50,10,0.6)', 3); draw.line(x + 8, y + 34, x + S - 8, y + 34, 'rgba(90,50,10,0.6)', 3); }",
  "  if (b === 5) { draw.line(x + 10, y + S - 12, x + S - 14, y + 10, 'rgba(255,255,255,0.8)', 3); }",
  "  if (b === 7) draw.text('🔷', x + S / 2, y + 9, '#ffffff', 28, 'center');",
  "  if (b === 6) draw.text('🍃', x + S / 2, y + 9, '#ffffff', 28, 'center');",
  '}',
  '// the blueprint: a ghost over each square still to fill (the right block drawn faintly), a red edge on a wrong block',
  'for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {',
  '  const ch = String(v.bp[r]).charAt(c); if (ch === \'.\') continue;',
  '  const x = GX + c * S, y = GY + r * S, b = v.grid[r][c];',
  "  if (b === ID[ch]) { draw.rect(x + 2, y + 2, S - 4, S - 4, 'rgba(60,220,90,0.9)', false); continue; }",
  "  if (b !== 0) { draw.rect(x + 2, y + 2, S - 4, S - 4, 'rgba(255,70,70,0.95)', false); continue; }",
  "  if (Number(v.ghost) > 0) { draw.rect(x, y, S, S, GHOST[ch], true); draw.rect(x + 1, y + 1, S - 2, S - 2, 'rgba(255,255,255,0.8)', false); }",
  "  else draw.rect(x + 1, y + 1, S - 2, S - 2, 'rgba(255,255,255,0.45)', false);",
  '}',
  '// the palette bar: pick, dirt, stone, wood, glass -- how many of each you have',
  "draw.rect(0, PY - 6, 430, 60, 'rgba(20,20,30,0.85)', true);",
  "const ICON = ['⛏', '🟫', '⬜', '🟧', '🔷'];",
  'for (let i = 0; i < 5; i++) {',
  '  const x = PX + i * PSTEP, on = (i === 0 ? 0 : i + 1) === v.sel;',
  "  draw.rect(x, PY, PW, PH, on ? 'rgba(255,227,138,0.35)' : 'rgba(255,255,255,0.12)', true);",
  "  draw.rect(x, PY, PW, PH, on ? '#ffe38a' : 'rgba(255,255,255,0.35)', false);",
  "  draw.text(ICON[i], x + (i === 0 ? PW / 2 : 22), PY + 11, '#ffffff', 28, i === 0 ? 'center' : 'center');",
  "  if (i > 0) draw.text('×' + v.inv[i + 1], x + 40, PY + 15, '#ffffff', 20, 'left');",
  '}',
  '// the top: how much is built, the clock, and what the blueprint needs',
  "draw.text('🏗 Built ' + v.built + ' / ' + v.total, 14, 8, '#ffffff', 24, 'left');",
  "draw.text(v.clock, 416, 11, '#fff2b0', 20, 'right');",
  "draw.text('Needs  ' + v.need, 14, 38, '#1b1b1b', 17, 'left');",
].join('\n');

/** 🧱 A sandbox game: gather blocks, build a blueprint before the time runs out. */
export const sandboxGenre: GenreDef = {
  id: 'sandbox',
  icon: '🧱',
  name: 'Sandbox / building',
  what: 'Break blocks to gather them, place them to build, and fill in a blueprint before time runs out.',
  words: 'sandbox building build blocks craft crafting minecraft terraria place break tiles creative survival house',
  gameName: 'My Sandbox',
  goal: 'Won by building every square of the blueprint with the right block; lost when the time runs out.',
  questions: [
    { id: 'world', ask: 'What kind of land is it?', kind: 'choice', default: 'meadow', options: WORLDS.map(([value, label]) => opt(value, label, value === 'meadow' ? '🌳' : value === 'desert' ? '🏜️' : '❄️')) },
    { id: 'plan', ask: 'What are you building?', kind: 'choice', default: 'hut', options: PLANS.map(([value, label, icon]) => opt(value, label, icon)) },
    { id: 'start', ask: 'How many blocks do you start with?', kind: 'choice', default: 'none', options: STARTS.map(([value, label]) => opt(value, label)) },
    { id: 'limit', ask: 'How many minutes do you get? (0: a very long time)', kind: 'number', default: 5, min: 0, max: 30 },
    { id: 'ghost', ask: 'Show a ghost of the blueprint (which block goes where)?', kind: 'bool', default: true },
  ],
  assemble: [
    own(`A phone-shaped room (${W} × ${H}) with a world of blocks and the game's own counts`, [
      set('width', W), set('height', H), set('showScore', false), set('background', WORLDS[0][2]),
      { op: 'var.set', name: 'limit', value: '{limit}' },
      { op: 'var.set', name: 'start', value: 0 },
      { op: 'var.set', name: 'ghost', value: 0 },
      { op: 'var.set', name: 'sel', value: 0 },
      { op: 'var.set', name: 'won', value: 0 },
      { op: 'var.set', name: 'lost', value: 0 },
      { op: 'var.set', name: 'built', value: 0 },
      { op: 'var.set', name: 'total', value: 1 },
      { op: 'var.set', name: 'need', value: '' },
      { op: 'var.set', name: 'clock', value: '' },
    ]),
    ...WORLDS.map(([value, label, sky, colours]) => own(`The land: ${label}`, [
      set('background', sky),
      { op: 'var.set', name: 'theme', value: colours },
    ], { step: 'world', is: value })),
    ...PLANS.map(([value, label, , rows]) => own(`The blueprint of ${label}`, [
      { op: 'var.set', name: 'bp', value: rows },
    ], { step: 'plan', is: value })),
    ...STARTS.map(([value, label, n]) => own(`Starting with ${label}`, [
      { op: 'var.set', name: 'start', value: n },
    ], { step: 'start', is: value })),
    own('The ghost of the blueprint shown over the sky', [{ op: 'var.set', name: 'ghost', value: 1 }], { step: 'ghost', is: true }),
    ...[['meadow', '☀️'], ['desert', '🌞'], ['snow', '🌨️']].map(([value, emoji]) => own('A sun (or a snow cloud) in the corner of the sky', [
      { op: 'node.ensure', name: 'Sky', look: { emoji, w: 40, h: 40 } },
      { op: 'copy.ensure', node: { name: 'Sky' }, count: 1, at: [roomAt(W, H, 385, 84)] },
    ], { step: 'world', is: value })),
    own('The 🧱 world: its blocks, the pick and palette, a tap that breaks or places, and the clock', [
      { op: 'node.ensure', name: 'World', look: { emoji: ' ', w: 4, h: 4 } },
      { op: 'block.add', node: { name: 'World' }, event: { type: 'create' }, block: 'code', args: { code: SB_START } },
      { op: 'block.add', node: { name: 'World' }, event: { type: 'step' }, block: 'code', args: { code: SB_STEP } },
      { op: 'block.add', node: { name: 'World' }, event: { type: 'tapScreen' }, block: 'code', args: { code: 'game.sbTap(game.pointer.x, game.pointer.y);' } },
      { op: 'block.add', node: { name: 'World' }, event: { type: 'drawUnder' }, block: 'code', args: { code: SB_DRAW } },
      { op: 'copy.ensure', node: { name: 'World' }, count: 1, at: [roomAt(W, H, 8, 8)] },
    ]),
    own('Won when the blueprint is built; lost when time runs out', [
      rules({
        showGoal: false,
        win: [{ kind: 'var', name: 'won', value: 1 }],
        lose: [{ kind: 'var', name: 'lost', value: 1 }],
        winText: '🏠 You built it!',
        loseText: '⏱ Out of time...',
      }),
    ]),
  ],
};
