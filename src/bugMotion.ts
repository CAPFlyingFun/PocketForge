// bugMotion.ts
// ------------------------------------------------------------
// 🐜 BUG MOTION: an insect's six legs or a spider's eight walked by the
// model's own skeleton, its antennae swaying, its jaws opening and snapping,
// its head scanning, its gaster bobbing and its wings beating -- all made up
// as it goes (procedural), so a model with no animations of its own walks.
//
// The skeleton is read by WHERE its bones are, not what they're called
// (auto-rigged bugs name everything Bone_0NN): the legs are the lowest bone
// tips, paired left and right and ranked front to back; the antennae the
// longest mirrored pair on the head; the jaws the mirrored pair reaching
// furthest forward; the head and the gaster the body chains in front of and
// behind the thorax. The method and its numbers are TRADDOMIUM's
// (src/fauna/rig.ts, motion.ts, gait.ts -- themselves after TCS); this is
// PocketForge's own, with eight legs added and every amount a slider.
//
// THE GAIT: legs move in two alternating sets -- for six, the tripod
// (front-left, middle-right, hind-left against the other three); for eight,
// the alternating tetrapod a spider walks (each leg against its neighbours
// and its mirror). A leg is carried forward on a raised cosine while its foot
// lifts on a half sine, then pushed back straight under the body. The steps
// count with DISTANCE walked, so a bug that slows doesn't moonwalk; standing,
// the legs only stir.
//
// Every bone is set each frame from its REST turn times a fresh turn (never
// added to last frame's), so nothing winds up.
// ------------------------------------------------------------
import * as THREE from 'three';
import type { BugMotion } from './types';

/** At 1 on its slider (radians; GAME TUNING, TRADDOMIUM's numbers). */
const LEG_SWING = 0.22;
const LEG_LIFT = 0.18;
const IDLE_STIR = 0.02;
const IDLE_RATE = 0.55;
const ANTENNA_SWAY = 0.15;
const ANTENNA_RATE = 0.7;
const ANTENNA_RATE_OTHER = 0.53;
const ANTENNA_WALK = 0.1;
const JAW_OPEN = 0.55;
const JAW_FEED = 0.18;
const JAW_FEED_S = 0.9;
const JAW_TWITCH = 0.03;
const JAW_BITE_S = 0.55;
const JAW_OPEN_FRACTION = 0.65;
const JAW_LEAD_S = 0.06;
const JAW_OPEN_TAU = 0.06;
const JAW_SNAP_TAU = 0.02;
const HEAD_SCAN = 0.06;
const HEAD_SCAN_RATE = 0.23;
const HEAD_BITE_DIP = 0.12;
const GASTER_BOB = 0.04;
const GASTER_BOB_RATE = 0.3;
const GASTER_STRIDE = 0.03;
const GASTER_BITE_CURL = -0.25;
const WING_BEAT = 0.5;
/** 🐊 A four-legged one's tail: how far each bone of it swings with the steps and standing (radians, graded to the tip:
 *  GAME TUNING by eye on the Sarcosuchus), and how far behind the one before it each bone swings (radians of the step). */
const TAIL_SWAY = 0.09;
const TAIL_IDLE = 0.03;
const TAIL_LAG = 0.6;
/** A folded wing's yaw off straight back (radians: the tips a little apart). */
const WING_FOLDED_YAW = 0.12;
/** Steps a second for each box-height a second it moves (GAME TUNING by eye: a worker ant's quick patter). */
const STEPS_PER_PACE = 1.1;
/** How far off the middle a bone may sit and still be body, as a share of the rig's width (TCS's line). */
const MEDIAN_BAND = 0.12;

