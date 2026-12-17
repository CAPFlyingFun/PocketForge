/**
 * READINGS OF A SKIRT'S TOP (its ring: `columns` points round her, the first at her front, a quarter round her side). Its
 * top is latched at her hips and straight from there (`skirtDraft.ts` `SKIRT_LATCH`; Joshua, 2026-12-03: "All skirts
 * should be a straight line all around… not bow up"); these say how wavy and how straight it is as it is drawn, for the
 * room's probe and the bake room's report.
 *
 * Pure: plain arrays in, in whatever units they are given.
 */

/**
 * How wavy a closed ring is (`points` from slot `from`, `n` of them): the mean and the most of each point's distance from
 * the middle of its two neighbours (the ring's second difference, the units given), and how far its heights spread. A
 * circle of 72 points 17 cm round has 0.65 mm everywhere; a ripple of a millimetre every few points stands out at once.
 */
export function ringWave(points: ArrayLike<number>, from: number, n: number): { mean: number; most: number; heightSpread: number } {
  let sum = 0, most = 0, lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const a = from + ((i + n - 1) % n), b = from + i, c = from + ((i + 1) % n);
    const dx = points[b * 3] - (points[a * 3] + points[c * 3]) / 2, dy = points[b * 3 + 1] - (points[a * 3 + 1] + points[c * 3 + 1]) / 2, dz = points[b * 3 + 2] - (points[a * 3 + 2] + points[c * 3 + 2]) / 2;
    const d = Math.hypot(dx, dy, dz);
    sum += d; if (d > most) most = d;
    const y = points[b * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y;
  }
  return { mean: n ? sum / n : 0, most, heightSpread: n ? hi - lo : 0 };
}

/**
 * HOW FAR FROM STRAIGHT A RING IS SEEN FROM HER SIDE (`points` from slot `from`, `n` of them, `n` a multiple of 4): the
 * latches are its two side points, her front its first, her back the one half round. Each point of its front half is set
 * against the straight line, seen from her side, from the latches' middle to her front's point (how far forward of the
 * latches, along the way from them to her front, against its height), and each of its back half against the line to her
 * back's: the most any stands off it, up or down (the units given). 0 for a ring cut straight and carried whole.
 */
export function sideBend(points: ArrayLike<number>, from: number, n: number): { front: number; back: number } {
  const q = Math.round(n / 4), at = (c: number, k: number) => points[(from + (((c % n) + n) % n)) * 3 + k];
  const mx = (at(q, 0) + at(3 * q, 0)) / 2, my = (at(q, 1) + at(3 * q, 1)) / 2, mz = (at(q, 2) + at(3 * q, 2)) / 2;
  // (forward: level, from the latches' middle toward her front's point)
  let fx = at(0, 0) - mx, fz = at(0, 2) - mz;
  const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
  const along = (c: number) => (at(c, 0) - mx) * fx + (at(c, 2) - mz) * fz;
  const bendOf = (end: number, cs: number[]): number => {
    const de = along(end), ye = at(end, 1) - my;
    if (Math.abs(de) < 1e-9) return 0;
    let most = 0;
    for (const c of cs) { const d = along(c), want = (ye * d) / de, off = Math.abs(at(c, 1) - my - want); if (d * de > 0 && off > most) most = off; }
    return most;
  };
  const front: number[] = [], back: number[] = [];
  for (let c = -q + 1; c < q; c++) front.push(c);
  for (let c = q + 1; c < 3 * q; c++) back.push(c);
  return { front: bendOf(0, front), back: bendOf(2 * q, back) };
}
