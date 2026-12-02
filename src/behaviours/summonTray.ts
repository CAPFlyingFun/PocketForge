// behaviours/summonTray.ts
// ------------------------------------------------------------
// 🎲 SUMMON TRAY AND CELLS (on a bag: a 🔲 board): Summon fills a tray's
// empty cells from a random table, its price going up each time; Summon Cell
// opens one more cell of the bag -- a GHOST cell (a locked cell beside the
// bag's open ones, shown with a +) -- its price going up too.
//
// The events it makes (Custom code, each one explained):
//   ✨ When created                     the two prices, as game variables (for the buttons' words)
//   👆 When UI “Summon” is tapped       the tray's empty cells filled (paid)
//   👆 When UI “Summon Cell” is tapped  a ghost cell opened (paid)
//   🖌 Draw (in the room)               a + on each ghost cell while getting ready
//
// Both only while getting ready (🌊 Wave director's phase 'prep'; no director: always). The game's variables:
// summonCost and cellCost ({summonCost} on a button). It tells the bag 📨 "summoned" and 📨 "cell added".
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, flat, indent, lines, lit, messageEvent, num, q, text } from './make';

const READY = "const ready = game.vars.phase === undefined || game.vars.phase === 'prep';";
/** Code: `ghosts` -- the bag's locked cells beside an open one ([{ c, r }]). */
const GHOSTS = lines(
  'const ghosts = [];',
  'if (self.grid) for (let r = 0; r < self.grid.rows; r++) for (let c = 0; c < self.grid.cols; c++) {',
  "  if (self.grid.stateAt(c, r) !== 'locked') continue;",
  "  if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => self.grid.stateAt(c + dx, r + dy) === 'open')) ghosts.push({ c, r });",
  '}',
);

function summonCode(s: Settings): string {
  const tray = text(s.tray), table = text(s.table), currency = text(s.currency) || 'coins';
  return lines(
    `// 🎲 Summon: the tray’s empty cells filled from ${table ? `the random table ${flat(table)}` : '(no random table yet)'}, for {summonCost} ${flat(currency)}`,
    '{',
    indent(lines(
      READY,
      `const tray = ${tray ? `game.boardOf(${q(tray)})` : 'self'};`,
      "if (!ready) game.message('Between waves only', 0.8);",
      "else if (!tray || !tray.grid) game.message('No tray', 0.8);",
      "else if (!tray.grid.freeSpot(game.shape('1x1'))) game.message('The tray is full', 0.8);",
      `else if (!game.spend(${q(currency)}, game.vars.summonCost)) game.message('Not enough ${flat(currency)}', 0.8);`,
      'else {',
      '  // each empty cell gets one (a picked piece too big for the room left is picked again)',
      '  let made = 0;',
      '  for (let tries = 0; tries < 40 && tray.grid.freeSpot(game.shape(\'1x1\')); tries++) {',
      `    const name = pickFrom(${q(table)});`,
      '    if (name === undefined) break;',
      "    const p = game.spawnOnGrid(String(name), tray, 0, 0, '', 'first');",
      '    if (p) { made++; p.burst(\'stars\'); }',
      '  }',
      `  game.vars.summonCost += ${lit(num(s.step, 1, 0))};`,
      "  game.send('summoned', self);",
      '}',
    )),
    '}',
  );
}

function cellCode(s: Settings): string {
  const currency = text(s.currency) || 'coins';
  return lines(
    '// 🎲 Summon Cell: one ghost cell (a locked cell beside the bag) opened, for {cellCost}',
    '{',
    indent(lines(
      READY,
      GHOSTS,
      "if (!ready) game.message('Between waves only', 0.8);",
      "else if (!ghosts.length) game.message('The bag is as big as it gets', 1);",
      `else if (!game.spend(${q(currency)}, game.vars.cellCost)) game.message('Not enough ${flat(currency)}', 0.8);`,
      'else {',
      '  const g = ghosts[Math.floor(Math.random() * ghosts.length)];',
      "  game.setCell(self, g.c, g.r, 'open');",
      "  game.pop('+1 cell', self.x + (g.c + 0.5) * self.grid.cell, self.y + g.r * self.grid.cell, '#5ee8c8');",
      `  game.vars.cellCost += ${lit(num(s.cellStep, 5, 0))};`,
      "  game.send('cell added', self);",
      '}',
    )),
    '}',
  );
}

