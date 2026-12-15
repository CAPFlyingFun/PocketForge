// scripts/test-move-abilities.mts
// 💨 Tests for the move abilities behaviour, without a browser:  npx tsx scripts/test-move-abilities.mts
import assert from 'node:assert/strict';
import { moveAbilities } from '../src/behaviours/moveAbilities.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}

const compile = (def: EventDef) => new Function('self', 'game', 'other',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, o: unknown) => void;

const DEFAULTS = Object.fromEntries(moveAbilities.settings.map((d) => [d.key, d.default]));

/** A character (a platformer one when `plat`), with the behaviour's events; `step()` is one frame at 60 a second. */
function world(settings: Record<string, any> = {}, plat = true, selfVars: Record<string, any> = {}) {
  const s = { ...DEFAULTS, ...settings };
  const evs = moveAbilities.events(s, {} as never);
  const by = (t: string) => evs.find((e) => e.type === t);
  const sent: string[] = [];
  const keys = new Set<string>(), pressed = new Set<string>(), actions = new Set<string>(), actionsPressed = new Set<string>();
  const self: any = {
    x: 0, y: 0, w: 20, h: 20, hspeed: 0, vspeed: 0, gravity: plat ? 0.7 : 0, onGround: true, onWall: false,
    dragging: false, path: null, attachedTo: null, carriedBy: null, vars: { ...selfVars },
  };
  if (plat) self.vars._plat = { face: 1, pressAt: -1e9, jumping: false, ground: true, groundAt: 0 };
  const game: any = {
    dt: 1 / 60, time: 0, is3d: false, vars: {}, names: {}, joy: { x: 0, y: 0 }, swipe: '',
    keyPressed: (k: string) => pressed.has(k), keyHeld: (k: string) => keys.has(k),
    action: (a: string) => actions.has(a), actionPressed: (a: string) => actionsPressed.has(a),
    send: (m: string) => sent.push(m),
  };
  compile(by('create')!)(self, game, null);
  const run = (type: string) => { const e = by(type); if (e) compile(e)(self, game, null); };
  /** One frame: the game's gravity and move after the events, as the game does. */
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      run('step');
      // (the game: gravity, then the move)
      if (self.gravity) self.vspeed += self.gravity * game.dt * 60;
      self.x += self.hspeed * game.dt * 60;
      self.y += self.vspeed * game.dt * 60;
      run('stepEnd');
      pressed.clear(); actionsPressed.clear();
      game.time += game.dt;
    }
  };
  return { self, game, step, run, sent, keys, pressed, actions, actionsPressed, v: self.vars };
}

test('every setting at its edges compiles', () => {
  for (const bad of ['', 'x', -5, 99999, false, true]) {
    for (const d of moveAbilities.settings) {
      const s: Record<string, any> = { ...DEFAULTS, dash: true, doubleJump: true, wallJump: true, coyote: true, sprint: true, dashSwipe: true, [d.key]: bad };
      for (const e of moveAbilities.events(s, {} as never)) compile(e);
    }
  }
});

test('dash: goes the distance in the time, invulnerable meanwhile, then a cooldown', () => {
  const w = world({ dashDist: 120, dashTime: 0.2, dashCool: 1 }, false);
  w.step(2);
  assert.equal(w.v.dashing, false);
  w.pressed.add('X');
  w.game.joy.x = 1; // (pushed right)
  w.step();
  assert.equal(w.v.dashing, true);
  assert.ok(w.sent.includes('dashed'));
  const x0 = w.self.x;
  w.step(11);
  assert.equal(w.v.dashing, true);
  w.step(3);
  assert.equal(w.v.dashing, false);
  const went = w.self.x - x0 + 120 / 12; // (the first frame's share)
  assert.ok(Math.abs(went - 120) < 20, `went ${went}`);
  // cooldown: pressed again at once does nothing
  w.pressed.add('X'); w.step();
  assert.equal(w.v.dashing, false);
  assert.ok(w.v.dashCooldown > 0.5);
  w.step(70); // (over a second)
  w.pressed.add('X'); w.step();
  assert.equal(w.v.dashing, true);
});

test('dash: top-down goes the way pushed, diagonally at the same speed; platformer goes across only', () => {
  const t = world({ dashDist: 60, dashTime: 0.1 }, false);
  t.game.joy.x = 1; t.game.joy.y = 1; t.step();
  t.pressed.add('X'); t.step();
  assert.ok(Math.abs(Math.hypot(t.self.hspeed, t.self.vspeed) - 60 / (0.1 * 60)) < 1e-6);
  assert.ok(t.self.hspeed > 0 && t.self.vspeed > 0);
  const p = world({ dashDist: 60, dashTime: 0.1 }, true);
  p.game.joy.x = -1; p.game.joy.y = 1; p.step();
  p.pressed.add('X'); p.step();
  assert.ok(p.self.hspeed < 0);
  assert.equal(p.self.vspeed, 0);
  assert.equal(p.self.gravity, 0, 'no gravity while it dashes');
  p.step(10);
  assert.equal(p.self.gravity, 0.7, 'gravity given back');
});

