// 📏 Tests for metric / imperial (src/units.ts and the Game's unitsUse / unitsConvert):  npx tsx scripts/test-units.mts
import assert from 'node:assert/strict';
import { convert, convertRounded, autoUnits, systemOf, weatherUnitVars, unitWord } from '../src/units.ts';
import { pretendNow } from '../src/weather.ts';
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
let n = 0; const ok = (name: string, f: () => void) => { f(); n++; console.log('✓', name); };

ok('lengths', () => { near(convert(1, 'mi', 'km'), 1.609344); near(convert(100, 'ft', 'm'), 30.48); near(convert(12, 'in', 'ft'), 1); near(convert(5, 'feet', 'cm'), 152.4); });
ok('speed', () => { near(convert(60, 'mph', 'kph'), 96.56064); near(convert(10, 'm/s', 'kph'), 36); });
ok('temperature', () => { near(convert(0, 'C', 'F'), 32); near(convert(212, 'F', 'C'), 100); near(convert(-40, 'C', 'F'), -40); near(convert(37, '°C', '°F'), 98.6); });
ok('weight and volume', () => { near(convert(1, 'kg', 'lb'), 2.2046226, 1e-5); near(convert(1, 'gal', 'L'), 3.785411784); near(convert(16, 'oz', 'lb'), 1, 1e-6); });
ok('wrong kinds and junk give NaN, never a wrong number', () => { assert.ok(Number.isNaN(convert(1, 'kg', 'm'))); assert.ok(Number.isNaN(convert(1, 'parsec', 'm'))); assert.ok(Number.isNaN(convert(NaN, 'm', 'ft'))); });
ok('same unit is itself', () => { assert.equal(convert(7, 'm', 'm'), 7); });
ok('rounded', () => { assert.equal(convertRounded(100, 'ft', 'm'), 30.48); assert.equal(convertRounded(1, 'ft', 'm', 1), 0.3); });
ok('auto picks by locale', () => { assert.equal(autoUnits('en-US'), 'imperial'); assert.equal(autoUnits('en-GB'), 'metric'); assert.equal(autoUnits('de-DE'), 'metric'); assert.equal(autoUnits('es-US'), 'imperial'); assert.equal(systemOf('metric', 'en-US'), 'metric'); assert.equal(systemOf('auto', 'en-US'), 'imperial'); });
ok('unit words', () => { assert.equal(unitWord('imperial', 'speed'), 'mph'); assert.equal(unitWord('metric', 'temperature'), '°C'); });
ok('weather in each system', () => {
  const now = { ...pretendNow('rain', true), tempC: 20, feelsC: 18, windKph: 16.09344, rainMm: 25.4 };
  const m = weatherUnitVars(now, 'metric'), i = weatherUnitVars(now, 'imperial');
  assert.equal(m.weatherTemp, 20); assert.equal(m.weatherTempUnit, '°C'); assert.equal(m.weatherWindUnit, 'kph');
  assert.equal(i.weatherTemp, 68); assert.equal(i.weatherFeels, 64.4); assert.equal(i.weatherWind, 10); assert.equal(i.weatherRain, 1); assert.equal(i.weatherRainUnit, 'in');
  assert.deepEqual(Object.keys(weatherUnitVars(null, 'metric')).sort(), ['speedUnit', 'tempUnit', 'unitSystem']);
});
console.log(`📏 units: all ${n} tests passed`);
