/**
 * BODY DETAIL THROUGH CLOTHES (Joshua, 2026-11-29, of the male base model's painted shirt: "can we have the options to
 * smoother his chest area to not see the muscles/abs? Maybe add a fabric show like how we have the navel, breasts, etc…
 * per fabric which can show more of less with manual override?").
 *
 * A shirt painted on a body is that body's skin, and shows every groove of it: his abs, the line between his pecs, the
 * edge under them. Real cloth bridges those. So, as BREAST and NAVEL DETAIL soften her nipples and navel under paint
 * (`bodyDetail.ts`), BODY DETAIL softens the shape of the TRUNK under what is worn: a smooth copy of the trunk is worked
 * out once a body (here), and the room lays the difference as a shape field (`shape:bodySmooth`), scaled at each point by
 * how much paint covers it and how much of the body that paint hides (`scaledField`; AUTO by its fabric,
 * `detailMaterials.ts` `autoBody`, or the outfit's own number). Bare skin is never moved.
 *
 * THE SMOOTH COPY: at each point of the trunk, the quadric surface fitted to the skin round it (a Gaussian `sigma` wide,
 * every point within `reach` sigmas that faces the same way and is not an arm, a hand or the head), and the point taken to
 * it, its facing the surface's. A dome -- his pecs, her belly -- is a quadric and is kept; what is smaller than the window
 * -- the grooves between his abs, the edge under his pecs -- is not. Her nipples and navel are their own (BREAST and NAVEL
 * DETAIL): each is left out of the fit and out of the field. Her breasts are left as they are -- the CHEST is not smoothed
 * on her (`chest: false`): her bust and the crease under it are approved shapes, and a top's own cut and bridge are laid
 * on them (`topCut.ts`, `cleavageBridge.ts`).
 *
 * Pure arithmetic over plain arrays, in whatever units the positions are in (every length is a share of the trunk).
 */
import { BODY_REGIONS, type BodyMap } from './bodyRegions';
import { DETAIL_RADII } from './bodyDetail';
import type { Steps } from '../actor/insideSkin';
import { PointGrid as Grid } from './pointGrid';

export const BODY_SMOOTH = Object.freeze({
  /** the fit's Gaussian width, of the trunk's length (hip joints to the base of the neck): GAME TUNING */
  sigma: 0.05,
  /** points within this many sigmas are fitted */
  reach: 2.2,
  /** a point fitted faces the point's own way by this much at least (the inside of an arm beside the trunk does not) */
  facing: 0.35,
  /** the field eases in from the edge of the trunk over this much of its length (from its neck, arms, seat and legs) */
  fade: 0.08,
  /** fewer points than this round a point, and it is left as it is */
  least: 16,
  /** the trunk's regions; the chest only where it is asked for (`chest`) */
  trunk: Object.freeze(['chest', 'belly', 'upperBack', 'lowerBack', 'hips']),
  /** never fitted to: an arm below the shoulder, a hand, the head */
  never: Object.freeze(['forearmL', 'forearmR', 'handL', 'handR', 'face', 'scalp']),
  /** a nipple's own area (BREAST DETAIL's), of the trunk's length: out of the fit within the first, the field easing in to the second */
  nipple: Object.freeze([DETAIL_RADII.areola * 1.2, DETAIL_RADII.ring * 1.15] as const),
  /** the navel's own area (NAVEL DETAIL's): out of the fit within the first, the field easing in to the second */
  navel: Object.freeze([DETAIL_RADII.navel, DETAIL_RADII.navel * 1.8] as const),
});

export interface BodySmoothInput {
  readonly map: BodyMap;
  /** rest positions and normals, three a point */
  readonly rest: ArrayLike<number>;
  readonly normal: ArrayLike<number>;
  /** the trunk's length in the positions' units */
  readonly trunkLength: number;
  /** points that are a nipple (-1: none found) and the navel (-1: none) */
  readonly nipples: readonly number[];
  readonly navel: number;
  /** whether the chest is smoothed (his pecs: yes; her bust: no) */
  readonly chest: boolean;
  /** numbers other than BODY_SMOOTH's (a probe's) */
  readonly tune?: Partial<{ sigma: number; reach: number; facing: number; fade: number }>;
}

