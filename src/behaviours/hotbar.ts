// behaviours/hotbar.ts
// ------------------------------------------------------------
// 🎯 HOTBAR: an on-screen row of item slots (a HUD), like a survival game's. Each slot reads a game variable for its
// COUNT ("wood", "stone", "potion"), shows its emoji and the count, and the selected one is highlighted. Tap a slot (or
// press its number key 1-9) to select it; tap it again (or press its key again) to USE it.
//
// SLOTS, separated by commas:   wood:🪵, stone:🪨, potion        (name:emoji -- no emoji: the name's first letters)
//     the name is a GAME variable holding how many there are (an empty slot is drawn dim).
//
// It keeps the game variable selectedItem = the selected slot's name ("" when none), for your events to read.
// USING: it tells the copy 📨 "used" (_hotbar.item says which). With "Using one takes one" on, it takes 1 off the
// count first and does nothing (📨 "empty") when there is none left.
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._hotbar = { sel, item, hit }) and selectedItem = ""
//   🌇 Every frame, last   the number keys
//   👆 When screen tapped  a slot of the row
//   🖼 Draw (screen)       the row (also writes the boxes the tap reads)
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

/** A slot: its game variable and its emoji (or ''). */
export interface SlotSpec { name: string; icon: string }

/** A name code can use ("Wood stone" → Wood_stone). */
const ident = (n: string) => { const v = n.replace(/[^\w$]/g, '_'); return /^\d/.test(v) ? `_${v}` : v; };

/** "wood:🪵, stone:🪨, potion" → slots (a name once; blank ones left out; at most 9, the ones the number keys reach). */
export function slotList(v: unknown): SlotSpec[] {
  const out: SlotSpec[] = [];
  for (const part of text(v as string).split(/[,;\n]+/)) {
    const i = part.indexOf(':');
    const raw = (i < 0 ? part : part.slice(0, i)).trim();
    if (!raw) continue;
    const name = ident(raw);
    if (out.some((o) => o.name === name)) continue;
    out.push({ name, icon: i < 0 ? '' : part.slice(i + 1).trim() });
    if (out.length >= 9) break;
  }
  return out;
}

const slotsOf = (s: Settings) => slotList(s.slots);
const sizeOf = (s: Settings) => num(s.size, 44, 24, 120);
const atTop = (s: Settings) => text(s.where) === 'top';
const takes = (s: Settings) => bool(s.takeOne);
const keysOn = (s: Settings) => s.keys === undefined ? true : bool(s.keys);

/** Select / use, shared by the tap and the keys. */
function toolsCode(s: Settings): string {
  return lines(
    `  const slots = ${JSON.stringify(slotsOf(s))};`,
    '  const count = (n) => Math.max(0, Math.floor(Number(game.vars[n]) || 0));',
    '  const pick = (i) => {',
    '    if (i < 0 || i >= slots.length) return;',
    '    const n = slots[i].name;',
    '    if (k.sel !== i) { k.sel = i; k.item = n; game.vars.selectedItem = n; game.send(\'selected\', self); return; }',
    '    // the selected one again: use it',
    takes(s)
      ? '    if (count(n) < 1) { game.send(\'empty\', self); return; }\n    game.vars[n] = count(n) - 1;'
      : '',
    '    k.item = n;',
    '    game.send(\'used\', self);',
    '  };',
  );
}

function createCode(s: Settings): string {
  return lines(
    `// 🎯 Hotbar: ${slotsOf(s).map((x) => x.name).join(', ') || 'no slots yet'} (each count is a game variable)`,
    "self.vars._hotbar = { sel: -1, item: '', hit: [] };",
    "game.vars.selectedItem = '';",
  );
}

function stepCode(s: Settings): string {
  if (!keysOn(s)) return '// 🎯 Hotbar: number keys are off';
  return lines(
    '// 🎯 Hotbar: keys 1-9 select a slot, the same key again uses it',
    'if (self.vars._hotbar) {',
    '  const k = self.vars._hotbar;',
    toolsCode(s),
    '  for (let n = 1; n <= 9 && n <= slots.length; n++) { if (game.keyPressed(String(n))) { pick(n - 1); break; } }',
    '}',
  );
}

function tapCode(s: Settings): string {
  return lines(
    '// 🎯 Hotbar: a tap on a slot selects it; a tap on the selected one uses it',
    'if (self.vars._hotbar) {',
    '  const k = self.vars._hotbar;',
    toolsCode(s),
    '  const P = game.pointerScreen || game.pointer;',
    '  const hit = k.hit.find((h) => P.x >= h.x && P.x <= h.x + h.w && P.y >= h.y && P.y <= h.y + h.h);',
    '  if (hit) pick(hit.i);',
    '}',
  );
}

