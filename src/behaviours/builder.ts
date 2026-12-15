// behaviours/builder.ts
// ------------------------------------------------------------
// 🏗 BUILDER: place-and-build mode. Put it on a hidden controller (or the player). Pick something from a list, a ghost
// preview follows the finger / mouse (or the cell in front of the hero), snapped to a grid and tinted green (it fits)
// or red (blocked: a solid tile, something already built there, a "can't build on" node, or too dear). Tap (or press
// the place key) to build it: the node is made on that cell and its cost is taken from a game variable (gold, wood...).
// A second mode, DEMOLISH, takes a built thing down and gives back a share of its cost.
//
// BUILDABLES, one per line (or separated by ;):   Name:cost:node
//     Wall:5:Wall        costs 5, makes a copy of the node "Wall"       (no node: the name is the node)
//     Turret:20:Tower
//
// KEYS (all can be changed; blank turns one off): B turns build mode on / off, 1-9 pick a buildable, Enter places at the
// ghost, X turns demolish on / off (tap a built thing), Escape cancels (build mode off).
//
// It keeps the game variable buildItem = the picked buildable's name ("" when none / off).
// 📨 It tells the copy "built" (_builder.item, _builder.cost), "demolished" (_builder.item, _builder.refund) and
// "cannot afford" (_builder.item, _builder.cost). Only what it built can be demolished.
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._builder = { on, demolish, sel, cell, ok, built, hit })
//   🌇 Every frame, last   the keys, and the ghost's cell and whether it fits
//   👆 When screen tapped  a pick from the row, else build / demolish at the ghost
//   🖌 Draw                the ghost (in the room)
//   🖼 Draw (screen)       the row of buildables and the mode
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

export interface Buildable { name: string; cost: number; node: string }

/** "Wall:5:Wall\nTurret:20:Tower" → buildables (a blank name is left out; at most 9, the ones the number keys reach). */
export function buildList(v: unknown): Buildable[] {
  const out: Buildable[] = [];
  for (const raw of text(v as string).split(/[\n\r;]+/)) {
    const parts = raw.split(':').map((p) => p.trim());
    const name = parts[0];
    if (!name || out.some((o) => o.name === name)) continue;
    const cost = Math.max(0, Math.floor(Number(parts[1])) || 0);
    out.push({ name, cost, node: parts[2] || name });
    if (out.length >= 9) break;
  }
  return out;
}

const itemsOf = (s: Settings) => buildList(s.items);
const cellOf = (s: Settings) => Math.round(num(s.cell, 32, 4, 512));
const refundOf = (s: Settings) => Math.round(num(s.refund, 50, 0, 100));
const currencyOf = (s: Settings) => (text(s.currency) || 'gold').replace(/[^\w$]/g, '_');
const heroAim = (s: Settings) => text(s.aim) === 'hero';
const blockers = (s: Settings) => text(s.blockedBy).split(',').map((n) => n.trim()).filter(Boolean);
const key = (s: Settings, k: string, d: string) => (s[k] === undefined ? d : text(s[k]));

