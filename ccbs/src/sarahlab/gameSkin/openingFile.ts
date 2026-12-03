/**
 * HER OPENING IN A GAME'S FILE (pure: numbers in, numbers out; plain typed arrays, nothing of three.js used here).
 *
 * The game skins are laid CLOSED over her opening (scripts/gameSkin/make.mts), and her opening is the room's own rebuilt
 * area (vulvaMesh.ts). In the room, while a game skin is worn, ONE REGION round the area (openingHole.ts: a box in the
 * frame the area is laid out in, told by the place a pixel is on her REST skin) is drawn as her own skin and the area, and
 * the game skin everywhere else; her own skin is drawn `OPENING_HOLE.overlap` further, under the game skin, which is held
 * a little behind it there by a polygon offset, so the two never show a crack. A game has no polygon offset and none of the
 * room's shaders. So the dressed game file carries her opening as two pieces, and these are their pure parts:
 *   - THE GAME SKIN, SEE-THROUGH IN THE REGION: its colour picture's alpha (`regionAlpha`), read as glTF alpha MASK at 0.5;
 *     or, for a picture with no alpha (JPEG), its triangles inside the region left out of its index (`cutInside`);
 *   - A PATCH, a skinned piece of its own with a picture of its own (written as the cloth files are: clothFile.ts
 *     `writeClothGlb`): her own skin's triangles in the region and past it (`patchOf`) and the area, laid out in one piece
 *     (`patchLayout`), and sunk under the game skin wherever the game skin is drawn over it (`sinkBand`), so in a game the
 *     game skin wins the depth test there and the patch shows only where the game skin is cut away.
 *
 * Every place here is a place on her REST skin in her rest frame (metres, +y up, +z her front, +x her left), as the region
 * is told; `restFrame` takes the room's own numbers (her mesh's units: `fabricRest`, the game skin's `gameRest`) there.
 * What the room tells per PIXEL on the screen is told here per pixel of the game skin's picture (`regionAlpha`), per
 * TRIANGLE (`cutInside`, `patchOf`), or per place on the game skin and per POINT of the patch (`sinkBand`), each said where.
 *
 * MEASURED 2026-12-01 off the room, on her body file read as scripts/preview/body.mjs reads it (the room's rest frame), her
 * area baked as vulvaMesh.ts bakes it (her legs' skin told by birthWeights.ts, `VULVA_OPEN.legMask` 0), the region as
 * openingHole.ts lays it (u 0.5 mm +- 90.3 mm across her, s -82.1 to 96.1 mm round her cleft, r 31.4 to 181.1 mm out from
 * its middle), and the site's 20k and 8k files with their links: each function's comment has what it found.
 */
import { BIRTH_AREA } from '../birthArea';
import { holeFrame, inOpeningHole, OPENING_HOLE, type OpeningHole } from './openingHole';
import { SurfaceGrid } from './surfaceGrid';

export const OPENING_FILE = Object.freeze({
  /**
   * How far past the edge of one of the game skin's picture's pieces a pixel no triangle covers takes its nearest
   * triangle's say (pixels; GAME TUNING). A graphics card blends the pixels round the place it reads, out to a pixel away
   * in each direction (1.41 px across a corner), so 1.5 is the least that keeps the region's line along a piece's edge; at
   * 2 its half-size copy (its first mipmap) read nothing drawn inside the region either (MEASURED: `regionAlpha`). The
   * pieces are packed 4 px apart (make.mts, xatlas `padding: 4`), and of the gap between two each keeps its own side.
   */
  grow: 2,
  /**
   * How far the patch is to be under the game skin where both are drawn (metres; GAME TUNING): half a millimetre, many
   * times a game's depth step at the distances she is seen from (a 24-bit depth with its near plane at 0.1 m tells 0.06 mm
   * apart at 10 m, 0.24 at 20 m), and a step too small to be seen where the game skin's cut edge stands over the patch.
   * Under the game skin, not under her skin: where the game skin dips under her skin the patch is sunk that much more
   * (`sinkBand`, given the game skin).
   */
  sink: 0.0005,
  /**
   * How the game skin is read over the patch (`sinkBand`'s `over`; GAME TUNING): places across each of its triangles no
   * further apart than `spacing` (its triangles by her opening are 5.3 mm along an edge at the middle on the 20k and 8.9 on
   * the 8k, so 2 mm reads a chord's dip near its deepest), each with the patch's triangle straight under it -- found within
   * `reach` metres, facing its way within `gate` (the cosine: across a fold of hers the nearest skin faces the other way),
   * no further aside than `aside` past the patch's own edge (a place further past it is not over it; one nearer asks the
   * edge's corners, so a corner of the patch's rim is always asked by a place: at 0.5 mm a few corners of its rim, 10 to 12
   * mm out of the region, were asked by none, and a place 0.4 to 0.9 mm past them stood behind the patch -- 1 of 49,672 on
   * the 20k, 3 of 46,980 on the 8k, by up to 0.28 mm: MEASURED).
   */
  over: Object.freeze({ spacing: 0.002, reach: 0.01, gate: 0.3, aside: 0.002 }),
});

/**
 * Points in another frame taken into her rest frame (metres): `toRest`, 16 numbers column-major (a THREE.Matrix4's
 * `elements`) -- the room's `babyFrame.meshToRest` for her mesh's units (her `fabricRest`, the game skin's `gameRest`
 * attribute, `GAME_REST_ATTRIBUTE`). A script that read her body file with `scripts/preview/body.mjs` has her rest metres
 * already.
 */
