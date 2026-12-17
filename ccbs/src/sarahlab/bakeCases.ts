/**
 * THE BAKE ROOM'S CASES (Joshua, 2026-12-03: "could you basically set up a script in your DEV room that will automatically
 * run each one after the other so I can view and render myself?… not sure if you can do batches as well"). The lead's
 * room batches (scripts/room/) take minutes to hours on a build machine with no graphics card; on his phone they take a
 * minute. A CASE is one set-up of her and the pictures to take of it, as data: the bake room (bakeRoom.ts) runs a list of
 * them one after another through the room's hooks, reads what each says, and puts it all in its report.
 *
 * A new piece of work adds its cases here, and he runs them from the work preview (`/work/?bakeroom`).
 *
 * Pure: the cases and the numbers read off the points the hooks hand back.
 */

import { SIDE_STRAPS } from './topCut';
import { ACCENT_PRESETS } from './accents';
/** A camera for a picture: [yaw (radians, 0 her front), pitch, distance (cm), right (m), up (m)] -- the bake room's VIEWS. */
export type CaseView = readonly [number, number, number, number, number];

export interface BakeCase {
  readonly id: string;
  readonly label: string;
  /** A built-in outfit by its full name (the room's `wearOutfitNamed`: the cards' names, those off the menu too). */
  readonly outfit?: string;
  /** Her belly, % (0 to 200). */
  readonly belly?: number;
  /** STAND, WALK (moments: seconds into her walk, a picture set at each), SIT; T-POSE (her arms straight out) and STAND with ARMS at 0 (straight down). */
  readonly pose?: 'stand' | 'sit' | 'tpose' | 'armsDown' | { readonly walk: readonly number[] };
  /** Probe hooks called before it is let settle, [name, ...args] (the tee riding the skirt, the skirt's top's anchors…). */
  readonly set?: readonly (readonly [string, ...unknown[]])[];
  /** What to read once it has settled: the skirt and its top, and the skirt against the cloth tee over it. */
  readonly read?: readonly ('skirt' | 'teeOverSkirt')[];
  /** The pictures: a label and a view each. */
  readonly views: readonly (readonly [string, CaseView])[];
}

/** GAME TUNING: close on her hips and the top of a skirt, as the lead's skirt batches have it. */
export const SKIRT_VIEWS = Object.freeze({
  q: [0.6, 0.03, 170, 0, -0.15] as CaseView,
  side: [1.57, 0.03, 170, 0, -0.15] as CaseView,
  back: [3.14, 0.03, 170, 0, -0.15] as CaseView,
  front: [0, 0.03, 170, 0, -0.15] as CaseView,
  low: [0.5, -0.25, 170, 0, -0.2] as CaseView,
  walkSide: [1.57, 0.03, 190, 0, -0.25] as CaseView,
  walkBack: [3.14, 0.03, 190, 0, -0.25] as CaseView,
});

const TEE_MINI = 'cloth tee over mini skirt (under belly)';
const TEE_PENCIL = 'cloth tee over pencil skirt (under belly)';
const V = SKIRT_VIEWS;

/**
 * THE SKIRTS (2026-12-03), their tops LATCHED AT HER HIPS (`skirtDraft.ts` `SKIRT_LATCH`; Joshua: "All skirts should be a
 * straight line all around… held on at the sides"): straight from her hips to her front and to her back seen from her
 * side, carried by her hips in every pose -- against the waistband's curved line, held spot by spot on her skin, as
 * before (`skirtTop(false)`). The cloth tee rides over each.
 */
