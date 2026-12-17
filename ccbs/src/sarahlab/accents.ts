/**
 * A PIECE'S FINISH AND ITS ACCENTS: trims, stripes, bands, panels and body-part shapes drawn over a painted piece's
 * own fabric, and how glossy, metallic and glittery the piece and each accent are (Joshua, 2026-12-15: "can we mask
 * body parts like breast, chest, arms, legs, etc… but really want the ability to like paint smooth trims and stripes
 * over outfit colors and custom outfits by shape? Like GDM made trim and striped over the base catsuit, added
 * shimmer/shine/gloss"; of the plan put to him -- finish, then stripes and bands, then panels and body-part shapes --
 * "good to work on all of it and use multiple agents as needed").
 *
 * WHAT GDM DOES, AND WHY NOT ITS WAY (read 2026-12-15, Galaxy-Defenders-Motherlands `Game/src/heroine/paintMask.ts`,
 * `looks/suitShapes.ts`, `fast/outfitMaterial.ts` `ClothShine`): its stripes, bands, rings, caps and panels are signed
 * distances on her body parts' own measures (how far down a leg, an arm or her trunk, which way round it), written into
 * a hand-paint layer as ONE NUMBER A POINT OF HER SKIN. A shape so painted is only as fine as her points (about a
 * centimetre apart on her back): thin lines tore and edges stood in teeth over a big belly, and GDM moved its best ones
 * (its side band, its emblem, its front panels) into its shader, drawn for each pixel. Here every accent is drawn FOR
 * EACH PIXEL from the start, as a drawn top's neck opening and a drawn bottom's waistband are: at the pixel's own place
 * on her rest skin with her skin's slip pulled back (`pulledSlip.ts`), so its edges are clean at any belly and any
 * picture size, and it is drawn INSIDE ITS PIECE's own fabric -- a stripe never runs past a legging's hem.
 *
 * GDM's finishes (its cloth's and trim's gloss, a metal sheen, darkening, glitter pictures with raised texture, a
 * two-tone line) were numbers in code per look; here they are a piece's FINISH and each accent's own, set in the editor.
 *
 * THIS FILE IS THE CONTRACT: the types, their ranges, the presets the editor offers, reading a save. The shapes'
 * arithmetic (on the CPU and in GLSL) is `accentShapes.ts`, the finish's GLSL `fabricFinish.ts`, the editor's controls
 * `accentPanel.ts`; `fabricMaterial.ts` and `fabricPanel.ts` put them together.
 *
 * WHERE AN ACCENT IS MEASURED (`AccentPart`), each a pair of numbers for every pixel, on her REST skin:
 *   leg    `along` 0 at its hip joint, 1 at its ankle, on the straight line between (her knee about 0.47); above her
 *          hip joint under 0 (the side of her hip), past her ankle over 1. `around` in degrees round the leg's own
 *          bone: 0 its front, +90 its OUTER side, 180 (or -180) its back, -90 its inner side -- each leg mirrored, so a
 *          shape on BOTH legs is the same on each.
 *   arm    `along` 0 at its shoulder joint, 1 at its wrist (her elbow about half way), on over her hand to about 1.4;
 *          under 0 over the top of her shoulder. `around` round the arm's bone: 0 its front, +90 its outer side (away
 *          from her body), 180 its back, -90 its inner side; mirrored.
 *   trunk  `along` 0 at her hip joints' height, 1 at the base of her neck. `around` round her trunk's own middle at
 *          that height: 0 the middle of her front, 90 her side, 180 the middle of her back -- mirrored, the same on
 *          both sides (her left is the side her rest x is over her middle).
 *   neck   `along` 0 at the base of her neck, 1 at her head joint. `around` as her trunk's.
 * `sides`: both, or her left or her right alone.
 */
import { hexToLinear as tintLinear, readTint } from './fabricTint';

