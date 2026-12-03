// scripts/test-clip-edit.mts
// ------------------------------------------------------------
// ✂️ The animator's clip edits and its panel (Phase 6):   npx tsx scripts/test-clip-edit.mts
//  1. src/anim/clipEdit.ts, pure: a new clip; keys set (replacing one within KEY_EPS), taken out, moved (held to the
//     length, landing on another: its place), eased; the length (keys and markers after it dropped), loop or once;
//     markers; kept to some groups; names (cleaned, made unique); a bone's, a group's and a chain's turn read and set;
//     starting from a pose or a model's clip; "the same clip"; the clock playing; and that NOTHING GIVEN IS CHANGED.
//  2. src/editor/animatorPanel.ts on a stand-in page with stand-in hooks: the TURN sliders (held to the limits, a
//     chain's shares), HIPS in %, the TIMELINE (keys added, updated, taken out; the scrubber tapped, a key's ◆ tapped
//     and dragged, a marker's 🔔 dragged; the ease; the length; loop or once; playing frame by frame), markers, upper
//     body only, start from, saving, loading and deleting clips (asking first), poses, copy / paste / mirror, refresh
//     after the rings turned a bone, and dispose.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { register } from 'node:module';

// (node can't load .css: a screen's stylesheet is made an empty module here)
register('data:text/javascript,' + encodeURIComponent("export async function load(url, ctx, next) { if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true }; return next(url, ctx); }"));