export function restFrame(points: ArrayLike<number>, toRest: ArrayLike<number>): Float32Array {
  const n = Math.floor(points.length / 3), out = new Float32Array(n * 3), m = toRest;
  for (let i = 0; i < n; i++) {
    const x = points[i * 3], y = points[i * 3 + 1], z = points[i * 3 + 2];
    out[i * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
  return out;
}

/**
 * How far inside the region a place on her rest skin is (metres, as the region's own frame measures: across her, round her
 * cleft, out from its middle; below 0 outside it): the nearest of the box's six sides. It is the region's own test as a
 * distance -- `inOpeningHole(h, x, y, z, grow)` is `holeDepth(h, x, y, z) > -grow` -- so a triangle's reach into the region
 * can be measured (`cutInside`'s `reach`).
 */
export function holeDepth(h: OpeningHole, x: number, y: number, z: number): number {
  const [u, s, r] = holeFrame(x, y, z, h.centre);
  return Math.min(h.u[1] - Math.abs(u - h.u[0]), s - h.s[0], h.s[1] - s, r - h.r[0], h.r[1] - r);
}

/**
 * (the nearest place on a triangle's edges to a point, laid out flat: its squared distance, and its weights on the three
 * corners into `w`)
 */
function nearestOnEdges(px: number, py: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number, w: Float64Array): number {
  let best = Infinity;
  for (let e = 0; e < 3; e++) {
    const x0 = e === 0 ? ax : e === 1 ? bx : cx, y0 = e === 0 ? ay : e === 1 ? by : cy, x1 = e === 0 ? bx : e === 1 ? cx : ax, y1 = e === 0 ? by : e === 1 ? cy : ay;
    const ex = x1 - x0, ey = y1 - y0, l2 = ex * ex + ey * ey;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((px - x0) * ex + (py - y0) * ey) / l2)) : 0;
    const dx = x0 + t * ex - px, dy = y0 + t * ey - py, d2 = dx * dx + dy * dy;
    if (d2 < best) { best = d2; w[0] = 0; w[1] = 0; w[2] = 0; w[e] = 1 - t; w[(e + 1) % 3] = t; }
  }
  return best;
}

/**
 * THE GAME SKIN'S PICTURE SEE-THROUGH IN THE REGION (per pixel of the picture, as the room tells the game skin per pixel on
 * the screen): one byte a pixel of a picture `size` a side -- row 0 at v = 0, as the file's own picture is laid out and as
 * `cutMask` and the dress bakes have it, a pixel's middle at ((x + 0.5) / size, (y + 0.5) / size) -- 0 where the pixel's
 * place on her rest skin is inside the region (`inOpeningHole`, the test the room's `gameHoleIn(place, 0.0)` makes), 255
 * elsewhere. A pixel's place is its triangle's corners' places mixed by where its middle lies in the triangle as the
 * picture lays it out: `uv` the game skin's drawn points in its picture (2 a point, 0..1 -- its file's are normalised
 * 16-bit numbers: read them through getX / getY), `index` its drawn triangles, `rest` its drawn points' places on her rest
 * skin (3 a point, rest metres: the room's `gameRest` through `restFrame`, or the link's places of her rest points without
 * their carries, as `gameRest` is). Nothing is blended: it is to be read as alpha MASK at 0.5, written into the colour
 * picture's alpha -- and the colour under a 0 is to stay her skin's: a picture written through a canvas loses the colour
 * under alpha 0 (it keeps colours multiplied by their alpha), and a graphics card blends that black into the pixels drawn
 * along the region's line.
 *
 * PAST A PIECE'S EDGE. A graphics card reads a picture by blending the four pixels round the place a fragment is drawn at,
 * so a fragment at the edge of one of the picture's pieces reads pixels just past that edge too, which no triangle covers.
 * Left at 255 they are blended into the region's 0s along every piece's edge that runs through the region, and the game
 * skin is drawn over the patch there in a thin line. So a pixel no triangle covers, within `grow` pixels of one (its
 * middle's distance to the triangle, in pixels), takes the say of the NEAREST triangle's nearest point: the rule carried on
 * past the piece's edge, 0 only where that point is inside the region. A piece packed next to it keeps the pixels nearer to
 * it as its own, and between two at the same distance the drawn one (255) wins, so nothing a piece outside the region
 * reads is cleared. A pixel a triangle covers is only ever its own triangle's (two sharing an edge agree; where they do
 * not, by a rounding at the region's very line, 255).
 *
 * MEASURED on her (the region and files as this file's header has them; each picture read on the CPU at random places of
 * the game skin's triangles as a graphics card reads it, blended from the four pixels round each, at full size and at half
 * size): the 20k at 2048 px, 143,580 pixels see-through with `grow` 0 and 151,528 with 2; of 308,192 places a pixel's width
 * and more inside the region, 3,261 read as drawn with 0 (4,313 at half size) and none with 2 (none at half size); of
 * 181,082 places a pixel and more outside it, none read as see-through either way. The 8k at 1024 px: 32,372 and 35,271
 * pixels; of 133,679 inside, 1,399 drawn with 0 (1,268 at half size) and none with 2; of 80,103 outside, none see-through.
 */
export function regionAlpha(uv: ArrayLike<number>, index: ArrayLike<number>, rest: ArrayLike<number>, hole: OpeningHole, size: number, grow: number = OPENING_FILE.grow): Uint8Array {
  const out = new Uint8Array(size * size).fill(255), near = new Float32Array(size * size).fill(Infinity), g = Math.max(0, grow);
  const w = new Float64Array(3), TIE = 1e-6;
  /** a triangle's say at pixel q, `d` pixels from it, by the weights in `w`: nearer wins, and at one distance the drawn */
  const say = (q: number, d: number, a: number, b: number, c: number) => {
    const was = near[q];
    if (d > was + TIE) return;
    const inside = inOpeningHole(hole,
      w[0] * rest[a * 3] + w[1] * rest[b * 3] + w[2] * rest[c * 3],
      w[0] * rest[a * 3 + 1] + w[1] * rest[b * 3 + 1] + w[2] * rest[c * 3 + 1],
      w[0] * rest[a * 3 + 2] + w[1] * rest[b * 3 + 2] + w[2] * rest[c * 3 + 2]);
    if (d < was - TIE || !inside) { near[q] = Math.min(d, was); out[q] = inside ? 0 : 255; }
  };
  // two passes: the pixels each triangle covers, then (`grow`) those past the pieces' edges that none covers
  for (let pass = 0; pass < (g > 0 ? 2 : 1); pass++) {
    const r = pass === 0 ? 0 : g;
    for (let t = 0; t + 2 < index.length; t += 3) {
      const a = index[t], b = index[t + 1], c = index[t + 2];
      // (laid out in pixels, a pixel's middle at whole numbers)
      const ax = uv[a * 2] * size - 0.5, ay = uv[a * 2 + 1] * size - 0.5, bx = uv[b * 2] * size - 0.5, by = uv[b * 2 + 1] * size - 0.5, cx = uv[c * 2] * size - 0.5, cy = uv[c * 2 + 1] * size - 0.5;
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (!area || !Number.isFinite(area)) continue;
      const sg = area > 0 ? 1 : -1, eps = -1e-7 * Math.abs(area);
      // (each edge's length: a pixel's sum for an edge, over it, is the pixel's distance from that edge's line)
      const la = Math.hypot(cx - bx, cy - by), lb = Math.hypot(ax - cx, ay - cy), lc = Math.hypot(bx - ax, by - ay);
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - r - 1e-9)), x1 = Math.min(size - 1, Math.floor(Math.max(ax, bx, cx) + r + 1e-9));
      const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - r - 1e-9)), y1 = Math.min(size - 1, Math.floor(Math.max(ay, by, cy) + r + 1e-9));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const q = y * size + x;
        if (pass === 1 && near[q] === 0) continue;
        const w0 = sg * ((bx - x) * (cy - y) - (by - y) * (cx - x)), w1 = sg * ((cx - x) * (ay - y) - (cy - y) * (ax - x)), w2 = sg * ((ax - x) * (by - y) - (ay - y) * (bx - x));
        if (w0 >= eps && w1 >= eps && w2 >= eps) {
          if (pass === 1) continue;
          const sum = w0 + w1 + w2; w[0] = w0 / sum; w[1] = w1 / sum; w[2] = w2 / sum;
          say(q, 0, a, b, c);
        } else if (pass === 1) {
          // (further than `grow` from an edge's line is further from the triangle)
          if (w0 < -g * la || w1 < -g * lb || w2 < -g * lc) continue;
          const d = Math.sqrt(nearestOnEdges(x, y, ax, ay, bx, by, cx, cy, w));
          if (d <= g) say(q, d, a, b, c);
        }
      }
    }
  }
  return out;
}

