// behaviours/bodyTemp.ts
// ------------------------------------------------------------
// 🌡 BODY TEMPERATURE: a copy has a warmth (°C, a variable of its own) that drifts toward the game's weather
// temperature (weatherTempC: the 🌦 blocks, weather.ts, always metric) and hurts a health variable while it is
// outside a comfortable range.
//
//   🌡 drifts       toward the weather at "Drift" °C a second (nothing while the weather has no reading)
//   🏠 sheltered    while self.vars.sheltered == 1 (🪨 World prop's shelter sets it) the warmth holds still
//   🔥 near a fire  within "Fire reach" px of a fire node it warms toward the fire's temperature, faster
//   🥶 / 🥵         below Comfort low / above Comfort high it hurts the health variable (damage a second)
//
// The events it makes:
//   ✨ When created       warmth (name set below) at the comfort middle, what it keeps (self.vars._bodyTemp)
//   🚶 Every frame        drift, fire, damage, 📨 freezing / overheating / comfy
//
// It writes the health variable directly (❤️ Health & damage's hp by default: that behaviour shows "hurt" and death).
// It keeps self.vars._bodyTemp = { live, state ('' | 'freezing' | 'overheating'), fire }.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, text } from './make';

/** A name code can use ("Body warmth" → Body_warmth). */
const ident = (n: string) => { const v = n.replace(/[^\w$]/g, '_'); return /^\d/.test(v) ? `_${v}` : v; };
const NOT_A_VARIABLE = new Set(['x', 'y', 'w', 'h', 'cx', 'cy', 'vars', 'name', 'tag', 'id', 'obj', 'alive', 'visible', 'alpha', 'layer', 'speed', 'direction', 'hspeed', 'vspeed', 'gravity', 'angle', 'emoji', 'color', 'state', 'age', 'z', 'dragging', 'children']);

const warmName = (s: Settings) => { const n = ident(text(s.warmth)); return n && !NOT_A_VARIABLE.has(n) ? n : 'warmth'; };
const hpName = (s: Settings) => { const n = ident(text(s.health)); return n && !NOT_A_VARIABLE.has(n) ? n : 'hp'; };
/** "Fire, Campfire" → names (a name once). */
export function fireList(v: unknown): string[] {
  const out: string[] = [];
  for (const p of text(v as string).split(',')) { const n = p.replace(/\s+/g, ' ').trim(); if (n && !out.includes(n)) out.push(n); }
  return out;
}
/** The comfort range, low never over high. */
const rangeOf = (s: Settings): [number, number] => {
  const lo = num(s.low, 10, -273, 200), hi = num(s.high, 30, -273, 200);
  return lo <= hi ? [lo, hi] : [hi, lo];
};

function createCode(s: Settings): string {
  const w = warmName(s), [lo, hi] = rangeOf(s);
  return lines(
    '// 🌡 Body temperature: its warmth (°C) starts in the middle of the comfort range, unless it has one already',
    '{',
    `  if (typeof self.vars.${w} !== 'number') self.vars.${w} = ${lit((lo + hi) / 2)};`,
    `  self.vars._bodyTemp = { live: ${bool(s.live) ? 'true' : 'false'}, state: '', fire: false };`,
    '}',
  );
}

function stepCode(s: Settings): string {
  const w = `self.vars.${warmName(s)}`, hp = `self.vars.${hpName(s)}`;
  const [lo, hi] = rangeOf(s);
  const drift = num(s.drift, 0.5, 0, 100000), harm = num(s.harm, 2, 0, 100000);
  const fires = fireList(s.fires), reach = num(s.reach, 60, 0, 10000);
  const fireTemp = num(s.fireTemp, 30, -273, 1000), fireRate = num(s.fireRate, 2, 0, 100000);
  return lines(
    `// 🌡 Body temperature: ${warmName(s)} drifts toward the weather (${lit(drift)} °C a second), comfort ${lit(lo)}–${lit(hi)} °C`,
    'if (self.vars._bodyTemp && self.vars._bodyTemp.live) {',
    '  const bt = self.vars._bodyTemp;',
    '  const dt = game.dt;',
    `  let t = Number(${w});`,
    `  if (!Number.isFinite(t)) t = ${lit((lo + hi) / 2)};`,
    `  // 🔥 near a fire (within ${lit(reach)} px of its box): it warms toward ${lit(fireTemp)} °C, ${lit(fireRate)} °C a second`,
    '  let fire = false;',
    fires.length > 0 && lines(
      `  for (const name of ${JSON.stringify(fires)}) {`,
      '    for (const o of game.all(name)) {',
      `      if (o === self || !o.alive || !(self.x - ${lit(reach)} < o.x + o.w && self.x + self.w + ${lit(reach)} > o.x && self.y - ${lit(reach)} < o.y + o.h && self.y + self.h + ${lit(reach)} > o.y)) continue;`,
      '      fire = true;',
      '      break;',
      '    }',
      '    if (fire) break;',
      '  }',
    ),
    '  bt.fire = fire;',
    '  const sheltered = Number(self.vars.sheltered) === 1;',
    '  const weather = Number(game.vars.weatherReady) > 0 ? Number(game.vars.weatherTempC) : NaN;',
    `  if (fire && ${lit(fireTemp)} > t) t = Math.min(${lit(fireTemp)}, t + ${lit(fireRate)} * dt);`,
    '  else if (!sheltered && Number.isFinite(weather)) {',
    '    // 🌡 toward the weather, never past it',
    `    const step = ${lit(drift)} * dt;`,
    '    t = Math.abs(weather - t) <= step ? weather : t + Math.sign(weather - t) * step;',
    '  }',
    `  ${w} = t;`,
    `  // 🥶 / 🥵 outside the comfort range it hurts ${hpName(s)} (${lit(harm)} a second)`,
    `  const now = t < ${lit(lo)} ? 'freezing' : t > ${lit(hi)} ? 'overheating' : '';`,
    `  if (now && ${lit(harm)} > 0 && typeof ${hp} === 'number') ${hp} = Math.max(0, ${hp} - ${lit(harm)} * dt);`,
    '  // 📨 told when the state changes',
    '  if (now !== bt.state) {',
    '    bt.state = now;',
    "    game.send(now || 'comfy', self);",
    '  }',
    '}',
  );
}

