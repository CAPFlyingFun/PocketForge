// editor/scene3dView.ts
// ------------------------------------------------------------
// 🎬 The editor's 3D view of the room being edited: the same 3D scene the game
// draws (scene3d.ts) over the 2D scene, to look round -- drag to turn round it
// and tilt, pinch or the mouse wheel to come closer, two fingers to move. It
// starts where the room's 3D camera is (Room ⋯ › 🎬 3D…); ✔ Keep this view
// saves where you've turned it to as the room's camera.
// 🎥 LOOK THROUGH (camera3d.ts): the room seen by one of its 3D cameras, its nodes where they're placed (a node faces
// east, or its copy's own turn), as its settings change; a drag goes back to looking round.
// ------------------------------------------------------------
import { drawSprite } from '../runtime';
import { Scene3D, view3dOf, type Item3D, type View3D } from '../scene3d';
import { groundAt, tileDefs } from '../tiles';
import { startZ } from '../placement';
import { terrainHeight } from '../terrain';
import { h, toast } from '../ui';
import { changed, editRoom, state } from './state';
import { cameraPose, kindOf, type Cam3DSubject } from '../camera3d';
import type { Room } from '../types';

let open: { s3: Scene3D; el: HTMLElement; view: View3D; raf: number; bar: HTMLElement } | null = null;
/** 🎥 The camera the view is seen through (its id), or null: looking round. */
let through: string | null = null;

export const is3dViewOpen = () => !!open;
/** 🎥 The camera the 3D view is seen through, if any. */
export const throughId = () => through;
/** 🎥 See the 3D view through a camera of the room being edited (null: look round again). */
export function lookThrough(id: string | null) { through = id; showBar(); }

/** What a camera is on, in the editor: its node's copy here ('@player': the first playable one's), as placed. */
function subjectOf(room: Room, node: string | undefined, wall: number): { s: Cam3DSubject; id: string } | null {
  if (!node) return null;
  const p = state.project;
  const obj = node === '@player' ? p.objects.find((o) => o.playable && room.scene.some((i) => i.objectId === o.id)) : p.objects.find((o) => o.name === node);
  const inst = obj && room.scene.find((i) => i.objectId === obj.id);
  if (!obj || !inst) return null;
  const w = obj.sprite.w * (inst.sx ?? 1), h = obj.sprite.h * (inst.sy ?? 1);
  const x = inst.x + w / 2, y = inst.y + h / 2;
  const z = Math.max(terrainHeight(room.terrain, x, y), groundAt(room.tiles, tileDefs(p.tiles), x, y, wall));
  return { s: { x, y, z, h, facing: inst.own?.angle ?? 0 }, id: inst.id };
}
/** (the bar under the view: looking round, or through a camera) */
function showBar() {
  if (!open) return;
  const cam = through ? editRoom().cameras3d?.find((c) => c.id === through) : undefined;
  if (through && !cam) through = null;
  open.bar.replaceChildren(...(cam
    ? [h('span', null, `🎥 Through ${kindOf(cam.kind).icon} ${cam.name} · its settings change it as you go`),
      h('button', { class: 'btn small', 'data-role': 'through-off', onclick: () => lookThrough(null) }, '✕ Look round')]
    : [h('span', null, 'Drag to turn · pinch / wheel to come closer · two fingers to move')]));
  open.el.classList.toggle('through', !!cam);
}

