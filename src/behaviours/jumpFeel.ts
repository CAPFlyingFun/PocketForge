// behaviours/jumpFeel.ts  (id 'variableJump', shown as "Variable jump"; the file is named for the jump FEEL)
// ------------------------------------------------------------
// 🦘 VARIABLE JUMP: how a platformer's jump FEELS. 🦘 Platformer character and 💨 Move abilities already have coyote time
// and the jump buffer, so this does the rest: hold jump to go higher, let go for a short hop, and fall faster.
//   - HOLD: while jump is held on the way up, gravity is only "Gravity while holding jump (%)" of its own (default 70), so the
//     jump goes higher the longer it is held (about 100 / that % times the platformer's "Jump height").
//   - RELEASE: letting go on the way up cuts the rise to "Cut the rise to (%)" of its speed (default 45): a short hop. Not before
//     "Shortest hop (s)" has gone by (a quick tap still rises a little). Cut once a jump. Sends 📨 "short hop".
//   - FALL: falling, gravity is "Fall gravity (%)" of its own (default 130): a snappier fall, no floaty top.
//   - FAST FALL: falling with Down / S / the joystick down held, gravity is "Fast fall gravity (%)" (default 250; 100 = off).
//     self.vars.fastFalling is true while it does; 📨 "fast fall" is sent as it starts. (The platformer's top fall speed still holds.)
//   - Input: jump held = Space, Up, W, a controller's A, the 🎮 Jump action, or a held tap; a press is read raw (game.keyPressedRaw).
//   - Top-down (no 🦘 Platformer character) and 3D rooms: nothing.
// PUT IT BELOW THE PLATFORMER on the node, and UNTICK the platformer's "Let go early to hop" (it would cut the jump first).
// Variables: self.vars.fastFalling. What it keeps: self.vars._vj.
// Events (Custom code): ✨ created, 🔁 every frame.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, lines, lit, messageEvent, num, q, text } from './make';

const holdOf = (s: Settings) => num(s.holdGravity, 70, 10, 100);
const cutOf = (s: Settings) => num(s.cut, 45, 0, 100);
const minOf = (s: Settings) => num(s.minHold, 0.05, 0, 1);
const fallOf = (s: Settings) => num(s.fallGravity, 130, 10, 600);
const fastOf = (s: Settings) => num(s.fastFall, 250, 10, 1000);
const actionOf = (s: Settings) => (s.action === undefined ? 'Jump' : text(s.action));

const KEYS = ['Space', 'Up', 'W', 'Pad A'];

function createCode(): string {
  return lines(
    '// 🦘 Variable jump: what it keeps (when the jump began, whether it was fast falling)',
    'self.vars._vj = { was: false, start: -1e9, fast: false, pressAt: -1e9 };',
    'self.vars.fastFalling = false;',
  );
}

function stepCode(s: Settings): string {
  const action = actionOf(s);
  const pressed = [...KEYS.map((k) => `game.keyPressedRaw('${k}')`), ...(action ? [`game.actionPressed(${q(action)})`] : [])];
  const held = [...KEYS.map((k) => `game.keyHeld('${k}')`), ...(action ? [`game.action(${q(action)})`] : []), '(p.byTap && game.pointer && game.pointer.down)'];
  return lines(
    '// 🦘 Variable jump: hold to go higher, let go for a short hop, fall faster',
    'if (self.vars._vj) {',
    '  const v = self.vars._vj, p = self.vars._plat, now = game.time, k = Math.min(3, (Number(game.dt) || 1 / 60) * 60);',
    '  if (!p || game.is3d || self.dragging) {',
    '    // (top-down, 3D or dragged: nothing to shape)',
    '    v.was = false; v.fast = false; self.vars.fastFalling = false;',
    '  } else {',
    '    const g = self.gravity > 0 ? self.gravity : 0;',
    `    if (${pressed.join(' || ')}) v.pressAt = now;`,
    `    const held = ${held.join(' || ')} || now - v.pressAt < 0.001;`,
    '    // a new jump (the platformer set p.jumping this frame)',
    '    if (p.jumping && !v.was) { v.was = true; v.start = now; v.cutSeen = false; }',
    '    // any later jump in the air (double jump, wall kick) lifts the speed again: restart the shortest-hop timer',
    '    if (p.jumping && v.prevV !== undefined && self.vspeed < v.prevV - 0.5) { v.start = now; v.cutSeen = false; }',
    '    if (!p.jumping) v.was = false;',
    '    const rising = p.jumping && self.vspeed < 0;',
    '    // the platformer\'s own "Let go early to hop" cut it first: still say so (untick that box to use the Cut setting)',
    '    if (rising && p.cut && !held && !v.cutSeen && !false) { v.cutSeen = true; game.send(\'short hop\', self); }',
    '    if (rising) {',
    `      if (!held && !p.cut && now - v.start >= ${lit(minOf(s))}) {`,
    '        // ✂ let go on the way up: a short hop',
    `        self.vspeed *= ${lit(cutOf(s) / 100)};`,
    '        p.cut = true; v.cutSeen = true;',
    "        game.send('short hop', self);",
    '      } else if (held && !p.cut && g > 0) {',
    '        // ⬆ held: lighter gravity, a higher jump',
    `        self.vspeed -= g * k * ${lit(1 - holdOf(s) / 100)};`,
    '      }',
    '    }',
    '    let fast = false;',
    '    const sliding = (self.vars._wj && self.vars._wj.sliding) || self.vars.wallSliding === true;',
    '    if (self.vspeed > 0 && !p.ground && g > 0 && !sliding) {',
    "      const down = game.keyHeld('Down') || game.keyHeld('S') || (game.joy && game.joy.y > 0.5);",
    `      fast = !!down && ${lit(fastOf(s))} !== 100;`,
    `      self.vspeed += g * k * ((fast ? ${lit(fastOf(s))} : ${lit(fallOf(s))}) / 100 - 1);`,
    '    }',
    '    if (fast && !v.fast) game.send(\'fast fall\', self);',
    '    v.fast = fast; self.vars.fastFalling = fast; v.prevV = self.vspeed;',
    '  }',
    '}',
  );
}

