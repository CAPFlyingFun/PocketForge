// behaviours/conveyorBelt.ts
// ------------------------------------------------------------
// ➡️ CONVEYOR BELT: put it on the node that is the belt (its box is the surface). A node it carries (the hero by default,
// everything, or the nodes / tag named) that is STANDING on top of it is moved sideways by `speed` px a frame, to the
// right or to the left (`direction`). It is added to the node's x each frame, so the node's own running goes on top of it.
//   * ⬆ top only: only a node standing ON the belt (feet at its top, not rising; a 🦘 Platformer character must be on the
//     ground) is carried. Off, a node touching the belt anywhere (on the ground, if it is a Platformer) is carried.
//   * 🔁 reverse every: the belt turns round every this many seconds (0 = never).
// Collision-safe: a node whose way is blocked by a solid is not pushed into it (a node with a 🦘 Platformer's own movement
// is put back by that if it is). Here: if the node reports a wall (o.vars._plat.wall) in the way, it is left where it is.
//
// 📨 Messages it tells this copy: "carrying" (a node stepped onto the belt) and "reversed" (the belt turned round).
// Variables: `carrying` on this copy and on every node it carries (true / false); `direction` on this copy ("right" / "left").
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._belt)
//   🔁 Every frame         turning round, who is on it, the carry (before the game moves them)
// What it keeps: self.vars._belt (who is on it, which way it runs, when it turns next).
// Gap: it moves x directly; speed is capped at 12 px/frame (above about 34 a platformer is pushed out of a thin wall the far way).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, flat, lines, lit, messageEvent, num, q, text } from './make';

const WHO = ['hero', 'everything', 'tag'] as const;
const whoOf = (s: Settings) => ((WHO as readonly string[]).includes(String(s.who)) ? String(s.who) : 'hero');
const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
/** Carry speed, px a frame. GAME TUNING (a platformer runs at about 4 to 6). */
const speedOf = (s: Settings) => num(s.speed, 2, 0, 12);
const dirOf = (s: Settings) => (text(s.direction).toLowerCase() === 'left' ? 'left' : 'right');
/** Seconds between turning round (0 = never). GAME TUNING. */
const reverseOf = (s: Settings) => num(s.reverseEvery, 0, 0, 3600);
const topOn = (s: Settings) => (s.topOnly === undefined ? true : bool(s.topOnly));

function stepCode(s: Settings): string {
  const who = whoOf(s), tag = namesIn(s.tag), top = topOn(s), every = reverseOf(s);
  return lines(
    `// ➡️ Conveyor belt (${who}${who === 'tag' ? ': ' + flat(tag.join(', ')) : ''}): carries ${lit(speedOf(s))} px/frame ${dirOf(s)}${every > 0 ? `, turns round every ${lit(every)} s` : ''}${top ? ', standing on top only' : ''}`,
    '{',
    '  const z = self.vars._belt;',
    '  if (z) {',
    every > 0 ? lines(
      '    // 🔁 turns round',
      `    if (game.time >= z.flipAt) {`,
      '      z.dir = -z.dir;',
      `      z.flipAt = game.time + ${lit(every)};`,
      "      self.vars.direction = z.dir > 0 ? 'right' : 'left';",
      "      game.send('reversed', self);",
      '    }') : false,
    '    const now = [];',
    '    if (self.visible !== false && self.alive) {',
    who === 'hero' ? '      const crowd = game.controlled ? [game.controlled] : [];'
      : who === 'tag' ? (tag.length ? `      const crowd = game.all(${q(tag.join(', '))});` : '      const crowd = [];')
        : '      const crowd = game.instances;',
    '      for (const o of crowd) {',
    '        if (!o || o === self || !o.alive || o.visible === false || now.includes(o)) continue;',
    '        // overlapping sideways',
    '        if (!(o.x < self.x + self.w && self.x < o.x + o.w)) continue;',
    '        const p = o.vars && o.vars._plat;',
    top
      ? lines(
        '        // ⬆ its feet at the top of the belt (a few px) and not rising',
        '        if (!(Math.abs(o.y + o.h - self.y) <= 4 && o.vspeed >= 0)) continue;')
      : lines(
        '        // touching it anywhere (2 px more on its top: standing on it just touches it)',
        '        if (!(o.y + o.h > self.y - 2 && o.y < self.y + self.h)) continue;'),
    '        // a 🦘 platformer character must be on the ground',
    '        if (p && !p.ground) continue;',
    '        now.push(o);',
    '      }',
    '    }',
    '    for (const o of now) {',
    '      if (!z.on.includes(o)) {',
    '        self.vars.lastCarried = o;',
    "        game.send('carrying', self);",
    '      }',
    '    }',
    '    for (const o of z.on) { if (!now.includes(o)) o.vars.carrying = false; }',
    '    z.on = now;',
    '    self.vars.carrying = now.length > 0;',
    `    const step = z.dir * ${lit(speedOf(s))};`,
    '    for (const o of now) {',
    '      o.vars.carrying = true;',
    '      // do not push it into a wall it reports in the way',
    '      const w = o.vars._plat && o.vars._plat.wall;',
    '      if (w && Math.sign(w) === Math.sign(step)) continue;',
    '      o.x += step;',
    '    }',
    '  }',
    '}',
  );
}

