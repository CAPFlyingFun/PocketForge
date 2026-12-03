/**
 * FIXED POSES AS ONE-FRAME glTF ANIMATIONS (Joshua, 2026-11-26: fixed poses any game can read, not animations). A pose is a clip
 * of one keyframe at time 0 with STEP interpolation: a game plays the clip (or reads its first frame) to put the character in
 * the pose; how it moves from one pose to the next is the game's. Written as plain float accessors at the end of buffer 0, as
 * `addMorphTarget` does -- every other byte of the file is kept, a meshopt-compressed file included.
 */
import { parseGlb } from './dressedFile';

export interface PoseTrack {
  readonly node: string;
  readonly rotation?: readonly [number, number, number, number];
  readonly translation?: readonly [number, number, number];
  readonly scale?: readonly [number, number, number];
}
export interface PoseClip { readonly name: string; readonly tracks: readonly PoseTrack[]; readonly extras?: Record<string, unknown> }

const normalised = (q: readonly number[], where: string): number[] => {
  const l = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!(l > 1e-12) || !Number.isFinite(l)) throw new Error(`${where}: a zero quaternion cannot be normalised`);
  return q.map((x) => x / l);
};

/**
 * Add each clip as a glTF animation (named as given, `extras` kept). A track whose node is not in the file is skipped and its
 * node name listed in `missing` once; a clip left with no channel is not written and is listed as `clip:<name>`.
 *
 * KEPT SMALL (a fault found 2026-12-02 on the dressed 9K: 38 clips of 69 tracks each, an accessor and a buffer view a track,
 * were 580 KB of JSON a file): every output in ONE buffer view, a value written once and its accessor shared by every track
 * that has it (`share`; 624 values for 2,622 tracks, MEASURED), and -- `still` -- a node no clip turns from its own rotation
 * in the file (within 0.1 degrees: a float's own quaternion read against itself normalised is some 0.02 degrees out by acos) and none moves is left out of every clip: nothing could leave it turned, as a bone one
 * clip turns and the next leaves out would stay turned.
 */
