// behaviours/drivable.ts
// ------------------------------------------------------------
// 🚙 DRIVABLE: a vehicle (car, boat, ship, tank, cart) the hero climbs into and drives, top-down. The hero stands near it
// and presses a key (E): the hero is hidden and rides along inside, the player's controls pass to the vehicle; press the
// key again and the hero steps out beside it, visible, and has the controls back.
//
// SELF-CONTAINED: it steers the vehicle itself (it doesn't need 🚗 Vehicle steering on the same node -- put one or the
// other, not both). The vehicle's node must be 🎮 Playable (that's how the controls pass to it and back).
//
// Driving: up / W gas, down / S brake then reverse, left / right (A / D) steer, or the left joystick. It turns only while
// it moves (fastest at a quarter of top speed, never standing still), builds speed over "gets to top speed in", brakes
// three times as hard as it accelerates, backs up slower, and rolls to a stop when you let go ("rolls to a stop in").
// Grip below 100 % lets it slide sideways in fast corners: a drift.
// FUEL (optional): name a game variable; it burns that much a second while the gas or the reverse is held, and with it
// at 0 the engine is dead (the vehicle just rolls to a stop).
//
// The events it makes (all Custom code):
//   🔁 Every frame                  who gets in or out, the driving, fuel, walls -> 📨 its moments
//   🌇 Every frame, last            the rider goes where the vehicle ended up; kept inside the room
//   🖌 Draw                         its prompt while the hero is near
//   🎮 When the player stops controlling me   (playable vehicles set to stand idle) it stops where it is
// What it keeps: self.vars._drv (vx, vy, rider, near, speed, hit). It tells this copy 📨 "entered", "exited" (when the
// hero gets in / out), "crashed" (into a wall at speed; self.vars._drv.hit: how hard) and "out of fuel".
// ------------------------------------------------------------
import type { BehaviourDef, BehaviourHost, Settings } from './types';
import { bool, code, event, flat, indent, lines, lit, messageEvent, num, q, text } from './make';
import { GO, HELD, ROOM_EDGES, SWEEP, canBeCode, canBump, hasWalls, idleCode, insideCode, movesByStickItself, rate, wallNames } from './topDown';

const keyOf = (s: Settings) => text(s.key) || 'E';
const speedOf = (s: Settings) => num(s.speed, 5, 0.5, 30);
const accelOf = (s: Settings) => num(s.accel, 1.2, 0, 5);
const turnOf = (s: Settings) => num(s.turn, 3.5, 0.5, 20);
const gripOf = (s: Settings) => num(s.grip, 70, 0, 100);
const rollOf = (s: Settings) => num(s.roll, 2, 0.1, 20);
const reverseOf = (s: Settings) => num(s.reverse, 45, 0, 100) / 100;
const reachOf = (s: Settings) => num(s.reach, 14, 0, 500);
const namesIn = (v: string | number | boolean | undefined) => text(v).split(',').map((n) => n.trim()).filter(Boolean);
const fuelOf = (s: Settings) => text(s.fuel);
/** What it slides sideways, lost each frame, by grip: 2 % at 0 % grip, everything at 100 %. GAME TUNING. */
const lossOf = (grip: number) => (grip >= 100 ? 1 : 0.02 * Math.pow(50, grip / 100));

function createCode(): string {
  return lines(
    '// 🚙 Drivable: what it keeps (vx, vy: its speed; rider: who is inside; near: the hero can climb in)',
    'self.vars._drv = { vx: 0, vy: 0, setH: 0, setV: 0, rider: null, near: false, speed: 0, hit: 0, blocked: false, dry: false };',
  );
}

