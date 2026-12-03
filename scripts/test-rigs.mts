// scripts/test-rigs.mts
// ------------------------------------------------------------
// 🦴 A skeleton's book (Phase 6 stage 1, src/rigs.ts):   npx tsx scripts/test-rigs.mts
//  • the layout's signature: the same for the same bones in the same tree, different when one is renamed, added or
//    hung from another;
//  • one book a layout in the project, its friendly names set, trimmed, kept short and taken back;
//  • the tree (children after their parent, a broken file's loop still listed once), the search, a person's roles.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { boneLabel, boneTree, bonesMatching, readRigs, rigBookFor, rigBookOf, rigSignature, rolesByBone, setBoneName, BONE_NAME_MOST, type RigBone } from '../src/rigs.ts';
import type { Project } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 4).join('\n   ') ?? err}`); }
}

// A small creature: a root, a spine of two, a head, and a tail of three off the root.
const dino: RigBone[] = [
  { name: 'Root', parent: -1 },
  { name: 'Spine1', parent: 0 }, { name: 'Spine2', parent: 1 }, { name: 'Head', parent: 2 },
  { name: 'Tail1', parent: 0 }, { name: 'Tail2', parent: 4 }, { name: 'Tail3', parent: 5 },
];
const project = (): Project => ({ format: 'pocketforge', version: 3, name: 't', settings: {} as Project['settings'], objects: [], assets: [] });

test('the same bones in the same tree have one signature', () => {
  assert.equal(rigSignature(dino), rigSignature(dino.map((b) => ({ ...b }))));
  assert.match(rigSignature(dino), /^7-[0-9a-z]+$/);
});

test('a bone renamed, added or hung elsewhere makes another signature', () => {
  const sig = rigSignature(dino);
  assert.notEqual(rigSignature(dino.map((b, i) => (i === 3 ? { ...b, name: 'Skull' } : b))), sig);
  assert.notEqual(rigSignature([...dino, { name: 'Jaw', parent: 3 }]), sig);
  assert.notEqual(rigSignature(dino.map((b, i) => (i === 4 ? { ...b, parent: 1 } : b))), sig);
  // (names that run together differently are told apart)
  assert.notEqual(rigSignature([{ name: 'ab', parent: -1 }, { name: 'c', parent: 0 }]), rigSignature([{ name: 'a', parent: -1 }, { name: 'bc', parent: 0 }]));
});

test('one book a layout, made once, named after the first model', () => {
  const p = project(), sig = rigSignature(dino);
  assert.equal(rigBookOf(p, sig), undefined);
  const a = rigBookFor(p, sig, 'Dilo', dino.length);
  const b = rigBookFor(p, sig, 'Baby Dilo', dino.length);
  assert.equal(a, b);
  assert.equal(a.name, 'Dilo');
  assert.equal(a.bones, 7);
  assert.equal(p.rigs!.length, 1);
});

test('a friendly name is trimmed, kept short, and taken back when blank or the same as the file', () => {
  const p = project(), book = rigBookFor(p, rigSignature(dino), 'Dilo', 7);
  assert.equal(setBoneName(book, 'Tail3', '  Tail   tip  '), 'Tail tip');
  assert.equal(boneLabel(book, 'Tail3'), 'Tail tip');
  assert.equal(boneLabel(book, 'Head'), 'Head');
  assert.equal(setBoneName(book, 'Head', 'x'.repeat(90)).length, BONE_NAME_MOST);
  assert.equal(setBoneName(book, 'Head', 'Head'), 'Head');
  assert.equal(book.names?.Head, undefined);
  assert.equal(setBoneName(book, 'Tail3', '   '), 'Tail3');
  assert.equal(book.names, undefined); // (no names left: nothing kept)
  assert.equal(boneLabel(undefined, 'Tail3'), 'Tail3');
});

test('the tree lists children after their parent, each bone once', () => {
  const t = boneTree(dino);
  assert.deepEqual(t.map((x) => x.index), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(t.map((x) => x.depth), [0, 1, 2, 3, 1, 2, 3]);
  // a broken file: two bones each other's parent -- still listed, once each
  const loop: RigBone[] = [{ name: 'A', parent: 1 }, { name: 'B', parent: 0 }, { name: 'C', parent: -1 }];
  const l = boneTree(loop).map((x) => x.index).sort();
  assert.deepEqual(l, [0, 1, 2]);
});

test('the search finds a bone by its own name, its friendly name or its role', () => {
  const p = project(), book = rigBookFor(p, rigSignature(dino), 'Dilo', 7);
  setBoneName(book, 'Head', 'Skull');
  const roles = new Map([[3, 'Head']]);
  assert.deepEqual([...bonesMatching(dino, book, roles, 'tail')], [4, 5, 6]);
  assert.deepEqual([...bonesMatching(dino, book, roles, 'SKU')], [3]);
  assert.deepEqual([...bonesMatching(dino, book, new Map([[1, 'Left thigh']]), 'thigh')], [1]);
  assert.equal(bonesMatching(dino, book, roles, '  ').size, 7);
});

test('a person’s roles in words, by the bone each joint starts', () => {
  const joints = { pelvis: 0, spine: 1, chest: 2, neck: 3, head: 4, shoulderL: 5, elbowL: 6, wristL: 7, shoulderR: 8, elbowR: 9, wristR: 10, hipL: 11, kneeL: 12, ankleL: 13, hipR: 14, kneeR: 15, ankleR: 16 };
  const r = rolesByBone(joints);
  assert.equal(r.get(0), 'Hips');
  assert.equal(r.get(5), 'Left upper arm');
  assert.equal(r.get(10), 'Right hand');
  assert.equal(r.get(16), 'Right foot');
  assert.equal(r.size, 17);
});

test('a project file\'s books are read as untrusted: the well-made kept, the broken left out', () => {
  const read = readRigs([
    null, 'x', { sig: 7, bones: 3 }, { sig: '3-abc' },
    {
      sig: '6-dino', name: 'Dilo', bones: 6, names: { Head: 'Head', Bad: 12 },
      groups: [{ id: 'neck', name: 'Neck', bones: ['Neck', 5, 'Head'], chain: true }, { id: 'x' }],
      pairs: [['ArmL', 'ArmR'], ['only one'], 'no'],
      limits: { Neck: { x: [-40, 40], y: ['a', 1] }, Bad: 3 },
      points: [{ name: 'Mouth', bone: 'Head', at: [0, 0.1, 0.2] }, { name: 'Broken', bone: 'Head', at: [0, 'x', 0] }],
      clips: [
        { name: 'Nod', length: 1, loop: false, keys: [{ t: 0, turns: {} }, { t: 0.5, ease: 'boing', turns: { Neck: [20, 0, 0], Bad: [1, 2] } }, { turns: {} }], markers: [{ t: 0.5, name: 'Down' }, { t: 'x' }], only: ['neck'] },
        { name: 'Huge', length: 9999, keys: [] }, { length: 1 },
      ],
      poses: [{ name: 'Look', turns: { Neck: [0, 30, 0] }, hips: [0, -0.1, 0] }, { turns: {} }],
      hips: 'Root',
    },
  ]);
  assert.equal(read.length, 1);
  const b = read[0];
  assert.deepEqual(b.names, { Head: 'Head' });
  assert.deepEqual(b.groups, [{ id: 'neck', name: 'Neck', bones: ['Neck', 'Head'], chain: true }]);
  assert.deepEqual(b.pairs, [['ArmL', 'ArmR']]);
  assert.deepEqual(b.limits, { Neck: { x: [-40, 40] } });
  assert.deepEqual(b.points, [{ name: 'Mouth', bone: 'Head', at: [0, 0.1, 0.2] }]);
  assert.equal(b.clips!.length, 2);
  assert.deepEqual(b.clips![0], { name: 'Nod', length: 1, loop: false, keys: [{ t: 0, turns: {} }, { t: 0.5, turns: { Neck: [20, 0, 0] } }], only: ['neck'], markers: [{ t: 0.5, name: 'Down' }] });
  assert.equal(b.clips![1].length, 120, 'held to two minutes');
  assert.deepEqual(b.poses, [{ name: 'Look', turns: { Neck: [0, 30, 0] }, hips: [0, -0.1, 0] }]);
  assert.equal(b.hips, 'Root');
  assert.deepEqual(readRigs({ not: 'a list' }), []);
});

console.log(failures.join('\n'));
console.log(`🦴 rigs: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
