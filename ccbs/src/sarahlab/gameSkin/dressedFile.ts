/**
 * THE DRESSED GAME SKIN FILE (pure: bytes in, bytes out).
 *
 * A game skin's .glb carries her BARE skin's pictures (colour, normal, roughness). The room can draw what she wears --
 * her painted clothes, her face, her freckles -- into the game skin's own picture layout as two RGBA pictures
 * (`storyBake.ts` `bakeUV`), and `dress.ts` lays them over the file's pictures in the shader. This module does the same
 * laying on bytes, so a file can be written with the dressing already in it and a game needs none of the room's code.
 * Its maths is `dress.ts`'s `patchGameDress` line for line: colour mixed in LINEAR light by the dress's alpha, roughness
 * mixed toward the paint's by w = cover.r * cover.a, and the normal mixed toward flat by the same w.
 *
 * Nothing here needs a DOM or three.js. Where nothing is drawn (alpha 0, or w 0) a base byte is returned as it was.
 */
import { hairColourAt, hairRamp, hairTone } from '../hairColours';

// ---------------------------------------------------------------------------------------------------------------------
// sRGB <-> linear: the IEC 61966-2-1 piecewise curve, as three's sRGBTransferEOTF / OETF have it.

/** sRGB byte -> linear 0..1, once for all 256 values. */
const TO_LINEAR = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
/** Linear 0..1 -> sRGB byte, rounded to nearest. */
function toSrgbByte(l: number): number {
  const c = l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055;
  const v = Math.round(c * 255);
  return v < 0 ? 0 : v > 255 ? 255 : v;
}
const byte = (v: number) => { const r = Math.round(v); return r < 0 ? 0 : r > 255 ? 255 : r; };

function check(name: string, a: { length: number }, size: number) {
  if (a.length !== size * size * 4) throw new Error(`${name}: expected ${size}x${size} RGBA (${size * size * 4} bytes), got ${a.length}`);
}

/**
 * Her look laid over the file's colour picture: rgb mixed in linear light by the dress's alpha, as the shader does.
 * Where the alpha is 0 the base pixel is kept to the byte. Alpha out is 255.
 */
export function composeDressedColour(base: Uint8Array | Uint8ClampedArray, dress: Uint8Array, size: number): Uint8Array {
  check('base colour', base, size); check('dress colour', dress, size);
  const out = new Uint8Array(base.length);
  for (let i = 0; i < base.length; i += 4) {
    const a = dress[i + 3] / 255;
    if (a === 0) { out[i] = base[i]; out[i + 1] = base[i + 1]; out[i + 2] = base[i + 2]; out[i + 3] = 255; continue; }
    for (let c = 0; c < 3; c++) {
      out[i + c] = a === 1 ? dress[i + c] : toSrgbByte(TO_LINEAR[base[i + c]] * (1 - a) + TO_LINEAR[dress[i + c]] * a);
    }
    out[i + 3] = 255;
  }
  return out;
}

/** How much her paint covers a pixel of the cover picture, 0..1: its r times its alpha. */
const coverW = (cover: Uint8Array, i: number) => (cover[i] / 255) * (cover[i + 3] / 255);

/**
 * The metallicRoughness picture with her paint's roughness laid in: G mixed toward cover.g by w; R and B (occlusion /
 * metalness) kept, alpha 255. Unchanged to the byte where w is 0.
 */
export function composeDressedRoughness(base: Uint8Array | Uint8ClampedArray, cover: Uint8Array, size: number): Uint8Array {
  check('base roughness', base, size); check('cover', cover, size);
  const out = new Uint8Array(base.length);
  for (let i = 0; i < base.length; i += 4) {
    const w = coverW(cover, i);
    out[i] = base[i]; out[i + 2] = base[i + 2]; out[i + 3] = 255;
    out[i + 1] = w === 0 ? base[i + 1] : byte(base[i + 1] * (1 - w) + cover[i + 1] * w);
  }
  return out;
}

