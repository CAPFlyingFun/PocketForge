// scripts/test-encumbrance.mts -- ⚖️ Encumbrance, without a browser:   npx tsx scripts/test-encumbrance.mts
// (encumbrance isn't in behaviours/index.ts's list yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type Settings } from '../src/behaviours/index.ts';
import { encumbrance, parseWeights } from '../src/behaviours/encumbrance.ts';

if (!BEHAVIOUR_MAP[encumbrance.id]) { BEHAVIOURS.push(encumbrance); BEHAVIOUR_MAP[encumbrance.id] = encumbrance; }
let passed = 0; const failures: string[] = [];
function test(name: string, fn: () => void) { try { fn(); passed++; } catch (e) { failures.push(`x ${name}\n   ${(e as Error).stack?.split('\n').slice(0, 5).join('\n   ')}`); } }
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', 'other', wrap(def)) as Fn;
const node = (name: string): ObjectDef => ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🧍', color: '#fff', w: 20, h: 20 }, events: [] });
const withEnc = (obj: ObjectDef, settings: Settings) => { const b = addBehaviour(obj, 'encumbrance')!; assert.ok(b); for (const [k, v] of Object.entries(settings)) setSetting(b, k, v); return b; };

class Inst {
  alive = true; vars: Record<string, any> = {}; events: { def: EventDef; fn: Fn }[] = [];
  constructor(public name: string, o?: ObjectDef) { if (o) this.events = behaviourEvents(o).map((def) => ({ def, fn: compileEvent(def) })); }
}
class G {
  vars: Record<string, any> = {}; names = {}; width = 400; height = 300; sent: string[] = []; draw: any = {};
  stats: Record<string, Record<string, number>> = {};
  me?: Inst;
  send(m: string, to?: Inst) {
    this.sent.push(m);
    // a drop item message: take the last one out of the bag, as 🎒 Inventory does
    if (m === 'drop item' && to) { const b = this.listOf('bag', to); b.pop(); this.sent.push('dropped item'); }
  }
  listOf(name: string, self?: Inst) { const box = self && name in self.vars ? self.vars : this.vars; if (!Array.isArray(box[name])) box[name] = []; return box[name]; }
  stat(n: string, st: string, fb = 0) { const v = this.stats[n]?.[st]; return typeof v === 'number' ? v : fb; }
  run(i: Inst, t: string, param?: string) { for (const e of i.events) if (e.def.type === t && (param === undefined || e.def.param === param)) e.fn(i, this, null); }
  frame(i: Inst) { this.run(i, 'stepEnd'); }
  /** What 🎒 Inventory does on a pick up: push, then tell the copy. */
  pickUp(i: Inst, item: string) { this.listOf('bag', i).push(item); this.run(i, 'message', 'picked up item'); }
}
const setup = (settings: Settings) => {
  const g = new G(); const o = node('Hero'); withEnc(o, settings);
  const h = new Inst('Hero', o); g.run(h, 'create'); g.frame(h);
  h.vars._bag = {}; h.vars.bag = [];
  return { g, h };
};
const bagOf = (h: Inst, n: number, item: string) => { for (let i = 0; i < n; i++) h.vars.bag.push(item); };

