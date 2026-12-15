// behaviours/crafting.ts
// ------------------------------------------------------------
// 🔨 CRAFTING: a crafting station (put it on a workbench / furnace). A list of recipes; each takes ingredients, takes
// N seconds (a progress bar over it), then gives its result.
//
// RECIPES, one per line (or separated by commas):   Name: ingredients
//     Plank: 2 Wood                  makes 1 Plank from 2 Wood
//     Axe: 1 Plank + 1 Stone         several ingredients, joined by +
//     Arrow*5: 1 Stick + 1 Flint     "*5" makes 5 of it
// An ingredient is "2 Wood", "2x Wood" or just "Wood" (1).
//
// WHERE THINGS ARE KEPT ("Items are kept in"):
//   🎲 game variables   each item is a game variable holding a number (Wood = 7): taken from it, the result added to it
//   🎒 a bag            the 🎒 Inventory's convention: a list variable of item NAMES (game.listOf("bag", who)), the
//                       bag of who used it (or the player's, or its own)
//
// STARTING A CRAFT: 🚶 someone it's used by (blank: the one the player controls) walks onto it -- it makes the "On
// touch" recipe (blank: the first) -- and/or a game variable (default "craft") is set to a recipe's name: it starts that
// one and clears the variable. One craft at a time; one asked for while busy is ignored.
// The ingredients are taken when it starts; if any is missing, nothing is taken.
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._craft = { busy, t, secs, recipe, who, item, lack })
//   🌇 Every frame, last   a craft asked for? the progress; done: the result is added
//   🖌 Draw                the progress bar over it while it crafts
// It tells the copy 📨 "crafted" (_craft.item is the result) and 📨 "missing" (_craft.item the recipe, _craft.lack what is missing).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

type Recipe = { name: string; make: number; needs: [string, number][] };

const flat = (t: string) => t.replace(/[\r\n\u2028\u2029]+/g, ' ');
const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
const inBag = (s: Settings) => s.where === 'bag';
const secsOf = (s: Settings) => num(s.seconds, 3, 0, 3600);
const bagOf = (s: Settings) => text(s.list) || 'bag';
const varOf = (s: Settings) => text(s.trigger);

/** "Plank: 2 Wood\nAxe*2: 1 Plank + 1 Stone" → recipes (a bad line is left out). */
export function parseRecipes(src: string): Recipe[] {
  const out: Recipe[] = [];
  for (const raw of src.split(/[\n\r,;]+/)) {
    const i = raw.indexOf(':');
    if (i < 0) continue;
    const head = raw.slice(0, i).trim();
    const m = /^(.*?)\s*\*\s*(\d+)$/.exec(head);
    const name = (m ? m[1] : head).trim();
    const make = m ? Math.max(1, Math.min(999, Number(m[2]))) : 1;
    const needs: [string, number][] = [];
    for (const part of raw.slice(i + 1).split('+')) {
      const p = part.trim();
      if (!p) continue;
      const k = /^(\d+)\s*(?:x|×)?\s+(.+)$/i.exec(p) || /^(\d+)\s*[x×]\s*(.+)$/i.exec(p);
      if (k) needs.push([k[2].trim(), Math.max(1, Math.min(999, Number(k[1])))]);
      else needs.push([p, 1]);
    }
    if (name) out.push({ name, make, needs });
  }
  return out;
}
const recipesOf = (s: Settings) => parseRecipes(text(s.recipes));

/** How "what it has of an item" and "take / add" read, as code (`own` = whose bag, an expression). */
function stock(s: Settings) {
  if (inBag(s)) return {
    setup: `const bag = game.listOf(${q(bagOf(s))}, o.who);`,
    have: '(it) => bag.filter((x) => x === it).length',
    take: '(it, n) => { for (let j = 0; j < n; j++) { const at = bag.indexOf(it); if (at >= 0) bag.splice(at, 1); } }',
    give: '(it, n) => { for (let j = 0; j < n; j++) bag.push(it); }',
  };
  return {
    setup: '',
    have: '(it) => Number(game.vars[it]) || 0',
    take: '(it, n) => { game.vars[it] = (Number(game.vars[it]) || 0) - n; }',
    give: '(it, n) => { game.vars[it] = (Number(game.vars[it]) || 0) + n; }',
  };
}

