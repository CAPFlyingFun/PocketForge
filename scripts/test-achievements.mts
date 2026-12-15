// scripts/test-achievements.mts
// 🏅 Tests for the achievements behaviour, without a browser:  npx tsx scripts/test-achievements.mts
import assert from 'node:assert/strict';
import { achievements, parseAchievements } from '../src/behaviours/achievements.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}
const compile = (def: EventDef) => new Function('self', 'game', 'draw', 'localStorage',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, d: unknown, l: unknown) => void;
const defaults = () => Object.fromEntries(achievements.settings.map((d) => [d.key, d.default])) as Record<string, any>;

function world(settings: Record<string, any> = {}, vars: Record<string, any> = {}, store: Record<string, string> = {}) {
  const s = { ...defaults(), ...settings };
  const evs = achievements.events(s, {} as never);
  const self: any = { vars: {} };
  const sent: string[] = [];
  const keys = new Set<string>();
  const game: any = { time: 0, width: 640, height: 360, vars: { ...vars }, names: {}, project: { name: 'p' }, keyPressed: (k: string) => keys.has(k), send: (m: string) => sent.push(m) };
  const texts: string[] = [];
  const draw: any = { alpha: 1, anchor: () => ({ x: 0, y: 0 }), rect: () => {}, text: (t: string) => texts.push(t) };
  const ls = { getItem: (k: string) => (k in store ? store[k] : null), setItem: (k: string, v: string) => { store[k] = v; } };
  const byType = (t: string) => evs.find((e) => e.type === t)!;
  compile(byType('create'))(self, game, draw, ls);
  const tick = (dt = 0.25) => { game.time += dt; compile(byType('step'))(self, game, draw, ls); };
  const msg = (m: string) => evs.filter((e) => e.type === 'message' && e.param === m).forEach((e) => compile(e)(self, game, draw, ls));
  const paint = () => { texts.length = 0; compile(byType('drawGui'))(self, game, draw, ls); return [...texts]; };
  return { self, game, sent, tick, msg, paint, keys, store, A: self.vars._ach, evs };
}

test('parseAchievements: var and message conditions, descriptions with colons, junk', () => {
  const l = parseAchievements('First:kills>=1:Defeat one; Boss:bossDead:Beat: the boss\nbad\n:x>1:y\nq:a<>b');
  assert.equal(l.length, 2);
  assert.deepEqual([l[0].kind, l[0].variable, l[0].op, l[0].n], ['var', 'kills', '>=', 1]);
  assert.deepEqual([l[1].kind, l[1].message, l[1].desc], ['message', 'bossDead', 'Beat: the boss']);
  assert.equal(parseAchievements('a:gold=3:x')[0].op, '==');
  assert.deepEqual(parseAchievements(''), []);
});
test('it compiles at every edge setting', () => {
  for (const bad of ['', 'x', 'abc', -5, 99999, true]) {
    const s = defaults();
    for (const d of achievements.settings) { s[d.key] = bad; for (const e of achievements.events(s, {} as never)) compile(e); s[d.key] = d.default; }
  }
});
test('a variable goal unlocks once, counts, sends and toasts', () => {
  const w = world({}, { kills: 0, coins: 0 });
  w.tick(); assert.equal(w.game.vars.achievements, 0);
  w.game.vars.kills = 3; w.tick();
  assert.equal(w.game.vars.achievements, 1); assert.deepEqual(w.sent, ['achievement unlocked']);
  assert.ok(w.paint().some((t) => t === 'First blood'));
  w.game.vars.kills = 0; w.game.vars.kills = 5; w.tick(); w.tick();
  assert.equal(w.game.vars.achievements, 1); assert.equal(w.sent.length, 1);
});
test('a message unlocks, once', () => {
  const w = world();
  w.msg('bossDead'); w.msg('bossDead');
  assert.equal(w.game.vars.achievements, 1); assert.equal(w.sent.length, 1); assert.equal(w.A.got[2], true);
});
test('the toast goes after its seconds; the next one queues behind it', () => {
  const w = world({ seconds: 1 }, { kills: 1, coins: 50 });
  w.tick();
  assert.ok(w.paint().includes('First blood'));
  w.tick(0.5); w.tick(0.6);
  assert.ok(!w.paint().includes('First blood')); assert.ok(w.paint().includes('Collector'));
});
test('kept on the device per project and read back without a toast', () => {
  const store: Record<string, string> = {};
  const a = world({}, { kills: 1 }, store); a.tick();
  assert.equal(store['pocketforge-achievements:p'], '["First blood"]');
  const b = world({}, { kills: 0 }, store);
  assert.equal(b.game.vars.achievements, 1); assert.equal(b.A.queue.length, 0); b.tick(); assert.equal(b.sent.length, 0);
  const c = world({ persist: false }, { kills: 1 }, {}); c.tick(); assert.deepEqual(Object.keys(c.store), []);
});
test('broken storage is guarded', () => {
  const w = world({}, { kills: 1 }, new Proxy({}, { get() { throw new Error('no'); }, has() { throw new Error('no'); } }) as any);
  w.tick(); assert.equal(w.game.vars.achievements, 1);
});
test('the key opens the screen listing locked and done', () => {
  const w = world({ key: 'TAB' }, { kills: 1 });
  w.tick(); w.keys.add('TAB'); w.tick();
  const t = w.paint();
  assert.ok(t.some((x) => x.startsWith('🏆 First blood'))); assert.ok(t.some((x) => x.startsWith('🔒 Collector'))); assert.ok(t.some((x) => x.includes('1/3')));
  w.tick(); assert.equal(w.A.open, false);
});
test('metadata: group, optional, summary, warn, message events', () => {
  assert.equal(achievements.group, '🏆 Game flow');
  assert.deepEqual(achievements.optional!.map((o) => o.key), ['achievement unlocked']);
  assert.ok(achievements.summary!(defaults()).includes('3 achievements'));
  assert.ok(achievements.warn!({ ...defaults(), list: 'nope' }, {} as never));
  assert.equal(achievements.warn!(defaults(), {} as never), null);
  assert.equal(world().evs.filter((e) => e.type === 'message').length, 1);
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`✔ ${passed} achievements tests passed`);
