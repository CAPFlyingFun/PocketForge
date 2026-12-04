// camera3d.ts
// ------------------------------------------------------------
// 🎥 A ROOM'S 3D CAMERAS (Joshua, 2026-12-03: "We should at least set up 3D cameras 🎥 (like 1st person, 3rd
// person/follow, chase, drone, cinematic, etc…)… simple x/y/z controls like the animator editor so you can place like
// static cameras in the room that looks/tracks at nodes, fixed at an angle, lock it relative to a node"; "let's get a
// 3D camera system working before adding a lot of stuff"). The first step: 📍 Static (fixed, tracking a node, or riding
// along with one), 🧍 Third person, 👁 First person, 🔄 Orbit. (Chase, drone, cinematic and blends: next.)
// v2.5.2 (Galaxy Defenders' first person, Joshua 2026-12-03): 👁 at a person's 🦴 head bone in a room of real 3D models.
//
// Pure: where a camera is and where it looks, from the camera and what it's on -- the game (runtime.ts draw3d) and the
// editor's 🧊 3D view ("🎥 Look through") ask the same. A room in 3D draws x across, y into the room, z up; the 3D
// scene (scene3d.ts) has them as X = x, Y = z, Z = y.
// Its numbers' defaults are GAME TUNING.
// ------------------------------------------------------------
import type { Camera3D, Room } from './types';

export type Camera3DKind = Camera3D['kind'];

/** The kinds, as the editor offers them. */
export const CAMERA3D_KINDS: readonly { kind: Camera3DKind; icon: string; label: string; about: string }[] = [
  { kind: 'static', icon: '📍', label: 'Static', about: 'Stands in the room: at a fixed angle, turning to track a node, or riding along with one.' },
  { kind: 'third', icon: '🧍', label: 'Third person', about: 'Behind and above a node, turning with it.' },
  { kind: 'first', icon: '👁', label: 'First person', about: 'At a node’s eyes, looking where it faces.' },
  { kind: 'orbit', icon: '🔄', label: 'Orbit', about: 'Circles round a node (or the room’s middle) by a turn, a tilt and a distance.' },
];
export const kindOf = (k: Camera3DKind) => CAMERA3D_KINDS.find((x) => x.kind === k) ?? CAMERA3D_KINDS[0];

/** A static camera's looks. */
export const CAMERA3D_LOOKS: readonly { look: NonNullable<Camera3D['look']>; label: string }[] = [
  { look: 'fixed', label: '📐 Fixed angle' },
  { look: 'track', label: '🎯 Track a node' },
  { look: 'ride', label: '🔗 Ride with a node' },
];

/** Each kind's numbers when left out (GAME TUNING). */
export const CAM3D_DEFAULT = {
  static: { z: 160, yaw: 0, pitch: 20, roll: 0, fov: 50, smooth: 0, ox: 0, oy: -160, oz: 120 },
  third: { yaw: 0, pitch: 0, distance: 220, height: 120, fov: 55, smooth: 0.85, ox: 0, oy: 0, oz: 0 },
  first: { yaw: 0, pitch: 0, eye: 0.85, fov: 70, smooth: 0.5, ox: 0, oy: 0, oz: 0, eyeAhead: 7.5, eyeUp: 5.1 },
  orbit: { yaw: 0, pitch: 40, distance: 520, fov: 45, smooth: 0.85 },
} as const;

