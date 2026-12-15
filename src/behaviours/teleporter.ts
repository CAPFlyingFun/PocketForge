// behaviours/teleporter.ts
// ------------------------------------------------------------
// 🌀 TELEPORTER: a portal. When the hero (or everything, or a named node / tag) overlaps it, that one is MOVED -- to a
// partner node (a node-kind box: the middle of the partner), or to coordinates (toX / toY, used when no partner is named
// and either is not 0). It keeps its speed (optional), flashes (optional), and the portal waits a cooldown so it does not
// bounce straight back:
//   * the cooldown is written on the portal AND on the arrival node (its vars._tpUntil, a game time), so a partner that is
//     a teleporter too does not send them back at once; while someone still stands on a cooling portal the wait is held
//     open, so it only works again once they have stepped off
//   * 🚪 one way: the arrival node is shut for good (its _tpUntil is set far away), so a partner portal never sends back
//   * 🔑 needs: a game variable that must be truthy (a key flag) -- otherwise nothing happens
//   * 📨 on / off words switch it on and off (both the same word: it toggles)
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._tp: on)
//   🌇 Every frame, last   who overlaps it, the move, the cooldown, the messages
//   📨 the on / off words  (only when they are set)
// It tells ITS OWN copy 📨 "teleported" (who went through is the variable lastTraveller, on both nodes; `other` is the portal) and the arrival node 📨 "arrived".
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, flat, lines, lit, messageEvent, num, q, text } from './make';

const WHO = ['hero', 'everything', 'tag'] as const;
const whoOf = (s: Settings) => ((WHO as readonly string[]).includes(String(s.who)) ? String(s.who) : 'hero');
const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
/** Seconds to wait between uses. GAME TUNING. */
const cooldownOf = (s: Settings) => num(s.cooldown, 1, 0, 600);
const toXOf = (s: Settings) => num(s.toX, 0, -1e6, 1e6);
const toYOf = (s: Settings) => num(s.toY, 0, -1e6, 1e6);
const hasCoords = (s: Settings) => toXOf(s) !== 0 || toYOf(s) !== 0;
/** Where it goes: a partner node, coordinates, or nowhere. */
const destOf = (s: Settings): 'node' | 'xy' | 'none' => (text(s.to) ? 'node' : hasCoords(s) ? 'xy' : 'none');
const keepSpeed = (s: Settings) => s.keepSpeed === undefined ? true : bool(s.keepSpeed);
const flashOn = (s: Settings) => s.flash === undefined ? true : bool(s.flash);
const startOn = (s: Settings) => s.startOn === undefined ? true : bool(s.startOn);

function stepCode(s: Settings): string {
  const who = whoOf(s), tag = namesIn(s.tag), dest = destOf(s), needs = text(s.needs), cd = cooldownOf(s);
  const on = text(s.onMessage), off = text(s.offMessage);
  return lines(
    `// 🌀 Teleporter (${who}${who === 'tag' ? ': ' + flat(tag.join(', ')) : ''}) -> ${dest === 'node' ? flat(text(s.to)) : dest === 'xy' ? `${lit(toXOf(s))}, ${lit(toYOf(s))}` : '(nowhere yet)'}${s.oneWay === true ? ', one way' : ''}`,
    '{',
    '  const k = self.vars._tp;',
    '  if (k && k.on && self.visible !== false && self.alive) {',
    '    const now = game.time;',
    '    const until = Number(self.vars._tpUntil) || 0;',
    who === 'hero' ? '    const crowd = [game.controlled];'
      : who === 'tag' ? (tag.length ? `    const crowd = game.all(${q(tag.join(', '))});` : '    const crowd = [];')
        : '    const crowd = game.instances;',
    '    // who overlaps it',
    '    const inside = [];',
    '    for (const c of crowd) if (c && c !== self && c.alive && c.visible !== false && self.touches(c)) inside.push(c);',
    '    if (inside.length && now < until) {',
    '      // (still cooling: standing on it keeps it shut until they step off)',
    '      if (until < 1e9) self.vars._tpUntil = Math.max(until, now + Math.max(0.2, (game.dt || 0) * 2));',
    '    } else if (inside.length) {',
    needs ? `      const need = game.vars[${q(needs)}];\n      const ok = need === true || (typeof need === 'number' ? need > 0 : (typeof need === 'string' ? need !== '' && need !== '0' && need !== 'false' : !!need));` : '      const ok = true;',
    dest === 'node' ? lines(
      `      const d = game.all(${q(text(s.to))}).find((o) => o !== self && o.alive) || null;`,
      '      const px = d ? d.cx : 0, py = d ? d.cy : 0;',
    ) : dest === 'xy' ? lines(
      '      const d = null;',
      `      const px = ${lit(toXOf(s))}, py = ${lit(toYOf(s))};`,
    ) : lines('      const d = null;', '      const px = 0, py = 0;'),
    `      if (ok && ${dest === 'node' ? 'd' : dest === 'xy' ? 'true' : 'false'}) {`,
    '        for (const c of inside) {',
    '          // 🌀 its middle goes to the middle of the arrival place',
    '          const hs = c.hspeed, vs = c.vspeed;',
    '          c.x = px - c.w / 2; c.y = py - c.h / 2;',
    keepSpeed(s) ? '          c.hspeed = hs; c.vspeed = vs;' : '          c.hspeed = 0; c.vspeed = 0;',
    flashOn(s) ? "          if (typeof c.flash === 'function') c.flash(0.3);" : '          // (no flash)',
    '          self.vars.lastTraveller = c; if (d) d.vars.lastTraveller = c;',
    "          game.send('teleported', self);",
    '        }',
    `        self.vars._tpUntil = now + ${lit(Math.max(cd, 0.2))}; // (never under 0.2 s: a partner pair would ping-pong)`,
    '        if (d) {',
    s.oneWay === true ? '          d.vars._tpUntil = 1e12; // 🚪 one way: it never sends back' : `          d.vars._tpUntil = now + ${lit(Math.max(cd, 0.2))};`,
    "          game.send('arrived', d);",
    '        }',
    '      }',
    '    }',
    '  }',
    on || off ? '  // (switched by 📨 words)' : '',
    '}',
  );
}

