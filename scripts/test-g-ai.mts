// scripts/test-g-ai.mts
// ------------------------------------------------------------
// 🧠 Tests for the thinking behaviours (🚶 Wander, 🐟 Flock, 🧭 Pathfinding, 🎯 Follow & attack), without a browser:
//   npx tsx scripts/test-g-ai.mts
//
//  1. COMPILE: each one, at its defaults and at edge settings (every choice, every tick box both ways, numbers at their
//     ends and blank, node names with quotes, several together), makes events whose code compiles the way runtime.ts
//     compile() compiles it -- no `var`, no `return` at the top of a block -- and so does every event it offers (added
//     once). Every self.… and game.… the code uses is one the runtime has.
//  2. TURN INTO EVENTS: the events put in the node are the ones the game ran, in the behaviour's group, ahead of the
//     node's own; one that was off gives events that are off.
//  3. PLAY: the code is run against a stand-in for the game -- its frames in runtime.ts update()'s order (each copy's
//     events then its move by its speed × dt, then "Every frame, last" for all), the room's tiles found a way through
//     by the runtime's own A* (tiles.ts findPath), messages with their sender as `other`, 🎮 control and ✋ drags --
//     and each behaviour shown doing what it says; the same at 30 and 120 frames a second; in either order with the
//     others; and turned into events, the same.
// (The behaviours aren't in behaviours/index.ts's list yet -- the lead adds them: INTEGRATION.md. They're put in its
// list here, as that does.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { artFacingOf } from '../src/emojiFacing.ts';
import { readFileSync } from 'node:fs';
import { eventToCode } from '../src/blocks.ts';
import { findPath as tilesFindPath, moveAgainstTiles } from '../src/tiles.ts';
import type { EventDef, ObjectDef, TileDef } from '../src/types.ts';
import {
  BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, addOptional, behaviourEvents, eventsOf, findBehaviours, hasOptional, optionalOf,
  renameNodeInBehaviours, setSetting, settingsOf, shownSettings, turnIntoEvents, usesOf, warnOf, type BehaviourUse, type Settings,
} from '../src/behaviours/index.ts';
import { wander } from '../src/behaviours/wander.ts';
import { flock } from '../src/behaviours/flock.ts';
import { pathfinding } from '../src/behaviours/pathfinding.ts';
import { followAttack } from '../src/behaviours/followAttack.ts';

// (the lead's line in BEHAVIOURS, here)
const MINE = [wander, flock, pathfinding, followAttack];
for (const d of MINE) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`); }
}

// ------------------------------------------------------------
// 🎲 a seeded Math.random (so a play is the same every time -- and two plays can be set side by side)
// ------------------------------------------------------------
const realRandom = Math.random;
function seed(n: number) {
  let a = n >>> 0;
  Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ------------------------------------------------------------
// The runtime's wrapper round an event's code (runtime.ts compile())
// ------------------------------------------------------------
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
function compileEvent(def: EventDef): Fn {
  return new Function('self', 'game', 'other', wrap(def)) as Fn;
}

const node = (name: string, events: EventDef[] = [], extra: Partial<ObjectDef> = {}, size = 40): ObjectDef =>
  ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🐞', color: '#fff', w: size, h: size }, events, ...extra });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  assert.ok(use, `${id} added`);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

// ============================================================
// 1. COMPILE
// ============================================================
/** Settings to try: its defaults, then each setting at each of its edge values on its own, then a few together. */
function settingsToTry(id: string): Settings[] {
  const def = BEHAVIOUR_MAP[id];
  const out: Settings[] = [{}];
  for (const s of def.settings) {
    const vals: Settings[string][] =
      s.kind === 'bool' ? [true, false]
        : s.kind === 'choice' ? (s.options ?? []).map(([v]) => v)
          : s.kind === 'number' ? ['', 0, -5, 0.05, 3.25, 99999, s.min ?? 1, s.max ?? 100, 'abc']
            : s.kind === 'object' ? ['', 'Rock', 'Rock, Tower', 'Bob\'s "Hut"', ' , Rock ,, ', 'Two\nlines', 'Odd\u2028one']
              : ['', 'x', 'it\'s "here"', 'two\nlines', 'odd\u2028one'];
    for (const v of vals) out.push({ [s.key]: v });
  }
  const all: Settings = {}, none: Settings = {};
  for (const s of def.settings) {
    if (s.kind === 'bool') { all[s.key] = true; none[s.key] = false; }
    if (s.kind === 'object') all[s.key] = 'Rock, Tower';
    if (s.kind === 'number') none[s.key] = s.min ?? 0;
  }
  out.push(all, none);
  // every choice with every other (the few there are), all on and all off
  const choices = def.settings.filter((s) => s.kind === 'choice');
  const combos = (i: number): Settings[] => (i >= choices.length ? [{}] : combos(i + 1).flatMap((rest) => (choices[i].options ?? []).map(([v]) => ({ [choices[i].key]: v, ...rest }))));
  for (const c of combos(0)) out.push({ ...all, ...c }, { ...none, ...c });
  return out;
}

const usedCode: string[] = [];
for (const def of MINE) {
  for (const s of settingsToTry(def.id)) {
    test(`compile: ${def.id} ${JSON.stringify(s)}`, () => {
      const obj = node('Piece');
      const use = withUse(obj, def.id, s);
      const evs = eventsOf(use, obj);
      assert.ok(evs.length > 0, 'it makes events');
      for (const ev of evs) {
        assert.equal(ev.group, def.name, 'each event is in the behaviour’s group');
        try { compileEvent(ev); } catch (err) { throw new Error(`${ev.type}: ${(err as Error).message}\n${eventToCode(ev)}`); }
        for (const a of ev.actions) if (a.block === 'code') {
          const c = String(a.args.code);
          usedCode.push(c);
          assert.ok(!/\bvar\s/.test(c), `${ev.type}: no var`);
          assert.ok(!/^return\b/m.test(c), `${ev.type}: no return at the top`);
          // (its consts are inside { }: two Custom code blocks in one event never clash)
          assert.ok(!/^(const|let)\s/m.test(c), `${ev.type}: no const / let outside { }`);
        }
      }
      // (the same settings, the same events: what Turn into events hands over is what the game ran)
      assert.deepEqual(eventsOf(use, obj), evs, 'made the same twice');
      for (const o of optionalOf(use)) {
        const ev = o.make(settingsOf(use), obj);
        compileEvent(ev);
        assert.ok(!hasOptional(obj, use, o.key), `${o.key}: not there before it's added`);
        assert.ok(addOptional(obj, use, o.key), `${o.key}: added`);
        assert.ok(hasOptional(obj, use, o.key), `${o.key}: there once it's added`);
        assert.equal(addOptional(obj, use, o.key), null, `${o.key}: not added twice`);
      }
      // (a summary and a warning that don't fail)
      def.summary?.(settingsOf(use));
      def.warn?.(settingsOf(use), obj);
    });
  }
}

test('compile: every self.… and game.… the code uses is one the runtime has', () => {
  const src = readFileSync(new URL('../src/runtime.ts', import.meta.url), 'utf8');
  const has = (name: string) => new RegExp(`\\n\\s+(?:readonly |private |get |set )*${name}\\b\\s*[(:=;<]|\\n\\s+get ${name}\\(`).test(src);
  const words = new Set<string>();
  for (const c of usedCode) for (const m of c.matchAll(/\b(self|game)\.([A-Za-z_]\w*)/g)) words.add(`${m[1]}.${m[2]}`);
  // (what's on a copy's node, its own vars, and the game's: not members to look for)
  const skip = new Set(['self.vars', 'self.obj']);
  const missing = [...words].filter((w) => !skip.has(w) && !has(w.split('.')[1]));
  assert.deepEqual(missing, [], `members the runtime hasn't got: ${missing.join(', ')}`);
  // (and GameMaker's place_meeting, as a name)
  assert.ok(/place_meeting:/.test(src));
});

