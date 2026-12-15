// 🏊 Swimming test (no browser): npx tsx scripts/test-swimming.mts
// (swimming isn't in behaviours/index.ts yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, setSetting, type Settings } from '../src/behaviours/index.ts';
import { swimming } from '../src/behaviours/swimming.ts';

if (!BEHAVIOUR_MAP.swimming) { BEHAVIOURS.push(swimming); BEHAVIOUR_MAP.swimming = swimming; }
let passed = 0;
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { console.log('✖ ' + n + '\n' + (e as Error).stack); process.exit(1); } };
const wrap = (def: EventDef) => `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compile = (def: EventDef) => new Function('self', 'game', wrap(def)) as (s: any, g: any) => void;
function events(settings: Settings) {
  const obj: ObjectDef = { id: 'o1', name: 'Hero', sprite: { shape: 'emoji', emoji: '🏊', color: '#fff', w: 10, h: 10 }, events: [] };
  const use = addBehaviour(obj, 'swimming')!; assert.ok(use);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return behaviourEvents(obj);
}
/** Water is the tile where wet(x,y) says so (default: x >= 100); nodes: water nodes game.all() finds. */
function world(settings: Settings, o: { plat?: boolean; nodes?: any[]; wet?: (x: number, y: number) => boolean } = {}) {
  const ev = events(settings);
  const sent: string[] = [];
  const held = new Set<string>();
  const wet = o.wet ?? ((x: number) => x >= 100);
  const game: any = {
    dt: 1 / 60, time: 0, vars: {}, names: {}, is3d: false,
    keyHeld: (k: string) => held.has(k), action: () => false,
    tileAt: (x: number, y: number) => (wet(x, y) ? 'Deep Water' : 'grass'), send: (m: string) => sent.push(m), all: () => o.nodes ?? [],
  };
  const self: any = { id: 1, alive: true, x: 0, y: 0, w: 10, h: 10, cx: 5, cy: 5, hspeed: 0, vspeed: 0, gravity: 0.7, vars: {} };
  compile(ev.find((e) => e.type === 'create')!)(self, game);
  if (o.plat) self.vars._plat = { jumping: true, cut: false };
  const step = compile(ev.find((e) => e.type === 'step')!), end = compile(ev.find((e) => e.type === 'stepEnd')!);
  return {
    game, self, sent, held, sw: () => self.vars._swim,
    /** One frame: set the speed as a movement behaviour would, run the step, read what the game would move by, run stepEnd. */
    frame(h = 0, v = 0) { self.hspeed = h; self.vspeed = v; step(self, game); const moved = { h: self.hspeed, v: self.vspeed }; end(self, game); game.time += game.dt; return moved; },
    at(cx: number, cy = 5) { self.cx = cx; self.cy = cy; },
  };
}

test('settings at their edges compile, no var', () => {
  for (const d of swimming.settings) for (const v of [d.default, 0, 1e6, -5, '', 'x"y\'z 🐝']) for (const e of events({ [d.key]: v, breath: 5 })) new Function('self', 'game', wrap(e));
  assert.ok(!/\bvar\b/.test(events({ breath: 5 }).map(eventToCode).join('\n')));
});
test('metadata: group, optional events, summary', () => {
  assert.equal(swimming.group, '🏃 Moving');
  assert.deepEqual(swimming.optional!.map((o) => o.key), ['splash', 'swimming', 'breath']);
  assert.ok(swimming.summary({}).includes('55') && swimming.summary({ breath: 8 }).includes('8'));
});
test('create: swimming false, no oxygen with infinite breath', () => {
  const w = world({}); assert.equal(w.self.vars.swimming, false); assert.equal(w.self.vars.oxygen, undefined);
  const b = world({ breath: 10 }); assert.equal(b.self.vars.oxygen, 10); assert.equal(b.self.vars.oxygenMax, 10);
});
test('on dry land nothing changes', () => {
  const w = world({}); const m = w.frame(4, 2); assert.deepEqual(m, { h: 4, v: 2 }); assert.equal(w.self.vars.swimming, false); assert.deepEqual(w.sent, []);
});
test('in water: speed scaled by the setting, then given back', () => {
  const w = world({ speed: 50 }); w.at(150); const m = w.frame(4, 2);
  assert.deepEqual(m, { h: 2, v: 1 }); assert.equal(w.self.hspeed, 4); assert.equal(w.self.vspeed, 2); assert.equal(w.self.vars.swimming, true);
  assert.equal(world({}).sw().in, false);
});
test('default swim speed is 55%', () => {
  const w = world({}); w.at(150); assert.ok(Math.abs(w.frame(10, 0).h - 5.5) < 1e-9);
});
test('speedScale is left alone', () => {
  const w = world({}); w.at(150); w.self.vars.speedScale = 0.5; w.frame(4); assert.equal(w.self.vars.speedScale, 0.5);
});
test('splash on entering and leaving, swimming once on entering', () => {
  const w = world({}); w.frame(); assert.deepEqual(w.sent, []);
  w.at(150); w.frame(); w.frame(); assert.deepEqual(w.sent, ['splash', 'swimming']);
  w.at(20); w.frame(); assert.deepEqual(w.sent, ['splash', 'swimming', 'splash']); assert.equal(w.self.vars.swimming, false);
});
test('the centre decides: the tile is read at the centre', () => {
  const w = world({}, { wet: (x, y) => y >= 50 }); w.at(5, 20); w.frame(); assert.equal(w.self.vars.swimming, false); w.at(5, 60); w.frame(); assert.equal(w.self.vars.swimming, true);
});
test('a water node holding the centre counts, a far one does not; case-insensitive tile name', () => {
  const lake: any = { alive: true, cx: 5, cy: 5, w: 40, h: 40 }, far: any = { alive: true, cx: 500, cy: 5, w: 40, h: 40 };
  assert.equal((() => { const w = world({}, { wet: () => false, nodes: [lake] }); w.frame(); return w.self.vars.swimming; })(), true);
  assert.equal((() => { const w = world({}, { wet: () => false, nodes: [far] }); w.frame(); return w.self.vars.swimming; })(), false);
  const t = world({ waterTag: 'DEEP' }); t.at(150); t.frame(); assert.equal(t.self.vars.swimming, true);
  const u = world({ waterTag: 'lava' }); u.at(150); u.frame(); assert.equal(u.self.vars.swimming, false);
});
test('platformer: gravity cut by buoyancy in water, put back out of it', () => {
  const w = world({ buoyancy: 60 }, { plat: true }); w.at(150); w.frame(); assert.ok(Math.abs(w.self.gravity - 0.28) < 1e-9);
  w.frame(); assert.ok(Math.abs(w.self.gravity - 0.28) < 1e-9, 'not cut twice');
  w.at(20); w.frame(); assert.equal(w.self.gravity, 0.7);
  const f = world({ buoyancy: 100 }, { plat: true }); f.at(150); f.frame(); assert.equal(f.self.gravity, 0);
  const d = world({ buoyancy: 0 }, { plat: true }); d.at(150); d.frame(); assert.equal(d.self.gravity, 0.7);
});
test('top-down: gravity is not touched', () => {
  const w = world({}); w.at(150); w.frame(); assert.equal(w.self.gravity, 0.7);
});
test('platformer: falling is slowed by drag; vertical speed is not scaled by the swim speed', () => {
  const w = world({ speed: 50 }, { plat: true }); w.at(150); const m = w.frame(0, 4); assert.ok(m.v < 4 && m.v > 3 * 0.85 - 1);
});
test('platformer: holding jump is a swim-up stroke, replacing a jump impulse', () => {
  const w = world({ stroke: 4, speed: 50 }, { plat: true }); w.at(150); w.held.add('Up');
  const m = w.frame(0, -9); assert.equal(m.v, -2); assert.equal(w.self.vars._plat.jumping, false);
  w.held.clear(); w.held.add('Space'); assert.equal(w.frame(0, 0).v, -2);
  w.held.clear(); w.held.add('W'); assert.equal(w.frame(0, 0).v, -2);
  w.held.clear(); assert.ok(w.frame(0, 0).v >= 0);
});
test('stroke does nothing out of water', () => {
  const w = world({}, { plat: true }); w.held.add('Up'); assert.equal(w.frame(0, 3).v, 3);
});
test('infinite breath: no oxygen, no damage even after a long swim', () => {
  const w = world({}); w.at(150); for (let i = 0; i < 600; i++) w.frame(); assert.equal(w.self.vars.oxygen, undefined); assert.ok(!w.sent.includes('damage'));
});
test('breath drains underwater and refills in the air', () => {
  const w = world({ breath: 10 }); w.at(150); for (let i = 0; i < 300; i++) w.frame(); assert.ok(Math.abs(w.self.vars.oxygen - 5) < 0.01);
  w.at(20); for (let i = 0; i < 30; i++) w.frame(); assert.ok(Math.abs(w.self.vars.oxygen - 7.5) < 0.01);
  for (let i = 0; i < 300; i++) w.frame(); assert.equal(w.self.vars.oxygen, 10);
});
test('out of breath: told once, then damage a second through self.vars.damage', () => {
  const w = world({ breath: 2, drown: 3 }); w.at(150); const dmg: number[] = [];
  w.game.send = (m: string) => { w.sent.push(m); if (m === 'damage') dmg.push(w.game.curSelf && w.game.curSelf.vars.damage); };
  for (let i = 0; i < 60 * 5; i++) w.frame();
  assert.equal(w.sent.filter((m) => m === 'out of breath').length, 1);
  assert.ok(dmg.length >= 3 && dmg.length <= 4, 'about one a second: ' + dmg.length); assert.ok(dmg.every((d) => d === 3)); assert.equal(w.self.vars.oxygen, 0);
});
test('surfacing stops the damage and a second dive tells out of breath again', () => {
  const w = world({ breath: 1 }); w.at(150); for (let i = 0; i < 120; i++) w.frame();
  w.at(20); const n = w.sent.filter((m) => m === 'damage').length; for (let i = 0; i < 240; i++) w.frame(); assert.equal(w.sent.filter((m) => m === 'damage').length, n);
  w.at(150); for (let i = 0; i < 120; i++) w.frame(); assert.equal(w.sent.filter((m) => m === 'out of breath').length, 2);
});
test('drown damage 0 hurts nobody', () => {
  const w = world({ breath: 1, drown: 0 }); w.at(150); for (let i = 0; i < 300; i++) w.frame(); assert.ok(!w.sent.includes('damage'));
});
test('a speed changed during the frame (a wall stop) is not overwritten when given back', () => {
  const w = world({}); w.at(150); w.self.hspeed = 4; w.self.vspeed = 0;
  const step = compile(events({}).find((e) => e.type === 'step')!), end = compile(events({}).find((e) => e.type === 'stepEnd')!);
  step(w.self, w.game); w.self.hspeed = 0; end(w.self, w.game); assert.equal(w.self.hspeed, 0);
});
console.log(`✔ ${passed} swimming tests passed`);
