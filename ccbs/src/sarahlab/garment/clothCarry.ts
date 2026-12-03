/**
 * THE CLOTH CARRIED TO A NEW POSE AS IT HANGS (a fault found 2026-12-01, his cloth tee squatting; hers the same, milder).
 *
 * On a change of pose the room laid a cloth top afresh from its binding: each point at the spot of skin it was bound to
 * where it settled, standing, carried by that spot's own bones. Loose cloth is bound to whichever skin was nearest, and
 * neighbouring points of it to skin that the new pose moves apart: the underarm gusset to the side of the chest, the
 * sleeve sewn to it to the arm. Into SQUAT (his arms forward and out, hands to his knees) the seam between them was laid
 * at 40 to 50 times its length (MEASURED in the room, both bodies: 51x on his, 53x on hers), the sleeve torn from the
 * gusset; the cloth then pulled itself back over a second but round the wrong side of his arm, and the sleeves stayed
 * torn (pictured). Seated was clean: STAND to SIT is a move, and the cloth is worn through it.
 *
 * So a pose switch carries the cloth AS IT LAY in the pose before to the pose now, each point by a smooth blend of bones:
 * its bound skin spot's bones (its triangle's corners' weights, by its barycentrics), evened over the cloth itself
 * (`passes` rounds, each point half way to the mean of its neighbours on the cloth) -- so the gusset goes part of the way
 * with the arm, as the skin of the armpit does, and a sleeve's top part of the way with the chest -- then every point
 * taken out of the pose before by its blend (un-skinned) and into the pose now by the same blend (skinned): what three.js
 * does to a skinned vertex, on the cloth's own weights. The simulation takes it from there.
 *
 * Pure arithmetic over plain arrays (a pose's matrices as ClothSkin keeps them: 3 x 4 rows, 12 numbers a bone, and the
 * mesh's own world map); no three.js.
 */

/** A pose as the cloth's floor reads it: each bone's skinning map (bind -> posed, 12 numbers a bone, 3 x 4 rows) and the mesh's own map to the world (12 numbers). */
export interface PoseMatrices {
  readonly bones: Float64Array;
  readonly world: Float64Array;
}

/** Four bones a cloth point and their weights (summing to 1), by particle. */
export interface ClothWeights {
  readonly bone: Uint16Array;
  readonly weight: Float32Array;
}

/** The cloth's own neighbours, particle by particle (CSR: particle p's are `list[start[p]]` up to `list[start[p + 1]]`). */
export interface ClothGraph {
  readonly start: Uint32Array;
  readonly list: Uint32Array;
}

/**
 * Each particle's four bones: its bound spot's (the corners of `tri` by `bary`, three a particle, their `skinIndex` and
 * `skinWeight`, four a vertex), evened over the cloth `graph` `passes` times, the four heaviest kept and summed to 1.
 * `only`: the particles worked out (1; the rest are given none and read none -- what a cut leaves off); all when absent.
 * `remap`: a bone read as another (a top's cloth carried by her pelvis where her skin under it hangs from a thigh).
 */