/**
 * FOR A PICTURE WITH NO ALPHA (a JPEG: the room writes one where a browser can not write WebP), the fallback, per TRIANGLE:
 * the game skin's index with every triangle whose three corners are inside the region shrunk by `shrink` (metres; below 0
 * the region grown) left out, so where her own skin and her opening are, the game skin is not. Its hole is the triangles
 * left out, jagged along their edges and wholly inside the region (with `shrink` 0 or more), so the patch, which covers the
 * region and more, is under all of it.
 *
 * A triangle that keeps a corner outside is kept, and reaches into the region as far as its other corners: `reach`, the
 * deepest any kept triangle's corner lies inside the region (metres, `holeDepth`; 0 where none does). There the game skin
 * is drawn over the patch, so the patch is to be sunk under it as far in as that: `sinkBand` with `grow` -reach and the
 * kept triangles as `over.index`. MEASURED on her (the header's region): the 20k, 5,031 of its 39,496 triangles left out
 * and the kept reaching 20.2 mm into the region; the 8k, 2,170 of 17,372 and 29.9 mm (the game skins' triangles by her
 * opening are 5.3 and 8.9 mm along an edge at the middle, and up to 45.6 and 77.5 mm round it).
 */
export function cutInside(index: ArrayLike<number>, rest: ArrayLike<number>, hole: OpeningHole, shrink = 0): { index: Uint32Array; removed: number; reach: number } {
  const kept: number[] = [];
  let removed = 0, reach = 0;
  const inside = (v: number) => inOpeningHole(hole, rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2], -shrink);
  const depth = (v: number) => holeDepth(hole, rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2]);
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    if (inside(a) && inside(b) && inside(c)) { removed++; continue; }
    kept.push(a, b, c);
    reach = Math.max(reach, depth(a), depth(b), depth(c));
  }
  return { index: Uint32Array.from(kept), removed, reach };
}

/** What `sinkBand` is told of the game skin. */
export interface GameSkinSurface {
  /** its drawn points' places on her rest skin (3 a point, rest metres): where it is drawn, by the region's test */
  readonly rest: ArrayLike<number>;
  /** the triangles of it that are drawn (all of them with a picture's alpha; `cutInside`'s kept ones without) */
  readonly index: ArrayLike<number>;
  /**
   * its drawn points as its file holds them, in the patch's `position` frame (3 a point): what the patch is set under. Left
   * out, the two are set against one another on her rest skin (`rest`, and the patch's own `rest`): her file's 100% belly,
   * whose shape over the front of the band is not her shape as exported.
   */
  readonly position?: ArrayLike<number> | null;
}

/**
 * THE PATCH SUNK UNDER THE GAME SKIN WHERE BOTH ARE DRAWN, so in a game the game skin wins the depth test wherever it is
 * drawn over the patch and the patch is seen only where the game skin is cut away: no crack along the region's line (the
 * patch runs on unbroken under the game skin's cut edge) and no flicker (the two are never at one depth). Each point is
 * moved back along its facing (per POINT); where no game skin is drawn over it, nothing is moved: inside the region the
 * patch is her skin as it is.
 *
 * GIVEN THE GAME SKIN (`over`: its drawn points' places on her rest skin and the triangles of it that are drawn), the
 * patch is sunk exactly where the game skin is drawn over it, and as far as that asks. Places across each drawn triangle
 * of it that lie outside the region grown by `grow` (where it is drawn: its picture's alpha cuts it away inside the region)
 * are each taken to the patch's triangle straight under them (`OPENING_FILE.over`), and each asks the patch to be `depth`
 * under the game skin there; what it asks is met by that triangle's corners, the nearest corner the most (the least change
 * that meets it), and no corner further than the deepest any place over its triangles asks -- with every corner there each
 * ask is met, so it is always met within the three; once over all of them, as each change only sinks and what is met stays
 * met. So a point is sunk no further than the game skin over it asks, and the step from the game skin's cut edge down to the
 * patch is about `depth`. (Met by the least change alone, a corner was sunk up to twice what any place asked of it: 4.27
 * and 9.63 mm at the most on the 20k and the 8k, where 2.24 and 4.92 were asked -- MEASURED.)
 *   WHY THE GAME SKIN AND NOT HER SKIN: the game skin's points lie ON her skin (each is three of her points mixed: link.ts)
 * and its triangles are chords between them, which dip under her rounded skin. MEASURED on her (this file's header; the game
 * skin read at places 1.3 mm apart where it is drawn over the patch, the patch found along its facing): with the points
 * outside the region sunk 0.5 mm alone, the patch stood in front of the game skin at 21.0% of the places on the 20k (1.42 mm
 * at the most) and 58.4% on the 8k (4.03 mm); with every corner of a triangle reaching outside sunk 0.5 mm (below), 17.6%
 * and 56.5%; sunk so, at none of 49,674 on the 20k (0.02 mm behind it at the least) and none of 46,994 on the 8k (0.03) --
 * with the fallback's (`cutInside`) kept triangles none of 69,829 on the 20k and 2 of 77,340 on the 8k, by 0.01 mm. The
 * patch is sunk 0.84 mm at the middle, 1.65 at the 95th in a hundred, 2.24 at the most on the 20k, and 1.01, 3.23 and
 * 4.99 mm on the 8k (the deepest under the 8k's long triangles, to 77 mm, over the roundest of her thighs and seat, under
 * the game skin); at the corners of its triangles across the line, 0.79, 1.72 and 2.24 mm on the 20k and 0.86, 3.35 and
 * 4.99 on the 8k. 0.3 to 0.45 s on the build machine.
 *
 * WITHOUT IT, its BAND -- every one of its triangles with a corner outside the region grown by `grow` (per TRIANGLE) -- is
 * sunk `depth` at every corner: not only its points outside, for a triangle of hers that crosses the line, sunk at its
 * corners outside and not at those inside, runs from her skin down across the line, and just past the line, where the game
 * skin is drawn, the patch stands level with it or over it (her triangles across the line are 6.1 mm along an edge at the
 * middle, 20.9 at the 95th in a hundred, 36.7 at the most: MEASURED). It leaves the patch in front of the game skin wherever
 * the game skin dips more than `depth` under her skin (the numbers above): for a game skin laid on her more finely than
 * these, or a quick look.
 *
 * `position` the patch's points as its file will hold them (3 a point, any frame without a turn from her rest frame: her
 * geometry's, her bind pose; `unitsPerMetre` of its units a metre -- 1 / 0.89974678 for her geometry's), `normal` their
 * facing in that frame (3 a point; made unit here), `rest` the same points' places on her rest skin (3 a point, rest metres)
 * for the region's test and the game skin's look-up, `index` the patch's triangles. Points at one place (her picture's seams
 * doubled her points there; the area's points in two of her picture's pieces) are moved as one, by the deepest of them and
 * their facings' mean, so the patch does not open along them. With a picture's alpha (`regionAlpha`) the game skin is drawn
 * outside the region: `grow` 0 and `over` all of its triangles; with the fallback (`cutInside`) it is drawn as far in as its
 * kept triangles reach: `grow` -reach and `over` the kept triangles. Give `over.position` too -- the game skin's drawn
 * points as its file holds them, in this `position`'s frame -- and the two are set against one another as a game draws
 * them, in her shape as exported (the numbers above were read on her rest skin, her file's 100% belly).
 *
 * `sink` each point's sink (metres; 0 where it is not moved), `count` how many points were moved, `deepest` the most.
 */
