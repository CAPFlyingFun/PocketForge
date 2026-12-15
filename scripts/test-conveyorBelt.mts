// scripts/test-conveyorBelt.mts
// ➡️ Tests for the conveyor belt behaviour, without a browser:  npx tsx scripts/test-conveyorBelt.mts
import assert from 'node:assert/strict';
import { conveyorBelt } from '../src/behaviours/conveyorBelt.ts';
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
  return { x, y, w, h, alive: true, visible: true, name, vars: {}, hspeed: 0, vspeed: 0, yprevious: y, look: { sx: 1, sy: 1 } };
}

function world(settings: Record<string, any> = {}) {
  const s = { ...Object.fromEntries(conveyorBelt.settings.map((d) => [d.key, d.default])), ...settings };
  const evs = conveyorBelt.events(s, {} as never);
  const create = evs.find((e) => e.type === 'create')!, step = evs.find((e) => e.type === 'step')!;
  const self = box('Belt', 100, 200, 200, 20);
  const hero = box('Hero', 0, 0), rock = box('Rock', 0, 600); rock.vars.tags = ['heavy'];
  const everyone = [self, hero, rock];
  const sent: [string, unknown][] = [];
  const game: any = {
    dt: 1 / 60, time: 1, vars: {}, names: {}, controlled: hero, instances: everyone,
    all: (n: string) => everyone.filter((o) => n.split(',').map((x) => x.trim()).includes(o.name)),
    send: (m: string, to?: unknown) => sent.push([m, to]),
  };
  compile(create)(self, game, null);
  const run = (n = 1) => { for (let i = 0; i < n; i++) { compile(step)(self, game, null); game.time += game.dt; } };
  const stand = (o: any, x = 150) => { o.x = x; o.y = 200 - o.h; o.vspeed = 0; };
  return { self, hero, rock, game, run, sent, stand, evs };
}

