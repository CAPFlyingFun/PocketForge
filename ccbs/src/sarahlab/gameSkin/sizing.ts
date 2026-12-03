/**
 * HOW FINE THE GAME SKIN IS, PLACE BY PLACE: an edge length for each point of her full skin (metres). Where she curves
 * tightly -- a finger, her navel's rim, her lips -- an edge is no longer than `curveShare` of how tightly she curves there;
 * where Joshua asked for her detail kept (her face, hands, navel, breasts and nipples, her opening: 2026-11-16, "keep the
 * (opening, belly/bellybutton, breasts/nipples, and head) at full quality... we forgot to add the hands in") it is a
 * share of the rest (`region`); it grows no faster than `grade` from one place to the next, so the triangles change size
 * gently; and the whole is scaled so the skin comes out at the number of points asked for (`sizedFor`).
 * Pure: plain arrays in, a Float64Array out.
 */

export interface SizingInput {
  /** Her skin welded (a point a place), and its triangles. */
  readonly pos: ArrayLike<number>;
  readonly index: ArrayLike<number>;
  /** Her skin's facing at each point (unit). */
  readonly normal: ArrayLike<number>;
  /** A share for each point: 1 as the rest of her, less where her detail is kept (0..1). */
  readonly region: ArrayLike<number>;
  /** The least share her curvature may bring a point to (none where not said). */
  readonly floor?: ArrayLike<number>;
}

export const SIZING = Object.freeze({
  /** An edge is at most this share of her skin's radius of curvature there (GAME TUNING). */
  curveShare: 0.9,
  /** How fast the size may grow along her: a metre of her lets it grow this many metres (GAME TUNING). */
  grade: 0.3,
  /** No edge shorter than this, however fine she is there (metres; GAME TUNING). */
  least: 0.0018,
  /** Nor longer (metres; GAME TUNING). */
  most: 0.08,
});

/** A point's radius of curvature from her own normals: the tightest of its edges' turns (metres). Evened over two rings. */
export function curvatureRadius(input: SizingInput): Float64Array {
  const P = input.pos, I = input.index, N = input.normal, n = P.length / 3;
  const k = new Float64Array(n);
  for (let t = 0; t < I.length; t += 3) for (let c = 0; c < 3; c++) {
    const a = I[t + c], b = I[t + (c + 1) % 3];
    const d = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    if (d < 1e-9) continue;
    const dot = Math.max(-1, Math.min(1, N[a * 3] * N[b * 3] + N[a * 3 + 1] * N[b * 3 + 1] + N[a * 3 + 2] * N[b * 3 + 2]));
    const turn = Math.acos(dot) / d;
    if (turn > k[a]) k[a] = turn;
    if (turn > k[b]) k[b] = turn;
  }
  // (a point's own reading is noisy: the mean of it and its neighbours, twice)
  const nb: number[][] = Array.from({ length: n }, () => []);
  for (let t = 0; t < I.length; t += 3) for (let c = 0; c < 3; c++) nb[I[t + c]].push(I[t + (c + 1) % 3], I[t + (c + 2) % 3]);
  let cur = k;
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float64Array(n);
    for (let v = 0; v < n; v++) { let s = cur[v], m = 1; for (const x of nb[v]) { s += cur[x]; m++; } next[v] = s / m; }
    cur = next;
  }
  const r = new Float64Array(n);
  for (let v = 0; v < n; v++) r[v] = cur[v] > 1e-9 ? 1 / cur[v] : Infinity;
  return r;
}

