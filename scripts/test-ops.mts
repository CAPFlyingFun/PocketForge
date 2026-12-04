// scripts/test-ops.mts
// ------------------------------------------------------------
// 🧾 Tests for the operations layer (src/ops), without a browser:
//   npx tsx scripts/test-ops.mts
//
//  1. EVERY CHANGE does what it says, says it in words, and is marked small or big.
//  2. REFUSED: what doesn't exist, what can't be (an unknown block, a box it hasn't, a bad name, a bad value).
//  3. ALL OR NOTHING: a list with one change refused leaves the project exactly as it was; a list that's fine does
//     exactly what the try said, with the very ids the try gave.
//  4. ONE AFTER ANOTHER: a change uses what an earlier one in the same list made (a node, its event, a block in it).
//  5. REPEAT-SAFE: the "ensure" changes done twice make things once.
//  6. REVIEW: big or many changes are looked at first; small clear ones aren't.
//  7. THE TUTORIALS' WAYS: a node made but not named yet (Object1) is named; an empty event of that kind is set, not
//     doubled; a block matched by its boxes.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import type { Project } from '../src/types.ts';
import { OP_KINDS, applyOps, checkOps, findEvent, findNode, needsReview, renameReferences, type Op } from '../src/ops/index.ts';
import { roomsOf } from '../src/rooms.ts';
import { deleteBlock } from '../src/blocks.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 5).join('\n   ') ?? err}`); }
}

/** A small game: a Ship (with an event and a block), a Rock, a room with a Ship in it. */
function game(): Project {
  return {
    format: 'pocketforge', version: 1, name: 'ops test', assets: [],
    settings: { width: 800, height: 600, background: '#000000', showScore: true },
    objects: [
      { id: 'o-ship', name: 'Ship', sprite: { shape: 'emoji', emoji: '🚀', color: '#fff', w: 40, h: 40 }, events: [{ type: 'step', actions: [{ block: 'moveBy', args: { dx: 1, dy: 0 } }] }], vars: [{ name: 'hp', value: 3 }], behaviours: [{ id: 'wander', settings: {} }] },
      { id: 'o-rock', name: 'Rock', sprite: { shape: 'circle', color: '#888', w: 50, h: 50 }, events: [] },
    ],
    rooms: [{ id: 'r1', name: 'Room 1', scene: [{ id: 'c1', objectId: 'o-ship', name: 'Ship1', x: 100, y: 100 }] }],
    globals: [{ name: 'level', value: 1 }],
  } as Project;
}
/** Ids made in order: a, b, c… (so a test knows them). */
const counter = () => { let n = 0; return () => `id${n++}`; };
const json = (p: Project) => JSON.stringify(p);

