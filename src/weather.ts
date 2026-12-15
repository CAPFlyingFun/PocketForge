// 🌦 LIVE WEATHER (Joshua, 2026-12-14: "add a free 'Get Live Weather' option" -- the idea comes from Ant Scout's weather.js)
//
// Free and no key: Open-Meteo for the weather, Open-Meteo's geocoder for a city, Zippopotam.us for a US ZIP code,
// the device's own GPS for "where I am". The last reading is kept on the device, so a game still has weather with no
// internet (it says so: weatherReady is 2, "kept from earlier").
//
// What a game reads (game variables, set when a reading lands -- the blocks write them, nothing else does):
//   weatherReady   0 not asked yet / waiting · 1 live · 2 kept from earlier (offline) · -1 could not get it
//   weatherTempF, weatherTempC, weatherFeelsF, weatherWindMph, weatherWindKph, weatherRainMm, weatherCloud (0-100),
//   weatherHumidity (0-100), weatherCode (WMO), weatherText ("Rain"), weatherIcon ("🌧️"), weatherKind
//   ("clear" | "cloudy" | "fog" | "rain" | "snow" | "storm"), weatherDay (1 day, 0 night), weatherPlace ("Pensacola")
//
// The look (sky tint, rain, snow, fog, lightning) is drawn over the room by `WeatherFx.draw`, in the game's own
// view, under the HUD, in 2D and in 3D rooms alike. It is OFF until a block turns it on.

export type WeatherKind = 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm';
export type WeatherWhere = 'gps' | 'zip' | 'city';

export interface WeatherNow {
  code: number; kind: WeatherKind; text: string; icon: string; day: boolean;
  tempC: number; feelsC: number; windKph: number; rainMm: number; cloud: number; humidity: number;
  place: string; at: number;
}

/** WMO weather code -> a plain word (Open-Meteo's own table). */
export function wmoText(c: number): string {
  if (c === 0) return 'Clear';
  if (c <= 2) return 'Partly cloudy';
  if (c === 3) return 'Overcast';
  if (c === 45 || c === 48) return 'Fog';
  if (c >= 51 && c <= 57) return 'Drizzle';
  if (c >= 61 && c <= 67) return 'Rain';
  if (c >= 71 && c <= 77) return 'Snow';
  if (c >= 80 && c <= 82) return 'Rain showers';
  if (c >= 85 && c <= 86) return 'Snow showers';
  if (c >= 95) return 'Thunderstorm';
  return 'Clear';
}
export function wmoIcon(c: number, day: boolean): string {
  if (c === 0) return day ? '☀️' : '🌙';
  if (c <= 2) return day ? '🌤️' : '☁️';
  if (c === 3) return '☁️';
  if (c === 45 || c === 48) return '🌫️';
  if (c >= 51 && c <= 67) return '🌧️';
  if (c >= 71 && c <= 77) return '❄️';
  if (c >= 80 && c <= 82) return '🌦️';
  if (c >= 85 && c <= 86) return '🌨️';
  if (c >= 95) return '⛈️';
  return '🌤️';
}
export function wmoKind(c: number): WeatherKind {
  if (c === 45 || c === 48) return 'fog';
  if (c >= 95) return 'storm';
  if (c >= 71 && c <= 77) return 'snow';
  if (c >= 85 && c <= 86) return 'snow';
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return 'rain';
  if (c === 3) return 'cloudy';
  return 'clear';
}

/** What "pretend it is rain" means: a code to use (the block's choices). */
export const PRETEND_CODE: Record<WeatherKind, number> = { clear: 0, cloudy: 3, fog: 45, rain: 63, snow: 73, storm: 95 };

const cToF = (c: number) => Math.round((c * 9 / 5 + 32) * 10) / 10;
const kphToMph = (k: number) => Math.round(k * 0.621371 * 10) / 10;

