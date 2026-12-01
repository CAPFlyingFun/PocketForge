// scripts/test-g-juice.mts
// ------------------------------------------------------------
// ✨ Tests for the Looks & effects behaviours -- 🎈 Bob & sway, 💓 Pulse, ✨ Flash & fade, 📳 Shake, 🎬 Tween --
// without a browser:  npx tsx scripts/test-g-juice.mts
//
//  1. COMPILE: every one, at its defaults and at edge settings (every choice, every tick box both ways, numbers at
//     their ends, blank and not numbers, messages with spaces and quotes, checks in code), makes events whose code
//     compiles the way runtime.ts compile() compiles it (the same wrapper) -- and so does every event it offers.
//  2. TURN INTO EVENTS: the events put in the node are the ones the game ran, in its group, ahead of the node's own.
//  3. PLAY: run against a stand-in for the game's frame as INTEGRATION.md makes it (each copy's self.look started at
//     nothing every frame, then its events, "Every frame, last", destroyed copies fading out) -- what each one does,
//     that it never moves where a copy is (x, y, w, h), that they stack in ANY order, that one switched off (or
//     held still) leaves nothing behind, and alongside ✋ Draggable and 🧲 Grid snapping.
//  4. THE REAL GAME: runtime.ts with INTEGRATION.md's two changes (applied to a copy of src/ while they aren't in it
//     yet; each Find found exactly once) played headless on a stand-in canvas that keeps its transform: where each
//     kind of node (emoji, picture, sprite sheet, 3D model) is really drawn, pinned ones too, round its pivot, the
//     tint's pass, a destroyed copy fading out while it's gone from the game, and the Tween's easings against 🎞 Glide's.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import * as registry from '../src/behaviours/index.ts';
import {
  BEHAVIOUR_MAP, addBehaviour, addOptional, behaviourEvents, eventsOf, hasOptional, optionalOf, removeBehaviour,
  setOff, setSetting, settingsOf, shownSettings, summaryOf, turnIntoEvents, usesOf, warnOf,
  type BehaviourDef, type BehaviourUse, type Settings,
} from '../src/behaviours/index.ts';
import { bobSway } from '../src/behaviours/bobSway.ts';
import { pulse } from '../src/behaviours/pulse.ts';
import { flashFade } from '../src/behaviours/flashFade.ts';
import { shake } from '../src/behaviours/shake.ts';
import { tween } from '../src/behaviours/tween.ts';

// (until the lead adds them to BEHAVIOURS: added here the same way, so the framework's own functions find them)
const MINE: BehaviourDef[] = [bobSway, pulse, flashFade, shake, tween];
for (const d of MINE) if (!BEHAVIOUR_MAP[d.id]) { registry.BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message.split('\n').join('\n   ')}`); }
}
const near = (a: number, b: number, what: string, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} is not ${b}`);

// ------------------------------------------------------------
// The runtime's wrapper round an event's code (runtime.ts compile())
// ------------------------------------------------------------
type Fn = (self: unknown, game: unknown, other: unknown) => void;
function compileEvent(def: EventDef): Fn {
  const body = `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
  return new Function('self', 'game', 'other', body) as Fn;
}

const SPRITES: Record<string, ObjectDef['sprite']> = {
  emoji: { shape: 'emoji', emoji: '🪙', color: '#fff', w: 40, h: 40 },
  image: { shape: 'image', assetId: 'pic', color: '#fff', w: 40, h: 40 },
  sheet: { shape: 'sheet', assetId: 'sheet', color: '#fff', w: 40, h: 40, sheet: { frameW: 16, frameH: 16, cols: 4, rows: 1, directions: 1, fps: 8, anims: [{ name: 'walk', frames: 4, row: 0 }] } } as ObjectDef['sprite'],
  model: { shape: 'model', color: '#fff', w: 40, h: 60, model: { name: 'Bug' } } as ObjectDef['sprite'],
};
const node = (name: string, events: EventDef[] = [], extra: Partial<ObjectDef> = {}): ObjectDef =>
  ({ id: 'o-' + name, name, sprite: SPRITES.emoji, events, ...extra });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  assert.ok(use, `${id} added`);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

// ============================================================
// 1. COMPILE
// ============================================================
/** Settings to try for a behaviour: its defaults, then each setting at each of its edge values on its own, then some together. */
function settingsToTry(def: BehaviourDef): Settings[] {
  const out: Settings[] = [{}];
  for (const s of def.settings) {
    const vals: Settings[string][] =
      s.kind === 'bool' ? [true, false]
        : s.kind === 'choice' ? (s.options ?? []).map(([v]) => v)
          : s.kind === 'number' ? ['', 0, -5, 0.05, 3.25, 99999, -99999, s.min ?? 1, s.max ?? 100, 'abc']
            : s.kind === 'expr' ? ['', 'true', 'hp < 3', 'hp < 3;', '!self.dragging', 'game.vars.mood === "it\'s fine"', 'a ? b : c']
              : s.kind === 'color' ? ['', '#ff3b3b', '#fff', 'red', 'x']
                : ['', 'hurt', 'hurt, hit', ' , hurt ,, hit, hurt ', 'it\'s "hit"', 'tapped'];
    for (const v of vals) out.push({ [s.key]: v });
  }
  const all: Settings = {}, none: Settings = {};
  for (const s of def.settings) if (s.kind === 'bool') { all[s.key] = true; none[s.key] = false; }
  out.push(all, none);
  const choices = def.settings.filter((s) => s.kind === 'choice');
  // every pair of two choices' options together (Flash & fade: how × …; Tween: start × way × repeat × ease, in pairs)
  for (let i = 0; i < choices.length; i++) for (let j = i + 1; j < choices.length; j++)
    for (const [a] of choices[i].options ?? []) for (const [b] of choices[j].options ?? []) out.push({ [choices[i].key]: a, [choices[j].key]: b, ...none });
  return out;
}

for (const def of MINE) {
  for (const s of settingsToTry(def)) {
    await test(`compile: ${def.id} ${JSON.stringify(s)}`, () => {
      const obj = node('Piece');
      const use = withUse(obj, def.id, s);
      const evs = eventsOf(use, obj);
      assert.ok(evs.length > 0 || warnOf(use, obj), 'it makes events (or says why it does nothing)');
      for (const ev of evs) {
        assert.equal(ev.group, def.name, 'each event is in the behaviour’s group');
        try { compileEvent(ev); } catch (err) { throw new Error(`${ev.type}: ${(err as Error).message}\n${eventToCode(ev)}`); }
        for (const a of ev.actions) if (a.block === 'code') {
          const c = String(a.args.code);
          assert.ok(!/\bvar\s/.test(c), `${ev.type}: no var`);
          assert.ok(!/^return\b/m.test(c), `${ev.type}: no return at the top`);
          // (what it keeps about a copy is in one self.vars._name; its look is only ever added to)
          assert.ok(!/self\.look\.\w+\s*=[^=]/.test(c.replace(/self\.look\.(tint|tintK)\s*=/g, '')), `${ev.type}: the look is added to (+= / *=), never set`);
        }
      }
      assert.ok(summaryOf(use).length > 0, 'a summary');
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

// ============================================================
// The framework's side of them
// ============================================================
await test('framework: all five in the ✨ Looks & effects group, each with words, help and an icon', () => {
  for (const d of MINE) {
    assert.equal(d.group, '✨ Looks & effects');
    assert.ok(registry.BEHAVIOUR_GROUPS.includes(d.group));
    assert.ok(d.words && d.help.length >= 3 && d.icon && d.what, d.id);
    for (const s of d.settings) if (s.kind === 'number') assert.ok(s.min !== undefined && s.max !== undefined, `${d.id}.${s.key}: a smallest and a biggest`);
    for (const s of d.settings) if (s.kind === 'choice') assert.ok((s.options ?? []).every(([, l]) => /^\P{L}/u.test(l)), `${d.id}.${s.key}: each choice starts with an emoji`);
  }
  assert.deepEqual(registry.findBehaviours('shake').map((b) => b.id), ['shake']);
  assert.ok(registry.findBehaviours('heartbeat').some((b) => b.id === 'pulse'));
  assert.ok(registry.findBehaviours('fade').some((b) => b.id === 'flashFade'));
  assert.ok(registry.findBehaviours('pop in').some((b) => b.id === 'tween'));
  assert.ok(registry.findBehaviours('float').some((b) => b.id === 'bobSway'));
});
await test('framework: numbers kept between their ends; left at a default, nothing kept', () => {
  const obj = node('Piece');
  const b = withUse(obj, 'bobSway');
  setSetting(b, 'bob', 6); setSetting(b, 'random', true);
  assert.deepEqual(b.settings, {});
  setSetting(b, 'rock', '500');
  assert.equal(b.settings.rock, 90, 'kept to its biggest');
  setSetting(b, 'seconds', '0');
  assert.equal(b.settings.seconds, 0.2, 'kept to its smallest');
  const t = withUse(obj, 'tween');
  setSetting(t, 'alpha', '-3');
  assert.equal(t.settings.alpha, 0, 'kept to its smallest');
  setSetting(t, 'alpha', '7');
  assert.equal(t.settings.alpha, undefined, 'kept to its biggest: its default, so nothing kept');
});
await test('framework: settings shown only when they mean something', () => {
  const obj = node('Piece');
  const f = withUse(obj, 'flashFade');
  const shown = () => shownSettings(f).map((s) => s.key);
  assert.ok(shown().includes('rate') && !shown().includes('colour'), 'blinking: how often, no colour');
  setSetting(f, 'how', 'flash');
  assert.ok(shown().includes('colour') && !shown().includes('rate'), 'a flash: its colour, not how often');
  setSetting(f, 'how', 'flicker');
  assert.ok(shown().includes('colour') && shown().includes('rate'));
  setSetting(f, 'message', '');
  assert.ok(!shown().includes('seconds') && !shown().includes('how') && !shown().includes('colour'), 'no message: nothing about blinking');
  const t = withUse(obj, 'tween');
  assert.ok(!shownSettings(t).some((s) => s.key === 'message'), 'as it’s made: no message');
  setSetting(t, 'start', 'message');
  assert.ok(shownSettings(t).some((s) => s.key === 'message'));
});
await test('framework: what the card warns about', () => {
  const o = node('Piece');
  assert.equal(warnOf(withUse(o, 'bobSway'), o), null);
  assert.match(warnOf(withUse(node('P'), 'bobSway', { bob: 0, rock: 0, side: 0 }), o) ?? '', /doesn’t move/);
  assert.match(warnOf(withUse(node('P'), 'pulse', { grow: 0 }), o) ?? '', /doesn’t grow/);
  assert.match(warnOf(withUse(node('P'), 'flashFade', { fadeIn: 0, fadeOut: 0, message: '' }), o) ?? '', /does nothing/);
  assert.match(warnOf(withUse(node('P'), 'shake', { message: '' }), o) ?? '', /never shakes/);
  assert.match(warnOf(withUse(node('P'), 'shake', { strength: 0 }), o) ?? '', /doesn’t shake/);
  assert.equal(warnOf(withUse(node('P'), 'shake', { strength: 0, camera: 5 }), o), null, 'the camera alone is a shake');
  assert.match(warnOf(withUse(node('P'), 'tween', { size: 1 }), o) ?? '', /doesn’t change anything/);
  assert.match(warnOf(withUse(node('P'), 'tween', { start: 'message', message: ' , ' }), o) ?? '', /never starts/);
});
await test('framework: one event for each message ("hurt, hit": two), each name once, trimmed', () => {
  const o = node('Piece');
  const use = withUse(o, 'shake', { message: ' hurt ,hit,, hurt ' });
  assert.deepEqual(eventsOf(use, o).filter((e) => e.type === 'message').map((e) => e.param), ['hurt', 'hit']);
  const f = withUse(o, 'flashFade', { message: 'ouch' });
  assert.deepEqual(eventsOf(f, o).filter((e) => e.type === 'message').map((e) => e.param), ['ouch']);
});
await test('framework: the same events for every kind of node (emoji, picture, sprite sheet, 3D model)', () => {
  for (const d of MINE) {
    const made = Object.values(SPRITES).map((sprite) => { const o = node('Piece', [], { sprite }); return JSON.stringify(eventsOf(withUse(o, d.id), o)); });
    assert.ok(made.every((m) => m === made[0]), d.id);
  }
});

// ============================================================
// 2. TURN INTO EVENTS
// ============================================================
const strip = (e: EventDef) => ({ type: e.type, param: e.param, actions: e.actions });
const NOT_DEFAULT: Record<string, Settings> = {
  bobSway: { side: 8, random: false, when: 'hp < 3' },
  pulse: { style: 'heart', how: 'squash', calm: false },
  flashFade: { how: 'flash', colour: '#ff0000', message: 'hurt, hit' },
  shake: { camera: 4, how: 'turn' },
  tween: { start: 'both', message: 'tapped', way: 'to', size: 1.3, repeat: 'back', ease: 'bounce', wait: 0.2 },
};
for (const def of MINE) {
  await test(`turn into events: ${def.id} -- the same events, in its group, ahead of the node's own`, () => {
    const own: EventDef = { type: 'step', actions: [{ block: 'addScore', args: { amount: 1 } }] };
    const obj = node('Piece', [own]);
    withUse(obj, def.id, NOT_DEFAULT[def.id]);
    const ran = behaviourEvents(obj);
    const put = turnIntoEvents(obj, 0);
    assert.deepEqual(put.map(strip), ran.map(strip), 'the same events, the same order');
    assert.ok(put.every((e) => e.group === def.name));
    assert.equal(usesOf(obj).length, 0, 'the behaviour is gone');
    assert.equal(behaviourEvents(obj).length, 0, 'so it doesn’t run twice');
    assert.deepEqual(obj.events.slice(0, put.length), put, 'they go first');
    assert.equal(obj.events[obj.events.length - 1], own);
    for (const e of put) compileEvent(e);
  });
}
await test('turn into events: off stays off', () => {
  const obj = node('Piece');
  const use = withUse(obj, 'pulse');
  setOff(use, true);
  assert.ok(turnIntoEvents(obj, 0).every((e) => e.off === true));
});

