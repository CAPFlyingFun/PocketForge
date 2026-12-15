// behaviours/movingPlatform.ts
// ------------------------------------------------------------
// 🛗 MOVING PLATFORM: an elevator / lift / sliding ledge. It is a 🧱 Platform (🦘 Platformer characters stand on it) that
// moves by itself:
//   ↔ horizontal / ↕ vertical   which way it goes first (right, or up)
//   📏 distance (px)            how far, from where it is placed
//   🏃 speed (px a frame)       at 60 frames a second, whatever the frame rate
//   ⏳ wait (s)                 how long it rests at each end (each corner, in a loop)
//   🔀 mode                     ping-pong (there and back), loop-rect (round a square: right, down, left, up -- or up,
//                               right, down, left) or once (there, and it stays)
//   ▶ starts moving / 🦶 begins when the hero stands on it (ride to start) / 📨 start and stop words
//
// WHAT TO TICK. It makes itself a solid platform (self.vars._platform, and its node's name on game.vars._platforms), so
// 🦘 Platformer characters land on it and cannot walk through it: there is nothing more to tick, and it does NOT need
// 🧱 Platform added as well (add both and they set the same record: harmless, but the Platform's own motion would also run).
// "Jump-through" lets them jump up through it from below (⬇ + jump drops them). Only platformer characters stand on a
// platform; walls that stop everything are solid tiles. Not for 3D rooms.
//
// RIDERS. Every frame, first, it looks at who rests on its top: any alive node whose bottom is within 3 px of its top and
// that overlaps it across. Riders move with it by its move of the frame (dx, dy). A 🦘 Platformer character already goes
// where the platform it stands on went (that is how Platformer works: it reads the platform's last position), so it is
// NOT moved a second time here -- it rides all the same. Anything else (a crate, a coin, a pushable) is moved here.
//
// 📨 It sends itself: "arrived" at each end (each corner), "rider on" when the first rider steps on, "rider off" when
// the last one leaves. Its start / stop words (on / off by default; blank = none) work like a pressure plate's.
// What it keeps: self.vars._mp.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

const MODES: [string, string][] = [['pingpong', '↔ ping-pong (there and back)'], ['loop-rect', '🔁 loop-rect (round a square)'], ['once', '➡ once (there, then stays)']];
const modeOf = (s: Settings) => (MODES.some(([k]) => k === text(s.mode)) ? text(s.mode) : 'pingpong');
const vertical = (s: Settings) => text(s.dir) === 'vertical';
const distOf = (s: Settings) => num(s.dist, 120, 1, 5000);
const speedOf = (s: Settings) => num(s.speed, 1.5, 0.1, 100);
const waitOf = (s: Settings) => num(s.wait, 0.5, 0, 600);
const ride = (s: Settings) => bool(s.rideToStart);
const startsMoving = (s: Settings) => !ride(s) && (s.startMoving === undefined || bool(s.startMoving));
const onOf = (s: Settings) => text(s.onMessage);
const offOf = (s: Settings) => text(s.offMessage);
const through = (s: Settings) => bool(s.jumpThrough);

/** The corners it visits, as offsets from where it is placed (screen y grows down). */
export function cornersOf(s: Settings): [number, number][] {
  const d = distOf(s), v = vertical(s);
  if (modeOf(s) !== 'loop-rect') return [[0, 0], v ? [0, -d] : [d, 0]];
  return v ? [[0, 0], [0, -d], [d, -d], [d, 0]] : [[0, 0], [d, 0], [d, d], [0, d]];
}

function createCode(s: Settings): string {
  return lines(
    `// 🛗 Moving platform: a ${through(s) ? 'jump-through' : 'solid'} platform; ${modeOf(s)}, ${lit(distOf(s))} px ${vertical(s) ? 'up / down' : 'across'}`,
    `self.vars._platform = { kind: '${through(s) ? 'through' : 'solid'}', drop: ${through(s)}, homeX: null, homeY: null, t: 0 };`,
    '{',
    '  const list = Array.isArray(game.vars._platforms) ? game.vars._platforms : (game.vars._platforms = []);',
    '  if (!list.includes(self.name)) list.push(self.name);',
    '}',
    `self.vars._mp = { hx: null, hy: null, ox: 0, oy: 0, i: 0, j: 1, moving: ${startsMoving(s)}, wait: 0, done: false, riders: 0 };`,
  );
}

