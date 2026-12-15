// 🍂 Seasons test (no browser): npx tsx scripts/test-seasons.mts
// (seasons isn't in behaviours/index.ts yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, setSetting, type Settings } from '../src/behaviours/index.ts';
import { seasons } from '../src/behaviours/seasons.ts';

if (!BEHAVIOUR_MAP.seasons) { BEHAVIOURS.push(seasons); BEHAVIOUR_MAP.seasons = seasons; }

const test = (n: string, f: () => void) => { try { f(); } catch (e) { console.log('✖ ' + n + '\n' + (e as Error).stack); process.exit(1); } };
const wrap = (def: EventDef) => `const draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compile = (def: EventDef) => new Function('self', 'game', wrap(def)) as (s: any, g: any) => void;
function events(settings: Settings): EventDef[] {
  const obj: ObjectDef = { id: 'o1', name: 'Calendar', sprite: { shape: 'emoji', emoji: '📅', color: '#fff', w: 10, h: 10 }, events: [] };
  const use = addBehaviour(obj, 'seasons')!;
  assert.ok(use);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return behaviourEvents(obj);
}
function world(settings: Settings, vars: Record<string, any> = {}) {
  const evs = events(settings);
  const find = (type: string, param?: string) => evs.find((e) => e.type === type && (param === undefined || e.param === param));
  const sent: string[] = [];
  const rects: any[] = [], texts: any[] = [];
  const draw: any = { alpha: 1, screen: { w: 400, h: 300 }, rect(...a: any[]) { rects.push({ a, alpha: draw.alpha }); }, text(...a: any[]) { texts.push(a); } };
  const game: any = { dt: 1 / 10, vars: { ...vars }, names: {}, draw, send: (m: string) => sent.push(m), dayNight: { enabled: false } };
  const self: any = { id: 1, x: 0, y: 0, w: 10, h: 10, vars: {} };
  const run = (type: string, param?: string) => { const e = find(type, param); assert.ok(e, type); compile(e!)(self, game); };
  run('create');
  return { game, self, sent, rects, texts, evs, step: (sec = 0.1) => { game.dt = sec; run('step'); }, play(sec: number) { for (let i = 0; i < Math.round(sec * 8); i++) this.step(0.125); }, draw: () => { rects.length = 0; texts.length = 0; run('drawGui'); }, msg: (m: string) => run('message', m) };
}

test('every setting at its edges compiles, no var', () => {
  for (const d of seasons.settings) for (const v of [d.default, 0, 1e6, -5, '', 'x"y\'z 🐝', true, false]) {
    for (const e of events({ [d.key]: v, hud: true })) new Function('self', 'game', wrap(e));
  }
  for (const e of events({ hud: true })) assert.ok(!/\bvar\b/.test(eventToCode(e)));
});
test('starts in spring, day 1, year 1 and writes the variables', () => {
  const w = world({}); w.step(0);
  assert.deepEqual([w.game.vars.season, w.game.vars.day, w.game.vars.year, w.game.vars.seasonNumber, w.game.vars.dayOfYear], ['spring', 1, 1, 1, 1]);
  const o = world({ startSeason: 'autumn', startDay: 4, startYear: 3, days: 5 }); o.step(0);
  assert.deepEqual([o.game.vars.season, o.game.vars.day, o.game.vars.year, o.game.vars.dayOfYear], ['autumn', 4, 3, 14]);
});
test('a day passes every Day length seconds, tells new day', () => {
  const w = world({ dayLength: 5 }); w.play(4.9); assert.equal(w.game.vars.day, 1); w.play(0.3); assert.equal(w.game.vars.day, 2); assert.deepEqual(w.sent, ['new day']);
  w.play(10); assert.equal(w.game.vars.day, 4);
});
test('seasons roll over in order, new season, and new year after winter', () => {
  const w = world({ days: 2, dayLength: 1 });
  w.play(2); assert.equal(w.game.vars.season, 'summer'); assert.equal(w.game.vars.day, 1); assert.ok(w.sent.includes('new season'));
  w.play(2); assert.equal(w.game.vars.season, 'autumn'); w.play(2); assert.equal(w.game.vars.season, 'winter');
  assert.ok(!w.sent.includes('new year')); assert.equal(w.game.vars.year, 1);
  w.play(2); assert.equal(w.game.vars.season, 'spring'); assert.equal(w.game.vars.year, 2); assert.equal(w.sent.filter((m) => m === 'new year').length, 1);
  assert.equal(w.sent.filter((m) => m === 'new season').length, 4); assert.equal(w.sent.filter((m) => m === 'new day').length, 8);
});
test('📨 next day skips a day; not live holds the clock but skips still work; 0 length is manual', () => {
  const w = world({ dayLength: 0 }); w.play(100); assert.equal(w.game.vars.day, 1);
  w.msg('next day'); w.step(); assert.equal(w.game.vars.day, 2);
  const off = world({ live: false, dayLength: 1 }); off.play(10); assert.equal(off.game.vars.day, 1); off.msg('next day'); off.msg('next day'); off.step(); assert.equal(off.game.vars.day, 3);
});
test('goes on from the game variables (a room change)', () => {
  const w = world({}, { season: 'winter', day: 7, year: 5 }); w.step(0);
  assert.deepEqual([w.game.vars.season, w.game.vars.day, w.game.vars.year], ['winter', 7, 5]);
});
test('follows the 🌗 clock past midnight', () => {
  const w = world({ useClock: true, dayLength: 0 }); w.game.dayNight.enabled = true;
  for (const h of [22, 23.5, 1, 6, 23, 0.2]) { w.game.vars.clockHour = h; w.step(); }
  assert.equal(w.game.vars.day, 3);
  const off = world({ useClock: false, dayLength: 0 }); off.game.dayNight.enabled = true;
  for (const h of [23, 1]) { off.game.vars.clockHour = h; off.step(); } assert.equal(off.game.vars.day, 1);
});
test('weather temperature offset never piles up and respects a fresh reading', () => {
  const w = world({ days: 1, dayLength: 1 }, { weatherReady: 1, weatherTempC: 20, weatherTempF: 68 });
  w.step(0); assert.equal(w.game.vars.weatherTempC, 20); assert.equal(w.game.vars.seasonTempC, 0);
  w.play(1); assert.equal(w.game.vars.season, 'summer'); for (let i = 0; i < 20; i++) w.step(0.01);
  assert.equal(w.game.vars.weatherTempC, 28); assert.equal(w.game.vars.weatherTempF, 82);
  w.game.vars.weatherTempC = 10; w.game.vars.weatherTempF = 50; w.step(0); assert.equal(w.game.vars.weatherTempC, 18);
  w.play(2); assert.equal(w.game.vars.season, 'winter'); w.step(0); assert.equal(w.game.vars.weatherTempC, -2);
  const none = world({ startSeason: 'winter' }, { weatherTempC: 5 }); none.step(0); assert.equal(none.game.vars.weatherTempC, 5);
  const set = world({ startSeason: 'winter', tempWinter: -20 }, { weatherReady: 1, weatherTempC: 5 }); set.step(0); assert.equal(set.game.vars.weatherTempC, -15);
});
test('tint is drawn over the screen in the season colour, off when asked', () => {
  const w = world({ tintStrength: 20 }); w.step(0); w.draw();
  assert.equal(w.rects.length, 1); assert.deepEqual(w.rects[0].a.slice(0, 4), [0, 0, 400, 300]); near(w.rects[0].alpha, 0.2); assert.equal(w.rects[0].a[4], '#8fd694'); assert.equal(w.draw.alpha, undefined);
  w.game.vars.season = 'winter'; w.game.dt = 1 / 10; for (let i = 0; i < 60; i++) w.draw(); assert.equal(w.rects[0].a[4], '#8ec5ff');
  assert.equal(world({ tint: false, hud: false }).evs.some((e) => e.type === 'drawGui'), false);
  const bad = world({ colSpring: 'red' }); bad.step(0); bad.draw(); assert.equal(bad.rects[0].a[4], '#8fd694');
});
function near(a: number, b: number) { assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`); }
test('label', () => {
  const w = world({ hud: true, tint: false, hudPos: 'bottom-right' }); w.step(0); w.draw();
  assert.equal(w.texts.length, 1); assert.equal(w.texts[0][0], '🌸 Spring · Day 1 · Year 1'); assert.equal(w.texts[0][1], 390); assert.equal(w.texts[0][2], 290); assert.equal(w.texts[0][3].align, 'right');
  assert.equal(w.rects.length, 0);
});
test('optional events and a registered behaviour', () => {
  assert.deepEqual(seasons.optional!.map((o) => o.key), ['newDay', 'newSeason', 'newYear']);
  assert.ok(seasons.optional!.every((o) => o.make().type === 'message'));
  assert.equal(seasons.group, '🏆 Game flow');
});
console.log('seasons: all tests passed');
