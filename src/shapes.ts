// shapes.ts
// ------------------------------------------------------------
// 🧩 SHAPES: a footprint of cells -- a 1×1 block, a 1×2 bar, an L, a T, or
// anything drawn. A shape is TEXT, so it fits anywhere a value does (a
// variable, a 📋 list, a 🎲 random table):
//
//   "XX/X."      rows split by "/":  X a filled cell, "." an empty one
//                    XX
//                    X.          (an L, 2 wide and 2 tall)
//
// Or the NAME of a shape (the Game tab's 🧩 Shapes, or a starter one below).
// Grids (grids.ts) place shapes on boards; Draw shows them.
//
//   game.shape("L")            -> { text, w, h, cells: [{ x, y }…], count }
//   game.turnShape(s, 1)       -> turned a quarter clockwise (-1 back, 2 half)
//   game.flipShape(s, "x")     -> mirrored left-right ("y": upside down)
// ------------------------------------------------------------

export interface Cell { x: number; y: number }
export interface Shape {
  /** Its text, "XX/X.", trimmed to its cells. */
  text: string;
  w: number;
  h: number;
  /** Its filled cells, top row first, left to right. */
  cells: Cell[];
  count: number;
}

/** Starter shapes, by name (a game's own of the same name come first). */
export const STARTER_SHAPES: Record<string, string> = {
  '1x1': 'X',
  '1x2': 'X/X',
  '2x1': 'XX',
  '1x3': 'X/X/X',
  '3x1': 'XXX',
  '2x2': 'XX/XX',
  '3x2': 'XXX/XXX',
  '2x3': 'XX/XX/XX',
  L: 'X./X./XX',
  J: '.X/.X/XX',
  'small L': 'X./XX',
  T: 'XXX/.X.',
  S: '.XX/XX.',
  Z: 'XX./.XX',
  'big L': 'X../X../XXX',
  plus: '.X./XXX/.X.',
  'L 3x2': 'XXX/X..',
};

/** Cells from text ("XX/X."), any character but '.', ' ', '0' and '_' filled. */
function cellsOf(text: string): Cell[] {
  const out: Cell[] = [];
  String(text).split(/[/\n|]/).forEach((row, y) => {
    [...row].forEach((ch, x) => { if (!'. 0_-'.includes(ch)) out.push({ x, y }); });
  });
  return out;
}

/** A shape from its cells: moved to start at 0,0 and its text worked out. */
export function shapeFrom(cells: Cell[]): Shape {
  if (!cells.length) return { text: '', w: 0, h: 0, cells: [], count: 0 };
  const minX = Math.min(...cells.map((c) => c.x)), minY = Math.min(...cells.map((c) => c.y));
  const moved = cells.map((c) => ({ x: c.x - minX, y: c.y - minY }));
  const w = Math.max(...moved.map((c) => c.x)) + 1, h = Math.max(...moved.map((c) => c.y)) + 1;
  const rows: string[] = [];
  for (let y = 0; y < h; y++) {
    let r = '';
    for (let x = 0; x < w; x++) r += moved.some((c) => c.x === x && c.y === y) ? 'X' : '.';
    rows.push(r);
  }
  // (cells in reading order, no doubles)
  const seen = new Set<string>(), sorted: Cell[] = [];
  for (const c of moved.sort((a, b) => a.y - b.y || a.x - b.x)) { const k = `${c.x},${c.y}`; if (!seen.has(k)) { seen.add(k); sorted.push(c); } }
  return { text: rows.join('/'), w, h, cells: sorted, count: sorted.length };
}

/** A shape from text, a name (`named` first, then the starters), or a shape. */
export function toShape(s: unknown, named?: (name: string) => string | undefined): Shape {
  if (s && typeof s === 'object' && Array.isArray((s as Shape).cells)) return s as Shape;
  const t = String(s ?? '').trim();
  const text = named?.(t) ?? STARTER_SHAPES[t] ?? t;
  return shapeFrom(cellsOf(text));
}

/** Turned a quarter clockwise `turns` times (negative: the other way). */
export function turnShape(s: Shape, turns = 1): Shape {
  const q = (((Math.round(turns) % 4) + 4) % 4);
  let cells = s.cells;
  for (let i = 0; i < q; i++) cells = cells.map((c) => ({ x: -c.y, y: c.x }));
  return shapeFrom(cells);
}

/** Mirrored: 'x' left-right, 'y' upside down. */
export function flipShape(s: Shape, axis: 'x' | 'y' = 'x'): Shape {
  return shapeFrom(s.cells.map((c) => (axis === 'y' ? { x: c.x, y: -c.y } : { x: -c.x, y: c.y })));
}

/** Whether a shape has a cell at (x, y). */
export function hasCell(s: Shape, x: number, y: number) { return s.cells.some((c) => c.x === x && c.y === y); }
