// tutorial/lessons/gridSnap.ts
// ------------------------------------------------------------
// ⏱ LESSON: 🧲 SNAP TO A GRID. Three chess pieces on a board of 48 px cells, already ✋ Draggable: 🧲 Grid snapping
// on them, cell by cell while they're dragged, and one per cell (let go on a taken cell: back where it came from).
// ------------------------------------------------------------
import type { BehaviourUse } from '../../behaviours';
import { addBehaviourStep, behaviourSettingStep, lesson, lessonProject, node, playStep } from './kit';

const GRID = { id: 'gridSnap', icon: '🧲', name: 'Grid snapping' };
/** The board's cell size (the room's tiles: Grid snapping's cells when its own size is left blank). */
const CELL = 48;

/** Its cell (column and row) from its middle. */
const cellOf = (i: { cx: number; cy: number }) => `${Math.floor(i.cx / CELL)},${Math.floor(i.cy / CELL)}`;

export const GRID_LESSON = lesson({
  id: 'lesson-grid', icon: '🧲', title: 'Snap to a grid', minutes: 2, level: 'Builder', topic: 'behaviours',
  about: 'The 🧲 Grid snapping behaviour: cell by cell while dragged, one per cell.',
  feature: 'behaviours', also: ['grids'],
  start: () => {
    const draggable: BehaviourUse = { id: 'draggable', settings: {} };
    const p = lessonProject('Grid', '#2a2f3d', [
      node('piece', 'Piece', { emoji: '♟️', w: 40, h: 40 }, [], { behaviours: [draggable] }),
    ], [
      { node: 'Piece', x: 3 * CELL + 4, y: 3 * CELL + 4 },
      { node: 'Piece', x: 5 * CELL + 4, y: 3 * CELL + 4 },
      { node: 'Piece', x: 7 * CELL + 4, y: 3 * CELL + 4 },
    ]);
    // (a board: the room's grid of 48 px cells, its lines shown while playing too)
    p.rooms![0].tiles = { size: CELL, cells: {}, showGrid: true };
    return p;
  },
  steps: [
    addBehaviourStep('lg-add', 'Piece', GRID,
      'Put **🧲 Grid snapping** on the ♟: tap one, **🧲 Behaviours** on its bar, **＋ Add behaviour** → **🧲 Grid snapping**.', {
        tip: 'It’s ✋ Draggable already. Grid snapping puts its middle on the middle of a cell: the room’s tile size (48 px here) unless you give one.',
      }),
    behaviourSettingStep('lg-drag', 'Piece', GRID, 'drag', true,
      'Tick **Snaps while it’s dragged (cell by cell)**: it jumps from cell to cell under the finger.',
      'I ticked **Snaps while it’s dragged**.'),
    behaviourSettingStep('lg-one', 'Piece', GRID, 'one', true,
      'Tick **One per cell**: let go on a cell another ♟ is on, and it goes back where it came from.',
      'I ticked **One per cell**.', { tip: 'It tells the piece 📨 cell taken: its chip adds that event in one tap, for a sound.' }),
    playStep('lg-play', '▶ **Play**: drag a ♟ — it moves cell by cell. Drop it on another ♟ and it slides back.',
      (g, c) => {
        const starts = (c.seen.cells ??= {}) as Record<string, string>;
        let moved = false;
        g.all('Piece').forEach((i, k) => {
          if (starts[k] === undefined) starts[k] = cellOf(i);
          else if (!i.dragging && cellOf(i) !== starts[k]) moved = true;
        });
        return moved;
      },
      (g) => { const i = g.all('Piece')[0]; if (i) i.y += CELL; },
      'I moved a ♟ down a cell for you — now drag one yourself.',
      { hints: ['Touch a ♟ and drag: it jumps a cell at a time.', 'Let go over another ♟: it slides back to where it was.'] }),
  ],
  learned: [
    '**🧲 Grid snapping** keeps a node’s middle on a cell’s middle — as it’s made, when it’s let go, or cell by cell while it’s dragged.',
    '**One per cell**: let go on a taken cell, it goes back (📨 cell taken).',
    'It works with **✋ Draggable** on the same node, whichever was put on first.',
  ],
  recap: ['Try next: **Cell size** 96 for big cells, or **Taken by** naming another node that shares the cells.'],
});
