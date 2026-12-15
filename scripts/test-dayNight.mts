// 🌗 Day & night test (no browser): npx tsx scripts/test-dayNight.mts
// (dayNight isn't in behaviours/index.ts yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, setSetting, type Settings } from '../src/behaviours/index.ts';
import { dayNight } from '../src/behaviours/dayNight.ts';
import { DayNight } from '../src/dayNight.ts';

if (!BEHAVIOUR_MAP.dayNight) { BEHAVIOURS.push(dayNight); BEHAVIOUR_MAP.dayNight = dayNight; }

const test = (n: string, f: () => void) => { try { f(); } catch (e) { console.log('✖ ' + n + '\n' + (e as Error).stack); process.exit(1); } };
const wrap = (def: EventDef) => `const draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compile = (def: EventDef) => new Function('self', 'game', wrap(def)) as (s: any, g: any) => void;
function events(settings: Settings): EventDef[] {
  const obj: ObjectDef = { id: 'o1', name: 'Clock', sprite: { shape: 'emoji', emoji: '🌗', color: '#fff', w: 10, h: 10 }, events: [] };
  const use = addBehaviour(obj, 'dayNight')!;
  assert.ok(use);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return behaviourEvents(obj);
}
// A game with the REAL engine clock (src/dayNight.ts), stepped like runtime.ts does (engine first, then the behaviour's step).
function world(settings: Settings, vars: Record<string, any> = {}, preset?: (dn: DayNight) => void) {
  const evs = events(settings);
  const sent: string[] = [];
  const dn = new DayNight(); if (preset) preset(dn);
  const game: any = { dt: 0.1, vars: { ...vars }, names: {}, draw: {}, send: (m: string) => sent.push(m), dayNight: dn };
  game.dayNightStart = (h: number, sp: number, glow: unknown) => { dn.start(Number(h) || 0, Number(sp) || 0, !!glow && glow !== 'off'); };
  const self: any = { id: 1, vars: {} };
  const run = (type: string) => { const e = evs.find((x) => x.type === type); assert.ok(e, type); compile(e!)(self, game); };
  run('create');
  const step = (sec = 0.1) => { game.dt = sec; if (dn.enabled) { dn.step(sec); Object.assign(game.vars, dn.vars()); } run('step'); };
  return { game, self, sent, dn, evs, step, play(sec: number, dt = 0.1) { for (let i = 0; i < Math.round(sec / dt); i++) step(dt); } };
}

test('every setting at its edges compiles, no var', () => {
  for (const d of dayNight.settings) for (const v of [d.default, 0, 1e6, -5, 24, '', 'x"y\'z 🐝', true, false]) {
    for (const e of events({ [d.key]: v })) new Function('self', 'game', wrap(e));
  }
  for (const t of [true, false]) for (const e of events({ tint: t })) assert.ok(!/\bvar\b/.test(eventToCode(e)));
});
test('overlay on: starts the game clock at the hour, speed from the day length', () => {
  const w = world({ dayLength: 120, startHour: 20 }); w.step(0);
  assert.equal(w.dn.enabled, true); assert.equal(w.dn.minutesPerSecond, 12); assert.equal(w.dn.hour, 20);
  assert.equal(w.game.vars.hour, 20); assert.equal(w.game.vars.isNight, 1);
  assert.ok(w.dn.tint().darkness > 0.5);
  const off = world({ glow: false }); assert.equal(off.dn.glow, false);
});
test('a full day takes the day length, hour and isNight follow dawn and dusk', () => {
  const w = world({ dayLength: 24, startHour: 0 }); // 1 hour a second
  w.step(0); assert.equal(w.game.vars.hour, 0); assert.equal(w.game.vars.isNight, 1);
  w.play(5.8); assert.equal(w.game.vars.isNight, 1); w.play(0.4); assert.equal(w.game.vars.isNight, 0);
  w.play(12.6); assert.equal(w.game.vars.isNight, 0); w.play(0.4); assert.equal(w.game.vars.isNight, 1);
  w.play(24 - 19.0 + 1); assert.ok(w.game.vars.hour >= 0 && w.game.vars.hour < 24);
  assert.ok(Math.abs(w.game.vars.hour - 1) < 0.2, String(w.game.vars.hour));
});
test('dawn, noon, dusk, midnight are told once each per day, in order', () => {
  const w = world({ dayLength: 24, startHour: 1 });
  w.play(24, 0.05);
  assert.deepEqual(w.sent, ['dawn', 'noon', 'dusk', 'midnight']);
  w.play(24, 0.05); assert.equal(w.sent.length, 8);
});
test('custom dawn and dusk hours move isNight and the messages', () => {
  const w = world({ dayLength: 24, startHour: 0, dawnHour: 4, duskHour: 22 });
  w.play(3.9); assert.equal(w.game.vars.isNight, 1); w.play(0.2); assert.equal(w.game.vars.isNight, 0); assert.deepEqual(w.sent, ['midnight', 'dawn'].filter((m) => m === 'dawn'));
  w.play(17.8); assert.equal(w.game.vars.isNight, 0); w.play(0.4); assert.equal(w.game.vars.isNight, 1); assert.ok(w.sent.includes('dusk'));
});
test('setting the time by hand tells nothing, and the clock goes on from there', () => {
  const w = world({ dayLength: 120, startHour: 8 }); w.play(1);
  w.dn.setHour(18.9); w.step(0.1); assert.deepEqual(w.sent, []); assert.ok(Math.abs(w.game.vars.hour - 18.9) < 0.3);
  w.play(10); assert.ok(w.sent.includes('dusk'), String(w.sent));
});
test('day length 0 stops the clock; no messages', () => {
  const w = world({ dayLength: 0, startHour: 13 }); w.play(30);
  assert.equal(w.game.vars.hour, 13); assert.deepEqual(w.sent, []); assert.equal(w.dn.minutesPerSecond, 0);
});
test('overlay off: its own clock, the game clock is never started, no overlay', () => {
  const w = world({ tint: false, dayLength: 24, startHour: 11 });
  assert.equal(w.dn.enabled, false); w.step(0); assert.equal(w.game.vars.hour, 11);
  w.play(1.05); assert.equal(w.sent[0], 'noon'); assert.ok(Math.abs(w.game.vars.hour - 12.05) < 0.1);
  w.play(6.5); assert.equal(w.game.vars.isNight, 0); w.play(1); assert.equal(w.game.vars.isNight, 1); assert.deepEqual(w.sent, ['noon', 'dusk']);
  assert.equal(w.dn.enabled, false);
});
test('goes on from a running game clock (a room change keeps the hour)', () => {
  const w = world({ dayLength: 60, startHour: 8 }, { hour: 21.5 }, (dn) => dn.start(21.5, 3, true));
  assert.equal(w.dn.hour, 21.5); assert.equal(w.dn.minutesPerSecond, 24);
  const own = world({ tint: false, startHour: 8 }, { hour: 15 }); own.step(0); assert.equal(own.game.vars.hour, 15);
});
test('the overlay darkens at dusk and lightens at dawn (the engine tint)', () => {
  const w = world({ dayLength: 24, startHour: 12 });
  const dark = (h: number) => { w.dn.setHour(h); return w.dn.tint().darkness; };
  assert.equal(dark(12), 0); assert.ok(dark(19) > 0 && dark(19) < dark(21)); assert.ok(dark(23) > 0.7); assert.ok(dark(6.5) < dark(5.2)); assert.equal(dark(9), 0);
});
test('optional events and a registered behaviour', () => {
  assert.deepEqual(dayNight.optional!.map((o) => o.key), ['dawn', 'noon', 'dusk', 'midnight']);
  assert.deepEqual(dayNight.optional!.map((o) => o.make().param), ['dawn', 'noon', 'dusk', 'midnight']);
  assert.ok(dayNight.optional!.every((o) => o.make().type === 'message'));
  assert.equal(dayNight.group, '🏆 Game flow'); assert.equal(dayNight.id, 'dayNight'); assert.equal(dayNight.icon, '🌗');
  assert.ok(dayNight.warn!({ dawnHour: 20, duskHour: 5 }));
});
console.log('dayNight: all tests passed');