function stepCode(s: Settings): string {
  const rs = recipesOf(s), st = stock(s), tv = varOf(s), key = (n: string) => q(n);
  const table = rs.map((r) => `{ name: ${q(r.name)}, make: ${r.make}, needs: [${r.needs.map(([n, c]) => `[${q(n)}, ${c}]`).join(', ')}] }`);
  const touchName = text(s.touchRecipe);
  return lines(
    '// 🔨 Crafting: a craft asked for? (touch, or the game variable set to a recipe\'s name); the progress; done: the result',
    'if (self.vars._craft) {',
    '  const k = self.vars._craft;',
    `  const recipes = [${table.join(', ')}];`,
    '  const start = (r, who) => {',
    '    if (k.busy || !r) return;',
    '    const o = { who: who || game.controlled || self };',
    st.setup && `    ${st.setup}`,
    `    const have = ${st.have}, take = ${st.take};`,
    '    const lack = r.needs.filter(([it, n]) => have(it) < n).map(([it, n]) => (n - have(it)) + " " + it);',
    "    k.item = r.name;",
    "    if (lack.length) { k.lack = lack.join(', '); game.send('missing', self); return; }",
    '    for (const [it, n] of r.needs) take(it, n);',
    '    k.busy = true; k.t = 0; k.recipe = r; k.who = o.who;',
    '  };',
    tv && lines(
      `  // 🔨 the game variable "${flat(tv)}" set to a recipe's name starts it (and is cleared)`,
      `  const want = String(game.vars[${key(tv)}] ?? '').trim().toLowerCase();`,
      '  if (want && !k.busy) {',
      '    const r = recipes.find((x) => x.name.toLowerCase() === want);',
      `    game.vars[${key(tv)}] = '';`,
      '    if (r) start(r, null); else { k.item = want; k.lack = "no such recipe"; game.send(\'missing\', self); }',
      '  }',
    ),
    bool(s.touch) && lines(
      '  // 🚶 someone walks onto it: the "On touch" recipe',
      `  const users = ${namesIn(s.by).length ? `game.all(${q(namesIn(s.by).join(', '))})` : '[game.controlled]'};`,
      '  let who = null;',
      '  for (const c of users) if (c && c !== self && c.alive && self.touches(c)) { who = c; break; }',
      '  if (who && !k.near) {',
      `    const r = ${touchName ? `recipes.find((x) => x.name.toLowerCase() === ${q(touchName.toLowerCase())})` : 'recipes[0]'};`,
      '    start(r, who);',
      '  }',
      '  k.near = !!who;',
    ),
    '  // ⏳ the progress, then the result',
    '  if (k.busy) {',
    '    k.t += game.dt;',
    `    k.secs = ${lit(secsOf(s))};`,
    '    if (k.t >= k.secs) {',
    '      const r = k.recipe;',
    '      const o = { who: k.who && k.who.alive ? k.who : (game.controlled || self) };',
    st.setup && `      ${st.setup}`,
    `      (${st.give})(r.name, r.make);`,
    '      k.busy = false; k.recipe = null; k.item = r.name;',
    "      game.send('crafted', self);",
    '    }',
    '  }',
    '}',
  );
}

