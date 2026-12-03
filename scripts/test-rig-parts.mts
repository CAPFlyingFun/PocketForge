// scripts/test-rig-parts.mts
// ------------------------------------------------------------
// 🧩 A skeleton's parts (Phase 6, src/anim/rigParts.ts):   npx tsx scripts/test-rig-parts.mts
//  • a person's ready groups on a made-up person (pelvis, a spine of two, chest, neck, head, clavicles, arms, a thumb of
//    two near each wrist and four fingers of three farther out, legs with a toe), and on the Character Builder's real
//    Jack and Sarah (scripts/fixtures/ccbs-humanBind.json, read by measureHuman): the spine, the palm, the thumb;
//  • left and right pairs: by names with side words (Arm_L, L_Arm, arm.l, LeftArm, mixamorig:LeftHand, Bip01 L Hand,
//    lHand), and by place for a Meshy-style Bone_000… layout -- the middle, the reach, the depth, each bone once;
//  • the hips, the tree's order, a new group's id, a bone toggled, a book kept to its layout, turn limits and points.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import bindFile from './fixtures/ccbs-humanBind.json' with { type: 'json' };
import { measureHuman } from '../src/vendor/ccbs/humanSkeleton.ts';
import type { BindJoint, HumanJoints } from '../src/vendor/ccbs/humanRig.ts';
import type { RigBone } from '../src/rigs.ts';
import type { BoneGroup, RigBook } from '../src/types.ts';
import {
  addPoint, cleanBook, defaultHips, findPairs, movePoint, newGroupId, personGroups, pointName, removePoint, renamePoint,
  setLimit, toggleBone, treeOrder, GROUP_ID_MOST, LIMIT_MOST, PERSON_GROUP_NAMES, POINT_NAME_MOST, type BonePlace,
} from '../src/anim/rigParts.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 4).join('\n   ') ?? err}`); }
}

// ---------------------------------------------------------------- a made-up person, facing +z (her left at +x)
interface Made { layout: RigBone[]; pos: BonePlace[]; at: (name: string) => number }
function makePerson(): Made {
  const layout: RigBone[] = [], pos: BonePlace[] = [];
  const at = (name: string) => { const i = layout.findIndex((b) => b.name === name); if (i < 0) throw new Error(`no bone ${name}`); return i; };
  const add = (name: string, parent: string | null, p: BonePlace) => { layout.push({ name, parent: parent ? at(parent) : -1 }); pos.push(p); };
  add('pelvis', null, [0, 1.0, 0]);
  add('spine1', 'pelvis', [0, 1.1, 0]);
  add('spine2', 'spine1', [0, 1.25, 0]);
  add('chest', 'spine2', [0, 1.4, 0]);
  add('neck', 'chest', [0, 1.55, 0]);
  add('head', 'neck', [0, 1.65, 0]);
  for (const [s, x] of [['L', 1], ['R', -1]] as const) {
    add(`clavicle_${s}`, 'chest', [0.05 * x, 1.5, 0]);
    add(`shoulder_${s}`, `clavicle_${s}`, [0.18 * x, 1.5, 0]);
    add(`elbow_${s}`, `shoulder_${s}`, [0.45 * x, 1.5, 0]);
    add(`wrist_${s}`, `elbow_${s}`, [0.7 * x, 1.5, 0]);
    // four fingers of three first in the file (so the thumb is not simply the first chain), then the thumb of two
    (['index', 'middle', 'ring', 'pinky'] as const).forEach((f, k) => {
      for (let n = 1; n <= 3; n++) add(`${f}${n}_${s}`, n === 1 ? `wrist_${s}` : `${f}${n - 1}_${s}`, [(0.78 + 0.03 * n) * x, 1.5, 0.03 - 0.02 * k]);
    });
    add(`thumb1_${s}`, `wrist_${s}`, [0.73 * x, 1.49, 0.04]);
    add(`thumb2_${s}`, `thumb1_${s}`, [0.76 * x, 1.48, 0.06]);
  }
  for (const [s, x] of [['L', 1], ['R', -1]] as const) {
    add(`hip_${s}`, 'pelvis', [0.1 * x, 0.95, 0]);
    add(`knee_${s}`, `hip_${s}`, [0.1 * x, 0.5, 0]);
    add(`ankle_${s}`, `knee_${s}`, [0.1 * x, 0.08, 0]);
    add(`toe_${s}`, `ankle_${s}`, [0.1 * x, 0.02, 0.12]);
  }
  return { layout, pos, at };
}
const person = makePerson();
const J = (m: Made): HumanJoints => ({
  pelvis: m.at('pelvis'), spine: m.at('spine2'), chest: m.at('chest'), neck: m.at('neck'), head: m.at('head'),
  shoulderL: m.at('shoulder_L'), elbowL: m.at('elbow_L'), wristL: m.at('wrist_L'),
  shoulderR: m.at('shoulder_R'), elbowR: m.at('elbow_R'), wristR: m.at('wrist_R'),
  hipL: m.at('hip_L'), kneeL: m.at('knee_L'), ankleL: m.at('ankle_L'),
  hipR: m.at('hip_R'), kneeR: m.at('knee_R'), ankleR: m.at('ankle_R'),
});
const joints = J(person);
const groupOf = (gs: BoneGroup[], id: string) => gs.find((g) => g.id === id);
const fingersOf = (s: string) => ['index', 'middle', 'ring', 'pinky'].flatMap((f) => [1, 2, 3].map((n) => `${f}${n}_${s}`));

