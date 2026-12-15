// behaviours/ambientLife.ts
// ------------------------------------------------------------
// 🦋 AMBIENT LIFE: purely cosmetic little creatures that drift about the scene -- butterflies, birds, fireflies, fish,
// falling leaves (or any emoji you type). The behaviour DRAWS them itself, so there are no extra nodes to place, nothing
// to collide with and nothing saved: put it on any one node (a controller, or the pond for fish).
//
//   🦋 butterflies  flutter about at random         🐦 birds    cross the scene, bobbing a little
//   ✨ fireflies    glow and drift -- ONLY AT NIGHT  🐟 fish     swim to and fro, turning at the edges
//   🍃 leaves       fall and sway                    (own emoji: type one or several, e.g. "🐝 🐞")
//
// AREA: the camera's view (they stay in what you see), the whole room, or the node it is on (a pond, a meadow).
// WEATHER (the 🌦 blocks' game variables): they fade away when it rains or storms, and fireflies only come out when
// weatherDay is 0 (night; no weather reading yet: no fireflies). 🧍 They steer a little away from the player.
//
// The events it makes:
//   🖌 Draw (in the room)   moves and draws them (cheap: at most 60, each one emoji; nothing at all while faded out)
//
// What it keeps (self.vars._amb, hidden from saves): their places and how visible they are.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, num, text } from './make';

/** The most it will ever draw. */
export const MAX_CREATURES = 60;
export const KINDS = ['butterflies', 'birds', 'fireflies', 'fish', 'leaves'] as const;
export const DEFAULT_EMOJI: Record<string, string> = { butterflies: '🦋', birds: '🐦', fireflies: '✨', fish: '🐟', leaves: '🍃' };
export const AREAS = ['view', 'room', 'node'] as const;

export const kindOf = (s: Settings) => ((KINDS as readonly string[]).includes(text(s.kind)) ? text(s.kind) : 'butterflies');
export const areaOf = (s: Settings) => ((AREAS as readonly string[]).includes(text(s.area)) ? text(s.area) : 'view');
export const countOf = (s: Settings) => Math.round(num(s.count, 12, 0, MAX_CREATURES));
/** The emoji it uses: those typed (split on spaces / commas), or the kind's own. */
export function emojiOf(s: Settings): string[] {
  const typed = text(s.emoji).split(/[\s,]+/).filter(Boolean).slice(0, 12);
  return typed.length ? typed : [DEFAULT_EMOJI[kindOf(s)]];
}

