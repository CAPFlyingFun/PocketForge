// behaviours/slipperySurface.ts
// ------------------------------------------------------------
// 🧊 SLIPPERY SURFACE: ice. Put it on the node that is the ice (its box is the surface). A node it is set to slip (the hero
// by default, everything, or the nodes / tag named) that is STANDING on it keeps its speed much longer: whatever the
// node's own movement changes its sideways speed by in a frame (a 🦘 Platformer's run, stop and turn), the ice lets through
// only `grip` of (0.02..1; 1 is no ice at all, 0.05 is very slippery). So it speeds up slowly, and slides a long way when
// the player lets go.
//   * ⬆ top only: only a node standing ON the ice slips (feet at its top; a 🦘 Platformer character must be on the ground).
//     Off, a node touching the ice anywhere (on the ground, if it is a Platformer) slips.
//   * 🏁 most slide: its sideways speed is held to this (px/frame) while it is on the ice.
// Its own speed is left alone the frame it steps on (it slips from the speed it had), and nothing is changed once it is off.
//
// How it works: each frame it looks at how much the node's sideways speed changed since the end of its last look, and
// puts back only `grip` of that change. (If this node is made before the Platformer's, the change a frame makes is let
// through at the next frame's look: about a frame later, nothing else.) A speed that is exactly 0 is a wall (or a stop)
// and is let be.
//
// 📨 Messages it tells this copy: "slipping" (a node stepped on the ice) and "left the ice" (it stepped off, or the ice went
// away). Variables: `slipping` on this copy (true while anyone is on it) and on every node it affects (true / false);
// `lastSlider` on this copy is who last stepped on.
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._ice: who is on it)
//   🔁 Every frame         who is on it, entered / left, the grip (before the game moves them)
// What it keeps: self.vars._ice on this copy and self.vars._icePrev on each node on it (its speed as the last look left it).
// Gap: it works on speed and does not stop at walls (the node's own movement does).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, flat, lines, lit, messageEvent, num, q, text } from './make';

const WHO = ['hero', 'everything', 'tag'] as const;
const whoOf = (s: Settings) => ((WHO as readonly string[]).includes(String(s.who)) ? String(s.who) : 'hero');
const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
/** The share of a speed change the ice lets through. GAME TUNING (ice is about 0.05; 1 is no ice). */
const gripOf = (s: Settings) => num(s.grip, 0.05, 0.02, 1);
/** Fastest sideways speed on the ice, px a frame. GAME TUNING (a platformer runs at about 4 to 6). */
const maxOf = (s: Settings) => num(s.maxSlide, 6, 0, 500);
const topOn = (s: Settings) => (s.topOnly === undefined ? true : bool(s.topOnly));

function stepCode(s: Settings): string {
  const who = whoOf(s), tag = namesIn(s.tag), top = topOn(s);
  return lines(
    `// 🧊 Slippery surface (${who}${who === 'tag' ? ': ' + flat(tag.join(', ')) : ''}): ${lit(gripOf(s))} of a speed change gets through, at most ${lit(maxOf(s))} px/frame${top ? ', standing on top only' : ''}`,
    '{',
    '  const z = self.vars._ice;',
    '  if (z) {',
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
        '        // ⬆ its feet at the top of the ice (a few px), not rising, and on the ground if it is a platformer',
        '        if (!(Math.abs(o.y + o.h - self.y) <= 4 && o.vspeed >= 0)) continue;')
      : lines(
        '        // touching it anywhere (2 px more on its top: standing on it just touches it)',
        '        if (!(o.y + o.h > self.y - 2 && o.y < self.y + self.h)) continue;'),
    '        if (p && !p.ground) continue;',
    '        now.push(o);',
    '      }',
    '    }',
    '    for (const o of now) {',
    '      if (!z.on.includes(o)) {',
    '        // 🧊 stepped on: it slips from the speed it has',
    '        o.vars._icePrev = o.hspeed;',
    '        self.vars.lastSlider = o;',
    "        game.send('slipping', self);",
    '      }',
    '    }',
    '    for (const o of z.on) {',
    '      if (!now.includes(o)) {',
    '        o.vars.slipping = false;',
    '        o.vars._icePrev = undefined;',
    "        game.send('left the ice', self);",
    '      }',
    '    }',
    '    z.on = now;',
    '    self.vars.slipping = now.length > 0;',
    '    for (const o of now) {',
    '      o.vars.slipping = true;',
    '      const hs = o.hspeed;',
    '      let prev = o.vars._icePrev;',
    "      if (typeof prev !== 'number') prev = hs;",
    '      if (hs === 0) {',
    '        // stopped dead (a wall, or standing still): nothing to hold back',
    '        prev = 0;',
    '      } else {',
    '        // only a share of this frame\'s change gets through',
    `        let v = prev + (hs - prev) * ${lit(gripOf(s))};`,
    `        v = Math.max(${lit(-maxOf(s))}, Math.min(${lit(maxOf(s))}, v));`,
    '        o.hspeed = v;',
    '        prev = v;',
    '      }',
    '      o.vars._icePrev = prev;',
    '    }',
    '  }',
    '}',
  );
}

