// 🌗 Day & night clock test: npx tsx scripts/test-daynight.mts
import assert from 'node:assert/strict';
import { DayNight, clockText, daylight, hourNow, skyTint } from '../src/dayNight.ts';
let passed = 0;
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { console.log('✖ ' + n + '\n' + (e as Error).stack); process.exit(1); } };
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);

test('hourNow advances and wraps', () => {
  near(hourNow(8, 1, 60), 9); near(hourNow(23, 1, 90), 0.5); near(hourNow(0, 2, 0), 0); near(hourNow(-1, 0, 5), 23);
});
test('daylight: night 0, noon 1, ramps monotonic', () => {
  assert.equal(daylight(0), 0); assert.equal(daylight(3), 0); assert.equal(daylight(12), 1); assert.equal(daylight(22), 0);
  near(daylight(6), 0.5); near(daylight(19), 0.5);
  let p = -1; for (let h = 5; h <= 7; h += 0.25) { const d = daylight(h); assert.ok(d >= p); p = d; }
  for (let h = 0; h < 24; h += 0.1) { const d = daylight(h); assert.ok(d >= 0 && d <= 1); }
  near(daylight(24), daylight(0));
});
test('clockText', () => {
  assert.equal(clockText(19.5), '7:30 PM'); assert.equal(clockText(0), '12:00 AM'); assert.equal(clockText(12.25), '12:15 PM'); assert.equal(clockText(9.99999), '9:59 AM');
});
test('skyTint: dark at night, none at clear noon, warm at dusk, weather darkens day', () => {
  const night = skyTint(1), noon = skyTint(12), dusk = skyTint(19);
  assert.ok(night.a > 0.5 && night.darkness > 0.7 && night.b > night.r);
  assert.equal(noon.a, 0); assert.equal(noon.darkness, 0);
  assert.ok(dusk.r > dusk.b && dusk.a > 0.05, 'warm');
  assert.ok(skyTint(12, 'storm').a > noon.a && skyTint(12, 'storm').darkness > skyTint(12, 'rain').darkness);
  assert.ok(skyTint(19, 'rain').r - skyTint(19, 'rain').b < dusk.r - dusk.b, 'weather mutes warmth');
  assert.match(night.rgba, /^rgba\(\d+,\d+,\d+,[\d.]+\)$/);
  for (let h = 0; h < 24; h += 0.5) for (const k of ['clear', 'cloudy', 'fog', 'rain', 'snow', 'storm', 'what']) { const t = skyTint(h, k); assert.ok(t.a >= 0 && t.a <= 0.85 && t.darkness >= 0 && t.darkness <= 1 && !/NaN/.test(t.rgba)); }
});
test('DayNight steps and exposes vars', () => {
  const d = new DayNight(); d.start(19, 1, true);
  assert.deepEqual(d.vars(), { clockHour: 19, clockMinute: 0, clockText: '7:00 PM', isNight: 0, daylight: 0.5 });
  d.step(30); assert.equal(d.vars().clockText, '7:30 PM'); // 1 game min per real s
  d.step(300 - 0 + 0 - 0); assert.equal(d.vars().clockText, '12:30 AM'); assert.equal(d.vars().isNight, 1);
  d.setHour(12); assert.equal(d.vars().clockText, '12:00 PM'); d.step(1); assert.equal(d.vars().clockText, '12:01 PM');
  const off = new DayNight(); off.step(100); assert.equal(off.hour, 8);
});
test('draw paints a tint and a glow, nothing when off', () => {
  const calls: string[] = [];
  const ctx: any = { fillStyle: '', fillRect: () => calls.push(String(ctx.fillStyle)), createRadialGradient: () => ({ addColorStop() {} }) };
  const d = new DayNight(); d.draw(ctx, 100, 100); assert.equal(calls.length, 0);
  d.start(1, 0, true); d.draw(ctx, 100, 100); assert.ok(calls.length === 2 && calls[0].startsWith('rgba('));
  calls.length = 0; d.glow = false; d.setHour(12); d.draw(ctx, 100, 100); assert.equal(calls.length, 0);
});
console.log(`🌗 day & night: all ${passed} tests passed`);