function switchCode(word: string, val: 'on' | 'off' | 'toggle'): string {
  return lines(
    `// 🌀 Teleporter: "${flat(word)}" ${val === 'toggle' ? 'switches it on / off' : `switches it ${val}`}`,
    'if (self.vars._tp) {',
    val === 'toggle' ? '  self.vars._tp.on = !self.vars._tp.on;' : `  self.vars._tp.on = ${val === 'on'};`,
    '}',
  );
}

export const teleporter: BehaviourDef = {
  id: 'teleporter',
  icon: '🌀',
  name: 'Teleporter (portal, warp)',
  group: '🏆 Game flow',
  what: 'A portal: the hero (or anything / a tag) that touches it is moved to a partner node or to coordinates, keeping its speed, with a cooldown so it does not bounce back.',
  words: 'teleporter teleport portal warp gate transport jump pad exit entrance partner destination coordinates cooldown one way key needs flash fade arrive',
  help: [
    'Who uses it: the hero, everything that touches it, or the nodes / tags named.',
    'Where it goes: a partner node (its middle), or the coordinates toX / toY when no partner is named (and either is not 0).',
    '⏱ Cooldown: it waits this long after use, here and at the arrival node, so they are not sent straight back. Standing on a cooling portal keeps it shut until they step off.',
    '🚪 One way: the arrival node is shut for good, so a partner portal never sends back.',
    '🔑 Needs: a game variable that must be on (a key flag).',
    '✨ Keeps its speed (untick to stop it) and flashes when it arrives.',
    'It tells this copy 📨 teleported and the arrival node 📨 arrived. 📨 Switch on / off words turn it on and off (the same word toggles).',
  ],
  settings: [
    { key: 'who', label: 'Who uses it', kind: 'choice', default: 'hero', options: [['hero', '🎮 the hero'], ['everything', '🌍 everything that touches it'], ['tag', '🏷 a node or tag']] },
    { key: 'tag', label: 'Nodes or tags', kind: 'object', default: '', blank: '(pick a node or tag)', shown: (s) => whoOf(s) === 'tag' },
    { key: 'to', label: 'Goes to (partner node)', kind: 'object', default: '', blank: '(coordinates below)' },
    { key: 'toX', label: 'Goes to x', kind: 'number', default: 0, min: -1000000, max: 1000000, shown: (s) => !text(s.to) },
    { key: 'toY', label: 'Goes to y', kind: 'number', default: 0, min: -1000000, max: 1000000, shown: (s) => !text(s.to) },
    { key: 'keepSpeed', label: 'Keeps its speed', kind: 'bool', default: true },
    { key: 'cooldown', label: 'Cooldown (seconds)', kind: 'number', default: 1, min: 0, max: 600 },
    { key: 'flash', label: 'Flashes when it arrives', kind: 'bool', default: true },
    { key: 'needs', label: 'Needs (game variable)', kind: 'text', default: '', hint: 'e.g. hasKey. Blank: nothing needed.' },
    { key: 'oneWay', label: 'One way', kind: 'bool', default: false },
    { key: 'startOn', label: 'Starts on', kind: 'bool', default: true },
    { key: 'onMessage', label: 'Message that switches it on', kind: 'text', default: '' },
    { key: 'offMessage', label: 'Message that switches it off', kind: 'text', default: '' },
  ],
  summary: (s) => [
    `🌀 ${whoOf(s)}`,
    destOf(s) === 'node' ? `→ ${text(s.to)}` : destOf(s) === 'xy' ? `→ ${lit(toXOf(s))}, ${lit(toYOf(s))}` : '→ ?',
    s.oneWay === true && '🚪 one way',
    text(s.needs) && `🔑 ${text(s.needs)}`,
    `⏱ ${lit(cooldownOf(s))}s`,
  ].filter(Boolean).join(' · '),
  warn: (s) => (destOf(s) === 'none' ? 'Pick the partner node, or give coordinates.' : whoOf(s) === 'tag' && !text(s.tag) ? 'Name the node or tag that uses it.' : null),
  events: (s) => {
    const on = text(s.onMessage), off = text(s.offMessage);
    const out = [
      event('create', [code(lines(
        '// 🌀 Teleporter: what it keeps -- switched on?',
        `self.vars._tp = { on: ${startOn(s) ? 'true' : 'false'} };`,
      ))]),
      event('stepEnd', [code(stepCode(s))]),
    ];
    if (on && on === off) out.push(event('message', [code(switchCode(on, 'toggle'))], on));
    else {
      if (on) out.push(event('message', [code(switchCode(on, 'on'))], on));
      if (off) out.push(event('message', [code(switchCode(off, 'off'))], off));
    }
    return out;
  },
  optional: [
    { key: 'teleported', icon: '🌀', label: 'When someone goes through', help: 'Someone was moved by this portal.', make: () => messageEvent('teleported', '🌀 Teleporter sends "teleported" to this copy when it moves someone. Your blocks go under this line.') },
    { key: 'arrived', icon: '📍', label: 'When someone arrives', help: 'A portal moved someone onto this node.', make: () => messageEvent('arrived', '🌀 Teleporter sends "arrived" to the node someone is moved to. Your blocks go under this line.') },
  ],
};
