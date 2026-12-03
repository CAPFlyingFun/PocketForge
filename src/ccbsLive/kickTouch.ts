// ============================================================================
// kickTouch.ts -- 🫀✋ HER HAND TO HER BABY'S KICK, AND SOMETIMES A LOOK DOWN
// (Joshua, 2026-12-02: "like in GDM, her hand will naturally go on it, and
// sometimes look down at it").
//
// Galaxy Defenders' way (its bellyTouch.ts), with its numbers, on a builder body
// drawn by PocketForge (its live body on: ccbsLive/liveBody.ts gives the kicks):
//   1. NOT EVERY KICK, BY HER MOOD: RELAXED (standing still) every kick calls a
//      hand, BALANCED (walking) half of them, BUSY (running) 30 %. The game may
//      set the mood (self.kickMood) or leave it to what she is doing.
//   2. NOT AT ONCE: she notices, then reaches 3-7 s after the kick.
//   3. WHICH HAND: the one on the kick's side (a kick in her middle: either);
//      a third of the time BOTH, the other one opposite the kick round her belly.
//   4. IT RESTS there 3-7 s, her palm on her skin, her fingers carrying on from
//      her forearm so her wrist stays nearly straight (on her side they point
//      forward, round her belly).
//   5. SHE LOOKS sometimes (relaxed 75 %, balanced and busy 50 % of the
//      touches; never running): 2-3 s after her hand lands her head goes down
//      to it over 1 s, stays 0.5 s and comes back up over 1 s, and her hands
//      let go as it comes up.
//   6. Then 1.5 s before another kick can call a hand.
// A kick her hand can't reach cleanly (far round her side, under her belly) is
// touched at the nearest spot on her belly that it can (GDM's "A").
//
// HOW IT IS POSED: the builder's own pose maker (`bodyAngles.poseAngles`) puts
// her PALM'S MIDDLE at the spot, turned so, her elbow out and back -- the arm
// as the builder's pose library reaches for her own body. The reach is worked
// out where her collarbone's frame is AT ITS BIND and handed to the arm as it
// is carried by her posed chest, so it lands on the spot as her stand or walk
// poses her. Her arm and her head are eased from her own pose to it and back:
// her other joints are her stand or walk as they were.
//
// Her belly is measured from her own skin as it is drawn (an egg: GDM's
// `fitBelly`), and a spot is laid onto her skin's outermost points there.
// Every number marked GAME TUNING is GDM's (Joshua's) unless it says not.
// ============================================================================
import * as THREE from 'three';
import { bodyFrame, poseAngles, poseChain, qConj, qRotate, writeTurn, type ArmAngles, type BodyAngles } from '@ccbs/actor/bodyAngles';
import { newJointTurn, type BindJoint, type HumanMeasure, type JointTurn, type MutableJointTurn } from '../vendor/ccbs/humanRig';

export type KickMood = 'relaxed' | 'balanced' | 'busy';

/** HOW SHE TAKES A KICK BY HER MOOD (GDM's KICK_REACTION, GAME TUNING): the share of kicks that call a hand, and of those
 *  touches the share on which she looks down at it. */
export const KICK_REACTION: Readonly<Record<KickMood, { readonly reach: number; readonly look: number }>> = {
  relaxed: { reach: 1, look: 0.75 },
  balanced: { reach: 0.5, look: 0.5 },
  busy: { reach: 0.3, look: 0.5 },
};

