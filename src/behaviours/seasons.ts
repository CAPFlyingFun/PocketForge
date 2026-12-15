// behaviours/seasons.ts
// ------------------------------------------------------------
// 🍂 SEASONS: a calendar controller. Put it on any ONE node (a controller). Days pass (every "Day length" seconds, or each time the
// 🌗 day & night clock wraps past midnight) and the year turns through 🌸 spring, ☀️ summer, 🍂 autumn and ❄️ winter.
//
//   📅 the calendar   game variables  season ("spring" .. "winter"), day (1 .. days in a season), year, and also
//                     dayOfYear (1 ..) and seasonNumber (1 spring .. 4 winter)
//   🌡 temperature    each season adds its °C to the game's weather temperature (weatherTempC, weatherTempF: the 🌦 blocks);
//                     the reading the weather gave is kept apart, so the offset never piles up. seasonTempC says the offset
//   🎨 tint           a faint colour over the screen for the season, drifting from one season's colour to the next
//   🏷 label          optional: "🍂 Autumn · Day 4 · Year 2" in a corner of the screen
//
// The events it makes:
//   ✨ When created        the calendar starts (or goes on from what the game's variables already say, e.g. after a room change)
//   🔁 Every frame         days pass, the weather offset, 📨 'new day' / 'new season' / 'new year'
//   🖼 Draw on the screen  the tint and the label
//   📨 'next day'          send this to the controller to skip a day (a bed, a sleep button)
//
// What it keeps (self.vars._sea, not for you to touch): { live, t (seconds into the day), base, written, rgb, hour, skip }.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export const SEASON_ICON: Record<string, string> = { spring: '🌸', summer: '☀️', autumn: '🍂', winter: '❄️' };
const DEFAULT_TINT: Record<string, string> = { spring: '#8fd694', summer: '#ffd24a', autumn: '#e07b2a', winter: '#8ec5ff' };
const DEFAULT_TEMP: Record<string, number> = { spring: 0, summer: 8, autumn: -2, winter: -12 };
const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

export const seasonOf = (v: unknown): number => { const i = (SEASONS as readonly string[]).indexOf(text(v as string)); return i < 0 ? 0 : i; };
export const daysOf = (s: Settings) => Math.round(num(s.days, 10, 1, 1000));
/** Season temperature offsets (°C), spring first. */
export const tempsOf = (s: Settings): number[] => SEASONS.map((n) => num(s['temp' + n[0].toUpperCase() + n.slice(1)], DEFAULT_TEMP[n], -100, 100));
const hexOk = (c: string) => /^#[0-9a-f]{6}$/i.test(c);
/** Season tint colours as [r, g, b] (a colour that is not #rrggbb gives the default). */
export function tintsOf(s: Settings): number[][] {
  return SEASONS.map((n) => {
    const v = text(s['col' + n[0].toUpperCase() + n.slice(1)]);
    const h = hexOk(v) ? v : DEFAULT_TINT[n];
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  });
}
const cornerOf = (s: Settings) => (CORNERS.includes(text(s.hudPos)) ? text(s.hudPos) : 'top-left');

function createCode(s: Settings): string {
  const n = daysOf(s), si = seasonOf(s.startSeason);
  const d = Math.round(num(s.startDay, 1, 1, n)), y = Math.round(num(s.startYear, 1, 1, 100000));
  return lines(
    '// 🍂 Seasons: the calendar starts here, or goes on from what the game already says (a room change keeps it)',
    '{',
    '  const gv = game.vars;',
    `  const have = typeof gv.season === 'string' && ${JSON.stringify(SEASONS)}.includes(gv.season) && Number(gv.year) >= 1 && Number(gv.day) >= 1;`,
    `  const si = have ? ${JSON.stringify(SEASONS)}.indexOf(gv.season) : ${si};`,
    `  const day = have ? Math.min(${n}, Math.floor(Number(gv.day))) : ${d};`,
    `  const year = have ? Math.floor(Number(gv.year)) : ${y};`,
    `  self.vars._sea = { live: ${bool(s.live) ? 'true' : 'false'}, t: 0, base: 0, written: null, rgb: null, hour: -1, skip: 0 };`,
    '  gv.season = ' + JSON.stringify(SEASONS) + '[si]; gv.day = day; gv.year = year;',
    `  gv.seasonNumber = si + 1; gv.dayOfYear = si * ${n} + day;`,
    '}',
  );
}

