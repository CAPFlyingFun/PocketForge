// scripts/test-slipperySurface.mts
// 🧊 Tests for the slippery surface behaviour, without a browser:  npx tsx scripts/test-slipperySurface.mts
import assert from 'node:assert/strict';
import { slipperySurface } from '../src/behaviours/slipperySurface.ts';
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
  const s = { ...Object.fromEntries(slipperySurface.settings.map((d) => [d.key, d.default])), ...settings };
  const evs = slipperySurface.events(s, {} as never);
  const create = evs.find((e) => e.type === 'create')!, step = evs.find((e) => e.type === 'step')!;
  const self = box('Ice', 100, 200, 200, 20);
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
  /** Stand o on the ice's top. */
  const stand = (o: any, x = 150) => { o.x = x; o.y = 200 - o.h; o.vspeed = 0; };
  /** A platformer's own run: its speed moves toward `want` by at most `rate` a frame (what the game's Platformer does). */
  const drive = (o: any, want: number, rate: number) => { o.hspeed = want > o.hspeed ? Math.min(want, o.hspeed + rate) : Math.max(want, o.hspeed - rate); };
  /** n frames: the hero's own movement, then the ice (the Platformer's step ran first). */
  const frames = (o: any, want: number, rate: number, n: number) => { for (let i = 0; i < n; i++) { drive(o, want, rate); run(); } };
  return { self, hero, rock, game, run, sent, stand, drive, frames, evs, k: () => self.vars._ice };
}

