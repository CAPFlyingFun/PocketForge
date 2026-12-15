// behaviours/knockback.ts
// ------------------------------------------------------------
// 💢 KNOCKBACK & HIT STUN: when this copy gets a 📨 "damage" message it is shoved away from whoever sent it, stunned for a
// moment (what it was doing is overridden) and flashes.
//
// It listens to the same 📨 "damage" that ❤️ Health & damage takes (a node can have several "When it gets damage" events:
// each behaviour's runs, in the order the behaviours are listed). It never changes the damage: it only moves the copy.
// Same rules as health: not for a message it sent itself, not from its own 🤝 team (game.canHurt), not for a sender whose
// own damage variable is 0, and nothing while it is out (❤️ at 0).
//
//   💨 shove    force px/frame (as hspeed is) straight away from the sender, dying away by friction in about 0.25 s
//   😵 stun     for the stun seconds self.vars.stunned is true and self.hspeed / self.vspeed are set every frame to the
//               shove alone, so 🕹 Top-down / platformer input and wander can't move it (PUT IT BELOW THEM on the node:
//               events run in the order listed). It is a new hit that can't restart a stun in progress.
//   ✨ flash    it blinks (self.alpha) for the stun; with ❤️ Health & damage it extends that behaviour's own blink instead
//   🪨 heavy    ticked: it ignores knockback entirely (no shove, no stun). Resist 0..100 % takes that share off the force
//               and the stun time (100: none).
//
// SPEED -- THE CONVENTION (as 🧪 Status effects): self.vars.speedScale (1 normal) scales the shove just before the game moves
// the copy and the speed is given back at the end of the frame, so a frozen copy is not shoved and a slowed one goes slowly.
//
// The events it makes:
//   ✨ When created         what it keeps (self.vars._kb), self.vars.stunned = false
//   🔁 Every frame          the stun runs: shove velocity, friction, blink, recovery
//   🌇 Every frame, last    the speed given back
//   📨 damage               knocked back
//   🚪 When a room starts   no stun
// It tells the copy 📨 "knocked back" and "recovered". What it keeps: self.vars._kb = { until, vx, vy, ... }, self.vars.stunned.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, messageEvent, num } from './make';

const forceOf = (s: Settings) => num(s.force, 6, 0, 1000);
const stunOf = (s: Settings) => num(s.stun, 0.3, 0.05, 60);
const resistOf = (s: Settings) => num(s.resist, 0, 0, 100);
const heavyOf = (s: Settings) => bool(s.heavy);
/** Friction: the shove is down to this share after FRICTION_SECONDS (GAME TUNING). */
export const FRICTION_LEFT = 0.05;
export const FRICTION_SECONDS = 0.25;

const KB = "const k = self.vars._kb || (self.vars._kb = { until: 0, vx: 0, vy: 0, alpha: null, scaled: false, rawH: 0, rawV: 0, setH: 0, setV: 0 });";

function createCode(): string {
  return lines(
    '// 💢 Knockback: what it keeps -- till when it is stunned, the shove (px/frame), its see-through-ness while it blinks',
    '{',
    '  self.vars._kb = { until: 0, vx: 0, vy: 0, alpha: null, scaled: false, rawH: 0, rawV: 0, setH: 0, setV: 0 };',
    '  self.vars.stunned = false;',
    '}',
  );
}

function hitCode(s: Settings): string {
  const force = forceOf(s), stun = stunOf(s), resist = resistOf(s);
  return lines(
    '// 💢 Knockback: 📨 "damage" -- shoved away from the sender, stunned, flashing',
    heavyOf(s) ? '// (🪨 heavy: it ignores knockback)' : '',
    heavyOf(s) ? '' : '{',
    heavyOf(s) ? '' : indent(lines(
      KB,
      'const h = self.vars._health;',
      'const n = other && other.vars ? Number(other.vars.damage) : NaN;',
      'const amount = Number.isFinite(n) && n >= 0 ? n : 1;',
      '// (not from itself, not from its own team, not while it is out, not while it is already stunned)',
      'if (other && other !== self && !other.drown && other.alive !== false && (!game.canHurt || game.canHurt(other, self)) && !(h && h.out) && amount > 0 && game.time >= k.until) {',
      `  const keep = 1 - ${lit(resist)} / 100;`,
      `  const push = ${lit(force)} * keep, secs = ${lit(stun)} * keep;`,
      '  // 🧭 straight away from the sender (centre to centre); on top of it: up',
      '  let dx = self.cx - other.cx, dy = self.cy - other.cy;',
      '  const len = Math.hypot(dx, dy);',
      '  if (len > 1e-6) { dx /= len; dy /= len; } else { dx = 0; dy = -1; }',
      '  k.vx = dx * push; k.vy = dy * push;',
      '  k.until = game.time + secs;',
      '  self.vars.stunned = secs > 0;',
      '  // ✨ the flash: ❤️ Health & damage\'s own blink is made longer if there is one, else it blinks here',
      '  if (h) h.blinkUntil = Math.max(h.blinkUntil || 0, k.until);',
      '  if (secs > 0 || push > 0) game.send(\'knocked back\', self);',
      '}',
    )),
    heavyOf(s) ? '' : '}',
  );
}

