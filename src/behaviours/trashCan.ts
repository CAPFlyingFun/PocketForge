// behaviours/trashCan.ts
// ------------------------------------------------------------
// 🗑 TRASH: a piece dragged off its board and dropped on this sells -- for
// its item type's sell price (Game tab › 🎒 Item types, by the piece's name)
// or the price set here, times its level -- coins flying to their counter.
//
// The event it makes (Custom code, explained):
//   🗑 When a piece is dropped on this   sold: paid for, gone
// It tells this copy 📨 "sold" each time.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { blank, code, event, lines, lit, messageEvent, num, q, text } from './make';

function soldCode(s: Settings): string {
  const currency = text(s.currency) || 'coins', counter = text(s.counter);
  return lines(
    `// 🗑 Trash: a piece dropped on it is sold -- ${blank(s.sell) ? 'its item type’s sell price (1 if it has none)' : `${lit(num(s.sell, 1, 0))} ${currency}`}, times its level`,
    'if (other && other.alive) {',
    blank(s.sell)
      ? `  const t = game.item(other.name), each = Number(t && t.sell && t.sell[${q(currency)}]) || 1;`
      : `  const each = ${lit(num(s.sell, 1, 0))};`,
    '  const n = Math.max(0, Math.round(each * (Number(other.vars.level) || 1)));',
    `  game.earn(${q(currency)}, n);`,
    counter && `  game.fly('🪙', self.cx, self.cy, ${q(counter)}, Math.max(1, Math.min(8, n)));`,
    "  game.pop('+' + n, self.cx, self.y, '#ffd34d');",
    "  game.send('sold', self);",
    '  other.destroy();',
    '}',
  );
}

export const trashCan: BehaviourDef = {
  id: 'trashCan',
  icon: '🗑',
  name: 'Trash',
  group: '⚔️ Lane battles & bags',
  what: 'A piece dropped on it is sold for its sell price (times its level).',
  words: 'trash bin sell discard delete piece bag coins recycle',
  help: [
    'Drag a piece off its board onto this to sell it: its item type’s sell price (Game tab › 🎒 Item types, the item with the piece’s name) -- or the price set here -- times its level.',
    'The coins fly to the counter named (a UI piece).',
  ],
  settings: [
    { key: 'sell', label: 'Sells for (blank: its item type’s sell price)', kind: 'number', default: '', blank: 'its item type’s sell price', min: 0 },
    { key: 'currency', label: 'Currency', kind: 'text', default: 'coins' },
    { key: 'counter', label: 'Coins fly to (a UI piece)', kind: 'text', default: 'Coins' },
  ],
  summary: (s) => (blank(s.sell) ? 'its sell price' : `${lit(num(s.sell, 1, 0))} ${text(s.currency) || 'coins'}`) + ' × its level',
  events: (s) => [event('pieceDroppedOn', [code(soldCode(s))])],
  optional: [
    { key: 'sold', icon: '💸', label: 'When it sells a piece', help: 'A piece was dropped on it and sold.', make: () => messageEvent('sold', '🗑 Trash sends "sold" to this copy each time it sells a piece. Your blocks go under this line.') },
  ],
};