const drawCode = lines(
  '// 🎲 Summon tray: a + on each ghost cell (where Summon Cell can open one) while getting ready',
  "if (self.grid && (game.vars.phase === undefined || game.vars.phase === 'prep')) {",
  indent(GHOSTS),
  '  const k = self.grid.cell;',
  "  for (const g of ghosts) draw.text('+', self.x + (g.c + 0.5) * k, self.y + (g.r + 0.5) * k, { size: k * 0.5, colour: 'rgba(94,232,200,0.75)', align: 'center', valign: 'middle', font: 'rounded', outline: '' });",
  '}',
);

export const summonTray: BehaviourDef = {
  id: 'summonTray',
  icon: '🎲',
  name: 'Summon tray',
  group: '⚔️ Lane battles & bags',
  what: 'On a bag: Summon fills a tray from a random table; Summon Cell opens one more cell of the bag. Prices go up.',
  words: 'summon tray random pieces shop buy cell expand bag grid grow ghost battle bag gacha',
  help: [
    'Put it on the BAG (a 🔲 board). Summon (a UI button) fills the TRAY’s empty cells (another board) with pieces picked from a 🎲 random table of node names -- paid, its price going up each time.',
    'Summon Cell opens one more cell of the bag: a ghost cell -- a locked cell beside the open ones, shown with a + -- its price going up too. Give the bag a ring of locked cells (L) to grow into.',
    'Both work only while getting ready (🌊 Wave director). {summonCost} and {cellCost} put the prices on the buttons.',
  ],
  settings: [
    { key: 'table', label: 'Pieces from (a random table of node names)', kind: 'table', default: '' },
    { key: 'tray', label: 'Into the tray (a board)', kind: 'object', default: 'Tray', blank: 'the bag itself' },
    { key: 'button', label: 'Summon button (a UI piece)', kind: 'text', default: 'Summon' },
    { key: 'cost', label: 'Summon costs', kind: 'number', default: 3, min: 0 },
    { key: 'step', label: '…then this much more each time', kind: 'number', default: 1, min: 0 },
    { key: 'cellButton', label: 'Summon Cell button (a UI piece)', kind: 'text', default: 'Summon Cell' },
    { key: 'cellCost', label: 'Summon Cell costs', kind: 'number', default: 10, min: 0 },
    { key: 'cellStep', label: '…then this much more each time', kind: 'number', default: 5, min: 0 },
    { key: 'currency', label: 'Currency', kind: 'text', default: 'coins' },
    { key: 'ghosts', label: 'Shows a + on the ghost cells', kind: 'bool', default: true },
  ],
  summary: (s) => [text(s.table) ? `from ${text(s.table)}` : 'no table yet', `${lit(num(s.cost, 3, 0))} +${lit(num(s.step, 1, 0))}`, `cell ${lit(num(s.cellCost, 10, 0))} +${lit(num(s.cellStep, 5, 0))}`].join(' · '),
  warn: (s) => (!text(s.table) ? 'Pick the random table its pieces come from (node names).' : null),
  events: (s) => [
    event('create', [code(lines('// 🎲 Summon tray: the two prices, as game variables ({summonCost}, {cellCost} on the buttons)', `game.vars.summonCost = ${lit(num(s.cost, 3, 0))};`, `game.vars.cellCost = ${lit(num(s.cellCost, 10, 0))};`))]),
    event('uiRelease', [code(summonCode(s))], text(s.button) || 'Summon'),
    event('uiRelease', [code(cellCode(s))], text(s.cellButton) || 'Summon Cell'),
    ...(bool(s.ghosts) ? [event('draw', [code(drawCode)])] : []),
  ],
  optional: [
    { key: 'summoned', icon: '🎲', label: 'When it summons', help: 'Summon filled the tray (a sound, a flash).', make: () => messageEvent('summoned', '🎲 Summon tray sends "summoned" to the bag each time Summon fills the tray. Your blocks go under this line.') },
    { key: 'cell', icon: '➕', label: 'When a cell is added', help: 'Summon Cell opened one more cell of the bag.', make: () => messageEvent('cell added', '🎲 Summon tray sends "cell added" to the bag each time Summon Cell opens a cell. Your blocks go under this line.') },
  ],
};