/** GAME TUNING (seconds, metres, radians): GDM's BELLY_TOUCH, and PocketForge's own where it says so. */
export const KICK_TOUCH = {
  waitLeast: 3, waitMost: 7,
  restLeast: 3, restMost: 7,
  lookAfterLeast: 2, lookAfterMost: 3,
  lookDown: 1, lookHold: 0.5, lookUp: 1,
  bothChance: 1 / 3,
  oppositeSpread: (25 * Math.PI) / 180,
  /** Her arm's way to the spot and back, seconds (PocketForge's: GDM's arm reaches by its own speed). */
  reachSeconds: 0.9,
  letGoSeconds: 0.8,
  restSeconds: 1.5,
  /** How far round her side a hand is laid (75 degrees from her front), and how low under her belly's middle. */
  roundMost: 1.3,
  upLeast: -0.45,
  /** ...and how high up it (PocketForge's: under her bust), and how far a hand may cross to her other side. */
  upMost: 0.6,
  crossMost: 0.35,
  /** A kick this near her middle may be touched by either hand (radians round from her front; PocketForge's). */
  middle: 0.12,
  /** On her side her fingers turn from the line of her arm toward her front from here to here (sines, GDM's). */
  sideFrom: 0.5,
  sideFull: 0.85,
  /** Her palm's middle (the middle of her hand's thickness) this far out of her skin: half a palm (GDM's palmThick
   *  16 mm) and its 2 mm gap. */
  palmOff: 0.018,
  /** Her fingers' curl round her belly, 0 straight .. 1 a loose fist (PocketForge's: a belly's curve under a hand). */
  fingers: 0.2,
  /** Her fingers turned in toward her middle from the line they carry on (GDM's 0.35), and how many times her arm is
   *  solved again to carry them on from her forearm (PocketForge's). */
  turnIn: 0.35,
  /** Her elbow: so many places tried round the line from her shoulder to her wrist; how much nearer the builder's own
   *  (out, down and back) is worth; and how far it keeps out of her belly and her body, metres (PocketForge's). */
  elbowTries: 24,
  elbowUsual: 0.8,
  /** Her hand rolled about its length, its thumb's edge lifted off her skin, radians (PocketForge's: 18 degrees). */
  thumbLift: (18 * Math.PI) / 180,
  /** ...and on her side, how much a forearm coming forward round her belly is worth (PocketForge's). */
  sideForward: 0.6,
  elbowClear: 0.03,
  /** SKIN TO SKIN (Joshua, 2026-12-03: "a hand will automatically stop maybe like 1cm or 5mm from the belly… the distance
   *  is skin to skin, not bone to skin"): her hand's own skin kept this far off her belly's skin, metres (GAME TUNING). Her
   *  hand is laid by where its bones put her palm's middle; the gap between the two skins is measured each frame on her
   *  skin as it is drawn, and her hand lifted off (or let down onto) her belly by what it is out by, so much a frame. */
  skinGap: 0.005,
  /** The most her hand is lifted off, or let down onto, the place its bones lay it, metres; and the most a frame. */
  liftMost: 0.06, liftLeast: -0.012, liftStep: 0.003,
  /** Her fingers straightened (less curl) a frame while they are the part of her hand too near her belly, and curled
   *  back toward their own while they are well clear (+4 mm); the least curl (a little bent back). */
  curlStep: 0.06, curlBack: 0.02, curlLeast: -0.15,
  /** Her belly's skin looked at round her hand: within this of the spot (metres), on a grid of cells this wide. */
  skinNear: 0.14, skinCell: 0.012,
  /** Her look: her neck's bend down toward her hand and its turn to it, shares of the way (PocketForge's), and the most. */
  lookFlexShare: 0.75, lookFlexMost: 40,
  lookTurnShare: 0.6, lookTurnMost: 35,
} as const;

/** Her belly as an egg in her rest frame (metres: x her left, y up from the floor, z the way she faces). */
interface Egg { cx: number; cy: number; cz: number; rx: number; ry: number; rz: number }
/** A hand's place on her: its side, the spot on her skin and the way out of her there (her rest frame). */
interface Touch { side: 'L' | 'R'; spot: THREE.Vector3; out: THREE.Vector3; near: Uint32Array }

type V = [number, number, number];
/** A geometry attribute as three reads it (a packed one too). */
type Attr = Pick<THREE.BufferAttribute, 'count' | 'getX' | 'getY' | 'getZ' | 'getComponent'>;
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crossV = (a: readonly number[], b: readonly number[]): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

export class KickTouch {
  /** Her bind's units to her rest frame (metres) and back, and bind units a metre. */
  private readonly toRest: THREE.Matrix4;
  private readonly toBind: THREE.Matrix4;
  private readonly upm: number;
  private egg: Egg | null = null;
  /** The bone that carries most of her belly's front (its spot is carried by it as she is posed). */
  private carry = -1;
  /** Her trunk's front points (her rest frame, metres): a spot is laid onto the outermost of them. */
  private front = new Float32Array(0);

  private phase: 'idle' | 'wait' | 'reach' | 'rest' | 'letgo' = 'idle';
  private timer = 0;
  private cooldown = 0;
  /** Her arm's way there (0 her own pose .. 1 on her belly), linear: eased when posed. */
  private armT = 0;
  private hands: Touch[] = [];
  private readonly kickAt = new THREE.Vector3();
  private readonly kickOut = new THREE.Vector3();
  /** Her look: planned, when it starts (seconds after her hand lands), and how far along it is (-1: none). */
  private lookPlanned = false;
  private lookStart = 0;
  private landed = 0;
  private lookT = -1;
  private lookOK = true;

  /** ✋ Skin to skin: each hand lifted off the place its bones lay it (metres), its fingers' curl now, and what was last
   *  measured (metres between her hand's skin and her belly's, the least: -1 none yet) -- for a probe. */
  private readonly lift = { L: 0.004, R: 0.004 };
  private readonly curl = { L: KICK_TOUCH.fingers as number, R: KICK_TOUCH.fingers as number };
  readonly clear = { L: -1, R: -1 };
  /** Her skin's points that are her hand's (each side), which of them her fingers', and her belly's front (indices). */
  private handVerts: { L: Uint32Array; R: Uint32Array } = { L: new Uint32Array(0), R: new Uint32Array(0) };
  private fingerVert = new Uint8Array(0);
  private bellyVerts = new Uint32Array(0);

  private readonly touchTurns: MutableJointTurn[] = [];
  private readonly mixed: MutableJointTurn[] = [];

