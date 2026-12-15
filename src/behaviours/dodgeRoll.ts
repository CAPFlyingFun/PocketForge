// behaviours/dodgeRoll.ts
// ------------------------------------------------------------
// 🤸 DODGE ROLL: a key starts a short, fast roll the way the character is moving (or facing), safe from hits for the
// whole roll, then a cooldown. For a character the player already moves with 🦘 Platformer character or 🕹 Top-down
// movement.
//
// PUT IT BELOW THE MOVEMENT BEHAVIOUR on the node (events run in the order listed): it overwrites the speed the
// movement behaviour has just set, before the game moves the copy (as 💨 Move abilities does).
//
// INVULNERABILITY: self.vars.invulnerable is true for the whole roll. ❤️ Health & damage has no such variable of its
// own -- it keeps "safe until" in self.vars._health.safeUntil -- so the roll also pushes that forward when the copy has
// Health: hits (shots, hazards, 📨 damage) are ignored by it with nothing more to do. Your own "When touching" blocks
// can check "Only continue if Invulnerable is false".
//
// STAMINA (optional): with a cost above 0 and a stamina variable that exists (the copy's own, else the game's), a roll
// needs that much and spends it. No such variable: the roll is free.
//
// The events it makes (Custom code, each one explained):
//   ✨ When created   what it keeps (self.vars._roll), rolling, invulnerable, rollCooldown
//   🔁 Every frame    start, run and end the roll; the cooldown
//
// Variables on the copy: rolling, invulnerable, rollCooldown (seconds until the next roll).
// It tells this copy 📨 "rolled" (a roll starts) and "roll ready" (it may roll again).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

const rollKey = (s: Settings) => (s.rollKey === undefined ? 'X' : text(s.rollKey));
const rollDist = (s: Settings) => num(s.rollDist, 140, 10, 3000);
const rollTime = (s: Settings) => num(s.rollTime, 0.3, 0.05, 3);
const rollCool = (s: Settings) => num(s.rollCool, 0.8, 0, 60);
/** How long it can't be hurt: the whole roll unless set shorter (a blank or 0 is no protection). */
const safeFor = (s: Settings) => (s.safeTime === undefined || text(s.safeTime) === '' ? rollTime(s) : num(s.safeTime, rollTime(s), 0, 10));
const cost = (s: Settings) => num(s.staminaCost, 0, 0, 100000);
const varName = (v: unknown, fallback: string) => (text(v as never).replace(/[^\w]+/g, '_').replace(/^(\d)/, '_$1') || fallback);
const staminaVar = (s: Settings) => varName(s.staminaVar, 'stamina');
const midAir = (s: Settings) => (s.rollAir === undefined ? false : bool(s.rollAir));

function createCode(): string {
  return lines(
    '// 🤸 Dodge roll: what it keeps (self.vars._roll) and the variables your blocks can read',
    '//   ready, until  when the next roll may start, and when the one going ends     dx, dy  the way it rolls',
    '//   fx, fy        the way it last moved (a roll with no push goes that way)    told  "roll ready" sent for this cooldown',
    'self.vars._roll = { ready: 0, until: 0, dx: 1, dy: 0, fx: 0, fy: 0, told: true };',
    'self.vars.rolling = false;',
    'self.vars.invulnerable = false;',
    'self.vars.rollCooldown = 0;',
  );
}

