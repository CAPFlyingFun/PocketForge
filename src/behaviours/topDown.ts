// behaviours/topDown.ts
// ------------------------------------------------------------
// 🏃 TOP-DOWN MOVEMENT: the player walks it round a top-down game -- by the left joystick (the on-screen one shows
// by itself: the code reads game.stick('left')), the arrow keys or WASD, or a controller's stick.
//
// The events it makes (all of them Custom code, each one explained):
//   🔁 Every frame                       the player's push → the speed it goes for → speeding up / slowing down →
//                                        facing → moving a way at a time against walls (sliding along them,
//                                        slipping round corners) → its walk / idle animation → 📨 its moments
//   🌇 Every frame, last                 kept inside the room, whatever moved it (only when it's kept inside)
//   🎮 When the player stops controlling me   a copy that stands idle then stops where it is (playable nodes only)
//
// HOW IT MOVES: by its own speed (self.hspeed / self.vspeed, GameMaker's), which it sets each frame to the move it
// can make -- the game moves it once its events have run, as it moves anything with a speed. So self.speed and
// self.direction say how it walks, and a speed something else gives it (a knockback, a dash) is carried on from.
// What it keeps about a copy: self.vars._walk (its speed as it was going, what it set, moving, at a wall).
// It tells the copy what happens by 📨 messages: "starts moving", "stops moving", "hit a wall".
//
// With ✋ Draggable on the same node: while it's held (self.dragging) it doesn't walk; nor while it rides on
// something, follows a path or sits on a board. The order behaviours are added in never matters: the walking is
// skipped while it's held, and the room's edge is kept at the end of the frame.
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef } from '../types';
import type { BehaviourDef, BehaviourHost, Settings } from './types';
import { block, bool, code, event, indent, lines, lit, messageEvent, num, q, text } from './make';

/** 0 any way, 8 or 4 ways. */
const waysOf = (s: Settings) => (s.ways === '4' ? 4 : s.ways === '8' ? 8 : 0);
const speedOf = (s: Settings) => num(s.speed, 4, 0.5, 30);
const accelOf = (s: Settings) => num(s.accel, 0.1, 0, 3);
const decelOf = (s: Settings) => num(s.decel, 0.1, 0, 5);
const turnOf = (s: Settings) => num(s.turn, 15, 0, 180);
const faceOf = (s: Settings) => (['turn', 'mirror', 'none'].includes(String(s.face)) ? String(s.face) : 'auto');
/** The nodes it can't go through ("Rock, Tower" → ['Rock', 'Tower']). */
export const wallNames = (s: Settings) => text(s.walls).split(',').map((n) => n.trim()).filter(Boolean);
/** "Rock, Tower" → "a Rock or a Tower". */
const anyOf = (names: string[]) => names.map((n) => `a ${n}`).join(' or ');
/** Something stops it: solid tiles, nodes named (the room's edge is kept separately). */
export const hasWalls = (s: Settings) => bool(s.solid) || wallNames(s).length > 0;
/** It can run into something: a wall, or the room's edge. */
export const canBump = (s: Settings) => hasWalls(s) || bool(s.inside);
/** A rate in code: top speed over so many seconds (px a frame faster or slower, each frame); 0 s: at once. */
export const rate = (top: number, secs: number) => (secs > 0 ? `${lit(top)} / (${lit(secs)} * 60)` : 'Infinity');

/** The blocks that move a node by the left joystick (its own events moving it too would move it twice). */
const STICK_BLOCKS = ['joystick', 'joySpeed', 'walkJoystick', 'thrustJoystick', 'steerJoystick', 'tankDrive'];
/** Its own events move it by the left joystick too. */
export function movesByStickItself(obj: ObjectDef): boolean {
  return obj.events.some((e) => !e.off && e.actions.some((a: Action) => !a.off && STICK_BLOCKS.includes(a.block) && a.args.stick !== 'right'));
}

