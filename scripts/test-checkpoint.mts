// scripts/test-checkpoint.mts
// 🚩 Tests for the checkpoint behaviour, without a browser:  npx tsx scripts/test-checkpoint.mts
import assert from 'node:assert/strict';
import { checkpoint } from '../src/behaviours/checkpoint.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}
const compile = (def: EventDef) => new Function('self', 'game', 'other',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, o: unknown) => void;

const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };

interface Fake { x: number; y: number; w: number; h: number; cx: number; cy: number; alive: boolean; visible: boolean; hspeed: number; vspeed: number; name: string; vars: Record<string, any>; touches: (o: Fake) => boolean }
const box = (name: string, x: number, y: number, vars: Record<string, any> = {}): Fake => {
  const b: Fake = { x, y, w: 20, h: 20, cx: x + 10, cy: y + 10, alive: true, visible: true, hspeed: 0, vspeed: 0, name, vars, touches: (o) => Math.abs(o.x - b.x) < 20 && Math.abs(o.y - b.y) < 20 };
  return b;
};
const defaults = () => Object.fromEntries(checkpoint.settings.map((d) => [d.key, d.default]));

function world(settings: Record<string, any> = {}, room = 'A') {
  const s = { ...defaults(), ...settings };
  const [create, step, draw] = checkpoint.events(s, {} as never);
  const flag = box('Flag', 100, 80);
  const hero = box('Hero', 0, 80, { hp: 5, hpMax: 10, wood: 3 });
  const sent: string[] = [], msgs: string[] = [], gone: string[] = [];
  const game: any = {
    time: 0, room, vars: {} as Record<string, any>, names: {}, score: 7, controlled: hero as Fake | null, project: { name: 'Test' },
    all: (n: string) => [hero].filter((o) => o.name === n && o.alive),
    send: (m: string, to: Fake) => sent.push(m + (to === flag ? '@flag' : '')), message: (m: string) => msgs.push(m),
    spawn: (n: string, x: number, y: number) => { const c = box(n, x, y, { hp: 0, hpMax: 10, wood: 0 }); game.spawned = c; return c; },
    takeControl: (c: Fake) => { game.controlled = c; }, gotoRoom: (r: string) => gone.push(r),
  };
  compile(create)(flag, game, null);
  const run = (n = 1, dt = 0.5) => { for (let i = 0; i < n; i++) { game.time += dt; compile(step)(flag, game, null); } };
  return { flag, hero, game, run, sent, msgs, gone, draw, s };
}

test('it compiles at edge settings, every event', () => {
  for (const bad of ['', 'x', -5, 99999, 'a, b,,c']) {
    const s = defaults() as Record<string, any>;
    for (const d of checkpoint.settings) { s[d.key] = bad; for (const e of checkpoint.events(s, {} as never)) compile(e); s[d.key] = d.default; }
  }
  s_persist();
  function s_persist() { for (const e of checkpoint.events({ ...defaults(), persist: true, resume: true } as never, {} as never)) compile(e); }
});
test('touching records place, room and variables, once, and messages', () => {
  const w = world({ vars: 'hp, score, wood', persist: false });
  w.hero.x = 100; w.hero.y = 80; w.run();
  assert.deepEqual(w.game.vars._cp, { id: 'A:110,90', room: 'A', x: 110, y: 100, vars: { hp: 5, score: 7, wood: 3 } });
  assert.deepEqual(w.sent, ['checkpoint@flag']); assert.deepEqual(w.msgs, ['🚩 Checkpoint!']);
  w.run(3); assert.deepEqual(w.sent, ['checkpoint@flag']); // not again while standing there
});
test('dying (hp 0) respawns at the flag with variables restored and hp refilled', () => {
  const w = world({ vars: 'hp, score, wood' });
  w.hero.x = 100; w.run();
  w.hero.x = 300; w.hero.vars.hp = 0; w.hero.vars.wood = 99; w.game.score = 1; w.run(); // (still far: died)
  assert.equal(w.hero.x, 100); assert.equal(w.hero.y, 80);
  assert.equal(w.hero.vars.hp, 5); assert.equal(w.hero.vars.wood, 3); assert.equal(w.game.score, 7);
  assert.ok(w.sent.includes('respawned@flag')); assert.ok(w.sent.includes('respawned'));
});
test('hp that would come back at 0 is refilled to its max', () => {
  const w = world({ vars: 'wood' });
  w.hero.x = 100; w.run(); w.hero.x = 300; w.hero.vars.hp = 0; w.run();
  assert.equal(w.hero.vars.hp, 10);
});
test('a destroyed player is spawned again and given control', () => {
  const w = world({ vars: 'hp, wood' });
  w.hero.x = 100; w.run(); w.hero.alive = false; w.game.controlled = null; w.run();
  assert.ok(w.game.spawned); assert.equal(w.game.controlled, w.game.spawned);
  assert.equal(w.game.spawned.x, 100); assert.equal(w.game.spawned.vars.hp, 5); assert.equal(w.game.spawned.vars.wood, 3);
});
test('no checkpoint yet: death does nothing', () => {
  const w = world(); w.hero.x = 300; w.hero.vars.hp = 0; w.run(); assert.equal(w.hero.x, 300); assert.deepEqual(w.sent, []);
});
test('dying in another room goes back to the checkpoint room first', () => {
  const w = world({ vars: 'hp' }); w.hero.x = 100; w.run();
  w.game.room = 'B'; w.hero.x = 300; w.hero.vars.hp = 0; w.run();
  assert.deepEqual(w.gone, []);                       // (the flag of A isn't there; B's own flag would send it:)
  w.game.vars._cpPending = true; w.run(); assert.deepEqual(w.gone, ['A']);
  w.game.room = 'A'; w.run(2); assert.equal(w.hero.x, 100); assert.equal(w.game.vars._cpPending, false);
});
test('persist keeps it per project and resume loads it', () => {
  const a = world({ vars: 'hp, wood', persist: true, resume: true });
  a.hero.x = 100; a.run();
  assert.ok(store['pocketforge-checkpoint:Test']);
  const b = world({ vars: 'hp, wood', persist: true, resume: true });
  assert.equal(b.game.vars._cp.room, 'A'); assert.equal(b.game.vars._cpPending, true);
  b.hero.x = 500; b.run(2); assert.equal(b.hero.x, 100); assert.equal(b.hero.vars.wood, 3);
});
test('without persist nothing is written', () => {
  for (const k of Object.keys(store)) delete store[k];
  const w = world({ persist: false }); w.hero.x = 100; w.run(); assert.deepEqual(store, {});
});
test('the flag draws waving when current, white when not', () => {
  const w = world(); const calls: string[] = [];
  const d = compile(w.draw); const drawApi = { text: (t: string) => calls.push(t) };
  w.game.vars._cp = { id: 'zzz' };
  new Function('self', 'game', 'draw', `with (game.vars) {\n${eventToCode(w.draw)}\n}`)(w.flag, w.game, drawApi); void d;
  w.hero.x = 100; w.run();
  new Function('self', 'game', 'draw', `with (game.vars) {\n${eventToCode(w.draw)}\n}`)(w.flag, w.game, drawApi);
  assert.deepEqual(calls, ['🏳️', '🚩']);
});
test('metadata', () => {
  assert.equal(checkpoint.group, '🏆 Game flow');
  assert.deepEqual(checkpoint.optional!.map((o) => o.key), ['checkpoint', 'respawned']);
  assert.ok(checkpoint.warn!({ ...defaults(), persist: false, resume: true } as never, {} as never));
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`✔ ${passed} checkpoint tests passed`);
