import type { Finish } from './accents';

/**
 * A painted piece's FINISH as the fragment shader needs it: GLOSS, METAL and SHIMMER (`accents.ts` `Finish`), turned
 * into the numbers three's physical material takes, plus the two pieces of GLSL the room does not have on its own.
 *
 * WHY A STUDIO. The room has no environment map, so a glossy or metal surface has nothing to reflect but the highlights
 * of its few lights, and a full metal reads dark (Galaxy Defenders met this and settled on "about a third" metal).
 * `fabricFinishStudio` is a cheap stand-in for a photographer's soft box: the lead adds it to three's indirect specular
 * (`radiance`) for painted pixels only, so her skin and the rest of the room are untouched.
 *
 * THE FLAKES are sparse dots hashed from the pixel's REST place (her mesh's units), so they stay on the cloth as she
 * moves, need no texture (a phone has 13 of its 16 units used at her skin's fragment stage) and cost one hash a pixel.
 *
 * The hash is written twice, in GLSL and in TypeScript (`flakeCell`), the same formula, so a test can hold the flake
 * fraction to its target without a graphics card.
 *
 * Every number is GAME TUNING unless it says MEASURED.
 */
export const FINISH = Object.freeze({
  /** roughness at GLOSS 0: a matte sweater, a little under 1 so it keeps a faint sheen. GAME TUNING */
  roughnessMatte: 0.95,
  /** roughness at GLOSS 1: latex; not 0, a point light's highlight would be a pin-prick. GAME TUNING */
  roughnessGloss: 0.12,
  /** the roughness a metal is pulled toward (a metal with cloth's roughness is a grey smear) and how far at METAL 1. GAME TUNING */
  roughnessMetal: 0.35,
  metalPull: 0.6,
  /** the metalness METAL 1 gives. Under 1 on purpose: with a studio and no real environment a full metal still reads dark (GDM settled on a third with no studio). GAME TUNING */
  metalnessMax: 0.6,
  /**
   * a flake's cell, in metres (her mesh's units are converted by the caller). GAME TUNING: glitter's own size. At 1.2 mm
   * the flakes were under two pixels from as close as a metre in the room (900 px tall at 1x) and never showed
   * (MEASURED 2026-12-15, the gold suit's shoulder at 1.1 m); at 3 mm they show from about a metre and a half in.
   */
  flakeSizeM: 0.003,
  /** a flake's own roughness: small mirrors that flash. GAME TUNING */
  flakeRoughness: 0.18,
  /** how far a flake's normal tilts from the surface's: the vector the shader adds is this long at most. GAME TUNING */
  flakeTilt: 0.55,
  /** the share of cells that hold a flake at SHIMMER 1 (it scales linearly down). GAME TUNING */
  flakeFraction: 0.3,
  /** a flake is a round dot of this fraction of its cell's width. GAME TUNING */
  flakeRadius: 0.38,
  /** the studio's colours, linear light: overhead soft box, the horizon band, the floor. GAME TUNING */
  studioTop: Object.freeze([1.0, 0.98, 0.95] as const),
  studioHorizon: Object.freeze([0.55, 0.6, 0.7] as const),
  studioFloor: Object.freeze([0.04, 0.035, 0.03] as const),
  /** the studio's strength on the radiance the lead adds. GAME TUNING */
  studioStrength: 0.9,
});

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** GLOSS 0..1 to a roughness (a straight line between the matte and the latex numbers). */
export function roughnessOf(gloss: number): number {
  const g = clamp01(gloss);
  return FINISH.roughnessMatte + (FINISH.roughnessGloss - FINISH.roughnessMatte) * g;
}

/** A roughness back to a GLOSS, held to 0..1 (the editor shows a family's own roughness as its gloss). */
export function glossOf(roughness: number): number {
  return clamp01((FINISH.roughnessMatte - roughness) / (FINISH.roughnessMatte - FINISH.roughnessGloss));
}

/** What the shader is told: a finish over a fabric family's own roughness. An absent gloss is the family's, to the bit. */
export function finishNumbers(finish: Finish | undefined, familyRoughness: number): { readonly roughness: number; readonly metalness: number; readonly shimmer: number } {
  const metal = clamp01(finish?.metal ?? 0);
  const shimmer = clamp01(finish?.shimmer ?? 0);
  let roughness = finish?.gloss === undefined ? familyRoughness : roughnessOf(finish.gloss);
  if (metal > 0 && roughness > FINISH.roughnessMetal) roughness += (FINISH.roughnessMetal - roughness) * FINISH.metalPull * metal;
  return { roughness, metalness: metal * FINISH.metalnessMax, shimmer };
}

