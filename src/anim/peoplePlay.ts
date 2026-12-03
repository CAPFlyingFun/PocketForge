// anim/peoplePlay.ts
// ------------------------------------------------------------
// 🧍 PEOPLE'S POSES AND CLIPS, PLAYED (Phase 6, the animator's last layer: people's extras). A person is posed by
// the Character Builder's own data -- a pose (`PoseSpec`: its joints in a clinician's degrees, by what each joint IS)
// or a clip (`PoseClip`: poses on a timeline) -- on ANY model that reads as a person: the builder's bodies, Meshy
// humans, a rigged human of his own. No DOM here: the game calls it every frame, the bone editor's panel
// (editor/peoplePoses.ts) calls it as a finger drags.
//
// THE ONE QUESTION THIS FILE ANSWERS: can the turns the builder's pose code makes (ccbs/, '@ccbs/actor/poseLibrary')
// go straight to the walk's rig (src/vendor/ccbs/HumanRigView.ts `HumanRig.apply`, what live3d.ts poses people with)?
//   • THE SAME SHAPE: yes. src/vendor/ccbs/humanRig.ts and humanSkeleton.ts are the builder's files line for line, and
//     HumanRigView.ts is its view/HumanRig.ts but for one import path (scripts/test-people-play.mts checks it): one
//     `JointTurn` -- an axis and an angle in the BIND POSE'S OWN WORLD FRAME -- and one `BindJoint`.
//   • THE SAME JOINT INDICES: yes, when both are read off the same model -- a turn's `joint` indexes the bind list
//     `readBindJoints` reads off its skinned mesh with the most bones, and `measureHuman` names them; HumanRig reads
//     the very same list.
//   • WHAT IT DOESN'T CARRY, and this file adds (the adapter):
//       1. a pose's BODY TURNED AS A WHOLE (`posePose`'s `root`: lying, on all fours) is not a joint's turn: the
//          builder's room turns the whole model; here it is written as the turn of the skeleton's ROOT JOINT (laid
//          over any turn it already has), so one `rig.apply(turns)` poses all of it;
//       2. HELD TO THE BODY'S RANGES, as the builder's room holds a library pose (its passive ranges: a knee bends no
//          further than 142°) -- `posePose` itself is not held;
//       3. A REACH'S METRES: a hand put on a hip is written in metres; how many bind units a metre is, is read off the
//          model (`unitsPerMetreOf`), as the room reads `rig.bindScale`;
//       4. SET ON WHAT HOLDS IT (`restShift`): its feet, a seat, the floor. HumanRig only turns bones, so a kneeling
//          body would float at standing height: the shift says how far to move the model (the room reads its skin;
//          this reads its joints, each with the flesh round it, as Galaxy Defenders' pose player does).
//
// Every pose is worked out when it changes, not every frame (`poseTurns` keeps the last one a rig asked for); a clip
// is worked out each frame it moves (a fraction of a millisecond: the builder's own code, allocating as it goes).
// Plain objects; three only for reading a model's bones.
// ------------------------------------------------------------
import * as THREE from 'three';
import { anglesOfTurns, poseChain, qMul, writeTurn, type BodyAngles } from '@ccbs/actor/bodyAngles';
import { JointLimits } from '@ccbs/actor/jointLimits';
import { sampleAsPose, sampleClip, clipLength, type PoseClip } from '@ccbs/actor/poseClip';
import { posePose, type PoseSpec, type PoseSupport } from '@ccbs/actor/poseLibrary';
import { CORE_POSES } from '@ccbs/data/poses/core';
import { rangeDeg, type Joint } from '@ccbs/data/jointRange';
import { createPoseStore, readClip, readPose } from '@ccbs/sarahlab/poseStore';
import { findSkinnedMesh, readBindJoints } from '../vendor/ccbs/HumanRigView';
import { measureHuman } from '../vendor/ccbs/humanSkeleton';
import { newJointTurn, type BindJoint, type HumanMeasure, type JointTurn, type MutableJointTurn } from '../vendor/ccbs/humanRig';