export const SKIRT_CASES: readonly BakeCase[] = Object.freeze([
  { id: 'pencil-old-sit', label: 'Pencil · top OLD (curved, held on her skin) · seated', outfit: 'cloth pencil skirt (under belly)', belly: 0, pose: 'sit', set: [['skirtTop', false]], read: ['skirt'], views: [['back', V.back], ['side', V.side]] },
  { id: 'pencil-new-sit', label: 'Pencil · top NEW (latched at her hips) · seated', outfit: 'cloth pencil skirt (under belly)', belly: 0, pose: 'sit', set: [['skirtTop', true]], read: ['skirt'], views: [['back', V.back], ['side', V.side]] },
  { id: 'pencil-old-0', label: 'Pencil · top OLD · 0%', outfit: 'cloth pencil skirt (under belly)', belly: 0, pose: 'stand', set: [['skirtTop', false]], read: ['skirt'], views: [['side', V.side], ['back', V.back]] },
  { id: 'pencil-new-0', label: 'Pencil · top NEW · 0%', outfit: 'cloth pencil skirt (under belly)', belly: 0, pose: 'stand', set: [['skirtTop', true]], read: ['skirt'], views: [['side', V.side], ['back', V.back], ['¾', V.q]] },
  { id: 'tee-pencil-0', label: 'Tee over pencil · NEW · 0%', outfit: TEE_PENCIL, belly: 0, pose: 'stand', set: [['skirtTop', true]], read: ['skirt', 'teeOverSkirt'], views: [['¾', V.q], ['side', V.side], ['back', V.back]] },
  { id: 'tee-pencil-100', label: 'Tee over pencil · NEW · 100%', outfit: TEE_PENCIL, belly: 100, pose: 'stand', read: ['skirt', 'teeOverSkirt'], views: [['¾', V.q], ['side', V.side]] },
  { id: 'tee-pencil-200', label: 'Tee over pencil · NEW · 200%', outfit: TEE_PENCIL, belly: 200, pose: 'stand', read: ['skirt', 'teeOverSkirt'], views: [['¾', V.q], ['side', V.side], ['from below', V.low]] },
  { id: 'tee-pencil-walk', label: 'Tee over pencil · NEW · walking · 0%', outfit: TEE_PENCIL, belly: 0, pose: { walk: [0.95, 1.25, 1.55] }, read: ['skirt', 'teeOverSkirt'], views: [['side', V.walkSide], ['back', V.walkBack]] },
  { id: 'tee-pencil-sit', label: 'Tee over pencil · NEW · seated · 0%', outfit: TEE_PENCIL, belly: 0, pose: 'sit', read: ['skirt', 'teeOverSkirt'], views: [['¾', V.q], ['side', V.side], ['back', V.back]] },
  { id: 'pencil-new-200', label: 'Pencil · top NEW · 200%', outfit: 'cloth pencil skirt (under belly)', belly: 200, pose: 'stand', read: ['skirt'], views: [['side', V.side], ['back', V.back], ['from below', V.low]] },
  { id: 'mini-0', label: 'Tee over mini · NEW · 0% (off the menu)', outfit: TEE_MINI, belly: 0, pose: 'stand', read: ['skirt', 'teeOverSkirt'], views: [['¾', V.q], ['side', V.side], ['back', V.back]] },
  { id: 'mini-200', label: 'Tee over mini · NEW · 200% (off the menu)', outfit: TEE_MINI, belly: 200, pose: 'stand', read: ['skirt', 'teeOverSkirt'], views: [['¾', V.q], ['side', V.side]] },
  { id: 'mini-sit', label: 'Tee over mini · NEW · seated (off the menu)', outfit: TEE_MINI, belly: 0, pose: 'sit', read: ['skirt', 'teeOverSkirt'], views: [['side', V.side], ['back', V.back]] },
  { id: 'aline-0', label: 'Tee over A-line · NEW · 0% (off the menu)', outfit: 'cloth tee over A-line skirt (under belly)', belly: 0, pose: 'stand', read: ['skirt', 'teeOverSkirt'], views: [['¾', V.q], ['side', V.side], ['back', V.back]] },
  { id: 'maxi-0', label: 'Tee over maxi · NEW · 0% (off the menu)', outfit: 'cloth tee over maxi skirt (under belly)', belly: 0, pose: 'stand', read: ['skirt', 'teeOverSkirt'], views: [['¾', V.q], ['side', V.side], ['back', V.back]] },
  { id: 'maxi-walk', label: 'Tee over maxi · NEW · walking (off the menu)', outfit: 'cloth tee over maxi skirt (under belly)', belly: 0, pose: { walk: [0.95, 1.4] }, read: ['skirt', 'teeOverSkirt'], views: [['side', V.walkSide], ['back', V.walkBack]] },
]);

