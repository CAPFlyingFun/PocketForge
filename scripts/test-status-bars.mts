// scripts/test-status-bars.mts
// ------------------------------------------------------------
// 📊 Tests for 📊 Status bars, without a browser:   npx tsx scripts/test-status-bars.mts
//  1. COMPILE: settings at their edges make events that compile as runtime.ts compile() does.
//  2. DRAW: bars appear for each variable, hide when full / after the fade, stack, and a corner uses the screen anchor.
// (statusBars isn't in behaviours/index.ts's list yet -- it is put in it here, in memory.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';
import { statusBars, barList } from '../src/behaviours/statusBars.ts';

if (!BEHAVIOUR_MAP[statusBars.id]) { BEHAVIOURS.push(statusBars); BEHAVIOUR_MAP[statusBars.id] = statusBars; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`x ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`); }
}
type Fn = (self: unknown, game: unknown, other: unknown, draw: unknown) => void;
const wrap = (def: EventDef) => `const dt = game.dt;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', 'other', 'draw', wrap(def)) as Fn;
const node = (name: string): ObjectDef => ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🐞', color: '#fff', w: 20, h: 20 }, events: [] });
const withUse = (obj: ObjectDef, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, 'statusBars')!;
  assert.ok(use, 'statusBars added');
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

/** A recording stand-in for the draw API. */
class Draw {
  bars: { x: number; y: number; v: number; max: number; colour: string; alpha: number }[] = [];
  texts: string[] = []; anchors: string[] = []; alpha = 1;
  bar(x: number, y: number, _w: number, _h: number, v: number, max: number, o: { colour: string }) { this.bars.push({ x, y, v, max, colour: o.colour, alpha: this.alpha }); }
  text(t: string) { this.texts.push(t); }
  anchor(a: string, dx: number, dy: number) { this.anchors.push(a); return { x: 800 - dx - 60, y: dy }; }
}
function setup(settings: Settings, vars: Record<string, number>) {
  const obj = node('Ant'); withUse(obj, settings);
  const self = { id: 1, x: 100, y: 100, w: 20, h: 20, vars: { ...vars } as Record<string, any> };
  const game = { time: 0, dt: 1 / 60, vars: {}, names: new Proxy({}, { has: () => false }) };
  const draw = new Draw();
  const fns = behaviourEvents(obj).map((def) => ({ def, fn: compileEvent(def) }));
  const frame = () => { draw.bars = []; draw.texts = []; draw.alpha = 1; for (const e of fns) e.fn(self, game, null, draw); };
  return { self, game, draw, frame, fns };
}

test('parsing', () => {
  assert.deepEqual(barList('hp:Health:#e33, hunger, thirst::blue, hp, x:Bad, st:Stamina:"><'), [
    { name: 'hp', label: 'Health', colour: '#e33' }, { name: 'hunger', label: 'hunger', colour: '#fa3' },
    { name: 'thirst', label: 'thirst', colour: 'blue' }, { name: 'st', label: 'Stamina', colour: '#3c6' }]);
});
for (const extra of [{}, { where: 'screen', corner: 'br', label: true, fade: 2, onlyBelow: true }, { bars: '', width: -5, height: 'abc', fade: 99999 }, { bars: 'It\'s "x":Q"uote:#fff' }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Ant');
    const use = withUse(obj, extra);
    const evs = eventsOf(use, obj);
    assert.equal(evs.length, 1);
    assert.equal(evs[0].type, extra && (extra as Settings).where === 'screen' ? 'drawGui' : 'draw');
    for (const ev of evs) {
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c) && !/^(const|let)\s/m.test(c), 'style rules');
      }
    }
    statusBars.summary?.(use.settings as Settings); statusBars.warn?.(use.settings as Settings, obj);
  });
}
test('one bar per variable that has a most, stacked upward over the object', () => {
  const { draw, frame } = setup({ bars: 'hp:Health:#e33, hunger:Hunger:#fa3, ghost' }, { hp: 5, hpMax: 10, hunger: 80, hungerMax: 100 });
  frame();
  assert.equal(draw.bars.length, 2);
  assert.deepEqual([draw.bars[0].v, draw.bars[0].max, draw.bars[0].colour], [5, 10, '#e33']);
  assert.ok(draw.bars[1].y < draw.bars[0].y, 'second bar above the first');
  assert.ok(draw.bars[0].y < 100, 'over the object');
  assert.equal(draw.texts.length, 0);
});
test('labels', () => {
  const { draw, frame } = setup({ bars: 'hp:Health', label: true }, { hp: 5, hpMax: 10 });
  frame();
  assert.deepEqual(draw.texts, ['Health']);
});
test('only below the most: full bars hide (and take no row)', () => {
  const { self, draw, frame } = setup({ bars: 'hp, hunger', onlyBelow: true }, { hp: 10, hpMax: 10, hunger: 50, hungerMax: 100 });
  frame();
  assert.equal(draw.bars.length, 1);
  const y1 = draw.bars[0].y;
  self.vars.hp = 4; frame();
  assert.equal(draw.bars.length, 2);
  assert.ok(y1 > draw.bars[0].y || draw.bars[0].y === y1);
});
test('fade: shown for N seconds after a change, then gone; a change brings it back', () => {
  const { self, game, draw, frame } = setup({ bars: 'hp', fade: 2 }, { hp: 10, hpMax: 10 });
  frame(); assert.equal(draw.bars.length, 1);
  game.time = 1.9; frame(); assert.equal(draw.bars.length, 1); assert.equal(draw.bars[0].alpha, 1);
  game.time = 2.25; frame(); assert.equal(draw.bars.length, 1); assert.ok(draw.bars[0].alpha < 1 && draw.bars[0].alpha > 0, 'fading');
  game.time = 3; frame(); assert.equal(draw.bars.length, 0);
  self.vars.hp = 7; frame(); assert.equal(draw.bars.length, 1); assert.equal(draw.bars[0].alpha, 1);
  assert.equal(draw.alpha, 1, 'alpha put back');
});
test('screen corner uses the anchor and the gui event', () => {
  const { draw, frame, fns } = setup({ bars: 'hp, hunger', where: 'screen', corner: 'tr' }, { hp: 3, hpMax: 10, hunger: 1, hungerMax: 2 });
  assert.equal(fns[0].def.type, 'drawGui');
  frame();
  assert.deepEqual(draw.anchors, ['tr', 'tr']);
  assert.ok(draw.bars[1].y > draw.bars[0].y, 'rows go down from the corner');
});
test('values past the edges are held; a missing most draws nothing', () => {
  const { draw, frame } = setup({ bars: 'hp, mp' }, { hp: 99, hpMax: 10, mp: 3 });
  frame();
  assert.equal(draw.bars.length, 1); assert.equal(draw.bars[0].v, 10);
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`ok: ${passed} passed`);