import type { BoneClip, BoneGroup, BoneKey, BonePose } from '../src/types.ts';
import {
  KEY_EPS, LENGTH_LEAST, LENGTH_MOST, MARKER_DEFAULT, NEW_LENGTH, CLIP_NAME_MOST,
  addMarker, advance, clipFromSource, clipText, cloneClip, droppedBy, easeOf, hipsKept, keyAfter, keyBefore, keyIndexAt,
  lengthKept, markersPassed, mirrorHips, moveKey, moveMarker, newClip, removeKey, removeMarker, renameClip, restTarget,
  sameClip, setEase, setKey, setLength, setLoop, setOnly, setTargetTurn, startFromPose, turnsMap, turnsOfTarget,
  turnsRecord, uniqueName, isRest, type Turn, type Hips, type Spread,
} from '../src/anim/clipEdit.ts';

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 5).join('\n   ') ?? err}`); }
}

/** Frozen all the way down: a function that changes what it was given throws. */
function deepFreeze<T>(x: T): T {
  if (x && typeof x === 'object' && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const v of Object.values(x as object)) deepFreeze(v);
  }
  return x;
}
/** Equal shares (the lead's chain spread). */
const equal: Spread = (bones, total) => new Map(bones.map((b) => [b, [total[0] / bones.length, total[1] / bones.length, total[2] / bones.length] as Turn]));
const near = (a: readonly number[], b: readonly number[], eps = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= eps);

/** A clip with three keys and two markers, for most tests. */
const sample3 = (): BoneClip => ({
  name: 'Wave', length: 2, loop: true,
  keys: [
    { t: 0, turns: { Arm: [10, 0, 0] } },
    { t: 1, ease: 'linear', turns: { Arm: [90, 0, 0], Head: [0, 20, 0] }, hips: [0, 0.1, 0] },
    { t: 2, turns: { Arm: [10, 0, 0] } },
  ],
  markers: [{ t: 0.5, name: 'Footstep' }, { t: 1.5, name: 'Footstep' }],
});

// ============================================================
// 1. clipEdit.ts
// ============================================================
await test('a new clip: 2 s, looped, one key at 0 with every bone at rest', () => {
  const c = newClip('  Big   wave ');
  assert.deepEqual(c, { name: 'Big wave', length: NEW_LENGTH, loop: true, keys: [{ t: 0, turns: {} }] });
  assert.equal(NEW_LENGTH, 2);
  assert.equal(newClip('   ').name, 'Clip');
  assert.notEqual(newClip('a').keys, newClip('a').keys); // (each its own)
});

await test('the key at a time: within KEY_EPS, the nearest of two, else -1', () => {
  assert.equal(KEY_EPS, 0.02);
  const c = sample3();
  assert.equal(keyIndexAt(c, 1), 1);
  assert.equal(keyIndexAt(c, 1.019), 1);
  assert.equal(keyIndexAt(c, 0.98), 1);
  assert.equal(keyIndexAt(c, 1.03), -1);
  assert.equal(keyIndexAt(c, 0.5), -1);
  const two: BoneClip = { ...c, keys: [{ t: 0.5, turns: {} }, { t: 0.53, turns: {} }] };
  assert.equal(keyIndexAt(two, 0.52), 1);
  assert.equal(keyIndexAt(two, 0.51), 0);
  assert.equal(keyIndexAt({ ...c, keys: [] }, 0), -1);
});

await test('setKey adds a key in time order, kept to 0.01 s and 0.01°, a bone at rest left out', () => {
  const c = deepFreeze(newClip('A'));
  const d = setKey(c, 0.7349, new Map<string, Turn>([['Arm', [12.3456, 0, -0.004]], ['Leg', [0, 0, 0]], ['Tail', [0.001, -0.002, 0]]]), [0, 0.12345, 0]);
  assert.deepEqual(d.keys.map((k) => k.t), [0, 0.73]);
  assert.deepEqual(d.keys[1], { t: 0.73, turns: { Arm: [12.35, 0, 0] }, hips: [0, 0.1235, 0] });
  assert.ok(!Object.is(d.keys[1].turns.Arm[2], -0)); // (never -0)
  const e = setKey(d, 0.2, { Arm: [5, 5, 5] }, [0, 0, 0], 'hold');
  assert.deepEqual(e.keys.map((k) => k.t), [0, 0.2, 0.73]);
  assert.deepEqual(e.keys[1], { t: 0.2, ease: 'hold', turns: { Arm: [5, 5, 5] } }); // (hips none moved: left out)
  assert.deepEqual(c.keys, [{ t: 0, turns: {} }]);
});

await test('setKey replaces the key within KEY_EPS: its time kept, its ease kept unless one is given', () => {
  const c = deepFreeze(sample3());
  const d = setKey(c, 1.015, { Leg: [1, 2, 3] });
  assert.equal(d.keys.length, 3);
  assert.deepEqual(d.keys[1], { t: 1, ease: 'linear', turns: { Leg: [1, 2, 3] } });
  const e = setKey(c, 0.99, {}, undefined, 'hold');
  assert.equal(e.keys[1].ease, 'hold');
  assert.deepEqual(e.keys[1].turns, {});
  assert.equal(e.keys[0], c.keys[0]); // (the others untouched)
});

await test('setKey is held to [0, length]', () => {
  const c = sample3();
  const d = setKey({ ...c, keys: [] }, 5, { Arm: [1, 0, 0] });
  assert.deepEqual(d.keys.map((k) => k.t), [2]);
  const e = setKey({ ...c, keys: [] }, -3, {});
  assert.deepEqual(e.keys.map((k) => k.t), [0]);
  assert.deepEqual(setKey({ ...c, keys: [] }, NaN, {}).keys.map((k) => k.t), [0]);
});

await test('removeKey takes one out; an index that is not a key copies the clip', () => {
  const c = deepFreeze(sample3());
  const d = removeKey(c, 1);
  assert.deepEqual(d.keys.map((k) => k.t), [0, 2]);
  assert.equal(c.keys.length, 3);
  const e = removeKey(c, 9);
  assert.notEqual(e, c);
  assert.deepEqual(e, c);
});

await test('moveKey moves a key, kept in order, held to [0, length]; landing on another it takes its place', () => {
  const c = deepFreeze(sample3());
  const d = moveKey(c, 0, 1.5);
  assert.deepEqual(d.keys.map((k) => k.t), [1, 1.5, 2]);
  assert.deepEqual(d.keys[1].turns, { Arm: [10, 0, 0] });
  assert.deepEqual(moveKey(c, 1, 9).keys.map((k) => k.t), [0, 2]); // (to the length: lands on the last, takes its place)
  assert.deepEqual(moveKey(c, 1, 9).keys[1].turns, c.keys[1].turns);
  const m = moveKey(c, 0, 1.01);
  assert.deepEqual(m.keys.map((k) => k.t), [1.01, 2]);
  assert.deepEqual(m.keys[0].turns, { Arm: [10, 0, 0] }); // (the moved key won)
  assert.deepEqual(moveKey(c, 2, -1).keys.map((k) => k.t), [0, 1]); // (onto the first)
  assert.deepEqual(moveKey(c, 1, 0.333).keys.map((k) => k.t), [0, 0.33, 2]);
  assert.deepEqual(moveKey(c, 7, 1), c);
});

await test('setLength: at least 0.1 s, at most 120, kept to 0.01 s; keys and markers after it dropped (counted first)', () => {
  const c = deepFreeze(sample3());
  assert.deepEqual(droppedBy(c, 1.2), { keys: 1, markers: 1 });
  assert.deepEqual(droppedBy(c, 3), { keys: 0, markers: 0 });
  const d = setLength(c, 1.2);
  assert.equal(d.length, 1.2);
  assert.deepEqual(d.keys.map((k) => k.t), [0, 1]);
  assert.deepEqual(d.markers, [{ t: 0.5, name: 'Footstep' }]);
  const e = setLength(c, 0.01);
  assert.equal(e.length, LENGTH_LEAST);
  assert.deepEqual(e.keys.map((k) => k.t), [0]);
  assert.equal(e.markers, undefined); // (none left: no list)
  assert.equal(setLength(c, 999).length, LENGTH_MOST);
  assert.equal(setLength(c, 1.23456).length, 1.23);
  assert.equal(setLength(c, NaN).length, NEW_LENGTH);
  assert.equal(setLength(c, 1).keys.length, 2); // (a key at the very end stays)
  assert.equal(lengthKept(0.5), 0.5);
  assert.equal(c.length, 2);
});

await test('setEase sets one key’s ease; a key with none reads Smooth', () => {
  const c = deepFreeze(sample3());
  assert.equal(easeOf(c.keys[0]), 'smooth');
  assert.equal(easeOf(c.keys[1]), 'linear');
  assert.equal(easeOf(undefined), 'smooth');
  const d = setEase(c, 0, 'hold');
  assert.equal(d.keys[0].ease, 'hold');
  assert.equal(d.keys[1], c.keys[1]);
  assert.equal(c.keys[0].ease, undefined);
  assert.deepEqual(setEase(c, 5, 'hold'), c);
});

await test('loop or once', () => {
  const c = deepFreeze(sample3());
  assert.equal(setLoop(c, false).loop, false);
  assert.equal(setLoop(setLoop(c, false), true).loop, true);
  assert.equal(c.loop, true);
});

await test('markers: Footstep by default, in time order, held to the length; one of the same name at the same time replaced', () => {
  const c = deepFreeze(newClip('A'));
  const a = addMarker(c, 1.5, '');
  assert.deepEqual(a.markers, [{ t: 1.5, name: MARKER_DEFAULT }]);
  const b = addMarker(a, 0.25, '  Hit ');
  assert.deepEqual(b.markers, [{ t: 0.25, name: 'Hit' }, { t: 1.5, name: 'Footstep' }]);
  const same = addMarker(b, 1.51, 'Footstep');
  assert.deepEqual(same.markers, [{ t: 0.25, name: 'Hit' }, { t: 1.51, name: 'Footstep' }]);
  const both = addMarker(b, 1.5, 'Sound');
  assert.equal(both.markers!.length, 3); // (two names at one time: both kept)
  assert.deepEqual(addMarker(c, 9, 'End').markers, [{ t: 2, name: 'End' }]);
  assert.equal(c.markers, undefined);
});

await test('markers taken out (the last: no list) and moved (held to the length; onto one of its name: its place)', () => {
  const c = deepFreeze(sample3());
  const one = removeMarker(c, 0);
  assert.deepEqual(one.markers, [{ t: 1.5, name: 'Footstep' }]);
  assert.equal(removeMarker(one, 0).markers, undefined);
  assert.deepEqual(moveMarker(c, 0, 1.9).markers, [{ t: 1.5, name: 'Footstep' }, { t: 1.9, name: 'Footstep' }]);
  assert.deepEqual(moveMarker(c, 0, 1.49).markers, [{ t: 1.49, name: 'Footstep' }]);
  assert.deepEqual(moveMarker(c, 1, 50).markers, [{ t: 0.5, name: 'Footstep' }, { t: 2, name: 'Footstep' }]);
  assert.deepEqual(moveMarker(c, 4, 1), c);
  assert.equal(c.markers!.length, 2);
});

await test('kept to some groups: each once, trimmed; none (or undefined): the whole body', () => {
  const c = deepFreeze(newClip('A'));
  assert.deepEqual(setOnly(c, ['arms', ' head ', 'arms', '']).only, ['arms', 'head']);
  assert.equal('only' in setOnly(setOnly(c, ['arms']), undefined), false);
  assert.equal('only' in setOnly(setOnly(c, ['arms']), []), false);
});

await test('a clip renamed: cleaned and kept short; a blank name keeps the one it had', () => {
  const c = deepFreeze(newClip('Wave'));
  assert.equal(renameClip(c, '  Big \n wave ').name, 'Big wave');
  assert.equal(renameClip(c, '   ').name, 'Wave');
  assert.equal(renameClip(c, 'x'.repeat(200)).name.length, CLIP_NAME_MOST);
  assert.equal(c.name, 'Wave');
});

await test('a unique name: free as wanted, else "Wave 2", "Wave 3" (any case)', () => {
  assert.equal(uniqueName([], 'Wave'), 'Wave');
  assert.equal(uniqueName(['Wave'], 'Wave'), 'Wave 2');
  assert.equal(uniqueName(['Wave', 'wave 2'], 'Wave'), 'Wave 3');
  assert.equal(uniqueName(['WAVE'], 'wave'), 'wave 2');
  assert.equal(uniqueName(['Wave', 'Wave 2'], 'Wave 2'), 'Wave 3');
  assert.equal(uniqueName(['Wave'], 'Wave 2'), 'Wave 2');
  assert.equal(uniqueName(['Clip'], '  '), 'Clip 2');
  assert.equal(uniqueName(['Run  fast'], ' Run fast '), 'Run fast 2');
});

await test('a target’s turn read back: one bone its own, a plain group its first turned bone, a chain the sum', () => {
  const turns = new Map<string, Turn>([['T1', [10, 0, 5]], ['T2', [10, 2, 5]], ['T3', [10, 0, 5]], ['Arm', [30, 0, 0]]]);
  assert.deepEqual(turnsOfTarget(turns, { bones: ['Arm'], chain: false }), [30, 0, 0]);
  assert.deepEqual(turnsOfTarget(turns, { bones: ['Hand'], chain: false }), [0, 0, 0]);
  assert.deepEqual(turnsOfTarget(turns, { bones: ['Hand', 'Arm'], chain: false }), [30, 0, 0]); // (Hand at rest: Arm's)
  assert.deepEqual(turnsOfTarget(turns, { bones: ['T1', 'T2', 'T3'], chain: true }, equal), [30, 2, 15]);
  assert.deepEqual(turnsOfTarget({ T1: [1, 2, 3], T3: [1, 1, 1] }, { bones: ['T1', 'T2', 'T3'], chain: true }), [2, 3, 4]); // (a key's record)
  assert.deepEqual(turnsOfTarget(turns, { bones: [], chain: true }), [0, 0, 0]);
  assert.deepEqual(turnsOfTarget({ toString: [9, 9, 9] } as Record<string, Turn>, { bones: ['valueOf'], chain: false }), [0, 0, 0]); // (a record's own keys only)
});

await test('a target’s turn set: every bone of a plain group the same, a chain spread and summed back, rest left out', () => {
  const turns = deepFreeze(new Map<string, Turn>([['Arm', [30, 0, 0]], ['T2', [1, 1, 1]]]));
  const group = { bones: ['F1', 'F2', 'F3'], chain: false };
  const g = setTargetTurn(turns, group, [0, 0, 40], equal);
  assert.deepEqual(Object.fromEntries(g), { Arm: [30, 0, 0], T2: [1, 1, 1], F1: [0, 0, 40], F2: [0, 0, 40], F3: [0, 0, 40] });
  const chain = { bones: ['T1', 'T2', 'T3'], chain: true };
  const c = setTargetTurn(turns, chain, [30, -9, 0], equal);
  assert.deepEqual(c.get('T1'), [10, -3, 0]);
  assert.deepEqual(c.get('T3'), [10, -3, 0]);
  assert.ok(near(turnsOfTarget(c, chain, equal), [30, -9, 0]));
  const back = setTargetTurn(c, chain, [0, 0, 0], equal);
  assert.equal(back.has('T1') || back.has('T2') || back.has('T3'), false);
  assert.deepEqual(back.get('Arm'), [30, 0, 0]);
  // (a spread that gives a bone nothing leaves it at rest)
  const firstOnly: Spread = (bones, total) => new Map([[bones[0], total]]);
  const f = setTargetTurn(turns, chain, [5, 0, 0], firstOnly);
  assert.deepEqual([f.get('T1'), f.has('T2')], [[5, 0, 0], false]);
  // (its turns are its own: changing one doesn't reach the pose it came from)
  f.get('Arm')![0] = 99;
  assert.deepEqual(turns.get('Arm'), [30, 0, 0]);
  assert.equal(turns.size, 2);
});

await test('a target back at rest; turns as a key keeps them; turns as a Map', () => {
  const turns = deepFreeze({ A: [1, 2, 3], B: [4, 5, 6] } as Record<string, Turn>);
  assert.deepEqual([...restTarget(turns, { bones: ['A'], chain: false }).keys()], ['B']);
  assert.deepEqual(turnsRecord(new Map<string, Turn>([['A', [1.006, 0, -0]], ['B', [0, 0, 0]], ['C', [0.004, 0, 0]]])), { A: [1.01, 0, 0] });
  const m = turnsMap(turns);
  m.get('A')![0] = 7;
  assert.equal(turns.A[0], 1);
  assert.ok(isRest([0, 1e-9, -1e-8]));
  assert.ok(!isRest([0, 0.01, 0]));
});

await test('hips kept (none moved: none), and mirrored (the side turned round)', () => {
  assert.equal(hipsKept(undefined), undefined);
  assert.equal(hipsKept([0, 0, 0]), undefined);
  assert.equal(hipsKept([0.00001, 0, 0]), undefined);
  assert.deepEqual(hipsKept([0.123456, -0.2, 0]), [0.1235, -0.2, 0]);
  assert.deepEqual(mirrorHips([0.1, 0.2, 0.3]), [-0.1, 0.2, 0.3]);
  assert.equal(mirrorHips(undefined), undefined);
  assert.deepEqual(mirrorHips([0, 0.2, 0]), [0, 0.2, 0]);
});

await test('started again from a pose: one key at 0 holding it (name, length, loop and markers kept)', () => {
  const c = deepFreeze(sample3());
  const d = startFromPose(c, new Map<string, Turn>([['Arm', [5, 0, 0]]]), [0, 0.05, 0]);
  assert.deepEqual(d.keys, [{ t: 0, turns: { Arm: [5, 0, 0] }, hips: [0, 0.05, 0] }]);
  assert.deepEqual([d.name, d.length, d.loop, d.markers], [c.name, c.length, c.loop, c.markers]);
  assert.deepEqual(startFromPose(c, new Map()).keys, [{ t: 0, turns: {} }]);
});

await test('started from a model’s clip: its name, length and loop; its keys sorted, held to its length, close ones made one', () => {
  const keys: BoneKey[] = [
    { t: 0.5, ease: 'linear', turns: { Leg: [20, 0, 0] } },
    { t: 0, ease: 'linear', turns: { Leg: [-20, 0, 0] } },
    { t: 0.51, ease: 'linear', turns: { Leg: [21, 0, 0] } },
    { t: 1.2, ease: 'linear', turns: { Leg: [0, 0, 0] } },
  ];
  const c = clipFromSource({ name: ' Walk ', length: 1.000001, loop: true, keys: () => keys });
  assert.equal(c.name, 'Walk');
  assert.equal(c.length, 1);
  assert.equal(c.loop, true);
  assert.deepEqual(c.keys.map((k) => k.t), [0, 0.5, 1]);
  assert.deepEqual(c.keys[1].turns, { Leg: [21, 0, 0] }); // (0.51 made one with 0.5: the later won)
  assert.deepEqual(c.keys[2].turns, {}); // (held to its length; at rest)
  assert.equal(c.keys[0].ease, 'linear');
  assert.equal(keys[0].t, 0.5); // (its keys untouched)
  const none = clipFromSource({ name: 'Idle', length: 2, loop: false, keys: () => [] });
  assert.deepEqual(none.keys, [{ t: 0, turns: {} }]);
  assert.equal(none.loop, false);
});

await test('the same clip, whatever order its turns and groups were put in; a change tells it apart', () => {
  const a = sample3();
  const b: BoneClip = { ...cloneClip(a), keys: a.keys.map((k) => ({ ...k, turns: Object.fromEntries(Object.entries(k.turns).reverse()) })), only: ['b', 'a'] };
  const a2 = { ...a, only: ['a', 'b'] };
  assert.ok(sameClip(a2, b));
  assert.ok(!sameClip(a, setLength(a, 1.5)));
  assert.ok(!sameClip(a, setEase(a, 0, 'hold')));
  assert.ok(!sameClip(a, renameClip(a, 'Other')));
  assert.ok(!sameClip(a, addMarker(a, 1, 'Hit')));
  assert.equal(clipText(a), clipText(cloneClip(a)));
});

await test('a deep copy shares nothing', () => {
  const a = sample3();
  const b = cloneClip(a);
  b.keys[0].turns.Arm[0] = 99;
  b.markers![0].name = 'X';
  assert.equal(a.keys[0].turns.Arm[0], 10);
  assert.equal(a.markers![0].name, 'Footstep');
});

await test('the key before and after a time (◀ ▶)', () => {
  const c = sample3();
  assert.equal(keyBefore(c, 1), 0);
  assert.equal(keyBefore(c, 1.5), 1);
  assert.equal(keyBefore(c, 0), -1);
  assert.equal(keyAfter(c, 1), 2);
  assert.equal(keyAfter(c, 0.5), 1);
  assert.equal(keyAfter(c, 2), -1);
  assert.equal(keyAfter(c, 0.99), 2); // (on the key at 1: the one after it)
});

await test('the clock: a loop wraps, a clip played once stops at its length', () => {
  const loop = sample3();
  const w = advance(loop, 1.9, 0.2);
  assert.equal(w.ended, false);
  assert.ok(Math.abs(w.t - 0.1) < 1e-9);
  assert.equal(advance(loop, 0.5, 0.25).t, 0.75);
  assert.equal(advance(loop, 0.5, -1).t, 0.5); // (time never goes back)
  const once = setLoop(loop, false);
  assert.deepEqual(advance(once, 1.9, 0.2), { t: 2, ended: true });
  assert.deepEqual(advance(once, 1, 0.5), { t: 1.5, ended: false });
});

await test('the markers the clock passed, round the end of a loop too', () => {
  const c = addMarker(sample3(), 0, 'Start');
  assert.deepEqual(markersPassed(c, 0.4, 0.6), ['Footstep']);
  assert.deepEqual(markersPassed(c, 0.5, 0.6), []); // (after `from`)
  assert.deepEqual(markersPassed(c, 0.4, 0.5), ['Footstep']); // (with `to`)
  assert.deepEqual(markersPassed(c, 1.4, 0.1), ['Footstep', 'Start']);
  assert.deepEqual(markersPassed(newClip('A'), 0, 2), []);
});

await test('nothing given is changed: every edit on a frozen clip', () => {
  const c = deepFreeze(sample3());
  const before = JSON.stringify(c);
  const turns = deepFreeze(new Map<string, Turn>([['Arm', [1, 2, 3]]]));
  const out = [
    setKey(c, 0.5, turns, [0, 0.1, 0], 'hold'), setKey(c, 1, turns), removeKey(c, 0), moveKey(c, 0, 1.5), setEase(c, 1, 'hold'),
    setLength(c, 0.7), setLoop(c, false), addMarker(c, 1, 'Hit'), removeMarker(c, 0), moveMarker(c, 1, 0.2), setOnly(c, ['a']),
    renameClip(c, 'B'), startFromPose(c, turns), cloneClip(c),
  ];
  setTargetTurn(turns, { bones: ['Arm', 'Leg'], chain: true }, [10, 0, 0], equal);
  restTarget(turns, { bones: ['Arm'], chain: false });
  for (const o of out) assert.notEqual(o, c);
  assert.equal(JSON.stringify(c), before);
  assert.deepEqual(turns.get('Arm'), [1, 2, 3]);
});

// ============================================================
// 2. The panel, on a stand-in page
// ============================================================
type Listener = (e: unknown) => void;
type Rect = { left: number; top: number; right: number; bottom: number; width: number; height: number };
class FakeNode {
  parent: FakeEl | null = null;
  remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } }
  get textContent(): string { return ''; }
}
class FakeText extends FakeNode {
  constructor(public text: string) { super(); }
  get textContent() { return this.text; }
}
class FakeEl extends FakeNode {
  children: FakeNode[] = [];
  attrs = new Map<string, string>();
  listeners: Record<string, Listener[]> = {};
  className = ''; value: unknown = ''; checked = false; disabled = false; hidden = false; type = ''; placeholder = ''; title = '';
  step: unknown = ''; min: unknown = ''; max: unknown = '';
  style: Record<string, unknown> = { setProperty: () => {} };
  rect: Rect = { left: 0, top: 0, right: 100, bottom: 40, width: 100, height: 40 };
  constructor(public tagName: string) { super(); }
  get classList() {
    const list = () => this.className.split(/\s+/).filter(Boolean);
    return {
      add: (...c: string[]) => { this.className = [...new Set([...list(), ...c])].join(' '); },
      remove: (...c: string[]) => { this.className = list().filter((x) => !c.includes(x)).join(' '); },
      contains: (c: string) => list().includes(c),
      toggle: (c: string, force?: boolean) => {
        const on = force ?? !list().includes(c);
        this.className = on ? [...new Set([...list(), c])].join(' ') : list().filter((x) => x !== c).join(' ');
        return on;
      },
    };
  }
  get isConnected(): boolean { let p: FakeEl | null = this; while (p) { if (p === page.body) return true; p = p.parent; } return false; }
  setAttribute(k: string, v: string) { this.attrs.set(k, String(v)); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  addEventListener(t: string, fn: Listener) { (this.listeners[t] ??= []).push(fn); }
  removeEventListener() { /* not needed */ }
  appendChild(n: FakeNode) { n.remove(); n.parent = this; this.children.push(n); return n; }
  append(...ns: (FakeNode | string)[]) { for (const n of ns) this.appendChild(typeof n === 'string' ? new FakeText(n) : n); }
  replaceChildren(...ns: (FakeNode | string)[]) { for (const c of this.children) c.parent = null; this.children = []; this.append(...ns); }
  get textContent(): string { return this.children.map((c) => c.textContent).join(''); }
  set textContent(v: string) { this.replaceChildren(new FakeText(v)); }
  getBoundingClientRect() { return this.rect; }
  setPointerCapture() { /* nothing */ }
  all(): FakeEl[] { return [this, ...this.children.flatMap((c) => (c instanceof FakeEl ? c.all() : []))]; }
  fire(t: string, extra: Record<string, unknown> = {}) { for (const fn of this.listeners[t] ?? []) fn({ target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...extra }); }
}
const page = { body: new FakeEl('body'), createElement: (t: string) => new FakeEl(t), createTextNode: (t: string) => new FakeText(t), activeElement: null };
const g = globalThis as Record<string, unknown>;
g.document = page;
g.Node = FakeNode;
g.HTMLElement = FakeEl;
g.window = { innerWidth: 430, innerHeight: 932, devicePixelRatio: 2, addEventListener: () => {} };
let frames: [number, (t: number) => void][] = [];
let frameId = 0;
g.requestAnimationFrame = (f: (t: number) => void) => { frames.push([++frameId, f]); return frameId; };
g.cancelAnimationFrame = (id: number) => { frames = frames.filter(([i]) => i !== id); };
/** Run the frames asked for, at this time (ms). */
const runFrames = (at: number) => { const q = frames; frames = []; for (const [, f] of q) f(at); };
const kept = new Map<string, string>();
g.localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, String(v)); }, removeItem: (k: string) => { kept.delete(k); } };
let answer = true;
const asked: string[] = [];
g.confirm = (q: string) => { asked.push(q); return answer; };

const { mountAnimator, TURN_STEP } = await import('../src/editor/animatorPanel.ts');
type Hooks = import('../src/editor/animatorPanel.ts').AnimatorHooks;
type Target = import('../src/editor/animatorPanel.ts').AnimatorTarget;

/** A plain sampler for the stand-in: straight between keys (a hold key holds), no wrap; a bone missing from a key is at rest. */
function sampleSimple(clip: BoneClip, t: number) {
  const ks = clip.keys;
  if (!ks.length) return { turns: new Map<string, Turn>() };
  let a = ks[0], b = ks[0];
  for (let i = 0; i < ks.length; i++) { if (ks[i].t <= t + 1e-9) { a = ks[i]; b = ks[i + 1] ?? ks[i]; } }
  const f = b === a || a.ease === 'hold' ? 0 : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
  const turns = new Map<string, Turn>();
  for (const bone of new Set([...Object.keys(a.turns), ...Object.keys(b.turns)])) {
    const x = a.turns[bone] ?? [0, 0, 0], y = b.turns[bone] ?? [0, 0, 0];
    const v: Turn = [x[0] + (y[0] - x[0]) * f, x[1] + (y[1] - x[1]) * f, x[2] + (y[2] - x[2]) * f];
    if (!isRest(v)) turns.set(bone, v);
  }
  const ha = a.hips ?? [0, 0, 0], hb = b.hips ?? [0, 0, 0];
  const hips: Hips = [ha[0] + (hb[0] - ha[0]) * f, ha[1] + (hb[1] - ha[1]) * f, ha[2] + (hb[2] - ha[2]) * f];
  return { turns, hips: isRest(hips) ? undefined : hips };
}

/** The stand-in bone editor: a pose on show, a pick, a book's clips, poses and groups, a model's own Walk. */
function standIn() {
  const s = {
    shown: { turns: new Map<string, Turn>(), hips: undefined as Hips | undefined },
    target: null as Target | null,
    clips: [] as BoneClip[],
    poses: [] as BonePose[],
    groups: [{ id: 'arms', name: 'Arms', bones: ['ArmL', 'ArmR'] }, { id: 'tail', name: 'Tail', bones: ['T1', 'T2', 'T3'], chain: true }] as BoneGroup[],
    playing: [] as boolean[],
    shows: 0,
  };
  const walk: BoneKey[] = [{ t: 0, ease: 'linear', turns: { LegL: [20, 0, 0] } }, { t: 0.5, ease: 'linear', turns: { LegL: [-20, 0, 0] } }, { t: 1, ease: 'linear', turns: { LegL: [20, 0, 0] } }];
  const swap = (b: string) => (b.endsWith('L') ? `${b.slice(0, -1)}R` : b.endsWith('R') ? `${b.slice(0, -1)}L` : b);
  const hooks: Hooks = {
    target: () => s.target,
    pose: () => ({ turns: turnsMap(s.shown.turns), hips: s.shown.hips ? [...s.shown.hips] as Hips : undefined }),
    show: (turns, hips) => { s.shown = { turns: turnsMap(turns), hips: hips ? [...hips] as Hips : undefined }; s.shows++; },
    sample: (clip, t) => sampleSimple(clip, t),
    mirror: (turns) => new Map([...turns].map(([b, t]) => [swap(b), [t[0], -t[1] || 0, -t[2] || 0] as Turn])),
    // (the knee bends one way only, to 90°)
    clamp: (turns) => new Map([...turns].map(([b, t]) => [b, b === 'Knee' ? [Math.min(90, Math.max(0, t[0])), t[1], t[2]] as Turn : [...t] as Turn])),
    spread: equal,
    sources: () => [{ name: 'Walk', length: 1, loop: true, keys: () => walk }],
    clips: () => s.clips,
    saveClip: (c) => { s.clips = [...s.clips.filter((x) => x.name !== c.name), c]; },
    removeClip: (name) => { s.clips = s.clips.filter((x) => x.name !== name); },
    poses: () => s.poses,
    savePose: (p) => { s.poses = [...s.poses.filter((x) => x.name !== p.name), p]; },
    removePose: (name) => { s.poses = s.poses.filter((x) => x.name !== name); },
    groups: () => s.groups,
    playing: (on) => { s.playing.push(on); },
  };
  return { s, hooks };
}

/** Mount the panel on a fresh stand-in, its timeline's lane 300 px wide from x = 14. */
function mount() {
  const slot = new FakeEl('div');
  page.body.replaceChildren(slot);
  const { s, hooks } = standIn();
  const panel = mountAnimator(slot as unknown as HTMLElement, hooks);
  const all = () => slot.all();
  const role = (r: string) => { const el = all().find((e) => e.getAttribute('data-role') === r); assert.ok(el, `no [data-role="${r}"]`); return el; };
  const roles = (r: string) => all().filter((e) => e.getAttribute('data-role') === r);
  const lane = all().find((e) => e.className === 'an-lane')!;
  lane.rect = { left: 14, top: 100, right: 314, bottom: 158, width: 300, height: 58 };
  role('anim-track').rect = { left: 0, top: 100, right: 328, bottom: 158, width: 328, height: 58 };
  const click = (r: string, i = 0) => { const el = roles(r)[i]; assert.ok(el, `no [data-role="${r}"] #${i}`); assert.ok(!el.disabled, `[data-role="${r}"] is disabled`); el.fire('click'); };
  const input = (r: string, v: string | number, kind = 'input') => { const el = role(r); el.value = String(v); el.fire(kind); };
  const pick = (t: Target | null) => { s.target = t; panel.refresh(); };
  /** One finger on the timeline: down at a time (s, on a 2 s clip unless said) and up, optionally dragged to another. */
  const touch = (t: number, to?: number, y = 140, len = 2) => {
    const tr = role('anim-track'), x = (v: number) => 14 + (v / len) * 300;
    tr.fire('pointerdown', { clientX: x(t), clientY: y, pointerId: 1 });
    if (to !== undefined) { tr.fire('pointermove', { clientX: x((t + to) / 2), clientY: y, pointerId: 1 }); tr.fire('pointermove', { clientX: x(to), clientY: y, pointerId: 1 }); }
    tr.fire('pointerup', { clientX: x(to ?? t), clientY: y, pointerId: 1 });
  };
  const text = (r: string) => role(r).textContent;
  return { slot, s, hooks, panel, role, roles, click, input, pick, touch, text };
}
const arm: Target = { kind: 'bone', label: 'Left arm', bones: ['ArmL'], chain: false };
const knee: Target = { kind: 'bone', label: 'Knee', bones: ['Knee'], chain: false };
const tail: Target = { kind: 'group', label: 'Tail', bones: ['T1', 'T2', 'T3'], chain: true };
const arms: Target = { kind: 'group', label: 'Arms', bones: ['ArmL', 'ArmR'], chain: false };
const reset = () => { answer = true; asked.length = 0; frames = []; };

