// behaviours/inventory.ts
// ------------------------------------------------------------
// 🎒 INVENTORY: a node that carries things -- a bag of items, holding at most so many.
//
// THE BAG IS THE ITEMS FOUNDATION'S OWN (items.ts): a list variable of item NAMES ("Sword", "Ant"), so every 📋 Lists
// and 🎒 Items block works on it (craft from it, sell from it, for each item of it…), and an item's type (Game tab ›
// 🎒 Item types) gives its emoji, numbers and tags, what two of it merge into and its node. Which list: its own variable
// of that name, or the game's if the game has a list by that name (and it hasn't) -- the Lists blocks' own rule; neither:
// a new one of its own.
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created                         its bag; what it keeps (self.vars._bag)
//   💥 When touching …                      (only with nodes named) one of them goes in the bag
//   📨 When it gets message "put in bag"    the copy that sent it (other) goes in the bag -- a 💰 Collectible set to
//                                           go in a bag sends it when this one picks it up
//   📨 When it gets message "drop item"     the last one comes out and its node is put down in front of it
//   📨 When it gets message "use item"      one comes out: your "used item" event says what it does
//
// PUTTING ONE IN (the same code in "When touching" and "put in bag"): its item is its own "item" variable, or its
// node's name. No room: 📨 "bag full" (once each time it touches one). In: 📨 "picked up item", and it leaves the room
// -- a 💰 Collectible as it says (it's sent 📨 "in a bag": its sound, its burst, "collected", back later if it comes
// back), anything else destroyed. Never taken: one that's hidden or held by a finger, a 💰 Collectible that isn't set to
// go in a bag (it's collected as it says: the score…) or that's away, nor one it dropped a moment ago.
// ⚗️ Merging (if ticked): the one that went in and one in the bag it merges with become what they make
// (game.mergeOf: two of an item with "2 of it merge into", or a merge recipe's two), again while it can -- and a full
// bag still takes one that merges with one in it (the two become one: it fits).
//
// What it keeps about a copy: self.vars._bag = { list (its bag's name), cap (how many it holds: change it in code
// for a bigger bag), got (how many it has taken), item (the item of its latest moment: in your events), left (copies
// it dropped a moment ago, by their IDs), told (when it last said "bag full" of a copy) }. 💰 Collectibles read list,
// cap and left. It tells the copy 📨 "picked up item", "bag full", "dropped item", "used item", "items merged".
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, messageEvent, num, q, text } from './make';

