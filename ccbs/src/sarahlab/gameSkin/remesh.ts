/**
 * A NEW SKIN LAID OVER HERS (Joshua, 2026-11-28: "add new (procedural) skin over the existing skin and if it looks good and I
 * approve, you can link it to the skeleton/old skin points and then remove/hide the other larger GLB model all together to
 * save all the vertices"). Isotropic remeshing after Botsch & Kobbelt (2004, "A remeshing approach to multiresolution
 * modeling"), its edge length set place by place (`sizeAt`): over and over, edges too long are split, edges too short are
 * collapsed, edges are flipped toward six edges a point, and every point is slid along the surface toward the middle of
 * its neighbours and laid back ON HER SKIN (`SurfaceGrid`, facing-gated). What comes out is a mesh of even triangles,
 * finer where she has detail, whose every point lies on her full skin.
 * Pure: plain arrays in, plain arrays out. A closed manifold mesh in (hers is: 0 open edges, 0 shared by three -- MEASURED
 * 2026-11-28), and one out.
 */
import { SurfaceGrid, type SurfaceHit } from './surfaceGrid';

export interface RemeshOptions {
  /** Her full skin, to lay every point on. */
  readonly surface: SurfaceGrid;
  /** The edge length wanted at a point of her skin (metres), by where it lies on her: a triangle and its weights. */
  readonly sizeAt: (hit: SurfaceHit) => number;
  /** Rounds of split, collapse, flip and smooth. */
  readonly rounds?: number;
  /** A point is laid on skin facing within this of its own facing (a cosine): never across a gap onto skin facing back. */
  readonly gate?: number;
  /** How far a point moves toward the middle of its neighbours in a round (0..1). */
  readonly relax?: number;
  /** Called after each round with how many points and triangles there are. */
  readonly progress?: (round: number, points: number, triangles: number) => void;
}

export const REMESH_DEFAULTS = Object.freeze({ rounds: 12, gate: 0.2, relax: 0.6 });

/** An edge's key: its two points, the smaller first. */
const keyOf = (a: number, b: number): number => (a < b ? a * 0x100000 + b : b * 0x100000 + a);

