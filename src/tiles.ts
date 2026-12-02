// tiles.ts
// ------------------------------------------------------------
// 🧱 TILES: a room's floors and walls painted on a grid of cells (GameMaker's
// tile layers), each cell one of the project's tiles -- an emoji, a colour or
// an image -- drawn under the objects. A SOLID tile stops an object set to
// "Stops at solid tiles": it slides along walls and lands on floors.
// ------------------------------------------------------------
import type { TileDef, TileLayer } from './types';

export const TILE_SIZE = 40;
export const cellKey = (cx: number, cy: number) => `${cx},${cy}`;

/** The tile at a place in the room (its def), or undefined. */
export function tileAt(layer: TileLayer | undefined, defs: Map<string, TileDef>, x: number, y: number): TileDef | undefined {
  if (!layer) return undefined;
  const s = layer.size || TILE_SIZE;
  const id = layer.cells[cellKey(Math.floor(x / s), Math.floor(y / s))];
  return id ? defs.get(id) : undefined;
}

/** Which tiles stop it (2D: every solid one; a 3D room: one whose top is over its feet by more than a step). */
export type Blocks = (t: TileDef, cx: number, cy: number) => boolean;
const SOLID: Blocks = (t) => !!t.solid && !t.ramp;

/** Whether a box overlaps any tile that stops it. */
export function boxHitsSolid(layer: TileLayer | undefined, defs: Map<string, TileDef>, x: number, y: number, w: number, h: number, blocks: Blocks = SOLID): boolean {
  if (!layer) return false;
  const s = layer.size || TILE_SIZE, e = 0.001;
  for (let cy = Math.floor(y / s); cy <= Math.floor((y + h - e) / s); cy++) {
    for (let cx = Math.floor(x / s); cx <= Math.floor((x + w - e) / s); cx++) {
      const id = layer.cells[cellKey(cx, cy)];
      const t = id ? defs.get(id) : undefined;
      if (t && blocks(t, cx, cy)) return true;
    }
  }
  return false;
}

/**
 * Move a box by dx, dy against solid tiles, a direction at a time (so it slides along a wall).
 * Returns where it ends and which ways it was stopped.
 */
export function moveAgainstTiles(layer: TileLayer | undefined, defs: Map<string, TileDef>, x: number, y: number, w: number, h: number, dx: number, dy: number, blocks: Blocks = SOLID) {
  const s = layer?.size || TILE_SIZE;
  let hitX = false, hitY = false;
  // (big steps in pieces under a cell, so a fast one can't pass through a thin wall)
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (s * 0.45)));
  for (let i = 0; i < steps; i++) {
    const sx = dx / steps, sy = dy / steps;
    if (sx && !hitX) {
      if (boxHitsSolid(layer, defs, x + sx, y, w, h, blocks)) {
        // (to the wall's face, exactly: a box's far edges are open (boxHitsSolid), so it touches without being in it --
        // set 0.001 short, a hero exactly a cell tall stood 0.001 into the platform over a one-cell gap, which then
        // stopped it as a wall: found playtesting)
        x = sx > 0 ? Math.floor((x + sx + w) / s) * s - w : Math.ceil((x + sx) / s) * s;
        if (boxHitsSolid(layer, defs, x, y, w, h, blocks)) x -= sx; // (already in: no move)
        hitX = true;
      } else x += sx;
    }
    if (sy && !hitY) {
      if (boxHitsSolid(layer, defs, x, y + sy, w, h, blocks)) {
        y = sy > 0 ? Math.floor((y + sy + h) / s) * s - h : Math.ceil((y + sy) / s) * s;
        if (boxHitsSolid(layer, defs, x, y, w, h, blocks)) y -= sy;
        hitY = true;
      } else y += sy;
    }
  }
  return { x, y, hitX, hitY };
}

