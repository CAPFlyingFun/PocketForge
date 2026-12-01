// home/picture.ts
// ------------------------------------------------------------
// 🖼 A game's picture for its card on 🏠 Home: its FIRST ROOM as the game starts, drawn by the room editor's own
// drawing (runtime.ts drawSprite, tiles.ts drawTiles, terrain.ts drawTerrain2D, copies.ts lookOf, anchor.ts
// placedAt) -- its colour, ground, tiles and every copy placed in it, with each copy's own colour, emoji, turn and
// mirror -- but none of the editor's marks (grid lines, the dashed boxes of what isn't drawn, copies that start
// hidden). A room bigger than the screen shows the part its camera starts on. A small JPEG, about 10 KB.
// (Like 🗂 All rooms' pictures, roomsOverview.ts, with sprite sheets' and live models' pictures drawn too.)
// Drawn only when what it shows changes (library.ts pictureKeyOf).
// ------------------------------------------------------------
import type { Instance, Project, Room } from '../types';
import { drawSprite } from '../runtime';
import { lookOf } from '../copies';
import { placedAt } from '../anchor';
import { drawTiles, tileDefs } from '../tiles';
import { drawTerrain2D } from '../terrain';
import { firstRoom } from './library';

/** Its width in pixels (its height follows the screen's shape, at most twice as tall). GAME TUNING. */
const PICTURE_W = 320;
/** How long its pictures may take to come in before it's drawn without them. */
const IMAGE_WAIT_MS = 2500;

/** The picture, as a data: URL (undefined: no canvas here). */
export async function roomPicture(p: Project, width = PICTURE_W): Promise<string | undefined> {
  if (typeof document === 'undefined') return undefined;
  const room = firstRoom(p);
  const W = p.settings?.width || 800, H = p.settings?.height || 400;
  // (the room's size as the editor has it: never smaller than the screen)
  const RW = Math.max(W, room.width ?? 0), RH = Math.max(H, room.height ?? 0);
  const objects = new Map(p.objects.map((o) => [o.id, o]));
  const sizeOf = (i: Instance) => { const o = objects.get(i.objectId)!; return { w: o.sprite.w * (i.sx ?? 1), h: o.sprite.h * (i.sy ?? 1) }; };
  // (a copy pinned to an edge or a corner: where its pin puts it in a room this size -- the room isn't changed)
  const spot = (i: Instance) => { const { w, h } = sizeOf(i); return i.at ? placedAt(i.at, w, h, RW, RH) : { x: i.x, y: i.y }; };
  const copies = room.scene.filter((i) => objects.has(i.objectId));
  const view = startView(p, room, W, H, RW, RH, (i) => ({ ...spot(i), ...sizeOf(i) }), copies);

  const k = width / view.w;
  const c = document.createElement('canvas');
  c.width = width;
  c.height = Math.max(1, Math.min(width * 2, Math.round(view.h * k)));
  const ctx = c.getContext('2d');
  if (!ctx) return undefined;
  const images = await loadImages(p, copies.map((i) => objects.get(i.objectId)!));
  ctx.scale(k, k);
  ctx.translate(-view.x, -view.y);
  ctx.fillStyle = room.background ?? p.settings?.background ?? '#2d3a2e';
  ctx.fillRect(view.x, view.y, view.w, view.h);
  try { drawTerrain2D(ctx, room.terrain, view.x, view.y, view.w, view.h); } catch { /* (a ground it can't draw: left out) */ }
  try { drawTiles(ctx, room.tiles, tileDefs(p.tiles), images, view.x, view.y, view.w, view.h); } catch { /* (the same) */ }
  // every copy, by layer as the game draws them
  const layered = copies.map((i) => ({ i, o: objects.get(i.objectId)! })).map((x) => ({ ...x, look: lookOf(x.i, x.o) }))
    .sort((a, b) => a.look.layer - b.look.layer);
  for (const { i, o, look } of layered) {
    if (look.hidden || o.sprite.shape === 'none') continue;
    const { w, h } = sizeOf(i), { x, y } = spot(i);
    if (x > view.x + view.w || y > view.y + view.h || x + w < view.x || y + h < view.y) continue;
    try { drawSprite(ctx, o.sprite, x, y, w, h, look.color, look.emoji, images, look.angle, look.flipX); } catch { /* (one copy it can't draw) */ }
  }
  try { return c.toDataURL('image/jpeg', 0.72); } catch { return undefined; }
}

/** The part of the room the game starts on: all of it when it fits the screen; else a screen's worth (its camera's
 *  zoom), round what its camera follows, or at its camera's place -- kept inside the room unless its camera may
 *  show past the edges. */
function startView(p: Project, room: Room, W: number, H: number, RW: number, RH: number, box: (i: Instance) => { x: number; y: number; w: number; h: number }, copies: Instance[]) {
  if (RW <= W && RH <= H) return { x: 0, y: 0, w: RW, h: RH };
  const cam = room.camera ?? {};
  const z = cam.zoom && cam.zoom > 0 ? cam.zoom : 1;
  const w = Math.min(RW, W / z), h = Math.min(RH, H / z);
  let x = cam.x ?? 0, y = cam.y ?? 0;
  if (cam.follow) {
    const want = cam.follow.trim().toLowerCase();
    const it = copies.find((i) => p.objects.find((o) => o.id === i.objectId)?.name.toLowerCase() === want);
    if (it) { const b = box(it); x = b.x + b.w / 2 - w / 2; y = b.y + b.h / 2 - h / 2; }
  }
  if (cam.edges !== false) { x = Math.max(0, Math.min(RW - w, x)); y = Math.max(0, Math.min(RH - h, y)); }
  return { x, y, w, h };
}

/** The pictures its first room needs (assets by id, live models' still pictures by themselves), each decoded. */
async function loadImages(p: Project, objs: Project['objects']): Promise<Map<string, HTMLImageElement>> {
  const want = new Map<string, string>();
  for (const o of objs) {
    if ((o.sprite.shape === 'image' || o.sprite.shape === 'sheet') && o.sprite.assetId) want.set(o.sprite.assetId, '');
    const thumb = o.sprite.shape === 'model' ? o.sprite.model?.thumb : undefined;
    if (thumb) want.set(thumb, thumb);
  }
  for (const t of p.tiles ?? []) if (t.assetId) want.set(t.assetId, '');
  for (const id of [...want.keys()]) {
    if (want.get(id)) continue;
    const a = p.assets.find((x) => x.id === id);
    if (a && a.mime.startsWith('image') && a.dataUrl) want.set(id, a.dataUrl); else want.delete(id);
  }
  const images = new Map<string, HTMLImageElement>();
  await Promise.all([...want].map(async ([key, src]) => {
    const img = new Image();
    img.src = src;
    images.set(key, img);
    const loaded = typeof img.decode === 'function'
      ? img.decode()
      : new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('picture')); });
    await Promise.race([loaded.catch(() => {}), new Promise((r) => setTimeout(r, IMAGE_WAIT_MS))]);
  }));
  return images;
}
