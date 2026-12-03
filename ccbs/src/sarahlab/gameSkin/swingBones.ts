/**
 * SWING BONES FOR A CLOTH GARMENT'S GAME FILE (pure: numbers in, bytes out; no DOM, no three.js).
 *
 * The dressed game files' cloth tee and skirt (`clothFile.ts` `writeClothGlb`) are SKIN: each point carried by her bones as
 * the spot of her skin it is bound to is, so in a game they do not swing ("NOT DONE: a cloth garment's file does not
 * swing", CLAUDE.md). This module gives such a file CHAINS OF SWING BONES weighted into its cloth, and the numbers a game's
 * own spring-bone tool needs to swing them -- the builder holds stats and numbers, not game logic:
 *   - `swingRig`: where the chains go (evenly round the garment, each from where it starts to swing down to its hem) and
 *     each point's new weights (its body weights above where it swings, more and more of a chain's bones below);
 *   - `addSwingBones`: the file with the bones added as glTF nodes and skin joints, the points' weights replaced, and the
 *     spring numbers written as the `VRMC_springBone` 1.0 extension (three-vrm's `VRMSpringBoneLoaderPlugin` reads it
 *     from a plain glTF; UniVRM and Godot's VRM addon know it) and as plain data under `asset.extras.ccbs.swing` (for a
 *     tool set up from bone names and numbers, as Godot's `SpringBoneSimulator3D` is);
 *   - `bindMatrixOf`, `bindWorldOf`, `restClearance`: the frames, and a check of the colliders at the bind pose.
 * `swingSim.ts` is a small simulation of the same kind as a game's, for checking alone: the files do not depend on it.
 *
 * VRMC_springBone 1.0, AS READ (vrm-c/vrm-specification, specification/VRMC_springBone-1.0, README and schema, 2026-12-02):
 *   - root `extensions.VRMC_springBone`: `specVersion` "1.0" (required), `colliders`, `colliderGroups`, `springs` (each array,
 *     if present, at least one item); the name goes in `extensionsUsed` (it is not required to draw the file);
 *   - a collider: `node` and `shape`, `shape` exactly one of `sphere` {offset, radius} or `capsule` {offset, radius, tail}:
 *     offset and tail in THE NODE'S LOCAL COORDINATES; a collider group: `name`, `colliders` (indices);
 *   - a spring: `name`, `joints`, `colliderGroups` (indices), `center` (a node; left out: world space);
 *   - a joint: `node`, `hitRadius` (metres, default 0), `stiffness` (default 1), `gravityPower` (default 0), `gravityDir`
 *     (default [0, -1, 0]), `dragForce` (0..1, default 0.5);
 *   - `joints[n]` must be an ancestor of `joints[n + 1]`; joints are read in PAIRS (head, tail): the head turns, its tail is
 *     what moves and collides, the pair's numbers are the head's. THE LAST JOINT IS ONLY A TAIL and does not turn ("If you
 *     want to rotate d, add Node to the end ... The Node you add can be empty"). So every chain here ends in ONE MORE BONE
 *     AT ITS HEM, weighted with nothing, that only says where the last link points (`SwingBone.tail`);
 *   - no node in two chains. The spec says nothing of node scale; three-vrm (`VRMSpringBoneJoint`,
 *     `VRMSpringBoneColliderShapeCapsule`, read the same day) takes a bone's length from its nodes' WORLD places (so a
 *     node's world scale scales it) and carries a collider's offset and tail by its node's world matrix (scale and all), but
 *     uses `hitRadius` and a collider's `radius` AS THEY ARE, world metres, never scaled. The dressed files' joints carry her
 *     build's scale, near 1: radii stay as written, the rest grows or shrinks with her.
 *
 * FRAMES. The garment's points are in the file's geometry units; the joints' nodes in metres. At the bind pose every joint
 * k has nodeWorld_k × IBM_k = S, one matrix (geometry → world metres: for the game skin's own quantised points a scale of
 * 0.85 and an offset, MEASURED on sarah-game-8k.glb). So a point's bind place in the world is S × p, joint k's bind world is
 * S × IBM_k⁻¹, and a swing bone at world place P, unturned, has IBM = T(P)⁻¹ × S and its node, under its parent, the local
 * matrix (parent's bind world)⁻¹ × T(P). Its skinning matrix at the bind pose (world × IBM) is S, as every joint's is:
 * nothing moves until a spring turns a bone. The dressed files' nodes carry her BUILD (`setJointTransforms`), so the bind
 * pose is never read off a dressed file's nodes: S is given (`bindMatrixOf` on the site's bare game skin).
 */
import { parseGlb } from './dressedFile';

export type Vec3 = [number, number, number];

// ---------------------------------------------------------------------------------------------------------------------
// The numbers

/** What a garment's swing is made of (`swingRig`) and its springs' numbers (`addSwingBones`). */
export interface SwingTuning {
  /** chains evenly round the garment (chain c at `around` 2πc / chains) */
  readonly chains: number;
  /** bones a chain that turn (each chain has one more, its tail, at the hem) */
  readonly links: number;
  /** the `hang` its first bone stands at, and above which a point keeps its body weights whole */
  readonly from: number;
  /** the `hang` by which a point is all swing (a smoothstep from `from`) */
  readonly full: number;
  /** VRMC_springBone joint numbers (the spec's names) */
  readonly stiffness: number;
  readonly gravityPower: number;
  readonly dragForce: number;
  /** metres */
  readonly hitRadius: number;
}

