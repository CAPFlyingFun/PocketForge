// export/icons.ts
// ------------------------------------------------------------
// 🏎 A GAME'S APP ICON: one picture drawn at every size an app needs -- Android's five launcher sizes, Windows' seven
// (in one .ico) -- from one of three sources:
//   🔷 a node's picture, on the game's background colour;
//   😀 an emoji, on the game's background colour;
//   🖼 an image of the person's own, filling the square.
// Drawn on a canvas as a rounded square (as the export sheet's preview shows it).
// `icoFromPngs` is pure (tests); the drawing needs a browser.
// ------------------------------------------------------------

export type IconSource =
  | { kind: 'emoji'; emoji: string; background: string }
  // a node's picture (a data: URL), shown whole -- a sprite sheet's first frame (`crop`)
  | { kind: 'picture'; src: string; background: string; crop?: { x: number; y: number; w: number; h: number } }
  // a node that's a coloured box or circle
  | { kind: 'shape'; color: string; round: boolean; background: string }
  // an image of their own, filling the square
  | { kind: 'image'; src: string };

/** Windows' icon sizes (one .ico holds them all; 256 is shown big in Explorer). */
export const WINDOWS_ICON_SIZES = [16, 24, 32, 48, 64, 128, 256] as const;

/** An .ico of PNG pictures (Windows Vista and later read PNG inside an .ico). */
export function icoFromPngs(pngs: { size: number; png: Uint8Array }[]): Uint8Array {
  const head = 6 + pngs.length * 16;
  const total = head + pngs.reduce((s, p) => s + p.png.length, 0);
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  v.setUint16(0, 0, true); v.setUint16(2, 1, true); v.setUint16(4, pngs.length, true);
  let at = head;
  pngs.forEach((p, i) => {
    const o = 6 + i * 16;
    out[o] = p.size >= 256 ? 0 : p.size;
    out[o + 1] = p.size >= 256 ? 0 : p.size;
    v.setUint16(o + 4, 1, true);   // planes
    v.setUint16(o + 6, 32, true);  // bits a pixel
    v.setUint32(o + 8, p.png.length, true);
    v.setUint32(o + 12, at, true);
    out.set(p.png, at);
    at += p.png.length;
  });
  return out;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error("That picture couldn't be read."));
    img.src = src;
  });
}

/** The part of a picture that isn't see-through (a node's art often has empty space round it): its box, in `c0`. */
function trimmed(img: HTMLImageElement, c0: { x: number; y: number; w: number; h: number }) {
  try {
    const w = Math.max(1, Math.round(c0.w)), hh = Math.max(1, Math.round(c0.h));
    if (w * hh > 4096 * 4096) return c0;
    const c = document.createElement('canvas');
    c.width = w; c.height = hh;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, c0.x, c0.y, c0.w, c0.h, 0, 0, w, hh);
    const d = ctx.getImageData(0, 0, w, hh).data;
    let x0 = w, y0 = hh, x1 = -1, y1 = -1;
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return c0;
    return { x: c0.x + x0, y: c0.y + y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  } catch { return c0; } // (a picture from elsewhere that can't be read back: drawn as it is)
}

function roundRect(ctx: CanvasRenderingContext2D, s: number) {
  const r = s * 0.22;
  ctx.beginPath();
  ctx.moveTo(r, 0); ctx.arcTo(s, 0, s, s, r); ctx.arcTo(s, s, 0, s, r); ctx.arcTo(0, s, 0, 0, r); ctx.arcTo(0, 0, s, 0, r);
  ctx.closePath();
}

/** The icon at one size, as a canvas. */
export async function drawIcon(source: IconSource, size: number): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  roundRect(ctx, size);
  ctx.save();
  ctx.clip();
  if (source.kind === 'image') {
    const img = await loadImage(source.src);
    const k = Math.max(size / img.width, size / img.height);
    ctx.drawImage(img, (size - img.width * k) / 2, (size - img.height * k) / 2, img.width * k, img.height * k);
  } else {
    ctx.fillStyle = source.background || '#2d3a2e';
    ctx.fillRect(0, 0, size, size);
    if (source.kind === 'emoji') {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${Math.round(size * 0.62)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
      ctx.fillText(source.emoji, size / 2, size * 0.54);
    } else if (source.kind === 'shape') {
      ctx.fillStyle = source.color;
      const d = size * 0.6, o = (size - d) / 2;
      ctx.beginPath();
      if (source.round) ctx.arc(size / 2, size / 2, d / 2, 0, Math.PI * 2);
      else ctx.rect(o, o, d, d);
      ctx.fill();
    } else {
      const img = await loadImage(source.src);
      const c0 = trimmed(img, source.crop ?? { x: 0, y: 0, w: img.width, h: img.height });
      const room = size * 0.76;
      const k = Math.min(room / c0.w, room / c0.h);
      // (pixel art stays crisp when it's made bigger)
      ctx.imageSmoothingEnabled = k < 1 || c0.w > 64;
      ctx.drawImage(img, c0.x, c0.y, c0.w, c0.h, (size - c0.w * k) / 2, (size - c0.h * k) / 2, c0.w * k, c0.h * k);
    }
  }
  ctx.restore();
  return c;
}

export async function canvasPng(c: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
  if (!blob) throw new Error("The icon couldn't be drawn.");
  return new Uint8Array(await blob.arrayBuffer());
}

/** The icon as PNGs at each of these sizes. */
export async function iconPngs(source: IconSource, sizes: readonly number[]): Promise<Map<number, Uint8Array>> {
  const out = new Map<number, Uint8Array>();
  for (const s of sizes) out.set(s, await canvasPng(await drawIcon(source, s)));
  return out;
}
