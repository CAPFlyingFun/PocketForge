/**
 * HER TRIANGLES ACROSS A SEAM OF THE GAME SKIN'S PICTURE (Joshua, 2026-11-29: "Yes, fix the seams"). What she wears is
 * drawn onto a game skin by drawing her skin laid out in its picture (dress.ts): each of her points at its place there.
 * The picture is cut into pieces (xatlas: 178 for her 8k, 268 for her 20k), and a triangle of hers whose corners lie in
 * two pieces can not be laid out as one -- its corners are far apart in the picture. Those were left out, and the band
 * they leave along each piece's edge was filled by growing each piece's colour outward: MEASURED 2026-11-29, 20,955 of
 * her 208,592 triangles on the 8k and 25,455 on the 20k, and where her triangles are large (her back) the growing did
 * not reach -- bare skin in flecks and diamonds through a painted tee, in the room and in the dressed file alike.
 *
 * Now each such triangle is drawn ONCE IN EACH PIECE IT TOUCHES: its corners in that piece at their own places, the
 * others carried into that piece's layout by how the piece's layout runs at the nearest of its corners there (the
 * layout's slope over her skin, worked out from her own triangles wholly in that piece). A point has one place a
 * drawing, so the copies are drawn in a few PASSES, no point asked for two places in one (`seamPasses`). What a copy
 * draws is kept only where nothing was drawn yet and the pixel is that piece's own or no piece's (`piecePixels`,
 * `mergeSeams`): a copy carried past its piece's edge never paints over another piece.
 *
 * Pure: no three.js, no DOM.
 */
import type { HerUv } from './dress';

const NONE = 65535;

/** One drawing of her seam triangles: the triangles, each point's place in the picture (2 a point of hers; NaN where it is not used), and each triangle's piece. */
export interface SeamPass {
  readonly triangles: Uint32Array;
  readonly uv: Float32Array;
  readonly piece: Uint16Array;
}

/**
 * The layout's slope at each of her points within its own piece: a 2x3 matrix taking a step over her skin (her rest
 * places) to a step in the picture, the area-weighted mean over her triangles wholly in that piece round the point. NaN
 * where the point has none.
 */
export function layoutSlopes(index: ArrayLike<number>, h: HerUv, rest: ArrayLike<number>): Float32Array {
  const n = h.piece.length, J = new Float64Array(n * 6), wsum = new Float64Array(n);
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2], p = h.piece[a];
    if (p === NONE || h.piece[b] !== p || h.piece[c] !== p) continue;
    const e1 = [rest[b * 3] - rest[a * 3], rest[b * 3 + 1] - rest[a * 3 + 1], rest[b * 3 + 2] - rest[a * 3 + 2]];
    const e2 = [rest[c * 3] - rest[a * 3], rest[c * 3 + 1] - rest[a * 3 + 1], rest[c * 3 + 2] - rest[a * 3 + 2]];
    const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const area2 = Math.hypot(nx, ny, nz);
    if (!(area2 > 1e-14)) continue;
    // M = [e1 e2 n] (columns); J = [du1 du2 0; dv1 dv2 0] M^-1
    const m = [e1[0], e2[0], nx, e1[1], e2[1], ny, e1[2], e2[2], nz];
    const inv = invert3(m);
    if (!inv) continue;
    const du1 = h.uv[b * 2] - h.uv[a * 2], du2 = h.uv[c * 2] - h.uv[a * 2], dv1 = h.uv[b * 2 + 1] - h.uv[a * 2 + 1], dv2 = h.uv[c * 2 + 1] - h.uv[a * 2 + 1];
    const j = [
      du1 * inv[0] + du2 * inv[3], du1 * inv[1] + du2 * inv[4], du1 * inv[2] + du2 * inv[5],
      dv1 * inv[0] + dv2 * inv[3], dv1 * inv[1] + dv2 * inv[4], dv1 * inv[2] + dv2 * inv[5],
    ];
    if (!j.every(Number.isFinite)) continue;
    for (const v of [a, b, c]) { for (let k = 0; k < 6; k++) J[v * 6 + k] += j[k] * area2; wsum[v] += area2; }
  }
  const out = new Float32Array(n * 6).fill(NaN);
  for (let v = 0; v < n; v++) if (wsum[v] > 0) for (let k = 0; k < 6; k++) out[v * 6 + k] = J[v * 6 + k] / wsum[v];
  return out;
}