export const conveyorBelt: BehaviourDef = {
  id: 'conveyorBelt',
  icon: '➡️',
  name: 'Conveyor belt',
  group: '🏃 Moving',
  what: 'A belt: a node standing on top of it is carried sideways at a speed, to the right or left, and the belt can turn round every few seconds.',
  words: 'conveyor belt conveyer treadmill moving walkway travelator carry carried sideways belt factory escalator reverse direction speed',
  help: [
    'Who it carries: the hero, everything standing on it, or the nodes / tags named.',
    '➡️ Speed is how many px a frame it carries a node; Direction is right or left.',
    '⬆ Top only: only a node standing on the belt is carried. Untick it for a belt a node can also touch from the side or below (it must still be on the ground if it is a 🦘 Platformer).',
    '🔁 Reverse every: the belt turns round every this many seconds (0 = never).',
    'It tells this copy 📨 carrying when someone steps on and 📨 reversed when it turns round. The variable carrying is true on the belt while anyone is on it, and on each node that is; direction is "right" or "left".',
  ],
  settings: [
    { key: 'who', label: 'Who it carries', kind: 'choice', default: 'hero', options: [['hero', '🎮 the hero'], ['everything', '🌍 everything standing on it'], ['tag', '🏷 a node or tag']] },
    { key: 'tag', label: 'Nodes or tags', kind: 'object', default: '', blank: '(pick a node or tag)', shown: (s) => whoOf(s) === 'tag' },
    { key: 'speed', label: 'Speed (px a frame)', kind: 'number', default: 2, min: 0, max: 12 },
    { key: 'direction', label: 'Direction', kind: 'choice', default: 'right', options: [['right', '➡ right'], ['left', '⬅ left']] },
    { key: 'topOnly', label: 'Only when standing on top of it', kind: 'bool', default: true },
    { key: 'reverseEvery', label: 'Reverse every (seconds, 0 = never)', kind: 'number', default: 0, min: 0, max: 3600 },
  ],
  summary: (s) => [
    `➡️ ${whoOf(s)}`,
    `${lit(speedOf(s))} px/frame ${dirOf(s)}`,
    reverseOf(s) > 0 && `🔁 every ${lit(reverseOf(s))}s`,
    topOn(s) && '⬆ top only',
  ].filter(Boolean).join(' · '),
  warn: (s) => (whoOf(s) === 'tag' && !text(s.tag) ? 'Name the node or tag it carries.' : speedOf(s) === 0 ? 'Its speed is 0: it carries nothing.' : null),
  events: (s) => [
    event('create', [code(lines(
      '// ➡️ Conveyor belt: who is on it, which way it runs, when it turns round',
      `self.vars._belt = { on: [], dir: ${dirOf(s) === 'left' ? -1 : 1}, flipAt: ${reverseOf(s) > 0 ? `game.time + ${lit(reverseOf(s))}` : 'Infinity'} };`,
      'self.vars.carrying = false;',
      `self.vars.direction = ${q(dirOf(s))};`,
    ))]),
    event('step', [code(stepCode(s))]),
  ],
  optional: [
    { key: 'carrying', icon: '➡️', label: 'When someone steps on it', help: 'A node stepped onto the belt: a sound, a puff.', make: () => messageEvent('carrying', '➡️ Conveyor belt sends "carrying" to this copy when a node steps on (lastCarried is who). Your blocks go under this line.') },
    { key: 'reversed', icon: '🔁', label: 'When it turns round', help: 'The belt reversed: a clunk.', make: () => messageEvent('reversed', '➡️ Conveyor belt sends "reversed" to this copy when it turns round. Your blocks go under this line.') },
  ],
};
