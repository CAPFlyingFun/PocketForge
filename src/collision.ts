// collision.ts
// ------------------------------------------------------------
// 🎯 COLLISION MASKS, like GameMaker's.
//
// Every object can choose what part of it counts as "touching":
//   • Box        — a rectangle: the whole sprite, or a smaller/offset one you set
//   • Ellipse    — an oval inside that rectangle (good for round things)
//   • Precise    — the art's real edges, THIS frame: follows the animation and,
//                  for a live 3D model, the exact pose it's drawn in right now
//   • Precise (all frames) — the art's edges over all its frames together:
//                  one steady shape that doesn't change as it animates
// Masks turn with the angle and mirror with flips, like the art does
// (live 3D models turn inside their box instead, so their box doesn't turn).
//
// How a test works: first the masks' outer boxes must overlap (quick). Then,
// unless both are plain unturned boxes, points across the overlap are checked
// against both masks — about 48 × 48 points at most, so it stays fast.
// ------------------------------------------------------------
import type { CollisionMask, ObjectDef } from './types';
import { drawSprite, LIVE_PAD_B, LIVE_PAD_X } from './runtime';
import type { GameInstance } from './runtime';
import { artFacingOf } from './emojiFacing';
import { pivotOf } from './points';

/** Precise masks are worked out at this many pixels on their longer side. */
const MASK_RES = 96;
/** A pixel counts as solid from this alpha (0-255). */
const SOLID = 96;
/** The most points checked across an overlap (per side). */
const SAMPLES = 48;
/** A live model's Precise (all frames) shape, each way it faces, is read from this many of its frames, then kept: by
 *  then its walk's poses are all in it, and reading a picture back from the graphics card each frame stalls a phone. */
const UNION_READS = 24;

interface Bitmap { w: number; h: number; bits: Uint8Array; /** (its solid part's columns and rows, once worked out) */ ext?: [number, number, number, number] | null; /** (frames read into it: a model's all-frames shape) */ reads?: number }

/** What the game tells the masks about an instance's live 3D model this frame. */
export type ModelPicture = (inst: GameInstance) => { canvas: CanvasImageSource; sx: number; sy: number; sw: number; sh: number } | null;

/** Which mask an object uses (a circle shape is an ellipse unless told otherwise). */
export function maskOf(obj: ObjectDef): CollisionMask {
  return obj.sprite.mask ?? { kind: obj.sprite.shape === 'circle' ? 'ellipse' : 'box' };
}

export class Masks {
  private still = new Map<string, Bitmap>();
  private perFrame = new Map<number, { frame: number; bmp: Bitmap }>();
  /** A live model's poses over time, per way it faces (eight): turning doesn't smear one shape over another. */
  private union = new Map<string, Bitmap>();
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;

  constructor(private images: Map<string, HTMLImageElement>, private model: ModelPicture, private frameNo: () => number) {}

  /** Does `a` touch `b`? */
  touches(a: GameInstance, b: GameInstance): boolean {
    const ba = this.bounds(a), bb = this.bounds(b);
    const x0 = Math.max(ba.x0, bb.x0), y0 = Math.max(ba.y0, bb.y0);
    const x1 = Math.min(ba.x1, bb.x1), y1 = Math.min(ba.y1, bb.y1);
    if (x0 >= x1 || y0 >= y1) return false;
    if (this.plainBox(a) && this.plainBox(b)) return true;
    const nx = Math.min(SAMPLES, Math.max(1, Math.ceil(x1 - x0)));
    const ny = Math.min(SAMPLES, Math.max(1, Math.ceil(y1 - y0)));
    for (let j = 0; j < ny; j++) {
      const py = y0 + ((j + 0.5) * (y1 - y0)) / ny;
      for (let i = 0; i < nx; i++) {
        const px = x0 + ((i + 0.5) * (x1 - x0)) / nx;
        if (this.inside(a, px, py) && this.inside(b, px, py)) return true;
      }
    }
    return false;
  }

