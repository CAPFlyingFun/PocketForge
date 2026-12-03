// physics/advanced.ts
// ------------------------------------------------------------
// 🧱 ADVANCED PHYSICS: Box2D (planck.js, MIT), for a game whose falling things tumble, stack and spin -- crates,
// boxes, a cup knocked over. Picked in ⚙️ Game › 🎱 Physics; the same bodies, settings and blocks as SIMPLE.
//
// Box2D works in metres: PX_PER_M pixels are a metre here (GAME TUNING: it's happiest with things 0.1 to 10 m).
// A falling body's shape is its own: round, a box, a cup (three walls, tumbling as one); a track (a room path) is a
// chain of edges and is never a falling body (Box2D's chains are fixed or moved), so a falling track is fixed.
// A moved body (dragged, gliding) is Box2D's kinematic: its speed each step is what takes it where it was put.
// ------------------------------------------------------------
import { Box, Chain, Circle, World, type Body as PBody, type Contact } from 'planck';
import { cupWalls, settingsOf, type BodyOptions, type Bump, type PhysicsWorld, type Pose, type ShapeSpec } from './world';

/** Pixels a metre (GAME TUNING). */
export const PX_PER_M = 32;
const M = PX_PER_M;

interface Entry { body: PBody; spec: ShapeSpec; kind: 'falls' | 'fixed' | 'moved'; to: { x: number; y: number; a: number } | null }

export class AdvancedWorld implements PhysicsWorld {
  readonly engine = 'advanced' as const;
  private world = new World({ gravity: { x: 0, y: 1440 / M } });
  private bodies = new Map<number, Entry>();
  private begun: Bump[] = [];

  constructor() {
    this.world.on('begin-contact', (c: Contact) => {
      const fa = c.getFixtureA(), fb = c.getFixtureB();
      if (fa.isSensor() || fb.isSensor()) return;
      const a = fa.getBody(), b = fb.getBody();
      const ia = a.getUserData() as number, ib = b.getUserData() as number;
      const wm = c.getWorldManifold(null);
      let speed = 0;
      if (wm && wm.pointCount > 0) {
        const p = wm.points[0];
        const va = a.getLinearVelocityFromWorldPoint(p), vb = b.getLinearVelocityFromWorldPoint(p);
        speed = Math.max(0, ((va.x - vb.x) * wm.normal.x + (va.y - vb.y) * wm.normal.y) * M);
      }
      this.begun.push({ a: Math.min(ia, ib), b: Math.max(ia, ib), speed });
    });
  }

  get gravity() { return this.world.getGravity().y * M; }
  set gravity(g: number) { this.world.setGravity({ x: 0, y: g / M }); }