  constructor(private readonly measure: HumanMeasure, private readonly bind: readonly BindJoint[], meshToRest: THREE.Matrix4) {
    this.toRest = meshToRest.clone();
    this.toBind = meshToRest.clone().invert();
    const e = this.toRest.elements;
    this.upm = 1 / Math.max(1e-9, Math.hypot(e[0], e[1], e[2]));
  }

  /** How many of her hands are on her belly (or on their way), and whether she is looking down at one. */
  get touching(): number { return this.armT > 0 ? this.hands.length : 0; }
  get looking(): boolean { return this.lookT >= 0; }

  /** A bind joint in her rest frame (metres). */
  private restOf(joint: number, out = new THREE.Vector3()) { const b = this.bind[joint]; return out.set(b.x, b.y, b.z).applyMatrix4(this.toRest); }

  /**
   * HER SHAPE: her drawn skin's points (her mesh's units, her shapes in them) and the bones that carry each, as her
   * geometry's attributes (read through them: a model file's may be packed -- whole numbers standing for fractions).
   * Her belly is measured from them (an egg, GDM's `fitBelly`) and her trunk's front kept for laying a spot onto her skin.
   */
  shape(points: Attr, skinIndex: Attr, skinWeight: Attr) {
    const j = this.measure.joints, bind = this.bind;
    // her limbs: everything from each collarbone and each hip down (the rest is her trunk)
    const limb = new Uint8Array(bind.length);
    const F = bodyFrame(this.measure, bind);
    const roots = new Set([F.arm.L.clav, F.arm.R.clav, j.hipL, j.hipR, j.neck]);
    for (let i = 0; i < bind.length; i++) for (let k = i; k >= 0; k = bind[k].parent) if (roots.has(k)) { limb[i] = 1; break; }
    const low = this.restOf(j.hipL).y, chest = this.restOf(j.chest).y, pelvis = this.restOf(j.pelvis);
    const spineZ = this.restOf(j.spine).z;
    const high = low + 0.75 * (chest - low);
    const SLICE = 0.02, bottom = low - 0.1, count = Math.max(1, Math.ceil((high - bottom) / SLICE));
    const reach = new Float32Array(count).fill(-Infinity), wide = new Float32Array(count);
    const carried = new Float32Array(bind.length);
    const keep: number[] = [], keepAt: number[] = [];
    // ✋ her hands' skin (a point carried half or more by a wrist and its fingers) and which of it is her fingers'
    const handOf = new Int8Array(bind.length), fingerJ = new Uint8Array(bind.length);
    for (const side of ['L', 'R'] as const) {
      const A = F.arm[side];
      handOf[A.wrist] = side === 'L' ? 1 : 2;
      for (const f of A.fingers.flat()) { handOf[f] = side === 'L' ? 1 : 2; fingerJ[f] = 1; }
    }
    const handL: number[] = [], handR: number[] = [];
    this.fingerVert = new Uint8Array(points.count);
    const p = new THREE.Vector3();
    const n = points.count;
    for (let v = 0; v < n; v++) {
      let trunk = 0, all = 0, hl = 0, hr = 0, fing = 0;
      for (let c = 0; c < 4; c++) {
        const w = skinWeight.getComponent(v, c), b = skinIndex.getComponent(v, c);
        all += w;
        if (!limb[b]) trunk += w;
        if (handOf[b] === 1) hl += w; else if (handOf[b] === 2) hr += w;
        if (fingerJ[b]) fing += w;
      }
      if (hl >= 0.5 * all) handL.push(v); else if (hr >= 0.5 * all) handR.push(v);
      if (fing >= 0.5 * all) this.fingerVert[v] = 1;
      if (trunk < 0.6 * all) continue;
      p.set(points.getX(v), points.getY(v), points.getZ(v)).applyMatrix4(this.toRest);
      if (p.z < spineZ || p.y < bottom - 0.1 || p.y > chest + 0.1) continue;
      keep.push(p.x, p.y, p.z);
      keepAt.push(v);
      const k = Math.floor((p.y - bottom) / SLICE);
      if (k < 0 || k >= count) continue;
      if (p.z > reach[k]) reach[k] = p.z;
      if (Math.abs(p.x - pelvis.x) > wide[k]) wide[k] = Math.abs(p.x - pelvis.x);
      if (p.z > spineZ + 0.12) for (let c = 0; c < 4; c++) carried[skinIndex.getComponent(v, c)] += skinWeight.getComponent(v, c);
    }
    this.front = new Float32Array(keep);
    this.bellyVerts = Uint32Array.from(keepAt);
    this.handVerts = { L: Uint32Array.from(handL), R: Uint32Array.from(handR) };
    let at = 0;
    for (let k = 1; k < count; k++) if (reach[k] > reach[at]) at = k;
    if (!Number.isFinite(reach[at])) { this.egg = null; return; }
    const cy = bottom + (at + 0.5) * SLICE, cz = spineZ, rz = Math.max(0.08, reach[at] - cz);
    let rx = 0.1;
    for (let k = Math.max(0, at - 4); k <= Math.min(count - 1, at + 4); k++) rx = Math.max(rx, wide[k]);
    const heights: number[] = [];
    for (let k = 0; k < count; k++) {
      if (!Number.isFinite(reach[k])) continue;
      const r = (reach[k] - cz) / rz;
      if (r < 0.35 || r > 0.93) continue;
      heights.push(Math.abs(bottom + (k + 0.5) * SLICE - cy) / Math.sqrt(1 - r * r));
    }
    heights.sort((a, b) => a - b);
    const ry = Math.min(0.35, Math.max(0.12, heights.length ? heights[heights.length >> 1] : (high - low) / 2));
    this.egg = { cx: pelvis.x, cy, cz, rx, ry, rz };
    let best = j.spine;
    for (let b = 0; b < carried.length; b++) if (carried[b] > carried[best]) best = b;
    this.carry = best;
  }