function stepCode(s: Settings): string {
  const key = rollKey(s), sv = staminaVar(s), c = cost(s);
  return lines(
    '// 🤸 Dodge roll: start it with the key, run it, end it, count the cooldown',
    '// (nothing while ✋ it\'s dragged, it follows a 🛤 path, rides on something or is carried, or in a 3D room)',
    'if (self.vars._roll && !self.dragging && !self.path && !self.attachedTo && !self.carriedBy && !game.is3d) {',
    '  const m = self.vars._roll, now = game.time;',
    '  const p = self.vars._plat || null;        // set on a 🦘 platformer character',
    '  const side = !!p;                         // side view: it rolls across; top-down: any way',
    '  // the way it is pushed (and the way it last was: a roll with no push goes that way)',
    '  {',
    '    const jx = game.joy.x, jy = game.joy.y, push = Math.hypot(jx, jy);',
    '    if (side) {',
    '      if (Math.abs(jx) > 0.3) { m.fx = Math.sign(jx); m.fy = 0; }',
    '      else if (!m.fx) m.fx = p.face || 1;',
    '    } else if (push > 0.3) {',
    '      m.fx = jx / push;',
    '      m.fy = jy / push;',
    '    }',
    '  }',
    `  const sp = ${lit(rollDist(s))} / (${lit(rollTime(s))} * 60);   // px a frame`,
    '  if (self.vars.rolling) {',
    '    // going: its speed is set every frame (the movement behaviour set its own before this)',
    '    self.hspeed = m.dx * sp;',
    '    self.vspeed = side ? 0 : m.dy * sp;',
    '    self.vars.invulnerable = now < m.safeUntil;',
    '    if (now >= m.until) {',
    '      // over: it stops (the movement behaviour speeds it up again); the cooldown starts',
    '      self.vars.rolling = false;',
    '      self.vars.invulnerable = false;',
    '      self.hspeed = 0;',
    '      if (!side) self.vspeed = 0;',
    `      m.ready = now + ${lit(rollCool(s))};`,
    '      m.told = false;',
    '    }',
    '  } else {',
    `    const pressed = ${key ? `game.keyPressedRaw(${q(key)})` : 'false'};`,
    `    const may = now >= m.ready${midAir(s) ? '' : ' && (!side || !!self.onGround)'};`,
    c > 0 && lines(
      `    // 🏃 stamina: the copy's own variable, else the game's -- no such variable, no cost`,
      `    const own = typeof self.vars.${sv} === 'number', glob = !own && game.vars && typeof game.vars.${sv} === 'number';`,
      `    const paid = !(own || glob) || (own ? self.vars.${sv} : game.vars.${sv}) >= ${lit(c)};`,
    ),
    `    if (pressed && may${c > 0 ? ' && paid' : ''}) {`,
    '      let dx = m.fx, dy = m.fy;',
    '      if (side) { dx = Math.sign(dx) || 1; dy = 0; }',
    '      else if (!dx && !dy) {',
    '        // never moved: the way it faces (its angle, 0 = right, counter-clockwise), else right',
    '        const a = typeof self.facing === \'number\' ? self.facing * Math.PI / 180 : 0;',
    '        dx = Math.cos(a); dy = -Math.sin(a);',
    '      } else { const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; }',
    '      m.dx = dx;',
    '      m.dy = dy;',
    `      m.until = now + ${lit(rollTime(s))};`,
    `      m.safeUntil = now + ${lit(safeFor(s))};`,
    '      self.vars.rolling = true;',
    '      self.vars.invulnerable = m.safeUntil > now;',
    '      // ❤️ Health & damage ignores hits until its "safeUntil": give it ours',
    '      if (self.vars._health && m.safeUntil > self.vars._health.safeUntil) self.vars._health.safeUntil = m.safeUntil;',
    c > 0 && lines(
      `      if (own) self.vars.${sv} = Math.max(0, self.vars.${sv} - ${lit(c)});`,
      `      else if (glob) game.vars.${sv} = Math.max(0, game.vars.${sv} - ${lit(c)});`,
    ),
    '      self.hspeed = dx * sp;',
    '      self.vspeed = side ? 0 : dy * sp;',
    '      game.send(\'rolled\', self);',
    '    }',
    '  }',
    '  // the cooldown, and a word when it is over',
    '  self.vars.rollCooldown = Math.max(0, Math.round((m.ready - now) * 100) / 100);',
    '  if (!self.vars.rolling && !m.told && now >= m.ready) {',
    '    m.told = true;',
    '    game.send(\'roll ready\', self);',
    '  }',
    '}',
  );
}

