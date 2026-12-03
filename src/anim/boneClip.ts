// anim/boneClip.ts
// ------------------------------------------------------------
// 🎬 THE ANIMATOR'S CLIP MATHS (Phase 6; Joshua, 2026-12-03: "a bone is a bone"): a clip made in the animator
// (types.ts BoneClip) read at any moment, put on a model's bones, baked into an ordinary three.js clip that plays
// exactly as a model's own do, and a model's own clip turned back into keys to edit.
//
//   • A key's turns are each bone's turn FROM ITS REST, in degrees about its own X, Y and Z (Euler XYZ), by its name in
//     the file; a bone left out of a key is at rest. On the model a bone's quaternion is its rest × its turn's.
//   • Between two keys the EARLIER key's ease: 'smooth' (in and out -- the default, as the Character Builder's Pose
//     Builder has it), 'linear' (straight) or 'hold' (stays until the next key). Turns go from key to key as
//     quaternions (slerp: always the short way round, so two keys more than 180° apart go the other way).
//   • A loop wraps round, from its last key back to its first; a clip played once holds its first key before it and
//     its last key after it.
//   • The hips are moved in the MODEL's frame (x its right, y up, z its front), in shares of its height, turned into the
//     hips bone's parent's frame (a Meshy or Mixamo armature is scaled and turned: the move is still the model's).
//   • The sliders' helpers: the pose read back off the bones, mirrored left for right, kept to a bone's limits, a
//     chain's turn shared along it.
//
// three.js only: no page, no DOM. Nothing is worked out at import; applyPose allocates nothing (it runs every frame).
// ------------------------------------------------------------
import * as THREE from 'three';
import type { BoneClip, BoneEase, BoneKey, BoneLimit } from '../types';

const DEG = Math.PI / 180;

/** 🦴 A bone's turn from its rest: degrees about its own X, Y and Z (Euler XYZ), as a key keeps it. */
export type Turn = [number, number, number];

/** 🧍 One moment as the sliders read it: each bone's turn (a bone left out: at rest), and the hips' move (BoneKey.hips). */
export interface Pose { turns: Map<string, Turn>; hips?: [number, number, number] }

/** 🦴 Each bone's rest, by its name in the file: its local quaternion and position as the model was loaded. */
export interface Rest { q: Map<string, THREE.Quaternion>; p: Map<string, THREE.Vector3> }

/** A key with no ease eases 'smooth' into the next (the Character Builder's Pose Builder's default). */
export const DEFAULT_EASE: BoneEase = 'smooth';
/** A bone turned less than this from its rest is read as at rest, and left out of a key (degrees; the brief's: GAME TUNING). */
export const REST_NEAR_DEG = 0.05;
/**
 * A baked clip's samples a second (Beyond Extinction's baker's, and madeMoves.ts's: 30). MEASURED (2026-12-03, three
 * 0.185): a bone swung 170° over a second, eased 'smooth', strays at most 0.14° between two samples from the clip.
 */
export const BAKE_FPS = 30;
/**
 * A 'hold' baked into a three.js clip steps: one sample this long before the next key still holds the pose (seconds;
 * GAME TUNING -- a tenth of a millisecond, well over a Float32 time's step for a clip of minutes).
 */
export const HOLD_EDGE = 1e-4;
/** Two samples nearer than this are one (seconds: under HOLD_EDGE, over a Float32 time's own step). */
const SAME_TIME = 2e-5;

// (scratch, reused: nothing here is kept between calls)
const _euler = new THREE.Euler();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _target = new THREE.Quaternion();
const _hips = new THREE.Vector3();
const _m3 = new THREE.Matrix3();
const IDENTITY = new THREE.Quaternion();

/** Rounded to 0.01, and never -0. */
const r2 = (v: number) => { const r = Math.round(v * 100) / 100; return r === 0 ? 0 : r; };
/** A number from the file, or 0 (a hand-edited project may have holes). */
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const has = (o: object | undefined, k: string) => !!o && Object.hasOwn(o, k);

// ---------------------------------------------------------------- turns and quaternions
/**
 * 🦴 Each bone's rest, by its name in the file: its local quaternion and position now (call it on the model as it was
 * loaded, before anything is played on it). Two bones of one name: the first.
 */
