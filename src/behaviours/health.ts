// behaviours/health.ts
// ------------------------------------------------------------
// ❤️ HEALTH & DAMAGE: hit points, hurt by what touches it and by 📨 messages, a moment it can't be hurt after a hit
// (it flashes), and what happens at 0.
//
// The events it makes (all of them Custom code, each one explained; the bar is two blocks you can restyle):
//   ✨ When created                      its hit points (hp) and its most (hpMax): its own variables; what it keeps
//   🚪 When a room starts                (↩️ comes back) where it comes back to
//   💥 When touching …                   one for each node that hurts it: a shot (used up as it hits) or a hazard
//   📨 When it gets "damage" / "attack"  hurt by the sender's own damage variable (1 if it has none)
//   📨 When it gets "heal"               healed by the sender's own heal variable (1), never past its most
//   🌇 Every frame, last                 hit points kept between 0 and the most; changes made by your own blocks told;
//                                        at 0 it's out (destroyed, back where it started, game over, or your choice);
//                                        it flashes while it can't be hurt
//   🖌 Draw (in the room)                 a small health bar over it (once it's hurt, or always)
//
// Why the end of the frame: hit points changed by anything -- its hits, your blocks, another behaviour -- are
// checked once, after all of them, whatever order the events are in; so its flashing (its see-through-ness) has
// the final say too.
//
// What it keeps about a copy: its own variables hp and hpMax (named by its setting: health / healthMax…) and
// self.vars._health (whether it's out, till when it can't be hurt, what last hurt it, where it comes back to).
// It tells the copy what happens by 📨 messages: "hurt", "healed", "died", "came back".
// A shot 🔫 Auto-shooter fired never hurts who fired it (it marks its shots: their self.vars._shot).
// ------------------------------------------------------------
import { PARTICLE_CHOICES } from '../particles';
import type { BehaviourDef, SettingDef, Settings, SettingValue } from './types';
import { block, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

/**
 * A setting that lists nodes, each with a number after it ("Bullet 1, Spike 3"). `names` marks it so a node renamed
 * is renamed in it too (behaviours/index.ts renameNodeInBehaviours, once INTEGRATION.md's change is in).
 */
const nameList = (d: SettingDef & { names?: true }): SettingDef => d;

/** Its most hit points (and what it starts with). */
const mostOf = (s: Settings) => num(s.most, 5, 1, 1000000);
/** Seconds it can't be hurt after a hit (it flashes meanwhile). */
const safeOf = (s: Settings) => num(s.safe, 0.5, 0, 30);
/** Seconds it waits, out, before it comes back (↩️). */
const waitOf = (s: Settings) => num(s.wait, 2, 0, 120);
/** What happens at 0: 'destroy', 'respawn', 'over' or 'none'. */
const endOf = (s: Settings) => (['destroy', 'respawn', 'over', 'none'].includes(String(s.end)) ? String(s.end) : 'destroy');
/** Its burst's particles ('' none). */
const burstOf = (s: Settings) => {
  const b = text(s.burst);
  return PARTICLE_CHOICES.some(([id]) => id === b) ? b : '';
};
/** When the bar shows: 'hurt' (once it's hurt), 'always' or 'never'. */
/** 🤝 Hurt by its own team: 'takes' yes, 'never' no, '' the weapon's or the game's Friendly fire. */
const friendlyOf = (s: Settings) => (['takes', 'never'].includes(String(s.friendly)) ? String(s.friendly) : '');
const barOf = (s: Settings) => (['hurt', 'always', 'never'].includes(String(s.bar)) ? String(s.bar) : 'hurt');
/** How long a hit flashes when it can be hurt again at once (s). */
const FLASH_MIN = 0.25;
/** How long it can't be hurt after it comes back (at least; s). */
const BACK_SAFE = 1;

/** Its hit points' variable: a name code can use (blank: hp; "hit points" → hit_points). */
export function varOf(s: Settings): string {
  const n = text(s.name).replace(/[^\w$]/g, '_');
  return !n ? 'hp' : /^\d/.test(n) ? `_${n}` : n;
}
/** Its own settings, not variables of yours: a variable by one of these names would be confused with them. */
const NOT_A_VARIABLE = new Set(['x', 'y', 'w', 'h', 'cx', 'cy', 'vars', 'name', 'tag', 'id', 'obj', 'alive', 'visible', 'alpha', 'layer', 'speed', 'direction', 'hspeed', 'vspeed', 'gravity', 'angle', 'emoji', 'color', 'state', 'age', 'z', 'dragging', 'children']);

/** A node it's hurt by, and how much a hit takes. */
export interface Hurter { name: string; amount: number }
/** "Bullet 1, Spike 3" → Bullet 1, Spike 3 (no number: 1; "Big Rock 2", "Spike: 3", "Arrow x2"; a name once, the first). */
export function hurtList(v: SettingValue | undefined): Hurter[] {
  const out: Hurter[] = [];
  for (const part of text(v).split(',')) {
    const p = part.replace(/\s+/g, ' ').trim();
    if (!p) continue;
    // (a number at the end, after a space, a colon or an =: "Spike3" is a name)
    const m = /^(.+?)(?:\s*[:=]\s*|\s+[x×*]?\s*)(-?\d+(?:\.\d+)?)$/.exec(p);
    const name = (m ? m[1] : p).trim(), amount = m ? Math.max(0, Math.min(1000000, Number(m[2]))) : 1;
    if (name && !out.some((o) => o.name === name)) out.push({ name, amount });
  }
  return out;
}
/** The shots it's hit by, and the nodes that hurt it by touching (a name in both: a shot). */
const shotsOf = (s: Settings) => hurtList(s.shots);
const touchersOf = (s: Settings) => hurtList(s.touch).filter((t) => !shotsOf(s).some((x) => x.name === t.name));

// ------------------------------------------------------------
// The code
// ------------------------------------------------------------
/** Its hit points and its most, in code. */
const hpOf = (s: Settings) => `self.vars.${varOf(s)}`;
const maxOf = (s: Settings) => `self.vars.${varOf(s)}Max`;

/**
 * 🩹 A hit of `amount` (code: a number, or a name) -- `h` is self.vars._health, `other` what hurt it (or null). Its
 * hit points go down (never under 0), what hurt it is kept, it can't be hurt for a moment and flashes, and it's told.
 */
function hitLines(s: Settings, amount: string): string {
  const hp = hpOf(s), safe = safeOf(s);
  return lines(
    `${hp} = Math.max(0, (Number(${hp}) || 0) - ${amount});`,
    '// what hurt it, how much, and where from (for your "hurt" event: self.vars._health.by, .hit, .byX, .byY)',
    'h.by = other ? other.name : \'\';',
    `h.hit = ${amount};`,
    'h.byX = other ? other.cx : self.cx;',
    'h.byY = other ? other.cy : self.cy;',
    safe > 0 ? `// it can't be hurt for ${lit(safe)} s, and flashes meanwhile` : '// (it can be hurt again at once: it flashes a moment)',
    safe > 0 && `h.safeUntil = game.time + ${lit(safe)};`,
    `h.blinkUntil = game.time + ${lit(Math.max(safe, FLASH_MIN))};`,
    `h.last = ${hp};`,
    'game.send(\'hurt\', self);',
    '// (what your "hurt" event did to it is part of the hit)',
    `h.last = ${hp};`,
  );
}

function createCode(s: Settings): string {
  const v = varOf(s), hp = hpOf(s), max = maxOf(s), back = endOf(s) === 'respawn';
  return lines(
    `// ❤️ Health & damage: its hit points (${v}) and its most (${v}Max) -- its own variables, so your blocks and code`,
    `// can read and change them. It starts full -- or with its own ${v}, if it has one (its node's variable, or this copy's)`,
    `if (!(Number(${max}) > 0)) ${max} = ${lit(mostOf(s))};`,
    `if (typeof ${hp} !== 'number') ${hp} = ${max};`,
    `// what it keeps: whether it's out (at 0), till when it can't be hurt and flashes, what last hurt it${back ? ', where it comes back to' : ''}`,
    'self.vars._health = {',
    `  out: false, safeUntil: 0, blinkUntil: 0, alpha: null, last: ${hp}, started: false,`,
    '  by: \'\', hit: 0, byX: self.cx, byY: self.cy,',
    back && '  homeX: self.x, homeY: self.y, placed: false, waiting: false, backAt: 0, stillX: 0, stillY: 0, shown: true, riders: [],',
    '};',
    friendlyOf(s) && `// 🤝 its own team's shots, hazards and attacks ${friendlyOf(s) === 'takes' ? 'hurt it too' : 'never hurt it'} (whatever the weapon's or the game's Friendly fire)`,
    friendlyOf(s) && `self.vars._friendly = ${q(friendlyOf(s))};`,
  );
}

const roomStartCode = lines(
  '// ❤️ Health & damage: the room starts -- where it is now is where it comes back to (a copy placed in the room,',
  '// after its own "When created"; one carried in from another room, where it\'s put)',
  'if (self.vars._health) {',
  '  self.vars._health.homeX = self.x;',
  '  self.vars._health.homeY = self.y;',
  '  self.vars._health.placed = true;',
  '}',
);

/** 💥 Hit by a shot: it's used up, and (unless it can't be hurt now) it takes its amount. */
function shotCode(s: Settings, x: Hurter): string {
  return lines(
    `// ❤️ Health & damage: hit by a ${x.name} -- the shot is used up (destroyed), and it takes ${lit(x.amount)}`,
    '// (a shot never hurts who fired it: 🔫 Auto-shooter marks its shots; nor its own team without 🤝 friendly fire,',
    '// game.canHurt; nor anything while it\'s out, at 0)',
    'if (self.vars._health && other.alive) {',
    '  const h = self.vars._health;',
    '  if (!h.out && game.canHurt(other, self)) {',
    '    other.destroy();',
    '    if (game.time >= h.safeUntil) {',
    indent(hitLines(s, lit(x.amount)), '      '),
    '    }',
    '  }',
    '}',
  );
}

/** 🌵 Touching a hazard: hurt by its amount, again each time it can be hurt while it still touches. */
function touchCode(s: Settings, x: Hurter): string {
  return lines(
    `// ❤️ Health & damage: touching a ${x.name} -- it takes ${lit(x.amount)} (again each time it can be hurt, while it still touches;`,
    '// not one of its own team\'s without 🤝 friendly fire: game.canHurt)',
    'if (self.vars._health) {',
    '  const h = self.vars._health;',
    '  if (!h.out && game.time >= h.safeUntil && game.canHurt(other, self)) {',
    indent(hitLines(s, lit(x.amount)), '    '),
    '  }',
    '}',
  );
}

/** 📨 "damage" or "attack": hurt by the sender's own damage variable (1 if it has none). */
function messageHurtCode(s: Settings, message: string): string {
  return lines(
    `// ❤️ Health & damage: 📨 "${message}" -- hurt by the sender's own damage (its variable damage), or by 1 if it has none`,
    message === 'attack'
      ? '// (🗡 a behaviour that attacks sends "attack"; your own blocks: 📨 Send message "attack" to …)'
      : '// (another node sends it: 📨 Send message "damage" to …, or game.send(\'damage\', Player))',
    '// (never by a message it sent itself: a game.send to everything doesn\'t hurt its sender)',
    '// (nor by its own team without 🤝 friendly fire: game.canHurt)',
    'if (self.vars._health && other !== self && game.canHurt(other, self)) {',
    '  const h = self.vars._health;',
    '  const n = other && other.vars ? Number(other.vars.damage) : NaN;',
    '  const amount = Number.isFinite(n) && n >= 0 ? n : 1;',
    '  if (!h.out && game.time >= h.safeUntil && amount > 0) {',
    indent(hitLines(s, 'amount'), '    '),
    '  }',
    '}',
  );
}

/** 📨 "heal": healed by the sender's own heal variable (1 if it has none), never past its most. */
function healCode(s: Settings): string {
  const hp = hpOf(s), max = maxOf(s);
  return lines(
    '// ❤️ Health & damage: 📨 "heal" -- healed by the sender\'s own heal (its variable heal), or by 1, never past its most',
    '// (a medkit sends it: 📨 Send message "heal" to Player; not while it\'s out, at 0)',
    'if (self.vars._health) {',
    '  const h = self.vars._health;',
    '  const n = other && other.vars ? Number(other.vars.heal) : NaN;',
    '  const amount = Number.isFinite(n) && n >= 0 ? n : 1;',
    `  const now = Number(${hp}) || 0, most = Number(${max}) || 0;`,
    '  if (!h.out && amount > 0 && now < most) {',
    `    ${hp} = Math.min(most, now + amount);`,
    `    h.last = ${hp};`,
    '    game.send(\'healed\', self);',
    `    h.last = ${hp};`,
    '  }',
    '}',
  );
}

/** 🌇 The end of every frame: kept between 0 and its most, changes told, out at 0, coming back, flashing. */
function stepEndCode(s: Settings): string {
  const hp = hpOf(s), max = maxOf(s), end = endOf(s), burst = burstOf(s), safe = safeOf(s), wait = waitOf(s);
  const v = varOf(s);
  const burstLine = burst ? `self.burst(${q(burst)});` : '';
  const atZero = end === 'destroy'
    ? lines(burst ? `// 💥 destroyed, with a burst of ${burst}` : '// 💥 destroyed', burstLine, 'self.destroy();')
    : end === 'respawn'
      ? lines(
        `// ↩ out of play until it comes back in ${lit(wait)} s: ${burst ? 'a burst, ' : ''}hidden (with what rides on it), still,`,
        '// hits and heals don\'t count',
        burstLine,
        'h.shown = self.visible;',
        'h.riders = self.children.filter((c) => c.visible).map((c) => c.id);',
        'self.visible = false;',
        'for (const c of self.children) c.visible = false;',
        'self.hspeed = 0;',
        'self.vspeed = 0;',
        'h.stillX = self.x;',
        'h.stillY = self.y;',
        'h.waiting = true;',
        `h.backAt = game.time + ${lit(wait)};`,
      )
      : end === 'over'
        ? lines(burst ? `// 💀 game over, with a burst of ${burst}` : '// 💀 game over', burstLine, `game.gameOver(${q(text(s.over) || '💀 Game over')});`)
        : lines(
          '// 📨 nothing more: it stays as it is, out (hits and heals don\'t count) -- your "died" event decides.',
          `// Give it hit points again (${v} = ${v}Max) and it's back in`,
        );
  return lines(
    '// ❤️ Health & damage: at the end of every frame (after everything moved and touched)',
    'if (self.vars._health) {',
    '  const h = self.vars._health;',
    '  if (!h.started) {',
    '    // its first frame: how its own "When created" left it is how it starts (more than its most: that\'s its most)',
    '    h.started = true;',
    `    if (Number(${hp}) > Number(${max})) ${max} = Number(${hp});`,
    `    h.last = Number(${hp}) || 0;`,
    end === 'respawn' && indent(lines(
      '// (made while playing: where it is now is where it comes back to -- a copy placed in the room knows from its start)',
      'if (!h.placed) {',
      '  h.homeX = self.x;',
      '  h.homeY = self.y;',
      '}',
    ), '    '),
    '  }',
    '  // changed by your own blocks or code since its last hit or heal: told all the same',
    '  if (!h.out) {',
    `    const now = Number(${hp}) || 0;`,
    '    if (now < h.last) {',
    '      h.by = \'\';',
    '      h.hit = h.last - now;',
    '      h.byX = self.cx;',
    '      h.byY = self.cy;',
    safe > 0 && `      h.safeUntil = game.time + ${lit(safe)};`,
    `      h.blinkUntil = game.time + ${lit(Math.max(safe, FLASH_MIN))};`,
    '      h.last = now;',
    '      game.send(\'hurt\', self);',
    '    } else if (now > h.last) {',
    '      h.last = now;',
    '      game.send(\'healed\', self);',
    '    }',
    '  }',
    '  // never under 0, never over its most (not a number: 0)',
    '  {',
    `    let most = Number(${max});`,
    `    if (!(most > 0)) most = ${lit(mostOf(s))};`,
    `    let now = Number(${hp});`,
    '    if (!Number.isFinite(now)) now = 0;',
    `    ${hp} = Math.max(0, Math.min(most, now));`,
    `    ${max} = most;`,
    `    h.last = ${hp};`,
    '  }',
    '  // 💀 at 0 it\'s out',
    `  if (!h.out && ${hp} <= 0) {`,
    '    h.out = true;',
    '    game.send(\'died\', self);',
    `    if (Number(${hp}) > 0) {`,
    '      // (your "died" event gave it hit points again: it isn\'t out after all)',
    '      h.out = false;',
    `      h.last = Number(${hp});`,
    '    } else {',
    indent(atZero, '      '),
    '    }',
    '  }',
    end === 'respawn' && indent(lines(
      '// ↩ waiting to come back',
      'if (h.waiting) {',
      '  if (game.time > h.backAt) {',
      '    // back where it started: full, shown again (with what rode on it), and safe a moment (it flashes)',
      '    self.x = h.homeX;',
      '    self.y = h.homeY;',
      '    self.hspeed = 0;',
      '    self.vspeed = 0;',
      '    self.visible = h.shown;',
      '    for (const c of self.children) if (h.riders.includes(c.id)) c.visible = true;',
      `    ${hp} = ${max};`,
      `    h.last = ${hp};`,
      '    h.out = false;',
      '    h.waiting = false;',
      `    h.safeUntil = game.time + ${lit(Math.max(safe, BACK_SAFE))};`,
      '    h.blinkUntil = h.safeUntil;',
      '    game.send(\'came back\', self);',
      '  } else {',
      '    // still out: it stays where it went out, still',
      '    self.x = h.stillX;',
      '    self.y = h.stillY;',
      '    self.hspeed = 0;',
      '    self.vspeed = 0;',
      '  }',
      '}',
    ), '  '),
    (end === 'none' || end === 'over') && indent(lines(
      '// given hit points again by your blocks or code: back in',
      `if (h.out && ${hp} > 0) {`,
      '  h.out = false;',
      `  h.last = ${hp};`,
      '}',
    ), '  '),
    '  // ✨ flashing while it can\'t be hurt: see-through every other moment (its own see-through-ness kept)',
    '  if (!h.out && game.time < h.blinkUntil) {',
    '    if (h.alpha === null) h.alpha = self.alpha;',
    '    self.alpha = Math.floor(game.time * 16) % 2 ? h.alpha * 0.25 : h.alpha;',
    '  } else if (h.alpha !== null) {',
    '    self.alpha = h.alpha;',
    '    h.alpha = null;',
    '  }',
    '}',
  );
}

/** 🖌 The bar over it: a comment, "Only continue if …" and a 📊 Bar block (restyle it once it's turned into events). */
function barActions(s: Settings) {
  const hp = hpOf(s), max = maxOf(s), always = barOf(s) === 'always';
  return [
    code(`// ❤️ Health & damage: a small health bar over it -- green, red when low${always ? '' : ' (once it\'s hurt)'}, not while it's out.\n// (Turned into events, the 📊 Bar block under this is yours to restyle.)`),
    block('ifCode', { condition: always ? 'self.vars._health && !self.vars._health.out' : `self.vars._health && !self.vars._health.out && ${hp} < ${max}` }),
    block('drawMeter', {
      style: 'pill', value: hp, max, where: 'over', pin: 'tl', x: 0, y: 0, w: 'Math.max(28, Math.min(60, self.w))', h: 6,
      color: '#3ecf5a', back: '#1b1d22', low: '#e24b4a', lowAt: 34, border: 0, borderColor: '#ffffff', trail: 'yes',
      label: 'none', dir: '', gap: 70, ccw: 'cw', count: 5, icon: '',
    }),
  ];
}

const atZeroWords: Record<string, string> = { destroy: 'destroyed', respawn: 'comes back', over: 'game over', none: 'your “died” decides' };
/** (the "died" event's first line: what happens just after it) */
const diedWhen: Record<string, string> = {
  destroy: ', just before it\'s destroyed', respawn: ', just before it\'s hidden, to come back', over: ', just before game over',
  none: ': nothing else happens, so this event decides',
};

export const health: BehaviourDef = {
  id: 'health',
  icon: '❤️',
  name: 'Health & damage',
  group: '❤️ Health & fighting',
  what: 'Hit points, hurt by what hits or touches it (and by messages), safe a moment after a hit; at 0 it’s destroyed, comes back, or it’s game over.',
  words: 'health hp hit points damage hurt hit life lives heal healing die died death dead respawn come back invulnerable invincible iframes i-frames flash blink bullet shot spike lava enemy attack health bar game over armour armor',
  help: [
    'Its hit points are its own variable hp (blocks and code read and change it: hp, other.hp, {player.hp} in UI text), never more than hpMax, its most. It starts full — or with an hp of its own (its node’s variable, or a copy’s own starting value).',
    'Hit by shots: what hurts it and is used up as it hits — Bullet 1, Arrow 2 (how much each takes; no number, 1). Hurt by touching: what stays — Spike 3, Lava 1 — and hurts it again each time it can be hurt. A shot 🔫 Auto-shooter fired never hurts who fired it.',
    '📨 Messages hurt and heal it: another node’s 📨 Send message “damage” (or “attack”) to it takes that node’s own damage variable (1 if it has none); “heal” gives back its heal variable (1). Your own blocks that change hp count too.',
    'After a hit it can’t be hurt for a moment, and flashes. At 0 it’s out: destroyed (with a burst), back where it started after a wait (hidden meanwhile, then safe a moment), game over — or nothing, and your 📨 died event decides (give it hp again there and it isn’t out).',
    'A small bar over it shows its hp, green and red when low: once it’s hurt, always, or never. It sends this copy 📨 hurt, healed, died (and came back): add those events with one tap. In “hurt”, self.vars._health.by is what hurt it (a node’s name) and .hit how much.',
  ],
  settings: [
    { key: 'name', label: 'Hit points variable', kind: 'text', default: 'hp', blank: 'hp', hint: 'Blocks and code read and change it (hp, other.hp; {player.hp} in UI text). Its most is the same name with Max: hpMax.' },
    { key: 'most', label: 'Most hit points', kind: 'number', default: 5, min: 1, max: 1000000, hint: 'It starts full — unless it (or a copy) has an hp of its own.' },
    // (an empty list says it's empty: its example looked filled in, and an enemy given hp couldn't be shot -- found
    // playtesting)
    nameList({ key: 'shots', label: 'Hit by shots (used up as they hit)', kind: 'text', default: '', blank: 'nothing yet (e.g. Bullet 1, Arrow 2)', names: true, hint: 'Each node, and how much a hit takes (no number: 1).' }),
    nameList({ key: 'touch', label: 'Hurt by touching (they stay)', kind: 'text', default: '', blank: 'nothing yet (e.g. Spike 3, Lava 1)', names: true, hint: 'Hurt again each time it can be, while it still touches.' }),
    { key: 'safe', label: 'Can’t be hurt after a hit for (s)', kind: 'number', default: 0.5, min: 0, max: 30, hint: 'It flashes meanwhile. 0: every hit counts (a spike hurts every frame it’s touched).' },
    { key: 'end', label: 'At 0', kind: 'choice', default: 'destroy', options: [['destroy', '💥 it’s destroyed'], ['respawn', '↩️ it goes back where it started, after a wait'], ['over', '💀 game over'], ['none', '📨 nothing: your “died” event decides']] },
    { key: 'burst', label: 'With a burst of', kind: 'choice', default: 'explosion', shown: (s) => endOf(s) !== 'none', options: [['', '🚫 nothing'], ...PARTICLE_CHOICES] },
    { key: 'wait', label: 'Back after (s)', kind: 'number', default: 2, min: 0, max: 120, shown: (s) => endOf(s) === 'respawn', hint: 'Meanwhile it’s hidden and still, and hits don’t count. Back, it’s full and safe a moment.' },
    { key: 'over', label: 'Game over says', kind: 'text', default: '💀 Game over', blank: '💀 Game over', shown: (s) => endOf(s) === 'over' },
    { key: 'friendly', label: '🤝 Hurt by its own team', kind: 'choice', default: '', options: [['', '🎮 as the weapon or the game says (Friendly fire)'], ['takes', '🤝 yes: its team’s shots and attacks hurt it'], ['never', '🛡 never by its own team']], hint: 'Its team: its variable team (a lane fighter’s side). This wins over the weapon’s and the game’s Friendly fire.' },
    { key: 'bar', label: 'Health bar over it', kind: 'choice', default: 'hurt', options: [['hurt', '🩹 once it’s hurt'], ['always', '📊 always'], ['never', '🚫 never']] },
  ],
  summary: (s) => {
    const by = [...shotsOf(s), ...touchersOf(s)].map((x) => x.name);
    return [
      `${lit(mostOf(s))} ${varOf(s)}`,
      by.length ? `hurt by ${by.join(', ')}` : '',
      safeOf(s) > 0 ? `safe ${lit(safeOf(s))} s after a hit` : '',
      `at 0: ${atZeroWords[endOf(s)]}`,
    ].filter(Boolean).join(' · ');
  },
  warn: (s, obj) => {
    const v = varOf(s), named = text(s.name);
    if (NOT_A_VARIABLE.has(v)) return `“${v}” is one of its own settings, not a variable of yours: call its hit points something else (hp, health, lives…).`;
    if (named && named !== v) return `Its hit points’ variable is ${v} (a name code can use).`;
    const both = hurtList(s.touch).filter((t) => shotsOf(s).some((x) => x.name === t.name)).map((t) => t.name);
    if (both.length) return `${both.join(', ')} ${both.length > 1 ? 'are' : 'is'} in both lists: counted once, as a shot (used up as it hits).`;
    if (obj.gui) return '📌 It stays on the screen: touching things in the room is worked out where it is in the room, so it’s right only while the camera doesn’t move.';
    return null;
  },
  events: (s) => [
    event('create', [code(createCode(s))]),
    ...(endOf(s) === 'respawn' ? [event('roomStart', [code(roomStartCode)])] : []),
    ...shotsOf(s).map((x) => event('collision', [code(shotCode(s, x))], x.name)),
    ...touchersOf(s).map((x) => event('collision', [code(touchCode(s, x))], x.name)),
    event('message', [code(messageHurtCode(s, 'damage'))], 'damage'),
    event('message', [code(messageHurtCode(s, 'attack'))], 'attack'),
    event('message', [code(healCode(s))], 'heal'),
    event('stepEnd', [code(stepEndCode(s))]),
    ...(barOf(s) !== 'never' ? [event('draw', barActions(s))] : []),
  ],
  optional: [
    { key: 'hurt', icon: '🩹', label: 'When hurt', help: 'Each time it loses hit points (a hit, a message, your own blocks): a sound, a shake, knocked back from self.vars._health.byX / byY.', make: (s) => messageEvent('hurt', `❤️ Health & damage sends "hurt" to this copy each time it loses hit points (${varOf(s)} is what's left).\nself.vars._health.by is what hurt it (a node's name; '' for your own blocks), .hit how much, .byX / .byY where from.\nYour blocks go under this line.`) },
    { key: 'healed', icon: '💚', label: 'When healed', help: 'Each time it gets hit points back (a 📨 heal, your own blocks): a sound, sparkles.', make: (s) => messageEvent('healed', `❤️ Health & damage sends "healed" to this copy each time it gets hit points back (${varOf(s)} is what it has now).\nYour blocks go under this line.`) },
    { key: 'died', icon: '💀', label: 'When it dies (at 0)', help: 'At 0, just before what happens then: score, a sound, drop loot — or give it hit points again, and it isn’t out.', make: (s) => messageEvent('died', `❤️ Health & damage sends "died" to this copy as its ${varOf(s)} runs out${diedWhen[endOf(s)]}.\nGive it hit points again here (${varOf(s)} = ${varOf(s)}Max) and it isn't out. Your blocks go under this line.`) },
    { key: 'back', icon: '↩️', label: 'When it comes back', help: 'Back where it started after a wait, full again: a sound, a message, take a life (game.lives -= 1).', shown: (s) => endOf(s) === 'respawn', make: () => messageEvent('came back', '❤️ Health & damage sends "came back" to this copy when it\'s back where it started, full again.\nYour blocks go under this line.') },
  ],
};