function invert3(m: readonly number[]): number[] | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  if (!(Math.abs(det) > 1e-30)) return null;
  const k = 1 / det;
  return [A * k, -(b * i - c * h) * k, (b * f - c * e) * k, B * k, (a * i - c * g) * k, -(a * f - c * d) * k, C * k, -(a * h - b * g) * k, (a * e - b * d) * k];
}

/**
 * Her triangles across a seam, drawn once in each piece they touch, put into as few passes as keep each point at one place
 * a pass. A copy with no corner of its piece whose layout's slope is known is left out.
 */
export function seamPasses(index: ArrayLike<number>, h: HerUv, rest: ArrayLike<number>, slopes: Float32Array = layoutSlopes(index, h, rest)): SeamPass[] {
  const n = h.piece.length;
  interface Pass { tris: number[]; pieces: number[]; at: Int32Array; uv: Float32Array }
  const passes: Pass[] = [];
  const newPass = (): Pass => ({ tris: [], pieces: [], at: new Int32Array(n).fill(-1), uv: new Float32Array(n * 2).fill(NaN) });
  const place = [0, 0, 0, 0, 0, 0];
  for (let t = 0; t + 2 < index.length; t += 3) {
    const cs = [index[t], index[t + 1], index[t + 2]];
    if (cs.some((v) => h.piece[v] === NONE)) continue;
    const ps = [...new Set(cs.map((v) => h.piece[v]))];
    if (ps.length < 2) continue;
    for (const P of ps) {
      // each corner's place in P's layout
      let ok = true;
      for (let k = 0; k < 3 && ok; k++) {
        const c = cs[k];
        if (h.piece[c] === P) { place[k * 2] = h.uv[c * 2]; place[k * 2 + 1] = h.uv[c * 2 + 1]; continue; }
        // the nearest corner in P whose slope is known
        let best = -1, bestD = Infinity;
        for (const u of cs) {
          if (h.piece[u] !== P || !Number.isFinite(slopes[u * 6])) continue;
          const d = (rest[c * 3] - rest[u * 3]) ** 2 + (rest[c * 3 + 1] - rest[u * 3 + 1]) ** 2 + (rest[c * 3 + 2] - rest[u * 3 + 2]) ** 2;
          if (d < bestD) { bestD = d; best = u; }
        }
        if (best < 0) { ok = false; break; }
        const dx = rest[c * 3] - rest[best * 3], dy = rest[c * 3 + 1] - rest[best * 3 + 1], dz = rest[c * 3 + 2] - rest[best * 3 + 2], s = best * 6;
        place[k * 2] = h.uv[best * 2] + slopes[s] * dx + slopes[s + 1] * dy + slopes[s + 2] * dz;
        place[k * 2 + 1] = h.uv[best * 2 + 1] + slopes[s + 3] * dx + slopes[s + 4] * dy + slopes[s + 5] * dz;
      }
      if (!ok) continue;
      // the first pass where none of its corners is placed in another piece
      let pass = passes.find((q) => cs.every((c) => q.at[c] === -1 || q.at[c] === P));
      if (!pass) { pass = newPass(); passes.push(pass); }
      for (let k = 0; k < 3; k++) {
        const c = cs[k];
        // (a point already placed in this piece in this pass keeps that place: a carried place differs a little by the corner it was carried from)
        if (pass.at[c] === -1) { pass.at[c] = P; pass.uv[c * 2] = place[k * 2]; pass.uv[c * 2 + 1] = place[k * 2 + 1]; }
      }
      pass.tris.push(cs[0], cs[1], cs[2]); pass.pieces.push(P);
    }
  }
  return passes.map((q) => ({ triangles: Uint32Array.from(q.tris), uv: q.uv, piece: Uint16Array.from(q.pieces) }));
}

/**
 * Which piece of the game skin's picture each pixel is (`size` square, row 0 at v = 0, a pixel's middle at
 * ((x + 0.5) / size, (y + 0.5) / size)): its triangles laid out by their own places, a piece being the triangles that
 * share points (the file doubles its points along each piece's edge). -1 where none.
 */