/** The ghost's cell and whether it fits, from the pointer or the hero (shared by the frame and the tap). */
function toolsCode(s: Settings): string {
  const C = cellOf(s), bl = blockers(s);
  return lines(
    `  const items = ${JSON.stringify(itemsOf(s))};`,
    `  const C = ${lit(C)}, cur = ${q(currencyOf(s))};`,
    '  const money = () => Number(game.vars[cur]) || 0;',
    '  const aim = () => {',
    heroAim(s)
      ? lines(
        '    const h = game.controlled;',
        '    if (!h) return null;',
        '    const a = ((h.facingAngle !== undefined ? h.facingAngle : h.facing) || 0) * Math.PI / 180;',
        '    return { x: h.cx + Math.cos(a) * C, y: h.cy - Math.sin(a) * C };',
      )
      : '    return { x: game.pointer.x, y: game.pointer.y };',
    '  };',
    '  const refresh = () => {',
    '    const P = aim();',
    '    if (!P) { k.cell = null; k.ok = false; return; }',
    '    const col = Math.floor(P.x / C), row = Math.floor(P.y / C), x = col * C, y = row * C;',
    '    let ok = true;',
    '    for (const [px, py] of [[x + 1, y + 1], [x + C - 1, y + 1], [x + 1, y + C - 1], [x + C - 1, y + C - 1], [x + C / 2, y + C / 2]]) if (game.solidAt(px, py)) ok = false;',
    '    k.built = k.built.filter((b) => b.inst.alive);',
    '    const here = k.built.find((b) => b.col === col && b.row === row);',
    '    if (here) ok = false;',
    bl.length > 0 && `    if (game.all(${q(bl.join(', '))}).some((o) => o.alive && o.x < x + C && o.x + o.w > x && o.y < y + C && o.y + o.h > y)) ok = false;`,
    '    k.cell = { col, row, x, y, here: here || null };',
    '    k.ok = ok;',
    '  };',
    '  const canPay = () => k.sel >= 0 && money() >= items[k.sel].cost;',
    '  const place = () => {',
    '    if (k.sel < 0 || !k.cell || !k.ok) return;',
    '    const it = items[k.sel];',
    '    k.item = it.name; k.cost = it.cost;',
    "    if (!canPay()) { game.send('cannot afford', self); return; }",
    '    const o = game.spawn(it.node, k.cell.x, k.cell.y);',
    '    if (!o) return;',
    '    o.x = k.cell.x + (C - o.w) / 2; o.y = k.cell.y + (C - o.h) / 2;',
    '    game.vars[cur] = money() - it.cost;',
    '    k.built.push({ inst: o, name: it.name, cost: it.cost, col: k.cell.col, row: k.cell.row });',
    "    game.send('built', self);",
    '    refresh();',
    '  };',
    '  const pull = () => {',
    '    const b = k.cell && k.cell.here;',
    '    if (!b) return;',
    `    const back = Math.floor(b.cost * ${lit(refundOf(s))} / 100);`,
    '    game.vars[cur] = money() + back;',
    '    b.inst.destroy();',
    '    k.built = k.built.filter((x) => x !== b);',
    '    k.item = b.name; k.refund = back;',
    "    game.send('demolished', self);",
    '    refresh();',
    '  };',
    '  const pick = (i) => { if (i < 0 || i >= items.length) return; k.sel = i; k.demolish = false; k.on = true; game.vars.buildItem = items[i].name; };',
    '  const off = () => { k.on = false; k.demolish = false; k.sel = -1; game.vars.buildItem = ""; };',
  );
}

function createCode(s: Settings): string {
  return lines(
    `// 🏗 Builder: ${itemsOf(s).map((x) => x.name).join(', ') || 'nothing to build yet'} (paid in the game variable ${currencyOf(s)})`,
    `self.vars._builder = { on: ${bool(s.startOn) ? 'true' : 'false'}, demolish: false, sel: ${bool(s.startOn) && itemsOf(s).length ? 0 : -1}, cell: null, ok: false, built: [], hit: [], item: '', cost: 0, refund: 0 };`,
    `game.vars.buildItem = ${bool(s.startOn) && itemsOf(s).length ? q(itemsOf(s)[0].name) : "''"};`,
  );
}

function stepCode(s: Settings): string {
  const kb = text(s.buildKey) === '' && s.buildKey !== undefined ? '' : key(s, 'buildKey', 'B');
  const kx = key(s, 'demolishKey', 'X'), kp = key(s, 'placeKey', 'Enter'), kc = key(s, 'cancelKey', 'Escape');
  return lines(
    '// 🏗 Builder: the keys, then where the ghost is and whether it fits',
    'if (self.vars._builder) {',
    '  const k = self.vars._builder;',
    toolsCode(s),
    kb && `  if (game.keyPressed(${q(kb)})) { if (k.on) off(); else pick(k.sel >= 0 ? k.sel : 0); }`,
    kx && `  if (k.on && game.keyPressed(${q(kx)})) { k.demolish = !k.demolish; }`,
    kc && `  if (k.on && game.keyPressed(${q(kc)})) off();`,
    '  if (k.on) {',
    '    for (let n = 1; n <= 9 && n <= items.length; n++) if (game.keyPressed(String(n))) pick(n - 1);',
    '    refresh();',
    kp && `    if (game.keyPressed(${q(kp)})) { if (k.demolish) pull(); else place(); }`,
    '  } else k.cell = null;',
    '}',
  );
}