// ------------------------------------------------------------
// 1. EVERY CHANGE
// ------------------------------------------------------------
const CASES: { op: Op; then: (p: Project) => void; size: 'small' | 'big' }[] = [
  { op: { op: 'node.ensure', name: 'Ball', look: { emoji: '⚽', w: 30 } }, size: 'big', then: (p) => { const o = findNode(p, { name: 'ball' })!; assert.equal(o.sprite.emoji, '⚽'); assert.equal(o.sprite.w, 30); assert.equal(o.sprite.h, 40); } },
  { op: { op: 'node.ensure', name: 'ship', look: { color: '#ff0000' } }, size: 'small', then: (p) => { assert.equal(p.objects.length, 2); assert.equal(findNode(p, { name: 'Ship' })!.sprite.color, '#ff0000'); } },
  { op: { op: 'node.create', name: 'Coin', look: { shape: 'circle' } }, size: 'big', then: (p) => assert.equal(findNode(p, { name: 'Coin' })!.sprite.shape, 'circle') },
  { op: { op: 'node.copy', from: { name: 'Ship' }, name: 'Ship2' }, size: 'big', then: (p) => { const o = findNode(p, { name: 'Ship2' })!; assert.notEqual(o.id, 'o-ship'); assert.equal(o.events.length, 1); assert.equal(o.vars![0].name, 'hp'); } },
  { op: { op: 'node.rename', node: { name: 'Rock' }, to: 'Boulder' }, size: 'big', then: (p) => { assert.ok(findNode(p, { name: 'Boulder' })); assert.equal(findNode(p, { name: 'Rock' }), null); } },
  { op: { op: 'node.delete', node: { name: 'Ship' } }, size: 'big', then: (p) => { assert.equal(findNode(p, { name: 'Ship' }), null); assert.equal(roomsOf(p)[0].scene.length, 0, 'its copies too'); } },
  { op: { op: 'node.look', node: { id: 'o-rock' }, look: { w: 80, h: 60 } }, size: 'small', then: (p) => assert.deepEqual([p.objects[1].sprite.w, p.objects[1].sprite.h], [80, 60]) },
  { op: { op: 'room.view3d', on: true }, size: 'small', then: (p) => assert.equal(roomsOf(p)[0].view3d?.on, true) },
  { op: { op: 'room.view3d', on: false, all: true }, size: 'big', then: (p) => assert.ok(roomsOf(p).every((r) => !r.view3d?.on)) },
  { op: { op: 'camera3d.add', kind: 'first', name: 'Eyes' }, size: 'small', then: (p) => { const c = roomsOf(p)[0].cameras3d!; assert.equal(c.length, 1); assert.deepEqual([c[0].kind, c[0].name], ['first', 'Eyes']); assert.ok(c[0].node); } },
  { op: { op: 'node.flag', node: { name: 'Ship' }, flag: 'playable', value: true }, size: 'small', then: (p) => assert.equal(p.objects[0].playable, true) },
  { op: { op: 'node.layer', node: { name: 'Rock' }, layer: 3 }, size: 'small', then: (p) => assert.equal(p.objects[1].layer, 3) },
  { op: { op: 'var.set', node: { name: 'Ship' }, name: 'hp', value: 5 }, size: 'small', then: (p) => assert.equal(p.objects[0].vars![0].value, 5) },
  { op: { op: 'var.set', node: { name: 'Rock' }, name: 'size', value: 2, saved: true }, size: 'big', then: (p) => assert.deepEqual(p.objects[1].vars, [{ name: 'size', value: 2, saved: true }]) },
  { op: { op: 'var.set', name: 'coins', value: [1, 'two', true] }, size: 'big', then: (p) => assert.deepEqual(p.globals!.find((v) => v.name === 'coins')!.value, [1, 'two', true]) },
  { op: { op: 'var.delete', name: 'level' }, size: 'big', then: (p) => assert.deepEqual(p.globals, []) },
  { op: { op: 'event.ensure', node: { name: 'Rock' }, event: { type: 'collision', param: 'Ship' }, group: 'Hits' }, size: 'small', then: (p) => assert.deepEqual(p.objects[1].events, [{ type: 'collision', param: 'Ship', actions: [], group: 'Hits' }]) },
  { op: { op: 'event.add', node: { name: 'Ship' }, event: { type: 'step' } }, size: 'small', then: (p) => assert.equal(p.objects[0].events.filter((e) => e.type === 'step').length, 2) },
  { op: { op: 'event.delete', node: { name: 'Ship' }, event: { type: 'step' } }, size: 'big', then: (p) => assert.equal(p.objects[0].events.length, 0) },
  { op: { op: 'event.off', node: { name: 'Ship' }, event: { type: 'step' }, off: true }, size: 'small', then: (p) => assert.equal(p.objects[0].events[0].off, true) },
  { op: { op: 'block.add', node: { name: 'Ship' }, event: { type: 'create' }, block: 'gravity', args: { g: 0.5 } }, size: 'small', then: (p) => assert.deepEqual(findEvent(p.objects[0], { type: 'create' })!.ev.actions, [{ block: 'gravity', args: { g: 0.5 } }]) },
  { op: { op: 'block.add', node: { name: 'Ship' }, event: { type: 'step' }, block: 'addScore', args: { amount: 2 }, at: 0 }, size: 'small', then: (p) => assert.deepEqual(p.objects[0].events[0].actions.map((a) => a.block), ['addScore', 'moveBy']) },
  { op: { op: 'block.set', node: { name: 'Ship' }, event: { type: 'step' }, at: 0, args: { dy: 2 } }, size: 'small', then: (p) => assert.deepEqual(p.objects[0].events[0].actions[0].args, { dx: 1, dy: 2 }) },
  { op: { op: 'block.delete', node: { name: 'Ship' }, event: { type: 'step' }, at: 0 }, size: 'big', then: (p) => assert.deepEqual(p.objects[0].events[0].actions, []) },
  { op: { op: 'behaviour.ensure', node: { name: 'Rock' }, id: 'draggable', settings: { lift: false } }, size: 'big', then: (p) => { assert.equal(p.objects[1].behaviours![0].id, 'draggable'); assert.equal(p.objects[1].behaviours![0].settings!.lift, false); } },
  { op: { op: 'behaviour.remove', node: { name: 'Ship' }, id: 'wander' }, size: 'big', then: (p) => assert.deepEqual(p.objects[0].behaviours ?? [], []) },
  { op: { op: 'copy.ensure', node: { name: 'Rock' }, count: 3, at: [[200, 200]] }, size: 'big', then: (p) => { const rocks = roomsOf(p)[0].scene.filter((i) => i.objectId === 'o-rock'); assert.equal(rocks.length, 3); assert.deepEqual([rocks[0].x, rocks[0].y], [175, 175], 'its middle at the spot'); } },
  { op: { op: 'copy.place', node: { name: 'Rock' }, x: 400, y: 300 }, size: 'big', then: (p) => assert.deepEqual(roomsOf(p)[0].scene.slice(-1).map((i) => [i.x, i.y]), [[375, 275]]) },
  { op: { op: 'copy.move', copy: 'Ship1', x: 300, y: 300 }, size: 'small', then: (p) => assert.deepEqual([roomsOf(p)[0].scene[0].x, roomsOf(p)[0].scene[0].y], [280, 280]) },
  { op: { op: 'copy.delete', copy: 'c1' }, size: 'big', then: (p) => assert.equal(roomsOf(p)[0].scene.length, 0) },
  { op: { op: 'room.ensure', name: 'Level 2' }, size: 'big', then: (p) => assert.equal(roomsOf(p).length, 2) },
  { op: { op: 'rules.set', rules: { win: [{ kind: 'score', value: 10 }], lose: [] } }, size: 'small', then: (p) => assert.equal(p.rules!.win[0].value, 10) },
  { op: { op: 'rules.set', room: { name: 'Room 1' }, rules: { win: [{ kind: 'clear', who: 'Rock' }], lose: [{ kind: 'time', value: 30 }] } }, size: 'small', then: (p) => assert.equal(roomsOf(p)[0].rules!.lose[0].kind, 'time') },
  { op: { op: 'table.set', name: 'Loot', rows: [{ value: 'Coin', weight: 3 }, { value: 'Gem', weight: 1 }] }, size: 'big', then: (p) => assert.deepEqual(p.tables![0].rows.map((r) => r.value), ['Coin', 'Gem']) },
  { op: { op: 'setting.set', key: 'lives', value: 3 }, size: 'small', then: (p) => assert.equal(p.settings.lives, 3) },
  { op: { op: 'folder.move', kind: 'objects', item: 'o-rock', folder: 'Space/Hazards' }, size: 'small', then: (p) => { assert.equal(p.tree!.at.objects['o-rock'], 'Space/Hazards'); assert.deepEqual(p.tree!.folders.objects, ['Space', 'Space/Hazards']); } },
];
test('every kind of change is tried here', () => {
  const tried = new Set(CASES.map((c) => c.op.op));
  // (🧩 a mechanic's changes are tried with the mechanics themselves: scripts/test-mechanics.mts)
  assert.deepEqual(OP_KINDS.filter((k) => !tried.has(k) && !k.startsWith('mechanic.')), []);
});
for (const c of CASES) {
  test(`${c.op.op}: ${JSON.stringify(c.op).slice(0, 90)}`, () => {
    const p = game();
    const r = applyOps(p, [c.op], { newId: counter() });
    assert.ok(r.ok, r.ok ? '' : r.problem);
    c.then(p);
    assert.equal(r.lines.length, 1);
    assert.equal(r.lines[0].size, c.size, `it's ${c.size}: ${r.lines[0].text}`);
    assert.ok(r.lines[0].text.length > 3 && r.lines[0].icon, 'said in words');
  });
}

