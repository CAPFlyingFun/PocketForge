/**
 * A PICTURE WITH SEE-THROUGH TEXELS WRITTEN AS A PNG WITH ITS COLOUR UNDER THEM (pure: RGBA in, bytes out).
 *
 * A browser's canvas holds its pixels with their alpha multiplied in: a texel with alpha 0 put into one loses its colour
 * (it comes out black), however the picture is written from it. A game's picture drawn with an alpha MASK is filtered and
 * mipmapped across its edge, and the black under its see-through texels is mixed into what is kept: dark edges, and at a
 * distance whole tips of a hairstyle drawn black (a fault found 2026-12-02, his crew cut in the dressed 20K file, pictured
 * beside the room: the hair picture's texels with alpha 0 were RGB 0 after the room's canvas, where the site's own file
 * has its colour grown under them). So a picture with alpha is written here, straight from its bytes: 8-bit RGBA, each
 * row's filter the one whose bytes sum least (PNG's own advice), zlib by fflate.
 *
 * `growUnder` gives the texels with alpha 0 the colour of the nearest texels with any, ring by ring, their alpha kept.
 */
import { zlibSync } from 'fflate';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(bytes: Uint8Array, from: number, to: number): number {
  let c = 0xffffffff;
  for (let i = from; i < to; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const paeth = (a: number, b: number, c: number) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };

/** RGBA (width x height, top row first) as the bytes of a PNG: 8-bit RGBA, not interlaced, every byte as given. */
export function encodePng(rgba: ArrayLike<number>, width: number, height: number, level: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 = 6): Uint8Array {
  if (rgba.length !== width * height * 4) throw new Error(`encodePng: ${rgba.length} bytes is not ${width}x${height} RGBA`);
  const stride = width * 4, raw = new Uint8Array((stride + 1) * height), row = new Uint8Array(stride);
  const prev = new Uint8Array(stride), cur = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    for (let i = 0; i < stride; i++) cur[i] = rgba[y * stride + i];
    let best = 0, bestSum = Infinity;
    for (let f = 0; f < 5; f++) {
      let sum = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= 4 ? cur[i - 4] : 0, b = prev[i], c = i >= 4 ? prev[i - 4] : 0, x = cur[i];
        const v = (f === 0 ? x : f === 1 ? x - a : f === 2 ? x - b : f === 3 ? x - ((a + b) >> 1) : x - paeth(a, b, c)) & 0xff;
        row[i] = v; sum += v < 128 ? v : 256 - v;
        if (sum >= bestSum) break;
      }
      if (sum < bestSum) { bestSum = sum; best = f; }
    }
    const o = y * (stride + 1);
    raw[o] = best;
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? cur[i - 4] : 0, b = prev[i], c = i >= 4 ? prev[i - 4] : 0, x = cur[i];
      raw[o + 1 + i] = (best === 0 ? x : best === 1 ? x - a : best === 2 ? x - b : best === 3 ? x - ((a + b) >> 1) : x - paeth(a, b, c)) & 0xff;
    }
    prev.set(cur);
  }
  const idat = zlibSync(raw, { level });
  const chunks: [string, Uint8Array][] = [];
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width); dv.setUint32(4, height); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  chunks.push(['IHDR', ihdr], ['IDAT', idat], ['IEND', new Uint8Array(0)]);
  const size = 8 + chunks.reduce((s, [, d]) => s + 12 + d.length, 0), out = new Uint8Array(size), ov = new DataView(out.buffer);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  let at = 8;
  for (const [type, data] of chunks) {
    ov.setUint32(at, data.length);
    for (let k = 0; k < 4; k++) out[at + 4 + k] = type.charCodeAt(k);
    out.set(data, at + 8);
    ov.setUint32(at + 8 + data.length, crc32(out, at + 4, at + 8 + data.length));
    at += 12 + data.length;
  }
  return out;
}

/**
 * A copy of `rgba` whose texels with alpha 0 take the mean colour of their neighbours with any, ring by ring out from them
 * until none is left (each ring from the ring before it as it stood), their alpha kept 0. A picture with no texel of any
 * alpha is returned as it is.
 */
export function growUnder(rgba: ArrayLike<number>, width: number, height: number): Uint8Array {
  const out = Uint8Array.from(rgba), n = width * height;
  if (out.length !== n * 4) throw new Error(`growUnder: ${out.length} bytes is not ${width}x${height} RGBA`);
  const filled = new Uint8Array(n);
  for (let i = 0; i < n; i++) filled[i] = out[i * 4 + 3] > 0 ? 1 : 0;
  const near = (i: number, visit: (j: number) => void) => {
    const x = i % width, y = (i - x) / width;
    for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= height) continue; for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if ((dx || dy) && xx >= 0 && xx < width) visit(yy * width + xx); } }
  };
  const queued = new Uint8Array(n);
  let edge: number[] = [];
  for (let i = 0; i < n; i++) { if (filled[i]) continue; let by = false; near(i, (j) => { if (filled[j]) by = true; }); if (by) { edge.push(i); queued[i] = 1; } }
  while (edge.length) {
    const made = new Uint8Array(edge.length * 3);
    edge.forEach((i, k) => { let r = 0, g = 0, b = 0, c = 0; near(i, (j) => { if (filled[j]) { r += out[j * 4]; g += out[j * 4 + 1]; b += out[j * 4 + 2]; c++; } }); made[k * 3] = Math.round(r / c); made[k * 3 + 1] = Math.round(g / c); made[k * 3 + 2] = Math.round(b / c); });
    edge.forEach((i, k) => { out[i * 4] = made[k * 3]; out[i * 4 + 1] = made[k * 3 + 1]; out[i * 4 + 2] = made[k * 3 + 2]; filled[i] = 1; });
    const next: number[] = [];
    for (const i of edge) near(i, (j) => { if (!filled[j] && !queued[j]) { queued[j] = 1; next.push(j); } });
    next.sort((a, b) => a - b);
    edge = next;
  }
  return out;
}
