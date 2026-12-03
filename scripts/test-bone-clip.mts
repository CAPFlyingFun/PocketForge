// scripts/test-bone-clip.mts
// ------------------------------------------------------------
// 🎬 The animator's clip maths (Phase 6, src/anim/boneClip.ts):   npx tsx scripts/test-bone-clip.mts
// On a small made-up skeleton built here -- a root, a spine of two, two arms, a tail of three, no bone at an identity
// rest, hung from an armature scaled 2 and turned, in a model scaled 1.5 and turned:
//  • turns and quaternions (Euler XYZ, degrees), read back rounded, written nearest another;
//  • a clip at a moment: linear, smooth and hold between keys, a loop across its wrap, a clip played once held at its
//    ends, a bone in one key and not the other, the hips lerped, keys out of order;
//  • baked for three.js: its tracks at many times are rest × the clip, a hold steps, a loop ends where it began, its
//    userData; played by a real AnimationMixer; read back into keys;
//  • put on the bones: weight, `only`, the hips through a scaled and turned parent; a pose read back off them;
//  • the sliders' helpers: mirror (swap + negate), clamp, a chain's share and its total.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  applyPose, BAKE_FPS, chainTotal, clampTurn, clampTurns, clipBones, clipMoment, fromThreeClip, HOLD_EDGE, hipsToLocal,
  mirrorTurns, nearestTurn, poseFromBones, quaternionTurn, restOf, sampleQuats, sampleTurns, spreadChain, toThreeClip,
  turnQuaternion, type Turn,
} from '../src/anim/boneClip.ts';
import type { BoneClip } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 4).join('\n   ') ?? err}`); }
}

const DEG = Math.PI / 180;
/** Degrees between two quaternions as turns (either sign of either is the same turn). */
function apart(a: THREE.Quaternion, b: THREE.Quaternion): number {
  const d = Math.min(1, Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w) / (a.length() * b.length()));
  return (2 * Math.acos(d)) / DEG;
}
function sameTurn(a: THREE.Quaternion, b: THREE.Quaternion, tolDeg: number, what = '') {
  const d = apart(a, b);
  assert.ok(d <= tolDeg, `${what} ${d.toFixed(4)}° apart (allowed ${tolDeg}°)`);
}
function close(a: readonly number[], b: readonly number[], tol: number, what = '') {
  assert.equal(a.length, b.length, `${what} length`);
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= tol, `${what} [${i}] ${v} vs ${b[i]} (±${tol})`));
}
const q = (turn: Turn) => turnQuaternion(turn);
/** A track's value at t, by its own interpolant (as the mixer reads it). */
function trackAt(track: THREE.KeyframeTrack, t: number): number[] {
  return [...(track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant().evaluate(t)];
}
const quatOf = (v: number[]) => new THREE.Quaternion(v[0], v[1], v[2], v[3]);

// ---------------------------------------------------------------- the made-up creature
const HEIGHT = 1.7;
/** A fresh skeleton (no test sees another's turns): bones by name, its rest, the model and the armature. */
function creature() {
  const model = new THREE.Group();
  model.name = 'Critter';
  model.position.set(1, 0.5, -2);
  model.rotation.set(0, 0.6, 0);
  model.scale.setScalar(1.5);
  const armature = new THREE.Object3D();
  armature.name = 'Armature';
  armature.rotation.set(-Math.PI / 2 + 0.2, 0.3, 0.1); // (a Meshy armature is turned 90°: a little more here)
  armature.scale.setScalar(2);
  model.add(armature);
  const bone = (name: string, parent: THREE.Object3D, at: [number, number, number], turn: [number, number, number]) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(...at);
    b.rotation.set(turn[0] * DEG, turn[1] * DEG, turn[2] * DEG);
    parent.add(b);
    return b;
  };
  const root = bone('Root', armature, [0, 0.1, 0.4], [10, -20, 5]);
  const spine1 = bone('Spine1', root, [0, 0.12, 0.02], [-15, 8, 3]);
  const spine2 = bone('Spine2', spine1, [0, 0.14, 0], [12, 0, -6]);
  const armL = bone('ArmL', spine2, [0.1, 0.1, 0], [0, 25, -80]);
  const armR = bone('ArmR', spine2, [-0.1, 0.1, 0], [0, -25, 80]);
  const tail1 = bone('Tail1', root, [0, -0.02, -0.1], [160, 4, 2]);
  const tail2 = bone('Tail2', tail1, [0, 0.12, 0], [9, -3, 1]);
  const tail3 = bone('Tail3', tail2, [0, 0.1, 0], [7, 2, -4]);
  const list = [root, spine1, spine2, armL, armR, tail1, tail2, tail3];
  model.updateMatrixWorld(true);
  return { model, armature, list, bones: new Map(list.map((b) => [b.name, b])), rest: restOf(list) };
}
/** A bone's place in the model's own frame (where the hips' move is measured). */
function inModel(c: ReturnType<typeof creature>, name: string): THREE.Vector3 {
  c.model.updateMatrixWorld(true);
  return c.model.worldToLocal(c.bones.get(name)!.getWorldPosition(new THREE.Vector3()));
}

/** The main clip: linear, smooth, hold, a bone in one key and not the next, the hips in some keys. Played once. */
const WAG: BoneClip = {
  name: 'Wag', length: 2, loop: false,
  keys: [
    { t: 0, ease: 'linear', turns: { Spine1: [0, 0, 0], Tail1: [0, 40, 0] }, hips: [0, 0, 0] },
    { t: 1, ease: 'smooth', turns: { Spine1: [80, 0, 0] }, hips: [0, 0.1, 0] },
    { t: 1.5, ease: 'hold', turns: { Spine1: [80, 0, 0], ArmL: [0, 0, 60] } },
    { t: 2, turns: { Spine1: [0, 0, 0], ArmL: [0, 0, -30] } },
  ],
  markers: [{ t: 0.5, name: 'Thump' }],
};
/** A loop whose keys are not at its ends: the wrap goes from its last key round to its first. */
const SWAY: BoneClip = {
  name: 'Sway', length: 1, loop: true,
  keys: [
    { t: 0.2, ease: 'linear', turns: { Tail2: [0, 0, 10] } },
    { t: 0.8, ease: 'linear', turns: { Tail2: [0, 0, 50] } },
  ],
};
/** The sample's turn of a bone, about one axis (the clips above turn each bone about one axis). */
const angleAt = (clip: BoneClip, t: number, bone: string) => {
  const s = sampleQuats(clip, t).q.get(bone);
  return s ? quaternionTurn(s) : ([0, 0, 0] as Turn);
};

// ---------------------------------------------------------------- turns and quaternions
test('a turn is Euler XYZ in degrees: X, then Y, then Z, about the bone’s own axes', () => {
  const t: Turn = [30, -50, 70];
  const want = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 30 * DEG)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -50 * DEG))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 70 * DEG));
  sameTurn(turnQuaternion(t), want, 1e-6);
  const out = new THREE.Quaternion();
  assert.equal(turnQuaternion(t, out), out);
  // (a number that isn't one is 0: a hand-edited project's hole is rest, not NaN)
  sameTurn(turnQuaternion([NaN, 0, undefined as unknown as number]), new THREE.Quaternion(), 1e-9);
});

test('a quaternion reads back as its turn, rounded to 0.01, never -0', () => {
  close(quaternionTurn(q([12.3456, -33.3333, 170.0049])), [12.35, -33.33, 170], 1e-9);
  for (const t of [[0, 0, 0], [45, 30, -20], [-170, 85, 120], [0.004, -0.004, 0]] as Turn[]) close(quaternionTurn(q(t)), t.map((v) => Math.round(v * 100) / 100), 0.011);
  for (const v of quaternionTurn(new THREE.Quaternion(0, 0, 0, -1))) assert.ok(Object.is(v, 0), `${v} is not +0`);
  const out: Turn = [9, 9, 9];
  assert.equal(quaternionTurn(q([1, 2, 3]), out), out);
  // (an unnormalised quaternion is the same turn)
  const r = q([20, 10, -5]);
  close(quaternionTurn(new THREE.Quaternion(r.x * 3, r.y * 3, r.z * 3, r.w * 3)), [20, 10, -5], 0.011);
});

test('the same turn written nearest another: Y past 90 kept, round past 180 kept', () => {
  const read = quaternionTurn(q([0, 100, 0]));
  assert.ok(Math.abs(read[1]) <= 90, 'three reads Y within ±90');
  close(nearestTurn(read, [0, 95, 0]), [0, 100, 0], 0.011);
  close(nearestTurn([-170, 0, 0], [175, 0, 0]), [190, 0, 0], 1e-9);
  close(nearestTurn([10, 20, 30], [0, 0, 0]), [10, 20, 30], 1e-9);
  // (both readings are the one turn)
  for (const t of [[10, 20, 30], [-60, 70, 150], [100, -40, -5]] as Turn[]) sameTurn(q(t), q([t[0] + 180, 180 - t[1], t[2] + 180]), 1e-6, `${t}`);
});

test('the rest is each bone’s quaternion and place now, copied; two bones of one name: the first', () => {
  const c = creature();
  sameTurn(c.rest.q.get('ArmL')!, c.bones.get('ArmL')!.quaternion, 1e-9);
  assert.notEqual(c.rest.q.get('ArmL'), c.bones.get('ArmL')!.quaternion);
  c.bones.get('ArmL')!.rotation.set(1, 1, 1);
  c.bones.get('Root')!.position.set(9, 9, 9);
  assert.ok(apart(c.rest.q.get('ArmL')!, c.bones.get('ArmL')!.quaternion) > 1);
  close(c.rest.p.get('Root')!.toArray(), [0, 0.1, 0.4], 1e-9);
  for (const b of c.list) assert.ok(apart(c.rest.q.get(b.name)!, new THREE.Quaternion()) > 1, `${b.name}'s rest is not identity`);
  const twin = new THREE.Bone();
  twin.name = 'Root';
  twin.position.set(5, 5, 5);
  close(restOf([c.bones.get('Root')!, twin]).p.get('Root')!.toArray(), [9, 9, 9], 1e-9);
});

