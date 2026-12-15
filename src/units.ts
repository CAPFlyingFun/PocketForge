// src/units.ts
// ------------------------------------------------------------
// 📏 METRIC or IMPERIAL: one small pure module (no browser, no game) so a game can show numbers its player's way.
//   • autoUnits(locale): 'imperial' for the US (and Liberia, Myanmar), else 'metric'.
//   • convert(value, from, to): length, speed, temperature, weight, volume, rain depth. Units are named like
//     'm', 'ft', 'kph', 'mph', 'C', 'F', 'kg', 'lb', 'L', 'gal', 'mm', 'in'.
//   • weatherUnitVars(now, system): the weather readings in the chosen system (weatherTemp, weatherFeels, weatherWind,
//     weatherRain) with their unit words (weatherTempUnit "°F", weatherWindUnit "mph", weatherRainUnit "in").
//   • unitWord(system, 'length' | 'speed' | …): what to print after a number ("ft" / "m").
// ------------------------------------------------------------
import type { WeatherNow } from './weather';

export type UnitSystem = 'metric' | 'imperial';
export type Dimension = 'length' | 'speed' | 'temperature' | 'weight' | 'volume';

/** Each unit: its dimension and how many BASE units it is (metre, m/s, kg, litre). Temperature is handled apart. */
const TABLE: Record<string, { dim: Dimension; per: number }> = {
  mm: { dim: 'length', per: 0.001 }, cm: { dim: 'length', per: 0.01 }, m: { dim: 'length', per: 1 }, km: { dim: 'length', per: 1000 },
  in: { dim: 'length', per: 0.0254 }, ft: { dim: 'length', per: 0.3048 }, yd: { dim: 'length', per: 0.9144 }, mi: { dim: 'length', per: 1609.344 },
  mps: { dim: 'speed', per: 1 }, kph: { dim: 'speed', per: 1 / 3.6 }, mph: { dim: 'speed', per: 0.44704 }, fps: { dim: 'speed', per: 0.3048 },
  g: { dim: 'weight', per: 0.001 }, kg: { dim: 'weight', per: 1 }, oz: { dim: 'weight', per: 0.028349523125 }, lb: { dim: 'weight', per: 0.45359237 },
  ml: { dim: 'volume', per: 0.001 }, L: { dim: 'volume', per: 1 }, floz: { dim: 'volume', per: 0.0295735295625 }, gal: { dim: 'volume', per: 3.785411784 },
};
const ALIAS: Record<string, string> = {
  meter: 'm', meters: 'm', metre: 'm', metres: 'm', foot: 'ft', feet: 'ft', inch: 'in', inches: 'in', mile: 'mi', miles: 'mi', yard: 'yd', yards: 'yd',
  kilometer: 'km', kilometers: 'km', 'km/h': 'kph', kmh: 'kph', 'mi/h': 'mph', 'm/s': 'mps', kilogram: 'kg', kilograms: 'kg', pound: 'lb', pounds: 'lb', lbs: 'lb',
  ounce: 'oz', ounces: 'oz', gram: 'g', grams: 'g', liter: 'L', liters: 'L', litre: 'L', litres: 'L', l: 'L', gallon: 'gal', gallons: 'gal',
  celsius: 'C', fahrenheit: 'F', c: 'C', f: 'F', '°c': 'C', '°f': 'F',
};
const norm = (u: string) => { const t = String(u ?? '').trim(); return ALIAS[t.toLowerCase()] ?? ALIAS[t] ?? t; };

const rnd = (n: number, d = 2) => { const k = 10 ** d; return Math.round(n * k) / k; };

/** Convert a number between units of the same kind. Unknown or mismatched units give NaN (never a wrong number). */
export function convert(value: number, from: string, to: string): number {
  const v = Number(value), a = norm(from), b = norm(to);
  if (!Number.isFinite(v)) return NaN;
  if (a === b) return v;
  if ((a === 'C' || a === 'F') && (b === 'C' || b === 'F')) return a === 'C' ? v * 9 / 5 + 32 : (v - 32) * 5 / 9;
  const x = TABLE[a], y = TABLE[b];
  if (!x || !y || x.dim !== y.dim) return NaN;
  return v * x.per / y.per;
}
export const convertRounded = (value: number, from: string, to: string, digits = 2) => rnd(convert(value, from, to), digits);

/** 🌍 US (and the two other countries that still use it) read imperial; everywhere else metric. */
export function autoUnits(locale?: string): UnitSystem {
  const l = String(locale ?? (typeof navigator !== 'undefined' ? navigator.language : '') ?? '');
  return /(^|[-_])(US|LR|MM)$/i.test(l) || /^en-(US|LR|MM)/i.test(l) ? 'imperial' : 'metric';
}
export function systemOf(choice: unknown, locale?: string): UnitSystem {
  return choice === 'metric' || choice === 'imperial' ? choice : autoUnits(locale);
}

const WORDS: Record<UnitSystem, Record<Dimension, string>> = {
  metric: { length: 'm', speed: 'kph', temperature: '°C', weight: 'kg', volume: 'L' },
  imperial: { length: 'ft', speed: 'mph', temperature: '°F', weight: 'lb', volume: 'gal' },
};
export const unitWord = (system: UnitSystem, dim: Dimension) => WORDS[system][dim];

/** The weather in the chosen system (the game puts these beside the older weatherTempF / weatherWindKph ones). */
export function weatherUnitVars(now: WeatherNow | null, system: UnitSystem): Record<string, number | string> {
  const out: Record<string, number | string> = { unitSystem: system, tempUnit: unitWord(system, 'temperature'), speedUnit: unitWord(system, 'speed') };
  if (!now) return out;
  const imp = system === 'imperial';
  return {
    ...out,
    weatherTemp: rnd(imp ? convert(now.tempC, 'C', 'F') : now.tempC, 1), weatherFeels: rnd(imp ? convert(now.feelsC, 'C', 'F') : now.feelsC, 1),
    weatherWind: rnd(imp ? convert(now.windKph, 'kph', 'mph') : now.windKph, 1), weatherRain: rnd(imp ? convert(now.rainMm, 'mm', 'in') : now.rainMm, 2),
    weatherTempUnit: imp ? '°F' : '°C', weatherWindUnit: imp ? 'mph' : 'kph', weatherRainUnit: imp ? 'in' : 'mm',
  };
}
export const UNIT_VAR_NAMES: string[] = Object.keys(weatherUnitVars({ tempC: 1, feelsC: 1, windKph: 1, rainMm: 1 } as WeatherNow, 'metric'));