function tapCode(s: Settings): string {
  return lines(
    '// 🏗 Builder: a tap on the row picks; any other tap builds (or demolishes) at the ghost',
    'if (self.vars._builder && self.vars._builder.on) {',
    '  const k = self.vars._builder;',
    toolsCode(s),
    '  const P = game.pointerScreen || game.pointer;',
    '  const hit = k.hit.find((h) => P.x >= h.x && P.x <= h.x + h.w && P.y >= h.y && P.y <= h.y + h.h);',
    '  if (hit) {',
    "    if (hit.act === 'item') pick(hit.i);",
    "    else if (hit.act === 'demolish') k.demolish = !k.demolish;",
    "    else if (hit.act === 'cancel') off();",
    '  } else {',
    '    refresh();',
    '    if (k.demolish) pull(); else place();',
    '  }',
    '}',
  );
}

function drawCode(s: Settings): string {
  const C = cellOf(s), items = itemsOf(s);
  return lines(
    '// 🏗 Builder: the ghost on its cell, green where it fits and red where it is blocked or too dear',
    'const k = self.vars._builder;',
    'if (k && k.on && k.cell) {',
    `  const items = ${JSON.stringify(items)};`,
    `  const C = ${lit(C)}, x = k.cell.x, y = k.cell.y;`,
    '  const afford = k.sel < 0 || (Number(game.vars[' + q(currencyOf(s)) + ']) || 0) >= items[k.sel].cost;',
    '  if (k.demolish) {',
    "    const col = k.cell.here ? '#ff9f43' : '#8896a6';",
    '    draw.alpha = 0.35; draw.rect(x, y, C, C, col, true); draw.alpha = 1;',
    '    draw.rect(x, y, C, C, col, false);',
    '  } else {',
    "    const good = k.ok && afford, col = good ? '#2ecc71' : '#ff4d4d';",
    '    if (k.sel >= 0) { draw.alpha = 0.55; draw.sprite(items[k.sel].node, x, y, C, C); }',
    '    draw.alpha = 0.35; draw.rect(x, y, C, C, col, true); draw.alpha = 1;',
    '    draw.rect(x, y, C, C, col, false);',
    '  }',
    '}',
  );
}

function guiCode(s: Settings): string {
  const items = itemsOf(s);
  return lines(
    '// 🏗 Builder: the row of buildables, and the boxes a tap is read against',
    'const k = self.vars._builder;',
    'if (k) {',
    '  k.hit = [];',
    '  if (k.on) {',
    `    const items = ${JSON.stringify(items)}, cur = ${q(currencyOf(s))};`,
    '    const W = 84, H = 34, gap = 4, n = items.length + 2;',
    '    const x0 = Math.round((game.width - (n * W + (n - 1) * gap)) / 2), y = Math.round(game.height - H - 10);',
    '    items.forEach((it, i) => {',
    '      const x = x0 + i * (W + gap), on = !k.demolish && k.sel === i, poor = (Number(game.vars[cur]) || 0) < it.cost;',
    "      draw.alpha = 0.88; draw.rect(x, y, W, H, on ? '#2c5d3a' : '#101820', true); draw.alpha = 1;",
    "      draw.rect(x, y, W, H, on ? '#8fe388' : '#5a6878', false);",
    "      draw.text(it.name, x + W / 2, y + 11, { size: 12, colour: '#ffffff', align: 'center', valign: 'middle', outline: '#000a' });",
    "      draw.text(it.cost + ' ' + cur, x + W / 2, y + 25, { size: 11, colour: poor ? '#ff8888' : '#ffd166', align: 'center', valign: 'middle', outline: '#000a' });",
    "      k.hit.push({ act: 'item', i, x, y, w: W, h: H });",
    '    });',
    '    const dx = x0 + items.length * (W + gap), cx = dx + W + gap;',
    "    draw.alpha = 0.88; draw.rect(dx, y, W, H, k.demolish ? '#5d4a2c' : '#101820', true); draw.alpha = 1;",
    "    draw.rect(dx, y, W, H, k.demolish ? '#ff9f43' : '#5a6878', false);",
    `    draw.text('🔨 Demolish', dx + W / 2, y + H / 2, { size: 12, colour: '#ffffff', align: 'center', valign: 'middle', outline: '#000a' });`,
    "    k.hit.push({ act: 'demolish', x: dx, y, w: W, h: H });",
    "    draw.alpha = 0.88; draw.rect(cx, y, W, H, '#101820', true); draw.alpha = 1;",
    "    draw.rect(cx, y, W, H, '#5a6878', false);",
    "    draw.text('✖ Done', cx + W / 2, y + H / 2, { size: 12, colour: '#ffffff', align: 'center', valign: 'middle', outline: '#000a' });",
    "    k.hit.push({ act: 'cancel', x: cx, y, w: W, h: H });",
    '  }',
    '}',
  );
}