function stepCode(s: Settings): string {
  const n = daysOf(s), len = num(s.dayLength, 60, 0, 100000), temps = tempsOf(s);
  return lines(
    `// 🍂 Seasons: ${n} days a season${len > 0 ? `, a day every ${lit(len)} s` : ', days only pass by 📨 next day'}${bool(s.useClock) ? ' (or by the 🌗 clock)' : ''}`,
    'if (self.vars._sea) {',
    '  const S = self.vars._sea, gv = game.vars;',
    `  const NAMES = ${JSON.stringify(SEASONS)}, N = ${n}, TEMPS = ${JSON.stringify(temps)};`,
    '  let si = NAMES.indexOf(gv.season); if (si < 0) si = 0;',
    '  let day = Math.max(1, Math.min(N, Math.floor(Number(gv.day)) || 1)), year = Math.max(1, Math.floor(Number(gv.year)) || 1);',
    '  const told = [];',
    '  // 📅 one day on: 📨 new day, then (past the last day) new season and, from winter, new year',
    '  const adv = () => {',
    "    told.push('new day'); day++;",
    "    if (day > N) { day = 1; si = (si + 1) % 4; told.push('new season'); if (si === 0) { year++; told.push('new year'); } }",
    '  };',
    '  if (S.live) {',
    len > 0 && lines(
      `    S.t += game.dt; let guard = 0;`,
      `    while (S.t >= ${lit(len)} && guard++ < 1000) { S.t -= ${lit(len)}; adv(); }`,
    ),
    bool(s.useClock) && lines(
      '    // 🌗 each time the day & night clock wraps past midnight',
      '    if (game.dayNight && game.dayNight.enabled) {',
      '      const h = Number(gv.clockHour);',
      '      if (Number.isFinite(h)) { if (S.hour >= 0 && h < S.hour - 12) adv(); S.hour = h; }',
      '    } else S.hour = -1;',
    ),
    '  }',
    "  // 🛏 📨 'next day' skips days (even while it is not live)",
    '  let guard2 = 0; while (S.skip > 0 && guard2++ < 1000) { S.skip--; adv(); }',
    '  gv.season = NAMES[si]; gv.day = day; gv.year = year; gv.seasonNumber = si + 1; gv.dayOfYear = si * N + day;',
    '  gv.seasonTempC = TEMPS[si];',
    '  // 🌡 the weather reading kept apart: a new reading (not the one this wrote) is the new base',
    '  if (Number(gv.weatherReady) > 0 && Number.isFinite(Number(gv.weatherTempC))) {',
    '    const cur = Number(gv.weatherTempC);',
    '    if (S.written === null || cur !== S.written) S.base = cur;',
    '    const out = Math.round((S.base + TEMPS[si]) * 10) / 10;',
    '    gv.weatherTempC = out; S.written = out;',
    "    if (typeof gv.weatherTempF === 'number') gv.weatherTempF = Math.round(out * 9 / 5 + 32);",
    '  } else S.written = null;',
    '  for (const m of told) game.send(m, self);',
    '}',
  );
}

