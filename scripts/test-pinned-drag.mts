// scripts/test-pinned-drag.mts
// ------------------------------------------------------------
// 📌 A copy pinned to the screen (Look › 📌 On the screen), dragged and touched -- on the screen's own frame, wherever
// the camera is and however it zooms. In runtime.ts's own Game (its page stubbed: nothing drawn, no sound), stepped by
// its own update():
//   npx tsx scripts/test-pinned-drag.mts
//
//   - picked up where it IS on the screen, with the camera moved away and zoomed 2× (it used to be looked for in the room)
//   - ✋ Draggable: it follows the finger on the screen (100 px across is 100 px, at any zoom); the camera moving while
//     it's held doesn't carry it off; "Kept inside" keeps it on the screen, not in the room; "When this is let go" says
//     where on the screen it was let go; solid tiles in the room don't send it back
//   - a copy in the room is dragged as before: by where the finger is in the room (half as far at 2×), and a finger held
//     still while the camera moves takes it along
//   - "When the finger comes onto it" finds a pinned copy by the screen too
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import type { BehaviourUse, EventDef, ObjectDef, Project, Settings } from '../src/types.ts';
import { addBehaviour, setSetting } from '../src/behaviours/index.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 4).join('\n   ') ?? err}`); }
}

const real = await (async () => {
  const stub: any = new Proxy(function () {}, {
    get(_t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k === 'then') return undefined; if (k === Symbol.iterator) return function* () {}; if (k === 'length') return 0; return stub; },
    apply() { return stub; }, construct() { return stub; }, set() { return true; }, has() { return false; },
  });
  const store = new Map<string, string>();
  const g = globalThis as any;
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, String(v)), removeItem: (k: string) => store.delete(k) };
  g.window = stub; g.document = stub; g.Image = function () { return stub; };
  g.matchMedia = () => ({ matches: false }); g.requestAnimationFrame = () => 0; g.cancelAnimationFrame = () => {};
  const warn = console.warn;
  console.warn = () => {}; // (three.js says it's imported twice: not ours)
  try { return { stub, ...(await import('../src/runtime.ts')) }; } finally { console.warn = warn; }
})();

const sprite = (emoji = '🃏', w = 40, h = 40) => ({ shape: 'emoji' as const, emoji, color: '#fff', w, h });
const node = (name: string, events: EventDef[] = [], extra: Partial<ObjectDef> = {}): ObjectDef => ({ id: 'o-' + name, name, sprite: sprite(), events, ...extra });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};
const hear = (type: string, what: string): EventDef => ({ type, actions: [{ block: 'code', args: { code: `game.heard.push([${JSON.stringify(type)}, ${what}]);` } }] }) as EventDef;

/**
 * A game: a room of 2000 × 1500 seen on an 800 × 600 screen, these copies placed ([node, x, y] -- a pinned one's x, y on
 * the screen), the camera moved to (camX, camY) and zoomed. A finger is put down, moved and lifted by where it is on the
 * page (the canvas at the page's corner, 1 game px a page px), as the page's own pointer events do.
 */
