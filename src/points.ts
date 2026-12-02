// points.ts
// ------------------------------------------------------------
// 📍 PIVOTS, POINTS, RIDING AND JOINTS: where on a node things happen.
//
//   • THE PIVOT (GameMaker calls it the "origin"): the spot its picture turns round and mirrors round, and where
//     things that ride on it sit. A share of its box: 0.5, 0.5 is the middle -- which is what every node turned
//     round before pivots, so an old game moves and turns exactly as it did.
//   • POINTS: named spots on its picture -- a Muzzle, a Hand, the Turret's ring. Shares of its box too, so they
//     grow with it. Each has one place for every frame, or a place of its own on some frames of a sprite sheet.
//   • pointAt(node, 'Muzzle'): where that spot is in the room NOW -- turned, mirrored, grown and on the frame
//     showing, exactly where it's drawn. (In code: self.pointAt('Muzzle').)
//   • RIDING (no physics): a copy kept on another's point as it moves -- turning with it or aiming by itself (a
//     turret on a hull), growing with it or not, drawn just above or just below it; when what it rides on is
//     destroyed, destroyed too or let go.
//   • JOINTS (kept apart from riding: a few lines each a frame, no physics engine): a PIN (it swings round the
//     point, always at its length), a ROPE (never further than its length: slack inside it), a SPRING (pulled back
//     to its place, and settling there).
//   Collision masks stay their own thing (collision.ts): they only turn round the same pivot as the picture, so
//   they stay on it.
//
// Everything here works on plain numbers (a "node" is anything with a box, an angle and a sprite), so it can be
// tried without a browser: scripts/test-points.mts.
// ------------------------------------------------------------
import type { Sprite } from './types';
import { artFacingOf } from './emojiFacing';

/** How many named points a node has room for. Only the editor reads it: raise it and nothing else changes. */
export const MAX_POINTS = 8;
/** How fast a rider "following" what it rides on turns back to it: degrees a frame at 60 frames a second (what the
 *  old 🔗 Ride on block's riders do: 6 a step, three steps a frame). */
export const FOLLOW_TURN = 18;
/** A sprite sheet of directions with no camera height on record (one imported from elsewhere): ¾, 30 degrees up. */
export const YAW_ELEVATION = 30;

const DEG = Math.PI / 180;
/** An angle from 0 up to 360. */
const norm = (a: number) => ((a % 360) + 360) % 360;
/** An angle from -180 to 180: how far, the short way round. */
const wrap180 = (a: number) => ((((a % 360) + 540) % 360) - 180);
/** A number, or its fallback when it isn't one. */
const num = (v: unknown, d: number) => { const n = Number(v); return v === '' || v === null || v === undefined || !Number.isFinite(n) ? d : n; };
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// ============================================================
// The data: kept on a node's sprite (INTEGRATION.md gives types.ts's Sprite the same two fields)
// ============================================================

/** A spot, as shares of a box: 0 its left / top edge, 1 its right / bottom edge (past them is fine: 1.2). */
export interface PointSpot { x: number; y: number }

/**
 * 📍 A named point on a node's picture (a Muzzle, a Hand, the Turret's ring): where it is as a share of the box,
 * and -- on a sprite sheet -- a place of its own on some frames, by "anim:frame", counted from 0 ("walk:0" is walk's
 * first frame; on a sheet of directions "walk:3:2" is walk's frame 3 facing direction 2).
 */
export interface SpritePoint {
  name: string;
  x: number;
  y: number;
  frames?: Record<string, PointSpot>;
}

/** The two fields a sprite keeps them in (types.ts: Sprite.pivot and Sprite.points). */
export interface PointFields {
  /** 📍 Its pivot (origin): where it turns round and where things attach to it (left out: the middle). */
  pivot?: PointSpot;
  /** 📍 Its named points. */
  points?: SpritePoint[];
}
/** A sprite with its pivot and points (the same as types.ts's Sprite once it has them). */
export type PointSprite = Sprite & PointFields;

/** Names that mean the pivot itself: nothing at all, 'pivot', 'origin'. */
export function isPivotName(name: unknown): boolean {
  const n = String(name ?? '').trim().toLowerCase();
  return n === '' || n === 'pivot' || n === 'origin';
}

/** A node's pivot, as shares of its box (the middle when it has none of its own). */
export function pivotOf(sprite: Sprite): PointSpot {
  const p = (sprite as PointSprite).pivot;
  return { x: num(p?.x, 0.5), y: num(p?.y, 0.5) };
}

/** A node's named points (none: an empty list). */
export function pointsOf(sprite: Sprite): SpritePoint[] {
  const list = (sprite as PointSprite).points;
  return Array.isArray(list) ? list : [];
}

/** One of its points by name (the exact name first; then the same letters in any case: "muzzle" finds Muzzle). */
export function findPoint(sprite: Sprite, name: string): SpritePoint | null {
  const list = pointsOf(sprite), n = String(name ?? '').trim();
  return list.find((p) => p.name === n) ?? list.find((p) => p.name.toLowerCase() === n.toLowerCase()) ?? null;
}