function drawCode(s: Settings): string {
  const S = sizeOf(s), gap = 6, top = atTop(s);
  return lines(
    '// 🎯 Hotbar: the row, and the boxes a tap is read against',
    'const k = self.vars._hotbar;',
    'if (k) {',
    `  const slots = ${JSON.stringify(slotsOf(s))};`,
    '  k.hit = [];',
    `  const S = ${lit(S)}, gap = ${gap};`,
    '  const total = slots.length * S + Math.max(0, slots.length - 1) * gap;',
    '  const x0 = Math.round((game.width - total) / 2);',
    `  const y = ${top ? '10' : 'Math.round(game.height - S - 10)'};`,
    '  slots.forEach((sl, i) => {',
    '    const x = x0 + i * (S + gap), n = Math.max(0, Math.floor(Number(game.vars[sl.name]) || 0)), on = k.sel === i;',
    "    draw.alpha = 0.85; draw.rect(x, y, S, S, on ? '#3a3320' : '#101820', true); draw.alpha = 1;",
    "    draw.rect(x, y, S, S, on ? '#ffd166' : '#5a6878', false);",
    "    if (on) draw.rect(x + 1, y + 1, S - 2, S - 2, '#ffd166', false);",
    '    draw.alpha = n > 0 ? 1 : 0.35;',
    '    draw.text(sl.icon || sl.name.slice(0, 3), x + S / 2, y + S / 2 - 2, { size: Math.round(S * (sl.icon ? 0.5 : 0.28)), colour: \'#ffffff\', align: \'center\', valign: \'middle\' });',
    '    draw.alpha = 1;',
    "    draw.text(n + '', x + S - 3, y + S - 3, { size: Math.max(9, Math.round(S * 0.28)), colour: '#ffffff', align: 'right', valign: 'bottom', outline: '#000000', outlineW: 2 });",
    "    if (i < 9) draw.text(String(i + 1), x + 3, y + 2, { size: 9, colour: '#9fb0c2', align: 'left', valign: 'top', outline: '#000000', outlineW: 2 });",
    '    k.hit.push({ i, x, y, w: S, h: S });',
    '  });',
    '}',
  );
}

export const hotbar: BehaviourDef = {
  id: 'hotbar',
  icon: '🎯',
  name: 'Hotbar (item slots)',
  group: '🎒 Items',
  what: 'A row of item slots on the screen showing counts from game variables; tap or press 1-9 to select, again to use.',
  words: 'hotbar item bar slots quick slots toolbar inventory hud select item use item count wood stone potion emoji number keys tap twice',
  help: [
    'List its SLOTS: “wood:🪵, stone:🪨, potion” — each is a game variable holding how many you have, then its emoji (optional; without one the name’s first letters show).',
    'Tap a slot, or press its number key (1-9), to select it: it is highlighted and the game variable selectedItem becomes its name. Tap it again (or press the key again) to use it.',
    'Using sends 📨 “used” to this copy (_hotbar.item says which). “Using one takes one” also takes 1 off the count, and sends 📨 “empty” instead when there is none.',
  ],
  settings: [
    { key: 'slots', label: 'Slots (variable:emoji)', kind: 'text', default: 'wood:🪵, stone:🪨, potion:🧪', blank: 'wood:🪵, stone:🪨', hint: 'Each name is a game variable holding the count. Up to 9.' },
    { key: 'where', label: 'Where', kind: 'choice', default: 'bottom', options: [['bottom', '⬇️ bottom of the screen'], ['top', '⬆️ top of the screen']] },
    { key: 'size', label: 'Slot size (px)', kind: 'number', default: 44, min: 24, max: 120 },
    { key: 'takeOne', label: 'Using one takes one', kind: 'bool', default: false },
    { key: 'keys', label: 'Number keys 1-9 select', kind: 'bool', default: true },
  ],
  summary: (s) => [
    `${slotsOf(s).length} slot${slotsOf(s).length === 1 ? '' : 's'}: ${slotsOf(s).map((x) => x.name).join(', ')}`,
    atTop(s) ? 'at the top' : 'at the bottom',
    takes(s) ? 'using takes one' : '',
  ].filter(Boolean).join(' · '),
  warn: (s) => (!slotsOf(s).length ? '🎯 Name at least one slot (wood:🪵).' : null),
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('stepEnd', [code(stepCode(s))]),
    event('tapScreen', [code(tapCode(s))]),
    event('drawGui', [code(drawCode(s))]),
  ],
  optional: [
    { key: 'used', icon: '🎯', label: 'When an item is used', help: 'The selected slot was tapped (or its key pressed) again. _hotbar.item says which.', make: () => messageEvent('used', '🎯 Hotbar sends "used" to this copy when the selected slot is used.\nWhat: _hotbar.item. Your blocks go under this line.') },
    { key: 'selected', icon: '👆', label: 'When a slot is selected', help: 'Another slot was selected. selectedItem says which.', make: () => messageEvent('selected', '🎯 Hotbar sends "selected" to this copy when a slot is selected.\nWhat: _hotbar.item. Your blocks go under this line.') },
    { key: 'empty', icon: '📭', label: 'When the slot is empty', help: 'A use was tried with none left (with "Using one takes one").', make: () => messageEvent('empty', '🎯 Hotbar sends "empty" to this copy when a use is tried with none left.\nWhat: _hotbar.item. Your blocks go under this line.') },
  ],
};
