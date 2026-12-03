// scripts/test-people-play.mts
// ------------------------------------------------------------
// 🧍 People's poses and clips (src/anim/peoplePlay.ts, src/editor/peoplePoses.ts):   npx tsx scripts/test-people-play.mts
//  • the adapter's ground: the walk's vendored rig files ARE the builder's (so one JointTurn, one bind list);
//  • on the builder's own bind (scripts/fixtures/ccbs-humanBind.json, its test fixture: the female and male masters):
//    every core pose's turns finite; HANDS ON HIPS moves both arms onto the hips and not the legs; a body turned as a
//    whole is the root joint's turn; held to the body's passive ranges; set on its feet, a seat, the floor;
//  • a clip: its first pose at its start, its last at its end, looped or held; peopleTurns by name; the library's order
//    and a name once;
//  • on a real three.js skeleton (bones turned every which way, as Meshy's are): the turns, applied by the walk's own
//    HumanRig, put every joint where the builder's own chain says, and read back to the same turns and angles; its
//    bind units a metre and its units read off it;
//  • the panel on a small stand-in for the page (no browser): START FROM, a library pose shown, SAVE POSE and SAVE CLIP
//    into the project AND the device's store, the room's poses seen, PLAY on the page's frames, EXPORT ALL, IMPORT,
//    × twice, and dispose() taking every listener off and the copy back to its rest.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import bindFile from './fixtures/ccbs-humanBind.json' with { type: 'json' };
import {
  PEOPLE_PLAY, anglesNow, clipPoseAt, clipTurns, clipsWith, corePoses, devicePeople, findClip, findPose, keepIn,
  libraryWith, peopleLibrary, peopleTurns, personRig, personRigFrom, poseTurns, posesWith, readPeoplePoses, readTurns,
  restShift, rootBindLocal, unitsPerMetreOf,
  type PersonRig,
} from '../src/anim/peoplePlay.ts';
import { HumanRig } from '../src/vendor/ccbs/HumanRigView.ts';
import type { BindJoint, JointTurn } from '../src/vendor/ccbs/humanRig.ts';
import { poseChain } from '../ccbs/src/actor/bodyAngles.ts';
import { JointLimits } from '../ccbs/src/actor/jointLimits.ts';
import { rangeDeg } from '../ccbs/src/data/jointRange.ts';
import { POSES } from '../ccbs/src/data/poses/index.ts';
import type { PoseClip } from '../ccbs/src/actor/poseClip.ts';
import type { PoseSpec } from '../ccbs/src/actor/poseLibrary.ts';

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 5).join('\n   ') ?? err}`); }
}

const binds = bindFile as unknown as { sarah: BindJoint[]; jack: BindJoint[] };
const her = personRigFrom(binds.sarah)!;
const him = personRigFrom(binds.jack)!;
const D = 180 / Math.PI;
const pose = (id: string) => corePoses().find((p) => p.id === id)!;
const HIPS = pose('core-02-hands-on-hips');
const spec = (over: Partial<PoseSpec>): PoseSpec => ({ id: 'x', name: 'x', sheet: 'mine', ref: '', tags: [], support: 'feet', angles: {}, contacts: [], ...over });
const turnOf = (turns: readonly JointTurn[], joint: number) => { for (let k = turns.length - 1; k >= 0; k--) if (turns[k].joint === joint) return turns[k]; return null; };
const degOf = (turns: readonly JointTurn[], joint: number) => (turnOf(turns, joint)?.radians ?? 0) * D;
const qOf = (t: JointTurn | null): [number, number, number, number] => { if (!t) return [0, 0, 0, 1]; const s = Math.sin(t.radians / 2); return [t.ax * s, t.ay * s, t.az * s, Math.cos(t.radians / 2)]; };
const sameTurn = (a: JointTurn | null, b: JointTurn | null, eps = 1e-6) => { const p = qOf(a), q = qOf(b); return Math.abs(Math.abs(p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3]) - 1) < eps; };
const sameTurns = (a: readonly JointTurn[] | null, b: readonly JointTurn[] | null) => {
  assert.ok(a && b, 'both posed');
  assert.equal(a.length, b.length);
  a.forEach((t, k) => { assert.equal(t.joint, b[k].joint); assert.ok(sameTurn(t, b[k]), `joint ${t.joint}`); });
};
const metres = (rig: PersonRig, a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / rig.unitsPerMetre;
const bindAt = (rig: PersonRig, i: number) => [rig.bind[i].x, rig.bind[i].y, rig.bind[i].z];

// ============================================================ the adapter's ground
await test('the walk\'s vendored rig files are the builder\'s, line for line (one JointTurn, one bind list)', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.equal(read('../src/vendor/ccbs/humanRig.ts'), read('../ccbs/src/actor/humanRig.ts'));
  assert.equal(read('../src/vendor/ccbs/humanSkeleton.ts'), read('../ccbs/src/actor/humanSkeleton.ts'));
  // (its HumanRig is the builder's view/HumanRig.ts but for the path it imports humanRig from)
  assert.equal(read('../src/vendor/ccbs/HumanRigView.ts').replace("from './humanRig'", "from '../actor/humanRig'"), read('../ccbs/src/view/HumanRig.ts'));
});

// ============================================================ the library
await test('the core sixteen are the builder\'s own, each with its own id and name', () => {
  const core = corePoses();
  assert.equal(core.length, 16);
  assert.deepEqual(core.map((p) => p.id), POSES.filter((p) => p.sheet === 'core').map((p) => p.id));
  assert.equal(new Set(core.map((p) => p.name.toLowerCase())).size, 16);
  assert.equal(findPose(core, 'hands on hips'), HIPS);
  assert.equal(findPose(core, 'core-02-hands-on-hips'), HIPS);
  assert.equal(findPose(core, '  HANDS ON HIPS '), HIPS);
  assert.equal(findPose(core, 'a pose nobody made'), undefined);
});

await test('libraryWith: the project\'s first, then the device\'s, then the core sixteen -- a name once, an id once', () => {
  const mine = spec({ id: 'mine-wave', name: 'Wave' });
  const theirs = spec({ id: 'mine-wave', name: 'Wave (room)' });       // the same id on the device: the project's kept
  const sameName = spec({ id: 'mine-wave-2', name: 'wave' });          // the same name, any case: the project's kept
  const roomOnly = spec({ id: 'mine-bow', name: 'Bow' });
  const myHips = spec({ id: 'mine-hips', name: 'Hands on hips' });     // his own over the builder's of that name
  const lib = libraryWith([mine, myHips], [theirs, sameName, roomOnly]);
  assert.deepEqual(lib.slice(0, 3), [mine, myHips, roomOnly]);
  assert.equal(lib.length, 3 + 15);
  assert.ok(!lib.includes(HIPS));
  assert.equal(findPose(lib, 'Hands on hips'), myHips);
  assert.deepEqual(libraryWith(), [...corePoses()]);
  assert.deepEqual(posesWith([mine], [theirs, roomOnly]), [mine, roomOnly]);
  const a: PoseClip = { id: 'clip-a', name: 'Wave', keys: [] }, b: PoseClip = { id: 'clip-b', name: 'WAVE', keys: [] }, c: PoseClip = { id: 'clip-c', name: 'Nod', keys: [] };
  assert.deepEqual(clipsWith([a], [b, c]), [a, c]);
  assert.equal(findClip([a, c], 'nod'), c);
});

await test('Project.peoplePoses read strictly by the builder\'s own readers; a game\'s library made in one call', () => {
  const good = spec({ id: 'mine-wave', name: 'Wave', angles: { armR: { raise: 150, toward: 20 } } });
  const read = readPeoplePoses({
    poses: [good, { id: 'mine-x', name: 'Broken', support: 'hovering', angles: {} }, { ...good, id: 'mine-wave-2', name: 'WAVE' }, 'nonsense'],
    clips: [{ id: 'clip-hi', name: 'Hi', keys: [{ t: 1, pose: 'mine-wave' }, { t: 0, pose: 'core-01-neutral' }] }, { id: 'clip-bad', name: 'Bad', keys: [{ t: -1, pose: 'x' }] }],
  });
  assert.deepEqual(read.poses.map((p) => p.id), ['mine-wave']);
  assert.deepEqual(read.poses[0].angles, good.angles);
  assert.deepEqual(read.clips.map((c) => c.id), ['clip-hi']);
  assert.deepEqual(read.clips[0].keys.map((k) => k.t), [0, 1], 'its keys in time order');
  for (const junk of [undefined, null, 7, 'x', [], { poses: 'no' }]) assert.deepEqual(readPeoplePoses(junk), { poses: [], clips: [] });
  const game = peopleLibrary(read, { poses: [spec({ id: 'mine-bow', name: 'Bow' })], clips: [] });
  assert.deepEqual(game.poses.slice(0, 2).map((p) => p.name), ['Wave', 'Bow']);
  assert.equal(game.poses.length, 18);
  assert.deepEqual(game.clips.map((c) => c.name), ['Hi']);
  assert.equal(peopleLibrary().poses.length, 16);
  sameTurns(peopleTurns(her, game, 'hi', 0.5)!.turns, clipTurns(her, read.clips[0], 0.5, game.poses));
});

await test('keepIn: in the place of its id (else its name), a name once, new ones at the end', () => {
  const a = spec({ id: 'a', name: 'A' }), b = spec({ id: 'b', name: 'B' }), c = spec({ id: 'c', name: 'C' });
  const b2 = spec({ id: 'b', name: 'B again' });
  assert.deepEqual(keepIn([a, b, c], b2), [a, b2, c]);
  const named = spec({ id: 'z', name: 'b' });
  assert.deepEqual(keepIn([a, b, c], named), [a, named, c]);
  const d = spec({ id: 'd', name: 'D' });
  assert.deepEqual(keepIn([a, b], d), [a, b, d]);
  // (its id in the list and its name on another: that other goes)
  const c2 = spec({ id: 'c', name: 'A' });
  assert.deepEqual(keepIn([a, b, c], c2), [b, c2]);
});

// ============================================================ turns on the builder's own bind
await test('every core pose poses both masters at 0, 100 and 200% with finite turns, in range, the root joint among them', () => {
  for (const rig of [her, him]) for (const p of corePoses()) for (const bump of [0, 1, 2]) {
    const turns = poseTurns(rig, p, [], { bump });
    assert.ok(turns.length >= 19, `${p.id} gave ${turns.length} turns`);
    for (const t of turns) {
      assert.ok(Number.isFinite(t.radians) && Number.isFinite(t.ax) && Number.isFinite(t.ay) && Number.isFinite(t.az), p.id);
      assert.ok(t.joint >= 0 && t.joint < rig.bind.length, `${p.id}: joint ${t.joint}`);
      assert.ok(Math.abs(Math.hypot(t.ax, t.ay, t.az) - 1) < 1e-6, `${p.id}: a unit axis`);
    }
    assert.ok(turnOf(turns, rig.rootJoint), `${p.id}: the body's turn as a whole on the root joint`);
  }
});

