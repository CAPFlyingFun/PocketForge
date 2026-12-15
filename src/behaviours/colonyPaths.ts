// behaviours/colonyPaths.ts
// ------------------------------------------------------------
// 🐜🧭 COLONY PATHS: a colony worker that finds its own way. It walks to the nearest FOOD (a node you name), picks it
// up, walks home to the NEST (a node you name) and puts it in the shared stockpile -- round the solid tiles and the
// SOLID nodes you name, by the shortest way (🧭 Pathfinding's way: the room's A*, its smoothing, its "stop a little
// short"), and it finds the way again every N seconds.
//
//   🟢 PHEROMONE TRAIL: a worker carrying food lays a dot behind it, cell by cell. Dots fade over their life. Every
//      worker's A* finds a cell on a trail cheaper (down to 0.4 of a plain cell), so the others prefer to follow the
//      trail -- toward the food it leads to -- unless another way is much shorter. Dots are drawn under everything
//      (one worker draws them all each frame). Trail off: no dots, plain shortest ways.
//
// The way: with no solid nodes named and the trail off, the runtime's own game.findPath (tiles only). Otherwise this
// behaviour's own findWay: the same grid A* (8 directions, never cutting a corner), with the cells under a solid
// node blocked and the trail making cells cheaper. The rest (go(), the smoothing) is pathfinding.ts's goCode.
//
// It takes the "path" place among the thinking behaviours (🧭 Pathfinding's): 🚶 Wander and 🐟 Flock wait while it has
// somewhere to go. It tells the copy 📨 "delivered" and "no way there". It uses the same variables as 🐜 Colony workers
// (colonyFood, carrying): use one or the other on a node.
// What it keeps about a copy: self.vars._cp (carry, goal, its way). The trail is shared: game.vars._trail.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, liveCode, lit, messageEvent, num, q, text } from './make';
import { AI_STATE, DROVE, FACE_SETTING, HOME_AFTER_DRAG, MOVE_BY, ROOM_START, STOPS, CLEAR, aboveCode, faceCode, keepOffCode, overriddenBy, say } from './wander';
import { gapCode, goCode, measureOf } from './pathfinding';

const REACH = 10;
const stockOf = (s: Settings) => { const n = text(s.stockpile).replace(/[^\w$]/g, '_'); return !n ? 'colonyFood' : /^\d/.test(n) ? `_${n}` : n; };
const solidsOf = (s: Settings) => text(s.solid).split(',').map((n) => n.trim()).filter(Boolean).join(', ');
const trailOn = (s: Settings) => s.trail === undefined ? true : bool(s.trail);
const hexOf = (v: unknown): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(v ?? '').trim());
  const n = m ? parseInt(m[1], 16) : 0x7cfc9a;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const colourOf = (s: Settings) => hexOf(s.trailColour).join(', ');

function numbersCode(s: Settings): string {
  const L = (key: string, fb: number, min: number, max: number) => liveCode(s[key], fb, min, max);
  return lines(
    `const kSpeed = ${L('speed', 2, 0.1, 30)};`,
    `const kRepath = ${L('repath', 1, 0.25, 60)};`,
    `const kRadius = ${L('radius', 400, 10, 100000)};`,
    `const kCarry = ${L('carry', 1, 0, 1000000)};`,
    `const kLife = ${L('life', 20, 1, 3600)};`,
    `const kDot = ${L('dot', 12, 4, 64)};`,
  );
}

/** (code) trailV(e): a dot's strength now (its strength when laid, less one life's share a lifetime), 0 when gone. */
const TRAIL_V = 'const trailV = (e) => (e ? Math.max(0, e.s - (game.time - e.t) / kLife) : 0);';

/**
 * (code, after keepOffCode and numbers) findWay(x1, y1, x2, y2): the room's cells A*, as game.findPath answers it (the
 * cells' middles, the first the one it is in; [] when there is no way), round solid tiles AND the nodes named, a cell on
 * the trail cheaper (never under 0.4 of a plain one, so the heuristic stays honest).
 */
