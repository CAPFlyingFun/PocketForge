// behaviours/interactable.ts
// ------------------------------------------------------------
// 🚪 INTERACTABLE: a prop the player uses -- by walking onto it, or by pressing a key while near it.
//   🚪 door / portal   goes to a named room (and says which spawn point to appear at there)
//   🧰 chest           gives an amount of a currency / game variable, once
//   🔘 switch          flips a named game variable on / off (game.vars[name])
//   🪧 sign            shows a message
// Optional lock: "Needs" a game variable (truthy / above 0, e.g. a key the player has) and a prompt like "Press E".
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._use: used, near)
//   🌇 Every frame, last   is one of who uses it close enough? walking: on touching; key: when the key is pressed
//   🚪 When a room starts  it is a SPAWN POINT: if the last door said its name, who the player controls appears here
//   🖌 Draw                its prompt over it while someone is near
// Who uses it: any copy of the nodes named, or (blank) the one the player controls (game.controlled).
// A door leaves its spawn name in game.vars._spawn (a game variable survives the room change).
// It tells the copy 📨 "used" (and "locked" when "Needs" isn't met).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, lines, lit, messageEvent, num, q, text } from './make';

const KINDS = ['door', 'chest', 'switch', 'sign'] as const;
type Kind = (typeof KINDS)[number];
const kindOf = (s: Settings): Kind => ((KINDS as readonly string[]).includes(String(s.kind)) ? (String(s.kind) as Kind) : 'door');
const byKey = (s: Settings) => s.how === 'key';
const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
const flat = (t: string) => t.replace(/[\r\n\u2028\u2029]+/g, ' ');

/** What using it does, as code (self, k = its _use, c = who used it). */
function doCode(s: Settings): string {
  const kind = kindOf(s), name = text(s.name), n = num(s.amount, 1, -99999, 99999), msg = text(s.message);
  switch (kind) {
    case 'door': return lines(
      `// 🚪 to room ${flat(text(s.room)) || '(none picked)'}${text(s.spawn) ? `, appearing at "${flat(text(s.spawn))}"` : ''}`,
      `game.vars._spawn = ${q(text(s.spawn))};`,
      text(s.room) ? `game.gotoRoom(${q(text(s.room))}${text(s.transition) ? ', ' + q(text(s.transition)) : ''});` : '// (no room picked: it goes nowhere)',
    );
    case 'chest': return lines(
      'if (!k.used) {',
      '  k.used = true;',
      name ? `  game.earn(${q(name)}, ${lit(n)}); // 🧰 gives ${lit(n)} ${flat(name)}, once` : '  // (no name given: it gives nothing)',
      `  game.message(${q(msg || (name ? `+${lit(n)} ${name}` : 'Opened!'))}, 1.5);`,
      '}',
    );
    case 'switch': return lines(
      name ? `game.vars[${q(name)}] = !game.vars[${q(name)}]; // 🔘 flips ${flat(name)}` : '// (no variable named: it flips nothing)',
      `k.on = !k.on;`,
      msg && `game.message(${q(msg)}, 1.5);`,
    );
    case 'sign': return `game.message(${q(msg || '...')}, ${lit(num(s.seconds, 3, 0.5, 60))}); // 🪧`;
  }
}

function useCode(s: Settings): string {
  const needs = text(s.needs), reach = num(s.reach, 8, 0, 500), key = text(s.key) || 'E';
  const once = kindOf(s) === 'chest' ? ' && !k.used' : '';
  return lines(
    '// 🚪 Interactable: used? -- one of who uses it is touching it (or within its reach)' + (byKey(s) ? `, and the ${flat(key)} key pressed` : ', the moment they arrive'),
    'if (self.vars._use) {',
    '  const k = self.vars._use;',
    `  const users = ${namesIn(s.by).length ? `game.all(${q(namesIn(s.by).join(', '))})` : '[game.controlled]'};`,
    '  let who = null;',
    '  for (const c of users) {',
    '    if (!c || c === self || !c.alive) continue;',
    reach > 0
      ? `    if (self.touches(c) || Math.hypot(c.cx - self.cx, c.cy - self.cy) <= Math.max(self.w, self.h) / 2 + Math.max(c.w, c.h) / 2 + ${lit(reach)}) { who = c; break; }`
      : '    if (self.touches(c)) { who = c; break; }',
    '  }',
    `  const arrived = !!who && !k.near; // (just came close)`,
    `  k.near = !!who${once};`,
    `  if (who && ${byKey(s) ? `game.keyPressed(${q(key)})` : 'arrived'}) {`,
    needs
      ? lines(
        `    if (!(Number(game.vars[${q(needs)}]) > 0 || game.vars[${q(needs)}] === true)) {`,
        `      game.message(${q(text(s.lockedMessage) || `Needs ${needs}`)}, 1.5); // 🔒`,
        "      game.send('locked', self);",
        '    } else {',
        s.consume === true ? `      game.vars[${q(needs)}] = typeof game.vars[${q(needs)}] === 'number' ? game.vars[${q(needs)}] - 1 : false; // the key is used up` : '      // (what it needs is kept)',
        '      ' + doCode(s).split('\n').join('\n      '),
        "      game.send('used', self);",
        '    }',
      )
      : lines('    ' + doCode(s).split('\n').join('\n    '), "    game.send('used', self);"),
    '  }',
    '}',
  );
}

