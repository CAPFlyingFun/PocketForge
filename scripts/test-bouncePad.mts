// scripts/test-bouncePad.mts
// 🟡 Tests for the bounce pad behaviour, without a browser:  npx tsx scripts/test-bouncePad.mts
import assert from 'node:assert/strict';
import { bouncePad } from '../src/behaviours/bouncePad.ts';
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
  const b: any = { x, y, w, h, alive: true, visible: true, name, vars: {}, hspeed: 0, vspeed: 0, yprevious: y, look: { sx: 1, sy: 1 } };
  return b;
}

function world(settings: Record<string, any> = {}) {
  const s = { ...Object.fromEntries(bouncePad.settings.map((d) => [d.key, d.default])), ...settings };
  const evs = bouncePad.events(s, {} as never);
  const create = evs.find((e) => e.type === 'create')!, step = evs.find((e) => e.type === 'step')!;
  const end = evs.find((e) => e.type === 'stepEnd');
  const self = box('Pad', 100, 200, 40, 20);
  const hero = box('Hero', 0, 0), rock = box('Rock', 0, 600); rock.vars.tags = ['heavy'];
  const everyone = [self, hero, rock];
  const sent: [string, unknown][] = [];
  const game: any = {
    dt: 0.1, time: 1, vars: {}, names: {}, controlled: hero, instances: everyone,
    all: (n: string) => everyone.filter((o) => n.split(',').map((x) => x.trim()).includes(o.name)),
    send: (m: string, to?: unknown) => sent.push([m, to]),
  };
  compile(create)(self, game, null);
  const run = (n = 1) => { for (let i = 0; i < n; i++) { compile(step)(self, game, null); if (end) { self.look = { sx: 1, sy: 1 }; compile(end)(self, game, null); } game.time += game.dt; } };
  /** Put o standing / landing on the pad's top. */
  const land = (o: any, vs = 5, prevAbove = true) => { o.x = 110; o.y = 200 - o.h + 1; o.yprevious = prevAbove ? 200 - o.h - 10 : 210; o.vspeed = vs; };
  return { self, hero, rock, game, run, sent, land, evs, k: () => self.vars._bp };
}