/** The numbers this file is tuned by. */
export const PEOPLE_PLAY = Object.freeze({
  /**
   * MEASURED: the Character Builder's female body from its crown joint to its lowest joint, metres (HumanRigView.ts:
   * 1.8594 bind units at 1.176471 a metre). A skeleton whose bind units can't be trusted as metres is taken to be this
   * tall, so a hand on a hip lands on its hip whatever units its file is in.
   */
  spanMetres: 1.58,
  /** GAME TUNING: a person read through its bind scale is believed between these heights (metres); else it's scaled to `spanMetres`. */
  believable: Object.freeze([0.5, 3.0] as const),
  /** GAME TUNING: the floor is this far under the lowest joint (a toe's tip), metres. */
  floorUnder: 0.01,
  /** GAME TUNING (Galaxy Defenders' sitPose.ts SIT.pad): the hip joints stand this far over a seat's top, metres. */
  seatPad: 0.1,
  /**
   * GAME TUNING (after Galaxy Defenders' groundPose.ts STANCE.groundPad, measured on its heroine): the flesh round each
   * joint that may rest on the floor, metres -- on the floor, the lowest of them rests on it.
   */
  pads: Object.freeze({ knee: 0.05, ankle: 0.05, toe: 0.03, wrist: 0.03, elbow: 0.04, head: 0.1, pelvis: 0.08 }),
});

/**
 * 🧍 A skeleton read as a person: what the builder's pose code needs, read once. Plain data; when it was read off a
 * model (`personRig`), its bones too, so its pose now can be read back (`readTurns`).
 */
export interface PersonRig {
  /** Its bind pose (the list HumanRig reads too: the same indices). */
  readonly bind: readonly BindJoint[];
  readonly measure: HumanMeasure;
  /** Bind units a metre (a reach's offsets are metres). */
  readonly unitsPerMetre: number;
  /** The skeleton's root joint (parent -1): a pose's body turned as a whole is written as its turn. */
  readonly rootJoint: number;
  /** The bone past each ankle (its toes), left then right; -1: none. */
  readonly toes: readonly [number, number];
  /** Where the floor is in the bind frame (its y), for `restShift`. */
  readonly floorY: number;
  /** Bind units per unit of the model's own frame (the object it was read from): a `restShift` over this moves the model. 1 when read from a bind list alone. */
  readonly perUnit: number;
  /** Read off a model: its bones (the bind list's order), each one's bind rotation, and the rotation its root bone hangs from. */
  readonly bones?: readonly THREE.Bone[];
  readonly bindWorld?: readonly THREE.Quaternion[];
  readonly rootParent?: THREE.Quaternion;
}

/** How a pose is laid on a person. */
export interface PeoplePoseOptions {
  /** A pregnant belly, 0 (none) .. 2 (200%): a pose's `bump` angles are mixed in by it (the builder's `anglesAt`). */
  readonly bump?: number;
  /** Held to the body's passive ranges, as the builder's room holds a library pose (default true). */
  readonly limits?: boolean;
}

/** A clip's options: those of a pose, and its loop (left out: as the clip says). */
export interface PeopleClipOptions extends PeoplePoseOptions {
  readonly loop?: boolean;
}

// ============================================================ reading a person

/**
 * Bind units a metre: the bind scale its file's inverse bind matrices carry (the builder's own reading, `rig.bindScale`)
 * while that makes it a believable person's height; else its height read as `PEOPLE_PLAY.spanMetres` (a file in
 * centimetres, or one whose bind matrices carry no scale).
 */
export function unitsPerMetreOf(bindScale: number, measure: HumanMeasure): number {
  const [least, most] = PEOPLE_PLAY.believable;
  if (bindScale > 0 && Number.isFinite(bindScale)) {
    const tall = measure.height / bindScale;
    if (tall >= least && tall <= most) return bindScale;
  }
  return measure.height > 0 ? measure.height / PEOPLE_PLAY.spanMetres : 1;
}