test('it compiles at every edge setting', () => {
  for (const bad of ['', 'x', -5, 99999, true, false, 0, null])
    for (const d of slipperySurface.settings) {
      const s: Record<string, any> = Object.fromEntries(slipperySurface.settings.map((e) => [e.key, e.default]));
      s[d.key] = bad;
      for (const e of slipperySurface.events(s, {} as never)) compile(e);
      slipperySurface.summary(s as never); slipperySurface.warn!(s as never);
    }
});
test('idle: nothing happens', () => {
  const w = world(); w.run(3); assert.deepEqual(w.sent, []); assert.equal(w.self.vars.slipping, false); assert.equal(w.hero.hspeed, 0);
});
test('off the ice: speed is its own (full rate)', () => {
  const w = world(); w.hero.x = 500; w.hero.y = 180; w.frames(w.hero, 5, 1, 3); assert.equal(w.hero.hspeed, 3);
  assert.equal(w.hero.vars.slipping, undefined); assert.deepEqual(w.sent, []);
});
test('on the ice it speeds up only by grip of the usual rate', () => {
  const w = world({ grip: 0.1 }); w.stand(w.hero); w.run(); // steps on
  w.frames(w.hero, 5, 1, 1);
  assert.ok(Math.abs(w.hero.hspeed - 0.1) < 1e-9, `got ${w.hero.hspeed}`);
  w.frames(w.hero, 5, 1, 1);
  assert.ok(w.hero.hspeed > 0.1 && w.hero.hspeed < 0.3, `got ${w.hero.hspeed}`);
});
test('it takes a long time to reach full speed', () => {
  const ice = world({ grip: 0.05, maxSlide: 50 }); ice.stand(ice.hero); ice.run(); ice.frames(ice.hero, 5, 1, 20);
  const plain = world(); plain.hero.x = 500; plain.hero.y = 180; plain.frames(plain.hero, 5, 1, 20);
  assert.equal(plain.hero.hspeed, 5); assert.ok(ice.hero.hspeed < 2, `ice ${ice.hero.hspeed}`);
});
test('letting go: it keeps sliding, and slows slowly', () => {
  const w = world({ grip: 0.05, maxSlide: 50 }); w.stand(w.hero); w.run(); w.hero.hspeed = 4; w.hero.vars._icePrev = 4;
  w.frames(w.hero, 0, 1, 10);
  assert.ok(w.hero.hspeed > 3 && w.hero.hspeed < 4, `got ${w.hero.hspeed}`);
  w.frames(w.hero, 0, 1, 200); assert.ok(w.hero.hspeed < 0.05, 'stops in the end');
});
test('the share of a change that gets through is exactly grip, for any grip', () => {
  for (const g of [0.02, 0.25, 0.5, 1]) {
    const w = world({ grip: g, maxSlide: 100 }); w.stand(w.hero); w.run(); w.hero.vars._icePrev = 2; w.hero.hspeed = 4; w.run();
    assert.ok(Math.abs(w.hero.hspeed - (2 + 2 * g)) < 1e-9, `grip ${g}: ${w.hero.hspeed}`);
  }
});
test('grip 1 is no ice; grip below 0.02 is read as 0.02', () => {
  let w = world({ grip: 1 }); w.stand(w.hero); w.run(); w.frames(w.hero, 5, 1, 3); assert.equal(w.hero.hspeed, 3);
  w = world({ grip: 0.0001, maxSlide: 100 }); w.stand(w.hero); w.run(); w.hero.vars._icePrev = 0; w.hero.hspeed = 10; w.run();
  assert.ok(Math.abs(w.hero.hspeed - 0.2) < 1e-9, `got ${w.hero.hspeed}`);
});
test('maxSlide caps its sideways speed, both ways', () => {
  let w = world({ grip: 1, maxSlide: 3 }); w.stand(w.hero); w.run(); w.hero.hspeed = 9; w.run(); assert.equal(w.hero.hspeed, 3);
  w = world({ grip: 1, maxSlide: 3 }); w.stand(w.hero); w.run(); w.hero.hspeed = -9; w.run(); assert.equal(w.hero.hspeed, -3);
});
test('slipping / left the ice: told once each, and the variables follow', () => {
  const w = world(); w.stand(w.hero); w.run(4);
  assert.deepEqual(w.sent, [['slipping', w.self]]); assert.equal(w.self.vars.slipping, true); assert.equal(w.hero.vars.slipping, true); assert.equal(w.self.vars.lastSlider, w.hero);
  w.hero.x = 600; w.run(3);
  assert.deepEqual(w.sent, [['slipping', w.self], ['left the ice', w.self]]); assert.equal(w.self.vars.slipping, false); assert.equal(w.hero.vars.slipping, false);
  assert.equal(w.hero.vars._icePrev, undefined);
});
test('stepping on keeps the speed it had; stepping off leaves it alone', () => {
  const w = world({ maxSlide: 50 }); w.hero.x = 150; w.hero.y = 150; w.hero.hspeed = 5; w.run(); assert.equal(w.hero.hspeed, 5, 'not on the ice yet (in the air)');
  w.stand(w.hero); w.run(); assert.equal(w.hero.hspeed, 5);
  w.hero.x = 600; w.run(); assert.equal(w.hero.hspeed, 5);
});
test('topOnly: beside or inside the ice does nothing; off, a touch from the side counts', () => {
  let w = world(); w.hero.x = 150; w.hero.y = 205; w.run(); assert.deepEqual(w.sent, [], 'inside it');
  w = world(); w.hero.x = 150; w.hero.y = 100; w.run(); assert.deepEqual(w.sent, [], 'high over it');
  w = world(); w.stand(w.hero); w.hero.vspeed = -3; w.run(); assert.deepEqual(w.sent, [], 'rising');
  w = world({ topOnly: false }); w.hero.x = 85; w.hero.y = 205; w.run(); assert.equal(w.sent.length, 1, 'side touch counts');
});
test('a platformer in the air does not slip; on the ground it does', () => {
  let w = world(); w.stand(w.hero); w.hero.vars._plat = { ground: false }; w.run(); assert.deepEqual(w.sent, []);
  w = world(); w.stand(w.hero); w.hero.vars._plat = { ground: true }; w.run(); assert.equal(w.sent.length, 1);
});
test('a speed of exactly 0 (a wall) is let be and forgets the old speed', () => {
  const w = world({ grip: 0.05, maxSlide: 50 }); w.stand(w.hero); w.run(); w.hero.vars._icePrev = 5; w.hero.hspeed = 0; w.run();
  assert.equal(w.hero.hspeed, 0); assert.equal(w.hero.vars._icePrev, 0);
  w.frames(w.hero, -5, 1, 1); assert.ok(w.hero.hspeed < 0 && w.hero.hspeed > -0.1, `turns from rest, not from the old speed: ${w.hero.hspeed}`);
});
test('who: hero by default; everything takes a rock; a name or tag picks its own', () => {
  let w = world(); w.stand(w.rock); w.rock.y = 200 - w.rock.h; w.run(); assert.deepEqual(w.sent, [], 'rock ignored');
  w = world({ who: 'everything' }); w.stand(w.rock); w.run(); assert.equal(w.sent.length, 1);
  w = world({ who: 'tag', tag: 'Rock' }); w.stand(w.hero); w.stand(w.rock, 200); w.run(); assert.equal(w.sent.length, 1); assert.equal(w.rock.vars.slipping, true); assert.equal(w.hero.vars.slipping, undefined);
  assert.ok(slipperySurface.warn!({ who: 'tag', tag: '' } as never)); assert.ok(slipperySurface.warn!({ maxSlide: 0 } as never)); assert.equal(slipperySurface.warn!({} as never), null);
});
test('two on the ice at once: each tracked on its own', () => {
  const w = world({ who: 'everything', grip: 0.5, maxSlide: 50 }); w.stand(w.hero, 110); w.stand(w.rock, 200); w.run();
  w.hero.hspeed = 4; w.rock.hspeed = -2; w.run();
  assert.ok(Math.abs(w.hero.hspeed - 2) < 1e-9 && Math.abs(w.rock.hspeed + 1) < 1e-9, `${w.hero.hspeed} ${w.rock.hspeed}`);
  assert.equal(w.sent.length, 2);
});
test('a hidden or dead surface / traveller does nothing; the ice going away lets go', () => {
  let w = world(); w.self.visible = false; w.stand(w.hero); w.run(); assert.deepEqual(w.sent, []);
  w = world(); w.hero.alive = false; w.stand(w.hero); w.run(); assert.deepEqual(w.sent, []);
  w = world(); w.stand(w.hero); w.run(); w.self.visible = false; w.run(); assert.equal(w.sent[1][0], 'left the ice'); assert.equal(w.hero.vars.slipping, false);
});
test('summary, group, icon, id and optional events', () => {
  assert.equal(slipperySurface.group, '🏃 Moving'); assert.equal(slipperySurface.id, 'slipperySurface'); assert.equal(slipperySurface.icon, '🧊'); assert.equal(slipperySurface.name, 'Slippery surface');
  assert.match(slipperySurface.summary({ grip: 0.1, maxSlide: 8 } as never), /grip 0\.1.*max 8 px\/frame.*top only/);
  assert.deepEqual(slipperySurface.optional!.map((o) => o.key), ['slipping', 'left the ice']);
  for (const o of slipperySurface.optional!) assert.ok(o.make());
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`🧊 slippery surface: ${passed} tests passed`);
