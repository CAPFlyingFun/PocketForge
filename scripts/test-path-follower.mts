// scripts/test-path-follower.mts
// ------------------------------------------------------------
// 🛤 Tests for 🛤 Path follower, without a browser:   npx tsx scripts/test-path-follower.mts
//  1. PARSE + COMPILE: waypoints read; settings at their edges compile as runtime.ts does.
//  2. PLAY (the stand-in game): once / loop / ping-pong, pauses, named nodes, creep end (lives, destroy), facing.
// (pathFollower is put in behaviours/index.ts's list here, in memory, till its line is added.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { artFacingOf } from '../src/emojiFacing.ts';
import { eventToCode } from '../src/blocks.ts';
import { findPath as tilesFindPath, moveAgainstTiles } from '../src/tiles.ts';
import type { EventDef, ObjectDef, TileDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';

import { pathFollower, parsePoints } from '../src/behaviours/pathFollower.ts';
for (const d of [pathFollower]) if (!BEHAVIOUR_MAP[d.id]) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`x ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`); }
}
const realRandom = Math.random;
function seed(n: number) {
  let a = n >>> 0;
  Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
function compileEvent(def: EventDef): Fn { return new Function('self', 'game', 'other', wrap(def)) as Fn; }
const node = (name: string, events: EventDef[] = [], extra: Partial<ObjectDef> = {}, size = 20): ObjectDef =>
  ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🐞', color: '#fff', w: size, h: size }, events, ...extra });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  assert.ok(use, `${id} added`);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

/** 🌊 runtime.ts noise1, as it is. */
function noise1(t: number): number {
  const i = Math.floor(t), f = t - i;
  const g = (n: number) => { let h = (n | 0) * 374761393; h = (h ^ (h >>> 13)) * 1274126177; h ^= h >>> 16; return ((h & 0xffff) / 0x8000) - 1; };
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return Math.max(-1, Math.min(1, (g(i) * f * (1 - u) + g(i + 1) * (f - 1) * u) * 2));
}
let nextId = 1;
class Inst {
  x: number; y: number; w: number; h: number;
  hspeed = 0; vspeed = 0; gravity = 0; layer = 0; alive = true; dragging = false; onGrid = null; visible = true;
  flipX = false; flipY = false; facing: number | undefined = undefined; angleUsed = false;
  /** (🧭 as the runtime's: its own, its node's Art faces, or its emoji's own -- emojiFacing.ts) */
  get artFacing(): number { return artFacingOf(this as any); }
  get team(): string { const t = (this as any).vars.team ?? (this as any).vars.side; return t === undefined || t === null ? '' : String(t); }
  xprevious: number; yprevious: number;
  readonly id = nextId++;
  readonly noiseSeed = Math.random() * 1000;
  vars: Record<string, any> = {};
  glide: { x?: number; y?: number } | null = null;
  events: { def: EventDef; fn: Fn }[] = [];
  private _angle = 0;
  constructor(public obj: ObjectDef, public game: Game, x: number, y: number, w = obj.sprite.w, h = obj.sprite.h) { this.x = this.xprevious = x; this.y = this.yprevious = y; this.w = w; this.h = h; }
  get angle() { return this._angle; }
  set angle(a: number) { this._angle = a; this.angleUsed = true; }
  get name() { return this.obj.name; }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get isModel() { return this.obj.sprite.shape === 'model'; }
  get isControlled() { return this.game.controlled === this; }
  get gliding() { return !!this.glide; }
  get speed() { return Math.hypot(this.hspeed, this.vspeed); }
  glideTo(to: { x?: number; y?: number }) { this.glide = { ...this.glide, ...to }; }
  destroy() { this.alive = false; }
  burst(..._a: unknown[]) {}
  touches(o: Inst) { return this.x < o.x + o.w && this.x + this.w > o.x && this.y < o.y + o.h && this.y + this.h > o.y; }
  // (runtime.ts, as it is)
  noise(min = -1, max = 1, speed = 1, lane = 0) { return min + (noise1(this.game.time * speed + this.noiseSeed + lane * 131.7) * 0.5 + 0.5) * (max - min); }
  turnToward(want: number, maxTurn = 0, smooth = 0) {
    const from = this.angleUsed ? this.angle : (this.facing ?? this.obj.sprite.facing ?? 0);
    const turn = ((((want - from) % 360) + 540) % 360) - 180;
    const k = this.game.dt * 60;
    const s = Math.min(1, Math.max(0, smooth));
    const eased = s > 0 && s < 1 ? turn * (1 - Math.pow(1 - s, k)) : turn;
    const step = maxTurn > 0 ? Math.max(-maxTurn * k, Math.min(maxTurn * k, eased)) : eased;
    this.angle = ((from + step) % 360 + 360) % 360;
    return Math.abs(turn - step);
  }
  get direction() { return (((Math.atan2(-this.vspeed, this.hspeed) * 180) / Math.PI) + 360) % 360; }
  /** 🐦 runtime.ts flock(), as it is (the Ant Trail's guards), to set beside 🐟 Flock. */
  flock(what: unknown, target?: unknown, speed = 2, spread = 24, turn = 6) {
    const near = spread * 3;
    let sx = 0, sy = 0, ax = 0, ay = 0, cx = 0, cy = 0, n = 0;
    for (const o of this.game.all(String(what ?? this.name))) {
      if (o === this) continue;
      const dx = this.cx - o.cx, dy = this.cy - o.cy, d = Math.hypot(dx, dy);
      if (d > near || d === 0) continue;
      n++;
      ax += o.hspeed; ay += o.vspeed; cx += o.cx; cy += o.cy;
      if (d < spread) { sx += (dx / d) * (spread - d) / spread; sy += (dy / d) * (spread - d) / spread; }
    }
    let wx = 0, wy = 0;
    if (n) {
      const al = Math.hypot(ax, ay) || 1;
      wx += (ax / al) * 0.6; wy += (ay / al) * 0.6;
      const tx = cx / n - this.cx, ty = cy / n - this.cy, tl = Math.hypot(tx, ty) || 1;
      wx += (tx / tl) * 0.4; wy += (ty / tl) * 0.4;
      wx += sx * 2.2; wy += sy * 2.2;
    }
    const tgt = target === 'player' ? this.game.controlled : null;
    const t = tgt ? { x: tgt.cx, y: tgt.cy } : null;
    if (t) {
      const dx = t.x - this.cx, dy = t.y - this.cy, dl = Math.hypot(dx, dy) || 1;
      const pull = Math.min(1, dl / (spread * 2));
      wx += (dx / dl) * 1.3 * pull; wy += (dy / dl) * 1.3 * pull;
    }
    wx += this.noise(-0.35, 0.35, 0.4, 11); wy += this.noise(-0.35, 0.35, 0.4, 12);
    const k = this.game.dt * 60;
    if (Math.hypot(wx, wy) < 0.05) { const s = Math.max(0, this.speed * Math.pow(0.9, k)); const d = this.direction; this.hspeed = Math.cos(d * Math.PI / 180) * s; this.vspeed = -Math.sin(d * Math.PI / 180) * s; return; }
    const want = this.game.pointDirection(0, 0, wx, wy);
    let dir = this.speed < 0.01 ? want : this.direction;
    const tr = ((((want - dir) % 360) + 540) % 360) - 180;
    dir += Math.max(-turn * k, Math.min(turn * k, tr));
    const close = t ? Math.hypot(t.x - this.cx, t.y - this.cy) : Infinity;
    const sp = t && close < spread ? speed * Math.max(0.2, close / spread) : speed;
    this.hspeed = Math.cos(dir * Math.PI / 180) * sp; this.vspeed = -Math.sin(dir * Math.PI / 180) * sp;
  }
}
interface Finger { inst: Inst | null; x0: number; y0: number; x: number; y: number; t0: number; moved: boolean; dragging: boolean; fired: Set<unknown>; lx: number; ly: number }

class Game {

  /** 🤝 runtime.ts's own rule (Game.canHurt), as the game has it. */
  friendlyFire = false;
  canHurt(by: any, who: any): boolean {
    if (!by || !who) return true;
    const shot = by.vars?._shot;
    if (shot && (shot.from === who.id || shot.gun === who.id)) return false;
    if (by === who) return false;
    const team = shot?.team ?? by.team;
    if (!team || team !== who.team) return true;
    const own = who.vars?._friendly;
    if (own === 'takes') return true;
    if (own === 'never') return false;
    if (shot && typeof shot.ff === 'boolean') return shot.ff;
    if (typeof by.vars?._friendly === 'boolean') return by.vars._friendly;
    return this.friendlyFire;
  }
  width = 800; height = 600; time = 0; dt = 1 / 60;
  /** (the draw api's circle, recorded) */
  circles: { x: number; y: number; r: number; c: string }[] = [];
  draw = { circle: (x: number, y: number, r: number, c: string) => { this.circles.push({ x, y, r, c }); } };
  // (📌 pinned to the screen: as runtime.ts has it -- a node ticked gui; the screen's own frame)
  onScreen(inst: { obj?: { gui?: boolean } }) { return !!inst.obj?.gui; }
  screenW = 800; screenH = 600;
  vars: Record<string, any> = {};
  instances: Inst[] = [];
  /** Every message sent: "Zombie:attack<Zombie" (to : message < from). */
  sent: string[] = [];
  tiles: { size: number; cells: Record<string, string> } | undefined;
  defs = new Map<string, TileDef>([['wall', { id: 'wall', name: 'Wall', solid: true } as TileDef], ['mud', { id: 'mud', name: 'Mud', cost: 5 } as TileDef]]);
  controlledInst: Inst | null = null;
  pointer = { x: 0, y: 0, down: false };
  tapped = false;
  drag = { x: 0, y: 0, dx: 0, dy: 0, startX: 0, startY: 0, active: false, fingers: 0 };
  finger: Finger | null = null;
  queue: { inst: Inst; type: string; finger?: Finger }[] = [];
  cur: Inst | null = null;
  constructor(fps = 60) { this.dt = 1 / fps; }
  gml: Record<string, (...a: any[]) => any> = {
    instance_place: (x: number, y: number, t: string) => { const m = this.cur!; const ox = m.x, oy = m.y; m.x = x; m.y = y; const hit = this.all(t).find((i) => i !== m && m.touches(i)) ?? null; m.x = ox; m.y = oy; return hit; },
    place_meeting: (x: number, y: number, t: string) => !!this.gml.instance_place(x, y, t),
  };
  names = new Proxy({}, { has: (_t, k) => typeof k === 'string' && k in this.gml, get: (_t, k) => this.gml[k as string] });
  get controlled() { const c = this.controlledInst; return c && c.alive ? c : null; }
  get roomTiles() { return this.tiles; }
  /** Paint walls: "#" a solid tile, "~" mud (dearer), anything else nothing -- a row of the picture a row of cells. */
  paint(rows: string[], size = 40) {
    this.tiles = { size, cells: {} };
    rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') this.tiles!.cells[`${c},${r}`] = 'wall'; if (ch === '~') this.tiles!.cells[`${c},${r}`] = 'mud'; }));
  }
  solidAt(x: number, y: number) { const s = this.tiles?.size || 40; const id = this.tiles?.cells[`${Math.floor(x / s)},${Math.floor(y / s)}`]; return !!(id && this.defs.get(id)?.solid); }
  // (runtime.ts Game.findPath, as it is)
  findPath(x1: number, y1: number, x2: number, y2: number, eight = true) {
    const layer = this.tiles, s = layer?.size || 40;
    const p = tilesFindPath(layer as any, this.defs, [Math.floor(x1 / s), Math.floor(y1 / s)], [Math.floor(x2 / s), Math.floor(y2 / s)], Math.ceil(this.width / s), Math.ceil(this.height / s), eight);
    return p ? p.map(([c, r]) => ({ x: (c + 0.5) * s, y: (r + 0.5) * s })) : [];
  }
  pointDirection(x1: number, y1: number, x2: number, y2: number) { return (((Math.atan2(-(y2 - y1), x2 - x1) * 180) / Math.PI) + 360) % 360; }
  all(names: unknown) { const want = String(names).split(',').map((n) => n.trim()).filter(Boolean); return this.instances.filter((i) => i.alive && want.includes(i.name)); }
  nearest(names: unknown, from: Inst) {
    let best: Inst | null = null, bd = Infinity;
    for (const i of this.all(names)) { if (i === from) continue; const d = Math.hypot(i.cx - from.cx, i.cy - from.cy); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  send(message: string, to?: unknown) {
    const from = this.cur;
    const who = to instanceof Inst ? [to] : to == null || to === '' ? this.instances.filter((i) => i.alive) : this.all(to);
    for (const i of who) {
      this.sent.push(`${i.name}:${message}<${from?.name ?? ''}`);
      for (const ev of i.events) if (ev.def.type === 'message' && (ev.def.param ?? '') === message) this.run(ev.fn, i, from);
    }
  }
  run(fn: Fn, inst: Inst, other: Inst | null = null) { if (!inst.alive) return; const was = this.cur; this.cur = inst; try { fn(inst, this, other); } finally { this.cur = was; } }
  /** A copy made (its behaviours' events, then its own; its "When created" run). */
  make(obj: ObjectDef, x: number, y: number, w?: number, h?: number) {
    const inst = new Inst(obj, this, x, y, w, h);
    inst.events = [...behaviourEvents(obj), ...obj.events].filter((d) => !d.off).map((def) => ({ def, fn: compileEvent(def) }));
    this.instances.push(inst);
    for (const ev of inst.events) if (ev.def.type === 'create') this.run(ev.fn, inst);
    return inst;
  }
  /** 🚪 "When a room starts" for every copy. */
  roomStart() { for (const i of this.instances) for (const ev of i.events) if (ev.def.type === 'roomStart') this.run(ev.fn, i); }
  /** 👆 a tap on the screen (rings "When screen is tapped" next frame). */
  tap(x: number, y: number) { this.pointer = { x, y, down: true }; this.tapped = true; }
  press(x: number, y: number) {
    const inst = [...this.instances].reverse().find((i) => i.events.some((e) => ['dragStart', 'dragging', 'releaseSelf', 'holdSelf', 'touchCancel'].includes(e.def.type)) && x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h) ?? null;
    this.finger = { inst, x0: x, y0: y, x, y, t0: this.time, moved: false, dragging: false, fired: new Set(), lx: x, ly: y };
  }
  move(x: number, y: number) {
    const f = this.finger!;
    f.x = x; f.y = y;
    if (!f.moved && Math.hypot(x - f.x0, y - f.y0) > 10) { f.moved = true; if (f.inst) { f.dragging = true; this.queue.push({ inst: f.inst, type: 'dragStart', finger: f }); } }
  }
  release() { const f = this.finger!; this.finger = null; if (f.inst) { this.queue.push({ inst: f.inst, type: 'releaseSelf' }); if (f.dragging) this.queue.push({ inst: f.inst, type: 'dragEnd', finger: f }); } }
  private dragOf(f: Finger, moved: boolean) {
    Object.assign(this.drag, { x: f.x, y: f.y, startX: f.x0, startY: f.y0, dx: moved ? f.x - f.lx : 0, dy: moved ? f.y - f.ly : 0 });
    if (moved) { f.lx = f.x; f.ly = f.y; }
  }
  /** 🎞 one frame, in runtime.ts update()'s order. */
  frame() {
    this.time += this.dt;
    const now = this.queue; this.queue = [];
    const tap = this.tapped; this.tapped = false;
    const list = this.instances.slice();
    for (const inst of list) { inst.xprevious = inst.x; inst.yprevious = inst.y; }
    const f = this.dt * 60;
    for (const inst of list) {
      if (!inst.alive) continue;
      if (inst.glide) { if (inst.glide.x !== undefined) inst.x = inst.glide.x; if (inst.glide.y !== undefined) inst.y = inst.glide.y; inst.glide = null; }
      for (const ev of inst.events) {
        const t = ev.def.type;
        if (['pressSelf', 'releaseSelf', 'dragStart', 'dragEnd', 'touchCancel'].includes(t)) {
          for (const q of now) if (q.inst === inst && q.type === t) { if (q.finger) this.dragOf(q.finger, false); this.run(ev.fn, inst); }
        } else if (t === 'dragging') {
          const fg = this.finger;
          if (fg && fg.dragging && fg.inst === inst) { this.dragOf(fg, true); this.run(ev.fn, inst); }
        } else if (t === 'holdSelf') {
          const fg = this.finger, sec = Number(ev.def.param) || 0.5;
          if (fg && fg.inst === inst && !fg.moved && this.time - fg.t0 >= sec && !fg.fired.has(ev)) { fg.fired.add(ev); this.dragOf(fg, false); this.run(ev.fn, inst); }
        } else if (t === 'step') this.run(ev.fn, inst);
        else if (t === 'tapScreen' && tap) this.run(ev.fn, inst);
      }
      // (its move: speed × dt, against solid tiles if it "Stops at solid tiles")
      if (inst.obj.solidTiles && this.tiles) {
        const m = moveAgainstTiles(this.tiles as any, this.defs, inst.x, inst.y, inst.w, inst.h, inst.hspeed * f, inst.vspeed * f);
        if (m.hitX) inst.hspeed = 0;
        if (m.hitY) inst.vspeed = 0;
        inst.x = m.x; inst.y = m.y;
      } else { inst.x += inst.hspeed * f; inst.y += inst.vspeed * f; }
    }
    for (const inst of this.instances) if (inst.alive) for (const ev of inst.events) if (ev.def.type === 'stepEnd') this.run(ev.fn, inst);
    this.instances = this.instances.filter((i) => i.alive);
    this.pointer.down = !!this.finger;
  }
  /** Frames for this many seconds (calling `each` after every one). */
  play(seconds: number, each?: (frame: number) => void) { const n = Math.round(seconds / this.dt); for (let i = 0; i < n; i++) { this.frame(); each?.(i); } }
  count(what: string) { return this.sent.filter((m) => m.split('<')[0].endsWith(':' + what) || m.split('<')[0] === what).length; }
  /** Is its box on a solid tile? */
  onSolid(i: Inst) { const s = this.tiles?.size || 40; for (let r = Math.floor(i.y / s); r <= Math.floor((i.y + i.h - 0.01) / s); r++) for (let c = Math.floor(i.x / s); c <= Math.floor((i.x + i.w - 0.01) / s); c++) if (this.solidAt((c + 0.5) * s, (r + 0.5) * s)) return true; return false; }
}
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b} (±${tol})`);

// ============================================================
// helpers
// ============================================================
const game = () => new Game(60);
const creep = (settings: Settings, extra: Partial<ObjectDef> = {}) => { const o = node('Creep', [], extra); withUse(o, 'pathFollower', settings); return o; };
const centre = (i: Inst) => [Math.round(i.cx * 100) / 100, Math.round(i.cy * 100) / 100];

// ============================================================
// 1. PARSE + COMPILE
// ============================================================
test('parsePoints: pairs, names, mixes, blanks', () => {
  assert.deepEqual(parsePoints('100,200; 300,400'), [{ x: 100, y: 200 }, { x: 300, y: 400 }]);
  assert.deepEqual(parsePoints('10 20;Gate;-5.5,3'), [{ x: 10, y: 20 }, { n: 'Gate' }, { x: -5.5, y: 3 }]);
  assert.deepEqual(parsePoints('A, B'), [{ n: 'A' }, { n: 'B' }]);
  assert.deepEqual(parsePoints('7,8'), [{ x: 7, y: 8 }]);
  assert.deepEqual(parsePoints('A\nB;;'), [{ n: 'A' }, { n: 'B' }]);
  assert.deepEqual(parsePoints(''), []);
  assert.deepEqual(parsePoints(undefined), []);
});
for (const extra of [{}, { points: '1,1;2,2' }, { points: 'Bob\'s "Gate"; A\nB', mode: 'loop', face: 'turn', pause: 2, pauseAt: 'ends' }, { points: '0,0;9,9', mode: 'pingpong', face: 'mirror', speed: '{Speed}' }, { points: '0,0;9,9', lifeVar: 'lives lost', cost: 3, destroy: true, speed: -5, mode: 'nope', pause: 'x' }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Creep');
    const use = withUse(obj, 'pathFollower', extra);
    const evs = eventsOf(use, obj);
    assert.equal(evs.length, 1);
    for (const ev of evs) {
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c), 'style rules');
      }
    }
    pathFollower.summary!(use.settings); pathFollower.warn!(use.settings, obj);
  });
}
test('warns with no points, not with some', () => {
  assert.ok(pathFollower.warn!({ points: '' }, node('A')));
  assert.equal(pathFollower.warn!({ points: '1,2' }, node('A')), null);
});

// ============================================================
// 2. PLAY
// ============================================================
test('once: walks the points at its speed and stops on the last, exactly', () => {
  const g = game(), o = creep({ points: '100,0; 100,120; 0,120', speed: 120, mode: 'once' });
  const c = g.make(o, 90, -10); // centre 100,0
  g.play(0.2);
  assert.ok(c.hspeed === 0 || c.cy > 0, 'moves on');
  g.play(3);
  assert.deepEqual(centre(c), [0, 120]);
  assert.equal(c.hspeed, 0); assert.equal(c.vspeed, 0);
  assert.equal(g.count('reached end'), 1);
  assert.equal(g.count('reached point'), 3);
  assert.equal(g.count('reached point 2'), 1);
  assert.equal(c.vars.point, 3);
  g.play(2);
  assert.equal(g.count('reached end'), 1, 'only once');
});
test('speed is px a second', () => {
  const g = game(), o = creep({ points: '1000,0', speed: 60 });
  const c = g.make(o, 0, 0);
  const x0 = c.cx;
  g.play(2);
  near(c.cx - x0, 120, 3, 'two seconds at 60 px/s');
});
test('loop: goes round and round, 📨 end each lap', () => {
  const g = game(), o = creep({ points: '60,0; 60,60; 0,60; 0,0', speed: 120, mode: 'loop' });
  const c = g.make(o, -10, -10);
  g.play(6);
  assert.ok(g.count('reached end') >= 3, `laps ${g.count('reached end')}`);
  assert.ok(c.alive);
});
test('pingpong: there and back', () => {
  const g = game(), o = creep({ points: '0,0; 100,0; 200,0', speed: 200, mode: 'pingpong' });
  const c = g.make(o, -10, -10);
  const seen: number[] = [];
  g.play(4, () => seen.push(c.cx));
  const max = Math.max(...seen);
  near(max, 200, 1, 'reaches the far end');
  assert.ok(seen.some((x, i) => i > 0 && seen[i - 1] >= 199 && x < 199), 'comes back');
  assert.ok(g.count('reached end') >= 2);
});
test('pauses at every point, or only at the ends', () => {
  const run = (pauseAt: string) => {
    const g = game(), o = creep({ points: '0,0; 60,0; 120,0', speed: 600, mode: 'once', pause: 1, pauseAt });
    const c = g.make(o, -10, -10);
    g.play(0.5);
    return { c, g };
  };
  const a = run('all');
  assert.equal(a.c.vars.point, 1); assert.equal(a.c.vars._pf.i, 1, 'still waiting at 1');
  const b = run('ends');
  assert.equal(b.c.vars.point, 3, 'no wait at the middle');
});
test('a pause really is as long as set', () => {
  const g = game(), o = creep({ points: '0,0; 600,0', speed: 600, pause: 1, pauseAt: 'all' });
  const c = g.make(o, -10, -10);
  g.play(0.5);
  assert.equal(c.vars.point, 1);
  g.play(0.9);
  assert.equal(c.vars.point, 1, 'still waiting');
  g.play(0.4);
  assert.ok(c.cx > 0, 'on its way');
});
test('named nodes: walks to the nearest, and waits while there is none', () => {
  const g = game(), gate = node('Gate'), o = creep({ points: 'Gate', speed: 300 });
  const c = g.make(o, 0, 0);
  g.play(0.5);
  assert.deepEqual(centre(c), [10, 10], 'no Gate: stays');
  g.make(gate, 290, 90); g.make(gate, 1000, 1000);
  g.play(3);
  assert.deepEqual(centre(c), [300, 100]);
});
test('creep: at the end costs lives and destroys itself', () => {
  const g = game(); g.vars.lives = 10;
  const o = creep({ points: '50,0; 50,50', speed: 300, lifeVar: 'lives', cost: 2, destroy: true });
  const c = g.make(o, 0, 0);
  g.play(2);
  assert.equal(g.vars.lives, 8);
  assert.ok(!c.alive);
  assert.equal(g.count('reached end'), 1);
});
test('creep: lives var made when missing; cost without destroy; destroy without cost', () => {
  const g = game();
  const a = g.make(creep({ points: '20,0', speed: 300, lifeVar: 'hp' }), 0, 0);
  g.play(1);
  assert.equal(g.vars.hp, -1); assert.ok(a.alive);
  const g2 = game();
  const b = g2.make(creep({ points: '20,0', speed: 300, destroy: true }), 0, 0);
  g2.play(1);
  assert.ok(!b.alive); assert.equal(g2.vars.hp, undefined);
});
test('loop never damages or destroys', () => {
  const g = game(); g.vars.lives = 5;
  const c = g.make(creep({ points: '0,0; 40,0', speed: 300, mode: 'loop', lifeVar: 'lives', destroy: true }), 0, 0);
  g.play(2);
  assert.equal(g.vars.lives, 5); assert.ok(c.alive);
});
test('faces its way when asked, not otherwise', () => {
  const g = game();
  const c = g.make(creep({ points: '0,500', speed: 600, face: 'turn' }), 0, 0);
  g.play(1);
  near(c.angle, 270, 3, 'down is 270');
  const g2 = game();
  const d = g2.make(creep({ points: '0,500', speed: 600 }), 0, 0);
  g2.play(1);
  assert.equal(d.angleUsed, false);
});
test('holds still while dragged; a copy of its own state each', () => {
  const g = game(), o = creep({ points: '500,0', speed: 300 });
  const a = g.make(o, 0, 0), b = g.make(o, 0, 100);
  a.dragging = true;
  g.play(0.5);
  assert.equal(a.x, 0); assert.ok(b.x > 50);
  assert.notEqual(a.vars._pf, b.vars._pf);
});
test('no points: stands still, no error', () => {
  const g = game(), c = g.make(creep({}), 5, 5);
  g.play(1);
  assert.deepEqual([c.x, c.y], [5, 5]);
});
test('turned into events plays the same', () => {
  const o = creep({ points: '60,0', speed: 300 });
  const g = game(); const c = g.make(o, 0, 0); g.play(1);
  assert.deepEqual(centre(c), [60, 0]);
});

Math.random = realRandom;
if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`ok: ${passed} passed`);