/** 🧱 canBe(x, y): where it can't be, as code (on a solid tile, touching a node it can't go through). */
export function canBeCode(s: Settings): string {
  const solid = bool(s.solid), names = wallNames(s);
  const what = [solid && 'on a solid tile', names.length && `touching ${anyOf(names)}`].filter(Boolean).join(', or ');
  return lines(
    `// 🧱 where it can't be: ${what}${names.length ? ' (by its collision mask, as "When touching" sees it)' : ''}`,
    'const canBe = (x, y) => {',
    solid && indent(lines(
      '// (a solid tile under its box? -- in a 3D room its node\'s own 🧱 Stops at solid tiles does it: up steps and ramps)',
      'if (game.roomTiles && !game.is3d) {',
      '  const s = game.roomTiles.size || 40;',
      '  for (let r = Math.floor(y / s); r <= Math.floor((y + self.h - 0.001) / s); r++)',
      '    for (let c = Math.floor(x / s); c <= Math.floor((x + self.w - 0.001) / s); c++)',
      '      if (game.solidAt((c + 0.5) * s, (r + 0.5) * s)) return false;',
      '}',
    )),
    names.length > 0 && `  if (place_meeting(x, y, ${q(names.join(', '))})) return false;`,
    '  return true;',
    '};',
  );
}

/**
 * 🧱 Moving by (mx, my) this frame a way at a time, against what it can't be in (canBe and go known; x, y, hitX,
 * hitY set): it slides along a wall it meets at a slant, and never jumps through a thin one. It leaves the else
 * open (the caller closes it).
 */
export const SWEEP = lines(
  'if (!canBe(x, y)) {',
  '  // (in something already -- it was put there, or something it can\'t go through moved into it: it moves freely,',
  '  // to get out)',
  '  x += mx;',
  '  y += my;',
  '} else {',
  '  // it moves a way at a time -- across, then up and down -- in steps no longer than a quarter of its size: meeting',
  '  // a wall at a slant it slides along it, and it never jumps through a thin one',
  '  const n = Math.max(1, Math.ceil(Math.max(Math.abs(mx), Math.abs(my)) / Math.max(1, Math.min(self.w, self.h) / 4)));',
  '  for (let i = 0; i < n; i++) {',
  '    if (mx && !hitX) hitX = go(mx / n, 0);',
  '    if (my && !hitY) hitY = go(0, my / n);',
  '  }',
);
/** (along a step as far as it can go; true: something stopped it) */
export const GO = lines(
  '// (along a step as far as it can go -- halved six times to find where it\'s stopped, to a 64th of the step);',
  '// true: something stopped it',
  'const go = (sx, sy) => {',
  '  if (canBe(x + sx, y + sy)) {',
  '    x += sx;',
  '    y += sy;',
  '    return false;',
  '  }',
  '  let lo = 0, hi = 1;',
  '  for (let k = 0; k < 6; k++) {',
  '    const m = (lo + hi) / 2;',
  '    if (canBe(x + sx * m, y + sy * m)) lo = m;',
  '    else hi = m;',
  '  }',
  '  x += sx * lo;',
  '  y += sy * lo;',
  '  return true;',
  '};',
);
/** 🔲 The room's edges stop it as a wall does (mx, my its move this frame). */
export const ROOM_EDGES = lines(
  '// 🔲 kept inside the room: its edges stop it, as a wall does (going out at them; put partly out, it comes in)',
  'if (x < 0 || x > game.width - self.w) {',
  '  if (x < 0 ? mx < 0 : mx > 0) hitX = true;',
  '  x = Math.max(0, Math.min(game.width - self.w, x));',
  '}',
  'if (y < 0 || y > game.height - self.h) {',
  '  if (y < 0 ? my < 0 : my > 0) hitY = true;',
  '  y = Math.max(0, Math.min(game.height - self.h, y));',
  '}',
);
/** Something else moves it: it doesn't walk (or drive). */
export const HELD = 'self.dragging || self.attachedTo || self.path || self.onGrid';

