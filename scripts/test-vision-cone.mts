// scripts/test-vision-cone.mts
// ------------------------------------------------------------
// 👁️ Tests for 👁️ Vision cone, without a browser:   npx tsx scripts/test-vision-cone.mts
//  1. COMPILE: settings at their edges make events that compile as runtime.ts compile() does.
//  2. PLAY (a small stand-in game): spotting inside / outside the cone, range, walls (nodes and tiles) blocking,
//     the meter filling and draining, 📨 spotted + alert = 1, reverting after the hold, sweeping, drawing.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';
import { visionCone } from '../src/behaviours/visionCone.ts';

if (!BEHAVIOUR_MAP[visionCone.id]) { BEHAVIOURS.push(visionCone); BEHAVIOUR_MAP[visionCone.id] = visionCone; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`x ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`); }
}
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const dt = game.dt;\nconst draw = game.draw;\nwith (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', 'other', wrap(def)) as Fn;
const node = (name: string, size = 20): ObjectDef => ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🐞', color: '#fff', w: size, h: size }, events: [] });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  assert.ok(use, `${id} added`);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

let nextId = 1;
class Inst {
  hspeed = 0; vspeed = 0; alive = true; readonly id = nextId++;
  vars: Record<string, any> = {};
  events: { def: EventDef; fn: Fn }[] = [];
  constructor(public obj: ObjectDef, public game: Game, public x: number, public y: number, public w = obj.sprite.w, public h = obj.sprite.h) {}
  get name() { return this.obj.name; }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get direction() { return (((Math.atan2(-this.vspeed, this.hspeed) * 180) / Math.PI) + 360) % 360; }
  destroy() { this.alive = false; }
}
class Game {
  width = 800; height = 600; time = 0; dt = 1 / 60;
  vars: Record<string, any> = {};
  instances: Inst[] = [];
  sent: string[] = [];
  tiles: { size: number; cells: Record<string, string> } | undefined;
  controlledInst: Inst | null = null;
  cur: Inst | null = null;
  fan: { x: number; y: number }[] = []; fills: string[] = [];
  /** (a recording canvas: the path's points and its fill) */
  ctx = {
    save() {}, restore() {}, beginPath: () => { this.fan = []; }, closePath() {},
    moveTo: (x: number, y: number) => this.fan.push({ x, y }), lineTo: (x: number, y: number) => this.fan.push({ x, y }),
    fill: () => { this.fills.push(String(this.ctx.fillStyle)); }, fillStyle: '',
  };
  draw: any = { ctx: this.ctx, map: null, alpha: 1 };
  get controlled() { return this.controlledInst; }
  get roomTiles() { return this.tiles; }
  paint(rows: string[], size = 40) { this.tiles = { size, cells: {} }; rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') this.tiles!.cells[`${c},${r}`] = 'wall'; })); }
  solidAt(x: number, y: number) { const s = this.tiles?.size || 40; return this.tiles?.cells[`${Math.floor(x / s)},${Math.floor(y / s)}`] === 'wall'; }
  all(names: unknown) { const want = String(names).split(',').map((n) => n.trim()).filter(Boolean); return this.instances.filter((i) => i.alive && want.includes(i.name)); }
  send(message: string, to?: unknown) {
    const from = this.cur;
    const who = to instanceof Inst ? [to] : this.all(to);
    for (const i of who) { this.sent.push(`${i.name}:${message}<${from?.name ?? ''}`); for (const ev of i.events) if (ev.def.type === 'message' && (ev.def.param ?? '') === message) this.run(ev.fn, i); }
  }
  run(fn: Fn, inst: Inst) { const was = this.cur; this.cur = inst; try { fn(inst, this, null); } finally { this.cur = was; } }
  make(obj: ObjectDef, x: number, y: number, w?: number, h?: number) {
    const inst = new Inst(obj, this, x, y, w, h);
    inst.events = [...behaviourEvents(obj), ...obj.events].filter((d) => !d.off).map((def) => ({ def, fn: compileEvent(def) }));
    this.instances.push(inst);
    for (const ev of inst.events) if (ev.def.type === 'create') this.run(ev.fn, inst);
    return inst;
  }
  frame(drawToo = false) {
    this.time += this.dt;
    for (const i of this.instances.slice()) { if (!i.alive) continue; for (const ev of i.events) if (ev.def.type === 'step') this.run(ev.fn, i); i.x += i.hspeed; i.y += i.vspeed; }
    if (drawToo) for (const i of this.instances) for (const ev of i.events) if (ev.def.type === 'draw') this.run(ev.fn, i);
  }
  play(seconds: number) { const n = Math.round(seconds / this.dt); for (let i = 0; i < n; i++) this.frame(); }
  count(what: string) { return this.sent.filter((m) => m.split('<')[0].endsWith(':' + what)).length; }
}

// ============================================================
// 1. COMPILE
// ============================================================
for (const extra of [{}, { target: 'Thief, Spy', turn: 'sweep', blockers: 'Wall, Crate', tiles: false }, { turn: 'spin', target: 'Bob\'s "Hut"', blockers: 'a\nb' }, { angle: 'abc', range: -5, fill: 0, calm: -1, hold: 0, sweep: 9999, period: 0, opacity: 900 }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Guard');
    const use = withUse(obj, 'visionCone', extra);
    const evs = eventsOf(use, obj);
    assert.equal(evs.length, 3);
    for (const ev of evs) {
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c) && !/^(const|let)\s/m.test(c), `${ev.type}: style rules`);
      }
    }
    for (const o of visionCone.optional ?? []) compileEvent(o.make(use.settings as Settings, obj));
    visionCone.summary?.(use.settings as Settings); visionCone.warn?.(use.settings as Settings, obj);
  });
}
test('it is in the 🧠 Thinking (AI) group', () => assert.equal(visionCone.group, '🧠 Thinking (AI)'));

