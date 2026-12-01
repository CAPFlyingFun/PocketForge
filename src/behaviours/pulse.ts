// behaviours/pulse.ts
// ------------------------------------------------------------
// 💓 PULSE: it grows a little and shrinks back, over and over -- a heart
// beating, a pickup that wants to be noticed, a button that breathes.
//
// It only changes how it LOOKS, never its size in the game: what it changes is
// self.look (a stretch round its 📍 pivot), which is drawn and nothing else -- so
// where it touches, collides and is tapped stays its own size (INTEGRATION.md:
// "a copy's look"). Every frame starts self.look at nothing again; each ✨ look
// behaviour adds its part to it, so they stack in any order.
//
// The events it makes (all of them Custom code, each one explained):
//   🌇 Every frame, last     how much it has grown this frame, laid on its look
//
// What it keeps about a copy: self.vars._pulse (its own moment in the pulse -- a
// crowd isn't in step -- how much it pulses now, 0..1, and which pulse it's on).
// It tells the copy 📨 "beat" each time a pulse starts.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, messageEvent, num, text } from './make';

const growOf = (s: Settings) => num(s.grow, 10, 0, 300);
const secondsOf = (s: Settings) => num(s.seconds, 1, 0.1, 30);
/** Its "only while" check, as typed (a ; at its end left off). */
const whenOf = (s: Settings) => text(s.when).replace(/;+\s*$/, '').trim();
/** It can be held still: while it's dragged, or while its "only while" check isn't true. */
const canRest = (s: Settings) => bool(s.calm) || !!whenOf(s);

/** How much it has grown at f (0..1 through a pulse), as code: g, 0 its own size .. 1 all of it. */
function shapeCode(s: Settings): string {
  if (s.style === 'heart') return lines(
    '// how much it has grown (0: its own size, 1: all of it) -- a heartbeat: two quick beats, then a rest',
    'const beat = (a, w) => (f >= a && f < a + w ? Math.sin(Math.PI * (f - a) / w) : 0);',
    'const g = Math.max(beat(0, 0.14), 0.7 * beat(0.2, 0.16));',
  );
  if (s.style === 'pop') return lines(
    '// how much it has grown (0: its own size, 1: all of it) -- a quick pop, then a rest (look at me!)',
    'const g = f < 0.22 ? Math.sin(Math.PI * f / 0.22) : 0;',
  );
  return lines(
    '// how much it has grown (0: its own size, 1: all of it) -- breathing in and out, smoothly',
    'const g = 0.5 - 0.5 * Math.cos(f * Math.PI * 2);',
  );
}

/** Its stretch this frame laid on its look (s the grow: 1 its own size). */
function growCode(s: Settings, k: string): string {
  const a = lit(growOf(s) / 100);
  if (s.how === 'tall') return lines('// grows taller only, round its 📍 pivot', `self.look.sy *= 1 + ${a} * g${k};`);
  if (s.how === 'wide') return lines('// grows wider only, round its 📍 pivot', `self.look.sx *= 1 + ${a} * g${k};`);
  if (s.how === 'squash') return lines(
    '// squash & stretch: taller and thinner as it grows (it keeps its area), round its 📍 pivot',
    `const s = 1 + ${a} * g${k};`,
    'self.look.sy *= s;',
    'self.look.sx *= 1 / s;',
  );
  return lines(
    '// grows evenly, round its 📍 pivot',
    `const s = 1 + ${a} * g${k};`,
    'self.look.sx *= s;',
    'self.look.sy *= s;',
  );
}

const STYLE_WORDS: Record<string, string> = { breathe: 'breathing in and out', heart: 'a heartbeat', pop: 'a quick pop' };