// ---------------------------------------------------------------- a clip at a moment
test('linear: straight between two keys (and a bone at rest in the later key goes to rest)', () => {
  close(angleAt(WAG, 0.5, 'Spine1'), [40, 0, 0], 0.011);
  close(angleAt(WAG, 0.25, 'Spine1'), [20, 0, 0], 0.011);
  close(angleAt(WAG, 0.5, 'Tail1'), [0, 20, 0], 0.011);
  close(angleAt(WAG, 0.75, 'Tail1'), [0, 10, 0], 0.011);
});

test('smooth: smoothstep on the fraction (3f² − 2f³), and a bone at rest in the earlier key comes from rest', () => {
  // ArmL: rest at 1, Z 60 at 1.5; key 1 eases smooth
  close(angleAt(WAG, 1.125, 'ArmL'), [0, 0, 60 * 0.15625], 0.011);
  close(angleAt(WAG, 1.25, 'ArmL'), [0, 0, 30], 0.011);
  close(angleAt(WAG, 1.375, 'ArmL'), [0, 0, 60 * 0.84375], 0.011);
  assert.equal(sampleQuats(WAG, 0.9).q.has('ArmL'), false, 'a bone in neither key round t is not in the map (at rest)');
});

test('hold: the earlier key’s pose until the next key, then the next', () => {
  close(angleAt(WAG, 1.5, 'Spine1'), [80, 0, 0], 0.011);
  close(angleAt(WAG, 1.99, 'Spine1'), [80, 0, 0], 0.011);
  close(angleAt(WAG, 2 - 1e-6, 'ArmL'), [0, 0, 60], 0.011);
  close(angleAt(WAG, 2, 'Spine1'), [0, 0, 0], 0.011);
  close(angleAt(WAG, 2, 'ArmL'), [0, 0, -30], 0.011);
});