/** A reading made up from a kind (for "pretend the weather is…" and for tests). */
export function pretendNow(kind: WeatherKind, day: boolean, base?: Partial<WeatherNow>): WeatherNow {
  const code = PRETEND_CODE[kind];
  const wet = kind === 'rain' || kind === 'storm' || kind === 'snow';
  return {
    code, kind, text: wmoText(code), icon: wmoIcon(code, day), day,
    tempC: kind === 'snow' ? -2 : 21, feelsC: kind === 'snow' ? -6 : 21, windKph: kind === 'storm' ? 38 : wet ? 16 : 8,
    rainMm: kind === 'storm' ? 6 : kind === 'rain' ? 2.5 : kind === 'snow' ? 1.5 : 0,
    cloud: kind === 'clear' ? 5 : kind === 'cloudy' ? 90 : kind === 'fog' ? 80 : 95, humidity: wet || kind === 'fog' ? 90 : 45,
    place: 'Pretend', at: Date.now(), ...base,
  };
}

// ---------- the lookups (all CORS-friendly, none needs a key) ----------

export interface Place { lat: number; lon: number; name: string }

type Fetcher = (url: string) => Promise<any>;
const defaultFetch: Fetcher = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error('http ' + r.status);
  return r.json();
};

export async function placeFromCity(name: string, get: Fetcher = defaultFetch): Promise<Place> {
  const d = await get('https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=' + encodeURIComponent(name.trim()));
  const p = d?.results?.[0];
  if (!p) throw new Error('no such place');
  return { lat: p.latitude, lon: p.longitude, name: p.name };
}
export async function placeFromZip(zip: string, get: Fetcher = defaultFetch): Promise<Place> {
  const z = zip.trim().slice(0, 5);
  if (!/^\d{5}$/.test(z)) throw new Error('not a ZIP code');
  const d = await get('https://api.zippopotam.us/us/' + z);
  const p = d?.places?.[0];
  if (!p) throw new Error('no such ZIP');
  return { lat: Number(p.latitude), lon: Number(p.longitude), name: p['place name'] || z };
}
export function placeFromGps(): Promise<Place> {
  return new Promise((ok, no) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) { no(new Error('no GPS')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude, name: 'Here' }),
      () => no(new Error('GPS refused')),
      { maximumAge: 600000, timeout: 10000 });
  });
}
export async function readNow(p: Place, get: Fetcher = defaultFetch): Promise<WeatherNow> {
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + p.lat.toFixed(3) + '&longitude=' + p.lon.toFixed(3)
    + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,is_day'
    + '&timezone=auto';
  const d = await get(url);
  const c = d?.current;
  if (!c || typeof c.weather_code !== 'number') throw new Error('no reading');
  const day = c.is_day === 1;
  return {
    code: c.weather_code, kind: wmoKind(c.weather_code), text: wmoText(c.weather_code), icon: wmoIcon(c.weather_code, day), day,
    tempC: Number(c.temperature_2m), feelsC: Number(c.apparent_temperature ?? c.temperature_2m), windKph: Number(c.wind_speed_10m ?? 0),
    rainMm: Number(c.precipitation ?? 0), cloud: Number(c.cloud_cover ?? 0), humidity: Number(c.relative_humidity_2m ?? 0),
    place: p.name, at: Date.now(),
  };
}

// ---------- kept on the device ----------

const KEPT = 'pf-weather-kept';
const FRESH_MS = 10 * 60 * 1000; // a reading this young is not asked for again
interface Kept { key: string; now: WeatherNow }
function keptRead(): Kept | null { try { return JSON.parse(localStorage.getItem(KEPT) || 'null'); } catch { return null; } }
function keptWrite(k: Kept) { try { localStorage.setItem(KEPT, JSON.stringify(k)); } catch { /* full or private: it just is not kept */ } }

