// madeMoves.ts
// ------------------------------------------------------------
// 🦖 BUILT-IN MOVES: animations made in code for a rigged model that came
// with none (Meshy's auto-rigs: a skeleton of Bone_000, Bone_001... and no
// clips). Baked once into ordinary animation clips, they're played exactly
// as a model's own are -- walking and standing pick them by name, and a
// game's "play animation" blocks can ask for any of them.
//
// Two kinds, each Joshua's own, ported from Beyond Extinction:
//   • 'dilo'  — the Dilophosaurus's Idle, Walk, Run, Menace (rears up and
//               shakes its head) and Lunge (a bite): its bone map and clips
//               from the web version's proceduralAnimator.ts (itself the
//               Godot DiloAnimator's, verbatim).
//   • 'swim'  — any fish or reptile: its longest chain of bones (its spine
//               and tail) found by itself, cut in four, and a wave sent down
//               it, gentle at the head and widest at the tail: the Godot
//               version's SeaAnimator (sea_animator.gd). Idle, Swim, SwimFast.
//   • 'wriggle' — the same wave up and down instead of side to side (a worm).
//
// A CLIP is a set of sine CHANNELS, each over a group of bones: an axis in the
// model's own frame (pitch: x, yaw: y, roll: z -- turned into each bone's own
// frame at rest, so every bone of a group swings about the same axis), how far
// (degrees), how often (per loop), when (phase, and `cascade` more down each
// bone of the group: a travelling wave), a held offset, and for a one-shot an
// `attack` that eases the offset in. Each bone's turn is its REST turn times
// the clip's (never added to the last frame's), so nothing winds up.
// ------------------------------------------------------------
import * as THREE from 'three';
import type { MadeMoves } from './types';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
/** Keys a second when a clip is baked (Beyond Extinction's: 30). */
const BAKE_STEP = 1 / 30;

type Axis = 'pitch' | 'yaw' | 'roll';
const AXES: Record<Axis, THREE.Vector3> = { pitch: new THREE.Vector3(1, 0, 0), yaw: new THREE.Vector3(0, 1, 0), roll: new THREE.Vector3(0, 0, 1) };

export interface MoveChannel {
  /** The bone group it turns. */
  g: string;
  axis: Axis;
  /** Degrees. */
  amp?: number;
  /** Times a loop. */
  freq?: number;
  phase?: number;
  /** Held degrees. */
  offset?: number;
  /** More phase down each bone of the group (a wave travelling along it). */
  cascade?: number;
  /** Seconds to ease the offset in (one-shot clips only). */
  attack?: number;
}
export interface MoveClip {
  /** Seconds a loop. */
  len: number;
  loop: boolean;
  /** How far the root bone bobs, in the model's units, and how often a loop. */
  bob: number;
  bobFreq: number;
  channels: MoveChannel[];
}
/** Bone groups by name (the bones in each, in order: a chain's from its root). */
export type MoveRig = Record<string, string[]>;

// ---------------------------------------------------------------- the Dilo
/**
 * The Dilophosaurus's bones (Meshy's auto-rig, 51 bones, no clips): Beyond Extinction's DILO_RIG, decoded from its
 * rest pose in the Godot source (Dinos/dilo_animator.gd). Its spine runs along +z: pitch swings its legs and neck,
 * yaw sways its tail.
 */
export const DILO_RIG: MoveRig = {
  root: ['Bone_000'],
  spine: ['Bone_001', 'Bone_003', 'Bone_002'],
  neck: ['Bone_017', 'Bone_016', 'Bone_015', 'Bone_014'],
  head: ['Bone_050', 'Bone_049', 'Bone_048', 'Bone_047'],
  snout: ['Bone_046', 'Bone_045', 'Bone_044'],
  arm_l: ['Bone_036', 'Bone_035', 'Bone_034', 'Bone_033'],
  arm_r: ['Bone_043', 'Bone_042', 'Bone_041', 'Bone_040'],
  thigh_l: ['Bone_023'], shin_l: ['Bone_022'], foot_l: ['Bone_021'],
  thigh_r: ['Bone_029'], shin_r: ['Bone_028'], foot_r: ['Bone_027'],
  tail: ['Bone_013', 'Bone_012', 'Bone_011', 'Bone_010', 'Bone_009', 'Bone_008', 'Bone_007', 'Bone_006', 'Bone_005', 'Bone_004'],
};

