// behaviours/pathfinding.ts
// ------------------------------------------------------------
// 🧭 PATHFINDING: it goes somewhere round the solid tiles, by the shortest way through the room's grid -- to the
// nearest of a node, to where the screen is tapped, or to where a 📨 message sends it -- and stops a distance short.
//
// The way is the runtime's own (game.findPath: the 🧭 Find a way block's A*, through the room's tiles -- solid ones
// are walls, a tile's cost makes it dearer). Where nothing is in the way it goes straight; else it takes the furthest
// of the next few cells of its way it can go straight to, so it walks smoothly, not cell by cell (or, ➕ along the
// grid, cell by cell, across and up and down only). It finds the way again when the place moves a tile or more, and
// every second.
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created                  what it keeps
//   👆 When screen is tapped         (to a tap) on its way there
//   📨 When it gets message "go"     (sent by a message) on its way to whoever sent it
//   🔁 Every frame                   a step of its way, or there
//   🌇 Every frame, last             whether it wants to move it (🧠 wander.ts's header: which of them moves it)
//   🚪 When a room starts            carried into a new room: nowhere to go yet
//
// What it keeps about a copy: self.vars._path (where it goes, its way). It tells the copy 📨 "arrived" and
// "no way there". 🎯 Follow & attack's "goes round walls" takes its steps the same way (goCode, below), with a way
// of its own.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, indent, lines, lit, messageEvent, num, q, text } from './make';
import { AI_STATE, CLEAR, DROVE, FACE_SETTING, HOME_AFTER_DRAG, MOVE_BY, ROOM_START, STOPS, aboveCode, faceCode, keepOffCode, overriddenBy, say } from './wander';

/**
 * (code, after keepOffCode and CLEAR) go(p, tx, ty, most): its step this frame toward tx, ty -- at most `most` px --
 * kept in p (its way: p.way, p.i, p.for, p.at). { dx, dy, how: 'going' | 'there' | 'no way' } ('there': as near as
 * its way gets). `any`: the shortest way at any angle; else ➕ along the grid, cell by cell, across and up and down.
 */
