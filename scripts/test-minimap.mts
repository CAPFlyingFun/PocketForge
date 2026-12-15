// scripts/test-minimap.mts
// ------------------------------------------------------------
// 🗺 Tests for 🗺 Minimap, without a browser:   npx tsx scripts/test-minimap.mts
//  1. dotList parses names / tags and colours.
//  2. COMPILE: every setting at its edges makes a drawGui event that compiles as runtime.ts compile() does.
//  3. DRAW: a stand-in game records the draw calls: corner, dots inside the box, zoom follows the player, round keeps
//     dots in its circle, show:false draws nothing, the lists are looked up 4 times a second only, nothing saved.
// (minimap isn't in behaviours/index.ts's list yet -- it is put in it here, in memory.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, setSetting, type Settings } from '../src/behaviours/index.ts';
import { dotList, minimap } from '../src/behaviours/minimap.ts';

if (!BEHAVIOUR_MAP.minimap) { BEHAVIOURS.push(minimap); BEHAVIOUR_MAP.minimap = minimap; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`x ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`); }
}
type Fn = (self: unknown, game: unknown) => void;
const wrap = (def: EventDef) => `const draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', wrap(def)) as Fn;

const host = (): ObjectDef => ({ id: 'o-ctl', name: 'Controller', sprite: { shape: 'emoji', emoji: '🎮', color: '#fff', w: 10, h: 10 }, events: [] });
function eventFor(settings: Settings): EventDef {
  const obj = host();
  const use = addBehaviour(obj, 'minimap')!;
  assert.ok(use);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  const evs = behaviourEvents(obj);
  const e = evs.find((x) => x.type === 'drawGui');
  assert.ok(e, 'a drawGui event');
  return e!;
}

interface Thing { name: string; cx: number; cy: number; alive: boolean; vars: Record<string, any> }
const thing = (name: string, cx: number, cy: number): Thing => ({ name, cx, cy, alive: true, vars: {} });
type Call = { fn: string; args: unknown[] };
function stage(things: Thing[], opts: { w?: number; h?: number; camera?: Record<string, number>; time?: number; controlled?: Thing | null } = {}) {
  const calls: Call[] = [];
  let lookups = 0;
  const rec = (fn: string) => (...args: unknown[]) => { calls.push({ fn, args }); };
  const game: any = {
    width: opts.w ?? 1000, height: opts.h ?? 500, time: opts.time ?? 0, controlled: opts.controlled ?? null, names: {}, vars: {},
    camera: { x: 0, y: 0, width: 400, height: 250, ...(opts.camera ?? {}) },
    all: (n: string) => { lookups++; return things.filter((t) => t.name === n); },
    draw: {
      alpha: 1, rect: rec('rect'), circle: rec('circle'), line: rec('line'),
      anchor: (a: string, dx: number, dy: number, w: number, h: number) => ({ x: a[1] === 'l' ? dx : 800 - dx - w, y: a[0] === 't' ? dy : 400 - dy - h }),
    },
  };
  return { game, calls, lookups: () => lookups };
}
const dotsOf = (calls: Call[], d = 4) => calls.filter((c) => c.fn === 'rect' && c.args[5] === true && c.args[2] === d && c.args[3] === d);

test('dotList: names, tags, colours, spaces, repeats, defaults', () => {
  assert.deepEqual(dotList('Ant:#fff, Food:#3c3, Enemy:#e33'), [{ name: 'Ant', colour: '#fff' }, { name: 'Food', colour: '#3c3' }, { name: 'Enemy', colour: '#e33' }]);
  const d = dotList('Big Rock, Rock:red, Rock:blue,  , Tree:');
  assert.deepEqual(d.map((x) => x.name), ['Big Rock', 'Rock', 'Tree']);
  assert.equal(d[1].colour, 'red');
  assert.equal(dotList('').length, 0);
  assert.equal(dotList(undefined).length, 0);
});

test('compiles at its edges', () => {
  const cases: Settings[] = [
    {}, { dots: 'A:#fff' }, { shape: 'round', zoom: 16, size: 600, corner: 'bl', margin: 0, opacity: 0 },
    { shape: 'round', zoom: 0, size: 1, corner: 'nowhere', dotSize: 999, view: false, showMe: false },
    { dots: 'He said "hi":#fff, A`b:#000', player: 'Pl"ayer', back: 'x;y', border: 'nope!' },
  ];
  for (const c of cases) compileEvent(eventFor(c));
});