/** The Dilo's clips: Beyond Extinction's DILO_CLIPS, number for number. Menace and Lunge are one-shots that hold their last pose. */
export const DILO_CLIPS: Record<string, MoveClip> = {
  Idle: {
    len: 3.0, loop: true, bob: 0.004, bobFreq: 1.0,
    channels: [
      { g: 'spine', axis: 'pitch', amp: 1.2, freq: 1.0 },
      { g: 'neck', axis: 'pitch', amp: 1.6, freq: 1.0, phase: 0.4 },
      { g: 'head', axis: 'yaw', amp: 2.0, freq: 1.0, phase: 1.1 },
      { g: 'tail', axis: 'yaw', amp: 2.6, freq: 1.0, cascade: 0.45 },
      { g: 'arm_l', axis: 'pitch', amp: 1.5, freq: 1.0, phase: 0.7 },
      { g: 'arm_r', axis: 'pitch', amp: 1.5, freq: 1.0, phase: 2.3 },
    ],
  },
  Walk: {
    len: 1.4, loop: true, bob: 0.015, bobFreq: 2.0,
    channels: [
      { g: 'thigh_l', axis: 'pitch', amp: 24.0, freq: 1.0 },
      { g: 'thigh_r', axis: 'pitch', amp: 24.0, freq: 1.0, phase: Math.PI },
      { g: 'shin_l', axis: 'pitch', amp: 16.0, freq: 1.0, phase: -1.6, offset: 6.0 },
      { g: 'shin_r', axis: 'pitch', amp: 16.0, freq: 1.0, phase: -1.6 + Math.PI, offset: 6.0 },
      { g: 'foot_l', axis: 'pitch', amp: 10.0, freq: 1.0, phase: -0.1 },
      { g: 'foot_r', axis: 'pitch', amp: 10.0, freq: 1.0, phase: -0.1 + Math.PI },
      { g: 'spine', axis: 'yaw', amp: 2.5, freq: 1.0 },
      { g: 'neck', axis: 'pitch', amp: 2.0, freq: 2.0, phase: 0.6 },
      { g: 'tail', axis: 'yaw', amp: 5.0, freq: 1.0, cascade: 0.5 },
      { g: 'arm_l', axis: 'pitch', amp: 4.0, freq: 1.0, phase: 0.8 },
      { g: 'arm_r', axis: 'pitch', amp: 4.0, freq: 1.0, phase: 0.8 + Math.PI },
    ],
  },
  Run: {
    len: 0.7, loop: true, bob: 0.03, bobFreq: 2.0,
    channels: [
      { g: 'thigh_l', axis: 'pitch', amp: 38.0, freq: 1.0 },
      { g: 'thigh_r', axis: 'pitch', amp: 38.0, freq: 1.0, phase: Math.PI },
      { g: 'shin_l', axis: 'pitch', amp: 26.0, freq: 1.0, phase: -1.6, offset: 10.0 },
      { g: 'shin_r', axis: 'pitch', amp: 26.0, freq: 1.0, phase: -1.6 + Math.PI, offset: 10.0 },
      { g: 'foot_l', axis: 'pitch', amp: 14.0, freq: 1.0, phase: -0.1 },
      { g: 'foot_r', axis: 'pitch', amp: 14.0, freq: 1.0, phase: -0.1 + Math.PI },
      { g: 'spine', axis: 'pitch', amp: 1.5, freq: 2.0, offset: -6.0 }, // (a forward lean)
      { g: 'neck', axis: 'pitch', amp: 2.5, freq: 2.0, offset: 4.0 }, // (its head kept level)
      { g: 'tail', axis: 'yaw', amp: 4.0, freq: 1.0, cascade: 0.6 },
      { g: 'tail', axis: 'pitch', amp: 0.0, freq: 1.0, offset: 2.5 }, // (its tail lifted)
      { g: 'arm_l', axis: 'pitch', amp: 7.0, freq: 1.0, phase: 0.8 },
      { g: 'arm_r', axis: 'pitch', amp: 7.0, freq: 1.0, phase: 0.8 + Math.PI },
    ],
  },
  Menace: {
    // (rears up over 0.6 s and holds: a negative pitch lifts its front)
    len: 2.2, loop: false, bob: 0, bobFreq: 1.0,
    channels: [
      { g: 'spine', axis: 'pitch', amp: 0.0, freq: 1.0, offset: -9.0, attack: 0.6 },
      { g: 'neck', axis: 'pitch', amp: 0.0, freq: 1.0, offset: -18.0, attack: 0.6 },
      { g: 'head', axis: 'yaw', amp: 6.0, freq: 5.5 }, // (a threat shake)
      { g: 'arm_l', axis: 'roll', amp: 0.0, freq: 1.0, offset: -14.0, attack: 0.6 },
      { g: 'arm_r', axis: 'roll', amp: 0.0, freq: 1.0, offset: 14.0, attack: 0.6 },
      { g: 'tail', axis: 'pitch', amp: 0.0, freq: 1.0, offset: 3.0, attack: 0.6 },
      { g: 'tail', axis: 'yaw', amp: 4.0, freq: 2.0, cascade: 0.5 },
    ],
  },
  Lunge: {
    // (a bite-snap, its upper body alone: its legs stay planted)
    len: 0.8, loop: false, bob: 0, bobFreq: 1.0,
    channels: [
      { g: 'spine', axis: 'pitch', amp: -5.0, freq: 1.0 },
      { g: 'neck', axis: 'pitch', amp: -10.0, freq: 1.0 },
      { g: 'head', axis: 'pitch', amp: -5.0, freq: 1.0 },
      { g: 'tail', axis: 'pitch', amp: 5.0, freq: 0.5, cascade: 0.3 },
    ],
  },
};

