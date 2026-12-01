// behaviours/vehicle.ts
// ------------------------------------------------------------
// 🚗 VEHICLE STEERING: the player drives it -- a 🚗 car (gas, brakes, backing up; it turns only while it moves,
// sharper when slower; it grips, or slides in fast corners: drifts) or a 🛡 tank (it turns on the spot).
//
// The controls: the left joystick (the on-screen one shows by itself: the code reads game.stick('left')) -- a car
// steers toward where it's pushed and drives, a tank drives with up / down and turns with left / right (the
// "joystick" setting picks either way for either); the arrow keys and WASD always drive as keys do: up drives, down
// brakes then backs up, left / right turn. With the camera turned with it (🧭 Node up) the joystick drives as the
// keys do (pushing where to go would chase its own tail).
//
// The events it makes (all of them Custom code, each one explained):
//   🔁 Every frame                       the player's gas and steering → turning → speed ahead (gas, brakes, rolling)
//                                        and sideways (grip) → moving a way at a time against walls (a bump bounces
//                                        it back and loses speed) → 📨 its moments
//   🌇 Every frame, last                 kept inside the room, whatever moved it (only when it's kept inside)
//   🎮 When the player stops controlling me   a copy that stands idle then stops where it is (playable nodes only)
//
// HOW IT MOVES: it points where its picture points (self.angle), and goes by its own speed (self.hspeed /
// self.vspeed), set each frame to the move it can make -- the game moves it once its events have run. A speed
// something else gives it (a boost, a knockback) is carried on from.
// What it keeps about a copy: self.vars._drive (its speed as it was going, what it set, moving, drifting, at a wall,
// how hard it last hit one). It tells the copy 📨 "starts moving", "stops moving", "hit a wall".
//
// With ✋ Draggable on the same node: while it's held (self.dragging) it doesn't drive; nor while it rides on
// something, follows a path or sits on a board. The order behaviours are added in never matters.
// ------------------------------------------------------------
import type { BehaviourDef, BehaviourHost, Settings } from './types';
import { bool, code, event, indent, lines, lit, messageEvent, num } from './make';
import { GO, HELD, ROOM_EDGES, SWEEP, canBeCode, canBump, hasWalls, hasWhile, idleCode, insideCode, movesByStickItself, rate, wallNames, whileEvent } from './topDown';

const isTank = (s: Settings) => s.mode === 'tank';
/** How the joystick drives it: 'point' (push where to go) or 'drive' (up / down drive, left / right turn). */
const stickOf = (s: Settings) => (s.stick === 'point' || s.stick === 'drive' ? s.stick : isTank(s) ? 'drive' : 'point');
const speedOf = (s: Settings) => num(s.speed, 5, 0.5, 30);
const accelOf = (s: Settings) => num(s.accel, 1, 0, 5);
const turnOf = (s: Settings) => num(s.turn, 4, 0.5, 20);
const gripOf = (s: Settings) => num(s.grip, 60, 0, 100);
/** It slides sideways in corners (a car with less than all the grip). */
const drifts = (s: Settings) => !isTank(s) && gripOf(s) < 100;
/**
 * What it slides sideways, lost each frame, by its grip: 2 % at 0 % grip to all of it at 100 %, each step of grip the
 * same share more (60 %: 21 % a frame -- in a fast corner it slides on a little). GAME TUNING.
 */
const lossOf = (grip: number) => (grip >= 100 ? 1 : 0.02 * Math.pow(50, grip / 100));

const DRIFTING = 'self.vars._drive && self.vars._drive.drifting';
const KEYS = ['Up', 'Down', 'Left', 'Right', 'W', 'A', 'S', 'D', 'Pad Up', 'Pad Down', 'Pad Left', 'Pad Right'];

