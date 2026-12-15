// behaviours/breakable.ts
// ------------------------------------------------------------
// 🧱 BREAKABLE: a crate, pot, wall or rock that breaks after taking N hits. Each hit cracks it (a flash and a small
// shake); at 0 it breaks: bits fly out, loot can drop, and it is destroyed -- or it hides and comes back after a while.
//
// What counts as a hit:
//   📨 "damage" / "attack"   by the sender's own damage variable (1 if it has none), as ❤️ Health & damage takes it:
//                            a strong hit (damage 3) takes 3 off its hits, so it breaks sooner
//   🤝 touching              the nodes or tags named in "Broken by touching" (one hit each time one starts touching it)
//   💨 speed                 "Breaks when something hits it at (px/frame)": with a touching list, those nodes count only
//                            when moving at least that fast; with none, the hero does -- and it takes a hit itself when
//                            it was moving that fast and is stopped (a crate that falls and lands)
//
// The events it makes (all Custom code):
//   ✨ When created        its hits left (self.vars.hitsLeft) and what it keeps (self.vars._brk)
//   📨 When it gets "damage" / "attack"   a hit
//   🌇 Every frame, last   the shake (and putting it back), touching, speed, coming back after the respawn time
// It tells this copy 📨 "cracked" (hit, still standing), "broke" and "died" (so 🎒 Loot drop "when its Health runs out"
// reacts too; with "when it's destroyed" it drops as it is destroyed) and "rebuilt" (came back). It needs no other
// behaviour. Debris is a little burst of its own emoji (sparks when it is a picture or a shape).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

const hitsOf = (s: Settings) => Math.max(1, num(s.hits, 1, 1, 1000));
const debrisOf = (s: Settings) => Math.round(num(s.debris, 3, 0, 8));
const respawnOf = (s: Settings) => num(s.respawn, 0, 0, 3600);
const speedOf = (s: Settings) => num(s.breakSpeed, 0, 0, 1000);
const tagOf = (s: Settings) => text(s.touchTag);
/** How long a hit shakes it (s) and how far (px). GAME TUNING. */
const SHAKE = { time: 0.2, px: 3 };
/** How long a hit's flash lasts (s). GAME TUNING. */
const FLASH = 0.15;

/** (code) `hit(amount)`: takes that many off its hits; cracks it, or breaks it at 0. Needs `b` (self.vars._brk). */
function hitFn(s: Settings): string {
  const n = debrisOf(s), back = respawnOf(s);
  return lines(
    '// 🔨 a hit of `amount`: its hits go down (never under 0); flash, a small shake, 📨 "cracked" -- or at 0 it breaks',
    'const hit = (amount) => {',
    '  if (b.out || !(amount > 0)) return;',
    '  b.left = Math.max(0, b.left - amount);',
    '  self.vars.hitsLeft = b.left;',
    `  self.flash(${lit(FLASH)});`,
    `  b.shakeUntil = game.time + ${lit(SHAKE.time)};`,
    '  if (b.left > 0) { game.send(\'cracked\', self); return; }',
    '  // 💥 it breaks: it is out (nothing hits it more), told, bits fly, loot can drop (📨 "broke" and "died")',
    '  b.out = true;',
    '  game.send(\'broke\', self);',
    '  game.send(\'died\', self);',
    n > 0 && `  game.burst(self.emoji || 'sparks', self.cx, self.cy, ${lit(n)}, self.emoji ? undefined : self.color);`,
    back > 0
      ? lines(
        `  // ↩ it comes back in ${lit(back)} s, whole: hidden till then`,
        '  self.x -= b.jit; b.jit = 0;',
        '  self.visible = false;',
        '  self.hspeed = 0; self.vspeed = 0;',
        `  b.backAt = game.time + ${lit(back)};`,
      )
      : '  self.destroy();',
    '};',
  );
}

function createCode(s: Settings): string {
  return lines(
    `// 🧱 Breakable: ${lit(hitsOf(s))} hit${hitsOf(s) === 1 ? '' : 's'} to break it. Its hits left are self.vars.hitsLeft (your blocks can read it)`,
    '{',
    `  self.vars.hitsLeft = ${lit(hitsOf(s))};`,
    `  self.vars._brk = { left: ${lit(hitsOf(s))}, out: false, shakeUntil: 0, jit: 0, backAt: 0, prev: 0, in: {}, sp: {} };`,
    '}',
  );
}