export const bodyTemp: BehaviourDef = {
  id: 'bodyTemp',
  icon: '🌡',
  name: 'Body temperature',
  group: '❤️ Health & fighting',
  what: 'A warmth that drifts toward the weather; cold and heat hurt health outside a comfort range. Shelter and fires help.',
  words: 'body temperature warmth cold hot heat freezing overheating weather celsius shelter fire campfire survival hypothermia heatstroke health damage comfort',
  help: [
    'Its WARMTH is a variable of its own (warmth, in °C) that moves toward the game’s weather temperature (🌦 Get live weather or 🌦 Pretend the weather is…: weatherTempC) by Drift °C a second, and stops at it. Until a reading is in, nothing moves.',
    '🏠 While self.vars.sheltered is 1 (🪨 World prop’s shelter sets it) the warmth holds still. 🔥 Near a fire node (within Fire reach px) it warms toward the fire’s temperature instead, faster.',
    'Below Comfort low or above Comfort high the HEALTH variable (hp: put ❤️ Health & damage on it for the bar and death) loses Damage a second.',
    'It tells the copy 📨 freezing, 📨 overheating and 📨 comfy (back in range): add those events with one tap. Turn it off and on with Live, or in code: self.vars._bodyTemp.live = false.',
  ],
  settings: [
    { key: 'live', label: 'Live', kind: 'bool', default: true, hint: 'Off: the warmth stays as it is and nothing hurts.' },
    { key: 'warmth', label: 'Warmth variable', kind: 'text', default: 'warmth', blank: 'warmth', hint: 'Its body temperature in °C (starts in the middle of the comfort range).' },
    { key: 'low', label: 'Comfort low (°C)', kind: 'number', default: 10, min: -273, max: 200, hint: 'Colder than this hurts.' },
    { key: 'high', label: 'Comfort high (°C)', kind: 'number', default: 30, min: -273, max: 200, hint: 'Hotter than this hurts.' },
    { key: 'drift', label: 'Drift toward the weather (°C a second)', kind: 'number', default: 0.5, min: 0, max: 100000 },
    { key: 'fires', label: 'Fire nodes', kind: 'text', default: 'Fire', blank: 'e.g. Fire, Campfire', hint: 'Near any of these it warms up instead of drifting to the weather.' },
    { key: 'reach', label: 'Fire reach (px)', kind: 'number', default: 60, min: 0, max: 10000, hint: '0: touching.' },
    { key: 'fireTemp', label: 'Fire warms to (°C)', kind: 'number', default: 30, min: -273, max: 1000 },
    { key: 'fireRate', label: 'Fire warming (°C a second)', kind: 'number', default: 2, min: 0, max: 100000 },
    { key: 'health', label: 'Health variable', kind: 'text', default: 'hp', blank: 'hp', hint: 'What cold and heat hurt.' },
    { key: 'harm', label: 'Damage (a second)', kind: 'number', default: 2, min: 0, max: 100000, hint: 'Taken while out of the comfort range. 0: it never hurts.' },
  ],
  summary: (s) => [
    `${warmName(s)} ${lit(rangeOf(s)[0])}–${lit(rangeOf(s)[1])} °C`,
    fireList(s.fires).length ? `fire: ${fireList(s.fires).join(', ')}` : '',
    bool(s.live) ? '' : 'not live',
  ].filter(Boolean).join(' · '),
  warn: (s) => {
    const bad = text(s.warmth) && NOT_A_VARIABLE.has(ident(text(s.warmth))) ? text(s.warmth) : text(s.health) && NOT_A_VARIABLE.has(ident(text(s.health))) ? text(s.health) : '';
    if (bad) return `“${bad}” is one of its own settings, not a variable of yours: call it something else.`;
    if (num(s.low, 10) > num(s.high, 30)) return '🌡 Comfort low is over Comfort high: they are swapped.';
    return null;
  },
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
  ],
  optional: [
    { key: 'freezing', icon: '🥶', label: 'When it gets too cold', help: 'Warmth fell under Comfort low: shiver, a blue tint, a warning.', make: () => messageEvent('freezing', '🌡 Body temperature sends "freezing" to this copy when it gets too cold.\nYour blocks go under this line.') },
    { key: 'overheating', icon: '🥵', label: 'When it gets too hot', help: 'Warmth rose over Comfort high.', make: () => messageEvent('overheating', '🌡 Body temperature sends "overheating" to this copy when it gets too hot.\nYour blocks go under this line.') },
    { key: 'comfy', icon: '😌', label: 'When it is comfortable again', help: 'Warmth is back inside the comfort range.', make: () => messageEvent('comfy', '🌡 Body temperature sends "comfy" to this copy when its warmth is back in range.\nYour blocks go under this line.') },
  ],
};
