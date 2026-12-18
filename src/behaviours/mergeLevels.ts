// behaviours/mergeLevels.ts
// ------------------------------------------------------------
// ✨ MERGE LEVELS: a piece with a LEVEL. Dropped on its twin (the same node,
// the same level) the two become one at the next level, its number grown
// (a weapon: more attack; a troop: more HP). While it's dragged over a piece,
// what the drop would do is shown first: "MERGE 1.15K → 1.33K" over a twin,
// the bag's change over another ("⇄ −6 ⚔ / −58 ❤").
//
// The events it makes (Custom code, each one explained):
//   ✨ When created                 its level (1, or what it was made with) and its number
//   🔁 Every frame                  its number from its level; dragged, what a drop would do
//   🫳 When dropped on another piece its twin: the two become one, a level up
//   🖌 Draw (in the room)           its level in a corner; dragged, what a drop would do
//
// Its number is its own variable (attack, hp…): `base` at level 1, × `grow` each level up. It tells the piece it
// merged into 📨 "merged".
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';
import { PIECE_TESTS, TOTALS_FN } from './bagShared';

/** The variable it grows: a name code can use ('attack' when it isn't one). */
const statOf = (s: Settings) => (/^[A-Za-z_$][\w$]*$/.test(text(s.stat)) ? text(s.stat) : 'attack');
/** Code: `valueAt(level)` -- its number at a level. */
const valueAt = (s: Settings) => `const valueAt = (lv) => Math.round(${lit(num(s.base, 10, 0))} * Math.pow(${lit(num(s.grow, 1.2, 1, 100))}, Math.max(0, lv - 1)));`;
const most = (s: Settings) => Math.round(num(s.most, 10, 1, 99));
/** Other nodes it can merge with (besides its own kind): "Archer, Mage" -- a list of names. */
const partnersOf = (s: Settings) => text(s.partners).split(',').map((n) => n.trim()).filter(Boolean);

/** 🫳 Dropped (off a board: dragged free by 🖐 Draggable): onto a twin it touches, the two become one, a level up. */
function freeDropCode(s: Settings): string {
  return lines(
    '// ✨ Merge levels, free dragging: let go touching a twin (its own kind' + (partnersOf(s).length ? ', or ' + partnersOf(s).join(', ') : '') + ') of the same level -> one of them, a level up',
    'if (!self.onGrid) {',
    indent(lines(
      valueAt(s),
      `const kinds = [self.name, ...${JSON.stringify(partnersOf(s))}];`,
      'let twin = null;',
      'for (const k of kinds) { for (const o of game.all(k)) { if (o !== self && o.alive && !o.dragging && (o.vars.level || 1) === (self.vars.level || 1) && self.touches(o)) { twin = o; break; } } if (twin) break; }',
      `if (twin && (twin.vars.level || 1) < ${most(s)}) {`,
      '  twin.vars.level = (twin.vars.level || 1) + 1;',
      `  if (twin.name === self.name) twin.vars[${q(statOf(s))}] = valueAt(twin.vars.level);`,
      "  game.pop('LEVEL ' + twin.vars.level, twin.cx, twin.y, '#ffd34d');",
      "  twin.burst('stars');",
      "  game.goalAdd('merge', 1);",
      "  game.send('merged', twin);",
      '  self.destroy();',
      '}',
    )),
    '}',
  );
}

function createCode(s: Settings): string {
  return lines(
    '// ✨ Merge levels: its level (made with one: that one), and its number from it',
    "if (typeof self.vars.level !== 'number') self.vars.level = 1;",
    '{',
    indent(valueAt(s)),
    `  self.vars[${q(statOf(s))}] = valueAt(self.vars.level);`,
    '}',
  );
}

function stepCode(s: Settings): string {
  return lines(
    `// ✨ Merge levels: its ${statOf(s)} from its level (${lit(num(s.base, 10, 0))}, ×${lit(num(s.grow, 1.2, 1, 100))} a level)`,
    '{',
    indent(lines(
      valueAt(s),
      `self.vars[${q(statOf(s))}] = valueAt(self.vars.level || 1);`,
      bool(s.preview) && lines(
        '// dragged: the piece it would land on, and what the drop would do',
        'self.vars._merge = null;',
        'const g = self.onGrid, b = self.board;',
        'if (self.dragging && g && b) {',
        '  const col = Math.round((self.x - b.x - g.board.gap / 2) / g.board.cell), row = Math.round((self.y - b.y - g.board.gap / 2) / g.board.cell);',
        '  const under = [...g.board.piecesUnder(g.shape, col, row, [self])];',
        '  const o = under.length === 1 ? under[0] : null;',
        `  if (o && o.name === self.name && (o.vars.level || 1) === (self.vars.level || 1) && (o.vars.level || 1) < ${most(s)}) {`,
        `    const from = Number(o.vars[${q(statOf(s))}]) || 0, to = valueAt((o.vars.level || 1) + 1);`,
        "    self.vars._merge = { text: 'MERGE ' + game.short(from) + ' → ' + game.short(to), colour: '#ffd34d' };",
        '  } else if (o && o.onGrid) {',
        '    // a swap: the bag\'s totals now, and with the two swapped',
        indent(lines(PIECE_TESTS, TOTALS_FN), '    '),
        '    const before = bagTotals(g.board);',
        '    const a = { col: g.col, row: g.row }, og = o.onGrid;',
        '    g.col = og.col; g.row = og.row; og.col = a.col; og.row = a.row;',
        '    const after = bagTotals(g.board);',
        '    og.col = g.col; og.row = g.row; g.col = a.col; g.row = a.row;',
        '    const da = after.attack - before.attack, dh = after.hp - before.hp;',
        "    const sign = (n) => (n > 0 ? '+' : n < 0 ? '−' : '±') + game.short(Math.abs(n));",
        "    self.vars._merge = { text: da || dh ? '⇄ ' + sign(da) + ' ⚔ / ' + sign(dh) + ' ❤' : '⇄ swap', colour: da + dh >= 0 ? '#5ee8c8' : '#ff5f6d' };",
        '  }',
        '}',
      ),
    )),
    '}',
  );
}

