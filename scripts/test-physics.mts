// scripts/test-physics.mts
// ------------------------------------------------------------
// 🎱 Tests for both physics engines (src/physics: SIMPLE, our own; ADVANCED, Box2D), without a browser:
//   npx tsx scripts/test-physics.mts
//
//  1. A ball dropped on a floor lands on it and stays (SIMPLE: and sleeps); a bouncy one bounces higher first.
//  2. A ball on a ramp rolls down it; on a track along a path it follows the track.
//  3. Fifty balls poured into a cup stay inside its walls, none through its floor.
//  4. A fast ball doesn't pass through a thin wall.
//  5. A moved cup carries the balls in it as it's dragged.
//  6. Contacts begun are told once, with how fast they met.
//  7. How long 400 balls in a cup take a frame (told, and kept under a bound).
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { makeWorld, type PhysicsWorld } from '../src/physics/index.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 4).join('\n   ') ?? err}`); }
}
const ENGINES = ['simple', 'advanced'] as const;
const run = (w: PhysicsWorld, seconds: number) => { for (let t = 0; t < seconds * 60; t++) w.step(1 / 60); };
const box = (w: number, h: number) => ({ shape: 'box' as const, w, h });
const ball = (d: number) => ({ shape: 'round' as const, w: d, h: d });