test('it compiles at every edge setting', () => {
  for (const bad of ['', 'x', -5, 99999, true, false, 0])
    for (const d of bouncePad.settings) {
      const s: Record<string, any> = Object.fromEntries(bouncePad.settings.map((e) => [e.key, e.default]));
      s[d.key] = bad;
      for (const e of bouncePad.events(s, {} as never)) compile(e);
    }
});
test('idle: nothing happens', () => {
  const w = world(); w.run(3); assert.deepEqual(w.sent, []); assert.equal(w.hero.vspeed, 0);
});
test('landing launches straight up at the power, and says bounced', () => {
  const w = world(); w.land(w.hero); w.run();
  assert.equal(w.hero.vspeed, -16); assert.equal(w.hero.hspeed, 0);
  assert.deepEqual(w.sent, [['bounced', w.self]]); assert.equal(w.self.vars.lastBouncer, w.hero);
});
test('power and angle: 0 is right, 180 left, 45 diagonal up-right', () => {
  let w = world({ launchPower: 10, angle: 0 }); w.land(w.hero); w.run(); assert.equal(w.hero.hspeed, 10); assert.equal(w.hero.vspeed, 5, 'vertical left alone');
  w = world({ launchPower: 10, angle: 180 }); w.land(w.hero); w.run(); assert.equal(w.hero.hspeed, -10);
  w = world({ launchPower: 10, angle: 45 }); w.land(w.hero); w.run();
  assert.ok(Math.abs(w.hero.hspeed - 7.071) < 0.01 && Math.abs(w.hero.vspeed + 7.071) < 0.01);
});
test('keepSpeed: sideways run kept for an up pad; off replaces the whole speed', () => {
  let w = world(); w.land(w.hero); w.hero.hspeed = 4; w.run(); assert.equal(w.hero.hspeed, 4);
  w = world({ keepSpeed: false }); w.land(w.hero); w.hero.hspeed = 4; w.run(); assert.equal(w.hero.hspeed, 0); assert.equal(w.hero.vspeed, -16);
});
test('fromAbove: falling onto the top works; rising, or from the side, does not', () => {
  let w = world({ fromAbove: true }); w.land(w.hero); w.run(); assert.equal(w.hero.vspeed, -16);
  w = world({ fromAbove: true }); w.land(w.hero, -3); w.run(); assert.equal(w.hero.vspeed, -3, 'moving up');
  w = world({ fromAbove: true }); w.land(w.hero, 5, false); w.run(); assert.equal(w.hero.vspeed, 5, 'was already inside');
  w = world(); w.land(w.hero, -3, false); w.run(); assert.equal(w.hero.vspeed, -16, 'without it, any touch launches');
});
test('no touch: nothing; beside the pad: nothing', () => {
  const w = world(); w.hero.x = 300; w.hero.y = 200; w.run(); assert.deepEqual(w.sent, []);
});
test('cooldown: the pad waits, then works again', () => {
  const w = world({ cooldown: 1 }); w.land(w.hero); w.run(); assert.equal(w.sent.length, 1);
  w.land(w.hero); w.run(3); assert.equal(w.sent.length, 1, 'still cooling'); assert.equal(w.hero.vspeed, 5);
  w.game.time += 2; w.run(); assert.equal(w.sent.length, 2);
  assert.equal(world().k().next, 0);
});
test('who: hero by default; everything takes a rock; a name or tag picks its own', () => {
  let w = world(); w.land(w.rock); w.run(); assert.equal(w.rock.vspeed, 5, 'rock ignored');
  w = world({ who: 'everything' }); w.land(w.rock); w.run(); assert.equal(w.rock.vspeed, -16);
  w = world({ who: 'tag', tag: 'Rock' }); w.land(w.hero); w.land(w.rock); w.run(); assert.equal(w.rock.vspeed, -16); assert.equal(w.hero.vspeed, 5);
  assert.ok(bouncePad.warn!({ who: 'tag', tag: '' } as never)); assert.ok(bouncePad.warn!({ launchPower: 0 } as never)); assert.equal(bouncePad.warn!({} as never), null);
});
test('a platformer character is told it left the ground', () => {
  const w = world(); w.hero.vars._plat = { ground: true, on: 'floor', jumping: true, groundAt: 1 }; w.land(w.hero); w.run();
  const p = w.hero.vars._plat; assert.equal(p.ground, false); assert.equal(p.on, null); assert.equal(p.jumping, false); assert.ok(p.groundAt < -1e8);
});
test('squash: drawn only, shorter and wider, then back to nothing', () => {
  const w = world({ squash: 40, cooldown: 5 }); w.land(w.hero); w.run(2);
  assert.ok(w.self.look.sy < 1 && w.self.look.sx > 1, 'squashed'); assert.equal(w.self.w, 40); assert.equal(w.self.h, 20);
  w.game.time += 1; w.run(); assert.deepEqual(w.self.look, { sx: 1, sy: 1 }, 'back');
  const z = world({ squash: 0 }); assert.equal(z.evs.filter((e) => e.type === 'stepEnd').length, 0);
});
test('a hidden pad or dead traveller does nothing', () => {
  let w = world(); w.self.visible = false; w.land(w.hero); w.run(); assert.deepEqual(w.sent, []);
  w = world(); w.hero.alive = false; w.land(w.hero); w.run(); assert.deepEqual(w.sent, []);
});
test('summary, group, icon and optional events', () => {
  assert.equal(bouncePad.group, '🏃 Moving'); assert.equal(bouncePad.id, 'bouncePad');
  assert.match(bouncePad.summary({ launchPower: 20, fromAbove: true } as never), /20 px\/frame.*from above/);
  assert.deepEqual(bouncePad.optional!.map((o) => o.key), ['bounced']);
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`🟡 bounce pad: ${passed} tests passed`);
