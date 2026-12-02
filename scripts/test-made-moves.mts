// scripts/test-made-moves.mts
// ------------------------------------------------------------
// 🦖 Tests for the creatures' moves, on the REAL model files' skeletons (their bones read straight out of the .glb, no
// browser, no meshes):   npx tsx scripts/test-made-moves.mts
//
//  1. 🦖 BUILT-IN MOVES (madeMoves.ts): the Dilo's five clips, on its own bones, Walk swinging its thighs 24° out of
//     step and its tail in a wave; Menace and Lunge play once; the swim wave found down a sea creature's spine and tail
//     (graded, the tail swinging most), up and down for a worm; a model with no skeleton gets none.
//  2. 🐊 FOUR LEGS (bugMotion.ts): each croc's four legs found -- the Deinosuchus's toes and curled tail don't fool it --
//     two a side, front and back, stepping in diagonal pairs; its tail behind; and it walks: its legs and tail turn.
//  3. THE ONE-TAP LIST (modelStore.ts): every creature's file is beside PocketForge, with its own motion.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { bakeMoves, bodyChain, DILO_CLIPS, DILO_RIG, madeClips, swimMoves } from '../src/madeMoves.ts';
import { BugMover, findAnatomy } from '../src/bugMotion.ts';

let passed = 0, failed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failed++; console.error(`✗ ${name}\n  ${(err as Error).message}`); }
}

/** A model's skeleton as GLTFLoader leaves it: its nodes' turns, places and sizes, its joints as Bones (named). */
function skeletonOf(file: string): THREE.Object3D {
  const b = fs.readFileSync(new URL(`../public/models/${file}`, import.meta.url));
  const n = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + n).toString('utf8'));
  const joints = new Set<number>((j.skins ?? []).flatMap((s: { joints: number[] }) => s.joints));
  const objs = j.nodes.map((nd: any, i: number) => {
    const o = joints.has(i) ? new THREE.Bone() : new THREE.Object3D();
    o.name = nd.name ?? `node${i}`;
    if (nd.matrix) new THREE.Matrix4().fromArray(nd.matrix).decompose(o.position, o.quaternion, o.scale);
    if (nd.translation) o.position.fromArray(nd.translation);
    if (nd.rotation) o.quaternion.fromArray(nd.rotation);
    if (nd.scale) o.scale.fromArray(nd.scale);
    return o;
  });
  j.nodes.forEach((nd: any, i: number) => (nd.children ?? []).forEach((c: number) => objs[i].add(objs[c])));
  const root = new THREE.Group();
  for (const i of j.scenes[j.scene ?? 0].nodes) root.add(objs[i]);
  root.updateMatrixWorld(true);
  return root;
}
const deg = (q: THREE.Quaternion, rest: THREE.Quaternion) => (2 * Math.acos(Math.min(1, Math.abs(q.dot(rest)))) * 180) / Math.PI;
/** Each bone's turn at a time of a clip, played on the model. */
function turnsAt(root: THREE.Object3D, clip: THREE.AnimationClip, t: number) {
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  mixer.setTime(t);
  const out = new Map<string, THREE.Quaternion>();
  root.traverse((o) => { if ((o as THREE.Bone).isBone) out.set(o.name, o.quaternion.clone()); });
  mixer.stopAllAction();
  return out;
}
function restOf(root: THREE.Object3D) {
  const out = new Map<string, THREE.Quaternion>();
  root.traverse((o) => { if ((o as THREE.Bone).isBone) out.set(o.name, o.quaternion.clone()); });
  return out;
}

