// scripts/test-behaviours.mts
// ------------------------------------------------------------
// 🧲 Tests for the behaviours, without a browser:  npx tsx scripts/test-behaviours.mts
//
//  1. COMPILE: every behaviour, at its defaults and at edge settings (every choice, every tick box both ways,
//     numbers at their ends and blank, node names with quotes), makes events whose code compiles the way
//     runtime.ts compile() compiles it (the same wrapper, new Function('self', 'game', 'other', body)) -- and so
//     does every event it offers to add.
//  2. TURN INTO EVENTS: the events put in the node are the ones the game ran, every one in the behaviour's group,
//     ahead of the node's own; the behaviour is gone; a behaviour that was off gives events that are off.
//  3. PLAY: the code is run against a small stand-in for the game (its touches in the runtime's order: a touch's
//     events in the node's list order, "Every frame, last" after everything) -- picked up, dragged, let go,
//     sent back, snapped, a taken cell, hold-to-move, and Draggable + Grid snapping in BOTH orders.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import {
  BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, addOptional, behaviourEvents, eventsOf, hasOptional, optionalOf, removeBehaviour,
  renameNodeInBehaviours, setSetting, settingsOf, shownSettings, turnIntoEvents, usesOf, warnOf, type BehaviourUse, type Settings,
} from '../src/behaviours/index.ts';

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

const node = (name: string, events: EventDef[] = [], extra: Partial<ObjectDef> = {}): ObjectDef =>
  ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🐞', color: '#fff', w: 40, h: 40 }, events, ...extra });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

// ------------------------------------------------------------
// 1. COMPILE
// ------------------------------------------------------------
/** Settings to try for a behaviour: its defaults, then each setting at each of its edge values on its own. */
function settingsToTry(id: string): Settings[] {
  const def = BEHAVIOUR_MAP[id];
  const out: Settings[] = [{}];
  for (const s of def.settings) {
    const vals: Settings[string][] =
      s.kind === 'bool' ? [true, false]
        : s.kind === 'choice' ? (s.options ?? []).map(([v]) => v)
          : s.kind === 'number' ? ['', 0, -5, 0.05, 3.25, 99999, s.min ?? 1, s.max ?? 100, 'abc']
            : s.kind === 'object' ? ['', 'Rock', 'Rock, Tower', 'Bob\'s "Hut"', ' , Rock ,, ']
              : ['', 'x'];
    for (const v of vals) out.push({ [s.key]: v });
  }
  // and a few together: everything on, everything off
  const all: Settings = {}, none: Settings = {};
  for (const s of def.settings) {
    if (s.kind === 'bool') { all[s.key] = true; none[s.key] = false; }
    if (s.kind === 'object') all[s.key] = 'Rock, Tower';
  }
  out.push(all, none);
  if (id === 'draggable') for (const bad of ['back', 'stay', 'block']) for (const axis of ['both', 'x', 'y']) out.push({ ...all, start: 'hold', bad, axis }, { ...none, bad, axis });
  return out;
}

for (const def of BEHAVIOURS) {
  for (const s of settingsToTry(def.id)) {
    test(`compile: ${def.id} ${JSON.stringify(s)}`, () => {
      const obj = node('Piece');
      const use = withUse(obj, def.id, s);
      const evs = eventsOf(use, obj);
      assert.ok(evs.length > 0, 'it makes events');
      for (const ev of evs) {
        assert.equal(ev.group, def.name, 'each event is in the behaviour’s group');
        try { compileEvent(ev); } catch (err) { throw new Error(`${ev.type}: ${(err as Error).message}\n${eventToCode(ev)}`); }
        // (no `var`: inside `with` it can set the copy's own x; no `return` at the top of a block)
        for (const a of ev.actions) if (a.block === 'code') {
          const c = String(a.args.code);
          assert.ok(!/\bvar\s/.test(c), `${ev.type}: no var`);
          assert.ok(!/^return\b/m.test(c), `${ev.type}: no return at the top`);
        }
      }
      for (const o of optionalOf(use)) {
        const ev = o.make(settingsOf(use), obj);
        compileEvent(ev);
        assert.ok(!hasOptional(obj, use, o.key), `${o.key}: not there before it's added`);
        assert.ok(addOptional(obj, use, o.key), `${o.key}: added`);
        assert.ok(hasOptional(obj, use, o.key), `${o.key}: there once it's added`);
        assert.equal(addOptional(obj, use, o.key), null, `${o.key}: not added twice`);
      }
    });
  }
}

