/**
 * A FABRIC ON A MATERIAL, without touching the model (`fabricLibrary.ts` for what the fabrics are).
 *
 * The swatch is laid on by TRIPLANAR projection from the surface's REST shape -- the approved positions before any
 * belly or fit field moves them (`ShapeFields.basePos`), copied once into `fabricRest`. So it needs no UVs (the
 * bikini has none, the body's are a skin atlas with seams), it has no seam anywhere, it rides with her through every
 * pose because skinning moves the surface and not the pattern, and as her belly grows the knit stretches with it the
 * way real fabric does instead of sliding across it.
 *
 * A material takes `layers` fabrics. A garment has one, over all of it. The body has one per paint layer, each
 * MASKED by its weight in the `fabricPaint` attribute (`bodyPaint.ts`, painted per vertex), and blended over the skin
 * rather than made see-through: hosiery painted on is a tint of the skin, never a hole in it. A garment in hosiery is
 * made see-through instead, `opacity` below 1 on a transparent material that still writes depth, so the far side of
 * the same leg never draws over the near one.
 *
 * The patch chains onto whatever `onBeforeCompile` the material already has (the leggings' hem cut, for one) and is
 * applied once per material; every later change is a uniform.
 */
import * as THREE from 'three';
import type { ShapeFields } from '../view/bodyShapeView';
import { DETAIL_LOOK, DETAIL_PACK, topDetailGlsl } from './topDetails';
import { BAND_STEPS, CREASE_STEPS, LOW_CUT, MOON_STEPS, lowGlsl, type BandInner, type FrontMoon } from './bottomCut';
import { TEE_ARMHOLE } from './topCut';
import { ACCENT_FRAME_VEC4, ACCENT_VEC4, accentGlsl } from './accentShapes';
import { FINISH, finishGlsl } from './fabricFinish';

export interface FabricLayer {
  /** The swatch, tiled (MirroredRepeatWrapping). Null switches the layer off. */
  readonly texture: THREE.Texture | null;
  /** One repeat of the swatch, in the mesh's own units. */
  readonly tile: number;
  /** A garment: 1 opaque, lower see-through. Painted on: how strongly the fabric covers the skin. */
  readonly opacity: number;
  /**
   * How matte the fabric is, 0 to 1 (Joshua, 2026-10-20: the painted red "can appear very glossy... jersey and athletic
   * fabrics look like fabric rather than shiny plastic"). Painted on, it replaces her SKIN's roughness where the paint
   * is, and the paint is never metallic. Missing: the material's own.
   */
  readonly roughness?: number;
  /**
   * Painted on: where the layer ends drawn from a designed garment's FIELD (`paintTemplates.designedField`) instead of
   * from its per-vertex paint. Her skin over her hips is in triangles up to 37 mm across, and a line blended across them
   * per vertex cannot carry a 5 mm edging cleanly; and anything that rides her points (a value per vertex, her UVs) rides
   * the slides her room shapes give them along her skin (`skinSlip.ts`), which bend a line at every big triangle. So the
   * garment is a block of cells in space round her (`texture`: one value a cell, linear data), and each pixel of her
   * skin looks itself up in it at its own place on her skin with her points' slip taken off: `scale` and `offset` turn
   * that place (her mesh's own units, `fabricRest` and `fabricSlip` together) into the block's 0..1. A garment designed
   * in a POSE (`designPose.ts`: her bikini bottom, with her legs apart) is looked up at her skin's place in that pose:
   * each vertex's carry to it is laid in `fabricSlip` with its slip. The layer shows where the field is above `level`
   * (0..1). One field at a time: every such layer on a material reads the same one.
   */
  readonly field?: { readonly texture: THREE.Data3DTexture; readonly level: number; readonly scale: readonly [number, number, number]; readonly offset: readonly [number, number, number];
    /**
     * A ONE-PIECE'S (`paintTemplates.designedField`): the field holds its leg openings alone, and outside its block her
     * trunk is the garment and her legs are not. With a `cut` on the same layer the layer is there where both have it:
     * the top's neck opening and sleeves or armholes, and the field's leg openings (her arm's skin is the cut's alone).
     */
    readonly open?: boolean } | null;
  /**
   * Painted on (or a sheet in a top's fabric: her cleavage bridge): where the layer ends drawn from a TOP'S CUT
   * (`topCut.ts`: its neck opening's rim drawn from her front and from her back, its sleeves' ends and its hem flat cuts
   * through her), looked up for each pixel at its own place -- `setFabricCut` lays the cut itself on the material,
   * one at a time. `band`: a band along each edge this wide inside the cut's line (her mesh's units: along its neck
   * opening's rim, its sleeves' ends, its hem), with a seam along its inner side -- a collar, a cuff, a turned hem. It
   * is drawn in the layer's own fabric, `shade` darker (0..1); or, with an `edging`, in a COLOUR OF ITS OWN (Joshua,
   * 2026-11-14: "for the collars and sleeve bands, are those colors also adjustable? So for example can pick a solid
   * pink shirt with solid red color edging"): `colour` in linear light, laid on the layer's own knit -- each pixel's
   * light over the fabric's average, whose inverse is `knit` -- or flat, with `knit` 0.
   * `detail`: what is drawn on the cloth inside the cut (`topDetails.ts`: a collar, a placket and its buttons, a raglan's
   * sleeves in the edging colour, a wrap's crossing, a pocket), its pack (`TopDetailSpec.pack`). A second-colour region
   * and a button of the edging's tone take the edging colour as a band does; with no edging chosen, the fabric
   * `DETAIL_LOOK.fallback` as dark. A material is given the detail's code the first time one of its layers has a detail
   * (it is compiled again once); until then its program is exactly as it was.
   */
  readonly cut?: { readonly band: readonly [number, number, number]; readonly shade: number; readonly edging?: { readonly colour: readonly [number, number, number]; readonly knit: number } | null; readonly detail?: { readonly pack: ArrayLike<number> } | null } | null;
  /**
   * Painted on: where the layer ends drawn from a BOTTOM'S CUT (`bottomCut.ts`), for each pixel at its own place -- its
   * `waist`, the waistband's line round her (its height at the middle of her front, at her sides and at the middle of
   * her back, and how far round her the front's holds; null: none, a stocking), looked up where the pixel lies on her
   * rest skin with her skin's slip taken off (`LOW_SLIP_ATTRIBUTE`); its legs' `end` and `start`, flat rings round her
   * leg carried by her leg's bones (her units along her leg from her hip joint; null: none -- `setFabricLowLegs`),
   * which cut her leg's skin alone. `band`: a band along each edge this wide inside it (its waistband, its legs' ends,
   * its legs' tops), `shade` darker in the layer's own fabric or in its `edging` colour, with a seam -- as a top's.
   * `hinge`: an under-belly waistband is a hoop (`bottomCut.stayAt`) -- how far in front of her axis its hinge is
   * (under 0: behind it; null: no hoop); how far it has swung is laid as she is shaped (`setFabricLowSwing`).
   * `setFabricLow` lays her own measures for it on the material. A material is given this code the first time one of
   * its layers is a drawn bottom (it is compiled again once); until then its program is exactly as it was.
   */
  readonly low?: { readonly waist: readonly [number, number, number, number] | null; readonly end: number | null; readonly start: number | null; readonly open?: readonly [number, number, number] | null; readonly gusset?: number; readonly topOpen?: readonly [number, number, number] | null; readonly band: readonly [number, number, number]; readonly shade: number; readonly hinge?: number | null; readonly edging?: { readonly colour: readonly [number, number, number]; readonly knit: number } | null } | null;
  /**
   * ITS FINISH (`accents.ts` `Finish`, as `fabricFinish.finishNumbers` turns it into a physical material's numbers):
   * its roughness (in place of `roughness`), metalness and shimmer. Absent or null: `roughness` alone, as before. A
   * material is given the finish's code the first time one of its layers has a finish or accents (it is compiled
   * again once); until then its program is exactly as it was.
   */
  readonly finish?: { readonly roughness: number; readonly metalness: number; readonly shimmer: number } | null;
  /**
   * Painted on: ITS ACCENTS (`accents.ts`; `accentShapes.packAccents`, `ACCENT_VEC4` vec4 each, their sixth vec4 the
   * accent's own finish as the shader takes it: roughness, metalness, shimmer, 1 where it has one of its own), how many,
   * and `knit`: one over the piece's fabric's average light, so an accent's colour is laid on the piece's own knit as an
   * edging's is (0: flat). Absent or null: none.
   */
  readonly accents?: { readonly data: Float32Array; readonly count: number; readonly knit: number } | null;
}

type V4 = readonly [number, number, number, number];
/**
 * Her own measures for a drawn bottom (`bottomCut.LowFrame`; her mesh's own units), as a material reads them: `axis`,
 * her middle (x), which way she faces along z, how far in front of her spine her side seam runs, and the scale an
 * edge's distance is put on; `spineA`, `spineB`, her spine's four joints (height, depth, height, depth each);
 * `legL`, `legR`, each leg's measure at rest -- its thigh's cut, its shin's (`bottomCut.legPlanes`: laid again each
 * frame as her bones carry them, `setFabricLowLegs`) and which of the two her skin takes by where it lies at rest
 * (`bottomCut.legBlend`); `seam`, how dark a band's seam is drawn and half how wide.
 */
export interface FabricLow {
  readonly axis: V4; readonly spineA: V4; readonly spineB: V4;
  /** the height a waistband's BAND reaches no lower than (`bottomCut.LowFrame.floor`) */
  readonly floor: number;
  /**
   * what an under-belly waistband's hoop is laid by (`bottomCut.LowFrame.stay`, `stayAt`): how far to each side of
   * her middle her crease is told, nothing (where the cloth's front runs between her thighs is laid as she is
   * shaped: `setFabricLowFold`), nothing, and how round the hoop's corners are; and her crease's heights
   * on her rest skin (`bottomCut.LowFrame.crease`, `CREASE_STEPS` of them; null: none told, and no waistband a hoop)
   */
  readonly stay: V4; readonly crease: ArrayLike<number> | null;
  /** how far inside a front moon's tips it eases out, how far behind her axis it is laid on none of her and from how far on all of her (`bottomCut.moonShare`; her units) */
  readonly moon?: V4;
  /** where a swung hoop's front runs along his line (`bottomCut.foldShare`: `LOW_CUT.foldIn`, `foldOut`, `foldFrom`, `foldTo`; her units) */
  readonly front?: V4;
  /** his line (`bottomCut.FOLD_LINE`): a centimetre and her hip joints' height (her units), and its heights at each centimetre out (her units) */
  readonly fold?: V4; readonly foldLine?: ArrayLike<number>;
  readonly legL: readonly [V4, V4, V4]; readonly legR: readonly [V4, V4, V4];
  /** each leg's three planes round its thigh at rest (`bottomCut.legSides`): a leg opening shaped round the thigh is read by them at a pixel's rest place */
  readonly sideL?: readonly [V4, V4, V4]; readonly sideR?: readonly [V4, V4, V4];
  /** a gusset's numbers (`bottomCut.gussetUniform`) */
  readonly gusset?: V4;
  readonly seam: readonly [number, number];
}
/**
 * HER SKIN'S SLIP ABOUT HER HIPS, for a drawn bottom's waistband (`pulledSlip.ts`): three numbers a vertex, her mesh's
 * own units, what the shader adds to a pixel's rest place to look the waistband up. IT RIDES IN THE SHOW REGIONS
 * OVERLAY'S ATTRIBUTE: her skin's vertex shader has no attribute left (sixteen, on many phones: `AUX_ATTRIBUTE`), and
 * the overlay's tints are read only while SHOW REGIONS is on -- so while it is off the same four numbers a vertex are
 * her slip (x, y, z) and, the fourth, how much longer her skin is ACROSS her there than at rest (`bottomCut.waistAt`'s
 * `across`); and while it is on a waistband is looked up at her rest place itself (its line a little torn under the
 * tints, as it was before). Whoever writes the attribute writes all of it: `bodyPaint.showRegions` the tints,
 * `fabricPanel.ts` her slip when the overlay comes off.
 */
export const LOW_SLIP_ATTRIBUTE = 'fabricRegionTint';
/** GAME TUNING (her mesh's units, about a metre's): how round a painted shirt's hem is where its two lines cross (`FabricCut.skinHem`). */
export const SKIN_HEM_ROUND = 0.02;
/**
 * A PAINTED SHIRT'S HEM IS LEVEL ON HER UP TO HER 50% BELLY, AND ON HER SKIN AS WELL FROM HER 100% (Joshua, 2026-12-15, of
 * the henley at 0% from her front, its hem band made of her skin's points: "keep the bottom edge flat/straight as least at
 * lower belly size… big is fine, but like from 0-50%, flat bottom edges. It looks weird with a slight upwards crest").
 * `FabricCut.skinHem`'s two lines: under `level` % of her belly the level one alone (`ownHem`'s), from `skin` % the higher
 * of the two as since 2026-11-24, eased between. GAME TUNING.
 */
export const SKIN_HEM_BELLY = Object.freeze({ level: 50, skin: 100 });
/** How much of a painted shirt's hem is the line on her skin at a belly size (%): 0 level alone, 1 the higher of the two (`SKIN_HEM_BELLY`). */
export function skinHemShare(bellyPct: number): number {
  const t = Math.min(1, Math.max(0, (bellyPct - SKIN_HEM_BELLY.level) / (SKIN_HEM_BELLY.skin - SKIN_HEM_BELLY.level)));
  return t * t * (3 - 2 * t);
}
/** A painted shirt's hem distance at a point (her units, + inside the shirt), as her skin's shader reads it: her rest height, her slip off her frame (y), her pulled slip (y), the hem's height, how much of it is on her skin (`skinHemShare`). */
export function skinHemDistance(restY: number, frameSlipY: number, pulledSlipY: number, hemY: number, share: number): number {
  const k = Math.max(SKIN_HEM_ROUND - Math.abs(pulledSlipY - frameSlipY), 0) / SKIN_HEM_ROUND;
  const both = Math.max(frameSlipY, pulledSlipY) + k * k * SKIN_HEM_ROUND / 4;
  return restY + frameSlipY + (both - frameSlipY) * share - hemY;
}

/**
 * A top's cut as a material reads it (`topCut.ts`; her mesh's own units): `texture`, its two drawings and her middle
 * depth (red her front's distance, green her back's, blue her depth: `topCut.cutPicture`); `rect`, the picture's corner
 * and one over its width and its height; `depth`, her middle depth's lowest value and its span, half the depth the two
 * drawings are blended over, and the distance a full byte stands for; `armL`, `armR`, each sleeve's end at rest
 * (`topCut.sleevePlane`: a direction and what, added to a place's reach along it, measures along her arm -- laid again
 * each frame as her arm's bone carries it: `setFabricCutArms`); `limb`, her middle (x), where a sleeve ends along her
 * arm (negative: no sleeve), her hem's height, and which way she faces along z; `seam`, how dark a band's seam is drawn
 * and half how wide. `side`, for an OUTLINE (a tank, a camisole...: `topCut.ARMSCYES`), its armhole's side profile, the
 * picture's alpha: her shoulder joints' depth as she faces (the drawing's origin along z), how far out from her middle
 * the drawing comes in and over how much either side of that, and how much a corner between it and her front's or her
 * back's drawing is rounded over (`topCut.smoothMax`); `start`, a camisole's line besides (nothing of the armscye over a
 * height out to a distance from her middle, lower by a slope for each unit further out); absent or null, a top with no
 * armscye. A BANDEAU (`topCut.BANDEAU`, a tube) says so by `side`'s fourth number under 0: its first, her shoulder
 * joints' depth as she faces (where its picture of her side is hung: her trunk's reach either side, `frameReach`, in
 * the picture's alpha and green), its second, the out from her middle those bytes' middle stands for; and its `armL`
 * (and `armR`) is the level of its top edge -- (0, 1, 0, minus its height), her rest shape's -- which the shader measures
 * where her bones carry each point as her shapes and her morphs have put it (her raised arms' shapes among them), taken
 * back about her chest's bone (`setFabricCutChest`): `vFabricAlong`.
 */
