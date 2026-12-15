// 🌫 Fog of war test (no browser): npx tsx scripts/test-fog-of-war.mts
// (fogOfWar isn't in behaviours/index.ts yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, setSetting, type Settings } from '../src/behaviours/index.ts';
import { fogOfWar, milestones, fogRgb } from '../src/behaviours/fogOfWar.ts';

if (!BEHAVIOUR_MAP.fogOfWar) { BEHAVIOURS.push(fogOfWar); BEHAVIOUR_MAP.fogOfWar = fogOfWar; }

let passed = 0;
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { console.log('✖ ' + n + '\n' + (e as Error).stack); process.exit(1); } };
const wrap = (def: EventDef) => `const draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compile = (def: EventDef) => new Function('self', 'game', wrap(def)) as (s: any, g: any) => void;
function events(settings: Settings) {
  const obj: ObjectDef = { id: 'o1', name: 'Hero', sprite: { shape: 'emoji', emoji: '🧙', color: '#fff', w: 10, h: 10 }, events: [] };
  const use = addBehaviour(obj, 'fogOfWar')!;
  assert.ok(use);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return behaviourEvents(obj);
}
// a stand-in for a browser canvas: the fog picture's alpha bytes can be read back
const pictures: any[] = [];
(globalThis as any).document = {
  createElement: () => {
    const cv: any = { width: 0, height: 0 };
    cv.getContext = () => ({ createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData: (img: any) => { cv.last = img; } });
    pictures.push(cv); return cv;
  },
};
function world(settings: Settings, o: { w?: number; h?: number; vars?: Record<string, any> } = {}) {
  const evs = events(settings);
  const step = compile(evs.find((e) => e.type === 'step')!), drawFn = compile(evs.find((e) => e.type === 'drawGui')!);
  const sent: string[] = [], draws: any[] = [];
  const ctx: any = { save() {}, restore() {}, drawImage: (...a: any[]) => draws.push(a) };
  const game: any = { width: o.w ?? 640, height: o.h ?? 480, time: 0, vars: { ...(o.vars ?? {}) }, names: {}, camera: { x: 0, y: 0, zoom: 1 }, draw: { ctx }, send: (m: string) => sent.push(m) };
  const self: any = { x: 100, y: 100, w: 20, h: 20, vars: {} };
  return {
    game, self, sent, draws,
    tick(sec = 0.1) { game.time += sec; step(self, game); },
    run(sec: number) { for (let i = 0; i < Math.round(sec / 0.1); i++) this.tick(0.1); },
    draw() { draws.length = 0; drawFn(self, game); },
    alphaAt(px: number, py: number) { const c = self.vars._fc; const k = Math.floor(py / c.cell) * c.cols + Math.floor(px / c.cell); return c.img.data[k * 4 + 3]; },
  };
}

test('every setting at its edges compiles, no var', () => {
  for (const d of fogOfWar.settings) for (const v of [d.default, 0, 1e6, -5, '', 'x"y\'z 🐝']) {
    for (const e of events({ [d.key]: v })) new Function('self', 'game', wrap(e));
  }
  for (const memory of ['keep', 'dim', 'fade']) for (const e of events({ memory, radiusVar: 'torch' })) assert.ok(!/\bvar\b/.test(eventToCode(e)));
});
test('dark far away, clear at the hero, soft between', () => {
  const w = world({ radius: 100, cell: 20, darkness: 100, memory: 'dim', dim: 50, soft: 50 }); w.run(0.3);
  assert.equal(w.alphaAt(110, 110), 0, 'clear at the hero');
  assert.equal(w.alphaAt(600, 440), 255, 'full dark far away');
  const mid = w.alphaAt(110 + 80, 110); assert.ok(mid > 0 && mid <= 128, 'eased edge ' + mid);
});
test('explored areas stay dim / clear / fade back', () => {
  for (const [memory, expect] of [['dim', 128], ['keep', 0]] as const) {
    const w = world({ radius: 60, cell: 20, memory, dim: 50, darkness: 100 }); w.run(0.3);
    w.self.x = 500; w.self.y = 400; w.run(0.5);
    assert.equal(w.alphaAt(110, 110), expect, memory);
    assert.equal(w.alphaAt(300, 100), 255, 'never visited stays dark');
  }
  const f = world({ radius: 60, cell: 20, memory: 'fade', dim: 60, fadeSeconds: 4, darkness: 100 }); f.run(0.3);
  f.self.x = 500; f.self.y = 400; f.run(0.2);
  const early = f.alphaAt(110, 110); f.run(5);
  const late = f.alphaAt(110, 110);
  assert.ok(early < late && late === Math.round(0.6 * 255), `fades ${early} -> ${late}`);
});
test('radius variable overrides the radius; ignored at 0', () => {
  const w = world({ radius: 40, cell: 20, radiusVar: 'torch', darkness: 100 }, { vars: { torch: 200 } }); w.run(0.3);
  const a = world({ radius: 40, cell: 20, radiusVar: 'torch' }, { vars: { torch: 0 } }); a.run(0.3);
  const b = world({ radius: 40, cell: 20 }); b.run(0.3);
  assert.equal(a.self.vars._fc.count, b.self.vars._fc.count);
  assert.ok(w.self.vars._fc.count > b.self.vars._fc.count * 4, 'a bigger radius sees more');
});
test('explored percent and milestones, once each, in order', () => {
  const w = world({ radius: 120, cell: 40, milestones: '50, 25, 100, 25, 0, x', persist: false }, { w: 400, h: 400 });
  w.self.x = 190; w.self.y = 190; w.run(0.3);
  assert.equal(w.game.vars.exploredPercent, Math.floor(w.self.vars._fc.count * 100 / 100));
  for (let y = 0; y <= 380; y += 100) for (let x = 0; x <= 380; x += 100) { w.self.x = x; w.self.y = y; w.run(0.3); }
  w.self.x = 380; w.self.y = 380; w.run(0.3);
  assert.deepEqual(w.sent.filter((m) => /explored/.test(m)), ['explored 25', 'explored 50', 'explored 100']);
  assert.equal(w.game.vars.exploredPercent, 100);
  w.run(2); assert.equal(w.sent.length, 3, 'never twice');
});
test('persists in game.vars._fog and a loaded save is picked up (no re-fire of passed milestones)', () => {
  const a = world({ radius: 100, cell: 20, milestones: '1, 90' }); a.run(1.5);
  const fog = a.game.vars._fog; assert.ok(fog && fog.s.length === fog.c * fog.r && /^[01]+$/.test(fog.s));
  assert.equal(JSON.parse(JSON.stringify(fog)).s, fog.s, 'saveable');
  const b = world({ radius: 10, cell: 20, milestones: '1, 90' }, { vars: { _fog: JSON.parse(JSON.stringify(fog)) } });
  b.self.x = 600; b.self.y = 440; b.tick(0.1);
  assert.ok(b.self.vars._fc.count >= a.self.vars._fc.count, 'the saved cells are in');
  assert.ok(!b.sent.includes('explored 1'), 'no re-fire');
  const off = world({ radius: 100, cell: 20, persist: false }); off.run(1.5); assert.equal(off.game.vars._fog, undefined);
  const bad = world({ radius: 20, cell: 20 }, { vars: { _fog: { c: 3, r: 3, cell: 20, s: '111111111' } } }); bad.run(0.3);
  assert.ok(bad.self.vars._fc.count < 20, 'a map of another size is ignored');
});
test('works with the room size; the grid is capped at 256, resizes follow the room', () => {
  const big = world({ cell: 4 }, { w: 100000, h: 50000 }); big.tick();
  assert.ok(big.self.vars._fc.cols <= 256 && big.self.vars._fc.rows <= 256);
  const w = world({ cell: 32 }, { w: 320, h: 160 }); w.tick();
  assert.equal(w.self.vars._fc.cols, 10); assert.equal(w.self.vars._fc.rows, 5);
  w.game.width = 640; w.tick(); assert.equal(w.self.vars._fc.cols, 20);
});
test('draw: one scaled image by the camera; nothing before the first step', () => {
  const w = world({ cell: 32 }); w.draw(); assert.equal(w.draws.length, 0);
  w.tick(); w.game.camera = { x: 50, y: 20, zoom: 2 }; w.draw();
  assert.equal(w.draws.length, 1); const a = w.draws[0];
  assert.equal(a[5], -100); assert.equal(a[6], -40); assert.equal(a[7], 20 * 32 * 2);
});
test('cheap and tidy: nothing enumerable kept, a fast run', () => {
  const w = world({ radius: 300, cell: 8 }, { w: 2000, h: 2000 }); w.tick();
  assert.deepEqual(Object.keys(w.self.vars), []); assert.equal(JSON.stringify(w.self.vars), '{}');
  const t0 = Date.now(); for (let i = 0; i < 300; i++) { w.self.x += 3; w.tick(1 / 60); w.draw(); } assert.ok(Date.now() - t0 < 2500, 'took ' + (Date.now() - t0));
});
test('helpers and metadata', () => {
  assert.deepEqual(milestones('50, 25, 100, 25, 0, x, 150'), [25, 50, 100]);
  assert.deepEqual(fogRgb({ colour: '#f00' }), [255, 0, 0]); assert.deepEqual(fogRgb({ colour: 'nope' }), [5, 6, 15]);
  assert.equal(fogOfWar.group, '✨ Looks & effects');
  assert.deepEqual(events({ milestones: '10, 20' }).filter((e) => e.type === 'message').map((e) => e.param), ['explored 10', 'explored 20']);
  assert.ok(fogOfWar.warn!({ darkness: 0 })); assert.equal(fogOfWar.warn!({}), null);
  assert.ok(fogOfWar.summary({ memory: 'fade' }).includes('fades'));
});
console.log(`✔ ${passed} fog of war tests passed`);