/** What was found in a model's skeleton (bone names; the rests are read on each copy). */
export interface BugAnatomy {
  legs: { coxa: string; femur: string | null; side: number; rank: number; set: number; axis: THREE.Vector3; liftAxis: THREE.Vector3; reach: number }[];
  antennae: { bone: string; side: number; up: THREE.Vector3 }[];
  jaws: { bone: string; side: number; hinge: THREE.Vector3 }[];
  head: { bone: string; up: THREE.Vector3; x: THREE.Vector3 } | null;
  gaster: { bone: string; x: THREE.Vector3 } | null;
  wings: { bone: string; side: number; forward: THREE.Vector3; up: THREE.Vector3; restYaw: number }[];
  /** 🐊 A four-legged one's tail, from its hips to its tip (swayed side to side with its steps). */
  tail?: { bone: string; up: THREE.Vector3 }[];
}

/** A one-line summary for the editor: "6 legs · 2 antennae · 2 jaws · head · gaster · 4 wings". */
export function anatomyText(a: BugAnatomy | null): string {
  if (!a) return 'no skeleton found';
  const bits = [`${a.legs.length} legs`];
  if (a.antennae.length) bits.push(`${a.antennae.length} antennae`);
  if (a.jaws.length) bits.push(`${a.jaws.length} jaws`);
  if (a.head) bits.push('head');
  if (a.gaster) bits.push('gaster');
  if (a.wings.length) bits.push(`${a.wings.length} wings`);
  if (a.tail?.length) bits.push('tail');
  return bits.join(' · ');
}

const isBone = (n: THREE.Object3D): n is THREE.Bone => (n as THREE.Bone).isBone === true;
const kids = (b: THREE.Object3D) => b.children.filter(isBone);
const tipOf = (b: THREE.Bone): THREE.Bone => { let at = b; for (;;) { const k = kids(at); if (k.length !== 1) return at; at = k[0]; } };
const chainLength = (b: THREE.Bone) => { let sum = 0, at = b; for (;;) { const k = kids(at); if (k.length !== 1) return sum; sum += k[0].position.length(); at = k[0]; } };

/**
 * Read a model's skeleton (the template, standing as it was made). `legs`: 0 works it out (8 when
 * eight low tips pair four a side), or 6 / 8. Null when it has no skeleton with legs.
 */