  /** Her belly's egg as measured (for a test or a probe), and the bone that carries it. */
  measured(): { egg: Egg | null; carry: number } { return { egg: this.egg, carry: this.carry }; }

  /** Is a point (her rest frame, metres) inside her belly's egg grown by `grow`, or inside her body (an upright round
   *  of her trunk's width about her spine, from her hips to her shoulders)? */
  private inside(p: THREE.Vector3, grow: number): boolean {
    const e = this.egg;
    if (e) {
      const x = (p.x - e.cx) / (e.rx + grow), y = (p.y - e.cy) / (e.ry + grow), z = (p.z - e.cz) / (e.rz + grow);
      if (x * x + y * y + z * z < 1) return true;
    }
    const j = this.measure.joints, sp = this.restOf(j.spine), lo = this.restOf(j.hipL).y, hi = this.restOf(j.neck).y;
    const wide = Math.abs(this.restOf(j.shoulderL).x - this.restOf(j.shoulderR).x) * 0.5;
    if (p.y < lo || p.y > hi) return false;
    const dx = (p.x - sp.x) / (wide * 0.85 + grow), dz = (p.z - sp.z) / (0.12 + grow);
    return dx * dx + dz * dz < 1;
  }

  /** Where a spot is on her belly's egg: [round from her front, + toward her left; up it]. */
  private roundUp(s: THREE.Vector3): [number, number] {
    const e = this.egg!;
    const x = (s.x - e.cx) / e.rx, y = (s.y - e.cy) / e.ry, z = (s.z - e.cz) / e.rz;
    return [Math.atan2(x, z), y / Math.max(1e-6, Math.hypot(x, z))];
  }
  /** The spot on her belly's egg at `round` and `up`, and its way out. */
  private onBelly(round: number, up: number, spot: THREE.Vector3, out: THREE.Vector3) {
    const e = this.egg!;
    const d = new THREE.Vector3(Math.sin(round), up, Math.cos(round)).normalize();
    spot.set(e.cx + e.rx * d.x, e.cy + e.ry * d.y, e.cz + e.rz * d.z);
    out.set(d.x / e.rx, d.y / e.ry, d.z / e.rz).normalize();
  }
  /** A spot moved along its way out onto her skin's outermost points there (within 1.5 cm of that line, 6 cm either side). */
  private ontoSkin(spot: THREE.Vector3, out: THREE.Vector3) {
    const f = this.front;
    let best = -Infinity;
    for (let i = 0; i < f.length; i += 3) {
      const px = f[i] - spot.x, py = f[i + 1] - spot.y, pz = f[i + 2] - spot.z;
      const along = px * out.x + py * out.y + pz * out.z;
      if (along < -0.06 || along > 0.06 || along <= best) continue;
      if (px * px + py * py + pz * pz - along * along < 0.015 * 0.015) best = along;
    }
    if (Number.isFinite(best)) spot.addScaledVector(out, best);
  }
  /** A hand's place on her near `round`, `up`: held where that hand reaches cleanly, then laid on her skin. */
  private place(side: 'L' | 'R', round: number, up: number): Touch {
    const T = KICK_TOUCH;
    // (each hand stays on its own side, crossing a little; round her side no further than 75 degrees)
    const lo = side === 'L' ? -T.crossMost : -T.roundMost, hi = side === 'L' ? T.roundMost : T.crossMost;
    const r = Math.min(hi, Math.max(lo, round)), u = Math.min(T.upMost, Math.max(T.upLeast, up));
    const spot = new THREE.Vector3(), out = new THREE.Vector3();
    this.onBelly(r, u, spot, out);
    this.ontoSkin(spot, out);
    // (her belly's skin round it, measured against her hand's each frame: `fit`)
    const near: number[] = [], f = this.front, most = KICK_TOUCH.skinNear ** 2;
    for (let i = 0; i < f.length / 3; i++) {
      const dx = f[3 * i] - spot.x, dy = f[3 * i + 1] - spot.y, dz = f[3 * i + 2] - spot.z;
      if (dx * dx + dy * dy + dz * dz <= most) near.push(i);
    }
    return { side, spot, out, near: Uint32Array.from(near) };
  }