function stepCode(s: Settings): string {
  const top = speedOf(s), acc = accelOf(s), turn = turnOf(s), grip = gripOf(s), roll = rollOf(s), key = keyOf(s);
  const back = top * reverseOf(s), minHit = top * 0.35;
  const fuel = fuelOf(s), burn = num(s.burn, 1, 0, 1000), reach = reachOf(s);
  const walls = hasWalls(s), inside = bool(s.inside), bump = canBump(s);
  const by = namesIn(s.by);
  const body = lines(
    '// 🚪 getting in and out: ' + `the ${flat(key)} key`,
    'if (d.rider && !d.rider.alive) d.rider = null; // (the rider is gone)',
    'if (!d.rider) {',
    `  const users = ${by.length ? `game.all(${q(by.join(', '))})` : '[game.controlled]'};`,
    '  let hero = null;',
    '  for (const c of users) {',
    '    if (!c || c === self || !c.alive || !c.visible) continue;',
    reach > 0
      ? `    if (self.touches(c) || Math.hypot(c.cx - self.cx, c.cy - self.cy) <= Math.max(self.w, self.h) / 2 + Math.max(c.w, c.h) / 2 + ${lit(reach)}) { hero = c; break; }`
      : '    if (self.touches(c)) { hero = c; break; }',
    '  }',
    '  d.near = !!hero;',
    `  if (hero && game.keyPressedRaw(${q(key)})) {`,
    '    // 🚙 the hero climbs in: hidden, carried, and the controls pass to this vehicle',
    '    d.rider = hero;',
    '    d.near = false;',
    '    hero.visible = false;',
    '    hero.hspeed = 0;',
    '    hero.vspeed = 0;',
    '    game.takeControl(self);',
    "    game.send('entered', self);",
    '  }',
    '} else {',
    '  d.near = false;',
    `  const slow = ${bool(s.stopToExit) ? 'Math.abs(d.speed) <= 0.5' : 'true'};`,
    `  if (game.controlled === self && game.keyPressed(${q(key)}) && slow) {`,
    '    // 🚪 the hero steps out beside it (to its left), visible again, and has the controls back',
    '    const r = d.rider, ang = self.facingAngle * Math.PI / 180;',
    '    const off = Math.max(self.w, self.h) / 2 + Math.max(r.w, r.h) / 2 + 4;',
    '    r.x = self.cx - Math.sin(ang) * off - r.w / 2;',
    '    r.y = self.cy - Math.cos(ang) * off - r.h / 2;',
    '    r.visible = true;',
    '    d.rider = null;',
    '    game.takeControl(r);',
    "    game.send('exited', self);",
    '  }',
    '}',
    '',
    '// 🎮 the player\'s gas (1 drives, -1 brakes then reverses) and steering (1 left, -1 right): only the driver steers',
    'let gas = 0, steer = 0;',
    'if (d.rider && game.controlled === self) {',
    '  const stick = game.stick(\'left\');',
    '  gas = Math.max(-1, Math.min(1, (game.keyHeld(\'Up\') || game.keyHeld(\'W\') ? 1 : 0) - (game.keyHeld(\'Down\') || game.keyHeld(\'S\') ? 1 : 0) - stick.y));',
    '  steer = Math.max(-1, Math.min(1, (game.keyHeld(\'Left\') || game.keyHeld(\'A\') ? 1 : 0) - (game.keyHeld(\'Right\') || game.keyHeld(\'D\') ? 1 : 0) - stick.x));',
    '}',
    fuel && lines(
      `// ⛽ fuel: the game variable ${flat(fuel)} -- burnt while the gas or the reverse is held; at 0 the engine is dead`,
      `const tank = Number(game.vars[${q(fuel)}]);`,
      'if (gas !== 0 && tank > 0) {',
      `  game.vars[${q(fuel)}] = Math.max(0, tank - ${lit(burn)} * game.dt);`,
      '}',
      `if (!(Number(game.vars[${q(fuel)}]) > 0)) {`,
      '  gas = 0; // (dry)',
      "  if (d.rider && !d.dry) { d.dry = true; game.send('out of fuel', self); }",
      '} else d.dry = false;',
    ),
    '',
    'const f = Math.max(0.0001, game.dt * 60); // (this frame, in frames at 60 a second: speeds are px a frame)',
    '// its speed now: what it was given last frame -- unless something else changed it (a boost, a knockback)',
    'let vx = d.vx, vy = d.vy;',
    'if (self.hspeed !== d.setH || self.vspeed !== d.setV) {',
    '  vx = self.hspeed;',
    '  vy = self.vspeed;',
    '}',
    'const heading = self.facingAngle; // (0 right, 90 up)',
    walls && canBeCode(s),
    '// ↺ steering: only while it moves (sharpest from a quarter of top speed, a little less sharp faster), and the other',
    '// way while it backs up',
    'const a0 = heading * Math.PI / 180;',
    'const going = vx * Math.cos(a0) - vy * Math.sin(a0);',
    `const pace = Math.min(1, Math.abs(going) / ${lit(top)});`,
    `let turned = heading + steer * ${lit(turn)} * Math.min(1, pace / 0.25) * (1 - 0.4 * pace) * Math.sign(going) * f;`,
    'turned = ((turned % 360) + 360) % 360;',
    'self.angle = turned;',
    wallNames(s).length > 0 && lines('if (!canBe(self.x, self.y)) {', '  self.angle = heading; // (it doesn\'t turn into a wall)', '  turned = heading;', '}'),
    'const a = turned * Math.PI / 180, fx = Math.cos(a), fy = -Math.sin(a);',
    'let ahead = vx * fx + vy * fy;',
    'let side = vy * fx - vx * fy;',
    `// ⛽ gas to top speed (${lit(top)} px a frame${acc > 0 ? `, in ${lit(acc)} s` : ', at once'}); against its way it brakes (3x as hard), then`,
    `// backs up (to ${lit(back)}); let go it rolls to a stop in ${lit(roll)} s`,
    '{',
    `  const goal = gas > 0 ? ${lit(top)} * gas : ${lit(back)} * gas;`,
    '  const most = Math.sign(goal) * Math.sqrt(Math.max(0, goal * goal - side * side));',
    '  const toward = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));',
    `  if (gas * ahead < 0) ahead = toward(ahead, 0, (${acc > 0 ? rate(top, acc / 3) : 'Infinity'}) * f);`,
    `  else if (gas !== 0 && Math.abs(ahead) < Math.abs(most)) ahead = toward(ahead, most, (${rate(top, acc)}) * f);`,
    `  else ahead = toward(ahead, gas !== 0 ? most : 0, (${rate(top, roll)}) * f);`,
    '}',
    grip >= 100
      ? lines('// 🛞 grip 100 %: it never slides sideways', 'side = 0;')
      : lines(`// 🛞 grip ${lit(grip)} %: of what it slides sideways ${lit(Math.round(lossOf(grip) * 100))} % is lost a frame (a drift)`, `side *= Math.pow(1 - ${lit(lossOf(grip))}, f);`),
    'vx = fx * ahead - fy * side;',
    'vy = fy * ahead + fx * side;',
    'let x = self.x, y = self.y, hitX = false, hitY = false;',
    'const mx = vx * f, my = vy * f;',
    walls ? lines(GO, SWEEP, '}') : lines('// (nothing stops it)', 'x += mx;', 'y += my;'),
    inside && ROOM_EDGES,
    'let hit = 0;',
    bump && lines(
      `// 💥 into a wall at ${lit(minHit)} px a frame or more (35 % of top speed) is a crash: it bounces back a little and`,
      '// loses speed; a soft touch just stops it that way',
      'if (hitX) {',
      '  hit = Math.abs(vx);',
      `  if (hit >= ${lit(minHit)}) { vx = -vx * 0.25; vy *= 0.7; } else vx = 0;`,
      '}',
      'if (hitY) {',
      '  const h = Math.abs(vy);',
      '  hit = Math.max(hit, h);',
      `  if (h >= ${lit(minHit)}) { vy = -vy * 0.25; vx *= 0.7; } else vy = 0;`,
      '}',
    ),
    'self.hspeed = (x - self.x) / f;',
    'self.vspeed = (y - self.y) / f;',
    'd.setH = self.hspeed;',
    'd.setV = self.vspeed;',
    'd.vx = vx;',
    'd.vy = vy;',
    'd.speed = Math.hypot(vx, vy) * Math.sign(ahead || 1);',
    bump && lines(
      `const crashed = hit >= ${lit(minHit)} && !d.blocked;`,
      'd.blocked = hitX || hitY;',
      "if (crashed) { d.hit = hit; game.send('crashed', self); }",
    ),
  );
  return lines(
    `// 🚙 Drivable: the hero climbs in with the ${flat(key)} key and drives it (and out again with the same key)`,
    '{',
    '  const d = self.vars._drv || (self.vars._drv = { vx: 0, vy: 0, setH: 0, setV: 0, rider: null, near: false, speed: 0, hit: 0, blocked: false, dry: false });',
    `  if (${HELD}) {`,
    '    // held by a finger, riding on something, on a path or on a board: that moves it',
    '    d.vx = 0;',
    '    d.vy = 0;',
    '  } else {',
    indent(body, '    '),
    '  }',
    '}',
  );
}

