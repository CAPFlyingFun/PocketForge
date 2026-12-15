// 🥷 Stealth test (no browser): npx tsx scripts/test-stealth.mts
// (stealth isn't in behaviours/index.ts yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, setSetting, type Settings } from '../src/behaviours/index.ts';
import { stealth } from '../src/behaviours/stealth.ts';

if (!BEHAVIOUR_MAP.stealth) { BEHAVIOURS.push(stealth); BEHAVIOUR_MAP.stealth = stealth; }

let passed = 0;
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { console.log('✖ ' + n + '\n' + (e as Error).stack); process.exit(1); } };
const wrap = (def: EventDef) => `const draw = game.draw;\nconst other = game.other;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compile = (def: EventDef) => new Function('self', 'game', wrap(def)) as (s: any, g: any) => void;
function events(settings: Settings): EventDef[] {
  const obj: ObjectDef = { id: 'o1', name: 'Hero', sprite: { shape: 'emoji', emoji: '🥷', color: '#fff', w: 10, h: 10 }, events: [] };
  const use = addBehaviour(obj, 'stealth')!;
  assert.ok(use);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return behaviourEvents(obj);
}
const pick = (es: EventDef[], type: string) => es.find((e) => e.type === type)!;
function node(id: number, x: number, y = 0, extra: any = {}) {
  const n: any = { id, x, y, w: 20, h: 20, alive: true, vars: {}, hspeed: 0, vspeed: 0, tag: '', name: '', ...extra };
  Object.defineProperties(n, { cx: { get() { return n.x + n.w / 2; } }, cy: { get() { return n.y + n.h / 2; } } });
  return n;
}
function world(settings: Settings = {}) {
  const hero = node(1, 0);
  const g: any = { dt: 1 / 60, vars: {}, names: {}, instances: [hero], pressed: new Set<string>(), sent: [] as string[],
    keyPressedRaw(k: string) { return g.pressed.has(k); }, send(m: string, to: any) { g.sent.push(m + ':' + to.id); } };
  const es = events(settings);
  const create = compile(pick(es, 'create')), step = compile(pick(es, 'step'));
  create(hero, g);
  return { g, hero, es, frame(press?: string, speed = 100) { hero.hspeed = speed; hero.vspeed = 0; if (press) g.pressed.add(press); step(hero, g); g.pressed.clear(); } };
}
const bush = (x: number, extra: any = {}) => node(9, x, 0, { tag: 'bush', ...extra });

test('every setting at its edges compiles, no var', () => {
  for (const d of stealth.settings) for (const v of [d.default, 0, 1e9, -5, '', 'x"y\'z']) for (const e of events({ [d.key]: v })) new Function('self', 'game', wrap(e));
  for (const e of events({})) assert.ok(!/\bvar\b/.test(eventToCode(e)));
});
test('metadata: group, events, optional messages', () => {
  assert.equal(stealth.group, '🧠 Thinking (AI)');
  assert.deepEqual(events({}).map((e) => e.type).sort(), ['create', 'step', 'stepEnd']);
  assert.deepEqual(stealth.optional!.map((o) => o.make().param), ['hidden', 'seen']);
  assert.ok(stealth.summary({}).includes('bush'));
});
test('create sets hidden false, visibility 1, crouching false', () => {
  const w = world(); assert.equal(w.hero.vars.hidden, false); assert.equal(w.hero.vars.visibility, 1); assert.equal(w.hero.vars.crouching, false);
});
test('standing: full speed, visibility 1', () => {
  const w = world(); w.frame(); assert.equal(w.hero.hspeed, 100); assert.equal(w.hero.vars.visibility, 1);
});
test('the crouch key toggles crouching, default key C', () => {
  const w = world(); w.frame('C'); assert.equal(w.hero.vars.crouching, true); w.frame(); assert.equal(w.hero.vars.crouching, true);
  w.frame('C'); assert.equal(w.hero.vars.crouching, false);
  const o = world({ key: 'Control' }); o.frame('C'); assert.equal(o.hero.vars.crouching, false); o.frame('Control'); assert.equal(o.hero.vars.crouching, true);
});
test('crouched: speed scaled by the setting, visibility lowered', () => {
  const w = world(); w.frame('C'); assert.equal(w.hero.hspeed, 50); assert.equal(w.hero.vars.visibility, 0.5);
  const x = world({ slow: 25, crouchVisibility: 20 }); x.frame('C'); assert.equal(x.hero.hspeed, 25); assert.equal(x.hero.vars.visibility, 0.2);
});
test('a platformer keeps its vertical speed while crouched', () => {
  const w = world(); w.hero.vars._plat = {}; w.hero.hspeed = 100; w.hero.vspeed = 8; w.g.pressed.add('C');
  compile(pick(w.es, 'step'))(w.hero, w.g); assert.equal(w.hero.hspeed, 50); assert.equal(w.hero.vspeed, 8);
});
test('overlapping a bush hides it fully: hidden true, visibility 0', () => {
  const w = world(); w.g.instances.push(bush(10)); w.frame(); assert.equal(w.hero.vars.hidden, true); assert.equal(w.hero.vars.visibility, 0);
});
test('not overlapping, or another tag, does not hide', () => {
  const w = world(); w.g.instances.push(bush(500)); w.frame(); assert.equal(w.hero.vars.hidden, false);
  const t = world(); t.g.instances.push(node(9, 10, 0, { tag: 'rock' })); t.frame(); assert.equal(t.hero.vars.hidden, false);
});
test('the tag is a setting, case-insensitive, and a node of that name works', () => {
  const w = world({ tag: 'Hay' }); w.g.instances.push(node(9, 10, 0, { tag: 'hay' })); w.frame(); assert.equal(w.hero.vars.hidden, true);
  const n = world(); n.g.instances.push(node(9, 10, 0, { name: 'Bush' })); n.frame(); assert.equal(n.hero.vars.hidden, true);
});
test('shadow (self or game variable inShadow) lowers visibility, and stacks with crouching', () => {
  const w = world(); w.hero.vars.inShadow = 1; w.frame(); assert.equal(w.hero.vars.visibility, 0.6);
  const g = world(); g.g.vars.inShadow = true; g.frame(); assert.equal(g.hero.vars.visibility, 0.6);
  const c = world(); c.hero.vars.inShadow = 1; c.frame('C'); assert.ok(Math.abs(c.hero.vars.visibility - 0.3) < 1e-9);
});
test('messages hidden / seen are sent only on change', () => {
  const w = world(); const b = bush(10); w.g.instances.push(b);
  w.frame(); w.frame(); w.frame(); assert.deepEqual(w.g.sent, ['hidden:1']);
  b.x = 500; w.frame(); w.frame(); assert.deepEqual(w.g.sent, ['hidden:1', 'seen:1']);
});
test('a dead bush does not hide', () => {
  const w = world(); w.g.instances.push(bush(10, { alive: false })); w.frame(); assert.equal(w.hero.vars.hidden, false);
});
test('hidden and crouching together: still visibility 0, crouch speed kept', () => {
  const w = world(); w.g.instances.push(bush(10)); w.frame('C'); assert.equal(w.hero.vars.visibility, 0); assert.equal(w.hero.hspeed, 50);
});
console.log(`✔ ${passed} stealth tests passed`);
