// behaviours/platform.ts
// ------------------------------------------------------------
// 🧱 PLATFORM: something 🦘 Platformer characters stand on -- solid, or jump-through -- and that may move,
// carrying whatever stands on it.
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created          what it is (self.vars._platform), its node's name on the game's list of platforms
//                            (game.vars._platforms), and, 🛤 along a path, off it goes
//   🌅 Every frame, first    ↔ across and back / ↕ up and down and back (when it moves by itself that way)
//
// It's the 🦘 Platformer characters that stand on it: each one looks at the platforms on game.vars._platforms at the
// end of every frame, stops at a solid one's sides and underside, lands on its top -- a jump-through one's only from
// above -- and, standing on one as the frame began, goes where it went. So it carries them however it moves: by
// itself here, along a path, by a glide, by its own speed, or by your blocks. (It moves by itself at the start of the
// frame, before anything else, so everything that frame sees it where it is.)
//
// What it keeps about a copy: self.vars._platform (kind 'solid' or 'through', whether down + jump drops through it,
// and -- for ↔ and ↕ -- where it goes from and how long it's been moving). Where it goes from is read on its first
// frame, so 🧲 Grid snapping has put it on its cell by then, whichever was added first; ✋ dragged, it stays still
// and goes on from where it's put down. A character that comes to stand on it sends it 📨 "stood on" ("other").
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { blank, bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

const ticked = (s: Settings, key: string) => s[key] === undefined || bool(s[key]);
const through = (s: Settings) => s.kind === 'through';
const movesOf = (s: Settings) => (s.moves === 'x' || s.moves === 'y' || s.moves === 'path' ? s.moves : 'none');
const back = (s: Settings) => movesOf(s) === 'x' || movesOf(s) === 'y';
const distOf = (s: Settings) => num(s.dist, 160, -5000, 5000);
const secsOf = (s: Settings) => num(s.secs, 2, 0.2, 120);
const pathOf = (s: Settings) => text(s.path);
const pathSpeedOf = (s: Settings) => num(s.pathSpeed, 1.5, 0.1, 40);

/** ✨ What it is, on the game's list; along its path. */
function createCode(s: Settings): string {
  const kind = through(s) ? 'through' : 'solid', drop = through(s) && ticked(s, 'drop');
  return lines(
    through(s)
      ? `// 🧱 Platform: jump-through -- 🦘 Platformer characters stand on it, and jump up through it from below${drop ? ' (⬇ down + jump drops them through it)' : ''}`
      : '// 🧱 Platform: solid -- 🦘 Platformer characters stand on it, and can\'t walk or jump through it',
    '// what it is, for them (self.vars._platform); where it goes from, and how long it\'s moved (for going there and back)',
    `self.vars._platform = { kind: '${kind}', drop: ${drop}, homeX: null, homeY: null, t: 0 };`,
    '{',
    '  // its node\'s name on the game\'s list of platforms: the characters look at every copy of the nodes on it',
    '  const list = Array.isArray(game.vars._platforms) ? game.vars._platforms : (game.vars._platforms = []);',
    '  if (!list.includes(self.name)) list.push(self.name);',
    '}',
    movesOf(s) === 'path' && (pathOf(s)
      ? lines(
        `// 🛤 along the path ${q(pathOf(s))}, ${lit(pathSpeedOf(s))} px a frame: back and forth (round and round, if the path is closed)`,
        '{',
        `  const path = game.pathNamed(${q(pathOf(s))});`,
        `  self.followPath(${q(pathOf(s))}, ${lit(pathSpeedOf(s))}, path && path.closed ? 'loop' : 'back');`,
        '}',
      )
      : '// (🛤 along a path: no path is picked yet, so it stays where it is)'),
  );
}

/** 🌅 Every frame, first: across and back, or up and down and back. */
function moveCode(s: Settings): string {
  const d = distOf(s), t = secsOf(s), smooth = ticked(s, 'smooth'), x = movesOf(s) === 'x';
  const way = x ? (d >= 0 ? 'right' : 'left') : (d >= 0 ? 'up' : 'down');
  return lines(
    `// 🧱 Platform: ${x ? '↔ across' : '↕ up and down'} and back -- ${lit(Math.abs(d))} px (${way} first), ${lit(t)} s each way${smooth ? ', slowing down at each end' : ', at a steady speed'}`,
    '// (what stands on it goes where it goes)',
    'if (self.vars._platform) {',
    '  const m = self.vars._platform;',
    '  // where it goes from: where it is as it starts (once anything that puts it in place as it\'s made -- 🧲 Grid',
    '  // snapping -- has); and ✋ while it\'s held by a finger it stays still: where it\'s put down is where it goes from',
    '  if (typeof m.homeX !== \'number\') {',
    '    m.homeX = self.x;',
    '    m.homeY = self.y;',
    '  }',
    '  if (!self.dragging) m.t += game.dt;',
    '  // how far along its way it is: 0 where it goes from, 1 at the far end, and back',
    `  const u = (m.t / ${lit(t)}) % 2, along = u <= 1 ? u : 2 - u;`,
    smooth
      ? '  // (eased: slow at each end, fastest in the middle)\n  const k = (1 - Math.cos(Math.PI * along)) / 2;'
      : '  const k = along;',
    x
      ? `  if (self.dragging) m.homeX = self.x - ${lit(d)} * k;\n  else self.x = m.homeX + ${lit(d)} * k;`
      : `  if (self.dragging) m.homeY = self.y + ${lit(d)} * k;\n  else self.y = m.homeY - ${lit(d)} * k;`,
    '}',
  );
}

export const platform: BehaviourDef = {
  id: 'platform',
  icon: '🧱',
  name: 'Platform',
  group: '🏃 Moving',
  what: 'Something 🦘 Platformer characters stand on: solid, or jump-through. One that moves carries them.',
  words: 'platform floor ground ledge solid jump through jump-through one way oneway moving lift elevator cloud bridge carry ride stand on drop down',
  help: [
    'Makes it something 🦘 Platformer characters stand on. 🧱 Solid: they land on it and can’t walk or jump through it. ⬆ Jump-through: they jump up through it from below and land on top; ⬇ down + jump drops them through it, if you let it.',
    'It can move by itself — ↔ across and back, ↕ up and down and back (from where it’s placed), or 🛤 along one of the room’s paths — or be moved by your blocks (its speed, a glide, a path). Whatever stands on it rides along.',
    'A character that comes to stand on it sends it 📨 stood on (the character is “other”): add the event with one tap — a platform that crumbles, sinks or springs.',
    'Only platformer characters stand on it: for walls that stop everything, use solid tiles.',
  ],
  settings: [
    { key: 'kind', label: 'Kind', kind: 'choice', default: 'solid', options: [['solid', '🧱 Solid: stand on it, nothing goes through it'], ['through', '⬆ Jump-through: stand on it, jump up through it from below']] },
    { key: 'drop', label: '⬇ Down + jump drops down through it', kind: 'bool', default: true, shown: through },
    { key: 'moves', label: 'It moves', kind: 'choice', default: 'none', options: [['none', '📍 Not by itself (your blocks may move it)'], ['x', '↔ Across and back'], ['y', '↕ Up and down and back'], ['path', '🛤 Along a path']] },
    { key: 'dist', label: 'How far (px)', kind: 'number', default: 160, min: -5000, max: 5000, shown: back, hint: 'From where it’s placed: right first (↔), up first (↕). A minus goes the other way first.' },
    { key: 'secs', label: 'Seconds each way', kind: 'number', default: 2, min: 0.2, max: 120, shown: back },
    { key: 'smooth', label: 'Slows down at each end', kind: 'bool', default: true, shown: back },
    { key: 'path', label: 'Path', kind: 'path', default: '', blank: 'pick one', shown: (s) => movesOf(s) === 'path', hint: 'One of this room’s 〰 Paths, by its name. It goes back and forth along it (round and round, if it’s closed).' },
    { key: 'pathSpeed', label: 'Speed along it (px a frame)', kind: 'number', default: 1.5, min: 0.1, max: 40, shown: (s) => movesOf(s) === 'path' },
  ],
  summary: (s) => [
    through(s) ? `jump-through${ticked(s, 'drop') ? ', ⬇ drops' : ''}` : 'solid',
    movesOf(s) === 'x' ? `↔ ${lit(Math.abs(distOf(s)))} px` : movesOf(s) === 'y' ? `↕ ${lit(Math.abs(distOf(s)))} px` : movesOf(s) === 'path' ? `🛤 ${pathOf(s) || '(no path)'}` : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    obj.gui ? '📌 It stays on the screen: platformer characters stand on platforms in the room.'
      : movesOf(s) === 'path' && blank(s.path) ? '🛤 Pick the path it goes along (one of this room’s 〰 Paths): until then it doesn’t move.'
        : back(s) && distOf(s) === 0 ? 'How far is 0: it doesn’t move.'
          : null,
  events: (s) => [
    event('create', [code(createCode(s))]),
    ...(back(s) ? [event('stepBegin', [code(moveCode(s))])] : []),
  ],
  optional: [
    { key: 'stoodOn', icon: '🦶', label: 'When stood on', help: 'A 🦘 Platformer character comes to stand on it (“other” is who): crumble, sink, bounce it up.', make: () => messageEvent('stood on', '🧱 Platform: a 🦘 Platformer character sends "stood on" to this copy when it comes to stand on it\n(it\'s "other"). Your blocks go under this line.') },
  ],
};
