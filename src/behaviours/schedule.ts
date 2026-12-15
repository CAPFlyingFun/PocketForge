// behaviours/schedule.ts
// ------------------------------------------------------------
// 📅 SCHEDULE: a daily routine for an NPC -- "6:Bakery, 12:Market, 20:Home, 22:Sleep". From each hour on, it walks to that
// place (a node's name -- the nearest one -- or x,y), and stays there till the next entry. The day wraps: before the first
// entry of the day, the last one of yesterday still holds.
//
// The clock is the game's 🌗 day & night clock (clockHour, clockMinute) or the real time of day (Clock setting; with no
// 🌗 clock running it falls back to the real one). A place called Sleep (or 💤, zzz) means it stays where it is and sleeps;
// and once it has arrived anywhere during the Sleeps hours (default 22-6) it sleeps there. Asleep it shows 💤 and stays put.
//
// The events it makes:
//   ✨ When created   what it keeps (self.vars._schedule)
//   🔁 Every frame    the entry the clock is on, walking to its place (a step toward it at Speed), 📨 arrived, `activity`
//   🎨 Draw           💤 over its head while it sleeps
// It sets the variable `activity` on the copy: "walking to Bakery", "Bakery" (arrived), "sleeping".
// It moves the copy by setting its speed (hspeed, vspeed) like 🚶 Wander; it holds still while dragged or player-controlled.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, flat, lines, lit, messageEvent, num, q, text } from './make';

export interface Entry { at: number; place: string; x?: number; y?: number; sleep?: boolean }