/**
 * HIS BREEZY (`docs/reference/gdm-outfits/03-breezy-*`; 2026-12-08: "to speed up the baking process, can I do it on my
 * phone… It shouldn't be taking this long for one outfit"): her paint as he set her -- stockings with their top SLANTed,
 * the crop top with no sleeve, its ARMHOLE at its smallest and a turtleneck, the athletic bikini bottom, medium grey
 * athletic knit -- at her 100%, her arms straight down and straight out, her shoulders close. The room's cloth tee is
 * taken off first (`takeOff`), her paint put on by `paintWear`. Since the evening of 2026-12-08 her crop top has its
 * SIDE STRAPS (`topCut.SIDE_STRAPS`, as they come: 3 cm, 55 degrees round her, a centimetre past her bikini bottom's
 * waistband), looked at from her three-quarter as well and at her 0% and 200% (they ride her skin as her belly grows).
 */
const BREEZY_GREY = Object.freeze({ family: 'athletic', colour: 2 });
export const BREEZY_PAINT = Object.freeze([
  { template: 'stockings', fabric: BREEZY_GREY, dials: { legStart: 0.21, legSlant: 1 } },
  { template: 'crop', fabric: BREEZY_GREY, dials: { hem: 0.63, neckline: 1.1, sleeve: -0.05, armOpening: 0, strapWidth: SIDE_STRAPS.width * 100 } },
  { template: 'athleticBottom', fabric: BREEZY_GREY },
]);
/** GAME TUNING: her whole body and close on her shoulders, as the lead's Breezy pictures have them. */
export const BREEZY_VIEWS = Object.freeze({
  front: [0, 0.05, 250, 0, -0.2] as CaseView,
  side: [1.57, 0.05, 250, 0, -0.2] as CaseView,
  back: [2.4, 0.05, 250, 0, -0.2] as CaseView,
  threeQuarter: [0.7, 0.05, 250, 0, -0.2] as CaseView,
  shoulderFront: [0.5, 0.1, 110, 0, 0.38] as CaseView,
  shoulderBack: [2.6, 0.1, 110, 0, 0.38] as CaseView,
  outFront: [0.5, 0.1, 130, 0, 0.38] as CaseView,
  outBack: [2.6, 0.1, 130, 0, 0.38] as CaseView,
  underArm: [0.75, -0.15, 90, 0, 0.32] as CaseView,
});
const B = BREEZY_VIEWS, BREEZY_SET = [['takeOff', 'shirtSpandexLite'], ['paintWear', BREEZY_PAINT]] as const;
export const BREEZY_CASES: readonly BakeCase[] = Object.freeze([
  { id: 'breezy-down', label: 'Breezy · 100% · arms down', belly: 100, pose: 'armsDown', set: BREEZY_SET, views: [['front', B.front], ['three-quarter', B.threeQuarter], ['side', B.side], ['back', B.back], ['shoulder front', B.shoulderFront], ['shoulder back', B.shoulderBack]] },
  { id: 'breezy-out', label: 'Breezy · 100% · arms out', belly: 100, pose: 'tpose', set: BREEZY_SET, views: [['front', B.outFront], ['back', B.outBack], ['under her arm', B.underArm]] },
  { id: 'breezy-0', label: 'Breezy · 0% · arms down', belly: 0, pose: 'armsDown', set: BREEZY_SET, views: [['front', B.front], ['three-quarter', B.threeQuarter], ['side', B.side]] },
  { id: 'breezy-200', label: 'Breezy · 200% · arms down', belly: 200, pose: 'armsDown', set: BREEZY_SET, views: [['front', B.front], ['three-quarter', B.threeQuarter], ['side', B.side]] },
]);