// ============================================================
// 3. PLAY: a stand-in for runtime.ts's frame, with INTEGRATION.md's look and fading out
// ============================================================
/** runtime.ts noise1: smooth 1D noise, -1..1 (copied: what self.noise is made of). */
function noise1(t: number): number {
  const i = Math.floor(t), f = t - i;
  const g = (n: number) => { let h = (n | 0) * 374761393; h = (h ^ (h >>> 13)) * 1274126177; h ^= h >>> 16; return ((h & 0xffff) / 0x8000) - 1; };
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return Math.max(-1, Math.min(1, (g(i) * f * (1 - u) + g(i + 1) * (f - 1) * u) * 2));
}
const NEUTRAL = { x: 0, y: 0, sx: 1, sy: 1, turn: 0, alpha: 1, tint: '', tintK: 0 };
type Look = typeof NEUTRAL;
let nextId = 1;
class Inst {
  id = nextId++;
  x: number; y: number; w: number; h: number;
  hspeed = 0; vspeed = 0; layer = 0; alpha = 1; age = 0;
  alive = true; visible = true; dragging = false; onGrid = null;
  vars: Record<string, any> = {};
  look: Look = { ...NEUTRAL };
  fadeOut = 0;
  readonly noiseSeed: number;
  glide: { x?: number; y?: number } | null = null;
  events: { def: EventDef; fn: Fn }[] = [];
  constructor(public obj: ObjectDef, x: number, y: number, public game: Game, w = 40, h = 40) {
    this.x = x; this.y = y; this.w = w; this.h = h;
    this.noiseSeed = (this.id * 97.31) % 1000;
  }
  get name() { return this.obj.name; }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get gliding() { return !!this.glide; }
  glideTo(to: { x?: number; y?: number }) { this.glide = { ...this.glide, ...to }; }
  noise(min = -1, max = 1, speed = 1, lane = 0) { return min + (noise1(this.game.time * speed + this.noiseSeed + lane * 131.7) * 0.5 + 0.5) * (max - min); }
  destroy() { this.alive = false; }
  /** (INTEGRATION.md change 1: its look starts each frame at nothing) */
  beginFrame() { Object.assign(this.look, NEUTRAL); }
  touches(o: Inst) { return this.x < o.x + o.w && this.x + this.w > o.x && this.y < o.y + o.h && this.y + this.h > o.y; }
}
interface Finger { inst: Inst | null; x0: number; y0: number; x: number; y: number; t0: number; moved: boolean; dragging: boolean; lx: number; ly: number }
class Game {
  width = 800; height = 600; time = 0; dt = 1 / 60;
  // (📌 pinned to the screen: as runtime.ts has it -- a node ticked gui; the screen's own frame)
  onScreen(inst: { obj?: { gui?: boolean } }) { return !!inst.obj?.gui; }
  screenW = 800; screenH = 600;
  vars: Record<string, any> = {};
  instances: Inst[] = [];
  sent: string[] = [];
  shakes: [number, number][] = [];
  /** (INTEGRATION.md change 2: destroyed copies whose picture fades out) */
  fading: { inst: Inst; at: number; alpha: number }[] = [];
  roomTiles = { size: 40 };
  drag = { x: 0, y: 0, dx: 0, dy: 0, startX: 0, startY: 0, active: false, fingers: 0 };
  finger: Finger | null = null;
  queue: { inst: Inst; type: string; finger?: Finger }[] = [];
  camera = { shake: (strength: number, seconds: number) => { this.shakes.push([strength, seconds]); } };
  names = new Proxy({}, { has: () => false });
  all(names: string) { const want = String(names).split(',').map((n) => n.trim()); return this.instances.filter((i) => i.alive && want.includes(i.name)); }
  solidAt() { return false; }
  send(message: string, to: Inst) { this.sent.push(`${to.name}:${message}`); for (const ev of to.events) if (ev.def.type === 'message' && ev.def.param === message) ev.fn(to, this, null); }
  make(obj: ObjectDef, x: number, y: number, w = 40, h = 40) {
    const inst = new Inst(obj, x, y, this, w, h);
    inst.events = [...behaviourEvents(obj), ...obj.events].filter((d) => !d.off).map((def) => ({ def, fn: compileEvent(def) }));
    this.instances.push(inst);
    for (const ev of inst.events) if (ev.def.type === 'create') ev.fn(inst, this, null);
    return inst;
  }
  press(x: number, y: number) {
    const inst = [...this.instances].reverse().find((i) => i.events.some((e) => ['dragStart', 'dragging', 'releaseSelf', 'holdSelf'].includes(e.def.type)) && x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h) ?? null;
    this.finger = { inst, x0: x, y0: y, x, y, t0: this.time, moved: false, dragging: false, lx: x, ly: y };
  }
  move(x: number, y: number) {
    const f = this.finger!;
    f.x = x; f.y = y;
    if (!f.moved && Math.hypot(x - f.x0, y - f.y0) > 10) { f.moved = true; if (f.inst) { f.dragging = true; this.queue.push({ inst: f.inst, type: 'dragStart', finger: f }); } }
  }
  release() { const f = this.finger!; this.finger = null; if (f.inst) this.queue.push({ inst: f.inst, type: 'releaseSelf' }); }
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
      inst.age += this.dt;
      if (inst.glide) { if (inst.glide.x !== undefined) inst.x = inst.glide.x; if (inst.glide.y !== undefined) inst.y = inst.glide.y; inst.glide = null; }
      for (const ev of inst.events) {
        const t = ev.def.type;
        if (t === 'releaseSelf' || t === 'dragStart') { for (const q of now) if (q.inst === inst && q.type === t) { if (q.finger) this.dragOf(q.finger, false); ev.fn(inst, this, null); } }
        else if (t === 'dragging') { const f = this.finger; if (f && f.dragging && f.inst === inst) { this.dragOf(f, true); ev.fn(inst, this, null); } }
        else if (t === 'step') ev.fn(inst, this, null);
      }
    }
    for (const inst of this.instances) if (inst.alive) for (const ev of inst.events) if (ev.def.type === 'stepEnd') ev.fn(inst, this, null);
    for (const inst of this.instances) if (!inst.alive) for (const ev of inst.events) if (ev.def.type === 'destroyed') ev.fn(inst, this, null);
    this.fading = this.fading.filter((f) => this.time - f.at < f.inst.fadeOut);
    for (const i of this.instances) if (!i.alive && i.fadeOut > 0 && i.visible) this.fading.push({ inst: i, at: this.time, alpha: i.look.alpha });
    this.instances = this.instances.filter((i) => i.alive);
  }
  frames(n: number, each?: () => void) { for (let i = 0; i < n; i++) { this.frame(); each?.(); } }
  /** How solid a fading copy is drawn now (runtime.ts fadingNow), or null: it isn't drawn. */
  fadingAlpha(inst: Inst) { const f = this.fading.find((x) => x.inst === inst); return f ? f.alpha * (1 - (this.time - f.at) / inst.fadeOut) : null; }
}
/** A copy's place and size: the look effects must never touch them. */
const box = (p: Inst) => `${p.x},${p.y},${p.w},${p.h}`;
const sameLook = (a: Look, b: Look, what: string, eps = 1e-9) => {
  for (const k of ['x', 'y', 'sx', 'sy', 'turn', 'alpha', 'tintK'] as const) near(a[k], b[k], `${what} ${k}`, eps);
  assert.equal(a.tint, b.tint, `${what} tint`);
};
const TAU = Math.PI * 2;

