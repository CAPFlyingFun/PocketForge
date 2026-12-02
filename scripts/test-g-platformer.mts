// scripts/test-g-platformer.mts
// ------------------------------------------------------------
// 🦘 Tests for the 🦘 Platformer character and 🧱 Platform behaviours, without a browser:
//   npx tsx scripts/test-g-platformer.mts
//
//  1. COMPILE: both behaviours, at their defaults and at edge settings (every choice, every tick box both ways,
//     numbers at their ends, blank and nonsense, names with quotes), make events whose code compiles the way
//     runtime.ts compile() compiles it (the same wrapper) -- and so does every event they offer to add.
//  2. TURN INTO EVENTS: the events put in the node are the ones the game ran, in the behaviour's group, ahead of the
//     node's own; turned, it plays exactly the same.
//  3. PLAY: the code run against a stand-in for runtime.ts's frame -- each copy's events, then the game moving it by
//     its speed (gravity first; against solid tiles if its node stops at them, by the runtime's own moveAgainstTiles),
//     then every "Every frame, last" -- falling and landing, its fastest fall through thin floors, running, jump
//     height, the short hop, coyote time, the jump buffer, air jumps, every way to jump, facing, animations, walls and
//     corners, never stuck, the room's edges, solid and jump-through platforms, dropping through, moving platforms of
//     every kind (and in either order), your own blocks (a stomp's bounce, the Jump block), moved by your blocks, a
//     copy the player isn't controlling, and emoji, picture, sprite-sheet and 3D-model nodes alike.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { artFacingOf } from '../src/emojiFacing.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef, TileDef } from '../src/types.ts';
import { moveAgainstTiles, tileAt } from '../src/tiles.ts';
import {
  BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, addOptional, behaviourEvents, eventsOf, hasOptional, optionalOf, setSetting,
  settingsOf, shownSettings, summaryOf, turnIntoEvents, usesOf, warnOf, type BehaviourUse, type Settings,
} from '../src/behaviours/index.ts';
import { platformer } from '../src/behaviours/platformer.ts';
import { platform } from '../src/behaviours/platform.ts';

// (as the lead puts them in: INTEGRATION.md's registry lines)
for (const def of [platformer, platform]) if (!BEHAVIOUR_MAP[def.id]) { BEHAVIOURS.push(def); BEHAVIOUR_MAP[def.id] = def; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message.split('\n').join('\n   ')}`); }
}
const near = (a: number, b: number, what: string, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b} (± ${tol})`);

