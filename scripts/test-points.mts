// scripts/test-points.mts
// ------------------------------------------------------------
// 📍 Tests for points.ts and pointBlocks.ts, without a browser:   npx tsx scripts/test-points.mts
//   - pointAt: turned, mirrored, grown, round a pivot, on sprite-sheet frames, sheets of directions, live models --
//     against numbers worked out by hand, and against where drawSprite (turned by turnArt) really draws the spot
//   - a sprite with no pivot turns exactly as before (the same canvas numbers, to the last bit)
//   - riding over several frames on fake copies: follows, turns with it or not, follows until aimed and turns back,
//     grows with it, mirrors with it, riders on riders, let go or destroyed with it, left behind in another room
//   - the drawing order, and joints (a rope, a pin swinging under gravity, a spring settling, a towed trailer)
//   - every block's code compiles inside the game's own wrapper and calls what it should
// ------------------------------------------------------------
import {
  MAX_POINTS, artPose, drawOrder, drawnAt, frameKey, findPoint, frontOf, isPivotName, joinOn, leadsTo, localAt,
  pivotOf, placeFor, pointAt, rideOn, stepJoint, turnArt, updateAttachments, yawTurn,
  type AttachAt, type Joint, type PointFields, type Rider,
} from '../src/points.ts';
import { POINT_BLOCKS, POINT_BLOCK_HELP, POINT_OWNER } from '../src/pointBlocks.ts';
import type { Sprite } from '../src/types.ts';

// ---------- a tiny test kit ----------
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) passed++;
  else { failed++; console.log(`✗ ${name}${detail ? `  (${detail})` : ''}`); }
};
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;
const nearAngle = (a: number, b: number, eps = 1e-6) => Math.abs(((((a - b) % 360) + 540) % 360) - 180) <= eps;
const at = (name: string, p: { x: number; y: number }, x: number, y: number, eps = 1e-6) =>
  check(name, near(p.x, x, eps) && near(p.y, y, eps), `got ${p.x.toFixed(4)}, ${p.y.toFixed(4)}; want ${x}, ${y}`);

// ---------- fake copies: what a GameInstance has (plain fields: setting angle doesn't set angleUsed by itself) ----------
type Fake = Rider & { name: string };
function make(name: string, sprite: Partial<Sprite> & PointFields, place: Partial<Fake> = {}): Fake {
  const s = { shape: 'rect', color: '#fff', w: 40, h: 20, ...sprite } as Sprite;
  const f: Fake = {
    name, x: 0, y: 0, w: s.w, h: s.h, angle: 0, angleUsed: false, flipX: false, flipY: false, facing: undefined,
    anim: '', imageIndex: 0, modelDir: 0, obj: { sprite: s },
    alive: true, hspeed: 0, vspeed: 0, xprevious: 0, yprevious: 0, layer: 0,
    attachedTo: null, attachAt: null, attachMode: 'own', attachLock: false, attachBack: 1.5, attachAimed: -Infinity,
    attachSet: null, attachDies: true, joint: null,
    destroy() { this.alive = false; },
    ...place,
  };
  f.xprevious = f.x; f.yprevious = f.y;
  return f;
}
const turned = (n: Fake, a: number) => { n.angle = a; n.angleUsed = true; };

// ============================================================
// The data
// ============================================================
check('MAX_POINTS starts at 8', MAX_POINTS === 8);
check('pivot names', isPivotName('') && isPivotName(' Pivot ') && isPivotName('origin') && isPivotName(undefined) && !isPivotName('Muzzle'));
check('no pivot: the middle', JSON.stringify(pivotOf({ shape: 'rect', color: '', w: 1, h: 1 })) === '{"x":0.5,"y":0.5}');
check('a pivot', JSON.stringify(pivotOf({ shape: 'rect', color: '', w: 1, h: 1, pivot: { x: 0.2, y: 1 } } as Sprite)) === '{"x":0.2,"y":1}');
check('a broken pivot falls back to the middle', pivotOf({ shape: 'rect', color: '', w: 1, h: 1, pivot: { x: NaN, y: 'a' } } as any).x === 0.5);
{
  const s = { shape: 'rect', color: '', w: 1, h: 1, points: [{ name: 'Muzzle', x: 1, y: 0.5 }, { name: 'muzzle', x: 0, y: 0 }] } as Sprite;
  check('a point by its exact name first', findPoint(s, 'muzzle')?.x === 0);
  check('a point by name in any case', findPoint(s, 'MUZZLE')?.name === 'Muzzle');
  check('no such point', findPoint(s, 'Hand') === null);
}
check('frame keys', frameKey('walk', 3) === 'walk:3' && frameKey('walk', 3, 2) === 'walk:3:2' && frameKey('walk', 3, -1) === 'walk:3');

// ============================================================
// pointAt: flat art (a picture, an emoji, a box)
// ============================================================
{
  const gun = () => make('Gun', { w: 40, h: 20, points: [{ name: 'Muzzle', x: 1, y: 0.5 }, { name: 'Top', x: 0.5, y: 0 }] }, { x: 100, y: 50 });
  let g = gun();
  at('unturned: the muzzle at the right edge', pointAt(g, 'Muzzle'), 140, 60);
  at('unturned: the pivot is the middle', pointAt(g, ''), 120, 60);
  check('unturned: it points right', nearAngle(pointAt(g, 'Muzzle').angle, 0));
  check('a name it hasn\'t: found false, its pivot', !pointAt(g, 'Nope').found && pointAt(g, 'Nope').x === 120);
  turned(g, 90);
  at('turned 90 (up): the muzzle above the middle', pointAt(g, 'Muzzle'), 120, 40);
  check('turned 90: it points up', nearAngle(pointAt(g, 'Muzzle').angle, 90));
  turned(g, 180);
  at('turned 180: the muzzle at the left', pointAt(g, 'Muzzle'), 100, 60);
  turned(g, 45);
  at('turned 45', pointAt(g, 'Muzzle'), 120 + 20 * Math.SQRT1_2, 60 - 20 * Math.SQRT1_2);
  // a pivot that isn't the middle
  g = make('Gun', { w: 40, h: 20, pivot: { x: 0.25, y: 0.5 }, points: [{ name: 'Muzzle', x: 1, y: 0.5 }] }, { x: 100, y: 50 });
  at('pivot at a quarter: the pivot', pointAt(g, 'pivot'), 110, 60);
  turned(g, 90);
  at('pivot at a quarter, turned 90: the pivot stays put', pointAt(g, ''), 110, 60);
  at('pivot at a quarter, turned 90: the muzzle 30 above it', pointAt(g, 'Muzzle'), 110, 30);
  check('x / y keep their meaning (the box\'s top left, unturned)', g.x === 100 && g.y === 50);
  // art that faces left (🚜 faces 180): turned by angle - facing
  g = make('Tractor', { shape: 'emoji', emoji: '🚜', w: 40, h: 20, facing: 180, points: [{ name: 'Front', x: 0, y: 0.5 }] }, { x: 100, y: 50 });
  at('art facing left, angle unused: its front is its left edge', pointAt(g, 'Front'), 100, 60);
  check('art facing left: it points left', nearAngle(pointAt(g, 'Front').angle, 180));
  turned(g, 0);
  at('art facing left turned to 0: its front at the right', pointAt(g, 'Front'), 140, 60);
  check('…and it points right', nearAngle(pointAt(g, 'Front').angle, 0));
  g.facing = 90; // (this copy's own "art faces" wins)
  turned(g, 90);
  at('a copy\'s own facing', pointAt(g, 'Front'), 100, 60);
  // mirrors
  g = gun(); g.flipX = true;
  at('mirrored left-right: the muzzle at the left', pointAt(g, 'Muzzle'), 100, 60);
  check('mirrored left-right: it points left', nearAngle(pointAt(g, 'Muzzle').angle, 180));
  g.flipX = false; g.flipY = true;
  at('mirrored upside down: the top at the bottom', pointAt(g, 'Top'), 120, 70);
  check('mirrored upside down: still points right', nearAngle(pointAt(g, 'Top').angle, 0));
  g = make('Gun', { w: 40, h: 20, pivot: { x: 0.25, y: 0.5 }, points: [{ name: 'Muzzle', x: 1, y: 0.5 }] }, { x: 100, y: 50, flipX: true });
  at('mirrored round its pivot (not its middle)', pointAt(g, 'Muzzle'), 80, 60);
  // grown
  g = gun(); g.w = 80; g.h = 40;
  at('grown to twice its size: points are shares of its box', pointAt(g, 'Muzzle'), 180, 70);
  // a point past its box
  g = make('Gun', { w: 40, h: 20, points: [{ name: 'Far', x: 1.5, y: -0.5 }] }, { x: 0, y: 0 });
  at('a point outside its box', pointAt(g, 'Far'), 60, -10);
  // placeFor: a new copy's pivot on a spot
  const pf = placeFor({ shape: 'rect', color: '', w: 10, h: 10, pivot: { x: 0, y: 0.5 } } as Sprite, 10, 10, { x: 50, y: 50 });
  check('placeFor: its pivot lands on the spot', pf.x === 50 && pf.y === 45);
}