test('parse weights', () => {
  assert.deepEqual(parseWeights('wood:2, stone:5, potion:0.5, bad, x:abc, wood:9, neg:-1, my item:3'),
    [{ name: 'wood', w: 2 }, { name: 'stone', w: 5 }, { name: 'potion', w: 0.5 }, { name: 'my item', w: 3 }]);
  assert.deepEqual(parseWeights(''), []);
});
for (const extra of [{}, { source: 'vars', weights: 'a"b:\'c, d\\e:1', hardMax: 5 }, { weights: '', hardMax: 0, capacity: 0, list: 'my bag' }, { slowest: 0, defaultWeight: 0 }]) {
  test(`compile ${JSON.stringify(extra)}`, () => {
    const o = node('Hero'); const b = withEnc(o, extra);
    for (const ev of eventsOf(b, o)) compileEvent(ev);
    encumbrance.warn?.(b.settings, o as never); encumbrance.summary?.(b.settings);
  });
}
test('starts light: carried 0, capacity set, no slowing, speedScale 1', () => {
  const { h } = setup({ capacity: 20 });
  assert.equal(h.vars.carried, 0); assert.equal(h.vars.capacity, 20); assert.equal(h.vars.speedScale, 1); assert.equal(h.vars.burdened, false);
});
test('carried = sum of count x weight; default weight for unlisted', () => {
  const { g, h } = setup({ weights: 'wood:2, stone:5', defaultWeight: 1, capacity: 100, hardMax: 0 });
  bagOf(h, 3, 'wood'); bagOf(h, 2, 'stone'); bagOf(h, 4, 'gem'); g.frame(h);
  assert.equal(h.vars.carried, 3 * 2 + 2 * 5 + 4);
});
test('an unlisted item weighs its item type "weight" stat before the default', () => {
  const { g, h } = setup({ weights: 'wood:2', defaultWeight: 1, capacity: 100, hardMax: 0 });
  g.stats.gem = { weight: 7 }; bagOf(h, 2, 'gem'); bagOf(h, 1, 'rock'); g.frame(h);
  assert.equal(h.vars.carried, 14 + 1);
});
test('under capacity: no slowing, no burdened message', () => {
  const { g, h } = setup({ weights: 'wood:2', capacity: 10, hardMax: 20 });
  bagOf(h, 5, 'wood'); g.frame(h);
  assert.equal(h.vars.speedScale, 1); assert.ok(!g.sent.includes('burdened'));
});
test('over capacity: slowed proportionally, evenly down to the slowest at the hard max', () => {
  const { g, h } = setup({ weights: 'wood:1', capacity: 10, hardMax: 20, slowest: 30 });
  bagOf(h, 15, 'wood'); g.frame(h); assert.ok(Math.abs(h.vars.speedScale - 0.65) < 1e-9);
  bagOf(h, 5, 'wood'); g.frame(h); assert.ok(Math.abs(h.vars.speedScale - 0.3) < 1e-9);
});
test('no hard max: capacity / carried, never under the slowest', () => {
  const { g, h } = setup({ weights: 'wood:1', capacity: 10, hardMax: 0, slowest: 30 });
  bagOf(h, 20, 'wood'); g.frame(h); assert.ok(Math.abs(h.vars.speedScale - 0.5) < 1e-9);
  bagOf(h, 80, 'wood'); g.frame(h); assert.ok(Math.abs(h.vars.speedScale - 0.3) < 1e-9);
});
test('burdened / unburdened are sent once, on change', () => {
  const { g, h } = setup({ weights: 'wood:1', capacity: 5, hardMax: 0 });
  bagOf(h, 8, 'wood'); g.frame(h); g.frame(h); g.frame(h);
  assert.equal(g.sent.filter((m) => m === 'burdened').length, 1); assert.equal(h.vars.burdened, true);
  h.vars.bag.length = 2; g.frame(h); g.frame(h);
  assert.equal(g.sent.filter((m) => m === 'unburdened').length, 1); assert.equal(h.vars.burdened, false); assert.equal(h.vars.speedScale, 1);
});
test('exactly at capacity is not burdened', () => {
  const { g, h } = setup({ weights: 'wood:1', capacity: 5, hardMax: 0 });
  bagOf(h, 5, 'wood'); g.frame(h); assert.equal(h.vars.burdened, false); assert.equal(h.vars.speedScale, 1);
});
test('stacks with another speedScale (a slow of 0.5 stays under it, and comes back)', () => {
  const { g, h } = setup({ weights: 'wood:1', capacity: 10, hardMax: 20, slowest: 40 });
  h.vars.speedScale = 0.5; bagOf(h, 20, 'wood'); g.frame(h);
  assert.ok(Math.abs(h.vars.speedScale - 0.2) < 1e-9);
  h.vars.bag.length = 0; g.frame(h); assert.ok(Math.abs(h.vars.speedScale - 0.5) < 1e-9);
});
test('hard max (bag): the item that would go over comes back out and "too heavy" is sent', () => {
  const { g, h } = setup({ weights: 'stone:5', capacity: 10, hardMax: 20 });
  for (let i = 0; i < 4; i++) g.pickUp(h, 'stone');
  assert.equal(h.vars.bag.length, 4); assert.ok(!g.sent.includes('too heavy'));
  g.pickUp(h, 'stone');
  assert.equal(h.vars.bag.length, 4); assert.deepEqual(g.sent.filter((m) => m === 'too heavy'), ['too heavy']);
});
test('hard max (bag): a light item still fits where a heavy one does not', () => {
  const { g, h } = setup({ weights: 'stone:5, feather:1', capacity: 10, hardMax: 25 });
  for (let i = 0; i < 4; i++) g.pickUp(h, 'stone');
  g.pickUp(h, 'feather'); assert.equal(h.vars.bag.length, 5);
  g.pickUp(h, 'stone'); assert.equal(h.vars.bag.length, 5);
});
test('hard max 0: nothing is refused', () => {
  const { g, h } = setup({ weights: 'stone:5', capacity: 10, hardMax: 0 });
  for (let i = 0; i < 10; i++) g.pickUp(h, 'stone');
  assert.equal(h.vars.bag.length, 10); assert.ok(!g.sent.includes('too heavy'));
});
test('game variables: counts x weights, slowed, and a rise past the hard max is put back', () => {
  const { g, h } = setup({ source: 'vars', weights: 'wood:2, stone:5', capacity: 10, hardMax: 20, slowest: 30 });
  g.vars.wood = 3; g.vars.stone = 1; g.frame(h);
  assert.equal(h.vars.carried, 11); assert.ok(h.vars.speedScale < 1 && h.vars.burdened);
  g.vars.stone = 4; g.frame(h);   // 6 + 20 = 26 > 20: refused
  assert.equal(g.vars.stone, 1); assert.equal(h.vars.carried, 11); assert.ok(g.sent.includes('too heavy'));
  g.vars.wood = 5; g.frame(h);    // 10 + 5 = 15: fine
  assert.equal(g.vars.wood, 5); assert.equal(h.vars.carried, 15);
});
test('game variables: spending (a drop) is never refused', () => {
  const { g, h } = setup({ source: 'vars', weights: 'wood:2', capacity: 10, hardMax: 20 });
  g.vars.wood = 10; g.frame(h); g.vars.wood = 2; g.frame(h);
  assert.equal(g.vars.wood, 2); assert.equal(h.vars.carried, 4); assert.ok(!g.sent.includes('too heavy'));
});
test('capacity changed in code is read each frame', () => {
  const { g, h } = setup({ weights: 'wood:1', capacity: 5, hardMax: 0 });
  bagOf(h, 8, 'wood'); g.frame(h); assert.equal(h.vars.burdened, true);
  h.vars.capacity = 50; g.frame(h); assert.equal(h.vars.burdened, false);
});
test('events: hard max off or game variables makes no pick up event', () => {
  const types = (s: Settings) => { const o = node('H'); withEnc(o, s); return behaviourEvents(o).filter((e) => e.type === 'message').length; };
  assert.equal(types({ hardMax: 40 }), 1); assert.equal(types({ hardMax: 0 }), 0); assert.equal(types({ source: 'vars', hardMax: 40 }), 0);
});
console.log(failures.length ? failures.join('\n') : '', `\n${passed} passed, ${failures.length} failed`);
