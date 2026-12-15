// scripts/test-quests.mts
// 🏆 Tests for the quests behaviour, without a browser:  npx tsx scripts/test-quests.mts
import assert from 'node:assert/strict';
import { quests, parseQuests } from '../src/behaviours/quests.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}
const compile = (def: EventDef) => new Function('self', 'game', 'draw',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, d: unknown) => void;
const defaults = () => Object.fromEntries(quests.settings.map((d) => [d.key, d.default])) as Record<string, any>;

function world(settings: Record<string, any> = {}, vars: Record<string, any> = {}) {
  const s = { ...defaults(), ...settings };
  const [create, step, drawGui] = quests.events(s, {} as never);
  const self: any = { vars: {} };
  const sent: string[] = [];
  const keys = new Set<string>();
  const game: any = { time: 0, width: 640, height: 360, vars: { ...vars }, names: {}, keyPressed: (k: string) => keys.has(k), send: (m: string) => sent.push(m) };
  const texts: string[] = [];
  const draw: any = { alpha: 1, anchor: () => ({ x: 0, y: 0 }), rect: () => {}, text: (t: string) => texts.push(t) };
  compile(create)(self, game, draw);
  const tick = (dt = 0.25) => { game.time += dt; compile(step)(self, game, draw); };
  const paint = () => { texts.length = 0; compile(drawGui)(self, game, draw); return [...texts]; };
  return { self, game, sent, tick, paint, keys, q: self.vars._quests };
}

test('parseQuests: titles, ops, separators, junk', () => {
  const l = parseQuests('Gather food: food>=10, Reach the gem: gem>=1; Defeat spiders: kills>=3\nhp < 5, nonsense, : x');
  assert.equal(l.length, 4);
  assert.deepEqual(l[0], { title: 'Gather food', name: 'food', op: '>=', n: 10 });
  assert.deepEqual(l[3], { title: 'hp', name: 'hp', op: '<', n: 5 });
  assert.equal(parseQuests('gold = 3')[0].op, '==');
  assert.deepEqual(parseQuests(''), []);
});
test('it compiles at every edge setting', () => {
  for (const bad of ['', 'x', 'abc', -5, 99999, true]) {
    const s = defaults();
    for (const d of quests.settings) { s[d.key] = bad; for (const e of quests.events(s, {} as never)) compile(e); s[d.key] = d.default; }
  }
});
test('quests complete when their variable reaches the goal, and stay done', () => {
  const w = world({}, { food: 0, gem: 0, kills: 0 });
  w.tick(); assert.deepEqual(w.q.done, []);
  w.game.vars.food = 10; w.tick(); assert.equal(w.q.done[0], true); assert.deepEqual(w.sent, ['questDone']);
  w.game.vars.food = 0; w.tick(); assert.equal(w.q.done[0], true); assert.equal(w.sent.length, 1);
});
test('checks only 4 times a second', () => {
  const w = world({}, { gem: 0 });
  w.tick(0.25); w.game.vars.gem = 1; w.tick(0.1); assert.equal(w.q.done[1], undefined);
  w.tick(0.2); assert.equal(w.q.done[1], true);
});
test('reward, counter and allDone', () => {
  const w = world({ reward: 5, rewardVar: 'coins', counter: 'questsDone' }, { coins: 1, food: 10, gem: 1, kills: 3 });
  w.tick();
  assert.equal(w.game.vars.coins, 16); assert.equal(w.game.vars.questsDone, 3);
  assert.deepEqual(w.sent, ['questDone', 'questDone', 'questDone', 'allDone']);
  w.tick(); w.tick(); assert.equal(w.sent.length, 4);
});
test('banner flashes then goes', () => {
  const w = world({ seconds: 1 }, { food: 10 });
  w.tick(); assert.ok(w.paint().some((t) => t.includes('Quest done') && t.includes('Gather food')));
  w.tick(0.5); assert.ok(w.paint().some((t) => t.includes('Quest done')));
  w.tick(1); assert.ok(!w.paint().some((t) => t.includes('Quest done')));
});
test('sequential: later quests wait and show as ???', () => {
  const w = world({ sequential: true }, { food: 0, gem: 1, kills: 3 });
  w.tick(); assert.deepEqual(w.q.done, []);
  assert.ok(w.paint().some((t) => t.startsWith('❔ ???')));
  w.game.vars.food = 10; w.tick(); assert.deepEqual(w.q.done, [true, true, true]);
});
test('checklist shows progress, ticks, and folds', () => {
  const w = world({}, { food: 4 });
  const t = w.paint();
  assert.ok(t.some((x) => x.includes('⬜ Gather food 4/10')));
  assert.ok(t[0].includes('0/3'));
  const f = world({ collapsed: true }); assert.equal(f.paint().length, 1);
});
test('the key folds and unfolds the list', () => {
  const w = world({ key: 'Q' });
  w.keys.add('Q'); w.tick(); assert.equal(w.q.open, false); w.tick(); assert.equal(w.q.open, true);
});
test('<= and != goals', () => {
  const w = world({ quests: 'Stay low: hp<=2, Not zero: x!=0' }, { hp: 9, x: 0 });
  w.tick(); assert.deepEqual(w.q.done, []);
  w.game.vars.hp = 2; w.game.vars.x = 4; w.tick(); assert.deepEqual(w.q.done, [true, true]);
});
test('metadata: group, optional events, summary, warn', () => {
  assert.equal(quests.group, '🎒 Items');
  assert.deepEqual(quests.optional!.map((o) => o.key), ['questDone', 'allDone']);
  assert.ok(quests.summary!(defaults()).includes('3 quests'));
  assert.ok(quests.warn!({ ...defaults(), quests: 'nope' }, {} as never));
  assert.equal(quests.warn!(defaults(), {} as never), null);
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`✔ ${passed} quests tests passed`);
