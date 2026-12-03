// physics/world.ts
// ------------------------------------------------------------
// 🎱 PHYSICS: what both engines share -- a body's shape and settings, and the world a game steps.
//
// Two engines, picked per game in ⚙️ Game › 🎱 Physics (Joshua, 2026-12-03: "Both options and the user can decide to
// use simple or advanced physics"):
//   ⚡ SIMPLE   (simple.ts) our own: balls (round things) fall, bounce, roll and pile up against each other and
//               against anything fixed or moved -- walls, pegs, ramps, cups, tracks along a drawn path. Fast: hundreds
//               of balls on a phone (balls that come to rest stop being worked out until something touches them).
//               A falling box is a ball of its size here.
//   🧱 ADVANCED (advanced.ts) Box2D (planck.js): anything tumbles, stacks and spins -- boxes, cups, crates. Heavier.
//
// Everything is in the room's pixels and in seconds here; the game turns its speeds (px a frame at 60 frames a
// second, as GameMaker's) into px a second as it hands them over, and back. A body's place is its MIDDLE; its turn
// `a` is in radians the way the screen turns (x right, y DOWN: a positive turn goes clockwise on the screen), so a
// node's angle (degrees, 90 up) is -a.
// ------------------------------------------------------------

/** What a body does: falls (and bounces, rolls), is fixed where it is, or is moved only by you (a dragged cup). */
export type BodyKind = 'falls' | 'fixed' | 'moved';

/** Its shape, from its node's box: round, the box itself, a cup (open at its top), or a track along a room path. */
export type BodyShape = 'round' | 'box' | 'cup' | 'path';

/** A body's settings (all optional: the defaults are a ball's). */
export interface BodyOptions {
  kind?: BodyKind;
  shape?: BodyShape;
  /** How bouncy: 0 none, 1 bounces back as high (0.3). */
  bounce?: number;
  /** How grippy: 0 ice, 1 rubber (0.3). */
  friction?: number;
  /** How heavy for its size (1). Heavier pushes lighter. */
  weight?: number;
  /** Its share of the world's gravity (1; 0 floats, -1 rises). */
  gravity?: number;
  /** Its shape's size as a share of its node's box (1). */
  size?: number;
  /** A cup's walls (px; 0: a tenth of its smaller side, at least 4). */
  wall?: number;
  /** A track's room path, and how thick the track is (px, 6). */
  path?: string;
  thick?: number;
  /** It turns as it rolls and tumbles (true). */
  spins?: boolean;
}

/** A body's shape as the world builds it: the node's box (px) and, for a track, its points (room px). */
export interface ShapeSpec {
  shape: BodyShape;
  w: number;
  h: number;
  /** A track's points, from the body's middle (px), and whether it closes on itself. */
  points?: { x: number; y: number }[];
  closed?: boolean;
}

/** Where a body is and how it's going (px, px a second, radians, radians a second). */
export interface Pose { x: number; y: number; a: number; vx: number; vy: number; va: number; asleep: boolean }

/** Two bodies coming into contact this step, and how fast they met (px a second, along the contact). */
export interface Bump { a: number; b: number; speed: number }

/** The world a game steps: one per room, made the first time a body is. */
export interface PhysicsWorld {
  readonly engine: 'simple' | 'advanced';
  /** Its gravity, px a second², down. */
  gravity: number;
  add(id: number, spec: ShapeSpec, opts: BodyOptions, x: number, y: number, a: number): void;
  remove(id: number): void;
  has(id: number): boolean;
  /** Put it here (a jump, a teleport). A moved body keeps no speed from it. */
  place(id: number, x: number, y: number, a: number): void;
  /** A moved body goes here by the end of the next step (its speed worked out from it: what it hits is pushed). */
  moveTo(id: number, x: number, y: number, a: number): void;
  setSpeed(id: number, vx: number, vy: number): void;
  setSpin(id: number, va: number): void;
  /** Change a setting it has (bounce, friction, weight, gravity). */
  tune(id: number, opts: BodyOptions): void;
  wake(id: number): void;
  pose(id: number): Pose | null;
  step(dt: number): void;
  /** Contacts begun in the last step. */
  bumps(): Bump[];
  /** How many bodies it has. */
  count(): number;
  dispose(): void;
}

/** Bounded settings, the same in both engines. */
export function settingsOf(o: BodyOptions) {
  const n = (v: unknown, d: number, lo: number, hi: number) => { const x = Number(v); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d; };
  const kind: BodyKind = o.kind === 'fixed' || o.kind === 'moved' ? o.kind : 'falls';
  const shape: BodyShape = o.shape === 'box' || o.shape === 'cup' || o.shape === 'path' ? o.shape : 'round';
  return {
    kind, shape,
    bounce: n(o.bounce, 0.3, 0, 1.5),
    friction: n(o.friction, 0.3, 0, 2),
    weight: n(o.weight, 1, 0.01, 100),
    gravity: n(o.gravity, 1, -10, 10),
    size: n(o.size, 1, 0.05, 4),
    wall: n(o.wall, 0, 0, 1000),
    thick: n(o.thick, 6, 1, 200),
    spins: o.spins !== false,
  };
}

/** A cup's three walls (left, right, bottom) in its own frame: middles and half-sizes (px). */
export function cupWalls(w: number, h: number, wall: number): { x: number; y: number; hx: number; hy: number }[] {
  const t = Math.min(w / 2, h, wall > 0 ? wall : Math.max(4, Math.min(w, h) * 0.1));
  return [
    { x: -w / 2 + t / 2, y: 0, hx: t / 2, hy: h / 2 },
    { x: w / 2 - t / 2, y: 0, hx: t / 2, hy: h / 2 },
    { x: 0, y: h / 2 - t / 2, hx: w / 2 - t, hy: t / 2 },
  ];
}
