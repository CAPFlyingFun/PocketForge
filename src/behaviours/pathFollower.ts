// behaviours/pathFollower.ts
// ------------------------------------------------------------
// 🛤 PATH FOLLOWER: a node walks a list of waypoints one after another -- "100,200; 300,200; Gate" (x,y pairs, and/or the
// names of nodes: it walks to the nearest one, wherever it is now) -- at a speed, once, round and round (loop) or there and
// back (ping-pong). It can wait a while at each point (or only at the ends) and turn to face the way it goes.
// Tower-defence creeps: when it gets to the end (once) it can take some off a game variable (lives -= 1) and destroy itself.
//
// What it keeps about a copy: self.vars._pf (the point it is going to, which way, its wait, whether it is done) and the
// variable `point` (the number of the point it reached last).
// 📨 It sends to itself: "reached point" and "reached point 3" at every point, and "reached end" at the last one (at each
// end of a ping-pong, each lap of a loop).
// The events it makes:
//   🔁 Every frame   its walk (it moves by setting hspeed / vspeed, like 🚶 Wander; it holds still while dragged)
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, flat, indent, liveCode, lines, lit, messageEvent, num, q, text } from './make';
import { FACE_OPTIONS, faceCode } from './wander';

export type Waypoint = { x: number; y: number } | { n: string };

/** "100,200; 300,200; Gate" → points. ";" or a new line splits; with neither, one x,y pair is a point and anything else splits at commas. */
export function parsePoints(src: unknown): Waypoint[] {
  const raw = String(src ?? '').trim();
  if (!raw) return [];
  const xy = /^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/;
  const parts = /[;\n]/.test(raw) ? raw.split(/[;\n]/) : xy.test(raw) ? [raw] : raw.split(',');
  const out: Waypoint[] = [];
  for (const p of parts) {
    const t = p.trim();
    if (!t) continue;
    const m = xy.exec(t);
    out.push(m ? { x: Number(m[1]), y: Number(m[2]) } : { n: t });
  }
  return out;
}

const MODES: [string, string][] = [['once', '➡ once (stops at the end)'], ['loop', '🔁 loop (back to the first)'], ['pingpong', '↔ ping-pong (there and back)']];
const modeOf = (s: Settings) => (MODES.some(([k]) => k === text(s.mode)) ? text(s.mode) : 'once');
const pointsOf = (s: Settings) => parsePoints(s.points);
const pauseOf = (s: Settings) => num(s.pause, 0, 0, 600);
const pauseAtOf = (s: Settings) => (text(s.pauseAt) === 'ends' ? 'ends' : 'all');
const costOf = (s: Settings) => num(s.cost, 1, 0, 100000);
const lifeVarOf = (s: Settings) => text(s.lifeVar).replace(/[^\w$]/g, '_');
const onceEnd = (s: Settings) => modeOf(s) === 'once';

function stepCode(s: Settings): string {
  const pts = pointsOf(s), mode = modeOf(s), pause = pauseOf(s), ends = pauseAtOf(s) === 'ends';
  const lifeVar = lifeVarOf(s), kill = bool(s.destroy);
  const wire = pts.map((p) => ('n' in p ? { n: p.n } : { x: p.x, y: p.y }));
  return lines(
    `// 🛤 Path follower: ${pts.length} point${pts.length === 1 ? '' : 's'}, ${mode}${pause ? `, waits ${lit(pause)} s${ends ? ' at the ends' : ' at each'}` : ''}`,
    `const P = self.vars._pf || (self.vars._pf = { i: 0, dir: 1, wait: 0, done: false });`,
    `const pts = ${JSON.stringify(wire)};`,
    `// speedScale (1 normal, below 1 slowed) is the shared convention of traps and status effects\nconst SP = ${liveCode(s.speed, 80, 0, 5000)} * (Number.isFinite(Number(self.vars.speedScale)) ? Number(self.vars.speedScale) : 1);`,
    '// a point is an x,y place, or a node (the nearest one now; none made yet: it waits)',
    'const at = (k) => {',
    '  const p = pts[k];',
    '  if (!p) return null;',
    '  if (p.n === undefined) return p;',
    '  const o = game.nearest(p.n, self);',
    '  return o ? { x: o.cx, y: o.cy } : null;',
    '};',
    faceCode(s.face),
    'if (self.dragging || P.done || !pts.length) {',
    '  self.hspeed = 0; self.vspeed = 0;',
    '} else if (P.wait > 0) {',
    '  P.wait -= game.dt; self.hspeed = 0; self.vspeed = 0;',
    '} else {',
    indent(lines(
      'const tg = at(P.i);',
      'if (!tg) { self.hspeed = 0; self.vspeed = 0; }',
      'else {',
      indent(lines(
        'const dx = tg.x - self.cx, dy = tg.y - self.cy, d = Math.hypot(dx, dy);',
        'if (d <= Math.max(SP * game.dt, 0.5)) {',
        '  // there: set down on the point exactly',
        '  self.x += dx; self.y += dy; self.hspeed = 0; self.vspeed = 0;',
        '  const n = P.i + 1, last = pts.length;',
        '  let end = false;',
        mode === 'pingpong'
          ? lines(
            '  if (last > 1 && ((P.dir > 0 && P.i >= last - 1) || (P.dir < 0 && P.i <= 0))) { end = true; P.dir = -P.dir; }',
            '  if (last > 1) P.i += P.dir;')
          : mode === 'loop'
            ? 'if (P.i >= last - 1) { end = true; P.i = 0; } else P.i++;'
            : 'if (P.i >= last - 1) { end = true; P.done = true; } else P.i++;',
        `  ${pause ? (ends ? `if (end) P.wait = ${lit(pause)};` : `P.wait = ${lit(pause)};`) : '// (no wait)'}`,
        '  self.vars.point = n;',
        "  game.send('reached point', self);",
        "  game.send('reached point ' + n, self);",
        "  if (end) game.send('reached end', self);",
        onceEnd(s) && (lifeVar || kill) ? lines(
          '  if (end) {',
          lifeVar ? `    game.vars[${q(lifeVar)}] = (Number(game.vars[${q(lifeVar)}]) || 0) - ${lit(costOf(s))};` : '',
          kill ? '    self.destroy();' : '',
          '  }') : '',
        '} else {',
        '  self.hspeed = dx / d * SP / 60; self.vspeed = dy / d * SP / 60;',
        '  face(game.pointDirection(0, 0, dx, dy));',
        '}',
      )),
      '}',
    ), '  '),
    '}',
  );
}