// ---------------------------------------------------------------- a person's ready groups

test('a person gets Beyond Extinction’s 18 and two shoulders, ids and names in order', () => {
  const gs = personGroups(person.layout, joints, person.pos);
  assert.deepEqual(gs.map((g) => g.id), Object.keys(PERSON_GROUP_NAMES));
  assert.equal(gs.length, 20);
  for (const g of gs) assert.equal(g.name, PERSON_GROUP_NAMES[g.id]);
  assert.equal(groupOf(gs, 'uparm_l')!.name, 'L Upper Arm');
  assert.equal(groupOf(gs, 'fingers_r')!.name, 'R Fingers');
  assert.equal(groupOf(gs, 'shoulder_l')!.name, 'L Shoulder');
});

test('the spine is a chain from just above the hips to the chest; the head a chain from the neck', () => {
  const gs = personGroups(person.layout, joints, person.pos);
  // (joints.spine is spine2, measureHuman's middle one: spine1 below it is still the back's)
  assert.deepEqual(groupOf(gs, 'spine'), { id: 'spine', name: 'Spine', bones: ['spine1', 'spine2', 'chest'], chain: true });
  assert.deepEqual(groupOf(gs, 'head'), { id: 'head', name: 'Head', bones: ['neck', 'head'], chain: true });
  // no pelvis known: from joints.spine
  const noHips = personGroups(person.layout, { ...joints, pelvis: -1 }, person.pos);
  assert.deepEqual(groupOf(noHips, 'spine')!.bones, ['spine2', 'chest']);
});

test('an arm: its clavicle a shoulder of its own, then one bone each; turned groups are not chains', () => {
  const gs = personGroups(person.layout, joints, person.pos);
  assert.deepEqual(groupOf(gs, 'shoulder_l')!.bones, ['clavicle_L']);
  assert.deepEqual(groupOf(gs, 'uparm_l')!.bones, ['shoulder_L']);
  assert.deepEqual(groupOf(gs, 'forearm_l')!.bones, ['elbow_L']);
  assert.deepEqual(groupOf(gs, 'hand_l')!.bones, ['wrist_L']);
  assert.deepEqual(groupOf(gs, 'shoulder_r')!.bones, ['clavicle_R']);
  for (const id of ['shoulder_l', 'uparm_l', 'hand_r', 'fingers_l', 'thumb_r', 'foot_l']) assert.equal(groupOf(gs, id)!.chain, undefined, id);
});

test('the thumb is the chain whose first bone is nearest the wrist; the fingers every other bone under it', () => {
  const gs = personGroups(person.layout, joints, person.pos);
  assert.deepEqual(groupOf(gs, 'thumb_l')!.bones, ['thumb1_L', 'thumb2_L']);
  assert.deepEqual(groupOf(gs, 'thumb_r')!.bones, ['thumb1_R', 'thumb2_R']);
  assert.deepEqual(groupOf(gs, 'fingers_l')!.bones, fingersOf('L'));
  assert.deepEqual(groupOf(gs, 'fingers_r')!.bones, fingersOf('R'));
});

