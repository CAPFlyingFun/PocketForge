// ============================================================
// 🧍 A CHARACTER BUILDER BODY'S CONTROLS: which there are, their units and ranges (no shapes: ccbsBody.ts)
// ============================================================
// The builder's own body controls (its Body tab: belly height, width, depth…, bust size, width, droop…, height,
// milk…), each a number in the builder's own unit and range, read from PocketForge's copy of the builder's code
// (ccbs/, never edited). Light: the game itself reads them (runtime.ts: self.body.bellyWidth).
//   • a LIVE character (CCBS Lite) takes every control: the builder's room runs her, and is told by its own sliders;
//   • the builder's body as a PLAIN model takes the ones that are shapes in its file (`PLAIN_CONTROLS`).
// (Joshua, 2026-12-02: "adding sliders and ability to add in code all the different parameters")
// ============================================================
import { BODY_CONTROLS, type BodyControl, type BodyControlSpec } from '@ccbs/actor/bodyShape';

export type { BodyControl, BodyControlSpec };
/** Every control, in the builder's order (its Body tab's). */
export const BODY_CONTROL_LIST: readonly BodyControlSpec[] = BODY_CONTROLS;
const BY_KEY = new Map(BODY_CONTROLS.map((c) => [c.key as string, c]));
/** A control by its key ('bellyWidth'), or undefined. */
export const bodyControl = (key: string): BodyControlSpec | undefined => BY_KEY.get(key);

/**
 * The controls the builder's body as a PLAIN model has shapes for: her belly's (height, width, depth, upper and lower
 * fullness, its resting tilt, her navel) and her bust's (size, width, height, depth, spacing, position, droop, upper
 * and lower fullness). The rest need the builder's room (her womb, her milk, her springs, her walk, her build).
 */
export const PLAIN_CONTROL_KEYS: readonly BodyControl[] = [
  'bellyTilt', 'bellyHeight', 'bellyWidth', 'bellyDepth', 'bellyUpper', 'bellyLower', 'navel',
  'breastSize', 'breastWidth', 'breastHeight', 'breastDepth', 'breastSpacing', 'breastPosition', 'breastDroop', 'breastUpper', 'breastLower',
];
export const PLAIN_CONTROLS: readonly BodyControlSpec[] = PLAIN_CONTROL_KEYS.map((k) => BY_KEY.get(k)!);

/** The group names as the builder's Body tab says them. */
export const GROUP_NAMES: Record<BodyControlSpec['group'], string> = { belly: '🤰 Belly', breasts: '👙 Bust', walk: '🚶 Walk', build: '📏 Build' };

/** A control's name as one says it: the group's word before a bare label ("Width" in the belly group: "belly width"). */
export function controlName(c: BodyControlSpec): string {
  const label = c.label.toLowerCase();
  if (c.group === 'belly' && !/belly|navel|baby/.test(label)) return `belly ${label}`;
  if (c.group === 'breasts' && !/milk|breast|bust/.test(label)) return `bust ${label}`;
  if (c.group === 'walk') return `walk ${label}`;
  return label;
}

/** A control's value brought into its range and onto its step; NaN or not a number: its default. */
export function clampControl(c: BodyControlSpec, v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return c.fallback;
  const stepped = Math.round((Math.min(c.max, Math.max(c.min, n)) - c.min) / c.step) * c.step + c.min;
  return Math.round(Math.min(c.max, Math.max(c.min, stepped)) * 1000) / 1000;
}

/** A body's controls with every one missing at its default (the builder's approved body). */
export function fullBody(body: Readonly<Record<string, number>> | undefined, bust?: number): Record<BodyControl, number> {
  const out = {} as Record<BodyControl, number>;
  for (const c of BODY_CONTROLS) out[c.key] = body && Number.isFinite(body[c.key]) ? clampControl(c, body[c.key]) : c.fallback;
  if (bust != null && Number.isFinite(bust)) out.breastSize = clampControl(BY_KEY.get('breastSize')!, bust);
  return out;
}

/** A control's value as a text shows it: the number and its unit ("12%", "1.5 cm", "8°"). */
export function controlSaid(c: BodyControlSpec, v: number): string {
  const n = Math.round(v * 100) / 100;
  return c.unit === 'cm' ? `${n} cm` : `${n}${c.unit}`;
}

/** One control as her saved character has it (a live character's book: its body's shape), or undefined. */
export function savedBodyControl(lite: { book: unknown; name: string }, key: string): number | undefined {
  try {
    const ch = (lite.book as { characters?: { name: string; body?: { shape?: string } }[] })?.characters?.find((x) => x.name === lite.name);
    const shape = (JSON.parse(ch?.body?.shape || '{}') as { shape?: Record<string, unknown> }).shape;
    const v = Number(shape?.[key]);
    return Number.isFinite(v) ? v : undefined;
  } catch { return undefined; }
}
