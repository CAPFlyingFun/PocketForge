// 🔊 Noise alert test (no browser): npx tsx scripts/test-noise-alert.mts
// (noiseAlert isn't in behaviours/index.ts yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, setSetting, type Settings } from '../src/behaviours/index.ts';
import { noiseAlert } from '../src/behaviours/noiseAlert.ts';

if (!BEHAVIOUR_MAP.noiseAlert) { BEHAVIOURS.push(noiseAlert); BEHAVIOUR_MAP.noiseAlert = noiseAlert; }

let passed = 0;
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { console.log('✖ ' + n + '\n' + (e as Error).stack); process.exit(1); } };
const wrap = (def: EventDef) => `const draw = game.draw;\nconst other = game.other;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compile = (def: EventDef) => new Function('self', 'game', wrap(def)) as (s: any, g: any) => void;
function events(settings: Settings): EventDef[] {
  const obj: ObjectDef = { id: 'o1', name: 'Guard', sprite: { shape: 'emoji', emoji: '💂', color: '#fff', w: 10, h: 10 }, events: [] };
  const use = addBehaviour(obj, 'noiseAlert')!;
  assert.ok(use);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return behaviourEvents(obj);
}
const pick = (es: EventDef[], type: string, param?: string) => es.find((e) => e.type === type && (param === undefined || e.param === param))!;
function node(id: number, x: number, extra: any = {}) {
  const n: any = { id, x, y: 0, w: 20, h: 20, alive: true, vars: {}, direction: 0, sent: [] as string[], ...extra };
  Object.defineProperties(n, { cx: { get() { return n.x + n.w / 2; } }, cy: { get() { return n.y + n.h / 2; } } });
  return n;
}
/** A game with a maker (id 1, at x) and a guard (id 2), each running its own behaviour copy. */
function world(maker: Settings, guard: Settings, makerX = 0, guardX = 100) {
  const g: any = { dt: 1 / 60, vars: {}, names: {}, draw: { ctx: null, icon() {} }, selected: null, controlled: null, keys: new Set<string>(), keyHeld(k: string) { return g.keys.has(k); }, sentLog: [] };
  const mk = node(1, makerX), gd = node(2, guardX);
  g.controlled = mk;
  g.send = (m: string, to: any) => { g.sentLog.push([m, to.id]); const ev = pick(gd === to ? ge : me, 'message', m); if (ev) compile(ev)(to, g); };
  const me = events({ role: 'makes', ...maker }), ge = events({ role: 'listens', ...guard });
  const fns = (es: EventDef[], who: any) => ({ create: compile(pick(es, 'create')), step: compile(pick(es, 'step')), draw: compile(pick(es, 'draw')), who });
  const M = fns(me, mk), G = fns(ge, gd);
  M.create(mk, g); G.create(gd, g);
  return {
    g, mk, gd, me, ge,
    frame(vx = 0) { mk.x += vx / 60; M.step(mk, g); G.step(gd, g); },
    play(sec: number, vx = 0) { for (let i = 0; i < Math.round(sec * 60); i++) this.frame(vx); },
    draw(fn: any) { return compile(pick(fn === 'm' ? me : ge, 'draw')); },
  };
}

test('every setting at its edges compiles, no var', () => {
  for (const d of noiseAlert.settings) for (const v of [d.default, 0, 1e9, -5, '', 'x"y\'z']) {
    for (const e of events({ [d.key]: v })) new Function('self', 'game', wrap(e));
  }
  for (const role of ['listens', 'makes', 'both']) for (const goes of [true, false])
    for (const e of events({ role, goes })) assert.ok(!/\bvar\b/.test(eventToCode(e)));
});
test('metadata: group, events, optional messages', () => {
  assert.equal(noiseAlert.group, '🧠 Thinking (AI)');
  const es = events({}); assert.deepEqual(es.map((e) => e.type).sort(), ['create', 'draw', 'message', 'step']);
  assert.equal(pick(es, 'message').param, 'make noise');
  assert.deepEqual(noiseAlert.optional!.map((o) => o.make().param), ['heard noise', 'lost interest']);
  assert.ok(noiseAlert.summary({ role: 'makes' }).includes('run 300'));
});
test('running is loud, walking quiet, sneaking and standing silent', () => {
  const lvl = (vx: number, extra: Settings = {}, gv: any = {}) => { const w = world(extra, {}); Object.assign(w.g.vars, gv); w.play(1, vx); return w.mk.vars.noiseLevel; };
  assert.equal(lvl(300), 300); assert.equal(lvl(60), 120); assert.equal(lvl(0), 0);
  assert.equal(lvl(300, {}, { sneak: 1 }), 0); assert.equal(lvl(300, { sneakRadius: 40 }, { sneak: 1 }), 40);
  assert.equal(lvl(300, { loud: 500, quiet: 50, runSpeed: 400 }), 50);
  const k = world({ sneakKey: 'Control' }, {}); k.g.keys.add('Control'); k.play(1, 300); assert.equal(k.mk.vars.noiseLevel, 0);
});
test('a guard hears a running player in radius, not out of it; sneaking is not heard', () => {
  const near = world({}, { goes: false }, 0, 200); near.play(1, 0); assert.notEqual(near.gd.vars.state, 'investigating');
  near.play(0.5, 300); assert.equal(near.gd.vars.state, 'investigating');
  const far = world({}, {}, 0, 900); far.play(1, 300); assert.notEqual(far.gd.vars.state, 'investigating');
  const walk = world({}, {}, 0, 300); walk.play(1, 60); assert.notEqual(walk.gd.vars.state, 'investigating', 'walking radius 120 is not enough');
  const sn = world({}, {}, 0, 100); sn.g.vars.sneak = 1; sn.play(2, 300); assert.notEqual(sn.gd.vars.state, 'investigating');
});
test('it turns toward the noise, sets investigateX/Y and sends "heard noise" once per noise', () => {
  const w = world({}, { goes: false }, 0, 100); w.mk.y = -100; // the source is up and to the left
  w.g.vars.noise = 400; w.frame();
  assert.equal(w.g.vars.noise, 0, 'the variable resets');
  assert.equal(w.gd.vars.state, 'investigating');
  assert.ok(Math.abs(w.gd.vars.investigateX - 10) < 1 && Math.abs(w.gd.vars.investigateY - -90) < 1);
  assert.ok(w.gd.direction > 90 && w.gd.direction < 180, 'faces up-left: ' + w.gd.direction);
  w.play(0.4); assert.equal(w.g.sentLog.filter((x: any[]) => x[0] === 'heard noise').length, 1);
});
test('message "make noise" with noiseRadius (and without)', () => {
  const w = world({}, { goes: false }, 0, 250);
  const on = compile(pick(w.me, 'message', 'make noise'));
  w.mk.vars.noiseRadius = 100; on(w.mk, w.g); w.frame(); assert.notEqual(w.gd.vars.state, 'investigating');
  w.mk.vars.noiseRadius = 0; on(w.mk, w.g); w.frame(); assert.equal(w.gd.vars.state, 'investigating', 'loud radius 300');
  assert.equal(w.mk.vars.noiseRadius, 0);
});
test('hearing % scales the radius', () => {
  const half = world({}, { hearing: 50, goes: false }, 0, 200); half.g.vars.noise = 300; half.frame(); assert.notEqual(half.gd.vars.state, 'investigating');
  const dbl = world({}, { hearing: 200, goes: false }, 0, 400); dbl.g.vars.noise = 300; dbl.frame(); assert.equal(dbl.gd.vars.state, 'investigating');
});
test('it walks to the source, looks around, goes home and the state comes back', () => {
  const w = world({}, { wait: 1, speed: 100 }, 0, 100); w.gd.vars.state = 'patrol';
  w.mk.x = -90; w.g.vars.noise = 500; w.frame();
  assert.equal(w.gd.vars.state, 'investigating');
  w.play(2.2); assert.ok(Math.abs(w.gd.x - w.mk.x) < 15, 'got there: ' + w.gd.x);
  assert.equal(w.gd.vars.state, 'investigating', 'still looking');
  w.play(2); assert.equal(w.gd.vars.state, 'returning');
  w.play(3); assert.equal(w.gd.vars.state, 'patrol'); assert.equal(w.gd.x, 100);
  assert.ok(w.g.sentLog.some((x: any[]) => x[0] === 'lost interest'));
});
test('without "goes to look" it stays and gives up after the wait', () => {
  const w = world({}, { goes: false, wait: 1 }, 0, 100); w.g.vars.noise = 500; w.frame();
  w.play(0.5); assert.equal(w.gd.vars.state, 'investigating'); w.play(1); assert.equal(w.gd.vars.state, 'idle'); assert.equal(w.gd.x, 100);
});
test('a new noise while looking changes where it goes and restarts the wait', () => {
  const w = world({}, { wait: 1, speed: 100 }, 0, 100); w.g.vars.noise = 500; w.frame(); w.play(0.8);
  w.mk.x = 200; w.g.vars.noise = 500; w.frame(); assert.ok(Math.abs(w.gd.vars.investigateX - 210) < 1);
  w.play(3); assert.ok(w.gd.vars.state !== 'idle' || w.gd.x === 100);
});
test('a node that is both hears others but not itself', () => {
  const es = events({ role: 'both' }), f = compile(pick(es, 'step')), c = compile(pick(es, 'create'));
  const g: any = { dt: 1 / 60, vars: { noise: 300 }, names: {}, draw: {}, send() {}, controlled: null };
  const a = node(1, 0); g.controlled = a; c(a, g); f(a, g); f(a, g);
  assert.notEqual(a.vars.state, 'investigating');
});
test('rings are drawn only when shown or selected; a ? over an investigator', () => {
  const run = (set: Settings, sel: boolean) => {
    const w = world(set, {}); const ops: string[] = [];
    w.g.draw.ctx = { save() {}, restore() {}, beginPath() {}, stroke() {}, arc() { ops.push('arc'); } };
    w.g.vars.noise = 300; w.frame(); if (sel) w.g.selected = w.mk;
    w.draw('m')(w.mk, w.g); return ops.length;
  };
  assert.equal(run({}, false), 0); assert.equal(run({ showRings: true }, false), 1); assert.equal(run({}, true), 1);
  const w = world({}, { goes: false }); const icons: string[] = []; w.g.draw.ctx = {}; w.g.draw.icon = (e: string) => icons.push(e);
  w.g.vars.noise = 300; w.frame(); w.draw('g')(w.gd, w.g); assert.deepEqual(icons, ['❓']);
});
test('nothing enumerable on the game vars; no ctx draw is quiet', () => {
  const w = world({}, {}); w.g.vars.noise = 300; w.frame(); assert.deepEqual(Object.keys(w.g.vars), ['noise']);
  w.g.draw.ctx = null; w.draw('m')(w.mk, w.g);
});
console.log(`✔ ${passed} noise alert tests passed`);
