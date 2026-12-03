/**
 * A CLOTH GARMENT'S GAME FILE (pure: numbers in, bytes out; no DOM, no three.js).
 *
 * Joshua, 2026-11-29, of the dressed game files ("I have a few games waiting on them"), and of the plan put to him -- the
 * cloth tee as a .glb of its own on her skeleton, as her hair's is, its shape as it hangs on her when EXPORT is pressed,
 * carried by her bones, its fabric baked into a picture of its own, its edges cut clean: "Good to keep working". The room
 * simulates the tee as cloth; a game is handed it as SKIN: each of its points carried by her bones as the spot of her skin
 * it is bound to is (`garment/bind.ts`: a triangle of hers and where on it), so its body follows her body and its sleeves
 * her arms. It does not swing, and it does not follow a shape of hers changed in the game.
 *
 * What this module does, each part on its own and tested:
 *   - `packPieces`: its pattern's pieces (metres in each piece's own plane, `SewnGarment.uv`) laid side by side in one
 *     picture, all at one scale, a margin round each;
 *   - `weightsFromBinding`: each point's four bones, from the three points of her skin under it, weighed by where on that
 *     triangle it is;
 *   - `unskin`: each point taken from where she is drawn now back to where it stands with her in her bind pose -- the
 *     inverse of glTF's skinning, Σ w (joint world × inverse bind) -- so the file's joints, put as the room has her bones,
 *     carry it to where it hangs now;
 *   - `cutMask`: which pixels of its picture lie in a triangle the garment's cut leaves out (`garment/cutEdge.ts`, a
 *     signed distance a point, dropped below 0), for the picture's alpha;
 *   - `clothShapes`: HER SHAPES CARRIED BY THE GARMENT (a fault found 2026-12-01: the files carried none, so a game that
 *     changed her belly or bust left the tee where it was). Each of her morph targets laid on each drawn point through
 *     the spot of her skin it is bound to, as a morph target of the garment's own, named as hers is;
 *   - `writeClothGlb`: the file -- her skeleton's nodes copied from another file of hers (the game skin's), the mesh, its
 *     skin, its picture -- as glTF 2.0 binary, nothing compressed.
 */
import { parseGlb, type ImageMime } from './dressedFile';

/**
 * The pieces laid side by side in one square picture, each at the same scale (picture widths a metre) so the weave is as
 * fine on a sleeve as on the body; `marginPx` pixels round each (a picture `size` pixels a side). Rows of pieces, tallest
 * first, the largest scale that fits found by halving. Only the points of `index`'s triangles are placed (the rest 0).
 */
export function packPieces(uv: ArrayLike<number>, piece: ArrayLike<number>, index: ArrayLike<number>, size: number, marginPx = 6): { uv: Float32Array; scale: number; pieces: number } {
  const n = piece.length, used = new Uint8Array(n);
  for (let k = 0; k < index.length; k++) used[index[k]] = 1;
  const box = new Map<number, [number, number, number, number]>();
  for (let v = 0; v < n; v++) {
    if (!used[v]) continue;
    const b = box.get(piece[v]), x = uv[v * 2], y = uv[v * 2 + 1];
    if (!b) box.set(piece[v], [x, y, x, y]);
    else { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
  }
  const order = [...box.keys()].sort((a, b) => (box.get(b)![3] - box.get(b)![1]) - (box.get(a)![3] - box.get(a)![1]) || a - b);
  const m = marginPx / size;
  const place = (s: number): Map<number, [number, number]> | null => {
    const at = new Map<number, [number, number]>();
    let x = m, y = m, rowH = 0;
    for (const p of order) {
      const b = box.get(p)!, w = (b[2] - b[0]) * s, h = (b[3] - b[1]) * s;
      if (w + 2 * m > 1) return null;
      if (x + w + m > 1) { x = m; y += rowH + 2 * m; rowH = 0; }
      if (y + h + m > 1) return null;
      at.set(p, [x, y]);
      x += w + 2 * m; rowH = Math.max(rowH, h);
    }
    return at;
  };
  let lo = 0, hi = 1;
  while (place(hi)) hi *= 2;
  for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (place(mid)) lo = mid; else hi = mid; }
  const at = place(lo) ?? new Map(), out = new Float32Array(n * 2);
  for (let v = 0; v < n; v++) {
    if (!used[v]) continue;
    const b = box.get(piece[v])!, o = at.get(piece[v])!;
    out[v * 2] = o[0] + (uv[v * 2] - b[0]) * lo;
    out[v * 2 + 1] = o[1] + (uv[v * 2 + 1] - b[1]) * lo;
  }
  return { uv: out, scale: lo, pieces: box.size };
}

/**
 * Each point's four bones and their weights (summing to 1), from the spot of her skin it is bound to: the three points of
 * her triangle (`tri`, 3 a particle), weighed by where on it (`bary`), each with her own four bones and weights (`J`, `W`,
 * 4 a point of hers). `particleOf` gives each of the garment's points its particle. Bones at or past `bones` are left out.
 */
export function weightsFromBinding(tri: ArrayLike<number>, bary: ArrayLike<number>, particleOf: ArrayLike<number>, J: ArrayLike<number>, W: ArrayLike<number>, bones: number): { joints: Uint16Array; weights: Float32Array } {
  const particles = tri.length / 3, PJ = new Uint16Array(particles * 4), PW = new Float32Array(particles * 4), sum = new Map<number, number>();
  for (let p = 0; p < particles; p++) {
    sum.clear();
    for (let c = 0; c < 3; c++) {
      const v = tri[p * 3 + c], b = bary[p * 3 + c];
      if (!(b > 0)) continue;
      for (let k = 0; k < 4; k++) { const j = J[v * 4 + k], w = W[v * 4 + k]; if (w > 0 && j < bones) sum.set(j, (sum.get(j) ?? 0) + b * w); }
    }
    const top = [...sum].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4), total = top.reduce((a, e) => a + e[1], 0);
    for (let k = 0; k < 4; k++) { PJ[p * 4 + k] = top[k]?.[0] ?? 0; PW[p * 4 + k] = total > 0 ? (top[k]?.[1] ?? 0) / total : k === 0 ? 1 : 0; }
  }
  const n = particleOf.length, joints = new Uint16Array(n * 4), weights = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) { const p = particleOf[v]; for (let k = 0; k < 4; k++) { joints[v * 4 + k] = PJ[p * 4 + k]; weights[v * 4 + k] = PW[p * 4 + k]; } }
  return { joints, weights };
}

/**
 * A shape of hers, as the room's body mesh holds it: its name (`morphTargetDictionary`), and its change at each of her
 * points (`geometry.morphAttributes.position`, her vertex count x 3, RELATIVE deltas -- if her geometry's morphs are not
 * relative the caller subtracts her base position first -- in her geometry's units, her bind pose: the frame `unskin`
 * writes the garment's points in), and its change of her facing the same way where she has it.
 */
export interface HerShape { readonly name: string; readonly position: ArrayLike<number>; readonly normal?: ArrayLike<number> | null }

/**
 * THE SMALLEST MOVE A SHAPE IS KEPT FOR: 0.1 mm at the most of any point (GAME TUNING), which is 1e-4 metres, or
 * 1.11142e-4 of her geometry's units (her geometry is 1 / 0.89974678 = 1.11142 units a metre, `softBody.UNITS_PER_METRE`).
 * Her face's, hands' and feet's shapes move a tee nowhere near that, and a morph target costs 12 bytes a point.
 */