await test('HANDS ON HIPS moves both arms onto the hips, and not the legs', () => {
  for (const rig of [her, him]) {
    const j = rig.measure.joints, turns = poseTurns(rig, HIPS);
    const { pos } = poseChain(rig.bind, turns);
    for (const [wrist, hip, shoulder, elbow] of [[j.wristL, j.hipL, j.shoulderL, j.elbowL], [j.wristR, j.hipR, j.shoulderR, j.elbowR]]) {
      assert.ok(metres(rig, pos[wrist], bindAt(rig, wrist)) > 0.3, 'its wrist came down from the T');
      assert.ok(degOf(turns, shoulder) > 45 && degOf(turns, elbow) > 45, 'its shoulder and elbow turned');
      // (the wrist by its own hip: a palm's length from the hip joint, between the hips and the chest, on its own side)
      assert.ok(metres(rig, pos[wrist], pos[hip]) < 0.3, `wrist ${metres(rig, pos[wrist], pos[hip]).toFixed(3)} m from its hip`);
      assert.ok(pos[wrist][1] > pos[hip][1] && pos[wrist][1] < pos[j.chest][1], 'between hips and chest');
      const side = Math.sign(pos[hip][0] - pos[j.pelvis][0]);
      assert.ok(Math.sign(pos[wrist][0] - pos[j.pelvis][0]) === side, 'on its own side');
    }
    for (const ankle of [j.ankleL, j.ankleR]) assert.ok(metres(rig, pos[ankle], bindAt(rig, ankle)) < 0.06, 'its feet stay');
    for (const knee of [j.kneeL, j.kneeR]) assert.ok(degOf(turns, knee) < 1, 'its knees straight');
    for (const hip of [j.hipL, j.hipR]) assert.ok(degOf(turns, hip) < 8, 'its legs barely turned');
    assert.ok(degOf(turns, rig.rootJoint) < 1e-6, 'stood upright: no turn as a whole');
  }
});