function drawCode(s: Settings): string {
  const kind = kindOf(s), area = areaOf(s), n = countOf(s);
  const size = num(s.size, 18, 4, 200), speed = num(s.speed, kind === 'fireflies' ? 18 : kind === 'birds' ? 70 : 40, 0, 1000);
  const avoid = num(s.avoid, 60, 0, 600), opacity = num(s.opacity, 100, 0, 100) / 100;
  return lines(
    `// 🦋 Ambient life: ${n} ${kind} ${emojiOf(s).join(' ')} in the ${area === 'view' ? 'camera view' : area === 'room' ? 'room' : 'node'}${kind === 'fireflies' ? ' (night only)' : ''}${bool(s.hideRain) ? ', hidden when it rains' : ''}`,
    '{',
    "  if (!('_amb' in self.vars)) Object.defineProperty(self.vars, '_amb', { value: { list: [], vis: 0, seed: 0, t: 0 }, enumerable: false, writable: true });",
    '  const A = self.vars._amb;',
    '  const dt = Math.min(0.05, game.dt || 1 / 60);',
    '  A.t += dt;',
    '  // 📐 where they live',
    area === 'room' ? '  const ax = 0, ay = 0, aw = game.width, ah = game.height;'
      : area === 'node' ? '  const ax = self.x, ay = self.y, aw = Math.max(1, self.w), ah = Math.max(1, self.h);'
        : '  const ax = game.camera.x, ay = game.camera.y, aw = game.camera.width, ah = game.camera.height;',
    '  // 🌦 the weather: rain and storms send them away; fireflies wait for night',
    '  const gv = game.vars || {}, wr = Number(gv.weatherReady) > 0, wk = String(gv.weatherKind || \'clear\');',
    `  let want = ${lit(opacity)};`,
    bool(s.hideRain) && "  if (wr && (wk === 'rain' || wk === 'storm')) want = 0;",
    kind === 'fireflies' && '  if (!(wr && Number(gv.weatherDay) === 0)) want = 0;',
    '  A.vis += (want - A.vis) * Math.min(1, dt * 2);',
    '  if (Math.abs(want - A.vis) < 0.01) A.vis = want;',
    '  if (A.vis > 0.01 && aw > 0 && ah > 0) {',
    `    const N = ${n}, SZ = ${lit(size)}, SP = ${lit(speed)}, set = ${JSON.stringify(emojiOf(s))};`,
    '    // 🎲 its own little random (the same each run: no Math.random in a drawing)',
    '    const rnd = () => { A.seed = (A.seed * 1664525 + 1013904223) % 4294967296; return A.seed / 4294967296; };',
    '    if (!A.seed) A.seed = ((self.id || 1) * 2654435761) % 4294967296 || 7;',
    '    // 🔢 as many as asked: made the first time, added or dropped when the count changes',
    '    while (A.list.length < N) A.list.push({ x: ax + rnd() * aw, y: ay + rnd() * ah, a: rnd() * 6.2832, d: rnd() < 0.5 ? -1 : 1, p: rnd() * 6.2832, k: 0.6 + rnd() * 0.8, e: set[Math.floor(rnd() * set.length)] });',
    '    if (A.list.length > N) A.list.length = N;',
    '    const P = game.controlled && game.controlled !== self ? game.controlled : null;',
    `    const avoid = ${lit(avoid)};`,
    '    const m = SZ;',
    '    const base = draw.alpha;',
    '    for (const c of A.list) {',
    '      if (!set.includes(c.e)) c.e = set[Math.floor(rnd() * set.length)];',
    '      const sp = SP * c.k;',
    '      let vx = 0, vy = 0, al = 1;',
    kind === 'butterflies' && lines(
      '      // 🦋 flutters: its way wanders, its pace pulses',
      '      c.a += Math.sin(A.t * 1.7 * c.k + c.p) * 3 * dt + Math.sin(A.t * 0.6 + c.p * 2) * 1.2 * dt;',
      '      const pace = 0.35 + 0.65 * Math.abs(Math.sin(A.t * 2.2 * c.k + c.p));',
      '      vx = Math.cos(c.a) * sp * pace; vy = Math.sin(c.a) * sp * pace + Math.sin(A.t * 9 + c.p) * sp * 0.15;',
    ),
    kind === 'birds' && lines(
      '      // 🐦 crosses the scene one way (each its own), bobbing; round again at the far edge',
      '      vx = c.d * sp; vy = Math.sin(A.t * 1.3 * c.k + c.p) * sp * 0.25;',
    ),
    kind === 'fireflies' && lines(
      '      // ✨ drifts slowly and glows on and off',
      '      c.a += Math.sin(A.t * 0.9 * c.k + c.p) * 2.2 * dt;',
      '      vx = Math.cos(c.a) * sp; vy = Math.sin(c.a) * sp;',
      '      al = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(A.t * 2.4 * c.k + c.p));',
    ),
    kind === 'fish' && lines(
      '      // 🐟 swims to and fro, a gentle wave in its path, turns at the edges',
      '      vx = c.d * sp; vy = Math.sin(A.t * 1.6 * c.k + c.p) * sp * 0.3;',
      '      if (c.x < ax + m * 0.5) c.d = 1; else if (c.x > ax + aw - m * 0.5) c.d = -1;',
    ),
    kind === 'leaves' && lines(
      '      // 🍃 falls and sways',
      '      vx = Math.sin(A.t * 1.1 * c.k + c.p) * sp * 0.8; vy = sp * 0.7 * c.k;',
    ),
    '      // 🧍 a little away from the player (more the nearer, nothing past its reach)',
    '      if (P && avoid > 0) {',
    '        const dx = c.x - P.cx, dy = c.y - P.cy, dd = Math.hypot(dx, dy);',
    '        if (dd < avoid) { const f = (1 - dd / avoid) * 90; if (dd > 0.01) { vx += dx / dd * f; vy += dy / dd * f; } else vx += f; }',
    '      }',
    '      c.x += vx * dt; c.y += vy * dt;',
    `      // 🔁 past an edge it comes in on the other side${kind === 'fish' ? ' (a fish only turns; kept inside)' : ''}`,
    kind === 'fish'
      ? '      c.x = Math.max(ax, Math.min(ax + aw, c.x)); c.y = Math.max(ay, Math.min(ay + ah, c.y));'
      : lines(
        '      if (c.x < ax - m) c.x = ax + aw + m; else if (c.x > ax + aw + m) c.x = ax - m;',
        '      if (c.y < ay - m) c.y = ay + ah + m; else if (c.y > ay + ah + m) c.y = ay - m;',
      ),
    '      draw.alpha = base * A.vis * al;',
    '      draw.icon(c.e, c.x - SZ / 2, c.y - SZ / 2, SZ); // (its top left: centred)',
    '    }',
    '    draw.alpha = base;',
    '  }',
    '}',
  );
}

