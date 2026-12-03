// behaviours/physicsBody.ts
// ------------------------------------------------------------
// 🎱 PHYSICS BODY: it's one of the game's physics bodies (⚙️ Game › 🎱 Physics: ⚡ simple or 🧱 advanced) -- a BALL
// that falls, bounces, rolls and piles up; a WALL, a PEG, a RAMP or a SHELF that's fixed; a CUP open at its top; a
// TRACK along a room path (a marble run on a wall or a fridge); or something MOVED by you (a cup you drag, a gate that
// slides) that pushes what it meets. (Joshua, 2026-12-03: falling balls like Cup Heroes; "can apply to like a marble
// game where it falls down a track like those types you can put on walls or magnetic on refrigerators")
//
// The events it makes:
//   ✨ When created   its body: self.makeBody({...}) from its settings (the 🎱 Make me a physics body block's code)
//   🔁 Every frame    (if "gone below the room") destroyed once it has fallen out of the bottom of the room
//   🖌 Draw, under everything   a track: its path drawn as a line as thick as the track (with it, if it moves)
//   🖌 Draw            (if "draw its shape") a cup's three walls, a box, a circle -- turned with it
// Its look is its own: a round emoji is a ball; turn a ramp with its angle in the room. Your own events still run:
// 🎱 When it bumps into … for a clack, 🤝 When it starts touching … for a cup that catches it.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, lines, lit, num, q, text } from './make';

const KINDS: Record<string, string> = {
  falls: '⚽ falls, bounces and rolls (a ball)',
  fixed: '🧱 fixed where it is (a wall, a peg, a ramp, a track)',
  moved: '✋ moved only by you (dragged, gliding, sliding) and pushes what it meets',
};
const SHAPES: Record<string, string> = {
  round: '⚪ round', box: '⬛ its box (turned with it)', cup: '🥤 a cup (open at its top)', path: '🛤 a track along a room path',
};
const kindOf = (s: Settings) => (KINDS[text(s.kind)] ? text(s.kind) : 'falls');
const shapeOf = (s: Settings) => (SHAPES[text(s.shape)] ? text(s.shape) : 'round');
const pct = (v: Settings[string], d: number, hi = 150) => num(v, d, 0, hi);

/** Its body's settings, as the makeBody call writes them. */
function bodyCode(s: Settings): string {
  const kind = kindOf(s), shape = shapeOf(s);
  const parts = [`kind: ${q(kind)}`, `shape: ${q(shape)}`, `bounce: ${lit(pct(s.bounce, 30) / 100)}`, `friction: ${lit(pct(s.friction, 30, 200) / 100)}`];
  if (kind === 'falls') parts.push(`weight: ${lit(num(s.weight, 1, 0.01, 100))}`, `gravity: ${lit(num(s.gravity, 1, -10, 10))}`);
  if (kind === 'falls' && s.spins === false) parts.push('spins: false');
  if (shape === 'cup') parts.push(`wall: ${lit(num(s.wall, 0, 0, 500))}`);
  if (shape === 'path') parts.push(`path: ${q(text(s.path))}`, `thick: ${lit(num(s.thick, 6, 1, 200))}`);
  return `self.makeBody({ ${parts.join(', ')} });`;
}

