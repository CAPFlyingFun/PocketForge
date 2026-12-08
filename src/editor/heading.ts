// 🧭 The editor shows how a copy is turned as a COMPASS HEADING: the way it FACES, 0° = North (up), 90° = East, 180° = South,
// 270° = West, clockwise round to 359°. Only what is SHOWN and TYPED changes: what is saved (an `own.angle`, counter-clockwise
// degrees the picture is turned by) and `self.angle` in code are as they always were, so no project or game changes.
//   facing (counter-clockwise from →) = Art faces + its turn;  heading = 90 - facing.
import type { Instance, ObjectDef } from '../types';
import { effectiveFacing } from './artFacing';

const norm = (a: number) => ((a % 360) + 360) % 360;
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Which way the copy faces now, as a compass heading (a sprite whose art faces up, not turned, is 0). */
export function headingOf(inst: Instance, obj: ObjectDef): number {
  return r1(norm(90 - (effectiveFacing(obj.sprite) + (inst.own?.angle ?? 0))));
}
/** The picture's turn (`own.angle`) that makes the copy face a heading; 0 means not turned. */
export function angleForHeading(heading: number, obj: ObjectDef): number {
  return r1(norm(90 - heading - effectiveFacing(obj.sprite)));
}
/** Set the copy's own turn so it faces a heading (not turned = no own turn kept). */
export function faceHeading(inst: Instance, obj: ObjectDef, heading: number): void {
  const a = angleForHeading(heading, obj);
  if (a) (inst.own ??= {}).angle = a;
  else if (inst.own) { delete inst.own.angle; if (!Object.keys(inst.own).length) delete inst.own; }
}
/** N / E / S / W for the headings that are one, else null. */
export const COMPASS_POINTS: [number, string][] = [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W']];
