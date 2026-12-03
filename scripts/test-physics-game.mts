// scripts/test-physics-game.mts
// ------------------------------------------------------------
// 🎱 The physics tools in the REAL game (runtime.ts's own Game, its page stubbed), both engines, without a browser:
//   npx tsx scripts/test-physics-game.mts
//
//  1. A 🎱 Physics body ball falls onto a fixed floor and rests on it; its copy's place and speed are the world's.
//  2. A 🔢 ×3 gate makes each ball three, once (its copies don't pass it again); +2, −2 (used up), ÷2.
//  3. 🤝 When it starts touching / 👋 stops touching ring once each; 🎱 When it bumps into rings with game.impact.
//  4. Your blocks still move a body: a jump (a new place), a new speed, a push; a dragged (moved) cup carries balls.
//  5. A new room starts a new world; a destroyed copy's body is gone from it.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { blankProject } from '../src/sample.ts';
import { addBehaviour, setSetting } from '../src/behaviours/index.ts';
import type { EventDef, ObjectDef, Project } from '../src/types.ts';
import { ballDrop } from '../src/samples/ballDrop.ts';

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 5).join('\n   ') ?? err}`); }
}

const real = await (async () => {
  const stub: any = new Proxy(function () {}, {
    get(_t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k === 'then') return undefined; if (k === Symbol.iterator) return function* () {}; if (k === 'length') return 0; return stub; },
    apply() { return stub; }, construct() { return stub; }, set() { return true; }, has() { return false; },
  });
  const store = new Map<string, string>();
  const g = globalThis as any;
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, String(v)), removeItem: (k: string) => store.delete(k) };
  g.window = stub; g.document = stub; g.Image = function () { return stub; };
  g.matchMedia = () => ({ matches: false }); g.requestAnimationFrame = () => 0; g.cancelAnimationFrame = () => {};
  const warn = console.warn;
  console.warn = () => {};
  try { return { stub, ...(await import('../src/runtime.ts')) }; } finally { console.warn = warn; }
})();

type Settings = Record<string, string | number | boolean>;
const node = (p: Project, name: string, sprite: Partial<ObjectDef['sprite']>, events: EventDef[] = [], uses: [string, Settings][] = []) => {
  const o: ObjectDef = { id: 'o-' + name, name, sprite: { shape: 'rect', color: '#888', w: 20, h: 20, ...sprite } as ObjectDef['sprite'], events };
  for (const [id, s] of uses) { const u = addBehaviour(o, id)!; for (const [k, v] of Object.entries(s)) setSetting(u, k, v); }
  p.objects.push(o);
  return o;
};
const put = (p: Project, name: string, x: number, y: number, extra: Record<string, unknown> = {}) => p.scene.push({ id: `i${p.scene.length}`, objectId: 'o-' + name, x, y, ...extra } as never);
const code = (text: string) => ({ block: 'code', args: { code: text } });

/** A room 400 × 600: a floor at the bottom, what `tune` adds. */
function project(engine: 'simple' | 'advanced', tune: (p: Project) => void): Project {
  const p = blankProject('physics');
  p.settings.width = 400; p.settings.height = 600; p.settings.silentSound = false;
  p.settings.physics = { engine };
  node(p, 'Floor', { w: 400, h: 20 }, [], [['physicsBody', { kind: 'fixed', shape: 'box', bounce: 0 }]]);
  put(p, 'Floor', 0, 560);
  node(p, 'Wall', { w: 20, h: 600 }, [], [['physicsBody', { kind: 'fixed', shape: 'box', bounce: 0 }]]);
  put(p, 'Wall', -20, 0); put(p, 'Wall', 400, 0);
  node(p, 'Ball', { shape: 'emoji', emoji: '⚪', w: 16, h: 16 }, [], [['physicsBody', { kind: 'falls', bounce: 10 }]]);
  tune(p);
  return p;
}
function play(p: Project) {
  const errors: string[] = [];
  const game: any = new real.Game(p, real.stub, { onLog: (msg: string, kind: string) => { if (kind === 'error') errors.push(msg); } } as any);
  game.burst = () => {};
  const step = (n = 1) => { for (let i = 0; i < n; i++) { game.dt = 1 / 60; game.realDt = 1 / 60; game.runUiQueue(); game.update(); } };
  step(1);
  return { game, errors, step, all: (n: string) => game.all(n) };
}

for (const engine of ['simple', 'advanced'] as const) {
  await test(`${engine}: a ball falls onto the floor and rests there`, () => {
    const { game, errors, step, all } = play(project(engine, (p) => put(p, 'Ball', 192, 100)));
    step(180);
    assert.deepEqual(errors, []);
    const b = all('Ball')[0];
    assert.ok(b.hasBody, 'it has a body');
    assert.ok(Math.abs(b.y + b.h - 560) < 2, `on the floor: its foot at ${(b.y + b.h).toFixed(1)}`);
    assert.ok(Math.abs(b.vspeed) < 0.2, `still: ${b.vspeed}`);
    assert.equal(game.physics.engine, engine);
  });

  await test(`${engine}: a ×3 gate makes each ball three, once`, () => {
    const { errors, step, all } = play(project(engine, (p) => {
      node(p, 'Gate', { w: 300, h: 20, color: '#36c' }, [], [['gate', { what: 'Ball', op: 'times', amount: 3 }]]);
      put(p, 'Gate', 50, 300);
      put(p, 'Ball', 150, 100); put(p, 'Ball', 250, 100);
    }));
    step(240);
    assert.deepEqual(errors, []);
    assert.equal(all('Ball').length, 6, 'two balls through ×3: six');
  });

  await test(`${engine}: +2, −2 (used up after two), ÷2`, () => {
    const count = (op: string, amount: number, balls: number) => {
      const { step, all } = play(project(engine, (p) => {
        node(p, 'Gate', { w: 380, h: 20 }, [], [['gate', { what: 'Ball', op, amount }]]);
        put(p, 'Gate', 10, 300);
        for (let i = 0; i < balls; i++) put(p, 'Ball', 30 + i * 40, 100);
      }));
      step(240);
      return all('Ball').length;
    };
    assert.equal(count('plus', 2, 2), 6, '+2: each ball brings two more');
    assert.equal(count('minus', 2, 5), 3, '−2: two taken, then used up');
    assert.equal(count('divide', 2, 6), 3, '÷2: one in two kept');
  });

  await test(`${engine}: touching starts and stops once each; a bump rings with how hard`, () => {
    const { game, step } = play(project(engine, (p) => {
      p.objects.find((o) => o.name === 'Ball')!.events.push(
        { type: 'bump', param: 'Floor', actions: [code('global.bumps = (global.bumps || 0) + 1; global.hard = Math.max(global.hard || 0, game.impact);')] },
      );
      node(p, 'Zone', { w: 400, h: 60 }, [
        { type: 'touchStart', param: 'Ball', actions: [code('global.ins = (global.ins || 0) + 1;')] },
        { type: 'touchEnd', param: 'Ball', actions: [code('global.outs = (global.outs || 0) + 1;')] },
      ]);
      put(p, 'Zone', 0, 250);
      put(p, 'Ball', 192, 100);
    }));
    step(240);
    assert.equal(game.vars.ins, 1, 'in once');
    assert.equal(game.vars.outs, 1, 'out once');
    assert.ok(game.vars.bumps >= 1 && game.vars.bumps <= 3, `a bump or two on the floor (a 10% bounce: a small hop): ${game.vars.bumps}`);
    assert.ok(game.vars.hard > 5, `it fell some way: ${game.vars.hard}`);
  });

  await test(`${engine}: blocks still move a body -- a jump, a speed, a push`, () => {
    const { step, all } = play(project(engine, (p) => put(p, 'Ball', 192, 100)));
    step(120);
    const b = all('Ball')[0];
    b.x = 50; b.y = 200;
    step(1);
    assert.ok(b.x < 60 && b.y < 215, `jumped: ${b.x.toFixed(1)}, ${b.y.toFixed(1)}`);
    step(120);
    b.push(0, -10);
    step(10);
    assert.ok(b.y + b.h < 520, `pushed up: ${(b.y + b.h).toFixed(1)}`);
    step(120);
    b.hspeed = 4;
    step(10);
    assert.ok(b.x > 70, `set going right: ${b.x.toFixed(1)}`);
  });

  await test(`${engine}: a dragged cup carries its balls`, () => {
    const { step, all } = play(project(engine, (p) => {
      node(p, 'Cup', { w: 120, h: 80 }, [], [['physicsBody', { kind: 'moved', shape: 'cup', wall: 8 }]]);
      put(p, 'Cup', 40, 400);
      for (let i = 0; i < 4; i++) put(p, 'Ball', 70 + i * 18, 380);
    }));
    step(90);
    const cup = all('Cup')[0];
    for (let t = 0; t < 60; t++) { cup.x += 3; step(1); }
    step(30);
    for (const b of all('Ball')) assert.ok(b.cx > cup.x && b.cx < cup.x + cup.w, `in the cup: ${b.cx.toFixed(1)} (cup ${cup.x}..${cup.x + cup.w})`);
  });

  await test(`${engine}: a destroyed ball leaves the world; a new room, a new world`, () => {
    const p = project(engine, (q) => { put(q, 'Ball', 100, 100); put(q, 'Ball', 200, 100); });
    p.rooms = [{ id: 'r1', name: 'One', scene: p.scene }, { id: 'r2', name: 'Two', scene: [] }];
    const { game, step, all } = play(p);
    step(10);
    // (the floor, two walls, two balls)
    assert.equal(game.physics.count(), 5);
    all('Ball')[0].destroy();
    step(1);
    assert.equal(game.physics.count(), 4);
    const was = game.physics;
    game.gotoRoom('Two');
    step(150);
    assert.ok(!game.physics || game.physics !== was, 'a new world');
  });
}

for (const engine of ['simple', 'advanced'] as const) {
  await test(`${engine}: the Ball Drop Playground plays clean: balls into the cup, marbles down the run into the box`, () => {
    const p = ballDrop();
    p.settings.silentSound = false;
    p.settings.physics = { engine };
    const { game, errors, step, all } = play(p);
    let most = 0, worst = 0;
    for (let t = 0; t < 60 * 12; t++) { const a = performance.now(); step(1); worst = Math.max(worst, performance.now() - a); most = Math.max(most, all('Ball').length); }
    assert.deepEqual(errors, []);
    console.log(`   ${engine}: up to ${most} balls, ${game.vars.inCup} in the cup after 12 s; the slowest frame ${worst.toFixed(1)} ms`);
    assert.ok(game.vars.inCup > 20, `balls in the cup: ${game.vars.inCup}`);
    game.gotoRoom('Marble run');
    step(60 * 25);
    assert.deepEqual(errors, []);
    assert.ok(game.vars.inBox >= 5, `marbles in the box: ${game.vars.inBox} (${all('Marble').map((m: any) => `${m.cx.toFixed(0)},${m.cy.toFixed(0)}`).join(' ')})`);
  });
}

if (process.env.DEBUG_GATE) {
  const { game, step, all } = play(project('simple', (p) => {
    node(p, 'Gate', { w: 380, h: 20 }, [], [['gate', { what: 'Ball', op: 'plus', amount: 2 }]]);
    put(p, 'Gate', 10, 300);
    for (let i = 0; i < 2; i++) put(p, 'Ball', 30 + i * 40, 100);
  }));
  for (let t = 0; t < 240; t += 10) { step(10); console.log(t, all('Ball').map((b: any) => `${b.id}:${b.x.toFixed(0)},${b.y.toFixed(0)} ${JSON.stringify(b.vars._once ?? [])}`).join(' | '), game.physics.count()); }
}
console.log(failures.join('\n'));
console.log(`${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
