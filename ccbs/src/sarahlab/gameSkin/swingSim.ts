/**
 * A SPRING-BONE SIMULATION OF THE VRMC_springBone KIND, FOR CHECKING ALONE (pure maths; deterministic).
 *
 * The dressed files carry swing bones and their numbers (`swingBones.ts`); a GAME swings them with its own tool (three-vrm's
 * VRMSpringBoneManager, Godot's). This is the same algorithm in a few lines so the lead can see, in the room and in tests,
 * what those numbers do: the spec's reference algorithm (VRMC_springBone 1.0, "SpringBone Algorithm", non-normative) as
 * three-vrm's `VRMSpringBoneJoint.update` writes it, joint by joint from the root down:
 *   - the bone's rest frame now: its parent's world now × its initial local matrix (`initWorld`); its head there;
 *   - Verlet: next tail = current tail + (current − previous) × (1 − dragForce)
 *                         + its rest axis carried into the world by `initWorld` × stiffness × dt
 *                         + gravityDir × gravityPower × dt,
 *     put back at its length from its head;
 *   - each collider (sphere or capsule, three-vrm's maths): a tail nearer than radius + hitRadius is pushed out along the
 *     way from the collider to it and put back at its length;
 *   - the bone turned so its axis points at the tail: node rotation = initial rotation × the shortest turn from its rest
 *     axis to the tail's way in its rest frame.
 * In world space (no `center`), as the files leave it. Nothing in the files depends on this module.
 * Like three-vrm's, its stiffness and gravity are a push of k·dt and g·dt a step: what they do depends on the step (the
 * numbers in `swingBones.ts` were MEASURED at 60 steps a second). And like it, a collider is met in ONE pass -- pushed out,
 * then put back at its length -- which can carry a tail back in: MEASURED, a skirt's chain jolted into the leg beside it
 * loses up to 3.5 mm of its 2 cm hit radius and is never inside the leg; driven straight into a leg by a sideways gravity
 * three times its stiffness's pull, it is left 16 mm inside (a game's would be too).
 */
import { capsuleDistance, m4compose, m4decompose, m4dir, m4invert, m4mul, m4point, m4translation, qFromUnitVectors, qmul, SWING_GRAVITY_DIR, type SwingTuning, type Vec3 } from './swingBones';

/** A capsule in the world: its two ends and its radius (a sphere: both ends one point). */
export interface WorldCapsule { readonly head: Vec3; readonly tail: Vec3; readonly radius: number }

/** A bone as the simulation needs it (`SwingRig.bones` has these): its world place at the bind pose, unturned, and its parent (-1: the parent joint). */
export interface SwingSimBone { readonly world: readonly number[]; readonly parent: number }

export interface SwingSim {
  /** One step of `dt` seconds with the parent joint's world matrix now (column-major) and the colliders now (left out: the bind's, carried by the parent). Each bone's world place now, 3 a bone. */
  step(dt: number, parentWorld: ArrayLike<number>, colliders?: readonly WorldCapsule[]): Float32Array;
  /** Each bone's world place now, 3 a bone. */
  positions(): Float32Array;
  /** Each bone's world matrix now, 16 a bone. */
  worlds(): Float32Array;
  /** Each bone's node rotation to set now (x, y, z, w), in its parent's frame: its initial rotation × `turns()`'s. A tail keeps its initial rotation. */
  localRotations(): Float32Array;
  /** Each bone's turn from its rest axis to where its tail is now, in its own rest frame (x, y, z, w); none for a tail. */
  turns(): Float32Array;
  /** Back to rest under the parent's world matrix (its tails still). */
  reset(parentWorld: ArrayLike<number>): void;
}

/** A collider of a joint's node (offset and tail in its local frame) in the world, given that joint's world matrix: radius as it is (three-vrm's way). */
export function capsuleInWorld(c: { readonly offset: ArrayLike<number>; readonly tail: ArrayLike<number>; readonly radius: number }, jointWorld: ArrayLike<number>): WorldCapsule {
  return { head: m4point(jointWorld, c.offset), tail: m4point(jointWorld, c.tail), radius: c.radius };
}

