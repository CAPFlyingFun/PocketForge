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

/** Whether a box overlaps any solid tile. */
export function boxHitsSolid(layer: TileLayer | undefined, defs: Map<string, TileDef>, x: number, y: number, w: number, h: number): boolean {
  if (!layer) return false;
  const s = layer.size || TILE_SIZE, e = 0.001;
  for (let cy = Math.floor(y / s); cy <= Math.floor((y + h - e) / s); cy++) {
    for (let cx = Math.floor(x / s); cx <= Math.floor((x + w - e) / s); cx++) {
      const id = layer.cells[cellKey(cx, cy)];
      if (id && defs.get(id)?.solid) return true;
    }
  }
  return false;
}

/**
 * Move a box by dx, dy against solid tiles, a direction at a time (so it slides along a wall).
 * Returns where it ends and which ways it was stopped.
 */
export function moveAgainstTiles(layer: TileLayer | undefined, defs: Map<string, TileDef>, x: number, y: number, w: number, h: number, dx: number, dy: number) {
  const s = layer?.size || TILE_SIZE;
  let hitX = false, hitY = false;
  // (big steps in pieces under a cell, so a fast one can't pass through a thin wall)
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (s * 0.45)));
  for (let i = 0; i < steps; i++) {
    const sx = dx / steps, sy = dy / steps;
    if (sx && !hitX) {
      if (boxHitsSolid(layer, defs, x + sx, y, w, h)) {
        // (to the wall's face)
        x = sx > 0 ? Math.floor((x + sx + w) / s) * s - w - 0.001 : Math.ceil((x + sx) / s) * s + 0.001;
        if (boxHitsSolid(layer, defs, x, y, w, h)) x -= sx; // (already in: no move)
        hitX = true;
      } else x += sx;
    }
    if (sy && !hitY) {
      if (boxHitsSolid(layer, defs, x, y + sy, w, h)) {
        y = sy > 0 ? Math.floor((y + sy + h) / s) * s - h - 0.001 : Math.ceil((y + sy) / s) * s + 0.001;
        if (boxHitsSolid(layer, defs, x, y, w, h)) y -= sy;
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
      if (t.color) { ctx.fillStyle = t.color; ctx.fillRect(x, y, s + 0.5, s + 0.5); }
      const img = t.assetId ? images.get(t.assetId) : undefined;
      if (img && img.complete && img.naturalWidth) ctx.drawImage(img, x, y, s + 0.5, s + 0.5);
      else if (t.emoji) ctx.fillText(t.emoji, x + s / 2, y + s / 2 + s * 0.04);
      if (grid && t.solid) { ctx.strokeStyle = 'rgba(255,80,80,0.6)'; ctx.lineWidth = 1; ctx.strokeRect(x + 1, y + 1, s - 2, s - 2); }
    }
  }
  ctx.restore();
}

/** The project's tiles by id. */
export const tileDefs = (list: TileDef[] | undefined) => new Map((list ?? []).map((t) => [t.id, t]));