export const builder: BehaviourDef = {
  id: 'builder',
  icon: '🏗',
  name: 'Builder (place and build)',
  group: '🎒 Items',
  what: 'Build mode: pick a buildable, a green / red ghost follows the finger on a grid, tap to place it (paying its cost); demolish gives back a share.',
  words: 'builder build building place placing construct construction ghost preview grid snap cell structure wall tower demolish destroy refund cost gold wood buildable base tycoon tower defense',
  help: [
    'List what can be built, one per line: “Wall:5:Wall”, “Turret:20:Tower” (name : cost : the node it makes; no node means the name is the node).',
    'The cost is taken from a game variable (default gold; Currency says which). Press B (or start it on) for build mode, then tap a buildable in the row or press 1-9.',
    'A ghost follows the finger / mouse (or the cell in front of the hero) snapped to the grid: green where it fits, red where it is blocked (a solid tile, something already built there, a node in “Can’t build on”) or too dear. Tap or press Enter to place it.',
    'Demolish (the row’s button or X): tap something you built to take it down and get a share of its cost back. Escape (or ✖ Done) ends build mode.',
    'It sends 📨 built, 📨 demolished and 📨 cannot afford (_builder.item, _builder.cost / _builder.refund). The game variable buildItem holds the picked name.',
  ],
  settings: [
    { key: 'items', label: 'Buildables (Name:cost:node)', kind: 'text', default: 'Wall:5:Wall\nTurret:20:Tower', hint: 'One per line. Up to 9.' },
    { key: 'currency', label: 'Cost is paid from (game variable)', kind: 'text', default: 'gold', hint: 'gold, wood, stone...' },
    { key: 'cell', label: 'Grid cell size (px)', kind: 'number', default: 32, min: 4, max: 512 },
    { key: 'aim', label: 'The ghost follows', kind: 'choice', default: 'pointer', options: [['pointer', '👆 the finger / mouse'], ['hero', '🎮 the cell in front of the hero']] },
    { key: 'refund', label: 'Demolish gives back (%)', kind: 'number', default: 50, min: 0, max: 100 },
    { key: 'blockedBy', label: 'Can’t build on (nodes)', kind: 'text', default: '', blank: 'nothing extra', hint: 'Nodes that block a cell, e.g. Water, Player.' },
    { key: 'startOn', label: 'Starts in build mode', kind: 'bool', default: false },
    { key: 'buildKey', label: 'Build mode key', kind: 'text', default: 'B' },
    { key: 'placeKey', label: 'Place key', kind: 'text', default: 'Enter' },
    { key: 'demolishKey', label: 'Demolish key', kind: 'text', default: 'X' },
    { key: 'cancelKey', label: 'Cancel key', kind: 'text', default: 'Escape' },
  ],
  summary: (s) => `${itemsOf(s).length} buildable${itemsOf(s).length === 1 ? '' : 's'}: ${itemsOf(s).map((x) => x.name).join(', ')} · ${currencyOf(s)} · grid ${cellOf(s)} · refund ${refundOf(s)}%`,
  warn: (s) => (!itemsOf(s).length ? 'List something to build: “Wall:5:Wall”.' : null),
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('stepEnd', [code(stepCode(s))]),
    event('tapScreen', [code(tapCode(s))]),
    event('draw', [code(drawCode(s))]),
    event('drawGui', [code(guiCode(s))]),
  ],
  optional: [
    { key: 'built', icon: '🏗', label: 'When built', help: 'Something was built. _builder.item and _builder.cost say what.', make: () => messageEvent('built', '🏗 Builder sends "built" to this copy when something is placed.\nWhat: _builder.item, for _builder.cost. Your blocks go under this line.') },
    { key: 'demolished', icon: '🔨', label: 'When demolished', help: 'Something was taken down. _builder.refund is what came back.', make: () => messageEvent('demolished', '🏗 Builder sends "demolished" to this copy when something is taken down.\nWhat: _builder.item, refund _builder.refund. Your blocks go under this line.') },
    { key: 'cannotAfford', icon: '❌', label: 'When too dear', help: 'A build was tried without enough of the currency.', make: () => messageEvent('cannot afford', '🏗 Builder sends "cannot afford" to this copy when a build is tried without enough.\nWhat: _builder.item, costing _builder.cost. Your blocks go under this line.') },
  ],
};
