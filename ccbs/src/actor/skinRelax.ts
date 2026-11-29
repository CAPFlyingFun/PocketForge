/**
 * HER SKIN RELAXED ALONG ITSELF WHERE A POSE HAS STRETCHED IT (Joshua, 2026-11-28, of HAND BEHIND HEAD: "the underside of
 * her arm looks distorted, but apparently is the texture… it could also be the arm itself, so check arm and texture").
 *
 * It is the arm. MEASURED 2026-11-28 on her body file posed by the library (`scripts/preview/pose.mts`, each edge of her
 * skin posed over its length at rest, within 25 cm of her left shoulder): her arm raised over her head stretches the skin
 * under her armpit up to 28 times its length, 2,091 points more than twice -- in the 2 cm under her armpit, where her side
 * lock (`scripts/sarahV2SideLock.mjs`) holds her trunk still and lets her arm's skin go: what her raised arm takes up all
 * of her sides' stretch there. Standing, 79 points are past twice; her arm level (T-POSE, 90 degrees), 1,020. Her skin's
 * picture is laid on her triangles, so a stretched triangle draws its piece of the picture stretched: the streaks.
 *
 * So each point there is let slide ALONG HER SKIN (never in or out of her) toward where its edges would be their own
 * lengths again, the far ones held: springs, one an edge, at her lengths as she is shaped before her bones pose her. The
 * stretch is shared out over the band instead of being taken up in one row. Pure numbers: the room hands in her points as
 * posed and takes back how far each moved (`sarahlab/armpitRelax.ts`).
 */

/** how much more open than a fold an edge of her own shape has to be for a fold there to be the pose's (`ironFolds`) */
export const FOLD_OWN = 0.2;

/** the most a point moves in a pass, as a share of its shortest edge */
export const STEP_OF_EDGE = 0.2;

/** Her mesh's points that are one point (a seam's copies) and their neighbours, as a relaxation needs them. */
export interface RelaxMesh {
  /** each vertex's point (a seam's copies share one), -1 for a vertex the relaxation leaves alone */
  readonly keyOf: Int32Array;
  readonly keys: number;
  /** each point's neighbours: `nb[nbStart[k] .. nbStart[k + 1])` */
  readonly nbStart: Int32Array;
  readonly nb: Int32Array;
  /** the triangles round it, by point (three a triangle), for which way her skin faces */
  readonly tris: Int32Array;
  /** for each of a triangle's edges (its offset into `tris`), the triangle on its other side (its offset), or -1 */
  readonly across: Int32Array;
}

/**
 * The points a relaxation can reach and the ones next to them: the vertices `reach(i)` says, welded where they stand at
 * `positions` (a seam's copies within `weldEps`), with every point they share a triangle with.
 */
export function relaxMeshOf(positions: ArrayLike<number>, indices: ArrayLike<number>, reach: (vertex: number) => boolean, weldEps = 1e-5): RelaxMesh {
  const n = Math.floor(positions.length / 3);
  const touch = new Uint8Array(n);
  const tris: number[] = [];
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2];
    if (reach(a) || reach(b) || reach(c)) { tris.push(a, b, c); touch[a] = touch[b] = touch[c] = 1; }
  }
  const keyOf = new Int32Array(n).fill(-1), weld = new Map<string, number>(), q = 1 / weldEps;
  for (let i = 0; i < n; i++) {
    if (!touch[i]) continue;
    const s = `${Math.round(positions[i * 3] * q)},${Math.round(positions[i * 3 + 1] * q)},${Math.round(positions[i * 3 + 2] * q)}`;
    let k = weld.get(s); if (k === undefined) { k = weld.size; weld.set(s, k); }
    keyOf[i] = k;
  }
  const keys = weld.size, sets: Set<number>[] = Array.from({ length: keys }, () => new Set<number>());
  const kt = new Int32Array(tris.length);
  for (let t = 0; t < tris.length; t += 3) {
    for (let e = 0; e < 3; e++) kt[t + e] = keyOf[tris[t + e]];
    for (let e = 0; e < 3; e++) { const a = kt[t + e], b = kt[t + (e + 1) % 3]; if (a !== b) { sets[a].add(b); sets[b].add(a); } }
  }
  const across = new Int32Array(kt.length).fill(-1), seen = new Map<number, number>();
  for (let t = 0; t < kt.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = kt[t + e], b = kt[t + (e + 1) % 3], id = a < b ? a * keys + b : b * keys + a, o = seen.get(id);
    if (o === undefined) seen.set(id, t + e); else { across[t + e] = o - (o % 3); across[o] = t; }
  }
  const nbStart = new Int32Array(keys + 1);
  for (let k = 0; k < keys; k++) nbStart[k + 1] = nbStart[k] + sets[k].size;
  const nb = new Int32Array(nbStart[keys]);
  for (let k = 0; k < keys; k++) { let o = nbStart[k]; for (const x of sets[k]) nb[o++] = x; }
  return { keyOf, keys, nbStart, nb, tris: kt, across };
}