// ---------------------------------------------------------------- the swim wave
/** The body cut into this many groups, head to tail, and each one's swing (degrees): sea_animator.gd's. */
const SWIM_SEGMENTS = 4;
const SWIM_AMP = [2.5, 7.0, 13.0, 20.0];

const isBone = (o: THREE.Object3D): o is THREE.Bone => (o as THREE.Bone).isBone === true;
const boneKids = (b: THREE.Object3D) => b.children.filter(isBone);

/** Its longest chain of bones from a root to a tip: its spine and tail (the root first). */
export function bodyChain(root: THREE.Object3D): THREE.Bone[] {
  const bones: THREE.Bone[] = [];
  root.traverse((o) => { if (isBone(o)) bones.push(o); });
  const longest = (b: THREE.Bone): THREE.Bone[] => {
    let best: THREE.Bone[] = [];
    for (const k of boneKids(b)) { const sub = longest(k); if (sub.length > best.length) best = sub; }
    return [b, ...best];
  };
  let best: THREE.Bone[] = [];
  for (const b of bones) if (!isBone(b.parent!)) { const c = longest(b); if (c.length > best.length) best = c; }
  return best;
}

/** The wave's bone groups (seg1 the head end .. seg4 the tail) and its clips: Idle, Swim and SwimFast. */
export function swimMoves(root: THREE.Object3D, axis: Axis): { rig: MoveRig; clips: Record<string, MoveClip> } | null {
  const chain = bodyChain(root);
  if (chain.length < 3) return null;
  const n = chain.length;
  const rig: MoveRig = {};
  const first: number[] = [];
  chain.forEach((b, i) => {
    const s = Math.min(Math.floor((i / n) * SWIM_SEGMENTS), SWIM_SEGMENTS - 1);
    (rig[`seg${s + 1}`] ??= []).push(b.name);
    first[s] ??= i;
  });
  // one channel a group: its swing graded head to tail, its phase going on where the group before it stopped, so the
  // wave travels the whole body without a jump
  const clip = (len: number, cascade: number, scale: number): MoveClip => ({
    len, loop: true, bob: 0, bobFreq: 1,
    channels: Object.keys(rig).map((g) => {
      const s = Number(g.slice(3)) - 1;
      return { g, axis, amp: SWIM_AMP[Math.min(s, SWIM_AMP.length - 1)] * scale, freq: 1, phase: -cascade * first[s], cascade: -cascade };
    }),
  });
  // (Swim first: a model with no walk clip moves on its first; Idle a slow, small one while it stays put -- GAME TUNING)
  return { rig, clips: { Swim: clip(2.4, 0.55, 1.0), SwimFast: clip(1.3, 0.6, 1.4), Idle: clip(3.6, 0.45, 0.35) } };
}