// ============================================================
// pointAt agrees with where drawSprite draws (turned by turnArt), and old games turn exactly as before
// ============================================================
class Mat {
  a = 1; b = 0; c = 0; d = 1; e = 0; f = 0;
  translate(x: number, y: number) { this.e += this.a * x + this.c * y; this.f += this.b * x + this.d * y; }
  rotate(t: number) {
    const cs = Math.cos(t), sn = Math.sin(t);
    const a = this.a * cs + this.c * sn, b = this.b * cs + this.d * sn, c = -this.a * sn + this.c * cs, d = -this.b * sn + this.d * cs;
    this.a = a; this.b = b; this.c = c; this.d = d;
  }
  scale(x: number, y: number) { this.a *= x; this.b *= x; this.c *= y; this.d *= y; }
  apply(x: number, y: number) { return { x: this.a * x + this.c * y + this.e, y: this.b * x + this.d * y + this.f }; }
  same(o: Mat) { return this.a === o.a && this.b === o.b && this.c === o.c && this.d === o.d && this.e === o.e && this.f === o.f; }
}
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
{
  let worst = 0, oldSame = true;
  for (let t = 0; t < 400; t++) {
    const w = 8 + rnd() * 90, h = 8 + rnd() * 90, x = rnd() * 500 - 100, y = rnd() * 500 - 100;
    const facing = [0, 45, 90, 135, 180, 270][Math.floor(rnd() * 6)];
    const pivot = rnd() < 0.2 ? undefined : { x: rnd() * 1.4 - 0.2, y: rnd() * 1.4 - 0.2 };
    const px = rnd() * 1.6 - 0.3, py = rnd() * 1.6 - 0.3;
    const n = make('N', { w, h, facing, pivot, points: [{ name: 'P', x: px, y: py }] }, { x, y, w, h, flipX: rnd() < 0.4, flipY: rnd() < 0.3 });
    if (rnd() < 0.85) turned(n, rnd() * 720 - 360);
    // where the game draws it: drawSprite turned by (angle - facing), mirrored, round the pivot (turnArt)
    const rot = n.angleUsed ? n.angle - facing : 0;
    const m = new Mat();
    if (rot % 360 || n.flipX || n.flipY) turnArt(m, n.obj.sprite, x, y, w, h, rot, n.flipX, n.flipY);
    const drawn = m.apply(x + px * w, y + py * h);
    const got = pointAt(n, 'P');
    worst = Math.max(worst, Math.hypot(drawn.x - got.x, drawn.y - got.y));
    // its front: the art's own front drawn the same way
    const f = (facing * Math.PI) / 180, o = m.apply(0, 0), u = m.apply(Math.cos(f), -Math.sin(f));
    const front = (Math.atan2(-(u.y - o.y), u.x - o.x) * 180) / Math.PI;
    check(`front as drawn (${t})`, nearAngle(got.angle, front, 1e-6), `${got.angle} vs ${front}`);
    // localAt is the way back
    const back = localAt(n, got.x, got.y);
    check(`localAt is pointAt the other way round (${t})`, near(back.x, px * w, 1e-6) && near(back.y, py * h, 1e-6));
    // with no pivot: exactly the old drawSprite numbers (round x + w / 2, y + h / 2)
    if (!pivot) {
      const was = new Mat(), now = new Mat();
      was.translate(x + w / 2, y + h / 2); was.rotate((-rot * Math.PI) / 180); was.scale(n.flipX ? -1 : 1, n.flipY ? -1 : 1); was.translate(-(x + w / 2), -(y + h / 2));
      turnArt(now, n.obj.sprite, x, y, w, h, rot, n.flipX, n.flipY);
      if (!was.same(now)) oldSame = false;
    }
  }
  check('pointAt is where drawSprite draws the spot (400 tries)', worst < 1e-6, `worst ${worst}`);
  check('no pivot: turned to the very same numbers as before pivots', oldSame);
}

// ============================================================
// The collision mask turns round the same pivot (the change INTEGRATION.md gives collision.ts, its sums copied here)
// ============================================================
{
  let worst = 0;
  for (let t = 0; t < 200; t++) {
    const w = 10 + rnd() * 60, h = 10 + rnd() * 60;
    const n = make('N', { w, h, pivot: { x: rnd(), y: rnd() }, points: [{ name: 'P', x: rnd(), y: rnd() }] }, { x: rnd() * 300, y: rnd() * 300, w, h, flipX: rnd() < 0.5, flipY: rnd() < 0.5 });
    turned(n, rnd() * 360);
    const p = pointAt(n, 'P');
    // collision.ts toLocal with the pivot (as INTEGRATION.md has it)
    const angle = n.angle - 0, flipX = n.flipX, flipY = n.flipY;
    const pv = pivotOf(n.obj.sprite), cx = n.x + pv.x * n.w, cy = n.y + pv.y * n.h;
    let dx = p.x - cx, dy = p.y - cy;
    if (angle % 360) { const a = (angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); const rx = dx * c - dy * s, ry = dx * s + dy * c; dx = rx; dy = ry; }
    if (flipX) dx = -dx;
    if (flipY) dy = -dy;
    const local = { x: dx + pv.x * n.w, y: dy + pv.y * n.h };
    const want = n.obj.sprite as Sprite & PointFields;
    worst = Math.max(worst, Math.hypot(local.x - want.points![0].x * w, local.y - want.points![0].y * h));
  }
  check('the mask\'s toLocal (round the pivot) finds the spot under the art', worst < 1e-6, `worst ${worst}`);
}