/** 🎮 The player's gas (1 on; -1 brakes, then backs up) and steering (1 left, -1 right), as code. */
function controlsCode(s: Settings): string {
  const tank = isTank(s);
  if (stickOf(s) === 'drive') return lines(
    '// 🎮 the player -- the joystick, the arrow keys and WASD alike: up drives (down brakes, then backs up), left / right',
    '// turn it. gas: 1 drives on, -1 brakes, then backs up; steer: 1 turns it left, -1 right',
    'const stick = game.stick(\'left\');',
    'const gas = -stick.y, steer = -stick.x;',
  );
  // (it steers fully until the way pushed is within a frame's turn of it, then just onto it: it never swings past)
  const clamp = (v: string) => `Math.max(-1, Math.min(1, ${v} / ${lit(turnOf(s))}))`;
  return lines(
    '// 🎮 the player. gas: 1 drives on, -1 brakes, then backs up; steer: 1 turns it left, -1 right',
    'let gas = 0, steer = 0;',
    'const stick = game.stick(\'left\');',
    '// ⌨ an arrow key or WASD held (or a controller\'s d-pad): up drives, down brakes and backs up, left / right turn it',
    `const keys = ${JSON.stringify(KEYS).replace(/"/g, '\'').replace(/,/g, ', ')}.some((k) => game.keyHeld(k));`,
    '// 🕹 the joystick: pushed where to go, it steers that way and drives (pushed behind it: it brakes, then backs up) --',
    '// as the keys do with the camera turned with it (🧭 Node up), or a joystick whose up is its front',
    'if (!keys && game.camera.turn !== \'node\' && self.stickFrame(\'left\') !== \'node\') {',
    '  const push = Math.min(1, Math.hypot(stick.x, stick.y));',
    '  if (push > 0) {',
    '    const to = self.stickMove(\'left\');',
    '    const want = game.pointDirection(0, 0, to.x, to.y);',
    '    const off = game.angleDifference(want, heading); // (how far round from where it points: + to its left)',
    '    if (Math.abs(off) <= 135) {',
    tank ? '      gas = push * Math.max(0, Math.cos(off * Math.PI / 180)); // (it drives as it comes round)' : '      gas = push;',
    `      steer = ${clamp('off')}; // (fully, until it's a frame's turn away)`,
    '    } else {',
    tank
      ? '      // (its back turned toward the way pushed)'
      : '      // (its back turned toward the way pushed: backing up, a car turns the other way)',
    '      const rear = game.angleDifference(want + 180, heading);',
    tank ? '      gas = -push * Math.max(0, Math.cos(rear * Math.PI / 180));' : '      gas = -push;',
    `      steer = ${tank ? '' : '-'}${clamp('rear')};`,
    '    }',
    '  }',
    '} else {',
    '  gas = -stick.y;',
    '  steer = -stick.x;',
    '}',
  );
}