export function restOf(bones: readonly THREE.Bone[]): Rest {
  const rest: Rest = { q: new Map(), p: new Map() };
  for (const b of bones) {
    if (rest.q.has(b.name)) continue;
    rest.q.set(b.name, b.quaternion.clone());
    rest.p.set(b.name, b.position.clone());
  }
  return rest;
}

/** 🔄 A turn (degrees about X, Y, Z: Euler XYZ) as a quaternion. A number that isn't one counts as 0. */
export function turnQuaternion(turn: readonly [number, number, number], out = new THREE.Quaternion()): THREE.Quaternion {
  _euler.set(num(turn?.[0]) * DEG, num(turn?.[1]) * DEG, num(turn?.[2]) * DEG, 'XYZ');
  return out.setFromEuler(_euler);
}

/**
 * 🔄 A quaternion back as a turn: degrees about X, Y, Z (Euler XYZ), rounded to 0.01 -- three's own reading, X and Z
 * within ±180 and Y within ±90 (see nearestTurn for the same turn written nearest another).
 */
export function quaternionTurn(q: THREE.Quaternion, out: Turn = [0, 0, 0]): Turn {
  _euler.setFromQuaternion(_qa.copy(q).normalize(), 'XYZ');
  out[0] = r2(_euler.x / DEG);
  out[1] = r2(_euler.y / DEG);
  out[2] = r2(_euler.z / DEG);
  return out;
}

/**
 * 🎚 The same turn written nearest another (rounded to 0.01): a turn has two Euler XYZ readings, (x, y, z) and
 * (x + 180, 180 - y, z + 180), each of whose angles may also go round any number of times. A slider reading a turn
 * between a key at Y 100° and one at Y 120° shows Y 110°, not X 180 Y 70 Z 180; one past 180° keeps going (190, not -170).
 */
export function nearestTurn(turn: readonly [number, number, number], near: readonly [number, number, number], out: Turn = [0, 0, 0]): Turn {
  const n0 = num(near[0]), n1 = num(near[1]), n2 = num(near[2]);
  const wrap = (v: number, to: number) => v + 360 * Math.round((to - v) / 360);
  let best = Infinity, bx = 0, by = 0, bz = 0;
  for (let k = 0; k < 2; k++) {
    const x = wrap(k ? num(turn[0]) + 180 : num(turn[0]), n0);
    const y = wrap(k ? 180 - num(turn[1]) : num(turn[1]), n1);
    const z = wrap(k ? num(turn[2]) + 180 : num(turn[2]), n2);
    const d = (x - n0) ** 2 + (y - n1) ** 2 + (z - n2) ** 2;
    if (d < best - 1e-9) { best = d; bx = x; by = y; bz = z; }
  }
  out[0] = r2(bx); out[1] = r2(by); out[2] = r2(bz);
  return out;
}

/** How far a quaternion turns, in degrees (0 .. 180), the steady way (atan2, not acos: true for the smallest turns). */
function angleOf(q: THREE.Quaternion): number {
  return (2 * Math.atan2(Math.hypot(q.x, q.y, q.z), Math.abs(q.w))) / DEG;
}

// ---------------------------------------------------------------- a clip at a moment
/** A clip's keys by time (the clip's own array when it is in order; a key whose time isn't a number is passed by). */
function keysByTime(clip: BoneClip): readonly BoneKey[] {
  const k = clip.keys ?? [];
  let ok = true;
  for (let i = 0; i < k.length && ok; i++) ok = Number.isFinite(k[i].t) && (i === 0 || k[i].t >= k[i - 1].t);
  return ok ? k : k.filter((key) => Number.isFinite(key.t)).sort((a, b) => a.t - b.t);
}

/** The earlier key's ease on a fraction of the way: 'smooth' smoothstep (3f² - 2f³), 'linear' straight, 'hold' none of it. */
function eased(ease: BoneEase | undefined, f: number): number {
  const e = ease ?? DEFAULT_EASE;
  return e === 'linear' ? f : e === 'hold' ? 0 : f * f * (3 - 2 * f);
}

interface Moment { a: BoneKey; b: BoneKey; share: number }

