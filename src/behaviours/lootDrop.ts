// behaviours/lootDrop.ts
// ------------------------------------------------------------
// 🎒 LOOT DROP: when it's destroyed (or its ❤️ Health runs out) it drops items from a WEIGHTED TABLE written as one
// line: "coin:60:1-3, potion:10, key:2, nothing:20" (item : weight : how many, "1-3" or "2"; no number: 1).
//
// Each pick of the table is dropped one of two ways (Drops as):
//   📊 straight into a game variable: "coin" adds to the variable coin, a floating "+2 coin" pops up, 📨 "loot" is sent
//   🪙 a PICKUP: a copy of the node named like the item ("coin") pops out, bounces and settles, is pulled toward the
//      player once they come within its magnet radius, and is collected (variable, text, 📨) when it reaches them.
//      (No node of that name in the project: the item goes straight to its variable, so nothing is ever lost.)
// Rarity colours (optional) tint the floating text and the sparkle by how rare the pick is in its table.
//
// A PICKUP's bounce and magnet are this same behaviour on the pickup node, set to "Is a loot pickup" (a pickup placed
// in the room by hand works too: it has its item and amount in its own settings).
//
// The events it makes (all Custom code, each one explained):
//   💀 When destroyed | 📨 "died"   (dropper) rolls the table and drops
//   ✨ When created                  (pickup) its item, amount, colour; a placed pickup is ready at once
//   🔁 Every frame                   (pickup) bounce, magnet, collect
// What a pickup keeps: self.vars._lp = { item, n, colour, rare, z, vz, hx, gx, gy, settled, age, speed }.
// It sends 📨 "loot" to every node when something is picked up or added; what and how many: the game variables
// lootItem and lootAmount.
// ------------------------------------------------------------
import type { BehaviourDef, BehaviourHost, Settings } from './types';
import { code, event, indent, lines, lit, num, q, text } from './make';

const roleOf = (s: Settings) => (s.role === 'pickup' ? 'pickup' : 'drops');
const whenOf = (s: Settings) => (s.when === 'died' ? 'died' : 'destroyed');
const modeOf = (s: Settings) => (s.mode === 'pickup' ? 'pickup' : 'var');
const textOn = (s: Settings) => s.text !== false;
const rarityOn = (s: Settings) => s.rarity === true;
const colourOf = (s: Settings) => /^#[0-9a-f]{3,8}$/i.test(text(s.colour)) ? text(s.colour) : '#ffd34d';
const scatterOf = (s: Settings) => num(s.scatter, 60, 0, 1000);
const magnetOf = (s: Settings) => num(s.magnet, 120, 0, 2000);
const amountOf = (s: Settings) => Math.max(1, Math.round(num(s.amount, 1, 1, 100000)));
/** Most pickups one pick makes (a "coin:60:1-30" is thirty coins at most). GAME TUNING. */
const MOST_PICKUPS = 20;
/** Bounce (GAME TUNING, by feel): gravity px/s², first hop px/s, a hop slower than this ends it, the bounce kept. */
const BOUNCE = { gravity: 900, hop: 300, stop: 60, keep: 0.5, wait: 0.4, pull: 420 };
/** Rarity by a pick's share of the table (%): from the commonest up. GAME TUNING. */
export const RARITIES: { name: string; below: number; colour: string }[] = [
  { name: 'legendary', below: 2, colour: '#ffb020' },
  { name: 'epic', below: 6, colour: '#c77dff' },
  { name: 'rare', below: 15, colour: '#4da6ff' },
  { name: 'uncommon', below: 35, colour: '#6ee06e' },
  { name: 'common', below: Infinity, colour: '#ffffff' },
];
export const rarityOf = (sharePct: number) => RARITIES.find((r) => sharePct < r.below)!;

