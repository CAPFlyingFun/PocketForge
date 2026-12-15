// behaviours/crumblingPlatform.ts
// ------------------------------------------------------------
// 🧱 CRUMBLING PLATFORM: put it on the node that is the platform (its box is the surface). When a node it is set for (the
// hero by default, everything, or the nodes / tag named) STANDS on top of it for `delay` seconds, it trembles (a small
// sideways shake of `shake` px), then crumbles: `fall` 'drop' = it falls with gravity and hides once it is off the bottom
// of the room; 'vanish' = it just hides. After `respawn` seconds (0 = never) it is back, whole, at its original place.
//   * Standing = overlapping sideways and its feet at the top of the platform (a few px), not rising. Stepping off
//     before the delay is up stops the count (it starts again from 0 the next time).
//   * Once it trembles it WILL crumble, even if the node steps off.
// A hidden platform is not visible (and, as with 🧱 Breakable, nothing treats it as there); a falling one still is.
//
// 📨 Messages it tells this copy: "trembling" (the count was reached), "crumbled" (it fell / vanished) and "rebuilt" (back).
// Variables on this copy: `crumbling` (true from trembling until it is gone) and `crumbled` (true while it is gone).
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._crm)
//   🌇 Every frame, last   who is on it, the count, the shake, the fall, coming back
// Gap: it does not stop at walls while it falls, and does not carry the node on it down (that node just falls when the platform goes).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, flat, lines, lit, messageEvent, num, q, text } from './make';

const WHO = ['hero', 'everything', 'tag'] as const;
const whoOf = (s: Settings) => ((WHO as readonly string[]).includes(String(s.who)) ? String(s.who) : 'hero');
const FALLS = ['drop', 'vanish'] as const;
const fallOf = (s: Settings) => ((FALLS as readonly string[]).includes(String(s.fall)) ? String(s.fall) : 'drop');
const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
/** Seconds a node must stand on it before it trembles. GAME TUNING. */
const delayOf = (s: Settings) => num(s.delay, 0.6, 0, 600);
/** How long it trembles before it crumbles (s). GAME TUNING. */
const TREMBLE = 0.4;
/** Sideways shake, px. GAME TUNING. */
const shakeOf = (s: Settings) => num(s.shake, 2, 0, 50);
/** Seconds until it is back (0 = never). */
const respawnOf = (s: Settings) => num(s.respawn, 3, 0, 3600);
/** Gravity of its fall, px per frame per frame, and the fastest it falls. GAME TUNING. */
const GRAVITY = 0.5, FASTEST = 14;

function stepCode(s: Settings): string {
  const who = whoOf(s), tag = namesIn(s.tag), drop = fallOf(s) === 'drop', back = respawnOf(s);
  return lines(
    `// 🧱 Crumbling platform (${who}${who === 'tag' ? ': ' + flat(tag.join(', ')) : ''}): ${lit(delayOf(s))} s on top, then it ${drop ? 'falls' : 'vanishes'}${back > 0 ? `, back after ${lit(back)} s` : ', for good'}`,
    '{',
    '  const c = self.vars._crm;',
    '  if (c) {',
    '    if (c.homeX === null) { c.homeX = self.x; c.homeY = self.y; }',
    '    // 📳 last frame\'s shake is taken off',
    '    self.x -= c.jit; c.jit = 0;',
    "    if (c.state === 'idle') {",
    '      let on = false;',
    '      if (self.visible !== false && self.alive) {',
    who === 'hero' ? '        const crowd = game.controlled ? [game.controlled] : [];'
      : who === 'tag' ? (tag.length ? `        const crowd = game.all(${q(tag.join(', '))});` : '        const crowd = [];')
        : '        const crowd = game.instances;',
    '        for (const o of crowd) {',
    '          if (!o || o === self || !o.alive || o.visible === false) continue;',
    '          if (!(o.x < self.x + self.w && self.x < o.x + o.w)) continue;',
    '          if (Math.abs(o.y + o.h - self.y) <= 4 && o.vspeed >= 0) { on = true; break; }',
    '        }',
    '      }',
    '      if (on) {',
    '        c.stood += game.dt;',
    `        if (c.stood >= ${lit(delayOf(s))}) {`,
    "          c.state = 'trembling'; c.until = game.time + " + lit(TREMBLE) + ';',
    '          self.vars.crumbling = true;',
    "          game.send('trembling', self);",
    '        }',
    '      } else c.stood = 0;',
    '    }',
    "    if (c.state === 'trembling') {",
    shakeOf(s) > 0 && `      c.jit = (Math.random() * 2 - 1) * ${lit(shakeOf(s))}; self.x += c.jit;`,
    '      if (game.time >= c.until) {',
    drop
      ? lines(
        "        c.state = 'falling'; c.vy = 0;",
        "        game.send('crumbled', self);",
        '        self.vars.crumbled = true;')
      : lines(
        "        c.state = 'gone'; c.goneAt = game.time;",
        '        self.visible = false;',
        '        self.vars.crumbling = false; self.vars.crumbled = true;',
        "        game.send('crumbled', self);"),
    '      }',
    '    }',
    drop && lines(
      "    if (c.state === 'falling') {",
      `      c.vy = Math.min(${lit(FASTEST)}, c.vy + ${lit(GRAVITY)});`,
      '      self.y += c.vy;',
      '      if (self.y > game.height + 50) {',
      "        c.state = 'gone'; c.goneAt = game.time;",
      '        self.visible = false;',
      '        self.vars.crumbling = false;',
      '      }',
      '    }'),
    "    if (c.state === 'gone') {",
    back > 0
      ? lines(
        `      if (game.time >= c.goneAt + ${lit(back)}) {`,
        '        // ↩ whole again at its original place',
        '        self.x = c.homeX; self.y = c.homeY; self.hspeed = 0; self.vspeed = 0;',
        '        self.visible = true;',
        "        c.state = 'idle'; c.stood = 0; c.vy = 0; c.jit = 0;",
        '        self.vars.crumbled = false; self.vars.crumbling = false;',
        "        game.send('rebuilt', self);",
        '      }')
      : '      // never comes back',
    '    }',
    '  }',
    '}',
  );
}