export const CLOTH_SHAPE_LEAST_UNITS = 1e-4 * (1 / 0.89974678);

/**
 * Her shapes as the garment's own morph targets. Each drawn point is bound to her skin through its particle (`tri`: three
 * of her points a particle, `bary`: their shares, `particleOf`: each drawn point's particle -- as `weightsFromBinding`
 * takes them), so its move under a shape is the shares' mix of her three points' moves. `at` is each shape's weight when
 * the garment was drawn (a name not given is 0). `base` is the garment's `position` less what the shapes at `at` make of
 * it, so the file with its weights set to `at` is exactly the garment as it hangs; `baseNormal` the same for its facing
 * (kept a unit length; null when no shape of hers has a facing to give). A shape that moves no point further than
 * `least` (her units; `CLOTH_SHAPE_LEAST_UNITS`) is left out.
 */
export function clothShapes(
  tri: ArrayLike<number>, bary: ArrayLike<number>, particleOf: ArrayLike<number>,
  position: ArrayLike<number>, normal: ArrayLike<number>,
  shapes: readonly HerShape[], at: Readonly<Record<string, number>>, least = CLOTH_SHAPE_LEAST_UNITS,
  /** her points a particle in `tri` and `bary` (3: one triangle of hers; 6: two spots mixed, `spotsMixed`) */
  corners = 3,
  /** each target evened over the garment's own triangles before `base` is taken (`evenTargets`) */
  even?: { readonly index: ArrayLike<number>; readonly rounds: number; readonly amount: number; readonly weld?: ArrayLike<number> },
): { targets: { name: string; position: Float32Array; normal: Float32Array | null }[]; base: Float32Array; baseNormal: Float32Array | null } {
  const n = particleOf.length, targets: { name: string; position: Float32Array; normal: Float32Array | null }[] = [];
  const mix = (src: ArrayLike<number>, out: Float32Array) => {
    for (let i = 0; i < n; i++) {
      const p = particleOf[i];
      for (let c = 0; c < corners; c++) { const v = tri[p * corners + c], b = bary[p * corners + c]; if (!(b > 0)) continue; out[i * 3] += b * src[v * 3]; out[i * 3 + 1] += b * src[v * 3 + 1]; out[i * 3 + 2] += b * src[v * 3 + 2]; }
    }
  };
  for (const sh of shapes) {
    const d = new Float32Array(n * 3);
    mix(sh.position, d);
    let most = 0; for (let i = 0; i < n; i++) most = Math.max(most, Math.hypot(d[i * 3], d[i * 3 + 1], d[i * 3 + 2]));
    if (!(most > least)) continue;
    let dn: Float32Array | null = null;
    if (sh.normal) { dn = new Float32Array(n * 3); mix(sh.normal, dn); }
    targets.push({ name: sh.name, position: d, normal: dn });
  }
  if (even) evenTargets(targets, even.index, n, even.rounds, even.amount, even.weld);
  const base = Float32Array.from(position as ArrayLike<number>);
  let baseNormal: Float32Array | null = null;
  for (const t of targets) {
    const w = at[t.name] ?? 0; if (!w) continue;
    for (let i = 0; i < base.length; i++) base[i] -= w * t.position[i];
    if (t.normal) { baseNormal ??= Float32Array.from(normal as ArrayLike<number>); for (let i = 0; i < baseNormal.length; i++) baseNormal[i] -= w * t.normal[i]; }
  }
  if (baseNormal) for (let i = 0; i < n; i++) { const l = Math.hypot(baseNormal[i * 3], baseNormal[i * 3 + 1], baseNormal[i * 3 + 2]) || 1; baseNormal[i * 3] /= l; baseNormal[i * 3 + 1] /= l; baseNormal[i * 3 + 2] /= l; }
  return { targets, base, baseNormal };
}

/**
 * WHICH SKIN OF HERS A LOOSE GARMENT'S POINT FOLLOWS UNDER HER SHAPES (GAME TUNING; a fault found 2026-12-01: the 20K's
 * dressed tee, with her belly set to 100% in the files after EXPORT at her 0%, had her bump through its middle -- a tee
 * hanging from her bust is bound to the nearest of her, the underside of her breasts, which her belly's shapes do not
 * move). A point within `nearM` of the spot it is bound to follows that spot; one further off than `farM` follows the
 * skin BEHIND it, where a line from it straight in (against its facing) first meets her, within `reachM`; between, the
 * two mixed. Each shape's moves are then evened over the garment's own triangles, `rounds` times by `amount` of the way
 * to its neighbours' mean, so it does not step where the skin behind a row changes from her breast to her belly.
 */
export const CLOTH_BEHIND = Object.freeze({ reachM: 0.15, nearM: 0.008, farM: 0.02, rounds: 6, amount: 0.5 });

/**
 * The spot of her skin behind each point: where the line from it along `-normal` first meets one of her triangles
 * (`skinTri` on `skinPos`, the same frame and units as `points`), within `reach`. Only a triangle met from its front
 * (its corners counter-clockwise seen from the point) is taken: a point inside her, or whose facing is turned in, meets
 * her from behind and gets none. `tri` her three points, `bary` their shares; `dist` how far along (Infinity: none).
 */
