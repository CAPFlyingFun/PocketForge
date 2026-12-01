// scripts/test-joint.mts
// ------------------------------------------------------------
// 🪢 Tests for joints set up without blocks: the 🪢 Hangs by a joint behaviour (behaviours/joint.ts) and the Joint
// editor's ▶ Try it (points/jointTry.ts), without a browser:
//   npx tsx scripts/test-joint.mts
//
//  1. ITS SETTINGS read as the game uses them (blank lengths and weights, kept in range); its summary and warnings;
//     settings shown only when they matter; the 🪢 Join block's very code.
//  2. COMPILE: every setting makes events whose code compiles in the runtime's own wrapper -- no `var`, no top-level
//     `return` -- and so does every event it offers; words are never code.
//  3. ▶ TRY IT (jointTry.ts): where it starts (under the point, behind it when towed, over it floating, on it for a
//     spring); a pin swings at its length, a rope is slack inside it, a towed trailer follows, a spring settles back,
//     a balloon floats up; quick starts.
//  4. THE REAL RUNTIME (runtime.ts's own Game, its page stubbed), plain and turned into events: placed before what it
//     hangs from in the room and after it; the nearest one; joined on a message; let go on one; what it hangs from
//     destroyed (let go, or destroyed with it); a copy made while playing; one to hang from made later; its weight;
//     📨 joined and let go, once each; the block it shares its code with.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { Action, EventDef, ObjectDef, Project } from '../src/types.ts';
import {
  BEHAVIOUR_MAP, addBehaviour, addOptional, behaviourEvents, optionalOf, setSetting, settingsOf, shownSettings, summaryOf, turnIntoEvents, usesOf, warnOf,
  type BehaviourUse, type Settings,
} from '../src/behaviours/index.ts';
import { joinCall, jointSetup, ropeLine } from '../src/behaviours/joint.ts';
import { JOINT_STARTS, shownLength, startOffset, startTry, swayAt, tryCopy } from '../src/points/jointTry.ts';
import { pointAt } from '../src/points.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 4).join('\n   ') ?? err}`); }
}

