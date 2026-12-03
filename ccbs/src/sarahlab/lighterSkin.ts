/**
 * HER TRIANGLES, LIGHTER: a lighter triangle list over the very same points, the way Galaxy Defenders: Motherlands and
 * Anthill Airways draw the builder's body at a lower DETAIL (GDM `Game/src/heroine/fast/detailLevels.ts`,
 * `detailWorker.ts`: meshoptimizer's simplifier). Her points, bones, shapes and paint are untouched; only which of her
 * points are joined into triangles changes, so nothing of hers is copied -- not one of her shapes (GDM's MEMORY note: a
 * level that carried all 43 of them closed the page on his iPhone).
 *
 * For now the bake room's PERFORMANCE check's alone (perfCheck.ts): her triangles at 50% and 25% are drawn for a few
 * seconds each, to measure what DETAIL would save on his phone. Nothing of her is kept sharp here (GDM keeps her head,
 * bust, belly, navel, hands and arms at 100%): a measurement of what the triangles cost, not a look.
 */

/** Her points as plain numbers, x y z a point (any attribute three hands back: packed, normalised or interleaved). */
export function pointsOf(attr: { readonly count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number }): Float32Array {
  const out = new Float32Array(attr.count * 3);
  for (let i = 0; i < attr.count; i++) { out[i * 3] = attr.getX(i); out[i * 3 + 1] = attr.getY(i); out[i * 3 + 2] = attr.getZ(i); }
  return out;
}

/**
 * `percent` of her triangles (as near as the simplifier comes), over the same points. The last number it is told is how
 * far her surface may move, as a share of her size: 1 lets the count decide (GDM's `lighten`).
 */
export async function lighterTriangles(index: ArrayLike<number>, points: Float32Array, percent: number): Promise<Uint32Array> {
  const all = index instanceof Uint32Array ? index : Uint32Array.from(index);
  if (!(percent < 100)) return all.slice();
  const { MeshoptSimplifier } = await import('meshoptimizer/simplifier');
  await MeshoptSimplifier.ready;
  const target = Math.max(3, Math.floor((all.length * Math.max(0, percent)) / 100 / 3) * 3);
  const [lighter] = MeshoptSimplifier.simplify(all, points, 3, target, 1);
  return lighter;
}