function stepEndCode(s: Settings): string {
  const sec = secondsOf(s), rest = canRest(s);
  const why = [bool(s.calm) && 'it holds still while it\'s dragged', whenOf(s) && `it pulses only while ${whenOf(s)}`].filter(Boolean).join(', and ');
  const on = [bool(s.calm) && '!self.dragging', whenOf(s) && `(${whenOf(s)})`].filter(Boolean).join(' && ');
  const k = rest ? ' * p.k' : '';
  const grows = lines(shapeCode(s), growCode(s, k));
  return lines(
    `// 💓 Pulse: grows ${lit(growOf(s))}% and back, a pulse every ${lit(sec)} s, ${STYLE_WORDS[String(s.style)] ?? STYLE_WORDS.breathe} -- drawn only`,
    '// (self.look): where it touches and collides stays its own size',
    '{',
    `  // what it keeps: ${bool(s.random) ? 'its own moment in the pulse (a crowd isn\'t in step)' : 'its moment in the pulse (every copy in step)'},${rest ? ' how much it pulses now (1: all of it),' : ''} and which pulse it's on`,
    `  const p = self.vars._pulse || (self.vars._pulse = { at: ${bool(s.random) ? 'Math.random()' : '0'},${rest ? ' k: 1,' : ''} n: -1 });`,
    rest && indent(lines(
      `// ${why}: it eases out, and back in`,
      `const want = ${on} ? 1 : 0;`,
      'p.k += (want - p.k) * Math.min(1, game.dt * 10);',
      'if (Math.abs(want - p.k) < 0.01) p.k = want;',
    )),
    indent(lines(
      `// how far through its pulse it is (0 → 1: a pulse every ${lit(sec)} s)`,
      `const u = game.time / ${lit(sec)} + p.at;`,
      'const f = u - Math.floor(u);',
      '// a new pulse: 📨 "beat" to this copy (a heartbeat\'s sound, a sparkle)',
      'if (Math.floor(u) !== p.n) {',
      `  if (p.n !== -1${rest ? ' && want' : ''}) game.send('beat', self);`,
      '  p.n = Math.floor(u);',
      '}',
    )),
    rest ? indent(lines('if (p.k > 0) {', indent(grows), '}')) : indent(grows),
    '}',
  );
}

export const pulse: BehaviourDef = {
  id: 'pulse',
  icon: '💓',
  name: 'Pulse',
  group: '✨ Looks & effects',
  what: 'Grows a little and shrinks back, over and over — a heartbeat, a pickup that wants to be noticed. Drawn only.',
  words: 'pulse pulsing heartbeat heart beat breathe breathing grow shrink scale throb pop squash stretch jelly attention notice pickup button juice game feel',
  help: [
    'It grows a little and shrinks back, over and over: breathing in and out, a heartbeat (two quick beats, then a rest), or a quick pop now and then that says “look at me!”.',
    'Evenly, taller or wider only, or squash & stretch (taller and thinner, keeping its area). It grows round its 📍 pivot: put the pivot at its feet and it grows up from the ground.',
    'It only changes how it LOOKS: where it touches, collides and is tapped stays its own size. Stack it with 🎈 Bob & sway, 📳 Shake and the other ✨ looks, in any order.',
    'It holds still while it’s dragged, and — if you give a check — only pulses while it’s true (game.health < 30). It sends this copy 📨 beat as each pulse starts: add that event with one tap for a sound on each beat.',
  ],
  settings: [
    { key: 'grow', label: 'Grows by (%)', kind: 'number', default: 10, min: 0, max: 300 },
    { key: 'seconds', label: 'One pulse takes (s)', kind: 'number', default: 1, min: 0.1, max: 30, hint: 'Smaller is faster.' },
    { key: 'style', label: 'Pulses', kind: 'choice', default: 'breathe', options: [['breathe', '〰️ breathing in and out, smoothly'], ['heart', '💓 a heartbeat (two quick beats, then a rest)'], ['pop', '🔔 a quick pop, then a rest (look at me!)']] },
    { key: 'how', label: 'Grows', kind: 'choice', default: 'even', options: [['even', '⬛ evenly'], ['tall', '↕ taller only'], ['wide', '↔ wider only'], ['squash', '🫧 taller and thinner (squash & stretch)']] },
    { key: 'random', label: 'Each copy starts at its own moment (a crowd isn’t in step)', kind: 'bool', default: true },
    { key: 'calm', label: 'Holds still while it’s dragged', kind: 'bool', default: true },
    { key: 'when', label: 'Only while', kind: 'expr', default: '', blank: 'always', hint: 'A check, e.g. game.health < 30. Blank: always.' },
  ],
  summary: (s) => [
    `grows ${lit(growOf(s))}%`,
    s.style === 'heart' ? 'a heartbeat' : s.style === 'pop' ? 'a quick pop' : 'breathes',
    `every ${lit(secondsOf(s))} s`,
    whenOf(s) ? `while ${whenOf(s)}` : '',
  ].filter(Boolean).join(' · '),
  warn: (s) => (!growOf(s) ? 'It doesn’t grow: give it a size to grow by.' : null),
  events: (s) => [event('stepEnd', [code(stepEndCode(s))])],
  optional: [
    { key: 'beat', icon: '💓', label: 'When it beats', help: 'Each time a pulse starts: a heartbeat’s sound, a sparkle.', make: () => messageEvent('beat', '💓 Pulse sends "beat" to this copy each time a pulse starts.\nYour blocks go under this line.') },
  ],
};
