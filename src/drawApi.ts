// drawApi.ts
// ------------------------------------------------------------
// 🖌 DRAWING YOUR OWN THINGS (GameMaker's Draw and Draw GUI events).
//
// In a "Draw (in the room)" event the numbers are room places: draw.bar over
// an enemy follows it, and the camera moves it like everything else. In a
// "Draw (on the screen)" event they're screen places: a panel, a crosshair.
//
//   draw.rect(x, y, w, h, colour, filled = true)
//   draw.circle(x, y, r, colour, filled = true)
//   draw.line(x1, y1, x2, y2, colour, width = 2)
//   draw.text(text, x, y, colour = '#fff', size = 16, align = 'left')
//   draw.bar(x, y, w, h, value, max, colour = '#3c3', back = '#0008')   a health bar
//   draw.sprite(objectName, x, y, w?, h?)                               an object's picture
//   draw.shape(shape, x, y, cell = 32, colour)                         🧩 a shape's cells
//   draw.alpha = 0.5                                                    see-through from here on (1: solid)
//
// 📊 styled (uiDraw.ts; the last argument an object of settings):
//   draw.bar(x, y, w, h, value, max, { kind: 'pill' | 'ring' | 'half' | 'segments' | 'icon' | 'shape', colour,
//            back, border, lowAt: 0.25, lowColour, trail: true, label: 'value' | 'of' | 'pct', dir, gap, icon… })
//   draw.text(text, x, y, { size, colour, font: 'rounded', align: 'center', valign: 'middle', outline, shadow, wrap })
//   draw.panel(x, y, w, h, { fill, border, round, image: 'Frame', slice: 12 })
//   draw.image(imageName, x, y, w, h)       draw.icon('🍖', x, y, size)
//   const p = draw.anchor('tr', 12, 12, 120, 40)   → { x, y }: 12 px in from the top right, clear of the notch
//
// In a room played in 3D, a room place is drawn where the 3D camera sees it
// (at the height of the object drawing it), its sizes shrinking with distance.
// ------------------------------------------------------------

import { anchored, drawBarAt, drawPanelAt, drawTextAt, shareOf, type Anchor, type BarStyle, type PanelStyle, type TextStyle } from './uiDraw';

/** A styled bar's settings, as code hands them: the bar's own, a picture by name, a 🧩 shape by name or text. */
export type BarSettings = Omit<BarStyle, 'image' | 'cells' | 'trail'> & { image?: string; shape?: unknown; trail?: boolean; key?: string };

/** Where a room place is on the screen, and how big a room pixel is there (null: behind the camera). */
export type Project3 = (x: number, y: number) => { sx: number; sy: number; k: number } | null;

export class DrawApi {
  ctx!: CanvasRenderingContext2D;
  /** (in a 3D room's room draw: room places through the 3D camera) */
  map: Project3 | null = null;
  /** An object's picture, by its name (the game draws it). */
  sprite: (name: string, x: number, y: number, w?: number, h?: number) => void = () => {};
  /** A shape from text or a name (the game sets it). */
  shapeOf: (s: unknown) => { cells: { x: number; y: number }[] } = () => ({ cells: [] });
  /** A picture by its name (the game sets it). */
  imageOf: (name: string) => CanvasImageSource | null = () => null;
  /** The screen (Draw on the screen's places): its size, and how far in its notch and home bar reach (the game sets it). */
  screen = { w: 800, h: 400, safe: { l: 0, r: 0, t: 0, b: 0 } };
  /** This frame's seconds (for lag trails). */
  dt = 1 / 60;
  /** Where each lag trail is (by its key). */
  private trails = new Map<string, { at: number; hold: number }>();
  private _alpha = 1;
  get alpha() { return this._alpha; }
  set alpha(a: number) { this._alpha = Math.max(0, Math.min(1, Number(a) || 0)); if (this.ctx) this.ctx.globalAlpha = this._alpha; }

  /** Start drawing into a canvas (its transform already set). */
  begin(ctx: CanvasRenderingContext2D, map: Project3 | null) {
    this.ctx = ctx; this.map = map; this._alpha = 1;
    ctx.save();
  }
  end() { this.ctx.restore(); this.map = null; }

  /** A room place on this canvas, and its scale (1 in 2D). */
  private at(x: number, y: number): [number, number, number] | null {
    if (!this.map) return [x, y, 1];
    const p = this.map(x, y);
    return p ? [p.sx, p.sy, p.k] : null;
  }

