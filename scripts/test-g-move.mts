// scripts/test-g-move.mts
// ------------------------------------------------------------
// 🏃 Tests for stage G's moving behaviours -- 🏃 Top-down movement and 🚗 Vehicle steering -- without a browser:
//   npx tsx scripts/test-g-move.mts
//
//  1. COMPILE: each behaviour, at its defaults and at edge settings (every choice, every tick box both ways, numbers
//     at their ends, below and above them, blank and not a number, node names with quotes; the choices crossed with
//     each other and with the walls), makes events whose code compiles the way runtime.ts compile() compiles it (the
//     same wrapper, new Function('self', 'game', 'other', body)) -- and so does every event it offers to add. No
//     `var`, no `return` at the top of a block; the on-screen joystick is found by the runtime's own scan.
//  2. TURN INTO EVENTS: the events put in the node are the ones the game ran, in the behaviour's group, ahead of the
//     node's own; the behaviour is gone; one that was off gives events that are off -- and the game plays the same.
//  3. PLAY: the code is run on the runtime's own copies (runtime.ts GameInstance: its stickMove, turnToward,
//     playAnim, keepInside…) and its own collision masks (collision.ts), in a small stand-in for the game that runs a
//     frame in runtime.ts update()'s order: a copy's events in its list's order, then its speed moves it ("Stops at
//     solid tiles" by tiles.ts moveAgainstTiles), then "Every frame, last" for all.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { EVENT_MAP, eventToCode, liveActions } from '../src/blocks.ts';
import type { EventDef, ObjectDef, Sprite } from '../src/types.ts';
import {
  BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, addOptional, behaviourEvents, eventsOf, hasOptional, optionalOf, setSetting,
  settingsOf, shownSettings, summaryOf, turnIntoEvents, usesOf, warnOf, type BehaviourUse, type Settings,
} from '../src/behaviours/index.ts';
import { topDown } from '../src/behaviours/topDown.ts';
import { vehicle } from '../src/behaviours/vehicle.ts';
import { GameInstance, Game as RealGame, keyCode } from '../src/runtime.ts';
import { Masks } from '../src/collision.ts';
import { moveAgainstTiles, tileDefs } from '../src/tiles.ts';

// (the masks make a canvas as they're made -- for precise masks only: these tests use boxes)
(globalThis as any).document ??= { createElement: () => ({ getContext: () => null }) };