/**
 * The normal map with its relief laid flat under her paint: the tangent-space vector mixed toward (0, 0, 1) by w and
 * normalised, which is what the shader's mix of the perturbed and the unperturbed normal comes to. Unchanged to the byte
 * where w is 0. `baseSize` is the normal picture's own side; if it is not the cover's `size` the cover is read by NEAREST
 * pixel (a cover pixel per normal pixel, no blend: w is a mask and a blend would only soften its edge a little).
 */
export function composeDressedNormal(base: Uint8Array | Uint8ClampedArray, cover: Uint8Array, size: number, baseSize: number = size): Uint8Array {
  check('base normal', base, baseSize); check('cover', cover, size);
  const out = new Uint8Array(base.length);
  for (let y = 0; y < baseSize; y++) {
    const cy = baseSize === size ? y : Math.min(size - 1, Math.floor(((y + 0.5) * size) / baseSize));
    for (let x = 0; x < baseSize; x++) {
      const i = (y * baseSize + x) * 4;
      const cx = baseSize === size ? x : Math.min(size - 1, Math.floor(((x + 0.5) * size) / baseSize));
      const w = coverW(cover, (cy * size + cx) * 4);
      out[i + 3] = 255;
      if (w === 0) { out[i] = base[i]; out[i + 1] = base[i + 1]; out[i + 2] = base[i + 2]; continue; }
      const nx = (base[i] / 255 * 2 - 1) * (1 - w), ny = (base[i + 1] / 255 * 2 - 1) * (1 - w);
      const nz = (base[i + 2] / 255 * 2 - 1) * (1 - w) + w;
      const len = Math.hypot(nx, ny, nz) || 1;
      out[i] = byte(((nx / len) + 1) / 2 * 255); out[i + 1] = byte(((ny / len) + 1) / 2 * 255); out[i + 2] = byte(((nz / len) + 1) / 2 * 255);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Her hair's colour, on its picture

/**
 * A hair file's picture in a chosen colour: what the hair's program draws (hairMaterial.ts `HAIR_TINT_LINE`: each texel's
 * tone read back out of the bake's copper, drawn in the colour's own ramp -- hairColours.ts), laid in the picture itself so
 * a game draws it with no shader of the room's. Alpha (the strands' cut-out) is kept to the byte. The room's own grooves
 * (`HAIR_GROOVE_LINE`, from its height map) are not in it: a game's lighting gives the strands its own.
 */
export function recolourHair(rgba: Uint8Array | Uint8ClampedArray, colour: string): Uint8Array {
  const ramp = hairRamp(colour), out = new Uint8Array(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const c = hairColourAt(hairTone([rgba[i] / 255, rgba[i + 1] / 255, rgba[i + 2] / 255]), ramp);
    out[i] = toSrgbByte(c[0]); out[i + 1] = toSrgbByte(c[1]); out[i + 2] = toSrgbByte(c[2]); out[i + 3] = rgba[i + 3];
  }
  return out;
}

/**
 * Each mesh's default morph weights set by its targets' names (`extras.targetNames`), so the file opens shaped as she
 * was: a name the file has and `weights` does not keeps the file's own weight. Says which names were set and which of
 * `weights` the file has not got.
 */
export function setDefaultWeights(json: any, weights: Record<string, number>): { set: string[]; missing: string[] } {
  const set = new Set<string>();
  for (const mesh of json.meshes ?? []) {
    const names: string[] | undefined = mesh.extras?.targetNames;
    if (!names?.length) continue;
    mesh.weights = names.map((n, k) => { if (n in weights && Number.isFinite(weights[n])) { set.add(n); return weights[n]; } return mesh.weights?.[k] ?? 0; });
  }
  return { set: [...set], missing: Object.keys(weights).filter((n) => !set.has(n)) };
}

/**
 * HER BUILD ON A FILE'S OWN JOINTS (HEIGHT & PROPORTIONS): each joint node named in `joints` takes that translation and
 * scale (its local ones, as her live bones hold them: `bodyBuild.ts` `buildBoneTransforms`); its rotation is the file's
 * own. A file's inverse binds stay the bind pose's, so a game skinning it stands her built, as the room does with her
 * bones and the build's field in her shape (the game skin carries that field in `shape:asExported`). A node held as a
 * `matrix` is left as it is and named. Says which joints were moved (by more than `least`, the file's units: GAME
 * TUNING, a millionth) and which of `joints` the file has not got.
 */
export function setJointTransforms(json: any, joints: Readonly<Record<string, { translation: readonly number[]; scale: readonly number[] }>>, least = 1e-6): { moved: string[]; missing: string[]; matrix: string[] } {
  const moved: string[] = [], matrix: string[] = [], seen = new Set<string>();
  for (const node of json.nodes ?? []) {
    const j = node.name === undefined ? undefined : joints[node.name];
    if (!j) continue;
    seen.add(node.name);
    if (node.matrix) { matrix.push(node.name); continue; }
    const t0: number[] = node.translation ?? [0, 0, 0], s0: number[] = node.scale ?? [1, 1, 1];
    const off = Math.max(...[0, 1, 2].map((c) => Math.abs(j.translation[c] - t0[c])), ...[0, 1, 2].map((c) => Math.abs(j.scale[c] - s0[c])));
    if (!(off > least)) continue;
    node.translation = [j.translation[0], j.translation[1], j.translation[2]];
    if ([0, 1, 2].some((c) => j.scale[c] !== 1)) node.scale = [j.scale[0], j.scale[1], j.scale[2]]; else delete node.scale;
    moved.push(node.name);
  }
  return { moved, missing: Object.keys(joints).filter((n) => !seen.has(n)), matrix };
}

// ---------------------------------------------------------------------------------------------------------------------
// The .glb

/** Image kinds a replaced picture may be. */
export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp';
const WEBP = 'EXT_texture_webp';
const MESHOPT = 'EXT_meshopt_compression';

export interface Glb { json: any; bin: Uint8Array }

/** Split a .glb into its JSON and its BIN chunk; refuses anything that is not glTF 2.0 binary. */
export function parseGlb(glb: Uint8Array): Glb {
  if (glb.length < 20) throw new Error('not a GLB: too short');
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB: bad magic');
  if (dv.getUint32(4, true) !== 2) throw new Error(`not a glTF 2.0 GLB: version ${dv.getUint32(4, true)}`);
  let json: any = null, bin: Uint8Array = new Uint8Array(0);
  let p = 12;
  while (p + 8 <= glb.length) {
    const len = dv.getUint32(p, true), type = dv.getUint32(p + 4, true);
    const data = glb.subarray(p + 8, p + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(data));
    else if (type === 0x004e4942 && bin.length === 0) bin = data;
    p += 8 + len;
  }
  if (!json) throw new Error('not a GLB: no JSON chunk');
  return { json, bin };
}

/** Where an image's bytes are: a bufferView in buffer 0, never a uri. */
function imageView(json: any, name: string): { index: number; image: any; view: any } {
  const index = (json.images ?? []).findIndex((im: any) => im.name === name);
  if (index < 0) throw new Error(`the GLB has no image named "${name}"`);
  const image = json.images[index];
  if (image.uri !== undefined) throw new Error(`image "${name}" is a uri, not in the file`);
  if (image.bufferView === undefined) throw new Error(`image "${name}" has no bufferView`);
  const view = json.bufferViews[image.bufferView];
  if ((view.buffer ?? 0) !== 0) throw new Error(`image "${name}" is not in buffer 0`);
  return { index, image, view };
}

/** The bytes and mime type of the image called `name` in a .glb (the room and the test read it so). */
export function readGlbImage(glb: Uint8Array, name: string): { bytes: Uint8Array; mimeType: string } {
  const { json, bin } = parseGlb(glb);
  const { image, view } = imageView(json, name);
  const start = view.byteOffset ?? 0;
  return { bytes: bin.slice(start, start + view.byteLength), mimeType: image.mimeType };
}

/**
 * Write a .glb with some of its pictures replaced and everything else kept byte for byte. Why rebuild buffer 0: a new
 * picture is not the size of the old one, so every view after it moves -- the meshopt-compressed ones too, whose bytes
 * live in buffer 0 at `EXT_meshopt_compression.byteOffset` while their own `buffer` is the empty fallback. Each view keeps
 * its place modulo 16 (the alignment a decoder may have relied on), padded with zeros; the old picture bytes are dropped.
 * A texture follows its picture's new kind: png or jpeg through `source`, webp through EXT_texture_webp, and the file's
 * extensionsUsed / Required gain or lose EXT_texture_webp to match. `extras` is merged into `asset.extras`.
 */
export function replaceGlbImages(
  glb: Uint8Array,
  by: Record<string, { bytes: Uint8Array; mimeType: ImageMime }>,
  extras?: Record<string, unknown>,
  edit?: (json: any) => void,
): Uint8Array {
  const { json, bin } = parseGlb(glb);
  const replaced = new Map<number, { bytes: Uint8Array; mimeType: ImageMime }>(); // bufferView index -> new
  const imageOfView = new Map<number, number>();
  for (const [name, next] of Object.entries(by)) {
    const { index, image } = imageView(json, name);
    replaced.set(image.bufferView, next);
    imageOfView.set(image.bufferView, index);
    image.mimeType = next.mimeType;
  }

  // Each view's bytes in buffer 0, and where it stands there now.
  const views: any[] = json.bufferViews ?? [];
  interface Region { view: number; ext: any | null; start: number; length: number }
  const regions: Region[] = [];
  views.forEach((v, i) => {
    const ext = v.extensions?.[MESHOPT];
    if (ext && (ext.buffer ?? 0) === 0) regions.push({ view: i, ext, start: ext.byteOffset ?? 0, length: ext.byteLength });
    else if ((v.buffer ?? 0) === 0 && !ext) regions.push({ view: i, ext: null, start: v.byteOffset ?? 0, length: v.byteLength });
  });
  regions.sort((a, b) => a.start - b.start || a.view - b.view);

  const parts: { at: number; bytes: Uint8Array }[] = [];
  let cursor = 0;
  for (const r of regions) {
    const next = replaced.get(r.view);
    const bytes = next ? next.bytes : bin.subarray(r.start, r.start + r.length);
    const mod = r.start % 16;
    let at = cursor + ((mod - (cursor % 16) + 16) % 16);
    parts.push({ at, bytes });
    const v = views[r.view];
    if (r.ext) r.ext.byteOffset = at; else v.byteOffset = at;
    if (next) v.byteLength = bytes.length;
    cursor = at + bytes.length;
  }
  const binOut = new Uint8Array(cursor);
  for (const p of parts) binOut.set(p.bytes, p.at);
  if (json.buffers?.[0]) json.buffers[0].byteLength = cursor;

  // Textures follow their pictures' kind.
  for (const [viewIndex, next] of replaced) {
    const image = imageOfView.get(viewIndex)!;
    for (const t of json.textures ?? []) {
      const viaWebp = t.extensions?.[WEBP]?.source === image;
      if (t.source !== image && !viaWebp) continue;
      if (next.mimeType === 'image/webp') {
        if (t.source === image) delete t.source;
        t.extensions = { ...(t.extensions ?? {}), [WEBP]: { ...(t.extensions?.[WEBP] ?? {}), source: image } };
      } else {
        t.source = image;
        if (viaWebp) {
          delete t.extensions[WEBP];
          if (Object.keys(t.extensions).length === 0) delete t.extensions;
        }
      }
    }
  }
  const textures: any[] = json.textures ?? [];
  const usesWebp = textures.some((t) => t.extensions?.[WEBP]);
  const needsIt = textures.some((t) => t.extensions?.[WEBP] && t.source === undefined);
  const wasRequired = (json.extensionsRequired ?? []).includes(WEBP);
  const drop = (list: string[] | undefined) => (list ?? []).filter((e) => e !== WEBP);
  for (const key of ['extensionsUsed', 'extensionsRequired'] as const) {
    if (!(key in json) && !usesWebp) continue;
    const list = drop(json[key]);
    if (usesWebp && (key === 'extensionsUsed' || wasRequired || needsIt)) list.push(WEBP);
    if (list.length) json[key] = list; else delete json[key];
  }

  if (extras) {
    json.asset = json.asset ?? { version: '2.0' };
    json.asset.extras = { ...(json.asset.extras ?? {}), ...extras };
  }

  // (anything else of the file's own JSON the caller sets: a mesh's default morph weights, `setDefaultWeights`)
  edit?.(json);

  // Write the container.
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonLen = Math.ceil(jsonBytes.length / 4) * 4, binLen = Math.ceil(binOut.length / 4) * 4;
  const total = 12 + 8 + jsonLen + 8 + binLen;
  const out = new Uint8Array(total).fill(0x20, 20, 20 + jsonLen);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLen, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  const b = 20 + jsonLen;
  out.fill(0, b + 8, total);
  dv.setUint32(b, binLen, true); dv.setUint32(b + 4, 0x004e4942, true);
  out.set(binOut, b + 8);
  return out;
}

/**
 * A game skin's triangles replaced (its first mesh's every primitive drawn by `index`, a plain 32-bit accessor of its own
 * appended to the file; the old one is left unused, its bytes as they were). For her opening in a dressed file: the game
 * skin's triangles wholly inside the region round it left out (`openingFile.ts` `cutInside`), the patch beneath drawn there.
 */
export function replaceIndices(glb: Uint8Array, index: Uint32Array, edit?: (json: any) => void): Uint8Array {
  const { json, bin } = parseGlb(glb);
  const mesh = json.meshes?.[0];
  if (!mesh) throw new Error('the GLB has no mesh');
  const count = json.accessors[mesh.primitives[0].attributes.POSITION].count;
  for (let k = 0; k < index.length; k++) if (index[k] >= count) throw new Error(`a triangle names point ${index[k]}; the mesh has ${count}`);
  const pad = (n: number) => (n + 3) & ~3, start = pad(bin.length), binLen = pad(start + index.byteLength), binOut = new Uint8Array(binLen);
  binOut.set(bin, 0); binOut.set(new Uint8Array(index.buffer, index.byteOffset, index.byteLength), start);
  json.bufferViews.push({ buffer: 0, byteOffset: start, byteLength: index.byteLength, target: 34963 });
  json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType: 5125, count: index.length, type: 'SCALAR' });
  for (const prim of mesh.primitives) prim.indices = json.accessors.length - 1;
  json.buffers[0].byteLength = binLen;
  edit?.(json);
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json)), jsonLen = pad(jsonBytes.length);
  const total = 12 + 8 + jsonLen + 8 + binLen, out = new Uint8Array(total).fill(0x20, 20, 20 + jsonLen), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLen, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  const b = 20 + jsonLen;
  dv.setUint32(b, binLen, true); dv.setUint32(b + 4, 0x004e4942, true);
  out.set(binOut, b + 8);
  return out;
}

