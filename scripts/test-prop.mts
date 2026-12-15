// scripts/test-prop.mts
// ------------------------------------------------------------
// 🪨 Tests for the World prop behaviour (src/behaviours/prop.ts), without a browser:  npx tsx scripts/test-prop.mts
//   1. COMPILE: every setting at its edges makes events whose code compiles in the runtime's wrapper.
//   2. THE REAL RUNTIME (runtime.ts's own Game, page stubbed): the prop's events are put straight in the node
//      (as ⇄ Turn into events does) -- harvest by touch / tap / message, grows back or goes; a blocker and a pushable
//      crate; a hazard with its cooldown; a shelter's variable in and out.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef, Project } from '../src/types.ts';
import { prop } from '../src/behaviours/prop.ts';
import type { Settings } from '../src/behaviours/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 4).join('\n   ') ?? err}`); }
}
const defaults = (): Settings => Object.fromEntries(prop.settings.map((s) => [s.key, s.default]));
const sprite = (emoji = '🌳', w = 40, h = 40) => ({ shape: 'emoji' as const, emoji, color: '#fff', w, h });
const node = (name: string, events: EventDef[] = [], extra: Partial<ObjectDef> = {}): ObjectDef => ({ id: 'o-' + name, name, sprite: sprite(), events, ...extra });
const propNode = (settings: Settings, name = 'Tree'): ObjectDef => {
  const o = node(name);
  o.events = prop.events({ ...defaults(), ...settings }, o).map((e) => ({ ...e, group: prop.name }));
  return o;
};