// 🧲 The registry, as the lead puts them in (INTEGRATION.md): the framework's functions then know them.
for (const d of [topDown, vehicle]) if (!BEHAVIOUR_MAP[d.id]) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }
const MINE = [topDown, vehicle];

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message.split('\n').join('\n   ')}`); }
}

// ------------------------------------------------------------
// The runtime's wrapper round an event's code (runtime.ts compile())
// ------------------------------------------------------------
type Fn = (self: unknown, game: unknown, other: unknown) => void;
function compileEvent(def: EventDef): Fn {
  const body = `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
  return new Function('self', 'game', 'other', body) as Fn;
}
/** The runtime's scan for a node that uses the left / the right joystick (runtime.ts constructor, usesSide). */
const usesLeft = (c: string) => /game\.joy\b(?!2)|walkJoystick|stick\(\s*\)|stick\(\s*['"]left/.test(c);
const usesRight = (c: string) => /game\.joy2|stick\(\s*['"]right/.test(c);

const emoji = (w = 40, h = 40, facing?: number): Sprite => ({ shape: 'emoji', emoji: '🐞', color: '#fff', w, h, ...(facing !== undefined ? { facing } : {}) });
const node = (name: string, events: EventDef[] = [], extra: Partial<ObjectDef> = {}): ObjectDef =>
  ({ id: 'o-' + name, name, sprite: emoji(), events, ...extra });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

// ------------------------------------------------------------
// 1. COMPILE
// ------------------------------------------------------------
/** Settings to try: its defaults, each setting at each of its edge values on its own, and its choices crossed. */
function settingsToTry(id: string): Settings[] {
  const def = BEHAVIOUR_MAP[id];
  const out: Settings[] = [{}];
  for (const s of def.settings) {
    const vals: Settings[string][] =
      s.kind === 'bool' ? [true, false]
        : s.kind === 'choice' ? [...(s.options ?? []).map(([v]) => v), 'nonsense']
          : s.kind === 'number' ? ['', 0, -5, 0.05, 3.25, 99999, s.min ?? 1, s.max ?? 100, 'abc', '1e400']
            : s.kind === 'object' ? ['', 'Rock', 'Rock, Tower', 'Bob\'s "Hut"', ' , Rock ,, ', 'a\\b']
              : ['', 'x'];
    for (const v of vals) out.push({ [s.key]: v });
  }
  // every choice crossed with every other, with walls and without, everything on and everything off
  const choices = def.settings.filter((s) => s.kind === 'choice');
  let crossed: Settings[] = [{}];
  for (const c of choices) crossed = crossed.flatMap((x) => (c.options ?? []).map(([v]) => ({ ...x, [c.key]: v })));
  const bools = def.settings.filter((s) => s.kind === 'bool').map((s) => s.key);
  for (const x of crossed) {
    for (const on of [true, false]) {
      const b = Object.fromEntries(bools.map((k) => [k, on]));
      out.push({ ...x, ...b }, { ...x, ...b, walls: 'Rock, Tower' });
    }
    out.push({ ...x, walls: 'Rock', solid: false, inside: false }, { ...x, solid: false, inside: true });
    // numbers at their ends, together
    const lo: Settings = { ...x }, hi: Settings = { ...x };
    for (const s of def.settings) if (s.kind === 'number') { lo[s.key] = s.min ?? 0; hi[s.key] = s.max ?? 100; }
    out.push(lo, hi);
  }
  return out;
}

for (const def of MINE) {
  for (const s of settingsToTry(def.id)) for (const playable of [false, true]) {
    test(`compile: ${def.id} ${JSON.stringify(s)}${playable ? ' (playable)' : ''}`, () => {
      const obj = node('Piece', [], playable ? { playable: true } : {});
      const use = withUse(obj, def.id, s);
      const evs = eventsOf(use, obj);
      assert.ok(evs.length > 0, 'it makes events');
      assert.equal(evs.some((e) => e.type === 'lostControl'), playable, 'a 🎮 playable node gets "When the player stops controlling me"');
      assert.equal(evs.some((e) => e.type === 'stepEnd'), settingsOf(use).inside === true, '"Every frame, last" only when it\'s kept inside');
      for (const ev of evs) {
        assert.equal(ev.group, def.name, 'each event is in the behaviour’s group');
        assert.ok(EVENT_MAP[ev.type], `${ev.type}: an event type that exists`);
        try { compileEvent(ev); } catch (err) { throw new Error(`${ev.type}: ${(err as Error).message}\n${eventToCode(ev)}`); }
        for (const a of ev.actions) if (a.block === 'code') {
          const c = String(a.args.code);
          assert.ok(!/\bvar\s/.test(c), `${ev.type}: no var`);
          assert.ok(!/^return\b/m.test(c), `${ev.type}: no return at the top`);
        }
      }
      // 🕹 the runtime's scan finds the left joystick (so the on-screen one shows), and not the right one
      const step = evs.find((e) => e.type === 'step')!;
      assert.ok(liveActions(step.actions).some((a) => a.block === 'code' && usesLeft(String(a.args.code))), 'the left joystick is found');
      assert.ok(!evs.some((e) => e.actions.some((a) => usesRight(String(a.args.code ?? '')))), 'no right joystick');
      for (const o of optionalOf(use)) {
        const ev = o.make(settingsOf(use), obj);
        compileEvent(ev);
        assert.ok(!hasOptional(obj, use, o.key), `${o.key}: not there before it's added`);
        assert.ok(addOptional(obj, use, o.key), `${o.key}: added`);
        assert.ok(hasOptional(obj, use, o.key), `${o.key}: there once it's added`);
        assert.equal(addOptional(obj, use, o.key), null, `${o.key}: not added twice`);
      }
      assert.equal(typeof summaryOf(use), 'string');
    });
  }
}

// ------------------------------------------------------------
// The settings, the card's words
// ------------------------------------------------------------
test('settings: every number has a default between its min and max; every choice has emoji; left at defaults, nothing is kept', () => {
  for (const def of MINE) {
    for (const s of def.settings) {
      if (s.kind === 'number') {
        assert.ok(typeof s.min === 'number' && typeof s.max === 'number', `${def.id}.${s.key}: a min and a max`);
        assert.ok((s.default as number) >= s.min! && (s.default as number) <= s.max!, `${def.id}.${s.key}: its default is between them`);
      }
      if (s.kind === 'choice') for (const [, label] of s.options ?? []) assert.ok(/\p{Extended_Pictographic}/u.test(label), `${def.id}.${s.key}: “${label}” has an emoji`);
    }
    const obj = node('Piece');
    const use = withUse(obj, def.id);
    for (const s of def.settings) setSetting(use, s.key, s.default);
    assert.deepEqual(use.settings, {}, `${def.id}: settings at their defaults are left out of the project`);
    assert.ok(def.words && def.help.length && def.what, `${def.id}: words, help and what it does`);
    assert.equal(def.group, '🏃 Moving');
  }
});
test('settings: shown only when they mean something', () => {
  const obj = node('Piece');
  const t = withUse(obj, 'topDown');
  const shown = (u: BehaviourUse) => shownSettings(u).map((s) => s.key);
  assert.ok(shown(t).includes('turn'), 'turning speed shown for 🪄 (it may turn)');
  setSetting(t, 'face', 'mirror');
  assert.ok(!shown(t).includes('turn'), 'not for 🪞');
  setSetting(t, 'face', 'none');
  assert.ok(!shown(t).includes('turn'), 'not for ⛔');
  setSetting(t, 'face', 'turn');
  assert.ok(shown(t).includes('turn'), 'shown for 🔄');
  const v = withUse(node('Car'), 'vehicle');
  assert.ok(shown(v).includes('grip'), 'grip for a car');
  setSetting(v, 'mode', 'tank');
  assert.ok(!shown(v).includes('grip'), 'not for a tank');
  setSetting(v, 'speed', 999);
  assert.equal(v.settings.speed, 30, 'kept to its biggest');
  setSetting(v, 'grip', -3);
  assert.equal(v.settings.grip, 0, 'kept to its smallest');
});
test('settings: the events it offers, as it\'s set', () => {
  const keys = (u: BehaviourUse) => optionalOf(u).map((o) => o.key);
  const t = withUse(node('Piece'), 'topDown');
  assert.deepEqual(keys(t), ['starts', 'stops', 'wall', 'moving']);
  setSetting(t, 'solid', false); setSetting(t, 'inside', false);
  assert.deepEqual(keys(t), ['starts', 'stops', 'moving'], 'nothing it can walk into: no "walks into a wall"');
  setSetting(t, 'walls', 'Rock');
  assert.ok(keys(t).includes('wall'), 'a node it can’t walk through: offered again');
  const v = withUse(node('Car'), 'vehicle');
  assert.deepEqual(keys(v), ['wall', 'drift', 'starts', 'stops']);
  setSetting(v, 'grip', 100);
  assert.ok(!keys(v).includes('drift'), 'all the grip: it never drifts');
  setSetting(v, 'grip', 50); setSetting(v, 'mode', 'tank');
  assert.ok(!keys(v).includes('drift'), 'a tank never drifts');
});
test('warn: both on one node, its own joystick blocks, its node stopping at tiles anyway; plain: nothing', () => {
  const both = node('Piece');
  const t = withUse(both, 'topDown'), v = withUse(both, 'vehicle');
  assert.match(warnOf(t, both) ?? '', /Vehicle steering/);
  assert.match(warnOf(v, both) ?? '', /Top-down movement/);
  v.off = true;
  assert.equal(warnOf(t, both), null, 'the other switched off: fine');
  const own = node('Piece', [{ type: 'step', actions: [{ block: 'joySpeed', args: { speed: 3, how: 'all' } }] }]);
  assert.match(warnOf(withUse(own, 'topDown'), own) ?? '', /moved twice/);
  const aim = node('Piece', [{ type: 'step', actions: [{ block: 'faceJoystick', args: { stick: 'right' } }, { block: 'joystick', args: { stick: 'right' } }] }]);
  assert.equal(warnOf(withUse(aim, 'vehicle'), aim), null, 'the right stick (aiming a turret) is its own');
  const tiles = node('Piece', [], { solidTiles: true });
  assert.match(warnOf(withUse(tiles, 'topDown', { solid: false }), tiles) ?? '', /stops at solid tiles itself/);
  const plain = node('Piece');
  assert.equal(warnOf(withUse(plain, 'vehicle'), plain), null);
});

// ------------------------------------------------------------
// 2. TURN INTO EVENTS
// ------------------------------------------------------------
const strip = (e: EventDef) => ({ type: e.type, param: e.param, actions: e.actions });
for (const def of MINE) {
  test(`turn into events: ${def.id} -- the same events, all in its group, ahead of the node's own`, () => {
    const own: EventDef = { type: 'step', actions: [{ block: 'addScore', args: { amount: 1 } }] };
    const obj = node('Piece', [own], { playable: true });
    withUse(obj, def.id, { walls: 'Rock', ...(def.id === 'vehicle' ? { mode: 'tank', stick: 'point' } : { ways: '8', face: 'mirror' }) });
    const ran = behaviourEvents(obj);
    const put = turnIntoEvents(obj, 0);
    assert.deepEqual(put.map(strip), ran.map(strip), 'the same events, the same order');
    assert.ok(put.every((e) => e.group === def.name), 'every one in the behaviour’s group');
    assert.equal(usesOf(obj).length, 0, 'the behaviour is gone');
    assert.equal(behaviourEvents(obj).length, 0, 'so it doesn’t run twice');
    assert.deepEqual(obj.events.slice(0, put.length), put, 'they go first');
    assert.equal(obj.events[obj.events.length - 1], own, 'the node’s own events after them');
    for (const e of put) compileEvent(e);
  });
  test(`turn into events: ${def.id} -- off stays off`, () => {
    const obj = node('Piece');
    const use = withUse(obj, def.id);
    use.off = true;
    assert.equal(behaviourEvents(obj).length, 0, 'off: no events for the game');
    assert.ok(turnIntoEvents(obj, 0).every((e) => e.off === true));
  });
}

// ------------------------------------------------------------
// 3. PLAY: the runtime's own copies in a small stand-in for the game
// ------------------------------------------------------------
/** GameMaker's words for a copy's own values, as bare names in code (runtime.ts GML_SELF). */
const GML_SELF: Record<string, string> = {
  x: 'x', y: 'y', speed: 'speed', direction: 'direction', hspeed: 'hspeed', vspeed: 'vspeed', gravity: 'gravity',
  image_angle: 'angle', image_alpha: 'alpha', visible: 'visible', image_index: 'imageIndex', image_speed: 'imageSpeed',
  xprevious: 'xprevious', yprevious: 'yprevious', id: 'tag', object_index: 'name',
};
type Inst = GameInstance;
interface Finger { inst: Inst | null; x0: number; y0: number; x: number; y: number; moved: boolean; dragging: boolean; lx: number; ly: number }

class Sim {
  width = 800; height = 600; time = 0; dt = 1 / 60;
  // (📌 pinned to the screen: as runtime.ts has it -- a node ticked gui; the screen's own frame)
  onScreen(inst: { obj?: { gui?: boolean } }) { return !!inst.obj?.gui; }
  screenW = 800; screenH = 600;
  vars: Record<string, any> = {};
  instances: Inst[] = [];
  sent: string[] = [];
  is3d = false;
  tileList = tileDefs([{ id: 'wall', name: 'Wall', color: '#333', solid: true }, { id: 'grass', name: 'Grass', color: '#3a3' }]);
  roomTiles: { size: number; cells: Record<string, string> } | undefined = { size: 40, cells: {} };
  /** ⌨ keys held (the browser's names: 'ArrowRight', 'w'…) */
  keys = new Set<string>();
  /** 🕹 a thumb on the on-screen stick (null: none -- then the keys drive it, as runtime.ts readKeys does) */
  thumb: { x: number; y: number } | null = null;
  /** 🧭 the camera: its turn ('node': turned with what it follows), and how far it's turned now */
  camera = { turn: 'north' as 'north' | 'node' };
  cam = { rot: 0 };
  /** 🧭 what up on the left stick means (its 🕹 piece's setting) */
  stickUp: 'screen' | 'room' | 'node' = 'screen';
  controlled: Inst | null = null;
  curSelf: Inst | null = null;
  masks = new Masks(new Map(), () => null, () => 0);
  private evs = new Map<Inst, { def: EventDef; fn: Fn }[]>();
  private nextId = 1;
  drag = { x: 0, y: 0, dx: 0, dy: 0, startX: 0, startY: 0, active: false, fingers: 0 };
  finger: Finger | null = null;
  private queue: { inst: Inst; type: string; finger?: Finger }[] = [];

  // ---- the parts of runtime.ts's Game the behaviours' code uses (its own functions where they're pure)
  pointDirection = RealGame.prototype.pointDirection;
  angleDifference = RealGame.prototype.angleDifference;
  toRoomWay = RealGame.prototype.toRoomWay;
  random(a: number, b: number) { return a + Math.random() * (b - a); }
  savedVarsOf() { return {}; }
  stickUpIs() { return this.stickUp; }
  /** (a playable copy hears the player only while it's controlled: runtime.ts takesInput) */
  takesInput(i: Inst | null) { return !i || !i.obj.playable || this.controlled === i; }
  inputOk() { return this.takesInput(this.curSelf); }
  get joy() {
    if (!this.inputOk()) return { x: 0, y: 0 };
    if (this.thumb) return { ...this.thumb };
    const k = this.keys;
    return {
      x: (k.has('ArrowRight') || k.has('d') || k.has('Pad Right') ? 1 : 0) - (k.has('ArrowLeft') || k.has('a') || k.has('Pad Left') ? 1 : 0),
      y: (k.has('ArrowDown') || k.has('s') || k.has('Pad Down') ? 1 : 0) - (k.has('ArrowUp') || k.has('w') || k.has('Pad Up') ? 1 : 0),
    };
  }
  stick(which = 'left') { return which === 'left' ? this.joy : { x: 0, y: 0 }; }
  keyHeld(key: string) { return this.inputOk() && this.keys.has(keyCode(key)); }
  hold(...keys: string[]) { for (const k of keys) this.keys.add(keyCode(k)); }
  letGo(...keys: string[]) { if (!keys.length) this.keys.clear(); for (const k of keys) this.keys.delete(keyCode(k)); }
  solidAt(x: number, y: number) { const t = this.roomTiles; if (!t) return false; const id = t.cells[`${Math.floor(x / t.size)},${Math.floor(y / t.size)}`]; return !!(id && this.tileList.get(id)?.solid); }
  /** 🧱 a solid tile at a cell */
  wall(c: number, r: number) { this.roomTiles!.cells[`${c},${r}`] = 'wall'; }
  all(names: string) { const want = String(names).split(',').map((n) => n.trim()).filter(Boolean); return this.instances.filter((i) => i.alive && want.includes(i.name)); }
  send(message: string, to: Inst) { this.sent.push(`${to.name}:${message}`); for (const ev of this.evs.get(to) ?? []) if (ev.def.type === 'message' && ev.def.param === message) this.run(ev.fn, to); }
  gml = {
    instance_place: (x: number, y: number, t: string) => { const m = this.curSelf!; const ox = m.x, oy = m.y; m.x = x; m.y = y; const hit = this.all(t).find((i) => i !== m && m.touches(i)) ?? null; m.x = ox; m.y = oy; return hit; },
    place_meeting: (x: number, y: number, t: string) => !!this.gml.instance_place(x, y, t),
  };
  names = new Proxy({}, {
    has: (_t, k) => typeof k === 'string' && (k in this.gml || (k in GML_SELF && !!this.curSelf)),
    get: (_t, k) => (typeof k !== 'string' ? undefined : k in this.gml ? (this.gml as any)[k] : this.curSelf ? (this.curSelf as any)[GML_SELF[k]] : undefined),
    set: (_t, k, v) => { if (typeof k === 'string' && k in GML_SELF && this.curSelf) (this.curSelf as any)[GML_SELF[k]] = v; return true; },
  });
  run(fn: Fn, inst: Inst) { const was = this.curSelf; this.curSelf = inst; try { fn(inst, this, null); } finally { this.curSelf = was; } }

  /** A copy of a node made: its behaviours' events, then its own; its "When created" run. */
  make(obj: ObjectDef, x: number, y: number, w?: number, h?: number) {
    const inst = new GameInstance(this.nextId++, obj, x, y, this as any);
    if (w !== undefined) inst.w = w;
    if (h !== undefined) inst.h = h;
    this.evs.set(inst, [...behaviourEvents(obj), ...obj.events].filter((d) => !d.off).map((def) => ({ def, fn: compileEvent(def) })));
    this.instances.push(inst);
    if (obj.playable && !this.controlled) this.controlled = inst;
    for (const ev of this.evs.get(inst)!) if (ev.def.type === 'create') this.run(ev.fn, inst);
    return inst;
  }
  /** 🎮 Control another copy: "When the player stops controlling me" on the one before, then "…takes control" on it. */
  takeControl(to: Inst) {
    const from = this.controlled;
    this.controlled = to;
    if (from) for (const ev of this.evs.get(from) ?? []) if (ev.def.type === 'lostControl') this.run(ev.fn, from);
    for (const ev of this.evs.get(to) ?? []) if (ev.def.type === 'gotControl') this.run(ev.fn, to);
  }
  // 👆 a finger, as runtime.ts queues a node's touches (10 px tolerance)
  press(x: number, y: number) {
    const inst = [...this.instances].reverse().find((i) => this.evs.get(i)!.some((e) => ['dragStart', 'dragging', 'releaseSelf', 'holdSelf', 'touchCancel'].includes(e.def.type)) && x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h) ?? null;
    this.finger = { inst, x0: x, y0: y, x, y, moved: false, dragging: false, lx: x, ly: y };
    if (inst) this.queue.push({ inst, type: 'pressSelf' });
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
    const list = this.instances.slice();
    for (const inst of list) inst.beginFrame();
    for (const inst of list) {
      if (!inst.alive) continue;
      inst.stepGlides(this.dt);
      // (🎮 a playable copy not controlled that "stands idle" runs no every-frame events)
      const idle = !this.takesInput(inst) && inst.obj.uncontrolled === 'idle';
      for (const ev of this.evs.get(inst)!) {
        const t = ev.def.type;
        if (['pressSelf', 'releaseSelf', 'dragStart', 'dragEnd', 'touchCancel'].includes(t)) {
          for (const q of now) if (q.inst === inst && q.type === t) { if (q.finger) this.dragOf(q.finger, false); this.run(ev.fn, inst); }
        } else if (t === 'dragging') {
          const f = this.finger;
          if (f && f.dragging && f.inst === inst) { this.dragOf(f, true); this.run(ev.fn, inst); }
        } else if (t === 'step' && !idle) this.run(ev.fn, inst);
      }
      // its speed moves it (runtime.ts: against solid tiles when its node "Stops at solid tiles")
      if (inst.path || inst.attachedTo) continue;
      const f = this.dt * 60;
      inst.vspeed += inst.gravity * f;
      if (inst.obj.solidTiles && this.roomTiles) {
        const m = moveAgainstTiles(this.roomTiles, this.tileList, inst.x, inst.y, inst.w, inst.h, inst.hspeed * f, inst.vspeed * f);
        inst.onWall = m.hitX;
        if (m.hitX) inst.hspeed = 0;
        if (m.hitY) inst.vspeed = 0;
        inst.x = m.x; inst.y = m.y;
      } else { inst.x += inst.hspeed * f; inst.y += inst.vspeed * f; }
      // (a sprite sheet's frames move on)
      const anim = inst.currentAnim;
      if (anim && anim.frames > 0) inst.imageIndex = (((inst.imageIndex + inst.imageSpeed * f) % anim.frames) + anim.frames) % anim.frames;
    }
    for (const inst of this.instances) if (inst.alive) for (const ev of this.evs.get(inst)!) if (ev.def.type === 'stepEnd') this.run(ev.fn, inst);
  }
  frames(n: number) { for (let i = 0; i < n; i++) this.frame(); }
}
const near = (a: number, b: number, what: string, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b} (± ${by})`);
const deg = (a: number) => ((a % 360) + 360) % 360;
/** A node with one of the behaviours (and more of its own). */
function mover(id: 'topDown' | 'vehicle', settings: Settings = {}, extra: Partial<ObjectDef> = {}, name = 'Hero'): ObjectDef {
  const obj = node(name, [], extra);
  withUse(obj, id, settings);
  return obj;
}
/** Each offered event adds what it heard to self.vars.heard. */
function listen(obj: ObjectDef) {
  const use = usesOf(obj)[0];
  for (const o of optionalOf(use)) addOptional(obj, use, o.key);
  obj.events.forEach((e) => e.actions.push({ block: 'code', args: { code: `self.vars.heard = (self.vars.heard || []).concat(${JSON.stringify(e.param ?? e.type)});` } }));
}
const sheet = (anims: string[], directions = 1): Sprite => ({
  shape: 'sheet', color: '#fff', w: 40, h: 40, assetId: 'a',
  sheet: { frameW: 32, frameH: 32, cols: 4, rows: anims.length * directions, directions, fps: 8, anims: anims.map((name, i) => ({ name, frames: 4, row: i * directions })) },
});

// ============================================================
// 🏃 TOP-DOWN MOVEMENT
// ============================================================
test('play: top-down -- the arrow keys walk it: up to top speed in 0.1 s, its speed says so; let go, it stops in 0.1 s', () => {
  const g = new Sim();
  const p = g.make(mover('topDown'), 100, 100);
  g.hold('Right'); g.frame();
  near(p.speed, 4 / 6, 'the first frame: a sixth of top speed', 0.001);
  g.frames(5);
  near(p.speed, 4, 'top speed after 0.1 s');
  near(p.direction, 0, 'going right');
  const x = p.x; g.frame();
  near(p.x - x, 4, '4 px a frame');
  g.letGo(); g.frames(6);
  near(p.speed, 0, 'stopped 0.1 s after it was let go');
  const at = p.x; g.frames(10);
  near(p.x, at, 'and stays');
  assert.deepEqual(g.sent, ['Hero:starts moving', 'Hero:stops moving']);
});
test('play: top-down -- WASD too, and up the screen is up', () => {
  const g = new Sim();
  const p = g.make(mover('topDown', { accel: 0 }), 300, 300);
  g.hold('W'); g.frame();
  near(p.vspeed, -4, 'W: up'); near(p.hspeed, 0, 'not across');
  g.letGo(); g.hold('A'); g.frame();
  near(p.hspeed, -4, 'A: left');
});
test('play: top-down -- snappy (0 s and 0 s): top speed at once, stops dead', () => {
  const g = new Sim();
  const p = g.make(mover('topDown', { accel: 0, decel: 0 }), 100, 100);
  g.hold('Down'); g.frame();
  near(p.vspeed, 4, 'top speed the first frame');
  g.letGo(); const y = p.y; g.frame();
  near(p.y, y, 'stops dead');
});
test('play: top-down -- slidy (1 s): it slides on after it\'s let go, slowing evenly, as on ice', () => {
  const g = new Sim();
  const p = g.make(mover('topDown', { accel: 0, decel: 1, inside: false }), 100, 100);
  g.hold('Right'); g.frame();
  g.letGo();
  const x = p.x;
  g.frames(30);
  near(p.speed, 2, 'half its speed after half a second', 0.01);
  g.frames(40);
  near(p.speed, 0, 'stopped after a second');
  // (4 px a frame to 0 over 60 frames: about 120 px)
  near(p.x - x, 120, 'it slid about 120 px', 3);
});
test('play: top-down -- the joystick: pushed a little, it walks slowly; diagonal keys are no faster', () => {
  const g = new Sim();
  const p = g.make(mover('topDown', { accel: 0 }), 300, 300);
  g.thumb = { x: 0.5, y: 0 }; g.frame();
  near(p.speed, 2, 'half a push: half speed');
  g.thumb = { x: 0.6, y: -0.8 }; g.frame();
  near(p.speed, 4, 'a full push at a slant: top speed');
  near(p.direction, g.pointDirection(0, 0, 0.6, -0.8), 'the way it’s pushed');
  g.thumb = null; g.hold('Right', 'Down'); g.frame();
  near(p.speed, 4, 'two arrow keys: top speed, not more');
  near(p.direction, 315, 'down-right');
});
test('play: top-down ✳️ 8 ways -- the nearest of the eight', () => {
  const g = new Sim();
  const p = g.make(mover('topDown', { ways: '8', accel: 0 }), 300, 300);
  const at = (a: number) => { g.thumb = { x: Math.cos(a * Math.PI / 180), y: -Math.sin(a * Math.PI / 180) }; g.frame(); return Math.round(p.direction); };
  assert.equal(at(20), 0, '20°: across');
  assert.equal(at(30), 45, '30°: the diagonal');
  assert.equal(at(80), 90, '80°: up');
  assert.equal(at(200), 180, '200°: left');
  assert.equal(at(250), 270, '250°: down');
  near(p.speed, 4, 'at top speed');
  at(135);
  near(p.speed, 4, 'a diagonal at top speed too');
});
test('play: top-down ➕ 4 ways -- the way it’s pushed most, never two ways at once; two keys: the way it’s going', () => {
  const g = new Sim();
  const p = g.make(mover('topDown', { ways: '4', accel: 0.5, decel: 0.5 }), 300, 300);
  g.thumb = { x: 0.9, y: -0.5 }; g.frames(40);
  near(p.vspeed, 0, 'pushed mostly across: no speed up or down');
  near(p.hspeed, 4, 'across at top speed');
  g.thumb = { x: 0.3, y: -0.9 }; g.frame();
  near(p.hspeed, 0, 'pushed mostly up: what it had across is dropped at once');
  assert.ok(p.vspeed < 0, 'and it goes up');
  g.thumb = null; g.hold('Up', 'Left'); g.frames(10);
  near(p.hspeed, 0, 'two arrow keys: it keeps the way it was going (up)');
  g.letGo(); g.frames(60);
  g.hold('Right', 'Down'); g.frames(5);
  assert.ok(p.hspeed > 0 && p.vspeed === 0, 'from standing still, two keys: across');
});
test('play: top-down -- it stops flush at a wall of solid tiles, once "hit a wall", and slides along it at a slant', () => {
  const g = new Sim();
  for (let r = 0; r < 15; r++) g.wall(10, r); // a wall from 400 to 440 across
  const obj = mover('topDown');
  listen(obj);
  const p = g.make(obj, 300, 300);
  g.hold('Right'); g.frames(60);
  near(p.x + p.w, 400, 'flush against it', 0.1);
  near(p.speed, 0, 'stopped');
  assert.deepEqual(g.sent.filter((m) => m.endsWith('hit a wall')), ['Hero:hit a wall'], 'once, not every frame it pushes');
  g.hold('Up'); const y = p.y; g.frames(10);
  // (pushed up-right, a diagonal: its share up is 4 × 0.707)
  near(p.vspeed, -4 * Math.SQRT1_2, 'up-right into it: it slides up along it at its push’s share up');
  assert.ok(p.y < y - 15, `and has gone up (${y} → ${p.y})`);
  near(p.x + p.w, 400, 'still flush', 0.1);
  assert.ok((p.vars.heard as string[]).includes('hit a wall'), 'the event offered rings');
});
test('play: top-down -- never through a thin wall, however fast', () => {
  const g = new Sim();
  const obj = mover('topDown', { speed: 30, accel: 0, solid: false, walls: 'Post' });
  const p = g.make(obj, 100, 300, 20, 20);
  g.make(node('Post'), 140, 280, 4, 80);
  g.hold('Right'); g.frames(5);
  near(p.x + p.w, 140, 'stopped at the post (30 px a frame, the post 4 px thick, it 20)', 0.1);
});
test('play: top-down ↪ -- walking straight at a corner it nearly clears, it slips round it; well off, it doesn’t', () => {
  for (const [off, through] of [[6, true], [-6, true], [16, false]] as const) {
    const g = new Sim();
    // a wall across x 400..440 with a gap 40 px tall (y 280..320)
    for (let r = 0; r < 15; r++) if (r !== 7) g.wall(10, r);
    const p = g.make(mover('topDown'), 300, 284 + off, 32, 32);
    g.hold('Right'); g.frames(90);
    if (through) assert.ok(p.x > 440, `off by ${off}: slipped round and through the gap (x ${p.x})`);
    else assert.ok(p.x + p.w <= 400.01, `off by ${off}: more than a third of its size off -- it stops at the wall (x ${p.x})`);
  }
});
test('play: top-down ↪ -- pushed at a slant along a wall, it slides the way it leans: never pulled round a corner behind it', () => {
  const g = new Sim();
  // a wall across x 400..440 with a gap (y 280..320) just under it; it pushes right and a little up
  for (let r = 0; r < 15; r++) if (r !== 7) g.wall(10, r);
  const p = g.make(mover('topDown', { accel: 0 }), 300, 260, 32, 32);
  g.thumb = { x: 0.97, y: -0.24 };
  let lowest = p.y;
  for (let i = 0; i < 60; i++) { g.frame(); lowest = Math.max(lowest, p.y); }
  near(lowest, 260, 'never pulled down toward the gap', 0.001);
  near(p.y, 260 - 60 * 4 * 0.2402 * 0.99925, 'it went up the whole time, as hard as it leans up (0.96 px a frame)', 0.05);
  near(p.x + p.w, 400, 'against the wall', 0.1);
});
test('play: top-down 🪞 -- a stick wobbling round straight up doesn’t flip it to and fro', () => {
  const g = new Sim();
  const p = g.make(mover('topDown', { face: 'mirror' }), 300, 300);
  g.thumb = { x: 1, y: 0 }; g.frame();
  assert.equal(p.flipX, false, 'right: as it is');
  for (const x of [-0.1, 0.08, -0.12, 0.1]) { g.thumb = { x, y: -1 }; g.frame(); assert.equal(p.flipX, false, `up, wobbling (${x}): as it was`); }
  g.thumb = { x: -0.5, y: -1 }; g.frame();
  assert.equal(p.flipX, true, 'up and clearly left: mirrored');
});
test('play: top-down -- the nodes named stop it (by their masks); others don’t', () => {
  const g = new Sim();
  const p = g.make(mover('topDown', { walls: 'Rock, Tower' }), 100, 100);
  g.make(node('Tower'), 200, 100);
  const b = g.make(node('Bush'), 100, 200);
  g.hold('Right'); g.frames(40);
  near(p.x + p.w, 200, 'stopped at the Tower', 0.1);
  g.letGo(); g.frames(10); g.hold('Down'); g.frames(40);
  assert.ok(p.y > b.y + b.h, 'walked through the Bush');
});
test('play: top-down -- put on a node it can’t walk through, it walks out freely', () => {
  const g = new Sim();
  const p = g.make(mover('topDown', { walls: 'Rock', accel: 0 }), 100, 100);
  g.make(node('Rock'), 110, 110);
  g.hold('Left'); g.frames(10);
  assert.ok(p.x < 70, `got out (x ${p.x})`);
});
test('play: top-down -- kept inside the room (its edge is a wall); not kept, it walks out', () => {
  const g = new Sim();
  const obj = mover('topDown');
  listen(obj);
  const p = g.make(obj, 10, 10);
  g.hold('Left', 'Up'); g.frames(20);
  near(p.x, 0, 'at the left edge'); near(p.y, 0, 'at the top');
  assert.ok((p.vars.heard as string[]).includes('hit a wall'), 'the edge counts as a wall');
  g.letGo(); g.hold('Right', 'Down'); g.frames(400);
  near(p.x, g.width - p.w, 'the right edge'); near(p.y, g.height - p.h, 'the bottom');
  const g2 = new Sim();
  const q = g2.make(mover('topDown', { inside: false }), 10, 10);
  g2.hold('Left'); g2.frames(20);
  assert.ok(q.x < -40, 'out of the room');
});
test('play: top-down -- put partly out of the room, it comes in: walking in isn\'t walking into a wall', () => {
  const g = new Sim();
  const p = g.make(mover('topDown', { accel: 0 }), -20, 100);
  g.hold('Right'); g.frames(3);
  assert.ok(p.x > 0 && p.hspeed > 3.9, `it walks on into the room (x ${p.x})`);
  assert.ok(!g.sent.includes('Hero:hit a wall'), 'no wall');
});
test('play: top-down -- kept inside at the end of the frame, whatever else moved it (a knockback of your own)', () => {
  const g = new Sim();
  const obj = mover('topDown', {}, {}, 'Hero');
  obj.events.push({ type: 'step', actions: [{ block: 'code', args: { code: 'if (self.vars.kick) { self.hspeed = -30; self.vars.kick = false; }\n' } }] });
  const p = g.make(obj, 10, 100);
  p.vars.kick = true;
  g.frame();
  near(p.x, 0, 'pushed out by its own blocks, put back in');
});
test('play: top-down -- a speed something else gives it is carried on from, slowing as it’s set', () => {
  const g = new Sim();
  const p = g.make(mover('topDown', { decel: 0.5 }), 100, 300);
  g.frame();
  p.hspeed = 8; // (a knockback)
  g.frame();
  near(p.hspeed, 8 - 4 / 30, 'carried on from, slowing by top speed over 0.5 s a frame', 0.001);
  g.frames(10);
  assert.ok(p.hspeed > 6, 'still sliding off');
});
test('play: top-down 🪄 faces -- an emoji is mirrored (by which way its art faces), stays upright', () => {
  const g = new Sim();
  const p = g.make(mover('topDown'), 300, 300);
  const q = g.make({ ...mover('topDown', {}, {}, 'Fox'), sprite: emoji(40, 40, 180) }, 300, 400);
  g.hold('Left'); g.frame();
  assert.equal(p.flipX, true, 'art facing right, going left: mirrored');
  assert.equal(q.flipX, false, 'art facing left, going left: as it is');
  g.letGo(); g.hold('Up'); g.frame();
  assert.equal(p.flipX, true, 'straight up: it keeps how it was');
  assert.equal(p.angleUsed, false, 'never turned');
  g.letGo(); g.hold('Right'); g.frame();
  assert.equal(p.flipX, false, 'going right: as it is');
});
test('play: top-down 🪄 faces -- a sprite sheet with directions turns (15° a frame); a 3D model turns too', () => {
  const g = new Sim();
  const p = g.make({ ...mover('topDown'), sprite: sheet(['idle', 'walk'], 8) }, 300, 300);
  const m = g.make({ ...mover('topDown', {}, {}, 'Dino'), sprite: { shape: 'model', color: '#fff', w: 40, h: 40, model: { assetId: 'm' } as any } }, 300, 400);
  g.hold('Up'); g.frame();
  near(p.angle, 15, 'turning toward up, 15° a frame');
  g.frames(5);
  near(p.angle, 90, 'facing up');
  assert.equal(p.dirIndex, 2, 'its sheet shows the "up" row (of 8)');
  near(m.angle, 90, 'the 3D model faces up');
  assert.equal(p.flipX, false, 'not mirrored');
});
test('play: top-down 🔄 / 🪞 / ⛔ -- turned, mirrored, or left as it is', () => {
  const g = new Sim();
  const t = g.make(mover('topDown', { face: 'turn', turn: 0 }), 100, 100);
  const m = g.make(mover('topDown', { face: 'mirror' }, {}, 'M'), 100, 200);
  const n = g.make(mover('topDown', { face: 'none' }, {}, 'N'), 100, 300);
  g.hold('Left', 'Down'); g.frame();
  near(t.angle, 225, '🔄 turned down-left at once (0° a frame)');
  assert.equal(m.flipX, true, '🪞 mirrored'); assert.equal(m.angleUsed, false, '🪞 not turned');
  assert.equal(n.flipX, false, '⛔ not mirrored'); assert.equal(n.angleUsed, false, '⛔ not turned');
});
test('play: top-down -- not turned into a node it can’t walk through (a long one by a wall)', () => {
  const g = new Sim();
  const obj = { ...mover('topDown', { face: 'turn', turn: 0, walls: 'Rock' }), sprite: emoji(80, 20) };
  const p = g.make(obj, 100, 100);
  g.make(node('Rock'), 100, 60, 80, 30); // just over it: turned upright it would reach into the Rock
  g.hold('Up'); g.frame();
  assert.ok(!p.angleUsed || deg(p.angle) === 0, `it stays lying down (${p.angle})`);
  const g2 = new Sim();
  const q = g2.make({ ...mover('topDown', { face: 'turn', turn: 0, walls: 'Rock' }), sprite: emoji(80, 20) }, 100, 300);
  g2.hold('Up'); g2.frame();
  near(q.angle, 90, 'with room, it turns');
});
test('play: top-down 🎞 -- a sprite sheet’s “walk” while it moves, “idle” while it stands; none: its walk stands still', () => {
  const g = new Sim();
  const p = g.make({ ...mover('topDown'), sprite: sheet(['Idle', 'Walk Cycle']) }, 300, 300);
  g.frame();
  assert.equal(p.anim, 'Idle', 'standing');
  g.hold('Right'); g.frames(3);
  assert.equal(p.anim, 'Walk Cycle', 'walking (a name with “walk” in it)');
  assert.ok(p.imageSpeed > 0, 'playing');
  g.letGo(); g.frames(10);
  assert.equal(p.anim, 'Idle', 'standing again');
  const q = g.make({ ...mover('topDown', {}, {}, 'Q'), sprite: sheet(['walk']) }, 300, 400);
  g.hold('Right'); g.frames(5);
  assert.ok(q.imageSpeed > 0, 'its walk plays');
  g.letGo(); g.frames(10);
  assert.equal(q.anim, 'walk'); assert.equal(q.imageSpeed, 0, 'stopped: its walk stands still'); assert.equal(q.imageIndex, 0, 'on its first frame');
  g.hold('Right'); g.frames(2);
  assert.ok(q.imageSpeed > 0, 'and walks again');
});
test('play: top-down 🎞 -- another animation playing is left alone until it starts or stops moving; off: none touched', () => {
  const g = new Sim();
  const p = g.make({ ...mover('topDown'), sprite: sheet(['idle', 'walk', 'attack']) }, 300, 300);
  g.hold('Right'); g.frames(5);
  p.playAnim('attack');
  g.frames(5);
  assert.equal(p.anim, 'attack', 'left to play while it walks on');
  g.letGo(); g.frames(10);
  assert.equal(p.anim, 'idle', 'it stopped: idle');
  const q = g.make({ ...mover('topDown', { anim: false }, {}, 'Q'), sprite: sheet(['idle', 'walk']) }, 300, 400);
  g.hold('Right'); g.frames(5);
  assert.equal(q.anim, 'idle', 'animations not played: as it was');
  const m = g.make({ ...mover('topDown', {}, {}, 'Dino'), sprite: { shape: 'model', color: '#fff', w: 40, h: 40, model: { assetId: 'm' } as any } }, 300, 500);
  g.frames(5);
  assert.equal(m.anim, '', 'a 3D model: left on automatic (it walks and stands by itself)');
});
test('play: top-down 📨 -- the events it offers ring: starts, stops, walks into a wall, while it moves', () => {
  const g = new Sim();
  g.wall(10, 7);
  const obj = mover('topDown');
  listen(obj);
  const p = g.make(obj, 300, 280);
  g.hold('Right'); g.frames(40);
  g.letGo(); g.frames(10);
  const heard: string[] = p.vars.heard;
  assert.equal(heard[0], 'starts moving');
  assert.ok(heard.includes('step'), 'while it moves');
  // (the frame it meets the wall it still moves, up to it; the next it can't: it stopped)
  assert.deepEqual(heard.filter((h) => h !== 'step'), ['starts moving', 'hit a wall', 'stops moving'], 'it walks into the wall, and so stops');
  const n = heard.length; g.frames(10);
  assert.equal(p.vars.heard.length, n, 'standing: nothing more (not even "while it moves")');
});
test('play: top-down 🎮 -- a playable copy walks only while it’s controlled; standing idle, it stops at once', () => {
  const g = new Sim();
  const obj = mover('topDown', { decel: 2 }, { playable: true, uncontrolled: 'idle' });
  const a = g.make(obj, 100, 100), b = g.make(obj, 100, 300);
  g.hold('Right'); g.frames(20);
  assert.ok(a.x > 150, 'the one controlled walks'); near(b.x, 100, 'the other doesn’t');
  g.takeControl(b);
  const x = a.x; g.frames(20);
  near(a.x, x, 'handed over while it walked: it stood still at once (nothing else would slow it)');
  assert.ok(b.x > 150, 'the one controlled now walks');
  assert.ok(g.sent.includes('Hero:stops moving'), 'it says it stopped');
  const g2 = new Sim();
  const o2 = mover('topDown', { decel: 0.5 }, { playable: true });
  const c = g2.make(o2, 100, 100), d = g2.make(o2, 100, 300);
  g2.hold('Right'); g2.frames(20); g2.takeControl(d);
  const cx = c.x; g2.frames(60);
  assert.ok(c.x > cx + 10 && c.speed === 0, 'one that runs its events: it slows to a stop as set');
});
test('play: top-down -- riding on something or on a path: it doesn’t walk', () => {
  const g = new Sim();
  const p = g.make(mover('topDown'), 100, 100);
  const car = g.make(node('Car'), 300, 300);
  p.attachedTo = car;
  g.hold('Right'); g.frames(10);
  near(p.x, 100, 'riding'); near(p.hspeed, 0, 'no speed of its own');
  p.attachedTo = null; g.frames(10);
  assert.ok(p.x > 110, 'off again: it walks');
});
test('play: top-down -- the camera turned (🧭 Node up): up on the stick is up the screen, turned into the room', () => {
  const g = new Sim();
  const p = g.make(mover('topDown', { accel: 0, face: 'none' }), 300, 300);
  g.cam.rot = 90; g.camera.turn = 'node';
  g.hold('Up'); g.frame();
  const w = g.toRoomWay(0, -1);
  near(p.hspeed, w.x * 4, 'across, as the screen’s up is in the room'); near(p.vspeed, w.y * 4, 'down');
});
test('play: top-down -- in a 3D room solid tiles are left to its node (🧱 Stops at solid tiles: steps and ramps)', () => {
  const g = new Sim();
  g.is3d = true;
  for (let r = 0; r < 15; r++) g.wall(10, r);
  const p = g.make(mover('topDown', { inside: false }), 300, 300);
  g.hold('Right'); g.frames(60);
  assert.ok(p.x > 440, 'the behaviour doesn’t stop it at tiles in 3D');
});
test('play: top-down -- with its node’s own 🧱 Stops at solid tiles too: the same stop, flush, no jitter', () => {
  const g = new Sim();
  for (let r = 0; r < 15; r++) g.wall(10, r);
  const p = g.make(mover('topDown', {}, { solidTiles: true }), 300, 300);
  g.hold('Right'); g.frames(60);
  near(p.x + p.w, 400, 'flush', 0.1);
  assert.equal(p.onWall, false, 'the game itself never had to stop it (it was stopped first)');
  g.hold('Down'); g.frames(10);
  near(p.vspeed, 4 * Math.SQRT1_2, 'slides along it at its push’s share down');
  near(p.x + p.w, 400, 'still flush', 0.1);
});
test('play: top-down -- switched off, it does nothing', () => {
  const g = new Sim();
  const obj = node('Hero');
  withUse(obj, 'topDown').off = true;
  const p = g.make(obj, 100, 100);
  g.hold('Right'); g.frames(20);
  near(p.x, 100, 'not moved');
});

// ============================================================
// 🚗 VEHICLE STEERING
// ============================================================
/** (an emoji car pointing right) */
const carNode = (settings: Settings = {}, extra: Partial<ObjectDef> = {}, name = 'Car') => mover('vehicle', settings, extra, name);
test('play: car -- up drives it ahead (top speed in 1 s), it points where it goes; let go, it rolls to a stop', () => {
  const g = new Sim();
  const c = g.make(carNode(), 100, 300);
  g.hold('Up'); g.frames(30);
  near(c.speed, 2.5, 'half its top speed in half a second', 0.05);
  g.frames(40);
  near(c.speed, 5, 'top speed (5) after a second');
  near(c.direction, 0, 'ahead: the way its art points (right)');
  near(c.angle, 0, 'pointing there');
  g.letGo(); g.frames(60);
  near(c.speed, 2.5, 'rolling: it loses top speed over 2 s', 0.05);
  g.frames(70);
  near(c.speed, 0, 'stopped');
});
test('play: car -- it turns only while it moves, sharpest at a quarter of top speed, the other way backing up', () => {
  const g = new Sim();
  const c = g.make(carNode(), 300, 300);
  g.hold('Left'); g.frames(10);
  near(deg(c.angle), 0, 'standing: left turns it nowhere');
  // (going at a speed -- given it as a knockback would be: it carries on from that -- with left held, one frame)
  const turnAt = (speed: number) => { c.angle = 0; c.hspeed = speed; c.vspeed = 0; g.frame(); return g.angleDifference(c.angle, 0); };
  const quarter = turnAt(1.25), top = turnAt(5), eighth = turnAt(0.625), back = turnAt(-1.25);
  near(quarter, 4 * 0.9, 'a quarter of top speed: turning fully (4° a frame, less a tenth for the speed)', 0.001);
  near(top, 4 * 0.6, 'at top speed: 60 % as sharply', 0.001);
  near(eighth, 4 * 0.5 * 0.95, 'slower than a quarter: less, down to nothing standing still', 0.001);
  near(back, -4 * 0.9, 'backing up: the other way', 0.001);
});
test('play: car -- down brakes (three times as hard), then backs up, to 45 % of top speed', () => {
  const g = new Sim();
  const c = g.make(carNode(), 100, 300);
  g.hold('Up'); g.frames(70);
  g.letGo(); g.hold('Down');
  let frames = 0;
  while (c.hspeed > 0.01 && frames < 100) { g.frame(); frames++; }
  assert.ok(frames >= 18 && frames <= 21, `braked from top speed in about a third of a second (${frames} frames)`);
  g.frames(80);
  near(c.hspeed, -2.25, 'backing up at 45 % of top speed', 0.01);
  near(deg(c.angle), 0, 'still pointing ahead');
});
test('play: car 🛞 grip -- 100 %: it goes where it points; 60 %: it drifts in a fast corner ("While it drifts" runs); 0 %: it slides', () => {
  const drift = (grip: number) => {
    const g = new Sim();
    g.width = 4000; g.height = 4000;
    const obj = carNode({ grip, accel: 0 });
    listen(obj);
    const c = g.make(obj, 2000, 2000);
    g.hold('Up'); g.frames(10);
    g.hold('Left'); g.frames(20);
    const slip = Math.abs(g.angleDifference(c.direction, c.angle));
    return { slip, drifting: !!c.vars._drive.drifting, heard: (c.vars.heard as string[] | undefined) ?? [] };
  };
  const grip = drift(100), some = drift(60), none = drift(0);
  assert.ok(grip.slip < 0.01 && !grip.drifting, `all the grip: no slide (${grip.slip}°)`);
  assert.ok(some.slip > 8 && some.slip < 20 && some.drifting, `60 %: a drift (${some.slip}°)`);
  assert.ok(some.heard.includes('step'), '"While it drifts" runs');
  assert.ok(none.slip > some.slip * 2, `0 %: it slides much more (${none.slip}°)`);
  assert.ok(!grip.heard.includes('step'), 'no grip lost: "While it drifts" doesn’t run');
});
test('play: car 🛞 -- however much it slides, sliding never makes it faster than its top speed', () => {
  for (const grip of [0, 20, 40]) {
    const g = new Sim();
    g.width = 1e5; g.height = 1e5;
    const c = g.make(carNode({ grip, accel: 0 }), 5e4, 5e4);
    g.hold('Up'); g.frames(30); g.hold('Left');
    let most = 0;
    for (let i = 0; i < 240; i++) { g.frame(); most = Math.max(most, c.speed); }
    assert.ok(most <= 5 + 1e-9, `grip ${grip} %: at most top speed (${most})`);
    assert.ok(c.vars._drive.drifting, `grip ${grip} %: drifting`);
  }
});
test('play: car 🕹 -- pushed where to go, it turns that way and drives; pushed behind it, it brakes, then backs up', () => {
  const g = new Sim();
  g.width = 2000; g.height = 2000;
  const c = g.make(carNode(), 1000, 1000);
  g.thumb = { x: 0, y: -1 }; // up the screen
  g.frames(90);
  near(deg(c.angle), 90, 'it turned to point up', 3);
  assert.ok(c.vspeed < -3, 'and drives up');
  g.thumb = { x: 0, y: 1 }; // behind it
  g.frames(120);
  assert.ok(c.vspeed > 1, `it brakes, then backs up the way pushed (vspeed ${c.vspeed})`);
  near(deg(c.angle), 90, 'still pointing up', 6);
});
test('play: car -- the keys drive as keys even where the stick points: left turns it left', () => {
  const g = new Sim();
  const c = g.make(carNode({ accel: 0 }), 300, 300);
  g.hold('Up'); g.frames(5);
  g.hold('Left'); g.frame();
  assert.ok(deg(c.angle) > 0 && deg(c.angle) < 10, `turned left (${c.angle}), not toward the screen's left`);
});
test('play: car -- with the camera turned with it (🧭 Node up), or a stick whose up is its front: the stick drives as the keys', () => {
  for (const how of ['camera', 'stick'] as const) {
    const g = new Sim();
    if (how === 'camera') g.camera.turn = 'node'; else g.stickUp = 'node';
    const c = g.make(carNode({ accel: 0 }), 300, 300);
    g.thumb = { x: 0, y: -1 }; g.frames(5);
    near(deg(c.angle), 0, `${how}: up drives ahead, not turned`);
    assert.ok(c.hspeed > 4, `${how}: ahead (right)`);
    g.thumb = { x: -1, y: -1 }; g.frame();
    assert.ok(deg(c.angle) > 0 && deg(c.angle) < 10, `${how}: left turns it left`);
  }
});
test('play: car 🕹 as the keys (the joystick setting): up drives, left / right turn', () => {
  const g = new Sim();
  const c = g.make(carNode({ stick: 'drive', accel: 0 }), 300, 300);
  g.thumb = { x: 0, y: -1 }; g.frames(3);
  near(deg(c.angle), 0, 'not turned to the screen’s up'); assert.ok(c.hspeed > 4);
});
test('play: tank -- it turns on the spot; up / down drive (keys and stick alike); let go, it stops at once, nearly', () => {
  const g = new Sim();
  const t = g.make(carNode({ mode: 'tank', speed: 2 }), 300, 300);
  g.hold('Left'); g.frames(10);
  near(deg(t.angle), 40, 'turned 4° a frame standing still');
  near(t.x, 300, 'on the spot'); near(t.y, 300, 'on the spot');
  g.letGo(); g.thumb = { x: 0, y: -1 }; g.frames(90);
  near(t.speed, 2, 'the stick’s up drives it at top speed');
  near(t.direction, 40, 'the way it points');
  g.thumb = null; g.frames(16);
  near(t.speed, 0, 'let go: stopped in a quarter of a second');
  g.hold('Down'); g.frames(90);
  near(t.speed, 1.2, 'backing up at 60 % of top speed');
  near(t.direction, 220, 'back the way it came');
  const drifts = t.vars._drive.drifting;
  assert.equal(drifts, false, 'a tank never drifts');
});
test('play: tank 🧭 push where to go (the joystick setting): it turns on the spot toward it, then drives', () => {
  const g = new Sim();
  const t = g.make(carNode({ mode: 'tank', stick: 'point', speed: 2, accel: 0 }), 300, 300);
  g.thumb = { x: 0, y: -1 }; g.frame();
  near(t.speed, 0, 'pushed at a right angle: it turns first');
  g.frames(25);
  near(deg(t.angle), 90, 'pointing up', 0.5);
  near(t.vspeed, -2, 'then drives up');
});
test('play: car 💥 -- into a wall hard: it stops at it, bounces back a little, "hit a wall" once (self.vars._drive.hit)', () => {
  const g = new Sim();
  for (let r = 0; r < 15; r++) g.wall(10, r);
  const obj = carNode();
  listen(obj);
  const c = g.make(obj, 100, 300);
  g.hold('Up');
  let hit = false;
  for (let i = 0; i < 200 && !hit; i++) { g.frame(); hit = g.sent.includes('Car:hit a wall'); }
  assert.ok(hit, 'it hit the wall');
  near(c.x + c.w, 400, 'stopped flush at it', 0.1);
  assert.ok(c.vars._drive.hit > 4, `how hard: ${c.vars._drive.hit}`);
  g.frame();
  assert.ok(c.hspeed < 0, 'bounced back a little');
  g.frames(200);
  assert.equal(g.sent.filter((m) => m === 'Car:hit a wall').length, 1, 'pushing on into it: no more bumps (soft touches)');
  near(c.x + c.w, 400, 'resting against it', 0.5);
  assert.ok((c.vars.heard as string[]).includes('hit a wall'), 'the event offered rings');
});
test('play: car -- a soft touch (creeping) just stops it: no bounce, no bump', () => {
  const g = new Sim();
  g.make(node('Rock'), 200, 280, 40, 80);
  const c = g.make(carNode({ walls: 'Rock', accel: 5 }), 140, 300, 40, 40);
  g.hold('Up'); g.frames(120);
  near(c.x + c.w, 200, 'at the Rock', 0.1);
  assert.ok(!g.sent.includes('Car:hit a wall'), 'no bump');
});
test('play: car -- never turned into a node it can’t drive through; the room’s edge is a wall', () => {
  const g = new Sim();
  // a long car under a long Rock, 10 px between them: rolling along, it steers left (its nose up, toward the Rock)
  const c = g.make({ ...carNode({ walls: 'Rock' }), sprite: emoji(80, 20) }, 100, 100);
  const rock = g.make(node('Rock'), 0, 60, 800, 30);
  g.frame();
  c.hspeed = 1.5;
  g.hold('Left');
  for (let i = 0; i < 60; i++) { g.frame(); assert.ok(!c.touches(rock), `frame ${i}: not in the Rock (its angle ${c.angle})`); }
  assert.ok(deg(c.angle) > 5 && deg(c.angle) < 30, `it turned as far as there was room, no further (${c.angle})`);
  const g2 = new Sim();
  const e = g2.make(carNode(), g2.width - 60, 300);
  g2.hold('Up'); g2.frames(120);
  near(e.x, g2.width - e.w, 'kept in at the room’s edge');
  assert.ok(g2.sent.includes('Car:hit a wall'), 'a bump');
});
test('play: car -- a boost something else gives it is carried on from', () => {
  const g = new Sim();
  g.width = 4000;
  const c = g.make(carNode(), 100, 300);
  g.frame();
  c.hspeed = 12; // (a boost pad)
  g.frame();
  assert.ok(c.hspeed > 11.9, `carried on (${c.hspeed})`);
});
test('play: car 🎮 -- a playable copy drives only while it’s controlled; standing idle, it stops at once', () => {
  const g = new Sim();
  const obj = carNode({}, { playable: true, uncontrolled: 'idle' });
  const a = g.make(obj, 100, 100), b = g.make(obj, 100, 300);
  g.hold('Up'); g.frames(30);
  assert.ok(a.x > 110, 'the one controlled drives'); near(b.x, 100, 'the other doesn’t');
  g.takeControl(b);
  const x = a.x; g.frames(20);
  near(a.x, x, 'handed over: it stood still at once');
});

// ============================================================
// ✋ WITH DRAGGABLE, IN BOTH ORDERS
// ============================================================
for (const id of ['topDown', 'vehicle'] as const) for (const first of [true, false]) {
  const label = first ? `${id} + draggable` : `draggable + ${id}`;
  test(`play: ${label} -- while it's held it doesn't ${id === 'vehicle' ? 'drive' : 'walk'}, the keys held or not; let go, it does`, () => {
    const g = new Sim();
    const obj = node('Hero');
    if (first) { withUse(obj, id); withUse(obj, 'draggable', { lift: false }); } else { withUse(obj, 'draggable', { lift: false }); withUse(obj, id); }
    const p = g.make(obj, 100, 100);
    g.hold('Up', 'Right');
    g.press(120, 120); g.frame(); // (not picked up yet -- a press may be a tap: it walks on under the finger)
    g.move(140, 120); g.frame();
    assert.ok(p.dragging, 'picked up');
    // (the finger keeps hold of the spot it took: from now on it moves exactly as the finger does)
    const ox = p.cx - 140, oy = p.cy - 120;
    for (const [x, y] of [[160, 150], [200, 180], [240, 200]]) {
      g.move(x, y); g.frame();
      near(p.cx, x + ox, 'with the finger, the keys held: across'); near(p.cy, y + oy, 'with the finger: down');
      near(p.speed, 0, 'no speed of its own');
    }
    g.release(); g.frame();
    near(p.cx, 240 + ox, 'put down where it was let go', 8);
    const x = p.x, y = p.y;
    g.frames(30);
    assert.ok(Math.hypot(p.x - x, p.y - y) > 20, 'let go: it moves by the keys again');
    assert.ok(g.sent.includes('Hero:dropped'), 'Draggable did its part');
  });
}

for (const order of [['topDown', 'draggable', 'gridSnap'], ['gridSnap', 'draggable', 'topDown'], ['draggable', 'topDown', 'gridSnap']]) {
  test(`play: ${order.join(' + ')} -- it walks, is picked up and put down on a cell, and walks on from there`, () => {
    const g = new Sim();
    const obj = node('Hero');
    for (const id of order) withUse(obj, id, id === 'draggable' ? { lift: false } : id === 'gridSnap' ? { made: true } : { accel: 0, decel: 0 });
    const p = g.make(obj, 103, 97); // (snapped as it's made: its middle on the cell 120..160, 80..120)
    near(p.cx, 140, 'snapped as it’s made'); near(p.cy, 100, 'snapped as it’s made');
    g.hold('Right'); g.frames(5);
    near(p.cx, 160, 'it walks (off the grid: snapping is for drags)');
    g.letGo(); g.frame();
    g.press(p.cx, p.cy); g.frame(); g.move(p.cx + 40, p.cy); g.frame();
    g.move(253, 215); g.frame(); g.release(); g.frame(); g.frame();
    near(p.cx, 260, 'put down on the cell it was let go over'); near(p.cy, 220, 'put down on that cell');
    g.hold('Down'); g.frames(5);
    near(p.cy, 240, 'and walks on from there'); near(p.cx, 260, 'straight down');
  });
}

// ============================================================
// ⇄ TURNED INTO EVENTS, IT PLAYS THE SAME
// ============================================================
for (const [id, settings] of [
  ['topDown', { walls: 'Rock', ways: '8', decel: 0.3 }], ['topDown', { face: 'turn', ways: '4' }],
  ['vehicle', { walls: 'Rock', grip: 40 }], ['vehicle', { mode: 'tank', stick: 'point' }],
] as const) {
  test(`turn into events: ${id} ${JSON.stringify(settings)} -- it plays the same, frame by frame`, () => {
    const play = (turn: boolean) => {
      const g = new Sim();
      for (let r = 0; r < 15; r++) g.wall(12, r);
      g.make(node('Rock'), 300, 200);
      const obj = mover(id, settings as Settings, { playable: true });
      if (turn) turnIntoEvents(obj, 0);
      const p = g.make(obj, 100, 300);
      const out: number[] = [];
      const steps: [string[], { x: number; y: number } | null, number][] = [[['Right'], null, 40], [['Up', 'Right'], null, 30], [[], { x: -0.7, y: -0.7 }, 40], [[], null, 30], [['Down'], null, 50]];
      for (const [keys, thumb, n] of steps) {
        g.letGo(); g.hold(...keys); g.thumb = thumb;
        for (let i = 0; i < n; i++) { g.frame(); out.push(p.x, p.y, p.angleUsed ? p.angle : -1, p.flipX ? 1 : 0); }
      }
      return { out, sent: g.sent };
    };
    const a = play(false), b = play(true);
    assert.deepEqual(b.out, a.out, 'the same places, turns and mirrors every frame');
    assert.deepEqual(b.sent, a.sent, 'the same messages');
    assert.ok(a.out.length > 0 && new Set(a.out).size > 10, 'it moved');
  });
}

// ------------------------------------------------------------
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🏃 moving behaviours: all ${passed} tests passed`);