/** The key of a sprite-sheet frame's own place: "walk:3", or with a direction "walk:3:2". */
export function frameKey(anim: string, frame: number, dir?: number): string {
  return dir === undefined || dir < 0 ? `${anim}:${frame}` : `${anim}:${frame}:${dir}`;
}

// ============================================================
// How a node's picture is drawn right now (as runtime.ts render() draws it)
// ============================================================

/** What pointAt needs to know of a node: its box, its turn, its mirrors, its frame and its sprite. */
export interface PointNode {
  /** Its box's top left (before turning) and its size. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Its angle (degrees, 0 right, 90 up), and whether anything has set it yet. */
  angle: number;
  angleUsed: boolean;
  flipX: boolean;
  flipY: boolean;
  /** Which way this copy's art faces, when it differs from its node's "Art faces". */
  facing?: number;
  /** A sprite sheet's animation and frame. */
  anim: string;
  imageIndex: number;
  /** A live 3D model: the way it last moved (it faces that way while nothing sets its angle). */
  modelDir?: number;
  /** 🎥 A live 3D model: the camera angle it's seen from now (views.ts: its room's or its own); left out, its node's. */
  viewElev?: number;
  obj: { sprite: Sprite };
}

/** How a node's picture is drawn right now. */
export interface ArtPose {
  /**
   * 'flat': turned and mirrored on the screen round its pivot (a picture, an emoji, a box, a sheet of one
   * direction). 'yaw': a 3D look that turns INSIDE its box (a live 3D model; a sprite sheet of directions, whose
   * angle picks a picture of it facing that way).
   */
  kind: 'flat' | 'yaw';
  /** flat: how far its picture is turned (degrees, counter-clockwise), and which way its art faces in its picture. */
  rot: number;
  facing: number;
  /** Mirrored left-right / upside down as drawn: -1 (1: not). */
  fx: 1 | -1;
  fy: 1 | -1;
  /** yaw: the way it faces (degrees), and its camera's height (0 side-on, 90 from straight above). */
  dir: number;
  elev: number;
  /** A sprite sheet: the animation showing, its frame, and on a sheet of directions which one (-1: none). */
  anim: string;
  col: number;
  dirIndex: number;
}

/** How a node's picture is drawn right now: turned, mirrored, its frame (as runtime.ts draws it). */
export function artPose(n: PointNode): ArtPose {
  const s = n.obj.sprite;
  const pose: ArtPose = { kind: 'flat', rot: 0, facing: 0, fx: n.flipX ? -1 : 1, fy: n.flipY ? -1 : 1, dir: 0, elev: 0, anim: '', col: 0, dirIndex: -1 };
  if (s.shape === 'model' && s.model) {
    // (a live 3D model: its box never turns; the model turns inside it, the way the game turns it)
    pose.kind = 'yaw'; pose.fx = 1; pose.fy = 1;
    pose.dir = norm(n.angleUsed ? n.angle : n.flipX ? 180 : n.modelDir ?? 0);
    pose.elev = num(n.viewElev ?? s.model.elevation, 0);
    return pose;
  }
  const sheet = s.shape === 'sheet' ? s.sheet : undefined;
  if (sheet) {
    const anim = sheet.anims.find((a) => a.name === n.anim) ?? sheet.anims[0];
    pose.anim = anim?.name ?? '';
    pose.col = Math.max(0, Math.min(Math.max(0, (anim?.frames ?? 1) - 1), Math.floor(n.imageIndex) || 0));
    if (sheet.directions > 1) {
      // (a sheet of directions: the angle picks a row, drawn unturned -- mirrored left-right only)
      const a = norm(n.angleUsed ? n.angle : 0);
      pose.kind = 'yaw'; pose.fy = 1;
      pose.dirIndex = Math.round(a / (360 / sheet.directions)) % sheet.directions;
      pose.dir = (pose.dirIndex * 360) / sheet.directions;
      pose.elev = num(sheet.source?.settings?.elevation, YAW_ELEVATION);
      return pose;
    }
    // (a sheet's art faces right: it's turned by its angle itself)
    pose.rot = n.angleUsed ? n.angle : 0;
    return pose;
  }
  pose.facing = artFacingOf(n);
  pose.rot = n.angleUsed ? n.angle - pose.facing : 0;
  return pose;
}

/**
 * A spot on a 3D look drawn facing right (direction 0), when it faces `dir` and its camera looks down from `elev`
 * degrees. Across its picture is ahead of it / behind it. Down its picture is its HEIGHT seen side-on or from ¾ (a
 * camera 30° up or lower: a hand or a head keeps its height as it turns), its SIDE seen from straight above (it
 * turns as on a map), and between them a share of each. A guess, exact from straight above and side-on -- 3D bones
 * and sockets will know better.
 */