/** 🪄 / 🔄 / 🪞 Facing the way it's pushed (ax, ay), turned or mirrored only where it fits. */
function faceCode(s: Settings): string | false {
  const face = faceOf(s);
  if (face === 'none') return false;
  // (turned or mirrored, its mask may reach into a node it can't walk through: then it stays as it was. Tiles stop
  // it by its box, which doesn't turn)
  const fits = wallNames(s).length > 0;
  const turn = (pad: string) => indent(lines(
    fits && 'const was = self.facingAngle;',
    `self.turnToward(game.pointDirection(0, 0, ax, ay), ${lit(turnOf(s))});`,
    fits && 'if (!canBe(self.x, self.y)) self.angle = was; // (not turned into a wall)',
  ), pad);
  const mirror = (pad: string) => indent(lines(
    '// (which way its art faces: mirrored when it goes the other way)',
    fits && 'const was = self.flipX;',
    'const artLeft = Math.cos(self.artFacing * Math.PI / 180) < 0;',
    'self.flipX = (ax < 0) !== artLeft;',
    fits && 'if (!canBe(self.x, self.y)) self.flipX = was; // (not mirrored into a wall)',
  ), pad);
  const turnWords = turnOf(s) > 0 ? `${lit(turnOf(s))}° a frame` : 'at once';
  if (face === 'turn') return lines(
    `// 🔄 it turns to face the way it's pushed (${turnWords}): a sprite sheet with directions shows that way, a 3D`,
    '// model faces it',
    'if (ax || ay) {',
    turn('  '),
    '}',
  );
  if (face === 'mirror') return lines(
    '// 🪞 it faces the way it\'s pushed by mirroring left / right (side-view art stays upright)',
    'if (Math.abs(ax) > 0.25) { // (a clear push across: not a stick\'s wobble round straight up or down)',
    mirror('  '),
    '}',
  );
  return lines(
    '// 🪄 it faces the way it\'s pushed, the best way for its look: a sprite sheet with directions, or a 3D model,',
    `// turns (${turnWords}); anything else is mirrored left / right, so it stays upright`,
    'if (ax || ay) {',
    '  const sheet = self.obj.sprite.shape === \'sheet\' && self.obj.sprite.sheet;',
    '  if (self.isModel || (sheet && sheet.directions > 1)) {',
    turn('    '),
    '  } else if (Math.abs(ax) > 0.25) { // (a clear push across: not a stick\'s wobble round straight up or down)',
    mirror('    '),
    '  }',
    '}',
  );
}

/** 🎞 Its walk / idle animation (a sprite sheet's), by `moving` against how it was (w.moving). */
export const ANIM = lines(
  '// 🎞 its "walk" animation while it moves, "idle" while it stands: a sprite sheet\'s, if it has them (by those words',
  '// in their names, or run / stand; a 3D model walks and stands by itself). Another animation of yours (an attack…)',
  '// is left to play until it starts or stops moving',
  '{',
  '  const sheet = self.obj.sprite.shape === \'sheet\' && self.obj.sprite.sheet;',
  '  if (sheet) {',
  '    const named = (...words) => {',
  '      for (const word of words) {',
  '        const found = sheet.anims.find((a) => a.name.toLowerCase().includes(word));',
  '        if (found) return found.name;',
  '      }',
  '      return \'\';',
  '    };',
  '    const walk = named(\'walk\', \'run\', \'move\'), idle = named(\'idle\', \'stand\');',
  '    if (moving !== w.moving || self.anim === walk || self.anim === idle) {',
  '      if (moving && walk) self.playAnim(walk);',
  '      else if (!moving && idle) self.playAnim(idle);',
  '      else if (!moving && walk && self.anim === walk) {',
  '        // (no "idle": it stands on its walk\'s first frame)',
  '        self.imageIndex = 0;',
  '        self.imageSpeed = 0;',
  '      }',
  '    }',
  '  }',
  '}',
);