export function sinkBand(position: ArrayLike<number>, normal: ArrayLike<number>, rest: ArrayLike<number>, index: ArrayLike<number>, hole: OpeningHole, opts: { depth?: number; grow?: number; unitsPerMetre?: number; over?: GameSkinSurface | null } = {}): { position: Float32Array; sink: Float32Array; count: number; deepest: number } {
  const depth = opts.depth ?? OPENING_FILE.sink, grow = opts.grow ?? 0, units = opts.unitsPerMetre ?? 1, O = OPENING_FILE.over;
  const n = Math.floor(position.length / 3), sink = new Float32Array(n), out = Float32Array.from(position);
  const over = opts.over && opts.over.index.length ? opts.over : null;
  if (!over) {
    // its band: every triangle with a corner outside the region grown by `grow`, its corners sunk `depth`
    const outside = new Int8Array(n), isOut = (v: number) => {
      if (!outside[v]) outside[v] = inOpeningHole(hole, rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2], grow) ? -1 : 1;
      return outside[v] > 0;
    };
    for (let t = 0; t + 2 < index.length; t += 3) {
      const a = index[t], b = index[t + 1], c = index[t + 2];
      if (isOut(a) || isOut(b) || isOut(c)) { sink[a] = depth; sink[b] = depth; sink[c] = depth; }
    }
  } else {
    // WHERE THE GAME SKIN IS DRAWN OVER IT: places across each of its triangles that is drawn (outside the region grown by
    // `grow`), each with the patch's triangle under it (along that triangle's facing, no further aside than `aside`) and how
    // far the patch is to be under it there: `depth`, and as much again as the game skin lies under the patch's surface.
    // (Set against one another as the file holds them when its places are given -- `k` of their units a metre -- else on
    // her rest skin; where the game skin is drawn is told by its places on her rest skin either way.)
    const own = !!over.position, k = own ? units : 1, A = own ? position : rest, G = own ? over.position! : over.rest, GR = over.rest, I = over.index;
    const grid = new SurfaceGrid(A, index);
    // (the patch's facing a triangle: the way its points face -- the area's own triangles are wound as its rings run)
    const facing = new Float64Array(grid.faceNormal.length);
    for (let t = 0; t < facing.length / 3; t++) {
      const a = grid.index[t * 3], b = grid.index[t * 3 + 1], c = grid.index[t * 3 + 2];
      const nx = normal[a * 3] + normal[b * 3] + normal[c * 3], ny = normal[a * 3 + 1] + normal[b * 3 + 1] + normal[c * 3 + 1], nz = normal[a * 3 + 2] + normal[b * 3 + 2] + normal[c * 3 + 2];
      const sg = grid.faceNormal[t * 3] * nx + grid.faceNormal[t * 3 + 1] * ny + grid.faceNormal[t * 3 + 2] * nz < 0 ? -1 : 1;
      for (let k = 0; k < 3; k++) facing[t * 3 + k] = sg * grid.faceNormal[t * 3 + k];
    }
    // (how far past the region the patch reaches: the game skin is read as far out as that and its reach)
    let past = 0;
    for (let v = 0; v < n; v++) past = Math.max(past, -holeDepth(hole, rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2]));
    const need: number[] = [], tri: number[] = [], wt: number[] = [];
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      if (![a, b, c].some((v) => holeDepth(hole, GR[v * 3], GR[v * 3 + 1], GR[v * 3 + 2]) > -(past + O.reach))) continue;
      const ux = G[b * 3] - G[a * 3], uy = G[b * 3 + 1] - G[a * 3 + 1], uz = G[b * 3 + 2] - G[a * 3 + 2], vx = G[c * 3] - G[a * 3], vy = G[c * 3 + 1] - G[a * 3 + 1], vz = G[c * 3 + 2] - G[a * 3 + 2];
      let fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      const fl = Math.hypot(fx, fy, fz);
      if (!(fl > 0)) continue;
      fx /= fl; fy /= fl; fz /= fl;
      const longest = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(G[c * 3] - G[b * 3], G[c * 3 + 1] - G[b * 3 + 1], G[c * 3 + 2] - G[b * 3 + 2]));
      const steps = Math.min(40, Math.max(4, Math.ceil(longest / (O.spacing * k))));
      for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps - i; j++) {
        const wb = i / steps, wc = j / steps, wa = 1 - wb - wc;
        if (inOpeningHole(hole, wa * GR[a * 3] + wb * GR[b * 3] + wc * GR[c * 3], wa * GR[a * 3 + 1] + wb * GR[b * 3 + 1] + wc * GR[c * 3 + 1], wa * GR[a * 3 + 2] + wb * GR[b * 3 + 2] + wc * GR[c * 3 + 2], grow)) continue;
        const x = wa * G[a * 3] + wb * G[b * 3] + wc * G[c * 3], y = wa * G[a * 3 + 1] + wb * G[b * 3 + 1] + wc * G[c * 3 + 1], z = wa * G[a * 3 + 2] + wb * G[b * 3 + 2] + wc * G[c * 3 + 2];
        // (its own facing or the other way round: a game skin's triangles are wound as its file has them)
        let h = grid.closest(x, y, z, O.reach * k, [fx, fy, fz], O.gate);
        if (!h) h = grid.closest(x, y, z, O.reach * k, [-fx, -fy, -fz], O.gate);
        if (!h) continue;
        const px = facing[h.tri * 3], py = facing[h.tri * 3 + 1], pz = facing[h.tri * 3 + 2];
        const e = (x - h.x) * px + (y - h.y) * py + (z - h.z) * pz;
        // (straight over the patch, not off past its edge)
        if (h.d2 - e * e > O.aside * O.aside * k * k) continue;
        // (metres)
        const asks = depth - e / k;
        if (asks <= 0) continue;
        need.push(asks); tri.push(h.tri); wt.push(h.u, h.v, h.w);
      }
    }
    // each place's need met by the corners of the patch's triangle under it, the nearest corner the most -- the least change
    // that meets it (Kaczmarz's projection) -- and no corner past the deepest that any place over its triangles asks (`cap`:
    // with every corner there, every need is met, so the need is always met within the three corners). Once over all of
    // them: each change only sinks, so a need once met stays met.
    const C = grid.index, cap = new Float64Array(n), vs = [0, 0, 0], ws = [0, 0, 0];
    for (let k = 0; k < need.length; k++) for (let c = 0; c < 3; c++) { const v = C[tri[k] * 3 + c]; if (need[k] > cap[v]) cap[v] = need[k]; }
    for (let k = 0; k < need.length; k++) {
      let lack = need[k];
      for (let c = 0; c < 3; c++) { vs[c] = C[tri[k] * 3 + c]; ws[c] = wt[k * 3 + c]; lack -= ws[c] * sink[vs[c]]; }
      for (let round = 0; round < 3 && lack > 1e-12; round++) {
        let w2 = 0;
        for (let c = 0; c < 3; c++) if (ws[c] > 0 && sink[vs[c]] < cap[vs[c]]) w2 += ws[c] * ws[c];
        if (!(w2 > 0)) break;
        let met = 0;
        for (let c = 0; c < 3; c++) if (ws[c] > 0 && sink[vs[c]] < cap[vs[c]]) { const d = Math.min(cap[vs[c]] - sink[vs[c]], (lack * ws[c]) / w2); sink[vs[c]] += d; met += ws[c] * d; }
        lack -= met;
      }
    }
  }
  // the points at one place, as one (a copy on no triangle of the band goes with its twin that is)
  const groups = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const k = `${rest[i * 3]},${rest[i * 3 + 1]},${rest[i * 3 + 2]}`, l = groups.get(k);
    if (l) l.push(i); else groups.set(k, [i]);
  }
  let count = 0, deepest = 0;
  for (const list of groups.values()) {
    if (!list.some((i) => sink[i] > 0)) continue;
    let x = 0, y = 0, z = 0, s = 0;
    for (const i of list) { s = Math.max(s, sink[i]); const l = Math.hypot(normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]); if (l > 0) { x += normal[i * 3] / l; y += normal[i * 3 + 1] / l; z += normal[i * 3 + 2] / l; } }
    const l = Math.hypot(x, y, z);
    if (!(l > 0)) { for (const i of list) sink[i] = 0; continue; }
    x /= l; y /= l; z /= l;
    for (const i of list) { sink[i] = s; out[i * 3] -= s * units * x; out[i * 3 + 1] -= s * units * y; out[i * 3 + 2] -= s * units * z; count++; }
    deepest = Math.max(deepest, s);
  }
  return { position: out, sink, count, deepest };
}