/**
 * 🧍 A person from its bind list alone (a game that already has its walk's rig: `personRigFrom(live.rig.bind,
 * { measure: live.measure, unitsPerMetre: unitsPerMetreOf(live.rig.bindScale, live.measure) })`). Null when it doesn't
 * read as a person (the builder's `measureHuman` refuses it, or it has no legs).
 */
export function personRigFrom(bind: readonly BindJoint[], given: { measure?: HumanMeasure; unitsPerMetre?: number; perUnit?: number } = {}): PersonRig | null {
  let measure: HumanMeasure;
  try { measure = given.measure ?? measureHuman(bind); } catch { return null; }
  if (!(measure.legLength > 0)) return null;
  const rootJoint = bind.findIndex((b) => b.parent < 0);
  if (rootJoint < 0) return null;
  const unitsPerMetre = given.unitsPerMetre && given.unitsPerMetre > 0 ? given.unitsPerMetre : unitsPerMetreOf(0, measure);
  const toeOf = (ankle: number) => bind.findIndex((b) => b.parent === ankle);
  let lowest = Infinity;
  for (const b of bind) lowest = Math.min(lowest, b.y);
  return {
    bind, measure, unitsPerMetre, rootJoint,
    toes: [toeOf(measure.joints.ankleL), toeOf(measure.joints.ankleR)],
    floorY: lowest - PEOPLE_PLAY.floorUnder * unitsPerMetre,
    perUnit: given.perUnit && given.perUnit > 0 ? given.perUnit : 1,
  };
}

/**
 * 🧍 A model read as a person: its skinned mesh with the most bones (as HumanRig reads it: the same joint indices),
 * measured as the builder measures, its bind scale and bones kept. Pass the model's OWN root (the copy of its file's
 * scene), not a pivot turned round it: its frame is taken as the bind's (up to a scale). Null when it isn't a person.
 */
export function personRig(root: THREE.Object3D): PersonRig | null {
  const skin = findSkinnedMesh(root);
  if (!skin) return null;
  let bind: BindJoint[];
  try { bind = readBindJoints(root); } catch { return null; }
  const bones = skin.skeleton.bones.slice();
  // each bone's bind rotation and the scale the bind matrices carry (HumanRig's own reading)
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const bindWorld: THREE.Quaternion[] = [];
  let bindScale = 1;
  bones.forEach((_, i) => {
    const q = new THREE.Quaternion();
    m.copy(skin.skeleton.boneInverses[i]).invert().decompose(p, q, s);
    if (i === 0) bindScale = s.x;
    bindWorld.push(q.normalize());
  });
  let measure: HumanMeasure;
  try { measure = measureHuman(bind); } catch { return null; }
  // bind units per unit of the model's frame: its longest bone measured both ways (a bone's length never changes as
  // it is posed, so this is true whatever pose it is in now)
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  let longest = -1, bindLength = 0;
  bind.forEach((b, i) => {
    if (b.parent < 0) return;
    const a = bind[b.parent], d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (d > bindLength) { bindLength = d; longest = i; }
  });
  let perUnit = 1;
  if (longest >= 0) {
    const a = new THREE.Vector3().setFromMatrixPosition(bones[longest].matrixWorld).applyMatrix4(toRoot);
    const b = new THREE.Vector3().setFromMatrixPosition(bones[bind[longest].parent].matrixWorld).applyMatrix4(toRoot);
    if (a.distanceTo(b) > 1e-9) perUnit = bindLength / a.distanceTo(b);
  }
  const rig = personRigFrom(bind, { measure, unitsPerMetre: unitsPerMetreOf(bindScale, measure), perUnit });
  if (!rig) return null;
  // the rotation its root bone hangs from, in the model's frame (the armature's: the identity on the builder's bodies)
  const rootBone = bones[rig.rootJoint], parent = rootBone.parent;
  const rootParent = new THREE.Quaternion();
  if (parent && parent !== root) new THREE.Matrix4().multiplyMatrices(toRoot, parent.matrixWorld).decompose(p, rootParent, s);
  return { ...rig, bones, bindWorld, rootParent: rootParent.normalize() };
}

