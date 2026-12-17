/**
 * CLOTHING COVERAGE TEMPLATES for body paint (Joshua, 2026-10-20: "select familiar clothing styles and have the
 * corresponding body regions filled automatically... coverage masks for the body-paint system, not automatically
 * generated 3D garments", with boundaries that can move -- "shorts ending at different thigh heights... shirt sleeves
 * ending at different arm lengths... adjustable neckline and shirt hem... belly coverage that can go above or below
 * the bump").
 *
 * A template is a handful of numbers on the body map's own coordinates (`bodyRegions.ts`): where on her trunk a
 * waistband, hem or neckline sits (0 hip joints, 1 base of the neck), where on her leg a hem ends (0 hip, 1 ankle),
 * where on her arm a sleeve ends (0 shoulder, 1 wrist). The mask is those ranges with a soft edge, so a boundary is a
 * smooth line around her at any setting, it is attached to her anatomy through every morph, and it fits another body
 * on the same base model by being fractions of her own bones.
 *
 * Pure arithmetic.
 */
import { BODY_REGIONS, type BodyMap } from './bodyRegions';
import { leotardFrontStencil } from './leotardStencil';
import { bikiniBottomField } from './bikiniBottomStencil';
import { ATHLETIC_BOTTOM, athleticBottomCarry, athleticBottomField } from './athleticBottomStencil';
import { CHEST_CUTOUT, NECK_RANGE, NECK_STYLES, SHIRT_HEM_BAND, SIDE_STRAPS, type CutoutParams, type StrapParams, TOP_OUTLINES, armholeSize, cutCoverage, hasNoHem, isCutTop, isOnePiece, takesTurtleneck, topCut, topCutSpec, type CutTopKind, type NeckStyle, type TopBands, type TopCut, type TopFrame } from './topCut';
import { waistLine, type LowBands } from './bottomCut';
import { TOP_DETAIL_STYLES, topDetailSpec, type TopDetailName, type TopDetailSpec } from './topDetails';

export interface CoverageParams {
  /**
   * Lower body: the waistband at the middle of her front, at her sides (over the tops of her hips) and at the middle of
   * her back, on the trunk (null: no lower part; a null side is halfway between front and back).
   */
  readonly riseFront: number | null;
  readonly riseSide: number | null;
  readonly riseBack: number | null;
  /**
   * NOT READ since 2026-11-15, and kept so that a look saved before reads as it was written. It was how far round her
   * the front height held before the band began rising to the side height (0.8 under her bump: an under-belly band
   * held low across the width of the bump, then climbed over her hips). A waistband is one sweep through its three
   * heights now (`bottomCut.waistLine`: Joshua, of the under-belly leggings from her side, "Change to side profile…").
   */
  readonly riseFrontWidth: number;
  /** Lower body: where the legs begin (0 from the hips; higher for stockings and socks) and end (1 at the ankle). */
  readonly legStart: number;
  readonly legEnd: number;
  /**
   * A drawn bottom's LEG OPENING shaped round the thigh (`bottomCut.legOpenOf`; Joshua, 2026-11-30, of his true briefs: a
   * ring round his leg left the lower half of his seat bare): how much further down his leg than `legEnd` (shares of his
   * leg, as `legEnd`; under 0 higher) its edge is at the OUTSIDE of his hip, at his FRONT, on the INSIDE of his thigh and
   * at his BACK, a smooth curve round his thigh through the four. Absent or null: a flat ring at `legEnd`, as always.
   * `gusset`: half the width of a strip down his middle under his crotch (metres) that is cloth whatever his legs do
   * (`bottomCut.gussetAt`): a stride pulls the two legs' openings apart there.
   */
  readonly legOpen?: { readonly outer: number; readonly front: number; readonly inner: number; readonly back: number; readonly gusset?: number } | null;
  /**
   * Legwear's TOP SLANTED round the thigh (`bottomCut.LEG_SLANT`; Joshua, 2026-12-08, his Breezy against his reference:
   * "the leggings slant"): 0 a flat ring at LEG TOP, as always; 1 the reference's -- highest at the outside of the
   * thigh, then the back, the front, lowest on the inside -- LEG TOP the mean of the four. Absent: 0.
   */
  readonly legSlant?: number | null;
  /** A drawn tee's ARMHOLE with no sleeve (`topCut.armholeSize`): 0 the smallest, 1 the largest. Absent: its default. (Not `armhole`, an outline's own.) */
  readonly armOpening?: number | null;
  /**
   * A crop top's SIDE STRAPS (`topCut.SIDE_STRAPS`; Joshua, 2026-12-08, his Breezy: "the side belt/strap connector"): their
   * width (metres; 0 none), how far round her from her front (degrees) and how low they go (metres over her hip joints).
   * Absent or null: none.
   */
  readonly straps?: StrapParams | null;
  /** Lower body: carry on over the feet. */
  readonly feet: boolean;
  /** Upper body: hem at front and back, neckline at front and back, on the trunk (null: no upper part). */
  readonly hemFront: number | null;
  readonly hemBack: number | null;
  readonly neckFront: number | null;
  readonly neckBack: number | null;
  /** Upper body: where a sleeve ends on the arm; below 0, no sleeve. */
  readonly sleeve: number;
  /**
   * Upper body: a straight top edge at her front and back instead of a neckline (a bandeau, a band), on the trunk.
   * Null: the neckline above decides.
   */
  readonly topFront: number | null;
  readonly topBack: number | null;
  /** ...and at her sides, under the arms, so the edge rounds off the cups into the side instead of running straight. */
  readonly topSide: number | null;
  /**
   * Upper body: shoulder straps, `strap` wide, their inner edge `strapIn` out from her neck's axis sideways, both in
   * neck radii (her shoulder top runs from about 0 at the neck to about 2 where her arm begins). Inside the straps the
   * neckline is open down to its depth; outside them, above the armhole, she is bare. 0: no straps.
   */
  readonly strap: number;
  readonly strapIn: number;
  /** Upper body: an armhole -- skin beyond the straps above this trunk height is bare (a tank, a bra). Null: none. */
  readonly armhole: number | null;
  /**
   * The front neckline's shape (Joshua, 2026-10-22: "depending on the type of shirt... U-neck and V-neck"): `crew`, the
   * plain opening round her neck; `u`, a round dip down to `neckFront`; `v`, a point down to `neckFront`. Behind, every
   * style is the crew's. The cleavage bridge (`cleavageBridge.ts`) is cut to the same line.
   *
   * On a top whose cut is DRAWN (`topCut.ts`, `isCutTop`: a shirt with a level hem and no straps) the style is one of
   * `NECK_STYLES` -- these three, and `scoop` and `square` -- and `neckFront` is the height of its rim's lowest point.
   */
  readonly neckStyle: NeckStyle;
  /**
   * A drawn top's BANDS, metres wide (`topCut.ts`: its collar along its neck opening's rim, its sleeves' hems or cuffs,
   * its hem's); what is not said is a tee's (`TEE_BANDS`), 0 is none there. They are drawn in the top's own fabric, a
   * touch darker with a seam -- or in an EDGING colour of their own, when its fabric has one (Joshua, 2026-11-14: "for
   * the collars and sleeve bands, are those colors also adjustable?": the layer's trim, `fabricPanel.ts` `edgingOf`).
   */
  readonly band?: Partial<TopBands> | null;
  /**
   * A one-piece's leg openings, cut high (a leotard; see `legCutLine`). Heights are on the trunk: `crotch` where the
   * strip between her legs ends; `side` / `sideBack` the top of the cut over her hips in front and behind. Widths are
   * hip-joint spacings from her midline: `gusset` / `gussetFront` the half-width at the crotch behind and in front;
   * `backSpan` how wide the back strip's rounded corners are. `traced`: in front, along the creases, Joshua's own
   * line traced onto her skin decides (`leotardStencil.ts`), where her body is the one it was traced on.
   * Null: the openings are where `legEnd` says.
   */
  /**
   * A cut traced from a modelled garment instead of the lines above: 'bikiniBottom', her Meshy bikini bottom's front,
   * gusset and back, painted to the brief's own outline (Joshua, 2026-11-12: "Do the painted main bottoms, but keep the
   * cords": `bikiniBottomStencil.ts`; its strings, knots and bows stay modelled). Or one DESIGNED on her skin:
   * 'athleticBottom', the athletic bikini bottom drawn from his reference (`athleticBottomStencil.ts`), whose crisp
   * lines come from its field in space round her (`designedField` below).
   */
  readonly outline?: 'bikiniBottom' | 'athleticBottom';
  /**
   * Of a designed outline, which of its lines this layer ends at: 'edge', its outline (its edging's outer side), or
   * 'fill', its edging's inner side -- an edging is the edge layer under the fill layer, in its own colour.
   */
  readonly outlineLine?: 'edge' | 'fill';
  readonly legCut: { readonly crotch: number; readonly side: number; readonly sideBack: number; readonly gusset: number; readonly gussetFront: number; readonly traced?: boolean; readonly backSpan: number } | null;
  /**
   * A shirt's LENGTH (Joshua, 2026-10-22: "make the shirt length adjustable from knee-length up to just above the
   * crotch"): 0 just above her crotch, 1 just above her knee, measured on her own body (`shirtHem`). The hem is level all round,
   * as a real one hangs, and the shirt's drape (`tunicDrape.ts`) spans her thighs and falls from her belly and seat down
   * to it. Null: the hem is `hemFront` / `hemBack`.
   */
  readonly length: number | null;
  /**
   * A DRAWN top of a kind of its own (`topCut.TOP_OUTLINES`, Joshua's sheet of 2026-11-14): 'tank', 'sportsBra',
   * 'camisole', 'mockNeck' -- straps, armholes, a racerback, a straight top edge or a mock neck, sleeveless -- 'cropTee',
   * a tee whose hem is `hemFront` instead of a LENGTH (the boxy crop tee, the crop top, the maternity tee), 'bandeau',
   * strapless (`topCut.BANDEAU`), or 'catsuit'. Absent: what the fields above say.
   * Its strap, armhole and neckBack numbers are its outline's, not the old `strap` / `strapIn` / `armhole` / `neckBack`.
   */
  readonly top?: CutTopKind | null;
  /**
   * A one-piece's and the catsuit's NECK SHAPE (`topCut.NECK_RANGE`): one of `NECK_STYLES`, over the style its template
   * or its outline has. Absent or null: that one.
   */
  readonly neckShape?: NeckStyle | null;
  /** Their NECK WIDTH: a share of the shape's own width (`NECK_RANGE.width`). Absent or null: 1. */
  readonly neckWide?: number | null;
  /** Their CHEST CUTOUT (`topCut.CHEST_CUTOUT`): a hole in the front under the neckline. Absent or null: none. */
  readonly cutout?: CutoutParams | null;
  /**
   * What is DRAWN ON a drawn top (`topDetails.ts` `TOP_DETAIL_STYLES`, his sheet's 08, 09, 10, 15 and 16): 'raglan' (its
   * sleeves, shoulders and neckband in its EDGING colour), 'henley' (a short placket, three buttons), 'polo' (a collar,
   * a placket, two buttons), 'wrap' (a crossing edge to a knot at her left waist), 'buttonUp' (a collar, a placket to
   * its hem, a chest pocket). Absent: nothing but its cut and its bands.
   */
  readonly detail?: TopDetailName | null;
  /**
   * A DRAWN bottom's BANDS, metres wide (`bottomCut.ts`: its waistband along its waistband's line, a hem or a cuff at
   * each leg's end, a welt at a stocking's or a sock's top); what is not said is `bottomCut.LOW_BANDS`', 0 is none
   * there. Drawn in the bottom's own fabric a shade darker with a seam, or in its EDGING colour, as a top's are.
   */
  readonly lowBand?: Partial<LowBands> | null;
  /** A DRAWN bottom's waistband's BOWL (`bottomCut.waistLine`): how long its front is held low before it climbs to her sides; none is the plain sweep. */
  readonly lowBowl?: number | null;
  /**
   * IT FOLLOWS HER BELLY (`BELLY_FOLLOW`: the under-belly leggings' waistband, the boxy crop tee's and the maternity tee's
   * hem): each dial its template's table names is his setting at her belly's size, read between them, and what its
   * slider has moved it by on top -- kept here by the dial's id (trunk fractions; v0.9.74 kept the waistband's two as
   * `front` and `back`). Absent or null: the dials stay where they are set.
   */
  readonly follow?: Readonly<Partial<Record<FollowDial | 'front' | 'back', number>>> | null;
}

const NONE: CoverageParams = Object.freeze({ riseFront: null, riseSide: null, riseBack: null, riseFrontWidth: 1, legStart: 0, legEnd: 0, feet: false, hemFront: null, hemBack: null, neckFront: null, neckBack: null, sleeve: -1, topFront: null, topBack: null, topSide: null, strap: 0, strapIn: 0, armhole: null, neckStyle: 'crew', legCut: null, length: null });

export const TEMPLATE_GROUPS = ['Leggings', 'Shorts', 'Shirts', 'Bras & bands', 'Other'] as const;
export interface CoverageTemplate {
  readonly id: string; readonly name: string; readonly group: (typeof TEMPLATE_GROUPS)[number]; readonly params: CoverageParams;
  /** How the garment is BUILT, for detail through paint (`detailMaterials.ts`): a bra's padding, a swimsuit's lining. */
  readonly construction?: 'swimsuit' | 'sportsBra';
}

