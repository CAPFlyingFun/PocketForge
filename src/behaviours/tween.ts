// behaviours/tween.ts
// ------------------------------------------------------------
// 🎬 TWEEN: over some seconds it's drawn moved, turned, grown or faded --
// from how it looks to the values you give, or from them to how it looks (it
// arrives: pops in, slides in, fades in) -- with an easing, once as it's made
// or each time a 📨 message comes, once, there and back, or over and over.
//
// It only changes how it LOOKS: what it changes is self.look (a shift, a turn, a
// stretch round its 📍 pivot, how see-through it is), which is drawn and nothing
// else -- so where it touches and collides stays where it is (INTEGRATION.md: "a
// copy's look"). To move it for real, there are the 🎞 Glide blocks. Each ✨
// look behaviour adds its part to self.look, so they stack in any order.
//
// Its easings are the 🎞 Glide blocks' own (runtime.ts easeOf): smooth, fast
// then slows, slow then fast, overshoots a little, bounces, steady.
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created                  it starts (as it's made), drawn at its start this frame
//   📨 When it gets message "go"     (one for each message) it starts again from its start
//   🌇 Every frame, last             where its tween has it this frame, laid on its look
//
// What it keeps about a copy: self.vars._tween (when it started, and whether it's done).
// It tells the copy 📨 "tween done" when it has got there (once), or back (there and back).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, indent, lines, lit, messageEvent, num, text } from './make';

const xOf = (s: Settings) => num(s.x, 0, -5000, 5000);
const yOf = (s: Settings) => num(s.y, 0, -5000, 5000);
const turnOf = (s: Settings) => num(s.turn, 0, -3600, 3600);
const sizeOf = (s: Settings) => num(s.size, 0, 0, 20);
const alphaOf = (s: Settings) => num(s.alpha, 1, 0, 1);
const secondsOf = (s: Settings) => num(s.seconds, 0.4, 0.05, 60);
const waitOf = (s: Settings) => num(s.wait, 0, 0, 60);
/** The messages it starts on ("go, tapped": two), each once (none unless it starts on a message). */
const messagesOf = (s: Settings) => (s.start === 'message' || s.start === 'both'
  ? [...new Set(text(s.message).split(',').map((m) => m.trim()).filter(Boolean))] : []);
const onMade = (s: Settings) => s.start !== 'message';
/** It ends (once, or there and back): then it says so. */
const ends = (s: Settings) => s.repeat !== 'loop' && s.repeat !== 'pingpong';
/** Whether it changes anything at all. */
const changes = (s: Settings) => !!(xOf(s) || yOf(s) || turnOf(s) || sizeOf(s) !== 1 || alphaOf(s) !== 1);

/** The 🎞 Glide blocks' easings (runtime.ts easeOf), as code: what it says, and the function. */
const EASES: Record<string, [string, string]> = {
  smooth: ['smooth: eases in and out', 'const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);'],
  out: ['fast, then slows', 'const ease = (t) => 1 - Math.pow(1 - t, 3);'],
  in: ['slow, then fast', 'const ease = (t) => t * t * t;'],
  back: ['overshoots a little, then settles', 'const ease = (t) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };'],
  bounce: ['bounces', lines(
    'const ease = (t) => {',
    '  const n = 7.5625, d = 2.75;',
    '  if (t < 1 / d) return n * t * t;',
    '  if (t < 2 / d) { t -= 1.5 / d; return n * t * t + 0.75; }',
    '  if (t < 2.5 / d) { t -= 2.25 / d; return n * t * t + 0.9375; }',
    '  t -= 2.625 / d;',
    '  return n * t * t + 0.984375;',
    '};',
  )],
  linear: ['steady', 'const ease = (t) => t;'],
};
const easeOf = (s: Settings) => EASES[String(s.ease)] ?? EASES.back;

/** What it changes, in words ("moved 0, -40 px, × 0"). */
function changeWords(s: Settings): string {
  return [
    (xOf(s) || yOf(s)) && `moved ${lit(xOf(s))}, ${lit(yOf(s))} px`,
    turnOf(s) && `turned ${lit(turnOf(s))}°`,
    sizeOf(s) !== 1 && `size × ${lit(sizeOf(s))}`,
    alphaOf(s) !== 1 && `${lit(alphaOf(s) * 100)}% solid`,
  ].filter(Boolean).join(', ') || 'nothing changed';
}

/** 1 + d × m, as code ("1 + 0.3 * m", "1 - 1 * m"). */
const towards = (d: number, m: string) => (d < 0 ? `1 - ${lit(-d)} * ${m}` : `1 + ${lit(d)} * ${m}`);

/** Its values laid on its look, m of the way (0: how it looks, 1: all of these). */
function valuesCode(s: Settings, m: string): string {
  const x = xOf(s), y = yOf(s), t = turnOf(s), z = sizeOf(s), a = alphaOf(s);
  return lines(
    x !== 0 && `self.look.x += ${lit(x)} * ${m};`,
    y !== 0 && `self.look.y += ${lit(y)} * ${m};`,
    t !== 0 && `self.look.turn += ${lit(t)} * ${m};`,
    z !== 1 && lines(
      `// its size: × ${lit(z)} at "these", its own (× 1) at how it looks -- round its 📍 pivot`,
      `const s = Math.max(0, ${towards(z - 1, m)});`,
      'self.look.sx *= s;',
      'self.look.sy *= s;',
    ),
    a !== 1 && lines(
      `// how solid: ${lit(a * 100)}% at "these", as it is at how it looks`,
      `self.look.alpha *= Math.max(0, ${towards(a - 1, m)});`,
    ),
  );
}

/** All of its values laid on its look (its start, arriving: drawn so the frame it's made). */
function startValuesCode(s: Settings): string {
  const x = xOf(s), y = yOf(s), t = turnOf(s), z = sizeOf(s), a = alphaOf(s);
  return lines(
    x !== 0 && `self.look.x += ${lit(x)};`,
    y !== 0 && `self.look.y += ${lit(y)};`,
    t !== 0 && `self.look.turn += ${lit(t)};`,
    z !== 1 && `self.look.sx *= ${lit(z)};\nself.look.sy *= ${lit(z)};`,
    a !== 1 && `self.look.alpha *= ${lit(a)};`,
  );
}

/** How far along it is, by its repeat (u: its tweens gone, 0..; p: 0 at its start .. 1 at its end). */
function repeatCode(s: Settings): string {
  const sec = lit(secondsOf(s));
  if (s.repeat === 'back') return lines(
    `// there and back: there over ${sec} s, back over ${sec} s, then it stays at its start (📨 "tween done")`,
    'const p = u < 1 ? u : Math.max(0, 2 - u);',
    'if (u >= 2 && !tw.done) { tw.done = true; game.send(\'tween done\', self); }',
  );
  if (s.repeat === 'loop') return lines(
    '// over and over: from its start to its end, then from its start again',
    'const p = u - Math.floor(u);',
  );
  if (s.repeat === 'pingpong') return lines(
    '// there and back, over and over',
    'const q = u % 2;',
    'const p = q < 1 ? q : 2 - q;',
  );
  return lines(
    '// once: it stays at its end, and says so (📨 "tween done")',
    'const p = Math.min(1, u);',
    'if (u >= 1 && !tw.done) { tw.done = true; game.send(\'tween done\', self); }',
  );
}

function stepEndCode(s: Settings): string {
  const [easeWords, easeFn] = easeOf(s);
  const from = s.way !== 'to';
  return lines(
    '// 🎬 Tween: where its tween has it this frame -- drawn only (self.look): where it touches and collides stays as it is',
    '{',
    '  const tw = self.vars._tween;',
    '  if (tw) {',
    indent(lines(
      `// how far along it is: 0 at its start, 1 at its end (it takes ${lit(secondsOf(s))} s${waitOf(s) ? '; waiting first, it\'s at its start' : ''})`,
      `const u = Math.max(0, (game.time - tw.at) / ${lit(secondsOf(s))});`,
      repeatCode(s),
      `// eased: ${easeWords}`,
      easeFn,
      from
        ? lines(`// how much of "these" (${changeWords(s)}) is on it: from all of them (1) to how it really looks (0)`, 'const m = 1 - ease(p);')
        : lines(`// how much of "these" (${changeWords(s)}) is on it: from how it looks (0) to all of them (1)`, 'const m = ease(p);'),
      valuesCode(s, 'm'),
    ), '    '),
    '  }',
    '}',
  );
}

/** It starts: when, and (from "these") how it's drawn the frame it starts in. */
function startCode(s: Settings, why: string): string {
  const w = waitOf(s);
  return lines(
    `// 🎬 Tween: ${why} -- it starts${w ? ` (after waiting ${lit(w)} s)` : ''}, from its start`,
    `self.vars._tween = { at: game.time${w ? ` + ${lit(w)}` : ''}, done: false };`,
  );
}

export const tween: BehaviourDef = {
  id: 'tween',
  icon: '🎬',
  name: 'Tween',
  group: '✨ Looks & effects',
  what: 'Over some seconds it’s drawn moved, turned, grown or faded, with an easing — pops in as it’s made, squishes when tapped… Drawn only.',
  words: 'tween tweening animate animation ease easing glide slide pop pop in appear entrance intro grow shrink spin turn rotate fade move squish squash bounce overshoot yoyo ping pong loop juice game feel',
  help: [
    'Over the seconds you give, it’s drawn moved, turned, grown or faded: ⬅️ from your values to how it really looks (it arrives: pops in from × 0, slides in, fades in), or ➡️ from how it looks to your values.',
    'With an easing (the 🎞 Glide blocks’ own: smooth, fast then slows, slow then fast, overshoots a little, bounces, steady), once as it’s made or each time it gets a 📨 message (“tapped”), once, there and back, over and over, or there and back over and over.',
    'It only changes how it LOOKS: where it touches and collides stays where it is (to move it for real, use the 🎞 Glide blocks). It turns and grows round its 📍 pivot. Stack it with the other ✨ looks in any order.',
    'It sends this copy 📨 tween done when it has got there (or back): add that event with one tap.',
  ],
  settings: [
    { key: 'start', label: 'Starts', kind: 'choice', default: 'made', options: [['made', '✨ as it’s made'], ['message', '📨 each time it gets a message'], ['both', '✨📨 as it’s made, and each time it gets a message']] },
    { key: 'message', label: 'Message', kind: 'text', default: 'go', shown: (s) => s.start === 'message' || s.start === 'both', hint: 'Several: go, tapped.' },
    { key: 'way', label: 'Goes', kind: 'choice', default: 'from', options: [['from', '⬅️ from these to how it looks (it arrives)'], ['to', '➡️ from how it looks to these']] },
    { key: 'x', label: '↔ Moved across by (px)', kind: 'number', default: 0, min: -5000, max: 5000 },
    { key: 'y', label: '↕ Moved down by (px)', kind: 'number', default: 0, min: -5000, max: 5000, hint: '− is up.' },
    { key: 'turn', label: '🔄 Turned by (°)', kind: 'number', default: 0, min: -3600, max: 3600, hint: 'Counter-clockwise (− the other way), round its 📍 pivot.' },
    { key: 'size', label: '🔍 Size (× its own)', kind: 'number', default: 0, min: 0, max: 20, hint: '1: its own size; 0: nothing at all.' },
    { key: 'alpha', label: '👻 How solid (1 solid … 0 see-through)', kind: 'number', default: 1, min: 0, max: 1 },
    { key: 'seconds', label: 'Takes (s)', kind: 'number', default: 0.4, min: 0.05, max: 60 },
    { key: 'ease', label: 'How', kind: 'choice', default: 'back', options: [['smooth', '〰️ smooth (eases in and out)'], ['out', '🛬 fast, then slows'], ['in', '🛫 slow, then fast'], ['back', '🎯 overshoots a little, then settles'], ['bounce', '🏀 bounces'], ['linear', '➖ steady']] },
    { key: 'repeat', label: 'Plays', kind: 'choice', default: 'once', options: [['once', '1️⃣ once (it stays at the end)'], ['back', '↩️ there and back'], ['loop', '🔁 over and over'], ['pingpong', '🏓 there and back, over and over']] },
    { key: 'wait', label: 'Waits first (s)', kind: 'number', default: 0, min: 0, max: 60 },
  ],
  summary: (s) => [
    s.start === 'message' ? `on ${messagesOf(s).join(', ') || '…'}` : s.start === 'both' ? `as it’s made and on ${messagesOf(s).join(', ') || '…'}` : 'as it’s made',
    s.way === 'to' ? `to ${changeWords(s)}` : `from ${changeWords(s)}`,
    `${lit(secondsOf(s))} s`,
    s.repeat === 'back' ? 'there and back' : s.repeat === 'loop' ? 'over and over' : s.repeat === 'pingpong' ? 'ping-pong' : '',
  ].filter(Boolean).join(' · '),
  warn: (s) =>
    !changes(s) ? 'It doesn’t change anything: give it a move, a turn, a size, or how solid it is.'
      : s.start === 'message' && !messagesOf(s).length ? 'It never starts: give it a message to start on.'
        : null,
  events: (s) => [
    ...(onMade(s) ? [event('create', [code(lines(
      startCode(s, 'just made'),
      s.way !== 'to' && changes(s) && lines('// (and this frame it\'s drawn at its start: all of "these")', startValuesCode(s)),
    ))])] : []),
    ...messagesOf(s).map((m) => event('message', [code(startCode(s, `got "${m}"`))], m)),
    event('stepEnd', [code(stepEndCode(s))]),
  ],
  optional: [
    { key: 'done', icon: '🎬', label: 'When the tween is done', help: 'It has got there (or, there and back, back again): what comes next.', shown: ends, make: () => messageEvent('tween done', '🎬 Tween sends "tween done" to this copy when it has got there (or back).\nYour blocks go under this line.') },
  ],
};
