// export/axml.ts
// ------------------------------------------------------------
// 🤖 AN APP'S MANIFEST, CHANGED WHERE IT LIES. An .apk's AndroidManifest.xml isn't text: Android's build tools
// compile it to "binary XML" (a table of strings, then the elements, each naming its strings by number). The
// player's manifest (players/android) is compiled once on GitHub; at export PocketForge changes a few of its values
// here, in the browser, with no Android tools:
//   - the app's ID (manifest › package), its name (the label), its version (versionCode, versionName),
//   - which way the phone is held (the activity's screenOrientation).
// Only values the player's manifest already has are changed, so no element ever changes size: a string is added to
// the end of the table and the value points at it; a number is written over the number.
// Pure: no DOM (tests in Node, and GitHub checks the result with Android's own aapt2).
// ------------------------------------------------------------

const RES_XML = 0x0003, RES_STRING_POOL = 0x0001, RES_XML_START_ELEMENT = 0x0102;
const UTF8_FLAG = 0x100, SORTED_FLAG = 0x1;
/** Android's typed value kinds (ResourceTypes.h). */
export const TYPE_STRING = 0x03, TYPE_INT_DEC = 0x10, TYPE_INT_HEX = 0x11, TYPE_INT_BOOLEAN = 0x12;

/** One attribute of a start element: where it is in the chunks, and what it says now. */
export interface AxmlAttr {
  element: string;
  /** Its name (without a namespace). */
  name: string;
  /** Its value's kind (TYPE_*) and number (a string's index, or the number itself). */
  type: number;
  data: number;
  /** Its value as text: a string's own text, or the number. */
  value: string | number;
  /** (where its 20 bytes start, in `body`) */
  at: number;
}

/** A binary XML file taken apart: its strings, and every chunk after the strings as it was. */
export interface Axml {
  strings: string[];
  utf8: boolean;
  /** The string pool's styles, kept as they were (a manifest has none). */
  styleCount: number;
  styleBytes: Uint8Array;
  styleOffsets: number[];
  flags: number;
  /** The chunks after the string pool (resource map, namespaces, elements), byte for byte. */
  body: Uint8Array;
}

const rd16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const rd32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
function wr32(b: Uint8Array, o: number, v: number) { b[o] = v & 0xff; b[o + 1] = (v >>> 8) & 0xff; b[o + 2] = (v >>> 16) & 0xff; b[o + 3] = (v >>> 24) & 0xff; }

/** Read a binary XML file. */
export function readAxml(bytes: Uint8Array): Axml {
  if (rd16(bytes, 0) !== RES_XML) throw new Error('Not a compiled Android XML file.');
  const headerSize = rd16(bytes, 2);
  const p = headerSize;
  if (rd16(bytes, p) !== RES_STRING_POOL) throw new Error('The manifest has no string table first.');
  const poolHeader = rd16(bytes, p + 2), poolSize = rd32(bytes, p + 4);
  const count = rd32(bytes, p + 8), styleCount = rd32(bytes, p + 12), flags = rd32(bytes, p + 16);
  const stringsStart = rd32(bytes, p + 20), stylesStart = rd32(bytes, p + 24);
  const utf8 = (flags & UTF8_FLAG) !== 0;
  const strings: string[] = [];
  const dec8 = new TextDecoder('utf-8');
  for (let i = 0; i < count; i++) {
    let o = p + stringsStart + rd32(bytes, p + poolHeader + i * 4);
    if (utf8) {
      // its length in UTF-16 units (1 or 2 bytes), then in bytes (1 or 2), then the bytes
      if (bytes[o] & 0x80) o += 2; else o += 1;
      let n = bytes[o];
      if (n & 0x80) { n = ((n & 0x7f) << 8) | bytes[o + 1]; o += 2; } else o += 1;
      strings.push(dec8.decode(bytes.subarray(o, o + n)));
    } else {
      let n = rd16(bytes, o);
      if (n & 0x8000) { n = ((n & 0x7fff) << 16) | rd16(bytes, o + 2); o += 4; } else o += 2;
      let s = '';
      for (let k = 0; k < n; k++) s += String.fromCharCode(rd16(bytes, o + k * 2));
      strings.push(s);
    }
  }
  const styleOffsets: number[] = [];
  for (let i = 0; i < styleCount; i++) styleOffsets.push(rd32(bytes, p + poolHeader + count * 4 + i * 4));
  const styleBytes = styleCount ? bytes.slice(p + stylesStart, p + poolSize) : new Uint8Array(0);
  return { strings, utf8, styleCount, styleBytes, styleOffsets, flags, body: bytes.slice(p + poolSize) };
}

/** One string as the pool keeps it. */
function encodeString(s: string, utf8: boolean): Uint8Array {
  if (utf8) {
    const b = new TextEncoder().encode(s);
    const len = (n: number) => (n > 0x7f ? [0x80 | (n >> 8), n & 0xff] : [n]);
    if (s.length > 0x7fff || b.length > 0x7fff) throw new Error('A name too long for the manifest.');
    return new Uint8Array([...len(s.length), ...len(b.length), ...b, 0]);
  }
  if (s.length > 0x7fff) throw new Error('A name too long for the manifest.');
  const out = new Uint8Array(2 + s.length * 2 + 2);
  out[0] = s.length & 0xff; out[1] = s.length >> 8;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); out[2 + i * 2] = c & 0xff; out[3 + i * 2] = c >> 8; }
  return out;
}

