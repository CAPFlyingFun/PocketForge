/**
 * SEVERAL SKINNED MESHES, EACH IN PARTS, ON HER SKELETON (the sneakers: a left and a right shoe, each an upper, a sole,
 * laces...). `writeClothGlb`'s sibling: its skeleton from a `container` .glb (nodes, scenes, skin joints kept, inverse binds
 * given), but any number of parts, each its own glTF mesh drawn by its own node, each part's primitives sharing the part's
 * attributes and each primitive with a material of the shared table (flat colour or picture, optional per-point colour).
 */
import { parseGlb } from './dressedFile';

export interface PartMaterial {
  readonly name: string;
  /** linear RGBA, glTF baseColorFactor */
  readonly colour: readonly [number, number, number, number];
  readonly roughness: number;
  readonly metalness?: number;
  /** default true */
  readonly doubleSided?: boolean;
  readonly picture?: { readonly bytes: Uint8Array; readonly mimeType: 'image/png' | 'image/jpeg' | 'image/webp' };
  /** informational: glTF has no flag, COLOR_0 on the primitive is what a loader uses (kept in material extras) */
  readonly vertexColours?: boolean;
}

export interface SkinnedPart {
  readonly name: string;
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly uv?: Float32Array;
  /** RGB 0..1 linear, 3 a point */
  readonly colour?: Float32Array;
  readonly joints: Uint16Array;
  readonly weights: Float32Array;
  readonly primitives: readonly { readonly index: Uint32Array; readonly material: number }[];
}

const pad4 = (n: number) => (n + 3) & ~3;