export const interactable: BehaviourDef = {
  id: 'interactable',
  icon: '🚪',
  name: 'Interactable (door, chest, switch, sign)',
  group: '🎒 Items',
  what: 'A prop the player uses by walking onto it or pressing a key near it: a door to another room, a chest, a switch, a sign.',
  words: 'interact interactable door portal exit enter room spawn chest treasure switch lever button toggle sign message text press e use key lock locked needs open prop',
  help: [
    'Pick what it is: 🚪 a door or portal (goes to a room, optionally appearing at a named spawn point), 🧰 a chest (gives an amount once), 🔘 a switch (flips a game variable on / off), 🪧 a sign (shows a message).',
    'It’s used when who uses it (blank: the one the player controls) walks onto it — or, set to a key, presses that key while near it.',
    'A spawn point: a door leaves its spawn name behind; any node with this behaviour whose “I am the spawn point called” is that name puts the player on itself when the new room starts.',
    '🔒 Needs: a game variable that must be above 0 (or on), e.g. a key. It tells this copy 📨 used, or 📨 locked.',
  ],
  settings: [
    {
      key: 'kind', label: 'It is', kind: 'choice', default: 'door',
      options: [['door', '🚪 a door / portal'], ['chest', '🧰 a chest'], ['switch', '🔘 a switch'], ['sign', '🪧 a sign']],
    },
    { key: 'by', label: 'Used by', kind: 'object', default: '', blank: '🎮 the one the player controls' },
    { key: 'how', label: 'Used by', kind: 'choice', default: 'walk', options: [['walk', '🚶 walking onto it'], ['key', '⌨️ pressing a key near it']] },
    { key: 'key', label: 'Key', kind: 'text', default: 'E', shown: byKey },
    { key: 'reach', label: 'Near enough (px beyond its edge)', kind: 'number', default: 8, min: 0, max: 500 },
    { key: 'prompt', label: 'Prompt shown while near', kind: 'text', default: '', hint: 'e.g. Press E. Blank: none.' },
    { key: 'room', label: 'Goes to room', kind: 'room', default: '', shown: (s) => kindOf(s) === 'door' },
    { key: 'spawn', label: 'Appears at spawn point', kind: 'text', default: '', shown: (s) => kindOf(s) === 'door', hint: 'The name of a spawn point in that room. Blank: where it is.' },
    { key: 'transition', label: 'Transition', kind: 'text', default: '', shown: (s) => kindOf(s) === 'door', hint: 'Blank: the game’s own.' },
    { key: 'here', label: 'I am the spawn point called', kind: 'text', default: '', hint: 'When a door sends the player here, they appear on this node.' },
    { key: 'name', label: 'Variable / currency', kind: 'text', default: '', shown: (s) => kindOf(s) === 'chest' || kindOf(s) === 'switch' },
    { key: 'amount', label: 'Gives', kind: 'number', default: 1, min: -99999, max: 99999, shown: (s) => kindOf(s) === 'chest' },
    { key: 'message', label: 'Message', kind: 'text', default: '', shown: (s) => kindOf(s) !== 'door' },
    { key: 'seconds', label: 'Shown for (seconds)', kind: 'number', default: 3, min: 0.5, max: 60, shown: (s) => kindOf(s) === 'sign' },
    { key: 'needs', label: '🔒 Needs (game variable)', kind: 'text', default: '', hint: 'Above 0 or on. Blank: not locked.' },
    { key: 'lockedMessage', label: 'Locked message', kind: 'text', default: '', shown: (s) => !!text(s.needs) },
    { key: 'consume', label: 'Uses up what it needs', kind: 'bool', default: false, shown: (s) => !!text(s.needs) },
  ],
  summary: (s) => [
    { door: `🚪 → ${text(s.room) || '?'}${text(s.spawn) ? ' @' + text(s.spawn) : ''}`, chest: `🧰 +${lit(num(s.amount, 1))} ${text(s.name) || '?'}`, switch: `🔘 ${text(s.name) || '?'}`, sign: '🪧 sign' }[kindOf(s)],
    byKey(s) ? `key ${text(s.key) || 'E'}` : 'walk on',
    text(s.needs) && `🔒 ${text(s.needs)}`,
  ].filter(Boolean).join(' · '),
  warn: (s) =>
    kindOf(s) === 'door' && !text(s.room) ? 'Pick the room it goes to.'
      : (kindOf(s) === 'chest' || kindOf(s) === 'switch') && !text(s.name) ? 'Name the variable or currency.'
        : null,
  events: (s) => {
    const out = [
      event('create', [code('// 🚪 Interactable: what it keeps\nself.vars._use = { used: false, near: false, on: false };')]),
      event('stepEnd', [code(useCode(s))]),
    ];
    if (text(s.here)) out.push(event('roomStart', [code(lines(
      `// 🚪 a spawn point called "${flat(text(s.here))}": if a door sent the player here, they appear on it`,
      `if (game.vars._spawn === ${q(text(s.here))} && game.controlled) {`,
      '  game.controlled.x = self.cx - game.controlled.w / 2;',
      '  game.controlled.y = self.cy - game.controlled.h / 2;',
      "  game.vars._spawn = '';",
      '}',
    ))]));
    if (text(s.prompt)) out.push(event('draw', [code(lines(
      '// 🚪 its prompt while someone is near',
      'if (self.vars._use && self.vars._use.near) {',
      `  draw.text(${q(text(s.prompt))}, self.cx, self.y - 8, { size: 14, colour: '#ffffff', align: 'center', valign: 'bottom', outline: '#000a' });`,
      '}',
    ))]));
    return out;
  },
  optional: [
    { key: 'used', icon: '🚪', label: 'When used', help: 'It was used (not locked).', make: () => messageEvent('used', '🚪 Interactable sends "used" to this copy when it is used. Your blocks go under this line.') },
    { key: 'locked', icon: '🔒', label: 'When locked', help: 'Used, but it needs something.', shown: (s) => !!text(s.needs), make: () => messageEvent('locked', '🚪 Interactable sends "locked" when used without what it needs. Your blocks go under this line.') },
  ],
};
