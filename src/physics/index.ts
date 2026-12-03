// physics/index.ts
// ------------------------------------------------------------
// 🎱 A game's physics world, from its settings (⚙️ Game › 🎱 Physics): SIMPLE (our own: many balls) or ADVANCED
// (Box2D: tumbling and stacking). See world.ts for what both share.
// ------------------------------------------------------------
import { AdvancedWorld } from './advanced';
import { SimpleWorld } from './simple';
import type { PhysicsWorld } from './world';

export type { BodyKind, BodyOptions, BodyShape, Bump, PhysicsWorld, Pose, ShapeSpec } from './world';

/** A game's physics settings (ProjectSettings.physics), each left out at its default. */
export interface PhysicsSettings {
  /** ⚡ simple (our own, many balls) or 🧱 advanced (Box2D). */
  engine?: 'simple' | 'advanced';
  /** Its pull down, px a frame² (at 60 frames a second, as the game's own gravity): 0.4. */
  gravity?: number;
  /** The most bodies at once (a copy past it isn't made: a phone keeps up): 600. */
  most?: number;
}

/** GAME TUNING: a game's physics as it's left. */
export const PHYSICS_DEFAULTS = Object.freeze({ engine: 'simple' as const, gravity: 0.4, most: 600 });

/** Its settings, bounded. */
export function physicsOf(s: PhysicsSettings | undefined) {
  const g = Number(s?.gravity), most = Math.floor(Number(s?.most));
  return {
    engine: s?.engine === 'advanced' ? 'advanced' as const : 'simple' as const,
    gravity: Number.isFinite(g) ? Math.max(-5, Math.min(5, g)) : PHYSICS_DEFAULTS.gravity,
    most: Number.isFinite(most) && most > 0 ? Math.min(5000, most) : PHYSICS_DEFAULTS.most,
  };
}

/** A world for these settings (gravity in px a frame² → px a second²). */
export function makeWorld(s: PhysicsSettings | undefined): PhysicsWorld {
  const p = physicsOf(s);
  const w: PhysicsWorld = p.engine === 'advanced' ? new AdvancedWorld() : new SimpleWorld();
  w.gravity = p.gravity * 3600;
  return w;
}