// ------------------------------------------------------------
// 2. REFUSED
// ------------------------------------------------------------
const REFUSED: [Op, RegExp][] = [
  [{ op: 'node.create', name: 'Ship' }, /already/],
  [{ op: 'node.create', name: '  ' }, /needs a name/],
  [{ op: 'node.ensure', name: 'X', look: { w: 0 } }, /width/],
  [{ op: 'node.ensure', name: 'X', look: { shape: 'model' as never } }, /box, a circle, an emoji or none/],
  [{ op: 'node.rename', node: { name: 'Ship' }, to: 'rock' }, /already/],
  [{ op: 'node.rename', node: { name: 'Nope' }, to: 'X' }, /no node “Nope”/],
  [{ op: 'node.copy', from: { name: 'Nope' }, name: 'X' }, /no node/],
  [{ op: 'var.set', name: '2fast', value: 1 }, /can’t be a variable’s name/],
  [{ op: 'var.set', name: 'x', value: { a: 1 } as never }, /starts at a number/],
  [{ op: 'var.set', name: 'x', value: Infinity }, /starts at a number/],
  [{ op: 'var.delete', node: { name: 'Rock' }, name: 'hp' }, /no variable/],
  [{ op: 'event.ensure', node: { name: 'Ship' }, event: { type: 'whenever' } }, /no event “whenever”/],
  [{ op: 'event.delete', node: { name: 'Rock' }, event: { type: 'step' } }, /has no/],
  [{ op: 'block.add', node: { name: 'Ship' }, event: { type: 'step' }, block: 'fly' }, /no block “fly”/],
  [{ op: 'block.add', node: { name: 'Ship' }, event: { type: 'step' }, block: 'gravity', args: { gee: 1 } }, /no box “gee”/],
  [{ op: 'block.set', node: { name: 'Ship' }, event: { type: 'step' }, at: 5, args: {} }, /no block 6/],
  [{ op: 'block.set', node: { name: 'Ship' }, event: { type: 'step' }, at: 0, args: { speed: 1 } }, /no box “speed”/],
  [{ op: 'behaviour.ensure', node: { name: 'Ship' }, id: 'teleport' }, /no behaviour/],
  [{ op: 'behaviour.ensure', node: { name: 'Ship' }, id: 'draggable', settings: { warp: 1 } }, /no setting “warp”/],
  [{ op: 'behaviour.remove', node: { name: 'Ship' }, id: 'draggable' }, /hasn’t/],
  [{ op: 'copy.ensure', node: { name: 'Rock' }, count: 9999 }, /0 to 500/],
  [{ op: 'copy.ensure', node: { name: 'Rock' }, count: 1, room: { name: 'Moon' } }, /no room/],
  [{ op: 'copy.move', copy: 'Ghost7', x: 1, y: 1 }, /no placed copy/],
  [{ op: 'rules.set', rules: { win: 'all' } as never }, /list of ways/],
  [{ op: 'table.set', name: 'T', rows: [{ value: 'a', weight: -1 }] }, /weight/],
  [{ op: 'setting.set', key: 'width', value: 5 }, /16 to 8192/],
  [{ op: 'setting.set', key: 'background', value: 'red' }, /colour/],
  [{ op: 'setting.set', key: 'tutorial' as never, value: 1 }, /isn’t a setting/],
  [{ op: 'folder.move', kind: 'objects', item: 'o-nope', folder: 'F' }, /no node with the id/],
  [{ op: 'teleport' } as never, /no change “teleport”/],
];
for (const [op, why] of REFUSED) {
  test(`refused: ${JSON.stringify(op).slice(0, 90)}`, () => {
    const p = game();
    const before = json(p);
    const r = applyOps(p, [op]);
    assert.equal(r.ok, false);
    if (!r.ok) { assert.match(r.problem, why); assert.equal(r.at, 0); }
    assert.equal(json(p), before, 'nothing changed');
  });
}