export function piecePixels(uv: ArrayLike<number>, index: ArrayLike<number>, size: number): { pixels: Int16Array; pieces: number } {
  const points = uv.length / 2, parent = Int32Array.from({ length: points }, (_, i) => i);
  const find = (x: number): number => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  for (let t = 0; t + 2 < index.length; t += 3) { const a = find(index[t]); parent[find(index[t + 1])] = a; parent[find(index[t + 2])] = a; }
  const id = new Int32Array(points).fill(-1);
  let pieces = 0;
  for (let v = 0; v < points; v++) { const r = find(v); if (id[r] < 0) id[r] = pieces++; id[v] = id[r]; }
  // (Int16: a picture has some hundreds of pieces, and a 2048 px picture's map is 8 MB so)
  const pixels = new Int16Array(size * size).fill(-1);
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    rasterUv(uv[a * 2], uv[a * 2 + 1], uv[b * 2], uv[b * 2 + 1], uv[c * 2], uv[c * 2 + 1], size, (p) => { pixels[p] = id[a]; });
  }
  return { pixels, pieces };
}

/** The pixels whose middles lie in a triangle laid out in the picture (edges included). */
export function rasterUv(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, size: number, each: (pixel: number) => void): void {
  const X = [ax * size - 0.5, bx * size - 0.5, cx * size - 0.5], Y = [ay * size - 0.5, by * size - 0.5, cy * size - 0.5];
  if (![...X, ...Y].every(Number.isFinite)) return;
  const x0 = Math.max(0, Math.ceil(Math.min(...X) - 1e-9)), x1 = Math.min(size - 1, Math.floor(Math.max(...X) + 1e-9));
  const y0 = Math.max(0, Math.ceil(Math.min(...Y) - 1e-9)), y1 = Math.min(size - 1, Math.floor(Math.max(...Y) + 1e-9));
  const area = (X[1] - X[0]) * (Y[2] - Y[0]) - (Y[1] - Y[0]) * (X[2] - X[0]);
  if (area === 0) return;
  const s = area > 0 ? 1 : -1, eps = -1e-7 * Math.abs(area);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const w0 = s * ((X[1] - x) * (Y[2] - y) - (Y[1] - y) * (X[2] - x));
    const w1 = s * ((X[2] - x) * (Y[0] - y) - (Y[2] - y) * (X[0] - x));
    const w2 = s * ((X[0] - x) * (Y[1] - y) - (Y[0] - y) * (X[1] - x));
    if (w0 >= eps && w1 >= eps && w2 >= eps) each(y * size + x);
  }
}

/** Her pieces (dress.ts `HerUv.piece`) as the game skin's (`piecePixels`): each by where most of its points lie. */
export function herPieces(h: HerUv, pixels: Int16Array, size: number): Map<number, number> {
  const votes = new Map<number, Map<number, number>>();
  for (let v = 0; v < h.piece.length; v++) {
    const p = h.piece[v];
    if (p === NONE) continue;
    const x = Math.min(size - 1, Math.max(0, Math.floor(h.uv[v * 2] * size))), y = Math.min(size - 1, Math.max(0, Math.floor(h.uv[v * 2 + 1] * size)));
    const g = pixels[y * size + x];
    if (g < 0) continue;
    const m = votes.get(p) ?? new Map<number, number>();
    m.set(g, (m.get(g) ?? 0) + 1); votes.set(p, m);
  }
  const out = new Map<number, number>();
  for (const [p, m] of votes) { let best = -1, most = 0; for (const [g, k] of m) if (k > most) { most = k; best = g; } out.set(p, best); }
  return out;
}

/**
 * A pass's drawing laid into the picture drawn so far (both RGBA, `size` square, undilated): a pixel of the pass is
 * taken where nothing is drawn yet (alpha 0) and the pixel is the copy's own piece or no piece's. Which copy drew a pixel
 * is told by laying the pass's triangles out on the CPU (`rasterUv`). Returns how many pixels were taken.
 */