/**
 * The root bone's own rotation at its bind (`P⁻¹ · B`, P the rotation it hangs from), worked out without reading the
 * bone: a HumanRig made while the root bone is posed takes its pose for its bind. Null for a rig read from a list.
 */
export function rootBindLocal(rig: PersonRig, out = new THREE.Quaternion()): THREE.Quaternion | null {
  if (!rig.bindWorld || !rig.rootParent) return null;
  return out.copy(rig.rootParent).invert().multiply(rig.bindWorld[rig.rootJoint]).normalize();
}

/**
 * Its bones as they are posed now, as turns in the builder's terms (an axis and an angle in the bind frame; every bone,
 * in order): a bone's own rotation is `P⁻¹ · R · B` (HumanRig), so R = P · local · B⁻¹. Empty for a rig read from a list.
 */
export function readTurns(rig: PersonRig): JointTurn[] {
  const { bones, bindWorld, rootParent } = rig;
  if (!bones || !bindWorld || !rootParent) return [];
  const out: JointTurn[] = [];
  const q = new THREE.Quaternion(), b = new THREE.Quaternion();
  bones.forEach((bone, i) => {
    const parent = rig.bind[i].parent;
    q.copy(parent >= 0 ? bindWorld[parent] : rootParent).multiply(bone.quaternion).multiply(b.copy(bindWorld[i]).invert()).normalize();
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    const sn = Math.hypot(q.x, q.y, q.z);
    out.push(sn < 1e-9 ? { joint: i, ax: 0, ay: 1, az: 0, radians: 0 } : { joint: i, ax: q.x / sn, ay: q.y / sn, az: q.z / sn, radians: 2 * Math.atan2(sn, q.w) });
  });
  return out;
}

/** Its pose now as the builder's angles (its Pose Builder's START FROM): `readTurns` read back by `anglesOfTurns`. */
export function anglesNow(rig: PersonRig): BodyAngles {
  const turns = readTurns(rig);
  return turns.length ? anglesOfTurns(rig.measure, rig.bind, turns) : {};
}

// ============================================================ the library

/** 🧍 The builder's own sixteen (its core sheet, ccbs/src/data/poses/core.ts). */
export function corePoses(): readonly PoseSpec[] {
  return CORE_POSES;
}

const nameKey = (name: string) => name.trim().toLowerCase();

/** Lists joined in order, each id and each name (trimmed, any case) once: the first one kept. */
function joinOnce<T extends { readonly id: string; readonly name: string }>(lists: readonly (readonly T[] | undefined)[]): T[] {
  const ids = new Set<string>(), names = new Set<string>(), out: T[] = [];
  for (const list of lists) for (const x of list ?? []) {
    const n = nameKey(x.name);
    if (ids.has(x.id) || names.has(n)) continue;
    ids.add(x.id); names.add(n); out.push(x);
  }
  return out;
}

/**
 * 🧍 The poses a game and the panel see: the project's first, then this device's (the builder's store: the room's on
 * the same site), then the builder's sixteen -- each name once and each id once, the first kept.
 */
export function libraryWith(projectPoses?: readonly PoseSpec[], devicePoses?: readonly PoseSpec[]): PoseSpec[] {
  return joinOnce([projectPoses, devicePoses, CORE_POSES]);
}

/** 🧍 His own poses (the Pose Builder's MY POSES): the project's, then this device's, each name and id once -- no core. */
export function posesWith(projectPoses?: readonly PoseSpec[], devicePoses?: readonly PoseSpec[]): PoseSpec[] {
  return joinOnce([projectPoses, devicePoses]);
}

/**
 * `list` with `item` in it: in the place of the one with its id (or, failing that, its name), every other of its name
 * taken out (a name once); added at the end when it is new.
 */
