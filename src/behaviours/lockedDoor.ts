// behaviours/lockedDoor.ts
// ------------------------------------------------------------
// 🔒 LOCKED DOOR: a solid door (or gate, bars, boulder) that stays shut until something opens it, then slides or fades away.
//   🗝 key      opens when who uses it touches it holding a key: a game variable at 1 or more (optionally used up)
//   🔘 switch   opens while a game variable (a code, a lever's switch) is on / above 0; with "closes again" it re-locks at 0
//   ⚖️ plate    opens while a named object (a pressure plate) has someone / something standing on it
// While shut it is SOLID: who it names are put back outside it (like a 📦 Prop blocker). Opening starts it sliding away
// (up / down / left / right, by its own size unless told) or fading; when it is mostly open it is no longer in the way.
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._ldoor: open, progress, where it started, shake)
//   🌇 Every frame, last   who is near / on the plate, unlocking, locking, sliding or fading, the shake, keeping them out
// It tells the copy 📨 "unlocked" (it opened) and 📨 "locked" (touched but still shut -- a "🔒 Locked" bubble and a shake --
// or re-locked).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, flat, lines, lit, messageEvent, num, q, text } from './make';

const MODES = ['key', 'switch', 'plate'] as const;
type Mode = (typeof MODES)[number];
const modeOf = (s: Settings): Mode => ((MODES as readonly string[]).includes(String(s.mode)) ? (String(s.mode) as Mode) : 'key');
const ANIMS = ['slide', 'fade'] as const;
const animOf = (s: Settings) => ((ANIMS as readonly string[]).includes(String(s.anim)) ? String(s.anim) : 'slide');
const DIRS: Record<string, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const dirOf = (s: Settings) => (DIRS[String(s.slideDir)] ? String(s.slideDir) : 'up');
const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
/** Seconds to open. GAME TUNING. */
const secondsOf = (s: Settings) => num(s.seconds, 0.6, 0.05, 30);
const reachOf = (s: Settings) => num(s.reach, 6, 0, 500);
const varOf = (s: Settings) => text(s.name);

