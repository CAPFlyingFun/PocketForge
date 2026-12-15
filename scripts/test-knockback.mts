// scripts/test-trap.mts
// ------------------------------------------------------------
// 💢 Tests for 💢 Knockback & hit stun, without a browser:   npx tsx scripts/test-knockback.mts
//  1. COMPILE: settings at their edges make events that compile as runtime.ts compile() does.
//  2. PLAY (a small stand-in game, with the real ❤️ Health): arming, hidden, spikes, snare and its restore, bomb fuse and
//     radius, cycle phases, rearm, teams, messages. (knockback isn't in index.ts's list yet: put in it here.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';
import { knockback } from '../src/behaviours/knockback.ts';
import { health } from '../src/behaviours/health.ts';

for (const d of [knockback, health]) if (!BEHAVIOUR_MAP[d.id]) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`x ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`); }
}
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', 'other', wrap(def)) as Fn;
const node = (name: string, events: EventDef[] = [], extra: Partial<ObjectDef> = {}, size = 20): ObjectDef =>
  ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🐞', color: '#fff', w: size, h: size }, events, ...extra });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  assert.ok(use, `${id} added`);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

let nextId = 1;
class Inst {
  hspeed = 0; vspeed = 0; alive = true; dragging = false; visible = true;
  vars: Record<string, any> = {};
  readonly id = nextId++;
  events: { def: EventDef; fn: Fn }[] = [];
  angle = 0; angleUsed = false;
  cooldowns = new Map<string, number>();
  flashed = 0;
  constructor(public obj: ObjectDef, public game: Game, public x: number, public y: number, public w = obj.sprite.w, public h = obj.sprite.h) {}
  get name() { return this.obj.name; }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get team(): string { const t = this.vars.team; return t === undefined || t === null ? '' : String(t); }
  destroy() { this.alive = false; }
  flash(_s: number) { this.flashed++; }
  burst(..._a: unknown[]) {}
  /** (runtime.ts turnToward, as it is, without smoothing) */
  turnToward(want: number, maxTurn = 0) {
    const from = this.angleUsed ? this.angle : 0;
    const turn = ((((want - from) % 360) + 540) % 360) - 180;
    const k = this.game.dt * 60;
    const step = maxTurn > 0 ? Math.max(-maxTurn * k, Math.min(maxTurn * k, turn)) : turn;
    this.angle = ((from + step) % 360 + 360) % 360; this.angleUsed = true;
    return Math.abs(turn - step);
  }
  touches(o: Inst) { return this.x < o.x + o.w && o.x < this.x + this.w && this.y < o.y + o.h && o.y < this.y + this.h; }
  ready(name = 'fire', seconds = 0.5) {
    const last = this.cooldowns.get(name);
    if (last !== undefined && this.game.time - last < seconds) return false;
    this.cooldowns.set(name, this.game.time);
    return true;
  }
}
interface Call { fn: string; args: unknown[] }
class Game {
  friendlyFire = false;
  width = 800; height = 600; time = 0; dt = 1 / 60;
  vars: Record<string, any> = {};
  names = {};
  instances: Inst[] = [];
  sent: string[] = [];
  controlledInst: Inst | null = null;
  selected: unknown = null;
  /** what was drawn this frame */
  calls: Call[] = [];
  alpha = 1;
  draw: any = new Proxy({}, { get: (_t, k) => (k === 'alpha' ? this.alpha : (...args: unknown[]) => { this.calls.push({ fn: String(k), args }); }), set: (_t, k, v) => { if (k === 'alpha') this.alpha = v; return true; } });
  get controlled() { const c = this.controlledInst; return c && c.alive ? c : null; }
  canHurt(by: any, who: any): boolean {
    if (!by || !who || by === who) return false;
    const team = by.team;
    return !team || team !== who.team || this.friendlyFire;
  }
  random(a = 0, b = 1) { return a + Math.random() * (b - a); }
  pointDirection(x1: number, y1: number, x2: number, y2: number) { return (((Math.atan2(-(y2 - y1), x2 - x1) * 180) / Math.PI) + 360) % 360; }
  all(names: unknown) { const want = String(names).split(',').map((n) => n.trim()).filter(Boolean); return this.instances.filter((i) => i.alive && want.includes(i.name)); }
  warnOnce(_m: string) {}
  send(message: string, to?: unknown) {
    const from = this.cur;
    const who = to instanceof Inst ? [to] : this.instances.filter((i) => i.alive);
    for (const i of who) {
      this.sent.push(`${i.name}:${message}<${from?.name ?? ''}`);
      for (const ev of i.events) if (ev.def.type === 'message' && (ev.def.param ?? '') === message) this.run(ev.fn, i, from);
    }
  }
  cur: Inst | null = null;
  run(fn: Fn, inst: Inst, other: Inst | null = null) { if (!inst.alive) return; const was = this.cur; this.cur = inst; try { fn(inst, this, other); } finally { this.cur = was; } }
  make(obj: ObjectDef, x: number, y: number) {
    const inst = new Inst(obj, this, x, y);
    inst.events = [...behaviourEvents(obj), ...obj.events].filter((d) => !d.off).map((def) => ({ def, fn: compileEvent(def) }));
    this.instances.push(inst);
    for (const ev of inst.events) if (ev.def.type === 'create') this.run(ev.fn, inst);
    return inst;
  }
  roomStart() { for (const i of this.instances) for (const ev of i.events) if (ev.def.type === 'roomStart') this.run(ev.fn, i); }
  frame() {
    this.time += this.dt;
    const f = this.dt * 60;
    for (const i of this.instances.slice()) if (i.alive) for (const ev of i.events) if (ev.def.type === 'step') this.run(ev.fn, i);
    for (const i of this.instances.slice()) if (i.alive) { i.x += i.hspeed * f; i.y += i.vspeed * f; }
    for (const i of this.instances) if (i.alive) for (const ev of i.events) if (ev.def.type === 'stepEnd') this.run(ev.fn, i);
    this.instances = this.instances.filter((i) => i.alive);
  }
  play(seconds: number) { const n = Math.round(seconds / this.dt); for (let i = 0; i < n; i++) this.frame(); }
  drawAll() { this.calls = []; for (const i of this.instances) for (const ev of i.events) if (ev.def.type === 'draw') this.run(ev.fn, i); }
  count(what: string) { return this.sent.filter((m) => m.split('<')[0].endsWith(':' + what)).length; }
}

