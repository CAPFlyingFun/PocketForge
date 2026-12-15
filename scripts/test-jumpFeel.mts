// 🦘 Variable jump test (no browser): npx tsx scripts/test-jumpFeel.mts
// (variableJump isn't in behaviours/index.ts yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, setSetting, type Settings } from '../src/behaviours/index.ts';
import { jumpFeel } from '../src/behaviours/jumpFeel.ts';

if (!BEHAVIOUR_MAP.variableJump) { BEHAVIOURS.push(jumpFeel); BEHAVIOUR_MAP.variableJump = jumpFeel; }
let passed = 0;
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { console.log('✖ ' + n + '\n' + (e as Error).stack); process.exit(1); } };
const wrap = (def: EventDef) => `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compile = (def: EventDef) => new Function('self', 'game', wrap(def)) as (s: any, g: any) => void;
function events(settings: Settings) {
  const obj: ObjectDef = { id: 'o1', name: 'Hero', sprite: { shape: 'emoji', emoji: '🦘', color: '#fff', w: 10, h: 10 }, events: [] };
  const use = addBehaviour(obj, 'variableJump')!; assert.ok(use);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return behaviourEvents(obj);
}
/** A hero in the air or on the ground; the platformer's part is played by `jump()` (sets what it sets). */
function world(settings: Settings, o: { plat?: boolean } = {}) {
  const ev = events(settings);
  const sent: string[] = [], held = new Set<string>(), raw = new Set<string>(), actions = new Set<string>();
  const game: any = {
    dt: 1 / 60, time: 0, vars: {}, names: {}, is3d: false, joy: { x: 0, y: 0 }, pointer: { down: false },
    keyHeld: (k: string) => held.has(k), keyPressedRaw: (k: string) => raw.has(k),
    actionPressed: (a: string) => actions.has(a), action: (a: string) => actions.has(a),
    send: (m: string) => sent.push(m),
  };
  const self: any = { id: 1, alive: true, x: 0, y: 0, w: 10, h: 10, hspeed: 0, vspeed: 0, gravity: 1, vars: {} };
  compile(ev.find((e) => e.type === 'create')!)(self, game);
  if (o.plat !== false) self.vars._plat = { jumping: false, cut: false, ground: true, byTap: false };
  const step = compile(ev.find((e) => e.type === 'step')!);
  const p = () => self.vars._plat;
  return {
    game, self, sent, held, raw, actions, p,
    /** The platformer's jump: up at v, in the air. */
    jump(v = 10) { self.vspeed = -v; p().jumping = true; p().cut = false; p().ground = false; },
    /** One frame: the step, then the game's gravity and move; lands when it comes back to y 0. */
    frame() {
      step(self, game); self.vspeed += self.gravity; self.y += self.vspeed;
      if (self.y >= 0 && self.vspeed > 0) { self.y = 0; self.vspeed = 0; if (p()) { p().ground = true; p().jumping = false; } }
      game.time += 1 / 60; raw.clear();
    },
    /** A whole jump: the top it reaches (px up), how many frames. */
    arc(holdFrames: number) {
      this.jump(); this.held.add('Space'); let top = 0, n = 0;
      for (; n < 600; n++) {
        if (n === holdFrames) this.held.delete('Space');
        this.frame(); top = Math.min(top, self.y); if (p().ground) break;
      }
      return { top: -top, n };
    },
  };
}

test('settings at their edges compile, no var', () => {
  for (const d of jumpFeel.settings) for (const v of [d.default, 0, 1e6, -5, '', 'x"y\'z 🐝']) for (const e of events({ [d.key]: v })) new Function('self', 'game', wrap(e));
  assert.ok(!/\bvar\b/.test(events({}).map(eventToCode).join('\n')));
});
test('metadata: id, group, optional events, summary', () => {
  assert.equal(jumpFeel.id, 'variableJump'); assert.equal(jumpFeel.group, '🏃 Moving');
  assert.deepEqual(jumpFeel.optional!.map((o) => o.key), ['shortHop', 'fastFall']);
  assert.ok(jumpFeel.summary({}).includes('70') && jumpFeel.summary({ fastFall: 100 }).includes('fast') === false);
});
test('create: nothing falling fast yet', () => { const w = world({}); assert.equal(w.self.vars.fastFalling, false); assert.ok(w.self.vars._vj); });
test('holding jump goes higher than a short press', () => {
  const full = world({}).arc(999), tap = world({}).arc(3);
  assert.ok(full.top > tap.top * 1.5, `${full.top} vs ${tap.top}`);
});
test('hold gravity 70% goes higher than 100% (no boost)', () => {
  const boost = world({ holdGravity: 70, fallGravity: 100 }).arc(999).top, plain = world({ holdGravity: 100, fallGravity: 100 }).arc(999).top;
  assert.ok(boost > plain * 1.3, `${boost} vs ${plain}`);
});
test('releasing cuts the rise once and sends "short hop" once', () => {
  const w = world({ cut: 50 }); w.arc(4);
  assert.equal(w.sent.filter((m) => m === 'short hop').length, 1); assert.equal(w.p().cut, true);
});
test('cut 100 = no cut of the speed', () => {
  const w = world({ cut: 100, holdGravity: 100 }); w.jump(); w.frame(); const v0 = w.self.vspeed; w.frame();
  assert.ok(Math.abs(w.self.vspeed - (v0 + 1)) < 1e-9, 'vspeed ' + w.self.vspeed);
});
test('shortest hop: a release before it waits until the time is up', () => {
  const w = world({ minHold: 0.1 }); w.jump(); w.frame(); w.frame();
  assert.deepEqual(w.sent, [], 'too soon');
  for (let i = 0; i < 6; i++) w.frame();
  assert.deepEqual(w.sent, ['short hop']);
});
test('the platformer having cut it already (p.cut): no second cut, but the message is sent once', () => {
  const w = world({}); w.jump(); w.p().cut = true; const v0 = w.self.vspeed; w.frame(); w.frame(); w.frame(); assert.deepEqual(w.sent, ['short hop']);
});
test('holdGravity is held to 100 at most', () => {
  const w = world({ holdGravity: 300 }); w.jump(); assert.ok(w.self.vspeed <= 0);
});
test('falling: fall gravity 200% falls faster than 100%', () => {
  const fast = world({ fallGravity: 200 }), slow = world({ fallGravity: 100 });
  for (const w of [fast, slow]) { w.self.y = -500; w.p().ground = false; w.self.vspeed = 0.5; for (let i = 0; i < 10; i++) w.frame(); }
  assert.ok(fast.self.vspeed > slow.self.vspeed * 1.5, `${fast.self.vspeed} vs ${slow.self.vspeed}`);
});
test('fast fall: Down held falls faster, fastFalling true, "fast fall" sent once; off at 100', () => {
  const w = world({ fallGravity: 100, fastFall: 300 }); w.self.y = -500; w.p().ground = false; w.self.vspeed = 0.5;
  w.held.add('Down'); for (let i = 0; i < 5; i++) w.frame();
  assert.equal(w.self.vars.fastFalling, true); assert.deepEqual(w.sent, ['fast fall']);
  assert.ok(w.self.vspeed > 0.5 + 5 * 2.5, 'vspeed ' + w.self.vspeed);
  w.held.clear(); w.frame(); assert.equal(w.self.vars.fastFalling, false);
  const off = world({ fallGravity: 100, fastFall: 100 }); off.self.y = -500; off.p().ground = false; off.self.vspeed = 1; off.held.add('S'); off.frame();
  assert.equal(off.self.vars.fastFalling, false); assert.equal(off.self.vspeed, 2);
});
test('the joystick down fast falls too', () => {
  const w = world({}); w.self.y = -500; w.p().ground = false; w.self.vspeed = 1; w.game.joy.y = 1; w.frame(); assert.equal(w.self.vars.fastFalling, true);
});
test('on the ground it does nothing', () => {
  const w = world({}); w.held.add('Down'); w.frame(); assert.equal(w.self.vspeed, 0); assert.equal(w.self.vars.fastFalling, false);
});
test('keyPressedRaw, the Jump action, Pad A and a held tap count as holding', () => {
  const a = world({ minHold: 0 }); a.jump(); a.raw.add('Space'); a.frame(); assert.deepEqual(a.sent, [], 'pressed this frame = held');
  const b = world({ minHold: 0 }); b.jump(); b.actions.add('Jump'); b.frame(); b.frame(); assert.deepEqual(b.sent, []);
  const c = world({ minHold: 0 }); c.jump(); c.held.add('Pad A'); c.frame(); c.frame(); assert.deepEqual(c.sent, []);
  const d = world({ minHold: 0 }); d.jump(); d.p().byTap = true; d.game.pointer.down = true; d.frame(); d.frame(); assert.deepEqual(d.sent, []);
  const e = world({ minHold: 0 }); e.jump(); e.frame(); e.frame(); assert.deepEqual(e.sent, ['short hop']);
});
test('a new jump can be cut again after landing', () => {
  const w = world({}); w.arc(3); w.arc(3); assert.equal(w.sent.filter((m) => m === 'short hop').length, 2);
});
test('top-down and 3D: nothing changed', () => {
  const t = world({}, { plat: false }); t.self.y = -50; t.self.vspeed = 3; t.held.add('Down'); t.frame(); assert.equal(t.self.vspeed, 4); assert.deepEqual(t.sent, []);
  const d = world({}); d.game.is3d = true; d.self.y = -50; d.p().ground = false; d.self.vspeed = 3; d.held.add('Down'); d.frame(); assert.equal(d.self.vspeed, 4);
});
console.log(`✔ ${passed} variable jump tests passed`);