// ------------------------------------------------------------
// 3. ALL OR NOTHING
// ------------------------------------------------------------
test('one change refused: nothing of the list happens', () => {
  const p = game();
  const before = json(p);
  const r = applyOps(p, [
    { op: 'node.ensure', name: 'Ball' },
    { op: 'var.set', node: { name: 'Ball' }, name: 'speed', value: 4 },
    { op: 'block.add', node: { name: 'Ball' }, event: { type: 'create' }, block: 'gravity', args: { g: 1 } },
    { op: 'block.add', node: { name: 'Ball' }, event: { type: 'create' }, block: 'nonsense' },
    { op: 'copy.ensure', node: { name: 'Ball' }, count: 2 },
  ]);
  assert.equal(r.ok, false);
  if (!r.ok) { assert.equal(r.at, 3); assert.equal(r.lines.length, 3, 'the three before it, in words'); }
  assert.equal(json(p), before);
});
test('a list that’s fine does what the try said, with the same ids', () => {
  const ops: Op[] = [
    { op: 'node.ensure', name: 'Ball', look: { emoji: '⚽' } },
    { op: 'copy.ensure', node: { name: 'Ball' }, count: 2, at: [[10, 10], [20, 20]] },
    { op: 'room.ensure', name: 'Level 2' },
  ];
  const tried = checkOps(game(), ops, { newId: counter() });
  const p = game();
  const done = applyOps(p, ops, { newId: counter() });
  assert.ok(tried.ok && done.ok);
  assert.deepEqual(done.lines, tried.lines);
  if (done.ok) {
    assert.deepEqual(done.made.map((m) => ('id' in m ? m.id : m.kind)), ['id0', 'id1', 'id2', 'id3']);
    assert.equal(findNode(p, { name: 'Ball' })!.id, 'id0');
  }
  // (checkOps changed nothing)
  const q = game(); const before = json(q);
  checkOps(q, ops);
  assert.equal(json(q), before);
});
test('a change that can’t be read (a broken list, from code or an AI) is refused, and nothing happens', () => {
  const p = game();
  const before = json(p);
  const r = applyOps(p, [{ op: 'node.ensure', name: 'Ball' }, { op: 'block.set', node: { name: 'Ship' }, event: { type: 'step' }, at: 0, args: null as never }]);
  assert.equal(r.ok, false);
  if (!r.ok) { assert.equal(r.at, 1); assert.match(r.problem, /can’t be read/); }
  assert.equal(json(p), before);
  const r2 = applyOps(p, [null as never]);
  assert.equal(r2.ok, false);
  assert.equal(json(p), before);
});