// ------------------------------------------------------------
// The framework
// ------------------------------------------------------------
test('framework: settings left at their default are left out of the project', () => {
  const obj = node('Piece');
  const use = withUse(obj, 'draggable');
  setSetting(use, 'hold', 0.4);
  setSetting(use, 'lift', true);
  assert.deepEqual(use.settings, {});
  setSetting(use, 'hold', '9');
  assert.equal(use.settings.hold, 5, 'kept to its biggest');
  setSetting(use, 'hold', '');
  assert.equal(use.settings.hold, undefined, 'blank, with no blank meaning: its default');
  const g = withUse(obj, 'gridSnap');
  setSetting(g, 'size', '');
  assert.deepEqual(g.settings, {}, 'blank cell size: the room’s tile size, its default');
  setSetting(g, 'size', '2');
  assert.equal(g.settings.size, 4, 'kept to its smallest');
});
test('framework: one of each behaviour on a node; an unknown one makes nothing; removing the last takes the list away', () => {
  const obj = node('Piece');
  assert.ok(addBehaviour(obj, 'draggable'));
  assert.equal(addBehaviour(obj, 'draggable'), null);
  assert.equal(addBehaviour(obj, 'nope'), null);
  (obj as any).behaviours.push({ id: 'fromTheFuture', settings: {} }, { id: 'draggable', settings: {} });
  assert.equal(behaviourEvents(obj).filter((e) => e.type === 'dragging').length, 1, 'the second Draggable is left out');
  removeBehaviour(obj, 2); removeBehaviour(obj, 1); removeBehaviour(obj, 0);
  assert.equal('behaviours' in obj, false);
});
test('framework: a behaviour switched off makes no events for the game', () => {
  const obj = node('Piece');
  const use = withUse(obj, 'draggable');
  use.off = true;
  assert.equal(behaviourEvents(obj).length, 0);
});
test('framework: settings shown only when another asks for them', () => {
  const obj = node('Piece');
  const use = withUse(obj, 'draggable');
  assert.ok(!shownSettings(use).some((s) => s.key === 'hold'));
  setSetting(use, 'start', 'hold');
  assert.ok(shownSettings(use).some((s) => s.key === 'hold'));
  setSetting(use, 'solid', false);
  assert.ok(!shownSettings(use).some((s) => s.key === 'bad'), 'nowhere it can’t go: no "let go where it can’t go"');
});
test('framework: what the card warns about', () => {
  const own = node('Piece', [{ type: 'dragging', actions: [{ block: 'moveWithFinger', args: { snap: '' } }] }]);
  const d = withUse(own, 'draggable');
  assert.match(warnOf(d, own) ?? '', /moved twice/, 'its own Move with the finger as well as Draggable');
  const g = withUse(own, 'gridSnap', { drag: true });
  assert.equal(warnOf(g, own), null, 'snapping while dragged with Draggable on: fine');
  removeBehaviour(own, 0);
  assert.match(warnOf(usesOf(own)[0], own) ?? '', /can’t leave its cell/, 'snapping while dragged by a smooth Move with the finger');
  const never = node('Piece');
  assert.match(warnOf(withUse(never, 'gridSnap', { made: false, drop: false }), never) ?? '', /never snaps/);
  const pinned = node('Piece', [], { gui: true });
  assert.equal(warnOf(withUse(pinned, 'draggable'), pinned), null, '📌 pinned to the screen: dragged on the screen\'s own frame, wherever the camera is (v1.15)');
  assert.equal(warnOf(withUse(node('Piece'), 'draggable'), node('Piece')), null, 'a plain node: nothing to warn about');
});
test('framework: a node renamed, the settings that name it follow', () => {
  const rock = node('Rock'), piece = node('Piece');
  const use = withUse(piece, 'draggable', { notOn: 'Rock, Tower' });
  const n = renameNodeInBehaviours({ objects: [rock, piece] } as any, 'Rock', 'Boulder');
  assert.equal(n, 1);
  assert.equal(use.settings.notOn, 'Boulder, Tower');
});

