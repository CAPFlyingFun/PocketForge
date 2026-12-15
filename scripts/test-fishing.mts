// 🎣 Fishing test (no browser): npx tsx scripts/test-fishing.mts
// (fishing isn't in behaviours/index.ts yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, setSetting, type Settings } from '../src/behaviours/index.ts';
import { fishing } from '../src/behaviours/fishing.ts';

if (!BEHAVIOUR_MAP.fishing) { BEHAVIOURS.push(fishing); BEHAVIOUR_MAP.fishing = fishing; }
let passed = 0;
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { console.log('✖ ' + n + '\n' + (e as Error).stack); process.exit(1); } };
const wrap = (def: EventDef) => `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compile = (def: EventDef) => new Function('self', 'game', wrap(def)) as (s: any, g: any) => void;
function events(settings: Settings) {
  const obj: ObjectDef = { id: 'o1', name: 'Hero', sprite: { shape: 'emoji', emoji: '🧍', color: '#fff', w: 10, h: 10 }, events: [] };
  const use = addBehaviour(obj, 'fishing')!; assert.ok(use);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return behaviourEvents(obj);
}
/** tiles: names by "x,y" cell of 16px; nodes: objects found by game.all(). Random fixed to 0.5 unless given. */
function world(settings: Settings, o: { water?: boolean; nodes?: any[]; controlled?: boolean } = {}) {
  const ev = events(settings);
  const sent: string[] = [], earned: Record<string, number> = {}, msgs: string[] = [];
  const hero: any = { alive: true, cx: 50, cy: 50, w: 10, h: 10 };
  const other: any = { alive: true, cx: 0, cy: 0, w: 10, h: 10 };
  const game: any = {
    dt: 1 / 10, vars: {}, names: {}, controlled: o.controlled === false ? other : hero, raw: new Set<string>(), tileWater: o.water ?? true,
    keyPressed() { throw new Error('keyPressed must not be used'); }, keyPressedRaw(k: string) { return this.raw.has(k); },
    tileAt(x: number, y: number) { return this.tileWater ? 'Water' : 'grass'; }, send(m: string) { sent.push(m); }, message(m: string) { msgs.push(m); },
    earn(n: string, a: number) { earned[n] = (earned[n] || 0) + a; }, all: () => o.nodes ?? [hero],
  };
  const self: any = { id: 1, x: 0, y: 0, w: 10, h: 10, cx: 5, cy: 5, vars: {} };
  compile(ev.find((e) => e.type === 'create')!)(self, game);
  const step = compile(ev.find((e) => e.type === 'stepEnd')!);
  return {
    game, self, hero, sent, earned, msgs, k: () => self.vars._fish,
    play(sec: number) { for (let i = 0; i < Math.round(sec * 10); i++) { step(self, game); game.raw.clear(); } },
    press(k = 'F') { game.raw.add(k); step(self, game); game.raw.clear(); },
  };
}
const withRandom = <T,>(r: number, f: () => T): T => { const old = Math.random; Math.random = () => r; try { return f(); } finally { Math.random = old; } };
const base: Settings = { biteMin: 2, biteMax: 6, window: 1 };

test('settings at their edges compile, no var', () => {
  for (const d of fishing.settings) for (const v of [d.default, 0, 1e6, -5, '', 'x"y\'z 🐝']) for (const e of events({ [d.key]: v })) new Function('self', 'game', wrap(e));
  assert.ok(!/\bvar\b/.test(events({}).map(eventToCode).join('\n')));
});
test('metadata: group, optional events, summary, warn', () => {
  assert.equal(fishing.group, '🎒 Items');
  assert.deepEqual(fishing.optional!.map((o) => o.key), ['cast', 'bite', 'caught', 'away']);
  assert.ok(fishing.summary({ item: 'fish' }).includes('F') && fishing.summary({ item: 'fish' }).includes('fish'));
  assert.ok(fishing.warn!({ biteMin: 5, biteMax: 1 })); assert.equal(fishing.warn!({}), null);
});
test('cast near water sends cast and starts waiting', () => {
  const w = world(base); w.press(); assert.deepEqual(w.sent, ['cast']); assert.equal(w.k().state, 'waiting');
});
test('cast away from water does nothing (says so when messages are on)', () => {
  const w = world(base, { water: false, nodes: [] }); w.press(); assert.deepEqual(w.sent, []); assert.equal(w.k().state, 'idle'); assert.equal(w.msgs.length, 1);
  const q2 = world({ ...base, say: false }, { water: false, nodes: [] }); q2.press(); assert.equal(q2.msgs.length, 0);
});
test('a water node near the hero counts; a far one does not', () => {
  const hero: any = { alive: true, cx: 50, cy: 50, w: 10, h: 10 };
  const near: any = { alive: true, cx: 70, cy: 50, w: 16, h: 16 }, far: any = { alive: true, cx: 500, cy: 500, w: 16, h: 16 };
  const a = world(base, { water: false, nodes: [near] }); a.game.controlled = hero; a.press(); assert.equal(a.k().state, 'waiting');
  const b = world(base, { water: false, nodes: [far] }); b.press(); assert.equal(b.k().state, 'idle');
});
test('the bite comes after the random time (min..max)', () => {
  const lo = withRandom(0, () => { const w = world(base); w.press(); w.play(1.5); assert.equal(w.k().state, 'waiting'); w.play(0.7); return w.k().state; });
  assert.equal(lo, 'bite');
  const hi = withRandom(0.999, () => { const w = world(base); w.press(); w.play(5.5); const mid = w.k().state; w.play(0.7); return [mid, w.k().state]; });
  assert.deepEqual(hi, ['waiting', 'bite']);
});
test('hooking in the window catches: earns, counts fishCaught, sends caught fish', () => {
  withRandom(0, () => {
    const w = world({ ...base, item: 'Trout', amount: 2 }); w.press(); w.play(2.3);
    assert.equal(w.k().state, 'bite'); w.press();
    assert.deepEqual(w.earned, { Trout: 2 }); assert.equal(w.game.vars.fishCaught, 1); assert.equal(w.k().state, 'idle');
    assert.deepEqual(w.sent, ['cast', 'bite', 'caught fish']);
    w.press(); w.play(2.3); w.press(); assert.equal(w.game.vars.fishCaught, 2);
  });
});
test('too late: it got away, nothing earned', () => {
  withRandom(0, () => {
    const w = world(base); w.press(); w.play(2.3); w.play(1.5);
    assert.deepEqual(w.sent, ['cast', 'bite', 'got away']); assert.equal(w.k().state, 'idle'); assert.equal(w.game.vars.fishCaught, undefined);
  });
});
test('pulling early scares it, or not when switched off', () => {
  const w = world(base); w.press(); w.play(0.5); w.press(); assert.deepEqual(w.sent, ['cast', 'got away']); assert.equal(w.k().state, 'idle');
  const n = world({ ...base, earlyScares: false }); n.press(); n.play(0.5); n.press(); assert.equal(n.k().state, 'waiting'); assert.deepEqual(n.sent, ['cast']);
});
test('reads keyPressedRaw, works when the hero is not the controlled one, custom key', () => {
  const w = world({ ...base, key: 'G', by: 'Hero' }, { controlled: false, nodes: undefined });
  w.press('F'); assert.equal(w.k().state, 'idle'); w.press('G'); assert.equal(w.k().state, 'waiting');
});
test('no fish item named: only the count goes up', () => {
  withRandom(0, () => { const w = world({ ...base, item: '' }); w.press(); w.play(2.3); w.press(); assert.deepEqual(w.earned, {}); assert.equal(w.game.vars.fishCaught, 1); });
});
test('water tag setting changes what counts as water', () => {
  const w = world({ ...base, waterTag: 'lava' }, { nodes: [] }); w.press(); assert.equal(w.k().state, 'idle');
  w.game.tileAt = () => 'Lava Pool'; w.press(); assert.equal(w.k().state, 'waiting');
});
console.log(`✔ ${passed} fishing tests passed`);
