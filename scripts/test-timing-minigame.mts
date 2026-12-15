// scripts/test-timing-minigame.mts
// 🎣 Tests for the timing minigame behaviour, without a browser:  npx tsx scripts/test-timing-minigame.mts
import assert from 'node:assert/strict';
import { timingMinigame as tm } from '../src/behaviours/timingMinigame.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}
const compile = (def: EventDef) => new Function('self', 'game', 'other',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, o: unknown) => void;
const defaults = () => Object.fromEntries(tm.settings.map((d) => [d.key, d.default]));

interface Fake { x: number; y: number; w: number; h: number; cx: number; cy: number; alive: boolean; name: string; vars: Record<string, any>; touches: (o: Fake) => boolean }
const box = (name: string, x: number, vars: Record<string, any> = {}): Fake => {
  const b: Fake = { x, y: 0, w: 20, h: 20, cx: x + 10, cy: 10, alive: true, name, vars, touches: (o) => Math.abs(o.x - b.x) < 20 };
  return b;
};

function world(settings: Record<string, any> = {}) {
  const s = { ...defaults(), ...settings };
  const [create, start, step, tap, draw] = tm.events(s, {} as never);
  const node = box('Pond', 500), hero = box('Hero', 0, { fish: 2 });
  const sent: string[] = [];
  const keys = new Set<string>();
  const game: any = {
    time: 0, dt: 0.1, width: 400, height: 300, vars: {} as Record<string, any>, names: {}, controlled: hero,
    all: (n: string) => [hero].filter((o) => o.name === n),
    send: (m: string) => sent.push(m), keyPressed: (k: string) => keys.has(k),
  };
  compile(create)(node, game, null);
  const k = node.vars._tm;
  const frame = (dt = 0.1) => { game.dt = dt; game.time += dt; compile(step)(node, game, null); keys.clear(); };
  const press = () => { keys.add('Space'); frame(0); };
  const startIt = () => compile(start)(node, game, null);
  const doTap = () => compile(tap)(node, game, null);
  /** put the cursor in / out of the zone, then press */
  const aim = (inZone: boolean) => { k.pos = inZone ? k.zc : (k.zc > 0.5 ? 0 : 1); };
  const calls: string[] = [];
  const drawApi = { rect: () => calls.push('rect'), text: (t: string) => calls.push(t), alpha: 1 };
  const render = () => { calls.length = 0; new Function('self', 'game', 'draw', `with (game.vars) {\n${eventToCode(draw)}\n}`)(node, game, drawApi); return calls.slice(); };
  return { node, hero, game, k, sent, frame, press, startIt, doTap, aim, render, keys, s };
}