/**
 * HIS ACCENTS AND FINISHES (accents.ts; Joshua, 2026-12-15: "paint smooth trims and stripes over outfit colors… added
 * shimmer/shine/gloss"): three catsuits on the builder's drawn catsuit -- a sport suit (red stripes with white borders,
 * rings, a silver metal shoulder cap; glossy), a two-tone suit with its body parts (a navy top and arms, gold metal
 * cups with shimmer, knee pads, gold piping at its neck), and a gold metal suit with its finish alone -- standing at 0,
 * 100 and 200% and with her arms out. GAME TUNING: their colours, by eye.
 */
const ACCENT_SUIT = Object.freeze({ family: 'athletic', colour: 4 });
const accentOf = (id: string, over: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> => ({ ...ACCENT_PRESETS.find((p) => p.id === id)!.accent, ...over });
const RED = { colour: '#d0101c', border: '#f2f2f2', borderCm: 0.35, finish: { gloss: 0.7 } };
const SPORT = [
  [{ template: 'bodysuitFull', fabric: ACCENT_SUIT, dials: { neckline: 1.06 } }],
  { gloss: 0.55 },
  [accentOf('legStripe', RED), accentOf('sideStripe', RED), accentOf('armStripe', RED), accentOf('kneeRing', { ...RED, border: null }), accentOf('cuff', { ...RED, border: null }), accentOf('shoulderCap', { colour: '#c3c1c9', border: '#16171b', borderCm: 0.3, finish: { metal: 0.9, gloss: 0.8 } })],
] as const;
const TONES = [
  [{ template: 'bodysuitFull', fabric: Object.freeze({ family: 'athletic', colour: 0 }), dials: { neckline: 0.94 } }],
  { gloss: 0.35 },
  [accentOf('twoTone', { colour: '#1b2a4a' }), accentOf('cups', { colour: '#d8b04a', border: '#1b2a4a', borderCm: 0.3, finish: { metal: 0.8, gloss: 0.8, shimmer: 0.6 } }), accentOf('kneePad', { colour: '#1b2a4a', border: '#d8b04a', borderCm: 0.3 }), accentOf('piping', { colour: '#d8b04a', edge: 'neck', insetCm: 1.2, widthCm: 0.5, finish: { metal: 0.8 } }), accentOf('legStripe', { colour: '#1b2a4a', widthCm: 1.2, border: '#d8b04a', borderCm: 0.25 })],
] as const;
const GOLD = [
  [{ template: 'bodysuitFull', fabric: Object.freeze({ family: 'flat', colour: 10 }), dials: { neckline: 1.06 } }],
  { gloss: 0.85, metal: 1, shimmer: 0.45 },
  [],
] as const;
const suitSet = (suit: typeof SPORT | typeof TONES | typeof GOLD) => [['takeOff', 'shirtSpandexLite'], ['paintWear', suit[0]], ['accents', 0, suit[1], suit[2]]] as const;
export const ACCENT_CASES: readonly BakeCase[] = Object.freeze([
  { id: 'sport-0', label: 'Sport suit · 0% · arms down', belly: 0, pose: 'armsDown', set: suitSet(SPORT), views: [['front', B.front], ['three-quarter', B.threeQuarter], ['side', B.side], ['back', B.back]] },
  { id: 'sport-out', label: 'Sport suit · 0% · arms out', belly: 0, pose: 'tpose', set: suitSet(SPORT), views: [['front', B.outFront], ['back', B.outBack], ['under her arm', B.underArm]] },
  { id: 'sport-200', label: 'Sport suit · 200% · arms down', belly: 200, pose: 'armsDown', set: suitSet(SPORT), views: [['three-quarter', B.threeQuarter], ['side', B.side]] },
  { id: 'tones-0', label: 'Two-tone suit · 0% · arms down', belly: 0, pose: 'armsDown', set: suitSet(TONES), views: [['front', B.front], ['three-quarter', B.threeQuarter], ['side', B.side], ['back', B.back], ['shoulder front', B.shoulderFront]] },
  { id: 'tones-100', label: 'Two-tone suit · 100% · arms down', belly: 100, pose: 'armsDown', set: suitSet(TONES), views: [['front', B.front], ['three-quarter', B.threeQuarter], ['side', B.side]] },
  { id: 'tones-200', label: 'Two-tone suit · 200% · arms down', belly: 200, pose: 'armsDown', set: suitSet(TONES), views: [['three-quarter', B.threeQuarter], ['side', B.side]] },
  { id: 'gold-0', label: 'Gold metal suit · 0% · finish only', belly: 0, pose: 'armsDown', set: suitSet(GOLD), views: [['front', B.front], ['three-quarter', B.threeQuarter], ['shoulder front', B.shoulderFront]] },
]);

/** Float32 points from the hooks' base64. */
export function pointsOf(b64: string): Float32Array {
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer, 0, bytes.length >> 2);
}