test('framework: in the 🧠 Thinking (AI) group, found by their words', () => {
  for (const d of MINE) assert.equal(d.group, '🧠 Thinking (AI)');
  assert.ok(findBehaviours('wander').some((b) => b.id === 'wander'));
  assert.ok(findBehaviours('boids').some((b) => b.id === 'flock'));
  assert.ok(findBehaviours('maze').some((b) => b.id === 'pathfinding'));
  assert.ok(findBehaviours('zombie').some((b) => b.id === 'followAttack'));
  for (const d of MINE) for (const s of d.settings) {
    if (s.kind === 'number') assert.ok(s.min !== undefined && s.max !== undefined, `${d.id}.${s.key}: a number has its smallest and biggest`);
    if (s.kind === 'choice') assert.ok((s.options ?? []).every(([, l]) => /\p{Extended_Pictographic}/u.test(l)), `${d.id}.${s.key}: choices have emoji`);
  }
});
test('framework: settings shown only when they mean something', () => {
  const obj = node('Piece');
  const w = withUse(obj, 'wander');
  assert.ok(shownSettings(w).some((s) => s.key === 'radius'));
  setSetting(w, 'area', 'room');
  assert.ok(!shownSettings(w).some((s) => s.key === 'radius'), 'anywhere in the room: no radius');
  const p = withUse(node('U'), 'pathfinding');
  assert.ok(shownSettings(p).some((s) => s.key === 'target') && !shownSettings(p).some((s) => s.key === 'message'));
  setSetting(p, 'to', 'message');
  assert.ok(!shownSettings(p).some((s) => s.key === 'target') && shownSettings(p).some((s) => s.key === 'message'));
  const f = withUse(node('Fish'), 'flock');
  assert.ok(!shownSettings(f).some((s) => s.key === 'leader'));
  setSetting(f, 'follow', 'node');
  assert.ok(shownSettings(f).some((s) => s.key === 'leader'));
  setSetting(f, 'apart', '');
  assert.equal(f.settings.apart, undefined, 'blank: its default (a little more than its size)');
});
test('framework: what the card warns about', () => {
  const both = node('Sheep');
  const w = withUse(both, 'wander');
  assert.equal(warnOf(w, both), null, 'Wander alone: nothing');
  withUse(both, 'flock');
  assert.match(warnOf(w, both) ?? '', /Flock moves it/);
  const pet = node('Pet');
  const pw = withUse(pet, 'wander');
  withUse(pet, 'pathfinding');
  assert.match(warnOf(pw, pet) ?? '', /Pathfinding goes to the nearest player/);
  const z = node('Zombie');
  const fa = withUse(z, 'followAttack', { sight: 300, lose: 100 });
  assert.match(warnOf(fa, z) ?? '', /gives up past 300 px instead/);
  const f = node('Fish');
  assert.match(warnOf(withUse(f, 'flock', { follow: 'node' }), f) ?? '', /Pick its leader/);
});
test('framework: a node renamed, the settings that name it follow', () => {
  const rock = node('Rock'), z = node('Zombie');
  const a = withUse(z, 'followAttack', { target: 'Rock' });
  const w = withUse(z, 'wander', { avoid: 'Tower, Rock' });
  assert.equal(renameNodeInBehaviours({ objects: [rock, z] } as any, 'Rock', 'Boulder'), 2);
  assert.equal(a.settings.target, 'Boulder');
  assert.equal(w.settings.avoid, 'Tower, Boulder');
});

// ============================================================
// 2. TURN INTO EVENTS
// ============================================================
const strip = (e: EventDef) => ({ type: e.type, param: e.param, actions: e.actions });
const SOME: Record<string, Settings> = {
  wander: { area: 'room', avoid: 'Rock', face: 'mirror' },
  flock: { follow: 'node', leader: 'Queen', others: 'Fish, Shark' },
  pathfinding: { to: 'message', message: 'come', ways: 'grid' },
  followAttack: { target: 'Player', round: false, after: 'stay' },
};
for (const def of MINE) {
  test(`turn into events: ${def.id} -- the same events, in its group, ahead of the node's own`, () => {
    const own: EventDef = { type: 'step', actions: [{ block: 'addScore', args: { amount: 1 } }] };
    const obj = node('Piece', [own]);
    withUse(obj, def.id, SOME[def.id]);
    const ran = behaviourEvents(obj);
    const put = turnIntoEvents(obj, 0);
    assert.deepEqual(put.map(strip), ran.map(strip));
    assert.ok(put.every((e) => e.group === def.name));
    assert.equal(usesOf(obj).length, 0);
    assert.equal(behaviourEvents(obj).length, 0);
    assert.deepEqual(obj.events.slice(0, put.length), put);
    assert.equal(obj.events[obj.events.length - 1], own);
  });
}
test('turn into events: off stays off', () => {
  const obj = node('Piece');
  const use = withUse(obj, 'followAttack');
  use.off = true;
  assert.equal(behaviourEvents(obj).length, 0, 'off: nothing in the game');
  const put = turnIntoEvents(obj, 0);
  assert.ok(put.length > 0 && put.every((e) => e.off === true));
});

// ============================================================
// 3. PLAY: a stand-in for runtime.ts -- the parts the behaviours' code uses
// ============================================================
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
const gapOf = (a: Inst, b: Inst) => Math.hypot(Math.max(0, Math.abs(a.cx - b.cx) - (a.w + b.w) / 2), Math.max(0, Math.abs(a.cy - b.cy) - (a.h + b.h) / 2));
/** The length of the way through the tiles, middle to middle (cells' middles, as the runtime finds it). */
const wayLength = (g: Game, x0: number, y0: number, x1: number, y1: number) => {
  const way = [{ x: x0, y: y0 }, ...g.findPath(x0, y0, x1, y1, true).slice(1, -1), { x: x1, y: y1 }];
  let d = 0;
  for (let i = 1; i < way.length; i++) d += Math.hypot(way[i].x - way[i - 1].x, way[i].y - way[i - 1].y);
  return d;
};
/** A message event of its own that notes each time it rings (and who sent it). */
const noting = (message: string): EventDef => ({ type: 'message', param: message, actions: [{ block: 'code', args: { code: `self.vars.heard = (self.vars.heard || []).concat(${JSON.stringify(message)} + '<' + (other ? other.name : ''));` } }] });