// ============================================================
// pointAt: sprite sheets, sheets of directions, live 3D models
// ============================================================
{
  const sheet = { frameW: 32, frameH: 32, cols: 4, rows: 2, directions: 1, fps: 10, anims: [{ name: 'walk', frames: 4, row: 0 }, { name: 'shoot', frames: 2, row: 1 }] };
  const n = make('Hero', { shape: 'sheet', w: 40, h: 40, sheet, points: [{ name: 'Hand', x: 1, y: 0.5, frames: { 'walk:2': { x: 0.75, y: 0.25 } } }] }, { x: 0, y: 0, anim: 'walk', imageIndex: 1.5 });
  at('a sheet: frame 1 uses its one place', pointAt(n, 'Hand'), 40, 20);
  n.imageIndex = 2.9;
  at('a sheet: frame 2 has a place of its own', pointAt(n, 'Hand'), 30, 10);
  n.anim = 'shoot'; n.imageIndex = 0;
  at('another animation: its one place', pointAt(n, 'Hand'), 40, 20);
  n.anim = 'walk'; n.imageIndex = 2; turned(n, 90);
  at('a sheet of one direction turns (its art faces right)', pointAt(n, 'Hand'), 10, 10);
  check('…and points up', nearAngle(pointAt(n, 'Hand').angle, 90));
}
{
  // a sheet of 4 directions seen from straight above: the angle picks a row; points turn round its middle
  const sheet = { frameW: 32, frameH: 32, cols: 2, rows: 4, directions: 4, fps: 10, anims: [{ name: 'go', frames: 2, row: 0 }], source: { settings: { elevation: 90 } } };
  const n = make('Tank', { shape: 'sheet', w: 40, h: 40, sheet, points: [{ name: 'Gun', x: 1, y: 0.5, frames: { 'go:0:1': { x: 0.5, y: 0.1 } } }] }, { x: 0, y: 0, anim: 'go' });
  check('directions: angle 0 is row 0', artPose(n).dirIndex === 0 && artPose(n).kind === 'yaw');
  at('directions, from above, facing right', pointAt(n, 'Gun'), 40, 20);
  turned(n, 80); // (the nearest of 4 directions: 90)
  check('directions: 80° shows direction 1 (90°)', artPose(n).dirIndex === 1);
  at('directions: frame 0 facing up has its own place', pointAt(n, 'Gun'), 20, 4);
  n.imageIndex = 1;
  at('directions: frame 1 facing up, turned from facing right', pointAt(n, 'Gun'), 20, 0);
  check('directions: it points up', nearAngle(pointAt(n, 'Gun').angle, 90));
  turned(n, 180);
  at('directions, from above, facing left', pointAt(n, 'Gun'), 0, 20);
  // side-on: facing left mirrors across; facing away, a spot ahead of it is hidden behind its middle
  (n.obj.sprite.sheet as any).source.settings.elevation = 0;
  at('directions, side-on, facing left', pointAt(n, 'Gun'), 0, 20);
  turned(n, 270);
  at('directions, side-on, facing the camera: ahead is its middle', pointAt(n, 'Gun'), 20, 20);
  n.flipX = true; turned(n, 0);
  n.obj.sprite = { ...n.obj.sprite, pivot: { x: 0.25, y: 0.5 } } as Sprite;
  at('directions mirrored round the pivot', pointAt(n, 'Gun'), -20, 20);
  check('directions mirrored: it points left', nearAngle(pointAt(n, 'Gun').angle, 180));
}
{
  const model = { name: 'm', elevation: 90, yaw: 0, zoom: 1, light: 1, detail: 'auto' as const, anims: [] };
  const n = make('Bug', { shape: 'model', w: 40, h: 40, model, points: [{ name: 'Jaw', x: 1, y: 0.5 }] }, { x: 0, y: 0 });
  at('a live model facing right', pointAt(n, 'Jaw'), 40, 20);
  n.modelDir = 90;
  at('a live model goes the way it moved (from above: up)', pointAt(n, 'Jaw'), 20, 0);
  turned(n, 180);
  at('its angle wins', pointAt(n, 'Jaw'), 0, 20);
  model.elevation = 0;
  turned(n, 90);
  at('side-on, facing away: the jaw is behind its middle', pointAt(n, 'Jaw'), 20, 20);
  model.elevation = 30;
  const o = yawTurn(20, 0, 90, 30);
  check('¾ view, facing away: ahead is up the screen', near(o.x, 0) && near(o.y, -10));
  check('yawTurn from above is a flat turn', near(yawTurn(3, 4, 30, 90).x, 3 * Math.cos(Math.PI / 6) + 4 * Math.sin(Math.PI / 6)) && near(yawTurn(3, 4, 30, 90).y, -3 * 0.5 + 4 * Math.cos(Math.PI / 6)));
  const head = yawTurn(0, -20, 180, 30);
  check('¾ view: a point over its middle (a head) keeps its height as it turns round', near(head.x, 0) && near(head.y, -20));
  const high = yawTurn(0, -20, 90, 60);
  check('a high camera: part height, part side', high.x < 0 && high.y < 0 && high.y > -20);
  check('a model\'s box never mirrors', artPose(make('M', { shape: 'model', model }, { flipX: true, angleUsed: true })).fx === 1);
}