function stepCode(s: Settings): string {
  const ways = waysOf(s), top = speedOf(s), up = accelOf(s), down = decelOf(s);
  const walls = hasWalls(s), inside = bool(s.inside), bump = canBump(s);
  const face = faceCode(s);
  const body = lines(
    'const f = Math.max(0.0001, game.dt * 60); // (this frame, in frames at 60 a second: every speed here is px a frame)',
    '// its speed now: what it was given last frame -- unless something else has changed it since (a knockback, a',
    '// dash, your own blocks): then it carries on from that',
    'let vx = w.vx, vy = w.vy;',
    'if (self.hspeed !== w.setH || self.vspeed !== w.setV) {',
    '  vx = self.hspeed;',
    '  vy = self.vspeed;',
    '}',
    '// 🕹 how hard the player pushes, 0 to 1: the left joystick, the arrow keys / WASD, or a controller\'s stick',
    'const stick = game.stick(\'left\');',
    'const push = game.vars.cutsceneActive ? 0 : Math.min(1, Math.hypot(stick.x, stick.y)); // 🎞 a cutscene freezes the hero',
    '// ...and which way, in the room (up the screen is up: turned with the camera, if it turns)',
    'const way = self.stickMove(\'left\', \'screen\');',
    'const len = Math.hypot(way.x, way.y);',
    'let ax = push > 0 && len > 0 ? way.x / len : 0;',
    'let ay = push > 0 && len > 0 ? way.y / len : 0;',
    ways === 8 && lines(
      '// ✳️ 8 ways: the nearest of the eight (across, up or down, or a diagonal)',
      'if (ax || ay) {',
      '  ax = Math.abs(ax) > 0.383 ? Math.sign(ax) : 0;',
      '  ay = Math.abs(ay) > 0.383 ? Math.sign(ay) : 0;',
      '  const l = Math.hypot(ax, ay);',
      '  ax /= l;',
      '  ay /= l;',
      '}',
    ),
    ways === 4 && lines(
      '// ➕ 4 ways: the way it\'s pushed most (pushed as much both ways -- two arrow keys --: the way it\'s going),',
      '// and never two ways at once (what it had the other way is dropped)',
      'if (ax || ay) {',
      '  if (Math.abs(ax) > Math.abs(ay) + 0.001 || (Math.abs(ax) > Math.abs(ay) - 0.001 && Math.abs(vx) >= Math.abs(vy))) {',
      '    ax = Math.sign(ax);',
      '    ay = 0;',
      '    vy = 0;',
      '  } else {',
      '    ay = Math.sign(ay);',
      '    ax = 0;',
      '    vx = 0;',
      '  }',
      '}',
    ),
    walls && canBeCode(s),
    face,
    `// the speed it goes for: top speed (${lit(top)} px a frame), as hard as it's pushed -- let go, none. It speeds up`,
    `// toward it (to top speed in ${lit(up)} s${up === 0 ? ': at once' : ''}) and, let go, slows to a stop (in ${lit(down)} s${down === 0 ? ': at once' : ''})`,
    '{',
    `  let tx = ax * ${lit(top)} * push, ty = ay * ${lit(top)} * push;`,
    (walls || inside) && indent(lines(
      `// (against ${walls ? 'a wall' : 'the room\'s edge'} the way it's pushed${walls && inside ? ' -- or the room\'s edge --' : ''}, what would go into it is left out: along it, it goes as`,
      '// fast as it\'s pushed along it)',
      walls && lines(
        'if (canBe(self.x, self.y)) {',
        '  if (tx && !canBe(self.x + Math.sign(tx) / 2, self.y)) tx = 0;',
        '  if (ty && !canBe(self.x, self.y + Math.sign(ty) / 2)) ty = 0;',
        '}',
      ),
      inside && lines(
        'if ((tx < 0 && self.x <= 0) || (tx > 0 && self.x >= game.width - self.w)) tx = 0;',
        'if ((ty < 0 && self.y <= 0) || (ty > 0 && self.y >= game.height - self.h)) ty = 0;',
      ),
    )),
    `  const step = (push > 0 ? ${rate(top, up)} : ${rate(top, down)}) * f;`,
    '  const gx = tx - vx, gy = ty - vy, gap = Math.hypot(gx, gy);',
    '  if (gap <= step) {',
    '    vx = tx;',
    '    vy = ty;',
    '  } else {',
    '    vx += gx / gap * step;',
    '    vy += gy / gap * step;',
    '  }',
    '}',
    '// 🧱 where it gets to this frame',
    'let x = self.x, y = self.y, hitX = false, hitY = false;',
    'const mx = vx * f, my = vy * f;',
    walls ? lines(
      GO,
      SWEEP,
      '  // ↪ pushed (nearly) straight at a wall it\'s against, by its corner -- a third of its size of the wall in the way,',
      '  // or less --, it slips round the corner rather than sticking: toward the side the push leans to (pushed straight,',
      '  // the nearer side with room), at its own pace',
      '  const room = (sx, sy, lean) => {',
      '    const most = Math.min(self.w, self.h) / 3;',
      '    for (let k = 1; k <= 4; k++)',
      '      for (const side of lean ? [lean] : [-1, 1]) {',
      '        const o = side * most * k / 4, ox = sx ? 0 : o, oy = sx ? o : 0;',
      '        if (canBe(x + ox, y + oy) && canBe(x + ox + sx, y + oy + sy)) return o;',
      '      }',
      '    return 0;',
      '  };',
      `  const pace = ${lit(top)} * push * f;`,
      '  if (ax && Math.abs(ay) < 0.383 && !canBe(x + Math.sign(ax) / 2, y)) {',
      '    const o = room(Math.sign(ax), 0, Math.abs(ay) > 0.05 ? Math.sign(ay) : 0);',
      '    if (o) go(0, Math.sign(o) * Math.min(Math.abs(o), pace));',
      '  }',
      '  if (ay && Math.abs(ax) < 0.383 && !canBe(x, y + Math.sign(ay) / 2)) {',
      '    const o = room(0, Math.sign(ay), Math.abs(ax) > 0.05 ? Math.sign(ax) : 0);',
      '    if (o) go(Math.sign(o) * Math.min(Math.abs(o), pace), 0);',
      '  }',
      '}',
    ) : lines(
      '// (nothing stops it: it goes where it\'s going)',
      'x += mx;',
      'y += my;',
    ),
    inside && ROOM_EDGES,
    bump && lines(
      '// stopped by something: no more speed that way',
      'if (hitX) vx = 0;',
      'if (hitY) vy = 0;',
    ),
    '// its speed for this frame: the game moves it by that once this copy\'s events have run (as it moves anything)',
    'self.hspeed = (x - self.x) / f;',
    'self.vspeed = (y - self.y) / f;',
    'w.setH = self.hspeed;',
    'w.setV = self.vspeed;',
    'w.vx = vx;',
    'w.vy = vy;',
    'const moving = Math.hypot(self.hspeed, self.vspeed) > 0.05;',
    bool(s.anim) && ANIM,
    `// 📨 it tells this copy when it sets off and when it stops${bump ? ', and when it walks into a wall (once each time)' : ''}`,
    'const set = moving && !w.moving, stopped = !moving && w.moving;',
    bump && 'const bumped = (hitX || hitY) && !w.blocked;',
    'w.moving = moving;',
    bump && 'w.blocked = hitX || hitY;',
    'if (set) game.send(\'starts moving\', self);',
    'if (stopped) game.send(\'stops moving\', self);',
    bump && 'if (bumped) game.send(\'hit a wall\', self);',
  );
  return lines(
    '// 🏃 Top-down movement: the player walks it -- by the left joystick (it shows by itself), the arrow keys or WASD',
    '{',
    '  const w = self.vars._walk || (self.vars._walk = { vx: 0, vy: 0, setH: 0, setV: 0, moving: false, blocked: false });',
    `  if (${HELD}) {`,
    '    // held by a finger (✋ Draggable), riding on something, on a path or on a board: that moves it -- it doesn\'t walk',
    '    w.vx = 0;',
    '    w.vy = 0;',
    '    if (w.moving) {',
    '      w.moving = false;',
    '      game.send(\'stops moving\', self);',
    '    }',
    '  } else {',
    indent(body, '    '),
    '  }',
    '}',
  );
}