export function goCode(any: boolean): string {
  return lines(
    '// go(p, tx, ty, most): its step this frame toward tx, ty (at most `most` px), and how it goes: \'going\', \'there\' (as',
    any
      ? '// near as it can get) or \'no way\'. Straight there when nothing is in the way; else along the shortest way through'
      : '// near as it can get) or \'no way\'. Cell by cell along the shortest way through',
    any
      ? '// the room\'s tiles, taking the furthest of its next few cells it can go straight to'
      : '// the room\'s tiles, across and up and down only (➕ along the grid)',
    'const go = (p, tx, ty, most) => {',
    any && indent(lines(
      'if (clear(self.cx, self.cy, tx, ty)) {',
      '  p.way = null;',
      '  const d = Math.hypot(tx - self.cx, ty - self.cy), m = Math.min(most, d);',
      '  return d < 0.5 ? { dx: 0, dy: 0, how: \'there\' } : { dx: (tx - self.cx) / d * m, dy: (ty - self.cy) / d * m, how: \'going\' };',
      '}',
    )),
    '  // its way: found again when it has none, when the place has moved a tile or more, and every second (never more',
    '  // than 4 times a second)',
    '  if (!p.way || ((!p.for || Math.hypot(p.for.x - tx, p.for.y - ty) >= tile || game.time - p.at > 1) && game.time - p.at >= 0.25)) {',
    '    // (from its own cell -- pushed into a wall, the nearest open one beside it -- to the place\'s, or the nearest',
    '    // open one beside it)',
    '    const open = (x, y) => {',
    '      if (!game.solidAt(x, y)) return { x, y };',
    '      const c = Math.floor(x / tile), r = Math.floor(y / tile);',
    '      let best = null;',
    '      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {',
    '        const ox = (c + i + 0.5) * tile, oy = (r + j + 0.5) * tile;',
    '        if ((i || j) && ox > 0 && oy > 0 && ox < game.width && oy < game.height && !game.solidAt(ox, oy)',
    '          && (!best || Math.hypot(ox - x, oy - y) < Math.hypot(best.x - x, best.y - y))) best = { x: ox, y: oy };',
    '      }',
    '      return best;',
    '    };',
    '    const from = open(self.cx, self.cy), to = open(tx, ty);',
    `    p.way = from && to ? game.findPath(from.x, from.y, to.x, to.y, ${any}) : [];`,
    '    p.for = { x: tx, y: ty };',
    '    p.at = game.time;',
    any
      ? '    p.i = 1; // (the first cell of its way is the one it\'s in)'
      : lines(
        '    // (the first cell of its way is the one it\'s in: on its way out of it already, it goes on to the next)',
        '    const w = p.way;',
        '    p.i = w.length > 1 && (w[1].x - w[0].x) * (self.cx - w[0].x) + (w[1].y - w[0].y) * (self.cy - w[0].y) > 0 ? 1 : 0;',
      ),
    '  }',
    '  const way = p.way;',
    '  if (!way.length) return { dx: 0, dy: 0, how: \'no way\' };',
    any ? indent(lines(
      '// (the furthest of its next few cells it can go straight to: a smooth way, not cell by cell)',
      'for (let j = Math.min(way.length - 1, p.i + 4); j > p.i; j--) if (clear(self.cx, self.cy, way[j].x, way[j].y)) { p.i = j; break; }',
      '// along it, as far as it goes this frame',
      'let rest = most, x = self.cx, y = self.cy;',
      'for (let k = 0; k < 8 && rest > 0.0001 && p.i < way.length; k++) {',
      '  const nx = way[p.i].x, ny = way[p.i].y, d = Math.hypot(nx - x, ny - y);',
      '  if (d <= rest) { x = nx; y = ny; rest -= d; p.i++; }',
      '  else { x += (nx - x) / d * rest; y += (ny - y) / d * rest; rest = 0; }',
      '}',
    )) : indent(lines(
      '// cell by cell, as far as it goes this frame: to the middle of the next cell of its way -- onto its line first',
      '// (across, or up and down, whichever is less), then along it',
      '// (one way a frame: it turns a corner on the next)',
      'let rest = most, x = self.cx, y = self.cy, wasX = 0, wasY = 0;',
      'for (let k = 0; k < 12 && rest > 0.0001 && p.i < way.length; k++) {',
      '  const nx = way[p.i].x, ny = way[p.i].y;',
      '  let gx = nx, gy = ny;',
      '  if (Math.abs(nx - x) > 0.01 && Math.abs(ny - y) > 0.01) { if (Math.abs(ny - y) < Math.abs(nx - x)) gx = x; else gy = y; }',
      '  const wayX = Math.sign(Math.round((gx - x) * 100)), wayY = Math.sign(Math.round((gy - y) * 100));',
      '  if (k > 0 && (wayX || wayY) && (wayX !== wasX || wayY !== wasY)) break;',
      '  if (wayX || wayY) { wasX = wayX; wasY = wayY; }',
      '  const d = Math.hypot(gx - x, gy - y);',
      '  if (d <= rest) { x = gx; y = gy; rest -= d; if (gx === nx && gy === ny) p.i++; }',
      '  else { x += (gx - x) / d * rest; y += (gy - y) / d * rest; rest = 0; }',
      '}',
    )),
    '  return { dx: x - self.cx, dy: y - self.cy, how: p.i >= way.length ? \'there\' : \'going\' };',
    '};',
  );
}

/** (code) gap(o): how far apart its edges and o's are (0: touching, or on each other). */
/** 📏 How it measures "how far apart": edge to edge (the art's own edges: 0 touching), edge to point (its edge to the
 *  other's middle), or point to point (middle to middle, as GameMaker does). */