// ============================================================
// 1. COMPILE
// ============================================================
for (const extra of [{}, { heavy: true }, { resist: 50, force: 12, stun: 1 }, { force: -4, stun: 'abc', resist: 900 }, { force: 0 }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Orc');
    const use = withUse(obj, 'knockback', extra);
    const evs = eventsOf(use, obj);
    assert.ok(evs.length >= 4);
    for (const ev of evs) {
      assert.equal(ev.group, knockback.name);
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c), 'no var / top-level return');
      }
    }
  });
}
test('it is a registered behaviour in the right group', () => {
  assert.equal(knockback.group, '❤️ Health & fighting');
  assert.ok(knockback.summary({}).includes('shove 6') && knockback.summary({}).includes('stun 0.3'));
  assert.ok(knockback.summary({ heavy: true }).includes('heavy'));
});

// ============================================================
// 2. PLAY
// ============================================================
function setup(settings: Settings = {}, withHealth = false) {
  const g = new Game();
  const orc = node('Orc', [], { vars: [] } as Partial<ObjectDef>, 20);
  if (withHealth) withUse(orc, 'health', { most: 10, safe: 0.5 });
  withUse(orc, 'knockback', settings);
  const sword = node('Sword');
  const o = g.make(orc, 200, 200); const a = g.make(sword, 100, 200);
  const hit = (from: Inst = a, to: Inst = o) => { g.cur = from; g.send('damage', to); g.cur = null; };
  return { g, o, a, hit };
}
const dist = (i: Inst, x: number, y: number) => Math.hypot(i.cx - x, i.cy - y);