  /** Her hands for the kick she noticed: which, and where. False: no belly to put them on. */
  private choose(): boolean {
    if (!this.egg) return false;
    const T = KICK_TOUCH;
    const [round, up] = this.roundUp(this.kickAt);
    const side: 'L' | 'R' = round > T.middle ? 'L' : round < -T.middle ? 'R' : Math.random() < 0.5 ? 'L' : 'R';
    this.hands = [this.place(side, round, up)];
    if (Math.random() < T.bothChance) {
      // the other hand opposite the kick round her belly's middle, give or take
      const e = this.egg, k = this.kickAt;
      const ux = (k.x - e.cx) / e.rx, uy = (k.y - e.cy) / e.ry, uz = (k.z - e.cz) / e.rz;
      const turn = Math.PI + (Math.random() * 2 - 1) * T.oppositeSpread, c = Math.cos(turn), s = Math.sin(turn);
      const ox = ux * c - uy * s, oy = ux * s + uy * c;
      this.hands.push(this.place(side === 'L' ? 'R' : 'L', Math.atan2(ox, uz), oy / Math.max(1e-6, Math.hypot(ox, uz))));
    }
    return true;
  }

  /**
   * A FRAME. `kick`: a kick that just began this frame (its place on her as she stood and its way out, her rest frame),
   * or null. `mood`: how she takes it; `react` false: her hands stay as they are (any touch is let go); `lookOK` false:
   * she doesn't look down now (running).
   */
  step(dt: number, kick: { at: THREE.Vector3; out: THREE.Vector3 } | null, mood: KickMood, react: boolean, lookOK: boolean) {
    const T = KICK_TOUCH;
    this.lookOK = lookOK;
    if (!react && this.phase !== 'idle' && this.phase !== 'letgo') { this.phase = this.armT > 0 ? 'letgo' : 'idle'; this.hands = this.armT > 0 ? this.hands : []; }
    if (this.cooldown > 0) this.cooldown -= dt;
    // her look goes on by itself once begun: down, held, up -- her hands let go as it comes up
    if (this.lookT >= 0) {
      this.lookT += dt;
      if (!lookOK && this.lookT < T.lookDown + T.lookHold) this.lookT = T.lookDown + T.lookHold;   // (eased back up now)
      if (this.lookT >= T.lookDown + T.lookHold && this.phase === 'rest') this.phase = 'letgo';
      if (this.lookT >= T.lookDown + T.lookHold + T.lookUp) this.lookT = -1;
    }
    switch (this.phase) {
      case 'idle':
        if (kick && react && this.cooldown <= 0 && this.egg && Math.random() < KICK_REACTION[mood].reach) {
          this.kickAt.copy(kick.at); this.kickOut.copy(kick.out);
          this.phase = 'wait'; this.timer = between(T.waitLeast, T.waitMost);
          this.lookPlanned = Math.random() < KICK_REACTION[mood].look;
        }
        break;
      case 'wait':
        this.timer -= dt;
        if (this.timer <= 0) { if (this.choose()) { this.phase = 'reach'; this.armT = 0; } else this.phase = 'idle'; }
        break;
      case 'reach':
        this.armT = Math.min(1, this.armT + dt / T.reachSeconds);
        if (this.armT >= 1) {
          this.phase = 'rest'; this.landed = 0; this.timer = between(T.restLeast, T.restMost);
          this.lookStart = between(T.lookAfterLeast, T.lookAfterMost);
        }
        break;
      case 'rest':
        this.landed += dt;
        if (this.lookPlanned && this.lookOK && this.lookT < 0 && this.landed >= this.lookStart) { this.lookT = 0; this.lookPlanned = false; }
        else if (this.lookT < 0 && this.landed >= this.timer) this.phase = 'letgo';
        break;
      case 'letgo':
        this.armT = Math.max(0, this.armT - dt / T.letGoSeconds);
        if (this.armT <= 0) { this.phase = 'idle'; this.hands = []; this.cooldown = T.restSeconds; }
        break;
    }
  }

