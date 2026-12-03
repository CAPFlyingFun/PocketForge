// ccbsLive/frozenCloth.ts
// ------------------------------------------------------------
// 🧊 HER CLOTH, SETTLED AND FROZEN (Joshua's Phase 5: "allowing cloth simulation, but also the ability to freeze the
// outfit like a painted outfit… if can run for 2s before freezing to lock the shape and let it settle for a moment").
//
// The builder's room hangs her cloth tee and her skirt on her and simulates them (its own cloth, its own rules). A bake
// lets that run for a moment, then takes the cloth as it hangs and keeps it as a plain mesh on HER OWN BONES:
//   * each of its points is given her bones' weights from the skin under it (the nearest of her points, eight of them,
//     evened over the cloth so a sleeve or a skirt bends as one piece; a cloth that lies on her trunk never takes her
//     arms' bones, so a skirt by her hand does not ride her hand);
//   * each point is taken back through those bones to where it would be with her at her bind, so the same bones put it
//     back where it hung, and move it as they move her;
//   * a layout of its own: the tee's pattern pieces, packed side by side (a pattern's pieces may lie on one another), or,
//     for a cloth with none (the skirt), unrolled round its own axis;
//   * packed into bytes (PFC1), gzipped with her shape's helpers, a project asset.
// Its look (colour, fabric, cut edges) is the room's own, drawn flat into that layout (skinnedUvBake.ts `bakeMeshUV`).
// Nothing of the builder's cloth is copied: what is read is where its points are and how it draws.
//
// Pure but for three.js's matrices; tested in scripts/test-frozen-cloth.mts.
// ------------------------------------------------------------
import * as THREE from 'three';

/** A frozen cloth as PocketForge draws it: on her bones, in her body file's own units (its bind space). */
export interface FrozenCloth {
  /** Three numbers a point: where it is with her at her bind. */
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** Its own layout (two a point, 0..1). */
  readonly uv: Float32Array;
  /** Her bones (four a point) and how much each carries it (summing to 1). */
  readonly skinIndex: Uint16Array;
  readonly skinWeight: Float32Array;
  readonly index: Uint32Array;
}

// ---------------------------------------------------------------- her bones' weights for each point of the cloth

/** GAME TUNING: how many of her points a cloth point takes her bones from, and how many times they are evened over it. */
export const CLOTH_BIND = Object.freeze({
  /** Her points a cloth point is bound from (by 1 / (distance² + near²)). */
  nearest: 8,
  /** A point this near counts as on her (the room's units a metre times this: 1 cm). */
  nearM: 0.01,
  /** Rounds of evening over the cloth (each point half its own, half its neighbours' mean). */
  passes: 6,
  /** Her points no further than this are looked at (metres): a skirt's hem stands off her. */
  reachM: 0.6,
  /** An island of the cloth that lies on her arms (this share of its points nearest a point her arms carry most of) may
   * take her arms' bones: a sleeve. Any other never does. */
  sleeveShare: 0.25,
});

/** Her points as the cloth is bound to them: where they stand now, and her bones' weights on each (four a point). */
export interface BodyPoints {
  readonly world: Float32Array;
  readonly skinIndex: ArrayLike<number>;
  readonly skinWeight: ArrayLike<number>;
  /** How many bones her skeleton has. */
  readonly bones: number;
  /** Her arms' bones (from each shoulder down): a cloth on her trunk is never carried by them. */
  readonly armBones: ReadonlySet<number>;
}

