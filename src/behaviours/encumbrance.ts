// behaviours/encumbrance.ts
// ------------------------------------------------------------
// ⚖️ ENCUMBRANCE: what it carries WEIGHS something. Past its CAPACITY it is slowed, past its HARD MAX it can't pick up more.
//
// WHAT IT WEIGHS: total carried = the sum over items of  count × weight.
//   🎒 "Its bag" (the default): the list variable 🎒 Inventory keeps (bag): every name in it is one of that item.
//   🎲 "Game variables": each name in the weights list is a GAME variable holding how many there are (like 🎯 Hotbar's slots).
// WEIGHTS, a setting, "wood:2, stone:5, potion:0.5". An item not listed weighs what the 🎒 item type's "weight" number says
// (Game tab › 🎒 Item types), and if it has none, the DEFAULT WEIGHT.
//
// SLOWED: speedScale (☠ Status effects' and 🏃 Move abilities' convention: 1 normal, below 1 slow) is multiplied by a factor
// that is 1 at capacity and falls evenly to the SLOWEST (a share of normal speed) at the hard max -- with no hard max,
// capacity ÷ carried, never under the slowest. This behaviour takes its own factor off again before it puts the new one on,
// so it stacks with other things that scale speedScale (put it BELOW ☠ Status effects if that has "Scale its speed" on).
//
// HARD MAX: it can't pick up more. With 🎒 Inventory, the item that would go over comes straight back out (the bag's own
// "drop item": it is put down in front of it) and the copy is sent 📨 "too heavy". With game variables, a count that went up
// past the hard max is put back to what it was, and 📨 "too heavy" is sent. 0 = no hard max.
//
// What it keeps (Custom code, and readable by yours): self.vars.carried, self.vars.capacity (change it in code for a
// stronger one), self.vars.burdened (true / false), self.vars._enc = { mine (its own speed factor), prev (counts last frame) }.
// It tells the copy 📨 "burdened" the moment it goes over capacity, 📨 "unburdened" the moment it is back under, and
// 📨 "too heavy" when something is refused.
//
// The events it makes (Custom code):
//   ✨ When created                 what it keeps
//   🌇 Every frame, last            carried, the slowing, burdened / unburdened, the hard max (game variables)
//   📨 When it gets "picked up item"  the hard max (its bag)
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, flat, lines, lit, messageEvent, num, q, text } from './make';

export interface Weight { name: string; w: number }

/** "wood:2, stone:5" → weights (a name once; a bad or negative number is left out). */
export function parseWeights(v: unknown): Weight[] {
  const out: Weight[] = [];
  for (const part of text(v as string).split(/[,;\n]+/)) {
    const i = part.lastIndexOf(':');
    if (i < 0) continue;
    const name = part.slice(0, i).trim(), w = Number(part.slice(i + 1).trim());
    if (!name || !Number.isFinite(w) || w < 0 || out.some((o) => o.name === name)) continue;
    out.push({ name, w });
    if (out.length >= 99) break;
  }
  return out;
}

/** A variable name code can use ("Wood stone" → Wood_stone). */
const ident = (n: string) => { const v = n.replace(/[^\w$]/g, '_'); return /^\d/.test(v) ? `_${v}` : v; };

const weightsOf = (s: Settings) => parseWeights(s.weights);
const viaVars = (s: Settings) => text(s.source) === 'vars';
const listOf = (s: Settings) => text(s.list) || 'bag';
const defW = (s: Settings) => num(s.defaultWeight, 1, 0, 9999);
const capOf = (s: Settings) => num(s.capacity, 20, 0, 999999);
const hardOf = (s: Settings) => num(s.hardMax, 0, 0, 999999);
const slowOf = (s: Settings) => num(s.slowest, 30, 0, 100) / 100;

/** The weights as the code reads them: a plain object by name. */
const tableLit = (s: Settings) => JSON.stringify(Object.fromEntries(weightsOf(s).map((x) => [viaVars(s) ? ident(x.name) : x.name, x.w])));

/** Shared: how much one item weighs, and the total. Fills `counts` ({name: n}) and returns the total. */
function toolsCode(s: Settings): string {
  return lines(
    `  const W = ${tableLit(s)}, def = ${lit(defW(s))};`,
    '  const one = (n) => {',
    '    if (Object.prototype.hasOwnProperty.call(W, n)) return W[n];',
    "    const st = typeof game.stat === 'function' ? Number(game.stat(n, 'weight', -1)) : -1;",
    '    return st >= 0 ? st : def;',
    '  };',
    viaVars(s)
      ? lines(
        '  const names = Object.keys(W);',
        '  const tally = () => { const c = {}; for (const n of names) c[n] = Math.max(0, Math.floor(Number(game.vars[n]) || 0)); return c; };',
      )
      : lines(
        `  const tally = () => { const c = {}; for (const n of game.listOf(${q(listOf(s))}, self)) { const k = String(n); c[k] = (c[k] || 0) + 1; } return c; };`,
      ),
    '  const total = (c) => { let t = 0; for (const n in c) t += c[n] * one(n); return Math.round(t * 1000) / 1000; };',
  );
}