export function skinBehind(points: ArrayLike<number>, normals: ArrayLike<number>, skinPos: ArrayLike<number>, skinTri: ArrayLike<number>, reach: number): { tri: Uint32Array; bary: Float32Array; dist: Float32Array } {
  const n = points.length / 3, tri = new Uint32Array(n * 3), bary = new Float32Array(n * 3), dist = new Float32Array(n).fill(Infinity);
  if (!n || !(reach > 0)) return { tri, bary, dist };
  // her triangles near the points alone, binned in cells a quarter of the reach wide
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], points[i * 3 + a] - reach); hi[a] = Math.max(hi[a], points[i * 3 + a] + reach); }
  const cell = reach / 4, dim = [0, 1, 2].map((a) => Math.max(1, Math.ceil((hi[a] - lo[a]) / cell)));
  const near: number[] = [];
  for (let t = 0; t + 2 < skinTri.length; t += 3) {
    let inside = true;
    for (let a = 0; a < 3 && inside; a++) {
      const x0 = skinPos[skinTri[t] * 3 + a], x1 = skinPos[skinTri[t + 1] * 3 + a], x2 = skinPos[skinTri[t + 2] * 3 + a];
      if (Math.max(x0, x1, x2) < lo[a] || Math.min(x0, x1, x2) > hi[a]) inside = false;
    }
    if (inside) near.push(t / 3);
  }
  const cellOf = (x: number, y: number, z: number) => {
    const cx = Math.floor((x - lo[0]) / cell), cy = Math.floor((y - lo[1]) / cell), cz = Math.floor((z - lo[2]) / cell);
    return cx < 0 || cy < 0 || cz < 0 || cx >= dim[0] || cy >= dim[1] || cz >= dim[2] ? -1 : (cz * dim[1] + cy) * dim[0] + cx;
  };
  const cells = new Map<number, number[]>();
  for (const t of near) {
    const b0 = [Infinity, Infinity, Infinity], b1 = [-Infinity, -Infinity, -Infinity];
    for (let c = 0; c < 3; c++) for (let a = 0; a < 3; a++) { const v = skinPos[skinTri[t * 3 + c] * 3 + a]; b0[a] = Math.min(b0[a], v); b1[a] = Math.max(b1[a], v); }
    const c0 = b0.map((v, a) => Math.max(0, Math.floor((v - lo[a]) / cell))), c1 = b1.map((v, a) => Math.min(dim[a] - 1, Math.floor((v - lo[a]) / cell)));
    for (let x = c0[0]; x <= c1[0]; x++) for (let y = c0[1]; y <= c1[1]; y++) for (let z = c0[2]; z <= c1[2]; z++) { const k = (z * dim[1] + y) * dim[0] + x; const l = cells.get(k); if (l) l.push(t); else cells.set(k, [t]); }
  }
  const stamp = new Int32Array(skinTri.length / 3).fill(-1), step = cell / 2;
  for (let i = 0; i < n; i++) {
    const px = points[i * 3], py = points[i * 3 + 1], pz = points[i * 3 + 2];
    let dx = -normals[i * 3], dy = -normals[i * 3 + 1], dz = -normals[i * 3 + 2];
    const l = Math.hypot(dx, dy, dz); if (!(l > 0)) continue;
    dx /= l; dy /= l; dz /= l;
    let best = reach, bt = -1, bu = 0, bv = 0, facing = false;
    for (let s = 0; s <= reach + step; s += step) {
      if (s > best + step) break;
      const k = cellOf(px + dx * s, py + dy * s, pz + dz * s); if (k < 0) continue;
      const list = cells.get(k); if (!list) continue;
      for (const t of list) {
        if (stamp[t] === i) continue;
        stamp[t] = i;
        // (Möller-Trumbore)
        const a = skinTri[t * 3] * 3, b = skinTri[t * 3 + 1] * 3, c = skinTri[t * 3 + 2] * 3;
        const e1x = skinPos[b] - skinPos[a], e1y = skinPos[b + 1] - skinPos[a + 1], e1z = skinPos[b + 2] - skinPos[a + 2];
        const e2x = skinPos[c] - skinPos[a], e2y = skinPos[c + 1] - skinPos[a + 1], e2z = skinPos[c + 2] - skinPos[a + 2];
        const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, det = e1x * hx + e1y * hy + e1z * hz;
        if (Math.abs(det) < 1e-12) continue;
        const f = 1 / det, sx = px - skinPos[a], sy = py - skinPos[a + 1], sz = pz - skinPos[a + 2];
        const u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = f * (dx * qx + dy * qy + dz * qz); if (v < 0 || u + v > 1) continue;
        const d = f * (e2x * qx + e2y * qy + e2z * qz);
        if (d <= 0 || d >= best) continue;
        // (met from its front: the line runs against its facing, e1 × e2, so det -- e1 · (d × e2) = -d · (e1 × e2) -- is above 0)
        best = d; bt = t; bu = u; bv = v; facing = det > 0;
      }
    }
    if (bt < 0 || !facing) continue;
    dist[i] = best;
    tri[i * 3] = skinTri[bt * 3]; tri[i * 3 + 1] = skinTri[bt * 3 + 1]; tri[i * 3 + 2] = skinTri[bt * 3 + 2];
    bary[i * 3] = 1 - bu - bv; bary[i * 3 + 1] = bu; bary[i * 3 + 2] = bv;
  }
  return { tri, bary, dist };
}

/**
 * Two spots of her skin a point mixed, six of her points a point: (1 - share) of the first (`aTri`, `aBary`) and `share`
 * of the second; a point the second has none for (its `bary` all 0) keeps the first whole.
 */
export function spotsMixed(aTri: ArrayLike<number>, aBary: ArrayLike<number>, bTri: ArrayLike<number>, bBary: ArrayLike<number>, share: ArrayLike<number>): { tri: Uint32Array; bary: Float32Array } {
  const n = share.length, tri = new Uint32Array(n * 6), bary = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const has = bBary[i * 3] + bBary[i * 3 + 1] + bBary[i * 3 + 2] > 0, s = has ? Math.min(1, Math.max(0, share[i])) : 0;
    for (let c = 0; c < 3; c++) {
      tri[i * 6 + c] = aTri[i * 3 + c]; bary[i * 6 + c] = (1 - s) * aBary[i * 3 + c];
      tri[i * 6 + 3 + c] = bTri[i * 3 + c]; bary[i * 6 + 3 + c] = s * bBary[i * 3 + c];
    }
  }
  return { tri, bary };
}

/**
 * Each target's moves (and facings) evened over the garment's triangles (`index` on its `n` points): `rounds` times, each
 * point `amount` of the way to its neighbours' mean. `weld` (each point's copy group: a pattern seam's two copies, a
 * skirt's join) evens the groups as one point -- their mean, its neighbours all of theirs -- and gives each copy the same.
 */
export function evenTargets(targets: readonly { position: Float32Array; normal: Float32Array | null }[], index: ArrayLike<number>, n: number, rounds: number, amount: number, weld?: ArrayLike<number>): void {
  if (!(rounds > 0) || !targets.length) return;
  const id = weld ?? Uint32Array.from({ length: n }, (_, i) => i);
  let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, id[i] + 1);
  const members = new Uint32Array(m); for (let i = 0; i < n; i++) members[id[i]]++;
  const sets: Set<number>[] = Array.from({ length: m }, () => new Set<number>());
  for (let t = 0; t + 2 < index.length; t += 3) for (let e = 0; e < 3; e++) { const a = id[index[t + e]], b = id[index[t + (e + 1) % 3]]; if (a !== b) { sets[a].add(b); sets[b].add(a); } }
  const start = new Uint32Array(m + 1); for (let g = 0; g < m; g++) start[g + 1] = start[g] + sets[g].size;
  const list = new Uint32Array(start[m]); for (let g = 0; g < m; g++) { let k = start[g]; for (const j of sets[g]) list[k++] = j; }
  const val = new Float32Array(m * 3), tmp = new Float32Array(m * 3);
  const even = (a: Float32Array) => {
    val.fill(0);
    for (let i = 0; i < n; i++) { const g = id[i], w = 1 / members[g]; val[g * 3] += a[i * 3] * w; val[g * 3 + 1] += a[i * 3 + 1] * w; val[g * 3 + 2] += a[i * 3 + 2] * w; }
    for (let r = 0; r < rounds; r++) {
      for (let g = 0; g < m; g++) {
        const k0 = start[g], k1 = start[g + 1];
        if (k1 === k0) { tmp[g * 3] = val[g * 3]; tmp[g * 3 + 1] = val[g * 3 + 1]; tmp[g * 3 + 2] = val[g * 3 + 2]; continue; }
        let x = 0, y = 0, z = 0; for (let k = k0; k < k1; k++) { const j = list[k]; x += val[j * 3]; y += val[j * 3 + 1]; z += val[j * 3 + 2]; }
        const f = 1 / (k1 - k0);
        tmp[g * 3] = val[g * 3] + amount * (x * f - val[g * 3]); tmp[g * 3 + 1] = val[g * 3 + 1] + amount * (y * f - val[g * 3 + 1]); tmp[g * 3 + 2] = val[g * 3 + 2] + amount * (z * f - val[g * 3 + 2]);
      }
      val.set(tmp);
    }
    for (let i = 0; i < n; i++) { const g = id[i]; a[i * 3] = val[g * 3]; a[i * 3 + 1] = val[g * 3 + 1]; a[i * 3 + 2] = val[g * 3 + 2]; }
  };
  for (const t of targets) { even(t.position); if (t.normal) even(t.normal); }
}