await test('panel: mounted in its slot; TURN and TIMELINE open, the rest folded; every control has a data-role', () => {
  reset();
  const p = mount();
  assert.equal(p.slot.children.length, 1);
  assert.equal(p.role('animator').tagName, 'div');
  const open = p.slot.all().filter((e) => e.tagName === 'section' && e.classList.contains('open')).map((e) => e.attrs.get('data-sec'));
  assert.deepEqual(open, ['turn', 'timeline']);
  const controls = p.slot.all().filter((e) => e.tagName === 'button' || e.tagName === 'input');
  assert.ok(controls.length > 40);
  assert.deepEqual(controls.filter((e) => !e.getAttribute('data-role')).map((e) => e.textContent), []);
  assert.equal(p.text('anim-state'), 'new');
  assert.equal(p.role('anim-clip-name').value, 'Clip');
  assert.match(p.text('anim-target'), /Pick a bone/);
  assert.equal(p.role('anim-turn-x').disabled, true);
  // a section folds and is kept folded on this device
  p.click('anim-fold-turn');
  assert.equal(p.slot.all().find((e) => e.attrs.get('data-sec') === 'turn')!.classList.contains('open'), false);
  assert.match(kept.get('pocketforge-folds') ?? '', /"animator:turn":false/);
  p.click('anim-fold-turn');
  p.panel.dispose();
});

