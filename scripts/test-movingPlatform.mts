// scripts/test-movingPlatform.mts
// 🛗 Tests for the moving platform behaviour, without a browser:  npx tsx scripts/test-movingPlatform.mts
import assert from 'node:assert/strict';
import { movingPlatform, cornersOf } from '../src/behaviours/movingPlatform.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}
const compile = (def: EventDef) => new Function('self', 'game', 'other',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, o: unknown) => void;

function box(name: string, x: number, y: number, w = 20, h = 20): any {
  return { x, y, w, h, alive: true, name, vars: {}, id: name };
}

function world(settings: Record<string, any> = {}) {
  const s = { ...Object.fromEntries(movingPlatform.settings.map((d) => [d.key, d.default])), ...settings };
  const evs = movingPlatform.events(s, {} as never);
  const create = evs.find((e) => e.type === 'create')!, step = evs.find((e) => e.type === 'stepBegin')!;
  const self = box('Lift', 100, 200, 60, 10);
  const hero = box('Hero', 110, 180), crate = box('Crate', 130, 180);
  const instances: any[] = [self, hero, crate];
  const sent: [string, unknown][] = [];
  const game: any = {
    dt: 1 / 60, time: 0, vars: {}, names: {}, controlled: hero, instances,
    send: (m: string, to?: unknown) => sent.push([m, to]),
    childrenOf: (o: any) => instances.filter((c) => c.alive && c.attachedTo === o),
  };
  compile(create)(self, game, null);
  const run = (n = 1) => { for (let i = 0; i < n; i++) { compile(step)(self, game, null); game.time += game.dt; } };
  const msg = (word: string) => { const ev = evs.find((e) => e.type === 'message' && e.param === word); if (ev) compile(ev)(self, game, null); return !!ev; };
  const words = () => sent.map((x) => x[0]);
  return { self, hero, crate, game, run, msg, sent, words, k: () => self.vars._mp, evs, instances };
}

