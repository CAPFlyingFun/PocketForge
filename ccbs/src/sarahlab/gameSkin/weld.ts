/**
 * HER SKIN AS ONE SURFACE, AND WHERE IT IS KEPT FINE. Her file has a copy of a point for each piece of her picture that
 * meets there (115,710 points at 104,296 places -- MEASURED 2026-11-28); the game skin is laid on her surface, so her
 * copies are made one (`weld`), her triangles kept in her file's order (a triangle of the welded surface is the same
 * triangle of her file). `regionShares`: how fine each place is kept against the rest of her (Joshua, 2026-11-16: "keep the
 * (opening, belly/bellybutton, breasts/nipples, and head) at full quality, everywhere else can be less"; "we forgot to add
 * the hands in").
 * Pure.
 */

export interface Welded {
  /** One point a place (metres), her triangles on them, and the facing there (her copies' mean, unit). */
  readonly pos: Float64Array;
  readonly index: Uint32Array;
  readonly normal: Float64Array;
  /** Each of her file's points' place, and one of her file's points at each place. */
  readonly placeOf: Uint32Array;
  readonly pointAt: Uint32Array;
}

export function weld(rest: ArrayLike<number>, index: ArrayLike<number>, normal: ArrayLike<number>): Welded {
  const n = rest.length / 3, places = new Map<string, number>(), placeOf = new Uint32Array(n), first: number[] = [];
  for (let v = 0; v < n; v++) {
    const k = `${rest[v * 3].toFixed(6)},${rest[v * 3 + 1].toFixed(6)},${rest[v * 3 + 2].toFixed(6)}`;
    let p = places.get(k);
    if (p === undefined) { p = places.size; places.set(k, p); first.push(v); }
    placeOf[v] = p;
  }
  const m = places.size, pos = new Float64Array(m * 3), nrm = new Float64Array(m * 3);
  for (let p = 0; p < m; p++) for (let c = 0; c < 3; c++) pos[p * 3 + c] = rest[first[p] * 3 + c];
  for (let v = 0; v < n; v++) for (let c = 0; c < 3; c++) nrm[placeOf[v] * 3 + c] += normal[v * 3 + c];
  for (let p = 0; p < m; p++) { const l = Math.hypot(nrm[p * 3], nrm[p * 3 + 1], nrm[p * 3 + 2]) || 1; for (let c = 0; c < 3; c++) nrm[p * 3 + c] /= l; }
  return { pos, index: Uint32Array.from(index, (v) => placeOf[v]), normal: nrm, placeOf, pointAt: Uint32Array.from(first) };
}

/** Her parts by the bone that weighs most on a point. */
export const PART = Object.freeze({ body: 0, head: 1, hand: 2, foot: 3 });

/**
 * How fine each kept part is against the rest of her (a share of an edge's length; GAME TUNING). Her face is her eyes, brows
 * and lips drawn on her sculpt's own shape (`faceRig.ts`), so it is the finest; a landmark's sphere (`r`, metres) is laid
 * over her skin about it.
 */
export const GAME_SKIN_REGIONS = Object.freeze({
  face: 0.3, head: 0.6, hand: 0.45, foot: 0.75,
  navel: { r: 0.035, share: 0.2 },
  // (her navel's own middle finer still: the room lays her navel's bowl or outie, a centimetre across, on a zone her belly
  // squeezes to half its width at 0% -- at 0.2 of the rest the game skin drew it as a crumpled slit: MEASURED 2026-11-28)
  navelCore: { r: 0.015, share: 0.1 },
  nipple: { r: 0.045, share: 0.4 }, opening: { r: 0.075, share: 0.3 },
});

export interface Landmarks {
  /** Her navel, her two nipples and her opening's middle (rest metres), each null where not found. */
  readonly navel: readonly [number, number, number] | null;
  readonly nipples: readonly (readonly [number, number, number])[];
  readonly opening: readonly [number, number, number] | null;
}

/** Her nipples as her rest skin has them: on each side the most forward point of her chest's height. */
export function findNipples(w: Welded, part: ArrayLike<number>, midX: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const side of [1, -1]) {
    let best = -1, bz = -Infinity;
    for (let p = 0; p < w.pos.length / 3; p++) {
      const x = (w.pos[p * 3] - midX) * side, y = w.pos[p * 3 + 1], z = w.pos[p * 3 + 2];
      // (her breasts' most forward points stand 1.25 to 1.28 m up, 8.7 to 9.1 cm out from her middle, on her file's own
      // shape -- MEASURED 2026-11-28; her 100% bump, lower, stands further forward still)
      if (part[p] !== PART.body || y < 1.21 || y > 1.32 || x < 0.06 || x > 0.14) continue;
      if (z > bz) { bz = z; best = p; }
    }
    if (best >= 0) out.push([w.pos[best * 3], w.pos[best * 3 + 1], w.pos[best * 3 + 2]]);
  }
  return out;
}

/**
 * Each place's share (`GAME_SKIN_REGIONS`): its part's (`part`, by `PART`; her face is the front of her head between
 * `faceFrom` and `faceTo` of height), and the least of any landmark's sphere it lies in.
 */
export function regionShares(w: Welded, part: ArrayLike<number>, marks: Landmarks, face = { from: 1.46, to: 1.66 }): Float64Array {
  const R = GAME_SKIN_REGIONS, n = w.pos.length / 3, share = new Float64Array(n);
  for (let p = 0; p < n; p++) {
    const y = w.pos[p * 3 + 1], nz = w.normal[p * 3 + 2];
    let s = 1;
    if (part[p] === PART.head) s = y >= face.from && y <= face.to && nz > 0.15 ? R.face : R.head;
    else if (part[p] === PART.hand) s = R.hand;
    else if (part[p] === PART.foot) s = R.foot;
    const near = (c: readonly number[] | null, r: number) => !!c && Math.hypot(w.pos[p * 3] - c[0], w.pos[p * 3 + 1] - c[1], w.pos[p * 3 + 2] - c[2]) < r;
    if (near(marks.navel, R.navel.r)) s = Math.min(s, R.navel.share);
    if (near(marks.navel, R.navelCore.r)) s = Math.min(s, R.navelCore.share);
    for (const c of marks.nipples) if (near(c, R.nipple.r)) s = Math.min(s, R.nipple.share);
    if (near(marks.opening, R.opening.r)) s = Math.min(s, R.opening.share);
    share[p] = s;
  }
  return share;
}