// ============================================================
// 🔗 Riding, over several frames
// ============================================================
const hullOf = (place: Partial<Fake> = {}) => make('Hull', { w: 60, h: 40, points: [{ name: 'Turret', x: 0.4, y: 0.5 }, { name: 'Back', x: 0, y: 0.5 }] }, { x: 100, y: 100, layer: 2, ...place });
const turretOf = (place: Partial<Fake> = {}) => make('Turret', { w: 30, h: 12, pivot: { x: 0.2, y: 0.5 }, points: [{ name: 'Muzzle', x: 1, y: 0.5 }] }, { x: 0, y: 0, ...place });
let clock = 0;
const frame = (list: Fake[], move?: () => void, dt = 1 / 60) => {
  clock += dt;
  for (const i of list) { i.xprevious = i.x; i.yprevious = i.y; }
  move?.();
  updateAttachments(list, clock, dt);
};
{
  const hull = hullOf(), turret = turretOf();
  check('rides on it', rideOn(turret, hull, { point: 'Turret', turn: false }, clock));
  at('its pivot sits on the Turret point at once', pointAt(turret, ''), 124, 120);
  check('…and its box is placed round its pivot', near(turret.x, 124 - 6) && near(turret.y, 114));
  // the hull drives and turns: the turret stays on its point and keeps its own aim
  turned(turret, 30);
  const list = [hull, turret];
  for (let f = 0; f < 5; f++) frame(list, () => { hull.x += 3; turned(hull, 90); });
  const want = pointAt(hull, 'Turret');
  at('the hull drove and turned: the turret is on its point', pointAt(turret, ''), want.x, want.y);
  // (the Turret point is 6 px behind the hull's middle; turned 90 that's 6 px under it)
  at('…which turned round the hull\'s middle', want, 115 + 30, 100 + 20 + 6);
  check('turn: false keeps its own aim', turret.angle === 30);
  // the muzzle, where a shell starts
  const m = pointAt(turret, 'Muzzle'), r = (30 * Math.PI) / 180;
  at('its muzzle: 24 px out along its own aim', m, want.x + 24 * Math.cos(r), want.y - 24 * Math.sin(r));
  check('no speed of its own while it rides', turret.hspeed === 0 && turret.vspeed === 0);
  check('rides: no rings (the hull can\'t ride on its own turret)', !rideOn(hull, turret) && leadsTo(turret, hull));
  check('rides: not on itself', !rideOn(turret, turret));
}
{
  // turning with it: a hat keeps its turn against the hull
  const hull = hullOf(), hat = turretOf();
  turned(hat, 20);
  rideOn(hat, hull, { point: 'Turret' }, clock);
  check('the default is turning with it', hat.attachMode === 'with');
  frame([hull, hat], () => turned(hull, 50));
  check('turns with it: 50 + its own 20', nearAngle(hat.angle, 70));
  frame([hull, hat], () => turned(hull, 200));
  check('…and again', nearAngle(hat.angle, 220));
  rideOn(hat, hull, { point: 'Turret', angle: -90 }, clock);
  frame([hull, hat]);
  check('an angle given: its own turn against it', nearAngle(hat.angle, 110));
  // ridden again every frame (a block in "Every frame") while the hull turns: no drift
  const h2 = hullOf(), t2 = turretOf();
  turned(t2, 10); rideOn(t2, h2, { point: 'Turret' }, clock);
  for (let f = 0; f < 30; f++) frame([h2, t2], () => { turned(h2, h2.angle + 7); rideOn(t2, h2, { point: 'Turret' }, clock); });
  check('ridden again every frame: its turn against it is kept', nearAngle(t2.angle - h2.angle, 10, 1e-9), `${t2.angle - h2.angle}`);
}
{
  // following: with the hull until aimed, back to it after `back` seconds at 18 a frame
  const hull = hullOf(), turret = turretOf();
  turned(hull, 0);
  rideOn(turret, hull, { point: 'Turret', turn: 'follow', back: 0.5 }, clock);
  const list = [hull, turret];
  frame(list);
  check('following: lined up with the hull', nearAngle(turret.angle, 0));
  frame(list, () => turned(turret, 90)); // (something aims it)
  check('following: aimed, it keeps that aim', nearAngle(turret.angle, 90));
  for (let f = 0; f < 20; f++) frame(list); // a third of a second
  check('following: still aimed before 0.5 s', nearAngle(turret.angle, 90));
  for (let f = 0; f < 11; f++) frame(list); // past 0.5 s: turning back, 18 a frame
  check('following: turning back at 18° a frame', turret.angle < 90 && turret.angle >= 0, `${turret.angle}`);
  for (let f = 0; f < 10; f++) frame(list);
  check('following: back with the hull', nearAngle(turret.angle, 0));
  frame(list, () => turned(hull, 40));
  check('following: then follows its turns', nearAngle(turret.angle, 18));
}
{
  // locked: with it whatever aims it
  const hull = hullOf(), turret = turretOf();
  rideOn(turret, hull, { point: 'Turret', turn: false }, clock);
  turret.attachLock = true;
  frame([hull, turret], () => { turned(hull, 120); turned(turret, 5); });
  check('🔐 locked: turns with it', nearAngle(turret.angle, 120));
}
{
  // growing with it, round its own pivot; the step ahead grows too
  const hull = hullOf(), turret = turretOf();
  rideOn(turret, hull, { point: 'Turret', turn: false, ahead: 10 }, clock);
  at('a step ahead of the point', pointAt(turret, ''), 134, 120);
  frame([hull, turret], () => { hull.w = 120; hull.h = 80; });
  check('grows with it', near(turret.w, 60) && near(turret.h, 24));
  at('…still on its point, the step grown', pointAt(turret, ''), 100 + 48 + 20, 140);
  const t2 = turretOf();
  rideOn(t2, hull, { point: 'Turret', scale: false }, clock);
  frame([hull, t2], () => { hull.w = 60; });
  check('scale: false keeps its own size', t2.w === 30);
  t2.w = 50; // (its own change)
  frame([hull, t2]);
  check('its own size changes stay its own', t2.w === 50);
}
{
  // mirrored with it: a sword in a hero's hand, the hero turns round
  const hero = make('Hero', { w: 40, h: 60, points: [{ name: 'Hand', x: 0.9, y: 0.5 }] }, { x: 0, y: 0 });
  const sword = make('Sword', { w: 30, h: 6, pivot: { x: 0, y: 0.5 }, points: [{ name: 'Tip', x: 1, y: 0.5 }] });
  turned(sword, 45);
  rideOn(sword, hero, { point: 'Hand' }, clock);
  at('the sword in the hand', pointAt(sword, ''), 36, 30);
  frame([hero, sword], () => { hero.flipX = true; });
  at('the hero turned round: the hand is mirrored', pointAt(sword, ''), 4, 30);
  check('…the sword mirrored with it', sword.flipX === true);
  const tip = pointAt(sword, 'Tip');
  at('…its tip up and to the left, not upside down', tip, 4 - 30 * Math.SQRT1_2, 30 - 30 * Math.SQRT1_2);
  check('…pointing up-left', nearAngle(tip.angle, 135));
  frame([hero, sword], () => { hero.flipX = false; });
  check('back again', sword.flipX === false && nearAngle(pointAt(sword, 'Tip').angle, 45));
}
{
  // riders on riders: placed after what they ride on, whatever the list's order
  const hull = hullOf(), turret = turretOf(), flag = make('Flag', { w: 8, h: 8 });
  rideOn(turret, hull, { point: 'Turret', turn: false }, clock);
  rideOn(flag, turret, { point: 'Muzzle', turn: false }, clock);
  frame([flag, turret, hull], () => { hull.x += 50; hull.y += 20; turned(hull, 90); turned(turret, 180); });
  at('a rider on a rider is where it is this frame', pointAt(flag, ''), pointAt(turret, 'Muzzle').x, pointAt(turret, 'Muzzle').y);
  // destroyed with it, or let go
  hull.destroy();
  const keep = turretOf(), h2 = hullOf();
  rideOn(keep, h2, { point: 'Turret', dies: false, turn: false }, clock);
  turned(keep, 33);
  frame([flag, turret, hull]);
  check('destroyed with what it rides on', !turret.alive);
  check('…and what rides on it, the same frame', !flag.alive);
  const was = { x: keep.x, y: keep.y };
  h2.destroy();
  frame([h2, keep], () => {});
  check('dies: false: let go', keep.alive && keep.attachedTo === null && keep.attachAt === null);
  check('…where it was, turned as it was', keep.x === was.x && keep.y === was.y && keep.angle === 33);
  // left behind in another room (not in the list): let go, not destroyed
  const h3 = hullOf(), t3 = turretOf();
  rideOn(t3, h3, { point: 'Turret' }, clock);
  frame([t3]);
  check('what it rode on stayed in another room: let go', t3.alive && t3.attachedTo === null);
}
{
  // a point on a sheet frame: the rider moves with the animation
  const sheet = { frameW: 32, frameH: 32, cols: 2, rows: 1, directions: 1, fps: 10, anims: [{ name: 'swing', frames: 2, row: 0 }] };
  const hero = make('Hero', { shape: 'sheet', w: 40, h: 40, sheet, points: [{ name: 'Hand', x: 1, y: 0.5, frames: { 'swing:1': { x: 0.5, y: 0 } } }] }, { anim: 'swing' });
  const club = make('Club', { w: 10, h: 10 });
  rideOn(club, hero, { point: 'Hand', turn: false }, clock);
  at('frame 0', pointAt(club, ''), 40, 20);
  frame([hero, club], () => { hero.imageIndex = 1; });
  at('frame 1: its own place', pointAt(club, ''), 20, 0);
}

// ============================================================
// 🖌 The drawing order
// ============================================================
{
  const hull = hullOf({ layer: 2 }), turret = turretOf({ layer: 0 }), rock = make('Rock', {}, { layer: 1 }), tree = make('Tree', {}, { layer: 3 });
  rideOn(turret, hull, { turn: false }, clock);
  const names = (l: Fake[]) => drawOrder(l).map((i) => i.name).join(' ');
  check('above: drawn right after what it rides on', names([turret, rock, hull, tree]) === 'Rock Hull Turret Tree', names([turret, rock, hull, tree]));
  turret.attachAt!.draw = 'below';
  check('below: drawn right before it', names([turret, rock, hull, tree]) === 'Rock Turret Hull Tree', names([turret, rock, hull, tree]));
  turret.attachAt!.draw = 'layer';
  check('by its own layer', names([turret, rock, hull, tree]) === 'Turret Rock Hull Tree', names([turret, rock, hull, tree]));
  const plain = [make('A', {}), make('B', {})];
  check('no layers, no riders: the same list', drawOrder(plain) === plain);
  // (old riders, no attachAt, stay by their layer)
  const old = turretOf({ layer: 0 }); old.attachedTo = hull;
  check('old riders keep their layer', drawOrder([old, hull]).map((i) => i.name).join(' ') === 'Turret Hull');
}