function findWayCode(solids: string, trail: boolean): string {
  return lines(
    '// findWay(x1, y1, x2, y2): the shortest way through the room\'s cells (8 directions, never cutting a corner), round',
    `// solid tiles${solids ? ' and the solid nodes' : ''}${trail ? ', a cell on the pheromone trail cheaper' : ''}; [] when there is none`,
    trail && TRAIL_V,
    'const findWay = (x1, y1, x2, y2) => {',
    '  const cols = Math.max(1, Math.ceil(game.width / tile)), rows = Math.max(1, Math.ceil(game.height / tile));',
    '  const cc = (x) => Math.max(0, Math.min(cols - 1, Math.floor(x / tile)));',
    '  const rr = (y) => Math.max(0, Math.min(rows - 1, Math.floor(y / tile)));',
    '  const blk = new Uint8Array(cols * rows), cost = new Float32Array(cols * rows).fill(1);',
    '  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (game.solidAt((c + 0.5) * tile, (r + 0.5) * tile)) blk[r * cols + c] = 1;',
    solids && indent(lines(
      '// (the cells a solid node reaches into, with half of its own size to spare)',
      'const pad = Math.max(0, Math.min(self.w, self.h) / 2 - 0.01);',
      `for (const o of game.all(${q(solids)})) {`,
      '  if (o === self || !o.alive) continue;',
      '  for (let r = rr(o.y - pad); r <= rr(o.y + o.h + pad - 0.01); r++) for (let c = cc(o.x - pad); c <= cc(o.x + o.w + pad - 0.01); c++) blk[r * cols + c] = 1;',
      '}',
    )),
    trail && indent(lines(
      '// (a cell\'s trail: the strongest dot inside it)',
      'const tr = game.vars._trail;',
      'if (tr) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {',
      '  let best = 0;',
      '  for (let gy = Math.floor(r * tile / kDot); gy <= Math.floor(((r + 1) * tile - 0.01) / kDot); gy++)',
      '    for (let gx = Math.floor(c * tile / kDot); gx <= Math.floor(((c + 1) * tile - 0.01) / kDot); gx++) best = Math.max(best, trailV(tr.cells[gx + \',\' + gy]));',
      '  if (best > 0) cost[r * cols + c] = Math.max(0.4, 1 - 0.6 * best);',
      '}',
    )),
    '  const s = rr(y1) * cols + cc(x1), t = rr(y2) * cols + cc(x2);',
    '  blk[s] = 0; blk[t] = 0;',
    '  const g = new Float32Array(cols * rows).fill(Infinity), from = new Int32Array(cols * rows).fill(-1), done = new Uint8Array(cols * rows);',
    `  const unit = ${trail ? '0.4' : '1'};`,
    '  const h = (i) => { const dx = Math.abs((i % cols) - (t % cols)), dy = Math.abs(Math.floor(i / cols) - Math.floor(t / cols)); return unit * (Math.max(dx, dy) + 0.4142 * Math.min(dx, dy)); };',
    '  // (a small binary heap of [f, cell])',
    '  const heap = [];',
    '  const push = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; const x = heap[p]; heap[p] = heap[k]; heap[k] = x; k = p; } };',
    '  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const a = 2 * k + 1, b = a + 1; let m = k; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === k) break; const x = heap[m]; heap[m] = heap[k]; heap[k] = x; k = m; } } return top; };',
    '  g[s] = 0; push(h(s), s);',
    '  while (heap.length) {',
    '    const i = pop()[1];',
    '    if (done[i]) continue;',
    '    done[i] = 1;',
    '    if (i === t) break;',
    '    const c = i % cols, r = Math.floor(i / cols);',
    '    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {',
    '      if (!dx && !dy) continue;',
    '      const nc = c + dx, nr = r + dy;',
    '      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;',
    '      const n = nr * cols + nc;',
    '      if (blk[n] || done[n]) continue;',
    '      if (dx && dy && (blk[r * cols + nc] || blk[nr * cols + c])) continue;',
    '      const ng = g[i] + (dx && dy ? 1.4142 : 1) * cost[n];',
    '      if (ng < g[n]) { g[n] = ng; from[n] = i; push(ng + h(n), n); }',
    '    }',
    '  }',
    '  if (!done[t]) return [];',
    '  const way = [];',
    '  for (let i = t; i >= 0; i = from[i]) way.push({ x: ((i % cols) + 0.5) * tile, y: (Math.floor(i / cols) + 0.5) * tile });',
    '  return way.reverse();',
    '};',
  );
}