test('played once: before the first key the first, after the last the last', () => {
  close(angleAt(WAG, -1, 'Tail1'), [0, 40, 0], 0.011);
  close(angleAt(WAG, 0, 'Tail1'), [0, 40, 0], 0.011);
  close(angleAt(WAG, 5, 'ArmL'), [0, 0, -30], 0.011);
  assert.equal(sampleQuats(WAG, 5).q.has('Tail1'), false);
  assert.equal(sampleQuats(WAG, Infinity).q.size, sampleQuats(WAG, 0).q.size, 'a time that isn’t one is 0');
});

test('a loop wraps t into [0, length) and goes from its last key back to its first across the end', () => {
  close(angleAt(SWAY, 0.5, 'Tail2'), [0, 0, 30], 0.011);
  close(angleAt(SWAY, 0.9, 'Tail2'), [0, 0, 40], 0.011); // 50 → 10 over 0.8 .. 1.2, a quarter of the way
  close(angleAt(SWAY, 0.1, 'Tail2'), [0, 0, 20], 0.011); // three quarters
  close(angleAt(SWAY, 1.0, 'Tail2'), [0, 0, 30], 0.011); // (its end is its start)
  close(angleAt(SWAY, 0, 'Tail2'), [0, 0, 30], 0.011);
  close(angleAt(SWAY, 1.9, 'Tail2'), [0, 0, 40], 0.011);
  close(angleAt(SWAY, -0.1, 'Tail2'), [0, 0, 40], 0.011);
  close(angleAt(SWAY, 7.2, 'Tail2'), [0, 0, 10], 0.011);
});

test('the hips lerp by the same share; a key with none is [0, 0, 0]; neither key: none', () => {
  close(sampleQuats(WAG, 0.5).hips!, [0, 0.05, 0], 1e-9);
  close(sampleQuats(WAG, 1.25).hips!, [0, 0.05, 0], 1e-9); // (smooth's middle is half way)
  close(sampleQuats(WAG, 1.125).hips!, [0, 0.1 * (1 - 0.15625), 0], 1e-9);
  assert.equal(sampleQuats(WAG, 1.75).hips, undefined);
  assert.equal(sampleQuats(SWAY, 0.5).hips, undefined);
});