export function yawTurn(ox: number, oy: number, dir: number, elev: number): PointSpot {
  const e = Math.max(0, Math.min(90, elev)), d = dir * DEG;
  const c = Math.cos(d), s = Math.sin(d), se = Math.sin(e * DEG);
  // (how much of "down its picture" is its side rather than its height)
  const side = Math.max(0, Math.min(1, (e - 30) / 60));
  const r = side > 0 && se > 0 ? (oy * side) / se : 0;
  return { x: ox * c + r * s, y: -ox * s * se + oy * side * c + oy * (1 - side) };
}

/**
 * Where a spot of a node's box (px from its top left, before it's turned) is drawn, from its box's top left.
 * `exact`: on a 3D look, a place given for the direction showing (not turned again).
 */
export function drawnAt(n: PointNode, pose: ArtPose, lx: number, ly: number, exact = false): PointSpot {
  const pv = pivotOf(n.obj.sprite), px = pv.x * n.w, py = pv.y * n.h;
  if (pose.kind === 'flat') {
    // mirrored round its pivot, then turned round it (counter-clockwise: as drawSprite turns it)
    const dx = (lx - px) * pose.fx, dy = (ly - py) * pose.fy;
    const a = pose.rot * DEG, c = Math.cos(a), s = Math.sin(a);
    return { x: px + dx * c + dy * s, y: py - dx * s + dy * c };
  }
  // a 3D look: turned in 3D round its box's middle (as the model turns), then mirrored round its pivot
  let x = lx, y = ly;
  if (!exact) {
    const o = yawTurn(lx - n.w / 2, ly - n.h / 2, pose.dir, pose.elev);
    x = n.w / 2 + o.x; y = n.h / 2 + o.y;
  }
  if (pose.fx < 0) x = 2 * px - x;
  return { x, y };
}

/**
 * The other way round: a place in the room as a spot of the node's box (px from its top left, unturned). On a 3D
 * look: as it's seen (unmirrored, not turned back).
 */
export function localAt(n: PointNode, rx: number, ry: number, pose: ArtPose = artPose(n)): PointSpot {
  const pv = pivotOf(n.obj.sprite), px = pv.x * n.w, py = pv.y * n.h;
  let x = rx - n.x, y = ry - n.y;
  if (pose.kind === 'flat') {
    const X = x - px, Y = y - py, a = pose.rot * DEG, c = Math.cos(a), s = Math.sin(a);
    return { x: px + (X * c - Y * s) * pose.fx, y: py + (X * s + Y * c) * pose.fy };
  }
  if (pose.fx < 0) x = 2 * px - x;
  return { x, y };
}

/** Which way its art points as it's drawn now (degrees, 0 right, 90 up): its front, mirrors and all. */
export function frontOf(n: PointNode, pose: ArtPose = artPose(n)): number {
  if (pose.kind === 'yaw') return norm(pose.fx < 0 ? 180 - pose.dir : pose.dir);
  const f = pose.facing * DEG;
  const mirrored = Math.atan2(pose.fy * Math.sin(f), pose.fx * Math.cos(f)) / DEG;
  return norm(mirrored + pose.rot);
}

/** Its angle as it's drawn: what it was set to, or -- set by nothing yet -- the way its art already points. */
export function effAngle(n: PointNode): number {
  if (n.angleUsed) return n.angle;
  const s = n.obj.sprite;
  if (s.shape === 'model') return n.flipX ? 180 : n.modelDir ?? 0;
  if (s.shape === 'sheet') return 0;
  return artFacingOf(n);
}

/** The angle that turns its art's front to `front` (degrees), with its mirrors and its "Art faces" as they are now. */
export function angleForFront(n: PointNode, front: number): number {
  const pose = artPose(n);
  if (n.obj.sprite.shape === 'model') return norm(front);
  if (pose.kind === 'yaw') return norm(pose.fx < 0 ? 180 - front : front); // (a sheet of directions)
  const f = pose.facing * DEG;
  const mirrored = Math.atan2(pose.fy * Math.sin(f), pose.fx * Math.cos(f)) / DEG;
  return norm(front - mirrored + pose.facing);
}

/** Set its angle (and that it's set: its picture turns to it from now on). */
export function setAngle(n: PointNode, a: number) { n.angle = norm(a); n.angleUsed = true; }
/** Turn it so its art's front points `front`. */
export function faceFront(n: PointNode, front: number) { setAngle(n, angleForFront(n, front)); }

// ============================================================
// 📍 Where a point is
// ============================================================

/** A point on its box as it is now (px from the box's top left, unturned), on the frame showing. */
export interface LocalPoint {
  x: number;
  y: number;
  /** A sheet of directions' own place for the direction showing: drawn where it is, not turned again. */
  exact: boolean;
  /** false: no point by that name (it's the pivot). */
  found: boolean;
}