// ============================================================
// 🚶 WANDER
// ============================================================
test('play: Wander -- walks about near its home, rests between, never further than it should go', () => {
  seed(1);
  const g = new Game();
  const obj = node('Bug', [noting('sets off'), noting('rests')]);
  withUse(obj, 'wander');
  const b = g.make(obj, 380, 280);
  let far = 0, walked = 0, moving = 0, frames = 0, most = 0;
  g.play(60, () => {
    const step = Math.hypot(b.x - b.xprevious, b.y - b.yprevious);
    walked += step; frames++; if (step > 0.01) moving++; most = Math.max(most, step);
    far = Math.max(far, Math.hypot(b.cx - 400, b.cy - 300));
  });
  assert.ok(far <= 150 + 0.01, `never further than 150 px from home (${far.toFixed(1)})`);
  assert.ok(walked > 1500, `it walks (${walked.toFixed(0)} px in a minute)`);
  assert.ok(moving / frames > 0.3 && moving / frames < 0.9, `walks, and rests (${(moving / frames * 100).toFixed(0)}% of the time walking)`);
  assert.ok(most <= 1.5 + 1e-6, `at its speed, never faster (${most})`);
  const heard: string[] = b.vars.heard;
  assert.ok(heard.filter((h) => h === 'sets off<Bug').length >= 6, 'sets off, again and again');
  assert.ok(heard.filter((h) => h === 'rests<Bug').length >= 6, 'rests, again and again');
});
test('play: Wander 🗺️ anywhere in the room -- all over it, never out of it', () => {
  seed(2);
  const g = new Game();
  const obj = node('Bug'); withUse(obj, 'wander', { area: 'room', pause: 0.3, speed: 3 });
  const b = g.make(obj, 380, 280);
  const quarters = new Set<string>();
  let out = false;
  g.play(90, () => {
    quarters.add(`${b.cx < 400 ? 'L' : 'R'}${b.cy < 300 ? 'T' : 'B'}`);
    if (b.x < -0.01 || b.y < -0.01 || b.x + b.w > 800.01 || b.y + b.h > 600.01) out = true;
  });
  assert.equal(quarters.size, 4, `every quarter of the room (${[...quarters]})`);
  assert.ok(!out, 'never out of the room');
});
test('play: Wander -- keeps off solid tiles and the nodes named', () => {
  seed(3);
  const g = new Game();
  g.paint([
    '####################',
    '#..................#',
    '#..##.......##.....#',
    '#..##.......##.....#',
    '#..........#.......#',
    '#.......####.......#',
    '#..................#',
    '#....##........#...#',
    '#....##........#...#',
    '#..................#',
    '#........#.........#',
    '#........#.........#',
    '#..................#',
    '#..................#',
    '####################',
  ]);
  const rock = node('Rock', [], {}, 30);
  for (const [x, y] of [[300, 150], [500, 400], [200, 420], [600, 160]]) g.make(rock, x, y);
  const obj = node('Sheep', [], {}, 30); withUse(obj, 'wander', { radius: 400, avoid: 'Rock', pause: 0.2 });
  const sheep = [g.make(obj, 380, 260), g.make(obj, 60, 60), g.make(obj, 600, 480)];
  let bad = '', walked = 0;
  g.play(60, () => {
    for (const s of sheep) {
      walked += Math.hypot(s.x - s.xprevious, s.y - s.yprevious);
      if (g.onSolid(s)) bad ||= `on a wall at ${s.x.toFixed(1)}, ${s.y.toFixed(1)}`;
      if (g.all('Rock').some((r) => s.touches(r))) bad ||= `on a Rock at ${s.x.toFixed(1)}, ${s.y.toFixed(1)}`;
    }
  });
  assert.equal(bad, '', bad);
  assert.ok(walked > 3000, `they walk about (${walked.toFixed(0)} px)`);
});
test('play: Wander -- rests 0: it never stops', () => {
  seed(4);
  const g = new Game();
  const obj = node('Ant'); withUse(obj, 'wander', { pause: 0 });
  const a = g.make(obj, 380, 280);
  let moving = 0;
  g.play(20, () => { if (Math.hypot(a.x - a.xprevious, a.y - a.yprevious) > 0.01) moving++; });
  assert.ok(moving / (20 * 60) > 0.95, `walking ${(moving / 12).toFixed(0)}% of the time`);
});
test('play: Wander -- faces its way: 🔄 turned (side-view art mirrored, not upside down), ↔️ mirrored, 🚫 as it is', () => {
  for (const [face, facing] of [['turn', 0], ['turn', 180], ['turn', 90], ['mirror', 0], ['mirror', 180], ['none', 0]] as const) {
    seed(5);
    const g = new Game();
    const obj = node('Dog', [], {}); obj.sprite.facing = facing;
    withUse(obj, 'wander', { face, pause: 0, area: 'room' });
    const d = g.make(obj, 380, 280);
    let checked = 0;
    g.play(20, () => {
      const dx = d.x - d.xprevious, dy = d.y - d.yprevious;
      if (Math.hypot(dx, dy) < 0.5) return;
      const way = g.pointDirection(0, 0, dx, dy);
      const off = Math.abs(((way - d.angle) % 360 + 540) % 360 - 180);
      if (face === 'turn') {
        // (once it has turned: 12° a frame)
        if (off < 1) {
          checked++;
          // art facing left or right: mirrored (flipY) when it goes the other way, never upside down; up: never
          const back = Math.cos((d.angle - facing) * Math.PI / 180) < -0.01;
          assert.equal(d.flipY, facing === 90 ? false : back, `art facing ${facing}, going ${way.toFixed(0)}°`);
        }
      } else if (face === 'mirror') {
        assert.equal(d.angleUsed, false, 'never turned');
        if (Math.abs(Math.cos(way * Math.PI / 180)) > 0.3) { checked++; assert.equal(d.flipX, (dx < 0) !== (facing === 180), `mirrored to look its way (${way.toFixed(0)}°)`); }
      } else { checked++; assert.equal(d.angleUsed, false); assert.equal(d.flipX, false); assert.equal(d.flipY, false); }
    });
    assert.ok(checked > 100, `${face} ${facing}: looked at it walking (${checked})`);
  }
});
test('play: Wander -- the same at 30 and 120 frames a second', () => {
  const pace = (fps: number) => {
    seed(6);
    const g = new Game(fps);
    const obj = node('Ant'); withUse(obj, 'wander', { area: 'room', pause: 0.5, speed: 2 });
    const a = g.make(obj, 380, 280);
    let walked = 0, t = 0;
    g.play(30, () => { const s = Math.hypot(a.x - a.xprevious, a.y - a.yprevious); if (s > 0.01) { walked += s; t += g.dt; } });
    return { perSecond: walked / t, walking: t };
  };
  const slow = pace(30), fast = pace(120);
  near(slow.perSecond, 120, 2, 'walks 2 px a frame = 120 px a second, at 30 fps');
  near(fast.perSecond, 120, 2, '… and at 120 fps');
  near(slow.walking, fast.walking, 3, 'walking as long (s)');
});
test('play: Wander + ✋ Draggable -- it doesn’t walk while it’s held, and its home is where it’s put down', () => {
  seed(7);
  const g = new Game();
  const obj = node('Sheep'); withUse(obj, 'wander', { radius: 80, pause: 0.2 }); withUse(obj, 'draggable');
  const s = g.make(obj, 100, 100);
  g.play(2);
  g.press(s.cx, s.cy); g.frame();
  for (let i = 1; i <= 10; i++) { g.move(s.cx + 40, s.cy + 30); g.frame(); }
  const fx = 560, fy = 420;
  g.move(fx, fy); g.frame();
  const held = { x: s.x, y: s.y };
  g.play(1); // held still a second: it doesn't walk off from under the finger
  near(s.x, held.x, 0.01, 'held: x'); near(s.y, held.y, 0.01, 'held: y');
  g.release(); g.frame();
  const put = { x: s.cx, y: s.cy };
  assert.ok(Math.hypot(put.x - fx, put.y - fy) < 3, 'put down under the finger (where it held it)');
  g.frame();
  const home = s.vars._ai.home;
  near(home.x, put.x, 0.01, 'home where it was put down: x'); near(home.y, put.y, 0.01, 'y');
  let far = 0;
  g.play(30, () => { far = Math.max(far, Math.hypot(s.cx - home.x, s.cy - home.y)); });
  assert.ok(far <= 80 + 0.01 && far > 20, `wanders round its new home (${far.toFixed(1)})`);
});
test('play: Wander -- the copy the player controls isn’t moved by it; let go, it wanders again', () => {
  seed(8);
  const g = new Game();
  const obj = node('Hero', [], { playable: true }); withUse(obj, 'wander', { pause: 0 });
  const h = g.make(obj, 380, 280);
  g.play(1);
  g.controlledInst = h; g.frame();
  const at = { x: h.x, y: h.y };
  g.play(3);
  near(h.x, at.x, 0.01, 'x'); near(h.y, at.y, 0.01, 'y');
  g.controlledInst = null;
  g.play(2);
  assert.ok(Math.hypot(h.x - at.x, h.y - at.y) > 10, 'wanders again');
});
test('play: Wander -- turned into events, it plays the same', () => {
  const run = (turned: boolean) => {
    seed(9);
    const g = new Game();
    const obj = node('Bug'); withUse(obj, 'wander', { avoid: 'Rock' });
    if (turned) turnIntoEvents(obj, 0);
    g.make(node('Rock'), 450, 300);
    const b = g.make(obj, 380, 280);
    const track: number[] = [];
    g.play(20, () => track.push(b.x, b.y));
    return track;
  };
  assert.deepEqual(run(true), run(false));
});

// ============================================================
// 🐟 FLOCK
// ============================================================
/** How a flock does over a while: the share of them with another in sight, how alike their ways are, how near the
 *  nearest two ever come, how far from their leader they keep. */