export function findAnatomy(root: THREE.Object3D, legs: 0 | 4 | 6 | 8 = 0): BugAnatomy | null {
  root.updateMatrixWorld(true);
  const bones: THREE.Bone[] = [];
  root.traverse((n) => { if (isBone(n)) bones.push(n); });
  if (bones.length < 7) return null;
  // (in the model's own frame, whatever it hangs in)
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const rootQ = root.getWorldQuaternion(new THREE.Quaternion());
  const pos = new Map<THREE.Bone, THREE.Vector3>();
  const at = (b: THREE.Bone) => { let p = pos.get(b); if (!p) { p = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).applyMatrix4(inv); pos.set(b, p); } return p; };
  const tipAt = (b: THREE.Bone) => at(tipOf(b));
  /** A direction in the model's frame, in a bone's parent's frame (where its own turn is applied). */
  const inParent = (b: THREE.Bone, d: THREE.Vector3) => {
    const pq = (b.parent ?? root).getWorldQuaternion(new THREE.Quaternion());
    const rel = rootQ.clone().invert().multiply(pq); // parent's turn in the model's frame
    return d.clone().applyQuaternion(rel.invert()).normalize();
  };
  const box = new THREE.Box3();
  for (const b of bones) box.expandByPoint(at(b));
  const width = box.max.x - box.min.x, height = box.max.y - box.min.y;
  // its middle, left to right: the thorax's (the bone the legs join), or the skeleton's box's -- a box a hair off the
  // middle put both of a worker's jaws, a few hundredths apart, on one side
  const hub0 = (() => { let best: THREE.Bone | null = null, most = 1; for (const b of bones) { const k = kids(b).length; if (k > most) { most = k; best = b; } } return best; })();
  const centreX = hub0 ? at(hub0).x : (box.min.x + box.max.x) / 2;
  if (legs === 4) return fourLegs();

  /**
   * 🐊 FOUR LEGS (a croc, a lizard: asked for, never worked out). Toes branch off a foot and a tail can curl out to the
   * side and lie low, so it isn't the lowest tips: a leg is a branch leaving the body HIGH (over 40% of its height) that
   * reaches the GROUND (its lowest bone in the bottom 15%) out to the side -- the four reaching lowest, two a side. Its
   * steps go in diagonal pairs (front-left with back-right), as a croc walks; its tail is the branch reaching furthest back.
   */
  function fourLegs(): BugAnatomy | null {
    const lowest = (b: THREE.Bone) => { let best = b; const walk = (x: THREE.Bone) => { if (at(x).y < at(best).y) best = x; kids(x).forEach(walk); }; walk(b); return best; };
    // (a leg forks only at its foot -- its toes: a branch forking higher up is the body going on, to more legs)
    const forksHigh = (b: THREE.Bone): boolean => (kids(b).length > 1 && at(b).y > box.min.y + height * 0.15) || kids(b).some(forksHigh);
    const branches = bones.filter((h) => kids(h).length >= 2).flatMap((h) => kids(h)).map((b) => ({ b, foot: lowest(b) }))
      .filter((c) => at(c.b).y > box.min.y + height * 0.4 && at(c.foot).y < box.min.y + height * 0.15 && Math.abs(at(c.foot).x - centreX) > width * 0.1 && !forksHigh(c.b))
      .sort((p, q) => at(p.foot).y - at(q.foot).y)
      .slice(0, 4);
    if (branches.length < 4 || branches.filter((c) => at(c.foot).x >= centreX).length !== 2) return null;
    const legList: BugAnatomy['legs'] = branches.map(({ b: coxa, foot }) => {
      const p = at(foot), side = p.x >= centreX ? 1 : -1;
      const rank = branches.filter((o) => (at(o.foot).x >= centreX ? 1 : -1) === side && at(o.foot).z > p.z).length;
      const femurBone = kids(coxa)[0];
      const femur = femurBone && femurBone !== foot ? femurBone : null;
      let liftAxis = new THREE.Vector3(0, 0, side);
      if (femur) {
        const d = p.clone().sub(at(femur)); d.y = 0;
        liftAxis = d.lengthSq() > 1e-12 ? inParent(femur, d.normalize().cross(new THREE.Vector3(0, 1, 0))) : inParent(femur, liftAxis);
      }
      const hip = at(coxa), reach = Math.hypot(p.x - hip.x, p.z - hip.z) * root.getWorldScale(new THREE.Vector3()).x;
      return { coxa: coxa.name, femur: femur?.name ?? null, side, rank, set: ((side === 1 ? 1 : 0) + rank) % 2, axis: inParent(coxa, new THREE.Vector3(0, 1, 0)), liftAxis, reach };
    });
    // its tail: of the body's other branches, the chain whose end lies furthest back (and behind where it starts)
    const legRoots = new Set(branches.map((c) => c.b));
    const chain = (b: THREE.Bone) => { const out = [b]; let at2 = b; for (;;) { const k = kids(at2); if (k.length !== 1) return out; at2 = k[0]; out.push(at2); } };
    let tail: THREE.Bone[] = [];
    for (const h of bones) {
      if (kids(h).length < 2) continue;
      for (const b of kids(h)) {
        if (legRoots.has(b)) continue;
        const c = chain(b), end = at(c[c.length - 1]);
        if (c.length >= 3 && end.z < at(b).z && (!tail.length || end.z < at(tail[tail.length - 1]).z)) tail = c;
      }
    }
    return { legs: legList, antennae: [], jaws: [], head: null, gaster: null, wings: [], tail: tail.map((b) => ({ bone: b.name, up: inParent(b, new THREE.Vector3(0, 1, 0)) })) };
  }

  // ---- legs: the lowest tips ----
  const tips = bones.filter((b) => kids(b).length === 0).sort((a, b) => at(a).y - at(b).y);
  if (tips.length < 6) return null;
  let n = legs;
  if (!n) {
    // eight when the 7th and 8th lowest tips are as low as the feet and the eight split four a side
    const eight = tips.slice(0, 8);
    const band = height * 0.12;
    const low = eight.length === 8 && at(eight[7]).y - at(eight[0]).y < band;
    const left = eight.filter((t) => at(t).x >= centreX).length;
    n = low && left === 4 ? 8 : 6;
  }
  const feet = tips.slice(0, n);
  const hub = (() => { let best: THREE.Bone | null = null, most = 1; for (const b of bones) { const k = kids(b).length; if (k > most) { most = k; best = b; } } return best; })();
  const legList: BugAnatomy['legs'] = [];
  for (const foot of feet) {
    let coxa: THREE.Bone = foot;
    for (;;) { const up = coxa.parent; if (!up || !isBone(up) || kids(up).length > 1) break; coxa = up; }
    const p = at(foot);
    const side = p.x >= centreX ? 1 : -1;
    const rank = feet.filter((o) => (at(o).x >= centreX ? 1 : -1) === side && at(o).z > p.z).length;
    const femurBone = kids(coxa)[0];
    const femur = femurBone && femurBone !== foot ? femurBone : null;
    let liftAxis = new THREE.Vector3(0, 0, side);
    if (femur) {
      const d = at(foot).clone().sub(at(femur)); d.y = 0;
      liftAxis = d.lengthSq() > 1e-12 ? inParent(femur, d.normalize().cross(new THREE.Vector3(0, 1, 0))) : inParent(femur, liftAxis);
    }
    // how far its foot is from where it turns, seen from above (world units: the camera's)
    const hip = at(coxa), reach = Math.hypot(p.x - hip.x, p.z - hip.z) * root.getWorldScale(new THREE.Vector3()).x;
    legList.push({ coxa: coxa.name, femur: femur?.name ?? null, side, rank, set: ((side === 1 ? 1 : 0) + rank) % 2, axis: inParent(coxa, new THREE.Vector3(0, 1, 0)), liftAxis, reach });
  }
  const legTips = new Set(feet), coxae = new Set(legList.map((l) => l.coxa));

  // ---- mirrored pairs (TRADDOMIUM's mutual mirrors) ----
  const mirrorOf = (of: THREE.Bone, among: THREE.Bone[]) => {
    const p = tipAt(of); let best: THREE.Bone | null = null, score = Infinity;
    for (const o of among) {
      if (o === of) continue;
      const q = tipAt(o);
      if (Math.sign(q.x - centreX) === Math.sign(p.x - centreX) || q.x === centreX) continue;
      const s = Math.abs(Math.abs(q.x - centreX) - Math.abs(p.x - centreX)) / Math.max(1e-6, width) + Math.abs(q.y - p.y) / Math.max(1e-6, height) + Math.abs(q.z - p.z) / Math.max(1e-6, width);
      if (s < score) { score = s; best = o; }
    }
    return score < 0.5 ? best : null;
  };
  const pairsOf = (among: THREE.Bone[]) => {
    const out: [THREE.Bone, THREE.Bone][] = [], taken = new Set<THREE.Bone>();
    for (const a of among) {
      if (taken.has(a)) continue;
      const b = mirrorOf(a, among);
      if (!b || taken.has(b) || mirrorOf(b, among) !== a) continue;
      taken.add(a); taken.add(b); out.push([a, b]);
    }
    return out;
  };
  // the head's pairs: on every hub but the thorax, chains that aren't legs
  const headPairs: [THREE.Bone, THREE.Bone][] = [];
  for (const h of bones) {
    if (h === hub) continue;
    const k = kids(h).filter((b) => !legTips.has(tipOf(b)));
    if (k.length >= 2) headPairs.push(...pairsOf(k));
  }
  // antennae: the longest pair
  let ant: [THREE.Bone, THREE.Bone] | null = null, longest = -Infinity;
  for (const pr of headPairs) { const l = Math.min(chainLength(pr[0]), chainLength(pr[1])); if (l > longest) { longest = l; ant = pr; } }
  const antennae = (ant ?? []).map((b) => ({ bone: b.name, side: tipAt(b).x >= centreX ? 1 : -1, up: inParent(b, new THREE.Vector3(0, 1, 0)) }));
  // jaws: the pair (not the antennae) reaching furthest forward
  let jaw: [THREE.Bone, THREE.Bone] | null = null, front = -Infinity;
  for (const pr of headPairs) { if (pr === ant) continue; const z = tipAt(pr[0]).z + tipAt(pr[1]).z; if (z > front) { front = z; jaw = pr; } }
  const jaws = (jaw ?? []).map((b) => {
    const dir = tipAt(b).clone().sub(at(b)).normalize();
    const hinge = new THREE.Vector3(0, 1, 0).addScaledVector(dir, -dir.y);
    if (hinge.lengthSq() < 1e-9) hinge.set(0, 1, 0);
    return { bone: b.name, side: tipAt(b).x >= centreX ? 1 : -1, hinge: inParent(b, hinge.normalize()) };
  });
  // head and gaster: the thorax's middle chains, the one reaching forward and the one reaching back
  let head: BugAnatomy['head'] = null, gaster: BugAnatomy['gaster'] = null, wings: BugAnatomy['wings'] = [];
  if (hub) {
    const trunk = kids(hub).filter((b) => !coxae.has(b.name) && Math.abs(tipAt(b).x - centreX) <= width * MEDIAN_BAND).sort((a, b) => tipAt(b).z - tipAt(a).z);
    const hz = at(hub).z;
    if (trunk.length && tipAt(trunk[0]).z > hz) head = { bone: trunk[0].name, up: inParent(trunk[0], new THREE.Vector3(0, 1, 0)), x: inParent(trunk[0], new THREE.Vector3(1, 0, 0)) };
    const aft = trunk[trunk.length - 1];
    if (aft && aft !== trunk[0] && tipAt(aft).z < hz) gaster = { bone: aft.name, x: inParent(aft, new THREE.Vector3(1, 0, 0)) };
    // wings: mirrored pairs off the thorax, above it, not legs
    const hy = at(hub).y;
    const cands = kids(hub).filter((b) => !coxae.has(b.name) && Math.abs(tipAt(b).x - centreX) > width * MEDIAN_BAND && tipAt(b).y > hy);
    wings = pairsOf(cands).flat().map((b) => {
      // (the way it was made: its yaw from straight back, toward +X -- a wing made spread is ±1.5, one made folded about 0)
      const d = tipAt(b).clone().sub(at(b));
      return { bone: b.name, side: tipAt(b).x >= centreX ? 1 : -1, forward: inParent(b, new THREE.Vector3(0, 0, 1)), up: inParent(b, new THREE.Vector3(0, 1, 0)), restYaw: Math.atan2(d.x, -d.z) };
    });
  }
  return { legs: legList, antennae, jaws, head, gaster, wings };
}