/**
 * A HAIRSTYLE'S FILE DRAWN FROM BOTH SIDES AS THE ROOM LIGHTS IT. Its strands are single sheets, drawn double-sided; glTF
 * has a double-sided face's facing turned round where its back is seen, and the room does not (hairMaterial.ts
 * `HAIR_NORMAL_LINE`: a strand's back is lit as its front). A fault found 2026-12-02: his crew cut in the dressed 20K, drawn
 * beside the room as a game draws it, had the tips over his crown black where the room has them lit. So each triangle is
 * written a second time turned round (its points' facings as they are) and the material is drawn one side at a time: seen
 * from either side, the side drawn is lit by the facing the room gives it. `index` the file's triangles, in its own order.
 */
export function bothSidesLit(glb: Uint8Array, index: ArrayLike<number>): Uint8Array {
  const n = index.length;
  if (n % 3) throw new Error(`bothSidesLit: ${n} indices are not whole triangles`);
  const doubled = new Uint32Array(n * 2);
  for (let t = 0; t < n; t += 3) { doubled[t] = index[t]; doubled[t + 1] = index[t + 1]; doubled[t + 2] = index[t + 2]; doubled[n + t] = index[t]; doubled[n + t + 1] = index[t + 2]; doubled[n + t + 2] = index[t + 1]; }
  return replaceIndices(glb, doubled, (json) => { for (const m of json.materials ?? []) m.doubleSided = false; });
}

