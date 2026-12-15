// 🧗 Wall jump test (no browser): npx tsx scripts/test-wallJump.mts
// (wallJump isn't in behaviours/index.ts yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, setSetting, type Settings } from '../src/behaviours/index.ts';
import { wallJump } from '../src/behaviours/wallJump.ts';

if (!BEHAVIOUR_MAP.wallJump) { BEHAVIOURS.push(wallJump); BEHAVIOUR_MAP.wallJump = wallJump; }
let passed = 0;
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { console.log('✖ ' + n + '\n' + (e as Error).stack); process.exit(1); } };
const wrap = (def: EventDef) => `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compile = (def: EventDef) => new Function('self', 'game', wrap(def)) as (s: any, g: any) => void;
function events(settings: Settings) {
  const obj: ObjectDef = { id: 'o1', name: 'Hero', sprite: { shape: 'emoji', emoji: '🧗', color: '#fff', w: 10, h: 10 }, events: [] };
  const use = addBehaviour(obj, 'wallJump')!; assert.ok(use);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return behaviourEvents(obj);
}
/** Wall: tiles at x >= 200 (the right wall, cell 32) and x < 0 (the left wall), or `nodes`. The hero's box is 10 wide. */
function world(settings: Settings, o: { plat?: boolean; nodes?: any[]; x?: number } = {}) {
  const ev = events(settings);
  const sent: string[] = [], held = new Set<string>(), raw = new Set<string>(), actions = new Set<string>();
  const game: any = {
    dt: 1 / 60, time: 0, vars: {}, names: {}, is3d: false, joy: { x: 0, y: 0 }, roomTiles: { size: 32 },
    keyHeld: (k: string) => held.has(k), keyPressedRaw: (k: string) => raw.has(k), actionPressed: (a: string) => actions.has(a),
    tileAt: (x: number) => (x >= 200 || x < 0 ? 'Stone Wall' : 'grass'),
    send: (m: string) => sent.push(m), all: (t: string) => (o.nodes ?? []).filter((n) => n.tag === t),
  };
  const self: any = { id: 1, alive: true, x: o.x ?? 188, y: 0, w: 10, h: 10, hspeed: 0, vspeed: 0, gravity: 0.5, vars: {}, get cx() { return this.x + this.w / 2; }, get cy() { return this.y + this.h / 2; } };
  compile(ev.find((e) => e.type === 'create')!)(self, game);
  if (o.plat !== false) self.vars._plat = { jumping: false, cut: false, ground: false, pressAt: -1e9 };
  const step = compile(ev.find((e) => e.type === 'step')!);
  return {
    game, self, sent, held, raw, actions,
    /** One frame: the platformer's h speed, the step, gravity and the move (the speed kept net of gravity, as the game does). */
    frame(h = 0) { self.hspeed = h; step(self, game); const v = self.vspeed; self.vspeed += self.gravity; self.x += self.hspeed; self.y += self.vspeed; self.vspeed = v + self.gravity; game.time += 1 / 60; },
    run(n: number, h = 0) { for (let i = 0; i < n; i++) this.frame(h); },
  };
}
const fall = (w: ReturnType<typeof world>, n = 20) => { w.run(n); return w; };

test('settings at their edges compile, no var', () => {
  for (const d of wallJump.settings) for (const v of [d.default, 0, 1e6, -5, '', 'x"y\'z 🐝']) for (const e of events({ [d.key]: v })) new Function('self', 'game', wrap(e));
  assert.ok(!/\bvar\b/.test(events({ maxJumps: 2 }).map(eventToCode).join('\n')));
});
test('metadata: id, group, optional events, summary', () => {
  assert.equal(wallJump.id, 'wallJump'); assert.equal(wallJump.icon, '🧗'); assert.equal(wallJump.group, '🏃 Moving');
  assert.deepEqual(wallJump.optional!.map((o) => o.key), ['slide', 'jumped']);
  assert.ok(wallJump.summary({}).includes('wall') && wallJump.summary({ maxJumps: 3 }).includes('3'));
});
test('create: not sliding, no kicks counted', () => {
  const w = world({}); assert.equal(w.self.vars.wallSliding, false); assert.equal(w.self.vars.wallJumps, 0);
});
test('away from a wall: nothing, it falls freely', () => {
  const w = world({}, { x: 100 }); w.run(10); assert.equal(w.self.vars.wallSliding, false); assert.deepEqual(w.sent, []); assert.ok(w.self.vspeed > 4);
});
test('against a wall in the air: it slides at the slide speed, "wall slide" sent once', () => {
  const w = fall(world({ slideSpeed: 1.5 }), 20);
  assert.equal(w.self.vars.wallSliding, true); assert.deepEqual(w.sent, ['wall slide']);
  const y0 = w.self.y; w.run(10); assert.ok(Math.abs(w.self.y - y0 - 15) < 1e-6, 'y moved ' + (w.self.y - y0));
});
test('the left wall slides too', () => {
  const w = fall(world({}, { x: -4 }), 10); assert.equal(w.self.vars.wallSliding, true);
});
test('a wall node works as well as a tile', () => {
  const node = { tag: 'wall', alive: true, cx: 215, cy: 5, w: 20, h: 400 };
  const w = world({}, { nodes: [node], x: 160 }); w.self.x = 197; w.run(10); assert.equal(w.self.vars.wallSliding, true);
});
test('on the ground: no slide, kicks counted again', () => {
  const w = world({}); w.self.vars._plat.ground = true; w.self.vars._wj.count = 2; w.raw.add('Space'); w.run(5);
  assert.equal(w.self.vars.wallSliding, false); assert.equal(w.self.vars.wallJumps, 0); assert.deepEqual(w.sent, []);
});
test('pushToSlide: slides only while pushing toward the wall', () => {
  const w = world({ pushToSlide: true }); w.run(10); assert.equal(w.self.vars.wallSliding, false);
  w.held.add('Right'); w.frame(); assert.equal(w.self.vars.wallSliding, true);
  const l = world({ pushToSlide: true }); l.game.joy.x = -1; l.run(5); assert.equal(l.self.vars.wallSliding, false, 'pushing away');
});
test('jump kicks: up at jump power, away from the wall, "wall jumped"', () => {
  const w = fall(world({ jumpPower: 8, kickAway: 5 }), 5); w.raw.add('Space'); w.frame(); w.raw.clear();
  assert.deepEqual(w.sent.filter((m) => m === 'wall jumped'), ['wall jumped']);
  assert.equal(w.self.hspeed, -5); assert.ok(w.self.vspeed < 0 && Math.abs(w.self.vspeed - (-8 + 0.5)) < 1e-6, 'vspeed ' + w.self.vspeed);
  assert.equal(w.self.vars.wallSliding, false); assert.equal(w.self.vars.wallJumps, 1); assert.equal(w.self.vars._plat.jumping, true);
});
test('kick off the left wall goes right', () => {
  const w = fall(world({ kickAway: 3 }, { x: -4 }), 3); w.raw.add('Space'); w.frame(); assert.equal(w.self.hspeed, 3);
});
test('the kick holds against the platformer running it back, then lets go', () => {
  const w = fall(world({ kickAway: 5 }), 3); w.raw.add('Space'); w.frame(); w.raw.clear();
  w.frame(4); assert.equal(w.self.hspeed, -5, 'held');
  w.run(20, 4); assert.equal(w.self.hspeed, 4, 'released after a moment');
});
test('Up, W, Pad A and the Jump action kick too; the press is taken from the platformer', () => {
  for (const k of ['Up', 'W', 'Pad A']) { const w = fall(world({}), 3); w.raw.add(k); w.self.vars._plat.pressAt = 5; w.frame(); assert.equal(w.self.vars.wallJumps, 1, k); assert.equal(w.self.vars._plat.pressAt, -1e9); }
  const a = fall(world({}), 3); a.actions.add('Jump'); a.frame(); assert.equal(a.self.vars.wallJumps, 1);
});
test('no wall: the press does nothing here', () => {
  const w = world({}, { x: 100 }); w.raw.add('Space'); w.run(3); assert.equal(w.self.vars.wallJumps, 0); assert.ok(!w.sent.includes('wall jumped'));
});
test('most wall jumps before landing: the limit holds, landing gives them back', () => {
  const w = fall(world({ maxJumps: 2 }), 3);
  for (let i = 0; i < 4; i++) { w.self.vspeed = 1; w.raw.add('Space'); w.frame(); w.raw.clear(); w.self.x = 188; }
  assert.equal(w.self.vars.wallJumps, 2); assert.equal(w.sent.filter((m) => m === 'wall jumped').length, 2);
  w.self.vars._plat.ground = true; w.frame(); w.self.vars._plat.ground = false; for (let i = 0; i < 8; i++) { w.self.vspeed = 1; w.self.x = 188; w.frame(); } w.self.vspeed = 1; w.raw.add('Space'); w.frame();
  assert.equal(w.self.vars.wallJumps, 1);
  // a press right after leaving the ground is the platformer's own jump, not a wall kick
  const g = fall(world({}), 3); g.self.vars._plat.ground = true; g.frame(); g.self.vars._plat.ground = false; g.self.vspeed = -3; g.raw.add('Space'); g.frame();
  assert.equal(g.self.vars.wallJumps, 0);
});
test('no limit with 0', () => {
  const w = fall(world({}), 3); for (let i = 0; i < 6; i++) { w.raw.add('Space'); w.frame(); w.raw.clear(); w.self.x = 188; }
  assert.equal(w.self.vars.wallJumps, 6);
});
test('a custom wall tag', () => {
  const w = world({ wallTag: 'GRASS' }, { x: 100 }); w.run(5); assert.equal(w.self.vars.wallSliding, true);
});
test('top-down: no-op, nothing changed', () => {
  const w = world({}, { plat: false }); w.raw.add('Space'); w.run(10); assert.equal(w.self.vars.wallSliding, false); assert.equal(w.self.vars.wallJumps, 0); assert.deepEqual(w.sent, []);
});
console.log(`✔ ${passed} wallJump tests passed`);
