// scripts/test-combatant.mts
// ------------------------------------------------------------
// ⚔️ Tests for ⚔️ Combatant, without a browser:   npx tsx scripts/test-combatant.mts
//  1. COMPILE: settings at their edges make events that compile as runtime.ts compile() does.
//  2. PLAY (stand-in game of test-colony.mts): melee with a cooldown, crit, knockback, floating numbers, a manual strike,
//     ranged (a shot node, a beam), teams, a target with no Health. (combatant isn't in index.ts's list yet: put in it here.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { artFacingOf } from '../src/emojiFacing.ts';
import { eventToCode } from '../src/blocks.ts';
import { findPath as tilesFindPath, moveAgainstTiles } from '../src/tiles.ts';
import type { EventDef, ObjectDef, TileDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';
import { combatant } from '../src/behaviours/combatant.ts';
import { health } from '../src/behaviours/health.ts';

for (const d of [combatant, health]) if (!BEHAVIOUR_MAP[d.id]) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }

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
for (const extra of [{}, { style: 'ranged' }, { style: 'ranged', shot: 'Bolt', shotSpeed: 12 }, { trigger: 'manual', arc: 90, crit: 50, critMult: 3 }, { target: 'Bob\'s "Hut", Spider', hpVar: 'my life!', atZero: 'nothing', numbers: false, flash: false, knockback: 0 }, { damage: -5, reach: 'abc', every: 0, arc: 1, crit: 500 }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Fighter');
    const use = withUse(obj, 'combatant', extra);
    const evs = eventsOf(use, obj);
    assert.equal(evs.length, 5);
    for (const ev of evs) {
      assert.equal(ev.group, 'Combatant');
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c) && !/^(const|let)\s/m.test(c), `${ev.type}: style rules`);
      }
    }
    for (const o of combatant.optional ?? []) compileEvent(o.make(use.settings as Settings, obj));
    combatant.summary?.(use.settings as Settings); combatant.warn?.(use.settings as Settings, obj);
  });
}

// ============================================================
// 2. PLAY
// ============================================================
/** A target ("Dummy") with ❤️ Health (10 hp) -- or none, with a plain hp variable. */
const dummyObj = (safe = 0, health = true) => { const o = node('Dummy'); if (health) withUse(o, 'health', { most: 10, bar: 'never', safe }); return o; };
const fighter = (g: Game, settings: Settings, x = 100, y = 100) => {
  const o = node('Fighter');
  withUse(o, 'combatant', { target: 'Dummy', ...settings });
  return g.make(o, x, y);
};

