// scripts/test-turret.mts
// ------------------------------------------------------------
// 🗼 Tests for 🗼 Turret, without a browser:   npx tsx scripts/test-turret.mts
//  1. COMPILE: settings at their edges make events that compile as runtime.ts compile() does.
//  2. PLAY (a small stand-in game): turning and range, nearest target, each shot kind, damage by 📨 attack into ❤️ Health,
//     a target with no Health, teams, ammo and reload, a stationary node, the range ring, a room starting.
//  (turret isn't in index.ts's list yet: put in it here.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';
import { turret } from '../src/behaviours/turret.ts';
import { health } from '../src/behaviours/health.ts';

for (const d of [turret, health]) if (!BEHAVIOUR_MAP[d.id]) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }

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
const KINDS = ['bullet', 'homing', 'spread', 'lobbed'];
for (const extra of [...KINDS.map((kind) => ({ kind })), { ammo: 5, reload: 0 }, { rotate: false, point: 'Muzzle' }, { target: 'Bob\'s "Hut", Orc', hpVar: 'my life!', ring: false }, { damage: -5, range: 'abc', every: 0, count: 99, spread: 9999, splash: -1, arc: 'x' }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Tower');
    const use = withUse(obj, 'turret', extra);
    const evs = eventsOf(use, obj);
    assert.equal(evs.length, 4);
    for (const ev of evs) {
      assert.equal(ev.group, 'Turret');
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c) && !/^(const|let)\s/m.test(c), `${ev.type}: style rules`);
      }
    }
    for (const o of turret.optional ?? []) compileEvent(o.make(use.settings as Settings, obj));
    turret.summary?.(use.settings as Settings); turret.warn?.(use.settings as Settings, obj);
  });
}
test('it is in ❤️ Health & fighting', () => assert.equal(turret.group, '❤️ Health & fighting'));

// ============================================================
// 2. PLAY
// ============================================================
const dummyObj = (hp = 10, safe = 0) => { const o = node('Goblin'); withUse(o, 'health', { most: hp, bar: 'never', safe }); return o; };
const tower = (g: Game, settings: Settings, x = 100, y = 100) => {
  const o = node('Tower');
  withUse(o, 'turret', { target: 'Goblin', every: 0.5, ...settings });
  return g.make(o, x, y);
};