// ============================================================
// 🪢 Joints
// ============================================================
/** (the runtime's own movement step: gravity, then speed) */
const move = (n: Fake, g = 0, f = 1) => { n.vspeed += g * f; n.x += n.hspeed * f; n.y += n.vspeed * f; };
const pivotIn = (n: Fake) => pointAt(n, '');
{
  const crane = make('Crane', { w: 20, h: 20, points: [{ name: 'Hook', x: 0.5, y: 1 }] }, { x: 90, y: 0 });
  const ball = make('Ball', { w: 10, h: 10 }, { x: 95, y: 45 });
  check('joins by a rope', joinOn(ball, crane, { point: 'Hook', length: 100 }));
  check('a rope by default', ball.joint!.kind === 'rope');
  check('joins: no rings', !joinOn(crane, ball));
  const list = [crane, ball];
  frame(list);
  at('slack inside its length: left where it is', pivotIn(ball), 100, 50);
  frame(list, () => { ball.x += 200; });
  const p = pivotIn(ball), d = Math.hypot(p.x - 100, p.y - 20);
  check('pulled back to its length', near(d, 100, 1e-6), `${d}`);
  check('its speed is how far it went', near(ball.hspeed, (ball.x - ball.xprevious) * 1, 1e-9));
  // a pendulum: a pin, gravity, a hundred frames
  const bob = make('Bob', { w: 10, h: 10 }, { x: 175, y: 15 });
  joinOn(bob, crane, { kind: 'pin', point: 'Hook' });
  const L = bob.joint!.length;
  check('a pin: its length is how far it is', near(L, 80));
  let worst = 0, crossed = false;
  for (let f = 0; f < 100; f++) {
    frame([crane, bob], () => move(bob, 0.4));
    const q = pivotIn(bob);
    worst = Math.max(worst, Math.abs(Math.hypot(q.x - 100, q.y - 20) - L));
    if (q.x < 100) crossed = true;
  }
  check('a pin: always at its length', worst < 1e-9, `${worst}`);
  check('a pin: it swings past the bottom to the other side', crossed);
  // hanging from it: its art points away from the point
  const lamp = make('Lamp', { w: 10, h: 10, facing: 270 }, { x: 95, y: 65 });
  joinOn(lamp, crane, { kind: 'rope', point: 'Hook', turn: true });
  frame([crane, lamp]);
  check('hanging: art pointing away from the point (down)', nearAngle(frontOf(lamp), 270));
  // the crane is destroyed: let go (it falls), or destroyed too
  const kept = make('K', {}, { x: 95, y: 40 }), gone = make('G', {}, { x: 95, y: 40 });
  joinOn(kept, crane, { point: 'Hook' });
  joinOn(gone, crane, { point: 'Hook', dies: true });
  crane.destroy();
  frame([crane, kept, gone]);
  check('joint: let go when what it hangs from goes', kept.alive && kept.joint === null);
  check('joint: dies: true is destroyed with it', !gone.alive);
}
{
  // a spring settles at its place, and follows its place as the parent moves
  const car = make('Car', { w: 40, h: 20, points: [{ name: 'Roof', x: 0.5, y: 0 }] }, { x: 0, y: 100 });
  const ant = make('Antenna', { w: 4, h: 4 }, { x: 18, y: 78 });
  joinOn(ant, car, { kind: 'spring', point: 'Roof', stiffness: 0.15, damping: 0.2 });
  ant.x += 30; // (knocked away)
  for (let f = 0; f < 300; f++) frame([car, ant], () => move(ant));
  const p = pivotIn(ant);
  at('a spring settles back at its place', p, 20, 80, 0.05);
  for (let f = 0; f < 400; f++) frame([car, ant], () => { car.x += 1; move(ant); });
  const q = pivotIn(ant);
  check('a spring keeps up with its place (lagging a little)', Math.abs(q.x - (car.x + 20)) < 12 && Math.abs(q.y - 80) < 1, `${q.x - car.x - 20}, ${q.y}`);
  // a spring on a live 3D model: its place kept as it's seen, beside the model's point
  const model = { name: 'm', elevation: 30, yaw: 0, zoom: 1, light: 1, detail: 'auto' as const, anims: [] };
  const bot = make('Bot', { shape: 'model', w: 40, h: 40, model, points: [{ name: 'Top', x: 0.5, y: 0 }] }, { x: 200, y: 200 });
  const tag = make('Tag', { w: 6, h: 6 }, { x: 227, y: 177 });
  joinOn(tag, bot, { kind: 'spring', point: 'Top', stiffness: 0.2, damping: 0.25 });
  for (let f = 0; f < 200; f++) frame([bot, tag], () => { bot.modelDir = 180; move(tag); });
  const top = pointAt(bot, 'Top');
  at('a spring on a 3D look: its place as it\'s seen', pivotIn(tag), top.x + 10, top.y - 20, 0.05);
  // every way of turning for every kind: a rope turning with it, a spring hanging away from its point
  const r2 = make('R2', { w: 8, h: 8 }, { x: 0, y: 140 });
  joinOn(r2, car, { kind: 'rope', point: 'Roof', turn: 'with' });
  frame([car, r2], () => turned(car, 45));
  check('a rope turning with it', nearAngle(r2.angle, 45));
  const s2 = make('S2', { w: 8, h: 8, facing: 270 }, { x: car.x + 16, y: 120 });
  joinOn(s2, car, { kind: 'spring', point: 'Roof', turn: 'away' });
  frame([car, s2], () => turned(car, 0));
  const roof = pointAt(car, 'Roof'), sp2 = pivotIn(s2);
  check('a spring hanging away from its point', nearAngle(frontOf(s2), (Math.atan2(-(sp2.y - roof.y), sp2.x - roof.x) * 180) / Math.PI));
  // turning with it
  const head = make('Head', { w: 10, h: 10 }, { x: 15, y: 70 });
  joinOn(head, car, { kind: 'spring', point: 'Roof', turn: true });
  frame([car, head], () => turned(car, 30));
  check('a spring turning with it', nearAngle(head.angle, 30));
}
{
  // a towed trailer: a rope from the truck's hitch, towed, a little friction
  const truck = make('Truck', { w: 40, h: 20, points: [{ name: 'Hitch', x: 0, y: 0.5 }] }, { x: 100, y: 100 });
  const trailer = make('Trailer', { w: 20, h: 20 }, { x: 60, y: 100 });
  joinOn(trailer, truck, { point: 'Hitch', turn: 'toward', friction: 0.1 });
  const L = trailer.joint!.length;
  let worst = 0;
  for (let f = 0; f < 120; f++) {
    frame([truck, trailer], () => { truck.x += 2; move(trailer); });
    const a = pointAt(truck, 'Hitch'), p = pivotIn(trailer);
    worst = Math.max(worst, Math.hypot(p.x - a.x, p.y - a.y) - L);
  }
  check('towed: never further than the rope', worst < 1e-9, `${worst}`);
  check('towed: it came along', trailer.x > 250);
  check('towed: its art points at the hitch', nearAngle(frontOf(trailer), 0, 1e-6));
  check('riding lets go of a joint', (rideOn(trailer, truck), trailer.joint === null && trailer.attachedTo === truck));
  joinOn(trailer, truck, { point: 'Hitch' });
  check('…and joining lets go of riding', trailer.attachedTo === null && trailer.attachAt === null && trailer.joint !== null);
}