await test('a body turned as a whole is the root joint\'s turn', () => {
  const rig = her, j = rig.measure.joints;
  const lying = poseTurns(rig, spec({ id: 'tip', body: { pitch: 90 }, support: 'floor' }));
  assert.ok(Math.abs(degOf(lying, rig.rootJoint) - 90) < 1e-6);
  // the spine, carried by the root, now runs forward along the floor: its neck level with its pelvis
  const { pos } = poseChain(rig.bind, lying);
  assert.ok(Math.abs(pos[j.neck][1] - pos[j.pelvis][1]) / rig.unitsPerMetre < 0.1, 'lying: neck level with pelvis');
  // a rig whose root joint IS its pelvis (no bone above it): turned as a whole by its pelvis
  const bind = binds.sarah.slice(1).map((b) => ({ ...b, parent: b.parent - 1 }));
  const rooted = personRigFrom(bind)!;
  assert.equal(rooted.rootJoint, 0);
  assert.equal(rooted.measure.joints.pelvis, 0);
  const t = poseTurns(rooted, spec({ id: 'tip', body: { pitch: 90 }, support: 'floor' }));
  assert.ok(Math.abs(degOf(t, 0) - 90) < 1e-6);
  assert.equal(t.filter((x) => x.joint === 0).length, 1, 'one turn for it');
  void j;
});

await test('held to the body\'s passive ranges, as the builder\'s room holds a library pose (and not when asked not to)', () => {
  const rig = her, j = rig.measure.joints, most = rangeDeg('knee', 'flexion', 'female', 'passive');
  const deep = spec({ id: 'deep', angles: { legL: { flex: 90, knee: 175 }, legR: { flex: 90, knee: 175 } } });
  const read = new JointLimits(rig.measure, rig.bind, () => 180);
  const held = read.read(poseTurns(rig, deep));
  const free = read.read(poseTurns(rig, deep, [], { limits: false }));
  assert.ok(held.kneeL <= most + 0.5 && held.kneeR <= most + 0.5, `held ${held.kneeL.toFixed(1)} against ${most}`);
  assert.ok(free.kneeL > most + 20, `free ${free.kneeL.toFixed(1)}`);
  void j;
});

await test('a pose asked for again is copied, not worked out again; another or another belly is', () => {
  const a = [...poseTurns(her, HIPS)].map((t) => ({ ...t }));
  const out: never[] = [];
  const again = poseTurns(her, HIPS, out);
  assert.equal(again, out);
  assert.deepEqual(again.map((t) => ({ ...t })), a);
  const bumped = poseTurns(her, HIPS, [], { bump: 2 });
  assert.ok(bumped.some((t, k) => !sameTurn(t, a[k] ?? null, 1e-9)), 'its 200% belly changes it');
  const t0 = performance.now();
  for (let i = 0; i < 200; i++) poseTurns(her, HIPS);
  const held = (performance.now() - t0) / 200;
  const t1 = performance.now();
  for (let i = 0; i < 50; i++) poseTurns(her, { ...HIPS });
  const fresh = (performance.now() - t1) / 50;
  console.log(`   (hands on hips: ${fresh.toFixed(3)} ms worked out, ${held.toFixed(4)} ms held)`);
  assert.ok(held < fresh);
});

await test('set on what holds it: standing on its feet, kneeling on the floor, sitting on a seat', () => {
  for (const rig of [her, him]) {
    const j = rig.measure.joints, upm = rig.unitsPerMetre;
    const stand = poseTurns(rig, pose('core-01-neutral'));
    const s0 = restShift(rig, stand, { support: 'feet' });
    assert.ok(Math.hypot(...s0) / upm < 0.01, 'standing: where it stands');
    const kneel = poseTurns(rig, pose('core-11-kneeling-on-heels'));
    const s1 = restShift(rig, kneel, { support: 'floor' });
    assert.ok(s1[1] / upm < -0.4, `kneeling: down ${(s1[1] / upm).toFixed(3)} m`);
    const { pos } = poseChain(rig.bind, kneel);
    const kneeOver = (Math.min(pos[j.kneeL][1], pos[j.kneeR][1]) + s1[1] - rig.floorY) / upm;
    assert.ok(kneeOver > PEOPLE_PLAY.pads.knee - 0.02 && kneeOver < 0.2, `its knees ${kneeOver.toFixed(3)} m over the floor`);
    const contacts = [j.kneeL, j.kneeR, j.ankleL, j.ankleR, j.wristL, j.wristR, j.head, j.pelvis];
    for (const c of contacts) assert.ok(pos[c][1] + s1[1] >= rig.floorY - 1e-9, 'nothing under the floor');
    const stool = pose('core-09-stool-legs-crossed'), seated = poseTurns(rig, stool);
    const s2 = restShift(rig, seated, stool), p2 = poseChain(rig.bind, seated).pos;
    const hips = ((p2[j.hipL][1] + p2[j.hipR][1]) / 2 + s2[1] - rig.floorY) / upm;
    assert.ok(Math.abs(hips - (stool.seat! + PEOPLE_PLAY.seatPad)) < 1e-6, `its hips ${hips.toFixed(3)} m up`);
    // turned as a whole about its root, its hips' middle is put back across where it stood
    const fours = pose('core-12-all-fours'), tf = poseTurns(rig, fours), sf = restShift(rig, tf, fours), pf = poseChain(rig.bind, tf).pos;
    const hx = (pf[j.hipL][0] + pf[j.hipR][0]) / 2 + sf[0] - (rig.bind[j.hipL].x + rig.bind[j.hipR].x) / 2;
    const hz = (pf[j.hipL][2] + pf[j.hipR][2]) / 2 + sf[2] - (rig.bind[j.hipL].z + rig.bind[j.hipR].z) / 2;
    assert.ok(Math.hypot(hx, hz) < 1e-9);
  }
});