/** The way from key a (at `start`) to key b (at `end`) at time t, eased by a's ease. */
function between(a: BoneKey, b: BoneKey, start: number, end: number, t: number): Moment {
  const span = end - start;
  const f = span > 1e-9 ? Math.min(1, Math.max(0, (t - start) / span)) : 1;
  return { a, b, share: eased(a.ease, f) };
}

/** Where a clip is at t: the key before, the key after, and the share of the way (eased). Null: it has no keys. */
function momentAt(clip: BoneClip, t: number): Moment | null {
  const keys = keysByTime(clip);
  const n = keys.length;
  if (!n) return null;
  const first = keys[0], last = keys[n - 1];
  if (n === 1) return { a: first, b: first, share: 0 };
  if (!Number.isFinite(t)) t = 0;
  const length = clip.length;
  if (clip.loop && length > 0) {
    t %= length;
    if (t < 0) t += length;
    if (t >= length) t = 0; // (a hair under 0 wraps to the length itself)
    // (across the wrap: from the last key round to the first, a loop later)
    if (t < first.t || t >= last.t) return between(last, first, last.t, first.t + length, t < first.t ? t + length : t);
  } else {
    if (t <= first.t) return { a: first, b: first, share: 0 };
    if (t >= last.t) return { a: last, b: last, share: 0 };
  }
  // the last key at or before t (keys[lo].t <= t < keys[hi].t)
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (keys[mid].t <= t) lo = mid; else hi = mid;
  }
  return between(keys[lo], keys[hi], keys[lo].t, keys[hi].t, t);
}

/**
 * ⏱ Where a clip is at t seconds, for the timeline: the key before and the key after (indices in clip.keys; the same
 * key at either end of a clip played once, or for a clip of one key), and the share of the way between them, eased by
 * the earlier key's ease (0: the key before, 1: the key after). Null for a clip with no keys.
 */
export function clipMoment(clip: BoneClip, t: number): { from: number; to: number; share: number } | null {
  const m = momentAt(clip, t);
  return m ? { from: clip.keys.indexOf(m.a), to: clip.keys.indexOf(m.b), share: m.share } : null;
}

/** 🦴 Every bone a clip turns: each bone named in any of its keys, in the order they first come. */
export function clipBones(clip: BoneClip): string[] {
  const out = new Set<string>();
  for (const k of clip.keys ?? []) for (const bone of Object.keys(k.turns ?? {})) out.add(bone);
  return [...out];
}

/** The hips' move at a moment: lerped by the same share (a key with none: [0, 0, 0]); none when neither key has one. */
function hipsAt(m: Moment): [number, number, number] | undefined {
  const a = m.a.hips, b = m.b.hips;
  if (!a && !b) return undefined;
  const s = m.share, at = (i: number) => { const x = num(a?.[i]), y = num(b?.[i]); return x + (y - x) * s; };
  return [at(0), at(1), at(2)];
}

/** Each bone's offset quaternion at a moment (the bones of its two keys). */
function quatsAt(m: Moment): Map<string, THREE.Quaternion> {
  const q = new Map<string, THREE.Quaternion>();
  const ta = m.a.turns ?? {}, tb = m.b.turns ?? {};
  for (const bone of Object.keys(ta)) {
    const qa = turnQuaternion(ta[bone]);
    if (m.share > 0) qa.slerp(has(tb, bone) ? turnQuaternion(tb[bone], _qb) : IDENTITY, m.share);
    q.set(bone, qa);
  }
  if (m.b !== m.a) {
    for (const bone of Object.keys(tb)) {
      if (has(ta, bone)) continue;
      // (a bone at rest in the earlier key: from rest)
      q.set(bone, new THREE.Quaternion().slerp(turnQuaternion(tb[bone], _qb), m.share));
    }
  }
  return q;
}

/**
 * 🎬 A clip at t seconds: each bone's OFFSET quaternion from its rest (a bone not in the map: at rest), and the hips'
 * move (left out when neither key round t has one). A loop wraps t into [0, length) and goes from its last key back to
 * its first across the wrap; a clip played once holds its first key before it and its last after it. Between two keys
 * the earlier key's ease ('smooth' when it has none); turns are slerped as quaternions; a bone in one key and not the
 * other goes to or from rest; the hips are lerped the same way ([0, 0, 0] where a key has none).
 */