/** A name code can use as a variable: "gold coin" → gold_coin, "3rd" → _3rd. */
export function varName(name: string): string {
  const n = name.trim().replace(/[^\w$]/g, '_');
  return /^\d/.test(n) ? `_${n}` : n || '_item';
}
/** One line of the table. `name` '' is a chance of nothing. */
export interface LootEntry { name: string; weight: number; min: number; max: number }
/** "coin:60:1-3, potion:10, key:2, nothing:20" → entries (a name once, the first; weight under 0 is 0). */
export function lootTable(v: unknown): LootEntry[] {
  const out: LootEntry[] = [];
  for (const part of text(v as string).split(',')) {
    const [rawName, rawWeight, rawCount] = part.split(':').map((p) => p.trim());
    if (!rawName) continue;
    const nothing = /^(nothing|none|empty)$/i.test(rawName);
    const name = nothing ? '' : rawName;
    if (out.some((e) => e.name === name)) continue;
    const weight = rawWeight === undefined || rawWeight === '' ? 1 : Math.max(0, Math.min(1000000, Number(rawWeight) || 0));
    const m = /^(\d+)\s*(?:(?:-|–|to)\s*(\d+))?$/i.exec(rawCount ?? '');
    const min = m ? Math.max(0, Math.min(100000, Number(m[1]))) : 1;
    const max = m && m[2] !== undefined ? Math.max(min, Math.min(100000, Number(m[2]))) : min;
    out.push({ name, weight, min, max });
  }
  return out;
}
/** How many picks: 2, or a range "1-3" → [least, most]. */
export function picksOf(v: unknown): [number, number] {
  const m = /^\s*(\d+)\s*(?:(?:-|–|to)\s*(\d+))?\s*$/i.exec(text(v as string));
  const a = m ? Math.min(20, Number(m[1])) : 1;
  return [a, m && m[2] !== undefined ? Math.max(a, Math.min(20, Number(m[2]))) : a];
}
const itemsOf = (s: Settings) => lootTable(s.table).filter((e) => e.name && e.weight > 0);

/** The table as baked into code: [name, weight, least, most, colour, variable]. */
function tableLiteral(s: Settings): { json: string; total: number } {
  const all = lootTable(s.table).filter((e) => e.weight > 0);
  const total = all.reduce((a, e) => a + e.weight, 0);
  const rows = all.map((e) => [e.name, e.weight, e.min, e.max,
    rarityOn(s) ? rarityOf((e.weight / total) * 100).colour : colourOf(s), e.name ? varName(e.name) : '']);
  return { json: JSON.stringify(rows), total };
}

function dropCode(s: Settings): string {
  const { json, total } = tableLiteral(s);
  const [lo, hi] = picksOf(s.picks), pickup = modeOf(s) === 'pickup', sc = scatterOf(s);
  const picks = hi > lo ? `${lit(lo)} + Math.floor(Math.random() * ${lit(hi - lo + 1)})` : lit(lo);
  return lines(
    `// 🎒 Loot drop: ${picks.includes('Math') ? `${lo} to ${hi}` : lo} pick${hi === 1 ? '' : 's'} from the table, each by its weight`,
    '// (a row: item, weight, least, most, its colour, its variable; an item "nothing" is a chance of nothing)',
    '{',
    indent(lines(
      `const T = ${json};`,
      'const got = {};',
      `for (let i = ${picks}; i > 0; i--) {`,
      indent(lines(
        `let r = Math.random() * ${lit(total)};`,
        'let hit = null;',
        'for (const e of T) { r -= e[1]; if (r < 0) { hit = e; break; } }',
        'if (!hit || !hit[0]) continue;',
        'let n = hit[2] + Math.floor(Math.random() * (hit[3] - hit[2] + 1));',
        pickup && 'if (n > 0) {',
        pickup && lines(
          `// 🪙 up to ${MOST_PICKUPS} pickups a pick, sharing its count; no such node: the rest goes straight to its variable`,
          `const made = Math.min(n, ${MOST_PICKUPS}), base = Math.floor(n / made), extra = n % made;`,
          'for (let k = 0; k < made; k++) {',
          '  const o = game.spawn(hit[0], self.cx, self.cy);',
          '  if (!o) break;',
          '  const carry = base + (k < extra ? 1 : 0);',
          '  n -= carry;',
          '  o.x = self.cx - o.w / 2; o.y = self.cy - o.h / 2;',
          `  o.vars._lp = { item: hit[0], v: hit[5], n: carry, colour: hit[4], rare: ${rarityOn(s)}, z: 0, vz: ${lit(BOUNCE.hop)} * (0.7 + Math.random() * 0.6), hx: (Math.random() * 2 - 1) * ${lit(sc * 1.2)}, gx: o.x, gy: o.y + Math.random() * 8, settled: false, age: 0, speed: 0 };`,
          '}',
        ),
        pickup && '}',
        'if (n > 0) { const g = got[hit[5]] || (got[hit[5]] = { item: hit[0], n: 0, colour: hit[4] }); g.n += n; }',
      )),
      '}',
      '// 📊 what goes straight to a variable: added, a floating "+2 coin", 📨 "loot"',
      'let row = 0;',
      'for (const key of Object.keys(got)) {',
      '  const g = got[key];',
      '  game.vars[key] = (Number(game.vars[key]) || 0) + g.n;',
      textOn(s) && '  game.pop(\'+\' + g.n + \' \' + g.item, self.cx, self.y - row * 16, g.colour);',
      '  row++;',
      '  game.vars.lootItem = g.item;',
      '  game.vars.lootAmount = g.n;',
      '  game.send(\'loot\');',
      '}',
    )),
    '}',
  );
}