// ============================================================ clips
const KEYS: PoseClip = { id: 'clip-hello', name: 'Hello', keys: [{ t: 0, pose: 'core-01-neutral' }, { t: 1, pose: 'core-02-hands-on-hips' }, { t: 2, pose: pose('core-05-thinking') }] };
const lib = corePoses();

await test('a clip is its first pose at its start, its last at its end, between them on the way', () => {
  sameTurns(clipTurns(her, KEYS, 0, lib), poseTurns(her, pose('core-01-neutral'), []));
  sameTurns(clipTurns(her, KEYS, 2, lib), poseTurns(her, pose('core-05-thinking'), []));
  sameTurns(clipTurns(her, KEYS, 1, lib), poseTurns(her, HIPS, []));
  const mid = clipTurns(her, KEYS, 0.5, lib)!, a = poseTurns(her, pose('core-01-neutral'), []), j = her.measure.joints;
  assert.ok(!sameTurn(turnOf(mid, j.shoulderL), turnOf(a, j.shoulderL)), 'half-way is neither');
});

await test('played once a clip holds its ends; looped it goes round (or as asked)', () => {
  sameTurns(clipTurns(her, KEYS, 5, lib), clipTurns(her, KEYS, 2, lib));
  sameTurns(clipTurns(her, KEYS, -1, lib), clipTurns(her, KEYS, 0, lib));
  const loop: PoseClip = { ...KEYS, loop: true };
  sameTurns(clipTurns(her, loop, 2.5, lib), clipTurns(her, loop, 0.5, lib));
  sameTurns(clipTurns(her, loop, 4.25, lib), clipTurns(her, KEYS, 0.25, lib));
  sameTurns(clipTurns(her, KEYS, 2.5, lib, [], { loop: true }), clipTurns(her, KEYS, 0.5, lib));
  sameTurns(clipTurns(her, loop, 2.5, lib, [], { loop: false }), clipTurns(her, KEYS, 2, lib));
});

await test('a clip\'s keys are looked up in the library given (by id, or by name); none found is null, not a T-pose', () => {
  const byName: PoseClip = { id: 'c', name: 'c', keys: [{ t: 0, pose: 'Hands on hips' }, { t: 1, pose: 'Hands on hips' }] };
  sameTurns(clipTurns(her, byName, 0.5, lib), poseTurns(her, HIPS, []));
  const lost: PoseClip = { id: 'c2', name: 'c2', keys: [{ t: 0, pose: 'mine-gone' }, { t: 1, pose: 'mine-gone-too' }] };
  assert.equal(clipTurns(her, lost, 0.5, lib), null);
  assert.equal(clipPoseAt(lost, 0, lib), null);
  // (a key it can't find is skipped, the others play)
  const half: PoseClip = { id: 'c3', name: 'c3', keys: [{ t: 0, pose: 'mine-gone' }, { t: 1, pose: 'core-02-hands-on-hips' }] };
  sameTurns(clipTurns(her, half, 0, lib), poseTurns(her, HIPS, []));
});

await test('peopleTurns: a pose by its name, else a clip at its time, else nothing guessed', () => {
  const library = { poses: libraryWith(), clips: clipsWith([KEYS]) };
  const p = peopleTurns(her, library, 'Hands on hips', 99)!;
  assert.equal(p.spec, HIPS); assert.equal(p.clip, null); assert.equal(p.ended, false);
  sameTurns(p.turns, poseTurns(her, HIPS, []));
  const c = peopleTurns(her, library, 'hello', 0.25)!;
  assert.equal(c.clip, KEYS); assert.equal(c.length, 2); assert.equal(c.ended, false);
  sameTurns(c.turns, clipTurns(her, KEYS, 0.25, lib));
  assert.equal(peopleTurns(her, library, 'Hello', 2)!.ended, true);
  assert.equal(peopleTurns(her, library, 'Hello', 7, [], { loop: true })!.ended, false);
  assert.equal(peopleTurns(her, library, 'the moonwalk', 0), null);
});

// ============================================================ a real three.js skeleton
/** A seeded random number, 0..1. */
const seeded = (seed: number) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
/**
 * A model as a file loads: its scene (the root), an armature in it, bones placed at the bind's joints but TURNED EVERY
 * WHICH WAY (as an auto-rigger's are: no bone's own axes mean anything), and a skinned mesh bound to them.
 */
function modelOf(bind: readonly BindJoint[], { seed = 7, armatureScale = 1, sceneScale = 1 } = {}) {
  const rnd = seeded(seed);
  const scene = new THREE.Group(), armature = new THREE.Group();
  scene.scale.setScalar(sceneScale);
  armature.scale.setScalar(armatureScale);
  armature.quaternion.setFromEuler(new THREE.Euler(0, 0.4, 0));
  scene.add(armature);
  const bones = bind.map((b) => Object.assign(new THREE.Bone(), { name: b.name }));
  const place = (i: number) => {
    const b = bind[i], bone = bones[i], parent = b.parent >= 0 ? bones[b.parent] : armature;
    parent.add(bone);
    parent.updateMatrixWorld(true);
    bone.quaternion.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    bone.position.copy(parent.worldToLocal(new THREE.Vector3(b.x, b.y, b.z).multiplyScalar(sceneScale)));
    bone.updateMatrixWorld(true);
    bind.forEach((c, k) => { if (c.parent === i) place(k); });
  };
  place(bind.findIndex((b) => b.parent < 0));
  scene.updateMatrixWorld(true);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0, 1, 0, 0], 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  scene.add(mesh);
  mesh.bind(new THREE.Skeleton(bones));
  return { scene, bones, mesh };
}
/** Each bone's place in the model's own frame (its root's). */
const placesIn = (root: THREE.Object3D, bones: readonly THREE.Bone[]) => {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  return bones.map((b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).applyMatrix4(inv));
};

