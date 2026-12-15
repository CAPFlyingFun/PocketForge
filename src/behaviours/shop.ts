// behaviours/shop.ts
// ------------------------------------------------------------
// 🛒 SHOP: put it on a merchant (a stall, a shopkeeper node, a vending machine). Walking onto it (or pressing a key
// near it) opens a simple drawn menu of what it sells; buy with a tap or the number keys, and sell back what was bought.
//
// ITEMS, one per line (or separated by commas / semicolons):   Name:price:effect:stock
//     Potion:5:hp+20            costs 5, adds 20 to the buyer's hp
//     Key:10:hasKey             a bare variable name adds 1 to it
//     Bomb:8:ammo+3&noise=1     several effects joined with &  (+ add, - take, = set)
//     Sword:50:atk+5:2          the 4th part is the STOCK: only 2 to sell (blank / 0: never runs out)
// The EFFECT goes on the BUYER's own variables (self.vars of who bought) when it has that variable, else on a game
// variable. The price is paid in the CURRENCY (default "coins"), found the same way.
//
// SELLING: the 🔁 SELL tab lists what was bought here; selling gives back "Sells back for" % of the price (default
// 50%), puts one back in stock and (if "Undo the effect when sold" is on) takes off a + / - effect again.
//
// The menu is drawn on the screen (a "Draw (on the screen)" event). Tap a row to buy / sell, a tab to switch, the ✖ or
// anywhere off the menu to close; number keys 1-9 buy / sell that row; the swap key (default Tab) switches tabs; the
// close key (default Escape) closes. Walking away closes it too.
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._shop = { open, near, tab, stock, owned, item, price, who, hit })
//   🌇 Every frame, last   is one of who uses it close enough? opened; keys while open
//   👆 When screen tapped  a row / tab / ✖ of the open menu
//   🖼 Draw (screen)       the menu (also writes the boxes the tap reads)
// It tells the copy 📨 "bought", 📨 "sold" (_shop.item, _shop.price), 📨 "no money" (_shop.item, _shop.price), 📨 "sold out".
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, lines, lit, messageEvent, num, q, text } from './make';

export type ShopItem = { name: string; price: number; effects: { name: string; op: '+' | '-' | '='; n: number }[]; stock: number };

const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
const flat = (t: string) => t.replace(/[\r\n\u2028\u2029]+/g, ' ');
const byKey = (s: Settings) => s.how === 'key';
const currencyOf = (s: Settings) => text(s.currency) || 'coins';

/** "hp+20&noise=1" or "hasKey" → effects (a bare name adds 1). */
export function parseEffects(src: string): ShopItem['effects'] {
  const out: ShopItem['effects'] = [];
  for (const part of src.split('&')) {
    const p = part.trim();
    if (!p) continue;
    const m = /^([^+\-=]+?)\s*([+\-=])\s*(-?\d+(?:\.\d+)?)$/.exec(p);
    if (m) out.push({ name: m[1].trim(), op: m[2] as '+' | '-' | '=', n: Number(m[3]) });
    else out.push({ name: p, op: '+', n: 1 });
  }
  return out;
}

/** "Potion:5:hp+20, Key:10:hasKey, Sword:50:atk+5:2" → items (a line with no name is left out; a bad price is 0). */
export function parseItems(src: string): ShopItem[] {
  const out: ShopItem[] = [];
  for (const raw of src.split(/[\n\r,;]+/)) {
    const parts = raw.split(':');
    const name = (parts[0] ?? '').trim();
    if (!name) continue;
    const price = Number((parts[1] ?? '').trim());
    const stock = Number((parts[3] ?? '').trim());
    out.push({
      name,
      price: Number.isFinite(price) && price > 0 ? Math.min(999999, price) : 0,
      effects: parseEffects(parts[2] ?? ''),
      stock: Number.isFinite(stock) && stock > 0 ? Math.min(9999, Math.floor(stock)) : 0,
    });
  }
  return out;
}
const itemsOf = (s: Settings) => parseItems(text(s.items));

function createCode(s: Settings): string {
  const items = itemsOf(s);
  return lines(
    `// 🛒 Shop: ${items.length} item${items.length === 1 ? '' : 's'}, paid in ${flat(currencyOf(s))}`,
    `self.vars._shop = { open: false, near: false, tab: 'buy', stock: ${JSON.stringify(items.map((i) => i.stock))}, owned: {}, item: '', price: 0, who: null, hit: [], note: '', noteUntil: 0 };`,
  );
}