// ------------------------------------------------------------
// The runtime's wrapper round an event's code (runtime.ts compile())
// ------------------------------------------------------------
type Fn = (self: unknown, game: unknown, other: unknown) => void;
function compileEvent(def: EventDef): Fn {
  const body = `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
  return new Function('self', 'game', 'other', body) as Fn;
}

// ------------------------------------------------------------
// Nodes
// ------------------------------------------------------------
type Sprite = ObjectDef['sprite'];
const EMOJI = (w = 36, h = w, facing?: number): Sprite => ({ shape: 'emoji', emoji: '🦊', color: '#fff', w, h, ...(facing !== undefined ? { facing } : {}) });
const node = (name: string, events: EventDef[] = [], extra: Partial<ObjectDef> = {}, sprite: Sprite = EMOJI()): ObjectDef =>
  ({ id: 'o-' + name, name, sprite: { ...sprite }, events, ...extra });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};
const heroNode = (settings: Settings = {}, extra: Partial<ObjectDef> = {}, events: EventDef[] = [], sprite?: Sprite) => {
  const o = node('Hero', events, extra, sprite);
  withUse(o, 'platformer', settings);
  return o;
};
const platNode = (name: string, settings: Settings = {}, w = 120, h = 20, events: EventDef[] = []) => {
  const o = node(name, events, {}, { shape: 'rect', color: '#888', w, h });
  withUse(o, 'platform', settings);
  return o;
};
const codeOf = (obj: ObjectDef) => behaviourEvents(obj).map((e) => eventToCode(e)).join('\n');

// ------------------------------------------------------------
// A small stand-in for runtime.ts -- the parts the behaviours' code uses, in its frame's order
// ------------------------------------------------------------
const KEY_NAMES: Record<string, string> = { space: ' ', spacebar: ' ', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
const keyCode = (n: string) => (n.length === 1 ? n.toLowerCase() : KEY_NAMES[n.toLowerCase()] ?? n);
const INPUT_EVENTS = new Set(['keyPress', 'keyHold', 'keyRelease', 'actionPress', 'actionHold', 'actionRelease', 'tapScreen', 'swipe']);
const IDLE_SKIPS = new Set([...INPUT_EVENTS, 'step', 'timer', 'atTime', 'alarm', 'stateStep']);
interface PathDef { name: string; points: { x: number; y: number }[]; closed?: boolean }
const ease = (e: string, t: number) => (e === 'linear' ? t : t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

class Inst {
  x: number; y: number; w: number; h: number; xprevious: number; yprevious: number;
  hspeed = 0; vspeed = 0; gravity = 0; age = 0; alive = true; visible = true; layer = 0;
  vars: Record<string, any> = {};
  flipX = false; flipY = false; angleUsed = false; private _angle = 0;
  get angle() { return this._angle; }
  set angle(a: number) { this._angle = a; this.angleUsed = true; }
  facing: number | undefined = undefined;
  /** (🧭 as the runtime's: its own, its node's Art faces, or its emoji's own -- emojiFacing.ts) */
  get artFacing(): number { return artFacingOf(this as any); }
  get team(): string { const t = (this as any).vars.team ?? (this as any).vars.side; return t === undefined || t === null ? '' : String(t); }
  anim = ''; imageIndex = 0; imageSpeed = 0;
  onGround = false; onWall = false; onCeiling = false;
  dragging = false; attachedTo: Inst | null = null; carriedBy: Inst | null = null;
  /** (🔗 riding on something: where on it, from its corner) */
  rideOff = { x: 0, y: 0 };
  path: { name: string; pts: { x: number; y: number }[]; len: number[]; total: number; d: number; speed: number; mode: string; dir: 1 | -1 } | null = null;
  /** (🎮 a playable copy the player isn't controlling: false -- no input; and set to stand idle: its every-frame events skipped too) */
  hears = true; idle = false;
  parentName = '';
  glides: { key: 'x' | 'y'; from: number; to: number; t: number; dur: number; ease: string }[] = [];
  events: { def: EventDef; fn: Fn }[] = [];
  readonly id: number;
  constructor(public game: Game, public obj: ObjectDef, x: number, y: number, w = obj.sprite.w, h = obj.sprite.h) {
    this.id = game.nextId++;
    this.x = this.xprevious = x; this.y = this.yprevious = y; this.w = w; this.h = h;
    const sheet = obj.sprite.shape === 'sheet' ? obj.sprite.sheet : undefined;
    if (sheet && sheet.anims.length) this.anim = sheet.anims[0].name;
  }
  get name() { return this.obj.name; }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get gliding() { return this.glides.length > 0; }
  /** (runtime.ts playAnim: a model takes any name; a sheet only one it has) */
  playAnim(name: string, fps?: number) {
    if (this.obj.sprite.shape === 'model' && this.obj.sprite.model) { this.anim = name; this.imageSpeed = 1; return; }
    const sheet = this.obj.sprite.sheet;
    if (!sheet || !sheet.anims.some((a) => a.name === name)) return;
    if (this.anim !== name) { this.anim = name; this.imageIndex = 0; }
    this.imageSpeed = (fps ?? sheet.fps) / 60;
  }
  /** (runtime.ts followPath / pathPlace) */
  followPath(name: string, speed = 2, mode = 'once') {
    const def = this.game.pathNamed(name);
    if (!def || def.points.length < 2) { this.game.warnings.push(`No path called "${name}"`); return; }
    const pts = def.closed ? [...def.points, def.points[0]] : def.points.slice();
    const len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    this.path = { name, pts, len, total: len[len.length - 1], d: 0, speed, mode: def.closed && mode === 'once' ? 'loop' : mode, dir: 1 };
    this.hspeed = this.vspeed = 0;
    this.pathPlace();
  }
  pathPlace() {
    const p = this.path!;
    let i = 1;
    while (i < p.len.length - 1 && p.len[i] < p.d) i++;
    const a = p.pts[i - 1], b = p.pts[i], seg = p.len[i] - p.len[i - 1] || 1, t = Math.max(0, Math.min(1, (p.d - p.len[i - 1]) / seg));
    this.x = a.x + (b.x - a.x) * t - this.w / 2;
    this.y = a.y + (b.y - a.y) * t - this.h / 2;
  }
  /** (runtime.ts glideTo / stepGlides, for x and y) */
  glideTo(to: { x?: number; y?: number }, seconds = 1, e = 'smooth') {
    for (const key of ['x', 'y'] as const) {
      const v = to[key];
      if (v === undefined) continue;
      this.glides = this.glides.filter((g) => g.key !== key);
      this.glides.push({ key, from: this[key], to: v, t: 0, dur: Math.max(0.001, seconds), ease: e });
    }
  }
  stepGlides(dt: number) {
    for (const g of this.glides) { g.t = Math.min(g.dur, g.t + dt); this[g.key] = g.from + (g.to - g.from) * ease(g.ease, g.t / g.dur); }
    this.glides = this.glides.filter((g) => g.t < g.dur);
  }
}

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
  width = 2400; height = 1200; time = 0; dt = 1 / 60; is3d = false;
  // (📌 pinned to the screen: as runtime.ts has it -- a node ticked gui; the screen's own frame)
  onScreen(inst: { obj?: { gui?: boolean } }) { return !!inst.obj?.gui; }
  screenW = 800; screenH = 600;
  vars: Record<string, any> = {};
  instances: Inst[] = []; nextId = 1;
  sent: string[] = []; warnings: string[] = [];
  cur: Inst | null = null;
  layer: { size: number; cells: Record<string, string> } | undefined = undefined;
  defs = new Map<string, TileDef>([['t-solid', { id: 't-solid', name: 'Ground', color: '#7a5634', solid: true } as TileDef]]);
  paths: Record<string, PathDef> = {};
  // 🎮 input: the left joystick, keys, actions, the finger
  joyIn = { x: 0, y: 0 };
  heldKeys = new Set<string>(); pressedIn = new Set<string>(); pressedNow = new Set<string>();
  actionsHeld = new Set<string>(); actionTapIn = new Set<string>(); actionNow = new Set<string>(); actionWas = new Set<string>();
  pointer = { x: 0, y: 0, down: false };
  camera = { x: 0, y: 0, width: 800, height: 400, zoom: 1 };
  tapIn = false;
  /** (✋ a finger dragging a copy: where, and its touches this frame) */
  drag = { x: 0, y: 0, dx: 0, dy: 0, startX: 0, startY: 0, active: false, fingers: 0 };
  dragging: Inst | null = null;
  touchIn: { inst: Inst; type: string }[] = [];
  names = new Proxy({}, { has: () => false, get: () => undefined });
  get roomTiles() { return this.layer; }
  solidAt(x: number, y: number) { return !!tileAt(this.layer as any, this.defs, x, y)?.solid; }
  private ok() { return !this.cur || this.cur.hears; }
  get joy() { return this.ok() ? this.joyIn : { x: 0, y: 0 }; }
  keyHeld(k: string) { return this.ok() && this.heldKeys.has(keyCode(k)); }
  keyPressed(k: string) { return this.ok() && this.pressedNow.has(keyCode(k)); }
  action(n: string) { return this.ok() && this.actionNow.has(n); }
  actionPressed(n: string) { return this.ok() && this.actionNow.has(n) && !this.actionWas.has(n); }
  all(names: unknown) {
    const want = String(Array.isArray(names) ? names.join(',') : names).split(',').map((s) => s.trim()).filter(Boolean);
    return this.instances.filter((i) => i.alive && (want.includes(i.name) || (!!i.parentName && want.includes(i.parentName))));
  }
  send(message: string, to?: Inst | string) {
    const from = this.cur;
    const who = to instanceof Inst ? [to] : to ? this.all(to) : this.instances.filter((i) => i.alive);
    for (const i of who) {
      this.sent.push(`${i.name}:${message}`);
      for (const ev of i.events) if (ev.def.type === 'message' && ev.def.param === message) this.run(ev.fn, i, from);
    }
  }
  pathNamed(name: string) { return this.paths[name]; }
  /** (runtime.ts: the copies riding on a copy now) */
  childrenOf(i: Inst) { return this.instances.filter((c) => c.alive && c.attachedTo === i); }
  run(fn: Fn, inst: Inst, other: Inst | null) { const was = this.cur; this.cur = inst; try { fn(inst, this, other); } finally { this.cur = was; } }

  /** A copy of a node made (a child does its parent's events first), and its "When created" run. */
  make(obj: ObjectDef, x: number, y: number, parent?: ObjectDef) {
    const inst = new Inst(this, obj, x, y);
    const defs = [...(parent ? [...behaviourEvents(parent), ...parent.events] : []), ...behaviourEvents(obj), ...obj.events].filter((d) => !d.off);
    inst.events = defs.map((def) => ({ def, fn: compileEvent(def) }));
    if (parent) inst.parentName = parent.name;
    this.instances.push(inst);
    for (const ev of inst.events) if (ev.def.type === 'create') this.run(ev.fn, inst, null);
    return inst;
  }
  // (input, as the player gives it)
  press(key: string) { this.heldKeys.add(keyCode(key)); this.pressedIn.add(keyCode(key)); }
  letGo(key: string) { this.heldKeys.delete(keyCode(key)); }
  tap(x: number, y: number, held = false) { this.pointer = { x, y, down: held }; this.tapIn = true; }
  lift() { this.pointer.down = false; }
  /** ✋ A finger on a copy dragged from one place to another over some frames, and let go (as runtime.ts queues them). */
  dragFromTo(inst: Inst, x0: number, y0: number, x1: number, y1: number, steps = 8) {
    Object.assign(this.drag, { startX: x0, startY: y0, x: x0, y: y0 });
    for (let i = 1; i <= steps; i++) {
      Object.assign(this.drag, { x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps });
      if (i === 1) this.touchIn.push({ inst, type: 'dragStart' });
      this.dragging = inst;
      this.frame();
    }
    this.dragging = null;
    this.touchIn.push({ inst, type: 'releaseSelf' });
    this.frame();
  }

  /** 🎞 One frame, in runtime.ts update()'s order. */
  frame() {
    this.time += this.dt;
    // (this frame's keys and actions, read once as the frame starts)
    this.pressedNow = this.pressedIn; this.pressedIn = new Set();
    this.actionWas = this.actionNow; this.actionNow = new Set([...this.actionsHeld, ...this.actionTapIn]); this.actionTapIn = new Set();
    const tap = this.tapIn; this.tapIn = false;
    const touches = this.touchIn; this.touchIn = [];
    const list = this.instances.slice();
    for (const i of list) { i.xprevious = i.x; i.yprevious = i.y; }
    for (const i of list) if (i.alive) for (const ev of i.events) if (ev.def.type === 'stepBegin') this.run(ev.fn, i, null);
    for (const inst of list) {
      if (!inst.alive) continue;
      inst.age += this.dt;
      inst.stepGlides(this.dt);
      for (const ev of inst.events) {
        const t = ev.def.type;
        if (!inst.hears && IDLE_SKIPS.has(t) && (inst.idle || INPUT_EVENTS.has(t))) continue;
        if (t === 'step') this.run(ev.fn, inst, null);
        else if (t === 'tapScreen') { if (tap) this.run(ev.fn, inst, null); }
        else if (t === 'actionPress') { if (ev.def.param && this.actionPressed(ev.def.param)) this.run(ev.fn, inst, null); }
        else if (t === 'dragStart' || t === 'releaseSelf' || t === 'touchCancel') { for (const q of touches) if (q.inst === inst && q.type === t) this.run(ev.fn, inst, null); }
        else if (t === 'dragging') { if (this.dragging === inst) this.run(ev.fn, inst, null); }
        else if (t === 'collision' && ev.def.param) {
          for (const o of list) if (o !== inst && o.alive && o.name === ev.def.param && inst.x < o.x + o.w && inst.x + inst.w > o.x && inst.y < o.y + o.h && inst.y + inst.h > o.y) this.run(ev.fn, inst, o);
        }
      }
      // (the game moves it: along its path, or by its speed -- gravity first -- against solid tiles if its node stops at them)
      const f = this.dt * 60;
      if (inst.path) {
        const p = inst.path;
        p.d += p.speed * f * p.dir;
        if (p.d >= p.total || p.d <= 0) {
          if (p.mode === 'loop') p.d = ((p.d % p.total) + p.total) % p.total;
          else if (p.mode === 'back') { p.d = Math.max(0, Math.min(p.total, p.d)); p.dir = p.dir === 1 ? -1 : 1; }
          else p.d = Math.max(0, Math.min(p.total, p.d));
        }
        inst.pathPlace();
      } else {
        inst.vspeed += inst.gravity * f;
        if (inst.obj.solidTiles && this.layer) {
          const m = moveAgainstTiles(this.layer as any, this.defs, inst.x, inst.y, inst.w, inst.h, inst.hspeed * f, inst.vspeed * f);
          inst.onGround = m.hitY && inst.vspeed > 0;
          inst.onCeiling = m.hitY && inst.vspeed < 0;
          inst.onWall = m.hitX;
          if (m.hitX) inst.hspeed = 0;
          if (m.hitY) inst.vspeed = 0;
          inst.x = m.x; inst.y = m.y;
        } else { inst.x += inst.hspeed * f; inst.y += inst.vspeed * f; }
      }
    }
    // (🔗 what rides on something is put on it, after everything moved -- riders on riders after what they ride)
    for (let pass = 0; pass < 3; pass++) for (const i of this.instances) if (i.alive && i.attachedTo) { i.x = i.attachedTo.x + i.rideOff.x; i.y = i.attachedTo.y + i.rideOff.y; }
    for (const inst of this.instances) if (inst.alive) for (const ev of inst.events) if (ev.def.type === 'stepEnd') this.run(ev.fn, inst, null);
  }
  frames(n: number, each?: (i: number) => void) { for (let i = 0; i < n; i++) { this.frame(); each?.(i); } }
  /** Frames until something is so (at most `max`): how many it took. */
  until(cond: () => boolean, max = 600) { for (let i = 1; i <= max; i++) { this.frame(); if (cond()) return i; } throw new Error(`never happened in ${max} frames`); }
}

/** A room of 40 px tiles from rows of text ('#' a solid tile). */
function level(g: Game, rows: string[], size = 40) {
  const cells: Record<string, string> = {};
  rows.forEach((row, cy) => [...row].forEach((c, cx) => { if (c === '#') cells[`${cx},${cy}`] = 't-solid'; }));
  g.layer = { size, cells };
}
/** A flat floor: its top at y 480 (row 12), across the whole room. */
const FLOOR = 480;
function flat(g: Game, cols = 60) { level(g, [...Array.from({ length: 12 }, () => '.'.repeat(cols)), '#'.repeat(cols)]); }
/** Does its box overlap a solid tile? */
const inTile = (g: Game, i: Inst) => {
  const s = g.layer?.size ?? 40;
  for (let cy = Math.floor(i.y / s); cy <= Math.floor((i.y + i.h - 0.001) / s); cy++)
    for (let cx = Math.floor(i.x / s); cx <= Math.floor((i.x + i.w - 0.001) / s); cx++) if (g.solidAt((cx + 0.5) * s, (cy + 0.5) * s)) return true;
  return false;
};
const bottom = (i: Inst) => i.y + i.h;
/** A hero made standing on the flat floor (settled). */
function standing(g: Game, obj = heroNode(), x = 100) { const p = g.make(obj, x, FLOOR - obj.sprite.h); g.frames(3); g.sent.length = 0; return p; }
/** Jump with Space held for `hold` frames (Infinity: kept held): the highest its feet rose. */
function jumpRise(g: Game, p: Inst, hold = Infinity, frames = 240) {
  const from = bottom(p);
  let top = from;
  g.press('Space');
  for (let i = 0; i < frames; i++) { if (i === hold) g.letGo('Space'); g.frame(); top = Math.min(top, bottom(p)); }
  g.letGo('Space');
  return from - top;
}

// ============================================================
// 1. COMPILE
// ============================================================
function settingsToTry(id: string): Settings[] {
  const def = BEHAVIOUR_MAP[id];
  const out: Settings[] = [{}];
  for (const s of def.settings) {
    const vals: Settings[string][] =
      s.kind === 'bool' ? [true, false]
        : s.kind === 'choice' ? (s.options ?? []).map(([v]) => v)
          : s.kind === 'number' ? ['', 0, -5, 0.05, 3.25, 99999, -99999, s.min ?? 1, s.max ?? 100, 'abc']
            : ['', 'x', 'Jump', 'Bob\'s "Hut"', ' , Rock ,, '];
    for (const v of vals) out.push({ [s.key]: v });
  }
  const all: Settings = {}, none: Settings = {};
  for (const s of def.settings) if (s.kind === 'bool') { all[s.key] = true; none[s.key] = false; }
  out.push(all, none);
  if (id === 'platformer') for (const player of [true, false]) out.push({ ...all, player, air: 3, accel: 0, decel: 0 }, { ...none, player, action: '' });
  if (id === 'platform') for (const moves of ['none', 'x', 'y', 'path']) for (const kind of ['solid', 'through']) out.push({ moves, kind, path: 'Track', smooth: false, dist: -40 }, { moves, kind, drop: false, path: '' });
  return out;
}

for (const def of [platformer, platform]) {
  for (const s of settingsToTry(def.id)) {
    test(`compile: ${def.id} ${JSON.stringify(s)}`, () => {
      const obj = node('Thing');
      const use = withUse(obj, def.id, s);
      const evs = eventsOf(use, obj);
      assert.ok(evs.length > 0, 'it makes events');
      for (const ev of evs) {
        assert.equal(ev.group, def.name, 'each event is in the behaviour’s group');
        try { compileEvent(ev); } catch (err) { throw new Error(`${ev.type}: ${(err as Error).message}\n${eventToCode(ev)}`); }
        for (const a of ev.actions) if (a.block === 'code') {
          const c = String(a.args.code);
          assert.ok(!/\bvar\s/.test(c), `${ev.type}: no var`);
          assert.ok(!/^return\b/m.test(c), `${ev.type}: no return at the top`);
          assert.ok(!/NaN/.test(c), `${ev.type}: no NaN written into its code`);
        }
      }
      for (const o of optionalOf(use)) {
        compileEvent(o.make(settingsOf(use), obj));
        assert.ok(!hasOptional(obj, use, o.key), `${o.key}: not there before it's added`);
        assert.ok(addOptional(obj, use, o.key), `${o.key}: added`);
        assert.ok(hasOptional(obj, use, o.key), `${o.key}: there once it's added`);
        assert.equal(addOptional(obj, use, o.key), null, `${o.key}: not added twice`);
      }
      assert.equal(typeof summaryOf(use), 'string');
    });
  }
}

