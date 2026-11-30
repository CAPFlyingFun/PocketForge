// grids.ts
// ------------------------------------------------------------
// 🔲 GRIDS: a board of cells that pieces sit on. Any object can be a BOARD
// (its 🔲 Grid card: columns, rows, cell size, and which cells are open,
// locked or not there at all) and any object can be a PIECE on one, with a
// 🧩 shape -- a 1×1, an L, anything. A piece keeps all of its own events,
// variables and art, so a grid is a bag, a farm plot, a shelf, a match-3
// board or a puzzle tray, not one game's inventory.
//
// The game (runtime.ts) does the rest with this: dragging a piece with a
// green / red preview, snapping it to cells, swapping with the piece it lands
// on, sliding it home when it can't go there, and the events and blocks.
//
// A board's cells as text, like a shape's: rows split by "/" --
//   X  open      L  locked (can be unlocked)      .  not there
// "XXX/XLX/X.X" is three rows of three, the middle one locked, one missing.
// ------------------------------------------------------------
import type { GridDef } from './types';
import type { Shape } from './shapes';

export type CellState = 'open' | 'locked' | 'none';
/** What a piece knows of the board it sits on. */
export interface PieceSpot<P extends GridPiece = any> { board: GridBoard<P>; col: number; row: number; shape: Shape }
/** A piece: anything with a spot on a grid (the game's instances). */
export interface GridPiece { onGrid: { col: number; row: number; shape: Shape } | null; alive: boolean }

/** One board's cells and the pieces on it (P: the game's instance). */
export class GridBoard<P extends GridPiece> {
  /** The instance that is this board (the game sets it). */
  owner: any = null;
  readonly cols: number;
  readonly rows: number;
  readonly cell: number;
  readonly gap: number;
  private states: CellState[];
  readonly pieces = new Set<P>();

  constructor(readonly def: GridDef) {
    this.cols = Math.max(1, Math.min(60, Math.round(def.cols || 1)));
    this.rows = Math.max(1, Math.min(60, Math.round(def.rows || 1)));
    this.cell = Math.max(4, def.cell || 48);
    this.gap = Math.max(0, Math.min(this.cell / 3, def.gap ?? 4));
    this.states = gridCells(def, this.cols, this.rows);
  }

  inside(c: number, r: number) { return c >= 0 && r >= 0 && c < this.cols && r < this.rows; }
  stateAt(c: number, r: number): CellState { return this.inside(c, r) ? this.states[r * this.cols + c] : 'none'; }
  setState(c: number, r: number, s: CellState) { if (this.inside(c, r)) this.states[r * this.cols + c] = s; }
  /** Its cells as text again ("XXX/XLX/X.X"), for a save. */
  get cellsText() {
    const rows: string[] = [];
    for (let r = 0; r < this.rows; r++) { let t = ''; for (let c = 0; c < this.cols; c++) t += { open: 'X', locked: 'L', none: '.' }[this.stateAt(c, r)]; rows.push(t); }
    return rows.join('/');
  }
  set cellsText(t: string) { this.states = gridCells({ ...this.def, cells: t }, this.cols, this.rows); }
  /** How many cells are open (and how many locked). */
  count(state: CellState = 'open') { return this.states.filter((s) => s === state).length; }

  /** The piece on a cell (null: none). */
  pieceAt(c: number, r: number): P | null {
    for (const p of this.pieces) {
      const g = p.onGrid;
      if (!p.alive || !g) continue;
      for (const k of g.shape.cells) if (g.col + k.x === c && g.row + k.y === r) return p;
    }
    return null;
  }
  /** The pieces a shape would cover at (col, row), besides those left out. */
  piecesUnder(shape: Shape, col: number, row: number, leaveOut: P[] = []): Set<P> {
    const out = new Set<P>();
    for (const k of shape.cells) { const p = this.pieceAt(col + k.x, row + k.y); if (p && !leaveOut.includes(p)) out.add(p); }
    return out;
  }
  /** Whether a shape fits at (col, row): every cell open and free (the pieces left out don't count). */
  fits(shape: Shape, col: number, row: number, leaveOut: P[] = []): boolean {
    if (!shape.cells.length) return false;
    for (const k of shape.cells) {
      if (this.stateAt(col + k.x, row + k.y) !== 'open') return false;
      const p = this.pieceAt(col + k.x, row + k.y);
      if (p && !leaveOut.includes(p)) return false;
    }
    return true;
  }
  /** Whether a shape's cells are all on open cells, whatever is on them (for a swap or a merge onto a piece). */
  onOpen(shape: Shape, col: number, row: number) {
    return shape.cells.length > 0 && shape.cells.every((k) => this.stateAt(col + k.x, row + k.y) === 'open');
  }
  /** A place a shape fits: the first, reading row by row, or a random one. */
  freeSpot(shape: Shape, random = false, leaveOut: P[] = []): { col: number; row: number } | null {
    const spots: { col: number; row: number }[] = [];
    for (let r = 0; r <= this.rows - shape.h; r++) for (let c = 0; c <= this.cols - shape.w; c++) {
      if (this.fits(shape, c, r, leaveOut)) { if (!random) return { col: c, row: r }; spots.push({ col: c, row: r }); }
    }
    return spots.length ? spots[Math.floor(Math.random() * spots.length)] : null;
  }
  /** The cell under a point, its board's top left at (ox, oy) (any cell of the rectangle, there or not). */
  cellUnder(px: number, py: number, ox: number, oy: number): { col: number; row: number } | null {
    const c = Math.floor((px - ox) / this.cell), r = Math.floor((py - oy) / this.cell);
    return this.inside(c, r) ? { col: c, row: r } : null;
  }

  /**
   * The pieces touching a piece, side by side (sharing an edge, not just a corner): each one, the sides of `of` it
   * touches ('left', 'right', 'up', 'down') and how many cell edges they share.
   */
  neighbours(of: P): { piece: P; sides: string[]; edges: number }[] {
    const g = of.onGrid;
    if (!g) return [];
    const found = new Map<P, { sides: Set<string>; edges: number }>();
    const steps: [number, number, string][] = [[-1, 0, 'left'], [1, 0, 'right'], [0, -1, 'up'], [0, 1, 'down']];
    for (const k of g.shape.cells) for (const [dx, dy, side] of steps) {
      const p = this.pieceAt(g.col + k.x + dx, g.row + k.y + dy);
      if (!p || p === of) continue;
      const f = found.get(p) ?? { sides: new Set<string>(), edges: 0 };
      f.sides.add(side); f.edges++;
      found.set(p, f);
    }
    return [...found].map(([piece, f]) => ({ piece, sides: [...f.sides], edges: f.edges }));
  }
}

/** A board's cells from its text (left out: all open), filled to its size. */
export function gridCells(def: GridDef, cols: number, rows: number): CellState[] {
  const out: CellState[] = new Array(cols * rows).fill('open');
  if (!def.cells) return out;
  const lines = String(def.cells).split(/[/\n|]/);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const ch = lines[r]?.[c];
    out[r * cols + c] = ch === undefined ? 'none' : ch === 'L' || ch === 'l' ? 'locked' : '. 0_-'.includes(ch) ? 'none' : 'open';
  }
  return out;
}