function stepCode(s: Settings): string {
  const corners = cornersOf(s), mode = modeOf(s), W = waitOf(s);
  return lines(
    `// 🛗 Moving platform: ${mode}, ${lit(speedOf(s))} px a frame, waits ${lit(W)} s at each end; carries what rests on its top`,
    '{',
    '  const k = self.vars._mp;',
    '  if (k) {',
    '    // where it goes from: where it is on its first frame (🧲 Grid snapping has put it on its cell by then)',
    '    if (typeof k.hx !== "number") { k.hx = self.x; k.hy = self.y; }',
    '    // ✋ held by a finger: it stays still, and goes on from where it is put down',
    '    if (self.dragging) { k.hx = self.x - k.ox; k.hy = self.y - k.oy; }',
    '    // 1) who rests on its top (bottom within 3 px of its top, overlapping across), before it moves',
    '    const riders = [];',
    '    for (const o of game.instances) {',
    '      if (o === self || !o.alive || o.attachedTo === self) continue;',
    '      if (Math.abs(o.y + o.h - self.y) > 3) continue;',
    '      if (o.x < self.x + self.w && o.x + o.w > self.x) riders.push(o);',
    '    }',
    '    if (riders.length && !k.riders) game.send("rider on", self);',
    '    else if (!riders.length && k.riders) game.send("rider off", self);',
    '    k.riders = riders.length;',
    ride(s) ? '    // 🦶 begins when the hero (or a platformer character) stands on it\n    if (!k.moving && !k.done && !k.started && riders.some((o) => o === game.controlled || (o.vars && o.vars._plat))) { k.moving = true; k.started = true; }' : '    // (it does not wait for the hero)',
    `    const C = ${JSON.stringify(corners)}, n = C.length;`,
    '    // 2) its move this frame',
    '    const ox0 = k.ox, oy0 = k.oy;',
    '    if (!self.dragging && k.moving && !k.done) {',
    '      if (k.wait > 0) k.wait -= game.dt;',
    '      else {',
    `        const left = ${lit(speedOf(s))} * game.dt * 60;`,
    '        const T = C[k.j], rx = T[0] - k.ox, ry = T[1] - k.oy, d = Math.hypot(rx, ry);',
    '        if (d <= left) {',
    '          // there: set down on the corner exactly',
    '          k.ox = T[0]; k.oy = T[1];',
    mode === 'once' ? '          k.done = true; k.moving = false;'
      : mode === 'pingpong' ? `          { const a = k.i; k.i = k.j; k.j = a; } k.wait = ${lit(W)};`
        : `          k.i = k.j; k.j = (k.j + 1) % n; k.wait = ${lit(W)};`,
    '          game.send("arrived", self);',
    '        } else {',
    '          k.ox += rx / d * left; k.oy += ry / d * left;',
    '        }',
    '      }',
    '    }',
    '    if (!self.dragging) { self.x = k.hx + k.ox; self.y = k.hy + k.oy; }',
    '    const dx = k.ox - ox0, dy = k.oy - oy0;',
    '    // 3) riders go where it went. A 🦘 Platformer character carries itself (it reads this platform\'s last position)',
    '    if ((dx || dy) && !self.dragging) {',
    '      for (const o of riders) {',
    '        if (o.vars && o.vars._plat) continue;',
    '        o.x += dx; o.y += dy;',
    '        const along = (c) => { for (const ch of game.childrenOf(c)) { ch.x += dx; ch.y += dy; along(ch); } };',
    '        along(o);',
    '      }',
    '    }',
    '  }',
    '}',
  );
}

