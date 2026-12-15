// scripts/test-crumblingPlatform.mts
// 🧱 Tests for the crumbling platform behaviour, without a browser:  npx tsx scripts/test-crumblingPlatform.mts
import assert from 'node:assert/strict';
import { crumblingPlatform } from '../src/behaviours/crumblingPlatform.ts';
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
  return { x, y, w, h, alive: true, visible: true, name, vars: {}, hspeed: 0, vspeed: 0, look: { sx: 1, sy: 1 } };
}
function world(settings: Record<string, any> = {}) {
  const s = { ...Object.fromEntries(crumblingPlatform.settings.map((d) => [d.key, d.default])), ...settings };
  const evs = crumblingPlatform.events(s, {} as never);
  const create = evs.find((e) => e.type === 'create')!, step = evs.find((e) => e.type === 'stepEnd')!;
  const self = box('Plat', 100, 200, 200, 20);
  const hero = box('Hero', 0, 0), rock = box('Rock', 0, 600); rock.vars.tags = ['heavy'];
  const everyone = [self, hero, rock];
  const sent: string[] = [];
  const game: any = {
    dt: 1 / 60, time: 1, vars: {}, names: {}, controlled: hero, instances: everyone, height: 600, width: 800,
    all: (n: string) => everyone.filter((o) => n.split(',').map((x) => x.trim()).includes(o.name)),
    send: (m: string) => sent.push(m),
  };
  compile(create)(self, game, null);
  const run = (n = 1) => { for (let i = 0; i < n; i++) { compile(step)(self, game, null); game.time += game.dt; } };
  const secs = (t: number) => run(Math.round(t * 60));
  const stand = (o: any, x = 150) => { o.x = x; o.y = 200 - o.h; o.vspeed = 0; };
  return { self, hero, rock, game, run, secs, sent, stand, k: () => self.vars._crm };
}

