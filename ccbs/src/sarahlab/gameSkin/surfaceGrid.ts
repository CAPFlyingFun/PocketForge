/**
 * HER SKIN AS A SURFACE TO STAND ON: the closest point of a triangle mesh to a place, found through a uniform grid, with an
 * optional FACING GATE -- only triangles that face within `gate` of a given way are taken. The game skin (`remesh.ts`) is
 * laid on her full skin by it, and every point of the game skin is linked to her by it (`link.ts`). The gate keeps a point
 * on the side of her it was on: between two fingers a few millimetres apart, or between her lips, the nearest skin
 * across the gap faces the other way.
 * Pure: plain arrays in, plain numbers out.
 */

export interface SurfaceHit {
  /** The triangle, its barycentric weights (on its corners as `index` lists them), the point, and its distance squared. */
  tri: number;
  u: number; v: number; w: number;
  x: number; y: number; z: number;
  d2: number;
}

export class SurfaceGrid {
  readonly pos: Float64Array;
  readonly index: Uint32Array;
  /** Each triangle's unit facing (its corners' winding: counter-clockwise from outside). */
  readonly faceNormal: Float64Array;
  private readonly cell: number;
  private readonly min: [number, number, number];
  private readonly dims: [number, number, number];
  private readonly start: Uint32Array;
  private readonly items: Uint32Array;
  private stamp: Uint32Array;
  private tick = 0;

