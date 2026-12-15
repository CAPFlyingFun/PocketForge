// scripts/test-companion.mts
// ------------------------------------------------------------
// 🐕 Tests for 🐕 Companion, without a browser:   npx tsx scripts/test-companion.mts
//  1. COMPILE: settings at their edges make events that compile as runtime.ts compile() does.
//  2. PLAY (stand-in game of test-combatant.mts): follows its spot, catches up, teleports, sits and bobs, assists with a
//     cooldown, fetches a pickup to the leader, heel / stay messages, the player as leader, yields Wander. (companion
//     isn't in index.ts's list yet: put in it here.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { artFacingOf } from '../src/emojiFacing.ts';
import { eventToCode } from '../src/blocks.ts';
import { findPath as tilesFindPath, moveAgainstTiles } from '../src/tiles.ts';
import type { EventDef, ObjectDef, TileDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';
import { companion } from '../src/behaviours/companion.ts';
import { health } from '../src/behaviours/health.ts';

for (const d of [companion, health]) if (!BEHAVIOUR_MAP[d.id]) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }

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
  random(a = 0, b = 1) { return a + Math.random() * (b - a); }
  /** (a stand-in spawn: a node by name, from the project's list) */
  nodes: Record<string, ObjectDef> = {};
  spawn(name: string, x: number, y: number) { const o = this.nodes[name]; return o ? this.make(o, x, y) : null; }
  width = 800; height = 600; time = 0; dt = 1 / 60;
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
for (const extra of [{}, { leader: 'Bob\'s "Hut", Hero', enemies: 'Rat, Bat', fetch: 'Coin' }, { teleport: 0, sitAfter: 0, bob: 0, face: 'mirror' }, { face: 'none', measure: 'point', range: 0, catchBy: 1, slack: 0 }, { enemies: 'Rat', fetch: 'Bone', measure: 'edgePoint', give: 0, guard: 0 }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Pup');
    const use = withUse(obj, 'companion', extra);
    const evs = eventsOf(use, obj);
    assert.equal(evs.length, 6);
    for (const ev of evs) {
      assert.equal(ev.group, 'Companion');
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c) && !/^(const|let)\s/m.test(c), `${ev.type}: style rules`);
      }
    }
    for (const o of companion.optional ?? []) compileEvent(o.make(use.settings as Settings, obj));
    companion.summary?.(use.settings as Settings); companion.warn?.(use.settings as Settings, obj);
  });
}

// ============================================================
// 2. PLAY
// ============================================================
const pup = (g: Game, settings: Settings = {}, x = 300, y = 100) => {
  const o = node('Pup');
  withUse(o, 'companion', { leader: 'Hero', ...settings });
  return g.make(o, x, y);
};
const hero = (g: Game, x = 100, y = 100) => g.make(node('Hero'), x, y);
const dist = (a: Inst, b: Inst) => Math.hypot(a.cx - b.cx, a.cy - b.cy);

test('follows: goes to its spot beside the leader and stands there (within the slack)', () => {
  const g = new Game();
  const h = hero(g);
  const p = pup(g, { offX: -50, offY: 0, slack: 10, sitAfter: 0 });
  g.play(5);
  near(p.cx, h.cx - 50, 10, 'x');
  near(p.cy, h.cy, 10, 'y');
  assert.ok(p.speed < 0.01, 'stands');
});
test('follows the leader as it moves', () => {
  const g = new Game();
  const h = hero(g);
  const p = pup(g, { offX: -40, offY: 0, slack: 8, sitAfter: 0 });
  h.hspeed = 2;
  g.play(6);
  assert.ok(h.x > 400);
  near(p.cx, h.cx - 40, 30, 'trails the leader');
});
test('catch-up: left far behind it runs faster than it walks, and walks once close', () => {
  const g = new Game();
  hero(g, 100, 100);
  const p = pup(g, { speed: 2, catchAt: 100, catchBy: 2, teleport: 0 }, 500, 100);
  g.frame(); g.frame(); // (the first frame decides it wants to; the second moves)
  near(p.speed, 4, 0.01, 'catching up');
  g.play(2.5);
  const h = g.all('Hero')[0];
  assert.ok(Math.hypot(p.cx - h.cx - -40, p.cy - h.cy - 24) < 100, 'close now');
  const x0 = p.x; g.frame();
  assert.ok(p.speed <= 2.01, 'walks near');
  void x0;
});
test('teleports past its limit, never under it, never when off', () => {
  const g = new Game();
  const h = hero(g, 100, 100);
  const p = pup(g, { teleport: 400 }, 600, 100);
  g.frame();
  assert.ok(dist(p, h) < 60, `at the leader (${dist(p, h)})`);
  assert.equal(g.count('teleported'), 1);
  const g2 = new Game();
  hero(g2, 100, 100);
  const p2 = pup(g2, { teleport: 400 }, 450, 100);
  g2.frame();
  assert.equal(g2.count('teleported'), 0);
  assert.ok(p2.x >= 440 && p2.x <= 450);
  const g3 = new Game();
  hero(g3, 100, 100);
  const p3 = pup(g3, { teleport: 0 }, 700, 100);
  g3.frame();
  assert.equal(g3.count('teleported'), 0);
  assert.ok(p3.x > 690);
});
test('sits when the leader is idle, bobs, and gets up when the leader moves', () => {
  const g = new Game();
  const h = hero(g);
  const p = pup(g, { sitAfter: 1, bob: 4, offX: -30, offY: 0, slack: 6 });
  g.play(4);
  assert.equal(g.count('sits'), 1);
  assert.equal(p.vars._comp.sit, true);
  const ys: number[] = [];
  g.play(1, () => ys.push(p.y));
  assert.ok(Math.max(...ys) - Math.min(...ys) > 1, 'bobs');
  h.hspeed = 3;
  g.play(0.2);
  assert.equal(g.count('gets up'), 1);
  assert.equal(p.vars._comp.sit, false);
  h.hspeed = 0;
  g.play(3);
  near(p.y, h.y, 8, 'bob put back');
});
test('never sits with sitAfter 0', () => {
  const g = new Game();
  hero(g);
  const p = pup(g, { sitAfter: 0 });
  g.play(6);
  assert.equal(g.count('sits'), 0);
  assert.equal(p.vars._comp.sit, false);
});

