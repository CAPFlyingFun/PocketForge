// behaviours/colonyNest.ts
// ------------------------------------------------------------
// 🪺 COLONY NEST: the nest side of 🐜 Colony workers. Put it on the NEST node. It
//   🥚 HATCHES new workers: when the shared stockpile (the game variable colonyFood that foragers fill) holds the
//      food cost, the cooldown is over and the colony is under its population cap, it takes the cost out of the
//      stockpile and makes one worker (game.spawn) beside the nest. The worker node(s) to hatch are a list: each
//      one is a node with 🐜 Colony workers on it and its own job, so "Forager, Soldier, Builder" rotates the jobs
//      (or picks one at random, or always the first).
//   🫐 REGROWS FOOD: name the food node and a respawn time (a setting, 0 = off). Each time one is eaten (the count
//      falls under what the room started with, or under "food to keep") a timer starts; when it ends a new one is
//      made at a random FREE spot (not on a solid tile, not on the nest or other food), in the room or within a radius
//      of the nest.
//
// It tells the nest copy 📨 "hatched" (a worker was made) and "regrown" (a food was made).
// What it keeps about the copy: self.vars._nest { t (hatch clock), n (hatched so far), seen (food wanted), grow (timers) }.
// It never edits colony.ts: the workers' own behaviour is untouched; this one only spends the stockpile and makes copies.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, indent, lines, liveCode, messageEvent, num, q, text } from './make';

const stockOf = (s: Settings) => { const n = text(s.stockpile).replace(/[^\w$]/g, '_'); return !n ? 'colonyFood' : /^\d/.test(n) ? `_${n}` : n; };
const namesOf = (v: unknown) => text(v as string).split(',').map((n) => n.trim()).filter(Boolean);
const ORDERS = ['rotate', 'random', 'first'] as const;
const orderOf = (s: Settings) => (ORDERS as readonly string[]).includes(String(s.order)) ? String(s.order) : 'rotate';
const START = '{ t: 0, n: 0, seen: -1, grow: [] }';

function numbersCode(s: Settings): string {
  const L = (key: string, fb: number, min: number, max: number) => liveCode(s[key], fb, min, max);
  return lines(
    `const kCost = ${L('cost', 5, 0, 1000000)};`,
    `const kCool = ${L('cooldown', 5, 0.05, 3600)};`,
    `const kMax = ${L('maxPop', 20, 0, 100000)};`,
    `const kRing = ${L('ring', 8, 0, 10000)};`,
    `const kRegrow = ${L('foodRespawn', 0, 0, 3600)};`,
    `const kArea = ${L('foodArea', 0, 0, 100000)};`,
    `const kKeep = ${L('foodKeep', 0, 0, 100000)};`,
  );
}

function createCode(s: Settings): string {
  return lines(
    '// 🪺 Colony nest: its hatch clock, how many it has hatched, the food it wants kept, the food timers',
    `self.vars._nest = ${START};`,
    `self.vars._nest.t = ${liveCode(s.first, 5, 0, 3600)};`,
  );
}