/** A point on its box as it is now: its place on the frame showing (or the pivot for '', 'pivot', 'origin'). */
export function pointLocal(n: PointNode, name?: string, pose: ArtPose = artPose(n)): LocalPoint {
  const s = n.obj.sprite, pv = pivotOf(s);
  // (the pivot never moves on the box: it's what the picture turns round)
  const pivot: LocalPoint = { x: pv.x * n.w, y: pv.y * n.h, exact: true, found: true };
  if (isPivotName(name)) return pivot;
  const p = findPoint(s, String(name));
  if (!p) return { ...pivot, found: false };
  let at: PointSpot = p, exact = false;
  if (p.frames && pose.anim) {
    const own = pose.dirIndex >= 0 ? p.frames[frameKey(pose.anim, pose.col, pose.dirIndex)] : undefined;
    if (own) { at = own; exact = true; }
    else at = p.frames[frameKey(pose.anim, pose.col)] ?? p;
  }
  return { x: num(at.x, 0.5) * n.w, y: num(at.y, 0.5) * n.h, exact, found: true };
}

/** Where a point is in the room, and which way the node's art points there. */
export interface PlacedPoint {
  x: number;
  y: number;
  /** The way its art points as drawn (degrees, 0 right, 90 up): a shot made there flies this way. */
  angle: number;
  /** false: it has no point by that name (this is its pivot). */
  found: boolean;
}

/**
 * 📍 Where one of a node's points is in the room right now: its size, angle (against the way its art faces), its
 * mirrors, its pivot and the frame showing, exactly as it's drawn. '' (or 'pivot') is its pivot.
 */
export function pointAt(n: PointNode, name?: string): PlacedPoint {
  const pose = artPose(n), loc = pointLocal(n, name, pose);
  const at = drawnAt(n, pose, loc.x, loc.y, loc.exact);
  return { x: n.x + at.x, y: n.y + at.y, angle: frontOf(n, pose), found: loc.found };
}

/** Where a new copy's box goes (its top left) so that its pivot lands on a spot. */
export function placeFor(sprite: Sprite, w: number, h: number, at: { x: number; y: number }): { x: number; y: number } {
  const pv = pivotOf(sprite);
  return { x: at.x - pv.x * w, y: at.y - pv.y * h };
}

/** A step across a picture (px) that's `ahead` toward where its art faces and `left` to its left. */
function stepOnArt(pose: ArtPose, ahead: number, left: number): PointSpot {
  const f = (pose.kind === 'flat' ? pose.facing : 0) * DEG;
  return { x: Math.cos(f) * ahead - Math.sin(f) * left, y: -Math.sin(f) * ahead - Math.cos(f) * left };
}

// ============================================================
// 🖌 Turning a drawing round its pivot (drawSprite) -- and a mark of each point while playing (🐞)
// ============================================================

/** What turnArt needs of a canvas. */
export interface Turnable {
  translate(x: number, y: number): void;
  rotate(a: number): void;
  scale(x: number, y: number): void;
}

/**
 * Turn and mirror the canvas round a sprite's pivot (drawSprite does this, then draws it unturned): `angle`
 * degrees counter-clockwise, as GameMaker turns. A sprite with no pivot of its own turns round its middle -- just as
 * everything did before pivots.
 */
export function turnArt(ctx: Turnable, sprite: Sprite, x: number, y: number, w: number, h: number, angle: number, flipX: boolean, flipY: boolean) {
  const pv = pivotOf(sprite), px = x + pv.x * w, py = y + pv.y * h;
  ctx.translate(px, py);
  ctx.rotate((-angle * Math.PI) / 180);
  ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
  ctx.translate(-px, -py);
}

/** Point colours, one each (the editor's dots and the game's 🐞 marks). */
export const POINT_COLOURS = ['#ff5a6a', '#4da3ff', '#3ccf7a', '#ffb347', '#c08bff', '#40e0d0', '#ff8fd0', '#e6e8ee'];

