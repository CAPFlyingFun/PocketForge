// behaviours/weatherEffects.ts
// ------------------------------------------------------------
// 🌦 WEATHER EFFECTS: a node reacts to the game's weather (the 🌦 blocks, weather.ts: weatherKind, weatherWindMph,
// weatherFeelsF, weatherTempF, weatherReady live on game.vars).
//
//   💨 wind pushes it (a direction, px/s for each mph; a storm gusts harder)
//   🌧 rain, ❄️ snow, ⛈ storm, 🌫 fog slow it (a % each)
//   🥶 / 🥵 beyond a comfortable range (°F) a variable of its own (health, stamina…) drains each second; inside it, it can heal
//   🏠 "shelter" nodes (a list of names): while it touches one, the weather does nothing to it
//   🔌 "Use the game's weather" off: it ignores the weather entirely
//
// The events it makes (Custom code, explained):
//   ✨ When created                      its keeper (self.vars._weatherFx)
//   💥 When touching …                   one for each shelter: it's sheltered this frame
//   🌇 Every frame, last                 slows what it moved this frame, pushes it by the wind, drains / heals the variable
//
// Slowing is done to what it actually moved (after every other behaviour), so it works with any way of moving it.
// Gap: wind moves it by x / y directly, so it doesn't stop at walls (a solid it's pushed into is its own move's to
// respect next frame).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, flat, lit, lines, num, text } from './make';
import { hurtList } from './health';

/** Directions the wind pushes toward: [dx, dy] (y grows downward). */
export const WIND_DIRS: Record<string, [number, number]> = {
  e: [1, 0], w: [-1, 0], n: [0, -1], s: [0, 1],
  ne: [Math.SQRT1_2, -Math.SQRT1_2], nw: [-Math.SQRT1_2, -Math.SQRT1_2], se: [Math.SQRT1_2, Math.SQRT1_2], sw: [-Math.SQRT1_2, Math.SQRT1_2],
};
const dirOf = (s: Settings) => (text(s.windDir) in WIND_DIRS ? text(s.windDir) : 'e');
/** The variable it drains / heals (a name code can use; blank: none). */
export function varName(s: Settings): string {
  const n = text(s.name).replace(/[^\w$]/g, '_');
  return !n ? '' : /^\d/.test(n) ? `_${n}` : n;
}
const shelters = (s: Settings) => hurtList(s.shelter).map((h) => h.name);

function createCode(s: Settings): string {
  return lines(
    '// 🌦 Weather effects: what it keeps (sheltered this frame, where it was, the weather it felt last)',
    'self.vars._weatherFx = { shelter: false, px: self.x, py: self.y, fresh: false };',
    `// (it ${bool(s.live) ? 'uses' : 'ignores'} the game's weather -- see its settings)`,
  );
}

function shelterCode(name: string): string {
  return lines(
    `// 🏠 Weather effects: touching a ${flat(name)} -- sheltered from the weather this frame`,
    'if (self.vars._weatherFx) self.vars._weatherFx.shelter = true;',
  );
}