  rect(x: number, y: number, w: number, h: number, colour = '#fff', filled = true) {
    const p = this.at(x, y); if (!p) return;
    const [sx, sy, k] = p, c = this.ctx;
    if (filled) { c.fillStyle = colour; c.fillRect(sx, sy, w * k, h * k); }
    else { c.strokeStyle = colour; c.lineWidth = 2; c.strokeRect(sx, sy, w * k, h * k); }
  }
  circle(x: number, y: number, r: number, colour = '#fff', filled = true) {
    const p = this.at(x, y); if (!p) return;
    const [sx, sy, k] = p, c = this.ctx;
    c.beginPath(); c.arc(sx, sy, Math.max(0, r * k), 0, Math.PI * 2);
    if (filled) { c.fillStyle = colour; c.fill(); } else { c.strokeStyle = colour; c.lineWidth = 2; c.stroke(); }
  }
  line(x1: number, y1: number, x2: number, y2: number, colour = '#fff', width = 2) {
    const a = this.at(x1, y1), b = this.at(x2, y2); if (!a || !b) return;
    const c = this.ctx;
    c.strokeStyle = colour; c.lineWidth = width * a[2]; c.lineCap = 'round';
    c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
  }
  text(text: unknown, x: number, y: number, colour: string | TextStyle = '#fff', size = 16, align: CanvasTextAlign = 'left') {
    if (colour && typeof colour === 'object') return this.styled(x, y, () => { drawTextAt(this.ctx, String(text), colour); });
    const p = this.at(x, y); if (!p) return;
    const [sx, sy, k] = p, c = this.ctx;
    c.font = `bold ${Math.max(4, size * k)}px system-ui, sans-serif`;
    c.textAlign = align; c.textBaseline = 'top';
    c.lineWidth = Math.max(1, 3 * k); c.strokeStyle = 'rgba(0,0,0,0.6)';
    c.strokeText(String(text), sx, sy);
    c.fillStyle = colour; c.fillText(String(text), sx, sy);
  }
  /** 🧩 A shape's cells, `cell` pixels each, its top left at (x, y), with a gap between. */
  shape(s: unknown, x: number, y: number, cell = 32, colour = '#ffcc33', gap = 3) {
    const sh = this.shapeOf(s);
    for (const c of sh.cells) {
      this.rect(x + c.x * cell + gap / 2, y + c.y * cell + gap / 2, cell - gap, cell - gap, colour, true);
      this.rect(x + c.x * cell + gap / 2, y + c.y * cell + gap / 2, cell - gap, cell - gap, 'rgba(0,0,0,0.35)', false);
    }
  }
  /** A bar filled `value` of `max` (a health bar, a stamina bar, a timer). */
  bar(x: number, y: number, w: number, h: number, value: number, max = 100, colour: string | BarSettings = '#3c3', back = 'rgba(0,0,0,0.55)') {
    if (colour && typeof colour === 'object') return this.styledBar(x, y, w, h, value, max, colour);
    const p = this.at(x, y); if (!p) return;
    const [sx, sy, k] = p, c = this.ctx;
    const share = Math.max(0, Math.min(1, (Number(value) || 0) / Math.max(1e-6, Number(max) || 1)));
    c.fillStyle = back; c.fillRect(sx, sy, w * k, h * k);
    c.fillStyle = colour; c.fillRect(sx + k, sy + k, Math.max(0, (w - 2) * k * share), Math.max(0, (h - 2) * k));
  }

  // ---------- styled (uiDraw.ts) ----------
  /** Move the canvas to a place (and scale it, in a 3D room), draw, and put it back. */
  private styled(x: number, y: number, fn: () => void) {
    const p = this.at(x, y); if (!p) return;
    const c = this.ctx;
    c.save(); c.translate(p[0], p[1]); if (p[2] !== 1) c.scale(p[2], p[2]);
    try { fn(); } finally { c.restore(); }
  }
  private styledBar(x: number, y: number, w: number, h: number, value: number, max: number, set: BarSettings) {
    const share = shareOf(value, max);
    let trail: number | undefined;
    if (set.trail) {
      // 📉 the lag trail: stays where it was for a moment after a drop, then eases down; jumps up with a gain
      const key = set.key ?? `${Math.round(x)},${Math.round(y)}`;
      const t = this.trails.get(key) ?? { at: share, hold: 0 };
      if (share >= t.at) { t.at = share; t.hold = 0.35; }
      else if (t.hold > 0) t.hold -= this.dt;
      else t.at = Math.max(share, t.at - Math.max(0.15, (t.at - share) * 2.5) * this.dt);
      this.trails.set(key, t);
      trail = t.at;
    }
    const style: BarStyle = { ...set, image: set.image ? this.imageOf(set.image) : undefined, cells: set.shape !== undefined ? this.shapeOf(set.shape).cells : undefined, trail };
    this.styled(x, y, () => drawBarAt(this.ctx, w, h, share, value, max, style));
  }
  /** ▭ A panel: a rounded box, or a picture (by name) stretched 9-slice. */
  panel(x: number, y: number, w: number, h: number, p: Omit<PanelStyle, 'image'> & { image?: string } = {}) {
    this.styled(x, y, () => drawPanelAt(this.ctx, w, h, { ...p, image: p.image ? this.imageOf(p.image) : undefined }));
  }
  /** 🖼 A picture by its name. */
  image(name: string, x: number, y: number, w?: number, h?: number) {
    const img = this.imageOf(name) as HTMLImageElement | null;
    if (!img) return;
    this.styled(x, y, () => this.ctx.drawImage(img, 0, 0, w ?? (img.naturalWidth || 32), h ?? (img.naturalHeight || 32)));
  }
  /** An emoji, `size` px, its top left at (x, y). */
  icon(emoji: string, x: number, y: number, size = 24) {
    this.styled(x, y, () => { const c = this.ctx; c.font = `${size}px system-ui, "Apple Color Emoji", sans-serif`; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(String(emoji), 0, 0); });
  }
  /** ✂ Draw only inside a box from here on (a 📜 scroll box's pieces), until unclip(). */
  clipTo(x: number, y: number, w: number, h: number) {
    const c = this.ctx;
    const p = this.at(x, y), q = this.at(x + w, y + h);
    c.save();
    if (!p || !q) return;
    c.beginPath(); c.rect(p[0], p[1], q[0] - p[0], q[1] - p[1]); c.clip();
  }
  unclip() { this.ctx.restore(); }
  /** 📌 A screen place `dx`, `dy` in from a corner or edge (tl tc tr ml mc mr bl bc br), for a thing w × h: its top left. */
  anchor(a: Anchor, dx = 0, dy = 0, w = 0, h = 0) { return anchored(a, dx, dy, w, h, this.screen); }
}
