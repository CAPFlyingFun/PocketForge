// ============================================================
// 🧍 HUMAN CONTROLS: a person walked by the player the way Galaxy Defenders: Motherlands walks its heroine (Joshua,
// 2026-12-03: "basic human controls tuned the same way you tuned them for GDM"; "just the basics for now").
//
// THE MOVE STICK'S FIVE RINGS (body/pace.ts, GDM's own, ported unchanged): how far the stick is pushed sets the pace,
// where it points steers. The centre stops; the inner ring eases DOWN a pace; the middle ring HOLDS it; the outer
// middle builds UP slowly (a pace every 1.5 s); the outer ring builds UP quickly (a pace every 0.6 s). So a full push
// from standing walks at once, then jogs, runs and sprints (1.1, 2.64, 4.18, 6.05 m/s; slower the further along a
// pregnancy is). THE TOP PACE (walk, jog, run or sprint) is as far as the stick builds.
//
// HER BODY HAS A SAY (with 🩺 Body stats on the same node: body/bodyStats.ts): she keeps her pace down to empty
// stamina, then stands WINDED (the stick does nothing) until her breathing is down to 28 a minute (5-20 s), and gets
// her paces back one by one (a jog at 20% of her pool, a run at 30%, a sprint at 40%). Hunger and thirst slow her.
//
// THE VIEW SHE STEERS BY (GDM's camera heading): the stick moves her relative to where the player LOOKS, not to where
// she faces -- the body a tank, the camera its turret. With a camera of hers on her (👁 first person, 🧍 third person,
// GDM's 🎮 follow, 🎯 shoulder, 🔝 top), the look is her own (`look`, turned by a DRAG across the screen, GDM's: 0.15
// degrees a pixel; or by the RIGHT stick, GDM's CAMERA stick: about 80 degrees a second at a full push), and that camera
// looks along it; in a 3D room without one, the room's own view turns; in a 2D room, up the screen. Pulled back, she turns round and comes toward the camera (and loses a pace: nobody reverses at
// a sprint). She turns to the way she goes at GDM's rate (7 a second); standing with a camera on her, she comes round
// to face where the player looks (at once in first person; in third a quarter turn in 1.3 s, as GDM's body catches
// up with her head).
//
// Pure numbers: the game (runtime.ts, `self.human`) gives it what it's on (`MoveSubject`); the 🧍 Human controls
// behaviour (behaviours/humanControls.ts) reads the sticks and moves the copy against its walls.
// ============================================================
import { NO_LIMITS, PACES, PACE_TUNING, Pace, type PaceLimits } from './pace';

/** What a person's controls are on: kept up by the game (runtime.ts makes one per copy). */
export interface MoveSubject {
  /** How tall its box is (room pixels): the person's height. */
  readonly h: number;
  /** How tall the person is, metres (its 🩺 Body stats' own, else 1.68 a woman, 1.78 a man). */
  readonly tall: number;
  /** Its belly now (0-200 %) and whether she is pregnant (her paces slow from 10 % to full term at 150 %). */
  readonly belly: number;
  readonly pregnant: boolean;
  /** What its body allows now (its 🩺 Body stats' reading), or null: no body stats, no limits. */
  readonly limits: PaceLimits | null;
  /** Where it faces now, degrees (a node's angle: 0 east, 90 north). */
  readonly facing: number;
  /** A 3D camera in use is on it: 'first' (at its eyes), 'third' (behind it), 'ride' (a static one riding along with
   *  it: it turns with its body, so the stick steers by its own look, not that camera's), or '' (none). */
  readonly ownCamera: 'first' | 'third' | 'ride' | '';
  /** Where the view looks, as a bearing (0 up the room, 90 east): the room's 3D view, or up the screen in 2D. */
  readonly viewBearing: number;
  /** How far the player can tip its look up (-) and down (+) with the camera in use, degrees (left out: its neck's). */
  readonly lookRange?: readonly [number, number];
  /** Turn the room's own 3D view (no 3D camera in use) by so many degrees; false: there's nothing to turn. */
  turnRoomView(degrees: number): boolean;
  /** Seconds since the game started (its controls count as driving the camera for a moment after they last ran). */
  readonly time: number;
}