function flockStats(g: Game, fish: Inst[], seconds: number, sees: number, leader?: Inst) {
  let withOthers = 0, lined = 0, linedN = 0, nearest = Infinity, fromLeader = 0, samples = 0, on = 0;
  g.play(seconds, () => {
    samples++;
    for (const a of fish) {
      let n = 0, hx = 0, hy = 0, mine = Infinity;
      for (const b of fish) {
        if (a === b) continue;
        const d = Math.hypot(a.cx - b.cx, a.cy - b.cy);
        nearest = Math.min(nearest, d); mine = Math.min(mine, d);
        if (d <= sees) { n++; const s = Math.hypot(b.hspeed, b.vspeed); if (s > 0.01) { hx += b.hspeed / s; hy += b.vspeed / s; } }
      }
      if (n) {
        withOthers++;
        const s = Math.hypot(a.hspeed, a.vspeed), hl = Math.hypot(hx, hy);
        if (s > 0.01 && hl > 0.01) { lined += (a.hspeed * hx + a.vspeed * hy) / s / hl; linedN++; }
      }
      if (leader) fromLeader += Math.hypot(a.cx - leader.cx, a.cy - leader.cy);
      // (on another: nearer than 0.8 of its size, middle to middle)
      if (mine < Math.max(a.w, a.h) * 0.8) on++;
    }
  });
  return { together: withOthers / (samples * fish.length), lined: lined / Math.max(1, linedN), nearest, on: on / (samples * fish.length), fromLeader: fromLeader / (samples * fish.length) };
}
const scatter = (g: Game, obj: ObjectDef, n: number) => Array.from({ length: n }, () => g.make(obj, 60 + Math.random() * 640, 60 + Math.random() * 440));

test('play: Flock -- keeps apart, lines up and keeps together (at least as well as the 🐦 Flock block, the Ant Trail’s guards)', () => {
  seed(10);
  const g = new Game();
  const obj = node('Fish', [], {}, 24); withUse(obj, 'flock', { speed: 2.2 });
  const fish = scatter(g, obj, 14);
  g.play(15);
  const mine = flockStats(g, fish, 10, 24 * 1.3 * 3.5);
  // the 🐦 Flock block as the Ant Trail uses it (speed 2.2, apart 26, turning 7° a frame), on the same fish
  seed(10);
  const g2 = new Game();
  const block = node('Fish', [{ type: 'step', actions: [{ block: 'code', args: { code: 'self.flock(\'Fish\', null, 2.2, 26, 7);' } }] }], {}, 24);
  const fish2 = scatter(g2, block, 14);
  g2.play(15);
  const theirs = flockStats(g2, fish2, 10, 24 * 1.3 * 3.5);
  console.log(`   🐟 Flock: in company ${(mine.together * 100).toFixed(0)}%, lined up ${mine.lined.toFixed(2)}, on another ${(mine.on * 100).toFixed(1)}% (nearest two ${mine.nearest.toFixed(1)} px)  ·  🐦 block: ${(theirs.together * 100).toFixed(0)}%, ${theirs.lined.toFixed(2)}, ${(theirs.on * 100).toFixed(1)}% (${theirs.nearest.toFixed(1)} px)`);
  assert.ok(mine.together >= 0.9, `nearly always in company (${mine.together})`);
  assert.ok(mine.lined >= 0.85, `going the same way (${mine.lined})`);
  assert.ok(mine.on <= 0.02, `hardly ever on one another (${mine.on})`);
  assert.ok(mine.together >= theirs.together - 0.02 && mine.lined >= theirs.lined - 0.02 && mine.on <= theirs.on + 0.005, 'at least as good as the block');
});
test('play: Flock -- follows its leader (the player) on the move, close round it and never piled on it (the Ant Trail’s guards pile on)', () => {
  const circle = (g: Game, q: Inst) => { const a = g.time * 0.5; q.x = 400 + Math.cos(a) * 200 - q.w / 2; q.y = 300 + Math.sin(a) * 150 - q.h / 2; };
  seed(11);
  const g = new Game();
  const queen = g.make(node('Queen', [], { playable: true }, 36), 400, 300);
  g.controlledInst = queen;
  const obj = node('Guard', [], {}, 20); withUse(obj, 'flock', { follow: 'player', speed: 2.2, apart: 26 });
  const guards = scatter(g, obj, 6);
  g.play(8, () => circle(g, queen));
  let mineFrom = 0, n = 0, mineOn = 0;
  g.play(12, () => { circle(g, queen); for (const a of guards) { mineFrom += Math.hypot(a.cx - queen.cx, a.cy - queen.cy); n++; if (a.touches(queen)) mineOn++; } });
  mineFrom /= n; mineOn /= n;
  seed(11);
  const g2 = new Game();
  const queen2 = g2.make(node('Queen', [], { playable: true }, 36), 400, 300);
  g2.controlledInst = queen2;
  const block = node('Guard', [{ type: 'step', actions: [{ block: 'code', args: { code: 'self.flock(\'Guard\', \'player\', 2.2, 26, 7);' } }] }], {}, 20);
  const guards2 = scatter(g2, block, 6);
  g2.play(8, () => circle(g2, queen2));
  let theirFrom = 0, m = 0, theirOn = 0;
  g2.play(12, () => { circle(g2, queen2); for (const a of guards2) { theirFrom += Math.hypot(a.cx - queen2.cx, a.cy - queen2.cy); m++; if (a.touches(queen2)) theirOn++; } });
  theirFrom /= m; theirOn /= m;
  console.log(`   👑 following a leader on the move: 🐟 Flock ${mineFrom.toFixed(0)} px from it, on it ${(mineOn * 100).toFixed(0)}% of the time  ·  🐦 block ${theirFrom.toFixed(0)} px, on it ${(theirOn * 100).toFixed(0)}%`);
  assert.ok(mineFrom < 80, `keeps up with its leader (${mineFrom.toFixed(0)} px away on average)`);
  assert.ok(mineOn <= 0.05 && mineOn <= theirOn, `and isn't on top of it (${(mineOn * 100).toFixed(1)}% of the time)`);
});
test('play: Flock -- a leader standing still: they gather round it and slow down, not on it', () => {
  seed(12);
  const g = new Game();
  const flag = g.make(node('Flag', [], {}, 30), 385, 285);
  const obj = node('Bee', [], {}, 20); withUse(obj, 'flock', { follow: 'node', leader: 'Flag', speed: 3 });
  const bees = scatter(g, obj, 8);
  g.play(10);
  let from = 0, speed = 0, n = 0;
  g.play(5, () => { for (const b of bees) { from += Math.hypot(b.cx - flag.cx, b.cy - flag.cy); speed += Math.hypot(b.x - b.xprevious, b.y - b.yprevious); n++; } });
  assert.ok(from / n < 90, `round it (${(from / n).toFixed(0)} px)`);
  assert.ok(speed / n < 1.5, `slowed down (${(speed / n).toFixed(2)} px a frame, of 3)`);
});
test('play: Flock -- stays in the room, never on a solid tile', () => {
  seed(13);
  const g = new Game();
  g.paint([
    '....................',
    '....................',
    '....####............',
    '....####......##....',
    '..............##....',
    '....................',
    '.........#####......',
    '....................',
    '...##...............',
    '...##.........###...',
    '....................',
    '....................',
    '.......##...........',
    '.......##...........',
    '....................',
  ]);
  const obj = node('Fish', [], {}, 20); withUse(obj, 'flock', { speed: 3 });
  const fish = Array.from({ length: 10 }, (_, i) => g.make(obj, 60 + (i % 5) * 140, 20 + Math.floor(i / 5) * 180));
  let bad = '', moved = 0;
  g.play(40, () => {
    for (const f of fish) {
      moved += Math.hypot(f.x - f.xprevious, f.y - f.yprevious);
      if (g.onSolid(f)) bad ||= `on a wall at ${f.x.toFixed(1)}, ${f.y.toFixed(1)}`;
      if (f.x < -0.01 || f.y < -0.01 || f.x + f.w > 800.01 || f.y + f.h > 600.01) bad ||= `out of the room at ${f.x.toFixed(1)}, ${f.y.toFixed(1)}`;
    }
  });
  assert.equal(bad, '', bad);
  assert.ok(moved > 10 * 40 * 60 * 1.5, `they keep swimming (${(moved / 10 / 40 / 60).toFixed(2)} px a frame)`);
});
test('play: Flock -- keeping apart 0 lets them bunch closer than keeping apart 3', () => {
  const closest = (k: number) => {
    seed(14);
    const g = new Game();
    const obj = node('Fish', [], {}, 20); withUse(obj, 'flock', { apartK: k, togetherK: 2 });
    const fish = scatter(g, obj, 10);
    g.play(10);
    return flockStats(g, fish, 5, 100).nearest;
  };
  const loose = closest(3), tight = closest(0);
  assert.ok(tight < loose, `0: ${tight.toFixed(1)} px, 3: ${loose.toFixed(1)} px`);
});
test('play: Flock -- the same at 30 and 120 frames a second', () => {
  const run = (fps: number) => {
    seed(15);
    const g = new Game(fps);
    g.width = 4000; g.height = 4000;
    const obj = node('Fish', [], {}, 20); withUse(obj, 'flock', { speed: 2, inside: false });
    const f = g.make(obj, 2000, 2000);
    g.play(2);
    const x = f.cx, y = f.cy;
    let path = 0;
    g.play(5, () => { path += Math.hypot(f.x - f.xprevious, f.y - f.yprevious); });
    return { perSecond: path / 5, straight: Math.hypot(f.cx - x, f.cy - y) };
  };
  const slow = run(30), fast = run(120);
  near(slow.perSecond, 120, 1.5, 'alone it swims 2 px a frame = 120 px a second, at 30 fps');
  near(fast.perSecond, 120, 1.5, '… and at 120 fps');
  near(slow.straight, fast.straight, 60, 'and gets about as far');
});