/** The shared helpers of the step and tap code: where a variable lives, buy and sell. */
function toolsCode(s: Settings): string {
  const items = itemsOf(s), cur = currencyOf(s);
  const back = num(s.sellBack, 50, 0, 100), undo = s.undo !== false;
  return lines(
    `  const items = ${JSON.stringify(items)};`,
    '  // where a variable is kept: the buyer\'s own, else a game variable',
    '  const home = (who, n) => (who && who.vars && Object.prototype.hasOwnProperty.call(who.vars, n) ? who.vars : game.vars);',
    '  const get = (who, n) => Number(home(who, n)[n]) || 0;',
    '  const put = (who, n, v) => { home(who, n)[n] = v; };',
    '  const say = (t) => { k.note = t; k.noteUntil = game.time + 1.5; game.message(t, 1.5); };',
    '  const buy = (i) => {',
    '    const it = items[i]; if (!it) return;',
    '    k.item = it.name; k.price = it.price;',
    "    if (it.stock > 0 && k.stock[i] <= 0) { say('Sold out: ' + it.name); game.send('sold out', self); return; }",
    `    if (get(k.who, ${q(cur)}) < it.price) { say('Not enough ${flat(cur)}'); game.send('no money', self); return; }`,
    `    put(k.who, ${q(cur)}, get(k.who, ${q(cur)}) - it.price);`,
    '    for (const e of it.effects) put(k.who, e.name, e.op === "+" ? get(k.who, e.name) + e.n : e.op === "-" ? get(k.who, e.name) - e.n : e.n);',
    '    if (it.stock > 0) k.stock[i]--;',
    '    k.owned[it.name] = (k.owned[it.name] || 0) + 1;',
    "    say('Bought ' + it.name); game.send('bought', self);",
    '  };',
    '  const sell = (i) => {',
    '    const it = items[i]; if (!it) return;',
    '    k.item = it.name; k.price = Math.floor(it.price * ' + lit(back) + ' / 100);',
    "    if (!(k.owned[it.name] > 0)) { say('Nothing to sell'); return; }",
    '    k.owned[it.name]--;',
    '    if (it.stock > 0) k.stock[i]++;',
    `    put(k.who, ${q(cur)}, get(k.who, ${q(cur)}) + k.price);`,
    undo ? '    for (const e of it.effects) if (e.op !== "=") put(k.who, e.name, e.op === "+" ? get(k.who, e.name) - e.n : get(k.who, e.name) + e.n);' : '    // (the effect stays)',
    "    say('Sold ' + it.name); game.send('sold', self);",
    '  };',
    "  const rows = () => items.map((it, i) => i).filter((i) => k.tab === 'buy' || k.owned[items[i].name] > 0);",
  );
}

function stepCode(s: Settings): string {
  const reach = num(s.reach, 8, 0, 500), key = text(s.key) || 'E', swap = text(s.swapKey) || 'Tab', close = text(s.closeKey) || 'Escape';
  return lines(
    '// 🛒 Shop: opened by someone arriving (or the key near it); number keys, swap and close keys while open',
    'if (self.vars._shop) {',
    '  const k = self.vars._shop;',
    toolsCode(s),
    `  const users = ${namesIn(s.by).length ? `game.all(${q(namesIn(s.by).join(', '))})` : '[game.controlled]'};`,
    '  let who = null;',
    '  for (const c of users) {',
    '    if (!c || c === self || !c.alive) continue;',
    reach > 0
      ? `    if (self.touches(c) || Math.hypot(c.cx - self.cx, c.cy - self.cy) <= Math.max(self.w, self.h) / 2 + Math.max(c.w, c.h) / 2 + ${lit(reach)}) { who = c; break; }`
      : '    if (self.touches(c)) { who = c; break; }',
    '  }',
    '  const arrived = !!who && !k.near;',
    '  k.near = !!who;',
    `  if (who && !k.open && ${byKey(s) ? `game.keyPressed(${q(key)})` : 'arrived'}) { k.open = true; k.who = who; k.tab = 'buy'; }`,
    '  if (k.open && !who) k.open = false; // walked away',
    '  if (k.open) {',
    '    k.who = who;',
    `    if (game.keyPressed(${q(close)})) k.open = false;`,
    `    else if (game.keyPressed(${q(swap)})) k.tab = k.tab === 'buy' ? 'sell' : 'buy';`,
    '    else {',
    '      const list = rows();',
    '      for (let n = 1; n <= 9; n++) {',
    "        if (!game.keyPressed(String(n)) || n > list.length) continue;",
    "        if (k.tab === 'buy') buy(list[n - 1]); else sell(list[n - 1]);",
    '        break;',
    '      }',
    '    }',
    '  }',
    '}',
  );
}

