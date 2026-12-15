// behaviours/equipment.ts
// ------------------------------------------------------------
// 🧥 EQUIPMENT: put it on a character. It has SLOTS (weapon, armor, hat, ring...) and a list of ITEMS that fit them.
// Equipping an item puts it in its slot (replacing what was there); the item's STAT BONUSES are summed into variables
// (attack, defense, speedBonus...), on the character's own variables or on game variables. A small paper-doll row of
// the slots (their emoji, dim while empty, the item's name when worn) is drawn on the screen.
//
// SLOTS, separated by commas:   weapon:⚔️, armor:🛡️, hat:🎩, ring:💍     (name:emoji -- no emoji: the name's first letters)
// ITEMS, one per line (or separated by semicolons):   Name:slot:stat+n,stat+n
//     Iron Sword:weapon:attack+5
//     Leather Cap:hat:defense+1,speedBonus-1        (+ adds, - takes; a stat is any variable name)
//
// COMMANDS are 📨 messages to the copy:   "equip Iron Sword"   puts it on (one message per item is made, named so)
//                                         "unequip weapon"     takes off what is in that slot ("unequip all": everything)
// A variable gets ITS BONUS ADDED ON TOP of whatever it was (so a base attack of 3 stays 3 + the bonuses).
// An optional TOGGLE KEY shows / hides the doll. Other code can read self.vars._equip.worn.weapon (the item's name).
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._equip = { worn, applied, item, slot, show })
//   📨 When it gets "equip X" / "unequip slot" / "unequip all"
//   🌇 Every frame, last   the toggle key (only when one is set)
//   🖼 Draw (screen)       the paper-doll row
// It tells the copy 📨 "equipped" and 📨 "unequipped" (_equip.item and _equip.slot say which).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, lines, lit, messageEvent, num, q, text } from './make';

export interface EquipSlot { name: string; icon: string }
export interface EquipItem { name: string; slot: string; stats: { name: string; n: number }[] }

/** A name code can use ("Max HP" → Max_HP). */
const ident = (n: string) => { const v = n.replace(/[^\w$]/g, '_'); return /^\d/.test(v) ? `_${v}` : v; };
const flat = (t: string) => t.replace(/[\r\n\u2028\u2029]+/g, ' ');

/** "weapon:⚔️, armor:🛡️, hat" → slots (a name once; blank ones left out; at most 12). */
export function parseSlots(v: unknown): EquipSlot[] {
  const out: EquipSlot[] = [];
  for (const part of text(v as string).split(/[,;\n]+/)) {
    const i = part.indexOf(':');
    const name = (i < 0 ? part : part.slice(0, i)).trim();
    if (!name || out.some((o) => o.name.toLowerCase() === name.toLowerCase())) continue;
    out.push({ name, icon: i < 0 ? '' : part.slice(i + 1).trim() });
    if (out.length >= 12) break;
  }
  return out;
}

/** "attack+5, defense-1" (or joined with &) → stats; a bad part is left out. */
export function parseStats(src: string): EquipItem['stats'] {
  const out: EquipItem['stats'] = [];
  for (const part of src.split(/[,&]+/)) {
    const m = /^\s*([^+\-=]+?)\s*([+\-])\s*(\d+(?:\.\d+)?)\s*$/.exec(part);
    if (m) out.push({ name: ident(m[1].trim()), n: (m[2] === '-' ? -1 : 1) * Number(m[3]) });
  }
  return out;
}

/** "Iron Sword:weapon:attack+5" per line → items (needs a name and a slot). */
export function parseItems(src: string): EquipItem[] {
  const out: EquipItem[] = [];
  for (const raw of src.split(/[\n\r;]+/)) {
    const parts = raw.split(':');
    const name = (parts[0] ?? '').trim(), slot = (parts[1] ?? '').trim();
    if (!name || !slot || out.some((o) => o.name.toLowerCase() === name.toLowerCase())) continue;
    out.push({ name, slot, stats: parseStats(parts.slice(2).join(':')) });
  }
  return out;
}

const slotsOf = (s: Settings) => parseSlots(s.slots);
const itemsOf = (s: Settings) => parseItems(text(s.items));
const onGame = (s: Settings) => s.where === 'game';
const keyOf = (s: Settings) => text(s.toggleKey);
const sizeOf = (s: Settings) => num(s.size, 36, 20, 100);
const corner = (s: Settings) => (['topLeft', 'topRight', 'bottomLeft', 'bottomRight'].includes(text(s.corner)) ? text(s.corner) : 'topRight');