/** Her bones' weights for each point of the cloth (world: three numbers a point, where it hangs, in the room's units). */
export function clothWeights(world: Float32Array, islands: Int32Array, neighbours: readonly (readonly number[])[], body: BodyPoints, unitsPerMetre: number): { skinIndex: Uint16Array; skinWeight: Float32Array } {
  const n = world.length / 3, B = body.bones, bodyN = body.world.length / 3;
  // a point her arms carry most of
  const army = new Uint8Array(bodyN);
  for (let p = 0; p < bodyN; p++) {
    let arm = 0;
    for (let k = 0; k < 4; k++) if (body.armBones.has(body.skinIndex[p * 4 + k])) arm += body.skinWeight[p * 4 + k];
    army[p] = arm >= 0.5 ? 1 : 0;
  }
  const grid = new PointGrid(body.world, 0.03 * unitsPerMetre);
  const reach = CLOTH_BIND.reachM * unitsPerMetre;
  // which islands are sleeves: their points' nearest of her is her arm
  const islandCount = islands.reduce((m, v) => Math.max(m, v + 1), 0);
  const onArm = new Float64Array(islandCount), inIsland = new Float64Array(islandCount);
  for (let i = 0; i < n; i++) {
    const p = grid.nearest(world, i, reach, null);
    inIsland[islands[i]]++;
    if (p >= 0 && army[p]) onArm[islands[i]]++;
  }
  const sleeve = Array.from({ length: islandCount }, (_, k) => onArm[k] >= CLOTH_BIND.sleeveShare * inIsland[k]);
  // each point's bones from her points nearest it (her arms' left out of anything that is not a sleeve)
  let dense = new Float32Array(n * B);
  const near2 = (CLOTH_BIND.nearM * unitsPerMetre) ** 2;
  for (let i = 0; i < n; i++) {
    const skip = sleeve[islands[i]] ? null : army;
    const found = grid.kNearest(world, i, CLOTH_BIND.nearest, reach, skip);
    if (!found.length) {
      // nothing of her within reach: the nearest of her anywhere
      const p = grid.nearest(world, i, Infinity, skip);
      if (p >= 0) found.push([p, 0]);
    }
    for (const [p, d2] of found) {
      const w = 1 / (d2 + near2);
      for (let k = 0; k < 4; k++) dense[i * B + body.skinIndex[p * 4 + k]] += w * body.skinWeight[p * 4 + k];
    }
    normalise(dense, i * B, B);
  }
  // evened over the cloth (her points sit on her; the cloth bends as one piece)
  for (let pass = 0; pass < CLOTH_BIND.passes; pass++) {
    const next = new Float32Array(n * B);
    for (let i = 0; i < n; i++) {
      const nb = neighbours[i];
      for (let b = 0; b < B; b++) {
        let s = 0;
        for (const j of nb) s += dense[j * B + b];
        next[i * B + b] = nb.length ? 0.5 * dense[i * B + b] + 0.5 * s / nb.length : dense[i * B + b];
      }
    }
    dense = next;
  }
  // the four that carry most of each point
  const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const order = Array.from({ length: B }, (_, b) => b).sort((a, b) => dense[i * B + b] - dense[i * B + a]).slice(0, 4);
    let sum = 0;
    for (const b of order) sum += dense[i * B + b];
    order.forEach((b, k) => { skinIndex[i * 4 + k] = b; skinWeight[i * 4 + k] = sum > 0 ? dense[i * B + b] / sum : k === 0 ? 1 : 0; });
  }
  return { skinIndex, skinWeight };
}

function normalise(a: Float32Array, at: number, count: number) {
  let s = 0;
  for (let k = 0; k < count; k++) s += a[at + k];
  if (s > 0) for (let k = 0; k < count; k++) a[at + k] /= s;
}

