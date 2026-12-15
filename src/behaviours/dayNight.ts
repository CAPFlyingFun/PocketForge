// behaviours/dayNight.ts
// ------------------------------------------------------------
// 🌗 DAY & NIGHT: a clock for the game. Put it on any ONE node (a controller). A whole day takes "Day length" seconds, and the
// game's variables say what time it is. With "Dark overlay" on it also darkens the screen at dusk and lightens it at dawn.
//
//   🕐 the clock   game variables  hour (0 up to 24, e.g. 13.5 is half past one) and isNight (1 between dusk and dawn, else 0)
//   🌑 the overlay it runs the game's own 🌗 day & night clock (the same one the 🌗 blocks start): a blue dark at night, a warm
//                  tint at dawn and dusk, an optional sun / moon glow. So 🔦 Light source, 🍂 Seasons (Follow the 🌗 clock) and
//                  the 🌗 blocks all see this clock too (clockHour, clockText, daylight). With the overlay off it keeps its own
//                  clock and draws nothing.
//
// The events it makes:
//   ✨ When created        the clock starts (or goes on from the hour the game already says, e.g. after a room change)
//   🔁 Every frame         the clock, hour / isNight, and 📨 'dawn', 'noon', 'dusk', 'midnight' as each hour is passed
//
// What it keeps (self.vars._dn, not for you to touch): { t (seconds, own clock only), base (its hour at t = 0), hour, own }.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num } from './make';

export const lenOf = (s: Settings) => num(s.dayLength, 120, 0, 1000000);
export const startOf = (s: Settings) => num(s.startHour, 8, 0, 23.999);
export const dawnOf = (s: Settings) => num(s.dawnHour, 6, 0, 23.999);
export const duskOf = (s: Settings) => num(s.duskHour, 19, 0, 23.999);

function createCode(s: Settings): string {
  const len = lenOf(s), start = startOf(s), overlay = bool(s.tint);
  return lines(
    `// 🌗 Day & night: the clock starts here (${lit(len)} s a day), or goes on from the hour the game already says`,
    '{',
    '  const gv = game.vars;',
    `  const have = Number.isFinite(Number(gv.hour)) && gv.hour !== '' && Number(gv.hour) >= 0 && Number(gv.hour) < 24 && ${overlay ? '!!(game.dayNight && game.dayNight.enabled)' : 'typeof gv.hour === "number"'};`,
    `  const h0 = have ? Number(gv.hour) : ${lit(start)};`,
    `  self.vars._dn = { t: 0, base: h0, hour: h0, own: ${overlay ? 'false' : 'true'} };`,
    overlay && lines(
      '  // the game\'s own 🌗 clock does the sky; a day is 1440 game minutes',
      `  if (!(have && game.dayNight.enabled)) game.dayNightStart(h0, ${len > 0 ? lit(1440 / len) : '0'}, ${bool(s.glow) ? "'on'" : "'off'"});`,
      `  else { game.dayNight.minutesPerSecond = ${len > 0 ? lit(1440 / len) : '0'}; game.dayNight.glow = ${bool(s.glow) ? 'true' : 'false'}; }`,
    ),
    '}',
  );
}

function stepCode(s: Settings): string {
  const len = lenOf(s), dawn = dawnOf(s), dusk = duskOf(s), overlay = bool(s.tint);
  return lines(
    `// 🌗 Day & night: ${len > 0 ? `a day every ${lit(len)} s` : 'the clock is stopped (set the hour with the 🌗 blocks)'}; dawn ${lit(dawn)}:00, dusk ${lit(dusk)}:00`,
    'if (self.vars._dn) {',
    '  const D = self.vars._dn, gv = game.vars;',
    `  const LEN = ${lit(len)}, DAWN = ${lit(dawn)}, DUSK = ${lit(dusk)};`,
    '  let hour;',
    overlay
      ? lines(
        '  // the game\'s 🌗 clock is the one clock: read it (another block may have set the time)',
        '  if (game.dayNight && game.dayNight.enabled) hour = game.dayNight.hour;',
        '  else { hour = D.hour; }',
      )
      : lines(
        '  // its own clock (no overlay)',
        `  if (LEN > 0) { D.t += game.dt; hour = (D.base + D.t / LEN * 24) % 24; }`,
        '  else hour = D.hour;',
      ),
    '  hour = ((hour % 24) + 24) % 24;',
    '  const prev = D.hour;',
    '  // 📨 which hours were passed since last frame (a jump in the time, like setting it by hand, tells nothing)',
    '  const fwd = (hour - prev + 24) % 24, expected = LEN > 0 ? game.dt * 24 / LEN : 0;',
    '  if (fwd > 0 && fwd <= Math.max(0.05, expected * 4)) {',
    '    const passed = (m) => (prev <= hour ? prev < m && m <= hour : m > prev || m <= hour);',
    "    if (passed(0)) game.send('midnight', self);",
    "    if (passed(DAWN)) game.send('dawn', self);",
    "    if (passed(12)) game.send('noon', self);",
    "    if (passed(DUSK)) game.send('dusk', self);",
    '  }',
    '  D.hour = hour;',
    '  gv.hour = Math.round(hour * 100) / 100;',
    '  gv.isNight = hour >= DUSK || hour < DAWN ? 1 : 0;',
    '}',
  );
}