const createCode = (s: Settings) => lines(
  `// ⚖️ Encumbrance: carried = count × weight (${viaVars(s) ? 'game variables' : `the bag "${flat(listOf(s))}"`}); slowed over capacity ${lit(capOf(s))}${hardOf(s) > 0 ? `, nothing more over ${lit(hardOf(s))}` : ''}`,
  `self.vars.capacity = ${lit(capOf(s))};`,
  'self.vars.carried = 0;',
  'self.vars.burdened = false;',
  'self.vars._enc = { mine: 1, prev: null, told: -9 };',
);

function stepCode(s: Settings): string {
  const hard = hardOf(s), slowest = slowOf(s);
  return lines(
    '// ⚖️ Encumbrance: weigh what it carries, slow it past its capacity, tell it when that changes',
    'if (self.vars._enc) {',
    '  const e = self.vars._enc;',
    '  if (e.scaled) { if (self.hspeed === e.setH) self.hspeed = e.rawH; if (self.vspeed === e.setV) self.vspeed = e.rawV; e.scaled = false; }',
    toolsCode(s),
    '  let c = tally();',
    viaVars(s) && hard > 0 && '  // game variables: a count that went up past the hard max is put back to what it was',
    viaVars(s) && hard > 0 && '  if (e.prev && total(c) > ' + lit(hard) + ') {',
    viaVars(s) && hard > 0 && '    let went = false;',
    viaVars(s) && hard > 0 && '    for (const n of names) if (c[n] > (e.prev[n] || 0)) { game.vars[n] = e.prev[n] || 0; went = true; }',
    viaVars(s) && hard > 0 && '    c = tally();',
    viaVars(s) && hard > 0 && "    if (went) game.send('too heavy', self);",
    viaVars(s) && hard > 0 && '  }',
    '  const carried = total(c);',
    '  e.prev = c;',
    '  self.vars.carried = carried;',
    '  const cap = Math.max(0, Number(self.vars.capacity) || 0);',
    `  const hard = ${lit(hard)}, slowest = ${lit(slowest)};`,
    '  // 1 at capacity, falling evenly to the slowest at the hard max (no hard max: capacity ÷ carried)',
    '  let f = 1;',
    '  if (carried > cap) f = hard > cap ? 1 - (1 - slowest) * Math.min(1, (carried - cap) / (hard - cap)) : Math.max(slowest, cap / carried);',
    '  // speedScale is shared: take this behaviour\'s last factor off, put the new one on',
    '  const now = typeof self.vars.speedScale === \'number\' ? self.vars.speedScale : 1;',
    '  if (f !== e.mine || self.vars.speedScale === undefined) { self.vars.speedScale = (e.mine > 0 ? now / e.mine : 1) * f; e.mine = f; }',
    '  const over = carried > cap;',
    '  if (over !== !!self.vars.burdened) { self.vars.burdened = over; game.send(over ? \'burdened\' : \'unburdened\', self); }',
    '}',
  );
}

const scaleCode = () => lines(
  '// ⚖️ its speed, scaled by the load just before the game moves it (given back at "Every frame, last")',
  '{',
  '  const e = self.vars._enc;',
  '  if (e && e.mine > 0 && e.mine < 1) {',
  '    e.rawH = self.hspeed; e.rawV = self.vspeed;',
  '    self.hspeed *= e.mine; if (!self.vars._plat) self.vspeed *= e.mine;',
  '    e.setH = self.hspeed; e.setV = self.vspeed; e.scaled = true;',
  '  }',
  '}',
);

function pickedCode(s: Settings): string {
  const hard = hardOf(s);
  return lines(
    '// ⚖️ Encumbrance: 📨 "picked up item": over the hard max, the item comes straight back out',
    `if (self.vars._enc && ${lit(hard)} > 0) {`,
    toolsCode(s),
    `  if (total(tally()) > ${lit(hard)}) {`,
    "    if (self.vars._bag) game.send('drop item', self);",
    `    else { const bag = game.listOf(${q(listOf(s))}, self); bag.pop(); }`,
    "    game.send('too heavy', self);",
    '  }',
    '}',
  );
}

