// physics/simple.ts
// ------------------------------------------------------------
// ⚡ SIMPLE PHYSICS: PocketForge's own, made for many balls on a phone (a cup game, a plinko board, a marble run).
//
//   • A FALLING body is ROUND here (a box that falls is a ball of its size: ADVANCED tumbles boxes). It falls by the
//     world's gravity times its own share, bounces (the bouncier of the two things that meet), and ROLLS: friction
//     acts where it touches, turning its slide into spin, so a ball rolls down any slope (a solid sphere's 5/7 of
//     the pull) and slows on the flat.
//   • FIXED and MOVED bodies are what balls meet: a circle (a peg), a box at any turn (a wall, a ramp, a shelf), a
//     cup (three walls, open at its top), a track (a thick line along a room path: a marble run). A MOVED one goes
//     where it's put each frame (dragged, gliding, on a path) and pushes what it meets with its own speed.
//   • Each frame is cut into small steps (2 to 12, by how fast things go against the smallest ball), so a fast ball
//     doesn't pass through a thin wall. Contacts are worked out twice a step, the slower pile settling.
//   • A ball that has been nearly still for half a second SLEEPS: it isn't moved or worked out, and stays solid. It
//     wakes when hit hard, pushed, set going, when a moved body comes over it, or what held it goes.
//
// Pure: no DOM (tests: scripts/test-physics.mts). Units: px, seconds, radians as the screen turns (y down).
// ------------------------------------------------------------
import { cupWalls, settingsOf, type BodyOptions, type Bump, type PhysicsWorld, type Pose, type ShapeSpec } from './world';

/** A part of a fixed or moved body, in its own frame: a circle, a box (turned), or a capsule (a thick line). */
interface Part { t: 0 | 1 | 2; x: number; y: number; r: number; hx: number; hy: number; a: number; bx: number; by: number }
/** The same, where it is now. */
interface Placed { t: 0 | 1 | 2; x: number; y: number; r: number; hx: number; hy: number; c: number; s: number; bx: number; by: number; x0: number; y0: number; x1: number; y1: number; owner: Body }

interface Body {
  id: number;
  kind: 'falls' | 'fixed' | 'moved';
  x: number; y: number; a: number; vx: number; vy: number; va: number;
  /** (a falling one) its radius, and 1 / mass, 1 / turning inertia */
  r: number; invM: number; invI: number;
  bounce: number; friction: number; weight: number; gs: number; spins: boolean;
  spec: ShapeSpec; size: number; wall: number; thick: number;
  parts: Part[]; placed: Placed[];
  x0: number; y0: number; x1: number; y1: number;
  asleep: boolean; still: number; woke: boolean;
  /** (a moved one) where it was at the step's start and where it's going */
  from: { x: number; y: number; a: number } | null; to: { x: number; y: number; a: number } | null;
  /** (its index among the falling ones, this step) */
  k: number;
}

/** GAME TUNING. */
export const SIMPLE = Object.freeze({
  /** Under this speed (px/s) a hit doesn't bounce: a resting ball stays down. */
  restBelow: 50,
  /** Slower than this (px/s, and turning under sleepSpin rad/s) for sleepAfter seconds: it sleeps. */
  sleepSpeed: 8, sleepSpin: 0.6, sleepAfter: 0.5,
  /** A hit faster than this (px/s) wakes a sleeping ball. */
  wakeHit: 40,
  /** Slowing in the air (a share a second), and on contact (a share a second, plus its friction's share). */
  air: 0.02, rolling: 0.2, rollingByFriction: 1.2,
  /** Small steps a frame: at least, at most, and how far (a share of the smallest ball's radius) one step may go. */
  stepsLeast: 2, stepsMost: 12, stepReach: 0.4,
  /** Rounds of contacts in each small step. */
  rounds: 2,
  /** The fixed bodies' grid (px). */
  cell: 64,
});

export class SimpleWorld implements PhysicsWorld {
  readonly engine = 'simple' as const;
  gravity = 1440;
  private bodies = new Map<number, Body>();
  private fixedParts: Placed[] = [];
  private fixedGrid = new Map<number, number[]>();
  private fixedDirty = true;
  private touching = new Set<number>();
  private touchingNext = new Set<number>();
  private met = new Map<number, number>();
  private begun: Bump[] = [];