/** The trunk made smooth: each point it moves, by all of it (`pos`, `nrm`: its move and its facing's, each times `mask`). */
export interface BodySmooth {
  readonly index: Uint32Array;
  readonly pos: Float32Array;
  readonly nrm: Float32Array;
  /** how much of the field each point takes, before what is worn scales it (its trunk's edge, a nipple's, the navel's) */
  readonly mask: Float32Array;
  /** the longest move, in the positions' units */
  readonly most: number;
}

const smooth01 = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The trunk's smooth copy, as a field at full strength (see the header), worked out at once. */
export function bodySmoothing(input: BodySmoothInput): BodySmooth {
  const steps = bodySmoothingSteps(input);
  for (;;) { const r = steps.next(); if (r.done) return r.value; }
}

/**
 * The same, a few hundred points a step (`Steps`, as insideSkin.ts's): MEASURED 2026-11-29 on the male base model, 19,886
 * points fitted in 2.4 s on the build machine -- a page that is to go on drawing works it out a slice at a time.
 */
export function* bodySmoothingSteps(input: BodySmoothInput, each = 400): Steps<BodySmooth> {
  const { map, rest: P, normal: N, trunkLength: T } = input;
  const n = map.region.length;
  const t = { ...BODY_SMOOTH, ...(input.tune ?? {}) };
  const sigma = t.sigma * T, R = t.reach * sigma, fade = t.fade * T;
  const id = (v: number) => BODY_REGIONS[map.region[v] - 1]?.id ?? '';
  const trunkSet = new Set(input.chest ? t.trunk : t.trunk.filter((r) => r !== 'chest')), never = new Set(t.never);
  const dist = (v: number, c: number) => Math.hypot(P[v * 3] - P[c * 3], P[v * 3 + 1] - P[c * 3 + 1], P[v * 3 + 2] - P[c * 3 + 2]);
  const nipples = input.nipples.filter((c) => c >= 0), navel = input.navel;
  const nip0 = BODY_SMOOTH.nipple[0] * T, nip1 = BODY_SMOOTH.nipple[1] * T, nav0 = BODY_SMOOTH.navel[0] * T, nav1 = BODY_SMOOTH.navel[1] * T;
  // what is fitted to, and what is moved (the mask)
  const used: number[] = [], inTrunk = new Uint8Array(n), notTrunk: number[] = [];
  for (let v = 0; v < n; v++) {
    const r = id(v);
    if (trunkSet.has(r)) inTrunk[v] = 1; else notTrunk.push(v);
    if (never.has(r) || !r) continue;
    if (nipples.some((c) => dist(v, c) < nip0)) continue;
    if (navel >= 0 && dist(v, navel) < nav0) continue;
    used.push(v);
  }
  const fitGrid = new Grid(P, R, used), edgeGrid = new Grid(P, fade, notTrunk);
  const mask = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    if (!inTrunk[v]) continue;
    let near = fade * fade;
    edgeGrid.near(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], fade, (_u, d2) => { if (d2 < near) near = d2; });
    let m = smooth01(0, fade, Math.sqrt(near));
    for (const c of nipples) m *= smooth01(nip0, nip1, dist(v, c));
    if (navel >= 0) m *= smooth01(nav0, nav1, dist(v, navel));
    mask[v] = m;
  }
  const idx: number[] = [], pos: number[] = [], nrm: number[] = [];
  const A = new Float64Array(36), B = new Float64Array(6), f = new Float64Array(6);
  let most = 0, visited = 0;
  for (let v = 0; v < n; v++) {
    const m = mask[v];
    if (!(m > 0)) continue;
    if (++visited % each === 0) yield;
    const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2], vx = N[v * 3], vy = N[v * 3 + 1], vz = N[v * 3 + 2];
    // the frame: the points' weighted facing
    let nx = 0, ny = 0, nz = 0, count = 0;
    const pts: number[] = [], ws: number[] = [];
    fitGrid.near(px, py, pz, R, (u, d2) => {
      const ux = N[u * 3], uy = N[u * 3 + 1], uz = N[u * 3 + 2];
      if (ux * vx + uy * vy + uz * vz < t.facing) return;
      const w = Math.exp(-d2 / (2 * sigma * sigma));
      pts.push(u); ws.push(w); nx += w * ux; ny += w * uy; nz += w * uz; count++;
    });
    if (count < t.least) continue;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    let ax = Math.abs(nx) < 0.9 ? 1 : 0, ay = Math.abs(nx) < 0.9 ? 0 : 1, az = 0;
    const an = ax * nx + ay * ny + az * nz; ax -= an * nx; ay -= an * ny; az -= an * nz;
    const al = Math.hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al;
    const bx = ny * az - nz * ay, by = nz * ax - nx * az, bz = nx * ay - ny * ax;
    A.fill(0); B.fill(0);
    for (let k = 0; k < pts.length; k++) {
      const u = pts[k], w = ws[k], dx = P[u * 3] - px, dy = P[u * 3 + 1] - py, dz = P[u * 3 + 2] - pz;
      const a = (dx * ax + dy * ay + dz * az) / sigma, b = (dx * bx + dy * by + dz * bz) / sigma, h = dx * nx + dy * ny + dz * nz;
      f[0] = 1; f[1] = a; f[2] = b; f[3] = a * a; f[4] = a * b; f[5] = b * b;
      for (let i = 0; i < 6; i++) { B[i] += w * f[i] * h; for (let j = i; j < 6; j++) A[i * 6 + j] += w * f[i] * f[j]; }
    }
    for (let i = 0; i < 6; i++) for (let j = 0; j < i; j++) A[i * 6 + j] = A[j * 6 + i];
    // (a little ridge on the curvature terms: a fit along a thin strip of points is held flat across it)
    const ridge = 1e-3 * A[0];
    A[3 * 6 + 3] += ridge; A[4 * 6 + 4] += ridge; A[5 * 6 + 5] += ridge;
    const q = solve6(A, B);
    if (!q) continue;
    // the point taken to the surface (it is the frame's origin), its facing the surface's there
    const h0 = q[0], du = q[1] / sigma, dw = q[2] / sigma;
    let fx = nx - du * ax - dw * bx, fy = ny - du * ay - dw * by, fz = nz - du * az - dw * bz;
    const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
    const mx = h0 * nx, my = h0 * ny, mz = h0 * nz;
    if (!Number.isFinite(mx + my + mz + fx + fy + fz)) continue;
    idx.push(v);
    pos.push(mx * m, my * m, mz * m);
    nrm.push((fx - vx) * m, (fy - vy) * m, (fz - vz) * m);
    most = Math.max(most, Math.abs(h0) * m);
  }
  return { index: Uint32Array.from(idx), pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), mask, most };
}