export function mergeSeams(into: Uint8Array, pass: Uint8Array, p: SeamPass, pixels: Int16Array, pieceOf: ReadonlyMap<number, number>, size: number, intoCover?: Uint8Array, passCover?: Uint8Array): number {
  const owner = new Int32Array(size * size).fill(-2);
  for (let k = 0; k < p.piece.length; k++) {
    const a = p.triangles[k * 3], b = p.triangles[k * 3 + 1], c = p.triangles[k * 3 + 2], g = pieceOf.get(p.piece[k]) ?? -1;
    rasterUv(p.uv[a * 2], p.uv[a * 2 + 1], p.uv[b * 2], p.uv[b * 2 + 1], p.uv[c * 2], p.uv[c * 2 + 1], size, (q) => { if (owner[q] === -2 || pixels[q] === g) owner[q] = g; });
  }
  let taken = 0;
  for (let q = 0; q < size * size; q++) {
    const i = q * 4;
    if (into[i + 3] !== 0 || pass[i + 3] === 0) continue;
    const g = owner[q], here = pixels[q];
    // (a pixel the CPU's laying did not reach -- the graphics card's rule for a pixel on an edge -- is taken only where it is no piece's)
    if (here >= 0 && (g === -2 || g !== here)) continue;
    into[i] = pass[i]; into[i + 1] = pass[i + 1]; into[i + 2] = pass[i + 2]; into[i + 3] = pass[i + 3];
    if (intoCover && passCover) { intoCover[i] = passCover[i]; intoCover[i + 1] = passCover[i + 1]; intoCover[i + 2] = passCover[i + 2]; intoCover[i + 3] = passCover[i + 3]; }
    taken++;
  }
  return taken;
}

/**
 * What is left empty grown over from what is drawn, PIECE BY PIECE (in place; `extra` -- the cover picture -- takes the
 * same pixel's numbers): a pixel of a piece takes only a pixel of its own piece, and a pixel of no piece (the picture's
 * margin between pieces, which a graphics card's filtering reads past a piece's edge) any, out to `rings` pixels.
 * MEASURED 2026-11-29: grown over by the image alone (storyBake.ts `dilate`), a hole by a piece's edge on the 20k took the
 * colour of the piece packed next to it in the picture -- her bare arm's skin, in diamonds on the back of her painted tee.
 * A piece's own holes are filled however far they reach. Returns how many pixels were filled.
 */
export function fillByPiece(rgba: Uint8Array, pixels: Int16Array, size: number, rings: number, extra?: Uint8Array): number {
  const n = size * size, depth = new Int32Array(n).fill(-1);
  let queue = new Int32Array(n), head = 0, tail = 0;
  for (let q = 0; q < n; q++) if (rgba[q * 4 + 3] !== 0) { depth[q] = 0; queue[tail++] = q; }
  let filled = 0;
  while (head < tail) {
    const q = queue[head++], x = q % size, y = (q - x) / size, piece = pixels[q], d = depth[q];
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= size) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= size || (dx === 0 && dy === 0)) continue;
        const r = yy * size + xx;
        if (depth[r] >= 0) continue;
        const its = pixels[r];
        // a piece's pixel from its own piece alone; the margin from any, within `rings`
        if (its >= 0 ? its !== piece : d >= rings) continue;
        depth[r] = d + 1;
        for (let c = 0; c < 4; c++) rgba[r * 4 + c] = rgba[q * 4 + c];
        if (extra) for (let c = 0; c < 4; c++) extra[r * 4 + c] = extra[q * 4 + c];
        queue[tail++] = r; filled++;
      }
    }
  }
  queue = new Int32Array(0);
  return filled;
}

/**
 * WHAT IS STILL EMPTY: A FEW OF ITS PIECES ARE ONE OR TWO OF ITS TRIANGLES (xatlas cuts a piece off where the surface
 * turns), and the copies above can not reach them -- none of her triangles lies wholly in such a piece, and a corner's
 * layout slope is known only where one does. MEASURED 2026-11-29 on the 20k (her triangles laid out on the CPU as the
 * room draws them): 72 of its 268 pieces over 30% empty after the copies, most of one or two triangles, on her back --
 * the diamonds of bare skin through a painted tee. So for each of ITS triangles that is still mostly empty, her triangles
 * over it (in its plane's reach, facing its way) are drawn once more, laid out by that triangle's own layout -- each
 * corner's place in the plane carried to the picture by the triangle's corners -- and kept only inside that triangle's
 * own pixels.
 */