// ---- 🎈 Bob & sway
await test('play: Bob & sway -- floats 6 px and rocks 4° on a sine, a quarter apart; never where it is', () => {
  const g = new Game();
  const o = node('Balloon'); withUse(o, 'bobSway', { random: false });
  const p = g.make(o, 100, 100);
  let top = 0, bottom = 0;
  g.frames(240, () => {
    const t = (g.time / 2) * TAU;
    near(p.look.y, Math.sin(t) * 6, `y at ${g.time.toFixed(2)}`);
    near(p.look.turn, Math.cos(t) * 4, `turn at ${g.time.toFixed(2)}`);
    near(p.look.x, 0, 'no drift'); near(p.look.sx, 1, 'its own size');
    top = Math.min(top, p.look.y); bottom = Math.max(bottom, p.look.y);
    assert.equal(box(p), '100,100,40,40', 'where it is, and its size, never change');
  });
  assert.ok(top < -5.9 && bottom > 5.9, `the whole float: ${top}..${bottom}`);
});
await test('play: Bob & sway -- its look doesn’t build up (it starts at nothing each frame)', () => {
  const g = new Game();
  const o = node('Balloon'); withUse(o, 'bobSway', { side: 10 });
  const p = g.make(o, 100, 100);
  g.frames(3600, () => assert.ok(Math.abs(p.look.y) <= 6 + 1e-9 && Math.abs(p.look.x) <= 10 + 1e-9 && Math.abs(p.look.turn) <= 4 + 1e-9));
});
await test('play: Bob & sway -- each copy at its own moment (a crowd isn’t in step); untick it: all together', () => {
  const g = new Game();
  const crowd = node('Fish'); withUse(crowd, 'bobSway');
  const a = g.make(crowd, 0, 0), b = g.make(crowd, 50, 0), c = g.make(crowd, 100, 0);
  g.frames(10);
  assert.ok(new Set([a.look.y, b.look.y, c.look.y].map((v) => v.toFixed(6))).size === 3, 'three different places in the float');
  const g2 = new Game();
  const row = node('Fish'); withUse(row, 'bobSway', { random: false });
  const d = g2.make(row, 0, 0), e = g2.make(row, 50, 0);
  g2.frames(10);
  near(d.look.y, e.look.y, 'in step'); near(d.look.turn, e.look.turn, 'in step');
});
await test('play: Bob & sway -- drifts side to side half as fast; one float takes its seconds', () => {
  const g = new Game();
  const o = node('Ghost'); withUse(o, 'bobSway', { random: false, side: 10, rock: 0, seconds: 4 });
  const p = g.make(o, 0, 0);
  g.frames(300, () => {
    const t = (g.time / 4) * TAU;
    near(p.look.y, Math.sin(t) * 6, 'y'); near(p.look.x, Math.sin(t / 2) * 10, 'x'); near(p.look.turn, 0, 'no rock');
  });
});
await test('play: Bob & sway -- holds still while it’s dragged (eases out to nothing), and floats again once let go', () => {
  const g = new Game();
  const o = node('Balloon'); withUse(o, 'bobSway');
  const p = g.make(o, 100, 100);
  g.frames(30);
  p.dragging = true;
  g.frame();
  assert.ok(p.vars._bob.k < 1 && p.vars._bob.k > 0.5, 'easing out, not at once');
  g.frames(90);
  sameLook(p.look, NEUTRAL, 'held: exactly as it is');
  assert.equal(p.vars._bob.k, 0);
  p.dragging = false;
  g.frames(90);
  assert.equal(p.vars._bob.k, 1, 'all of it again');
  near(p.look.y, Math.sin((g.time / 2 + p.vars._bob.at) * TAU) * 6, 'floating again');
  const g2 = new Game();
  const free = node('Balloon'); withUse(free, 'bobSway', { calm: false, random: false });
  const q = g2.make(free, 0, 0);
  q.dragging = true;
  g2.frames(45);
  near(q.look.y, Math.sin((g2.time / 2) * TAU) * 6, 'not held still: it floats while dragged');
});
await test('play: Bob & sway -- only while a check is true (hp < 3)', () => {
  const g = new Game();
  const o = node('Heart'); withUse(o, 'bobSway', { when: 'hp < 3', random: false });
  const p = g.make(o, 0, 0);
  p.vars.hp = 5;
  g.frames(90);
  sameLook(p.look, NEUTRAL, 'hp 5: still');
  p.vars.hp = 1;
  g.frames(90);
  near(p.look.y, Math.sin((g.time / 2) * TAU) * 6, 'hp 1: floating');
});

