// behaviours/moveAbilities.ts
// ------------------------------------------------------------
// 💨 MOVE ABILITIES: extras for a character the player already moves with 🦘 Platformer character or 🕹 Top-down
// movement -- each one its own tick box, so a game takes only what it wants:
//   💨 Dash            a burst of speed over a distance, by a key, the 🎮 Dash action or a swipe; a cooldown; and for
//                      the length of the dash self.vars.dashing is true (check it in "When touching" to ignore hits)
//   🦘 Double jump     extra jumps in the air                                                  (platformer)
//   🧗 Wall jump       jump off a wall it's pressed against, kicked away from it; slides slowly down it (platformer)
//   ⏱ Coyote time      a jump still works a moment after it runs off a ledge                  (platformer)
//   🏃 Sprint          faster while a key is held, paid for from a stamina variable that runs down and refills (top-down)
//
// PUT IT BELOW THE MOVEMENT BEHAVIOUR on the node (events run in the order listed): it changes the speed the
// movement behaviour has just set, before the game moves the copy (the same way ☠ Status effects does).
//
// SPEED -- THE CONVENTION: self.vars.speedScale (☠ Status effects writes it: 1 normal, slow < 1, haste > 1, frozen
// 0). With "Slowed, hurried and frozen by speedScale" ticked, a dash's speed and a sprint's are multiplied by it
// and nothing dashes or sprints while it is 0. Untick it when ☠ Status effects below this has "Scale its speed"
// ticked (it would scale them a second time).
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created             what it keeps (self.vars._mv), self.vars.dashing, the stamina variables
//   👉 When swiped              (only with a swipe dash) which way
//   🔁 Every frame              dash, jumps in the air, wall slide, sprint and its stamina
//   🌇 Every frame, last        gives a sprint's speed back (so the movement behaviour never sees it as a knockback)
//
// Variables it keeps on the copy, to read anywhere ({Player.dashing}): dashing (true while it dashes), dashCooldown
// (seconds until the next dash), stamina and staminaMax (names are settings), sprinting, wallSliding.
// It tells this copy 📨 "dashed", "air jumped", "wall jumped" and "out of breath".
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

const ticked = (s: Settings, key: string) => s[key] === undefined || bool(s[key]);
const on = (s: Settings, key: string, dflt: boolean) => (s[key] === undefined ? dflt : bool(s[key]));

const dashOn = (s: Settings) => on(s, 'dash', true);
const doubleOn = (s: Settings) => on(s, 'doubleJump', false);
const wallOn = (s: Settings) => on(s, 'wallJump', false);
const coyoteOn = (s: Settings) => on(s, 'coyote', true);
const sprintOn = (s: Settings) => on(s, 'sprint', false);

const dashKey = (s: Settings) => (s.dashKey === undefined ? 'X' : text(s.dashKey));
const dashAction = (s: Settings) => (s.dashAction === undefined ? 'Dash' : text(s.dashAction));
const dashDist = (s: Settings) => num(s.dashDist, 120, 10, 2000);
const dashTime = (s: Settings) => num(s.dashTime, 0.15, 0.03, 2);
const dashCool = (s: Settings) => num(s.dashCool, 0.6, 0, 30);
const airJumps = (s: Settings) => Math.round(num(s.airJumps, 1, 1, 10));
const airHeight = (s: Settings) => num(s.airHeight, 110, 4, 3000);
const wallPush = (s: Settings) => num(s.wallPush, 5, 0, 30);
const wallSlide = (s: Settings) => num(s.wallSlide, 2, 0, 30);
const coyoteTime = (s: Settings) => num(s.coyoteTime, 0.15, 0, 1);
const sprintKey = (s: Settings) => (s.sprintKey === undefined ? 'Shift' : text(s.sprintKey));
const sprintAction = (s: Settings) => (s.sprintAction === undefined ? 'Sprint' : text(s.sprintAction));
const sprintMult = (s: Settings) => num(s.sprintMult, 1.6, 1, 5);
const staminaMax = (s: Settings) => num(s.staminaMax, 100, 1, 100000);
const drain = (s: Settings) => num(s.drain, 25, 0, 10000);
const regen = (s: Settings) => num(s.regen, 15, 0, 10000);
const regenDelay = (s: Settings) => num(s.regenDelay, 0.8, 0, 30);
/** A variable's name as it's kept (letters, digits, underscores). */
const varName = (v: unknown, fallback: string) => (text(v as never).replace(/[^\w]+/g, '_').replace(/^(\d)/, '_$1') || fallback);
const staminaVar = (s: Settings) => varName(s.staminaVar, 'stamina');