// ============================================================
// 🧭 PATHFINDING
// ============================================================
const MAZE = [
  '....................',
  '....................',
  '.......#............',
  '.......#....#.......',
  '.......#....#.......',
  '.......#....#.......',
  '.......#....#.......',
  '.......#....#.......',
  '.......######.......',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
  '....................',
];
test('play: Pathfinding -- round the walls to the nearest of a node, the shortest way; stops short; "arrived" once', () => {
  seed(20);
  const g = new Game();
  g.paint(MAZE);
  const bone = g.make(node('Bone', [], {}, 20), 390, 210); // inside the U
  const obj = node('Dog', [noting('arrived'), noting('no way there')], {}, 30);
  withUse(obj, 'pathfinding', { target: 'Bone', stop: 8 });
  const d = g.make(obj, 100, 280);
  const shortest = wayLength(g, d.cx, d.cy, bone.cx, bone.cy);
  let walked = 0, bad = '', most = 0;
  g.play(20, () => {
    const s = Math.hypot(d.x - d.xprevious, d.y - d.yprevious);
    walked += s; most = Math.max(most, s);
    if (g.onSolid(d)) bad ||= `on a wall at ${d.x.toFixed(1)}, ${d.y.toFixed(1)}`;
  });
  assert.equal(bad, '', bad);
  near(gapOf(d, bone), 8, 0.6, 'stopped 8 px short of it');
  assert.ok(walked <= shortest + 5, `the shortest way (${walked.toFixed(0)} px; through the cells' middles ${shortest.toFixed(0)})`);
  assert.ok(most <= 2 + 1e-6, 'at its speed');
  assert.deepEqual(d.vars.heard, ['arrived<Dog']);
  // the bone is taken somewhere else: off it goes again, and gets there again
  bone.x = 700; bone.y = 500;
  g.play(15);
  near(gapOf(d, bone), 8, 0.6, 'there again');
  assert.deepEqual(d.vars.heard, ['arrived<Dog', 'arrived<Dog']);
});
test('play: Pathfinding -- the way is found again when the place moves (and never more than 4 times a second)', () => {
  seed(21);
  const g = new Game();
  g.paint(MAZE);
  const cat = g.make(node('Cat', [], {}, 20), 390, 210);
  const obj = node('Dog', [], {}, 30); withUse(obj, 'pathfinding', { target: 'Cat', speed: 2 });
  const d = g.make(obj, 100, 500);
  let finds = 0;
  const real = g.findPath.bind(g);
  g.findPath = (...a: Parameters<Game['findPath']>) => { finds++; return real(...a); };
  // the cat runs round inside the U
  g.play(10, () => { cat.x = 330 + Math.cos(g.time * 2) * 40; cat.y = 210 + Math.sin(g.time * 2) * 40; });
  assert.ok(finds <= 10 * 4 + 1, `found again ${finds} times in 10 s`);
  assert.ok(gapOf(d, cat) < 30, `with the cat (${gapOf(d, cat).toFixed(1)} px off)`);
});
test('play: Pathfinding 👆 to a tap -- there round the walls, "arrived", and that’s its home now (🚶 Wander wanders there)', () => {
  seed(22);
  const g = new Game();
  g.paint(MAZE);
  const obj = node('Unit', [noting('arrived')], {}, 30);
  withUse(obj, 'pathfinding', { to: 'tap', stop: 0 }); withUse(obj, 'wander', { radius: 60 });
  const u = g.make(obj, 100, 100);
  g.play(1);
  g.tap(400, 220);
  let bad = '';
  g.play(15, () => { if (g.onSolid(u)) bad ||= `on a wall at ${u.x.toFixed(1)}, ${u.y.toFixed(1)}`; });
  assert.equal(bad, '', bad);
  assert.deepEqual(u.vars.heard, ['arrived<Unit'], 'got there');
  const home = u.vars._ai.home;
  near(home.x, 400, 1, 'its home: x'); near(home.y, 220, 1, 'its home: y');
  let far = 0;
  g.play(20, () => { far = Math.max(far, Math.hypot(u.cx - home.x, u.cy - home.y)); });
  assert.ok(far <= 60 + 0.01, `wanders round there (${far.toFixed(1)})`);
});
test('play: Pathfinding 📨 by a message -- to whoever sent it', () => {
  seed(23);
  const g = new Game();
  g.paint(MAZE);
  const flag = g.make(node('Flag', [{ type: 'step', actions: [] }], {}, 20), 390, 210);
  const obj = node('Unit', [], {}, 30); withUse(obj, 'pathfinding', { to: 'message', message: 'come', stop: 2 });
  const units = [g.make(obj, 100, 100), g.make(obj, 100, 500)];
  g.play(1);
  near(units[0].x, 100, 0.01, 'nowhere to go yet');
  g.run(() => g.send('come', 'Unit'), flag);
  g.play(15);
  for (const u of units) assert.ok(Math.hypot(u.cx - flag.cx, u.cy - flag.cy) <= 2.01, `at the flag (${Math.hypot(u.cx - flag.cx, u.cy - flag.cy).toFixed(2)})`);
  // sent by no one (or by itself): nothing changes
  const at = { x: units[0].x, y: units[0].y };
  g.run(() => g.send('come', units[0]), units[0]);
  g.play(2);
  near(units[0].x, at.x, 3, 'stays');
});
test('play: Pathfinding -- no way there: "no way there", once, and it stays', () => {
  seed(24);
  const g = new Game();
  g.paint([
    '....................',
    '....................',
    '..........#####.....',
    '..........#...#.....',
    '..........#...#.....',
    '..........#####.....',
    '....................',
  ]);
  const obj = node('Unit', [noting('no way there'), noting('arrived')], {}, 30); withUse(obj, 'pathfinding', { to: 'tap' });
  const u = g.make(obj, 100, 100);
  g.tap(490, 150);
  g.play(3);
  assert.deepEqual(u.vars.heard, ['no way there<Unit']);
  near(u.x, 100, 0.01, 'stays: x'); near(u.y, 100, 0.01, 'stays: y');
  // to a node shut in: it waits, says so once, and keeps looking
  const g2 = new Game();
  g2.paint(['....................', '....................', '..........#####.....', '..........#...#.....', '..........#...#.....', '..........#####.....']);
  g2.make(node('Gem', [], {}, 20), 470, 150);
  const o2 = node('Unit', [noting('no way there')], {}, 30); withUse(o2, 'pathfinding', { target: 'Gem' });
  const u2 = g2.make(o2, 100, 100);
  g2.play(5);
  assert.deepEqual(u2.vars.heard, ['no way there<Unit']);
  // a door opens: it goes in
  delete g2.tiles!.cells['10,3'];
  g2.play(10);
  assert.ok(gapOf(u2, g2.all('Gem')[0]) <= 8.6, 'in through the door');
});
test('play: Pathfinding ➕ along the grid -- cell by cell, across or up and down, never slantwise', () => {
  seed(25);
  const g = new Game();
  g.paint(MAZE);
  const obj = node('Pac', [noting('arrived')], {}, 30); withUse(obj, 'pathfinding', { to: 'tap', ways: 'grid', stop: 0 });
  const p = g.make(obj, 85, 85); // its middle on a cell's middle
  g.tap(420, 220);
  let slant = 0;
  g.play(15, () => { const dx = p.x - p.xprevious, dy = p.y - p.yprevious; if (Math.abs(dx) > 1e-6 && Math.abs(dy) > 1e-6) slant++; });
  assert.equal(slant, 0, `${slant} slantwise steps`);
  assert.deepEqual(p.vars.heard, ['arrived<Pac']);
  near(p.cx, 420, 0.01, 'on the middle of the tapped cell: x'); near(p.cy, 220, 0.01, 'y');
});
test('play: Pathfinding -- the same at 30 and 120 frames a second', () => {
  const run = (fps: number) => {
    seed(26);
    const g = new Game(fps);
    g.paint(MAZE);
    g.make(node('Bone', [], {}, 20), 390, 210);
    const obj = node('Dog', [], {}, 30); withUse(obj, 'pathfinding', { target: 'Bone', stop: 4, speed: 3 });
    const d = g.make(obj, 100, 280);
    let walked = 0, t = 0;
    g.play(20, () => { const s = Math.hypot(d.x - d.xprevious, d.y - d.yprevious); walked += s; if (s > 0.001) t = g.time; });
    return { walked, t, x: d.cx, y: d.cy };
  };
  const slow = run(30), fast = run(120);
  near(slow.walked, fast.walked, 4, 'the same way');
  near(slow.t, fast.t, 0.1, 'there as soon (s)');
  near(slow.x, fast.x, 1, 'at the same place: x'); near(slow.y, fast.y, 1, 'y');
});
test('play: Pathfinding -- to the player (blank): the others go to it; the player’s own copy it leaves alone', () => {
  seed(27);
  const g = new Game();
  const obj = node('Hero', [], { playable: true }, 30); withUse(obj, 'pathfinding', { stop: 10 });
  const a = g.make(obj, 100, 100), b = g.make(obj, 600, 400);
  g.controlledInst = a;
  g.play(8);
  near(a.x, 100, 0.01, 'the one controlled: stays');
  assert.ok(gapOf(a, b) <= 10.6, `the other one follows it (${gapOf(a, b).toFixed(1)})`);
});

