// behaviours/bouncePad.ts
// ------------------------------------------------------------
// 🟡 BOUNCE PAD: a spring / trampoline. When the hero (or everything, or a named node / tag) lands on it or touches it,
// it is LAUNCHED: its speed is set to "launch power" (px/frame) toward an angle (90 is straight up). The pad squashes
// (drawn only: self.look, so what it touches stays its own size) and tells its own copy 📨 "bounced".
//   * ⬇ only from above: it launches only a node that is FALLING onto its top (moving down, and above it the frame
//     before) -- so walking into its side, or jumping up through it, does nothing
//   * ➡ keeps its speed: the launch only sets the axes it points along (a straight-up pad leaves the sideways run alone);
//     off, the node's whole speed is replaced by the launch
//   * ⏱ cooldown: the PAD waits this long (seconds) before it launches again
// A 🦘 Platformer character that is launched is told it has left the ground (no coyote jump, no ground until it lands).
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._bp)
//   🔁 Every frame         who touches it, the launch (before the game moves them)
//   🌇 Every frame, last   the squash, laid on its look
// What it keeps: self.vars._bp (when it may launch next, when its squash began). It sets the variable lastBouncer
// on this copy to who was launched.
// Gap: it launches by speed and does not stop at walls; a solid pad is stood on as the platform it is.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, flat, lines, lit, messageEvent, num, q, text } from './make';

const WHO = ['hero', 'everything', 'tag'] as const;
const whoOf = (s: Settings) => ((WHO as readonly string[]).includes(String(s.who)) ? String(s.who) : 'hero');
const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
/** Launch speed, px a frame. GAME TUNING (a platformer's jump is about 12). */
const powerOf = (s: Settings) => num(s.launchPower, 16, 0, 500);
const angleOf = (s: Settings) => num(s.angle, 90, -360, 360);
/** Seconds the pad waits between launches. GAME TUNING. */
const cooldownOf = (s: Settings) => num(s.cooldown, 0.2, 0, 60);
/** How much it squashes, 0..100 %. GAME TUNING. */
const squashOf = (s: Settings) => num(s.squash, 30, 0, 80);
const SQUASH_SECONDS = 0.3;
const keepOn = (s: Settings) => (s.keepSpeed === undefined ? true : bool(s.keepSpeed));

function stepCode(s: Settings): string {
  const who = whoOf(s), tag = namesIn(s.tag), a = angleOf(s), above = bool(s.fromAbove);
  return lines(
    `// 🟡 Bounce pad (${who}${who === 'tag' ? ': ' + flat(tag.join(', ')) : ''}): launches at ${lit(powerOf(s))} px/frame toward ${lit(a)}°${above ? ', only from above' : ''}`,
    '{',
    '  const b = self.vars._bp;',
    '  if (b && self.visible !== false && self.alive && game.time >= b.next) {',
    who === 'hero' ? '    const crowd = [game.controlled];'
      : who === 'tag' ? (tag.length ? `    const crowd = game.all(${q(tag.join(', '))});` : '    const crowd = [];')
        : '    const crowd = game.instances;',
    `    const dx = Math.round(Math.cos(${lit(a)} * Math.PI / 180) * 1e6) / 1e6, dy = -Math.round(Math.sin(${lit(a)} * Math.PI / 180) * 1e6) / 1e6;`,
    '    let hit = null;',
    '    for (const o of crowd) {',
    '      if (!o || o === self || !o.alive || o.visible === false) continue;',
    '      // touching (its box, 2 px more on its top: standing on the pad just touches it)',
    '      if (!(o.x < self.x + self.w && self.x < o.x + o.w && o.y + o.h > self.y - 2 && o.y < self.y + self.h)) continue;',
    above && lines(
      '      // ⬇ only falling onto its top: moving down, and its feet were over the pad the frame before',
      '      const was = (typeof o.yprevious === \'number\' ? o.yprevious : o.y) + o.h;',
      '      if (!(o.vspeed >= 0 && was <= self.y + 4)) continue;'),
    '      hit = o; break;',
    '    }',
    '    if (hit) {',
    '      // 🟡 launched',
    `      const px = ${lit(powerOf(s))};`,
    keepOn(s)
      ? lines('      // (keeps its speed: only an axis the launch points along is set)',
        '      if (Math.abs(dx) > 0.01) hit.hspeed = dx * px;',
        '      if (Math.abs(dy) > 0.01) hit.vspeed = dy * px;')
      : lines('      hit.hspeed = dx * px;', '      hit.vspeed = dy * px;'),
    '      // 🦘 a platformer character is in the air now (no coyote jump, no ground until it lands)',
    '      const p = hit.vars && hit.vars._plat;',
    '      if (p) { p.ground = false; p.on = null; p.jumping = false; p.groundAt = -1e9; }',
    '      self.vars.lastBouncer = hit;',
    `      b.next = game.time + ${lit(cooldownOf(s))};`,
    '      b.at = game.time;',
    "      game.send('bounced', self);",
    '    }',
    '  }',
    '}',
  );
}