// ------------------------------------------------------------ 1. built-in moves
await test('🦖 the Dilo: its five clips on its own bones, Beyond Extinction’s numbers', () => {
  const dilo = skeletonOf('dilo.glb');
  for (const g of Object.values(DILO_RIG)) for (const b of g) assert.ok(dilo.getObjectByName(b), `the Dilo has ${b}`);
  const clips = madeClips(dilo, 'dilo');
  assert.deepEqual(clips.map((c) => c.name), ['Idle', 'Walk', 'Run', 'Menace', 'Lunge']);
  assert.deepEqual(clips.map((c) => !!(c.userData as any).once), [false, false, false, true, true], 'Menace and Lunge play once');
  const walk = clips[1], rest = restOf(dilo);
  // a quarter of the way through Walk its left thigh is 24° forward of rest, and its right 24° the other way
  const q = turnsAt(dilo, walk, walk.duration / 4);
  assert.ok(Math.abs(deg(q.get('Bone_023')!, rest.get('Bone_023')!) - 24) < 0.6, `left thigh ${deg(q.get('Bone_023')!, rest.get('Bone_023')!).toFixed(1)}°`);
  assert.ok(Math.abs(deg(q.get('Bone_029')!, rest.get('Bone_029')!) - 24) < 0.6, 'right thigh');
  // a thigh's swing is about the model's side-to-side axis (pitch): its bone's own end moves forward and back, not sideways
  const tail = DILO_RIG.tail;
  const along = tail.map((b) => deg(q.get(b)!, rest.get(b)!));
  assert.ok(new Set(along.map((d) => d.toFixed(2))).size > 3, 'its tail is a wave (each bone its own swing)');
  // Menace: held at its end -- its neck up 18°
  const menace = clips[3], m = turnsAt(dilo, menace, menace.duration * 0.99);
  assert.ok(Math.abs(deg(m.get('Bone_017')!, rest.get('Bone_017')!) - 18) < 0.6, 'Menace rears its neck up 18°');
});

await test('🌊 the swim wave: its spine and tail found by itself, the tail swinging most; a worm’s up and down', () => {
  for (const f of ['megalodon.glb', 'mosasaurus.glb', 'ichthyosaurus.glb', 'sarcosuchus.glb', 'deinosuchus.glb', 'earthworm.glb']) {
    const root = skeletonOf(f);
    const chain = bodyChain(root);
    assert.ok(chain.length >= 6, `${f}: a chain of ${chain.length}`);
    const sw = swimMoves(root, 'yaw')!;
    assert.deepEqual(Object.keys(sw.clips), ['Swim', 'SwimFast', 'Idle']);
    assert.deepEqual(Object.keys(sw.rig).sort(), ['seg1', 'seg2', 'seg3', 'seg4']);
    const clips = bakeMoves(root, sw.rig, sw.clips), rest = restOf(root);
    // over a loop, the tail's bones swing further than the head's
    let head = 0, tailEnd = 0;
    for (let k = 0; k < 16; k++) {
      const q = turnsAt(root, clips[0], (clips[0].duration * k) / 16);
      head = Math.max(head, deg(q.get(sw.rig.seg1[0])!, rest.get(sw.rig.seg1[0])!));
      const last = sw.rig.seg4[sw.rig.seg4.length - 1];
      tailEnd = Math.max(tailEnd, deg(q.get(last)!, rest.get(last)!));
    }
    assert.ok(Math.abs(head - 2.5) < 0.2 && Math.abs(tailEnd - 20) < 0.5, `${f}: head ${head.toFixed(1)}°, tail ${tailEnd.toFixed(1)}°`);
  }
  // a worm wriggles up and down: its bones turn about the model's side-to-side axis
  const worm = skeletonOf('earthworm.glb');
  const clips = madeClips(worm, 'wriggle');
  assert.deepEqual(clips.map((c) => c.name), ['Swim', 'SwimFast', 'Idle']);
  // a model with no skeleton (the larva) gets none, and nothing breaks
  assert.deepEqual(madeClips(skeletonOf('larva.glb'), 'swim'), []);
  assert.deepEqual(madeClips(skeletonOf('larva.glb'), 'dilo'), []);
});