/**
 * A simulation of the rig's chains: `bones` in order, each after its parent (`SwingRig.bones`); `parentBind` the parent
 * joint's world matrix at the bind pose (`bindWorldOf`); `colliders` at the bind pose (the default for `step`, carried by the
 * parent). A bone with a child turns; a bone with none (a chain's tail) is only where its parent points.
 */
export function createSwingSim(
  rig: { readonly bones: readonly SwingSimBone[] },
  tuning: Pick<SwingTuning, 'stiffness' | 'gravityPower' | 'dragForce' | 'hitRadius'>,
  parentBind: ArrayLike<number>,
  colliders: readonly WorldCapsule[] = [],
  gravityDir: ArrayLike<number> = SWING_GRAVITY_DIR,
): SwingSim {
  const bones = rig.bones, n = bones.length;
  const bindParent = Float64Array.from(parentBind as ArrayLike<number>), bindParentInv = m4invert(bindParent);
  const g = (() => { const l = Math.hypot(gravityDir[0], gravityDir[1], gravityDir[2]) || 1; return [gravityDir[0] / l, gravityDir[1] / l, gravityDir[2] / l]; })();
  // each bone's initial local matrix, taken apart, and its child
  const localT: Vec3[] = [], localQ: [number, number, number, number][] = [], localS: Vec3[] = [], initLocal: Float64Array[] = [];
  const child = new Int32Array(n).fill(-1);
  bones.forEach((b, i) => {
    if (!(b.parent < i)) throw new Error('createSwingSim: a bone comes before its parent');
    if (b.parent >= 0) { if (child[b.parent] >= 0) throw new Error('createSwingSim: a bone with two children (chains do not branch)'); child[b.parent] = i; }
    const up = b.parent < 0 ? bindParent : m4translation(bones[b.parent].world);
    const L = m4mul(m4invert(up), m4translation(b.world)), d = m4decompose(L);
    initLocal.push(L); localT.push(d.t); localQ.push(d.q); localS.push(d.s);
  });
  // a turning bone's child's place in its frame, its rest axis there
  const childLocal: (Vec3 | null)[] = bones.map((b, i) => child[i] < 0 ? null : [bones[child[i]].world[0] - b.world[0], bones[child[i]].world[1] - b.world[1], bones[child[i]].world[2] - b.world[2]]);
  const axis: (Vec3 | null)[] = childLocal.map((c) => { if (!c) return null; const l = Math.hypot(c[0], c[1], c[2]); if (!(l > 0)) throw new Error('createSwingSim: a bone on its child'); return [c[0] / l, c[1] / l, c[2] / l]; });
  const world: Float64Array[] = new Array(n), cur = new Float64Array(n * 3), prev = new Float64Array(n * 3), turn = new Float64Array(n * 4);
  const parentOf = (i: number, parentWorld: ArrayLike<number>) => bones[i].parent < 0 ? parentWorld : world[bones[i].parent];

  const reset = (parentWorld: ArrayLike<number>) => {
    for (let i = 0; i < n; i++) {
      world[i] = m4mul(parentOf(i, parentWorld), initLocal[i]);
      turn.set([0, 0, 0, 1], i * 4);
      if (childLocal[i]) { const p = m4point(world[i], childLocal[i]!); cur.set(p, i * 3); prev.set(p, i * 3); }
    }
  };
  reset(bindParent);

  const positions = () => { const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) { o[i * 3] = world[i][12]; o[i * 3 + 1] = world[i][13]; o[i * 3 + 2] = world[i][14]; } return o; };

  const step = (dt: number, parentWorld: ArrayLike<number>, now?: readonly WorldCapsule[]) => {
    if (!(dt > 0)) return positions();
    const carry = m4mul(parentWorld, bindParentInv);
    const caps = now ?? colliders.map((c) => ({ head: m4point(carry, c.head), tail: m4point(carry, c.tail), radius: c.radius }));
    const drag = 1 - tuning.dragForce, kdt = tuning.stiffness * dt, gdt = tuning.gravityPower * dt;
    for (let i = 0; i < n; i++) {
      const P = parentOf(i, parentWorld), initWorld = m4mul(P, initLocal[i]);
      if (!childLocal[i]) { world[i] = initWorld; continue; }
      const hx = initWorld[12], hy = initWorld[13], hz = initWorld[14];
      const span = m4dir(initWorld, childLocal[i]!), len = Math.hypot(span[0], span[1], span[2]);
      const ax = m4dir(initWorld, axis[i]!), al = Math.hypot(ax[0], ax[1], ax[2]) || 1;
      const c = [cur[i * 3], cur[i * 3 + 1], cur[i * 3 + 2]];
      let nx = c[0] + (c[0] - prev[i * 3]) * drag + (ax[0] / al) * kdt + g[0] * gdt;
      let ny = c[1] + (c[1] - prev[i * 3 + 1]) * drag + (ax[1] / al) * kdt + g[1] * gdt;
      let nz = c[2] + (c[2] - prev[i * 3 + 2]) * drag + (ax[2] / al) * kdt + g[2] * gdt;
      const toLength = () => { const dx = nx - hx, dy = ny - hy, dz = nz - hz, l = Math.hypot(dx, dy, dz) || 1; nx = hx + (dx / l) * len; ny = hy + (dy / l) * len; nz = hz + (dz / l) * len; };
      toLength();
      for (const cap of caps) {
        // (three-vrm: the way from the capsule's nearest point to the tail, and how far inside)
        const tx = cap.tail[0] - cap.head[0], ty = cap.tail[1] - cap.head[1], tz = cap.tail[2] - cap.head[2], L2 = tx * tx + ty * ty + tz * tz;
        let dx = nx - cap.head[0], dy = ny - cap.head[1], dz = nz - cap.head[2];
        const dot = tx * dx + ty * dy + tz * dz;
        if (dot <= 0) { /* its head */ } else if (L2 <= dot) { dx -= tx; dy -= ty; dz -= tz; } else { const f = dot / L2; dx -= tx * f; dy -= ty * f; dz -= tz * f; }
        const l = Math.hypot(dx, dy, dz), dist = l - cap.radius - tuning.hitRadius;
        if (dist < 0 && l > 0) { nx -= (dx / l) * dist; ny -= (dy / l) * dist; nz -= (dz / l) * dist; toLength(); }
      }
      prev[i * 3] = c[0]; prev[i * 3 + 1] = c[1]; prev[i * 3 + 2] = c[2];
      cur[i * 3] = nx; cur[i * 3 + 1] = ny; cur[i * 3 + 2] = nz;
      const to = m4point(m4invert(initWorld), [nx, ny, nz]), tl = Math.hypot(to[0], to[1], to[2]) || 1;
      const q = qFromUnitVectors(axis[i]!, [to[0] / tl, to[1] / tl, to[2] / tl]);
      turn.set(q, i * 4);
      world[i] = m4mul(P, m4compose(localT[i], qmul(localQ[i], q), localS[i]));
    }
    return positions();
  };

  return {
    step,
    positions,
    worlds: () => { const o = new Float32Array(n * 16); world.forEach((m, i) => o.set(m, i * 16)); return o; },
    localRotations: () => { const o = new Float32Array(n * 4); for (let i = 0; i < n; i++) o.set(qmul(localQ[i], turn.subarray(i * 4, i * 4 + 4)), i * 4); return o; },
    turns: () => Float32Array.from(turn),
    reset,
  };
}

/** How far a point is from a capsule's surface (negative inside): for a check of the tails against the colliders. */
export function distanceToCapsule(p: ArrayLike<number>, c: WorldCapsule): number {
  return capsuleDistance(p, c.head, c.tail, c.radius);
}