await test('a model reads as a person: the same bind list as the walk\'s rig, its units a metre and its own units', () => {
  const plain = modelOf(binds.sarah);
  const rig = personRig(plain.scene)!;
  assert.ok(rig, 'a person');
  rig.bind.forEach((b, i) => { assert.equal(b.name, binds.sarah[i].name); assert.ok(Math.abs(b.y - binds.sarah[i].y) < 1e-5); });
  assert.deepEqual(rig.bind, new HumanRig(plain.scene).bind);
  assert.ok(Math.abs(rig.unitsPerMetre - 1) < 1e-6, 'its bind scale (1) makes it a believable 1.31 m: taken as it is');
  assert.ok(Math.abs(rig.perUnit - 1) < 1e-6);
  // bound in a scene twice the size: two bind units to each of its own
  const big = personRig(modelOf(binds.sarah, { sceneScale: 2 }).scene)!;
  assert.ok(Math.abs(big.perUnit - 2) < 1e-6, `perUnit ${big.perUnit}`);
  // bones in centimetres under an armature at 0.01: its bind scale would make it 131 m tall, so it is read as 1.58 m
  const cm = personRig(modelOf(binds.sarah, { armatureScale: 0.01 }).scene)!;
  assert.ok(Math.abs(cm.unitsPerMetre - cm.measure.height / PEOPLE_PLAY.spanMetres) < 1e-9);
  assert.equal(unitsPerMetreOf(1.176471, { ...her.measure, height: 1.8594 }), 1.176471);
  // not a person: a tail of three bones
  const tail = modelOf([{ name: 'a', parent: -1, x: 0, y: 0, z: 0 }, { name: 'b', parent: 0, x: 0, y: 0, z: 1 }, { name: 'c', parent: 1, x: 0, y: 0, z: 2 }]);
  assert.equal(personRig(tail.scene), null);
  assert.equal(personRig(new THREE.Group()), null);
});

await test('the turns, applied by the walk\'s own HumanRig, put every joint where the builder\'s chain says', () => {
  for (const [who, bind] of [['her', binds.sarah], ['him', binds.jack]] as const) for (const id of ['core-02-hands-on-hips', 'core-12-all-fours', 'core-09-stool-legs-crossed', 'core-15-lunge']) {
    const m = modelOf(bind, { seed: who === 'her' ? 3 : 11 }), rig = personRig(m.scene)!, walkRig = new HumanRig(m.scene);
    const turns = poseTurns(rig, pose(id));
    walkRig.apply(turns);
    const at = placesIn(m.scene, m.bones), { pos } = poseChain(rig.bind, turns);
    let worst = 0;
    pos.forEach((p, i) => { worst = Math.max(worst, at[i].distanceTo(new THREE.Vector3(p[0], p[1], p[2]))); });
    assert.ok(worst < 1e-5, `${who} ${id}: ${worst}`);
  }
});

await test('its pose read back off its bones: the same turns, and the angles it was given', () => {
  const m = modelOf(binds.sarah, { seed: 5 }), rig = personRig(m.scene)!, walkRig = new HumanRig(m.scene);
  const fours = poseTurns(rig, pose('core-12-all-fours'));
  walkRig.apply(fours);
  const read = readTurns(rig);
  assert.equal(read.length, rig.bind.length);
  for (const t of fours) assert.ok(sameTurn(read[t.joint], t, 1e-6), `joint ${t.joint}`);
  for (const t of read) if (!turnOf(fours, t.joint)) assert.ok(t.radians < 1e-5, `joint ${t.joint} at its bind`);
  // the plain angles of a pose given by plain angles come back (the builder's anglesOfTurns)
  const neutral = pose('core-01-neutral');
  walkRig.apply(poseTurns(rig, neutral));
  const a = anglesNow(rig);
  for (const side of ['armL', 'armR'] as const) for (const k of ['raise', 'toward', 'elbow'] as const) {
    assert.ok(Math.abs((a[side]?.[k] ?? 0) - (neutral.angles[side]?.[k] ?? 0)) < 0.5, `${side}.${k} ${a[side]?.[k]}`);
  }
  for (const side of ['legL', 'legR'] as const) for (const k of ['abduct', 'twist', 'knee'] as const) {
    assert.ok(Math.abs((a[side]?.[k] ?? 0) - (neutral.angles[side]?.[k] ?? 0)) < 0.5, `${side}.${k} ${a[side]?.[k]}`);
  }
});

await test('its root bone\'s bind is worked out without reading the bone (a copy may come posed)', () => {
  const m = modelOf(binds.jack, { seed: 9 }), rig = personRig(m.scene)!;
  const root = m.bones[rig.rootJoint], loaded = root.quaternion.clone();
  assert.ok(rootBindLocal(rig)!.angleTo(loaded) < 1e-4);
  root.quaternion.setFromEuler(new THREE.Euler(0.3, 1.1, -0.2));
  assert.ok(rootBindLocal(personRig(m.scene)!)!.angleTo(loaded) < 1e-4, 'read again while posed: the same');
  assert.equal(rootBindLocal(her), null);
  assert.deepEqual(readTurns(her), []);
});

// ============================================================ the panel, on a stand-in for the page
// (the builder's panel is plain DOM: a small stand-in is enough to press its buttons and read what it did)
registerHooks({ load(url, ctx, next) { return url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx); } });