/** The keys that jump (the same as 🦘 Platformer character's). */
const JUMP_KEYS = ['Space', 'Up', 'W', 'Pad A'];

const keyOrAction = (fn: 'pressed' | 'held', key: string, action: string) => [
  ...(key ? [fn === 'pressed' ? `game.keyPressed(${q(key)})` : `game.keyHeld(${q(key)})`] : []),
  ...(action ? [fn === 'pressed' ? `game.actionPressed(${q(action)})` : `game.action(${q(action)})`] : []),
];

function createCode(s: Settings): string {
  const sv = staminaVar(s);
  return lines(
    '// 💨 Move abilities: what it keeps (self.vars._mv) and the variables your blocks can read',
    '//   ready, until  when the next dash may start, and when the one going ends        dx, dy  the way it dashes',
    '//   fx, fy        the way it was last pushed (a dash with no push goes that way)    g0      its gravity before a dash',
    '//   groundAt      when it last stood on something       airJumps  extra jumps used since       airDashed  dashed in the air',
    '//   lockUntil, lockH  a wall jump holds its speed away from the wall for a moment   prevV  its fall speed last frame',
    '//   tired, lastSprint, scaled  (sprint) out of breath, when it last sprinted, and the speed it gave back later',
    'self.vars._mv = {',
    '  ready: 0, until: 0, dx: 1, dy: 0, g0: null, fx: 1, fy: 0, groundAt: -1e9, airJumps: 0, airDashed: false,',
    '  lockUntil: 0, lockH: 0, prevV: 0, tired: false, lastSprint: -1e9, scaled: null, swipeNew: false, swipeDir: \'\',',
    '};',
    dashOn(s) && lines('self.vars.dashing = false;', 'self.vars.dashCooldown = 0;'),
    wallOn(s) && 'self.vars.wallSliding = false;',
    sprintOn(s) && lines(
      `// 🏃 stamina: full to start (${lit(staminaMax(s))}); the bar of 📊 Status bars can show self.vars.${sv}`,
      `self.vars.${sv}Max = ${lit(staminaMax(s))};`,
      `self.vars.${sv} = ${lit(staminaMax(s))};`,
      'self.vars.sprinting = false;',
    ),
  );
}

/** 👉 When swiped: which way (a swipe dash reads it in the every-frame event). */
const SWIPE_CODE = lines(
  '// 💨 Move abilities: a swipe is a dash that way (the every-frame event reads this)',
  'if (self.vars._mv) {',
  '  self.vars._mv.swipeNew = true;',
  '  self.vars._mv.swipeDir = game.swipe;',
  '}',
);