test('it compiles at every edge setting', () => {
  for (const bad of ['', 'x', -5, 99999, true, false])
    for (const d of movingPlatform.settings) {
      const s: Record<string, any> = Object.fromEntries(movingPlatform.settings.map((e) => [e.key, e.default]));
      s[d.key] = bad;
      for (const e of movingPlatform.events(s, {} as never)) compile(e);
    }
});
test('registers itself as a solid platform on the game list', () => {
  const w = world(); assert.equal(w.self.vars._platform.kind, 'solid'); assert.deepEqual(w.game.vars._platforms, ['Lift']);
  const t = world({ jumpThrough: true }); assert.equal(t.self.vars._platform.kind, 'through'); assert.equal(t.self.vars._platform.drop, true);
});
test('ping-pong horizontal: goes right 120 px at 1.5 px a frame, waits, comes back', () => {
  const w = world({ wait: 0 }); w.run(1); near(w.self.x, 101.5); w.run(79); near(w.self.x, 220); assert.ok(w.words().includes('arrived'));
  w.run(80); near(w.self.x, 100); assert.equal(w.words().filter((m) => m === 'arrived').length, 2);
});
function near(a: number, b: number, tol = 0.001) { assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`); }
test('vertical goes up first', () => {
  const w = world({ dir: 'vertical', wait: 0 }); w.run(40); near(w.self.y, 200 - 60); near(w.self.x, 100);
});
test('waits at the end for the wait seconds', () => {
  const w = world({ wait: 0.5, dist: 30, speed: 3 }); w.run(10); near(w.self.x, 130);
  w.run(20); near(w.self.x, 130); w.run(20); assert.ok(w.self.x < 130, 'moving back after the wait');
});
test('once: goes there and stays', () => {
  const w = world({ mode: 'once', dist: 30, wait: 0 }); w.run(200); near(w.self.x, 130); assert.equal(w.k().done, true);
  assert.equal(w.words().filter((m) => m === 'arrived').length, 1);
});
test('loop-rect visits four corners (horizontal: right, down, left, up) and goes round again', () => {
  assert.deepEqual(cornersOf({ mode: 'loop-rect', dist: 10 } as never), [[0, 0], [10, 0], [10, 10], [0, 10]]);
  assert.deepEqual(cornersOf({ mode: 'loop-rect', dist: 10, dir: 'vertical' } as never), [[0, 0], [0, -10], [10, -10], [10, 0]]);
  const w = world({ mode: 'loop-rect', dist: 30, speed: 1, wait: 0 });
  w.run(30); near(w.self.x, 130); near(w.self.y, 200); w.run(30); near(w.self.y, 230); w.run(30); near(w.self.x, 100); w.run(30); near(w.self.y, 200);
  w.run(30); near(w.self.x, 130);
});
test('riders resting on its top (within 3 px, overlapping) are carried; others are not', () => {
  const w = world({ wait: 0 }); w.hero.vars._plat = { ground: true }; // a platformer character carries itself
  w.crate.y = 181; // 1 px floating over: still a rider
  const far = box('Far', 300, 180); w.instances.push(far); const high = box('High', 120, 150); w.instances.push(high);
  w.run(10);
  near(w.crate.x, 130 + 15); near(w.hero.x, 110, 0.001); near(far.x, 300); near(high.x, 120);
});
test('a platformer rider is not moved twice (its own carry does that)', () => {
  const w = world({ wait: 0 }); w.hero.vars._plat = {}; w.run(5); near(w.hero.x, 110);
});
test('a rider off to the side or 4 px above is not carried', () => {
  const w = world({ wait: 0 }); w.crate.x = 165; w.run(2); near(w.crate.x, 165);
  w.crate.x = 130; w.crate.y = 176; w.run(2); near(w.crate.y, 176);
});
test('carries a rider\'s attached children too, and not its own children', () => {
  const w = world({ wait: 0 }); const hat = box('Hat', 130, 170); hat.attachedTo = w.crate; w.instances.push(hat);
  const mine = box('Mine', 100, 195); mine.attachedTo = w.self; w.instances.push(mine);
  w.run(2); near(hat.x, 133); near(mine.x, 100);
});
test('rider on / rider off messages once each', () => {
  const w = world({ wait: 0 }); w.run(3); assert.equal(w.words().filter((m) => m === 'rider on').length, 1);
  w.hero.alive = false; w.crate.alive = false; w.run(2); assert.equal(w.words().filter((m) => m === 'rider off').length, 1);
});
test('startMoving off: still until the "on" word, and "off" stops it', () => {
  const w = world({ startMoving: false }); w.run(10); near(w.self.x, 100);
  assert.ok(w.msg('on')); w.run(10); assert.ok(w.self.x > 100); const x = w.self.x; assert.ok(w.msg('off')); w.run(10); near(w.self.x, x);
});
test('rideToStart: waits for the hero, then goes and keeps going', () => {
  const w = world({ rideToStart: true }); w.hero.y = 100; w.run(10); near(w.self.x, 100);
  w.hero.y = 180; w.run(1); assert.equal(w.k().moving, true); w.hero.y = 100; w.run(10); assert.ok(w.self.x > 100);
});
test('custom and blank words; warnings', () => {
  const w = world({ onMessage: 'go', offMessage: '', startMoving: false }); assert.ok(w.msg('go')); assert.equal(w.msg('off'), false);
  assert.ok(movingPlatform.warn!({ startMoving: false, onMessage: '' } as never)); assert.equal(movingPlatform.warn!({} as never), null);
});
test('held by a finger it stays still and goes on from where it is put down', () => {
  const w = world({ wait: 0 }); w.run(10); w.self.dragging = true; w.self.x = 500; w.self.y = 300; w.run(5); near(w.self.x, 500);
  w.self.dragging = false; w.run(1); near(w.self.x, 500 + 1.5, 0.01); near(w.self.y, 300);
});
test('frame-rate independent: 30 fps covers the same ground', () => {
  const w = world({ wait: 0 }); w.game.dt = 1 / 30; w.run(10); near(w.self.x, 100 + 30);
});
test('metadata: group, optional events, summary', () => {
  assert.equal(movingPlatform.group, '🏃 Moving'); assert.equal(movingPlatform.optional!.length, 3);
  assert.ok(movingPlatform.summary({} as never).includes('120'));
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`🛗 moving platform: ${passed} tests passed`);