/** Open (or close) the 3D view over the scene. */
export function toggle3dView(wrap: HTMLElement, images: Map<string, HTMLImageElement>, after: () => void) {
  if (open) { close3dView(); after(); return; }
  const s3 = new Scene3D();
  s3.maxRatio = 2; // (the editor's look at the room stays as sharp as it was: a game draws at up to 3)
  const room = editRoom();
  const view = view3dOf(room);
  const p = state.project;
  const RW = Math.max(p.settings.width, room.width ?? 0), RH = Math.max(p.settings.height, room.height ?? 0);
  s3.target.set(RW / 2, 0, RH / 2);
  s3.canvas.className = 'scene3d-canvas';
  const keep = h('button', { class: 'btn small', onclick: () => {
    room.view3d = { ...(room.view3d ?? {}), yaw: Math.round(view.yaw), pitch: Math.round(view.pitch), distance: Math.round(view.distance) };
    changed('scene'); toast('This view is the room’s 3D camera 🎬', 1500);
  } }, '✔ Keep this view');
  const bar = h('span', { class: 'scene3d-say' });
  const hint = h('div', { class: 'scene3d-hint' }, bar, keep);
  const el = h('div', { class: 'scene3d-wrap' }, s3.canvas, hint);
  wrap.append(el);
  open = { s3, el, view, raf: 0, bar };
  showBar();

  // ---- turning round, closer, moving ----
  const fingers = new Map<number, { x: number; y: number }>();
  let last: { x: number; y: number } | null = null, pinch: { d: number; dist: number; mx: number; my: number } | null = null;
  s3.canvas.style.touchAction = 'none';
  s3.canvas.addEventListener('pointerdown', (e) => { if (through) lookThrough(null); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); s3.canvas.setPointerCapture(e.pointerId); last = { x: e.clientX, y: e.clientY };
    if (fingers.size === 2) { const [a, b] = [...fingers.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, dist: view.distance, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; } });
  s3.canvas.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && fingers.size === 2) {
      const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      view.distance = Math.max(60, Math.min(6000, pinch.dist * (pinch.d / d)));
      pan(mx - pinch.mx, my - pinch.my); pinch.mx = mx; pinch.my = my;
      return;
    }
    if (!last) return;
    view.yaw += (e.clientX - last.x) * 0.4;
    view.pitch = Math.max(8, Math.min(88, view.pitch + (e.clientY - last.y) * 0.3));
    last = { x: e.clientX, y: e.clientY };
  });
  const up = (e: PointerEvent) => { fingers.delete(e.pointerId); if (fingers.size < 2) pinch = null; if (!fingers.size) last = null; };
  s3.canvas.addEventListener('pointerup', up);
  s3.canvas.addEventListener('pointercancel', up);
  s3.canvas.addEventListener('wheel', (e) => { e.preventDefault(); view.distance = Math.max(60, Math.min(6000, view.distance * Math.exp(e.deltaY * 0.0015))); }, { passive: false });
  /** (moved along the floor, as the camera is turned) */
  const pan = (dx: number, dy: number) => {
    const yaw = (view.yaw * Math.PI) / 180, k = view.distance / 600;
    s3.target.x += (-Math.cos(yaw) * dx - Math.sin(yaw) * dy) * k;
    s3.target.z += (-Math.sin(yaw) * dx + Math.cos(yaw) * dy) * k;
  };

  const frame = () => {
    if (!open || open.s3 !== s3) return;
    const r = editRoom(), proj = state.project;
    const w = Math.max(proj.settings.width, r.width ?? 0), hh = Math.max(proj.settings.height, r.height ?? 0);
    const v = { ...view3dOf(r), yaw: view.yaw, pitch: view.pitch, distance: view.distance };
    s3.setRoom(r, w, hh, r.background ?? proj.settings.background, tileDefs(proj.tiles), images, v);
    // 🎥 through one of its cameras, or looking round
    const cam = through ? r.cameras3d?.find((c) => c.id === through) : undefined;
    let hide = '';
    if (cam) {
      const on = subjectOf(r, cam.node, v.wall);
      s3.place(cameraPose(cam, on?.s ?? null, { x: w / 2, y: hh / 2 }));
      if (cam.kind === 'first' && !cam.keep && on) hide = on.id;
    } else {
      if (through) showBar();
      s3.target.y = 0;
      s3.aim(v);
    }
    const items: Item3D[] = [];
    for (const inst of r.scene) {
      if (inst.id === hide) continue;
      const obj = proj.objects.find((o) => o.id === inst.objectId);
      if (!obj) continue;
      const sw = obj.sprite.w * (inst.sx ?? 1), sh = obj.sprite.h * (inst.sy ?? 1);
      const sp = obj.sprite;
      const thumb = sp.shape === 'model' ? sp.model?.thumb ?? '' : '';
      const gx = inst.x + sw / 2, gy = inst.y + sh / 2, ground = Math.max(terrainHeight(r.terrain, gx, gy), groundAt(r.tiles, tileDefs(proj.tiles), gx, gy, v.wall)), z = ground + startZ(inst, ground);
      items.push({ id: inst.id, x: inst.x, y: inst.y, w: sw, h: sh, z, key: `${sp.shape}|${sp.emoji}|${sp.color}|${sp.assetId ?? ''}|${thumb.length}`,
        draw: (g, cw, ch) => drawSprite(g, sp, 0, 0, cw, ch, sp.color, sp.emoji ?? '', images) });
    }
    const box = el.getBoundingClientRect();
    s3.render(items, Math.max(1, box.width), Math.max(1, box.height));
    open.raf = requestAnimationFrame(frame);
  };
  open.raf = requestAnimationFrame(frame);
  after();
}

export function close3dView() {
  through = null;
  if (!open) return;
  cancelAnimationFrame(open.raf);
  open.el.remove();
  open.s3.dispose();
  open = null;
}