type Listener = (e: { type: string; target: El; stopPropagation(): void; preventDefault(): void }) => void;
class FakeNode { parent: El | null = null; }
class Text extends FakeNode { constructor(public data: string) { super(); } get textContent() { return this.data; } }
class El extends FakeNode {
  children: (El | Text)[] = [];
  listeners = new Map<string, Listener[]>();
  attrs = new Map<string, string>();
  dataset: Record<string, string> = {};
  style: Record<string, string> & { setProperty(k: string, v: string): void } = Object.assign(Object.create(null), { setProperty(this: Record<string, string>, k: string, v: string) { this[k] = v; } });
  className = ''; value = ''; type = ''; min = ''; max = ''; step = ''; disabled = false; accept = ''; href = ''; download = '';
  files: { text(): Promise<string> }[] | null = null;
  constructor(public tagName: string) { super(); }
  get ownerDocument() { return doc; }
  get isConnected(): boolean { let p: El | null = this; while (p) { if (p === doc.body) return true; p = p.parent; } return false; }
  get textContent(): string { return this.children.map((c) => c.textContent).join(''); }
  set textContent(t: string) { this.replaceChildren(); if (t) this.appendChild(new Text(t)); }
  setAttribute(k: string, v: string) { this.attrs.set(k, String(v)); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  addEventListener(type: string, fn: Listener) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]); }
  removeEventListener(type: string, fn: Listener) { this.listeners.set(type, (this.listeners.get(type) ?? []).filter((f) => f !== fn)); }
  dispatch(type: string) { for (const f of [...(this.listeners.get(type) ?? [])]) f({ type, target: this, stopPropagation() {}, preventDefault() {} }); }
  click() { if (this.tagName === 'a' && (this.download || this.getAttribute('download'))) clicked.push(this); this.dispatch('click'); }
  appendChild(c: El | Text) { c.parent?.children.splice(c.parent.children.indexOf(c), 1); c.parent = this; this.children.push(c); return c; }
  append(...cs: (El | Text | string)[]) { for (const c of cs) this.appendChild(typeof c === 'string' ? new Text(c) : c); }
  replaceChildren(...cs: (El | Text)[]) { for (const c of this.children) c.parent = null; this.children = []; this.append(...cs); }
  remove() { if (this.parent) { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; } }
  /** Every element under it (it first) that `ok` says. */
  all(ok: (e: El) => boolean): El[] { const out: El[] = []; const walk = (e: El) => { if (ok(e)) out.push(e); for (const c of e.children) if (c instanceof El) walk(c); }; walk(this); return out; }
}
const clicked: El[] = [];
const docListeners = new Map<string, number>();
const doc = {
  body: new El('body'), activeElement: null as El | null,
  createElement: (tag: string) => new El(tag),
  createTextNode: (t: string) => new Text(t),
  addEventListener: (type: string) => docListeners.set(type, (docListeners.get(type) ?? 0) + 1),
  removeEventListener: (type: string) => docListeners.set(type, (docListeners.get(type) ?? 0) - 1),
};
const frames = new Map<number, (t: number) => void>();
let frameNo = 0, clock = 1000;
const g = globalThis as Record<string, unknown>;
g.document = doc; g.Node = FakeNode;
g.requestAnimationFrame = (fn: (t: number) => void) => { frames.set(++frameNo, fn); return frameNo; };
g.cancelAnimationFrame = (id: number) => { frames.delete(id); };
performance.now = () => clock;
/** The page's next frames, `ms` apart. */
const runFrames = (n: number, ms = 1000 / 60) => { for (let i = 0; i < n; i++) { clock += ms; const due = [...frames.values()]; frames.clear(); for (const f of due) f(clock); } };
const kept = new Map<string, string>();
const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
g.localStorage = storage;
let blobText = '';
URL.createObjectURL = ((blob: Blob) => { void blob.text().then((t) => { blobText = t; }); return 'blob:people'; }) as typeof URL.createObjectURL;
URL.revokeObjectURL = () => {};

const { mountPeoplePoses } = await import('../src/editor/peoplePoses.ts');
const { POSE_BUILDER_ACTION: A, POSE_BUILDER_FIELD: F } = await import('../ccbs/src/sarahlab/poseBuilderPanel.ts');
const { POSE_STORE_KEY, createPoseStore } = await import('../ccbs/src/sarahlab/poseStore.ts');
const byAction = (root: El, action: string) => { const e = root.all((x) => x.dataset.action === action)[0]; assert.ok(e, `no ${action}`); return e; };
const byField = (root: El, field: string) => { const e = root.all((x) => x.dataset.field === field)[0]; assert.ok(e, `no ${field}`); return e; };
const flush = () => new Promise((r) => setTimeout(r, 0));

