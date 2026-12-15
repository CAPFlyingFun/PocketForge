// behaviours/colony.ts
// ------------------------------------------------------------
// 🐜 COLONY WORKERS: a node that is one worker of a colony, with a JOB. A nest (any node) is its home, and a shared
// STOCKPILE (a game variable, colonyFood) is what the colony has saved up. (Ported in spirit from Ant Scout's colony.js.)
//
//   🧺 FORAGER   finds the nearest food (a node you name) within its search radius, walks to it, picks it up, carries it
//                home, puts it in the stockpile (+ its carry value), then looks for more.
//   🗡 SOLDIER   hunts the nearest enemy (a node you name) within its search radius -- of itself or of the nest -- walks
//                up, and bites it every cooldown (📨 "attack": ❤️ Health & damage there takes the soldier's bite damage).
//                No enemy about: it patrols near the nest.
//   🔨 BUILDER   mends the nest when it's hurt (walks to it, sends it 📨 "heal" every cooldown); nest healthy: it forages.
//
// The events it makes (Custom code, each one explained):
//   ✨ When created             what it keeps (self.vars._colony)
//   🔁 Every frame              walks toward what it decided at the end of the last frame (never through solid tiles)
//   🌇 Every frame, last        looks about, decides, and does: picks up, deposits, bites, mends
//   🚪 When a room starts       forgets what it was doing; its home place is where it is now
//
// 🧠 IT TAKES PART IN THE THINKING BEHAVIOURS' PROTOCOL (wander.ts's header): it says at the end of each frame whether it
// wants to move the copy (self.vars._ai.want) and goes by what the others said, so 🚶 Wander and the rest wait while a
// worker has a job to walk to, and take over when it has none. Like 🤖 Hunter AI it takes the first place ("hunt") in that
// list, so don't put both on one node. It never moves a copy that is dragged, on a 🔲 board, or controlled by the player.
//
// HATCHING (a nest making new workers out of the stockpile) is NOT YET: it needs a behaviour on the NEST, not on a worker.
// Until then, spawn workers with 🌱 Spawner and spend the stockpile with your own blocks (game variable colonyFood).
//
// It tells the copy 📨 "delivered" (food put in the stockpile), "bites" (a bite) and "mends" (it healed the nest).
// What it keeps about a copy: self.vars._colony, self.vars.carrying (what it holds), and with the others self.vars._ai.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, liveCode, messageEvent, num, q, text } from './make';
import { AI_STATE, DROVE, FACE_SETTING, MOVE_BY, ROOM_START, STOPS, faceCode, hasOn, keepOffCode, say } from './wander';
import { gapCode, measureOf } from './pathfinding';

const JOBS = ['forager', 'soldier', 'builder'] as const;
const jobOf = (s: Settings): (typeof JOBS)[number] => (JOBS as readonly string[]).includes(String(s.job)) ? (String(s.job) as (typeof JOBS)[number]) : 'forager';
/** The stockpile's game variable: a name code can use (blank: colonyFood). */
const stockOf = (s: Settings) => { const n = text(s.stockpile).replace(/[^\w$]/g, '_'); return !n ? 'colonyFood' : /^\d/.test(n) ? `_${n}` : n; };
/** The nest's hit points variable (blank: hp); its most is the same name with Max, as ❤️ Health & damage has it. */
const hpOf = (s: Settings) => { const n = text(s.hpName).replace(/[^\w$]/g, '_'); return !n ? 'hp' : /^\d/.test(n) ? `_${n}` : n; };
/** How close (px, edge to edge) counts as touching: to pick up, to deposit, to mend. GAME TUNING. */
const REACH = 6;
/** How close (px, edge to edge) a soldier bites from. */
const BITE_RANGE = 6;

const START = '{ goal: null, carry: 0, cool: 0, spot: null, rest: 0 }';
const C_STATE = `const c = self.vars._colony || (self.vars._colony = ${START});`;