// ============================================================
// 2. PLAY
// ============================================================
const guardObj = (settings: Settings = {}) => { const o = node('Guard'); withUse(o, 'visionCone', { target: 'Thief', angle: 60, range: 200, facing: 0, fill: 1, calm: 1, hold: 2, ...settings }); return o; };
const mid = (i: Inst, x: number, y: number) => { i.x = x - i.w / 2; i.y = y - i.h / 2; };

test('create: alert is 0 and nothing is sent', () => {
  const g = new Game(); const gd = g.make(guardObj(), 100, 100);
  assert.equal(gd.vars.alert, 0);
  assert.equal(g.sent.length, 0);
});
test('a target in front, in range, is spotted after "Notices in": 📨 spotted, alert = 1', () => {
  const g = new Game(); const gd = g.make(guardObj(), 100, 100); const t = g.make(node('Thief'), 250, 100);
  g.play(0.5);
  assert.equal(gd.vars.alert, 0, 'not yet');
  assert.ok(gd.vars._vc.meter > 0.3 && gd.vars._vc.meter < 0.7, `meter filling (${gd.vars._vc.meter})`);
  g.play(0.7);
  assert.equal(gd.vars.alert, 1);
  assert.equal(g.count('spotted'), 1, 'the target got "spotted" once');
  assert.ok(g.sent.includes('Thief:spotted<Guard'));
  assert.equal(g.count('alerted'), 1);
  assert.ok(t.alive);
});
test('outside the cone (behind, or too wide), or out of range: never spotted', () => {
  for (const [x, y] of [[0, 100], [250, 260], [400, 100], [150, 100 - 120]]) {
    const g = new Game(); const gd = g.make(guardObj(), 100, 100); g.make(node('Thief'), x, y);
    g.play(3);
    assert.equal(gd.vars.alert, 0, `(${x},${y}) not seen`);
    assert.equal(g.count('spotted'), 0);
  }
});
test('the angle is the cone width: just inside spots, just outside does not', () => {
  const at = (deg: number) => { const g = new Game(); const gd = g.make(guardObj({ angle: 60 }), 100, 100); g.make(node('Thief'), 100 + 150 * Math.cos(deg * Math.PI / 180), 100 - 150 * Math.sin(deg * Math.PI / 180)); g.play(2); return gd.vars.alert; };
  assert.equal(at(25), 1); assert.equal(at(-25), 1); assert.equal(at(35), 0); assert.equal(at(-35), 0);
});
test('"Faces" points the cone (90 = up)', () => {
  const g = new Game(); const gd = g.make(guardObj({ facing: 90 }), 100, 100); g.make(node('Thief'), 100, -50);
  g.play(2); assert.equal(gd.vars.alert, 1);
});
test('a moving guard faces the way it goes', () => {
  const g = new Game(); const gd = g.make(guardObj({ facing: 0, range: 500 }), 400, 300); gd.vspeed = 0.5; gd.hspeed = 0; // heads down the screen
  g.make(node('Thief'), 400, 450);
  g.play(2); assert.equal(gd.vars.alert, 1);
});
test('a node in the Blocked-by list between them blocks the view; going round it does not', () => {
  const g = new Game(); const o = guardObj({ blockers: 'Wall' }); const gd = g.make(o, 100, 100); g.make(node('Thief'), 250, 100);
  const wall = g.make(node('Wall'), 175, 100, 20, 80);
  g.play(3);
  assert.equal(gd.vars.alert, 0, 'blocked');
  assert.equal(g.count('spotted'), 0);
  wall.y = 400; g.play(1.5);
  assert.equal(gd.vars.alert, 1, 'clear');
});
test('a node not in the list does not block', () => {
  const g = new Game(); const gd = g.make(guardObj({ blockers: 'Wall' }), 100, 100); g.make(node('Thief'), 250, 100); g.make(node('Crate'), 175, 100, 20, 80);
  g.play(2); assert.equal(gd.vars.alert, 1);
});
test('solid tiles block it (and "Solid tiles block it too" off lets it see through)', () => {
  for (const [tiles, want] of [[true, 0], [false, 1]] as const) {
    const g = new Game(); g.paint(['.....', '.....', '.....']);
    g.tiles!.cells['3,0'] = g.tiles!.cells['3,1'] = g.tiles!.cells['3,2'] = 'wall';
    const gd = g.make(guardObj({ tiles, range: 300 }), 20, 60); g.make(node('Thief'), 150, 60);
    g.play(3);
    assert.equal(gd.vars.alert, want, `tiles ${tiles}`);
  }
});
test('the meter drains when the target steps out, and never reaches the alert', () => {
  const g = new Game(); const gd = g.make(guardObj({ fill: 2, calm: 1 }), 100, 100); const t = g.make(node('Thief'), 250, 100);
  g.play(1); const peak = gd.vars._vc.meter; assert.ok(peak > 0.4 && peak < 0.6, `${peak}`);
  mid(t, 250, 500); g.play(0.5);
  assert.ok(gd.vars._vc.meter < peak - 0.3, `drains (${gd.vars._vc.meter})`);
  g.play(1); assert.equal(gd.vars._vc.meter, 0); assert.equal(gd.vars.alert, 0); assert.equal(g.count('spotted'), 0);
});
test('alert lasts "Alert lasts" seconds, then reverts to 0 with 📨 calm; it can spot again', () => {
  const g = new Game(); const gd = g.make(guardObj({ fill: 0.5, hold: 2 }), 100, 100); const t = g.make(node('Thief'), 250, 100);
  g.play(0.7); assert.equal(gd.vars.alert, 1);
  mid(t, 250, 500); // it hides, but the alert holds
  g.play(1.5); assert.equal(gd.vars.alert, 1, 'still alert');
  g.play(1); assert.equal(gd.vars.alert, 0, 'reverted'); assert.equal(g.count('calm'), 1); assert.equal(gd.vars._vc.meter, 0);
  mid(t, 250, 100); g.play(1); assert.equal(gd.vars.alert, 1, 'spots again'); assert.equal(g.count('spotted'), 2);
});
test('a target seen while alert is not sent "spotted" again until it calms', () => {
  const g = new Game(); g.make(guardObj({ fill: 0.3, hold: 3 }), 100, 100); g.make(node('Thief'), 250, 100);
  g.play(2.5); assert.equal(g.count('spotted'), 1);
});
test('with no target named it watches the player', () => {
  const g = new Game(); const o = node('Guard'); withUse(o, 'visionCone', { fill: 0.3 }); const gd = g.make(o, 100, 100);
  const p = g.make(node('Hero'), 250, 100); g.controlledInst = p;
  g.play(1); assert.equal(gd.vars.alert, 1); assert.equal(g.count('spotted'), 1);
});
test('sweep: the cone swings over its width, so a target to the side is seen only part of the time', () => {
  const g = new Game(); const gd = g.make(guardObj({ turn: 'sweep', sweep: 120, period: 4, angle: 30, fill: 5, calm: 5 }), 100, 100); g.make(node('Thief'), 100 + 120 * Math.cos(0.9), 100 - 120 * Math.sin(0.9)); // ~52 deg
  let lo = 1e9, hi = -1e9, seen = 0, frames = 0;
  for (let i = 0; i < 240; i++) { g.frame(); const d = gd.vars._vc.dir; lo = Math.min(lo, d); hi = Math.max(hi, d); frames++; if (gd.vars._vc.seen) seen++; }
  assert.ok(lo < -55 && hi > 55, `swings ±60 (${lo}..${hi})`);
  assert.ok(seen > 0 && seen < frames * 0.6, `seen some of the time (${seen}/${frames})`);
});
test('spin: a still guard turns all the way round', () => {
  const g = new Game(); const gd = g.make(guardObj({ turn: 'spin', period: 2 }), 100, 100);
  const dirs = new Set<number>(); for (let i = 0; i < 120; i++) { g.frame(); dirs.add(Math.floor(gd.vars._vc.dir / 90)); }
  assert.equal(dirs.size, 4, 'all four quarters');
});
test('draws a cone fan: from its middle, through the arc, in a colour that goes green to red', () => {
  const g = new Game(); const gd = g.make(guardObj({ range: 100, angle: 60 }), 100, 100); g.make(node('Thief'), 400, 400);
  g.frame(true);
  assert.ok(g.fan.length >= 3);
  near(g.fan[0].x, gd.cx, 0.01); near(g.fan[0].y, gd.cy, 0.01);
  for (const p of g.fan.slice(1)) near(Math.hypot(p.x - gd.cx, p.y - gd.cy), 100, 0.01);
  const calmFill = g.fills.at(-1)!; assert.match(calmFill, /^rgba\(60,220,60,0\.3\)$/);
  g.make(node('Thief'), 150, 100); g.play(0.6); g.fills.length = 0; g.frame(true);
  const r = /rgba\((\d+),(\d+)/.exec(g.fills.at(-1)!)!; assert.ok(Number(r[1]) > 150 && Number(r[2]) <= 220, 'warming up');
  g.play(1); g.fills.length = 0; g.frame(true); assert.match(g.fills.at(-1)!, /^rgba\(255,50,60,0\.3\)$/);
});
test('the drawn cone is cut short by a wall', () => {
  const g = new Game(); const gd = g.make(guardObj({ range: 200, blockers: 'Wall', angle: 20 }), 100, 100); g.make(node('Wall'), 160, 100, 10, 200);
  g.frame(true);
  assert.ok(g.fan.slice(1).every((p) => Math.hypot(p.x - gd.cx, p.y - gd.cy) < 80), 'stops at the wall');
});
test('not drawn in a 3D room (draw.map set)', () => {
  const g = new Game(); g.make(guardObj(), 100, 100); g.draw.map = () => null; g.frame(true); assert.equal(g.fills.length, 0);
});
function near(a: number, b: number, tol: number) { assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b} (±${tol})`); }

console.log(failures.length ? failures.join('\n') : '');
console.log(`${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