test('a leg: thigh and shin one bone each, the foot its ankle and every bone under it', () => {
  const gs = personGroups(person.layout, joints, person.pos);
  assert.deepEqual(groupOf(gs, 'thigh_l')!.bones, ['hip_L']);
  assert.deepEqual(groupOf(gs, 'shin_l')!.bones, ['knee_L']);
  assert.deepEqual(groupOf(gs, 'foot_l')!.bones, ['ankle_L', 'toe_L']);
  assert.deepEqual(groupOf(gs, 'foot_r')!.bones, ['ankle_R', 'toe_R']);
});

test('L and R are the person’s own: the joints’ sides, whatever the names say', () => {
  const swapped: HumanJoints = {
    ...joints,
    shoulderL: joints.shoulderR, elbowL: joints.elbowR, wristL: joints.wristR, hipL: joints.hipR, kneeL: joints.kneeR, ankleL: joints.ankleR,
    shoulderR: joints.shoulderL, elbowR: joints.elbowL, wristR: joints.wristL, hipR: joints.hipL, kneeR: joints.kneeL, ankleR: joints.ankleL,
  };
  const gs = personGroups(person.layout, swapped, person.pos);
  assert.deepEqual(groupOf(gs, 'hand_l')!.bones, ['wrist_R']);
  assert.deepEqual(groupOf(gs, 'thumb_l')!.bones, ['thumb1_R', 'thumb2_R']);
  assert.deepEqual(groupOf(gs, 'foot_r')!.bones, ['ankle_L', 'toe_L']);
  assert.deepEqual(groupOf(gs, 'shoulder_r')!.bones, ['clavicle_L']);
});

test('a bare wrist has no fingers or thumb; a mitten is all fingers; a palm is passed over to the branch', () => {
  // bare: the right hand's bones taken off
  const bare = person.layout.filter((b) => !/^(index|middle|ring|pinky|thumb)\d_R$/.test(b.name));
  const keep = person.layout.map((b, i) => (bare.includes(b) ? i : -1)).filter((i) => i >= 0);
  const remap = new Map(keep.map((old, i) => [old, i]));
  const bareLayout = bare.map((b) => ({ name: b.name, parent: b.parent >= 0 ? remap.get(b.parent)! : -1 }));
  const bareJoints = Object.fromEntries(Object.entries(joints).map(([k, v]) => [k, remap.get(v)!])) as unknown as HumanJoints;
  const gsBare = personGroups(bareLayout, bareJoints, keep.map((i) => person.pos[i]));
  assert.equal(groupOf(gsBare, 'fingers_r'), undefined);
  assert.equal(groupOf(gsBare, 'thumb_r'), undefined);
  assert.ok(groupOf(gsBare, 'hand_r'));
  assert.ok(groupOf(gsBare, 'thumb_l'));
  assert.equal(gsBare.length, 18);

  // a mitten: the wrist, then one chain of three
  const mit: RigBone[] = [{ name: 'w', parent: -1 }, { name: 'm1', parent: 0 }, { name: 'm2', parent: 1 }, { name: 'm3', parent: 2 }];
  const mitJ = { ...Object.fromEntries(Object.keys(joints).map((k) => [k, -1])), wristL: 0 } as unknown as HumanJoints;
  const gsMit = personGroups(mit, mitJ, [[0, 0, 0], [0.01, 0, 0], [0.02, 0, 0], [0.03, 0, 0]]);
  assert.deepEqual(groupOf(gsMit, 'fingers_l')!.bones, ['m1', 'm2', 'm3']);
  assert.equal(groupOf(gsMit, 'thumb_l'), undefined);

  // a palm: the wrist, a palm bone, then a far finger and a near thumb hung from the palm
  const palm: RigBone[] = [{ name: 'w', parent: -1 }, { name: 'palm', parent: 0 }, { name: 'f1', parent: 1 }, { name: 'f2', parent: 2 }, { name: 't1', parent: 1 }];
  const gsPalm = personGroups(palm, mitJ, [[0, 0, 0], [0.08, 0, 0], [0.09, 0, 0], [0.12, 0, 0], [0.05, 0, 0.03]]);
  assert.deepEqual(groupOf(gsPalm, 'fingers_l')!.bones, ['f1', 'f2']);
  assert.deepEqual(groupOf(gsPalm, 'thumb_l')!.bones, ['t1']);
  assert.ok(!gsPalm.some((g) => g.bones.includes('palm')), 'the palm is in no group');
  assert.deepEqual(gsPalm.map((g) => g.id), ['hand_l', 'fingers_l', 'thumb_l']);
});