export function addPoseClips(glb: Uint8Array, clips: readonly PoseClip[], opts: { readonly still?: boolean } = {}): { glb: Uint8Array; missing: string[]; tracks: number; values: number } {
  const { json, bin } = parseGlb(glb);
  const nodes: any[] = json.nodes ?? [];
  const byName = new Map<string, number>();
  nodes.forEach((n, i) => { if (typeof n.name === 'string' && !byName.has(n.name)) byName.set(n.name, i); });
  const missing: string[] = [], seen = new Set<string>();
  const pad = (n: number) => (n + 3) & ~3;
  json.bufferViews = json.bufferViews ?? []; json.accessors = json.accessors ?? [];
  const views: any[] = json.bufferViews, accessors: any[] = json.accessors;
  // every value this call writes, in one buffer view after the file's own bytes
  const values: number[] = [], start = pad(bin.length), byKey = new Map<string, number>();
  let input = -1, view = -1, tracks = 0;
  const viewOf = () => { if (view < 0) { views.push({ buffer: 0, byteOffset: start, byteLength: 0 }); view = views.length - 1; } return view; };
  const put = (v: readonly number[], type: string, extra: Record<string, unknown> = {}): number => {
    const key = `${type}:${v.map((x) => Math.round(x * 1e7)).join(',')}`, had = byKey.get(key);
    if (had !== undefined) return had;
    accessors.push({ bufferView: viewOf(), byteOffset: values.length * 4, componentType: 5126, count: 1, type, ...extra });
    values.push(...v);
    byKey.set(key, accessors.length - 1);
    return accessors.length - 1;
  };
  const timeInput = () => { if (input < 0) input = put([0], 'SCALAR', { min: [0], max: [0] }); return input; };
  // (the nodes no clip turns or moves: left out of all of them, `still`)
  const quiet = new Set<string>();
  if (opts.still) {
    const turned = new Set<string>();
    for (const clip of clips) for (const t of clip.tracks) {
      const ni = byName.get(t.node);
      if (ni === undefined) continue;
      if (t.translation || t.scale) { turned.add(t.node); continue; }
      if (!t.rotation) continue;
      const r = nodes[ni].rotation ?? [0, 0, 0, 1], q = normalised(t.rotation, `${clip.name}/${t.node}`);
      const d = Math.min(1, Math.abs(q[0] * r[0] + q[1] * r[1] + q[2] * r[2] + q[3] * r[3]));
      if ((2 * Math.acos(d) * 180) / Math.PI > 0.1) turned.add(t.node);
    }
    for (const clip of clips) for (const t of clip.tracks) if (byName.has(t.node) && !turned.has(t.node)) quiet.add(t.node);
  }
  const written: any[] = [];
  for (const clip of clips) {
    const channels: any[] = [], samplers: any[] = [];
    for (const t of clip.tracks) {
      const ni = byName.get(t.node);
      if (ni === undefined) { if (!seen.has(t.node)) { seen.add(t.node); missing.push(t.node); } continue; }
      if (quiet.has(t.node)) continue;
      const props: [string, number[], string][] = [];
      if (t.rotation) props.push(['rotation', normalised(t.rotation, `${clip.name}/${t.node}`), 'VEC4']);
      if (t.translation) props.push(['translation', [...t.translation], 'VEC3']);
      if (t.scale) props.push(['scale', [...t.scale], 'VEC3']);
      for (const [path, v, type] of props) {
        const inp = timeInput(), output = put(v, type);
        samplers.push({ input: inp, output, interpolation: 'STEP' });
        channels.push({ sampler: samplers.length - 1, target: { node: ni, path } });
        tracks++;
      }
    }
    if (!channels.length) { missing.push(`clip:${clip.name}`); continue; }
    const anim: any = { name: clip.name, channels, samplers };
    if (clip.extras) anim.extras = clip.extras;
    written.push(anim);
  }
  if (!written.length) return { glb, missing, tracks: 0, values: 0 };
  json.animations = [...(json.animations ?? []), ...written];
  views[view].byteLength = values.length * 4;
  const binLen = pad(start + values.length * 4), binOut = new Uint8Array(binLen);
  binOut.set(bin, 0); binOut.set(new Uint8Array(Float32Array.from(values).buffer), start);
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
  return { glb: out, missing, tracks, values: byKey.size };
}

/**
 * True when any node's rotation differs by more than `degrees` (quaternion angle, a sign flip is the same turn) or its
 * translation by more than `metres` (default 0.005, GAME TUNING) between the two clips; a node in one clip and not the other,
 * or a property given by one alone, counts as different. The lead asks it whether a pose needs a second clip at a 200% belly.
 */
export function clipsDiffer(a: PoseClip, b: PoseClip, degrees: number, metres = 0.005): boolean {
  const last = (c: PoseClip) => { const m = new Map<string, PoseTrack>(); for (const t of c.tracks) m.set(t.node, { ...m.get(t.node), ...t }); return m; };
  const A = last(a), B = last(b);
  if (A.size !== B.size) return true;
  for (const [node, ta] of A) {
    const tb = B.get(node);
    if (!tb) return true;
    if (!!ta.rotation !== !!tb.rotation || !!ta.translation !== !!tb.translation) return true;
    if (ta.rotation && tb.rotation) {
      const p = normalised(ta.rotation, node), q = normalised(tb.rotation, node);
      const d = Math.min(1, Math.abs(p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3]));
      if ((2 * Math.acos(d) * 180) / Math.PI > degrees) return true;
    }
    if (ta.translation && tb.translation && Math.hypot(ta.translation[0] - tb.translation[0], ta.translation[1] - tb.translation[1], ta.translation[2] - tb.translation[2]) > metres) return true;
  }
  return false;
}