// ---- 💓 Pulse
await test('play: Pulse -- breathes from its own size to 10% bigger and back, once a second, evenly', () => {
  const g = new Game();
  const o = node('Coin'); withUse(o, 'pulse', { random: false });
  const p = g.make(o, 100, 100);
  let lo = 9, hi = 0;
  g.frames(180, () => {
    const f = g.time - Math.floor(g.time);
    near(p.look.sx, 1 + 0.1 * (0.5 - 0.5 * Math.cos(f * TAU)), `at ${g.time.toFixed(2)}`);
    near(p.look.sy, p.look.sx, 'evenly');
    lo = Math.min(lo, p.look.sx); hi = Math.max(hi, p.look.sx);
    assert.equal(box(p), '100,100,40,40');
  });
  assert.ok(lo >= 1 - 1e-9 && lo < 1.001, `never smaller than its own size (${lo})`);
  assert.ok(hi > 1.099 && hi <= 1.1 + 1e-9, `10% at the most (${hi})`);
});
await test('play: Pulse -- a heartbeat: two beats, then a rest; a pop: one quick one, then a rest', () => {
  const peaks = (style: string) => {
    const g = new Game();
    const o = node('Heart'); withUse(o, 'pulse', { random: false, style, grow: 20, seconds: 1 });
    const p = g.make(o, 0, 0);
    g.frames(60); // (from its second pulse: a whole one)
    const xs: number[] = [];
    g.frames(60, () => xs.push(p.look.sx));
    let n = 0;
    for (let i = 1; i < xs.length - 1; i++) if (xs[i] > xs[i - 1] && xs[i] >= xs[i + 1] && xs[i] > 1.05) n++;
    const resting = xs.filter((v) => v === 1).length;
    return { n, resting };
  };
  const h = peaks('heart'), q = peaks('pop'), b = peaks('breathe');
  assert.equal(h.n, 2, 'a heartbeat: two beats');
  assert.ok(h.resting > 30, `…then a rest (${h.resting} of 60 frames its own size)`);
  assert.equal(q.n, 1, 'a pop: one');
  assert.ok(q.resting > 40, `…then a rest (${q.resting})`);
  assert.equal(b.n, 1); assert.ok(b.resting < 3, 'breathing never rests');
});
await test('play: Pulse -- taller only, wider only, squash & stretch (it keeps its area)', () => {
  for (const how of ['tall', 'wide', 'squash'] as const) {
    const g = new Game();
    const o = node('Jelly'); withUse(o, 'pulse', { random: false, how, grow: 30 });
    const p = g.make(o, 0, 0);
    let most = 0;
    g.frames(120, () => {
      if (how === 'tall') near(p.look.sx, 1, 'tall: as wide as ever');
      if (how === 'wide') near(p.look.sy, 1, 'wide: as tall as ever');
      if (how === 'squash') { near(p.look.sx * p.look.sy, 1, 'squash: its area kept'); assert.ok(p.look.sy >= 1 - 1e-9); }
      most = Math.max(most, how === 'wide' ? p.look.sx : p.look.sy);
    });
    assert.ok(most > 1.29, `${how}: grows 30% (${most})`);
  }
});
await test('play: Pulse -- 📨 "beat" once as each pulse starts (none while it’s held still)', () => {
  const g = new Game();
  const o = node('Heart'); withUse(o, 'pulse', { random: false });
  const p = g.make(o, 0, 0);
  g.frames(Math.round(3.5 * 60));
  assert.equal(g.sent.filter((m) => m === 'Heart:beat').length, 3, 'beats at 1, 2 and 3 s');
  p.dragging = true;
  g.frames(180);
  assert.equal(g.sent.filter((m) => m === 'Heart:beat').length, 3, 'held: no beats');
  sameLook(p.look, NEUTRAL, 'held: its own size');
});

// ---- ✨ Flash & fade
await test('play: Flash & fade -- see-through as it’s made, solid by 0.3 s, then 📨 "faded in" once', () => {
  const g = new Game();
  const o = node('Ghost'); withUse(o, 'flashFade');
  const p = g.make(o, 0, 0);
  near(p.look.alpha, 0, 'the frame it’s made');
  g.frames(9);
  near(p.look.alpha, 9 / 60 / 0.3, 'half-way at 0.15 s', 1e-9);
  g.frames(12);
  near(p.look.alpha, 1, 'solid at 0.35 s');
  g.frames(60);
  assert.deepEqual(g.sent, ['Ghost:faded in']);
  assert.equal(p.alpha, 1, 'its own alpha is never touched');
});
await test('play: Flash & fade -- destroyed, it’s gone from the game at once, its picture fading out over 0.3 s', () => {
  const g = new Game();
  const o = node('Enemy', [{ type: 'destroyed', actions: [{ block: 'code', args: { code: 'game.vars.gone = (game.vars.gone || 0) + 1;' } }] }]);
  withUse(o, 'flashFade', { fadeIn: 0 });
  const p = g.make(o, 0, 0);
  g.frames(10);
  assert.equal(p.fadeOut, 0.3);
  p.destroy();
  g.frame();
  assert.equal(g.vars.gone, 1, 'its "When destroyed" rang');
  assert.equal(g.all('Enemy').length, 0, 'gone from the game: not counted, nothing touches it');
  assert.equal(g.instances.includes(p), false);
  const seen: number[] = [];
  for (let i = 0; i < 30; i++) { const a = g.fadingAlpha(p); if (a !== null) seen.push(a); g.frame(); }
  assert.ok(seen.length >= 17 && seen.length <= 19, `drawn for 0.3 s (${seen.length} frames)`);
  assert.ok(seen.every((a, i) => i === 0 || a < seen[i - 1]), 'fading');
  assert.equal(g.fadingAlpha(p), null, 'then not drawn at all');
  const plain = g.make(node('Rock'), 0, 0);
  plain.destroy(); g.frame();
  assert.equal(g.fadingAlpha(plain), null, 'a copy without it goes at once, as always');
});
await test('play: Flash & fade -- "hurt": it blinks see-through 10 times a second for 1 s, then 📨 "blinked"; each "hurt" starts it again', () => {
  const g = new Game();
  const o = node('Hero'); withUse(o, 'flashFade', { fadeIn: 0 });
  const p = g.make(o, 0, 0);
  g.frames(5);
  g.send('hurt', p);
  const seq: number[] = [];
  g.frames(30, () => seq.push(p.look.alpha));
  assert.ok(seq.every((a) => a === 1 || Math.abs(a - 0.15) < 1e-9), 'solid or see-through');
  let changes = 0;
  for (let i = 1; i < seq.length; i++) if (seq[i] !== seq[i - 1]) changes++;
  assert.ok(changes >= 9 && changes <= 11, `blinks: ${changes} changes in half a second`);
  g.send('hurt', p); // again, half-way: a whole second from now
  g.frames(50);
  assert.ok(!g.sent.includes('Hero:blinked'), 'not over yet');
  g.frames(20);
  near(p.look.alpha, 1, 'solid again');
  assert.equal(g.sent.filter((m) => m === 'Hero:blinked').length, 1, '📨 blinked once');
});
await test('play: Flash & fade -- a flash of colour, fading back; on and off in a colour; on several messages', () => {
  const g = new Game();
  const o = node('Hero'); withUse(o, 'flashFade', { fadeIn: 0, how: 'flash', colour: '#ff0000', seconds: 0.5, message: 'hurt, hit' });
  const p = g.make(o, 0, 0);
  g.frame();
  g.send('hit', p);
  g.frame();
  assert.equal(p.look.tint, '#ff0000'); assert.ok(p.look.tintK > 0.9, 'all in red as it starts');
  let last = p.look.tintK;
  g.frames(25, () => { assert.ok(p.look.tintK <= last); last = p.look.tintK; });
  g.frames(10);
  sameLook(p.look, NEUTRAL, 'its own colours again');
  const g2 = new Game();
  const f = node('Hero'); withUse(f, 'flashFade', { fadeIn: 0, how: 'flicker', colour: '#ffffff', rate: 5 });
  const q = g2.make(f, 0, 0);
  g2.send('hurt', q);
  const on: boolean[] = [];
  g2.frames(54, () => on.push(q.look.tintK === 1 && q.look.tint === '#ffffff'));
  let flips = 0;
  for (let i = 1; i < on.length; i++) if (on[i] !== on[i - 1]) flips++;
  assert.ok(on[0] && flips >= 8 && flips <= 10, `flickers 5 times a second (${flips} flips in 0.9 s)`);
  near(q.look.alpha, 1, 'flickering in a colour, it stays solid');
});