test('a group whose bones it can’t find is left out, and no shoulder without a bone between chest and arm', () => {
  const gs = personGroups(person.layout, { ...joints, elbowL: -1, kneeR: 999, neck: 2.5 }, person.pos);
  assert.equal(groupOf(gs, 'forearm_l'), undefined);
  assert.equal(groupOf(gs, 'shin_r'), undefined);
  assert.equal(groupOf(gs, 'head'), undefined);
  assert.ok(groupOf(gs, 'forearm_r'));
  // the shoulder hung straight from the chest: no clavicle, no shoulder group
  const flat = person.layout.map((b) => (b.name === 'shoulder_L' ? { ...b, parent: person.at('chest') } : b));
  const g2 = personGroups(flat, joints, person.pos);
  assert.equal(groupOf(g2, 'shoulder_l'), undefined);
  assert.ok(groupOf(g2, 'shoulder_r'));
  // no positions: no thumb can be told, so every chain is a finger
  const g3 = personGroups(person.layout, joints, []);
  assert.equal(groupOf(g3, 'thumb_l'), undefined);
  assert.deepEqual(groupOf(g3, 'fingers_l')!.bones, [...fingersOf('L'), 'thumb1_L', 'thumb2_L']);
});

// ---------------------------------------------------------------- the Character Builder's real people
const real = (who: 'jack' | 'sarah') => {
  const bind = (bindFile as unknown as Record<string, BindJoint[]>)[who];
  return {
    layout: bind.map((b) => ({ name: b.name, parent: b.parent })),
    pos: bind.map((b) => [b.x, b.y, b.z] as BonePlace),
    joints: measureHuman(bind).joints,
  };
};

test('the real Jack and Sarah (Meshy rigs, a palm in each hand): 20 groups, the whole back, thumbs by place', () => {
  for (const who of ['jack', 'sarah'] as const) {
    const r = real(who);
    const gs = personGroups(r.layout, r.joints, r.pos);
    assert.equal(gs.length, 20, who);
    // Beyond Extinction's Spine: Bone_005…Bone_002, root first (measureHuman's spine joint there is Bone_004)
    assert.deepEqual(groupOf(gs, 'spine')!.bones, ['Bone_005', 'Bone_004', 'Bone_003', 'Bone_002'], who);
    for (const s of ['l', 'r']) {
      assert.equal(groupOf(gs, `thumb_${s}`)!.bones.length, 4, `${who} ${s} thumb`);
      assert.equal(groupOf(gs, `fingers_${s}`)!.bones.length, 16, `${who} ${s} fingers`);
      assert.equal(groupOf(gs, `foot_${s}`)!.bones.length, 3, `${who} ${s} foot`);
    }
  }
  // Sarah's finger bones carry names: the thumb found by place is the one named so
  const s = real('sarah');
  const gs = personGroups(s.layout, s.joints, s.pos);
  assert.deepEqual(groupOf(gs, 'thumb_l')!.bones, ['thumb1_L', 'thumb2_L', 'thumb3_L', 'thumb4_L']);
  assert.deepEqual(groupOf(gs, 'thumb_r')!.bones, ['thumb1_R', 'thumb2_R', 'thumb3_R', 'thumb4_R']);
  assert.ok(groupOf(gs, 'fingers_l')!.bones.every((b) => /^(index|middle|ring|pinky)\d_L$/.test(b)));
});

// ---------------------------------------------------------------- left and right

test('the made-up person pairs by name, each [the +x bone, its mirror]', () => {
  const pairs = findPairs(person.layout, person.pos);
  const sided = person.layout.filter((b) => /_L$/.test(b.name));
  assert.equal(pairs.length, sided.length);
  for (const [a, b] of pairs) {
    assert.match(a, /_L$/);
    assert.equal(b, a.replace(/_L$/, '_R'));
  }
  // in the tree's order
  assert.deepEqual(pairs.slice(0, 4), [['clavicle_L', 'clavicle_R'], ['shoulder_L', 'shoulder_R'], ['elbow_L', 'elbow_R'], ['wrist_L', 'wrist_R']]);
});

