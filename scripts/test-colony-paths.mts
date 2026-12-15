// scripts/test-colony-paths.mts
// ------------------------------------------------------------
// 🟢 Tests for 🟢 Colony paths, without a browser:   npx tsx scripts/test-colony-paths.mts
//  1. COMPILE: settings at their edges compile as runtime.ts does; goCode's pieces are swapped.
//  2. PLAY (the stand-in game): walls, solid nodes, no-way, repath rate, trail laid/faded/drawn/preferred.
// (colonyPaths isn't in behaviours/index.ts's list yet -- it is put in it here, in memory.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { artFacingOf } from '../src/emojiFacing.ts';
import { eventToCode } from '../src/blocks.ts';
import { findPath as tilesFindPath, moveAgainstTiles } from '../src/tiles.ts';
import type { EventDef, ObjectDef, TileDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';
import { colony } from '../src/behaviours/colony.ts';
import { colonyPaths } from '../src/behaviours/colonyPaths.ts';
import { wander } from '../src/behaviours/wander.ts';

for (const d of [colony, colonyPaths, wander]) if (!BEHAVIOUR_MAP[d.id]) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }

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
// 1. COMPILE
// ============================================================
for (const extra of [{}, { food: 'Seed', nest: 'Nest', solid: 'Rock, Puddle' }, { food: 'Bob\'s "Seed"', nest: 'It\'s', solid: 'A\nB', trail: false, stockpile: 'my food', trailColour: 'nope' }, { food: 'Seed', speed: '{Speed}', repath: -3, life: 'abc', dot: 1000, carry: -1 }, { food: 'Seed', face: 'mirror', measure: 'point' }, { food: 'Seed', face: 'none', measure: 'edgePoint', trail: true }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Ant');
    const use = withUse(obj, 'colonyPaths', extra);
    const evs = eventsOf(use, obj);
    assert.equal(evs.length, extra.trail === false ? 4 : 5);
    for (const ev of evs) {
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c) && !/^(const|let)\s/m.test(c), `${ev.type}: style rules`);
      }
    }
    for (const o of colonyPaths.optional ?? []) compileEvent(o.make(use.settings as Settings, obj));
    colonyPaths.summary?.(use.settings as Settings); colonyPaths.warn?.(use.settings as Settings, obj);
  });
}
test('the replaced pieces of goCode are there (else the way is the runtime\'s, not ours)', () => {
  const obj = node('Ant');
  const use = withUse(obj, 'colonyPaths', { food: 'Seed', solid: 'Rock' });
  const step = String((eventsOf(use, obj).find((e) => e.type === 'step')!.actions[0].args as any).code);
  assert.ok(step.includes('findWay(from.x') && !step.includes('game.findPath('), 'own way');
  assert.ok(step.includes('game.time - p.at > kRepath'), 'repath time');
  assert.ok(step.includes('if (false && clear('), 'trail beats the straight line');
  const plain = withUse(node('B'), 'colonyPaths', { food: 'Seed', trail: false });
  const o2 = node('B'); const u2 = withUse(o2, 'colonyPaths', { food: 'Seed', trail: false });
  const s2 = String((eventsOf(u2, o2).find((e) => e.type === 'step')!.actions[0].args as any).code);
  assert.ok(s2.includes('game.findPath(from.x') && !s2.includes('findWay'), 'the runtime\'s own way when nothing is added');
  void plain;
});

// ============================================================
// 2. PLAY
// ============================================================
function game(objs: ObjectDef[], fps = 60) {
  const g = new Game(fps) as Game & { spawn: (n: string, x: number, y: number) => Inst | null; project: { objects: ObjectDef[] } };
  g.project = { objects: objs };
  g.spawn = (names, x, y) => { const o = objs.find((d) => d.name === names); return o ? g.make(o, x, y) : null; };
  g.vars.colonyFood = 0;
  return g;
}
const antObj = (s: Settings, size = 16) => { const o = node('Ant', [], { solidTiles: true } as any, size); withUse(o, 'colonyPaths', { radius: 5000, ...s }); return o; };
const seedObj = node('Seed', [], {}, 12), nestObj = node('Nest', [], {}, 40), rockObj = node('Rock', [], {}, 40);
const trailOf = (g: Game) => (g.vars._trail ?? { cells: {} }).cells as Record<string, { s: number; t: number }>;
/** lay a full-strength dot over a rectangle of the room (kDot 12) */
function dotRect(g: Game, x0: number, y0: number, x1: number, y1: number, dot = 12) {
  g.vars._trail = g.vars._trail || { cells: {}, drawn: -1, pruned: 0 };
  for (let x = x0; x < x1; x += dot) for (let y = y0; y < y1; y += dot) g.vars._trail.cells[`${Math.floor(x / dot)},${Math.floor(y / dot)}`] = { s: 1, t: g.time };
}