/** 👣 How far a bug's body moves in one step cycle (model units): the mean foot's sweep on the ground -- its reach turned
 *  through twice its swing. (`legAmt`: its Leg swing slider, × its stride, × running's longer swing.) */
export function bugStride(legs: { reach: number }[], legAmt: number): number {
  if (!legs.length || legAmt <= 0) return 0;
  let sum = 0;
  for (const L of legs) sum += 2 * L.reach * Math.sin(Math.min(1.2, LEG_SWING * legAmt));
  return sum / legs.length;
}
/** 👣 A bug's natural step cycles a second walking and running (GAME TUNING: a worker ant's quick patter), and how much
 *  longer its swing is running. */
export const BUG_GAIT = { walkHz: 5, runHz: 8, runSwing: 1.3 };

/** What the game tells a bug each frame. */
export interface BugSignals {
  /** How fast it's moving, box-heights a second. */
  pace: number;
  /** How far it moved this frame, in the model's own units (what its feet must cover). */
  moved: number;
  /** Jaws held open 0..1; feeding; when it last bit (seconds, its own clock) and how many bites. */
  jaws: number;
  feeding: boolean;
  biteAt: number;
  bites: number;
  /** The game's clock. */
  now: number;
}

const _t = new THREE.Quaternion(), _t2 = new THREE.Quaternion();
const fract = (x: number) => x - Math.floor(x);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
/** (a number from two, the same every time: which jaw leads a bite) */
const hash01 = (a: number, b: number) => fract(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453);

