// scripts/test-diggableWorld.mts
// 🪏 Tests for the diggable world behaviour and its generator, without a browser:  npx tsx scripts/test-diggableWorld.mts
import assert from 'node:assert/strict';
import { diggableWorld } from '../src/behaviours/diggableWorld.ts';
import { createWorld, generate, seededRng, type WorldOptions } from '../src/behaviours/diggableGen.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}
const WRAP = (def: EventDef) => `const draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compile = (def: EventDef) => new Function('self', 'game', 'other', WRAP(def)) as (s: unknown, g: unknown, o: unknown) => void;

const base: WorldOptions = {
  cols: 30, rows: 20, size: 24, shape: 'square', seed: 7, surfaceHeight: 0.2, caveAmount: 0.35, caveSize: 3, oreAmount: 0.4,
  rockAmount: 0.3, layers: true, digSpeed: 0.4, digRadius: 1, canDigStone: true, fallingDirt: false,
};
const counts = (cells: Uint8Array) => { const n = [0, 0, 0, 0, 0, 0]; for (const m of cells) n[m]++; return n; };
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
const tiny = (o: Partial<WorldOptions> = {}) => createWorld({ ...base, caveAmount: 0, oreAmount: 0, rockAmount: 0, ...o });

// ---------- generator ----------
test('the same seed gives the same world', () => {
  assert.ok(same(generate({ ...base }).cells, generate({ ...base }).cells));
});
test('another seed gives another world', () => {
  assert.ok(!same(generate({ ...base, seed: 1 }).cells, generate({ ...base, seed: 2 }).cells));
});
test('seed 0 is random: two worlds differ, and the seed used is reported', () => {
  const a = generate({ ...base, seed: 0 }), b = generate({ ...base, seed: 0 });
  assert.ok(a.seed > 0 && b.seed > 0); assert.ok(!same(a.cells, b.cells) || a.seed !== b.seed);
  assert.ok(same(generate({ ...base, seed: a.seed }).cells, a.cells), 'reported seed reproduces it');
});
test('size follows cols and rows; the bottom row is bedrock', () => {
  const g = generate({ ...base, cols: 12, rows: 9 });
  assert.equal(g.cells.length, 108);
  for (let c = 0; c < 12; c++) assert.equal(g.cells[8 * 12 + c], 5);
});
test('sky: the top rows are air, deeper sky = fewer ground cells', () => {
  const a = counts(generate({ ...base, surfaceHeight: 0.1 }).cells), b = counts(generate({ ...base, surfaceHeight: 0.6 }).cells);
  assert.ok(b[0] > a[0] + 100);
  const g = generate({ ...base, surfaceHeight: 0.5 });
  for (let c = 0; c < g.cols; c++) assert.equal(g.cells[c], 0, 'row 0 is sky');
});
test('caveAmount: none means no caves, more means more air underground', () => {
  const none = counts(generate({ ...base, caveAmount: 0 }).cells)[0], lots = counts(generate({ ...base, caveAmount: 1 }).cells)[0];
  assert.ok(lots > none + 20, `${none} vs ${lots}`);
});
test('caveSize changes the shape of the caves', () => {
  assert.ok(!same(generate({ ...base, caveSize: 0 }).cells, generate({ ...base, caveSize: 5 }).cells));
});
test('oreAmount: 0 has no ore, more has more', () => {
  assert.equal(counts(generate({ ...base, oreAmount: 0 }).cells)[4], 0);
  assert.ok(counts(generate({ ...base, oreAmount: 1 }).cells)[4] > counts(generate({ ...base, oreAmount: 0.2 }).cells)[4]);
});
test('rockAmount adds stone in the dirt', () => {
  const o = { ...base, layers: false, caveAmount: 0, oreAmount: 0 };
  assert.equal(counts(generate({ ...o, rockAmount: 0 }).cells)[3], 0);
  assert.ok(counts(generate({ ...o, rockAmount: 1 }).cells)[3] > 0);
});
test('layers: grass on top and stone below; off: dirt only', () => {
  const on = counts(generate({ ...base, caveAmount: 0, oreAmount: 0, rockAmount: 0 }).cells), off = counts(generate({ ...base, layers: false, caveAmount: 0, oreAmount: 0, rockAmount: 0 }).cells);
  assert.ok(on[1] > 0 && on[3] > 0); assert.equal(off[1], 0); assert.equal(off[3], 0);
});
test('seeded rng is repeatable', () => {
  const a = seededRng(5), b = seededRng(5); for (let i = 0; i < 5; i++) assert.equal(a(), b());
});
test('edge settings still generate (tiny, huge, out of range)', () => {
  for (const o of [{ cols: 4, rows: 4 }, { cols: 200, rows: 5 }, { cols: -3, rows: 99999 }, { surfaceHeight: 9, caveAmount: 9, caveSize: 99 }, { surfaceHeight: NaN }])
    assert.ok(generate({ ...base, ...o } as never).cells.length > 0);
});

// ---------- the world's rules ----------
test('dig removes a cell and counts it', () => {
  const w = tiny(); const c = 5, r = w.heights[5] + 1; assert.equal(w.cell(c, r), 2);
  const d = w.dig(c, r); assert.equal(d.length, 1); assert.equal(w.cell(c, r), 0); assert.equal(w.digCount, 1);
});
test('a dug cell is no longer solid', () => {
  const w = tiny(); const c = 5, r = w.heights[5] + 1; const x = (c + 0.5) * 24, y = (r + 0.5) * 24;
  assert.equal(w.solidAt(x, y), true); w.dig(c, r); assert.equal(w.solidAt(x, y), false);
  assert.equal(w.solidAt(x, -50), false, 'outside is not solid');
});
test('stone takes 3x as long as dirt, ore 2x', () => {
  const w = tiny(); assert.ok(Math.abs(w.need(3) - 3 * w.need(2)) < 1e-9); assert.ok(Math.abs(w.need(4) - 2 * w.need(2)) < 1e-9);
});
test('work: dirt breaks in its time, stone takes longer', () => {
  const w = tiny({ digSpeed: 1 }); const c = 4, r = w.heights[4] + 1;
  w.cells[r * w.cols + c] = 2; w.cells[(r + 1) * w.cols + c] = 3;
  assert.equal(w.work(c, r, 0.5).dug.length, 0); assert.equal(w.work(c, r, 0.5).dug.length, 1);
  assert.equal(w.work(c, r + 1, 2.9).dug.length, 0); assert.equal(w.work(c, r + 1, 0.2).dug.length, 1);
});
test('canDigStone off blocks stone (and bedrock never breaks)', () => {
  const w = tiny({ canDigStone: false }); const c = 4, r = w.heights[4] + 2; w.cells[r * w.cols + c] = 3;
  const res = w.work(c, r, 99); assert.equal(res.blocked, true); assert.equal(w.dig(c, r).length, 0); assert.equal(w.cell(c, r), 3);
  const t = tiny(); assert.equal(t.dig(2, t.rows - 1).length, 0); assert.equal(t.cell(2, t.rows - 1), 5);
});
test('radius 2 digs a 3x3 brush, radius 1 one cell', () => {
  const w = tiny({ layers: false }); const c = 10, r = w.heights[10] + 3;
  assert.equal(w.dig(c, r, 1).length, 1); assert.equal(w.dig(c + 3, r, 2).length, 9);
  const v = tiny({ layers: false, digRadius: 2 }); assert.equal(v.dig(10, v.heights[10] + 3).length, 9, 'from the setting');
});
test('digging ore counts it', () => {
  const w = tiny(); const c = 6, r = w.heights[6] + 3; w.cells[r * w.cols + c] = 4; w.dig(c, r); assert.equal(w.oreCount, 1);
});
test('reset makes it again (same seed: same; seed 0: new)', () => {
  const w = tiny(); const before = Uint8Array.from(w.cells); w.dig(5, w.heights[5] + 1); w.reset(7);
  assert.ok(same(w.cells, before)); assert.equal(w.digCount, 0);
  const r = tiny({ seed: 0 }); const s = r.seed; r.reset(); assert.notEqual(r.seed, s);
});
test('falling dirt moves a cell down by one', () => {
  const w = tiny({ fallingDirt: true, layers: false }); const c = 8, top = w.heights[c];
  w.dig(c, top + 2);
  assert.equal(w.cell(c, top + 1), 2);
  const n = w.fall(); assert.ok(n >= 1); assert.equal(w.cell(c, top + 2), 2, 'it dropped into the hole'); assert.equal(w.cell(c, top + 1), 2, 'the one above followed'); assert.equal(w.cell(c, top), 0, 'the whole column steps down one');
  const s = tiny({ layers: false }); const sc = 8, sr = s.heights[sc] + 2; s.cells[(sr - 1) * s.cols + sc] = 3; s.dig(sc, sr);
  assert.equal(s.cell(sc, sr - 1), 3); s.fall(); assert.equal(s.cell(sc, sr - 1), 3, 'stone holds');
});
test('rects cover exactly the solid cells, merged', () => {
  const w = generate({ ...base }); const world = createWorld({ ...base });
  const grid = new Uint8Array(world.cells.length);
  for (const r of world.rects()) for (let y = r.r; y < r.r + r.h; y++) for (let x = r.c; x < r.c + r.w; x++) { assert.equal(grid[y * world.cols + x], 0, 'no overlap'); grid[y * world.cols + x] = 1; }
  for (let i = 0; i < grid.length; i++) assert.equal(grid[i] === 1, world.cells[i] !== 0);
  assert.ok(world.rects().length < world.cells.filter((m) => m).length / 2, 'merged'); void w;
});

// ---------- the behaviour, in a stand-in game ----------
function box(name: string, x: number, y: number, w = 20, h = 20): any {
  return { x, y, w, h, alive: true, visible: true, name, vars: {}, hspeed: 0, vspeed: 0, xprevious: x, yprevious: y, get cx() { return this.x + this.w / 2; }, get cy() { return this.y + this.h / 2; }, facing: 0 };
}
function world(settings: Record<string, any> = {}) {
  const s = { ...Object.fromEntries(diggableWorld.settings.map((d) => [d.key, d.default])), seed: 7, caveAmount: 0, oreAmount: 0, rockAmount: 0, ...settings };
  const evs = diggableWorld.events(s, {} as never);
  const ev = (type: string, param?: string) => evs.find((e) => e.type === type && (param === undefined || e.param === param))!;
  const self = box('World', 100, 50, 10, 10), hero = box('Hero', 0, 0);
  const sent: string[] = [];
  const keys = new Set<string>(); const insts: any[] = [self, hero];
  const rects: any[] = [], circles: any[] = [];
  const game: any = {
    dt: 0.1, time: 1, vars: {}, names: {}, controlled: hero, instances: insts, pointer: { x: 0, y: 0, down: false },
    all: (n: string) => insts.filter((o) => n.split(',').map((x) => x.trim()).includes(o.name)),
    send: (m: string) => sent.push(m), keyHeld: (k: string) => keys.has(k),
    solidAt: () => false,
    spawn: (name: string, x: number, y: number) => { const o = box(name, x, y); insts.push(o); return o; },
    draw: { alpha: 1, rect: (...a: any[]) => rects.push(a), circle: (...a: any[]) => circles.push(a), line() {}, text() {} },
  };
  compile(ev('create'))(self, game, null);
  const step = () => { compile(ev('step'))(self, game, null); game.time += game.dt; };
  const message = (m: string, from: any = hero) => compile(ev('message', m))(self, game, from);
  const draw = () => compile(ev('draw'))(self, game, null);
  const w = self.vars._dw;
  return { self, hero, game, w, step, message, draw, keys, sent, rects, circles, insts };
}
test('it compiles at every edge setting', () => {
  for (const bad of ['', 'x', -5, 99999, true, false, 0])
    for (const d of diggableWorld.settings) {
      const s: Record<string, any> = Object.fromEntries(diggableWorld.settings.map((e) => [e.key, e.default])); s[d.key] = bad;
      for (const e of diggableWorld.events(s, {} as never)) compile(e);
    }
});
test('created: the node is the world, sized to it, lastDug / counts start empty', () => {
  const t = world(); assert.equal(t.self.w, 30 * 24); assert.equal(t.self.h, 20 * 24); assert.equal(t.self.vars.digCount, 0);
});
test('the engine\'s solidAt now sees undug cells as solid, dug cells not', () => {
  const t = world(); const c = 3, r = t.w.heights[3] + 2; const x = 100 + (c + 0.5) * 24, y = 50 + (r + 0.5) * 24;
  assert.equal(t.game.solidAt(x, y), true); t.self.vars.dig(x, y); assert.equal(t.game.solidAt(x, y), false);
  assert.equal(t.game.solidAt(5, 5), false);
});
test('holding the dig key digs the cell in front over time, says dug', () => {
  const t = world({ digSpeed: 0.25 }); const sz = 24;
  const r = t.w.heights[4] + 1; t.hero.x = 100 + 4 * sz - 20; t.hero.y = 50 + r * sz + 2; t.hero.facing = 0; // facing right, next to column 4
  t.keys.add('E'); const col = Math.floor((t.hero.cx + 10 + sz * 0.5 - 100) / sz);
  const m0 = t.w.cell(col, Math.floor((t.hero.cy - 50) / sz)); assert.ok(m0 > 0, 'something to dig');
  t.step(); assert.deepEqual(t.sent, []); t.step(); t.step();
  assert.ok(t.sent.includes('dug')); assert.equal(t.self.vars.digCount, 1); assert.equal(t.self.vars.lastDug, m0 === 3 ? 'stone' : m0 === 1 ? 'grass' : 'dirt');
});
test('digging down: ArrowDown held with the key digs under the hero', () => {
  const t = world({ digSpeed: 0.05 }); const sz = 24; const c = 6, top = t.w.heights[c];
  t.hero.x = 100 + c * sz + 2; t.hero.y = 50 + top * sz - 20; t.keys.add('E'); t.keys.add('ArrowDown');
  t.step(); t.step(); assert.equal(t.w.cell(c, top), 0);
});
test('a tap digs inside reach but not beyond it', () => {
  const t = world({ digSpeed: 0.05, digKey: '' }); const sz = 24; const c = 6, r = t.w.heights[c] + 1;
  t.hero.x = 100 + c * sz; t.hero.y = 50 + (r - 3) * sz; t.game.pointer = { x: 100 + (c + 0.5) * sz, y: 50 + (r + 0.5) * sz, down: true };
  t.step(); t.step(); assert.equal(t.w.cell(c, r), 0);
  const f = world({ digSpeed: 0.05, digKey: '', digReach: 10 }); f.hero.x = 0; f.hero.y = 0; f.game.pointer = { x: 100 + 6.5 * sz, y: 50 + (f.w.heights[6] + 1.5) * sz, down: true };
  f.step(); f.step(); assert.equal(f.w.digCount, 0);
});
test('stone is slower in the behaviour, and canDigStone off blocks it', () => {
  const dig = (stone: boolean, ticks: number) => {
    const t = world({ digSpeed: 0.1, digKey: '', canDigStone: stone }); const c = 6, r = t.w.heights[c] + 1; t.w.cells[r * t.w.cols + c] = 3;
    t.hero.x = 100 + c * 24; t.hero.y = 50 + (r - 2) * 24; t.game.pointer = { x: 100 + (c + 0.5) * 24, y: 50 + (r + 0.5) * 24, down: true };
    for (let i = 0; i < ticks; i++) t.step(); return t.w.cell(c, r);
  };
  assert.equal(dig(true, 2), 3, 'not yet'); assert.equal(dig(true, 4), 0, 'now'); assert.equal(dig(false, 20), 3, 'blocked');
});
test('who = tag: only that tag digs; the hero does not', () => {
  const t = world({ who: 'tag', tag: 'Miner', digKey: 'E', digSpeed: 0.05 }); const sz = 24; const c = 6, top = t.w.heights[c];
  const miner = box('Miner', 100 + c * sz + 2, 50 + top * sz - 20); t.insts.push(miner);
  t.hero.x = 100 + 12 * sz + 2; t.hero.y = 50 + t.w.heights[12] * sz - 20; t.keys.add('E'); t.keys.add('ArrowDown');
  t.step(); t.step(); assert.equal(t.w.cell(c, top), 0); assert.equal(t.w.cell(12, t.w.heights[12]), 1 + 0 || 1, 'hero left alone');
});
test('the dig message digs at game.vars.digX / digY, else at the sender', () => {
  const t = world(); const c = 8, r = t.w.heights[c] + 1;
  t.game.vars.digX = 100 + (c + 0.5) * 24; t.game.vars.digY = 50 + (r + 0.5) * 24; t.message('dig');
  assert.equal(t.w.cell(c, r), 0); assert.equal(t.game.vars.digX, undefined);
  const s = box('Zap', 100 + 9.5 * 24, 50 + (t.w.heights[9] + 1.5) * 24, 1, 1); t.message('dig', s); assert.equal(t.w.cell(9, t.w.heights[9] + 1), 0);
});
test('ore found is sent, with oreCount and lastDug ore', () => {
  const t = world(); const c = 8, r = t.w.heights[c] + 3; t.w.cells[r * t.w.cols + c] = 4;
  t.self.vars.dig(100 + (c + 0.5) * 24, 50 + (r + 0.5) * 24);
  assert.ok(t.sent.includes('ore found')); assert.equal(t.self.vars.oreCount, 1); assert.equal(t.self.vars.lastDug, 'ore');
});
test('digFor breaks a cell once its seconds add up', () => {
  const t = world({ digSpeed: 1 }); const c = 8, r = t.w.heights[c] + 1; const x = 100 + (c + 0.5) * 24, y = 50 + (r + 0.5) * 24;
  assert.equal(t.self.vars.digFor(x, y, 0.5).length, 0); assert.equal(t.self.vars.digFor(x, y, 0.6).length, 1);
});
test('reset message makes the world again and clears the counts', () => {
  const t = world(); const before = Uint8Array.from(t.w.cells); t.self.vars.dig(100 + 3.5 * 24, 50 + (t.w.heights[3] + 1.5) * 24);
  t.message('reset'); assert.ok(same(t.w.cells, before)); assert.equal(t.self.vars.digCount, 0);
});
test('falling dirt: sends cave in; off: nothing falls', () => {
  const t = world({ fallingDirt: true, layers: false }); const c = 8, top = t.w.heights[c];
  t.self.vars.dig(100 + (c + 0.5) * 24, 50 + (top + 2.5) * 24); t.step();
  assert.ok(t.sent.includes('cave in')); assert.equal(t.w.cell(c, top + 2), 2);
  const o = world({ fallingDirt: false, layers: false }); o.self.vars.dig(100 + 8.5 * 24, 50 + (o.w.heights[8] + 2.5) * 24); o.step(); o.step();
  assert.equal(o.w.cell(8, o.w.heights[8] + 1), 2);
});
test('platform node: solid copies are made, merged, follow digging, are reused', () => {
  const t = world({ platformNode: 'Block' }); t.step();
  const blocks = () => t.insts.filter((o) => o.name === 'Block' && o.x > -1000);
  const n0 = blocks().length; assert.ok(n0 > 0 && n0 < 40, `merged: ${n0}`);
  assert.ok(t.game.vars._platforms.includes('Block')); assert.equal(blocks()[0].vars._platform.kind, 'solid');
  const area = blocks().reduce((a, o) => a + o.w * o.h, 0); assert.equal(area, t.w.cells.filter((m: number) => m).length * 24 * 24);
  const total = t.insts.filter((o) => o.name === 'Block').length;
  t.self.vars.dig(100 + 8.5 * 24, 50 + (t.w.heights[8] + 1.5) * 24); t.step();
  assert.equal(blocks().reduce((a, o) => a + o.w * o.h, 0), area - 24 * 24);
  assert.ok(t.insts.filter((o) => o.name === 'Block').length <= total + 3, 'pooled, not piled up');
});
test('draw: cells drawn square or round; shape setting accepted', () => {
  const a = world({ cellShape: 'square' }); a.draw(); assert.ok(a.rects.length > 100); assert.equal(a.circles.filter((c) => c[3] === '#ffffff').length, 0);
  const b = world({ cellShape: 'round' }); b.draw(); assert.ok(b.circles.length > 100);
  assert.equal(b.w.shape, 'round'); assert.equal(world({ cellShape: 'triangle' }).w.shape, 'square');
});
test('draw: colours follow the settings; ore sparkles', () => {
  const t = world({ dirtColour: '#123456', oreAmount: 1 }); t.draw();
  assert.ok(t.rects.some((r) => r[4] === '#123456')); assert.ok(t.circles.some((c) => c[3] === '#ffffff'), 'sparkles');
});
test('grid size, columns and rows come through', () => {
  const t = world({ gridSize: 16, cols: 10, rows: 8 }); assert.equal(t.w.size, 16); assert.equal(t.self.w, 160); assert.equal(t.self.h, 128);
});
test('two worlds both answer solidAt; a removed one does not', () => {
  const a = world(); const b = world();
  assert.ok(a.game.solidAt && b.game.solidAt); a.self.alive = false; assert.equal(a.game.solidAt(100 + 3.5 * 24, 50 + (a.w.heights[3] + 1.5) * 24), false);
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`🪏 diggable world: ${passed} tests passed`);