test('melee: hits in reach, every cooldown, never more often -- at any frame rate', () => {
  for (const fps of [30, 60, 120]) {
    seed(1);
    const g = new Game(fps);
    const d = g.make(dummyObj(), 125, 100);
    fighter(g, { damage: 2, every: 1, reach: 40, knockback: 0 });
    g.play(3.2);
    assert.equal(d.vars.hp, 2, `${fps} fps: hits at 0, 1, 2 and 3 s: 10 - 4x2 = 2 (hp ${d.vars.hp})`);
    assert.equal(g.count('landed'), 4);
    assert.equal(g.count('swung'), 4);
  }
});
test('melee: out of reach it does nothing, then hits once the target comes in', () => {
  seed(2);
  const g = new Game();
  const d = g.make(dummyObj(), 300, 100);
  fighter(g, { reach: 30 });
  g.play(1);
  assert.equal(d.vars.hp, 10);
  assert.equal(g.count('swung'), 0);
  d.x = 125;
  g.play(0.2);
  assert.equal(d.vars.hp, 9);
});
test('floating numbers: the damage floats up over the one hit, ages and goes; a crit says so', () => {
  seed(3);
  const g = new Game();
  g.make(dummyObj(), 125, 100);
  const a = fighter(g, { damage: 2, every: 10, crit: 100, critMult: 3, knockback: 0 });
  g.play(0.1);
  const c = a.vars._cmb;
  assert.equal(c.pops.length, 1);
  assert.equal(c.pops[0].text, '💥6');
  assert.equal(c.pops[0].crit, true);
  assert.deepEqual({ id: c.last.id, damage: c.last.damage, crit: c.last.crit }, { id: g.all('Dummy')[0].id, damage: 6, crit: true });
  g.play(1);
  assert.equal(c.pops.length, 0, 'the number left');
  assert.equal(a.vars.damage, 2, 'its own damage is put back after a crit');
});
test('numbers off: nothing floats', () => {
  const g = new Game();
  g.make(dummyObj(), 125, 100);
  const a = fighter(g, { numbers: false });
  g.play(0.5);
  assert.equal(a.vars._cmb.pops.length, 0);
});
test('knockback: the one hit is pushed away from the attacker, in a tenth of a second or so', () => {
  seed(4);
  const g = new Game();
  const d = g.make(dummyObj(), 125, 100);
  fighter(g, { reach: 40, every: 10, knockback: 30 });
  g.frame();
  assert.ok(d.x > 125 && d.x < 155, `moving (${d.x.toFixed(1)})`);
  g.play(0.5);
  near(d.x, 155, 0.6, 'pushed 30 px away, along x');
  near(d.y, 100, 0.01, 'and not sideways');
});
test('knockback does not push through a solid tile', () => {
  const g = new Game();
  g.paint(['..........', '..........', '..........']);
  g.tiles!.cells['5,2'] = 'wall';
  const d = g.make(dummyObj(), 160, 85);
  fighter(g, { reach: 80, every: 10, knockback: 100 }, 100, 85);
  g.play(1);
  assert.ok(!g.onSolid(d), 'never inside the wall');
});
test('safe time: ❤️ Health that can\'t be hurt right now is not swung at', () => {
  seed(5);
  const g = new Game();
  const d = g.make(dummyObj(1), 125, 100);
  fighter(g, { damage: 1, every: 0.2, knockback: 0 });
  g.play(0.9);
  assert.equal(d.vars.hp, 9, `one hit in the first second (hp ${d.vars.hp})`);
  assert.equal(g.count('landed'), 1);
  g.play(0.4);
  assert.equal(d.vars.hp, 8, 'and the next once it can be hurt again');
});
test('kills: 5 hp, 2 damage = 3 hits, and ❤️ Health on it ends it', () => {
  seed(6);
  const g = new Game();
  const o = node('Dummy'); withUse(o, 'health', { most: 5, bar: 'never', safe: 0 });
  const d = g.make(o, 125, 100);
  fighter(g, { damage: 2, every: 0.5, knockback: 0 });
  g.play(5);
  assert.ok(!d.alive, 'destroyed');
  assert.equal(g.count('landed'), 3);
});
test('a target with no Health: its own variable goes down, at 0 it is destroyed (or not)', () => {
  for (const atZero of ['destroy', 'nothing']) {
    seed(7);
    const g = new Game();
    const d = g.make(dummyObj(0, false), 125, 100);
    d.vars.hp = 3;
    fighter(g, { damage: 2, every: 0.5, knockback: 0, atZero });
    g.play(2);
    assert.equal(d.vars.hp, 0);
    assert.equal(d.alive, atZero === 'nothing');
    assert.equal(g.count('landed'), 2, 'it stopped hitting what it killed (or what is at 0 and gone)');
  }
});
test('teams: it never hits its own team', () => {
  const g = new Game();
  const d = g.make(dummyObj(), 125, 100);
  d.vars.team = 'red';
  const a = fighter(g, {});
  a.vars.team = 'red';
  g.play(1);
  assert.equal(d.vars.hp, 10);
  a.vars.team = 'blue';
  g.play(0.2);
  assert.equal(d.vars.hp, 9);
});
test('manual: it only swings when told (📨 strike, or self.vars.attacking) -- and once per strike', () => {
  seed(8);
  const g = new Game();
  const d = g.make(dummyObj(), 125, 100);
  const a = fighter(g, { trigger: 'manual', every: 0.3, knockback: 0 });
  g.play(1);
  assert.equal(d.vars.hp, 10, 'it stands there');
  g.send('strike', a);
  g.play(0.3);
  assert.equal(d.vars.hp, 9, 'one strike, one hit');
  g.play(1);
  assert.equal(d.vars.hp, 9);
  a.vars.attacking = true;
  g.play(1);
  assert.ok(d.vars.hp <= 6 && d.vars.hp >= 5, `held: every 0.3 s (hp ${d.vars.hp})`);
});
test('arc: in front only -- the way it last moved', () => {
  const g = new Game();
  const behind = g.make(dummyObj(), 60, 100);
  const a = fighter(g, { arc: 90, reach: 60, knockback: 0 }, 100, 100);
  a.hspeed = 0.5;                              // it moves right, so it faces right
  g.play(0.5);
  assert.equal(behind.vars.hp, 10, 'one behind it is not hit');
  const ahead = g.make(dummyObj(), 140, 100);
  g.play(0.5);
  assert.equal(ahead.vars.hp, 9);
  assert.equal(behind.vars.hp, 10);
});
test('ranged with a shot: spawns it aimed at the target with its damage and team; nothing in range, nothing shot', () => {
  seed(9);
  const g = new Game();
  g.nodes.Bolt = node('Bolt', [], {}, 6);
  const d = g.make(dummyObj(), 400, 100);
  const a = fighter(g, { style: 'ranged', shot: 'Bolt', shotSpeed: 10, reach: 500, damage: 3, every: 10 });
  a.vars.team = 'blue';
  g.play(0.1);
  const bolt = g.all('Bolt')[0];
  assert.ok(bolt, 'a shot');
  assert.equal(bolt.vars.damage, 3);
  assert.equal(bolt.vars._shot.from, a.id);
  assert.equal(bolt.vars._shot.team, 'blue');
  assert.ok(bolt.hspeed > 9.9 && Math.abs(bolt.vspeed) < 0.5, `flies right (${bolt.hspeed}, ${bolt.vspeed})`);
  assert.equal(d.vars.hp, 10, 'the shot has not arrived (it is Health\'s to take)');
  const g2 = new Game();
  g2.nodes.Bolt = node('Bolt', [], {}, 6);
  g2.make(dummyObj(), 900, 100);
  fighter(g2, { style: 'ranged', shot: 'Bolt', reach: 200 });
  g2.play(1);
  assert.equal(g2.all('Bolt').length, 0, 'out of range: nothing shot');
});
test('ranged with no shot is a beam: the nearest in range, at once', () => {
  seed(10);
  const g = new Game();
  const far = g.make(dummyObj(), 380, 100);
  const nearer = g.make(dummyObj(), 250, 100);
  fighter(g, { style: 'ranged', reach: 400, damage: 4, every: 10, knockback: 0 });
  g.play(0.1);
  assert.equal(nearer.vars.hp, 6);
  assert.equal(far.vars.hp, 10);
});
test('no target named: it hits the player', () => {
  const g = new Game();
  const p = g.make(dummyObj(), 125, 100);
  g.controlledInst = p;
  const o = node('Fighter');
  withUse(o, 'combatant', { knockback: 0 });
  g.make(o, 100, 100);
  g.play(0.2);
  assert.equal(p.vars.hp, 9);
});
test('its own damage variable is kept; a copy with one keeps it', () => {
  const g = new Game();
  const d = g.make(dummyObj(), 125, 100);
  const o = node('Fighter', [], { vars: [{ name: 'damage', value: 5 }] } as any);
  withUse(o, 'combatant', { target: 'Dummy', damage: 1, knockback: 0 });
  const a = g.make(o, 100, 100);
  a.vars.damage = 4;
  g.play(0.1);
  assert.equal(d.vars.hp, 6);
});

Math.random = realRandom;
if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`ok: ${passed} passed`);