await test('panel: TURN -- a slider turns the picked bone at once, − and + by 5°, its number typed; held to its limits', () => {
  reset();
  const p = mount();
  p.pick(arm);
  assert.match(p.text('anim-target'), /🦴 Left arm/);
  assert.equal(p.role('anim-turn-x').disabled, false);
  p.input('anim-turn-x', 30);
  assert.deepEqual(p.s.shown.turns.get('ArmL'), [30, 0, 0]);
  p.click('anim-turn-y-plus');
  assert.equal(TURN_STEP, 5);
  assert.deepEqual(p.s.shown.turns.get('ArmL'), [30, 5, 0]);
  p.click('anim-turn-z-minus');
  p.click('anim-turn-z-minus');
  assert.deepEqual(p.s.shown.turns.get('ArmL'), [30, 5, -10]);
  p.input('anim-turn-x-num', '-45.5', 'change');
  assert.deepEqual(p.s.shown.turns.get('ArmL'), [-45.5, 5, -10]);
  assert.equal(p.role('anim-turn-x-num').value, '-45.5');
  p.input('anim-turn-x-num', 'abc', 'change');
  assert.deepEqual(p.s.shown.turns.get('ArmL'), [-45.5, 5, -10]);
  assert.equal(p.role('anim-turn-x-num').value, '-45.5'); // (put back)
  // one bone's turn goes round: 180 + 5 is -175
  p.input('anim-turn-y', 180);
  p.click('anim-turn-y-plus');
  assert.equal(p.s.shown.turns.get('ArmL')![1], -175);
  // the knee is held to 0..90 by the book's limits: its slider shows where it was held
  p.pick(knee);
  p.input('anim-turn-x', 150);
  assert.deepEqual(p.s.shown.turns.get('Knee'), [90, 0, 0]);
  assert.equal(p.role('anim-turn-x').value, '90');
  assert.deepEqual(p.s.shown.turns.get('ArmL')![0], -45.5); // (the arm as it was)
  assert.match(p.text('anim-key-note'), /isn’t in this key yet/); // (on the key at 0, not in it)
  assert.match(p.role('anim-key-add').className, /due/);
  p.panel.dispose();
});