/**
 * THE SKIRT'S SWING (GAME TUNING). 24 chains (15° apart: a knee skirt's hem is some 1.6 m round, a chain every 7 cm) of
 * 4 turning links from 15% of the way down (under the ring, which her hips hold) to its hem, so a knee skirt's links are
 * some 11 cm long. A point is all swing only at the hem (`full` 1): its top half stays mostly on her body's bones, as the
 * room hangs it (`easeToTop`), and its hem swings. Stiffness 1 and drag 0.4 are three-vrm's own defaults (the spec's drag
 * default is 0.5). GRAVITY IS LOW ON PURPOSE (0.1): the file's shape already hangs (the room's cloth was under gravity),
 * and a spring's gravity pulls a flared link in toward the vertical until its stiffness balances it (k sin α = g sin(φ − α)
 * a link, and down a chain each link's rest rides its parent's turn, so the hem's sag is some three links' worth); with
 * none a skirt stands out from her hips like a bell when she lies down. MEASURED in `swingSim` (60 steps a second, 4 links
 * of 10.6 cm hanging from a still parent): a hem 15° out from the vertical sags in 23 mm (0.2: 39 mm; 0.3 at 20°: 67 mm);
 * lying on her side the chain droops 14° below her hips' line (0: none, 0.2: 26°); the parent moved 20 cm sideways in a
 * fifth of a second, the hem lags 28 cm at the most and is back within 1 cm of its rest 0.37 s after the move. A tail's
 * 2 cm sphere against her legs' capsules (a leg's own size, give or take a centimetre: `restClearance` says what touches
 * at rest, where the spring would push the skirt out the moment it starts). 24 CHAINS, NOT 12 (a fault found 2026-12-02 in the
 * room, the A-line's file walking beside her): at 13 cm apart a thigh (some 12 cm across over her knee) passed between two
 * chains, each pushed out to one side of it, and the skirt between them -- a straight blend of the two -- went through her
 * leg: a slit of her thigh up its front in every stride. At 7 cm one chain is always in front of the leg and pushed forward.
 */
export const SKIRT_SWING: SwingTuning = Object.freeze({ chains: 24, links: 4, from: 0.15, full: 1, stiffness: 1, gravityPower: 0.1, dragForce: 0.4, hitRadius: 0.02 });

/**
 * THE TEE'S SWING (GAME TUNING). Only its lower part swings (a tee is held at her shoulders and lies on her bust and
 * back): 8 chains (45° apart round her waist) of 2 links from 60% of its way down to its hem. Stiffer (2) and damped more
 * (0.5) than the skirt -- jersey on a body hangs close and settles fast -- and next to no gravity (0.05). MEASURED in
 * `swingSim` (60 steps a second, 2 links of 12 cm): a hem 15° out sags in 2 mm, lying on her side it droops 2°, and the
 * parent moved 20 cm sideways in a fifth of a second, the hem lags 8.5 cm at the most and is back within 1 cm of its rest
 * 0.08 s after the move. Points of its SLEEVES must be given `hang` 0 by the caller (they hang from her arms, not her waist).
 */
export const TEE_SWING: SwingTuning = Object.freeze({ chains: 8, links: 2, from: 0.6, full: 1, stiffness: 2, gravityPower: 0.05, dragForce: 0.5, hitRadius: 0.015 });

/** The spring's pull, always straight down the world's up axis (glTF's +Y up). */
export const SWING_GRAVITY_DIR: Vec3 = [0, -1, 0];

/**
 * HOW THE CHAINS ARE PLACED (GAME TUNING). A bone's place is a smooth fit of the garment's points near its angle and hang:
 * a Gaussian `angle` of the chains' spacing wide round it and `hang` of the links' spacing wide down it (truncated at 3σ),
 * fitted as p ≈ a + b·Δθ + c·Δh + d·Δθ² (weighted least squares, a ridge of `ridge` on b..d) and read at (0, 0): the
 * linear term keeps a link at the hem ON the hem though all the points near it are above it (a plain mean is some 0.8σ up),
 * the square one keeps it on a round garment's surface (a plain mean round an arc is inside it by 1 − e^(−σ²/2)). Where
 * fewer than `least` points' worth (the weights' effective count) are found the window is widened, ×2 and ×4; a chain
 * whose angular window (half its spacing either side) holds fewer than `leastInChain` points past `from`, or a bone that
 * finds too few even at ×4, is DROPPED (`SwingRig.dropped`), and its points' swing goes to its kept neighbours.
 */
export const SWING_PLACE = Object.freeze({ angle: 0.35, hang: 0.5, ridge: 0.01, least: 6, leastInChain: 3, widen: [1, 2, 4] as const });

// ---------------------------------------------------------------------------------------------------------------------
// Small 4x4 / quaternion maths (column-major, as glTF and three.js keep them)

/** a × b */
export function m4mul(a: ArrayLike<number>, b: ArrayLike<number>): Float64Array {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}

/** The inverse (throws where there is none). */
export function m4invert(m: ArrayLike<number>): Float64Array {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = Array.from({ length: 16 }, (_, i) => m[i]);
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det || !Number.isFinite(det)) throw new Error('a matrix with no inverse');
  const d = 1 / det, o = new Float64Array(16);
  o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d;
  o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
  o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d;
  o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
  o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d;
  o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
  o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d;
  o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
  return o;
}

/** A translation. */
export function m4translation(p: ArrayLike<number>): Float64Array {
  const o = new Float64Array(16); o[0] = o[5] = o[10] = o[15] = 1; o[12] = p[0]; o[13] = p[1]; o[14] = p[2];
  return o;
}

/** m × (p, 1) */
export function m4point(m: ArrayLike<number>, p: ArrayLike<number>): Vec3 {
  const x = p[0], y = p[1], z = p[2];
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
}

