// behaviours/carryThrow.ts
// ------------------------------------------------------------
// 📦 CARRY & THROW: put it on the hero. Near something that is carryable, a key picks it up; it rides above the hero's
// head and the hero is slowed by its weight. Then a key throws it the way the hero faces (an arc in a side view,
// a skid along the ground top-down), or sets it down gently. A thrown thing can hurt what it hits.
//
// WHAT IS CARRYABLE: a copy with a variable called "carryable" that is on / above 0 (self.vars.carryable = 1), or whose
// tag is "carryable" (the name is a setting). Blank "Can carry" = any such copy; or name nodes (Crate, Barrel).
// ITS WEIGHT: its variable "weight" (a setting); none: the "Weight when it has none" setting.
// SPEED: the hero's speed is multiplied by 1 - weight x slowdown %, never under "Slowest" -- the way ⏱ Move abilities
// scales (the speed is given back at the end of the frame, so 🦘 / 🕹 movement never reads it as a knockback).
// FACING: a side view (🦘 platformer, or gravity) uses the way it runs; top-down uses self.direction.
//
// PUT IT BELOW THE MOVEMENT BEHAVIOUR on the node (events run in the order listed).
//
// The events it makes (Custom code):
//   ✨ When created      what it keeps (self.vars._ct), self.vars.carrying (false)
//   🔁 Every frame       keys, flights, hits, the weight's slowdown
//   🌇 Every frame, last the carried thing rides above its head; the slowdown is given back
// It tells this copy 📨 "picked up", "thrown", "dropped" and "hit something" (self.vars.carried: what; .hit: whom).
// A hit sends the target the message you name (blank: none; "hurt" to start) with self.vars.damage set to the damage,
// so a ❤️ Health node can take it with "damage" if you set that as the message.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, flat, lines, lit, messageEvent, num, q, text } from './make';