/** What an accent is. */
export type AccentKind =
  /** a band of one width along a part, from `from` to `to`, `around` at its start and `aroundEnd` at its end (a stripe that sweeps round as it goes); its ends rounded */
  | 'stripe'
  /** a band round a part at `from` along it, `widthCm` wide (a knee ring, a cuff, a waist band) */
  | 'ring'
  /** a patch with rounded corners: `around` its middle, `aroundEnd` its HALF width in degrees (180: all round), from `from` to `to`, corners `cornerCm` round (a side panel, a shoulder cap, a knee pad; and a whole body part: her chest, belly, back, arms, legs) */
  | 'panel'
  /** a round patch about each nipple, `widthCm` its radius (a bikini's or a suit's cups) */
  | 'cups'
  /** a line `widthCm` wide, `insetCm` in from one of the PIECE'S OWN EDGES (`edge`): its neckline, sleeves, hem, waistband or legs' ends. A drawn piece's alone */
  | 'piping'
  /** everything of the piece above a level line round her trunk at `from` (and, with `arms`, all of her arms) in the accent's colour: a top half in one tone, the rest in the piece's */
  | 'twoTone'
  /**
   * a band `widthCm` wide round each leg where a leotard's leg opening runs (Joshua, 2026-12-15: "the belt style hem along
   * the front crotch and buttocks cheeks to make it look more like a shirt"): one smooth curve round the thigh through
   * its four heights (`line`: the outside of her hip, the front of her thigh, its inside at her crotch, her seat behind),
   * the way his briefs' leg opening is drawn (bottomCut.legOpenOf)
   */
  | 'legLine';
export type AccentPart = 'leg' | 'arm' | 'trunk' | 'neck';
export type AccentSides = 'both' | 'L' | 'R';
/** A piece's own edge, for piping. */
export type PipingEdge = 'neck' | 'sleeve' | 'hem' | 'waist' | 'leg';

/**
 * HOW A SURFACE TAKES THE LIGHT. Each number absent is the piece's own (a piece's absent gloss: its fabric family's,
 * one less its roughness; an accent's absent anything: the piece's).
 */
export interface Finish {
  /** 0 matte (a sweater) .. 1 as glossy as latex. */
  readonly gloss?: number;
  /** 0 cloth .. 1 metal: its highlights take its own colour. */
  readonly metal?: number;
  /** 0 none .. 1 glitter flakes all over it, catching the light. */
  readonly shimmer?: number;
}

/**
 * A LEG LINE's four heights round each thigh, along her leg as `AccentPart` 'leg' counts it (0 her hip joint, 1 her
 * ankle; under 0 up the side of her hip): at the OUTSIDE of her hip, the FRONT of her thigh, its INSIDE (her crotch) and
 * the BACK (across her seat). Between them the one smooth curve through all four (`legLineAt`).
 */
export interface LegLine {
  readonly outer: number;
  readonly front: number;
  readonly inner: number;
  readonly back: number;
}

/** One accent: every kind has every number; each kind reads the ones its comment names. */
export interface Accent {
  readonly kind: AccentKind;
  readonly part: AccentPart;
  readonly sides: AccentSides;
  /** its colour, '#rrggbb' */
  readonly colour: string;
  /** a BORDER round it (GDM's glossy black border each side of a red stripe; a gold piping round a panel): '#rrggbb', or null for none */
  readonly border: string | null;
  /** the border's width, outside the accent's edge (cm) */
  readonly borderCm: number;
  /** its own finish (an absent number: the piece's) */
  readonly finish: Finish;
  /** degrees round the part: a stripe's at its start, a panel's middle */
  readonly around: number;
  /** degrees: a stripe's `around` at its end; a panel's HALF width */
  readonly aroundEnd: number;
  /** along the part: a stripe's and a panel's start, a ring's middle, a two-tone's line (trunk) */
  readonly from: number;
  /** along the part: a stripe's and a panel's end */
  readonly to: number;
  /** cm: a stripe's, a ring's or a piping's width; the cups' radius */
  readonly widthCm: number;
  /** cm: how round a panel's corners are */
  readonly cornerCm: number;
  /** cm: how far in from its edge a piping runs */
  readonly insetCm: number;
  /** a piping's edge */
  readonly edge: PipingEdge;
  /** a two-tone's: her arms count as above its line */
  readonly arms: boolean;
  /** a leg line's four heights (absent on every other kind, and kept only on a leg line) */
  readonly line?: LegLine;
}