// ---------------- 1. COMPILE ----------------
function compileEvent(def: EventDef) {
  const body = `const random = (a, b) => game.random(a, b);\nconst dt = game.dt;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
  return new Function('self', 'game', 'other', body);
}
test('registered shape: group, id, settings with defaults', () => {
  assert.equal(prop.id, 'prop');
  assert.equal(prop.group, '🎒 Items');
  assert.ok(prop.settings.every((s) => s.key && s.label && s.default !== undefined));
});
test('every setting at its edges compiles, and so do the optional events', () => {
  let n = 0;
  const tries: Settings[] = [{}];
  for (const s of prop.settings) {
    const vals = s.kind === 'bool' ? [true, false] : s.kind === 'choice' ? [...(s.options ?? []).map(([v]) => v), 'future'] : s.kind === 'number' ? ['', 0, -5, 3.25, 99999, 'abc'] : s.kind === 'object' ? ['', 'Hero, Ant', 'Bob\'s "Hut"'] : ['', 'x', 'a\nb', 'it\'s "q" // z'];
    for (const v of vals) tries.push({ [s.key]: v as never });
  }
  for (const kind of ['harvest', 'push', 'hazard', 'shelter']) for (const how of ['touched', 'tapped', 'message']) for (const after of ['regrow', 'gone', 'stays']) tries.push({ kind, how, after, resource: 'wood\ngame.x=1', spent: '🪵\nx', radius: 80, to: 'them' });
  for (const t of tries) {
    const s = { ...defaults(), ...t };
    const o = node('P');
    for (const ev of [...prop.events(s, o), ...(prop.optional ?? []).filter((x) => !x.shown || x.shown(s)).map((x) => x.make(s, o))]) {
      const c = eventToCode(ev);
      assert.ok(!/(^|[^\w.])var\s/.test(c), 'no var');
      compileEvent(ev); n++;
    }
    prop.summary?.(s); prop.warn?.(s, o);
  }
  assert.ok(n > 150, `${n}`);
});
test('words are never code', () => {
  const s = { ...defaults(), resource: 'wood\ngame.hacked = 1;', spent: '🪵\ngame.hacked = 2;', by: 'A\ngame.hacked = 3;' };
  const g: any = { all: () => [], controlled: null, time: 0, dt: 1 / 60, earn() {}, beep() {}, burst() {}, send() {}, names: {}, vars: {} };
  const self: any = { vars: {}, emoji: '🌳', visible: true, alive: true };
  for (const ev of prop.events(s, node('P'))) compileEvent(ev)(self, g, null);
  assert.equal(g.hacked, undefined);
});
test('warnings: no resource; zero damage', () => {
  assert.match(prop.warn!({ ...defaults() }, node('P')) ?? '', /nothing/);
  assert.equal(prop.warn!({ ...defaults(), resource: 'wood' }, node('P')), null);
  assert.match(prop.warn!({ ...defaults(), kind: 'hazard', damage: 0 }, node('P')) ?? '', /0/);
});
test('settings show only when they matter', () => {
  const shown = (s: Settings) => prop.settings.filter((d) => !d.shown || d.shown({ ...defaults(), ...s })).map((d) => d.key);
  assert.ok(shown({ kind: 'harvest' }).includes('hits') && !shown({ kind: 'hazard' }).includes('hits'));
  assert.ok(shown({ kind: 'hazard' }).includes('cooldown') && shown({ kind: 'shelter' }).includes('shelterVar'));
  assert.ok(!shown({ kind: 'harvest', how: 'tapped' }).includes('gap'));
});

// ---------------- 2. THE REAL RUNTIME ----------------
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
function realGame(objects: ObjectDef[], scene: [ObjectDef, number, number][]) {
  const project = {
    format: 'pocketforge', version: 1, name: `prop test ${Math.random()}`, settings: { width: 800, height: 600, background: '#000', silentSound: false },
    objects, assets: [],
    rooms: [{ id: 'r1', name: 'Room', scene: scene.map(([o, x, y], i) => ({ id: `i${i}`, objectId: o.id, x, y })) }],
  } as unknown as Project;
  const game: any = new real.Game(project, real.stub);
  game.beep = () => {}; game.burst = () => {};
  const errors: string[] = [];
  game.log = (msg: string, kind: string) => { if (kind === 'error') errors.push(msg); };
  return { game, errors, step: (n = 1) => { for (let i = 0; i < n; i++) { game.dt = 1 / 60; game.realDt = 1 / 60; game.update(); } }, all: (n: string) => game.all(n) };
}
const heroNode = () => node('Hero', [
  { type: 'message', param: 'damage', actions: [{ block: 'code', args: { code: 'self.vars.hurtCount = (self.vars.hurtCount || 0) + 1; self.vars.lastDamage = other.vars.damage;\n' } }] },
], { sprite: sprite('🧍', 40, 40) });

test('🌳 harvest by touch: 3 hits (0.4 s apart) give 2 wood each time, spent shows 🪵, grows back after 5 s with its hits', () => {
  const tree = propNode({ kind: 'harvest', by: 'Hero', hits: 3, resource: 'wood', amount: 2, spent: '🪵', after: 'regrow', regrow: 5, radius: 0 });
  const { game, errors, step, all } = realGame([tree, heroNode()], [[tree, 200, 200], [heroNode(), 205, 205]]);
  step(2);
  assert.equal(game.vars.wood ?? 0, 0 + (game.vars.wood ?? 0) * 0);
  const before = Number(game.vars.wood ?? 0);
  step(60);
  assert.equal(Number(game.vars.wood ?? 0) - before, 2, 'one harvest in the first second (hits 0, 0.4, 0.8 s)');
  assert.equal(all('Tree')[0].emoji, '🪵');
  step(60 * 4);
  assert.equal(all('Tree')[0].emoji, '🪵', 'still spent before 5 s');
  step(60 * 1);
  assert.equal(all('Tree')[0].emoji, '🌳', 'grown back');
  assert.ok([2, 3].includes(all('Tree')[0].vars._prop.left), 'its hits are back (the hero may already have hit it once)');
  step(60);
  assert.equal(Number(game.vars.wood) - before, 4, 'harvested again');
  assert.deepEqual(errors, []);
});
test('🌳 harvest that vanishes; to the toucher’s own variable', () => {
  const tree = propNode({ kind: 'harvest', by: 'Hero', hits: 1, resource: 'logs', amount: 3, after: 'gone', to: 'them' });
  const { game, errors, step, all } = realGame([tree, heroNode()], [[tree, 200, 200], [heroNode(), 200, 200]]);
  step(3);
  assert.equal(all('Tree').length, 0, 'gone');
  assert.equal(all('Hero')[0].vars.logs, 3);
  assert.deepEqual(errors, []);
  void game;
});
test('🌳 harvest by message: each 📨 hit counts; the sender gets it', () => {
  const tree = propNode({ kind: 'harvest', how: 'message', message: 'chop', hits: 2, resource: 'wood', amount: 5, after: 'stays', spent: '🪵', to: 'game' });
  const { game, errors, step, all } = realGame([tree, heroNode()], [[tree, 200, 200], [heroNode(), 400, 400]]);
  const t = all('Tree')[0], h = all('Hero')[0];
  step(1);
  game.curSelf = h; game.send('chop', t); step(1);
  assert.equal(Number(game.vars.wood ?? 0), 0);
  game.curSelf = h; game.send('chop', t); step(1);
  assert.equal(Number(game.vars.wood), 5);
  assert.equal(t.emoji, '🪵');
  game.curSelf = h; game.send('chop', t); step(1);
  assert.equal(Number(game.vars.wood), 5, 'spent: nothing more');
  step(60 * 30);
  assert.equal(t.emoji, '🪵', 'stays spent');
  assert.deepEqual(errors, []);
});
test('📦 a blocker puts who it names back outside; a pushable one is shoved', () => {
  const wall = propNode({ kind: 'push', by: 'Hero', pushable: false }, 'Wall');
  const crate = propNode({ kind: 'push', by: 'Hero', pushable: true }, 'Crate');
  const g1 = realGame([wall, heroNode()], [[wall, 200, 200], [heroNode(), 190, 205]]);
  g1.step(2);
  const w = g1.all('Wall')[0], h1 = g1.all('Hero')[0];
  assert.equal(w.x, 200, 'the wall stays');
  assert.ok(h1.x + h1.w <= w.x + 0.001, `hero pushed out to the left: ${h1.x}`);
  const g2 = realGame([crate, heroNode()], [[crate, 200, 200], [heroNode(), 190, 205]]);
  g2.step(2);
  const c = g2.all('Crate')[0], h2 = g2.all('Hero')[0];
  assert.equal(h2.x, 190, 'the hero stays');
  assert.ok(c.x >= h2.x + h2.w - 0.001, `crate shoved right: ${c.x}`);
  assert.deepEqual([...g1.errors, ...g2.errors], []);
});
test('🌵 a hazard sends 📨 damage with its amount, then waits its cooldown per one hurt', () => {
  const spike = propNode({ kind: 'hazard', by: 'Hero', damage: 4, cooldown: 1 }, 'Spike');
  const { errors, step, all } = realGame([spike, heroNode()], [[spike, 200, 200], [heroNode(), 205, 205]]);
  step(2);
  const h = all('Hero')[0];
  assert.equal(h.vars.hurtCount, 1);
  assert.equal(h.vars.lastDamage, 4);
  step(30);
  assert.equal(h.vars.hurtCount, 1, 'cooling down');
  step(40);
  assert.equal(h.vars.hurtCount, 2, 'again after 1 s');
  h.x = 600; step(120);
  assert.equal(h.vars.hurtCount, 2, 'not while away');
  assert.deepEqual(errors, []);
});
test('🏠 a shelter: sheltered = 1 inside its radius, 0 when they leave', () => {
  const burrow = propNode({ kind: 'shelter', by: 'Hero', radius: 80, shelterVar: 'sheltered' }, 'Burrow');
  const { errors, step, all } = realGame([burrow, heroNode()], [[burrow, 200, 200], [heroNode(), 230, 230]]);
  step(2);
  const h = all('Hero')[0];
  assert.equal(h.vars.sheltered, 1);
  h.x = 600; h.y = 500; step(2);
  assert.equal(h.vars.sheltered, 0);
  h.x = 210; h.y = 210; step(2);
  assert.equal(h.vars.sheltered, 1);
  assert.deepEqual(errors, []);
});

for (const f of failures) console.error(f);
console.log(`${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