/** The flake hash, in TypeScript: the same formula as the GLSL's `fabricFinishHash`. Returns uint32. */
export function flakeHash(x: number, y: number, z: number): number {
  let h = (Math.imul(x | 0, 1597334673) ^ Math.imul(y | 0, 3812015801) ^ Math.imul(z | 0, 2798796415)) >>> 0;
  // PCG output step
  const state = (Math.imul(h, 747796405) + 2891336453) >>> 0;
  const word = Math.imul(((state >>> ((state >>> 28) + 4)) ^ state) >>> 0, 277803737) >>> 0;
  h = ((word >>> 22) ^ word) >>> 0;
  return h;
}

/** A cell's flake, as the shader reads it: whether it holds one at this SHIMMER, its centre in the cell (0..1 each) and its tilt's seed. */
export function flakeCell(cx: number, cy: number, cz: number, amount: number): { readonly flake: boolean; readonly centre: readonly [number, number, number] } {
  const h = flakeHash(cx, cy, cz);
  const present = (h & 0xffff) / 65536 < FINISH.flakeFraction * clamp01(amount);
  const h2 = flakeHash(cx + 101, cy + 211, cz + 307);
  return { flake: present, centre: [(h2 & 0x3ff) / 1023, ((h2 >>> 10) & 0x3ff) / 1023, ((h2 >>> 20) & 0x3ff) / 1023] };
}

/** GLSL ES 3.00 for the fragment shader: functions only, names prefixed `fabricFinish`. */
export function finishGlsl(): string {
  const v3 = (a: readonly number[]) => `vec3(${a.map((n) => n.toFixed(3)).join(', ')})`;
  return `
uint fabricFinishHash(ivec3 c) {
  uint h = (uint(c.x) * 1597334673u) ^ (uint(c.y) * 3812015801u) ^ (uint(c.z) * 2798796415u);
  uint state = h * 747796405u + 2891336453u;
  uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

// xyz: a tilt to add to the VIEW-space normal; w: how much of this pixel is a flake (0..1), faded out under ~2 pixels.
vec4 fabricFinishFlake(vec3 place, float cell, float amount) {
  vec3 q = place / cell;
  ivec3 c = ivec3(floor(q));
  uint h = fabricFinishHash(c);
  float present = float((h & 65535u)) / 65536.0 < ${FINISH.flakeFraction.toFixed(3)} * clamp(amount, 0.0, 1.0) ? 1.0 : 0.0;
  uint h2 = fabricFinishHash(c + ivec3(101, 211, 307));
  vec3 centre = vec3(float(h2 & 1023u), float((h2 >> 10u) & 1023u), float((h2 >> 20u) & 1023u)) / 1023.0;
  float d = length(fract(q) - centre);
  float dot3 = 1.0 - smoothstep(${(FINISH.flakeRadius * 0.7).toFixed(3)}, ${FINISH.flakeRadius.toFixed(3)}, d);
  // a flake's diameter in screen pixels: its cell over the pixel's footprint in the same units
  float px = max(length(fwidth(place)), 1e-9);
  float fade = smoothstep(1.0, 2.0, ${(2 * FINISH.flakeRadius).toFixed(3)} * cell / px);
  vec3 tilt = (vec3(float((h >> 16u) & 255u), float((h >> 8u) & 255u), float(h & 255u)) / 255.0 - 0.5) * 2.0 * ${FINISH.flakeTilt.toFixed(3)};
  return vec4(tilt, present * dot3 * fade);
}

// a soft studio seen along a VIEW-space reflection direction, in linear light
vec3 fabricFinishStudio(vec3 reflectView, float roughness, mat4 viewMatrix) {
  vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float h = dot(normalize(reflectView), up);
  float soft = mix(0.08, 0.9, clamp(roughness, 0.0, 1.0));
  vec3 top = ${v3(FINISH.studioTop)}, horizon = ${v3(FINISH.studioHorizon)}, floorC = ${v3(FINISH.studioFloor)};
  vec3 sky = mix(horizon, top, smoothstep(0.1 - soft, 0.1 + soft + 0.4, h));
  vec3 col = mix(floorC, sky, smoothstep(-0.05 - soft, 0.05 + soft, h));
  vec3 meanC = 0.5 * (top + horizon) * 0.5 + 0.25 * floorC;
  col = mix(col, meanC, smoothstep(0.5, 1.0, roughness) * 0.7);
  return col * ${FINISH.studioStrength.toFixed(3)};
}
`;
}