function messageCode(s: Settings, message: string): string {
  return lines(
    `// 🧱 Breakable: 📨 "${message}" -- a hit of the sender's own damage (its variable damage), or 1 if it has none`,
    '// (not from itself; not from its own team: game.canHurt)',
    '{',
    '  const b = self.vars._brk;',
    '  if (b && other && other !== self && (!game.canHurt || game.canHurt(other, self))) {',
    indent(hitFn(s), '    '),
    '    const n = other.vars ? Number(other.vars.damage) : NaN;',
    '    hit(Number.isFinite(n) && n >= 0 ? n : 1);',
    '  }',
    '}',
  );
}

function stepCode(s: Settings): string {
  const speed = speedOf(s), tag = tagOf(s), touch = !!tag || speed > 0, back = respawnOf(s);
  return lines(
    '// 🧱 Breakable: at the end of every frame -- the shake put back, touching and speed, and coming back',
    '{',
    '  const b = self.vars._brk;',
    '  if (b) {',
    indent(hitFn(s), '    '),
    '    // 📳 last frame\'s shake is taken off (wherever it is now); while it shakes, a new small jitter goes on',
    '    self.x -= b.jit; b.jit = 0;',
    `    if (!b.out && game.time < b.shakeUntil) { b.jit = (Math.random() * 2 - 1) * ${lit(SHAKE.px)}; self.x += b.jit; }`,
    '    const spd = Math.hypot(self.hspeed, self.vspeed);',
    back > 0 && lines(
      '    if (b.out) {',
      '      // ↩ the respawn time is up: whole again, shown',
      '      if (game.time >= b.backAt) {',
      `        b.out = false; b.left = ${lit(hitsOf(s))}; self.vars.hitsLeft = b.left; b.in = {}; b.sp = {};`,
      '        self.visible = true;',
      '        game.send(\'rebuilt\', self);',
      '      }',
      '    } else',
    ),
    '    if (!self.dragging) {',
    speed > 0 && lines(
      `      // 💨 it was moving at least ${lit(speed)} px/frame and was stopped (a crate that falls and lands): a hit`,
      `      if (b.prev >= ${lit(speed)} && spd < b.prev * 0.5) hit(1);`,
    ),
    touch && lines(
      tag
        ? `      // 🤝 ${tag}: each one that starts touching it is a hit${speed > 0 ? `, if it is moving at least ${lit(speed)} px/frame (this frame or the last)` : ''}`
        : `      // 🤝 the hero: starts touching it moving at least ${lit(speed)} px/frame (this frame or the last): a hit`,
      `      const who = ${tag ? `game.all(${q(tag)})` : '(game.controlled ? [game.controlled] : [])'};`,
      '      const now = {}, sp = {};',
      '      for (const o of who) {',
      '        if (o === self || !o.alive) continue;',
      '        const v = Math.hypot(o.hspeed, o.vspeed);',
      '        sp[o.id] = v;',
      '        if (!o.visible || !self.touches(o) || (game.canHurt && !game.canHurt(o, self))) continue;',
      '        now[o.id] = true;',
      '        if (b.in[o.id]) continue;',
      speed > 0 && `        if (Math.max(v, b.sp[o.id] || 0) < ${lit(speed)}) continue;`,
      '        hit(1);',
      '      }',
      '      b.in = now; b.sp = sp;',
    ),
    '    }',
    '    b.prev = spd;',
    '  }',
    '}',
  );
}

