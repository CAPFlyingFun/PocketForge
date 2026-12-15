// behaviours/visionCone.ts
// ------------------------------------------------------------
// 👁️ VISION CONE (a stealth guard): draws a translucent cone in front of the node, and spots a target (a node by name,
// or the player) inside it, with its line of sight blocked by solid things.
//   🔦 CONE     angle (width, degrees) and range (px), drawn in the room, green -> amber -> red as the alert fills.
//               It faces the way the node moves; standing still it faces its set heading, and may SWEEP (swing to and
//               fro) or SPIN round.
//   🧱 BLOCKS   the target counts as seen only with nothing solid between: the nodes listed by name, and solid tiles.
//   📶 ALERT    while the target is seen the meter fills (in "Notices in" seconds); out of sight it drains (in "Calms in").
//   🚨 SPOTTED  full: 📨 "spotted" goes to the target, self variable alert = 1 (other AI can read it), and it stays alert
//               for "Alert lasts" seconds, then alert = 0 and the meter empties.
// What it keeps: self.vars._vc, self.vars.alert. It tells this copy 📨 "alerted" and "calm"; the target 📨 "spotted".
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

const angleOf = (s: Settings) => num(s.angle, 60, 5, 360);
const rangeOf = (s: Settings) => num(s.range, 200, 10, 10000);
const facingOf = (s: Settings) => num(s.facing, 0, -360, 720);
const fillOf = (s: Settings) => num(s.fill, 1.5, 0.05, 600);
const calmOf = (s: Settings) => num(s.calm, 2, 0.05, 600);
const holdOf = (s: Settings) => num(s.hold, 5, 0.1, 3600);
const sweepOf = (s: Settings) => num(s.sweep, 0, 0, 360);
const periodOf = (s: Settings) => num(s.period, 4, 0.2, 600);
const modeOf = (s: Settings) => (['sweep', 'spin'].includes(text(s.turn)) ? text(s.turn) : 'none');
const opacityOf = (s: Settings) => num(s.opacity, 30, 0, 100);
const targetWords = (s: Settings) => text(s.target) || 'the player';
const targetsCode = (s: Settings) => (text(s.target) ? `game.all(${q(text(s.target))})` : '(game.controlled ? [game.controlled] : [])');
const START = '{ dir: null, base: 0, meter: 0, hold: 0, tgt: 0, t: 0, seen: false, on: false }';
const STATE = `const v = self.vars._vc || (self.vars._vc = ${START});`;

/** (code) blocked(x, y): is there something solid at this room place -- a solid tile, or a box of a node in the list. */
function blockedCode(s: Settings): string {
  return lines(
    `const walls = ${text(s.blockers) ? `game.all(${q(text(s.blockers))}).filter((o) => o !== self)` : '[]'};`,
    `const tiles = ${bool(s.tiles) ? '!!game.roomTiles' : 'false'};`,
    'const blockedAt = (x, y) => {',
    '  if (tiles && game.solidAt(x, y)) return true;',
    '  for (const o of walls) if (x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h) return true;',
    '  return false;',
    '};',
    '// clearTo(x, y): nothing solid between this middle and that place (looked at every 6 px)',
    'const clearTo = (x, y) => {',
    '  const d = Math.hypot(x - self.cx, y - self.cy), n = Math.max(1, Math.ceil(d / 6));',
    '  for (let i = 1; i < n; i++) if (blockedAt(self.cx + (x - self.cx) * i / n, self.cy + (y - self.cy) * i / n)) return false;',
    '  return true;',
    '};',
  );
}

function createCode(s: Settings): string {
  return lines(
    `// 👁️ Vision cone: its state -- the way it faces, the alert meter -- and the variable alert (0: calm, 1: it has spotted ${flatWords(targetWords(s))})`,
    '{',
    `  self.vars._vc = ${START};`,
    `  self.vars._vc.base = ${lit(facingOf(s))};`,
    '  self.vars.alert = 0;',
    '}',
  );
}
const flatWords = (t: string) => t.replace(/[\r\n]+/g, ' ');