export const ambientLife: BehaviourDef = {
  id: 'ambientLife',
  icon: '🦋',
  name: 'Ambient life',
  group: '✨ Looks & effects',
  what: 'Little cosmetic creatures drifting about the scene: butterflies, birds, fireflies (night), fish, leaves. No extra nodes.',
  words: 'ambient life butterflies butterfly birds fireflies fish leaves leaf drifting decoration cosmetic nature night rain emoji critters bugs',
  help: [
    'Put it on any ONE node. It draws the creatures itself, so there is nothing else to place; they never collide or get saved. At most 60.',
    'PICK a kind: 🦋 butterflies flutter, 🐦 birds cross the scene, ✨ fireflies glow (only at night), 🐟 fish swim to and fro, 🍃 leaves fall and sway. Type your own emoji (one or several) to change what they look like.',
    'AREA: what the camera shows, the whole room, or the node it is on (a pond for fish, a meadow for butterflies).',
    'It reads the game’s weather (🌦 blocks): rain and storms fade them away, and fireflies come out only when weatherDay is 0 (night). With no weather reading yet, fireflies stay hidden. They steer a little away from the player.',
  ],
  settings: [
    { key: 'kind', label: 'What lives here', kind: 'choice', default: 'butterflies', options: [['butterflies', '🦋 butterflies'], ['birds', '🐦 birds'], ['fireflies', '✨ fireflies (night only)'], ['fish', '🐟 fish'], ['leaves', '🍃 falling leaves']] },
    { key: 'emoji', label: 'Emoji (your own)', kind: 'text', default: '', blank: 'the kind’s own', hint: 'One or several, separated by spaces: 🐝 🐞. Blank: the kind’s own.' },
    { key: 'count', label: 'How many (up to 60)', kind: 'number', default: 12, min: 0, max: MAX_CREATURES },
    { key: 'area', label: 'Where', kind: 'choice', default: 'view', options: [['view', '📷 what the camera shows'], ['room', '🗺 the whole room'], ['node', '📦 the node it is on']] },
    { key: 'size', label: 'Size (px)', kind: 'number', default: 18, min: 4, max: 200 },
    { key: 'speed', label: 'Speed (px/s)', kind: 'number', default: 40, min: 0, max: 1000 },
    { key: 'opacity', label: 'Opacity (%)', kind: 'number', default: 100, min: 0, max: 100 },
    { key: 'avoid', label: '🧍 Keeps away from the player (px)', kind: 'number', default: 60, min: 0, max: 600, hint: '0: ignores the player.' },
    { key: 'hideRain', label: '🌧 Hide when it rains', kind: 'bool', default: true, hint: 'Rain and storms (the game’s weather) fade them out.' },
  ],
  summary: (s) => [
    `${countOf(s)} ${kindOf(s)}`,
    text(s.emoji) ? emojiOf(s).join(' ') : '',
    areaOf(s) === 'view' ? 'in view' : areaOf(s) === 'room' ? 'whole room' : 'in this node',
    bool(s.hideRain) ? 'hide in rain' : '',
  ].filter(Boolean).join(' · '),
  warn: (s) => (countOf(s) === 0 ? '🦋 How many is 0, so nothing is drawn.' : null),
  events: (s) => [event('draw', [code(drawCode(s))])],
};