export const crumblingPlatform: BehaviourDef = {
  id: 'crumblingPlatform',
  icon: '🧱',
  name: 'Crumbling platform',
  group: '🏃 Moving',
  what: 'A platform that gives way: stand on it for a moment and it shakes, then falls (or vanishes), and can come back after a while.',
  words: 'crumbling platform crumble collapse falling platform fall away disappearing vanishing platform shake tremble breaks under respawn rebuild unstable floor',
  help: [
    'Who counts: the hero, everything standing on it, or the nodes / tags named.',
    '⏱ Delay: how long (seconds) a node must stand on top before it starts to shake. Stepping off first resets the count.',
    '📳 Shake: how many px it jitters sideways while it trembles (a short moment, then it crumbles even if the node steps off).',
    'Fall: “drop” falls with gravity and hides once it is off the bottom of the room; “vanish” just hides.',
    '↩ Comes back after (seconds, 0 never): it returns whole at its original place.',
    'It tells this copy 📨 trembling, crumbled and rebuilt. The variables crumbling (while it trembles and falls) and crumbled (while it is gone) are on this copy.',
  ],
  settings: [
    { key: 'who', label: 'Who sets it off', kind: 'choice', default: 'hero', options: [['hero', '🎮 the hero'], ['everything', '🌍 everything standing on it'], ['tag', '🏷 a node or tag']] },
    { key: 'tag', label: 'Nodes or tags', kind: 'object', default: '', blank: '(pick a node or tag)', shown: (s) => whoOf(s) === 'tag' },
    { key: 'delay', label: 'Stand on it for (s)', kind: 'number', default: 0.6, min: 0, max: 600 },
    { key: 'shake', label: 'Shake (px)', kind: 'number', default: 2, min: 0, max: 50 },
    { key: 'fall', label: 'Then it', kind: 'choice', default: 'drop', options: [['drop', '⬇ falls'], ['vanish', '💨 vanishes']] },
    { key: 'respawn', label: 'Comes back after (s)', kind: 'number', default: 3, min: 0, max: 3600, hint: '0: never.' },
  ],
  summary: (s) => [
    `🧱 ${whoOf(s)}`,
    `after ${lit(delayOf(s))} s`,
    fallOf(s) === 'drop' ? 'falls' : 'vanishes',
    respawnOf(s) > 0 ? `back after ${lit(respawnOf(s))} s` : 'never back',
  ].join(' · '),
  warn: (s) => (whoOf(s) === 'tag' && !text(s.tag) ? 'Name the node or tag that sets it off.' : null),
  events: (s) => [
    event('create', [code(lines(
      '// 🧱 Crumbling platform: what it keeps',
      "self.vars._crm = { state: 'idle', stood: 0, until: 0, goneAt: 0, vy: 0, jit: 0, homeX: null, homeY: null };",
      'self.vars.crumbling = false;',
      'self.vars.crumbled = false;',
    ))]),
    event('stepEnd', [code(stepCode(s))]),
  ],
  optional: [
    { key: 'trembling', icon: '📳', label: 'When it starts to shake', help: 'Someone stood on it long enough: a rumble, dust.', make: () => messageEvent('trembling', '🧱 Crumbling platform sends "trembling" to this copy when it starts to shake.\nYour blocks go under this line.') },
    { key: 'crumbled', icon: '💥', label: 'When it crumbles', help: 'It falls or vanishes: a crash sound.', make: () => messageEvent('crumbled', '🧱 Crumbling platform sends "crumbled" to this copy when it gives way.\nYour blocks go under this line.') },
    { key: 'rebuilt', icon: '🔁', label: 'When it comes back', help: 'Whole again after its respawn time.', shown: (s) => respawnOf(s) > 0, make: () => messageEvent('rebuilt', '🧱 Crumbling platform sends "rebuilt" to this copy when it is back.\nYour blocks go under this line.') },
  ],
};