test('square: corner, dots inside the box, box has the room shape', () => {
  const ant = thing('Ant', 500, 250), far = thing('Food', 1000, 500);
  const s = stage([ant, far]);
  compileEvent(eventFor({ dots: 'Ant:#fff, Food:#3c3', corner: 'tl', size: 100, margin: 10, showMe: false, view: false }))({ cx: 0, cy: 0, alive: true, vars: {} }, s.game);
  const bg = s.calls.find((c) => c.fn === 'rect')!;
  assert.deepEqual(bg.args.slice(0, 4), [10, 10, 100, 50], 'room 1000x500 in a 100 box: 100 x 50 at 10,10');
  const dots = dotsOf(s.calls);
  assert.equal(dots.length, 2);
  assert.deepEqual([dots[0].args[0], dots[0].args[1]], [10 + 50 - 2, 10 + 25 - 2]);
  assert.equal(s.game.draw.alpha, 1, 'alpha put back');
});

test('view rectangle and player dot are drawn, and can be switched off', () => {
  const me = thing('Hero', 100, 100);
  const on = stage([me], { controlled: me });
  compileEvent(eventFor({ dots: 'Hero:#fff', size: 100 }))({ cx: 0, cy: 0, alive: true, vars: {} }, on.game);
  assert.ok(on.calls.some((c) => c.fn === 'rect' && c.args[5] === false && c.args[2] === 40), 'camera 400 wide at 0.1 px per px = 40');
  assert.ok(on.calls.some((c) => c.fn === 'circle'), 'player dot');
  const off = stage([me], { controlled: me });
  compileEvent(eventFor({ dots: 'Hero:#fff', size: 100, view: false, showMe: false }))({ cx: 0, cy: 0, alive: true, vars: {} }, off.game);
  assert.ok(!off.calls.some((c) => c.fn === 'circle'));
  assert.equal(off.calls.filter((c) => c.fn === 'rect' && c.args[5] === false).length, 1, 'only the border');
});

test('zoom follows the player and drops dots outside the view', () => {
  const me = thing('Hero', 100, 100), near = thing('Ant', 150, 120), far = thing('Ant', 900, 400);
  const s = stage([me, near, far], { controlled: me });
  compileEvent(eventFor({ dots: 'Ant:#fff', zoom: 4, size: 100, view: false, showMe: false }))({ cx: 0, cy: 0, alive: true, vars: {} }, s.game);
  const dots = dotsOf(s.calls);
  assert.equal(dots.length, 1, 'only the near ant');
});

test('round keeps dots in its circle', () => {
  const inside = thing('Ant', 500, 250), corner = thing('Ant', 1000, 500);
  const s = stage([inside, corner]);
  compileEvent(eventFor({ dots: 'Ant:#fff', shape: 'round', size: 100, view: false, showMe: false }))({ cx: 0, cy: 0, alive: true, vars: {} }, s.game);
  assert.ok(s.calls.filter((c) => c.fn === 'circle').length >= 2, 'disc and ring');
  const dots = dotsOf(s.calls);
  assert.equal(dots.length, 2, 'both fit in the circle at zoom 1 (the room is inscribed)');
  for (const d of dots) { const x = Number(d.args[0]) + 2, y = Number(d.args[1]) + 2; assert.ok(Math.hypot(x - 742, y - 58) <= 50.01); }
});

test('show:false draws nothing; lookups happen 4 times a second; nothing enumerable is kept', () => {
  const t = [thing('Ant', 1, 1)];
  const s = stage(t);
  const self = { cx: 0, cy: 0, alive: true, vars: {} as Record<string, any> };
  const fn = compileEvent(eventFor({ dots: 'Ant:#fff, Food', showMe: false }));
  for (let i = 0; i < 30; i++) { s.game.time = i / 60; fn(self, s.game); }
  assert.equal(s.lookups(), 4, 'two kinds, looked up at t=0 and t=0.25 only (30 frames = 0.48 s)');
  assert.deepEqual(Object.keys(self.vars), ['_minimap'], 'the cache is not saved');
  assert.equal(JSON.stringify(self.vars), '{"_minimap":{"show":true}}');
  self.vars._minimap.show = false;
  const n = s.calls.length;
  fn(self, s.game);
  assert.equal(s.calls.length, n, 'hidden');
});

test('registered group and warning', () => {
  assert.equal(minimap.group, '✨ Looks & effects');
  assert.ok(minimap.warn!({ dots: '' }, host()));
  assert.equal(minimap.warn!({ dots: 'A' }, host()), null);
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`ok: ${passed} passed`);