export function writeMeshesGlb(container: Uint8Array, parts: readonly SkinnedPart[], materials: readonly PartMaterial[], inverseBinds: Float32Array, opts: { name: string; extras?: Record<string, unknown> }): Uint8Array {
  const { json: from } = parseGlb(container);
  const skin0 = from.skins?.[0];
  if (!skin0) throw new Error('the file to take her skeleton from has no skin');
  if (skin0.joints.length * 16 !== inverseBinds.length) throw new Error(`her skeleton has ${skin0.joints.length} joints; ${inverseBinds.length / 16} inverse binds were given`);
  if (parts.length === 0) throw new Error('no parts were given');

  // validate
  for (const part of parts) {
    const n = part.position.length / 3;
    if (!Number.isInteger(n) || n === 0) throw new Error(`the part "${part.name}" has no whole number of points`);
    const sized: [string, ArrayLike<number> | undefined, number][] = [['normal', part.normal, 3], ['uv', part.uv, 2], ['colour', part.colour, 3], ['joints', part.joints, 4], ['weights', part.weights, 4]];
    for (const [name, a, k] of sized) if (a && a.length !== n * k) throw new Error(`the part "${part.name}" ${name} has ${a.length / k} points; its places ${n}`);
    if (part.primitives.length === 0) throw new Error(`the part "${part.name}" has no primitives`);
    part.primitives.forEach((pr, i) => {
      if (pr.index.length % 3 !== 0) throw new Error(`the part "${part.name}" primitive ${i} has an index count that is not a multiple of 3`);
      for (let k = 0; k < pr.index.length; k++) if (pr.index[k] >= n) throw new Error(`the part "${part.name}" primitive ${i} index ${k} is ${pr.index[k]}; the part has ${n} points`);
      if (!Number.isInteger(pr.material) || pr.material < 0 || pr.material >= materials.length) throw new Error(`the part "${part.name}" primitive ${i} names material ${pr.material}; there are ${materials.length}`);
    });
  }

  const chunks: Uint8Array[] = [], bufferViews: any[] = [], accessors: any[] = [];
  let at = 0;
  const view = (bytes: Uint8Array, target?: number) => {
    const start = pad4(at);
    if (start > at) chunks.push(new Uint8Array(start - at));
    chunks.push(bytes); at = start + bytes.length;
    bufferViews.push({ buffer: 0, byteOffset: start, byteLength: bytes.length, ...(target ? { target } : {}) });
    return bufferViews.length - 1;
  };
  const bytesOf = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const accessor = (a: Float32Array | Uint16Array | Uint32Array, type: string, componentType: number, target?: number, extra: Record<string, unknown> = {}) => {
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type]!;
    accessors.push({ bufferView: view(bytesOf(a), target), componentType, count: a.length / size, type, ...extra });
    return accessors.length - 1;
  };
  const ARRAY = 34962, ELEMENTS = 34963, FLOAT = 5126, USHORT = 5123, UINT = 5125;

  const meshes = parts.map((part) => {
    const n = part.position.length / 3;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let v = 0; v < n; v++) for (let c = 0; c < 3; c++) { const x = part.position[v * 3 + c]; if (x < min[c]) min[c] = x; if (x > max[c]) max[c] = x; }
    const attributes: Record<string, number> = {
      POSITION: accessor(part.position, 'VEC3', FLOAT, ARRAY, { min, max }),
      NORMAL: accessor(part.normal, 'VEC3', FLOAT, ARRAY),
    };
    if (part.uv) attributes.TEXCOORD_0 = accessor(part.uv, 'VEC2', FLOAT, ARRAY);
    // (its per-point colour only on the primitives whose material takes it: a loader colours every material of a primitive
    // with COLOR_0 by it -- a fault found 2026-12-02, the sneakers' white soles and label drawn in their uppers' blue)
    const tinted = part.colour && part.primitives.some((pr) => materials[pr.material].vertexColours) ? accessor(part.colour, 'VEC3', FLOAT, ARRAY) : -1;
    attributes.JOINTS_0 = accessor(part.joints, 'VEC4', USHORT, ARRAY);
    attributes.WEIGHTS_0 = accessor(part.weights, 'VEC4', FLOAT, ARRAY);
    return { name: part.name, primitives: part.primitives.map((pr) => ({ attributes: { ...attributes, ...(tinted >= 0 && materials[pr.material].vertexColours ? { COLOR_0: tinted } : {}) }, indices: accessor(pr.index, 'SCALAR', UINT, ELEMENTS), material: pr.material, mode: 4 })) };
  });
  const binds = accessor(inverseBinds, 'MAT4', FLOAT);

  // materials, with one image and one texture for each that has a picture
  const images: any[] = [], textures: any[] = [];
  let webp = false;
  const gltfMaterials = materials.map((m) => {
    const pbr: any = { baseColorFactor: [...m.colour], metallicFactor: m.metalness ?? 0, roughnessFactor: Math.min(1, Math.max(0, m.roughness)) };
    if (m.picture) {
      images.push({ name: `${m.name}Colour`, bufferView: view(m.picture.bytes), mimeType: m.picture.mimeType });
      const source = images.length - 1;
      if (m.picture.mimeType === 'image/webp') { webp = true; textures.push({ sampler: 0, extensions: { EXT_texture_webp: { source } } }); } else textures.push({ sampler: 0, source });
      pbr.baseColorTexture = { index: textures.length - 1 };
    }
    return { name: m.name, doubleSided: m.doubleSided ?? true, alphaMode: 'OPAQUE', pbrMetallicRoughness: pbr, ...(m.vertexColours ? { extras: { vertexColours: true } } : {}) };
  });

  // her skeleton's nodes as they are; the first node that drew a mesh draws part 0, the others get a sibling each
  const nodes: any[] = JSON.parse(JSON.stringify(from.nodes ?? []));
  const scenes: any[] = JSON.parse(JSON.stringify(from.scenes));
  let drawer = -1;
  const original = nodes.length;
  for (let i = 0; i < original; i++) {
    const nd = nodes[i];
    if (nd.mesh === undefined) continue;
    if (drawer < 0) { drawer = i; nd.mesh = 0; nd.skin = 0; nd.name = parts[0].name; } else { delete nd.mesh; delete nd.skin; }
  }
  if (drawer < 0) throw new Error('the file to take her skeleton from draws no mesh');
  const parent = nodes.findIndex((nd) => (nd.children ?? []).includes(drawer));
  for (let k = 1; k < parts.length; k++) {
    nodes.push({ name: parts[k].name, mesh: k, skin: 0 });
    const id = nodes.length - 1;
    if (parent >= 0) nodes[parent].children.push(id);
    else for (const s of scenes) if ((s.nodes ?? []).includes(drawer)) s.nodes.push(id);
  }

  const json: any = {
    asset: { version: '2.0', generator: 'Custom Character Builder System (meshesFile.ts)', ...(opts.extras ? { extras: opts.extras } : {}) },
    scene: from.scene ?? 0,
    scenes,
    nodes,
    skins: [{ ...(skin0.name ? { name: skin0.name } : {}), joints: skin0.joints.slice(), ...(skin0.skeleton !== undefined ? { skeleton: skin0.skeleton } : {}), inverseBindMatrices: binds }],
    meshes,
    materials: gltfMaterials,
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    ...(images.length ? { images, textures } : {}),
    accessors,
    bufferViews,
    buffers: [{ byteLength: pad4(at) }],
    ...(webp ? { extensionsUsed: ['EXT_texture_webp'], extensionsRequired: ['EXT_texture_webp'] } : {}),
  };
  if (pad4(at) > at) chunks.push(new Uint8Array(pad4(at) - at));
  const bin = new Uint8Array(pad4(at));
  { let p = 0; for (const c of chunks) { bin.set(c, p); p += c.length; } }
  const text = new TextEncoder().encode(JSON.stringify(json)), jsonLen = pad4(text.length);
  const out = new Uint8Array(12 + 8 + jsonLen + 8 + bin.length), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
  dv.setUint32(12, jsonLen, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(text, 20); out.fill(0x20, 20 + text.length, 20 + jsonLen);
  dv.setUint32(20 + jsonLen, bin.length, true); dv.setUint32(24 + jsonLen, 0x004e4942, true);
  out.set(bin, 28 + jsonLen);
  return out;
}