// ---- 📳 Shake
await test('play: Shake -- still until "hurt"; then shakes every way, hard at first, dying down to nothing by 0.3 s', () => {
  const g = new Game();
  const o = node('Crate'); withUse(o, 'shake');
  const p = g.make(o, 100, 100);
  g.frames(20, () => sameLook(p.look, NEUTRAL, 'still'));
  g.send('hurt', p);
  const first: number[] = [], second: number[] = [];
  let xs = 0, ys = 0;
  g.frames(18, () => {
    const d = Math.hypot(p.look.x, p.look.y);
    (first.length < 9 ? first : second).push(d);
    if (p.look.x) xs++; if (p.look.y) ys++;
    assert.ok(Math.abs(p.look.x) <= 6 && Math.abs(p.look.y) <= 6, 'no harder than 6 px');
    assert.equal(box(p), '100,100,40,40', 'never moves where it is');
  });
  assert.ok(xs > 10 && ys > 10, 'every way');
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  assert.ok(mean(first) > mean(second), `dying down (${mean(first).toFixed(2)} then ${mean(second).toFixed(2)})`);
  g.frames(2);
  sameLook(p.look, NEUTRAL, 'over');
});
await test('play: Shake -- "hit" too; side to side, up and down, a wobble; the camera with it', () => {
  for (const how of ['x', 'y', 'turn'] as const) {
    const g = new Game();
    const o = node('Crate'); withUse(o, 'shake', { how, camera: 4 });
    const p = g.make(o, 0, 0);
    g.send('hit', p);
    let moved = 0;
    g.frames(10, () => {
      if (how === 'x') { near(p.look.y, 0, 'x only'); near(p.look.turn, 0, 'x only'); if (p.look.x) moved++; }
      if (how === 'y') { near(p.look.x, 0, 'y only'); if (p.look.y) moved++; }
      if (how === 'turn') { near(p.look.x, 0, 'a wobble'); near(p.look.y, 0, 'a wobble'); if (p.look.turn) moved++; }
    });
    assert.ok(moved > 5, `${how}: it shook`);
    assert.deepEqual(g.shakes, [[4, 0.3]], 'the camera too, as long');
  }
});
await test('play: Shake -- two copies shaken at once shake their own way; "hurt" again starts it again', () => {
  const g = new Game();
  const o = node('Crate'); withUse(o, 'shake', { seconds: 0.5 });
  const a = g.make(o, 0, 0), b = g.make(o, 100, 0);
  g.send('hurt', a); g.send('hurt', b);
  g.frames(3);
  assert.notEqual(a.look.x, b.look.x);
  g.frames(20);
  g.send('hurt', a);
  g.frames(20);
  assert.ok(a.look.x !== 0 || a.look.y !== 0, 'still shaking, from the start again');
  sameLook(b.look, NEUTRAL, 'the other is over');
});

// ---- 🎬 Tween
await test('play: Tween -- pops in from nothing as it’s made, overshooting a little, then exactly its own size; 📨 "tween done" once', () => {
  const g = new Game();
  const o = node('Star'); withUse(o, 'tween');
  const p = g.make(o, 100, 100);
  near(p.look.sx, 0, 'the frame it’s made: nothing at all');
  let most = 0, prev = 0, grew = true;
  g.frames(24, () => { most = Math.max(most, p.look.sx); if (g.time < 0.2 && p.look.sx < prev) grew = false; prev = p.look.sx; assert.equal(box(p), '100,100,40,40'); });
  assert.ok(grew, 'it grows');
  assert.ok(most > 1.05, `it overshoots (${most})`);
  g.frames(10);
  sameLook(p.look, NEUTRAL, 'then exactly its own look');
  assert.deepEqual(g.sent, ['Star:tween done']);
  g.frames(60);
  assert.deepEqual(g.sent, ['Star:tween done'], 'once');
});
await test('play: Tween -- to these: there it stays; there and back: back, then done; over and over; ping-pong', () => {
  const run = (s: Settings, seconds: number) => {
    const g = new Game();
    const o = node('Box'); withUse(o, 'tween', { way: 'to', ease: 'linear', size: 1, ...s });
    const p = g.make(o, 0, 0);
    const at: Record<string, Look> = {};
    g.frames(Math.round(seconds * 60), () => { at[g.time.toFixed(2)] = { ...p.look }; });
    return { at, sent: g.sent };
  };
  const once = run({ x: 100, seconds: 1 }, 3);
  near(once.at['0.50'].x, 50, 'half-way'); near(once.at['2.00'].x, 100, 'stays there');
  assert.deepEqual(once.sent, ['Box:tween done']);
  const back = run({ y: -30, seconds: 0.5, repeat: 'back' }, 2);
  near(back.at['0.50'].y, -30, 'there'); near(back.at['0.75'].y, -15, 'coming back'); near(back.at['1.50'].y, 0, 'back');
  assert.deepEqual(back.sent, ['Box:tween done']);
  const loop = run({ turn: 360, seconds: 1, repeat: 'loop' }, 3);
  near(loop.at['0.25'].turn, 90, 'a quarter'); near(loop.at['1.25'].turn, 90, 'again'); near(loop.at['2.75'].turn, 270, 'and again');
  assert.deepEqual(loop.sent, [], 'never done');
  const pp = run({ x: 100, seconds: 1, repeat: 'pingpong' }, 4);
  near(pp.at['0.50'].x, 50, ''); near(pp.at['1.00'].x, 100, 'there'); near(pp.at['1.50'].x, 50, 'back'); near(pp.at['2.00'].x, 0, 'home'); near(pp.at['3.00'].x, 100, 'there again');
});
await test('play: Tween -- on a message: nothing until it comes, then from the start each time; waits first', () => {
  const g = new Game();
  const o = node('Button'); withUse(o, 'tween', { start: 'message', message: 'tapped', way: 'to', size: 1.5, ease: 'linear', seconds: 0.5, repeat: 'back', wait: 0.25 });
  const p = g.make(o, 0, 0);
  g.frames(30, () => sameLook(p.look, NEUTRAL, 'before the message'));
  g.send('tapped', p);
  g.frames(15, () => near(p.look.sx, 1, 'waiting'));
  g.frames(15);
  near(p.look.sx, 1.25, 'half-way 0.25 s after its 0.25 s wait', 0.01);
  g.frames(15);
  near(p.look.sx, 1.5, 'there 0.5 s after its wait', 0.01);
  g.send('tapped', p);
  g.frame();
  near(p.look.sx, 1, 'from the start again');
  const g2 = new Game();
  const both = node('Button'); withUse(both, 'tween', { start: 'both', message: 'go', alpha: 0 });
  const q = g2.make(both, 0, 0);
  near(q.look.alpha, 0, 'as it’s made: see-through');
  g2.frames(60);
  near(q.look.alpha, 1, 'solid');
  g2.send('go', q); g2.frame();
  assert.ok(q.look.alpha < 0.2, 'and again on "go"');
});
await test('play: Tween -- arriving, while it waits it’s at "these" (slid in, see-through)', () => {
  const g = new Game();
  const o = node('Title'); withUse(o, 'tween', { y: -40, alpha: 0, size: 1, wait: 0.5, ease: 'out' });
  const p = g.make(o, 0, 0);
  g.frames(25, () => { near(p.look.y, -40, 'up 40 px'); near(p.look.alpha, 0, 'see-through'); });
  g.frames(60);
  sameLook(p.look, NEUTRAL, 'arrived');
});