/** A rat with ❤️ Health (10 hp). */
const ratObj = (name = 'Rat') => { const o = node(name); withUse(o, 'health', { most: 10, bar: 'never', safe: 0 }); return o; };
test('assists: attacks an enemy near the leader every cooldown, never more often', () => {
  for (const fps of [30, 60]) {
    const g = new Game(fps);
    hero(g, 100, 100);
    const r = g.make(ratObj(), 200, 100);
    pup(g, { enemies: 'Rat', damage: 2, every: 1, range: 10, offX: -30, offY: 0, sitAfter: 0 }, 60, 100);
    g.play(4.2);
    assert.equal(r.vars.hp, 2, `${fps} fps: 10 - 4x2 (hp ${r.vars.hp})`);
    assert.equal(g.count('attacked'), 4);
    assert.equal(g.count('assists'), 1);
  }
});
test('assists: ignores an enemy far from the leader, goes when it comes near', () => {
  const g = new Game();
  hero(g, 100, 100);
  const r = g.make(ratObj(), 600, 400);
  pup(g, { enemies: 'Rat', guard: 200, sitAfter: 0 }, 60, 100);
  g.play(2);
  assert.equal(r.vars.hp, 10);
  assert.equal(g.count('attacked'), 0);
  r.x = 180; r.y = 100;
  g.play(2);
  assert.ok(r.vars.hp < 10, 'hit once it was near');
});
test('assists: a dead enemy is let go, and it goes back to its spot', () => {
  const g = new Game();
  const h = hero(g, 100, 100);
  const r = g.make(ratObj(), 220, 100);
  const p = pup(g, { enemies: 'Rat', damage: 10, every: 0.5, offX: -30, offY: 0, sitAfter: 0, slack: 8 }, 60, 100);
  g.play(5);
  assert.ok(!r.alive || r.vars.hp <= 0, 'rat dead');
  assert.equal(p.vars._comp.enemy, null);
  near(p.cx, h.cx - 30, 15, 'back at its spot');
});
test('assists: its own team is not attacked', () => {
  const g = new Game();
  hero(g, 100, 100);
  const ro = ratObj(); ro.vars = [{ name: 'team', value: 'red' }] as any;
  const r = g.make(ro, 160, 100); r.vars.team = 'red';
  const p = pup(g, { enemies: 'Rat', sitAfter: 0 }, 60, 100); p.vars.team = 'red';
  g.play(3);
  assert.equal(r.vars.hp, 10);
});
test('fetches: picks a pickup up, carries it over its head, puts it on the leader once, never refetches at once', () => {
  const g = new Game();
  const h = hero(g, 100, 100);
  const coin = g.make(node('Coin', [], {}, 10), 220, 140);
  const p = pup(g, { fetch: 'Coin', give: 24, sitAfter: 0, offX: -30, offY: 0 }, 60, 100);
  let carried = false;
  g.play(8, () => { if (coin.vars._carriedBy === p.id) { carried = true; assert.ok(coin.y < p.y, 'over its head'); } });
  assert.ok(carried, 'was carried');
  assert.equal(g.count('fetches'), 1);
  assert.equal(g.count('fetched'), 1);
  assert.equal(coin.vars._carriedBy, undefined);
  near(coin.cx, h.cx, 1, 'on the leader x');
  near(coin.cy, h.cy, 1, 'on the leader y');
  assert.equal(p.vars._comp.carry, null);
});
test('fetches: not a pickup out of the leader\'s reach, nor one already at the leader', () => {
  const g = new Game();
  hero(g, 100, 100);
  const far = g.make(node('Coin', [], {}, 10), 700, 500);
  const at = g.make(node('Coin', [], {}, 10), 102, 102);
  const p = pup(g, { fetch: 'Coin', fetchRange: 150, sitAfter: 0 }, 60, 100);
  g.play(3);
  assert.equal(g.count('fetches'), 0);
  assert.equal(far.vars._carriedBy, undefined);
  assert.equal(at.vars._carriedBy, undefined);
  assert.equal(p.vars._comp.item, null);
});
test('stay / heel: stay stops it following, heel brings it back', () => {
  const g = new Game();
  const h = hero(g, 100, 100);
  const p = pup(g, { sitAfter: 0, teleport: 0 }, 100, 124);
  g.play(0.5);
  g.send('stay', p);
  h.x = 500;
  g.play(2);
  assert.ok(p.x < 200, `stays (${p.x})`);
  assert.equal(p.vars._comp.follow, false);
  g.send('heel', p);
  g.play(5);
  near(p.cx, h.cx - 40, 25, 'follows again');
});
test('stay: still fights what comes into its attack range, and sits', () => {
  const g = new Game();
  hero(g, 400, 400);
  const r = g.make(ratObj(), 130, 100);
  const p = pup(g, { enemies: 'Rat', damage: 3, every: 1, range: 20, sitAfter: 1, teleport: 0 }, 100, 100);
  g.send('stay', p);
  g.play(2.2);
  assert.equal(r.vars.hp, 1, `hits at 0, 1 and 2 s: 10 - 3x3 (hp ${r.vars.hp})`);
  assert.ok(Math.hypot(p.x - 100, p.y - 100) < 3, 'did not move');
  assert.equal(p.vars._comp.sit, false, 'busy fighting: no sitting');
  r.alive = false;
  g.play(2);
  assert.equal(p.vars._comp.sit, true, 'told to stay and quiet: sits');
});
test('the player is the leader when none is named; the copy the player controls is never moved', () => {
  const g = new Game();
  const h = hero(g, 100, 100);
  g.controlledInst = h;
  const o = node('Pup');
  withUse(o, 'companion', { sitAfter: 0, offX: -30, offY: 0, slack: 4 });
  const p = g.make(o, 300, 100);
  g.play(5);
  near(p.cx, h.cx - 30, 8, 'follows the player');
  g.controlledInst = p;
  const x = p.x;
  g.play(1);
  assert.equal(p.x, x, 'a player-controlled copy stays put');
});
test('solid tiles: it slides along a wall and never ends on one', () => {
  const g = new Game();
  g.paint(['..............', '..............', '....#.........', '....#.........']);
  hero(g, 20, 20);
  const p = pup(g, { sitAfter: 0, teleport: 0 }, 300, 20);
  g.play(8);
  assert.ok(!g.onSolid(p), 'not on a wall');
});
test('room start: nothing fought, fetched or carried; follows on', () => {
  const g = new Game();
  hero(g);
  const p = pup(g);
  p.vars._comp.enemy = 5; p.vars._comp.carry = 7; p.vars._comp.item = 9;
  g.roomStart();
  assert.equal(p.vars._comp.enemy, null);
  assert.equal(p.vars._comp.carry, null);
  assert.equal(p.vars._comp.item, null);
  assert.equal(p.vars._comp.follow, true);
});
test('thinking: it takes precedence over Wander while following; Wander walks if there is no leader', () => {
  const g = new Game();
  hero(g, 100, 100);
  const o = node('Pup');
  withUse(o, 'wander', { speed: 1.5, radius: 150, pause: 0.1 });
  withUse(o, 'companion', { leader: 'Hero', sitAfter: 0, offX: -30, offY: 0, slack: 4 });
  const p = g.make(o, 100, 100);
  g.play(6);
  near(p.cx, 80, 8, 'holds its spot, not wandering');
  const g2 = new Game();
  const o2 = node('Pup');
  withUse(o2, 'wander', { speed: 1.5, radius: 150, pause: 0.1 });
  withUse(o2, 'companion', { leader: 'Nobody' });
  const p2 = g2.make(o2, 300, 300);
  g2.play(6);
  assert.ok(Math.hypot(p2.x - 300, p2.y - 300) > 5, 'wanders with no leader');
});

Math.random = realRandom;
if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`ok: ${passed} passed`);