export function sampleQuats(clip: BoneClip, t: number): { q: Map<string, THREE.Quaternion>; hips?: [number, number, number] } {
  const m = momentAt(clip, t);
  if (!m) return { q: new Map() };
  const hips = hipsAt(m);
  return hips ? { q: quatsAt(m), hips } : { q: quatsAt(m) };
}

/**
 * 🎚 The same moment as turns, for the sliders: each bone's turn written nearest the straight way between its two
 * keys' turns (nearestTurn), so a slider moves smoothly from one key's number to the next's, and shows a key's own
 * number at the key (to 0.01). Every bone of the two keys round t is in it, a bone at rest as [0, 0, 0].
 */
export function sampleTurns(clip: BoneClip, t: number): Pose {
  const turns = new Map<string, Turn>();
  const m = momentAt(clip, t);
  if (!m) return { turns };
  const ta = m.a.turns ?? {}, tb = m.b.turns ?? {}, s = m.share;
  const near: Turn = [0, 0, 0];
  for (const [bone, q] of quatsAt(m)) {
    const a = has(ta, bone) ? ta[bone] : undefined, b = has(tb, bone) ? tb[bone] : undefined;
    for (let i = 0; i < 3; i++) { const x = num(a?.[i]), y = num(b?.[i]); near[i] = x + (y - x) * s; }
    turns.set(bone, nearestTurn(quaternionTurn(q), near));
  }
  const hips = hipsAt(m);
  return hips ? { turns, hips } : { turns };
}

// ---------------------------------------------------------------- on the model
/**
 * 🧍 How the hips' move (BoneKey.hips: the MODEL's frame, shares of its height) moves the hips bone, in its parent's
 * frame: offset × height in the model root's own units, carried into the world by the model's matrixWorld and back
 * into the bone's parent's frame by the inverse of the parent's -- as directions, scale and all (a Meshy armature at
 * 0.01 and turned 90°: the move is still up for y). Add it to the bone's rest position. The model's and the parent's
 * world matrices are brought up to date first (the bones above the hips may just have been turned).
 */
export function hipsToLocal(
  offset: readonly [number, number, number], bone: THREE.Object3D, model: THREE.Object3D, height: number, out = new THREE.Vector3(),
): THREE.Vector3 {
  out.set(num(offset[0]), num(offset[1]), num(offset[2])).multiplyScalar(num(height));
  model.updateWorldMatrix(true, false);
  out.applyMatrix3(_m3.setFromMatrix4(model.matrixWorld));
  const parent = bone.parent;
  if (parent) {
    parent.updateWorldMatrix(true, false);
    out.applyMatrix3(_m3.setFromMatrix4(parent.matrixWorld).invert());
  }
  return out;
}

/** What applyPose may be told: how much of the pose, which bones, and the hips. */
export interface ApplyOptions {
  /** 0 .. 1: under 1, each bone slerps from where it is now toward the pose (one clip layered over another). Default 1. */
  weight?: number;
  /** Only these bones (by name) are set; the rest are left as they are. */
  only?: ReadonlySet<string>;
  /** The hips bone moved by the hips' move (BoneKey.hips) in a model `height` tall (the model root's own units). */
  hips?: { bone: string; offset: readonly [number, number, number]; height: number; model: THREE.Object3D };
}

/**
 * 🦴 Put a pose on the bones: each bone's quaternion = its rest × its offset (a bone not in `offsets`: its rest; a bone
 * the rest has not: passed by). With `only`, only those bones are set (the hips too: moved only when the hips bone is
 * among them). With a weight under 1, each bone slerps from its CURRENT quaternion toward that, and the hips lerp the
 * same. The hips: bone.position = its rest position + hipsToLocal(offset), turned after the bones are. Allocates nothing.
 */
