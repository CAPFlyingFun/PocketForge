// scripts/test-views.mts
// ------------------------------------------------------------
// 🎥 View defaults (src/views.ts): the camera angle a live 3D model is seen from, one setting inherited game → room →
// node → copy, each over the one before:      npx tsx scripts/test-views.mts
//  • the resolver at every level, and ↺ (left out) following the one before;
//  • an older project brought up to date: a model at the game's angle follows it, one with its own keeps it;
//  • the game (runtime.ts's own Game, a stand-in page): each copy seen from its angle -- a placed copy's own, its
//    node's, its room's, the game's -- in each room, and a spawned copy too; its points ride the angle it's seen from.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import type { ModelLook, ObjectDef, Project } from '../src/types.ts';
import { VIEW_ANGLES, copyView, gameView, nodeView, roomView, viewName } from '../src/views.ts';
import { PROJECT_VERSION, upgradeProject } from '../src/projectFormat.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 4).join('\n   ') ?? err}`); }
}

const look = (elevation: number, inheritView?: boolean): ModelLook => ({ name: 'm', elevation, ...(inheritView ? { inheritView } : {}), yaw: 0, zoom: 1, light: 1, detail: 'auto', anims: [] });
const modelNode = (id: string, l: ModelLook): ObjectDef => ({ id, name: id, sprite: { shape: 'model', color: '#fff', w: 40, h: 80, model: l }, events: [] });
function project(view3d: number | undefined, objects: ObjectDef[], roomAngles: (number | undefined)[]): Project {
  return {
    format: 'pocketforge', version: 1, name: 'views', settings: { width: 800, height: 400, background: '#000', showScore: false, silentSound: false, ...(view3d !== undefined ? { view3d } : {}) },
    objects, assets: [],
    rooms: roomAngles.map((a, i) => ({ id: `r${i}`, name: `Room ${i + 1}`, ...(a !== undefined ? { viewAngle: a } : {}), scene: [] })),
  } as unknown as Project;
}

// ---------------- the resolver ----------------
test('the game: its 3D view, side-on when it has none', () => {
  assert.deepEqual(gameView(project(undefined, [], [])), { angle: 0, from: 'game' });
  assert.deepEqual(gameView(project(55, [], [])), { angle: 55, from: 'game' });
});
test('a room: its own, else the game’s', () => {
  const p = project(30, [], [undefined, 90]);
  assert.deepEqual(roomView(p, p.rooms![0]), { angle: 30, from: 'game' });
  assert.deepEqual(roomView(p, p.rooms![1]), { angle: 90, from: 'room' });
});
test('a node: its own, or (following) its room’s / the game’s', () => {
  const p = project(30, [], [undefined, 90]);
  assert.deepEqual(nodeView(p, p.rooms![1], look(55)), { angle: 55, from: 'node' });
  assert.deepEqual(nodeView(p, p.rooms![1], look(0, true)), { angle: 90, from: 'room' });
  assert.deepEqual(nodeView(p, p.rooms![0], look(0, true)), { angle: 30, from: 'game' });
});
test('a copy: its own, else its node’s', () => {
  const p = project(30, [], [90]);
  const o = modelNode('Ant', look(0, true));
  assert.deepEqual(copyView(p, p.rooms![0], o, { own: { view: 55 } }), { angle: 55, from: 'copy' });
  assert.deepEqual(copyView(p, p.rooms![0], o, {}), { angle: 90, from: 'room' });
  assert.deepEqual(copyView(p, p.rooms![0], o, undefined), { angle: 90, from: 'room' });
});
test('angles are kept between side-on and straight down; names for the four', () => {
  const p = project(200, [], [-40]);
  assert.equal(gameView(p).angle, 90);
  assert.equal(roomView(p, p.rooms![0]).angle, 0);
  assert.deepEqual(VIEW_ANGLES.map(([, v]) => viewName(v)), VIEW_ANGLES.map(([n]) => n));
  assert.equal(viewName(40), '40°');
});

