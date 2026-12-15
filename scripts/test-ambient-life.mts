// 🦋 Ambient life test (no browser): npx tsx scripts/test-ambient-life.mts
// (ambientLife isn't in behaviours/index.ts yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, setSetting, type Settings } from '../src/behaviours/index.ts';
import { ambientLife, MAX_CREATURES } from '../src/behaviours/ambientLife.ts';

if (!BEHAVIOUR_MAP.ambientLife) { BEHAVIOURS.push(ambientLife); BEHAVIOUR_MAP.ambientLife = ambientLife; }

let passed = 0;
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { console.log('✖ ' + n + '\n' + (e as Error).stack); process.exit(1); } };
const wrap = (def: EventDef) => `const draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compile = (def: EventDef) => new Function('self', 'game', wrap(def)) as (s: any, g: any) => void;
function eventFor(settings: Settings): EventDef {
  const obj: ObjectDef = { id: 'o1', name: 'Meadow', sprite: { shape: 'emoji', emoji: '🌳', color: '#fff', w: 10, h: 10 }, events: [] };
  const use = addBehaviour(obj, 'ambientLife')!;
  assert.ok(use);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  const e = behaviourEvents(obj).find((x) => x.type === 'draw');
  assert.ok(e, 'a draw event');
  return e!;
}
function world(settings: Settings, vars: Record<string, any> = {}, player: any = null) {
  const calls: { e: string; x: number; y: number; size: number; alpha: number }[] = [];
  const draw: any = { alpha: 1, icon(e: string, x: number, y: number, size: number) { calls.push({ e, x, y, size, alpha: draw.alpha }); } };
  const game: any = { width: 1000, height: 600, dt: 1 / 60, vars: { ...vars }, names: {}, draw, controlled: player, camera: { x: 100, y: 100, width: 400, height: 300 } };
  const self: any = { id: 3, x: 0, y: 0, w: 200, h: 100, vars: {} };
  const fn = compile(eventFor(settings));
  return { game, self, calls, frame() { calls.length = 0; fn(self, game); }, play(sec: number) { for (let i = 0; i < Math.round(sec * 60); i++) this.frame(); } };
}
const night = { weatherReady: 1, weatherKind: 'clear', weatherDay: 0 }, day = { weatherReady: 1, weatherKind: 'clear', weatherDay: 1 };

test('every setting at its edges compiles, no var', () => {
  for (const d of ambientLife.settings) for (const v of [d.default, 0, 1e6, -5, '', 'x"y\'z 🐝']) {
    const e = eventFor({ [d.key]: v });
    new Function('self', 'game', wrap(e));
  }
  for (const kind of ['butterflies', 'birds', 'fireflies', 'fish', 'leaves'])
    for (const area of ['view', 'room', 'node']) assert.ok(!/\bvar\b/.test(eventToCode(eventFor({ kind, area }))));
});
test('draws count creatures of the kind\'s emoji; custom emoji; capped at 60', () => {
  const w = world({ count: 7 }); w.frame(); assert.equal(w.calls.length, 7); assert.ok(w.calls.every((c) => c.e === '🦋'));
  const c = world({ count: 200, emoji: '🐝, 🐞' }); c.frame(); assert.equal(c.calls.length, MAX_CREATURES);
  assert.deepEqual([...new Set(c.calls.map((x) => x.e))].sort(), ['🐝', '🐞']);
  assert.equal(world({ count: 0 }).calls.length, 0);
});
test('stay in the area (view / room / node), fish turn at the edges', () => {
  for (const [area, box] of [['view', [100, 100, 500, 400]], ['room', [0, 0, 1000, 600]], ['node', [0, 0, 200, 100]]] as const) {
    for (const kind of ['butterflies', 'birds', 'leaves', 'fish']) {
      const w = world({ kind, area, count: 30, size: 10 }); w.play(8);
      const slack = kind === 'fish' ? 6 : 16;
      for (const c of w.calls) assert.ok(c.x + 5 >= box[0] - slack && c.x + 5 <= box[2] + slack && c.y + 5 >= box[1] - slack && c.y + 5 <= box[3] + slack, `${kind}/${area} ${c.x},${c.y}`);
    }
  }
});
test('they move', () => {
  const w = world({ kind: 'butterflies', count: 5 }); w.frame(); const a = w.calls.map((c) => c.x + ',' + c.y); w.play(1); assert.notDeepEqual(w.calls.map((c) => c.x + ',' + c.y), a);
});
test('fireflies only at night (and not without a reading)', () => {
  const none = world({ kind: 'fireflies', count: 5 }); none.play(2); assert.equal(none.calls.length, 0);
  const d = world({ kind: 'fireflies', count: 5 }, day); d.play(2); assert.equal(d.calls.length, 0);
  const n = world({ kind: 'fireflies', count: 5 }, night); n.play(3); assert.equal(n.calls.length, 5); assert.ok(n.calls.every((c) => c.alpha > 0.1 && c.alpha <= 1));
  n.game.vars.weatherDay = 1; n.play(4); assert.equal(n.calls.length, 0, 'fade out at dawn');
});
test('butterflies by day or night; hidden in rain / storm when asked, back when it clears', () => {
  const w = world({ count: 4 }, { ...day }); w.play(1); assert.equal(w.calls.length, 4);
  w.game.vars.weatherKind = 'rain'; w.play(0.2); assert.ok(w.calls.length === 0 || w.calls[0].alpha < 1, 'fading');
  w.play(5); assert.equal(w.calls.length, 0);
  w.game.vars.weatherKind = 'clear'; w.play(5); assert.equal(w.calls.length, 4); near(w.calls[0].alpha, 1);
  const s = world({ count: 4 }, { ...day, weatherKind: 'storm' }); s.play(5); assert.equal(s.calls.length, 0);
  const keep = world({ count: 4, hideRain: false }, { ...day, weatherKind: 'rain' }); keep.play(2); assert.equal(keep.calls.length, 4);
});
function near(a: number, b: number) { assert.ok(Math.abs(a - b) < 0.02, `${a} vs ${b}`); }
test('opacity setting', () => { const w = world({ count: 2, opacity: 50 }); w.play(3); near(w.calls[0].alpha, 0.5); });
test('they steer a little away from the player', () => {
  const run = (avoid: number) => {
    const p: any = { cx: 300, cy: 250 };
    const w = world({ kind: 'fireflies', count: 20, area: 'view', speed: 0.01, avoid, hideRain: true }, night, p); w.play(3);
    return w.calls.filter((c) => Math.hypot(c.x - 300, c.y - 250) < 40).length;
  };
  assert.ok(run(0) > run(120), 'fewer sit on the player');
});
test('cheap and tidy: no extra nodes, nothing saved, alpha restored, count change', () => {
  const w = world({ count: 60, kind: 'leaves' }); w.game.draw.alpha = 0.8; w.play(1);
  assert.equal(w.calls.length, 60); near(w.game.draw.alpha, 0.8);
  assert.deepEqual(Object.keys(w.self.vars), [], 'nothing enumerable kept');
  assert.equal(JSON.stringify(w.self.vars), '{}');
  const t0 = Date.now(); w.play(10); assert.ok(Date.now() - t0 < 1000, '600 frames of 60 are quick');
  const fn = compile(eventFor({ count: 3, kind: 'leaves' })); fn(w.self, w.game); assert.equal(w.self.vars._amb.list.length, 3);
});
test('metadata', () => {
  assert.equal(ambientLife.group, '✨ Looks & effects');
  assert.ok(ambientLife.summary({ count: 5, kind: 'fish' }).includes('5 fish'));
  assert.ok(ambientLife.warn!({ count: 0 }));
});
console.log(`✔ ${passed} ambient life tests passed`);