function stepCode(s: Settings): string {
  const scaled = ticked(s, 'scale');
  const dashPress = keyOrAction('pressed', dashKey(s), dashAction(s));
  const jumpPress = [...keyOrAction('pressed', '', ''), ...JUMP_KEYS.map((k) => `game.keyPressed('${k}')`), ...(text(s.jumpAction ?? 'Jump') ? [`game.actionPressed(${q(text(s.jumpAction ?? 'Jump'))})`] : [])];
  const sprintHeld = keyOrAction('held', sprintKey(s), sprintAction(s));
  const sv = staminaVar(s);
  const jumpGo = (name: string, extra: string[] = []) => lines(
    `// ${name}: up fast enough to rise ${lit(airHeight(s))} px (the game's gravity is added every frame before it moves)`,
    `const g = self.gravity > 0 ? self.gravity : 0.7, k = f;`,
    `self.vspeed = -(g * k + Math.sqrt(g * g * k * k + 8 * g * ${lit(airHeight(s))})) / 2;`,
    'if (p) {',
    '  p.jumping = true;',
    '  p.cut = false;',
    '  p.ground = false;',
    '  p.groundAt = -1e9;',
    '  p.pressAt = -1e9;',
    '}',
    ...extra,
  );
  return lines(
    '// 💨 Move abilities: dash, jumps in the air, wall slide and sprint',
    '// (nothing while ✋ it\'s dragged, it follows a 🛤 path, rides on something or is carried, or in a 3D room)',
    'if (self.vars._mv && !self.dragging && !self.path && !self.attachedTo && !self.carriedBy && !game.is3d) {',
    '  const m = self.vars._mv, now = game.time, dt = game.dt, f = Math.max(0.0001, dt * 60);',
    '  const p = self.vars._plat || null;        // set on a 🦘 platformer character',
    '  const side = !!p;                         // side view: it dashes across and jumps; top-down: any way, no jumps',
    scaled
      ? '  const scale = typeof self.vars.speedScale === \'number\' ? Math.max(0, self.vars.speedScale) : 1; // ☠ Status effects\' convention'
      : '  const scale = 1;',
    '  const ground = !side || !!self.onGround;',
    '  if (ground) {',
    '    m.groundAt = now;',
    '    m.airJumps = 0;',
    '    m.airDashed = false;',
    '  }',
    '  // the way it\'s pushed (and the way it last was: a dash with no push goes that way)',
    '  {',
    '    const jx = game.joy.x, jy = game.joy.y, push = Math.hypot(jx, jy);',
    '    if (side) {',
    '      if (Math.abs(jx) > 0.3) { m.fx = Math.sign(jx); m.fy = 0; }',
    '      else if (p && !m.fx) m.fx = p.face || 1;',
    '    } else if (push > 0.3) {',
    '      m.fx = jx / push;',
    '      m.fy = jy / push;',
    '    }',
    '  }',
    dashOn(s) && lines(
      '  // ---- 💨 dash',
      '  const swipeNow = m.swipeNew;',
      '  m.swipeNew = false; // (a swipe is used or lost within the frame)',
      '  if (self.vars.dashing) {',
      '    // going: its speed set every frame (the movement behaviour set its own before this)',
      `    const sp = ${lit(dashDist(s))} / (${lit(dashTime(s))} * 60) * scale;`,
      '    self.hspeed = m.dx * sp;',
      '    self.vspeed = side ? 0 : m.dy * sp;',
      '    if (now >= m.until) {',
      '      // over: it stops (the movement behaviour speeds it up again); the cooldown starts',
      '      self.vars.dashing = false;',
      '      if (side && m.g0 !== null) { self.gravity = m.g0; m.g0 = null; }',
      '      self.hspeed = 0;',
      '      self.vspeed = 0;',
      `      m.ready = now + ${lit(dashCool(s))};`,
      '    }',
      '  } else {',
      '    // 👉 a swipe this frame (across only, in side view)',
      '    let sx = 0, sy = 0, swiped = false;',
      ticked(s, 'dashSwipe') && lines(
        '    if (swipeNow) {',
        '      sx = m.swipeDir === \'right\' ? 1 : m.swipeDir === \'left\' ? -1 : 0;',
        '      sy = m.swipeDir === \'down\' ? 1 : m.swipeDir === \'up\' ? -1 : 0;',
        '      swiped = side ? sx !== 0 : (sx !== 0 || sy !== 0);',
        '    }',
      ),
      `    const pressed = swiped${dashPress.length ? ' || ' + dashPress.join(' || ') : ''};`,
      `    const may = now >= m.ready && scale > 0${on(s, 'dashAir', true) ? ' && (ground || !m.airDashed)' : ' && ground'};`,
      '    if (pressed && may) {',
      '      // which way: the swipe\'s, else the push\'s, else the way it last went',
      '      let dx = swiped ? sx : m.fx, dy = swiped ? sy : m.fy;',
      '      if (side) { dx = Math.sign(dx) || 1; dy = 0; }',
      '      else { const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; }',
      '      m.dx = dx;',
      '      m.dy = dy;',
      `      m.until = now + ${lit(dashTime(s))};`,
      '      self.vars.dashing = true;',
      '      if (!ground) m.airDashed = true;',
      ticked(s, 'dashFloat') && '      if (side && m.g0 === null) { m.g0 = self.gravity; self.gravity = 0; } // no fall while it dashes',
      `      const sp = ${lit(dashDist(s))} / (${lit(dashTime(s))} * 60) * scale;`,
      '      self.hspeed = dx * sp;',
      '      self.vspeed = side ? 0 : dy * sp;',
      '      game.send(\'dashed\', self);',
      '    }',
      '  }',
      `  self.vars.dashCooldown = Math.max(0, Math.round((m.ready - now) * 100) / 100);`,
    ),
    (doubleOn(s) || wallOn(s) || coyoteOn(s)) && lines(
      '  // ---- 🦘 jumps beyond the platformer\'s own: coyote time, wall jump, double jump (side view only)',
      '  if (side) {',
      `  const jumpedNow = self.vspeed < m.prevV - 1; // (the platformer's own jump this frame: a faster rise than gravity gives)`,
      `  const pressed = ${jumpPress.join(' || ')} || (p.pressAt === now);`,
      `  const dashing = ${dashOn(s) ? 'self.vars.dashing' : 'false'};`,
      '  if (pressed && !jumpedNow && !ground && !dashing && scale > 0) {',
      '    // (taking the platformer\'s own press: its buffer won\'t jump again when it lands)',
      wallOn(s) && lines(
        '    if (self.onWall) {',
        '      // 🧗 off the wall: up, and away from it (the way it\'s pushed, else the way it faces, is toward it)',
        '      const toward = Math.abs(game.joy.x) > 0.3 ? Math.sign(game.joy.x) : (p.face || 1);',
        indentJump(jumpGo('🧗 wall jump', [
          `m.lockH = -toward * ${lit(wallPush(s))};`,
          'self.hspeed = m.lockH;',
          'm.lockUntil = now + 0.18;',
          'm.airJumps = 0;',
          'game.send(\'wall jumped\', self);',
        ]), '      '),
        '    } else',
      ),
      coyoteOn(s) && lines(
        `    if (self.vspeed >= 0 && !p.jumping && now - m.groundAt <= ${lit(coyoteTime(s))}) {`,
        '      // ⏱ coyote time: it just ran off a ledge',
        indentJump(jumpGo('⏱ coyote jump', ['m.groundAt = -1e9;']), '      '),
        '    } else',
      ),
      doubleOn(s) && lines(
        `    if (m.airJumps < ${airJumps(s)}) {`,
        indentJump(jumpGo('🦘 jump in the air', ['m.airJumps += 1;', 'game.send(\'air jumped\', self);']), '      '),
        '    } else',
      ),
      '    { /* nothing: the platformer\'s own buffer may still use this press when it lands */ }',
      '  }',
      wallOn(s) && lines(
        '  // a wall jump holds its kick away from the wall for a moment (the platformer would run it back at once)',
        '  if (now < m.lockUntil) self.hspeed = m.lockH;',
        '  // 🧗 pushed against a wall in the air and falling: it slides down slowly',
        `  const sliding = !ground && !!self.onWall && Math.abs(game.joy.x) > 0.3 && self.vspeed > ${lit(wallSlide(s))} - (self.gravity || 0) + 1e-6 && !dashing;`,
        `  if (sliding) self.vspeed = Math.max(0, ${lit(wallSlide(s))} - (self.gravity || 0)); // gravity is added after, so the cap is the real slide speed`,
        '  self.vars.wallSliding = sliding;',
      ),
      '  m.prevV = self.vspeed;',
      '  }',
    ),
    sprintOn(s) && lines(
      '  // ---- 🏃 sprint: faster while the key is held and there is stamina; refills after a rest',
      `  const max = ${lit(staminaMax(s))};`,
      `  let st = typeof self.vars.${sv} === 'number' ? self.vars.${sv} : max;`,
      `  const moving = Math.hypot(self.hspeed, side ? 0 : self.vspeed) > 0.05;`,
      `  const held = ${sprintHeld.length ? sprintHeld.join(' || ') : 'false'};`,
      `  const busy = ${dashOn(s) ? 'self.vars.dashing' : 'false'};`,
      '  const go = held && moving && !m.tired && st > 0 && scale > 0 && !busy;',
      '  if (go) {',
      '    m.scaled = { h: self.hspeed, v: self.vspeed };',
      `    const mult = ${lit(sprintMult(s))} * scale;`,
      '    self.hspeed *= mult;',
      '    if (!side) self.vspeed *= mult;',
      '    m.scaled.sh = self.hspeed;',
      '    m.scaled.sv = self.vspeed;',
      `    st = Math.max(0, st - ${lit(drain(s))} * dt);`,
      '    m.lastSprint = now;',
      '    if (st <= 0) {',
      '      m.tired = true; // out of breath: no sprint until a quarter is back',
      '      game.send(\'out of breath\', self);',
      '    }',
      `  } else if (now - m.lastSprint >= ${lit(regenDelay(s))}) {`,
      `    st = Math.min(max, st + ${lit(regen(s))} * dt);`,
      '    if (m.tired && st >= max * 0.25) m.tired = false;',
      '  }',
      `  self.vars.${sv} = st;`,
      '  self.vars.sprinting = go;',
    ),
    '}',
  );
}

