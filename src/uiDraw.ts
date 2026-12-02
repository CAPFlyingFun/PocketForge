// uiDraw.ts
// ------------------------------------------------------------
// 📊 BARS, 🔤 TEXT, ▭ PANELS AND 🖼 PICTURES -- drawn the same way by a Draw
// event's blocks, by code (draw.bar / draw.textBox / draw.panel…) and, later,
// by the 🖼 UI designer. Each function draws at the canvas's (0, 0) in its own
// units: the caller moves the canvas there first (and scales it, in a 3D room).
//
// BAR STYLES (style.kind):
//   'bar'      a straight bar (dir: 'right' | 'left' | 'up' | 'down': the way it fills)
//   'pill'     a straight bar with round ends
//   'ring'     a ring, round its middle; `gap` degrees left open at the bottom (0: all the way round)
//   'half'     a half ring, an arch (a speedometer)
//   'segments' a row of pieces (hearts, ammo): `segments` of them, an emoji each or little boxes
//   'icon'     an emoji or a picture that fills up (a potion bottle, a heart): dim, then bright as it fills
//   'shape'    a 🧩 shape's cells, filling one cell after another
// Every style: a fill colour, a back colour, a border (colour and thickness), roundness, a LOW colour (below
// `lowAt`, e.g. red under 25%), a LAG TRAIL (a pale part that shrinks after a hit), and a number on it
// ('value' 72, 'of' 72/100, 'pct' 72%).
// ------------------------------------------------------------