// ---- ✨ All of them together, in any order; switched off
await test('play: bob + pulse + shake + flash & fade + tween on one copy, added in every one of the 120 orders: the same look every frame', () => {
  const SET: Record<string, Settings> = {
    bobSway: { random: false, side: 5 }, pulse: { random: false, style: 'heart', how: 'squash' },
    flashFade: { how: 'flicker', rate: 7 }, shake: { how: 'both', camera: 2 }, tween: { start: 'both', message: 'hurt', way: 'to', turn: 30, repeat: 'pingpong', ease: 'smooth' },
  };
  const ids = Object.keys(SET);
  const perms = (a: string[]): string[][] => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
  let first: Look[] | null = null;
  for (const order of perms(ids)) {
    nextId = 1;
    const g = new Game();
    const o = node('Hero');
    for (const id of order) withUse(o, id, SET[id]);
    const p = g.make(o, 200, 200);
    const looks: Look[] = [];
    g.frames(120, () => { if (Math.abs(g.time - 0.5) < 1e-6 || Math.abs(g.time - 1.2) < 1e-6) g.send('hurt', p); looks.push({ ...p.look }); assert.equal(box(p), '200,200,40,40'); });
    if (!first) { first = looks; continue; }
    looks.forEach((l, i) => sameLook(l, first![i], `${order.join(' + ')}, frame ${i}`, 1e-9));
  }
});
await test('play: each switched off makes no events: nothing of it is left on the copy', () => {
  for (const d of MINE) {
    const g = new Game();
    const o = node('Hero');
    const use = withUse(o, d.id, NOT_DEFAULT[d.id]);
    setOff(use, true);
    const p = g.make(o, 0, 0);
    g.send('hurt', p); g.send('tapped', p);
    g.frames(60, () => sameLook(p.look, NEUTRAL, d.id));
    assert.deepEqual(Object.keys(p.vars), [], `${d.id}: keeps nothing`);
    assert.equal(p.fadeOut, 0);
  }
});
await test('play: alongside ✋ Draggable and 🧲 Grid snapping -- it’s dragged and snapped by where it IS; held, it floats no more', () => {
  for (const order of [['bobSway', 'pulse', 'draggable', 'gridSnap'], ['gridSnap', 'draggable', 'pulse', 'bobSway']]) {
    const g = new Game();
    const o = node('Piece');
    for (const id of order) withUse(o, id, id === 'bobSway' || id === 'pulse' ? { random: false } : {});
    const p = g.make(o, 3, 5);
    near(p.cx, 20, 'snapped as it’s made'); near(p.cy, 20, 'snapped as it’s made');
    g.frames(20);
    assert.ok(p.look.y !== 0 && p.look.sx !== 1, 'floating and pulsing where it lies');
    g.press(20, 20); g.frame();
    for (let i = 1; i <= 6; i++) { g.move(20 + i * 20, 20 + i * 12); g.frame(); }
    assert.ok(p.dragging, 'held');
    g.frames(40);
    sameLook(p.look, NEUTRAL, `${order.join(' + ')}: held still while it's dragged`);
    g.release(); g.frame(); g.frame();
    near(p.cx, 140, 'let go: onto the cell its middle is over'); near(p.cy, 100, 'let go: onto its cell');
    near(p.w, 40, 'its own size (Draggable’s lift is over)');
    assert.ok(g.sent.includes('Piece:dropped'));
    g.frames(60);
    assert.ok(p.look.y !== 0 && p.look.sx !== 1, 'floating and pulsing again');
    near(p.cx, 140, 'and it stays on its cell');
  }
});