  add(id: number, spec: ShapeSpec, opts: BodyOptions, x: number, y: number, a: number) {
    if (this.bodies.has(id)) this.remove(id);
    const s = settingsOf(opts);
    // (a track can't fall in Box2D: it's fixed)
    const kind = s.shape === 'path' && s.kind === 'falls' ? 'fixed' : s.kind;
    const body = this.world.createBody({
      type: kind === 'falls' ? 'dynamic' : kind === 'moved' ? 'kinematic' : 'static',
      position: { x: x / M, y: y / M }, angle: a, fixedRotation: !s.spins,
      linearDamping: 0.02, angularDamping: 0.05,
    });
    body.setUserData(id);
    body.setGravityScale(s.gravity);
    const fix = { density: s.weight, friction: s.friction, restitution: s.bounce };
    const k = s.size;
    if (s.shape === 'round') {
      const r = Math.max(0.5, Math.min(spec.w, spec.h) / 2 * k) / M;
      body.createFixture(new Circle(r), fix);
      // (a small fast ball doesn't pass through a thin wall)
      if (kind === 'falls' && r * M < 20) body.setBullet(true);
    } else if (s.shape === 'box') body.createFixture(new Box(Math.max(0.5, spec.w / 2 * k) / M, Math.max(0.5, spec.h / 2 * k) / M), fix);
    else if (s.shape === 'cup') for (const w of cupWalls(spec.w * k, spec.h * k, s.wall)) body.createFixture(new Box(w.hx / M, w.hy / M, { x: w.x / M, y: w.y / M }, 0), fix);
    else {
      const pts = (spec.points ?? []).map((p) => ({ x: p.x / M, y: p.y / M }));
      // (points too close together break a chain: they're merged)
      const kept = pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) > 0.01);
      if (kept.length >= 2) body.createFixture(new Chain(kept, !!spec.closed && kept.length > 2), fix);
    }
    this.bodies.set(id, { body, spec, kind, to: null });
  }

  remove(id: number) {
    const e = this.bodies.get(id);
    if (!e) return;
    this.world.destroyBody(e.body);
    this.bodies.delete(id);
  }

  has(id: number) { return this.bodies.has(id); }

  place(id: number, x: number, y: number, a: number) {
    const e = this.bodies.get(id);
    if (!e) return;
    e.body.setTransform({ x: x / M, y: y / M }, a);
    if (e.kind === 'moved') { e.body.setLinearVelocity({ x: 0, y: 0 }); e.body.setAngularVelocity(0); e.to = null; }
    e.body.setAwake(true);
  }

  moveTo(id: number, x: number, y: number, a: number) {
    const e = this.bodies.get(id);
    if (!e) return;
    if (e.kind !== 'moved') { this.place(id, x, y, a); return; }
    e.to = { x, y, a };
  }

  setSpeed(id: number, vx: number, vy: number) {
    const e = this.bodies.get(id);
    if (!e || e.kind !== 'falls') return;
    e.body.setLinearVelocity({ x: vx / M, y: vy / M });
    e.body.setAwake(true);
  }

  setSpin(id: number, va: number) {
    const e = this.bodies.get(id);
    if (!e || e.kind !== 'falls') return;
    e.body.setAngularVelocity(va);
    e.body.setAwake(true);
  }

  tune(id: number, opts: BodyOptions) {
    const e = this.bodies.get(id);
    if (!e) return;
    const s = settingsOf(opts);
    for (let f = e.body.getFixtureList(); f; f = f.getNext()) {
      if (opts.bounce !== undefined) f.setRestitution(s.bounce);
      if (opts.friction !== undefined) f.setFriction(s.friction);
      if (opts.weight !== undefined) f.setDensity(s.weight);
    }
    if (opts.weight !== undefined) e.body.resetMassData();
    if (opts.gravity !== undefined) e.body.setGravityScale(s.gravity);
    e.body.setAwake(true);
  }

  wake(id: number) { this.bodies.get(id)?.body.setAwake(true); }

  pose(id: number): Pose | null {
    const e = this.bodies.get(id);
    if (!e) return null;
    const p = e.body.getPosition(), v = e.body.getLinearVelocity();
    return { x: p.x * M, y: p.y * M, a: e.body.getAngle(), vx: v.x * M, vy: v.y * M, va: e.body.getAngularVelocity(), asleep: !e.body.isAwake() };
  }

  step(dt: number) {
    this.begun = [];
    if (!(dt > 0)) return;
    dt = Math.min(dt, 1 / 20);
    // moved bodies: the speed that takes each where it was put
    for (const e of this.bodies.values()) {
      if (e.kind !== 'moved') continue;
      if (e.to) {
        const p = e.body.getPosition();
        let da = e.to.a - e.body.getAngle();
        da = Math.atan2(Math.sin(da), Math.cos(da));
        e.body.setLinearVelocity({ x: (e.to.x / M - p.x) / dt, y: (e.to.y / M - p.y) / dt });
        e.body.setAngularVelocity(da / dt);
        e.to = null;
      } else { e.body.setLinearVelocity({ x: 0, y: 0 }); e.body.setAngularVelocity(0); }
    }
    this.world.step(dt, 8, 3);
  }

  bumps() { return this.begun; }
  count() { return this.bodies.size; }
  dispose() { for (const e of this.bodies.values()) this.world.destroyBody(e.body); this.bodies.clear(); }
}