// ============================================================
// 🎯 FOLLOW & ATTACK
// ============================================================
/** A target that takes hit points from each attack -- the sender's own variable damage, as ❤️ Health & damage does -- and is destroyed at 0. */
const victim = (name: string, hp: number, size = 30) => node(name, [{
  type: 'message', param: 'attack', actions: [{ block: 'code', args: { code: `self.vars.hp = (self.vars.hp ?? ${hp}) - other.vars.damage;\nself.vars.hits = (self.vars.hits || 0) + 1;\nif (self.vars.hp <= 0) self.destroy();\n` } }],
}], {}, size);

test('play: Follow & attack -- spots it in sight, chases it, stops near enough, attacks every second ("attack" to it, "attacked" to itself)', () => {
  seed(30);
  const g = new Game();
  const player = g.make(victim('Player', 1000), 360, 285);
  g.controlledInst = player;
  const zobj = node('Zombie', [noting('spotted'), noting('attacked'), noting('lost it')], {}, 30);
  withUse(zobj, 'followAttack', { damage: 7 });
  const z = g.make(zobj, 100, 285);
  g.frame();
  assert.deepEqual(z.vars.heard, ['spotted<Zombie'], 'spotted at once (230 px apart, edge to edge: it sees 250)');
  let most = 0;
  g.play(5, () => { most = Math.max(most, Math.hypot(z.x - z.xprevious, z.y - z.yprevious)); });
  near(most, 2.5, 1e-6, 'chases at 2.5 px a frame');
  const gp = gapOf(z, player);
  assert.ok(gp <= 4 && gp >= 0.8 * 4 - 0.01, `stands near enough to attack (${gp.toFixed(2)} px)`);
  const hits = player.vars.hits;
  g.play(5);
  near(player.vars.hits - hits, 5, 1, 'an attack a second');
  near(player.vars.hp, 1000 - 7 * player.vars.hits, 0, 'each takes its damage (7: its variable damage)');
  assert.equal(z.vars.damage, 7, 'its damage is its own variable damage');
  const own = (z.vars.heard as string[]).filter((h) => h === 'attacked<Zombie').length;
  assert.equal(own, player.vars.hits, 'it tells itself "attacked" at each of its attacks');
  assert.equal(g.sent.filter((m) => m === 'Player:attack<Zombie').length, player.vars.hits, 'the player hears "attack" from the zombie');
  assert.ok(z.angleUsed, 'faced its way');
});
test('play: Follow & attack -- the offered "When it attacks" ("attacked") runs for its own attacks, not when it’s attacked', () => {
  seed(31);
  const g = new Game();
  const mk = (name: string, foe: string) => {
    const obj = node(name, [], {}, 30);
    const use = withUse(obj, 'followAttack', { target: foe, every: 0.5 });
    addOptional(obj, use, 'attacks');
    obj.events[obj.events.length - 1].actions.push({ block: 'code', args: { code: 'self.vars.swings = (self.vars.swings || 0) + 1;' } });
    return obj;
  };
  const knight = g.make(mk('Knight', 'Orc'), 100, 300), orc = g.make(mk('Orc', 'Knight'), 350, 300);
  g.play(6);
  const kHits = g.sent.filter((m) => m === 'Orc:attack<Knight').length, oHits = g.sent.filter((m) => m === 'Knight:attack<Orc').length;
  assert.ok(kHits > 3 && oHits > 3, `they fight (${kHits}, ${oHits})`);
  assert.equal(knight.vars.swings, kHits, 'the knight swings at each of its own attacks (“attacked”), not when it’s hit (“attack”)');
  assert.equal(orc.vars.swings, oHits, 'the orc too');
  assert.equal(g.sent.filter((m) => m === 'Knight:attack<Knight' || m === 'Orc:attack<Orc').length, 0, '“attack” goes only to the one attacked');
});
test('play: Follow & attack -- not beyond its sight; walls block its sight (unless they don’t)', () => {
  seed(32);
  const g = new Game();
  const player = g.make(victim('Player', 100), 400, 285); g.controlledInst = player;
  const zobj = node('Zombie', [noting('spotted')], {}, 30); withUse(zobj, 'followAttack', { sight: 200 });
  const z = g.make(zobj, 100, 285);
  g.play(2);
  assert.equal(z.vars.heard, undefined, '270 px apart: not seen');
  near(z.x, 100, 0.01, 'and not chased');
  player.x = 300; g.play(0.1);
  assert.deepEqual(z.vars.heard, ['spotted<Zombie'], '170 px: seen');
  for (const walls of [true, false]) {
    const g2 = new Game();
    g2.paint(['..........', '..........', '..........', '..........', '..........', '..........', '.....#....', '.....#....', '.....#....', '..........']);
    const p2 = g2.make(victim('Player', 100), 300, 285); g2.controlledInst = p2;
    const o = node('Zombie', [noting('spotted')], {}, 30); withUse(o, 'followAttack', { walls });
    const z2 = g2.make(o, 100, 285);
    g2.play(1);
    assert.deepEqual(z2.vars.heard, walls ? undefined : ['spotted<Zombie'], walls ? 'behind a wall: not seen' : 'seen through the wall');
  }
});
test('play: Follow & attack -- gives up past its distance ("lost it") and goes back home; ⚑ carries on from there', () => {
  for (const after of ['home', 'stay']) {
    seed(33);
    const g = new Game();
    const player = g.make(victim('Player', 1000), 360, 285); g.controlledInst = player;
    const zobj = node('Zombie', [noting('spotted'), noting('lost it')], {}, 30); withUse(zobj, 'followAttack', { after, lose: 400 });
    const z = g.make(zobj, 100, 285);
    g.play(3);
    assert.ok(Math.abs(z.x - 100) > 100, 'chasing');
    player.x = 2000; player.y = 285; g.width = 2400;
    g.frame();
    assert.deepEqual(z.vars.heard, ['spotted<Zombie', 'lost it<Zombie']);
    const where = { x: z.cx, y: z.cy };
    g.play(8);
    if (after === 'home') { near(z.cx, 115, 0.6, 'home again: x'); near(z.cy, 300, 0.6, 'y'); }
    else { near(z.cx, where.x, 0.01, 'stays where it lost it'); near(z.vars._ai.home.x, where.x, 0.01, 'its home now'); }
    assert.equal(z.vars._ai.want.chase, false, 'it doesn’t want to move it any more');
    near(z.hspeed, 0, 0, 'stopped');
  }
});
test('play: Follow & attack -- out of sight: to where it last saw it, looks there, then gives up', () => {
  seed(34);
  const g = new Game();
  g.paint(['....................', '....................', '....................', '....................', '..........#.........', '..........#.........', '..........#.........', '..........#.........', '..........#.........', '....................']);
  const player = g.make(victim('Player', 1000), 330, 285); g.controlledInst = player;
  const zobj = node('Zombie', [noting('spotted'), noting('lost it')], {}, 30); withUse(zobj, 'followAttack', { round: false });
  const z = g.make(zobj, 100, 285);
  g.frame();
  const seenAt = { x: player.cx, y: player.cy };
  player.x = 500; player.y = 200; // behind the wall, in reach
  g.play(2.5);
  assert.deepEqual(z.vars.heard, ['spotted<Zombie'], 'still looking');
  assert.ok(Math.hypot(z.cx - seenAt.x, z.cy - seenAt.y) < 30, 'where it last saw it');
  g.play(1.5);
  assert.deepEqual(z.vars.heard, ['spotted<Zombie', 'lost it<Zombie'], 'gives up after 3 s');
});
test('play: Follow & attack -- goes round walls to get to it (as 🧭 Pathfinding does); straight at it, the wall stops it', () => {
  for (const round of [true, false]) {
    seed(35);
    const g = new Game();
    g.paint(MAZE);
    const player = g.make(victim('Player', 1000), 390, 210); g.controlledInst = player; // inside the U
    const zobj = node('Zombie', [], {}, 30); withUse(zobj, 'followAttack', { round, walls: false, sight: 400 });
    const z = g.make(zobj, 330, 380); // under it, the U's floor between them
    let bad = '';
    g.play(12, () => { if (g.onSolid(z)) bad ||= 'on a wall'; });
    assert.equal(bad, '');
    if (round) assert.ok(player.vars.hits >= 5, `got round to it and attacks (${player.vars.hits})`);
    else assert.equal(player.vars.hits, undefined, 'stuck under the wall');
  }
});
test('play: Follow & attack + 🚶 Wander -- wanders, chases what it spots, wanders again -- the same in either order', () => {
  const run = (order: string[]) => {
    seed(36);
    const g = new Game();
    const player = g.make(victim('Player', 1000), 760, 560); g.controlledInst = player;
    const zobj = node('Zombie', [noting('spotted'), noting('lost it'), noting('sets off')], {}, 30);
    for (const id of order) withUse(zobj, id, id === 'wander' ? { radius: 100 } : { sight: 150, lose: 300 });
    const z = g.make(zobj, 185, 285);
    const track: number[] = [];
    let far = 0;
    g.play(10, () => { track.push(z.x, z.y); far = Math.max(far, Math.hypot(z.cx - 200, z.cy - 300)); });
    assert.ok(far > 40 && far <= 100.01, `wandering round home (${far.toFixed(1)})`);
    player.x = z.x + 120; player.y = z.y; // it comes into sight
    g.play(4, () => track.push(z.x, z.y));
    assert.ok(player.vars.hits >= 2, 'chased it and attacked');
    assert.equal(z.vars._wander.drove, false, 'Wander waits');
    player.x = 2000; g.width = 2400; // gone
    g.play(10, () => track.push(z.x, z.y));
    const heard = (z.vars.heard as string[]).filter((h) => h !== 'sets off<Zombie');
    assert.deepEqual(heard, ['spotted<Zombie', 'lost it<Zombie']);
    assert.ok(z.vars._wander.drove, 'wandering again');
    assert.ok(Math.hypot(z.cx - 200, z.cy - 300) <= 100.01, 'back home');
    return track;
  };
  assert.deepEqual(run(['wander', 'followAttack']), run(['followAttack', 'wander']), 'the same, whichever was added first');
});
test('play: Follow & attack + 🧭 Pathfinding -- sent somewhere, it fights what it meets on the way, then goes on', () => {
  seed(37);
  const g = new Game();
  const orc = g.make(victim('Orc', 3), 400, 280);
  const obj = node('Knight', [noting('arrived'), noting('spotted'), noting('lost it')], {}, 30);
  withUse(obj, 'pathfinding', { to: 'tap', stop: 0 }); withUse(obj, 'followAttack', { target: 'Orc', every: 0.5, damage: 1 });
  const k = g.make(obj, 50, 280);
  g.tap(750, 295);
  g.play(15);
  assert.equal(orc.alive, false, 'the orc is beaten (3 attacks)');
  assert.deepEqual(k.vars.heard, ['spotted<Knight', 'lost it<Knight', 'arrived<Knight']);
  near(k.cx, 750, 0.01, 'and it got where it was sent: x'); near(k.cy, 295, 0.01, 'y');
});
test('play: Follow & attack -- on the copy the player controls it never moves it, but still attacks what comes near', () => {
  seed(38);
  const g = new Game();
  const hero = node('Hero', [], { playable: true }, 30); withUse(hero, 'followAttack', { target: 'Slime', range: 10, every: 0.5 });
  const h = g.make(hero, 300, 300); g.controlledInst = h;
  const slime = g.make(victim('Slime', 100), 450, 300);
  g.play(3);
  near(h.x, 300, 0.01, 'the player moves it, not the behaviour');
  assert.equal(slime.vars.hits, undefined, 'out of range: no attack');
  slime.x = 335; // within 10 px
  g.play(2);
  near(slime.vars.hits, 4, 1, 'attacked every half second');
});
test('play: Follow & attack -- a crowd chasing one doesn’t stand on each other', () => {
  seed(39);
  const g = new Game();
  const player = g.make(victim('Player', 1e9), 400, 285); g.controlledInst = player;
  const zobj = node('Zombie', [], {}, 30); withUse(zobj, 'followAttack', { sight: 600 });
  const zs = [[100, 100], [700, 100], [100, 500], [700, 500], [400, 40], [400, 560]].map(([x, y]) => g.make(zobj, x, y));
  g.play(10);
  let closest = Infinity;
  for (const a of zs) for (const b of zs) if (a !== b) closest = Math.min(closest, Math.hypot(a.cx - b.cx, a.cy - b.cy));
  assert.ok(closest > 30 * 0.5, `the nearest two ${closest.toFixed(1)} px apart (30 px zombies)`);
  assert.ok(zs.every((z) => gapOf(z, player) < 40), 'all round the player');
});
test('play: Follow & attack -- the same at 30 and 120 frames a second', () => {
  const run = (fps: number) => {
    seed(40);
    const g = new Game(fps);
    const player = g.make(victim('Player', 1e9), 500, 285); g.controlledInst = player;
    const zobj = node('Zombie', [], {}, 30); withUse(zobj, 'followAttack', { sight: 400, every: 0.75 });
    const z = g.make(zobj, 100, 285);
    let reached = -1;
    g.play(12, () => { if (reached < 0 && gapOf(z, player) <= 4) reached = g.time; });
    return { reached, hits: player.vars.hits };
  };
  const slow = run(30), fast = run(120);
  near(slow.reached, fast.reached, 2 / 30 + 0.001, 'reaches it as soon (s: within two of the slow one’s frames -- it sees at the end of one, chases from the next)');
  near(slow.hits, fast.hits, 1, 'as many attacks');
});
test('play: Follow & attack -- turned into events, it plays the same', () => {
  const run = (turned: boolean) => {
    seed(41);
    const g = new Game();
    g.paint(MAZE);
    const player = g.make(victim('Player', 1e9), 390, 210); g.controlledInst = player;
    const zobj = node('Zombie', [], {}, 30); withUse(zobj, 'followAttack', { walls: false, sight: 500 }); withUse(zobj, 'wander');
    if (turned) { turnIntoEvents(zobj, 0); turnIntoEvents(zobj, 0); }
    const z = g.make(zobj, 330, 380);
    const track: number[] = [];
    g.play(10, () => track.push(z.x, z.y, player.vars.hits ?? 0));
    return track;
  };
  assert.deepEqual(run(true), run(false));
});
test('play: Follow & attack -- what it chases destroyed: "lost it", back home', () => {
  seed(42);
  const g = new Game();
  const rat = g.make(victim('Rat', 2, 20), 300, 290);
  const obj = node('Cat', [noting('lost it')], {}, 30); withUse(obj, 'followAttack', { target: 'Rat', every: 0.3 });
  const c = g.make(obj, 100, 285);
  g.play(6);
  assert.equal(rat.alive, false);
  assert.deepEqual(c.vars.heard, ['lost it<Cat']);
  near(c.cx, 115, 0.6, 'home');
});
test('play: Follow & attack -- carried into another room: nothing chased, home where it is', () => {
  seed(43);
  const g = new Game();
  const player = g.make(victim('Player', 1e9), 300, 285); g.controlledInst = player;
  const obj = node('Dog', [noting('lost it')], {}, 30); withUse(obj, 'followAttack'); withUse(obj, 'wander');
  const d = g.make(obj, 100, 285);
  g.play(2);
  assert.ok(d.vars._chase.target !== null, 'chasing');
  // (carried into a new room: placed elsewhere, its "When a room starts" -- what it chased is in the old room)
  player.destroy(); d.x = 600; d.y = 100;
  g.roomStart();
  assert.equal(d.vars._chase.target, null);
  assert.equal(d.vars._ai.want.chase, false);
  near(d.vars._ai.home.x, d.cx, 0.01, 'home: x'); near(d.vars._ai.home.y, d.cy, 0.01, 'y');
  g.play(1);
  assert.equal(d.vars.heard, undefined, 'nothing lost: there was nothing to chase here');
});

