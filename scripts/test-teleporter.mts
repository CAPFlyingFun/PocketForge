// scripts/test-teleporter.mts
// 🌀 Tests for the teleporter behaviour, without a browser:  npx tsx scripts/test-teleporter.mts
import assert from 'node:assert/strict';
import { teleporter } from '../src/behaviours/teleporter.ts';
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
  const b: any = { x, y, w, h, alive: true, visible: true, name, vars: {}, hspeed: 0, vspeed: 0, flashed: 0 };
  Object.defineProperty(b, 'cx', { get: () => b.x + b.w / 2 });
  Object.defineProperty(b, 'cy', { get: () => b.y + b.h / 2 });
  b.touches = (o: any) => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h;
  b.flash = () => { b.flashed++; };
  return b;
}

function world(settings: Record<string, any> = {}) {
  const s = { ...Object.fromEntries(teleporter.settings.map((d) => [d.key, d.default])), to: 'B', ...settings };
  const evs = teleporter.events(s, {} as never);
  const create = evs.find((e) => e.type === 'create')!, step = evs.find((e) => e.type === 'stepEnd')!;
  const self = box('A', 100, 100, 30, 30);
  const partner = box('B', 500, 300, 30, 30);
  const hero = box('Hero', 0, 0), rock = box('Rock', 0, 600); rock.tags = ['heavy'];
  const everyone = [self, partner, hero, rock];
  const sent: [string, unknown][] = [];
  const game: any = {
    dt: 0.1, time: 0, vars: {}, names: {}, controlled: hero, instances: everyone,
    all: (n: string) => everyone.filter((o) => n.split(',').map((x) => x.trim()).includes(o.name)),
    send: (m: string, to?: unknown) => sent.push([m, to]),
  };
  compile(create)(self, game, null);
  const run = (n = 1) => { for (let i = 0; i < n; i++) { compile(step)(self, game, null); game.time += game.dt; } };
  const at = (o: any) => { o.x = 105; o.y = 105; };
  const say = (word: string) => { const ev = evs.find((e) => e.type === 'message' && e.param === word); assert.ok(ev, `no event for ${word}`); compile(ev!)(self, game, null); };
  return { self, partner, hero, rock, game, run, sent, words: () => sent.map((x) => x[0]), at, say, evs, k: () => self.vars._tp };
}

