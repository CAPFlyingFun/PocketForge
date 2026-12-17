// behaviours/diggableGen.ts
// ------------------------------------------------------------
// ⛏ The PURE half of 🪏 Diggable world: a seeded procedural generator and the world's rules (dig, hardness, falling
// dirt, merged solid rectangles). It is kept as a JavaScript SOURCE STRING (DIG_LIB) because the behaviour's events
// are code that runs inside the game, where nothing can be imported: the behaviour pastes the same text into its
// "When created" event, and the tests (and any tool) get the very same functions back from `new Function`.
//
// Materials (numbers in the grid):   0 air (sky / tunnel)   1 grass (topsoil)   2 dirt   3 stone   4 ore   5 bedrock
// Bedrock (the bottom row) can never be dug. Stone can be dug only with canDigStone. Cells are cols x rows, row 0 on top.
// ------------------------------------------------------------

export const MATERIALS = ['air', 'grass', 'dirt', 'stone', 'ore', 'bedrock'] as const;
export type MaterialName = (typeof MATERIALS)[number];

export interface GenOptions {
  cols: number; rows: number; seed: number;
  /** Fraction of the rows that are sky (0..0.9). */
  surfaceHeight: number;
  caveAmount: number; caveSize: number; oreAmount: number; rockAmount: number; layers: boolean;
}
export interface WorldOptions extends GenOptions {
  size: number; shape: 'square' | 'round';
  /** Seconds to dig one dirt cell (stone takes 3x, ore 2x). */
  digSpeed: number; digRadius: number; canDigStone: boolean; fallingDirt: boolean;
}
export interface DugCell { c: number; r: number; m: number }
export interface Rect { c: number; r: number; w: number; h: number }
export interface Generated { cols: number; rows: number; seed: number; cells: Uint8Array; heights: number[] }
export interface DigResult { dug: DugCell[]; blocked: boolean; progress: number }
export interface DigWorld {
  cols: number; rows: number; size: number; shape: string; seed: number;
  cells: Uint8Array; heights: number[];
  ox: number; oy: number; version: number; digCount: number; oreCount: number;
  opts: WorldOptions;
  cell(c: number, r: number): number;
  solidAt(x: number, y: number): boolean;
  cellOf(x: number, y: number): { c: number; r: number } | null;
  canDig(m: number): boolean;
  need(m: number): number;
  dig(c: number, r: number, radius?: number): DugCell[];
  work(c: number, r: number, dt: number): DigResult;
  fall(): number;
  rects(): Rect[];
  reset(seed?: number): void;
}