/** Shared helpers: equip, unequip and the summing of bonuses. */
function toolsCode(s: Settings): string {
  return lines(
    '  const k = self.vars._equip;',
    `  const items = ${JSON.stringify(itemsOf(s))};`,
    `  const slots = ${JSON.stringify(slotsOf(s).map((x) => x.name))};`,
    `  const vars = ${onGame(s) ? 'game.vars' : 'self.vars'};`,
    '  // add the new total of every stat on top of the variable, taking the old total off',
    '  const recalc = () => {',
    '    const now = {};',
    '    for (const sl of slots) { const it = items.find((x) => x.name === k.worn[sl]); if (it) for (const st of it.stats) now[st.name] = (now[st.name] || 0) + st.n; }',
    '    for (const n of new Set([...Object.keys(k.applied), ...Object.keys(now)])) vars[n] = (Number(vars[n]) || 0) - (k.applied[n] || 0) + (now[n] || 0);',
    '    k.applied = now;',
    '  };',
    '  const equip = (name) => {',
    '    const it = items.find((x) => x.name === name); if (!it) return;',
    '    const sl = slots.find((x) => x.toLowerCase() === it.slot.toLowerCase()); if (!sl) return;',
    '    if (k.worn[sl] === it.name) return;',
    '    k.worn[sl] = it.name; k.item = it.name; k.slot = sl;',
    '    recalc(); game.send(\'equipped\', self);',
    '  };',
    '  const unequip = (sl) => {',
    '    if (!k.worn[sl]) return;',
    '    k.item = k.worn[sl]; k.slot = sl; delete k.worn[sl];',
    '    recalc(); game.send(\'unequipped\', self);',
    '  };',
  );
}

const createCode = (s: Settings) => lines(
  `// 🧥 Equipment: ${slotsOf(s).map((x) => flat(x.name)).join(', ') || 'no slots yet'}; bonuses go on ${onGame(s) ? 'game variables' : "this copy's own variables"}`,
  "self.vars._equip = { worn: {}, applied: {}, item: '', slot: '', show: true };",
);

const messageCode = (s: Settings, what: string, call: string) => lines(
  `// 🧥 Equipment: 📨 "${flat(what)}"`,
  'if (self.vars._equip) {',
  toolsCode(s),
  `  ${call}`,
  '}',
);

function keyCode(s: Settings): string {
  return lines(
    `// 🧥 Equipment: the ${flat(keyOf(s))} key shows / hides the paper doll`,
    `if (self.vars._equip && game.keyPressed(${q(keyOf(s))})) self.vars._equip.show = !self.vars._equip.show;`,
  );
}

function drawCode(s: Settings): string {
  const S = sizeOf(s), gap = 4, c = corner(s);
  const left = c.endsWith('Left'), top = c.startsWith('top');
  return lines(
    '// 🧥 Equipment: the paper-doll row of slots',
    'const k = self.vars._equip;',
    'if (k && k.show) {',
    `  const slots = ${JSON.stringify(slotsOf(s))};`,
    `  const S = ${lit(S)}, gap = ${gap};`,
    '  const total = slots.length * S + Math.max(0, slots.length - 1) * gap;',
    `  const x0 = ${left ? '10' : 'Math.round(game.width - total - 10)'}, y = ${top ? '10' : 'Math.round(game.height - S - 10)'};`,
    '  slots.forEach((sl, i) => {',
    '    const x = x0 + i * (S + gap), w = k.worn[sl.name];',
    "    draw.alpha = 0.85; draw.rect(x, y, S, S, w ? '#3a3320' : '#101820', true); draw.alpha = 1;",
    "    draw.rect(x, y, S, S, w ? '#ffd166' : '#5a6878', false);",
    '    draw.alpha = w ? 1 : 0.3;',
    "    draw.text(sl.icon || sl.name.slice(0, 3), x + S / 2, y + S / 2 - (w ? 4 : 0), { size: Math.round(S * (sl.icon ? 0.5 : 0.28)), colour: '#ffffff', align: 'center', valign: 'middle' });",
    '    draw.alpha = 1;',
    "    if (w) draw.text(String(w).slice(0, 7), x + S / 2, y + S - 2, { size: Math.max(8, Math.round(S * 0.22)), colour: '#ffffff', align: 'center', valign: 'bottom', outline: '#000000', outlineW: 2 });",
    '  });',
    '}',
  );
}

