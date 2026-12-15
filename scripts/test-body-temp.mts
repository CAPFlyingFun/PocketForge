// scripts/test-body-temp.mts
// 🌡 Tests for the body temperature behaviour, without a browser:  npx tsx scripts/test-body-temp.mts
import assert from 'node:assert/strict';
import { bodyTemp } from '../src/behaviours/bodyTemp.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}

const compile = (def: EventDef) => new Function('self', 'game', 'other',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, o: unknown) => void;

interface Fake { x: number; y: number; w: number; h: number; alive: boolean; name: string; vars: Record<string, any> }
const box = (name: string, x: number, y = 0, vars: Record<string, any> = {}): Fake => ({ x, y, w: 20, h: 20, alive: true, name, vars });

/** A copy with the behaviour's events, and a game with weather `tempC` (null: no reading). */
function world(settings: Record<string, any> = {}, tempC: number | null = 0, others: Fake[] = [], selfVars: Record<string, any> = { hp: 100, hpMax: 100 }) {
  const s = { ...Object.fromEntries(bodyTemp.settings.map((d) => [d.key, d.default])), ...settings };
  const [create, step] = bodyTemp.events(s, {} as never);
  const self = box('Hero', 0, 0, { ...selfVars });
  const sent: string[] = [];
  const game: any = {
    dt: 1, vars: tempC === null ? { weatherReady: 0 } : { weatherReady: 1, weatherTempC: tempC }, names: {},
    all: (n: string) => others.filter((o) => o.name === n), send: (m: string) => sent.push(m),
  };
  compile(create)(self, game, null);
  const run = (n = 1) => { for (let i = 0; i < n; i++) compile(step)(self, game, null); };
  return { self, game, run, sent, v: self.vars };
}

test('it compiles at every edge setting', () => {
  for (const bad of ['', 'x', 'abc', -5, 99999]) {
    const s = { ...Object.fromEntries(bodyTemp.settings.map((d) => [d.key, d.default])) } as Record<string, any>;
    for (const d of bodyTemp.settings) { s[d.key] = bad; for (const e of bodyTemp.events(s, {} as never)) compile(e); s[d.key] = d.default; }
  }
});
test('warmth starts in the middle of comfort', () => { assert.equal(world().v.warmth, 20); });
test('warmth drifts toward the weather at the drift rate and stops at it', () => {
  const w = world({ drift: 0.5 }, 0);
  w.run(10); assert.equal(w.v.warmth, 15);
  w.run(100); assert.equal(w.v.warmth, 0);
  const hot = world({ drift: 4 }, 40); hot.run(3); assert.equal(hot.v.warmth, 32);
});
test('no weather reading: nothing moves', () => { const w = world({}, null); w.run(50); assert.equal(w.v.warmth, 20); assert.equal(w.v.hp, 100); });
test('sheltered: warmth holds still', () => {
  const w = world({}, -20, [], { hp: 100, hpMax: 100, sheltered: 1 });
  w.run(60); assert.equal(w.v.warmth, 20); assert.equal(w.v.hp, 100);
  w.v.sheltered = 0; w.run(1); assert.equal(w.v.warmth, 19.5);
});
test('cold hurts health and says freezing once; coming back says comfy', () => {
  const w = world({ drift: 5, harm: 3 }, -10);
  w.run(2); assert.equal(w.v.warmth, 10); assert.equal(w.v.hp, 100); assert.deepEqual(w.sent, []);
  w.run(1); assert.equal(w.v.warmth, 5); assert.equal(w.v.hp, 97);
  w.run(3); assert.equal(w.v.hp, 88); assert.deepEqual(w.sent, ['freezing']);
  w.game.vars.weatherTempC = 20; w.run(4); assert.deepEqual(w.sent, ['freezing', 'comfy']);
});
test('heat hurts health and says overheating', () => {
  const w = world({ drift: 10, harm: 1 }, 45);
  w.run(3); assert.equal(w.v.hp, 98); assert.deepEqual(w.sent, ['overheating']);
  assert.equal(w.v.warmth, 45);
});
test('health never goes under 0, and harm 0 never hurts', () => {
  const w = world({ drift: 100, harm: 500 }, -50); w.run(5); assert.equal(w.v.hp, 0);
  const z = world({ drift: 100, harm: 0 }, -50); z.run(5); assert.equal(z.v.hp, 100); assert.deepEqual(z.sent, ['freezing']);
});
test('a fire near it warms it, faster than the weather cools; far away it does nothing', () => {
  const near = world({ drift: 0.5, fireRate: 2, fireTemp: 30 }, -10, [box('Fire', 70)], { hp: 100, hpMax: 100, warmth: 5 });
  near.run(5); assert.equal(near.v.warmth, 15); assert.equal(near.v._bodyTemp.fire, true);
  near.run(100); assert.equal(near.v.warmth, 30);
  const far = world({ drift: 0.5 }, -10, [box('Fire', 500)], { hp: 100, hpMax: 100, warmth: 5 });
  far.run(2); assert.equal(far.v.warmth, 4); assert.equal(far.v._bodyTemp.fire, false);
});
test('a fire warms it even while sheltered; a dead fire does not', () => {
  const f = box('Fire', 10);
  const w = world({}, -10, [f], { hp: 100, hpMax: 100, warmth: 5, sheltered: 1 });
  w.run(2); assert.equal(w.v.warmth, 9);
  f.alive = false; w.run(2); assert.equal(w.v.warmth, 9);
});
test('Live off freezes it; custom variable names work', () => {
  const off = world({ live: false }, -30); off.run(10); assert.equal(off.v.warmth, 20);
  const c = world({ warmth: 'Body heat', health: 'life', drift: 50 }, -30, [], { life: 10, lifeMax: 10 });
  c.run(2); assert.equal(c.v.Body_heat, -30); assert.ok(c.v.life < 10);
});
test('metadata: group, optional events, summary, warn', () => {
  assert.equal(bodyTemp.group, '❤️ Health & fighting');
  assert.deepEqual(bodyTemp.optional!.map((o) => o.key), ['freezing', 'overheating', 'comfy']);
  assert.ok(bodyTemp.summary!({ ...Object.fromEntries(bodyTemp.settings.map((d) => [d.key, d.default])) }).includes('10–30'));
  assert.ok(bodyTemp.warn!({ warmth: 'x', health: 'hp' }, {} as never));
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`✔ ${passed} body temperature tests passed`);