// ---------------------------------------------------------------- baking
/**
 * Bake clips for a model at rest (its bones as the file left them) into animation clips whose tracks name its bones
 * (so they play on any copy of it). A group's bones the skeleton hasn't, and a clip's groups the rig hasn't, are
 * passed by -- as Beyond Extinction's baker does.
 */
export function bakeMoves(model: THREE.Object3D, rig: MoveRig, clips: Record<string, MoveClip>): THREE.AnimationClip[] {
  model.updateMatrixWorld(true);
  const modelInv = model.getWorldQuaternion(new THREE.Quaternion()).invert();
  const byName = new Map<string, THREE.Bone>();
  model.traverse((o) => { if (isBone(o) && !byName.has(o.name)) byName.set(o.name, o); });
  // (a bone's parent's turn at rest, in the model's frame: where the model-space axis is carried into the bone's own)
  const parentRest = (b: THREE.Bone) => b.parent ? modelInv.clone().multiply(b.parent.getWorldQuaternion(new THREE.Quaternion())) : new THREE.Quaternion();

  const out: THREE.AnimationClip[] = [];
  for (const [name, def] of Object.entries(clips)) {
    const plans = new Map<string, { axis: THREE.Vector3; amp: number; freq: number; phase: number; offset: number; attack: number }[]>();
    for (const ch of def.channels) {
      (rig[ch.g] ?? []).forEach((bone, i) => {
        if (!plans.has(bone)) plans.set(bone, []);
        plans.get(bone)!.push({ axis: AXES[ch.axis], amp: ch.amp ?? 0, freq: ch.freq ?? 1, phase: (ch.phase ?? 0) + (ch.cascade ?? 0) * i, offset: ch.offset ?? 0, attack: ch.attack ?? 0 });
      });
    }
    const times: number[] = [];
    for (let t = 0; t <= def.len + 1e-3; t += BAKE_STEP) times.push(Math.min(t, def.len));
    const tracks: THREE.KeyframeTrack[] = [];
    const q = new THREE.Quaternion(), turn = new THREE.Quaternion(), axis = new THREE.Vector3();
    for (const [boneName, list] of plans) {
      const bone = byName.get(boneName);
      if (!bone) continue;
      const rest = bone.quaternion.clone();
      const inv = parentRest(bone).invert();
      const values: number[] = [];
      for (const t of times) {
        q.copy(rest);
        for (const e of list) {
          // (a one-shot eases its held offset in; a loop holds it whole -- a ramp each loop would jump)
          const ramp = !def.loop && e.attack > 0 ? Math.min(t / e.attack, 1) : 1;
          const deg = e.offset * ramp + e.amp * Math.sin(TAU * e.freq * (t / def.len) + e.phase);
          if (Math.abs(deg) > 1e-4) {
            axis.copy(e.axis).applyQuaternion(inv).normalize();
            turn.setFromAxisAngle(axis, deg * DEG);
            q.premultiply(turn);
          }
        }
        values.push(q.x, q.y, q.z, q.w);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values));
    }
    // (a bob on its root bone)
    const rootBone = def.bob > 0 && rig.root?.[0] ? byName.get(rig.root[0]) : undefined;
    if (rootBone) {
      const o = rootBone.position, pos: number[] = [];
      for (const t of times) pos.push(o.x, o.y + def.bob * (0.5 - 0.5 * Math.cos(TAU * def.bobFreq * (t / def.len) * 2)), o.z);
      tracks.push(new THREE.VectorKeyframeTrack(`${rootBone.name}.position`, times, pos));
    }
    if (tracks.length) {
      const clip = new THREE.AnimationClip(name, def.len, tracks);
      (clip.userData as { once?: boolean }).once = !def.loop;
      out.push(clip);
    }
  }
  return out;
}

/** A model's built-in moves of a kind, baked (none when its skeleton hasn't what they need). */
export function madeClips(model: THREE.Object3D, kind: MadeMoves): THREE.AnimationClip[] {
  if (kind === 'dilo') return bakeMoves(model, DILO_RIG, DILO_CLIPS);
  const swim = swimMoves(model, kind === 'wriggle' ? 'pitch' : 'yaw');
  return swim ? bakeMoves(model, swim.rig, swim.clips) : [];
}