  /** Is the game point (px, py) inside the instance's mask? (Handy for taps too.) */
  inside(inst: GameInstance, px: number, py: number): boolean {
    const m = maskOf(inst.obj);
    const r = this.rect(inst);
    const p = this.toLocal(inst, px, py);
    if (p.x < r.x || p.x > r.x + r.w || p.y < r.y || p.y > r.y + r.h) return false;
    if (m.kind === 'box') return true;
    if (m.kind === 'ellipse') {
      const dx = (p.x - (r.x + r.w / 2)) / (r.w / 2), dy = (p.y - (r.y + r.h / 2)) / (r.h / 2);
      return dx * dx + dy * dy <= 1;
    }
    const bmp = this.bitmap(inst, m.kind === 'preciseAll');
    if (!bmp) return true; // (nothing to read yet, e.g. a model still loading: its box)
    const bx = Math.floor(((p.x - r.x) / Math.max(1, r.w)) * bmp.w), by = Math.floor(((p.y - r.y) / Math.max(1, r.h)) * bmp.h);
    if (bx < 0 || by < 0 || bx >= bmp.w || by >= bmp.h) return false;
    return bmp.bits[by * bmp.w + bx] === 1;
  }

  /** 🎯 Where its mask begins and ends in the room (self.edges): a box's or an oval's box, or a precise mask's solid
   *  part alone -- the art itself, not the empty room round it in its box. */
  edges(inst: GameInstance): { left: number; right: number; top: number; bottom: number } {
    const m = maskOf(inst.obj);
    let local: { x: number; y: number; w: number; h: number } | null = null;
    if (m.kind === 'precise' || m.kind === 'preciseAll') {
      const bmp = this.bitmap(inst, m.kind === 'preciseAll');
      const e = bmp && this.extent(bmp);
      if (e) {
        const r = this.rect(inst);
        local = { x: r.x + (e[0] / bmp!.w) * r.w, y: r.y + (e[2] / bmp!.h) * r.h, w: ((e[1] - e[0]) / bmp!.w) * r.w, h: ((e[3] - e[2]) / bmp!.h) * r.h };
      }
    }
    const b = this.bounds(inst, local ?? undefined);
    return { left: b.x0, right: b.x1, top: b.y0, bottom: b.y1 };
  }