export type Measure = 'edge' | 'edgePoint' | 'point';
export const measureOf = (v: unknown): Measure => (v === 'point' || v === 'edgePoint' ? v : 'edge');
export function gapCode(mode: Measure): string {
  const size = 'const a = self.art, b = o.art; const ax = a ? a.cx : self.cx, ay = a ? a.cy : self.cy, bx = b ? b.cx : o.cx, by = b ? b.cy : o.cy, aw = a ? a.right - a.left : self.w, ah = a ? a.bottom - a.top : self.h, bw = b ? b.right - b.left : o.w, bh = b ? b.bottom - b.top : o.h;';
  const body = mode === 'point' ? 'return Math.hypot(bx - ax, by - ay);'
    : mode === 'edgePoint' ? 'return Math.hypot(Math.max(0, Math.abs(bx - ax) - aw / 2), Math.max(0, Math.abs(by - ay) - ah / 2));'
    : 'return Math.hypot(Math.max(0, Math.abs(bx - ax) - (bw + aw) / 2), Math.max(0, Math.abs(by - ay) - (bh + ah) / 2));';
  const what = mode === 'point' ? 'middle to middle' : mode === 'edgePoint' ? 'its edge to o\'s middle' : 'its edges and o\'s (0: touching, or on each other)';
  return `// gap(o): how far apart, ${what} -- from the art itself when a mask is Precise, else from the box\nconst gap = (o) => { ${size} ${body} };\n`
    + `// over(o): edge to edge, signed -- under 0 when the two overlap (how deep, on the shallower side)\nconst over = (o) => { ${size} return Math.max(Math.abs(bx - ax) - (bw + aw) / 2, Math.abs(by - ay) - (bh + ah) / 2); };`;
}
export const GAP = gapCode('edge');

const speedOf = (s: Settings) => num(s.speed, 2, 0.1, 30);
const stopOf = (s: Settings) => num(s.stop, 8, 0, 5000);
const modeOf = (s: Settings) => (s.to === 'tap' || s.to === 'message' ? s.to : 'node');
const messageOf = (s: Settings) => text(s.message) || 'go';
/** (code) The node it goes to, now: the nearest copy of the node named, or the player. */
const targetOf = (s: Settings) => (text(s.target) ? `game.nearest(${q(text(s.target))}, self)` : 'game.controlled');
const targetWords = (s: Settings) => (text(s.target) ? `the nearest ${say(text(s.target))}` : 'the player (🎮)');
/** (code) Its own state, made if it isn't there yet: `p`. */
const P_STATE = 'const p = self.vars._path || (self.vars._path = { goal: null, way: null, i: 0, for: null, at: -9, there: false, noWay: false, drove: false });';

const createCode = lines(
  '// 🧭 Pathfinding: what it keeps -- where it goes (nowhere yet) and its way there',
  '{',
  indent(AI_STATE),
  '  self.vars._path = { goal: null, way: null, i: 0, for: null, at: -9, there: false, noWay: false, drove: false };',
  '}',
);

const tapCode = lines(
  '// 🧭 Pathfinding: the screen is tapped -- it\'s on its way there',
  '{',
  indent(P_STATE),
  '  p.goal = { x: game.pointer.x, y: game.pointer.y };',
  '  p.way = null;',
  '}',
);

function messageCode(s: Settings): string {
  return lines(
    `// 🧭 Pathfinding: sent "${say(messageOf(s))}" -- it's on its way to where the one that sent it is (sent by itself, or by`,
    '// no one: nothing changes). In code, self.vars._path.goal = { x: 300, y: 200 } sends it anywhere.',
    '{',
    indent(P_STATE),
    '  if (other && other !== self) {',
    '    p.goal = { x: other.cx, y: other.cy };',
    '    p.way = null;',
    '  }',
    '}',
  );
}

