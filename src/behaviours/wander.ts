// behaviours/wander.ts
// ------------------------------------------------------------
// 🚶 WANDER: it walks about by itself -- to a random place near where it started (or anywhere in the room), rests a
// while there, then off again.
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created                  what it keeps, and a first rest of its own (so a crowd doesn't set off as one)
//   🔁 Every frame                   resting, or walking to the place it picked -- a place it can be, by a straight way
//                                    that's clear -- facing its way
//   🌇 Every frame, last             put down after a drag: its home is there; moved by none of them now: it stops
//   🚪 When a room starts            carried into a new room: its home is where it is now
//
// 🧠 THE THINKING BEHAVIOURS TOGETHER (this file also writes the code they share: flock.ts, pathfinding.ts and
// followAttack.ts take it from here). Each frame ONE of them moves a copy: the first of 🎯 Follow & attack,
// 🧭 Pathfinding, 🐟 Flock and 🚶 Wander that wants to. Each says whether it wants to at the END of a frame
// (self.vars._ai.want), once all of them have run, and they all go by that in the next one -- so which one moves it
// never depends on the order they were added in, and turning one into events changes nothing. They move it by setting
// its speed (hspeed, vspeed) to the step it takes this frame, so the game moves it: its own events, 🐟 a flock's lining
// up and a 3D model's walk all see it moving. One that stops moving it sets its speed back to 0. None of them moves it
// while it's dragged (✋ Draggable) or on a 🔲 board, nor (but 🧭 Pathfinding told where to go) the copy the player
// controls (🎮).
//
// What it keeps about a copy: self.vars._wander (where it's walking to, how long it rests), and with the others
// self.vars._ai (its home -- where it was made, or put down after a drag -- and which of them wants to move it).
// It tells the copy 📨 "sets off" and "rests".
// ------------------------------------------------------------
import type { BehaviourDef, BehaviourHost, Settings } from './types';
import type { ObjectDef } from '../types';
import { bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

// ============================================================
// 🧠 What every thinking behaviour shares
// ============================================================

/** The thinking behaviours, the first that wants to moving it: 🎯 Follow & attack, 🧭 Pathfinding, 🐟 Flock, 🚶 Wander. */
export type Thinker = 'chase' | 'path' | 'flock' | 'wander';
const ORDER: Thinker[] = ['chase', 'path', 'flock', 'wander'];

/** (code) What its thinking behaviours share, made if it isn't there yet: `ai`. */
export const AI_STATE = 'const ai = self.vars._ai || (self.vars._ai = { home: { x: self.cx, y: self.cy }, want: {} });';

/** (code) One of its thinking behaviours before `me` in the list wants to move it (said at the end of the last frame). */
export function aboveCode(me: Thinker): string {
  const above = ORDER.slice(0, ORDER.indexOf(me));
  return above.length ? above.map((t) => `ai.want.${t}`).join(' || ') : 'false';
}

/** (code, at the end of a frame) Put down after a drag: its home is where it was put down -- any of them may see to it. */
export const HOME_AFTER_DRAG = lines(
  '// put down after a drag: its home is where it was put down',
  'if (self.dragging) ai.held = true;',
  'else if (ai.held) { ai.held = false; ai.home = { x: self.cx, y: self.cy }; }',
);

/** (code, in a step that moves it) This frame, one of its thinking behaviours moves it. */
export const DROVE = 'ai.drove = game.time;';
/**
 * (code, at the end of a frame) None of its thinking behaviours moved it this frame, after one did the frame before (the
 * player took it over, the one moving it can't now): it stops -- no drifting on at its last speed. Any of them may see to
 * it: the first one does, and the others find nothing to do.
 */
export const STOPS = lines(
  '// none of its thinking behaviours moved it this frame, after one did the last: it stops (no drifting on)',
  'if (ai.drove !== game.time && ai.moved) { self.hspeed = 0; self.vspeed = 0; }',
  'ai.moved = ai.drove === game.time;',
);

/** (code, as a room starts) Carried in from another room: its home is where it is now, and it doesn't drift on. */
export const ROOM_START = lines(
  '// its home is where it is now; carried in on the move, it stops (the room put it here)',
  'ai.home = { x: self.cx, y: self.cy };',
  'if (ai.moved) { self.hspeed = 0; self.vspeed = 0; ai.moved = false; }',
);

/** Words of yours put in a comment of its code, on one line whatever they hold. */
export const say = (words: string) => words.replace(/[\r\n\u2028\u2029]+/g, ' ');
/** "Rock, Tower" → "a Rock or a Tower". */
export const anyOf = (names: string) => say(names.split(',').map((n) => n.trim()).filter(Boolean).map((n) => `a ${n}`).join(' or '));

/**
 * (code) `tile` (the room's tile size) and blocked(left, top): would it be on something it keeps off, with its top
 * left there -- a solid tile, a node named, or (`room`) out of the room?
 */
export function keepOffCode(o: { solid: boolean; avoid?: string; room?: boolean }): string {
  const what = [o.solid && 'on a solid tile', o.avoid && `touching ${anyOf(o.avoid)}`, o.room && 'out of the room'].filter(Boolean).join(', or ');
  return lines(
    'const tile = (game.roomTiles && game.roomTiles.size) || 40;',
    what ? `// blocked(left, top): would it be ${what}, with its top left there?` : '// blocked(left, top): it keeps off nothing',
    'const blocked = (left, top) => {',
    o.room && '  if (left < 0 || top < 0 || left + self.w > game.width || top + self.h > game.height) return true;',
    o.solid && indent(lines(
      'if (game.roomTiles) {',
      '  // (every tile it would be on)',
      '  for (let r = Math.floor(top / tile); r <= Math.floor((top + self.h - 0.01) / tile); r++)',
      '    for (let c = Math.floor(left / tile); c <= Math.floor((left + self.w - 0.01) / tile); c++)',
      '      if (game.solidAt((c + 0.5) * tile, (r + 0.5) * tile)) return true;',
      '}',
    )),
    o.avoid && `  if (place_meeting(left, top, ${q(o.avoid)})) return true;`,
    '  return false;',
    '};',
  );
}

/** (code, after keepOffCode) moveBy(dx, dy): its step this frame, sliding along what it keeps off. */
export const MOVE_BY = lines(
  '// moveBy(dx, dy): its step this frame -- in small steps (never through a thin wall), sliding along what it keeps off',
  '// (from a place it can\'t be, it moves freely, to get out). Its speed is set so the game moves it that far; how far.',
  'const moveBy = (dx, dy) => {',
  '  let x = self.x, y = self.y;',
  '  const len = Math.hypot(dx, dy);',
  '  if (len > 0.0001) {',
  '    const free = !blocked(x, y);',
  '    const n = Math.max(1, Math.ceil(len / Math.max(1, Math.min(tile, self.w, self.h) * 0.45)));',
  '    const sx = dx / n, sy = dy / n;',
  '    for (let i = 0; i < n; i++) {',
  '      if (!free || !blocked(x + sx, y + sy)) { x += sx; y += sy; }',
  '      else if (sx && !blocked(x + sx, y)) x += sx;',
  '      else if (sy && !blocked(x, y + sy)) y += sy;',
  '      else break;',
  '    }',
  '  }',
  '  const f = game.dt * 60;',
  '  self.hspeed = f > 0 ? (x - self.x) / f : 0;',
  '  self.vspeed = f > 0 ? (y - self.y) / f : 0;',
  '  return Math.hypot(x - self.x, y - self.y);',
  '};',
);

/** (code, after keepOffCode) clear(x0, y0, x1, y1): could its middle go straight from one place to the other? */
export const CLEAR = lines(
  '// clear(x0, y0, x1, y1): could its middle go straight from one place to the other, nothing it keeps off in the way?',
  'const clear = (x0, y0, x1, y1) => {',
  '  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / Math.max(2, Math.min(tile, self.w, self.h) / 2)));',
  '  for (let i = 1; i <= n; i++)',
  '    if (blocked(x0 + (x1 - x0) * i / n - self.w / 2, y0 + (y1 - y0) * i / n - self.h / 2)) return false;',
  '  return true;',
  '};',
);

/** How it faces the way it goes: turned, mirrored, or as it is. */
export const FACE_OPTIONS: [string, string][] = [
  ['turn', '🔄 it turns to face where it goes'],
  ['mirror', '↔️ it’s mirrored left and right (never turned)'],
  ['none', '🚫 it stays as it is'],
];
/** The "Faces its way" setting, the same in every thinking behaviour. */
export const FACE_SETTING = {
  key: 'face', label: 'Faces its way', kind: 'choice' as const, default: 'turn', options: FACE_OPTIONS,
  hint: 'Turned: art drawn facing left or right is mirrored rather than turned upside down. A live 3D model faces its way by itself.',
};

/** (code) face(way): it faces a way (degrees: 0 right, 90 up), as it's set to. */
export function faceCode(mode: unknown): string {
  if (mode === 'none') return lines('// face(way): it stays as it is', 'const face = (way) => {};');
  if (mode === 'mirror') return lines(
    '// face(way): mirrored to look left or right, the way it goes (never turned; a live 3D model faces its way by itself)',
    'const face = (way) => {',
    '  const across = Math.cos(way * Math.PI / 180);',
    '  if (!self.isModel && Math.abs(across) > 0.2) {',
    '    const art = self.obj.sprite.shape === \'sheet\' ? 0 : (self.facing ?? self.obj.sprite.facing ?? 0);',
    '    self.flipX = (across < 0) !== (Math.cos(art * Math.PI / 180) < 0);',
    '  }',
    '};',
  );
  return lines(
    '// face(way): turned to face the way it goes, at most 12° a frame -- art drawn facing left or right is mirrored',
    '// rather than turned upside down (a sheet of directions shows the row for its way)',
    'const face = (way) => {',
    '  self.turnToward(way, 12);',
    '  const sheet = self.obj.sprite.shape === \'sheet\';',
    '  const art = sheet ? 0 : (self.facing ?? self.obj.sprite.facing ?? 0);',
    '  if (!self.isModel && !(sheet && (self.obj.sprite.sheet?.directions ?? 1) > 1) && Math.abs(Math.cos(art * Math.PI / 180)) > 0.5)',
    '    self.flipY = Math.cos((self.angle - art) * Math.PI / 180) < -0.01;',
    '};',
  );
}

/** Whether a node has another behaviour on (not switched off). */
export const hasOn = (obj: ObjectDef, id: string) => !!(obj as BehaviourHost).behaviours?.some((u) => u.id === id && !u.off);
/** Another behaviour's setting on a node (its default when it's left out). */
export const settingOn = (obj: ObjectDef, id: string, key: string, fallback: unknown) => {
  const use = (obj as BehaviourHost).behaviours?.find((u) => u.id === id && !u.off);
  const v = use?.settings?.[key];
  return v === undefined ? fallback : v;
};

/** ⚠️ What moves it instead, while a thinking behaviour before `me` wants to (null: nothing does all the time). */
export function overriddenBy(me: Thinker, obj: ObjectDef): string | null {
  if (me === 'wander' && hasOn(obj, 'flock')) return '🐟 Flock moves it (a flock drifts about by itself): Wander waits while it’s on.';
  if ((me === 'wander' || me === 'flock') && hasOn(obj, 'pathfinding') && settingOn(obj, 'pathfinding', 'to', 'node') === 'node')
    return `🧭 Pathfinding goes to the nearest ${text(settingOn(obj, 'pathfinding', 'target', '') as string) || 'player'} whenever there’s one: ${me === 'wander' ? 'Wander' : 'Flock'} waits until there’s none.`;
  return null;
}

// ============================================================
// 🚶 Wander itself
// ============================================================
const speedOf = (s: Settings) => num(s.speed, 1.5, 0.1, 30);
const radiusOf = (s: Settings) => num(s.radius, 150, 10, 5000);
const pauseOf = (s: Settings) => num(s.pause, 1.5, 0, 60);
/** (code) Its own state, made if it isn't there yet: `w`. */
const W_STATE = 'const w = self.vars._wander || (self.vars._wander = { to: null, wait: 0, stuck: 0, left: 0, drove: false });';

function createCode(s: Settings): string {
  return lines(
    '// 🚶 Wander: what it keeps -- where it walks to (nowhere yet), and its first rest: a random part of one, so a',
    '// crowd of them doesn\'t set off as one',
    '{',
    indent(AI_STATE),
    `  self.vars._wander = { to: null, wait: Math.random() * ${lit(pauseOf(s))}, stuck: 0, left: 0, drove: false };`,
    '}',
  );
}

/** (code) to: a place to walk to (null: none just now). */
function pickCode(s: Settings): string {
  const room = s.area === 'room';
  const r = radiusOf(s);
  const least = room ? 40 : Math.min(40, r * 0.3);
  return lines(
    room
      ? '// a place anywhere in the room (all of it inside the room)'
      : `// a place within ${lit(r)} px of its home -- or, after 14 tries (a wall between it and home?), of where it is`,
    `// -- a walk worth taking (${lit(least)} px or more), to a place it can be, by a straight way that's clear`,
    'let to = null;',
    'for (let i = 0; i < 20 && !to; i++) {',
    room ? indent(lines(
      'const x = self.w / 2 + Math.random() * Math.max(0, game.width - self.w);',
      'const y = self.h / 2 + Math.random() * Math.max(0, game.height - self.h);',
    )) : indent(lines(
      'const from = i < 14 ? ai.home : { x: self.cx, y: self.cy };',
      `const a = Math.random() * Math.PI * 2, r = ${lit(r)} * Math.sqrt(Math.random());`,
      'const x = Math.max(self.w / 2, Math.min(game.width - self.w / 2, from.x + Math.cos(a) * r));',
      'const y = Math.max(self.h / 2, Math.min(game.height - self.h / 2, from.y + Math.sin(a) * r));',
    )),
    `  if (Math.hypot(x - self.cx, y - self.cy) >= ${lit(least)} && !blocked(x - self.w / 2, y - self.h / 2) && clear(self.cx, self.cy, x, y)) to = { x, y };`,
    '}',
  );
}

function stepCode(s: Settings): string {
  const speed = lit(speedOf(s));
  return lines(
    `// 🚶 Wander: resting, or walking (${lit(speedOf(s))} px a frame) to a place it picked`,
    '{',
    indent(AI_STATE),
    indent(W_STATE),
    `  if (${aboveCode('wander')} || self.dragging || self.onGrid || self.isControlled) {`,
    '    // another of its thinking behaviours moves it now (or a finger, a 🔲 board it\'s on, or the player): it waits --',
    '    // and once it\'s free again, rests a moment and picks a new place',
    '    w.drove = false;',
    '    if (w.to) { w.to = null; w.wait = 0.5; }',
    '  } else {',
    '    w.drove = true;',
    `    ${DROVE}`,
    indent(keepOffCode({ solid: bool(s.solid), avoid: text(s.avoid), room: true }), '    '),
    indent(MOVE_BY, '    '),
    indent(CLEAR, '    '),
    indent(faceCode(s.face), '    '),
    '    if (!w.to) {',
    '      // resting: it stands still till its rest is over, then picks a place to walk to',
    '      moveBy(0, 0);',
    '      w.wait -= game.dt;',
    '      if (w.wait <= 0) {',
    indent(pickCode(s), '        '),
    '        if (to) {',
    `          // (it gives up on a walk that takes twice as long as it should, and a second more)`,
    `          w.to = to; w.stuck = 0; w.left = 1 + 2 * Math.hypot(to.x - self.cx, to.y - self.cy) / (${speed} * 60);`,
    '          game.send(\'sets off\', self);',
    '        } else w.wait = 0.5; // (nowhere it can go just now: it looks again in a moment)',
    '      }',
    '    } else {',
    '      // walking: a step toward the place (the last one lands right on it)',
    '      const dx = w.to.x - self.cx, dy = w.to.y - self.cy, d = Math.hypot(dx, dy);',
    `      const most = Math.min(d, ${speed} * game.dt * 60);`,
    '      const went = d > 0.01 ? moveBy(dx / d * most, dy / d * most) : moveBy(0, 0);',
    '      if (went > 0.01) face(game.pointDirection(0, 0, self.hspeed, self.vspeed));',
    '      // there -- or held up by something in the way, or walking far too long: it rests, then picks another place',
    '      w.stuck = went < most * 0.3 ? w.stuck + game.dt : 0;',
    '      w.left -= game.dt;',
    '      if (d - went <= 0.5 || w.stuck > 0.4 || w.left <= 0) {',
    '        w.to = null;',
    `        w.wait = ${lit(pauseOf(s))} * (0.5 + Math.random());`,
    '        game.send(\'rests\', self);',
    '      }',
    '    }',
    '  }',
    '}',
  );
}

const stepEndCode = lines(
  '// 🚶 Wander: at the end of the frame',
  '{',
  indent(AI_STATE),
  indent(HOME_AFTER_DRAG),
  indent(STOPS),
  '}',
);

const roomStartCode = lines(
  '// 🚶 Wander: a room starts (it may have been carried in from another one)',
  '{',
  indent(AI_STATE),
  indent(ROOM_START),
  '  if (self.vars._wander) self.vars._wander.to = null;',
  '}',
);

export const wander: BehaviourDef = {
  id: 'wander',
  icon: '🚶',
  name: 'Wander',
  group: '🧠 Thinking (AI)',
  what: 'It walks about by itself: to random places near where it started (or anywhere in the room), resting between.',
  words: 'wander walk about roam random patrol idle stroll ai npc critter animal pet sheep villager move by itself rest pause',
  help: [
    'It walks about by itself: it picks a random place — within a distance of its home (where it was made, or put down after a drag), or anywhere in the room — walks there in a straight line, rests a while, then picks another.',
    'It only picks places it can be, by a way it can see is clear: it keeps off solid tiles (if you like) and the nodes you name, and stays inside the room. Held up anyway (something moved into its way), it rests and picks another place.',
    'Rests are a random time round the one you give (0: it never stops). It faces its way: turned (art drawn facing left or right is mirrored, so it’s never upside down), or mirrored left and right only.',
    'It sends this copy 📨 sets off and rests: add those events with one tap (play a walk animation, a sound).',
    'With 🎯 Follow & attack it wanders until it spots something, and wanders again once it’s lost it. 🧭 Pathfinding and 🐟 Flock come before it too: it walks only while they don’t want to move it. It stops while it’s dragged (✋ Draggable) and while the player controls it (🎮).',
  ],
  settings: [
    { key: 'area', label: 'Walks', kind: 'choice', default: 'home', options: [['home', '🏠 near its home (where it started)'], ['room', '🗺️ anywhere in the room']] },
    { key: 'radius', label: 'At most this far from home (px)', kind: 'number', default: 150, min: 10, max: 5000, shown: (s) => s.area !== 'room', hint: 'Its home: where it was made, or put down after a drag.' },
    { key: 'speed', label: 'Speed (px a frame)', kind: 'number', default: 1.5, min: 0.1, max: 30 },
    { key: 'pause', label: 'Rests between walks (s)', kind: 'number', default: 1.5, min: 0, max: 60, hint: 'Each rest is a random time round this. 0: it never stops.' },
    { key: 'solid', label: 'Keeps off solid tiles', kind: 'bool', default: true },
    { key: 'avoid', label: 'Keeps off', kind: 'object', default: '', blank: 'nothing' },
    FACE_SETTING,
  ],
  summary: (s) => [
    s.area === 'room' ? 'anywhere in the room' : `within ${lit(radiusOf(s))} px of home`,
    `speed ${lit(speedOf(s))}`,
    pauseOf(s) > 0 ? `rests ~${lit(pauseOf(s))} s` : 'never rests',
  ].join(' · '),
  warn: (_s, obj) =>
    obj.grid ? '🔲 It’s a board: wandering moves the whole board, pieces and all.'
      : obj.gui ? '📌 It stays on the screen: it wanders on the screen, wherever the camera is.'
        : overriddenBy('wander', obj),
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(stepEndCode)]),
    event('roomStart', [code(roomStartCode)]),
  ],
  optional: [
    { key: 'setsOff', icon: '🚶', label: 'When it sets off', help: 'It starts a walk: play a walk animation, a footstep.', make: () => messageEvent('sets off', '🚶 Wander sends "sets off" to this copy as it starts walking to a place it picked.\nYour blocks go under this line.') },
    { key: 'rests', icon: '🧍', label: 'When it stops to rest', help: 'It got there (or something was in its way): an idle animation, look round.', make: () => messageEvent('rests', '🚶 Wander sends "rests" to this copy when it stops to rest (it got there, or something was in its way).\nYour blocks go under this line.') },
  ],
};