/**
 * Relaxed in place: `posed` (three a point) slid along her skin, each point `share` of the way a pass (0 held .. 1), so
 * that its edges come back toward their lengths in `shaped` (her points before her bones pose her, the same units).
 * Jacobi passes; which way her skin faces is read again every few passes. Returns the most any point moved.
 */
export function relaxAlongSkin(m: RelaxMesh, posed: Float64Array, shaped: ArrayLike<number>, share: ArrayLike<number>, passes: number, lambda: number, slack: { readonly lo: number; readonly hi: number } = { lo: 1, hi: 1 }): number {
  const K = m.keys, { nbStart, nb, tris } = m;
  // each edge's own length, once
  const l0 = new Float64Array(nb.length);
  for (let k = 0; k < K; k++) for (let o = nbStart[k]; o < nbStart[k + 1]; o++) {
    const j = nb[o], dx = shaped[j * 3] - shaped[k * 3], dy = shaped[j * 3 + 1] - shaped[k * 3 + 1], dz = shaped[j * 3 + 2] - shaped[k * 3 + 2];
    l0[o] = Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  const live: number[] = [];
  for (let k = 0; k < K; k++) if (share[k] > 0 && nbStart[k + 1] > nbStart[k]) live.push(k);
  const start = Float64Array.from(posed), next = new Float64Array(posed.length), nrm = new Float64Array(K * 3);
  const facing = () => {
    nrm.fill(0);
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
      const ux = posed[b] - posed[a], uy = posed[b + 1] - posed[a + 1], uz = posed[b + 2] - posed[a + 2];
      const vx = posed[c] - posed[a], vy = posed[c + 1] - posed[a + 1], vz = posed[c + 2] - posed[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const p of [a, b, c]) { nrm[p] += nx; nrm[p + 1] += ny; nrm[p + 2] += nz; }
    }
  };
  for (let pass = 0; pass < passes; pass++) {
    if (pass % 5 === 0) facing();
    next.set(posed);
    for (const k of live) {
      const p = k * 3;
      let dx = 0, dy = 0, dz = 0, shortest = Infinity;
      const s0 = nbStart[k], s1 = nbStart[k + 1];
      for (let o = s0; o < s1; o++) {
        const q = nb[o] * 3;
        const ex = posed[q] - posed[p], ey = posed[q + 1] - posed[p + 1], ez = posed[q + 2] - posed[p + 2];
        const el = Math.sqrt(ex * ex + ey * ey + ez * ez);
        if (el < 1e-12) continue;
        if (el < shortest) shortest = el;
        // (an edge within its slack of its own length is left as it is: `slack`)
        const want = Math.min(l0[o] * slack.hi, Math.max(l0[o] * slack.lo, el)), f = (el - want) / el;
        dx += ex * f; dy += ey * f; dz += ez * f;
      }
      const cnt = s1 - s0; dx /= cnt; dy /= cnt; dz /= cnt;
      // along her skin only
      const nl = Math.sqrt(nrm[p] * nrm[p] + nrm[p + 1] * nrm[p + 1] + nrm[p + 2] * nrm[p + 2]);
      if (nl > 0) { const nx = nrm[p] / nl, ny = nrm[p + 1] / nl, nz = nrm[p + 2] / nl, along = dx * nx + dy * ny + dz * nz; dx -= along * nx; dy -= along * ny; dz -= along * nz; }
      // never a step longer than a share of its shortest edge: a point is not pushed past its neighbours (its triangles
      // would turn over)
      let s = lambda * share[k];
      const step = Math.sqrt(dx * dx + dy * dy + dz * dz) * s, most = STEP_OF_EDGE * shortest;
      if (step > most) s *= most / step;
      next[p] += dx * s; next[p + 1] += dy * s; next[p + 2] += dz * s;
    }
    posed.set(next);
  }
  let most = 0;
  for (const k of live) { const p = k * 3, dx = posed[p] - start[p], dy = posed[p + 1] - start[p + 1], dz = posed[p + 2] - start[p + 2]; most = Math.max(most, Math.sqrt(dx * dx + dy * dy + dz * dz)); }
  return most;
}