function tapCode(s: Settings): string {
  return lines(
    '// 🛒 Shop: a tap on the open menu -- a row, a tab, the ✖, or off it',
    'if (self.vars._shop && self.vars._shop.open) {',
    '  const k = self.vars._shop;',
    toolsCode(s),
    '  const P = game.pointerScreen || game.pointer;',
    '  const hit = k.hit.find((h) => P.x >= h.x && P.x <= h.x + h.w && P.y >= h.y && P.y <= h.y + h.h);',
    '  if (!hit) k.open = false;',
    "  else if (hit.act === 'close') k.open = false;",
    "  else if (hit.act === 'buyTab') k.tab = 'buy';",
    "  else if (hit.act === 'sellTab') k.tab = 'sell';",
    "  else if (hit.act === 'row') { if (k.tab === 'buy') buy(hit.i); else sell(hit.i); }",
    '}',
  );
}

function drawCode(s: Settings): string {
  const cur = currencyOf(s), title = text(s.title) || '🛒 Shop', back = num(s.sellBack, 50, 0, 100);
  return lines(
    '// 🛒 Shop: the menu, and the boxes a tap is read against',
    'const k = self.vars._shop;',
    'if (k) {',
    '  k.hit = [];',
    '  if (k.open) {',
    toolsCode(s),
    '    const list = rows();',
    '    const W = Math.min(game.width - 20, 300), rowH = 30, H = 70 + Math.max(1, list.length) * rowH + 24;',
    '    const x = Math.round((game.width - W) / 2), y = Math.max(10, Math.round((game.height - H) / 2));',
    "    draw.alpha = 0.88; draw.rect(x, y, W, H, '#101820', true); draw.alpha = 1;",
    `    draw.text(${q(title)}, x + 10, y + 8, { size: 16, colour: '#ffd166', font: 'rounded', outline: '#000a' });`,
    `    draw.text('💰 ' + get(k.who, ${q(cur)}) + ' ' + ${q(cur)}, x + W - 40, y + 9, { size: 13, colour: '#ffffff', align: 'right', outline: '#000a' });`,
    "    draw.text('✖', x + W - 22, y + 8, { size: 16, colour: '#ff8888' });",
    '    k.hit.push({ act: "close", x: x + W - 30, y: y, w: 30, h: 30 });',
    "    draw.rect(x + 10, y + 34, 100, 24, k.tab === 'buy' ? '#2c5d3a' : '#27313c', true);",
    "    draw.rect(x + 114, y + 34, 100, 24, k.tab === 'sell' ? '#5d4a2c' : '#27313c', true);",
    "    draw.text('BUY', x + 60, y + 46, { size: 13, colour: '#ffffff', align: 'center', valign: 'middle' });",
    `    draw.text('SELL ' + ${lit(back)} + '%', x + 164, y + 46, { size: 13, colour: '#ffffff', align: 'center', valign: 'middle' });`,
    '    k.hit.push({ act: "buyTab", x: x + 10, y: y + 34, w: 100, h: 24 }, { act: "sellTab", x: x + 114, y: y + 34, w: 100, h: 24 });',
    '    if (!list.length) draw.text("Nothing to sell yet", x + 14, y + 70, { size: 13, colour: "#8896a6" });',
    '    list.forEach((i, n) => {',
    '      const it = items[i], ry = y + 64 + n * rowH;',
    "      const left = it.stock > 0 ? (k.tab === 'buy' ? ' x' + k.stock[i] : '') : '';",
    "      const have = k.tab === 'sell' ? ' (own ' + k.owned[it.name] + ')' : '';",
    "      const cost = k.tab === 'buy' ? it.price : Math.floor(it.price * " + lit(back) + ' / 100);',
    "      const out = k.tab === 'buy' && it.stock > 0 && k.stock[i] <= 0;",
    "      draw.rect(x + 8, ry, W - 16, rowH - 4, out ? '#3a2326' : '#1d2a38', true);",
    "      draw.text((n < 9 ? (n + 1) + '. ' : '') + it.name + left + have, x + 14, ry + 5, { size: 14, colour: out ? '#8896a6' : '#ffffff', outline: '#000a' });",
    "      draw.text(cost + '', x + W - 14, ry + 5, { size: 14, colour: '#ffd166', align: 'right', outline: '#000a' });",
    '      k.hit.push({ act: "row", i, x: x + 8, y: ry, w: W - 16, h: rowH - 4 });',
    '    });',
    "    if (game.time < k.noteUntil) draw.text(k.note, x + W / 2, y + H - 16, { size: 13, colour: '#8fe388', align: 'center', valign: 'middle', outline: '#000a' });",
    '  }',
    '}',
  );
}

