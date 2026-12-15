// scripts/check-live-weather.mts
// 🌦 The REAL internet check for live weather (src/weather.ts): run by GitHub Actions, because the build sandbox
// cannot reach Open-Meteo. Asks a ZIP and some cities, checks each reading is sane, and prints what the game's
// weather variables would say. Usage: npx tsx scripts/check-live-weather.mts
import assert from 'node:assert/strict';
const store = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } };
const { askWeather, weatherVars } = await import('../src/weather.ts');

const asks: Array<['zip' | 'city', string]> = [['zip', '32501'], ['city', 'Pensacola'], ['city', 'Oslo'], ['city', 'Singapore']];
let bad = 0;
for (const [where, place] of asks) {
  store.clear(); // always a fresh internet read
  const r = await askWeather(where, place);
  try {
    assert.equal(r.ready, 1, `${where} ${place}: not live (ready ${r.ready})`);
    const n = r.now!;
    assert.ok(n.tempC > -70 && n.tempC < 60, 'temperature sane: ' + n.tempC);
    assert.ok(n.windKph >= 0 && n.windKph < 400, 'wind sane');
    assert.ok(['clear', 'cloudy', 'fog', 'rain', 'snow', 'storm'].includes(n.kind), 'kind: ' + n.kind);
    const v = weatherVars(n, r.ready);
    console.log(`✓ ${where} ${place}: ${n.place} ${n.icon} ${n.text}, ${n.tempC}°C (feels ${n.feelsC}), wind ${n.windKph} km/h, ${n.day ? 'day' : 'night'}  vars: ${Object.keys(v).length}`);
  } catch (e: any) { bad++; console.log(`✗ ${where} ${place}: ${e.message}`); }
}
// a place that does not exist must fail gently
store.clear();
const nope = await askWeather('city', 'Zzzzqqxx Nowhere');
assert.equal(nope.ready, -1); assert.equal(nope.now, null);
console.log('✓ unknown place fails gently');
if (bad) { console.log(`🌦 live weather: ${bad} failed`); process.exit(1); }
console.log('🌦 live weather: all good');
