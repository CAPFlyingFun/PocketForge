// ============================================================
// 🧍 A CHARACTER BUILDER BODY'S SHAPE, BY THE BUILDER'S OWN RULES (its controls: ccbsControls.ts)
// ============================================================
// The builder's own body controls (its Body tab: belly height, width, depth…, bust size, width, droop…, height,
// milk…), each a number in the builder's own unit and range, with the builder's own rules for what they do to her
// shape -- read from PocketForge's copy of the builder's code (ccbs/, never edited), so a number here means exactly
// what it means in the builder.
//   • a LIVE character (CCBS Lite) takes every control: the builder's room runs her, and is told by its own sliders;
//   • the builder's body as a PLAIN model takes the ones that are shapes in its file (her belly's and her bust's:
//     `PLAIN_CONTROLS`), worked out here by the builder's rules (`bodyWeights`).
// (Joshua, 2026-12-02: "adding sliders and ability to add in code all the different parameters")
// ============================================================
import { fullBody } from './ccbsControls';
import {
  BELLY_UPPER_TARGET, NAVEL_FLAT_TARGET, bellyMotionWeights, bellyUpperWeight, bellyWeights, bodyShapeFieldWeights,
  breastWeightsForShape, effectiveTiltDeg, navelFlatFor, navelWeights, refineWeight, restingBellySpring,
} from '@ccbs/sarahlab/sarahLabTool';
import { DEFAULT_BELLY_CURVE } from '@ccbs/sarahlab/bellyInterpolation';

/**
 * The builder's body file's shape weights for a belly size, a bust size and her body controls, as the builder lays
 * them on her standing at rest (SarahLabScene.ts `lookWeights`, her belly's resting tilt, and her body's shape fields,
 * `bodyShapeFieldWeights`), on the builder's own belly curve. Names the file doesn't have are simply not used.
 */
export function bodyWeights(bellyPercent: number, bust: number, body?: Readonly<Record<string, number>>, refine = false): Record<string, number> {
  const b = Math.min(200, Math.max(0, Number.isFinite(bellyPercent) ? bellyPercent : 100));
  const shape = fullBody(body, bust);
  const curve = DEFAULT_BELLY_CURVE;
  return {
    ...bellyWeights(b, curve),
    ...breastWeightsForShape(b, true, shape.breastSize),
    [BELLY_UPPER_TARGET]: bellyUpperWeight(b, curve),
    ...navelWeights(b, shape.navel),
    [NAVEL_FLAT_TARGET]: navelFlatFor(b, shape.navel),
    bellyRefine: refineWeight(refine, b),
    ...bellyMotionWeights(b, 0, restingBellySpring(), effectiveTiltDeg(shape.bellyTilt, 0)),
    ...bodyShapeFieldWeights(shape, b, curve),
  };
}

export * from './ccbsControls';