  /**
   * ✋ SKIN TO SKIN, after she is posed this frame (her bones' world places current): her hand's skin and her belly's
   * skin as they are drawn (`mesh`: her body, skinned on the CPU here -- her shapes are in its points), the least gap
   * between them measured along her belly's way out at the spot, and her hand lifted off or let down toward `skinGap`
   * for the next frame; her fingers straightened while they are what is too near. (Her baby's kick bulges and her breath
   * are drawn by her skin's shader and not counted: a few millimetres, and the gap is kept for them.)
   */
  fit(mesh: THREE.SkinnedMesh) {
    const T = KICK_TOUCH;
    if (!this.hands.length || this.armT <= 0 || !this.bellyVerts.length) return;
    const bones = mesh.skeleton?.bones;
    if (!bones || this.carry < 0 || !bones[this.carry]) return;
    const upm = this.upm, cell = T.skinCell * upm;
    mesh.skeleton.update();
    // her belly's front carried as she is posed: the carrying bone's move from her bind, in her mesh's own frame
    _m.multiplyMatrices(bones[this.carry].matrixWorld, mesh.skeleton.boneInverses[this.carry]);
    _m.premultiply(mesh.bindMatrixInverse).multiply(mesh.bindMatrix);
    for (const h of this.hands) {
      const spot = _s.copy(h.spot).applyMatrix4(this.toBind).applyMatrix4(_m);
      const out = _o.copy(h.out).transformDirection(this.toBind).transformDirection(_m);
      const t1 = _t1.set(0, 1, 0).cross(out);
      if (t1.lengthSq() < 1e-6) t1.set(1, 0, 0).cross(out);
      t1.normalize();
      const t2 = _t2.crossVectors(out, t1);
      // her belly's skin near the spot, as a height over a grid across her (the highest point in each cell)
      const grid = new Map<number, number>();
      const key = (a: number, b: number) => (a + 512) * 1024 + (b + 512);
      for (let n = 0; n < h.near.length; n++) {
        skinned(mesh, this.bellyVerts[h.near[n]], _p);
        _p.sub(spot);
        const u = Math.floor(_p.dot(t1) / cell), w = Math.floor(_p.dot(t2) / cell), up = _p.dot(out);
        const k = key(u, w), had = grid.get(k);
        if (had === undefined || up > had) grid.set(k, up);
      }
      // her hand's skin: its least gap over her belly, and its fingers' least
      let least = Infinity, fingersLeast = Infinity, palmLeast = Infinity;
      const verts = this.handVerts[h.side];
      for (let i = 0; i < verts.length; i++) {
        const v = verts[i];
        skinned(mesh, v, _p);
        _p.sub(spot);
        const a = _p.dot(t1) / cell, b = _p.dot(t2) / cell, up = _p.dot(out);
        const u = Math.floor(a), w = Math.floor(b);
        let skin = -Infinity;
        for (let du = -1; du <= 1; du++) for (let dw = -1; dw <= 1; dw++) { const g = grid.get(key(u + du, w + dw)); if (g !== undefined && g > skin) skin = g; }
        if (skin === -Infinity) continue;
        const gap = (up - skin) / upm;
        if (gap < least) least = gap;
        if (this.fingerVert[v]) { if (gap < fingersLeast) fingersLeast = gap; } else if (gap < palmLeast) palmLeast = gap;
      }
      if (!Number.isFinite(least)) continue;
      this.clear[h.side] = least;
      // lifted off while too near (at any moment of her reach); let down onto her only once her hand has landed
      const want = T.skinGap - least;
      const landed = this.armT >= 0.95;
      const step = Math.max(-T.liftStep, Math.min(T.liftStep * 2, landed ? want : Math.max(0, want)));
      this.lift[h.side] = Math.max(T.liftLeast, Math.min(T.liftMost, this.lift[h.side] + step));
      // her fingers straightened while they are the nearest (her palm clear), curled back once well clear
      if (fingersLeast < T.skinGap && fingersLeast <= palmLeast) this.curl[h.side] = Math.max(T.curlLeast, this.curl[h.side] - T.curlStep);
      else if (fingersLeast > T.skinGap + 0.004) this.curl[h.side] = Math.min(T.fingers, this.curl[h.side] + T.curlBack);
    }
  }

  /** How far down her look is now, 0..1. */
  private lookW(): number {
    const T = KICK_TOUCH, t = this.lookT;
    if (t < 0) return 0;
    if (t < T.lookDown) return smooth(t / T.lookDown);
    if (t < T.lookDown + T.lookHold) return 1;
    return 1 - smooth((t - T.lookDown - T.lookHold) / T.lookUp);
  }