// ============================================================
// 4. THE REAL GAME: runtime.ts with INTEGRATION.md's changes, played headless
// ============================================================
const repo = fileURLToPath(new URL('..', import.meta.url));
/** INTEGRATION.md's Find -> Replace changes, in order. */
// (once it's put in, the repo has no INTEGRATION.md: its changes are in the repo's own files)
const CHANGES = [...(existsSync(join(repo, 'INTEGRATION.md')) ? readFileSync(join(repo, 'INTEGRATION.md'), 'utf8') : '').matchAll(/\*\*Find\*\* in `([^`]+)`:\n```[a-z]*\n([\s\S]*?)\n```\n\*\*Replace with:\*\*\n```[a-z]*\n([\s\S]*?)\n```/g)]
  .map(([, file, find, replace]) => ({ file, find, replace }));
/** Where the changed runtime is: the repo's own once they're in it; else a copy of src/ with them made. */
let root = repo, scratch: string | null = null;
await test('the real game: INTEGRATION.md’s changes -- each Find is in its file exactly once (or its Replace is in already)', () => {
  if (!CHANGES.length) return;
  assert.ok(CHANGES.length >= 10, `its changes (${CHANGES.length})`);
  const count = (t: string, part: string) => t.split(part).length - 1;
  const todo = CHANGES.filter((c) => !readFileSync(join(repo, c.file), 'utf8').includes(c.replace));
  // (in already, even if tidied on the way in: the game is tested as it is)
  const runtime = readFileSync(join(repo, 'src/runtime.ts'), 'utf8');
  if (!todo.length || (/\blookOn\(/.test(runtime) && /\bfadingNow\(/.test(runtime))) return;
  scratch = mkdtempSync(join(tmpdir(), 'pf-looks-'));
  cpSync(join(repo, 'src'), join(scratch, 'src'), { recursive: true });
  symlinkSync(join(repo, 'node_modules'), join(scratch, 'node_modules'));
  for (const c of CHANGES) {
    const path = join(scratch, c.file);
    const text = readFileSync(path, 'utf8');
    if (text.includes(c.replace)) continue;
    assert.equal(count(text, c.find), 1, `in ${c.file}, exactly once:\n${c.find.slice(0, 300)}`);
    writeFileSync(path, text.replace(c.find, () => c.replace));
  }
  root = scratch;
});

// ---- a stand-in page and canvas: the canvas keeps its transform, and writes down what's drawn where
type M = { a: number; b: number; c: number; d: number; e: number; f: number };
const ID: M = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const mul = (m: M, n: M): M => ({ a: m.a * n.a + m.c * n.b, b: m.b * n.a + m.d * n.b, c: m.a * n.c + m.c * n.d, d: m.b * n.c + m.d * n.d, e: m.a * n.e + m.c * n.f + m.e, f: m.b * n.e + m.d * n.f + m.f });
const at = (m: M, x: number, y: number) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });
interface Rec { op: string; args: any[]; m: M; alpha: number; shadow: string; ox: number; oy: number }
class Ctx {
  m: M = { ...ID };
  stack: any[] = [];
  globalAlpha = 1; shadowColor = 'rgba(0,0,0,0)'; shadowOffsetX = 0; shadowOffsetY = 0; shadowBlur = 0;
  fillStyle: any = '#000'; strokeStyle: any = '#000'; font = ''; textAlign = ''; textBaseline = ''; lineWidth = 1;
  globalCompositeOperation = 'source-over'; filter = 'none'; lineCap = ''; lineJoin = ''; imageSmoothingEnabled = true;
  log: Rec[] = [];
  constructor(public canvas: any) {}
  private rec(op: string, args: any[]) { this.log.push({ op, args, m: { ...this.m }, alpha: this.globalAlpha, shadow: this.shadowColor, ox: this.shadowOffsetX, oy: this.shadowOffsetY }); }
  save() { this.stack.push({ m: { ...this.m }, globalAlpha: this.globalAlpha, shadowColor: this.shadowColor, shadowOffsetX: this.shadowOffsetX, shadowOffsetY: this.shadowOffsetY, shadowBlur: this.shadowBlur, fillStyle: this.fillStyle }); }
  restore() { const s = this.stack.pop(); if (s) Object.assign(this, s); }
  translate(x: number, y: number) { this.m = mul(this.m, { ...ID, e: x, f: y }); }
  scale(x: number, y: number) { this.m = mul(this.m, { ...ID, a: x, d: y }); }
  rotate(r: number) { const c = Math.cos(r), s = Math.sin(r); this.m = mul(this.m, { a: c, b: s, c: -s, d: c, e: 0, f: 0 }); }
  transform(a: number, b: number, c: number, d: number, e: number, f: number) { this.m = mul(this.m, { a, b, c, d, e, f }); }
  setTransform(a: any, b?: number, c?: number, d?: number, e?: number, f?: number) { this.m = typeof a === 'object' ? { a: a.a, b: a.b, c: a.c, d: a.d, e: a.e, f: a.f } : { a, b: b!, c: c!, d: d!, e: e!, f: f! }; }
  resetTransform() { this.m = { ...ID }; }
  getTransform() { return { ...this.m }; }
  fillText(...args: any[]) { this.rec('fillText', args); }
  drawImage(...args: any[]) { this.rec('drawImage', args); }
  fillRect(...args: any[]) { this.rec('fillRect', args); }
  measureText(t: string) { return { width: String(t).length * 6 }; }
  createLinearGradient() { return { addColorStop() {} }; }
  createRadialGradient() { return { addColorStop() {} }; }
  createPattern() { return null; }
  getImageData() { return { data: new Uint8ClampedArray(4) }; }
  isPointInPath() { return false; }
}
for (const k of ['beginPath', 'closePath', 'moveTo', 'lineTo', 'arc', 'arcTo', 'ellipse', 'rect', 'clip', 'fill', 'stroke', 'strokeRect', 'clearRect', 'quadraticCurveTo', 'bezierCurveTo', 'strokeText', 'setLineDash', 'roundRect', 'putImageData'])
  (Ctx.prototype as any)[k] = function () {};
const noop = () => {};
const el = (tag = 'div'): any => ({
  tagName: tag, width: 300, height: 150, style: {}, dataset: {}, getContext(this: any) { return new Ctx(this); },
  classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, addEventListener: noop, removeEventListener: noop,
  setAttribute: noop, getAttribute: () => null, appendChild: noop, append: noop, remove: noop, play: () => Promise.resolve(), pause: noop,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300 }), setPointerCapture: noop, releasePointerCapture: noop,
});
const kept = new Map<string, string>();
Object.assign(globalThis as any, {
  window: { devicePixelRatio: 1, innerWidth: 400, innerHeight: 300, addEventListener: noop, removeEventListener: noop },
  document: { addEventListener: noop, removeEventListener: noop, createElement: (t: string) => el(t), getElementById: () => null, body: el('body'), head: el('head'), visibilityState: 'visible', hidden: false },
  localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) },
  Image: class { onload: any = null; onerror: any = null; src = ''; complete = true; naturalWidth = 16; naturalHeight = 16; width = 16; height = 16; },
  requestAnimationFrame: () => 1, cancelAnimationFrame: noop, getComputedStyle: () => ({ getPropertyValue: () => '0' }),
});

/** The real game (changed), on a 400 × 300 canvas the size of the game: the canvas's pixels are the room's. */
async function realGame(objects: any[], scene: { objectId: string; x: number; y: number }[]) {
  const rt = await import(join(root, 'src/runtime.ts'));
  const reg = await import(join(root, 'src/behaviours/index.ts'));
  for (const f of ['bobSway', 'pulse', 'flashFade', 'shake', 'tween']) {
    const d = (await import(join(root, `src/behaviours/${f}.ts`)))[f];
    if (!reg.BEHAVIOUR_MAP[d.id]) { reg.BEHAVIOURS.push(d); reg.BEHAVIOUR_MAP[d.id] = d; }
  }
  const canvas: any = { ...el('canvas'), width: 400, height: 300, clientWidth: 400, clientHeight: 300, parentElement: null, className: '' };
  const ctx = new Ctx(canvas);
  canvas.getContext = () => ctx;
  const errors: string[] = [];
  const project = {
    format: 'pocketforge', version: 1, name: 'Looks ' + Math.random(),
    settings: { width: 400, height: 300, background: '#000' },
    objects, rooms: [{ id: 'r1', name: 'Room 1', scene: scene.map((s, i) => ({ id: 'i' + i, ...s })) }],
    assets: [{ id: 'pic', name: 'pic', mime: 'image/png', dataUrl: 'data:image/png;base64,' }, { id: 'sheet', name: 'sheet', mime: 'image/png', dataUrl: 'data:image/png;base64,' }],
  };
  const game: any = new rt.Game(project, canvas, { onLog: (m: string, kind: string) => { if (kind === 'error') errors.push(m); } });
  game.dt = game.realDt = 1 / 60;
  const step = (n = 1) => { for (let i = 0; i < n; i++) game.update(); ctx.log = []; game.render(); };
  const copy = (name: string) => game.instances.find((i: any) => i.obj.name === name);
  return { game, ctx, step, copy, errors };
}
/** Where on the canvas a record's point is drawn. */
const placed = (r: Rec, x: number, y: number) => at(r.m, x, y);
const nearPt = (p: { x: number; y: number }, q: { x: number; y: number }, what: string, eps = 1e-6) => assert.ok(Math.hypot(p.x - q.x, p.y - q.y) <= eps, `${what}: (${p.x.toFixed(3)}, ${p.y.toFixed(3)}) is not (${q.x.toFixed(3)}, ${q.y.toFixed(3)})`);
const emojiAt = (x: number, y: number, w: number, h: number) => ({ x: x + w / 2, y: y + h / 2 + h * 0.05 });
const beh = (id: string, settings: Settings = {}) => ({ id, settings });

await test('the real game: 🎈 an emoji floats -- drawn its look’s 6 px off, its own place unchanged, the copy after it as it is', async () => {
  const { step, ctx, copy, game, errors } = await realGame([
    { id: 'coin', name: 'Coin', sprite: { shape: 'emoji', emoji: '🪙', color: '#fff', w: 40, h: 40 }, events: [], behaviours: [beh('bobSway', { rock: 0, random: false })] },
    { id: 'rock', name: 'Rock', sprite: { shape: 'emoji', emoji: '🪨', color: '#fff', w: 40, h: 40 }, events: [] },
  ], [{ objectId: 'coin', x: 100, y: 100 }, { objectId: 'rock', x: 200, y: 100 }]);
  for (let f = 0; f < 90; f++) {
    step();
    const c = copy('Coin'), r = ctx.log.find((l) => l.op === 'fillText' && l.args[0] === '🪙')!;
    assert.equal(`${c.x},${c.y},${c.w},${c.h}`, '100,100,40,40', 'where it is, unchanged');
    near(c.look.y, Math.sin((game.time / 2) * TAU) * 6, 'its look: floating 6 px, a float every 2 s');
    const want = emojiAt(100, 100 + c.look.y, 40, 40);
    nearPt(placed(r, r.args[1], r.args[2]), want, `frame ${f}: drawn shifted by its look`);
    const rock = ctx.log.find((l) => l.op === 'fillText' && l.args[0] === '🪨')!;
    nearPt(placed(rock, rock.args[1], rock.args[2]), emojiAt(200, 100, 40, 40), 'the next copy: just where it is');
    assert.equal(rock.alpha, 1);
  }
  assert.deepEqual(errors, []);
});
await test('the real game: 🎈 a rock round its 📍 pivot -- a flower with its pivot at its feet sways round its feet', async () => {
  const { step, ctx, copy, game } = await realGame([
    { id: 'fl', name: 'Flower', sprite: { shape: 'emoji', emoji: '🌷', color: '#fff', w: 40, h: 40, pivot: { x: 0.5, y: 1 } }, events: [], behaviours: [beh('bobSway', { bob: 0, rock: 20, random: false })] },
  ], [{ objectId: 'fl', x: 100, y: 100 }]);
  step(20);
  const c = copy('Flower'), r = ctx.log.find((l) => l.op === 'fillText')!;
  const turn = Math.cos((game.time / 2) * TAU) * 20;
  near(c.look.turn, turn, 'its turn');
  // (the canvas turns by -turn: counter-clockwise on screen, as angle does)
  const a = (-turn * Math.PI) / 180, P = { x: 120, y: 140 }, A = emojiAt(100, 100, 40, 40);
  const want = { x: P.x + (A.x - P.x) * Math.cos(a) - (A.y - P.y) * Math.sin(a), y: P.y + (A.x - P.x) * Math.sin(a) + (A.y - P.y) * Math.cos(a) };
  nearPt(placed(r, r.args[1], r.args[2]), want, 'turned round its feet');
  nearPt(placed(r, 120, 140), P, 'its feet stay put');
});
await test('the real game: 💓 a picture pulses -- drawn bigger round its middle; 📌 a pinned button too', async () => {
  const { step, ctx, copy, game } = await realGame([
    { id: 'heart', name: 'Heart', sprite: { shape: 'image', assetId: 'pic', color: '#fff', w: 40, h: 40 }, events: [], behaviours: [beh('pulse', { random: false, grow: 50 })] },
    { id: 'btn', name: 'Button', gui: true, sprite: { shape: 'emoji', emoji: '▶️', color: '#fff', w: 60, h: 60 }, events: [], behaviours: [beh('pulse', { random: false, grow: 20, how: 'wide' })] },
  ], [{ objectId: 'heart', x: 100, y: 100 }, { objectId: 'btn', x: 10, y: 10 }]);
  step(15); // a quarter of a second in: half-way up its breath
  const h = copy('Heart'), img = game.images.get('pic');
  const r = ctx.log.find((l) => l.op === 'drawImage' && l.args[0] === img)!;
  const [, x, y, w, hh] = r.args;
  const k = h.look.sx;
  assert.ok(k > 1.2 && k < 1.3, `its look: ${k}`);
  nearPt(placed(r, x, y), { x: 120 - 20 * k, y: 120 - 20 * k }, 'its top left, out from its middle');
  nearPt(placed(r, x + w, y + hh), { x: 120 + 20 * k, y: 120 + 20 * k }, 'its bottom right');
  assert.equal(`${h.w},${h.h}`, '40,40', 'its own size, unchanged');
  const b = copy('Button'), t = ctx.log.find((l) => l.op === 'fillText' && l.args[0] === '▶️')!;
  near(t.m.a, b.look.sx, 'pinned: stretched across on the screen');
  near(t.m.d, 1, 'pinned: as tall as ever');
  assert.ok(b.look.sx > 1.05, `pinned: wider (${b.look.sx})`);
});
await test('the real game: 📳 + ✨ a sprite sheet shakes and flashes red on "hurt" -- its tint drawn over it, exactly in its place', async () => {
  const { step, ctx, copy, game, errors } = await realGame([
    { id: 'hero', name: 'Hero', sprite: { shape: 'sheet', assetId: 'sheet', color: '#fff', w: 40, h: 40, sheet: { frameW: 16, frameH: 16, cols: 4, rows: 1, directions: 1, fps: 8, anims: [{ name: 'walk', frames: 4, row: 0 }] } }, events: [], behaviours: [beh('shake', { camera: 3 }), beh('flashFade', { fadeIn: 0, how: 'flash', colour: '#ff0000' })] },
    { id: 'tree', name: 'Tree', sprite: { shape: 'emoji', emoji: '🌳', color: '#fff', w: 40, h: 40 }, events: [] },
  ], [{ objectId: 'hero', x: 150, y: 120 }, { objectId: 'tree', x: 300, y: 120 }]);
  step(5);
  const sheet = game.images.get('sheet');
  assert.equal(ctx.log.filter((l) => l.op === 'drawImage' && l.args[0] === sheet).length, 1, 'drawn once before it’s hurt');
  game.send('hurt', copy('Hero'));
  assert.ok(game.cam.shakeT > 0 && game.cam.shakeS === 3, 'the camera shakes too');
  step(3);
  const h = copy('Hero');
  assert.ok(h.look.tintK > 0.5 && h.look.tint === '#ff0000', 'its look: red');
  assert.ok(h.look.x !== 0 || h.look.y !== 0, 'its look: shaken');
  const [own, tint] = ctx.log.filter((l) => l.op === 'drawImage' && l.args[0] === sheet);
  assert.ok(own && tint, 'drawn twice: itself, then its tint');
  const destOf = (r: Rec) => placed(r, r.args[5], r.args[6]);
  // (the room itself shaken by the camera's shake: game.cam.sx, sy)
  nearPt(destOf(own), { x: 150 + h.look.x - game.cam.sx, y: 120 + h.look.y - game.cam.sy }, 'itself: shaken off its place');
  assert.equal(own.shadow, 'rgba(0,0,0,0)', 'itself: no shadow');
  assert.equal(tint.shadow, '#ff0000', 'its tint: a red shadow');
  near(tint.alpha, h.look.tintK, 'as solid as its tint');
  const far = destOf(tint);
  assert.ok(Math.hypot(far.x - 200, far.y - 150) > 1400, 'its picture far off the canvas');
  nearPt({ x: far.x + tint.ox, y: far.y + tint.oy }, destOf(own), 'its red shadow exactly over it', 1e-6);
  const tree = ctx.log.find((l) => l.op === 'fillText' && l.args[0] === '🌳')!;
  assert.equal(tree.shadow, 'rgba(0,0,0,0)', 'the next copy: no shadow left on the canvas');
  nearPt(placed(tree, tree.args[1], tree.args[2]), { x: emojiAt(300, 120, 40, 40).x - game.cam.sx, y: emojiAt(300, 120, 40, 40).y - game.cam.sy }, 'the next copy: just where it is');
  assert.equal(`${h.x},${h.y}`, '150,120', 'where it is, unchanged');
  step(60);
  assert.equal(ctx.log.filter((l) => l.op === 'drawImage' && l.args[0] === sheet).length, 1, 'its flash over: drawn once again');
  assert.deepEqual(errors, []);
});
await test('the real game: 🧍 a 3D model (still loading: its box) is drawn with its look too', async () => {
  const { step, ctx, copy } = await realGame([
    { id: 'bug', name: 'Bug', sprite: { shape: 'model', color: '#fff', w: 40, h: 60, model: { name: 'Bug' } }, events: [], behaviours: [beh('tween', { way: 'to', y: -30, size: 1, ease: 'linear', seconds: 1 })] },
  ], [{ objectId: 'bug', x: 100, y: 100 }]);
  step(30);
  const b = copy('Bug');
  near(b.look.y, -15, 'half-way up');
  const r = ctx.log.find((l) => l.op === 'fillRect' && l.args[0] === 100 && l.args[1] === 100 && l.args[2] === 40 && l.args[3] === 60)!;
  assert.ok(r, 'its box drawn');
  nearPt(placed(r, 100, 100), { x: 100, y: 85 }, 'drawn 15 px up');
  assert.equal(`${b.x},${b.y}`, '100,100');
});
await test('the real game: ✨ destroyed, it’s gone from the game at once, and its picture fades out over its fadeOut', async () => {
  const { step, ctx, copy, game } = await realGame([
    { id: 'en', name: 'Enemy', sprite: { shape: 'emoji', emoji: '👾', color: '#fff', w: 40, h: 40 }, events: [{ type: 'destroyed', actions: [{ block: 'code', args: { code: 'game.vars.gone = (game.vars.gone || 0) + 1;' } }] }], behaviours: [beh('flashFade', { fadeIn: 0, fadeOut: 0.5, message: '' })] },
  ], [{ objectId: 'en', x: 100, y: 100 }]);
  step(3);
  const e = copy('Enemy');
  assert.equal(e.fadeOut, 0.5);
  e.destroy();
  step();
  assert.equal(game.vars.gone, 1, 'its "When destroyed" rang');
  assert.equal(game.instances.includes(e), false, 'gone from the game');
  assert.equal(game.all('Enemy').length, 0, 'not counted');
  const alphas: number[] = [];
  for (let f = 0; f < 40; f++) {
    const r = ctx.log.find((l) => l.op === 'fillText' && l.args[0] === '👾');
    if (r) { alphas.push(r.alpha); nearPt(placed(r, r.args[1], r.args[2]), emojiAt(100, 100, 40, 40), 'where it was'); }
    step();
  }
  assert.ok(alphas.length >= 28 && alphas.length <= 31, `drawn for 0.5 s (${alphas.length} frames)`);
  assert.ok(alphas.every((a, i) => i === 0 || a < alphas[i - 1]) && alphas[0] > 0.9 && alphas[alphas.length - 1] < 0.05, 'fading out');
  game.restart();
  step();
  assert.equal(ctx.log.filter((l) => l.op === 'fillText' && l.args[0] === '👾').length, 1, 'a restart: only the new one');
});
await test('the real game: 🎬 the Tween’s easings are the 🎞 Glide blocks’ own (the same numbers, frame by frame)', async () => {
  const EASES = ['smooth', 'out', 'in', 'back', 'bounce', 'linear'];
  const { step, game, errors } = await realGame(EASES.flatMap((ease) => [
    { id: 't-' + ease, name: 'T' + ease, sprite: { shape: 'emoji', emoji: '⭐', color: '#fff', w: 40, h: 40 }, events: [], behaviours: [beh('tween', { way: 'to', alpha: 0, size: 1, ease, seconds: 1 })] },
    { id: 'g-' + ease, name: 'G' + ease, sprite: { shape: 'emoji', emoji: '⭐', color: '#fff', w: 40, h: 40 }, events: [{ type: 'create', actions: [{ block: 'code', args: { code: `self.glideTo({ alpha: 0 }, 1, '${ease}');` } }] }] },
  ]), EASES.flatMap((ease, i) => [{ objectId: 't-' + ease, x: 10 + i * 50, y: 10 }, { objectId: 'g-' + ease, x: 10 + i * 50, y: 100 }]));
  for (let f = 0; f < 70; f++) {
    step();
    for (const ease of EASES) {
      const t = game.instances.find((i: any) => i.obj.name === 'T' + ease), g = game.instances.find((i: any) => i.obj.name === 'G' + ease);
      near(t.look.alpha, Math.max(0, g.alpha), `${ease}, frame ${f}`, 1e-9);
    }
  }
  assert.deepEqual(errors, []);
});
await test('the real game: all five at their defaults on one copy -- no errors, its look starts at nothing each frame', async () => {
  const { step, copy, game, errors } = await realGame([
    { id: 'all', name: 'All', sprite: { shape: 'emoji', emoji: '🐙', color: '#fff', w: 40, h: 40 }, events: [], behaviours: MINE.map((d) => beh(d.id)) },
    { id: 'none', name: 'None', sprite: { shape: 'emoji', emoji: '🪨', color: '#fff', w: 40, h: 40 }, events: [] },
  ], [{ objectId: 'all', x: 100, y: 100 }, { objectId: 'none', x: 200, y: 100 }]);
  for (let f = 0; f < 600; f++) {
    step();
    if (f % 90 === 30) game.send('hurt', copy('All'));
    const l = copy('All').look;
    // (bob 6 px and 4°, shake 6 px, pulse 10%; the tween's pop overshoots for its first 0.4 s)
    assert.ok(Math.abs(l.x) <= 6 && Math.abs(l.y) <= 12 && Math.abs(l.turn) <= 4 + 1e-9 && l.sx <= (f < 30 ? 1.25 : 1.1 + 1e-9) && l.alpha <= 1, `frame ${f}: ${JSON.stringify(l)}`);
    assert.deepEqual(copy('None').look, NEUTRAL, 'a copy with none: nothing');
    assert.equal(`${copy('All').x},${copy('All').y},${copy('All').w},${copy('All').h}`, '100,100,40,40');
  }
  assert.deepEqual(errors, []);
});
if (scratch) rmSync(scratch, { recursive: true, force: true });

// ------------------------------------------------------------
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`✨ looks & effects: all ${passed} tests passed (the real game: ${scratch ? 'a copy of src/ with INTEGRATION.md’s changes made' : 'src/ as it is'})`);