export const physicsBody: BehaviourDef = {
  id: 'physicsBody',
  icon: '🎱',
  name: 'Physics body',
  group: '🎱 Physics',
  what: 'A ball that falls, bounces, rolls and piles up — or a wall, peg, ramp, cup or marble-run track it meets, or a cup you drag that pushes them.',
  words: 'physics body ball balls marble marbles bounce bouncy roll rolling fall falling gravity pile cup bucket basket peg pegs plinko pachinko pinball ramp wall floor shelf track marble run rail box2d rigid body collide collision friction drop',
  help: [
    'Falls: it drops by the game’s 🎱 physics gravity, bounces off what it meets (the bouncier of the two), rolls down slopes and piles up with others. A round emoji makes a good ball.',
    'Fixed: walls, floors, pegs, ramps (turn it in the room), a cup, a track — the balls meet them, they never move. Moved by you: a cup you drag (✋ Draggable), a gate that slides — it pushes balls with its own speed.',
    'A track follows a path drawn in the room (🛤 Paths): a marble run’s rails, a funnel, a slide.',
    'The game picks its engine in ⚙️ Game › 🎱 Physics: ⚡ Simple (our own, fast with hundreds of balls; a falling box is round there) or 🧱 Advanced (Box2D: boxes tumble and stack).',
    'Add 🎱 When it bumps into … for a clack (game.impact says how hard), 🤝 When it starts touching … for a cup that catches it.',
  ],
  settings: [
    { key: 'kind', label: 'It', kind: 'choice', default: 'falls', options: Object.entries(KINDS) },
    { key: 'shape', label: 'Shape', kind: 'choice', default: 'round', options: Object.entries(SHAPES), hint: 'A cup is three walls round its box, open at its top. A track follows a path drawn in the room.' },
    { key: 'path', label: 'Along the path', kind: 'path', default: '', shown: (s) => shapeOf(s) === 'path' },
    { key: 'thick', label: 'Track thickness (px)', kind: 'number', default: 6, min: 1, max: 200, shown: (s) => shapeOf(s) === 'path' },
    { key: 'colour', label: 'Track colour', kind: 'color', default: '#c9d4e8', shown: (s) => shapeOf(s) === 'path', hint: 'The track is drawn along its path, under everything.' },
    { key: 'draws', label: 'Draw its shape (for a node with no look of its own)', kind: 'bool', default: false, shown: (s) => shapeOf(s) !== 'path', hint: 'A cup drawn as its three walls, a box or a circle in the colour below.' },
    { key: 'fill', label: 'Its colour', kind: 'color', default: '#d9a441', shown: (s) => shapeOf(s) !== 'path' && s.draws === true },
    { key: 'wall', label: 'Cup walls (px; 0: a tenth of its size)', kind: 'number', default: 0, min: 0, max: 500, shown: (s) => shapeOf(s) === 'cup' },
    { key: 'bounce', label: 'Bounce (%)', kind: 'number', default: 30, min: 0, max: 150, hint: '0: it lands dead. 100: back up as high as it fell (both things’ bounces: the bigger counts).' },
    { key: 'friction', label: 'Friction (%)', kind: 'number', default: 30, min: 0, max: 200, hint: '0: ice — it slides. Higher: it grips, rolls and slows sooner.' },
    { key: 'weight', label: 'Weight (× for its size)', kind: 'number', default: 1, min: 0.01, max: 100, shown: (s) => kindOf(s) === 'falls', hint: 'Heavier pushes lighter aside.' },
    { key: 'gravity', label: 'Gravity (× the game’s)', kind: 'number', default: 1, min: -10, max: 10, shown: (s) => kindOf(s) === 'falls', hint: '0 floats, less than 0 rises (a balloon).' },
    { key: 'spins', label: 'Turns as it rolls', kind: 'bool', default: true, shown: (s) => kindOf(s) === 'falls' },
    { key: 'below', label: 'Gone once it falls out of the bottom of the room', kind: 'bool', default: true, shown: (s) => kindOf(s) === 'falls' },
  ],
  summary: (s) => `${KINDS[kindOf(s)].split(' (')[0]} · ${SHAPES[shapeOf(s)]}${shapeOf(s) === 'path' ? ` ${text(s.path) || '(pick a path)'}` : ''} · bounce ${lit(pct(s.bounce, 30))}%`,
  warn: (s) => (shapeOf(s) === 'path' && !text(s.path) ? 'Pick the path its track follows (draw one in the room: 🛤 Paths).' : null),
  events: (s) => {
    const out = [event('create', [code(lines(
      `// 🎱 a physics body: ${KINDS[kindOf(s)]}, ${SHAPES[shapeOf(s)]}`,
      bodyCode(s),
    ))])];
    if (shapeOf(s) === 'path') {
      out[0].actions.push(code('// (where it was made: a track that moves is drawn as far from its path as it has gone)\nself.vars._track = { x: self.cx, y: self.cy };'));
      out.push(event('drawUnder', [code(lines(
        `// 🛤 the track, along the path ${text(s.path) || '(none)'}, ${lit(num(s.thick, 6, 1, 200))} px thick`,
        `const p = game.pathNamed(${q(text(s.path))}), t = self.vars._track;`,
        'if (p && t && p.points.length > 1) {',
        '  const dx = self.cx - t.x, dy = self.cy - t.y, pts = p.closed ? [...p.points, p.points[0]] : p.points;',
        `  for (let i = 0; i + 1 < pts.length; i++) draw.line(pts[i].x + dx, pts[i].y + dy, pts[i + 1].x + dx, pts[i + 1].y + dy, ${q(text(s.colour) || '#c9d4e8')}, ${lit(num(s.thick, 6, 1, 200))});`,
        `  for (const q of pts) draw.circle(q.x + dx, q.y + dy, ${lit(num(s.thick, 6, 1, 200) / 2)}, ${q(text(s.colour) || '#c9d4e8')});`,
        '}',
      ))]));
    }
    if (shapeOf(s) !== 'path' && s.draws === true) {
      const fill = q(text(s.fill) || '#d9a441'), wall = num(s.wall, 0, 0, 500);
      out.push(event('draw', [code(lines(
        `// 🖌 its shape: ${SHAPES[shapeOf(s)]}, turned with it`,
        'const a = -(self.angle || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a), w = self.w, h = self.h;',
        'const at = (x, y) => ({ x: self.cx + x * c - y * sn, y: self.cy + x * sn + y * c });',
        'const bar = (x1, y1, x2, y2, t) => { const p = at(x1, y1), q2 = at(x2, y2); draw.line(p.x, p.y, q2.x, q2.y, ' + fill + ', t); };',
        shapeOf(s) === 'cup'
          ? `const t = Math.min(w / 2, h, ${lit(wall)} > 0 ? ${lit(wall)} : Math.max(4, Math.min(w, h) * 0.1));
bar(-w / 2 + t / 2, -h / 2, -w / 2 + t / 2, h / 2, t);
bar(w / 2 - t / 2, -h / 2, w / 2 - t / 2, h / 2, t);
bar(-w / 2, h / 2 - t / 2, w / 2, h / 2 - t / 2, t);`
          : shapeOf(s) === 'box' ? 'bar(-w / 2, 0, w / 2, 0, h);' : `draw.circle(self.cx, self.cy, Math.min(w, h) / 2, ${fill});`,
      ))]));
    }
    if (kindOf(s) === 'falls' && s.below !== false) out.push(event('step', [code(lines(
      '// 🎱 fallen out of the bottom of the room: gone',
      'if (self.y > game.height + 50) self.destroy();',
    ))]));
    return out;
  },
};