function stepEndCode(s: Settings): string {
  const live = bool(s.live), v = varName(s);
  const dir = WIND_DIRS[dirOf(s)];
  const push = num(s.windPush, 2, 0, 1000), minMph = num(s.windMin, 3, 0, 200), gust = num(s.stormGust, 1.5, 1, 10);
  const slow = `{ rain: ${lit(num(s.slowRain, 25, 0, 100) / 100)}, snow: ${lit(num(s.slowSnow, 35, 0, 100) / 100)}, storm: ${lit(num(s.slowStorm, 40, 0, 100) / 100)}, fog: ${lit(num(s.slowFog, 0, 0, 100) / 100)} }`;
  const lo = num(s.comfyLow, 50, -100, 200), hi = num(s.comfyHigh, 85, -100, 250);
  const drainCold = num(s.coldDrain, 1, 0, 1000), drainHot = num(s.hotDrain, 1, 0, 1000), heal = num(s.heal, 0, 0, 1000);
  return lines(
    '// 🌦 Weather effects: at the end of every frame (after everything moved)',
    'if (self.vars._weatherFx) {',
    '  const h = self.vars._weatherFx;',
    '  const w = game.vars, dt = game.dt;',
    '  const sheltered = h.shelter;',
    '  h.shelter = false; // (the touching events set it again next frame while it still touches)',
    `  const on = ${live ? 'true' : 'false'} && Number(w.weatherReady) > 0 && !sheltered;`,
    '  const dx = self.x - h.px, dy = self.y - h.py;',
    '  if (on) {',
    '    const kind = String(w.weatherKind || \'clear\');',
    `    // 🌧 slowed: that share of what it moved this frame is taken back (a jump or teleport isn't slowed)`,
    `    const slow = ${slow}[kind] || 0;`,
    '    if (slow > 0 && Math.abs(dx) + Math.abs(dy) < 2000 * Math.max(dt, 0.001)) {',
    '      self.x -= dx * slow;',
    '      self.y -= dy * slow;',
    '    }',
    push > 0 && lines(
      `    // 💨 wind: ${lit(push)} px/s for each mph over ${lit(minMph)}, toward ${dirOf(s)}${gust > 1 ? `; a storm gusts ${lit(gust)}x` : ''}`,
      '    const mph = Number(w.weatherWindMph) || 0;',
      `    if (mph > ${lit(minMph)}) {`,
      `      const f = (mph - ${lit(minMph)}) * ${lit(push)} * (kind === 'storm' ? ${lit(gust)} : 1) * dt;`,
      `      self.x += ${lit(dir[0])} * f;`,
      `      self.y += ${lit(dir[1])} * f;`,
      '    }',
    ),
    v && (drainCold > 0 || drainHot > 0 || heal > 0) && lines(
      `    // 🥶 / 🥵 ${v}: outside ${lit(lo)}–${lit(hi)} °F (${bool(s.feels) ? 'feels-like' : 'air'}) it drains ${lit(drainCold)} (cold) / ${lit(drainHot)} (hot) a second for each 10 °F beyond${heal > 0 ? `; inside it heals ${lit(heal)} a second` : ''}`,
      `    const t = Number(${bool(s.feels) ? 'w.weatherFeelsF' : 'w.weatherTempF'});`,
      '    if (Number.isFinite(t)) {',
      '      let d = 0;',
      `      if (t < ${lit(lo)}) d = -${lit(drainCold)} * ((${lit(lo)} - t) / 10) * dt;`,
      `      else if (t > ${lit(hi)}) d = -${lit(drainHot)} * ((t - ${lit(hi)}) / 10) * dt;`,
      `      else d = ${lit(heal)} * dt;`,
      '      if (d !== 0) {',
      `        const most = Number(self.vars.${v}Max);`,
      `        let now = (Number(self.vars.${v}) || 0) + d;`,
      '        if (Number.isFinite(most) && most > 0) now = Math.min(most, now);',
      `        self.vars.${v} = Math.max(0, now);`,
      '      }',
      '    }',
    ),
    '  }',
    '  h.px = self.x;',
    '  h.py = self.y;',
    '}',
  );
}