function numbersCode(s: Settings): string {
  const L = (key: string, fb: number, min: number, max: number) => liveCode(s[key], fb, min, max);
  return lines(
    '// its numbers (settings with { } are worked out each frame)',
    `const kSpeed = ${L('speed', 2, 0.1, 30)};`,
    `const kRadius = ${L('radius', 300, 10, 10000)};`,
    `const kCarry = ${L('carry', 1, 0, 1000000)};`,
    `const kBite = ${L('bite', 1, 0, 1000000)};`,
    `const kRepair = ${L('repair', 1, 0, 1000000)};`,
    `const kCool = ${L('cooldown', 1, 0.05, 60)};`,
    `const kPatrol = ${L('patrol', 120, 10, 10000)};`,
  );
}

function createCode(): string {
  return lines(
    '// 🐜 Colony worker: what it keeps -- where it is going, what it carries, its bite\'s cooldown',
    '{',
    indent(AI_STATE),
    `  self.vars._colony = ${START};`,
    '  if (self.vars.carrying === undefined) self.vars.carrying = 0;',
    '}',
  );
}

function stepCode(s: Settings): string {
  return lines(
    '// 🐜 Colony worker: it walks to the place it decided on at the end of the last frame',
    '{',
    indent(AI_STATE),
    indent(C_STATE),
    '  if (ai.want.hunt && c.goal && !self.dragging && !self.onGrid && !self.isControlled) {',
    `    ${DROVE}`,
    indent(keepOffCode({ solid: true, room: true }), '    '),
    indent(MOVE_BY, '    '),
    indent(faceCode(s.face), '    '),
    indent(gapCode(measureOf(s.measure)), '    '),
    indent(numbersCode(s), '    '),
    '    // the goal: a node (it stops when it is touching it) or a place (it stops when it is on it)',
    '    const g = c.goal;',
    '    const t = g.id ? game.instances.find((o) => o.alive && o.id === g.id) : null;',
    '    const most = kSpeed * game.dt * 60;',
    '    let tx = g.x, ty = g.y, left = 0;',
    '    if (t) { tx = t.cx; ty = t.cy; left = gap(t) - REACH_PX * 0.6; }',
    '    else left = Math.hypot(tx - self.cx, ty - self.cy) - 3;',
    '    if (left > 0.01) {',
    '      const d = Math.hypot(tx - self.cx, ty - self.cy) || 1, m = Math.min(most, left);',
    '      const went = moveBy((tx - self.cx) / d * m, (ty - self.cy) / d * m);',
    '      if (went > 0.01) face(game.pointDirection(0, 0, self.hspeed, self.vspeed));',
    '    } else { self.hspeed = 0; self.vspeed = 0; }',
    '  }',
    '}',
  ).replace(/REACH_PX/g, String(REACH));
}

