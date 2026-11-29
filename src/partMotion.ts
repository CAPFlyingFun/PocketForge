// partMotion.ts
// ------------------------------------------------------------
// 🧍 IDLE MOTION, PART BY PART, on a live 3D model's own skeleton: the head
// nods and turns, the torso sways and twists, the hips shift, the arms swing,
// the legs shift the weight — each with its own amount and speed, so parts
// move at different paces (as games do), not the whole picture at once.
// Laid on its bones after its pose each frame, and taken off again before the
// next pose, so nothing builds up. The bones are found by role (the
// Character Builder's measureHuman), so any rigged human works: the
// builder's bodies, Meshy's, Mixamo's...
// ------------------------------------------------------------
import * as THREE from 'three';
import { readBindJoints } from './vendor/ccbs/HumanRigView';
import { measureHuman } from './vendor/ccbs/humanSkeleton';
import type { HumanJointName, HumanMeasure } from './vendor/ccbs/humanRig';
import type { IdleMotion, PartName } from './types';

/** What each part does, at amount 1 (degrees; GAME TUNING): turns about the body's own side (x), up (y) and forward (z) axes. */
const PART_MOVES: Record<Exclude<PartName, 'bounce'>, { joints: HumanJointName[]; x?: number; y?: number; z?: number; hz: number; mirror?: boolean }> = {
  head: { joints: ['head'], x: 7, y: 10, hz: 0.11 },
  torso: { joints: ['chest'], z: 4, y: 4, x: 2, hz: 0.14 },
  hips: { joints: ['pelvis'], z: 3, y: 3, hz: 0.12 },
  arms: { joints: ['shoulderL', 'shoulderR'], x: 7, z: 3, hz: 0.16, mirror: true },
  legs: { joints: ['hipL', 'hipR'], x: 4, z: 2, hz: 0.1, mirror: true },
};
export const PART_NAMES: { id: PartName; label: string; ccbsOnly?: boolean }[] = [
  { id: 'head', label: 'Head' },
  { id: 'torso', label: 'Torso' },
  { id: 'hips', label: 'Hips' },
  { id: 'arms', label: 'Arms' },
  { id: 'legs', label: 'Legs' },
  { id: 'bounce', label: 'Belly & breasts bounce', ccbsOnly: true },
];

/** Whether a look moves its parts (the 3D way) rather than its whole picture. */
export const movesParts = (m: IdleMotion | undefined): boolean => !!m && m.mode !== 'picture' && !!m.parts && Object.values(m.parts).some((p) => (p?.amount ?? 0) > 0);

export class PartMover {
  private bones: THREE.Bone[];
  private measure: HumanMeasure;
  private saved = new Map<THREE.Bone, THREE.Quaternion>();
  private q = new THREE.Quaternion();
  private parentQ = new THREE.Quaternion();
  private frameQ = new THREE.Quaternion();
  private axis = new THREE.Vector3();

  /** For this skinned mesh's skeleton (throws if it isn't a human's). */
  constructor(private skin: THREE.SkinnedMesh) {
    this.bones = skin.skeleton.bones;
    this.measure = measureHuman(readBindJoints(skin));
  }

  /** Put its bones back as its pose left them (before the next pose). */
  undo() {
    for (const [bone, q] of this.saved) bone.quaternion.copy(q);
    this.saved.clear();
  }

  /** Lay the parts' motion on its bones now (time in seconds, weight 0..1 as it stands still). */
  apply(m: IdleMotion | undefined, t: number, w: number) {
    this.undo();
    if (!m?.parts || w <= 0.001) return;
    // its body's frame: the skeleton root's parent (the model as turned in the scene)
    const root = this.bones[0]?.parent ?? this.skin;
    root.updateMatrixWorld(true);
    root.getWorldQuaternion(this.frameQ);
    const side = this.measure.leftSign;
    for (const [part, move] of Object.entries(PART_MOVES) as [Exclude<PartName, 'bounce'>, (typeof PART_MOVES)['head']][]) {
      const p = m.parts[part];
      const amount = (p?.amount ?? 0) * w;
      if (amount <= 0) continue;
      const T = 2 * Math.PI * t * move.hz * (p?.speed ?? 1) * (m.speed ?? 1);
      move.joints.forEach((name, k) => {
        const bone = this.bones[this.measure.joints[name]];
        if (!bone) return;
        const flip = move.mirror && k === 1 ? -1 : 1;
        const ph = move.mirror && k === 1 ? Math.PI : 0;
        const ax = (move.x ?? 0) * Math.sin(T * 1.0 + ph), ay = (move.y ?? 0) * Math.sin(T * 0.63 + 1.3), az = (move.z ?? 0) * Math.sin(T * 0.81 + 0.4 + ph) * flip * side;
        if (!this.saved.has(bone)) this.saved.set(bone, bone.quaternion.clone());
        // turn about the body's own axes: R in the body frame, carried into the bone's parent's frame
        (bone.parent ?? root).getWorldQuaternion(this.parentQ);
        for (const [deg, x, y, z] of [[ax, 1, 0, 0], [ay, 0, 1, 0], [az, 0, 0, 1]] as const) {
          if (!deg) continue;
          this.axis.set(x, y, z).applyQuaternion(this.frameQ).applyQuaternion(this.parentQ.clone().invert());
          this.q.setFromAxisAngle(this.axis, ((deg * amount) * Math.PI) / 180);
          bone.quaternion.premultiply(this.q);
        }
      });
    }
  }
}

/** Her skin among a model's skinned meshes: the one with the most points (a baby inside her has more bones, fewer points). */
export function mainSkin(root: THREE.Object3D): THREE.SkinnedMesh | null {
  let best: THREE.SkinnedMesh | null = null, most = 0;
  root.traverse((n) => {
    const s = n as THREE.SkinnedMesh;
    if (!s.isSkinnedMesh) return;
    const count = s.geometry.getAttribute('position')?.count ?? 0;
    if (count > most) { most = count; best = s; }
  });
  return best;
}