/** GDM's numbers for turning and the view (GAME TUNING, from GDM v0.2.187). */
export const HUMAN_TUNING = {
  /** Her body turns to the way she goes at this rate, a share a second (bodyTurn.ts moveTurn: 7). */
  moveTurn: 7,
  /** Standing in third person she comes round to face where the player looks, a quarter turn (her neck's 90 degrees)
   *  in this many seconds (bodyTurn.ts catchUpSeconds: her body catching up with her head). */
  catchUpSeconds: 1.3,
  /** A drag across the screen turns the view this many degrees a pixel (GDM: 0.0045 radians a pixel at its camera
   *  sensitivity's 60 %): dragged right it looks right, down it looks down. */
  lookDrag: (0.0045 * 0.6 * 180) / Math.PI,
  /** The right stick at a full push turns the view this many degrees a second (GDM: a 520 px/s drag × 0.0045 rad/px at
   *  the camera sensitivity's 60 %); it answers as its push squared, so a light push turns slowly. */
  lookStick: (520 * 0.0045 * 0.6 * 180) / Math.PI,
  /** How far she can look up (-) and down (+) from level, degrees (her neck's reach from her torso: 55 up, 75 down). */
  lookUpMost: 55,
  lookDownMost: 75,
  /** Her first visible belly and full term (%): her paces slow from the one to the other while she is pregnant. */
  firstBump: 10,
  fullTermBump: 150,
} as const;

/** A pace's name, as the controls and a UI text say it. */
export const PACE_WORDS = ['Walk', 'Jog', 'Run', 'Sprint'] as const;

