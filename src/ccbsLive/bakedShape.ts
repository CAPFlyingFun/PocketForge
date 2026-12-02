// ccbsLive/bakedShape.ts
// ------------------------------------------------------------
// 🧊 HER SHAPE, BAKED WITH HER SKIN (Joshua's Part 4: baked clothes and hair on the full body).
//
// The builder's room shapes her more than her body file's shape keys do: her 0% shape refined, the smoothings of her
// cleavage, sides and groin, her face's sliders, her body controls' fields -- written into her points and normals on
// the CPU (MEASURED 2026-12-02 on a fresh female at 0%: 28,356 of her 115,710 points moved, 5,662 of them over 10 mm,
// up to 27 mm; her normals turned with them). Her skin's picture is baked on THAT shape: a painted line level in the
// room (a tee's hem) lies on her points where the room puts them, and on the file's own shape it comes out wavy.
//
// So a bake keeps what the room did to her points and normals over the body file's own, and PocketForge lays it on the
// plain body under its own shape keys (her belly, her bust), as the room lays its morphs over those. Nothing of the
// builder's rules is copied: it is read off her points as the room left them.
//
// The bytes (little-endian), gzipped when the browser can:
//   'PFS1' · u32 points · u32 moved · f32 posStep · f32 nrmStep
//   u32 index[moved] (ascending) · i16 dpos[moved×3] · i16 dnrm[moved×3]
// ------------------------------------------------------------

/** A point counts as moved past this (in the file's units: 1.11142 a metre, so about 0.01 mm). */
const POS_LEAST = 1e-5;
/** A normal counts as turned past this. */
const NRM_LEAST = 1e-3;
/** The finest step a move is kept to (file units: about 0.009 mm). */
const POS_STEP_LEAST = 1e-5;

const MAGIC = 0x31534650; // 'PFS1'

/** What the room did to her points and normals, over the body file's own: the moved points alone. */
export interface BakedShape {
  /** The body file's point count (laid only on a body with exactly as many). */
  readonly points: number;
  /** The points moved, ascending. */
  readonly index: Uint32Array;
  /** Each moved point's move (file units) and its normal's change, three numbers a point. */
  readonly dpos: Float32Array;
  readonly dnrm: Float32Array;
}

/**
 * Her shape as the room had it, over the file's: `file*` and `room*` are three numbers a point, in the file's order
 * (the room keeps the file's points in the file's order: the bake checks it).
 */
export function shapeOver(filePos: ArrayLike<number>, fileNrm: ArrayLike<number>, roomPos: ArrayLike<number>, roomNrm: ArrayLike<number>): BakedShape {
  const n = Math.floor(filePos.length / 3);
  if (roomPos.length < n * 3 || fileNrm.length < n * 3 || roomNrm.length < n * 3) throw new Error('her shape: the room and the file have different numbers of points');
  const moved: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * 3;
    const px = roomPos[a] - filePos[a], py = roomPos[a + 1] - filePos[a + 1], pz = roomPos[a + 2] - filePos[a + 2];
    const nx = roomNrm[a] - fileNrm[a], ny = roomNrm[a + 1] - fileNrm[a + 1], nz = roomNrm[a + 2] - fileNrm[a + 2];
    if (px * px + py * py + pz * pz > POS_LEAST * POS_LEAST || nx * nx + ny * ny + nz * nz > NRM_LEAST * NRM_LEAST) moved.push(i);
  }
  const index = Uint32Array.from(moved), dpos = new Float32Array(moved.length * 3), dnrm = new Float32Array(moved.length * 3);
  for (let k = 0; k < moved.length; k++) {
    const a = moved[k] * 3;
    for (let c = 0; c < 3; c++) { dpos[k * 3 + c] = roomPos[a + c] - filePos[a + c]; dnrm[k * 3 + c] = roomNrm[a + c] - fileNrm[a + c]; }
  }
  return { points: n, index, dpos, dnrm };
}