await test('the panel: START FROM, a library pose, SAVE POSE and SAVE CLIP into the project AND this device, PLAY, EXPORT, IMPORT, ×, and let go', async () => {
  // a pose made in the builder's room on this site, already on this device
  kept.set(POSE_STORE_KEY, JSON.stringify({ poses: [{ ...spec({ id: 'mine-from-the-room', name: 'From the room' }) }], clips: [] }));
  const m = modelOf(binds.sarah, { seed: 21 });
  const at = new THREE.Vector3(0.1, 0.25, -0.3);
  m.scene.position.copy(at);
  const restQ = m.bones.map((b) => b.quaternion.clone());
  // (the copy comes posed: its root bone turned, as an animator may have left it)
  const rootJoint = binds.sarah.findIndex((b) => b.parent < 0);
  m.bones[rootJoint].quaternion.setFromEuler(new THREE.Euler(0.2, 0.9, 0));
  const data = { poses: [] as PoseSpec[], clips: [] as PoseClip[] };
  let sets = 0, draws = 0;
  const project = { get: () => data, set: (n: typeof data) => { sets++; data.poses = n.poses; data.clips = n.clips; } };
  const slot = new El('div');
  doc.body.append(slot);
  const docBefore = [...docListeners.values()].reduce((s, v) => s + v, 0);
  const mounted = mountPeoplePoses(slot as unknown as HTMLElement, { root: m.scene, draw: () => { draws++; }, project });
  const wrap = slot.children[0] as El, panel = wrap.all((e) => e.dataset.role === 'sarahlab-pose-builder')[0];
  assert.equal(wrap.dataset.role ?? wrap.getAttribute('data-role'), 'people-poses');
  assert.ok(panel, 'the builder\'s own panel');
  assert.equal([...docListeners.values()].reduce((s, v) => s + v, 0), docBefore + 2, 'the panel\'s two on the page');
  // the room's pose is in MY POSES (the device's store: its own key)
  assert.ok(byField(panel, F.poses).textContent.includes('From the room'));

  // START FROM: the copy as it is now; shown at once
  byAction(panel, A.start).click();
  assert.ok(draws > 0, 'drawn');
  // a library pose dropped in as a key: the copy posed as the builder says, set on its feet
  const libSelect = byField(panel, F.library);
  assert.ok(libSelect.children.some((o) => (o as El).value === 'core-02-hands-on-hips'), 'the core sixteen offered');
  assert.ok(libSelect.children.some((o) => (o as El).value === 'mine-from-the-room'), 'and the room\'s');
  libSelect.value = 'core-02-hands-on-hips';
  libSelect.dispatch('change');
  const rig = personRig(m.scene)!, want = poseChain(rig.bind, poseTurns(rig, HIPS)).pos, got = placesIn(m.scene, m.bones), p0 = rig.measure.joints.pelvis;
  let worst = 0;
  want.forEach((p, i) => { worst = Math.max(worst, got[i].clone().sub(got[p0]).distanceTo(new THREE.Vector3(p[0] - want[p0][0], p[1] - want[p0][1], p[2] - want[p0][2]))); });
  assert.ok(worst < 1e-5, `posed as the builder says (${worst})`);

  // a name, SAVE POSE: in the project and on the device, under its own id
  const name = byField(panel, F.name);
  name.value = 'Wave hello'; name.dispatch('input');
  byAction(panel, A.savePose).click();
  assert.deepEqual(data.poses.map((p) => [p.id, p.name]), [['mine-wave-hello', 'Wave hello']]);
  assert.ok(JSON.parse(kept.get(POSE_STORE_KEY)!).poses.some((p: PoseSpec) => p.id === 'mine-wave-hello'), 'and on this device');
  assert.ok(byField(panel, F.poses).textContent.includes('Wave hello'));
  // saved again under the same name: one of it
  byAction(panel, A.savePose).click();
  assert.equal(data.poses.length, 1);

  // two keys, SAVE CLIP
  byAction(panel, A.addKey).click();
  byAction(panel, `${A.part}armL`).click();
  for (let i = 0; i < 6; i++) byAction(panel, `${A.step}armL-raise:5`).click();
  byAction(panel, A.addKey).click();
  const clipName = byField(panel, F.clipName);
  clipName.value = 'Lift'; clipName.dispatch('input');
  byAction(panel, A.saveClip).click();
  assert.deepEqual(data.clips.map((c) => [c.id, c.name, c.keys.length]), [['clip-lift', 'Lift', 3]]);
  assert.ok(JSON.parse(kept.get(POSE_STORE_KEY)!).clips.some((c: PoseClip) => c.id === 'clip-lift'));

  // PLAY on the page's frames: the scrubber follows, it stops at its end (played once), nothing left waiting
  const play = byAction(panel, A.play);
  play.click();
  assert.equal(play.textContent, '■ STOP');
  const before = draws;
  runFrames(30);
  assert.ok(draws >= before + 30, 'a frame drawn each frame');
  assert.ok(Number(byField(panel, F.scrub).value) > 0.3, `the scrubber at ${byField(panel, F.scrub).value}`);
  runFrames(200);
  assert.equal(frames.size, 0, 'stopped at its end');
  assert.equal(play.textContent, '▶ PLAY');
  const scrub = byField(panel, F.scrub);
  scrub.value = '0.5'; scrub.dispatch('input');
  play.click(); runFrames(3); play.click();
  assert.equal(frames.size, 0, '■ STOP stops it');

  // EXPORT ALL: the builder's own file, of the project's and the device's
  byAction(panel, A.exportAll).click();
  await flush();
  assert.equal(clicked.at(-1)?.download, 'ccbs-poses.json');
  const file = JSON.parse(blobText);
  assert.equal(file.format, 'ccbs-poses'); assert.equal(file.version, 1);
  assert.deepEqual(file.poses.map((p: PoseSpec) => p.name), ['Wave hello', 'From the room']);
  assert.deepEqual(file.clips.map((c: PoseClip) => c.name), ['Lift']);

  // IMPORT: read by the builder's reader into the device, and into the project
  const input = byField(panel, F.file);
  const sent = JSON.stringify({ format: 'ccbs-poses', version: 1, poses: [spec({ id: 'mine-bow', name: 'Bow', angles: { back: { flex: 40 } } })], clips: [{ id: 'clip-bows', name: 'Bows', keys: [{ t: 0, pose: 'mine-bow' }, { t: 1, pose: 'core-01-neutral' }] }] });
  input.files = [{ text: async () => sent }];
  input.dispatch('change');
  await flush(); await flush();
  assert.deepEqual(data.poses.map((p) => p.name), ['Wave hello', 'Bow']);
  assert.deepEqual(data.clips.map((c) => c.name), ['Lift', 'Bows']);
  assert.ok(byField(panel, F.clips).textContent.includes('Bows'));
  // a broken file: said, nothing taken
  input.files = [{ text: async () => '{"format":"something else"}' }];
  input.dispatch('change');
  await flush(); await flush();
  assert.match(byField(panel, F.line).textContent, /NOT A POSE FILE/);
  assert.equal(data.poses.length, 2);

  // × twice takes a pose out of both
  byAction(panel, `${A.removePose}mine-bow`).click();
  assert.equal(data.poses.length, 2, 'the first tap only arms it');
  byAction(panel, `${A.removePose}mine-bow`).click();
  assert.deepEqual(data.poses.map((p) => p.name), ['Wave hello']);
  assert.ok(!JSON.parse(kept.get(POSE_STORE_KEY)!).poses.some((p: PoseSpec) => p.id === 'mine-bow'));

  // let go: off the page, every listener it put there taken off, the copy at its rest where it stood
  byAction(panel, A.play).click();
  assert.ok(frames.size > 0);
  const drawsBefore = draws;
  mounted.dispose();
  assert.equal(slot.children.length, 0);
  assert.equal([...docListeners.values()].reduce((s, v) => s + v, 0), docBefore, 'no listener left on the page');
  assert.equal(frames.size, 0, 'no frame left waiting');
  assert.ok(m.scene.position.distanceTo(at) < 1e-12, 'where it stood');
  m.bones.forEach((b, i) => assert.ok(b.quaternion.angleTo(restQ[i]) < 1e-3, `bone ${i} at its rest`));
  assert.equal(draws, drawsBefore + 1, 'drawn at its rest');
  mounted.dispose();
  assert.ok(sets > 0);
});