export function keepIn<T extends { readonly id: string; readonly name: string }>(list: readonly T[], item: T): T[] {
  const n = nameKey(item.name), out: T[] = [];
  const at = list.some((x) => x.id === item.id) ? (x: T) => x.id === item.id : (x: T) => nameKey(x.name) === n;
  let placed = false;
  for (const x of list) {
    if (at(x)) { if (!placed) { out.push(item); placed = true; } }
    else if (nameKey(x.name) !== n) out.push(x);
  }
  if (!placed) out.push(item);
  return out;
}

/** 🎬 The clips a game and the panel see: the project's, then this device's, each name and id once (the builder ships none). */
export function clipsWith(projectClips?: readonly PoseClip[], deviceClips?: readonly PoseClip[]): PoseClip[] {
  return joinOnce([projectClips, deviceClips]);
}

/** A game's people's poses and clips, as `peopleTurns` looks them up. */
export interface PeopleLibrary { readonly poses: readonly PoseSpec[]; readonly clips: readonly PoseClip[] }

/**
 * 🎮 What a game sees, made once as it starts: `libraryWith` and `clipsWith` of the project's own (Project.peoplePoses)
 * and this device's (`devicePeople()`; left out on a player that shouldn't see them).
 */
export function peopleLibrary(project?: { poses?: readonly PoseSpec[]; clips?: readonly PoseClip[] } | null, device?: PeopleLibrary | null): PeopleLibrary {
  return { poses: libraryWith(project?.poses, device?.poses), clips: clipsWith(project?.clips, device?.clips) };
}

/** 📱 This device's own (the builder's store, poseStore.ts, under its own key: the room's on the same site too), read now. */
export function devicePeople(): PeopleLibrary {
  const store = createPoseStore();
  return { poses: [...store.poses()], clips: [...store.clips()] };
}

/**
 * 🛡 Project.peoplePoses from a file, read STRICTLY by the builder's own readers (poseStore.ts `readPose`, `readClip`: a
 * file from a phone's download folder is not trusted), each name and id once. Anything else: none.
 */
export function readPeoplePoses(raw: unknown): { poses: PoseSpec[]; clips: PoseClip[] } {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as { poses?: unknown; clips?: unknown }) : {};
  const poses = (Array.isArray(o.poses) ? o.poses : []).map(readPose).filter((p): p is PoseSpec => !!p);
  const clips = (Array.isArray(o.clips) ? o.clips : []).map(readClip).filter((c): c is PoseClip => !!c);
  return { poses: joinOnce([poses]), clips: joinOnce([clips]) };
}

/** A pose by its id, else by its name (trimmed, any case: "hands on hips" finds "Hands on hips"). */
export function findPose(list: readonly PoseSpec[], nameOrId: string): PoseSpec | undefined {
  const n = nameKey(nameOrId);
  return list.find((p) => p.id === nameOrId) ?? list.find((p) => nameKey(p.name) === n);
}

/** A clip by its id, else by its name. */
export function findClip(list: readonly PoseClip[], nameOrId: string): PoseClip | undefined {
  const n = nameKey(nameOrId);
  return list.find((c) => c.id === nameOrId) ?? list.find((c) => nameKey(c.name) === n);
}

// ============================================================ turns

/** What a rig was last asked for, and its turns (a pose held is worked out once). */
interface Kept {
  spec: PoseSpec | null;
  bump: number;
  held: boolean;
  turns: MutableJointTurn[];
  made: MutableJointTurn[];
  limited: MutableJointTurn[];
}
const kept = new WeakMap<PersonRig, Kept>();
const limitsOf = new WeakMap<PersonRig, JointLimits>();

/** The body's passive ranges (the builder's joint table, a woman's: the room's own for both its bodies). */
function limits(rig: PersonRig): JointLimits {
  let l = limitsOf.get(rig);
  if (!l) {
    l = new JointLimits(rig.measure, rig.bind, (joint, motion) => rangeDeg(joint as Joint, motion as never, 'female', 'passive'));
    limitsOf.set(rig, l);
  }
  return l;
}