function droppedCode(s: Settings): string {
  return lines(
    '// ✨ Merge levels: dropped on its twin (the same kind, the same level): the two become one, a level up',
    `if (other && other.name === self.name && (other.vars.level || 1) === (self.vars.level || 1) && (other.vars.level || 1) < ${most(s)}) {`,
    indent(lines(
      valueAt(s),
      'other.vars.level = (other.vars.level || 1) + 1;',
      `other.vars[${q(statOf(s))}] = valueAt(other.vars.level);`,
      "game.pop('LEVEL ' + other.vars.level, other.cx, other.y, '#ffd34d');",
      "other.burst('stars');",
      "game.goalAdd('merge', 1);",
      "game.send('merged', other);",
      'self.destroy();',
    )),
    '}',
  );
}

function drawCode(s: Settings): string {
  return lines(
    '// ✨ Merge levels: its level in its top left corner; dragged, what a drop would do',
    bool(s.badge) && lines(
      'if ((self.vars.level || 1) > 1) {',
      "  draw.text(String(self.vars.level), self.x + 4, self.y + 3, { size: 13, colour: '#ffffff', font: 'rounded', outline: '#000000', outlineW: 3 });",
      '}',
    ),
    "if (self.dragging && self.vars._merge) draw.text(self.vars._merge.text, self.cx, self.y - 14, { size: 15, colour: self.vars._merge.colour, align: 'center', valign: 'middle', font: 'rounded', outline: '#000000', outlineW: 4 });",
  );
}

export const mergeLevels: BehaviourDef = {
  id: 'mergeLevels',
  icon: '✨',
  name: 'Merge levels',
  group: '⚔️ Lane battles & bags',
  what: 'Two of the same piece at the same level merge into one a level up; its number grows with it.',
  words: 'merge level up twin combine bag piece battle stronger attack hp upgrade',
  help: [
    'A piece with a LEVEL: dropped on its twin (the same node at the same level), the two become one a level up -- up to its top level.',
    'Its number (attack, hp…) is a variable of its own: its base at level 1, times “grow” for each level up. ⏳ Bag spawner reads attack; troops have hp.',
    'While it’s dragged, what a drop would do shows over it: “MERGE 1.15K → 1.33K” over its twin, the bag’s ⚔ attack and ❤ HP change over another piece.',
    'On a 🔲 board (a grid’s pieces) a drop on another piece rings “When dropped on another piece”. Off a board, with 🖐 Draggable on it, letting go touching a twin merges them too.',
  ],
  settings: [
    { key: 'stat', label: 'Its number (a variable)', kind: 'text', default: 'attack', hint: 'attack for a weapon, hp for a troop' },
    { key: 'base', label: 'At level 1', kind: 'number', default: 10, min: 0 },
    { key: 'grow', label: 'Times each level up', kind: 'number', default: 1.2, min: 1, max: 100 },
    { key: 'most', label: 'Top level', kind: 'number', default: 10, min: 1, max: 99 },
    { key: 'partners', label: 'Also merges with (other nodes)', kind: 'text', default: '', blank: 'only its own kind', hint: 'Names, separated by commas: a Mage and an Archer of the same level can merge. The one dropped on takes the level.' },
    { key: 'preview', label: 'Dragged: show what a drop would do', kind: 'bool', default: true },
    { key: 'badge', label: 'Its level in a corner', kind: 'bool', default: true },
  ],
  summary: (s) => `${statOf(s)} ${lit(num(s.base, 10, 0))} ×${lit(num(s.grow, 1.2, 1, 100))} · to level ${most(s)}`,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('droppedOnPiece', [code(droppedCode(s))]),
    event('message', [code(freeDropCode(s))], 'dropped'),
    event('draw', [code(drawCode(s))]),
  ],
  optional: [
    { key: 'merged', icon: '✨', label: 'When another merges into it', help: 'Its twin was dropped on it: it’s a level up now.', make: () => messageEvent('merged', '✨ Merge levels sends "merged" to this copy when its twin is dropped on it (a level up). Your blocks go under this line.') },
  ],
};