// ============================================================
// 🧩 The blocks: each one's code compiles in the game's own wrapper, and calls what it should
// ============================================================
/** The game's wrapper (runtime.ts compile()), with a block's code put in as eventToCode puts it. */
const wrap = (code: string) => {
  const wrapped = /\b(const|let)\b/.test(code) ? `{\n${code.replace(/^/gm, '  ')}\n}` : code;
  return `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n// a block\n${wrapped}\n}`;
};
const run = (code: string) => {
  const calls: string[] = [];
  const kid = { detach: () => calls.push('child.detach'), destroy: () => calls.push('child.destroy') };
  const self: any = new Proxy({ vars: {}, children: [kid, kid] }, {
    get(t: any, k) {
      if (k in t) return t[k];
      if (k === 'isRiding') return (...a: unknown[]) => { calls.push(`isRiding(${a.map((v) => JSON.stringify(v)).join(', ')})`); return false; };
      return (...a: unknown[]) => { calls.push(`${String(k)}(${a.map((v) => JSON.stringify(v)).join(', ')})`); return null; };
    },
  });
  const game: any = { names: {}, vars: {}, dt: 1 / 60, draw: {}, random: () => 0, irandom: () => 0 };
  new Function('self', 'game', 'other', wrap(code))(self, game, null);
  return calls;
};
const argsOf = (b: (typeof POINT_BLOCKS)[number], over: Record<string, string> = {}) => {
  const a: Record<string, string> = {};
  for (const p of b.params) a[p.key] = String(p.default);
  return { ...a, ...over };
};
for (const b of POINT_BLOCKS) {
  let ok = true, why = '';
  for (const args of [argsOf(b), argsOf(b, { object: 'Hull', point: ' Turret ' })]) {
    try { new Function('self', 'game', 'other', wrap(b.toCode(args))); } catch (e) { ok = false; why = `${(e as Error).message}: ${b.toCode(args)}`; }
  }
  check(`block ${b.id} compiles in the game's wrapper`, ok, why);
  check(`block ${b.id} has an ℹ️ page`, !!POINT_BLOCK_HELP[b.id]?.help);
  for (const k of [...b.label.matchAll(/\{(\w+)\}/g)].map((m) => m[1])) check(`block ${b.id}'s label {${k}} is one of its boxes`, b.params.some((p) => p.key === k));
}
const byId = (id: string) => POINT_BLOCKS.find((b) => b.id === id)!;
check('📍 Make at my point', run(byId('spawnAtPoint').toCode(argsOf(byId('spawnAtPoint'), { object: 'Shell', point: 'Muzzle', speed: '10', spread: '2' }))).join() === 'spawnAt("Shell", "Muzzle", 10, 0, 2)');
{
  const calls = run(byId('attachAtPoint').toCode(argsOf(byId('attachAtPoint'), { object: 'Hull', point: 'Turret', turn: 'own' })));
  check('🔗 Ride on at its point', calls.join() === 'attachTo("Hull", {"point":"Turret","turn":"own","back":1.5,"scale":true,"draw":"above","dies":true,"ahead":0,"left":0})', calls.join());
  const c2 = run(byId('attachAtPoint').toCode(argsOf(byId('attachAtPoint'), { object: 'Hull', scale: 'no', draw: 'below', dies: 'no', ahead: '5', left: '-2', back: '0' })));
  check('🔗 Ride on: its other settings', c2.join() === 'attachTo("Hull", {"point":"","turn":"with","back":0,"scale":false,"draw":"below","dies":false,"ahead":5,"left":-2})', c2.join());
}
check('🔗 Let go: me', run(byId('letGo').toCode({ who: 'me' })).join() === 'detach(),unjoin()');
check('🔗 Let go: riders', run(byId('letGo').toCode({ who: 'riders' })).join() === 'child.detach,child.detach');
check('🔗 Let go: destroy riders', run(byId('letGo').toCode({ who: 'destroy' })).join() === 'child.destroy,child.destroy');
check('Only continue if riding (stops when not)', run(byId('ifRiding').toCode({ is: 'is', object: 'Hull' }) + '\nself.after();').join() === 'isRiding("Hull")');
check('Only continue if not riding (goes on)', run(byId('ifRiding').toCode({ is: 'not', object: '' }) + '\nself.after();').join() === 'isRiding(),after()');
check('📍 Jump onto a point', run(byId('jumpToPoint').toCode({ object: 'Door', point: 'Spawn' })).join() === 'jumpToPoint("Door", "Spawn")');
{
  const c = run(byId('joinTo').toCode(argsOf(byId('joinTo'), { object: 'Crane', point: 'Hook', length: '120', turn: 'away' })));
  check('🪢 Join by a rope', c.join() === 'joinTo("Crane", {"kind":"rope","point":"Hook","length":120,"turn":"away","friction":0,"stiffness":0.1,"damping":0.1,"dies":false})', c.join());
  const c2 = run(byId('joinTo').toCode(argsOf(byId('joinTo'), { object: 'Car', kind: 'spring', turn: 'no', dies: 'yes' })));
  check('🪢 Join: blank length is left out', c2.join() === 'joinTo("Car", {"kind":"spring","point":"","turn":"","friction":0,"stiffness":0.1,"damping":0.1,"dies":true})', c2.join());
}
check('🪢 Let go of my joint', run(byId('unjoin').toCode({})).join() === 'unjoin()');
check('the blocks with a point box say whose points', POINT_BLOCKS.filter((b) => b.params.some((p) => p.key === 'point')).every((b) => POINT_OWNER[b.id]));
check('block ids are their own', new Set(POINT_BLOCKS.map((b) => b.id)).size === POINT_BLOCKS.length);

// ============================================================
// 🔫 The template: blocks only, every event compiles as the game compiles it (blocks.ts eventToCode, these blocks
// added to its list as INTEGRATION.md adds them), and the turret / muzzle / trailer sit where they should
// ============================================================
{
  const { BLOCK_MAP, eventToCode } = await import('../src/blocks.ts');
  for (const b of POINT_BLOCKS) BLOCK_MAP[b.id] ??= b;
  const { turretOnHull } = await import('../src/points/turretSample.ts');
  const p = turretOnHull();
  let blocks = 0, code = 0;
  for (const o of p.objects) for (const e of o.events) {
    for (const a of e.actions) { blocks++; check(`template: ${o.name} uses a known block (${a.block})`, !!BLOCK_MAP[a.block]); if (a.block === 'code' || a.block === 'ifCode') code++; }
    let ok = true, why = '';
    try { new Function('self', 'game', 'other', wrap(eventToCode(e))); } catch (err) { ok = false; why = (err as Error).message; }
    check(`template: ${o.name} › ${e.type} compiles`, ok, why);
  }
  check('template: blocks only (no code blocks)', code === 0 && blocks > 10);
  // the turret on the hull's Turret point, its muzzle out along its aim; the trailer 12 px behind the hitch
  const def = (id: string) => p.objects.find((o) => o.id === id)!;
  const hull = make('Hull', def('hull').sprite, { x: 368, y: 203, w: 64, h: 44 });
  const turret = make('Turret', def('turret').sprite, { x: 368, y: 203, w: 50, h: 22 });
  const trailer = make('Trailer', def('trailer').sprite, { x: 368 - 42, y: 203 + 11, w: 30, h: 22 });
  rideOn(turret, hull, { point: 'Turret', turn: 'own' }, clock);
  joinOn(trailer, hull, { point: 'Hitch', kind: 'rope', turn: 'toward', friction: 0.12 });
  check('template: the trailer\'s rope is 12 px', near(trailer.joint!.length, 12));
  at('template: the turret\'s ring on the hull\'s seat', pointAt(turret, ''), 368 + 28, 203 + 22);
  turned(turret, 0);
  at('template: its muzzle 39 px out (its barrel\'s end)', pointAt(turret, 'Muzzle'), 368 + 28 + 39, 203 + 22);
  for (let f = 0; f < 60; f++) frame([hull, turret, trailer], () => { turned(hull, 90); hull.y -= 2; move(trailer); });
  const seat = pointAt(hull, 'Turret');
  at('template: after driving up, the ring is still on its seat', pointAt(turret, ''), seat.x, seat.y);
  const hitch = pointAt(hull, 'Hitch'), tow = pointAt(trailer, '');
  check('template: the trailer came along behind', tow.y > hitch.y && Math.hypot(tow.x - hitch.x, tow.y - hitch.y) <= 12 + 1e-9);
  // a shell made at the muzzle with its pivot (its back) there, flying the way the turret faces
  turned(turret, 30);
  const m = pointAt(turret, 'Muzzle'), shellDef = def('shell').sprite;
  const top = placeFor(shellDef, 12, 6, m);
  const shell = make('Shell', shellDef, { x: top.x, y: top.y, w: 12, h: 6 });
  turned(shell, m.angle);
  at('template: a shell\'s back on the muzzle', pointAt(shell, ''), m.x, m.y);
  check('template: …pointing the way the turret faces', nearAngle(frontOf(shell), 30));
}

