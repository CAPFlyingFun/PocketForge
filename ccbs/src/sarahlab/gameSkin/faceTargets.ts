/**
 * THE SHAPE OF A FACE IN A GAME SKIN'S FILE (`scripts/gameSkin/make.mts`). A game skin carries her body file's morphs by
 * name, her nipples and his belly; the room's face sliders (`faceShapes.ts` FACE_SLIDERS: FACE WIDTH, JAW WIDTH, NOSE
 * LENGTH...) were not in it, so a game could not shape a character's face as the room had it.
 *
 * Each slider is a smooth field in space, read at a point's rest place in her rest metres; the room lays it on a body's
 * skin as a shape field named `face:<slider>` (`faceShapeFields.ts` `faceFieldOn`: the field at +1 read at the mesh's own
 * points, through the body's face frame -- hers, `faceRig.ts` HER_FACE; his, `maleFace.ts` MALE_FACE, his geometry taken
 * into her rest metres -- the move and its normals' turn taken back into the mesh's units). Here the same call, on the
 * same points: a body FILE's own POSITION and NORMAL, which are what the room's skin holds as its rest shape
 * (`bodyShapeView.ts` `liftShapeFields`). So a target is the room's field to the bit, in the body file's own units, one a
 * slider, ready to be carried to the game skin's places as her other shapes are (`link.ts` `linkValues`).
 *
 * ITS WEIGHT IS THE SLIDER'S OWN NUMBER, -1 TO 1 (`headLook.ts` holds a look's numbers there; the room weighs the field by
 * it, `faceFieldWeights`). 0 is the body's own face; +1 the slider one way (FACE WIDTH wider, NOSE LENGTH longer), -1 the
 * same move turned round (narrower, shorter): each field is LINEAR in its number (`faceShapes.ts` `faceShapeMove`, the sum
 * of number × field), and the room lays it as glTF lays a morph target -- its rest points plus Σ weight × move, its
 * normals plus Σ weight × change, made unit after (`bodyShapeView.ts` `applyShapeFields`; a renderer makes a morphed
 * normal unit before it lights it). glTF puts no bound on a weight (a mesh's `weights` are any numbers), so a game sets
 * each target to the slider's number as the room has it, negative or not. Its normals' change is the field's first-order
 * turn of the body's normal there, as the room's.
 *
 * Pure: no three.js, no DOM.
 */
import { HER_FACE, type FaceFrame } from '../faceRig';
import { FACE_SLIDERS } from '../faceShapes';
import { FACE_FIELD_PREFIX, faceFieldOn, headPoints } from '../faceShapeFields';

/** One face slider as a morph target on a body's points. */
export interface FaceTarget {
  /** `face:<slider id>`: its name in the file, the name the room weighs the slider's field by (`faceFieldWeights`). */
  readonly name: string;
  /** The slider (`FACE_SLIDERS`' id). */
  readonly id: string;
  /** Its move at weight 1, three numbers a point of the body, in the body file's own units (its POSITION's). */
  readonly pos: Float32Array;
  /** Its normals' change at weight 1, three numbers a point (null when the body's normals were not given). */
  readonly nrm: Float32Array | null;
  /** How many of the body's points it moves or turns. */
  readonly points: number;
}

/** Every face slider's target name, in the room's order of the sliders. */
export const FACE_TARGET_NAMES: readonly string[] = Object.freeze(FACE_SLIDERS.map((s) => `${FACE_FIELD_PREFIX}${s.id}`));

/**
 * Each face slider's field at +1 on a body's own points: `basePos` and `baseNrm` three numbers a point as the body's file
 * holds them (its own units; no normals, no normals' change), `frame` the body's face frame (hers unless given: his is
 * `MALE_FACE.frame`). One target a slider, in the order of `FACE_SLIDERS`; a slider whose field moves none of the body's
 * points is left out.
 */
export function faceTargets(basePos: ArrayLike<number>, baseNrm: ArrayLike<number> | null, frame: FaceFrame = HER_FACE.frame): FaceTarget[] {
  const n = Math.floor(basePos.length / 3), points = headPoints(basePos, frame), out: FaceTarget[] = [];
  for (const { id } of FACE_SLIDERS) {
    const f = faceFieldOn(id, basePos, baseNrm, points, frame);
    if (!f.index.length) continue;
    const pos = new Float32Array(n * 3), nrm = f.nrm ? new Float32Array(n * 3) : null;
    for (let k = 0; k < f.index.length; k += 1) {
      const v = f.index[k] * 3;
      pos[v] = f.pos[k * 3]; pos[v + 1] = f.pos[k * 3 + 1]; pos[v + 2] = f.pos[k * 3 + 2];
      if (nrm && f.nrm) { nrm[v] = f.nrm[k * 3]; nrm[v + 1] = f.nrm[k * 3 + 1]; nrm[v + 2] = f.nrm[k * 3 + 2]; }
    }
    out.push({ name: `${FACE_FIELD_PREFIX}${id}`, id, pos, nrm, points: f.index.length });
  }
  return out;
}