  add(id: number, spec: ShapeSpec, opts: BodyOptions, x: number, y: number, a: number) {
    if (this.bodies.has(id)) this.remove(id);
    const s = settingsOf(opts);
    const b: Body = {
      id, kind: s.kind, x, y, a, vx: 0, vy: 0, va: 0, r: 0, invM: 0, invI: 0,
      bounce: s.bounce, friction: s.friction, weight: s.weight, gs: s.gravity, spins: s.spins,
      spec, size: s.size, wall: s.wall, thick: s.thick, parts: [], placed: [],
      x0: x, y0: y, x1: x, y1: y, asleep: false, still: 0, woke: false, from: null, to: null, k: -1,
    };
    this.shapeOf(b);
    this.bodies.set(id, b);
    if (b.kind !== 'falls') { this.placeParts(b); this.fixedDirty = true; this.wakeIn(b.x0, b.y0, b.x1, b.y1); }
  }

  /** Its parts (fixed, moved) or its radius and masses (falling: round). */
  private shapeOf(b: Body) {
    const { spec } = b, k = b.size;
    if (b.kind === 'falls') {
      b.r = Math.max(1, Math.min(spec.w, spec.h) / 2 * k);
      const m = Math.PI * b.r * b.r * b.weight / 1000;
      b.invM = 1 / m;
      b.invI = b.spins ? 1 / (0.4 * m * b.r * b.r) : 0;
      return;
    }
    const part = (p: Partial<Part>): Part => ({ t: 0, x: 0, y: 0, r: 0, hx: 0, hy: 0, a: 0, bx: 0, by: 0, ...p });
    if (spec.shape === 'round') b.parts = [part({ t: 0, r: Math.max(0.5, Math.min(spec.w, spec.h) / 2 * k) })];
    else if (spec.shape === 'box') b.parts = [part({ t: 1, hx: Math.max(0.5, spec.w / 2 * k), hy: Math.max(0.5, spec.h / 2 * k) })];
    else if (spec.shape === 'cup') b.parts = cupWalls(spec.w * k, spec.h * k, b.wall).map((w) => part({ t: 1, x: w.x, y: w.y, hx: w.hx, hy: w.hy }));
    else {
      const pts = spec.points ?? [], r = b.thick / 2;
      b.parts = [];
      for (let i = 0; i + 1 < pts.length; i++) b.parts.push(part({ t: 2, x: pts[i].x, y: pts[i].y, bx: pts[i + 1].x, by: pts[i + 1].y, r }));
      if (spec.closed && pts.length > 2) b.parts.push(part({ t: 2, x: pts[pts.length - 1].x, y: pts[pts.length - 1].y, bx: pts[0].x, by: pts[0].y, r }));
    }
  }

  /** A fixed or moved body's parts where it is now, and its box round them. */
  private placeParts(b: Body) {
    const c = Math.cos(b.a), s = Math.sin(b.a);
    b.placed = b.parts.map((p) => {
      const x = b.x + p.x * c - p.y * s, y = b.y + p.x * s + p.y * c;
      const q: Placed = { t: p.t, x, y, r: p.r, hx: p.hx, hy: p.hy, c: Math.cos(b.a + p.a), s: Math.sin(b.a + p.a), bx: 0, by: 0, x0: 0, y0: 0, x1: 0, y1: 0, owner: b };
      if (p.t === 0) { q.x0 = x - p.r; q.x1 = x + p.r; q.y0 = y - p.r; q.y1 = y + p.r; }
      else if (p.t === 1) {
        const ex = Math.abs(q.c) * p.hx + Math.abs(q.s) * p.hy, ey = Math.abs(q.s) * p.hx + Math.abs(q.c) * p.hy;
        q.x0 = x - ex; q.x1 = x + ex; q.y0 = y - ey; q.y1 = y + ey;
      } else {
        q.bx = b.x + p.bx * c - p.by * s; q.by = b.y + p.bx * s + p.by * c;
        q.x0 = Math.min(x, q.bx) - p.r; q.x1 = Math.max(x, q.bx) + p.r; q.y0 = Math.min(y, q.by) - p.r; q.y1 = Math.max(y, q.by) + p.r;
      }
      return q;
    });
    if (b.placed.length) {
      b.x0 = Math.min(...b.placed.map((q) => q.x0)); b.y0 = Math.min(...b.placed.map((q) => q.y0));
      b.x1 = Math.max(...b.placed.map((q) => q.x1)); b.y1 = Math.max(...b.placed.map((q) => q.y1));
    } else { b.x0 = b.x1 = b.x; b.y0 = b.y1 = b.y; }
  }