/**
 * Her skin's folds ironed out where it may move (`share` over 0): two triangles sharing an edge whose facings are further
 * apart than acos(`foldAt`) are a fold, and the points of both, with their neighbours, are drawn toward their neighbours'
 * middle -- in and out of her as well as along her -- `lambda` of the way, four passes a round, `rounds` rounds at most.
 * A raised arm's skinning folds the skin of her armpit over itself (MEASURED on her, HAND BEHIND HEAD: 699 such edges
 * within 25 cm of her shoulder, 66 standing), and a slide along a fold only drags it. Returns the folds before and after.
 */
export function ironFolds(m: RelaxMesh, posed: Float64Array, share: ArrayLike<number>, rounds: number, lambda: number, foldAt: number, shaped?: ArrayLike<number>): { first: number; left: number } {
  const { tris, across, nbStart, nb } = m, T = tris.length / 3, fn = new Float64Array(T * 3), mark = new Uint8Array(m.keys), next = new Float64Array(posed.length);
  const faces = (P: ArrayLike<number>, out: Float64Array) => {
    for (let t = 0; t < T; t++) {
      const a = tris[t * 3] * 3, b = tris[t * 3 + 1] * 3, c = tris[t * 3 + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= l; ny /= l; nz /= l; out[t * 3] = nx; out[t * 3 + 1] = ny; out[t * 3 + 2] = nz;
    }
  };
  // (a crease she has standing -- under her breasts, at her armpit's own fold -- is hers, not the pose's: only a fold the
  // pose made is ironed, an edge her shape `shaped` has open by `FOLD_OWN` more than `foldAt`)
  const own = shaped ? new Float64Array(T * 3) : null;
  if (own && shaped) faces(shaped, own);
  const count = () => {
    faces(posed, fn); mark.fill(0); let f = 0;
    for (let t = 0; t < T; t++) for (let e = 0; e < 3; e++) {
      const o = across[t * 3 + e]; if (o < 0 || o / 3 < t) continue;
      const u = o / 3, d = fn[t * 3] * fn[u * 3] + fn[t * 3 + 1] * fn[u * 3 + 1] + fn[t * 3 + 2] * fn[u * 3 + 2];
      if (d >= foldAt) continue;
      if (own && own[t * 3] * own[u * 3] + own[t * 3 + 1] * own[u * 3 + 1] + own[t * 3 + 2] * own[u * 3 + 2] < foldAt + FOLD_OWN) continue;
      let free = false; for (let q = 0; q < 3; q++) if (share[tris[t * 3 + q]] > 0 || share[tris[u * 3 + q]] > 0) free = true;
      if (!free) continue;
      f++; for (let q = 0; q < 3; q++) { mark[tris[t * 3 + q]] = 1; mark[tris[u * 3 + q]] = 1; }
    }
    return f;
  };
  const first = count();
  let left = first;
  for (let r = 0; r < rounds && left > 0; r++) {
    // the fold's points and their neighbours
    const grow = Uint8Array.from(mark);
    for (let k = 0; k < m.keys; k++) if (mark[k]) for (let o = nbStart[k]; o < nbStart[k + 1]; o++) grow[nb[o]] = 1;
    for (let pass = 0; pass < 4; pass++) {
      next.set(posed);
      for (let k = 0; k < m.keys; k++) {
        if (!grow[k] || !(share[k] > 0)) continue;
        const s0 = nbStart[k], s1 = nbStart[k + 1]; if (s1 === s0) continue;
        let cx = 0, cy = 0, cz = 0; for (let o = s0; o < s1; o++) { const q = nb[o] * 3; cx += posed[q]; cy += posed[q + 1]; cz += posed[q + 2]; }
        const c = s1 - s0, w = lambda * Math.min(1, share[k] * 2), p = k * 3;
        next[p] += (cx / c - posed[p]) * w; next[p + 1] += (cy / c - posed[p + 1]) * w; next[p + 2] += (cz / c - posed[p + 2]) * w;
      }
      posed.set(next);
    }
    left = count();
  }
  return { first, left };
}