const lower = (rise: { readonly front: number; readonly side: number; readonly back: number }, legEnd: number, extra: Partial<CoverageParams> = {}): CoverageParams => ({ ...NONE, riseFront: rise.front, riseSide: rise.side, riseBack: rise.back, legEnd, ...extra });
const upper = (hemFront: number, hemBack: number, neckFront: number, sleeve: number, extra: Partial<CoverageParams> = {}): CoverageParams => ({ ...NONE, hemFront, hemBack, neckFront, neckBack: 0.97, sleeve, ...extra });

/**
 * Rises, hems and necklines used below, on the trunk (0 her hip joints, 1 the base of her neck).
 *
 * The rises were measured on her rest surface (Joshua, 2026-10-20, after the second pass: shorts and leggings "still
 * appear to sit too low around the upper hips and rear... complete seat and pelvis coverage, smooth waistlines"): the
 * fullest point of her seat is at about 0.06, the small of her back at about 0.41, and her hips are widest at about
 * -0.08. So a waistband at the back sits ABOVE the seat, over the sacrum toward the small of the back, never across
 * the buttocks; at the sides it rides over the tops of her hips; and only at the front does an under-belly band dip,
 * in a U under the bump. (An under-belly band's SIDES came down on 2026-11-15, to his sheet's line: below.)
 */
export const RISES = Object.freeze({
  /** maternity leggings with a panel over the bump */
  overBelly: Object.freeze({ front: 0.48, side: 0.4, back: 0.4 }),
  /**
   * HIS SHEET'S UNDER-BELLY LINE (04; Joshua, 2026-11-15, of ours pictured from her side beside it: "Change to side
   * profile… wait to push"): under her bump at her front, and from there ONE LINE up to the small of her back -- from
   * her side straight, from her front a shallow U under her bump whose ends are on her hip bones. Its front and its
   * back are where they were (a centimetre under her hip joints; 17.4 cm over them, level with her navel on her at
   * 100% as his figure's is); its SIDES are half-way between, 8.2 cm over her hip joints, so the three are in a row
   * and the line lies in one tilted plane (`bottomCut.waistLine`). They were at 0.26, 13.7 cm up, over the tops of
   * her hips, with the front held low across her bump's width: from her side a wall up her flank. GAME TUNING to his
   * sheet (sketched on her rest shape beside it with its back at 0.33, 0.38 and 0.42: at 0.33 its back's top is level
   * with her navel, as his is). A look saved before keeps the heights it was saved with, on the new line.
   */
  underBelly: Object.freeze({ front: -0.02, side: 0.155, back: 0.33 }),
  /**
   * HIS SHEET OF BOTTOMS' HIGH RISE (Joshua, 2026-11-15, "16 WOMEN'S BOTTOMS": 01 the high-rise leggings, 05 the capri,
   * 06 the bike shorts): level at her waist, a hand over her navel and just under where his figures' crop tee ends.
   * MEASURED 2026-11-15 on her skin as the room shapes her at 0%: her navel is 12.2 cm over her hip joints (0.232 of
   * her trunk), the small of her back 20 to 24 cm (0.38 to 0.46), and her trunk narrows all the way from her hips to
   * under her bust -- it has no narrowest place of its own between. 0.38 is 7.7 cm over her navel. GAME TUNING to his
   * sheet; a centimetre more in front, where her skin at that height stands half a centimetre lower at 0% than on her
   * body file (its rest shape has its 100% belly), so the band is level on her as the room opens her.
   */
  high: Object.freeze({ front: 0.39, side: 0.38, back: 0.38 }),
  /**
   * HIS SHEET'S LOW RISE (02 the low-rise leggings): its top edge a shallow curve under her navel -- 5.7 cm under it at
   * her front's middle on his figure, 2 cm higher over her hip bones, and higher again behind, over the top of her
   * seat (the fullest of her seat is at 0.06, above). GAME TUNING to his sheet, on her at 0%.
   */
  low: Object.freeze({ front: 0.125, side: 0.175, back: 0.2 }),
});
export const LINES = Object.freeze({
  /**
   * a boxy crop tee's hem, above her navel (MEASURED 2026-11-14 on her rest skin: her belly is fullest 0.22 to 0.26 up
   * her trunk, her navel about there; his 14 ends a hand over it)
   */
  hemCropTee: 0.32,
  hemHip: -0.1, hemMaternity: -0.04, hemCrop: 0.62, neckCrew: 0.94, neckScoop: 0.86, neckTank: 0.8,
  /** the dips of a U- and a V-neck, down into her cleavage */
  neckU: 0.76, neckV: 0.72,
  /** under her bust (her map's underbust is 0.6), and the band of a bra or bandeau behind */
  underbust: 0.56, bandBack: 0.56, bandTopBack: 0.7, bandeauTop: 0.82,
  /**
   * a sports bra's hem, a little under that (his 07's wide band lies under her bust, clear of its armholes). MEASURED
   * 2026-11-14 on her rest skin: at 0.56 its 35 mm band's top is 19.6 cm under her neck joint and the bound edge of its
   * back armhole's foot ends 19.3 under -- two bands 3 mm apart round her side, read as one stepped band. At 0.53 there
   * is 2 cm of its cloth between them
   */
  hemSportsBra: 0.53,
  /** where an armhole's bottom sits, a little above her underarm */
  armhole: 0.8,
  /** a bandeau's top edge under her arms, below its height over the cups */
  bandeauSide: 0.72,
});
/**
 * How round the corners are, in trunk heights (0.1 is about 6 cm on her): where a strap meets the armhole, so the
 * armhole sweeps from the strap down to the underarm and the side of the cup reads as a curve, not a box (Joshua,
 * 2026-10-21: "the side silhouette looks too squared / boxy... a softer, more anatomical curve... like the bikini top");
 * and at the bottom corners of a neckline inside the straps, a scoop.
 */
export const ROUND = Object.freeze({ armhole: 0.13, neckline: 0.1 });
/**
 * A DRAWN top's NECKLINE until its slider moves it: the height of its rim's lowest point on her trunk, by style
 * (`topCut.NECK_STYLES`' `depth` under the base of her neck, on her trunk of 0.524 m: MEASURED on her rest shape
 * 2026-11-14, her neck joint 1.411 m and her hip joints 0.887 m up). GAME TUNING to his sheet of tops.
 */
const HER_TRUNK_M = 0.524;
export const DRAWN_NECK = Object.freeze(Object.fromEntries((Object.keys(NECK_STYLES) as NeckStyle[]).map((k) => [k, +(1 - NECK_STYLES[k].depth / HER_TRUNK_M).toFixed(3)])) as Record<NeckStyle, number>);
/**
 * A high-cut one-piece's leg openings, drawn to Joshua's own outline on her bare body (2026-10-21: front, back and 45
 * degrees). `across` is in hip-joint spacings out from her midline.
 *
 * - FRONT: along the creases at the tops of her thighs, as Joshua marked them on the close-ups (2026-10-21). On
 *   Sarah his line itself is traced onto her skin (`traced`, `leotardStencil.ts`); elsewhere, and out over her hips
 *   past the ends of it, `legCutFront` draws it as a height: a crotch as wide as the gap between the tops of her
 *   thighs (`gussetFront` either side of the midline), then an edge rising up the creases, gently at first and more
 *   steeply as it rounds her hip, to `side`, where it meets the back's.
 * - BACK (`legCutBack`, a coverage): as he drew it -- a narrow strip `gusset` either side of the midline up between
 *   her buttocks, curving out over their upper part in a long rounded corner (`backSpan` across, BACK_FILLET of the
 *   cut's height behind) into the top edge that runs over her hips at `sideBack`; her seat is bare. He tried a wider back panel the
 *   same day and asked for this back again (2026-10-21, "revert the back part"). A shape with a vertical wall and a
 *   corner is not a height-of-across line, so the back is measured as a distance to that shape instead.
 * - Between, round her sides, the front's edge over her hips blends into the back's as one line (`legCutLine`), and
 *   the back's shape gives way to it, by how far round her the skin stands -- round her own THIGH for her legs' skin
 *   (`legAround`), since the openings go round her legs: measured round her spine, the front of her thigh, well out to
 *   the side of it, read as her side, and took the back's higher edge.
 */
/**
 * How the front edge climbs the creases, out from the crotch: `crotch + FRONT_SLOPE * d + FRONT_CURVE * d^2`, d hip
 * spacings out past `gussetFront`. Fitted to his marks on the close-ups (2026-10-21): gently near the crotch, steeper
 * as it rounds her hip, up to `side`.
 */
const FRONT_SLOPE = 0.15, FRONT_CURVE = 0.49;
export function legCutFront(g: NonNullable<CoverageParams['legCut']>, across: number): number {
  const d = Math.max(0, across - g.gussetFront);
  return Math.min(g.side, g.crotch + FRONT_SLOPE * d + FRONT_CURVE * d * d);
}
/**
 * The cut as one height round her sides: the front's edge blended into the back's top edge, which rises out of the
 * strip over `backSpan`, by `front` (1 the front's, 0 the back's). At her back's middle `legCutBack`'s shape is used
 * instead.
 */
export function legCutLine(g: NonNullable<CoverageParams['legCut']>, across: number, front: number): number {
  const u = Math.max(0, Math.min(1, (across - g.gusset) / Math.max(1e-3, g.backSpan)));
  const back = g.crotch + (g.sideBack - g.crotch) * (1 - (1 - u) ** 2);
  return back + (legCutFront(g, across) - back) * front;
}
/**
 * A U or V neckline's half-width, in neck radii sideways from her neck's axis, at trunk height `t`: nothing below its
 * dip (`neckFront`), widening to NECK_WIDTH at the base of her neck -- straight for a V, round for a U.
 */
export function necklineHalfWidth(p: Pick<CoverageParams, 'neckFront' | 'neckStyle'>, t: number): number {
  if (p.neckFront === null || p.neckStyle === 'crew') return 0;
  const u = Math.max(0, Math.min(1, (t - p.neckFront) / Math.max(1e-3, NECK_TOP - p.neckFront)));
  return NECK_WIDTH * (p.neckStyle === 'v' ? u : Math.sqrt(Math.max(0, 1 - (1 - u) ** 2)));
}
/**
 * The highest trunk height a U or V neckline leaves covered at `lateral` neck radii from her neck's axis (the inverse of
 * `necklineHalfWidth`); Infinity where it cuts nothing (a crew, or out past the opening).
 */
export function necklineCut(p: Pick<CoverageParams, 'neckFront' | 'neckStyle'>, lateral: number): number {
  if (p.neckFront === null || p.neckStyle === 'crew' || lateral >= NECK_WIDTH) return Infinity;
  const w = Math.max(0, lateral) / NECK_WIDTH;
  const u = p.neckStyle === 'v' ? w : 1 - Math.sqrt(Math.max(0, 1 - w * w));
  return p.neckFront + u * (NECK_TOP - p.neckFront);
}
/**
 * A crew neckline taken lower than a crew's depth becomes a SCOOP (Joshua, 2026-10-23: "it appears to actually remove
 * some of her top as well... make sure the sliders isn't taking more than what the slider says", then, marked on her:
 * "smooth the shape of the neckline"): one round curve from the crew's own opening at a crew's depth down to the dip,
 * no wider at the top than a crew opens a little lower -- so the slider takes her front down and never her shoulders,
 * and moves through a crew's depth with no jump. A strapped top keeps its own neckline.
 */
export function isScoop(p: Pick<CoverageParams, 'neckFront' | 'neckStyle'> & { readonly strap?: number }): boolean {
  return p.neckStyle === 'crew' && !(p.strap && p.strap > 0) && p.neckFront !== null && p.neckFront < LINES.neckCrew;
}
/** A scoop's width at its top (neck radii sideways from her midline): a crew's front opening, a little wider as it deepens. */
function scoopWidth(neckFront: number): number {
  const d = Math.max(0, Math.min(1, (LINES.neckCrew - neckFront) / 0.08));
  return SCOOP_FROM + (SCOOP_WIDTH - SCOOP_FROM) * d * d * (3 - 2 * d);
}
const SCOOP_FROM = 1.1, SCOOP_WIDTH = 1.35;
/**
 * How much a point is on her FRONT, by where it is (0 behind her neck, 1 in front of it): its distance forward of her
 * neck's axis (`forward`). Not which way her skin faces: across her upper chest and the tops of her shoulders, which
 * face up as much as forward or back, that flips from vertex to vertex, and a neckline cut by it drew teeth there.
 */
function frontOf(map: BodyMap, v: number): number {
  const fwd = map.forward ? map.forward[v] : Math.sqrt(Math.max(0, map.collar[v] ** 2 - map.lateral[v] ** 2)) * (map.front[v] > 0 ? 1 : -1);
  return smooth01((fwd + 0.2) / 0.5);
}
/**
 * How far inside a front opening (half-width `halfWidth(t)` sideways, neck radii) a point at trunk height `t`, `lateral`
 * neck radii from her midline, is: measured square to the opening's edge, in trunk heights (`k` neck radii to trunk
 * heights). Square to the edge, not sideways: low in a round opening its sides run nearly level, and a sideways measure
 * there changes from nothing to everything within one of her triangles -- the edge drew as teeth along them.
 */
