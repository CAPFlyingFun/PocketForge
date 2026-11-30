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
// In a room played in 3D, a room place is drawn where the 3D camera sees it
// (at the height of the object drawing it), its sizes shrinking with distance.
// ------------------------------------------------------------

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
  text(text: unknown, x: number, y: number, colour = '#fff', size = 16, align: CanvasTextAlign = 'left') {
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
  bar(x: number, y: number, w: number, h: number, value: number, max = 100, colour = '#3c3', back = 'rgba(0,0,0,0.55)') {
    const p = this.at(x, y); if (!p) return;
    const [sx, sy, k] = p, c = this.ctx;
    const share = Math.max(0, Math.min(1, (Number(value) || 0) / Math.max(1e-6, Number(max) || 1)));
    c.fillStyle = back; c.fillRect(sx, sy, w * k, h * k);
    c.fillStyle = colour; c.fillRect(sx + k, sy + k, Math.max(0, (w - 2) * k * share), Math.max(0, (h - 2) * k));
  }
}
