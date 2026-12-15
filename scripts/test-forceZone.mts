// scripts/test-forceZone.mts
// 🌬️ Tests for the force zone behaviour, without a browser:  npx tsx scripts/test-forceZone.mts
import assert from 'node:assert/strict';
import { forceZone } from '../src/behaviours/forceZone.ts';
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
  const b: any = { x, y, w, h, alive: true, name, vars: {}, hspeed: 0, vspeed: 0, visible: true };
  Object.defineProperty(b, 'cx', { get: () => b.x + b.w / 2 });
  Object.defineProperty(b, 'cy', { get: () => b.y + b.h / 2 });
  b.touches = (o: any) => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h;
  return b;
}

function world(settings: Record<string, any> = {}) {
  const s = { ...Object.fromEntries(forceZone.settings.map((d) => [d.key, d.default])), ...settings };
  const evs = forceZone.events(s, {} as never);
  const create = evs.find((e) => e.type === 'create')!, step = evs.find((e) => e.type === 'step')!;
  const self = box('Zone', 100, 100, 100, 100);
  const hero = box('Hero', 120, 120), rock = box('Rock', 150, 150), far = box('Rock', 600, 600);
  rock.tag = 'light';
  const everyone = [self, hero, rock, far];
  const sent: [string, unknown][] = [];
  const game: any = {
    dt: 1 / 60, time: 0, vars: {}, names: {}, controlled: hero, instances: everyone,
    all: (n: string) => everyone.filter((o) => n.split(',').map((x) => x.trim()).some((t) => t === o.name || t === o.tag)),
    send: (m: string, to?: unknown) => sent.push([m, to]),
  };
  compile(create)(self, game, null);
  const run = (n = 1) => { for (let i = 0; i < n; i++) { compile(step)(self, game, null); game.time += game.dt; } };
  const msg = (word: string) => { const ev = evs.find((e) => e.type === 'message' && e.param === word); assert.ok(ev, `no event for "${word}"`); compile(ev!)(self, game, null); };
  return { self, hero, rock, far, game, run, sent, words: () => sent.map((x) => x[0]), msg, evs, z: () => self.vars._zone };
}