const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export class HumanMove {
  /** Its pace (GDM's: the five rings, her stamina's say, its speed in metres a second). */
  readonly pace = new Pace();
  /** 🎥 Where the player looks with a camera on it: a bearing (0 up the room, 90 east) and how far down (+) or up (-),
   *  degrees -- GDM's camera heading. NaN until it first runs (then where it faces). */
  look = Number.NaN;
  lookPitch = 0;
  /** Where it faces, degrees (a node's angle: 0 east, 90 north), as its controls turn it; NaN until it first runs. */
  facing = Number.NaN;
  /** The way it was last pushed (a unit vector in the room), for turning right round. */
  private lastX = 0;
  private lastY = 0;
  /** When it last ran (the game's seconds): its look drives a camera on it while it runs. */
  private ranAt = -1e9;

  constructor(private readonly s: MoveSubject) {}

  /** How many room pixels a metre is: its box is as tall as the person. */
  get pxPerMetre(): number { return this.s.h / Math.max(0.3, this.s.tall); }

  /** The top pace the stick builds to: 1 a walk, 2 a jog, 3 a run, 4 a sprint (or 'walk', 'jog', 'run', 'sprint'). */
  get top(): number { return this.pace.ceiling; }
  set top(v: number | string) {
    const word = String(v).trim().toLowerCase();
    const named = PACE_WORDS.findIndex((w) => w.toLowerCase() === word);
    this.pace.ceiling = named >= 0 ? named + 1 : clamp(Math.round(Number(v) || 4), 1, 4);
  }

  /** Its controls ran in the last moment: a camera on it looks where the player looks. */
  get driving(): boolean { return this.s.time - this.ranAt <= 0.25; }

  /** The bearing the stick is steered by: its own look with a camera on it, else the view's. */
  get viewBearing(): number { return this.s.ownCamera && Number.isFinite(this.look) ? this.look : this.s.viewBearing; }

  /** (first run: its look and facing start where it faces) */
  private start(): void {
    if (!Number.isFinite(this.facing)) this.facing = this.s.facing;
    if (!Number.isFinite(this.look)) this.look = wrap(90 - this.facing);
  }

  /**
   * 🎥 THE RIGHT STICK turns the view (GDM's CAMERA stick): across turns it, up and down tips it (with a camera on it;
   * its neck's reach). Answers as its push squared: a light push turns slowly.
   */
  turnView(x: number, y: number, dt: number): void {
    const t = HUMAN_TUNING;
    this.turnBy(x * Math.abs(x) * t.lookStick * dt, y * Math.abs(y) * t.lookStick * dt);
  }
  /** 👆 A DRAG across the screen (CSS pixels, game.lookDrag) turns the view the same way: right looks right, down
   *  looks down (GDM's look round). */
  turnByDrag(px: number, py: number): void {
    const t = HUMAN_TUNING;
    if (px || py) this.turnBy((Number(px) || 0) * t.lookDrag, (Number(py) || 0) * t.lookDrag);
  }
  /** The view turned right (+) and tipped down (+), degrees: its own look with a camera on it, else the room's view. */
  private turnBy(turn: number, tip: number): void {
    this.start();
    const t = HUMAN_TUNING;
    if (this.s.ownCamera) {
      this.look = wrap(this.look + turn);
      // (up on the stick or the drag looks up: the screen's y is down, a pitch down is +)
      const [up, down] = this.s.lookRange ?? [-t.lookUpMost, t.lookDownMost];
      this.lookPitch = clamp(this.lookPitch + tip, up, down);
    } else if (turn) this.s.turnRoomView(turn);
  }

  /** A stick's push (x across, y down the screen) as a way in the room, turned with where the player looks. */
  wayOf(x: number, y: number): { x: number; y: number } {
    this.start();
    const b = (this.viewBearing * Math.PI) / 180, ahead = -y, side = x;
    return { x: Math.sin(b) * ahead + Math.cos(b) * side, y: -Math.cos(b) * ahead + Math.sin(b) * side };
  }

  /**
   * One frame: the MOVE stick pushed `push` (0 middle .. 1 the edge) the way `wx, wy` in the room (a unit vector, or 0,
   * 0). Its pace moves on (the rings, its top pace, its body's say), it turns, and it says where to go: its speed in
   * room pixels a second, across and down the room -- the way it's pushed; let go, it slows to a stop the way it was
   * going (GDM: nobody stops dead from a sprint); standing winded, none.
   */
  step(dt: number, push: number, wx: number, wy: number): { x: number; y: number } {
    this.start();
    this.ranAt = this.s.time;
    const t = HUMAN_TUNING, p = this.pace;
    push = clamp(Number(push) || 0, 0, 1);
    // (turning right round -- pushed more than about 120 degrees from the last way: she loses a pace)
    if (push > PACE_TUNING.ringsFrom[0] && (wx || wy)) {
      if (wx * this.lastX + wy * this.lastY < -0.5) p.turnedBack();
      this.lastX = wx; this.lastY = wy;
    }
    // how far along she is, by her belly: 0 at her first visible belly, 1 at full term (not pregnant: none)
    p.carrying = this.s.pregnant ? clamp((this.s.belly - t.firstBump) / (t.fullTermBump - t.firstBump), 0, 1) : 0;
    p.step(dt, push, this.s.limits ?? NO_LIMITS);
    const pushed = push > 0 && (wx !== 0 || wy !== 0);
    if (pushed) { this.goX = wx; this.goY = wy; }
    // (bent over, winded: it stands; let go, it slows to a stop the way it was going)
    if (p.holdLeft > 0) p.speed = 0;
    const moving = p.speed > 0.02;
    if (!moving && !pushed) p.speed = 0;
    // 🔄 HER BODY TURNS: to the way she's pushed (GDM's 7 a second); standing with a camera on her, round to where the
    // player looks (first person at once: her body follows her head; third person a quarter turn in 1.3 s)
    const toward = (a: number, k: number) => { this.facing = wrap(this.facing + wrap(a - this.facing) * k); };
    if (pushed && p.holdLeft <= 0) toward((Math.atan2(-wy, wx) * 180) / Math.PI, 1 - Math.exp(-t.moveTurn * dt));
    else if (!moving && this.s.ownCamera === 'first') this.facing = wrap(90 - this.look);
    else if (!moving && this.s.ownCamera === 'third' && p.holdLeft <= 0) {
      const gap = wrap(90 - this.look - this.facing), most = (90 / t.catchUpSeconds) * dt;
      this.facing = wrap(this.facing + Math.max(-most, Math.min(most, gap)));
    }
    const v = moving ? p.speed * this.pxPerMetre : 0;
    return { x: this.goX * v, y: this.goY * v };
  }
  /** The way it's going (a unit vector in the room): the way it was last pushed. */
  private goX = 0;
  private goY = 0;

  /** It stopped being walked (held, riding, on a path): no pace, no speed. */
  stop(): void { this.pace.level = 0; this.pace.speed = 0; }

  // ---- what a game reads (blocks, code, a UI text: {Player.human.paceName}) ----
  /** The pace it's at: 'Walk', 'Jog', 'Run', 'Sprint', 'Winded' (bent over), or '' standing. */
  get paceName(): string {
    const p = this.pace;
    if (p.holdLeft > 0) return 'Winded';
    return p.level < 0.5 ? '' : PACE_WORDS[Math.min(PACES.length - 1, Math.round(p.level) - 1)];
  }
  /** Its pace as a number: 0 standing, 1 a walk .. 4 a sprint (2.5: half way from a jog to a run). */
  get level(): number { return Math.round(this.pace.level * 100) / 100; }
  /** The ring the MOVE stick is in: 0 the centre .. 4 the outer ring. */
  get ring(): number { return this.pace.ring; }
  /** Out of stamina: bent over (the stick does nothing), then its paces coming back one by one. */
  get winded(): boolean { return this.pace.winded; }
  /** Bent over, winded: it can't move at all. */
  get bentOver(): boolean { return this.pace.holdLeft > 0; }
  /** Its speed: mph, km/h, metres a second, room pixels a second. */
  get speed(): number { return Math.round(this.pace.speed * 2.23694 * 10) / 10; }
  get speedKmh(): number { return Math.round(this.pace.speed * 3.6 * 10) / 10; }
  get speedMetres(): number { return Math.round(this.pace.speed * 100) / 100; }
  get speedPx(): number { return this.pace.speed * this.pxPerMetre; }
}