/** The binary XML file again, its string pool written afresh. */
export function writeAxml(a: Axml): Uint8Array {
  const parts = a.strings.map((s) => encodeString(s, a.utf8));
  const offsets: number[] = [];
  let at = 0;
  for (const s of parts) { offsets.push(at); at += s.length; }
  const stringsLen = (at + 3) & ~3;
  const header = 28;
  const stringsStart = header + a.strings.length * 4 + a.styleCount * 4;
  const stylesStart = a.styleCount ? stringsStart + stringsLen : 0;
  const poolSize = stringsStart + stringsLen + a.styleBytes.length;
  const pool = new Uint8Array(poolSize);
  const v = new DataView(pool.buffer);
  v.setUint16(0, RES_STRING_POOL, true); v.setUint16(2, header, true); v.setUint32(4, poolSize, true);
  v.setUint32(8, a.strings.length, true); v.setUint32(12, a.styleCount, true);
  v.setUint32(16, a.flags & ~SORTED_FLAG, true); // (a string added at the end: no longer in order)
  v.setUint32(20, stringsStart, true); v.setUint32(24, stylesStart, true);
  offsets.forEach((o, i) => v.setUint32(header + i * 4, o, true));
  a.styleOffsets.forEach((o, i) => v.setUint32(header + a.strings.length * 4 + i * 4, o, true));
  let w = stringsStart;
  for (const s of parts) { pool.set(s, w); w += s.length; }
  if (a.styleCount) pool.set(a.styleBytes, stringsStart + stringsLen);
  const out = new Uint8Array(8 + poolSize + a.body.length);
  const ov = new DataView(out.buffer);
  ov.setUint16(0, RES_XML, true); ov.setUint16(2, 8, true); ov.setUint32(4, out.length, true);
  out.set(pool, 8);
  out.set(a.body, 8 + poolSize);
  return out;
}

/** Every attribute of every element, in the file's order. */
export function attributes(a: Axml): AxmlAttr[] {
  const out: AxmlAttr[] = [];
  const b = a.body;
  let p = 0;
  while (p + 8 <= b.length) {
    const type = rd16(b, p), size = rd32(b, p + 4);
    if (size < 8 || p + size > b.length) throw new Error('A broken chunk in the manifest.');
    if (type === RES_XML_START_ELEMENT) {
      const hs = rd16(b, p + 2);
      const ext = p + hs;
      const element = a.strings[rd32(b, ext + 4)] ?? '';
      const attrStart = rd16(b, ext + 8), attrSize = rd16(b, ext + 10), n = rd16(b, ext + 12);
      for (let i = 0; i < n; i++) {
        const at = ext + attrStart + i * attrSize;
        const name = a.strings[rd32(b, at + 4)] ?? '';
        const dataType = b[at + 15], data = rd32(b, at + 16);
        out.push({ element, name, type: dataType, data, value: dataType === TYPE_STRING ? (a.strings[data] ?? '') : (data | 0), at });
      }
    }
    p += size;
  }
  return out;
}

function find(a: Axml, element: string, name: string): AxmlAttr {
  const hit = attributes(a).filter((x) => x.element === element && x.name === name);
  if (hit.length !== 1) throw new Error(`The player's manifest has ${hit.length ? 'more than one' : 'no'} ${element} › ${name}.`);
  return hit[0];
}

/** Give an attribute a string value: a new string at the end of the table, the attribute pointing at it. */
export function setString(a: Axml, element: string, name: string, value: string): void {
  const at = find(a, element, name).at;
  let i = a.strings.indexOf(value);
  if (i < 0) { a.strings.push(value); i = a.strings.length - 1; }
  wr32(a.body, at + 8, i);              // rawValue
  a.body[at + 15] = TYPE_STRING;         // typedValue.dataType
  wr32(a.body, at + 16, i);             // typedValue.data
}

/** Give an attribute a number (a decimal int, as Android's own tools compile versionCode and enums to). */
export function setInt(a: Axml, element: string, name: string, value: number): void {
  const at = find(a, element, name).at;
  wr32(a.body, at + 8, 0xffffffff);      // (no raw string)
  a.body[at + 15] = TYPE_INT_DEC;
  wr32(a.body, at + 16, value >>> 0);
}

/** An attribute's value as it is now (for the tests, and a look before changing). */
export function valueOf(a: Axml, element: string, name: string): string | number {
  return find(a, element, name).value;
}

/** Which way a game is held, as the activity's screenOrientation (Android's numbers). */
export const ORIENTATION = { sideways: 6 /* sensorLandscape */, upright: 7 /* sensorPortrait */, either: -1 /* unspecified */ } as const;
export type Hold = keyof typeof ORIENTATION;

/** What a game's manifest says about it. */
export interface ManifestFor {
  appId: string;
  label: string;
  versionCode: number;
  versionName: string;
  hold: Hold;
}

/** An app ID Android takes: two or more parts, each a letter then letters, digits or _ (java package rules). */
export function validAppId(id: string): boolean {
  if (id.length > 150) return false;
  const parts = id.split('.');
  return parts.length >= 2 && parts.every((p) => /^[a-zA-Z][a-zA-Z0-9_]*$/.test(p));
}

/** The player's manifest made a game's. */
export function manifestFor(bytes: Uint8Array, m: ManifestFor): Uint8Array {
  if (!validAppId(m.appId)) throw new Error(`"${m.appId}" isn't an app ID Android takes (like com.me.racer).`);
  const a = readAxml(bytes);
  setString(a, 'manifest', 'package', m.appId);
  setInt(a, 'manifest', 'versionCode', m.versionCode);
  setString(a, 'manifest', 'versionName', m.versionName || '1.0');
  const label = m.label.trim() || 'My game';
  setString(a, 'application', 'label', label);
  setString(a, 'activity', 'label', label);
  setInt(a, 'activity', 'screenOrientation', ORIENTATION[m.hold]);
  return writeAxml(a);
}
