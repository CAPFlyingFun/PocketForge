// scripts/test-save-slots.mts
// 💾 Tests for the saveSlots behaviour, without a browser:  npx tsx scripts/test-save-slots.mts
import assert from 'node:assert/strict';
import { saveSlots } from '../src/behaviours/saveSlots.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}
const compile = (def: EventDef) => new Function('self', 'game', 'other',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, o: unknown) => void;

let store: Record<string, string> = {};
let broken = false;
(globalThis as any).localStorage = {
  getItem: (k: string) => { if (broken) throw new Error('denied'); return store[k] ?? null; },
  setItem: (k: string, v: string) => { if (broken) throw new Error('denied'); store[k] = v; },
};
const defaults = () => Object.fromEntries(saveSlots.settings.map((d) => [d.key, d.default]));

function world(settings: Record<string, any> = {}, room = 'A') {
  const s = { ...defaults(), ...settings };
  const evs = saveSlots.events(s, {} as never);
  const node: any = { vars: {} };
  const hero: any = { x: 10, y: 20, hspeed: 3, vspeed: 4, vars: { hp: 5 } };
  const sent: string[] = [], msgs: string[] = [], gone: string[] = [];
  const game: any = {
    time: 0, room, vars: {} as Record<string, any>, names: {}, score: 7, controlled: hero, project: { name: 'Test' },
    send: (m: string) => sent.push(m), message: (m: string) => msgs.push(m), gotoRoom: (r: string) => gone.push(r),
  };
  const byType = (t: string, param?: string) => evs.find((e) => e.type === t && (param === undefined || e.param === param))!;
  compile(byType('create'))(node, game, null);
  const run = (n = 1, dt = 1) => { for (let i = 0; i < n; i++) { game.time += dt; compile(byType('stepEnd'))(node, game, null); } };
  const msg = (name: string) => compile(byType('message', name))(node, game, null);
  return { node, hero, game, run, msg, sent, msgs, gone, evs, s };
}

test('every event compiles at edge settings', () => {
  for (const bad of ['', 'x', -5, 99999, 'a, b,,c']) {
    const s = defaults() as Record<string, any>;
    for (const d of saveSlots.settings) { s[d.key] = bad; for (const e of saveSlots.events(s, {} as never)) compile(e); s[d.key] = d.default; }
  }
  for (const e of saveSlots.events({ ...defaults(), position: true, every: 0 } as never, {} as never)) compile(e);
});
test('save on message keeps listed vars (hero var, game var, score) and toasts', () => {
  store = {};
  const w = world({ vars: 'hp, coins, score' }); w.game.vars.coins = 12;
  w.msg('saveGame');
  assert.deepEqual(JSON.parse(store['pocketforge-savegame:Test:1']).vars, { hp: 5, coins: 12, score: 7 });
  assert.deepEqual(w.msgs, ['💾 Saved']); assert.ok(w.sent.includes('saved'));
});
test('slots by number, max 3 events by default', () => {
  store = {};
  const w = world({ vars: 'hp' });
  w.msg('saveGame3'); assert.ok(store['pocketforge-savegame:Test:3']);
  assert.ok(!w.evs.some((e) => e.param === 'saveGame4'));
  const one = world({ vars: 'hp', slots: 1 });
  assert.ok(!one.evs.some((e) => e.param === 'saveGame2'));
});
test('load on message restores vars, score, position and room (waits for the room)', () => {
  store = {};
  const a = world({ vars: 'hp, coins, score', position: true }, 'B'); a.game.vars.coins = 9; a.hero.x = 300; a.hero.y = 40; a.msg('saveGame2');
  const b = world({ vars: 'hp, coins, score', position: true }, 'A');
  b.msg('loadGame2'); b.run();
  assert.deepEqual(b.gone, ['B']);
  b.game.room = 'B'; b.run();
  assert.equal(b.hero.x, 300); assert.equal(b.hero.y, 40); assert.equal(b.hero.vars.hp, 5); assert.equal(b.game.vars.coins, 9); assert.equal(b.game.score, 7);
  assert.ok(b.sent.includes('loaded')); assert.ok(b.msgs.includes('📂 Loaded'));
});
test('load on start (and only once)', () => {
  store = {};
  const a = world({ vars: 'coins' }); a.game.vars.coins = 4; a.msg('saveGame');
  const b = world({ vars: 'coins', loadStart: true }); b.run();
  assert.equal(b.game.vars.coins, 4);
  b.game.vars.coins = 1; compile(b.evs[0])(b.node, b.game, null); b.run(); assert.equal(b.game.vars.coins, 1);
  const c = world({ vars: 'coins', loadStart: false }); c.run(); assert.equal(c.game.vars.coins, undefined);
});
test('empty slot sends nosave and changes nothing', () => {
  store = {};
  const w = world({ vars: 'coins', loadStart: false }); w.game.vars.coins = 2; w.msg('loadGame1'); w.run();
  assert.ok(w.sent.includes('nosave')); assert.equal(w.game.vars.coins, 2);
});
test('autosave on the interval, not when 0', () => {
  store = {};
  const w = world({ vars: 'hp', every: 10, loadStart: false }); w.run(9); assert.deepEqual(store, {}); w.run(2);
  assert.ok(store['pocketforge-savegame:Test:1']);
  store = {}; const z = world({ vars: 'hp', every: 0, loadStart: false }); z.run(50); assert.deepEqual(store, {});
});
test('storage errors are guarded (private mode)', () => {
  store = {}; broken = true;
  const w = world({ vars: 'hp', every: 1 });
  w.msg('saveGame'); w.msg('loadGame'); w.run(3);
  assert.ok(w.msgs.includes('⚠️ Could not save'));
  broken = false;
});
test('metadata', () => {
  assert.equal(saveSlots.group, '🏆 Game flow');
  assert.deepEqual(saveSlots.optional!.map((o) => o.key), ['saved', 'loaded', 'nosave']);
  assert.ok(saveSlots.warn!({ ...defaults(), vars: '', position: false } as never, {} as never));
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`✔ ${passed} save-slots tests passed`);