  remove(id: number) {
    const b = this.bodies.get(id);
    if (!b) return;
    this.bodies.delete(id);
    if (b.kind !== 'falls') { this.fixedDirty = true; this.wakeIn(b.x0, b.y0, b.x1, b.y1); }
    else this.wakeIn(b.x - b.r * 2, b.y - b.r * 2, b.x + b.r * 2, b.y + b.r * 2);
  }

  has(id: number) { return this.bodies.has(id); }

  place(id: number, x: number, y: number, a: number) {
    const b = this.bodies.get(id);
    if (!b) return;
    if (b.kind === 'falls') { b.x = x; b.y = y; b.a = a; this.wakeBody(b); return; }
    const was = [b.x0, b.y0, b.x1, b.y1];
    b.x = x; b.y = y; b.a = a; b.vx = b.vy = b.va = 0; b.to = null;
    this.placeParts(b);
    this.fixedDirty = true;
    this.wakeIn(Math.min(was[0], b.x0), Math.min(was[1], b.y0), Math.max(was[2], b.x1), Math.max(was[3], b.y1));
  }

  moveTo(id: number, x: number, y: number, a: number) {
    const b = this.bodies.get(id);
    if (!b) return;
    if (b.kind !== 'moved') { this.place(id, x, y, a); return; }
    b.to = { x, y, a };
  }

  setSpeed(id: number, vx: number, vy: number) {
    const b = this.bodies.get(id);
    if (!b || b.kind !== 'falls') return;
    b.vx = vx; b.vy = vy; this.wakeBody(b);
  }

  setSpin(id: number, va: number) {
    const b = this.bodies.get(id);
    if (!b || b.kind !== 'falls') return;
    b.va = va; this.wakeBody(b);
  }

  tune(id: number, opts: BodyOptions) {
    const b = this.bodies.get(id);
    if (!b) return;
    const s = settingsOf({ ...opts, kind: b.kind, shape: b.spec.shape });
    if (opts.bounce !== undefined) b.bounce = s.bounce;
    if (opts.friction !== undefined) b.friction = s.friction;
    if (opts.gravity !== undefined) b.gs = s.gravity;
    if (opts.weight !== undefined) { b.weight = s.weight; if (b.kind === 'falls') this.shapeOf(b); }
    this.wakeBody(b);
  }

  wake(id: number) { const b = this.bodies.get(id); if (b) this.wakeBody(b); }
  private wakeBody(b: Body) { if (b.kind === 'falls' && b.asleep) { b.asleep = false; b.woke = true; } b.still = 0; }
  /** Every falling body in a box woken (what held it moved or went). */
  private wakeIn(x0: number, y0: number, x1: number, y1: number) {
    for (const b of this.bodies.values()) if (b.kind === 'falls' && b.asleep && b.x + b.r > x0 - 2 && b.x - b.r < x1 + 2 && b.y + b.r > y0 - 2 && b.y - b.r < y1 + 2) this.wakeBody(b);
  }

  pose(id: number): Pose | null {
    const b = this.bodies.get(id);
    return b ? { x: b.x, y: b.y, a: b.a, vx: b.vx, vy: b.vy, va: b.va, asleep: b.asleep } : null;
  }

  bumps() { return this.begun; }
  count() { return this.bodies.size; }
  dispose() { this.bodies.clear(); this.fixedParts = []; this.fixedGrid.clear(); this.touching.clear(); }

  // ---------------------------------------------------------------- the step