export const weatherEffects: BehaviourDef = {
  id: 'weatherEffects',
  icon: '🌦',
  name: 'Weather effects',
  group: '✨ Looks & effects',
  what: 'The game’s weather acts on it: wind pushes, rain and snow slow, cold and heat drain a variable; shelters keep it safe.',
  words: 'weather wind rain snow storm fog cold hot heat temperature freeze drain shelter slow push live weather survival stamina health',
  help: [
    'It reads the game’s weather (🌦 Get live weather, or 🌦 Pretend the weather is…): weatherKind, weatherWindMph, weatherTempF, weatherFeelsF. Until a reading is in (weatherReady 0 or −1) nothing happens.',
    '💨 Wind pushes it toward the direction you pick, so many pixels a second for each mph over the least. A storm gusts harder. 🌧 Rain, ❄️ snow, ⛈ storm and 🌫 fog slow it by a % of whatever it moved.',
    '🥶 Outside the comfortable range (°F) the variable you name (hp, stamina…) drains every second, more the further out: so much for each 10 °F beyond. Inside it, it can heal. Its most is the same name with Max (hpMax), if it has one.',
    '🏠 Shelter: while it touches a node on the list (Tent, House 1) the weather does nothing to it. Turn “Use the game’s weather” off and it ignores the weather altogether.',
  ],
  settings: [
    { key: 'live', label: 'Use the game’s weather', kind: 'bool', default: true, hint: 'Off: it ignores the weather.' },
    { key: 'windDir', label: '💨 Wind pushes it toward', kind: 'choice', default: 'e', options: [['e', '➡️ east (right)'], ['w', '⬅️ west (left)'], ['n', '⬆️ north (up)'], ['s', '⬇️ south (down)'], ['ne', '↗️ north-east'], ['nw', '↖️ north-west'], ['se', '↘️ south-east'], ['sw', '↙️ south-west']] },
    { key: 'windPush', label: 'Push (px/s for each mph)', kind: 'number', default: 2, min: 0, max: 1000, hint: '0: wind doesn’t push it.' },
    { key: 'windMin', label: 'Wind below this (mph) does nothing', kind: 'number', default: 3, min: 0, max: 200 },
    { key: 'stormGust', label: '⛈ Storm gusts (× the push)', kind: 'number', default: 1.5, min: 1, max: 10 },
    { key: 'slowRain', label: '🌧 Rain slows it by (%)', kind: 'number', default: 25, min: 0, max: 100 },
    { key: 'slowSnow', label: '❄️ Snow slows it by (%)', kind: 'number', default: 35, min: 0, max: 100 },
    { key: 'slowStorm', label: '⛈ Storm slows it by (%)', kind: 'number', default: 40, min: 0, max: 100 },
    { key: 'slowFog', label: '🌫 Fog slows it by (%)', kind: 'number', default: 0, min: 0, max: 100 },
    { key: 'name', label: '🥶 Variable cold and heat drain', kind: 'text', default: 'hp', blank: 'none (no temperature effect)', hint: 'Its own variable: hp, stamina… Blank: temperature does nothing.' },
    { key: 'comfyLow', label: 'Comfortable from (°F)', kind: 'number', default: 50, min: -100, max: 200 },
    { key: 'comfyHigh', label: '… to (°F)', kind: 'number', default: 85, min: -100, max: 250 },
    { key: 'coldDrain', label: '🥶 Cold drains (per second, per 10 °F below)', kind: 'number', default: 1, min: 0, max: 1000 },
    { key: 'hotDrain', label: '🥵 Heat drains (per second, per 10 °F above)', kind: 'number', default: 1, min: 0, max: 1000 },
    { key: 'heal', label: '💚 Heals when comfortable (per second)', kind: 'number', default: 0, min: 0, max: 1000 },
    { key: 'feels', label: 'Go by “feels like”', kind: 'bool', default: true, hint: 'Off: the plain air temperature.' },
    { key: 'shelter', label: '🏠 Shelters (they cancel the weather)', kind: 'text', default: '', blank: 'none yet (e.g. Tent, House)', hint: 'Node names, comma between. Touching one: no wind, slowing or temperature.' },
  ],
  summary: (s) => [
    bool(s.live) ? 'live weather' : 'weather ignored',
    num(s.windPush, 2) > 0 ? `wind → ${dirOf(s)}` : '',
    varName(s) ? `${varName(s)} outside ${lit(num(s.comfyLow, 50))}–${lit(num(s.comfyHigh, 85))} °F` : '',
    shelters(s).length ? `shelter: ${shelters(s).join(', ')}` : '',
  ].filter(Boolean).join(' · '),
  warn: (s) => (num(s.comfyLow, 50) >= num(s.comfyHigh, 85) ? 'Comfortable “from” should be lower than “to”.' : null),
  events: (s) => [
    event('create', [code(createCode(s))]),
    ...shelters(s).map((n) => event('collision', [code(shelterCode(n))], n)),
    event('stepEnd', [code(stepEndCode(s))]),
  ],
};