/**
 * The patch's picture's margin round its one piece (pixels at its side; GAME TUNING): what the cloth files keep round a
 * piece (SarahLabScene `teeGameFile`: 4 px at 1024 and under, 8 at 2048), so its colour grown past its edge (the bake's
 * dilation) is what a graphics card's smaller copies of it blend in there.
 */
export const patchMargin = (size: number): number => Math.max(4, Math.round(size / 256));

/**
 * THE PATCH'S PICTURE IN ONE PIECE. Its points at one place are one (her picture's seams doubled her points there, the
 * area's own seams its points), and it is laid out flat as her area's own layout is (vulvaPatch.ts `bakeVulva`): its edge
 * round a circle by its length, every other point where its neighbours pull it by their mean value weights (made the
 * same both ways, so the pulls are solved at once) -- a harmonic map, which with its edge on a circle lays nothing of a
 * disc over anything else (Tutte; Floater for these weights). Her split, open in the area's mesh, is a hole in it, free, and
 * lies open in the picture. Then it is turned to read as the region's own frame does (`holeFrame`): her front at the top of
 * the picture (v 0), her left on its right, as seen from in front of her. The circle is `marginPx` pixels clear of the
 * picture's edges (`size` its side).
 *
 * NOT LAID OUT BY THE REGION'S FRAME ITSELF (across her, round her cleft): where her skin faces across her rather than out
 * from her cleft's middle that lays it ever narrower, and past square turned over. MEASURED on her patch (`patchOf` on her
 * drawn triangles and the area: 11,863 points at 10,473 places, 20,371 triangles, one piece with two edges -- its rim and
 * her split, 576 edges along them): 978 of them turned over by it, 855 wholly inside the region, 83.6 cm2 of her skin --
 * the walls of the cleft of her buttocks and the creases of her groin. Laid out so, none; at 512 px a side 1.03 pixels a
 * millimetre of her skin at the middle of its triangles (0.47 at the 5th in a hundred, 1.44 at the 95th; the area 1.12,
 * her own skin in the region 0.97), where the 20k's own picture has 1.05 (0.95 mm a pixel) -- 512 is the 20k's sharpness,
 * 1024 twice it. 0.5 to 1.2 s on the build machine (its pulls solved to a ten-thousandth of a pixel).
 *
 * `rest` the patch's points' places on her rest skin (3 a point, rest metres), `index` its triangles; only the points of
 * `index`'s triangles are placed (the rest 0). `scale`: picture widths a metre of her skin, the middle of its triangles'
 * (pixels a millimetre: scale x size / 1000); `flipped`: its triangles laid out the other way round from the rest (0 is one
 * piece with nothing over another); `pieces`: how many unjoined pieces it is (her patch is one; more are each laid on a
 * circle of their own, side by side).
 */
