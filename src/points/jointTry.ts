// points/jointTry.ts
// ------------------------------------------------------------
// 🪢 ▶ TRYING A JOINT, without a game: the 🪢 Joint editor's try-out. What it hangs from is put where a finger drags it
// (or swaying by itself), and the node hangs from it by the joint as it's set -- stepped by the very sums the game
// uses (points.ts joinOn and stepJoint, after its weight has moved it, as runtime.ts update() does), a sixtieth of a
// second at a time. So what swings here is what plays.
//
// Also where it starts in the editor (under the point by its length, behind it when it's towed, over it when it floats
// up, on it for a spring), and the QUICK STARTS: settings to start a wrecking ball, a lantern, a trailer, a balloon
// or a bobblehead from.
//
// Pure (no page): scripts/test-joint.mts tries it.
// ------------------------------------------------------------
import type { ObjectDef } from '../types';
import type { Settings } from '../behaviours/types';
import type { JointSetup } from '../behaviours/joint';
import { frontOf, joinOn, pivotOf, pointAt, stepJoint, type Rider } from '../points';

/** A copy for the try-out: what the joint's sums read and move, and its gravity. */
export type TryCopy = Rider & { gravity: number };

/** A copy of a node, its box's top left at (x, y), as a copy starts in the game (unturned, still). */
export function tryCopy(obj: ObjectDef, x: number, y: number): TryCopy {
  const s = obj.sprite;
  const c: TryCopy = {
    x, y, w: Math.max(1, s.w), h: Math.max(1, s.h), angle: 0, angleUsed: false, flipX: false, flipY: false,
    anim: s.shape === 'sheet' ? s.sheet?.anims[0]?.name ?? '' : '', imageIndex: 0, modelDir: 0, obj,
    alive: true, hspeed: 0, vspeed: 0, xprevious: x, yprevious: y, layer: 0,
    attachedTo: null, attachAt: null, attachMode: 'own', attachLock: false, attachBack: 1.5, attachAimed: -Infinity, attachSet: null, attachDies: false,
    joint: null, gravity: 0,
    destroy() { c.alive = false; },
  };
  return c;
}

/** The length the editor shows for a length left blank ("how far it is as it's joined"): a step under it, its size. */
export function shownLength(j: JointSetup, child: ObjectDef): number {
  if (j.length !== null) return j.length;
  return Math.round(Math.max(40, child.sprite.h * 1.5));
}

/**
 * Where its pivot starts, against the point it hangs from (px): a spring on the point; towed (no weight), behind what
 * it hangs from -- against the way its art faces; floating up, over the point; else under it.
 */
export function startOffset(j: JointSetup, parent: Rider, length: number): { x: number; y: number } {
  if (j.kind === 'spring') return { x: 0, y: 0 };
  if (j.turn === 'toward' && !(j.gravity && j.gravity > 0)) {
    const a = (frontOf(parent) * Math.PI) / 180;
    return { x: -Math.cos(a) * length, y: Math.sin(a) * length };
  }
  return { x: 0, y: j.gravity !== null && j.gravity < 0 ? -length : length };
}

/** A try-out: what it hangs from, it, whether it's joined, and a frame of it. */
export interface JointTry {
  parent: TryCopy;
  child: TryCopy;
  /** false: it can't hang from it (itself, or a loop). */
  joined: boolean;
  /** One frame of `dt` seconds: what it hangs from put at (px, py) -- its box's top left --, then it moved by its speed
   *  and its weight, then pulled by its joint. */
  step(dt: number, px: number, py: number): void;
  /** Where the point it hangs from is now (px). */
  anchor(): { x: number; y: number };
}

/**
 * ▶ Start a try-out: what it hangs from (`parentObj`) with its box's top left at (px, py), and the node (`childObj`)
 * where it starts (startOffset), joined as set -- its length the editor's (shownLength) when it's left blank.
 */
export function startTry(parentObj: ObjectDef, childObj: ObjectDef, j: JointSetup, px: number, py: number): JointTry {
  const parent = tryCopy(parentObj, px, py);
  const child = tryCopy(childObj, 0, 0);
  const length = shownLength(j, childObj);
  const at = pointAt(parent, j.point);
  const off = startOffset(j, parent, length);
  const pv = pivotOf(childObj.sprite);
  child.x = child.xprevious = at.x + off.x - pv.x * child.w;
  child.y = child.yprevious = at.y + off.y - pv.y * child.h;
  const joined = joinOn(child, parent, {
    kind: j.kind, point: j.point, length, turn: j.turn === 'own' ? '' : j.turn,
    friction: j.friction, stiffness: j.stiffness, damping: j.damping, dies: j.dies,
  });
  if (joined && j.gravity !== null) child.gravity = j.gravity;
  return {
    parent, child, joined,
    step(dt, x, y) {
      for (const c of [parent, child]) { c.xprevious = c.x; c.yprevious = c.y; }
      parent.x = x; parent.y = y;
      const f = dt * 60;
      // (its own movement first, as the game's physics: its weight, then its speed)
      child.vspeed += child.gravity * f;
      child.x += child.hspeed * f;
      child.y += child.vspeed * f;
      // (then its joint, after everything has moved)
      if (child.joint) stepJoint(child, dt);
    },
    anchor() { const a = pointAt(parent, j.point); return { x: a.x, y: a.y }; },
  };
}

/** Where it sways by itself (its box's left), `t` seconds in: across and back, `reach` px either side, every 2.4 s. */
export function swayAt(t: number, x0: number, reach: number): number {
  return x0 + Math.sin((t * Math.PI * 2) / 2.4) * reach;
}

/** ⚡ A quick start: the settings it sets (what it hangs from and its point are kept). GAME TUNING, by eye in the try-out. */
export interface JointStart { id: string; icon: string; name: string; what: string; settings: Settings }
export const JOINT_STARTS: JointStart[] = [
  { id: 'wrecking', icon: '🏗', name: 'Wrecking ball', what: 'a pin: it swings round the hook, on and on', settings: { kind: 'pin', gravity: 0.5, turn: 'away', friction: 0 } },
  { id: 'lantern', icon: '🏮', name: 'Lantern', what: 'a rope: it hangs, swaying, and settles', settings: { kind: 'rope', gravity: 0.4, turn: 'own', friction: 0.02 } },
  { id: 'trailer', icon: '🚚', name: 'Trailer', what: 'a rope, towed: it follows, pointing at the hitch (top-down)', settings: { kind: 'rope', gravity: '', turn: 'toward', friction: 0.12 } },
  { id: 'balloon', icon: '🎈', name: 'Balloon', what: 'a rope: it floats up on its string', settings: { kind: 'rope', gravity: -0.15, turn: 'own', friction: 0.03 } },
  { id: 'bobble', icon: '🪀', name: 'Bobblehead', what: 'a spring: it wobbles, turning with it', settings: { kind: 'spring', gravity: '', turn: 'with', stiffness: 0.12, damping: 0.08 } },
];