for (const engine of ENGINES) {
  test(`${engine}: a ball lands on a floor and stays there`, () => {
    const w = makeWorld({ engine });
    w.add(1, box(400, 20), { kind: 'fixed', shape: 'box' }, 200, 300, 0);
    w.add(2, ball(20), { bounce: 0 }, 200, 100, 0);
    run(w, 3);
    const p = w.pose(2)!;
    assert.ok(Math.abs(p.y - 280) < 2, `on the floor's top: ${p.y}`);
    assert.ok(Math.abs(p.vy) < 5, `still: ${p.vy}`);
    if (engine === 'simple') assert.ok(p.asleep, 'asleep');
  });

  test(`${engine}: a bouncy ball bounces higher than a dull one`, () => {
    const top = (bounce: number) => {
      const w = makeWorld({ engine });
      w.add(1, box(400, 20), { kind: 'fixed', shape: 'box', bounce }, 200, 300, 0);
      w.add(2, ball(20), { bounce }, 200, 100, 0);
      let landed = false, best = Infinity;
      for (let t = 0; t < 120; t++) { w.step(1 / 60); const p = w.pose(2)!; if (p.y > 270) landed = true; if (landed && p.vy < 0) best = Math.min(best, p.y); }
      return best;
    };
    const bouncy = top(0.9), dull = top(0.1);
    assert.ok(bouncy < 200, `a bouncy one rises well back up: ${bouncy}`);
    assert.ok(bouncy < dull - 50, `bouncy ${bouncy} over dull ${dull}`);
  });

  test(`${engine}: a ball rolls down a ramp`, () => {
    const w = makeWorld({ engine });
    // (a ramp turned 20° down to the right on the screen: + turns clockwise, y down)
    w.add(1, box(400, 10), { kind: 'fixed', shape: 'box', friction: 0.5 }, 200, 200, 20 * Math.PI / 180);
    w.add(2, ball(20), { friction: 0.5 }, 100, 140, 0);
    run(w, 1.2);
    const p = w.pose(2)!;
    assert.ok(p.x > 140, `rolled right: ${p.x}`);
    assert.ok(p.va > 0.5, `spinning clockwise as it rolls right: ${p.va}`);
  });

  test(`${engine}: a ball follows a track along a path`, () => {
    const w = makeWorld({ engine });
    // (a track: down and right, then level)
    const pts = [{ x: -150, y: -60 }, { x: 0, y: 0 }, { x: 900, y: 0 }];
    w.add(1, { shape: 'path', w: 10, h: 10, points: pts }, { kind: 'fixed', shape: 'path', thick: 6 }, 200, 200, 0);
    w.add(2, ball(16), {}, 60, 120, 0);
    run(w, 2);
    const p = w.pose(2)!;
    assert.ok(p.x > 220, `went along it: ${p.x}`);
    // (its middle a radius and half the track over the track's line)
    assert.ok(Math.abs(p.y - 189) < 3, `on its level part: ${p.y}`);
  });

  test(`${engine}: fifty balls poured into a cup stay in it`, () => {
    const w = makeWorld({ engine });
    w.add(1, { shape: 'cup', w: 200, h: 120 }, { kind: 'fixed', shape: 'cup', wall: 10 }, 200, 300, 0);
    for (let i = 0; i < 50; i++) w.add(10 + i, ball(14), { bounce: 0.2 }, 150 + (i % 10) * 10, 100 - Math.floor(i / 10) * 16, 0);
    run(w, 4);
    for (let i = 0; i < 50; i++) {
      const p = w.pose(10 + i)!;
      assert.ok(p.x > 107 && p.x < 293, `ball ${i} between the walls: ${p.x.toFixed(1)}`);
      assert.ok(p.y < 353, `ball ${i} over the floor: ${p.y.toFixed(1)}`);
    }
  });

  test(`${engine}: a fast ball doesn't pass through a thin wall`, () => {
    const w = makeWorld({ engine });
    w.add(1, box(6, 300), { kind: 'fixed', shape: 'box' }, 300, 200, 0);
    w.add(2, ball(10), { gravity: 0 }, 100, 200, 0);
    w.setSpeed(2, 3000, 0);
    run(w, 0.5);
    assert.ok(w.pose(2)!.x < 297, `stopped by the wall: ${w.pose(2)!.x}`);
  });

  test(`${engine}: a moved cup carries its balls as it's dragged`, () => {
    const w = makeWorld({ engine });
    w.add(1, { shape: 'cup', w: 120, h: 80 }, { kind: 'moved', shape: 'cup', wall: 8 }, 200, 300, 0);
    for (let i = 0; i < 6; i++) w.add(10 + i, ball(16), { bounce: 0 }, 170 + i * 12, 280, 0);
    run(w, 1);
    for (let t = 0; t < 90; t++) { w.moveTo(1, 200 + t * 2, 300, 0); w.step(1 / 60); }
    run(w, 0.5);
    for (let i = 0; i < 6; i++) {
      const p = w.pose(10 + i)!;
      assert.ok(p.x > 330 && p.x < 450, `ball ${i} went with the cup: ${p.x.toFixed(1)}`);
    }
  });

  test(`${engine}: contacts begun are told once, with how fast`, () => {
    const w = makeWorld({ engine });
    w.add(1, box(400, 20), { kind: 'fixed', shape: 'box', bounce: 0 }, 200, 300, 0);
    w.add(2, ball(20), { bounce: 0 }, 200, 150, 0);
    const told: number[] = [];
    for (let t = 0; t < 120; t++) { w.step(1 / 60); for (const b of w.bumps()) told.push(b.speed); }
    assert.equal(told.length, 1, `once: ${told.join(', ')}`);
    assert.ok(told[0] > 300, `fell about 130 px: ${told[0].toFixed(0)} px/s`);
  });
}

test('simple: 400 balls in a cup, a frame', () => {
  const w = makeWorld({ engine: 'simple' });
  w.add(1, { shape: 'cup', w: 500, h: 300 }, { kind: 'fixed', shape: 'cup', wall: 12 }, 400, 500, 0);
  for (let i = 0; i < 400; i++) w.add(10 + i, ball(12), { bounce: 0.2 }, 180 + (i % 40) * 11, 300 - Math.floor(i / 40) * 13, 0);
  let worst = 0, total = 0;
  for (let t = 0; t < 240; t++) { const a = performance.now(); w.step(1 / 60); const d = performance.now() - a; total += d; worst = Math.max(worst, d); }
  console.log(`   400 balls: ${(total / 240).toFixed(2)} ms a frame on average, ${worst.toFixed(1)} ms at the most`);
  let inside = 0;
  for (let i = 0; i < 400; i++) { const p = w.pose(10 + i)!; if (p.x > 150 && p.x < 650 && p.y < 650) inside++; }
  assert.equal(inside, 400, 'all in the cup');
  assert.ok(total / 240 < 8, 'under 8 ms a frame here');
});

console.log(failures.join('\n'));
console.log(`${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