test('it compiles at every edge setting', () => {
  for (const bad of ['', 'x', -5, 99999, true, false])
    for (const d of forceZone.settings)
      for (const mode of ['push', 'drift', 'updraft', 'pull-to-centre']) {
        const s: Record<string, any> = Object.fromEntries(forceZone.settings.map((e) => [e.key, e.default]));
        s[d.key] = bad; s.mode = d.key === 'mode' ? bad : mode; s.gust = d.key === 'gust' ? bad : 1; s.onMessage = 'go'; s.offMessage = 'stop';
        for (const e of forceZone.events(s, {} as never)) compile(e);
      }
});
test('push: adds force to hspeed each frame, default right 0.15', () => {
  const w = world(); w.run(2); assert.ok(Math.abs(w.hero.hspeed - 0.3) < 1e-9); assert.equal(w.hero.vspeed, 0);
  assert.equal(w.rock.hspeed, 0, 'default pushes the hero only');
});
test('angle: 90 is up (negative vspeed), 180 left', () => {
  const w = world({ angle: 90, force: 1 }); w.run(); assert.ok(Math.abs(w.hero.vspeed + 1) < 1e-9); assert.ok(Math.abs(w.hero.hspeed) < 1e-9);
  const v = world({ angle: 180, force: 1 }); v.run(); assert.ok(Math.abs(v.hero.hspeed + 1) < 1e-9);
});
test('outside the zone nothing is pushed', () => {
  const w = world(); w.hero.x = 500; w.run(3); assert.equal(w.hero.hspeed, 0);
});
test('who: everything pushes all inside, not outside, not itself', () => {
  const w = world({ who: 'everything' }); w.run(); assert.ok(w.hero.hspeed > 0 && w.rock.hspeed > 0); assert.equal(w.far.hspeed, 0); assert.equal(w.self.hspeed, 0);
});
test('who: a tag or node name pushes only those', () => {
  const w = world({ who: 'light' }); w.run(); assert.ok(w.rock.hspeed > 0); assert.equal(w.hero.hspeed, 0);
});
test('drift: carries x / y directly and leaves speed alone', () => {
  const w = world({ mode: 'drift', speed: 2, angle: 0 }); w.run(3); assert.ok(Math.abs(w.hero.x - 126) < 1e-9); assert.equal(w.hero.hspeed, 0);
  const u = world({ mode: 'drift', speed: 1, angle: 270 }); u.run(2); assert.ok(Math.abs(u.hero.y - 122) < 1e-9, 'down is +y');
});
test('drift carries a platformer rider at full speed through friction', () => {
  const w = world({ mode: 'drift', speed: 1.5 }); w.hero.vars._plat = {}; const x0 = w.hero.x;
  for (let i = 0; i < 10; i++) { w.run(); w.hero.hspeed *= 0.5; } // friction acting on its own speed
  assert.ok(Math.abs(w.hero.x - x0 - 15) < 1e-9);
});
test('updraft lifts and stops at the cap', () => {
  const w = world({ mode: 'updraft', force: 0.5 }); w.run(); assert.ok(Math.abs(w.hero.vspeed + 0.5) < 1e-9);
  w.run(200); assert.ok(Math.abs(w.hero.vspeed + 15) < 1e-9, 'capped at force x 30'); w.hero.vspeed = -40; w.run(); assert.equal(w.hero.vspeed, -40, 'faster is left alone');
});
test('pull to centre: accelerates toward the middle, never past it in one step', () => {
  const w = world({ mode: 'pull-to-centre', force: 0.2 }); w.hero.x = 190; w.hero.y = 140; w.run(); // hero centre (200,150); zone centre (150,150)
  assert.ok(Math.abs(w.hero.hspeed + 0.2) < 1e-9); assert.ok(Math.abs(w.hero.vspeed) < 1e-9);
  const c = world({ mode: 'pull-to-centre', force: 5 }); c.hero.x = 140; c.hero.y = 140; c.run(); assert.ok(Math.abs(c.hero.hspeed) < 1e-9, 'already at the centre');
});
test('gusts: on for N s, off for N s', () => {
  const w = world({ gust: 1 }); w.run(30); const a = w.hero.hspeed; assert.ok(a > 0);
  w.game.time = 1.2; w.run(10); assert.equal(w.hero.hspeed, a, 'off in the second second');
  w.game.time = 2.1; w.run(); assert.ok(w.hero.hspeed > a, 'on again');
});
test('messages switch it off and on; startOn false starts off', () => {
  const w = world({ onMessage: 'go', offMessage: 'stop' }); w.run(); const a = w.hero.hspeed; w.msg('stop'); w.run(5); assert.equal(w.hero.hspeed, a);
  w.msg('go'); w.run(); assert.ok(w.hero.hspeed > a);
  const v = world({ startOn: false, onMessage: 'go' }); v.run(3); assert.equal(v.hero.hspeed, 0); v.msg('go'); v.run(); assert.ok(v.hero.hspeed > 0);
});
test('entered zone / left zone are sent once each, to the zone', () => {
  const w = world(); w.hero.x = 500; w.run(); assert.deepEqual(w.sent, []);
  w.hero.x = 120; w.run(3); assert.deepEqual(w.words(), ['entered zone']); assert.equal(w.sent[0][1], w.self);
  w.hero.x = 500; w.run(2); assert.deepEqual(w.words(), ['entered zone', 'left zone']);
});
test('dead nodes are not pushed, and a switched-off zone still reports entering', () => {
  const w = world({ who: 'everything' }); w.rock.alive = false; w.run(); assert.equal(w.rock.hspeed, 0);
  const v = world({ startOn: false }); v.run(); assert.deepEqual(v.words(), ['entered zone']);
});
test('warn, summary and optional events', () => {
  assert.ok(forceZone.warn!({ force: 0 } as never, {} as never)); assert.equal(forceZone.warn!({} as never, {} as never), null);
  assert.ok(forceZone.summary!({ mode: 'drift', speed: 2 } as never, {} as never).includes('2 px/frame'));
  assert.equal(forceZone.optional!.length, 2);
  for (const o of forceZone.optional!) assert.equal(o.make().type, 'message');
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`✔ forceZone: ${passed} tests passed`);