// ------------------------------------------------------------
// 2. TURN INTO EVENTS
// ------------------------------------------------------------
const strip = (e: EventDef) => ({ type: e.type, param: e.param, actions: e.actions });
for (const def of BEHAVIOURS) {
  test(`turn into events: ${def.id} -- the same events, all in its group, ahead of the node's own`, () => {
    const own: EventDef = { type: 'step', actions: [{ block: 'addScore', args: { amount: 1 } }] };
    const obj = node('Piece', [own]);
    withUse(obj, def.id, def.id === 'gridSnap' ? { one: true, drag: true, share: 'Piece, Rook' } : { start: 'hold', notOn: 'Rock', bad: 'block' });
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
}
test('turn into events: two behaviours turned one after the other keep the order they ran in', () => {
  const obj = node('Piece', [{ type: 'step', actions: [] }]);
  withUse(obj, 'draggable'); withUse(obj, 'gridSnap');
  const ran = behaviourEvents(obj).map((e) => e.group);
  turnIntoEvents(obj, 0); turnIntoEvents(obj, 0);
  assert.deepEqual(obj.events.slice(0, ran.length).map((e) => e.group), ran);
});
test('turn into events: off stays off; a group name already used gets a number', () => {
  const obj = node('Piece', [{ type: 'step', actions: [], group: 'Draggable' }]);
  const use = withUse(obj, 'draggable');
  use.off = true;
  const put = turnIntoEvents(obj, 0);
  assert.ok(put.every((e) => e.off === true));
  assert.ok(put.every((e) => e.group === 'Draggable 2'));
});

// ------------------------------------------------------------
// 3. PLAY: a small stand-in for runtime.ts -- the parts the behaviours' code uses
// ------------------------------------------------------------
interface Glide { x?: number; y?: number }
class Inst {
  x: number; y: number; w: number; h: number;
  hspeed = 0; vspeed = 0; layer = 0; alive = true; dragging = false; onGrid = null;
  vars: Record<string, any> = {};
  glide: Glide | null = null;
  events: { def: EventDef; fn: Fn }[] = [];
  constructor(public obj: ObjectDef, x: number, y: number, w = 40, h = 40) { this.x = x; this.y = y; this.w = w; this.h = h; }
  get name() { return this.obj.name; }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get gliding() { return !!this.glide; }
  glideTo(to: Glide) { this.glide = { ...this.glide, ...to }; }
  touches(o: Inst) { return this.x < o.x + o.w && this.x + this.w > o.x && this.y < o.y + o.h && this.y + this.h > o.y; }
}
interface Finger { inst: Inst | null; x0: number; y0: number; x: number; y: number; t0: number; moved: boolean; dragging: boolean; fired: Set<unknown>; lx: number; ly: number }

class Game {
  width = 800; height = 600; time = 0; dt = 1 / 60;
  // (📌 pinned to the screen: as runtime.ts has it -- a node ticked gui; the screen's own frame)
  onScreen(inst: { obj?: { gui?: boolean } }) { return !!inst.obj?.gui; }
  screenW = 800; screenH = 600;
  vars: Record<string, any> = {};
  instances: Inst[] = [];
  sent: string[] = [];
  solid = new Set<string>();
  roomTiles: { size: number } | undefined = { size: 40 };
  drag = { x: 0, y: 0, dx: 0, dy: 0, startX: 0, startY: 0, active: false, fingers: 0 };
  finger: Finger | null = null;
  queue: { inst: Inst; type: string; finger?: Finger }[] = [];
  cur: Inst | null = null;
  gml = {
    instance_place: (x: number, y: number, t: string) => { const m = this.cur!; const ox = m.x, oy = m.y; m.x = x; m.y = y; const hit = this.all(t).find((i) => i !== m && m.touches(i)) ?? null; m.x = ox; m.y = oy; return hit; },
    place_meeting: (x: number, y: number, t: string) => !!this.gml.instance_place(x, y, t),
  };
  names = new Proxy({}, { has: (_t, k) => typeof k === 'string' && k in this.gml, get: (_t, k) => (this.gml as any)[k] });
  all(names: string) { const want = String(names).split(',').map((n) => n.trim()).filter(Boolean); return this.instances.filter((i) => i.alive && want.includes(i.name)); }
  solidAt(x: number, y: number) { const s = this.roomTiles?.size ?? 40; return this.solid.has(`${Math.floor(x / s)},${Math.floor(y / s)}`); }
  send(message: string, to: Inst) { this.sent.push(`${to.name}:${message}`); for (const ev of to.events) if (ev.def.type === 'message' && ev.def.param === message) this.run(ev.fn, to); }
  run(fn: Fn, inst: Inst) { const was = this.cur; this.cur = inst; try { fn(inst, this, null); } finally { this.cur = was; } }

  /** A copy of a node made (its behaviours' events, then its own; its "When created" run). */
  make(obj: ObjectDef, x: number, y: number, w = 40, h = 40) {
    const inst = new Inst(obj, x, y, w, h);
    inst.events = [...behaviourEvents(obj), ...obj.events].filter((d) => !d.off).map((def) => ({ def, fn: compileEvent(def) }));
    this.instances.push(inst);
    for (const ev of inst.events) if (ev.def.type === 'create') this.run(ev.fn, inst);
    return inst;
  }
  // 👆 a finger, as runtime.ts fingerDown / fingerMove / fingerUp / fingersCancel queue a node's touches (10 px tolerance)
  press(x: number, y: number) {
    const inst = [...this.instances].reverse().find((i) => i.events.some((e) => ['dragStart', 'dragging', 'releaseSelf', 'holdSelf', 'touchCancel'].includes(e.def.type)) && x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h) ?? null;
    this.finger = { inst, x0: x, y0: y, x, y, t0: this.time, moved: false, dragging: false, fired: new Set(), lx: x, ly: y };
    if (inst) this.queue.push({ inst, type: 'pressSelf' });
  }
  move(x: number, y: number) {
    const f = this.finger!;
    f.x = x; f.y = y;
    if (!f.moved && Math.hypot(x - f.x0, y - f.y0) > 10) { f.moved = true; if (f.inst) { f.dragging = true; this.queue.push({ inst: f.inst, type: 'dragStart', finger: f }); } }
  }
  release() { const f = this.finger!; this.finger = null; if (f.inst) { this.queue.push({ inst: f.inst, type: 'releaseSelf' }); if (f.dragging) this.queue.push({ inst: f.inst, type: 'dragEnd', finger: f }); } }
  cancel() { const f = this.finger!; this.finger = null; if (f.inst) this.queue.push({ inst: f.inst, type: 'touchCancel', finger: f }); }
  private dragOf(f: Finger, moved: boolean) {
    Object.assign(this.drag, { x: f.x, y: f.y, startX: f.x0, startY: f.y0, dx: moved ? f.x - f.lx : 0, dy: moved ? f.y - f.ly : 0 });
    if (moved) { f.lx = f.x; f.ly = f.y; }
  }
  /** 🎞 one frame, in runtime.ts update()'s order. */
  frame() {
    this.time += this.dt;
    const now = this.queue; this.queue = [];
    for (const inst of this.instances.slice()) {
      if (!inst.alive) continue;
      // (its glides move on first: here a glide lands at once)
      if (inst.glide) { if (inst.glide.x !== undefined) inst.x = inst.glide.x; if (inst.glide.y !== undefined) inst.y = inst.glide.y; inst.glide = null; }
      for (const ev of inst.events) {
        const t = ev.def.type;
        if (['pressSelf', 'releaseSelf', 'dragStart', 'dragEnd', 'touchCancel'].includes(t)) {
          for (const q of now) if (q.inst === inst && q.type === t) { if (q.finger) this.dragOf(q.finger, false); this.run(ev.fn, inst); }
        } else if (t === 'dragging') {
          const f = this.finger;
          if (f && f.dragging && f.inst === inst) { this.dragOf(f, true); this.run(ev.fn, inst); }
        } else if (t === 'holdSelf') {
          const f = this.finger, sec = Number(ev.def.param) || 0.5;
          if (f && f.inst === inst && !f.moved && this.time - f.t0 >= sec && !f.fired.has(ev)) { f.fired.add(ev); this.dragOf(f, false); this.run(ev.fn, inst); }
        } else if (t === 'step') this.run(ev.fn, inst);
      }
      inst.x += inst.hspeed; inst.y += inst.vspeed;
    }
    for (const inst of this.instances) if (inst.alive) for (const ev of inst.events) if (ev.def.type === 'stepEnd') this.run(ev.fn, inst);
  }
  frames(n: number) { for (let i = 0; i < n; i++) this.frame(); }
  /** Drag from one point to another in a few frames, and let go (and a frame or two after). */
  dragFromTo(x0: number, y0: number, x1: number, y1: number, steps = 6) {
    this.press(x0, y0); this.frame();
    for (let i = 1; i <= steps; i++) { this.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps); this.frame(); }
    this.release(); this.frame(); this.frame();
  }
}
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 0.01, `${what}: ${a} is not ${b}`);