/** One copy's bones, bound by name, with their rests, and its own moving state. */
export class BugMover {
  private legs: { coxa: THREE.Bone; femur: THREE.Bone | null; rest: THREE.Quaternion; femurRest: THREE.Quaternion; spec: BugAnatomy['legs'][number] }[] = [];
  private antennae: { bone: THREE.Bone; rest: THREE.Quaternion; spec: BugAnatomy['antennae'][number] }[] = [];
  private jaws: { bone: THREE.Bone; rest: THREE.Quaternion; spec: BugAnatomy['jaws'][number]; angle: number }[] = [];
  private head: { bone: THREE.Bone; rest: THREE.Quaternion; spec: NonNullable<BugAnatomy['head']> } | null = null;
  private gaster: { bone: THREE.Bone; rest: THREE.Quaternion; spec: NonNullable<BugAnatomy['gaster']> } | null = null;
  private wings: { bone: THREE.Bone; rest: THREE.Quaternion; spec: BugAnatomy['wings'][number] }[] = [];
  private tail: { bone: THREE.Bone; rest: THREE.Quaternion; up: THREE.Vector3 }[] = [];
  /** Steps walked (whole cycles), its own clock, how much it's walking (eased 0..1), its own phase. */
  private strides = 0;
  private alive = 0;
  private moving = 0;
  private biteLever = 0;
  private readonly phase = Math.random();