/** m × (d, 0) */
export function m4dir(m: ArrayLike<number>, d: ArrayLike<number>): Vec3 {
  const x = d[0], y = d[1], z = d[2];
  return [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z];
}

/** The matrix of a translation, a unit quaternion (x, y, z, w) and a scale (three.js `Matrix4.compose`). */
export function m4compose(t: ArrayLike<number>, q: ArrayLike<number>, s: ArrayLike<number>): Float64Array {
  const [x, y, z, w] = [q[0], q[1], q[2], q[3]], x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  const o = new Float64Array(16);
  o[0] = (1 - (yy + zz)) * s[0]; o[1] = (xy + wz) * s[0]; o[2] = (xz - wy) * s[0];
  o[4] = (xy - wz) * s[1]; o[5] = (1 - (xx + zz)) * s[1]; o[6] = (yz + wx) * s[1];
  o[8] = (xz + wy) * s[2]; o[9] = (yz - wx) * s[2]; o[10] = (1 - (xx + yy)) * s[2];
  o[12] = t[0]; o[13] = t[1]; o[14] = t[2]; o[15] = 1;
  return o;
}

/**
 * A matrix taken apart into translation, rotation (a unit quaternion, w ≥ 0) and scale -- a mirror put in the x scale --
 * and how far the three put together again are from it (`off`: a shear the three can not hold shows there).
 */
export function m4decompose(m: ArrayLike<number>): { t: Vec3; q: [number, number, number, number]; s: Vec3; off: number } {
  let sx = Math.hypot(m[0], m[1], m[2]);
  const sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]);
  const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
  if (det < 0) sx = -sx;
  if (!sx || !sy || !sz) throw new Error('a matrix with no scale to take apart');
  const m11 = m[0] / sx, m21 = m[1] / sx, m31 = m[2] / sx, m12 = m[4] / sy, m22 = m[5] / sy, m32 = m[6] / sy, m13 = m[8] / sz, m23 = m[9] / sz, m33 = m[10] / sz;
  const trace = m11 + m22 + m33;
  let x: number, y: number, z: number, w: number;
  if (trace > 0) { const s = 0.5 / Math.sqrt(trace + 1); w = 0.25 / s; x = (m32 - m23) * s; y = (m13 - m31) * s; z = (m21 - m12) * s; }
  else if (m11 > m22 && m11 > m33) { const s = 2 * Math.sqrt(1 + m11 - m22 - m33); w = (m32 - m23) / s; x = 0.25 * s; y = (m12 + m21) / s; z = (m13 + m31) / s; }
  else if (m22 > m33) { const s = 2 * Math.sqrt(1 + m22 - m11 - m33); w = (m13 - m31) / s; x = (m12 + m21) / s; y = 0.25 * s; z = (m23 + m32) / s; }
  else { const s = 2 * Math.sqrt(1 + m33 - m11 - m22); w = (m21 - m12) / s; x = (m13 + m31) / s; y = (m23 + m32) / s; z = 0.25 * s; }
  const l = Math.hypot(x, y, z, w) * (w < 0 ? -1 : 1);
  const q: [number, number, number, number] = [x / l, y / l, z / l, w / l], t: Vec3 = [m[12], m[13], m[14]], s: Vec3 = [sx, sy, sz];
  const back = m4compose(t, q, s);
  let off = 0; for (let i = 0; i < 16; i++) off = Math.max(off, Math.abs(back[i] - m[i]));
  return { t, q, s, off };
}

/** a × b (three.js `multiplyQuaternions`), (x, y, z, w). */
export function qmul(a: ArrayLike<number>, b: ArrayLike<number>): [number, number, number, number] {
  const [ax, ay, az, aw] = [a[0], a[1], a[2], a[3]], [bx, by, bz, bw] = [b[0], b[1], b[2], b[3]];
  return [ax * bw + aw * bx + ay * bz - az * by, ay * bw + aw * by + az * bx - ax * bz, az * bw + aw * bz + ax * by - ay * bx, aw * bw - ax * bx - ay * by - az * bz];
}

/** The shortest turn taking unit vector `from` onto unit vector `to` (three.js `setFromUnitVectors`). */
export function qFromUnitVectors(from: ArrayLike<number>, to: ArrayLike<number>): [number, number, number, number] {
  let r = from[0] * to[0] + from[1] * to[1] + from[2] * to[2] + 1, x: number, y: number, z: number;
  if (r < 1e-8) {
    r = 0;
    if (Math.abs(from[0]) > Math.abs(from[2])) { x = -from[1]; y = from[0]; z = 0; } else { x = 0; y = -from[2]; z = from[1]; }
  } else { x = from[1] * to[2] - from[2] * to[1]; y = from[2] * to[0] - from[0] * to[2]; z = from[0] * to[1] - from[1] * to[0]; }
  const l = Math.hypot(x, y, z, r);
  return [x / l, y / l, z / l, r / l];
}

// ---------------------------------------------------------------------------------------------------------------------
// The bind pose

/** Every node's world matrix as a glTF JSON's nodes have it (`matrix`, or translation / rotation / scale). */
export function nodeWorlds(json: any): Float64Array[] {
  const nodes: any[] = json.nodes ?? [], parent = new Int32Array(nodes.length).fill(-1);
  nodes.forEach((n, i) => { for (const c of n.children ?? []) parent[c] = i; });
  const local = (n: any) => n.matrix ? Float64Array.from(n.matrix as number[]) : m4compose(n.translation ?? [0, 0, 0], n.rotation ?? [0, 0, 0, 1], n.scale ?? [1, 1, 1]);
  const out: (Float64Array | undefined)[] = new Array(nodes.length);
  const world = (i: number): Float64Array => {
    if (out[i]) return out[i]!;
    const l = local(nodes[i]);
    out[i] = parent[i] < 0 ? l : m4mul(world(parent[i]), l);
    return out[i]!;
  };
  return nodes.map((_, i) => world(i));
}