  /**
   * HER POSE: her own (`base`: her stand or walk this frame) with her hand(s) eased onto her belly and her head down to
   * it. `base` itself when nothing is touching.
   */
  pose(base: readonly JointTurn[]): readonly JointTurn[] {
    const aw = smooth(this.armT), lw = this.lookW();
    if ((aw <= 1e-4 || !this.hands.length) && lw <= 1e-4) return base;
    const T = KICK_TOUCH, measure = this.measure, bind = this.bind, j = measure.joints, upm = this.upm;
    const F = bodyFrame(measure, bind);
    const { acc, pos } = poseChain(bind, base);
    const B = (i: number): V => [bind[i].x, bind[i].y, bind[i].z];
    const angles: { armL?: ArmAngles; armR?: ArmAngles; neck?: { flex: number; twist: number } } = {};
    const cb = this.carry >= 0 ? this.carry : j.spine;
    const sp0 = new THREE.Vector3(), way0 = new THREE.Vector3();
    let lookAt: V | null = null;
    // each hand's spot, where its palm's middle goes, and the frame its arm hangs from (AS AT ITS BIND: carried by her
    // posed chest, an arm solved there lands on the spot as she stands or walks)
    const inArm = (A: { out: V }, v: V): [number, number, number] => [dot(v, A.out), dot(v, F.up), dot(v, F.fwd)];
    // (a point of that frame back in her rest frame as she stood, for "is it inside her")
    const toRestOf = (p: V, P: number): THREE.Vector3 => {
      const posed = add(pos[P], qRotate(acc[P], sub(p, B(P))));
      const atRest = add(B(cb), qRotate(qConj(acc[cb]), sub(posed, pos[cb])));
      return new THREE.Vector3(atRest[0], atRest[1], atRest[2]).applyMatrix4(this.toRest);
    };
    for (const h of this.hands) {
      const A = F.arm[h.side];
      sp0.copy(h.spot).applyMatrix4(this.toBind);
      way0.copy(h.out).transformDirection(this.toBind);
      const spot = add(pos[cb], qRotate(acc[cb], sub([sp0.x, sp0.y, sp0.z], B(cb))));
      const out = unit(qRotate(acc[cb], [way0.x, way0.y, way0.z]));
      lookAt ??= spot;
      const target = add(spot, scale(out, (T.palmOff + this.lift[h.side]) * upm));
      const P = bind[A.clav].parent >= 0 ? bind[A.clav].parent : j.chest;
      const back = qConj(acc[P]);
      // in that frame: where her palm's middle goes, her skin's way out there, toward her middle, her front along her skin
      const tb = add(B(P), qRotate(back, sub(target, pos[P])));
      const outB = unit(qRotate(back, out));
      const lay = (v: V): V => unit(sub(v, scale(outB, dot(v, outB))));
      const inB = qRotate(back, qRotate(acc[cb], scale(F.left, h.side === 'L' ? -1 : 1)));
      const fwdB = lay(qRotate(back, qRotate(acc[cb], F.fwd)));
      const side = smooth((Math.abs(dot(out, qRotate(acc[cb], F.left))) - T.sideFrom) / (T.sideFull - T.sideFrom));
      // HER FOREARM ALONG HER BELLY, HER HAND STRAIGHT ON FROM IT (Joshua, 2026-12-02, of a hand bent at its wrist: "It
      // should be straighter"). Her elbow can be anywhere round the line from her shoulder to her wrist; it is put where
      // her forearm lies most nearly along her skin there (not into her, nor standing off her), never inside her belly
      // or her body, as near as that lets it to out, down and back (the builder's own way), and on her side where her
      // forearm comes forward round her belly (GDM's "fingers forward" there); her fingers then carry straight on from her
      // forearm along her skin, turned a little in toward her middle (GDM's). Her wrist is a hand's length short of her
      // palm's middle, so it is worked out twice.
      const S = B(A.shoulder), a = Math.hypot(...sub(B(A.elbow), S)), b = Math.hypot(...sub(B(A.wrist), B(A.elbow)));
      const usual = unit([A.out[0] - 0.6 * F.up[0] - 0.5 * F.fwd[0], A.out[1] - 0.6 * F.up[1] - 0.5 * F.fwd[1], A.out[2] - 0.6 * F.up[2] - 0.5 * F.fwd[2]]);
      let hand = lay(add(unit(qRotate(back, sub(spot, pos[A.shoulder]))), scale(inB, T.turnIn)));
      let pole: V = usual;
      for (let pass = 0; pass < 2; pass++) {
        const W = sub(tb, scale(hand, A.palmAt));
        const D = sub(W, S), d = Math.min(Math.max(Math.hypot(...D), Math.abs(a - b) + 1e-6), (a + b) * 0.999), Dn = unit(D);
        const cosA = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))), C = add(S, scale(Dn, a * cosA)), r = a * Math.sqrt(1 - cosA * cosA);
        const u = unit(sub(usual, scale(Dn, dot(usual, Dn)))), v: V = [Dn[1] * u[2] - Dn[2] * u[1], Dn[2] * u[0] - Dn[0] * u[2], Dn[0] * u[1] - Dn[1] * u[0]];
        let best = Infinity;
        for (let k = 0; k < T.elbowTries; k++) {
          const ph = (k / T.elbowTries) * Math.PI * 2, n = add(scale(u, Math.cos(ph)), scale(v, Math.sin(ph)));
          const E = add(C, scale(n, r)), fore = unit(sub(W, E));
          // (on her side her forearm comes forward round her belly, her elbow back: GDM's "fingers forward" there)
          let cost = Math.abs(dot(fore, outB)) + T.elbowUsual * (1 - Math.cos(ph)) / 2 + side * T.sideForward * (1 - dot(lay(fore), fwdB)) / 2;
          if (this.inside(toRestOf(E, P), T.elbowClear)) cost += 10;
          if (cost < best) { best = cost; pole = n; hand = lay(add(fore, scale(inB, T.turnIn))); }
        }
      }
      // HER THUMB OFF HER BELLY (Joshua, 2026-12-02: "her thumb is in her belly... Add a slight wrist twist"): her hand
      // rolled a little about its length, its thumb's edge lifted off her skin -- her palm turned that much toward its
      // thumb's side. (Which side her thumb is on, read off her own hand as rigged: ArmRig's radialAxis.)
      const press = scale(outB, -1);
      const thumbSign = Math.sign(dot(crossV(A.along, A.palm), crossV(A.radialAxis, A.along))) || 1;
      const thumb = scale(unit(crossV(hand, press)), thumbSign);
      const palm = unit(add(scale(press, Math.cos(T.thumbLift)), scale(thumb, Math.sin(T.thumbLift))));
      angles[h.side === 'L' ? 'armL' : 'armR'] = {
        reach: {
          at: 'chest', off: inArm(A, scale(sub(tb, B(j.chest)), 1 / upm)),
          hand: inArm(A, hand), palm: inArm(A, palm), elbow: inArm(A, pole),
        },
        fingers: this.curl[h.side],
      };
    }
    if (lw > 1e-4 && lookAt) {
      // her head down toward her hand, and turned to it: the way from her head to the spot, in her chest's frame
      const d = qRotate(qConj(acc[j.chest]), sub(lookAt, pos[j.head]));
      const f = dot(d, F.fwd), l = dot(d, F.left), u = dot(d, F.up);
      const pitch = (Math.atan2(-u, Math.hypot(f, l)) * 180) / Math.PI, yaw = (Math.atan2(l, Math.max(1e-6, f)) * 180) / Math.PI;
      angles.neck = {
        flex: Math.min(T.lookFlexMost, Math.max(0, pitch * T.lookFlexShare)),
        twist: Math.min(T.lookTurnMost, Math.max(-T.lookTurnMost, yaw * T.lookTurnShare)),
      };
    }
    const touch = poseAngles(measure, bind, angles as BodyAngles, this.touchTurns, { unitsPerMetre: upm });
    // which joints are moved, and how far toward the touch: each touching arm (and its fingers) by her arm's way, her neck
    // and head by her look
    const weight = new Map<number, number>();
    for (const h of this.hands) {
      const A = F.arm[h.side];
      for (const jt of [A.clav, A.shoulder, A.elbow, A.wrist, ...A.fingers.flat()]) weight.set(jt, aw);
    }
    if (lw > 1e-4) { weight.set(j.neck, lw); weight.set(j.head, lw); }
    return mixTurns(base, touch, weight, this.mixed);
  }
}

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), ax = new THREE.Vector3();
const _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _o = new THREE.Vector3(), _p = new THREE.Vector3();
const _b = new THREE.Vector3();