// ------------------------------------------------------------
// 4. ONE AFTER ANOTHER
// ------------------------------------------------------------
test('a change uses what an earlier one made', () => {
  const p = game();
  const r = applyOps(p, [
    { op: 'node.create', name: 'Ball', look: { emoji: '⚽' } },
    { op: 'var.set', node: { name: 'Ball' }, name: 'bounces', value: 0 },
    { op: 'block.add', node: { name: 'Ball' }, event: { type: 'collision', param: 'Rock' }, block: 'addVar', args: { name: 'bounces', amount: 1, of: '' } },
    { op: 'behaviour.ensure', node: { name: 'Ball' }, id: 'draggable' },
    { op: 'copy.ensure', node: { name: 'Ball' }, count: 1 },
    { op: 'node.rename', node: { name: 'Rock' }, to: 'Wall' },
  ], { newId: counter() });
  assert.ok(r.ok, r.ok ? '' : r.problem);
  const ball = findNode(p, { name: 'Ball' })!;
  assert.equal(ball.events[0].param, 'Wall', 'the rename reached the event that named it');
  assert.equal(ball.events[0].actions[0].block, 'addVar');
  assert.equal(roomsOf(p)[0].scene.filter((i) => i.objectId === ball.id).length, 1);
  if (r.ok) assert.deepEqual(r.made.filter((m) => m.kind === 'node').map((m) => (m.kind === 'node' ? [m.name, m.isNew] : [])), [['Ball', true], ['Wall', false]]);
});