/**
 * THE GARMENT KEPT OUT OF HER AT HER OTHER BELLY SIZES (GAME TUNING; a fault found 2026-12-01: the 20K's dressed tee,
 * exported at her 0% and set to her 100% in the files, had her bump through it under her bust -- 54 of its points more
 * than 2 mm inside the game skin, 14.7 mm at the deepest; at her 200%, 172 and 18 mm, MEASURED on the files as a game
 * holds them). Its shapes carry her skin's moves through the spots it follows (`clothShapes`), and a point hanging off her
 * follows the skin behind it (`skinBehind`); under her bust the skin behind it is the underside of her breast, which her
 * belly's shapes do not move, and her bump grows into it. So at each of her belly's sizes a game sets (`ClothState`) each
 * point of the garment, as its shapes put it there, is set against her skin as her shapes put it there; a point behind her
 * skin, or nearer it than `gapM` (or than it stands off her now, if nearer), is moved out along her skin's facing to that;
 * the move is spread over the garment round it, `spread` rounds of `spreadRate`, never less where it was asked for; and
 * looked at again, `passes` times. The move is given to that size's own shape (`ClothState.into`). Looked for within
 * `reachM` of her; `slackM` is let pass.
 */
export const CLOTH_CLEAR = Object.freeze({ gapM: 0.003, slackM: 0.0005, reachM: 0.05, passes: 4, spread: 8, spreadRate: 0.5 });

/**
 * One of her sizes a game sets: each shape's weight there LESS its weight now, by name (a shape not named keeps its weight
 * now), and the shapes a move found there is given to (each by its share of the change: a target's change c of the C
 * changed, its move times c / Σ c²).
 */
export interface ClothState { readonly label: string; readonly change: Readonly<Record<string, number>>; readonly into: readonly string[] }

/** What `clothClear` found at a size: points (a particle each) behind her skin before, moved, how far at the most, and still nearer her than asked after. */
export interface ClothClearStats { readonly label: string; readonly inside: number; readonly moved: number; readonly mostMm: number; readonly left: number }

/** The closest point of triangle abc to p (Ericson, Real-Time Collision Detection 5.1.5): its three shares, into `out`. */
function closestShares(px: number, py: number, pz: number, s: ArrayLike<number>, a: number, b: number, c: number, out: Float64Array): void {
  const ax = s[a], ay = s[a + 1], az = s[a + 2];
  const abx = s[b] - ax, aby = s[b + 1] - ay, abz = s[b + 2] - az, acx = s[c] - ax, acy = s[c + 1] - ay, acz = s[c + 2] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) { out[0] = 1; out[1] = 0; out[2] = 0; return; }
  const bpx = px - s[b], bpy = py - s[b + 1], bpz = pz - s[b + 2];
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { out[0] = 0; out[1] = 1; out[2] = 0; return; }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); out[0] = 1 - v; out[1] = v; out[2] = 0; return; }
  const cpx = px - s[c], cpy = py - s[c + 1], cpz = pz - s[c + 2];
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) { out[0] = 0; out[1] = 0; out[2] = 1; return; }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); out[0] = 1 - w; out[1] = 0; out[2] = w; return; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); out[0] = 0; out[1] = 1 - w; out[2] = w; return; }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  out[0] = 1 - v - w; out[1] = v; out[2] = w;
}

/**
 * How far each of `points` stands out of the skin (`skin` on `skinIndex`; negative: behind it), within `reach`: to the
 * nearest point of her triangles, signed by her facing there (her points' facings, worked out on her triangles near the
 * points with her points at one place as one -- `skinWeld` -- and mixed by where on the triangle), and that facing.
 * +Infinity where none of her is within reach.
 */
export function skinDistances(points: ArrayLike<number>, skin: ArrayLike<number>, skinIndex: ArrayLike<number>, skinWeld: ArrayLike<number>, reach: number): { d: Float32Array; facing: Float32Array } {
  const n = points.length / 3, d = new Float32Array(n).fill(Infinity), facing = new Float32Array(n * 3);
  if (!n || !(reach > 0)) return { d, facing };
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { const v = points[i * 3 + a]; if (!Number.isFinite(v)) continue; lo[a] = Math.min(lo[a], v - reach); hi[a] = Math.max(hi[a], v + reach); }
  if (!(hi[0] >= lo[0])) return { d, facing };
  const cell = reach / 2, dim = [0, 1, 2].map((a) => Math.max(1, Math.ceil((hi[a] - lo[a]) / cell)));
  const near: number[] = [];
  for (let t = 0; t + 2 < skinIndex.length; t += 3) {
    let inside = true;
    for (let a = 0; a < 3 && inside; a++) {
      const x0 = skin[skinIndex[t] * 3 + a], x1 = skin[skinIndex[t + 1] * 3 + a], x2 = skin[skinIndex[t + 2] * 3 + a];
      if (Math.max(x0, x1, x2) < lo[a] || Math.min(x0, x1, x2) > hi[a]) inside = false;
    }
    if (inside) near.push(t / 3);
  }
  // her facings at her points near them, her points at one place as one
  let wm = 0; for (const t of near) for (let c = 0; c < 3; c++) wm = Math.max(wm, skinWeld[skinIndex[t * 3 + c]] + 1);
  const acc = new Float64Array(wm * 3);
  for (const t of near) {
    const a = skinIndex[t * 3] * 3, b = skinIndex[t * 3 + 1] * 3, c = skinIndex[t * 3 + 2] * 3;
    const ux = skin[b] - skin[a], uy = skin[b + 1] - skin[a + 1], uz = skin[b + 2] - skin[a + 2], vx = skin[c] - skin[a], vy = skin[c + 1] - skin[a + 1], vz = skin[c + 2] - skin[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) { const w = skinWeld[skinIndex[t * 3 + k]]; acc[w * 3] += nx; acc[w * 3 + 1] += ny; acc[w * 3 + 2] += nz; }
  }
  const cells = new Map<number, number[]>();
  for (const t of near) {
    const b0 = [Infinity, Infinity, Infinity], b1 = [-Infinity, -Infinity, -Infinity];
    for (let c = 0; c < 3; c++) for (let a = 0; a < 3; a++) { const v = skin[skinIndex[t * 3 + c] * 3 + a]; b0[a] = Math.min(b0[a], v); b1[a] = Math.max(b1[a], v); }
    const c0 = b0.map((v, a) => Math.max(0, Math.floor((v - lo[a]) / cell))), c1 = b1.map((v, a) => Math.min(dim[a] - 1, Math.floor((v - lo[a]) / cell)));
    for (let x = c0[0]; x <= c1[0]; x++) for (let y = c0[1]; y <= c1[1]; y++) for (let z = c0[2]; z <= c1[2]; z++) { const k = (z * dim[1] + y) * dim[0] + x; const l = cells.get(k); if (l) l.push(t); else cells.set(k, [t]); }
  }
  const stamp = new Int32Array(skinIndex.length / 3).fill(-1), sh = new Float64Array(3);
  for (let i = 0; i < n; i++) {
    const px = points[i * 3], py = points[i * 3 + 1], pz = points[i * 3 + 2];
    if (!Number.isFinite(px + py + pz)) continue;
    const cx = Math.floor((px - lo[0]) / cell), cy = Math.floor((py - lo[1]) / cell), cz = Math.floor((pz - lo[2]) / cell);
    let best = reach * reach, bt = -1, b0 = 0, b1 = 0, b2 = 0;
    for (let ring = 1; ring <= 2; ring++) {
      for (let x = cx - ring; x <= cx + ring; x++) for (let y = cy - ring; y <= cy + ring; y++) for (let z = cz - ring; z <= cz + ring; z++) {
        if (x < 0 || y < 0 || z < 0 || x >= dim[0] || y >= dim[1] || z >= dim[2]) continue;
        const list = cells.get((z * dim[1] + y) * dim[0] + x); if (!list) continue;
        for (const t of list) {
          if (stamp[t] === i) continue;
          stamp[t] = i;
          const a = skinIndex[t * 3] * 3, b = skinIndex[t * 3 + 1] * 3, c = skinIndex[t * 3 + 2] * 3;
          closestShares(px, py, pz, skin, a, b, c, sh);
          const qx = sh[0] * skin[a] + sh[1] * skin[b] + sh[2] * skin[c], qy = sh[0] * skin[a + 1] + sh[1] * skin[b + 1] + sh[2] * skin[c + 1], qz = sh[0] * skin[a + 2] + sh[1] * skin[b + 2] + sh[2] * skin[c + 2];
          const dd = (px - qx) ** 2 + (py - qy) ** 2 + (pz - qz) ** 2;
          if (dd < best) { best = dd; bt = t; b0 = sh[0]; b1 = sh[1]; b2 = sh[2]; }
        }
      }
      // (what is found within the ring's own reach is the nearest of all)
      if (bt >= 0 && best <= (ring * cell) ** 2) break;
    }
    if (bt < 0) continue;
    const ws = [skinWeld[skinIndex[bt * 3]], skinWeld[skinIndex[bt * 3 + 1]], skinWeld[skinIndex[bt * 3 + 2]]], sb = [b0, b1, b2];
    let fx = 0, fy = 0, fz = 0;
    for (let k = 0; k < 3; k++) { const w = ws[k], l = Math.hypot(acc[w * 3], acc[w * 3 + 1], acc[w * 3 + 2]) || 1; fx += (sb[k] * acc[w * 3]) / l; fy += (sb[k] * acc[w * 3 + 1]) / l; fz += (sb[k] * acc[w * 3 + 2]) / l; }
    const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
    const a = skinIndex[bt * 3] * 3, b = skinIndex[bt * 3 + 1] * 3, c = skinIndex[bt * 3 + 2] * 3;
    const qx = b0 * skin[a] + b1 * skin[b] + b2 * skin[c], qy = b0 * skin[a + 1] + b1 * skin[b + 1] + b2 * skin[c + 1], qz = b0 * skin[a + 2] + b1 * skin[b + 2] + b2 * skin[c + 2];
    const dist = Math.sqrt(best);
    d[i] = (px - qx) * fx + (py - qy) * fy + (pz - qz) * fz < 0 ? -dist : dist;
    facing[i * 3] = fx; facing[i * 3 + 1] = fy; facing[i * 3 + 2] = fz;
  }
  return { d, facing };
}