/** `from` into `to`, grown or cut to its length. */
function copyTurns(from: readonly JointTurn[], to: MutableJointTurn[]): MutableJointTurn[] {
  while (to.length < from.length) to.push(newJointTurn());
  to.length = from.length;
  for (let k = 0; k < from.length; k++) {
    const f = from[k], t = to[k];
    t.joint = f.joint; t.ax = f.ax; t.ay = f.ay; t.az = f.az; t.radians = f.radians;
  }
  return to;
}

/** The body's turn as a whole on the root joint: laid over the root's own turn if it has one, else added. */
function withBodyTurn(turns: MutableJointTurn[], rootJoint: number, body: readonly [number, number, number, number]): void {
  let k = -1;
  for (let i = turns.length - 1; i >= 0; i--) if (turns[i].joint === rootJoint) { k = i; break; }
  const b: [number, number, number, number] = [body[0], body[1], body[2], body[3]];
  if (k < 0) { const t = newJointTurn(); turns.push(t); writeTurn(t, rootJoint, b); return; }
  const t = turns[k], h = Math.sin(t.radians / 2);
  writeTurn(t, rootJoint, qMul(b, [t.ax * h, t.ay * h, t.az * h, Math.cos(t.radians / 2)]));
}

/**
 * 🧍 A pose's turns for this person, in the shape `HumanRig.apply` takes (written into `out`, its length set; returned):
 * the builder's `posePose` at its belly, held to the body's ranges, its body's turn as a whole on the root joint. Every
 * joint it doesn't name is at its bind (HumanRig.apply puts it there). The last pose a rig asked for is kept: asked
 * again (the same object), it is copied, not worked out.
 */
export function poseTurns(rig: PersonRig, spec: PoseSpec, out: MutableJointTurn[] = [], options: PeoplePoseOptions = {}): readonly JointTurn[] {
  const bump = Math.min(2, Math.max(0, options.bump ?? 0)), held = options.limits !== false;
  let k = kept.get(rig);
  if (!k) { k = { spec: null, bump: NaN, held: true, turns: [], made: [], limited: [] }; kept.set(rig, k); }
  if (k.spec !== spec || k.bump !== bump || k.held !== held) {
    const placed = posePose(rig.measure, rig.bind, spec, { bump, unitsPerMetre: rig.unitsPerMetre }, k.made);
    copyTurns(held ? limits(rig).limit(placed.turns, k.limited) : placed.turns, k.turns);
    withBodyTurn(k.turns, rig.rootJoint, placed.root);
    k.spec = spec; k.bump = bump; k.held = held;
  }
  return copyTurns(k.turns, out);
}

/** A clip's lookup of its keys' poses: an id, else a name. */
const lookIn = (library: readonly PoseSpec[]) => (id: string) => findPose(library, id);

/**
 * 🎬 A clip at `t` seconds as a pose of its own (the builder's `sampleClip` → `sampleAsPose`): looped round if it loops
 * (or `options.loop` says so), else held at its ends. Its keys' poses by id (or name) in `library`. Null when none of
 * its keys' poses is found.
 */
export function clipPoseAt(clip: PoseClip, t: number, library: readonly PoseSpec[], options: PeopleClipOptions = {}): PoseSpec | null {
  const loop = options.loop ?? clip.loop === true;
  const at = sampleClip(loop === (clip.loop === true) ? clip : { ...clip, loop }, t, lookIn(library), Math.min(2, Math.max(0, options.bump ?? 0)));
  return at ? sampleAsPose(clip, at) : null;
}

/** 🎬 A clip's turns at `t` seconds (as `poseTurns`); null when none of its keys' poses is found (keep what it was doing). */
export function clipTurns(rig: PersonRig, clip: PoseClip, t: number, library: readonly PoseSpec[], out: MutableJointTurn[] = [], options: PeopleClipOptions = {}): readonly JointTurn[] | null {
  const spec = clipPoseAt(clip, t, library, options);
  return spec ? poseTurns(rig, spec, out, options) : null;
}