  constructor(copy: THREE.Object3D, a: BugAnatomy) {
    const get = (name: string) => copy.getObjectByName(name) as THREE.Bone | undefined;
    for (const spec of a.legs) {
      const coxa = get(spec.coxa); if (!coxa) continue;
      const femur = spec.femur ? get(spec.femur) ?? null : null;
      this.legs.push({ coxa, femur, rest: coxa.quaternion.clone(), femurRest: femur?.quaternion.clone() ?? new THREE.Quaternion(), spec });
    }
    for (const spec of a.antennae) { const bone = get(spec.bone); if (bone) this.antennae.push({ bone, rest: bone.quaternion.clone(), spec }); }
    for (const spec of a.jaws) { const bone = get(spec.bone); if (bone) this.jaws.push({ bone, rest: bone.quaternion.clone(), spec, angle: 0 }); }
    for (const spec of a.wings) { const bone = get(spec.bone); if (bone) this.wings.push({ bone, rest: bone.quaternion.clone(), spec }); }
    if (a.head) { const bone = get(a.head.bone); if (bone) this.head = { bone, rest: bone.quaternion.clone(), spec: a.head }; }
    if (a.gaster) { const bone = get(a.gaster.bone); if (bone) this.gaster = { bone, rest: bone.quaternion.clone(), spec: a.gaster }; }
    for (const t of a.tail ?? []) { const bone = get(t.bone); if (bone) this.tail.push({ bone, rest: bone.quaternion.clone(), up: t.up }); }
  }

  /** How far the body moves in one step cycle at this leg swing (model units). */
  private stepLength(legAmt: number) { return bugStride(this.legs.map((L) => L.spec), legAmt); }