function game(objects: ObjectDef[], scene: [ObjectDef, number, number][], cam = { x: 600, y: 400, zoom: 2 }, extra: Partial<Project> = {}) {
  const project = {
    format: 'pocketforge', version: 1, name: `pinned drag test ${Math.random()}`, settings: { width: 800, height: 600, background: '#000', silentSound: false },
    objects, assets: [], ...extra,
    rooms: [{ id: 'r1', name: 'Room', width: 2000, height: 1500, scene: scene.map(([o, x, y], i) => ({ id: `i${i}`, objectId: o.id, x, y })) }],
  } as unknown as Project;
  const g: any = new real.Game(project, real.stub);
  g.heard = [];
  const errors: string[] = [];
  g.log = (msg: string, kind: string) => { if (kind === 'error') errors.push(msg); };
  let now = 1000;
  (globalThis as any).performance = { now: () => now };
  const step = (n = 1) => { for (let i = 0; i < n; i++) { now += 1000 / 60; g.dt = 1 / 60; g.realDt = 1 / 60; g.update(); } };
  step(); // (the game's first frame)
  g.camera.moveTo(cam.x, cam.y);
  g.cam.zoom = cam.zoom;
  g.clampCam();
  const at = { x: 0, y: 0 };
  return {
    g, errors, step,
    one: (name: string) => g.all(name)[0],
    /** A finger down at (px, py) on the page: what it's on, if anything. */
    down: (px: number, py: number) => { const p = g.toGame(px, py); at.x = px; at.y = py; g.pointer = { x: p.x, y: p.y, down: true }; g.pointerScreen = { x: p.sx, y: p.sy }; const on = g.fingerDown(1, p.x, p.y, px, py); step(); return on; },
    /** The finger moved to (px, py) in a few steps, a frame each. */
    move: (px: number, py: number, steps = 6) => {
      const x0 = at.x, y0 = at.y;
      for (let k = 1; k <= steps; k++) { const x = x0 + (px - x0) * k / steps, y = y0 + (py - y0) * k / steps; g.fingerMove(1, x, y); step(); }
      at.x = px; at.y = py;
    },
    up: () => { g.fingerUp(1); g.pointer.down = false; step(2); },
    /** The middle of a copy. */
    mid: (inst: any) => ({ x: inst.x + inst.w / 2, y: inst.y + inst.h / 2 }),
  };
}

test('picked up where it is on the screen, with the camera moved away and zoomed 2×', () => {
  const card = node('Card', [], { gui: true });
  withUse(card, 'draggable', { lift: false });
  const { g, down, one, errors } = game([card], [[card, 100, 100]]);
  assert.equal(g.cam.zoom, 2);
  assert.ok(g.cam.x > 100, `the camera is away from the room's corner (${g.cam.x}, ${g.cam.y})`);
  const on = down(120, 120);
  assert.equal(on, one('Card'), 'the finger is on the card: looked for on the screen (in the room, (120, 120) on the screen is far from it)');
  assert.deepEqual(errors, []);
});

test('✋ Draggable: it follows the finger on the screen -- 100 px across is 100 px, whatever the zoom', () => {
  const card = node('Card', [], { gui: true });
  withUse(card, 'draggable', { lift: false });
  const { down, move, up, one, mid, errors } = game([card], [[card, 100, 100]]);
  down(110, 125); // (10 px left of its middle, 5 px under it: it keeps hold of that spot)
  move(210, 175);
  const c = one('Card');
  assert.ok(c.dragging, 'held');
  assert.deepEqual(mid(c), { x: 220, y: 170 }, 'moved 100 across and 50 down, holding the spot it was touched');
  up();
  assert.deepEqual(mid(c), { x: 220, y: 170 }, 'put down where it was let go');
  assert.equal(c.dragging, false);
  assert.deepEqual(errors, []);
});

test('✋ Draggable: the camera moving while it is held doesn’t carry it off (a copy in the room it does: the finger is on another place of the room)', () => {
  const card = node('Card', [], { gui: true });
  withUse(card, 'draggable', { lift: false });
  const crate = node('Crate', [], { sprite: sprite('📦') });
  withUse(crate, 'draggable', { lift: false });
  // (the crate where the finger goes down: the room point under (500, 300) on the screen)
  const { g, down, step, up, one, mid } = game([card, crate], [[card, 100, 100], [crate, 0, 0]]);
  const cr = one('Crate');
  const p = g.toGame(500, 300);
  cr.x = p.x - 20; cr.y = p.y - 20;
  // the card, held and moved a little, then held still while the camera moves
  down(120, 120);
  g.fingerMove(1, 140, 120); step();
  const before = mid(one('Card'));
  g.camera.moveTo(g.cam.x + 80, g.cam.y + 40);
  step(3);
  assert.deepEqual(mid(one('Card')), before, 'pinned: it stays under the finger on the screen');
  up();
  // the crate, held still while the camera moves: the finger is over another place of the room now, and it goes there
  const q = g.toGame(500, 300);
  cr.x = q.x - 20; cr.y = q.y - 20;
  down(500, 300);
  g.fingerMove(1, 520, 300); step();
  const was = mid(cr);
  g.camera.moveTo(g.cam.x + 80, g.cam.y + 40);
  step(3);
  assert.deepEqual(mid(cr), { x: was.x + 80, y: was.y + 40 }, 'in the room: it goes with the place the finger is over');
  up();
});