export const breakable: BehaviourDef = {
  id: 'breakable',
  icon: '🧱',
  name: 'Breakable (crate, pot, wall)',
  group: '❤️ Health & fighting',
  what: 'A crate, pot, wall or rock that breaks after a few hits: it flashes and shakes each hit, then breaks into bits (and can drop loot), or comes back after a while.',
  words: 'breakable destructible smashable crate pot vase barrel box wall rock break smash shatter crack hits hit debris bits loot respawn rebuild fragile',
  help: [
    'It breaks after “Hits to break” hits. A hit is a 📨 “damage” or “attack” message (like ❤️ Health & damage: the sender’s own variable damage is how much it takes off, 1 if it has none, so a strong hit breaks it sooner), touching one of the nodes or tags you name, or something moving fast.',
    '“Broken by touching” lists nodes or tags (Boulder, Axe): each one that starts touching it is one hit. With a speed as well, they count only while moving at least that fast.',
    '“Breaks when hit at” (px per frame, 0 off): with nothing named, the hero hitting it that fast counts. And it takes a hit itself when it was moving that fast and is stopped suddenly: a crate that falls and lands.',
    'Each hit flashes it and shakes it a little (it is put back where it was). Its hits left are in its variable hitsLeft.',
    'At 0 it tells itself 📨 “broke” (and “died”, so 🎒 Loot drop set to “when its ❤️ Health runs out” drops its loot, and “when it’s destroyed” works too), throws a few bits of its own emoji, and is destroyed. “Comes back after” (seconds): it hides instead and returns whole (then Loot drop “when it’s destroyed” never fires: use “when its Health runs out”). With ❤️ Health on the same node, every damage counts for both.',
    'It needs no other behaviour. It tells this copy 📨 cracked, broke, died and rebuilt.',
  ],
  settings: [
    { key: 'hits', label: 'Hits to break', kind: 'number', default: 1, min: 1, max: 1000 },
    { key: 'touchTag', label: 'Broken by touching (nodes or tags)', kind: 'object', default: '', blank: 'nothing', hint: 'Node names or tags, “Boulder, Axe”. Each one that starts touching it is a hit.' },
    { key: 'breakSpeed', label: 'Breaks when hit at (px/frame)', kind: 'number', default: 0, min: 0, max: 1000, hint: '0: off. Something moving at least this fast against it is a hit; it is one too when it lands that fast.' },
    { key: 'debris', label: 'Debris bits', kind: 'number', default: 3, min: 0, max: 8, hint: 'Little bits of its own emoji (sparks if it has none) when it breaks. 0: none.' },
    { key: 'respawn', label: 'Comes back after (s)', kind: 'number', default: 0, min: 0, max: 3600, hint: '0: never, it is destroyed.' },
  ],
  summary: (s) => [
    `${lit(hitsOf(s))} hit${hitsOf(s) === 1 ? '' : 's'} to break`,
    tagOf(s) ? `broken by ${tagOf(s)}` : '',
    speedOf(s) > 0 ? `breaks at ${lit(speedOf(s))} px/frame` : '',
    debrisOf(s) > 0 ? `${debrisOf(s)} bits` : '',
    respawnOf(s) > 0 ? `back after ${lit(respawnOf(s))} s` : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) => tagOf(s).split(',').map((n) => n.trim()).includes(obj.name) ? `It is broken by other ${obj.name}s touching it: they break each other.` : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('message', [code(messageCode(s, 'damage'))], 'damage'),
    event('message', [code(messageCode(s, 'attack'))], 'attack'),
    event('stepEnd', [code(stepCode(s))]),
  ],
  optional: [
    { key: 'cracked', icon: '🧱', label: 'When it cracks', help: 'Each hit that does not break it yet: a sound, a bigger shake.', make: () => messageEvent('cracked', '🧱 Breakable sends "cracked" to this copy each hit that leaves it standing (self.vars.hitsLeft is what is left).\nYour blocks go under this line.') },
    { key: 'broke', icon: '💥', label: 'When it breaks', help: 'It broke: score, a sound, drop things.', make: () => messageEvent('broke', '🧱 Breakable sends "broke" to this copy as it breaks (then "died"; then it is destroyed or hides).\nYour blocks go under this line.') },
    { key: 'rebuilt', icon: '🔁', label: 'When it comes back', help: 'Whole again after its respawn time.', shown: (s) => respawnOf(s) > 0, make: () => messageEvent('rebuilt', '🧱 Breakable sends "rebuilt" to this copy when it is back, whole.\nYour blocks go under this line.') },
  ],
};