/** Draw the cells the view shows (an image's picture, an emoji, or a colour). */
export function drawTiles(ctx: CanvasRenderingContext2D, layer: TileLayer | undefined, defs: Map<string, TileDef>, images: Map<string, HTMLImageElement>, vx: number, vy: number, vw: number, vh: number, grid = false) {
  if (!layer) return;
  const s = layer.size || TILE_SIZE;
  const x0 = Math.floor(vx / s), x1 = Math.floor((vx + vw) / s), y0 = Math.floor(vy / s), y1 = Math.floor((vy + vh) / s);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${s * 0.86}px system-ui, "Apple Color Emoji", sans-serif`;
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      const id = layer.cells[cellKey(cx, cy)];
      if (!id) continue;
      const t = defs.get(id);
      if (!t) continue;
      const x = cx * s, y = cy * s;
      if (t.color && t.shape) { ctx.fillStyle = t.color; shapePath(ctx, t.shape, x, y, s); ctx.fill(); }
      else if (t.color) { ctx.fillStyle = t.color; ctx.fillRect(x, y, s + 0.5, s + 0.5); }
      const img = t.assetId ? images.get(t.assetId) : undefined;
      if (img && img.complete && img.naturalWidth) ctx.drawImage(img, x, y, s + 0.5, s + 0.5);
      else if (t.emoji) ctx.fillText(t.emoji, x + s / 2, y + s / 2 + s * 0.04);
      if (grid && t.solid) { ctx.strokeStyle = 'rgba(255,80,80,0.6)'; ctx.lineWidth = 1; ctx.strokeRect(x + 1, y + 1, s - 2, s - 2); }
    }
  }
  ctx.restore();
}

/** 🧊 How tall a tile stands, in cells: a solid one its height (1), a ramp its high end, the rest 0. */
export const tileHeight = (t: TileDef | undefined, wall = 1): number => (!t ? 0 : t.ramp ? (t.height ?? 1) : t.solid ? (t.height ?? wall) : (t.height ?? 0));

/**
 * 🧊 The ground's height at a place (room pixels up from the floor): a tile's top, a ramp's slope where it's stood on.
 * A ramp rises toward its `ramp` side: 'right' (+x), 'left', 'down' (+y, toward the camera's side as made), 'up'.
 */
export function groundAt(layer: TileLayer | undefined, defs: Map<string, TileDef>, x: number, y: number, wall = 1): number {
  if (!layer) return 0;
  const s = layer.size || TILE_SIZE;
  const cx = Math.floor(x / s), cy = Math.floor(y / s);
  const id = layer.cells[cellKey(cx, cy)];
  const t = id ? defs.get(id) : undefined;
  if (!t) return 0;
  const top = tileHeight(t, wall) * s;
  if (!t.ramp) return top;
  const fx = x / s - cx, fy = y / s - cy;
  const k = t.ramp === 'right' ? fx : t.ramp === 'left' ? 1 - fx : t.ramp === 'down' ? fy : 1 - fy;
  return top * Math.max(0, Math.min(1, k));
}

/** The project's tiles by id. */
export const tileDefs = (list: TileDef[] | undefined) => new Map((list ?? []).map((t) => [t.id, t]));

/** ◆ A tile's shape, inside its cell (a little in from its edges). */
export function shapePath(ctx: CanvasRenderingContext2D, shape: NonNullable<TileDef['shape']>, x: number, y: number, s: number) {
  const m = s * 0.08, cx = x + s / 2, cy = y + s / 2, r = s / 2 - m;
  ctx.beginPath();
  if (shape === 'circle') ctx.arc(cx, cy, r, 0, Math.PI * 2);
  else if (shape === 'diamond') { ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy); ctx.closePath(); }
  else if (shape === 'hex') { for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i; const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); } ctx.closePath(); }
  else { const q = s * 0.18; ctx.roundRect ? ctx.roundRect(x + m, y + m, s - 2 * m, s - 2 * m, q) : ctx.rect(x + m, y + m, s - 2 * m, s - 2 * m); }
}

/** ▦ The grid's lines over a part of the room. */
export function drawGridLines(ctx: CanvasRenderingContext2D, s: number, x0: number, y0: number, w: number, h: number, colour = 'rgba(255,255,255,0.18)') {
  ctx.save();
  ctx.strokeStyle = colour; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = Math.floor(x0 / s) * s; x <= x0 + w; x += s) { ctx.moveTo(x, y0); ctx.lineTo(x, y0 + h); }
  for (let y = Math.floor(y0 / s) * s; y <= y0 + h; y += s) { ctx.moveTo(x0, y); ctx.lineTo(x0 + w, y); }
  ctx.stroke();
  ctx.restore();
}

// ---------- ▦ SHAPES TO CELLS (the Tiles tool's box, circle, polygon and fill) ----------
/** The cells (col, row) whose middles are inside a box from one corner to the other. */
export function cellsInBox(s: number, ax: number, ay: number, bx: number, by: number): [number, number][] {
  const out: [number, number][] = [];
  const c0 = Math.round(Math.min(ax, bx) / s), c1 = Math.round(Math.max(ax, bx) / s) - 1, r0 = Math.round(Math.min(ay, by) / s), r1 = Math.round(Math.max(ay, by) / s) - 1;
  for (let r = Math.max(0, r0); r <= r1; r++) for (let c = Math.max(0, c0); c <= c1; c++) out.push([c, r]);
  return out;
}
/** The cells whose middles are inside an oval filling a box. */
export function cellsInCircle(s: number, ax: number, ay: number, bx: number, by: number): [number, number][] {
  const mx = (ax + bx) / 2, my = (ay + by) / 2, rx = Math.abs(bx - ax) / 2, ry = Math.abs(by - ay) / 2;
  if (rx < 1 || ry < 1) return [];
  return cellsInBox(s, mx - rx, my - ry, mx + rx, my + ry).filter(([c, r]) => {
    const dx = ((c + 0.5) * s - mx) / rx, dy = ((r + 0.5) * s - my) / ry;
    return dx * dx + dy * dy <= 1;
  });
}
/** The cells whose middles are inside a polygon (its points in room pixels). */
export function cellsInPolygon(s: number, pts: { x: number; y: number }[]): [number, number][] {
  if (pts.length < 3) return [];
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const inside = (x: number, y: number) => {
    let on = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i], b = pts[j];
      if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) on = !on;
    }
    return on;
  };
  const out: [number, number][] = [];
  for (let r = Math.max(0, Math.floor(Math.min(...ys) / s)); r <= Math.floor(Math.max(...ys) / s); r++)
    for (let c = Math.max(0, Math.floor(Math.min(...xs) / s)); c <= Math.floor(Math.max(...xs) / s); c++)
      if (inside((c + 0.5) * s, (r + 0.5) * s)) out.push([c, r]);
  return out;
}
/** The cells joined to one (4 ways) that hold the same tile (or none), within the room's cells. */
export function floodCells(layer: TileLayer, c0: number, r0: number, cols: number, rows: number, most = 20000): [number, number][] {
  const want = layer.cells[cellKey(c0, r0)] ?? '';
  const seen = new Set<string>(), out: [number, number][] = [], q: [number, number][] = [[c0, r0]];
  while (q.length && out.length < most) {
    const [c, r] = q.pop()!;
    const k = cellKey(c, r);
    if (c < 0 || r < 0 || c >= cols || r >= rows || seen.has(k) || (layer.cells[k] ?? '') !== want) continue;
    seen.add(k); out.push([c, r]);
    q.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]);
  }
  return out;
}

// ---------- 🧭 PATH-FINDING (A*) over a room's tiles ----------
/**
 * The cheapest way from one cell to another (both included), or null: solid tiles are walls, a tile's `cost` makes
 * it dearer (1 as usual), 8 ways (no cutting a wall's corner) or 4. Within the room's cells (cols × rows).
 */
export function findPath(layer: TileLayer | undefined, defs: Map<string, TileDef>, from: [number, number], to: [number, number], cols: number, rows: number, eight = true, blocked?: (c: number, r: number) => boolean): [number, number][] | null {
  const cells = layer?.cells ?? {};
  const costAt = (c: number, r: number): number => {
    if (c < 0 || r < 0 || c >= cols || r >= rows) return Infinity;
    if (blocked?.(c, r)) return Infinity;
    const id = cells[cellKey(c, r)];
    const t = id ? defs.get(id) : undefined;
    if (t?.solid && !t.ramp) return Infinity;
    return Math.max(0.1, t?.cost ?? 1);
  };
  const [tc, tr] = to;
  if (!isFinite(costAt(tc, tr)) || !isFinite(costAt(from[0], from[1]))) return null;
  const idx = (c: number, r: number) => r * cols + c;
  const g = new Map<number, number>(), came = new Map<number, number>();
  // (a small binary heap of [f, index])
  const heap: [number, number][] = [];
  const push = (f: number, i: number) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let k = 0; for (;;) { const a = 2 * k + 1, b = a + 1; let m = k; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const hEst = (c: number, r: number) => { const dx = Math.abs(c - tc), dy = Math.abs(r - tr); return eight ? Math.max(dx, dy) + 0.4142 * Math.min(dx, dy) : dx + dy; };
  const start = idx(from[0], from[1]), goal = idx(tc, tr);
  g.set(start, 0); push(hEst(from[0], from[1]), start);
  const ways = eight ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let tries = 0;
  while (heap.length && tries++ < 60000) {
    const [, i] = pop();
    if (i === goal) break;
    const c = i % cols, r = Math.floor(i / cols), gi = g.get(i)!;
    for (const [dc, dr] of ways) {
      const nc = c + dc, nr = r + dr, step = costAt(nc, nr);
      if (!isFinite(step)) continue;
      if (dc && dr && (!isFinite(costAt(c + dc, r)) || !isFinite(costAt(c, r + dr)))) continue;
      const ng = gi + step * (dc && dr ? 1.4142 : 1), ni = idx(nc, nr);
      if (ng < (g.get(ni) ?? Infinity)) { g.set(ni, ng); came.set(ni, i); push(ng + hEst(nc, nr), ni); }
    }
  }
  if (!g.has(goal)) return null;
  const out: [number, number][] = [];
  for (let i: number | undefined = goal; i !== undefined; i = came.get(i)) out.push([i % cols, Math.floor(i / cols)]);
  return out.reverse();
}