export const shop: BehaviourDef = {
  id: 'shop',
  icon: '🛒',
  name: 'Shop (buy and sell)',
  group: '🎒 Items',
  what: 'A merchant: walk onto it (or press a key) and a menu of items opens; pay a currency to buy, sell back, with stock counts.',
  words: 'shop store merchant vendor stall market buy sell price prices coins gold currency stock menu trade potion purchase vending machine',
  help: [
    'Put it on a merchant or a stall. List what it sells, one per line: “Potion:5:hp+20”, “Key:10:hasKey”, “Sword:50:atk+5:2” (the last number is the stock; blank means it never runs out).',
    'An effect goes on the buyer’s own variable when it has one (else a game variable): hp+20 adds, hp-5 takes, hp=10 sets, a bare name adds 1. Join several with &.',
    'It’s paid in the currency (default coins). Tap a row or press its number key to buy; the SELL tab gives back a share of the price for what was bought here.',
    'It sends 📨 bought, 📨 sold, 📨 no money and 📨 sold out (_shop.item and _shop.price say which).',
  ],
  settings: [
    { key: 'items', label: 'Items (one per line)', kind: 'text', default: 'Potion:5:hp+20\nKey:10:hasKey', hint: 'Name:price:effect:stock — effect hp+20, hp-5, hp=10 or a name (+1); join with &.' },
    { key: 'currency', label: 'Currency (variable)', kind: 'text', default: 'coins' },
    { key: 'sellBack', label: 'Sells back for (%)', kind: 'number', default: 50, min: 0, max: 100 },
    { key: 'undo', label: 'Undo the effect when sold', kind: 'bool', default: true },
    { key: 'title', label: 'Menu title', kind: 'text', default: '🛒 Shop' },
    { key: 'by', label: 'Used by', kind: 'object', default: '', blank: '🎮 the one the player controls' },
    { key: 'how', label: 'Opens by', kind: 'choice', default: 'walk', options: [['walk', '🚶 walking onto it'], ['key', '⌨️ pressing a key near it']] },
    { key: 'key', label: 'Key', kind: 'text', default: 'E', shown: byKey },
    { key: 'reach', label: 'Near enough (px beyond its edge)', kind: 'number', default: 8, min: 0, max: 500 },
    { key: 'swapKey', label: 'Buy / sell key', kind: 'text', default: 'Tab' },
    { key: 'closeKey', label: 'Close key', kind: 'text', default: 'Escape' },
  ],
  summary: (s) => `${itemsOf(s).length} item${itemsOf(s).length === 1 ? '' : 's'} · ${currencyOf(s)} · ${byKey(s) ? 'key ' + (text(s.key) || 'E') : 'walk on'}`,
  warn: (s) => (!itemsOf(s).length ? 'List something to sell: “Potion:5:hp+20”.' : itemsOf(s).every((i) => i.price <= 0) ? 'Every item is free: give a price after the name.' : null),
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('stepEnd', [code(stepCode(s))]),
    event('tapScreen', [code(tapCode(s))]),
    event('drawGui', [code(drawCode(s))]),
  ],
  optional: [
    { key: 'bought', icon: '🛒', label: 'When bought', help: 'Something was bought. _shop.item and _shop.price say what.', make: () => messageEvent('bought', '🛒 Shop sends "bought" to this copy when something is bought.\nWhat: _shop.item, for _shop.price. Your blocks go under this line.') },
    { key: 'sold', icon: '💸', label: 'When sold', help: 'Something was sold back.', make: () => messageEvent('sold', '🛒 Shop sends "sold" to this copy when something is sold back.\nWhat: _shop.item, for _shop.price. Your blocks go under this line.') },
    { key: 'noMoney', icon: '❌', label: 'When not enough money', help: 'A buy was tried without enough of the currency.', make: () => messageEvent('no money', '🛒 Shop sends "no money" to this copy when a buy is tried without enough.\nWhat: _shop.item, costing _shop.price. Your blocks go under this line.') },
    { key: 'soldOut', icon: '📭', label: 'When sold out', help: 'A buy was tried on an item with no stock left.', make: () => messageEvent('sold out', '🛒 Shop sends "sold out" to this copy when an item has no stock left.\nWhat: _shop.item. Your blocks go under this line.') },
  ],
};