export interface FabricCut {
  readonly texture: THREE.DataTexture;
  readonly rect: readonly [number, number, number, number];
  readonly depth: readonly [number, number, number, number];
  readonly armL: readonly [number, number, number, number];
  readonly armR: readonly [number, number, number, number];
  readonly limb: readonly [number, number, number, number];
  readonly seam: readonly [number, number];
  readonly side?: readonly [number, number, number, number] | null;
  readonly start?: readonly [number, number, number] | null;
  /** A crop top's SIDE STRAPS (`topCut.SIDE_STRAPS`, `TopStraps`): [phi, half width, foot, top] and the line they are laid round. Absent or null: none. */
  readonly straps?: readonly [number, number, number, number] | null;
  readonly strapAxis?: readonly [number, number, number, number] | null;
  /** A sleeveless tee's armhole (`topCut.armholeLimb`): where her side's reach is read (her shoulder joints' depth, the reach its picture's middle byte stands for), its foot's level, her units a metre. */
  readonly reach?: readonly [number, number, number, number];
  /**
   * ITS HEM IS THE TOP'S OWN EDGE (a sports bra's, a boxy crop tee's: above a shirt's LENGTH, with no drape's band over
   * it): the hem is then a level line on her AS SHE IS SHAPED -- at the height the pixel stands about her frame, its
   * rest place and its slip, as her neck opening is looked up -- and not at its rest height. Her rest shape is her
   * file's, with its 100% belly; her shapes slide her skin's points along her, each triangle by its own amount, so a
   * line level on her rest skin is a torn one on her at any other size (MEASURED 2026-11-15 in the room at 0%, the
   * sports bra: its under-band's edge ragged across her upper belly, in teeth of 3 to 5 mm). A shirt's hem is under
   * its drape's band and stays at its rest height, as approved.
   */
  readonly ownHem?: boolean;
  /**
   * A PAINTED SHIRT'S HEM (one with a LENGTH, since 2026-11-24 no drape's band over it: `paintTemplates.PAINTED_SHIRT_DRAPE`)
   * is where the HIGHER of two lines puts it, rounded where they cross (`SKIN_HEM_ROUND`): level on her as she is shaped
   * (`ownHem`'s), and ON HER SKIN -- at its rest height on the skin it was put on, looked up through her skin's slip
   * PULLED BACK through her skin's own stretch (`pulledSlip.ts`, `LOW_SLIP_ATTRIBUTE`), as a drawn bottom's waistband is.
   * About her hips and her back the two are one. Under a big bump the skin's goes down with her bump: level alone, it
   * cut across a bump of 150% and more, its lower part in what she wore under it (MEASURED 2026-11-24 in the room, the
   * henley at 200%: a third of her bump). With no bump the level one's: on her skin alone, the skin under her body file's
   * bump goes back up her as it goes, and the hem rose 5 cm over her mound in a U (MEASURED, the henley at 0%).
   */
  readonly skinHem?: boolean;
}

interface Patched {
  readonly uniforms: Record<string, THREE.IUniform>; readonly layers: number; readonly masked: boolean; readonly cut: boolean; details: boolean; low: boolean;
  /** the finish's code is in its program (`withFinish`) */
  finish: boolean;
  /** how many accents its program holds room for (`ACCENT_ROOM`; 0: no accents' code) and each layer's own (`layAccents`) */
  accents: number; readonly accentData: ({ readonly data: Float32Array; readonly count: number; readonly knit: number } | null)[];
}
/**
 * GAME TUNING: the room a program is compiled with for accents, all her layers together (a vec4 uniform array of six
 * each): the least that holds them. It only grows, so moving an accent never compiles her skin again; past the most,
 * the last layers' last accents are left off (her skin's fragment stage has a phone's uniforms to share).
 */
export const ACCENT_ROOM = Object.freeze([4, 8, 16, 32] as const);
/**
 * GAME TUNING (her mesh's units, about 5 cm): an accent's distance is held to this before its slope is taken. Far from
 * an accent's edge its distance is of no account, and where a body part stops applying it jumps: held, a jump there is
 * never a slope wide enough to blur an edge nearby.
 */
export const ACCENT_HOLD = 0.06;
const patched = new WeakMap<THREE.Material, Patched>();
/**
 * What her skin carries beside its paint, one attribute for the three (a vertex shader has sixteen attributes on many
 * phones, and her skin's uses them all): x, how far a shirt's drape hangs clear of her (`setHang`); y, how far she is
 * behind her top's cleavage bridge (`setUnder`); z, whether the skin is a limb's (`setArmSkin`: 1 her arm's, -1 her
 * leg's, 0 the rest of her -- `bottomCut.limbSkin`).
 */
export const AUX_ATTRIBUTE = 'fabricAux';

/**
 * Said in the vertex shader of every material the fabric's program is on: `fabricRest`, a point's place on the mesh's
 * rest surface, is declared there. Her face's layer reads it when it is (`faceRig.ts` `FACE_REST_DEFINE`: the same name).
 */
export const FABRIC_REST_DEFINE = 'FABRIC_REST_ATTRIBUTE';