/**
 * The field as laid on a body: the smooth copy's move at each point times `hide` there (0: none of it, 1: all of it --
 * how much paint covers the point and how much of the body that paint hides). Points `hide` gives nothing are left out.
 */
export function scaledField(s: BodySmooth, hide: ArrayLike<number>): { index: Uint32Array; pos: Float32Array; nrm: Float32Array } {
  let count = 0;
  for (let k = 0; k < s.index.length; k++) if (hide[s.index[k]] > 0) count++;
  const index = new Uint32Array(count), pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3);
  let o = 0;
  for (let k = 0; k < s.index.length; k++) {
    const h = Math.min(1, hide[s.index[k]]);
    if (!(h > 0)) continue;
    index[o] = s.index[k];
    for (let c = 0; c < 3; c++) { pos[o * 3 + c] = s.pos[k * 3 + c] * h; nrm[o * 3 + c] = s.nrm[k * 3 + c] * h; }
    o++;
  }
  return { index, pos, nrm };
}

/** A 6x6 symmetric solve by Gaussian elimination with partial pivoting; null when singular. */
function solve6(A: Float64Array, B: Float64Array): number[] | null {
  const m = Array.from({ length: 6 }, (_, i) => [A[i * 6], A[i * 6 + 1], A[i * 6 + 2], A[i * 6 + 3], A[i * 6 + 4], A[i * 6 + 5], B[i]]);
  for (let col = 0; col < 6; col++) {
    let piv = col;
    for (let r = col + 1; r < 6; r++) if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
    if (Math.abs(m[piv][col]) < 1e-18) return null;
    [m[col], m[piv]] = [m[piv], m[col]];
    for (let r = 0; r < 6; r++) {
      if (r === col) continue;
      const k = m[r][col] / m[col][col];
      for (let c = col; c < 7; c++) m[r][c] -= k * m[col][c];
    }
  }
  return m.map((row, i) => row[6] / row[i]);
}