function stepCode(s: Settings): string {
  const mode = modeOf(s), stop = lit(stopOf(s)), any = s.ways !== 'grid';
  return lines(
    `// 🧭 Pathfinding: a step of its way to ${mode === 'node' ? targetWords(s) : mode === 'tap' ? 'where the screen was tapped' : `where "${say(messageOf(s))}" sent it`} (${lit(speedOf(s))} px a frame), stopping ${stop} px short`,
    '{',
    indent(AI_STATE),
    indent(P_STATE),
    mode === 'node'
      ? `  if (ai.want.path && !(${aboveCode('path')}) && !self.dragging && !self.onGrid && !self.isControlled) {`
      : `  if (ai.want.path && !(${aboveCode('path')}) && !self.dragging && !self.onGrid) {`,
    '    p.drove = true;',
    `    ${DROVE}`,
    indent(keepOffCode({ solid: true }), '    '),
    indent(MOVE_BY, '    '),
    indent(CLEAR, '    '),
    indent(goCode(any), '    '),
    indent(faceCode(s.face), '    '),
    `    const most = ${lit(speedOf(s))} * game.dt * 60;`,
    mode === 'node' ? indent(lines(
      `const t = ${targetOf(s)};`,
      'if (!t || t === self) moveBy(0, 0);',
      'else {',
      indent(GAP),
      '  const near = gap(t);',
      `  // there: within ${stop} px of it (half a pixel either way; once there, it stays till it's clearly further, so it`,
      '  // doesn\'t twitch)',
      `  if (near <= ${stop} + 0.5 || (p.there && near <= ${stop} + 6)) {`,
      '    moveBy(0, 0);',
      '    face(game.pointDirection(self.cx, self.cy, t.cx, t.cy));',
      '    if (!p.there) { p.there = true; game.send(\'arrived\', self); }',
      '  } else {',
      `    const g = go(p, t.cx, t.cy, Math.min(most, near - ${stop}));`,
      '    const went = moveBy(g.dx, g.dy);',
      '    if (went > 0.01) face(game.pointDirection(0, 0, self.hspeed, self.vspeed));',
      '    if (g.how === \'there\') { if (!p.there) { p.there = true; game.send(\'arrived\', self); } }',
      '    else p.there = false;',
      '    // (no way to it: it waits where it is, and says so once -- it keeps looking, every second)',
      '    if (g.how === \'no way\') { if (!p.noWay) { p.noWay = true; game.send(\'no way there\', self); } }',
      '    else p.noWay = false;',
      '  }',
      '}',
    ), '    ') : indent(lines(
      'if (p.goal) {',
      '  const d = Math.hypot(p.goal.x - self.cx, p.goal.y - self.cy);',
      `  const g = d <= ${stop} + 0.01 ? { dx: 0, dy: 0, how: 'there' } : go(p, p.goal.x, p.goal.y, Math.min(most, d - ${stop}));`,
      '  const went = moveBy(g.dx, g.dy);',
      '  if (went > 0.01) face(game.pointDirection(0, 0, self.hspeed, self.vspeed));',
      '  if (g.how === \'there\') {',
      '    // there (or as near as its way gets): it stops, and lives here now (its home, for 🚶 Wander)',
      '    p.goal = null;',
      '    p.way = null;',
      '    ai.home = { x: self.cx + self.hspeed * game.dt * 60, y: self.cy + self.vspeed * game.dt * 60 };',
      '    game.send(\'arrived\', self);',
      '  } else if (g.how === \'no way\') {',
      '    // no way there: it gives up, and stays where it is',
      '    p.goal = null;',
      '    p.way = null;',
      '    game.send(\'no way there\', self);',
      '  }',
      '} else moveBy(0, 0);',
    ), '    '),
    '  } else p.drove = false;',
    '}',
  );
}

function stepEndCode(s: Settings): string {
  const mode = modeOf(s);
  return lines(
    '// 🧭 Pathfinding: at the end of the frame -- does it want to move it next frame?',
    '{',
    indent(AI_STATE),
    indent(P_STATE),
    indent(HOME_AFTER_DRAG),
    mode === 'node'
      ? indent(lines(
        `// while there's ${targetWords(s)} to go to (and stay by), but not the copy the player controls`,
        `const t = ${targetOf(s)};`,
        'ai.want.path = !!t && t !== self && !self.isControlled;',
        'if (!ai.want.path) { p.there = false; p.noWay = false; }',
      ))
      : indent(lines(
        '// while it has somewhere to go',
        'ai.want.path = !!p.goal;',
      )),
    '  // (it stops moving it: it stands still, unless another of its thinking behaviours moves it)',
    '  if (p.drove && !ai.want.path) { self.hspeed = 0; self.vspeed = 0; p.drove = false; }',
    indent(STOPS),
    '}',
  );
}

const roomStartCode = lines(
  '// 🧭 Pathfinding: a room starts (it may have been carried in from another one): nowhere to go yet',
  '{',
  indent(AI_STATE),
  indent(P_STATE),
  indent(ROOM_START),
  '  ai.want.path = false;',
  '  p.goal = null;',
  '  p.way = null;',
  '  p.there = false;',
  '}',
);