test('✋ Draggable: a copy in the room is moved by where the finger is in the room -- half as far at 2×', () => {
  const crate = node('Crate', [], { sprite: sprite('📦') });
  withUse(crate, 'draggable', { lift: false });
  const { g, down, move, up, one, mid } = game([crate], [[crate, 0, 0]]);
  const cr = one('Crate');
  const p = g.toGame(400, 300);
  cr.x = p.x - 20; cr.y = p.y - 20;
  const was = mid(cr);
  assert.equal(down(400, 300), cr, 'found in the room');
  move(500, 360);
  assert.deepEqual(mid(cr), { x: was.x + 50, y: was.y + 30 }, '100 px on the screen is 50 in the room at 2×');
  up();
});

test('✋ Draggable "Kept inside": a pinned copy is kept on the screen (800 × 600), not in the room (2000 × 1500)', () => {
  const card = node('Card', [], { gui: true });
  withUse(card, 'draggable', { lift: false });
  const { down, move, up, one, mid } = game([card], [[card, 100, 100]]);
  down(120, 120);
  move(900, 700, 10);
  assert.deepEqual(mid(one('Card')), { x: 780, y: 580 }, 'at the screen’s corner, all of it on the screen');
  move(-50, -80, 10);
  assert.deepEqual(mid(one('Card')), { x: 20, y: 20 }, 'and at the other corner');
  up();
});

test('✋ Draggable: "When this is let go" says where on the screen it was let go; the room’s solid tiles don’t send it back', () => {
  const card = node('Card', [hear('releaseSelf', '[Math.round(game.drag.x), Math.round(game.drag.y)]')], { gui: true });
  withUse(card, 'draggable', { lift: false, solid: true });
  // (a room of solid tiles everywhere: under the card's place on the screen too, if the screen were the room)
  const tiles = { size: 40, cols: 50, rows: 38, data: Array(50 * 38).fill(1) };
  const { g, down, move, up, one, mid, errors } = game([card], [[card, 100, 100]], { x: 600, y: 400, zoom: 2 }, {
    tiles: [{ id: 't1', name: 'Wall', color: '#888', solid: true }],
  } as Partial<Project>);
  Object.defineProperty(g, 'roomTiles', { value: { ...tiles, legend: { 1: 't1' } }, configurable: true });
  g.solidAt = () => true; // (every place in the room is solid)
  down(120, 120);
  move(320, 220);
  up();
  assert.deepEqual(mid(one('Card')), { x: 320, y: 220 }, 'stays where it was let go: the room’s tiles aren’t under a copy on the screen');
  assert.deepEqual(g.heard.find((h: unknown[]) => h[0] === 'releaseSelf')?.[1], [320, 220], 'let go at (320, 220) on the screen');
  assert.deepEqual(errors, []);
});

test('"When the finger comes onto it": a pinned copy is found by where the finger is on the screen', () => {
  const card = node('Card', [hear('fingerOn', '1')], { gui: true });
  const { g, step } = game([card], [[card, 100, 100]]);
  const p = g.toGame(120, 120);
  g.pointer = { x: p.x, y: p.y, down: true };
  g.pointerScreen = { x: p.sx, y: p.sy };
  step();
  assert.equal(g.heard.filter((h: unknown[]) => h[0] === 'fingerOn').length, 1, 'the finger came onto it');
});

if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`📌 pinned drag: all ${passed} tests passed`);
