// behaviours/fishing.ts
// ------------------------------------------------------------
// 🎣 FISHING: the hero stands near water, presses a key to CAST, waits a random bite time, then must press again inside a
// short window to HOOK the fish.
//   - WATER is a tile (its name contains "Water tag", e.g. a "water" tile) at or around the hero's feet, or a node / object
//     with that name within "Water reach" px of the hero. Casting away from water does nothing (and says so, if asked).
//   - 🎣 cast       press the key near water: the line goes out. A bite comes after a random time between "Bite after (min)" and "(max)".
//   - ❗ bite       the fish bites: press the key again within "Hook window" seconds to catch it.
//   - 🐟 caught     hooked in time: "Fish item" (if named) goes up by "Amount" (game.earn) and game.vars.fishCaught counts up by 1.
//   - 💨 got away   pressed before the bite (if "Pulling early scares it"), or too late.
// The messages it sends to this copy: 📨 "cast", 📨 "bite", 📨 "caught fish", 📨 "got away".
// It reads the key with game.keyPressedRaw (the hero need not be the controlled one).
// What it keeps: self.vars._fish = { state: 'idle' | 'waiting' | 'bite', t, bite, window, caught, who }
// Events (Custom code): ✨ created, 🌇 every frame (last).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, flat, lines, lit, messageEvent, num, q, text } from './make';

const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
const keyOf = (s: Settings) => text(s.key) || 'F';
const waterOf = (s: Settings) => text(s.waterTag) || 'water';
const minOf = (s: Settings) => num(s.biteMin, 2, 0.1, 600);
const maxOf = (s: Settings) => Math.max(minOf(s), num(s.biteMax, 6, 0.1, 600));
const windowOf = (s: Settings) => num(s.window, 0.8, 0.1, 30);

function createCode(): string {
  return lines(
    '// 🎣 Fishing: what it keeps',
    "self.vars._fish = { state: 'idle', t: 0, bite: 0, window: 0, caught: 0, who: null };",
  );
}

function stepCode(s: Settings): string {
  const key = keyOf(s), tag = waterOf(s).toLowerCase(), reach = num(s.reach, 24, 0, 500);
  const item = text(s.item), amount = num(s.amount, 1, -99999, 99999);
  return lines(
    `// 🎣 Fishing: cast with ${flat(key)}, wait for a bite, press again to hook it`,
    'if (self.vars._fish) {',
    '  const k = self.vars._fish;',
    '  const dt = Math.min(0.1, Number(game.dt) || 1 / 60);',
    `  const users = ${namesIn(s.by).length ? `game.all(${q(namesIn(s.by).join(', '))})` : '[game.controlled]'};`,
    '  const hero = k.who && k.who.alive ? k.who : (users.find((c) => c && c !== self && c.alive) || null);',
    `  const isWater = (x, y) => String(game.tileAt(x, y) || '').toLowerCase().includes(${q(tag)});`,
    '  const nearWater = (h) => {',
    `    const r = ${lit(reach)};`,
    '    for (const d of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (isWater(h.cx + d[0], h.cy + d[1])) return true;',
    `    for (const o of game.all(${q(waterOf(s))})) {`,
    '      if (!o || o === h || o === self || !o.alive) continue;',
    '      if (Math.hypot(o.cx - h.cx, o.cy - h.cy) <= Math.max(o.w, o.h) / 2 + Math.max(h.w, h.h) / 2 + r) return true;',
    '    }',
    '    return false;',
    '  };',
    `  const pressed = !!hero && game.keyPressedRaw(${q(key)});`,
    "  if (k.state !== 'idle' && (!hero || (k.who && !k.who.alive))) { k.state = 'idle'; k.who = null; }",
    "  else if (k.state === 'idle') {",
    '    if (pressed && nearWater(hero)) {',
    "      k.state = 'waiting'; k.t = 0; k.who = hero;",
    `      k.bite = ${lit(minOf(s))} + Math.random() * ${lit(maxOf(s) - minOf(s))};`,
    "      game.send('cast', self);",
    bool(s.say) && "      game.message('🎣 Cast...', 1);",
    '    }',
    bool(s.say) && `    else if (pressed) game.message(${q('Nowhere to fish here')}, 1);`,
    "  } else if (k.state === 'waiting') {",
    '    k.t += dt;',
    '    if (pressed && ' + (bool(s.earlyScares) ? 'true' : 'false') + ') {',
    "      k.state = 'idle'; k.who = null;",
    "      game.send('got away', self);",
    bool(s.say) && "      game.message('💨 Too early! It got away', 1.2);",
    '    } else if (k.t >= k.bite) {',
    "      k.state = 'bite'; k.t = 0;",
    "      game.send('bite', self);",
    bool(s.say) && "      game.message('❗ A bite! Press now!', 1);",
    '    }',
    "  } else if (k.state === 'bite') {",
    '    k.t += dt;',
    '    if (pressed) {',
    "      k.state = 'idle'; k.who = null; k.caught++;",
    '      game.vars.fishCaught = (Number(game.vars.fishCaught) || 0) + 1;',
    item
      ? `      game.earn(${q(item)}, ${lit(amount)}); // 🐟 +${lit(amount)} ${flat(item)}`
      : '      // (no item named: only the count goes up)',
    "      game.send('caught fish', self);",
    bool(s.say) && "      game.message('🐟 Caught a fish!', 1.2);",
    `    } else if (k.t >= ${lit(windowOf(s))}) {`,
    "      k.state = 'idle'; k.who = null;",
    "      game.send('got away', self);",
    bool(s.say) && "      game.message('💨 It got away', 1.2);",
    '    }',
    '  }',
    '}',
  );
}