export const dodgeRoll: BehaviourDef = {
  id: 'dodgeRoll',
  icon: '🤸',
  name: 'Dodge roll',
  group: '🏃 Moving',
  what: 'A key starts a short, fast roll the way it is moving or facing, safe from hits while it rolls, then a cooldown — and an optional stamina cost.',
  words: 'dodge roll dodge roll tumble evade sidestep dive i-frames iframes invulnerable invincible invulnerability cooldown stamina souls dark souls rolling',
  help: [
    'Put it BELOW 🦘 Platformer character or 🕹 Top-down movement on the node: it sets the speed after they have set theirs, before the game moves the copy.',
    'Press the key to roll: it goes the way it is pushed (or the way it last moved, else the way it faces; a platformer rolls across, on the ground), covering the distance in the time you set, then there is a cooldown. A key press counts even when it is not this copy’s turn.',
    'While it rolls self.vars.invulnerable is true. With ❤️ Health & damage on the same node it takes no hits during the roll (the roll holds Health’s “safe until”). For your own “When touching” blocks add “Only continue if Invulnerable is false”.',
    'Stamina is optional: set a cost and, if a stamina variable exists (this copy’s, as 💨 Move abilities keeps, or the game’s), the roll needs and spends that much. No such variable: the roll is free.',
    'It sends this copy 📨 rolled and roll ready. self.vars.rolling and rollCooldown can be read anywhere.',
  ],
  settings: [
    { key: 'rollKey', label: 'Rolls with the key', kind: 'text', default: 'X', blank: 'none' },
    { key: 'rollDist', label: 'Roll distance (px)', kind: 'number', default: 140, min: 10, max: 3000 },
    { key: 'rollTime', label: 'Roll takes (s)', kind: 'number', default: 0.3, min: 0.05, max: 3 },
    { key: 'safeTime', label: 'Can’t be hurt for (s)', kind: 'number', default: '', blank: 'the whole roll', min: 0, max: 10, hint: 'From the start of the roll. Blank: the whole roll.' },
    { key: 'rollCool', label: 'Cooldown (s)', kind: 'number', default: 0.8, min: 0, max: 60, hint: 'From the end of a roll. self.vars.rollCooldown counts it down.' },
    { key: 'rollAir', label: 'Can roll in the air (platformer)', kind: 'bool', default: false },
    { key: 'staminaCost', label: 'Stamina a roll costs', kind: 'number', default: 0, min: 0, max: 100000, hint: '0: free. Only used when the stamina variable exists.' },
    { key: 'staminaVar', label: 'Stamina variable', kind: 'text', default: 'stamina', shown: (s) => cost(s) > 0 },
  ],
  summary: (s) => `roll ${lit(rollDist(s))} px in ${lit(rollTime(s))} s${rollKey(s) ? ` · ${rollKey(s)}` : ''}${cost(s) > 0 ? ` · costs ${lit(cost(s))}` : ''}`,
  warn: (s, obj) => {
    if (obj.gui) return '📌 It stays on the screen: this belongs on a character in the room.';
    if (!rollKey(s)) return 'It never rolls: give it a key.';
    return null;
  },
  events: (s) => [
    event('create', [code(createCode())]),
    event('step', [code(stepCode(s))]),
  ],
  optional: [
    { key: 'rolled', icon: '🤸', label: 'When it rolls', help: 'Each roll it starts: a whoosh, dust, an afterimage.', make: () => messageEvent('rolled', '🤸 Dodge roll sends "rolled" to this copy when a roll starts.\nYour blocks go under this line.') },
    { key: 'rollReady', icon: '✅', label: 'When it can roll again', help: 'The cooldown is over: a flash, a click.', make: () => messageEvent('roll ready', '🤸 Dodge roll sends "roll ready" to this copy when the cooldown is over.\nYour blocks go under this line.') },
  ],
};
