// behaviours/stealth.ts
// ------------------------------------------------------------
// 🥷 STEALTH (a hero who can sneak and hide): crouch to move slower and be harder to see, and duck into hiding spots.
//   🧎 CROUCH   press the key ("Crouches with", default C) to crouch, press again to stand. (The runtime has no raw "held"
//               check, only game.keyPressedRaw, so it is a toggle.) Crouched, its speed is multiplied by "Crouched speed" %.
//   🌿 HIDING   nodes whose tag (or name) is the "Hiding spots tag" (default bush) hide it FULLY while it overlaps one.
//   👁 SEEN     self.vars.visibility is 0..1 (1: in plain view): lowered by crouching and by standing in shadow (set the
//               variable inShadow on it, or the game variable inShadow), and 0 while hidden. A guard reads it.
//   self.vars.hidden is true / false.
// It tells this copy 📨 "hidden" when it becomes hidden and 📨 "seen" when it stops being hidden.
// What it keeps: self.vars._st, hidden, visibility, crouching.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

const keyOf = (s: Settings) => text(s.key) || 'C';
const tagOf = (s: Settings) => (text(s.tag) || 'bush').toLowerCase();
const slowOf = (s: Settings) => num(s.slow, 50, 0, 100) / 100;
const crouchVisOf = (s: Settings) => num(s.crouchVisibility, 50, 0, 100) / 100;
const shadowVisOf = (s: Settings) => num(s.shadowVisibility, 60, 0, 100) / 100;
const START = '{ crouch: false, hidden: false, ready: false }';
const STATE = `const v = self.vars._st || (self.vars._st = ${START});`;

function createCode(): string {
  return lines(
    '// 🥷 Stealth: its state and the variables hidden (false), visibility (1: in plain view) and crouching',
    '{',
    `  self.vars._st = ${START};`,
    '  self.vars.hidden = false;',
    '  self.vars.visibility = 1;',
    '  self.vars.crouching = false;',
    '}',
  );
}

function stepCode(s: Settings): string {
  return lines(
    '// 🥷 Stealth: crouch, slow down, hide in a spot, work out how visible it is',
    '{',
    indent(STATE),
    `  if (game.keyPressedRaw(${q(keyOf(s))})) v.crouch = !v.crouch;`,
    '  // 🌿 overlapping a hiding spot (by tag, or by name)',
    `  const tag = ${q(tagOf(s))};`,
    '  let inSpot = false;',
    '  for (const o of game.instances) {',
    '    if (!o || o === self || !o.alive) continue;',
    "    if (String(o.tag || '').toLowerCase() !== tag && String(o.name || '').toLowerCase() !== tag) continue;",
    '    if (self.x < o.x + o.w && self.x + self.w > o.x && self.y < o.y + o.h && self.y + self.h > o.y) { inSpot = true; break; }',
    '  }',
    '  const hidden = inSpot;',
    '  // 🧎 slower while crouched (a platformer keeps its own fall: only the sideways speed is scaled there)',
    `  if (v.crouch) { v.rawH = self.hspeed; v.rawV = self.vspeed; self.hspeed *= ${lit(slowOf(s))}; if (!self.vars._plat) self.vspeed *= ${lit(slowOf(s))}; v.setH = self.hspeed; v.setV = self.vspeed; v.scaled = true; }`,
    '  const shade = Number(self.vars.inShadow) > 0 || self.vars.inShadow === true || Number(game.vars.inShadow) > 0 || game.vars.inShadow === true;',
    `  let vis = 1; if (v.crouch) vis *= ${lit(crouchVisOf(s))}; if (shade) vis *= ${lit(shadowVisOf(s))};`,
    '  self.vars.crouching = v.crouch;',
    '  self.vars.visibility = hidden ? 0 : vis;',
    '  self.vars.hidden = hidden;',
    '  // 📨 only when it changes',
    "  if (hidden !== v.hidden) { v.hidden = hidden; game.send(hidden ? 'hidden' : 'seen', self); }",
    '}',
  );
}

export const stealth: BehaviourDef = {
  id: 'stealth',
  icon: '🥷',
  name: 'Stealth',
  group: '🧠 Thinking (AI)',
  what: 'A hero who can crouch (slower, harder to see) and hide fully in bushes; keeps hidden and visibility for guards, and says hidden / seen.',
  words: 'stealth sneak sneaking crouch crouching duck hide hiding hidden bush bushes cover shadow visibility seen unseen invisible stealthy guard',
  help: [
    'Put it on the HERO, below its movement behaviour. Press the crouch key (default C) to crouch, press it again to stand (a toggle: the game has no raw “held” check).',
    'Crouched, it moves at “Crouched speed” % of its speed and is harder to see: its variable visibility (1 in plain view, down to 0) is multiplied by “Crouched visibility”. Standing in shadow (set the variable inShadow on it, or the game variable inShadow) multiplies it by “Shadow visibility”.',
    'Nodes with the “Hiding spots tag” (default bush; a node of that name works too) hide it FULLY while it overlaps one: hidden is true and visibility 0. A guard (👁️ Vision cone, 🔊 Noise alert) can read hidden and visibility.',
    'It sends this copy 📨 hidden when it hides and 📨 seen when it comes out. It also sets crouching.',
  ],
  settings: [
    { key: 'key', label: 'Crouches with (key)', kind: 'text', default: 'C', hint: 'Press to crouch, press again to stand.' },
    { key: 'tag', label: 'Hiding spots tag', kind: 'text', default: 'bush', hint: 'Nodes with this tag (or name) hide it.' },
    { key: 'slow', label: 'Crouched speed (%)', kind: 'number', default: 50, min: 0, max: 100 },
    { key: 'crouchVisibility', label: 'Crouched visibility (%)', kind: 'number', default: 50, min: 0, max: 100, hint: '100: crouching does not help.' },
    { key: 'shadowVisibility', label: 'Shadow visibility (%)', kind: 'number', default: 60, min: 0, max: 100 },
  ],
  summary: (s) => `🥷 crouch ${keyOf(s)} · speed ${lit(slowOf(s) * 100)}% · hides in ${tagOf(s)}`,
  warn: (s, obj) => (obj.grid ? '🔲 It’s a board: hiding is told from the whole board.' : null),
  events: (s) => [
    event('create', [code(createCode())]),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(`{ const v = self.vars._st; if (v && v.scaled) { if (self.hspeed === v.setH) self.hspeed = v.rawH; if (self.vspeed === v.setV) self.vspeed = v.rawV; v.scaled = false; } }`)]),
  ],
  optional: [
    { key: 'hidden', icon: '🌿', label: 'When it hides', help: 'It went into a hiding spot.', make: () => messageEvent('hidden', '🥷 Stealth sends "hidden" to this copy when it hides.\nYour blocks go under this line.') },
    { key: 'seen', icon: '👁', label: 'When it comes out', help: 'It left the hiding spot.', make: () => messageEvent('seen', '🥷 Stealth sends "seen" to this copy when it leaves its hiding spot.\nYour blocks go under this line.') },
  ],
};
