// scripts/test-drivable.mts
// ------------------------------------------------------------
// 🚙 Tests for 🚙 Drivable (get in / out, drive, fuel, crash), without a browser:   npx tsx scripts/test-drivable.mts
//  1. COMPILE: settings at their edges make events that compile as runtime.ts compile() does.
//  2. PLAY (tiny stand-in game): the hero gets in by the key (hidden, carried, controls pass), gas / steer / brake / reverse /
//     coast, drift, fuel drain and a dead engine, a crash into a solid tile (and a soft touch that isn't one), getting out.
// (drivable isn't in behaviours/index.ts's list yet -- it is put in it here, in memory.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type Settings } from '../src/behaviours/index.ts';
import { drivable } from '../src/behaviours/drivable.ts';

if (!BEHAVIOUR_MAP[drivable.id]) { BEHAVIOURS.push(drivable); BEHAVIOUR_MAP[drivable.id] = drivable; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`x ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`); }
}
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', 'other', wrap(def)) as Fn;
const node = (name: string, playable = true): ObjectDef => ({ id: 'o-' + name, name, playable, sprite: { shape: 'emoji', emoji: '🚙', color: '#fff', w: 20, h: 20 }, events: [] } as ObjectDef);
const withUse = (obj: ObjectDef, settings: Settings) => {
  const use = addBehaviour(obj, 'drivable')!;
  assert.ok(use, 'drivable added');
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

class Inst {
  alive = true; visible = true; vars: Record<string, any> = {}; events: { def: EventDef; fn: Fn }[] = [];
  hspeed = 0; vspeed = 0; angle = 0; dragging = false; attachedTo = null; path = null; onGrid = false;
  obj: { playable: boolean; uncontrolled?: string };
  constructor(public name: string, public game: G, public x: number, public y: number, playable: boolean, public w = 20, public h = 20, behaviourObj?: ObjectDef) {
    this.obj = { playable };
    if (behaviourObj) this.events = behaviourEvents(behaviourObj).map((def) => ({ def, fn: compileEvent(def) }));
  }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get facingAngle() { return this.angle; }
  touches(o: Inst) { return this.x < o.x + o.w && this.x + this.w > o.x && this.y < o.y + o.h && this.y + this.h > o.y; }
  keepInside() { this.x = Math.max(0, Math.min(this.game.width - this.w, this.x)); this.y = Math.max(0, Math.min(this.game.height - this.h, this.y)); }
}
class G {
  vars: Record<string, any> = {}; instances: Inst[] = []; controlled: Inst | null = null; names = {};
  draw = { text: (...a: unknown[]) => this.drawn.push(String(a[0])) };
  drawn: string[] = []; sent: string[] = []; pressed = new Set<string>(); held = new Set<string>();
  dt = 1 / 60; width = 2000; height = 2000; is3d = false; roomTiles: { size: number } | null = null; solid = new Set<string>();
  all(n: string) { const w = n.split(',').map((x) => x.trim()); return this.instances.filter((i) => i.alive && w.includes(i.name)); }
  keyPressed(k: string) { return this.pressed.has(k); }
  keyPressedRaw(k: string) { return this.pressed.has(k); }
  keyHeld(k: string) { return this.held.has(k) || this.pressed.has(k); }
  stick(_: string) { return { x: 0, y: 0 }; }
  takeControl(who: Inst) { if (who.obj.playable) this.controlled = who; return this.controlled; }
  send(m: string, _to: Inst) { this.sent.push(m); }
  solidAt(x: number, y: number) { return this.solid.has(`${Math.floor(x / 40)},${Math.floor(y / 40)}`); }
  add(name: string, x: number, y: number, playable: boolean, o?: ObjectDef) { const i = new Inst(name, this, x, y, playable, 20, 20, o); this.instances.push(i); this.run(i, 'create'); return i; }
  run(i: Inst, type: string) { for (const e of i.events) if (e.def.type === type) e.fn(i, this, null); }
  /** One frame: every copy's step, the game moves it by its speed, then step-end; a pressed key lasts the one frame. */
  frame() {
    for (const i of this.instances) this.run(i, 'step');
    for (const i of this.instances) { i.x += i.hspeed * this.dt * 60; i.y += i.vspeed * this.dt * 60; }
    for (const i of this.instances) { this.run(i, 'stepEnd'); this.run(i, 'draw'); }
    this.pressed.clear();
  }
  frames(n: number) { for (let k = 0; k < n; k++) this.frame(); }
}
const setup = (settings: Settings = {}) => {
  const g = new G(); g.roomTiles = { size: 40 };
  const o = node('Car'); withUse(o, { solid: false, inside: false, ...settings });
  const hero = g.add('Hero', 100, 100, true); g.controlled = hero;
  const car = g.add('Car', 110, 100, true, o);
  return { g, hero, car, use: () => car.vars._drv };
};
const press = (g: G, k: string) => { g.pressed.add(k); g.frame(); };
const drive = (g: G, keys: string[], n: number) => { for (const k of keys) g.held.add(k); g.frames(n); g.held.clear(); };
/** The hero gets in. */
const getIn = (s: ReturnType<typeof setup>) => { press(s.g, 'E'); assert.equal(s.g.controlled, s.car); };

// 1. COMPILE
for (const extra of [{}, { key: 'F "x"', by: 'Hero, Ant', reach: 0, prompt: '', stopToExit: false, accel: 0, grip: 100, fuel: 'Gas, "x"', burn: 5, solid: true, walls: 'Wall', inside: true }, { speed: 'abc', turn: -3, grip: 500, roll: 0, reverse: 900 }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Car'); const use = withUse(obj, extra);
    const evs = eventsOf(use, obj); assert.ok(evs.length >= 3);
    for (const ev of evs) { compileEvent(ev); for (const a of ev.actions) if (a.block === 'code') assert.ok(!/\bvar\s/.test(String(a.args.code))); }
    drivable.warn?.(use.settings, obj); drivable.summary?.(use.settings);
    for (const o of drivable.optional ?? []) o.make(use.settings as never);
  });
}