test('a Meshy-style layout (Bone_000…) pairs by place: the same pairs, the middle alone', () => {
  const meshy = person.layout.map((b, i) => ({ ...b, name: `Bone_${String(i).padStart(3, '0')}` }));
  const named = new Map(meshy.map((b, i) => [b.name, person.layout[i].name]));
  const pairs = findPairs(meshy, person.pos);
  assert.deepEqual(pairs.map(([a, b]) => [named.get(a), named.get(b)]), findPairs(person.layout, person.pos));
  const inPair = new Set(pairs.flat().map((n) => named.get(n)));
  assert.deepEqual(['pelvis', 'spine1', 'spine2', 'chest', 'neck', 'head'].filter((n) => inPair.has(n)), []);
  // a model off to one side still has its own middle (the median x)
  const moved = person.pos.map(([x, y, z]) => [x + 5, y, z] as BonePlace);
  assert.deepEqual(findPairs(meshy, moved), pairs);
});

test('the real Jack and Sarah pair all 30 of their sides, left at +x', () => {
  for (const who of ['jack', 'sarah'] as const) {
    const r = real(who);
    const pairs = findPairs(r.layout, r.pos);
    assert.equal(pairs.length, 30, who);
    const name = (i: number) => r.layout[i].name;
    assert.ok(pairs.some(([a, b]) => a === name(r.joints.wristL) && b === name(r.joints.wristR)), `${who} wrists`);
    assert.ok(pairs.some(([a, b]) => a === name(r.joints.ankleL) && b === name(r.joints.ankleR)), `${who} ankles`);
  }
});

test('side words: separated prefixes and suffixes in any case, capital Left/Right words, namespaces, Daz', () => {
  const names: [string, string][] = [
    ['Arm_L', 'Arm_R'], ['L_Leg', 'R_Leg'], ['hand.l', 'hand.r'], ['foot-left', 'foot-right'], ['Left Ear', 'Right Ear'],
    ['upperarm_LEFT', 'upperarm_RIGHT'], ['LeftFoot', 'RightFoot'], ['ShinLeft', 'ShinRight'],
    ['mixamorig:LeftHand', 'mixamorig:RightHand'], ['Character1_LeftUpLeg', 'Character1_RightUpLeg'],
    ['Bip01 L Thigh', 'Bip01 R Thigh'], ['finger.L.001', 'finger.R.001'], ['lShin', 'rShin'],
  ];
  const layout: RigBone[] = [{ name: 'root', parent: -1 }];
  const pos: BonePlace[] = [[0, 0, 0]];
  names.forEach(([l, r], k) => {
    layout.push({ name: r, parent: 0 }, { name: l, parent: 0 });
    pos.push([-1, k, 0], [1, k, 0]); // (the right one first in the file: the pair still starts at +x)
  });
  const pairs = findPairs(layout, pos);
  assert.deepEqual(pairs, names);
});

test('what is not a side word does not pair by name', () => {
  // all on the middle line, so their places can't pair them either
  const layout: RigBone[] = ['root', 'Leftover', 'Rightover', 'Lamp', 'Ramp', 'Tail_L', 'L', 'R', 'leg', 'reg', 'Arm_L', 'Arm_L', 'Arm_R']
    .map((name, i) => ({ name, parent: i ? 0 : -1 }));
  const pos = layout.map(() => [0, 0, 0] as BonePlace);
  // (two bones named Arm_L: a pair names its bones, so neither is paired)
  assert.deepEqual(findPairs(layout, pos), []);
});

test('a pair starts at +x even when its left-named bone is at -x; with no places, the left-named one first', () => {
  const layout: RigBone[] = [{ name: 'root', parent: -1 }, { name: 'Arm_L', parent: 0 }, { name: 'Arm_R', parent: 0 }];
  assert.deepEqual(findPairs(layout, [[0, 0, 0], [-1, 0, 0], [1, 0, 0]]), [['Arm_R', 'Arm_L']]);
  assert.deepEqual(findPairs(layout, []), [['Arm_L', 'Arm_R']]);
  assert.deepEqual(findPairs([{ name: 'r_eye', parent: -1 }, { name: 'l_eye', parent: -1 }], []), [['l_eye', 'r_eye']]);
});

