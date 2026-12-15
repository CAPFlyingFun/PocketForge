// behaviours/forceZone.ts
// ------------------------------------------------------------
// 🌬️ FORCE ZONE: a zone node that pushes whatever overlaps it -- wind, a river current, a conveyor belt, an updraft, a
// gravity well. Put it on the zone's own node (its box is the zone). It pushes every living node inside it that it is
// set to push: the hero (default), everything, or the nodes / tag named.
//   🌬️ push           an ACCELERATION: each frame it adds (force px/frame²) toward the angle to the node's hspeed / vspeed.
//                     The node's own movement fights it as it likes (a wind you can walk against).
//   🧱 drift          a fixed CARRY: each frame it adds (speed px/frame) toward the angle straight to the node's x / y.
//                     That is a conveyor / river that moves what rides it. It goes to x / y directly, so a 🦘 Platformer
//                     character (self.vars._plat) is carried at the full speed and its friction can't cancel it.
//   🎈 updraft        an upward acceleration (the angle is ignored) that stops lifting at force x 30 px/frame upward.
//   🕳️ pull to centre  an acceleration toward the zone's middle (the angle is ignored): a gravity well.
// Angle: degrees, 0 is ➡, 90 is ⬆, 180 is ⬅, 270 is ⬇ (as 🚀 Moves by itself).
// 💨 Gusts: give "Gust (s)" and it is on for that long, off for that long, over and over (0: always on).
// 📨 Messages: the "on" and "off" words (blank: none) switch it; it tells this copy 📨 "entered zone" / "left zone" for every
// node that comes in or goes out (so it can play a sound or show a sprite for each).
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._zone: on, who is inside, when the gusts began)
//   🔁 Every frame         who is inside, entered / left, the push or carry (before the game moves them)
//   📨 on / off message    switches it
// Gap: it pushes by speed or position and doesn't stop at walls (what a solid in the way does is that node's own movement's).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, lines, lit, messageEvent, num, q, text, bool } from './make';

const MODES = ['push', 'drift', 'updraft', 'pull-to-centre'];
const modeOf = (s: Settings) => (MODES.includes(text(s.mode)) ? text(s.mode) : 'push');
const angleOf = (s: Settings) => num(s.angle, 0, -360, 360);
const forceOf = (s: Settings) => num(s.force, 0.15, 0, 1000);
const speedOf = (s: Settings) => num(s.speed, 1, -1000, 1000);
const gustOf = (s: Settings) => num(s.gust, 0, 0, 3600);
const whoOf = (s: Settings) => text(s.who) || 'hero';
const onWord = (s: Settings) => text(s.onMessage);
const offWord = (s: Settings) => text(s.offMessage);

function whoCode(s: Settings): string {
  const w = whoOf(s);
  if (w.toLowerCase() === 'hero') return '(game.controlled ? [game.controlled] : [])';
  if (w.toLowerCase() === 'everything') return 'game.instances';
  return `game.all(${q(w)})`;
}

function stepCode(s: Settings): string {
  const mode = modeOf(s), gust = gustOf(s);
  const a = angleOf(s);
  return lines(
    `// 🌬️ Force zone (${mode}): pushes ${whoOf(s)} while they overlap it${gust > 0 ? `; gusts: ${lit(gust)} s on, ${lit(gust)} s off` : ''}`,
    '{',
    '  const z = self.vars._zone;',
    '  if (z) {',
    '    const k = Math.min(0.1, Number(game.dt) || 1 / 60) * 60;',
    '    // 👥 who is inside now (each once)',
    '    const now = [];',
    `    for (const o of ${whoCode(s)}) if (o && o !== self && o.alive && !now.includes(o) && self.touches(o)) now.push(o);`,
    "    for (const o of now) if (!z.inside.includes(o)) game.send('entered zone', self);",
    "    for (const o of z.inside) if (!now.includes(o)) game.send('left zone', self);",
    '    z.inside = now;',
    gust > 0
      ? lines(
        `    // 💨 gusts: on for ${lit(gust)} s, then off for ${lit(gust)} s`,
        `    z.gusting = Math.floor(Math.max(0, game.time - z.t0) / ${lit(gust)}) % 2 === 0;`)
      : '    z.gusting = true;',
    '    if (z.on && z.gusting && !self.dragging && self.visible !== false) {',
    mode === 'drift' || mode === 'push'
      ? `      const dx = Math.cos(${lit(a)} * Math.PI / 180), dy = -Math.sin(${lit(a)} * Math.PI / 180);`
      : false,
    '      for (const o of now) {',
    mode === 'push' && lines(
      `        o.hspeed += dx * ${lit(forceOf(s))} * k;`,
      `        o.vspeed += dy * ${lit(forceOf(s))} * k;`),
    mode === 'drift' && lines(
      '        // 🧱 carried straight by x / y (a 🦘 Platformer\'s friction acts on hspeed, so it can\'t cancel this)',
      `        o.x += dx * ${lit(speedOf(s))} * k;`,
      `        o.y += dy * ${lit(speedOf(s))} * k;`),
    mode === 'updraft' && lines(
      `        o.vspeed = Math.max(o.vspeed - ${lit(forceOf(s))} * k, Math.min(o.vspeed, -${lit(forceOf(s) * 30)}));`),
    mode === 'pull-to-centre' && lines(
      '        const px = self.cx - o.cx, py = self.cy - o.cy, d = Math.hypot(px, py);',
      '        if (d > 0.001) {',
      `          const f = Math.min(${lit(forceOf(s))} * k, d);`,
      '          o.hspeed += px / d * f; o.vspeed += py / d * f;',
      '        }'),
    '      }',
    '    }',
    '  }',
    '}',
  );
}

