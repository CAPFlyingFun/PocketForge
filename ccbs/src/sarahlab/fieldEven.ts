/**
 * A SHAPE FIELD'S MOVE ALONG THE SKIN, EVENED OVER THE SKIN ROUND IT; its move out of the skin left as it is.
 *
 * Her groin's smoothing (birthNormals.ts) smooths a posed skin by moving each point toward the middle of its neighbours,
 * and on a skin whose triangles are not even that moves each point ALONG the skin by its own amount as well -- on HIS
 * skin, laid in her birth poses, by up to 13 mm with his legs apart and 38 squatting on the front of his lower belly,
 * which is smooth already (MEASURED 2026-11-30, his points read out of the room with it and without it). Nobody sees a
 * point slide along a skin. What is painted on it rides the slide: the edge of his drawn bottoms drew it in teeth, and
 * his briefs' leg openings, cut where they lie on his skin, stood torn round his crotch (pictured).
 *
 * So the move along the skin -- at each point, the move less its part along the skin's facing there at rest -- is evened
 * over the skin: `passes` times each point goes half way to the mean of its neighbours' (a point the field does not move
 * counts as none, so the field still ends where it ended), and is then laid along the skin's facing again. Its part
 * out of the skin, which is what smooths the skin, is as it was. A seam's copies of a point (one place, several
 * vertices) are one point. Pure arithmetic over plain arrays.
 */

export interface FieldMove {
  readonly index: ArrayLike<number>;
  readonly pos: Float32Array;
  readonly nrm: Float32Array;
}

/** Each field point's place among the welded points, and each welded point's neighbours: worked out once a field's points. */
interface Welded {
  readonly of: Int32Array;
  readonly count: number;
  readonly start: Int32Array;
  readonly list: Int32Array;
  /** per welded point: whether the field moves it (else it counts as none) */
  readonly moved: Uint8Array;
}

const cache = new WeakMap<object, { tris: ArrayLike<number>; welded: Welded }>();

function weld(index: ArrayLike<number>, base: ArrayLike<number>, tris: ArrayLike<number>): Welded {
  const keyOf = (v: number) => `${Math.round(base[v * 3] * 1e4)},${Math.round(base[v * 3 + 1] * 1e4)},${Math.round(base[v * 3 + 2] * 1e4)}`;
  const keys = new Map<string, number>(), of = new Int32Array(index.length), inField = new Map<number, number>();
  for (let k = 0; k < index.length; k++) {
    const key = keyOf(index[k]);
    let w = keys.get(key);
    if (w === undefined) { w = keys.size; keys.set(key, w); }
    of[k] = w; inField.set(index[k], w);
  }
  const moved = keys.size;
  // (and the points round the field, as none: welded by place too)
  const vertexW = (v: number): number => {
    const f = inField.get(v);
    if (f !== undefined) return f;
    const key = keyOf(v);
    let w = keys.get(key);
    if (w === undefined) { w = keys.size; keys.set(key, w); }
    return w;
  };
  const sets: Set<number>[] = [];
  for (let t = 0; t + 2 < tris.length; t += 3) {
    const a = tris[t], b = tris[t + 1], c = tris[t + 2];
    if (!inField.has(a) && !inField.has(b) && !inField.has(c)) continue;
    const wa = vertexW(a), wb = vertexW(b), wc = vertexW(c);
    for (const [p, q] of [[wa, wb], [wb, wc], [wc, wa]] as const) {
      if (p === q) continue;
      if (p < moved) (sets[p] ??= new Set()).add(q);
      if (q < moved) (sets[q] ??= new Set()).add(p);
    }
  }
  const start = new Int32Array(moved + 1), list: number[] = [];
  for (let w = 0; w < moved; w++) { start[w] = list.length; for (const o of sets[w] ?? []) list.push(o); }
  start[moved] = list.length;
  const m = new Uint8Array(keys.size); m.fill(1, 0, moved);
  return { of, count: keys.size, start, list: Int32Array.from(list), moved: m };
}

/**
 * The field with its move along the skin evened (`passes` rounds; 0 gives the field back as it is). `base`, `normals`:
 * the skin's places and facings at rest, three numbers a vertex (the field's own space); `tris`: its triangles.
 */
export function evenAlongSkin<F extends FieldMove>(field: F, base: ArrayLike<number>, normals: ArrayLike<number>, tris: ArrayLike<number>, passes: number): F {
  if (!(passes > 0) || !field.index.length) return field;
  let kept = cache.get(field.index as object);
  if (!kept || kept.tris !== tris) { kept = { tris, welded: weld(field.index, base, tris) }; cache.set(field.index as object, kept); }
  const W = kept.welded, n = W.count, moved = W.start.length - 1;
  // each welded point's move and facing (the mean of its copies')
  const d = new Float64Array(n * 3), f = new Float64Array(moved * 3), copies = new Float64Array(moved);
  for (let k = 0; k < field.index.length; k++) {
    const w = W.of[k], v = field.index[k];
    for (let c = 0; c < 3; c++) { d[w * 3 + c] += field.pos[k * 3 + c]; f[w * 3 + c] += normals[v * 3 + c]; }
    copies[w]++;
  }
  const out = new Float64Array(moved * 3), along = new Float64Array(n * 3);
  for (let w = 0; w < moved; w++) {
    for (let c = 0; c < 3; c++) d[w * 3 + c] /= copies[w];
    const l = Math.hypot(f[w * 3], f[w * 3 + 1], f[w * 3 + 2]) || 1;
    for (let c = 0; c < 3; c++) f[w * 3 + c] /= l;
    const dn = d[w * 3] * f[w * 3] + d[w * 3 + 1] * f[w * 3 + 1] + d[w * 3 + 2] * f[w * 3 + 2];
    for (let c = 0; c < 3; c++) { out[w * 3 + c] = dn * f[w * 3 + c]; along[w * 3 + c] = d[w * 3 + c] - out[w * 3 + c]; }
  }
  // the move along the skin evened: half way to its neighbours' mean, `passes` times (a point outside the field: none)
  const next = new Float64Array(n * 3);
  for (let p = 0; p < passes; p++) {
    for (let w = 0; w < moved; w++) {
      const s = W.start[w], e = W.start[w + 1];
      if (e === s) { for (let c = 0; c < 3; c++) next[w * 3 + c] = along[w * 3 + c]; continue; }
      for (let c = 0; c < 3; c++) {
        let m = 0;
        for (let q = s; q < e; q++) m += along[W.list[q] * 3 + c];
        next[w * 3 + c] = 0.5 * along[w * 3 + c] + 0.5 * (m / (e - s));
      }
    }
    for (let w = 0; w < moved; w++) for (let c = 0; c < 3; c++) along[w * 3 + c] = next[w * 3 + c];
  }
  // laid along the skin's facing again, and its part out of the skin as it was
  const pos = new Float32Array(field.pos.length);
  for (let k = 0; k < field.index.length; k++) {
    const w = W.of[k], a0 = along[w * 3], a1 = along[w * 3 + 1], a2 = along[w * 3 + 2];
    const dn = a0 * f[w * 3] + a1 * f[w * 3 + 1] + a2 * f[w * 3 + 2];
    pos[k * 3] = out[w * 3] + a0 - dn * f[w * 3]; pos[k * 3 + 1] = out[w * 3 + 1] + a1 - dn * f[w * 3 + 1]; pos[k * 3 + 2] = out[w * 3 + 2] + a2 - dn * f[w * 3 + 2];
  }
  return { ...field, pos };
}