type Fn = (self: unknown, game: unknown, other: unknown) => void;
function compileEvent(def: EventDef): Fn {
  const body = `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
  return new Function('self', 'game', 'other', body) as Fn;
}
const sprite = (emoji = '⚫', w = 40, h = 40, extra: Record<string, unknown> = {}) => ({ shape: 'emoji' as const, emoji, color: '#fff', w, h, ...extra });
const node = (name: string, events: EventDef[] = [], extra: Partial<ObjectDef> = {}): ObjectDef => ({ id: 'o-' + name, name, sprite: sprite(), events, ...extra });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};
const codeBlock = (text: string): Action => ({ block: 'code', args: { code: text } });
/** A crane: 120 × 40, its Hook at the middle of its bottom edge. */
const crane = (name = 'Crane') => node(name, [], { sprite: sprite('🏗', 120, 40, { points: [{ name: 'Hook', x: 0.5, y: 1 }] }) as ObjectDef['sprite'] });
const def = BEHAVIOUR_MAP.joint;

// ------------------------------------------------------------
// 1. ITS SETTINGS
// ------------------------------------------------------------
test('it is registered in 🏃 Moving', () => { assert.ok(def); assert.equal(def.group, '🏃 Moving'); });
test('its settings, read as the game uses them', () => {
  const j0 = jointSetup({});
  assert.deepEqual(j0, { to: '', point: '', kind: 'rope', length: null, turn: 'own', friction: 0, stiffness: 0.1, damping: 0.1, gravity: null, dies: false, when: 'made', message: 'join', letGo: '', show: 'line', lineColour: '#d9dde5', lineWidth: 3 });
  assert.equal(jointSetup({ lineColour: 'red; game.x = 1' }).lineColour, '#d9dde5', 'a colour, or the rope’s own');
  assert.equal(jointSetup({ lineColour: '#ff8800', lineWidth: 99 }).lineWidth, 40);
  assert.equal(jointSetup({ show: 'none' }).show, 'none');
  const j = jointSetup({ to: ' Crane ', point: 'Hook ', kind: 'pin', length: '120', turn: 'away', friction: 3, stiffness: -1, damping: 'x', gravity: 99, dies: 'yes', when: 'message', message: '', letGo: ' drop ' });
  assert.equal(j.to, 'Crane'); assert.equal(j.point, 'Hook'); assert.equal(j.kind, 'pin'); assert.equal(j.length, 120);
  assert.equal(j.turn, 'away'); assert.equal(j.friction, 1); assert.equal(j.stiffness, 0); assert.equal(j.damping, 0.1);
  assert.equal(j.gravity, 5, 'kept in range'); assert.equal(j.dies, true); assert.equal(j.when, 'message'); assert.equal(j.message, 'join', 'blank: "join"'); assert.equal(j.letGo, 'drop');
  assert.equal(jointSetup({ kind: 'from-a-newer-version', turn: 'sideways' }).kind, 'rope');
  assert.equal(jointSetup({ turn: 'sideways' }).turn, 'own');
  assert.equal(jointSetup({ length: -5 }).length, 0);
  assert.equal(jointSetup({ gravity: '' }).gravity, null, 'blank: its own');
  assert.equal(jointSetup({ gravity: -0.2 }).gravity, -0.2);
});
test('its code is the 🪢 Join block’s', () => {
  assert.equal(joinCall(jointSetup({ to: 'Crane', point: 'Hook', kind: 'pin', length: 100, turn: 'away', friction: 0.02 })),
    'self.joinTo("Crane", { kind: "pin", point: "Hook", length: 100, turn: "away", friction: 0.02, stiffness: 0.1, damping: 0.1, dies: false })');
  assert.equal(joinCall(jointSetup({ to: 'Car', kind: 'spring', turn: 'own' })),
    'self.joinTo("Car", { kind: "spring", point: "", turn: "", friction: 0, stiffness: 0.1, damping: 0.1, dies: false })', 'no length: how far it is');
  // (the block with the same boxes writes the same call)
  const blockCode = eventToCode({ type: 'create', actions: [{ block: 'joinTo', args: { object: 'Crane', point: 'Hook', kind: 'pin', length: '100', turn: 'away', friction: 0.02, stiffness: 0.1, damping: 0.1, dies: 'no' } }] });
  assert.ok(blockCode.includes('self.joinTo("Crane", { kind: "pin", point: "Hook", length: 100, turn: "away", friction: 0.02, stiffness: 0.1, damping: 0.1, dies: false });'), blockCode);
});
test('summaries and warnings', () => {
  const obj = node('Ball');
  const use = withUse(obj, 'joint');
  assert.equal(summaryOf(use), '🪢 rope from (nothing yet) · as far as it is');
  assert.match(warnOf(use, obj) ?? '', /Pick what it hangs from/);
  setSetting(use, 'to', 'Crane'); setSetting(use, 'point', 'Hook'); setSetting(use, 'kind', 'pin'); setSetting(use, 'length', 100); setSetting(use, 'gravity', 0.5); setSetting(use, 'turn', 'away');
  assert.equal(summaryOf(use), '📌 pin from Crane’s Hook · 100 px · ⬇ 0.5 · hangs from it');
  assert.equal(warnOf(use, obj), null);
  setSetting(use, 'kind', 'spring'); setSetting(use, 'gravity', -0.25); setSetting(use, 'turn', 'with'); setSetting(use, 'when', 'message'); setSetting(use, 'message', 'grab'); setSetting(use, 'letGo', 'drop'); setSetting(use, 'dies', true); setSetting(use, 'point', '');
  assert.equal(summaryOf(use), '🌀 spring from Crane’s pivot · ⬆ 0.25 · turns with it · 📨 grab · let go on 📨 drop · destroyed with it');
  setSetting(use, 'letGo', 'grab');
  assert.match(warnOf(use, obj) ?? '', /same message/);
});
test('settings shown only when they matter', () => {
  const keys = (s: Settings) => { const o = node('X'); return shownSettings(withUse(o, 'joint', s)).map((d) => d.key); };
  const rope = keys({});
  assert.ok(rope.includes('length') && rope.includes('friction'));
  for (const k of ['stiffness', 'damping', 'message']) assert.ok(!rope.includes(k), k);
  const spring = keys({ kind: 'spring' });
  assert.ok(spring.includes('stiffness') && spring.includes('damping') && !spring.includes('length') && !spring.includes('friction'));
  assert.ok(keys({ when: 'message' }).includes('message'));
  const offered = optionalOf(withUse(node('Y'), 'joint')).map((e) => e.key);
  assert.deepEqual(offered, ['joined', 'let go']);
});
test('the events it makes, by when it’s joined', () => {
  const types = (s: Settings) => { const o = node('Z'); withUse(o, 'joint', s); return behaviourEvents(o).map((e) => `${e.type}${e.param ? `:${e.param}` : ''}`); };
  assert.deepEqual(types({ to: 'Crane' }), ['create', 'roomStart', 'step', 'drawUnder']);
  assert.deepEqual(types({ to: 'Crane', when: 'message', message: 'grab' }), ['create', 'message:grab', 'step', 'drawUnder']);
  assert.deepEqual(types({ to: 'Crane', letGo: 'drop', show: 'none' }), ['create', 'roomStart', 'message:drop', 'step']);
});
test('its line in the game: from the point to it, a slack rope sagging -- the editor’s very line (ropeLine)', () => {
  const obj = node('Ball');
  withUse(obj, 'joint', { to: 'Crane', point: 'Hook', lineColour: '#ff8800', lineWidth: 4 });
  const drawEv = behaviourEvents(obj).find((e) => e.type === 'drawUnder')!;
  const lines: number[][] = [];
  const self: any = { vars: {}, joint: { length: 100, kind: 'rope' }, joinedTo: { pointAt: (n: string) => (n === 'Hook' ? { x: 10, y: 20 } : { x: -1, y: -1 }) }, pointAt: () => ({ x: 70, y: 20 }) };
  const g: any = { dt: 1 / 60, names: {}, vars: {}, draw: { line: (...a: unknown[]) => lines.push(a as number[]) } };
  compileEvent(drawEv)(self, g, null);
  assert.equal(lines.length, 8, 'in 8 straight pieces');
  assert.deepEqual(lines[0].slice(4), ['#ff8800', 4]);
  const want = ropeLine({ x: 10, y: 20 }, { x: 70, y: 20 }, 100, 'rope');
  lines.forEach((l, i) => { assert.ok(Math.abs(l[2] - want[i + 1].x) < 1e-9 && Math.abs(l[3] - want[i + 1].y) < 1e-9, `piece ${i}`); });
  assert.ok(Math.abs(want[4].y - (20 + 40)) < 1e-9, 'sagging by half of what it has spare in the middle (√(100² − 60²) / 2 = 40)');
  // taut, a pin, a spring: straight
  assert.ok(ropeLine({ x: 0, y: 0 }, { x: 0, y: 100 }, 100, 'rope').every((p) => p.x === 0), 'taut: straight');
  assert.ok(ropeLine({ x: 0, y: 0 }, { x: 60, y: 0 }, 100, 'pin').every((p) => p.y === 0), 'a pin: straight');
  // not hanging: nothing drawn
  lines.length = 0;
  compileEvent(drawEv)({ ...self, joint: null }, g, null);
  assert.equal(lines.length, 0);
});

// ------------------------------------------------------------
// 2. COMPILE
// ------------------------------------------------------------
function settingsToTry(): Settings[] {
  const out: Settings[] = [{}];
  for (const s of def.settings) {
    const vals: Settings[string][] =
      s.kind === 'bool' ? [true, false]
        : s.kind === 'choice' ? [...(s.options ?? []).map(([v]) => v), 'from-a-newer-version']
          : s.kind === 'number' ? ['', 0, -5, 0.05, 3.25, 99999, s.min ?? 1, s.max ?? 100, 'abc']
            : s.kind === 'object' ? ['', 'Crane', 'Crane, Truck', 'Bob\'s "Hut"']
              : ['', 'x', 'Hook', 'it\'s "q"', 'a\nb', 'a b // z'];
    for (const v of vals) out.push({ [s.key]: v });
  }
  for (const kind of ['rope', 'pin', 'spring']) for (const when of ['made', 'message']) for (const letGo of ['', 'drop', 'x\ny']) {
    out.push({ to: 'Crane', point: 'Hook', kind, when, letGo, length: 100, gravity: 0.4, turn: 'toward', dies: true, message: 'grab' });
    out.push({ to: 'Crane', kind, when, letGo, gravity: -0.1, turn: 'with', message: 'a "b"' });
  }
  return out;
}
test('every setting compiles (and so does every event it offers)', () => {
  let n = 0;
  for (const s of settingsToTry()) {
    const obj = node('Ball');
    const use = withUse(obj, 'joint', s);
    for (const o of optionalOf(use)) addOptional(obj, use, o.key);
    for (const ev of [...behaviourEvents(obj), ...obj.events]) {
      const c = eventToCode(ev);
      assert.ok(!/(^|[^\w.])var\s/.test(c), 'no var');
      assert.ok(!/^\s*return\b/m.test(c.split('\n').filter((l) => !l.startsWith(' ')).join('\n')), 'no top-level return');
      compileEvent(ev);
      n++;
    }
  }
  assert.ok(n > 150, `${n}`);
});
test('words are never code: a line break in a name never ends a comment', () => {
  const obj = node('Ball');
  withUse(obj, 'joint', { to: 'Crane\ngame.hacked = 1;', point: 'Hook\ngame.hacked = 2;', letGo: 'drop\ngame.hacked = 3;', when: 'message', message: 'grab\ngame.hacked = 4;' });
  const g: any = { dt: 1 / 60, time: 0, names: {}, vars: {}, send() {} };
  const self: any = { vars: {}, joint: null, joinTo: () => null, unjoin() {} };
  for (const ev of behaviourEvents(obj)) compileEvent(ev)(self, g, null);
  assert.equal(g.hacked, undefined);
});

// ------------------------------------------------------------
// 3. ▶ TRY IT
// ------------------------------------------------------------
const ballObj = node('Ball', [], { sprite: sprite('⚫', 30, 30) });
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (c: { x: number; y: number; w: number; h: number }) => ({ x: c.x + c.w / 2, y: c.y + c.h / 2 });
test('where it starts: under the point by its length; behind it towed; over it floating; on it, a spring', () => {
  const C = crane();
  const parent = tryCopy(C, 0, 0);
  assert.deepEqual(startOffset(jointSetup({ kind: 'pin' }), parent, 80), { x: 0, y: 80 });
  assert.deepEqual(startOffset(jointSetup({ kind: 'rope', gravity: -0.2 }), parent, 80), { x: 0, y: -80 });
  const towed = startOffset(jointSetup({ kind: 'rope', turn: 'toward' }), parent, 80);
  assert.ok(Math.abs(towed.x + 80) < 1e-9 && Math.abs(towed.y) < 1e-9, 'its art faces right: behind it is to the left');
  assert.deepEqual(startOffset(jointSetup({ kind: 'spring' }), parent, 80), { x: 0, y: 0 });
  assert.equal(shownLength(jointSetup({ length: 70 }), ballObj), 70);
  assert.equal(shownLength(jointSetup({}), ballObj), 45, 'blank: a step under it (1.5 × its height, 40 at the least)');
  const t = startTry(C, ballObj, jointSetup({ to: 'Crane', point: 'Hook', kind: 'pin', length: 100 }), 10, 20);
  assert.ok(t.joined);
  assert.deepEqual(t.anchor(), { x: 70, y: 60 }, 'the Hook: the middle of its bottom edge');
  assert.deepEqual(mid(t.child), { x: 70, y: 160 }, 'its middle (its pivot) 100 px under the hook');
});
test('a pin swings at its length, on and on (with no friction), like a pendulum', () => {
  const t = startTry(crane(), ballObj, jointSetup({ kind: 'pin', point: 'Hook', length: 100, gravity: 0.5 }), 0, 0);
  t.child.hspeed = 4; // (a push)
  let most = 0, crossings = 0, lastSide = 0;
  for (let i = 0; i < 600; i++) {
    t.step(1 / 60, 0, 0);
    const d = dist(mid(t.child), t.anchor());
    assert.ok(Math.abs(d - 100) < 1e-6, `always at its length (${d})`);
    const side = Math.sign(mid(t.child).x - t.anchor().x);
    if (side && lastSide && side !== lastSide) crossings++;
    if (side) lastSide = side;
    most = Math.max(most, Math.abs(mid(t.child).x - t.anchor().x));
  }
  assert.ok(most > 20, `it swings out (${most})`);
  assert.ok(crossings >= 8, `back and forth (${crossings} times through the middle in 10 s)`);
});
test('a rope is slack inside its length, and holds at it', () => {
  const t = startTry(crane(), ballObj, jointSetup({ kind: 'rope', point: 'Hook', length: 100, gravity: 0.5 }), 0, 0);
  // what it hangs from comes down 50 px: the rope goes slack, and it falls back to the end of it
  t.step(1 / 60, 0, 50);
  assert.ok(dist(mid(t.child), t.anchor()) < 100, 'slack: nearer than its length');
  for (let i = 0; i < 240; i++) t.step(1 / 60, 0, 50);
  assert.ok(Math.abs(dist(mid(t.child), t.anchor()) - 100) < 1, 'fallen back to the end of its rope');
  assert.ok(dist(mid(t.child), t.anchor()) <= 100 + 1e-6, 'never further than its length');
});
test('towed: a trailer follows what it hangs from, pointing at it, slowing by itself', () => {
  const truck = node('Truck', [], { sprite: sprite('🚚', 60, 30, { points: [{ name: 'Hitch', x: 0, y: 0.5 }] }) as ObjectDef['sprite'] });
  const t = startTry(truck, ballObj, jointSetup({ kind: 'rope', point: 'Hitch', length: 50, turn: 'toward', friction: 0.12 }), 0, 0);
  for (let i = 1; i <= 120; i++) t.step(1 / 60, i * 3, 0); // (the truck drives right, 3 px a frame)
  const a = t.anchor(), c = mid(t.child);
  assert.ok(c.x < a.x, 'behind it');
  assert.ok(Math.abs(dist(c, a) - 50) < 1, 'at the end of its rope');
  assert.ok(Math.abs(c.y - a.y) < 2, 'in line');
  assert.ok(t.child.angleUsed && (Math.abs(t.child.angle) < 3 || Math.abs(t.child.angle - 360) < 3), `turned to point at the hitch (${t.child.angle})`);
});
test('a spring settles back to its place', () => {
  const t = startTry(crane(), ballObj, jointSetup({ kind: 'spring', point: 'Hook', stiffness: 0.12, damping: 0.08 }), 0, 0);
  const home = { ...mid(t.child) };
  t.child.hspeed = 10;
  let away = 0;
  for (let i = 0; i < 30; i++) { t.step(1 / 60, 0, 0); away = Math.max(away, dist(mid(t.child), home)); }
  assert.ok(away > 10, `pushed away (${away})`);
  for (let i = 0; i < 600; i++) t.step(1 / 60, 0, 0);
  assert.ok(dist(mid(t.child), home) < 0.5, `settled back (${dist(mid(t.child), home)})`);
});
test('a balloon floats up on its string', () => {
  const t = startTry(crane(), ballObj, jointSetup({ kind: 'rope', point: 'Hook', length: 80, gravity: -0.15, friction: 0.03 }), 0, 0);
  t.child.hspeed = 3;
  for (let i = 0; i < 600; i++) t.step(1 / 60, 0, 0);
  let c = mid(t.child), a = t.anchor();
  assert.ok(c.y < a.y - 79, `straight over the point, settled (${c.y} against ${a.y})`);
  // (what it hangs from swaying: it's pulled along, still over it)
  for (let i = 0; i < 300; i++) t.step(1 / 60, swayAt(i / 60, 0, 40), 0);
  c = mid(t.child); a = t.anchor();
  assert.ok(c.y < a.y - 40, `over the point (${c.y} against ${a.y})`);
  assert.ok(dist(c, a) <= 80 + 1e-6);
});
test('quick starts: each sets a joint of its own kind, and keeps what it hangs from', () => {
  assert.deepEqual(JOINT_STARTS.map((q) => q.id), ['wrecking', 'lantern', 'trailer', 'balloon', 'bobble']);
  for (const q of JOINT_STARTS) {
    const obj = node('Q');
    const use = withUse(obj, 'joint', { to: 'Crane', point: 'Hook' });
    for (const [k, v] of Object.entries(q.settings)) setSetting(use, k, v);
    const j = jointSetup(settingsOf(use));
    assert.equal(j.to, 'Crane'); assert.equal(j.point, 'Hook');
    assert.equal(j.kind, q.settings.kind);
    // (each one tried: it moves, and stays joined)
    const t = startTry(crane(), ballObj, j, 0, 0);
    for (let i = 0; i < 120; i++) t.step(1 / 60, swayAt(i / 60, 0, 60), 0);
    assert.ok(t.child.joint, `${q.name}: still joined`);
    assert.ok(Number.isFinite(t.child.x) && Number.isFinite(t.child.y), `${q.name}: somewhere`);
  }
  assert.equal(jointSetup(JOINT_STARTS[1].settings).gravity, 0.4);
  assert.equal(jointSetup(JOINT_STARTS[2].settings).gravity, null, 'a trailer: no weight (its own)');
  assert.ok((jointSetup(JOINT_STARTS[3].settings).gravity ?? 0) < 0, 'a balloon floats');
});

// ------------------------------------------------------------
// 4. THE REAL RUNTIME
// ------------------------------------------------------------
const real = await (async () => {
  const stub: any = new Proxy(function () {}, {
    get(_t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k === 'then') return undefined; if (k === Symbol.iterator) return function* () {}; if (k === 'length') return 0; return stub; },
    apply() { return stub; }, construct() { return stub; }, set() { return true; }, has() { return false; },
  });
  const store = new Map<string, string>();
  const g = globalThis as any;
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, String(v)), removeItem: (k: string) => store.delete(k) };
  g.window = stub; g.document = stub; g.Image = function () { return stub; };
  g.matchMedia = () => ({ matches: false }); g.requestAnimationFrame = () => 0; g.cancelAnimationFrame = () => {};
  const warn = console.warn;
  console.warn = () => {};
  try { return { stub, ...(await import('../src/runtime.ts')) }; } finally { console.warn = warn; }
})();
/** Its 📨 joined and let go, heard (game.heard: [message, what it hangs from's name]; as the game is made: heardFirst). */
const heardFirst: string[][] = [];
(globalThis as any).heardFirst = heardFirst;
function realGame(objects: ObjectDef[], scene: [ObjectDef, number, number][]) {
  const project = {
    format: 'pocketforge', version: 1, name: `joint test ${Math.random()}`, settings: { width: 800, height: 600, background: '#000', silentSound: false },
    objects, assets: [],
    rooms: [{ id: 'r1', name: 'Room', scene: scene.map(([o, x, y], i) => ({ id: `i${i}`, objectId: o.id, x, y })) }],
  } as unknown as Project;
  const game: any = new real.Game(project, real.stub);
  // (what it heard as the room started, too: the game's first room is placed as it's made)
  game.heard = heardFirst.splice(0);
  const errors: string[] = [];
  game.log = (msg: string, kind: string) => { if (kind === 'error') errors.push(msg); };
  return {
    game, errors,
    step: (n = 1) => { for (let i = 0; i < n; i++) { game.dt = 1 / 60; game.realDt = 1 / 60; game.update(); } },
    one: (name: string) => game.all(name)[0],
  };
}
const hearJoint = (obj: ObjectDef) => {
  for (const m of ['joined', 'let go']) obj.events.push({ type: 'message', param: m, actions: [codeBlock(`(game.heard || globalThis.heardFirst).push([${JSON.stringify(m)}, self.joinedTo ? self.joinedTo.obj.name : '']);`)] });
};
/** The ball's pivot (its middle) from the crane's hook. */
const fromHook = (ball: any, cr: any) => { const a = pointAt(cr, 'Hook'); return Math.hypot(ball.x + ball.w / 2 - a.x, ball.y + ball.h / 2 - a.y); };

for (const turned of [false, true]) {
  const turn = (...objs: ObjectDef[]) => { if (turned) for (const o of objs) while (usesOf(o).length) turnIntoEvents(o, 0); };
  const say = turned ? ' (turned into events)' : '';

  test(`placed BEFORE what it hangs from in the room: joined as the room starts, swinging at its length${say}`, () => {
    const C = crane(), ball = node('Ball', [], { sprite: sprite('⚫', 30, 30) });
    withUse(ball, 'joint', { to: 'Crane', point: 'Hook', kind: 'pin', length: 100, gravity: 0.5, turn: 'away' });
    hearJoint(ball);
    turn(ball);
    const { game, step, one, errors } = realGame([C, ball], [[ball, 300, 300], [C, 100, 50]]);
    const b = one('Ball'), c = one('Crane');
    assert.equal(b.joinedTo, c, 'hanging from the crane (placed after it)');
    assert.equal(b.gravity, 0.5, 'its weight, as it was joined');
    step(120);
    assert.ok(Math.abs(fromHook(b, c) - 100) < 0.01, `at its length (${fromHook(b, c)})`);
    assert.deepEqual(game.heard, [['joined', 'Crane']], '📨 joined, once (as it was made and as the room started)');
    assert.deepEqual(errors, []);
  });

  test(`placed AFTER it: joined as it's made; the nearest of two${say}`, () => {
    const C = crane(), ball = node('Ball', [], { sprite: sprite('⚫', 30, 30) });
    withUse(ball, 'joint', { to: 'Crane', point: 'Hook', kind: 'rope', gravity: 0.4 });
    turn(ball);
    const { game, step, errors } = realGame([C, ball], [[C, 0, 0], [C, 500, 0], [ball, 545, 150]]);
    const cranes = game.all('Crane'), b = game.all('Ball')[0];
    assert.equal(b.joinedTo, cranes[1], 'the nearer crane');
    const len = fromHook(b, cranes[1]);
    assert.ok(Math.abs(len - Math.hypot(545 + 15 - 560, 150 + 15 - 40)) < 1e-6, `as long as it was from the hook (${len})`);
    step(90);
    assert.ok(fromHook(b, cranes[1]) <= len + 1e-6, 'a rope: never further');
    assert.deepEqual(errors, []);
  });

  test(`joined on a message, let go on another: it keeps its speed, and its weight${say}`, () => {
    const C = crane(), crate = node('Crate', [], { sprite: sprite('📦', 30, 30) });
    withUse(crate, 'joint', { to: 'Crane', point: 'Hook', kind: 'rope', length: 60, gravity: 0.4, when: 'message', message: 'grab', letGo: 'drop' });
    hearJoint(crate);
    turn(crate);
    const { game, step, one, errors } = realGame([C, crate], [[C, 100, 0], [crate, 145, 300]]);
    const k = one('Crate'), c = one('Crane');
    assert.equal(k.joinedTo, null, 'not joined until it gets the message');
    assert.equal(k.gravity, 0, 'and no weight yet');
    step(10);
    assert.equal(k.y, 300, 'it stays where it is');
    game.send('grab', k);
    assert.equal(k.joinedTo, c);
    assert.equal(k.gravity, 0.4);
    step(60);
    assert.ok(fromHook(k, c) <= 60 + 1e-6, 'pulled up to its rope');
    game.send('drop', k);
    assert.equal(k.joinedTo, null, 'let go');
    step(2);
    assert.ok(k.vspeed > 0, 'it falls');
    step(30);
    assert.deepEqual(game.heard, [['joined', 'Crane'], ['let go', '']], '📨 joined, then let go, once each');
    assert.deepEqual(errors, []);
  });

  test(`what it hangs from destroyed: let go (it falls), or destroyed with it${say}`, () => {
    for (const dies of [false, true]) {
      const C = crane(), ball = node('Ball', [], { sprite: sprite('⚫', 30, 30) });
      withUse(ball, 'joint', { to: 'Crane', point: 'Hook', kind: 'pin', length: 80, gravity: 0.5, dies });
      hearJoint(ball);
      turn(ball);
      const { game, step, one } = realGame([C, ball], [[C, 100, 0], [ball, 145, 100]]);
      const b = one('Ball');
      step(5);
      one('Crane').destroy();
      step(3);
      if (dies) assert.equal(b.alive, false, 'destroyed with it');
      else {
        assert.equal(b.alive, true);
        assert.equal(b.joinedTo, null, 'let go');
        assert.deepEqual(game.heard.map((h: string[]) => h[0]), ['joined', 'let go']);
      }
    }
  });

  test(`a copy made while playing hangs from the nearest one there is; one made with none there waits for one${say}`, () => {
    const C = crane(), ball = node('Ball', [], { sprite: sprite('⚫', 30, 30) });
    withUse(ball, 'joint', { to: 'Crane', point: 'Hook', kind: 'pin', length: 50, gravity: 0.5 });
    hearJoint(ball);
    turn(ball);
    const { game, step, errors } = realGame([C, ball], [[ball, 400, 300]]);
    const b = game.all('Ball')[0];
    step(5);
    assert.equal(b.joinedTo, null, 'none to hang from yet');
    assert.deepEqual(game.heard, []);
    const c = game.spawn('Crane', 380, 200);
    step(1);
    assert.equal(b.joinedTo, c, 'joined as soon as there is one');
    assert.deepEqual(game.heard, [['joined', 'Crane']]);
    const b2 = game.spawn('Ball', 100, 100);
    assert.equal(b2.joinedTo, c, 'a copy made while playing: the one there is, at once');
    step(60);
    assert.ok(Math.abs(fromHook(b2, c) - 50) < 0.01);
    assert.deepEqual(errors, []);
  });

  test(`no weight set: its own gravity is left as it is${say}`, () => {
    const C = crane(), ball = node('Ball', [{ type: 'create', actions: [codeBlock('self.gravity = 0.25;')] }], { sprite: sprite('⚫', 30, 30) });
    withUse(ball, 'joint', { to: 'Crane', point: 'Hook', kind: 'rope', length: 70 });
    turn(ball);
    const { one, step } = realGame([C, ball], [[C, 100, 0], [ball, 145, 100]]);
    step(2);
    assert.equal(one('Ball').gravity, 0.25);
  });
}

if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🪢 joint: all ${passed} tests passed`);