export const pathFollower: BehaviourDef = {
  id: 'pathFollower',
  icon: '🛤',
  name: 'Path follower (waypoints)',
  group: '🏃 Moving',
  what: 'Walks a list of waypoints at a speed — once, in a loop or there and back — pausing at points; at the end a creep can cost a game variable and vanish.',
  words: 'waypoints waypoint path route creep creeps tower defence defense td walk along track follow points loop pingpong once pause stop lives leak enemy end of the line',
  help: [
    'Give it Waypoints: x,y places separated by ; — like 100,200; 300,200; 300,400 — and/or the names of nodes (it walks to the nearest one, wherever it is now). It walks to the first, then the next, and so on at its Speed.',
    'Once: it stops at the last point. Loop: it goes back to the first and goes on. Ping-pong: it turns round at each end. It can wait a few seconds at every point, or only at the ends, and turn to face the way it goes.',
    'For tower-defence creeps: at the end (Once) it can take Cost off a game variable (lives) and destroy itself.',
    'It sends 📨 to itself “reached point” and “reached point 3” at each point (the variable point is its number), and “reached end” at the last one.',
  ],
  settings: [
    { key: 'points', label: 'Waypoints (x,y; x,y; or node names)', kind: 'text', default: '', blank: 'none', hint: 'Like 100,200; 300,200; Gate — it goes to them in order.' },
    { key: 'speed', label: 'Speed (px a second)', kind: 'number', default: 80, min: 0, max: 5000, live: true },
    { key: 'mode', label: 'At the last point', kind: 'choice', default: 'once', options: MODES },
    { key: 'pause', label: 'Waits at a point (s)', kind: 'number', default: 0, min: 0, max: 600 },
    { key: 'pauseAt', label: 'Waits at', kind: 'choice', default: 'all', options: [['all', 'every point'], ['ends', 'only the ends']], shown: (s) => pauseOf(s) > 0 },
    { key: 'face', label: 'Faces its way', kind: 'choice', default: 'none', options: FACE_OPTIONS },
    { key: 'lifeVar', label: 'Lives variable that goes down at the end', kind: 'text', default: '', blank: 'none', shown: onceEnd },
    { key: 'cost', label: 'Getting there costs', kind: 'number', default: 1, min: 0, max: 100000, shown: (s) => onceEnd(s) && !!lifeVarOf(s) },
    { key: 'destroy', label: 'Destroy itself at the end', kind: 'bool', default: false, shown: onceEnd },
  ],
  summary: (s) => [
    `${pointsOf(s).length} point${pointsOf(s).length === 1 ? '' : 's'}`,
    modeOf(s),
    pauseOf(s) ? `waits ${lit(pauseOf(s))} s` : '',
    onceEnd(s) && lifeVarOf(s) ? `−${lit(costOf(s))} ${flat(lifeVarOf(s))} at the end` : '',
    onceEnd(s) && bool(s.destroy) ? 'vanishes at the end' : '',
  ].filter(Boolean).join(' · '),
  warn: (s) => (pointsOf(s).length ? null : 'Add waypoints: x,y places like 100,200; 300,200 or node names.'),
  events: (s) => [event('step', [code(stepCode(s))])],
  optional: [
    { key: 'end', icon: '🏁', label: 'When it reaches the end', help: 'The last point: a sound, a score.', make: () => messageEvent('reached end', '🛤 Path follower sends "reached end" to this copy when it gets to the last point.\nYour blocks go under this line.') },
    { key: 'point', icon: '📍', label: 'When it reaches a point', help: 'Any point (the variable point is its number).', make: () => messageEvent('reached point', '🛤 Path follower sends "reached point" to this copy at every point (the variable point says which; "reached point 3" is only point 3).\nYour blocks go under this line.') },
  ],
};