/** goCode, with its way asked of findWay (when it is this behaviour's own), the trail kept, and its repath time ours. */
function goCodeHere(own: boolean, trail: boolean): string {
  let c = goCode(true).replace('game.time - p.at > 1', 'game.time - p.at > kRepath');
  if (own) c = c.replace('game.findPath(', 'findWay(');
  // (a trail is followed by its way, never by the straight line that ignores it)
  if (trail) c = c.replace('if (clear(self.cx, self.cy, tx, ty)) {', 'if (false && clear(self.cx, self.cy, tx, ty)) {');
  return c;
}

const START = '{ carry: 0, goal: null, p: { way: null, i: 0, for: null, at: -9 }, last: \'\', noWay: false }';
const C_STATE = `const c = self.vars._cp || (self.vars._cp = ${START});`;

function createCode(): string {
  return lines(
    '// 🐜🧭 Colony paths: what it keeps -- what it carries, where it goes, its way there',
    '{',
    indent(AI_STATE),
    `  self.vars._cp = ${START};`,
    '  if (self.vars.carrying === undefined) self.vars.carrying = 0;',
    '}',
  );
}

function stepCode(s: Settings): string {
  const solids = solidsOf(s), trail = trailOn(s), own = trail || !!solids;
  return lines(
    '// 🐜🧭 Colony paths: it walks its way to the place it decided on at the end of the last frame',
    '{',
    indent(AI_STATE),
    indent(C_STATE),
    `  if (ai.want.path && !(${aboveCode('path')}) && c.goal && !self.dragging && !self.onGrid && !self.isControlled) {`,
    `    ${DROVE}`,
    indent(keepOffCode({ solid: true, avoid: solids || undefined, room: true }), '    '),
    indent(MOVE_BY, '    '),
    indent(CLEAR, '    '),
    indent(faceCode(s.face), '    '),
    indent(gapCode(measureOf(s.measure)), '    '),
    indent(numbersCode(s), '    '),
    own && indent(findWayCode(solids, trail), '    '),
    indent(goCodeHere(own, trail), '    '),
    '    const g = c.goal;',
    '    const t = g.id ? game.instances.find((o) => o.alive && o.id === g.id) : null;',
    '    const most = kSpeed * game.dt * 60;',
    '    let tx = g.x, ty = g.y, left = 0;',
    `    if (t) { tx = t.cx; ty = t.cy; left = gap(t) - ${REACH * 0.6}; }`,
    '    else left = Math.hypot(tx - self.cx, ty - self.cy) - 3;',
    '    if (left > 0.01) {',
    '      const w = go(c.p, tx, ty, Math.min(most, left));',
    '      const went = moveBy(w.dx, w.dy);',
    '      if (went > 0.01) face(game.pointDirection(0, 0, self.hspeed, self.vspeed));',
    '      // (no way to it: it waits where it is, says so once, and keeps looking)',
    '      if (w.how === \'no way\') { if (!c.noWay) { c.noWay = true; game.send(\'no way there\', self); } }',
    '      else c.noWay = false;',
    '    } else { self.hspeed = 0; self.vspeed = 0; }',
    '  }',
    '}',
  );
}

