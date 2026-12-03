/** A few points' places, gridded: pure. */
/** Points in cells of side `cell`: what is within `r` of a place, found by its 27 cells. */
export class PointGrid {
  private readonly keys: Float64Array;
  private readonly order: Uint32Array;
  /** `which`: the points of `P` (three numbers a point) that are gridded */
  constructor(private readonly P: ArrayLike<number>, private readonly cell: number, which: ArrayLike<number>) {
    const n = which.length, keys = new Float64Array(n), order = new Uint32Array(n);
    for (let k = 0; k < n; k++) order[k] = which[k];
    const keyOf = (v: number) => this.key(Math.floor(P[v * 3] / cell), Math.floor(P[v * 3 + 1] / cell), Math.floor(P[v * 3 + 2] / cell));
    const ks = new Float64Array(n); for (let k = 0; k < n; k++) ks[k] = keyOf(order[k]);
    const idx = Array.from({ length: n }, (_, k) => k).sort((a, b) => ks[a] - ks[b]);
    for (let k = 0; k < n; k++) { keys[k] = ks[idx[k]]; }
    const o2 = new Uint32Array(n); for (let k = 0; k < n; k++) o2[k] = order[idx[k]];
    this.keys = keys; this.order = o2;
  }
  private key(x: number, y: number, z: number): number { return ((x + 4096) * 8192 + (y + 4096)) * 8192 + (z + 4096); }
  private lower(k: number): number { let lo = 0, hi = this.keys.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.keys[m] < k) lo = m + 1; else hi = m; } return lo; }
  /** each point within `r` of (x, y, z), with its squared distance */
  near(x: number, y: number, z: number, r: number, each: (v: number, d2: number) => void): void {
    const c = this.cell, P = this.P, r2 = r * r;
    const cx = Math.floor(x / c), cy = Math.floor(y / c), cz = Math.floor(z / c), span = Math.ceil(r / c);
    for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) for (let k = -span; k <= span; k++) {
      const key = this.key(cx + i, cy + j, cz + k);
      for (let s = this.lower(key); s < this.keys.length && this.keys[s] === key; s++) {
        const v = this.order[s], dx = P[v * 3] - x, dy = P[v * 3 + 1] - y, dz = P[v * 3 + 2] - z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 <= r2) each(v, d2);
      }
    }
  }
}

