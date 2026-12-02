// export/zip.ts
// ------------------------------------------------------------
// 🗜 A ZIP READ AND WRITTEN BYTE FOR BYTE, for an app's package (an .apk is a zip). fflate unpacks and packs whole
// files; an app wants more than that:
//   - the files PocketForge doesn't change are copied over as they are, still compressed (no work, nothing altered);
//   - a file stored uncompressed starts on a 4-byte boundary (as `zipalign -p 4` leaves it: Android maps some of them
//     straight from the file, resources.arsc among them);
//   - where each part ends up is known, for the signature that goes between the files and their directory (apkSign.ts).
// Pure: no DOM, runs in a browser and in Node (the tests, and GitHub's check of a real package).
// ------------------------------------------------------------
import { deflateSync, inflateSync } from 'fflate';

/** One file of a zip: its bytes as they're kept in the zip (compressed or not), and how. */
export interface ZipEntry {
  name: string;
  /** 0 stored, 8 deflated. */
  method: number;
  /** Its bytes as kept in the zip. */
  data: Uint8Array;
  crc: number;
  size: number;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/** The files of a zip, in its order, each still compressed as it was. */
export function readZip(zip: Uint8Array): ZipEntry[] {
  // the end of central directory record: from the end, past any comment
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 0xffff); i--) if (u32(zip, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Not a zip (no end record).');
  const count = u16(zip, eocd + 10), cdOffset = u32(zip, eocd + 16);
  const out: ZipEntry[] = [];
  let p = cdOffset;
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (u32(zip, p) !== 0x02014b50) throw new Error('A broken zip directory.');
    const method = u16(zip, p + 10), crc = u32(zip, p + 16), csize = u32(zip, p + 20), size = u32(zip, p + 24);
    const nlen = u16(zip, p + 28), xlen = u16(zip, p + 30), clen = u16(zip, p + 32), local = u32(zip, p + 42);
    const name = dec.decode(zip.subarray(p + 46, p + 46 + nlen));
    if (u32(zip, local) !== 0x04034b50) throw new Error(`A broken zip entry: ${name}`);
    const start = local + 30 + u16(zip, local + 26) + u16(zip, local + 28);
    out.push({ name, method, data: zip.slice(start, start + csize), crc, size });
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

/** A file's own bytes (unpacked). */
export function entryBytes(e: ZipEntry): Uint8Array {
  if (e.method === 0) return e.data;
  if (e.method === 8) return inflateSync(e.data, { out: new Uint8Array(e.size) });
  throw new Error(`${e.name}: packed a way this can't read (${e.method}).`);
}

/** A new file: compressed (`store` false) or kept as it is (true: what's already compressed, or must be mapped). */
export function makeEntry(name: string, bytes: Uint8Array, store = false): ZipEntry {
  const crc = crc32(bytes);
  if (store) return { name, method: 0, data: bytes, crc, size: bytes.length };
  const z = deflateSync(bytes, { level: 9 });
  // (no smaller packed: kept as it is)
  return z.length < bytes.length ? { name, method: 8, data: z, crc, size: bytes.length } : { name, method: 0, data: bytes, crc, size: bytes.length };
}

/** A zip laid out: its bytes, and where its directory is (what a signature goes before). */
export interface ZipLaid { bytes: Uint8Array; cdOffset: number; cdSize: number; eocdOffset: number }

/**
 * The zip of these files, in this order. A stored file's data starts on an `align`-byte boundary (its local header
 * padded with zeros in its extra field, as zipalign does). Dates are all the same moment (DOS 1980-01-01), so the same
 * files always make the same bytes.
 */
export function writeZip(entries: ZipEntry[], align = 4): ZipLaid {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const dir: Uint8Array[] = [];
  let at = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    let pad = 0;
    if (e.method === 0 && align > 1) pad = (align - ((at + 30 + name.length) % align)) % align;
    const h = new Uint8Array(30 + name.length + pad);
    const v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, e.method === 0 ? 10 : 20, true); // version needed
    v.setUint16(6, 0x0800, true);                   // UTF-8 names
    v.setUint16(8, e.method, true);
    v.setUint16(10, 0, true); v.setUint16(12, 0x21, true); // 00:00, 1980-01-01
    v.setUint32(14, e.crc, true);
    v.setUint32(18, e.data.length, true);
    v.setUint32(22, e.size, true);
    v.setUint16(26, name.length, true);
    v.setUint16(28, pad, true);
    h.set(name, 30);
    const c = new Uint8Array(46 + name.length);
    const cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true); cv.setUint16(6, e.method === 0 ? 10 : 20, true);
    cv.setUint16(8, 0x0800, true); cv.setUint16(10, e.method, true);
    cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true);
    cv.setUint32(16, e.crc, true); cv.setUint32(20, e.data.length, true); cv.setUint32(24, e.size, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, at, true);
    c.set(name, 46);
    parts.push(h, e.data);
    dir.push(c);
    at += h.length + e.data.length;
  }
  const cdOffset = at;
  const cdSize = dir.reduce((n, d) => n + d.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true); ev.setUint32(16, cdOffset, true);
  const bytes = new Uint8Array(cdOffset + cdSize + 22);
  let o = 0;
  for (const p of [...parts, ...dir, end]) { bytes.set(p, o); o += p.length; }
  return { bytes, cdOffset, cdSize, eocdOffset: cdOffset + cdSize };
}