  /** `cell`: the grid's cell size (metres); about twice her mean edge is a good one. */
  constructor(pos: ArrayLike<number>, index: ArrayLike<number>, cell?: number) {
    this.pos = Float64Array.from(pos);
    this.index = Uint32Array.from(index);
    const P = this.pos, I = this.index, nt = I.length / 3;
    this.faceNormal = new Float64Array(nt * 3);
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], edge = 0;
    for (let i = 0; i < P.length; i += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], P[i + c]); hi[c] = Math.max(hi[c], P[i + c]); }
    for (let t = 0; t < nt; t++) {
      const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      this.faceNormal[t * 3] = nx; this.faceNormal[t * 3 + 1] = ny; this.faceNormal[t * 3 + 2] = nz;
      edge += Math.hypot(ux, uy, uz);
    }
    this.cell = cell ?? Math.max(1e-4, (2 * edge) / Math.max(1, nt));
    this.min = [lo[0] - this.cell, lo[1] - this.cell, lo[2] - this.cell];
    this.dims = [0, 1, 2].map((c) => Math.max(1, Math.ceil((hi[c] - lo[c]) / this.cell) + 3)) as [number, number, number];
    const cells = this.dims[0] * this.dims[1] * this.dims[2];
    // (two passes: count, then fill -- each triangle in every cell its box touches)
    const count = new Uint32Array(cells + 1);
    const boxOf = (t: number, f: (k: number) => void) => {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let c = 0; c < 3; c++) { const p = I[t * 3 + c] * 3; x0 = Math.min(x0, P[p]); y0 = Math.min(y0, P[p + 1]); z0 = Math.min(z0, P[p + 2]); x1 = Math.max(x1, P[p]); y1 = Math.max(y1, P[p + 1]); z1 = Math.max(z1, P[p + 2]); }
      const [i0, j0, k0] = this.cellOf(x0, y0, z0), [i1, j1, k1] = this.cellOf(x1, y1, z1);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) f((k * this.dims[1] + j) * this.dims[0] + i);
    };
    for (let t = 0; t < nt; t++) boxOf(t, (k) => { count[k + 1]++; });
    for (let k = 0; k < cells; k++) count[k + 1] += count[k];
    this.start = count;
    this.items = new Uint32Array(count[cells]);
    const fill = count.slice(0, cells);
    for (let t = 0; t < nt; t++) boxOf(t, (k) => { this.items[fill[k]++] = t; });
    this.stamp = new Uint32Array(nt);
  }

  private cellOf(x: number, y: number, z: number): [number, number, number] {
    const d = this.dims;
    return [
      Math.min(d[0] - 1, Math.max(0, Math.floor((x - this.min[0]) / this.cell))),
      Math.min(d[1] - 1, Math.max(0, Math.floor((y - this.min[1]) / this.cell))),
      Math.min(d[2] - 1, Math.max(0, Math.floor((z - this.min[2]) / this.cell))),
    ];
  }

  /**
   * The closest point of the surface to (x, y, z), among triangles facing within `gate` (the cosine of the most angle
   * allowed) of the way (gx, gy, gz) when one is given; none further than `reach`. Null when none is found.
   */
  closest(x: number, y: number, z: number, reach = Infinity, way?: readonly [number, number, number] | null, gate = 0): SurfaceHit | null {
    const best: SurfaceHit = { tri: -1, u: 0, v: 0, w: 0, x: 0, y: 0, z: 0, d2: reach * reach };
    if (++this.tick === 0xffffffff) { this.stamp.fill(0); this.tick = 1; }
    const [ci, cj, ck] = this.cellOf(x, y, z), d = this.dims;
    // (no further out than the reach, nor than the grid)
    const most = Math.min(Math.max(d[0], d[1], d[2]), Number.isFinite(reach) ? Math.ceil(reach / this.cell) + 1 : Infinity);
    const scratch = { u: 0, v: 0, w: 0, x: 0, y: 0, z: 0 };
    for (let r = 0; r <= most; r++) {
      // (a ring r cells out lies at least (r - 1) cells away: once that passes the best, nothing further can beat it)
      const near = Math.max(0, r - 1) * this.cell;
      if (near * near > best.d2) break;
      // (the ring's shell alone: on its two k faces every cell, between them only its edge in i and j)
      for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
        const rim = Math.abs(i - ci) === r || Math.abs(j - cj) === r, step = rim || r === 0 ? 1 : 2 * r;
        for (let k = ck - r; k <= ck + r; k += step) {
        if (i < 0 || j < 0 || k < 0 || i >= d[0] || j >= d[1] || k >= d[2]) continue;
        const cell = (k * d[1] + j) * d[0] + i;
        for (let s = this.start[cell], e = this.start[cell + 1]; s < e; s++) {
          const t = this.items[s];
          if (this.stamp[t] === this.tick) continue;
          this.stamp[t] = this.tick;
          if (way && this.faceNormal[t * 3] * way[0] + this.faceNormal[t * 3 + 1] * way[1] + this.faceNormal[t * 3 + 2] * way[2] < gate) continue;
          const d2 = this.onTriangle(t, x, y, z, scratch);
          if (d2 < best.d2) { best.tri = t; best.d2 = d2; best.u = scratch.u; best.v = scratch.v; best.w = scratch.w; best.x = scratch.x; best.y = scratch.y; best.z = scratch.z; }
        }
        }
      }
    }
    return best.tri >= 0 ? best : null;
  }

  /** The closest point of triangle t to p (Ericson, Real-Time Collision Detection 5.1.5), its weights on a, b, c. */
  onTriangle(t: number, px: number, py: number, pz: number, out: { u: number; v: number; w: number; x: number; y: number; z: number }): number {
    const P = this.pos, I = this.index, a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const ax = P[a], ay = P[a + 1], az = P[a + 2];
    const abx = P[b] - ax, aby = P[b + 1] - ay, abz = P[b + 2] - az, acx = P[c] - ax, acy = P[c + 1] - ay, acz = P[c + 2] - az;
    const apx = px - ax, apy = py - ay, apz = pz - az;
    const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
    let u: number, v: number, w: number;
    if (d1 <= 0 && d2 <= 0) { u = 1; v = 0; w = 0; } else {
      const bpx = px - P[b], bpy = py - P[b + 1], bpz = pz - P[b + 2];
      const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
      if (d3 >= 0 && d4 <= d3) { u = 0; v = 1; w = 0; } else {
        const vc = d1 * d4 - d3 * d2;
        if (vc <= 0 && d1 >= 0 && d3 <= 0) { const s = d1 / (d1 - d3); u = 1 - s; v = s; w = 0; } else {
          const cpx = px - P[c], cpy = py - P[c + 1], cpz = pz - P[c + 2];
          const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
          if (d6 >= 0 && d5 <= d6) { u = 0; v = 0; w = 1; } else {
            const vb = d5 * d2 - d1 * d6;
            if (vb <= 0 && d2 >= 0 && d6 <= 0) { const s = d2 / (d2 - d6); u = 1 - s; v = 0; w = s; } else {
              const va = d3 * d6 - d5 * d4;
              if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const s = (d4 - d3) / (d4 - d3 + (d5 - d6)); u = 0; v = 1 - s; w = s; } else {
                const den = 1 / (va + vb + vc); v = vb * den; w = vc * den; u = 1 - v - w;
              }
            }
          }
        }
      }
    }
    out.u = u; out.v = v; out.w = w;
    out.x = ax + abx * v + acx * w; out.y = ay + aby * v + acy * w; out.z = az + abz * v + acz * w;
    const dx = px - out.x, dy = py - out.y, dz = pz - out.z;
    return dx * dx + dy * dy + dz * dz;
  }
}