/** What the game variables say for a reading (the blocks write these). `ready`: 1 live, 2 kept, -1 could not. */
export function weatherVars(now: WeatherNow | null, ready: number): Record<string, number | string> {
  if (!now) return { weatherReady: ready };
  return {
    weatherReady: ready, weatherTempC: Math.round(now.tempC * 10) / 10, weatherTempF: cToF(now.tempC), weatherFeelsF: cToF(now.feelsC),
    weatherWindKph: Math.round(now.windKph * 10) / 10, weatherWindMph: kphToMph(now.windKph), weatherRainMm: now.rainMm,
    weatherCloud: now.cloud, weatherHumidity: now.humidity, weatherCode: now.code, weatherText: now.text, weatherIcon: now.icon,
    weatherKind: now.kind, weatherDay: now.day ? 1 : 0, weatherPlace: now.place,
  };
}

/** The names a reading puts on the game's variables (the checker knows them as set once a weather block is used). */
export const WEATHER_VAR_NAMES: string[] = Object.keys(weatherVars(pretendNow('clear', true), 1));

/**
 * Ask for the weather: from the device if it is young enough, else the internet, else what was kept. Never throws.
 * `fetcher` and `gps` are there so a test can stand in for the internet.
 */
export async function askWeather(where: WeatherWhere, place: string, opts: { get?: Fetcher; gps?: () => Promise<Place>; now?: number } = {}): Promise<{ now: WeatherNow | null; ready: number }> {
  const get = opts.get ?? defaultFetch, t = opts.now ?? Date.now();
  const key = where + ':' + (where === 'gps' ? '' : place.trim().toLowerCase());
  const kept = keptRead();
  if (kept && kept.key === key && t - kept.now.at < FRESH_MS) return { now: kept.now, ready: 1 };
  try {
    const p = where === 'gps' ? await (opts.gps ?? placeFromGps)() : where === 'zip' ? await placeFromZip(place, get) : await placeFromCity(place, get);
    const now = await readNow(p, get);
    keptWrite({ key, now });
    return { now, ready: 1 };
  } catch {
    if (kept && kept.key === key) return { now: kept.now, ready: 2 };
    return { now: null, ready: -1 };
  }
}

// ---------- the look ----------

export interface WeatherLook { sky: boolean; precip: boolean }

interface Drop { x: number; y: number; v: number; s: number }

