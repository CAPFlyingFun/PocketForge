/**
 * A MODELLED PIECE'S BONES AND WEIGHTS, AS HERS CHANGE (fitGarment.mts writes a piece of another model's clothes onto our
 * female base model; the room's `followModelledWeights` lays this on it). Pure: no three.
 *
 * A piece's file gives each of its points its OWN bones and weights -- her skin's under it, evened over the piece -- and
 * the three points of her skin under it with its share of each (`_hertri`, `_herbary`). In SQUAT, RECLINE and seated the
 * room hands her skin to other bones (birthWeights.ts: her belly, mound and vulva her pelvis's, each leg its thigh's), and a
 * piece left on its file's weights stood through her there. So a point wears its own weights and what her skin under it has
 * gained and lost against her own: where her skin under it has its own weights (standing, walking), its file's, as they are.
 */

/** Four bones a point and the weight of each, as a skinned mesh's attributes hold them. */
export interface FourWeights {
  readonly joints: ArrayLike<number>;
  readonly weights: ArrayLike<number>;
}
/** Where an answer is written: four bones a point and their weights, shares of one. */
export interface FourWeightsOut {
  readonly joints: Uint16Array;
  readonly weights: Float32Array;
}

/** A share under this is none: what is left of a bone her skin has as it had, and a point of hers that has not changed. */
const NONE = 1e-6;

/**
 * Each of a piece's points' bones and weights her skin's under it alone, as she has them `now` (for comparison: what a piece
 * wore before its own were evened over it). A bone past `bones` is left out.
 */
export function skinWeightsUnder(tri: ArrayLike<number>, bary: ArrayLike<number>, now: FourWeights, bones: number, out: FourWeightsOut): void {
  const n = out.joints.length / 4, herCount = now.joints.length / 4, sum = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    sum.clear();
    for (let k = 0; k < 3; k++) {
      const c = Math.round(tri[i * 3 + k]), w = bary[i * 3 + k];
      if (!(w > 0) || c < 0 || c >= herCount) continue;
      let t = 0; for (let b = 0; b < 4; b++) t += now.weights[c * 4 + b];
      if (!(t > 0)) continue;
      for (let b = 0; b < 4; b++) { const x = now.weights[c * 4 + b], j = now.joints[c * 4 + b]; if (x > 0 && j < bones) sum.set(j, (sum.get(j) ?? 0) + (w * x) / t); }
    }
    const top = [...sum].filter((e) => e[1] > NONE).sort((a, b) => b[1] - a[1]).slice(0, 4), total = top.reduce((a, e) => a + e[1], 0) || 1;
    for (let b = 0; b < 4; b++) { out.joints[i * 4 + b] = top[b]?.[0] ?? 0; out.weights[i * 4 + b] = (top[b]?.[1] ?? 0) / total; }
  }
}

/**
 * Each of a piece's points' bones and weights, into `out`: its own (`piece`), and, where `own` is given, what her skin
 * under it (`tri` three of her points a point, `bary` its share of each) has now (`now`) against her own weights (`own`).
 * Her weights are read as shares of one (her attribute may hold them as whole numbers). A point whose skin under it has
 * its own weights keeps its file's as they are; a bone past `bones` is left out.
 */
export function followedWeights(piece: FourWeights, tri: ArrayLike<number>, bary: ArrayLike<number>, now: FourWeights, own: FourWeights | null, bones: number, out: FourWeightsOut): void {
  const n = out.joints.length / 4, herCount = now.joints.length / 4, sum = new Map<number, number>();
  const add = (j: number, w: number) => { if (j >= 0 && j < bones) sum.set(j, (sum.get(j) ?? 0) + w); };
  // her point `c` as it is now against her own: the change of each bone's share (empty: none)
  const change = new Map<number, number>();
  const changeOf = (c: number): boolean => {
    change.clear();
    let t = 0, to = 0;
    for (let b = 0; b < 4; b++) { t += now.weights[c * 4 + b]; to += own!.weights[c * 4 + b]; }
    if (!(t > 0) || !(to > 0)) return false;
    for (let b = 0; b < 4; b++) { const x = now.weights[c * 4 + b], j = now.joints[c * 4 + b]; if (x > 0) change.set(j, (change.get(j) ?? 0) + x / t); }
    for (let b = 0; b < 4; b++) { const x = own!.weights[c * 4 + b], j = own!.joints[c * 4 + b]; if (x > 0) change.set(j, (change.get(j) ?? 0) - x / to); }
    for (const [j, d] of change) if (Math.abs(d) <= NONE) change.delete(j);
    return change.size > 0;
  };
  for (let i = 0; i < n; i++) {
    sum.clear();
    for (let b = 0; b < 4; b++) { const x = piece.weights[i * 4 + b]; if (x > 0) add(piece.joints[i * 4 + b], x); }
    let changed = false;
    if (own) for (let k = 0; k < 3; k++) {
      const c = Math.round(tri[i * 3 + k]), w = bary[i * 3 + k];
      if (!(w > 0) || c < 0 || c >= herCount || !changeOf(c)) continue;
      changed = true;
      for (const [j, d] of change) add(j, w * d);
    }
    if (!changed) {
      // (as its file has them, but for a bone past `bones`)
      for (let b = 0; b < 4; b++) { const ok = piece.joints[i * 4 + b] < bones; out.joints[i * 4 + b] = ok ? piece.joints[i * 4 + b] : 0; out.weights[i * 4 + b] = ok ? piece.weights[i * 4 + b] : 0; }
      continue;
    }
    const top = [...sum].filter((e) => e[1] > NONE).sort((a, b) => b[1] - a[1]).slice(0, 4), total = top.reduce((a, e) => a + e[1], 0) || 1;
    for (let b = 0; b < 4; b++) { out.joints[i * 4 + b] = top[b]?.[0] ?? 0; out.weights[i * 4 + b] = (top[b]?.[1] ?? 0) / total; }
  }
}