// ---- ✋ Draggable alone
test('play: Draggable -- follows the finger, holding the spot it touched; lifted while held; dropped where let go', () => {
  const g = new Game();
  const obj = node('Piece'); withUse(obj, 'draggable');
  const p = g.make(obj, 100, 100);
  g.press(110, 130); g.frame();
  g.move(125, 130); g.frame(); // past the 10 px tolerance: picked up, and it moves with the finger
  assert.ok(p.dragging, 'held');
  near(p.w, 44, 'lifted: a little bigger'); assert.ok(p.layer >= 1000, 'lifted: over everything');
  near(p.cx, 120 + 15, 'its middle stays where the finger holds it');
  g.move(300, 230); g.frame();
  near(p.cx, 120 + 190, 'across'); near(p.cy, 120 + 100, 'down');
  assert.ok(g.sent.includes('Piece:picked up'));
  g.release(); g.frame();
  assert.ok(!p.dragging); near(p.w, 40, 'its own size again'); assert.equal(p.layer, 0, 'its own layer again');
  near(p.cx, 310, 'stays where it was let go');
  assert.ok(g.sent.includes('Piece:dropped'));
});
test('play: Draggable -- a tap never moves it, and sends nothing', () => {
  const g = new Game();
  const obj = node('Piece'); withUse(obj, 'draggable');
  const p = g.make(obj, 100, 100);
  g.press(120, 120); g.frame(); g.move(124, 123); g.frame(); g.release(); g.frame(); g.frame();
  near(p.x, 100, 'x'); near(p.y, 100, 'y');
  assert.deepEqual(g.sent, []);
});
test('play: Draggable ✊ hold-to-move -- a scroll that starts on it doesn’t move it; held first, it does', () => {
  const g = new Game();
  const obj = node('Piece'); withUse(obj, 'draggable', { start: 'hold', hold: 0.3 });
  const p = g.make(obj, 100, 100);
  g.dragFromTo(120, 120, 300, 300);
  near(p.x, 100, 'a scroll: x'); near(p.y, 100, 'a scroll: y');
  assert.deepEqual(g.sent, [], 'nothing picked up');
  g.press(120, 120); g.frames(20); // held still 1/3 s: picked up (and lifted, before it moves)
  assert.ok(p.dragging, 'picked up by the hold'); near(p.w, 44, 'lifted at the hold');
  g.move(200, 120); g.frame(); g.move(220, 160); g.frame(); g.release(); g.frame();
  near(p.cx, 220, 'x'); near(p.cy, 160, 'y'); near(p.w, 40, 'its own size');
  assert.deepEqual(g.sent, ['Piece:picked up', 'Piece:dropped']);
});
test('play: Draggable -- held and let go without moving: put down where it was, its own size again', () => {
  const g = new Game();
  const obj = node('Piece'); withUse(obj, 'draggable', { start: 'hold' });
  const p = g.make(obj, 100, 100);
  g.press(120, 120); g.frames(30); g.release(); g.frame();
  near(p.x, 100, 'x'); near(p.w, 40, 'w'); assert.equal(p.layer, 0);
  assert.deepEqual(g.sent, ['Piece:picked up', 'Piece:dropped']);
});
test('play: Draggable -- across only, up and down only, kept inside the room', () => {
  for (const [axis, dx, dy] of [['x', 150, 0], ['y', 0, 150]] as const) {
    const g = new Game();
    const obj = node('Piece'); withUse(obj, 'draggable', { axis, lift: false });
    const p = g.make(obj, 100, 100);
    g.dragFromTo(120, 120, 270, 270);
    near(p.x, 100 + dx, `${axis}: x`); near(p.y, 100 + dy, `${axis}: y`);
  }
  const g = new Game();
  const obj = node('Piece'); withUse(obj, 'draggable', { lift: false });
  const p = g.make(obj, 100, 100);
  g.dragFromTo(120, 120, -300, 2000);
  near(p.x, 0, 'kept in at the left'); near(p.y, 600 - 40, 'kept in at the bottom');
  const g2 = new Game();
  const o2 = node('Piece'); withUse(o2, 'draggable', { lift: false, inside: false });
  const p2 = g2.make(o2, 100, 100);
  g2.dragFromTo(120, 120, -300, 120);
  near(p2.x, -300 - 20, 'not kept in: it goes off the room');
});
test('play: Draggable -- its own speed is kept at 0 while held (gravity doesn’t build up)', () => {
  const g = new Game();
  const obj = node('Piece'); withUse(obj, 'draggable', { lift: false });
  const p = g.make(obj, 100, 100);
  p.vspeed = 5;
  g.press(120, 120); g.frame(); g.move(140, 120); g.frame(); g.frame();
  assert.equal(p.vspeed, 0);
});
test('play: Draggable -- let go on a solid tile: back where it was picked up, "can’t go"', () => {
  const g = new Game();
  g.solid.add('5,2'); // the tile at 200..240 across, 80..120 down
  const obj = node('Piece'); withUse(obj, 'draggable');
  const p = g.make(obj, 40, 80);
  g.dragFromTo(60, 100, 220, 100);
  near(p.x, 40, 'back: x'); near(p.y, 80, 'back: y'); near(p.w, 40, 'its own size');
  assert.deepEqual(g.sent, ['Piece:picked up', 'Piece:can\'t go']);
});
test('play: Draggable -- let go touching a node it can’t be on (one of several named): back; elsewhere: stays', () => {
  const g = new Game();
  const obj = node('Piece'); withUse(obj, 'draggable', { notOn: 'Tower, Rock' });
  g.make(node('Rock'), 300, 100);
  const p = g.make(obj, 100, 100);
  g.dragFromTo(120, 120, 310, 125);
  near(p.x, 100, 'back from the Rock');
  g.dragFromTo(120, 120, 220, 125);
  near(p.cx, 220, 'beside it: stays');
  assert.deepEqual(g.sent, ['Piece:picked up', 'Piece:can\'t go', 'Piece:picked up', 'Piece:dropped']);
});
test('play: Draggable 📍 stays -- let go where it can’t go, it stays and says so', () => {
  const g = new Game();
  const obj = node('Piece'); withUse(obj, 'draggable', { notOn: 'Rock', bad: 'stay' });
  g.make(node('Rock'), 300, 100);
  const p = g.make(obj, 100, 100);
  g.dragFromTo(120, 120, 310, 125);
  near(p.cx, 310, 'stays');
  assert.deepEqual(g.sent, ['Piece:picked up', 'Piece:can\'t go']);
});
test('play: Draggable 🧱 never let in -- dragged at a wall, it stops at it (and slides along it)', () => {
  const g = new Game();
  for (let row = 0; row < 15; row++) g.solid.add(`6,${row}`); // a wall from 240 to 280 across
  const obj = node('Piece'); withUse(obj, 'draggable', { bad: 'block', lift: false });
  const p = g.make(obj, 100, 100);
  g.dragFromTo(120, 120, 400, 220, 10);
  assert.ok(p.x + p.w <= 240 + 0.01, `stopped before the wall (its right edge at ${p.x + p.w})`);
  assert.ok(p.x + p.w > 230, `right up to it (${p.x + p.w})`);
  near(p.cy, 220, 'slid down along it');
  assert.ok(g.sent.includes('Piece:dropped'));
});
test('play: Draggable 🧱 -- from a place it can’t be, it moves freely (to get out)', () => {
  const g = new Game();
  g.solid.add('2,2');
  const obj = node('Piece'); withUse(obj, 'draggable', { bad: 'block', lift: false });
  const p = g.make(obj, 80, 80); // right on the solid tile
  g.dragFromTo(100, 100, 300, 300);
  near(p.cx, 300, 'got out');
});
test('play: Draggable -- its touch cancelled: back where it was picked up, its own size', () => {
  const g = new Game();
  const obj = node('Piece'); withUse(obj, 'draggable');
  const p = g.make(obj, 100, 100);
  g.press(120, 120); g.frame(); g.move(200, 200); g.frame(); g.frame();
  g.cancel(); g.frame(); g.frame();
  near(p.x, 100, 'x'); near(p.y, 100, 'y'); near(p.w, 40, 'w'); assert.ok(!p.dragging);
});
test('play: Draggable -- a piece on a 🔲 board is left to its board', () => {
  const g = new Game();
  const obj = node('Piece'); withUse(obj, 'draggable');
  const p = g.make(obj, 100, 100);
  (p as any).onGrid = { col: 0, row: 0 };
  g.dragFromTo(120, 120, 300, 300);
  near(p.x, 100, 'not moved'); assert.deepEqual(g.sent, []);
});
test('play: Draggable -- the events it offers ring (picked up, dropped, can’t go, while dragged)', () => {
  const g = new Game();
  const obj = node('Piece'); const use = withUse(obj, 'draggable', { notOn: 'Rock' });
  for (const o of optionalOf(use)) addOptional(obj, use, o.key);
  // (each offered event: a line of your own under its comment)
  obj.events.forEach((e) => e.actions.push({ block: 'code', args: { code: `self.vars.heard = (self.vars.heard || []).concat(${JSON.stringify(e.param ?? e.type)});` } }));
  g.make(node('Rock'), 300, 100);
  const p = g.make(obj, 100, 100);
  g.dragFromTo(120, 120, 310, 125);
  const heard: string[] = p.vars.heard;
  assert.equal(heard[0], 'picked up');
  assert.ok(heard.includes('dragging'), 'while dragged');
  assert.equal(heard[heard.length - 1], 'can\'t go');
  p.vars.heard = [];
  g.dragFromTo(120, 120, 200, 125);
  assert.equal(p.vars.heard[p.vars.heard.length - 1], 'dropped');
});