test('by place: within the reach, at the same depth, each bone once, the nearest first, the middle alone', () => {
  // a bug: body at the middle; legs a and b at +x / -x; c at -x but one deeper; d at +x near a's mirror but further
  const layout: RigBone[] = [
    { name: 'body', parent: -1 },
    { name: 'a', parent: 0 }, { name: 'b', parent: 0 }, { name: 'd', parent: 0 },
    { name: 'mid', parent: 0 }, { name: 'c', parent: 4 }, { name: 'e', parent: 0 },
  ];
  const pos: BonePlace[] = [[0, 0, 0], [1, 0, 0], [-1, 0.005, 0], [1.01, 0.01, 0], [0, 0, 0], [-1.01, 0.01, 0], [0.01, -1, 0]];
  // size 1 (the y extent) × 0.02: a ↔ b (nearest); d's only near one, c, is a depth deeper; e is within the middle
  assert.deepEqual(findPairs(layout, pos), [['a', 'b']]);
  // a wider reach takes nothing more: depth still keeps c out
  assert.deepEqual(findPairs(layout, pos, 0.1), [['a', 'b']]);
  // c at d's depth: d ↔ c once a has b
  const flat = layout.map((b) => (b.name === 'c' ? { ...b, parent: 0 } : b));
  assert.deepEqual(findPairs(flat, pos), [['a', 'b'], ['d', 'c']]);
  // too far from the mirror (y off by more than the reach): no pair
  assert.deepEqual(findPairs(layout, pos.map((p, i) => (i === 2 ? [-1, 0.5, 0] as BonePlace : p))), []);
  // no places at all, or one: nothing by place
  assert.deepEqual(findPairs(layout, []), []);
  assert.deepEqual(findPairs(layout, [[1, 0, 0]]), []);
});

// ---------------------------------------------------------------- the hips, the tree's order

test('the hips: the pelvis of a person, else the first bone with children', () => {
  assert.equal(defaultHips(person.layout, joints), 'pelvis');
  assert.equal(defaultHips(person.layout, { ...joints, pelvis: -1 }), 'pelvis');
  const tail: RigBone[] = [{ name: 'Tip', parent: 2 }, { name: 'Root', parent: -1 }, { name: 'Tail', parent: 1 }];
  assert.equal(defaultHips(tail), 'Root');
  assert.equal(defaultHips([{ name: 'Only', parent: -1 }]), 'Only');
  assert.equal(defaultHips([]), '');
  assert.equal(defaultHips(person.layout, { ...joints, pelvis: person.at('chest') }), 'chest');
});

test('the tree’s order: root first, unknown names dropped, each once', () => {
  assert.deepEqual(treeOrder(person.layout, ['toe_L', 'pelvis', 'nope', 'chest', 'pelvis', 'wrist_R']), ['pelvis', 'chest', 'wrist_R', 'toe_L']);
  assert.deepEqual(treeOrder(person.layout, new Set<string>()), []);
  const tail: RigBone[] = [{ name: 'Tip', parent: 2 }, { name: 'Root', parent: -1 }, { name: 'Tail', parent: 1 }];
  assert.deepEqual(treeOrder(tail, ['Tip', 'Tail', 'Root']), ['Root', 'Tail', 'Tip']);
});

// ---------------------------------------------------------------- groups by hand

test('a new group’s id: a slug of its name, unique', () => {
  const g = (id: string): BoneGroup => ({ id, name: id, bones: [] });
  assert.equal(newGroupId([], 'Tail'), 'tail');
  assert.equal(newGroupId([g('tail')], 'Tail'), 'tail-2');
  assert.equal(newGroupId([g('tail'), g('tail-2')], 'TAIL'), 'tail-3');
  assert.equal(newGroupId([g('tail-2')], 'Tail'), 'tail');
  assert.equal(newGroupId([g('tail-2')], 'Tail 2'), 'tail-2-2');
  assert.equal(newGroupId([], 'Left Wing (front)!'), 'left-wing-front');
  assert.equal(newGroupId([], 'Éclair Antenna'), 'eclair-antenna');
  assert.equal(newGroupId([], '  ★★ '), 'group');
  assert.equal(newGroupId([g('group')], ''), 'group-2');
  assert.equal(newGroupId([g('spine')], 'Spine'), 'spine-2'); // (his own Spine beside a person's)
  const long = newGroupId([], 'a very long name for a group of bones that goes on and on');
  assert.ok(long.length <= GROUP_ID_MOST && !long.endsWith('-'), long);
});

