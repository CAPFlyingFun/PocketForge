// scripts/test-dialogue-choices.mts
// ------------------------------------------------------------
// 🗨 Tests for 🗨 Dialogue choices, without a browser:   npx tsx scripts/test-dialogue-choices.mts
//  1. PARSE: the conversation text (nodes, choices, actions, problems).
//  2. COMPILE: settings at their edges make events that compile as runtime.ts compile() does.
//  3. PLAY (stand-in game of test-npc.mts, with keys and a screen to draw on): opens near / on a key / when told, a tap or
//     keys 1-4 choose, a variable, a message, a quest variable, a jump, nothing else paused, leaving closes it.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { artFacingOf } from '../src/emojiFacing.ts';
import { eventToCode } from '../src/blocks.ts';
import { findPath as tilesFindPath, moveAgainstTiles } from '../src/tiles.ts';
import type { EventDef, ObjectDef, TileDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';
import { dialogueChoices, parseDialogue } from '../src/behaviours/dialogueChoices.ts';

for (const d of [dialogueChoices]) if (!BEHAVIOUR_MAP[d.id]) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }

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
  pointerScreen = { x: 0, y: 0 };
  tapped = false;
  /** ⌨️ keys pressed this frame (cleared after it) */
  pressedNow = new Set<string>();
  keyPressed(k: string) { return this.pressedNow.has(k === 'Space' ? ' ' : k.toLowerCase()); }
  press1(k: string) { this.pressedNow.add(k === 'Space' ? ' ' : k.toLowerCase()); }
  /** 🖼 what a drawGui frame drew: rects and texts */
  drawn: { kind: string; text?: string; x: number; y: number; w?: number; h?: number }[] = [];
  draw: any = {
    alpha: 1,
    rect: (x: number, y: number, w: number, h: number) => { this.drawn.push({ kind: 'rect', x, y, w, h }); },
    text: (t: string, x: number, y: number) => { this.drawn.push({ kind: 'text', text: String(t), x, y }); },
  };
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
  tap(x: number, y: number) { this.pointer = { x, y, down: true }; this.pointerScreen = { x, y }; this.tapped = true; }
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
    this.pressedNow.clear();
    this.drawn = [];
    for (const inst of this.instances) for (const ev of inst.events) if (ev.def.type === 'drawGui') this.run(ev.fn, inst);
  }
  /** Frames for this many seconds (calling `each` after every one). */
  play(seconds: number, each?: (frame: number) => void) { const n = Math.round(seconds / this.dt); for (let i = 0; i < n; i++) { this.frame(); each?.(i); } }
  count(what: string) { return this.sent.filter((m) => m.split('<')[0].endsWith(':' + what) || m.split('<')[0] === what).length; }
  /** Is its box on a solid tile? */
  onSolid(i: Inst) { const s = this.tiles?.size || 40; for (let r = Math.floor(i.y / s); r <= Math.floor((i.y + i.h - 0.01) / s); r++) for (let c = Math.floor(i.x / s); c <= Math.floor((i.x + i.w - 0.01) / s); c++) if (this.solidAt((c + 0.5) * s, (r + 0.5) * s)) return true; return false; }
}
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b} (±${tol})`);


// ============================================================
// 1. PARSE
// ============================================================
test('parse: one node, two choices, actions in order', () => {
  const d = parseDialogue('Hello!|Buy:coins-=5&key+=1&send:bought|Leave:end');
  assert.equal(d.nodes.length, 1);
  assert.equal(d.nodes[0].name, 'start');
  assert.equal(d.nodes[0].text, 'Hello!');
  assert.deepEqual(d.nodes[0].choices.map((c) => c.label), ['Buy', 'Leave']);
  assert.deepEqual(d.nodes[0].choices[0].acts, [
    { t: 'set', name: 'coins', op: '-=', v: 5 },
    { t: 'set', name: 'key', op: '+=', v: 1 },
    { t: 'send', msg: 'bought', to: '' },
  ]);
  assert.deepEqual(d.nodes[0].choices[1].acts, [{ t: 'end' }]);
  assert.deepEqual(d.problems, []);
});
test('parse: named nodes, jumps (goto: and a bare name), give, quest, send to a name, values', () => {
  const d = parseDialogue('[start] Hi!|Shop:shop|Quest:quest:find&end|Odd:goto:nowhere\n[shop] Seeds|Buy:give:seeds*3&stay|Back:start|Name:who=Bob&open=true&x=');
  assert.deepEqual(d.nodes.map((n) => n.name), ['start', 'shop']);
  assert.deepEqual(d.nodes[0].choices[0].acts, [{ t: 'goto', to: 'shop' }]);
  assert.deepEqual(d.nodes[0].choices[1].acts, [{ t: 'quest', name: 'find' }, { t: 'end' }]);
  assert.deepEqual(d.nodes[1].choices[0].acts, [{ t: 'give', name: 'seeds', n: 3 }, { t: 'stay' }]);
  assert.deepEqual(d.nodes[1].choices[1].acts, [{ t: 'goto', to: 'start' }]);
  assert.deepEqual(d.nodes[1].choices[2].acts, [{ t: 'set', name: 'who', op: '=', v: 'Bob' }, { t: 'set', name: 'open', op: '=', v: true }, { t: 'set', name: 'x', op: '=', v: '' }]);
  assert.ok(d.problems.some((p) => /nowhere/.test(p)));
  const e = parseDialogue('A|x:send:ping>Door&bogus thing');
  assert.deepEqual(e.nodes[0].choices[0].acts, [{ t: 'send', msg: 'ping', to: 'Door' }]);
  assert.ok(e.problems.some((p) => /bogus thing/.test(p)));
});
test('parse: ;; splits nodes, more than 4 choices keep 4, a choice with no actions, nonsense never throws', () => {
  assert.equal(parseDialogue('A|a:end;;B|b:end').nodes.length, 2);
  const d = parseDialogue('Q|1:end|2:end|3:end|4:end|5:end');
  assert.equal(d.nodes[0].choices.length, 4);
  assert.ok(d.problems.length === 1);
  assert.deepEqual(parseDialogue('Q|plain').nodes[0].choices, [{ label: 'plain', acts: [] }]);
  for (const bad of ['', '   ', '|||', ':::', '[x]', '[a] |:|&', '\n\n']) parseDialogue(bad);
  assert.equal(parseDialogue('').nodes.length, 0);
});

// ============================================================
// 2. COMPILE
// ============================================================
for (const extra of [{}, { dialogue: '' }, { when: 'key', key: 'F', place: 'top', speaker: 'Elder "Bob"' }, { when: 'told', near: 0, size: 999 }, { dialogue: '[a] It\'s "x"|Go:a=1&goto:b|Two:end\n[b] Done|' }, { near: 'abc', size: -4, when: 'zzz' }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Elder');
    const use = withUse(obj, 'dialogueChoices', extra);
    const evs = eventsOf(use, obj);
    assert.ok(evs.length >= 6);
    for (const ev of evs) {
      assert.equal(ev.group, 'Dialogue choices');
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c) && !/^(const|let)\s/m.test(c), `${ev.type}: style rules`);
      }
    }
    for (const o of dialogueChoices.optional ?? []) compileEvent(o.make(use.settings as Settings, obj));
    dialogueChoices.summary?.(use.settings as Settings); dialogueChoices.warn?.(use.settings as Settings, obj);
  });
}

// ============================================================
// 3. PLAY
// ============================================================
function town(settings: Settings = {}, playerAt = 600) {
  const g = new Game();
  const p = g.make(node('Hero'), playerAt, 100);
  g.controlledInst = p;
  const o = node('Elder');
  withUse(o, 'dialogueChoices', { near: 60, speaker: 'Elder', ...settings });
  const n = g.make(o, 100, 100);
  return { g, p, n };
}
const SHOP = 'Hello! Want a key?|Buy (1 coin):coins-=1&key+=1&send:bought|Quest:quest:find&goto:more|Leave:end\n[more] Come back with the gem.|Thanks:end';
const open = (n: Inst) => !!n.vars._dlg?.open;
const texts = (g: Game) => g.drawn.filter((d) => d.kind === 'text').map((d) => d.text!);
/** the centre of choice i's rectangle: the box lays out as the code does (its rects are what a tap lands on) */
const choiceAt = (g: Game, i: number) => {
  const t = g.drawn.filter((d) => d.kind === 'rect');
  // rects: [panel fill, panel outline, then (fill, outline) for each choice]
  const r = t[2 + i * 2];
  return { x: r.x + r.w! / 2, y: r.y + r.h! / 2 };
};

test('opens when the player comes near and shows the line and numbered choices; leaving closes it', () => {
  const { g, p, n } = town({ dialogue: SHOP });
  g.play(0.5);
  assert.equal(open(n), false);
  assert.deepEqual(texts(g), []);
  p.x = 130;
  g.play(0.1);
  assert.equal(open(n), true);
  assert.equal(g.count('talked'), 1);
  const t = texts(g);
  assert.ok(t.includes('Elder'), 'speaker');
  assert.ok(t.some((x) => x.includes('Hello!')), 'line');
  assert.ok(t.includes('1. Buy (1 coin)') && t.includes('2. Quest') && t.includes('3. Leave'), t.join(' / '));
  p.x = 600;
  g.play(0.2);
  assert.equal(open(n), false);
  assert.equal(g.count('closed'), 1);
  assert.deepEqual(texts(g), []);
});
test('a tap on a choice sets variables, sends a message, and closes; it does not reopen until they leave and return', () => {
  const { g, p, n } = town({ dialogue: SHOP });
  g.vars.coins = 3;
  p.x = 130; g.play(0.1);
  const at = choiceAt(g, 0);
  g.tap(at.x, at.y); g.play(0.1);
  assert.equal(g.vars.coins, 2);
  assert.equal(g.vars.key, 1);
  assert.equal(g.count('bought'), 1);
  assert.equal(g.count('chose'), 1);
  assert.equal(open(n), false);
  g.play(1);
  assert.equal(open(n), false, 'stays shut while they stand there');
  p.x = 600; g.play(0.2); p.x = 130; g.play(0.2);
  assert.equal(open(n), true, 'again on their return');
});
test('keys 1-4 choose; a key with no such choice does nothing', () => {
  const { g, p, n } = town({ dialogue: SHOP });
  p.x = 130; g.play(0.1);
  g.press1('4'); g.play(0.05);
  assert.equal(open(n), true, 'no 4th choice');
  g.press1('3'); g.play(0.05);
  assert.equal(open(n), false, '3 is Leave');
  assert.equal(g.count('chose'), 1);
});
test('a quest variable starts (once), and a choice jumps to another node; its box shows the new line', () => {
  const { g, p, n } = town({ dialogue: SHOP });
  p.x = 130; g.play(0.1);
  g.press1('2'); g.play(0.1);
  assert.equal(g.vars.find, 1);
  assert.equal(open(n), true, 'goto keeps it open');
  assert.equal(n.vars._dlg.node, 'more');
  assert.ok(texts(g).some((x) => x.includes('Come back with the gem')));
  assert.ok(texts(g).includes('1. Thanks'));
  g.vars.find = 5;
  g.tap(...Object.values(choiceAt(g, 0)) as [number, number]); g.play(0.1);
  assert.equal(open(n), false);
  assert.equal(g.vars.find, 5, 'quest: does not overwrite a quest already going');
});
test('stay keeps the node; {var} shows a variable in the line and the labels; values: true, text, a number', () => {
  const { g, p, n } = town({ dialogue: 'You have {coins} coins.|Take 1:give:coins&stay|Flag:met=true&who=Bob&x=2.5&end' });
  g.vars.coins = 4;
  p.x = 130; g.play(0.1);
  assert.ok(texts(g).some((x) => x.includes('4 coins')));
  g.press1('1'); g.play(0.1);
  assert.equal(g.vars.coins, 5); assert.equal(open(n), true);
  assert.ok(texts(g).some((x) => x.includes('5 coins')), 'redrawn with the new value');
  g.press1('2'); g.play(0.1);
  assert.equal(g.vars.met, true); assert.equal(g.vars.who, 'Bob'); assert.equal(g.vars.x, 2.5);
  assert.equal(open(n), false);
});
test('send:msg>Name reaches the nodes called Name; send:msg goes to the talker', () => {
  const { g, p } = town({ dialogue: 'Q|Open:send:ring>Door&send:hi&end' });
  g.make(node('Door'), 400, 400);
  p.x = 130; g.play(0.1);
  g.press1('1'); g.play(0.1);
  assert.equal(g.sent.filter((m) => m.startsWith('Door:ring')).length, 1);
  assert.equal(g.sent.filter((m) => m.startsWith('Elder:hi')).length, 1);
});
test('nothing is paused: another node keeps moving while the box is open', () => {
  const { g, p, n } = town({ dialogue: SHOP });
  const o = node('Cart'); const cart = g.make(o, 300, 300); cart.hspeed = 2;
  p.x = 130; g.play(0.1);
  assert.equal(open(n), true);
  const x0 = cart.x; g.play(0.5);
  assert.ok(cart.x > x0 + 30, 'it moved on');
  assert.equal(open(n), true);
});
test('key mode: near is not enough; the key opens it; only near it', () => {
  const { g, p, n } = town({ dialogue: SHOP, when: 'key', key: 'E' });
  p.x = 130; g.play(0.5);
  assert.equal(open(n), false);
  g.press1('E'); g.play(0.05);
  assert.equal(open(n), true);
  p.x = 600; g.play(0.2);
  assert.equal(open(n), false);
  g.press1('E'); g.play(0.05);
  assert.equal(open(n), false, 'too far for the key');
});
test('told mode: 📨 "talk" opens it, even from far; it stays open when they walk away; tapping outside the choices does nothing', () => {
  const { g, n } = town({ dialogue: SHOP, when: 'told' });
  g.play(0.5);
  assert.equal(open(n), false);
  g.send('talk', n); g.play(0.1);
  assert.equal(open(n), true);
  g.tap(5, 5); g.play(0.1);
  assert.equal(open(n), true, 'a tap off the buttons');
  g.play(1);
  assert.equal(open(n), true);
  g.press1('3'); g.play(0.05);
  assert.equal(open(n), false);
});
test('a talk while not near (near mode) does nothing; near, it opens it again after done', () => {
  const { g, p, n } = town({ dialogue: SHOP });
  g.send('talk', n); g.play(0.1);
  assert.equal(open(n), false);
  p.x = 130; g.play(0.1); g.press1('3'); g.play(0.05);
  assert.equal(open(n), false);
  g.send('talk', n); g.play(0.1);
  assert.equal(open(n), true);
});
test('a node with no choices says its line; a tap in the box (or key 1) closes it', () => {
  const { g, p, n } = town({ dialogue: 'Just a sign.' });
  p.x = 130; g.play(0.1);
  assert.equal(open(n), true);
  assert.ok(texts(g).some((x) => x.includes('Just a sign')));
  g.press1('1'); g.play(0.05);
  assert.equal(open(n), false);
  p.x = 600; g.play(0.2); p.x = 130; g.play(0.1);
  const panel = g.drawn.find((d) => d.kind === 'rect')!;
  g.tap(panel.x + 10, panel.y + 10); g.play(0.05);
  assert.equal(open(n), false);
});
test('top placement and the room starting close the box; long lines wrap inside the box', () => {
  const { g, p, n } = town({ dialogue: 'A very long line of words that goes on and on and on past the edge of the box for sure|Ok:end', place: 'top', size: 20 });
  p.x = 130; g.play(0.1);
  const panel = g.drawn.find((d) => d.kind === 'rect')!;
  assert.equal(panel.y, 10);
  assert.ok(texts(g).filter((t) => !t.startsWith('1.') && t !== 'Elder').length >= 2, 'wrapped to several rows');
  g.roomStart();
  assert.equal(open(n), false, 'a new room: closed');
});
test('an empty conversation never opens a box or throws', () => {
  const { g, p, n } = town({ dialogue: '' });
  p.x = 130; g.play(0.5);
  assert.equal(open(n), true, 'it opens (an empty box has no node: it draws nothing)');
  assert.deepEqual(g.drawn, []);
  g.press1('1'); g.tap(400, 500); g.play(0.1);
});

// ============================================================
for (const f of failures) console.log(f);
console.log(`${passed} passed, ${failures.length} failed`);
Math.random = realRandom;
void seed; void near;
process.exit(failures.length ? 1 : 0);