export function openingDistance(halfWidth: (t: number) => number, t: number, lateral: number, k: number): number {
  const dt = 0.002, slope = (halfWidth(t + dt) - halfWidth(t - dt)) / (2 * dt);
  return ((halfWidth(t) - lateral) * k) / Math.sqrt(1 + (slope * k) ** 2);
}
/**
 * A scoop's half-width at trunk height `t`: round from its dip up to its width at a crew's depth, then curving out to
 * the crew's own opening round her neck (SCOOP_NECK, at NECK_TOP) -- so where the two openings meet, they meet on one
 * line, not in a step (at the scoop's top the crew's opening is the wider of the two, and a shelf showed there).
 */
export function scoopHalfWidth(neckFront: number, t: number): number {
  const w = scoopWidth(neckFront);
  if (t >= LINES.neckCrew) { const e = Math.min(1, (t - LINES.neckCrew) / (NECK_TOP - LINES.neckCrew)); return w + (SCOOP_NECK - w) * e * e * (3 - 2 * e); }
  const u = Math.max(0, Math.min(1, (t - neckFront) / Math.max(1e-3, LINES.neckCrew - neckFront)));
  return w * Math.sqrt(Math.max(0, 1 - (1 - u) ** 2));
}
/** The crew's opening round her neck, sideways at her front's top, where a scoop's sides end. */
const SCOOP_NECK = 1.62;
/**
 * The neckline's height at `lateral` neck radii from her midline, for any top: a crew's level depth, a scoop's or a U's
 * or V's curve (Infinity out past an opening). What the cleavage bridge is cut to, the same line the paint is.
 */
export function necklineTop(p: Pick<CoverageParams, 'neckFront' | 'neckStyle'> & { readonly strap?: number }, lateral: number): number {
  if (p.neckFront === null) return Infinity;
  if (isScoop(p)) {
    const w = scoopWidth(p.neckFront), lat = Math.abs(lateral);
    if (lat >= SCOOP_NECK) return Infinity;
    if (lat >= w) { const y = (lat - w) / (SCOOP_NECK - w); return LINES.neckCrew + (0.5 - Math.sin(Math.asin(1 - 2 * y) / 3)) * (NECK_TOP - LINES.neckCrew); }
    return p.neckFront + (1 - Math.sqrt(Math.max(0, 1 - (lat / w) ** 2))) * (LINES.neckCrew - p.neckFront);
  }
  return p.neckStyle === 'crew' ? p.neckFront : necklineCut(p, lateral);
}
/** Where a U or V neckline reaches its full width (just under the base of her neck) and how wide that is, in neck radii. */
const NECK_TOP = 0.97, NECK_WIDTH = 1.7;
/**
 * Where on her trunk (her own height, 0 her hip joints) her crotch and her knees are: the lowest skin of her crotch,
 * and the tops of her knees (Joshua, 2026-10-22, marked on her front: 0% just above the crotch, 100% just above the
 * knee). Measured once a map. A map without those regions (a test's) gets her proportions.
 */
const landmarks = new WeakMap<BodyMap, { readonly crotch: number; readonly knee: number }>();
export function legLandmarks(map: BodyMap): { readonly crotch: number; readonly knee: number } {
  const known = landmarks.get(map);
  if (known) return known;
  const crotchId = BODY_REGIONS.findIndex((r) => r.id === 'crotch') + 1;
  const knees = new Set(['kneeL', 'kneeR'].map((id) => BODY_REGIONS.findIndex((r) => r.id === id) + 1));
  let crotch = Infinity;
  const kneeTs: number[] = [];
  for (let v = 0; v < map.region.length; v++) {
    if (map.region[v] === crotchId) crotch = Math.min(crotch, map.trunk[v]);
    else if (knees.has(map.region[v])) kneeTs.push(map.trunk[v]);
  }
  // the top of her knees: high in the knee band, clear of a stray vertex behind it
  kneeTs.sort((a, b) => a - b);
  const out = Object.freeze({ crotch: Number.isFinite(crotch) ? crotch : -0.15, knee: kneeTs.length ? kneeTs[Math.floor(kneeTs.length * 0.95)] : -0.7 });
  landmarks.set(map, out);
  return out;
}
/** How far above her crotch the shortest shirt ends, in trunk heights (about 5 cm on her): at the groin creases, on the
 * line Joshua drew for 0% (2026-10-22: the first 0% was "a little" below it). */
const ABOVE_CROTCH = 0.09;
/** A shirt's level hem on her trunk for a LENGTH (0 just above her crotch, 1 just above her knee). */
export function shirtHem(map: BodyMap, length: number): number {
  const { crotch, knee } = legLandmarks(map), top = crotch + ABOVE_CROTCH;
  return top + (knee - top) * Math.max(0, Math.min(1, length));
}
/** The shirts' length until it is moved: 0%, his marked line just above her crotch (Joshua, 2026-10-22). */
export const DEFAULT_SHIRT_LENGTH = 0;
/**
 * The longest a PAINTED shirt goes, as a LENGTH: 0, his line just above her groin (Joshua, 2026-11-06, drawn on her
 * front and side: "for now, limit the lowest a painted shirt can go is right here… just above the groin so it can look
 * natural. Anything more than that will have to be the sim shirts"). Paint lies on her skin: longer, it ran down her
 * thighs as paint, and sitting, it lay on her lap like leggings ("shirts don't look like this"). The scale itself
 * (`shirtHem`, to her knee) is unchanged. GAME TUNING (his call).
 */
export const PAINTED_SHIRT_LONGEST = 0;
/**
 * How much of the drape below its waist a painted shirt wears (`tunicDrape.ts`: the sheet that spans what paint cannot,
 * from her waist to the hem, with its hem band). 'off' since 2026-11-24: NONE -- A PAINTED SHIRT'S HEM IS PAINTED, its
 * own edge drawn for each pixel level on her as she is shaped, with a stitched band inside it (`topCut.SHIRT_HEM_BAND`,
 * the panel's `ownHem`), as its sleeves' ends and a drawn bottom's are (Joshua, 2026-11-24, of the band standing off a
 * big bump: "instead of trying to make it fit… can we instead, add painted edges instead like we did with leggings and
 * shirts sleeves?"; "let's do all for now… we can come back to it later"). Before, 'band': its hem band alone, a sheet
 * lying round her at the hem (Joshua, 2026-11-06: "Remove that bottom flap skin on the painted shirt…"; then "Hem band
 * only", "Also, do along the backside") -- under a big bump it stood out at her bump's outline in flaps. 'full' is the
 * whole drape as it was, kept for a painted shirt that may one day go lower again.
 */
export const PAINTED_SHIRT_DRAPE: 'full' | 'band' | 'off' = 'off';
/** A painted shirt's LENGTH as it may be worn: from 0 up to PAINTED_SHIRT_LONGEST. */
export const paintedShirtLength = (length: number): number => Math.max(0, Math.min(PAINTED_SHIRT_LONGEST, Number.isFinite(length) ? length : 0));
/** The crew opening's width round her neck, in neck radii (what `open` is for a crew at LINES.neckCrew). */
const CREW_OPEN = 1.5 + (0.97 - LINES.neckCrew) * 4;
/** How far down the back strip, as a share of the cut's height behind, its rounded corner into the top edge begins. */
const BACK_FILLET = 0.38;
/**
 * The back of the cut as a coverage, 0..1: bare inside each cheek's opening (outside the strip, below the top edge,
 * with the inner top corner rounded), covered elsewhere above the crotch. `across` and `t` as for the line; `scale`
 * turns hip spacings into trunk lengths; `flat` shrinks heights where her skin faces up (the tops of her buttocks).
 */
export function legCutBack(g: NonNullable<CoverageParams['legCut']>, across: number, t: number, scale: number, flat: number): number {
  const X = (across - g.gusset) * scale; // into the cheek from the strip, in trunk lengths
  const Y = (g.sideBack - t) / flat; // down into the cheek from the top edge
  const rx = g.backSpan * scale, ry = BACK_FILLET * (g.sideBack - g.crotch);
  let inside: number; // signed distance into the bare opening
  if (X < rx && Y < ry && X > -rx && Y > -ry) {
    const e = Math.hypot((rx - X) / rx, (ry - Y) / ry);
    inside = X > 0 && Y > 0 ? (1 - e) * Math.min(rx, ry) : Math.min(X, Y, (1 - e) * Math.min(rx, ry));
  } else inside = Math.min(X, Y);
  return Math.min(soft(-inside), soft(t - g.crotch));
}
/** A shirt: its hem is its LENGTH, level all round (the tank, the tees, the sleeveless shirt). */
const SHIRT: Partial<CoverageParams> = Object.freeze({ length: DEFAULT_SHIRT_LENGTH });
/** GAME TUNING (metres) to his sheet: a ringer's collar and sleeve bands (its hem has none), and a long sleeve's cuff. */
const RINGER_BANDS = Object.freeze({ neck: 0.016, sleeve: 0.016, hem: 0 }), LONG_SLEEVE_BANDS = Object.freeze({ sleeve: 0.05 });
/** GAME TUNING (metres) to his sheet: a sports bra's wide band under her bust. */
const SPORTS_BRA_BANDS = Object.freeze({ hem: 0.035 });
/**
 * An outline's NECKLINE until it is moved (its front's lowest point, or a camisole's top edge, on her trunk): its
 * `depth` under the base of her neck on her trunk of HER_TRUNK_M, as DRAWN_NECK.
 */
export const OUTLINE_NECK = Object.freeze({
  tank: +(1 - TOP_OUTLINES.tank.depth / HER_TRUNK_M).toFixed(3), sportsBra: +(1 - TOP_OUTLINES.sportsBra.depth / HER_TRUNK_M).toFixed(3), camisole: +(1 - TOP_OUTLINES.camisole.depth / HER_TRUNK_M).toFixed(3),
});
/**
 * A top with something drawn on it, from its style's own numbers (`TOP_DETAIL_STYLES`: one table for its cut and its
 * details): its neck style and NECKLINE (the style's own drawn depth unless it says), its SLEEVE, its bands, a shirt's
 * LENGTH.
 */
const detailed = (name: TopDetailName): CoverageParams => {
  const s = TOP_DETAIL_STYLES[name];
  return upper(LINES.hemHip, LINES.hemHip, s.neckFront === null ? DRAWN_NECK[s.neckStyle] : +s.neckFront.toFixed(3), s.sleeve, { ...SHIRT, neckStyle: s.neckStyle, ...(Object.keys(s.band).length ? { band: s.band } : {}), detail: name });
};
const NO_RISE = Object.freeze({ front: -9, side: -9, back: -9 });
/**
 * GAME TUNING (metres): the bands of the bottoms that are not `bottomCut.LOW_BANDS`' -- shorts' turned hems, a bike
 * short's gripper band, a stocking's welt, a knee sock's narrow top and a crew sock's ribbed cuff.
 */
/**
 * ...and, to his sheet of bottoms: a high rise's deep waistband (his 01, 05 and 06) and a low rise's (his 02). MEASURED
 * off his sheet: its high-rise bands' seams lie 41 to 48% of the way from the band's top to his figures' crotch, which
 * is 10.4 to 12.3 cm on her; his low rise's 38%, 4.4 cm. At 10.5 cm a high rise's seam lies 2.3 cm under her navel
 * (TRIED at 7.5 cm, 2026-11-15: the seam ran through her navel's hollow, and showed it as a nick in the line).
 */
const HIGH_RISE_WAIST = 0.105;
const SHORTS_BANDS = Object.freeze({ leg: 0.015 }), BIKE_BANDS = Object.freeze({ waist: HIGH_RISE_WAIST, leg: 0.02 });
const HIGH_RISE_BANDS = Object.freeze({ waist: HIGH_RISE_WAIST }), LOW_RISE_BANDS = Object.freeze({ waist: 0.045 }), UNDER_BELLY_BANDS = Object.freeze({ waist: 0.015 });
/** The under-belly waistband's bowl (`bottomCut.waistLine`; GAME TUNING to his yellow U over it at 0 and at 100%, 2026-11-15). */
const UNDER_BELLY_BOWL = 0.7;
/**
 * THE UNDER-BELLY WAISTBAND FOLLOWS HER BELLY (Joshua, 2026-11-23: "Is there a way when doing under the belly leggings for
 * it to automatically adjust the height so instead of programming each % in, it does it automatically with the slider?
 * Here are the numbers I used for the Under-Belly Legging at 0/50/100/150/200%"). His five settings, set by eye on his
 * phone on his character Blaze (pictured at each size): WAISTBAND (FRONT) and HIPS & BACK RISE at each of her belly's
 * sizes (the belly slider's %). Between two sizes each is read on the straight line between their settings; under 0 and
 * over 200, at the end's. GAME TUNING, his.
 */
export const UNDER_BELLY_FOLLOW: readonly { readonly belly: number; readonly front: number; readonly back: number }[] = Object.freeze([
  { belly: 0, front: 0.13, back: 0.37 },
  { belly: 50, front: -0.03, back: 0.33 },
  { belly: 100, front: -0.06, back: 0.30 },
  { belly: 150, front: -0.04, back: 0.27 },
  { belly: 200, front: -0.05, back: 0.24 },
].map((k) => Object.freeze(k)));
/** The dials a template's numbers can follow her belly by. */
export type FollowDial = 'rise' | 'riseBack' | 'hem';
/**
 * WHAT FOLLOWS HER BELLY, by template: for each dial, his settings at her belly's sizes (the belly slider's %), read on
 * the straight line between two and held at the ends. GAME TUNING, his, each set by eye on his phone on his character
 * Blaze (2026-11-23):
 * - the under-belly leggings' WAISTBAND (FRONT) and HIPS & BACK RISE (`UNDER_BELLY_FOLLOW`);
 * - the boxy crop tee's HEM / BELLY ("we can do the same boxy cropped Tee shirt as well"): 0.29, 0.33, 0.42, 0.53, 0.59;
 * - the maternity tee's HEM / BELLY ("I changed my mind on the Maternity T-shirt. Yes, follow the belly"): 0.19, 0.12,
 *   0.02, 0.02, 0.02. Its NECKLINE (0.94) and SLEEVE (0.32), and the crop tee's (0.91, 0.62 on Blaze), he left the same at
 *   every size: they stay where they are set.
 */