/** Her points in cells, for the nearest of them to a point. */
class PointGrid {
  private readonly cells = new Map<number, number[]>();
  constructor(private readonly points: Float32Array, private readonly cell: number) {
    for (let p = 0; p < points.length / 3; p++) {
      const key = this.key(Math.floor(points[p * 3] / cell), Math.floor(points[p * 3 + 1] / cell), Math.floor(points[p * 3 + 2] / cell));
      let list = this.cells.get(key);
      if (!list) this.cells.set(key, (list = []));
      list.push(p);
    }
  }
  private key(x: number, y: number, z: number) { return ((x + 1024) * 2048 + (y + 1024)) * 2048 + (z + 1024); }
  /** The k of her points nearest `of[i]` within `reach` (and not `skip`ped), nearest first, with their distances squared. */
  kNearest(of: Float32Array, i: number, k: number, reach: number, skip: Uint8Array | null): [number, number][] {
    const x = of[i * 3], y = of[i * 3 + 1], z = of[i * 3 + 2];
    const cx = Math.floor(x / this.cell), cy = Math.floor(y / this.cell), cz = Math.floor(z / this.cell);
    const best: [number, number][] = [];
    const most = Math.ceil(reach / this.cell);
    for (let ring = 0; ring <= most; ring++) {
      for (let dx = -ring; dx <= ring; dx++) for (let dy = -ring; dy <= ring; dy++) for (let dz = -ring; dz <= ring; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) !== ring) continue;
        const list = this.cells.get(this.key(cx + dx, cy + dy, cz + dz));
        if (!list) continue;
        for (const p of list) {
          if (skip && skip[p]) continue;
          const d2 = (this.points[p * 3] - x) ** 2 + (this.points[p * 3 + 1] - y) ** 2 + (this.points[p * 3 + 2] - z) ** 2;
          if (d2 > reach * reach) continue;
          if (best.length < k) { best.push([p, d2]); best.sort((a, b) => a[1] - b[1]); }
          else if (d2 < best[k - 1][1]) { best[k - 1] = [p, d2]; best.sort((a, b) => a[1] - b[1]); }
        }
      }
      // (every point of a cell further out is at least `ring` cells away)
      if (best.length >= k && best[k - 1][1] <= (ring * this.cell) ** 2) break;
    }
    return best;
  }
  /** The nearest of her points to `of[i]` within `reach` (not `skip`ped), or -1. */
  nearest(of: Float32Array, i: number, reach: number, skip: Uint8Array | null): number {
    if (Number.isFinite(reach)) return this.kNearest(of, i, 1, reach, skip)[0]?.[0] ?? -1;
    let best = -1, d = Infinity;
    for (let p = 0; p < this.points.length / 3; p++) {
      if (skip && skip[p]) continue;
      const e = (this.points[p * 3] - of[i * 3]) ** 2 + (this.points[p * 3 + 1] - of[i * 3 + 1]) ** 2 + (this.points[p * 3 + 2] - of[i * 3 + 2]) ** 2;
      if (e < d) { d = e; best = p; }
    }
    return best;
  }
}

// ---------------------------------------------------------------- back to her bind

/**
 * Each point (and its normal) taken back through her bones to where it is with her at her bind, in her body's own
 * geometry space. three.js skins a point as world = M · Bⁱ · (Σ wᵢ Bᵢ) · B · v (M her mesh's place in the world, B its
 * bind matrix, Bᵢ each bone's world over its inverse bind); "attached" (glTF's, hers), Bⁱ is M⁻¹ each frame, so world =
 * (Σ wᵢ Bᵢ) · B · v; "detached", Bⁱ is B⁻¹. Back: v = B⁻¹ · (Σ wᵢ Bᵢ)⁻¹ · world (attached), or with M and B round it.
 * A normal goes back through the same turn, its scale taken out.
 */
export function unskin(world: Float32Array, worldNormals: Float32Array, skinIndex: Uint16Array, skinWeight: Float32Array, boneMatrices: readonly THREE.Matrix4[], bindMatrix: THREE.Matrix4, meshWorld: THREE.Matrix4, attached = true): { positions: Float32Array; normals: Float32Array } {
  const n = world.length / 3;
  const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3);
  const bindInverse = bindMatrix.clone().invert();
  // (what stands between the bones' sum and the world: nothing attached; M · B⁻¹ detached)
  const outer = attached ? new THREE.Matrix4() : meshWorld.clone().multiply(bindInverse);
  const sum = new THREE.Matrix4(), whole = new THREE.Matrix4(), back = new THREE.Matrix4(), turn = new THREE.Matrix3();
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    sum.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = skinWeight[i * 4 + k];
      if (!w) continue;
      const e = boneMatrices[skinIndex[i * 4 + k]].elements, o = sum.elements;
      for (let j = 0; j < 16; j++) o[j] += w * e[j];
    }
    // world = outer · S · B · v
    whole.copy(outer).multiply(sum).multiply(bindMatrix);
    back.copy(whole).invert();
    p.set(world[i * 3], world[i * 3 + 1], world[i * 3 + 2]).applyMatrix4(back);
    positions[i * 3] = p.x; positions[i * 3 + 1] = p.y; positions[i * 3 + 2] = p.z;
    turn.setFromMatrix4(back);
    q.set(worldNormals[i * 3], worldNormals[i * 3 + 1], worldNormals[i * 3 + 2]).applyMatrix3(turn).normalize();
    normals[i * 3] = q.x; normals[i * 3 + 1] = q.y; normals[i * 3 + 2] = q.z;
  }
  return { positions, normals };
}