export const fishing: BehaviourDef = {
  id: 'fishing',
  icon: '🎣',
  name: 'Fishing',
  group: '🎒 Items',
  what: 'Stand near water, press a key to cast, wait for a bite, then press again in time to catch a fish.',
  words: 'fishing fish fisher rod fishing rod cast line bite catch caught hook reel water lake pond river angler tile',
  help: [
    'Put it on the hero. Stand next to water: a tile whose name contains the “Water tag” (default “water”), or a node with that name within reach.',
    'Press the key (default F) to 🎣 cast. After a random time between the two bite times, the fish bites: press again within the hook window to catch it.',
    'Caught: the fish item goes up by the amount and the game variable fishCaught counts up by one. Too late (or too early, if ticked) and it got away.',
    'It tells this copy 📨 cast, 📨 bite, 📨 caught fish and 📨 got away. It reads the key directly, so the hero need not be the controlled one.',
  ],
  settings: [
    { key: 'waterTag', label: 'Water tag (tile or node name)', kind: 'text', default: 'water' },
    { key: 'key', label: 'Cast / hook key', kind: 'text', default: 'F' },
    { key: 'by', label: 'Used by', kind: 'object', default: '', blank: '🎮 the one the player controls' },
    { key: 'reach', label: 'Water reach (px)', kind: 'number', default: 24, min: 0, max: 500 },
    { key: 'biteMin', label: 'Bite after, at least (seconds)', kind: 'number', default: 2, min: 0.1, max: 600 },
    { key: 'biteMax', label: 'Bite after, at most (seconds)', kind: 'number', default: 6, min: 0.1, max: 600 },
    { key: 'window', label: 'Hook window (seconds)', kind: 'number', default: 0.8, min: 0.1, max: 30 },
    { key: 'earlyScares', label: 'Pulling early scares it', kind: 'bool', default: true },
    { key: 'item', label: 'Fish item (variable)', kind: 'text', default: 'fish' },
    { key: 'amount', label: 'Amount per catch', kind: 'number', default: 1, min: -99999, max: 99999 },
    { key: 'say', label: 'Show little messages', kind: 'bool', default: true },
  ],
  summary: (s) => `${flat(keyOf(s))} near “${waterOf(s)}” · bite ${lit(minOf(s))}-${lit(maxOf(s))}s · hook ${lit(windowOf(s))}s${text(s.item) ? ` · 🐟 +${lit(num(s.amount, 1))} ${text(s.item)}` : ''}`,
  warn: (s) => (num(s.biteMax, 6, 0.1, 600) < num(s.biteMin, 2, 0.1, 600) ? '🎣 The longest bite time is shorter than the shortest; the shortest is used.' : null),
  events: (s) => [
    event('create', [code(createCode())]),
    event('stepEnd', [code(stepCode(s))]),
  ],
  optional: [
    { key: 'cast', icon: '🎣', label: 'When cast', help: 'The line went out.', make: () => messageEvent('cast', '🎣 Fishing sends "cast" when the line goes out. Your blocks go under this line.') },
    { key: 'bite', icon: '❗', label: 'When a fish bites', help: 'Press now!', make: () => messageEvent('bite', '🎣 Fishing sends "bite" when a fish bites. Your blocks go under this line.') },
    { key: 'caught', icon: '🐟', label: 'When a fish is caught', help: 'Hooked in time.', make: () => messageEvent('caught fish', '🎣 Fishing sends "caught fish" when one is hooked. Your blocks go under this line.') },
    { key: 'away', icon: '💨', label: 'When it got away', help: 'Too early or too late.', make: () => messageEvent('got away', '🎣 Fishing sends "got away" when a fish is lost. Your blocks go under this line.') },
  ],
};