const followCode = lines(
  '// 🚙 the rider goes where the vehicle ended up this frame (hidden inside it)',
  'if (self.vars._drv && self.vars._drv.rider && self.vars._drv.rider.alive) {',
  '  const r = self.vars._drv.rider;',
  '  r.x = self.cx - r.w / 2;',
  '  r.y = self.cy - r.h / 2;',
  '  r.hspeed = 0;',
  '  r.vspeed = 0;',
  '}',
);

export const drivable: BehaviourDef = {
  id: 'drivable',
  icon: '🚙',
  name: 'Drivable (get in and out)',
  group: '🏃 Moving',
  what: 'A car, boat, ship or tank the hero climbs into with a key and drives; press it again to step out.',
  words: 'drivable enter exit get in get out board ride rider seat driver drive car boat ship tank truck cart mount dismount fuel gas petrol steer brake reverse drift crash hero vehicle hop in',
  help: [
    'The hero stands near it and presses the key (E): the hero is hidden and rides inside, the player’s controls pass to the vehicle. Press the key again (stopped, by default) and the hero steps out beside it and has the controls back. The vehicle’s node must be 🎮 Playable, and so must the hero’s.',
    'It steers itself — don’t add 🚗 Vehicle steering to the same node. Up / W is gas, down / S brakes then backs up, left / right turn (or the left joystick). It turns only while it moves, builds speed, rolls to a stop when you let go, and slides sideways in fast corners when its grip is under 100 %.',
    '⛽ Fuel: name a game variable; it burns that much a second while the gas or reverse is held; at 0 the engine is dead. 📨 out of fuel.',
    'It sends this copy 📨 entered, exited, crashed (into a wall at 35 % of top speed or harder; self.vars._drv.hit: how hard) and out of fuel.',
  ],
  settings: [
    { key: 'key', label: 'Key to get in and out', kind: 'text', default: 'E' },
    { key: 'by', label: 'Who gets in', kind: 'object', default: '', blank: '🎮 the one the player controls' },
    { key: 'reach', label: 'Near enough (px beyond its edge)', kind: 'number', default: 14, min: 0, max: 500 },
    { key: 'prompt', label: 'Prompt shown while near', kind: 'text', default: 'Press E', hint: 'Blank: none.' },
    { key: 'stopToExit', label: 'Must be stopped to get out', kind: 'bool', default: true },
    { key: 'speed', label: 'Top speed (px a frame)', kind: 'number', default: 5, min: 0.5, max: 30, hint: '60 frames a second: 5 is 300 px a second.' },
    { key: 'accel', label: 'Gets to top speed in (s)', kind: 'number', default: 1.2, min: 0, max: 5, hint: '0: at once. It brakes three times as fast.' },
    { key: 'reverse', label: 'Reverse speed (% of top)', kind: 'number', default: 45, min: 0, max: 100 },
    { key: 'turn', label: 'Turning (° a frame)', kind: 'number', default: 3.5, min: 0.5, max: 20 },
    { key: 'grip', label: 'Grip (%)', kind: 'number', default: 70, min: 0, max: 100, hint: '100: never slides · 70: drifts in fast corners · 20: like ice.' },
    { key: 'roll', label: 'Rolls to a stop in (s)', kind: 'number', default: 2, min: 0.1, max: 20, hint: 'From top speed, gas let go (the drag).' },
    { key: 'fuel', label: '⛽ Fuel (game variable)', kind: 'text', default: '', hint: 'Blank: no fuel. Burns while the gas or reverse is held.' },
    { key: 'burn', label: 'Burns (a second)', kind: 'number', default: 1, min: 0, max: 1000, shown: (s) => !!fuelOf(s) },
    { key: 'solid', label: 'Stops at solid tiles (a crash)', kind: 'bool', default: true },
    { key: 'walls', label: 'Can’t drive through', kind: 'object', default: '', blank: 'nothing' },
    { key: 'inside', label: 'Kept inside the room', kind: 'bool', default: true },
  ],
  summary: (s) => [
    `key ${keyOf(s)}`,
    `speed ${lit(speedOf(s))}`,
    gripOf(s) < 100 ? 'drifts' : '',
    fuelOf(s) ? `⛽ ${fuelOf(s)}` : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    (obj as BehaviourHost).behaviours?.some((u) => (u.id === 'vehicle' || u.id === 'topDown' || u.id === 'humanControls' || u.id === 'platformer') && !u.off) ? 'Another movement behaviour is on it too: both would move it. Keep one of them.'
      : !obj.playable ? '🎮 Tick Playable on this node: it’s how the controls pass to it when the hero gets in.'
        : movesByStickItself(obj) ? 'Its own events move it by the joystick too: switch those off, or it’s moved twice.'
          : null,
  events: (s, obj) => [
    event('create', [code(createCode())]),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(lines(bool(s.inside) ? insideCode('🚙 Drivable') : '', followCode))]),
    ...(text(s.prompt) ? [event('draw', [code(lines(
      '// 🚙 its prompt while the hero is near',
      'if (self.vars._drv && self.vars._drv.near) {',
      `  draw.text(${q(text(s.prompt))}, self.cx, self.y - 8, { size: 14, colour: '#ffffff', align: 'center', valign: 'bottom', outline: '#000a' });`,
      '}',
    ))])] : []),
    ...(obj.playable ? [event('lostControl', [code(idleCode('🚙 Drivable', '_drv'))])] : []),
  ],
  optional: [
    { key: 'entered', icon: '🚪', label: 'When the hero gets in', help: 'Engine on, a door sound.', make: () => messageEvent('entered', '🚙 Drivable sends "entered" to this copy when the hero climbs in. Your blocks go under this line.') },
    { key: 'exited', icon: '🚶', label: 'When the hero gets out', help: 'Engine off.', make: () => messageEvent('exited', '🚙 Drivable sends "exited" to this copy when the hero steps out. Your blocks go under this line.') },
    {
      key: 'crashed', icon: '💥', label: 'When it crashes', shown: canBump,
      help: 'It hit a wall at 35 % of top speed or harder: a shake, damage (self.vars._drv.hit: how hard).',
      make: () => messageEvent('crashed', '🚙 Drivable sends "crashed" to this copy when it hits a wall at speed\n(self.vars._drv.hit: how hard, px a frame). Your blocks go under this line.'),
    },
    { key: 'dry', icon: '⛽', label: 'When it runs out of fuel', shown: (s) => !!fuelOf(s), help: 'Fuel hit 0 while driving.', make: () => messageEvent('out of fuel', '🚙 Drivable sends "out of fuel" to this copy when its fuel runs out. Your blocks go under this line.') },
  ],
};