export function clothWeights(tri: ArrayLike<number>, bary: ArrayLike<number>, count: number, skinIndex: ArrayLike<number>, skinWeight: ArrayLike<number>, graph: ClothGraph, passes: number, only?: ArrayLike<number>, remap?: ReadonlyMap<number, number>): ClothWeights {
  const on = (p: number) => !only || only[p] === 1;
  const boneAt = (i: number) => { const b = skinIndex[i]; return remap?.get(b) ?? b; };
  // the bones any bound spot hangs from, each a column
  const column = new Map<number, number>();
  for (let p = 0; p < count; p++) if (on(p)) for (let c = 0; c < 3; c++) {
    const v = tri[p * 3 + c];
    for (let k = 0; k < 4; k++) if (skinWeight[v * 4 + k] > 0 && !column.has(boneAt(v * 4 + k))) column.set(boneAt(v * 4 + k), column.size);
  }
  const K = Math.max(1, column.size), boneOf = new Uint16Array(K);
  for (const [b, j] of column) boneOf[j] = b;
  let W = new Float32Array(count * K), next = new Float32Array(count * K);
  const list: number[] = [];
  for (let p = 0; p < count; p++) if (on(p)) list.push(p);
  for (const p of list) for (let c = 0; c < 3; c++) {
    const v = tri[p * 3 + c], s = bary[p * 3 + c];
    if (!(s > 0)) continue;
    for (let k = 0; k < 4; k++) { const w = skinWeight[v * 4 + k]; if (w > 0) W[p * K + column.get(boneAt(v * 4 + k))!] += s * w; }
  }
  // evened over the cloth: half way to the mean of its neighbours (those worked out), `passes` times (a point with none
  // keeps its own)
  const S = graph.start, L = graph.list, nb = new Uint32Array(list.length + 1), nbList: number[] = [];
  list.forEach((p, i) => { nb[i] = nbList.length; for (let q = S[p]; q < S[p + 1]; q++) if (on(L[q])) nbList.push(L[q]); });
  nb[list.length] = nbList.length;
  const NB = Uint32Array.from(nbList);
  for (let pass = 0; pass < passes; pass++) {
    for (let i = 0; i < list.length; i++) {
      const p = list[i], a = nb[i], e = nb[i + 1], o = p * K;
      if (e === a) { for (let j = 0; j < K; j++) next[o + j] = W[o + j]; continue; }
      const h = 0.5 / (e - a);
      for (let j = 0; j < K; j++) next[o + j] = 0.5 * W[o + j];
      for (let q = a; q < e; q++) { const r = NB[q] * K; for (let j = 0; j < K; j++) next[o + j] += h * W[r + j]; }
    }
    const t = W; W = next; next = t;
  }
  // the four heaviest, summed to 1
  const bone = new Uint16Array(count * 4), weight = new Float32Array(count * 4), top = [0, 0, 0, 0], at = [0, 0, 0, 0];
  for (const p of list) {
    const o = p * K;
    let n = 0;
    for (let j = 0; j < K; j++) {
      const w = W[o + j];
      if (!(w > 0)) continue;
      if (n < 4) { top[n] = w; at[n] = j; n++; continue; }
      let low = 0; for (let k = 1; k < 4; k++) if (top[k] < top[low]) low = k;
      if (w > top[low]) { top[low] = w; at[low] = j; }
    }
    let sum = 0; for (let k = 0; k < n; k++) sum += top[k];
    for (let k = 0; k < 4; k++) { bone[p * 4 + k] = k < n ? boneOf[at[k]] : 0; weight[p * 4 + k] = k < n && sum > 0 ? top[k] / sum : 0; }
  }
  return { bone, weight };
}

/** The blend of four bones' maps (3 x 4 rows, 12 numbers) by `w`, into `out`. */
function blend(bones: Float64Array, cw: ClothWeights, p: number, out: Float64Array): void {
  out.fill(0);
  for (let k = 0; k < 4; k++) {
    const w = cw.weight[p * 4 + k];
    if (w === 0) continue;
    const o = cw.bone[p * 4 + k] * 12;
    for (let i = 0; i < 12; i++) out[i] += w * bones[o + i];
  }
}

/** `m` (3 x 4 rows) inverted into `out`; false when it has no inverse. */
export function invertAffine(m: ArrayLike<number>, out: Float64Array): boolean {
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
  if (!(Math.abs(det) > 1e-12)) return false;
  const k = 1 / det;
  out[0] = A * k; out[1] = (c * h - b * i) * k; out[2] = (b * f - c * e) * k;
  out[4] = B * k; out[5] = (a * i - c * g) * k; out[6] = (c * d - a * f) * k;
  out[8] = C * k; out[9] = (b * g - a * h) * k; out[10] = (a * e - b * d) * k;
  const tx = m[3], ty = m[7], tz = m[11];
  out[3] = -(out[0] * tx + out[1] * ty + out[2] * tz);
  out[7] = -(out[4] * tx + out[5] * ty + out[6] * tz);
  out[11] = -(out[8] * tx + out[9] * ty + out[10] * tz);
  return true;
}