test('compile: what each one is called, its group, and that the picker can find it', () => {
  assert.equal(platformer.group, '🏃 Moving');
  assert.equal(platform.group, '🏃 Moving');
  assert.equal(platformer.name, 'Platformer character');
  assert.equal(platform.name, 'Platform');
  for (const def of [platformer, platform]) for (const sd of def.settings) {
    if (sd.kind === 'number') assert.ok(sd.min !== undefined && sd.max !== undefined, `${def.id}.${sd.key}: a smallest and a biggest`);
    if (sd.kind === 'choice') for (const [, label] of sd.options ?? []) assert.match(label, /\p{Extended_Pictographic}/u, `${def.id}.${sd.key}: a choice with an emoji`);
  }
});

// ============================================================
// The settings, the card's words
// ============================================================
test('settings: left at their defaults, they’re left out of the project; numbers are kept between their ends', () => {
  const obj = node('Hero');
  const use = withUse(obj, 'platformer', { speed: 4, jump: 140, hop: true, action: 'Jump' });
  assert.deepEqual(use.settings, {});
  setSetting(use, 'jump', '99999'); assert.equal(use.settings.jump, 3000);
  setSetting(use, 'air', '-3'); assert.equal(use.settings.air, undefined, 'kept to its smallest, 0 -- its default, left out');
  setSetting(use, 'air', '25'); assert.equal(use.settings.air, 10);
  setSetting(use, 'fall', ''); assert.equal(use.settings.fall, undefined, 'blank: its default');
  setSetting(use, 'action', ''); assert.equal(use.settings.action, '', 'the action left blank: none');
  const pl = withUse(node('Lift'), 'platform', { dist: 99999 });
  assert.equal(pl.settings.dist, 5000);
});
test('settings: shown only when they mean something', () => {
  const shown = (use: BehaviourUse) => shownSettings(use).map((s) => s.key);
  const hero = withUse(node('Hero'), 'platformer');
  for (const k of ['player', 'speed', 'accel', 'decel', 'jump', 'hop', 'air', 'coyote', 'buffer', 'gravity', 'fall', 'keys', 'tap', 'action', 'turn', 'anims', 'edges']) assert.ok(shown(hero).includes(k), k);
  setSetting(hero, 'player', false);
  assert.deepEqual(shown(hero), ['player', 'gravity', 'fall', 'turn', 'anims', 'edges'], 'moved by its blocks: no run or jump settings');
  const lift = withUse(node('Lift'), 'platform');
  assert.deepEqual(shown(lift), ['kind', 'moves']);
  setSetting(lift, 'kind', 'through'); assert.ok(shown(lift).includes('drop'));
  setSetting(lift, 'moves', 'x'); assert.deepEqual(shown(lift).slice(-3), ['dist', 'secs', 'smooth']);
  setSetting(lift, 'moves', 'path'); assert.deepEqual(shown(lift).slice(-2), ['path', 'pathSpeed']);
});
test('settings: its line when it’s folded', () => {
  assert.equal(summaryOf(withUse(node('A'), 'platformer')), 'runs 4 · jumps 140 px');
  assert.equal(summaryOf(withUse(node('B'), 'platformer', { air: 1 })), 'runs 4 · jumps 140 px · 1 extra jump');
  assert.match(summaryOf(withUse(node('C'), 'platformer', { player: false })), /blocks/);
  assert.equal(summaryOf(withUse(node('D'), 'platform')), 'solid');
  assert.equal(summaryOf(withUse(node('E'), 'platform', { kind: 'through', moves: 'y', dist: -90 })), 'jump-through, ⬇ drops · ↕ 90 px');
  assert.equal(summaryOf(withUse(node('F'), 'platform', { moves: 'path', path: 'Loop' })), 'solid · 🛤 Loop');
});
test('settings: what the card warns about', () => {
  const plain = node('Hero');
  assert.equal(warnOf(withUse(plain, 'platformer'), plain), null, 'a plain node: nothing');
  const kit = node('Hero', [
    { type: 'create', actions: [{ block: 'gravity', args: { g: 0.55 } }] },
    { type: 'step', actions: [{ block: 'joySpeed', args: { speed: 3.5, how: 'side' } }, { block: 'flipToMove', args: {} }] },
    { type: 'actionPress', param: 'Jump', actions: [{ block: 'jump2d', args: { power: 11 } }] },
  ]);
  const w = warnOf(withUse(kit, 'platformer'), kit) ?? '';
  for (const b of ['Set gravity', 'Walk with joystick', 'Jump (if standing)', 'Flip to face movement']) assert.ok(w.includes(b), `names ${b}: ${w}`);
  kit.events.forEach((e) => { e.off = true; });
  assert.equal(warnOf(usesOf(kit)[0], kit), null, 'switched off: nothing');
  const mute = node('Hero');
  assert.match(warnOf(withUse(mute, 'platformer', { keys: false, tap: false, action: '' }), mute) ?? '', /never jumps/);
  const gui = node('Hero', [], { gui: true });
  assert.match(warnOf(withUse(gui, 'platformer'), gui) ?? '', /screen/);
  const lift = node('Lift');
  assert.match(warnOf(withUse(lift, 'platform', { moves: 'path' }), lift) ?? '', /path/);
  assert.equal(warnOf(withUse(node('Rock'), 'platform', { moves: 'x' }), node('Rock')), null);
});
test('settings: the on-screen joystick shows for it (runtime.ts looks for game.joy in its code) -- not when its blocks move it', () => {
  const left = /game\.joy\b(?!2)|walkJoystick|stick\(\s*\)|stick\(\s*['"]left/;
  assert.match(codeOf(heroNode()), left);
  assert.doesNotMatch(codeOf(heroNode({ player: false })), left);
  assert.doesNotMatch(codeOf(platNode('Lift', { moves: 'x' })), left);
});

// ============================================================
// 2. TURN INTO EVENTS
// ============================================================
const strip = (e: EventDef) => ({ type: e.type, param: e.param, actions: e.actions });
for (const [id, s] of [['platformer', { air: 1, accel: 0.2 }], ['platformer', { player: false }], ['platform', { kind: 'through', moves: 'x' }], ['platform', { moves: 'path', path: 'Track' }]] as const) {
  test(`turn into events: ${id} ${JSON.stringify(s)} -- the same events, in its group, ahead of the node's own`, () => {
    const own: EventDef = { type: 'step', actions: [{ block: 'addScore', args: { amount: 1 } }] };
    const obj = node('Thing', [own]);
    withUse(obj, id, s);
    const ran = behaviourEvents(obj);
    const put = turnIntoEvents(obj, 0);
    assert.deepEqual(put.map(strip), ran.map(strip));
    assert.ok(put.every((e) => e.group === BEHAVIOUR_MAP[id].name));
    assert.equal(usesOf(obj).length, 0);
    assert.equal(behaviourEvents(obj).length, 0, 'so it doesn’t run twice');
    assert.deepEqual(obj.events.slice(0, put.length), put);
    assert.equal(obj.events[obj.events.length - 1], own);
  });
}
test('turn into events: a behaviour switched off makes no events; turned, its events are off', () => {
  const obj = node('Hero');
  const use = withUse(obj, 'platformer');
  use.off = true;
  assert.equal(behaviourEvents(obj).length, 0);
  assert.ok(turnIntoEvents(obj, 0).every((e) => e.off === true));
});
test('turn into events: turned (both of them), a run, a double jump and a ride on a moving platform play exactly the same', () => {
  const play = (turn: boolean) => {
    const g = new Game(); flat(g);
    const hero = heroNode({ air: 1 });
    const lift = platNode('Lift', { moves: 'x', dist: 200, secs: 1.5 });
    if (turn) { turnIntoEvents(hero, 0); turnIntoEvents(lift, 0); }
    const l = g.make(lift, 400, 360);
    const p = g.make(hero, 420, 200);
    const at: number[] = [];
    g.frames(70, () => at.push(p.x, p.y, l.x));
    g.joyIn.x = 1; g.frames(30, () => at.push(p.x, p.y));
    g.press('Space'); g.frames(14, () => at.push(p.x, p.y)); g.letGo('Space');
    g.press('Space'); g.frames(80, () => at.push(p.x, p.y, l.x));
    g.letGo('Space'); g.joyIn.x = -1; g.frames(120, () => at.push(p.x, p.y, l.x));
    return { at, sent: g.sent };
  };
  const a = play(false), b = play(true);
  assert.deepEqual(b.at, a.at);
  assert.deepEqual(b.sent, a.sent);
  assert.ok(a.sent.includes('Lift:stood on'), `it rode the lift (${a.sent.join(', ')})`);
});

// ============================================================
// 3. PLAY -- falling and landing
// ============================================================
test('play: it falls and lands on solid tiles, its feet on their top, and stands still there ("landed" once)', () => {
  const g = new Game(); flat(g);
  const p = g.make(heroNode(), 100, 100);
  g.until(() => p.onGround);
  near(bottom(p), FLOOR, 'its feet on the floor');
  assert.equal(p.vspeed, 0);
  const y = p.y;
  g.frames(60);
  assert.equal(p.y, y, 'it stays');
  assert.ok(p.onGround);
  assert.deepEqual(g.sent, ['Hero:landed']);
  assert.equal(p.gravity, 0.7, 'its gravity is the game’s own');
});
test('play: made on the ground it doesn’t say "landed"; made in the air it never says "fell off"', () => {
  const g = new Game(); flat(g);
  g.make(heroNode(), 100, FLOOR - 36);
  g.frames(30);
  assert.deepEqual(g.sent, []);
  const g2 = new Game(); flat(g2);
  g2.make(heroNode(), 100, 100);
  g2.frames(120);
  assert.deepEqual(g2.sent, ['Hero:landed']);
});
for (const solidTiles of [false, true]) {
  test(`play: at its fastest fall (60 px a frame, three frames’ worth at once) it never passes through a floor one tile thick, from any height${solidTiles ? ' -- its node also "Stops at solid tiles"' : ''}`, () => {
    // (a frame moves it 180 px: dropped from 24 heights, 7.5 px apart, its last step before the floor ends everywhere in it)
    for (let j = 0; j < 24; j++) {
      const g = new Game(); g.dt = 0.05; // (a slow frame: three frames’ worth of falling)
      level(g, [...Array.from({ length: 20 }, () => '.'.repeat(20)), '#'.repeat(20)]); // (one row of tiles, its top at 800, nothing under it)
      const p = g.make(heroNode({ fall: 60, gravity: 5 }, solidTiles ? { solidTiles: true } : {}), 100, -4000 + j * 7.5);
      let fastest = 0;
      for (let i = 0; i < 120; i++) {
        g.frame();
        fastest = Math.max(fastest, p.vspeed);
        assert.ok(bottom(p) <= 800 + 0.01, `height ${j}, frame ${i}: its feet at ${bottom(p)}, through the floor`);
        assert.ok(!inTile(g, p), `height ${j}, frame ${i}: in a tile`);
      }
      assert.equal(fastest, 60, 'it reached its fastest fall');
      near(bottom(p), 800, `height ${j}: on the floor`);
      assert.ok(p.onGround);
    }
  });
}
test('play: at its fastest it never runs through a wall one tile thick either', () => {
  for (let j = 0; j < 12; j++) {
    const g = new Game(); g.dt = 0.05;
    level(g, [...Array.from({ length: 12 }, () => '..............#.........................'), '#'.repeat(40)]); // (a wall from x 560 to 600)
    const p = standing(g, heroNode({ speed: 30, accel: 0 }), 100 + j * 7.5);
    g.joyIn.x = 1;
    g.frames(30, () => assert.ok(p.x + p.w <= 560 + 0.01 && !inTile(g, p), `start ${j}: through the wall (${p.x})`));
    near(p.x + p.w, 560, `start ${j}: up to the wall`);
  }
});
test('play: at its fastest fall it lands on a solid platform 4 px thick and a jump-through one 2 px thick', () => {
  for (const [kind, h] of [['solid', 4], ['through', 2]] as const) {
    const g = new Game(); g.dt = 0.05;
    const l = g.make(platNode('Ledge', { kind }, 200, h), 50, 700);
    const p = g.make(heroNode({ fall: 60, gravity: 5 }), 100, -4000);
    for (let i = 0; i < 120; i++) { g.frame(); assert.ok(bottom(p) <= 700 + 0.01, `${kind}, frame ${i}: through it (${bottom(p)})`); }
    near(bottom(p), l.y, `${kind}: on it`);
    assert.ok(p.onGround, `${kind}: standing`);
  }
});
test('play: never faster down than its fastest fall', () => {
  const g = new Game();
  const p = g.make(heroNode({ fall: 9, gravity: 2 }), 100, 0);
  let fastest = 0;
  g.frames(60, () => { fastest = Math.max(fastest, p.vspeed); assert.ok(p.y - p.yprevious <= 9 + 1e-9, `fell ${p.y - p.yprevious} in a frame`); });
  assert.equal(fastest, 9);
  g.frame();
  near(p.y - p.yprevious, 9, 'a frame’s fall at its fastest');
});

// ============================================================
// Running
// ============================================================
test('play: it runs with the joystick (and the arrow keys: they push the joystick) -- full speed in its time, stops in its time', () => {
  const g = new Game(); flat(g);
  const p = standing(g);
  g.joyIn.x = 1;
  g.frames(3); near(p.hspeed, 2, 'half its speed half-way through its 0.1 s');
  g.frames(3); near(p.hspeed, 4, 'full speed at 0.1 s');
  const x = p.x;
  g.frames(10); near(p.x - x, 40, '4 px a frame'); near(p.hspeed, 4, 'and no faster');
  g.joyIn.x = 0;
  g.frames(4); assert.ok(p.hspeed > 0, 'still slowing');
  g.frames(1); assert.equal(p.hspeed, 0, 'stopped in 0.08 s');
  g.joyIn.x = 0.5; g.frames(20); near(p.hspeed, 2, 'half a push: half its speed');
  g.joyIn.x = -1; g.frames(1); assert.ok(p.hspeed < 2 && p.hspeed > 0, 'turning round: it slows first');
  g.frames(20); near(p.hspeed, -4, 'then runs the other way');
});
test('play: "gets going in 0" and "stops in 0": at once', () => {
  const g = new Game(); flat(g);
  const p = standing(g, heroNode({ accel: 0, decel: 0, speed: 7 }));
  g.joyIn.x = -1; g.frames(1); assert.equal(p.hspeed, -7);
  g.joyIn.x = 0; g.frames(1); assert.equal(p.hspeed, 0);
});

// ============================================================
// Jumping
// ============================================================
test('play: a full jump lifts its feet as high as its jump height (in px), whatever its gravity and frame rate', () => {
  for (const [jump, gravity, dt] of [[140, 0.7, 1 / 60], [40, 0.7, 1 / 60], [300, 0.3, 1 / 60], [100, 2, 1 / 60], [140, 0.7, 1 / 120], [140, 0.7, 1 / 30], [500, 1.2, 1 / 60]]) {
    const g = new Game(); flat(g); g.dt = dt;
    const p = standing(g, heroNode({ jump, gravity }));
    const rise = jumpRise(g, p);
    const off = Math.abs(rise - jump);
    assert.ok(off <= Math.max(1.5, jump * 0.01), `jump ${jump}, gravity ${gravity}, ${Math.round(1 / dt)} fps: rose ${rise.toFixed(2)}`);
    assert.ok(p.onGround, 'back on the floor');
  }
});
test('play: let go early, a shorter hop; held, the whole jump; with "a shorter hop" off, the whole jump either way', () => {
  const rises: number[] = [];
  for (const hold of [1, 6, Infinity]) { const g = new Game(); flat(g); rises.push(jumpRise(g, standing(g), hold)); }
  assert.ok(rises[0] < 140 * 0.4 && rises[0] > 140 * 0.15, `a tap: a short hop (${rises[0]})`);
  assert.ok(rises[1] > rises[0] && rises[1] < rises[2], `held a little: in between (${rises[1]})`);
  near(rises[2], 140, 'held: the whole jump', 1.5);
  const g = new Game(); flat(g);
  near(jumpRise(g, standing(g, heroNode({ hop: false })), 1), 140, 'no short hops', 1.5);
});
test('play: "jumped" as it jumps, "landed" as it comes down; jumping isn’t "fell off"', () => {
  const g = new Game(); flat(g);
  const p = standing(g);
  g.press('Space'); g.frame();
  assert.deepEqual(g.sent, ['Hero:jumped']);
  assert.ok(p.vspeed < 0 && !p.onGround);
  g.until(() => p.onGround);
  assert.deepEqual(g.sent, ['Hero:jumped', 'Hero:landed']);
});
test('play: held down, Space jumps once (a new press for each jump)', () => {
  const g = new Game(); flat(g);
  const p = standing(g);
  g.press('Space');
  g.frames(200);
  assert.equal(g.sent.filter((m) => m === 'Hero:jumped').length, 1);
  assert.ok(p.onGround);
});
test('play: coyote time -- run off a ledge, a jump soon after still works; too late, it doesn’t', () => {
  const ledge = (pressAfter: number, coyote?: number) => {
    const g = new Game();
    level(g, [...Array.from({ length: 12 }, () => '.'.repeat(60)), '##########' + '.'.repeat(50)]); // (the floor ends at x 400)
    const p = standing(g, heroNode(coyote === undefined ? {} : { coyote }), 300);
    g.joyIn.x = 1;
    g.until(() => g.sent.includes('Hero:fell off'));
    g.frames(pressAfter - 1);
    g.press('Space'); g.frame(); g.letGo('Space');
    return g.sent.includes('Hero:jumped');
  };
  assert.ok(ledge(1), 'just after');
  assert.ok(ledge(4), '4 frames after (under 0.1 s since it last stood)');
  assert.ok(!ledge(8), '8 frames after: too late');
  assert.ok(ledge(8, 0.3), 'with more coyote time, 8 frames after');
  assert.ok(!ledge(1, 0), 'no coyote time: no jump off the ground');
});
test('play: the jump buffer -- pressed just before it lands, it jumps as it lands; pressed too soon, it doesn’t', () => {
  const landsAt = (() => { const g = new Game(); flat(g); g.make(heroNode(), 100, 200); return g.until(() => g.sent.includes('Hero:landed')); })();
  const tryAt = (before: number, buffer?: number) => {
    const g = new Game(); flat(g);
    g.make(heroNode(buffer === undefined ? {} : { buffer }), 100, 200);
    g.frames(landsAt - before - 1);
    g.press('Space'); g.frame(); g.letGo('Space');
    g.frames(before + 3);
    return g.sent;
  };
  assert.deepEqual(tryAt(4), ['Hero:landed', 'Hero:jumped'], '4 frames before');
  assert.deepEqual(tryAt(10), ['Hero:landed'], '10 frames before (more than 0.12 s)');
  assert.deepEqual(tryAt(4, 0), ['Hero:landed'], 'no buffer');
});
test('play: extra jumps in the air -- none, one (a double jump), and back again once it lands', () => {
  const airJumps = (air: number) => {
    const g = new Game(); flat(g);
    const p = standing(g, heroNode({ air }));
    // (a whole jump -- Space held -- and W pressed 10, 20 and 30 frames into it)
    g.press('Space');
    for (let i = 0; i < 3; i++) { g.frames(10); g.press('W'); g.frame(); g.letGo('W'); }
    const first = g.sent.filter((m) => m === 'Hero:jumped').length;
    g.letGo('Space');
    g.until(() => p.onGround, 300);
    g.press('Space'); g.frame(); g.letGo('Space');
    return [first, g.sent.filter((m) => m === 'Hero:jumped').length];
  };
  assert.deepEqual(airJumps(0), [1, 2]);
  assert.deepEqual(airJumps(1), [2, 3]);
  assert.deepEqual(airJumps(2), [3, 4]);
});
test('play: a double jump starts a whole new rise', () => {
  const g = new Game(); flat(g);
  const p = standing(g, heroNode({ air: 1 }));
  g.press('Space'); g.frames(15); g.letGo('Space');
  const y = p.y;
  g.press('Space'); g.frame();
  near(p.vspeed, -(0.7 + Math.sqrt(0.49 + 8 * 0.7 * 140)) / 2 + 0.7, 'its jump speed again (less a frame’s gravity)', 0.01);
  assert.ok(p.y < y);
});

// ============================================================
// Every way to jump
// ============================================================
test('play: it jumps with Space, ⬆, W and a controller’s A -- and not with them when they’re unticked', () => {
  for (const key of ['Space', 'Up', 'W', 'Pad A']) {
    const g = new Game(); flat(g);
    standing(g); g.press(key); g.frame();
    assert.deepEqual(g.sent, ['Hero:jumped'], key);
    const g2 = new Game(); flat(g2);
    standing(g2, heroNode({ keys: false })); g2.press(key); g2.frames(5);
    assert.deepEqual(g2.sent, [], `${key}, keys unticked`);
  }
});
test('play: it jumps with the 🎮 action (any of its keys, its on-screen button) -- held, a whole jump', () => {
  const g = new Game(); flat(g);
  const p = standing(g, heroNode({ keys: false, tap: false }));
  g.actionsHeld.add('Jump');
  let top = bottom(p);
  g.frames(60, () => { top = Math.min(top, bottom(p)); });
  near(FLOOR - top, 140, 'a whole jump', 1.5);
  g.actionsHeld.clear();
  const g2 = new Game(); flat(g2);
  standing(g2, heroNode({ keys: false, tap: false, action: 'Fly' }));
  g2.actionsHeld.add('Jump'); g2.frames(5);
  assert.deepEqual(g2.sent, [], 'another action named: not Jump');
  g2.actionsHeld.add('Fly'); g2.frame();
  assert.deepEqual(g2.sent, ['Hero:jumped']);
});
test('play: a tap on the right half of the screen jumps (a quick tap a hop, held a whole jump); on the left half it doesn’t', () => {
  const g = new Game(); flat(g); g.camera.x = 1000;
  standing(g, heroNode({}, {}, [], EMOJI()), 1200);
  g.tap(1300, 200); g.frames(3);
  assert.deepEqual(g.sent, [], 'the left half of what the camera shows');
  const g2 = new Game(); flat(g2); g2.camera.x = 1000;
  const p2 = standing(g2, heroNode(), 1200);
  let top = bottom(p2);
  g2.tap(1500, 200, true); g2.frames(60, () => { top = Math.min(top, bottom(p2)); });
  assert.ok(g2.sent.includes('Hero:jumped'), 'the right half');
  near(FLOOR - top, 140, 'held: a whole jump', 1.5);
  const g3 = new Game(); flat(g3);
  const p3 = standing(g3);
  let top3 = bottom(p3);
  g3.tap(700, 200); g3.frames(60, () => { top3 = Math.min(top3, bottom(p3)); });
  assert.ok(FLOOR - top3 < 140 * 0.4, `a quick tap: a hop (${FLOOR - top3})`);
  assert.ok(!behaviourEvents(heroNode({ tap: false })).some((e) => e.type === 'tapScreen'), 'taps unticked: no tap event at all');
});
test('play: a copy the player isn’t controlling hears no input: it stands, and doesn’t jump', () => {
  const g = new Game(); flat(g);
  const p = standing(g);
  p.hears = false;
  g.joyIn.x = 1; g.press('Space'); g.frames(20);
  assert.equal(p.hspeed, 0); assert.deepEqual(g.sent, []);
  // (…set to stand idle: its every-frame events don't run -- a run it was in stops)
  p.idle = true; p.hspeed = 3; g.frame();
  assert.equal(p.hspeed, 0);
});

// ============================================================
// Facing and animations
// ============================================================
test('play: it faces the way it runs (and keeps facing that way when it stops) -- art that faces left the other way round', () => {
  for (const facing of [0, 180]) {
    const g = new Game(); flat(g);
    const p = standing(g, heroNode({}, {}, [], EMOJI(36, 36, facing)));
    const mirrored = (left: boolean) => left !== (facing === 180);
    assert.equal(p.flipX, false, `facing ${facing}: as made, as it’s drawn`);
    g.joyIn.x = -1; g.frames(2); assert.equal(p.flipX, mirrored(true), `facing ${facing}: left`);
    g.joyIn.x = 0; g.frames(20); assert.equal(p.flipX, mirrored(true), `facing ${facing}: still left`);
    g.joyIn.x = 1; g.frames(2); assert.equal(p.flipX, mirrored(false), `facing ${facing}: right`);
  }
  const g = new Game(); flat(g);
  const p = standing(g, heroNode({ turn: false }));
  g.joyIn.x = -1; g.frames(10);
  assert.equal(p.flipX, false, 'turning unticked: as it was');
});
test('play: a copy placed mirrored starts facing left (it doesn’t flip round as the game starts)', () => {
  const g = new Game(); flat(g);
  const obj = heroNode();
  const p = new Inst(g, obj, 100, FLOOR - 36);
  p.flipX = true;
  p.events = behaviourEvents(obj).map((def) => ({ def, fn: compileEvent(def) }));
  g.instances.push(p);
  for (const ev of p.events) if (ev.def.type === 'create') g.run(ev.fn, p, null);
  g.frames(5);
  assert.equal(p.flipX, true);
});
test('play: a live 3D model and a sheet with a row for each way are turned (180 left), not mirrored', () => {
  const model: Sprite = { shape: 'model', color: '#fff', w: 36, h: 36, model: { name: 'Fox', anims: ['Idle', 'Run'], elevation: 0, yaw: 0, zoom: 1, light: 1, detail: 'auto' } as any };
  const rows: Sprite = { shape: 'sheet', color: '#fff', w: 36, h: 36, sheet: { anims: [{ name: 'walk', row: 0, frames: 4 }], fps: 10, directions: 8 } as any };
  for (const sprite of [model, rows]) {
    const g = new Game(); flat(g);
    const p = standing(g, heroNode({}, {}, [], sprite));
    g.joyIn.x = -1; g.frames(2);
    assert.equal(p.angle, 180); assert.equal(p.flipX, false);
    g.joyIn.x = 1; g.frames(2);
    assert.equal(p.angle, 0);
  }
});
test('play: a sheet’s run / jump / fall / idle animations, as it goes from one to another', () => {
  const sheet = (names: string[]): Sprite => ({ shape: 'sheet', color: '#fff', w: 36, h: 36, sheet: { anims: names.map((name, row) => ({ name, row, frames: 4 })), fps: 10, directions: 1 } as any });
  const g = new Game(); flat(g);
  const p = standing(g, heroNode({}, {}, [], sheet(['Idle', 'Run', 'Jump', 'Fall'])));
  const seen: string[] = [];
  const note = () => { if (seen[seen.length - 1] !== p.anim) seen.push(p.anim); };
  note();
  g.joyIn.x = 1; g.frames(10, note);
  g.press('Space'); g.frames(80, note); g.letGo('Space');
  g.joyIn.x = 0; g.frames(30, note);
  assert.deepEqual(seen, ['Idle', 'Run', 'Jump', 'Fall', 'Run', 'Idle'], 'landed still running, then stopped');
  // (a walk does for a run, a stand for idle; with no fall, the jump; one your blocks play stays until it changes)
  const g2 = new Game(); flat(g2);
  const q = standing(g2, heroNode({}, {}, [], sheet(['stand', 'walk_cycle', 'jump'])));
  assert.equal(q.anim, 'stand');
  q.playAnim('jump'); g2.frames(10);
  assert.equal(q.anim, 'jump', 'its own stays while it stands');
  g2.joyIn.x = 1; g2.frames(5); assert.equal(q.anim, 'walk_cycle');
  g2.press('Space'); g2.until(() => q.vspeed > 0); g2.frame(); assert.equal(q.anim, 'jump', 'falling: its jump');
  const g3 = new Game(); flat(g3);
  const r = standing(g3, heroNode({ anims: false }, {}, [], sheet(['Idle', 'Run'])));
  g3.joyIn.x = 1; g3.frames(10);
  assert.equal(r.anim, 'Idle', 'animations unticked: left alone');
});
test('play: a 3D model’s clips by name; one with no run of its own goes back to walking by itself', () => {
  const model = (anims: string[]): Sprite => ({ shape: 'model', color: '#fff', w: 36, h: 36, model: { name: 'Fox', anims, elevation: 0, yaw: 0, zoom: 1, light: 1, detail: 'auto' } as any });
  const g = new Game(); flat(g);
  const p = standing(g, heroNode({}, {}, [], model(['Idle', 'Run', 'Jump'])));
  assert.equal(p.anim, 'Idle');
  g.joyIn.x = 1; g.frames(5); assert.equal(p.anim, 'Run');
  g.press('Space'); g.frames(3); assert.equal(p.anim, 'Jump');
  const g2 = new Game(); flat(g2);
  const q = standing(g2, heroNode({}, {}, [], model(['Dance'])));
  g2.joyIn.x = 1; g2.frames(5);
  assert.equal(q.anim, '', 'automatic: walks as it moves');
  const g3 = new Game(); flat(g3);
  const r = standing(g3, heroNode());
  g3.joyIn.x = 1; g3.press('Space'); g3.frames(30);
  assert.equal(r.anim, '', 'an emoji has none: left alone');
});
test('play: emoji, picture, sprite-sheet and 3D-model nodes run, jump and land the same', () => {
  const sprites: Sprite[] = [
    EMOJI(),
    { shape: 'image', assetId: 'a1', color: '#fff', w: 36, h: 36 },
    { shape: 'sheet', color: '#fff', w: 36, h: 36, sheet: { anims: [{ name: 'run', row: 0, frames: 4 }], fps: 10, directions: 1 } as any },
    { shape: 'model', color: '#fff', w: 36, h: 36, model: { name: 'Fox', anims: ['Run'], elevation: 0, yaw: 0, zoom: 1, light: 1, detail: 'auto' } as any },
  ];
  const paths = sprites.map((sprite) => {
    const g = new Game(); flat(g);
    const p = g.make(heroNode({}, {}, [], sprite), 100, 300);
    const at: number[] = [];
    g.frames(40, () => at.push(p.x, p.y));
    g.joyIn.x = 1; g.press('Space'); g.frames(60, () => at.push(p.x, p.y));
    return at;
  });
  for (let i = 1; i < paths.length; i++) assert.deepEqual(paths[i], paths[0], sprites[i].shape);
});

// ============================================================
// Walls, corners, never stuck
// ============================================================
test('play: it stops at a wall (up to its face, "against a wall"), and jumping along it slides down it -- it never sticks', () => {
  const g = new Game();
  level(g, [...Array.from({ length: 12 }, () => '..........#.........'), '#'.repeat(20)]); // (a wall from x 400 to 440)
  const p = standing(g, heroNode(), 300);
  g.joyIn.x = 1; g.frames(40);
  near(p.x + p.w, 400, 'up to the wall');
  assert.ok(p.onWall); assert.equal(p.hspeed, 0);
  g.press('Space'); g.frame(); g.letGo('Space');
  const landed = g.until(() => p.onGround, 120);
  assert.ok(landed > 10, 'it went up and came down');
  near(bottom(p), FLOOR, 'back on the floor, still pushing into the wall');
  g.joyIn.x = -1; g.frames(20);
  assert.ok(p.x < 300, 'and runs away from it');
});
test('play: under a ceiling, its head stops at it ("under a ceiling") and it comes down again', () => {
  const g = new Game();
  level(g, [...Array.from({ length: 9 }, () => '.'.repeat(20)), '#'.repeat(20), '.'.repeat(20), '.'.repeat(20), '#'.repeat(20)]); // (a ceiling at 400, the floor at 480)
  const p = standing(g, heroNode(), 100);
  let bumped = false;
  g.press('Space');
  g.frames(40, () => { assert.ok(p.y >= 400, `its head in the ceiling (${p.y})`); if (p.onCeiling) bumped = true; });
  assert.ok(bumped);
  near(bottom(p), FLOOR, 'down again');
});
test('play: a head that only just clips a ceiling’s corner slips past it', () => {
  const g = new Game();
  // (a ceiling from x 0 to 200 at y 360..400; the hero 3 px under its corner)
  level(g, [...Array.from({ length: 9 }, () => '.'.repeat(20)), '#####...............', '.'.repeat(20), '.'.repeat(20), '#'.repeat(20)]);
  const p = standing(g, heroNode({ jump: 160 }), 197);
  g.press('Space'); g.frames(15);
  assert.ok(p.y < 360, `it rose past the ceiling’s corner (its top at ${p.y})`);
  assert.ok(!inTile(g, p));
  assert.ok(p.x >= 200, 'slid off the corner');
});
test('play: falling past a ledge’s corner -- 1 px over it, it lands on it; half a px clear, it falls past -- never stuck', () => {
  // (a ledge from x 400 to 480, its top at y 240; the hero 36 px wide)
  for (const [x, lands] of [[400 - 36 + 1, true], [400 - 36 - 0.5, false], [480 - 1, true], [480.5, false]] as const) {
    const g = new Game();
    level(g, [...Array.from({ length: 6 }, () => '.'.repeat(20)), '..........##........', ...Array.from({ length: 5 }, () => '.'.repeat(20)), '#'.repeat(20)]);
    const p = g.make(heroNode(), x, 100);
    g.until(() => p.onGround, 200);
    near(bottom(p), lands ? 240 : FLOOR, `from x ${x}`);
    assert.ok(!inTile(g, p));
    g.joyIn.x = x < 440 ? -1 : 1; g.frames(20);
    assert.ok(Math.abs(p.x - x) > 40, `from x ${x}: it runs on`);
  }
});
test('play: thrown at a block’s corners from every side and speed, it never ends up in it, and always runs away after', () => {
  let tries = 0;
  for (const dx of [-12, -7, -3, 0, 3, 7, 12]) for (const dy of [-16, -9, -4, 0, 4, 9, 16]) for (const ox of [-30, -2, 0, 2, 38, 42]) {
    const g = new Game(); g.width = 1600;
    level(g, [...Array.from({ length: 6 }, () => '.'.repeat(40)), '..........###...........................', '..........###...........................', ...Array.from({ length: 4 }, () => '.'.repeat(40)), '#'.repeat(40)]); // (a block 400..520, 240..320)
    const p = g.make(heroNode({ fall: 20 }), 400 + ox, dy > 0 ? 160 : 330);
    p.hspeed = dx; p.vspeed = dy;
    for (let i = 0; i < 90; i++) { g.frame(); assert.ok(!inTile(g, p), `dx ${dx} dy ${dy} ox ${ox}, frame ${i}: in the block`); }
    const x = p.x;
    g.joyIn.x = p.cx < 460 ? -1 : 1; g.frames(30);
    assert.ok(Math.abs(p.x - x) > 40, `dx ${dx} dy ${dy} ox ${ox}: stuck (it ran ${p.x - x})`);
    tries++;
  }
  assert.equal(tries, 294);
});
test('play: made in the floor (or a tile put on it), it’s out of it at once, up first', () => {
  const g = new Game(); flat(g);
  const p = g.make(heroNode(), 100, FLOOR - 26); // (10 px into the floor)
  g.frame();
  near(bottom(p), FLOOR, 'on it');
  assert.ok(p.onGround);
  const s = 40;
  g.layer!.cells[`${Math.floor(p.cx / s)},${Math.floor(p.cy / s)}`] = 't-solid';
  g.frame();
  assert.ok(!inTile(g, p), 'out of the tile put on it');
  g.joyIn.x = 1; g.frames(20);
  assert.ok(p.x > 120, 'and runs on');
});
test('play: made deep in solid tiles with no way out near, it isn’t held there: it falls out of them', () => {
  const g = new Game();
  // (a block of tiles 14 high, 560 px, floating; the hero in the middle of it)
  level(g, [...Array.from({ length: 14 }, () => '..########..........'), ...Array.from({ length: 10 }, () => '.'.repeat(20)), '#'.repeat(20)]);
  const p = g.make(heroNode(), 150, 260);
  assert.ok(inTile(g, p));
  g.until(() => !inTile(g, p), 300);
  g.until(() => p.onGround, 300);
  near(bottom(p), 960, 'down on the floor under the block');
});
test('play: a gap its own size: it drops into a hole a tile wide, and walks through a tunnel a tile high', () => {
  const g = new Game();
  level(g, [...Array.from({ length: 12 }, () => '.'.repeat(20)), '#####.##############', '#'.repeat(20)]); // (a hole 200..240)
  const p = standing(g, heroNode({ speed: 1, accel: 0, decel: 0 }), 100);
  g.joyIn.x = 1; g.until(() => p.y > FLOOR - 36 + 1, 300);
  g.frames(60);
  near(bottom(p), FLOOR + 40, 'down the hole');
  const g2 = new Game();
  level(g2, [...Array.from({ length: 10 }, () => '.'.repeat(20)), '.....#####..........', '.'.repeat(20), '#'.repeat(20)]); // (a roof from x 200 to 400, 400..440: a tunnel 40 high)
  const q = g2.make(heroNode(), 100, FLOOR - 36);
  g2.joyIn.x = 1; g2.frames(120);
  assert.ok(q.x > 400, `through the tunnel (${q.x})`);
});
test('play: it can’t run off the room’s left and right edges -- unless that’s unticked', () => {
  const g = new Game(); flat(g); g.width = 600;
  const p = standing(g, heroNode(), 20);
  g.joyIn.x = -1; g.frames(30);
  assert.equal(p.x, 0); assert.ok(p.onWall);
  g.joyIn.x = 1; g.frames(200);
  assert.equal(p.x + p.w, 600);
  const g2 = new Game(); flat(g2);
  const q = standing(g2, heroNode({ edges: false }), 20);
  g2.joyIn.x = -1; g2.frames(30);
  assert.ok(q.x < -50);
});

// ============================================================
// 🧱 Platforms
// ============================================================
test('play: a 🧱 Platform puts its node’s name on the game’s list once; a child node of one is a platform too', () => {
  const g = new Game();
  const lift = platNode('Lift');
  g.make(lift, 0, 300); g.make(lift, 200, 300);
  assert.deepEqual(g.vars._platforms, ['Lift']);
  assert.deepEqual(g.make(lift, 0, 0).vars._platform, { kind: 'solid', drop: false, homeX: null, homeY: null, t: 0 });
  const mini = node('MiniLift', [], { parent: lift.id }, { shape: 'rect', color: '#888', w: 80, h: 20 });
  const m = g.make(mini, 400, 300, lift);
  assert.deepEqual(g.vars._platforms, ['Lift', 'MiniLift']);
  const p = g.make(heroNode(), 420, 100);
  g.until(() => p.onGround);
  near(bottom(p), m.y, 'stands on the child');
});
test('play: a solid platform: it lands on it, can’t run into its side, and bumps its head on its underside', () => {
  const g = new Game(); flat(g);
  g.make(platNode('Block', {}, 120, 20), 300, 300);
  const p = g.make(heroNode(), 330, 100);
  g.until(() => p.onGround);
  near(bottom(p), 300, 'on it');
  assert.ok(g.sent.includes('Block:stood on'));
  const g1 = new Game(); flat(g1);
  const crate = g1.make(platNode('Crate', {}, 40, 40), 600, FLOOR - 40);
  const q = standing(g1, heroNode(), 500);
  g1.joyIn.x = 1; g1.frames(40);
  near(q.x + q.w, crate.x, 'up to its side');
  assert.ok(q.onWall && q.onGround);
  const g2 = new Game(); flat(g2);
  g2.make(platNode('Block', {}, 200, 20), 0, 380);
  const r = standing(g2, heroNode(), 60);
  g2.press('Space');
  let bumped = false;
  g2.frames(40, () => { assert.ok(r.y >= 400, `in the platform (${r.y})`); bumped ||= r.onCeiling; });
  assert.ok(bumped);
  near(bottom(r), FLOOR, 'down again');
});
test('play: a jump-through platform: it jumps up through it from below and lands on top', () => {
  const g = new Game(); flat(g);
  const cloud = g.make(platNode('Cloud', { kind: 'through' }, 200, 12), 0, 380);
  const p = standing(g, heroNode(), 60);
  g.press('Space');
  g.until(() => p.onGround && bottom(p) < FLOOR - 10, 200);
  near(bottom(p), cloud.y, 'on top of it');
  assert.deepEqual(g.sent, ['Hero:jumped', 'Hero:landed', 'Cloud:stood on']);
  g.letGo('Space');
  g.joyIn.x = 1; g.frames(10);
  near(bottom(p), cloud.y, 'runs along it');
  assert.ok(p.onGround);
});
test('play: ⬇ down + jump drops through a jump-through platform that lets it ("fell off", not "jumped"); one that doesn’t: a jump', () => {
  for (const drop of [true, false]) {
    const g = new Game(); flat(g);
    const cloud = g.make(platNode('Cloud', { kind: 'through', drop }, 200, 12), 0, 380);
    const p = g.make(heroNode(), 60, 300);
    g.until(() => p.onGround);
    g.sent.length = 0;
    g.joyIn.y = 1; g.press('Space'); g.frame(); g.letGo('Space');
    if (drop) {
      g.until(() => p.onGround, 120);
      near(bottom(p), FLOOR, 'dropped down to the floor');
      assert.deepEqual(g.sent, ['Hero:fell off', 'Hero:landed']);
    } else {
      assert.deepEqual(g.sent, ['Hero:jumped']);
      g.joyIn.y = 0;
      g.until(() => p.onGround, 120);
      near(bottom(p), cloud.y, 'back on it');
    }
  }
  // (down + jump on solid ground: a jump)
  const g = new Game(); flat(g);
  standing(g); g.joyIn.y = 1; g.press('Space'); g.frame();
  assert.deepEqual(g.sent, ['Hero:jumped']);
});
test('play: "stood on" -- sent to the platform it comes to stand on (from another one too), its "other" the character', () => {
  const g = new Game();
  const a = platNode('A', {}, 100, 20), b = platNode('B', {}, 100, 20);
  for (const o of [a, b]) { const use = usesOf(o)[0]; addOptional(o, use, 'stoodOn'); o.events[0].actions.push({ block: 'code', args: { code: 'game.vars.by = other.name;' } }); }
  g.make(a, 0, 400); g.make(b, 100, 400);
  const p = g.make(heroNode(), 20, 300);
  g.until(() => p.onGround);
  assert.equal(g.vars.by, 'Hero');
  g.joyIn.x = 1; g.frames(40);
  assert.deepEqual(g.sent.filter((m) => m.endsWith('stood on')), ['A:stood on', 'B:stood on']);
});

// ---- moving platforms
/** A character dropped onto a platform: how far it ever was from riding it exactly, over `n` frames. */
function ride(make: (g: Game) => Inst, n = 400, heroFirst = false, settings: Settings = {}) {
  const g = new Game();
  let p: Inst, l: Inst;
  if (heroFirst) { p = g.make(heroNode(settings), 0, 0); l = make(g); p.x = l.x + 20; p.y = l.y - 100; }
  else { l = make(g); p = g.make(heroNode(settings), l.x + 20, l.y - 100); }
  g.until(() => p.onGround, 200);
  const dx = p.x - l.x;
  let worst = 0, off = 0;
  g.frames(n, () => {
    worst = Math.max(worst, Math.abs(p.x - l.x - dx), Math.abs(bottom(p) - l.y));
    if (!p.onGround) off++;
  });
  return { worst, off, moved: Math.abs(l.x - l.xprevious) + Math.abs(l.y - l.yprevious), g, p, l };
}
for (const heroFirst of [false, true]) {
  const order = heroFirst ? ' (the character made first)' : '';
  test(`play: a platform moving ↔ by itself carries what stands on it${order}`, () => {
    const r = ride((g) => g.make(platNode('Lift', { moves: 'x', dist: 200, secs: 1.5 }), 300, 500), 400, heroFirst);
    assert.ok(r.worst < 0.01 && r.off === 0, `worst ${r.worst}, off ${r.off}`);
  });
  test(`play: platforms moving ↕ (eased and steady, solid and jump-through, slow and faster than it falls) carry it -- never through, never floating${order}`, () => {
    for (const [kind, smooth, dist, secs] of [['solid', true, 160, 2], ['through', true, 160, 2], ['solid', false, 160, 2], ['through', false, -200, 1], ['solid', true, 300, 0.5], ['through', true, 300, 0.5]] as const) {
      const r = ride((g) => g.make(platNode('Lift', { kind, moves: 'y', smooth, dist, secs }), 300, 600), 400, heroFirst);
      assert.ok(r.worst < 0.01 && r.off === 0, `${kind} ${smooth ? 'eased' : 'steady'} ${dist} px in ${secs} s: worst ${r.worst}, off ${r.off}`);
    }
  });
  test(`play: a platform moved along a path, by a glide, or by its own speed carries it too${order}`, () => {
    const path = ride((g) => { g.paths.Track = { name: 'Track', points: [{ x: 300, y: 500 }, { x: 600, y: 350 }, { x: 900, y: 500 }] }; return g.make(platNode('Lift', { moves: 'path', path: 'Track', pathSpeed: 3 }), 0, 0); }, 400, heroFirst);
    assert.ok(path.worst < 0.01 && path.off === 0, `path: worst ${path.worst}, off ${path.off}`);
    assert.ok(path.l.path, 'it follows the path');
    const glide = ride((g) => { const l = g.make(platNode('Lift'), 300, 500); l.glideTo({ x: 700, y: 300 }, 4, 'smooth'); return l; }, 200, heroFirst);
    assert.ok(glide.worst < 0.01 && glide.off === 0, `glide: worst ${glide.worst}, off ${glide.off}`);
    const speed = ride((g) => { const l = g.make(platNode('Lift'), 1000, 500); l.hspeed = -2.5; l.vspeed = 1.5; return l; }, 150, heroFirst);
    assert.ok(speed.worst < 0.01 && speed.off === 0, `its own speed: worst ${speed.worst}, off ${speed.off}`);
  });
}
test('play: what rides on it (a hat, a feather on the hat) stays exactly on it -- landing, standing, riding a lift, jumping', () => {
  const g = new Game(); flat(g);
  const l = g.make(platNode('Lift', { moves: 'y', dist: 200, secs: 1 }), 300, 400);
  const p = g.make(heroNode(), 320, 100);
  const hat = g.make(node('Hat', [], {}, EMOJI(20)), 0, 0), feather = g.make(node('Feather', [], {}, EMOJI(8)), 0, 0);
  hat.attachedTo = p; hat.rideOff = { x: 8, y: -14 };
  feather.attachedTo = hat; feather.rideOff = { x: 12, y: -6 };
  const check = (what: string) => {
    near(hat.x - p.x, 8, `${what}: the hat across`, 1e-9); near(hat.y - p.y, -14, `${what}: the hat up`, 1e-9);
    near(feather.x - hat.x, 12, `${what}: the feather across`, 1e-9); near(feather.y - hat.y, -6, `${what}: the feather up`, 1e-9);
  };
  g.frames(200, () => check('landing and riding'));
  assert.ok(p.onGround && Math.abs(bottom(p) - l.y) < 0.01, 'it rode the lift');
  g.joyIn.x = -1; g.press('Space'); g.frames(120, () => check('running and jumping off'));
  assert.ok(p.onGround && Math.abs(bottom(p) - FLOOR) < 0.01, 'down on the floor');
  g.frames(30, () => check('standing'));
});
test('play: riding a platform it still runs and jumps -- and lands back on it', () => {
  const r = ride((g) => g.make(platNode('Lift', { moves: 'x', dist: 300, secs: 3 }), 300, 500), 30);
  const { g, p, l } = r;
  g.joyIn.x = 1; g.frames(10); g.joyIn.x = 0; g.frames(10);
  assert.ok(p.onGround && Math.abs(bottom(p) - l.y) < 0.01, 'ran along it');
  g.press('Space'); g.frame(); g.letGo('Space');
  assert.ok(!p.onGround);
  g.until(() => p.onGround, 200);
  near(bottom(p), l.y, 'back on it');
});
test('play: a solid platform moving into it pushes it along -- never into it, never stuck', () => {
  const g = new Game(); flat(g);
  const pusher = g.make(platNode('Pusher', { moves: 'x', dist: -400, secs: 2, smooth: false }, 80, 40), 600, FLOOR - 40);
  const p = standing(g, heroNode(), 400);
  g.frames(200, () => {
    assert.ok(p.x + p.w <= pusher.x + 0.01 || p.x >= pusher.x + pusher.w - 0.01, `in the pusher (${p.x}, the pusher ${pusher.x})`);
    assert.ok(!inTile(g, p));
  });
  assert.ok(p.x < 250, `pushed along (${p.x})`);
  g.joyIn.x = 1; g.frames(30);
  assert.ok(p.onGround);
});
test('play: a platform that goes away from under it: "fell off", and it falls', () => {
  const g = new Game(); flat(g);
  const l = g.make(platNode('Lift'), 300, 300);
  const p = g.make(heroNode(), 320, 200);
  g.until(() => p.onGround);
  g.sent.length = 0;
  l.alive = false;
  g.frame();
  assert.deepEqual(g.sent, ['Hero:fell off']);
  g.until(() => p.onGround);
  near(bottom(p), FLOOR, 'down on the floor');
});
test('play: a 🧱 Platform moving by itself: there and back, eased or steady, right / up first or the other way', () => {
  const at = (settings: Settings, seconds: number) => {
    const g = new Game();
    const l = g.make(platNode('Lift', settings), 500, 500);
    g.frames(Math.round(seconds * 60));
    return [l.x - 500, l.y - 500];
  };
  near(at({ moves: 'x' }, 1)[0], 80, 'eased: half-way at half the time', 0.5);
  near(at({ moves: 'x' }, 0.5)[0], 160 * (1 - Math.cos(Math.PI / 4)) / 2, 'eased: slow at first (a seventh of the way at a quarter of the time)', 0.5);
  near(at({ moves: 'x' }, 2)[0], 160, 'there at 2 s', 0.5);
  near(at({ moves: 'x' }, 4)[0], 0, 'back at 4 s', 0.5);
  near(at({ moves: 'x', smooth: false }, 0.5)[0], 40, 'steady: a quarter of the way at a quarter of the time', 0.5);
  near(at({ moves: 'y' }, 2)[1], -160, '↕: up first', 0.5);
  near(at({ moves: 'x', dist: -100 }, 2)[0], -100, 'a minus: left first', 0.5);
  near(at({ moves: 'y', dist: -100, secs: 1 }, 1)[1], 100, 'a minus: down first', 0.5);
  near(at({ moves: 'none' }, 2)[0], 0, 'not by itself: it stays');
  const g = new Game();
  g.make(platNode('Lift', { moves: 'path', path: 'Nowhere' }), 0, 0);
  assert.deepEqual(g.warnings, ['No path called "Nowhere"'], 'a path that isn’t there: the game says so');
});

for (const order of [['platform', 'gridSnap'], ['gridSnap', 'platform']]) {
  test(`play: a moving 🧱 Platform with 🧲 Grid snapping (${order.join(' + ')}): it goes there and back from its cell`, () => {
    const g = new Game();
    const obj = node('Lift', [], {}, { shape: 'rect', color: '#888', w: 120, h: 20 });
    for (const id of order) withUse(obj, id, id === 'platform' ? { moves: 'x' } : {});
    const l = g.make(obj, 103, 77); // (its middle over the cell 160..200, 80..120: snapped to 120, 90)
    near(l.x, 120, 'snapped as it’s made');
    g.frames(120);
    near(l.x, 280, 'there, 160 px from its cell, at 2 s', 0.5);
    g.frames(120);
    near(l.x, 120, 'back on its cell at 4 s', 0.5);
  });
}
test('play: a moving 🧱 Platform with ✋ Draggable: held, it stays still; let go, it goes on from there (and carries what stands on it)', () => {
  const g = new Game();
  const obj = node('Lift', [], {}, { shape: 'rect', color: '#888', w: 120, h: 20 });
  withUse(obj, 'platform', { moves: 'x' }); withUse(obj, 'draggable', { lift: false, solid: false });
  const l = g.make(obj, 300, 500);
  const p = g.make(heroNode(), 320, 400);
  g.frames(60); // (1 s: half-way, 80 px along)
  near(l.x, 380, 'half-way', 0.5);
  assert.ok(p.onGround && Math.abs(bottom(p) - l.y) < 0.01, 'the hero on it');
  const rel = p.x - l.x;
  g.dragFromTo(l, l.cx, l.cy, l.cx + 200, l.cy - 100);
  const x = l.x, y = l.y;
  near(x, 580, 'put down 200 px further on (it moved on a little as the finger took it)', 3);
  g.frame();
  near(l.x, x, 'it goes on from where it was put down (a frame’s move, no jump back)', 3);
  near(l.y, y, 'at the height it was put down', 0.01);
  const home = l.vars._platform.homeX;
  near(home, x - 80, 'it goes from about 80 px back from there now', 5);
  let far = l.x;
  g.frames(150, () => { assert.ok(Math.abs(l.x - l.xprevious) <= 2.2, `a jump (${l.x - l.xprevious})`); far = Math.max(far, l.x); });
  near(far, home + 160, 'on to its far end, 160 px from there', 0.5);
  near(p.x - l.x, rel, 'the hero rode it all the way', 0.01);
});

// ============================================================
// Your own blocks with it
// ============================================================
test('play: your blocks read and change its speed -- a stomp’s bounce sends it up', () => {
  const g = new Game(); flat(g);
  const hero = heroNode({}, {}, [{ type: 'collision', param: 'Snail', actions: [{ block: 'code', args: { code: 'if (self.vspeed > 0) { self.vspeed = -8; game.vars.stomped = true; }' } }] }]);
  g.make(node('Snail', [], {}, EMOJI(32)), 100, FLOOR - 32);
  const p = g.make(hero, 100, 200);
  g.until(() => g.vars.stomped === true, 120);
  const y = p.y;
  g.frames(3);
  assert.ok(p.y < y - 10, `it bounced up (${y} → ${p.y})`);
  assert.ok(!g.sent.includes('Hero:fell off'), 'a bounce isn’t "fell off"');
});
test('play: your own ⬆ Jump block (if standing on a solid tile) works with it (it says when it stands)', () => {
  const g = new Game(); flat(g);
  const hero = heroNode({ keys: false, tap: false, action: '' }, {}, [{ type: 'actionPress', param: 'Jump', actions: [{ block: 'jump2d', args: { power: 11 } }] }]);
  const p = standing(g, hero);
  g.actionTapIn.add('Jump'); g.frame();
  assert.ok(p.vspeed < 0 && p.y < FLOOR - 36 - 5, 'it jumped');
  g.actionTapIn.add('Jump'); g.frame();
  g.until(() => p.onGround);
  assert.ok(p.onGround);
});
test('play: moved by its blocks -- its speed across is theirs (no slowing down), walls stop it, it falls, lands and rides', () => {
  const g = new Game();
  level(g, [...Array.from({ length: 12 }, () => '#.................#.'), '#'.repeat(20)]); // (walls at x 0..40 and 720..760)
  const snail = heroNode({ player: false }, {}, [
    { type: 'create', actions: [{ block: 'code', args: { code: 'self.hspeed = -2;' } }] },
    { type: 'step', actions: [{ block: 'code', args: { code: 'if (self.onWall) self.hspeed = self.x < 300 ? 2 : -2;' } }] },
  ]);
  const p = g.make(snail, 400, 300);
  g.until(() => p.onGround);
  g.joyIn.x = 1; g.press('Space');
  g.frames(10);
  assert.equal(p.hspeed, -2, 'the joystick and keys don’t move it');
  g.until(() => p.onWall, 300);
  near(p.x, 40, 'stopped at the wall');
  g.frames(30);
  assert.ok(p.x > 60 && p.hspeed === 2, 'its blocks turned it round');
});
test('play: while ✋ dragged it’s left alone; let go, it falls and lands', () => {
  const g = new Game(); flat(g);
  const p = standing(g);
  p.dragging = true;
  g.frames(20, () => { p.x = 300; p.y = 100; p.hspeed = 0; p.vspeed = 0; });
  assert.equal(p.y, 100);
  p.dragging = false;
  g.until(() => p.onGround);
  near(bottom(p), FLOOR, 'landed'); near(p.x, 300, 'where it was let go');
});
for (const order of [['platformer', 'draggable'], ['draggable', 'platformer']]) {
  test(`play: with ✋ Draggable on it too (${order.join(' + ')}): held, it follows the finger and doesn’t fall; let go in the air, it falls and lands`, () => {
    const g = new Game(); flat(g);
    const obj = node('Hero');
    for (const id of order) withUse(obj, id, id === 'draggable' ? { lift: false } : {});
    const p = standing(g, obj, 100);
    g.dragFromTo(p, p.cx, p.cy, 318, 120); // (held by its middle)
    near(p.cx, 318, 'its middle where it was let go');
    near(p.cy, 120, 'up in the air (a frame or two of falling since)', 3);
    assert.ok(p.vspeed < 2, `no speed built up while it was held (${p.vspeed})`);
    g.until(() => p.onGround);
    near(bottom(p), FLOOR, 'it fell and landed'); near(p.cx, 318, 'straight down');
    // (let go: "dropped" and "fell off" in the same frame, in the order the two behaviours were added)
    assert.deepEqual(g.sent[0], 'Hero:picked up');
    assert.deepEqual(g.sent.slice(1, 3).sort(), ['Hero:dropped', 'Hero:fell off']);
    assert.deepEqual(g.sent.slice(3), ['Hero:landed']);
  });
}
test('play: in a 3D room it leaves the copy alone (no gravity, no run, no jump)', () => {
  const g = new Game(); g.is3d = true; flat(g);
  const p = g.make(heroNode(), 100, 100);
  g.joyIn.x = 1; g.press('Space'); g.frames(20);
  assert.equal(p.gravity, 0); assert.equal(p.x, 100); assert.equal(p.y, 100);
  assert.deepEqual(g.sent, []);
});
test('play: dropped through a jump-through platform, a quick jump lands back on it', () => {
  const g = new Game(); flat(g);
  const cloud = g.make(platNode('Cloud', { kind: 'through' }, 200, 12), 0, 380);
  const p = g.make(heroNode(), 60, 300);
  g.until(() => p.onGround);
  g.joyIn.y = 1; g.press('Space'); g.frame(); g.letGo('Space'); g.joyIn.y = 0;
  g.frames(2);
  g.press('Space'); g.frame();
  assert.ok(g.sent.includes('Hero:jumped'), 'coyote time: a jump just after the drop');
  g.until(() => p.onGround, 120);
  near(bottom(p), cloud.y, 'back on top of it');
});
test('play: its node also "Stops at solid tiles": it lands, stops at walls and jumps the same', () => {
  const trace = (solidTiles: boolean) => {
    const g = new Game();
    level(g, [...Array.from({ length: 12 }, () => '..........#.........'), '#'.repeat(20)]);
    const p = g.make(heroNode({}, solidTiles ? { solidTiles: true } : {}), 100, 200);
    const at: number[] = [];
    g.frames(40, () => at.push(+p.x.toFixed(6), +p.y.toFixed(6)));
    g.joyIn.x = 1; g.press('Space'); g.frames(120, () => at.push(+p.x.toFixed(6), +p.y.toFixed(6)));
    return { at, sent: g.sent };
  };
  const a = trace(false), b = trace(true);
  assert.deepEqual(b.sent, a.sent);
  assert.deepEqual(b.at, a.at);
});
test('play: a hero exactly a cell tall walks under a platform with one cell of room under it (it stood 0.001 in it, a wall)', () => {
  for (const solidTiles of [false, true]) {
    const g = new Game();
    // (the floor on row 12; a platform on row 10, x 240 to 360: one 40 px row between them)
    level(g, [...Array.from({ length: 10 }, () => '....................'), '......###...........', '....................', '#'.repeat(20)]);
    const p = g.make(heroNode({}, solidTiles ? { solidTiles: true } : {}, [], { shape: 'rect', color: '#4a4', w: 40, h: 40 }), 80, 440);
    g.frames(20);
    near(p.y, 440, 'standing on the floor, exactly');
    g.joyIn.x = 1; g.frames(120);
    assert.ok(p.x > 400, `walked under it and on (${p.x.toFixed(1)}${solidTiles ? ', Stops at solid tiles too' : ''})`);
    assert.ok(!inTile(g, p), 'never in a tile');
  }
});
test('play: made during a frame by another copy (after the game moved everything), it starts moving the next frame', () => {
  const g = new Game();
  level(g, [...Array.from({ length: 12 }, () => '#...................'), '#'.repeat(20)]); // (a wall from x 0 to 40)
  (g as any).heroDef = heroNode({ player: false });
  g.make(node('Spawner', [{ type: 'step', actions: [{ block: 'code', args: { code: 'if (!game.vars.made) { game.vars.made = true; game.make(game.heroDef, 40.5, 300).hspeed = 5; }' } }] }]), 0, 0);
  g.frame();
  const p = g.instances.find((i) => i.name === 'Hero')!;
  near(p.x, 40.5, 'where it was made, right by the wall');
  g.frame();
  near(p.x, 45.5, 'then by its speed');
});

// ------------------------------------------------------------
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🦘 platformer & 🧱 platform: all ${passed} tests passed`);