function stepCode(): string {
  return lines(
    '// 💢 Knockback: while it is stunned the shove is its whole movement; friction eats the shove; it recovers on time',
    '{',
    `  ${KB}`,
    '  const h = self.vars._health;',
    '  const live = !self.dragging && !(h && h.out);',
    '  if (self.vars.stunned && live && game.time < k.until) {',
    '    // 🏃 the shove, scaled by speedScale (given back in "Every frame, last"); it overrides what input set',
    '    const sc = Number.isFinite(Number(self.vars.speedScale)) ? Number(self.vars.speedScale) : 1;',
    '    k.rawH = k.vx; k.rawV = k.vy;',
    '    self.hspeed = k.vx * sc; self.vspeed = k.vy * sc;',
    '    k.setH = self.hspeed; k.setV = self.vspeed; k.scaled = true;',
    `    // 🧊 friction: down to ${lit(FRICTION_LEFT)} of the shove after ${lit(FRICTION_SECONDS)} s, whatever the frame rate`,
    `    const f = Math.pow(${lit(FRICTION_LEFT)}, game.dt / ${lit(FRICTION_SECONDS)});`,
    '    k.vx *= f; k.vy *= f;',
    '    // ✨ blink (its own, unless ❤️ Health & damage is blinking it)',
    '    if (!h) {',
    '      if (k.alpha === null) k.alpha = self.alpha;',
    '      self.alpha = Math.floor(game.time * 16) % 2 ? k.alpha * 0.25 : k.alpha;',
    '    }',
    '  } else if (self.vars.stunned) {',
    '    // 😌 recovered (time is up, or it went out / is being dragged)',
    '    self.vars.stunned = false;',
    '    k.vx = 0; k.vy = 0;',
    '    if (k.alpha !== null) { self.alpha = k.alpha; k.alpha = null; }',
    '    if (!self.dragging) { self.hspeed = 0; self.vspeed = 0; }',
    '    game.send(\'recovered\', self);',
    '  }',
    '}',
  );
}

const stepEndCode = () => lines(
  '// 💢 Knockback: the speed given back (unless something changed it meanwhile: a bounce)',
  '{',
  '  const k = self.vars._kb;',
  '  if (k && k.scaled) {',
  '    if (self.hspeed === k.setH) self.hspeed = k.rawH;',
  '    if (self.vspeed === k.setV) self.vspeed = k.rawV;',
  '    k.scaled = false;',
  '  }',
  '}',
);

const roomStartCode = () => lines(
  '// 💢 Knockback: a room starts: no stun',
  '{',
  `  ${KB}`,
  '  k.until = 0; k.vx = 0; k.vy = 0; k.scaled = false;',
  '  if (k.alpha !== null) { self.alpha = k.alpha; k.alpha = null; }',
  '  self.vars.stunned = false;',
  '}',
);

export const knockback: BehaviourDef = {
  id: 'knockback',
  icon: '💢',
  name: 'Knockback & hit stun',
  group: '❤️ Health & fighting',
  what: 'When it is hurt (a 📨 "damage" message) it is shoved away from whatever hit it, stunned for a moment so it can\'t steer, and flashes. Heavy ones shrug it off.',
  words: 'knockback knock back knocked pushed push back shove stun hit stun stunned recoil flinch flash blink damage hit react heavy resist stagger',
  help: [
    'It listens for the same 📨 “damage” ❤️ Health & damage takes, from a shot, a trap, a sword: whoever sends it pushes this copy straight away from them (never from itself or its own 🤝 team, nor from a sender whose damage variable is 0).',
    'The shove is “Force” px a frame (like hspeed) and dies away by friction in about a quarter of a second. For the stun seconds self.vars.stunned is true and the shove is its whole movement, so 🕹 Top-down or platformer input can’t steer it: put this BELOW the movement behaviour on the node.',
    'It blinks while stunned (or makes ❤️ Health & damage’s blink longer). A hit during a stun doesn’t restart it.',
    '🪨 Heavy: it ignores knockback altogether. Resist (0–100 %) takes that share off the force and the stun time.',
    'Its speed follows self.vars.speedScale (🧪 Status effects): a frozen copy isn’t shoved. It tells this copy 📨 “knocked back” and “recovered”. Put it above ❤️ Health & damage’s hit if you want it to see the hit first; it needs nothing from it.',
  ],
  settings: [
    { key: 'force', label: 'Shove (px a frame)', kind: 'number', default: 6, min: 0, max: 1000, shown: (s) => !heavyOf(s) },
    { key: 'stun', label: 'Stunned for (s)', kind: 'number', default: 0.3, min: 0.05, max: 60, shown: (s) => !heavyOf(s) },
    { key: 'resist', label: 'Resist (0–100 %)', kind: 'number', default: 0, min: 0, max: 100, shown: (s) => !heavyOf(s) },
    { key: 'heavy', label: 'Heavy: ignores knockback', kind: 'bool', default: false },
  ],
  summary: (s) => heavyOf(s) ? 'heavy: never knocked back'
    : [`shove ${lit(forceOf(s))}`, `stun ${lit(stunOf(s))} s`, resistOf(s) > 0 ? `resists ${lit(resistOf(s))}%` : ''].filter(Boolean).join(' · '),
  warn: (s) => (!heavyOf(s) && forceOf(s) <= 0 ? 'Shove is 0: it is only stunned, not pushed.' : null),
  events: (s) => [
    event('create', [code(createCode())]),
    event('step', [code(stepCode())]),
    event('stepEnd', [code(stepEndCode())]),
    event('message', [code(hitCode(s))], 'damage'),
    event('roomStart', [code(roomStartCode())]),
  ],
  optional: [
    { key: 'knocked', icon: '💢', label: 'When it is knocked back', help: 'It was hit and shoved: a sound, a puff.', make: () => messageEvent('knocked back', '💢 Knockback sends "knocked back" to this copy when a hit shoves it.\nYour blocks go under this line.') },
    { key: 'recovered', icon: '😌', label: 'When it recovers', help: 'The stun is over: it can move again.', make: () => messageEvent('recovered', '💢 Knockback sends "recovered" to this copy when the stun is over.\nYour blocks go under this line.') },
  ],
};