export function patchLayout(rest: ArrayLike<number>, index: ArrayLike<number>, hole: OpeningHole, size: number, marginPx: number = patchMargin(size)): { uv: Float32Array; scale: number; flipped: number; pieces: number } {
  const n = Math.floor(rest.length / 3), T = Math.floor(index.length / 3), out = new Float32Array(n * 2);
  // its places: the points at one place, one
  const placeOf = new Int32Array(n).fill(-1), keyed = new Map<string, number>(), at: number[] = [];
  for (let k = 0; k < T * 3; k++) {
    const v = index[k];
    if (placeOf[v] >= 0) continue;
    const key = `${rest[v * 3]},${rest[v * 3 + 1]},${rest[v * 3 + 2]}`;
    let p = keyed.get(key);
    if (p === undefined) { p = keyed.size; keyed.set(key, p); at.push(rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2]); }
    placeOf[v] = p;
  }
  const K = keyed.size;
  if (!K) return { uv: out, scale: 0, flipped: 0, pieces: 0 };
  // its triangles on its places (one with two corners at one place has no area and is left out of the layout)
  const tris: number[] = [];
  for (let t = 0; t < T; t++) { const a = placeOf[index[t * 3]], b = placeOf[index[t * 3 + 1]], c = placeOf[index[t * 3 + 2]]; if (a !== b && b !== c && a !== c) tris.push(a, b, c); }
  // its pieces
  const up = Int32Array.from({ length: K }, (_, i) => i), find = (x: number): number => { while (up[x] !== x) { up[x] = up[up[x]]; x = up[x]; } return x; };
  for (let t = 0; t < tris.length; t += 3) { const r = find(tris[t]); up[find(tris[t + 1])] = r; up[find(tris[t + 2])] = r; }
  const pieceOf = new Int32Array(K).fill(-1), roots = new Map<number, number>();
  for (let p = 0; p < K; p++) { const r = find(p); let id = roots.get(r); if (id === undefined) { id = roots.size; roots.set(r, id); } pieceOf[p] = id; }
  const pieces = roots.size;
  // the pull between neighbours: each corner's mean value weights (the tangent of half its angle over each edge's length),
  // the two ends' made one
  const pull = new Map<number, number>(), key2 = (a: number, b: number) => (a < b ? a * K + b : b * K + a);
  const P = (p: number, c: number) => at[p * 3 + c];
  for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) {
    const i = tris[t + k], j = tris[t + (k + 1) % 3], l = tris[t + (k + 2) % 3];
    const ex = P(j, 0) - P(i, 0), ey = P(j, 1) - P(i, 1), ez = P(j, 2) - P(i, 2), fx = P(l, 0) - P(i, 0), fy = P(l, 1) - P(i, 1), fz = P(l, 2) - P(i, 2);
    const le = Math.hypot(ex, ey, ez), lf = Math.hypot(fx, fy, fz);
    if (!(le > 1e-12 && lf > 1e-12)) continue;
    const ang = Math.acos(Math.max(-1, Math.min(1, (ex * fx + ey * fy + ez * fz) / (le * lf)))), h = Math.tan(ang / 2) / 2;
    pull.set(key2(i, j), (pull.get(key2(i, j)) ?? 0) + h / le);
    pull.set(key2(i, l), (pull.get(key2(i, l)) ?? 0) + h / lf);
  }
  const nbStart = new Int32Array(K + 1);
  for (const k of pull.keys()) { nbStart[Math.floor(k / K) + 1]++; nbStart[(k % K) + 1]++; }
  for (let p = 0; p < K; p++) nbStart[p + 1] += nbStart[p];
  const nb = new Int32Array(nbStart[K]), nw = new Float64Array(nbStart[K]), fill = nbStart.slice(0, K);
  for (const [k, wt] of pull) { const a = Math.floor(k / K), b = k % K; nb[fill[a]] = b; nw[fill[a]++] = wt; nb[fill[b]] = a; nw[fill[b]++] = wt; }
  // each piece: its edge (the longest loop of its edges only one of its triangles has) round a circle by its length
  const U = new Float64Array(K), V = new Float64Array(K), fixed = new Uint8Array(K);
  const count = new Map<number, number>(), dir = new Map<number, number>();
  for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) { const a = tris[t + k], b = tris[t + (k + 1) % 3], e = key2(a, b); count.set(e, (count.get(e) ?? 0) + 1); dir.set(e, a * K + b); }
  const nextOf = new Map<number, number[]>();
  for (const [e, c] of count) if (c === 1) { const d = dir.get(e)!, a = Math.floor(d / K), b = d % K; const l = nextOf.get(a); if (l) l.push(b); else nextOf.set(a, [b]); }
  const loops: number[][] = [], used = new Set<number>();
  for (const [a0, list] of nextOf) for (const b0 of list) {
    if (used.has(a0 * K + b0)) continue;
    const loop = [a0];
    let a = a0, b = b0;
    for (let guard = 0; guard <= K; guard++) {
      used.add(a * K + b);
      if (b === a0) break;
      loop.push(b);
      const nx = (nextOf.get(b) ?? []).find((c) => !used.has(b * K + c));
      if (nx === undefined) break;
      a = b; b = nx;
    }
    loops.push(loop);
  }
  const len = (loop: number[]) => { let s = 0; for (let k = 0; k < loop.length; k++) { const a = loop[k], b = loop[(k + 1) % loop.length]; s += Math.hypot(P(b, 0) - P(a, 0), P(b, 1) - P(a, 1), P(b, 2) - P(a, 2)); } return s; };
  const rim = new Array<number[] | null>(pieces).fill(null), rimLen = new Float64Array(pieces);
  for (const loop of loops) { const pc = pieceOf[loop[0]], l = len(loop); if (l > rimLen[pc]) { rimLen[pc] = l; rim[pc] = loop; } }
  // where each place lies in the region's frame (to turn the layout by)
  const fu = new Float64Array(K), fs = new Float64Array(K);
  for (let p = 0; p < K; p++) { const f = holeFrame(P(p, 0), P(p, 1), P(p, 2), hole.centre); fu[p] = f[0]; fs[p] = f[1]; }
  for (let pc = 0; pc < pieces; pc++) {
    const loop = rim[pc];
    if (!loop || loop.length < 3) continue;
    // (round the circle from her front: the place of its edge furthest round toward her front)
    let start = 0; for (let k = 1; k < loop.length; k++) if (fs[loop[k]] > fs[loop[start]]) start = k;
    const total = rimLen[pc];
    let run = 0;
    for (let k = 0; k < loop.length; k++) {
      const p = loop[(start + k) % loop.length], th = (2 * Math.PI * run) / total;
      if (!fixed[p]) { U[p] = Math.sin(th); V[p] = -Math.cos(th); fixed[p] = 1; }
      const q = loop[(start + k + 1) % loop.length];
      run += Math.hypot(P(q, 0) - P(p, 0), P(q, 1) - P(p, 1), P(q, 2) - P(p, 2));
    }
  }
  // the others where their neighbours pull them: solved at once (conjugate gradients, each place's own pull its scale)
  const row = new Int32Array(K).fill(-1);
  let m = 0;
  for (let p = 0; p < K; p++) if (!fixed[p] && rim[pieceOf[p]]) row[p] = m++;
  if (m) {
    // (the pulls among the free places alone, and each one's pull toward its fixed neighbours' places)
    const free = new Int32Array(m), diag = new Float64Array(m), aStart = new Int32Array(m + 1);
    for (let p = 0; p < K; p++) if (row[p] >= 0) free[row[p]] = p;
    for (let r = 0; r < m; r++) { const p = free[r]; let c = 0; for (let e = nbStart[p]; e < nbStart[p + 1]; e++) { diag[r] += nw[e]; if (row[nb[e]] >= 0) c++; } aStart[r + 1] = aStart[r] + c; if (!(diag[r] > 0)) diag[r] = 1; }
    const aCol = new Int32Array(aStart[m]), aVal = new Float64Array(aStart[m]);
    for (let r = 0, k = 0; r < m; r++) { const p = free[r]; for (let e = nbStart[p]; e < nbStart[p + 1]; e++) { const o = row[nb[e]]; if (o >= 0) { aCol[k] = o; aVal[k++] = nw[e]; } } }
    const b = new Float64Array(m), x = new Float64Array(m), r = new Float64Array(m), z = new Float64Array(m), d = new Float64Array(m), Ad = new Float64Array(m);
    for (const X of [U, V]) {
      b.fill(0); x.fill(0);
      for (let k = 0; k < m; k++) { const p = free[k]; for (let e = nbStart[p]; e < nbStart[p + 1]; e++) if (fixed[nb[e]]) b[k] += nw[e] * X[nb[e]]; }
      let bn = 0; for (let k = 0; k < m; k++) bn += b[k] * b[k];
      bn = Math.sqrt(bn) || 1;
      r.set(b);
      let rz = 0; for (let k = 0; k < m; k++) { z[k] = r[k] / diag[k]; d[k] = z[k]; rz += r[k] * z[k]; }
      for (let it = 0; it < 4 * m + 100; it++) {
        let dAd = 0;
        for (let k = 0; k < m; k++) { let s = diag[k] * d[k]; for (let e = aStart[k], end = aStart[k + 1]; e < end; e++) s -= aVal[e] * d[aCol[e]]; Ad[k] = s; dAd += d[k] * s; }
        if (!(dAd > 0)) break;
        const alpha = rz / dAd;
        let rn = 0;
        for (let k = 0; k < m; k++) { x[k] += alpha * d[k]; r[k] -= alpha * Ad[k]; rn += r[k] * r[k]; }
        // (MEASURED on her patch: to 1e-9 of it and to 1e-12, no point a ten-thousandth of a pixel apart at 2048 px)
        if (Math.sqrt(rn) <= 1e-10 * bn) break;
        let rz2 = 0; for (let k = 0; k < m; k++) { z[k] = r[k] / diag[k]; rz2 += r[k] * z[k]; }
        const beta = rz2 / rz; rz = rz2;
        for (let k = 0; k < m; k++) d[k] = z[k] + beta * d[k];
      }
      for (let k = 0; k < m; k++) X[free[k]] = x[k];
    }
  }
  // turned to read as the region's frame: across her to the right, her front up (each piece by its own places)
  const cols = Math.ceil(Math.sqrt(pieces)), cell = 1 / cols, mg = marginPx / size;
  for (let pc = 0; pc < pieces; pc++) {
    let su = 0, ss = 0, mu = 0, ms = 0, mU = 0, mV = 0, c = 0;
    for (let p = 0; p < K; p++) if (pieceOf[p] === pc) { mu += fu[p]; ms += fs[p]; mU += U[p]; mV += V[p]; c++; }
    if (!c) continue;
    mu /= c; ms /= c; mU /= c; mV /= c;
    for (let p = 0; p < K; p++) if (pieceOf[p] === pc) { su += (U[p] - mU) * (fu[p] - mu); ss += (V[p] - mV) * (fs[p] - ms); }
    // (V grows down the picture: her front, the larger s, toward v 0)
    const flipU = su < 0, flipV = ss > 0, ox = (pc % cols) * cell, oy = Math.floor(pc / cols) * cell, R = cell / 2 - mg;
    for (let p = 0; p < K; p++) if (pieceOf[p] === pc) {
      U[p] = ox + cell / 2 + R * (flipU ? -U[p] : U[p]);
      V[p] = oy + cell / 2 + R * (flipV ? -V[p] : V[p]);
    }
  }
  for (let v = 0; v < n; v++) if (placeOf[v] >= 0) { out[v * 2] = U[placeOf[v]]; out[v * 2 + 1] = V[placeOf[v]]; }
  // which way round each triangle is laid out (the most of them by area one way, the others turned over), and its scale
  const signed = new Float64Array(T), scales: number[] = [];
  let pos = 0, neg = 0;
  for (let t = 0; t < T; t++) {
    const a = index[t * 3], b = index[t * 3 + 1], c = index[t * 3 + 2];
    signed[t] = (out[b * 2] - out[a * 2]) * (out[c * 2 + 1] - out[a * 2 + 1]) - (out[b * 2 + 1] - out[a * 2 + 1]) * (out[c * 2] - out[a * 2]);
    if (signed[t] > 0) pos += signed[t]; else neg -= signed[t];
    const ux = rest[b * 3] - rest[a * 3], uy = rest[b * 3 + 1] - rest[a * 3 + 1], uz = rest[b * 3 + 2] - rest[a * 3 + 2], vx = rest[c * 3] - rest[a * 3], vy = rest[c * 3 + 1] - rest[a * 3 + 1], vz = rest[c * 3 + 2] - rest[a * 3 + 2];
    const a3 = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (a3 > 0) scales.push(Math.sqrt(Math.abs(signed[t]) / a3));
  }
  let flipped = 0;
  for (const s of signed) if (pos >= neg ? s < 0 : s > 0) flipped++;
  scales.sort((x, y) => x - y);
  return { uv: out, scale: scales.length ? scales[Math.floor(scales.length / 2)] : 0, flipped, pieces };
}