export const BELLY_FOLLOW: Readonly<Record<string, Readonly<Partial<Record<FollowDial, readonly (readonly [number, number])[]>>>>> = Object.freeze({
  leggingsUnder: Object.freeze({ rise: UNDER_BELLY_FOLLOW.map((k) => [k.belly, k.front] as const), riseBack: UNDER_BELLY_FOLLOW.map((k) => [k.belly, k.back] as const) }),
  cropTee: Object.freeze({ hem: Object.freeze([[0, 0.29], [50, 0.33], [100, 0.42], [150, 0.53], [200, 0.59]] as const) }),
  maternity: Object.freeze({ hem: Object.freeze([[0, 0.19], [50, 0.12], [100, 0.02], [150, 0.02], [200, 0.02]] as const) }),
});
/** One of his tables read at a belly's size (%): straight between two of his settings, held at the ends. */
function readFollow(k: readonly (readonly [number, number])[], bellyPct: number): number {
  const b = Number.isFinite(bellyPct) ? bellyPct : 0;
  if (b <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (b <= k[i][0]) return k[i - 1][1] + ((k[i][1] - k[i - 1][1]) * (b - k[i - 1][0])) / (k[i][0] - k[i - 1][0]);
  return k[k.length - 1][1];
}
/** A template following her belly with nothing moved on top: his settings as they are. */
const followAsSet = (id: string): Readonly<Partial<Record<FollowDial, number>>> => Object.freeze(Object.fromEntries(Object.keys(BELLY_FOLLOW[id] ?? {}).map((d) => [d, 0])));
/** What a follow says a dial has been moved by on top of his settings (v0.9.74's waistband kept its two as `front` and `back`). */
const movedBy = (f: NonNullable<CoverageParams['follow']>, dial: FollowDial): number => f[dial] ?? (dial === 'rise' ? f.front : dial === 'riseBack' ? f.back : undefined) ?? 0;
/** His WAISTBAND (FRONT) and HIPS & BACK RISE at a belly's size (%), between his settings (`UNDER_BELLY_FOLLOW`). */
export function followedRises(bellyPct: number): { readonly front: number; readonly back: number } {
  const k = UNDER_BELLY_FOLLOW, b = Number.isFinite(bellyPct) ? bellyPct : 0;
  if (b <= k[0].belly) return { front: k[0].front, back: k[0].back };
  for (let i = 1; i < k.length; i++) {
    if (b <= k[i].belly) {
      const t = (b - k[i - 1].belly) / (k[i].belly - k[i - 1].belly);
      return { front: k[i - 1].front + (k[i].front - k[i - 1].front) * t, back: k[i - 1].back + (k[i].back - k[i - 1].back) * t };
    }
  }
  const last = k[k.length - 1];
  return { front: last.front, back: last.back };
}
/**
 * HIS UNDERWEAR'S LINE AND BANDS (GAME TUNING, on the trunk as `RISES`): a low rise -- under his navel in front, over
 * the top of his seat behind -- and a 3.5 cm elastic waistband with a 1 cm hem.
 */
const MALE_RISE = Object.freeze({ front: 0.1, side: 0.14, back: 0.18 });
/**
 * HIS BRIEFS' LEG OPENING (GAME TUNING, by eye in the room): its edge at the outside of his hip, his front, the inside of
 * his thigh and his back, as shares of his leg from his hip joint (a centimetre is about 0.0125 of it; under 0 higher).
 * Its LEG LENGTH is their mean, so his paint a value a vertex is a ring through the middle of it. MEASURED in the room
 * 2026-11-30: the inside at 0.0625 and at 0.105 left a strip of his skin bare under his crotch (from below, and from
 * behind a wedge between his cheeks); at 0.13 the briefs run under his crotch, front to back.
 */
const BRIEF_AT = Object.freeze({ outer: -0.0125, front: 0.03, inner: 0.13, back: 0.12 });
/**
 * Half the width of his briefs' GUSSET (metres; GAME TUNING): a strip down his middle under his crotch that is cloth
 * whatever his legs do. MEASURED in the room 2026-11-30, walking: without it a ragged notch of his skin at the front of
 * his crotch in a stride, where the two legs' openings meet and the leg in front pulls its own open.
 */
const BRIEF_GUSSET = 0.015;
const BRIEF_OPEN = (() => {
  const end = (BRIEF_AT.outer + BRIEF_AT.front + BRIEF_AT.inner + BRIEF_AT.back) / 4;
  return Object.freeze({ end, open: Object.freeze({ outer: BRIEF_AT.outer - end, front: BRIEF_AT.front - end, inner: BRIEF_AT.inner - end, back: BRIEF_AT.back - end, gusset: BRIEF_GUSSET }) });
})();
const BRIEF_BANDS = Object.freeze({ waist: 0.035, leg: 0.01 }), MALE_SHORTS_BANDS = Object.freeze({ waist: 0.035, leg: 0.015 });
const STOCKING_BANDS = Object.freeze({ top: 0.045 }), KNEE_SOCK_BANDS = Object.freeze({ top: 0.02 }), CREW_SOCK_BANDS = Object.freeze({ top: 0.04 });
const FULL = Object.freeze({ riseFront: 1, riseSide: 1, riseBack: 1 });
/**
 * A one-piece's leg openings, cut high (Joshua, 2026-10-21, marked on the render: "rise higher along the hips, with a
 * cleaner upward curve from the crotch toward the upper hip"), with his own traced line along the front creases: the
 * leotard's, and the swimsuit's.
 */
const ONE_PIECE_CUT = Object.freeze({ crotch: -0.15, side: 0.28, sideBack: 0.3, gusset: 0.035, gussetFront: 0.07, backSpan: 0.5, traced: true });

export const COVERAGE_TEMPLATES: readonly CoverageTemplate[] = Object.freeze(([
  // HIS SHEET OF BOTTOMS' TIGHT ONES (Joshua, 2026-11-15, "16 WOMEN'S BOTTOMS"; `bottomCut.ts` draws them), in his
  // sheet's order: 01 the high rise, 02 the low rise, 03 over her belly and 04 under it (the two there were, as they
  // were), 05 the capri and, among the shorts, 06 the bike shorts
  ['leggingsHigh', 'High-rise leggings', 'Leggings', lower(RISES.high, 1.0, { lowBand: HIGH_RISE_BANDS })],
  ['leggingsLow', 'Low-rise leggings', 'Leggings', lower(RISES.low, 1.0, { lowBand: LOW_RISE_BANDS })],
  ['leggingsFull', 'Over-belly leggings', 'Leggings', lower(RISES.overBelly, 1.0)],
  // (its edging half as deep as a waistband's: Joshua, 2026-11-15, of it pictured in black from under her belly: "How
  // wide is the edging? Make it half as thick... Looks too wide, or better yet, make it adjustable once it's working
  // properly" -- 3 cm it was, 1.5 it is; GAME TUNING)
  // (its waistband follows her belly's size: `UNDER_BELLY_FOLLOW`, 2026-11-23)
  ['leggingsUnder', 'Under-belly leggings', 'Leggings', lower(RISES.underBelly, 1.0, { lowBand: UNDER_BELLY_BANDS, lowBowl: UNDER_BELLY_BOWL, follow: followAsSet('leggingsUnder') })],
  // (his 05: a high rise, its legs' ends on her calves' fullest. It was the over-belly rise to 0.78 of her leg until
  // 2026-11-15; MEASURED off his sheet, 0.70 of the way from his figure's crotch to her ankle, which is 0.72 of her
  // leg's line. A look saved before keeps the numbers it was saved with)
  ['leggingsCapri', 'Capri leggings', 'Leggings', lower(RISES.high, 0.72, { lowBand: HIGH_RISE_BANDS })],
  // THE OTHER FOUR, LEVEL AT HER WAIST AS HIS SHEET'S ARE (Joshua, 2026-11-15, asked with a picture of the mid-thigh
  // shorts on the base model beside his bike shorts -- "Level, like your sheet"): his high rise. Until then the knee
  // leggings and the knee shorts had the over-belly rise and the short and the mid-thigh shorts the under-belly's, a
  // front cut for a bump: on her at 0% a V down to her pubic bone. The leggings wear the leggings' hand-deep band;
  // the shorts a plain waistband (`bottomCut.LOW_BANDS`), which is what tells the mid-thigh shorts from his bike
  // shorts now that both are level (the bike shorts end 2.3 cm higher and wear the deep band his sheet draws). The
  // WAISTBAND slider still lowers a front for a bump. A look saved before keeps the heights it was saved with.
  ['leggingsKnee', 'Knee-length leggings', 'Leggings', lower(RISES.high, 0.5, { lowBand: HIGH_RISE_BANDS })],
  ['shortsAthletic', 'Short shorts', 'Shorts', lower(RISES.high, 0.12, { lowBand: SHORTS_BANDS })],
  ['shortsMid', 'Mid-thigh shorts', 'Shorts', lower(RISES.high, 0.26, { lowBand: SHORTS_BANDS })],
  // (his 06: a high rise, its legs' ends a third of the way from her crotch to her knee -- 0.23 of her leg's line. It
  // was the under-belly rise to 0.36 until 2026-11-15)
  ['shortsBike', 'Bike shorts', 'Shorts', lower(RISES.high, 0.23, { lowBand: BIKE_BANDS })],
  ['shortsKnee', 'Knee-length shorts', 'Shorts', lower(RISES.high, 0.44, { lowBand: SHORTS_BANDS })],
  // HIS UNDERWEAR (Joshua, 2026-11-20: "start on some clothing options for the male model"; the order he passed:
  // underwear first, so he never loads bare): drawn bottoms as the shorts are, low on his hips (`MALE_RISE`), a deep
  // elastic waistband and a narrow hem. Trunks end under the fold of his seat, boxer briefs a third of the way to his
  // knee. (True briefs, cut up over his hips, are not a ring round his leg: MEASURED 2026-11-20 at 0.04 of his leg the
  // lower half of his seat was bare. They want a drawn leg opening, as her bikini bottom has)
  // HIS TRUE BRIEFS (Joshua, 2026-11-30: "work on the male model/clothing"; a ring round his leg at 0.04 of it left the
  // lower half of his seat bare): a leg opening shaped round his thigh (`legOpen`, `bottomCut.legOpenOf`) -- high at the
  // outside of his hip, along the crease of his groin in front, at his crotch inside, under his seat behind
  ['briefsMale', 'Briefs', 'Shorts', lower(MALE_RISE, BRIEF_OPEN.end, { lowBand: BRIEF_BANDS, legOpen: BRIEF_OPEN.open })],
  ['trunks', 'Trunks', 'Shorts', lower(MALE_RISE, 0.105, { lowBand: BRIEF_BANDS })],
  ['boxerBriefs', 'Boxer briefs', 'Shorts', lower(MALE_RISE, 0.17, { lowBand: BRIEF_BANDS })],
  // ...and over them, at the same rise: athletic shorts a hand over his knee, and compression tights to his ankle
  ['shortsMale', 'Athletic shorts', 'Shorts', lower(MALE_RISE, 0.32, { lowBand: MALE_SHORTS_BANDS })],
  ['tightsMale', 'Compression tights', 'Leggings', lower(MALE_RISE, 1.0, { lowBand: BRIEF_BANDS })],
  // (his 06: a scoop between wide straps, armholes cut in, a scoop behind a little higher; drawn, `TOP_OUTLINES.tank`.
  // Its old numbers stay: a look saved before names them, and what draws it now is its kind)
  ['tank', 'Tank top', 'Shirts', upper(LINES.hemHip, LINES.hemHip, OUTLINE_NECK.tank, -1, { strapIn: 1.0, strap: 0.55, neckBack: 0.9, armhole: LINES.armhole, length: DEFAULT_SHIRT_LENGTH, top: 'tank' })],
  // (his 13: thin straps, a top edge nearly straight across above her bust, the same height behind, armholes low)
  ['camisole', 'Camisole', 'Shirts', upper(LINES.hemHip, LINES.hemHip, OUTLINE_NECK.camisole, -1, { ...SHIRT, top: 'camisole' })],
  // (his 11: sleeveless, armholes cut in to leave her shoulders' points bare, a collar standing 3 cm up her neck)
  ['mockNeck', 'Mock-neck top', 'Shirts', upper(LINES.hemHip, LINES.hemHip, 1, -1, { ...SHIRT, neckFront: null, top: 'mockNeck' })],
  // (his 14: a crew tee, short sleeves, a level hem cropped above her navel)
  // (its hem follows her belly: `BELLY_FOLLOW`, 2026-11-23)
  ['cropTee', 'Boxy crop tee', 'Shirts', upper(LINES.hemCropTee, LINES.hemCropTee, DRAWN_NECK.crew, 0.28, { top: 'cropTee', follow: followAsSet('cropTee') })],
  // THE DRAWN TOPS (`topCut.ts`; Joshua, 2026-11-14, from his sheet of sixteen tops): shirts with a level hem and no
  // straps. Their neck opening is a drawn curve, their sleeves' ends and hem flat cuts, each with its band
  ['sleeveless', 'Sleeveless shirt', 'Shirts', upper(LINES.hemHip, LINES.hemHip, DRAWN_NECK.crew, 0.07, SHIRT)],
  ['teeShort', 'Short-sleeve T-shirt', 'Shirts', upper(LINES.hemHip, LINES.hemHip, DRAWN_NECK.crew, 0.32, SHIRT)],
  // U- and V-neck tees (Joshua, 2026-10-22): the dip goes down toward her breasts, and the cleavage bridge follows it
  ['teeU', 'U-neck T-shirt', 'Shirts', upper(LINES.hemHip, LINES.hemHip, DRAWN_NECK.u, 0.32, { ...SHIRT, neckStyle: 'u' })],
  ['teeV', 'V-neck T-shirt', 'Shirts', upper(LINES.hemHip, LINES.hemHip, DRAWN_NECK.v, 0.32, { ...SHIRT, neckStyle: 'v' })],
  // (his 04: wide on her shoulders and round; his 12: straight down from her shoulders to a level edge)
  ['teeScoop', 'Scoop-neck T-shirt', 'Shirts', upper(LINES.hemHip, LINES.hemHip, DRAWN_NECK.scoop, 0.32, { ...SHIRT, neckStyle: 'scoop' })],
  ['teeSquare', 'Square-neck T-shirt', 'Shirts', upper(LINES.hemHip, LINES.hemHip, DRAWN_NECK.square, 0.2, { ...SHIRT, neckStyle: 'square' })],
  // (his 02, a ringer: a collar and sleeve bands and no band at its hem -- what makes it a ringer is their colour, its
  // fabric's EDGING: the room's own ringer wears navy on cream, `sarahLabTool.ts`)
  ['teeRinger', 'Ringer T-shirt', 'Shirts', upper(LINES.hemHip, LINES.hemHip, DRAWN_NECK.crew, 0.32, { ...SHIRT, band: RINGER_BANDS })],
  ['teeThreeQuarter', '3/4-sleeve T-shirt', 'Shirts', upper(LINES.hemHip, LINES.hemHip, DRAWN_NECK.crew, 0.72, SHIRT)],
  // (his 05: a long sleeve ends in a ribbed cuff)
  ['teeLong', 'Long-sleeve shirt', 'Shirts', upper(LINES.hemHip, LINES.hemHip, DRAWN_NECK.crew, 1.0, { ...SHIRT, band: LONG_SLEEVE_BANDS })],
  // THE TOPS WITH SOMETHING DRAWN ON THEM (`topDetails.ts`; his sheet's 08, 09, 10, 15 and 16): each its style's own
  // cut and what is drawn on its cloth. A raglan's sleeves, shoulders and neckband are its EDGING colour's (with none
  // picked, its own fabric a shade darker); a collar and a placket are its own fabric, raised
  ['teeRaglan', 'Raglan T-shirt', 'Shirts', detailed('raglan')],
  ['henley', 'Henley', 'Shirts', detailed('henley')],
  ['polo', 'Polo shirt', 'Shirts', detailed('polo')],
  ['wrap', 'Wrap top', 'Shirts', detailed('wrap')],
  ['buttonUp', 'Button-up shirt', 'Shirts', detailed('buttonUp')],
  // THE CROP TOP AND THE MATERNITY TEE, DRAWN (Joshua, 2026-11-23, of their ragged painted edges: "For the cropped top,
  // it's jagged for some reason. (Fix)"; "Fix the Maternity T-Shirt… found out it had bad edges as well"): a tee whose
  // hem is its own, as the boxy crop tee's is (`topCut` 'cropTee': level on her as she is shaped, no drape under it),
  // its neck opening, sleeves and hem drawn. Each keeps the neck it was painted with: the crop top's a scoop (a crew
  // under 0.94 was a scoop painted, `isScoop`), the maternity tee's a wide, shallow one straight across her chest -- a
  // square neck at its depth. The maternity tee's hem follows her belly (`BELLY_FOLLOW`).
  ['crop', 'Crop top', 'Shirts', upper(LINES.hemCrop, LINES.hemCrop - 0.04, LINES.neckScoop, 0.25, { top: 'cropTee', neckStyle: 'scoop' })],
  ['maternity', 'Maternity T-shirt', 'Shirts', upper(LINES.hemMaternity, LINES.hemHip + 0.06, LINES.neckCrew, 0.32, { top: 'cropTee', neckStyle: 'square', follow: followAsSet('maternity') })],
  // (his 07: a scoop between wide straps, a racerback, a wide band under her bust; drawn, `TOP_OUTLINES.sportsBra`)
  ['sportsBra', 'Sports bra', 'Bras & bands', upper(LINES.hemSportsBra, LINES.bandBack, OUTLINE_NECK.sportsBra, -1, { strapIn: 0.85, strap: 0.65, neckBack: 0.86, armhole: LINES.armhole - 0.02, band: SPORTS_BRA_BANDS, top: 'sportsBra' }), 'sportsBra'],
  // (strapless, its top edge one line round her and its hem its own, both drawn: `topCut.BANDEAU`, 2026-11-23)
  ['bandeau', 'Bandeau', 'Bras & bands', upper(LINES.underbust, LINES.bandBack, LINES.neckCrew, -1, { topFront: LINES.bandeauTop, topSide: LINES.bandeauSide, topBack: LINES.bandTopBack, top: 'bandeau' })],
  // (the catsuit: its neck and its sleeves drawn, its legs ending in a drawn ring at her ankles -- `topCut.isCatsuit`)
  ['bodysuitFull', 'Full bodysuit', 'Other', { ...upper(-1, -1, DRAWN_NECK.crew, 1.0), ...FULL, legEnd: 1.0, top: 'catsuit' }],
  // (and with a chest cutout, a diamond at the top of her cleavage: `topCut.CHEST_CUTOUT`)
  ['catsuitCutout', 'Catsuit, chest cutout', 'Other', { ...upper(-1, -1, DRAWN_NECK.crew, 1.0), ...FULL, legEnd: 1.0, top: 'catsuit', cutout: CHEST_CUTOUT.default }],
  // a leotard cut high, front and back (`ONE_PIECE_CUT`)
  ['bodysuit', 'Long-sleeve leotard', 'Other', { ...upper(-1, -1, LINES.neckCrew, 1.0), ...FULL, legEnd: 0.4, legCut: ONE_PIECE_CUT }],
  // a one-piece swimsuit's bottom is cut the leotard's way, a strip between her legs and the openings over her hips
  // (Joshua, 2026-10-23: "the swimsuit has no bottom covering the crotch and underside like the Leotard"): cut straight
  // across the tops of her thighs instead, it left her crotch bare
  // (its top is DRAWN as the tank's is since 2026-11-16 -- its straps, its scoop and its armholes, `top` -- and its
  // leg openings are its field's: `topCut.isOnePiece`)
  ['swimsuit', 'One-piece swimsuit', 'Other', { ...upper(-1, -1, LINES.neckScoop, -1, { strapIn: 0.98, strap: 0.47, neckBack: 0.86, armhole: LINES.armhole, top: 'tank' }), ...FULL, legEnd: 0.4, legCut: ONE_PIECE_CUT }, 'swimsuit'],
  // her Meshy bikini bottom, painted to the modelled brief's own outline (`outline`)
  ['bikiniBottom', 'Bikini bottom', 'Other', lower(NO_RISE, 0, { outline: 'bikiniBottom' })],
  // her athletic bikini bottom, designed on her skin from Joshua's reference: its fill, and its edging under it
  ['athleticBottom', 'Athletic bikini bottom', 'Shorts', lower(NO_RISE, 0, { outline: 'athleticBottom', outlineLine: 'fill' })],
  ['athleticBottomEdge', 'Athletic bikini bottom edging', 'Shorts', lower(NO_RISE, 0, { outline: 'athleticBottom', outlineLine: 'edge' })],
  ['stockings', 'Thigh-high stockings', 'Other', lower(NO_RISE, 1.0, { legStart: 0.22, feet: true, lowBand: STOCKING_BANDS })],
  ['socksKnee', 'Knee-high socks', 'Other', lower(NO_RISE, 1.0, { legStart: 0.58, feet: true, lowBand: KNEE_SOCK_BANDS })],
  ['socks', 'Crew socks', 'Other', lower(NO_RISE, 1.0, { legStart: 0.86, feet: true, lowBand: CREW_SOCK_BANDS })],
] as const).map(([id, name, group, params, construction]: readonly [string, string, CoverageTemplate['group'], CoverageParams, CoverageTemplate['construction']?]) =>
  Object.freeze({ id, name, group, params: Object.freeze(params), ...(construction ? { construction } : {}) })));

/**
 * A SET: a modelled garment and the painted pieces that are its other half (Joshua, 2026-11-12, of her bikini: "match
 * up the bikini top and bottom together... just have them matching by default (sync)"). By the garment's material
 * name: `fabric`, the template of the painted piece that wears the garment's fabric, and `edging`, the template of the
 * one that wears its edging's. The editor keeps them in one fabric while its TOP + BOTTOM MATCH is on (`fabricPanel.ts`).
 */
export const GARMENT_SETS: Readonly<Record<string, { readonly fabric: string; readonly edging: string }>> = Object.freeze({
  bikini: Object.freeze({ fabric: 'athleticBottom', edging: 'athleticBottomEdge' }),
});

/**
 * WHAT KIND OF PIECE a template makes (Joshua, 2026-10-22: "Select TOP or BOTTOM directly"): the editor names a paint
 * layer by it, so the default outfit's tee reads TOP and its leggings BOTTOM, and offers the styles of the same kind
 * first. Legwear (stockings, socks) is its own kind: it goes under shorts or a skirt, not instead of them.
 */
export type PieceKind = 'top' | 'bottom' | 'onePiece' | 'legwear';
export const PIECE_KIND_NAMES: Readonly<Record<PieceKind, string>> = Object.freeze({ top: 'TOP', bottom: 'BOTTOM', onePiece: 'ONE-PIECE', legwear: 'LEGWEAR' });
export function pieceKind(templateId: string): PieceKind | null {
  const t = COVERAGE_TEMPLATES.find((x) => x.id === templateId);
  if (!t) return null;
  if (t.group === 'Leggings' || t.group === 'Shorts') return 'bottom';
  if (t.group === 'Shirts' || t.group === 'Bras & bands') return 'top';
  return t.params.feet ? 'legwear' : 'onePiece';
}

/** GAME TUNING: how narrow and how deep a waistband's band may be set (centimetres), and its depth where a template says none (bottomCut's `LOW_BANDS.waist`). */
export const BAND_DIAL = Object.freeze({ min: 0.5, max: 12, unset: 3,
  /** A HOOP's (an under-belly waistband's: `lowBowl`) is held to this: the depth he passed, so its slider only narrows
   * it. MEASURED in the room 2026-11-16 on the light skin at 0, 100, 150 and 200%: to 1.5 cm its band is whole; at 2 a
   * tooth in it at her front's middle at 0% and a few specks under her belly at 150%; at 2.5 and more its inner edge
   * breaks up in the fold under her belly. Its cause is not looked for yet. */
  hoopMax: 1.5 });
/** The sliders a template offers, and the parameter each moves. */
export interface CoverageDial { readonly id: 'rise' | 'riseBack' | 'band' | 'legCut' | 'legEnd' | 'legStart' | 'legSlant' | 'armOpening' | 'strapWidth' | 'strapRound' | 'strapDown' | 'hem' | 'length' | 'neck' | 'neckline' | 'neckWidth' | 'cutoutWidth' | 'cutoutHeight' | 'cutoutDrop' | 'sleeve'; readonly name: string; readonly min: number; readonly max: number }
export const COVERAGE_DIALS: readonly CoverageDial[] = Object.freeze([
  { id: 'rise', name: 'WAISTBAND (FRONT)', min: -0.2, max: 0.7 },
  { id: 'riseBack', name: 'HIPS & BACK RISE', min: 0, max: 0.6 },
  // (a drawn bottom's waistband's band, in CENTIMETRES on her: Joshua, 2026-11-15, of the under-belly edging -- "make it
  // half as thick… or better yet, make it adjustable once it's working properly")
  { id: 'band', name: 'EDGING WIDTH (CM)', min: BAND_DIAL.min, max: BAND_DIAL.max },
  { id: 'legStart', name: 'LEG TOP', min: 0, max: 0.95 },
  // (legwear's top slanted round the thigh, the outside highest: `bottomCut.LEG_SLANT`)
  { id: 'legSlant', name: 'SLANT · OUTSIDE HIGHER', min: 0, max: 1 },
  { id: 'legEnd', name: 'LEG LENGTH', min: 0, max: 1 },
  { id: 'legCut', name: 'LEG CUT HEIGHT', min: -0.2, max: 0.35 },
  { id: 'hem', name: 'HEM / BELLY', min: -0.3, max: 0.75 },
  { id: 'length', name: 'SHIRT LENGTH', min: 0, max: PAINTED_SHIRT_LONGEST },
  { id: 'neck', name: 'NECKLINE / TOP EDGE', min: 0.7, max: 1 },
  // (a one-piece's and the catsuit's: from a low U or V up past the base of her neck to a turtleneck, `NECK_RANGE`)
  { id: 'neckline', name: 'NECKLINE · LOW → TURTLENECK', min: NECK_RANGE.low, max: NECK_RANGE.dial },
  { id: 'neckWidth', name: 'NECK WIDTH', min: NECK_RANGE.width[0], max: NECK_RANGE.width[1] },
  // (a chest cutout's, in CENTIMETRES on her: `topCut.CHEST_CUTOUT`)
  { id: 'cutoutWidth', name: 'CUTOUT WIDTH (CM)', min: CHEST_CUTOUT.range.width[0] * 100, max: CHEST_CUTOUT.range.width[1] * 100 },
  { id: 'cutoutHeight', name: 'CUTOUT HEIGHT (CM)', min: CHEST_CUTOUT.range.height[0] * 100, max: CHEST_CUTOUT.range.height[1] * 100 },
  { id: 'cutoutDrop', name: 'CUTOUT DROP (CM UNDER HER NECK)', min: CHEST_CUTOUT.range.drop[0] * 100, max: CHEST_CUTOUT.range.drop[1] * 100 },
  { id: 'sleeve', name: 'SLEEVE', min: -0.05, max: 1 },
  // (a drawn tee's armhole with its SLEEVE at its least: `topCut.TEE_ARMHOLE`)
  { id: 'armOpening', name: 'ARMHOLE · NO SLEEVE', min: 0, max: 1 },
  // (a crop top's side straps, in CENTIMETRES and DEGREES on her: `topCut.SIDE_STRAPS`)
  { id: 'strapWidth', name: 'SIDE STRAPS · WIDTH (CM)', min: 0, max: SIDE_STRAPS.most * 100 },
  { id: 'strapRound', name: 'SIDE STRAPS · ROUND HER (°)', min: SIDE_STRAPS.roundRange[0], max: SIDE_STRAPS.roundRange[1] },
  { id: 'strapDown', name: 'SIDE STRAPS · DOWN TO (CM OVER HER HIPS)', min: SIDE_STRAPS.downRange[0] * 100, max: SIDE_STRAPS.downRange[1] * 100 },
].map((d) => Object.freeze(d)) as CoverageDial[]);

/**
 * BREEZY'S UNFINISHED PIECES, OFF ON THE SITE (Joshua, 2026-12-08: "hold off on doing clothing, let me have the GDM agent do
 * it instead"; handed over unfinished on claude-work, CLAUDE.md "Breezy"): a sleeveless tee's ARMHOLE (`topCut.TEE_ARMHOLE`),
 * a crop top's SIDE STRAPS (`topCut.SIDE_STRAPS`) and legwear's top SLANTED (`bottomCut.LEG_SLANT`) are drawn and offered in
 * the work preview alone (`__CCBS_PREVIEW__`, as `GAME_PARKED_ON` is); on the site a tee at its least SLEEVE is as v0.9.93
 * had it, and none of the three is a dial. Mutable for a test alone.
 */
export const BREEZY_WIP = { on: typeof __CCBS_PREVIEW__ !== 'undefined' && __CCBS_PREVIEW__ };

/** Which dials a set of parameters uses. */
export function dialsFor(p: CoverageParams): CoverageDial['id'][] {
  const out: CoverageDial['id'][] = [];
  if (p.riseFront !== null && p.riseFront > -5 && p.riseFront < 1) out.push('rise', 'riseBack');
  // (its band's depth where its edges are drawn: `bottomCut.isDrawnBottom`)
  if (p.riseFront !== null && p.riseFront > -5 && p.riseFront < 1 && p.hemFront === null && p.neckFront === null && !p.legCut && !p.outline) out.push('band');
  if (p.riseFront !== null && p.legStart > 0) out.push('legStart', ...(BREEZY_WIP.on ? ['legSlant'] as const : []));
  // (a one-piece's leg openings are DRAWN, her bikini bottom's own two: no height to move until his line can be -- `isOnePiece`)
  if (p.legCut) { if (!isOnePiece(p)) out.push('legCut'); } else if (p.riseFront !== null) out.push('legEnd');
  // (a shirt's length is a dial only while a painted shirt has any length to choose from: PAINTED_SHIRT_LONGEST)
  if (p.length !== null) { if (PAINTED_SHIRT_LONGEST > 0) out.push('length'); }
  else if (p.hemFront !== null && p.hemFront > -1) out.push('hem');
  if (p.neckFront !== null) out.push(...(takesTurtleneck(p) ? ['neckline', 'neckWidth'] as const : ['neck'] as const));
  if (takesTurtleneck(p) && p.cutout) out.push('cutoutWidth', 'cutoutHeight', 'cutoutDrop');
  // (a top of an outline is sleeveless: its armholes are its own)
  if (p.hemFront !== null && !(p.top && (p.top in TOP_OUTLINES || p.top === 'bandeau'))) out.push('sleeve');
  // (and its armhole, for when its sleeve is at its least: a drawn tee's, `topCut.TEE_ARMHOLE`)
  if (BREEZY_WIP.on && p.hemFront !== null && takesTurtleneck(p) && !hasNoHem(p)) out.push('armOpening');
  // (a crop top's side straps, down from its own hem: `topCut.SIDE_STRAPS`)
  if (BREEZY_WIP.on && takesStraps(p)) out.push('strapWidth', 'strapRound', 'strapDown');
  return out;
}

/** One dial's value in a set of parameters, and the parameters with it moved (front and back keep their offset). */
export function dialValue(p: CoverageParams, dial: CoverageDial['id']): number {
  switch (dial) {
    case 'rise': return p.riseFront ?? 0;
    case 'riseBack': return p.riseBack ?? 0;
    case 'band': return (p.lowBand?.waist ?? BAND_DIAL.unset / 100) * 100;
    case 'legStart': return p.legStart;
    case 'legSlant': return p.legSlant ?? 0;
    case 'legEnd': return p.legEnd;
    case 'legCut': return p.legCut?.side ?? 0;
    case 'hem': return p.hemFront ?? 0;
    case 'length': return p.length ?? 0;
    case 'neck': return p.topFront ?? p.neckFront ?? 1;
    case 'neckline': return p.neckFront ?? 1;
    case 'neckWidth': return p.neckWide ?? 1;
    case 'cutoutWidth': return (p.cutout?.width ?? CHEST_CUTOUT.default.width) * 100;
    case 'cutoutHeight': return (p.cutout?.height ?? CHEST_CUTOUT.default.height) * 100;
    case 'cutoutDrop': return (p.cutout?.drop ?? CHEST_CUTOUT.default.drop) * 100;
    case 'sleeve': return p.sleeve;
    case 'armOpening': return armholeSize(p.armOpening);
    case 'strapWidth': return (p.straps?.width ?? 0) * 100;
    case 'strapRound': return p.straps?.round ?? SIDE_STRAPS.round;
    case 'strapDown': return (p.straps?.down ?? SIDE_STRAPS.down) * 100;
  }
}
export function withDial(p: CoverageParams, dial: CoverageDial['id'], value: number): CoverageParams {
  switch (dial) {
    // the front waistband moves on its own (above or below the bump); the hips and back move together
    case 'rise': return { ...p, riseFront: value };
    case 'riseBack': return { ...p, riseBack: value, riseSide: sideOf(p) + value - (p.riseBack ?? value) };
    case 'band': return { ...p, lowBand: { ...(p.lowBand ?? {}), waist: Math.min(p.lowBowl ? BAND_DIAL.hoopMax : BAND_DIAL.max, Math.max(BAND_DIAL.min, value)) / 100 } };
    case 'legStart': return { ...p, legStart: Math.min(value, p.legEnd) };
    case 'legSlant': return { ...p, legSlant: Math.min(1, Math.max(0, value)) };
    case 'legEnd': return { ...p, legEnd: Math.max(value, p.legStart) };
    case 'legCut': return p.legCut ? { ...p, legCut: { ...p.legCut, side: value } } : p;
    case 'hem': return { ...p, hemFront: value, hemBack: (p.hemBack ?? value) + value - (p.hemFront ?? value) };
    case 'length': return { ...p, length: paintedShirtLength(value) };
    // a bandeau's top edge, front and back together; otherwise the neckline's depth
    case 'neck': return p.topFront !== null ? { ...p, topFront: value, topBack: (p.topBack ?? value) + value - p.topFront } : { ...p, neckFront: value };
    case 'neckline': return { ...p, neckFront: value };
    case 'neckWidth': return { ...p, neckWide: value };
    case 'cutoutWidth': return p.cutout ? { ...p, cutout: { ...p.cutout, width: value / 100 } } : p;
    case 'cutoutHeight': return p.cutout ? { ...p, cutout: { ...p.cutout, height: value / 100 } } : p;
    case 'cutoutDrop': return p.cutout ? { ...p, cutout: { ...p.cutout, drop: value / 100 } } : p;
    case 'sleeve': return { ...p, sleeve: value };
    case 'armOpening': return { ...p, armOpening: armholeSize(value) };
    case 'strapWidth': return { ...p, straps: { ...strapsOf(p), width: Math.min(SIDE_STRAPS.most, Math.max(0, value / 100)) } };
    case 'strapRound': return { ...p, straps: { ...strapsOf(p), round: Math.min(SIDE_STRAPS.roundRange[1], Math.max(SIDE_STRAPS.roundRange[0], value)) } };
    case 'strapDown': return { ...p, straps: { ...strapsOf(p), down: Math.min(SIDE_STRAPS.downRange[1], Math.max(SIDE_STRAPS.downRange[0], value / 100)) } };
  }
}
/** Whether a top takes side straps (`topCut.SIDE_STRAPS`): a crop top -- a tee whose hem is its own, above a shirt's LENGTH. */
export const takesStraps = (p: CoverageParams): boolean => p.top === 'cropTee' && p.hemFront !== null && p.length === null;
/** A top's side straps as its sliders have them, its width 0 (none) until WIDTH is moved. */
const strapsOf = (p: CoverageParams): StrapParams => ({ width: p.straps?.width ?? 0, round: p.straps?.round ?? SIDE_STRAPS.round, down: p.straps?.down ?? SIDE_STRAPS.down });

/** A dial's value held to its slider's range. */
const onDial = (dial: CoverageDial['id'], v: number): number => { const d = COVERAGE_DIALS.find((x) => x.id === dial)!; return Math.min(d.max, Math.max(d.min, v)); };
/** The dials of a template that can follow her belly (`BELLY_FOLLOW`), none for any other. */
export const followDials = (templateId: string): readonly FollowDial[] => Object.keys(BELLY_FOLLOW[templateId] ?? {}) as FollowDial[];
/** Whether a template can follow her belly. */
export const canFollow = (templateId: string): boolean => followDials(templateId).length > 0;
/** His settings of a template's following dials at a belly's size (%). */
export function followedValues(templateId: string, bellyPct: number): Partial<Record<FollowDial, number>> {
  const t = BELLY_FOLLOW[templateId] ?? {}, out: Partial<Record<FollowDial, number>> = {};
  for (const d of followDials(templateId)) out[d] = readFollow(t[d]!, bellyPct);
  return out;
}
/**
 * A template that FOLLOWS HER BELLY (`CoverageParams.follow`) laid at a belly's size (%): his settings there and what its
 * sliders moved them by on top, each held to its slider's range (a waistband's sides move with its back, as HIPS & BACK
 * RISE moves them: `withDial`). One that does not follow is as it is.
 */
export function followedAt(templateId: string, p: CoverageParams, bellyPct: number): CoverageParams {
  if (!p.follow) return p;
  const at = followedValues(templateId, bellyPct);
  let q = p;
  for (const d of followDials(templateId)) q = withDial(q, d, onDial(d, at[d]! + movedBy(p.follow, d)));
  return q;
}
/**
 * A slider moved on a template that follows her belly: it is there, and what it is moved by on top of his settings is
 * kept for every other size of her belly. Any other dial, or a template that does not follow, as `withDial`.
 */
export function withDialAt(templateId: string, p: CoverageParams, dial: CoverageDial['id'], value: number, bellyPct: number): CoverageParams {
  const q = withDial(p, dial, value), dials = followDials(templateId);
  if (!p.follow || !(dials as readonly string[]).includes(dial)) return q;
  const at = followedValues(templateId, bellyPct), moved: Partial<Record<FollowDial, number>> = {};
  for (const d of dials) moved[d] = d === dial ? value - at[d]! : movedBy(p.follow, d);
  return { ...q, follow: moved };
}
/** FOLLOWS BELLY switched on (his settings as they are, nothing moved on top) or off (it stays where it is). */
export function withFollow(templateId: string, p: CoverageParams, on: boolean, bellyPct: number): CoverageParams {
  return on && canFollow(templateId) ? followedAt(templateId, { ...p, follow: followAsSet(templateId) }, bellyPct) : { ...p, follow: null };
}

/**
 * How soft a template's edge is, in trunk or limb fractions (about two centimetres on her). Wider than her triangles,
 * so the edge is a smooth line across them rather than a staircase along them (Joshua, 2026-10-20: "a few spots where
 * its jagged and not smooth").
 */
export const EDGE = 0.035;
/**
 * A STRAIGHT ramp, not an eased one (Joshua, 2026-10-22: "add defined cloth edges... not like a solid line boundary of
 * the clothing, but something fussy and has streaks at the ends"). The material draws the edge crisp where the paint
 * crosses one half (`fabricMaterial.ts`), and the paint between vertices is a straight blend of theirs: with a straight
 * ramp that half-way line is exactly the line the template asks for, across every triangle; an eased ramp bends it
 * toward the triangles' own edges, which is the saw-tooth that showed along her neckline and sleeve ends.
 */
const soft = (x: number) => (x <= -EDGE ? 0 : x >= EDGE ? 1 : (x + EDGE) / (2 * EDGE));
/**
 * A sleeve's end has a wider ramp (in arm lengths, about 4 cm either side of the line on her). Her upper arm's skin has
 * long thin triangles along its seam, three to four centimetres from end to end; a ramp narrower than one of them has
 * already reached 1 at one end, so the half-way line inside it bends toward that corner and the sleeve's end showed small
 * notches (Joshua, 2026-10-22: "the sleeve has a small tear in it"). The edge itself is still drawn crisp, at the line.
 */
export const SLEEVE_EDGE = 0.08;
/**
 * GAME TUNING: a traced outline's ramp, metres either side of the line on her (wider than her triangles at the hips, 6
 * to 15 mm, so the half-way line is the outline across them, not their own edges -- as EDGE).
 */
export const OUTLINE_EDGE_M = 0.015;
const softSleeve = (x: number) => Math.max(0, Math.min(1, (x + SLEEVE_EDGE) / (2 * SLEEVE_EDGE)));
/**
 * A front opening's edge (a U, a V, a scoop) has a wide ramp too, in trunk heights (about 4 cm either side on her):
 * the skin of her upper chest is in triangles several centimetres across, and with a narrower ramp a whole triangle
 * is past it at both ends, so the half-way line ran along the triangles' own edges in kinks (Joshua, 2026-10-23,
 * marked on her: "smooth the shape of the neckline"). The edge itself is drawn crisp, on the line.
 */
const OPENING_EDGE = 0.08;
const softOpening = (x: number) => Math.max(0, Math.min(1, (x + OPENING_EDGE) / (2 * OPENING_EDGE)));
/** The same edge across her shoulders, in neck radii (one is about 8 cm on her, so this edge is about 1.4 cm either side). */
const softSideways = (x: number) => soft(x * 0.2);

/** Never under a body garment: her head, hands and (unless the garment has feet) feet. Everything else on her trunk
 * and legs can be -- a hip's side is covered whichever region its skin falls in. */
const NEVER = new Set(['face', 'scalp', 'handL', 'handR']);
/** A line that is one height at her front and another at her back, carried smoothly round her sides. */
const blend = (front: number, back: number, around: number) => back + (front - back) * around;
const ease = (u: number) => u * u * (3 - 2 * u);
const smooth01 = (u: number) => ease(Math.max(0, Math.min(1, u)));
/** The waistband's height at her sides (halfway between front and back when a template does not say). */
const sideOf = (p: CoverageParams): number => p.riseSide ?? ((p.riseFront ?? 0) + (p.riseBack ?? p.riseFront ?? 0)) / 2;
/**
 * A line round her with a height at the middle of her front, one at her sides and one at the middle of her back,
 * eased between so it is level where it crosses each and has no corner anywhere. `frontReach` and `backReach` say
 * where (on `around`: 1 the front's middle, 0.5 the sides, 0 the back's middle) the line has finished turning from
 * the side height to the front or back height: 1 and 0.5 turn gradually across the whole way, as a plain waistband
 * does; 0.8 holds an under-belly band low across the bump; a small `backReach` keeps a leotard's back high until it
 * plunges at the middle.
 */
export function aroundLine(front: number, side: number, back: number, frontReach: number, backReach: number, around: number): number {
  const fr = Math.max(0.55, Math.min(1, frontReach)), br = Math.max(0.05, Math.min(0.5, backReach));
  return around >= 0.5
    ? side + (front - side) * ease(Math.min(1, (around - 0.5) / (fr - 0.5)))
    : back + (side - back) * ease(Math.min(1, around / br));
}
/**
 * A waistband round her (on the trunk): one sweep through its height at her front's middle, at her sides and at her
 * back's middle -- the line the shader draws a drawn bottom's waistband on (`bottomCut.waistLine`, which says why it
 * is not `aroundLine`'s any more), so her paint per vertex and what is drawn agree.
 */
export function waistline(p: CoverageParams, around: number): number {
  const front = p.riseFront ?? 0;
  return waistLine([front, sideOf(p), p.riseBack ?? front, p.lowBowl ?? 0], around).height;
}
/**
 * How far INSIDE a rounded corner a point is, in trunk heights: the corner is the quarter-plane u > 0, v > 0 with its
 * point rounded off at radius r. Positive inside, negative outside.
 */
export function insideCorner(u: number, v: number, r: number): number {
  if (u >= r && v >= r) return Math.min(u, v);
  return r - Math.hypot(Math.max(r - u, 0), Math.max(r - v, 0));
}

/**
 * A designed garment's field, as the room lays it: its picture (`path`), its block (`dims` cells, slices `cols` across
 * the picture), and what turns a place on her skin in her mesh's own units into the block's 0..1 (`scale`, `offset`).
 */
export interface DesignedField {
  readonly path: string;
  readonly dims: readonly [number, number, number];
  readonly cols: number;
  readonly scale: readonly [number, number, number];
  readonly offset: readonly [number, number, number];
  /** the block's corners in her mesh's own units, and how many of those units make a metre */
  readonly lo: readonly [number, number, number];
  readonly hi: readonly [number, number, number];
  readonly unitsPerMetre: number;
  /**
   * The pose the garment was designed in (`designPose.ts`: her legs apart): each of her vertices' carry from its rest
   * place to its place in that pose (three numbers a vertex, her mesh's own units; none for a vertex far from the
   * block), where the field is looked up for it. Null: the garment is designed on her rest skin.
   */
  readonly carry: Float32Array | null;
}

/**
 * A designed garment's FIELD (`athleticBottomStencil.ts`: the garment as a block of cells in space round her hips with
 * her legs apart, 0..1 for -range..+range metres from its outline, one half on it) and where this layer's line is on
 * that scale -- its edging's outer side or inner side. Null for any other template, or for a body it was not designed
 * on (`vertexCount`).
 */
export function designedField(p: Pick<CoverageParams, 'outline' | 'outlineLine'> & Partial<Pick<CoverageParams, 'legCut' | 'neckFront' | 'topFront'>>, vertexCount: number): { readonly field: DesignedField; readonly level: number; readonly open?: boolean } | null {
  // A ONE-PIECE'S LEG OPENINGS (`topCut.isOnePiece`): her athletic bottom's own two, with no waistband -- all of her
  // above them is the garment -- as a field in the bottom's block (`scripts/designAthleticBottom.mjs`), looked up by the
  // same numbers and the same legs-apart places. `open`: outside the block her trunk is the garment and her legs are not.
  if (isOnePiece(p) && vertexCount === ATHLETIC_BOTTOM.vertices) {
    return { field: onePieceField ?? (onePieceField = layField({ ...ATHLETIC_BOTTOM.field, path: ONE_PIECE_FIELD_PATH }, athleticBottomCarry())), level: 0.5, open: true };
  }
  if (p.outline !== 'athleticBottom' || vertexCount !== ATHLETIC_BOTTOM.vertices) return null;
  const f = ATHLETIC_BOTTOM.field, inset = p.outlineLine === 'edge' ? 0 : ATHLETIC_BOTTOM.band;
  return { field: athleticField ?? (athleticField = layField(f, athleticBottomCarry())), level: 0.5 + inset / (2 * f.range) };
}
let athleticField: DesignedField | null = null, onePieceField: DesignedField | null = null;
/** The one-piece's field (`scripts/designAthleticBottom.mjs` `OUT_ONE_PIECE_PNG`, under public/). */
export const ONE_PIECE_FIELD_PATH = 'models/paint/sarah-v2-one-piece-field.png';
/** A generated field's numbers (metres, her rest frame) as the room uses them (her mesh's own units, and 0..1 of its block). */
function layField(f: { readonly path: string; readonly dims: readonly [number, number, number]; readonly lo: readonly [number, number, number]; readonly voxel: number; readonly range: number; readonly cols: number; readonly toMetres: { readonly scale: number; readonly offset: readonly [number, number, number] } }, carry: Float32Array | null): DesignedField {
  const k = [0, 1, 2] as const, size = k.map((i) => f.dims[i] * f.voxel);
  // metres = units * s + o, and 0..1 = (metres - lo) / size
  return {
    path: f.path, dims: f.dims, cols: f.cols,
    scale: k.map((i) => f.toMetres.scale / size[i]) as unknown as [number, number, number],
    offset: k.map((i) => (f.toMetres.offset[i] - f.lo[i]) / size[i]) as unknown as [number, number, number],
    lo: k.map((i) => (f.lo[i] - f.toMetres.offset[i]) / f.toMetres.scale) as unknown as [number, number, number],
    hi: k.map((i) => (f.lo[i] + size[i] - f.toMetres.offset[i]) / f.toMetres.scale) as unknown as [number, number, number],
    unitsPerMetre: 1 / f.toMetres.scale,
    // (a carry is a difference of places: her mesh's units are metres over one scale, with no turn)
    carry: carry && Float32Array.from(carry, (c) => c / f.toMetres.scale),
  };
}

/**
 * A DRAWN top's cut on her (`topCut.ts`), for a template whose top is one (`isCutTop`): its neck opening by its style
 * and its NECKLINE slider, its sleeves' ends by its SLEEVE, its hem by its LENGTH. Its paint runs to the hem ITSELF: its
 * own edge is a level line drawn pixel by pixel, so under the drape's hem band (the edge there, lying 0.4 mm off her)
 * her skin is the shirt's all the way down, and where the band lies under her skin nothing under the shirt shows. (A
 * top painted per vertex stops 0.3 of an edge short, below: MEASURED 2026-11-14, a drawn tee stopping short as well,
 * her leggings showed in the 5.5 mm between at her side.) Null for any other template, or with no frame.
 */
export function templateCut(map: BodyMap, p: CoverageParams, frame: TopFrame | null): TopCut | null {
  if (!frame || !isCutTop(p)) return null;
  // (a top cut above her LENGTH's reach -- the crop tee, the sports bra -- has its hem where `hemFront` says)
  // (a one-piece has no hem: it ends at its leg openings, which are its field's. Its hem is put under the floor, a
  // number and not "none": the shader mixes a hem's distance with a sleeve's by which skin a pixel is, and no number
  // times nothing is no number -- MEASURED in the room, her arms drawn half covered)
  // (a shirt with a LENGTH has a stitched band at its hem unless it says otherwise -- the ringer's is none -- now its hem
  // is painted and not a drape's band: `PAINTED_SHIRT_DRAPE`)
  const q = p.length !== null && PAINTED_SHIRT_DRAPE === 'off' && p.band?.hem === undefined ? { ...p, band: { ...(p.band ?? {}), hem: SHIRT_HEM_BAND } } : p;
  // (Breezy's armhole and side straps: the work preview's alone, `BREEZY_WIP`)
  const r = BREEZY_WIP.on ? q : { ...q, straps: null, noArmhole: true };
  return topCut(topCutSpec(r, frame, hasNoHem(p) ? ONE_PIECE_HEM : p.length === null && p.hemFront !== null ? p.hemFront : shirtHem(map, p.length ?? 0)), frame);
}
/** A one-piece's "hem", on her trunk (0 her hip joints, 1 the base of her neck): under the floor. */
export const ONE_PIECE_HEM = -4;
/**
 * GAME TUNING: how much darker a band is drawn in its own fabric (a collar's rib, a turned hem: his sheet's read a
 * shade under the tee's).
 */
export const BAND_SHADE = 0.1;
/**
 * What a drawn top's layer is drawn by, beside its cut (`fabricMaterial.FabricLayer.cut`; her mesh's units): its bands'
 * widths -- along its neck opening's rim, its sleeves' ends and its hem -- and how much darker they are drawn in its own
 * fabric (`BAND_SHADE`), when they have no colour of their own.
 */
export function cutLayer(cut: TopCut): { readonly band: readonly [number, number, number]; readonly shade: number } {
  const b = cut.spec.bands;
  return { band: [b.neck, b.sleeve, b.hem], shade: BAND_SHADE };
}
/**
 * What is drawn ON a drawn top (`CoverageParams.detail`), laid on her for this cut -- its placket from the rim's lowest
 * point, its collar along the rim, its raglan seam to her underarm (`topDetails.topDetailSpec`); null for a top with
 * nothing drawn on it. It goes on the layer with its bands (`FabricLayer.cut.detail`).
 */
export function templateDetail(p: Pick<CoverageParams, 'detail'>, cut: TopCut): TopDetailSpec | null {
  const style = p.detail ? TOP_DETAIL_STYLES[p.detail] : null;
  return style ? topDetailSpec(style.detail, cut.spec, cut.frame) : null;
}
/**
 * A SAVED template's parameters as they are worn now: what the save says, and, for what it does not say -- a field its
 * template has gained since it was saved (a long sleeve's cuff: `band`) -- the template's own. So a look saved before a
 * template gained something wears it with that, and everything it did say is as it was saved.
 *
 * But a DEEP WAISTBAND is its style's own rise's (`lowBand.waist`: his sheet of bottoms' high rise, a hand deep). A
 * look saved before bottoms had bands, on a rise that is not its style's now -- the capri's and the bike shorts' were
 * maternity rises until 2026-11-15, and a bike short's dipped under her belly to her pubic bone -- wears the plain
 * band (`bottomCut.LOW_BANDS`), which is what a band 7.5 cm deep would bury her front under.
 */
export function wornParams(id: string, saved: CoverageParams): CoverageParams {
  const t = COVERAGE_TEMPLATES.find((x) => x.id === id);
  if (!t) return saved;
  // (a template that can follow her belly, saved before it could: as the template has it -- following -- unless a dial
  // that follows was set by hand, which it keeps, still where it was set: A SAVED LOOK KEEPS ITS NUMBERS)
  if (t.params.follow && saved.follow === undefined && followDials(id).some((d) => dialValue({ ...t.params, ...saved }, d) !== dialValue(t.params, d))) saved = { ...saved, follow: null };
  // (a top saved before its edges were drawn -- the crop top, the maternity tee, 2026-11-23 -- says the neck style it
  // was painted with, 'crew' for both; drawn, it is the style its template has now, the neck it showed painted)
  if (t.params.top && saved.top === undefined && saved.neckStyle !== t.params.neckStyle) saved = { ...saved, neckStyle: t.params.neckStyle };
  const own = t.params, deep = own.lowBand?.waist !== undefined && own.lowBand.waist > 0.03 && saved.lowBand === undefined && (saved.riseFront !== own.riseFront || saved.riseSide !== own.riseSide || saved.riseBack !== own.riseBack);
  if (!deep) return { ...own, ...saved };
  const { waist: _itsOwnRises, ...bands } = own.lowBand!;
  return { ...own, ...saved, lowBand: bands };
}
const armSkins = new WeakMap<BodyMap, Float32Array>();
/** Which of her skin is her arm's, a value a vertex (`bodyRegions.armSkin`), worked out once a map. */
export function armSkinOf(map: BodyMap): Float32Array {
  let a = armSkins.get(map);
  if (!a) { a = new Float32Array(map.region.length); for (let v = 0; v < a.length; v++) a[v] = Number.isFinite(map.arm[v]) ? 1 : 0; armSkins.set(map, a); }
  return a;
}

/**
 * The coverage of `p` at every vertex of the map, 0 to 1. `cut`: a drawn top's cut (`templateCut`), whose line the
 * values are then laid about (a ramp either side of it: `topCut.cutCoverage`) -- what reads her paint per vertex finds
 * the garment where the room draws it.
 */
export function coverage(map: BodyMap, p: CoverageParams, cut: TopCut | null = null): Float32Array {
  const n = map.region.length, out = new Float32Array(n);
  // (a one-piece's cut has no hem and would paint her legs: per vertex it is laid as it always was, by its own lines)
  if (cut && !hasNoHem(p) && map.rest && map.rest.length === n * 3) return cutCoverage(cut, map.rest, armSkinOf(map), out);
  if (p.outline === 'bikiniBottom') {
    // how far in from the brief's outline each point of her is (metres), a straight ramp either side of it: the paint's
    // crisp edge falls on the outline itself (see EDGE); none where her body is not the one it was traced on
    const field = bikiniBottomField(n);
    if (field) for (let v = 0; v < n; v++) out[v] = Math.max(0, Math.min(1, 0.5 + field[v] / (2 * OUTLINE_EDGE_M)));
    return out;
  }
  if (p.outline === 'athleticBottom') {
    // its line's own values (chosen so the straight blend across her triangles crosses where the true line does), over a
    // ramp as wide as they are kept: her triangles over her hips reach 37 mm, and a value cut short by a narrower ramp
    // would move the line across them
    const field = athleticBottomField(p.outlineLine ?? 'fill', n), ramp = ATHLETIC_BOTTOM.far;
    if (field) for (let v = 0; v < n; v++) out[v] = Math.max(0, Math.min(1, 0.5 + field[v] / (2 * ramp)));
    return out;
  }
  const stencil = p.legCut?.traced ? leotardFrontStencil(n) : null;
  for (let v = 0; v < n; v++) {
    const id = BODY_REGIONS[map.region[v] - 1]?.id ?? '';
    const t = map.trunk[v], s = map.leg[v], a = map.arm[v];
    let c = 0;
    // lower part: the waistband down, then the legs from legStart to legEnd (and the feet, for socks and stockings)
    if (p.riseFront !== null) {
      const rise = waistline(p, map.around[v]);
      if (Number.isFinite(s)) {
        // a garment with feet (socks, stockings) runs on past the ankle with no hem there. Any other ends where its leg
        // does, on her foot's skin too: her foot's region ends at a ragged line her bones' weights draw round her ankle,
        // and a leg ending at her ankle ended on it -- ragged over the collar of her sneakers (2026-11-07)
        const onLeg = Math.min(p.feet ? 1 : soft(p.legEnd - s), p.legStart > 0 ? soft(s - p.legStart) : 1);
        // the top of the thigh, the hips and the seat are also under the waistband
        c = Math.max(c, Math.min(onLeg, p.legStart > 0 ? 1 : soft(rise - t)));
      } else if (!Number.isFinite(a) && !NEVER.has(id) && id !== 'neck' && p.legStart <= 0) {
        // a one-piece (a swimsuit, a leotard) has a top as well: above its hem the top's neckline and straps decide
        const upTo = p.hemFront !== null ? Math.min(rise, blend(p.hemFront, p.hemBack ?? p.hemFront, map.around[v])) : rise;
        c = Math.max(c, soft(upTo - t));
      }
    }
    // upper part: from the hem up to the neckline, and the arms out to the sleeve. The neckline is an OPENING round
    // her neck -- skin near the neck above the neckline's depth is bare; her shoulders, further out, are covered to the
    // top -- so a lower neckline is both deeper and wider, the way a crew and a scoop differ. A bandeau has a straight
    // top edge instead. A tank, a sports bra or a swimsuit has straps: a band over each shoulder, the neckline open
    // inside them, an armhole outside them
    if (p.hemFront !== null) {
      // a shirt's hem is level, and its paint stops just short of the hem itself: the drape's hem band (`tunicDrape.ts`)
      // is the edge there. The paint's own edge is as crisp as the drape's now, so it runs on almost to the hem: where
      // the drape dips to her skin by her seat, her skin under it is the shirt's colour, not the leggings' showing
      // through in dark slivers (Joshua, 2026-10-22: "a little tar on sides")
      const hem = p.length !== null ? shirtHem(map, p.length) + 0.3 * EDGE : blend(p.hemFront, p.hemBack ?? p.hemFront, map.around[v]);
      const neck = blend(p.neckFront ?? 1, p.neckBack ?? p.neckFront ?? 1, map.around[v]);
      const lat = map.lateral[v];
      // the neckline: a straight top edge (a bandeau); inside a strapped garment's straps, open down to its depth; an
      // opening round her neck; or, cut down her front from it, a U, a V or a crew taken lower (`necklineShape`)
      const scoop = isScoop(p);
      const open = p.strap > 0 ? 0 : 1.5 + Math.max(0, 0.97 - (p.neckFront ?? 0.97)) * 4;
      // sideways distances (neck radii) as trunk heights, so a corner can be round in both directions at once
      const k = map.neckRadius / map.trunkLength, outer = p.strapIn + p.strap;
      const top = p.topFront !== null
        ? soft(aroundLine(p.topFront, p.topSide ?? (p.topFront + (p.topBack ?? p.topFront)) / 2, p.topBack ?? p.topFront, p.topSide !== null ? 0.82 : 1, 0.5, map.around[v]) - t)
        // inside the straps, a scoop: the neckline's bottom corners are rounded
        : p.strap > 0 ? 1 - soft(insideCorner((p.strapIn - lat) * k, t - neck, ROUND.neckline))
        : (scoop || p.neckStyle !== 'crew') && p.neckFront !== null
          ? scoop
            // a scoop: in front of her neck its own curve is the whole neckline, from its dip up to the base of her
            // neck; behind, the crew's opening round her neck as ever -- one line, with no shelf where two meet
            ? Math.min(1 - (1 - Math.max(soft(blend(LINES.neckCrew, p.neckBack ?? LINES.neckCrew, map.around[v]) - t), softSideways(map.collar[v] - CREW_OPEN))) * (1 - frontOf(map, v)),
              1 - frontOf(map, v) * Math.min(softOpening(t - p.neckFront), softOpening(openingDistance((tt) => scoopHalfWidth(p.neckFront!, tt), t, lat, k))))
            // a U or V in front: the crew's opening round her neck, cut down the front to the dip
            : Math.min(Math.max(soft(blend(LINES.neckCrew, p.neckBack ?? LINES.neckCrew, map.around[v]) - t), softSideways(map.collar[v] - CREW_OPEN)),
              1 - smooth01((map.around[v] - 0.55) / 0.2) * Math.min(soft(t - p.neckFront), softSideways(necklineHalfWidth(p, t) - lat)))
          : Math.max(soft(neck - t), softSideways(map.collar[v] - open));
      // straps over her shoulders; beyond them, above the armhole, bare -- the armhole sweeps round from the strap's
      // outer edge down to the underarm instead of turning a square corner
      const strap = p.strap > 0 ? Math.min(softSideways(lat - p.strapIn), softSideways(outer - lat)) : 0;
      const armhole = p.armhole !== null ? soft(insideCorner((lat - outer) * k, t - p.armhole, ROUND.armhole)) : 0;
      if (Number.isFinite(a)) {
        if (id !== 'handL' && id !== 'handR') {
          const sleeve = p.sleeve >= -0.04 ? Math.min(softSleeve(p.sleeve - a), top) : 0;
          // where her arm's skin meets her back and side (her skin weights mix the two there), a sleeveless garment
          // treats it as the torso it sits on, so the armhole's curve is one clean line rather than a fringe
          // -- skin near the shoulder joint, or no further out from her neck than just past the strap (the back of the
          // armpit); never the arm itself, which stands further out
          const near = Math.max(soft(0.08 - a), softSideways(outer + 0.4 - lat));
          const join = p.armhole !== null ? Math.min(near, soft(t - hem), top, 1 - armhole) : 0;
          c = Math.max(c, sleeve, join, Math.min(strap, soft(0.2 - a)));
        }
      } else if (!NEVER.has(id) && id !== 'footL' && id !== 'footR' && !(Number.isFinite(s) && p.riseFront !== null)) {
        // (a garment with its own lower part -- a leotard, a swimsuit -- leaves her legs to that part, so its leg
        // openings are where IT says, not wherever the top's hem would reach.) The neck region too: the neckline's own
        // opening decides where her neck is bare, so the skin at the base of her neck that the neck bone carries out
        // toward the shoulders is covered like the shoulders it joins
        const body = Math.min(soft(t - hem), top, 1 - armhole);
        c = Math.max(c, body, Math.min(strap, soft(t - hem)));
      }
    }
    // a high-cut one-piece: below the leg line, bare. The line is measured out from her midline rather than round her
    // trunk, because the openings go round her LEGS, which stand either side of it; its edge is measured square to the
    // line, not straight up, so the steep parts are as soft as the rest
    if (p.legCut && !Number.isFinite(a)) {
      // how far the front's edge decides rather than the back's: past a sixth of the way round her trunk from the
      // back's middle, and on the FRONT of her thigh (round the thigh itself: round her spine, the front of her thigh,
      // well out to the side of it, reads as her side). The side of her thigh is left to her trunk's measure, so the
      // two edges hand over round her hip the same way above and below the crease
      const g = p.legCut, x = map.across[v], dx = 0.01;
      const thighFront = Number.isFinite(map.legAround[v]) ? smooth01((map.legAround[v] - 0.55) / 0.25) : 0;
      const w = Math.max(smooth01((map.around[v] - 0.15) / 0.2), thighFront);
      const round = Math.max(map.around[v], 0.35 * thighFront);
      const line = (at: number) => legCutLine(g, at, w);
      const slope = (line(x + dx) - line(x - dx)) / (2 * dx) / (map.hipSpan / map.trunkLength);
      // where her skin faces up or down (the tops of her buttocks), height changes slowly across it, so a height edge
      // would spread wide and blur: measure it across the skin instead
      const flat = Math.sqrt(Math.max(0.12, 1 - map.upFacing[v] ** 2));
      const sides = soft((t - line(x)) / flat / Math.sqrt(1 + slope * slope));
      // the back's strip and its rounded corners are a shape, not a line: across the middle of her back it decides,
      // and by her sides (where the two agree, the opening's top running over her hips) the blended line takes over
      const back = legCutBack(g, x, t, map.hipSpan / map.trunkLength, flat);
      // in front, along the creases, Joshua's own traced line decides where the template has one
      // (`leotardStencil.ts`): her thigh's skin just below a crease stands as high up her trunk as her groin's just
      // above it -- a crease is a fold -- so no line worked out from heights could follow it without spilling onto
      // the tops of her thighs or leaving the crease walls bare
      // (it marks only skin that can be seen from the front, so where it has a mark, the mark decides outright)
      const traced = stencil && stencil.weight[v] > 0 ? stencil.weight[v] : 0;
      const front = sides + ((stencil ? stencil.cover[v] : 1) - sides) * traced;
      c = Math.min(c, back + (front - back) * Math.max(smooth01(round / 0.35), traced));
      // and the insides of her THIGHS, where they meet below the crotch, stay bare wherever no traced line decides:
      // thigh skin there that faces sideways is never covered, so the colour ends at the crotch (Joshua, 2026-10-21,
      // circled front and back)
      if (id === 'thighL' || id === 'thighR') c = Math.min(c, 1 - (1 - traced) * smooth01((map.sideFacing[v] - 0.35) / 0.25) * soft(g.crotch + 0.12 - t));
    }
    out[v] = c;
  }
  return out;
}