function stepCode(s: Settings): string {
  const mode = modeOf(s), half = angleOf(s) / 2;
  return lines(
    '// 👁️ Vision cone: turn, look, fill or drain the alert meter, spot',
    '{',
    indent(STATE),
    '  const dt = game.dt;',
    '  v.t += dt;',
    '  // 🧭 the way it faces: where it moves; still, its heading, swinging or spinning',
    '  const moving = Math.hypot(self.hspeed, self.vspeed) > 0.3;',
    '  if (moving) v.base = self.direction;',
    mode === 'spin' ? `  else v.base = (v.base + ${lit(360 / periodOf(s))} * dt) % 360;` : '',
    `  const swing = ${mode === 'sweep' ? `${lit(sweepOf(s) / 2)} * Math.sin(v.t * 6.2832 / ${lit(periodOf(s))})` : '0'};`,
    '  v.dir = v.base + swing;',
    indent(blockedCode(s)),
    '  const rad = (a) => a * Math.PI / 180;',
    '  // 👀 the nearest target inside the cone, in range and with a clear line',
    '  let seen = null, sd = Infinity;',
    `  for (const o of ${targetsCode(s)}) {`,
    '    if (o === self || !o.alive) continue;',
    '    const dx = o.cx - self.cx, dy = o.cy - self.cy, d = Math.hypot(dx, dy);',
    `    if (d > ${lit(rangeOf(s))}) continue;`,
    '    const way = d < 1 ? v.dir : Math.atan2(-dy, dx) * 180 / Math.PI;',
    '    const off = Math.abs((((way - v.dir) % 360) + 540) % 360 - 180);',
    `    if (off > ${lit(half)}) continue;`,
    '    if (d >= 1 && !clearTo(o.cx, o.cy)) continue;',
    '    if (d < sd) { seen = o; sd = d; }',
    '  }',
    '  v.seen = !!seen;',
    '  if (v.on) {',
    '    // 🚨 alert: it holds for a while whatever it sees, then calms',
    '    v.hold -= dt;',
    '    if (v.hold <= 0) { v.on = false; v.meter = 0; v.tgt = 0; self.vars.alert = 0; game.send(\'calm\', self); }',
    '  } else {',
    '    if (seen) { v.tgt = seen.id; v.meter = Math.min(1, v.meter + dt / ' + lit(fillOf(s)) + '); }',
    '    else v.meter = Math.max(0, v.meter - dt / ' + lit(calmOf(s)) + ');',
    '    if (v.meter >= 1 && seen) {',
    `      v.on = true; v.hold = ${lit(holdOf(s))}; self.vars.alert = 1;`,
    '      game.send(\'spotted\', seen);',
    '      game.send(\'alerted\', self);',
    '    }',
    '  }',
    '}',
  );
}

function drawCode(s: Settings): string {
  const half = angleOf(s) / 2;
  return lines(
    '// 👁️ Vision cone: the translucent cone, green -> amber -> red with the alert; blocked where something solid is',
    '{',
    indent(STATE),
    '  if (v.dir !== null && draw.ctx && !draw.map) {',
    '    const ctx = draw.ctx;',
    indent(blockedCode(s), '    '),
    '    const m = v.on ? 1 : v.meter;',
    '    const r = Math.round(60 + 195 * Math.min(1, m * 2)), g = Math.round(220 - 170 * Math.max(0, m * 2 - 1));',
    `    const a0 = -(v.dir + ${lit(half)}) * Math.PI / 180, a1 = -(v.dir - ${lit(half)}) * Math.PI / 180;`,
    '    // the rays go out to the range, or to the first solid thing',
    '    const rays = Math.max(6, Math.min(40, Math.ceil(' + lit(angleOf(s)) + ' / 6)));',
    '    ctx.save();',
    '    ctx.beginPath();',
    '    ctx.moveTo(self.cx, self.cy);',
    '    for (let i = 0; i <= rays; i++) {',
    '      const a = a0 + (a1 - a0) * i / rays, ca = Math.cos(a), sa = Math.sin(a);',
    `      let len = ${lit(rangeOf(s))};`,
    '      if (walls.length || tiles) { for (let d = 8; d < len; d += 8) if (blockedAt(self.cx + ca * d, self.cy + sa * d)) { len = d; break; } }',
    '      ctx.lineTo(self.cx + ca * len, self.cy + sa * len);',
    '    }',
    '    ctx.closePath();',
    `    ctx.fillStyle = 'rgba(' + r + ',' + g + ',60,' + ${lit(opacityOf(s) / 100)} + ')';`,
    '    ctx.fill();',
    '    ctx.restore();',
    '  }',
    '}',
  );
}

