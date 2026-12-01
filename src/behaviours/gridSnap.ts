// behaviours/gridSnap.ts
// ------------------------------------------------------------
// 🧲 GRID SNAPPING: keeps it on a grid -- its middle on the middle of a cell.
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created                      onto its cell (if it snaps as it's made); what it keeps
//   ✋ When a drag on this starts        a drag is going on
//   🌇 Every frame, last                 no drag on it: where it rests (to go back to); dragged: cell by cell
//   ☝️ When this is let go              onto the cell it's over -- or, one per cell and it's taken, back
//   ✖ When a touch on this is cancelled back where it came from
//
// It works with whatever drags it: ✋ Draggable, or your own drag events. With ✋ Draggable on the same node,
// a taken cell is handed to Draggable to put it back (self.vars._drag.taken), so the two never fight over it;
// Draggable's own check comes at the end of the frame, after the snap, whichever was added first.
//
// What it keeps about a copy: self.vars._snap (where it rests, and whether a drag on it is going on).
// It tells the copy 📨 "cell taken" when it's let go on a cell another one is on.
// ------------------------------------------------------------
import type { BehaviourDef, BehaviourHost, Settings } from './types';
import { blank, bool, code, event, indent, lines, lit, messageEvent, num, q, text, flat } from './make';

/** The grid as code: its cell size (the room's tile size when blank) and its offset. */
function gridCode(s: Settings): string {
  const size = blank(s.size) ? '(game.roomTiles && game.roomTiles.size) || 40' : lit(num(s.size, 40, 4, 2000));
  return `const s = ${size}, ox = ${lit(num(s.offX, 0))}, oy = ${lit(num(s.offY, 0))};`;
}
/** The grid, in words (for the comments). */
function gridWords(s: Settings): string {
  const size = blank(s.size) ? 'the room’s tile size (40 px in a room without tiles)' : `${lit(num(s.size, 40, 4, 2000))} px`;
  return `cells ${size} across, the grid’s lines from ${lit(num(s.offX, 0))}, ${lit(num(s.offY, 0))}`;
}
/** Its middle onto the middle of the cell it's over (s, ox, oy known). */
const SNAP = lines(
  'self.x = ox + Math.floor((self.cx - ox) / s) * s + s / 2 - self.w / 2;',
  'self.y = oy + Math.floor((self.cy - oy) / s) * s + s / 2 - self.h / 2;',
);
/** It snaps at a drop, a drag, or keeps one per cell: the events for drags are made. */
const forDrags = (s: Settings) => bool(s.drop) || bool(s.drag) || bool(s.one);
/** The nodes that take a cell (one per cell), as code: those named, or its own kind. */
const takers = (s: Settings) => (text(s.share) ? q(text(s.share)) : 'self.name');

function createCode(s: Settings): string {
  return lines(
    bool(s.made) && lines(
      '// 🧲 Grid snapping: as it’s made, its middle onto the middle of the cell it’s on',
      `// (${gridWords(s)})`,
      '{',
      indent(gridCode(s)),
      indent(SNAP),
      '}',
    ),
    `// ${bool(s.made) ? '' : '🧲 Grid snapping: '}what it keeps: where it rests (it goes back there from a taken cell), and whether a drag on it is going on`,
    'self.vars._snap = { x: self.x, y: self.y, cx: self.cx, cy: self.cy, moving: false };',
  );
}

const startCode = lines(
  '// 🧲 Grid snapping: a drag on it starts',
  'if (self.vars._snap) self.vars._snap.moving = true;',
);

function stepEndCode(s: Settings): string {
  return lines(
    '// 🧲 Grid snapping: at the end of every frame',
    'if (self.vars._snap) {',
    '  const g = self.vars._snap;',
    '  if (!g.moving && !self.dragging) {',
    '    // no drag on it: where it is now is where it came from, if a drag lands it on a taken cell',
    '    g.x = self.x;',
    '    g.y = self.y;',
    '    g.cx = self.cx;',
    '    g.cy = self.cy;',
    bool(s.drag) && lines(
      '  } else if (g.moving) {',
      '    // dragged: its middle onto the middle of the cell it’s over (it jumps from cell to cell)',
      indent(gridCode(s), '    '),
      indent(SNAP, '    '),
    ),
    '  }',
    '}',
  );
}

function letGoCode(s: Settings): string {
  const snaps = bool(s.drop) || bool(s.drag), one = bool(s.one);
  return lines(
    '// 🧲 Grid snapping: let go after a drag',
    'if (self.vars._snap && self.vars._snap.moving) {',
    '  const g = self.vars._snap;',
    '  g.moving = false;',
    indent(gridCode(s)),
    '  // the cell its middle is over',
    '  const col = Math.floor((self.cx - ox) / s), row = Math.floor((self.cy - oy) / s);',
    one && indent(lines(
      `// one per cell: is ${text(s.share) ? `one of ${flat(text(s.share))}` : 'another of its kind'} on that cell already? (not the cell it came from, nor one being dragged)`,
      'const home = col === Math.floor((g.cx - ox) / s) && row === Math.floor((g.cy - oy) / s);',
      `const taken = !home && game.all(${takers(s)}).some((o) => o !== self && !o.dragging && Math.floor((o.cx - ox) / s) === col && Math.floor((o.cy - oy) / s) === row);`,
      'if (taken) {',
      '  game.send(\'cell taken\', self);',
      '  // back where it came from (✋ Draggable, if it’s holding it, puts it back itself: it’s told so)',
      '  const d = self.vars._drag;',
      '  if (d && (self.dragging || d.dropped)) d.taken = true;',
      '  else self.glideTo({ x: g.x, y: g.y }, 0.15, \'out\');',
      snaps ? '} else {' : '}',
    )),
    snaps && indent(lines(
      '// its middle onto the middle of that cell',
      'self.x = ox + col * s + s / 2 - self.w / 2;',
      'self.y = oy + row * s + s / 2 - self.h / 2;',
    ), one ? '    ' : '  '),
    one && snaps && '  }',
    '}',
  );
}

const cancelCode = lines(
  '// 🧲 Grid snapping: its finger was taken away (a call, the app switcher…): back where it came from',
  'if (self.vars._snap && self.vars._snap.moving) {',
  '  const g = self.vars._snap;',
  '  g.moving = false;',
  '  self.glideTo({ x: g.x, y: g.y }, 0.15, \'out\');',
  '}',
);

export const gridSnap: BehaviourDef = {
  id: 'gridSnap',
  icon: '🧲',
  name: 'Grid snapping',
  group: '👆 Touch & placing',
  what: 'Keeps it on a grid: its middle on the middle of a cell.',
  words: 'grid snap cell tile board square align place chess cards line up one per cell',
  help: [
    'Keeps it on a grid: its middle goes on the middle of a cell. The cells are the room’s tile size unless you give a size; the offset moves the grid’s lines (half a cell puts a 2-cell node on the lines).',
    'It snaps as it’s made, when it’s let go after a drag, and — if you like — while it’s dragged, jumping from cell to cell.',
    'One per cell: let go on a cell another one is on, it goes back where it came from (📨 cell taken). “Taken by” says which nodes count: blank, its own kind.',
    'Works with ✋ Draggable on the same node, or your own drag events. Snapping while it’s dragged wants something that puts it under the finger, like ✋ Draggable.',
  ],
  settings: [
    { key: 'size', label: 'Cell size (px)', kind: 'number', default: '', blank: 'the room’s tile size', min: 4, max: 2000 },
    { key: 'offX', label: 'Offset ↔ (px)', kind: 'number', default: 0 },
    { key: 'offY', label: 'Offset ↕ (px)', kind: 'number', default: 0 },
    { key: 'made', label: 'Snaps as it’s made', kind: 'bool', default: true },
    { key: 'drop', label: 'Snaps when it’s let go after a drag', kind: 'bool', default: true },
    { key: 'drag', label: 'Snaps while it’s dragged (cell by cell)', kind: 'bool', default: false },
    { key: 'one', label: 'One per cell (let go on a taken cell: back where it came from)', kind: 'bool', default: false },
    { key: 'share', label: 'Taken by', kind: 'object', default: '', blank: 'its own kind', shown: (s) => bool(s.one) },
  ],
  summary: (s) => [
    blank(s.size) ? 'the room’s tiles' : `${lit(num(s.size, 40, 4, 2000))} px`,
    [bool(s.made) && 'made', bool(s.drop) && 'let go', bool(s.drag) && 'dragged'].filter(Boolean).join(', '),
    bool(s.one) ? 'one per cell' : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    !bool(s.made) && !forDrags(s) ? 'It never snaps: tick when it does (as it’s made, let go, or dragged).'
      // (cell by cell while dragged: whatever moves it has to put it under the finger each frame -- a smooth "Move with
      // the finger" only nudges it, and each nudge is snapped back onto the cell it's on)
      : bool(s.drag) && !(obj as BehaviourHost).behaviours?.some((u) => u.id === 'draggable' && !u.off)
        && obj.events.some((e) => !e.off && e.type === 'dragging' && e.actions.some((a) => a.block === 'moveWithFinger' && !a.off && !a.args.snap))
        ? 'Snapping while it’s dragged wants ✋ Draggable (or “Move with the finger” cell by cell): with the smooth one it can’t leave its cell.'
        : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    ...(forDrags(s) ? [
      event('dragStart', [code(startCode)]),
      event('stepEnd', [code(stepEndCode(s))]),
      event('releaseSelf', [code(letGoCode(s))]),
      event('touchCancel', [code(cancelCode)]),
    ] : []),
  ],
  optional: [
    { key: 'taken', icon: '🚫', label: 'When let go on a taken cell', help: 'One per cell: it was let go on a cell another one is on (it goes back where it came from).', shown: (s) => bool(s.one), make: () => messageEvent('cell taken', '🧲 Grid snapping sends "cell taken" to this copy when it’s let go on a cell another one is on\n(it goes back where it came from). Your blocks go under this line.') },
  ],
};