/** Each of a garment's points' copy group (`weld`) and the groups' neighbours over its triangles. */
function weldGraph(index: ArrayLike<number>, weld: ArrayLike<number>, n: number): { m: number; first: Int32Array; start: Uint32Array; list: Uint32Array } {
  let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, weld[i] + 1);
  const first = new Int32Array(m).fill(-1); for (let i = 0; i < n; i++) if (first[weld[i]] < 0) first[weld[i]] = i;
  const sets: Set<number>[] = Array.from({ length: m }, () => new Set<number>());
  for (let t = 0; t + 2 < index.length; t += 3) for (let e = 0; e < 3; e++) { const a = weld[index[t + e]], b = weld[index[t + (e + 1) % 3]]; if (a !== b) { sets[a].add(b); sets[b].add(a); } }
  const start = new Uint32Array(m + 1); for (let g = 0; g < m; g++) start[g + 1] = start[g] + sets[g].size;
  const list = new Uint32Array(start[m]); for (let g = 0; g < m; g++) { let k = start[g]; for (const j of sets[g]) list[k++] = j; }
  return { m, first, start, list };
}

/**
 * The garment kept out of her at each of `states` (CLOTH_CLEAR): its targets changed in place, and its `base` (`position`
 * less what its targets at `at` make of it) worked out again. `position` the garment now and `skin` her skin now, one frame
 * and units (`unitsPerMetre` of them a metre); `skinShapes` her shapes' moves at each of her points, by name; `skinWeld`
 * her points at one place as one (their copy group); `weld` the garment's (its particles).
 */
export function clothClear(o: {
  readonly position: ArrayLike<number>; readonly targets: readonly { readonly name: string; readonly position: Float32Array }[]; readonly at: Readonly<Record<string, number>>;
  readonly index: ArrayLike<number>; readonly weld: ArrayLike<number>;
  readonly skin: ArrayLike<number>; readonly skinIndex: ArrayLike<number>; readonly skinWeld: ArrayLike<number>; readonly skinShapes: Readonly<Record<string, ArrayLike<number>>>;
  readonly states: readonly ClothState[]; readonly unitsPerMetre: number; readonly tune?: Partial<typeof CLOTH_CLEAR>;
}): { base: Float32Array; states: ClothClearStats[] } {
  const T = { ...CLOTH_CLEAR, ...o.tune }, U = o.unitsPerMetre, n = o.position.length / 3;
  const gap = T.gapM * U, slack = T.slackM * U, reach = T.reachM * U;
  const { m, first, start, list } = weldGraph(o.index, o.weld, n);
  const byName = new Map(o.targets.map((t) => [t.name, t] as const));
  // the garment's particles at a size, and her skin there
  const garmentAt = (change: Readonly<Record<string, number>>, out: Float32Array) => {
    for (let g = 0; g < m; g++) { const i = first[g]; for (let c = 0; c < 3; c++) out[g * 3 + c] = o.position[i * 3 + c]; }
    for (const [name, c] of Object.entries(change)) { const t = byName.get(name); if (!t || !c) continue; for (let g = 0; g < m; g++) { const i = first[g]; for (let k = 0; k < 3; k++) out[g * 3 + k] += c * t.position[i * 3 + k]; } }
  };
  const skinAt = (change: Readonly<Record<string, number>>) => {
    const B = Float32Array.from(o.skin);
    for (const [name, c] of Object.entries(change)) { const s = o.skinShapes[name]; if (!s || !c) continue; for (let i = 0; i < B.length; i++) B[i] += c * s[i]; }
    return B;
  };
  const G = new Float32Array(m * 3);
  garmentAt({}, G);
  const dNow = skinDistances(G, o.skin, o.skinIndex, o.skinWeld, reach).d;
  const want = Float32Array.from(dNow, (x) => Math.min(gap, x));
  const out: ClothClearStats[] = [];
  for (const st of o.states) {
    const into = st.into.filter((nm) => byName.has(nm) && (st.change[nm] ?? 0) !== 0), ss = into.reduce((s, nm) => s + st.change[nm] ** 2, 0);
    if (!ss) { out.push({ label: st.label, inside: 0, moved: 0, mostMm: 0, left: 0 }); continue; }
    const B = skinAt(st.change), base = new Float32Array(m * 3), Q = new Float32Array(m * 3), P = new Float32Array(m * 3), tmp = new Float32Array(m * 3);
    garmentAt(st.change, base);
    let inside = 0, left = 0;
    // (`F`: every move asked of a point so far, summed: its floor, kept through every pass's spreading)
    const askOf = new Float32Array(m), dirOf = new Float32Array(m * 3), F = new Float32Array(m * 3), Fl = new Float32Array(m);
    for (let pass = 0; pass <= T.passes; pass++) {
      for (let k = 0; k < Q.length; k++) Q[k] = base[k] + P[k];
      const { d, facing } = skinDistances(Q, B, o.skinIndex, o.skinWeld, reach);
      let asked = 0;
      for (let g = 0; g < m; g++) {
        const a = want[g] - d[g];
        if (pass === 0 && d[g] < 0) inside++;
        if (Number.isFinite(d[g]) && a > slack) { askOf[g] = a; dirOf.set(facing.subarray(g * 3, g * 3 + 3), g * 3); asked++; } else askOf[g] = 0;
      }
      if (pass === T.passes) { left = asked; break; }
      if (!asked) break;
      for (let g = 0; g < m; g++) {
        if (!(askOf[g] > 0)) continue;
        for (let c = 0; c < 3; c++) { P[g * 3 + c] += askOf[g] * dirOf[g * 3 + c]; F[g * 3 + c] += askOf[g] * dirOf[g * 3 + c]; }
        Fl[g] = Math.hypot(F[g * 3], F[g * 3 + 1], F[g * 3 + 2]);
      }
      for (let r = 0; r < T.spread; r++) {
        for (let g = 0; g < m; g++) {
          const k0 = start[g], k1 = start[g + 1];
          if (k1 === k0) { for (let c = 0; c < 3; c++) tmp[g * 3 + c] = P[g * 3 + c]; continue; }
          let x = 0, y = 0, z = 0; for (let k = k0; k < k1; k++) { const j = list[k]; x += P[j * 3]; y += P[j * 3 + 1]; z += P[j * 3 + 2]; }
          const f = 1 / (k1 - k0);
          tmp[g * 3] = P[g * 3] + T.spreadRate * (x * f - P[g * 3]); tmp[g * 3 + 1] = P[g * 3 + 1] + T.spreadRate * (y * f - P[g * 3 + 1]); tmp[g * 3 + 2] = P[g * 3 + 2] + T.spreadRate * (z * f - P[g * 3 + 2]);
        }
        P.set(tmp);
        // (never less where it was asked for, in this pass or one before)
        for (let g = 0; g < m; g++) {
          const l = Fl[g]; if (!(l > 0)) continue;
          const fx = F[g * 3] / l, fy = F[g * 3 + 1] / l, fz = F[g * 3 + 2] / l, got = P[g * 3] * fx + P[g * 3 + 1] * fy + P[g * 3 + 2] * fz;
          if (got < l) { P[g * 3] += (l - got) * fx; P[g * 3 + 1] += (l - got) * fy; P[g * 3 + 2] += (l - got) * fz; }
        }
      }
    }
    let moved = 0, most = 0;
    for (let g = 0; g < m; g++) { const l = Math.hypot(P[g * 3], P[g * 3 + 1], P[g * 3 + 2]); if (l > 1e-4 * U) moved++; most = Math.max(most, l); }
    for (const nm of into) {
      const t = byName.get(nm)!, share = st.change[nm] / ss;
      for (let i = 0; i < n; i++) { const g = o.weld[i]; for (let c = 0; c < 3; c++) t.position[i * 3 + c] += share * P[g * 3 + c]; }
    }
    out.push({ label: st.label, inside, moved, mostMm: (most / U) * 1000, left });
  }
  const base = Float32Array.from(o.position as ArrayLike<number>);
  for (const t of o.targets) { const w = o.at[t.name] ?? 0; if (!w) continue; for (let i = 0; i < base.length; i++) base[i] -= w * t.position[i]; }
  return { base, states: out };
}