export const equipment: BehaviourDef = {
  id: 'equipment',
  icon: '🧥',
  name: 'Equipment (gear slots)',
  group: '🎒 Items',
  what: 'Gear slots on a character (weapon, armor, hat, ring...): equip an item and its stat bonuses are added to variables; a small paper-doll row shows what is worn.',
  words: 'equipment gear equip unequip slots paper doll weapon armor armour hat ring sword shield helmet boots wear wearing stat bonus attack defense defence rpg loadout',
  help: [
    'List its SLOTS: “weapon:⚔️, armor:🛡️, hat:🎩, ring:💍” (name, then an optional emoji). List the ITEMS, one per line: “Iron Sword:weapon:attack+5”, “Leather Cap:hat:defense+1,speedBonus-1”.',
    'Send it a message: 📨 “equip Iron Sword” puts the item on (replacing what was in its slot), 📨 “unequip weapon” takes a slot off, 📨 “unequip all” takes everything off.',
    'The bonuses of everything worn are added on top of the variables (attack, defense, speedBonus...), the copy’s own or game variables, and taken off again when unequipped.',
    'A small row of the slots is drawn on the screen (dim when empty, the item’s name when worn); an optional key shows / hides it. It sends 📨 equipped and 📨 unequipped (_equip.item and _equip.slot say which).',
  ],
  settings: [
    { key: 'slots', label: 'Slots (name:emoji)', kind: 'text', default: 'weapon:⚔️, armor:🛡️, hat:🎩, ring:💍', blank: 'weapon:⚔️, armor:🛡️' },
    { key: 'items', label: 'Items (one per line)', kind: 'text', default: 'Iron Sword:weapon:attack+5\nLeather Armor:armor:defense+3\nTraveller Hat:hat:defense+1,speedBonus+10\nLucky Ring:ring:attack+1', hint: 'Name:slot:stat+n,stat-n — a stat is any variable name.' },
    { key: 'where', label: 'Bonuses go on', kind: 'choice', default: 'self', options: [['self', '🧍 this copy’s own variables'], ['game', '🎲 game variables']] },
    { key: 'corner', label: 'Doll drawn at', kind: 'choice', default: 'topRight', options: [['topRight', '↗️ top right'], ['topLeft', '↖️ top left'], ['bottomRight', '↘️ bottom right'], ['bottomLeft', '↙️ bottom left']] },
    { key: 'size', label: 'Slot size (px)', kind: 'number', default: 36, min: 20, max: 100 },
    { key: 'toggleKey', label: 'Show / hide key (blank: always shown)', kind: 'text', default: '' },
  ],
  summary: (s) => `${slotsOf(s).length} slot${slotsOf(s).length === 1 ? '' : 's'} · ${itemsOf(s).length} item${itemsOf(s).length === 1 ? '' : 's'} · on ${onGame(s) ? 'game variables' : 'its own variables'}`,
  warn: (s) => {
    if (!slotsOf(s).length) return '🧥 Name at least one slot (weapon:⚔️).';
    const items = itemsOf(s);
    if (!items.length) return '🧥 List an item: “Iron Sword:weapon:attack+5”.';
    const have = slotsOf(s).map((x) => x.name.toLowerCase());
    const lost = items.find((i) => !have.includes(i.slot.toLowerCase()));
    return lost ? `🧥 “${flat(lost.name)}” wants a slot called “${flat(lost.slot)}”, which isn't listed.` : null;
  },
  events: (s) => {
    const out = [event('create', [code(createCode(s))])];
    for (const it of itemsOf(s)) out.push(event('message', [code(messageCode(s, `equip ${it.name}`, `equip(${q(it.name)});`))], `equip ${it.name}`));
    for (const sl of slotsOf(s)) out.push(event('message', [code(messageCode(s, `unequip ${sl.name}`, `unequip(${q(sl.name)});`))], `unequip ${sl.name}`));
    out.push(event('message', [code(messageCode(s, 'unequip all', 'for (const sl of slots) unequip(sl);'))], 'unequip all'));
    if (keyOf(s)) out.push(event('stepEnd', [code(keyCode(s))]));
    out.push(event('drawGui', [code(drawCode(s))]));
    return out;
  },
  optional: [
    { key: 'equipped', icon: '🧥', label: 'When something is equipped', help: 'An item was put on. _equip.item and _equip.slot say which.', make: () => messageEvent('equipped', '🧥 Equipment sends "equipped" to this copy when an item is put on.\nWhat: _equip.item, in _equip.slot. Your blocks go under this line.') },
    { key: 'unequipped', icon: '🧤', label: 'When something is taken off', help: 'An item was taken off. _equip.item and _equip.slot say which.', make: () => messageEvent('unequipped', '🧥 Equipment sends "unequipped" to this copy when an item is taken off.\nWhat: _equip.item, from _equip.slot. Your blocks go under this line.') },
  ],
};