export function remesh(startPos: ArrayLike<number>, startIndex: ArrayLike<number>, options: RemeshOptions): { pos: Float64Array; index: Uint32Array; hits: SurfaceHit[] } {
  const { surface, sizeAt } = options, rounds = options.rounds ?? REMESH_DEFAULTS.rounds, gate = options.gate ?? REMESH_DEFAULTS.gate, relax = options.relax ?? REMESH_DEFAULTS.relax;
  const P: number[] = Array.from(startPos), T: number[] = Array.from(startIndex);
  let nv = P.length / 3;
  const pointAlive: boolean[] = new Array(nv).fill(true), triAlive: boolean[] = new Array(T.length / 3).fill(true);
  const size: number[] = new Array(nv).fill(0), hits: (SurfaceHit | null)[] = new Array(nv).fill(null);

  // ---- adjacency, built afresh for each pass
  let triOf: number[][] = [];
  let edgeTris = new Map<number, number[]>();
  const rebuild = () => {
    triOf = Array.from({ length: nv }, () => []);
    edgeTris = new Map();
    for (let t = 0; t < T.length / 3; t++) {
      if (!triAlive[t]) continue;
      for (let c = 0; c < 3; c++) {
        const a = T[t * 3 + c], b = T[t * 3 + (c + 1) % 3];
        triOf[a].push(t);
        const k = keyOf(a, b), list = edgeTris.get(k);
        if (list) list.push(t); else edgeTris.set(k, [t]);
      }
    }
  };
  const opposite = (t: number, a: number, b: number): number => { for (let c = 0; c < 3; c++) { const x = T[t * 3 + c]; if (x !== a && x !== b) return x; } return -1; };
  const has = (t: number, a: number, b: number): boolean => { for (let c = 0; c < 3; c++) if (T[t * 3 + c] === a && T[t * 3 + (c + 1) % 3] === b) return true; return false; };
  const len = (a: number, b: number) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
  const normalOf = (a: number, b: number, c: number, ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2], cx = P[c * 3], cy = P[c * 3 + 1], cz = P[c * 3 + 2]): [number, number, number, number] => {
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    return l > 1e-20 ? [nx / l, ny / l, nz / l, l / 2] : [0, 0, 0, 0];
  };
  const pointNormal = (v: number): [number, number, number] => {
    let x = 0, y = 0, z = 0;
    for (const t of triOf[v]) { const n = normalOf(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]); x += n[0] * n[3]; y += n[1] * n[3]; z += n[2] * n[3]; }
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  };
  /**
   * Which way a point faces on HER: the skin it was last laid on, while it has been laid. Not its own triangles' mean --
   * at the bottom of a fold of her (between her cheeks, between her lips) a point's triangles lie on both walls, their mean
   * faces out of the fold, and a point gated by it was laid on the fold's floor: the 20k skin piled 16 points on one there
   * (MEASURED 2026-11-28).
   */
  const facing = (v: number): [number, number, number] => {
    const h = hits[v];
    if (!h) return pointNormal(v);
    const N = surface.faceNormal;
    return [N[h.tri * 3], N[h.tri * 3 + 1], N[h.tri * 3 + 2]];
  };
  /** Lay point v on her skin, facing as `way` (or as it faced, `facing`); its size is read where it lands. */
  const project = (v: number, way?: [number, number, number]) => {
    const w = way ?? facing(v), reach = Math.max(0.01, 3 * (size[v] || 0.02));
    // (facing as it does, or -- a point whose own facing is lost in a fold -- the nearest skin; never further than its reach)
    const hit = surface.closest(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], reach, w, gate) ?? surface.closest(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], reach);
    if (!hit) return;
    P[v * 3] = hit.x; P[v * 3 + 1] = hit.y; P[v * 3 + 2] = hit.z;
    hits[v] = hit; size[v] = sizeAt(hit);
  };
  const addPoint = (x: number, y: number, z: number) => { P.push(x, y, z); pointAlive.push(true); size.push(0); hits.push(null); return nv++; };
  const target = (a: number, b: number) => 0.5 * (size[a] + size[b]);

  // the start, laid on her
  rebuild();
  for (let v = 0; v < nv; v++) project(v);

  // ---- split every edge longer than 4/3 of its size at its middle
  const splitPass = (): number => {
    rebuild();
    const long: [number, number, number][] = [];
    for (const [k, ts] of edgeTris) {
      if (ts.length !== 2) continue;
      const a = Math.floor(k / 0x100000), b = k % 0x100000, l = len(a, b);
      if (l > (4 / 3) * target(a, b)) long.push([l / target(a, b), a, b]);
    }
    long.sort((p, q) => q[0] - p[0]);
    const touched = new Set<number>();
    let done = 0;
    for (const [, a0, b0] of long) {
      const ts = edgeTris.get(keyOf(a0, b0))!;
      if (touched.has(ts[0]) || touched.has(ts[1])) continue;
      // (t1 holds a -> b, t2 holds b -> a)
      const [t1, t2] = has(ts[0], a0, b0) ? ts : [ts[1], ts[0]];
      const a = a0, b = b0, c = opposite(t1, a, b), d = opposite(t2, a, b);
      // (the new point faces as its two ends do on her; where they face apart, as the first)
      const fa = facing(a), fb = facing(b);
      const m = addPoint(0.5 * (P[a * 3] + P[b * 3]), 0.5 * (P[a * 3 + 1] + P[b * 3 + 1]), 0.5 * (P[a * 3 + 2] + P[b * 3 + 2]));
      const agree = fa[0] * fb[0] + fa[1] * fb[1] + fa[2] * fb[2] > 0.3;
      const way: [number, number, number] = agree ? [fa[0] + fb[0], fa[1] + fb[1], fa[2] + fb[2]] : fa, wl = Math.hypot(...way) || 1;
      size[m] = target(a, b);
      project(m, [way[0] / wl, way[1] / wl, way[2] / wl]);
      // (a, m, c) and (m, b, c) for t1; (b, m, d) and (m, a, d) for t2
      T[t1 * 3] = a; T[t1 * 3 + 1] = m; T[t1 * 3 + 2] = c;
      T[t2 * 3] = b; T[t2 * 3 + 1] = m; T[t2 * 3 + 2] = d;
      const t3 = T.length / 3; T.push(m, b, c); triAlive.push(true);
      const t4 = T.length / 3; T.push(m, a, d); triAlive.push(true);
      touched.add(t1); touched.add(t2); touched.add(t3); touched.add(t4);
      done++;
    }
    return done;
  };

  // ---- collapse every edge shorter than 4/5 of its size to its middle, where nothing would grow too long or turn over
  const collapsePass = (): number => {
    rebuild();
    const short: [number, number, number][] = [];
    for (const [k, ts] of edgeTris) {
      if (ts.length !== 2) continue;
      const a = Math.floor(k / 0x100000), b = k % 0x100000, l = len(a, b);
      if (l < (4 / 5) * target(a, b)) short.push([l / target(a, b), a, b]);
    }
    short.sort((p, q) => p[0] - q[0]);
    const touched = new Set<number>();
    let done = 0;
    const ringOf = (v: number) => { const s = new Set<number>(); for (const t of triOf[v]) if (triAlive[t]) for (let c = 0; c < 3; c++) s.add(T[t * 3 + c]); s.delete(v); return s; };
    for (const [, a, b] of short) {
      if (!pointAlive[a] || !pointAlive[b] || touched.has(a) || touched.has(b)) continue;
      const ts = edgeTris.get(keyOf(a, b));
      if (!ts || ts.length !== 2 || !triAlive[ts[0]] || !triAlive[ts[1]]) continue;
      const ra = ringOf(a), rb = ringOf(b);
      let blocked = false;
      for (const x of ra) if (touched.has(x)) { blocked = true; break; }
      if (!blocked) for (const x of rb) if (touched.has(x)) { blocked = true; break; }
      if (blocked) continue;
      // (the link condition: a and b share exactly the two points across the edge -- no pinch, no closed handle cut)
      const c = opposite(ts[0], a, b), d = opposite(ts[1], a, b);
      let shared = 0;
      for (const x of ra) if (rb.has(x)) shared++;
      if (shared !== 2 || c === d) continue;
      // (no point of so few edges that the collapse would leave a spike: a valence-3 neighbour across the edge)
      if (ringOf(c).size <= 3 || ringOf(d).size <= 3) continue;
      const mx = 0.5 * (P[a * 3] + P[b * 3]), my = 0.5 * (P[a * 3 + 1] + P[b * 3 + 1]), mz = 0.5 * (P[a * 3 + 2] + P[b * 3 + 2]);
      const hi = (4 / 3) * target(a, b);
      let ok = true;
      for (const x of [...ra, ...rb]) if (x !== a && x !== b && Math.hypot(P[x * 3] - mx, P[x * 3 + 1] - my, P[x * 3 + 2] - mz) > hi) { ok = false; break; }
      if (!ok) continue;
      // (no triangle left round them turns over)
      for (const t of [...triOf[a], ...triOf[b]]) {
        if (!triAlive[t] || t === ts[0] || t === ts[1]) continue;
        const i0 = T[t * 3], i1 = T[t * 3 + 1], i2 = T[t * 3 + 2], before = normalOf(i0, i1, i2);
        const at = (i: number): [number, number, number] => (i === a || i === b ? [mx, my, mz] : [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
        const p0 = at(i0), p1 = at(i1), p2 = at(i2), after = normalOf(i0, i1, i2, ...p0, ...p1, ...p2);
        if (after[3] < 1e-12 || after[0] * before[0] + after[1] * before[1] + after[2] * before[2] < 0.3) { ok = false; break; }
      }
      if (!ok) continue;
      // b into a, at their middle
      triAlive[ts[0]] = false; triAlive[ts[1]] = false;
      for (const t of triOf[b]) if (triAlive[t]) for (let c2 = 0; c2 < 3; c2++) if (T[t * 3 + c2] === b) T[t * 3 + c2] = a;
      triOf[a] = [...triOf[a], ...triOf[b]].filter((t) => triAlive[t]);
      pointAlive[b] = false;
      P[a * 3] = mx; P[a * 3 + 1] = my; P[a * 3 + 2] = mz;
      project(a);
      touched.add(a); touched.add(b);
      for (const x of ra) touched.add(x);
      for (const x of rb) touched.add(x);
      done++;
    }
    return done;
  };

  // ---- flip edges toward six edges a point, where the two triangles lie nearly flat and stay so
  const flipPass = (): number => {
    rebuild();
    const valence = new Int32Array(nv);
    for (const k of edgeTris.keys()) { valence[Math.floor(k / 0x100000)]++; valence[k % 0x100000]++; }
    const touched = new Set<number>();
    let done = 0;
    for (const [k, ts] of [...edgeTris]) {
      if (ts.length !== 2 || touched.has(ts[0]) || touched.has(ts[1])) continue;
      const a0 = Math.floor(k / 0x100000), b0 = k % 0x100000;
      const [t1, t2] = has(ts[0], a0, b0) ? ts : [ts[1], ts[0]];
      const a = a0, b = b0, c = opposite(t1, a, b), d = opposite(t2, a, b);
      if (c === d || edgeTris.has(keyOf(c, d))) continue;
      const dev = (x: number) => Math.abs(x - 6);
      const before = dev(valence[a]) + dev(valence[b]) + dev(valence[c]) + dev(valence[d]);
      const after = dev(valence[a] - 1) + dev(valence[b] - 1) + dev(valence[c] + 1) + dev(valence[d] + 1);
      if (after >= before || valence[a] <= 3 || valence[b] <= 3) continue;
      const n1 = normalOf(a, b, c), n2 = normalOf(b, a, d);
      if (n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] < 0.7) continue;
      const m1 = normalOf(a, d, c), m2 = normalOf(d, b, c), ox = n1[0] + n2[0], oy = n1[1] + n2[1], oz = n1[2] + n2[2], ol = Math.hypot(ox, oy, oz) || 1;
      if (m1[3] < 1e-12 || m2[3] < 1e-12 || (m1[0] * ox + m1[1] * oy + m1[2] * oz) / ol < 0.5 || (m2[0] * ox + m2[1] * oy + m2[2] * oz) / ol < 0.5) continue;
      T[t1 * 3] = a; T[t1 * 3 + 1] = d; T[t1 * 3 + 2] = c;
      T[t2 * 3] = d; T[t2 * 3 + 1] = b; T[t2 * 3 + 2] = c;
      valence[a]--; valence[b]--; valence[c]++; valence[d]++;
      edgeTris.delete(k); edgeTris.set(keyOf(c, d), [t1, t2]);
      touched.add(t1); touched.add(t2);
      done++;
    }
    return done;
  };

  // ---- a point with two or three edges is a fin or a dimple: taken out, its triangles made one or none
  const cleanPass = (): number => {
    rebuild();
    let done = 0;
    const touched = new Set<number>();
    for (let v = 0; v < nv; v++) {
      if (!pointAlive[v] || touched.has(v)) continue;
      const ts = triOf[v].filter((t) => triAlive[t]);
      if (ts.length !== 2 && ts.length !== 3) continue;
      const ring = new Set<number>();
      for (const t of ts) for (let c = 0; c < 3; c++) ring.add(T[t * 3 + c]);
      ring.delete(v);
      if ([...ring].some((x) => touched.has(x))) continue;
      if (ts.length === 2) {
        if (ring.size !== 2) continue;
        for (const t of ts) triAlive[t] = false;
      } else {
        if (ring.size !== 3) continue;
        // (the three round it in their own turn: v's first triangle gives a -> b, and the others close it)
        const t0 = ts[0];
        let a = -1, b = -1;
        for (let c = 0; c < 3; c++) if (T[t0 * 3 + c] === v) { a = T[t0 * 3 + (c + 1) % 3]; b = T[t0 * 3 + (c + 2) % 3]; }
        const c3 = [...ring].find((x) => x !== a && x !== b)!;
        if (edgeTris.has(keyOf(a, b)) && (edgeTris.get(keyOf(a, b))!.filter((t) => triAlive[t] && !ts.includes(t)).length > 1)) continue;
        for (const t of ts) triAlive[t] = false;
        T.push(a, b, c3); triAlive.push(true);
      }
      pointAlive[v] = false;
      touched.add(v); for (const x of ring) touched.add(x);
      done++;
    }
    return done;
  };

  // ---- a sliver (an angle under `sliver` degrees): its shortest edge collapsed where it is short, else its longest flipped
  const repairPass = (sliver: number): number => {
    rebuild();
    const touched = new Set<number>();
    let done = 0;
    const angleAt = (a: number, b: number, c: number) => {
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      const cos = (ux * vx + uy * vy + uz * vz) / (Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz) || 1);
      return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
    };
    const ringOf = (v: number) => { const s2 = new Set<number>(); for (const t of triOf[v]) if (triAlive[t]) for (let c = 0; c < 3; c++) s2.add(T[t * 3 + c]); s2.delete(v); return s2; };
    for (let t = 0; t < T.length / 3; t++) {
      if (!triAlive[t] || touched.has(t)) continue;
      const v3 = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]];
      const angles = v3.map((_, c) => angleAt(v3[c], v3[(c + 1) % 3], v3[(c + 2) % 3]));
      if (Math.min(...angles) >= sliver) continue;
      const lens = v3.map((_, c) => len(v3[c], v3[(c + 1) % 3]));
      const s0 = lens.indexOf(Math.min(...lens)), l0 = lens.indexOf(Math.max(...lens));
      if (lens[s0] < 0.5 * lens[l0]) {
        // (collapse the short edge a-b to its middle, if the surface's shape round it allows)
        const a = v3[s0], b = v3[(s0 + 1) % 3], ts = edgeTris.get(keyOf(a, b));
        if (!ts || ts.length !== 2 || ts.some((x) => touched.has(x) || !triAlive[x])) continue;
        const ra = ringOf(a), rb = ringOf(b);
        let shared = 0; for (const x of ra) if (rb.has(x)) shared++;
        if (shared !== 2 || [...ra, ...rb].some((x) => touched.has(x))) continue;
        const c = opposite(ts[0], a, b), d = opposite(ts[1], a, b);
        if (ringOf(c).size <= 3 || ringOf(d).size <= 3) continue;
        const mx = 0.5 * (P[a * 3] + P[b * 3]), my = 0.5 * (P[a * 3 + 1] + P[b * 3 + 1]), mz = 0.5 * (P[a * 3 + 2] + P[b * 3 + 2]);
        let ok = true;
        for (const u of [...triOf[a], ...triOf[b]]) {
          if (!triAlive[u] || u === ts[0] || u === ts[1]) continue;
          const i0 = T[u * 3], i1 = T[u * 3 + 1], i2 = T[u * 3 + 2], before = normalOf(i0, i1, i2);
          const at = (i: number): [number, number, number] => (i === a || i === b ? [mx, my, mz] : [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
          const after = normalOf(i0, i1, i2, ...at(i0), ...at(i1), ...at(i2));
          if (after[3] < 1e-14 || after[0] * before[0] + after[1] * before[1] + after[2] * before[2] < 0) { ok = false; break; }
        }
        if (!ok) continue;
        triAlive[ts[0]] = false; triAlive[ts[1]] = false;
        for (const u of triOf[b]) if (triAlive[u]) for (let k = 0; k < 3; k++) if (T[u * 3 + k] === b) T[u * 3 + k] = a;
        triOf[a] = [...triOf[a], ...triOf[b]].filter((u) => triAlive[u]);
        pointAlive[b] = false;
        P[a * 3] = mx; P[a * 3 + 1] = my; P[a * 3 + 2] = mz;
        touched.add(a); touched.add(b); for (const x of [...ra, ...rb]) touched.add(x);
        for (const u of triOf[a]) touched.add(u);
        done++;
      } else {
        // (a cap: flip its longest edge if the two triangles that make are fuller)
        const a = v3[l0], b = v3[(l0 + 1) % 3], ts = edgeTris.get(keyOf(a, b));
        if (!ts || ts.length !== 2 || ts.some((x) => touched.has(x))) continue;
        const [t1, t2] = has(ts[0], a, b) ? ts : [ts[1], ts[0]];
        const c = opposite(t1, a, b), d = opposite(t2, a, b);
        if (c === d || edgeTris.has(keyOf(c, d)) || ringOf(a).size <= 3 || ringOf(b).size <= 3) continue;
        const worst = (x: number, y: number, z: number) => Math.min(angleAt(x, y, z), angleAt(y, z, x), angleAt(z, x, y));
        if (Math.min(worst(a, d, c), worst(d, b, c)) <= Math.min(worst(a, b, c), worst(b, a, d))) continue;
        const n1 = normalOf(a, b, c), n2 = normalOf(b, a, d), m1 = normalOf(a, d, c), m2 = normalOf(d, b, c);
        const ox = n1[0] + n2[0], oy = n1[1] + n2[1], oz = n1[2] + n2[2];
        if (m1[0] * ox + m1[1] * oy + m1[2] * oz <= 0 || m2[0] * ox + m2[1] * oy + m2[2] * oz <= 0) continue;
        T[t1 * 3] = a; T[t1 * 3 + 1] = d; T[t1 * 3 + 2] = c;
        T[t2 * 3] = d; T[t2 * 3 + 1] = b; T[t2 * 3 + 2] = c;
        edgeTris.delete(keyOf(a, b)); edgeTris.set(keyOf(c, d), [t1, t2]);
        touched.add(t1); touched.add(t2);
        done++;
      }
    }
    return done;
  };

  // ---- slide each point along her toward the middle of its neighbours, and lay it back on her
  const smoothPass = () => {
    rebuild();
    const next = P.slice();
    for (let v = 0; v < nv; v++) {
      if (!pointAlive[v] || !triOf[v].length) continue;
      const ring = new Set<number>();
      for (const t of triOf[v]) for (let c = 0; c < 3; c++) ring.add(T[t * 3 + c]);
      ring.delete(v);
      // (each neighbour weighed by the area its size asks for: a point is drawn toward its denser side, whose spacing is
      // the smaller -- with every neighbour alike, as an even field has them, it is the plain middle)
      let cx = 0, cy = 0, cz = 0, wsum = 0;
      for (const x of ring) { const w = 1 / Math.max(1e-6, size[x] * size[x]); cx += P[x * 3] * w; cy += P[x * 3 + 1] * w; cz += P[x * 3 + 2] * w; wsum += w; }
      cx /= wsum; cy /= wsum; cz /= wsum;
      const n = pointNormal(v), dx = cx - P[v * 3], dy = cy - P[v * 3 + 1], dz = cz - P[v * 3 + 2], dn = dx * n[0] + dy * n[1] + dz * n[2];
      next[v * 3] = P[v * 3] + relax * (dx - dn * n[0]);
      next[v * 3 + 1] = P[v * 3 + 1] + relax * (dy - dn * n[1]);
      next[v * 3 + 2] = P[v * 3 + 2] + relax * (dz - dn * n[2]);
    }
    for (let i = 0; i < P.length; i++) P[i] = next[i];
    for (let v = 0; v < nv; v++) if (pointAlive[v] && triOf[v].length) project(v);
  };

  for (let r = 0; r < rounds; r++) {
    splitPass();
    // (a collapse blocks its neighbours for the rest of a pass: three passes let a coarse place come down in one round)
    for (let k = 0; k < 3 && collapsePass() > 0; k++);
    cleanPass();
    flipPass();
    smoothPass();
    if (options.progress) { let pts = 0, tri = 0; for (let v = 0; v < nv; v++) if (pointAlive[v]) pts++; for (const a of triAlive) if (a) tri++; options.progress(r, pts, tri); }
  }
  // the last round's flips and a last lay-on, its slivers mended, then the points kept, in order
  cleanPass();
  flipPass();
  smoothPass();
  for (let k = 0; k < 6 && repairPass(12) > 0; k++) cleanPass();
  cleanPass();
  rebuild();
  const keep = new Int32Array(nv).fill(-1);
  let n = 0;
  for (let v = 0; v < nv; v++) if (pointAlive[v] && triOf[v].length) keep[v] = n++;
  const pos = new Float64Array(n * 3), outHits: SurfaceHit[] = new Array(n);
  for (let v = 0; v < nv; v++) if (keep[v] >= 0) { pos.set([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], keep[v] * 3); outHits[keep[v]] = hits[v]!; }
  const index: number[] = [];
  for (let t = 0; t < T.length / 3; t++) if (triAlive[t]) index.push(keep[T[t * 3]], keep[T[t * 3 + 1]], keep[T[t * 3 + 2]]);
  return { pos, index: Uint32Array.from(index), hits: outHits };
}