export function applyPose(
  bones: ReadonlyMap<string, THREE.Bone>, rest: Rest, offsets: ReadonlyMap<string, THREE.Quaternion>, opts: ApplyOptions = {},
): void {
  const w = opts.weight === undefined ? 1 : Math.min(1, Math.max(0, num(opts.weight)));
  if (w <= 0) return;
  const only = opts.only;
  for (const [name, bone] of bones) {
    if (only && !only.has(name)) continue;
    const r = rest.q.get(name);
    if (!r) continue;
    _target.copy(r);
    const off = offsets.get(name);
    if (off) _target.multiply(off);
    if (w >= 1) bone.quaternion.copy(_target); else bone.quaternion.slerp(_target, w);
  }
  const hips = opts.hips;
  if (hips && (!only || only.has(hips.bone))) {
    const bone = bones.get(hips.bone), p0 = rest.p.get(hips.bone);
    if (bone && p0) {
      hipsToLocal(hips.offset, bone, hips.model, hips.height, _hips).add(p0);
      if (w >= 1) bone.position.copy(_hips); else bone.position.lerp(_hips, w);
    }
  }
}

/**
 * 🧍 Each bone's turn now, from its rest (the sliders' numbers for a pose made by hand on the model): bones within
 * REST_NEAR_DEG of their rest, and bones the rest has not, are left out.
 */
export function poseFromBones(bones: ReadonlyMap<string, THREE.Bone>, rest: Rest): Map<string, Turn> {
  const out = new Map<string, Turn>();
  for (const [name, bone] of bones) {
    const r = rest.q.get(name);
    if (!r) continue;
    _target.copy(r).invert().multiply(bone.quaternion);
    if (angleOf(_target) < REST_NEAR_DEG) continue;
    out.set(name, quaternionTurn(_target));
  }
  return out;
}

// ---------------------------------------------------------------- baked for three.js
/** What toThreeClip may be told: samples a second, and how the hips' move goes into the hips bone's parent's frame. */
export interface BakeOptions {
  /** Samples a second (default BAKE_FPS, 30). */
  fps?: number;
  /** The hips bone, and its move (BoneKey.hips) in its parent's frame: hipsToLocal at the model's rest, for one. */
  hips?: { bone: string; toLocal: (offset: [number, number, number]) => THREE.Vector3 };
}

/**
 * The times a clip is baked at: its start and end, every `fps`-th of a second (evenly, ending on its end), every key's
 * time, and one HOLD_EDGE before each key a 'hold' steps into (a loop's wrap too) -- in order, none twice.
 */
function bakeTimes(clip: BoneClip, keys: readonly BoneKey[], length: number, fps: number): number[] {
  if (!(length > 0)) return [0];
  const marks: { t: number; must: boolean }[] = [{ t: 0, must: true }, { t: length, must: true }];
  const must = (t: number) => { if (t >= 0 && t <= length) marks.push({ t, must: true }); };
  for (const k of keys) must(k.t);
  const holdEdge = (a: BoneKey, start: number, end: number, stepAt: number) => {
    if ((a.ease ?? DEFAULT_EASE) === 'hold' && end - start > 2 * HOLD_EDGE) must(stepAt - HOLD_EDGE);
  };
  for (let i = 0; i + 1 < keys.length; i++) holdEdge(keys[i], keys[i].t, keys[i + 1].t, keys[i + 1].t);
  if (clip.loop && keys.length > 1) {
    const first = keys[0], last = keys[keys.length - 1], end = first.t + length;
    holdEdge(last, last.t, end, end > length + 1e-9 ? first.t : end);
  }
  const steps = Math.max(1, Math.ceil(length * fps - 1e-9));
  for (let k = 1; k < steps; k++) marks.push({ t: (k * length) / steps, must: false });
  // (in order; a sample this near a key's own time gives way to it)
  marks.sort((a, b) => a.t - b.t || (a.must === b.must ? 0 : a.must ? -1 : 1));
  const out: number[] = [];
  let lastMust = false;
  for (const m of marks) {
    if (out.length && m.t - out[out.length - 1] < SAME_TIME) {
      if (m.must && !lastMust) { out[out.length - 1] = m.t; lastMust = true; }
      continue;
    }
    out.push(m.t);
    lastMust = m.must;
  }
  return out;
}

/**
 * 🎞 A clip baked into an ordinary three.js clip (played as a model's own are, by its AnimationMixer): a
 * QuaternionKeyframeTrack `${bone}.quaternion` for every bone named in any key (one the rest has not is passed by),
 * its values rest × sampleQuats, sampled `fps` times a second AND at every key's time; a 'hold' steps (a sample
 * HOLD_EDGE before the next key still holds the earlier pose). A loop's last sample is its first. Each track's values
 * keep to one half of the quaternions' sphere from sample to sample (the same turns). Its name is clip.name, its
 * duration clip.length; userData = { once: !clip.loop, markers (copies; [] for none), only: clip.only (a copy) }. A
 * hips track `${bone}.position` (rest position + toLocal(offset)) when any key has hips and opts.hips is given.
 */