export const jumpFeel: BehaviourDef = {
  id: 'variableJump',
  icon: '🦘',
  name: 'Variable jump',
  group: '🏃 Moving',
  what: 'Makes jumping feel good: hold jump to go higher, let go for a short hop, a snappier fall, and fast fall with Down.',
  words: 'variable jump jump height hold jump short hop release cut jump feel gravity fall faster fast fall snappy floaty heavy platformer coyote buffer mario celeste',
  help: [
    'Put it on the hero, BELOW 🦘 Platformer character, and untick the platformer’s “Let go early to hop” (it would cut the jump first). Coyote time and the jump buffer are already in the platformer (and 💨 Move abilities).',
    'Hold jump (Space, ⬆, W, a controller’s A, the Jump action, a held tap) and gravity is only “Gravity while holding jump” of its own on the way up: the longer it is held the higher it goes. Let go and the rise is cut to “Cut the rise to”: a short hop. 📨 short hop is sent.',
    '“Shortest hop” is how long it must have been rising before a release cuts it, so a quick tap still lifts off a little.',
    'Falling, gravity is “Fall gravity” of its own (over 100 is snappier). Holding Down / S (or the joystick down) in the air uses “Fast fall gravity” (100 = off); self.vars.fastFalling is true then and 📨 fast fall is sent as it starts.',
    'In a top-down game or a 3D room it does nothing.',
  ],
  settings: [
    { key: 'holdGravity', label: 'Gravity while holding jump (%)', kind: 'number', default: 70, min: 10, max: 100, hint: 'Under 100: the jump goes higher the longer it is held.' },
    { key: 'cut', label: 'Cut the rise to (%)', kind: 'number', default: 45, min: 0, max: 100, hint: 'Its upward speed when jump is let go early. 100 = no cut.' },
    { key: 'minHold', label: 'Shortest hop (seconds)', kind: 'number', default: 0.05, min: 0, max: 1 },
    { key: 'fallGravity', label: 'Fall gravity (%)', kind: 'number', default: 130, min: 10, max: 600 },
    { key: 'fastFall', label: 'Fast fall gravity with Down (%)', kind: 'number', default: 250, min: 10, max: 1000, hint: '100 = no fast fall.' },
    { key: 'action', label: 'Jumps with the 🎮 action (besides Space, ⬆, W)', kind: 'text', default: 'Jump', blank: 'none' },
  ],
  summary: (s) => `hold ${lit(holdOf(s))}% · cut ${lit(cutOf(s))}% · fall ${lit(fallOf(s))}%${fastOf(s) !== 100 ? ` · fast ${lit(fastOf(s))}%` : ''}`,
  events: (s) => [
    event('create', [code(createCode())]),
    event('step', [code(stepCode(s))]),
  ],
  optional: [
    { key: 'shortHop', icon: '✂', label: 'When it hops short', help: 'It let go of jump early.', make: () => messageEvent('short hop', '🦘 Variable jump sends "short hop" when jump is let go early. Your blocks go under this line.') },
    { key: 'fastFall', icon: '⬇', label: 'When it fast falls', help: 'It starts falling faster with Down held.', make: () => messageEvent('fast fall', '🦘 Variable jump sends "fast fall" as a fast fall starts. Your blocks go under this line.') },
  ],
};
