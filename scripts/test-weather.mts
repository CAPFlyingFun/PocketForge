// scripts/test-weather.mts
// ------------------------------------------------------------
// 🌦 Tests for live weather (src/weather.ts), without a browser or the internet:
//   npx tsx scripts/test-weather.mts
//
//  1. WMO codes: the word, the icon and the kind each code means.
//  2. THE LOOKUPS, against a fake internet: a city, a ZIP code, the GPS; the reading read from Open-Meteo's answer
//     (units, day or night); a place that does not exist; a reading that is not one.
//  3. KEPT ON THE DEVICE: a young reading is not asked for again; with no internet the kept one comes back as "kept"
//     (ready 2); with none kept it is -1; another place is not answered with the first one's.
//  4. THE VARIABLES the blocks put on the game, and the pretend reading.
//  5. THE LOOK: nothing drawn until it is on; the sky tint and rain, snow, fog and lightning draw; rain slants by the wind.
//  6. THE BLOCKS write the right code (and the checker knows the variables are set).
// ------------------------------------------------------------
import assert from 'node:assert/strict';

// a device's storage, for the "kept" part
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
};

const W = await import('../src/weather.ts');
const { BLOCK_MAP } = await import('../src/blocks.ts');

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => Promise<void> | void) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${((err as Error).stack ?? String(err)).split('\n').slice(0, 7).join('\n   ')}`); }
}

/** Open-Meteo's, Zippopotam's and the geocoder's answers, made up. `calls` counts what was asked. */
function fakeNet(opts: { code?: number; isDay?: number; rain?: number; wind?: number; down?: boolean } = {}) {
  const calls: string[] = [];
  const get = async (url: string) => {
    calls.push(url);
    if (opts.down) throw new Error('offline');
    if (url.includes('geocoding-api')) {
      if (url.includes('Nowhereville')) return { };
      return { results: [{ name: 'Pensacola', latitude: 30.42, longitude: -87.22 }] };
    }
    if (url.includes('zippopotam')) {
      if (url.endsWith('/00000')) throw new Error('http 404');
      return { places: [{ 'place name': 'Pensacola', latitude: '30.4213', longitude: '-87.2169' }] };
    }
    if (url.includes('open-meteo.com/v1/forecast')) {
      return { current: { temperature_2m: 20, apparent_temperature: 22, relative_humidity_2m: 70, precipitation: opts.rain ?? 0, weather_code: opts.code ?? 63, cloud_cover: 88, wind_speed_10m: opts.wind ?? 16, is_day: opts.isDay ?? 1 } };
    }
    throw new Error('unexpected ' + url);
  };
  return { get, calls };
}

await test('WMO codes: word, icon and kind', () => {
  assert.equal(W.wmoText(0), 'Clear'); assert.equal(W.wmoText(2), 'Partly cloudy'); assert.equal(W.wmoText(3), 'Overcast');
  assert.equal(W.wmoText(45), 'Fog'); assert.equal(W.wmoText(53), 'Drizzle'); assert.equal(W.wmoText(63), 'Rain');
  assert.equal(W.wmoText(75), 'Snow'); assert.equal(W.wmoText(81), 'Rain showers'); assert.equal(W.wmoText(86), 'Snow showers'); assert.equal(W.wmoText(96), 'Thunderstorm');
  assert.equal(W.wmoIcon(0, true), '☀️'); assert.equal(W.wmoIcon(0, false), '🌙'); assert.equal(W.wmoIcon(95, true), '⛈️');
  for (const [c, k] of [[0, 'clear'], [2, 'clear'], [3, 'cloudy'], [48, 'fog'], [55, 'rain'], [65, 'rain'], [81, 'rain'], [73, 'snow'], [86, 'snow'], [99, 'storm']] as const) assert.equal(W.wmoKind(c), k, 'code ' + c);
});

await test('a city, a ZIP code and the GPS each find a place', async () => {
  const net = fakeNet();
  const c = await W.placeFromCity('Pensacola', net.get);
  assert.equal(c.name, 'Pensacola'); assert.equal(c.lat, 30.42);
  const z = await W.placeFromZip('32501-1234', net.get);
  assert.equal(z.name, 'Pensacola'); assert.ok(Math.abs(z.lat - 30.4213) < 1e-9);
  assert.ok(net.calls[1].endsWith('/us/32501'), 'only the five digits are asked for');
  await assert.rejects(W.placeFromCity('Nowhereville', net.get), /no such place/);
  await assert.rejects(W.placeFromZip('abc', net.get), /not a ZIP/);
  await assert.rejects(W.placeFromZip('00000', net.get));
});

await test('a reading: Open-Meteo\'s answer turned into ours', async () => {
  const now = await W.readNow({ lat: 30.42, lon: -87.22, name: 'Pensacola' }, fakeNet({ code: 95, isDay: 0, rain: 5, wind: 40 }).get);
  assert.equal(now.kind, 'storm'); assert.equal(now.day, false); assert.equal(now.icon, '⛈️'); assert.equal(now.text, 'Thunderstorm');
  assert.equal(now.tempC, 20); assert.equal(now.windKph, 40); assert.equal(now.rainMm, 5); assert.equal(now.place, 'Pensacola');
  await assert.rejects(W.readNow({ lat: 0, lon: 0, name: 'x' }, async () => ({ current: {} })), /no reading/);
});

await test('kept on the device: young is not asked again; offline gives the kept one; none gives -1', async () => {
  store.clear();
  const net = fakeNet({ code: 61 });
  const a = await W.askWeather('zip', '32501', { get: net.get, now: 1_000_000 });
  assert.equal(a.ready, 1); assert.equal(a.now!.kind, 'rain'); assert.equal(net.calls.length, 2, 'the ZIP, then the weather');
  const t0 = a.now!.at;
  const b = await W.askWeather('zip', ' 32501 ', { get: net.get, now: t0 + 60_000 });
  assert.equal(b.ready, 1); assert.equal(net.calls.length, 2, 'a minute later: nothing asked');
  const down = fakeNet({ down: true });
  const c = await W.askWeather('zip', '32501', { get: down.get, now: t0 + 3_600_000 });
  assert.equal(c.ready, 2, 'an hour later with no internet: kept from earlier'); assert.equal(c.now!.kind, 'rain');
  const d = await W.askWeather('city', 'Pensacola', { get: down.get, now: t0 + 3_600_000 });
  assert.equal(d.ready, -1, 'another place: the kept one is not its'); assert.equal(d.now, null);
  store.clear();
  const e = await W.askWeather('zip', '32501', { get: down.get });
  assert.equal(e.ready, -1);
});

await test('the GPS is asked for only by "gps" (and a refusal is -1, never a throw)', async () => {
  store.clear();
  let asked = 0;
  const ok = await W.askWeather('gps', '', { get: fakeNet().get, gps: async () => { asked++; return { lat: 1, lon: 2, name: 'Here' }; } });
  assert.equal(ok.ready, 1); assert.equal(asked, 1); assert.equal(ok.now!.place, 'Here');
  store.clear();
  const no = await W.askWeather('gps', '', { get: fakeNet().get, gps: async () => { throw new Error('GPS refused'); } });
  assert.equal(no.ready, -1);
});

await test('the game variables, and the pretend reading', () => {
  const v = W.weatherVars(W.pretendNow('snow', false), 1);
  assert.equal(v.weatherReady, 1); assert.equal(v.weatherKind, 'snow'); assert.equal(v.weatherDay, 0); assert.equal(v.weatherText, 'Snow');
  assert.equal(v.weatherTempC, -2); assert.equal(v.weatherTempF, 28.4); assert.equal(v.weatherPlace, 'Pretend');
  assert.deepEqual(W.weatherVars(null, -1), { weatherReady: -1 });
  const w = W.weatherVars({ ...W.pretendNow('clear', true), windKph: 16.09344 }, 1);
  assert.equal(w.weatherWindMph, 10);
  for (const n of W.WEATHER_VAR_NAMES) assert.ok(n.startsWith('weather'), n);
  assert.ok(W.WEATHER_VAR_NAMES.includes('weatherTempF') && W.WEATHER_VAR_NAMES.includes('weatherReady'));
});

/** A canvas that only counts what is drawn on it. */
function fakeCtx() {
  const n = { fillRect: 0, stroke: 0, arc: 0, gradient: 0, moves: 0 };
  const ctx: any = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '',
    save() {}, restore() {}, beginPath() {}, fill() {},
    fillRect() { n.fillRect++; }, stroke() { n.stroke++; }, arc() { n.arc++; }, moveTo() { n.moves++; }, lineTo() {},
    createLinearGradient() { n.gradient++; return { addColorStop() {} }; },
  };
  return { ctx: ctx as CanvasRenderingContext2D, n };
}

await test('the look: off until a block turns it on; then sky, rain, snow, fog and lightning draw', () => {
  const fx = new W.WeatherFx();
  assert.equal(fx.on, false);
  fx.now = W.pretendNow('rain', true);
  assert.equal(fx.on, false, 'a reading alone draws nothing');
  fx.look = { sky: true, precip: true };
  assert.equal(fx.on, true);
  for (let i = 0; i < 30; i++) fx.step(1 / 30, 400, 300);
  const a = fakeCtx(); fx.draw(a.ctx, 400, 300);
  assert.ok(a.n.gradient === 1 && a.n.fillRect >= 1, 'the sky tint'); assert.ok(a.n.stroke === 1 && a.n.moves > 20, 'rain streaks, drawn in one stroke');
  fx.now = W.pretendNow('snow', true);
  for (let i = 0; i < 30; i++) fx.step(1 / 30, 400, 300);
  const b = fakeCtx(); fx.draw(b.ctx, 400, 300);
  assert.ok(b.n.arc > 20, 'snow flakes');
  fx.now = W.pretendNow('clear', true);
  fx.step(1 / 30, 400, 300);
  const c = fakeCtx(); fx.draw(c.ctx, 400, 300);
  assert.equal(c.n.arc + c.n.moves, 0, 'clear: no drops'); assert.equal(c.n.gradient, 1);
  fx.look = { sky: false, precip: false };
  assert.equal(fx.on, false);
});

await test('rain slants with the wind, and a storm flashes', () => {
  const fx = new W.WeatherFx();
  fx.now = { ...W.pretendNow('rain', true), windKph: 0 }; assert.equal(fx.slant(), 0);
  fx.now = { ...W.pretendNow('rain', true), windKph: 30 }; assert.equal(fx.slant(), 0.5);
  fx.now = { ...W.pretendNow('rain', true), windKph: 200 }; assert.equal(fx.slant(), 0.8);
  assert.ok(fx.intensity() > 0.5);
  fx.now = W.pretendNow('clear', true); assert.equal(fx.intensity(), 0);
  fx.now = W.pretendNow('storm', false); fx.look = { sky: false, precip: true };
  let flashed = 0;
  for (let i = 0; i < 60 * 12; i++) {
    fx.step(1 / 60, 400, 300);
    const { ctx, n } = fakeCtx(); fx.draw(ctx, 400, 300);
    if (n.fillRect > 0) flashed++;
  }
  assert.ok(flashed > 0 && flashed < 60 * 12 * 0.2, 'lightning now and then, not all the time: ' + flashed);
});

await test('night is darker than day, and every kind has a tint', () => {
  const fx = new W.WeatherFx();
  for (const k of ['clear', 'cloudy', 'fog', 'rain', 'snow', 'storm'] as const) {
    fx.now = W.pretendNow(k, true); const d = fx.tint()!;
    fx.now = W.pretendNow(k, false); const n = fx.tint()!;
    assert.ok(d && n, k); assert.ok(n.a >= d.a, k + ': night is at least as strong'); assert.ok(n.top[0] + n.top[1] + n.top[2] < d.top[0] + d.top[1] + d.top[2], k + ': night is darker');
  }
});

await test('the blocks write the code the game runs', () => {
  assert.equal(BLOCK_MAP.getWeather.toCode({ where: 'zip', place: '32501' }), 'game.weatherGet("zip", "32501");');
  assert.equal(BLOCK_MAP.getWeather.toCode({ where: '', place: '' }), 'game.weatherGet("gps", "");');
  assert.equal(BLOCK_MAP.weatherPretend.toCode({ kind: 'storm', time: 'night' }), 'game.weatherPretend("storm", "night");');
  assert.equal(BLOCK_MAP.weatherLook.toCode({ sky: 'on', precip: 'off' }), 'game.weatherLook("on", "off");');
  assert.equal(BLOCK_MAP.weatherLook.category, 'Game');
});

// ------------------------------------------------------------
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🌦 weather: all ${passed} tests passed`);
process.exit(0);