/** A point of a skinned mesh where its bones put it now (its mesh's own frame), from the skeleton's bone matrices (the
 *  ones it is drawn with: `skeleton.update()` first). Her shapes are in its points already. */
function skinned(mesh: THREE.SkinnedMesh, v: number, out: THREE.Vector3): THREE.Vector3 {
  const g = mesh.geometry.attributes, pos = g.position, si = g.skinIndex, sw = g.skinWeight, M = mesh.skeleton.boneMatrices!;
  _b.set(pos.getX(v), pos.getY(v), pos.getZ(v)).applyMatrix4(mesh.bindMatrix);
  let x = 0, y = 0, z = 0;
  for (let c = 0; c < 4; c++) {
    const w = sw.getComponent(v, c);
    if (!w) continue;
    const o = 16 * si.getComponent(v, c);
    x += w * (M[o] * _b.x + M[o + 4] * _b.y + M[o + 8] * _b.z + M[o + 12]);
    y += w * (M[o + 1] * _b.x + M[o + 5] * _b.y + M[o + 9] * _b.z + M[o + 13]);
    z += w * (M[o + 2] * _b.x + M[o + 6] * _b.y + M[o + 10] * _b.z + M[o + 14]);
  }
  return out.set(x, y, z).applyMatrix4(mesh.bindMatrixInverse);
}
const _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3();
const fromTurn = (t: JointTurn | undefined, q: THREE.Quaternion) => (t ? q.setFromAxisAngle(ax.set(t.ax, t.ay, t.az), t.radians) : q.identity());

/** `base` with each joint in `weight` turned that share of the way to its turn in `touch` (a joint `touch` leaves out: its bind). */
export function mixTurns(base: readonly JointTurn[], touch: readonly JointTurn[], weight: ReadonlyMap<number, number>, out: MutableJointTurn[]): readonly JointTurn[] {
  const inTouch = new Map<number, JointTurn>();
  for (const t of touch) if (t.joint >= 0) inTouch.set(t.joint, t);
  let n = 0;
  const put = (joint: number, q: THREE.Quaternion) => {
    if (out.length <= n) out.push(newJointTurn());
    writeTurn(out[n++], joint, [q.x, q.y, q.z, q.w]);
  };
  const done = new Set<number>();
  for (const t of base) {
    const w = weight.get(t.joint);
    fromTurn(t, qa);
    if (w !== undefined) qa.slerp(fromTurn(inTouch.get(t.joint), qb), w);
    put(t.joint, qa);
    done.add(t.joint);
  }
  for (const [joint, w] of weight) {
    if (done.has(joint)) continue;
    qa.identity().slerp(fromTurn(inTouch.get(joint), qb), w);
    put(joint, qa);
  }
  out.length = n;
  return out;
}