// ---------------------------------------------------------------- its own layout

/** Its islands: points joined by its triangles, numbered from 0 (a point no triangle uses is an island of its own). */
export function islandsOf(count: number, index: ArrayLike<number>): Int32Array {
  const parent = Int32Array.from({ length: count }, (_, i) => i);
  const find = (a: number): number => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = find(index[t]), b = find(index[t + 1]), c = find(index[t + 2]);
    parent[b] = a; parent[find(c)] = a;
  }
  const out = new Int32Array(count), named = new Map<number, number>();
  for (let i = 0; i < count; i++) { const r = find(i); let k = named.get(r); if (k === undefined) named.set(r, (k = named.size)); out[i] = k; }
  return out;
}

/** Each point's neighbours along its triangles' edges (points at one place -- a pattern's seam -- are neighbours too). */
export function neighboursOf(positions: Float32Array, index: ArrayLike<number>): number[][] {
  const n = positions.length / 3, sets = Array.from({ length: n }, () => new Set<number>());
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    sets[a].add(b); sets[a].add(c); sets[b].add(a); sets[b].add(c); sets[c].add(a); sets[c].add(b);
  }
  // (a seam: one place, two points)
  const at = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(positions[i * 3] * 1e4)},${Math.round(positions[i * 3 + 1] * 1e4)},${Math.round(positions[i * 3 + 2] * 1e4)}`;
    const list = at.get(key);
    if (list) list.push(i); else at.set(key, [i]);
  }
  for (const list of at.values()) if (list.length > 1) for (const i of list) for (const j of list) if (i !== j) for (const k of sets[j]) sets[i].add(k);
  return sets.map((s) => [...s]);
}

/**
 * A layout unrolled round a cloth's own upright axis (a skirt: it has none of its own), from where each point was cut
 * (`rest`, three a point): across, its angle times the cloth's mean reach from the axis; down, its height. A triangle
 * across the line where the angle comes round is given copies of its points on the far side (`from`: each point's
 * original), so the layout has one seam and no triangle spans it.
 */
export function unrollLayout(rest: Float32Array, index: ArrayLike<number>): { uv: Float32Array; from: Uint32Array; index: Uint32Array } {
  const n = rest.length / 3;
  let cx = 0, cz = 0;
  for (let i = 0; i < n; i++) { cx += rest[i * 3]; cz += rest[i * 3 + 2]; }
  cx /= n; cz /= n;
  let reach = 0;
  const angle = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const dx = rest[i * 3] - cx, dz = rest[i * 3 + 2] - cz;
    angle[i] = Math.atan2(dz, dx);
    reach += Math.hypot(dx, dz);
  }
  reach /= n;
  const from: number[] = Array.from({ length: n }, (_, i) => i);
  const u: number[] = Array.from(angle, (a) => a * reach), v: number[] = Array.from({ length: n }, (_, i) => rest[i * 3 + 1]);
  const copy = new Map<number, number>();
  const out = Uint32Array.from(index);
  for (let t = 0; t + 2 < out.length; t += 3) {
    const a = angle[out[t]], b = angle[out[t + 1]], c = angle[out[t + 2]];
    if (Math.max(a, b, c) - Math.min(a, b, c) <= Math.PI) continue;
    // across the seam: its points on the negative side go round once more
    for (let k = 0; k < 3; k++) {
      const p = out[t + k];
      if (angle[p] >= 0) continue;
      let c2 = copy.get(p);
      if (c2 === undefined) { c2 = from.length; from.push(p); u.push((angle[p] + 2 * Math.PI) * reach); v.push(rest[p * 3 + 1]); copy.set(p, c2); }
      out[t + k] = c2;
    }
  }
  const uv = new Float32Array(from.length * 2);
  for (let i = 0; i < from.length; i++) { uv[i * 2] = u[i]; uv[i * 2 + 1] = v[i]; }
  return { uv, from: Uint32Array.from(from), index: out };
}

/**
 * A layout for a piece with none of its own (her bikini's: the builder draws its fabric by where each point is, not by a
 * layout): each triangle laid flat on the side of a box it faces most (six sides, by its own facing), its points split
 * where it meets a triangle laid on another side (`from`: each point's original). Its islands are packed after
 * (`packLayout`). PocketForge's, 2026-12-03.
 */
export function boxLayout(positions: Float32Array, index: ArrayLike<number>): { uv: Float32Array; from: Uint32Array; index: Uint32Array } {
  const out = new Uint32Array(index.length - (index.length % 3)), from: number[] = [], uv: number[] = [];
  const at = new Map<number, number>();
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    const axis = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
    const side = axis * 2 + ((axis === 0 ? nx : axis === 1 ? ny : nz) < 0 ? 1 : 0);
    for (let k = 0; k < 3; k++) {
      const p = index[t + k], key = p * 6 + side;
      let i = at.get(key);
      if (i === undefined) {
        i = from.length; from.push(p); at.set(key, i);
        const x = positions[p * 3], y = positions[p * 3 + 1], z = positions[p * 3 + 2];
        if (axis === 0) uv.push(z, y); else if (axis === 1) uv.push(x, z); else uv.push(x, y);
      }
      out[t + k] = i;
    }
  }
  return { uv: Float32Array.from(uv), from: Uint32Array.from(from), index: out };
}

/** GAME TUNING: room left round each island in the packed layout (of the whole: 4 texels of a 1024 picture). */
export const ISLAND_GAP = 4 / 1024;

/**
 * Its islands laid side by side in 0..1 at one scale, none on another (a tee's pattern pieces may lie on one another in
 * the pattern), as large as they fit; only the points its triangles use are moved. Rows of islands, tallest first.
 */
export function packLayout(uv: Float32Array, index: ArrayLike<number>): Float32Array {
  const n = uv.length / 2, used = new Uint8Array(n);
  for (let t = 0; t < index.length; t++) used[index[t]] = 1;
  const islands = islandsOf(n, index);
  const boxes = new Map<number, { x0: number; y0: number; x1: number; y1: number; x: number; y: number }>();
  for (let i = 0; i < n; i++) {
    if (!used[i]) continue;
    const k = islands[i], b = boxes.get(k);
    const x = uv[i * 2], y = uv[i * 2 + 1];
    if (!b) boxes.set(k, { x0: x, y0: y, x1: x, y1: y, x: 0, y: 0 });
    else { b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y); }
  }
  const list = [...boxes.values()].sort((a, b) => (b.y1 - b.y0) - (a.y1 - a.y0));
  const fits = (scale: number): boolean => {
    let x = ISLAND_GAP, y = ISLAND_GAP, row = 0;
    for (const b of list) {
      const w = (b.x1 - b.x0) * scale, h = (b.y1 - b.y0) * scale;
      if (w + 2 * ISLAND_GAP > 1 || h + 2 * ISLAND_GAP > 1) return false;
      if (x + w + ISLAND_GAP > 1) { x = ISLAND_GAP; y += row + ISLAND_GAP; row = 0; }
      b.x = x; b.y = y;
      x += w + ISLAND_GAP; row = Math.max(row, h);
    }
    return y + row + ISLAND_GAP <= 1;
  };
  let lo = 0, hi = 1;
  for (const b of list) hi = Math.max(hi, 1 / Math.max(1e-9, b.x1 - b.x0, b.y1 - b.y0));
  for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
  fits(lo);
  const out = new Float32Array(uv.length);
  for (let i = 0; i < n; i++) {
    if (!used[i]) continue;
    const b = boxes.get(islands[i])!;
    out[i * 2] = b.x + (uv[i * 2] - b.x0) * lo;
    out[i * 2 + 1] = b.y + (uv[i * 2 + 1] - b.y0) * lo;
  }
  return out;
}

// ---------------------------------------------------------------- bytes

const MAGIC = 0x31434650; // 'PFC1'
const HEAD = 36;

/**
 * A frozen cloth as bytes (not yet gzipped: bakedShape.ts `zipShape`):
 *   'PFC1' · u32 points · u32 corners · f32 box min ×3 · f32 box max ×3 (36 bytes)
 *   u16 position ×3 (across the box) · i16 normal ×3 · u16 uv ×2 · u8 bone ×4 · u8 weight ×4 (of 255) · u16 or u32 corner
 */
export function packCloth(c: FrozenCloth): Uint8Array {
  const n = c.positions.length / 3, m = c.index.length;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], c.positions[i * 3 + k]); max[k] = Math.max(max[k], c.positions[i * 3 + k]); }
  for (let k = 0; k < 3; k++) if (!(max[k] > min[k])) { min[k] = Math.min(min[k], 0); max[k] = min[k] + 1e-6; }
  for (let i = 0; i < c.skinIndex.length; i++) if (c.skinIndex[i] > 255) throw new Error('a frozen cloth carries no more than 256 bones');
  const wide = n > 65535;
  const bytes = new Uint8Array(HEAD + n * (6 + 6 + 4 + 4 + 4) + m * (wide ? 4 : 2));
  const view = new DataView(bytes.buffer);
  view.setUint32(0, MAGIC, true); view.setUint32(4, n, true); view.setUint32(8, m, true);
  for (let k = 0; k < 3; k++) { view.setFloat32(12 + k * 4, min[k], true); view.setFloat32(24 + k * 4, max[k], true); }
  let at = HEAD;
  for (let i = 0; i < n * 3; i++, at += 2) { const k = i % 3; view.setUint16(at, Math.round((c.positions[i] - min[k]) / (max[k] - min[k]) * 65535), true); }
  for (let i = 0; i < n * 3; i++, at += 2) view.setInt16(at, Math.round(Math.max(-1, Math.min(1, c.normals[i])) * 32767), true);
  for (let i = 0; i < n * 2; i++, at += 2) view.setUint16(at, Math.round(Math.max(0, Math.min(1, c.uv[i])) * 65535), true);
  for (let i = 0; i < n * 4; i++, at++) bytes[at] = c.skinIndex[i];
  for (let i = 0; i < n; i++) {
    // (the four weights in 255ths, still summing to 255: the largest takes what rounding left)
    const w = [0, 1, 2, 3].map((k) => Math.round(c.skinWeight[i * 4 + k] * 255));
    const big = w.indexOf(Math.max(...w));
    w[big] += 255 - w.reduce((a, b) => a + b, 0);
    for (let k = 0; k < 4; k++, at++) bytes[at] = Math.max(0, w[k]);
  }
  for (let i = 0; i < m; i++, at += wide ? 4 : 2) { if (wide) view.setUint32(at, c.index[i], true); else view.setUint16(at, c.index[i], true); }
  return bytes;
}

/** The bytes back (gzipped or not: bakedShape.ts `unzipShape` first). */
export function unpackCloth(bytes: Uint8Array): FrozenCloth {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < HEAD || view.getUint32(0, true) !== MAGIC) throw new Error('that is not a frozen cloth');
  const n = view.getUint32(4, true), m = view.getUint32(8, true), wide = n > 65535;
  if (bytes.byteLength < HEAD + n * 24 + m * (wide ? 4 : 2)) throw new Error('the frozen cloth is cut short');
  const min = [0, 1, 2].map((k) => view.getFloat32(12 + k * 4, true)), max = [0, 1, 2].map((k) => view.getFloat32(24 + k * 4, true));
  const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4), index = new Uint32Array(m);
  let at = HEAD;
  for (let i = 0; i < n * 3; i++, at += 2) { const k = i % 3; positions[i] = min[k] + view.getUint16(at, true) / 65535 * (max[k] - min[k]); }
  for (let i = 0; i < n * 3; i++, at += 2) normals[i] = view.getInt16(at, true) / 32767;
  for (let i = 0; i < n * 2; i++, at += 2) uv[i] = view.getUint16(at, true) / 65535;
  for (let i = 0; i < n * 4; i++, at++) skinIndex[i] = bytes[at];
  for (let i = 0; i < n * 4; i++, at++) skinWeight[i] = bytes[at] / 255;
  for (let i = 0; i < m; i++, at += wide ? 4 : 2) { index[i] = wide ? view.getUint32(at, true) : view.getUint16(at, true); if (index[i] >= n) throw new Error('the frozen cloth names a point it has not got'); }
  return { positions, normals, uv, skinIndex, skinWeight, index };
}