/** 🔁 A pickup: the bounce, the magnet, and the collecting. */
function pickupStep(s: Settings): string {
  const magnet = magnetOf(s);
  return lines(
    `// 🪙 Loot pickup: bounces, settles, and is pulled to the player within ${lit(magnet)} px (${magnet ? 'the magnet' : 'no magnet: only touching collects it'})`,
    '{',
    indent(lines(
      'const p = self.vars._lp;',
      'if (p) {',
      '  const dt = game.dt;',
      '  p.age += dt;',
      '  const P = game.controlled && game.controlled !== self ? game.controlled : null;',
      '  const d = P ? Math.hypot(P.cx - self.cx, P.cy - self.cy) : Infinity;',
      `  const pulled = ${magnet > 0 ? `P && p.age > ${lit(BOUNCE.wait)} && d <= ${lit(magnet)}` : 'false'};`,
      '  if (pulled) {',
      '    // 🧲 it flies to them, faster and faster, and stops bouncing',
      '    p.settled = true; p.z = 0;',
      `    p.speed = Math.min(${lit(BOUNCE.pull)}, p.speed + ${lit(BOUNCE.pull * 2)} * dt);`,
      '    const k = Math.min(1, p.speed * dt / Math.max(1, d));',
      '    p.gx += (P.cx - self.w / 2 - p.gx) * k;',
      '    p.gy += (P.cy - self.h / 2 - p.gy) * k;',
      '  } else if (!p.settled) {',
      '    // ⬆ a hop up (z), gravity, and a bounce that keeps part of its speed',
      `    p.vz -= ${lit(BOUNCE.gravity)} * dt;`,
      '    p.z += p.vz * dt;',
      '    p.gx += p.hx * dt;',
      '    if (p.z <= 0) {',
      '      p.z = 0;',
      `      if (p.vz < -${lit(BOUNCE.stop)}) { p.vz = -p.vz * ${lit(BOUNCE.keep)}; p.hx *= 0.5; } else { p.vz = 0; p.hx = 0; p.settled = true; }`,
      '    }',
      '  }',
      '  self.x = p.gx;',
      '  self.y = p.gy - p.z;',
      '  // 🤲 reached them (or touching)',
      `  if (P && p.age > 0.15 && (self.touches(P) || d < 12)) {`,
      indent(collectCode(s), '    '),
      '  }',
      '}',
    )),
    '}',
  );
}

/** Collected: its variable, the floating text, a sparkle (rare ones), 📨 "loot", gone. `p` is its _lp. */
function collectCode(s: Settings): string {
  return lines(
    '// ✅ picked up: added to its variable, "+1 coin" floats up, 📨 "loot", and it is gone',
    'game.vars[p.v] = (Number(game.vars[p.v]) || 0) + p.n;',
    textOn(s) && 'game.pop(\'+\' + p.n + \' \' + p.item, self.cx, self.y, p.colour);',
    `if (p.rare && p.colour !== ${q('#ffffff')}) game.burst('sparks', self.cx, self.cy, 8, p.colour);`,
    'game.vars.lootItem = p.item;',
    'game.vars.lootAmount = p.n;',
    'self.vars._lp = null;',
    'self.destroy();',
    'game.send(\'loot\');',
  );
}

function pickupCreate(s: Settings): string {
  return lines(
    '// 🪙 Loot pickup: what it is -- a dropper sets this right after it makes it; one placed by hand keeps its own',
    '// item (blank: its node\'s name) and amount, and sits where it is until the player comes near',
    '{',
    '  const item = ' + q(text(s.item)) + ' || self.name;',
    `  self.vars._lp = { item, v: item.trim().replace(/[^\\w$]/g, '_').replace(/^(\\d)/, '_$1') || '_item', n: ${lit(amountOf(s))}, colour: ${q(colourOf(s))}, rare: false, z: 0, vz: 0, hx: 0, gx: self.x, gy: self.y, settled: true, age: 0.2, speed: 0 };`,
    '}',
  );
}