test('a bone toggled: added in the tree’s order, taken out, a new object each time', () => {
  const g0: BoneGroup = { id: 'tail', name: 'Tail', bones: ['spine2'], chain: true };
  const g1 = toggleBone(g0, 'pelvis', person.layout);
  assert.deepEqual(g1, { id: 'tail', name: 'Tail', bones: ['pelvis', 'spine2'], chain: true });
  assert.deepEqual(g0.bones, ['spine2']); // (the old one untouched)
  const g2 = toggleBone(g1, 'head', person.layout);
  assert.deepEqual(g2.bones, ['pelvis', 'spine2', 'head']);
  const g3 = toggleBone(g2, 'spine2', person.layout);
  assert.deepEqual(g3.bones, ['pelvis', 'head']);
  assert.notEqual(g3, g2);
  // a bone the layout doesn't have is not added; one already in it is kept, after the rest
  const g4 = toggleBone({ id: 'x', name: 'X', bones: ['ghost', 'head'] }, 'nope', person.layout);
  assert.deepEqual(g4.bones, ['ghost', 'head']);
  assert.deepEqual(toggleBone(g4, 'pelvis', person.layout).bones, ['pelvis', 'head', 'ghost']);
  assert.deepEqual(toggleBone(g4, 'ghost', person.layout).bones, ['head']);
});

// ---------------------------------------------------------------- a book kept to its layout
const book = (): RigBook => ({ sig: '57-x', name: 'Person', bones: person.layout.length });

test('a book kept to its layout: groups, pairs, limits, points and hips for bones it has; clips and poses as they were', () => {
  const clips = [{ name: 'Wave', length: 1, loop: true, keys: [{ t: 0, turns: { ghost: [1, 2, 3] as [number, number, number] } }] }];
  const poses = [{ name: 'Sit', turns: { ghost: [0, 0, 0] as [number, number, number] } }];
  const b: RigBook = {
    ...book(),
    names: { ghost: 'Old bone', head: 'Skull' },
    groups: [
      { id: 'tail', name: 'Tail', bones: ['ghost', 'spine1', 'spine1', 'chest'], chain: true },
      { id: 'gone', name: 'Gone', bones: ['ghost', 'phantom'] },
    ],
    pairs: [['wrist_L', 'wrist_R'], ['ghost', 'wrist_R'], ['wrist_R', 'wrist_L'], ['head', 'head']],
    limits: { head: { x: [-40, 40] }, ghost: { y: [0, 10] }, neck: {} },
    points: [{ name: 'Hand', bone: 'wrist_L', at: [0, 0.1, 0] }, { name: 'Tail tip', bone: 'ghost', at: [0, 0, 0] }],
    clips, poses, hips: 'ghost',
  };
  const before = JSON.stringify(b);
  const c = cleanBook(b, person.layout);
  assert.deepEqual(c.groups, [{ id: 'tail', name: 'Tail', bones: ['spine1', 'chest'], chain: true }]);
  assert.deepEqual(c.pairs, [['wrist_L', 'wrist_R']]);
  assert.deepEqual(c.limits, { head: { x: [-40, 40] } });
  assert.deepEqual(c.points, [{ name: 'Hand', bone: 'wrist_L', at: [0, 0.1, 0] }]);
  assert.equal('hips' in c, false);
  assert.equal(c.clips, clips);
  assert.equal(c.poses, poses);
  assert.equal(c.names, b.names);
  assert.equal(JSON.stringify(b), before); // (the old book untouched)
  c.points![0].at[0] = 9;
  assert.equal(b.points![0].at[0], 0); // (its points are its own)

  // everything gone: limits and points taken out, the groups and pairs lists kept (emptied)
  const e = cleanBook(b, [{ name: 'other', parent: -1 }]);
  assert.deepEqual(e.groups, []);
  assert.deepEqual(e.pairs, []);
  assert.equal('limits' in e, false);
  assert.equal('points' in e, false);
  // a book with none of them stays without them
  const bare = cleanBook(book(), person.layout);
  assert.deepEqual(bare, book());
  // hips kept when the layout has it
  assert.equal(cleanBook({ ...book(), hips: 'pelvis' }, person.layout).hips, 'pelvis');
});

// ---------------------------------------------------------------- turn limits