/** GAME TUNING: the most accents a piece takes. */
export const MAX_ACCENTS = 8;

/** The sliders' ranges (the editor's; a save is held to them). */
export const ACCENT_RANGE = Object.freeze({
  around: { min: -180, max: 180, step: 1 },
  halfWidth: { min: 2, max: 180, step: 1 },
  along: Object.freeze({
    leg: { min: -0.3, max: 1.1, step: 0.005 },
    arm: { min: -0.2, max: 1.45, step: 0.005 },
    trunk: { min: -0.2, max: 1.1, step: 0.005 },
    neck: { min: -0.3, max: 1, step: 0.005 },
  } as const),
  widthCm: { min: 0.2, max: 30, step: 0.1 },
  cornerCm: { min: 0, max: 12, step: 0.1 },
  borderCm: { min: 0, max: 3, step: 0.05 },
  insetCm: { min: 0, max: 12, step: 0.1 },
  finish: { min: 0, max: 1, step: 0.01 },
  /** a leg line's heights, along her leg */
  line: { min: -0.3, max: 0.45, step: 0.005 },
} as const);

/**
 * GAME TUNING, by eye on her body as the room opens her (2026-12-15): a leotard's leg opening, high at her hip, in the
 * crease at the front of her thigh, at her crotch inside and across the lower part of her seat behind.
 */
export const LEG_LINE: LegLine = Object.freeze({ outer: -0.12, front: 0.02, inner: 0.13, back: 0.07 });

/**
 * Where a leg line runs at `around` degrees round her leg (0 its front, +90 its outer side): the one smooth curve
 * c0 + c1 cos t + s1 sin t + c2 cos 2t through its four heights (exact at the four).
 */
export function legLineAt(l: LegLine, around: number): number {
  const t = (around * Math.PI) / 180, c = legLineCurve(l);
  return c[0] + c[1] * Math.cos(t) + c[2] * Math.sin(t) + c[3] * Math.cos(2 * t);
}
/** A leg line's curve: [c0, c1, s1, c2] (front at t 0, outside at +90). */
export function legLineCurve(l: LegLine): readonly [number, number, number, number] {
  return [(l.outer + l.front + l.inner + l.back) / 4, (l.front - l.back) / 2, (l.outer - l.inner) / 2, (l.front + l.back - l.outer - l.inner) / 4];
}

/** One accent as a preset starts it (its colour, border and finish are the editor's to set). */
const base: Accent = Object.freeze({
  kind: 'stripe', part: 'leg', sides: 'both', colour: '#d60a07', border: null, borderCm: 0.3, finish: Object.freeze({}),
  around: 90, aroundEnd: 90, from: 0, to: 1, widthCm: 2.5, cornerCm: 2, insetCm: 1, edge: 'neck', arms: true,
});
const preset = (p: Partial<Accent>): Accent => Object.freeze({ ...base, ...p });

/**
 * WHAT THE EDITOR'S ADD offers, by name (GAME TUNING: starting places by eye on her body; each is then moved by its
 * sliders). The body-part shapes are panels over the whole part.
 */