function stepCode(s: Settings): string {
  const mode = modeOf(s), name = varOf(s), anim = animOf(s), dir = dirOf(s), [dx, dy] = DIRS[dir];
  const msg = text(s.lockedMessage) || '🔒 Locked';
  const by = namesIn(s.by), plate = namesIn(s.plate);
  const truthy = (v: string) => `(Number(game.vars[${q(v)}]) > 0 || game.vars[${q(v)}] === true)`;
  return lines(
    `// 🔒 Locked door (${mode}): who is near, unlock / lock, slide or fade, and keep them out while it is shut`,
    '{',
    '  const k = self.vars._ldoor;',
    '  if (k && self.visible !== false) {',
    by.length ? `    const who = game.all(${q(by.join(', '))});` : '    const who = [game.controlled];',
    '    const near = (c) => !!c && c !== self && c.alive && (self.touches(c) || ' + (reachOf(s) > 0
      ? `Math.abs(c.cx - self.cx) <= (self.w + c.w) / 2 + ${lit(reachOf(s))} && Math.abs(c.cy - self.cy) <= (self.h + c.h) / 2 + ${lit(reachOf(s))}`
      : 'false') + ');',
    '    const bump = who.find(near);',
    '    const lock = (bubble) => {',
    '      if (bubble && game.time >= k.nextLock) {',
    `        k.nextLock = game.time + 1.5; k.shakeAt = game.time; game.message(${q(msg)}, 1.2); // 🔒 + a shake`,
    "        game.send('locked', self);",
    '      }',
    '    };',
    mode === 'key' ? lines(
      '    // 🗝 key: touch it holding the key (a game variable at 1 or more)',
      '    if (!k.open && bump) {',
      `      if (${truthy(name || '_nokey')}) {`,
      s.consume === true ? `        if (typeof game.vars[${q(name)}] === 'number') game.vars[${q(name)}] -= 1; else game.vars[${q(name)}] = false; // the key is used up` : '        // (the key is kept)',
      "        k.open = true; game.send('unlocked', self);",
      '      } else lock(true);',
      '    }',
    ) : mode === 'switch' ? lines(
      `    // 🔘 switch: open while ${flat(name) || '(no variable named)'} is on${s.relock === false ? '' : ', shut again when it is off'}`,
      `    const want = ${name ? truthy(name) : 'false'};`,
      "    if (want && !k.open) { k.open = true; game.send('unlocked', self); }",
      s.relock === false ? '' : "    else if (!want && k.open) { k.open = false; game.send('locked', self); }",
      '    if (!k.open && bump) lock(true);',
    ) : lines(
      `    // ⚖️ plate: open while ${flat(plate.join(' or ')) || '(no plate named)'} has something standing on it`,
      plate.length ? `    const plates = game.all(${q(plate.join(', '))});` : '    const plates = [];',
      `    const presser = ${namesIn(s.presser).length ? `game.all(${q(namesIn(s.presser).join(', '))})` : '[game.controlled]'};`,
      '    const want = plates.some((p) => presser.some((c) => c && c !== p && c.alive && p.touches(c)));',
      "    if (want && !k.open) { k.open = true; game.send('unlocked', self); }",
      s.relock === false ? '' : "    else if (!want && k.open) { k.open = false; game.send('locked', self); }",
      '    if (!k.open && bump) lock(true);',
    ),
    '    // the way it opens: progress p runs 0 (shut) to 1 (open)',
    `    const step = game.dt / ${lit(secondsOf(s))};`,
    '    k.p = k.open ? Math.min(1, k.p + step) : Math.max(0, k.p - step);',
    '    const e = k.p * k.p * (3 - 2 * k.p);',
    anim === 'slide'
      ? `    self.x = k.hx + ${dx} * k.dist * e; self.y = k.hy + ${dy} * k.dist * e; // 🚪 slides ${dir}`
      : '    self.look.alpha *= 1 - e; // 👻 fades away',
    '    if (k.shakeAt >= 0 && game.time - k.shakeAt < 0.3) {',
    '      const a = 4 * (1 - (game.time - k.shakeAt) / 0.3);',
    '      self.look.x += self.noise(-a, a, 30, 1);',
    '    }',
    '    // 🧱 in the way while it is shut (or still mostly shut): they are put back outside it',
    '    if (k.p < 0.5) {',
    '      for (const c of who) {',
    '        if (!c || c === self || !c.alive) continue;',
    '        const ox = Math.min(c.x + c.w, self.x + self.w) - Math.max(c.x, self.x);',
    '        const oy = Math.min(c.y + c.h, self.y + self.h) - Math.max(c.y, self.y);',
    '        if (ox <= 0 || oy <= 0) continue;',
    '        if (ox < oy) c.x -= ox * (self.cx >= c.cx ? 1 : -1); else c.y -= oy * (self.cy >= c.cy ? 1 : -1);',
    '      }',
    '    }',
    '  }',
    '}',
  );
}