/** Its bag's name (a list variable's): "bag" when it's blank. */
const listOf = (s: Settings) => text(s.list) || 'bag';
const capOf = (s: Settings) => Math.round(num(s.cap, 10, 1, 999));
/** "Crumb, , Apple " → ['Crumb', 'Apple']. */
const namesIn = (v: Settings[string] | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
/** Which one 📨 "use item" takes. */
const useOf = (s: Settings): 'last' | 'first' | 'tag' => (s.use === 'first' || s.use === 'tag' ? s.use : 'last');
const tagOf = (s: Settings) => text(s.tag).replace(/^#/, '');
const isWord = (n: string) => /^[A-Za-z_$][\w$]*$/.test(n);
/** Words put in a // comment, on one line (a line break -- \u2028 too -- would end the comment). */
const flat = (t: string) => t.replace(/[\r\n\u2028\u2029]+/g, ' ');
/** The list, as code: game.listOf("bag", self) -- its own, or the game's. */
const bagCode = (s: Settings) => `game.listOf(${q(listOf(s))}, self)`;

/** ✨ Its bag, and what it keeps. */
function createCode(s: Settings): string {
  const name = listOf(s), L = q(name);
  // (one word: written self.vars.bag, so the game knows the name -- player.bag, Ant1.bag and {player.bag} read it too)
  const own = isWord(name) ? `self.vars.${name}` : `self.vars[${L}]`, games = isWord(name) ? `game.vars.${name}` : `game.vars[${L}]`;
  return lines(
    `// 🎒 Inventory: its bag is the list "${flat(name)}" -- its own variable of that name, or the game's if the game has a list`,
    '// by that name (and it hasn\'t); neither: a new one of its own',
    `if (!Object.prototype.hasOwnProperty.call(self.vars, ${L}) && !Array.isArray(${games})) ${own} = [];`,
    '// what it keeps (💰 Collectibles read it too): its bag\'s name, how many it holds (_bag.cap: change it in code for a',
    '// bigger bag), how many it has taken, the item of its latest moment (_bag.item: in your events), the copies it',
    '// dropped a moment ago, and when it last said "bag full" of a copy',
    `self.vars._bag = { list: ${L}, cap: ${capOf(s)}, got: 0, item: '', left: {}, told: {} };`,
  );
}

/** ⚗️ After one went in (`it`): it and one it merges with become what they make, again while it can. */
const MERGE = lines(
  '// ⚗️ two that merge become one: the one that went in, and one in the bag it merges with, become what they make',
  '// (two of an item with "2 of it merge into…", or a merge recipe\'s two: Game tab) -- and again, while it can',
  'let at = bag.lastIndexOf(it);',
  'for (let n = 0; at >= 0 && n < 99; n++) {',
  '  const one = bag[at];',
  "  const j = bag.findIndex((x, i) => i !== at && game.mergeOf(x, one) !== '');",
  '  if (j < 0) break;',
  '  const made = game.mergeOf(bag[j], one);',
  '  bag[j] = made;',
  '  bag.splice(at, 1);',
  '  at = j > at ? j - 1 : j;',
  '  b.item = made;',
  "  game.send('items merged', self);",
  '}',
);

/** Put the copy `o` in the bag, if it can (`b` is its _bag). The same code in "When touching" and "put in bag". */
function takeCode(s: Settings): string {
  const merge = bool(s.merge);
  return lines(
    '// what it is as an item: its own "item" variable, or its node\'s name',
    "const it = String(o.vars.item ?? '') || o.name;",
    `const bag = ${bagCode(s)};`,
    'const k = o.vars._collect;',
    'if (!o.visible || o.dragging || (k && (!k.bag || k.away))) {',
    '  // not one that\'s hidden or held by a finger -- nor a 💰 Collectible that isn\'t set to go in a bag (it\'s collected',
    '  // as it says), or that\'s away',
    '} else if (b.left[o.tag] > game.time) {',
    '  // it dropped this one a moment ago: not yet',
    merge
      ? "} else if (bag.length >= b.cap && !bag.some((x) => game.mergeOf(x, it) !== '')) {"
      : '} else if (bag.length >= b.cap) {',
    merge
      ? '  // 🈵 no room (and it merges with none in the bag): "bag full" -- once each time it touches one (not every frame)'
      : '  // 🈵 no room: "bag full" -- once each time it touches one (not every frame it goes on touching it)',
    '  for (const t in b.told) if (b.told[t] < game.time - 1) delete b.told[t];',
    '  if (!(b.told[o.tag] >= game.time - 0.25)) {',
    '    b.item = it;',
    "    game.send('bag full', self);",
    '  }',
    '  b.told[o.tag] = game.time;',
    '} else {',
    '  bag.push(it);',
    '  b.got += 1;',
    '  b.item = it;',
    '  // it leaves the room: a 💰 Collectible as it says (its sound, its burst, "collected"; back later, if it comes',
    '  // back), anything else destroyed',
    "  if (k) game.send('in a bag', o);",
    '  else o.destroy();',
    "  game.send('picked up item', self);",
    bool(s.merge) && indent(MERGE),
    '}',
  );
}

/** 💥 When touching one of the nodes it picks up. */
function touchCode(s: Settings): string {
  return lines(
    `// 🎒 Inventory: touching ${flat(namesIn(s.picks).join(' or '))} (other): into the bag, if there's room`,
    'if (self.vars._bag) {',
    '  const b = self.vars._bag;',
    '  const o = other;',
    indent(takeCode(s)),
    '}',
  );
}

/** 📨 "put in bag": the copy that sent it goes in. */
function putInCode(s: Settings): string {
  return lines(
    '// 🎒 Inventory: 📨 "put in bag" -- the copy that sent it (other) goes in the bag, if there\'s room',
    '// (a 💰 Collectible set to go in a bag sends it when this one picks it up)',
    'if (self.vars._bag && other && other !== self && other.alive) {',
    '  const b = self.vars._bag;',
    '  const o = other;',
    indent(takeCode(s)),
    '}',
  );
}

/** 📨 "drop item": the last one comes out, its node put down in front of it. */
function dropCode(s: Settings): string {
  return lines(
    `// 🎒 Inventory: 📨 "drop item" -- the last one put in comes out of the bag${bool(s.putDown) ? ', and its node is put down in front of it' : ''}`,
    'if (self.vars._bag) {',
    '  const b = self.vars._bag;',
    `  const bag = ${bagCode(s)};`,
    '  if (bag.length) {',
    '    const it = String(bag.pop());',
    '    b.item = it;',
    bool(s.putDown) && indent(lines(
      '// its node: its item type\'s (Game tab › 🎒 Item types), or a node with its name (none: it\'s just gone)',
      'const t = game.item(it);',
      "const node = t && t.object && game.objectNamed(t.object) ? t.object : game.objectNamed(it) ? it : '';",
      'if (node) {',
      '  const o = game.spawn(node, self.cx, self.cy);',
      '  if (o) {',
      '    // the way it faces: where it\'s going, or (standing still) its look\'s way -- mirrored, the other way',
      '    let a = self.movingDirection();',
      '    if (a === null) {',
      '      a = self.heading;',
      '      if (!self.angleUsed && self.flipX) a = 180 - a;',
      '    }',
      '    // put down in front of it, clear of it (and in the room)',
      '    const r = (Math.max(self.w, self.h) + Math.max(o.w, o.h)) / 2 + 8;',
      '    o.x = Math.max(0, Math.min(game.width - o.w, self.cx + Math.cos(a * Math.PI / 180) * r - o.w / 2));',
      '    o.y = Math.max(0, Math.min(game.height - o.h, self.cy - Math.sin(a * Math.PI / 180) * r - o.h / 2));',
      '    // still that item if it\'s picked up again',
      '    if (node !== it) o.vars.item = it;',
      '    // this one doesn\'t pick it up again for a second',
      '    for (const t2 in b.left) if (b.left[t2] <= game.time) delete b.left[t2];',
      '    b.left[o.tag] = game.time + 1;',
      '  }',
      '}',
    ), '    '),
    "    game.send('dropped item', self);",
    '  }',
    '}',
  );
}

/** 📨 "use item": one comes out; the "used item" event says what it does. */
function useCode(s: Settings): string {
  const which = useOf(s);
  return lines(
    `// 🎒 Inventory: 📨 "use item" -- ${which === 'tag' ? `the first one tagged ${flat(tagOf(s)) || '…'}` : which === 'first' ? 'the first one put in' : 'the last one put in'} comes out of the bag: your "used item" event says what it does`,
    'if (self.vars._bag) {',
    '  const b = self.vars._bag;',
    `  const bag = ${bagCode(s)};`,
    which === 'tag' ? `  const i = bag.findIndex((x) => game.hasTag(x, ${q(tagOf(s))}));`
      : which === 'first' ? '  const i = bag.length ? 0 : -1;'
        : '  const i = bag.length - 1;',
    '  if (i >= 0) {',
    '    b.item = String(bag.splice(i, 1)[0]);',
    "    game.send('used item', self);",
    '  }',
    '}',
  );
}

export const inventory: BehaviourDef = {
  id: 'inventory',
  icon: '🎒',
  name: 'Inventory',
  group: '🎒 Items',
  what: 'It carries things: a bag of items that holds so many, filled by what it touches.',
  words: 'inventory bag backpack pouch items item carry carrier hold holds pick up pickup loot collect drop use slots capacity full list merge craft',
  help: [
    'A node that carries things: a bag — a list of items, each its name (“Sword”) — that holds at most so many.',
    'It picks up what it touches: 💰 Collectibles set to 🎒 go in a bag (when it’s one of who picks them up), and the nodes you name here. Each goes in as its own “item” variable (🎲 Pick from a random table into it, for loot), or its node’s name, and leaves the room.',
    'The bag is a list variable (bag): its own — or the game’s, if the game has a list by that name and it hasn’t. Code reads it (bag, bag.length, game.itemIcon(bag[0])); the 📋 Lists and 🎒 Items blocks work on it (⚗️ craft from it, 💸 sell from it, for each item of it).',
    'Items are the Game tab’s 🎒 item types: name a node like its item (a Sword node for the Sword item). ⚗️ Two that merge (“2 of it merge into…”, or a merge recipe) can become one as they go in.',
    '📨 Send it “drop item” to put the last one down in front of it (its node: the item type’s, or one with its name), and “use item” to take one out — your “used item” event says what using it does.',
    'It sends this copy 📨 picked up item, bag full, dropped item, used item: _bag.item is the item. Add those events with one tap.',
  ],
  settings: [
    { key: 'list', label: 'Its bag (a list variable’s name)', kind: 'text', default: 'bag', hint: 'Its own variable of that name — or the game’s, if the game has a list by that name and it hasn’t.' },
    { key: 'cap', label: 'Holds at most', kind: 'number', default: 10, min: 1, max: 999 },
    { key: 'picks', label: 'Also picks up', kind: 'object', default: '', blank: 'nothing more', hint: 'Nodes it touches go in its bag (as their “item” variable, or their name) and leave the room. 💰 Collectibles set to 🎒 go in a bag come by themselves.' },
    { key: 'merge', label: '⚗️ Two that merge become one as they go in', kind: 'bool', default: false, hint: 'Two of an item with “2 of it merge into”, or a merge recipe’s two (Game tab › 🎒 Item types, ⚗️ Recipes). A full bag still takes one that merges.' },
    { key: 'use', label: '📨 “use item” takes', kind: 'choice', default: 'last', options: [['last', '⏮ the last one put in'], ['first', '⏭ the first one put in'], ['tag', '🏷 the first one with a tag']] },
    { key: 'tag', label: 'The tag', kind: 'text', default: 'potion', shown: (s) => s.use === 'tag', hint: 'An item type’s tag (Game tab › 🎒 Item types).' },
    { key: 'putDown', label: '📨 “drop item” puts its node down in front of it', kind: 'bool', default: true, hint: 'Its item type’s node, or a node with its name. Off: it’s just gone from the bag.' },
  ],
  summary: (s) => [
    `${listOf(s)} · holds ${capOf(s)}`,
    namesIn(s.picks).length ? `picks up ${namesIn(s.picks).join(', ')}` : '',
    bool(s.merge) ? '⚗️ merges' : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    !isWord(listOf(s)) ? `Its bag’s name is best one word (bag, backpack): code reads it by its name.`
      : obj.gui && namesIn(s.picks).length ? '📌 It stays on the screen: nothing in the room touches it there.'
        : !obj.playable && !namesIn(s.picks).length
          ? `It isn’t 🎮 Playable: a 💰 Collectible goes in its bag only if its “Picked up by” names ${obj.name} — or name what it picks up here.`
          : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    ...(namesIn(s.picks).length ? [event('collision', [code(touchCode(s))], namesIn(s.picks).join(', '))] : []),
    event('message', [code(putInCode(s))], 'put in bag'),
    event('message', [code(dropCode(s))], 'drop item'),
    event('message', [code(useCode(s))], 'use item'),
  ],
  optional: [
    {
      key: 'picked', icon: '🎒', label: 'When it picks up an item',
      help: 'An item went in its bag: a sound, a message, count it. _bag.item is its name.',
      make: () => messageEvent('picked up item', '🎒 Inventory sends "picked up item" to this copy when an item goes in its bag.\nThe item: _bag.item (its name; game.itemIcon(_bag.item) its emoji). Your blocks go under this line.'),
    },
    {
      key: 'full', icon: '🈵', label: 'When its bag is full',
      help: 'It touched an item with no room left in its bag (once each time it touches one). _bag.item is the one left behind.',
      make: () => messageEvent('bag full', '🎒 Inventory sends "bag full" to this copy when it touches an item and its bag has no room\n(once each time it touches one). The item left behind: _bag.item. Your blocks go under this line.'),
    },
    {
      key: 'dropped', icon: '🫳', label: 'When it drops an item',
      help: '📨 “drop item” took the last one out (and put its node down). _bag.item is its name.',
      make: () => messageEvent('dropped item', '🎒 Inventory sends "dropped item" to this copy when 📨 "drop item" takes the last one out of its bag.\nThe item: _bag.item. Your blocks go under this line.'),
    },
    {
      key: 'used', icon: '✨', label: 'When it uses an item',
      help: '📨 “use item” took one out: say what using it does — heal by its number, open a door. _bag.item is its name.',
      make: () => messageEvent('used item', '🎒 Inventory sends "used item" to this copy when 📨 "use item" takes an item out of its bag.\nThe item: _bag.item -- its numbers: 🎒 item _bag.item’s heal → power (or game.stat(_bag.item, \'heal\')).\nYour blocks go under this line: say what using it does.'),
    },
    {
      key: 'merged', icon: '⚗️', label: 'When two merge in its bag', shown: (s) => bool(s.merge),
      help: 'Two in its bag merged into one: a sound, a burst. _bag.item is what they made.',
      make: () => messageEvent('items merged', '🎒 Inventory sends "items merged" to this copy when two in its bag merge into one.\nWhat they made: _bag.item. Your blocks go under this line.'),
    },
  ],
};