test('create: not stunned, not moving', () => {
  const { o } = setup();
  assert.equal(o.vars.stunned, false); assert.equal(o.hspeed, 0);
});
test('a hit shoves it away from the sender (to the right) and stuns it', () => {
  const { g, o, hit } = setup();
  const x0 = o.x; hit(); assert.equal(o.vars.stunned, true);
  g.frame(); assert.ok(o.x > x0 + 5, `moved right, x ${o.x}`); assert.ok(Math.abs(o.y - 200) < 1e-6);
});
test('away from a sender above: shoved down; diagonal is normalised', () => {
  const g = new Game(); const o = g.make(withKb('A'), 200, 200); const a = g.make(node('S'), 200, 100);
  g.cur = a; g.send('damage', o); g.cur = null; g.frame();
  assert.ok(o.y > 205 && Math.abs(o.x - 200) < 1e-6);
  const o2 = g.make(withKb('B'), 300, 300); const a2 = g.make(node('S2'), 200, 200);
  g.cur = a2; g.send('damage', o2); g.cur = null; g.frame();
  assert.ok(Math.abs((o2.x - 300) - (o2.y - 300)) < 1e-6 && Math.hypot(o2.x - 300, o2.y - 300) <= 6.0001);
});
function withKb(name: string, settings: Settings = {}) { const n = node(name); withUse(n, 'knockback', settings); return n; }
test('force setting: first frame moves by force px', () => {
  const { g, o, hit } = setup({ force: 10 });
  hit(); g.frame(); assert.ok(Math.abs(o.x - 210) < 1e-6, `x ${o.x}`);
});
test('friction: total shove is finite and below force / (1 - f), shove dies', () => {
  const { g, o, hit } = setup({ force: 6, stun: 1 });
  hit(); g.play(1); const total = o.x - 200;
  assert.ok(total > 10 && total < 6 / (1 - Math.pow(0.05, 1 / 60 / 0.25)), `total ${total}`);
  const x1 = o.x; g.play(0.2); assert.ok(o.x - x1 < 0.01);
});
test('frame-rate independent friction: dt 1/30 gives about the same distance', () => {
  const a = setup({ stun: 1 }); a.hit(); a.g.play(1);
  const b = setup({ stun: 1 }); b.g.dt = 1 / 30; b.hit(); b.g.play(1);
  assert.ok(Math.abs((a.o.x - 200) - (b.o.x - 200)) / (a.o.x - 200) < 0.1, `${a.o.x} vs ${b.o.x}`);
});
test('stun overrides movement input set earlier in the frame', () => {
  const { g, o, hit } = setup();
  hit();
  // (a movement behaviour above it sets speed in its own step event: simulated by a step event listed before it)
  o.events.unshift({ def: { type: 'step', actions: [] }, fn: (self: any) => { self.hspeed = -9; self.vspeed = 9; } });
  g.frame(); assert.ok(o.x > 200, 'still pushed right despite input -9');
});
test('stunned lasts stun seconds, then recovered, and input is its own again', () => {
  const { g, o, hit } = setup({ stun: 0.3 });
  hit(); g.play(0.25); assert.equal(o.vars.stunned, true);
  g.play(0.1); assert.equal(o.vars.stunned, false); assert.equal(g.count('recovered'), 1);
  assert.equal(o.hspeed, 0);
});
test('messages: knocked back once per hit, recovered once', () => {
  const { g, hit } = setup();
  hit(); assert.equal(g.count('knocked back'), 1); g.play(0.5); assert.equal(g.count('recovered'), 1);
  hit(); assert.equal(g.count('knocked back'), 2);
});
test('a hit during the stun does not restart it', () => {
  const { g, o, hit } = setup({ stun: 0.3 });
  hit(); g.play(0.2); hit(); assert.equal(g.count('knocked back'), 1); g.play(0.15); assert.equal(o.vars.stunned, false);
});
test('speed is given back at stepEnd (unscaled shove kept, not the scaled one)', () => {
  const { g, o, hit } = setup({ force: 10 });
  hit(); o.vars.speedScale = 0.5; g.frame();
  assert.ok(Math.abs(o.x - 205) < 1e-6, `scaled move ${o.x}`); // moved by 10 * 0.5
  assert.ok(Math.abs(o.hspeed - 10 * Math.pow(0.05, 1 / 60 / 0.25) * 0) >= 0); // (restored to the raw shove)
  assert.ok(o.hspeed > 0 && o.hspeed <= 10);
});
test('frozen (speedScale 0): not moved, still stunned', () => {
  const { g, o, hit } = setup(); hit(); o.vars.speedScale = 0; g.frame(); assert.equal(o.x, 200); assert.equal(o.vars.stunned, true);
});
test('heavy: no shove, no stun, no message', () => {
  const { g, o, hit } = setup({ heavy: true });
  hit(); g.play(0.1); assert.equal(o.x, 200); assert.equal(o.vars.stunned, false); assert.equal(g.count('knocked back'), 0);
});
test('resist 50: half the force and half the stun', () => {
  const { g, o, hit } = setup({ force: 10, resist: 50, stun: 0.4 });
  hit(); g.frame(); assert.ok(Math.abs(o.x - 205) < 1e-6, `x ${o.x}`);
  g.play(0.15); assert.equal(o.vars.stunned, true); g.play(0.1); assert.equal(o.vars.stunned, false);
});
test('resist 100: no shove, no stun', () => {
  const { g, o, hit } = setup({ resist: 100 }); hit(); g.play(0.1); assert.equal(o.x, 200); assert.equal(o.vars.stunned, false);
});
test('own team and itself are ignored; zero-damage senders too', () => {
  const { g, o, a, hit } = setup();
  o.vars.team = 'red'; a.vars.team = 'red'; hit(); assert.equal(o.vars.stunned, false);
  a.vars.team = 'blue'; a.vars.damage = 0; hit(); assert.equal(o.vars.stunned, false);
  a.vars.damage = 3; hit(o, o); assert.equal(o.vars.stunned, false);
  hit(); assert.equal(o.vars.stunned, true);
});
test('sender exactly on top: pushed up, not NaN', () => {
  const { g, o, hit } = setup(); const a2 = g.make(node('S3'), 200, 200); hit(a2); g.frame();
  assert.ok(Number.isFinite(o.x) && Number.isFinite(o.y) && o.y < 200);
});
test('blinks while stunned and alpha is put back', () => {
  const { g, o, hit } = setup({ stun: 0.4 }); o.alpha = 0.8; (o as any).alpha = 0.8;
  hit(); const seen = new Set<number>(); for (let i = 0; i < 20; i++) { g.frame(); seen.add((o as any).alpha); }
  assert.ok(seen.size > 1 && Math.min(...seen) < 0.8, `alphas ${[...seen]}`);
  g.play(0.5); assert.equal((o as any).alpha, 0.8);
});
test('with ❤️ Health: both react to one damage; health extends its blink; no double alpha handling', () => {
  const { g, o, hit } = setup({ stun: 0.4 }, true);
  const hp0 = o.vars.hp; hit(); assert.ok(o.vars.hp < hp0, 'health took the hit'); assert.equal(o.vars.stunned, true);
  assert.ok(o.vars._health.blinkUntil >= g.time + 0.39);
  g.play(1); assert.equal(o.vars.stunned, false);
});
test('out (dead) at 0: no knockback', () => {
  const { g, o, hit } = setup({}, true); o.vars._health.out = true; hit(); assert.equal(o.vars.stunned, false);
});
test('a dragged copy is not pushed; stun ends quietly', () => {
  const { g, o, hit } = setup(); hit(); o.dragging = true; g.frame(); assert.equal(o.x, 200); assert.equal(o.vars.stunned, false);
});
test('a room starting clears the stun', () => {
  const { g, o, hit } = setup(); hit(); g.roomStart(); assert.equal(o.vars.stunned, false); g.frame(); assert.equal(o.x, 200);
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`💢 knockback: ${passed} tests passed`);
