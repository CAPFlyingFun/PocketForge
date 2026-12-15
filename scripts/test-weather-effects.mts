// 🌦 Weather effects test (no browser): npx tsx scripts/test-weather-effects.mts
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';
import { weatherEffects } from '../src/behaviours/weatherEffects.ts';
import { pretendNow, weatherVars } from '../src/weather.ts';

let passed = 0;
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { console.log('✖ ' + n + '\n' + (e as Error).stack); process.exit(1); } };
const wrap = (def: EventDef) => `with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const fn = (def: EventDef) => new Function('self', 'game', 'other', wrap(def)) as (s: any, g: any, o: any) => void;
const near = (a: number, b: number, e: number, m = '') => assert.ok(Math.abs(a - b) <= e, `${m} ${a} vs ${b}`);

/** a node + game; frames: collisions (while touching) then stepEnd, like runtime.ts */
function world(s: Record<string, any>, touching: string[] = []) {
  const evs = weatherEffects.events({ ...Object.fromEntries(weatherEffects.settings.map((d) => [d.key, d.default])), ...s }, {} as any);
  const game: any = { vars: {} as Record<string, any>, dt: 1 / 60, time: 0 };
  const self: any = { x: 100, y: 100, vars: { hp: 10, hpMax: 10 }, hspeed: 0, vspeed: 0 };
  const compiled = evs.map((e) => ({ e, f: fn(e) }));
  compiled.filter((c) => c.e.type === 'create').forEach((c) => c.f(self, game, null));
  return {
    game, self,
    weather(kind: any, day = true, over: any = {}) { Object.assign(game.vars, weatherVars({ ...pretendNow(kind, day), ...over }, 1)); },
    frame(vx = 0, vy = 0) {
      game.time += game.dt;
      self.x += vx * game.dt; self.y += vy * game.dt; // "its move by its speed"
      for (const c of compiled) if (c.e.type === 'collision' && touching.includes(String(c.e.param))) c.f(self, game, { name: c.e.param });
      compiled.filter((c) => c.e.type === 'stepEnd').forEach((c) => c.f(self, game, null));
    },
    play(sec: number, vx = 0, vy = 0) { for (let i = 0; i < Math.round(sec * 60); i++) this.frame(vx, vy); },
  };
}

test('every setting at its edges compiles', () => {
  for (const d of weatherEffects.settings) for (const v of [d.default, 0, 1e6, -5, '', 'x"y\'z']) {
    for (const def of weatherEffects.events({ [d.key]: v, shelter: 'Tent "1", House 2' }, {} as any))
      new Function('self', 'game', 'other', wrap(def));
  }
  assert.ok(!/\bvar\b/.test(weatherEffects.events({ shelter: 'Tent' }, {} as any).map(eventToCode).join('\n')));
});
test('nothing happens before a reading', () => {
  const w = world({}); w.play(1); near(w.self.x, 100, 1e-9); assert.equal(w.self.vars.hp, 10);
});
test('wind pushes toward its direction, per mph', () => {
  const w = world({ windDir: 'e', windPush: 2, windMin: 0 }); w.weather('clear', true, { windKph: 16.09344 }); // 10 mph
  w.play(1); near(w.self.x, 120, 0.5, 'east'); near(w.self.y, 100, 1e-6);
  const n = world({ windDir: 'n', windPush: 2, windMin: 0 }); n.weather('clear', true, { windKph: 16.09344 }); n.play(1); near(n.self.y, 80, 0.5, 'north');
});
test('storm gusts harder', () => {
  const a = world({ windMin: 0 }); a.weather('clear', true, { windKph: 32 }); a.play(1);
  const b = world({ windMin: 0 }); b.weather('storm', true, { windKph: 32 }); b.play(1);
  assert.ok((b.self.x - 100) > (a.self.x - 100) * 1.4);
});
test('rain / snow slow what it moves', () => {
  const clear = world({ windPush: 0 }); clear.weather('clear'); clear.play(1, 100); near(clear.self.x, 200, 0.5);
  const rain = world({ windPush: 0, slowRain: 25 }); rain.weather('rain'); rain.play(1, 100); near(rain.self.x, 175, 0.5, 'rain');
  const snow = world({ windPush: 0, slowSnow: 50 }); snow.weather('snow'); snow.play(1, 100); near(snow.self.x, 150, 0.5, 'snow');
  const fog = world({ windPush: 0 }); fog.weather('fog'); fog.play(1, 100); near(fog.self.x, 200, 0.5, 'fog default 0');
});
test('cold drains, heat drains, comfortable heals, kept 0..max', () => {
  const c = world({ windPush: 0, coldDrain: 1 }); c.weather('clear', true, { feelsC: (30 - 32) * 5 / 9 }); // 30F: 20 below 50 -> 2/s
  c.play(2); near(c.self.vars.hp, 6, 0.1, 'cold');
  const h = world({ windPush: 0, hotDrain: 2 }); h.weather('clear', true, { feelsC: (105 - 32) * 5 / 9 }); // 20 over 85 -> 4/s
  h.play(1); near(h.self.vars.hp, 6, 0.1, 'hot');
  const r = world({ windPush: 0, heal: 1 }); r.self.vars.hp = 5; r.weather('clear', true, { feelsC: 21, tempC: 21 }); r.play(2); near(r.self.vars.hp, 7, 0.1, 'heal');
  r.play(10); assert.equal(r.self.vars.hp, 10);
  const z = world({ windPush: 0, coldDrain: 100 }); z.weather('clear', true, { feelsC: -20 }); z.play(2); assert.equal(z.self.vars.hp, 0);
  const none = world({ windPush: 0, name: '' }); none.weather('clear', true, { feelsC: -20 }); none.play(2); assert.equal(none.self.vars.hp, 10);
});
test('shelter cancels everything while touched, and ends when it leaves', () => {
  const s = world({ shelter: 'Tent', windMin: 0, slowRain: 50 }, ['Tent']); s.weather('rain', true, { windKph: 40, feelsC: -20 });
  s.play(1, 100); near(s.self.x, 200, 0.5); assert.equal(s.self.vars.hp, 10);
  const o = world({ shelter: 'Tent', windMin: 0, slowRain: 50 }, []); o.weather('rain', true, { windKph: 40, feelsC: -20 });
  o.play(1, 100); assert.ok(o.self.x < 190 || o.self.x > 210 || o.self.vars.hp < 10);
  assert.ok(o.self.vars.hp < 10);
});
test('live off: ignores the weather', () => {
  const w = world({ live: false }); w.weather('storm', true, { windKph: 80, feelsC: -30 }); w.play(1, 100);
  near(w.self.x, 200, 0.5); assert.equal(w.self.vars.hp, 10);
});
test('same at 30 and 120 fps', () => {
  const run = (dt: number) => { const w = world({ windMin: 0 }); w.game.dt = dt; w.weather('rain', true, { windKph: 20, feelsC: 0 }); for (let i = 0; i < 1 / dt; i++) w.frame(50 / 1 * 0 + 50 * 1, 0); return w.self; };
  const a = run(1 / 30), b = run(1 / 120);
  near(a.x, b.x, 1, 'x'); near(a.vars.hp, b.vars.hp, 0.1, 'hp');
});
console.log(`🌦 weather effects: all ${passed} tests passed`);
