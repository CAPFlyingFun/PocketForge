// scripts/test-look-around-3d.mts -- npx tsx scripts/test-look-around-3d.mts
// 🥽 Look around (3D): compiles at every setting, does nothing in a 2D room, looks by drag, moves relative to the view.
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';
import { lookAround3d } from '../src/behaviours/lookAround3d.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`✓ ${name}`); } catch (e) { failures.push(name); console.log(`✖ ${name}\n   ${(e as Error).message}`); }
}
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const compile = (def: EventDef): Fn => new Function('self', 'game', 'other',
  `const dt = game.dt;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as Fn;
const defaults = Object.fromEntries(lookAround3d.settings.map((s) => [s.key, s.default]));
const make = (set: Record<string, unknown> = {}) => lookAround3d.events({ ...defaults, ...set } as never, { name: 'P' } as never);
const ev = (evs: EventDef[], type: string) => evs.find((e) => e.type === type)!;

const mkGame = (is3d: boolean, drag = { x: 0, y: 0 }, stick = { x: 0, y: 0 }) => {
  const cam = { yaw: 0, pitch: 40, distance: 500, camera3d: '', followed: null as unknown, follow(w: unknown) { this.followed = w; } };
  return { is3d, dt: 1 / 60, lookDrag: drag, viewBearing: 0, camera: cam, vars: {}, names: {}, stick: () => stick };
};
const mkSelf = () => ({ vars: {} as Record<string, any>, hspeed: 0, vspeed: 0, look: { x: 0, y: 0, turn: 0 }, isModel: false, angle: 0 });

test('compiles at defaults and every setting', () => {
  for (const mode of ['first', 'third']) for (const gyro of [true, false]) for (const move of [true, false]) for (const invert of [true, false])
    for (const bob of [0, 3, 40]) for (const sens of [0.01, 2, '', 'abc']) {
      for (const e of make({ mode, gyro, move, invert, bob, sens })) compile(e);
    }
});
test('2D room: a harmless no-op', () => {
  const g = mkGame(false, { x: 50, y: 50 }, { x: 1, y: 0 }), s = mkSelf();
  const evs = make();
  compile(ev(evs, 'create'))(s, g, null); compile(ev(evs, 'step'))(s, g, null);
  assert.equal(g.camera.yaw, 0); assert.equal(g.camera.pitch, 40); assert.equal(g.camera.followed, null); assert.equal(s.hspeed, 0);
});
test('3D: create follows it and sets distance/pitch', () => {
  const g = mkGame(true), s = mkSelf();
  compile(ev(make({ distance: 400, pitch: 30 }), 'create'))(s, g, null);
  assert.equal(g.camera.followed, s); assert.equal(g.camera.distance, 400); assert.equal(g.camera.pitch, 30);
  const g2 = mkGame(true); compile(ev(make({ mode: 'first' }), 'create'))(mkSelf(), g2, null); assert.equal(g2.camera.distance, 50);
});
test('drag looks: right turns yaw, down tips pitch; sensitivity and invert; pitch clamped', () => {
  const g = mkGame(true, { x: 100, y: 100 }), s = mkSelf(), e = make({ sens: 0.5, move: false, bob: 0 });
  compile(ev(e, 'create'))(s, g, null); compile(ev(e, 'step'))(s, g, null);
  assert.equal(g.camera.yaw, 50); assert.equal(g.camera.pitch, 35 + 50 > 89 ? 89 : 85);
  const g2 = mkGame(true, { x: 0, y: 1000 }), s2 = mkSelf(); const e2 = make({ sens: 1, invert: true, move: false });
  compile(ev(e2, 'create'))(s2, g2, null); compile(ev(e2, 'step'))(s2, g2, null);
  assert.equal(g2.camera.pitch, 5);
});
test('camera3d in use owns the view: no yaw change, but still moves', () => {
  const g = mkGame(true, { x: 100, y: 0 }, { x: 0, y: -1 }), s = mkSelf(); g.camera.camera3d = 'Main'; g.camera.yaw = 7;
  const e = make({ speed: 120 }); compile(ev(e, 'step'))(s, g, null);
  assert.equal(g.camera.yaw, 7); assert.ok(Math.abs(s.vspeed + 2) < 1e-9, String(s.vspeed));
});
test('joystick moves relative to the view', () => {
  const run = (bearing: number, stick: { x: number; y: number }) => {
    const g = mkGame(true, undefined, stick), s = mkSelf(); g.viewBearing = bearing;
    compile(ev(make({ speed: 60, bob: 0 }), 'step'))(s, g, null); return s;
  };
  let s = run(0, { x: 0, y: -1 }); assert.ok(Math.abs(s.hspeed) < 1e-9 && Math.abs(s.vspeed + 1) < 1e-9, 'ahead north = up the room');
  s = run(90, { x: 0, y: -1 }); assert.ok(Math.abs(s.hspeed - 1) < 1e-9 && Math.abs(s.vspeed) < 1e-9, 'looking east: ahead is east');
  s = run(0, { x: 1, y: 0 }); assert.ok(Math.abs(s.hspeed - 1) < 1e-9, 'stick right = strafe right');
  s = run(0, { x: 0, y: 0 }); assert.equal(s.hspeed, 0);
});
test('head bob lifts the look while moving, none standing', () => {
  const e = make({ bob: 6, speed: 600 }), g = mkGame(true, undefined, { x: 0, y: -1 }), s = mkSelf();
  let min = 0; for (let i = 0; i < 40; i++) { s.look.y = 0; compile(ev(e, 'step'))(s, g, null); min = Math.min(min, s.look.y); }
  assert.ok(min < -1, 'bobbed ' + min);
  const g2 = mkGame(true), s2 = mkSelf(); s2.look.y = 0; compile(ev(e, 'step'))(s2, g2, null); assert.equal(s2.look.y, 0);
});
test('gyro without window: no crash', () => {
  const g = mkGame(true, { x: 1, y: 1 }), s = mkSelf(); compile(ev(make({ gyro: true }), 'step'))(s, g, null);
});
test('warns about another movement behaviour', () => {
  const w = lookAround3d.warn!(defaults as never, { behaviours: [{ id: 'topDown' }] } as never);
  assert.ok(w); assert.equal(lookAround3d.warn!(defaults as never, { behaviours: [] } as never), null);
});
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