test('one key: its pose at any time; no keys: all at rest', () => {
  const one: BoneClip = { name: 'Pose', length: 1, loop: true, keys: [{ t: 0.3, turns: { Tail3: [5, 6, 7] }, hips: [0, 0.2, 0] }] };
  for (const t of [-3, 0, 0.3, 0.9, 12]) { close(angleAt(one, t, 'Tail3'), [5, 6, 7], 0.011); close(sampleQuats(one, t).hips!, [0, 0.2, 0], 1e-9); }
  const none = sampleQuats({ name: 'Empty', length: 1, loop: false, keys: [] }, 0.5);
  assert.equal(none.q.size, 0);
  assert.equal(none.hips, undefined);
  assert.equal(clipMoment({ name: 'Empty', length: 1, loop: false, keys: [] }, 0), null);
});

test('keys out of order are read by time; the moment names keys by their place in the clip', () => {
  const muddled: BoneClip = { ...WAG, keys: [WAG.keys[2], WAG.keys[0], WAG.keys[3], WAG.keys[1]] };
  for (const t of [0.3, 1.1, 1.7, 2.5]) for (const b of ['Spine1', 'ArmL', 'Tail1']) close(angleAt(muddled, t, b), angleAt(WAG, t, b), 1e-9, `${b} at ${t}`);
  assert.deepEqual(clipMoment(muddled, 1.25), { from: 3, to: 0, share: 0.5 });
  assert.deepEqual(clipMoment(WAG, 5), { from: 3, to: 3, share: 0 });
  assert.deepEqual(clipMoment(SWAY, 0.9), { from: 1, to: 0, share: 0.25 });
  assert.deepEqual(clipBones(WAG), ['Spine1', 'Tail1', 'ArmL']);
});

test('the sliders’ turns: the same moment, written on the way from key to key (Y 100 → 120 reads 110)', () => {
  const big: BoneClip = { name: 'Big', length: 1, loop: false, keys: [{ t: 0, ease: 'linear', turns: { Spine2: [0, 100, 0] } }, { t: 1, turns: { Spine2: [0, 120, 0], Tail3: [400, 0, 0] } }] };
  close(sampleTurns(big, 0.5).turns.get('Spine2')!, [0, 110, 0], 0.011);
  close(sampleTurns(big, 0).turns.get('Spine2')!, [0, 100, 0], 0.011);
  close(sampleTurns(big, 1).turns.get('Tail3')!, [400, 0, 0], 0.011); // (a key's own number at the key)
  assert.equal(sampleTurns(big, 0).turns.has('Tail3'), false, 'at the first key: only its own bones');
  assert.equal(sampleTurns(big, 0.5).turns.has('Tail3'), true, 'between keys: the bones of both');
  for (const t of [0.2, 0.7]) {
    const turns = sampleTurns(big, t).turns, quats = sampleQuats(big, t).q;
    assert.deepEqual([...turns.keys()].sort(), [...quats.keys()].sort());
    for (const [b, turn] of turns) sameTurn(q(turn), quats.get(b)!, 0.02, `${b} at ${t}`);
  }
  close(sampleTurns(WAG, 0.5).hips!, [0, 0.05, 0], 1e-9);
});

// ---------------------------------------------------------------- baked for three.js
test('baked: a track for every bone named in any key, its name, length and userData', () => {
  const c = creature();
  const clip3 = toThreeClip(WAG, c.rest);
  assert.equal(clip3.name, 'Wag');
  assert.equal(clip3.duration, 2);
  assert.deepEqual(clip3.tracks.map((t) => t.name).sort(), ['ArmL.quaternion', 'Spine1.quaternion', 'Tail1.quaternion']);
  assert.ok(clip3.tracks.every((t) => t instanceof THREE.QuaternionKeyframeTrack));
  assert.deepEqual(clip3.userData, { once: true, markers: [{ t: 0.5, name: 'Thump' }], only: undefined });
  assert.notEqual((clip3.userData.markers as unknown[])[0], WAG.markers![0], 'markers are copies');
  const waved = toThreeClip({ ...SWAY, only: ['arms'] }, c.rest);
  assert.deepEqual(waved.userData, { once: false, markers: [], only: ['arms'] });
  // (a bone the model hasn't is passed by)
  assert.equal(toThreeClip({ ...SWAY, keys: [{ t: 0, turns: { Ghost: [1, 2, 3] } }] }, c.rest).tracks.length, 0);
});

