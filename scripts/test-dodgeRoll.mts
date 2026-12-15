// scripts/test-dodgeRoll.mts
// ------------------------------------------------------------
// 🤸 Tests for 🤸 Dodge roll, without a browser:   npx tsx scripts/test-dodgeRoll.mts
//  1. COMPILE: settings at their edges make events that compile and keep make.ts's code rules.
//  2. PLAY (a small stand-in game): the roll's distance and time, direction, i-frames, Health, cooldown, messages, stamina.
// (dodgeRoll isn't in index.ts's list yet: put in it here.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';
import { dodgeRoll } from '../src/behaviours/dodgeRoll.ts';
import { health } from '../src/behaviours/health.ts';

for (const d of [dodgeRoll, health]) if (!BEHAVIOUR_MAP[d.id]) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`x ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`); }
}
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const dt = game.dt;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', 'other', wrap(def)) as Fn;
const node = (name: string, events: EventDef[] = []): ObjectDef => ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🐞', color: '#fff', w: 20, h: 20 }, events });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  assert.ok(use, `${id} added`);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

class Inst {
  hspeed = 0; vspeed = 0; gravity = 0; alive = true; dragging = false; onGround = true;
  path: unknown = null; attachedTo: unknown = null; carriedBy: unknown = null;
  vars: Record<string, any> = {};
  events: { def: EventDef; fn: Fn }[] = [];
  constructor(public obj: ObjectDef, public game: Game, public x: number, public y: number) {}
  get name() { return this.obj.name; }
  get cx() { return this.x + 10; }
  get cy() { return this.y + 10; }
}
class Game {
  time = 0; dt = 1 / 60; is3d = false;
  vars: Record<string, any> = {};
  joy = { x: 0, y: 0 };
  instances: Inst[] = [];
  sent: string[] = [];
  /** Keys pressed THIS frame only (keyPressedRaw: whose turn it is does not matter). */
  pressedNow = new Set<string>();
  /** A normal keyPressed would be false here: it is not this copy's turn for input. */
  keyPressed(_k: string) { return false; }
  keyPressedRaw(k: string) { return this.pressedNow.has(k); }
  names = new Proxy({}, { has: () => false });
  cur: Inst | null = null;
  canHurt() { return true; }
  send(message: string, to?: Inst) {
    this.sent.push(message);
    const who = to ? [to] : this.instances;
    for (const i of who) for (const ev of i.events) if (ev.def.type === 'message' && (ev.def.param ?? '') === message) this.run(ev.fn, i, this.cur);
  }
  run(fn: Fn, inst: Inst, other: Inst | null = null) { const was = this.cur; this.cur = inst; try { fn(inst, this, other); } finally { this.cur = was; } }
  make(obj: ObjectDef, x: number, y: number) {
    const inst = new Inst(obj, this, x, y);
    inst.events = [...behaviourEvents(obj), ...obj.events].filter((d) => !d.off).map((def) => ({ def, fn: compileEvent(def) }));
    this.instances.push(inst);
    for (const ev of inst.events) if (ev.def.type === 'create') this.run(ev.fn, inst);
    return inst;
  }
  /** One frame: the "movement behaviour" sets the speed from the push (as top-down does), then events, then the move. */
  frame(walk = 2) {
    this.time += this.dt;
    for (const i of this.instances) {
      i.hspeed = this.joy.x * walk; i.vspeed = this.joy.y * walk;   // (what the movement behaviour set just before)
      for (const ev of i.events) if (ev.def.type === 'step') this.run(ev.fn, i);
      i.x += i.hspeed * this.dt * 60; i.y += i.vspeed * this.dt * 60;
    }
    this.pressedNow.clear();
  }
  press(k: string) { this.pressedNow.add(k); }
  play(seconds: number) { const n = Math.round(seconds / this.dt); for (let i = 0; i < n; i++) this.frame(); }
  count(m: string) { return this.sent.filter((s) => s === m).length; }
}
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b} (±${tol})`);
const roller = (g: Game, settings: Settings = {}, x = 100, y = 100) => {
  const o = node('Hero');
  withUse(o, 'dodgeRoll', settings);
  return g.make(o, x, y);
};

// ============================================================
// 1. COMPILE
// ============================================================
for (const extra of [{}, { rollKey: '' }, { rollDist: 99999, rollTime: 0, rollCool: -3 }, { staminaCost: 30, staminaVar: 'my stamina!' }, { safeTime: 0 }, { rollAir: true, safeTime: 'abc' }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Hero');
    const use = withUse(obj, 'dodgeRoll', extra);
    const evs = eventsOf(use, obj);
    assert.equal(evs.length, 2);
    for (const ev of evs) {
      assert.equal(ev.group, 'Dodge roll');
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c) && !/^(const|let)\s/m.test(c), `${ev.type}: style rules`);
      }
    }
    for (const o of dodgeRoll.optional ?? []) compileEvent(o.make(use.settings as Settings, obj));
    dodgeRoll.summary?.(use.settings as Settings); dodgeRoll.warn?.(use.settings as Settings, obj);
  });
}

// ============================================================
// 2. PLAY
// ============================================================
test('top-down: rolls the pushed way, the set distance, in the set time', () => {
  const g = new Game();
  const h = roller(g, { rollDist: 120, rollTime: 0.3 });
  g.joy = { x: 0, y: 1 };
  g.frame();
  const y0 = h.y;
  g.joy = { x: 0, y: 0 };
  g.press('X'); g.frame();
  assert.equal(h.vars.rolling, true);
  g.play(0.45);
  assert.equal(h.vars.rolling, false);
  near(h.y - y0, 120, 4, 'distance down');
  near(h.x, 100, 0.01, 'no sideways drift');
});
test('top-down: a diagonal push rolls the diagonal at the same distance', () => {
  const g = new Game();
  const h = roller(g, { rollDist: 100, rollTime: 0.25 });
  g.joy = { x: 1, y: 1 };
  g.frame();
  const x0 = h.x, y0 = h.y;
  g.joy = { x: 0, y: 0 };
  g.press('X'); g.frame();
  g.play(0.4);
  near(Math.hypot(h.x - x0, h.y - y0), 100, 4, 'diagonal distance');
  near(h.x - x0, h.y - y0, 1, 'equal both ways');
});
test('no push: it rolls the way it last moved', () => {
  const g = new Game();
  const h = roller(g, { rollDist: 100, rollTime: 0.2 });
  g.joy = { x: -1, y: 0 };
  g.frame();
  g.joy = { x: 0, y: 0 };
  const x0 = h.x;
  g.press('X'); g.play(0.4);
  assert.ok(h.x < x0 - 90, `went left (${h.x - x0})`);
});
test('the key is read raw: it rolls although the ordinary keyPressed says no', () => {
  const g = new Game();
  const h = roller(g);
  g.press('X'); g.frame();
  assert.equal(h.vars.rolling, true);
  assert.equal(g.keyPressed('X'), false);
});
test('another key, and no key at all', () => {
  const g = new Game();
  const h = roller(g, { rollKey: 'C' });
  g.press('X'); g.frame();
  assert.equal(h.vars.rolling, false, 'X does nothing');
  g.press('C'); g.frame();
  assert.equal(h.vars.rolling, true);
  const g2 = new Game();
  const h2 = roller(g2, { rollKey: '' });
  g2.press('X'); g2.frame();
  assert.equal(h2.vars.rolling, false);
});
test('invulnerable for the roll only, and its own time when set shorter', () => {
  const g = new Game();
  const h = roller(g, { rollTime: 0.3, safeTime: 0.1 });
  g.press('X'); g.frame();
  assert.equal(h.vars.invulnerable, true);
  g.play(0.05);
  assert.equal(h.vars.invulnerable, true);
  g.play(0.15);
  assert.equal(h.vars.invulnerable, false, 'safe time over, still rolling');
  assert.equal(h.vars.rolling, true);
  const g2 = new Game();
  const h2 = roller(g2, { rollTime: 0.3 });
  g2.press('X'); g2.frame(); g2.play(0.2);
  assert.equal(h2.vars.invulnerable, true, 'blank safe time: the whole roll');
  g2.play(0.2);
  assert.equal(h2.vars.invulnerable, false);
});
test('❤️ Health ignores a hit during the roll and takes one after it', () => {
  const g = new Game();
  const o = node('Hero');
  withUse(o, 'health', { most: 10, bar: 'never' });
  withUse(o, 'dodgeRoll', { rollTime: 0.3, rollCool: 0 });
  const h = g.make(o, 100, 100);
  const foe = g.make(node('Foe'), 300, 300);
  foe.vars.damage = 3;
  g.press('X'); g.frame(); g.play(0.1);
  g.send('damage', h); // (sent by the last current instance: none -> other null)
  const hit = (from: Inst) => { g.cur = from; g.send('damage', h); g.cur = null; };
  hit(foe);
  assert.equal(h.vars.hp, 10, 'no damage while rolling');
  g.play(0.4);
  hit(foe);
  assert.equal(h.vars.hp, 7, 'damage after');
});
test('cooldown: no second roll until it is over; rollCooldown counts down', () => {
  const g = new Game();
  const h = roller(g, { rollTime: 0.2, rollCool: 1 });
  g.press('X'); g.frame(); g.play(0.25);
  assert.equal(h.vars.rolling, false);
  assert.ok(h.vars.rollCooldown > 0.7 && h.vars.rollCooldown <= 1, `cooldown ${h.vars.rollCooldown}`);
  g.press('X'); g.frame();
  assert.equal(h.vars.rolling, false, 'still cooling down');
  g.play(1.1);
  g.press('X'); g.frame();
  assert.equal(h.vars.rolling, true, 'ready again');
  assert.equal(g.count('rolled'), 2);
});
test('messages: "rolled" once a roll, "roll ready" once per cooldown', () => {
  const g = new Game();
  roller(g, { rollTime: 0.2, rollCool: 0.5 });
  g.press('X'); g.frame();
  assert.equal(g.count('rolled'), 1);
  assert.equal(g.count('roll ready'), 0);
  g.play(1.5);
  assert.equal(g.count('roll ready'), 1);
  assert.equal(g.count('rolled'), 1);
});
test('optional events are offered and messageEvents listen', () => {
  const g = new Game();
  const o = node('Hero');
  withUse(o, 'dodgeRoll', {});
  o.events.push(dodgeRoll.optional![0].make({}, o));
  assert.equal(o.events[0].type, 'message');
  assert.equal(o.events[0].param, 'rolled');
  const h = g.make(o, 0, 0);
  g.press('X'); g.frame();
  assert.equal(h.vars.rolling, true);
});
test('stamina: the copy\'s own variable is needed and spent; too little: no roll', () => {
  const g = new Game();
  const h = roller(g, { staminaCost: 30, rollCool: 0, rollTime: 0.1 });
  h.vars.stamina = 70;
  g.press('X'); g.frame(); g.play(0.2);
  assert.equal(h.vars.stamina, 40);
  g.press('X'); g.frame(); g.play(0.2);
  assert.equal(h.vars.stamina, 10);
  g.press('X'); g.frame();
  assert.equal(h.vars.rolling, false, '10 < 30: no roll');
  assert.equal(h.vars.stamina, 10);
});
test('stamina: the game\'s variable when the copy has none; none at all: free', () => {
  const g = new Game();
  g.vars.stamina = 50;
  const h = roller(g, { staminaCost: 20, rollCool: 0, rollTime: 0.1 });
  g.press('X'); g.frame(); g.play(0.2);
  assert.equal(g.vars.stamina, 30);
  assert.equal(h.vars.stamina, undefined);
  const g2 = new Game();
  const h2 = roller(g2, { staminaCost: 20 });
  g2.press('X'); g2.frame();
  assert.equal(h2.vars.rolling, true, 'no stamina variable: free');
});
test('platformer: rolls across on the ground only (not in the air unless allowed)', () => {
  const g = new Game();
  const h = roller(g, { rollDist: 100, rollTime: 0.2 });
  h.vars._plat = { face: -1 };
  g.press('X'); g.frame(); g.play(0.3);
  assert.ok(h.x < 100 - 90 && h.y === 100, `rolled left along the ground (${h.x}, ${h.y})`);
  const g2 = new Game();
  const a = roller(g2);
  a.vars._plat = { face: 1 }; a.onGround = false;
  g2.press('X'); g2.frame();
  assert.equal(a.vars.rolling, false, 'not in the air');
  const g3 = new Game();
  const b = roller(g3, { rollAir: true });
  b.vars._plat = { face: 1 }; b.onGround = false;
  g3.press('X'); g3.frame();
  assert.equal(b.vars.rolling, true, 'allowed in the air');
});
test('never moved, top-down: it rolls the way it faces (default right)', () => {
  const g = new Game();
  const h = roller(g, { rollDist: 100, rollTime: 0.2 });
  (h as any).facing = 90;   // up
  g.press('X'); g.play(0.4);
  assert.ok(h.y < 100 - 90 && Math.abs(h.x - 100) < 0.5, `rolled up (${h.x}, ${h.y})`);
  const g2 = new Game();
  const r = roller(g2, { rollDist: 100, rollTime: 0.2 });
  g2.press('X'); g2.play(0.4);
  assert.ok(r.x > 190, 'right by default');
});
test('nothing while dragged or on a path; the roll ends cleanly at the same distance at 30 and 120 fps', () => {
  const g = new Game();
  const h = roller(g);
  h.dragging = true;
  g.press('X'); g.frame();
  assert.equal(h.vars.rolling, false);
  for (const fps of [30, 120]) {
    const g2 = new Game(); g2.dt = 1 / fps;
    const r = roller(g2, { rollDist: 100, rollTime: 0.3 });
    g2.joy = { x: 1, y: 0 }; g2.frame();
    const x0 = r.x;
    g2.joy = { x: 0, y: 0 };
    g2.press('X'); g2.play(0.5);
    near(r.x - x0, 100, 8, `${fps} fps distance`);
  }
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`ok: ${passed} passed`);
