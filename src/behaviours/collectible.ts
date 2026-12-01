// behaviours/collectible.ts
// ------------------------------------------------------------
// 💰 COLLECTIBLE: a coin, a gem, a power-up -- picked up when one of who picks it up touches it.
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created                       what it keeps (self.vars._collect)
//   🔁 Every frame                        (only with a magnet or coming back) where it started; ⏳ away: back after
//                                         its time, popping in; 🧲 near who picks it up: it drifts to them
//   🌇 Every frame, last                  does one of who picks it up touch it? Collected: what it gives, a sound, a
//                                         burst, 📨 "collected", then gone -- or away until it comes back
//   📨 When it gets message "in a bag"    (🎒 goes in a bag only) a 🎒 Inventory put it in its bag: collected so
//
// WHO PICKS IT UP: any copy of the nodes named, or -- blank -- the one the player controls (game.controlled: a node
// ticked 🎮 Playable). Not while it's hidden, away, or held by a finger (✋ Draggable: let go on them to give it).
// It's checked at the end of the frame, after everything has moved.
//
// 🎒 GOES IN A BAG works with 🎒 Inventory (inventory.ts) on who picks it up. One of them touches it and has a bag
// (self.vars._bag): it sends them 📨 "put in bag"; the Inventory puts it in if there's room and sends it back 📨 "in a
// bag" (other: the Inventory), and it's collected -- a sound, a burst, "collected", gone or away. No room (or no bag):
// it stays where it is. An Inventory that names it in "Also picks up" takes it the same way, whoever its "Picked up by"
// names. What it reads of a bag: _bag.list and _bag.cap (is there room?), _bag.left (did they drop it a moment ago?).
// What a bag reads of it: _collect.bag (set to go in a bag) and _collect.away.
//
// What it keeps about a copy: self.vars._collect = { bag, home (where it started: it comes back there), w, h (its
// size then), away (seconds it's still away), by (who picked it up, while "collected" runs) }.
// It tells the copy 📨 "collected" and "came back".
// ------------------------------------------------------------
import { PARTICLE_CHOICES } from '../particles';
import type { BehaviourDef, Settings } from './types';
import { code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

/** What picking it up does, by the "Picked up, it" choice. */
const GIVES = ['score', 'var', 'own', 'health', 'lives', 'bag', 'none'] as const;
type Gives = (typeof GIVES)[number];
const givesOf = (s: Settings): Gives => (GIVES as readonly string[]).includes(String(s.gives)) ? (String(s.gives) as Gives) : 'score';
/** It adds a number (so "How much" is shown). */
const adds = (s: Settings) => ['score', 'var', 'own', 'health', 'lives'].includes(givesOf(s));
/** It adds to something with a name (so "Its name" is shown). */
const named = (s: Settings) => givesOf(s) === 'var' || givesOf(s) === 'own';
const amountOf = (s: Settings) => num(s.amount, 1, -99999, 99999);
const magnetOf = (s: Settings) => num(s.magnet, 0, 0, 2000);
const respawnOf = (s: Settings) => num(s.respawn, 0, 0, 3600);
/** "Player, , Ant " → ['Player', 'Ant']. */
const namesIn = (v: Settings[string] | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
/** The particle looks it can burst into (the Burst block's own). */
const BURSTS = PARTICLE_CHOICES.map(([id]) => id);
const burstOf = (s: Settings) => (s.burst === 'none' || s.burst === 'self' || BURSTS.includes(String(s.burst)) ? String(s.burst) : 'sparks');
/** Its made ding (game.beep: no sound file needed). GAME TUNING, by ear: a coin's high note, short. */
const DING = { pitch: 1320, length: 0.12 };
/** "+5", "-2". */
const plus = (n: number) => (n < 0 ? lit(n) : `+${lit(n)}`);
/** Words put in a // comment, on one line (a line break -- \u2028 too -- would end the comment). */
const flat = (t: string) => t.replace(/[\r\n\u2028\u2029]+/g, ' ');

/** Who picks it up, as code: `pickers`, a list (it may hold a null: nobody controlled). */
function pickersCode(s: Settings): string {
  const by = namesIn(s.by);
  return by.length
    ? lines(`// who picks it up: any ${flat(by.join(' or '))}`, `const pickers = game.all(${q(by.join(', '))});`)
    : lines('// who picks it up: the one the player controls (a node ticked 🎮 Playable)', 'const pickers = [game.controlled];');
}

/** Where it started, and its size then (once): it comes back as it started. `k` is its _collect. */
const HOME = lines(
  '// where it started, once all its "When created" events have run, and its size then: it comes back as it started',
  'if (!k.home) {',
  '  k.home = { x: self.cx, y: self.cy };',
  '  k.w = self.w;',
  '  k.h = self.h;',
  '}',
);

/**
 * Collected by `who` (code: c, or other): what it gives, its sound, its burst, 📨 "collected", then gone -- or away
 * until it comes back. `k` is its _collect.
 */
function collectCode(s: Settings, who: string): string {
  const g = givesOf(s), n = amountOf(s), name = text(s.name), sound = text(s.soundName), burst = burstOf(s), back = respawnOf(s);
  const add: string[] =
    g === 'score' ? [`// 🏆 ${plus(n)} to the score`, `game.score += ${lit(n)};`]
      : g === 'health' ? [`// 🩹 ${plus(n)} health (kept between 0 and the most: Game tab › Health)`, `game.health += ${lit(n)};`]
        : g === 'lives' ? [`// ❤️ ${plus(n)} ${Math.abs(n) === 1 ? 'life' : 'lives'}`, `game.lives += ${lit(n)};`]
          : g === 'var' ? (name
            ? [`// 💰 ${plus(n)} ${flat(name)}: a currency (Game tab › 💰 Currencies) is kept under its most; a game variable is made if there's none`, `game.earn(${q(name)}, ${lit(n)});`]
            : ['// 💰 (no currency or variable named: it adds to nothing)'])
            : g === 'own' ? (name
              ? [`// 🧍 ${plus(n)} to their own ${flat(name)}`, `${who}.vars[${q(name)}] = (Number(${who}.vars[${q(name)}]) || 0) + ${lit(n)};`]
              : ['// 🧍 (no variable named: it adds to nothing)'])
              : [];
  const ding: string[] =
    s.sound === 'none' ? []
      : s.sound === 'mine' ? (sound ? ['// 🔊 its sound', `game.playSound(${q(sound)});`] : ['// 🔊 (no sound picked)'])
        : ['// 🔔 a ding (made: no sound file)', `game.beep(${DING.pitch}, ${DING.length});`];
  const bits: string[] =
    burst === 'none' ? []
      : burst === 'self' ? ['// ✨ a burst of bits of itself (its emoji; sparks for anything else)', "game.burst(self.emoji || 'sparks', self.cx, self.cy);"]
        : [`// ✨ a burst of ${burst}`, `game.burst(${q(burst)}, self.cx, self.cy);`];
  return lines(
    ...add,
    ...ding,
    ...bits,
    '// 📨 "collected": your event, if it has one (who picked it up is self.vars._collect.by while it runs)',
    `k.by = ${who};`,
    "game.send('collected', self);",
    'k.by = null;',
    back > 0
      ? lines(
        'if (self.alive) {',
        indent(HOME),
        `  // ⏳ away for ${lit(back)} s: hidden, and no size (so nothing touches it), its middle where it was`,
        '  // (and a glide of its size stopped, so it stays 0)',
        `  k.away = ${lit(back)};`,
        '  self.x = self.cx;',
        '  self.y = self.cy;',
        '  self.w = 0;',
        '  self.h = 0;',
        '  self.glideTo({ w: 0, h: 0 }, 0.001);',
        '  self.visible = false;',
        '}',
      )
      : lines('// gone (its "When destroyed" events run at the end of the frame)', 'self.destroy();'),
  );
}

/** ✨ What it keeps. */
function createCode(s: Settings): string {
  return lines(
    '// 💰 Collectible: what it keeps -- whether it goes in a bag (a 🎒 Inventory reads it), where it started and its size',
    '// then (set at its first frame), how long it\'s still away, and who picked it up (while "collected" runs)',
    `self.vars._collect = { bag: ${givesOf(s) === 'bag'}, home: null, w: 0, h: 0, away: 0, by: null };`,
  );
}

/** 🔁 Every frame: where it started; away, back after its time; the magnet. */
function stepCode(s: Settings): string {
  const back = respawnOf(s), reach = magnetOf(s), bag = givesOf(s) === 'bag';
  const magnet = lines(
    `// 🧲 the magnet: within ${lit(reach)} px of who picks it up, it drifts to the nearest -- faster as it gets nearer`,
    pickersCode(s),
    `let best = null, bestD = ${lit(reach)};`,
    'for (const c of pickers) {',
    '  if (!c || c === self || !c.alive) continue;',
    bag && indent(lines(
      '// (they need a 🎒 bag with room -- and not to have dropped it a moment ago)',
      'const b = c.vars._bag;',
      'if (!b || game.listOf(b.list, c).length >= b.cap || (b.left && b.left[self.tag] > game.time)) continue;',
    )),
    '  const d = Math.hypot(c.cx - self.cx, c.cy - self.cy);',
    '  if (d < bestD) {',
    '    best = c;',
    '    bestD = d;',
    '  }',
    '}',
    `// (2 px a frame at the edge of its reach, up to 12 right by them)`,
    `if (best) self.moveToward(best.cx, best.cy, (2 + 10 * (1 - bestD / ${lit(reach)})) * game.dt * 60);`,
  );
  return lines(
    '// 💰 Collectible: every frame',
    'if (self.vars._collect) {',
    '  const k = self.vars._collect;',
    back > 0 && indent(lines(
      HOME,
      'if (k.away > 0) {',
      '  // ⏳ away: it comes back after its time -- where it started, popping in',
      '  k.away -= game.dt;',
      '  if (k.away <= 0) {',
      '    k.away = 0;',
      '    self.x = k.home.x;',
      '    self.y = k.home.y;',
      '    self.w = 0;',
      '    self.h = 0;',
      '    self.visible = true;',
      "    self.glideTo({ w: k.w, h: k.h }, 0.25, 'back');",
      "    game.send('came back', self);",
      '  }',
      reach > 0 ? '} else if (self.visible && !self.dragging) {' : '}',
    )),
    reach > 0 && back <= 0 && '  if (!k.away && self.visible && !self.dragging) {',
    reach > 0 && indent(magnet, '    '),
    reach > 0 && '  }',
    '}',
  );
}

/** 🌇 The end of every frame: does one of who picks it up touch it? */
function pickupCode(s: Settings): string {
  const bag = givesOf(s) === 'bag';
  return lines(
    '// 💰 Collectible: picked up? -- one of who picks it up touches it (not while it\'s away, hidden, or held by a finger)',
    'if (self.vars._collect && !self.vars._collect.away && self.visible && !self.dragging) {',
    '  const k = self.vars._collect;',
    indent(pickersCode(s)),
    '  for (const c of pickers) {',
    '    if (!c || c === self || !c.alive || !self.touches(c)) continue;',
    bag
      ? indent(lines(
        '// 🎒 into their bag: their 🎒 Inventory puts it in if there\'s room, and tells it so ("in a bag": collected)',
        '// (no bag: they can\'t take it; no room: it stays here)',
        'if (!c.vars._bag) continue;',
        "game.send('put in bag', c);",
        'if (!self.alive || k.away) break;',
      ), '    ')
      : indent(lines(collectCode(s, 'c'), 'break;'), '    '),
    '  }',
    '}',
  );
}

/** 📨 "in a bag": a 🎒 Inventory (other) put it in its bag. */
function inBagCode(s: Settings): string {
  return lines(
    '// 💰 Collectible: 📨 "in a bag" -- a 🎒 Inventory (other) has put it in its bag: it\'s collected',
    'if (self.vars._collect && !self.vars._collect.away) {',
    '  const k = self.vars._collect;',
    indent(collectCode(s, 'other')),
    '}',
  );
}

export const collectible: BehaviourDef = {
  id: 'collectible',
  icon: '💰',
  name: 'Collectible',
  group: '🎒 Items',
  what: 'A coin, a gem, a power-up: picked up when who you choose touches it.',
  words: 'collect collectible coin coins gem gems jewel pick up pickup power up powerup item loot treasure star score points currency gold money magnet respawn come back ding bag inventory',
  help: [
    'A coin, a gem, a power-up: it’s picked up when one of who picks it up touches it — any copy of the nodes you name, or (left blank) the one the player controls (a node ticked 🎮 Playable).',
    'Picked up, it adds to the score, to a 💰 currency (Game tab › 💰 Currencies: kept under its most) or a game variable, to a variable of who picked it up, to health or lives — or it goes in their 🎒 bag (🎒 Inventory on them), or it just rings your “collected” event.',
    'Then a 🔔 ding (or a sound of yours) and a ✨ burst, and it’s gone — or, set to come back, it’s away for some seconds (hidden, nothing touches it) and pops back in where it started.',
    '🧲 Magnet: near enough to who picks it up, it drifts to them, faster as it gets nearer.',
    'It sends this copy 📨 collected (who picked it up: self.vars._collect.by) and came back: add those events with one tap. It isn’t picked up while it’s hidden or held by a finger — with ✋ Draggable, let go on them to give it.',
    'Works the same for emoji, pictures, sprite sheets and 3D models.',
  ],
  settings: [
    { key: 'by', label: 'Picked up by', kind: 'object', default: '', blank: '🎮 the one the player controls' },
    {
      key: 'gives', label: 'Picked up, it', kind: 'choice', default: 'score',
      options: [
        ['score', '🏆 adds to the score'],
        ['var', '💰 adds to a currency or game variable'],
        ['own', '🧍 adds to a variable of who picked it up'],
        ['health', '🩹 adds to health'],
        ['lives', '❤️ adds lives'],
        ['bag', '🎒 goes in their bag (🎒 Inventory)'],
        ['none', '✨ nothing more (your “collected” event decides)'],
      ],
      hint: '🎒 A bag: who picks it up needs 🎒 Inventory — with no room left, it stays where it is.',
    },
    { key: 'amount', label: 'How much', kind: 'number', default: 1, min: -99999, max: 99999, shown: adds, hint: 'Less than 0 takes some away (a currency never goes under 0).' },
    { key: 'name', label: 'Its name (the currency or variable)', kind: 'text', default: 'coins', shown: named, hint: 'A 💰 currency’s name (Game tab), or any variable’s: it’s made if there’s none.' },
    { key: 'sound', label: 'Sound', kind: 'choice', default: 'ding', options: [['ding', '🔔 a ding (made: no sound file needed)'], ['mine', '🔊 a sound of yours'], ['none', '🔇 none']] },
    { key: 'soundName', label: 'Which sound', kind: 'sound', default: '', blank: 'a sound’s name (Game tab › 🔊 Sounds)', shown: (s) => s.sound === 'mine' },
    { key: 'burst', label: 'Burst', kind: 'choice', default: 'sparks', options: [...PARTICLE_CHOICES, ['self', '🪙 bits of itself (its emoji)'], ['none', '🙈 none']] },
    { key: 'magnet', label: '🧲 Magnet: drifts to them from (px)', kind: 'number', default: 0, min: 0, max: 2000, hint: '0: no magnet. About 150 feels good for coins.' },
    { key: 'respawn', label: 'Comes back after (seconds)', kind: 'number', default: 0, min: 0, max: 3600, hint: '0: gone for good once it’s picked up.' },
  ],
  summary: (s) => {
    const g = givesOf(s), n = amountOf(s), name = text(s.name) || '…';
    const by = namesIn(s.by);
    return [
      g === 'score' ? `${plus(n)} score` : g === 'var' ? `${plus(n)} ${name}` : g === 'own' ? `${plus(n)} to their ${name}`
        : g === 'health' ? `${plus(n)} health` : g === 'lives' ? `${plus(n)} ${Math.abs(n) === 1 ? 'life' : 'lives'}` : g === 'bag' ? '🎒 into a bag' : 'your event',
      by.length ? `by ${by.join(', ')}` : 'by the player',
      magnetOf(s) > 0 ? `🧲 ${lit(magnetOf(s))} px` : '',
      respawnOf(s) > 0 ? `back after ${lit(respawnOf(s))} s` : '',
    ].filter(Boolean).join(' · ');
  },
  warn: (s, obj) =>
    obj.gui ? '📌 It stays on the screen: nothing in the room touches it there.'
      : named(s) && !text(s.name) ? 'Give the name of the currency or variable it adds to.'
        : s.sound === 'mine' && !text(s.soundName) ? 'Pick the sound it plays (or 🔔 a ding).'
          : givesOf(s) === 'none' && !obj.events.some((e) => !e.off && e.type === 'message' && e.param === 'collected')
            ? 'It adds nothing by itself: say what picking it up does in its “When collected” event (tap it below).'
            : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    ...(magnetOf(s) > 0 || respawnOf(s) > 0 ? [event('step', [code(stepCode(s))])] : []),
    event('stepEnd', [code(pickupCode(s))]),
    ...(givesOf(s) === 'bag' ? [event('message', [code(inBagCode(s))], 'in a bag')] : []),
  ],
  optional: [
    {
      key: 'collected', icon: '💰', label: 'When collected',
      help: 'The moment it’s picked up (after what it adds, before it goes): a message, a power-up’s effect. Who picked it up is self.vars._collect.by.',
      make: () => messageEvent('collected', '💰 Collectible sends "collected" to this copy the moment it’s picked up (after what it adds,\nbefore it goes). Who picked it up: self.vars._collect.by (e.g. Add 10 to hp of self.vars._collect.by).\nYour blocks go under this line.'),
    },
    {
      key: 'back', icon: '🔁', label: 'When it comes back', shown: (s) => respawnOf(s) > 0,
      help: 'Its time away is up: it pops back in where it started.',
      make: () => messageEvent('came back', '💰 Collectible sends "came back" to this copy when its time away is up and it pops back in\nwhere it started. Your blocks go under this line.'),
    },
  ],
};