test('a limit: least first, held to ±180, an axis cleared, an empty limit and an empty map taken out', () => {
  const b0 = book();
  const b1 = setLimit(b0, 'head', 'x', [40, -40]);
  assert.deepEqual(b1.limits, { head: { x: [-40, 40] } });
  assert.equal(b0.limits, undefined); // (a copy)
  const b2 = setLimit(b1, 'head', 'y', [-400, 999]);
  assert.deepEqual(b2.limits, { head: { x: [-40, 40], y: [-LIMIT_MOST, LIMIT_MOST] } });
  assert.deepEqual(b1.limits, { head: { x: [-40, 40] } });
  const b3 = setLimit(b2, 'neck', 'z', [10, 10]);
  assert.deepEqual(b3.limits!.neck, { z: [10, 10] });
  const b4 = setLimit(b3, 'head', 'x', null);
  assert.deepEqual(b4.limits, { head: { y: [-180, 180] }, neck: { z: [10, 10] } });
  const b5 = setLimit(setLimit(b4, 'head', 'y', null), 'neck', 'z', null);
  assert.equal('limits' in b5, false);
  assert.equal(setLimit(b0, 'head', 'x', null).limits, undefined);
  // a NaN end changes nothing
  assert.deepEqual(setLimit(b1, 'head', 'x', [Number.NaN, 5]).limits, { head: { x: [-40, 40] } });
  assert.deepEqual(setLimit(b0, 'head', 'z', [-Infinity, 30]).limits, { head: { z: [-180, 30] } });
});

// ---------------------------------------------------------------- named points

test('points added with unique names: "Hand", "Hand 2", any case; blank is "Point"; kept short', () => {
  let b = addPoint(book(), 'Hand', 'wrist_L');
  assert.deepEqual(b.points, [{ name: 'Hand', bone: 'wrist_L', at: [0, 0, 0] }]);
  b = addPoint(b, '  Hand ', 'wrist_R', [0, 0.1, 0]);
  assert.equal(b.points![1].name, 'Hand 2');
  assert.deepEqual(b.points![1].at, [0, 0.1, 0]);
  b = addPoint(b, 'hand', 'wrist_R');
  assert.equal(b.points![2].name, 'hand 3');
  b = addPoint(b, 'Hand 2', 'wrist_R');
  assert.equal(b.points![3].name, 'Hand 4');
  b = addPoint(b, '   ', 'head');
  assert.equal(b.points![4].name, 'Point');
  b = addPoint(b, 'Mouth', 'head', [Number.NaN, 1, Infinity]);
  assert.deepEqual(b.points![5].at, [0, 1, 0]);
  const long = 'x'.repeat(60);
  b = addPoint(addPoint(b, long, 'head'), long, 'head');
  assert.equal(b.points![6].name.length, POINT_NAME_MOST);
  assert.equal(b.points![7].name, `${'x'.repeat(POINT_NAME_MOST - 2)} 2`);
  assert.equal(book().points, undefined);
  // the at given is not kept by reference
  const at: [number, number, number] = [1, 2, 3];
  const b2 = addPoint(book(), 'Hat', 'head', at);
  at[0] = 9;
  assert.deepEqual(b2.points![0].at, [1, 2, 3]);
});

test('points moved, renamed and taken away, each in a copy', () => {
  const b0 = addPoint(addPoint(book(), 'Hand', 'wrist_L'), 'Hat', 'head', [0, 0.2, 0]);
  const b1 = movePoint(b0, 'Hand', [0.01, 0.02, 0.03]);
  assert.deepEqual(b1.points![0], { name: 'Hand', bone: 'wrist_L', at: [0.01, 0.02, 0.03] });
  assert.deepEqual(b0.points![0].at, [0, 0, 0]);
  assert.deepEqual(movePoint(b0, 'Hand', [0, 0, 0], 'wrist_R').points![0].bone, 'wrist_R');
  assert.deepEqual(movePoint(b0, 'Nope', [1, 1, 1]).points, b0.points);
  // renamed: unique among the others; its own name in another case is fine; blank or unknown changes nothing
  assert.equal(renamePoint(b0, 'Hand', 'Hat').points![0].name, 'Hat 2');
  assert.equal(renamePoint(b0, 'Hand', 'HAND').points![0].name, 'HAND');
  assert.equal(renamePoint(b0, 'Hand', '  Left   hand ').points![0].name, 'Left hand');
  assert.deepEqual(renamePoint(b0, 'Hand', '   ').points, b0.points);
  assert.deepEqual(renamePoint(b0, 'Nope', 'X').points, b0.points);
  assert.equal(pointName(b0, 'Hat'), 'Hat 2');
  assert.equal(pointName(b0, 'Hat', 'Hat'), 'Hat');
  // taken away; none left: no points list
  const b2 = removePoint(b0, 'Hand');
  assert.deepEqual(b2.points!.map((p) => p.name), ['Hat']);
  assert.equal(b0.points!.length, 2);
  assert.equal('points' in removePoint(b2, 'Hat'), false);
  assert.deepEqual(removePoint(book(), 'Hat'), book());
});

console.log(failures.join('\n'));
console.log(`🧩 rig parts: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