export const encumbrance: BehaviourDef = {
  id: 'encumbrance',
  icon: '⚖️',
  name: 'Encumbrance (carry weight)',
  group: '🎒 Items',
  what: 'What it carries has weight: slowed over its capacity, and it can’t pick up more past a hard max.',
  words: 'encumbrance carry weight weights heavy heaviness burden burdened overencumbered capacity limit slowed slow weight limit too heavy strength load pack inventory',
  help: [
    'Total carried = every item’s count × its weight. Weights: “wood:2, stone:5”; an item not listed weighs its 🎒 item type’s “weight” number, or the default weight.',
    'It reads 🎒 Inventory’s bag (every name in the list is one of that item), or — pick “Game variables” — a game variable for each name in the weights (like the 🎯 Hotbar’s slots).',
    'Over the capacity it is slowed: it multiplies speedScale (☠ Status effects’ and 🏃 Move abilities’ convention) by a factor that is 1 at capacity and falls evenly to the slowest speed at the hard max.',
    'Past the hard max it can’t take more: the item comes straight back out of the bag (put down in front of it), or the game variable is put back; it is sent 📨 too heavy. 0 = no hard max.',
    'It keeps self.vars.carried and self.vars.capacity (change capacity in code for a stronger one) and sends 📨 burdened / unburdened when it goes over or back under.',
  ],
  settings: [
    { key: 'source', label: 'What it weighs', kind: 'choice', default: 'bag', options: [['bag', '🎒 the items in its bag (a list)'], ['vars', '🎲 game variables (counts)']] },
    { key: 'list', label: 'Its bag (a list variable’s name)', kind: 'text', default: 'bag', shown: (s) => !viaVars(s), hint: 'The same name as 🎒 Inventory’s.' },
    { key: 'weights', label: 'Weights (name:weight)', kind: 'text', default: 'wood:2, stone:5, potion:0.5', blank: 'wood:2, stone:5', hint: 'An item or game variable and what one weighs. Not listed: its item type’s “weight”, else the default.' },
    { key: 'defaultWeight', label: 'Weight of anything else', kind: 'number', default: 1, min: 0, max: 9999 },
    { key: 'capacity', label: 'Carries easily up to', kind: 'number', default: 20, min: 0, max: 999999 },
    { key: 'hardMax', label: 'Can’t pick up past (0: no limit)', kind: 'number', default: 40, min: 0, max: 999999 },
    { key: 'scale', label: 'Scale its speed', kind: 'bool', default: true, hint: 'Slows 🕹 Top-down / 🏃 Platformer by the load. Untick when ☠ Status effects below already scales by speedScale.' },
    { key: 'slowest', label: 'Slowest speed (% of normal)', kind: 'number', default: 30, min: 0, max: 100 },
  ],
  summary: (s) => `${viaVars(s) ? 'variables' : listOf(s)} · easy to ${lit(capOf(s))}${hardOf(s) > 0 ? ` · max ${lit(hardOf(s))}` : ''} · ${weightsOf(s).length} weight${weightsOf(s).length === 1 ? '' : 's'}`,
  warn: (s) => {
    if (viaVars(s) && !weightsOf(s).length) return '⚖️ Name a game variable and its weight: “wood:2”.';
    if (hardOf(s) > 0 && hardOf(s) < capOf(s)) return '⚖️ The hard max is under the capacity: nothing is carried easily past it.';
    return null;
  },
  events: (s) => [
    event('create', [code(createCode(s))]),
    ...(s.scale !== false && s.scale !== 0 && s.scale !== "false" ? [event("step", [code(scaleCode())])] : []),
    event('stepEnd', [code(stepCode(s))]),
    ...(!viaVars(s) && hardOf(s) > 0 ? [event('message', [code(pickedCode(s))], 'picked up item')] : []),
  ],
  optional: [
    { key: 'burdened', icon: '🐌', label: 'When it gets burdened', help: 'It went over its capacity: say so, play a groan. self.vars.carried is the weight.', make: () => messageEvent('burdened', '⚖️ Encumbrance sends "burdened" to this copy when it goes over its capacity.\nIts weight: carried. Your blocks go under this line.') },
    { key: 'unburdened', icon: '🕊', label: 'When it is no longer burdened', help: 'It is back under its capacity.', make: () => messageEvent('unburdened', '⚖️ Encumbrance sends "unburdened" to this copy when it is back under its capacity.\nYour blocks go under this line.') },
    { key: 'tooHeavy', icon: '🪨', label: 'When it is too heavy to pick up', help: 'Something would go past the hard max and was refused.', make: () => messageEvent('too heavy', '⚖️ Encumbrance sends "too heavy" to this copy when something would take it past its hard max.\nYour blocks go under this line.') },
  ],
};