export const dayNight: BehaviourDef = {
  id: 'dayNight',
  icon: '🌗',
  name: 'Day & night',
  group: '🏆 Game flow',
  what: 'A day and night clock: a full day takes a few seconds or minutes, the screen darkens at dusk and lightens at dawn. Sets hour and isNight.',
  words: 'day night clock time hour dusk dawn noon midnight sunrise sunset sun moon daylight dark darkness evening morning cycle overlay isNight',
  help: [
    'Put it on ONE node (a controller). A whole day takes Day length seconds (0: the clock stands still). It keeps two game variables you can read anywhere: hour (0 up to 24, so 13.5 is half past one) and isNight (1 from dusk to dawn, else 0).',
    'With Dark overlay on, it starts the game’s own 🌗 day & night clock, so the screen goes dark blue at night with a warm tint at dawn and dusk (and a sun and moon if you like). 🔦 Light sources light up the dark, 🍂 Seasons can follow the clock (turn on Follow the 🌗 clock) and the 🌗 blocks work with it (clockHour, clockText, daylight; set the time by hand with 🌗 Set the time).',
    'With the overlay off it keeps a clock of its own and draws nothing: use hour and isNight yourself.',
    'It tells this node 📨 dawn, 📨 noon, 📨 dusk and 📨 midnight as each of those hours is passed: add those events with one tap. Setting the time by hand tells nothing.',
    'Use only one day & night clock in a game: this one and the 🌗 Start the day & night clock block share the same clock.',
  ],
  settings: [
    { key: 'dayLength', label: 'Day length (seconds)', kind: 'number', default: 120, min: 0, max: 1000000, hint: '0: the clock stands still.' },
    { key: 'startHour', label: 'Starts at hour (0 to 24)', kind: 'number', default: 8, min: 0, max: 23.999 },
    { key: 'tint', label: 'Dark overlay', kind: 'bool', default: true, hint: 'Darken the screen at night, warm tint at dawn and dusk.' },
    { key: 'glow', label: 'Sun and moon glow', kind: 'bool', default: true, shown: (s) => bool(s.tint) },
    { key: 'dawnHour', label: 'Dawn at hour', kind: 'number', default: 6, min: 0, max: 23.999, hint: 'isNight turns off and 📨 dawn is sent.' },
    { key: 'duskHour', label: 'Dusk at hour', kind: 'number', default: 19, min: 0, max: 23.999, hint: 'isNight turns on and 📨 dusk is sent.' },
  ],
  summary: (s) => [
    lenOf(s) > 0 ? `a day = ${lit(lenOf(s))} s` : 'clock stopped',
    `starts ${lit(startOf(s))}:00`,
    bool(s.tint) ? 'dark overlay' : 'no overlay',
  ].join(' · '),
  warn: (s) => (duskOf(s) <= dawnOf(s) ? '🌗 Dusk is at or before dawn: night will be all day.' : null),
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
  ],
  optional: [
    { key: 'dawn', icon: '🌅', label: 'When dawn comes', help: 'Open the shop, wake the villagers, switch the lamps off.', make: () => messageEvent('dawn', '🌗 Day & night sends "dawn" to this copy at the dawn hour.\nYour blocks go under this line.') },
    { key: 'noon', icon: '☀️', label: 'When it is noon', help: 'Midday: a bell, the sun at its highest.', make: () => messageEvent('noon', '🌗 Day & night sends "noon" to this copy at 12:00.\nYour blocks go under this line.') },
    { key: 'dusk', icon: '🌆', label: 'When dusk comes', help: 'Light the torches, close the shop, wake the monsters.', make: () => messageEvent('dusk', '🌗 Day & night sends "dusk" to this copy at the dusk hour.\nYour blocks go under this line.') },
    { key: 'midnight', icon: '🌑', label: 'When it is midnight', help: 'A new day: ghosts, a reset, a new date.', make: () => messageEvent('midnight', '🌗 Day & night sends "midnight" to this copy at 0:00.\nYour blocks go under this line.') },
  ],
};