test('dash: with no push it goes the way it last went; by action; by swipe; one dash in the air', () => {
  const w = world({ dashSwipe: true }, true);
  w.game.joy.x = -1; w.step(); w.game.joy.x = 0; w.step();
  w.actionsPressed.add('Dash'); w.step();
  assert.ok(w.self.hspeed < 0);
  w.step(20);
  w.step(60);
  // a swipe right
  w.game.swipe = 'right';
  w.run('swipe');
  w.step();
  assert.equal(w.v.dashing, true);
  assert.ok(w.self.hspeed > 0);
  w.step(30);
  // in the air: once only
  w.self.onGround = false; w.self.vars._mv.airDashed = false; w.step(50);
  w.pressed.add('X'); w.step();
  assert.equal(w.v.dashing, true);
  w.step(20); w.step(70);
  w.pressed.add('X'); w.step();
  assert.equal(w.v.dashing, false, 'a second dash in the air');
  w.self.onGround = true; w.step();
  w.pressed.add('X'); w.step();
  assert.equal(w.v.dashing, true, 'lands: dashes again');
});

test('dash and sprint follow speedScale: frozen does nothing, hurried is faster', () => {
  const frozen = world({}, false, { speedScale: 0 });
  frozen.game.joy.x = 1; frozen.pressed.add('X'); frozen.step();
  assert.equal(frozen.v.dashing, false);
  const fast = world({ dashDist: 60, dashTime: 0.1 }, false, { speedScale: 2 });
  fast.game.joy.x = 1; fast.step(); fast.pressed.add('X'); fast.step();
  assert.ok(Math.abs(fast.self.hspeed - 20) < 1e-6);
  const ignore = world({ dashDist: 60, dashTime: 0.1, scale: false }, false, { speedScale: 0 });
  ignore.game.joy.x = 1; ignore.step(); ignore.pressed.add('X'); ignore.step();
  assert.equal(ignore.v.dashing, true);
});

test('double jump: extra jumps in the air, not more, reset on landing', () => {
  const w = world({ dash: false, coyote: false, doubleJump: true, airJumps: 2 }, true);
  w.self.onGround = false; w.self.vars._plat.jumping = true; w.self.vars._mv.groundAt = -1e9;
  w.step(3);
  w.pressed.add('Space'); w.step();
  assert.ok(w.self.vspeed < -3, `vspeed ${w.self.vspeed}`);
  assert.ok(w.sent.includes('air jumped'));
  w.step(5);
  w.pressed.add('Space'); w.step();
  assert.equal(w.v._mv.airJumps, 2);
  w.step(5);
  const before = w.self.vspeed;
  w.pressed.add('Space'); w.step();
  assert.ok(w.self.vspeed >= before, 'no third jump');
  w.self.onGround = true; w.step();
  assert.equal(w.v._mv.airJumps, 0);
});

test('double jump: not when the platformer already jumped this frame', () => {
  const w = world({ dash: false, coyote: false, doubleJump: true }, true);
  w.self.onGround = false; w.self.vars._plat.jumping = true; w.self.vars._mv.groundAt = -1e9;
  w.step(2);
  // (the platformer's own step, before this, made a jump)
  w.self.vspeed = -9;
  w.self.vars._mv.prevV = 1;
  w.pressed.add('Space'); w.step();
  assert.equal(w.v._mv.airJumps, 0);
});

test('coyote time: a jump just after leaving a ledge, not long after', () => {
  const w = world({ dash: false, coyote: true, coyoteTime: 0.15 }, true);
  w.step(2);
  w.self.onGround = false; // (ran off a ledge; the platformer\'s own coyote has lapsed)
  w.step(3);
  w.pressed.add('Space'); w.step();
  assert.ok(w.self.vspeed < -3);
  const late = world({ dash: false, coyote: true, coyoteTime: 0.15 }, true);
  late.step(2); late.self.onGround = false; late.step(20);
  late.pressed.add('Space'); late.step();
  assert.ok(late.self.vspeed >= 0);
});

