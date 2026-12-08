// placement.ts — v2.5.29, "Height & Placement" (v3 Phase 2). One place that knows how a copy's height is meant.
//
//   touching  (the default; what every older project already does): its base rests on the surface under it.
//   above     (AGL, "relative"): this far ABOVE the surface under it. Move the ground, it moves with it.
//   altitude  (MSL, "absolute"): this far above the world's zero. Move the ground, it stays put (a floating island's sky).
//
// The engine already draws a copy at `ground + z` in a 3D room, so `z` here IS the above-ground height: no second system.
// Heights are kept in WORLD UNITS (what the room draws in). mm / cm / m / km are only how they are SHOWN and typed:
// changing the unit never resizes the world. How many world units a metre is: ProjectSettings.pxPerM (GAME TUNING, 32 like physics).
import type { Instance, ProjectSettings } from './types';

export type HeightMode = 'touch' | 'agl' | 'msl';
export type LengthUnit = 'mm' | 'cm' | 'm' | 'km';
export const LENGTH_UNITS: LengthUnit[] = ['mm', 'cm', 'm', 'km'];
const IN_METRES: Record<LengthUnit, number> = { mm: 0.001, cm: 0.01, m: 1, km: 1000 };
/** World units a metre, when the project hasn't said (GAME TUNING: the physics' own). */
export const DEFAULT_PX_PER_M = 32;

export const pxPerM = (s: Pick<ProjectSettings, 'pxPerM'> | undefined): number => (s?.pxPerM && s.pxPerM > 0 ? s.pxPerM : DEFAULT_PX_PER_M);
export const unitOf = (s: Pick<ProjectSettings, 'unit'> | undefined): LengthUnit => (s?.unit && LENGTH_UNITS.includes(s.unit) ? s.unit : 'm');
/** World units -> a number in `unit` (not rounded). */
export const toUnit = (world: number, unit: LengthUnit, perM: number): number => world / perM / IN_METRES[unit];
/** A number typed in `unit` -> world units. */
export const fromUnit = (n: number, unit: LengthUnit, perM: number): number => n * IN_METRES[unit] * perM;
/** "1.25 m", "340 mm": a few figures, no trailing noise. */
export function showLength(world: number, unit: LengthUnit, perM: number): string {
  const n = toUnit(world, unit, perM);
  const t = Math.abs(n) >= 100 ? Math.round(n) : Math.abs(n) >= 10 ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100;
  return `${t} ${unit}`;
}

export const modeOf = (i: Pick<Instance, 'height'>): HeightMode => i.height?.mode ?? 'touch';

/** How high (above the surface under it) a copy STARTS, given the surface's height there. Below 0 is allowed (a pit, a cellar, below sea level). */
export function startZ(i: Pick<Instance, 'height'>, ground: number): number {
  const h = i.height;
  if (!h) return 0;
  const v = Number.isFinite(h.v) ? (h.v as number) : 0;
  return h.mode === 'agl' ? v : v - ground;
}
/** The same copy's two readings: above the surface (relative / AGL) and above the world's zero (absolute / MSL). */
export function readings(i: Pick<Instance, 'height'>, ground: number): { agl: number; msl: number } {
  const agl = startZ(i, ground);
  return { agl, msl: ground + agl };
}
/** Put a copy on the surface (the quick "Snap to Ground"). */
export function snapToGround(i: Instance): void { delete i.height; }
/** Change how its height is meant, KEEPING where it is now (so switching modes never makes it jump). */
export function setMode(i: Instance, mode: HeightMode, ground: number): void {
  const { agl, msl } = readings(i, ground);
  if (mode === 'touch') delete i.height;
  else i.height = { mode, v: mode === 'agl' ? agl : msl };
}
/** Type a height (world units) in the current mode; typing one while touching makes it 'above ground'. */
export function setHeight(i: Instance, world: number): void {
  const mode = i.height?.mode ?? 'agl';
  const v = Number.isFinite(world) ? world : 0;
  if (!i.height && v === 0) return;
  i.height = { mode, v };
}