/** A jump's lines, shifted in (they are written flat above). */
function indentJump(block: string, pad: string): string {
  return block.split('\n').map((l) => (l.trim() ? pad + l : l)).join('\n');
}

/** 🌇 The end of the frame: a sprint's speed given back. */
const STEP_END_CODE = lines(
  '// 🏃 Move abilities: the speed a sprint added is given back, so the movement behaviour never reads it as a knockback',
  '// (only if nothing else changed the speed since: a wall that stopped it stays stopped)',
  'if (self.vars._mv && self.vars._mv.scaled) {',
  '  const sc = self.vars._mv.scaled;',
  '  if (self.hspeed === sc.sh) self.hspeed = sc.h;',
  '  if (self.vspeed === sc.sv) self.vspeed = sc.v;',
  '  self.vars._mv.scaled = null;',
  '}',
);

export const moveAbilities: BehaviourDef = {
  id: 'moveAbilities',
  icon: '💨',
  name: 'Move abilities',
  group: '🏃 Moving',
  what: 'Extras for a character the player moves: dash, double jump, wall jump, coyote time and a sprint with stamina — each one its own tick box.',
  words: 'dash dodge roll double jump air jump wall jump wall slide wall cling coyote time sprint run faster stamina energy breath invulnerable invincible dashing swipe cooldown celeste hollow knight ability abilities movement extras',
  help: [
    'Put it BELOW 🦘 Platformer character or 🕹 Top-down movement on the node: it changes the speed they have just set, before the game moves the copy. Tick only the abilities you want.',
    '💨 Dash: a burst of speed over a distance you give, by a key, the 🎮 Dash action or a swipe, then a cooldown. It goes the way it is pushed (or the way it last went; a platformer dashes across). While it dashes self.vars.dashing is true: in “When touching” add “Only continue if Dashing is false” and it takes no hits. In a platformer it can float (no gravity) for the dash, and dash once in the air until it lands.',
    '🦘 Double jump, 🧗 wall jump and ⏱ coyote time are for a 🦘 platformer character. A wall jump kicks it up and away from the wall it is pressed against and it slides slowly down walls. Leave the platformer’s own “Extra jumps in the air” and coyote time at 0 when you use these (or they jump twice).',
    '🏃 Sprint (top-down, or a platformer’s run): faster while the key or the 🎮 Sprint action is held, paid for from a stamina variable that runs down while it sprints and refills after a rest. Out of breath, it can’t sprint until a quarter is back. self.vars.stamina and staminaMax work with 📊 Status bars.',
    'Speed convention: with ⏱ speedScale ticked, dash and sprint speeds are multiplied by the speedScale ☠ Status effects keeps (frozen: no dash or sprint). Untick it if ☠ Status effects below this already has “Scale its speed” ticked.',
    'It sends this copy 📨 dashed, air jumped, wall jumped and out of breath.',
  ],
  settings: [
    { key: 'dash', label: '💨 Dash', kind: 'bool', default: true },
    { key: 'dashKey', label: 'Dashes with the key', kind: 'text', default: 'X', blank: 'none', shown: dashOn },
    { key: 'dashAction', label: 'Dashes with the 🎮 action', kind: 'text', default: 'Dash', blank: 'none', shown: dashOn, hint: 'Game tab › 🎮 Actions: its keys and its on-screen button dash too. Blank: none.' },
    { key: 'dashSwipe', label: 'Dashes with a swipe (the way it’s swiped)', kind: 'bool', default: false, shown: dashOn },
    { key: 'dashDist', label: 'Dash distance (px)', kind: 'number', default: 120, min: 10, max: 2000, shown: dashOn },
    { key: 'dashTime', label: 'Dash takes (s)', kind: 'number', default: 0.15, min: 0.03, max: 2, shown: dashOn, hint: 'Shorter is snappier. It is invulnerable (self.vars.dashing) for this long.' },
    { key: 'dashCool', label: 'Cooldown (s)', kind: 'number', default: 0.6, min: 0, max: 30, shown: dashOn, hint: 'From the end of a dash. self.vars.dashCooldown counts it down.' },
    { key: 'dashAir', label: 'Can dash in the air (once, until it lands)', kind: 'bool', default: true, shown: dashOn },
    { key: 'dashFloat', label: 'No gravity while it dashes (platformer)', kind: 'bool', default: true, shown: dashOn },
    { key: 'doubleJump', label: '🦘 Double jump (platformer)', kind: 'bool', default: false },
    { key: 'airJumps', label: 'Extra jumps in the air', kind: 'number', default: 1, min: 1, max: 10, shown: doubleOn },
    { key: 'wallJump', label: '🧗 Wall jump and wall slide (platformer)', kind: 'bool', default: false },
    { key: 'wallPush', label: 'Kicked away from the wall (px a frame)', kind: 'number', default: 5, min: 0, max: 30, shown: wallOn },
    { key: 'wallSlide', label: 'Slides down a wall at most (px a frame)', kind: 'number', default: 2, min: 0, max: 30, shown: wallOn, hint: 'While pushed against it and falling.' },
    { key: 'coyote', label: '⏱ Coyote time (platformer)', kind: 'bool', default: true },
    { key: 'coyoteTime', label: 'A jump still works for (s) after a ledge', kind: 'number', default: 0.15, min: 0, max: 1, shown: coyoteOn },
    { key: 'airHeight', label: 'Height of a jump in the air (px)', kind: 'number', default: 110, min: 4, max: 3000, shown: (s) => doubleOn(s) || wallOn(s) || coyoteOn(s), hint: 'How high its feet go with a jump from the wall, the air or just after a ledge.' },
    { key: 'jumpAction', label: 'Jumps with the 🎮 action (besides Space, ⬆, W)', kind: 'text', default: 'Jump', blank: 'none', shown: (s) => doubleOn(s) || wallOn(s) || coyoteOn(s) },
    { key: 'sprint', label: '🏃 Sprint with stamina', kind: 'bool', default: false },
    { key: 'sprintKey', label: 'Sprints while the key is held', kind: 'text', default: 'Shift', blank: 'none', shown: sprintOn },
    { key: 'sprintAction', label: 'Sprints with the 🎮 action', kind: 'text', default: 'Sprint', blank: 'none', shown: sprintOn },
    { key: 'sprintMult', label: 'Sprint is this many times faster', kind: 'number', default: 1.6, min: 1, max: 5, shown: sprintOn },
    { key: 'staminaVar', label: 'Stamina variable', kind: 'text', default: 'stamina', shown: sprintOn, hint: 'Also kept as its name + Max (stamina, staminaMax).' },
    { key: 'staminaMax', label: 'Stamina when full', kind: 'number', default: 100, min: 1, max: 100000, shown: sprintOn },
    { key: 'drain', label: 'Sprinting uses (a second)', kind: 'number', default: 25, min: 0, max: 10000, shown: sprintOn },
    { key: 'regen', label: 'Resting refills (a second)', kind: 'number', default: 15, min: 0, max: 10000, shown: sprintOn },
    { key: 'regenDelay', label: 'Starts to refill after (s)', kind: 'number', default: 0.8, min: 0, max: 30, shown: sprintOn },
    { key: 'scale', label: '⏱ Slowed, hurried and frozen by speedScale', kind: 'bool', default: true, hint: 'The convention of ☠ Status effects. Untick when it already scales the speed below this.' },
  ],
  summary: (s) => [
    dashOn(s) && `dash ${lit(dashDist(s))} px`,
    doubleOn(s) && (airJumps(s) === 1 ? 'double jump' : `${airJumps(s)} air jumps`),
    wallOn(s) && 'wall jump',
    coyoteOn(s) && 'coyote',
    sprintOn(s) && `sprint ×${lit(sprintMult(s))}`,
  ].filter(Boolean).join(' · ') || 'nothing ticked',
  warn: (s, obj) => {
    if (!dashOn(s) && !doubleOn(s) && !wallOn(s) && !coyoteOn(s) && !sprintOn(s)) return 'Nothing is ticked: tick an ability.';
    if (obj.gui) return '📌 It stays on the screen: these belong on a character in the room.';
    if (dashOn(s) && !dashKey(s) && !dashAction(s) && !ticked(s, 'dashSwipe')) return 'It never dashes: give it a key, a 🎮 action or a swipe.';
    if (sprintOn(s) && !sprintKey(s) && !sprintAction(s)) return 'It never sprints: give it a key or a 🎮 action.';
    return null;
  },
  events: (s) => {
    const swipe = dashOn(s) && ticked(s, 'dashSwipe');
    return [
      event('create', [code(createCode(s))]),
      ...(swipe ? [event('swipe', [code(SWIPE_CODE)], 'any')] : []),
      event('step', [code(stepCode(s))]),
      ...(sprintOn(s) ? [event('stepEnd', [code(STEP_END_CODE)])] : []),
    ];
  },
  optional: [
    { key: 'dashed', icon: '💨', label: 'When it dashes', help: 'Each dash it starts: a whoosh, an afterimage, a shake.', shown: dashOn, make: () => messageEvent('dashed', '💨 Move abilities sends "dashed" to this copy when a dash starts.\nYour blocks go under this line.') },
    { key: 'airJumped', icon: '🦘', label: 'When it jumps in the air', help: 'An extra jump in the air: a puff under its feet.', shown: doubleOn, make: () => messageEvent('air jumped', '🦘 Move abilities sends "air jumped" to this copy on an extra jump in the air.\nYour blocks go under this line.') },
    { key: 'wallJumped', icon: '🧗', label: 'When it jumps off a wall', help: 'A wall jump: dust on the wall.', shown: wallOn, make: () => messageEvent('wall jumped', '🧗 Move abilities sends "wall jumped" to this copy when it jumps off a wall.\nYour blocks go under this line.') },
    { key: 'outOfBreath', icon: '😮‍💨', label: 'When it runs out of breath', help: 'Stamina hit empty while sprinting: a pant, a wobble.', shown: sprintOn, make: () => messageEvent('out of breath', '😮‍💨 Move abilities sends "out of breath" to this copy when its stamina runs out sprinting.\nYour blocks go under this line.') },
  ],
};