/** Copy a mesh's rest surface into the attributes the fabric reads, once (a brush measures on it too). */
export function ensureRest(geometry: THREE.BufferGeometry, rest: ShapeFields | null): void {
  if (geometry.getAttribute('fabricRest')) return;
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  const count = position.count;
  const pos = rest?.basePos && rest.basePos.length === count * 3 ? rest.basePos.slice() : Float32Array.from({ length: count * 3 }, (_, i) => position.getComponent(Math.floor(i / 3), i % 3));
  const nrm = rest?.baseNrm && rest.baseNrm.length === count * 3 ? rest.baseNrm.slice()
    : normal ? Float32Array.from({ length: count * 3 }, (_, i) => normal.getComponent(Math.floor(i / 3), i % 3)) : new Float32Array(count * 3).fill(0.577);
  geometry.setAttribute('fabricRest', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('fabricRestNormal', new THREE.BufferAttribute(nrm, 3));
}

function patch(material: THREE.Material, layers: number, masked: boolean, withCut = false): Patched {
  const known = patched.get(material);
  if (known) return known;
  // (her skin always reads a top's cut; a sheet in a top's fabric -- her cleavage bridge -- when it asks to)
  const cut = masked || withCut;
  const uniforms: Record<string, THREE.IUniform> = {
    fabricShowRegions: { value: 0 }, fabricHangLayer: { value: -1 }, fabricUnderLayer: { value: -1 },
    fabricFieldMap: { value: null }, fabricFieldScale: { value: new THREE.Vector3(1, 1, 1) }, fabricFieldOffset: { value: new THREE.Vector3() }, fabricFieldOpen: { value: 0 },
    // (a finish's flakes, her mesh's units: `setFabricFinishScale`; her accents' frame and the accents themselves: `setFabricAccentFrame`, `layAccents`)
    fabricFlakeCell: { value: FINISH.flakeSizeM }, fabricAccentFrame: { value: new Float32Array(ACCENT_FRAME_VEC4 * 4) }, fabricAccents: { value: new Float32Array(4 * ACCENT_VEC4 * 4) },
  };
  if (cut) Object.assign(uniforms, {
    fabricCutMap: { value: null }, fabricCutRect: { value: new THREE.Vector4(0, 0, 1, 1) }, fabricCutDepth: { value: new THREE.Vector4(0, 1, 1, 1) },
    fabricCutArmL: { value: new THREE.Vector4(0, -1, 0, 0) }, fabricCutArmR: { value: new THREE.Vector4(0, -1, 0, 0) }, fabricCutLimb: { value: new THREE.Vector4(0, -1, -1e9, 1) },
    // (a bandeau's: her chest's bone's carry, undone -- `setFabricCutChest`)
    fabricCutChest: { value: new THREE.Matrix4() },
    fabricCutSeam: { value: new THREE.Vector2(0, 1) },
    // (her side's drawing, an outline's armscye or a bandeau's armholes: off while its rounding, w, is 0)
    fabricCutSide: { value: new THREE.Vector4(0, 0, 1, 0) }, fabricCutStart: { value: new THREE.Vector3(0, 1e9, 0) },
    // (a crop top's side straps: off while their half width, y, is 0 -- `topCut.SIDE_STRAPS`)
    fabricCutStrap: { value: new THREE.Vector4(0, 0, 0, 0) }, fabricCutStrapAxis: { value: new THREE.Vector4(0, 0, 1, 0) },
    // (a sleeveless tee's armhole: where her side's reach is read, its foot's level, her units a metre -- `topCut.TEE_ARMHOLE`)
    fabricCutReach: { value: new THREE.Vector4(0, 0, 0, 1) },
    // (1: the hem is the top's own edge, level on her as she is shaped -- `FabricCut.ownHem`; 2: on her skin, `skinHem`)
    fabricCutHem: { value: 0 },
    // (a painted shirt's: how much of its hem is the line on her skin, by her belly -- `SKIN_HEM_BELLY`, `setFabricSkinHem`)
    fabricCutSkinShare: { value: 1 },
  });
  for (let i = 0; i < layers; i++) {
    if (cut) {
      uniforms[`fabricCutOn${i}`] = { value: 0 };
      uniforms[`fabricCutBand${i}`] = { value: new THREE.Vector4() };
      // (its bands' own colour and the knit's share in it; w under 0: none, the bands are the fabric's, shaded)
      uniforms[`fabricCutEdge${i}`] = { value: new THREE.Vector4(0, 0, 0, -1) };
    }
    uniforms[`fabricFieldOn${i}`] = { value: 0 };
    uniforms[`fabricFieldLevel${i}`] = { value: 0.5 };
    uniforms[`fabricOn${i}`] = { value: 0 };
    uniforms[`fabricMap${i}`] = { value: null };
    uniforms[`fabricTile${i}`] = { value: 1 };
    uniforms[`fabricOpacity${i}`] = { value: 1 };
    uniforms[`fabricRough${i}`] = { value: -1 };
    uniforms[`fabricNippleKeep${i}`] = { value: 1 };
    uniforms[`fabricNavelKeep${i}`] = { value: 1 };
    // (its finish: roughness or -1 for the fabric's, metalness, shimmer, 1 when it has one; its accents: where its own
    // start among them all, how many, its knit)
    uniforms[`fabricFinish${i}`] = { value: new THREE.Vector4(-1, 0, 0, 0) };
    uniforms[`fabricAccentRange${i}`] = { value: new THREE.Vector4() };
  }
  const previous = material.onBeforeCompile, cacheKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    const idx = Array.from({ length: layers }, (_, i) => i);
    shader.vertexShader = [
      // (`FABRIC_REST_DEFINE`: whatever else is laid on this material can tell that `fabricRest` is here to read)
      `#define ${FABRIC_REST_DEFINE} 1`,
      'attribute vec3 fabricRest;', 'attribute vec3 fabricRestNormal;', 'varying vec3 vFabricPos;', 'varying vec3 vFabricNrm;',
      ...(masked ? ['attribute vec3 fabricPaint;', 'attribute vec4 fabricRegionTint;', 'varying vec3 vFabricMask;', ...(layers > 3 ? ['varying vec3 vFabricMask2;'] : []), 'varying vec4 vFabricTint;',
        // where a shirt's drape hangs clear of her (tunicDrape.ts), that shirt's paint comes off the skin under it (x);
        // where her top's cleavage bridge spans her (cleavageBridge.ts), that top's paint comes off the skin behind it
        // (y); and whether the skin is her arm's, for a top's cut (z): one attribute (AUX_ATTRIBUTE says why)
        // WHICH OF HER SKIN A PIXEL IS (z: 1 her arm's, -1 her leg's, 0 the rest of her -- `bottomCut.limbSkin`) GOES
        // TO THE PIXEL A SECOND TIME, READ INSIDE THE TRIANGLE THE PIXEL IS DRAWN FOR (`vFabricLimb`, `centroid`). The
        // flag steps across the one row of her triangles that joins a limb's skin to her trunk's, and a pixel that a
        // triangle only partly covers is told the triangle's numbers AT THE PIXEL'S MIDDLE, outside the triangle,
        // where they run on past its corners': on a triangle of the row that joins her LEG's skin to her trunk's, seen
        // thin, the flag ran on from -1 past 0 to a half -- "her arm's skin". A bottom left that part of the pixel
        // bare (no bottom is on her arm); a top cut it by its SLEEVE's end and not its hem, which at her hips is bare
        // too unless its sleeves reach that far down her arm. MEASURED 2026-11-15 in the room at a phone's 2x, her
        // legs whole in the picture, her front square on: three pairs of pixels a quarter her skin, one over another
        // down each of her hips' outlines and a few at the folds of her groin (the row runs there) -- the same places
        // of her from 170, 180 and 190 cm, gone when she was turned 3 degrees; in a drawn bottom, and in a
        // short-sleeved tee to her hips as v0.9.27 drew it (not in a long-sleeved one). Read inside the triangle the
        // flag stays between its corners'. (The other two numbers are a paint's ramp, cut where it crosses a half:
        // running on past a corner moves that line a part of a pixel, and they are read as they were.)
        `attribute vec3 ${AUX_ATTRIBUTE};`, 'varying vec3 vFabricAux;', 'centroid varying float vFabricLimb;',
        // detail through paint (bodyDetail.ts): her nipples' and navel's surface detail, taken back under paint only
        'attribute vec4 fabricDetail;', 'attribute vec4 fabricDetailN;', 'varying float vFabricDetailKeep;',
        // how far this point's rest place is from where a designed garment's field is looked up for it: its slip
        // (skinSlip.ts), and its carry to the pose the garment was designed in (designPose.ts). Zero until a designed
        // garment is worn
        'attribute vec3 fabricSlip;', 'varying vec3 vFabricSlip;',
        // a drawn top's sleeve: how far along her arm this point is, measured where her arm's bone has carried the
        // sleeve's end to (`setFabricCutArms`) -- on her posed place, so the end is a flat ring round her arm however
        // her skin under it is stretched
        // (a BANDEAU, fabricCutSide.w under 0: how far over its top edge this point is, where her bones carry its place as
        // her shapes and morphs have it -- her raised arms' shapes among them (fabricMorphed) -- taken back about her
        // chest's bone (fabricCutChest); her breath and her soft body do not move it. So her armpits' skin is in the tube
        // while it is under its level, and leaves it as her arms lift it over. topCut.ts BANDEAU)
        'uniform vec4 fabricCutArmL;', 'uniform vec4 fabricCutArmR;', 'uniform vec4 fabricCutLimb;', 'uniform vec4 fabricCutSide;', 'uniform vec3 fabricCutStart;', 'uniform mat4 fabricCutChest;', 'varying float vFabricAlong;',
        ...idx.flatMap((i) => [`uniform float fabricOn${i};`, `uniform float fabricNippleKeep${i};`, `uniform float fabricNavelKeep${i};`])]
        // (a sheet in a top's fabric that reads the top's cut -- her cleavage bridge -- has a slip of its own, laid from
        // her skin's at its ends: its rim is looked up as her skin's is, at its rest place and its slip)
        : cut ? ['attribute vec3 fabricSlip;', 'varying vec3 vFabricSlip;'] : []),
      // a drawn bottom (bottomCut.ts), four numbers in one varying. The fourth: how far along her leg this point is,
      // measured where her leg's bones are now -- by her thigh's bone and by her shin's, blended round her knee by
      // where the point lies at rest. The first three: where the point stands AS SHE IS SHAPED, before her bones pose
      // her (her shapes, her morphs and her soft moves) -- an under-belly waistband's hoop is told there, the surface
      // it has swung to against her as she is (`bottomCut.stayAt`)
      ...(masked && entry.low ? ['uniform vec4 fabricLowLegL[3];', 'uniform vec4 fabricLowLegR[3];', 'uniform vec4 fabricLowAxis;', 'varying vec4 vFabricLow;'] : []),
      shader.vertexShader,
    ].join('\n');
    // (her paint comes two layers to a number, `bodyPaint.PAINT_PACK`: unpacked here, at each vertex, before it is spread
    // across her triangles -- a packed number spread so would be nonsense)
    const unpack = 'vec3 fpHi = floor((fabricPaint + 0.5) / 256.0); vec3 fpLo = fabricPaint - fpHi * 256.0;';
    const mask = masked ? `\n{ ${unpack} vFabricMask = fpLo / 255.0;${layers > 3 ? ' vFabricMask2 = fpHi / 255.0;' : ''} }\nvFabricTint = fabricRegionTint;\nvFabricAux = ${AUX_ATTRIBUTE};\nvFabricLimb = ${AUX_ATTRIBUTE}.z;\nvFabricSlip = fabricSlip;` : '';
    // each layer keeps its own share of her detail (detailMaterials.ts): where layers overlap, the one that hides most
    // decides, and every share is scaled by how much of that layer covers the vertex
    const fmax = (xs: string[]) => xs.reduce((a, b) => `max(${a}, ${b})`);
    const soften = masked ? `
      ${unpack}
      ${idx.map((i) => `float fabricC${i} = clamp(${i < 3 ? `fpLo[${i}]` : `fpHi[${i - 3}]`} / 255.0 * fabricOn${i} * 1.4, 0.0, 1.0);`).join('\n      ')}
      float fabricCovered = ${fmax(idx.map((i) => `fabricC${i}`))};
      float fabricHideNipple = ${fmax(idx.map((i) => `fabricC${i} * (1.0 - fabricNippleKeep${i})`))};
      float fabricHideNavel = ${fmax(idx.map((i) => `fabricC${i} * (1.0 - fabricNavelKeep${i})`))};
      // the nipples are softened here; the navel by her own navelFlat morph (SarahLabScene), its relief map below
      float fabricSoften = fabricDetail.w * fabricHideNipple;
      // only where a nipple is softened: elsewhere her normal goes on exactly as given, so a normal written to be summed
      // with her morphs' (bodyCrease.ts, under her breasts) is not made unit before they are added
      if (fabricSoften > 0.0) objectNormal = normalize(objectNormal - fabricDetailN.xyz * fabricSoften);` : '';
    if (masked) shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>${soften}`);
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvFabricPos = fabricRest;\nvFabricNrm = fabricRestNormal;${mask}${cut && !masked ? '\nvFabricSlip = fabricSlip;' : ''}${masked ? '\ntransformed -= fabricDetail.xyz * fabricSoften;\nvFabricDetailKeep = clamp(fabricDetail.w * (1.0 - fabricHideNipple / max(fabricCovered, 1e-3)) + fabricDetailN.w * (1.0 - fabricHideNavel / max(fabricCovered, 1e-3)), 0.0, 1.0);' : ''}`);
    // (a bandeau's top edge is told where her shapes and her morphs -- her raised arms' among them -- have put a point,
    // before her breath and her soft body move it: laid straight after her morphs, which her soft body's patch, laid on
    // her before this one, follows with its own moves -- softBody.ts patchJiggle)
    if (masked) shader.vertexShader = shader.vertexShader.replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\nvec3 fabricMorphed = transformed;');
    // (after her bones: `transformed` is her posed place, in her mesh's own space)
    if (masked) shader.vertexShader = shader.vertexShader.replace('#include <skinning_vertex>', `${entry.low ? 'vFabricLow.xyz = transformed;\n' : ''}#include <skinning_vertex>\nvFabricAlong = dot(fabricRest.x >= fabricCutLimb.x ? fabricCutArmL : fabricCutArmR, vec4(transformed, 1.0));\n#ifdef USE_SKINNING\nif (fabricCutSide.w < 0.0 || (fabricCutSide.w == 0.0 && fabricCutStart.z > 0.0)) { vec4 fbr = bindMatrix * vec4(fabricMorphed, 1.0); vec3 fbC = (fabricCutChest * (bindMatrixInverse * (boneMatX * fbr * skinWeight.x + boneMatY * fbr * skinWeight.y + boneMatZ * fbr * skinWeight.z + boneMatW * fbr * skinWeight.w))).xyz; vFabricAlong = dot(fabricCutArmL, vec4(fbC, 1.0)); }\n#endif${entry.low ? `
{
  bool fabricLegLeft = fabricRest.x >= fabricLowAxis.x;
  vec4 fabricPosed = vec4(transformed, 1.0);
  float fabricByThigh = dot(fabricLegLeft ? fabricLowLegL[0] : fabricLowLegR[0], fabricPosed), fabricByShin = dot(fabricLegLeft ? fabricLowLegL[1] : fabricLowLegR[1], fabricPosed);
  vFabricLow.w = mix(fabricByThigh, fabricByShin, smoothstep(-1.0, 1.0, dot(fabricLegLeft ? fabricLowLegL[2] : fabricLowLegR[2], vec4(fabricRest, 1.0))));
}` : ''}`);
    // a top's cut for layer i: its line, and its bands -- a touch darker (or in the layer's edging colour), a seam
    // along their inner side. `fd`, how far inside the line this pixel is; `fm`, the same on the paint's scale.
    // EACH EDGE'S BAND IS ITS OWN: a collar's by how far the pixel is inside the neck opening's rim (`fn`, which the
    // drawings hold at their range: a collar's band is never wider), a cuff's or a hem's by how far it is inside that
    // edge (`fl`, as far as it is: a cuff may be wider than the drawings' range). Each is shaded by its own distance,
    // which runs on evenly across her: taken from the nearer of the two, the shade's edge was drawn where the nearer
    // one changed -- 3 cm from the rim, where the drawings' range ends -- as a dashed line all round her collar
    // (MEASURED 2026-11-14 in the room, the ringer).
    // A BAND IN A COLOUR OF ITS OWN (the layer's edging, `fabricCutEdge`): that colour in place of the fabric's, with
    // the fabric's own knit kept in it -- the pixel's light over the fabric's average light (w), held between about a
    // half and one and three quarters so a dark fabric's grain is not blown up under a light edging; with w 0, flat.
    // A HEM'S BAND IS ALWAYS THE TOP'S OWN FABRIC A SHADE DARKER (`topCut.SHIRT_HEM_BAND`): `edged`, how much of a band
    // takes the EDGING -- along a cut's hem and sleeves' line, its sleeves' share (with no band at its hem, all of it,
    // as before)
    const band = (d: string, b: string, i: number, edged = '') => `
          if (${b} > 0.0) {
            float fa = max(fwidth(${d}) * 0.75, 1e-7), fi = 1.0 - smoothstep(${b} - fa, ${b} + fa, ${d});
            if (fabricCutEdge${i}.w >= 0.0) ${edged ? '{ ' : ''}fc = mix(fc, fabricCutEdge${i}.rgb * (fabricCutEdge${i}.w > 0.0 ? clamp(dot(fc, vec3(0.2126, 0.7152, 0.0722)) * fabricCutEdge${i}.w, 0.45, 1.75) : 1.0), fi${edged ? ` * ${edged}` : ''});${edged ? ` fc *= 1.0 - fabricCutBand${i}.w * fi * (1.0 - ${edged}); }` : ''}
            else fc *= 1.0 - fabricCutBand${i}.w * fi;
            fc *= 1.0 - fabricCutSeam.x * (1.0 - smoothstep(fabricCutSeam.y, fabricCutSeam.y + fa, abs(${d} - ${b})));
          }`;
    // a top's DETAILS for layer i (topDetails.ts `detailOf`, formula for formula): drawn on its cloth after its bands --
    // the edging's colour (or the fabric darker) where it says, a button's tone, then its shade. Only in a program
    // compiled with details (`Patched.details`): without, not a character of the program changes
    const edgeColour = (i: number) => `(fabricCutEdge${i}.w >= 0.0 ? fabricCutEdge${i}.rgb * (fabricCutEdge${i}.w > 0.0 ? clamp(dot(fc, vec3(0.2126, 0.7152, 0.0722)) * fabricCutEdge${i}.w, 0.45, 1.75) : 1.0) : fc * ${DETAIL_LOOK.fallback})`;
    const detailLine = (i: number) => entry.details ? `
          if (fabricTopDetOn${i} > 0.5) {
            vec3 ft = fabricTopDetail(fabricTopDet${i}, fabricDetPlace.x, fabricDetPlace.y, fabricDetPlace.z, 1.0 - fabricCutValue.z, fn, fabricCutBand${i}.x, fabricDetPlace.w, fabricDetFacing);
            vec3 fe = ${edgeColour(i)};
            fc = mix(fc, fe, ft.y);
            fc = mix(fc, fabricTopDet${i}[6].w < 0.0 ? fe : vec3(fabricTopDet${i}[6].w), ft.z);
            fc *= ft.x;
          }` : '';
    // a BOTTOM's cut for layer i (bottomCut.ts `lowAt`, formula for formula): its waistband's line at this pixel's own
    // place (`fabricLowPlace`: its rest place and her skin's slip there), its legs' ends and tops by how far along her
    // leg the pixel is (`vFabricLow.w`). EACH EDGE IS ANTIALIASED BY ITS OWN SLOPE, as a top's: her leg's edges cut her
    // leg's skin alone (`fabricLegShare`), and the rest of her under a waistband is the garment whatever her legs do
    // (a stocking, which has no waistband, is on her leg's skin alone) -- but her ARM's skin, which hangs beside her
    // hips under any waistband and is never a bottom's (`fabricNotArm`). A band along each edge, as wide as its number
    // (`lowBand`); a waistband's stops at a level line above her cleft (`lowWaistBand`, `bottomCut.waistBanded`).
    // An edge's distance is held to the edge's own range before its slope is taken: far inside a garment the distance
    // is of no account, and between her legs -- where her axis comes out of her, and a waistband's line "at that place
    // round her" swings from pixel to pixel -- its slope is no pixel's width.
    // Which of her skin a pixel is, is read inside the triangle the pixel is drawn for (`vFabricLimb`: the vertex
    // shader's note says why).
    // AN UNDER-BELLY WAISTBAND'S HOOP (`bottomCut.stayAt`, `waistHeld`; the layer's `fabricLowSwing`: its hinge, the
    // cosine and the sine of its swing, its surface's room): once it has swung its waistband's distance is the nearer
    // of its line's and its hoop's (`fws`) -- the hoop's (`fhd`), how far the pixel stands under the swung surface AS
    // SHE IS SHAPED (`vFabricLow.xyz`) or under her crease on her skin (`bottomCut.underAt`: and, of her trunk's skin,
    // behind the cloth's front between her thighs), whichever is further inside -- and its cover is that distance's,
    // on her trunk's skin and her leg's alike. A waistband that is no hoop, and a hoop that has not swung (a sine of 0:
    // up to the size she was cut for), has `fws` its `fwd` itself: not a number of its cover differs. (A hoop's BAND is
    // its own table's at every size: `lowWaistBand`.)
    const lowBand = (d: string, b: string, weight: string, i: number) => `
          if (${b} > 0.0) {
            float fa = max(fwidth(${d}) * 0.75, 1e-7), fi = (1.0 - smoothstep(${b} - fa, ${b} + fa, ${d})) * ${weight};
            if (fabricCutEdge${i}.w >= 0.0) fc = mix(fc, fabricCutEdge${i}.rgb * (fabricCutEdge${i}.w > 0.0 ? clamp(dot(fc, vec3(0.2126, 0.7152, 0.0722)) * fabricCutEdge${i}.w, 0.45, 1.75) : 1.0), fi);
            else fc *= 1.0 - fabricLowBand${i}.w * fi;
            fc *= 1.0 - fabricCutSeam.x * ${weight} * (1.0 - smoothstep(fabricCutSeam.y, fabricCutSeam.y + fa, abs(${d} - ${b})));
          }`;
    // A WAISTBAND'S BAND (bottomCut.ts `waistBanded`: the same places): inside its line by less than its depth, AND OVER
    // THE FLOOR -- a level line above her cleft, antialiased by its own slope as each edge is. Under the floor nothing of
    // it is drawn, whatever the distance inside its line says there (between her legs it says anything). Its seam runs
    // along its inner edge over the floor, and along the floor where that cuts it.
    // A HOOP'S BAND IS TOLD BY ITS OWN TABLE (`bottomCut.bandInner`; Joshua, 2026-11-15: "the edging at 0% starts fading
    // as the belly gets bigger, needs to stay consistent no matter the belly%"): once the layer's is laid
    // (`fabricLowInnerOn`, `setFabricLowInner`) its band is the cloth OVER ITS INNER EDGE -- a height on her rest skin at
    // each turn round her (`fabricLowInnerAt`, at this pixel's `fabricLowAmong`), found on her skin as she is shaped so
    // that it lies the band's depth from the cloth's own edge at every size of belly. One edge, antialiased by its own
    // slope; no floor (the table is told where the line's distance says anything). Its seam is as wide ALONG HER SKIN
    // as any band's: its half-width in heights on her rest skin is that width times how fast the height changes along
    // her as she is shaped (`fabricLowSteep`: under her belly a millimetre of height is a centimetre of her).
    const bandTint = (i: number) => `if (fabricCutEdge${i}.w >= 0.0) fc = mix(fc, fabricCutEdge${i}.rgb * (fabricCutEdge${i}.w > 0.0 ? clamp(dot(fc, vec3(0.2126, 0.7152, 0.0722)) * fabricCutEdge${i}.w, 0.45, 1.75) : 1.0), fi);
            else fc *= 1.0 - fabricLowBand${i}.w * fi;`;
    const lowWaistBand = (i: number) => `
          if (fabricLowBand${i}.x > 0.0 && fabricLowInnerOn${i} > 0.5) {
            float fgo = mix(mix(fabricLowPlace.y - fabricLowInnerAt(${i}, fabricLowAmong), vFabricLow.y - fabricLowMoonAt(${i}, 1, vFabricLow.x - fabricLowAxis.x, fabricLowMoonW${i}.w), fmw), fabricLowBand${i}.x - ffd, ffw) + fabricLowBand${i}.x, fao = max(fwidth(fgo) * 0.75, 1e-7);
            float fg = fabricLowBand${i}.x - mix(fnd, fpd, fpw), fa = max(fwidth(fg) * 0.75, 1e-7), fi = smoothstep(-fa, fa, fg) * mix(smoothstep(-fao, fao, fgo), 1.0, fpw);
            ${bandTint(i)}
            float fs = fabricCutSeam.y * fabricLowSteep(fg);
            fc *= 1.0 - fabricCutSeam.x * (1.0 - smoothstep(fs, fs + fa, abs(fg)));
          } else if (fabricLowBand${i}.x > 0.0) {
            float fa = max(fwidth(fwd) * 0.75, 1e-7), fh = fabricLowPlace.y - fabricLowFloor, fg = max(fwidth(fh) * 0.75, 1e-7);
            float fin = 1.0 - smoothstep(fabricLowBand${i}.x - fa, fabricLowBand${i}.x + fa, fwd), fup = smoothstep(-fg, fg, fh), fi = fin * fup;
            ${bandTint(i)}
            fc *= 1.0 - fabricCutSeam.x * max(fup * (1.0 - smoothstep(fabricCutSeam.y, fabricCutSeam.y + fa, abs(fwd - fabricLowBand${i}.x))), fin * (1.0 - smoothstep(fabricCutSeam.y, fabricCutSeam.y + fg, abs(fh))));
          }`;
    // (in `lowLine`, `fnd`: HOW FAR FROM THE CLOTH'S EDGE ALONG HER SKIN AS SHE IS SHAPED -- each of the edge's parts' own
    // distance over how fast it changes along her, `fabricLowNear`, put together as the edge is: a hoop's band)
    const lowLine = (i: number) => `
        if (fabricLowOn${i} > 0.5) {
          float fwd = ${LOW_CUT.far.toFixed(1)}, fcw = 1.0;
          if (fabricLowLeg${i}.z > 0.5) { fwd = fabricLowInside(fabricLowWaist${i}, fabricLowPlace, fabricLowR, fabricLowAcross); fcw = fabricEdge(clamp(0.5 + fwd / (2.0 * fabricLowAxis.w), 0.0, 1.0)); }
          float fws = fwd, fhd = ${LOW_CUT.far.toFixed(1)}, fnw = fabricLowNear(fwd), fnd = fnw;
          if (fabricLowLeg${i}.z > 0.5 && fabricLowSwing${i}.z > 0.0) {
            fhd = fabricLowFold(fabricLowHoop(fabricLowStayAt(fabricLowWaist${i}, fabricLowSwing${i}, vFabricLow.xyz), fabricLowUnder(fabricLowPlace, vFabricLow.xyz, fabricLegShare)), vFabricLow.xyz, fabricLegShare);
            fws = fabricLowHeld(fwd, fhd);
            fnd = fabricLowHeld(fnw, fabricLowNear(fhd));
            fcw = fabricEdge(clamp(0.5 + fws / (2.0 * fabricLowAxis.w), 0.0, 1.0));
          }
          float fmw = 0.0;
          if (fabricLowLeg${i}.z > 0.5 && fabricLowMoonW${i}.z > 0.5) {
            fmw = fabricLowMoonShare(fabricLowMoonW${i}, vFabricLow.xyz);
            float fmt = fabricLowMoonAt(${i}, 0, vFabricLow.x - fabricLowAxis.x, fabricLowMoonW${i}.x) - vFabricLow.y;
            fws += (min(fws + fabricLowMoonW${i}.y, fmt) - fws) * fmw;
            fnd += (min(fnd + fabricLowMoonW${i}.y, fabricLowNear(fmt)) - fnd) * fmw;
            fcw = fabricEdge(clamp(0.5 + fws / (2.0 * fabricLowAxis.w), 0.0, 1.0));
          }
          float ffw = 0.0, ffd = 0.0;
          if (fabricLowLeg${i}.z > 0.5 && fabricLowSwing${i}.z > 0.0) {
            vec4 ffl = fabricLowFoldLine(fabricLowPlace, vFabricLow.xyz, fabricLegShare, fabricLowFront${i}.x, fabricLowFront${i}.y);
            ffw = ffl.y * ffl.x;
            ffd = ffl.z * fabricLowFoldStretch(fabricLowPlace);
            fws += (min(mix(fws, min(fwd, ffl.z), ffl.x), ffl.w) - fws) * ffl.y;
            fnd += (min(mix(fnd, min(fnw, fabricLowNearTo(ffl.z, ${LOW_CUT.nearFoldCap.toFixed(1)})), ffl.x), fabricLowNear(ffl.w)) - fnd) * ffl.y;
            fcw = fabricEdge(clamp(0.5 + fws / (2.0 * fabricLowAxis.w), 0.0, 1.0));
          }
          float fpw = 0.0, fpd = 0.0;
          if (fabricLowLeg${i}.z > 0.5 && fabricLowFront${i}.z > 0.0) {
            fpw = fabricLowFront${i}.z;
            float fpl = fabricLowPlane(vec4(fabricLowFront${i}.w, fabricLowWaist${i}.yzw), fabricLowSwing${i}, vFabricLow.xyz, fabricLegShare, fabricLowFront${i}.x);
            fws = mix(fws, fpl, fpw);
            fpd = fabricLowNearTo(fpl, 1.0);
            fcw = fabricEdge(clamp(0.5 + fws / (2.0 * fabricLowAxis.w), 0.0, 1.0));
          }
          // (a leg opening shaped round the thigh is cut where it lies on the skin, but squatting: \`bottomCut.legSides\`, \`setFabricLowOnSkin\`)
          float fle = fabricLowLeg${i}.x + fabricLowOpenAt(fabricLowOpen${i}) - (fabricLowOpen${i} == vec4(0.0) ? vFabricLow.w : mix(vFabricLow.w, fabricLowRestAlong(fabricLowPlace), fabricLowOnSkin)), fls = vFabricLow.w - fabricLowLeg${i}.y - (fabricLowLeg${i}.w > 0.5 ? fabricLowOpenAt(fabricLowOpen${i}) : 0.0);
          float flg = fabricEdge(clamp(0.5 + fle / (2.0 * fabricLowAxis.w), 0.0, 1.0)) * fabricEdge(clamp(0.5 + fls / (2.0 * fabricLowAxis.w), 0.0, 1.0));${entry.accents ? `
          fae${i}.w = fws; fael${i} = fle;` : ''}
          // (a CUT beside it -- the catsuit, \`topCut.isCatsuit\`: its cut is all of it but its legs' ends, which are these)
          fe${i} = fe${i} >= 0.0 ? min(fe${i}, mix(1.0, flg, fabricLegShare)) : fcw * mix(fabricLowLeg${i}.z, flg, fabricLegShare) * fabricNotArm;${lowWaistBand(i)}${lowBand('fle', `fabricLowBand${i}.y`, 'fabricLegShare', i)}${lowBand('fls', `fabricLowBand${i}.z`, 'fabricLegShare', i)}
        }`;
    const cutLine = (i: number, neckOnly: boolean) => `
          float fn = fabricCutValue.x;${band('fn', `fabricCutBand${i}.x`, i)}
          ${neckOnly ? 'float fd = fn;' : `float fl = fabricCutValue.y;
          float fbl = mix(fabricCutBand${i}.z, fabricCutBand${i}.y, fabricCutValue.z), fbe = fabricCutBand${i}.z > 0.0 ? fabricCutValue.z : 1.0;${band('fl', 'fbl', i, 'fbe')}
          float fd = min(fn, fl);`}${detailLine(i)}`;
    // HER ACCENTS on layer i (accents.ts, accentShapes.ts): drawn over the piece's own cloth -- after its bands and its
    // details, before the piece is laid on her by its own cover -- so an accent is never past the piece's own edges. Each
    // is a signed distance at this pixel's own place on her rest skin with her slip pulled back (as a drawn bottom's
    // waistband: \`fabricLowPlace\`'s), held to a few hand-widths before its slope is taken (an accent's measure is of no
    // account far from its edge, and where a part stops applying it jumps), its edge antialiased by its own slope as every
    // edge here is; its border (a band just outside its edge) under it. A PIPING runs along one of the piece's own edges
    // (\`fae\`: its neck opening, its sleeve's end or its hem, its waistband; \`fael\`: its legs' ends), its sleeve's and
    // its hem's by her arm's share. Each laid in its own colour on the piece's own knit (the edging's way: its light over
    // the fabric's average, held), and with its own finish where it has one (\`faf\`, mixed by its cover).
    // (A SHEET IN A TOP'S FABRIC -- her cleavage bridge -- takes the accents of the layer it belongs to, at its own rest
    // place: it spans her cleavage, where a two-tone's or the cups' colour would otherwise stop at its edges)
    const accentLoop = (i: number, sheet = false) => `
        if (fabricAccentRange${i}.y > 0.5) {
          // (her pulled slip is her middle's alone, and nothing past its ends: taken less toward them, none at them)
          float fas = ${sheet ? '0.0' : 'fabricAccentSlipShare(vFabricPos.y) * (1.0 - fabricShowRegions)'};
          vec3 faq = ${sheet ? 'vFabricPos' : 'vFabricPos + vFabricTint.xyz * fas'};
          // (how many times as long across her as at rest her skin is there: the slip's fourth number is how much LONGER)
          float fax = ${sheet ? '1.0' : '1.0 + max(vFabricTint.w * fas, -0.5)'};
          float fal = dot(fc, vec3(0.2126, 0.7152, 0.0722));
          // (how far inside her arm this place is, by place alone -- her armhole, not her limb row: accentShapes.ts ACCENT_ARMSCYE)
          float fam = fabricAccentArmDistance(faq, vFabricNrm);
          for (int k = 0; k < ${entry.accents}; k++) {
            if (float(k) >= fabricAccentRange${i}.y) break;
            int j = (int(fabricAccentRange${i}.x + 0.5) + k) * ${ACCENT_VEC4};
            vec4 a0 = fabricAccents[j], a1 = fabricAccents[j + 1], a2 = fabricAccents[j + 2], a3 = fabricAccents[j + 3], a4 = fabricAccents[j + 4], a5 = fabricAccents[j + 5];
            float d, w = 1.0;
            if (a0.x > 3.5 && a0.x < 4.5) {
              float e = a3.w < 0.5 ? fae${i}.x : a3.w < 1.5 ? fae${i}.y : a3.w < 2.5 ? fae${i}.z : a3.w < 3.5 ? fae${i}.w : fael${i};
              w = a3.w > 0.5 && a3.w < 1.5 ? faa${i} : a3.w > 1.5 && a3.w < 2.5 ? 1.0 - faa${i} : 1.0;
              d = a2.x - abs(e - a2.w - a2.x);
            } else d = fabricAccentDistance(a0, a1, a2, faq, fam, fax);
            d = clamp(d, ${(-ACCENT_HOLD).toFixed(3)}, ${ACCENT_HOLD.toFixed(3)});
            float fa = max(fwidth(d) * 0.75, 1e-6);
            if (a4.w > 0.5) { float fb = smoothstep(-fa, fa, d + a2.z) * w; fc = mix(fc, fabricAccentOn(a4.rgb, fal, fabricAccentRange${i}.z), fb); faf${i} = mix(faf${i}, a5.w > 0.5 ? vec4(a5.xyz, 1.0) : faf${i}, fb); }
            float fi = smoothstep(-fa, fa, d) * w;
            fc = mix(fc, fabricAccentOn(a3.rgb, fal, fabricAccentRange${i}.z), fi);
            faf${i} = mix(faf${i}, a5.w > 0.5 ? vec4(a5.xyz, 1.0) : faf${i}, fi);
          }
        }`;
    // a layer's finish as its cloth takes it (\`fabricFinish\`: roughness or -1 for the fabric's own, metalness, shimmer, 1
    // where it has one)
    const finishOf = (i: number) => `vec4(fabricFinish${i}.x >= 0.0 ? fabricFinish${i}.x : fabricRough${i}, fabricFinish${i}.yzw)`;
    const sample = (i: number) => `
      if (fabricOn${i} > 0.5) {
        vec3 fq = ${masked ? `(vFabricPos + vFabricSlip * fabricFieldOn${i})` : 'vFabricPos'} / fabricTile${i};
        vec3 fc = texture2D(fabricMap${i}, fq.zy).rgb * fw.x + texture2D(fabricMap${i}, fq.xz).rgb * fw.y + texture2D(fabricMap${i}, fq.xy).rgb * fw.z;
        ${masked
          // a CRISP edge (Joshua, 2026-10-22: "need to add defined cloth edges... not like a solid line boundary of the
          // clothing, but something fussy and has streaks at the ends"): the paint is stored per vertex, and blending
          // across its soft ramp drew a fuzzy band with streaks along long triangles. The edge is now the line where the
          // ramp crosses one half, drawn one pixel wide whatever the distance (fwidth), so a neckline, a sleeve end and a
          // hem read as a seam. Painted hosiery's cover is a perceived amount: 50% reads as half-covered skin, not the
          // faint tint a linear mix gives
          // (a designed garment's layer ends where its field crosses the layer's level instead, and its weave is laid
          // by the same slip-free place: `FabricLayer.field`)
          // (a top's cut: the layer ends where its drawings, its sleeves' ends and its hem say, at this pixel's own
          // rest place: `FabricLayer.cut`)
          // (EACH OF A CUT'S EDGES IS ANTIALIASED BY ITS OWN SLOPE, and the layer is there where both have it. A
          // sleeveless top has her arm's skin bare by a distance of a metre and more, which comes in across the one row
          // of her triangles that joins her arm to her trunk: taken as one distance, the nearer of the two, its slope
          // there was some twenty ranges a pixel, and the edge function -- which draws a line a pixel wide by that
          // slope -- put a third of the cloth on the first pixel of it, on skin both edges have bare. MEASURED
          // 2026-11-15 in the room, the tank: a dotted hairline in the top's shade down the front of each shoulder,
          // stepped as her triangles are)
          ? `${entry.accents ? `vec4 fae${i} = vec4(1e3), faf${i} = ${finishOf(i)}; float fael${i} = 1e3, faa${i} = 0.0;
        ` : ''}float fm${i} = fabricFieldOn${i} > 0.5 ? fabricFieldValue + 0.5 - fabricFieldLevel${i} : ${i < 3 ? `vFabricMask[${i}]` : `vFabricMask2[${i - 3}]`};
        float fe${i} = -1.0;
        if (fabricCutOn${i} > 0.5) {${cutLine(i, false)}${entry.accents ? `
          fae${i}.xyz = vec3(fn, fl, fl); faa${i} = fabricCutValue.z;` : ''}
          fm${i} = 0.5 + fd / (2.0 * fabricCutDepth.w);
          fe${i} = min(fabricEdge(0.5 + fn / (2.0 * fabricCutDepth.w)), fabricEdge(0.5 + fl / (2.0 * fabricCutDepth.w)));
          if (fabricFieldOn${i} > 0.5) fe${i} = min(fe${i}, mix(fabricEdge(fabricFieldValue + 0.5 - fabricFieldLevel${i}), 1.0, smoothstep(0.4, 0.6, vFabricLimb)));
        }${entry.low ? lowLine(i) : ''}${entry.accents ? accentLoop(i) : ''}
        float fk = (fe${i} < 0.0 ? fabricEdge(fm${i}) : fe${i}) * (1.0 - pow(1.0 - fabricOpacity${i}, 2.2)) * (1.0 - fabricEdge(vFabricAux.x) * step(abs(fabricHangLayer - ${i}.0), 0.5)) * (1.0 - fabricEdge(vFabricAux.y) * step(abs(fabricUnderLayer - ${i}.0), 0.5));\n        diffuseColor.rgb = mix(diffuseColor.rgb, fc, fk);`
          : cut
            // a sheet in a top's fabric (her cleavage bridge): it ends at the cut's rim as her skin's paint does, and
            // is there only inside it
            ? `${entry.accents ? `vec4 fae${i} = vec4(1e3), faf${i} = ${finishOf(i)}; float fael${i} = 1e3, faa${i} = 0.0;
        ` : ''}float fk = 1.0;
        if (fabricCutOn${i} > 0.5) {${cutLine(i, true)}
          fk = fabricEdge(0.5 + fd / (2.0 * fabricCutDepth.w));${entry.accents ? `
          fae${i}.x = fn;` : ''}
        }${entry.accents ? accentLoop(i, true) : ''}
        diffuseColor.rgb = mix(diffuseColor.rgb, fc, ${i === 0 ? '1.0' : 'fk'});\n        fabricCover = max(fabricCover, fk);\n        diffuseColor.a *= fabricOpacity${i};`
            : `float fk = 1.0;\n        diffuseColor.rgb = fc;\n        diffuseColor.a *= fabricOpacity${i};`}
        ${entry.finish ? `if (fabricRough${i} >= 0.0) {
          vec4 fff = ${(masked || cut) && entry.accents ? `faf${i}` : finishOf(i)};
          fabricRoughness = fabricMatte > 0.0 ? mix(fabricRoughness, fff.x, fk) : fff.x;
          fabricMetal = mix(fabricMetal, fff.y, fk); fabricShimmer = mix(fabricShimmer, fff.z, fk); fabricStudio = mix(fabricStudio, fff.w, fk);
          fabricMatte = max(fabricMatte, fk);
        }` : `if (fabricRough${i} >= 0.0) { fabricMatte = max(fabricMatte, fk); fabricRoughness = fabricRough${i}; }`}
      }`;
    shader.fragmentShader = [
      'varying vec3 vFabricPos;', 'varying vec3 vFabricNrm;', ...(masked ? ['varying vec3 vFabricMask;', ...(layers > 3 ? ['varying vec3 vFabricMask2;'] : []), 'varying vec4 vFabricTint;', 'uniform float fabricShowRegions;', 'varying float vFabricDetailKeep;', 'varying vec3 vFabricAux;', 'centroid varying float vFabricLimb;', 'varying float vFabricAlong;', 'uniform float fabricHangLayer;', 'uniform float fabricUnderLayer;',
        'varying vec3 vFabricSlip;', 'uniform highp sampler3D fabricFieldMap;', 'uniform vec3 fabricFieldScale;', 'uniform vec3 fabricFieldOffset;', 'uniform float fabricFieldOpen;', ...idx.flatMap((i) => [`uniform float fabricFieldOn${i};`, `uniform float fabricFieldLevel${i};`]),
        // a designed garment's field at this pixel's own place on her skin (where the garment was designed: her rest
        // place, her points' slip taken off and their carry to the garment's pose added); nothing outside its block
        `float fabricFieldAt() {
          vec3 c = (vFabricPos + vFabricSlip) * fabricFieldScale + fabricFieldOffset;
          // (a one-piece's, fabricFieldOpen: over its block all of her is the garment -- her hips' sides and her seat
          // are her leg's skin by her bones, and reach above it; beside and under it her trunk is and her legs are not)
          if (!(all(greaterThan(c, vec3(0.0))) && all(lessThan(c, vec3(1.0))))) return fabricFieldOpen > 0.5 && (c.y >= 1.0 || vFabricLimb > -0.5) ? 1.0 : 0.0;
          return textureLod(fabricFieldMap, c, 0.0).r;
        }`,
        ] : cut ? ['varying vec3 vFabricSlip;'] : []),
      // where the paint's ramp crosses one half, antialiased over about a pixel
      ...(cut ? ['float fabricEdge(float m) { float w = max(fwidth(m) * 0.75, 0.002); return smoothstep(0.5 - w, 0.5 + w, m); }',
        'uniform sampler2D fabricCutMap;', 'uniform vec4 fabricCutRect;', 'uniform vec4 fabricCutDepth;', 'uniform vec4 fabricCutLimb;', 'uniform vec2 fabricCutSeam;',
        'uniform vec4 fabricCutSide;', 'uniform vec3 fabricCutStart;', 'uniform float fabricCutHem;', 'uniform float fabricCutSkinShare;', 'uniform vec4 fabricCutStrap;', 'uniform vec4 fabricCutStrapAxis;', 'uniform vec4 fabricCutReach;',
        ...idx.flatMap((i) => [`uniform float fabricCutOn${i};`, `uniform vec4 fabricCutBand${i};`, `uniform vec4 fabricCutEdge${i};`]),
        // a top's cut at this pixel's own place (topCut.ts `cutAt`): x, how far inside its neck opening's rim -- looked
        // up where the pixel stands about her frame (its rest place and its movement off her frame, `fabricSlip`), in her
        // front's drawing or her back's by whether that place is in front of her middle depth; y, how far inside its
        // sleeve's end (her arm's skin: `vFabricAlong`, her arm's bone's measure) or its hem (the rest of her); z, which
        // of those two (1 her arm's). HER SIDE'S DRAWING -- the picture's alpha, read at the place's depth ahead of her
        // shoulder joints and its height, on skin further out from her middle than the drawing comes in at: AN OUTLINE'S
        // ARMSCYE (topCut.ts `armscyeAt`, `smoothMax`; w over 0) covers as well (and, a camisole's, under the line its
        // bodice falls away by); A BANDEAU'S ARMHOLES (`armholeAt`, `smoothMin`; w under 0) take the cloth off. The
        // corner between the two is rounded
        // (A CROP TOP'S SIDE STRAPS -- topCut.ts SIDE_STRAPS, strapAt: how far inside one a pixel is, read where her skin
        // was put on (her pulled slip, as a drawn bottom's waistband is), round the line fabricCutStrapAxis gives -- its
        // top's height and depth, its foot's -- fabricCutStrap.x round her from her front, its half width y, from z up to w)
        ...(masked ? [`float fabricCutStrapAt() {
          if (fabricCutStrap.y <= 0.0) return -1e9;
          vec3 q = vFabricPos + vFabricTint.xyz * (1.0 - fabricShowRegions);
          float t = clamp((q.y - fabricCutStrapAxis.x) / (fabricCutStrapAxis.z - fabricCutStrapAxis.x), 0.0, 1.0);
          float o = abs(q.x - fabricCutLimb.x), a = q.z * fabricCutLimb.w - mix(fabricCutStrapAxis.y, fabricCutStrapAxis.w, t);
          return min(min(fabricCutStrap.y - length(vec2(o, a)) * abs(atan(o, a) - fabricCutStrap.x), q.y - fabricCutStrap.z), fabricCutStrap.w - q.y);
        }`] : []),
        masked ? `vec3 fabricCutAt() {
          vec3 place = vFabricPos + vFabricSlip;
          vec4 c = texture2D(fabricCutMap, (place.xy - fabricCutRect.xy) * fabricCutRect.zw);
          float side = smoothstep(-fabricCutDepth.z, fabricCutDepth.z, place.z * fabricCutLimb.w - (fabricCutDepth.x + c.b * fabricCutDepth.y));
          float neck = (mix(c.g, c.r, side) * 255.0 - 127.5) / 127.5 * fabricCutDepth.w;
          if (fabricCutSide.w > 0.0) {
            float so = abs(place.x - fabricCutLimb.x), ss = fabricCutStart.y - fabricCutStart.z * max(0.0, so - fabricCutStart.x);
            float sw = smoothstep(fabricCutSide.y - fabricCutSide.z, fabricCutSide.y + fabricCutSide.z, so) * (1.0 - smoothstep(ss - fabricCutSide.z, ss + fabricCutSide.z, place.y));
            float sa = texture2D(fabricCutMap, (vec2(fabricCutLimb.x + place.z * fabricCutLimb.w - fabricCutSide.x, place.y) - fabricCutRect.xy) * fabricCutRect.zw).a;
            float arm = mix(-fabricCutDepth.w, (sa * 255.0 - 127.5) / 127.5 * fabricCutDepth.w, sw);
            float sh = max(fabricCutSide.w - abs(neck - arm), 0.0) / fabricCutSide.w;
            neck = max(neck, arm) + sh * sh * fabricCutSide.w * 0.25;
          }
          float a = smoothstep(0.4, 0.6, vFabricLimb);
          // (a ONE-PIECE has no hem -- its hem is told far under the floor -- and its trunk's distance from that, metres,
          // against a sleeve's own across the one row that joins her arm to her trunk was a slope of many ranges a
          // pixel: a dotted hairline down the front of each shoulder of the leotard. Both are held to a hand's width)
          // (a painted shirt's, \`FabricCut.skinHem\`: the higher of its two places -- level on her as she is shaped, and on
          // her skin -- rounded where they cross, 2 cm; level alone at her small bellies, \`SKIN_HEM_BELLY\`)
          float hv = vFabricSlip.y * min(fabricCutHem, 1.0), hs = vFabricTint.y * (1.0 - fabricShowRegions), hk = max(${SKIN_HEM_ROUND.toFixed(3)} - abs(hs - hv), 0.0) / ${SKIN_HEM_ROUND.toFixed(3)};
          float hd = vFabricPos.y + (fabricCutHem > 1.5 ? mix(hv, max(hv, hs) + hk * hk * ${(SKIN_HEM_ROUND / 4).toFixed(4)}, fabricCutSkinShare) : hv) - fabricCutLimb.z, sd = fabricCutLimb.y - vFabricAlong;
          if (fabricCutLimb.z < -1.0) { hd = min(hd, 0.12); sd = min(sd, 0.12); }
          // (A BANDEAU, a tube -- topCut.ts BANDEAU, bandeauArms: its top edge where its bones carry the point; its edge at
          // her arms, at her rest place, no further out from her middle than her trunk reaches on that side of her -- the
          // picture's alpha her left's, its green her right's, read in her side's view hung at fabricCutSide.x, about
          // fabricCutSide.y -- told as a sleeve's, with no band)
          if (fabricCutSide.w < 0.0) {
            vec4 fr = texture2D(fabricCutMap, (vec2(fabricCutLimb.x + vFabricPos.z * fabricCutLimb.w - fabricCutSide.x, vFabricPos.y) - fabricCutRect.xy) * fabricCutRect.zw);
            float lim = fabricCutSide.y + ((vFabricPos.x >= fabricCutLimb.x ? fr.a : fr.g) * 255.0 - 127.5) / 127.5 * fabricCutDepth.w - abs(vFabricPos.x - fabricCutLimb.x);
            return vec3(clamp(-vFabricAlong, -fabricCutDepth.w, fabricCutDepth.w), min(hd, lim), step(lim, hd));
          }
          // (A SLEEVELESS TEE'S ARMHOLE -- topCut.ts TEE_ARMHOLE, armholeAt, armholeLimb: seen from her side at her rest place, a
          // rounded U about fabricCutSide.x ahead and fabricCutSide.y high (open above), fabricCutSide.z and fabricCutStart.x
          // its half width and height, past a gate out from her middle from fabricCutStart.y at its top to fabricCutStart.z at its
          // foot; her trunk's skin and her arm's alike take its edge, told as a hem's (no sleeve's band in patches over her
          // shoulder where her arm's skin is). Laid where fabricCutSide.w is 0 and fabricCutStart.z over 0)
          if (fabricCutSide.w == 0.0 && fabricCutStart.z > 0.0) {
            float ho = abs(vFabricPos.x - fabricCutLimb.x), hu = vFabricPos.z * fabricCutLimb.w, hy = vFabricPos.y;
            float he = pow(pow(abs(hu - fabricCutSide.x) / fabricCutSide.z, ${TEE_ARMHOLE.power.toFixed(1)}) + pow(max(0.0, fabricCutSide.y - hy) / fabricCutStart.x, ${TEE_ARMHOLE.power.toFixed(1)}), ${(1 / TEE_ARMHOLE.power).toFixed(6)});
            float hin = (1.0 - he) * min(fabricCutSide.z, fabricCutStart.x);
            float hg = mix(fabricCutStart.z, fabricCutStart.y, clamp((hy - fabricCutReach.z) / (fabricCutSide.y + fabricCutStart.x - fabricCutReach.z), 0.0, 1.0)), hgo = ho - hg;
            float hk = ${TEE_ARMHOLE.round.toFixed(3)} * fabricCutSide.z, hm = max(hk - abs(hin - hgo), 0.0) / hk, hole = min(hin, hgo) - hm * hm * hk * 0.25;
            // (over its level: her trunk's skin its hem and the hole, her arm's the oblong less the hole, kept apart inside its rim
            // past the gate -- told as the oblong less the hole alone it was nothing on both sides of that rim, and the edge's
            // antialiasing drew a faint line round her upper arm. Under its level -- where her bones carry the pixel, about her
            // chest, vFabricAlong, as a bandeau's top edge -- both by her trunk's reach (fabricCutReach.x her shoulder joints'
            // depth, y the reach the picture's alpha's middle byte stands for), not by her bones: TEE_ARMHOLE, armholeLimb)
            float ht = clamp(hgo / hk, 0.0, 1.0), U = fabricCutReach.w;
            float trunkUp = min(hd, -hole), armUp = min(-hole, hin - ${TEE_ARMHOLE.apart.toFixed(4)} * U * ht * ht * (3.0 - 2.0 * ht));
            vec4 fr = texture2D(fabricCutMap, (vec2(fabricCutLimb.x + vFabricPos.z * fabricCutLimb.w - fabricCutReach.x, hy) - fabricCutRect.xy) * fabricCutRect.zw);
            float reach = fabricCutReach.y + (fr.a * 255.0 - 127.5) / 127.5 * fabricCutDepth.w, under = -vFabricAlong;
            float hinL = min(hin, -under), hc = ${TEE_ARMHOLE.corner.toFixed(4)} * U, la = min(hinL, -hgo), lb = min(-hinL, reach - ho), ln = max(hc - abs(la - lb), 0.0) / hc, low = max(la, lb) + ln * ln * hc * 0.25;
            float trunkLow = min(hd, max(low, under - ${TEE_ARMHOLE.far.toFixed(4)} * U)), armLow = min(hd, low);
            float hw = smoothstep(fabricCutReach.z + ${(TEE_ARMHOLE.above - TEE_ARMHOLE.blend).toFixed(4)} * U, fabricCutReach.z + ${(TEE_ARMHOLE.above + TEE_ARMHOLE.blend).toFixed(4)} * U, hy);
            return vec3(neck, mix(max(mix(trunkLow, trunkUp, hw), fabricCutStrapAt()), mix(armLow, armUp, hw), a), 0.0);
          }
          return vec3(neck, mix(max(hd, fabricCutStrapAt()), sd, a), a);
        }`
          // (a sheet across her front: her front's drawing alone)
          : `vec3 fabricCutAt() {
          vec4 c = texture2D(fabricCutMap, (vFabricPos.xy + vFabricSlip.xy - fabricCutRect.xy) * fabricCutRect.zw);
          return vec3((c.r * 255.0 - 127.5) / 127.5 * fabricCutDepth.w, 0.0, 0.0);
        }`] : []),
      // a top's details: their code, and where a pixel is for them -- out from her middle, its height, how much it is
      // on her front (as fabricCutAt blends her two drawings; a sheet across her front: all), half a pixel
      ...(cut && entry.details ? [topDetailGlsl(), ...idx.flatMap((i) => [`uniform float fabricTopDetOn${i};`, `uniform vec4 fabricTopDet${i}[${DETAIL_PACK / 4}];`]),
        masked ? `vec4 fabricDetailPlace() {
          vec3 place = vFabricPos + vFabricSlip;
          vec4 c = texture2D(fabricCutMap, (place.xy - fabricCutRect.xy) * fabricCutRect.zw);
          float front = smoothstep(-fabricCutDepth.z, fabricCutDepth.z, place.z * fabricCutLimb.w - (fabricCutDepth.x + c.b * fabricCutDepth.y));
          return vec4(place.x - fabricCutLimb.x, place.y, front, max(length(fwidth(place.xy)), 1e-7) * 0.75);
        }` : `vec4 fabricDetailPlace() {
          vec2 place = vFabricPos.xy + vFabricSlip.xy;
          return vec4(place.x - fabricCutLimb.x, place.y, 1.0, max(length(fwidth(place)), 1e-7) * 0.75);
        }`] : []),
      // a drawn bottom: her measures, each layer's own cut, and the functions (bottomCut.ts `lowGlsl`)
      ...(masked && entry.low ? ['varying vec4 vFabricLow;', 'uniform vec4 fabricLowAxis;', 'uniform vec4 fabricLowSpineA;', 'uniform vec4 fabricLowSpineB;', 'uniform float fabricLowFloor;', 'uniform vec4 fabricLowStay;', `uniform float fabricLowCrease[${CREASE_STEPS}];`, 'uniform vec4 fabricLowTurn;', `uniform vec4 fabricLowInner[${(BAND_STEPS / 4) * layers}];`, 'uniform vec4 fabricLowMoonK;', 'uniform vec4 fabricLowFrontK;', 'uniform vec4 fabricLowFoldK;', 'uniform float fabricLowFoldT[16];', 'uniform float fabricLowFoldS[16];', 'uniform vec4 fabricLowSideL[3];', 'uniform vec4 fabricLowSideR[3];', 'uniform float fabricLowOnSkin;', 'uniform vec4 fabricLowGusset;', `uniform vec4 fabricLowMoon[${((2 * MOON_STEPS) / 4) * layers}];`,
        ...idx.flatMap((i) => [`uniform float fabricLowOn${i};`, `uniform vec4 fabricLowWaist${i};`, `uniform vec4 fabricLowLeg${i};`, `uniform vec4 fabricLowBand${i};`, `uniform vec4 fabricLowSwing${i};`, `uniform float fabricLowInnerOn${i};`, `uniform vec4 fabricLowMoonW${i};`, `uniform vec4 fabricLowFront${i};`, `uniform vec4 fabricLowOpen${i};`]), lowGlsl()] : []),
      ...idx.flatMap((i) => [`uniform float fabricOn${i};`, `uniform sampler2D fabricMap${i};`, `uniform float fabricTile${i};`, `uniform float fabricOpacity${i};`, `uniform float fabricRough${i};`]),
      // a finish (fabricFinish.ts) and her accents (accentShapes.ts): in a program compiled with them alone
      ...(entry.finish ? ['uniform float fabricFlakeCell;', ...idx.map((i) => `uniform vec4 fabricFinish${i};`), finishGlsl()] : []),
      ...((masked || cut) && entry.accents ? [`uniform vec4 fabricAccents[${entry.accents * ACCENT_VEC4}];`, ...idx.map((i) => `uniform vec4 fabricAccentRange${i};`), accentGlsl(),
        // (an accent's colour on the piece's own knit: its light over the fabric's average, held -- an edging's way; knit 0, flat)
        'vec3 fabricAccentOn(vec3 c, float light, float knit) { return knit > 0.0 ? c * clamp(light * knit, 0.45, 1.75) : c; }'] : []),
      shader.fragmentShader,
    ].join('\n').replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, fabricRoughness, fabricMatte);${entry.finish ? `\nroughnessFactor = mix(roughnessFactor, ${FINISH.flakeRoughness.toFixed(3)}, fabricFlake.w * fabricMatte);` : ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, ${entry.finish ? 'fabricMetal' : '0.0'}, fabricMatte);`)
      // (a FINISH: its flakes' tilt on the surface's facing, and a soft studio in its reflection -- the room has no
      // environment to reflect: fabricFinish.ts says why -- where a piece with a finish of its own covers her)
      .replace('#include <normal_fragment_maps>', entry.finish ? '#include <normal_fragment_maps>\nnormal = normalize(normal + fabricFlake.xyz * fabricFlake.w * fabricMatte);' : '#include <normal_fragment_maps>')
      .replace('#include <lights_fragment_maps>', entry.finish ? '#include <lights_fragment_maps>\n#if defined( RE_IndirectSpecular )\nradiance += fabricFinishStudio(reflect(-geometryViewDir, geometryNormal), material.roughness, viewMatrix) * fabricStudio * fabricMatte;\n#endif' : '#include <lights_fragment_maps>')
      // fabric covers her skin's own texture: under paint the skin's normal map (pores, and the relief of her nipples
      // and navel) gives way to the smooth surface, except near those details, where DETAIL THROUGH PAINT says how much
      .replace('#include <normal_fragment_maps>', masked ? '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, fabricMatte * (1.0 - vFabricDetailKeep)));' : '#include <normal_fragment_maps>')
      .replace('#include <map_fragment>', `#include <map_fragment>
    float fabricMatte = 0.0, fabricRoughness = 1.0;${entry.finish ? `
    float fabricMetal = 0.0, fabricShimmer = 0.0, fabricStudio = 0.0; vec4 fabricFlake = vec4(0.0);` : ''}
    {
      vec3 fw = pow(abs(normalize(vFabricNrm)), vec3(8.0));
      fw /= max(fw.x + fw.y + fw.z, 1e-5);
      ${masked ? `float fabricFieldValue = ${idx.map((i) => `fabricFieldOn${i}`).join(' + ')} > 0.5 ? fabricFieldAt() : 0.0;` : ''}
      ${cut ? `bool fabricCutWorn = ${idx.map((i) => `fabricCutOn${i}`).join(' + ')} > 0.5;
      vec3 fabricCutValue = fabricCutWorn ? fabricCutAt() : vec3(0.0);${masked ? '' : '\n      float fabricCover = 0.0;'}${entry.details ? `
      vec4 fabricDetPlace = fabricCutWorn ? fabricDetailPlace() : vec4(0.0);
      float fabricDetFacing = normalize(vFabricNrm).z * fabricCutLimb.w;` : ''}` : ''}${masked && entry.low ? `
      vec3 fabricLowPlace = vFabricPos + vFabricTint.xyz * (1.0 - fabricShowRegions);
      vec3 fabricLowR = fabricLowRound(fabricLowPlace);
      float fabricLowAmong = fabricLowTurnAt(fabricLowPlace);
      float fabricLowAcross = vFabricTint.w * (1.0 - fabricShowRegions);
      float fabricLegShare = smoothstep(0.4, 0.6, -vFabricLimb), fabricNotArm = 1.0 - smoothstep(0.4, 0.6, vFabricLimb);` : ''}
      ${idx.map(sample).join('\n')}
      ${cut && !masked ? 'if (fabricCutWorn) { if (fabricCover < 0.004) discard; diffuseColor.a *= fabricCover; }' : ''}
      ${masked ? 'if (fabricShowRegions > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vFabricTint.rgb, 0.78 * vFabricTint.a);' : ''}${entry.finish ? `
      fabricFlake = fabricFinishFlake(vFabricPos, fabricFlakeCell, fabricShimmer);` : ''}
    }`);
  };
  material.customProgramCacheKey = function () { return `${cacheKey.call(this)}|fabric-${layers}${masked ? '-painted' : cut ? '-cut' : ''}-v19${entry.details ? '-detail' : ''}${entry.low ? '-low' : ''}${entry.finish ? '-fin' : ''}${entry.accents ? `-acc${entry.accents}` : ''}`; };
  material.needsUpdate = true;
  const entry: Patched = { uniforms, layers, masked, cut, details: false, low: false, finish: false, accents: 0, accentData: Array.from({ length: layers }, () => null) };
  patched.set(material, entry);
  return entry;
}

/**
 * Her skin's material in the fabric's program with nothing painted on her yet -- as her first painted layer would leave
 * it, the layer aside. For what reads her rest place in her own shader and can not wait for paint: her face's layer
 * under a shaped face (`faceRig.ts`). Nothing where the program is already on.
 */
export function ensureSkinFabric(mesh: THREE.Mesh, material: THREE.Material, opts: { readonly layers: number; readonly rest: ShapeFields | null }): void {
  ensureRest(mesh.geometry as THREE.BufferGeometry, opts.rest);
  patch(material, opts.layers, true);
  ensureHang(mesh.geometry as THREE.BufferGeometry);
}

/**
 * Put `layer` (or nothing) into layer `index` of `material` on `mesh`. `masked` is the body's painting; `layers` how
 * many the material holds (fixed by its first call).
 */
export function setFabricLayer(mesh: THREE.Mesh, material: THREE.Material, index: number, layer: FabricLayer | null, opts: { readonly layers: number; readonly masked: boolean; readonly rest: ShapeFields | null; readonly cut?: boolean }): void {
  if (!layer?.texture && !patched.has(material)) return; // nothing to take off a material never dressed
  ensureRest(mesh.geometry as THREE.BufferGeometry, opts.rest);
  const { uniforms, masked, cut } = patch(material, opts.layers, opts.masked, opts.cut);
  if (masked) ensureHang(mesh.geometry as THREE.BufferGeometry);
  const on = !!layer?.texture;
  // a top's cut: this layer's own line and its bands
  if (cut) {
    const c = on ? layer?.cut ?? null : null;
    uniforms[`fabricCutOn${index}`].value = c ? 1 : 0;
    if (c) {
      (uniforms[`fabricCutBand${index}`].value as THREE.Vector4).set(c.band[0], c.band[1], c.band[2], c.shade);
      const e = c.edging ?? null;
      (uniforms[`fabricCutEdge${index}`].value as THREE.Vector4).set(e ? e.colour[0] : 0, e ? e.colour[1] : 0, e ? e.colour[2] : 0, e ? Math.max(0, e.knit) : -1);
    }
    const d = c?.detail ?? null;
    if (d) withDetails(material);
    if (patched.get(material)?.details) {
      uniforms[`fabricTopDetOn${index}`].value = d ? 1 : 0;
      if (d) (uniforms[`fabricTopDet${index}`].value as THREE.Vector4[]).forEach((v, k) => v.set(d.pack[k * 4], d.pack[k * 4 + 1], d.pack[k * 4 + 2], d.pack[k * 4 + 3]));
    }
  }
  // a bottom's cut: this layer's own waistband, legs and bands
  if (masked) {
    const w = on ? layer?.low ?? null : null;
    if (w) withLow(material);
    if (patched.get(material)?.low) {
      uniforms[`fabricLowOn${index}`].value = w ? 1 : 0;
      if (!w) { (uniforms[`fabricLowOpen${index}`].value as THREE.Vector4).set(0, 0, 0, 0); uniforms[`fabricLowInnerOn${index}`].value = 0; (uniforms[`fabricLowMoonW${index}`].value as THREE.Vector4).set(0, 0, 0, 0); }
      if (w) {
        (uniforms[`fabricLowWaist${index}`].value as THREE.Vector4).fromArray(w.waist ?? [0, 0, 0, 0]);
        // (a hoop's hinge; how far it has swung is laid as she is shaped, `setFabricLowSwing`: a waistband that is
        // no hoop has not swung)
        const swung = uniforms[`fabricLowSwing${index}`].value as THREE.Vector4, hinge = w.waist ? w.hinge ?? null : null;
        if (hinge === null) { swung.set(0, 1, 0, 0); uniforms[`fabricLowInnerOn${index}`].value = 0; (uniforms[`fabricLowMoonW${index}`].value as THREE.Vector4).set(0, 0, 0, 0); } else swung.x = hinge;
        // (legwear's top slanted round the thigh rides in its opening's numbers -- legwear has feet, and no leg's end to
        // shape -- the leg's fourth number saying so: `bottomCut.LowSpec.topOpen`)
        const topOpen = w.end === null && w.start !== null ? w.topOpen ?? null : null;
        (uniforms[`fabricLowLeg${index}`].value as THREE.Vector4).set(w.end ?? LOW_CUT.far, w.start ?? -LOW_CUT.far, w.waist ? 1 : 0, topOpen ? 1 : 0);
        { const o = w.end !== null ? w.open ?? null : topOpen; (uniforms[`fabricLowOpen${index}`].value as THREE.Vector4).set(o ? o[0] : 0, o ? o[1] : 0, o ? o[2] : 0, o && w.end !== null ? w.gusset ?? 0 : 0); }
        (uniforms[`fabricLowBand${index}`].value as THREE.Vector4).set(w.band[0], w.band[1], w.band[2], w.shade);
        const e = w.edging ?? null;
        (uniforms[`fabricCutEdge${index}`].value as THREE.Vector4).set(e ? e.colour[0] : 0, e ? e.colour[1] : 0, e ? e.colour[2] : 0, e ? Math.max(0, e.knit) : -1);
      }
    }
  }
  // a designed garment's field
  const field = masked && on ? layer?.field ?? null : null;
  uniforms[`fabricFieldOn${index}`].value = field ? 1 : 0;
  uniforms[`fabricFieldLevel${index}`].value = field?.level ?? 0.5;
  if (field) {
    uniforms.fabricFieldMap.value = field.texture;
    (uniforms.fabricFieldScale.value as THREE.Vector3).fromArray(field.scale);
    (uniforms.fabricFieldOffset.value as THREE.Vector3).fromArray(field.offset);
    uniforms.fabricFieldOpen.value = field.open ? 1 : 0;
  }
  uniforms[`fabricOn${index}`].value = on ? 1 : 0;
  uniforms[`fabricMap${index}`].value = layer?.texture ?? null;
  uniforms[`fabricTile${index}`].value = Math.max(1e-4, layer?.tile ?? 1);
  uniforms[`fabricOpacity${index}`].value = layer?.opacity ?? 1;
  uniforms[`fabricRough${index}`].value = layer?.roughness ?? -1;
  // its finish, and (painted on) its accents: the code for them the first time either is asked for (compiled once more)
  {
    const fin = on ? layer?.finish ?? null : null, acc = (masked || cut) && on ? layer?.accents ?? null : null;
    if (fin || (acc && acc.count > 0)) withFinish(material);
    (uniforms[`fabricFinish${index}`].value as THREE.Vector4).set(fin ? fin.roughness : -1, fin ? fin.metalness : 0, fin ? fin.shimmer : 0, fin ? 1 : 0);
    if (masked || cut) { const p = patched.get(material)!; p.accentData[index] = acc && acc.count > 0 ? acc : null; layAccents(material); }
  }
  if (!masked) {
    const seeThrough = on && (layer?.opacity ?? 1) < 0.999;
    const m = material as THREE.MeshStandardMaterial;
    if (m.transparent !== seeThrough) { m.transparent = seeThrough; m.depthWrite = true; m.needsUpdate = true; }
  }
}

/**
 * A material given a finish's code, once: it compiles again. (Its cache key is handed on through a new function, as
 * `withLow`'s is, so her opening's area -- which follows her material by its functions' identity -- compiles with it.)
 */
function withFinish(material: THREE.Material): void {
  const p = patched.get(material);
  if (!p || p.finish) return;
  p.finish = true;
  const key = material.customProgramCacheKey;
  material.customProgramCacheKey = function () { return key.call(this); };
  material.needsUpdate = true;
}

/**
 * Her layers' accents laid into the one array her program reads, each layer's at its own start (`fabricAccentRange`).
 * The program is given room for them the first time they need more (`ACCENT_ROOM`; it compiles again once); past the
 * most, the last are left off.
 */
function layAccents(material: THREE.Material): void {
  const p = patched.get(material);
  if (!p || !(p.masked || p.cut)) return;
  const total = p.accentData.reduce((n, a) => n + (a?.count ?? 0), 0);
  if (total > p.accents) {
    const room = ACCENT_ROOM.find((r) => r >= total) ?? ACCENT_ROOM[ACCENT_ROOM.length - 1];
    if (room > p.accents) {
      p.accents = room;
      p.uniforms.fabricAccents.value = new Float32Array(room * ACCENT_VEC4 * 4);
      const key = material.customProgramCacheKey;
      material.customProgramCacheKey = function () { return key.call(this); };
      material.needsUpdate = true;
    }
  }
  const all = p.uniforms.fabricAccents.value as Float32Array, size = ACCENT_VEC4 * 4;
  let start = 0;
  for (let i = 0; i < p.layers; i++) {
    const a = p.accentData[i], range = p.uniforms[`fabricAccentRange${i}`].value as THREE.Vector4;
    const n = a ? Math.max(0, Math.min(a.count, p.accents - start)) : 0;
    if (!a || !n) { range.set(0, 0, 0, 0); continue; }
    all.set(a.data.subarray(0, n * size), start * size);
    range.set(start, n, a.knit, 0);
    start += n;
  }
}

/** Her accents' frame laid on her skin's material (`accentShapes.accentFrame`'s uniform). */
export function setFabricAccentFrame(material: THREE.Material, uniform: Float32Array): void {
  const p = patched.get(material);
  if (p) (p.uniforms.fabricAccentFrame.value as Float32Array).set(uniform.subarray(0, ACCENT_FRAME_VEC4 * 4));
}
/** A finish's flakes sized on a mesh (`FINISH.flakeSizeM` in its own units). */
export function setFabricFinishScale(material: THREE.Material, unitsPerMetre: number): void {
  const p = patched.get(material);
  if (p) p.uniforms.fabricFlakeCell.value = FINISH.flakeSizeM * unitsPerMetre;
}
/** Whether any of a material's layers wears accents (her skin's slip is laid for them: `fabricPanel.layLowSlip`). */
export function fabricAccentsWorn(material: THREE.Material): boolean {
  return !!patched.get(material)?.accentData.some((a) => !!a);
}

/** A material that reads a top's cut given its details' code and uniforms, once: it compiles again. */
function withDetails(material: THREE.Material): void {
  const p = patched.get(material);
  if (!p?.cut || p.details) return;
  p.details = true;
  for (let i = 0; i < p.layers; i++) {
    p.uniforms[`fabricTopDetOn${i}`] = { value: 0 };
    p.uniforms[`fabricTopDet${i}`] = { value: Array.from({ length: DETAIL_PACK / 4 }, () => new THREE.Vector4()) };
  }
  material.needsUpdate = true;
}

/**
 * Her skin's material given a bottom's code and uniforms, once: it compiles again. (Its cache key is handed on through
 * a new function, so a material that follows hers by her functions' identity -- her opening's area's, `vulvaMesh.ts`
 * `keepMat` -- sees the change and compiles again with it.)
 */
function withLow(material: THREE.Material): void {
  const p = patched.get(material);
  if (!p?.masked || p.low) return;
  p.low = true;
  const v4 = () => new THREE.Vector4();
  Object.assign(p.uniforms, {
    fabricLowAxis: { value: new THREE.Vector4(0, 1, 0, 1) }, fabricLowSpineA: { value: v4() }, fabricLowSpineB: { value: v4() }, fabricLowFloor: { value: -LOW_CUT.far },
    fabricLowStay: { value: new THREE.Vector4(1, LOW_CUT.far, 0, 1) }, fabricLowCrease: { value: new Float32Array(CREASE_STEPS).fill(-LOW_CUT.far) },
    fabricLowTurn: { value: v4() }, fabricLowInner: { value: new Float32Array(BAND_STEPS * p.layers) }, fabricLowMoonK: { value: v4() }, fabricLowFrontK: { value: v4() }, fabricLowFoldK: { value: v4() }, fabricLowFoldT: { value: new Float32Array(16) }, fabricLowFoldS: { value: new Float32Array(16).fill(1) }, fabricLowMoon: { value: new Float32Array(2 * MOON_STEPS * p.layers) },
    fabricLowLegL: { value: [v4(), v4(), v4()] }, fabricLowLegR: { value: [v4(), v4(), v4()] },
    fabricLowSideL: { value: [v4(), v4(), v4()] }, fabricLowSideR: { value: [v4(), v4(), v4()] }, fabricLowOnSkin: { value: 1 }, fabricLowGusset: { value: v4() },
  });
  for (let i = 0; i < p.layers; i++) {
    p.uniforms[`fabricLowOn${i}`] = { value: 0 };
    p.uniforms[`fabricLowWaist${i}`] = { value: new THREE.Vector4(0, 0, 0, LOW_CUT.far) };
    p.uniforms[`fabricLowSwing${i}`] = { value: new THREE.Vector4(0, 1, 0, 0) };
    p.uniforms[`fabricLowLeg${i}`] = { value: new THREE.Vector4(LOW_CUT.far, -LOW_CUT.far, 0, 0) };
    p.uniforms[`fabricLowBand${i}`] = { value: v4() };
    p.uniforms[`fabricLowInnerOn${i}`] = { value: 0 };
    p.uniforms[`fabricLowMoonW${i}`] = { value: v4() };
    p.uniforms[`fabricLowFront${i}`] = { value: v4() };
    p.uniforms[`fabricLowOpen${i}`] = { value: v4() };
  }
  const key = material.customProgramCacheKey;
  material.customProgramCacheKey = function () { return key.call(this); };
  material.needsUpdate = true;
}
/**
 * Her own measures for a drawn bottom laid on her skin's material (`FabricLow`), her legs' cuts as they are at rest; or
 * every layer's bottom taken off (null). Nothing on a material no layer of which has been a drawn bottom.
 */
export function setFabricLow(material: THREE.Material, low: FabricLow | null): void {
  const p = patched.get(material);
  if (!p?.low) return;
  const u = p.uniforms;
  if (!low) { for (let i = 0; i < p.layers; i++) u[`fabricLowOn${i}`].value = 0; return; }
  (u.fabricLowAxis.value as THREE.Vector4).fromArray(low.axis);
  (u.fabricLowSpineA.value as THREE.Vector4).fromArray(low.spineA);
  (u.fabricLowSpineB.value as THREE.Vector4).fromArray(low.spineB);
  u.fabricLowFloor.value = low.floor;
  // (the second of them is laid as she is shaped, `setFabricLowFold`, and is not this frame's to say)
  { const stay = u.fabricLowStay.value as THREE.Vector4, fold = stay.y; stay.fromArray(low.stay); stay.y = fold; }
  if (low.crease) (u.fabricLowCrease.value as Float32Array).set(low.crease); else (u.fabricLowCrease.value as Float32Array).fill(-LOW_CUT.far);
  (u.fabricLowMoonK.value as THREE.Vector4).fromArray(low.moon ?? [0, 0, 0, 0]);
  (u.fabricLowFrontK.value as THREE.Vector4).fromArray(low.front ?? [0, 0, 0, 0]);
  (u.fabricLowFoldK.value as THREE.Vector4).fromArray(low.fold ?? [1, 0, 0, 0]);
  if (low.foldLine) (u.fabricLowFoldT.value as Float32Array).set(low.foldLine);
  // (which of her two bones' measures her skin takes is told at rest: it is laid here and not again)
  (u.fabricLowLegL.value as THREE.Vector4[])[2].fromArray(low.legL[2]);
  (u.fabricLowLegR.value as THREE.Vector4[])[2].fromArray(low.legR[2]);
  if (low.sideL && low.sideR) setFabricLowSides(material, low.sideL, low.sideR);
  if (low.gusset) (u.fabricLowGusset.value as THREE.Vector4).fromArray(low.gusset);
  (u.fabricCutSeam.value as THREE.Vector2).fromArray(low.seam);
}
/**
 * Each leg's two cuts as her bones carry them now (her leg on the side of x over her middle, then her other): her
 * thigh's and her shin's, four numbers each as `FabricLow.legL` -- how far along her leg a POSED place p of her mesh's
 * own space is, is `p . (the first three) + the fourth`. Laid once a frame while a drawn bottom is worn: a leg's end is
 * then a flat ring square to the bone it is on in any pose.
 */
export function setFabricLowLegs(material: THREE.Material, legL: readonly [V4, V4], legR: readonly [V4, V4]): void {
  const p = patched.get(material);
  if (!p?.low) return;
  const L = p.uniforms.fabricLowLegL.value as THREE.Vector4[], R = p.uniforms.fabricLowLegR.value as THREE.Vector4[];
  L[0].fromArray(legL[0]); L[1].fromArray(legL[1]); R[0].fromArray(legR[0]); R[1].fromArray(legR[1]);
}
/**
 * HOW MUCH A LEG OPENING SHAPED ROUND THE THIGH IS CUT WHERE IT LIES ON THE SKIN (1, `bottomCut.legSides`), and how much
 * by the measure down the thigh as posed, as a flat ring's hem (0): laid once a frame from the room's pose
 * (`FabricHooks.legOnSkin`; the room's `LEG_ON_SKIN_NOT`). On the skin it stays where it was drawn seated (as posed, his
 * thigh turned 90 degrees forward read all of the front of his briefs past the leg's end: a fault found 2026-11-30), and
 * in RECLINE (as posed, the sides of his lower belly bare). SQUATTING her groin's smoothing moves the skin round his
 * crotch by 20 cm and more, and on the skin the opening rode it: torn at his crotch (pictured); as posed it is the posed
 * thigh's own plane through his skin, whatever the smoothing moves along it -- clean, and down his thighs.
 */
export function setFabricLowOnSkin(material: THREE.Material, share: number): void {
  const p = patched.get(material);
  if (!p?.low) return;
  p.uniforms.fabricLowOnSkin.value = share;
}
/** A gusset's numbers laid on a material afresh (`bottomCut.gussetUniform`; the probe tries them). */
export function setFabricLowGusset(material: THREE.Material, gusset: V4): void {
  const p = patched.get(material);
  if (!p?.low) return;
  (p.uniforms.fabricLowGusset.value as THREE.Vector4).fromArray(gusset);
}
/**
 * Each leg's three planes round its thigh at rest (`bottomCut.legSides`; her leg on the side of x over her middle, then
 * her other): a leg opening shaped round the thigh is told by them at a pixel's rest place (`LowSpec.open`) -- its way
 * round its thigh and how far down it. Laid with her own measures (`setFabricLow`), and not again: both are the skin's own.
 */
export function setFabricLowSides(material: THREE.Material, sideL: readonly [V4, V4, V4], sideR: readonly [V4, V4, V4]): void {
  const p = patched.get(material);
  if (!p?.low) return;
  const L = p.uniforms.fabricLowSideL.value as THREE.Vector4[], R = p.uniforms.fabricLowSideR.value as THREE.Vector4[];
  for (let k = 0; k < 3; k++) { L[k].fromArray(sideL[k]); R[k].fromArray(sideR[k]); }
}
/**
 * HOW FAR A LAYER'S HOOP HAS SWUNG, laid as she is shaped (`bottomCut.swingOf`; radians) with its surface's room
 * (`bottomCut.roomAt`; her units): the layer's waistband is then drawn from the swung surface (`bottomCut.stayAt`).
 * Nothing for a layer whose waistband is no hoop (`FabricLayer.low.hinge`), which stays unswung; with no swing a
 * hoop's waistband is its line's alone.
 */
export function setFabricLowSwing(material: THREE.Material, index: number, swing: number, room: number, front: readonly [number, number, number?, number?] = [0, 1, 0, 0]): void {
  const p = patched.get(material);
  if (!p?.low || index >= p.layers) return;
  const u = p.uniforms[`fabricLowSwing${index}`].value as THREE.Vector4;
  if (swing > 0) { u.y = Math.cos(swing); u.z = Math.sin(swing); u.w = room; } else { u.y = 1; u.z = 0; u.w = 0; }
  // (how much higher his line under her belly is told as it has swung: `bottomCut.foldLift`)
  (p.uniforms[`fabricLowFront${index}`].value as THREE.Vector4).set(front[0], front[1], front[2] ?? 0, front[3] ?? 0);
}
/** Where the cloth's front runs between her thighs under a hoop that has swung (`bottomCut.foldOf`; her units in front of her axis), laid as she is shaped. */
/** How many of her units a unit of her rest skin is, down from his line over its band (`bottomCut.foldStretch`; null: 1). */
export function setFabricLowFoldStretch(material: THREE.Material, stretch: ArrayLike<number> | null): void {
  const p = patched.get(material);
  if (!p?.low) return;
  const to = p.uniforms.fabricLowFoldS.value as Float32Array;
  if (stretch) to.set(stretch); else to.fill(1);
}
export function setFabricLowFold(material: THREE.Material, fold: number): void {
  const p = patched.get(material);
  if (p?.low) (p.uniforms.fabricLowStay.value as THREE.Vector4).y = fold;
}
/**
 * A LAYER'S HOOP'S BAND, laid as she is shaped (`bottomCut.bandInner`): the line its stations turn about (one for
 * every layer: her own) and its inner edge's heights on her rest skin at the stations' turns -- the layer's band is
 * then the cloth over that edge (`bottomCut.innerAt`). Null: none laid, and its band is its line's
 * (`bottomCut.waistBanded`), as a waistband's that is no hoop.
 */
export function setFabricLowInner(material: THREE.Material, index: number, inner: BandInner | null): void {
  const p = patched.get(material);
  if (!p?.low || index >= p.layers) return;
  const ok = !!inner && inner.line.count === BAND_STEPS && inner.table.length >= BAND_STEPS;
  p.uniforms[`fabricLowInnerOn${index}`].value = ok ? 1 : 0;
  if (!ok || !inner) return;
  (p.uniforms.fabricLowTurn.value as THREE.Vector4).set(inner.line.lean[0], inner.line.lean[1], inner.line.lean[2], 0);
  const all = p.uniforms.fabricLowInner.value as Float32Array;
  for (let k = 0; k < BAND_STEPS; k++) all[index * BAND_STEPS + k] = inner.table[k];
}
/**
 * A LAYER'S HOOP'S FRONT MOON, laid as she is shaped (`bottomCut.frontMoon`) with its band's inner edge in front
 * (`bottomCut.innerMoon`): in front of her, between her hips, the cloth's top edge and its band's inner edge are these
 * two curves seen from her front. Null (or no inner edge): none laid, and the layer is its cut's and its table's alone.
 */
export function setFabricLowMoon(material: THREE.Material, index: number, moon: FrontMoon | null, inner: FrontMoon | null): void {
  const p = patched.get(material);
  if (!p?.low || index >= p.layers) return;
  const w = p.uniforms[`fabricLowMoonW${index}`].value as THREE.Vector4;
  if (!moon || !inner || moon.table.length !== MOON_STEPS || inner.table.length !== MOON_STEPS) { w.set(0, 0, 0, 0); return; }
  w.set(moon.width, moon.fill, 1, inner.width);
  const all = p.uniforms.fabricLowMoon.value as Float32Array;
  all.set(moon.table, index * 2 * MOON_STEPS); all.set(inner.table, index * 2 * MOON_STEPS + MOON_STEPS);
}
/** Whether any paint layer of a material is drawn from a bottom's cut now. */
export function fabricLowWorn(material: THREE.Material): boolean {
  const p = patched.get(material);
  if (!p?.low) return false;
  for (let i = 0; i < p.layers; i++) if ((p.uniforms[`fabricLowOn${i}`]?.value ?? 0) > 0.5) return true;
  return false;
}

/**
 * A top's cut laid on a material that reads one (her skin; a sheet dressed with `cut`: her cleavage bridge), or taken
 * off (null: its layers' own `cut` go with their fabric). One at a time: every layer drawn from a cut reads this one.
 */
export function setFabricCut(material: THREE.Material, cut: FabricCut | null): void {
  const p = patched.get(material);
  if (!p?.cut) return;
  const u = p.uniforms;
  u.fabricCutMap.value = cut?.texture ?? null;
  if (!cut) { for (let i = 0; i < p.layers; i++) u[`fabricCutOn${i}`].value = 0; return; }
  (u.fabricCutRect.value as THREE.Vector4).fromArray(cut.rect);
  (u.fabricCutDepth.value as THREE.Vector4).fromArray(cut.depth);
  (u.fabricCutArmL.value as THREE.Vector4).fromArray(cut.armL);
  (u.fabricCutArmR.value as THREE.Vector4).fromArray(cut.armR);
  (u.fabricCutLimb.value as THREE.Vector4).fromArray(cut.limb);
  (u.fabricCutSeam.value as THREE.Vector2).fromArray(cut.seam);
  (u.fabricCutSide.value as THREE.Vector4).fromArray(cut.side ?? [0, 0, 1, 0]);
  (u.fabricCutStart.value as THREE.Vector3).fromArray(cut.start ?? [0, 1e9, 0]);
  (u.fabricCutStrap.value as THREE.Vector4).fromArray(cut.straps ?? [0, 0, 0, 0]);
  (u.fabricCutStrapAxis.value as THREE.Vector4).fromArray(cut.strapAxis ?? [0, 0, 1, 0]);
  (u.fabricCutReach.value as THREE.Vector4).fromArray(cut.reach ?? [0, 0, 0, 1]);
  u.fabricCutHem.value = cut.skinHem ? 2 : cut.ownHem ? 1 : 0;
}
/** A painted shirt's hem: how much of it is the line on her skin now (`skinHemShare` of her belly). */
export function setFabricSkinHem(material: THREE.Material, share: number): void {
  const p = patched.get(material);
  if (!p?.cut) return;
  p.uniforms.fabricCutSkinShare.value = share;
}
/**
 * Each sleeve's end as her arm's bone carries it now (her left arm's, her right's): four numbers each, as
 * `FabricCut.armL` -- how far along her arm a POSED place p of her mesh's own space is, is `p . (the first three) + the
 * fourth`. Laid once a frame while a drawn top is worn: the sleeve's end is then a flat ring square to her arm in any
 * pose. (At rest the two are the cut's own, which `setFabricCut` lays.)
 */
export function setFabricCutArms(material: THREE.Material, armL: readonly [number, number, number, number], armR: readonly [number, number, number, number]): void {
  const p = patched.get(material);
  if (!p?.cut) return;
  (p.uniforms.fabricCutArmL.value as THREE.Vector4).fromArray(armL);
  (p.uniforms.fabricCutArmR.value as THREE.Vector4).fromArray(armR);
}
/**
 * A BANDEAU's top edge is told about her chest's bone (`topCut.BANDEAU`): the inverse of its carry now (her rest shape's
 * places to where it carries them), laid once a frame while one is worn. Identity: at rest.
 */
export function setFabricCutChest(material: THREE.Material, inverseCarry: THREE.Matrix4): void {
  const p = patched.get(material);
  if (!p?.cut) return;
  (p.uniforms.fabricCutChest.value as THREE.Matrix4).copy(inverseCarry);
}
/** Whether any layer of a material is drawn from a top's cut now. */
export function fabricCutWorn(material: THREE.Material): boolean {
  const p = patched.get(material);
  if (!p?.cut || !p.uniforms.fabricCutMap.value) return false;
  for (let i = 0; i < p.layers; i++) if ((p.uniforms[`fabricCutOn${i}`]?.value ?? 0) > 0.5) return true;
  return false;
}
/**
 * Which of her skin is a LIMB's (one value a vertex: 1 her arm's, -1 her leg's, 0 the rest of her: `bottomCut.limbSkin`):
 * a top's sleeve's end cuts her arm's skin and its hem the rest of her; a bottom's legs' ends cut her leg's skin. Laid
 * once a body.
 */
export function setArmSkin(mesh: THREE.Mesh, arm: ArrayLike<number>, rest: ShapeFields | null): void {
  const g = mesh.geometry as THREE.BufferGeometry;
  ensureRest(g, rest);
  ensureHang(g);
  const a = g.getAttribute(AUX_ATTRIBUTE) as THREE.BufferAttribute;
  if (arm.length !== a.count) return;
  for (let v = 0; v < a.count; v++) a.setZ(v, arm[v]);
  a.needsUpdate = true;
}

/**
 * The body's SHOW REGIONS overlay on or off (`bodyPaint.showRegions` fills the tints). Patches the material if it has
 * not been yet, so the overlay works before anything is painted.
 */
export function setRegionOverlay(mesh: THREE.Mesh, material: THREE.Material, on: boolean, opts: { readonly layers: number; readonly rest: ShapeFields | null }): void {
  if (!on && !patched.has(material)) return;
  ensureRest(mesh.geometry as THREE.BufferGeometry, opts.rest);
  ensureHang(mesh.geometry as THREE.BufferGeometry);
  patch(material, opts.layers, true).uniforms.fabricShowRegions.value = on ? 1 : 0;
}

/**
 * Where a shirt's drape hangs clear of her skin (`TunicDrape.hang`, one value a vertex), and which paint layer that
 * shirt is: that layer's paint comes off the skin there. `layer` -1 (or no values) puts every layer's paint back.
 */
export function setHang(mesh: THREE.Mesh, material: THREE.Material, layer: number, hang: Float32Array | null, opts: { readonly layers: number; readonly rest: ShapeFields | null }): void {
  if (layer < 0 && !patched.has(material)) return;
  const g = mesh.geometry as THREE.BufferGeometry;
  ensureRest(g, opts.rest);
  ensureHang(g);
  const a = g.getAttribute(AUX_ATTRIBUTE) as THREE.BufferAttribute;
  if (hang && hang.length === a.count) { for (let v = 0; v < a.count; v++) a.setX(v, hang[v]); a.needsUpdate = true; }
  patch(material, opts.layers, true).uniforms.fabricHangLayer.value = hang ? layer : -1;
}
/**
 * Where her top's cleavage bridge spans her (`CleavageBridge.under`, one value a vertex), and which paint layer that top
 * is: that layer's paint comes off the skin behind the bridge, so only the outside layer is the shirt (Joshua,
 * 2026-10-23, drawn: "I want the part directly under that bridge to not be painted"). `layer` -1 puts it back.
 */
export function setUnder(mesh: THREE.Mesh, material: THREE.Material, layer: number, under: Float32Array | null, opts: { readonly layers: number; readonly rest: ShapeFields | null }): void {
  if (layer < 0 && !patched.has(material)) return;
  const g = mesh.geometry as THREE.BufferGeometry;
  ensureRest(g, opts.rest);
  ensureHang(g);
  const a = g.getAttribute(AUX_ATTRIBUTE) as THREE.BufferAttribute;
  if (under && under.length === a.count) { for (let v = 0; v < a.count; v++) a.setY(v, under[v]); a.needsUpdate = true; }
  patch(material, opts.layers, true).uniforms.fabricUnderLayer.value = under ? layer : -1;
}
function ensureHang(g: THREE.BufferGeometry): void {
  if (!g.getAttribute(AUX_ATTRIBUTE)) g.setAttribute(AUX_ATTRIBUTE, new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3));
  // her points' slip, for a designed garment's field: zeros until one is worn (`fabricSlip`)
  if (!g.getAttribute('fabricSlip')) g.setAttribute('fabricSlip', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3));
}
/**
 * Her points' slip as the shader reads it (three numbers a vertex, her mesh's own units, zeros at first), for
 * `skinSlip.ts`'s driver to write: set `needsUpdate` after a change.
 */
export function fabricSlip(mesh: THREE.Mesh, rest: ShapeFields | null): THREE.BufferAttribute {
  const g = mesh.geometry as THREE.BufferGeometry;
  ensureRest(g, rest);
  ensureHang(g);
  return g.getAttribute('fabricSlip') as THREE.BufferAttribute;
}
/**
 * A designed garment's field out of its picture: the picture's pixels (RGBA, a grey value in each), `width` by `height`,
 * hold the block's slices (one for each z, `dims[0]` by `dims[1]`) side by side, `cols` to a row. One byte a cell, x
 * fastest, then y, then z. Null when the picture is not that block's.
 */
export function fieldCells(pixels: ArrayLike<number>, width: number, height: number, dims: readonly [number, number, number], cols: number): Uint8Array | null {
  const [nx, ny, nz] = dims;
  if (width !== cols * nx || height !== Math.ceil(nz / cols) * ny || pixels.length < width * height * 4) return null;
  const cells = new Uint8Array(nx * ny * nz);
  for (let z = 0; z < nz; z++) {
    const ox = (z % cols) * nx, oy = Math.floor(z / cols) * ny;
    for (let y = 0; y < ny; y++) { const row = ((oy + y) * width + ox) * 4, to = (z * ny + y) * nx; for (let x = 0; x < nx; x++) cells[to + x] = pixels[row + x * 4]; }
  }
  return cells;
}
/** Whether any paint layer of a material is drawn from a designed garment's field now. */
export function fabricFieldWorn(material: THREE.Material): boolean {
  const p = patched.get(material);
  if (!p) return false;
  for (let i = 0; i < p.layers; i++) if ((p.uniforms[`fabricFieldOn${i}`]?.value ?? 0) > 0.5) return true;
  return false;
}

/** How much nipple and navel detail stays visible under each paint layer (`bodyDetail.ts`): 1 all, 0 none. */
export function setDetailKeep(mesh: THREE.Mesh, material: THREE.Material, keep: readonly { readonly nipple: number; readonly navel: number }[], opts: { readonly layers: number; readonly rest: ShapeFields | null }): void {
  ensureRest(mesh.geometry as THREE.BufferGeometry, opts.rest);
  ensureHang(mesh.geometry as THREE.BufferGeometry);
  const u = patch(material, opts.layers, true).uniforms;
  for (let i = 0; i < opts.layers; i++) {
    u[`fabricNippleKeep${i}`].value = keep[i]?.nipple ?? 1;
    u[`fabricNavelKeep${i}`].value = keep[i]?.navel ?? 1;
  }
}

/** (a probe's) Set the field levels of a material's paint layers by hand (a debugging look; the next sync puts them back). */
export function setFabricFieldLevels(material: THREE.Material, levels: readonly number[]): void {
  const p = patched.get(material);
  if (!p) return;
  levels.forEach((l, i) => { const u = p.uniforms[`fabricFieldLevel${i}`]; if (u) u.value = l; });
}
/** (a probe's) Which paint layers of a material are drawn from a designed garment's field, at what level, and its cells. */
export function fabricFieldState(material: THREE.Material): { readonly on: number[]; readonly level: number[]; readonly cells: number[] | null; readonly scale: number[]; readonly offset: number[] } | null {
  const p = patched.get(material);
  if (!p) return null;
  const tex = p.uniforms.fabricFieldMap?.value as THREE.Data3DTexture | null, img = tex?.image as { width?: number; height?: number; depth?: number } | undefined;
  return {
    on: Array.from({ length: p.layers }, (_, i) => p.uniforms[`fabricFieldOn${i}`]?.value ?? -1),
    level: Array.from({ length: p.layers }, (_, i) => p.uniforms[`fabricFieldLevel${i}`]?.value ?? -1),
    cells: img ? [img.width ?? 0, img.height ?? 0, img.depth ?? 0] : null,
    scale: (p.uniforms.fabricFieldScale.value as THREE.Vector3).toArray(), offset: (p.uniforms.fabricFieldOffset.value as THREE.Vector3).toArray(),
  };
}

/** Whether a material carries a fabric in any layer (for a probe or the editor's status line). */
export function fabricOn(material: THREE.Material): boolean {
  const p = patched.get(material);
  if (!p) return false;
  for (let i = 0; i < p.layers; i++) if (p.uniforms[`fabricOn${i}`].value > 0.5) return true;
  return false;
}

/**
 * What her painted look is drawn by, as a key that changes whenever any of it does: every number, vector, colour and
 * picture of the fabric's program on `material` -- but what her bones carry each frame (a top's sleeves' and a bandeau's
 * planes, a bottom's legs': `pose` false leaves those out, as her look laid onto a game skin is not drawn again for each
 * step she takes: gameSkin/dress.ts). Empty where the program is not on her.
 */
export function fabricLookKey(material: THREE.Material, pose = false): string {
  const p = patched.get(material);
  if (!p) return '';
  const out: string[] = [];
  for (const [name, u] of Object.entries(p.uniforms)) {
    if (!pose && /Arm|Chest|Leg|Limb/.test(name)) continue;
    const v = (u as THREE.IUniform).value;
    out.push(`${name}=${lookValue(v)}`);
  }
  return out.join(';');
}
function lookValue(v: unknown): string {
  if (v === null || v === undefined) return '-';
  if (typeof v === 'number' || typeof v === 'boolean') return typeof v === 'number' ? v.toFixed(4) : String(v);
  if (v instanceof THREE.Texture) return `${v.uuid}:${v.version}`;
  if (v instanceof THREE.Color) return v.getHexString();
  if (Array.isArray(v) || ArrayBuffer.isView(v)) return Array.from(v as ArrayLike<unknown>, lookValue).join(',');
  if (typeof (v as { toArray?: () => number[] }).toArray === 'function') return (v as { toArray: () => number[] }).toArray().map((x) => x.toFixed(4)).join(',');
  return '?';
}