/**
 * ONE MORE MORPH TARGET ON A .glb's FIRST MESH (its every primitive), switched on at `weight`: `position` (and `normal`) its
 * deltas, three floats a point, in the file's own frame of its points (a quantised file's: what its POSITION reads as,
 * normalised). Written as plain float accessors at the end of buffer 0 -- the rest of the file byte for byte -- named in
 * `extras.targetNames`, its weight in `mesh.weights` (the others 0 where the file had none). The dressed game file's
 * `shape:asExported` (SarahLabScene `dressedGameFiles`): the room's shape of her less what the file's own shapes make of her.
 */
export function addMorphTarget(glb: Uint8Array, target: { position: Float32Array; normal?: Float32Array | null }, name: string, weight: number): Uint8Array {
  const { json, bin } = parseGlb(glb);
  const mesh = json.meshes?.[0];
  if (!mesh) throw new Error('the GLB has no mesh');
  const prims: any[] = mesh.primitives, count = json.accessors[prims[0].attributes.POSITION].count;
  if (target.position.length !== count * 3) throw new Error(`the target has ${target.position.length / 3} points; the mesh ${count}`);
  if (target.normal && target.normal.length !== count * 3) throw new Error(`the target's facing has ${target.normal.length / 3} points; the mesh ${count}`);
  const pad = (n: number) => (n + 3) & ~3, parts: Uint8Array[] = [bin];
  let at = bin.length;
  const views: any[] = json.bufferViews, accessors: any[] = json.accessors;
  const add = (a: Float32Array, withBounds: boolean) => {
    const start = pad(at);
    if (start > at) parts.push(new Uint8Array(start - at));
    parts.push(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); at = start + a.byteLength;
    views.push({ buffer: 0, byteOffset: start, byteLength: a.byteLength, target: 34962 });
    const acc: any = { bufferView: views.length - 1, componentType: 5126, count, type: 'VEC3' };
    if (withBounds) { const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) { const x = a[i * 3 + c]; if (x < mn[c]) mn[c] = x; if (x > mx[c]) mx[c] = x; } acc.min = mn; acc.max = mx; }
    accessors.push(acc);
    return accessors.length - 1;
  };
  const t: any = { POSITION: add(target.position, true) };
  if (target.normal) t.NORMAL = add(target.normal, false);
  const before = (prims[0].targets ?? []).length;
  for (const p of prims) { p.targets = p.targets ?? []; if (p.targets.length !== before) throw new Error('the mesh\'s primitives have different numbers of targets'); p.targets.push(t); }
  mesh.extras = mesh.extras ?? {};
  const names: string[] = mesh.extras.targetNames ?? Array.from({ length: before }, (_, k) => `target${k}`);
  mesh.extras.targetNames = [...names, name];
  mesh.weights = [...(mesh.weights ?? new Array(before).fill(0)), weight];
  const binLen = pad(at), binOut = new Uint8Array(binLen);
  { let p = 0; for (const x of parts) { binOut.set(x, p); p += x.length; } }
  json.buffers[0].byteLength = binLen;
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json)), jsonLen = pad(jsonBytes.length);
  const total = 12 + 8 + jsonLen + 8 + binLen, out = new Uint8Array(total).fill(0x20, 20, 20 + jsonLen), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLen, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  const b = 20 + jsonLen;
  out.fill(0, b + 8, total);
  dv.setUint32(b, binLen, true); dv.setUint32(b + 4, 0x004e4942, true);
  out.set(binOut, b + 8);
  return out;
}