test('it turns toward the nearest in range, not one out of range, and fires once lined up', () => {
  const g = new Game();
  const far = g.make(dummyObj(), 100, 600);       // 500 px under it: out of a 250 range
  const near = g.make(dummyObj(), 200, 100);
  const t = tower(g, { turning: 3, speed: 20 });
  g.frame();
  assert.equal(g.count('fired'), 1, 'it was already facing right: fires at once');
  const t2 = tower(g, { turning: 3, damage: 1 }, 300, 300);
  g.make(dummyObj(), 300, 200);                   // straight up from t2 (it starts facing right, 0)
  g.frame();
  assert.ok(t2.angle > 0 && t2.angle < 5, `turning 3 degrees a frame (${t2.angle})`);
  g.play(0.5);
  assert.ok(Math.abs(t2.angle - 90) < 1, `faces it (${t2.angle})`);
  assert.equal(far.vars.hp, 10);
  g.play(0.5);
  assert.ok(near.vars.hp < 10, 'the near one was shot');
  assert.ok(t.angle < 1, 'and the first tower stayed facing it');
});
test('range: a target at the edge is shot, one just beyond is not', () => {
  const g = new Game();
  const inside = g.make(dummyObj(), 100 + 240, 100);
  tower(g, { range: 250, speed: 20 });
  g.play(2);
  assert.ok(inside.vars.hp < 10, `in range hit (${inside.vars.hp})`);
  const g2 = new Game();
  const outside = g2.make(dummyObj(), 100 + 260, 100);
  tower(g2, { range: 250, speed: 20 });
  g2.play(2);
  assert.equal(outside.vars.hp, 10);
  assert.equal(g2.count('fired'), 0);
});
test('nearest: it shoots the closer of two', () => {
  const g = new Game();
  const a = g.make(dummyObj(100), 200, 100), b = g.make(dummyObj(100), 160, 100);
  tower(g, { every: 10, damage: 5, speed: 20 });
  g.play(0.5);
  assert.equal(b.vars.hp, 95);
  assert.equal(a.vars.hp, 100);
});
test('bullet: damage goes by 📨 attack into ❤️ Health, at the cooldown, and the shot is gone after it hits', () => {
  const g = new Game();
  const d = g.make(dummyObj(), 200, 100);
  const t = tower(g, { damage: 2, every: 1, speed: 20 });
  g.play(3.2);
  assert.equal(d.vars.hp, 2, `4 hits of 2: 10 - 8 (hp ${d.vars.hp})`);
  assert.ok(g.sent.some((m) => m.startsWith('Goblin:attack<Tower')));
  assert.equal(t.vars._tur.shots.length, 0);
  assert.equal(t.vars.damage, 2);
});
test('a shot flies: it is not an instant hit', () => {
  const g = new Game();
  const d = g.make(dummyObj(), 600 - 20, 100);
  tower(g, { range: 600, speed: 5, every: 10, damage: 1 });
  g.play(0.2);
  assert.equal(d.vars.hp, 10, 'still in the air');
  g.play(2);
  assert.equal(d.vars.hp, 9);
});
test('spread: N bullets, fanned; a target dead ahead is hit by one', () => {
  const g = new Game();
  g.make(dummyObj(100), 300, 100);
  const t = tower(g, { kind: 'spread', count: 5, spread: 40, every: 10, speed: 5, damage: 1, range: 400 });
  g.frame();
  const shots = t.vars._tur.shots;
  assert.equal(shots.length, 5);
  const dirs = shots.map((s: any) => Math.round(Math.atan2(-s.vy, s.vx) * 180 / Math.PI)).sort((a: number, b: number) => a - b);
  assert.deepEqual(dirs, [-20, -10, 0, 10, 20]);
  assert.equal(g.count('fired'), 1, 'one volley');
});
test('homing: it bends toward a target that moves away from where it was fired at', () => {
  const g = new Game();
  const d = g.make(dummyObj(), 300, 100);
  tower(g, { kind: 'homing', range: 400, every: 10, speed: 6, steer: 6, damage: 3 });
  g.frame();
  d.vspeed = -2;                    // it walks off up the screen
  g.play(3);
  assert.equal(d.vars.hp, 7, `homing hit a moving target (hp ${d.vars.hp})`);
  const g2 = new Game();
  const e = g2.make(dummyObj(), 300, 100);
  tower(g2, { kind: 'bullet', range: 400, every: 10, speed: 6, damage: 3 });
  g2.frame();
  e.vspeed = -2;
  g2.play(3);
  assert.equal(e.vars.hp, 10, 'a plain bullet misses the same target');
});
test('lobbed: it arcs (drawn lifted), lands after its flight and splashes everything in the radius -- not outside', () => {
  const g = new Game();
  const mid = g.make(dummyObj(), 300, 100);
  const beside = g.make(dummyObj(), 300, 150);            // 50 px from the middle: inside 60
  const away = g.make(dummyObj(), 300, 260);              // 160 px: outside
  const t = tower(g, { kind: 'lobbed', range: 400, every: 10, speed: 4, splash: 60, damage: 4 });
  g.frame();
  assert.equal(t.vars._tur.shots.length, 1);
  g.play(0.5);
  const b = t.vars._tur.shots[0];
  assert.ok(b && b.lift > 10, `in the air, lifted (${b?.lift})`);
  assert.equal(mid.vars.hp, 10, 'nothing yet');
  g.drawAll();
  assert.ok(g.calls.some((c) => c.fn === 'circle'), 'drawn');
  g.play(2);
  assert.equal(t.vars._tur.shots.length, 0);
  assert.equal(mid.vars.hp, 6);
  assert.equal(beside.vars.hp, 6, 'splashed');
  assert.equal(away.vars.hp, 10, 'out of the splash');
  assert.equal(t.vars._tur.booms.length, 0, 'the splash has faded');
});
test('a target with no Health: its own variable goes down; at 0 it is destroyed', () => {
  const g = new Game();
  const o = node('Goblin');
  const d = g.make(o, 200, 100);
  d.vars.hp = 3;
  tower(g, { damage: 2, every: 0.5, speed: 20 });
  g.play(2);
  assert.equal(d.vars.hp, 0);
  assert.ok(!d.alive);
  assert.equal(g.count('landed'), 2);
});
test('teams: it never shoots its own team', () => {
  const g = new Game();
  const d = g.make(dummyObj(), 200, 100);
  d.vars.team = 'red';
  const t = tower(g, { speed: 20 });
  t.vars.team = 'red';
  g.play(1);
  assert.equal(d.vars.hp, 10);
  assert.equal(g.count('fired'), 0, 'not even aimed at');
});
test('safe time: ❤️ Health that can\'t be hurt now is not a target', () => {
  const g = new Game();
  const d = g.make(dummyObj(10, 5), 200, 100);
  tower(g, { speed: 20, every: 0.2 });
  g.play(1.5);
  assert.equal(d.vars.hp, 9, 'one hit, then it was safe');
});
test('the player is the target when none is named', () => {
  const g = new Game();
  const p = g.make(dummyObj(), 200, 100);
  g.controlledInst = p;
  const o = node('Tower');
  withUse(o, 'turret', { speed: 20 });
  g.make(o, 100, 100);
  g.play(1);
  assert.ok(p.vars.hp < 10);
});
test('ammo: it fires its clip, reloads, and carries on; it sends out of ammo / reloaded', () => {
  const g = new Game();
  g.make(dummyObj(1000), 200, 100);
  const t = tower(g, { ammo: 3, reload: 2, every: 0.1, speed: 20 });
  g.play(1);
  assert.equal(g.count('fired'), 3);
  assert.equal(g.count('out of ammo'), 1);
  assert.equal(t.vars.ammo, 0);
  g.play(2);
  assert.equal(g.count('reloaded'), 1);
  assert.ok(g.count('fired') > 3, 'firing again');
});
test('no turning: it fires at once without rotating', () => {
  const g = new Game();
  const d = g.make(dummyObj(), 100, 250);
  const t = tower(g, { rotate: false, speed: 20, every: 10, range: 300 });
  g.play(0.6);
  assert.equal(t.angleUsed, false);
  assert.equal(d.vars.hp, 9);
});
test('stationary: it never moves', () => {
  const g = new Game();
  g.make(dummyObj(100), 200, 100);
  const t = tower(g, { speed: 20 });
  g.play(2);
  assert.deepEqual([t.x, t.y], [100, 100]);
});
test('dragged, hidden or out: it does not fire (shots already flying still land)', () => {
  const g = new Game();
  const d = g.make(dummyObj(100), 400, 100);
  const t = tower(g, { range: 400, speed: 5, every: 0.1 });
  g.play(0.3);
  const fired = g.count('fired');
  assert.ok(fired > 0);
  t.visible = false;
  g.play(1);
  assert.equal(g.count('fired'), fired);
  t.visible = true; t.dragging = true;
  g.play(0.5);
  assert.equal(g.count('fired'), fired);
  t.dragging = false; t.vars._health = undefined;
  assert.ok(d.vars.hp < 100);
});
test('range ring: drawn only when selected (or showRange), and not when the ring is off', () => {
  const g = new Game();
  const t = tower(g, { range: 123 });
  const ring = () => g.calls.filter((c) => c.fn === 'circle' && c.args[2] === 123);
  g.drawAll();
  assert.equal(ring().length, 0, 'not selected');
  g.selected = t; g.drawAll();
  assert.equal(ring().length, 2, 'selected: fill and outline');
  g.selected = [t]; g.drawAll();
  assert.equal(ring().length, 2);
  g.selected = null; t.vars.showRange = true; g.drawAll();
  assert.equal(ring().length, 2);
  const g2 = new Game();
  const t2 = tower(g2, { range: 123, ring: false });
  g2.selected = t2; g2.drawAll();
  assert.equal(g2.calls.filter((c) => c.fn === 'circle' && c.args[2] === 123).length, 0);
});
test('a room starting drops the shots', () => {
  const g = new Game();
  g.make(dummyObj(100), 700, 100);
  const t = tower(g, { range: 800, speed: 2, every: 10 });
  g.play(0.2);
  assert.ok(t.vars._tur.shots.length > 0);
  g.roomStart();
  assert.equal(t.vars._tur.shots.length, 0);
});
test('its own damage variable is kept', () => {
  const g = new Game();
  const d = g.make(dummyObj(), 200, 100);
  const o = node('Tower', [], { vars: [{ name: 'damage', value: 5 }] } as any);
  withUse(o, 'turret', { target: 'Goblin', damage: 1, speed: 20 });
  const t = g.make(o, 100, 100);
  t.vars.damage = 4;
  g.play(0.2);
  assert.equal(d.vars.hp, 6);
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`ok: ${passed} passed`);