function stepCode(s: Settings): string {
  const tank = isTank(s), top = speedOf(s), acc = accelOf(s), turn = turnOf(s);
  const back = top * (tank ? 0.6 : 0.45);
  // (let go: it rolls to a stop from top speed in this long -- a tank stops at once, nearly. GAME TUNING)
  const roll = tank ? 0.25 : 2;
  const walls = hasWalls(s), inside = bool(s.inside), bump = canBump(s), fits = wallNames(s).length > 0;
  const grip = gripOf(s), minHit = top * 0.2;
  const body = lines(
    'const f = Math.max(0.0001, game.dt * 60); // (this frame, in frames at 60 a second: every speed here is px a frame)',
    '// its speed now: what it was given last frame -- unless something else has changed it since (a boost, a',
    '// knockback, your own blocks): then it carries on from that',
    'let vx = d.vx, vy = d.vy;',
    'if (self.hspeed !== d.setH || self.vspeed !== d.setV) {',
    '  vx = self.hspeed;',
    '  vy = self.vspeed;',
    '}',
    '// where it points: its picture\'s angle (0 right, 90 up)',
    'const heading = self.facingAngle;',
    walls && canBeCode(s),
    controlsCode(s),
    tank ? lines(
      `// ↺ it turns on the spot: ${lit(turn)}° a frame at a full push`,
      `let turned = heading + steer * ${lit(turn)} * f;`,
    ) : lines(
      `// ↺ it turns (${lit(turn)}° a frame at a full push) only while it moves: fully from a quarter of top speed, less`,
      '// sharply faster (at top speed 60 % as sharply) -- and the other way while it backs up',
      'const a0 = heading * Math.PI / 180;',
      'const going = vx * Math.cos(a0) - vy * Math.sin(a0); // (its speed ahead; backing up, below 0)',
      `const pace = Math.min(1, Math.abs(going) / ${lit(top)});`,
      `let turned = heading + steer * ${lit(turn)} * Math.min(1, pace / 0.25) * (1 - 0.4 * pace) * Math.sign(going) * f;`,
    ),
    'turned = ((turned % 360) + 360) % 360;',
    'self.angle = turned;',
    fits && lines(
      'if (!canBe(self.x, self.y)) {',
      '  // (it doesn\'t turn into a wall)',
      '  self.angle = heading;',
      '  turned = heading;',
      '}',
    ),
    '// its speed ahead and sideways (to its right), by where it points now',
    'const a = turned * Math.PI / 180, fx = Math.cos(a), fy = -Math.sin(a);',
    'let ahead = vx * fx + vy * fy;',
    'let side = vy * fx - vx * fy;',
    `// ⛽ gas: up to top speed (${lit(top)} px a frame${acc > 0 ? `, in ${lit(acc)} s` : ', at once'}) as hard as it's pushed; against the way it's going`,
    `// it brakes (three times as hard), then backs up (to ${lit(back)} px a frame); let go, it rolls to a stop (from top`,
    `// speed in ${lit(roll)} s)`,
    '{',
    `  const goal = gas > 0 ? ${lit(top)} * gas : ${lit(back)} * gas;`,
    !tank && '  // (sliding sideways, it goes for less ahead: all its speed together is never more than it goes for)',
    tank ? '  const most = goal;' : '  const most = Math.sign(goal) * Math.sqrt(Math.max(0, goal * goal - side * side));',
    '  const toward = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));',
    `  if (gas * ahead < 0) ahead = toward(ahead, 0, (${acc > 0 ? rate(top, acc / 3) : 'Infinity'}) * f);`,
    `  else if (gas !== 0 && Math.abs(ahead) < Math.abs(most)) ahead = toward(ahead, most, (${rate(top, acc)}) * f);`,
    `  else ahead = toward(ahead, most, (${rate(top, roll)}) * f);`,
    '}',
    tank ? lines(
      '// 🛡 a tank never slides sideways',
      'side = 0;',
    ) : grip >= 100 ? lines(
      '// 🛞 grip 100 %: it never slides sideways',
      'side = 0;',
    ) : lines(
      `// 🛞 grip (${lit(grip)} %): of what it slides sideways, ${lit(Math.round(lossOf(grip) * 100))} % is lost a frame -- in a fast corner it slides on: it drifts`,
      `side *= Math.pow(1 - ${lit(lossOf(grip))}, f);`,
    ),
    'vx = fx * ahead - fy * side;',
    'vy = fy * ahead + fx * side;',
    drifts(s) && lines(
      '// 💨 drifting: sliding sideways by more than a seventh of its speed, at a third of top speed or more',
      `d.drifting = Math.abs(side) > Math.hypot(vx, vy) / 7 && Math.hypot(vx, vy) > ${lit(top / 3)};`,
    ),
    '// 🧱 where it gets to this frame',
    'let x = self.x, y = self.y, hitX = false, hitY = false;',
    'const mx = vx * f, my = vy * f;',
    walls ? lines(GO, SWEEP, '}') : lines(
      '// (nothing stops it: it goes where it\'s going)',
      'x += mx;',
      'y += my;',
    ),
    inside && ROOM_EDGES,
    bump && lines(
      `// 💥 into a wall: hard (${lit(minHit)} px a frame or more, a fifth of top speed) it's a bump -- it bounces back a little`,
      '// (a quarter of that speed) and loses some of the rest (30 %); a soft touch just stops it that way',
      'let hit = 0;',
      'if (hitX) {',
      '  hit = Math.abs(vx);',
      `  if (hit >= ${lit(minHit)}) {`,
      '    vx = -vx * 0.25;',
      '    vy *= 0.7;',
      '  } else vx = 0;',
      '}',
      'if (hitY) {',
      '  const h = Math.abs(vy);',
      '  hit = Math.max(hit, h);',
      `  if (h >= ${lit(minHit)}) {`,
      '    vy = -vy * 0.25;',
      '    vx *= 0.7;',
      '  } else vy = 0;',
      '}',
    ),
    '// its speed for this frame: the game moves it by that once this copy\'s events have run (as it moves anything)',
    'self.hspeed = (x - self.x) / f;',
    'self.vspeed = (y - self.y) / f;',
    'd.setH = self.hspeed;',
    'd.setV = self.vspeed;',
    'd.vx = vx;',
    'd.vy = vy;',
    'const moving = Math.hypot(self.hspeed, self.vspeed) > 0.05;',
    bump
      ? '// 📨 it tells this copy when it sets off, when it stops, and when it hits a wall (a bump: self.vars._drive.hit, how hard)'
      : '// 📨 it tells this copy when it sets off and when it stops',
    'const set = moving && !d.moving, stopped = !moving && d.moving;',
    bump && `const bumped = hit >= ${lit(minHit)} && !d.blocked;`,
    'd.moving = moving;',
    bump && 'd.blocked = hitX || hitY;',
    bump && 'if (bumped) d.hit = hit;',
    'if (set) game.send(\'starts moving\', self);',
    'if (stopped) game.send(\'stops moving\', self);',
    bump && 'if (bumped) game.send(\'hit a wall\', self);',
  );
  return lines(
    `// 🚗 Vehicle steering: the player drives it like ${tank ? 'a tank' : 'a car'} -- by the left joystick (it shows by itself), the arrow keys or WASD`,
    '{',
    '  const d = self.vars._drive || (self.vars._drive = { vx: 0, vy: 0, setH: 0, setV: 0, moving: false, drifting: false, blocked: false, hit: 0 });',
    `  if (${HELD}) {`,
    '    // held by a finger (✋ Draggable), riding on something, on a path or on a board: that moves it -- it doesn\'t drive',
    '    d.vx = 0;',
    '    d.vy = 0;',
    '    d.drifting = false;',
    '    if (d.moving) {',
    '      d.moving = false;',
    '      game.send(\'stops moving\', self);',
    '    }',
    '  } else {',
    indent(body, '    '),
    '  }',
    '}',
  );
}