/**
 * S, a skin's one geometry → world matrix at the bind pose, from a BARE file whose nodes stand at the bind pose (the site's
 * game skin, `public/models/game/sarah-game-8k.glb`), with `inverseBinds` (16 a joint: its own, or the garment's): every
 * joint's nodeWorld × IBM, averaged. `worst` is the largest element-wise distance of any joint's from the mean: near 0
 * where the nodes are at the bind pose of those inverse binds (MEASURED 2026-12-02 on the 8K with its own: 2.2e-6).
 */
export function bindMatrixOf(containerGlb: Uint8Array, inverseBinds: Float32Array): { S: Float32Array; worst: number } {
  const { json } = parseGlb(containerGlb), skin = json.skins?.[0];
  if (!skin) throw new Error('the file has no skin');
  const joints: number[] = skin.joints;
  if (joints.length * 16 !== inverseBinds.length) throw new Error(`the skin has ${joints.length} joints; ${inverseBinds.length / 16} inverse binds were given`);
  const worlds = nodeWorlds(json), each = joints.map((node, k) => m4mul(worlds[node], inverseBinds.subarray(k * 16, k * 16 + 16)));
  const mean = new Float64Array(16);
  for (const m of each) for (let e = 0; e < 16; e++) mean[e] += m[e] / each.length;
  let worst = 0;
  for (const m of each) for (let e = 0; e < 16; e++) worst = Math.max(worst, Math.abs(m[e] - mean[e]));
  return { S: Float32Array.from(mean), worst };
}

/** Joint k's world matrix at the bind pose: S × IBM_k⁻¹. */
export function bindWorldOf(S: ArrayLike<number>, inverseBinds: ArrayLike<number>, joint: number): Float64Array {
  return m4mul(S, m4invert(Array.from({ length: 16 }, (_, e) => inverseBinds[joint * 16 + e])));
}

// ---------------------------------------------------------------------------------------------------------------------
// The rig

export interface SwingInput {
  /** the garment's points, file geometry units (as the file's POSITION) */
  readonly position: Float32Array;
  /** their body weights (VEC4, skin joint indices) */
  readonly joints: Uint16Array;
  readonly weights: Float32Array;
  /** a point, 0 where the garment holds (its waist / its top) .. 1 at its hem */
  readonly hang: Float32Array;
  /** a point, radians round the body's up axis */
  readonly around: Float32Array;
  /** geometry → world metres at bind (column-major mat4) */
  readonly S: Float32Array;
  /** the skin's, 16 a joint */
  readonly inverseBinds: Float32Array;
  /** skin joint index the chains hang from (hips for a skirt, lower spine for a tee) */
  readonly parentJoint: number;
  /**
   * a point, 0..1: how free of the body it hangs (absent: 1 everywhere). Its swing share is scaled by it, so a point lying on
   * the skin keeps its body weights and moves as that skin does (what no collider stands for: her seat under a tee's hem).
   */
  readonly free?: Float32Array;
}

/** One swing bone: its chain and place in it, its world place at the bind pose, its parent (-1: the parent joint). */
export interface SwingBone {
  readonly chain: number;
  /** 0 .. links - 1 turn; `links` is the chain's tail */
  readonly link: number;
  readonly world: Vec3;
  /** -1: `parentJoint`, else an index into `bones` */
  readonly parent: number;
  /** the chain's last bone, at its hem: weighted with nothing, the last link's tail (VRMC_springBone's end joint) */
  readonly tail: boolean;
  /** where it stands: its chain's angle round her, its hang down the garment */
  readonly angle: number;
  readonly hang: number;
}

export interface SwingRig {
  /** chain by chain (kept chains in order), each from its first link to its tail */
  readonly bones: SwingBone[];
  /** each point's four joints, as indices into the EXTENDED joint list: the file's joints, then `bones` in order */
  readonly joints: Uint16Array;
  readonly weights: Float32Array;
  readonly tuning: SwingTuning;
  /** the skin joint index of `bones[0]` (the file's joint count) */
  readonly baseJoint: number;
  /** chains left out (too few of the garment's points near them), by their chain number */
  readonly dropped: number[];
}

const TAU = Math.PI * 2;
/** a − b, wrapped into (−π, π] */
const turnBetween = (a: number, b: number) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; else if (d <= -Math.PI) d += TAU; return d; };
const smoothstep = (e0: number, e1: number, x: number) => {
  if (!(e1 > e0)) return x >= e0 ? 1 : 0;
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Solve the 4x4 system A x = b (A row-major) by elimination with pivoting; null where it is singular. */
function solve4(A: Float64Array, b: Float64Array): Float64Array | null {
  const M = Float64Array.from(A), x = Float64Array.from(b);
  for (let c = 0; c < 4; c++) {
    let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(M[r * 4 + c]) > Math.abs(M[p * 4 + c])) p = r;
    if (Math.abs(M[p * 4 + c]) < 1e-12) return null;
    if (p !== c) { for (let k = 0; k < 4; k++) { const t = M[c * 4 + k]; M[c * 4 + k] = M[p * 4 + k]; M[p * 4 + k] = t; } const t = x[c]; x[c] = x[p]; x[p] = t; }
    for (let r = c + 1; r < 4; r++) { const f = M[r * 4 + c] / M[c * 4 + c]; for (let k = c; k < 4; k++) M[r * 4 + k] -= f * M[c * 4 + k]; x[r] -= f * x[c]; }
  }
  for (let c = 3; c >= 0; c--) { let s = x[c]; for (let k = c + 1; k < 4; k++) s -= M[c * 4 + k] * x[k]; x[c] = s / M[c * 4 + c]; }
  return x;
}