export const lootDrop: BehaviourDef = {
  id: 'lootDrop',
  icon: '🎒',
  name: 'Loot drop',
  group: '🎒 Items',
  what: 'Drops items from a weighted table when it dies — added straight to a variable with a floating “+2 coin”, or as pickups that bounce and fly to the player.',
  words: 'loot drop drops table weighted weight chance rarity rare epic legendary coin coins potion key pickup bounce magnet attract collect reward enemy dies destroyed floating text',
  help: [
    'Write what it drops as one line: “coin:60:1-3, potion:10, key:2” — an item, its weight (shares, not percents), and how many (1-3 is a random 1 to 3; no number: 1). “nothing:20” is a chance of nothing.',
    '“Picks” is how many times the table is rolled each time it drops (1-3: a random 1 to 3).',
    'Drops as 📊 a variable: the item is added to the game variable of its name (coin → coin) at once, “+2 coin” floats up, and 📨 “loot” is sent (what: the variables lootItem and lootAmount).',
    'Drops as 🪙 pickups: a copy of the node named like the item (a node called coin) pops out and bounces; give that node this same behaviour set to “Is a loot pickup”, and it is pulled to the player inside its magnet radius and collected. No node of that name: the item goes straight to its variable.',
    'Rarity colours tint the floating text and the sparkle by how rare a pick is in its table: white common, green, blue, purple, gold under 2%.',
    'It drops as it’s 💀 destroyed, or as ❤️ its Health runs out (even if it comes back).',
  ],
  settings: [
    { key: 'role', label: 'This node', kind: 'choice', default: 'drops', options: [['drops', '🎒 drops loot'], ['pickup', '🪙 is a loot pickup (bounces, is pulled to the player)']] },
    { key: 'when', label: 'Drops it', kind: 'choice', default: 'destroyed', shown: (s) => roleOf(s) === 'drops', options: [['destroyed', '💀 when it’s destroyed'], ['died', '❤️ when its ❤️ Health runs out']] },
    { key: 'table', label: 'Table (item:weight:count)', kind: 'text', default: 'coin:60:1-3, potion:10, key:2', blank: 'coin:60:1-3, potion:10, key:2', shown: (s) => roleOf(s) === 'drops', hint: 'Items by weight, with how many: coin:60:1-3. “nothing:20” is a chance of nothing.' },
    { key: 'picks', label: 'Picks (1 or 1-3)', kind: 'text', default: '1', shown: (s) => roleOf(s) === 'drops' },
    { key: 'mode', label: 'Drops as', kind: 'choice', default: 'var', shown: (s) => roleOf(s) === 'drops', options: [['var', '📊 straight into a game variable'], ['pickup', '🪙 pickups that bounce and fly to the player']] },
    { key: 'scatter', label: 'Pickups scatter (px)', kind: 'number', default: 60, min: 0, max: 1000, shown: (s) => roleOf(s) === 'drops' && modeOf(s) === 'pickup' },
    { key: 'item', label: 'Item', kind: 'text', default: '', blank: 'its node’s name', shown: (s) => roleOf(s) === 'pickup', hint: 'Added to the game variable of this name. Dropped by a dropper, it has its own.' },
    { key: 'amount', label: 'Amount (placed by hand)', kind: 'number', default: 1, min: 1, max: 100000, shown: (s) => roleOf(s) === 'pickup' },
    { key: 'magnet', label: 'Magnet radius (px)', kind: 'number', default: 120, min: 0, max: 2000, shown: (s) => roleOf(s) === 'pickup', hint: '0: only touching collects it.' },
    { key: 'text', label: 'Floating “+2 coin” text', kind: 'bool', default: true },
    { key: 'rarity', label: 'Rarity colours', kind: 'bool', default: false, hint: 'Text and sparkle coloured by how rare the pick is in its table.' },
    { key: 'colour', label: 'Text colour', kind: 'text', default: '#ffd34d', shown: (s) => !rarityOn(s) },
  ],
  summary: (s) => roleOf(s) === 'pickup'
    ? [`🪙 pickup${text(s.item) ? ` of ${text(s.item)}` : ''}`, magnetOf(s) ? `magnet ${lit(magnetOf(s))} px` : 'touch only'].join(' · ')
    : [whenOf(s) === 'died' ? '❤️ health out' : '💀 destroyed', itemsOf(s).map((e) => e.name).join(', ') || 'nothing', modeOf(s) === 'pickup' ? '🪙 pickups' : '📊 variables', rarityOn(s) ? 'rarity colours' : ''].filter(Boolean).join(' · '),
  warn: (s, obj) => {
    if (roleOf(s) === 'drops') {
      if (!itemsOf(s).length) return 'It drops nothing: write an item with a weight, like coin:60:1-3.';
      if (whenOf(s) === 'died' && !(obj as BehaviourHost).behaviours?.some((b) => b.id === 'health' && !b.off)) return '❤️ Its Health runs out only with ❤️ Health & damage on it: add that, or drop when it’s destroyed.';
    }
    return null;
  },
  events: (s) => roleOf(s) === 'pickup'
    ? [event('create', [code(pickupCreate(s))]), event('step', [code(pickupStep(s))])]
    : [whenOf(s) === 'died' ? event('message', [code(dropCode(s))], 'died') : event('destroyed', [code(dropCode(s))])],
};
