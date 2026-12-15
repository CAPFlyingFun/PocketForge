// 🧗 Climbing test (no browser): npx tsx scripts/test-climbing.mts
// (climbing isn't in behaviours/index.ts yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, setSetting, type Settings } from '../src/behaviours/index.ts';
import { climbing } from '../src/behaviours/climbing.ts';

if (!BEHAVIOUR_MAP.climbing) { BEHAVIOURS.push(climbing); BEHAVIOUR_MAP.climbing = climbing; }
let passed = 0;
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { console.log('✖ ' + n + '\n' + (e as Error).stack); process.exit(1); } };
const wrap = (def: EventDef) => `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compile = (def: EventDef) => new Function('self', 'game', wrap(def)) as (s: any, g: any) => void;
function events(settings: Settings) {
  const obj: ObjectDef = { id: 'o1', name: 'Hero', sprite: { shape: 'emoji', emoji: '🧗', color: '#fff', w: 10, h: 10 }, events: [] };
  const use = addBehaviour(obj, 'climbing')!; assert.ok(use);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return behaviourEvents(obj);
}
/** Ladder: the tile at x in [96, 128) (cell 32: column 3, middle 112), or `nodes`; wall tiles by `wallAt`. */
function world(settings: Settings, o: { plat?: boolean; nodes?: any[]; wall?: (x: number) => boolean } = {}) {
  const ev = events(settings);
  const sent: string[] = [], held = new Set<string>(), raw = new Set<string>(), actions = new Set<string>();
  const game: any = {
    dt: 1 / 60, time: 0, vars: {}, names: {}, is3d: false, joy: { x: 0, y: 0 }, roomTiles: { size: 32 },
    keyHeld: (k: string) => held.has(k), keyPressedRaw: (k: string) => raw.has(k), actionPressed: (a: string) => actions.has(a),
    tileAt: (x: number) => (x >= 96 && x < 128 ? 'Wooden Ladder' : o.wall?.(x) ? 'Stone Wall' : 'grass'),
    send: (m: string) => sent.push(m), all: (t: string) => (o.nodes ?? []).filter((n) => n.tag === t),
  };
  const self: any = { id: 1, alive: true, x: 100, y: 0, w: 10, h: 10, hspeed: 0, vspeed: 0, gravity: 0.7, vars: {}, get cx() { return this.x + this.w / 2; }, get cy() { return this.y + this.h / 2; } };
  compile(ev.find((e) => e.type === 'create')!)(self, game);
  if (o.plat !== false) self.vars._plat = { jumping: false, cut: false, ground: false, pressAt: -1e9 };
  const step = compile(ev.find((e) => e.type === 'step')!), end = compile(ev.find((e) => e.type === 'stepEnd')!);
  return {
    game, self, sent, held, raw, actions, c: () => self.vars._climb,
    /** One frame: the platformer's h speed, the climbing step, the game's gravity and move, stepEnd. */
    frame(h = 0) { self.hspeed = h; step(self, game); const moved = { h: self.hspeed, v: self.vspeed }; self.vspeed += self.gravity; self.x += self.hspeed; self.y += self.vspeed; end(self, game); game.time += 1 / 60; self.vspeed -= self.gravity; return moved; },
    run(n: number, h = 0) { for (let i = 0; i < n; i++) this.frame(h); },
  };
}
const grabbed = (o: Parameters<typeof world>[1] = {}, s: Settings = {}) => { const w = world(s, o); w.held.add('Up'); w.frame(); return w; };

test('settings at their edges compile, no var', () => {
  for (const d of climbing.settings) for (const v of [d.default, 0, 1e6, -5, '', 'x"y\'z 🐝']) for (const e of events({ [d.key]: v, stamina: 5 })) new Function('self', 'game', wrap(e));
  assert.ok(!/\bvar\b/.test(events({ stamina: 5 }).map(eventToCode).join('\n')));
});
test('metadata: group, optional events, summary', () => {
  assert.equal(climbing.group, '🏃 Moving');
  assert.deepEqual(climbing.optional!.map((o) => o.key), ['grabbed', 'letgo']);
  assert.ok(climbing.summary({}).includes('ladder') && climbing.summary({ stamina: 4 }).includes('4'));
});
test('create: climbing false, no stamina var with ladders only', () => {
  const w = world({}); assert.equal(w.self.vars.climbing, false); assert.equal(w.self.vars.climbStamina, undefined);
  const s = world({ stamina: 6 }); assert.equal(s.self.vars.climbStamina, 6); assert.equal(s.self.vars.climbStaminaMax, 6);
});
test('no ladder: Up does nothing', () => {
  const w = world({}); w.self.x = 0; w.held.add('Up'); w.run(5); assert.equal(w.self.vars.climbing, false); assert.equal(w.self.gravity, 0.7); assert.deepEqual(w.sent, []);
});
test('grab: at a ladder with Up, gravity off, message sent once, x snapped to its middle', () => {
  const w = grabbed(); assert.equal(w.self.vars.climbing, true); assert.equal(w.self.gravity, 0);
  assert.deepEqual(w.sent, ['grabbed ladder']); assert.equal(w.self.cx, 112, 'centred on the ladder');
  w.run(10); assert.deepEqual(w.sent, ['grabbed ladder']);
});
test('snap off: x stays where it was', () => {
  const w = grabbed({}, { snap: false }); assert.equal(w.self.vars.climbing, true); assert.ok(Math.abs(w.self.x - 100 - 0) < 3, 'x ' + w.self.x);
});
test('W and the joystick grab too', () => {
  const a = world({}); a.held.add('W'); a.frame(); assert.equal(a.self.vars.climbing, true);
  const b = world({}); b.game.joy.y = -1; b.frame(); assert.equal(b.self.vars.climbing, true);
});
test('climb: Up goes up at the climb speed, Down down, neither holds still, no falling', () => {
  const w = grabbed({}, { climbSpeed: 3 }); const y0 = w.self.y; w.run(10);
  assert.ok(Math.abs(w.self.y - (y0 - 30)) < 1e-6, 'y ' + (w.self.y - y0));
  w.held.clear(); const y1 = w.self.y; w.run(30); assert.equal(w.self.y, y1);
  w.held.add('Down'); w.run(10); assert.ok(Math.abs(w.self.y - (y1 + 30)) < 1e-6);
  assert.equal(w.self.vars.climbing, true);
});
test('sideways is slowed while climbing and given back after', () => {
  const w = grabbed({}, { sideSpeed: 50 }); const m = w.frame(4); assert.equal(m.h, 2); assert.equal(w.self.hspeed, 4, 'the movement behaviour gets its speed back');
  const x0 = w.self.x; w.frame(4); assert.equal(w.self.x - x0, 2);
});
test('side speed 0: it cannot leave sideways', () => {
  const w = grabbed({}, { sideSpeed: 0 }); const x0 = w.self.x; w.run(10, 5); assert.equal(w.self.x, x0);
});
test('jump lets go: hop up, gravity back, "let go", no regrab for a third of a second', () => {
  const w = grabbed({}, { jumpOff: 5 }); w.raw.add('Space'); w.frame(); w.raw.clear();
  assert.equal(w.self.vars.climbing, false); assert.equal(w.self.gravity, 0.7); assert.deepEqual(w.sent, ['grabbed ladder', 'let go']);
  assert.ok(w.self.vspeed < 0 || w.self.y < 0);
  w.frame(); assert.equal(w.self.vars.climbing, false, 'Up still held, but too soon');
  w.run(30); assert.equal(w.self.vars.climbing, true, 'grabs again once the pause is over');
});
test('the Jump action and Pad A let go too', () => {
  const a = grabbed(); a.actions.add('Jump'); a.frame(); assert.equal(a.self.vars.climbing, false);
  const b = grabbed(); b.raw.add('Pad A'); b.frame(); assert.equal(b.self.vars.climbing, false);
});
test('jumping off pushed sideways hops that way', () => {
  const w = grabbed(); w.raw.add('Space'); w.game.joy.x = -1; w.frame(); assert.ok(w.self.hspeed < 0 || w.self.x < 112);
});
test('climbing out of the ladder (its top) lets go and gravity returns', () => {
  const w = grabbed({}, { climbSpeed: 2 }); w.self.x = 200; w.frame();
  assert.equal(w.self.vars.climbing, false); assert.equal(w.self.gravity, 0.7); assert.equal(w.sent.at(-1), 'let go');
});
test('down at the foot with the ground under it steps off', () => {
  const w = grabbed(); w.held.clear(); w.held.add('Down'); w.self.vars._plat.ground = true; w.frame();
  assert.equal(w.self.vars.climbing, false); assert.equal(w.self.gravity, 0.7);
});
test('Down in the air at a ladder grabs on; Down on the ground does not', () => {
  const a = world({}); a.held.add('Down'); a.frame(); assert.equal(a.self.vars.climbing, true);
  const b = world({}); b.self.vars._plat.ground = true; b.held.add('Down'); b.frame(); assert.equal(b.self.vars.climbing, false);
});
test('a ladder node works as well as a tile', () => {
  const node = { tag: 'ladder', alive: true, cx: 300, cy: 5, w: 20, h: 100 };
  const w = world({}, { nodes: [node] }); w.self.x = 296; w.held.add('Up'); w.frame(); assert.equal(w.self.vars.climbing, true); assert.equal(w.self.cx, 300);
});
test('top-down: no-op, climbing stays false, nothing changed', () => {
  const w = world({}, { plat: false }); w.held.add('Up'); w.run(10); assert.equal(w.self.vars.climbing, false); assert.equal(w.self.gravity, 0.7); assert.deepEqual(w.sent, []);
});
test('walls: ignored with stamina 0; climbed with stamina, which runs out and lets go', () => {
  const none = world({}, { wall: () => true }); none.self.x = 0; none.held.add('Up'); none.frame(); assert.equal(none.self.vars.climbing, false);
  const w = world({ stamina: 1 }, { wall: (x) => x < 90 }); w.self.x = 0; w.held.add('Up'); w.frame();
  assert.equal(w.self.vars.climbing, true); assert.equal(w.c().kind, 'wall'); assert.equal(w.self.x, 0, 'no snap to a wall');
  w.run(100); assert.equal(w.self.vars.climbing, false); assert.equal(w.self.vars.climbStamina, 0); assert.equal(w.sent.at(-1), 'let go');
  w.run(30); assert.equal(w.self.vars.climbing, false, 'no stamina: no regrab');
});
test('wall stamina refills on the ground', () => {
  const w = world({ stamina: 2 }, { wall: () => false }); w.self.vars.climbStamina = 0; w.self.vars._plat.ground = true; w.run(60);
  assert.ok(w.self.vars.climbStamina > 0.9 && w.self.vars.climbStamina <= 2);
});
test('a custom ladder tag', () => {
  const w = world({ ladderTag: 'GRASS' }); w.self.x = 0; w.held.add('Up'); w.frame(); assert.equal(w.self.vars.climbing, true);
});
test('a speed changed during the frame (a wall stop) is not overwritten when given back', () => {
  const w = grabbed(); const ev = events({}); const step = compile(ev.find((e) => e.type === 'step')!), end = compile(ev.find((e) => e.type === 'stepEnd')!);
  w.self.hspeed = 4; step(w.self, w.game); w.self.hspeed = 0; end(w.self, w.game); assert.equal(w.self.hspeed, 0);
});
console.log(`✔ ${passed} climbing tests passed`);