/** The fitted place of the garment at (angle, hang), its geometry units; null where too few points are near (SWING_PLACE). */
function placeAt(input: SwingInput, angle: number, hang: number, sigA: number, sigH: number): Vec3 | null {
  const { position, around } = input, n = position.length / 3, H = input.hang;
  const A = new Float64Array(16), B = [new Float64Array(4), new Float64Array(4), new Float64Array(4)], mean = [0, 0, 0];
  let W = 0, W2 = 0;
  for (let i = 0; i < n; i++) {
    const h = H[i], a = around[i];
    if (!Number.isFinite(h) || !Number.isFinite(a)) continue;
    const x = turnBetween(a, angle) / sigA, y = (h - hang) / sigH;
    if (Math.abs(x) > 3 || Math.abs(y) > 3) continue;
    const w = Math.exp(-0.5 * (x * x + y * y)), f = [1, x, y, x * x];
    W += w; W2 += w * w;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) A[r * 4 + c] += w * f[r] * f[c];
    for (let k = 0; k < 3; k++) { const p = position[i * 3 + k]; mean[k] += w * p; for (let r = 0; r < 4; r++) B[k][r] += w * f[r] * p; }
  }
  if (!(W > 0) || (W * W) / W2 < SWING_PLACE.least) return null;
  for (let k = 0; k < 3; k++) mean[k] /= W;
  for (let r = 1; r < 4; r++) A[r * 4 + r] += SWING_PLACE.ridge * W;
  const fit: number[] = [];
  for (let k = 0; k < 3; k++) { const s = solve4(A, B[k]); fit.push(s ? s[0] : mean[k]); }
  // (a fit that runs away from its points -- far past the spread of the window's own points -- is not taken: their mean is)
  let spread = 0;
  for (let i = 0; i < n; i++) {
    const h = H[i], a = around[i];
    if (!Number.isFinite(h) || !Number.isFinite(a)) continue;
    const x = turnBetween(a, angle) / sigA, y = (h - hang) / sigH;
    if (Math.abs(x) > 3 || Math.abs(y) > 3) continue;
    const w = Math.exp(-0.5 * (x * x + y * y));
    spread += w * ((position[i * 3] - mean[0]) ** 2 + (position[i * 3 + 1] - mean[1]) ** 2 + (position[i * 3 + 2] - mean[2]) ** 2);
  }
  spread = Math.sqrt(spread / W);
  if (Math.hypot(fit[0] - mean[0], fit[1] - mean[1], fit[2] - mean[2]) > 3 * spread + 1e-9) return [mean[0], mean[1], mean[2]];
  return [fit[0], fit[1], fit[2]];
}

/**
 * The chains and each point's weights. Chain c stands at `around` 2πc / chains; its link k at hang from + (1 − from)·k /
 * links, its tail at hang 1 (the hem); each bone at S × (the garment fitted there: SWING_PLACE). A point's swing share s
 * is smoothstep(from, full, hang), times its `free` share: its body weights are scaled by 1 − s, and s is spread bilinearly over the two kept
 * chains either side of its angle (wrapping round) and the two links either side of its hang (above the first link all on
 * the first, past the last all on the last -- never on a tail). The four largest kept, summing to 1.
 */
