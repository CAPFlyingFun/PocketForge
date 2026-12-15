// behaviours/lives.ts
// ------------------------------------------------------------
// 🏆 LIVES: a lives counter for the copy it's on (the player). Each time it dies it loses a life and comes back --
// on the last 🚩 checkpoint it touched when there is one in this room, else where it started -- with full health and
// a moment nothing can hurt it. With no life left it stays out and the game is over.
//
// How it hears about death: ❤️ Health & damage sends this copy 📨 "died" as its hit points run out. This answers it by
// giving the hit points back (that is "your died event gave it hit points again: it isn't out after all"), so whatever
// "At 0" says for the copy, a life left means it is not destroyed. Without a life left it does nothing to the hit
// points: ❤️ Health & damage ends it as set. (A copy destroyed some other way, with no health on it, isn't counted.)
//
// Where it keeps things: game.vars.lives (how many are left; set once, the first time a copy with this is created,
// so a room change or a respawn never refills it), game.vars.gameOver (true once the last life is gone),
// self.vars._lives (where this copy started). The game's own lives (game.lives, the ♥ HUD, "when I run out of
// hearts") are another counter; this one is the copy's, in the game variable "lives" (the one shows in {lives}).
// The events it makes:
//   ✨ When created     the start place; lives set the first time
//   📨 died             a life lost: back, full, safe a moment -- or game over
//   📨 extra life       one more (or the amount set)
// It tells the copy 📨 "life lost" (it came back) and "game over" (the last one went), and a message on screen.
// ------------------------------------------------------------
import type { BehaviourDef } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

const hpOf = (s: { health?: unknown }) => text(s.health as never) || 'hp';

export const lives: BehaviourDef = {
  id: 'lives',
  icon: '❤️‍🔥',
  name: 'Lives (respawn and game over)',
  group: '🏆 Game flow',
  what: 'A number of lives. Each death costs one and it comes back (on the last checkpoint, with full health and a safe moment); with none left, game over.',
  words: 'lives life extra life respawn die died death game over lose a life retry continue arcade heart hearts',
  help: [
    'Needs ❤️ Health & damage on the same copy: when its hit points run out it loses a life instead of being destroyed.',
    'It comes back on the last 🚩 Checkpoint touched in this room, or where it started; its hit points are full again and it can’t be hurt for a moment (it flashes).',
    'The number left is the game variable lives ({lives} in text); gameOver is true when the last one is gone. It tells the copy 📨 life lost and 📨 game over.',
    'A 📨 “extra life” message sent to it (a pickup’s 📨 message) adds one.',
    'The game’s own ♥ lives (game.lives) are a separate counter: use one or the other.',
  ],
  settings: [
    { key: 'lives', label: 'Lives to start with', kind: 'number', default: 3, min: 1, max: 99, hint: 'Set the first time the game starts; a respawn never refills it.' },
    { key: 'health', label: 'Health variable (death at 0)', kind: 'text', default: 'hp' },
    { key: 'safe', label: 'Safe after coming back (s)', kind: 'number', default: 2, min: 0, max: 30, hint: 'Nothing can hurt it meanwhile (it flashes).' },
    { key: 'checkpoint', label: '🚩 Come back on the last checkpoint', kind: 'bool', default: true, hint: 'When there is one in this room. Otherwise, where it started.' },
    { key: 'extra', label: 'An “extra life” gives', kind: 'number', default: 1, min: 1, max: 99 },
    { key: 'message', label: 'Message on losing a life', kind: 'text', default: '💔 Life lost', hint: 'Blank: none.' },
    { key: 'overMessage', label: 'Message at game over', kind: 'text', default: '💀 Game over', hint: 'Blank: none.' },
  ],
  summary: (s) => `❤️ ${num(s.lives, 3, 1, 99)} lives${bool(s.checkpoint) ? ' · 🚩 checkpoint' : ''}`,
  warn: (s, obj) => (obj.behaviours?.some((b) => b.id === 'health' && !b.off) ? null : '❤️ Lives answers ❤️ Health & damage running out: add that to this copy too.'),
  events: (s) => {
    const hp = hpOf(s), safe = num(s.safe, 2, 0, 30), extra = num(s.extra, 1, 1, 99);
    return [
      event('create', [code(lines(
        '// ❤️ Lives: where it started; the count is set once for the game',
        'self.vars._lives = { x: self.x, y: self.y, room: game.room };',
        `if (game.vars.lives === undefined) { game.vars.lives = ${lit(num(s.lives, 3, 1, 99))}; game.vars.gameOver = false; }`,
      ))]),
      event('message', [code(lines(
        '// 💀 its hit points ran out: a life is lost',
        'const L = self.vars._lives || (self.vars._lives = { x: self.x, y: self.y, room: game.room });',
        'const left = Math.max(0, (Number(game.vars.lives) || 0) - 1);',
        'game.vars.lives = left;',
        'if (left > 0) {',
        '  const cp = game.vars._cp;',
        bool(s.checkpoint)
          ? '  if (cp && cp.room === game.room) { self.x = cp.x - self.w / 2; self.y = cp.y - self.h; } else { self.x = L.x; self.y = L.y; }'
          : '  self.x = L.x; self.y = L.y;',
        '  self.hspeed = 0; self.vspeed = 0; self.visible = true;',
        `  const most = Number(self.vars[${q(hp + 'Max')}]);`,
        `  self.vars[${q(hp)}] = most > 0 ? most : 1;`,
        '  const h = self.vars._health;',
        '  if (h) {',
        '    h.out = false;',
        `    h.last = Number(self.vars[${q(hp)}]);`,
        `    h.safeUntil = game.time + ${lit(safe)};`,
        `    h.blinkUntil = game.time + ${lit(safe)};`,
        '  }',
        text(s.message) ? `  game.message(${q(text(s.message))}, 1.5);` : '  // (no message)',
        "  game.send('life lost', self);",
        '} else {',
        '  game.vars.gameOver = true;',
        text(s.overMessage) ? `  game.message(${q(text(s.overMessage))}, 2.5);` : '  // (no message)',
        "  game.send('life lost', self);",
        "  game.send('game over', self);",
        '}',
      ))], 'died'),
      event('message', [code(lines(
        '// ➕ an extra life',
        `if (!game.vars.gameOver) game.vars.lives = (Number(game.vars.lives) || 0) + ${lit(extra)};`,
      ))], 'extra life'),
    ];
  },
  optional: [
    { key: 'life lost', icon: '💔', label: 'When a life is lost', help: 'It died and came back (or it was the last one): a sound, a shake.', make: () => messageEvent('life lost', '❤️ Lives sends "life lost" to this copy each time a life goes (it is back already, unless it was the last).\nYour blocks go under this line.') },
    { key: 'game over', icon: '💀', label: 'When the last life is gone', help: 'No lives left: game over (game.vars.gameOver is true). End the game here.', make: () => messageEvent('game over', '❤️ Lives sends "game over" to this copy when the last life is gone.\nYour blocks go under this line.') },
  ],
};