/**
 * A PART WITH FEWER TRIANGLES (the sneakers in a game: built round her foot for the room, 9,202 points a shoe -- MEASURED
 * 2026-12-02 -- where the 9K game skin is 9,027 for all of her). Each primitive simplified on its own, its open edges held
 * (meshoptimizer's 'LockBorder': where one part meets the next, and its seams, stay where they are), to `ratio` of its
 * triangles where `error` allows (a share of the part's size); then only the points still used kept, every attribute with
 * them. `simplify` is meshoptimizer's `MeshoptSimplifier.simplify` (passed in: it is a module to be made ready first).
 */
export function simplifiedPart(part: SkinnedPart, ratio: number, error: number, simplify: (index: Uint32Array, position: Float32Array, stride: number, targetIndexCount: number, targetError: number, flags: string[]) => [Uint32Array, number]): SkinnedPart {
  const kept = part.primitives.map((pr) => {
    const target = Math.max(3, Math.floor((pr.index.length * ratio) / 3) * 3);
    if (target >= pr.index.length) return pr.index;
    const [index] = simplify(Uint32Array.from(pr.index), part.position, 3, target, error, ['LockBorder']);
    return index.length ? index : pr.index;
  });
  const n = part.position.length / 3, at = new Int32Array(n).fill(-1);
  let count = 0;
  for (const index of kept) for (const v of index) if (at[v] < 0) at[v] = count++;
  const pick = <T extends Float32Array | Uint16Array>(a: T | undefined, k: number): T | undefined => {
    if (!a) return undefined;
    const out = new (a.constructor as { new (n: number): T })(count * k);
    for (let v = 0; v < n; v++) if (at[v] >= 0) for (let c = 0; c < k; c++) out[at[v] * k + c] = a[v * k + c];
    return out;
  };
  return {
    name: part.name, position: pick(part.position, 3)!, normal: pick(part.normal, 3)!, uv: pick(part.uv, 2), colour: pick(part.colour, 3),
    joints: pick(part.joints, 4)!, weights: pick(part.weights, 4)!,
    primitives: part.primitives.map((pr, k) => ({ index: Uint32Array.from(kept[k], (v) => at[v]), material: pr.material })),
  };
}