export const crafting: BehaviourDef = {
  id: 'crafting',
  icon: '🔨',
  name: 'Crafting',
  group: '🎒 Items',
  what: 'A crafting station: recipes turn ingredients into something new, taking a few seconds.',
  words: 'crafting craft craftable workbench furnace anvil forge station recipe recipes ingredients make build combine items progress bar',
  help: [
    'Put it on a workbench, furnace or anvil. Write its recipes one per line: “Plank: 2 Wood”, “Axe: 1 Plank + 1 Stone”, “Arrow*5: 1 Stick + 1 Flint” (*5 makes five).',
    'Items are kept in 🎲 game variables (Wood = 7) or in a 🎒 bag (a list of item names, like the 🎒 Inventory’s).',
    'Start a craft by walking onto it (it makes the “On touch” recipe, or the first), or by setting a game variable (default “craft”) to a recipe’s name. The ingredients are taken, a progress bar fills for its seconds, then the result is added.',
    'Something missing: nothing is taken and it sends 📨 missing (_craft.lack says what). Done: 📨 crafted (_craft.item is the result).',
  ],
  settings: [
    { key: 'recipes', label: 'Recipes (one per line)', kind: 'text', default: 'Plank: 2 Wood\nAxe: 1 Plank + 1 Stone', hint: 'Name: 2 Item + 1 Item. Name*3 makes three.' },
    { key: 'where', label: 'Items are kept in', kind: 'choice', default: 'vars', options: [['vars', '🎲 game variables (numbers)'], ['bag', '🎒 a bag (a list of names)']] },
    { key: 'list', label: 'Its bag (list variable)', kind: 'text', default: 'bag', shown: inBag },
    { key: 'seconds', label: 'Takes (seconds)', kind: 'number', default: 3, min: 0, max: 3600 },
    { key: 'trigger', label: 'Game variable that starts a craft', kind: 'text', default: 'craft', hint: 'Set it to a recipe’s name. Blank: not used.' },
    { key: 'touch', label: '🚶 Crafts when walked onto', kind: 'bool', default: true },
    { key: 'touchRecipe', label: 'On touch makes', kind: 'text', default: '', blank: 'the first recipe', shown: (s) => bool(s.touch) },
    { key: 'by', label: 'Used by', kind: 'object', default: '', blank: '🎮 the one the player controls', shown: (s) => bool(s.touch) },
    { key: 'colour', label: 'Progress bar colour', kind: 'text', default: '#ffd34d' },
  ],
  summary: (s) => `${recipesOf(s).length} recipe${recipesOf(s).length === 1 ? '' : 's'} · ${lit(secsOf(s))}s · ${inBag(s) ? '🎒 ' + bagOf(s) : '🎲 vars'}`,
  warn: (s) =>
    !recipesOf(s).length ? 'Write a recipe: “Plank: 2 Wood”.'
      : !bool(s.touch) && !varOf(s) ? 'Nothing can start a craft: turn on touch or name a game variable.'
        : null,
  events: (s) => [
    event('create', [code('// 🔨 Crafting: what it keeps\nself.vars._craft = { busy: false, t: 0, secs: 0, recipe: null, who: null, item: \'\', lack: \'\', near: false };')]),
    event('stepEnd', [code(stepCode(s))]),
    event('draw', [code(lines(
      '// 🔨 the progress bar while it crafts',
      'if (self.vars._craft && self.vars._craft.busy) {',
      '  const k = self.vars._craft;',
      `  draw.bar(self.x, self.y - 12, self.w, 7, Math.min(k.t, k.secs), Math.max(k.secs, 0.001), ${q(text(s.colour) || '#ffd34d')});`,
      '}',
    ))]),
  ],
  optional: [
    { key: 'crafted', icon: '🔨', label: 'When crafted', help: 'A craft finished. _craft.item is the result.', make: () => messageEvent('crafted', '🔨 Crafting sends "crafted" to this copy when a craft finishes.\nThe result: _craft.item. Your blocks go under this line.') },
    { key: 'missing', icon: '❌', label: 'When something is missing', help: 'A craft was asked for without all its ingredients (nothing taken). _craft.lack says what.', make: () => messageEvent('missing', '🔨 Crafting sends "missing" to this copy when a craft is asked for without all its ingredients.\nThe recipe: _craft.item; what is missing: _craft.lack. Your blocks go under this line.') },
  ],
};