export const ACCENT_PRESETS: readonly { readonly id: string; readonly name: string; readonly group: 'line' | 'band' | 'panel' | 'part'; readonly accent: Accent }[] = Object.freeze([
  { id: 'legStripe', name: 'LEG STRIPE', group: 'line', accent: preset({ kind: 'stripe', part: 'leg', around: 90, aroundEnd: 90, from: -0.05, to: 0.97, widthCm: 2.5 }) },
  { id: 'sideStripe', name: 'SIDE STRIPE', group: 'line', accent: preset({ kind: 'stripe', part: 'trunk', around: 90, aroundEnd: 90, from: -0.1, to: 0.62, widthCm: 2.5 }) },
  { id: 'armStripe', name: 'ARM STRIPE', group: 'line', accent: preset({ kind: 'stripe', part: 'arm', around: 90, aroundEnd: 90, from: 0.03, to: 0.95, widthCm: 2 }) },
  { id: 'pinstripe', name: 'PINSTRIPE', group: 'line', accent: preset({ kind: 'stripe', part: 'leg', around: 90, aroundEnd: 90, from: -0.05, to: 0.97, widthCm: 0.5 }) },
  { id: 'piping', name: 'PIPING', group: 'line', accent: preset({ kind: 'piping', part: 'trunk', edge: 'neck', insetCm: 1.2, widthCm: 0.5 }) },
  { id: 'legLine', name: 'LEG LINE', group: 'line', accent: preset({ kind: 'legLine', part: 'leg', widthCm: 2.5, line: LEG_LINE }) },
  { id: 'kneeRing', name: 'KNEE RING', group: 'band', accent: preset({ kind: 'ring', part: 'leg', from: 0.47, widthCm: 3 }) },
  { id: 'ankleBand', name: 'ANKLE BAND', group: 'band', accent: preset({ kind: 'ring', part: 'leg', from: 0.93, widthCm: 3 }) },
  { id: 'cuff', name: 'CUFF', group: 'band', accent: preset({ kind: 'ring', part: 'arm', from: 0.95, widthCm: 4 }) },
  { id: 'armBand', name: 'ARM BAND', group: 'band', accent: preset({ kind: 'ring', part: 'arm', from: 0.3, widthCm: 3 }) },
  { id: 'waistBand', name: 'WAIST BAND', group: 'band', accent: preset({ kind: 'ring', part: 'trunk', from: 0.3, widthCm: 5 }) },
  { id: 'twoTone', name: 'TWO-TONE', group: 'band', accent: preset({ kind: 'twoTone', part: 'trunk', from: 0.6, arms: true }) },
  { id: 'sidePanel', name: 'SIDE PANEL', group: 'panel', accent: preset({ kind: 'panel', part: 'trunk', around: 90, aroundEnd: 22, from: 0.02, to: 0.78, cornerCm: 4 }) },
  { id: 'shoulderCap', name: 'SHOULDER CAP', group: 'panel', accent: preset({ kind: 'panel', part: 'arm', around: 90, aroundEnd: 110, from: -0.1, to: 0.2, cornerCm: 4 }) },
  { id: 'kneePad', name: 'KNEE PAD', group: 'panel', accent: preset({ kind: 'panel', part: 'leg', around: 0, aroundEnd: 50, from: 0.41, to: 0.55, cornerCm: 3 }) },
  { id: 'cups', name: 'CUPS', group: 'panel', accent: preset({ kind: 'cups', part: 'trunk', widthCm: 4.5 }) },
  { id: 'chest', name: 'CHEST', group: 'part', accent: preset({ kind: 'panel', part: 'trunk', around: 0, aroundEnd: 95, from: 0.6, to: 1.1, cornerCm: 0 }) },
  { id: 'belly', name: 'BELLY', group: 'part', accent: preset({ kind: 'panel', part: 'trunk', around: 0, aroundEnd: 80, from: -0.05, to: 0.6, cornerCm: 3 }) },
  { id: 'back', name: 'BACK', group: 'part', accent: preset({ kind: 'panel', part: 'trunk', around: 180, aroundEnd: 85, from: -0.1, to: 1.1, cornerCm: 0 }) },
  { id: 'arms', name: 'ARMS', group: 'part', accent: preset({ kind: 'panel', part: 'arm', around: 0, aroundEnd: 180, from: -0.2, to: 1.45, cornerCm: 0 }) },
  { id: 'legs', name: 'LEGS', group: 'part', accent: preset({ kind: 'panel', part: 'leg', around: 0, aroundEnd: 180, from: 0.05, to: 1.1, cornerCm: 0 }) },
  { id: 'thighs', name: 'THIGHS', group: 'part', accent: preset({ kind: 'panel', part: 'leg', around: 0, aroundEnd: 180, from: 0.05, to: 0.45, cornerCm: 0 }) },
  { id: 'calves', name: 'CALVES', group: 'part', accent: preset({ kind: 'panel', part: 'leg', around: 0, aroundEnd: 180, from: 0.5, to: 1.1, cornerCm: 0 }) },
]);
export const accentPreset = (id: string): Accent | null => ACCENT_PRESETS.find((p) => p.id === id)?.accent ?? null;

