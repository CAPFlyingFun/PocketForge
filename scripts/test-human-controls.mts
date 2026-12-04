// scripts/test-human-controls.mts
// ------------------------------------------------------------
// 🧍 Tests for the human controls (Galaxy Defenders' MOVE stick, ported), without a browser:
//   npx tsx scripts/test-human-controls.mts
//
//  1. THE FIVE RINGS (body/pace.ts, GDM's own): a push walks at once; the outer ring builds walk > jog > run > sprint in
//     about 1.8 s, the outer-middle in about 4.5 s; the middle ring holds; the inner ring eases down, never below a
//     walk; the centre stops. GDM's speeds: 1.1, 2.64, 4.18, 6.05 m/s. The top pace stops it building further.
//  2. HER BODY'S SAY (with 🩺 Body stats): a sprint holds to empty (about 41 s, GDM's), then she stands winded (bent
//     over: nothing moves her) until her breathing is back to 28 a minute, and her paces come back one by one; pregnant
//     at full term her sprint is 3.44 m/s.
//  3. BY WHERE THE PLAYER LOOKS: up the stick is ahead of the view; the right stick turns her own look with a camera on
//     her (or the room's view without one); pulled back she turns round (and loses a pace); standing with a camera on
//     her she comes round to where the player looks (at once in first person). Metres become pixels by her height.
//  4. THE BEHAVIOUR: its code compiles, walks the copy by the stick and says "starts moving" / "winded"; the block and
//     the UI text values; a camera on her looks along her look (first and third person, tipped by it).
//  5. THE STRIDE (body/strideShape.ts, GDM's): its stride and its share of a stride a foot is down by speed; a belly
//     walks shorter.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { HumanMove, type MoveSubject } from '../src/body/humanMove.ts';
import { PACES } from '../src/body/pace.ts';
import { BodyStats, type BodySubject } from '../src/body/bodyStats.ts';
import { shapeAt, type StrideShape } from '../src/body/strideShape.ts';
import { addBehaviour, behaviourEvents, setSetting } from '../src/behaviours/index.ts';
import { BLOCKS, eventToCode } from '../src/blocks.ts';
import { textValues } from '../src/textValues.ts';
import { cameraPose } from '../src/camera3d.ts';
import type { Camera3D, ObjectDef, Project } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(group: string, name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${group}: ${name}\n   ${(err as Error).message.split('\n').join('\n   ')}`); }
}
const near = (got: number, want: number, within: number, what: string) =>
  assert.ok(Math.abs(got - want) <= within, `${what}: ${got} (want ${want} ± ${within})`);

/** A stand-in person: 168 px tall at 1.68 m (a pixel a centimetre), facing north, the view up the room. */
function person(over: Partial<{ h: number; tall: number; belly: number; pregnant: boolean; ownCamera: MoveSubject['ownCamera']; viewBearing: number; limits: MoveSubject['limits'] }> = {}) {
  const s = { h: 168, tall: 1.68, belly: 0, pregnant: false, limits: null as MoveSubject['limits'], facing: 90, ownCamera: '' as MoveSubject['ownCamera'], viewBearing: 0, turned: 0, time: 0, ...over };
  const sub: MoveSubject = {
    get h() { return s.h; }, get tall() { return s.tall; }, get belly() { return s.belly; }, get pregnant() { return s.pregnant; },
    get limits() { return s.limits; }, get facing() { return s.facing; }, get ownCamera() { return s.ownCamera; },
    get viewBearing() { return s.viewBearing; }, turnRoomView: (d) => { s.turned += d; return true; }, get time() { return s.time; },
  };
  return { s, h: new HumanMove(sub) };
}
/** Hold the stick (up the screen by default) for `seconds` at `dt`; returns the last speed in m/s. */
function hold(p: ReturnType<typeof person>, push: number, seconds: number, x = 0, y = -1, dt = 1 / 60): number {
  for (let t = 0; t < seconds; t += dt) {
    p.s.time += dt;
    const w = p.h.wayOf(x * push, y * push), l = Math.hypot(w.x, w.y);
    p.h.step(dt, push, l ? w.x / l : 0, l ? w.y / l : 0);
  }
  return p.h.pace.speed;
}
/** Seconds until its pace reaches a level, holding the stick at `push`. */
function secondsTo(push: number, level: number): number {
  const p = person(); let t = 0;
  while (p.h.pace.level < level - 1e-6 && t < 30) { hold(p, push, 1 / 60); t += 1 / 60; }
  return t;
}

// ------------------------------------------------------------
// 1. The five rings
// ------------------------------------------------------------
test('1 rings', 'a push walks at once; the outer ring builds to a sprint in about 1.8 s, the outer-middle in about 4.5 s', () => {
  const p = person();
  hold(p, 1, 1 / 60);
  assert.equal(p.h.paceName, 'Walk');
  near(secondsTo(1, 4), 1.8, 0.05, 'outer ring: walk to sprint');
  near(secondsTo(0.7, 4), 4.5, 0.05, 'outer-middle: walk to sprint');
});
test('1 speeds', 'GDM\'s speeds: walk 1.1, jog 2.64, run 4.18, sprint 6.05 m/s, followed at 6 m/s a second', () => {
  assert.deepEqual(PACES.map((x) => x.speed), [1.1, 2.64, 4.18, 6.05]);
  const p = person();
  near(hold(p, 1, 4), 6.05, 1e-6, 'a sprint');
  const q = person();
  hold(q, 1, 1 / 60);
  near(q.h.pace.speed, 0.1, 0.001, 'one frame in: 6 m/s a second');
});
test('1 hold and ease', 'the middle ring holds the pace; the inner ring eases down a pace every 0.7 s, never below a walk; the centre stops', () => {
  const p = person();
  hold(p, 1, 1.2);
  const at = p.h.pace.level;
  hold(p, 0.5, 2);
  near(p.h.pace.level, at, 1e-9, 'the middle ring holds');
  hold(p, 0.3, 0.7);
  near(p.h.pace.level, at - 1, 0.03, 'inner ring: a pace down in 0.7 s');
  hold(p, 0.3, 5);
  assert.equal(p.h.pace.level, 1, 'never below a walk');
  hold(p, 0.1, 1 / 60);
  assert.equal(p.h.pace.level, 0, 'the centre stops');
  assert.equal(p.h.paceName, '');
});
test('1 top pace', 'the top pace: the stick at its edge builds to a jog and no further; lowered mid-sprint, she eases down', () => {
  const p = person();
  p.h.top = 'jog';
  assert.equal(p.h.top, 2);
  near(hold(p, 1, 5), 2.64, 1e-6, 'a jog at most');
  const q = person();
  hold(q, 1, 3);
  q.h.top = 1;
  hold(q, 1, 0.5);
  assert.ok(q.h.pace.level > 1 && q.h.pace.level < 4, `easing down: ${q.h.pace.level}`);
  hold(q, 1, 4);
  near(q.h.pace.speed, 1.1, 1e-6, 'down to a walk');
});

// ------------------------------------------------------------
// 2. Her body's say
// ------------------------------------------------------------
test('2 stamina', 'with body stats: a sprint holds to empty (about 41 s), then she\'s bent over, then her paces come back one by one', () => {
  const body = { cx: 0, cy: 0, z: 0, h: 168, male: false, belly: 0, pregnant: false, saved: null, dt: 1 / 30 } as BodySubject & { cx: number; cy: number };
  const stats = new BodyStats(body);
  const p = person();
  p.s.limits = null;
  const dt = 1 / 30;
  let t = 0, emptyAt = -1, upAt = -1, bentFor = 0, jogBack = -1;
  for (; t < 200; t += dt) {
    p.s.time += dt;
    p.s.limits = stats.stepped ? stats.reading : null;
    const v = p.h.step(dt, 1, 0, -1);
    body.cx += v.x * dt; body.cy += v.y * dt;
    stats.step(dt);
    if (emptyAt < 0 && p.h.bentOver) emptyAt = t;
    if (p.h.bentOver) { bentFor += dt; assert.equal(Math.hypot(v.x, v.y), 0, 'bent over: nothing moves her'); }
    if (emptyAt >= 0 && upAt < 0 && !p.h.bentOver) upAt = t;
    if (upAt >= 0 && jogBack < 0 && p.h.pace.level > 1.5) jogBack = t;
    if (jogBack >= 0) break;
  }
  near(emptyAt, 41, 3, 'empty at about 41 s of sprinting');
  assert.ok(bentFor >= 5 && bentFor <= 21.6, `bent over 5-20 s (and her 1.5 s straightening up): ${bentFor.toFixed(1)}`);
  assert.ok(upAt > 0 && jogBack > upAt, `she walks first, then jogs: up ${upAt.toFixed(1)}, a jog ${jogBack.toFixed(1)}`);
  assert.ok(p.h.pace.level <= 2.01, 'a jog back first (a run waits for 30% of her stamina)');
});
test('2 pregnant', 'pregnant at full term (her belly 150%), her sprint is 3.44 m/s; not pregnant, her belly doesn\'t slow her', () => {
  const p = person({ belly: 150, pregnant: true });
  near(hold(p, 1, 4), 3.44, 1e-6, 'full term');
  const q = person({ belly: 150, pregnant: false });
  near(hold(q, 1, 4), 6.05, 1e-6, 'not pregnant');
});

// ------------------------------------------------------------
// 3. By where the player looks
// ------------------------------------------------------------
test('3 view', 'up the stick is ahead of the view: up the room with the view looking north, east with it looking east', () => {
  const p = person();
  const n = p.h.wayOf(0, -1);
  near(n.x, 0, 1e-9, 'north'); near(n.y, -1, 1e-9, 'north (up the room)');
  p.s.viewBearing = 90;
  const e = p.h.wayOf(0, -1);
  near(e.x, 1, 1e-9, 'east'); near(e.y, 0, 1e-9, 'east');
  const r = p.h.wayOf(1, 0);
  near(r.x, 0, 1e-9, 'right of east is south'); near(r.y, 1, 1e-9, 'right of east is south');
});
test('3 right stick', 'the right stick turns her own look with a camera on her (about 80° a second); without one, the room\'s view', () => {
  const p = person({ ownCamera: 'third' });
  p.h.wayOf(0, 0);
  const was = p.h.look;
  for (let i = 0; i < 60; i++) p.h.turnView(1, 0, 1 / 60);
  near(p.h.look - was, 80.4, 0.5, 'a second at a full push');
  for (let i = 0; i < 600; i++) p.h.turnView(0, 1, 1 / 60);
  assert.equal(p.h.lookPitch, 75, 'her neck\'s reach down');
  const q = person();
  for (let i = 0; i < 30; i++) q.h.turnView(0.5, 0, 1 / 60);
  near(q.s.turned, 10.05, 0.1, 'the room\'s view turned (a light push, slowly)');
});
test('3 drag', 'a drag across the screen turns the view as GDM\'s does: 0.15° a pixel, right looks right, up looks up; two people keep their own', () => {
  const mary = person({ ownCamera: 'third' }), john = person({ ownCamera: 'third' });
  mary.h.wayOf(0, 0); john.h.wayOf(0, 0);
  mary.h.turnByDrag(300, -60);
  near(mary.h.look, 46.4, 0.1, '300 px right');
  near(mary.h.lookPitch, -9.3, 0.05, '60 px up: looking up');
  near(john.h.look, 0, 1e-9, 'his own look, untouched');
  const room = person();
  room.h.turnByDrag(-100, 0);
  near(room.s.turned, -15.47, 0.05, 'no camera of its own: the room\'s view turns');
});
test('3 tank and turret', 'pulled back she turns round toward the camera and loses a pace; standing she comes round to where the player looks (a quarter turn in 1.3 s)', () => {
  const p = person({ ownCamera: 'third' });
  hold(p, 1, 3);
  assert.equal(p.h.paceName, 'Sprint');
  near(p.h.facing, 90, 0.5, 'running north');
  hold(p, 1, 1 / 60, 0, 1);
  assert.ok(p.h.pace.level <= 3.05, `turned round: a pace lost (${p.h.pace.level})`);
  hold(p, 1, 1, 0, 1);
  near(p.h.facing, -90, 1, 'facing south, toward the camera');
  hold(p, 0, 0.7);
  hold(p, 0, 1.3);
  near(p.h.facing, 0, 3, 'standing: a quarter turn back toward where the player looks in 1.3 s');
  hold(p, 0, 1.4);
  near(p.h.facing, 90, 1e-6, 'and round to it');
  const f = person({ ownCamera: 'first' });
  f.h.wayOf(0, 0);
  f.h.turnView(1, 0, 0.5);
  hold(f, 0, 1 / 60);
  near(f.h.facing, 90 - f.h.look, 1e-9, 'first person: at once');
});
test('3 pixels', 'metres become pixels by her height: a 168 px woman and a 178 px man both sprint 605 px a second... at 1 px a cm', () => {
  const w = person();
  hold(w, 1, 4);
  near(w.h.speedPx, 605, 0.5, 'her');
  const m = person({ h: 178, tall: 1.78 });
  hold(m, 1, 4);
  near(m.h.speedPx, 605, 0.5, 'him');
  const big = person({ h: 336 });
  hold(big, 1, 4);
  near(big.h.speedPx, 1210, 1, 'drawn twice as tall: twice the pixels');
  assert.equal(w.h.speed, 13.5, 'in mph');
});

// ------------------------------------------------------------
// 4. The behaviour, the block, UI text, the cameras
// ------------------------------------------------------------
const node = (name: string): ObjectDef => ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🧍', color: '#fff', w: 40, h: 168 }, events: [] } as ObjectDef);
const run1 = (codeText: string, self: unknown, game: unknown) => new Function('self', 'game', 'other', 'place_meeting', codeText)(self, game, null, () => false);
test('4 behaviour', 'its code walks the copy by the stick (up the screen in 2D), says "starts moving", and faces the way it goes', () => {
  const obj = node('Player');
  const use = addBehaviour(obj, 'humanControls')!;
  setSetting(use, 'top', 'run');
  const evs = behaviourEvents(obj);
  const p = person();
  const sent: string[] = [];
  const self = { human: p.h, vars: {}, x: 500, y: 4500, w: 40, h: 168, hspeed: 0, vspeed: 0, angle: 90, flipX: false, artFacing: 0, isModel: false, obj: { sprite: { shape: 'emoji' } } };
  const game = { dt: 1 / 60, time: 0, is3d: false, roomTiles: null, width: 5000, height: 5000, stick: (w: string) => (w === 'left' ? { x: 0, y: -1 } : { x: 0, y: 0 }), send: (m: string) => sent.push(m), solidAt: () => false };
  run1(eventToCode(evs.find((e) => e.type === 'create')!), self, game);
  assert.equal(p.h.top, 3, 'its top pace: a run');
  const step = eventToCode(evs.find((e) => e.type === 'step')!);
  for (let i = 0; i < 180; i++) { p.s.time += 1 / 60; game.time += 1 / 60; run1(step, self, game); self.x += self.hspeed; self.y += self.vspeed; }
  near(self.vspeed, -4.18 * 100 / 60, 0.01, 'a run up the screen, px a frame');
  near(self.hspeed, 0, 1e-9, 'straight up');
  assert.ok(sent.includes('starts moving'));
  game.stick = () => ({ x: 1, y: 0 });
  for (let i = 0; i < 10; i++) { p.s.time += 1 / 60; run1(step, self, game); }
  assert.equal(self.flipX, false, 'an emoji facing right, pushed right: not mirrored');
  game.stick = () => ({ x: -1, y: 0 });
  for (let i = 0; i < 10; i++) { p.s.time += 1 / 60; run1(step, self, game); }
  assert.equal(self.flipX, true, 'pushed left: mirrored');
});
test('4 block and text', 'the 🏃 top pace block writes its code; a node with Human controls offers {Player.human.paceName}', () => {
  const codeOf = (id: string, args: Record<string, string>) => BLOCKS.find((d) => d.id === id)!.toCode(args);
  assert.equal(codeOf('humanTopPace', { pace: 'jog' }), 'self.human.top = "jog";');
  const p = node('Player'); addBehaviour(p, 'humanControls');
  const project = { objects: [p, node('Rock')], rooms: [], vars: [] } as unknown as Project;
  const all = textValues(project).map((v) => v.insert);
  assert.ok(all.includes('Player.human.paceName') && all.includes('Player.human.speed'));
  assert.ok(!all.includes('Rock.human.paceName'));
});
test('4 cameras', 'a first- or third-person camera looks along her look, tipped by it', () => {
  const cam = (c: Partial<Camera3D> & Pick<Camera3D, 'kind'>): Camera3D => ({ id: 'c', name: 'C', ...c });
  const mid = { x: 0, y: 0 };
  const first = cameraPose(cam({ kind: 'first', bone: 'off' }), { x: 0, y: 0, z: 0, h: 170, facing: 0, lookPitch: 30 }, mid);
  const d = Math.hypot(first.tx - first.px, first.ty - first.py, first.tz - first.pz);
  near((first.tx - first.px) / d, Math.cos(30 * Math.PI / 180), 1e-6, 'looking east');
  near((first.ty - first.py) / d, -0.5, 1e-6, 'tipped 30° down');
  const third = cameraPose(cam({ kind: 'third' }), { x: 0, y: 0, z: 0, h: 170, facing: 0 }, mid);
  assert.ok(third.px < 0, 'behind her, to the west, as she looks east');
});

// ------------------------------------------------------------
// 5. The stride
// ------------------------------------------------------------
test('5 stride', 'GDM\'s stride by speed: 1.18 m walking with each foot down 56%, 3.1 m sprinting with 23.5%; a belly at full term 18% shorter', () => {
  const at = (v: number, carry = 0) => shapeAt(v, carry, {} as StrideShape);
  near(at(1.1).stride, 1.18, 1e-9, 'walk'); near(at(1.1).share, 0.56, 1e-9, 'walk');
  near(at(6.05).stride, 3.1, 1e-9, 'sprint'); near(at(6.05).share, 0.235, 1e-9, 'sprint');
  near(at(1.1, 1).stride, 1.18 * 0.82, 1e-9, 'full term');
  assert.ok(at(4.18).elbowFront > at(1.1).elbowFront, 'a runner\'s elbows bent more than a walker\'s');
});

console.log(`\n🧍 human controls: ${passed} passed, ${failures.length} failed`);
if (failures.length) { console.log(failures.join('\n')); process.exit(1); }