function stepEndCode(s: Settings): string {
  const job = jobOf(s), food = text(s.food), enemy = text(s.enemy), home = text(s.home);
  const stock = stockOf(s), hp = hpOf(s);
  return lines(
    `// 🐜 Colony worker (${job}): what it sees once everything has moved -- and what it does about it`,
    '{',
    indent(AI_STATE),
    indent(C_STATE),
    indent(gapCode(measureOf(s.measure))),
    indent(numbersCode(s)),
    '  const dt = Math.max(game.dt, 1 / 240);',
    '  c.cool = Math.max(0, c.cool - dt);',
    '  c.goal = null;',
    home
      ? `  // 🏠 home: the nearest ${say(home)} (the nest). Not there: where it was made.\n  const nest = game.nearest(${q(home)}, self);`
      : '  // 🏠 home: where it was made (no nest node named)\n  const nest = null;',
    '  const hx = nest ? nest.cx : ai.home.x, hy = nest ? nest.cy : ai.home.y;',
    '  const atHome = () => (nest ? gap(nest) <= ' + REACH + ' : Math.hypot(hx - self.cx, hy - self.cy) <= 12);',
    '  // nearest(name, from): the nearest node of that name within the search radius of the place given',
    '  const nearestTo = (name, px, py) => {',
    '    let best = null, bd = Infinity;',
    '    for (const o of game.all(name)) {',
    '      if (o === self || !o.alive) continue;',
    '      if (Math.hypot(o.cx - px, o.cy - py) > kRadius) continue;',
    '      const d = gap(o);',
    '      if (d < bd) { bd = d; best = o; }',
    '    }',
    '    return best;',
    '  };',
    '  // loiter(): nothing to do: it ambles to a spot near home, rests there a moment, picks another',
    '  const loiter = () => {',
    '    if (c.rest > 0) { c.rest -= dt; return; }',
    '    if (!c.spot || Math.hypot(c.spot.x - self.cx, c.spot.y - self.cy) < 6) {',
    '      if (c.spot) { c.spot = null; c.rest = 0.5 + Math.random() * 1.5; return; }',
    '      const a = Math.random() * Math.PI * 2, r = Math.random() * kPatrol;',
    '      c.spot = { x: hx + Math.cos(a) * r, y: hy + Math.sin(a) * r };',
    '    }',
    '    c.goal = { id: 0, x: c.spot.x, y: c.spot.y };',
    '  };',
    job !== 'soldier' && indent(lines(
      '// forage(): carrying -> home, and put it in the stockpile; else the nearest food -> pick it up',
      'const forage = () => {',
      '  if (c.carry > 0) {',
      '    if (atHome()) {',
      `      game.vars[${q(stock)}] = (Number(game.vars[${q(stock)}]) || 0) + c.carry;`,
      '      c.carry = 0; self.vars.carrying = 0;',
      '      game.send(\'delivered\', self);',
      '    } else c.goal = nest ? { id: nest.id, x: hx, y: hy } : { id: 0, x: hx, y: hy };',
      '    return;',
      '  }',
      food
        ? lines(
          `  const f = nearestTo(${q(food)}, self.cx, self.cy);`,
          '  if (f) {',
          '    if (gap(f) <= ' + REACH + ') { f.destroy(); c.carry = kCarry; self.vars.carrying = kCarry; c.spot = null; }',
          '    else c.goal = { id: f.id, x: f.cx, y: f.cy };',
          '    return;',
          '  }',
        )
        : '  // (no food named: nothing to find)',
      '  loiter();',
      '};',
    )),
    job === 'forager' && '  forage();',
    job === 'soldier' && indent(lines(
      enemy
        ? lines(
          '// 🗡 the nearest enemy near itself, else one threatening the nest',
          `let t = nearestTo(${q(enemy)}, self.cx, self.cy);`,
          `if (!t && nest) t = nearestTo(${q(enemy)}, hx, hy);`,
          'if (t) {',
          '  c.goal = { id: t.id, x: t.cx, y: t.cy };',
          `  if (gap(t) <= ${BITE_RANGE} && c.cool <= 0) {`,
          '    // bite: ❤️ Health & damage on the enemy takes this copy\'s damage variable',
          '    self.vars.damage = kBite;',
          '    c.cool = kCool;',
          '    game.send(\'attack\', t);',
          '    game.send(\'bites\', self);',
          '  }',
          '} else if (!nest || gap(nest) > kPatrol) { if (nest) c.goal = { id: nest.id, x: hx, y: hy }; else loiter(); } else loiter();',
        )
        : '// (no enemy named: it only patrols)\nloiter();',
    )),
    job === 'builder' && indent(lines(
      `// 🔨 the nest's hit points (${hp} and ${hp}Max, as ❤️ Health & damage keeps them): hurt -> go and mend it`,
      `const hurt = nest && nest.vars && Number(nest.vars.${hp}) < Number(nest.vars.${hp}Max);`,
      'if (hurt) {',
      '  c.goal = { id: nest.id, x: hx, y: hy };',
      '  if (gap(nest) <= ' + REACH + ' && c.cool <= 0) {',
      '    self.vars.heal = kRepair;',
      '    c.cool = kCool;',
      '    game.send(\'heal\', nest);',
      '    game.send(\'mends\', self);',
      '  }',
      '} else forage();',
    )),
    '  // it wants to move the copy while it has somewhere to go (it takes the "hunt" place: nothing moves it before it)',
    '  ai.want.hunt = !!c.goal;',
    indent(STOPS),
    '}',
  );
}