test('it compiles at every edge setting', () => {
  for (const bad of ['', 'x', -5, 99999, true, false, 0])
    for (const d of teleporter.settings) {
      const s: Record<string, any> = Object.fromEntries(teleporter.settings.map((e) => [e.key, e.default]));
      s[d.key] = bad; s.onMessage = 'a'; s.offMessage = 'b';
      for (const e of teleporter.events(s, {} as never)) compile(e);
    }
});
test('idle: nothing moves, nothing sent', () => {
  const w = world(); w.run(3); assert.deepEqual(w.sent, []); assert.equal(w.hero.x, 0);
});
test('hero overlaps: moved to the middle of the partner', () => {
  const w = world(); w.at(w.hero); w.run();
  assert.equal(w.hero.cx, w.partner.cx); assert.equal(w.hero.cy, w.partner.cy);
});
test('messages: teleported to the portal, arrived to the partner', () => {
  const w = world(); w.at(w.hero); w.run();
  assert.deepEqual(w.sent, [['teleported', w.self], ['arrived', w.partner]]);
});
test('keeps its speed by default, stops when keepSpeed is off', () => {
  let w = world(); w.at(w.hero); w.hero.hspeed = 5; w.hero.vspeed = -3; w.run(); assert.deepEqual([w.hero.hspeed, w.hero.vspeed], [5, -3]);
  w = world({ keepSpeed: false }); w.at(w.hero); w.hero.hspeed = 5; w.hero.vspeed = -3; w.run(); assert.deepEqual([w.hero.hspeed, w.hero.vspeed], [0, 0]);
});
test('cooldown is set on the portal and on the arrival node', () => {
  const w = world({ cooldown: 2 }); w.game.time = 10; w.at(w.hero); w.run();
  assert.equal(w.self.vars._tpUntil, 12); assert.equal(w.partner.vars._tpUntil, 12);
});
test('no bounce: back on the portal during the cooldown does nothing; after it, it works', () => {
  const w = world({ cooldown: 1 }); w.at(w.hero); w.run(); w.at(w.hero); w.run(3);
  assert.equal(w.hero.cx, 105 + 10, 'stayed where it was put'); assert.equal(w.sent.length, 2);
  w.game.time += 5; w.run(); assert.equal(w.hero.cx, w.partner.cx);
});
test('a partner teleporter does not send them back at once (its cooldown is the arrival node\'s var)', () => {
  const w = world(); w.at(w.hero); w.run();
  assert.ok(w.partner.vars._tpUntil > w.game.time, 'the partner is cooling');
});
test('standing on a cooling portal holds it shut until they step off', () => {
  const w = world({ cooldown: 0.3 }); w.at(w.hero); w.run(); w.at(w.hero); w.run(10); // a whole second on it
  assert.equal(w.words().filter((x) => x === 'teleported').length, 1);
});
test('coordinates when no partner is named', () => {
  const w = world({ to: '', toX: 400, toY: 250 }); w.at(w.hero); w.run();
  assert.equal(w.hero.cx, 400); assert.equal(w.hero.cy, 250); assert.deepEqual(w.words(), ['teleported']);
});
test('a partner wins over coordinates; a missing partner does nothing', () => {
  const w = world({ toX: 400, toY: 250 }); w.at(w.hero); w.run(); assert.equal(w.hero.cx, w.partner.cx);
  const m = world({ to: 'Nobody' }); m.at(m.hero); m.run(); assert.equal(m.hero.cx, 105 + 10); assert.deepEqual(m.sent, []);
});
test('destination (0,0) with no partner: nowhere, and a warning', () => {
  const w = world({ to: '' }); w.at(w.hero); w.run(); assert.deepEqual(w.sent, []);
  assert.ok(teleporter.warn!({ to: '' } as never)); assert.equal(teleporter.warn!({ to: 'B' } as never), null);
});
test('who: hero only by default; everything takes a rock too; a tag/name picks its own', () => {
  let w = world(); w.at(w.rock); w.run(); assert.equal(w.rock.cx, 115, 'rock ignored');
  w = world({ who: 'everything' }); w.at(w.rock); w.run(); assert.equal(w.rock.cx, w.partner.cx);
  w = world({ who: 'tag', tag: 'Rock' }); w.at(w.hero); w.at(w.rock); w.run(); assert.equal(w.rock.cx, w.partner.cx); assert.equal(w.hero.cx, 115);
  assert.ok(teleporter.warn!({ to: 'B', who: 'tag', tag: '' } as never));
});
test('needs: a game variable must be truthy', () => {
  const w = world({ needs: 'hasKey' }); w.at(w.hero); w.run(); assert.equal(w.hero.cx, 115, 'no key');
  w.game.vars.hasKey = true; w.run(); assert.equal(w.hero.cx, w.partner.cx);
  const f = world({ needs: 'hasKey' }); f.game.vars.hasKey = 0; f.at(f.hero); f.run(); assert.equal(f.hero.cx, 115);
});
test('flash: called on the traveller, or left off', () => {
  let w = world(); w.at(w.hero); w.run(); assert.equal(w.hero.flashed, 1);
  w = world({ flash: false }); w.at(w.hero); w.run(); assert.equal(w.hero.flashed, 0);
  w = world(); delete w.hero.flash; w.at(w.hero); w.run(); assert.equal(w.hero.cx, w.partner.cx, 'no o.flash: still works');
});
test('one way: the arrival node is shut for good', () => {
  const w = world({ oneWay: true }); w.at(w.hero); w.run(); assert.ok(w.partner.vars._tpUntil >= 1e9);
});
test('on / off words switch it; startOn false starts it off; same word toggles', () => {
  const w = world({ onMessage: 'open', offMessage: 'shut' });
  w.say('shut'); w.at(w.hero); w.run(); assert.equal(w.hero.cx, 115, 'off'); w.say('open'); w.run(); assert.equal(w.hero.cx, w.partner.cx);
  const z = world({ startOn: false }); z.at(z.hero); z.run(); assert.equal(z.k().on, false); assert.equal(z.hero.cx, 115);
  const t = world({ onMessage: 'flip', offMessage: 'flip' }); t.say('flip'); assert.equal(t.k().on, false); t.say('flip'); assert.equal(t.k().on, true);
  assert.equal(world().evs.filter((e) => e.type === 'message').length, 0, 'no words, no message events');
});
test('a hidden or dead portal / traveller does nothing', () => {
  let w = world(); w.self.visible = false; w.at(w.hero); w.run(); assert.deepEqual(w.sent, []);
  w = world(); w.hero.alive = false; w.at(w.hero); w.run(); assert.deepEqual(w.sent, []);
});
test('summary, group and optional events', () => {
  assert.equal(teleporter.group, '🏆 Game flow');
  assert.match(teleporter.summary({ to: 'B', oneWay: true, needs: 'k' } as never), /B.*one way.*k/);
  assert.deepEqual(teleporter.optional!.map((o) => o.key), ['teleported', 'arrived']);
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`🌀 teleporter: ${passed} tests passed`);