/**
 * WHICH OF HER TRIANGLES THE PATCH TAKES (per TRIANGLE): every one with ANY corner inside the region grown by `overlap`
 * (`OPENING_HOLE.overlap`, as far as the room draws her own skin under the game skin), and every one with ANY OF IT inside
 * it -- one across a corner of the grown box, its corners past two of its sides, has none inside it (read a quarter of
 * `overlap` apart across it and along its edges: whatever of a triangle reaches into the region crosses the band first)
 * -- and the points they use, numbered afresh. `rest` her points' places on her rest skin (3 a point, rest metres), `triangles` hers to choose from -- her
 * DRAWN ones (the room's `vulva.bake.keep`, her triangles without the area's: the area is added beside them as its own
 * points and triangles, as the room draws it), or all of them for her own skin under the area as well.
 *
 * ANY CORNER, NOT ALL THREE: the patch has to cover all of the region, where the game skin is cut away, or she is seen
 * through. Taken by all three corners, a triangle of hers that crosses the band's outer line is left out, and the patch
 * ends up to one of her triangles inside the band -- and inside the region itself wherever one of hers is longer than the
 * band is wide (1 cm): a hole through her. MEASURED on her (the header's region, her drawn triangles): 9,873 taken by any
 * corner, and 2 more across a corner of the band with none in it (9,875); by all three, 818 fewer, 58 of them with a
 * corner inside the region itself; her triangles across the region's line 6.1 mm along an edge at the middle, 20.9 at the
 * 95th in a hundred, 36.7 at the most. So the patch covers the region and the band whatever the size of her triangles
 * there, and its own edge lies up to one triangle past the band, under the game skin and sunk with it (`sinkBand`), where
 * nothing of it is seen.
 *
 * `vertices` her points the patch uses, in her own order (the patch's point k is her point vertices[k]); `index` its
 * triangles on them; `triangles` which of `triangles` were taken (their numbers, a triangle each).
 */
