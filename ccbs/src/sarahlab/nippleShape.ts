/**
 * HER NIPPLES, FLAT TO OUT (Joshua, 2026-11-28: "can we also make the nipples adjustable from flat to out (a slider 0-200%
 * normal is 100% like the belly)"). The NIPPLES control (actor/bodyShape.ts), 100 as she is:
 *   - ABOVE 100 her nipple and areola stand out of her breast: one shape field on her rest shape, `shape:nipples`, laid at
 *     (NIPPLES - 100) / 100 -- at 200% her nipple 5 mm out and her areola raised 1.5 mm round it (`NIPPLES.nipple`,
 *     `.areola`);
 *   - BELOW 100 they lie flat: her body file's breast is smooth there (MEASURED 2026-11-28, her profile through each areola:
 *     no step of a millimetre), her nipple is her skin's picture and its normal map; so the normal map's relief over her
 *     areola is eased toward her skin's own smooth facing, to none at 0% (`skinDetail.ts`, `nippleRelief`).
 * Where they are: the middle of each areola as her EVEN skin's colour has it (MEASURED 2026-11-28: the points of her chest
 * whose red stands 25 over her skin's there, 242 and 231 of them, half within 6.5 mm of their middle, nine tenths within
 * 13) -- not the most forward point of her breast, 16 mm nearer her middle.
 * Pure: plain arrays in, plain arrays out (rest metres).
 */

type V3 = readonly [number, number, number];

/** Its field's name: laid by the room on her rest shape as she loads (it is not in her body file). */
export const NIPPLES_FIELD = 'shape:nipples';

export const NIPPLES = Object.freeze({
  /** each areola's middle, her left then her right (rest metres; MEASURED, above) */
  at: [[0.1034, 1.2811, 0.0684], [-0.1032, 1.2806, 0.0685]] as readonly V3[],
  /** her nipple and her areola at 200%: how far out each stands at its middle and how wide it is (metres; GAME TUNING) */
  nipple: { r: 0.0045, h: 0.005 },
  areola: { r: 0.013, h: 0.0015 },
  /** where her normal map's relief is eased off below 100%: all within `r`, none past `r + fade` (metres; GAME TUNING) */
  relief: { r: 0.013, fade: 0.005 },
});

export interface NippleField {
  /** her points moved (her file's own), how far at a weight of 1 (rest metres, three a point), and her facing's change there */
  readonly index: Uint32Array;
  readonly move: Float32Array;
  readonly normal: Float32Array;
  /** the most a point is moved (metres) */
  readonly most: number;
}

/** A smooth hump, 1 at its middle and 0 with no slope at its rim (`t` its share of the way out). */
const hump = (t: number) => (t >= 1 ? 0 : (1 - t * t) * (1 - t * t));

export function nippleField(rest: ArrayLike<number>, index: ArrayLike<number>, normal: ArrayLike<number>, o = NIPPLES): NippleField {
  const n = rest.length / 3, move = new Float64Array(n * 3);
  let most = 0;
  for (const c of o.at) {
    // her skin's facing round it (within twice the areola), and each point's place on the plane square to it
    const f = [0, 0, 0];
    for (let v = 0; v < n; v++) {
      const d = Math.hypot(rest[v * 3] - c[0], rest[v * 3 + 1] - c[1], rest[v * 3 + 2] - c[2]);
      if (d < 2 * o.areola.r && normal[v * 3 + 2] > 0) for (let k = 0; k < 3; k++) f[k] += normal[v * 3 + k];
    }
    const fl = Math.hypot(f[0], f[1], f[2]) || 1; f[0] /= fl; f[1] /= fl; f[2] /= fl;
    for (let v = 0; v < n; v++) {
      const dx = rest[v * 3] - c[0], dy = rest[v * 3 + 1] - c[1], dz = rest[v * 3 + 2] - c[2];
      // (her breast's own front only: the skin facing her way, near the plane)
      if (Math.hypot(dx, dy, dz) > o.areola.r * 1.5 || normal[v * 3] * f[0] + normal[v * 3 + 1] * f[1] + normal[v * 3 + 2] * f[2] < 0.3) continue;
      const along = dx * f[0] + dy * f[1] + dz * f[2], across = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along));
      const h = o.nipple.h * hump(across / o.nipple.r) + o.areola.h * hump(across / o.areola.r);
      if (h <= 0) continue;
      for (let k = 0; k < 3; k++) move[v * 3 + k] += h * f[k];
      most = Math.max(most, h);
    }
  }
  // her facing as it turns, worked out on her triangles before and after (her copies at a seam alike: each by its own
  // triangles, as her file has her normals)
  const after = Float64Array.from(rest as ArrayLike<number>);
  for (let i = 0; i < n * 3; i++) after[i] += move[i];
  const before = facings(rest, index, n), now = facings(after, index, n);
  const out: number[] = [];
  for (let v = 0; v < n; v++) if (move[v * 3] || move[v * 3 + 1] || move[v * 3 + 2] || Math.abs(now[v * 3] - before[v * 3]) + Math.abs(now[v * 3 + 1] - before[v * 3 + 1]) + Math.abs(now[v * 3 + 2] - before[v * 3 + 2]) > 1e-6) out.push(v);
  const idx = Uint32Array.from(out), mv = new Float32Array(idx.length * 3), nr = new Float32Array(idx.length * 3);
  idx.forEach((v, k) => { for (let c = 0; c < 3; c++) { mv[k * 3 + c] = move[v * 3 + c]; nr[k * 3 + c] = now[v * 3 + c] - before[v * 3 + c]; } });
  return { index: idx, move: mv, normal: nr, most };
}

/** Each point's facing from the triangles round its PLACE (its copies at her texture's seams summed together), unit. */
function facings(P: ArrayLike<number>, index: ArrayLike<number>, n: number): Float64Array {
  const key = new Map<string, number>(), place = new Uint32Array(n);
  for (let v = 0; v < n; v++) { const k = `${(+P[v * 3]).toFixed(6)},${(+P[v * 3 + 1]).toFixed(6)},${(+P[v * 3 + 2]).toFixed(6)}`; let p = key.get(k); if (p === undefined) { p = key.size; key.set(k, p); } place[v] = p; }
  const S = new Float64Array(key.size * 3);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const i of [index[t], index[t + 1], index[t + 2]]) { const p = place[i] * 3; S[p] += nx; S[p + 1] += ny; S[p + 2] += nz; }
  }
  const out = new Float64Array(n * 3);
  for (let v = 0; v < n; v++) { const p = place[v] * 3, l = Math.hypot(S[p], S[p + 1], S[p + 2]) || 1; out[v * 3] = S[p] / l; out[v * 3 + 1] = S[p + 1] / l; out[v * 3 + 2] = S[p + 2] / l; }
  return out;
}