/** The shape as bytes (not yet gzipped): its moves kept to a step of their own, 16 bits a number. */
export function packShape(shape: BakedShape): Uint8Array {
  const k = shape.index.length;
  let mostP = 0, mostN = 0;
  for (const v of shape.dpos) mostP = Math.max(mostP, Math.abs(v));
  for (const v of shape.dnrm) mostN = Math.max(mostN, Math.abs(v));
  const posStep = Math.max(POS_STEP_LEAST, mostP / 32767), nrmStep = Math.max(1 / 32767, mostN / 32767);
  const bytes = new Uint8Array(20 + k * 4 + k * 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, MAGIC, true); view.setUint32(4, shape.points, true); view.setUint32(8, k, true);
  view.setFloat32(12, posStep, true); view.setFloat32(16, nrmStep, true);
  let at = 20;
  for (let i = 0; i < k; i++, at += 4) view.setUint32(at, shape.index[i], true);
  const q = (v: number, step: number) => Math.max(-32767, Math.min(32767, Math.round(v / step)));
  for (let i = 0; i < k * 3; i++, at += 2) view.setInt16(at, q(shape.dpos[i], posStep), true);
  for (let i = 0; i < k * 3; i++, at += 2) view.setInt16(at, q(shape.dnrm[i], nrmStep), true);
  return bytes;
}

/** The bytes back as a shape (gzipped or not: say which with `unzipShape` first). */
export function unpackShape(bytes: Uint8Array): BakedShape {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== MAGIC) throw new Error('that is not a baked shape');
  const points = view.getUint32(4, true), k = view.getUint32(8, true);
  const posStep = view.getFloat32(12, true), nrmStep = view.getFloat32(16, true);
  if (bytes.byteLength < 20 + k * 16) throw new Error('the baked shape is cut short');
  const index = new Uint32Array(k), dpos = new Float32Array(k * 3), dnrm = new Float32Array(k * 3);
  let at = 20;
  for (let i = 0; i < k; i++, at += 4) { index[i] = view.getUint32(at, true); if (index[i] >= points) throw new Error('the baked shape names a point the body has not got'); }
  for (let i = 0; i < k * 3; i++, at += 2) dpos[i] = view.getInt16(at, true) * posStep;
  for (let i = 0; i < k * 3; i++, at += 2) dnrm[i] = view.getInt16(at, true) * nrmStep;
  return { points, index, dpos, dnrm };
}

/** Laid on a body's own points and normals (three numbers a point, the file's order), in place. */
export function layShape(shape: BakedShape, pos: Float32Array, nrm: Float32Array | null): void {
  if (pos.length !== shape.points * 3) return;
  for (let k = 0; k < shape.index.length; k++) {
    const a = shape.index[k] * 3;
    pos[a] += shape.dpos[k * 3]; pos[a + 1] += shape.dpos[k * 3 + 1]; pos[a + 2] += shape.dpos[k * 3 + 2];
    if (nrm) { nrm[a] += shape.dnrm[k * 3]; nrm[a + 1] += shape.dnrm[k * 3 + 1]; nrm[a + 2] += shape.dnrm[k * 3 + 2]; }
  }
}

/** Gzipped, when this browser can (CompressionStream); else as they are. */
export async function zipShape(bytes: Uint8Array): Promise<Blob> {
  if (typeof CompressionStream === 'undefined') return new Blob([bytes], { type: 'application/octet-stream' });
  const zipped = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Blob([await new Response(zipped).arrayBuffer()], { type: 'application/gzip' });
}

/** Back from `zipShape` (its first two bytes say whether it was gzipped). */
export async function unzipShape(bytes: ArrayBuffer): Promise<Uint8Array> {
  const head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return new Uint8Array(bytes);
  if (typeof DecompressionStream === 'undefined') throw new Error('this browser cannot open a gzipped baked shape');
  const plain = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(plain).arrayBuffer());
}