function stepEndCode(s: Settings): string {
  const stock = stockOf(s), workers = namesOf(s.worker), food = text(s.food), order = orderOf(s);
  const popNames = namesOf(s.population).length ? namesOf(s.population) : workers;
  return lines(
    '// 🪺 Colony nest: hatch a worker when it can afford one; keep the food bushes growing back',
    '{',
    '  const nn = self.vars._nest || (self.vars._nest = ' + START + ');',
    indent(numbersCode(s)),
    '  const dt = Math.max(game.dt, 1 / 240);',
    workers.length
      ? lines(
        '  // 🥚 hatching',
        '  nn.t = Math.max(0, nn.t - dt);',
        `  const stock = Number(game.vars[${q(stock)}]) || 0;`,
        `  const pop = game.all(${q(popNames.join(', '))}).length;`,
        '  if (nn.t <= 0 && stock >= kCost && pop < kMax) {',
        `    const kinds = ${JSON.stringify(workers)};`,
        order === 'random' ? '    const kind = kinds[Math.floor(Math.random() * kinds.length)];'
          : order === 'first' ? '    const kind = kinds[0];'
            : '    const kind = kinds[nn.n % kinds.length];',
        '    const a = Math.random() * Math.PI * 2;',
        '    const o = game.spawn(kind, self.cx, self.cy);',
        '    if (o) {',
        '      o.x = self.cx + Math.cos(a) * (self.w / 2 + kRing + o.w / 2) - o.w / 2;',
        '      o.y = self.cy + Math.sin(a) * (self.h / 2 + kRing + o.h / 2) - o.h / 2;',
        `      game.vars[${q(stock)}] = stock - kCost;`,
        '      nn.n++;',
        '      nn.t = kCool;',
        '      o.vars.hatchedBy = self.id;',
        "      game.send('hatched', self);",
        '    }',
        '  }',
      )
      : '  // (no worker node named: nothing hatches)',
    food
      ? lines(
        '  // 🫐 food that grows back',
        `  const bushes = game.all(${q(food)}).length;`,
        '  if (nn.seen < 0) nn.seen = kKeep > 0 ? kKeep : bushes;',
        '  else if (kKeep > 0) nn.seen = kKeep;',
        '  if (kRegrow > 0) {',
        '    // one timer for each food missing',
        '    while (bushes + nn.grow.length < nn.seen) nn.grow.push(kRegrow);',
        '    for (let i = nn.grow.length - 1; i >= 0; i--) {',
        '      nn.grow[i] -= dt;',
        '      if (nn.grow[i] > 0) continue;',
        `      const f = game.spawn(${q(food)}, 0, 0);`,
        '      if (!f) { nn.grow.splice(i, 1); continue; }',
        '      // a random free spot: no solid tile under it, not on the nest or other food',
        '      let ok = false;',
        '      for (let k = 0; k < 40 && !ok; k++) {',
        '        if (kArea > 0) { const a = Math.random() * Math.PI * 2, r = Math.random() * kArea; f.x = self.cx + Math.cos(a) * r - f.w / 2; f.y = self.cy + Math.sin(a) * r - f.h / 2; }',
        '        else { f.x = Math.random() * Math.max(0, game.width - f.w); f.y = Math.random() * Math.max(0, game.height - f.h); }',
        '        f.x = Math.max(0, Math.min(game.width - f.w, f.x)); f.y = Math.max(0, Math.min(game.height - f.h, f.y));',
        '        const solid = game.solidAt && [[f.x, f.y], [f.x + f.w, f.y], [f.x, f.y + f.h], [f.x + f.w, f.y + f.h], [f.cx, f.cy]].some((p) => game.solidAt(p[0], p[1]));',
        '        const hit = f.touches(self) || game.all(' + q(food) + ').some((o) => o !== f && f.touches(o));',
        '        ok = !solid && !hit;',
        '      }',
        '      nn.grow.splice(i, 1);',
        "      game.send('regrown', self);",
        '    }',
        '  }',
      )
      : '  // (no food named: nothing regrows)',
    '}',
  );
}

function roomStartCode(s: Settings): string {
  return lines(
    '// 🪺 Colony nest: a room starts: the clock again, the food counted afresh',
    '{',
    `  self.vars._nest = ${START};`,
    `  self.vars._nest.t = ${liveCode(s.first, 5, 0, 3600)};`,
    '}',
  );
}