test('wall jump: up and away, held for a moment; wall slide caps the fall', () => {
  const w = world({ dash: false, coyote: false, wallJump: true, wallPush: 5, wallSlide: 2 }, true);
  w.self.onGround = false; w.self.onWall = true; w.self.vars._plat.jumping = true;
  w.game.joy.x = 1; // (pushed toward a wall on its right)
  w.self.vspeed = 6;
  w.step();
  assert.equal(w.v.wallSliding, true);
  assert.ok(w.self.vspeed <= 2 + 0.7 + 1e-9, `slide ${w.self.vspeed}`);
  w.pressed.add('Space'); w.step();
  assert.ok(w.self.vspeed < -3);
  assert.equal(w.self.hspeed, -5, 'kicked away');
  assert.ok(w.sent.includes('wall jumped'));
  w.self.onWall = false; w.self.hspeed = 0; // (the platformer\'s run toward the stick)
  w.step();
  assert.equal(w.self.hspeed, -5, 'held away for a moment');
  w.step(15);
  w.self.hspeed = 0; w.step();
  assert.equal(w.self.hspeed, 0, 'let go after');
});

test('sprint: faster while held, speed given back, stamina drains, out of breath, refills', () => {
  const w = world({ dash: false, coyote: false, sprint: true, sprintMult: 2, drain: 60, regen: 30, regenDelay: 0.5, staminaMax: 100, staminaVar: 'Energy' }, false);
  assert.equal(w.v.Energy, 100);
  assert.equal(w.v.EnergyMax, 100);
  w.keys.add('Shift');
  w.self.hspeed = 4;
  w.run('step');
  assert.equal(w.self.hspeed, 8);
  assert.equal(w.v.sprinting, true);
  w.run('stepEnd');
  assert.equal(w.self.hspeed, 4, 'given back');
  // runs dry
  for (let i = 0; i < 120 && !w.sent.includes('out of breath'); i++) { w.self.hspeed = 4; w.step(); }
  assert.ok(w.sent.includes('out of breath'));
  assert.equal(w.v.Energy, 0);
  w.self.hspeed = 4; w.run('step');
  assert.equal(w.self.hspeed, 4, 'no sprint while out of breath');
  w.keys.delete('Shift');
  for (let i = 0; i < 240; i++) { w.self.hspeed = 0; w.step(); }
  assert.ok(w.v.Energy > 90, `refilled ${w.v.Energy}`);
  w.keys.add('Shift'); w.self.hspeed = 4; w.run('step');
  assert.equal(w.self.hspeed, 8, 'sprints again');
});

test('sprint: standing still costs nothing; a wall that stopped it stays stopped', () => {
  const w = world({ dash: false, coyote: false, sprint: true }, false);
  w.keys.add('Shift'); w.self.hspeed = 0; w.step(30);
  assert.equal(w.v.stamina, 100);
  w.self.hspeed = 4; w.run('step'); w.self.hspeed = 0; w.run('stepEnd');
  assert.equal(w.self.hspeed, 0);
});

test('nothing happens while dragged, on a path or in a 3D room', () => {
  const w = world({}, false);
  w.self.dragging = true; w.game.joy.x = 1; w.pressed.add('X'); w.step();
  assert.equal(w.v.dashing, false);
  const d = world({}, false); d.game.is3d = true; d.pressed.add('X'); d.step();
  assert.equal(d.v.dashing, false);
});

test('events: swipe only with a swipe dash, stepEnd only with sprint', () => {
  const types = (s: Record<string, any>) => moveAbilities.events({ ...DEFAULTS, ...s }, {} as never).map((e) => e.type);
  assert.deepEqual(types({}), ['create', 'step']);
  assert.deepEqual(types({ dashSwipe: true, sprint: true }), ['create', 'swipe', 'step', 'stepEnd']);
  assert.deepEqual(types({ dash: true, dashSwipe: true, sprint: false }), ['create', 'swipe', 'step']);
});

test('metadata: group, optional events, summary, warn', () => {
  assert.equal(moveAbilities.group, '🏃 Moving');
  assert.deepEqual(moveAbilities.optional!.map((o) => o.key), ['dashed', 'airJumped', 'wallJumped', 'outOfBreath']);
  assert.ok(moveAbilities.summary!({ ...DEFAULTS, sprint: true, wallJump: true }).includes('wall jump'));
  assert.ok(moveAbilities.warn!({ ...DEFAULTS, dash: false, coyote: false }, {} as never));
  assert.ok(moveAbilities.warn!({ ...DEFAULTS, dashKey: '', dashAction: '' }, {} as never));
  assert.equal(moveAbilities.warn!({ ...DEFAULTS }, {} as never), null);
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`✔ ${passed} move abilities tests passed`);