export interface ThroughTee {
  /** The skirt's points at the tee's heights (over its hem), with the tee round them. */
  readonly underTee: number;
  /** ...of those, standing OUTSIDE the tee as it is drawn (its `lift` out of where it is simulated) by more than half a millimetre, and the most, mm. */
  readonly outside: number;
  readonly outsideMostMm: number;
  /** The tee's lowest point, and the skirt's top's lowest and highest, cm from the floor. */
  readonly teeHemCm: number;
  readonly skirtTopCm: readonly [number, number];
}

/**
 * THE SKIRT AGAINST THE CLOTH TEE OVER IT (metres): about the skirt's own axis (its ring's middle), each of its points over
 * the tee's hem set against the tee's furthest point at that way round her (2 degrees) and that height (1 cm), and the two
 * either side of each. A point further out than the tee as drawn shows through it.
 */
export function skirtThroughTee(skirt: Float32Array, columns: number, rows: number, tee: Float32Array, lift: number): ThroughTee {
  let ax = 0, az = 0;
  for (let c = 0; c < columns; c++) { ax += skirt[c * 3]; az += skirt[c * 3 + 2]; }
  ax /= columns; az /= columns;
  const bins = new Map<number, number>(), key = (a: number, h: number) => ((a % 180) + 180) % 180 + h * 1000;
  let low = Infinity;
  for (let i = 0; i < tee.length; i += 3) if (tee[i + 1] < low) low = tee[i + 1];
  for (let i = 0; i < tee.length; i += 3) {
    const x = tee[i] - ax, z = tee[i + 2] - az, a = Math.floor((((Math.atan2(z, x) * 180) / Math.PI + 360) % 360) / 2), h = Math.floor(tee[i + 1] * 100), r = Math.hypot(x, z), k = key(a, h);
    if (r > (bins.get(k) ?? -1)) bins.set(k, r);
  }
  let under = 0, outside = 0, most = 0, top0 = Infinity, top1 = -Infinity;
  for (let c = 0; c < columns; c++) { const y = skirt[c * 3 + 1]; if (y < top0) top0 = y; if (y > top1) top1 = y; }
  for (let p = 0; p < columns * rows; p++) {
    const y = skirt[p * 3 + 1];
    if (y < low + 0.01) continue;
    const x = skirt[p * 3] - ax, z = skirt[p * 3 + 2] - az, a = Math.floor((((Math.atan2(z, x) * 180) / Math.PI + 360) % 360) / 2), h = Math.floor(y * 100), r = Math.hypot(x, z);
    let best = -1;
    for (let da = -1; da <= 1; da++) for (let dh = -1; dh <= 1; dh++) { const v = bins.get(key(a + da, h + dh)); if (v !== undefined && v > best) best = v; }
    if (best < 0) continue;
    under++;
    const d = r - (best + lift);
    if (d > 0.0005) { outside++; if (d > most) most = d; }
  }
  const cm = (v: number) => +(v * 100).toFixed(1);
  return { underTee: under, outside, outsideMostMm: +(most * 1000).toFixed(1), teeHemCm: cm(low), skirtTopCm: [cm(top0), cm(top1)] };
}