/** "6:Bakery, 12:30:Market, 20:300,200" → entries sorted by time. A comma starts a new entry only before "hour:". */
export function parseSchedule(src: string): Entry[] {
  const out: Entry[] = [];
  for (const raw of String(src ?? '').split(/[;\n]|,(?=\s*\d{1,2}(?::\d{2})?:)/)) {
    const m = /^\s*(\d{1,2})(?::(\d{2}))?\s*:\s*(.+?)\s*$/.exec(raw);
    if (!m) continue;
    const h = Number(m[1]), mi = m[2] ? Number(m[2]) : 0;
    if (h > 24 || mi > 59) continue;
    const place = m[3];
    const at = (h % 24) + mi / 60;
    const xy = /^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/.exec(place);
    if (xy) out.push({ at, place, x: Number(xy[1]), y: Number(xy[2]) });
    else out.push({ at, place, sleep: /^(sleep(ing)?|zzz+|💤)$/i.test(place) });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** "22-6" → [22, 6] (null: never). */
export function sleepRange(v: unknown): [number, number] | null {
  const m = /^\s*(\d{1,2}(?:\.\d+)?)\s*[-–to ]+\s*(\d{1,2}(?:\.\d+)?)\s*$/.exec(String(v ?? ''));
  return m ? [Number(m[1]) % 24, Number(m[2]) % 24] : null;
}

const varName = (s: Settings) => { const n = text(s.activity).replace(/[^\w$]/g, '_'); return n && !/^\d/.test(n) ? n : 'activity'; };
const speedOf = (s: Settings) => num(s.speed, 1.5, 0.1, 30);
const arriveOf = (s: Settings) => num(s.arrive, 8, 1, 1000);

function createCode(): string {
  return lines(
    '// 📅 Schedule: what it keeps -- the entry it is on, and whether it has arrived',
    'self.vars._schedule = { cur: -1, arrived: false, asleep: false };',
  );
}

function stepCode(s: Settings): string {
  const list = parseSchedule(text(s.plan));
  const sleep = sleepRange(s.sleeps);
  const speed = lit(speedOf(s)), arrive = lit(arriveOf(s));
  return lines(
    `// 📅 Schedule: ${flat(text(s.plan)) || '(empty)'} -- walks to the place of the entry the clock is on`,
    '{',
    `  const plan = ${JSON.stringify(list)};`,
    '  const sc = self.vars._schedule || (self.vars._schedule = { cur: -1, arrived: false, asleep: false });',
    `  const actName = ${q(varName(s))};`,
    '  if (plan.length === 0 || self.dragging || self.isControlled) { /* nothing to follow, or held by a finger / the player */ }',
    '  else {',
    `    // the time of day: the game's 🌗 clock, or the real one`,
    `    const gameClock = ${s.clock === 'real' ? 'false' : 'Number.isFinite(Number(game.vars.clockHour)) && game.vars.clockHour !== undefined'};`,
    '    let now;',
    '    if (gameClock) now = Number(game.vars.clockHour) + (Number(game.vars.clockMinute) || 0) / 60;',
    '    else { const d = new Date(); now = d.getHours() + d.getMinutes() / 60; }',
    '    // the entry now: the last one at or before this time -- before the first one, yesterday\'s last',
    '    let cur = plan.length - 1;',
    '    for (let i = 0; i < plan.length; i++) if (plan[i].at <= now) cur = i;',
    '    const e = plan[cur];',
    '    if (cur !== sc.cur) { sc.cur = cur; sc.arrived = false; sc.asleep = false; }',
    '    // where: coordinates, or the nearest node of that name',
    '    let tx = null, ty = null;',
    '    if (e.sleep) { tx = self.cx; ty = self.cy; }',
    '    else if (typeof e.x === \'number\') { tx = e.x; ty = e.y; }',
    '    else {',
    '      let best = Infinity;',
    '      for (const o of game.all(e.place)) {',
    '        if (o === self || !o.alive) continue;',
    '        const d = Math.hypot(o.x + o.w / 2 - self.cx, o.y + o.h / 2 - self.cy);',
    '        if (d < best) { best = d; tx = o.x + o.w / 2; ty = o.y + o.h / 2; }',
    '      }',
    '    }',
    '    const set = (v) => { self.vars[actName] = v; };',
    '    if (tx === null) { self.hspeed = 0; self.vspeed = 0; set(e.place); }',
    '    else {',
    '      const dx = tx - self.cx, dy = ty - self.cy, d = Math.hypot(dx, dy);',
    `      if (d > ${arrive} && !sc.arrived) {`,
    '        // walking: a step toward it (the last one lands on it)',
    `        const most = Math.min(d, ${speed});`,
    '        self.hspeed = dx / d * most; self.vspeed = dy / d * most;',
    '        set(\'walking to \' + e.place);',
    '      } else {',
    '        if (sc.moving !== false) { self.hspeed = 0; self.vspeed = 0; }',
    '        if (!sc.arrived) { sc.arrived = true; game.send(\'arrived\', self); }',
    sleep
      ? `        const nightly = ${sleep[0] > sleep[1] ? `now >= ${lit(sleep[0])} || now < ${lit(sleep[1])}` : `now >= ${lit(sleep[0])} && now < ${lit(sleep[1])}`};`
      : '        const nightly = false;',
    '        sc.asleep = !!e.sleep || nightly;',
    '        set(sc.asleep ? \'sleeping\' : e.place);',
    '      }',
    '    }',
    '    sc.moving = tx !== null && !sc.arrived;',
    '  }',
    '}',
  );
}

const drawCode = lines(
  '// 📅 Schedule: 💤 over its head while it sleeps',
  '{',
  '  const sc = self.vars._schedule;',
  '  if (sc && sc.asleep) draw.text(\'💤\', self.cx, self.y - 6, { size: 18, align: \'center\', valign: \'bottom\', outline: \'\' });',
  '}',
);

export const schedule: BehaviourDef = {
  id: 'schedule',
  icon: '📅',
  name: 'Daily schedule',
  group: '🧠 Thinking (AI)',
  what: 'A daily routine: at each hour it walks to a place (a node or x,y), stays there, and sleeps at night.',
  words: 'schedule daily routine day night clock hour npc villager baker shop work home sleep bed morning evening timetable plan activity town life',
  help: [
    'Write the routine as hour:place entries, separated by commas: “6:Bakery, 12:Market, 20:Home, 22:Sleep”. A place is a node’s name (it walks to the nearest one) or x,y (“8:300,200”). Half hours: “6:30:Bakery”.',
    'From each hour on it walks to that entry’s place and stays there. Before the first entry of the day, yesterday’s last one still holds, so the day wraps round.',
    'The clock is the 🌗 day & night clock (clockHour, clockMinute) or the real time of day. With no 🌗 clock running, the real time is used.',
    'A place called Sleep (or 💤) means it stays where it is and sleeps. It also sleeps once it has arrived anywhere during the Sleeps hours (“22-6”; leave blank for never). Asleep it shows 💤 and doesn’t move.',
    'It sets a variable (activity) on the copy to what it’s doing: “walking to Bakery”, “Bakery” once there, “sleeping”. It sends this copy 📨 arrived at each place. It walks straight (it doesn’t go round walls: use 🧭 Pathfinding for that) and holds still while dragged or player-controlled.',
  ],
  settings: [
    { key: 'plan', label: 'Routine (hour:place, …)', kind: 'text', default: '6:Bakery, 12:Market, 20:Home, 22:Sleep', blank: '6:Bakery, 12:Market, 20:Home' },
    { key: 'clock', label: 'Clock', kind: 'choice', default: 'game', options: [['game', '🌗 the game’s day & night clock'], ['real', '🕒 the real time of day']] },
    { key: 'speed', label: 'Walks at (px a frame)', kind: 'number', default: 1.5, min: 0.1, max: 30 },
    { key: 'arrive', label: 'Counts as there within (px)', kind: 'number', default: 8, min: 1, max: 1000 },
    { key: 'sleeps', label: 'Sleeps at these hours (from-to)', kind: 'text', default: '22-6', blank: 'never' },
    { key: 'activity', label: 'Activity variable', kind: 'text', default: 'activity', blank: 'activity' },
  ],
  summary: (s) => {
    const n = parseSchedule(text(s.plan)).length;
    return `${n} stop${n === 1 ? '' : 's'} a day · ${s.clock === 'real' ? 'real clock' : 'game clock'} · speed ${lit(speedOf(s))}`;
  },
  warn: (s) => (parseSchedule(text(s.plan)).length === 0 ? '📅 No entries yet: write them as 6:Bakery, 12:Market, 20:Home.' : null),
  events: (s) => [
    event('create', [code(createCode())]),
    event('step', [code(stepCode(s))]),
    event('draw', [code(drawCode)]),
  ],
  optional: [
    { key: 'arrived', icon: '📍', label: 'When it arrives', help: 'It got to the place of its entry: play an animation, open a door.', make: () => messageEvent('arrived', '📅 Daily schedule sends "arrived" to this copy when it gets to the place of its entry.\nYour blocks go under this line.') },
  ],
};