/**
 * Her belly's sizes a game sets, as `ClothState`s, from her key shapes (`keys`: their names, largest bump first or any
 * order) and their weights now (`at`). Her 100% (every key off) given to the keys on now; each key not on now, its own
 * size (it on alone), given to it. A key partly on now has no size of its own here (a move given to it would move the
 * others).
 */
export function bellyStates(keys: readonly string[], at: Readonly<Record<string, number>>): ClothState[] {
  const on = keys.filter((k) => (at[k] ?? 0) > 1e-6), states: ClothState[] = [];
  const off: Record<string, number> = {}; for (const k of on) off[k] = -(at[k] ?? 0);
  if (on.length) states.push({ label: '100%', change: off, into: on });
  for (const k of keys) if (!((at[k] ?? 0) > 1e-6)) states.push({ label: k, change: { ...off, [k]: 1 }, into: [k] });
  return states;
}

/** A column-major 4x4's inverse (`out`), or false where it has none. */
function invert4(m: Float64Array, out: Float64Array): boolean {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return false;
  const d = 1 / det;
  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d; out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d; out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d; out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d; out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d; out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d; out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d; out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d; out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
  return true;
}

/**
 * Each point taken back to her bind pose: with S = Σ w M_bone (M a bone's world now times its inverse bind, 16 numbers a
 * bone, column-major, `boneMatrices`), its place there is S⁻¹ × its place now and its facing Sᵀ × its facing now,
 * normalised. A point whose S has no inverse is left where it is.
 */
export function unskin(position: ArrayLike<number>, normal: ArrayLike<number>, joints: ArrayLike<number>, weights: ArrayLike<number>, boneMatrices: ArrayLike<number>): { position: Float32Array; normal: Float32Array } {
  const n = position.length / 3, P = new Float32Array(n * 3), N = new Float32Array(n * 3), S = new Float64Array(16), I = new Float64Array(16);
  for (let v = 0; v < n; v++) {
    S.fill(0);
    for (let k = 0; k < 4; k++) { const w = weights[v * 4 + k]; if (!w) continue; const o = joints[v * 4 + k] * 16; for (let e = 0; e < 16; e++) S[e] += w * boneMatrices[o + e]; }
    const x = position[v * 3], y = position[v * 3 + 1], z = position[v * 3 + 2];
    if (!invert4(S, I)) { P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z; N.set([normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2]], v * 3); continue; }
    P[v * 3] = I[0] * x + I[4] * y + I[8] * z + I[12];
    P[v * 3 + 1] = I[1] * x + I[5] * y + I[9] * z + I[13];
    P[v * 3 + 2] = I[2] * x + I[6] * y + I[10] * z + I[14];
    const a = normal[v * 3], b = normal[v * 3 + 1], c = normal[v * 3 + 2];
    // (Sᵀ n: the row of S is its column read down)
    const nx = S[0] * a + S[1] * b + S[2] * c, ny = S[4] * a + S[5] * b + S[6] * c, nz = S[8] * a + S[9] * b + S[10] * c, l = Math.hypot(nx, ny, nz) || 1;
    N[v * 3] = nx / l; N[v * 3 + 1] = ny / l; N[v * 3 + 2] = nz / l;
  }
  return { position: P, normal: N };
}

/**
 * Each pixel of a picture `size` a side (row 0 at v 0): 0 in no triangle, 1 in a triangle where the garment is, 2 in a
 * triangle where its cut leaves it out (`cut` below 0 there, read on the straight line between its corners: the
 * shader's `vGarmentCut`). A pixel's middle decides.
 */