function stepEndCode(s: Settings): string {
  const food = text(s.food), home = text(s.nest), stock = stockOf(s), trail = trailOn(s);
  return lines(
    '// 🐜🧭 Colony paths: what it sees once everything has moved -- pick up, deliver, lay a dot, decide where to go next',
    '{',
    indent(AI_STATE),
    indent(C_STATE),
    indent(HOME_AFTER_DRAG),
    indent(gapCode(measureOf(s.measure))),
    indent(numbersCode(s)),
    '  const tile = (game.roomTiles && game.roomTiles.size) || 40;',
    trail && indent(lines(
      TRAIL_V,
      'const tr = game.vars._trail || (game.vars._trail = { cells: {}, drawn: -1, pruned: 0 });',
      '// (every couple of seconds the dots that have faded are forgotten)',
      'if (game.time - tr.pruned > 2) { tr.pruned = game.time; for (const k in tr.cells) if (trailV(tr.cells[k]) <= 0) delete tr.cells[k]; }',
    )),
    home
      ? `  // 🏠 the nest: the nearest ${say(home)}. Not there: where it was made.\n  const nest = game.nearest(${q(home)}, self);`
      : '  // 🏠 no nest named: where it was made\n  const nest = null;',
    '  const hx = nest ? nest.cx : ai.home.x, hy = nest ? nest.cy : ai.home.y;',
    `  const atHome = nest ? gap(nest) <= ${REACH} : Math.hypot(hx - self.cx, hy - self.cy) <= 12;`,
    '  c.goal = null;',
    '  if (c.carry > 0) {',
    trail && indent(lines(
      '// 🟢 a dot where it is now (a new cell of the trail only): stronger where many have been, to 1',
      'const key = Math.floor(self.cx / kDot) + \',\' + Math.floor(self.cy / kDot);',
      'if (key !== c.last) { c.last = key; tr.cells[key] = { s: Math.min(1, trailV(tr.cells[key]) + 0.4), t: game.time }; }',
    ), '  '),
    '    if (atHome) {',
    `      game.vars[${q(stock)}] = (Number(game.vars[${q(stock)}]) || 0) + c.carry;`,
    '      c.carry = 0; self.vars.carrying = 0; c.p.way = null;',
    '      game.send(\'delivered\', self);',
    '    } else c.goal = nest ? { id: nest.id, x: hx, y: hy } : { id: 0, x: hx, y: hy };',
    '  } else' + (food ? ' {' : ' { /* (no food named: nothing to find) */ }'),
    food && indent(lines(
      '// the nearest food within its radius',
      'let f = null, bd = Infinity;',
      `for (const o of game.all(${q(food)})) { if (o === self || !o.alive) continue; if (Math.hypot(o.cx - self.cx, o.cy - self.cy) > kRadius) continue; const d = gap(o); if (d < bd) { bd = d; f = o; } }`,
      'if (f) {',
      `  if (bd <= ${REACH}) { f.destroy(); c.carry = kCarry; self.vars.carrying = kCarry; c.p.way = null; c.last = ''; c.goal = nest ? { id: nest.id, x: hx, y: hy } : { id: 0, x: hx, y: hy }; }`,
      '  else c.goal = { id: f.id, x: f.cx, y: f.cy };',
      '}',
    ), '  '),
    food && '  }',
    '  // it wants to move the copy while it has somewhere to go (the "path" place: 🧭 Pathfinding\'s)',
    '  ai.want.path = !!c.goal && !self.isControlled;',
    indent(STOPS),
    '}',
  );
}

function drawCode(s: Settings): string {
  return lines(
    '// 🟢 The pheromone trail: a dot a cell, fading with its strength. The first worker drawn each frame draws them all.',
    '{',
    indent(numbersCode(s)),
    '  const tr = game.vars._trail;',
    '  if (tr && tr.drawn !== game.time) {',
    '    tr.drawn = game.time;',
    '    for (const k in tr.cells) {',
    '      const e = tr.cells[k], v = e.s - (game.time - e.t) / kLife;',
    '      if (v <= 0.02) continue;',
    '      const p = k.split(\',\');',
    `      draw.circle((Number(p[0]) + 0.5) * kDot, (Number(p[1]) + 0.5) * kDot, kDot * (0.22 + 0.2 * v), 'rgba(${colourOf(s)}, ' + (0.15 + 0.6 * v).toFixed(2) + ')');`,
    '    }',
    '  }',
    '}',
  );
}

function roomStartCode(): string {
  return lines(
    '// 🐜🧭 Colony paths: a room starts: nothing carried, nowhere to go, its way forgotten',
    '{',
    indent(AI_STATE),
    indent(ROOM_START),
    '  ai.want.path = false;',
    `  self.vars._cp = ${START};`,
    '  self.vars.carrying = 0;',
    '  if (game.vars._trail) game.vars._trail = null;',
    '}',
  );
}