test('it compiles at every edge setting', () => {
  for (const bad of ['', 'x', -5, 99999, true, false, 0, null])
    for (const d of conveyorBelt.settings) {
      const s: Record<string, any> = Object.fromEntries(conveyorBelt.settings.map((e) => [e.key, e.default]));
      s[d.key] = bad;
      for (const e of conveyorBelt.events(s, {} as never)) compile(e);
      conveyorBelt.summary(s as never); conveyorBelt.warn!(s as never);
    }
});
test('idle: nothing happens', () => {
  const w = world(); w.run(3); assert.deepEqual(w.sent, []); assert.equal(w.self.vars.carrying, false); assert.equal(w.hero.x, 0);
});
test('create sets direction var and carrying false', () => {
  assert.equal(world().self.vars.direction, 'right'); assert.equal(world({ direction: 'left' }).self.vars.direction, 'left');
});
test('standing on top: carried right by speed each frame', () => {
  const w = world({ speed: 3 }); w.stand(w.hero); w.run(4); assert.equal(w.hero.x, 150 + 12);
});
test('direction left carries left', () => {
  const w = world({ direction: 'left' }); w.stand(w.hero); w.run(5); assert.equal(w.hero.x, 140);
});
test('default speed is 2', () => {
  const w = world(); w.stand(w.hero); w.run(); assert.equal(w.hero.x, 152);
});
test('off the belt: not moved', () => {
  const w = world(); w.hero.x = 500; w.hero.y = 180; w.run(3); assert.equal(w.hero.x, 500); assert.deepEqual(w.sent, []);
});
test('top only: beside or under it is not carried; off top-only, touching is', () => {
  let w = world(); w.hero.x = 150; w.hero.y = 205; w.run(); assert.equal(w.hero.x, 150);
  w = world({ topOnly: false }); w.hero.x = 150; w.hero.y = 205; w.run(); assert.equal(w.hero.x, 152);
});
test('a rising node is not carried (top only)', () => {
  const w = world(); w.stand(w.hero); w.hero.vspeed = -5; w.run(); assert.equal(w.hero.x, 150);
});
test('a platformer in the air is not carried; on the ground it is', () => {
  const w = world(); w.stand(w.hero); w.hero.vars._plat = { ground: false }; w.run(); assert.equal(w.hero.x, 150);
  w.hero.vars._plat.ground = true; w.run(); assert.equal(w.hero.x, 152);
});
test('a wall in the way stops the carry that way only', () => {
  const w = world(); w.stand(w.hero); w.hero.vars._plat = { ground: true, wall: 1 }; w.run(); assert.equal(w.hero.x, 150);
  w.hero.vars._plat.wall = -1; w.run(); assert.equal(w.hero.x, 152);
});
test('messages: carrying once on stepping on, none while it stays', () => {
  const w = world(); w.stand(w.hero); w.run(5); assert.equal(w.sent.filter((m) => m[0] === 'carrying').length, 1);
  assert.equal(w.self.vars.carrying, true); assert.equal(w.hero.vars.carrying, true); assert.equal(w.self.vars.lastCarried, w.hero);
});
test('stepping off clears carrying and a new step-on sends again', () => {
  const w = world(); w.stand(w.hero); w.run(); w.hero.y = 0; w.run();
  assert.equal(w.self.vars.carrying, false); assert.equal(w.hero.vars.carrying, false);
  w.stand(w.hero); w.run(); assert.equal(w.sent.filter((m) => m[0] === 'carrying').length, 2);
});
test('reverseEvery 0: never reverses', () => {
  const w = world(); w.stand(w.hero); w.hero.x = 150; w.run(600); assert.equal(w.sent.filter((m) => m[0] === 'reversed').length, 0);
});
test('reverseEvery flips direction periodically and sends reversed', () => {
  const w = world({ reverseEvery: 1 }); w.hero.x = 500; w.hero.y = 0;
  w.run(62); assert.equal(w.self.vars.direction, 'left'); assert.equal(w.sent.filter((m) => m[0] === 'reversed').length, 1);
  w.run(62); assert.equal(w.self.vars.direction, 'right'); assert.equal(w.sent.filter((m) => m[0] === 'reversed').length, 2);
});
test('a reversed belt carries the other way', () => {
  const w = world({ reverseEvery: 1, speed: 1 }); w.stand(w.hero); w.run(30); const a = w.hero.x; assert.ok(a > 150);
  w.run(90); assert.ok(w.hero.x < a, `${w.hero.x} < ${a}`);
});
test('who: hero by default; everything takes a rock; a tag picks its own', () => {
  let w = world(); w.stand(w.rock); w.run(); assert.equal(w.rock.x, 150);
  w = world({ who: 'everything' }); w.stand(w.rock); w.run(); assert.equal(w.rock.x, 152);
  w = world({ who: 'tag', tag: 'Rock' }); w.stand(w.hero); w.stand(w.rock, 200); w.run(); assert.equal(w.rock.x, 202); assert.equal(w.hero.x, 150);
  assert.ok(conveyorBelt.warn!({ who: 'tag', tag: '' } as never)); assert.ok(conveyorBelt.warn!({ speed: 0 } as never)); assert.equal(conveyorBelt.warn!({} as never), null);
});
test('two on the belt are each carried once', () => {
  const w = world({ who: 'everything' }); w.stand(w.hero, 110); w.stand(w.rock, 200); w.run(); assert.equal(w.hero.x, 112); assert.equal(w.rock.x, 202); assert.equal(w.sent.length, 2);
});
test('a hidden or dead belt / traveller does nothing', () => {
  let w = world(); w.self.visible = false; w.stand(w.hero); w.run(); assert.equal(w.hero.x, 150);
  w = world(); w.hero.alive = false; w.stand(w.hero); w.run(); assert.equal(w.hero.x, 150);
});
test('summary, group, icon, id and optional events', () => {
  assert.equal(conveyorBelt.group, '🏃 Moving'); assert.equal(conveyorBelt.id, 'conveyorBelt'); assert.equal(conveyorBelt.icon, '➡️'); assert.equal(conveyorBelt.name, 'Conveyor belt');
  assert.match(conveyorBelt.summary({ speed: 3, direction: 'left', reverseEvery: 5 } as never), /3 px\/frame left.*every 5s.*top only/);
  assert.deepEqual(conveyorBelt.optional!.map((o) => o.key), ['carrying', 'reversed']);
  for (const o of conveyorBelt.optional!) assert.ok(o.make());
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`➡️ conveyor belt: ${passed} tests passed`);