export function cutMask(uv: ArrayLike<number>, index: ArrayLike<number>, cut: ArrayLike<number> | null, size: number): Uint8Array {
  const out = new Uint8Array(size * size);
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    const X = [uv[a * 2] * size - 0.5, uv[b * 2] * size - 0.5, uv[c * 2] * size - 0.5], Y = [uv[a * 2 + 1] * size - 0.5, uv[b * 2 + 1] * size - 0.5, uv[c * 2 + 1] * size - 0.5];
    const area = (X[1] - X[0]) * (Y[2] - Y[0]) - (Y[1] - Y[0]) * (X[2] - X[0]);
    if (!area || ![...X, ...Y].every(Number.isFinite)) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(...X))), x1 = Math.min(size - 1, Math.floor(Math.max(...X)));
    const y0 = Math.max(0, Math.ceil(Math.min(...Y))), y1 = Math.min(size - 1, Math.floor(Math.max(...Y)));
    const ca = cut ? cut[a] : 1, cb = cut ? cut[b] : 1, cc = cut ? cut[c] : 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const w0 = ((X[1] - x) * (Y[2] - y) - (Y[1] - y) * (X[2] - x)) / area;
      const w1 = ((X[2] - x) * (Y[0] - y) - (Y[2] - y) * (X[0] - x)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < -1e-9 || w1 < -1e-9 || w2 < -1e-9) continue;
      const q = y * size + x, kept = w0 * ca + w1 * cb + w2 * cc >= 0;
      // (a pixel two triangles share is kept if either keeps it)
      if (kept) out[q] = 1; else if (out[q] !== 1) out[q] = 2;
    }
  }
  return out;
}

/**
 * THE PICTURE'S ALPHA, GROWN PAST ITS TRIANGLES (a fault found 2026-12-02 in the 9K's dressed file, the tee drawn beside her
 * by GLTFLoader alone: white and dark specks along its hem, about 2 cm apart, where the room draws a clean line; the 20K's
 * picture the same). The tee's mesh keeps the triangles its cut crosses whole (`garmentCloth.ts`), so in its picture its
 * hem is a row of triangles poking past the cut line, see-through (`cutMask` 2), with gaps between them that are in no
 * triangle -- and a pixel in no triangle was opaque. A game's filtering at a poking triangle's sides reads those opaque
 * gaps, and draws a sliver of cloth there. Here each pixel in no triangle takes the kind of the triangle pixels nearest
 * it, ring by ring over all of the picture (8 neighbours; more kept than cut, kept), so a gap among see-through triangles
 * is see-through and the margin round a kept edge opaque. 255 or 0 a pixel; all 255 where no pixel is in a triangle.
 */
export function maskAlpha(mask: ArrayLike<number>, size: number): Uint8Array {
  const n = size * size, kind = Uint8Array.from(mask as ArrayLike<number>);
  if (kind.length !== n) throw new Error(`maskAlpha: ${kind.length} pixels is not ${size}x${size}`);
  const near = (q: number, visit: (j: number) => void) => {
    const x = q % size, y = (q - x) / size;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= size) continue;
      for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if ((dx || dy) && xx >= 0 && xx < size) visit(yy * size + xx); }
    }
  };
  const queued = new Uint8Array(n);
  let edge: number[] = [];
  for (let q = 0; q < n; q++) {
    if (kind[q]) continue;
    let by = false;
    near(q, (j) => { if (kind[j]) by = true; });
    if (by) { edge.push(q); queued[q] = 1; }
  }
  while (edge.length) {
    // every pixel of this ring from its neighbours as the last ring left them, and only then written
    const made = edge.map((q) => { let kept = 0, cut = 0; near(q, (j) => { if (kind[j] === 1) kept++; else if (kind[j] === 2) cut++; }); return kept > cut ? 1 : 2; });
    edge.forEach((q, k) => { kind[q] = made[k]; });
    const next: number[] = [];
    for (const q of edge) near(q, (j) => { if (!kind[j] && !queued[j]) { queued[j] = 1; next.push(j); } });
    next.sort((a, b) => a - b);
    edge = next;
  }
  const out = new Uint8Array(n);
  for (let q = 0; q < n; q++) out[q] = kind[q] === 2 ? 0 : 255;
  return out;
}

/**
 * A SKIRT'S PICTURE LAYOUT: its sheet is rows round her (`cols` points a row, the last column joined to the first), so u
 * is round her and v down it (0 its ring, 1 its hem), laid out within `margin` of the picture's edges. The join is put at
 * the BACK of her (`seamAt`, a column: half-way round from her front, where its columns begin) and the points of the
 * column there are copied, so no triangle runs across the picture: `source` gives each point of the layout the sheet's
 * point it is, and `index` its triangles on them.
 */
export function gridLayout(rows: number, cols: number, triangles: ArrayLike<number>, margin = 0.01, seamAt = Math.floor(cols / 2)): { uv: Float32Array; index: Uint32Array; source: Uint32Array } {
  const n = rows * cols, source: number[] = Array.from({ length: n }, (_, i) => i), u: number[] = [], v: number[] = [];
  const span = 1 - 2 * margin;
  for (let p = 0; p < n; p++) { const r = Math.floor(p / cols), c = p % cols; u.push(((c - seamAt + cols) % cols) / cols); v.push(rows > 1 ? r / (rows - 1) : 0); }
  const copy = new Map<number, number>();
  const index = new Uint32Array(triangles.length);
  for (let t = 0; t < triangles.length; t += 3) {
    const k = [triangles[t], triangles[t + 1], triangles[t + 2]], us = k.map((p) => u[p]);
    const wraps = Math.max(...us) - Math.min(...us) > 0.5;
    for (let j = 0; j < 3; j++) {
      let p = k[j];
      if (wraps && us[j] < 0.5) {
        let q = copy.get(p);
        if (q === undefined) { q = source.length; source.push(p); u.push(u[p] + 1); v.push(v[p]); copy.set(p, q); }
        p = q;
      }
      index[t + j] = p;
    }
  }
  const uv = new Float32Array(source.length * 2);
  for (let p = 0; p < source.length; p++) { uv[p * 2] = margin + u[p] * span; uv[p * 2 + 1] = margin + v[p] * span; }
  return { uv, index, source: Uint32Array.from(source) };
}

/**
 * A HANGING GARMENT'S BONES EASED TOWARD ITS TOP'S (a skirt: GAME TUNING). Its points bound to the skin nearest them take
 * her thighs' bones down its length, and in a game a skirt so carried is pulled apart between her legs as she strides;
 * each point's weights are eased toward those of the point at the top of its column (her hips', her belly's), by
 * `share(row)`: its own at the top, `atHem` of the way there at its hem. Weights a point, four bones, summing to 1.
 */
export function easeToTop(joints: Uint16Array, weights: Float32Array, rows: number, cols: number, atHem: number): { joints: Uint16Array; weights: Float32Array } {
  const n = rows * cols, J = new Uint16Array(n * 4), W = new Float32Array(n * 4), sum = new Map<number, number>();
  for (let p = 0; p < n; p++) {
    const r = Math.floor(p / cols), c = p % cols, t = rows > 1 ? (r / (rows - 1)) * atHem : 0;
    sum.clear();
    for (let k = 0; k < 4; k++) { const w = weights[p * 4 + k] * (1 - t); if (w > 0) sum.set(joints[p * 4 + k], (sum.get(joints[p * 4 + k]) ?? 0) + w); }
    for (let k = 0; k < 4; k++) { const w = weights[c * 4 + k] * t; if (w > 0) sum.set(joints[c * 4 + k], (sum.get(joints[c * 4 + k]) ?? 0) + w); }
    const top = [...sum].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4), total = top.reduce((a, e) => a + e[1], 0) || 1;
    for (let k = 0; k < 4; k++) { J[p * 4 + k] = top[k]?.[0] ?? 0; W[p * 4 + k] = (top[k]?.[1] ?? 0) / total; }
  }
  return { joints: J, weights: W };
}

/** The garment's mesh as the file holds it: her bind pose, her geometry's units. */
export interface ClothMesh {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly uv: Float32Array;
  readonly joints: Uint16Array;
  readonly weights: Float32Array;
  readonly index: Uint32Array;
}