export const slipperySurface: BehaviourDef = {
  id: 'slipperySurface',
  icon: '🧊',
  name: 'Slippery surface',
  group: '🏃 Moving',
  what: 'Ice: a node standing on it speeds up and slows down very slowly, so it slides. Set how much grip it has and the fastest it can slide.',
  words: 'slippery surface ice icy slide sliding slip skid frozen floor slick grip friction low friction ice floor',
  help: [
    'Who slips: the hero, everything that stands on it, or the nodes / tags named.',
    '🧊 Grip (0.02 to 1): how much of its usual speeding up and slowing down a node on the ice still gets. 1 is no ice at all; 0.05 is very slippery; 0.02 is a skating rink.',
    '⬆ Top only: only a node standing on the ice slips. Untick it for ice a node can also touch from the side or below (it must still be on the ground if it is a 🦘 Platformer).',
    '🏁 Most slide: its sideways speed is held to this many px a frame while it is on the ice.',
    'It tells this copy 📨 slipping when someone steps on and 📨 left the ice when they step off. The variable slipping is true on the ice while anyone is on it, and on each node that is (so a sound, a spark or a slower turn can follow).',
  ],
  settings: [
    { key: 'who', label: 'Who slips', kind: 'choice', default: 'hero', options: [['hero', '🎮 the hero'], ['everything', '🌍 everything standing on it'], ['tag', '🏷 a node or tag']] },
    { key: 'tag', label: 'Nodes or tags', kind: 'object', default: '', blank: '(pick a node or tag)', shown: (s) => whoOf(s) === 'tag' },
    { key: 'grip', label: 'Grip (0.02 slippery … 1 none)', kind: 'number', default: 0.05, min: 0.02, max: 1 },
    { key: 'topOnly', label: 'Only when standing on top of it', kind: 'bool', default: true },
    { key: 'maxSlide', label: 'Most slide (px a frame)', kind: 'number', default: 6, min: 0, max: 500 },
  ],
  summary: (s) => [
    `🧊 ${whoOf(s)}`,
    `grip ${lit(gripOf(s))}`,
    `max ${lit(maxOf(s))} px/frame`,
    topOn(s) && '⬆ top only',
  ].filter(Boolean).join(' · '),
  warn: (s) => (whoOf(s) === 'tag' && !text(s.tag) ? 'Name the node or tag that slips.' : maxOf(s) === 0 ? 'Its most slide is 0: nothing can move on it.' : null),
  events: (s) => [
    event('create', [code(lines(
      '// 🧊 Slippery surface: who is on it',
      'self.vars._ice = { on: [] };',
      'self.vars.slipping = false;',
    ))]),
    event('step', [code(stepCode(s))]),
  ],
  optional: [
    { key: 'slipping', icon: '🧊', label: 'When someone steps on it', help: 'A node stepped onto the ice: a sound, a puff.', make: () => messageEvent('slipping', '🧊 Slippery surface sends "slipping" to this copy when a node steps on (lastSlider is who). Your blocks go under this line.') },
    { key: 'left the ice', icon: '🧊', label: 'When someone steps off it', help: 'A node left the ice (or the ice went away).', make: () => messageEvent('left the ice', '🧊 Slippery surface sends "left the ice" to this copy when a node steps off. Your blocks go under this line.') },
  ],
};