/** 🐞 A node's pivot (a yellow cross) and its points (a dot each, named) where they are, over the game. */
export function drawPointMarks(ctx: CanvasRenderingContext2D, n: PointNode, size = 1) {
  const list = pointsOf(n.obj.sprite);
  const pv = pointAt(n, '');
  ctx.save();
  ctx.lineWidth = 1.5 * size;
  ctx.strokeStyle = '#ffd34d';
  ctx.beginPath();
  ctx.moveTo(pv.x - 6 * size, pv.y); ctx.lineTo(pv.x + 6 * size, pv.y);
  ctx.moveTo(pv.x, pv.y - 6 * size); ctx.lineTo(pv.x, pv.y + 6 * size);
  ctx.stroke();
  ctx.font = `${10 * size}px system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  list.forEach((p, i) => {
    const at = pointAt(n, p.name);
    ctx.fillStyle = POINT_COLOURS[i % POINT_COLOURS.length];
    ctx.beginPath(); ctx.arc(at.x, at.y, 3 * size, 0, Math.PI * 2); ctx.fill();
    ctx.fillText(p.name, at.x + 5 * size, at.y);
  });
  ctx.restore();
}

// ============================================================
// 🔗 RIDING: a copy kept on another's point (a turret on its hull)
// ============================================================

/** How a rider rides (kept on it while it rides: GameInstance.attachAt). */
export interface AttachAt {
  /** The point of what it rides on that it sits on ('': its pivot). */
  point: string;
  /** Moved from there: px ahead of its front, px to its left -- on its picture, so turned and mirrored with it. */
  ahead: number;
  left: number;
  /** It grows and shrinks with what it rides on (and so do `ahead` / `left`). */
  scale: boolean;
  /** Drawn just above it, just below it, or by its own layer. */
  draw: 'above' | 'below' | 'layer';
  /** Turning with it: its front against the parent's (degrees), and whether it's mirrored against it. */
  rel: number;
  relFx: boolean;
  relFy: boolean;
  /** (the parent's size as it got on, and last frame: how much it has grown) */
  pw0: number;
  ph0: number;
  lastW: number;
  lastH: number;
  /** Following: how fast it turns back (degrees a frame at 60 a second), and the game time it last turned. */
  turnSpeed: number;
  stepped: number;
}

/** What `self.attachTo(Hull, { … })` can say. Everything can be left out. */
export interface AttachOptions {
  /** The point it rides on ('' or left out: its pivot). */
  point?: string;
  /** true / 'with' (the default): turns and mirrors with it; false / 'own': its own aim only (a turret that aims by
   *  itself); 'follow': with it until something aims it, back to it `back` seconds after. */
  turn?: boolean | 'with' | 'own' | 'follow';
  /** Grows and shrinks with it (true, the default). */
  scale?: boolean;
  /** 'above' (the default): drawn just over it; 'below': just under it; 'layer': by its own layer. */
  draw?: 'above' | 'below' | 'layer';
  /** Destroyed with it (true, the default); false: let go. */
  dies?: boolean;
  /** Moved from the point: px ahead of its front, px to its left (both turn with it). */
  ahead?: number;
  left?: number;
  /** 'follow': seconds after it was last aimed before it turns back (1.5; 0: stays aimed). */
  back?: number;
  /** Turning with it: its turn against it (degrees). Left out: the turn it has now. */
  angle?: number;
  /** 'follow': how fast it turns back, degrees a frame (18). */
  turnSpeed?: number;
}

/**
 * Something that can ride, hang by a joint, or be ridden: a node with speeds, a layer and these fields
 * (GameInstance has them all: runtime.ts). `attachMode` … `attachDies` are the old 🔗 Ride on block's: riding on a
 * point uses them the same way.
 */
export interface Rider extends PointNode {
  alive: boolean;
  hspeed: number;
  vspeed: number;
  xprevious: number;
  yprevious: number;
  layer: number;
  /** What it rides on (null: nothing). */
  attachedTo: Rider | null;
  /** How it rides (null: the old way, x px ahead of its middle -- runtime.ts places those). */
  attachAt: AttachAt | null;
  attachMode: 'own' | 'with' | 'follow';
  attachLock: boolean;
  attachBack: number;
  attachAimed: number;
  attachSet: number | null;
  attachDies: boolean;
  /** Its joint (null: none). */
  joint: Joint | null;
  destroy(): void;
}

/** What it's on: what it rides on, or hangs from. */
const upOf = (i: Rider): Rider | null => i.attachedTo ?? i.joint?.to ?? null;

/** Does going up from `from` (what it rides on, what it hangs from…) reach `to`? (No rings: nothing rides on itself.) */
export function leadsTo(from: Rider | null, to: Rider): boolean {
  for (let p = from, n = 0; p && n < 1000; p = upOf(p), n++) if (p === to) return true;
  return false;
}

/** 'with', 'own' or 'follow' from what the code said. */
function modeOf(turn: AttachOptions['turn']): 'own' | 'with' | 'follow' {
  if (turn === false || turn === 'own') return 'own';
  if (turn === 'follow') return 'follow';
  return 'with';
}

/**
 * 🔗 Put `child` on `parent`'s point and keep it there (the options way of self.attachTo). Riding again on what it
 * already rides on (a block in "Every frame") keeps how it got on -- its turn against it, how much it has grown.
 * false: it can't (itself, or something that rides on it).
 */
export function rideOn(child: Rider, parent: Rider, opts: AttachOptions = {}, time = 0): boolean {
  if (!parent || parent === child || leadsTo(parent, child)) return false;
  opts = opts ?? {};
  const was = child.attachedTo === parent ? child.attachAt : null;
  // (riding and hanging by a joint are two ways of being on something: one at a time)
  child.joint = null;
  child.attachedTo = parent;
  child.attachDies = opts.dies !== false;
  child.attachMode = modeOf(opts.turn);
  child.attachBack = Math.max(0, num(opts.back, 1.5));
  if (!was) { child.attachAimed = -Infinity; child.attachSet = null; }
  const pp = artPose(parent), sp = pp.fx * pp.fy;
  const given = opts.angle !== undefined && Number.isFinite(Number(opts.angle));
  child.attachAt = {
    point: String(opts.point ?? ''),
    ahead: num(opts.ahead, 0),
    left: num(opts.left, 0),
    scale: opts.scale !== false,
    draw: opts.draw === 'below' || opts.draw === 'layer' ? opts.draw : 'above',
    rel: given ? Number(opts.angle) : was ? was.rel : wrap180(sp * (frontOf(child) - frontOf(parent, pp))),
    relFx: was ? was.relFx : child.flipX !== parent.flipX,
    relFy: was ? was.relFy : child.flipY !== parent.flipY,
    pw0: was?.pw0 ?? parent.w,
    ph0: was?.ph0 ?? parent.h,
    lastW: was?.lastW ?? parent.w,
    lastH: was?.lastH ?? parent.h,
    turnSpeed: Math.max(0, num(opts.turnSpeed, FOLLOW_TURN)),
    stepped: was?.stepped ?? -Infinity,
  };
  child.hspeed = child.vspeed = 0;
  placeRider(child, time, 0);
  return true;
}

/**
 * 🔗 Put a rider where it rides: on its point (on the frame showing), moved ahead / left, grown with it, its own
 * pivot there -- and turned: with it, by its own aim, or following it. Once a frame (updateAttachments).
 */
export function placeRider(child: Rider, time = 0, dt = 0): void {
  const P = child.attachedTo, L = child.attachAt;
  if (!P || !L) return;
  // ⤢ it grows and shrinks with what it rides on (its own size changes stay its own)
  if (L.scale) {
    if (L.lastW > 0 && P.w !== L.lastW) child.w *= P.w / L.lastW;
    if (L.lastH > 0 && P.h !== L.lastH) child.h *= P.h / L.lastH;
  }
  L.lastW = P.w; L.lastH = P.h;
  // 📍 the spot: its point, then the step ahead / left (grown with it), turned and mirrored as it's drawn
  const pose = artPose(P), loc = pointLocal(P, L.point, pose);
  const base = drawnAt(P, pose, loc.x, loc.y, loc.exact);
  let ox = 0, oy = 0;
  if (L.ahead || L.left) {
    const kx = L.scale && L.pw0 > 0 ? P.w / L.pw0 : 1, ky = L.scale && L.ph0 > 0 ? P.h / L.ph0 : 1;
    const step = stepOnArt(pose, L.ahead, L.left);
    const o0 = drawnAt(P, pose, 0, 0), o1 = drawnAt(P, pose, step.x * kx, step.y * ky);
    ox = o1.x - o0.x; oy = o1.y - o0.y;
  }
  // its own pivot goes there (it turns round it, so it stays there whatever its angle)
  const at = placeFor(child.obj.sprite, child.w, child.h, { x: P.x + base.x + ox, y: P.y + base.y + oy });
  child.x = at.x; child.y = at.y;
  child.hspeed = child.vspeed = 0;
  // 🔄 its turn: its own aim, with it (mirrored with it too), or following it
  if (child.attachMode === 'own' && !child.attachLock) return;
  const want = frontOf(P, pose) + pose.fx * pose.fy * L.rel;
  if (child.attachMode === 'with') { child.flipX = P.flipX !== L.relFx; child.flipY = P.flipY !== L.relFy; }
  if (child.attachMode === 'with' || child.attachLock) { faceFront(child, want); child.attachSet = child.angle; return; }
  // 'follow': with it, until something else aims it (a stick, Face the finger); back to it `attachBack` seconds
  // after that stops (0: stays aimed) -- as the old riders do
  if (dt <= 0 || L.stepped === time) return;
  L.stepped = time;
  const now = effAngle(child), target = angleForFront(child, want);
  if (child.attachSet !== null && Math.abs(wrap180(now - child.attachSet)) > 0.01) child.attachAimed = time;
  const back = child.attachSet === null || child.attachAimed === -Infinity || (child.attachBack > 0 && time - child.attachAimed >= child.attachBack);
  if (back) {
    const d = wrap180(target - now), most = L.turnSpeed * dt * 60;
    setAngle(child, now + Math.sign(d) * Math.min(Math.abs(d), most));
  }
  child.attachSet = effAngle(child);
}

/**
 * 🖌 The order to draw them in: by layer (as always), and then a rider that's drawn just above (or just below) what
 * it rides on goes right after (or right before) it, whatever layer it's on.
 */
export function drawOrder<T extends { layer: number; attachedTo: unknown; attachAt: AttachAt | null }>(list: T[]): T[] {
  const sorted = list.some((i) => i.layer) ? list.slice().sort((a, b) => a.layer - b.layer) : list;
  let any = false;
  for (const i of list) if (i.attachedTo && i.attachAt && i.attachAt.draw !== 'layer') { any = true; break; }
  if (!any) return sorted;
  const here = new Set<unknown>(list);
  const tied = (i: T) => !!(i.attachedTo && i.attachAt && i.attachAt.draw !== 'layer' && here.has(i.attachedTo));
  const above = new Map<unknown, T[]>(), below = new Map<unknown, T[]>();
  for (const i of sorted) {
    if (!tied(i)) continue;
    const m = i.attachAt!.draw === 'below' ? below : above;
    const l = m.get(i.attachedTo);
    if (l) l.push(i); else m.set(i.attachedTo, [i]);
  }
  const out: T[] = [];
  const put = (i: T, depth: number) => {
    if (depth > 64) return;
    for (const b of below.get(i) ?? []) put(b, depth + 1);
    out.push(i);
    for (const a of above.get(i) ?? []) put(a, depth + 1);
  };
  for (const i of sorted) if (!tied(i)) put(i, 0);
  return out;
}

// ============================================================
// 🪢 JOINTS: a pin, a rope, a spring (kept apart from riding)
// ============================================================

/** A joint, kept on the node that hangs by it (GameInstance.joint). */
export interface Joint {
  /** What it hangs from. */
  to: Rider;
  /** 'pin': always at its length, swinging round the point; 'rope': never further than its length (slack inside
   *  it); 'spring': pulled back to its place, settling there. */
  kind: 'pin' | 'rope' | 'spring';
  /** The point of what it hangs from ('': its pivot). */
  point: string;
  /** How long (px). */
  length: number;
  /** A spring: how hard it pulls back (0..1), and how fast it settles (0..1). */
  stiffness: number;
  damping: number;
  /** A pin or a rope: how fast it slows by itself (0..1; 0 keeps going: a top-down trailer wants a little). */
  friction: number;
  /** Its turn: 'away' hangs from the point (its art pointing away from it), 'toward' is towed (its art pointing at
   *  it), 'with' turns (and mirrors) with what it hangs from; '': its own. */
  turn: '' | 'away' | 'toward' | 'with';
  /** Destroyed with what it hangs from (false: let go -- it falls). */
  dies: boolean;
  /** (a spring: its place, px on the parent's picture from the point, and the parent's size then) */
  rest: PointSpot;
  pw0: number;
  ph0: number;
  /** (turning with it: its front and mirrors against the parent's) */
  rel: number;
  relFx: boolean;
  relFy: boolean;
}

/** What `self.joinTo(Ball, { … })` can say. Everything can be left out. */
export interface JoinOptions {
  /** 'rope' (the default), 'pin' or 'spring'. */
  kind?: 'pin' | 'rope' | 'spring';
  /** The point it hangs from ('': its pivot). */
  point?: string;
  /** px; left out: how far it is now. */
  length?: number | string;
  /** A spring: 0..1 (0.1). */
  stiffness?: number;
  /** A spring: 0..1 (0.1). */
  damping?: number;
  /** A pin or a rope: 0..1 (0). */
  friction?: number;
  /** 'away' (hanging), 'toward' (towed), 'with' (turning with it); true: 'away' for a pin or a rope, 'with' for a
   *  spring; false or left out: its own. */
  turn?: boolean | '' | 'away' | 'toward' | 'with';
  /** Destroyed with it (false, the default: let go). */
  dies?: boolean;
}

/**
 * 🪢 Join `child` to `parent`'s point by a pin, a rope or a spring (self.joinTo). Joining again with the same kind
 * and point (a block in "Every frame") keeps its length and place. false: it can't (itself, or something on it).
 */
export function joinOn(child: Rider, parent: Rider, opts: JoinOptions = {}): boolean {
  if (!parent || parent === child || leadsTo(parent, child)) return false;
  opts = opts ?? {};
  const kind = opts.kind === 'pin' || opts.kind === 'spring' ? opts.kind : 'rope';
  const point = String(opts.point ?? '');
  const j0 = child.joint;
  const was = j0 && j0.to === parent && j0.kind === kind && j0.point === point ? j0 : null;
  // (riding and a joint: one at a time)
  child.attachedTo = null; child.attachAt = null;
  const pose = artPose(parent), loc = pointLocal(parent, point, pose);
  const a = drawnAt(parent, pose, loc.x, loc.y, loc.exact);
  const pv = pivotOf(child.obj.sprite), cx = child.x + pv.x * child.w, cy = child.y + pv.y * child.h;
  const length = opts.length !== undefined && opts.length !== '' && Number.isFinite(Number(opts.length))
    ? Math.max(0, Number(opts.length)) : was ? was.length : Math.hypot(cx - (parent.x + a.x), cy - (parent.y + a.y));
  // (a spring's place: where it is now -- a step across the parent's picture from the point, so it turns and mirrors
  // with it; on a 3D look, a step as it's seen)
  const here = localAt(parent, cx, cy, pose);
  const rest = pose.kind === 'flat' ? { x: here.x - loc.x, y: here.y - loc.y } : { x: cx - (parent.x + a.x), y: cy - (parent.y + a.y) };
  const t = opts.turn;
  const turn: Joint['turn'] = t === true ? (kind === 'spring' ? 'with' : 'away') : t === 'away' || t === 'toward' || t === 'with' ? t : '';
  const sp = pose.fx * pose.fy;
  child.joint = {
    to: parent, kind, point, length,
    stiffness: clamp01(num(opts.stiffness, 0.1)),
    damping: clamp01(num(opts.damping, 0.1)),
    friction: clamp01(num(opts.friction, 0)),
    turn, dies: opts.dies === true,
    rest: was ? was.rest : rest,
    pw0: was?.pw0 ?? parent.w,
    ph0: was?.ph0 ?? parent.h,
    rel: was ? was.rel : wrap180(sp * (frontOf(child) - frontOf(parent, pose))),
    relFx: was ? was.relFx : child.flipX !== parent.flipX,
    relFy: was ? was.relFy : child.flipY !== parent.flipY,
  };
  return true;
}

/**
 * 🪢 A joint's frame (after everything has moved): a pin or a taut rope pulls it onto its circle round the point
 * (its speed then is how far it really went, so it swings on instead of bouncing off); a spring pulls its speed
 * toward its place and slows it, so it settles there. Then its turn: with what it hangs from, hanging from the point
 * (its art pointing away from it), or towed (pointing at it).
 */
export function stepJoint(child: Rider, dt: number): void {
  const J = child.joint;
  if (!J) return;
  const P = J.to, f = dt * 60, pose = artPose(P), loc = pointLocal(P, J.point, pose);
  const a = drawnAt(P, pose, loc.x, loc.y, loc.exact), ax = P.x + a.x, ay = P.y + a.y;
  const pv = pivotOf(child.obj.sprite);
  const cx = child.x + pv.x * child.w, cy = child.y + pv.y * child.h;
  if (J.kind === 'spring') {
    // its place, grown with what it hangs from
    const kx = J.pw0 > 0 ? P.w / J.pw0 : 1, ky = J.ph0 > 0 ? P.h / J.ph0 : 1;
    let tx: number, ty: number;
    if (pose.kind === 'flat') { const t = drawnAt(P, pose, loc.x + J.rest.x * kx, loc.y + J.rest.y * ky); tx = P.x + t.x; ty = P.y + t.y; }
    else { tx = ax + J.rest.x * kx; ty = ay + J.rest.y * ky; }
    if (f > 0) {
      child.hspeed += (tx - cx) * J.stiffness * f;
      child.vspeed += (ty - cy) * J.stiffness * f;
      const keep = Math.pow(1 - J.damping, f);
      child.hspeed *= keep; child.vspeed *= keep;
    }
  } else {
    const dx = cx - ax, dy = cy - ay, d = Math.hypot(dx, dy);
    if (J.kind === 'pin' || d > J.length) {
      // (onto its circle round the point -- straight under it, if it's right on it)
      const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : 1;
      child.x += ax + nx * J.length - cx;
      child.y += ay + ny * J.length - cy;
      if (f > 0) { child.hspeed = (child.x - child.xprevious) / f; child.vspeed = (child.y - child.yprevious) / f; }
    }
    if (J.friction > 0 && f > 0) { const keep = Math.pow(1 - J.friction, f); child.hspeed *= keep; child.vspeed *= keep; }
  }
  // its turn
  if (J.turn === 'with') {
    child.flipX = P.flipX !== J.relFx; child.flipY = P.flipY !== J.relFy;
    faceFront(child, frontOf(P, pose) + pose.fx * pose.fy * J.rel);
  } else if (J.turn) {
    const dx = child.x + pv.x * child.w - ax, dy = child.y + pv.y * child.h - ay;
    if (dx || dy) { const away = Math.atan2(-dy, dx) / DEG; faceFront(child, J.turn === 'toward' ? away + 180 : away); }
  }
}

// ============================================================
// Every frame
// ============================================================

/**
 * 🔗🪢 Every frame, after everything has moved and before drawing: each rider on a point placed on it, each joint
 * pulled -- what they're on first (so a rider on a rider on a hull is where it is this frame). What they're on is
 * gone: destroyed with it, or let go; left behind in another room: let go. (The old 🔗 Ride on block's riders --
 * no attachAt -- are runtime.ts's own, placed just before this.)
 */
export function updateAttachments(list: readonly Rider[], time: number, dt: number): void {
  let any = false;
  for (const i of list) if ((i.attachedTo && i.attachAt) || i.joint) { any = true; break; }
  if (!any) return;
  const here = new Set<Rider>(list);
  const depth = new Map<Rider, number>();
  const depthOf = (i: Rider) => {
    let d = depth.get(i);
    if (d !== undefined) return d;
    d = 0;
    for (let p = upOf(i); p && d < 64; p = upOf(p)) d++;
    depth.set(i, d);
    return d;
  };
  const todo = list.filter((i) => (i.attachedTo && i.attachAt) || i.joint).sort((a, b) => depthOf(a) - depthOf(b));
  for (const i of todo) {
    if (!i.alive) continue;
    if (i.attachedTo && i.attachAt) {
      const to = i.attachedTo;
      if (!to.alive || !here.has(to)) {
        const dies = !to.alive && i.attachDies;
        i.attachedTo = null; i.attachAt = null;
        if (dies) i.destroy();
        continue;
      }
      placeRider(i, time, dt);
    } else if (i.joint) {
      const to = i.joint.to;
      if (!to.alive || !here.has(to)) {
        const dies = !to.alive && i.joint.dies;
        i.joint = null;
        if (dies) i.destroy();
        continue;
      }
      stepJoint(i, dt);
    }
  }
}
