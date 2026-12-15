// scripts/test-locked-door.mts
// 🔒 Tests for the locked door behaviour, without a browser:  npx tsx scripts/test-locked-door.mts
import assert from 'node:assert/strict';
import { lockedDoor } from '../src/behaviours/lockedDoor.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}
const compile = (def: EventDef) => new Function('self', 'game', 'other',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, o: unknown) => void;

interface Box { x: number; y: number; w: number; h: number; alive: boolean; name: string; vars: Record<string, any>; cx: number; cy: number; look: any; touches: (o: Box) => boolean; noise: () => number }
function box(name: string, x: number, y: number, w = 20, h = 20): Box {
  const b: any = { x, y, w, h, alive: true, name, vars: {}, look: { x: 0, y: 0, alpha: 1 }, noise: () => 1 };
  Object.defineProperty(b, 'cx', { get: () => b.x + b.w / 2 }); Object.defineProperty(b, 'cy', { get: () => b.y + b.h / 2 });
  b.touches = (o: Box) => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h;
  return b;
}

function world(settings: Record<string, any> = {}, vars: Record<string, any> = {}) {
  const s = { ...Object.fromEntries(lockedDoor.settings.map((d) => [d.key, d.default])), ...settings };
  const [create, step] = lockedDoor.events(s, {} as never);
  const self = box('Door', 100, 100, 20, 40), player = box('Hero', 40, 100), plate = box('Plate', 300, 300, 30, 10);
  const sent: string[] = [], said: string[] = [];
  const game: any = {
    dt: 0.1, time: 0, vars: { ...vars }, names: {}, controlled: player,
    all: (n: string) => [plate, player].filter((o) => n.split(',').map((x) => x.trim()).includes(o.name)),
    send: (m: string) => sent.push(m), message: (t: string) => said.push(t),
  };
  compile(create)(self, game, null);
  const run = (n = 1) => { for (let i = 0; i < n; i++) { compile(step)(self, game, null); game.time += game.dt; } };
  return { self, player, plate, game, run, sent, said, k: () => self.vars._ldoor };
}

test('it compiles at every edge setting and mode', () => {
  for (const mode of ['key', 'switch', 'plate', 'x'])
    for (const anim of ['slide', 'fade', 'z'])
      for (const bad of ['', 'x', -5, 99999]) {
        const s: Record<string, any> = Object.fromEntries(lockedDoor.settings.map((d) => [d.key, d.default]));
        s.mode = mode; s.anim = anim;
        for (const d of lockedDoor.settings) { if (d.key === 'mode' || d.key === 'anim') continue; const old = s[d.key]; s[d.key] = bad; for (const e of lockedDoor.events(s, {} as never)) compile(e); s[d.key] = old; }
      }
});
test('shut and solid: the player is put back outside it', () => {
  const w = world(); w.player.x = 95; w.run(); assert.ok(w.player.x + 20 <= 100.0001, `x ${w.player.x}`);
});
test('no key: locked bubble, shake and 📨 locked (once a second and a half)', () => {
  const w = world(); w.player.x = 85; w.run(); assert.deepEqual(w.said, ['🔒 Locked']); assert.deepEqual(w.sent, ['locked']);
  assert.notEqual(w.self.look.x, 0); w.run(5); assert.equal(w.said.length, 1); w.run(12); assert.equal(w.said.length, 2);
});
test('key >= 1: opens, tells unlocked, slides up by its own height', () => {
  const w = world({}, { key: 1 }); w.player.x = 85; w.run(); assert.deepEqual(w.sent, ['unlocked']); assert.equal(w.said.length, 0);
  w.run(10); assert.equal(w.self.y, 100 - 40); assert.equal(w.k().p, 1);
});
test('key kept unless it is used up', () => {
  const a = world({}, { key: 1 }); a.player.x = 85; a.run(); assert.equal(a.game.vars.key, 1);
  const b = world({ consume: true }, { key: 2 }); b.player.x = 85; b.run(); assert.equal(b.game.vars.key, 1);
  const c = world({ consume: true, name: 'red' }, { red: true }); c.player.x = 85; c.run(); assert.equal(c.game.vars.red, false);
});
test('slide direction and distance', () => {
  const w = world({ slideDir: 'right', slideDist: 55 }, { key: 1 }); w.player.x = 85; w.run(10); assert.equal(w.self.x, 155); assert.equal(w.self.y, 100);
});
test('once open the player walks through', () => {
  const w = world({}, { key: 1 }); w.player.x = 85; w.run(10); w.player.x = 105; w.player.y = 100; w.run(); assert.equal(w.player.x, 105);
});
test('fade: alpha goes to nothing, position stays', () => {
  const w = world({ anim: 'fade' }, { key: 1 }); w.player.x = 85; w.run(2); assert.ok(w.self.look.alpha < 1);
  const done = world({ anim: 'fade' }, { key: 1 }); done.player.x = 85; done.run(10); assert.equal(done.self.look.alpha, 0); assert.equal(done.self.y, 100);
});
test('switch: opens when on, re-locks at 0, stays if relock is off', () => {
  const w = world({ mode: 'switch', name: 'lever' }); w.run(3); assert.equal(w.k().open, false);
  w.game.vars.lever = 1; w.run(); assert.deepEqual(w.sent, ['unlocked']); w.run(8); assert.equal(w.self.y, 60);
  w.game.vars.lever = 0; w.run(); assert.deepEqual(w.sent, ['unlocked', 'locked']); w.run(10); assert.equal(w.self.y, 100);
  const n = world({ mode: 'switch', name: 'lever', relock: false }, { lever: true }); n.run(2); n.game.vars.lever = 0; n.run(2); assert.equal(n.k().open, true);
});
test('plate: opens while the player stands on it, shuts when they leave', () => {
  const w = world({ mode: 'plate', plate: 'Plate' });
  w.run(); assert.equal(w.k().open, false);
  w.player.x = 305; w.player.y = 295; w.run(); assert.equal(w.k().open, true); assert.deepEqual(w.sent, ['unlocked']);
  w.player.x = 40; w.player.y = 100; w.run(); assert.equal(w.k().open, false); assert.deepEqual(w.sent, ['unlocked', 'locked']);
});
test('plate: a named crate on the plate works too', () => {
  const w = world({ mode: 'plate', plate: 'Plate', presser: 'Hero' }); w.player.x = 300; w.player.y = 295; w.run(); assert.equal(w.k().open, true);
});
test('warn and summary', () => {
  assert.ok(lockedDoor.warn!({ mode: 'plate', plate: '' } as never)); assert.equal(lockedDoor.warn!({ mode: 'key', name: 'key' } as never), null);
  assert.ok(lockedDoor.summary!({ mode: 'key', name: 'gold key' } as never).includes('gold key'));
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`🔒 locked door: ${passed} tests passed`);
