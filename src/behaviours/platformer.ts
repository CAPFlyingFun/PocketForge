// behaviours/platformer.ts
// ------------------------------------------------------------
// 🦘 PLATFORMER CHARACTER: it runs and jumps on solid tiles and on 🧱 Platforms.
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created              its gravity (the game's own, self.gravity), and what it keeps
//   👆 When screen is tapped     a tap on the right half of the screen is a jump            (🎮 the player moves it)
//   🔁 Every frame               run toward its run speed; jump; a shorter hop if let go     (🎮 the player moves it)
//   🌇 Every frame, last         the frame's move, stopping at what's solid; carried by a moving platform; what it
//                                stands on; the way it faces; its animation
//
// HOW IT MOVES. Its speed is the copy's own (self.hspeed, self.vspeed), so your blocks read and change it as ever --
// a stomp's bounce, a spring, a knock-back -- and gravity is the game's own (self.gravity: speed added every frame).
// The game moves every copy by its speed after its events; at the end of the frame ("Every frame, last") this
// behaviour takes that move back and makes it again in small steps (under half a tile each), stopping at solid tiles
// and at 🧱 Platforms. So it never passes through a floor, however fast it falls; it's where it stands before
// anything is drawn (what rides on it -- a hat, a 📍 point's rider -- goes along: game.childrenOf); and it's the same
// whether or not its node "Stops at solid tiles" (the game then stops it at tiles first, and this finds nothing more
// to stop). A copy made during the frame, after the game moved everything, isn't moved until the next.
//
// PLATFORMS: a node with 🧱 Platform puts its node's name on game.vars._platforms as it's made, and says what it is
// in self.vars._platform (solid or jump-through; dropped through or not). Standing on one as the frame began, a
// character goes where the platform went -- however it moved: by itself, a path, a glide, its own speed, your blocks.
//
// What it keeps about a copy: self.vars._plat (standing or not, and on what; when it last stood on something and
// when jump was last pressed -- for coyote time and the jump buffer; its extra jumps used; the way it faces; its
// animation's state). It sets self.onGround, self.onWall and self.onCeiling (what "Only continue if it's standing
// on a solid tile…" reads). It tells the copy 📨 "jumped", "landed" and "fell off", and a platform it stands on
// 📨 "stood on".
// ------------------------------------------------------------
import { liveActions } from '../blocks';
import type { ObjectDef } from '../types';
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

// ---- its settings, read (a number kept between its smallest and biggest; a tick box left out is ticked)
const ticked = (s: Settings, key: string) => s[key] === undefined || bool(s[key]);
const playerOf = (s: Settings) => ticked(s, 'player');
const speedOf = (s: Settings) => num(s.speed, 4, 0.5, 30);
const accelOf = (s: Settings) => num(s.accel, 0.1, 0, 3);
const decelOf = (s: Settings) => num(s.decel, 0.08, 0, 3);
const jumpOf = (s: Settings) => num(s.jump, 140, 4, 3000);
const airOf = (s: Settings) => Math.round(num(s.air, 0, 0, 10));
const coyoteOf = (s: Settings) => num(s.coyote, 0.1, 0, 1);
const bufferOf = (s: Settings) => num(s.buffer, 0.12, 0, 1);
const gravityOf = (s: Settings) => num(s.gravity, 0.7, 0.05, 5);
const fallOf = (s: Settings) => num(s.fall, 14, 1, 60);
/** The 🎮 action that jumps ('' none). */
const actionOf = (s: Settings) => (s.action === undefined ? 'Jump' : text(s.action));

/** The keys that jump (the Platformer template's 🎮 Jump action has these too). */
const JUMP_KEYS = ['Space', 'Up', 'W', 'Pad A'];
/** Whether it has any way to jump, as set. */
const jumps = (s: Settings) => ticked(s, 'keys') || ticked(s, 'tap') || !!actionOf(s);
/** Seconds, in words. */
const sec = (n: number) => `${lit(n)} s`;

/** ✨ Its gravity, and what it keeps, as it's made. */
function createCode(s: Settings): string {
  return lines(
    '// 🦘 Platformer character: as it\'s made',
    `// its gravity, ${lit(gravityOf(s))}: the game's own (a speed added every frame, before it moves by its speed)`,
    '// (not in a 3D room: there, down the screen is along the floor)',
    `if (!game.is3d) self.gravity = ${lit(gravityOf(s))};`,
    '// what it keeps (self.vars._plat):',
    '//   ground, groundAt  standing on something at the end of the last frame (null: not known yet), and when it last was',
    '//   on, through       the 🧱 Platform it stands on (its copy\'s id; 0: none), and whether down + jump drops it through',
    '//   pressAt, byTap    when jump was last pressed (for the jump buffer), and whether that was a tap',
    '//   jumping, cut      in the air after a jump of its own; its rise cut short (let go early)',
    '//   airJumps          extra jumps used since it last stood on something',
    '//   drop, dropAt      the jump-through platform it\'s dropping through (its id), and since when',
    '//   push, stepped     the joystick\'s push across, and when its every-frame event last ran',
    '//   face, look        the way it faces (1 right, -1 left), and its animation\'s state (idle, run, jump, fall)',
    'self.vars._plat = {',
    '  ground: null, groundAt: -1e9, on: 0, through: false,',
    '  pressAt: -1e9, byTap: false, jumping: false, cut: false, airJumps: 0,',
    '  drop: 0, dropAt: -1e9, push: 0, stepped: -1, face: 1, look: \'\',',
    '};',
    '{',
    '  // it starts facing the way it\'s drawn: mirrored, or (a live 3D model, a sheet with a row for each way) turned',
    '  const sp = self.obj.sprite, art = self.artFacing;',
    '  const turned = sp.shape === \'model\' || (sp.shape === \'sheet\' && sp.sheet && sp.sheet.directions > 1);',
    '  const left = turned && self.angleUsed ? Math.cos(self.angle * Math.PI / 180) < -0.01 : self.flipX !== (Math.cos(art * Math.PI / 180) < -0.01);',
    '  self.vars._plat.face = left ? -1 : 1;',
    '}',
  );
}

/** 👆 A tap on the right half of the screen: a jump. */
const TAP_CODE = lines(
  '// 🦘 Platformer character: a tap on the right half of the screen is a jump (the left of the screen is the joystick\'s)',
  '// (game.pointer: where the finger went down, in the room; the camera shows game.camera.width of it, from game.camera.x)',
  'if (self.vars._plat && game.pointer.x >= game.camera.x + game.camera.width / 2) {',
  '  self.vars._plat.pressAt = game.time;',
  '  self.vars._plat.byTap = true;',
  '}',
);

/** 🔁 Every frame: running and jumping, as the player asks. */
function stepCode(s: Settings): string {
  const speed = speedOf(s), acc = accelOf(s), dec = decelOf(s), air = airOf(s);
  const keys = ticked(s, 'keys'), tap = ticked(s, 'tap'), action = actionOf(s);
  // (how much its speed can change in a second: getting going, and slowing down)
  const up = acc > 0 ? lit(speed / acc) : 'Infinity', down = dec > 0 ? lit(speed / dec) : 'Infinity';
  const pressed = [...(keys ? JUMP_KEYS.map((k) => `game.keyPressed('${k}')`) : []), ...(action ? [`game.actionPressed(${q(action)})`] : [])];
  const held = [...(keys ? JUMP_KEYS.map((k) => `game.keyHeld('${k}')`) : []), ...(action ? [`game.action(${q(action)})`] : []), ...(tap ? ['(p.byTap && game.pointer.down)'] : [])];
  const pressWays = [keys && 'Space, ⬆, W, a controller\'s A', action && `the 🎮 ${action} action`].filter(Boolean).join(', ');
  const jumpBlock = lines(
    air > 0 && `    // (in the air: one of its ${air} extra jump${air === 1 ? '' : 's'})\n    if (!canJump) p.airJumps += 1;`,
    `    // up fast enough to rise ${lit(jumpOf(s))} px (the game adds its gravity every frame, before it moves)`,
    `    const g = self.gravity > 0 ? self.gravity : ${lit(gravityOf(s))}, k = game.dt * 60;`,
    `    self.vspeed = -(g * k + Math.sqrt(g * g * k * k + 8 * g * ${lit(jumpOf(s))})) / 2;`,
    '    p.jumping = true;',
    '    p.cut = false;',
    '    p.ground = false;',
    '    p.groundAt = -1e9;',
    '    p.pressAt = -1e9;',
    '    p.drop = 0;',
    '    game.send(\'jumped\', self);',
  );
  return lines(
    '// 🦘 Platformer character: running and jumping, as the player asks',
    '// (the move itself is made at the end of the frame: "Every frame, last"; nothing while ✋ it\'s dragged, it follows',
    '// a 🛤 path, rides on something or is carried, or in a 3D room)',
    'if (self.vars._plat && !self.dragging && !self.path && !self.attachedTo && !self.carriedBy && !game.is3d) {',
    '  const p = self.vars._plat, now = game.time;',
    '  p.stepped = now;',
    '  // ⬅➡ run: the left joystick (on a phone, a thumb on the left of the screen; arrow keys, A / D, a controller)',
    '  p.push = game.vars.cutsceneActive ? 0 : game.joy.x; // 🎞 a cutscene freezes the hero',
    `  const want = p.push * ${lit(speed)};`,
    `  // toward that speed: from standing to full speed in ${sec(acc)}, from full speed to a stop in ${sec(dec)} (turning round, it slows first)`,
    '  const hs = self.hspeed;',
    '  const faster = Math.abs(want) > Math.abs(hs) && (hs === 0 || (want > 0) === (hs > 0));',
    `  const most = (faster ? ${up} : ${down}) * game.dt;`,
    '  self.hspeed = want > hs ? Math.min(want, hs + most) : Math.max(want, hs - most);',
    pressed.length > 0 && lines(
      `  // 🦘 jump pressed now? (${pressWays}${tap ? '; a tap: "When screen is tapped"' : ''})`,
      `  if (${pressed.join(' || ')}) {`,
      '    p.pressAt = now;',
      '    p.byTap = false;',
      '  }',
    ),
    held.length > 0
      ? `  // still held? (${[pressWays, tap && 'a tap while the finger stays down'].filter(Boolean).join('; ')})\n  const held = ${held.join(' || ')};`
      : '  // (no way to jump is ticked)\n  const held = false;',
    `  // it can jump from the ground -- or just after it ran off a ledge (coyote time: ${sec(coyoteOf(s))})`,
    `  const canJump = p.ground || (!p.jumping && now - p.groundAt <= ${lit(coyoteOf(s))});`,
    `  // a press counts for ${sec(bufferOf(s))} (the jump buffer): one pressed just before it lands still jumps`,
    `  if (now - p.pressAt <= ${lit(bufferOf(s))}) {`,
    '    if (canJump && p.through && game.joy.y > 0.5) {',
    '      // ⬇ down + jump, on a jump-through platform that lets it: it drops down through it',
    '      p.drop = p.on;',
    '      p.dropAt = now;',
    '      p.pressAt = -1e9;',
    air > 0 ? `    } else if (canJump || p.airJumps < ${air}) {` : '    } else if (canJump) {',
    jumpBlock.split('\n').map((l) => (l ? '  ' + l : l)).join('\n'),
    '    }',
    '  }',
    ticked(s, 'hop') && lines(
      '  // let go early, on the way up: a shorter hop (its rise cut to half)',
      '  if (p.jumping && !p.cut && self.vspeed < 0 && !held) {',
      '    self.vspeed *= 0.5;',
      '    p.cut = true;',
      '  }',
    ),
    '}',
  );
}

/** 🌇 The end of the frame: the move made again against what's solid; standing; facing; animation. */
function stepEndCode(s: Settings): string {
  const player = playerOf(s), edges = ticked(s, 'edges');
  return lines(
    '// 🦘 Platformer character: this frame\'s move -- made again in small steps, stopping at solid tiles and 🧱 Platforms --',
    '// then what it stands on, the way it faces and its animation',
    '// (nothing while ✋ it\'s dragged, it follows a 🛤 path, rides on something or is carried, or in a 3D room)',
    'if (self.vars._plat && !self.dragging && !self.path && !self.attachedTo && !self.carriedBy && !game.is3d) {',
    '  const p = self.vars._plat, now = game.time, k = game.dt * 60, w = self.w, h = self.h;',
    '  // 1) where it was before the game moved it by its speed this frame: that move is made again below, in steps',
    '  //    (one made during this frame wasn\'t moved by the game yet: it isn\'t moved here either)',
    '  const moved = self.age > 0;',
    '  let x = moved ? self.x - self.hspeed * k : self.x, y = moved ? self.y - self.vspeed * k : self.y;',
    player && lines(
      '  // its every-frame event didn\'t run this frame (a 🎮 playable copy the player isn\'t controlling, set to stand idle): it stops',
      '  if (p.stepped !== now) {',
      '    self.hspeed = 0;',
      '    p.push = 0;',
      '  }',
    ),
    `  // (never faster down than ${lit(fallOf(s))} px a frame)`,
    `  if (self.vspeed > ${lit(fallOf(s))}) self.vspeed = ${lit(fallOf(s))};`,
    '  // what\'s solid: the room\'s solid tiles (cells s px across)...',
    '  const s = (game.roomTiles && game.roomTiles.size) || 40;',
    '  let tiles = !!game.roomTiles;',
    '  const tileHit = (bx, by) => {',
    '    // (its box, its corner at bx, by, on a solid tile? every cell under it is looked at)',
    '    if (!tiles) return false;',
    '    for (let cy = Math.floor(by / s); cy <= Math.floor((by + h - 0.001) / s); cy++)',
    '      for (let cx = Math.floor(bx / s); cx <= Math.floor((bx + w - 0.001) / s); cx++)',
    '        if (game.solidAt((cx + 0.5) * s, (cy + 0.5) * s)) return true;',
    '    return false;',
    '  };',
    '  // ...and the 🧱 Platforms (their nodes\' names are on game.vars._platforms): where each is, and was as the frame began',
    '  const plats = [];',
    '  if (Array.isArray(game.vars._platforms) && game.vars._platforms.length) {',
    '    for (const o of game.all(game.vars._platforms.join(\', \'))) {',
    '      if (o === self || !o.vars._platform) continue;',
    '      plats.push({ o, x: o.x, y: o.y, w: o.w, h: o.h, px: o.xprevious, py: o.yprevious, solid: o.vars._platform.kind !== \'through\', drop: !!o.vars._platform.drop });',
    '    }',
    '  }',
    '  // (its box at bx, by on a solid tile, or in a solid platform but one)',
    '  const boxHit = (bx, by, skip) => tileHit(bx, by) || plats.some((q) => q.solid && q !== skip && bx < q.x + q.w && bx + w > q.x && by < q.y + q.h && by + h > q.y);',
    '  // moving by dx, dy: across, then down or up, in steps under half a tile (so it can\'t pass through a floor or a wall,',
    '  // however fast it goes), each way stopping at the first solid thing it meets (`skip`: the platform carrying it)',
    '  let hitX = false, hitY = false;',
    '  const move = (dx, dy, skip) => {',
    '    hitX = false;',
    '    hitY = false;',
    '    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (s * 0.45)));',
    '    const sx = dx / n, sy = dy / n;',
    '    for (let i = 0; i < n; i++) {',
    '      if (sx && !hitX) {',
    '        let nx = x + sx;',
    edges && lines(
      '        // the room\'s left and right edges are walls',
      '        if (nx < 0) { nx = 0; hitX = true; }',
      '        else if (nx + w > game.width) { nx = game.width - w; hitX = true; }',
    ),
    '        if (tileHit(nx, y)) {',
    '          // a solid tile: up to its side (in one already, it doesn\'t move)',
    '          // (exactly to it: its box\'s far edges are open, so it touches without being in it -- 0.001 short, a hero',
    '          // exactly a cell tall stood in the platform over a one-cell gap, which stopped it as a wall)',
    '          const side = sx > 0 ? Math.floor((nx + w) / s) * s - w : Math.ceil(nx / s) * s;',
    '          nx = tileHit(side, y) ? x : side;',
    '          hitX = true;',
    '        }',
    '        for (const q of plats) {',
    '          // a solid platform level with it: up to its side',
    '          if (!q.solid || q === skip || y >= q.y + q.h || y + h <= q.y) continue;',
    '          if (sx > 0 && x + w <= q.x + 0.01 && nx + w > q.x) { nx = q.x - w - 0.001; hitX = true; }',
    '          if (sx < 0 && x >= q.x + q.w - 0.01 && nx < q.x + q.w) { nx = q.x + q.w + 0.001; hitX = true; }',
    '        }',
    '        x = nx;',
    '      }',
    '      if (sy && !hitY) {',
    '        let ny = y + sy;',
    '        if (tileHit(x, ny)) {',
    '          // going up, its head only just clips a ceiling\'s corner: it slips past (a quarter of its width at most)',
    '          let slid = false;',
    '          if (sy < 0) {',
    '            for (let d = 1; d <= Math.min(10, w / 4) && !slid; d++) {',
    '              for (const ox of [d, -d]) {',
    `                if (${edges ? 'x + ox < 0 || x + ox + w > game.width || ' : ''}boxHit(x + ox, y, skip) || boxHit(x + ox, ny, skip)) continue;`,
    '                x += ox;',
    '                slid = true;',
    '                break;',
    '              }',
    '            }',
    '          }',
    '          if (!slid) {',
    '            // a solid tile: onto its top, or up to its underside (in one already, it doesn\'t move)',
    '            const side = sy > 0 ? Math.floor((ny + h) / s) * s - h : Math.ceil(ny / s) * s;',
    '            ny = tileHit(x, side) ? y : side;',
    '            hitY = true;',
    '          }',
    '        }',
    '        for (const q of plats) {',
    '          if (q === skip || x >= q.x + q.w || x + w <= q.x) continue;',
    '          if (sy > 0) {',
    '            // falling: onto its top -- a solid one\'s from above it; a jump-through one\'s from above it as it is or as',
    '            // it was (one rising meets its feet), unless it\'s dropping through that one',
    '            const top = q.solid ? q.y : Math.max(q.y, q.py);',
    '            if (y + h <= top + 0.01 && ny + h > q.y && (q.solid || q.o.id !== p.drop)) { ny = q.y - h - 0.001; hitY = true; }',
    '          } else if (q.solid && y >= q.y + q.h - 0.01 && ny < q.y + q.h) {',
    '            // rising: its head on a solid one\'s underside (it goes up through a jump-through one)',
    '            ny = q.y + q.h + 0.001;',
    '            hitY = true;',
    '          }',
    '        }',
    '        y = ny;',
    '      }',
    '    }',
    '  };',
    '  // 2) on a 🧱 Platform as the frame began: it goes where the platform went (by itself, a path, a glide, its speed…)',
    '  const carrier = p.ground && p.on ? plats.find((q) => q.o.id === p.on) : null;',
    '  if (carrier && Math.abs(y + h - carrier.py) <= 1 && x < carrier.px + carrier.w && x + w > carrier.px) {',
    '    move(carrier.x - carrier.px, carrier.y - carrier.py, carrier);',
    '  }',
    '  // 3) a solid platform that moved into it pushes it out, the shortest way (up onto it, if that\'s as short)',
    '  for (const q of plats) {',
    '    if (!q.solid || x >= q.x + q.w || x + w <= q.x || y >= q.y + q.h || y + h <= q.y) continue;',
    '    const ways = [[0, q.y - h - 0.001 - y], [q.x - w - 0.001 - x, 0], [q.x + q.w + 0.001 - x, 0], [0, q.y + q.h + 0.001 - y]];',
    '    ways.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));',
    '    for (const [ox, oy] of ways) {',
    '      if (boxHit(x + ox, y + oy, q)) continue;',
    '      x += ox;',
    '      y += oy;',
    '      break;',
    '    }',
    '  }',
    '  // 4) in a solid tile (made there, or a tile was put on it): out the nearest way, up first; with no way out near',
    '  //    it, tiles don\'t stop it this frame -- it\'s never stuck',
    '  if (tileHit(x, y)) {',
    '    let out = false;',
    '    for (let d = 1; d <= Math.max(w, h) + 4 * s && !out; d++) {',
    '      for (const [ox, oy] of (d <= Math.max(w, h) ? [[0, -d], [-d, 0], [d, 0], [0, d]] : [[0, -d]])) {',
    '        if (boxHit(x + ox, y + oy, null)) continue;',
    '        x += ox;',
    '        y += oy;',
    '        out = true;',
    '        break;',
    '      }',
    '    }',
    '    if (!out) tiles = false;',
    '  }',
    '  // 5) its own move: across, then down or up',
    '  const dx = moved ? self.hspeed * k : 0, dy = moved ? self.vspeed * k : 0;',
    '  move(dx, dy, null);',
    '  // 6) standing? a solid tile, or a platform\'s top, right under its feet -- and not on its way up',
    '  let ground = false, under = null;',
    '  if (self.vspeed >= 0) {',
    '    ground = tileHit(x, y + 1);',
    '    let most = 0;',
    '    for (const q of plats) {',
    '      if (x >= q.x + q.w || x + w <= q.x || q.y < y + h - 0.01 || q.y > y + h + 1 || (!q.solid && q.o.id === p.drop)) continue;',
    '      // (on two at once: the one more of it stands on)',
    '      const over = Math.min(x + w, q.x + q.w) - Math.max(x, q.x);',
    '      if (over > most) { most = over; under = q; }',
    '    }',
    '    if (under) ground = true;',
    '  }',
    '  // where it is now -- and what rides on it (a hat, a 📍 point\'s rider), put by where the game had moved it, goes along',
    '  const ax = x - self.x, ay = y - self.y;',
    '  self.x = x;',
    '  self.y = y;',
    '  if (ax || ay) {',
    '    const along = (o) => { for (const c of game.childrenOf(o)) { c.x += ax; c.y += ay; along(c); } };',
    '    along(self);',
    '  }',
    '  // stopped by a wall, a floor or a ceiling',
    '  if (hitX) self.hspeed = 0;',
    '  if (hitY || ground) self.vspeed = 0;',
    '  // (for your blocks: "Only continue if it\'s standing on a solid tile / against a wall / under a ceiling")',
    '  self.onGround = ground;',
    '  self.onWall = hitX || !!(self.obj && self.obj.solidTiles && self.onWall); // (the runtime\'s own tile move may already have found the wall and zeroed hspeed)',
    '  self.onCeiling = hitY && dy < 0;',
    '  // 📨 landed, fell off; a platform it comes to stand on hears "stood on"',
    '  const wasGround = p.ground, wasOn = p.on;',
    '  p.ground = ground;',
    '  p.on = under ? under.o.id : 0;',
    '  p.through = !!(under && !under.solid && under.drop);',
    '  if (ground) {',
    '    p.groundAt = now;',
    '    p.airJumps = 0;',
    '    p.jumping = false;',
    '    if (p.drop && p.on !== p.drop) p.drop = 0;',
    '    if (wasGround === false) game.send(\'landed\', self);',
    '    if (under && p.on !== wasOn) game.send(\'stood on\', under.o);',
    '  } else if (wasGround === true && !p.jumping && dy >= 0) {',
    '    // (off the ground, and not by a jump: off an edge, down through a jump-through platform, or what it stood on went)',
    '    game.send(\'fell off\', self);',
    '  }',
    '  if (p.drop && now - p.dropAt > 0.5) p.drop = 0;',
    ticked(s, 'turn') && lines(
      '  // ↔ it faces the way it runs (and keeps facing that way when it stops)',
      '  if (Math.abs(p.push) > 0.1) p.face = p.push > 0 ? 1 : -1;',
      '  else if (Math.abs(self.hspeed) > 0.3) p.face = self.hspeed > 0 ? 1 : -1;',
      '  {',
      '    const sp = self.obj.sprite;',
      '    if (sp.shape === \'model\' || (sp.shape === \'sheet\' && sp.sheet && sp.sheet.directions > 1)) {',
      '      // (a live 3D model, or a sprite sheet with a row for each way: turned to face right or left)',
      '      self.angle = p.face < 0 ? 180 : 0;',
      '    } else {',
      '      // (anything else is mirrored -- the way its art faces as drawn taken into account)',
      '      const art = self.artFacing;',
      '      self.flipX = (p.face < 0) !== (Math.cos(art * Math.PI / 180) < -0.01);',
      '    }',
      '  }',
    ),
    ticked(s, 'anims') && lines(
      '  // 🎞 its animations, when it has them (a sprite sheet\'s, a live 3D model\'s): changed as it goes from idle to run,',
      '  // jump or fall -- so one your blocks play stays until then',
      '  {',
      '    const sp = self.obj.sprite;',
      '    const names = sp.shape === \'sheet\' && sp.sheet ? sp.sheet.anims.map((a) => a.name) : sp.shape === \'model\' && sp.model ? sp.model.anims || [] : [];',
      '    const look = ground ? (Math.abs(self.hspeed) > 0.3 ? \'run\' : \'idle\') : self.vspeed < 0 ? \'jump\' : \'fall\';',
      '    if (names.length && look !== p.look) {',
      '      p.look = look;',
      '      // (its own name for it: exactly, then one with it in it -- "Run", "run_fast"; a walk will do for a run, a',
      '      // stand for idle, a jump for a fall)',
      '      const find = (...ws) => {',
      '        for (const wd of ws) { const n = names.find((m) => m.toLowerCase() === wd); if (n) return n; }',
      '        for (const wd of ws) { const n = names.find((m) => m.toLowerCase().includes(wd)); if (n) return n; }',
      '        return null;',
      '      };',
      '      const name = look === \'run\' ? find(\'run\', \'walk\') : look === \'idle\' ? find(\'idle\', \'stand\') : look === \'jump\' ? find(\'jump\') : find(\'fall\', \'jump\');',
      '      if (name) self.playAnim(name);',
      '      // (a 3D model with none of its own: back to walking as it moves, standing as it stops)',
      '      else if (sp.shape === \'model\' && (look === \'run\' || look === \'idle\')) self.playAnim(\'\');',
      '    }',
      '  }',
    ),
    '}',
  );
}

/** Its own blocks that do what it does (they'd fight it): their names, for the card's warning. */
function ownBlocksThatFight(s: Settings, obj: ObjectDef): string[] {
  const used = new Set<string>();
  for (const e of obj.events) if (!e.off) for (const a of liveActions(e.actions)) used.add(a.block);
  const player = playerOf(s);
  return [
    used.has('gravity') && 'Set gravity',
    player && (used.has('joySpeed') || used.has('joystick') || used.has('walkJoystick')) && 'Walk with joystick',
    player && used.has('jump2d') && 'Jump (if standing)',
    ticked(s, 'turn') && used.has('flipToMove') && 'Flip to face movement',
  ].filter((x): x is string => !!x);
}

export const platformer: BehaviourDef = {
  id: 'platformer',
  icon: '🦘',
  name: 'Platformer character',
  group: '🏃 Moving',
  what: 'Runs and jumps on solid tiles and 🧱 Platforms: gravity, a run that speeds up and slows down, jumps as high as you say.',
  words: 'platformer platform jump run gravity fall mario side view side scroller coyote buffer double jump air jump hop ledge land ground solid tiles player character controls',
  help: [
    'It runs and jumps on solid tiles and on 🧱 Platforms. The left joystick (on a phone, a thumb on the left of the screen), the arrow keys or A / D run; Space, ⬆, W, a controller’s A, a tap on the right half of the screen, or the 🎮 Jump action jump.',
    'Its run speed, how quickly it gets going and stops, and how high it jumps (in pixels: with 40 px tiles, 140 is three and a half) are yours to set. Let go of the jump early for a shorter hop. Coyote time: a jump still works a moment after it runs off a ledge. The jump buffer: one pressed just before it lands still happens. Extra jumps in the air: 1 is a double jump.',
    'Its speed is its own (self.hspeed, self.vspeed) and gravity is the game’s (self.gravity), so your blocks can change them — a stomp’s bounce, a spring. It never passes through a floor, however fast it falls, and it never gets stuck in a wall.',
    'It turns to face the way it runs, and plays its run, jump, fall and idle animations when its sprite sheet or 3D model has them (a walk will do for a run, a stand for idle).',
    'It sends this copy 📨 jumped, landed and fell off (it left the ground without jumping): add those events with one tap. self.onGround, onWall and onCeiling are set for your blocks (“Only continue if it’s standing on a solid tile…”).',
    'Untick 🎮 The player moves it for an enemy or a helper: your blocks set its speed across, and ⬆ Jump (if standing) jumps it; it still falls, lands, stands on platforms and rides them.',
    '🧱 Platform on another node makes it a floor: solid, or jump-through (⬇ down + jump drops through one that lets it). One that moves carries whatever stands on it. For side-view rooms (not 3D).',
  ],
  settings: [
    { key: 'player', label: '🎮 The player moves it (joystick, keys, taps)', kind: 'bool', default: true, hint: 'Untick for an enemy or a helper: your blocks set its speed across (Set speed) and jump it (⬆ Jump, if standing).' },
    { key: 'speed', label: 'Run speed (px a frame)', kind: 'number', default: 4, min: 0.5, max: 30, shown: playerOf },
    { key: 'accel', label: 'Gets to full speed in (s)', kind: 'number', default: 0.1, min: 0, max: 3, shown: playerOf, hint: '0: at once.' },
    { key: 'decel', label: 'Stops in (s)', kind: 'number', default: 0.08, min: 0, max: 3, shown: playerOf, hint: 'From full speed, once it’s let go. 0: at once.' },
    { key: 'jump', label: 'Jump height (px)', kind: 'number', default: 140, min: 4, max: 3000, shown: playerOf, hint: 'How high its feet go with a full jump (with 40 px tiles, 140 is three and a half).' },
    { key: 'hop', label: 'A shorter hop when the jump is let go early', kind: 'bool', default: true, shown: playerOf },
    { key: 'air', label: 'Extra jumps in the air', kind: 'number', default: 0, min: 0, max: 10, shown: playerOf, hint: '0: none. 1: a double jump.' },
    { key: 'coyote', label: 'Coyote time (s)', kind: 'number', default: 0.1, min: 0, max: 1, shown: playerOf, hint: 'A jump still works this long after it runs off a ledge.' },
    { key: 'buffer', label: 'Jump buffer (s)', kind: 'number', default: 0.12, min: 0, max: 1, shown: playerOf, hint: 'A jump pressed this long before it lands still happens.' },
    { key: 'gravity', label: 'Gravity', kind: 'number', default: 0.7, min: 0.05, max: 5, hint: 'How hard it’s pulled down: speed it gains every frame (the Platformer template’s is 0.55).' },
    { key: 'fall', label: 'Fastest fall (px a frame)', kind: 'number', default: 14, min: 1, max: 60, hint: 'Gravity speeds its fall up to this, and no more. However fast, it never falls through a floor.' },
    { key: 'keys', label: 'Jumps with Space, ⬆, W (a controller’s A)', kind: 'bool', default: true, shown: playerOf },
    { key: 'tap', label: 'Jumps with a tap on the right half of the screen', kind: 'bool', default: true, shown: playerOf, hint: 'The left of the screen is the joystick.' },
    { key: 'action', label: 'Jumps with the 🎮 action', kind: 'text', default: 'Jump', blank: 'none', shown: playerOf, hint: 'Game tab › 🎮 Actions: its keys and its on-screen button jump too. Blank: none.' },
    { key: 'turn', label: 'Turns to face the way it runs', kind: 'bool', default: true },
    { key: 'anims', label: 'Plays its run / jump / fall / idle animations (when it has them)', kind: 'bool', default: true },
    { key: 'edges', label: 'Can’t walk off the room’s left and right edges', kind: 'bool', default: true },
  ],
  summary: (s) => playerOf(s)
    ? [`runs ${lit(speedOf(s))}`, `jumps ${lit(jumpOf(s))} px`, airOf(s) ? `${airOf(s)} extra jump${airOf(s) === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ')
    : '🧩 moved by its blocks · falls and lands',
  warn: (s, obj) => {
    if (obj.gui) return '📌 It stays on the screen: a platformer character belongs in the room.';
    if (obj.grid) return '🔲 It’s a board: a board can’t run and jump.';
    if (playerOf(s) && !jumps(s)) return 'It never jumps: tick a way to jump (Space, ⬆, W, or a tap), or name a 🎮 action.';
    const fight = ownBlocksThatFight(s, obj);
    if (fight.length) return `Its own blocks do this too (${fight.join(', ')}): switch them off, or they fight it.`;
    return null;
  },
  events: (s) => {
    const player = playerOf(s);
    return [
      event('create', [code(createCode(s))]),
      ...(player && ticked(s, 'tap') ? [event('tapScreen', [code(TAP_CODE)])] : []),
      ...(player ? [event('step', [code(stepCode(s))])] : []),
      event('stepEnd', [code(stepEndCode(s))]),
    ];
  },
  optional: [
    { key: 'jumped', icon: '🦘', label: 'When it jumps', help: 'Each jump it makes (an extra one in the air too): a sound, a puff of dust.', shown: playerOf, make: () => messageEvent('jumped', '🦘 Platformer character sends "jumped" to this copy each time it jumps (in the air too).\nYour blocks go under this line.') },
    { key: 'landed', icon: '🛬', label: 'When it lands', help: 'It comes down onto a floor or a platform: a thud, dust, a shake.', make: () => messageEvent('landed', '🦘 Platformer character sends "landed" to this copy when it comes down onto something.\nYour blocks go under this line.') },
    { key: 'fellOff', icon: '⤵️', label: 'When it falls off', help: 'It left the ground without jumping: off an edge, down through a jump-through platform, or what it stood on went.', make: () => messageEvent('fell off', '🦘 Platformer character sends "fell off" to this copy when it leaves the ground without jumping\n(off an edge, down through a jump-through platform, or what it stood on went). Your blocks go under this line.') },
  ],
};