  /** Pose it for this frame. */
  apply(m: BugMotion, s: BugSignals, dt: number) {
    const v = (x: number | undefined) => (x === undefined ? 1 : Math.max(0, x));
    const legAmt = v(m.stride), liftAmt = v(m.lift), cadence = v(m.cadence) || 1, antAmt = v(m.antennae), antRate = v(m.antennaSpeed) || 1;
    const jawAmt = v(m.jaws), headAmt = v(m.head), gasterAmt = v(m.gaster), wingAmt = m.wings ?? 0, wingRate = v(m.wingSpeed) || 1;
    this.alive += dt;
    const walking = s.pace > 0.03 ? 1 : 0;
    this.moving += (walking - this.moving) * Math.min(1, dt * 8);
    // 👣 steps by the GROUND covered: a foot on the ground sweeps its reach through twice its swing, and the body moves
    // that far each step -- so the feet stay planted (no skating) at any speed. (Step speed ×1 is that; more or less on top.)
    const sweep = this.stepLength(legAmt);
    this.strides += sweep > 1e-9 && s.moved > 0 ? s.moved / sweep : s.pace * STEPS_PER_PACE * cadence * dt;
    const mv = this.moving, ph = this.phase;
    // ---- legs ----
    const cycle = fract(this.strides + ph);
    const stir = (this.alive * IDLE_RATE + ph) * Math.PI * 2;
    for (const L of this.legs) {
      const leg = fract(cycle + (L.spec.set === 0 ? 0 : 0.5));
      // forward on a raised cosine (in the air), back in a straight line (on the ground)
      const pro = leg < 0.5 ? -Math.cos(Math.PI * (leg / 0.5)) : 1 - 2 * ((leg - 0.5) / 0.5);
      const walk = -L.spec.side * pro * LEG_SWING * legAmt * mv;
      const rest = Math.sin(stir + L.spec.set * Math.PI + L.spec.rank) * IDLE_STIR * legAmt * (1 - mv);
      _t.setFromAxisAngle(L.spec.axis, walk + rest);
      L.coxa.quaternion.copy(_t).multiply(L.rest);
      if (L.femur) {
        const lift = leg < 0.5 ? Math.sin(Math.PI * (leg / 0.5)) : 0;
        _t.setFromAxisAngle(L.spec.liftAxis, lift * LEG_LIFT * liftAmt * mv);
        L.femur.quaternion.copy(_t).multiply(L.femurRest);
      }
    }
    // ---- 🐊 a tail: a wave down it with the steps, a slow sweep standing (its Gaster slider) ----
    this.tail.forEach((T, i) => {
      const k = (i + 1) / this.tail.length;
      const walk = Math.sin((this.strides + ph) * Math.PI * 2 - i * TAIL_LAG) * TAIL_SWAY * k * mv;
      const idle = Math.sin((this.alive * 0.35 + ph) * Math.PI * 2 - i * TAIL_LAG) * TAIL_IDLE * k * (1 - mv);
      _t.setFromAxisAngle(T.up, (walk + idle) * gasterAmt);
      T.bone.quaternion.copy(_t).multiply(T.rest);
    });
    // ---- antennae: a slow wander standing, a tap with the steps walking ----
    for (const A of this.antennae) {
      const rate = (A.spec.side > 0 ? ANTENNA_RATE : ANTENNA_RATE_OTHER) * antRate;
      const wander = Math.sin((this.alive * rate + ph) * Math.PI * 2 + A.spec.side) * ANTENNA_SWAY * (1 - mv);
      const tap = Math.sin((this.strides + ph + 0.25 * A.spec.side) * Math.PI * 2) * ANTENNA_WALK * mv;
      _t.setFromAxisAngle(A.spec.up, A.spec.side * (wander + tap) * antAmt);
      A.bone.quaternion.copy(_t).multiply(A.rest);
    }
    // ---- jaws: each its own ----
    const since = s.now - s.biteAt;
    const biting = since >= 0 && since < JAW_BITE_S;
    this.biteLever += ((biting ? 1 : 0) - this.biteLever) * Math.min(1, dt * 10);
    const lagging = hash01(ph, s.bites) < 0.5 ? 0 : 1;
    const lead = JAW_LEAD_S * (0.5 + 0.5 * hash01(s.bites, ph));
    this.jaws.forEach((J, i) => {
      const gape = JAW_OPEN * (0.85 + 0.15 * hash01(ph + i, s.bites));
      const t = since - (i === lagging ? lead : 0);
      const opening = JAW_OPEN_FRACTION * JAW_BITE_S;
      const bite = biting && t >= 0 && t < opening ? gape * 0.5 * (1 - Math.cos((t / opening) * Math.PI)) : 0;
      const f = fract(this.alive / JAW_FEED_S + ph + 0.5 * i);
      const feed = s.feeding ? (f < 0.5 ? Math.sin(f * 2 * Math.PI) : 0) * JAW_FEED * (1 - mv) : 0;
      const twitch = (0.5 + 0.5 * Math.sin((this.alive * (i ? 0.43 : 0.31) + ph + 0.37 * i) * Math.PI * 2)) * JAW_TWITCH * (1 - mv);
      const target = clamp(Math.max(bite, feed, twitch, s.jaws * JAW_OPEN), 0, JAW_OPEN);
      const tau = target > J.angle ? JAW_OPEN_TAU : JAW_SNAP_TAU;
      J.angle = clamp(J.angle + (target - J.angle) * (1 - Math.exp(-dt / tau)), 0, JAW_OPEN);
      _t.setFromAxisAngle(J.spec.hinge, J.spec.side * J.angle * jawAmt);
      J.bone.quaternion.copy(_t).multiply(J.rest);
    });
    // ---- head: scans standing, dips on a bite ----
    if (this.head) {
      const H = this.head;
      _t.setFromAxisAngle(H.spec.up, Math.sin((this.alive * HEAD_SCAN_RATE + ph) * Math.PI * 2) * HEAD_SCAN * (1 - mv) * headAmt);
      _t2.setFromAxisAngle(H.spec.x, this.biteLever * HEAD_BITE_DIP * headAmt);
      H.bone.quaternion.copy(_t).multiply(_t2).multiply(H.rest);
    }
    // ---- gaster: bobs standing, bounces with the steps, curls under on a bite ----
    if (this.gaster) {
      const G = this.gaster;
      const pitch = (this.biteLever * GASTER_BITE_CURL
        + Math.sin((this.alive * GASTER_BOB_RATE + ph) * Math.PI * 2) * GASTER_BOB * (1 - mv)
        + Math.sin((this.strides + ph) * Math.PI * 4) * GASTER_STRIDE * mv) * gasterAmt;
      _t.setFromAxisAngle(G.spec.x, pitch);
      G.bone.quaternion.copy(_t).multiply(G.rest);
    }
    // ---- wings: folded back along it (Wings fold), or spread and beating (Wings beat) ----
    const fold = wingAmt > 0 ? 0 : m.fold === undefined ? 1 : clamp(m.fold, 0, 1);
    for (const W of this.wings) {
      // folded: turned about its up from the yaw it was made at to just off straight back (tips a little apart)
      const want = Math.sign(W.spec.restYaw || W.spec.side) * WING_FOLDED_YAW;
      _t.setFromAxisAngle(W.spec.up, (W.spec.restYaw - want) * fold);
      const beat = wingAmt > 0 ? Math.sin(this.alive * Math.PI * 2 * 12 * wingRate) * WING_BEAT * wingAmt : 0;
      _t2.setFromAxisAngle(W.spec.forward, W.spec.side * beat);
      W.bone.quaternion.copy(_t2).multiply(_t).multiply(W.rest);
    }
  }
}