export const colonyPaths: BehaviourDef = {
  id: 'colonyPaths',
  icon: '🟢',
  name: 'Colony paths',
  group: '🧠 Thinking (AI)',
  what: 'A colony worker that finds its way round walls to food, carries it to the nest, and leaves a fading scent trail the others follow.',
  words: 'colony paths pathfinding ant ants trail pheromone scent follow foraging forage food nest walls solid around obstacles astar route repath swarm worker stockpile',
  help: [
    'Put it on a worker node (an ant). Name its FOOD and its NEST: it walks to the nearest food, picks it up, walks it home and adds it to the shared stockpile (the game variable colonyFood).',
    '🧭 It goes round the solid tiles and the SOLID nodes you name (rocks, puddles), by the shortest way, and finds its way again every N seconds (and when the place moves a tile).',
    '🟢 TRAIL: a worker carrying food lays dots behind it. They fade over their life. Every worker finds a way over a dot cheaper, so the others prefer to follow a trail (to the food it leads from) unless another way is much shorter. Switch it off for plain shortest ways.',
    'Use it instead of 🐜 Colony workers’ straight walking (it shares its variables), not with it. It takes 🧭 Pathfinding’s place among the thinking behaviours: 🚶 Wander waits while it has somewhere to go.',
    'It tells the copy 📨 delivered and no way there: add those events with one tap.',
  ],
  settings: [
    { key: 'food', label: 'Food (target)', kind: 'object', default: '', blank: 'none', hint: 'The node it walks to and picks up. A list works: “Seed, Crumb”.' },
    { key: 'nest', label: 'Nest (home)', kind: 'object', default: '', blank: 'where it was made', hint: 'The node it carries food to. The nearest one of that name.' },
    { key: 'solid', label: 'Solid nodes (walls to go round)', kind: 'object', default: '', blank: 'none (solid tiles only)', hint: 'Nodes it goes round, as well as solid tiles. A list works: “Rock, Puddle”.' },
    { key: 'speed', label: 'Walks at (px a frame)', kind: 'number', live: true, default: 2, min: 0.1, max: 30 },
    { key: 'repath', label: 'Finds its way again every (s)', kind: 'number', live: true, default: 1, min: 0.25, max: 60 },
    { key: 'radius', label: 'Looks for food within (px)', kind: 'number', live: true, default: 400, min: 10, max: 100000 },
    { key: 'carry', label: 'Carries (food a trip)', kind: 'number', live: true, default: 1, min: 0, max: 1000000 },
    { key: 'stockpile', label: 'Stockpile variable', kind: 'text', default: 'colonyFood', blank: 'colonyFood', hint: 'The game variable the food goes into (the same as 🐜 Colony workers).' },
    { key: 'trail', label: 'Leaves a scent trail', kind: 'bool', default: true },
    { key: 'life', label: 'A dot lasts (s)', kind: 'number', live: true, default: 20, min: 1, max: 3600, shown: (s) => trailOn(s) },
    { key: 'dot', label: 'Dots are this far apart (px)', kind: 'number', live: true, default: 12, min: 4, max: 64, shown: (s) => trailOn(s) },
    { key: 'trailColour', label: 'Trail colour', kind: 'color', default: '#7cfc9a', shown: (s) => trailOn(s) },
    { key: 'measure', label: 'Distance is measured', kind: 'choice', default: 'edge', options: [['edge', '▭ edge to edge (the art’s edges)'], ['edgePoint', '◧ its edge to the other’s middle'], ['point', '✛ middle to middle (as GameMaker)']] },
    FACE_SETTING,
  ],
  summary: (s) => `${text(s.food) || 'no food named'} → ${text(s.nest) || 'its start'}${solidsOf(s) ? `, round ${solidsOf(s)}` : ''}${trailOn(s) ? ', scent trail' : ''} · speed ${lit(num(s.speed, 2, 0.1, 30))}`,
  warn: (s, obj) => {
    const ids = (obj as { behaviours?: { id: string; off?: boolean }[] }).behaviours ?? [];
    return ids.some((u) => (u.id === 'colony' || u.id === 'pathfinding') && !u.off) ? '🐜 Colony workers or 🧭 Pathfinding is on it too: both would move it. Take one off.'
      : !text(s.food) ? '🟢 Name the food it walks to (until then it stays put).'
        : text(s.solid).split(',').map((n) => n.trim()).includes(obj.name) ? 'It would go round itself: leave its own node out of the solid nodes.'
          : overriddenBy('path', obj);
  },
  events: (s) => [
    event('create', [code(createCode())]),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(stepEndCode(s))]),
    ...(trailOn(s) ? [event('drawUnder', [code(drawCode(s))])] : []),
    event('roomStart', [code(roomStartCode())]),
  ],
  optional: [
    { key: 'delivered', icon: '📦', label: 'When it delivers food', help: 'Food put in the stockpile: a plop sound, a +1.', make: () => messageEvent('delivered', '🟢 Colony paths sends "delivered" to this copy when it puts food in the stockpile.\nYour blocks go under this line.') },
    { key: 'noWay', icon: '🚧', label: 'When there’s no way there', help: 'Walled in: say so, move a wall.', make: () => messageEvent('no way there', '🟢 Colony paths sends "no way there" to this copy when no way leads to where it goes (it waits and keeps looking).\nYour blocks go under this line.') },
  ],
};