export const colonyNest: BehaviourDef = {
  id: 'colonyNest',
  icon: '🪺',
  name: 'Colony nest',
  group: '🧠 Thinking (AI)',
  what: 'A nest that hatches new workers from the colony’s food stockpile, and food bushes that grow back after they are eaten.',
  words: 'colony nest hatch hatching egg eggs spawn workers population stockpile food cost cooldown respawn regrow bush bushes berries hive anthill base rts economy',
  help: [
    'Put it on the NEST node, next to 🐜 Colony workers on the ants. The ants’ foragers fill the stockpile (a game variable, colonyFood); the nest spends it.',
    '🥚 Every cooldown, if the stockpile holds the food cost and there are fewer workers than the population cap, it takes the cost out and makes one worker beside the nest. Name the worker node(s) to hatch: “Forager, Soldier, Builder” hatches each job in turn (or at random, or always the first). Each of those nodes has 🐜 Colony workers with its own job.',
    '👥 The population is counted from the copies in the room (the worker nodes, or the list you give).',
    '🫐 Food that regrows: name the food node and a time in seconds. Each time one is eaten, a timer starts and a new one appears at a random free spot (not on a wall, the nest or other food), anywhere in the room or within a radius of the nest. Set it to 0 to switch that off.',
    'It tells the nest 📨 hatched and regrown: add those events with one tap for a sound or a puff.',
  ],
  settings: [
    { key: 'worker', label: 'Worker nodes to hatch', kind: 'object', default: '', blank: 'none', hint: 'A list works: “Forager, Soldier, Builder” (each a node with 🐜 Colony workers).' },
    { key: 'order', label: 'Which one next', kind: 'choice', default: 'rotate', options: [['rotate', '🔁 in turn'], ['random', '🎲 at random'], ['first', '1️⃣ always the first']] },
    { key: 'stockpile', label: 'Stockpile variable', kind: 'text', default: 'colonyFood', blank: 'colonyFood', hint: 'The game variable the foragers fill (same as on the workers).' },
    { key: 'cost', label: 'Food cost of a worker', kind: 'number', live: true, default: 5, min: 0, max: 1000000 },
    { key: 'cooldown', label: 'Hatches at most every (s)', kind: 'number', live: true, default: 5, min: 0.05, max: 3600 },
    { key: 'first', label: 'First hatch after (s)', kind: 'number', live: true, default: 5, min: 0, max: 3600 },
    { key: 'maxPop', label: 'Most workers alive', kind: 'number', live: true, default: 20, min: 0, max: 100000 },
    { key: 'population', label: 'Count as population', kind: 'object', default: '', blank: 'the worker nodes', hint: 'Which nodes count toward the cap.' },
    { key: 'ring', label: 'Hatches this far from the nest (px)', kind: 'number', live: true, default: 8, min: 0, max: 10000 },
    { key: 'food', label: 'Food that grows back', kind: 'object', default: '', blank: 'none', hint: 'The food node (a bush). A list works.' },
    { key: 'foodRespawn', label: 'Regrows after (s, 0 = off)', kind: 'number', live: true, default: 0, min: 0, max: 3600, shown: (s) => !!text(s.food) },
    { key: 'foodArea', label: 'Regrows within (px of the nest, 0 = anywhere)', kind: 'number', live: true, default: 0, min: 0, max: 100000, shown: (s) => !!text(s.food) },
    { key: 'foodKeep', label: 'Food to keep (0 = as many as at the start)', kind: 'number', live: true, default: 0, min: 0, max: 100000, shown: (s) => !!text(s.food) },
  ],
  summary: (s) => `hatches ${text(s.worker) || 'nothing named'} for ${num(s.cost, 5)} food${text(s.food) && Number(s.foodRespawn) > 0 ? `, ${text(s.food)} regrows in ${num(s.foodRespawn, 0)} s` : ''}`,
  warn: (s) => !text(s.worker) && !text(s.food) ? '🪺 Name the worker node it hatches (or the food that grows back).' : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('stepEnd', [code(stepEndCode(s))]),
    event('roomStart', [code(roomStartCode(s))]),
  ],
  optional: [
    { key: 'hatched', icon: '🥚', label: 'When a worker hatches', help: 'Each hatch: a pop sound, a puff.', shown: () => true, make: () => messageEvent('hatched', '🪺 Colony nest sends "hatched" to this copy when it makes a worker.\nYour blocks go under this line.') },
    { key: 'regrown', icon: '🫐', label: 'When food grows back', help: 'Each regrowth: a sparkle.', shown: (s) => !!text(s.food), make: () => messageEvent('regrown', '🪺 Colony nest sends "regrown" to this copy when a food bush is made again.\nYour blocks go under this line.') },
  ],
};