export type BarKind = 'bar' | 'pill' | 'ring' | 'half' | 'segments' | 'icon' | 'shape';
export type BarDir = 'right' | 'left' | 'up' | 'down';
export interface BarStyle {
  kind?: BarKind;
  dir?: BarDir;
  colour?: string;
  back?: string;
  border?: string;
  borderW?: number;
  /** Corner roundness in px (a 'bar'); a 'pill' is fully round. */
  round?: number;
  /** Below this share (0..1) the fill is `lowColour`. */
  lowAt?: number;
  lowColour?: string;
  /** Ring and half ring: how thick (px; default a fifth of its size). */
  thick?: number;
  /** Ring: degrees left open at the bottom (0: all the way round). */
  gap?: number;
  /** Ring and half ring: anticlockwise instead of clockwise. */
  ccw?: boolean;
  /** Segments: how many, an emoji each (blank: little boxes), and the gap between them. */
  segments?: number;
  icon?: string;
  spacing?: number;
  /** 'icon': a picture instead of an emoji. */
  image?: CanvasImageSource | null;
  /** 'shape': its cells. */
  cells?: { x: number; y: number }[];
  /** A number on it. */
  label?: 'none' | 'value' | 'of' | 'pct';
  labelColour?: string;
  /** (the lag trail's share, worked out by the caller each frame; undefined: none) */
  trail?: number;
  trailColour?: string;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** The share full: value of max (0..1). */
export const shareOf = (value: number, max: number) => clamp01((Number(value) || 0) / Math.max(1e-9, Number(max) || 1));

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

/** 📊 A bar `w` × `h` at (0, 0), filled `share` (0..1). */
export function drawBarAt(c: CanvasRenderingContext2D, w: number, h: number, share: number, value: number, max: number, s: BarStyle = {}) {
  const kind = s.kind ?? 'bar';
  const fill = share < (s.lowAt ?? -1) ? (s.lowColour || s.colour || '#e24b4a') : (s.colour || '#3ecf5a');
  const back = s.back ?? 'rgba(0,0,0,0.55)';
  const trail = s.trail !== undefined && s.trail > share ? s.trail : undefined;
  const trailCol = s.trailColour || 'rgba(255,255,255,0.75)';
  const bw = s.borderW ?? (s.border ? 2 : 0);
  c.save();
  if (kind === 'bar' || kind === 'pill') {
    const r = kind === 'pill' ? Math.min(w, h) / 2 : (s.round ?? 2);
    const dir = s.dir ?? (h > w * 1.5 ? 'up' : 'right');
    roundRect(c, 0, 0, w, h, r); c.fillStyle = back; c.fill();
    c.save(); roundRect(c, 0, 0, w, h, r); c.clip();
    const part = (k: number, col: string) => {
      c.fillStyle = col;
      if (dir === 'right') c.fillRect(0, 0, w * k, h);
      else if (dir === 'left') c.fillRect(w * (1 - k), 0, w * k, h);
      else if (dir === 'up') c.fillRect(0, h * (1 - k), w, h * k);
      else c.fillRect(0, 0, w, h * k);
    };
    if (trail !== undefined) part(trail, trailCol);
    part(share, fill);
    c.restore();
    if (bw > 0) { roundRect(c, bw / 2, bw / 2, w - bw, h - bw, Math.max(0, r - bw / 2)); c.strokeStyle = s.border || '#fff'; c.lineWidth = bw; c.stroke(); }
  } else if (kind === 'ring' || kind === 'half') {
    const half = kind === 'half';
    const R = half ? Math.min(w / 2, h) : Math.min(w, h) / 2;
    const t = Math.min(R, s.thick ?? Math.max(3, R / 5));
    // (a half ring: its arch in the middle of the box, upright; a ring: round the box's middle)
    const cx = w / 2, ccy = half ? (h + R) / 2 : h / 2;
    // the arc: a half ring from the left (180°) over the top to the right; a ring from the bottom, its gap there
    const gap = half ? 0 : Math.max(0, Math.min(350, s.gap ?? 0));
    const a0 = half ? Math.PI : Math.PI / 2 + (gap / 2) * (Math.PI / 180);
    const span = half ? Math.PI : (2 * Math.PI) - gap * (Math.PI / 180);
    const arc = (from: number, to: number, col: string) => {
      c.beginPath();
      if (s.ccw) c.arc(cx, ccy, R - t / 2, a0 + span - from * span, a0 + span - to * span, true);
      else c.arc(cx, ccy, R - t / 2, a0 + from * span, a0 + to * span);
      c.strokeStyle = col; c.lineWidth = t; c.lineCap = gap > 0 || half ? 'round' : 'butt'; c.stroke();
    };
    arc(0, 1, back);
    if (trail !== undefined) arc(0, trail, trailCol);
    if (share > 0) arc(0, share, fill);
    if (bw > 0) {
      c.lineWidth = bw; c.strokeStyle = s.border || '#fff';
      if (gap === 0 && !half) { c.beginPath(); c.arc(cx, ccy, R, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.arc(cx, ccy, Math.max(0, R - t), 0, Math.PI * 2); c.stroke(); }
    }
  } else if (kind === 'segments') {
    const n = Math.max(1, Math.min(50, Math.round(s.segments ?? 5)));
    const sp = s.spacing ?? 3;
    const vertical = s.dir === 'up' || s.dir === 'down';
    const len = vertical ? h : w;
    const each = (len - sp * (n - 1)) / n;
    const lit = share * n;
    for (let i = 0; i < n; i++) {
      const k = s.dir === 'left' || s.dir === 'up' ? n - 1 - i : i;
      const x = vertical ? 0 : i * (each + sp), y = vertical ? i * (each + sp) : 0;
      const ew = vertical ? w : each, eh = vertical ? each : h;
      const part = clamp01(lit - k); // 0 empty, 1 full, between: a part of one
      if (s.icon) {
        const size = Math.min(ew, eh);
        c.font = `${size * 0.9}px system-ui, "Apple Color Emoji", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.globalAlpha = 0.25; c.fillText(s.icon, x + ew / 2, y + eh / 2);
        if (part > 0) {
          c.globalAlpha = 1;
          c.save(); c.beginPath(); c.rect(x, y, ew * (vertical ? 1 : part), eh * (vertical ? part : 1)); c.clip();
          c.fillText(s.icon, x + ew / 2, y + eh / 2); c.restore();
        }
        c.globalAlpha = 1;
      } else {
        roundRect(c, x, y, ew, eh, s.round ?? 2); c.fillStyle = back; c.fill();
        if (part > 0) { c.save(); roundRect(c, x, y, ew, eh, s.round ?? 2); c.clip(); c.fillStyle = fill; c.fillRect(x, y, ew * (vertical ? 1 : part), eh * (vertical ? part : 1)); c.restore(); }
        if (bw > 0) { roundRect(c, x, y, ew, eh, s.round ?? 2); c.strokeStyle = s.border || '#fff'; c.lineWidth = bw; c.stroke(); }
      }
    }
  } else if (kind === 'icon') {
    // a picture (or emoji) dim, and over it the same bright, cut to how full it is (from the bottom by default)
    const dir = s.dir ?? 'up';
    const drawIt = () => {
      if (s.image) c.drawImage(s.image, 0, 0, w, h);
      else { c.font = `${Math.min(w, h) * 0.92}px system-ui, "Apple Color Emoji", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s.icon || '❤️', w / 2, h / 2); }
    };
    c.globalAlpha = 0.28; c.filter = 'grayscale(1)'; drawIt(); c.filter = 'none'; c.globalAlpha = 1;
    c.save(); c.beginPath();
    if (dir === 'up') c.rect(0, h * (1 - share), w, h * share);
    else if (dir === 'down') c.rect(0, 0, w, h * share);
    else if (dir === 'left') c.rect(w * (1 - share), 0, w * share, h);
    else c.rect(0, 0, w * share, h);
    c.clip(); drawIt(); c.restore();
  } else if (kind === 'shape') {
    const cells = (s.cells ?? []).slice().sort((a, b) => (s.dir === 'right' || s.dir === 'left' ? a.x - b.x || b.y - a.y : b.y - a.y || a.x - b.x));
    if (s.dir === 'down' || s.dir === 'left') cells.reverse();
    const cols = Math.max(1, ...cells.map((q) => q.x + 1)), rows = Math.max(1, ...cells.map((q) => q.y + 1));
    const cell = Math.min(w / cols, h / rows), gp = Math.max(1, cell * 0.08);
    const lit = share * cells.length;
    cells.forEach((q, i) => {
      const x = q.x * cell + gp / 2, y = q.y * cell + gp / 2, z = cell - gp;
      roundRect(c, x, y, z, z, s.round ?? 3); c.fillStyle = back; c.fill();
      const part = clamp01(lit - i);
      if (part > 0) { c.save(); roundRect(c, x, y, z, z, s.round ?? 3); c.clip(); c.fillStyle = fill; c.fillRect(x, y + z * (1 - part), z, z * part); c.restore(); }
    });
  }
  // the number on it
  if (s.label && s.label !== 'none') {
    const v = Math.round(Number(value) || 0), m = Math.round(Number(max) || 0);
    const txt = s.label === 'pct' ? `${Math.round(share * 100)}%` : s.label === 'of' ? `${v}/${m}` : String(v);
    const size = kind === 'ring' || kind === 'half' ? Math.min(w, h) * 0.26 : Math.max(9, Math.min(h * 0.75, 22));
    c.font = `bold ${size}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    const ty = kind === 'half' ? h - size * 0.7 : h / 2;
    c.lineWidth = Math.max(2, size / 6); c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineJoin = 'round';
    c.strokeText(txt, w / 2, ty); c.fillStyle = s.labelColour || '#fff'; c.fillText(txt, w / 2, ty);
  }
  c.restore();
}

// ---------- 🔤 text ----------
export interface TextStyle {
  size?: number;
  colour?: string;
  /** 'system' | 'rounded' | 'mono' | 'serif' | 'pixel', or any font's name (an uploaded font). */
  font?: string;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'middle' | 'bottom';
  /** An outline round the letters (colour; '' none) and its thickness. */
  outline?: string;
  outlineW?: number;
  /** A shadow under them (colour; '' none). */
  shadow?: string;
  /** Wrap onto new lines past this width (0: never). */
  wrap?: number;
  /** Line height, times the size. */
  lineHeight?: number;
  /** Turned (degrees, + anticlockwise as everything in PocketForge) and scaled. */
  angle?: number;
  scale?: number;
  /** 🎨 Its letters spaced apart (em: 0.28 a small title's). */
  spacing?: number;
}
/** (emoji in any font: each list ends with the emoji fonts) */
const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"';
export const FONTS: Record<string, string> = {
  system: `system-ui, -apple-system, "Segoe UI", sans-serif, ${EMOJI}`,
  rounded: `ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif, ${EMOJI}`,
  mono: `ui-monospace, Menlo, Consolas, monospace, ${EMOJI}`,
  serif: `Georgia, "Times New Roman", serif, ${EMOJI}`,
  pixel: `"Press Start 2P", ui-monospace, monospace, ${EMOJI}`,
};
const fontOf = (t: TextStyle, size: number) => `${t.italic ? 'italic ' : ''}${t.bold === false ? '' : 'bold '}${size}px ${FONTS[t.font ?? 'system'] ?? `"${t.font}", system-ui, sans-serif, ${EMOJI}`}`;

/** The lines a text wraps into at `wrap` px (each "\n" a new line too). */
export function wrapLines(c: CanvasRenderingContext2D, text: string, wrap: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    if (!wrap || wrap <= 0) { out.push(para); continue; }
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? `${line} ${word}` : word;
      if (line && c.measureText(t).width > wrap) { out.push(line); line = word; } else line = t;
    }
    out.push(line);
  }
  return out;
}
/** 🔤 Text at (0, 0): its alignment says which point of it (0, 0) is. Hands back its size (w, h). */
export function drawTextAt(c: CanvasRenderingContext2D, text: string, t: TextStyle = {}): { w: number; h: number } {
  const size = Math.max(4, t.size ?? 16);
  c.save();
  if (t.angle) c.rotate((-t.angle * Math.PI) / 180);
  if (t.scale && t.scale !== 1) c.scale(t.scale, t.scale);
  c.font = fontOf(t, size);
  // (spaced letters: where the canvas can -- the space after the last letter taken back so it stays centred)
  const spaced = t.spacing && 'letterSpacing' in c ? t.spacing * size : 0;
  if (spaced) (c as any).letterSpacing = `${spaced}px`;
  const lines = wrapLines(c, String(text), t.wrap ?? 0);
  const lh = size * (t.lineHeight ?? 1.2);
  const total = lh * lines.length;
  const top = t.valign === 'middle' ? -total / 2 : t.valign === 'bottom' ? -total : 0;
  c.textAlign = t.align ?? 'left'; c.textBaseline = 'top';
  let w = 0;
  if (t.shadow) { c.shadowColor = t.shadow; c.shadowBlur = size / 5; c.shadowOffsetY = size / 12; }
  lines.forEach((ln, i) => {
    const y = top + i * lh + (lh - size) / 2;
    w = Math.max(w, c.measureText(ln).width);
    const x = spaced ? (c.textAlign === 'center' ? spaced / 2 : c.textAlign === 'right' ? spaced : 0) : 0;
    if (t.outline !== '' && (t.outline || t.outline === undefined)) {
      c.lineJoin = 'round'; c.lineWidth = t.outlineW ?? Math.max(2, size / 6); c.strokeStyle = t.outline || 'rgba(0,0,0,0.6)';
      c.strokeText(ln, x, y);
    }
    c.fillStyle = t.colour || '#fff';
    c.fillText(ln, x, y);
  });
  c.restore();
  return { w, h: total };
}

// ---------- ▭ panels ----------
export interface PanelStyle {
  fill?: string;
  border?: string;
  borderW?: number;
  round?: number;
  /** A picture to stretch (9-slice: its corners `slice` px each are kept as they are). */
  image?: CanvasImageSource | null;
  slice?: number;
  /** 🎨 A soft glow round it (a colour), and a solid shadow under it (px) in `shadow`'s colour: a chunky button. */
  glow?: string;
  drop?: number;
  shadow?: string;
}
/** ▭ A panel `w` × `h` at (0, 0): a rounded box, or a picture stretched 9-slice. */
export function drawPanelAt(c: CanvasRenderingContext2D, w: number, h: number, p: PanelStyle = {}) {
  c.save();
  if (p.image) {
    const img = p.image as HTMLImageElement;
    const iw = img.naturalWidth || (img as any).width || 1, ih = img.naturalHeight || (img as any).height || 1;
    const k = Math.max(0, Math.min(p.slice ?? 0, iw / 2, ih / 2, w / 2, h / 2));
    if (!k) c.drawImage(img, 0, 0, w, h);
    else {
      const sx = [0, k, iw - k, iw], sy = [0, k, ih - k, ih], dx = [0, k, w - k, w], dy = [0, k, h - k, h];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        const sw = sx[i + 1] - sx[i], sh = sy[j + 1] - sy[j], dw = dx[i + 1] - dx[i], dh = dy[j + 1] - dy[j];
        if (sw > 0 && sh > 0 && dw > 0 && dh > 0) c.drawImage(img, sx[i], sy[j], sw, sh, dx[i], dy[j], dw, dh);
      }
    }
  } else {
    if (p.drop && p.drop > 0) { roundRect(c, 0, p.drop, w, h, p.round ?? 10); c.fillStyle = p.shadow ?? 'rgba(0,0,0,0.45)'; c.fill(); }
    if (p.glow) { c.save(); c.shadowColor = p.glow; c.shadowBlur = Math.min(24, Math.max(8, Math.min(w, h) / 3)); roundRect(c, 0, 0, w, h, p.round ?? 10); c.fillStyle = p.fill ?? 'rgba(20,22,28,0.82)'; c.fill(); c.restore(); }
    roundRect(c, 0, 0, w, h, p.round ?? 10);
    c.fillStyle = p.fill ?? 'rgba(20,22,28,0.82)'; c.fill();
    const bw = p.borderW ?? (p.border ? 2 : 0);
    if (bw > 0) { roundRect(c, bw / 2, bw / 2, w - bw, h - bw, Math.max(0, (p.round ?? 10) - bw / 2)); c.strokeStyle = p.border || '#fff'; c.lineWidth = bw; c.stroke(); }
  }
  c.restore();
}

// ---------- 📌 anchors ----------
export type Anchor = 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br';
export const ANCHORS: [Anchor, string][] = [['tl', '↖ top left'], ['tc', '↑ top middle'], ['tr', '↗ top right'], ['ml', '← middle left'], ['mc', '• middle'], ['mr', '→ middle right'], ['bl', '↙ bottom left'], ['bc', '↓ bottom middle'], ['br', '↘ bottom right']];
/**
 * A screen place from a corner or edge and an offset INWARD from it (x from the left edge's side to the right,
 * from the right edge's side to the left…), clear of the notch and the home bar (`safe`), for a thing `w` × `h`:
 * its top left corner.
 */
export function anchored(a: Anchor, dx: number, dy: number, w: number, h: number, screen: { w: number; h: number; safe: { l: number; r: number; t: number; b: number } }) {
  const { safe } = screen;
  const col = a[1], row = a[0];
  const x = col === 'l' ? safe.l + dx : col === 'r' ? screen.w - safe.r - dx - w : (screen.w - w) / 2 + dx;
  const y = row === 't' ? safe.t + dy : row === 'b' ? screen.h - safe.b - dy - h : (screen.h - h) / 2 + dy;
  return { x, y };
}