// ============================================================
// 🧠 TOGETHER, AND ON EVERY KIND OF NODE
// ============================================================
test('play: Flock + Follow & attack -- a shoal of piranhas flocks, chases what it spots, then flocks again', () => {
  seed(50);
  const g = new Game();
  const fish = g.make(victim('Fish', 3, 20), 700, 80);
  const obj = node('Piranha', [noting('spotted'), noting('lost it')], {}, 20);
  withUse(obj, 'flock', { speed: 2 }); withUse(obj, 'followAttack', { target: 'Fish', sight: 60, after: 'stay', every: 0.4, speed: 3 });
  const shoal = Array.from({ length: 6 }, (_, i) => g.make(obj, 300 + (i % 3) * 30, 300 + Math.floor(i / 3) * 30));
  g.play(4);
  assert.ok(shoal.every((p) => p.vars._flock.drove), 'flocking');
  // the fish swims into them
  fish.x = shoal[0].cx + 40; fish.y = shoal[0].cy;
  g.play(4);
  assert.equal(fish.alive, false, 'eaten');
  g.play(3);
  assert.ok(shoal.every((p) => p.vars._ai.want.chase === false && p.vars._flock.drove), 'flocking again');
  const spotted = shoal.filter((p) => (p.vars.heard ?? []).includes('spotted<Piranha'));
  assert.ok(spotted.length >= 1 && spotted.every((p) => p.vars.heard.includes('lost it<Piranha')), 'those that chased it lost it (it’s gone)');
});
test('play: a live 3D model and sprite sheets -- turned by its angle (never flipped); mirrored only where that means something', () => {
  const run = (sprite: Partial<ObjectDef['sprite']>, face: string) => {
    seed(51);
    const g = new Game();
    const obj = node('Thing', [], {}, 40);
    Object.assign(obj.sprite, sprite);
    withUse(obj, 'wander', { face, area: 'room', pause: 0 });
    const t = g.make(obj, 380, 280);
    let flipX = false, flipY = false, left = 0;
    g.play(15, () => { flipX ||= t.flipX; flipY ||= t.flipY; if (t.x < t.xprevious - 0.5) left++; });
    assert.ok(left > 30, 'it went left, often');
    return { angleUsed: t.angleUsed, flipX, flipY };
  };
  assert.deepEqual(run({ shape: 'model' }, 'turn'), { angleUsed: true, flipX: false, flipY: false }, '3D model, turned: by its angle');
  assert.deepEqual(run({ shape: 'model' }, 'mirror'), { angleUsed: false, flipX: false, flipY: false }, '3D model, mirrored: it faces its way by itself');
  assert.deepEqual(run({ shape: 'sheet', sheet: { directions: 8 } as any }, 'turn'), { angleUsed: true, flipX: false, flipY: false }, 'a sheet of 8 directions: its row by its angle');
  assert.deepEqual(run({ shape: 'sheet', sheet: { directions: 1 } as any }, 'turn'), { angleUsed: true, flipX: false, flipY: true }, 'a one-way sheet: turned, upright');
  assert.deepEqual(run({ shape: 'image', facing: 180 }, 'mirror'), { angleUsed: false, flipX: true, flipY: false }, 'a picture facing left, mirrored');
});
test('play: a thinking behaviour switched off does nothing -- Flock off, Wander moves it; on, Flock does', () => {
  for (const off of [true, false]) {
    seed(52);
    const g = new Game();
    const obj = node('Sheep', [], {}, 30);
    withUse(obj, 'wander', { pause: 0 });
    const f = withUse(obj, 'flock');
    if (off) f.off = true;
    const sh = g.make(obj, 380, 280);
    g.play(3);
    assert.equal(sh.vars._wander.drove, off, off ? 'Wander moves it' : 'Wander waits');
    assert.equal(sh.vars._flock?.drove ?? false, !off, off ? 'no flocking at all' : 'Flock moves it');
    assert.ok(Math.hypot(sh.x - 380, sh.y - 280) > 20, 'it moves either way');
  }
});
test('play: Pathfinding ➕ + 🧲 Grid snapping + ✋ Draggable -- a piece put on a cell walks cell by cell to where it’s sent', () => {
  seed(53);
  const g = new Game();
  g.paint(MAZE);
  const obj = node('Knight', [noting('arrived')], {}, 30);
  withUse(obj, 'draggable'); withUse(obj, 'gridSnap'); withUse(obj, 'pathfinding', { to: 'tap', ways: 'grid', stop: 0 });
  const k = g.make(obj, 93, 97); // snapped onto its cell as it's made
  near(k.cx, 100, 0.01, 'on its cell: x'); near(k.cy, 100, 0.01, 'y');
  // dragged to another cell and let go there: snapped
  g.press(k.cx, k.cy); g.frame();
  for (const [x, y] of [[120, 120], [160, 160], [181, 263]]) { g.move(x, y); g.frame(); }
  g.release(); g.frame(); g.frame();
  near(k.cx, 180, 0.01, 'snapped: x'); near(k.cy, 260, 0.01, 'y');
  // sent to a cell inside the U: cell by cell, never slantwise, onto that cell's middle
  g.tap(420, 220);
  let slant = 0;
  g.play(12, () => { const dx = k.x - k.xprevious, dy = k.y - k.yprevious; if (Math.abs(dx) > 1e-6 && Math.abs(dy) > 1e-6) slant++; });
  assert.equal(slant, 0);
  assert.deepEqual(k.vars.heard, ['arrived<Knight']);
  near(k.cx, 420, 0.01, 'on the cell: x'); near(k.cy, 220, 0.01, 'y');
});
test('play: a piece on a 🔲 board is its board’s to place: none of them moves it', () => {
  seed(55);
  const g = new Game();
  const player = g.make(victim('Player', 1e9), 200, 285); g.controlledInst = player;
  const obj = node('Pawn', [], {}, 30);
  withUse(obj, 'wander', { pause: 0 }); withUse(obj, 'flock'); withUse(obj, 'followAttack');
  const p = g.make(obj, 100, 285);
  (p as any).onGrid = { col: 0, row: 0 };
  g.play(3);
  near(p.x, 100, 0.01, 'x'); near(p.y, 285, 0.01, 'y');
});
test('play: Pathfinding -- carried into another room: nowhere to go yet', () => {
  seed(54);
  const g = new Game();
  const obj = node('Unit', [], {}, 30); withUse(obj, 'pathfinding', { to: 'tap' });
  const u = g.make(obj, 100, 100);
  g.tap(700, 500); g.play(1);
  assert.ok(u.vars._path.goal, 'on its way');
  u.x = 300; u.y = 300; g.roomStart();
  assert.equal(u.vars._path.goal, null);
  g.play(1);
  near(u.x, 300, 0.01, 'stays');
});

// ------------------------------------------------------------
Math.random = realRandom;
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🧠 thinking behaviours: all ${passed} tests passed`);