await test('panel: TURN -- a group turns every bone; a chain shares its turn and its slider reads the sum', () => {
  reset();
  const p = mount();
  p.pick(arms);
  assert.match(p.text('anim-target'), /🧩 Arms/);
  p.input('anim-turn-z', 40);
  assert.deepEqual([p.s.shown.turns.get('ArmL'), p.s.shown.turns.get('ArmR')], [[0, 0, 40], [0, 0, 40]]);
  p.pick(tail);
  assert.match(p.text('anim-target'), /🪢 Tail/);
  assert.match(p.slot.textContent, /A chain of 3: the turn is shared along it/);
  p.input('anim-turn-y', 45);
  assert.deepEqual([p.s.shown.turns.get('T1'), p.s.shown.turns.get('T3')], [[0, 15, 0], [0, 15, 0]]);
  assert.equal(p.role('anim-turn-y').value, '45');
  p.click('anim-turn-y-plus');
  assert.deepEqual(p.s.shown.turns.get('T2'), [0, 50 / 3, 0]);
  assert.equal(p.role('anim-turn-y-num').value, '50');
  // a chain's slider is its whole curl: held to ±180, not wrapped
  p.input('anim-turn-y-num', '300', 'change');
  assert.equal(p.role('anim-turn-y-num').value, '180');
  // Reset: the tail back to rest, the arms kept; Reset all: everything
  p.click('anim-turn-reset');
  assert.equal(p.s.shown.turns.has('T1'), false);
  assert.ok(p.s.shown.turns.has('ArmL'));
  p.click('anim-turn-reset-all');
  assert.equal(p.s.shown.turns.size, 0);
  p.panel.dispose();
});