test('baked: sampled at fps AND at every key, in order; a hold has its edge', () => {
  const c = creature();
  const odd: BoneClip = { ...WAG, keys: [...WAG.keys.slice(0, 2), { ...WAG.keys[2], t: 1.517 }, WAG.keys[3]] };
  const times = [...toThreeClip(odd, c.rest).tracks[0].times];
  for (let i = 1; i < times.length; i++) assert.ok(times[i] > times[i - 1], 'strictly in order');
  for (const k of odd.keys) assert.ok(times.some((t) => Math.abs(t - k.t) < 1e-6), `a sample at the key ${k.t}`);
  assert.ok(times.some((t) => Math.abs(t - (2 - HOLD_EDGE)) < 1e-6), 'one just before the key a hold steps into');
  assert.equal(times[0], 0);
  assert.equal(times[times.length - 1], 2);
  assert.equal(times.length, 2 * BAKE_FPS + 1 + 1 + 1); // 61 on the grid, 1.517 and the hold's edge
  assert.equal(toThreeClip(WAG, c.rest, { fps: 10 }).tracks[0].times.length, 21 + 1); // (1.5 and the keys on its grid)
});

test('baked: every track at many times is rest × the clip', () => {
  const c = creature();
  for (const clip of [WAG, SWAY]) {
    const clip3 = toThreeClip(clip, c.rest);
    for (const track of clip3.tracks) {
      const bone = track.name.split('.')[0];
      const want = (t: number) => c.rest.q.get(bone)!.clone().multiply(sampleQuats(clip, t).q.get(bone) ?? new THREE.Quaternion());
      // on its samples: the clip itself
      for (const t of track.times) sameTurn(quatOf(trackAt(track, t)), want(t), 0.001, `${clip.name} ${bone} at sample ${t}`);
      // between them: within a hair (a slerp between samples a 30th apart against the eased curve)
      for (let t = 0; t <= clip.length; t += 0.0371) {
        if (clip === WAG && t > 2 - 2 * HOLD_EDGE && t < 2) continue; // (inside the hold's step)
        sameTurn(quatOf(trackAt(track, t)), want(t), 0.25, `${clip.name} ${bone} at ${t.toFixed(4)}`);
      }
    }
  }
});

test('baked: a hold steps -- held to just before the next key, the next key at it', () => {
  const c = creature();
  const track = toThreeClip(WAG, c.rest).tracks.find((t) => t.name === 'Spine1.quaternion')!;
  const held = c.rest.q.get('Spine1')!.clone().multiply(q([80, 0, 0]));
  sameTurn(quatOf(trackAt(track, 1.6)), held, 0.001);
  sameTurn(quatOf(trackAt(track, 2 - 0.001)), held, 0.001);
  sameTurn(quatOf(trackAt(track, 2 - 2 * HOLD_EDGE)), held, 0.001);
  sameTurn(quatOf(trackAt(track, 2)), c.rest.q.get('Spine1')!, 0.001);
  // and a loop whose last key holds steps at the wrap
  const loop: BoneClip = { name: 'Tick', length: 1, loop: true, keys: [{ t: 0, ease: 'linear', turns: { Tail1: [0, 0, 0] } }, { t: 0.5, ease: 'hold', turns: { Tail1: [30, 0, 0] } }] };
  const lt = toThreeClip(loop, c.rest).tracks[0];
  assert.ok([...lt.times].some((t) => Math.abs(t - (1 - HOLD_EDGE)) < 1e-6));
  sameTurn(quatOf(trackAt(lt, 0.999)), c.rest.q.get('Tail1')!.clone().multiply(q([30, 0, 0])), 0.001);
  sameTurn(quatOf(trackAt(lt, 1)), c.rest.q.get('Tail1')!, 0.001);
});

test('baked: a loop’s last sample is its first; its values keep to one half of the sphere', () => {
  const c = creature();
  const spin: BoneClip = { name: 'Spin', length: 2, loop: true, keys: [{ t: 0, ease: 'linear', turns: { Tail3: [0, 0, 0] } }, { t: 0.5, ease: 'linear', turns: { Tail3: [0, 170, 0] } }, { t: 1, ease: 'linear', turns: { Tail3: [0, -100, 0] } }, { t: 1.5, ease: 'linear', turns: { Tail3: [0, 0, 0] } }] };
  for (const clip of [SWAY, spin]) {
    for (const track of toThreeClip(clip, c.rest).tracks) {
      const v = track.values, n = v.length;
      assert.deepEqual([...v.slice(n - 4)], [...v.slice(0, 4)], `${clip.name}: the last sample is the first`);
      for (let i = 4; i < n - 4; i += 4) assert.ok(v[i] * v[i - 4] + v[i + 1] * v[i - 3] + v[i + 2] * v[i - 2] + v[i + 3] * v[i - 1] >= 0, `${clip.name}: sample ${i / 4} in the same half`);
    }
  }
});