/** 🌇 Kept inside the room, whatever moved it this frame. */
export function insideCode(name: string): string {
  return lines(
    `// ${name}: kept inside the room, whatever moved it this frame (a knockback, a push, your own blocks) -- not while`,
    '// it\'s held, rides on something, follows a path or sits on a board',
    `if (!(${HELD})) self.keepInside();`,
  );
}

/** 🎮 The player stopped controlling it: a copy that then stands idle stops (nothing would slow it). */
export function idleCode(name: string, keep: string): string {
  return lines(
    `// ${name}: the player has stopped controlling it. A copy that stands idle then (its node's 🎮 setting) runs no`,
    '// "Every frame" events, so nothing would slow it: it stops where it is',
    'if (self.obj.uncontrolled === \'idle\') {',
    '  self.hspeed = 0;',
    '  self.vspeed = 0;',
    `  const state = self.vars.${keep};`,
    '  if (state && state.moving) {',
    '    state.moving = false;',
    '    game.send(\'stops moving\', self);',
    '  }',
    '}',
  );
}

/** "While it moves" / "While it drifts": an Every frame event that goes on only while a flag of the behaviour is true. */
export function whileEvent(condition: string, comment: string): EventDef {
  return event('step', [block('ifCode', { condition }), code(comment.split('\n').map((l) => `// ${l}`).join('\n'))]);
}
export const hasWhile = (obj: ObjectDef, condition: string) =>
  obj.events.some((e) => e.type === 'step' && e.actions[0]?.block === 'ifCode' && String(e.actions[0].args.condition).trim() === condition);