test('it compiles at every edge setting', () => {
  for (const bad of ['', 'x', -5, 99999, true, false, 0, null])
    for (const d of crumblingPlatform.settings) {
      const s: Record<string, any> = Object.fromEntries(crumblingPlatform.settings.map((e) => [e.key, e.default]));
      s[d.key] = bad;
      for (const e of crumblingPlatform.events(s, {} as never)) compile(e);
      crumblingPlatform.summary(s as never); crumblingPlatform.warn!(s as never);
    }
});
test('idle: nothing happens', () => {
  const w = world(); w.secs(2); assert.deepEqual(w.sent, []); assert.equal(w.self.x, 100); assert.equal(w.self.y, 200); assert.equal(w.self.visible, true);
});
test('create sets its variables', () => {
  const w = world(); assert.equal(w.self.vars.crumbling, false); assert.equal(w.self.vars.crumbled, false); assert.equal(w.k().state, 'idle');
});
test('standing for less than the delay does nothing', () => {
  const w = world({ delay: 1 }); w.stand(w.hero); w.secs(0.5); assert.deepEqual(w.sent, []); assert.equal(w.k().state, 'idle');
});
test('standing for the delay makes it tremble, told once', () => {
  const w = world({ delay: 0.5 }); w.stand(w.hero); w.secs(0.7);
  assert.equal(w.sent.filter((m) => m === 'trembling').length, 1); assert.equal(w.self.vars.crumbling, true);
});
test('stepping off resets the count', () => {
  const w = world({ delay: 1 }); w.stand(w.hero); w.secs(0.6); w.hero.x = 600; w.run(); assert.equal(w.k().stood, 0);
  w.stand(w.hero); w.secs(0.6); assert.deepEqual(w.sent, []);
});
test('trembling shakes it by at most `shake` px and puts it back', () => {
  const w = world({ delay: 0, shake: 3, respawn: 0 }); w.stand(w.hero); w.run(2);
  assert.equal(w.k().state, 'trembling');
  let max = 0; for (let i = 0; i < 10; i++) { w.run(); max = Math.max(max, Math.abs(w.self.x - 100)); } assert.ok(max <= 3 && max > 0, `max ${max}`);
});
test('shake 0 does not move it sideways', () => {
  const w = world({ delay: 0, shake: 0 }); w.stand(w.hero); w.secs(0.3); assert.equal(w.self.x, 100);
});
test('drop: it falls with gravity after trembling, told "crumbled"', () => {
  const w = world({ delay: 0, shake: 0 }); w.stand(w.hero); w.secs(0.6);
  assert.ok(w.sent.includes('crumbled')); assert.equal(w.k().state, 'falling'); const y1 = w.self.y; w.run(5); assert.ok(w.self.y > y1 + 5);
  const v1 = w.k().vy; w.run(3); assert.ok(w.k().vy > v1, 'it speeds up');
});
test('drop: it hides once off the bottom of the room', () => {
  const w = world({ delay: 0, shake: 0, respawn: 0 }); w.stand(w.hero); w.secs(5);
  assert.equal(w.self.visible, false); assert.equal(w.k().state, 'gone'); assert.equal(w.self.vars.crumbled, true); assert.equal(w.self.vars.crumbling, false);
});
test('vanish: it hides at once, no fall', () => {
  const w = world({ delay: 0, shake: 0, fall: 'vanish', respawn: 0 }); w.stand(w.hero); w.secs(0.6);
  assert.equal(w.self.visible, false); assert.equal(w.self.y, 200); assert.ok(w.sent.includes('crumbled')); assert.equal(w.self.vars.crumbled, true);
});
test('respawn: back whole at its original place, told "rebuilt"', () => {
  const w = world({ delay: 0, shake: 0, respawn: 2 }); w.stand(w.hero); w.secs(0.6); w.hero.x = 600; w.secs(6);
  assert.equal(w.self.visible, true); assert.equal(w.self.x, 100); assert.equal(w.self.y, 200); assert.ok(w.sent.includes('rebuilt'));
  assert.equal(w.self.vars.crumbled, false); assert.equal(w.k().state, 'idle');
});
test('vanish with respawn: back after about respawn seconds, not before', () => {
  const w = world({ delay: 0, shake: 0, fall: 'vanish', respawn: 2 }); w.hero.x = 600; w.stand(w.hero); w.secs(0.6); w.hero.x = 600;
  w.secs(1.5); assert.equal(w.self.visible, false); w.secs(1); assert.equal(w.self.visible, true);
});
test('respawn 0: it never comes back', () => {
  const w = world({ delay: 0, shake: 0, fall: 'vanish', respawn: 0 }); w.stand(w.hero); w.secs(0.6); w.hero.x = 600; w.secs(100);
  assert.equal(w.self.visible, false); assert.ok(!w.sent.includes('rebuilt'));
});
test('it can crumble again after it is rebuilt', () => {
  const w = world({ delay: 0, shake: 0, fall: 'vanish', respawn: 1 }); w.stand(w.hero); w.secs(0.6); w.hero.x = 600; w.secs(1.2);
  w.stand(w.hero); w.secs(0.6); assert.equal(w.sent.filter((m) => m === 'crumbled').length, 2);
});
test('once trembling it crumbles even if the node steps off', () => {
  const w = world({ delay: 0, shake: 0, fall: 'vanish', respawn: 0 }); w.stand(w.hero); w.run(2); w.hero.x = 600; w.secs(0.6); assert.equal(w.self.visible, false);
});
test('hero default: another node standing on it does nothing', () => {
  const w = world({ delay: 0 }); w.stand(w.rock); w.secs(1); assert.deepEqual(w.sent, []);
});
test('everything: any node counts', () => {
  const w = world({ who: 'everything', delay: 0 }); w.stand(w.rock); w.secs(0.1); assert.ok(w.sent.includes('trembling'));
});
test('tag: only the tagged node counts', () => {
  const w = world({ who: 'tag', tag: 'Rock', delay: 0 }); w.stand(w.hero); w.secs(0.5); assert.deepEqual(w.sent, []);
  w.stand(w.rock); w.secs(0.1); assert.ok(w.sent.includes('trembling'));
});
test('a node beside, inside or rising through it does not count', () => {
  let w = world({ delay: 0 }); w.hero.x = 150; w.hero.y = 100; w.secs(1); assert.deepEqual(w.sent, [], 'high over');
  w = world({ delay: 0 }); w.stand(w.hero); w.hero.vspeed = -3; w.secs(1); assert.deepEqual(w.sent, [], 'rising');
  w = world({ delay: 0 }); w.stand(w.hero, 400); w.secs(1); assert.deepEqual(w.sent, [], 'beside');
});
test('summary and warn read sensibly', () => {
  assert.match(crumblingPlatform.summary({ delay: 1, respawn: 0, fall: 'vanish' } as never), /vanishes · never back/);
  assert.ok(crumblingPlatform.warn!({ who: 'tag', tag: '' } as never));
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`✅ crumblingPlatform: ${passed} tests passed`);