await test('panel: HIPS -- up, forward and side in % of the height; reset', () => {
  reset();
  const p = mount();
  p.input('anim-hips-up', 12.5);
  assert.deepEqual(p.s.shown.hips, [0, 0.125, 0]);
  p.click('anim-hips-forward-plus');
  assert.deepEqual(p.s.shown.hips, [0, 0.125, 0.01]);
  p.input('anim-hips-side-num', '-80', 'change');
  assert.deepEqual(p.s.shown.hips, [-0.5, 0.125, 0.01]); // (held to half the height)
  assert.equal(p.role('anim-hips-side-num').value, '-50');
  assert.equal(p.text('anim-sum-hips'), 'moved');
  p.click('anim-hips-reset');
  assert.equal(p.s.shown.hips, undefined);
  p.panel.dispose();
});

await test('panel: TIMELINE -- ＋ Key keeps the pose on show at the playhead; ✓ Update key; − Key (never the last)', () => {
  reset();
  const p = mount();
  p.pick(arm);
  p.input('anim-turn-x', 20);
  assert.equal(p.text('anim-key-add'), '✓ Update key'); // (on the key at 0)
  p.click('anim-key-add');
  assert.equal(p.text('anim-state'), '● not saved');
  assert.doesNotMatch(p.role('anim-key-add').className, /due/);
  // the scrubber to 1 s: the clip's pose shown there (one key: held)
  p.touch(1);
  assert.match(p.text('anim-time'), /^1\.00 s \/ 2\.00 s/);
  assert.equal(p.text('anim-key-add'), '＋ Key');
  assert.equal(p.role('anim-key-remove').disabled, true);
  p.input('anim-turn-x', 80);
  p.input('anim-hips-up', 10);
  p.click('anim-key-add');
  assert.equal(p.roles('anim-key-tick').length, 2);
  assert.match(p.text('anim-key-note'), /2 keys · on key 2 \(1\.00 s\)/);
  // halfway, the stand-in sampler's straight line: 50°
  p.touch(0.5);
  assert.deepEqual(p.s.shown.turns.get('ArmL'), [50, 0, 0]);
  assert.match(p.text('anim-key-note'), /between keys/);
  // − Key at 1 s, then the last one is refused
  p.touch(1);
  p.click('anim-key-remove');
  assert.equal(p.roles('anim-key-tick').length, 1);
  p.touch(0);
  p.click('anim-key-remove');
  assert.equal(p.roles('anim-key-tick').length, 1);
  p.panel.dispose();
});

await test('panel: TIMELINE -- a ◆ tapped goes to its key, dragged moves it (asking before it takes another’s place); ⏮ ⏭', () => {
  reset();
  const p = mount();
  p.pick(arm);
  for (const [t, deg] of [[0.5, 10], [1, 30], [1.5, 60]] as const) { p.touch(t); p.input('anim-turn-x', deg); p.click('anim-key-add'); }
  assert.equal(p.roles('anim-key-tick').length, 4);
  // a tap a few px off the ◆ at 1 s goes to it exactly
  p.touch(1.04);
  assert.match(p.text('anim-time'), /^1\.00 s/);
  assert.deepEqual(p.s.shown.turns.get('ArmL'), [30, 0, 0]);
  // dragged from 1 s to 1.2 s: moved
  p.touch(1, 1.2);
  p.click('anim-save'); // (the draft read by saving it)
  assert.deepEqual(p.s.clips[0].keys.map((k) => k.t), [0, 0.5, 1.2, 1.5]);
  assert.match(p.text('anim-time'), /^1\.20 s/);
  // dragged onto the key at 1.5 s: asked, refused -- nothing moved
  answer = false;
  p.touch(1.2, 1.5);
  assert.match(asked.at(-1) ?? '', /in place of the key at 1\.50 s/);
  assert.equal(p.roles('anim-key-tick').length, 4);
  // ...and yes: the moved key takes its place
  answer = true;
  p.touch(1.2, 1.5);
  assert.equal(p.roles('anim-key-tick').length, 3);
  p.click('anim-save');
  assert.deepEqual(p.s.clips[0].keys.map((k) => [k.t, k.turns.ArmL?.[0]]), [[0, undefined], [0.5, 10], [1.5, 30]]);
  // ⏮ ⏭ step from key to key, and to the ends
  p.click('anim-key-prev');
  assert.match(p.text('anim-time'), /^0\.50 s/);
  p.click('anim-key-prev');
  p.click('anim-key-prev');
  assert.match(p.text('anim-time'), /^0\.00 s/);
  p.click('anim-key-next'); p.click('anim-key-next'); p.click('anim-key-next');
  assert.match(p.text('anim-time'), /^2\.00 s/);
  p.panel.dispose();
});

