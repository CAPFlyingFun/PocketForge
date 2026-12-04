// scripts/test-camera3d.mts
// ------------------------------------------------------------
// 🎥 Tests for a room's 3D cameras (src/camera3d.ts), without a browser:   npx tsx scripts/test-camera3d.mts
//   1. 📍 STATIC: a fixed angle looks where its yaw and tilt say; tracking looks at its node; riding goes with it,
//      turned as it turns.
//   2. 👁 FIRST PERSON: at its node's eyes, looking where it faces (and its yaw / tilt from there).
//   3. 🧍 THIRD PERSON: behind its node by its distance, as high as its height, looking at it -- and round as it turns.
//   4. 🔄 ORBIT: as the room's own 3D camera (scene3d.ts aim), round its node or the room's middle.
//   5. The camera a room starts on; a new camera's name and place; which need a node; easing; the yaw a pose looks from.
// (The game using them -- the start camera, 🎥 Use 3D camera, first person's own picture hidden -- and the editor's
//  🎥 Look through and 🎥 in the room are checked in a browser.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { cameraPose, easePose, needsNode, newCamera3d, poseYaw, startCamera, type Cam3DSubject } from '../src/camera3d.ts';
import type { Camera3D, Room } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`✓ ${name}`); } catch (e) { failures.push(name); console.log(`✖ ${name}\n   ${String((e as Error)?.stack ?? e).split('\n').slice(0, 4).join('\n   ')}`); }
}
const near = (a: number, b: number, why = '', eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${why}: ${a} ≈ ${b}`);
const cam = (c: Partial<Camera3D> & Pick<Camera3D, 'kind'>): Camera3D => ({ id: 'c', name: 'C', ...c });
const mid = { x: 400, y: 300 };
/** (a node at 100, 200 on the floor, 60 tall, facing `facing`) */
const subj = (facing: number, z = 0): Cam3DSubject => ({ x: 100, y: 200, z, h: 60, facing });
/** (the way a pose looks, as a unit vector in the scene's X, Y, Z) */
const way = (p: ReturnType<typeof cameraPose>) => { const d = Math.hypot(p.tx - p.px, p.ty - p.py, p.tz - p.pz); return [(p.tx - p.px) / d, (p.ty - p.py) / d, (p.tz - p.pz) / d]; };

test('📍 static, fixed: where it stands; yaw 0 looks north (into the room), 90 east; tilt looks down', () => {
  const p = cameraPose(cam({ kind: 'static', x: 50, y: 60, z: 70, yaw: 0, pitch: 0 }), null, mid);
  assert.deepEqual([p.px, p.py, p.pz], [50, 70, 60]);
  const [x, y, z] = way(p);
  near(x, 0, 'x'); near(y, 0, 'y'); near(z, -1, 'north is the scene’s -Z');
  const e = way(cameraPose(cam({ kind: 'static', x: 0, y: 0, z: 0, yaw: 90, pitch: 0 }), null, mid));
  near(e[0], 1, 'east'); near(e[2], 0, 'east');
  const d = way(cameraPose(cam({ kind: 'static', x: 0, y: 0, z: 0, yaw: 0, pitch: 30 }), null, mid));
  near(d[1], -0.5, 'tilted 30° down');
  const r = cameraPose(cam({ kind: 'static', roll: 15, fov: 200 }), null, mid);
  assert.equal(r.roll, 15); assert.equal(r.fov, 120, 'its lens held to 120');
});

test('📍 static, tracking: looks at its node’s middle (from where it stands); with no node, its own angle', () => {
  const p = cameraPose(cam({ kind: 'static', look: 'track', x: 0, y: 0, z: 300 }), subj(0, 20), mid);
  assert.deepEqual([p.px, p.py, p.pz], [0, 300, 0]);
  assert.deepEqual([p.tx, p.ty, p.tz], [100, 20 + 30, 200]);
  const lost = cameraPose(cam({ kind: 'static', look: 'track', x: 0, y: 0, z: 300, yaw: 90, pitch: 0 }), null, mid);
  near(way(lost)[0], 1, 'no node: its own yaw');
});

test('📍 static, riding: its offset from the node, turned as the node turns, and its yaw from where it faces', () => {
  const c = cam({ kind: 'static', look: 'ride', ox: 0, oy: -160, oz: 120, yaw: 0, pitch: 0 });
  const east = cameraPose(c, subj(0), mid);
  near(east.px, 100 - 160, 'behind an east-facing node is west of it'); near(east.pz, 200, 'z'); near(east.py, 120, 'up');
  near(way(east)[0], 1, 'it looks east as the node faces');
  const north = cameraPose(c, subj(90), mid);
  near(north.px, 100, 'x'); near(north.pz, 200 + 160, 'behind a north-facing node is south of it (room y + 160)');
  near(way(north)[2], -1, 'looks north');
  const right = cameraPose(cam({ kind: 'static', look: 'ride', ox: 50, oy: 0, oz: 0 }), subj(90), mid);
  near(right.px, 150, 'right of a north-facing node is east');
});

test('👁 first person: at its eyes (a share of its height), looking where it faces; its yaw and tilt from there', () => {
  const p = cameraPose(cam({ kind: 'first', eye: 0.85 }), subj(180, 10), mid);
  near(p.px, 100, 'x'); near(p.pz, 200, 'z'); near(p.py, 10 + 60 * 0.85, 'its eyes, over its feet');
  near(way(p)[0], -1, 'facing west, it looks west');
  const turned = cameraPose(cam({ kind: 'first', yaw: 90, pitch: 0 }), subj(90), mid);
  near(way(turned)[0], 1, 'facing north with yaw 90: looks east');
  const ahead = cameraPose(cam({ kind: 'first', oy: 20, oz: 5, eye: 1 }), subj(0), mid);
  near(ahead.px, 120, 'forward 20'); near(ahead.py, 65, 'up 5 over its top');
});

test('🧍 third person: behind it by its distance, as high as its height, looking at it; round as it turns', () => {
  const c = cam({ kind: 'third', distance: 200, height: 100, pitch: 0 });
  const east = cameraPose(c, subj(0), mid);
  near(east.px, 100 - 200, 'behind (west of) an east-facing node'); near(east.pz, 200, 'z'); near(east.py, 100, 'height');
  near(east.tx, 100, 'looks at it'); near(east.tz, 200, 'looks at it');
  const south = cameraPose(c, subj(-90), mid);
  near(south.px, 100, 'x'); near(south.pz, 200 - 200, 'behind a south-facing node is north of it');
  const round = cameraPose(cam({ kind: 'third', distance: 200, height: 100, yaw: 180 }), subj(0), mid);
  near(round.px, 300, 'yaw 180: in front, looking back at it');
  const none = cameraPose(c, null, mid);
  near(none.tx, mid.x, 'no node: the room’s middle');
});

test('🔄 orbit: round its node (or the room’s middle) as the room’s own 3D camera is', () => {
  const p = cameraPose(cam({ kind: 'orbit', yaw: 0, pitch: 90, distance: 500 }), null, mid);
  near(p.tx, 400, 'the room’s middle'); near(p.tz, 300, 'middle'); near(p.py, 500 * Math.sin((89 * Math.PI) / 180), 'tilt held to 89°', 0.5);
  const q = cameraPose(cam({ kind: 'orbit', yaw: 0, pitch: 40, distance: 520 }), subj(0), mid);
  near(q.px, 100, 'yaw 0: straight south of it'); assert.ok(q.pz > 200, 'south');
  near(q.ty, 30, 'looks at its middle');
});

test('the yaw a pose looks from (what a live model’s picture is turned by)', () => {
  near(poseYaw(cameraPose(cam({ kind: 'static', x: 0, y: 0, z: 0, yaw: 90, pitch: 0 }), null, mid)), 90, 'east');
  near(poseYaw(cameraPose(cam({ kind: 'static', x: 0, y: 0, z: 0, yaw: -45, pitch: 10 }), null, mid)), -45, 'north-west');
  near(poseYaw(cameraPose(cam({ kind: 'orbit', yaw: 30 }), null, mid)), 30, 'orbit');
});

test('easing: a share of the way; 1 is there', () => {
  const a = cameraPose(cam({ kind: 'static', x: 0, y: 0, z: 0 }), null, mid), b = cameraPose(cam({ kind: 'static', x: 100, y: 0, z: 0 }), null, mid);
  near(easePose(a, b, 0.25).px, 25, 'a quarter'); assert.deepEqual(easePose(a, b, 1), b);
});

test('the camera a room starts on: its start camera, or its first; none: null', () => {
  const room = { id: 'r', name: 'R', scene: [] } as unknown as Room;
  assert.equal(startCamera(room), null);
  room.cameras3d = [cam({ kind: 'static', id: 'a' } as Camera3D), cam({ kind: 'third', id: 'b' } as Camera3D)];
  assert.equal(startCamera(room)?.id, 'a');
  room.startCamera3d = 'b';
  assert.equal(startCamera(room)?.id, 'b');
  room.startCamera3d = 'gone';
  assert.equal(startCamera(room)?.id, 'a', 'a start camera since deleted: the first');
});

test('a new camera: the next free name; a static one at the room’s south edge, looking in; one on a node is on it', () => {
  const room = { id: 'r', name: 'R', scene: [], cameras3d: [cam({ kind: 'static', name: 'Camera 2' } as Camera3D)] } as unknown as Room;
  const s = newCamera3d(room, 'static', 'x1', 800, 600);
  assert.equal(s.name, 'Camera 3');
  assert.deepEqual([s.x, s.y, s.z, s.yaw, s.look], [400, 580, 160, 0, 'fixed']);
  const t = newCamera3d(room, 'third', 'x2', 800, 600, '@player');
  assert.equal(t.node, '@player'); assert.equal(t.x, undefined);
});

test('👁 🦴 first person at its HEAD BONE (GDM): its eyes 7.5 cm ahead of it and 5.1 cm above it, never at its height share', () => {
  // (a person 170 px tall: a centimetre a pixel; its head bone at 100, 160, 200 in the scene; facing north)
  const s: Cam3DSubject = { x: 100, y: 200, z: 0, h: 170, facing: 90, head: { x: 100, y: 160, z: 200 } };
  const p = cameraPose(cam({ kind: 'first' }), s, mid);
  near(p.px, 100, 'x'); near(p.py, 160 + 5.1, 'its eyes 5.1 cm over the bone'); near(p.pz, 200 - 7.5, '7.5 cm ahead (north: -Z)');
  const [x, y, z] = way(p);
  near(x, 0, 'looks north'); near(y, 0, 'level'); near(z, -1, 'looks north');
  // (looking down as far as it goes, 89°: "ahead" is down, "up" is the way it faces)
  const d = cameraPose(cam({ kind: 'first', pitch: 120 }), s, mid), r = 89 * Math.PI / 180;
  near(d.py, 160 - 7.5 * Math.sin(r) + 5.1 * Math.cos(r), 'ahead is down'); near(d.pz, 200 - 7.5 * Math.cos(r) - 5.1 * Math.sin(r), 'its up is ahead');
  // (a person twice as tall on the screen: twice the pixels a centimetre; its own offsets as set)
  const big = cameraPose(cam({ kind: 'first', eyeAhead: 10, eyeUp: 0 }), { ...s, h: 340 }, mid);
  near(big.pz, 200 - 20, '10 cm at 2 px a cm');
  // ('off': at its eyes' share of its height, as before)
  const off = cameraPose(cam({ kind: 'first', bone: 'off', eye: 0.5 }), s, mid);
  near(off.py, 85, 'half its height');
  // (no head bone found: as before)
  near(cameraPose(cam({ kind: 'first', eye: 0.5 }), { ...s, head: null }, mid).py, 85, 'no head: its height share');
});

test('which need a node: third, first, and a static one tracking or riding', () => {
  assert.equal(needsNode(cam({ kind: 'third' })), true);
  assert.equal(needsNode(cam({ kind: 'first' })), true);
  assert.equal(needsNode(cam({ kind: 'orbit' })), false);
  assert.equal(needsNode(cam({ kind: 'static' })), false);
  assert.equal(needsNode(cam({ kind: 'static', look: 'track' })), true);
  assert.equal(needsNode(cam({ kind: 'static', look: 'ride' })), true);
});

console.log(failures.length ? `\n🎥 camera3d: ${passed} passed, ${failures.length} failed` : `\n🎥 camera3d: all ${passed} tests passed`);
if (failures.length) process.exit(1);
