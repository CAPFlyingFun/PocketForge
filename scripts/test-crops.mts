// 🌱 Crops test (no browser): npx tsx scripts/test-crops.mts
// (crops isn't in behaviours/index.ts yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, setSetting, type Settings } from '../src/behaviours/index.ts';
import { crops, stagesOf, secondsOf } from '../src/behaviours/crops.ts';

if (!BEHAVIOUR_MAP.crops) { BEHAVIOURS.push(crops); BEHAVIOUR_MAP.crops = crops; }
let passed = 0;
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { console.log('✖ ' + n + '\n' + (e as Error).stack); process.exit(1); } };
const wrap = (def: EventDef) => `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compile = (def: EventDef) => new Function('self', 'game', wrap(def)) as (s: any, g: any) => void;
function events(settings: Settings) {
  const obj: ObjectDef = { id: 'o1', name: 'Patch', sprite: { shape: 'emoji', emoji: '🌱', color: '#fff', w: 10, h: 10 }, events: [] };
  const use = addBehaviour(obj, 'crops')!; assert.ok(use);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return behaviourEvents(obj);
}
function world(settings: Settings, vars: Record<string, any> = {}, keys: string[] = []) {
  const ev = events(settings);
  const sent: string[] = []; const earned: Record<string, number> = {}; const msgs: string[] = [];
  const player: any = { alive: true, cx: 5, cy: 5, w: 10, h: 10 };
  const game: any = {
    dt: 1 / 10, vars: { water: 3, ...vars }, names: {}, controlled: player, keys: new Set(keys), destroyed: false,
    keyPressed(k: string) { return this.keys.has(k); }, send(m: string) { sent.push(m); }, message(m: string) { msgs.push(m); },
    earn(n: string, a: number) { earned[n] = (earned[n] || 0) + a; }, all: () => [player],
  };
  const self: any = { id: 1, x: 0, y: 0, w: 10, h: 10, cx: 5, cy: 5, emoji: '🌱', imageIndex: 0, imageSpeed: 1, vars: {}, touches: () => true, destroy() { game.destroyed = true; } };
  compile(ev.find((e) => e.type === 'create')!)(self, game);
  const step = compile(ev.find((e) => e.type === 'stepEnd')!);
  return { game, self, sent, earned, msgs, player, play(sec: number) { for (let i = 0; i < Math.round(sec * 10); i++) { step(self, game); game.keys.clear(); } }, press(k = 'E') { game.keys.add(k); step(self, game); game.keys.clear(); } };
}
const far = (w: any) => { w.self.touches = () => false; w.player.cx = 900; w.player.cy = 900; };

test('settings at their edges compile, no var', () => {
  for (const d of crops.settings) for (const v of [d.default, 0, 1e6, -5, '', 'x"y\'z 🐝']) for (const e of events({ [d.key]: v })) new Function('self', 'game', wrap(e));
  assert.ok(!/\bvar\b/.test(events({}).map(eventToCode).join('\n')));
});
test('parsing stages and seconds', () => {
  assert.deepEqual(stagesOf({ stages: '0, 1 2 3' }), ['0', '1', '2', '3']);
  assert.deepEqual(stagesOf({ stages: 'x' }), ['🌱', '🌿', '🌽', '🌾']);
  assert.deepEqual(secondsOf({ stages: 'a b c d', seconds: '5 10' }), [5, 10, 10]);
  assert.deepEqual(secondsOf({ stages: 'a b c', seconds: '' }), [10, 10]);
});
test('grows through the stages to ripe, sends ripe once', () => {
  const w = world({ stages: '🌱 🌿 🌽', seconds: '5', thirst: 0 }); far(w);
  w.play(2); assert.equal(w.self.emoji, '🌱'); w.play(4); assert.equal(w.self.emoji, '🌿');
  w.play(6); assert.equal(w.self.emoji, '🌽'); assert.deepEqual(w.sent, ['ripe']); w.play(20); assert.deepEqual(w.sent, ['ripe']);
});
test('frame numbers set imageIndex', () => {
  const w = world({ stages: '0 1 2', seconds: '2', thirst: 0 }); far(w); w.play(2.5); assert.equal(w.self.imageIndex, 1); assert.equal(w.self.imageSpeed, 0);
});
test('rain grows faster, cold slower, night slower (only when asked)', () => {
  const t = (vars: any, extra: Settings = {}) => { const w = world({ stages: 'a b c', seconds: '100', thirst: 0, ...extra }, vars); far(w); w.play(10); return w.self.vars._crop.t; };
  const base = t({}), rain = t({ weatherReady: 1, weatherKind: 'rain' }), cold = t({ weatherReady: 1, weatherTempC: -3 });
  assert.ok(Math.abs(base - 10) < 0.01); assert.ok(Math.abs(rain - 15) < 0.01); assert.ok(Math.abs(cold - 5) < 0.01);
  assert.ok(Math.abs(t({ isNight: 1 }) - 10) < 0.01, 'night ignored unless asked');
  assert.ok(Math.abs(t({ isNight: 1 }, { nightSlow: true }) - 5) < 0.01);
  assert.ok(Math.abs(t({ weatherTempC: -3 }) - 10) < 0.01, 'no reading: normal');
});
test('water drains; no water: no growth, then withers and sends withered; interact replants', () => {
  const w = world({ stages: 'a b c', seconds: '100', startWater: 4, thirst: 2, witherAfter: 5, rainWaters: false }); far(w);
  w.play(2); const t1 = w.self.vars._crop.t; assert.ok(t1 > 1.9 && t1 < 2.1, 'grows while wet');
  w.play(3); assert.ok(Math.abs(w.self.vars._crop.t - t1) < 0.3, 'stops when dry');
  w.play(6); assert.equal(w.self.vars._crop.state, 'withered'); assert.equal(w.self.emoji, '🥀'); assert.deepEqual(w.sent, ['withered']);
  w.self.touches = () => true; w.player.cx = 5; w.press(); assert.equal(w.self.vars._crop.state, 'growing'); assert.equal(w.self.emoji, 'a');
});
test('rain waters it; no withering when witherAfter is 0', () => {
  const w = world({ stages: 'a b', seconds: '1000', startWater: 10, thirst: 2, witherAfter: 5 }, { weatherReady: 1, weatherKind: 'storm' }); far(w); w.play(30);
  assert.ok(w.self.vars._crop.water > 50); assert.equal(w.self.vars._crop.state, 'growing');
  const d = world({ stages: 'a b', seconds: '1000', startWater: 0, witherAfter: 0 }); far(d); d.play(60); assert.equal(d.self.vars._crop.state, 'growing');
});
test('interact waters from the variable, uses one, says when none', () => {
  const w = world({ stages: 'a b', seconds: '1000', startWater: 10, thirst: 0 }); w.press(); assert.equal(w.self.vars._crop.water, 100); assert.equal(w.game.vars.water, 2); assert.deepEqual(w.sent, ['watered']);
  const n = world({ stages: 'a b', startWater: 10, thirst: 0 }, { water: 0 }); n.press(); assert.equal(n.self.vars._crop.water, 10); assert.equal(n.msgs.length, 1);
  const f = world({ stages: 'a b', startWater: 10, thirst: 0, waterVar: '' }, { water: 0 }); f.press(); assert.equal(f.self.vars._crop.water, 100);
  const away = world({ stages: 'a b', startWater: 10, thirst: 0 }); far(away); away.press(); assert.equal(away.self.vars._crop.water, 10, 'must be near');
});
test('harvest: earns, sends harvested, resets to seed or is gone', () => {
  const w = world({ stages: 'a b', seconds: '1', thirst: 0, item: 'Corn', amount: 3 }); w.play(1.5);
  assert.equal(w.self.vars._crop.state, 'ripe'); w.press(); assert.deepEqual(w.earned, { Corn: 3 }); assert.deepEqual(w.sent, ['ripe', 'harvested']);
  assert.equal(w.self.vars._crop.state, 'growing'); assert.equal(w.self.emoji, 'a'); assert.equal(w.game.destroyed, false);
  const g = world({ stages: 'a b', seconds: '1', thirst: 0, item: 'Corn', after: 'gone' }); g.play(1.5); g.press(); assert.equal(g.game.destroyed, true);
  const k = world({ stages: 'a b', seconds: '1', thirst: 0, key: 'F' }); k.play(1.5); k.press('E'); assert.equal(k.sent.includes('harvested'), false); k.press('F'); assert.ok(k.sent.includes('harvested'));
});
test('nothing enumerable-hidden issues; metadata', () => {
  assert.equal(crops.group, '🎒 Items');
  assert.ok(crops.summary({}).includes('30s to ripe'));
  assert.ok(crops.warn!({ item: '' })); assert.equal(crops.warn!({ item: 'x' }), null);
  assert.deepEqual(crops.optional!.map((o) => o.key), ['ripe', 'harvested', 'withered']);
});
console.log(`✔ ${passed} crops tests passed`);