export function patchOf(rest: ArrayLike<number>, triangles: ArrayLike<number>, hole: OpeningHole, overlap: number = OPENING_HOLE.overlap): { vertices: Uint32Array; index: Uint32Array; triangles: Uint32Array } {
  const n = Math.floor(rest.length / 3), within = new Int8Array(n), taken: number[] = [];
  const near = (v: number) => {
    if (!within[v]) within[v] = inOpeningHole(hole, rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2], overlap) ? 1 : -1;
    return within[v] > 0;
  };
  const R = (v: number, c: number) => rest[v * 3 + c];
  for (let t = 0; t + 2 < triangles.length; t += 3) {
    const a = triangles[t], b = triangles[t + 1], c = triangles[t + 2];
    if (near(a) || near(b) || near(c)) { taken.push(t / 3); continue; }
    // (one across a corner of the region, its corners outside past different sides of it, is taken if any of it is inside:
    // read a quarter of the band's width apart, as whatever of it reaches into the region crosses the band first)
    const longest = Math.max(Math.hypot(R(b, 0) - R(a, 0), R(b, 1) - R(a, 1), R(b, 2) - R(a, 2)), Math.hypot(R(c, 0) - R(a, 0), R(c, 1) - R(a, 1), R(c, 2) - R(a, 2)), Math.hypot(R(c, 0) - R(b, 0), R(c, 1) - R(b, 1), R(c, 2) - R(b, 2)));
    // (none of it can be: a place of it is no further than `longest` from a corner, and the region's numbers change no faster
    // than the way to it -- round her cleft `centreUp` over its distance from the middle times faster)
    const rmin = Math.min(Math.hypot(R(a, 1) - hole.centre.y, R(a, 2) - hole.centre.z), Math.hypot(R(b, 1) - hole.centre.y, R(b, 2) - hole.centre.z), Math.hypot(R(c, 1) - hole.centre.y, R(c, 2) - hole.centre.z));
    const pace = rmin > longest ? Math.max(1, BIRTH_AREA.centreUp / (rmin - longest)) : Infinity;
    if (Math.max(holeDepth(hole, R(a, 0), R(a, 1), R(a, 2)), holeDepth(hole, R(b, 0), R(b, 1), R(b, 2)), holeDepth(hole, R(c, 0), R(c, 1), R(c, 2))) < -(overlap + pace * longest)) continue;
    const steps = Math.min(64, Math.max(2, Math.ceil(longest / (overlap / 4))));
    let inside = false;
    for (let i = 1; i < steps && !inside; i++) for (let j = 1; i + j < steps && !inside; j++) {
      const wb = i / steps, wc = j / steps, wa = 1 - wb - wc;
      inside = inOpeningHole(hole, wa * R(a, 0) + wb * R(b, 0) + wc * R(c, 0), wa * R(a, 1) + wb * R(b, 1) + wc * R(c, 1), wa * R(a, 2) + wb * R(b, 2) + wc * R(c, 2), overlap);
    }
    // (and along its edges)
    for (let e = 0; e < 3 && !inside; e++) {
      const p = e === 0 ? a : e === 1 ? b : c, q = e === 0 ? b : e === 1 ? c : a;
      for (let i = 1; i < steps && !inside; i++) { const f = i / steps; inside = inOpeningHole(hole, R(p, 0) + f * (R(q, 0) - R(p, 0)), R(p, 1) + f * (R(q, 1) - R(p, 1)), R(p, 2) + f * (R(q, 2) - R(p, 2)), overlap); }
    }
    if (inside) taken.push(t / 3);
  }
  const used = new Uint8Array(n), newOf = new Int32Array(n).fill(-1), vertices: number[] = [];
  for (const t of taken) for (let c = 0; c < 3; c++) used[triangles[t * 3 + c]] = 1;
  for (let v = 0; v < n; v++) if (used[v]) { newOf[v] = vertices.length; vertices.push(v); }
  const index = new Uint32Array(taken.length * 3);
  taken.forEach((t, k) => { for (let c = 0; c < 3; c++) index[k * 3 + c] = newOf[triangles[t * 3 + c]]; });
  return { vertices: Uint32Array.from(vertices), index, triangles: Uint32Array.from(taken) };
}