function drawCode(s: Settings): string {
  const tint = bool(s.tint), hud = bool(s.hud), strength = num(s.tintStrength, 12, 0, 100) / 100;
  const pos = cornerOf(s), size = num(s.hudSize, 16, 6, 80);
  const icons = SEASONS.map((n) => SEASON_ICON[n]);
  return lines(
    `// 🍂 Seasons: ${tint ? 'a tint over the screen' : ''}${tint && hud ? ' and ' : ''}${hud ? 'the label' : ''}`,
    'if (self.vars._sea) {',
    '  const S = self.vars._sea, gv = game.vars;',
    "  const si = Math.max(0, ['spring', 'summer', 'autumn', 'winter'].indexOf(gv.season));",
    '  const W = draw.screen.w, H = draw.screen.h;',
    tint && lines(
      `  const COL = ${JSON.stringify(tintsOf(s))}, to = COL[si];`,
      '  // 🎨 the colour drifts toward this season\'s (about a second)',
      '  if (!S.rgb) S.rgb = to.slice();',
      '  const k = Math.min(1, (game.dt || 1 / 60) * 1.5);',
      '  for (let i = 0; i < 3; i++) S.rgb[i] += (to[i] - S.rgb[i]) * k;',
      `  if (${lit(strength)} > 0) {`,
      '    const c = "#" + S.rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");',
      `    const a0 = draw.alpha; draw.alpha = ${lit(strength)}; draw.rect(0, 0, W, H, c, true); draw.alpha = a0;`,
      '  }',
    ),
    hud && lines(
      `  const ICON = ${JSON.stringify(icons)}, NAME = ${JSON.stringify(SEASONS.map((n) => n[0].toUpperCase() + n.slice(1)))};`,
      "  const label = ICON[si] + ' ' + NAME[si] + ' · Day ' + gv.day + ' · Year ' + gv.year;",
      `  const left = ${q(pos)}.endsWith('left'), top = ${q(pos)}.startsWith('top');`,
      `  draw.text(label, left ? 10 : W - 10, top ? 10 : H - 10, { size: ${lit(size)}, colour: '#ffffff', align: left ? 'left' : 'right', valign: top ? 'top' : 'bottom', outline: '#000000', outlineW: 3 });`,
    ),
    '}',
  );
}

const SEASON_CHOICES: [string, string][] = SEASONS.map((n) => [n, `${SEASON_ICON[n]} ${n}`]);