// ------------------------------------------------------------------ reading a save

const KINDS: readonly AccentKind[] = ['stripe', 'ring', 'panel', 'cups', 'piping', 'twoTone', 'legLine'];
const PARTS: readonly AccentPart[] = ['leg', 'arm', 'trunk', 'neck'];
const SIDES: readonly AccentSides[] = ['both', 'L', 'R'];
const EDGES: readonly PipingEdge[] = ['neck', 'sleeve', 'hem', 'waist', 'leg'];
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const clampNum = (v: unknown, r: { readonly min: number; readonly max: number }, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, v)) : fallback;
const oneOf = <T extends string>(v: unknown, all: readonly T[], fallback: T): T => (typeof v === 'string' && (all as readonly string[]).includes(v) ? (v as T) : fallback);

/** '#rrggbb' as kept (lower case), or null (`fabricTint.readTint`). */
export const readHex = (v: unknown): string | null => readTint(v);

/** A finish as kept: only its numbers that are set, each held to 0..1. */
export function readFinish(v: unknown): Finish {
  if (!isRecord(v)) return {};
  const out: { gloss?: number; metal?: number; shimmer?: number } = {};
  for (const k of ['gloss', 'metal', 'shimmer'] as const) if (typeof v[k] === 'number' && Number.isFinite(v[k])) out[k] = Math.min(1, Math.max(0, v[k] as number));
  return out;
}
export const finishIsPlain = (f: Finish | undefined): boolean => !f || (f.gloss === undefined && !f.metal && !f.shimmer);

/** A leg line's heights as kept (each held to `ACCENT_RANGE.line`; absent ones its default's). */
export function readLegLine(v: unknown): LegLine {
  const r = isRecord(v) ? v : {}, R = ACCENT_RANGE.line;
  return Object.freeze({ outer: clampNum(r.outer, R, LEG_LINE.outer), front: clampNum(r.front, R, LEG_LINE.front), inner: clampNum(r.inner, R, LEG_LINE.inner), back: clampNum(r.back, R, LEG_LINE.back) });
}

/** An accent as kept (every number held to its range), or null when it is not one. */
export function readAccent(v: unknown): Accent | null {
  if (!isRecord(v)) return null;
  const kind = oneOf(v.kind, KINDS, 'stripe');
  if (v.kind !== kind) return null;
  const part = kind === 'legLine' ? 'leg' : oneOf(v.part, PARTS, 'trunk');
  const R = ACCENT_RANGE, along = R.along[part];
  return Object.freeze({
    kind, part,
    sides: oneOf(v.sides, SIDES, 'both'),
    colour: readHex(v.colour) ?? base.colour,
    border: readHex(v.border),
    borderCm: clampNum(v.borderCm, R.borderCm, base.borderCm),
    finish: Object.freeze(readFinish(v.finish)),
    around: clampNum(v.around, R.around, base.around),
    aroundEnd: clampNum(v.aroundEnd, R.around, base.aroundEnd),
    from: clampNum(v.from, along, base.from),
    to: clampNum(v.to, along, base.to),
    widthCm: clampNum(v.widthCm, R.widthCm, base.widthCm),
    cornerCm: clampNum(v.cornerCm, R.cornerCm, base.cornerCm),
    insetCm: clampNum(v.insetCm, R.insetCm, base.insetCm),
    edge: oneOf(v.edge, EDGES, 'neck'),
    arms: v.arms !== false,
    ...(kind === 'legLine' ? { line: readLegLine(v.line) } : {}),
  });
}
/** A piece's accents as kept: up to `MAX_ACCENTS`, the ones that read. */
export function readAccents(v: unknown): readonly Accent[] {
  return Array.isArray(v) ? Object.freeze(v.slice(0, MAX_ACCENTS).map(readAccent).filter((a): a is Accent => !!a)) : Object.freeze([]);
}

/** '#rrggbb' to linear light (three numbers 0..1), as the shader takes a colour (`fabricTint.hexToLinear`; not a colour: black). */
export const hexToLinear = (hex: string): readonly [number, number, number] => tintLinear(readHex(hex) ?? '#000000');