export const forceZone: BehaviourDef = {
  id: 'forceZone',
  icon: '🌬️',
  name: 'Force zone (wind, current, conveyor)',
  group: '🏃 Moving',
  what: 'A zone that pushes what is inside it: wind, a river current, a conveyor belt, an updraft or a gravity well. Pushes the hero, everything, or a named node or tag; can gust, and be switched by messages.',
  words: 'force zone wind current river stream conveyor belt updraft thrust gust blow push pull carry drift gravity well magnet fan flow water treadmill lift air',
  help: [
    'Put it on the zone’s own node: its box is the zone. It pushes every living node inside it that “Pushes” names: hero (default), everything, or a node name / tag.',
    'Mode 🌬️ push is an acceleration (force px/frame² toward the angle, added to the node’s speed). 🧱 drift carries them a fixed px/frame straight through x / y, as a conveyor or river (a 🦘 platformer rides it at full speed). 🎈 updraft lifts them. 🕳️ pull to centre draws them toward the zone’s middle.',
    'Angle is in degrees: 0 is ➡, 90 is ⬆, 180 is ⬅, 270 is ⬇.',
    '💨 Gust (s): on for that long, off for that long (0: always on). The on / off messages switch it (blank: none).',
    'It tells this copy 📨 “entered zone” and “left zone” for every node that comes in or goes out.',
  ],
  settings: [
    { key: 'who', label: 'Pushes (hero, everything, or a node / tag)', kind: 'text', default: 'hero' },
    { key: 'mode', label: 'Mode', kind: 'choice', default: 'push', options: [['push', '🌬️ push: speeds them up'], ['drift', '🧱 drift: carries them (conveyor)'], ['updraft', '🎈 updraft: lifts them'], ['pull-to-centre', '🕳️ pull to centre: gravity well']] },
    { key: 'angle', label: 'Angle (°: 0 is ➡, 90 is ⬆)', kind: 'number', default: 0, min: -360, max: 360, shown: (s) => modeOf(s) === 'push' || modeOf(s) === 'drift' },
    { key: 'force', label: 'Force (px a frame²)', kind: 'number', default: 0.15, min: 0, max: 1000, shown: (s) => modeOf(s) !== 'drift' },
    { key: 'speed', label: 'Carry speed (px a frame)', kind: 'number', default: 1, min: -1000, max: 1000, shown: (s) => modeOf(s) === 'drift' },
    { key: 'gust', label: 'Gust (s on, then s off; 0 = constant)', kind: 'number', default: 0, min: 0, max: 3600 },
    { key: 'startOn', label: 'Starts on', kind: 'bool', default: true },
    { key: 'onMessage', label: 'Message that switches it on', kind: 'text', default: '', blank: 'none' },
    { key: 'offMessage', label: 'Message that switches it off', kind: 'text', default: '', blank: 'none' },
  ],
  summary: (s) => [
    modeOf(s),
    modeOf(s) === 'push' || modeOf(s) === 'drift' ? `${lit(angleOf(s))}°` : '',
    modeOf(s) === 'drift' ? `${lit(speedOf(s))} px/frame` : `${lit(forceOf(s))} px/frame²`,
    `pushes ${whoOf(s)}`,
    gustOf(s) > 0 ? `gusts ${lit(gustOf(s))} s` : '',
  ].filter(Boolean).join(' · '),
  warn: (s) => (modeOf(s) === 'push' && forceOf(s) === 0 ? 'Its force is 0: it pushes nothing.' : modeOf(s) === 'drift' && speedOf(s) === 0 ? 'Its carry speed is 0: it carries nothing.' : null),
  events: (s) => {
    const out = [
      event('create', [code(lines(
        '// 🌬️ Force zone: what it keeps -- on?, who is inside, when the gusts began',
        `self.vars._zone = { on: ${bool(s.startOn) || s.startOn === undefined ? 'true' : 'false'}, inside: [], gusting: true, t0: game.time };`,
      ))]),
      event('step', [code(stepCode(s))]),
    ];
    if (onWord(s)) out.push(event('message', [code('// 🌬️ Force zone: switched on\nif (self.vars._zone) { self.vars._zone.on = true; self.vars._zone.t0 = game.time; }')], onWord(s)));
    if (offWord(s)) out.push(event('message', [code('// 🌬️ Force zone: switched off\nif (self.vars._zone) self.vars._zone.on = false;')], offWord(s)));
    return out;
  },
  optional: [
    { key: 'entered', icon: '➡️', label: 'When something enters it', help: 'A node came into the zone.', make: () => messageEvent('entered zone', '🌬️ Force zone sends "entered zone" to this copy when a node it pushes comes in. Your blocks go under this line.') },
    { key: 'left', icon: '⬅️', label: 'When something leaves it', help: 'A node went out of the zone.', make: () => messageEvent('left zone', '🌬️ Force zone sends "left zone" to this copy when a node it pushes goes out. Your blocks go under this line.') },
  ],
};