await test('a clip saved with a key naming a pose only this device has takes that pose into the project with it', () => {
  const m = modelOf(binds.sarah, { seed: 8 });
  const device = createPoseStore(null);
  device.savePose(spec({ id: 'mine-from-the-room', name: 'From the room', angles: { back: { flex: 30 } } }));
  const data = { poses: [] as PoseSpec[], clips: [] as PoseClip[] };
  const slot = new El('div'); doc.body.append(slot);
  const mounted = mountPeoplePoses(slot as unknown as HTMLElement, { root: m.scene, draw: () => {}, project: { get: () => data, set: (n: typeof data) => { data.poses = n.poses; data.clips = n.clips; } }, device });
  const panel = (slot.children[0] as El).all((e) => e.dataset.role === 'sarahlab-pose-builder')[0];
  const lib = byField(panel, F.library);
  for (const id of ['mine-from-the-room', 'core-01-neutral']) { lib.value = id; lib.dispatch('change'); }
  byAction(panel, A.saveClip).click();
  assert.deepEqual(data.clips[0].keys.map((k) => k.pose), ['mine-from-the-room', 'core-01-neutral']);
  assert.deepEqual(data.poses.map((p) => p.id), ['mine-from-the-room'], 'the room\'s pose came with it (the core one needn\'t)');
  // so a game with the project alone plays both its keys: as this device does, and not as one missing the room's pose
  const game = peopleLibrary(data), clip = data.clips[0];
  sameTurns(peopleTurns(her, game, clip.name, 0)!.turns, clipTurns(her, clip, 0, libraryWith([], device.poses())));
  const missing = clipTurns(her, clip, 0, corePoses())!, spine = her.measure.joints.spine;
  assert.ok(!sameTurn(turnOf(peopleTurns(her, game, clip.name, 0)!.turns, spine), turnOf(missing, spine)), 'its back bent as the room\'s pose has it');
  mounted.dispose();
});

await test('the panel on a kneeling pose sets the copy down on the floor, in its own units', () => {
  const m = modelOf(binds.jack, { seed: 4, sceneScale: 2 }), start = m.scene.position.clone();
  const data = { poses: [] as PoseSpec[], clips: [] as PoseClip[] };
  const slot = new El('div'); doc.body.append(slot);
  const mounted = mountPeoplePoses(slot as unknown as HTMLElement, { root: m.scene, draw: () => {}, project: { get: () => data, set: () => {} }, device: createPoseStore(null) });
  const panel = (slot.children[0] as El).all((e) => e.dataset.role === 'sarahlab-pose-builder')[0];
  const lib = byField(panel, F.library);
  lib.value = 'core-11-kneeling-on-heels'; lib.dispatch('change');
  const rig = personRig(m.scene)!, kneel = poseTurns(rig, pose('core-11-kneeling-on-heels'));
  // (its own units are half its bind's, and it is drawn at twice its own size: moved by the bind's units where it stands)
  assert.ok(Math.abs(rig.perUnit - 2) < 1e-9);
  const down = restShift(rig, kneel, { support: 'floor' })[1] / rig.perUnit;
  assert.ok(Math.abs(m.scene.position.y - start.y - down * m.scene.scale.y) < 1e-9, `moved ${m.scene.position.y - start.y} for ${down}`);
  assert.ok(down < -0.2, 'down');
  mounted.dispose();
  assert.ok(m.scene.position.distanceTo(start) < 1e-12);
});

await test('devicePeople: what this device keeps under the builder\'s own key, read now (a game\'s second list)', () => {
  const was = kept.get(POSE_STORE_KEY);
  kept.set(POSE_STORE_KEY, JSON.stringify({ poses: [spec({ id: 'mine-nod', name: 'Nod' }), { id: 'broken' }], clips: [{ id: 'clip-n', name: 'Nods', keys: [{ t: 0, pose: 'mine-nod' }] }] }));
  const d = devicePeople();
  assert.deepEqual(d.poses.map((p) => p.name), ['Nod']);
  assert.deepEqual(d.clips.map((c) => c.name), ['Nods']);
  kept.set(POSE_STORE_KEY, 'not json');
  assert.deepEqual(devicePeople(), { poses: [], clips: [] });
  if (was === undefined) kept.delete(POSE_STORE_KEY); else kept.set(POSE_STORE_KEY, was);
});

await test('a model that isn\'t a person gets a line saying so, and nothing else', () => {
  const tail = modelOf([{ name: 'a', parent: -1, x: 0, y: 0, z: 0 }, { name: 'b', parent: 0, x: 0, y: 0, z: 1 }]);
  const slot = new El('div'); doc.body.append(slot);
  const before = [...docListeners.values()].reduce((s, v) => s + v, 0);
  const mounted = mountPeoplePoses(slot as unknown as HTMLElement, { root: tail.scene, draw: () => {}, project: { get: () => ({ poses: [], clips: [] }), set: () => {} } });
  const wrap = slot.children[0] as El;
  assert.equal(wrap.all((e) => e.getAttribute('data-role') === 'people-poses-none').length, 1);
  assert.match(wrap.textContent, /doesn’t read as a person/);
  assert.equal(wrap.all((e) => e.dataset.role === 'sarahlab-pose-builder').length, 0);
  assert.equal([...docListeners.values()].reduce((s, v) => s + v, 0), before);
  mounted.dispose();
  assert.equal(slot.children.length, 0);
});

console.log(failures.join('\n'));
console.log(`🧍 people's poses: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