export const seasons: BehaviourDef = {
  id: 'seasons',
  icon: '🍂',
  name: 'Seasons',
  group: '🏆 Game flow',
  what: 'A calendar: days pass, the year turns spring, summer, autumn, winter. Sets season, day and year, shifts the weather temperature, tints the screen.',
  words: 'seasons calendar season spring summer autumn fall winter year day days month weather temperature tint overlay new day new season new year date',
  help: [
    'Put it on ONE node (a controller). It keeps three game variables you can read anywhere: season (spring, summer, autumn or winter), day (1 to Days in a season) and year. dayOfYear, seasonNumber (1 to 4) and seasonTempC come with them.',
    'A day passes every Day length seconds (0: never by itself), and, with Follow the 🌗 clock on and a day & night clock running, each time that clock passes midnight. 📨 next day sent to this node skips one more day.',
    'It tells this node 📨 new day, 📨 new season and 📨 new year (the year turns at the end of winter): add those events with one tap.',
    'Each season adds its °C to the weather temperature (weatherTempC and weatherTempF, from the 🌦 blocks) while a reading is in; the weather’s own reading is kept apart, so it never piles up and a fresh reading is respected. 🌡 Body temperature and 🌱 Crops feel it.',
    'The tint is a faint screen colour for the season (strength is a % of full colour); the label shows the date in a corner. Turn them off if you draw your own.',
  ],
  settings: [
    { key: 'live', label: 'Live', kind: 'bool', default: true, hint: 'Off: no day passes (📨 next day still does).' },
    { key: 'days', label: 'Days in a season', kind: 'number', default: 10, min: 1, max: 1000 },
    { key: 'dayLength', label: 'Day length (seconds)', kind: 'number', default: 60, min: 0, max: 100000, hint: '0: a day only passes by 📨 next day or the 🌗 clock.' },
    { key: 'useClock', label: 'Follow the 🌗 clock', kind: 'bool', default: false, hint: 'A new day each time the day & night clock passes midnight.' },
    { key: 'startSeason', label: 'Starts in', kind: 'choice', default: 'spring', options: SEASON_CHOICES },
    { key: 'startDay', label: 'Starts on day', kind: 'number', default: 1, min: 1, max: 1000 },
    { key: 'startYear', label: 'Starts in year', kind: 'number', default: 1, min: 1, max: 100000 },
    { key: 'tempSpring', label: '🌸 Spring adds (°C)', kind: 'number', default: DEFAULT_TEMP.spring, min: -100, max: 100 },
    { key: 'tempSummer', label: '☀️ Summer adds (°C)', kind: 'number', default: DEFAULT_TEMP.summer, min: -100, max: 100 },
    { key: 'tempAutumn', label: '🍂 Autumn adds (°C)', kind: 'number', default: DEFAULT_TEMP.autumn, min: -100, max: 100 },
    { key: 'tempWinter', label: '❄️ Winter adds (°C)', kind: 'number', default: DEFAULT_TEMP.winter, min: -100, max: 100 },
    { key: 'tint', label: 'Tint the screen', kind: 'bool', default: true },
    { key: 'tintStrength', label: 'Tint strength (%)', kind: 'number', default: 12, min: 0, max: 100 },
    { key: 'colSpring', label: '🌸 Spring colour', kind: 'text', default: DEFAULT_TINT.spring, blank: '#rrggbb' },
    { key: 'colSummer', label: '☀️ Summer colour', kind: 'text', default: DEFAULT_TINT.summer, blank: '#rrggbb' },
    { key: 'colAutumn', label: '🍂 Autumn colour', kind: 'text', default: DEFAULT_TINT.autumn, blank: '#rrggbb' },
    { key: 'colWinter', label: '❄️ Winter colour', kind: 'text', default: DEFAULT_TINT.winter, blank: '#rrggbb' },
    { key: 'hud', label: 'Show the date label', kind: 'bool', default: false },
    { key: 'hudPos', label: 'Label corner', kind: 'choice', default: 'top-left', options: [['top-left', '↖ top left'], ['top-right', '↗ top right'], ['bottom-left', '↙ bottom left'], ['bottom-right', '↘ bottom right']] },
    { key: 'hudSize', label: 'Label size', kind: 'number', default: 16, min: 6, max: 80 },
  ],
  summary: (s) => [
    `${daysOf(s)} days a season`,
    num(s.dayLength, 60, 0) > 0 ? `a day = ${lit(num(s.dayLength, 60, 0))} s` : 'days by message',
    bool(s.hud) ? 'label' : '',
    bool(s.live) ? '' : 'not live',
  ].filter(Boolean).join(' · '),
  warn: (s) => (!bool(s.useClock) && num(s.dayLength, 60, 0) === 0 ? '🍂 Day length is 0 and the 🌗 clock is not followed: days only pass by 📨 next day.' : null),
  events: (s) => {
    const out = [
      event('create', [code(createCode(s))]),
      event('step', [code(stepCode(s))]),
      event('message', [code("// 🍂 Seasons: skip a day (the calendar adds it on its next frame)\nif (self.vars._sea) self.vars._sea.skip = (self.vars._sea.skip || 0) + 1;")], 'next day'),
    ];
    if (bool(s.tint) || bool(s.hud)) out.push(event('drawGui', [code(drawCode(s))]));
    return out;
  },
  optional: [
    { key: 'newDay', icon: '🌅', label: 'When a new day starts', help: 'Every day: pay wages, grow things, refill a shop.', make: () => messageEvent('new day', '🍂 Seasons sends "new day" to this copy every day.\nYour blocks go under this line.') },
    { key: 'newSeason', icon: '🍃', label: 'When a new season starts', help: 'Change the scenery, the music, what grows.', make: () => messageEvent('new season', '🍂 Seasons sends "new season" to this copy when the season changes (read the variable season).\nYour blocks go under this line.') },
    { key: 'newYear', icon: '🎆', label: 'When a new year starts', help: 'A festival, a score, a birthday.', make: () => messageEvent('new year', '🍂 Seasons sends "new year" to this copy at the end of winter.\nYour blocks go under this line.') },
  ],
};