await test('panel: TIMELINE -- the key’s ease, the length (asking before keys go), loop or once', () => {
  reset();
  const p = mount();
  p.pick(arm);
  p.touch(1.5); p.input('anim-turn-x', 40); p.click('anim-key-add');
  p.touch(0);
  assert.match(p.role('anim-ease-smooth').className, /\bon\b/); // (a key with none reads Smooth)
  p.click('anim-ease-hold');
  assert.match(p.role('anim-ease-hold').className, /\bon\b/);
  p.touch(0.7);
  assert.equal(p.role('anim-ease-hold').disabled, true); // (between keys: no ease to set)
  // shorter than 1.5 s: asked first; refused, kept
  answer = false;
  p.input('anim-length', '1', 'change');
  assert.match(asked.at(-1) ?? '', /1 key after it is taken out/);
  assert.equal(p.role('anim-length').value, '2');
  answer = true;
  p.input('anim-length', '1', 'change');
  assert.equal(p.roles('anim-key-tick').length, 1);
  assert.match(p.text('anim-time'), /\/ 1\.00 s/);
  p.input('anim-length', '0.01', 'change');
  assert.equal(p.role('anim-length').value, '0.1');
  p.input('anim-length', 'x', 'change');
  assert.equal(p.role('anim-length').value, '0.1');
  assert.match(p.role('anim-loop').className, /\bon\b/);
  p.click('anim-once');
  assert.match(p.role('anim-once').className, /\bon\b/);
  assert.match(p.text('anim-sum-timeline'), /once/);
  p.click('anim-save');
  assert.equal(p.s.clips[0].loop, false);
  assert.equal(p.s.clips[0].keys[0].ease, 'hold');
  p.panel.dispose();
});

await test('panel: ▶ Play runs its own frames, showing the clip; a marker passed shows; ⏹ Stop; a clip played once ends by itself', () => {
  reset();
  const p = mount();
  p.pick(arm);
  p.touch(1); p.input('anim-turn-x', 90); p.click('anim-key-add');
  p.touch(0.5); p.click('anim-marker-add');
  p.touch(0);
  p.click('anim-play');
  assert.deepEqual(p.s.playing, [true]);
  assert.equal(p.text('anim-play'), '⏹ Stop');
  runFrames(1000);          // (the first frame starts the clock)
  runFrames(1100);          // 0.1 s
  assert.deepEqual(p.s.shown.turns.get('ArmL')!.map((v) => Math.round(v)), [9, 0, 0]);
  runFrames(1200); runFrames(1300); runFrames(1400); runFrames(1500); runFrames(1600); // 0.6 s: past the marker at 0.5
  assert.match(p.text('anim-time'), /^0\.60 s \/ 2\.00 s · 🔔 Footstep/);
  runFrames(5000);          // (a stall: one step of 0.1 s at the most)
  assert.match(p.text('anim-time'), /^0\.70 s/);
  p.input('anim-turn-x', 10); // (an edit stops playing)
  assert.deepEqual(p.s.playing, [true, false]);
  assert.equal(p.text('anim-play'), '▶ Play');
  assert.equal(frames.length, 0); // (its frame asked for is let go)
  // once: plays to its end and stops there, holding its last pose
  p.click('anim-once');
  p.touch(1.9);
  p.click('anim-play');
  runFrames(0); runFrames(100); runFrames(200);
  assert.deepEqual(p.s.playing, [true, false, true, false]);
  assert.match(p.text('anim-time'), /^2\.00 s/);
  // played again from its end: from the start
  p.click('anim-play');
  runFrames(300); runFrames(350);
  assert.match(p.text('anim-time'), /^0\.05 s/);
  p.click('anim-play');
  assert.equal(p.s.playing.at(-1), false);
  p.panel.dispose();
});

await test('panel: MARKERS -- added at the playhead (Footstep, or its name), tapped to go there, dragged on the timeline, ✕', () => {
  reset();
  const p = mount();
  p.touch(0.5);
  p.click('anim-marker-add');
  p.input('anim-marker-name', '  Hit ', 'input');
  p.touch(1.5);
  p.click('anim-marker-add');
  assert.deepEqual(p.roles('anim-marker').map((e) => e.textContent), ['🔔 Footstep · 0.50 s', '🔔 Hit · 1.50 s']);
  assert.equal(p.roles('anim-marker-flag').length, 2);
  assert.equal(p.text('anim-sum-markers'), '2');
  p.click('anim-marker', 0);
  assert.match(p.text('anim-time'), /^0\.50 s/);
  // its 🔔 dragged in the strip at the top: moved (a ◆ under it is left alone)
  p.touch(0.5, 0.8, 108);
  assert.deepEqual(p.roles('anim-marker').map((e) => e.textContent), ['🔔 Footstep · 0.80 s', '🔔 Hit · 1.50 s']);
  p.click('anim-marker-remove', 1);
  assert.deepEqual(p.roles('anim-marker').map((e) => e.textContent), ['🔔 Footstep · 0.80 s']);
  p.click('anim-save');
  assert.deepEqual(p.s.clips[0].markers, [{ t: 0.8, name: 'Footstep' }]);
  p.panel.dispose();
});

await test('panel: UPPER BODY ONLY -- groups picked keep the clip to them; Whole body; one that is not a group shown', () => {
  reset();
  const p = mount();
  assert.match(p.role('anim-only-all').className, /\bon\b/);
  assert.equal(p.text('anim-sum-only'), 'whole body');
  p.click('anim-only', 0);
  p.click('anim-only', 1);
  assert.match(p.text('anim-sum-only'), /kept to 2/);
  p.click('anim-save');
  assert.deepEqual(p.s.clips[0].only, ['arms', 'tail']);
  p.click('anim-only', 0);
  p.click('anim-save');
  assert.deepEqual(p.s.clips[0].only, ['tail']);
  // the tail group deleted in the bone editor: still shown, to take out
  p.s.groups = p.s.groups.filter((x) => x.id !== 'tail');
  p.panel.refresh();
  assert.equal(p.roles('anim-only-other').length, 1);
  p.click('anim-only-other');
  p.click('anim-save');
  assert.equal(p.s.clips[0].only, undefined);
  p.s.groups = [];
  p.panel.refresh();
  assert.match(p.slot.textContent, /No groups yet/);
  p.panel.dispose();
});

await test('panel: START FROM -- the rest pose, the pose on show, a clip the model plays (asking before keys are replaced)', () => {
  reset();
  const p = mount();
  p.pick(arm);
  p.input('anim-turn-x', 25);
  p.click('anim-start-pose'); // (a new clip: nothing to lose, nothing asked)
  assert.equal(asked.length, 0);
  p.click('anim-save');
  assert.deepEqual(p.s.clips[0].keys, [{ t: 0, turns: { ArmL: [25, 0, 0] } }]);
  p.touch(1); p.click('anim-key-add');
  answer = false;
  p.click('anim-start-rest');
  assert.match(asked.at(-1) ?? '', /again from the rest pose/);
  assert.equal(p.roles('anim-key-tick').length, 2);
  answer = true;
  p.click('anim-start-rest');
  assert.equal(p.roles('anim-key-tick').length, 1);
  assert.equal(p.s.shown.turns.size, 0);
  // the model's own Walk: its keys, its name and length; not saved until 💾
  p.click('anim-start-source');
  assert.match(asked.at(-1) ?? '', /start from Walk/);
  assert.equal(p.role('anim-clip-name').value, 'Walk');
  assert.equal(p.roles('anim-key-tick').length, 3);
  assert.match(p.text('anim-time'), /\/ 1\.00 s/);
  assert.equal(p.text('anim-state'), '● not saved');
  assert.deepEqual(p.s.shown.turns.get('LegL'), [20, 0, 0]);
  p.click('anim-save');
  assert.deepEqual(p.s.clips.map((c) => c.name), ['Clip', 'Walk']);
  assert.equal(p.text('anim-state'), '✓ saved');
  p.panel.dispose();
});

