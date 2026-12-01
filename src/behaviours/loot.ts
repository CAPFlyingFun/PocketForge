// behaviours/loot.ts
// ------------------------------------------------------------
// 🎁 DROPS LOOT: when it's destroyed, defeated or opened, it drops nodes -- coins, gems, a heart, a key -- picked from
// a list with chances ("Coin 60, Gem 30, Heart 10": loot.ts) or a 🎲 random table, popping out round it.
//
// The same behaviour is a CHEST: dropping when it's tapped, touched or sent a message, needing (or not) a key from the
// opener's 🎒 bag, then staying opened (another emoji), going, or ready again after a while (a berry bush).
//
// What it drops is a node of yours like any other: give it 💰 Collectible and it's picked up (coins add to the score,
// a key goes in a 🎒 bag...).
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created                      what it keeps (self.vars._loot)
//   💀 When destroyed  | 📨 "died"        (dropping as it goes / as its ❤️ Health runs out) what it drops
//   🎯 When this is tapped | 🌇 Every frame, last (touched) | 📨 a message    (a chest) opened? the key; what it drops
//   🔁 Every frame                       (ready again after a while) its wait, then back as it was
//
// What it drops is made by game.dropLoot (runtime.ts): the picks, the scatter and the pop are the game's, the same as
// the 🎁 Drop loot block's.
//
// What it keeps about a copy: self.vars._loot = { opened, wait (seconds until it can be opened again), look (its emoji
// before it was opened), by (who opened it, while its events run), drops (the copies it made last), lockedAt }.
// It tells the copy 📨 "dropped loot", "locked" and "ready".
// ------------------------------------------------------------
import { PARTICLE_CHOICES } from '../particles';
import { chancesText, lootList } from '../loot';
import type { BehaviourDef, BehaviourHost, Settings } from './types';
import { code, event, flat, indent, lines, lit, messageEvent, num, q, text } from './make';