const MOVING = 'self.vars._walk && self.vars._walk.moving';

export const topDown: BehaviourDef = {
  id: 'topDown',
  icon: '🏃',
  name: 'Top-down movement',
  group: '🏃 Moving',
  what: 'The player walks it round a top-down game: the joystick, the arrow keys or WASD.',
  words: 'top down topdown move movement walk run player control character joystick stick arrow keys wasd controller 4 four 8 eight way ways direction rpg zelda adventure slide ice speed accelerate face turn mirror flip animation walk idle wall',
  help: [
    'The player walks it round a top-down game: by the left joystick (the on-screen one shows by itself), the arrow keys or WASD, or a controller’s stick. Any way, ✳️ 8 ways or ➕ 4 ways; pushed a little, it walks slowly.',
    'Its top speed, and how soon it gets there and stops: 0 s for both is snappy, a second or more slides like on ice. A speed something else gives it (a knockback, a dash: set its speed) is carried on from.',
    'It faces the way it’s pushed: 🪄 the best way for its look (a sprite sheet with directions, or a 3D model, turns; an emoji or a picture is mirrored left / right, so it stays upright), 🔄 turned, 🪞 mirrored, or not at all. A sprite sheet’s “walk” plays while it moves and its “idle” while it stands, if it has them.',
    'It stops at solid tiles and at the nodes you name, sliding along a wall it walks into at a slant and slipping round a corner it nearly clears; it’s kept inside the room. In a 3D room, tick 🧱 Stops at solid tiles on the node too: it walks up steps and ramps.',
    'It sends this copy 📨 starts moving, stops moving and hit a wall: add those events with one tap. self.speed and self.direction say how it walks; self.vars._walk.moving is true while it walks.',
    'Works with ✋ Draggable on the same node: while it’s held it doesn’t walk. A 🎮 playable node walks only while the player controls it.',
  ],
  settings: [
    { key: 'ways', label: 'Moves', kind: 'choice', default: 'any', options: [['any', '🧭 any way (as the stick points)'], ['8', '✳️ 8 ways (and the diagonals)'], ['4', '➕ 4 ways (up, down, left, right)']] },
    { key: 'speed', label: 'Top speed (px a frame)', kind: 'number', default: 4, min: 0.5, max: 30, hint: '60 frames a second: 4 is 240 px a second.' },
    { key: 'accel', label: 'Gets to top speed in (s)', kind: 'number', default: 0.1, min: 0, max: 3, hint: '0: at once (snappy) · 0.3 or more: it eases into a walk.' },
    { key: 'decel', label: 'Slows to a stop in (s)', kind: 'number', default: 0.1, min: 0, max: 5, hint: '0: stops dead · 1 or more: it slides, like on ice.' },
    {
      key: 'face', label: 'Faces the way it goes', kind: 'choice', default: 'auto',
      options: [['auto', '🪄 the best way for its look'], ['turn', '🔄 it turns round'], ['mirror', '🪞 mirrored left / right (stays upright)'], ['none', '⛔ it keeps its look']],
      hint: '🪄: a sprite sheet with directions, or a 3D model, turns; an emoji or a picture is mirrored left / right.',
    },
    { key: 'turn', label: 'Turns at (° a frame)', kind: 'number', default: 15, min: 0, max: 180, shown: (s) => s.face === 'auto' || s.face === 'turn', hint: '0: at once.' },
    { key: 'anim', label: 'Plays its “walk” while it moves, “idle” while it stands', kind: 'bool', default: true, hint: 'A sprite sheet’s animations with those words in their names, if it has them (a 3D model walks and stands by itself).' },
    { key: 'solid', label: 'Stops at solid tiles', kind: 'bool', default: true },
    { key: 'walls', label: 'Can’t walk through', kind: 'object', default: '', blank: 'nothing' },
    { key: 'inside', label: 'Kept inside the room', kind: 'bool', default: true },
  ],
  summary: (s) => [
    waysOf(s) === 4 ? '4 ways' : waysOf(s) === 8 ? '8 ways' : 'any way',
    `speed ${lit(speedOf(s))}`,
    decelOf(s) >= 0.5 ? 'slides to a stop' : accelOf(s) === 0 && decelOf(s) === 0 ? 'snappy' : '',
    !hasWalls(s) ? 'walks through everything' : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    (obj as BehaviourHost).behaviours?.some((u) => u.id === 'vehicle' && !u.off) ? '🚗 Vehicle steering is on it too: both move it by the joystick. Keep one of them.'
      : movesByStickItself(obj) ? 'Its own events move it by the joystick too: switch those off, or it’s moved twice.'
        : obj.solidTiles && !bool(s.solid) ? '🧱 Its node stops at solid tiles itself (its 🧱 setting), so it stops at them anyway.'
          : null,
  events: (s, obj) => [
    event('step', [code(stepCode(s))]),
    ...(bool(s.inside) ? [event('stepEnd', [code(insideCode('🏃 Top-down movement'))])] : []),
    ...(obj.playable ? [event('lostControl', [code(idleCode('🏃 Top-down movement', '_walk'))])] : []),
  ],
  optional: [
    { key: 'starts', icon: '🏃', label: 'When it starts moving', help: 'The moment it sets off: a footstep, a puff of dust.', make: () => messageEvent('starts moving', '🏃 Top-down movement sends "starts moving" to this copy the moment it sets off.\nYour blocks go under this line.') },
    { key: 'stops', icon: '🧍', label: 'When it stops', help: 'It came to a stop (let go, or at a wall).', make: () => messageEvent('stops moving', '🏃 Top-down movement sends "stops moving" to this copy when it comes to a stop.\nYour blocks go under this line.') },
    { key: 'wall', icon: '🧱', label: 'When it walks into a wall', help: 'A solid tile, a node it can’t walk through or the room’s edge stopped it (once each time it walks into one): a thud, a shake.', shown: canBump, make: () => messageEvent('hit a wall', '🏃 Top-down movement sends "hit a wall" to this copy when it walks into a solid tile, a node it can’t walk\nthrough or the room’s edge (once each time). Your blocks go under this line.') },
    {
      key: 'moving', icon: '👣', label: 'While it moves (every frame)', help: 'Every frame it walks: footprints (a 👣 Trail block), dust, a sound.',
      make: () => whileEvent(MOVING, '🏃 Top-down movement is walking it (self.vars._walk.moving). Your blocks go under this line.'),
      has: (obj) => hasWhile(obj, MOVING),
    },
  ],
};
