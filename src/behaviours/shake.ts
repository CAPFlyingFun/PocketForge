// behaviours/shake.ts
// ------------------------------------------------------------
// 📳 SHAKE: it shakes for a moment when a 📨 message comes ("hurt", "hit") --
// hard as it starts, dying down to nothing -- and, if you like, the camera too.
//
// It only changes how it LOOKS: what it changes is self.look (a shift, or a
// turn for a wobble), which is drawn and nothing else -- so where it touches,
// collides and is tapped stays where it is, and a shake never knocks it into a
// wall (INTEGRATION.md: "a copy's look"). Each ✨ look behaviour adds its part
// to self.look, so they stack in any order.
//
// The camera's shake is the game's own (🎥 Shake the screen: game.camera.shake).
//
// The events it makes (all of them Custom code, each one explained):
//   📨 When it gets message "hurt"   (one for each message) the shake starts, again from the start
//   🌇 Every frame, last             shaking? where the shake has it this frame, added to its look
//
// What it keeps about a copy: self.vars._shake (when its shake started, and until when).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { block, code, event, lines, lit, messageEvent, num, text } from './make';

const strengthOf = (s: Settings) => num(s.strength, 6, 0, 100);
const secondsOf = (s: Settings) => num(s.seconds, 0.3, 0.05, 10);
const cameraOf = (s: Settings) => num(s.camera, 0, 0, 100);
/** The messages it shakes on ("hurt, hit": two), each once. */
const messagesOf = (s: Settings) => [...new Set(text(s.message).split(',').map((m) => m.trim()).filter(Boolean))];
const shakes = (s: Settings) => messagesOf(s).length > 0;

const HOW_WORDS: Record<string, string> = { both: 'every way', x: 'side to side', y: 'up and down', turn: 'a wobble: it turns' };

/** Where the shake has it this frame, added to its look (a: how hard now). */
function moveCode(s: Settings): string {
  if (s.how === 'x') return 'self.look.x += self.noise(-a, a, 30, 1);';
  if (s.how === 'y') return 'self.look.y += self.noise(-a, a, 30, 2);';
  if (s.how === 'turn') return '// (round its 📍 pivot, as many degrees as it would shake pixels)\nself.look.turn += self.noise(-a, a, 30, 3);';
  return 'self.look.x += self.noise(-a, a, 30, 1);\nself.look.y += self.noise(-a, a, 30, 2);';
}

function stepEndCode(s: Settings): string {
  const turn = s.how === 'turn';
  return lines(
    '// 📳 Shake: shaking this frame? -- drawn only (self.look): where it touches and collides stays where it is',
    '{',
    '  const sh = self.vars._shake;',
    '  if (sh && game.time < sh.until) {',
    `    // as hard as ${lit(strengthOf(s))}${turn ? '°' : ' px'} as it starts, dying down to nothing`,
    `    const a = ${lit(strengthOf(s))} * (sh.until - game.time) / (sh.until - sh.at);`,
    `    // a fast, smooth random shake (its own for each copy), ${HOW_WORDS[String(s.how)] ?? HOW_WORDS.both}`,
    moveCode(s).split('\n').map((l) => `    ${l}`).join('\n'),
    '  }',
    '}',
  );
}

function gotCode(s: Settings, message: string): string {
  return lines(
    `// 📳 Shake: got "${message}" -- it shakes for ${lit(secondsOf(s))} s (each "${message}" starts it again)`,
    '{',
    '  const sh = self.vars._shake || (self.vars._shake = { at: -1, until: -1 });',
    '  sh.at = game.time;',
    `  sh.until = game.time + ${lit(secondsOf(s))};`,
    '}',
  );
}

export const shake: BehaviourDef = {
  id: 'shake',
  icon: '📳',
  name: 'Shake',
  group: '✨ Looks & effects',
  what: 'Shakes for a moment when a 📨 message comes (“hurt”, “hit”) — and the camera too, if you like. Drawn only.',
  words: 'shake shaking shudder jitter wobble tremble rattle vibrate hit hurt damage impact bump camera screen shake juice game feel',
  help: [
    'When it gets a 📨 message (“hurt” or “hit”, from your own Send message, or another behaviour) it shakes — hard as it starts, dying down to nothing — every way, side to side, up and down, or in a wobble (it turns round its 📍 pivot). Each message starts it again.',
    'It can shake the camera too (the game’s own 🎥 Shake the screen), for as long as it shakes.',
    'It only changes how it LOOKS: where it touches and collides stays where it is, so a shake never knocks it into a wall. Stack it with 🎈 Bob & sway, 💓 Pulse, ✨ Flash & fade (it blinks on “hurt” too) in any order.',
  ],
  settings: [
    { key: 'message', label: 'Shakes when it gets message', kind: 'text', default: 'hurt, hit', blank: 'never', hint: 'Several: hurt, hit.' },
    { key: 'strength', label: 'How hard (px)', kind: 'number', default: 6, min: 0, max: 100, hint: 'A wobble turns it as many degrees.' },
    { key: 'seconds', label: 'For (s)', kind: 'number', default: 0.3, min: 0.05, max: 10 },
    { key: 'how', label: 'Shakes', kind: 'choice', default: 'both', options: [['both', '✥ every way'], ['x', '↔ side to side'], ['y', '↕ up and down'], ['turn', '🔄 a wobble (it turns)']] },
    { key: 'camera', label: 'Shakes the camera too (px)', kind: 'number', default: 0, min: 0, max: 100, hint: '0: the camera stays still.' },
  ],
  summary: (s) => [
    shakes(s) ? `on ${messagesOf(s).join(', ')}` : 'never',
    `${lit(strengthOf(s))}${s.how === 'turn' ? '°' : ' px'}`,
    `${lit(secondsOf(s))} s`,
    cameraOf(s) ? `the camera ${lit(cameraOf(s))} px` : '',
  ].filter(Boolean).join(' · '),
  warn: (s) =>
    !shakes(s) ? 'It never shakes: give it a message to shake on (hurt).'
      : !strengthOf(s) && !cameraOf(s) ? 'It doesn’t shake: give it a strength (or the camera one).'
        : null,
  events: (s) => [
    ...messagesOf(s).map((m) => event('message', [
      code(gotCode(s, m)),
      ...(cameraOf(s) > 0 ? [block('cameraShake', { strength: lit(cameraOf(s)), seconds: lit(secondsOf(s)) })] : []),
    ], m)),
    ...(strengthOf(s) > 0 ? [event('stepEnd', [code(stepEndCode(s))])] : []),
  ],
  optional: [
    {
      key: 'got', icon: '📨', label: 'When it gets its message', help: 'Your own blocks for the message it shakes on (“hurt”: lose a life, a sound).', shown: shakes,
      make: (s) => messageEvent(messagesOf(s)[0], `📳 Shake shakes it when it gets "${messagesOf(s)[0]}" (your blocks run too).\nYour blocks go under this line.`),
    },
  ],
};