  step(dt: number) {
    this.begun = [];
    this.met.clear();
    this.touchingNext.clear();
    if (!(dt > 0)) return;
    dt = Math.min(dt, 1 / 20);
    const all = [...this.bodies.values()];
    const balls = all.filter((b) => b.kind === 'falls');
    const moved = all.filter((b) => b.kind === 'moved');
    if (this.fixedDirty) this.buildFixed(all);
    // the moved ones: their speeds from where they're going; what's under where they'll be woken
    let fast = 0;
    for (const m of moved) {
      if (m.to) {
        let da = m.to.a - m.a;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        m.vx = (m.to.x - m.x) / dt; m.vy = (m.to.y - m.y) / dt; m.va = da / dt;
        m.from = { x: m.x, y: m.y, a: m.a };
        const was = [m.x0, m.y0, m.x1, m.y1];
        m.x = m.to.x; m.y = m.to.y; m.a = m.from.a + da; this.placeParts(m);
        this.wakeIn(Math.min(was[0], m.x0), Math.min(was[1], m.y0), Math.max(was[2], m.x1), Math.max(was[3], m.y1));
        m.x = m.from.x; m.y = m.from.y; m.a = m.from.a;
        m.to = null;
        fast = Math.max(fast, Math.hypot(m.vx, m.vy) + Math.abs(m.va) * Math.max(m.x1 - m.x0, m.y1 - m.y0) / 2);
      } else { m.vx = m.vy = m.va = 0; m.from = null; }
    }
    // a ball just woken wakes what rests on it
    for (const b of balls) if (b.woke) { b.woke = false; this.wakeIn(b.x - b.r * 2.2, b.y - b.r * 2.2, b.x + b.r * 2.2, b.y + b.r * 2.2); }
    let least = Infinity, most = 0;
    for (const b of balls) { least = Math.min(least, b.r); most = Math.max(most, b.r); if (!b.asleep) fast = Math.max(fast, Math.hypot(b.vx, b.vy) + Math.abs(this.gravity * b.gs) * dt); }
    const n = balls.length ? Math.max(SIMPLE.stepsLeast, Math.min(SIMPLE.stepsMost, Math.ceil(fast * dt / Math.max(0.5, least * SIMPLE.stepReach)))) : 1;
    const h = dt / n;
    const cell = Math.max(8, most * 2.2);
    const grid = new Map<number, number[]>();
    balls.forEach((b, i) => { b.k = i; });
    for (let k = 1; k <= n; k++) {
      // moved bodies along their way
      for (const m of moved) if (m.from) { m.x = m.from.x + m.vx * h * k; m.y = m.from.y + m.vy * h * k; m.a = m.from.a + m.va * h * k; this.placeParts(m); }
      // balls fall and go
      const air = 1 - SIMPLE.air * h;
      for (const b of balls) {
        if (b.asleep) continue;
        b.vy += this.gravity * b.gs * h;
        b.vx *= air; b.vy *= air;
        b.x += b.vx * h; b.y += b.vy * h; b.a += b.va * h;
      }
      // the balls' grid
      grid.clear();
      for (const b of balls) {
        const key = this.key(Math.floor(b.x / cell), Math.floor(b.y / cell));
        const list = grid.get(key);
        if (list) list.push(b.k); else grid.set(key, [b.k]);
      }
      for (let round = 0; round < SIMPLE.rounds; round++) {
        for (const b of balls) {
          // against fixed and moved parts (a sleeping ball rests where it is)
          if (!b.asleep) {
            let touched = false;
            const gx0 = Math.floor((b.x - b.r) / SIMPLE.cell), gx1 = Math.floor((b.x + b.r) / SIMPLE.cell);
            const gy0 = Math.floor((b.y - b.r) / SIMPLE.cell), gy1 = Math.floor((b.y + b.r) / SIMPLE.cell);
            const seen = gx0 === gx1 && gy0 === gy1 ? null : new Set<number>();
            for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) {
              const list = this.fixedGrid.get(this.key(gx, gy));
              if (!list) continue;
              for (const pi of list) {
                if (seen) { if (seen.has(pi)) continue; seen.add(pi); }
                if (this.hitPart(b, this.fixedParts[pi])) touched = true;
              }
            }
            for (const m of moved) {
              if (b.x + b.r < m.x0 || b.x - b.r > m.x1 || b.y + b.r < m.y0 || b.y - b.r > m.y1) continue;
              for (const q of m.placed) if (this.hitPart(b, q)) touched = true;
            }
            if (touched) {
              const slow = 1 - (SIMPLE.rolling + SIMPLE.rollingByFriction * b.friction) * h;
              b.vx *= slow; b.vy *= slow; b.va *= slow;
            }
          }
          // against the balls near it (each pair once a round)
          const cx = Math.floor(b.x / cell), cy = Math.floor(b.y / cell);
          for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
            const list = grid.get(this.key(gx, gy));
            if (!list) continue;
            for (const j of list) {
              if (j <= b.k) continue;
              const o = balls[j];
              if (b.asleep && o.asleep) continue;
              this.hitBalls(b, o);
            }
          }
        }
      }
    }
    // the moved ones where they were going
    for (const m of moved) if (m.from) { m.x = m.from.x + m.vx * dt; m.y = m.from.y + m.vy * dt; m.a = m.from.a + m.va * dt; this.placeParts(m); }
    // sleep
    for (const b of balls) {
      if (b.asleep) continue;
      if (b.vx * b.vx + b.vy * b.vy < SIMPLE.sleepSpeed ** 2 && Math.abs(b.va) < SIMPLE.sleepSpin) {
        b.still += dt;
        if (b.still > SIMPLE.sleepAfter) { b.asleep = true; b.vx = b.vy = b.va = 0; }
      } else b.still = 0;
    }
    // contacts begun
    for (const key of this.touchingNext) if (!this.touching.has(key)) {
      const a = Math.floor(key / 1e8), b = key - a * 1e8;
      this.begun.push({ a, b, speed: this.met.get(key) ?? 0 });
    }
    [this.touching, this.touchingNext] = [this.touchingNext, this.touching];
  }

  private key(x: number, y: number) { return (x + 32768) * 65536 + (y + 32768); }

  private buildFixed(all: Body[]) {
    this.fixedParts = [];
    this.fixedGrid.clear();
    for (const b of all) if (b.kind === 'fixed') for (const q of b.placed) {
      const i = this.fixedParts.push(q) - 1;
      for (let gx = Math.floor(q.x0 / SIMPLE.cell); gx <= Math.floor(q.x1 / SIMPLE.cell); gx++)
        for (let gy = Math.floor(q.y0 / SIMPLE.cell); gy <= Math.floor(q.y1 / SIMPLE.cell); gy++) {
          const key = this.key(gx, gy), list = this.fixedGrid.get(key);
          if (list) list.push(i); else this.fixedGrid.set(key, [i]);
        }
    }
    this.fixedDirty = false;
  }

  private note(a: number, b: number, speed: number) {
    const key = a < b ? a * 1e8 + b : b * 1e8 + a;
    this.touchingNext.add(key);
    if (speed > (this.met.get(key) ?? -1)) this.met.set(key, speed);
  }

  /** A ball against a fixed or moved part: pushed out, bounced, rubbed. True if they touch. */
  private hitPart(b: Body, q: Placed): boolean {
    if (b.x + b.r < q.x0 || b.x - b.r > q.x1 || b.y + b.r < q.y0 || b.y - b.r > q.y1) return false;
    let nx = 0, ny = 0, pen = 0;
    if (q.t === 0) {
      const dx = b.x - q.x, dy = b.y - q.y, d = Math.hypot(dx, dy), reach = b.r + q.r;
      if (d >= reach) return false;
      if (d > 1e-6) { nx = dx / d; ny = dy / d; } else { nx = 0; ny = -1; }
      pen = reach - d;
    } else if (q.t === 1) {
      const dx = b.x - q.x, dy = b.y - q.y;
      const lx = dx * q.c + dy * q.s, ly = -dx * q.s + dy * q.c;
      const cx = Math.max(-q.hx, Math.min(q.hx, lx)), cy = Math.max(-q.hy, Math.min(q.hy, ly));
      let nlx = 0, nly = 0;
      if (cx === lx && cy === ly) {
        // (its middle inside the box: out the nearest side)
        const ox = q.hx - Math.abs(lx), oy = q.hy - Math.abs(ly);
        if (ox < oy) { nlx = lx < 0 ? -1 : 1; pen = ox + b.r; } else { nly = ly < 0 ? -1 : 1; pen = oy + b.r; }
      } else {
        const ex = lx - cx, ey = ly - cy, d = Math.hypot(ex, ey);
        if (d >= b.r) return false;
        nlx = ex / d; nly = ey / d; pen = b.r - d;
      }
      nx = nlx * q.c - nly * q.s; ny = nlx * q.s + nly * q.c;
    } else {
      const sx = q.bx - q.x, sy = q.by - q.y, len2 = sx * sx + sy * sy;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((b.x - q.x) * sx + (b.y - q.y) * sy) / len2)) : 0;
      const px = q.x + sx * t, py = q.y + sy * t;
      const dx = b.x - px, dy = b.y - py, d = Math.hypot(dx, dy), reach = b.r + q.r;
      if (d >= reach) return false;
      if (d > 1e-6) { nx = dx / d; ny = dy / d; } else { const l = Math.sqrt(len2) || 1; nx = -sy / l; ny = sx / l; }
      pen = reach - d;
    }
    // what it's on moves: its speed where they touch
    const o = q.owner;
    const pcx = b.x - nx * b.r, pcy = b.y - ny * b.r;
    const svx = o.kind === 'moved' ? o.vx - o.va * (pcy - o.y) : 0, svy = o.kind === 'moved' ? o.vy + o.va * (pcx - o.x) : 0;
    b.x += nx * pen; b.y += ny * pen;
    const speed = this.impulse(b, null, nx, ny, svx, svy, Math.max(b.bounce, o.bounce), Math.sqrt(b.friction * o.friction));
    this.note(b.id, o.id, speed);
    return true;
  }

  /** Two balls: pushed apart by their weights, bounced, rubbed. */
  private hitBalls(a: Body, b: Body) {
    const dx = b.x - a.x, dy = b.y - a.y, reach = a.r + b.r;
    if (Math.abs(dx) >= reach || Math.abs(dy) >= reach) return;
    const d2 = dx * dx + dy * dy;
    if (d2 >= reach * reach) return;
    const d = Math.sqrt(d2);
    const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : 1, pen = reach - d;
    // (a sleeping ball hit softly holds where it is, as the floor does)
    const rvn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (a.asleep && -rvn > SIMPLE.wakeHit) this.wakeBody(a);
    if (b.asleep && -rvn > SIMPLE.wakeHit) this.wakeBody(b);
    const ma = a.asleep ? 0 : a.invM, mb = b.asleep ? 0 : b.invM, sum = ma + mb;
    if (sum <= 0) return;
    const push = pen * 0.9 / sum;
    a.x -= nx * push * ma; a.y -= ny * push * ma;
    b.x += nx * push * mb; b.y += ny * push * mb;
    // (a sleeping one is met as a still surface)
    const e = Math.max(a.bounce, b.bounce), mu = Math.sqrt(a.friction * b.friction);
    const speed = b.asleep ? this.impulse(a, null, -nx, -ny, 0, 0, e, mu) : this.impulse(b, a.asleep ? null : a, nx, ny, 0, 0, e, mu);
    this.note(a.id, b.id, speed);
  }

  /**
   * The push between `b` and what it meets along n (from it to b): `a`, another ball, or a surface (null: going at
   * sv). Returns how fast they met (px/s).
   */
  private impulse(b: Body, a: Body | null, nx: number, ny: number, svx: number, svy: number, e: number, mu: number): number {
    // where they touch, from each one's middle
    const rbx = -nx * b.r, rby = -ny * b.r;
    const rax = a ? nx * a.r : 0, ray = a ? ny * a.r : 0;
    const pbx = b.vx - b.va * rby, pby = b.vy + b.va * rbx;
    const pax = a ? a.vx - a.va * ray : svx, pay = a ? a.vy + a.va * rax : svy;
    const rvx = pbx - pax, rvy = pby - pay;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return 0;
    const bounce = -vn < SIMPLE.restBelow ? 0 : e;
    const ma = a ? a.invM : 0, mb = b.invM;
    const jn = -(1 + bounce) * vn / (ma + mb);
    b.vx += jn * mb * nx; b.vy += jn * mb * ny;
    if (a) { a.vx -= jn * ma * nx; a.vy -= jn * ma * ny; }
    // rubbing: the slide where they touch, turned into spin (rolling), at most friction × the push
    const tx = -ny, ty = nx;
    const vt = rvx * tx + rvy * ty;
    const rbt = rbx * ty - rby * tx, rat = rax * ty - ray * tx;
    const ia = a ? a.invI : 0, ib = b.invI;
    const kt = ma + mb + rbt * rbt * ib + rat * rat * ia;
    if (kt > 0 && mu > 0) {
      const jt = Math.max(-mu * jn, Math.min(mu * jn, -vt / kt));
      b.vx += jt * mb * tx; b.vy += jt * mb * ty; b.va += jt * rbt * ib;
      if (a) { a.vx -= jt * ma * tx; a.vy -= jt * ma * ty; a.va -= jt * rat * ia; }
    }
    return -vn;
  }
}