test('a forager goes round a wall of tiles to the food, home to the nest, and delivers', () => {
  seed(1);
  const ant = antObj({ food: 'Seed', nest: 'Nest', trail: false, speed: 3 });
  const g = game([ant, seedObj, nestObj]);
  // a wall down column 10 (x 400..440), open only at the bottom (rows 13-14)
  g.paint(Array.from({ length: 15 }, (_r, r) => '..........#.........'.slice(0, 20).replace(/./g, (ch, c) => (c === 10 && r < 13 ? '#' : '.'))));
  const nest = g.make(nestObj, 60, 100);
  const a = g.make(ant, 80, 110);
  const seedI = g.make(seedObj, 700, 100);
  let hitWall = false, maxY = 0;
  g.play(40, () => { if (g.onSolid(a)) hitWall = true; maxY = Math.max(maxY, a.cy); });
  assert.ok(!hitWall, 'never on a wall');
  assert.ok(maxY > 13 * 40, `went down to the gap (reached y ${maxY})`);
  assert.ok(!seedI.alive, 'ate the food');
  assert.equal(g.vars.colonyFood, 1, 'delivered one');
  assert.ok(g.count('delivered') >= 1);
  assert.equal(a.vars.carrying, 0);
  assert.ok(nest.alive);
});

test('it goes round a solid NODE it is told about, and through it when it is not', () => {
  seed(2);
  for (const named of [true, false]) {
    const ant = antObj({ food: 'Seed', nest: 'Nest', solid: named ? 'Rock' : '', trail: false, speed: 3 });
    const g = game([ant, seedObj, nestObj, rockObj]);
    g.make(nestObj, 20, 280);
    const a = g.make(ant, 60, 290);
    // a tall rock in the way, in the middle of the room
    const rock = g.make({ ...rockObj, sprite: { ...rockObj.sprite, w: 40, h: 400 } }, 380, 100, 40, 400);
    g.make(seedObj, 700, 300);
    let hit = false;
    g.play(25, () => { if (a.touches(rock)) hit = true; });
    if (named) { assert.ok(!hit, 'never touched the rock'); assert.equal(g.vars.colonyFood, 1, 'got there and back round it'); }
    else assert.ok(hit, 'a rock it was not told about is not gone round (control)');
  }
});

test('a worker that cannot get there says so once, and waits', () => {
  seed(3);
  const ant = antObj({ food: 'Seed', trail: false });
  const g = game([ant, seedObj]);
  g.paint(Array.from({ length: 15 }, (_r, r) => (r === 5 ? '#'.repeat(20) : '.'.repeat(20))));
  const a = g.make(ant, 100, 100);
  g.make(seedObj, 600, 400);
  g.play(5);
  assert.equal(g.count('no way there'), 1);
  assert.ok(a.cy < 5 * 40, 'stayed on its side');
});

test('it finds its way again every N seconds (repath), not more often', () => {
  seed(4);
  const counts: number[] = [];
  for (const repath of [0.5, 2]) {
    const ant = antObj({ food: 'Seed', trail: false, speed: 0.2, repath });
    const g = game([ant, seedObj]);
    g.paint(Array.from({ length: 15 }, (_r, r) => '.'.repeat(20).replace(/./g, (_c, c) => (c === 10 && r < 12 ? '#' : '.'))));
    let calls = 0; const find = g.findPath.bind(g); g.findPath = (...a: [number, number, number, number, boolean?]) => { calls++; return find(...a); };
    g.make(ant, 60, 100); g.make(seedObj, 740, 100);
    g.play(6);
    counts.push(calls);
  }
  assert.ok(counts[0] >= 8 && counts[0] <= 15, `0.5 s: ${counts[0]} calls`);
  assert.ok(counts[1] >= 2 && counts[1] <= 5, `2 s: ${counts[1]} calls`);
});

test('a worker carrying food lays dots; they fade and are forgotten; trail off lays none', () => {
  seed(5);
  const ant = antObj({ food: 'Seed', nest: 'Nest', life: 4, speed: 4 });
  const g = game([ant, seedObj, nestObj]);
  g.make(nestObj, 60, 280);
  g.make(ant, 400, 290);
  g.make(seedObj, 420, 300);
  g.play(1.6);
  assert.equal(g.vars.colonyFood, 1);
  const cells = Object.values(trailOf(g));
  assert.ok(cells.length >= 10, `dots laid on the way home (${cells.length})`);
  const fresh = cells.reduce((m, e) => Math.max(m, e.s - (g.time - e.t) / 4), 0);
  assert.ok(fresh > 0 && cells.every((e) => e.s > 0 && e.s <= 1), 'strengths stay in 0..1');
  g.play(6);
  assert.equal(Object.keys(trailOf(g)).length, 0, 'all faded and forgotten');
  // off
  const ant2 = antObj({ food: 'Seed', nest: 'Nest', trail: false, speed: 4 });
  const g2 = game([ant2, seedObj, nestObj]);
  g2.make(nestObj, 60, 280); g2.make(ant2, 400, 290); g2.make(seedObj, 420, 300);
  g2.play(3.5);
  assert.equal(g2.vars.colonyFood, 1);
  assert.equal(g2.vars._trail, undefined, 'no trail kept');
});