/** `m` (3 x 4 rows) applied to (x, y, z), into `out` at `o`. */
function apply(m: ArrayLike<number>, x: number, y: number, z: number, out: Float32Array | Float64Array, o: number): void {
  out[o] = m[0] * x + m[1] * y + m[2] * z + m[3];
  out[o + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
  out[o + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
}

/**
 * The cloth `x` (world, three a slot, `count` slots; slot i is particle `order[i]`) as it lay in pose `from`, carried to
 * pose `to`: each point out of `from` by its blend of bones (`weights`) and into `to` by its blend there (`toWeights`,
 * the same when absent: her skin's weights can change with her pose, and a point then goes as the skin under it goes).
 * Into `out`; a point whose blend has no inverse stays where it was.
 */
export function carryCloth(x: ArrayLike<number>, order: ArrayLike<number>, count: number, weights: ClothWeights, from: PoseMatrices, to: PoseMatrices, out: Float32Array, toWeights: ClothWeights = weights): Float32Array {
  const fromWorld = new Float64Array(12), S = new Float64Array(12), Sinv = new Float64Array(12), y = new Float64Array(3), r = new Float64Array(3), z = new Float64Array(3);
  const world = invertAffine(from.world, fromWorld);
  for (let i = 0; i < count; i++) {
    const o = i * 3, p = order[i];
    out[o] = x[o]; out[o + 1] = x[o + 1]; out[o + 2] = x[o + 2];
    if (!world) continue;
    apply(fromWorld, x[o], x[o + 1], x[o + 2], y, 0);
    blend(from.bones, weights, p, S);
    if (!invertAffine(S, Sinv)) continue;
    apply(Sinv, y[0], y[1], y[2], r, 0);
    blend(to.bones, toWeights, p, S);
    apply(S, r[0], r[1], r[2], z, 0);
    apply(to.world, z[0], z[1], z[2], out, o);
  }
  return out;
}

/** The 3 x 3 part of `inv(a) * b` (3 x 4 rows each) into `out` (9, rows); false when `a` has no inverse. */
function relative(a: ArrayLike<number>, b: ArrayLike<number>, out: Float64Array): boolean {
  const inv = new Float64Array(12);
  if (!invertAffine(a, inv)) return false;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[r * 3 + c] = inv[r * 4] * b[c] + inv[r * 4 + 1] * b[4 + c] + inv[r * 4 + 2] * b[8 + c];
  return true;
}

/**
 * How far pose `b` has turned from pose `a` where a cloth hangs: for each pair (a bone, and the bone it is read
 * against -- her upper arm against her chest, her chest against her pelvis), the turn of the one against the other
 * from `a` to `b`, degrees; the largest. A turn of her whole body, or a move of it across the floor, is none.
 */
export function poseTurn(a: PoseMatrices, b: PoseMatrices, pairs: readonly (readonly [number, number])[]): number {
  const ma = new Float64Array(9), mb = new Float64Array(9);
  let most = 0;
  for (const [bone, ref] of pairs) {
    if ((Math.max(bone, ref) + 1) * 12 > Math.min(a.bones.length, b.bones.length)) continue;
    if (!relative(a.bones.subarray(ref * 12, ref * 12 + 12), a.bones.subarray(bone * 12, bone * 12 + 12), ma)) continue;
    if (!relative(b.bones.subarray(ref * 12, ref * 12 + 12), b.bones.subarray(bone * 12, bone * 12 + 12), mb)) continue;
    // each column to unit length (a bone's own scale is no turn), then the turn taking a's to b's: tr(mb * ma^T)
    for (const m of [ma, mb]) for (let c = 0; c < 3; c++) { const l = Math.hypot(m[c], m[3 + c], m[6 + c]) || 1; m[c] /= l; m[3 + c] /= l; m[6 + c] /= l; }
    let tr = 0;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) tr += mb[r * 3 + c] * ma[r * 3 + c];
    most = Math.max(most, (Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))) * 180) / Math.PI);
  }
  return most;
}