/** When it drops: as it goes, as its health runs out, or (a chest) opened. */
const WHEN = ['destroyed', 'died', 'tapped', 'touched', 'message'] as const;
type When = (typeof WHEN)[number];
const whenOf = (s: Settings): When => (WHEN as readonly string[]).includes(String(s.when)) ? (String(s.when) as When) : 'destroyed';
/** Opened like a chest (tapped, touched, sent a message): a key, what it is afterwards. */
const isChest = (s: Settings) => ['tapped', 'touched', 'message'].includes(whenOf(s));
const fromTable = (s: Settings) => s.from === 'table';
const AFTER = ['stays', 'gone', 'again'] as const;
type After = (typeof AFTER)[number];
const afterOf = (s: Settings): After => (AFTER as readonly string[]).includes(String(s.after)) ? (String(s.after) as After) : 'stays';
/** How many picks: least and most (most blank: exactly the least). GAME TUNING: up to 20. */
const leastOf = (s: Settings) => Math.round(num(s.count, 1, 0, 20));
const mostOf = (s: Settings) => Math.max(leastOf(s), Math.round(num(s.countMax, leastOf(s), 0, 20)));
const nothingOf = (s: Settings) => num(s.nothing, 0, 0, 100);
const scatterOf = (s: Settings) => num(s.scatter, 32, 0, 2000);
const againOf = (s: Settings) => num(s.again, 30, 0.1, 3600);
const messageOf = (s: Settings) => text(s.message) || 'open';
const keyOf = (s: Settings) => text(s.needs);
/** "Player, , Ant " → ['Player', 'Ant']. */
const namesIn = (v: Settings[string] | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
const BURSTS = PARTICLE_CHOICES.map(([id]) => id);
const burstOf = (s: Settings) => (s.burst === 'none' || BURSTS.includes(String(s.burst)) ? String(s.burst) : 'sparks');
/** Its made pop (game.beep: no sound file). GAME TUNING, by ear: a short bright note. */
const POP = { pitch: 880, length: 0.09 };

/** Where its loot is picked from, as words in code: a 🎲 table's name, or the list typed. */
const sourceOf = (s: Settings) => (fromTable(s) ? text(s.table) : text(s.list));
/** The list's chances, in words ("Coin 60% · Gem 30% · Heart 10%"); a table: its name. */
function sourceWords(s: Settings): string {
  if (fromTable(s)) return text(s.table) ? `🎲 ${text(s.table)}` : '🎲 (no table picked)';
  return chancesText(lootList(s.list)) || 'nothing';
}
/** "1", "1 to 3". */
const picksWords = (s: Settings) => (leastOf(s) === mostOf(s) ? `${leastOf(s)}` : `${leastOf(s)} to ${mostOf(s)}`);

/** What it drops (and its sound, its burst, 📨 "dropped loot"), round itself. `k` is its _loot. */
function dropCode(s: Settings, tell: boolean): string {
  const least = leastOf(s), most = mostOf(s), always = text(s.always), sound = text(s.soundName), burst = burstOf(s);
  const count = most > least ? `${lit(least)} + Math.floor(Math.random() * ${lit(most - least + 1)})` : lit(least);
  const opts = [`scatter: ${lit(scatterOf(s))}`, `nothing: ${lit(nothingOf(s))}`, always && `always: ${q(always)}`, `pop: ${s.pop !== false}`].filter(Boolean).join(', ');
  return lines(
    `// 🎁 what it drops: ${picksWords(s)} pick${mostOf(s) === 1 ? '' : 's'} from ${flat(sourceWords(s))}`,
    nothingOf(s) > 0 && `// (each pick: ${lit(nothingOf(s))}% of them nothing)`,
    always && `// and always ${flat(always)}`,
    `// -- each made at its middle and popping out up to ${lit(scatterOf(s))} px round it (game.dropLoot: the copies made)`,
    `k.drops = game.dropLoot(${q(sourceOf(s))}, self.cx, self.cy, ${count}, { ${opts} });`,
    s.sound === 'none' ? ''
      : s.sound === 'mine' ? (sound ? lines('// 🔊 its sound', `game.playSound(${q(sound)});`) : '// 🔊 (no sound picked)')
        : lines('// 🎵 a pop (made: no sound file)', `game.beep(${POP.pitch}, ${POP.length});`),
    burst !== 'none' && lines(`// ✨ a burst of ${burst}`, `game.burst(${q(burst)}, self.cx, self.cy);`),
    tell && lines('// 📨 "dropped loot": your event, if it has one (what it dropped: self.vars._loot.drops; who opened it: .by)', "game.send('dropped loot', self);"),
  );
}

/** Opened by `by` (a chest): the key, if it needs one; then what it drops, and what it is afterwards. `k` is its _loot. */
function openCode(s: Settings): string {
  const key = keyOf(s), after = afterOf(s), look = text(s.opened);
  const opened = lines(
    '// 🔓 opened',
    'k.opened = true;',
    'k.by = by;',
    after !== 'gone' && look && lines(`// its look, opened: ${flat(look)} (as it was, if it can be opened again)`, 'k.look = self.emoji;', `self.emoji = ${q(look)};`),
    dropCode(s, true),
    'k.by = null;',
    after === 'gone' ? lines('// 💨 gone (its "When destroyed" events run at the end of the frame)', 'self.destroy();')
      : after === 'again' ? lines(`// 🔁 it can be opened again in ${lit(againOf(s))} s`, `k.wait = ${lit(againOf(s))};`)
        : '// 📭 it stays, opened',
  );
  if (!key) return opened;
  return lines(
    `// 🔑 it needs a ${flat(key)} in their 🎒 bag (🎒 Inventory on who opens it)${s.keyKept === true ? ' -- kept' : ' -- used up'}`,
    'const b = by && by.vars ? by.vars._bag : null;',
    'const bag = b ? game.listOf(b.list, by) : [];',
    `const at = bag.indexOf(${q(key)});`,
    'if (at < 0) {',
    '  // 🔒 not without it: a message and 📨 "locked" (once as they come to it, not every frame they touch it)',
    '  const fresh = !(k.lockedAt > game.time - 0.25);',
    '  k.lockedAt = game.time;',
    '  if (fresh) {',
    `    game.message(${q(`🔒 It needs a ${key}`)}, 1.2);`,
    '    k.by = by;',
    "    game.send('locked', self);",
    '    k.by = null;',
    '  }',
    '} else {',
    s.keyKept === true ? '  // (the key stays in the bag)' : indent(lines('// (the key is used up)', 'bag.splice(at, 1);')),
    indent(opened),
    '}',
  );
}

/** ✨ What it keeps. */
const CREATE = lines(
  '// 🎁 Drops loot: what it keeps -- opened (a chest), seconds until it can be opened again, its look before it was',
  '// opened, who opened it (while its events run), the copies it dropped last',
  'self.vars._loot = { opened: false, wait: 0, look: self.emoji, by: null, drops: [], lockedAt: -1 };',
);

/** The event that drops it, by when. */
function triggerEvents(s: Settings) {
  const w = whenOf(s);
  const head = (what: string) => lines(`// 🎁 Drops loot: ${what}`, 'if (self.vars._loot) {', '  const k = self.vars._loot;');
  if (w === 'destroyed') return [event('destroyed', [code(lines(head('it drops its loot as it goes (destroyed)'), indent(dropCode(s, false)), '}'))])];
  if (w === 'died') return [event('message', [code(lines(head('its ❤️ Health ran out ("died"): it drops its loot (what hit it last: self.vars._health.by)'), indent(dropCode(s, true)), '}'))], 'died')];
  const chest = (what: string, who: string) => lines(
    `// 🎁 Drops loot: ${what}`,
    'if (self.vars._loot && !self.vars._loot.opened) {',
    '  const k = self.vars._loot;',
    `  const by = ${who};`,
    indent(openCode(s)),
    '}',
  );
  if (w === 'tapped') return [event('tapSelf', [code(chest('tapped, it opens (by the one the player controls)', 'game.controlled'))])];
  if (w === 'message') return [event('message', [code(chest(`📨 "${flat(messageOf(s))}": it opens (by who sent it)`, 'other'))], messageOf(s))];
  const by = namesIn(s.by);
  return [event('stepEnd', [code(lines(
    '// 🎁 Drops loot: does one of who opens it touch it? (not while it\'s hidden, or opened)',
    'if (self.vars._loot && !self.vars._loot.opened && self.visible) {',
    '  const k = self.vars._loot;',
    by.length ? `  // who opens it: any ${flat(by.join(' or '))}` : '  // who opens it: the one the player controls (a node ticked 🎮 Playable)',
    by.length ? `  const openers = game.all(${q(by.join(', '))});` : '  const openers = [game.controlled];',
    '  for (const by of openers) {',
    '    if (!by || by === self || !by.alive || !self.touches(by)) continue;',
    indent(openCode(s), '    '),
    '    break;',
    '  }',
    '}',
  ))])];
}

/** 🔁 Every frame (ready again after a while): its wait, then back as it was. */
const READY = lines(
  '// 🎁 Drops loot: opened, it waits -- then it\'s back as it was, ready to open again (📨 "ready")',
  'if (self.vars._loot && self.vars._loot.opened && self.vars._loot.wait > 0) {',
  '  const k = self.vars._loot;',
  '  k.wait -= game.dt;',
  '  if (k.wait <= 0) {',
  '    k.wait = 0;',
  '    k.opened = false;',
  '    self.emoji = k.look;',
  "    game.send('ready', self);",
  '  }',
  '}',
);

export const loot: BehaviourDef = {
  id: 'loot',
  icon: '🎁',
  name: 'Drops loot',
  group: '🎒 Items',
  what: 'When it’s destroyed, defeated or opened, it drops coins, gems, a key… picked by chance — an enemy, a crate, a chest.',
  words: 'loot drop drops treasure chest crate barrel reward rewards coin coins gem gems key bush berries random chance table rare enemy defeated destroyed open opened locked',
  help: [
    'When it’s 💀 destroyed (an enemy, a crate) or ❤️ its health runs out, it drops nodes of yours: coins, gems, a heart, a key — picked by chance, each popping out round it.',
    'What it drops: a list with chances — “Coin 60, Gem 30, Heart 10”, a node’s name then its weight (shares, not percents; no number: 1; “nothing 20” is a chance of nothing) — or a 🎲 random table (Game tab) whose entries are node names. Several picks: 1 to 3, say. Always drops: a 🔑 Key as well.',
    'A 🧰 CHEST: it drops when it’s tapped, touched or sent a message — once, or again after a while (a berry bush). It can need a key in the opener’s 🎒 bag (🎒 Inventory on them), and show another emoji once opened.',
    'Give what it drops 💰 Collectible and it’s picked up when touched: coins add to the score, a key goes in a 🎒 bag.',
    'It sends this copy 📨 dropped loot (what it dropped: self.vars._loot.drops, who opened it: self.vars._loot.by), locked and ready: add those events with one tap. As it’s destroyed, use its own “When destroyed” event instead.',
    'The 🎁 Drop loot block (and game.dropLoot in code) drops loot the same way from your own events.',
  ],
  settings: [
    {
      key: 'when', label: 'Drops it', kind: 'choice', default: 'destroyed',
      options: [
        ['destroyed', '💀 when it’s destroyed (an enemy, a crate)'],
        ['died', '❤️ when its ❤️ Health runs out (even if it comes back)'],
        ['tapped', '👆 when it’s tapped (a chest)'],
        ['touched', '🤝 when who opens it touches it (a chest)'],
        ['message', '📨 when it gets a message'],
      ],
    },
    { key: 'message', label: 'Message', kind: 'text', default: 'open', shown: (s) => whenOf(s) === 'message', hint: 'Sent with 📨 Send message (who sent it opens it: their bag holds the key).' },
    { key: 'by', label: 'Opened by', kind: 'object', default: '', blank: '🎮 the one the player controls', shown: (s) => whenOf(s) === 'touched' },
    { key: 'from', label: 'What it drops, from', kind: 'choice', default: 'list', options: [['list', '📝 a list with chances'], ['table', '🎲 a random table (Game tab)']] },
    { key: 'list', label: 'Nodes and their chances', kind: 'text', default: 'Coin 60, Gem 30, Heart 10', blank: 'Coin 60, Gem 30, Heart 10', shown: (s) => !fromTable(s), hint: 'A node’s name, then its weight (no number: 1). “nothing 20” is a chance of nothing.' },
    { key: 'table', label: 'Random table', kind: 'table', default: '', blank: 'pick a 🎲 table', shown: fromTable, hint: 'Its entries are node names (“nothing” for a chance of nothing), each with its weight.' },
    { key: 'count', label: 'How many picks', kind: 'number', default: 1, min: 0, max: 20 },
    { key: 'countMax', label: 'Up to (picks)', kind: 'number', default: '', blank: 'exactly that many', min: 0, max: 20, hint: '1 to 3 picks: 1 above, 3 here.' },
    { key: 'nothing', label: 'Chance of nothing, each pick (%)', kind: 'number', default: 0, min: 0, max: 100 },
    { key: 'always', label: 'Always drops, as well', kind: 'text', default: '', blank: 'nothing more', hint: 'A 🔑 Key, say. Several: Key, Map.' },
    { key: 'scatter', label: 'Scatter (px)', kind: 'number', default: 32, min: 0, max: 2000, hint: 'How far round it they land. 0: where it is.' },
    { key: 'pop', label: 'They pop out (grow as they land)', kind: 'bool', default: true, hint: 'From nothing at its middle to their size, in a third of a second.' },
    { key: 'needs', label: 'Needs a key (an item in their 🎒 bag)', kind: 'text', default: '', blank: 'no key', shown: isChest, hint: 'Who opens it needs this in their bag (🎒 Inventory on them). Without it: “🔒 It needs a Key”, and 📨 locked.' },
    { key: 'keyKept', label: 'The key is kept (not used up)', kind: 'bool', default: false, shown: (s) => isChest(s) && !!keyOf(s) },
    { key: 'after', label: 'Opened, it', kind: 'choice', default: 'stays', shown: isChest, options: [['stays', '📭 stays, opened (once)'], ['gone', '💨 is gone'], ['again', '🔁 can be opened again after a while']] },
    { key: 'again', label: 'Again after (seconds)', kind: 'number', default: 30, min: 0.1, max: 3600, shown: (s) => isChest(s) && afterOf(s) === 'again' },
    { key: 'opened', label: 'Opened, it shows (an emoji)', kind: 'text', default: '', blank: 'as it is', shown: (s) => isChest(s) && afterOf(s) !== 'gone', hint: '📭, 🪹… It’s back as it was when it can be opened again.' },
    { key: 'sound', label: 'Sound', kind: 'choice', default: 'pop', options: [['pop', '🎵 a pop (made: no sound file needed)'], ['mine', '🔊 a sound of yours'], ['none', '🔇 none']] },
    { key: 'soundName', label: 'Which sound', kind: 'sound', default: '', blank: 'a sound’s name (Game tab › 🔊 Sounds)', shown: (s) => s.sound === 'mine' },
    { key: 'burst', label: 'Burst', kind: 'choice', default: 'sparks', options: [...PARTICLE_CHOICES, ['none', '🙈 none']] },
  ],
  summary: (s) => {
    const w = whenOf(s);
    return [
      w === 'destroyed' ? '💀 destroyed' : w === 'died' ? '❤️ health out' : w === 'tapped' ? '👆 tapped' : w === 'touched' ? '🤝 touched' : `📨 ${messageOf(s)}`,
      `${picksWords(s)} × ${sourceWords(s)}`,
      text(s.always) ? `+ ${text(s.always)}` : '',
      isChest(s) && keyOf(s) ? `🔑 ${keyOf(s)}` : '',
      isChest(s) ? (afterOf(s) === 'again' ? `again after ${lit(againOf(s))} s` : afterOf(s) === 'gone' ? 'then gone' : '') : '',
    ].filter(Boolean).join(' · ');
  },
  warn: (s, obj) => {
    if (fromTable(s) && !text(s.table)) return 'Pick the 🎲 random table it drops from (Game tab › 🎲 Random tables).';
    if (!fromTable(s) && !lootList(s.list).some((e) => e.name && e.weight > 0) && !text(s.always)) return 'It drops nothing: name a node in its list (and its chance), or one it always drops.';
    if (mostOf(s) === 0 && !text(s.always)) return 'It makes no picks: set How many picks to 1 or more.';
    if (s.sound === 'mine' && !text(s.soundName)) return 'Pick the sound it plays (or 🎵 a pop).';
    if (whenOf(s) === 'died' && !(obj as BehaviourHost).behaviours?.some((b) => b.id === 'health' && !b.off)) return '❤️ Its Health runs out only with ❤️ Health & damage on it: add that, or drop when it’s destroyed.';
    if (whenOf(s) === 'touched' && obj.gui) return '📌 It stays on the screen: nothing in the room touches it there.';
    return null;
  },
  events: (s) => [
    event('create', [code(CREATE)]),
    ...triggerEvents(s),
    ...(isChest(s) && afterOf(s) === 'again' ? [event('step', [code(READY)])] : []),
  ],
  optional: [
    {
      key: 'dropped', icon: '🎁', label: 'When it drops loot', shown: (s) => whenOf(s) !== 'destroyed',
      help: 'Just after it drops (opened, or its health ran out): a message, a sound, a score. What it dropped: self.vars._loot.drops; who opened it: self.vars._loot.by.',
      make: () => messageEvent('dropped loot', '🎁 Drops loot sends "dropped loot" to this copy just after it drops its loot.\nWhat it dropped: self.vars._loot.drops (the copies); who opened it: self.vars._loot.by.\nYour blocks go under this line.'),
    },
    {
      key: 'locked', icon: '🔒', label: 'When it’s locked (no key)', shown: (s) => isChest(s) && !!keyOf(s),
      help: 'Someone tried to open it without its key: a rattle, a hint. Who tried: self.vars._loot.by.',
      make: (s) => messageEvent('locked', `🎁 Drops loot sends "locked" to this copy when someone tries to open it without a ${flat(keyOf(s) || 'key')} in their bag.\nWho tried: self.vars._loot.by. Your blocks go under this line.`),
    },
    {
      key: 'ready', icon: '🔁', label: 'When it can be opened again', shown: (s) => isChest(s) && afterOf(s) === 'again',
      help: 'Its wait is over: it’s back as it was (a bush full of berries again).',
      make: () => messageEvent('ready', '🎁 Drops loot sends "ready" to this copy when its wait is over and it can be opened again.\nYour blocks go under this line.'),
    },
  ],
};