export const pathfinding: BehaviourDef = {
  id: 'pathfinding',
  icon: '🧭',
  name: 'Pathfinding',
  group: '🧠 Thinking (AI)',
  what: 'It goes round the walls to a node, to where you tap, or where a message sends it — the shortest way.',
  words: 'pathfinding path finding find a way route navigate go to astar a star maze walls around follow pet tap to move click to move rts unit point and click ai npc',
  help: [
    'It goes somewhere round the solid tiles, by the shortest way through the room’s grid (the same way as the 🧭 Find a way block): to the nearest of a node you name (or the player), to where the screen is tapped, or where a 📨 message sends it.',
    'Where nothing is in the way it goes straight; else it follows its way smoothly — or, ➕ along the grid, cell by cell, across and up and down only. A tile’s cost (the ▦ grid maker) makes it go round dearer tiles. It finds the way again when the place moves a tile or more, and every second.',
    'It stops a distance short (to a node: between their edges). Going to a node, it stays by it and follows it when it moves on. Sent by a tap or a message, it stops once it gets there — and that’s its home now (for 🚶 Wander).',
    'By a message: send it “go” (📨 Send message) from a node — a flag, a whistle — and it goes to where that node is. In code: self.vars._path.goal = { x: 300, y: 200 }.',
    'It sends this copy 📨 arrived and no way there: add those events with one tap.',
    'With 🚶 Wander or 🐟 Flock, it moves the copy while it has somewhere to go. 🎯 Follow & attack comes before it: a unit sent somewhere fights what it meets on the way, then goes on. Going to a node, it leaves the copy the player controls alone; a tap or a message moves that one too (tap to move).',
    'Works best for a node no bigger than a tile.',
  ],
  settings: [
    { key: 'to', label: 'Goes to', kind: 'choice', default: 'node', options: [['node', '👑 the nearest of a node'], ['tap', '👆 where the screen is tapped'], ['message', '📨 where a message sends it']] },
    { key: 'target', label: 'Which node', kind: 'object', default: '', blank: 'the player (🎮)', shown: (s) => modeOf(s) === 'node' },
    { key: 'message', label: 'Message', kind: 'text', default: 'go', shown: (s) => modeOf(s) === 'message', hint: 'Send it this (📨 Send message) from a node: it goes to where that node is.' },
    { key: 'speed', label: 'Speed (px a frame)', kind: 'number', default: 2, min: 0.1, max: 30 },
    { key: 'stop', label: 'Stops this far short (px)', kind: 'number', default: 8, min: 0, max: 5000, hint: 'To a node: between their edges (0: touching). To a place: its middle to the place.' },
    { key: 'ways', label: 'Moves', kind: 'choice', default: 'any', options: [['any', '🔀 the shortest way, at any angle'], ['grid', '➕ along the grid: across and up and down only']] },
    FACE_SETTING,
  ],
  summary: (s) => [
    modeOf(s) === 'node' ? `to ${targetWords(s)}` : modeOf(s) === 'tap' ? 'to a tap' : `when sent “${messageOf(s)}”`,
    `speed ${lit(speedOf(s))}`,
    `stops ${lit(stopOf(s))} px short`,
    s.ways === 'grid' ? 'along the grid' : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    obj.grid ? '🔲 It’s a board: it moves the whole board, pieces and all.'
      : obj.gui ? '📌 It stays on the screen: a place in the room is somewhere else on the screen once the camera moves.'
        : modeOf(s) === 'node' && text(s.target) && text(s.target).split(',').map((n) => n.trim()).includes(obj.name) ? `It goes to the nearest other ${obj.name} — they’ll gather in pairs.`
          : overriddenBy('path', obj),
  events: (s) => [
    event('create', [code(createCode)]),
    ...(modeOf(s) === 'tap' ? [event('tapScreen', [code(tapCode)])] : []),
    ...(modeOf(s) === 'message' ? [event('message', [code(messageCode(s))], messageOf(s))] : []),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(stepEndCode(s))]),
    event('roomStart', [code(roomStartCode)]),
  ],
  optional: [
    { key: 'arrived', icon: '🏁', label: 'When it gets there', help: 'It got there (or as near as it can): a sound, open a door, an idle animation.', make: () => messageEvent('arrived', '🧭 Pathfinding sends "arrived" to this copy when it gets there (or as near as its way gets).\nYour blocks go under this line.') },
    { key: 'noWay', icon: '🚧', label: 'When there’s no way there', help: 'Walls all round the place: say so, pick somewhere else.', make: () => messageEvent('no way there', '🧭 Pathfinding sends "no way there" to this copy when there\'s no way to where it\'s going\n(sent by a tap or a message, it gives up; going to a node, it waits and keeps looking).\nYour blocks go under this line.') },
  ],
};
