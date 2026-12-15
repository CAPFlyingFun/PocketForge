// scripts/test-reputation.mts
// ⚖️ Tests for the reputation behaviour, without a browser:  npx tsx scripts/test-reputation.mts
import assert from 'node:assert/strict';
import { reputation, parseFactions, parseChanges, tierOf, repVar } from '../src/behaviours/reputation.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}
const compile = (def: EventDef) => new Function('self', 'game', 'draw',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, d: unknown) => void;
const defaults = () => Object.fromEntries(reputation.settings.map((d) => [d.key, d.default])) as Record<string, any>;

function world(settings: Record<string, any> = {}, vars: Record<string, any> = {}) {
  const s = { ...defaults(), ...settings };
  const evs = reputation.events(s, {} as never);
  const self: any = { vars: {} };
  const sent: string[] = [];
  const keys = new Set<string>();
  const game: any = { time: 0, width: 640, height: 360, vars: { ...vars }, names: {}, keyPressed: (k: string) => keys.has(k), send: (m: string) => sent.push(m) };
  const texts: string[] = [];
  const draw: any = { alpha: 1, anchor: () => ({ x: 0, y: 0 }), rect: () => {}, text: (t: string) => texts.push(t) };
  const byType = (t: string) => evs.find((e) => e.type === t)!;
  compile(byType('create'))(self, game, draw);
  const tick = (dt = 0.25) => { game.time += dt; compile(byType('step'))(self, game, draw); };
  const msg = (m: string) => evs.filter((e) => e.type === 'message' && e.param === m).forEach((e) => compile(e)(self, game, draw));
  const paint = () => { texts.length = 0; compile(byType('drawGui'))(self, game, draw); return [...texts]; };
  return { self, game, sent, tick, msg, paint, keys, evs };
}

test('parseFactions: starts, clamping, duplicates, junk', () => {
  const f = parseFactions('Guild:10, Bandits:-400; Villagers\nGuild:5, :3');
  assert.deepEqual(f, [{ name: 'Guild', start: 10 }, { name: 'Bandits', start: -100 }, { name: 'Villagers', start: 0 }]);
  assert.deepEqual(parseFactions(''), []);
});
test('parseChanges: verbs and signs, unknown factions dropped', () => {
  const f = parseFactions('Guild, Bandits');
  const c = parseChanges('rep Guild +5, like Guild 5, dislike Bandits 10, hate Bandits -3, rep Nobody 1, junk', f);
  assert.deepEqual(c.map((x) => x.delta), [5, 5, -10, -3]);
  assert.equal(c[0].message, 'rep Guild +5');
});
test('tierOf thresholds', () => {
  assert.deepEqual([-100, -50, -49, -10, 0, 9, 10, 49, 50, 100].map((v) => tierOf(v)),
    ['hostile', 'unfriendly', 'unfriendly', 'neutral', 'neutral', 'neutral', 'friendly', 'friendly', 'ally', 'ally']);
});
test('it compiles at every edge setting', () => {
  for (const bad of ['', 'x', 'abc', -5, 99999, true]) {
    const s = defaults();
    for (const d of reputation.settings) { s[d.key] = bad; for (const e of reputation.events(s, {} as never)) compile(e); s[d.key] = d.default; }
  }
});
test('starting standing and tier vars', () => {
  const w = world();
  assert.equal(w.game.vars.rep_Guild, 10); assert.equal(w.game.vars.rep_Guild_tier, 'friendly');
  assert.equal(w.game.vars.rep_Bandits_tier, 'unfriendly'); assert.equal(w.game.vars.rep_Villagers_tier, 'neutral');
  assert.equal(w.sent.length, 0);
});
test('an existing game variable is kept (a loaded save)', () => {
  const w = world({}, { rep_Guild: 70 });
  assert.equal(w.game.vars.rep_Guild, 70); assert.equal(w.game.vars.rep_Guild_tier, 'ally');
});
test('messages change standing, clamp, and a tier change is announced', () => {
  const w = world();
  w.msg('rep Guild +5'); assert.equal(w.game.vars.rep_Guild, 15); assert.equal(w.sent.length, 0);
  for (let i = 0; i < 20; i++) w.msg('rep Guild +5');
  assert.equal(w.game.vars.rep_Guild, 100);
  assert.ok(w.sent.includes('tier changed Guild ally') && w.sent.includes('tier changed'));
  for (let i = 0; i < 50; i++) w.msg('rep Bandits -5');
  assert.equal(w.game.vars.rep_Bandits, -100); assert.ok(w.sent.includes('tier changed Bandits hostile'));
});
test('a variable changed by hand is noticed on the next check', () => {
  const w = world();
  w.game.vars.rep_Villagers = 500; w.tick();
  assert.equal(w.game.vars.rep_Villagers, 100); assert.equal(w.game.vars.rep_Villagers_tier, 'ally');
  assert.ok(w.sent.includes('tier changed Villagers ally'));
});
test('hostile flag follows the watched faction', () => {
  const w = world({ hostile: true, focus: 'Bandits' });
  assert.equal(w.self.vars.hostile, 0);
  w.game.vars.rep_Bandits = -80; w.tick(); assert.equal(w.self.vars.hostile, 1);
  w.game.vars.rep_Bandits = 0; w.tick(); assert.equal(w.self.vars.hostile, 0);
});
test('discount grows with standing, none when negative', () => {
  const w = world({ discountMax: 20, focus: 'Guild' }, { rep_Guild: 50 });
  assert.equal(w.game.vars.discount, 10);
  w.game.vars.rep_Guild = -30; w.tick(); assert.equal(w.game.vars.discount, 0);
  w.game.vars.rep_Guild = 100; w.tick(); assert.equal(w.game.vars.discount, 20);
});
test('HUD toggles with the key and lists standing', () => {
  const w = world({ key: 'R' });
  assert.deepEqual(w.paint(), []);
  w.keys.add('R'); w.tick(); w.keys.clear();
  const t = w.paint(); assert.ok(t.includes('⚖️ Standing') && t.some((x) => x === 'Guild: 10 friendly'));
});
test('metadata: group, optional, names, repVar', () => {
  assert.equal(reputation.group, '🧠 Thinking (AI)');
  assert.ok(reputation.optional!.every((o) => o.make().type === 'message'));
  assert.equal(repVar('Dark Guild'), 'rep_Dark_Guild');
  assert.equal(reputation.warn!({ ...defaults(), factions: '' }, {} as never), 'Write factions like “Guild:10, Bandits:-40”.');
  assert.ok(String(reputation.summary!(defaults(), {} as never)).includes('3 factions'));
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`✅ ${passed} reputation tests passed`);