// ------------------------------------------------------------
// 5. REPEAT-SAFE
// ------------------------------------------------------------
test('the ensure changes, done twice, make things once', () => {
  const ops: Op[] = [
    { op: 'node.ensure', name: 'Ball' },
    { op: 'event.ensure', node: { name: 'Ball' }, event: { type: 'create' } },
    { op: 'block.add', node: { name: 'Ball' }, event: { type: 'create' }, block: 'gravity', args: { g: 1 }, ensure: {} },
    { op: 'behaviour.ensure', node: { name: 'Ball' }, id: 'draggable' },
    { op: 'copy.ensure', node: { name: 'Ball' }, count: 2 },
    { op: 'var.set', node: { name: 'Ball' }, name: 'speed', value: 3 },
    { op: 'room.ensure', name: 'Level 2' },
    { op: 'table.set', name: 'Loot', rows: [{ value: 'Coin', weight: 1 }] },
    { op: 'node.copy', from: { name: 'Ball' }, name: 'Ball2' },
  ];
  const once = game(); applyOps(once, ops, { newId: counter() });
  const twice = game(); applyOps(twice, ops, { newId: counter() }); applyOps(twice, ops, { newId: counter() });
  assert.equal(json(twice), json(once));
  const again = applyOps(twice, ops);
  assert.ok(again.ok);
  if (again.ok) assert.ok(again.lines.every((l) => l.size === 'small' || /random table/.test(l.text)), 'the second time, nothing is made: ' + again.lines.filter((l) => l.size === 'big').map((l) => l.text).join(' | '));
});

// ------------------------------------------------------------
// 6. REVIEW
// ------------------------------------------------------------
test('looked at first: anything big, or more than four changes; small clear ones aren’t', () => {
  const p = game();
  assert.equal(needsReview(checkOps(p, [{ op: 'var.set', node: { name: 'Ship' }, name: 'hp', value: 9 }])), false, 'a starting value changed');
  assert.equal(needsReview(checkOps(p, [{ op: 'block.add', node: { name: 'Ship' }, event: { type: 'tapSelf' }, block: 'addScore', args: { amount: 1 } }])), false, 'an event and a block added');
  assert.equal(needsReview(checkOps(p, [{ op: 'node.create', name: 'Ball' }])), true, 'a node made');
  assert.equal(needsReview(checkOps(p, [{ op: 'event.delete', node: { name: 'Ship' }, event: { type: 'step' } }])), true, 'taken away');
  assert.equal(needsReview(checkOps(p, Array.from({ length: 5 }, (_, i) => ({ op: 'setting.set', key: 'lives', value: i } as Op)))), true, 'five at once');
  assert.equal(needsReview(checkOps(p, [{ op: 'block.add', node: { name: 'Nope' }, event: { type: 'step' }, block: 'gravity' }])), true, 'refused: shown');
});

