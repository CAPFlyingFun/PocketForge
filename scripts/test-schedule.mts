// scripts/test-schedule.mts
// 📅 Tests for the daily schedule behaviour, without a browser:  npx tsx scripts/test-schedule.mts
import assert from 'node:assert/strict';
import { schedule, parseSchedule, sleepRange } from '../src/behaviours/schedule.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}
const compile = (def: EventDef) => new Function('self', 'game', 'other', 'draw',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, o: unknown, d: unknown) => void;

interface Fake { x: number; y: number; w: number; h: number; cx: number; cy: number; alive: boolean; name: string; vars: Record<string, any>; hspeed: number; vspeed: number; dragging?: boolean }
const box = (name: string, cx: number, cy: number): Fake => ({ x: cx - 10, y: cy - 10, w: 20, h: 20, cx, cy, alive: true, name, vars: {}, hspeed: 0, vspeed: 0 });

function world(settings: Record<string, any> = {}, hour: number | null = 7, others: Fake[] = [], at = { x: 0, y: 0 }) {
  const s = { ...Object.fromEntries(schedule.settings.map((d) => [d.key, d.default])), ...settings };
  const [create, step, drawEv] = schedule.events(s, {} as never);
  const self = box('Villager', at.x, at.y);
  const sent: string[] = [];
  const texts: string[] = [];
  const game: any = {
    dt: 1 / 60, names: {}, vars: hour === null ? {} : { clockHour: Math.floor(hour), clockMinute: Math.round((hour % 1) * 60) },
    all: (n: string) => others.filter((o) => o.name === n), send: (m: string) => sent.push(m),
  };
  const draw = { text: (t: string) => texts.push(t) };
  compile(create)(self, game, null, draw);
  // one frame: the step, then the game moves it by its speed
  const run = (n = 1) => { for (let i = 0; i < n; i++) { compile(step)(self, game, null, draw); self.x += self.hspeed; self.y += self.vspeed; self.cx = self.x + 10; self.cy = self.y + 10; } };
  const hour_ = (h: number) => { game.vars.clockHour = Math.floor(h); game.vars.clockMinute = Math.round((h % 1) * 60); };
  const paint = () => { texts.length = 0; compile(drawEv)(self, game, null, draw); return texts.slice(); };
  return { self, game, run, sent, v: self.vars, hour: hour_, paint };
}

test('it compiles at every edge setting', () => {
  for (const bad of ['', 'x', 'abc', -5, 99999, '6:', ':::', '25:Bakery']) {
    const s = { ...Object.fromEntries(schedule.settings.map((d) => [d.key, d.default])) } as Record<string, any>;
    for (const d of schedule.settings) { s[d.key] = bad; for (const e of schedule.events(s, {} as never)) compile(e); s[d.key] = d.default; }
  }
});
test('the routine is read: names, half hours, x,y, wrapped order', () => {
  const p = parseSchedule('20:Home, 6:Bakery, 12:30:Market, 8:300,200, 22:Sleep');
  assert.deepEqual(p.map((e) => e.at), [6, 8, 12.5, 20, 22]);
  assert.equal(p[1].x, 300); assert.equal(p[1].y, 200);
  assert.equal(p[2].place, 'Market');
  assert.equal(p[4].sleep, true);
  assert.deepEqual(parseSchedule('nonsense, 7'), []);
});
test('sleep hours are read', () => { assert.deepEqual(sleepRange('22-6'), [22, 6]); assert.equal(sleepRange(''), null); });
test('it walks to the nearest node of the entry\'s name and says arrived once', () => {
  const near = box('Bakery', 100, 0), far = box('Bakery', 900, 0);
  const w = world({ plan: '6:Bakery, 12:Market', speed: 5 }, 7, [far, near]);
  w.run(1); assert.equal(w.v.activity, 'walking to Bakery'); assert.ok(w.self.hspeed > 0);
  w.run(40); assert.equal(w.v.activity, 'Bakery'); assert.deepEqual(w.sent, ['arrived']);
  assert.ok(Math.abs(w.self.cx - 100) <= 8);
  w.run(30); assert.deepEqual(w.sent, ['arrived']); assert.equal(w.self.hspeed, 0);
});
test('the clock changes the entry: it sets off again and arrives again', () => {
  const bakery = box('Bakery', 50, 0), market = box('Market', 50, 200);
  const w = world({ plan: '6:Bakery, 12:Market', speed: 10 }, 7, [bakery, market]);
  w.run(20); assert.equal(w.v.activity, 'Bakery');
  w.hour(13); w.run(1); assert.equal(w.v.activity, 'walking to Market');
  w.run(40); assert.equal(w.v.activity, 'Market'); assert.deepEqual(w.sent, ['arrived', 'arrived']);
});
test('before the first entry, yesterday\'s last one holds (the day wraps)', () => {
  const home = box('Home', 30, 0);
  const w = world({ plan: '6:Bakery, 20:Home', sleeps: '' }, 3, [home]);
  w.run(1); assert.equal(w.v.activity, 'walking to Home');
});
test('x,y places work', () => {
  const w = world({ plan: '6:100,0', speed: 10 }, 7);
  w.run(30); assert.equal(w.v.activity, '100,0'); assert.deepEqual(w.sent, ['arrived']);
});
test('a Sleep entry stays put, sleeps, shows 💤; awake it shows nothing', () => {
  const w = world({ plan: '6:Bakery, 22:Sleep' }, 23, [box('Bakery', 500, 0)]);
  w.run(5); assert.equal(w.v.activity, 'sleeping'); assert.equal(w.self.cx, 0);
  assert.deepEqual(w.paint(), ['💤']);
  w.hour(7); w.run(1); assert.deepEqual(w.paint(), []);
});
test('arriving home in the sleeping hours sleeps there; by day it doesn\'t', () => {
  const home = box('Home', 20, 0);
  const night = world({ plan: '20:Home', speed: 10 }, 23, [home]);
  night.run(10); assert.equal(night.v.activity, 'sleeping'); assert.deepEqual(night.paint(), ['💤']);
  const day = world({ plan: '8:Home', speed: 10 }, 9, [box('Home', 20, 0)]);
  day.run(10); assert.equal(day.v.activity, 'Home'); assert.deepEqual(day.paint(), []);
});
test('no such node: it stays and names the entry; dragged: it holds still', () => {
  const w = world({ plan: '6:Ghost' }, 7);
  w.run(3); assert.equal(w.v.activity, 'Ghost'); assert.equal(w.self.hspeed, 0);
  const d = world({ plan: '6:200,0', speed: 5 }, 7); d.self.dragging = true; d.run(3); assert.equal(d.self.cx, 0);
});
test('real clock option works with no game clock, and the game clock falls back to it', () => {
  const a = world({ plan: '0:100,0', clock: 'real' }, null); a.run(1); assert.equal(a.v.activity, 'walking to 100,0');
  const b = world({ plan: '0:100,0' }, null); b.run(1); assert.equal(b.v.activity, 'walking to 100,0');
});
test('the custom activity variable name is used', () => {
  const w = world({ plan: '6:100,0', activity: 'doing' }, 7); w.run(1); assert.equal(w.v.doing, 'walking to 100,0');
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`✔ schedule: ${passed} tests passed`);