export const DIG_LIB = String.raw`
function dwRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function dwClamp(v, lo, hi) { v = Number(v); if (!(v === v)) v = lo; return Math.max(lo, Math.min(hi, v)); }
function dwSeedOf(seed) {
  const s = Math.floor(Number(seed) || 0);
  return s > 0 ? s : 1 + Math.floor(Math.random() * 2147483646);
}
function dwGenerate(o) {
  const cols = Math.round(dwClamp(o.cols, 4, 200)), rows = Math.round(dwClamp(o.rows, 4, 200));
  const seed = dwSeedOf(o.seed), rng = dwRng(seed);
  const surf = dwClamp(o.surfaceHeight, 0, 0.9), caveAmount = dwClamp(o.caveAmount, 0, 1), caveSize = Math.round(dwClamp(o.caveSize, 0, 6));
  const oreAmount = dwClamp(o.oreAmount, 0, 1), rockAmount = dwClamp(o.rockAmount, 0, 1), layers = o.layers !== false;
  const cells = new Uint8Array(cols * rows);
  const base = Math.max(0, Math.min(rows - 2, Math.round(rows * surf)));
  // surface: smooth hills (cosine-blended random points every 6 columns), +-2 cells
  const knots = [];
  for (let i = 0; i <= Math.ceil(cols / 6) + 1; i++) knots.push(rng());
  const heights = [];
  for (let c = 0; c < cols; c++) {
    const x = c / 6, i = Math.floor(x), f = x - i, u = (1 - Math.cos(f * Math.PI)) / 2;
    const n = knots[i] * (1 - u) + knots[i + 1] * u;
    heights.push(Math.max(0, Math.min(rows - 2, base + Math.round((n - 0.5) * 4))));
  }
  // layers: grass, then dirt, then stone (the border between dirt and stone is a little ragged)
  const dirtDepth = Math.max(2, Math.round((rows - base) * 0.4));
  const jag = [];
  for (let c = 0; c < cols; c++) jag.push(Math.round((rng() - 0.5) * 3));
  for (let c = 0; c < cols; c++) for (let r = heights[c]; r < rows; r++) {
    const d = r - heights[c];
    let m = 2;
    if (layers) m = d === 0 ? 1 : (d < dirtDepth + jag[c] ? 2 : 3);
    cells[r * cols + c] = m;
  }
  // rock: blobs of stone inside the dirt
  const blobs = Math.floor(cols * rows * rockAmount * 0.03);
  for (let b = 0; b < blobs; b++) {
    const bc = Math.floor(rng() * cols), br = Math.floor(rng() * rows), rad = 1 + Math.floor(rng() * 2);
    for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) {
      const c = bc + dc, r = br + dr;
      if (c < 0 || r < 0 || c >= cols || r >= rows || dc * dc + dr * dr > rad * rad + 0.5) continue;
      const i = r * cols + c;
      if (cells[i] === 2 && r >= heights[c] + 1) cells[i] = 3;
    }
  }
  // caves: random speckle (caveAmount), then cellular smoothing (caveSize passes) makes it into rooms and tunnels
  let cave = new Uint8Array(cols * rows);
  const inGround = (c, r) => r >= heights[c] + 2 && r < rows - 1;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (inGround(c, r) && rng() < (caveAmount > 0 ? 0.3 + caveAmount * 0.2 : 0)) cave[r * cols + c] = 1;
  for (let p = 0; p < caveSize; p++) {
    const next = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (!inGround(c, r)) continue;
      let n = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const cc = c + dc, rr = r + dr;
        if (cc >= 0 && rr >= 0 && cc < cols && rr < rows && cave[rr * cols + cc]) n++;
      }
      const was = cave[r * cols + c];
      next[r * cols + c] = n >= 5 ? 1 : (n <= 2 ? 0 : was);
    }
    cave = next;
  }
  for (let i = 0; i < cave.length; i++) if (cave[i]) cells[i] = 0;
  // ore: veins in the ground below the first few rows, more of it deeper
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c;
    if (r < heights[c] + 3 || (cells[i] !== 2 && cells[i] !== 3)) continue;
    const deep = 0.4 + 0.6 * (r - heights[c]) / Math.max(1, rows - heights[c]);
    if (rng() < oreAmount * 0.05 * deep) {
      cells[i] = 4;
      const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dc, dr] of nb) {
        const cc = c + dc, rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= cols || rr >= rows - 1) continue;
        const j = rr * cols + cc;
        if ((cells[j] === 2 || cells[j] === 3) && rng() < 0.35) cells[j] = 4;
      }
    }
  }
  for (let c = 0; c < cols; c++) cells[(rows - 1) * cols + c] = 5;
  return { cols: cols, rows: rows, seed: seed, cells: cells, heights: heights };
}
function dwCreateWorld(o) {
  const w = {};
  const HARD = [0, 1, 1, 3, 2, 0];
  w.opts = o;
  w.size = dwClamp(o.size, 4, 128);
  w.shape = o.shape === 'round' ? 'round' : 'square';
  w.ox = 0; w.oy = 0; w.version = 0; w.digCount = 0; w.oreCount = 0;
  const dirty = {};
  let curIdx = -1, prog = 0;
  w.reset = function (seed) {
    const g = dwGenerate({
      cols: o.cols, rows: o.rows, seed: seed === undefined ? o.seed : seed, surfaceHeight: o.surfaceHeight,
      caveAmount: o.caveAmount, caveSize: o.caveSize, oreAmount: o.oreAmount, rockAmount: o.rockAmount, layers: o.layers,
    });
    w.cols = g.cols; w.rows = g.rows; w.seed = g.seed; w.cells = g.cells; w.heights = g.heights;
    w.digCount = 0; w.oreCount = 0; w.version++;
    curIdx = -1; prog = 0;
    for (const k in dirty) delete dirty[k];
  };
  w.cell = function (c, r) { return c < 0 || r < 0 || c >= w.cols || r >= w.rows ? -1 : w.cells[r * w.cols + c]; };
  w.solidAt = function (x, y) {
    const c = Math.floor((x - w.ox) / w.size), r = Math.floor((y - w.oy) / w.size);
    const m = w.cell(c, r);
    return m > 0;
  };
  w.cellOf = function (x, y) {
    const c = Math.floor((x - w.ox) / w.size), r = Math.floor((y - w.oy) / w.size);
    return c < 0 || r < 0 || c >= w.cols || r >= w.rows ? null : { c: c, r: r };
  };
  w.canDig = function (m) { return m > 0 && m !== 5 && (m !== 3 || !!o.canDigStone); };
  w.need = function (m) { return Math.max(0.01, Number(o.digSpeed) || 0) * (HARD[m] || 1); };
  w.dig = function (c, r, radius) {
    const rad = Math.max(1, Math.round(radius === undefined ? o.digRadius : radius));
    const out = [];
    const reach = rad - 1, lim = 2 * reach * reach;
    for (let dr = -reach; dr <= reach; dr++) for (let dc = -reach; dc <= reach; dc++) {
      if (dc * dc + dr * dr > lim) continue;
      const cc = c + dc, rr = r + dr, m = w.cell(cc, rr);
      if (!w.canDig(m)) continue;
      w.cells[rr * w.cols + cc] = 0;
      out.push({ c: cc, r: rr, m: m });
      w.digCount++;
      if (m === 4) w.oreCount++;
      dirty[cc] = 1;
    }
    if (out.length) w.version++;
    return out;
  };
  w.work = function (c, r, dt) {
    const m = w.cell(c, r);
    if (!w.canDig(m)) { curIdx = -1; prog = 0; return { dug: [], blocked: true, progress: 0 }; }
    const idx = r * w.cols + c;
    if (idx !== curIdx) { curIdx = idx; prog = 0; }
    prog += Math.max(0, dt);
    const need = w.need(m);
    if (prog >= need) { curIdx = -1; prog = 0; return { dug: w.dig(c, r), blocked: false, progress: 1 }; }
    return { dug: [], blocked: false, progress: prog / need };
  };
  // falling dirt: only columns something was dug out of are looked at; each loose cell drops ONE cell a call
  w.fall = function () {
    let moved = 0;
    for (const k in dirty) {
      const c = Number(k);
      let any = false;
      for (let r = w.rows - 2; r >= 0; r--) {
        const i = r * w.cols + c, m = w.cells[i];
        if ((m === 1 || m === 2) && w.cells[i + w.cols] === 0) { w.cells[i + w.cols] = m; w.cells[i] = 0; moved++; any = true; }
      }
      if (!any) delete dirty[k];
    }
    if (moved) w.version++;
    return moved;
  };
  // the solid cells as few rectangles as possible: runs along each row, then runs of equal width stacked down
  w.rects = function () {
    const out = [], open = {};
    for (let r = 0; r <= w.rows; r++) {
      const now = {};
      if (r < w.rows) {
        let c = 0;
        while (c < w.cols) {
          if (w.cells[r * w.cols + c] === 0) { c++; continue; }
          const s = c;
          while (c < w.cols && w.cells[r * w.cols + c] !== 0) c++;
          const key = s + ':' + (c - s);
          if (open[key]) { open[key].h++; now[key] = open[key]; delete open[key]; }
          else now[key] = { c: s, r: r, w: c - s, h: 1 };
        }
      }
      for (const k in open) out.push(open[k]);
      for (const k in open) delete open[k];
      for (const k in now) open[k] = now[k];
    }
    return out;
  };
  w.reset(o.seed);
  return w;
}
`;

const lib = new Function(`${DIG_LIB}\nreturn { generate: dwGenerate, createWorld: dwCreateWorld, rng: dwRng };`)() as {
  generate: (o: Partial<GenOptions>) => Generated;
  createWorld: (o: WorldOptions) => DigWorld;
  rng: (seed: number) => () => number;
};

/** Generate a world's grid (seeded: the same seed and settings always give the same grid; seed 0 picks a random one). */
export const generate = lib.generate;
/** A whole world (grid + digging + falling dirt + merged solid rectangles), no game needed. */
export const createWorld = lib.createWorld;
/** The seeded random numbers the generator uses (mulberry32). */
export const seededRng = lib.rng;