/** Sizes no faster-growing than `grade` along her edges: each the least of its own and any point's plus the way between. */
export function graded(input: SizingInput, size: Float64Array, grade: number): Float64Array {
  const P = input.pos, I = input.index, n = size.length, out = Float64Array.from(size);
  const nb: number[][] = Array.from({ length: n }, () => []);
  for (let t = 0; t < I.length; t += 3) for (let c = 0; c < 3; c++) { const a = I[t + c], b = I[t + (c + 1) % 3]; nb[a].push(b); nb[b].push(a); }
  // (Dijkstra's way: the smallest first, each setting its neighbours' bound once)
  const heap: number[] = [], at = new Int32Array(n).fill(-1);
  const less = (i: number, j: number) => out[heap[i]] < out[heap[j]];
  const swap = (i: number, j: number) => { const x = heap[i]; heap[i] = heap[j]; heap[j] = x; at[heap[i]] = i; at[heap[j]] = j; };
  const up = (i: number) => { while (i > 0) { const p = (i - 1) >> 1; if (!less(i, p)) break; swap(i, p); i = p; } };
  const down = (i: number) => { for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && less(l, m)) m = l; if (r < heap.length && less(r, m)) m = r; if (m === i) break; swap(i, m); i = m; } };
  for (let v = 0; v < n; v++) { heap.push(v); at[v] = heap.length - 1; up(heap.length - 1); }
  const done = new Uint8Array(n);
  while (heap.length) {
    const v = heap[0];
    swap(0, heap.length - 1); heap.pop(); at[v] = -1; if (heap.length) down(0);
    done[v] = 1;
    for (const x of nb[v]) {
      if (done[x]) continue;
      const d = Math.hypot(P[v * 3] - P[x * 3], P[v * 3 + 1] - P[x * 3 + 1], P[v * 3 + 2] - P[x * 3 + 2]);
      const bound = out[v] + grade * d;
      if (bound < out[x]) { out[x] = bound; up(at[x]); }
    }
  }
  return out;
}

/** How many points a skin of these sizes comes to: her area over an even triangle's, two triangles a point. */
export function pointsFor(input: SizingInput, size: ArrayLike<number>): number {
  const P = input.pos, I = input.index;
  let tris = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    const L = (size[I[t]] + size[I[t + 1]] + size[I[t + 2]]) / 3;
    tris += area / ((Math.sqrt(3) / 4) * L * L);
  }
  return tris / 2;
}

/**
 * The sizes for a skin of about `points` points: each point's share (`region`, and its curvature's) times one length found
 * by halving, held between `least` and `most`, graded.
 */
export function sizedFor(input: SizingInput, points: number, tune: Partial<typeof SIZING> = {}, radiusOf?: (radius: Float64Array) => void): { size: Float64Array; length: number; predicted: number } {
  const at = sizesAt(input, tune, radiusOf);
  let lo = 0.001, hi = 0.2;
  for (let k = 0; k < 40; k++) { const mid = Math.sqrt(lo * hi); if (pointsFor(input, at(mid)) > points) lo = mid; else hi = mid; }
  const size = at(hi);
  return { size, length: hi, predicted: pointsFor(input, size) };
}

/**
 * The sizes at one length (`sizedFor`'s, found for another skin): what a skin with some region made finer than another's
 * comes to, the rest of her sized exactly as that other's (`make.mts`: the 8k's hands, the rest of her as the 8k's own).
 */
export function sizedAt(input: SizingInput, length: number, tune: Partial<typeof SIZING> = {}, radiusOf?: (radius: Float64Array) => void): { size: Float64Array; length: number; predicted: number } {
  const size = sizesAt(input, tune, radiusOf)(length);
  return { size, length, predicted: pointsFor(input, size) };
}

/** Each point's size at a length: its share of it, held between `least` and `most`, graded. */
function sizesAt(input: SizingInput, tune: Partial<typeof SIZING>, radiusOf?: (radius: Float64Array) => void): (length: number) => Float64Array {
  const s = { ...SIZING, ...tune }, n = input.pos.length / 3, radius = curvatureRadius(input);
  // (a caller may put right a radius its surface reads wrongly: `make.mts` gives the skin laid round a finger's closed side
  // its finger's)
  radiusOf?.(radius);
  // (a share a point: its region's, or its curvature's against a centimetre, whichever is the less)
  const share = new Float64Array(n);
  for (let v = 0; v < n; v++) share[v] = Math.max(input.floor?.[v] ?? 0, Math.min(input.region[v], (s.curveShare * radius[v]) / 0.01));
  return (length: number) => {
    const raw = new Float64Array(n);
    for (let v = 0; v < n; v++) raw[v] = Math.min(s.most, Math.max(s.least, length * share[v]));
    return graded(input, raw, s.grade);
  };
}