function roomStartCode(): string {
  return lines(
    '// 🐜 Colony worker: a room starts: nothing decided yet, home here, nothing carried over',
    '{',
    indent(AI_STATE),
    indent(ROOM_START),
    '  ai.want.hunt = false;',
    `  self.vars._colony = ${START};`,
    '  self.vars.carrying = 0;',
    '}',
  );
}

export const colony: BehaviourDef = {
  id: 'colony',
  icon: '🐜',
  name: 'Colony workers',
  group: '🧠 Thinking (AI)',
  what: 'A worker of a colony with a job: forager (brings food home to the stockpile), soldier (fights enemies) or builder (mends the nest).',
  words: 'colony ant ants worker forager soldier builder nest stockpile food gather carry deliver home defend guard repair mend heal hive bee swarm base rts economy',
  help: [
    'Put it on the node that is one worker (an ant, a bee, a villager) and pick its JOB. Tell it its HOME (the nest node it carries food to and defends) and it plays by itself.',
    '🧺 FORAGER: it finds the nearest FOOD (a node you name) within its search radius, walks to it, picks it up (the food is used up), carries it home and puts it in the shared stockpile: a game variable (colonyFood). Show it with a text block: {colonyFood}. Each trip adds its carry value.',
    '🗡 SOLDIER: it hunts the nearest ENEMY (a node you name) within its search radius, or one coming near the nest, walks up and bites it every cooldown (📨 “attack”: ❤️ Health & damage on the enemy takes the soldier’s bite damage, so give the enemy that). With no enemy about it patrols near the nest.',
    '🔨 BUILDER: when the nest is hurt (its hp is under its hpMax: put ❤️ Health & damage on the nest) it goes there and mends it every cooldown (📨 “heal”). When the nest is fine it forages like a forager.',
    'Not yet: the nest hatching new workers from the stockpile. For now add workers with 🌱 Spawner and spend the stockpile with your own blocks.',
    'It plays nicely with 🚶 Wander and the other thinking behaviours: they wait while the worker has somewhere to go. It tells the copy 📨 delivered, bites and mends: add those events with one tap.',
  ],
  settings: [
    { key: 'job', label: 'Job', kind: 'choice', default: 'forager', options: [['forager', '🧺 forager: brings food home'], ['soldier', '🗡 soldier: fights enemies'], ['builder', '🔨 builder: mends the nest, else forages']] },
    { key: 'home', label: 'Home (the nest)', kind: 'object', default: '', blank: 'where it was made', hint: 'The node it carries food to and defends. The nearest one of that name.' },
    { key: 'food', label: 'Food', kind: 'object', default: '', blank: 'none', hint: 'The node a forager (and a builder) picks up. A list works: “Seed, Crumb”.', shown: (s) => jobOf(s) !== 'soldier' },
    { key: 'enemy', label: 'Enemy', kind: 'object', default: '', blank: 'none', hint: 'The node a soldier hunts. A list works: “Spider, Beetle”.', shown: (s) => jobOf(s) === 'soldier' },
    { key: 'stockpile', label: 'Stockpile variable', kind: 'text', default: 'colonyFood', blank: 'colonyFood', hint: 'The game variable the food goes into (shared by every worker). Show it with {colonyFood}.', shown: (s) => jobOf(s) !== 'soldier' },
    { key: 'hpName', label: 'Nest hit points variable', kind: 'text', default: 'hp', blank: 'hp', hint: 'What a builder reads on the nest (and its most: the same with Max).', shown: (s) => jobOf(s) === 'builder' },
    { key: 'speed', label: 'Walks at (px a frame)', kind: 'number', live: true, default: 2, min: 0.1, max: 30 },
    { key: 'radius', label: 'Looks for food or enemies within (px)', kind: 'number', live: true, default: 300, min: 10, max: 10000 },
    { key: 'carry', label: 'Carries (food a trip)', kind: 'number', live: true, default: 1, min: 0, max: 1000000, shown: (s) => jobOf(s) !== 'soldier' },
    { key: 'bite', label: 'Bite damage', kind: 'number', live: true, default: 1, min: 0, max: 1000000, shown: (s) => jobOf(s) === 'soldier' },
    { key: 'repair', label: 'Mends (hit points a time)', kind: 'number', live: true, default: 1, min: 0, max: 1000000, shown: (s) => jobOf(s) === 'builder' },
    { key: 'cooldown', label: 'Bites or mends every (s)', kind: 'number', live: true, default: 1, min: 0.05, max: 60, shown: (s) => jobOf(s) !== 'forager' },
    { key: 'patrol', label: 'Patrols within (px of home)', kind: 'number', live: true, default: 120, min: 10, max: 10000, hint: 'Where it ambles when it has nothing to do.' },
    { key: 'measure', label: 'Distance is measured', kind: 'choice', default: 'edge', options: [['edge', '▭ edge to edge (the art’s edges)'], ['edgePoint', '◧ its edge to the other’s middle'], ['point', '✛ middle to middle (as GameMaker)']] },
    FACE_SETTING,
  ],
  summary: (s) => {
    const job = jobOf(s);
    return job === 'forager' ? `forager: ${text(s.food) || 'no food named'} → ${text(s.home) || 'its start'}`
      : job === 'soldier' ? `soldier: hunts ${text(s.enemy) || 'nothing named'}, bite ${bool(s.bite) ? num(s.bite, 1) : 1}`
        : `builder: mends ${text(s.home) || 'no nest named'}`;
  },
  warn: (s, obj) =>
    hasOn(obj, 'hunter') ? '🤖 Hunter AI is on it too: both would move it. Take one off.'
      : jobOf(s) === 'builder' && !text(s.home) ? '🔨 A builder needs a Home: the nest it mends.'
        : jobOf(s) === 'soldier' && !text(s.enemy) ? '🗡 Name the enemy it hunts (until then it only patrols).'
          : jobOf(s) !== 'soldier' && !text(s.food) ? '🧺 Name the food it gathers (until then it only ambles about).'
            : null,
  events: (s) => [
    event('create', [code(createCode())]),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(stepEndCode(s))]),
    event('roomStart', [code(roomStartCode())]),
  ],
  optional: [
    { key: 'delivered', icon: '📦', label: 'When it delivers food', help: 'Food put in the stockpile: a plop sound, a +1.', shown: (s) => jobOf(s) !== 'soldier', make: () => messageEvent('delivered', '🐜 Colony workers sends "delivered" to this copy when it puts food in the stockpile.\nYour blocks go under this line.') },
    { key: 'bites', icon: '🦷', label: 'When it bites', help: 'Each bite: a chomp, a spark.', shown: (s) => jobOf(s) === 'soldier', make: () => messageEvent('bites', '🐜 Colony workers sends "bites" to this copy each time a soldier bites (the enemy gets "attack").\nYour blocks go under this line.') },
    { key: 'mends', icon: '🔨', label: 'When it mends the nest', help: 'Each mend: a hammer sound.', shown: (s) => jobOf(s) === 'builder', make: () => messageEvent('mends', '🐜 Colony workers sends "mends" to this copy each time a builder heals the nest (it gets "heal").\nYour blocks go under this line.') },
  ],
};