/** What `peopleTurns` found and how it stands. */
export interface PeopleShown {
  readonly turns: readonly JointTurn[];
  /** The pose shown (a clip's moment as a pose): its `support` and `seat` say what holds it (`restShift`). */
  readonly spec: PoseSpec;
  /** The clip played, or null for a pose. */
  readonly clip: PoseClip | null;
  /** A clip's length, seconds (0 for a pose). */
  readonly length: number;
  /** A clip played once that has reached its end (it holds its last pose). */
  readonly ended: boolean;
}

/**
 * 🎮 One call a frame for a game: whatever `name` is in the library -- a POSE by that name (or id), else a CLIP, at `t`
 * seconds since it began -- as turns for `rig.apply`. Null when the name is neither: nothing is guessed, the caller
 * keeps what it was doing (and says so once).
 */
export function peopleTurns(rig: PersonRig, library: PeopleLibrary, name: string, t: number, out: MutableJointTurn[] = [], options: PeopleClipOptions = {}): PeopleShown | null {
  const pose = findPose(library.poses, name);
  if (pose) return { turns: poseTurns(rig, pose, out, options), spec: pose, clip: null, length: 0, ended: false };
  const clip = findClip(library.clips, name);
  if (!clip) return null;
  const spec = clipPoseAt(clip, t, library.poses, options);
  if (!spec) return null;
  const length = clipLength(clip), loop = options.loop ?? clip.loop === true;
  return { turns: poseTurns(rig, spec, out, options), spec, clip, length, ended: !loop && t >= length };
}

// ============================================================ set on what holds it

/**
 * 🪑 How far to move the whole body (bind units, in the bind frame: x, y up, z) so that, posed by `turns`, it rests on
 * what holds it -- its FEET at their standing heights; a SEAT `seat` metres high (its hip joints `PEOPLE_PLAY.seatPad`
 * over it); the FLOOR (the lowest of its knees, ankles, toes, wrists, elbows, head and pelvis, each with its flesh) --
 * and its hips' middle stays across where it is standing. A model is moved by this over `rig.perUnit` (its own units).
 */
export function restShift(rig: PersonRig, turns: readonly JointTurn[], hold: { readonly support: PoseSupport; readonly seat?: number }, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const { pos } = poseChain(rig.bind, turns);
  const j = rig.measure.joints, b = rig.bind, upm = rig.unitsPerMetre;
  out[0] = (b[j.hipL].x + b[j.hipR].x) / 2 - (pos[j.hipL][0] + pos[j.hipR][0]) / 2;
  out[2] = (b[j.hipL].z + b[j.hipR].z) / 2 - (pos[j.hipL][2] + pos[j.hipR][2]) / 2;
  if (hold.support === 'seat') {
    out[1] = rig.floorY + ((hold.seat ?? 0.45) + PEOPLE_PLAY.seatPad) * upm - (pos[j.hipL][1] + pos[j.hipR][1]) / 2;
  } else if (hold.support === 'feet') {
    // its feet where they stand standing
    let low = Infinity;
    for (const f of [j.ankleL, j.ankleR, rig.toes[0], rig.toes[1]]) if (f >= 0) low = Math.min(low, pos[f][1] - b[f].y);
    out[1] = Number.isFinite(low) ? -low : 0;
  } else {
    const P = PEOPLE_PLAY.pads;
    let low = Infinity;
    const rest = (joint: number, pad: number) => { if (joint >= 0) low = Math.min(low, pos[joint][1] - pad * upm); };
    rest(j.kneeL, P.knee); rest(j.kneeR, P.knee); rest(j.ankleL, P.ankle); rest(j.ankleR, P.ankle);
    rest(rig.toes[0], P.toe); rest(rig.toes[1], P.toe); rest(j.wristL, P.wrist); rest(j.wristR, P.wrist);
    rest(j.elbowL, P.elbow); rest(j.elbowR, P.elbow); rest(j.head, P.head); rest(j.pelvis, P.pelvis);
    out[1] = Number.isFinite(low) ? rig.floorY - low : 0;
  }
  return out;
}