export function swingRig(input: SwingInput, tuning: SwingTuning): SwingRig {
  const { position, joints, weights, hang, around, S, inverseBinds } = input, n = position.length / 3;
  const base = inverseBinds.length / 16;
  if (!Number.isInteger(base) || base < 1) throw new Error('swingRig: the skin has no inverse binds');
  if (input.free && input.free.length !== n) throw new Error(`swingRig: free has ${input.free.length} points; position ${n}`);
  for (const [name, a, k] of [['joints', joints, 4], ['weights', weights, 4], ['hang', hang, 1], ['around', around, 1]] as const) if (a.length !== n * k) throw new Error(`swingRig: ${name} has ${a.length / k} points; position ${n}`);
  if (!(input.parentJoint >= 0 && input.parentJoint < base)) throw new Error(`swingRig: parent joint ${input.parentJoint} is not one of the skin's ${base}`);
  const chains = Math.max(1, Math.floor(tuning.chains)), links = Math.max(1, Math.floor(tuning.links)), from = tuning.from;
  const spacing = TAU / chains, step = (1 - from) / links;
  if (!(step > 0)) throw new Error('swingRig: `from` must be under 1');
  const sigA = SWING_PLACE.angle * spacing, sigH = SWING_PLACE.hang * step;

  // which chains have the garment near them
  const places: (Vec3[] | null)[] = [];
  for (let c = 0; c < chains; c++) {
    const angle = c * spacing;
    let near = 0;
    for (let i = 0; i < n; i++) if (hang[i] > from && Math.abs(turnBetween(around[i], angle)) <= spacing / 2) near++;
    if (near < SWING_PLACE.leastInChain) { places.push(null); continue; }
    const chain: Vec3[] = [];
    for (let k = 0; k <= links; k++) {
      const t = from + step * k;
      let p: Vec3 | null = null;
      for (const w of SWING_PLACE.widen) { p = placeAt(input, angle, t, sigA * w, sigH * w); if (p) break; }
      if (!p) break;
      chain.push(m4point(S, p));
    }
    places.push(chain.length === links + 1 ? chain : null);
  }
  const dropped: number[] = [], kept: number[] = [];
  places.forEach((p, c) => (p ? kept : dropped).push(c));
  if (!kept.length) throw new Error('swingRig: no chain has enough of the garment near it');

  const bones: SwingBone[] = [], boneOf = new Map<number, number>();
  for (const c of kept) for (let k = 0; k <= links; k++) {
    boneOf.set(c * (links + 1) + k, bones.length);
    bones.push({ chain: c, link: k, world: places[c]![k], parent: k === 0 ? -1 : bones.length - 1, tail: k === links, angle: c * spacing, hang: from + step * k });
  }
  const jointOf = (c: number, k: number) => base + boneOf.get(c * (links + 1) + k)!;

  const J = new Uint16Array(n * 4), Wt = new Float32Array(n * 4), sum = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    sum.clear();
    const h = Number.isFinite(hang[i]) ? hang[i] : 0, free = input.free ? Math.min(1, Math.max(0, input.free[i])) : 1, s = smoothstep(from, tuning.full, h) * free;
    for (let k = 0; k < 4; k++) { const w = weights[i * 4 + k] * (1 - s); if (w > 0) sum.set(joints[i * 4 + k], (sum.get(joints[i * 4 + k]) ?? 0) + w); }
    if (s > 0) {
      // the kept chains either side of its angle
      const a = ((Number.isFinite(around[i]) ? around[i] : 0) % TAU + TAU) % TAU;
      let c0 = kept[kept.length - 1], c1 = kept[0], f = 0;
      if (kept.length === 1) { c0 = c1 = kept[0]; }
      else {
        let found = false;
        for (let q = 0; q < kept.length - 1; q++) { const a0 = kept[q] * spacing, a1 = kept[q + 1] * spacing; if (a >= a0 && a < a1) { c0 = kept[q]; c1 = kept[q + 1]; f = (a - a0) / (a1 - a0); found = true; break; } }
        if (!found) { const a0 = kept[kept.length - 1] * spacing, a1 = kept[0] * spacing + TAU, aa = a < a0 ? a + TAU : a; f = (aa - a0) / (a1 - a0); }
      }
      // the links either side of its hang
      let u = (h - from) / step, k0: number, g: number;
      if (!(u > 0)) { k0 = 0; g = 0; } else if (u >= links - 1) { k0 = links - 1; g = 0; } else { k0 = Math.floor(u); g = u - k0; }
      const k1 = Math.min(links - 1, k0 + 1);
      for (const [c, fc] of [[c0, 1 - f], [c1, f]] as const) for (const [k, gk] of [[k0, 1 - g], [k1, g]] as const) {
        const w = s * fc * gk; if (!(w > 0)) continue;
        const j = jointOf(c, k); sum.set(j, (sum.get(j) ?? 0) + w);
      }
    }
    const top = [...sum].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 4), total = top.reduce((t, e) => t + e[1], 0);
    for (let k = 0; k < 4; k++) { J[i * 4 + k] = top[k]?.[0] ?? 0; Wt[i * 4 + k] = total > 0 ? (top[k]?.[1] ?? 0) / total : k === 0 ? 1 : 0; }
  }
  return { bones, joints: J, weights: Wt, tuning: { ...tuning }, baseJoint: base, dropped };
}

// ---------------------------------------------------------------------------------------------------------------------
// Colliders

/** A capsule on a skin joint's node: `offset` its head and `tail` its other end in that node's local frame (metres), `radius` metres. */
export interface SwingCollider {
  /** skin joint index */
  readonly joint: number;
  readonly offset: Vec3;
  readonly tail: Vec3;
  readonly radius: number;
}

/** The distance from p to a capsule's surface (negative inside), three-vrm's `VRMSpringBoneColliderShapeCapsule` maths. */
export function capsuleDistance(p: ArrayLike<number>, head: ArrayLike<number>, tail: ArrayLike<number>, radius: number): number {
  const ax = tail[0] - head[0], ay = tail[1] - head[1], az = tail[2] - head[2], L2 = ax * ax + ay * ay + az * az;
  let dx = p[0] - head[0], dy = p[1] - head[1], dz = p[2] - head[2];
  const dot = ax * dx + ay * dy + az * dz;
  if (dot <= 0) { /* nearest its head */ } else if (L2 <= dot) { dx -= ax; dy -= ay; dz -= az; } else { const f = dot / L2; dx -= ax * f; dy -= ay * f; dz -= az * f; }
  return Math.hypot(dx, dy, dz) - radius;
}

/**
 * At the bind pose, how far each bone that is a pair's TAIL (every bone but a chain's first) stands clear of the nearest
 * collider, less its head's `hitRadius` (`tuning.hitRadius`): negative, the spring pushes it out the moment it starts, and
 * the garment there bulges. Colliders carried to the world by S × IBM⁻¹ of their joints; radii as they are (three-vrm's
 * way). +Infinity for a chain's first bone (it never collides) or with no colliders.
 */
