// editor/sceneView.ts
// ------------------------------------------------------------
// The middle panel: your scene (room).
//   ✋ Move tool  – tap a thing to select it, drag to move it
//   ➕ Place tool – tap empty space to drop the selected object there
//   ⤢ Scale tool – drag a thing to make it bigger or smaller (its corner
//                  handle works with ✋ Move too)
//   🖼 UI tool   – tap a piece of UI to select it, drag to move it, its corner
//                  to resize it (the UI is drawn in every tool, as the game will)
// ------------------------------------------------------------
import { searchHooks } from './search';
import { icon } from '../icons';
import { gridCells } from '../grids';
import { drawSprite } from '../runtime';
import { lookOf } from '../copies';
import { anchorFor, placedAt } from '../anchor';
import { TILE_SIZE, cellKey, cellsInBox, cellsInCircle, cellsInPolygon, drawGridLines, drawTiles, floodCells, tileDefs } from '../tiles';
import { TERRAIN_CELL, dab, drawTerrain2D, terrainHeight } from '../terrain';
import { uid } from '../sample';
import { changed, editRoom, pickedIds, selectedObject, state } from './state';
import type { Camera3D, Instance, ObjectDef, UiNode } from '../types';
import { CAM3D_DEFAULT, camNum } from '../camera3d';
import { DrawApi } from '../drawApi';
import { drawUi, type LivePiece, type UiBox } from '../uiNodes';
import { toShape } from '../shapes';
import { aroundView, editorScreenAspect } from '../screenShape';
import { grow, nudge, previewEval, uiSelected, placeTarget, previewUpright } from './uiEdit';
import { markPlacedPoints } from './pointsEditor';
import { pivotOf, turnArt } from '../points';
import { toast } from '../ui';

/** 🔍 How far the view zooms out and in (1: the room and everything in it fit). */
export const VIEW_ZOOM = { min: 0.2, max: 16 };

/** A placed copy's size in the scene (its object's size times its own scale). */
export function sizeOf(inst: Instance, obj: ObjectDef) {
  return { w: obj.sprite.w * (inst.sx ?? 1), h: obj.sprite.h * (inst.sy ?? 1) };
}
/** The smallest and largest scale (GAME TUNING). */
const SCALE_MIN = 0.1, SCALE_MAX = 10;

