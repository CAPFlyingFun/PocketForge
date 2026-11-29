// editor/sceneView.ts
// ------------------------------------------------------------
// The middle panel: your scene (room).
//   ✋ Move tool  – tap a thing to select it, drag to move it
//   ➕ Place tool – tap empty space to drop the selected object there
//   ⤢ Scale tool – drag a thing to make it bigger or smaller (its corner
//                  handle works with ✋ Move too)
// ------------------------------------------------------------
import { drawSprite } from '../runtime';
import { uid } from '../sample';
import { changed, editRoom, selectedObject, state } from './state';
import type { Instance, ObjectDef } from '../types';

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
  /** Each object's live-model picture last drawn (kept until its next one is in, then let go). */
  private shownOf = new Map<string, string>();
  private scale = 1;
  private offX = 0;
  private offY = 0;
  private drag: { id: string; dx: number; dy: number } | null = null;
  /** A resize in progress: where it started and the size it started at. */
  private sizing: { id: string; x: number; y: number; sx: number; sy: number; w: number; h: number } | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'scene-canvas';
    this.ctx = this.canvas.getContext('2d')!;
    this.canvas.style.touchAction = 'none';
    this.canvas.addEventListener('pointerdown', (e) => this.down(e));
    this.canvas.addEventListener('pointermove', (e) => this.move(e));
    this.canvas.addEventListener('pointerup', () => this.up());
    this.canvas.addEventListener('pointercancel', () => this.up());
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

  /** Screen point -> scene point. */
  private toScene(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - this.offX) / this.scale, y: (e.clientY - r.top - this.offY) / this.scale };
  }

  private hit(x: number, y: number) {
    const p = state.project;
    // Check from the top-most (last drawn: highest layer) down.
    const layerOf = (i: { objectId: string }) => p.objects.find((o) => o.id === i.objectId)?.layer ?? 0;
    const order = editRoom().scene.slice().sort((a, b) => layerOf(a) - layerOf(b));
    for (let i = order.length - 1; i >= 0; i--) {
      const inst = order[i];
      const obj = p.objects.find((o) => o.id === inst.objectId);
      if (!obj) continue;
      const { w, h } = sizeOf(inst, obj);
      if (x >= inst.x && x <= inst.x + w && y >= inst.y && y <= inst.y + h) return inst;
    }
    return null;
  }

  private snap(v: number) { return state.snap ? Math.round(v / 10) * 10 : Math.round(v); }

  private down(e: PointerEvent) {
    const pt = this.toScene(e);
    // The selected copy's corner handle resizes it (with ✋ Move or ⤢ Scale).
    const sel = editRoom().scene.find((i) => i.id === state.selectedInstanceId);
    const selObj = sel && state.project.objects.find((o) => o.id === sel.objectId);
    if (sel && selObj && state.tool !== 'place') {
      const { w, h } = sizeOf(sel, selObj);
      const reach = 22 / this.scale; // (a finger's reach, in scene pixels)
      if (Math.hypot(pt.x - (sel.x + w), pt.y - (sel.y + h)) < reach) { this.startSizing(e, sel, selObj, pt); return; }
    }
    const hit = this.hit(pt.x, pt.y);
    if (hit && state.tool === 'scale') {
      state.selectedInstanceId = hit.id;
      state.selectedObjectId = hit.objectId;
      this.startSizing(e, hit, state.project.objects.find((o) => o.id === hit.objectId)!, pt);
      changed('selection');
      return;
    }
    if (hit && state.tool === 'move') {
      state.selectedInstanceId = hit.id;
      state.selectedObjectId = hit.objectId; // also show its object in the inspector
      this.drag = { id: hit.id, dx: pt.x - hit.x, dy: pt.y - hit.y };
      this.canvas.setPointerCapture(e.pointerId);
      changed('selection');
      return;
    }
    if (state.tool === 'place') {
      const obj = selectedObject();
      if (!obj) return;
      const inst = { id: uid(), objectId: obj.id, x: this.snap(pt.x - obj.sprite.w / 2), y: this.snap(pt.y - obj.sprite.h / 2) };
      editRoom().scene.push(inst);
      state.selectedInstanceId = inst.id;
      changed('scene');
      return;
    }
    // Tapped empty space with the move tool: deselect.
    state.selectedInstanceId = null;
    changed('selection');
  }

  private startSizing(e: PointerEvent, inst: Instance, obj: ObjectDef, pt: { x: number; y: number }) {
    const { w, h } = sizeOf(inst, obj);
    this.sizing = { id: inst.id, x: pt.x, y: pt.y, sx: inst.sx ?? 1, sy: inst.sy ?? 1, w, h };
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
    const kx = (s.w + pt.x - s.x) / s.w, ky = (s.h + pt.y - s.y) / s.h;
    if (state.scaleLinked) {
      const k = Math.abs(kx - 1) > Math.abs(ky - 1) ? kx : ky; // (the way the finger went furthest)
      inst.sx = round(clamp(s.sx * k));
      inst.sy = round(clamp(s.sy * k));
    } else {
      inst.sx = round(clamp(s.sx * kx));
      inst.sy = round(clamp(s.sy * ky));
    }
    this.draw();
    this.onSized?.();
  }
  /** Told while a copy is being resized (the toolbar's size readout). */
  onSized: (() => void) | null = null;

  private move(e: PointerEvent) {
    if (this.sizing) { this.resize(this.toScene(e)); return; }
    if (!this.drag) return;
    const pt = this.toScene(e);
    const inst = editRoom().scene.find((i) => i.id === this.drag!.id);
    if (!inst) return;
    inst.x = this.snap(pt.x - this.drag.dx);
    inst.y = this.snap(pt.y - this.drag.dy);
    this.draw();
  }

  private up() {
    if (this.sizing) { this.sizing = null; changed('scene'); }
    if (this.drag) { this.drag = null; changed('scene'); }
  }

  draw() {
    const { canvas, ctx } = this;
    const p = state.project;
    const dpr = window.devicePixelRatio || 1;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (!cw || !ch) return;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    const pad = 12;
    this.scale = Math.min((cw - pad * 2) / p.settings.width, (ch - pad * 2) / p.settings.height);
    this.offX = (cw - p.settings.width * this.scale) / 2;
    this.offY = (ch - p.settings.height * this.scale) / 2;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#16171b';
    ctx.fillRect(0, 0, cw, ch);
    ctx.translate(this.offX, this.offY);
    ctx.scale(this.scale, this.scale);

    // Scene background + grid
    ctx.fillStyle = p.settings.background;
    ctx.fillRect(0, 0, p.settings.width, p.settings.height);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1 / this.scale;
    ctx.beginPath();
    for (let x = 0; x <= p.settings.width; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, p.settings.height); }
    for (let y = 0; y <= p.settings.height; y += 40) { ctx.moveTo(0, y); ctx.lineTo(p.settings.width, y); }
    ctx.stroke();

    // Instances
    // (by layer, as the game draws them)
    const layerOf = (i: { objectId: string }) => p.objects.find((o) => o.id === i.objectId)?.layer ?? 0;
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
      drawSprite(ctx, sprite, inst.x, inst.y, w, h, obj.sprite.color, obj.sprite.emoji ?? '', this.images);
      if (inst.id === state.selectedInstanceId) {
        ctx.strokeStyle = '#4da3ff';
        ctx.lineWidth = 2 / this.scale;
        ctx.setLineDash([6 / this.scale, 4 / this.scale]);
        ctx.strokeRect(inst.x - 3, inst.y - 3, w + 6, h + 6);
        ctx.setLineDash([]);
        // its corner handle: drag it to resize
        if (state.tool !== 'place') {
          const r = 7 / this.scale;
          ctx.fillStyle = '#4da3ff';
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 1.5 / this.scale;
          ctx.beginPath();
          ctx.rect(inst.x + w - r, inst.y + h - r, r * 2, r * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    // Scene border
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1 / this.scale;
    ctx.strokeRect(0, 0, p.settings.width, p.settings.height);
  }
}
