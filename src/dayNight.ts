// 🌗 DAY & NIGHT CLOCK (pure: no runtime, no DOM but a canvas context handed to draw)
//
// A game clock (game minutes per real second, a start hour) with a sky overlay: dark and blue at night, a warm tint at dawn
// and dusk, an optional sun / moon glow arcing over the top. Weather (weather.ts's kinds) dulls the warm tints and darkens
// the day a little. Like WeatherFx it is drawn over the room, under the HUD.
//
// Game variables it exposes (`DayNight.vars()`): clockHour (0-23), clockMinute (0-59), clockText ("7:30 PM"),
// isNight (1/0), daylight (0..1, 2 decimals).

export type DayKind = 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm' | string;

export const DAWN: [number, number] = [5, 7];   // daylight ramps 0 -> 1 between these hours
export const DUSK: [number, number] = [18, 20]; // and 1 -> 0 between these

const smooth = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const wrap24 = (h: number) => ((h % 24) + 24) % 24;

/** The hour (0 <= h < 24, fractional) after `elapsedSec` real seconds, from `startHour` at `minutesPerSecond` game minutes a second. */
export function hourNow(startHour: number, minutesPerSecond: number, elapsedSec: number): number {
  return wrap24((Number(startHour) || 0) + (Number(minutesPerSecond) || 0) * elapsedSec / 60);
}

/** How bright the day is: 0 (night) to 1 (full day), ramping over the dawn and the dusk. */
export function daylight(hour: number): number {
  const h = wrap24(hour);
  if (h < DAWN[0] || h >= DUSK[1]) return 0;
  if (h < DAWN[1]) return smooth((h - DAWN[0]) / (DAWN[1] - DAWN[0]));
  if (h < DUSK[0]) return 1;
  return 1 - smooth((h - DUSK[0]) / (DUSK[1] - DUSK[0]));
}

/** "7:30 PM" for an hour (fractional ok). */
export function clockText(hour: number): string {
  const h = wrap24(hour), hh = Math.floor(h), mm = Math.floor((h - hh) * 60 + 1e-9);
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
}

export interface SkyTint { r: number; g: number; b: number; a: number; rgba: string; /** 0 (bright) to 1 (darkest) */ darkness: number }

/**
 * The overlay for an hour and a kind of weather: night blue, dawn / dusk orange, none by day.
 * Bad weather mutes the warm tint and darkens the day (storm most).
 */
export function skyTint(hour: number, weatherKind: DayKind = 'clear'): SkyTint {
  const d = daylight(hour);
  const night = 1 - d;
  // warmth peaks mid-ramp (d = 0.5) and is 0 at full day or full night
  const warm = Math.max(0, 1 - Math.abs(d - 0.5) * 2) ;
  const wx = { clear: 0, cloudy: 0.12, fog: 0.15, rain: 0.2, snow: 0.1, storm: 0.32 }[weatherKind as string] ?? 0;
  const dull = weatherKind === 'clear' || weatherKind == null ? 1 : 0.4;
  // colours: night (14, 24, 58), warm (255, 140, 60), day-weather grey (60, 70, 85)
  const nA = night * 0.62, wA = warm * 0.28 * dull, gA = d * wx;
  const a = Math.min(0.85, nA + wA + gA);
  let r = 0, g = 0, b = 0;
  if (a > 0) { r = (14 * nA + 255 * wA + 60 * gA) / (nA + wA + gA); g = (24 * nA + 140 * wA + 70 * gA) / (nA + wA + gA); b = (58 * nA + 60 * wA + 85 * gA) / (nA + wA + gA); }
  r = Math.round(r); g = Math.round(g); b = Math.round(b); const ar = Math.round(a * 1000) / 1000;
  return { r, g, b, a: ar, rgba: `rgba(${r},${g},${b},${ar})`, darkness: Math.min(1, Math.round((night * 0.8 + d * wx * 0.8) * 1000) / 1000) };
}

/** The clock and its overlay. One per game. */
export class DayNight {
  enabled = false;
  minutesPerSecond = 2;
  startHour = 8;
  /** a sun by day and a moon by night, glowing over the top */
  glow = true;
  /** the weather's kind (weatherKind), set by the game */
  weatherKind: DayKind = 'clear';
  private t = 0;
  private offset = 0;

  /** Start (or restart) the clock: `startHour` now, `minutesPerSecond` game minutes each real second. */
  start(startHour = this.startHour, minutesPerSecond = this.minutesPerSecond, glow = this.glow) {
    this.startHour = wrap24(startHour); this.minutesPerSecond = Math.max(0, Number(minutesPerSecond) || 0); this.glow = !!glow;
    this.t = 0; this.offset = 0; this.enabled = true;
  }
  /** Jump to an hour (the clock keeps going from there). */
  setHour(h: number) { this.offset = wrap24(h) - hourNow(this.startHour, this.minutesPerSecond, this.t); }
  get hour(): number { return wrap24(hourNow(this.startHour, this.minutesPerSecond, this.t) + this.offset); }
  step(dt: number) { if (this.enabled) this.t += dt; }
  tint(): SkyTint { return skyTint(this.hour, this.weatherKind); }

  /** What the game's variables say now. */
  vars(): Record<string, number | string> {
    const h = this.hour, d = daylight(h);
    return { clockHour: Math.floor(h), clockMinute: Math.floor((h - Math.floor(h)) * 60 + 1e-9), clockText: clockText(h), isNight: d < 0.2 ? 1 : 0, daylight: Math.round(d * 100) / 100 };
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number) {
    if (!this.enabled) return;
    const hr = this.hour, t = skyTint(hr, this.weatherKind);
    if (t.a > 0) { ctx.fillStyle = t.rgba; ctx.fillRect(0, 0, w, h); }
    if (this.glow) {
      // sun 6:00-18:00, moon 18:00-6:00: along an arc over the top of the view
      const sunUp = hr >= 6 && hr < 18, p = sunUp ? (hr - 6) / 12 : ((hr >= 18 ? hr - 18 : hr + 6) / 12);
      const x = w * (0.1 + 0.8 * p), y = h * (0.16 - 0.1 * Math.sin(Math.PI * p)) + h * 0.04;
      const r = Math.min(w, h) * 0.28;
      const cloudy = this.weatherKind === 'clear' ? 1 : 0.35;
      const edge = Math.sin(Math.PI * p); // fades near the horizon
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const c = sunUp ? '255,226,140' : '190,210,255';
      g.addColorStop(0, `rgba(${c},${0.38 * edge * cloudy})`);
      g.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
}
