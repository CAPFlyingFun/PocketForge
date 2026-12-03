/**
 * WHAT OF A GAME SKIN HER SHOES COVER (pure). A game skin lies within millimetres of her skin, and her sneakers are built round
 * her own foot (sneakers.ts): drawn with them in a game, a coarse game skin's foot can stand out through a shoe where the shoe
 * fits close. So the dressed file leaves out of the game skin the triangles her shoes cover (all three points covered): skin
 * under each shoe's rim, by more than `SHOE_CUT.margin`.
 *
 * A shoe's RIM, round the middle of its collar (her ankle's opening): in each of `bins` directions round her, the highest of the
 * shoe there -- the collar at her heel and sides, the tongue's top in front. A point of the game skin is covered by a shoe when
 * it lies, in its direction round that middle, under the rim by `margin`, and no further out from the middle than the shoe
 * reaches in that direction (and a little more: `reach`). In her rest frame, metres, y up.
 */

/** GAME TUNING: how far under the rim the game skin is kept (the collar's padding hides it), and how far past the shoe's outline. */
export const SHOE_CUT = Object.freeze({ margin: 0.015, reach: 0.006, bins: 36 });

export interface ShoeOutline {
  /** The middle of its collar, x and z. */
  readonly middle: readonly [number, number];
  /** In each direction round the middle: the highest of the shoe, and how far out it reaches. */
  readonly rim: Float32Array;
  readonly out: Float32Array;
  readonly bins: number;
  /** Its lowest and highest, and its box across. */
  readonly low: number;
  readonly high: number;
  readonly box: readonly [number, number, number, number];
}

const binOf = (dx: number, dz: number, bins: number) => {
  const a = Math.atan2(dz, dx);
  return ((Math.floor(((a + Math.PI) / (2 * Math.PI)) * bins) % bins) + bins) % bins;
};

/**
 * A shoe's outline from its points (rest metres) and which of them are its collar's (their middle is the ankle's opening).
 * A direction no point of the shoe falls in takes the nearer of its neighbours' numbers.
 */
export function shoeOutline(position: ArrayLike<number>, collar: ArrayLike<number>, bins = SHOE_CUT.bins): ShoeOutline {
  let mx = 0, mz = 0;
  for (let k = 0; k < collar.length; k++) { mx += position[collar[k] * 3]; mz += position[collar[k] * 3 + 2]; }
  if (!collar.length) throw new Error('a shoe with no collar has no middle');
  mx /= collar.length; mz /= collar.length;
  const rim = new Float32Array(bins).fill(-Infinity), out = new Float32Array(bins).fill(-Infinity);
  let low = Infinity, high = -Infinity, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let v = 0; v < position.length / 3; v++) {
    const x = position[v * 3], y = position[v * 3 + 1], z = position[v * 3 + 2], dx = x - mx, dz = z - mz, b = binOf(dx, dz, bins);
    if (y > rim[b]) rim[b] = y;
    const r = Math.hypot(dx, dz);
    if (r > out[b]) out[b] = r;
    low = Math.min(low, y); high = Math.max(high, y);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  for (const a of [rim, out]) {
    for (let pass = 0; pass < bins && a.some((x) => x === -Infinity); pass++) {
      const was = Float32Array.from(a);
      for (let b = 0; b < bins; b++) if (was[b] === -Infinity) { const l = was[(b + bins - 1) % bins], r = was[(b + 1) % bins]; a[b] = Math.max(l, r); }
    }
  }
  return { middle: [mx, mz], rim, out, bins, low, high, box: [x0, x1, z0, z1] };
}

/** Each point (rest metres): 1 when one of the shoes covers it. */
export function coveredByShoes(points: ArrayLike<number>, shoes: readonly ShoeOutline[], margin = SHOE_CUT.margin, reach = SHOE_CUT.reach): Uint8Array {
  const n = points.length / 3, covered = new Uint8Array(n);
  for (let v = 0; v < n; v++) {
    const x = points[v * 3], y = points[v * 3 + 1], z = points[v * 3 + 2];
    for (const s of shoes) {
      if (y > s.high || y < s.low - 0.02 || x < s.box[0] - reach || x > s.box[1] + reach || z < s.box[2] - reach || z > s.box[3] + reach) continue;
      const dx = x - s.middle[0], dz = z - s.middle[1], b = binOf(dx, dz, s.bins);
      if (y < s.rim[b] - margin && Math.hypot(dx, dz) <= s.out[b] + reach) { covered[v] = 1; break; }
    }
  }
  return covered;
}

/** The triangles not wholly covered, and how many were left out. */
export function uncoveredTriangles(index: ArrayLike<number>, covered: Uint8Array): { index: Uint32Array; removed: number } {
  const kept: number[] = [];
  let removed = 0;
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    if (covered[a] && covered[b] && covered[c]) { removed++; continue; }
    kept.push(a, b, c);
  }
  return { index: Uint32Array.from(kept), removed };
}
