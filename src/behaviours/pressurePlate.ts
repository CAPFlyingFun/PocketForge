// behaviours/pressurePlate.ts
// ------------------------------------------------------------
// ⚖️ PRESSURE PLATE: a floor switch. It is PRESSED while enough things stand on it: the hero, any node (or tag) named
// -- a pushable crate, a rock -- or both. Pressing it sends a message (default "on") to the nodes it targets; letting go
// sends "off". Two options change that:
//   📌 stay    once pressed it stays pressed (latched) until it gets the reset message
//   🔢 count   it needs this many things on it at once (two crates, the hero and a friend…)
// While pressed it looks different: another emoji and / or another frame of its picture.
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._plate: pressed, latched, on it, its first look)
//   🌇 Every frame, last   who is on it, pressed / released, the messages, its look
//   📨 When it gets "reset" (name is a setting)   un-latches it (and releases it if nothing is on it)
// It tells ITS OWN copy 📨 "pressed" / "released" too (for your own blocks), and the targets the "on" / "off" words.
// Who presses it: game.controlled (the hero) unless that is switched off, plus every node whose name or tag is listed.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, lines, lit, messageEvent, num, q, text } from './make';

const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
const countOf = (s: Settings) => Math.round(num(s.count, 1, 1, 99));
const onOf = (s: Settings) => text(s.onMessage) || 'on';
const offOf = (s: Settings) => text(s.offMessage) || 'off';
const resetOf = (s: Settings) => text(s.resetMessage) || 'reset';
const heroOn = (s: Settings) => s.hero !== false;
const frameOf = (s: Settings) => Math.round(num(s.pressedFrame, -1, -1, 9999));

function stepCode(s: Settings): string {
  const by = namesIn(s.by), to = namesIn(s.to), emoji = text(s.pressedEmoji), frame = frameOf(s);
  return lines(
    `// ⚖️ Pressure plate: needs ${countOf(s)} on it${s.stay === true ? ', stays pressed once pressed' : ''}; sends "${onOf(s)}" / "${offOf(s)}"`,
    '{',
    '  const k = self.vars._plate;',
    '  if (k && self.visible !== false) {',
    '    // who is on it: each one counted once',
    '    const on = [];',
    '    const add = (c) => { if (c && c !== self && c.alive && !on.includes(c) && self.touches(c)) on.push(c); };',
    heroOn(s) ? '    add(game.controlled);' : '    // (the hero does not press it)',
    by.length ? `    for (const c of game.all(${q(by.join(', '))})) add(c);` : '    // (no other nodes or tags named)',
    '    k.on = on.length;',
    `    const held = on.length >= ${countOf(s)};`,
    s.stay === true ? '    if (held) k.latched = true;' : '    k.latched = false;',
    '    const want = held || k.latched;',
    '    if (want !== k.pressed) {',
    '      k.pressed = want;',
    '      // 📨 the words go to the targets (blank: this copy)',
    `      const word = want ? ${q(onOf(s))} : ${q(offOf(s))};`,
    to.length ? `      game.send(word, ${q(to.join(', '))});` : '      game.send(word, self);',
    "      game.send(want ? 'pressed' : 'released', self);",
    '    }',
    '    // 👀 its look: pressed or not',
    '    if (k.emoji0 === undefined) { k.emoji0 = self.emoji; k.frame0 = self.imageIndex; }',
    emoji ? `    self.emoji = k.pressed ? ${q(emoji)} : k.emoji0;` : '    // (no pressed emoji)',
    frame >= 0 ? `    if (k.pressed) { self.imageIndex = ${lit(frame)}; self.imageSpeed = 0; } else if (k.frame0 !== undefined) self.imageIndex = k.frame0;` : '    // (no pressed frame)',
    '  }',
    '}',
  );
}

export const pressurePlate: BehaviourDef = {
  id: 'pressurePlate',
  icon: '⚖️',
  name: 'Pressure plate (floor switch)',
  group: '🏆 Game flow',
  what: 'A floor switch: pressed while the hero, a crate or anything named stands on it. Tells other nodes “on” when pressed and “off” when let go; can stay pressed or need several things.',
  words: 'pressure plate floor switch button weight step stand on pressed crate push puzzle door trigger latch stay count several on off message',
  help: [
    'It is pressed while enough things overlap it: the hero (untick to leave them out) and every node or tag listed in “Also pressed by” (a pushable crate, a rock).',
    'Pressing it sends the “on” word to the nodes it targets (blank: this copy); letting go sends “off”. Both words can be changed. It also tells this copy 📨 pressed / released.',
    '📌 Stays pressed: once pressed it stays that way until it gets the reset message.',
    '🔢 Needs: how many things must be on it at once.',
    'While pressed it shows another emoji and / or another frame of its picture.',
  ],
  settings: [
    { key: 'hero', label: 'The hero presses it', kind: 'bool', default: true },
    { key: 'by', label: 'Also pressed by (nodes or tags)', kind: 'object', default: '', blank: '(nothing else)', hint: 'e.g. Crate, or a tag.' },
    { key: 'count', label: 'Needs this many on it', kind: 'number', default: 1, min: 1, max: 99 },
    { key: 'stay', label: 'Stays pressed (latches)', kind: 'bool', default: false },
    { key: 'to', label: 'Tells (nodes)', kind: 'object', default: '', blank: 'this copy' },
    { key: 'onMessage', label: 'Message when pressed', kind: 'text', default: 'on' },
    { key: 'offMessage', label: 'Message when let go', kind: 'text', default: 'off' },
    { key: 'resetMessage', label: 'Message that un-latches it', kind: 'text', default: 'reset', shown: (s) => s.stay === true },
    { key: 'pressedEmoji', label: 'Emoji while pressed', kind: 'text', default: '', hint: 'Blank: keeps its own.' },
    { key: 'pressedFrame', label: 'Frame while pressed', kind: 'number', default: -1, min: -1, max: 9999, hint: '-1: none.' },
  ],
  summary: (s) => [
    `⚖️ ${countOf(s)} on it`,
    s.stay === true && '📌 stays',
    `“${onOf(s)}” → ${text(s.to) || 'itself'}`,
  ].filter(Boolean).join(' · '),
  warn: (s) => (!heroOn(s) && !text(s.by) ? 'Nothing presses it: leave the hero ticked or name what else does.' : null),
  events: (s) => {
    const out = [
      event('create', [code(lines(
        '// ⚖️ Pressure plate: what it keeps -- pressed?, latched?, how many are on it, its first look',
        'self.vars._plate = { pressed: false, latched: false, on: 0, emoji0: undefined, frame0: undefined };',
      ))]),
      event('stepEnd', [code(stepCode(s))]),
    ];
    if (s.stay === true) out.push(event('message', [code(lines(
      `// ⚖️ "${resetOf(s)}": un-latch it (it lets go on the next frame unless enough are still on it)`,
      'if (self.vars._plate) self.vars._plate.latched = false;',
    ))], resetOf(s)));
    return out;
  },
  optional: [
    { key: 'pressed', icon: '⚖️', label: 'When pressed', help: 'Enough is on it.', make: () => messageEvent('pressed', '⚖️ Pressure plate sends "pressed" to this copy when it is pressed. Your blocks go under this line.') },
    { key: 'released', icon: '⬆️', label: 'When let go', help: 'It was pressed and is not now.', make: () => messageEvent('released', '⚖️ Pressure plate sends "released" to this copy when it is let go. Your blocks go under this line.') },
  ],
};