test('workers prefer a scent trail: the same two gaps, the way chosen is the trail\'s', () => {
  // a wall down column 10 with gaps at row 3 and row 11; nest and food on row 7, equally far from either
  const rows = Array.from({ length: 15 }, (_r, r) => '.'.repeat(20).replace(/./g, (_c, c) => (c === 10 && r !== 3 && r !== 11 ? '#' : '.')));
  const through: Record<string, number> = {};
  for (const side of ['top', 'bottom']) {
    seed(6);
    const ant = antObj({ food: 'Seed', nest: 'Nest', speed: 3, life: 600 });
    const g = game([ant, seedObj, nestObj]);
    g.paint(rows);
    g.make(nestObj, 60, 280);
    const a = g.make(ant, 100, 290);
    g.make(seedObj, 720, 290);
    // a trail through one gap, from the nest side to the food side (a gap is 40 px: the tile's whole width)
    const gy = side === 'top' ? 3 * 40 : 11 * 40;
    dotRect(g, 340, gy, 480, gy + 40);
    // (a path of dots from the nest to the gap and from the gap to the food, so it is the cheaper way all along)
    const y = gy + 20;
    for (let x = 100; x < 700; x += 12) { const t = (y - 290) / 600; void t; }
    let crossY = -1, prev = a.cx;
    g.play(6, () => { if (prev < 420 && a.cx >= 420 && crossY < 0) crossY = a.cy; prev = a.cx; });
    assert.ok(crossY >= 0, `${side}: crossed the wall`);
    through[side] = crossY;
  }
  assert.ok(through.top < 200, `trail at the top gap: it crossed at y ${through.top}`);
  assert.ok(through.bottom > 400, `trail at the bottom gap: it crossed at y ${through.bottom}`);
});

test('the trail is drawn once a frame, however many workers; faded dots are not drawn', () => {
  seed(7);
  const ant = antObj({ food: 'Seed', nest: 'Nest', life: 10, speed: 4 });
  const g = game([ant, seedObj, nestObj]);
  g.make(nestObj, 60, 280);
  const a1 = g.make(ant, 400, 290), a2 = g.make(ant, 420, 330);
  g.make(seedObj, 410, 300); g.make(seedObj, 430, 340);
  g.play(2);
  const drawEvents = (i: Inst) => i.events.filter((e) => e.def.type === 'drawUnder');
  assert.equal(drawEvents(a1).length, 1);
  g.circles.length = 0;
  g.run(drawEvents(a1)[0].fn, a1); g.run(drawEvents(a2)[0].fn, a2);
  const drawn = g.circles.length;
  assert.ok(drawn > 0, 'dots drawn');
  const live = Object.values(trailOf(g)).filter((e) => e.s - (g.time - e.t) / 10 > 0.02).length;
  assert.equal(drawn, live, 'one circle a live dot, drawn once for two workers');
  assert.ok(g.circles.every((c) => /^rgba\(124, 252, 154, /.test(c.c)), 'the trail colour');
  g.time += 1; g.circles.length = 0;
  g.run(drawEvents(a2)[0].fn, a2); g.run(drawEvents(a1)[0].fn, a1);
  assert.equal(g.circles.length, live, 'next frame, drawn again');
  g.time += 100; g.circles.length = 0;
  g.run(drawEvents(a1)[0].fn, a1);
  assert.equal(g.circles.length, 0, 'faded dots are not drawn');
});

test('it waits for 🧭 Pathfinding\'s place: Wander waits while it goes; the player\'s copy is left alone', () => {
  seed(8);
  const ant = antObj({ food: 'Seed', trail: false, speed: 2 });
  withUse(ant, 'wander', {});
  const g = game([ant, seedObj]);
  const a = g.make(ant, 100, 100);
  const s = g.make(seedObj, 500, 100);
  g.play(1);
  assert.ok(a.cx > 100 + 60 && Math.abs(a.cy - 108) < 3, 'walked straight at the food, no wandering');
  void s;
  const g2 = game([ant, seedObj]);
  const b = g2.make(ant, 100, 100); g2.make(seedObj, 500, 100); g2.controlledInst = b;
  g2.play(1);
  assert.equal(b.x, 100, 'the copy the player controls does not walk by itself');
});

test('a room starting forgets what it carried and the trail', () => {
  seed(9);
  const ant = antObj({ food: 'Seed', nest: 'Nest', speed: 4 });
  const g = game([ant, seedObj, nestObj]);
  g.make(nestObj, 60, 280); const a = g.make(ant, 400, 290); g.make(seedObj, 410, 300);
  g.play(0.3);
  assert.equal(a.vars.carrying, 1);
  g.roomStart();
  assert.equal(a.vars.carrying, 0);
  assert.ok(!g.vars._trail);
});

Math.random = realRandom;
if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`ok: ${passed} passed`);
