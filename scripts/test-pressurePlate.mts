// scripts/test-pressurePlate.mts
// ⚖️ Tests for the pressure plate behaviour, without a browser:  npx tsx scripts/test-pressurePlate.mts
import assert from 'node:assert/strict';
import { pressurePlate } from '../src/behaviours/pressurePlate.ts';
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
  const b: any = { x, y, w, h, alive: true, name, vars: {}, emoji: '', imageIndex: 0, imageSpeed: 1 };
  b.touches = (o: any) => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h;
  return b;
}

function world(settings: Record<string, any> = {}) {
  const s = { ...Object.fromEntries(pressurePlate.settings.map((d) => [d.key, d.default])), ...settings };
  const evs = pressurePlate.events(s, {} as never);
  const create = evs.find((e) => e.type === 'create')!, step = evs.find((e) => e.type === 'stepEnd')!;
  const self = box('Plate', 100, 100, 30, 10); self.emoji = '⬜';
  const hero = box('Hero', 0, 0), crate = box('Crate', 0, 300), crate2 = box('Crate', 0, 400), rock = box('Rock', 0, 500);
  crate2.name = 'Crate';
  const everyone = [hero, crate, crate2, rock];
  const sent: [string, unknown][] = [];
  const game: any = {
    dt: 0.1, time: 0, vars: {}, names: {}, controlled: hero,
    all: (n: string) => everyone.filter((o) => n.split(',').map((x) => x.trim()).includes(o.name)),
    send: (m: string, to?: unknown) => sent.push([m, to]),
  };
  compile(create)(self, game, null);
  const run = (n = 1) => { for (let i = 0; i < n; i++) { compile(step)(self, game, null); game.time += game.dt; } };
  const reset = () => { const ev = evs.find((e) => e.type === 'message' && e.param === (s.resetMessage || 'reset')); if (ev) compile(ev)(self, game, null); };
  const words = () => sent.map((x) => x[0]);
  const onPlate = (o: any) => { o.x = 105; o.y = 98; };
  return { self, hero, crate, crate2, rock, game, run, sent, words, reset, onPlate, k: () => self.vars._plate, evs };
}

test('it compiles at every edge setting', () => {
  for (const bad of ['', 'x', -5, 99999, true, false])
    for (const d of pressurePlate.settings) {
      const s: Record<string, any> = Object.fromEntries(pressurePlate.settings.map((e) => [e.key, e.default]));
      s[d.key] = bad; s.stay = true;
      for (const e of pressurePlate.events(s, {} as never)) compile(e);
    }
});
test('idle: nothing pressed, nothing sent', () => {
  const w = world(); w.run(3); assert.equal(w.k().pressed, false); assert.deepEqual(w.sent, []);
});
test('hero steps on: pressed, "on" goes to this copy when no target; off when they leave', () => {
  const w = world(); w.onPlate(w.hero); w.run();
  assert.equal(w.k().pressed, true); assert.deepEqual(w.words(), ['on', 'pressed']); assert.equal(w.sent[0][1], w.self);
  w.run(3); assert.equal(w.sent.length, 2, 'sent once, not every frame');
  w.hero.x = 0; w.hero.y = 0; w.run(); assert.deepEqual(w.words(), ['on', 'pressed', 'off', 'released']);
});
test('messages go to the named targets, with custom words', () => {
  const w = world({ to: 'Door, Gate', onMessage: 'open', offMessage: 'close' }); w.onPlate(w.hero); w.run();
  assert.deepEqual(w.sent[0], ['open', 'Door, Gate']); w.hero.x = 0; w.hero.y = 0; w.run(); assert.deepEqual(w.sent[2], ['close', 'Door, Gate']);
});
test('a named crate presses it, the hero need not', () => {
  const w = world({ by: 'Crate' }); w.onPlate(w.crate); w.run(); assert.equal(w.k().pressed, true);
  w.rock.x = 105; w.rock.y = 98; w.crate.y = 300; w.run(); assert.equal(w.k().pressed, false, 'a rock is not named');
});
test('hero can be switched off', () => {
  const w = world({ hero: false, by: 'Crate' }); w.onPlate(w.hero); w.run(); assert.equal(w.k().pressed, false);
  assert.ok(pressurePlate.warn!({ hero: false, by: '' } as never)); assert.equal(pressurePlate.warn!({} as never), null);
});
test('count: needs N at once, each counted once', () => {
  const w = world({ by: 'Crate', count: 2 }); w.onPlate(w.crate); w.run(); assert.equal(w.k().pressed, false); assert.equal(w.k().on, 1);
  w.onPlate(w.crate2); w.run(); assert.equal(w.k().pressed, true); assert.equal(w.k().on, 2);
  w.crate2.y = 400; w.run(); assert.equal(w.k().pressed, false);
});
test('count with the hero and a crate together', () => {
  const w = world({ by: 'Crate', count: 2 }); w.onPlate(w.hero); w.run(); assert.equal(w.k().pressed, false);
  w.onPlate(w.crate); w.run(); assert.equal(w.k().pressed, true);
});
test('stay: latches after they leave, until reset', () => {
  const w = world({ stay: true }); w.onPlate(w.hero); w.run(); w.hero.x = 0; w.hero.y = 0; w.run(5);
  assert.equal(w.k().pressed, true); assert.deepEqual(w.words(), ['on', 'pressed']);
  w.reset(); w.run(); assert.equal(w.k().pressed, false); assert.deepEqual(w.words(), ['on', 'pressed', 'off', 'released']);
});
test('stay: reset while still standing on it presses again', () => {
  const w = world({ stay: true }); w.onPlate(w.hero); w.run(); w.reset(); w.run(); assert.equal(w.k().pressed, true);
});
test('stay off has no reset event; stay on has one under the chosen word', () => {
  assert.equal(world().evs.some((e) => e.type === 'message'), false);
  const w = world({ stay: true, resetMessage: 'clear' }); assert.ok(w.evs.some((e) => e.type === 'message' && e.param === 'clear'));
});
test('look: emoji swaps and comes back', () => {
  const w = world({ pressedEmoji: '🟩' }); w.run(); assert.equal(w.self.emoji, '⬜');
  w.onPlate(w.hero); w.run(); assert.equal(w.self.emoji, '🟩'); w.hero.x = 0; w.hero.y = 0; w.run(); assert.equal(w.self.emoji, '⬜');
});
test('look: frame swaps and comes back', () => {
  const w = world({ pressedFrame: 1 }); w.self.imageIndex = 0; w.onPlate(w.hero); w.run(); assert.equal(w.self.imageIndex, 1); assert.equal(w.self.imageSpeed, 0);
  w.hero.x = 0; w.hero.y = 0; w.run(); assert.equal(w.self.imageIndex, 0);
});
test('it never counts itself or a dead thing', () => {
  const w = world({ by: 'Plate,Crate' }); w.onPlate(w.crate); w.crate.alive = false; w.run(); assert.equal(w.k().pressed, false);
});
test('summary, optional events and group', () => {
  assert.ok(pressurePlate.summary!({ count: 3, stay: true, to: 'Door' } as never).includes('3'));
  assert.equal(pressurePlate.optional!.length, 2); assert.equal(pressurePlate.group, '🏆 Game flow');
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`⚖️ pressure plate: ${passed} tests passed`);
