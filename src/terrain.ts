// terrain.ts
// ------------------------------------------------------------
// ⛰ TERRAIN: a room's ground, painted. Each grid point has a HEIGHT (raised
// and lowered with a brush into hills and dips) and each cell a GROUND --
// grass, sand, dirt, rock, snow, a path, water. A 3D room draws it as land
// you walk over (up its slopes, down into its dips); a 2D room shows its
// grounds, shaded by height.
// ------------------------------------------------------------
import type { Terrain } from './types';

export const TERRAIN_CELL = 40;

/** The grounds, and their colours (GAME TUNING by eye). */
export const GROUNDS: Record<string, { label: string; colour: string }> = {
  grass: { label: '🌿 Grass', colour: '#5f9e48' },
  meadow: { label: '🌼 Meadow', colour: '#7fb455' },
  dirt: { label: '🟫 Dirt', colour: '#8b6a44' },
  path: { label: '🥾 Path', colour: '#c4ab83' },
  sand: { label: '🏖 Sand', colour: '#e2cf92' },
  rock: { label: '🪨 Rock', colour: '#8c8c88' },
  snow: { label: '❄️ Snow', colour: '#eef2f5' },
  water: { label: '💧 Water', colour: '#3d8fd6' },
  lava: { label: '🌋 Lava', colour: '#e2552b' },
};

const key = (x: number, y: number) => `${x},${y}`;

/** A grid point's height (room pixels). */
export const heightOfPoint = (t: Terrain, gx: number, gy: number) => t.h[key(gx, gy)] ?? 0;

/** The ground's height at a place (between its four grid points). */
export function terrainHeight(t: Terrain | undefined, x: number, y: number): number {
  if (!t) return 0;
  const s = t.size || TERRAIN_CELL;
  const fx = x / s, fy = y / s, gx = Math.floor(fx), gy = Math.floor(fy), u = fx - gx, v = fy - gy;
  const a = heightOfPoint(t, gx, gy), b = heightOfPoint(t, gx + 1, gy), c = heightOfPoint(t, gx, gy + 1), d = heightOfPoint(t, gx + 1, gy + 1);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

/** The ground painted at a place ('' the room's own floor). */
export function groundKind(t: Terrain | undefined, x: number, y: number): string {
  if (!t) return '';
  const s = t.size || TERRAIN_CELL;
  return t.p[key(Math.floor(x / s), Math.floor(y / s))] ?? '';
}

// ------------------------------------------------------------
// The brush
// ------------------------------------------------------------
export type TerrainBrush = 'raise' | 'lower' | 'flatten' | 'smooth' | 'paint';

/**
 * One dab of the brush at a place: raise / lower the grid points within `radius` (most in the middle), flatten them
 * toward the height under the brush's first dab (`level`), smooth them toward their neighbours, or paint the cells'
 * ground. Returns whether anything changed.
 */
export function dab(t: Terrain, brush: TerrainBrush, x: number, y: number, radius: number, strength: number, ground = 'grass', level = 0): boolean {
  const s = t.size || TERRAIN_CELL;
  let changed = false;
  if (brush === 'paint') {
    const r = radius / s;
    for (let cy = Math.floor(y / s - r); cy <= Math.floor(y / s + r); cy++) {
      for (let cx = Math.floor(x / s - r); cx <= Math.floor(x / s + r); cx++) {
        if (cx < 0 || cy < 0 || Math.hypot(cx + 0.5 - x / s, cy + 0.5 - y / s) > r + 0.5) continue;
        const k = key(cx, cy);
        if (ground ? t.p[k] !== ground : k in t.p) { if (ground) t.p[k] = ground; else delete t.p[k]; changed = true; }
      }
    }
    return changed;
  }
  const r = Math.max(s * 0.6, radius);
  const g0x = Math.floor((x - r) / s), g1x = Math.ceil((x + r) / s), g0y = Math.floor((y - r) / s), g1y = Math.ceil((y + r) / s);
  const next: [string, number][] = [];
  for (let gy = Math.max(0, g0y); gy <= g1y; gy++) {
    for (let gx = Math.max(0, g0x); gx <= g1x; gx++) {
      const d = Math.hypot(gx * s - x, gy * s - y);
      if (d > r) continue;
      const w = 0.5 + 0.5 * Math.cos((Math.PI * d) / r); // (soft edge)
      const h = heightOfPoint(t, gx, gy);
      let nh = h;
      if (brush === 'raise') nh = h + strength * w;
      else if (brush === 'lower') nh = h - strength * w;
      else if (brush === 'flatten') nh = h + (level - h) * Math.min(1, w * 0.5);
      else if (brush === 'smooth') {
        const avg = (heightOfPoint(t, gx - 1, gy) + heightOfPoint(t, gx + 1, gy) + heightOfPoint(t, gx, gy - 1) + heightOfPoint(t, gx, gy + 1)) / 4;
        nh = h + (avg - h) * Math.min(1, w * 0.6);
      }
      nh = Math.max(-200, Math.min(400, Math.round(nh * 10) / 10));
      if (nh !== h) next.push([key(gx, gy), nh]);
    }
  }
  for (const [k, v] of next) { if (Math.abs(v) < 0.05) delete t.h[k]; else t.h[k] = v; changed = true; }
  return changed;
}

/** 2D: its grounds, shaded lighter where high and darker where low (under the tiles and objects). */
export function drawTerrain2D(ctx: CanvasRenderingContext2D, t: Terrain | undefined, vx: number, vy: number, vw: number, vh: number) {
  if (!t) return;
  const s = t.size || TERRAIN_CELL;
  const x0 = Math.max(0, Math.floor(vx / s)), x1 = Math.floor((vx + vw) / s), y0 = Math.max(0, Math.floor(vy / s)), y1 = Math.floor((vy + vh) / s);
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      const g = t.p[key(cx, cy)];
      const hm = (heightOfPoint(t, cx, cy) + heightOfPoint(t, cx + 1, cy) + heightOfPoint(t, cx, cy + 1) + heightOfPoint(t, cx + 1, cy + 1)) / 4;
      if (!g && Math.abs(hm) < 0.5) continue;
      if (g) { ctx.fillStyle = GROUNDS[g]?.colour ?? '#777'; ctx.fillRect(cx * s, cy * s, s + 0.5, s + 0.5); }
      if (Math.abs(hm) >= 0.5) {
        ctx.fillStyle = hm > 0 ? `rgba(255,255,255,${Math.min(0.45, hm / 200)})` : `rgba(0,0,0,${Math.min(0.5, -hm / 120)})`;
        ctx.fillRect(cx * s, cy * s, s + 0.5, s + 0.5);
      }
    }
  }
}