export function restClearance(rig: SwingRig, colliders: readonly SwingCollider[], S: ArrayLike<number>, inverseBinds: ArrayLike<number>): Float32Array {
  const caps = colliders.map((c) => { const M = bindWorldOf(S, inverseBinds, c.joint); return { head: m4point(M, c.offset), tail: m4point(M, c.tail), r: c.radius }; });
  return Float32Array.from(rig.bones, (b) => {
    if (b.link === 0) return Infinity;
    let best = Infinity;
    for (const c of caps) best = Math.min(best, capsuleDistance(b.world, c.head, c.tail, c.r) - rig.tuning.hitRadius);
    return best;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The file

/** The skin's inverse binds as the file holds them (float MAT4), or null where it has none (identity). */
function readInverseBinds(json: any, bin: Uint8Array, skin: any): Float32Array | null {
  if (skin.inverseBindMatrices === undefined) return null;
  const acc = json.accessors[skin.inverseBindMatrices];
  if (acc.componentType !== 5126 || acc.type !== 'MAT4') throw new Error('the skin\'s inverse binds are not float MAT4');
  if (acc.sparse) throw new Error('the skin\'s inverse binds are sparse');
  const view = json.bufferViews[acc.bufferView];
  if ((view.buffer ?? 0) !== 0 || view.extensions) throw new Error('the skin\'s inverse binds are not plain in buffer 0');
  const start = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0), stride = view.byteStride ?? 64, out = new Float32Array(acc.count * 16);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  for (let k = 0; k < acc.count; k++) for (let e = 0; e < 16; e++) out[k * 16 + e] = dv.getFloat32(start + k * stride + e * 4, true);
  return out;
}

const round = (x: number) => (Math.abs(x) < 1e-12 ? 0 : x);

/**
 * The garment's file with its swing bones (`rig`, from `swingRig` on the same points and joints): the bones as nodes at the
 * END of `nodes` (each a child of the parent joint's node or of the bone before it in its chain), appended to
 * `skins[0].joints` with their inverse binds after the file's own (a new accessor); every primitive's JOINTS_0 / WEIGHTS_0
 * replaced by the rig's (new accessors; the old ones are left in the file unused). Everything else -- morph targets,
 * pictures, animations (their channels name nodes by index, and no index before the bones moves) -- as it was. The springs
 * as `VRMC_springBone` 1.0 (in `extensionsUsed`, not required): one collider a `colliders` entry (a capsule on its joint's
 * node), one collider group of them all, one spring a chain (`${name}-chain-${c}`, its joints from its first link to its
 * tail, the tail with no numbers of its own); and the same as plain data in `asset.extras.ccbs.swing`, merged into what
 * `asset.extras.ccbs` holds. `opts.center`: a node for each spring's `center` (an ancestor of its first joint, e.g. her
 * skeleton's root) -- left out, the spec's world space. A file that has `VRMC_springBone` already is refused.
 */
export function addSwingBones(
  glb: Uint8Array, rig: SwingRig, input: { readonly S: Float32Array; readonly inverseBinds: Float32Array; readonly parentJoint: number },
  colliders: readonly SwingCollider[], name: string, opts: { readonly center?: number } = {},
): Uint8Array {
  const { json, bin } = parseGlb(glb);
  if (json.extensions?.VRMC_springBone) throw new Error('the file has VRMC_springBone already');
  const skin = json.skins?.[0];
  if (!skin) throw new Error('the file has no skin');
  const J0 = skin.joints.length;
  if (J0 * 16 !== input.inverseBinds.length) throw new Error(`the file's skin has ${J0} joints; ${input.inverseBinds.length / 16} inverse binds were given`);
  if (rig.baseJoint !== J0) throw new Error(`the rig was made for ${rig.baseJoint} joints; the file has ${J0}`);
  if (!(input.parentJoint >= 0 && input.parentJoint < J0)) throw new Error(`parent joint ${input.parentJoint} is not one of the skin's ${J0}`);
  for (const c of colliders) if (!(c.joint >= 0 && c.joint < J0)) throw new Error(`a collider's joint ${c.joint} is not one of the skin's ${J0}`);
  if (!rig.bones.length) throw new Error('the rig has no bones');
  const own = readInverseBinds(json, bin, skin);
  if (own) {
    let off = 0; for (let i = 0; i < own.length; i++) off = Math.max(off, Math.abs(own[i] - input.inverseBinds[i]));
    if (off > 1e-4) throw new Error(`the inverse binds given are not the file's (${off.toExponential(2)} apart)`);
  }
  const nodes: any[] = json.nodes, firstNew = nodes.length, total = J0 + rig.bones.length;
  for (let k = 0; k < rig.joints.length; k++) if (rig.joints[k] >= total) throw new Error(`a point names joint ${rig.joints[k]}; the skin will have ${total}`);

  // the bones' nodes
  const S = input.S, parentBind = bindWorldOf(S, input.inverseBinds, input.parentJoint), parentNode = skin.joints[input.parentJoint];
  const ibms = new Float32Array(rig.bones.length * 16), boneName = (b: SwingBone) => `${name}_swing_${b.chain}_${b.tail ? 'tail' : b.link}`;
  rig.bones.forEach((b, i) => {
    if (b.parent >= i) throw new Error('a bone comes before its parent');
    const P = m4translation(b.world), up = b.parent < 0 ? parentBind : m4translation(rig.bones[b.parent].world);
    const local = m4decompose(m4mul(m4invert(up), P));
    const scale = Math.max(1, ...local.s.map(Math.abs));
    if (local.off > 1e-6 * scale) throw new Error(`a bone's place under its parent is not translation, rotation and scale (${local.off.toExponential(2)} off)`);
    const node: any = { name: boneName(b), translation: local.t.map(round) };
    if (Math.abs(local.q[3] - 1) > 1e-12) node.rotation = local.q.map(round);
    if (local.s.some((s) => Math.abs(s - 1) > 1e-9)) node.scale = local.s.map(round);
    nodes.push(node);
    const parentIndex = b.parent < 0 ? parentNode : firstNew + b.parent, p = nodes[parentIndex];
    p.children = [...(p.children ?? []), firstNew + i];
    ibms.set(m4mul(m4invert(P), S), i * 16);
  });
  skin.joints = [...skin.joints, ...rig.bones.map((_, i) => firstNew + i)];

  // the new accessors, appended to buffer 0
  const pad = (k: number) => (k + 3) & ~3, parts: Uint8Array[] = [bin];
  let at = bin.length;
  const views: any[] = (json.bufferViews = json.bufferViews ?? []), accessors: any[] = (json.accessors = json.accessors ?? []);
  const add = (a: Float32Array | Uint16Array, type: 'MAT4' | 'VEC4', componentType: number, target?: number) => {
    const start = pad(at);
    if (start > at) parts.push(new Uint8Array(start - at));
    parts.push(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); at = start + a.byteLength;
    views.push({ buffer: 0, byteOffset: start, byteLength: a.byteLength, ...(target ? { target } : {}) });
    accessors.push({ bufferView: views.length - 1, componentType, count: a.length / (type === 'MAT4' ? 16 : 4), type });
    return accessors.length - 1;
  };
  const allIbm = new Float32Array(total * 16);
  if (own) allIbm.set(own, 0); else for (let k = 0; k < J0; k++) allIbm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], k * 16);
  allIbm.set(ibms, J0 * 16);
  skin.inverseBindMatrices = add(allIbm, 'MAT4', 5126);
  const n = rig.joints.length / 4;
  let jointsAcc = -1, weightsAcc = -1;
  for (const mesh of json.meshes ?? []) for (const prim of mesh.primitives ?? []) {
    if (prim.attributes?.JOINTS_0 === undefined) continue;
    const count = json.accessors[prim.attributes.POSITION].count;
    if (count !== n) throw new Error(`a primitive has ${count} points; the rig ${n}`);
    if (jointsAcc < 0) { jointsAcc = add(Uint16Array.from(rig.joints), 'VEC4', 5123, 34962); weightsAcc = add(Float32Array.from(rig.weights), 'VEC4', 5126, 34962); }
    prim.attributes.JOINTS_0 = jointsAcc; prim.attributes.WEIGHTS_0 = weightsAcc;
  }
  if (jointsAcc < 0) throw new Error('the file has no skinned primitive');

  // the springs
  const t = rig.tuning, gravityDir = [...SWING_GRAVITY_DIR], nodeOf = (i: number) => firstNew + i;
  const chains: { chain: number; bones: number[] }[] = [];
  rig.bones.forEach((b, i) => { if (b.link === 0) chains.push({ chain: b.chain, bones: [] }); chains[chains.length - 1].bones.push(i); });
  const springs = chains.map(({ chain, bones }) => ({
    name: `${name}-chain-${chain}`,
    joints: bones.map((i) => rig.bones[i].tail ? { node: nodeOf(i) } : { node: nodeOf(i), hitRadius: t.hitRadius, stiffness: t.stiffness, gravityPower: t.gravityPower, gravityDir, dragForce: t.dragForce }),
    ...(colliders.length ? { colliderGroups: [0] } : {}),
    ...(opts.center !== undefined ? { center: opts.center } : {}),
  }));
  const ext: any = { specVersion: '1.0', springs };
  if (colliders.length) {
    ext.colliders = colliders.map((c) => ({ node: skin.joints[c.joint], shape: { capsule: { offset: [...c.offset], radius: c.radius, tail: [...c.tail] } } }));
    ext.colliderGroups = [{ name: `${name}-legs`, colliders: colliders.map((_, k) => k) }];
  }
  json.extensions = { ...(json.extensions ?? {}), VRMC_springBone: ext };
  json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), 'VRMC_springBone'])];

  // the same, plain, for a tool set up from names and numbers
  const nameOfNode = (i: number) => nodes[i]?.name ?? `node${i}`;
  json.asset = json.asset ?? { version: '2.0' };
  const extras = (json.asset.extras = json.asset.extras ?? {});
  extras.ccbs = {
    ...(extras.ccbs ?? {}),
    swing: {
      format: 'ccbs-swing', version: 1, spec: 'VRMC_springBone 1.0', units: 'metres, radians', gravityDir,
      parent: nameOfNode(parentNode),
      tuning: { chains: t.chains, links: t.links, from: t.from, full: t.full, stiffness: t.stiffness, gravityPower: t.gravityPower, dragForce: t.dragForce, hitRadius: t.hitRadius },
      chains: chains.map(({ chain, bones }) => ({ name: `${name}-chain-${chain}`, chain, angle: rig.bones[bones[0]].angle, bones: bones.map((i) => nodes[nodeOf(i)].name), root: nodes[nodeOf(bones[0])].name, end: nodes[nodeOf(bones[bones.length - 1])].name })),
      dropped: [...rig.dropped],
      colliders: colliders.map((c) => ({ bone: nameOfNode(skin.joints[c.joint]), shape: 'capsule', offset: [...c.offset], tail: [...c.tail], radius: c.radius })),
      note: 'Each chain: its bones from root to end turn by its numbers; the end bone is only where the last one points (it is weighted with nothing). Offsets and tails in the bone\'s own frame; radii and hitRadius world metres, unscaled.',
    },
  };

  // the container
  const binLen = pad(at), binOut = new Uint8Array(binLen);
  { let p = 0; for (const x of parts) { binOut.set(x, p); p += x.length; } }
  if (json.buffers?.[0]) json.buffers[0].byteLength = binLen; else json.buffers = [{ byteLength: binLen }];
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json)), jsonLen = pad(jsonBytes.length);
  const size = 12 + 8 + jsonLen + 8 + binLen, out = new Uint8Array(size).fill(0x20, 20, 20 + jsonLen), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, size, true);
  dv.setUint32(12, jsonLen, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  const b = 20 + jsonLen;
  out.fill(0, b + 8, size);
  dv.setUint32(b, binLen, true); dv.setUint32(b + 4, 0x004e4942, true);
  out.set(binOut, b + 8);
  return out;
}