const namesIn = (v: Settings[string] | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
const key = (s: Settings, k: string, d: string) => (s[k] === undefined ? d : text(s[k]));
const pickKey = (s: Settings) => key(s, 'pickKey', 'E');
const pickAction = (s: Settings) => key(s, 'pickAction', 'Carry');
const throwKey = (s: Settings) => key(s, 'throwKey', 'F');
const throwAction = (s: Settings) => key(s, 'throwAction', 'Throw');
const dropKey = (s: Settings) => key(s, 'dropKey', 'Q');
const againThrows = (s: Settings) => s.again !== 'drop';
const flagName = (s: Settings) => text(s.flag) || 'carryable';
const weightVar = (s: Settings) => (text(s.weightVar).replace(/[^\w]+/g, '_').replace(/^(\d)/, '_$1') || 'weight');
const power = (s: Settings) => num(s.power, 9, 1, 100);
const lift = (s: Settings) => num(s.lift, 6, 0, 100);
const reach = (s: Settings) => num(s.reach, 12, 0, 500);
const damage = (s: Settings) => num(s.damage, 0, 0, 1000000);
const slowPer = (s: Settings) => (s.slow === undefined || bool(s.slow) ? num(s.slowPer, 8, 0, 100) : 0);
const slowest = (s: Settings) => num(s.slowest, 0.3, 0.05, 1);

/** "pressed" tests for a key and an action, as code (an empty list: never). */
function pressed(k: string, a: string): string {
  const parts = [k && `game.keyPressed(${q(k)})`, a && `game.actionPressed(${q(a)})`].filter(Boolean);
  return parts.length ? parts.join(' || ') : 'false';
}

const createCode = (s: Settings) => lines(
  '// 📦 Carry & throw: what it keeps (self.vars._ct) -- held (what it carries), g0 (that thing\'s own gravity),',
  '// fly (things in the air), scaled (the speed given back at the end of the frame)',
  'self.vars._ct = { held: null, g0: 0, fly: [], scaled: null };',
  'self.vars.carrying = false;',
  'self.vars.carried = null;',
  'self.vars.hit = null;',
  `self.vars.${weightVar(s)}Carried = 0;`,
);

function stepCode(s: Settings): string {
  const flag = flagName(s), wv = weightVar(s), names = namesIn(s.what), hits = namesIn(s.hits), msg = text(s.hitMessage);
  const pick = pressed(pickKey(s), pickAction(s)), thr = pressed(throwKey(s), throwAction(s)), drp = pressed(dropKey(s), '');
  return lines(
    '// 📦 Carry & throw: keys, flights, hits and the weight\'s slowdown',
    '// (nothing while ✋ it\'s dragged, follows a 🛤 path, rides on something, or in a 3D room)',
    'if (self.vars._ct && !self.dragging && !self.path && !self.attachedTo && !game.is3d) {',
    '  const m = self.vars._ct, f = Math.max(0.0001, game.dt * 60);',
    '  const side = !!self.vars._plat || self.gravity > 0;',
    '  // which way it faces: a side view -1 / 1; top-down an angle (degrees, up is 90)',
    '  const face = self.vars._plat ? (self.vars._plat.face < 0 ? -1 : 1) : (self.flipX ? -1 : 1);',
    '  const ang = (Number(self.direction) || 0) * Math.PI / 180;',
    '  const ux = side ? face : Math.cos(ang), uy = side ? 0 : -Math.sin(ang);',
    '  if (m.held && !m.held.alive) { m.held = null; self.vars.carrying = false; self.vars.carried = null; }',
    '  // ---- keys ----',
    `  const wantPick = ${pick}, wantThrow = ${thr}, wantDrop = ${drp};`,
    '  if (!m.held) {',
    '    if (wantPick) {',
    '      // 🤲 the nearest carryable one within reach',
    '      let best = null, bd = Infinity;',
    '      const list = ' + (names.length ? `game.all(${q(names.join(', '))})` : 'game.instances') + ';',
    '      for (const o of list) {',
    '        if (!o || o === self || !o.alive || o.carriedBy || o.carrying) continue;',
    `        if (!(Number(o.vars[${q(flag)}]) > 0 || o.vars[${q(flag)}] === true || o.tag === ${q(flag)})) continue;`,
    '        if (m.fly.some((fl) => fl.o === o)) continue;',
    '        const d = Math.hypot(o.cx - self.cx, o.cy - self.cy);',
    `        if (d <= (self.w + o.w) / 2 + (self.h + o.h) / 2 + ${lit(reach(s))} && d < bd) { bd = d; best = o; }`,
    '      }',
    '      if (best) {',
    '        m.held = best; m.g0 = best.gravity; best.carriedBy = self; best.hspeed = 0; best.vspeed = 0; best.gravity = 0;',
    '        self.vars.carrying = true; self.vars.carried = best;',
    `        game.send('picked up', self);`,
    '      }',
    '    }',
    '  } else if (wantThrow || wantDrop || wantPick) {',
    '    const o = m.held;',
    `    const doThrow = wantThrow || (wantPick && ${againThrows(s) ? 'true' : 'false'} && !wantDrop);`,
    '    o.carriedBy = null; m.held = null; self.vars.carrying = false;',
    '    if (doThrow) {',
    '      // 🤾 thrown the way it faces',
    '      const g = self.gravity > 0 ? self.gravity : 0.7;',
    '      o.x = self.cx + ux * (self.w / 2 + o.w / 2) - o.w / 2;',
    '      o.y = (side ? self.y - o.h : self.cy + uy * (self.h / 2 + o.h / 2) - o.h / 2);',
    `      if (side) { o.hspeed = ux * ${lit(power(s))}; o.vspeed = -${lit(lift(s))}; o.gravity = o.gravity > 0 ? o.gravity : (m.g0 > 0 ? m.g0 : g); if (!(o.gravity > 0)) o.gravity = g; }`,
    `      else { o.hspeed = ux * ${lit(power(s))}; o.vspeed = uy * ${lit(power(s))}; o.gravity = 0; }`,
    '      m.fly.push({ o, t0: game.time, side, ux, uy, sp: ' + lit(power(s)) + ', g0: m.g0, spent: false });',
    `      game.send('thrown', self);`,
    '    } else {',
    '      // 🫳 set down gently, in front of its feet',
    '      o.hspeed = 0; o.vspeed = 0; o.gravity = m.g0;',
    '      o.x = self.cx + ux * (self.w / 2 + o.w / 2 + 2) - o.w / 2;',
    '      o.y = side ? self.y + self.h - o.h : self.cy + uy * (self.h / 2 + o.h / 2 + 2) - o.h / 2;',
    `      game.send('dropped', self);`,
    '    }',
    '    self.vars.carried = o;',
    '  }',
    '  // ---- things in the air ----',
    '  for (const fl of m.fly) {',
    '    const o = fl.o;',
    '    if (!o.alive) { fl.done = true; continue; }',
    '    const age = game.time - fl.t0;',
    hits.length ? lines(
      '    if (!fl.spent) {',
      `      for (const t of game.all(${q(hits.join(', '))})) {`,
      '        if (!t || t === self || t === o || !t.alive || !o.touches(t)) continue;',
      '        fl.spent = true;',
      `        self.vars.damage = ${lit(damage(s))};`,
      '        self.vars.hit = t;',
      msg ? `        game.send(${q(msg)}, t); // 📨 to what it hit (its damage is self.vars.damage)` : '        // (no message named: it only tells itself)',
      `        game.send('hit something', self);`,
      ...(s.breaks === true ? ['        o.destroy(); fl.done = true;'] : ['        if (fl.side) o.hspeed = -o.hspeed * 0.2; else fl.sp = 0;']),
      '        break;',
      '      }',
      '    }',
    ) : '    // (nothing named to hit: it just lands)',
    '    if (fl.done || !o.alive) { fl.done = true; continue; }',
    '    if (fl.side) {',
    '      // a wall in its way stops its sideways flight',
    '      if (game.solidAt && o.hspeed !== 0 && game.solidAt(o.cx + Math.sign(o.hspeed) * (o.w / 2 + 1), o.cy)) o.hspeed = 0;',
    `      if ((o.onGround && age > 0.1 && o.vspeed >= 0) || age > ${lit(num(s.longest, 4, 0.2, 60))}) {`,
    '        o.hspeed = 0; if (o.onGround) o.vspeed = 0; o.gravity = fl.g0; fl.done = true;',
    '      }',
    '    } else {',
    '      // top-down: it skids and slows',
    '      fl.sp *= Math.pow(0.9, f);',
    '      const blocked = game.solidAt && game.solidAt(o.cx + fl.ux * (o.w / 2 + 1), o.cy + fl.uy * (o.h / 2 + 1));',
    '      if (blocked || fl.sp < 0.5) { o.hspeed = 0; o.vspeed = 0; o.gravity = fl.g0; fl.done = true; }',
    '      else { o.hspeed = fl.ux * fl.sp; o.vspeed = fl.uy * fl.sp; }',
    '    }',
    '  }',
    '  m.fly = m.fly.filter((fl) => !fl.done);',
    '  // ---- the weight slows it ----',
    '  m.scaled = null;',
    `  if (m.held && ${lit(slowPer(s))} > 0) {`,
    `    const w = Number(m.held.vars.${wv}); const wt = Number.isFinite(w) ? w : ${lit(num(s.defaultWeight, 1, 0, 10000))};`,
    `    self.vars.${wv}Carried = wt;`,
    `    const k = Math.max(${lit(slowest(s))}, 1 - wt * ${lit(slowPer(s))} / 100);`,
    '    m.scaled = { h: self.hspeed, v: self.vspeed, sh: self.hspeed * k, sv: side ? self.vspeed : self.vspeed * k };',
    '    self.hspeed = m.scaled.sh;',
    '    if (!side) self.vspeed = m.scaled.sv;',
    `  } else self.vars.${wv}Carried = m.held ? self.vars.${wv}Carried : 0;`,
    '}',
  );
}

const STEP_END_CODE = lines(
  '// 📦 Carry & throw: what it carries rides above its head; the speed the weight took is given back',
  'if (self.vars._ct) {',
  '  const m = self.vars._ct, o = m.held;',
  '  if (o && o.alive) {',
  '    o.x = self.cx - o.w / 2; o.y = self.y - o.h - 2;',
  '    o.hspeed = 0; o.vspeed = 0;',
  '  }',
  '  if (m.scaled) {',
  '    const sc = m.scaled;',
  '    if (self.hspeed === sc.sh) self.hspeed = sc.h;',
  '    if (self.vspeed === sc.sv) self.vspeed = sc.v;',
  '    m.scaled = null;',
  '  }',
  '}',
);

export const carryThrow: BehaviourDef = {
  id: 'carryThrow',
  icon: '📦',
  name: 'Carry & throw',
  group: '🏃 Moving',
  what: 'Pick up crates and barrels with a key: they ride over the hero’s head and slow it by their weight. Throw them (an arc in a side view) or set them down; thrown things can hurt what they hit.',
  words: 'carry throw pick up pickup lift grab hold toss drop heavy weight carryable crate barrel box pot lob hurl thrown projectile object pickable',
  help: [
    'Put it BELOW 🦘 Platformer character or 🕹 Top-down movement on the hero. Give a crate (or anything) a variable called carryable set to 1 (or the tag carryable): the key picks up the nearest one within reach.',
    '📦 It rides above the hero’s head. Its variable weight slows the hero (8% a point, never under 30% of its speed; you can change both). Press again to throw it (or set the again-key to put it down), the throw key to throw, the drop key to set it down gently.',
    '🤾 A throw goes the way the hero faces: in a side view up and forward in an arc under gravity, top-down along the ground until it skids to a stop. It lands on what is solid.',
    '💥 Hurts: name what a throw can hit; the thing it hits is sent your message (hurt to start; use damage for ❤️ Health) with self.vars.damage set. “Breaks on a hit” destroys the thrown thing.',
    'It sends this copy 📨 picked up, thrown, dropped and hit something. self.vars.carrying is true while it holds something; self.vars.carried is the thing; self.vars.hit is who was hit.',
  ],
  settings: [
    { key: 'what', label: 'Can carry', kind: 'object', default: '', blank: 'anything marked carryable' },
    { key: 'flag', label: 'Marked by the variable / tag', kind: 'text', default: 'carryable', hint: 'A variable above 0 (or on), or a tag of this name.' },
    { key: 'pickKey', label: 'Picks up with the key', kind: 'text', default: 'E', blank: 'none' },
    { key: 'pickAction', label: 'Picks up with the 🎮 action', kind: 'text', default: 'Carry', blank: 'none' },
    { key: 'again', label: 'Pressing it again', kind: 'choice', default: 'throw', options: [['throw', '🤾 throws it'], ['drop', '🫳 sets it down']] },
    { key: 'throwKey', label: 'Throws with the key', kind: 'text', default: 'F', blank: 'none' },
    { key: 'throwAction', label: 'Throws with the 🎮 action', kind: 'text', default: 'Throw', blank: 'none' },
    { key: 'dropKey', label: 'Sets down gently with the key', kind: 'text', default: 'Q', blank: 'none' },
    { key: 'reach', label: 'Near enough (px beyond its edge)', kind: 'number', default: 12, min: 0, max: 500 },
    { key: 'power', label: 'Throw speed (px a frame)', kind: 'number', default: 9, min: 1, max: 100 },
    { key: 'lift', label: 'Throw lift (px a frame, side view)', kind: 'number', default: 6, min: 0, max: 100 },
    { key: 'longest', label: 'Longest flight (s)', kind: 'number', default: 4, min: 0.2, max: 60, hint: 'In case there is no floor to land on.' },
    { key: 'slow', label: '⚖️ Its weight slows the hero', kind: 'bool', default: true },
    { key: 'weightVar', label: 'Weight variable', kind: 'text', default: 'weight', shown: (s) => s.slow === undefined || bool(s.slow) },
    { key: 'defaultWeight', label: 'Weight when it has none', kind: 'number', default: 1, min: 0, max: 10000, shown: (s) => s.slow === undefined || bool(s.slow) },
    { key: 'slowPer', label: 'Slowed by (% per point of weight)', kind: 'number', default: 8, min: 0, max: 100, shown: (s) => s.slow === undefined || bool(s.slow) },
    { key: 'slowest', label: 'Never slower than (× its speed)', kind: 'number', default: 0.3, min: 0.05, max: 1, shown: (s) => s.slow === undefined || bool(s.slow) },
    { key: 'hits', label: '💥 A throw can hit', kind: 'object', default: '', blank: 'nothing' },
    { key: 'damage', label: 'Damage (self.vars.damage)', kind: 'number', default: 0, min: 0, max: 1000000, shown: (s) => !!text(s.hits) },
    { key: 'hitMessage', label: 'Message sent to what it hits', kind: 'text', default: 'hurt', blank: 'none', shown: (s) => !!text(s.hits), hint: 'hurt, or damage for a ❤️ Health node.' },
    { key: 'breaks', label: 'Breaks (is destroyed) on a hit', kind: 'bool', default: false, shown: (s) => !!text(s.hits) },
  ],
  summary: (s) => [
    `📦 ${pickKey(s) || pickAction(s) || '?'} picks up`,
    `${throwKey(s) || throwAction(s) || (againThrows(s) ? 'again' : '?')} throws`,
    slowPer(s) > 0 && `⚖️ −${lit(slowPer(s))}%/weight`,
    text(s.hits) && `💥 ${flat(text(s.hits))}`,
  ].filter(Boolean).join(' · '),
  warn: (s, obj) => {
    if (obj.gui) return '📌 It stays on the screen: this belongs on a character in the room.';
    if (!pickKey(s) && !pickAction(s)) return 'It never picks anything up: give it a key or a 🎮 action.';
    if (!throwKey(s) && !throwAction(s) && !againThrows(s) && !dropKey(s)) return 'It can never let go: give it a throw or drop key.';
    return null;
  },
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(STEP_END_CODE)]),
  ],
  optional: [
    { key: 'pickedUp', icon: '📦', label: 'When it picks something up', help: 'A grunt, a lift sound.', make: () => messageEvent('picked up', '📦 Carry & throw sends "picked up" to this copy. self.vars.carried is the thing.\nYour blocks go under this line.') },
    { key: 'thrown', icon: '🤾', label: 'When it throws', help: 'A whoosh, a throw pose.', make: () => messageEvent('thrown', '🤾 Carry & throw sends "thrown" to this copy.\nYour blocks go under this line.') },
    { key: 'dropped', icon: '🫳', label: 'When it sets something down', help: 'A soft thud.', make: () => messageEvent('dropped', '🫳 Carry & throw sends "dropped" to this copy.\nYour blocks go under this line.') },
    { key: 'hitSomething', icon: '💥', label: 'When a throw hits something', help: 'self.vars.hit is who was hit.', shown: (s) => !!text(s.hits), make: () => messageEvent('hit something', '💥 Carry & throw sends "hit something" to this copy. self.vars.hit is who was hit.\nYour blocks go under this line.') },
  ],
};