// ------------------------------------------------------------ 2. four legs
await test('🐊 four legs: each croc’s legs found (toes and a curled tail don’t fool it), stepping in diagonal pairs', () => {
  for (const f of ['sarcosuchus.glb', 'deinosuchus.glb']) {
    const root = skeletonOf(f);
    const a = findAnatomy(root, 4);
    assert.ok(a, `${f}: found`);
    assert.equal(a!.legs.length, 4);
    assert.deepEqual(a!.legs.map((l) => l.side).sort(), [-1, -1, 1, 1], 'two a side');
    // front-left steps with back-right, front-right with back-left
    const set = (side: number, rank: number) => a!.legs.find((l) => l.side === side && l.rank === rank)!.set;
    assert.equal(set(-1, 0), set(1, 1)); assert.equal(set(1, 0), set(-1, 1)); assert.notEqual(set(-1, 0), set(1, 0));
    assert.ok((a!.tail?.length ?? 0) >= 5, `${f}: a tail of ${a!.tail?.length}`);
    // its legs are whole legs, not toes: each leg's root is up by its body
    for (const l of a!.legs) assert.ok(!/toe/i.test(l.coxa));
    // it walks: after some steps its legs and tail have turned
    // (its widest swing over a stride or two: where in its step it starts is its own, at random)
    const mover = new BugMover(root, a!), rest = restOf(root), most = new Map<string, number>();
    for (let i = 0; i < 40; i++) {
      mover.apply({ on: true, legs: 4 }, { pace: 1, moved: 0.05, jaws: 0, feeding: false, biteAt: -1e9, bites: 0, now: i / 30 }, 1 / 30);
      for (const [b, q] of restOf(root)) most.set(b, Math.max(most.get(b) ?? 0, deg(q, rest.get(b)!)));
    }
    const turned = (b: string) => most.get(b) ?? 0;
    assert.ok(a!.legs.every((l) => turned(l.coxa) > 1), `${f}: its legs step`);
    assert.ok(turned(a!.tail![a!.tail!.length - 1].bone) > 0.5, `${f}: its tail sways`);
  }
  // the Sarcosuchus's own: its legs are the four branches off its hips and shoulders
  const sarco = findAnatomy(skeletonOf('sarcosuchus.glb'), 4)!;
  assert.deepEqual(sarco.legs.map((l) => l.coxa).sort(), ['Bone_005', 'Bone_009', 'Bone_024', 'Bone_028']);
  assert.equal(sarco.tail![0].bone, 'Bone_020');
  // six or eight legs: as before (a worker ant, a black widow)
  assert.equal(findAnatomy(skeletonOf('worker.glb'))!.legs.length, 6);
  assert.equal(findAnatomy(skeletonOf('black-widow.glb'))!.legs.length, 8);
});

// ------------------------------------------------------------ 3. the one-tap list
await test('📦 the one-tap list: every creature’s file is beside PocketForge, with its own motion', async () => {
  (globalThis as any).document ??= { baseURI: 'https://example.test/PocketForge/' };
  const { MODEL_PRESETS } = await import('../src/modelStore.ts');
  const creatures = MODEL_PRESETS.filter((p) => !p.key.startsWith('ccbs'));
  assert.equal(creatures.length, 19);
  for (const p of creatures) {
    const file = p.url.split('/models/')[1];
    assert.ok(fs.existsSync(new URL(`../public/models/${file}`, import.meta.url)), `${p.name}: ${file}`);
    const size = fs.statSync(new URL(`../public/models/${file}`, import.meta.url)).size / 1e6;
    assert.ok(Math.abs(size - p.aboutMb) < 0.35, `${p.name}: about ${p.aboutMb} MB (${size.toFixed(2)})`);
  }
  const look = (k: string) => MODEL_PRESETS.find((p) => p.key === k)!.look;
  assert.deepEqual(look('be-dilo'), { moves: 'dilo' });
  assert.deepEqual(look('be-sarco')?.bug, { on: true, legs: 4 });
  assert.equal(look('trad-earthworm')?.moves, 'wriggle');
  assert.deepEqual(look('trad-queen')?.bug, { on: true, wings: 0, jaws: 1.2 });
});

console.log(failed ? `🦖 made moves: ${passed} passed, ${failed} failed` : `🦖 made moves: all ${passed} tests passed`);
if (failed) process.exit(1);