// ---------------- an older project ----------------
test('brought up to date: a model at the game’s angle follows it; one with its own keeps it; nothing else changes', () => {
  const p = project(30, [modelNode('A', look(30)), modelNode('B', look(90)), { id: 'C', name: 'C', sprite: { shape: 'emoji', emoji: '⭐', color: '#fff', w: 40, h: 40 }, events: [] }], [undefined]);
  const up = upgradeProject(p);
  assert.equal(p.version, PROJECT_VERSION);
  assert.equal(up.from, 1);
  assert.equal(p.objects[0].sprite.model!.inheritView, true);
  assert.equal(p.objects[1].sprite.model!.inheritView, undefined);
  // (what each is seen from is what it was)
  assert.equal(nodeView(p, p.rooms![0], p.objects[0].sprite.model).angle, 30);
  assert.equal(nodeView(p, p.rooms![0], p.objects[1].sprite.model).angle, 90);
  // (a game with no 3D view: side-on models follow it)
  const q = project(undefined, [modelNode('A', look(0)), modelNode('B', look(55))], [undefined]);
  upgradeProject(q);
  assert.equal(q.objects[0].sprite.model!.inheritView, true);
  assert.equal(q.objects[1].sprite.model!.inheritView, undefined);
});

// ---------------- the game ----------------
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
  console.warn = () => {};
  try { return { stub, ...(await import('../src/runtime.ts')) }; } finally { console.warn = warn; }
})();

function play(p: Project) {
  const g: any = new real.Game(p, real.stub);
  g.log = () => {};
  return g;
}
test('in the game each copy is seen from its angle: its own, its node’s, its room’s, the game’s', () => {
  const follows = modelNode('Ant', look(30, true));
  const own = modelNode('Tree', look(0));
  const p = project(30, [follows, own], [undefined, 90]);
  p.rooms![0].scene = [
    { id: 'c1', objectId: 'Ant', x: 10, y: 10 },
    { id: 'c2', objectId: 'Ant', x: 60, y: 10, own: { view: 55 } },
    { id: 'c3', objectId: 'Tree', x: 110, y: 10 },
  ];
  p.rooms![1].scene = [{ id: 'c4', objectId: 'Ant', x: 10, y: 10 }, { id: 'c5', objectId: 'Tree', x: 60, y: 10 }];
  const g = play(p);
  const ants = g.all('Ant'), tree = g.all('Tree')[0];
  assert.deepEqual(ants.map((i: any) => i.viewElev).sort(), [30, 55]);
  assert.equal(tree.viewElev, 0);
  // (its look is drawn from that angle: the node's own look while that's its angle, one made for the other)
  const seen = (i: any) => g.seenFrom(i);
  const plain = ants.find((i: any) => i.viewElev === 30), mine = ants.find((i: any) => i.viewElev === 55);
  assert.equal(seen(plain), follows.sprite.model);
  assert.equal(seen(mine).elevation, 55);
  assert.equal(seen(mine), seen(mine), 'made once, not every frame');
  assert.equal(follows.sprite.model!.elevation, 30, 'the node’s own look is never changed');
  // (the next room: the follower takes the room's 90; the tree keeps its own)
  g.nextRoom('');
  for (let i = 0; i < 120 && g.roomIndex !== 1; i++) { g.dt = 1 / 60; g.realDt = 1 / 60; g.update(); }
  assert.equal(g.roomIndex, 1, 'on to the next room');
  const ant2 = g.all('Ant')[0], tree2 = g.all('Tree')[0];
  assert.equal(ant2.viewElev, 90);
  assert.equal(tree2.viewElev, 0);
  // (a copy spawned there follows the room too)
  const spawned = g.spawn('Ant', 0, 0);
  assert.equal(spawned.viewElev, 90);
});
test('its points ride the angle it’s seen from', async () => {
  const { artPose } = await import('../src/points.ts');
  const n = { x: 0, y: 0, w: 40, h: 80, angle: 0, angleUsed: false, flipX: false, flipY: false, anim: '', imageIndex: 0, modelDir: 0, obj: { sprite: { shape: 'model', color: '#fff', w: 40, h: 80, model: look(0) } } } as any;
  assert.equal(artPose(n).elev, 0);
  assert.equal(artPose({ ...n, viewElev: 55 }).elev, 55);
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n🎥 views: ${failures.length} failed, ${passed} passed`); process.exit(1); }
console.log(`🎥 views: all ${passed} tests passed`);
process.exit(0);