// 2. PLAY
test('getting in: the hero is hidden, carried, the controls pass, 📨 entered', () => {
  const s = setup(); const { g, hero, car } = s;
  g.frames(3); assert.equal(g.controlled, hero); assert.equal(s.use().near, true); assert.deepEqual(g.sent, []);
  assert.ok(g.drawn.includes('Press E'));
  press(g, 'E');
  assert.equal(g.controlled, car); assert.equal(hero.visible, false); assert.deepEqual(g.sent, ['entered']);
  drive(g, ['Up'], 60);
  assert.ok(car.x > 150, `car drove ${car.x}`);
  near(hero.cx, car.cx, 0.01, 'hero rides at the vehicle'); near(hero.cy, car.cy, 0.01, 'hero rides at the vehicle');
});
test('too far away: the key does nothing', () => {
  const s = setup(); s.hero.x = 600; press(s.g, 'E');
  assert.equal(s.g.controlled, s.hero); assert.equal(s.hero.visible, true); assert.deepEqual(s.g.sent, []);
});
test('not driven: it just sits', () => {
  const s = setup(); s.g.held.add('Up'); s.g.frames(30); assert.equal(s.car.x, 110);
});
test('gas builds to top speed in the time given; coasting stops it', () => {
  const s = setup({ speed: 6, accel: 1, roll: 1 }); getIn(s);
  drive(s.g, ['Up'], 30); const half = Math.hypot(s.car.hspeed, s.car.vspeed);
  near(half, 3, 0.2, 'half-way after half the time');
  drive(s.g, ['Up'], 40); near(Math.hypot(s.car.hspeed, s.car.vspeed), 6, 0.01, 'top speed, no more');
  s.g.frames(70); assert.ok(Math.hypot(s.car.hspeed, s.car.vspeed) < 0.01, 'rolled to a stop in about a second');
});
test('steering: only while it moves; left turns it counter-clockwise, right the other way', () => {
  const s = setup(); getIn(s);
  drive(s.g, ['Left'], 30); assert.equal(s.car.angle, 0, 'standing still it does not turn');
  drive(s.g, ['Up'], 60); const a0 = s.car.angle;
  drive(s.g, ['Up', 'Left'], 20); assert.ok(s.car.angle > a0 + 10 && s.car.angle < 180, `turned left to ${s.car.angle}`);
  const a1 = s.car.angle;
  drive(s.g, ['Up', 'Right'], 20); assert.ok(s.car.angle < a1 - 10, `turned right to ${s.car.angle}`);
});
test('brake, then reverse (slower than forward) and backwards steering', () => {
  const s = setup({ speed: 6, reverse: 50 }); getIn(s);
  drive(s.g, ['Up'], 120); const fast = s.car.hspeed; assert.ok(fast > 5.9);
  drive(s.g, ['Down'], 15); assert.ok(s.car.hspeed < fast && s.car.hspeed > 0, 'braking, still going ahead');
  drive(s.g, ['Down'], 200); near(s.car.hspeed, -3, 0.01, 'backing up at half of top speed');
});
test('grip: low grip slides sideways after a turn, full grip does not', () => {
  const slide = (grip: number) => {
    const s = setup({ grip, speed: 6, turn: 8 }); getIn(s);
    drive(s.g, ['Up'], 120); drive(s.g, ['Up', 'Left'], 12);
    const a = s.car.angle * Math.PI / 180;
    return Math.abs(s.car.vspeed * Math.cos(a) + s.car.hspeed * Math.sin(a)); // (speed across where it points: vy is down)
  };
  assert.ok(slide(10) > 0.3, 'slides'); assert.ok(slide(100) < 0.01, 'grips');
});
test('fuel burns while the gas is held, not while it coasts; dry, the engine is dead (📨 out of fuel)', () => {
  const s = setup({ fuel: 'Fuel', burn: 2 }); s.g.vars.Fuel = 3; getIn(s);
  s.g.frames(60); near(s.g.vars.Fuel, 3, 1e-9, 'no gas, no burn');
  drive(s.g, ['Up'], 60); near(s.g.vars.Fuel, 1, 0.05, 'a second of gas burns 2');
  drive(s.g, ['Up'], 60); assert.equal(s.g.vars.Fuel, 0); assert.ok(s.g.sent.includes('out of fuel'));
  const v0 = Math.hypot(s.car.hspeed, s.car.vspeed); drive(s.g, ['Up'], 10); assert.ok(Math.hypot(s.car.hspeed, s.car.vspeed) < v0, 'gas does nothing: slowing');
  drive(s.g, ['Up'], 200); assert.ok(Math.hypot(s.car.hspeed, s.car.vspeed) < 0.01, 'rolled to a stop, dead');
  assert.equal(s.g.sent.filter((m) => m === 'out of fuel').length, 1, 'said once');
});
test('crash: into a solid tile at speed 📨 crashed (bounces back); a soft touch just stops it', () => {
  const s = setup({ solid: true, speed: 6 }); s.g.solid.add('8,2'); // x 320..360, y 80..120
  getIn(s); drive(s.g, ['Up'], 120);
  assert.ok(s.g.sent.includes('crashed'), 'crashed'); assert.ok(s.car.x + 20 <= 320.01, 'did not go into the wall');
  assert.ok(s.use().hit >= 2.1, 'how hard'); assert.ok(s.car.hspeed <= 0.01, 'not driving on through');
  const t = setup({ solid: true, speed: 6 }); t.g.solid.add('8,2'); getIn(t); t.car.x = 280;
  drive(t.g, ['Up'], 3); drive(t.g, [], 100);
  const soft = setup({ solid: true, speed: 6, accel: 5 }); soft.g.solid.add('6,2'); // 240..280
  getIn(soft); soft.car.x = 215; drive(soft.g, ['Up'], 6);
  assert.ok(!soft.g.sent.includes('crashed'), 'soft: no crash');
});
test('getting out: only when stopped (by default); the hero steps out beside it, visible, with the controls; 📨 exited', () => {
  const s = setup(); const { g, hero, car } = s; getIn(s);
  drive(g, ['Up'], 60); press(g, 'E'); assert.equal(g.controlled, car, 'still moving: stays in');
  g.frames(200); press(g, 'E');
  assert.equal(g.controlled, hero); assert.equal(hero.visible, true); assert.equal(g.sent.at(-1), 'exited');
  assert.ok(!hero.touches(car), 'beside it, not on it');
  assert.ok(Math.hypot(hero.cx - car.cx, hero.cy - car.cy) < 50);
  g.frames(5); assert.equal(s.use().rider, null);
  // the other way: any time
  const m = setup({ stopToExit: false }); getIn(m); drive(m.g, ['Up'], 40); press(m.g, 'E'); assert.equal(m.g.controlled, m.hero);
});
test('whoever else the key names can get in; others cannot', () => {
  const s = setup({ by: 'Ant' }); press(s.g, 'E'); assert.equal(s.g.controlled, s.hero, 'the hero is not named');
  const ant = s.g.add('Ant', 112, 100, true); s.g.controlled = ant; press(s.g, 'E'); assert.equal(s.g.controlled, s.car); assert.equal(ant.visible, false);
});

function near(got: number, want: number, within: number, what: string) { assert.ok(Math.abs(got - want) <= within, `${what}: ${got} (want ${want} ± ${within})`); }
if (failures.length) { console.error(failures.join('\n')); console.error(`\n${failures.length} failed, ${passed} passed`); process.exit(1); }
console.log(`✓ ${passed} drivable tests passed`);