const pad4 = (n: number) => (n + 3) & ~3;

/**
 * The file: glTF 2.0 binary, one skinned mesh on her skeleton. `container` is a .glb of hers whose nodes and skin's
 * joints are her skeleton's (the game skin's): its nodes, scene and joints are kept, everything else of it left out; the
 * skin's inverse binds are `inverseBinds` (16 a joint, column-major, the joints' order). One material, `name`, its colour
 * `picture` (its alpha the cut: MASK at 0.5), both sides drawn, `roughness`, no metal. `extras` go to `asset.extras`.
 * `targets` (`clothShapes`) are written as glTF morph targets (POSITION with its min and max, NORMAL where given), their
 * `opts.weights` (0 each if not given) as the mesh's default weights and their names as `mesh.extras.targetNames`, as the
 * game skins name theirs; without them the file is as it always was, byte for byte.
 */
export function writeClothGlb(container: Uint8Array, mesh: ClothMesh, inverseBinds: Float32Array, picture: { bytes: Uint8Array; mimeType: ImageMime }, opts: { name: string; roughness: number; extras?: Record<string, unknown>; targets?: readonly { name: string; position: Float32Array; normal?: Float32Array | null }[]; weights?: readonly number[] }): Uint8Array {
  const { json: from } = parseGlb(container);
  const skin0 = from.skins?.[0];
  if (!skin0) throw new Error('the file to take her skeleton from has no skin');
  if (skin0.joints.length * 16 !== inverseBinds.length) throw new Error(`her skeleton has ${skin0.joints.length} joints; ${inverseBinds.length / 16} inverse binds were given`);
  const n = mesh.position.length / 3;
  for (const [name, a, k] of [['normal', mesh.normal, 3], ['uv', mesh.uv, 2], ['joints', mesh.joints, 4], ['weights', mesh.weights, 4]] as const) if (a.length !== n * k) throw new Error(`the garment's ${name} has ${a.length / k} points; its places ${n}`);

  // the BIN chunk: each view on a 4-byte boundary
  const chunks: Uint8Array[] = [], bufferViews: any[] = [], accessors: any[] = [];
  let at = 0;
  const view = (bytes: Uint8Array, target?: number) => {
    const start = pad4(at);
    if (start > at) chunks.push(new Uint8Array(start - at));
    chunks.push(bytes); at = start + bytes.length;
    bufferViews.push({ buffer: 0, byteOffset: start, byteLength: bytes.length, ...(target ? { target } : {}) });
    return bufferViews.length - 1;
  };
  const bytesOf = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const accessor = (a: Float32Array | Uint16Array | Uint32Array, type: string, componentType: number, target?: number, extra: Record<string, unknown> = {}) => {
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type]!;
    accessors.push({ bufferView: view(bytesOf(a), target), componentType, count: a.length / size, type, ...extra });
    return accessors.length - 1;
  };
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < n; v++) for (let c = 0; c < 3; c++) { const x = mesh.position[v * 3 + c]; if (x < min[c]) min[c] = x; if (x > max[c]) max[c] = x; }
  const ARRAY = 34962, ELEMENTS = 34963, FLOAT = 5126, USHORT = 5123, UINT = 5125;
  const attributes = {
    POSITION: accessor(mesh.position, 'VEC3', FLOAT, ARRAY, { min, max }),
    NORMAL: accessor(mesh.normal, 'VEC3', FLOAT, ARRAY),
    TEXCOORD_0: accessor(mesh.uv, 'VEC2', FLOAT, ARRAY),
    JOINTS_0: accessor(mesh.joints, 'VEC4', USHORT, ARRAY),
    WEIGHTS_0: accessor(mesh.weights, 'VEC4', FLOAT, ARRAY),
  };
  const indices = accessor(mesh.index, 'SCALAR', UINT, ELEMENTS);
  const binds = accessor(inverseBinds, 'MAT4', FLOAT);
  const imageView = view(picture.bytes);
  const webp = picture.mimeType === 'image/webp';
  const morphs = opts.targets ?? [];
  for (const t of morphs) if (t.position.length !== n * 3 || (t.normal && t.normal.length !== n * 3)) throw new Error(`the shape "${t.name}" has ${t.position.length / 3} points; the garment's places ${n}`);
  const targets = morphs.map((t) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let v = 0; v < n; v++) for (let c = 0; c < 3; c++) { const x = t.position[v * 3 + c]; if (x < lo[c]) lo[c] = x; if (x > hi[c]) hi[c] = x; }
    return { POSITION: accessor(t.position, 'VEC3', FLOAT, ARRAY, { min: lo, max: hi }), ...(t.normal ? { NORMAL: accessor(t.normal, 'VEC3', FLOAT, ARRAY) } : {}) };
  });

  // her skeleton's nodes as they are; the first node that drew a mesh draws the garment, any other draws nothing
  const nodes = JSON.parse(JSON.stringify(from.nodes ?? []));
  let drawer = -1;
  nodes.forEach((nd: any, i: number) => {
    if (nd.mesh === undefined) return;
    if (drawer < 0) { drawer = i; nd.mesh = 0; nd.skin = 0; nd.name = opts.name; } else { delete nd.mesh; delete nd.skin; }
  });
  if (drawer < 0) throw new Error('the file to take her skeleton from draws no mesh');
  const json: any = {
    asset: { version: '2.0', generator: 'Custom Character Builder System (clothFile.ts)', ...(opts.extras ? { extras: opts.extras } : {}) },
    scene: from.scene ?? 0,
    scenes: JSON.parse(JSON.stringify(from.scenes)),
    nodes,
    skins: [{ ...(skin0.name ? { name: skin0.name } : {}), joints: skin0.joints.slice(), ...(skin0.skeleton !== undefined ? { skeleton: skin0.skeleton } : {}), inverseBindMatrices: binds }],
    meshes: [{ name: opts.name, primitives: [{ attributes, indices, material: 0, mode: 4, ...(targets.length ? { targets } : {}) }], ...(targets.length ? { weights: morphs.map((_, k) => opts.weights?.[k] ?? 0), extras: { targetNames: morphs.map((t) => t.name) } } : {}) }],
    materials: [{ name: opts.name, doubleSided: true, alphaMode: 'MASK', alphaCutoff: 0.5, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: Math.min(1, Math.max(0, opts.roughness)) } }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    images: [{ name: `${opts.name}Colour`, bufferView: imageView, mimeType: picture.mimeType }],
    textures: [webp ? { sampler: 0, extensions: { EXT_texture_webp: { source: 0 } } } : { sampler: 0, source: 0 }],
    accessors,
    bufferViews,
    buffers: [{ byteLength: pad4(at) }],
    ...(webp ? { extensionsUsed: ['EXT_texture_webp'], extensionsRequired: ['EXT_texture_webp'] } : {}),
  };
  if (pad4(at) > at) chunks.push(new Uint8Array(pad4(at) - at));
  const bin = new Uint8Array(pad4(at));
  { let p = 0; for (const c of chunks) { bin.set(c, p); p += c.length; } }
  const text = new TextEncoder().encode(JSON.stringify(json)), jsonLen = pad4(text.length);
  const out = new Uint8Array(12 + 8 + jsonLen + 8 + bin.length), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
  dv.setUint32(12, jsonLen, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(text, 20); out.fill(0x20, 20 + text.length, 20 + jsonLen);
  dv.setUint32(20 + jsonLen, bin.length, true); dv.setUint32(24 + jsonLen, 0x004e4942, true);
  out.set(bin, 28 + jsonLen);
  return out;
}