export class SceneView {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private images = new Map<string, HTMLImageElement>();
  /** Its pictures (assets by id, live models' still pictures by themselves): the 🎬 3D view draws with them. */
  get pictures() { return this.images; }
  /** Each object's live-model picture last drawn (kept until its next one is in, then let go). */
  private shownOf = new Map<string, string>();
  private scale = 1;
  private offX = 0;
  private offY = 0;
  /** ✋ Copies being dragged (☑ all the ones picked together), each with where it started; the finger's start. */
  private drag: { id: string; dx: number; dy: number; x0: number; y0: number; starts: { id: string; x: number; y: number }[]; moved: boolean; again?: boolean } | null = null;
  /** ☑ A long press on a copy picks it together with the others (or takes it out). */
  private press: { timer: number; x: number; y: number } | null = null;
  /** 🔄 Its turn handle being dragged: round its middle. */
  private turning: { id: string; cx: number; cy: number } | null = null;
  /** 🔍 The view's own zoom (1: the room and everything in it fit) and pan (screen pixels): pinch or two fingers, drag empty space (or anywhere with 🤚), the mouse wheel, the room's 🔍. */
  private vz = 1;
  private panX = 0;
  private panY = 0;
  private panning: { x: number; y: number; px: number; py: number; moved: boolean; path?: string } | null = null;
  private fingers = new Map<number, { x: number; y: number }>();
  private pinch: { d: number; mx: number; my: number; vz: number; px: number; py: number } | null = null;
  private lastTap = 0;
  /** 🧱 Painting tiles (a finger down with the Tiles tool), 🛤 a path's point being dragged. */
  private painting = false;
  private pointDrag: { path: string; i: number; x: number; y: number; moved: boolean; timer: number } | null = null;
  /** 🎥 a 3D camera's 🎥 being dragged (a static one: where it stands) */
  private camDrag: { id: string; dx: number; dy: number; x: number; y: number; moved: boolean; again: boolean; free: boolean } | null = null;
  /** 🛤 A finger down on empty space with the Path tool: a drag moves the view, a tap adds a point (up()). */
  private pathTap: { x: number; y: number } | null = null;
  /** What the view fits (the room and everything in it, outside it too): kept still while something is dragged. */
  private fitBox: { bx: number; by: number; bw: number; bh: number } | null = null;
  /** ⛰ Shaping the terrain (a finger down with the Terrain tool), the height under its first dab (Flatten), the brush's place. */
  private shaping = false;
  private level = 0;
  private brushAt: { x: number; y: number } | null = null;
  private shape(pt: { x: number; y: number }) {
    const room = editRoom();
    const t = (room.terrain ??= { size: TERRAIN_CELL, h: {}, p: {} });
    this.brushAt = pt;
    if (dab(t, state.terrainBrush, pt.x, pt.y, state.terrainSize, state.terrainStrength, state.terrainGround, this.level)) this.draw();
  }
  /** 🖼 Drawing the UI as the game will, where each piece was drawn (for taps), and a piece being moved or resized. */
  private uiDraw = new DrawApi();
  private uiHits: { owner: string; id: string; box: UiBox; lp: LivePiece }[] = [];
  private uiDrag: { owner: string; id: string; x: number; y: number; mode: 'move' | 'size' } | null = null;
  /** The screen as the game starts (where 📌 pinned UI is drawn): the camera's view of a big room, or the room. */
  private screenRect() {
    const p = state.project, room = editRoom();
    const RW = Math.max(p.settings.width, room.width ?? 0), RH = Math.max(p.settings.height, room.height ?? 0);
    const cam = room.camera ?? {}, z = Math.max(0.25, Math.min(4, cam.zoom ?? 1));
    // (📱 previewed held the other way: the screen turned)
    const [SW, SH] = state.uiTurned ? [p.settings.height, p.settings.width] : [p.settings.width, p.settings.height];
    const vw = SW / z, vh = SH / z;
    let x = cam.x ?? 0, y = cam.y ?? 0;
    const obj = cam.follow ? p.objects.find((o) => o.name === cam.follow) : undefined;
    const at = obj ? room.scene.find((i) => i.objectId === obj.id) : undefined;
    if (obj && at) { const { w, h } = sizeOf(at, obj); x = at.x + w / 2 - vw / 2; y = at.y + h / 2 - vh / 2; }
    x = RW <= vw ? (RW - vw) / 2 : Math.max(0, Math.min(RW - vw, x));
    y = RH <= vh ? (RH - vh) / 2 : Math.max(0, Math.min(RH - vh, y));
    // (📌 UI on the whole screen: a phone's screen around the game's view, the bars and all)
    if (p.settings.fit === 'ui') {
      const s = aroundView(vw, vh, editorScreenAspect(p.settings));
      return { x: x - (s.w - vw) / 2, y: y - (s.h - vh) / 2, w: s.w, h: s.h, k: z, game: { x, y, w: vw, h: vh } };
    }
    return { x, y, w: vw, h: vh, k: z, game: null as null | { x: number; y: number; w: number; h: number } };
  }
  /** 🖼 Draw every piece of UI: the room's (📌 on the screen, 🗺 in the room) and each placed copy's own (🔗). */
  private drawSceneUi(ctx: CanvasRenderingContext2D) {
    const p = state.project, room = editRoom();
    const d = this.uiDraw;
    d.imageOf = (name) => { const a = p.assets.find((x) => x.name === name && x.mime.startsWith('image/')); return a ? this.images.get(a.id) ?? null : null; };
    d.shapeOf = (s) => { const named = (p.shapes ?? []).find((x) => x.name === s); return toShape(named ? named.text : String(s ?? '')); };
    const scr = this.screenRect();
    // (📱 the notch and home bar, roughly, as on an iPhone, when shown)
    const sideways = !previewUpright(p);
    const safe = state.uiSafe ? (sideways ? { l: 44, r: 44, t: 0, b: 16 } : { l: 0, r: 0, t: 44, b: 30 }) : { l: 0, r: 0, t: 0, b: 0 };
    d.screen = { w: scr.w, h: scr.h, safe };
    this.uiHits = [];
    // (each live piece: what selecting it selects -- inside a ⭐ template placed, the place; repeated, the piece made once)
    const keep = (owner: string, live: LivePiece[]) => {
      const byId = new Map(live.map((l) => [l.id, l]));
      for (const lp of live) {
        let q: LivePiece | undefined = lp;
        for (let k = 0; q && q.inTemplate && k < 30; k++) q = q.parent ? byId.get(q.parent) : undefined;
        if (!q || q.src.id.startsWith('__')) continue;
        this.uiHits.push({ owner, id: q.src.id, box: lp.box, lp });
      }
    };
    d.begin(ctx, null);
    // 🔗 each placed copy's own UI
    for (const inst of room.scene) {
      const obj = p.objects.find((o) => o.id === inst.objectId);
      if (!obj?.ui?.length) continue;
      const { w, h } = sizeOf(inst, obj);
      keep(obj.id, drawUi(d, obj.ui, { kind: 'follow', x: inst.x, y: inst.y, w, h }, previewEval(p, obj)));
    }
    const ui = room.ui ?? [];
    const roomUi = ui.filter((n) => n.space === 'room'), screenUi = ui.filter((n) => (n.space ?? 'screen') === 'screen');
    if (roomUi.length) keep('room', drawUi(d, roomUi, { kind: 'room' }, previewEval(p, null)));
    if (screenUi.length || state.tool === 'ui') {
      // 📌 the screen's edge (and the notch's), then what's pinned to it
      ctx.save();
      ctx.setLineDash([4 / this.scale, 4 / this.scale]);
      ctx.strokeStyle = 'rgba(155,140,255,0.55)'; ctx.lineWidth = 1.5 / this.scale;
      ctx.strokeRect(scr.x, scr.y, scr.w, scr.h);
      // (the bars around the game, where the UI may go too)
      if (scr.game) {
        ctx.fillStyle = 'rgba(155,140,255,0.08)';
        ctx.fillRect(scr.x, scr.y, scr.w, scr.game.y - scr.y);
        ctx.fillRect(scr.x, scr.game.y + scr.game.h, scr.w, scr.y + scr.h - scr.game.y - scr.game.h);
        ctx.fillRect(scr.x, scr.game.y, scr.game.x - scr.x, scr.game.h);
        ctx.fillRect(scr.game.x + scr.game.w, scr.game.y, scr.x + scr.w - scr.game.x - scr.game.w, scr.game.h);
      }
      if (state.uiSafe) {
        ctx.fillStyle = 'rgba(255,80,80,0.14)';
        if (safe.t) ctx.fillRect(scr.x, scr.y, scr.w, safe.t);
        if (safe.b) ctx.fillRect(scr.x, scr.y + scr.h - safe.b, scr.w, safe.b);
        if (safe.l) ctx.fillRect(scr.x, scr.y, safe.l, scr.h);
        if (safe.r) ctx.fillRect(scr.x + scr.w - safe.r, scr.y, safe.r, scr.h);
      }
      ctx.restore();
      keep('room', drawUi(d, screenUi, { kind: 'screen', ox: scr.x, oy: scr.y }, previewEval(p, null)));
    }
    // ⭐ a template being edited: drawn in the middle of the screen, on its own
    const tpl = state.uiTpl ? (p.uiTemplates ?? []).find((t) => t.id === state.uiTpl) : undefined;
    if (tpl && state.tool === 'ui') {
      const cx = scr.x + scr.w / 2 - tpl.w / 2, cy = scr.y + scr.h / 2 - tpl.h / 2;
      ctx.fillStyle = 'rgba(10,12,16,0.7)'; ctx.fillRect(scr.x, scr.y, scr.w, scr.h);
      const frame: UiNode = { id: '__tpl', name: tpl.name, kind: 'group', space: 'room', x: cx, y: cy, w: tpl.w, h: tpl.h };
      const nodes = [frame, ...tpl.nodes.map((n) => (n.parent && tpl.nodes.some((x) => x.id === n.parent) ? n : { ...n, parent: '__tpl', space: 'room' as const }))];
      const ev = previewEval(p, null);
      keep(`tpl:${tpl.id}`, drawUi(d, nodes, { kind: 'room' }, { ...ev, text: (t, sc) => ev.text(t, sc).replace(/\{(\w+)\}/g, (m, n2) => (tpl.inputs.includes(n2) ? `‹${n2}›` : m)) }));
      ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 1.5 / this.scale; ctx.setLineDash([6 / this.scale, 4 / this.scale]);
      ctx.strokeRect(cx, cy, tpl.w, tpl.h); ctx.setLineDash([]);
    }
    d.end();
    // the piece selected: its outline and its corner handle
    const sel = state.uiSel && this.uiHits.find((x) => x.owner === state.uiSel!.owner && x.id === state.uiSel!.id);
    if (sel && state.tool === 'ui') {
      const b = sel.box;
      ctx.strokeStyle = '#9b8cff'; ctx.lineWidth = 2 / this.scale;
      ctx.setLineDash([5 / this.scale, 3 / this.scale]);
      ctx.strokeRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4);
      ctx.setLineDash([]);
      const r = 7 / this.scale;
      ctx.fillStyle = '#9b8cff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 / this.scale;
      ctx.beginPath(); ctx.rect(b.x + b.w - r, b.y + b.h - r, r * 2, r * 2); ctx.fill(); ctx.stroke();
    }
  }
  /** 🖼 A tap with the UI tool: a piece's corner (resize), a piece (select, drag), a copy (its object), or nothing. */
  /** 🖼 The UI piece under a point: the SMALLEST one there -- the text or button you mean, not a panel or a pop-up
   *  (shown faded in the editor while hidden in the game) laid over it; of two the same size, the one drawn last. */
  private uiAt(pt: { x: number; y: number }) {
    let best: (typeof this.uiHits)[number] | null = null, area = Infinity;
    for (let i = this.uiHits.length - 1; i >= 0; i--) {
      const hit = this.uiHits[i], b = hit.box;
      if (pt.x < b.x || pt.x > b.x + b.w || pt.y < b.y || pt.y > b.y + b.h) continue;
      const a = Math.max(1, b.w * b.h);
      if (a < area) { area = a; best = hit; }
    }
    return best;
  }

  private uiDown(e: PointerEvent, pt: { x: number; y: number }): boolean {
    const sel = state.uiSel && this.uiHits.find((x) => x.owner === state.uiSel!.owner && x.id === state.uiSel!.id);
    if (sel) {
      const b = sel.box, reach = 22 / this.scale;
      if (Math.hypot(pt.x - (b.x + b.w), pt.y - (b.y + b.h)) < reach) {
        this.uiDrag = { owner: sel.owner, id: sel.id, x: pt.x, y: pt.y, mode: 'size' };
        this.canvas.setPointerCapture(e.pointerId);
        return true;
      }
    }
    {
      const hit = this.uiAt(pt);
      if (hit) {
        state.uiSel = { owner: hit.owner, id: hit.id };
        if (hit.owner !== 'room') state.selectedObjectId = hit.owner;
        this.uiDrag = { owner: hit.owner, id: hit.id, x: pt.x, y: pt.y, mode: 'move' };
        this.canvas.setPointerCapture(e.pointerId);
        changed('selection');
        return true;
      }
    }
    const inst = this.hit(pt.x, pt.y);
    if (inst) {
      state.selectedObjectId = inst.objectId; state.selectedInstanceId = inst.id; state.uiSel = null;
      changed('selection');
      return true;
    }
    return false;
  }
  private uiMove(pt: { x: number; y: number }) {
    const d = this.uiDrag!;
    const got = uiSelected(state.project, editRoom(), { owner: d.owner, id: d.id });
    if (!got) return;
    let dx = pt.x - d.x, dy = pt.y - d.y;
    if (state.snap) { dx = Math.round(dx / 4) * 4; dy = Math.round(dy / 4) * 4; if (!dx && !dy) return; }
    const piece = placeTarget(state.project, got.node);
    if (d.mode === 'move') nudge(piece, dx, dy); else grow(piece, dx, dy);
    d.x += dx; d.y += dy;
    this.draw();
  }
  /** A resize in progress: where it started and the size it started at. */
  private sizing: { id: string; x: number; y: number; sx: number; sy: number; w: number; h: number; ax: number; ay: number; fx: -1 | 1; fy: -1 | 1 } | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'scene-canvas';
    this.ctx = this.canvas.getContext('2d')!;
    this.canvas.style.touchAction = 'none';
    this.canvas.addEventListener('pointerdown', (e) => { this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (this.fingers.size === 2) this.startPinch(); else this.down(e); });
    this.canvas.addEventListener('pointermove', (e) => { if (this.fingers.has(e.pointerId)) this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (this.pinch) this.pinchMove(); else this.move(e); });
    const lift = (e: PointerEvent) => { this.fingers.delete(e.pointerId); if (this.pinch) { if (this.fingers.size < 2) this.pinch = null; return; } this.up(); };
    this.canvas.addEventListener('pointerup', lift);
    this.canvas.addEventListener('pointercancel', lift);
    // (the mouse wheel zooms round the pointer)
    this.canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    // Redraw whenever the panel changes size (rotating the phone, hiding panels).
    new ResizeObserver(() => this.draw()).observe(this.canvas);
  }

  /** Load images so image sprites show up. */
  refreshImages() {
    this.images.clear();
    for (const a of state.project.assets) {
      if (!a.mime.startsWith('image/')) continue;
      const img = new Image();
      img.onload = () => this.draw();
      img.src = a.dataUrl;
      this.images.set(a.id, img);
    }
    // Live 3D models show their still picture in the editor.
    for (const o of state.project.objects) {
      const thumb = o.sprite.shape === 'model' ? o.sprite.model?.thumb : undefined;
      if (!thumb || this.images.has(thumb)) continue;
      const img = new Image();
      img.onload = () => this.draw();
      img.src = thumb;
      this.images.set(thumb, img);
    }
  }

  /** 🔍 Zoom the view by k round a screen point (it stays under the finger). */
  private zoomAt(cx: number, cy: number, k: number) {
    const r = this.canvas.getBoundingClientRect();
    const before = { x: (cx - r.left - this.offX) / this.scale, y: (cy - r.top - this.offY) / this.scale };
    this.vz = Math.max(VIEW_ZOOM.min, Math.min(VIEW_ZOOM.max, this.vz * k));
    this.draw();
    // (moved so the same scene point is under the finger again)
    this.panX += cx - r.left - (this.offX + before.x * this.scale);
    this.panY += cy - r.top - (this.offY + before.y * this.scale);
    this.draw();
  }
  private startPinch() {
    const [a, b] = [...this.fingers.values()];
    this.drag = null; this.sizing = null; this.panning = null; this.pathTap = null;
    if (this.pointDrag) { clearTimeout(this.pointDrag.timer); this.pointDrag = null; changed('scene'); }
    this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, vz: this.vz, px: this.panX, py: this.panY };
  }
  private pinchMove() {
    const [a, b] = [...this.fingers.values()];
    if (!a || !b || !this.pinch) return;
    const p = this.pinch, d = Math.hypot(a.x - b.x, a.y - b.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    // (back to where it started, then zoomed round the fingers' middle and moved with it)
    this.vz = p.vz; this.panX = p.px; this.panY = p.py;
    this.draw();
    this.zoomAt(p.mx, p.my, d / p.d);
    this.panX += mx - p.mx; this.panY += my - p.my;
    this.draw();
  }

  /** 🧱 Paint (or rub out) the cell under a point -- and every cell on the way from the last one (a quick drag's
   *  finger jumps a cell or two between moves: it left gaps, 13 of 20 cells painted -- found playtesting). */
  private paint(pt: { x: number; y: number }, from: { x: number; y: number } | null = this.paintFrom) {
    this.paintFrom = pt;
    const room = editRoom();
    const layer = (room.tiles ??= { size: TILE_SIZE, cells: {} }), s = layer.size || TILE_SIZE;
    const c1 = Math.floor(pt.x / s), r1 = Math.floor(pt.y / s);
    const c0 = from ? Math.floor(from.x / s) : c1, r0 = from ? Math.floor(from.y / s) : r1;
    const n = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0));
    let any = false;
    for (let i = 0; i <= n; i++) {
      const c = n ? Math.round(c0 + ((c1 - c0) * i) / n) : c1, r = n ? Math.round(r0 + ((r1 - r0) * i) / n) : r1;
      if (c < 0 || r < 0) continue;
      const key = cellKey(c, r);
      if (state.tileBrush) { if (layer.cells[key] === state.tileBrush) continue; layer.cells[key] = state.tileBrush; }
      else { if (!(key in layer.cells)) continue; delete layer.cells[key]; }
      any = true;
    }
    if (any) this.draw();
  }
  /** (where the brush last was, in this stroke) */
  private paintFrom: { x: number; y: number } | null = null;
  /** ▦ A box or an oval being drawn with the Tiles tool (room pixels, corner to corner). */
  private shapeDrag: { ax: number; ay: number; bx: number; by: number } | null = null;
  /** The room's size in cells. */
  private roomCells() {
    const st = state.project.settings, room = editRoom(), s = room.tiles?.size || TILE_SIZE;
    return { cols: Math.ceil((room.width ?? st.width) / s), rows: Math.ceil((room.height ?? st.height) / s) };
  }
  /** ▦ Cells painted with the tile brush (or rubbed out), inside the room; one undo step. */
  layCells(cells: [number, number][]) {
    const room = editRoom();
    const layer = (room.tiles ??= { size: TILE_SIZE, cells: {} });
    const { cols, rows } = this.roomCells();
    for (const [c, r] of cells) {
      if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
      const k = cellKey(c, r);
      if (state.tileBrush) layer.cells[k] = state.tileBrush; else delete layer.cells[k];
    }
    changed('scene');
  }
  /** 🪣 Every joined cell holding the same tile as the one tapped. */
  private fillAt(pt: { x: number; y: number }) {
    const room = editRoom(), layer = (room.tiles ??= { size: TILE_SIZE, cells: {} }), s = layer.size || TILE_SIZE;
    const { cols, rows } = this.roomCells();
    this.layCells(floodCells(layer, Math.floor(pt.x / s), Math.floor(pt.y / s), cols, rows));
  }
  /** ⬠ A polygon's corner (tapping the first one again, or ✓ in the toolbar, fills it). */
  private polyTap(pt: { x: number; y: number }) {
    const pts = state.polyPts;
    if (pts.length >= 3 && Math.hypot(pts[0].x - pt.x, pts[0].y - pt.y) < 18 / this.scale) { this.closePolygon(); return; }
    pts.push({ x: Math.round(pt.x), y: Math.round(pt.y) });
    this.draw();
  }
  /** ⬠ The polygon filled with the brush, and begun afresh. */
  closePolygon() {
    const s = editRoom().tiles?.size || TILE_SIZE;
    const cells = cellsInPolygon(s, state.polyPts);
    state.polyPts = [];
    this.layCells(cells);
  }
  /** 🛤 A finger down with the Path tool: a point of the path picked up to drag, or a new point at its end. */
  /**
   * 🛤 The Path tool, smart about where the finger lands: on a point of any path, that path is picked and the point is
   * dragged (held still, it's taken off); on the picked path's line, a point is put in there and dragged; on another
   * path's line, that path is picked; on empty space a drag moves the view, and a tap adds a point to the end of the
   * picked path (or starts a new one).
   */
  private pathDown(e: PointerEvent, pt: { x: number; y: number }) {
    const room = editRoom();
    const paths = room.paths ?? [];
    const reach = 22 / this.scale;
    // (the picked path first: where two paths meet, its point is the one taken)
    const grab = (path: (typeof paths)[number], i: number) => {
      state.pathId = path.id;
      const timer = window.setTimeout(() => {
        const d = this.pointDrag;
        if (!d || d.moved || d.path !== path.id) return;
        // ✊ held still on a point: it's taken off (↶ puts it back)
        path.points.splice(d.i, 1);
        this.pointDrag = null;
        if (!path.points.length) { room.paths = paths.filter((q) => q !== path); if (!room.paths.length) delete room.paths; state.pathId = ''; }
        toast('Point taken off (↶ puts it back)', 1400);
        changed('scene');
      }, 550);
      this.pointDrag = { path: path.id, i, x: e.clientX, y: e.clientY, moved: false, timer };
      this.draw();
    };
    const onPoint = this.pathPointAt(pt, reach);
    if (onPoint) { grab(onPoint.path, onPoint.i); return; }
    const onLine = this.pathLineAt(pt, reach);
    if (onLine && onLine.path.id !== state.pathId) {
      // (another path's line: that path is picked -- a drag from here still moves the view)
      state.pathId = onLine.path.id;
      changed('scene');
      this.panning = { x: e.clientX, y: e.clientY, px: this.panX, py: this.panY, moved: false };
      return;
    }
    if (onLine) {
      // (the picked path's line: a point put in there, to drag where it should go)
      onLine.path.points.splice(onLine.j + 1, 0, { x: this.snap(onLine.x), y: this.snap(onLine.y) });
      grab(onLine.path, onLine.j + 1);
      return;
    }
    this.pathTap = { x: pt.x, y: pt.y };
    this.panning = { x: e.clientX, y: e.clientY, px: this.panX, py: this.panY, moved: false };
  }
  /** 🛤 The point of a path nearest a scene point, within reach (the picked path's first). */
  private pathPointAt(pt: { x: number; y: number }, reach: number) {
    const paths = editRoom().paths ?? [];
    for (const path of [...paths].sort((a, b) => Number(b.id === state.pathId) - Number(a.id === state.pathId))) {
      let i = -1, best = reach;
      path.points.forEach((q, k) => { const d = Math.hypot(q.x - pt.x, q.y - pt.y); if (d < best) { best = d; i = k; } });
      if (i >= 0) return { path, i };
    }
    return null;
  }
  /** 🛤 The place on a path's line nearest a scene point, within reach: between its points j and j + 1, t of the way. */
  private pathLineAt(pt: { x: number; y: number }, reach: number) {
    const paths = editRoom().paths ?? [];
    for (const path of [...paths].sort((a, b) => Number(b.id === state.pathId) - Number(a.id === state.pathId))) {
      const pts = path.points, n = pts.length;
      for (let j = 0; j + 1 < n + (path.closed && n > 2 ? 1 : 0); j++) {
        const a = pts[j], b = pts[(j + 1) % n], dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / len2));
        if (Math.hypot(a.x + t * dx - pt.x, a.y + t * dy - pt.y) < reach) return { path, j, x: a.x + t * dx, y: a.y + t * dy };
      }
    }
    return null;
  }
  /** 🛤 A tap on empty space with the Path tool: a point at the end of the picked path (or a new path's first). */
  private addPathPoint(pt: { x: number; y: number }) {
    const room = editRoom();
    const paths = (room.paths ??= []);
    let path = paths.find((q) => q.id === state.pathId);
    if (!path) {
      let n = paths.length + 1; while (paths.some((q) => q.name === `Path ${n}`)) n++;
      path = { id: uid(), name: `Path ${n}`, points: [] };
      paths.push(path);
      state.pathId = path.id;
    }
    path.points.push({ x: this.snap(pt.x), y: this.snap(pt.y) });
    changed('scene');
  }

  /** Screen point -> scene point. */
  private toScene(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - this.offX) / this.scale, y: (e.clientY - r.top - this.offY) / this.scale };
  }

  private hit(x: number, y: number) {
    const p = state.project;
    // Check from the top-most (last drawn: highest layer, 🔹 a copy's own layer too) down.
    const layerOf = (i: Instance) => i.own?.layer ?? p.objects.find((o) => o.id === i.objectId)?.layer ?? 0;
    const order = editRoom().scene.slice().sort((a, b) => layerOf(a) - layerOf(b));
    // (🔒 a locked copy is found only where nothing that isn't locked is: a background doesn't get in the way)
    const found = this.hitIn(order.filter((i) => !i.locked), x, y);
    return found ?? this.hitIn(order.filter((i) => i.locked), x, y);
  }

  private hitIn(order: Instance[], x: number, y: number) {
    const p = state.project;
    for (let i = order.length - 1; i >= 0; i--) {
      const inst = order[i];
      const obj = p.objects.find((o) => o.id === inst.objectId);
      if (!obj) continue;
      const { w, h } = sizeOf(inst, obj);
      // (🔹 a copy turned or mirrored is found where it's drawn: the point turned back round its 📍 pivot)
      const look = lookOf(inst, obj), pv = pivotOf(obj.sprite), cx = inst.x + pv.x * w, cy = inst.y + pv.y * h;
      const a = (look.angle * Math.PI) / 180;
      let lx = (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a);
      const ly = (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a);
      if (look.flipX) lx = -lx;
      if (lx >= -pv.x * w && lx <= (1 - pv.x) * w && ly >= -pv.y * h && ly <= (1 - pv.y) * h) return inst;
    }
    return null;
  }

  private snap(v: number) { return state.snap ? Math.round(v / 10) * 10 : Math.round(v); }

  private down(e: PointerEvent) {
    this.hideTrash();
    // (👻 a ghost preview is only looked at -- its bar applies it or not -- a finger moves the view)
    if (state.ghost) { this.panning = { x: e.clientX, y: e.clientY, px: this.panX, py: this.panY, moved: false }; this.canvas.setPointerCapture(e.pointerId); return; }
    const pt = this.toScene(e);
    // 🤚 the view's pan mode: a finger anywhere moves the view, nothing in the room
    if (state.viewPan) { this.panning = { x: e.clientX, y: e.clientY, px: this.panX, py: this.panY, moved: false }; this.canvas.setPointerCapture(e.pointerId); return; }
    if (state.tool === 'tiles') {
      const sh = state.tileShape;
      if (sh === 'box' || sh === 'circle') { this.shapeDrag = { ax: pt.x, ay: pt.y, bx: pt.x, by: pt.y }; this.canvas.setPointerCapture(e.pointerId); return; }
      if (sh === 'fill') { this.fillAt(pt); return; }
      if (sh === 'polygon') { this.polyTap(pt); return; }
      this.painting = true; this.paint(pt, null); this.canvas.setPointerCapture(e.pointerId); return;
    }
    if (state.tool === 'terrain') {
      const t = editRoom().terrain;
      this.level = terrainHeight(t, pt.x, pt.y);
      this.shaping = true; this.shape(pt); this.canvas.setPointerCapture(e.pointerId); return;
    }
    if (state.tool === 'path') { this.pathDown(e, pt); this.canvas.setPointerCapture(e.pointerId); return; }
    if (state.tool === 'ui' && this.uiDown(e, pt)) return;
    // 🎥 a 3D camera's 🎥: picked (again: its settings); a static one dragged to where it stands
    if (state.tool === 'move' || state.tool === 'scale') {
      const cam = this.cameraAt(pt);
      if (cam) {
        const again = state.cam3dSel === cam.c.id;
        if (!again) this.onCamPick?.(cam.c.id);
        this.camDrag = { id: cam.c.id, dx: pt.x - cam.x, dy: pt.y - cam.y, x: e.clientX, y: e.clientY, moved: false, again, free: cam.free };
        this.canvas.setPointerCapture(e.pointerId);
        return;
      }
    }
    // The picked copy's handles (with ✋ Move or ⤢ Scale; not on a 🔒 locked one): 🔄 its turn handle over it, and its
    // four corners to size it (not on a copy turned of its own: its size is in 🔹 This copy › Size)
    const sel = editRoom().scene.find((i) => i.id === state.selectedInstanceId);
    const selObj = sel && state.project.objects.find((o) => o.id === sel.objectId);
    if (sel && selObj && state.tool !== 'place' && !sel.locked && pickedIds().length < 2) {
      const { w, h } = sizeOf(sel, selObj);
      const reach = 22 / this.scale; // (a finger's reach, in scene pixels)
      const t = this.turnHandle(sel, w, h);
      // (on the copy itself it's the copy -- to drag, or tapped again for its settings -- not its turn handle: on a
      // phone a small copy's handle reached over its middle)
      const onIt = pt.x > sel.x && pt.x < sel.x + w && pt.y > sel.y && pt.y < sel.y + h;
      if (!onIt && Math.hypot(pt.x - t.x, pt.y - t.y) < reach) {
        const pv = pivotOf(selObj.sprite);
        this.turning = { id: sel.id, cx: sel.x + pv.x * w, cy: sel.y + pv.y * h };
        this.canvas.setPointerCapture(e.pointerId);
        return;
      }
      // ✥ the drag handle (below the copy): a grip to move a copy too small to grab by its middle
      const g = this.dragHandle(sel, w, h);
      if (Math.hypot(pt.x - g.x, pt.y - g.y) < reach) {
        const room = editRoom();
        const starts = pickedIds().map((id) => room.scene.find((i) => i.id === id)).filter((i): i is Instance => !!i && !i.locked).map((i) => ({ id: i.id, x: i.x, y: i.y }));
        this.drag = { id: sel.id, dx: pt.x - sel.x, dy: pt.y - sel.y, x0: pt.x, y0: pt.y, starts, moved: false, again: false };
        this.canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (!sel.own?.angle) {
        // (a corner is taken from round it; on the copy itself only right at the corner, so a small copy can still be
        // dragged by its middle)
        const inside = pt.x > sel.x && pt.x < sel.x + w && pt.y > sel.y && pt.y < sel.y + h;
        const near = inside ? Math.min(reach, 9 / this.scale, Math.min(w, h) / 4) : reach;
        for (const [fx, fy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
          const cx = fx > 0 ? sel.x + w : sel.x, cy = fy > 0 ? sel.y + h : sel.y;
          if (Math.hypot(pt.x - cx, pt.y - cy) < near) { this.startSizing(e, sel, selObj, pt, fx, fy); return; }
        }
      }
    }
    const hit = this.hit(pt.x, pt.y);
    if (hit && state.tool === 'scale') {
      state.selectedInstanceId = hit.id;
      state.selectedObjectId = hit.objectId;
      // (🔹 a copy turned of its own is sized in the panel: 🔹 This copy › Size)
      if (hit.own?.angle) { toast('🔹 It’s turned: give it its size in 🔹 This copy › Size'); changed('selection'); return; }
      this.startSizing(e, hit, state.project.objects.find((o) => o.id === hit.objectId)!, pt);
      changed('selection');
      return;
    }
    if (hit && state.tool === 'move') {
      // (the ones picked before this press: a long press adds this one to them, or takes it out)
      const before = pickedIds();
      // (the one copy picked already, tapped again: its settings -- v2.4's "tap again", onRetap)
      const again = before.length === 1 && before[0] === hit.id && state.selectedInstanceId === hit.id;
      const together = state.selectedIds.length > 1 && state.selectedIds.includes(hit.id) && before.includes(hit.id);
      if (!together) state.selectedIds = [hit.id];
      state.selectedInstanceId = hit.id;
      state.selectedObjectId = hit.objectId; // also show its object in the inspector
      // (✋ all the picked ones move together; 🔒 locked ones stay)
      const room = editRoom();
      const starts = pickedIds().map((id) => room.scene.find((i) => i.id === id)).filter((i): i is Instance => !!i && !i.locked).map((i) => ({ id: i.id, x: i.x, y: i.y }));
      this.drag = { id: hit.id, dx: pt.x - hit.x, dy: pt.y - hit.y, x0: pt.x, y0: pt.y, starts, moved: false, again };
      // (☑ held still for a moment: picked together with the others, or taken out)
      this.press = { x: e.clientX, y: e.clientY, timer: window.setTimeout(() => this.longPress(hit.id, before), 480) };
      this.canvas.setPointerCapture(e.pointerId);
      changed('selection');
      return;
    }
    if (state.tool === 'place') {
      // (a copy already there, tapped: it's picked, and ＋ Place goes back to ✋ Move -- found playtesting: after ＋ New,
      // tapping the player to pick it stamped a new rock on top of it, unseen)
      if (hit) {
        state.tool = 'move';
        state.selectedIds = [hit.id];
        state.selectedInstanceId = hit.id;
        state.selectedObjectId = hit.objectId;
        toast(`✋ ${state.project.objects.find((o) => o.id === hit.objectId)?.name ?? 'It'} picked (＋ to place more copies)`);
        changed('all');
        return;
      }
      const obj = selectedObject();
      if (!obj) return;
      const inst = { id: uid(), objectId: obj.id, x: this.snap(pt.x - obj.sprite.w / 2), y: this.snap(pt.y - obj.sprite.h / 2) };
      editRoom().scene.push(inst);
      state.selectedInstanceId = inst.id;
      // (one at a time unless ＋ Many is on: back to 👆 Select with the new copy picked, ready to move)
      if (!state.placeMany) { state.tool = 'move'; state.selectedIds = [inst.id]; state.selectedObjectId = obj.id; changed('all'); return; }
      changed('scene');
      return;
    }
    // 🖼 A UI piece (a text, a button, a bar...) tapped with ✋ Move: it's picked, in the 🖼 UI tool, its settings open
    // (no copy under the finger: the copies come first, the UI pieces over the room after them)
    if (state.tool === 'move' && !state.viewPan) {
      const ui = this.uiAt(pt);
      if (ui) {
        // (as 🔍 search picks one: the 🖼 UI tool, the piece picked, and its settings' sheet up)
        if (searchHooks.selectUi) searchHooks.selectUi(ui.owner, ui.id);
        else { state.tool = 'ui'; state.tab = 'object'; state.uiSel = { owner: ui.owner, id: ui.id }; if (ui.owner !== 'room') state.selectedObjectId = ui.owner; changed('all'); }
        changed('selection');
        toast('🖼 UI piece picked: its settings are open (✋ Move to go back to the room’s nodes)');
        return;
      }
    }
    // Empty space: drag it to move round the room (zoomed in); a tap deselects; a double tap fits the whole room again.
    const now = performance.now();
    if (now - this.lastTap < 300) { this.vz = 1; this.panX = this.panY = 0; this.draw(); }
    this.lastTap = now;
    // (🛤 on a path: a tap picks it, with the Path tool, to change its points)
    const onPath = state.tool === 'move' ? (this.pathPointAt(pt, 18 / this.scale) ?? this.pathLineAt(pt, 18 / this.scale))?.path : undefined;
    this.panning = { x: e.clientX, y: e.clientY, px: this.panX, py: this.panY, moved: false, path: onPath?.id };
    this.canvas.setPointerCapture(e.pointerId);
  }

  /** A corner taken (fx / fy: -1 its left / top, 1 its right / bottom): the opposite corner stays where it is. */
  private startSizing(e: PointerEvent, inst: Instance, obj: ObjectDef, pt: { x: number; y: number }, fx: -1 | 1 = 1, fy: -1 | 1 = 1) {
    const { w, h } = sizeOf(inst, obj);
    this.sizing = { id: inst.id, x: pt.x, y: pt.y, sx: inst.sx ?? 1, sy: inst.sy ?? 1, w, h, ax: fx > 0 ? inst.x : inst.x + w, ay: fy > 0 ? inst.y : inst.y + h, fx, fy };
    this.canvas.setPointerCapture(e.pointerId);
  }

  /** Dragging grows it to the right and down, its top-left corner staying put (like dragging its corner). */
  private resize(pt: { x: number; y: number }) {
    const s = this.sizing!;
    const inst = editRoom().scene.find((i) => i.id === s.id);
    const obj = inst && state.project.objects.find((o) => o.id === inst.objectId);
    if (!inst || !obj) return;
    const clamp = (v: number) => Math.max(SCALE_MIN, Math.min(SCALE_MAX, v));
    // (Snap: to tenths of its size)
    const round = (v: number) => (state.snap ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100);
    const kx = (s.w + (pt.x - s.x) * s.fx) / s.w, ky = (s.h + (pt.y - s.y) * s.fy) / s.h;
    if (state.scaleLinked) {
      const k = Math.abs(kx - 1) > Math.abs(ky - 1) ? kx : ky; // (the way the finger went furthest)
      inst.sx = round(clamp(s.sx * k));
      inst.sy = round(clamp(s.sy * k));
    } else {
      inst.sx = round(clamp(s.sx * kx));
      inst.sy = round(clamp(s.sy * ky));
    }
    // (taken by a left or top corner: its right or bottom edge stays put)
    const nw = obj.sprite.w * inst.sx, nh = obj.sprite.h * inst.sy;
    if (s.fx < 0) inst.x = Math.round(s.ax - nw);
    if (s.fy < 0) inst.y = Math.round(s.ay - nh);
    this.draw();
    this.onSized?.();
  }
  /** Told while a copy is being resized (the toolbar's size readout). */
  onSized: (() => void) | null = null;
  /** (v2.4) The one copy picked, tapped again (not dragged): its settings. */
  onRetap: (() => void) | null = null;
  /** (v2.4) Empty room tapped with 👆 Select: the room itself picked. */
  onEmptyTap: (() => void) | null = null;
  /** 🎥 A 3D camera's 🎥 tapped in the room: picked (again: its settings). */
  onCamPick: ((id: string) => void) | null = null;

  /** 🎥 Where a camera's 🎥 is drawn in the room: a static one where it stands (free to drag); one on a node by that
   *  node's first copy here (the `k`th of them there). Null: its node isn't in this room. */
  private camSpot(c: Camera3D, k: number): { x: number; y: number; free: boolean } | null {
    const room = editRoom(), p = state.project;
    if (c.kind === 'static' && c.look !== 'ride') {
      const RW = Math.max(p.settings.width, room.width ?? 0), RH = Math.max(p.settings.height, room.height ?? 0);
      return { x: c.x ?? RW / 2, y: c.y ?? RH / 2, free: true };
    }
    const at = this.camNode(c.node);
    return at ? { x: at.x + at.w + 16 / this.scale, y: at.y - (10 + 38 * k) / this.scale, free: false } : null;
  }
  /** (a node a camera is on, as placed here: '@player' the first playable one's copy) */
  private camNode(node: string | undefined): { x: number; y: number; w: number; h: number } | null {
    if (!node) return null;
    const room = editRoom(), p = state.project;
    const obj = node === '@player' ? p.objects.find((o) => o.playable && room.scene.some((i) => i.objectId === o.id)) : p.objects.find((o) => o.name === node);
    const inst = obj && room.scene.find((i) => i.objectId === obj.id);
    if (!obj || !inst) return null;
    const { w, h } = sizeOf(inst, obj);
    return { x: inst.x, y: inst.y, w, h };
  }
  /** 🎥 The camera whose 🎥 is under a finger. */
  private cameraAt(pt: { x: number; y: number }): { c: Camera3D; free: boolean; x: number; y: number } | null {
    const cams = editRoom().cameras3d ?? [];
    const reach = 22 / this.scale;
    let k = 0;
    for (const c of cams) {
      const at = this.camSpot(c, c.kind === 'static' && c.look !== 'ride' ? 0 : k++);
      if (at && Math.hypot(pt.x - at.x, pt.y - at.y) < reach) return { c, ...at };
    }
    return null;
  }
  /** 🎥 The room's 3D cameras: a static one where it stands, with the way it looks (or a line to what it tracks); one
   *  on a node beside that node. The one picked brighter. */
  private drawCameras(ctx: CanvasRenderingContext2D) {
    const cams = editRoom().cameras3d ?? [];
    const sc = this.scale;
    let k = 0;
    for (const c of cams) {
      const at = this.camSpot(c, c.kind === 'static' && c.look !== 'ride' ? 0 : k++);
      if (!at) continue;
      const on = state.cam3dSel === c.id;
      ctx.save();
      if (at.free && (c.look ?? 'fixed') === 'fixed') {
        // (its view on the floor: the way its yaw looks, as wide as its lens)
        const yaw = (camNum(c, 'yaw') * Math.PI) / 180, half = ((c.fov ?? CAM3D_DEFAULT.static.fov) * Math.PI) / 360, len = (on ? 90 : 60) / sc;
        ctx.fillStyle = on ? 'rgba(255,176,32,0.28)' : 'rgba(255,176,32,0.14)';
        ctx.beginPath(); ctx.moveTo(at.x, at.y);
        ctx.lineTo(at.x + Math.sin(yaw - half) * len, at.y - Math.cos(yaw - half) * len);
        ctx.lineTo(at.x + Math.sin(yaw + half) * len, at.y - Math.cos(yaw + half) * len);
        ctx.closePath(); ctx.fill();
      }
      if (at.free && c.look === 'track') {
        const n = this.camNode(c.node);
        if (n) { ctx.strokeStyle = on ? '#ffb020' : 'rgba(255,176,32,0.5)'; ctx.lineWidth = 1.5 / sc; ctx.setLineDash([6 / sc, 4 / sc]); ctx.beginPath(); ctx.moveTo(at.x, at.y); ctx.lineTo(n.x + n.w / 2, n.y + n.h / 2); ctx.stroke(); ctx.setLineDash([]); }
      }
      const r = (on ? 17 : 14) / sc;
      ctx.fillStyle = on ? 'rgba(77,163,255,0.85)' : 'rgba(20,22,28,0.75)';
      ctx.strokeStyle = on ? '#ffffff' : '#ffb020'; ctx.lineWidth = (on ? 2.5 : 1.5) / sc;
      ctx.beginPath(); ctx.arc(at.x, at.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.font = `${(on ? 18 : 15) / sc}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🎥', at.x, at.y + 1 / sc);
      // (its name: under a static one; beside one on a node, whose 🎥s stack up over it)
      ctx.font = `${11 / sc}px system-ui, sans-serif`;
      ctx.fillStyle = on ? '#ffffff' : '#ffcf70';
      if (at.free) { ctx.textBaseline = 'top'; ctx.fillText(c.name, at.x, at.y + r + 2 / sc); }
      else { ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(c.name, at.x + r + 4 / sc, at.y); }
      ctx.restore();
    }
  }

  private move(e: PointerEvent) {
    if (this.camDrag) {
      const d = this.camDrag;
      if (!d.free || (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6)) return;
      d.moved = true;
      const cam = editRoom().cameras3d?.find((c) => c.id === d.id), pt = this.toScene(e);
      if (cam) { cam.x = this.snap(pt.x - d.dx); cam.y = this.snap(pt.y - d.dy); this.draw(); }
      return;
    }
    if (this.uiDrag) { this.uiMove(this.toScene(e)); return; }
    if (this.painting) { this.paint(this.toScene(e)); return; }
    if (this.shapeDrag) { const q = this.toScene(e); this.shapeDrag.bx = q.x; this.shapeDrag.by = q.y; this.draw(); return; }
    if (this.shaping) { this.shape(this.toScene(e)); return; }
    if (state.tool === 'terrain') { this.brushAt = this.toScene(e); this.draw(); }
    if (this.pointDrag) {
      const d = this.pointDrag;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
      if (!d.moved) { d.moved = true; clearTimeout(d.timer); }
      const pt = this.toScene(e), path = editRoom().paths?.find((p) => p.id === d.path);
      if (path) { path.points[d.i] = { x: this.snap(pt.x), y: this.snap(pt.y) }; this.draw(); }
      return;
    }
    if (this.panning) {
      const p = this.panning, dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) p.moved = true;
      if (p.moved) { this.panX = p.px + dx; this.panY = p.py + dy; this.draw(); }
      return;
    }
    if (this.sizing) { this.resize(this.toScene(e)); return; }
    if (this.turning) { this.turn(this.toScene(e)); return; }
    if (!this.drag) return;
    if (this.press && Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > 8) this.endPress();
    const pt = this.toScene(e), d = this.drag;
    if (!d.moved && Math.hypot(pt.x - d.x0, pt.y - d.y0) * this.scale < 4) return;
    d.moved = true;
    const room = editRoom(), p = state.project;
    // (🔒 only locked ones picked: they stay, and say so once)
    if (!d.starts.length) { if (!this.toldLocked) { this.toldLocked = true; toast('🔒 Locked: unlock it (its 🔒 in the toolbar) to move it'); } return; }
    // (the one under the finger snaps; the others keep their places round it)
    const lead = d.starts.find((q) => q.id === d.id) ?? d.starts[0];
    const nx = this.snap(lead.x + (pt.x - d.x0)), ny = this.snap(lead.y + (pt.y - d.y0));
    for (const q of d.starts) {
      const inst = room.scene.find((i) => i.id === q.id);
      if (!inst) continue;
      inst.x = q.x + (nx - lead.x);
      inst.y = q.y + (ny - lead.y);
      // (📌 pinned: its pin's numbers follow where it's dragged to)
      if (inst.at) {
        const o = p.objects.find((x) => x.id === inst.objectId);
        if (o) { const { w, h } = sizeOf(inst, o); inst.at = anchorFor(inst.at.pin, inst.x, inst.y, w, h, Math.max(p.settings.width, room.width ?? 0), Math.max(p.settings.height, room.height ?? 0)); }
      }
    }
    this.draw();
  }
  private toldLocked = false;

  /** ☑ A long press on a copy: picked together with the ones picked before, or taken out of them. */
  private longPress(id: string, before: string[]) {
    this.press = null;
    if (this.drag?.moved) return;
    const room = editRoom();
    if (this.drag) this.drag.again = false;
    const ids = before.includes(id) && before.length > 1 ? before.filter((x) => x !== id) : [...new Set([...before, id])];
    state.selectedIds = ids.filter((x) => room.scene.some((i) => i.id === x));
    state.selectedInstanceId = state.selectedIds.includes(id) ? id : state.selectedIds[state.selectedIds.length - 1] ?? null;
    const o = room.scene.find((i) => i.id === state.selectedInstanceId);
    if (o) state.selectedObjectId = o.objectId;
    this.drag = null;
    navigator.vibrate?.(15);
    toast(state.selectedIds.length > 1 ? `☑ ${state.selectedIds.length} picked: drag one to move them all` : '☑ One picked', 1400);
    changed('selection');
    if (state.selectedInstanceId) this.showTrash(state.selectedInstanceId);
  }
  private trashEl: HTMLElement | null = null;
  private trashTimer = 0;
  private hideTrash() { clearTimeout(this.trashTimer); this.trashEl?.remove(); this.trashEl = null; }
  /** 📋 🗑 </> A held copy gets a little bar: Duplicate, Delete and Code (its blocks, code or both). */
  private showTrash(id: string) {
    this.hideTrash();
    const b = this.screenBox(id); if (!b) return;
    const r = this.canvas.getBoundingClientRect();
    const wrap = document.createElement('div');
    const btn = (name: string, label: string, color: string, bg: string, act: () => void) => {
      const el = document.createElement('button');
      el.type = 'button'; el.setAttribute('aria-label', label); el.title = label;
      const ic = icon(name); if (ic) el.append(ic); else el.textContent = label;
      el.style.cssText = `width:52px;height:52px;border-radius:26px;border:2px solid ${color};background:${bg};color:${color};display:flex;align-items:center;justify-content:center;padding:0;box-shadow:0 4px 14px rgba(0,0,0,.5)`;
      const svg = el.querySelector('svg'); if (svg) { svg.style.width = '26px'; svg.style.height = '26px'; }
      el.addEventListener('click', () => { this.hideTrash(); act(); });
      return el;
    };
    wrap.append(
      btn('duplicate', 'Duplicate', '#5aa7ff', '#13203a', () => void import('./roomStage').then((m) => m.duplicatePicked())),
      btn('delete', 'Delete', '#ff6b6b', '#2a1417', () => {
        const ids = new Set(pickedIds()), room = editRoom();
        room.scene = room.scene.filter((i) => !ids.has(i.id));
        state.selectedInstanceId = null; state.selectedIds = [];
        changed('scene'); toast('🗑 Deleted (↩ Undo brings it back)', 1800);
      }),
      btn('code', 'Code', '#4ddc8a', '#12261c', () => window.dispatchEvent(new CustomEvent('pf:code'))));
    const w = 52 * 3 + 10 * 2;
    const x = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + b.x + b.w / 2 - w / 2));
    let y = r.top + b.y - 66; if (y < 8) y = r.top + b.y + b.h + 14;
    wrap.style.cssText = `position:fixed;left:${x}px;top:${y}px;display:flex;gap:10px;z-index:90`;
    wrap.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    document.body.appendChild(wrap); this.trashEl = wrap;
    this.trashTimer = window.setTimeout(() => this.hideTrash(), 6000);
  }
  private endPress() { if (this.press) { clearTimeout(this.press.timer); this.press = null; } }

  /** 🔄 The turn handle dragged round its middle: 🔹 the copy's own turn (in 15° steps with ▦ Snap). */
  private turn(pt: { x: number; y: number }) {
    const t = this.turning!, inst = editRoom().scene.find((i) => i.id === t.id);
    if (!inst) return;
    let deg = (Math.atan2(-(pt.x - t.cx), -(pt.y - t.cy)) * 180) / Math.PI;
    deg = ((deg % 360) + 360) % 360;
    deg = state.snap ? Math.round(deg / 15) * 15 % 360 : Math.round(deg);
    if (deg) (inst.own ??= {}).angle = deg;
    else if (inst.own) { delete inst.own.angle; if (!Object.keys(inst.own).length) delete inst.own; }
    this.draw();
  }

  /** ✥ Where a copy's drag handle is: under its bottom middle. */
  private dragHandle(inst: Instance, w: number, h: number) {
    return { x: inst.x + w / 2, y: inst.y + h + 26 / this.scale };
  }

  /** 🔄 Where a copy's turn handle is: over its 📍 pivot, past its top, turned with it (it turns round its pivot). */
  private turnHandle(inst: Instance, w: number, h: number) {
    const obj = state.project.objects.find((o) => o.id === inst.objectId);
    const pv = obj ? pivotOf(obj.sprite) : { x: 0.5, y: 0.5 };
    const a = ((inst.own?.angle ?? 0) * Math.PI) / 180, d = pv.y * h + 26 / this.scale;
    return { x: inst.x + pv.x * w - d * Math.sin(a), y: inst.y + pv.y * h - d * Math.cos(a) };
  }

  /** 🔍 How far the view is zoomed: 1 when the room and everything in it fit. */
  get zoom() { return this.vz; }
  /** 🔍 Zoom the view to z (1: everything fits), round the middle of what's seen of the room. */
  setZoom(z: number) {
    const r = this.canvas.getBoundingClientRect(), ins = this.insets;
    this.zoomAt(r.left + ins.l + (r.width - ins.l - ins.r) / 2, r.top + ins.t + (r.height - ins.t - ins.b) / 2, z / this.vz);
  }
  /** ⛶ Back to the room and everything in it fitting (the room's ⛶, a double tap on empty space). */
  fitAll() { this.vz = 1; this.panX = this.panY = 0; this.draw(); }
  /** (told the zoom after each drawing: the room's 🔍 says it) */
  onZoom: ((z: number) => void) | null = null;

  /** Where a copy is on the screen (CSS pixels, from the canvas's top-left): for the toolbar that floats by it. */
  screenBox(id: string): { x: number; y: number; w: number; h: number } | null {
    const inst = editRoom().scene.find((i) => i.id === id);
    const obj = inst && state.project.objects.find((o) => o.id === inst.objectId);
    if (!inst || !obj) return null;
    const { w, h } = sizeOf(inst, obj);
    // (a turned one: the box round it as turned)
    const a = ((inst.own?.angle ?? 0) * Math.PI) / 180, c = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a));
    const bw = w * c + h * sn, bh = w * sn + h * c, cx = inst.x + w / 2, cy = inst.y + h / 2;
    return { x: (cx - bw / 2) * this.scale + this.offX, y: (cy - bh / 2) * this.scale + this.offY, w: bw * this.scale, h: bh * this.scale };
  }
  /** 🎮 Room kept clear round the edges (CSS pixels) for what floats over it: the room fits inside the rest. */
  insets = { l: 0, t: 0, r: 0, b: 0 };
  /** Told after each drawing of the room (the floating toolbar follows). */
  onDrawn: (() => void) | null = null;

  private up() {
    if (this.camDrag) { const d = this.camDrag; this.camDrag = null; if (d.moved) { changed('scene'); changed('inspector'); } else if (d.again) this.onCamPick?.(d.id); return; }
    // (a piece resized: its panel too -- a text's size follows its box)
    if (this.uiDrag) { const sized = this.uiDrag.mode === 'size'; this.uiDrag = null; changed(sized ? 'all' : 'scene'); return; }
    if (this.painting) { this.painting = false; this.paintFrom = null; changed('scene'); return; }
    if (this.shapeDrag) {
      const d = this.shapeDrag; this.shapeDrag = null;
      const s = editRoom().tiles?.size || TILE_SIZE;
      this.layCells(state.tileShape === 'circle' ? cellsInCircle(s, d.ax, d.ay, d.bx, d.by) : cellsInBox(s, d.ax, d.ay, d.bx, d.by));
      return;
    }
    if (this.shaping) { this.shaping = false; changed('scene'); return; }
    if (this.pointDrag) { clearTimeout(this.pointDrag.timer); this.pointDrag = null; changed('scene'); return; }
    if (this.panning) {
      const tap = !this.panning.moved, at = this.pathTap, path = this.panning.path;
      this.panning = null; this.pathTap = null;
      // (🛤 a tap with the Path tool: a point; on a path with ✋ Move: that path, with the Path tool; any other tap,
      // not a drag: deselect)
      if (tap && at) this.addPathPoint(at);
      else if (tap && path && state.tool === 'move') {
        state.tool = 'path'; state.pathId = path;
        const name = editRoom().paths?.find((q) => q.id === path)?.name ?? 'the path';
        toast(`🛤 ${name} · drag a point · tap the line to add · hold to remove`, 2600);
        changed('all');
      } else if (tap && state.tool !== 'path' && !state.viewPan) {
        state.selectedInstanceId = null; if (state.tool === 'ui') state.uiSel = null;
        // (v2.4: empty room tapped with 👆 Select is the room itself, picked -- its own settings in 🔧 Inspector)
        if (state.tool === 'move' && this.onEmptyTap) this.onEmptyTap(); else changed('selection');
      }
      // (a tap while 🤚 moves the view changes nothing: said, so it's not a mystery why a point won't move)
      else if (tap && state.viewPan) toast('🤚 Only moving the view · tap 🤚 to edit again', 2600);
      return;
    }
    this.endPress();
    if (this.sizing) { this.sizing = null; changed('scene'); }
    if (this.turning) { this.turning = null; changed('all'); }
    if (this.drag) { const moved = this.drag.moved, again = this.drag.again; this.drag = null; this.toldLocked = false; if (moved) changed('scene'); else if (again) this.onRetap?.(); }
  }

  /** Draw the room, then tell whatever floats over it (the copy's toolbar) to follow. */
  draw() {
    // 👻 a ghost preview: the project as the changes being looked at would leave it, drawn in the real one's place
    const ghost = state.ghost, real = state.project;
    if (ghost) { this.realProject = real; state.project = ghost.project; }
    try { this.drawRoom(); } finally { state.project = real; this.realProject = null; }
    this.onDrawn?.(); this.onZoom?.(this.vz);
  }

  /** 👻 A ghost preview's marks over the room (in the room's own units): what's new outlined bright, a node whose look
   *  changes outlined gold, what would go drawn faint and crossed out. */
  private drawGhostMarks(ctx: CanvasRenderingContext2D, p: import('../types').Project) {
    const g = state.ghost!;
    ctx.save();
    ctx.lineWidth = 2.5 / this.scale;
    ctx.font = `${11 / this.scale}px system-ui, sans-serif`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    for (const inst of editRoom().scene) {
      const o = p.objects.find((x) => x.id === inst.objectId);
      if (!o) continue;
      const fresh = g.fresh.has(inst.id), changed = g.changed.has(inst.objectId);
      if (!fresh && !changed) continue;
      const { w, h } = sizeOf(inst, o);
      ctx.strokeStyle = fresh ? '#5ee6ff' : '#ffd166';
      ctx.setLineDash(fresh ? [6 / this.scale, 4 / this.scale] : []);
      ctx.strokeRect(inst.x - 3 / this.scale, inst.y - 3 / this.scale, w + 6 / this.scale, h + 6 / this.scale);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillText(fresh ? '✨ new' : '✏️ changes', inst.x, inst.y - 5 / this.scale);
    }
    ctx.setLineDash([]);
    // (what would go: the real project's copies, in this room)
    const real = this.realProject ?? p;
    for (const inst of g.gone) {
      const o = real.objects.find((x) => x.id === inst.objectId);
      if (!o) continue;
      const { w, h } = sizeOf(inst, o);
      ctx.globalAlpha = 0.35;
      drawSprite(ctx, o.sprite, inst.x, inst.y, w, h, o.sprite.color, o.sprite.emoji ?? '', this.images, 0, false);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#ff5a6a';
      ctx.beginPath(); ctx.moveTo(inst.x, inst.y); ctx.lineTo(inst.x + w, inst.y + h); ctx.moveTo(inst.x + w, inst.y); ctx.lineTo(inst.x, inst.y + h); ctx.stroke();
    }
    ctx.restore();
  }
  /** (the real project while a ghost is drawn in its place) */
  private realProject: import('../types').Project | null = null;

  private drawRoom() {
    const { canvas, ctx } = this;
    const p = state.project;
    const dpr = window.devicePixelRatio || 1;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (!cw || !ch) return;
    // (🔷 zoomed in on a picked copy when the room's space changes -- the Node sheet up over it, the phone turned --
    // the view centres on that copy, not the room's middle: it stays in sight as its settings are changed)
    let centrePicked = false;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      // (the phone turned, or the window sized: the view centred again, at the zoom it had)
      if (canvas.width && (Math.abs(canvas.width / dpr - cw) > 40 || Math.abs(canvas.height / dpr - ch) > 40)) { this.panX = 0; this.panY = 0; centrePicked = true; }
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    const pad = 12;
    // 📐 the room's own size (bigger than the screen when it's set so)
    const room = editRoom(), RW = Math.max(p.settings.width, room.width ?? 0), RH = Math.max(p.settings.height, room.height ?? 0);
    // 📌 pinned copies: where their pins put them in the room as it is now (its size follows the screen's)
    for (const i of room.scene) if (i.at) { const o = p.objects.find((x) => x.id === i.objectId); if (o) { const { w, h } = sizeOf(i, o); const q = placedAt(i.at, w, h, RW, RH); i.x = q.x; i.y = q.y; } }
    // (📌 UI on the whole screen, the UI tool out: the phone's screen around the game shows whole too)
    // (and everything in it, outside it too: copies and path points past its edges -- held upright, a sideways
    // game's road runs past a room that's the phone's shape -- so every one of them can be seen and reached; kept
    // still while something is dragged, so the view doesn't shrink under the finger)
    let x0 = 0, y0 = 0, x1 = RW, y1 = RH;
    const take = (ax: number, ay: number, bx2: number, by2: number) => { x0 = Math.min(x0, ax); y0 = Math.min(y0, ay); x1 = Math.max(x1, bx2); y1 = Math.max(y1, by2); };
    for (const path of room.paths ?? []) for (const q of path.points) take(q.x - 16, q.y - 16, q.x + 16, q.y + 16);
    for (const i of room.scene) { const o = p.objects.find((x) => x.id === i.objectId); if (o) { const { w, h } = sizeOf(i, o); take(i.x, i.y, i.x + w, i.y + h); } }
    if (p.settings.fit === 'ui' && state.tool === 'ui') { const s = this.screenRect(); take(s.x, s.y, s.x + s.w, s.y + s.h); }
    const busy = this.drag || this.sizing || this.pointDrag || this.turning || this.pinch;
    if (!busy || !this.fitBox) this.fitBox = { bx: x0, by: y0, bw: x1 - x0, bh: y1 - y0 };
    const { bx, by, bw, bh } = this.fitBox;
    // (🎮 what floats over the room -- the tools, the nodes, a drawer -- is kept clear of it: insets)
    const ins = this.insets, iw = Math.max(80, cw - ins.l - ins.r), ih = Math.max(80, ch - ins.t - ins.b);
    this.scale = Math.min((iw - pad * 2) / bw, (ih - pad * 2) / bh) * this.vz;
    // (it moves past the room and what's in it by a third of the view, at any zoom: room to add a point out there)
    const lim = (pan: number, size: number, view: number) => { const spare = Math.max(0, (size * this.scale - view) / 2) + view * 0.35; return Math.max(-spare, Math.min(spare, pan)); };
    if (centrePicked && this.vz > 1) {
      const pi = room.scene.find((i) => i.id === state.selectedInstanceId), po = pi && p.objects.find((x) => x.id === pi.objectId);
      if (pi && po) { const { w, h } = sizeOf(pi, po); this.panX = (bx + bw / 2 - (pi.x + w / 2)) * this.scale; this.panY = (by + bh / 2 - (pi.y + h / 2)) * this.scale; }
    }
    this.panX = lim(this.panX, bw, iw); this.panY = lim(this.panY, bh, ih);
    this.offX = ins.l + (iw - bw * this.scale) / 2 - bx * this.scale + this.panX;
    this.offY = ins.t + (ih - bh * this.scale) / 2 - by * this.scale + this.panY;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#16171b';
    ctx.fillRect(0, 0, cw, ch);
    ctx.translate(this.offX, this.offY);
    ctx.scale(this.scale, this.scale);

    // Scene background + grid
    ctx.fillStyle = room.background ?? p.settings.background;
    ctx.fillRect(0, 0, RW, RH);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1 / this.scale;
    ctx.beginPath();
    for (let x = 0; x <= RW; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, RH); }
    for (let y = 0; y <= RH; y += 40) { ctx.moveTo(0, y); ctx.lineTo(RW, y); }
    ctx.stroke();

    // ⛰ its terrain's grounds (shaded by height), then 🧱 its tiles (solid ones outlined while painting)
    drawTerrain2D(ctx, room.terrain, 0, 0, RW, RH);
    drawTiles(ctx, room.tiles, tileDefs(p.tiles), this.images, 0, 0, RW, RH, state.tool === 'tiles');
    // ▦ painting tiles (or a room that shows its grid): its cells' lines; a box, an oval or a polygon on its way
    if (state.tool === 'tiles' || room.tiles?.showGrid) drawGridLines(ctx, room.tiles?.size || TILE_SIZE, 0, 0, RW, RH, state.tool === 'tiles' ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.18)');
    if (state.tool === 'tiles') {
      const s = room.tiles?.size || TILE_SIZE, d = this.shapeDrag;
      const pre = d ? (state.tileShape === 'circle' ? cellsInCircle(s, d.ax, d.ay, d.bx, d.by) : cellsInBox(s, d.ax, d.ay, d.bx, d.by)) : [];
      ctx.fillStyle = state.tileBrush ? 'rgba(255,211,77,0.35)' : 'rgba(255,80,80,0.35)';
      for (const [c, r] of pre) ctx.fillRect(c * s, r * s, s, s);
      const pts = state.polyPts;
      if (pts.length) {
        ctx.save(); ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 2 / this.scale; ctx.setLineDash([6 / this.scale, 4 / this.scale]);
        ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#ffd34d';
        for (const [i, q] of pts.entries()) { ctx.beginPath(); ctx.arc(q.x, q.y, (i ? 4 : 7) / this.scale, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
    }

    // Instances
    // (by layer, as the game draws them: 🔹 a copy's own layer too)
    const layerOf = (i: Instance) => i.own?.layer ?? p.objects.find((o) => o.id === i.objectId)?.layer ?? 0;
    const picked = pickedIds();
    for (const inst of editRoom().scene.slice().sort((a, b) => layerOf(a) - layerOf(b))) {
      const obj = p.objects.find((o) => o.id === inst.objectId);
      if (!obj) continue;
      // (a live model's picture that changed since the images were loaded)
      const thumb = obj.sprite.shape === 'model' ? obj.sprite.model?.thumb : undefined;
      if (thumb && !this.images.has(thumb)) {
        const img = new Image();
        // (once in, its picture before is let go: a character's is taken again after each change)
        img.onload = () => {
          const before = this.shownOf.get(obj.id);
          if (obj.sprite.model?.thumb === thumb) { this.shownOf.set(obj.id, thumb); if (before && before !== thumb) this.images.delete(before); }
          this.draw();
        };
        img.src = thumb;
        this.images.set(thumb, img);
      }
      // (its new picture still loading: the one before stays, no grey flash)
      let sprite = obj.sprite;
      const img = thumb ? this.images.get(thumb) : undefined;
      if (thumb && !(img?.complete && img.naturalWidth)) {
        const before = this.shownOf.get(obj.id);
        if (before) sprite = { ...obj.sprite, model: { ...obj.sprite.model!, thumb: before } };
      }
      const { w, h } = sizeOf(inst, obj);
      // 🔹 its own colour, emoji, turn and mirror over its node's (copies.ts); one that starts hidden is shown faint
      const look = lookOf(inst, obj);
      if (look.hidden) { ctx.save(); ctx.globalAlpha = 0.35; }
      drawSprite(ctx, sprite, inst.x, inst.y, w, h, look.color, look.emoji, this.images, look.angle, look.flipX);
      if (look.hidden) ctx.restore();
      // 👻 not drawn in play (a controller): here a dashed box with its name, so it can be found and moved
      if (obj.sprite.shape === 'none') {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 1.5 / this.scale;
        ctx.setLineDash([5 / this.scale, 4 / this.scale]);
        ctx.strokeRect(inst.x, inst.y, w, h);
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.font = `${Math.max(9, Math.min(14, h / 3))}px system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('👻 ' + obj.name, inst.x + w / 2, inst.y + h / 2, Math.max(w, 60));
        ctx.restore();
      }
      // 🔲 a board: its cells, as they'll be in play
      if (obj.grid) drawGridCells(ctx, obj.grid, inst.x, inst.y);
      // ☑ picked together with the one the panels show: a lighter outline
      if (inst.id !== state.selectedInstanceId && picked.includes(inst.id)) {
        ctx.save();
        ctx.strokeStyle = 'rgba(77,163,255,0.85)'; ctx.lineWidth = 2 / this.scale; ctx.setLineDash([3 / this.scale, 3 / this.scale]);
        turnArt(ctx, obj.sprite, inst.x, inst.y, w, h, look.angle, look.flipX, false);
        ctx.strokeRect(inst.x - 3, inst.y - 3, w + 6, h + 6);
        ctx.restore();
      }
      // 🔒 locked: a small lock on it (picked or not)
      if (inst.locked) {
        ctx.save();
        const fs = 11 / this.scale;
        ctx.font = `${fs}px system-ui, "Apple Color Emoji", sans-serif`; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
        ctx.fillText('🔒', inst.x + w + 2 / this.scale, inst.y - fs - 1 / this.scale);
        ctx.restore();
      }
      if (inst.id === state.selectedInstanceId) {
        ctx.strokeStyle = '#4da3ff';
        ctx.lineWidth = 2 / this.scale;
        ctx.setLineDash([6 / this.scale, 4 / this.scale]);
        // (🔹 a copy turned or mirrored: its outline turned with it, round its 📍 pivot as the art is)
        ctx.save();
        turnArt(ctx, obj.sprite, inst.x, inst.y, w, h, look.angle, look.flipX, false);
        ctx.strokeRect(inst.x - 3, inst.y - 3, w + 6, h + 6);
        ctx.setLineDash([]);
        // 📍 its pivot (✛) and points, where they are as it's placed (turned with it)
        markPlacedPoints(ctx, obj, inst.x, inst.y, w, h, this.scale);
        ctx.restore();
        // 🏷️ its ID (code reaches this one copy by it)
        if (inst.name) {
          ctx.save();
          const fs = 12 / this.scale;
          ctx.font = `600 ${fs}px system-ui, sans-serif`;
          // (under it: over it is where its own UI sits)
          ctx.textAlign = 'left'; ctx.textBaseline = 'top';
          const tw = ctx.measureText('🏷️ ' + inst.name).width;
          const ty = inst.y + h + 6 / this.scale;
          ctx.fillStyle = 'rgba(20,24,34,0.85)';
          ctx.fillRect(inst.x - 3, ty, tw + 8 / this.scale, fs * 1.4);
          ctx.fillStyle = '#9cc4ff';
          ctx.fillText('🏷️ ' + inst.name, inst.x - 3 + 4 / this.scale, ty + fs * 0.2);
          ctx.restore();
        }
        // its handles (not on a 🔒 locked one, nor with several picked): 🔄 a turn handle over it, and its four
        // corners to size it (not on a copy turned of its own: its size is in the panel's 🔹 Size)
        if (state.tool !== 'place' && !inst.locked && picked.length < 2) {
          const r = 7 / this.scale;
          ctx.save();
          ctx.fillStyle = '#4da3ff';
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 1.5 / this.scale;
          if (!look.angle && (!look.flipX || pivotOf(obj.sprite).x === 0.5)) for (const [cx, cy] of [[inst.x, inst.y], [inst.x + w, inst.y], [inst.x, inst.y + h], [inst.x + w, inst.y + h]]) {
            ctx.beginPath(); ctx.rect(cx - r, cy - r, r * 2, r * 2); ctx.fill(); ctx.stroke();
          }
          const pv = pivotOf(obj.sprite), t = this.turnHandle(inst, w, h), a = (look.angle * Math.PI) / 180, top = { x: inst.x + pv.x * w - (pv.y * h + 3) * Math.sin(a), y: inst.y + pv.y * h - (pv.y * h + 3) * Math.cos(a) };
          ctx.strokeStyle = '#4da3ff'; ctx.lineWidth = 2 / this.scale;
          ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(t.x, t.y); ctx.stroke();
          const knob = (x: number, y: number, glyph: (k: number) => void) => {
            const k = 1 / this.scale;
            ctx.setLineDash([]); ctx.fillStyle = '#16233a'; ctx.strokeStyle = '#4da3ff'; ctx.lineWidth = 2 * k;
            ctx.beginPath(); ctx.arc(x, y, 13 * k, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.save(); ctx.translate(x, y); ctx.strokeStyle = '#ffffff'; ctx.fillStyle = '#ffffff'; ctx.lineWidth = 1.8 * k; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            glyph(k); ctx.restore();
          };
          // 🔄 Rotate: a circling arrow
          knob(t.x, t.y, (k) => { ctx.beginPath(); ctx.arc(0, 0, 6 * k, -Math.PI * 0.15, Math.PI * 1.45); ctx.stroke(); ctx.beginPath(); ctx.moveTo(5.5 * k, -6.5 * k); ctx.lineTo(7.5 * k, -1.5 * k); ctx.lineTo(2.5 * k, -3 * k); ctx.closePath(); ctx.fill(); });
          // ✥ Drag: four arrows
          const dg = this.dragHandle(inst, w, h);
          knob(dg.x, dg.y, (k) => { ctx.beginPath(); ctx.moveTo(-7 * k, 0); ctx.lineTo(7 * k, 0); ctx.moveTo(0, -7 * k); ctx.lineTo(0, 7 * k); ctx.stroke(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.beginPath(); ctx.moveTo(dx * 7.5 * k, dy * 7.5 * k); ctx.lineTo(dx * 4 * k - dy * 2.5 * k, dy * 4 * k + dx * 2.5 * k); ctx.lineTo(dx * 4 * k + dy * 2.5 * k, dy * 4 * k - dx * 2.5 * k); ctx.closePath(); ctx.fill(); } });
          // ⤡ Resize: a diagonal two-headed arrow on the bottom-right corner
          if (!look.angle) knob(inst.x + w, inst.y + h, (k) => { ctx.beginPath(); ctx.moveTo(-5 * k, -5 * k); ctx.lineTo(5 * k, 5 * k); ctx.stroke(); for (const sgn of [1, -1]) { ctx.beginPath(); ctx.moveTo(sgn * 6.5 * k, sgn * 6.5 * k); ctx.lineTo(sgn * 1.5 * k, sgn * 6.5 * k); ctx.lineTo(sgn * 6.5 * k, sgn * 1.5 * k); ctx.closePath(); ctx.fill(); } });
          ctx.restore();
        }
      }
    }

    // 🛤 its paths (the one being drawn brighter, with its points)
    for (const path of room.paths ?? []) {
      if (!path.points.length) continue;
      const on = state.tool === 'path' && path.id === state.pathId;
      ctx.strokeStyle = on ? '#4dd0e1' : 'rgba(77,208,225,0.45)';
      ctx.lineWidth = (on ? 3 : 2) / this.scale;
      ctx.setLineDash(on ? [] : [8 / this.scale, 5 / this.scale]);
      ctx.beginPath();
      path.points.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
      if (path.closed) ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
      if (state.tool === 'path') path.points.forEach((q, i) => {
        ctx.fillStyle = i === 0 ? '#2fae66' : on ? '#4dd0e1' : 'rgba(77,208,225,0.6)';
        ctx.beginPath(); ctx.arc(q.x, q.y, (on ? 7 : 5) / this.scale, 0, Math.PI * 2); ctx.fill();
      });
      ctx.fillStyle = '#4dd0e1';
      ctx.font = `${11 / this.scale}px system-ui, sans-serif`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
      ctx.fillText(`🛤 ${path.name}`, path.points[0].x + 8 / this.scale, path.points[0].y - 6 / this.scale);
    }

    // 🎥 the room's 3D cameras
    this.drawCameras(ctx);

    // 🖼 the UI, as the game will draw it (with preview values)
    this.drawSceneUi(ctx);

    // ⛰ the brush
    if (state.tool === 'terrain' && this.brushAt) {
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 1.5 / this.scale;
      ctx.beginPath(); ctx.arc(this.brushAt.x, this.brushAt.y, state.terrainSize, 0, Math.PI * 2); ctx.stroke();
    }

    // Scene border
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1 / this.scale;
    ctx.strokeRect(0, 0, RW, RH);

    // 👻 a ghost preview's marks
    if (state.ghost) this.drawGhostMarks(ctx, p);

    // 🎥 a room bigger than the screen: what the camera shows as it starts (round what it follows)
    if (RW > p.settings.width || RH > p.settings.height || (room.camera?.zoom ?? 1) !== 1) {
      const cam = room.camera ?? {}, z = Math.max(0.25, Math.min(4, cam.zoom ?? 1));
      const vw = p.settings.width / z, vh = p.settings.height / z;
      let x = cam.x ?? 0, y = cam.y ?? 0;
      const obj = cam.follow ? p.objects.find((o) => o.name === cam.follow) : undefined;
      const at = obj ? room.scene.find((i) => i.objectId === obj.id) : undefined;
      if (obj && at) { const { w, h } = sizeOf(at, obj); x = at.x + w / 2 - vw / 2; y = at.y + h / 2 - vh / 2; }
      x = RW <= vw ? (RW - vw) / 2 : Math.max(0, Math.min(RW - vw, x));
      y = RH <= vh ? (RH - vh) / 2 : Math.max(0, Math.min(RH - vh, y));
      ctx.setLineDash([10 / this.scale, 6 / this.scale]);
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2 / this.scale;
      ctx.strokeRect(x, y, vw, vh);
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffd166';
      ctx.font = `${12 / this.scale}px system-ui, sans-serif`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillText(obj ? `🎥 screen · follows ${obj.name}` : '🎥 screen', x + 6 / this.scale, y + 6 / this.scale);
    }
  }
}

/** 🔲 A board's cells in the scene (open soft, locked dark with 🔒), as play draws them. */
function drawGridCells(ctx: CanvasRenderingContext2D, d: import('../types').GridDef, x0: number, y0: number) {
  const cells = gridCells(d, d.cols, d.rows), k = d.cell, gap = d.gap ?? 4;
  for (let r = 0; r < d.rows; r++) for (let c = 0; c < d.cols; c++) {
    const st = cells[r * d.cols + c];
    if (st === 'none') continue;
    ctx.fillStyle = st === 'open' ? d.open ?? 'rgba(235,220,200,0.85)' : d.locked ?? 'rgba(60,60,70,0.85)';
    ctx.fillRect(x0 + c * k + gap / 2, y0 + r * k + gap / 2, k - gap, k - gap);
    if (st === 'locked') { ctx.font = `${Math.round(k * 0.35)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('🔒', x0 + c * k + k / 2, y0 + r * k + k / 2); }
  }
}