export interface PatchPass {
  readonly triangles: Uint32Array;
  readonly uv: Float32Array;
  /** each copy's piece of the game skin's picture */
  readonly piece: Uint32Array;
  /** each patched piece's triangles of the game skin: a copy is kept only inside them */
  readonly needy: ReadonlyMap<number, readonly number[]>;
}
export interface GameLayout {
  /** its points' places on her rest skin, in her rest units (3 a point) */
  readonly rest: ArrayLike<number>;
  /** its points' places in the picture (2 a point) */
  readonly uv: ArrayLike<number>;
  readonly index: ArrayLike<number>;
}

/** How much of each of its triangles' pixels is drawn (0..1) by a coverage map (non-zero: drawn). */
export function trianglesDrawn(g: GameLayout, covered: Uint8Array, size: number): Float32Array {
  const T = g.index.length / 3, out = new Float32Array(T).fill(1);
  for (let t = 0; t < T; t++) {
    const a = g.index[t * 3], b = g.index[t * 3 + 1], c = g.index[t * 3 + 2];
    let all = 0, drawn = 0;
    rasterUv(g.uv[a * 2], g.uv[a * 2 + 1], g.uv[b * 2], g.uv[b * 2 + 1], g.uv[c * 2], g.uv[c * 2 + 1], size, (q) => { all++; if (covered[q]) drawn++; });
    if (all) out[t] = drawn / all;
  }
  return out;
}

/** Her triangles as the CPU lays them out (the room's drawing of them, near enough to say what is left empty). */
export function coverageOf(index: ArrayLike<number>, h: HerUv, seams: readonly SeamPass[], size: number): Uint8Array {
  const cov = new Uint8Array(size * size);
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2], p = h.piece[a];
    if (p === NONE || h.piece[b] !== p || h.piece[c] !== p) continue;
    rasterUv(h.uv[a * 2], h.uv[a * 2 + 1], h.uv[b * 2], h.uv[b * 2 + 1], h.uv[c * 2], h.uv[c * 2 + 1], size, (q) => { cov[q] = 1; });
  }
  for (const s of seams) for (let k = 0; k < s.piece.length; k++) {
    const a = s.triangles[k * 3], b = s.triangles[k * 3 + 1], c = s.triangles[k * 3 + 2];
    rasterUv(s.uv[a * 2], s.uv[a * 2 + 1], s.uv[b * 2], s.uv[b * 2 + 1], s.uv[c * 2], s.uv[c * 2 + 1], size, (q) => { cov[q] = 1; });
  }
  return cov;
}

/**
 * The reach of the patches (GAME TUNING): its triangles under `needy` drawn, in a piece under `pieceNeedy` drawn, are
 * patched (a piece mostly drawn is filled from its own pixels, `fillByPiece`); her triangles within `margin` of such a
 * triangle's edge (barycentric) and `depth` of its plane (rest units), facing its way by `facing`.
 */
export const PATCH = Object.freeze({ needy: 0.7, pieceNeedy: 0.6, margin: 0.35, depth: 0.02, facing: 0.3 });

/** Each of its points' piece (the triangles that share points), and each triangle's. */
export function gamePieces(index: ArrayLike<number>, points: number): { ofPoint: Int32Array; ofTri: Int32Array; pieces: number } {
  const parent = Int32Array.from({ length: points }, (_, i) => i);
  const find = (x: number): number => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  for (let t = 0; t + 2 < index.length; t += 3) { const a = find(index[t]); parent[find(index[t + 1])] = a; parent[find(index[t + 2])] = a; }
  const ofPoint = new Int32Array(points).fill(-1);
  let pieces = 0;
  for (let v = 0; v < points; v++) { const r = find(v); if (ofPoint[r] < 0) ofPoint[r] = pieces++; ofPoint[v] = ofPoint[r]; }
  const ofTri = new Int32Array(index.length / 3);
  for (let t = 0; t < ofTri.length; t++) ofTri[t] = ofPoint[index[t * 3]];
  return { ofPoint, ofTri, pieces };
}

/**
 * The patches, a piece at a time: her triangles over its needy triangles, each corner laid out by the needy triangle of
 * that piece it lies most inside of (the piece's layout runs on unbroken from one of its triangles to the next), put into
 * as few drawings as keep each point at one place and two pieces' copies apart in the picture.
 */