// ---- 🧲 Grid snapping alone
test('play: Grid snapping -- as it’s made, onto the middle of its cell (the room’s tiles; a size and an offset of its own)', () => {
  const g = new Game();
  const a = node('A'); withUse(a, 'gridSnap');
  const p = g.make(a, 103, 77); // its middle at 123, 97: over the cell 120..160 across, 80..120 down
  near(p.cx, 140, 'x'); near(p.cy, 100, 'y');
  const b = node('B'); withUse(b, 'gridSnap', { size: 50, offX: 10, offY: -5 });
  const q = g.make(b, 103, 77, 30, 30); // its middle at 118, 92: the cell 110..160 across, 45..95 down
  near(q.cx, 135, 'x'); near(q.cy, 70, 'y');
  const c = node('C'); withUse(c, 'gridSnap', { made: false });
  const r = g.make(c, 103, 77);
  near(r.x, 103, 'not as it’s made');
  g.roomTiles = undefined;
  const d = node('D'); withUse(d, 'gridSnap');
  near(g.make(d, 103, 77).cx, 140, 'a room without tiles: 40 px cells');
});
test('play: Grid snapping -- let go after a drag (your own drag events move it), onto the cell it’s over', () => {
  const g = new Game();
  const obj = node('Piece', [{ type: 'dragging', actions: [{ block: 'moveWithFinger', args: { snap: '' } }] }]);
  withUse(obj, 'gridSnap');
  const p = g.make(obj, 0, 0);
  g.dragFromTo(20, 20, 133, 95);
  near(p.cx, 140, 'x'); near(p.cy, 100, 'y');
});
test('play: Grid snapping 🚫 one per cell -- let go on a taken cell: back where it came from, "cell taken"', () => {
  const g = new Game();
  const obj = node('Piece', [{ type: 'dragging', actions: [{ block: 'moveWithFinger', args: { snap: '' } }] }]);
  withUse(obj, 'gridSnap', { one: true });
  const a = g.make(obj, 0, 0);
  g.make(obj, 120, 0);
  g.frame();
  g.dragFromTo(20, 20, 135, 25);
  near(a.cx, 20, 'back'); near(a.cy, 20, 'back');
  assert.deepEqual(g.sent, ['Piece:cell taken']);
  g.dragFromTo(20, 20, 95, 25);
  near(a.cx, 100, 'a free cell: lands');
  g.dragFromTo(100, 20, 110, 25); // let go on the cell it came from: fine
  near(a.cx, 100, 'its own cell');
  assert.deepEqual(g.sent, ['Piece:cell taken']);
});
test('play: Grid snapping 🚫 -- "taken by" names who takes a cell (blank: its own kind)', () => {
  const g = new Game();
  const obj = node('Piece', [{ type: 'dragging', actions: [{ block: 'moveWithFinger', args: { snap: '' } }] }]);
  withUse(obj, 'gridSnap', { one: true });
  const a = g.make(obj, 0, 0);
  g.make(node('Rook'), 120, 0);
  g.frame();
  g.dragFromTo(20, 20, 135, 25);
  near(a.cx, 140, 'a Rook isn’t its own kind');
  const g2 = new Game();
  const o2 = node('Pawn', [{ type: 'dragging', actions: [{ block: 'moveWithFinger', args: { snap: '' } }] }]);
  withUse(o2, 'gridSnap', { one: true, share: 'Pawn, Rook' });
  const b = g2.make(o2, 0, 0);
  g2.make(node('Rook'), 120, 0);
  g2.frame();
  g2.dragFromTo(20, 20, 135, 25);
  near(b.cx, 20, 'taken by a Rook');
});