function squashCode(s: Settings): string {
  const a = squashOf(s) / 100;
  return lines(
    `// 🟡 Bounce pad: squashes ${lit(squashOf(s))}% then springs back over ${lit(SQUASH_SECONDS)} s -- drawn only (self.look)`,
    '{',
    '  const b = self.vars._bp;',
    `  if (b && b.at > -1e8 && game.time - b.at < ${lit(SQUASH_SECONDS)}) {`,
    `    const u = (game.time - b.at) / ${lit(SQUASH_SECONDS)};`,
    '    // down fast (first third), then back up slowly',
    '    const f = u < 0.33 ? u / 0.33 : 1 - (u - 0.33) / 0.67;',
    `    self.look.sy *= 1 - ${lit(a)} * f;`,
    `    self.look.sx *= 1 + ${lit(a)} * 0.5 * f;`,
    '  }',
    '}',
  );
}

export const bouncePad: BehaviourDef = {
  id: 'bouncePad',
  icon: '🟡',
  name: 'Bounce pad (spring, trampoline)',
  group: '🏃 Moving',
  what: 'A spring: the hero (or anything / a tag) that lands on or touches it is launched at a power and an angle (up by default), with a cooldown and a squash.',
  words: 'bounce pad bouncepad spring springboard trampoline launch launcher boing jump pad boost catapult fling kick up squash cooldown angle power',
  help: [
    'Who it launches: the hero, everything that touches it, or the nodes / tags named.',
    '🚀 Launch power is the speed it gives, in px a frame (a platformer’s own jump is about 12). Angle is in degrees: 0 is ➡, 90 is ⬆ (up), 180 is ⬅, 270 is ⬇.',
    '⬇ Only from above: it launches only what is falling onto its top, not what walks into its side or jumps up through it.',
    '➡ Keeps its speed: the launch only sets the axes it points along (a pad that points up leaves the sideways run alone). Untick it to replace the whole speed.',
    '⏱ Cooldown: the pad waits this long before it launches again. 🟡 Squash: how far it squashes (drawn only; its box stays its own size).',
    'It tells this copy 📨 bounced (the variable lastBouncer is who was launched): add that event for a sound or a puff.',
  ],
  settings: [
    { key: 'who', label: 'Who it launches', kind: 'choice', default: 'hero', options: [['hero', '🎮 the hero'], ['everything', '🌍 everything that touches it'], ['tag', '🏷 a node or tag']] },
    { key: 'tag', label: 'Nodes or tags', kind: 'object', default: '', blank: '(pick a node or tag)', shown: (s) => whoOf(s) === 'tag' },
    { key: 'launchPower', label: 'Launch power (px a frame)', kind: 'number', default: 16, min: 0, max: 500 },
    { key: 'angle', label: 'Angle (°: 0 is ➡, 90 is ⬆)', kind: 'number', default: 90, min: -360, max: 360 },
    { key: 'fromAbove', label: 'Only when falling onto it from above', kind: 'bool', default: false },
    { key: 'keepSpeed', label: 'Keeps its speed along the other axis', kind: 'bool', default: true },
    { key: 'cooldown', label: 'Cooldown (seconds)', kind: 'number', default: 0.2, min: 0, max: 60 },
    { key: 'squash', label: 'Squash (%)', kind: 'number', default: 30, min: 0, max: 80 },
  ],
  summary: (s) => [
    `🟡 ${whoOf(s)}`,
    `${lit(powerOf(s))} px/frame`,
    `${lit(angleOf(s))}°`,
    bool(s.fromAbove) && '⬇ from above',
    `⏱ ${lit(cooldownOf(s))}s`,
  ].filter(Boolean).join(' · '),
  warn: (s) => (powerOf(s) === 0 ? 'Its launch power is 0: it launches nothing.' : whoOf(s) === 'tag' && !text(s.tag) ? 'Name the node or tag it launches.' : null),
  events: (s) => [
    event('create', [code(lines(
      '// 🟡 Bounce pad: what it keeps -- when it may launch next, when its squash began',
      'self.vars._bp = { next: 0, at: -1e9 };',
    ))]),
    event('step', [code(stepCode(s))]),
    ...(squashOf(s) > 0 ? [event('stepEnd', [code(squashCode(s))])] : []),
  ],
  optional: [
    { key: 'bounced', icon: '🟡', label: 'When it launches someone', help: 'The pad launched a node: a sound, a puff.', make: () => messageEvent('bounced', '🟡 Bounce pad sends "bounced" to this copy when it launches someone (lastBouncer is who). Your blocks go under this line.') },
  ],
};
