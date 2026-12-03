/**
 * THE WEIGHTS A GAME SETS ON HER GAME SKIN'S SHAPES, BY NAME (pure; Joshua, 2026-12-02, relaying PocketForge's agent: "The
 * rule from a belly % to the shape weights is not in the doc ... A game has to copy sarahLabTool.ts to grow her belly").
 * Her body's own rules, composed as the room composes them for her body standing (`SarahLabScene.ts` `lookWeights`,
 * `fieldWeightsAt`), for the names her game skin's file has: her belly's keys on her default belly curve (HYBRID), her
 * upper belly, her bust (`breastGrow`: `breast0` and `breast100` stay 0 on her), her bump's resting tilt, the seated
 * corrective when seated, and her body controls' shapes (`shape:*`). `docs/GAME_EXPORT.md` and
 * `docs/game-shape-weights.json` (`scripts/gameSkin/shapeTable.mts`) are made from this.
 *
 * Not here, and why: `navelIn`, `navelOut`, `navelFlat` stay 0 (the room lays her navel itself, `navelPiece.ts`, and the game
 * skin is laid over it); `bellyBob` and `bellySway` are her bump's spring, 0 at rest (a game's own); `bellyRefine` is a
 * room option, off; `armRaiseL` / `armRaiseR` follow the room's ARMS slider in T-POSE alone (`armRaiseWeight(degrees)`).
 * His (the male base model's) game skin has `shape:belly` alone for his belly: his belly's % / 100.
 */
import { defaultBodyShape, type BodyShape } from '../../actor/bodyShape';
import { DEFAULT_BELLY_CURVE, type BellyCurve } from '../bellyInterpolation';
import { BELLY_MOTION, BELLY_UPPER_TARGET, SEAT_V2_TARGET, bellyMotionWeights, bellyUpperWeight, bellyWeights, bodyShapeFieldWeights, breastWeightsForShape, effectiveTiltDeg, restingBellySpring, seatCorrectiveV2Weight } from '../sarahLabTool';

export interface GameShapeOptions {
  /** how far into a sit she is, 0 standing .. 1 seated (her seated corrective and her tilt's seated easing) */
  readonly seated?: number;
  /** the belly curve (the room's default, HYBRID, unless a character was made on another) */
  readonly curve?: BellyCurve;
}

/** Her game skin's shape weights by name at `bumpPercent` (0..200) for her body controls `body` (her defaults if left out). */
export function gameShapeWeights(bumpPercent: number, body: BodyShape = defaultBodyShape(), opts: GameShapeOptions = {}): Record<string, number> {
  const curve = opts.curve ?? DEFAULT_BELLY_CURVE, seated = Math.min(1, Math.max(0, opts.seated ?? 0));
  const b = Math.min(200, Math.max(0, Number.isFinite(bumpPercent) ? bumpPercent : 0));
  const motion = bellyMotionWeights(b, 0, restingBellySpring(), effectiveTiltDeg(body.bellyTilt, seated));
  const fields = bodyShapeFieldWeights(body, b, curve);
  return {
    ...bellyWeights(b, curve),
    [BELLY_UPPER_TARGET]: bellyUpperWeight(b, curve),
    ...breastWeightsForShape(b, true, body.breastSize),
    [BELLY_MOTION.tilt]: motion[BELLY_MOTION.tilt], [BELLY_MOTION.bob]: 0, [BELLY_MOTION.sway]: 0,
    navelIn: 0, navelOut: 0, navelFlat: 0, bellyRefine: 0,
    [SEAT_V2_TARGET]: seatCorrectiveV2Weight(seated, b),
    armRaiseL: 0, armRaiseR: 0,
    ...fields,
  };
}