// ------------------------------------------------------------
// 7. THE TUTORIALS' WAYS
// ------------------------------------------------------------
test('a node made but not named yet (Object1) is given the name, and what names it follows', () => {
  const p = game();
  p.objects.push({ id: 'o-1', name: 'Object1', sprite: { shape: 'box', color: '#fff', w: 40, h: 40 }, events: [] });
  p.objects[0].events.push({ type: 'collision', param: 'Object1', actions: [] });
  const r = applyOps(p, [{ op: 'node.ensure', name: 'Apple', look: { emoji: '🍎' }, adoptUnnamed: true }]);
  assert.ok(r.ok);
  assert.equal(p.objects.length, 3);
  assert.equal(findNode(p, { id: 'o-1' })!.name, 'Apple');
  assert.equal(p.objects[0].events[1].param, 'Apple');
});
test('an empty event of that kind with another setting is set, not doubled', () => {
  const p = game();
  p.objects[1].events.push({ type: 'collision', param: '', actions: [] });
  applyOps(p, [{ op: 'event.ensure', node: { name: 'Rock' }, event: { type: 'collision', param: 'Ship' } }]);
  assert.deepEqual(p.objects[1].events, [{ type: 'collision', param: 'Ship', actions: [] }]);
});
test('a block matched by its boxes ("Set dx", not "Set dy"), or one not set up yet', () => {
  const p = game();
  const ops = (v: number, key: 'dx' | 'dy'): Op => ({ op: 'block.add', node: { name: 'Ship' }, event: { type: 'step' }, block: 'moveBy', args: { [key]: v }, ensure: { match: [key] } });
  applyOps(p, [ops(1, 'dx')]);
  assert.equal(p.objects[0].events[0].actions.length, 1, 'the one there says dx 1 already');
  applyOps(p, [{ op: 'block.add', node: { name: 'Ship' }, event: { type: 'step' }, block: 'moveBy', args: { dx: 7 }, ensure: { match: ['dx'] } }]);
  assert.equal(p.objects[0].events[0].actions.length, 2, 'none says dx 7, and the one there is set up: a second');
});
test('renaming reaches collisions, object boxes and behaviour settings', () => {
  const p = game();
  p.objects[0].events.push({ type: 'collision', param: 'Rock', actions: [{ block: 'spawn', args: { object: 'Rock', x: 0, y: 0 } }] });
  p.objects[0].behaviours = [{ id: 'draggable', settings: { notOn: 'Rock' } }];
  renameReferences(p, 'Rock', 'Stone');
  assert.equal(p.objects[0].events[1].param, 'Stone');
  assert.equal(p.objects[0].events[1].actions[0].args.object, 'Stone');
  assert.equal(p.objects[0].behaviours[0].settings!.notOn, 'Stone');
});

test('📍 copy.ensure with fit: spots for an 800 × 400 room are stretched to the room (a room 3 screens wide got its coins in the first)', () => {
  const p = game();
  const room = roomsOf(p)[0];
  room.width = 2400; room.height = 400;
  const res = applyOps(p, [{ op: 'copy.ensure', node: { name: 'Rock' }, count: 2, at: [[400, 110], [760, 60]], fit: true }]);
  assert.ok(res.ok, JSON.stringify(res));
  const rocks = room.scene.filter((i) => i.objectId === 'o-rock');
  const mids = rocks.slice(-2).map((r) => r.x + 25);
  assert.deepEqual(mids, [1200, 2280], 'spread over the whole width');
});

test('🗑 deleting an If takes its End if, its "…and" lines and its Else; what was inside stays (a lone End if was left)', () => {
  const A = (block: string, args: Record<string, unknown> = {}) => ({ block, args });
  const ev = [A('ifThen', { what: 'a' }), A('ifThen', { what: 'b', join: 'and' }), A('addScore'), A('ifThen'), A('flash'), A('endIf'), A('elseThen'), A('destroySelf'), A('endIf'), A('playSound')];
  assert.deepEqual(deleteBlock(ev as any, 0), { gone: 4, withElse: true });
  assert.deepEqual(ev.map((x) => x.block), ['addScore', 'ifThen', 'flash', 'endIf', 'destroySelf', 'playSound']);
  const plain = [A('addScore'), A('flash')];
  assert.deepEqual(deleteBlock(plain as any, 0), { gone: 1, withElse: false });
  assert.deepEqual(plain.map((x) => x.block), ['flash']);
});

if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🧾 ops: all ${passed} tests passed`);