export function toThreeClip(clip: BoneClip, rest: Rest, opts: BakeOptions = {}): THREE.AnimationClip {
  const fps = opts.fps !== undefined && Number.isFinite(opts.fps) && opts.fps > 0 ? opts.fps : BAKE_FPS;
  const length = Math.max(0, num(clip.length));
  const keys = keysByTime(clip);
  const times = bakeTimes(clip, keys, length, fps);
  const n = times.length;
  const names = clipBones(clip).filter((b) => rest.q.has(b));
  const quats = names.map(() => new Float32Array(n * 4));
  const hipsBone = opts.hips && keys.some((k) => k.hips) ? opts.hips : undefined;
  const hipsRest = hipsBone ? rest.p.get(hipsBone.bone) : undefined;
  const pos = hipsRest ? new Float32Array(n * 3) : null;
  const q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    const s = sampleQuats(clip, times[i]);
    names.forEach((name, b) => {
      const v = quats[b], o = i * 4;
      if (clip.loop && i === n - 1 && n > 1) { v.copyWithin(o, 0, 4); return; } // (a loop ends where it began)
      q.copy(rest.q.get(name)!);
      const off = s.q.get(name);
      if (off) q.multiply(off);
      if (i > 0 && v[o - 4] * q.x + v[o - 3] * q.y + v[o - 2] * q.z + v[o - 1] * q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      v[o] = q.x; v[o + 1] = q.y; v[o + 2] = q.z; v[o + 3] = q.w;
    });
    if (pos && hipsRest && hipsBone) {
      const d = hipsBone.toLocal(s.hips ?? [0, 0, 0]);
      pos[i * 3] = hipsRest.x + d.x; pos[i * 3 + 1] = hipsRest.y + d.y; pos[i * 3 + 2] = hipsRest.z + d.z;
    }
  }
  const tracks: THREE.KeyframeTrack[] = names.map((name, b) => new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, quats[b]));
  if (pos && hipsBone) tracks.push(new THREE.VectorKeyframeTrack(`${hipsBone.bone}.position`, times, pos));
  const out = new THREE.AnimationClip(clip.name, length, tracks);
  out.userData = {
    once: !clip.loop,
    markers: (clip.markers ?? []).map((m) => ({ t: m.t, name: m.name })),
    only: clip.only ? [...clip.only] : undefined,
  };
  return out;
}

/**
 * 📥 A three.js clip (a model's own, or one baked here) turned into keys to edit (Beyond Extinction's Load): `samples`
 * keys over its length, the first at 0 and the last at its end (a clip of no length: one key at 0). From its quaternion
 * tracks only (`<bone>.quaternion`, a bone the rest has): each track's own interpolant read at the time, the offset
 * rest⁻¹ × q as degrees (quaternionTurn); bones within REST_NEAR_DEG of rest left out. Every key eases 'linear'.
 * The hips are not read (a model's own position tracks are in its own units, not shares of its height).
 */
export function fromThreeClip(clip3: THREE.AnimationClip, rest: Rest, samples = 10): BoneKey[] {
  const duration = clip3.duration > 0 && Number.isFinite(clip3.duration) ? clip3.duration : 0;
  const count = duration > 0 ? Math.max(1, Math.floor(num(samples))) : 1;
  const times = count === 1 ? [0] : Array.from({ length: count }, (_, i) => (i === count - 1 ? duration : Math.round((i * duration * 1e6) / (count - 1)) / 1e6));
  const reads: { bone: string; at: THREE.Interpolant; inv: THREE.Quaternion }[] = [];
  for (const track of clip3.tracks) {
    if (track.ValueTypeName !== 'quaternion') continue;
    let bone: string;
    try {
      const parsed = THREE.PropertyBinding.parseTrackName(track.name);
      if (parsed.propertyName !== 'quaternion' || parsed.objectName) continue;
      bone = parsed.nodeName;
    } catch { continue; } // (a name three can't read: not a bone's turn)
    const r = rest.q.get(bone);
    if (!r) continue;
    // (the track's own interpolant: a stepped track steps, a smooth one slerps)
    const own = (track as unknown as { createInterpolant?: () => THREE.Interpolant }).createInterpolant;
    const at = typeof own === 'function' ? own.call(track) : track.InterpolantFactoryMethodLinear();
    reads.push({ bone, at, inv: r.clone().normalize().invert() });
  }
  const q = new THREE.Quaternion();
  return times.map((t) => {
    const turns: Record<string, [number, number, number]> = {};
    for (const r of reads) {
      const v = r.at.evaluate(t);
      q.set(v[0], v[1], v[2], v[3]).normalize().premultiply(r.inv);
      if (angleOf(q) < REST_NEAR_DEG) continue;
      turns[r.bone] = quaternionTurn(q);
    }
    return { t, ease: 'linear' as BoneEase, turns };
  });
}