// ============================================================
// 🖊 The editor (pointsEditor.ts) on a stand-in DOM: no browser, so its sums and its data, not its looks
// ============================================================
{
  // (node can't load .css: points.css is made an empty module for this)
  const { register } = await import('node:module');
  register('data:text/javascript,' + encodeURIComponent("export async function load(url, ctx, next) { if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true }; return next(url, ctx); }"));
  type L = (e: any) => void;
  const arcs: { x: number; y: number; r: number }[] = [];
  class El {
    tagName: string; children: El[] = []; parent: El | null = null; listeners = new Map<string, L[]>();
    className = ''; textContent = ''; value = ''; checked = false; disabled = false; type = ''; title = ''; selected = false;
    min = ''; max = ''; step = ''; width = 300; height = 150; tabIndex = 0; id = ''; hidden = false; maxlength = '';
    attrs: Record<string, string> = {};
    style: any = { setProperty: (k: string, v: string) => { this.style[k] = v; } };
    clientWidth = 400; clientHeight = 300;
    classList = { add: (c: string) => { this.className += ' ' + c; }, remove: () => {}, toggle: () => {}, contains: (c: string) => this.className.split(' ').includes(c) };
    constructor(tag: string) { this.tagName = tag.toUpperCase(); }
    setAttribute(k: string, v: string) { this.attrs[k] = v; }
    getAttribute(k: string) { return this.attrs[k] ?? null; }
    appendChild(c: any) { if (c instanceof El) { c.parent?.children.splice(c.parent.children.indexOf(c), 1); c.parent = this; this.children.push(c); } return c; }
    append(...cs: any[]) { for (const c of cs) this.appendChild(typeof c === 'string' ? Object.assign(new El('#text'), { textContent: c }) : c); }
    replaceChildren(...cs: any[]) { for (const c of this.children) c.parent = null; this.children = []; this.append(...cs); }
    remove() { if (this.parent) { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; } }
    addEventListener(t: string, f: L) { const l = this.listeners.get(t) ?? []; l.push(f); this.listeners.set(t, l); }
    removeEventListener() {}
    fire(t: string, e: any = {}) { for (const f of this.listeners.get(t) ?? []) f({ target: this, preventDefault() {}, stopPropagation() {}, pointerId: 1, ...e }); }
    get isConnected(): boolean { let p: El | null = this; while (p) { if (p === (globalThis as any).document.body) return true; p = p.parent; } return false; }
    getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight, right: this.clientWidth, bottom: this.clientHeight }; }
    setPointerCapture() {}
    focus() {} select() {} blur() {}
    querySelector() { return null; }
    getContext() { return ctx2d; }
    all(): El[] { return [this, ...this.children.flatMap((c) => c.all())]; }
    text(): string { return this.textContent + this.children.map((c) => c.text()).join(''); }
  }
  const noop = () => {};
  const ctx2d: any = new Proxy({ measureText: (t: string) => ({ width: t.length * 6 }), arc: (x: number, y: number, r: number) => { arcs.push({ x, y, r }); } }, {
    get(t: any, k) { if (k in t) return t[k]; return typeof k === 'string' && /^[a-z]/.test(k) ? noop : undefined; },
    set() { return true; },
  });
  const doc: any = { createElement: (t: string) => new El(t), createTextNode: (s: string) => Object.assign(new El('#text'), { textContent: s }), body: new El('body'), activeElement: null, head: new El('head'), getElementById: () => null };
  (globalThis as any).document = doc;
  (globalThis as any).window = { devicePixelRatio: 2, innerWidth: 430, innerHeight: 932, addEventListener: noop };
  (globalThis as any).requestAnimationFrame = (f: any) => { f(0); return 1; };
  (globalThis as any).ResizeObserver = class { observe() {} disconnect() {} };
  (globalThis as any).Image = class { onload: any = null; src = ''; complete = true; naturalWidth = 10; };
  (globalThis as any).localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
  (globalThis as any).Node = El;
  (globalThis as any).HTMLElement = El;
  const { openPointsEditor, pointsCard } = await import('../src/editor/pointsEditor.ts');
  const body = (globalThis as any).document.body as El;
  const find = (pred: (e: El) => boolean) => body.all().find(pred);
  const button = (label: string) => find((e) => e.tagName === 'BUTTON' && e.text().includes(label));
  const canvas = () => find((e) => e.className === 'pts-canvas')!;
  let changes = 0;
  const changed = () => { changes++; };
  /** where the editor's box sits on its 400 × 300 canvas */
  const box = (W: number, H: number) => { const k = Math.min(400 / (W * 1.7), 300 / (H * 1.7)); return { x: (400 - W * k) / 2, y: (300 - H * k) / 2, k }; };

  // ---- an emoji node: add a point, drag the pivot, tap to place, type numbers, rename, delete, undo all ----
  {
    const obj: any = { id: 'g', name: 'Gun', sprite: { shape: 'emoji', emoji: '🔫', color: '#fff', w: 40, h: 20, facing: 180 }, events: [] };
    const close = openPointsEditor(obj, changed, { assets: [] });
    check('opens (a sheet on the page)', !!canvas() && body.children.length === 1);
    button('＋ Point')!.fire('click');
    check('＋ Point: one point, named Muzzle', obj.sprite.points?.length === 1 && obj.sprite.points[0].name === 'Muzzle');
    check('…at the edge its art faces (left)', near(obj.sprite.points[0].x, 0) && near(obj.sprite.points[0].y, 0.5));
    // drag the pivot from the middle to the left quarter
    const b = box(40, 20), c = canvas();
    const pv = { x: b.x + 20 * b.k, y: b.y + 10 * b.k };
    c.fire('pointerdown', { clientX: pv.x, clientY: pv.y });
    c.fire('pointermove', { clientX: pv.x - 10 * b.k, clientY: pv.y });
    c.fire('pointerup', { clientX: pv.x - 10 * b.k, clientY: pv.y });
    check('drag the ✛: the pivot moved to x 10 of 40', near(obj.sprite.pivot?.x ?? -1, 0.25) && near(obj.sprite.pivot?.y ?? -1, 0.5), JSON.stringify(obj.sprite.pivot));
    // select the point, then tap empty space: it goes there
    find((e) => e.tagName === 'BUTTON' && e.text().includes('Muzzle'))!.fire('click');
    c.fire('pointerdown', { clientX: b.x + 30 * b.k, clientY: b.y + 2 * b.k });
    c.fire('pointerup', { clientX: b.x + 30 * b.k, clientY: b.y + 2 * b.k });
    check('tap empty space: the selected point goes there', near(obj.sprite.points[0].x, 0.75) && near(obj.sprite.points[0].y, 0.1), JSON.stringify(obj.sprite.points[0]));
    // a tap on a dot only picks it (doesn't nudge it)
    const before = JSON.stringify(obj.sprite.points[0]);
    c.fire('pointerdown', { clientX: b.x + 30 * b.k + 5, clientY: b.y + 2 * b.k + 3 });
    c.fire('pointerup', { clientX: b.x + 30 * b.k + 5, clientY: b.y + 2 * b.k + 3 });
    check('a tap on a dot only picks it', JSON.stringify(obj.sprite.points[0]) === before);
    // type exact numbers
    const nums = body.all().filter((e) => e.tagName === 'INPUT' && e.type === 'number');
    nums[0].value = '38'; nums[0].fire('change');
    nums[1].value = '10'; nums[1].fire('change');
    check('typed numbers: x 38, y 10 px', near(obj.sprite.points[0].x, 0.95) && near(obj.sprite.points[0].y, 0.5));
    // try turning 90: dragging a point while turned still sets its unturned place
    const range = find((e) => e.tagName === 'INPUT' && e.type === 'range')!;
    range.value = '90'; range.fire('input');
    const node = { x: b.x, y: b.y, w: 40 * b.k, h: 20 * b.k, angle: 180 + 90, angleUsed: true, flipX: false, flipY: false, anim: '', imageIndex: 0, modelDir: 0, obj };
    const shown = pointAt(node as any, 'Muzzle');
    c.fire('pointerdown', { clientX: shown.x, clientY: shown.y });
    c.fire('pointermove', { clientX: shown.x + 1, clientY: shown.y - 30 });
    c.fire('pointerup', { clientX: shown.x + 1, clientY: shown.y - 30 });
    check('turned 90: a drag still edits the unturned place (the pivot kept)', obj.sprite.points[0].x !== 0.95 && near(obj.sprite.pivot.x, 0.25));
    // the pivot can't be dragged while turned
    const pvAt = pointAt(node as any, '');
    find((e) => e.tagName === 'BUTTON' && e.text().includes('Pivot'))!.fire('click');
    c.fire('pointerdown', { clientX: pvAt.x, clientY: pvAt.y });
    c.fire('pointermove', { clientX: pvAt.x + 40, clientY: pvAt.y });
    c.fire('pointerup', { clientX: pvAt.x + 40, clientY: pvAt.y });
    check('turned: the pivot stays put', near(obj.sprite.pivot.x, 0.25));
    range.value = '0'; range.fire('input'); range.fire('change');
    // presets
    const preset = find((e) => e.tagName === 'BUTTON' && e.attrs['aria-label'] === 'Pivot: bottom middle (feet)')!;
    preset.fire('click');
    check('a quick place: feet', near(obj.sprite.pivot.x, 0.5) && near(obj.sprite.pivot.y, 1));
    find((e) => e.tagName === 'BUTTON' && e.attrs['aria-label'] === 'Pivot: the middle')!.fire('click');
    check('the middle again: no pivot kept', obj.sprite.pivot === undefined);
    // rename: a clash and 'pivot' refused, a good name kept, quotes taken out
    find((e) => e.tagName === 'BUTTON' && e.text().includes('Muzzle'))!.fire('click');
    button('＋ Point')!.fire('click');
    check('a second point: Hand', obj.sprite.points[1].name === 'Hand');
    const nameBox = () => body.all().find((e) => e.tagName === 'INPUT' && e.attrs.list === 'pts-name-ideas')!;
    nameBox().value = 'muzzle'; nameBox().fire('change');
    check('rename to a name taken (any case): refused', obj.sprite.points[1].name === 'Hand');
    nameBox().value = 'Pivot'; nameBox().fire('change');
    check('rename to pivot: refused', obj.sprite.points[1].name === 'Hand');
    nameBox().value = " Gr'ip "; nameBox().fire('change');
    check('rename: quotes and spaces taken out', obj.sprite.points[1].name === 'Grip');
    button('🗑 Delete point')!.fire('click');
    check('delete', obj.sprite.points.length === 1);
    // up to 8
    for (let i = 0; i < 10; i++) button('＋ Point')!.fire('click');
    check('room for 8, no more', obj.sprite.points.length === 8 && button('＋ Point')!.disabled === true, String(obj.sprite.points.length));
    check('names all different', new Set(obj.sprite.points.map((p: any) => p.name.toLowerCase())).size === 8);
    button('↶ Back to how it was')!.fire('click');
    check('back to how it was: no points, no pivot', obj.sprite.points === undefined && obj.sprite.pivot === undefined);
    check('changes were told', changes > 5);
    close();
    check('closes', body.children.length === 0);
  }

  // ---- a sprite sheet: "This frame only", and a sheet of directions: a direction's own place ----
  {
    const sheet = { frameW: 32, frameH: 32, cols: 4, rows: 8, directions: 1, fps: 10, anims: [{ name: 'walk', frames: 4, row: 0 }] };
    const obj: any = { id: 's', name: 'Hero', sprite: { shape: 'sheet', assetId: 'a1', color: '#fff', w: 32, h: 32, sheet, points: [{ name: 'Hand', x: 1, y: 0.5 }] }, events: [] };
    const close = openPointsEditor(obj, changed, { assets: [{ id: 'a1', name: 'x', mime: 'image/png', dataUrl: 'data:,' }] as any });
    button('▶')!.fire('click');
    button('▶')!.fire('click');
    check('frame bar: frame 3 of 4', !!find((e) => e.text() === 'frame 3 of 4'));
    find((e) => e.tagName === 'BUTTON' && e.text().includes('Hand'))!.fire('click');
    button('This frame only')!.fire('click');
    const nums = body.all().filter((e) => e.tagName === 'INPUT' && e.type === 'number');
    nums[0].value = '16'; nums[0].fire('change');
    check('this frame only: walk:2 gets its own place', near(obj.sprite.points[0].frames?.['walk:2']?.x ?? -1, 0.5) && near(obj.sprite.points[0].x, 1));
    button('↺ This frame: back to every frame’s place')!.fire('click');
    check('…and back', obj.sprite.points[0].frames === undefined);
    close();
    // 8 directions
    const s8 = { ...sheet, directions: 8, source: { settings: { elevation: 90 } } };
    const o8: any = { id: 'd', name: 'Tank', sprite: { shape: 'sheet', assetId: 'a1', color: '#fff', w: 32, h: 32, sheet: s8, points: [{ name: 'Gun', x: 1, y: 0.5 }] }, events: [] };
    const close8 = openPointsEditor(o8, changed, { assets: [] });
    const dirSel = find((e) => e.tagName === 'SELECT' && e.attrs['aria-label'] === 'Which way it faces')!;
    dirSel.value = '2'; dirSel.fire('change');
    find((e) => e.tagName === 'BUTTON' && e.text().includes('Gun'))!.fire('click');
    const n8 = body.all().filter((e) => e.tagName === 'INPUT' && e.type === 'number');
    check('facing up (direction 2): it shows turned (16, 0)', n8[0].value === '16' && n8[1].value === '0', `${n8[0].value},${n8[1].value}`);
    n8[1].value = '4'; n8[1].fire('change');
    check('a direction\'s own place: walk:0:2', near(o8.sprite.points[0].frames?.['walk:0:2']?.y ?? -1, 0.125) && near(o8.sprite.points[0].x, 1));
    close8();
  }

  // ---- other looks open: a live model, an image, none ----
  for (const sprite of [
    { shape: 'model', color: '#fff', w: 40, h: 60, model: { name: 'm', elevation: 30, yaw: 0, zoom: 1, light: 1, detail: 'auto', anims: [], thumb: 'data:,' } },
    { shape: 'image', assetId: 'nope', color: '#fff', w: 20, h: 20 },
    { shape: 'none', color: '#fff', w: 32, h: 32 },
    { shape: 'circle', color: '#fff', w: 1, h: 1 },
  ]) {
    const obj: any = { id: 'x', name: 'X', sprite, events: [] };
    let ok = true;
    try { const c = openPointsEditor(obj, changed, { assets: [] }); button('＋ Point')!.fire('click'); c(); } catch (e) { ok = false; console.log(e); }
    check(`opens for a ${sprite.shape}`, ok);
  }

  // ---- the card ----
  {
    const obj: any = { id: 'c', name: 'Turret', sprite: { shape: 'emoji', emoji: '🔫', color: '#fff', w: 50, h: 22, pivot: { x: 0.22, y: 0.5 }, points: [{ name: 'Muzzle', x: 1, y: 0.5, frames: { 'a:0': { x: 0, y: 0 } } }] }, events: [] };
    let n = 0;
    const card = pointsCard(obj, { changed: () => { n++; }, field: (label: string, input: any) => { const l = new El('label'); l.append(label, input); return l as any; } }) as any as El;
    check('card: its title', card.text().includes('📍 Pivot & points'));
    check('card: the point and its own frame', card.text().includes('Muzzle') && card.text().includes('1 frame its own'));
    check('card: a pivot of its own shown', card.text().includes('its own place (11, 11 px)'));
    const sel = card.all().find((e) => e.tagName === 'SELECT')!;
    sel.value = '7'; sel.fire('change');
    check('card: pick feet', near(obj.sprite.pivot.x, 0.5) && near(obj.sprite.pivot.y, 1) && n === 1);
    sel.value = '4'; sel.fire('change');
    check('card: the middle: none kept', obj.sprite.pivot === undefined);
    card.all().find((e) => e.tagName === 'BUTTON' && e.text().includes('Edit pivot'))!.fire('click');
    check('card: Edit… opens the editor', !!canvas());
  }
  void arcs;
}

// (types: a GameInstance-like copy with attachAt / joint is a Rider -- checked by tsc)
const _typeCheck: (AttachAt | Joint | null)[] = [];
void _typeCheck; void drawnAt;

console.log(`\n${failed ? '❌' : '✅'} points: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