test('it compiles at edge settings, every event', () => {
  for (const bad of ['', 'x', -5, 99999, 'a, b,,c']) {
    const s = defaults() as Record<string, any>;
    for (const d of tm.settings) { s[d.key] = bad; for (const e of tm.events(s, {} as never)) compile(e); s[d.key] = d.default; }
  }
  for (const how of ['message', 'walk', 'key']) for (const e of tm.events({ ...defaults(), how, reward: 'fish' } as never, {} as never)) compile(e);
});
test('nothing happens until it is started; the message starts it', () => {
  const w = world(); w.frame(); w.frame();
  assert.equal(w.k.on, false); assert.equal(w.k.pos, 0); assert.deepEqual(w.render(), []);
  w.startIt(); assert.equal(w.k.on, true);
});
test('the cursor slides back and forth along the bar', () => {
  const w = world({ speed: 2 }); w.startIt();
  w.frame(0.25); assert.ok(Math.abs(w.k.pos - 0.5) < 1e-9);
  w.frame(0.5); assert.equal(w.k.pos, 1); assert.equal(w.k.dir, -1);
  w.frame(0.5); assert.ok(w.k.pos < 1);
});
test('a press in the zone hits; hits to win wins with a message', () => {
  const w = world({ hitsToWin: 2, ramp: 0 }); w.startIt(); w.game.time = 1;
  w.aim(true); w.press(); assert.equal(w.k.hits, 1); assert.ok(w.sent.includes('minigame hit')); assert.equal(w.k.on, true);
  w.aim(true); w.press(); assert.equal(w.k.on, false); assert.ok(w.sent.includes('minigame won'));
});
test('misses use tries; out of tries loses', () => {
  const w = world({ tries: 2 }); w.startIt(); w.game.time = 1;
  w.aim(false); w.press(); assert.equal(w.k.miss, 1); assert.equal(w.k.on, true); assert.ok(w.sent.includes('minigame miss'));
  w.aim(false); w.press(); assert.equal(w.k.on, false); assert.ok(w.sent.includes('minigame lost')); assert.ok(!w.sent.includes('minigame won'));
});
test('the ramp makes it faster and the zone narrower after each hit', () => {
  const w = world({ speed: 1, zone: 40, ramp: 20, hitsToWin: 5 }); w.startIt(); w.game.time = 1;
  assert.equal(w.k.speed, 1); assert.ok(Math.abs(w.k.zw - 0.4) < 1e-9);
  w.aim(true); w.press();
  assert.ok(Math.abs(w.k.speed - 1.2) < 1e-9); assert.ok(Math.abs(w.k.zw - 0.32) < 1e-9);
  assert.ok(w.k.zc - w.k.zw / 2 >= 0 && w.k.zc + w.k.zw / 2 <= 1);
});
test('a tap counts as a press (and not when tapping is off)', () => {
  const w = world({ hitsToWin: 3 }); w.startIt(); w.game.time = 1; w.aim(true); w.doTap(); assert.equal(w.k.hits, 1);
  const o = world({ tap: false }); o.startIt(); o.game.time = 1; o.aim(true); o.doTap(); assert.equal(o.k.hits, 0);
});
test('a press right as it starts is ignored (the tap that started it)', () => {
  const w = world(); w.startIt(); w.aim(false); w.press(); assert.equal(w.k.miss, 0);
});
test('reward goes to the controlled one\'s variable, else a game variable', () => {
  const a = world({ hitsToWin: 1, reward: 'fish', amount: 3 }); a.startIt(); a.game.time = 1; a.aim(true); a.press();
  assert.equal(a.hero.vars.fish, 5);
  const b = world({ hitsToWin: 1, reward: 'loot', amount: 2 }); b.startIt(); b.game.time = 1; b.aim(true); b.press();
  assert.equal(b.game.vars.loot, 2);
  const c = world({ hitsToWin: 1, tries: 1, reward: 'loot' }); c.startIt(); c.game.time = 1; c.aim(false); c.press(); assert.equal(c.game.vars.loot, undefined);
});
test('starts by walking onto it, or by a key near it', () => {
  const w = world({ how: 'walk' }); w.frame(); assert.equal(w.k.on, false);
  w.hero.x = 500; w.frame(); assert.equal(w.k.on, true);
  const k = world({ how: 'key', key: 'E' }); k.hero.x = 500; k.frame(); assert.equal(k.k.on, false);
  k.keys.add('E'); k.frame(0); assert.equal(k.k.on, true);
});
test('it draws only while running (and the result briefly)', () => {
  const w = world(); assert.deepEqual(w.render(), []);
  w.startIt(); assert.ok(w.render().includes('🎣 Hit the zone!'));
  w.game.time = 1; w.aim(false); w.k.miss = 2; w.press();
  assert.ok(w.render().includes('❌ Failed'));
  w.game.time = 5; assert.deepEqual(w.render(), []);
});
test('metadata', () => {
  assert.equal(tm.group, '🏆 Game flow');
  assert.deepEqual(tm.optional!.map((o) => o.key), ['won', 'lost', 'hit', 'miss']);
  assert.ok(tm.summary!({ ...defaults() } as never, {} as never).includes('3 hits'));
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`✔ ${passed} timing minigame tests passed`);