// ---------------------------------------------------------------- the sliders' helpers
/**
 * 🪞 A pose mirrored left for right: the two bones of each pair swap turns, and every turn (paired bones and the
 * middle ones alike) has its Y and Z negated. GAME TUNING: the rule for a rig whose left and right bones' frames mirror
 * across X (Meshy's and Mixamo's humans) -- it is checked on the models by the lead. A bone in two pairs: the first.
 */
export function mirrorTurns(turns: ReadonlyMap<string, Turn>, pairs: readonly [string, string][]): Map<string, Turn> {
  const other = new Map<string, string>();
  for (const [a, b] of pairs) {
    if (other.has(a) || other.has(b)) continue;
    other.set(a, b);
    other.set(b, a);
  }
  const out = new Map<string, Turn>();
  const clean = (v: number) => (v === 0 ? 0 : v);
  for (const [name, t] of turns) out.set(other.get(name) ?? name, [clean(num(t[0])), clean(-num(t[1])), clean(-num(t[2]))]);
  return out;
}

/** 🚧 A turn kept within a bone's limits (each axis given: [least, most], either way round); none given: as it is. A copy. */
export function clampTurn(turn: readonly [number, number, number], limit?: BoneLimit): Turn {
  const out: Turn = [num(turn[0]), num(turn[1]), num(turn[2])];
  if (!limit) return out;
  (['x', 'y', 'z'] as const).forEach((axis, i) => {
    const r = limit[axis];
    if (!r || !Number.isFinite(r[0]) || !Number.isFinite(r[1])) return;
    out[i] = Math.min(Math.max(r[0], r[1]), Math.max(Math.min(r[0], r[1]), out[i]));
  });
  return out;
}

/** 🚧 Every turn kept within its bone's limits (RigBook.limits, by the bone's name in the file; none: as they are). */
export function clampTurns(turns: ReadonlyMap<string, Turn>, limits: Record<string, BoneLimit> | undefined): Map<string, Turn> {
  const out = new Map<string, Turn>();
  for (const [name, t] of turns) out.set(name, clampTurn(t, has(limits, name) ? limits![name] : undefined));
  return out;
}

/**
 * 🪢 A chain group's turn shared along it (BoneGroup.chain: a tail curls instead of swinging stiff): each bone takes an
 * equal share, total ÷ the number of bones about each axis. GAME TUNING (equal shares; a tip-heavy share is a later
 * choice). No bones: an empty map.
 */
export function spreadChain(bones: readonly string[], total: readonly [number, number, number]): Map<string, Turn> {
  const out = new Map<string, Turn>();
  const n = bones.length;
  if (!n) return out;
  for (const b of bones) out.set(b, [num(total[0]) / n, num(total[1]) / n, num(total[2]) / n]);
  return out;
}

/** 🪢 A chain's turn read back for its sliders: the sum of its bones' turns (a bone with none: 0), rounded to 0.01. */
export function chainTotal(bones: readonly string[], turns: ReadonlyMap<string, Turn>): Turn {
  const sum: Turn = [0, 0, 0];
  for (const b of bones) {
    const t = turns.get(b);
    if (t) for (let i = 0; i < 3; i++) sum[i] += num(t[i]);
  }
  return [r2(sum[0]), r2(sum[1]), r2(sum[2])];
}