export function patchPasses(index: ArrayLike<number>, rest: ArrayLike<number>, g: GameLayout, drawn: Float32Array, tune: Partial<typeof PATCH> = {}): PatchPass[] {
  const k = { ...PATCH, ...tune }, nHer = rest.length / 3;
  const { ofTri, pieces } = gamePieces(g.index, g.uv.length / 2);
  const sum = new Float64Array(pieces), count = new Float64Array(pieces);
  for (let t = 0; t < ofTri.length; t++) { sum[ofTri[t]] += drawn[t]; count[ofTri[t]]++; }
  const byPiece = new Map<number, number[]>();
  for (let t = 0; t < ofTri.length; t++) {
    const P = ofTri[t];
    if (drawn[t] >= k.needy || sum[P] / count[P] >= k.pieceNeedy) continue;
    const l = byPiece.get(P); if (l) l.push(t); else byPiece.set(P, [t]);
  }
  if (!byPiece.size) return [];
  // her triangles by a grid of their middles
  const cell = 0.03, grid = new Map<string, number[]>();
  const mid = (t: number, c: number) => (rest[index[t] * 3 + c] + rest[index[t + 1] * 3 + c] + rest[index[t + 2] * 3 + c]) / 3;
  for (let t = 0; t + 2 < index.length; t += 3) { const key = `${Math.floor(mid(t, 0) / cell)},${Math.floor(mid(t, 1) / cell)},${Math.floor(mid(t, 2) / cell)}`; const l = grid.get(key); if (l) l.push(t); else grid.set(key, [t]); }
  const v3 = (i: number, A: ArrayLike<number>) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]];
  /** A triangle of it as a plane: a point's barycentric weights there and its height over it. */
  const planeOf = (T: number) => {
    const ga = g.index[T * 3], gb = g.index[T * 3 + 1], gc = g.index[T * 3 + 2];
    const A = v3(ga, g.rest), B = v3(gb, g.rest), C = v3(gc, g.rest);
    const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const nrm = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], nl = Math.hypot(nrm[0], nrm[1], nrm[2]);
    if (!(nl > 1e-12)) return null;
    const N = nrm.map((x) => x / nl);
    const d11 = e1[0] * e1[0] + e1[1] * e1[1] + e1[2] * e1[2], d12 = e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2], d22 = e2[0] * e2[0] + e2[1] * e2[1] + e2[2] * e2[2], den = d11 * d22 - d12 * d12;
    const bary = (x: number, y: number, z: number): [number, number, number, number] => {
      const w = [x - A[0], y - A[1], z - A[2]], w1 = w[0] * e1[0] + w[1] * e1[1] + w[2] * e1[2], w2 = w[0] * e2[0] + w[1] * e2[1] + w[2] * e2[2];
      const s = (d22 * w1 - d12 * w2) / den, r = (d11 * w2 - d12 * w1) / den;
      return [1 - s - r, s, r, w[0] * N[0] + w[1] * N[1] + w[2] * N[2]];
    };
    const ux = [g.uv[ga * 2], g.uv[gb * 2], g.uv[gc * 2]], uy = [g.uv[ga * 2 + 1], g.uv[gb * 2 + 1], g.uv[gc * 2 + 1]];
    const lo = [0, 1, 2].map((c) => Math.min(A[c], B[c], C[c]) - cell), hi = [0, 1, 2].map((c) => Math.max(A[c], B[c], C[c]) + cell);
    return { N, bary, ux, uy, lo, hi };
  };
  interface Pass { tris: number[]; piece: number[]; at: Int32Array; uv: Float32Array; boxes: number[][]; needy: Map<number, number[]> }
  const passes: Pass[] = [];
  for (const [P, needy] of byPiece) {
    const planes = needy.map(planeOf).filter((x): x is NonNullable<ReturnType<typeof planeOf>> => !!x);
    if (!planes.length) continue;
    const found = new Set<number>();
    for (const pl of planes) {
      for (let X = Math.floor(pl.lo[0] / cell); X <= Math.floor(pl.hi[0] / cell); X++) for (let Y = Math.floor(pl.lo[1] / cell); Y <= Math.floor(pl.hi[1] / cell); Y++) for (let Z = Math.floor(pl.lo[2] / cell); Z <= Math.floor(pl.hi[2] / cell); Z++) {
        for (const t of grid.get(`${X},${Y},${Z}`) ?? []) {
          if (found.has(t)) continue;
          const [b0, b1, b2, h0] = pl.bary(mid(t, 0), mid(t, 1), mid(t, 2));
          if (b0 < -k.margin || b1 < -k.margin || b2 < -k.margin || Math.abs(h0) > k.depth) continue;
          const p0 = v3(index[t], rest), p1 = v3(index[t + 1], rest), p2 = v3(index[t + 2], rest);
          const f1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], f2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
          const fn = [f1[1] * f2[2] - f1[2] * f2[1], f1[2] * f2[0] - f1[0] * f2[2], f1[0] * f2[1] - f1[1] * f2[0]], fl = Math.hypot(fn[0], fn[1], fn[2]);
          if (!(fl > 0) || Math.abs((fn[0] * pl.N[0] + fn[1] * pl.N[1] + fn[2] * pl.N[2]) / fl) < k.facing) continue;
          found.add(t);
        }
      }
    }
    if (!found.size) continue;
    // each corner by the needy triangle it lies most inside of
    const placeOf = new Map<number, [number, number]>();
    const place = (v: number): [number, number] => {
      const had = placeOf.get(v); if (had) return had;
      let best: [number, number] = [0, 0], most = -Infinity;
      for (const pl of planes) {
        const [b0, b1, b2] = pl.bary(rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2]), inside = Math.min(b0, b1, b2);
        if (inside > most) { most = inside; best = [b0 * pl.ux[0] + b1 * pl.ux[1] + b2 * pl.ux[2], b0 * pl.uy[0] + b1 * pl.uy[1] + b2 * pl.uy[2]]; }
      }
      placeOf.set(v, best); return best;
    };
    const tris = [...found], box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const t of tris) for (const c of [index[t], index[t + 1], index[t + 2]]) { const [u, w] = place(c); box[0] = Math.min(box[0], u); box[1] = Math.min(box[1], w); box[2] = Math.max(box[2], u); box[3] = Math.max(box[3], w); }
    // (two pieces' copies in one drawing never overlap in the picture, so neither paints the other's pixels)
    const apart = (q: Pass) => q.boxes.every((o) => box[2] < o[0] || o[2] < box[0] || box[3] < o[1] || o[3] < box[1]);
    let pass = passes.find((q) => apart(q) && tris.every((t) => [index[t], index[t + 1], index[t + 2]].every((c) => q.at[c] === -1 || q.at[c] === P)));
    if (!pass) { pass = { tris: [], piece: [], at: new Int32Array(nHer).fill(-1), uv: new Float32Array(nHer * 2).fill(NaN), boxes: [], needy: new Map() }; passes.push(pass); }
    pass.boxes.push(box); pass.needy.set(P, needy);
    for (const t of tris) {
      for (const c of [index[t], index[t + 1], index[t + 2]]) if (pass.at[c] === -1) { pass.at[c] = P; const [u, w] = place(c); pass.uv[c * 2] = u; pass.uv[c * 2 + 1] = w; }
      pass.tris.push(index[t], index[t + 1], index[t + 2]); pass.piece.push(P);
    }
  }
  return passes.map((q) => ({ triangles: Uint32Array.from(q.tris), uv: q.uv, piece: Uint32Array.from(q.piece), needy: q.needy }));
}

/** A patch drawing laid in: a pixel taken where nothing is drawn yet and it is inside one of its piece's needy triangles. */
export function mergePatch(into: Uint8Array, pass: Uint8Array, p: PatchPass, g: GameLayout, size: number, intoCover?: Uint8Array, passCover?: Uint8Array): number {
  let taken = 0;
  for (const needy of p.needy.values()) for (const T of needy) {
    const a = g.index[T * 3], b = g.index[T * 3 + 1], c = g.index[T * 3 + 2];
    rasterUv(g.uv[a * 2], g.uv[a * 2 + 1], g.uv[b * 2], g.uv[b * 2 + 1], g.uv[c * 2], g.uv[c * 2 + 1], size, (q) => {
      const i = q * 4;
      if (into[i + 3] !== 0 || pass[i + 3] === 0) return;
      for (let j = 0; j < 4; j++) into[i + j] = pass[i + j];
      if (intoCover && passCover) for (let j = 0; j < 4; j++) intoCover[i + j] = passCover[i + j];
      taken++;
    });
  }
  return taken;
}