export const visionCone: BehaviourDef = {
  id: 'visionCone',
  icon: '👁️',
  name: 'Vision cone',
  group: '🧠 Thinking (AI)',
  what: 'A stealth guard: a see-through cone in front of it spots a target by name (walls block the view); the alert fills, then it tells the target and raises alert.',
  words: 'vision cone stealth guard sight view fov field of view spot spotted detect alert suspicion meter patrol sweep search light camera watch enemy sneak hide line of sight',
  help: [
    'It draws a see-through cone (angle and range) in front of it. It faces the way it moves; standing still it faces its heading, and can sweep to and fro or spin round.',
    'A target (a node by name, or the player) is seen only inside the cone, in range, with nothing solid between: solid tiles, and the nodes you list under “Blocked by”.',
    'While it sees the target the alert meter fills (the cone goes green, amber, red); out of sight it drains. Full: 📨 “spotted” goes to the target, its variable alert becomes 1 (other AI can read it), and it stays alert for “Alert lasts” seconds, then alert is 0 again.',
    'It sends this copy 📨 alerted and calm. Put 🏃 or 🐺 behaviours to work by reading alert = 1 on the guard.',
    'Not drawn in a 3D room. It only looks and tells: it doesn’t move the node (use 🚶 Wander or a patrol for that).',
  ],
  settings: [
    { key: 'target', label: 'Spots', kind: 'object', default: '', blank: 'the player (🎮)', hint: 'Node names, "Thief, Spy".' },
    { key: 'angle', label: 'Cone angle (degrees)', kind: 'number', default: 60, min: 5, max: 360 },
    { key: 'range', label: 'Range (px)', kind: 'number', default: 200, min: 10, max: 10000 },
    { key: 'facing', label: 'Faces (degrees: 0 right, 90 up)', kind: 'number', default: 0, min: -360, max: 720, hint: 'When it is still. Moving, it faces its way.' },
    { key: 'turn', label: 'Looks around', kind: 'choice', default: 'none', options: [['none', 'No: keeps its heading'], ['sweep', '↔ sweeps to and fro'], ['spin', '🔄 turns all the way round']] },
    { key: 'sweep', label: 'Sweep width (degrees)', kind: 'number', default: 90, min: 0, max: 360, shown: (s) => modeOf(s) === 'sweep' },
    { key: 'period', label: 'A sweep / turn takes (s)', kind: 'number', default: 4, min: 0.2, max: 600, shown: (s) => modeOf(s) !== 'none' },
    { key: 'blockers', label: 'Blocked by', kind: 'object', default: '', blank: 'no nodes', hint: 'Node names that block its sight: "Wall, Crate".' },
    { key: 'tiles', label: 'Solid tiles block it too', kind: 'bool', default: true },
    { key: 'fill', label: 'Notices in (s)', kind: 'number', default: 1.5, min: 0.05, max: 600, hint: 'Seen this long and it spots.' },
    { key: 'calm', label: 'Calms in (s)', kind: 'number', default: 2, min: 0.05, max: 600, hint: 'Out of sight, the meter empties in this long.' },
    { key: 'hold', label: 'Alert lasts (s)', kind: 'number', default: 5, min: 0.1, max: 3600, hint: 'Then alert goes back to 0.' },
    { key: 'opacity', label: 'Cone opacity (%)', kind: 'number', default: 30, min: 0, max: 100 },
  ],
  summary: (s) => [
    `👁️ ${lit(angleOf(s))}° · ${lit(rangeOf(s))} px · spots ${targetWords(s)}`,
    `notices in ${lit(fillOf(s))} s`,
    modeOf(s) === 'none' ? '' : modeOf(s) === 'sweep' ? 'sweeps' : 'turns round',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    obj.grid ? '🔲 It’s a board: the cone is drawn from the whole board’s middle.'
      : text(s.target) && text(s.target).split(',').map((n) => n.trim()).includes(obj.name) ? `It looks for other ${obj.name}s too.`
        : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('draw', [code(drawCode(s))]),
  ],
  optional: [
    { key: 'alerted', icon: '🚨', label: 'When it spots', help: 'The meter is full: a siren, an alert animation.', make: () => messageEvent('alerted', '👁️ Vision cone sends "alerted" to this copy when it has spotted its target (alert = 1).\nYour blocks go under this line.') },
    { key: 'calm', icon: '😌', label: 'When it calms', help: 'Alert is over: alert = 0 again.', make: () => messageEvent('calm', '👁️ Vision cone sends "calm" to this copy when its alert runs out (alert = 0).\nYour blocks go under this line.') },
  ],
};
