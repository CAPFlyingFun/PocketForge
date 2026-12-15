// scripts/test-lives.mts
// ❤️ Tests for the lives behaviour, without a browser:  npx tsx scripts/test-lives.mts
import assert from 'node:assert/strict';
import { lives } from '../src/behaviours/lives.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}
const compile = (def: EventDef) => new Function('self', 'game', 'other',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, o: unknown) => void;
const defaults = () => Object.fromEntries(lives.settings.map((d) => [d.key, d.default]));

function world(settings: Record<string, any> = {}, room = 'A') {
  const s = { ...defaults(), ...settings };
  const evs = lives.events(s, {} as never);
  const create = evs.find((e) => e.type === 'create')!;
  const died = evs.find((e) => e.type === 'message' && e.param === 'died')!;
  const extra = evs.find((e) => e.type === 'message' && e.param === 'extra life')!;
  const hero: any = { x: 10, y: 20, w: 20, h: 20, hspeed: 5, vspeed: 5, visible: true, vars: { hp: 0, hpMax: 10, _health: { out: true, last: 0, safeUntil: 0, blinkUntil: 0 } } };
  const sent: string[] = [], msgs: string[] = [];
  const game: any = { time: 10, room, vars: {} as Record<string, any>, names: {}, send: (m: string) => sent.push(m), message: (m: string) => msgs.push(m) };
  compile(create)(hero, game, null);
  return { hero, game, sent, msgs, die: () => { hero.vars.hp = 0; if (hero.vars._health) hero.vars._health.out = true; compile(died)(hero, game, null); }, give: () => compile(extra)(hero, game, null), evs, s };
}

test('it compiles at edge settings, every event', () => {
  for (const bad of ['', 'x', -5, 99999, 'a, b,,c']) {
    const s = defaults() as Record<string, any>;
    for (const d of lives.settings) { s[d.key] = bad; for (const e of lives.events(s, {} as never)) compile(e); s[d.key] = d.default; }
  }
});
test('created: lives start at the setting, gameOver false, start place kept', () => {
  const w = world({ lives: 5 });
  assert.equal(w.game.vars.lives, 5); assert.equal(w.game.vars.gameOver, false);
  assert.deepEqual(w.hero.vars._lives, { x: 10, y: 20, room: 'A' });
});
test('default is three lives', () => { assert.equal(world().game.vars.lives, 3); });
test('a second copy does not refill the count', () => {
  const w = world(); w.die();
  const again = lives.events({ ...defaults() } as never, {} as never).find((e) => e.type === 'create')!;
  compile(again)({ x: 0, y: 0, vars: {} }, w.game, null);
  assert.equal(w.game.vars.lives, 2);
});
test('dying loses a life, goes back to the start, hp full, speed stopped', () => {
  const w = world(); w.hero.x = 300; w.hero.y = 50; w.die();
  assert.equal(w.game.vars.lives, 2); assert.equal(w.hero.x, 10); assert.equal(w.hero.y, 20);
  assert.equal(w.hero.vars.hp, 10); assert.equal(w.hero.hspeed, 0); assert.equal(w.hero.vspeed, 0);
});
test('health is told it is not out, and is safe and flashing for the set time', () => {
  const w = world({ safe: 3 }); w.die(); const h = w.hero.vars._health;
  assert.equal(h.out, false); assert.equal(h.last, 10); assert.equal(h.safeUntil, 13); assert.equal(h.blinkUntil, 13);
});
test('it says "life lost" and a message', () => {
  const w = world(); w.die(); assert.deepEqual(w.sent, ['life lost']); assert.deepEqual(w.msgs, ['💔 Life lost']);
});
test('a blank message says nothing', () => {
  const w = world({ message: '' }); w.die(); assert.deepEqual(w.msgs, []);
});
test('last checkpoint in this room is used (bottom middle of the flag)', () => {
  const w = world(); w.game.vars._cp = { id: 'A:1,1', room: 'A', x: 200, y: 100, vars: {} };
  w.hero.x = 500; w.die(); assert.equal(w.hero.x, 190); assert.equal(w.hero.y, 80);
});
test('a checkpoint in another room is not used: start place instead', () => {
  const w = world(); w.game.vars._cp = { id: 'B:1,1', room: 'B', x: 200, y: 100, vars: {} };
  w.die(); assert.equal(w.hero.x, 10); assert.equal(w.hero.y, 20);
});
test('checkpoint off: always the start place', () => {
  const w = world({ checkpoint: false }); w.game.vars._cp = { id: 'A:1,1', room: 'A', x: 200, y: 100, vars: {} };
  w.die(); assert.equal(w.hero.x, 10);
});
test('the last life: game over, gameOver true, lives 0, hp left alone', () => {
  const w = world({ lives: 1 }); w.hero.x = 99; w.die();
  assert.equal(w.game.vars.lives, 0); assert.equal(w.game.vars.gameOver, true);
  assert.deepEqual(w.sent, ['life lost', 'game over']); assert.equal(w.hero.vars.hp, 0); assert.equal(w.hero.x, 99);
  assert.deepEqual(w.msgs, ['💀 Game over']);
});
test('three deaths with three lives end the game on the third', () => {
  const w = world(); w.die(); w.die(); assert.equal(w.game.vars.gameOver, false); assert.ok(!w.sent.includes('game over')); w.die();
  assert.equal(w.game.vars.gameOver, true); assert.equal(w.game.vars.lives, 0);
});
test('"extra life" adds one, or the amount set', () => {
  const w = world({ extra: 2 }); w.give(); assert.equal(w.game.vars.lives, 5);
});
test('"extra life" after game over does nothing', () => {
  const w = world({ lives: 1 }); w.die(); w.give(); assert.equal(w.game.vars.lives, 0);
});
test('another health variable name is refilled from its Max', () => {
  const w = world({ health: 'life' }); w.hero.vars.life = 0; w.hero.vars.lifeMax = 7; w.die(); assert.equal(w.hero.vars.life, 7);
});
test('no Max variable: refilled to 1 (so it is not out)', () => {
  const w = world(); delete w.hero.vars.hpMax; w.die(); assert.equal(w.hero.vars.hp, 1);
});
test('works with no health object (no safe time to set)', () => {
  const w = world(); delete w.hero.vars._health; w.die(); assert.equal(w.game.vars.lives, 2); assert.equal(w.hero.vars.hp, 10);
});
test('metadata', () => {
  assert.equal(lives.group, '🏆 Game flow'); assert.equal(lives.id, 'lives');
  assert.deepEqual(lives.optional!.map((o) => o.key), ['life lost', 'game over']);
  assert.ok(lives.warn!(defaults() as never, { behaviours: [] } as never));
  assert.equal(lives.warn!(defaults() as never, { behaviours: [{ id: 'health' }] } as never), null);
  assert.ok(lives.summary!(defaults() as never));
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`✔ ${passed} lives tests passed`);