test('baked: played by a real AnimationMixer, the bones are rest × the clip (once, and looped round)', () => {
  const c = creature();
  for (const [clip, times] of [[WAG, [0, 0.4, 1.2, 1.8, 2, 3.5]], [SWAY, [0, 0.3, 0.95, 1.6, 4.25]]] as const) {
    const mixer = new THREE.AnimationMixer(c.model);
    const clip3 = toThreeClip(clip, c.rest);
    const action = mixer.clipAction(clip3);
    if (clip3.userData.once) { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
    action.play();
    for (const t of times) {
      action.reset(); // (a clip played once pauses at its end: from its start again each time)
      mixer.setTime(t);
      for (const bone of clipBones(clip)) {
        const want = c.rest.q.get(bone)!.clone().multiply(sampleQuats(clip, t).q.get(bone) ?? new THREE.Quaternion());
        sameTurn(c.bones.get(bone)!.quaternion, want, 0.25, `${clip.name} ${bone} at ${t}`);
      }
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(c.model);
  }
});

test('read back: fromThreeClip(toThreeClip(clip)) is the clip’s poses at its ten times', () => {
  const c = creature();
  const keys = fromThreeClip(toThreeClip(WAG, c.rest), c.rest);
  assert.equal(keys.length, 10);
  assert.equal(keys[0].t, 0);
  assert.equal(keys[9].t, 2);
  for (const [i, k] of keys.entries()) {
    assert.ok(Math.abs(k.t - (i * 2) / 9) < 1e-6);
    assert.equal(k.ease, 'linear');
    const want = sampleQuats(WAG, k.t).q;
    for (const b of clipBones(WAG)) sameTurn(turnQuaternion(k.turns[b] ?? [0, 0, 0]), want.get(b) ?? new THREE.Quaternion(), 0.3, `${b} at ${k.t}`);
  }
  // bones at rest are left out (at 0: Spine1 is [0, 0, 0] and ArmL in no key round it)
  assert.deepEqual(Object.keys(keys[0].turns), ['Tail1']);
  assert.equal(fromThreeClip(toThreeClip(WAG, c.rest), c.rest, 4).length, 4);
});

test('read back: quaternion tracks only, of bones the model has; each by its own interpolant', () => {
  const c = creature();
  const r = c.rest.q.get('Tail2')!;
  const turned = r.clone().multiply(q([0, 0, 40]));
  const stepped = new THREE.QuaternionKeyframeTrack('Tail2.quaternion', [0, 1], [...r.toArray(), ...turned.toArray()], THREE.InterpolateDiscrete);
  const own = new THREE.AnimationClip('Own', 1, [
    stepped,
    new THREE.VectorKeyframeTrack('Root.position', [0, 1], [0, 0, 0, 0, 1, 0]),
    new THREE.QuaternionKeyframeTrack('Ghost.quaternion', [0, 1], [0, 0, 0, 1, 0, 1, 0, 0]),
    new THREE.QuaternionKeyframeTrack('Armature.ArmL.quaternion', [0, 1], [0, 0, 0, 1, 0, 1, 0, 0]),
  ]);
  const keys = fromThreeClip(own, c.rest, 3);
  assert.deepEqual(keys.map((k) => k.t), [0, 0.5, 1]);
  assert.deepEqual(keys[0].turns, {});
  assert.deepEqual(keys[1].turns, {}, 'a stepped track still holds its first value half way');
  close(keys[2].turns.Tail2, [0, 0, 40], 0.011);
  const still = fromThreeClip(new THREE.AnimationClip('Still', 0, []), c.rest);
  assert.deepEqual(still, [{ t: 0, ease: 'linear', turns: {} }]);
});

// ---------------------------------------------------------------- put on the bones
test('applied: rest × offset; a bone not in the offsets goes to its rest', () => {
  const c = creature();
  c.bones.get('Tail3')!.rotation.set(1, 2, 3);
  const s = sampleQuats(WAG, 0.5);
  applyPose(c.bones, c.rest, s.q);
  sameTurn(c.bones.get('Spine1')!.quaternion, c.rest.q.get('Spine1')!.clone().multiply(q([40, 0, 0])), 1e-4);
  sameTurn(c.bones.get('Tail1')!.quaternion, c.rest.q.get('Tail1')!.clone().multiply(q([0, 20, 0])), 1e-4);
  sameTurn(c.bones.get('Tail3')!.quaternion, c.rest.q.get('Tail3')!, 1e-9);
});

test('applied with a weight: a slerp from where each bone is now; with `only`: the others left as they are', () => {
  const c = creature();
  const spine = c.bones.get('Spine1')!, arm = c.bones.get('ArmL')!, tail = c.bones.get('Tail3')!;
  spine.quaternion.copy(c.rest.q.get('Spine1')!).multiply(q([0, 0, 50]));
  const before = spine.quaternion.clone();
  const offsets = new Map([['Spine1', q([60, 0, 0])], ['ArmL', q([0, 0, 45])]]);
  applyPose(c.bones, c.rest, offsets, { weight: 0.5 });
  sameTurn(spine.quaternion, before.clone().slerp(c.rest.q.get('Spine1')!.clone().multiply(q([60, 0, 0])), 0.5), 1e-4);
  sameTurn(arm.quaternion, c.rest.q.get('ArmL')!.clone().slerp(c.rest.q.get('ArmL')!.clone().multiply(q([0, 0, 45])), 0.5), 1e-4);
  // only Spine1: ArmL (in the offsets) and Tail3 (not) are not touched
  arm.rotation.set(0.3, 0.2, 0.1);
  tail.rotation.set(0.5, 0.5, 0.5);
  const armWas = arm.quaternion.clone(), tailWas = tail.quaternion.clone();
  applyPose(c.bones, c.rest, offsets, { only: new Set(['Spine1']) });
  sameTurn(spine.quaternion, c.rest.q.get('Spine1')!.clone().multiply(q([60, 0, 0])), 1e-4);
  sameTurn(arm.quaternion, armWas, 1e-9);
  sameTurn(tail.quaternion, tailWas, 1e-9);
  // a weight of 0 moves nothing
  applyPose(c.bones, c.rest, new Map(), { weight: 0 });
  sameTurn(tail.quaternion, tailWas, 1e-9);
});

test('the hips move in the MODEL’s frame, in shares of its height, through a scaled and turned armature', () => {
  const c = creature();
  const offset: [number, number, number] = [0.1, 0.2, -0.05];
  const at0 = inModel(c, 'Root');
  applyPose(c.bones, c.rest, new Map(), { hips: { bone: 'Root', offset, height: HEIGHT, model: c.model } });
  close(inModel(c, 'Root').sub(at0).toArray(), offset.map((v) => v * HEIGHT), 1e-9);
  // half the weight, half the way (from rest)
  const d = creature();
  applyPose(d.bones, d.rest, new Map(), { weight: 0.5, hips: { bone: 'Root', offset, height: HEIGHT, model: d.model } });
  close(inModel(d, 'Root').sub(at0).toArray(), offset.map((v) => (v * HEIGHT) / 2), 1e-9);
  // the bone's own number is not the model's: the armature scales and turns it
  const local = hipsToLocal(offset, c.bones.get('Root')!, c.model, HEIGHT);
  assert.ok(local.distanceTo(new THREE.Vector3(...offset).multiplyScalar(HEIGHT)) > 0.05);
  // `only` without the hips bone: it stays
  const e = creature();
  applyPose(e.bones, e.rest, new Map(), { only: new Set(['Spine1']), hips: { bone: 'Root', offset, height: HEIGHT, model: e.model } });
  close(inModel(e, 'Root').toArray(), at0.toArray(), 1e-9);
});

test('the hips under a bone the same pose turns: moved after the turn, still in the model’s frame', () => {
  const offset: [number, number, number] = [-0.05, 0.1, 0.15];
  const offsets = new Map([['Root', q([30, 20, 10])], ['Spine1', q([0, 15, 0])]]);
  const a = creature();
  applyPose(a.bones, a.rest, offsets);
  const turnedOnly = inModel(a, 'Spine1');
  const b = creature();
  applyPose(b.bones, b.rest, offsets, { hips: { bone: 'Spine1', offset, height: HEIGHT, model: b.model } });
  close(inModel(b, 'Spine1').sub(turnedOnly).toArray(), offset.map((v) => v * HEIGHT), 1e-9);
});

test('baked hips: a position track, rest + toLocal, played by the mixer: the model-frame move', () => {
  const c = creature();
  const root = c.bones.get('Root')!;
  const at0 = inModel(c, 'Root');
  const clip3 = toThreeClip(WAG, c.rest, { hips: { bone: 'Root', toLocal: (o) => hipsToLocal(o, root, c.model, HEIGHT) } });
  assert.ok(clip3.tracks.some((t) => t.name === 'Root.position' && t instanceof THREE.VectorKeyframeTrack));
  assert.equal(toThreeClip(WAG, c.rest).tracks.some((t) => t.name.endsWith('.position')), false, 'none without opts.hips');
  assert.equal(toThreeClip(SWAY, c.rest, { hips: { bone: 'Root', toLocal: () => new THREE.Vector3() } }).tracks.some((t) => t.name.endsWith('.position')), false, 'none when no key has hips');
  const mixer = new THREE.AnimationMixer(c.model);
  const action = mixer.clipAction(clip3);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  for (const t of [0, 0.5, 1, 1.25, 1.75, 2.5]) {
    action.reset();
    mixer.setTime(t);
    const want = (sampleQuats(WAG, t).hips ?? [0, 0, 0]).map((v) => v * HEIGHT);
    close(inModel(c, 'Root').sub(at0).toArray(), want, 2e-3, `at ${t}`);
  }
});

test('a pose read back off the bones: each turn from rest; near rest, and bones the rest hasn’t, left out', () => {
  const c = creature();
  const turns = new Map<string, Turn>([['Spine2', [25, -10, 40]], ['ArmR', [0, 60, -15]], ['Tail2', [0.03, 0, 0]]]);
  applyPose(c.bones, c.rest, new Map([...turns].map(([b, t]) => [b, q(t)])));
  const stray = new THREE.Bone();
  stray.name = 'Stray';
  stray.rotation.set(1, 1, 1);
  const read = poseFromBones(new Map([...c.bones, ['Stray', stray]]), c.rest);
  assert.deepEqual([...read.keys()].sort(), ['ArmR', 'Spine2']);
  close(read.get('Spine2')!, [25, -10, 40], 0.011);
  close(read.get('ArmR')!, [0, 60, -15], 0.011);
});

// ---------------------------------------------------------------- the sliders' helpers
test('mirrored: each pair swaps turns, and every turn has its Y and Z negated (no -0)', () => {
  const turns = new Map<string, Turn>([['ArmL', [10, 20, 30]], ['Spine1', [5, -6, 7]], ['Tail1', [0, 0, 0]]]);
  const m = mirrorTurns(turns, [['ArmL', 'ArmR']]);
  assert.deepEqual([...m.keys()].sort(), ['ArmR', 'Spine1', 'Tail1']);
  assert.deepEqual(m.get('ArmR'), [10, -20, -30]);
  assert.deepEqual(m.get('Spine1'), [5, 6, -7]);
  for (const v of m.get('Tail1')!) assert.ok(Object.is(v, 0));
  const both = mirrorTurns(new Map<string, Turn>([['ArmL', [1, 2, 3]], ['ArmR', [4, 5, 6]]]), [['ArmL', 'ArmR'], ['ArmR', 'Tail1']]);
  assert.deepEqual(both.get('ArmL'), [4, -5, -6]);
  assert.deepEqual(both.get('ArmR'), [1, -2, -3]);
  assert.equal(both.has('Tail1'), false, 'a bone in two pairs: the first');
  // mirrored twice: as it was
  const twice = mirrorTurns(m, [['ArmL', 'ArmR']]);
  assert.deepEqual(twice.get('ArmL'), [10, 20, 30]);
  assert.deepEqual(twice.get('Spine1'), [5, -6, 7]);
});

test('clamped: each axis with a limit kept within it (either way round); none, or a broken one: as it is', () => {
  const lim = { x: [-10, 20] as [number, number], z: [30, -30] as [number, number] };
  assert.deepEqual(clampTurn([50, 99, -45], lim), [20, 99, -30]);
  assert.deepEqual(clampTurn([-50, -99, 45], lim), [-10, -99, 30]);
  assert.deepEqual(clampTurn([5, 6, 7], lim), [5, 6, 7]);
  const t: Turn = [1, 2, 3];
  const copy = clampTurn(t);
  assert.deepEqual(copy, t);
  assert.notEqual(copy, t);
  assert.deepEqual(clampTurn([100, 0, 0], { x: [NaN, 5] }), [100, 0, 0]);
  const all = clampTurns(new Map<string, Turn>([['ArmL', [0, 0, 120]], ['Tail1', [90, 0, 0]], ['constructor', [9, 9, 9]]]), { ArmL: { z: [-90, 90] } });
  assert.deepEqual(all.get('ArmL'), [0, 0, 90]);
  assert.deepEqual(all.get('Tail1'), [90, 0, 0]);
  assert.deepEqual(all.get('constructor'), [9, 9, 9]);
  assert.deepEqual(clampTurns(new Map<string, Turn>([['ArmL', [1, 2, 3]]]), undefined).get('ArmL'), [1, 2, 3]);
});

test('a chain’s turn shared equally along it, and its total read back', () => {
  const tail = ['Tail1', 'Tail2', 'Tail3'];
  const s = spreadChain(tail, [30, -15, 9]);
  assert.deepEqual([...s.keys()], tail);
  for (const b of tail) assert.deepEqual(s.get(b), [10, -5, 3]);
  assert.deepEqual(chainTotal(tail, s), [30, -15, 9]);
  assert.deepEqual(chainTotal(tail, spreadChain(tail, [10, 10, 10])), [10, 10, 10]); // (thirds summed back, rounded)
  assert.deepEqual(chainTotal(tail, new Map<string, Turn>([['Tail2', [4, 0, -2]]])), [4, 0, -2]);
  assert.equal(spreadChain([], [5, 5, 5]).size, 0);
  assert.deepEqual(chainTotal([], new Map()), [0, 0, 0]);
  // on the creature: the tail curls, each bone its share, its tip turned the whole way round its chain
  const c = creature();
  applyPose(c.bones, c.rest, new Map([...s].map(([b, t]) => [b, q(t)])));
  for (const b of tail) close(quaternionTurn(c.rest.q.get(b)!.clone().invert().multiply(c.bones.get(b)!.quaternion)), [10, -5, 3], 0.011);
});

console.log(failures.join('\n'));
console.log(`🎬 bone clips: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