export const vehicle: BehaviourDef = {
  id: 'vehicle',
  icon: '🚗',
  name: 'Vehicle steering',
  group: '🏃 Moving',
  what: 'The player drives it: a car that steers, brakes and drifts, or a tank that turns on the spot.',
  words: 'vehicle car drive driving steer steering race racer racing kart tank truck boat ship hovercraft gas brake reverse drift drifting grip skid turn on the spot joystick arrow keys wasd crash bump wall',
  help: [
    'The player drives it: 🚗 a car — gas, brakes, backing up, turning only while it moves (sharpest at a quarter of its top speed) and sliding in fast corners by its grip — or 🛡 a tank, turning on the spot.',
    'The joystick (the on-screen one shows by itself): a car steers toward where it’s pushed and drives, and pushed behind it brakes, then backs up; a tank drives with up / down and turns with left / right — 🕹 The joystick picks either way for either. With the camera turned with it (🧭 Node up) the joystick drives as the keys do. The arrow keys and WASD: up drives, down brakes then backs up, left / right turn.',
    'It points where it drives: its picture turns (a sprite sheet with directions shows that way; a 3D model faces it).',
    'At solid tiles, the nodes you name and the room’s edge it bumps: it bounces back a little and loses speed (a soft touch just stops it). It stops at tiles by its box as made, not turned: a vehicle about as long as it’s wide fits best. In a 3D room, tick 🧱 Stops at solid tiles on the node too.',
    'It sends this copy 📨 hit a wall (self.vars._drive.hit: how hard), starts moving and stops moving; “While it drifts” runs every frame it slides — a 👣 Trail there leaves skid marks. self.speed is how fast it goes.',
    'Works with ✋ Draggable on the same node: while it’s held it doesn’t drive. A 🎮 playable node drives only while the player controls it.',
  ],
  settings: [
    { key: 'mode', label: 'It drives like', kind: 'choice', default: 'car', options: [['car', '🚗 a car: turns only while it moves, grips or drifts'], ['tank', '🛡 a tank: turns on the spot']] },
    {
      key: 'stick', label: 'The joystick', kind: 'choice', default: 'auto',
      options: [['auto', '🪄 as it drives (a car: push where to go · a tank: up / down drive, left / right turn)'], ['point', '🧭 push where to go: it turns that way and drives'], ['drive', '🕹 up / down drive, left / right turn (as the keys do)']],
      hint: 'The arrow keys and WASD: up drives, down brakes then backs up, left / right turn. With the camera turned with it (🧭 Node up), the joystick drives as the keys do.',
    },
    { key: 'speed', label: 'Top speed (px a frame)', kind: 'number', default: 5, min: 0.5, max: 30, hint: '60 frames a second: 5 is 300 px a second (a tank: 2 or 3). Backing up: under half of it.' },
    { key: 'accel', label: 'Gets to top speed in (s)', kind: 'number', default: 1, min: 0, max: 5, hint: '0: at once. It brakes three times as fast.' },
    { key: 'turn', label: 'Turning (° a frame)', kind: 'number', default: 4, min: 0.5, max: 20, hint: 'At a full push. A car turns sharpest at a quarter of its top speed, and not at all standing still.' },
    { key: 'grip', label: 'Grip (%)', kind: 'number', default: 60, min: 0, max: 100, shown: (s) => !isTank(s), hint: '100: it never slides · 60: it drifts in fast corners · 20: it slides like on ice.' },
    { key: 'solid', label: 'Stops at solid tiles (a bump)', kind: 'bool', default: true },
    { key: 'walls', label: 'Can’t drive through', kind: 'object', default: '', blank: 'nothing' },
    { key: 'inside', label: 'Kept inside the room', kind: 'bool', default: true },
  ],
  summary: (s) => [
    isTank(s) ? 'a tank' : 'a car',
    `speed ${lit(speedOf(s))}`,
    drifts(s) ? (gripOf(s) <= 30 ? 'slides a lot' : 'drifts') : '',
    s.stick === 'point' && isTank(s) ? 'push where to go' : s.stick === 'drive' && !isTank(s) ? 'stick drives as the keys' : '',
    !hasWalls(s) ? 'drives through everything' : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    (obj as BehaviourHost).behaviours?.some((u) => u.id === 'topDown' && !u.off) ? '🏃 Top-down movement is on it too: both move it by the joystick. Keep one of them.'
      : movesByStickItself(obj) ? 'Its own events move it by the joystick too: switch those off, or it’s moved twice.'
        : obj.solidTiles && !bool(s.solid) ? '🧱 Its node stops at solid tiles itself (its 🧱 setting), so it stops at them anyway.'
          : null,
  events: (s, obj) => [
    event('step', [code(stepCode(s))]),
    ...(bool(s.inside) ? [event('stepEnd', [code(insideCode('🚗 Vehicle steering'))])] : []),
    ...(obj.playable ? [event('lostControl', [code(idleCode('🚗 Vehicle steering', '_drive'))])] : []),
  ],
  optional: [
    {
      key: 'wall', icon: '💥', label: 'When it hits a wall', shown: canBump,
      help: 'It bumped into a solid tile, a node it can’t drive through or the room’s edge, at a fifth of its top speed or harder: a crash, a shake, a dent (self.vars._drive.hit: how hard, px a frame).',
      make: () => messageEvent('hit a wall', '🚗 Vehicle steering sends "hit a wall" to this copy when it bumps into a wall\n(self.vars._drive.hit: how hard, px a frame). Your blocks go under this line.'),
    },
    {
      key: 'drift', icon: '💨', label: 'While it drifts (every frame)', shown: drifts,
      help: 'Every frame it slides sideways in a corner: skid marks (a 👣 Trail block), smoke, a screech.',
      make: () => whileEvent(DRIFTING, '🚗 Vehicle steering: it\'s drifting (self.vars._drive.drifting). Your blocks go under this line.'),
      has: (obj) => hasWhile(obj, DRIFTING),
    },
    { key: 'starts', icon: '🚦', label: 'When it starts moving', help: 'It sets off: an engine sound, a puff of exhaust.', make: () => messageEvent('starts moving', '🚗 Vehicle steering sends "starts moving" to this copy the moment it sets off.\nYour blocks go under this line.') },
    { key: 'stops', icon: '🅿️', label: 'When it stops', help: 'It came to a stop.', make: () => messageEvent('stops moving', '🚗 Vehicle steering sends "stops moving" to this copy when it comes to a stop.\nYour blocks go under this line.') },
  ],
};