  /** A bitmap's solid columns and rows [x0, x1, y0, y1) -- null when nothing in it is solid. */
  private extent(bmp: Bitmap): [number, number, number, number] | null {
    if (bmp.ext !== undefined) return bmp.ext;
    let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1;
    for (let y = 0; y < bmp.h; y++) {
      const row = y * bmp.w;
      for (let x = 0; x < bmp.w; x++) if (bmp.bits[row + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
    }
    bmp.ext = x1 < 0 ? null : [x0, x1 + 1, y0, y1 + 1];
    return bmp.ext;
  }

  /** Draw the mask over the instance (Game › Show collision masks). */
  draw(ctx: CanvasRenderingContext2D, inst: GameInstance) {
    const m = maskOf(inst.obj);
    const r = this.rect(inst);
    const t = this.turn(inst);
    // 📍 turned round its pivot, as its art is (points.ts; its middle when it has none)
    const pv = pivotOf(inst.obj.sprite), ox = pv.x * inst.w, oy = pv.y * inst.h;
    ctx.save();
    ctx.translate(inst.x + ox, inst.y + oy);
    ctx.rotate((-t.angle * Math.PI) / 180);
    ctx.scale(t.flipX ? -1 : 1, t.flipY ? -1 : 1);
    ctx.translate(-ox, -oy);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,60,60,0.95)';
    ctx.fillStyle = 'rgba(255,60,60,0.28)';
    if (m.kind === 'precise' || m.kind === 'preciseAll') {
      const bmp = this.bitmap(inst, m.kind === 'preciseAll');
      if (bmp) {
        const c = document.createElement('canvas');
        c.width = bmp.w; c.height = bmp.h;
        const g = c.getContext('2d')!;
        const img = g.createImageData(bmp.w, bmp.h);
        for (let i = 0; i < bmp.bits.length; i++) if (bmp.bits[i]) { img.data[i * 4] = 255; img.data[i * 4 + 1] = 50; img.data[i * 4 + 2] = 50; img.data[i * 4 + 3] = 120; }
        g.putImageData(img, 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.save();
        ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
        ctx.drawImage(c, r.x, r.y, r.w, r.h);
        ctx.restore();
      }
    } else if (m.kind === 'ellipse') {
      ctx.beginPath();
      ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    } else {
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    }
    ctx.restore();
  }

  // ------------------------------------------------------------

  /** The mask's rectangle inside the instance's box (scaled if the instance was resized). */
  private rect(inst: GameInstance) {
    const m = maskOf(inst.obj), s = inst.obj.sprite;
    // (a precise mask is the art's edges alone: no rectangle of its own -- a live 3D model's, the whole picture it's
    // drawn in, with the room round its box for a stride: read into its box alone, it was squeezed 30% narrower)
    if (m.kind === 'precise' || m.kind === 'preciseAll') {
      if (s.shape !== 'model') return { x: 0, y: 0, w: inst.w, h: inst.h };
      const px = LIVE_PAD_X * inst.h;
      return { x: -px, y: 0, w: inst.w + 2 * px, h: inst.h * (1 + LIVE_PAD_B) };
    }
    const kx = inst.w / Math.max(1, s.w), ky = inst.h / Math.max(1, s.h);
    const x = (m.x ?? 0) * kx, y = (m.y ?? 0) * ky;
    return { x, y, w: (m.w ?? s.w - (m.x ?? 0)) * kx, h: (m.h ?? s.h - (m.y ?? 0)) * ky };
  }

  /** How the art is turned and mirrored when it's drawn (the mask turns with it). */
  private turn(inst: GameInstance) {
    const s = inst.obj.sprite;
    if (s.shape === 'model') return { angle: 0, flipX: false, flipY: false };
    if (s.shape === 'sheet' && s.sheet) {
      const directional = s.sheet.directions > 1;
      return { angle: !directional && inst.angleUsed ? inst.angle : 0, flipX: inst.flipX, flipY: directional ? false : inst.flipY };
    }
    return { angle: inst.angleUsed ? inst.angle - artFacingOf(inst) : 0, flipX: inst.flipX, flipY: inst.flipY };
  }

  private plainBox(inst: GameInstance) {
    return maskOf(inst.obj).kind === 'box' && this.turn(inst).angle % 360 === 0;
  }

  /** A game point in the instance's own box (unturned, unflipped). */
  private toLocal(inst: GameInstance, px: number, py: number) {
    const t = this.turn(inst);
    // (📍 round its pivot, as its art turns)
    const pv = pivotOf(inst.obj.sprite), ox = pv.x * inst.w, oy = pv.y * inst.h;
    const cx = inst.x + ox, cy = inst.y + oy;
    let dx = px - cx, dy = py - cy;
    if (t.angle % 360) {
      // drawn turned by -angle (counter-clockwise on screen); undo it
      const a = (t.angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      const rx = dx * c - dy * s, ry = dx * s + dy * c;
      dx = rx; dy = ry;
    }
    if (t.flipX) dx = -dx;
    if (t.flipY) dy = -dy;
    return { x: dx + ox, y: dy + oy };
  }

  /** The mask's outer box in the game. */
  private bounds(inst: GameInstance, part?: { x: number; y: number; w: number; h: number }) {
    const r = part ?? this.rect(inst), t = this.turn(inst);
    const pv = pivotOf(inst.obj.sprite), ox = pv.x * inst.w, oy = pv.y * inst.h;
    const cx = inst.x + ox, cy = inst.y + oy;
    const a = (-t.angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [lx, ly] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]]) {
      let dx = lx - ox, dy = ly - oy;
      if (t.flipX) dx = -dx;
      if (t.flipY) dy = -dy;
      const wx = cx + dx * c - dy * s, wy = cy + dx * s + dy * c;
      x0 = Math.min(x0, wx); y0 = Math.min(y0, wy); x1 = Math.max(x1, wx); y1 = Math.max(y1, wy);
    }
    return { x0, y0, x1, y1 };
  }

  /** The art's solid pixels: this frame, or all frames together. */
  private bitmap(inst: GameInstance, all: boolean): Bitmap | null {
    const s = inst.obj.sprite;
    const r = s.shape === 'model' ? this.rect(inst) : null;
    const { w, h } = r ? this.res(r.w, r.h) : this.res(inst.w, inst.h);
    if (s.shape === 'model') {
      // A live 3D model: read the picture it was drawn as this frame.
      const now = this.frameNo();
      const dir = inst.angleUsed ? inst.angle : inst.flipX ? 180 : inst.modelDir;
      const ukey = `${inst.id}|${((Math.round(dir / 45) % 8) + 8) % 8}`;
      // (all frames, read enough: kept as it is)
      const kept = this.union.get(ukey);
      if (all && kept && (kept.reads ?? 0) >= UNION_READS && kept.w === w && kept.h === h) return kept;
      let one = this.perFrame.get(inst.id);
      if (!one || one.frame !== now) {
        const pic = this.model(inst);
        if (!pic) return this.union.get(ukey) ?? null;
        const bmp = this.read(w, h, (g) => g.drawImage(pic.canvas, pic.sx, pic.sy, pic.sw, pic.sh, 0, 0, w, h));
        one = { frame: now, bmp };
        this.perFrame.set(inst.id, one);
        // (all frames: every pose it has been drawn in, together)
        const u = this.union.get(ukey);
        if (!u || u.w !== w || u.h !== h) this.union.set(ukey, { w, h, bits: bmp.bits.slice(), reads: 1 });
        else { for (let i = 0; i < u.bits.length; i++) u.bits[i] |= bmp.bits[i]; u.ext = undefined; u.reads = (u.reads ?? 0) + 1; }
      }
      return all ? this.union.get(ukey) ?? one.bmp : one.bmp;
    }
    const sheet = s.shape === 'sheet' ? s.sheet : undefined;
    const row = sheet ? (inst.currentAnim?.row ?? 0) + inst.dirIndex : 0;
    const col = sheet ? Math.floor(inst.imageIndex) : 0;
    const key = `${inst.obj.id}|${s.shape}|${s.assetId ?? ''}|${inst.emoji}|${w}x${h}|${all ? 'all' : `${row},${col}`}`;
    let bmp = this.still.get(key);
    if (!bmp) {
      const img = s.assetId ? this.images.get(s.assetId) : undefined;
      if ((s.shape === 'image' || s.shape === 'sheet') && !(img && img.complete && img.naturalWidth)) return null;
      bmp = this.read(w, h, (g) => {
        if (sheet && all) {
          for (let r = 0; r < sheet.rows; r++) for (let c = 0; c < sheet.cols; c++) drawSprite(g, s, 0, 0, w, h, '#fff', '', this.images, 0, false, false, { row: r, col: c });
        } else {
          drawSprite(g, s, 0, 0, w, h, '#fff', inst.emoji, this.images, 0, false, false, sheet ? { row, col } : undefined);
        }
      });
      this.still.set(key, bmp);
      if (this.still.size > 500) this.still.delete(this.still.keys().next().value!);
    }
    return bmp;
  }

  private res(w: number, h: number) {
    const k = MASK_RES / Math.max(w, h, 1);
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  }

  private read(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): Bitmap {
    const c = this.canvas, g = this.ctx;
    c.width = w; c.height = h;
    g.clearRect(0, 0, w, h);
    paint(g);
    const data = g.getImageData(0, 0, w, h).data;
    const bits = new Uint8Array(w * h);
    for (let i = 0; i < bits.length; i++) bits[i] = data[i * 4 + 3] >= SOLID ? 1 : 0;
    return { w, h, bits };
  }

  /** Let go of an instance's model masks. */
  forget(id: number) {
    this.perFrame.delete(id);
    for (const k of [...this.union.keys()]) if (k.startsWith(id + '|')) this.union.delete(k);
  }
}