/** The sky tint and the rain, snow, fog and lightning drawn over a room. One of these per game. */
export class WeatherFx {
  now: WeatherNow | null = null;
  look: WeatherLook = { sky: false, precip: false };
  private drops: Drop[] = [];
  private t = 0;
  private bolt = 0; // seconds of lightning left
  private nextBolt = 4;
  private seed = 12345;
  private rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }

  get on() { return !!this.now && (this.look.sky || this.look.precip); }

  /** How many drops (0 to 1 of the most) a reading rains or snows. */
  intensity(): number {
    const n = this.now; if (!n) return 0;
    if (n.kind === 'rain' || n.kind === 'storm' || n.kind === 'snow') {
      const byMm = Math.min(1, n.rainMm / 4);
      const byKind = n.kind === 'storm' ? 1 : n.kind === 'rain' ? 0.55 : 0.5;
      return Math.max(0.25, Math.min(1, Math.max(byMm, byKind)));
    }
    return 0;
  }
  /** The slant of rain by the wind, in pixels sideways per pixel down (0 to 0.8). */
  slant(): number { return this.now ? Math.min(0.8, this.now.windKph / 60) : 0; }

  /** The sky tint: top and bottom colours and how strong (0 to 1). */
  tint(): { top: [number, number, number]; bot: [number, number, number]; a: number } | null {
    const n = this.now; if (!n) return null;
    const day = n.day;
    switch (n.kind) {
      case 'clear': return day ? { top: [126, 200, 232], bot: [255, 244, 214], a: 0.07 } : { top: [11, 22, 52], bot: [26, 42, 74], a: 0.45 };
      case 'cloudy': return day ? { top: [150, 168, 182], bot: [201, 208, 200], a: 0.25 } : { top: [22, 30, 46], bot: [42, 50, 62], a: 0.5 };
      case 'fog': return day ? { top: [178, 184, 188], bot: [202, 205, 203], a: 0.3 } : { top: [40, 46, 56], bot: [70, 76, 84], a: 0.5 };
      case 'snow': return day ? { top: [190, 205, 220], bot: [227, 233, 236], a: 0.25 } : { top: [40, 50, 66], bot: [70, 80, 96], a: 0.5 };
      case 'rain': return day ? { top: [108, 122, 138], bot: [150, 160, 160], a: 0.32 } : { top: [16, 22, 34], bot: [30, 38, 52], a: 0.55 };
      case 'storm': return day ? { top: [70, 78, 92], bot: [98, 104, 112], a: 0.42 } : { top: [12, 16, 26], bot: [24, 30, 44], a: 0.6 };
    }
  }

  step(dt: number, w: number, h: number) {
    this.t += dt;
    const n = this.now;
    if (!n || !this.look.precip) { this.drops.length = 0; return; }
    const snow = n.kind === 'snow';
    const want = Math.round((w * h) / (snow ? 5200 : 6500) * this.intensity() * 2);
    while (this.drops.length < want) this.drops.push({ x: this.rnd() * (w + 200) - 100, y: this.rnd() * h, v: 0.8 + this.rnd() * 0.5, s: this.rnd() });
    if (this.drops.length > want) this.drops.length = want;
    const sl = this.slant();
    for (const d of this.drops) {
      if (snow) {
        d.y += (60 + 50 * d.s) * d.v * dt;
        d.x += (Math.sin(this.t * 1.3 + d.s * 40) * 18 + n.windKph * 1.2) * dt;
      } else {
        d.y += (620 + 260 * d.s) * d.v * dt;
        d.x += (620 + 260 * d.s) * d.v * dt * sl;
      }
      if (d.y > h + 10) { d.y = -10; d.x = this.rnd() * (w + 200) - 100; }
      if (d.x > w + 100) d.x -= w + 200;
    }
    if (n.kind === 'storm') {
      this.nextBolt -= dt;
      if (this.bolt > 0) this.bolt -= dt;
      if (this.nextBolt <= 0) { this.bolt = 0.18; this.nextBolt = 3 + this.rnd() * 7; }
    }
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const n = this.now; if (!n) return;
    if (this.look.sky) {
      const t = this.tint();
      if (t) {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, `rgba(${t.top[0]},${t.top[1]},${t.top[2]},${t.a})`);
        g.addColorStop(1, `rgba(${t.bot[0]},${t.bot[1]},${t.bot[2]},${t.a * 0.7})`);
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }
      if (n.kind === 'fog') { ctx.fillStyle = n.day ? 'rgba(225,228,230,0.28)' : 'rgba(90,98,110,0.28)'; ctx.fillRect(0, 0, w, h); }
    }
    if (this.look.precip && this.drops.length) {
      ctx.save();
      if (n.kind === 'snow') {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        for (const d of this.drops) { const r = 1.2 + d.s * 2; ctx.beginPath(); ctx.arc(d.x, d.y, r, 0, Math.PI * 2); ctx.fill(); }
      } else {
        const sl = this.slant();
        ctx.strokeStyle = n.day ? 'rgba(190,210,235,0.55)' : 'rgba(170,190,225,0.5)'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
        ctx.beginPath();
        for (const d of this.drops) { const len = 10 + d.s * 10; ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - len * sl, d.y - len); }
        ctx.stroke();
      }
      ctx.restore();
    }
    if (this.look.precip && this.bolt > 0) { ctx.fillStyle = `rgba(255,255,255,${Math.min(0.7, this.bolt * 4)})`; ctx.fillRect(0, 0, w, h); }
  }
}