await test('panel: CLIP -- saved (asking before replacing another of its name), a deep copy; loaded, deleted, a new one', () => {
  reset();
  const p = mount();
  p.pick(arm);
  p.input('anim-clip-name', '  Wave ');
  p.role('anim-clip-name').fire('change');
  assert.equal(p.role('anim-clip-name').value, 'Wave');
  p.input('anim-turn-x', 30); p.click('anim-key-add');
  p.click('anim-save');
  assert.equal(asked.length, 0);
  assert.equal(p.text('anim-state'), '✓ saved');
  assert.deepEqual(p.roles('anim-clip-load').map((e) => e.textContent), ['🎬 Wave · 2.00 s']);
  // the saved clip is its own: a later edit doesn't reach it
  p.input('anim-turn-x', 60); p.click('anim-key-add');
  assert.deepEqual(p.s.clips[0].keys[0].turns.ArmL, [30, 0, 0]);
  assert.equal(p.text('anim-state'), '● not saved');
  p.click('anim-save'); // (saved over the one it came from: not asked)
  assert.equal(asked.length, 0);
  assert.deepEqual(p.s.clips[0].keys[0].turns.ArmL, [60, 0, 0]);
  // a new clip, named like the saved one: asked before replacing it
  p.click('anim-clip-new');
  assert.equal(p.role('anim-clip-name').value, 'Clip');
  assert.equal(p.text('anim-state'), 'new');
  p.input('anim-clip-name', 'Wave');
  answer = false;
  p.click('anim-save');
  assert.match(asked.at(-1) ?? '', /A clip named “Wave” is kept already/);
  assert.deepEqual(p.s.clips[0].keys[0].turns.ArmL, [60, 0, 0]);
  // loading Wave with work not saved: asked first
  p.input('anim-turn-x', 5); p.click('anim-key-add');
  assert.equal(p.panel.unsaved(), true);
  p.click('anim-clip-load');
  assert.match(asked.at(-1) ?? '', /unsaved and open “Wave”/);
  assert.equal(p.text('anim-state'), '● not saved'); // (refused: the draft as it was)
  answer = true;
  p.click('anim-clip-load');
  assert.equal(p.text('anim-state'), '✓ saved');
  assert.equal(p.panel.unsaved(), false);
  assert.deepEqual(p.s.shown.turns.get('ArmL'), [60, 0, 0]);
  assert.match(p.role('anim-clip-load').className, /\bon\b/);
  // deleted: asked; the draft stays, not saved now
  p.click('anim-clip-remove');
  assert.match(asked.at(-1) ?? '', /Delete the clip “Wave”/);
  assert.deepEqual(p.s.clips, []);
  assert.equal(p.text('anim-state'), '● not saved');
  assert.match(p.slot.textContent, /No clips saved for this skeleton yet/);
  p.panel.dispose();
});

await test('panel: POSES -- kept (Pose, Pose 2…), tapped onto the model, deleted', () => {
  reset();
  const p = mount();
  p.pick(arm);
  assert.equal(p.role('anim-pose-name').value, 'Pose');
  p.input('anim-turn-x', 45);
  p.input('anim-hips-up', 5);
  p.click('anim-pose-save');
  assert.deepEqual(p.s.poses, [{ name: 'Pose', turns: { ArmL: [45, 0, 0] }, hips: [0, 0.05, 0] }]);
  assert.equal(p.role('anim-pose-name').value, 'Pose 2');
  p.click('anim-turn-reset-all');
  p.click('anim-pose');
  assert.deepEqual(p.s.shown.turns.get('ArmL'), [45, 0, 0]);
  assert.deepEqual(p.s.shown.hips, [0, 0.05, 0]);
  assert.match(p.text('anim-key-note'), /＋ Key keeps it|Update key keeps it/);
  // a name kept already: asked before it is replaced
  p.input('anim-pose-name', 'Pose');
  answer = false;
  p.click('anim-pose-save');
  assert.match(asked.at(-1) ?? '', /A pose named “Pose”/);
  answer = true;
  p.click('anim-pose-remove');
  assert.deepEqual(p.s.poses, []);
  p.panel.dispose();
});

await test('panel: 📋 Copy and 📥 Paste a pose (held to the limits), ⇋ Mirror (left for right, the hips’ side too)', () => {
  reset();
  const p = mount();
  p.pick(arm);
  p.input('anim-turn-x', 30);
  p.input('anim-turn-y', 10);
  p.input('anim-hips-side', 10);
  p.click('anim-mirror');
  assert.deepEqual(Object.fromEntries(p.s.shown.turns), { ArmR: [30, -10, 0] });
  assert.deepEqual(p.s.shown.hips, [-0.1, 0, 0]);
  p.click('anim-pose-copy');
  assert.equal(p.role('anim-pose-paste').disabled, false);
  p.click('anim-turn-reset-all');
  p.click('anim-pose-paste');
  assert.deepEqual(Object.fromEntries(p.s.shown.turns), { ArmR: [30, -10, 0] });
  p.panel.dispose();
  // (a pose copied is still there on the next model opened)
  const q = mount();
  assert.equal(q.role('anim-pose-paste').disabled, false);
  q.panel.dispose();
});

await test('panel: refresh after the rings turned a bone -- the sliders read it, and ＋ Key is due', () => {
  reset();
  const p = mount();
  p.pick(arm);
  p.click('anim-key-add');
  assert.doesNotMatch(p.role('anim-key-add').className, /due/);
  p.panel.refresh(); // (nothing changed: not due)
  assert.doesNotMatch(p.role('anim-key-add').className, /due/);
  p.s.shown = { turns: new Map<string, Turn>([['ArmL', [0, 0, 33]]]), hips: undefined };
  p.panel.refresh();
  assert.equal(p.role('anim-turn-z').value, '33');
  assert.match(p.role('anim-key-add').className, /due/);
  p.pick(null);
  assert.match(p.text('anim-target'), /Pick a bone/);
  assert.equal(p.text('anim-sum-turn'), 'nothing picked');
  p.panel.dispose();
});

await test('panel: opened on a model already posed (the rings, before), ＋ Key is due at once', () => {
  reset();
  const slot = new FakeEl('div');
  page.body.replaceChildren(slot);
  const { s, hooks } = standIn();
  s.shown = { turns: new Map<string, Turn>([['Head', [0, 15, 0]]]), hips: undefined };
  const panel = mountAnimator(slot as unknown as HTMLElement, hooks);
  const add = slot.all().find((e) => e.getAttribute('data-role') === 'anim-key-add')!;
  assert.match(add.className, /due/);
  assert.equal(s.shows, 0); // (the panel never changed the pose it opened on)
  add.fire('click');
  assert.doesNotMatch(add.className, /due/);
  panel.dispose();
  // ...and opened on the rest pose: nothing due
  const p = mount();
  assert.doesNotMatch(p.role('anim-key-add').className, /due/);
  p.panel.dispose();
});

await test('panel: dispose stops playing and takes the panel off the page', () => {
  reset();
  const p = mount();
  p.click('anim-play');
  assert.deepEqual(p.s.playing, [true]);
  p.panel.dispose();
  assert.deepEqual(p.s.playing, [true, false]);
  assert.equal(p.slot.children.length, 0);
  const shows = p.s.shows;
  runFrames(100); runFrames(200);
  assert.equal(p.s.shows, shows); // (no frame of it shows anything after)
  p.panel.dispose(); // (twice: nothing)
  p.panel.refresh();
  assert.deepEqual(p.s.playing, [true, false]);
});

console.log(failures.join('\n'));
console.log(`✂️ clip edits: ${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