/** A camera's number, or its kind's default. */
export function camNum(cam: Camera3D, key: 'x' | 'y' | 'z' | 'yaw' | 'pitch' | 'roll' | 'ox' | 'oy' | 'oz' | 'distance' | 'height' | 'eye' | 'fov' | 'smooth' | 'eyeAhead' | 'eyeUp'): number {
  const v = cam[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const d = CAM3D_DEFAULT[cam.kind] as Record<string, number>;
  return d?.[key] ?? 0;
}

/** What a camera is on, as the game (or the editor) has it now: its middle on the floor, its feet's height, how tall it
 *  is, and where it faces (degrees: 0 east, 90 north -- up the room -- as a node's angle). */
export interface Cam3DSubject {
  x: number; y: number; z: number; h: number; facing: number;
  /** 🦴 Its head bone, where it is now in the 3D scene (X, Y up, Z) -- a person standing in a 3D room as a real model. */
  head?: { x: number; y: number; z: number } | null;
  /** 🧍 How far the player tips the view down (+) or up (-) from the camera's own tilt, degrees (Human controls' right
   *  stick: first and third person; with it, `facing` is where the player looks). */
  lookPitch?: number;
}
/** How tall a person a node's box stands for (m): a camera's centimetres (eyes ahead, up) are its share of the box. */
export const PERSON_METRES = 1.7;

/** Where a camera is and what it looks at -- in the 3D scene's own X (room x), Y (up), Z (room y) -- its roll and lens. */
export interface Cam3DPose { px: number; py: number; pz: number; tx: number; ty: number; tz: number; roll: number; fov: number }

const RAD = Math.PI / 180;
/** The way a yaw / pitch looks (yaw 0 north -- into the room, the 3D scene's -Z; pitch down). */
function lookWay(yaw: number, pitch: number): [number, number, number] {
  const y = yaw * RAD, p = pitch * RAD;
  return [Math.sin(y) * Math.cos(p), -Math.sin(p), -Math.cos(y) * Math.cos(p)];
}
/** A node facing `deg` (0 east, 90 north), as a camera's yaw (0 north, 90 east). */
export const yawOfFacing = (deg: number) => 90 - deg;

/**
 * 🎥 Where a camera is and where it looks. `s`: what it's on (its node), null when it has none or the node isn't there --
 * a camera that needs one then looks from where it stands (static), or at the room's middle (the rest).
 */
export function cameraPose(cam: Camera3D, s: Cam3DSubject | null, mid: { x: number; y: number }): Cam3DPose {
  const fov = Math.max(15, Math.min(120, camNum(cam, 'fov')));
  const roll = camNum(cam, 'roll');
  const pose = (px: number, py: number, pz: number, tx: number, ty: number, tz: number): Cam3DPose => ({ px, py, pz, tx, ty, tz, roll, fov });
  const ahead = (px: number, py: number, pz: number, yaw: number, pitch: number) => { const [a, b, c] = lookWay(yaw, Math.max(-89, Math.min(89, pitch))); return pose(px, py, pz, px + a * 100, py + b * 100, pz + c * 100); };
  /** (a node's frame: its right, its forward, and up -- in the scene's X, Z) */
  const frame = (sub: Cam3DSubject) => {
    const yaw = yawOfFacing(sub.facing) * RAD;
    return { fx: Math.sin(yaw), fz: -Math.cos(yaw), rx: Math.cos(yaw), rz: Math.sin(yaw) };
  };
  if (cam.kind === 'static') {
    const look = cam.look ?? 'fixed';
    if (look === 'ride' && s) {
      const f = frame(s), ox = camNum(cam, 'ox'), oy = camNum(cam, 'oy'), oz = camNum(cam, 'oz');
      return ahead(s.x + f.rx * ox + f.fx * oy, s.z + oz, s.y + f.rz * ox + f.fz * oy, yawOfFacing(s.facing) + camNum(cam, 'yaw'), camNum(cam, 'pitch'));
    }
    const px = cam.x ?? mid.x, pz = cam.y ?? mid.y, py = camNum(cam, 'z');
    if (look === 'track' && s) return pose(px, py, pz, s.x, s.z + s.h * 0.5, s.y);
    return ahead(px, py, pz, camNum(cam, 'yaw'), camNum(cam, 'pitch'));
  }
  if (cam.kind === 'first') {
    if (!s) return ahead(mid.x, 80, mid.y, camNum(cam, 'yaw'), camNum(cam, 'pitch'));
    const f = frame(s), ox = camNum(cam, 'ox'), oy = camNum(cam, 'oy'), oz = camNum(cam, 'oz');
    if (s.head && cam.bone !== 'off') {
      // 🦴 AT ITS HEAD BONE (GDM: the camera fixed at her eyes, 7.5 cm ahead of the base of her skull and 5.1 cm above
      // it, along her face and her head's own up -- her head held to look where the camera looks): looking where it faces
      // and the camera's own turn and tilt say; its eyes ahead and up along that look, then its offsets as it faces
      const yaw = yawOfFacing(s.facing) + camNum(cam, 'yaw'), pitch = Math.max(-89, Math.min(89, camNum(cam, 'pitch') + (s.lookPitch ?? 0)));
      const [lx, ly, lz] = lookWay(yaw, pitch);
      const yr = yaw * RAD, pr = pitch * RAD, ux = Math.sin(yr) * Math.sin(pr), uy = Math.cos(pr), uz = -Math.cos(yr) * Math.sin(pr);
      const cm = s.h / (PERSON_METRES * 100), a = camNum(cam, 'eyeAhead') * cm, u = camNum(cam, 'eyeUp') * cm;
      return ahead(s.head.x + lx * a + ux * u + f.rx * ox + f.fx * oy, s.head.y + ly * a + uy * u + oz, s.head.z + lz * a + uz * u + f.rz * ox + f.fz * oy, yaw, pitch);
    }
    const eye = s.z + s.h * Math.max(0, Math.min(2, camNum(cam, 'eye'))) + oz;
    return ahead(s.x + f.rx * ox + f.fx * oy, eye, s.y + f.rz * ox + f.fz * oy, yawOfFacing(s.facing) + camNum(cam, 'yaw'), camNum(cam, 'pitch') + (s.lookPitch ?? 0));
  }
  if (cam.kind === 'third') {
    const sub = s ?? { x: mid.x, y: mid.y, z: 0, h: 60, facing: 90 };
    const yaw = (yawOfFacing(sub.facing) + camNum(cam, 'yaw')) * RAD, d = Math.max(10, camNum(cam, 'distance'));
    const fx = Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = Math.sin(yaw);
    const ox = camNum(cam, 'ox'), oz = camNum(cam, 'oz');
    // (looks at the node's upper half, lifted by its tilt: a pitch up looks over it, down at its feet)
    const tx = sub.x + rx * ox, tz = sub.y + rz * ox, ty = sub.z + sub.h * 0.6 + oz - Math.tan(Math.max(-60, Math.min(60, camNum(cam, 'pitch') + (sub.lookPitch ?? 0))) * RAD) * d;
    return pose(tx - fx * d, sub.z + camNum(cam, 'height') + oz, tz - fz * d, tx, ty, tz);
  }
  // 🔄 orbit (scene3d.ts aim's way)
  const t = s ? { x: s.x, y: s.y, z: s.z + s.h * 0.5 } : { x: mid.x, y: mid.y, z: 0 };
  const yaw = camNum(cam, 'yaw') * RAD, pitch = Math.max(5, Math.min(89, camNum(cam, 'pitch'))) * RAD, d = Math.max(20, camNum(cam, 'distance'));
  return pose(t.x - Math.sin(yaw) * Math.cos(pitch) * d, t.z + Math.sin(pitch) * d, t.y + Math.cos(yaw) * Math.cos(pitch) * d, t.x, t.z, t.y);
}

/** The yaw a pose looks from (as View3D.yaw: a live model's picture is turned by it). */
export function poseYaw(p: Cam3DPose): number {
  return Math.atan2(-(p.px - p.tx), p.pz - p.tz) / RAD;
}

/** A pose eased toward another: `k` of the way (1: there). */
export function easePose(from: Cam3DPose, to: Cam3DPose, k: number): Cam3DPose {
  const m = (a: number, b: number) => a + (b - a) * k;
  return { px: m(from.px, to.px), py: m(from.py, to.py), pz: m(from.pz, to.pz), tx: m(from.tx, to.tx), ty: m(from.ty, to.ty), tz: m(from.tz, to.tz), roll: m(from.roll, to.roll), fov: m(from.fov, to.fov) };
}

/** The camera a room starts on (its start camera, or its first), or null when it has none. */
export function startCamera(room: Room | undefined): Camera3D | null {
  const list = room?.cameras3d ?? [];
  return list.find((c) => c.id === room?.startCamera3d) ?? list[0] ?? null;
}

/** Whether a camera needs a node to be on. */
export const needsNode = (cam: Camera3D) => cam.kind !== 'static' ? cam.kind !== 'orbit' : cam.look === 'track' || cam.look === 'ride';

/** A new camera of a kind, named after the ones there are, placed at the room's south edge looking in. */
export function newCamera3d(room: Room, kind: Camera3DKind, id: string, roomW: number, roomH: number, node?: string): Camera3D {
  const used = new Set((room.cameras3d ?? []).map((c) => c.name));
  let n = (room.cameras3d?.length ?? 0) + 1;
  while (used.has(`Camera ${n}`)) n++;
  const cam: Camera3D = { id, name: `Camera ${n}`, kind };
  if (kind === 'static') { cam.x = Math.round(roomW / 2); cam.y = Math.round(roomH - 20); cam.z = 160; cam.yaw = 0; cam.pitch = 20; cam.look = 'fixed'; }
  if (kind !== 'static' && node) cam.node = node;
  return cam;
}