// ---- ✋ + 🧲 together, in both orders
for (const order of [['draggable', 'gridSnap'], ['gridSnap', 'draggable']]) {
  const label = order.join(' + ');
  const both = (extra: { drag?: Settings; snap?: Settings } = {}) => {
    const obj = node('Piece');
    for (const id of order) withUse(obj, id, id === 'draggable' ? extra.drag ?? {} : extra.snap ?? {});
    return obj;
  };
  test(`play: ${label} -- dropped between cells: onto the cell its middle is over, then "dropped", its own size`, () => {
    const g = new Game();
    const p = g.make(both(), 0, 0);
    g.dragFromTo(20, 20, 133, 95);
    near(p.cx, 140, 'x'); near(p.cy, 100, 'y'); near(p.w, 40, 'its own size');
    assert.deepEqual(g.sent, ['Piece:picked up', 'Piece:dropped']);
  });
  test(`play: ${label} -- snapped while dragged: on a cell's middle at the end of every frame`, () => {
    const g = new Game();
    const p = g.make(both({ snap: { drag: true } }), 0, 0);
    g.press(20, 20); g.frame();
    for (const [x, y] of [[33, 20], [57, 31], [91, 66], [130, 101]]) {
      g.move(x, y); g.frame();
      near(((p.cx % 40) + 40) % 40, 20, `across, at ${x}`); near(((p.cy % 40) + 40) % 40, 20, `down, at ${y}`);
    }
    g.release(); g.frame();
    near(p.cx, 140, 'x'); near(p.cy, 100, 'y'); near(p.w, 40, 'its own size');
  });
  test(`play: ${label} -- one per cell, let go on a taken cell: back where it was picked up, once, its own size`, () => {
    const g = new Game();
    const p = g.make(both({ snap: { one: true } }), 0, 0);
    g.make(node('Other'), 400, 400);
    const other = g.make(both({ snap: { one: true } }), 120, 80);
    g.frame();
    g.dragFromTo(20, 20, 135, 95);
    near(p.x, 0, 'back: x'); near(p.y, 0, 'back: y'); near(p.w, 40, 'its own size');
    near(other.x, 120, 'the other one stays');
    assert.deepEqual(g.sent, ['Piece:picked up', 'Piece:cell taken', 'Piece:can\'t go']);
  });
  test(`play: ${label} -- snapped onto a cell it can't be on (a solid tile): back where it was picked up`, () => {
    const g = new Game();
    g.solid.add('3,2'); // its middle let go at 118, 100 is over the free cell 2,2 -- snapped there, then let go on 3,2:
    const p = g.make(both(), 0, 0);
    g.dragFromTo(20, 20, 125, 95); // middle over cell 3,2: snapped onto the solid tile
    near(p.x, 0, 'back: x'); near(p.y, 0, 'back: y');
    assert.deepEqual(g.sent, ['Piece:picked up', 'Piece:can\'t go']);
  });
  test(`play: ${label} -- let go clear of a Rock, but snapped onto a cell it touches: back (the check comes after the snap)`, () => {
    const g = new Game();
    g.make(node('Rock'), 156, 116, 4, 4); // a pebble of a Rock in the far corner of the cell 120..160, 80..120
    const p = g.make(both({ drag: { notOn: 'Rock', lift: false } }), 0, 0);
    g.dragFromTo(20, 20, 122, 82); // its middle let go at 122, 82 (its box 102..142, 62..102: clear of the Rock)
    near(p.x, 0, 'back: x'); near(p.y, 0, 'back: y');
    assert.deepEqual(g.sent, ['Piece:picked up', 'Piece:can\'t go']);
  });
  test(`play: ${label} -- hold-to-move: a scroll changes nothing; held, it's dragged and lands on a cell`, () => {
    const g = new Game();
    const p = g.make(both({ drag: { start: 'hold' }, snap: { one: true } }), 0, 0);
    g.dragFromTo(20, 20, 200, 200);
    near(p.x, 0, 'a scroll: x'); near(p.y, 0, 'a scroll: y');
    g.press(20, 20); g.frames(30); g.move(60, 20); g.frame(); g.move(140, 60); g.frame(); g.release(); g.frame(); g.frame();
    near(p.cx, 140, 'x'); near(p.cy, 60, 'y'); near(p.w, 40, 'its own size');
    assert.deepEqual(g.sent, ['Piece:picked up', 'Piece:dropped']);
  });
  test(`play: ${label} -- its touch cancelled mid-drag: back where it was picked up`, () => {
    const g = new Game();
    const p = g.make(both({ snap: { drag: true, one: true } }), 40, 40);
    g.press(60, 60); g.frame(); g.move(150, 150); g.frame(); g.frame();
    g.cancel(); g.frame(); g.frame();
    near(p.x, 40, 'x'); near(p.y, 40, 'y'); near(p.w, 40, 'w');
  });
  test(`play: ${label} -- turned into events, one at a time: it plays the same`, () => {
    for (const turn of [0, 1]) {
      const g = new Game();
      const obj = both({ snap: { one: true } });
      turnIntoEvents(obj, turn);
      const p = g.make(obj, 0, 0);
      g.make(both({ snap: { one: true } }), 120, 80);
      g.frame();
      g.dragFromTo(20, 20, 135, 95);
      near(p.x, 0, `turned ${turn}: back`);
      g.dragFromTo(20, 20, 95, 25);
      near(p.cx, 100, `turned ${turn}: lands`);
    }
  });
}

// ------------------------------------------------------------
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🧲 behaviours: all ${passed} tests passed`);