export const movingPlatform: BehaviourDef = {
  id: 'movingPlatform',
  icon: '🛗',
  name: 'Moving platform (elevator, lift)',
  group: '🏃 Moving',
  what: 'A platform that moves by itself — across, up and down, round a square or once — resting at the ends and carrying whatever stands on it; can wait for the hero to step on, or for a message.',
  words: 'moving platform elevator lift sliding ledge carry ride stand on back and forth ping pong loop rectangle square once wait end distance speed horizontal vertical start stop message rider',
  help: [
    'It is a solid platform that moves by itself: 🦘 Platformer characters land on it and ride it. You do not need to tick anything else or add 🧱 Platform as well. Jump-through lets them jump up through it from below. For 🦘 Platformer rooms (not 3D).',
    'Direction: ↔ across (right first) or ↕ up and down (up first). Distance (px) from where it is placed; Speed in px a frame; Wait (s) rests at each end. Mode: ping-pong (there and back), loop-rect (round a square of that size) or once.',
    '▶ Starts moving: untick it to keep it still until it hears the start word (blank word: never). 🦶 Begins when the hero stands on it: it waits for the hero (or a platformer character) to step on, then goes. The start / stop words work like a pressure plate’s: send them from a switch.',
    'Whatever rests on its top (bottom within 3 px, overlapping across) rides along; a platformer character carries itself, anything else is moved by it. It sends itself 📨 arrived (at each end), rider on and rider off: add the events with one tap.',
  ],
  settings: [
    { key: 'dir', label: 'Direction', kind: 'choice', default: 'horizontal', options: [['horizontal', '↔ Across (right first)'], ['vertical', '↕ Up and down (up first)']] },
    { key: 'dist', label: 'Distance (px)', kind: 'number', default: 120, min: 1, max: 5000 },
    { key: 'speed', label: 'Speed (px a frame)', kind: 'number', default: 1.5, min: 0.1, max: 100 },
    { key: 'wait', label: 'Waits at the ends (s)', kind: 'number', default: 0.5, min: 0, max: 600 },
    { key: 'mode', label: 'Mode', kind: 'choice', default: 'pingpong', options: MODES },
    { key: 'startMoving', label: 'Starts moving', kind: 'bool', default: true, shown: (s) => !ride(s) },
    { key: 'rideToStart', label: 'Begins when the hero stands on it', kind: 'bool', default: false },
    { key: 'jumpThrough', label: 'Jump-through (jump up through it from below)', kind: 'bool', default: false },
    { key: 'onMessage', label: 'Message that starts it', kind: 'text', default: 'on', blank: 'none' },
    { key: 'offMessage', label: 'Message that stops it', kind: 'text', default: 'off', blank: 'none' },
  ],
  summary: (s) => [
    vertical(s) ? `↕ ${lit(distOf(s))} px` : `↔ ${lit(distOf(s))} px`,
    modeOf(s),
    `${lit(speedOf(s))} px/frame`,
    waitOf(s) ? `waits ${lit(waitOf(s))} s` : '',
    ride(s) ? '🦶 starts when stood on' : startsMoving(s) ? '' : '⏸ waits for a message',
  ].filter(Boolean).join(' · '),
  warn: (s) => (!ride(s) && !startsMoving(s) && !onOf(s) ? 'It does not start by itself and has no start word: it will never move.' : onOf(s) && onOf(s) === offOf(s) ? 'The start and stop words are the same: the stop word wins.' : null),
  events: (s) => {
    const out = [
      event('create', [code(createCode(s))]),
      event('stepBegin', [code(stepCode(s))]),
    ];
    if (onOf(s)) out.push(event('message', [code(lines(
      `// 🛗 "${onOf(s)}": start moving (a "once" platform that has arrived stays)`,
      'if (self.vars._mp && !self.vars._mp.done) self.vars._mp.moving = true;',
    ))], onOf(s)));
    if (offOf(s)) out.push(event('message', [code(lines(
      `// 🛗 "${offOf(s)}": stop where it is (it goes on when it hears ${q(onOf(s) || 'the start word')})`,
      'if (self.vars._mp) self.vars._mp.moving = false;',
    ))], offOf(s)));
    return out;
  },
  optional: [
    { key: 'arrived', icon: '🏁', label: 'When it arrives', help: 'At an end (or a corner).', make: () => messageEvent('arrived', '🛗 Moving platform sends "arrived" to this copy at each end.\nYour blocks go under this line.') },
    { key: 'riderOn', icon: '🦶', label: 'When someone steps on', help: 'The first rider.', make: () => messageEvent('rider on', '🛗 Moving platform sends "rider on" to this copy when something first rests on it.\nYour blocks go under this line.') },
    { key: 'riderOff', icon: '👣', label: 'When the last rider leaves', help: 'Nobody on it now.', make: () => messageEvent('rider off', '🛗 Moving platform sends "rider off" to this copy when the last rider leaves.\nYour blocks go under this line.') },
  ],
};