export const lockedDoor: BehaviourDef = {
  id: 'lockedDoor',
  icon: '🔒',
  name: 'Locked door (key, switch, plate)',
  group: '🎒 Items',
  what: 'A solid door that stays shut until the player has a key, a switch is on, or something stands on a pressure plate; then it slides or fades open.',
  words: 'locked door lock unlock key gate bars barrier slide open fade open switch lever code puzzle pressure plate weight stand on solid wall shut close relock',
  help: [
    'While shut it is solid: who it names (blank: the one the player controls) are put back outside it.',
    '🗝 Key: it opens when they touch it and the game variable named is 1 or more (a key they picked up). Tick “uses up the key” to take one.',
    '🔘 Switch: it is open while the game variable is on (a lever, a code). With “closes again” it shuts when the variable goes back to 0.',
    '⚖️ Plate: it is open while a named object (the plate) has something standing on it; it shuts again when they step off.',
    'Touching it while shut shows “🔒 Locked”, shakes it and tells this copy 📨 locked; opening tells it 📨 unlocked.',
  ],
  settings: [
    { key: 'mode', label: 'Opens with', kind: 'choice', default: 'key', options: [['key', '🗝 a key (a game variable)'], ['switch', '🔘 a switch / code (a game variable)'], ['plate', '⚖️ a pressure plate']] },
    { key: 'name', label: 'Game variable', kind: 'text', default: 'key', hint: 'The key: 1 or more. The switch: on / above 0.', shown: (s) => modeOf(s) !== 'plate' },
    { key: 'consume', label: 'Uses up the key', kind: 'bool', default: false, shown: (s) => modeOf(s) === 'key' },
    { key: 'plate', label: 'Pressure plate (node)', kind: 'object', default: '', blank: '(pick a node)', shown: (s) => modeOf(s) === 'plate' },
    { key: 'presser', label: 'What stands on it', kind: 'object', default: '', blank: '🎮 the one the player controls', shown: (s) => modeOf(s) === 'plate' },
    { key: 'relock', label: 'Closes again', kind: 'bool', default: true, shown: (s) => modeOf(s) !== 'key' },
    { key: 'by', label: 'Kept out (and the one with the key)', kind: 'object', default: '', blank: '🎮 the one the player controls' },
    { key: 'reach', label: 'Near enough (px beyond its edge)', kind: 'number', default: 6, min: 0, max: 500 },
    { key: 'anim', label: 'It opens by', kind: 'choice', default: 'slide', options: [['slide', '🚪 sliding away'], ['fade', '👻 fading away']] },
    { key: 'slideDir', label: 'Slides', kind: 'choice', default: 'up', options: [['up', '⬆️ up'], ['down', '⬇️ down'], ['left', '⬅️ left'], ['right', '➡️ right']], shown: (s) => animOf(s) === 'slide' },
    { key: 'slideDist', label: 'Slides how far (px)', kind: 'number', default: 0, min: 0, max: 5000, hint: '0: its own size.', shown: (s) => animOf(s) === 'slide' },
    { key: 'seconds', label: 'Opening takes (seconds)', kind: 'number', default: 0.6, min: 0.05, max: 30 },
    { key: 'lockedMessage', label: 'Locked message', kind: 'text', default: '🔒 Locked' },
  ],
  summary: (s) => [
    { key: `🗝 ${varOf(s) || '?'}`, switch: `🔘 ${varOf(s) || '?'}`, plate: `⚖️ ${text(s.plate) || '?'}` }[modeOf(s)],
    animOf(s) === 'slide' ? `slides ${dirOf(s)}` : 'fades',
  ].join(' · '),
  warn: (s) => (modeOf(s) === 'plate' ? (!text(s.plate) ? 'Pick the pressure plate.' : null) : !varOf(s) ? 'Name the game variable.' : null),
  events: (s) => {
    const vert = DIRS[dirOf(s)][0] === 0, dist = num(s.slideDist, 0, 0, 5000);
    return [
      event('create', [code(lines(
        '// 🔒 Locked door: what it keeps -- open?, progress 0..1, where it started, how far it slides, its shake and bubble timers',
        `self.vars._ldoor = { open: false, p: 0, hx: self.x, hy: self.y, dist: ${dist > 0 ? lit(dist) : vert ? 'self.h' : 'self.w'}, shakeAt: -1, nextLock: 0 };`,
      ))]),
      event('stepEnd', [code(stepCode(s))]),
    ];
  },
  optional: [
    { key: 'unlocked', icon: '🔓', label: 'When unlocked', help: 'It opened.', make: () => messageEvent('unlocked', '🔒 Locked door sends "unlocked" to this copy when it opens. Your blocks go under this line.') },
    { key: 'locked', icon: '🔒', label: 'When locked', help: 'Touched while shut, or shut again.', make: () => messageEvent('locked', '🔒 Locked door sends "locked" when touched while shut (and when it shuts again). Your blocks go under this line.') },
  ],
};
