// ----------------------------------------------------------------------------
// 🩺 PORTED FROM GALAXY DEFENDERS: MOTHERLANDS (CAPFlyingFun/galaxy-defenders-motherlands, v0.2.187,
// Game/src/vitals/training.ts), unchanged but for its imports: GDM reads the Character Builder as @charb/, PocketForge as
// @ccbs/ (its copy, ccbs/). Keep it the same as GDM's so its tuning can be copied over again; PocketForge's own wiring
// is body/bodyStats.ts. (Joshua, 2026-12-03: "the body stats linked to both models ... as values a game can read")
// ----------------------------------------------------------------------------
// ============================================================================
// training.ts -- TRAINING THAT IMPROVES BY ITSELF: her fitness and her three upgrades (Endurance, Recovery, Strength)
// grow from what she actually does, as Beyond Extinction's characters do.
//
// Joshua, 2026-11-28, on how fitness is earned: "thinking like how we have in Beyond Extinction (Godot) with automatic
// gradual improvements over time." Beyond Extinction's `characters/progression.gd` (read, not copied: its numbers are
// GDScript tuning) works like this, and so does this file:
//   - NO POINTS TO SPEND. Each discipline is fed by the action that trains it (there: sprinting and swimming feed
//     endurance, holding a breath feeds the lungs, hits survived feed vitality), so you only get better at what you do.
//   - Each discipline keeps its XP, and its BONUS is   cap x xp / (xp + halfway):   fast at first, slower and slower
//     after, closer and closer to its cap and never reaching it (at `halfway` XP it is half way there).
//   - Training only helps: nothing fades.
//   - A quiet cue at each LEVEL STEP (every `levelStep` of bonus, 0.08 there and here): a small notice in the game.
//   - Saved with the character (vitals/trainingKeeper.ts keeps it on the phone).
//
// GDM's four, and what trains each (VITALS_TUNING.training.feed has every number):
//   FITNESS (cardio, shown 0-100; Joshua's starting 20 is the FLOOR, and it climbs toward 100): every second at a real
//     effort, weighted by how hard: nothing at a walk, from a little under a jog's relative effort up, 1 a second at a
//     run's, more for a sprint, up a hill or firing on the move. As she gets fitter the same pace is less of an effort
//     for her (her capacity is her fitness), so it trains her less: to keep improving she has to go harder, as people do.
//   ENDURANCE (her stamina pool, up to 150 points): every second her pool is draining (a jog, a run, a sprint, a hill:
//     anything past what she can keep up for ever), counted double near empty: long efforts that go deep into her pool.
//   RECOVERY (her refill, up to 30% faster): every second she is getting her breath back from LOW: refilling under 30%
//     of her pool, or, once she has run herself empty, all the way back to 50%.
//   STRENGTH (hills and loads up to 15% easier): the extra work a slope or a load adds (her pregnancy's weight too).
//
// It is pure numbers: no 3D, no page, no saving. HeroineVitals feeds it once a step (`feed`) and reads its values back;
// the keeper saves it and shows its cues.
// ============================================================================

import { VITALS_TUNING } from './vitals';

/** The four things she trains. */
export type Discipline = 'fitness' | 'endurance' | 'recovery' | 'strength';
export const DISCIPLINES: readonly Discipline[] = ['fitness', 'endurance', 'recovery', 'strength'];

/** What one step of her vitals did, for her training (HeroineVitals.step fills one each step). */
export interface TrainingFeed {
  /** real seconds this step */
  dt: number;
  /** her relative effort this step (her workload over her capacity: 1 is a fresh sprint at starting fitness) */
  effort: number;
  /** her stamina, points, before and after this step, and the most she can have now (her pool: her base x her energy) */
  staminaBefore: number;
  staminaAfter: number;
  pool: number;
  /** what her stamina did this step, points a second (+ refilling, - draining) */
  rate: number;
  /** the work hills and loads added this step, before Strength's ease, in shares of a fresh sprint's work */
  extraWork: number;
}

/** What is saved of her training: the XP of each discipline (the values follow from it). */
export interface TrainingSave {
  readonly v: 1;
  readonly xp: Readonly<Record<Discipline, number>>;
}

/** XP all at nought: where every character starts (fitness at its floor, 20). */
const NONE = (): Record<Discipline, number> => ({ fitness: 0, endurance: 0, recovery: 0, strength: 0 });
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/**
 * HOW HARD AN EFFORT IS, FOR HER FITNESS (VITALS_TUNING.training.feed): 0 at `hardFrom` and under (a walk is 0.3, a
 * jog 0.6 at starting fitness), 1 at `hardAt` (a run's 0.8), on along the same line above it (a sprint's 1.0 about
 * 1.6), never more than `hardMost`.
 */
export function hardness(effort: number): number {
  const f = VITALS_TUNING.training.feed;
  return clamp((effort - f.hardFrom) / (f.hardAt - f.hardFrom), 0, f.hardMost);
}

/** One character's training. Make one per character, `feed` it every step (HeroineVitals does), read its values. */
export class Training {
  /** Each discipline's XP (see the file's head for what earns it). Only ever grows, but for `setValue` and `reset`. */
  private readonly xp: Record<Discipline, number> = NONE();
  /** Each discipline's level as last told (a level step crossed since is a level-up). */
  private readonly told: Record<Discipline, number> = NONE();
  /** The level-ups not yet taken by the game (`takeLevelUps`), oldest first. */
  private ups: Discipline[] = [];
  /** She has run herself empty and not yet got back to `recoveryAfterEmpty` of her pool: all that refill is recovery. */
  private fromEmpty = false;
  /**
   * TRAINING SPEED, TO TEST (Settings -> TEST TOOLS -> Training speed: 1x, 10x, 100x): every XP earned times this, so
   * Joshua can watch the curve and the cues without hours of play. 1 in a real game.
   */
  speed = 1;

  constructor(save?: TrainingSave | null) {
    if (save) this.load(save);
  }

  /** A discipline's BONUS, 0 .. its cap: Beyond Extinction's curve, cap x xp / (xp + halfway). */
  bonus(d: Discipline): number {
    const T = VITALS_TUNING.training, x = Math.max(0, this.xp[d]);
    return (T.cap[d] * x) / (x + T.halfway[d]);
  }

  /**
   * A discipline's VALUE, 0 .. 1, as HeroineVitals reads it: fitness is the floor (`startFitness`, 20 of 100) plus its
   * bonus; the three upgrades are their bonus (1 would be the whole upgrade: 150 points, a 30% quicker refill, hills
   * 15% easier).
   */
  value(d: Discipline): number {
    return (d === 'fitness' ? VITALS_TUNING.training.startFitness : 0) + this.bonus(d);
  }

  get fitness(): number { return this.value('fitness'); }
  get endurance(): number { return this.value('endurance'); }
  get recovery(): number { return this.value('recovery'); }
  get strength(): number { return this.value('strength'); }

  /** A discipline's XP now (for the readout and the simulation). */
  xpOf(d: Discipline): number { return this.xp[d]; }

  /** A discipline's level: how many level steps (`levelStep`, 0.08 of bonus) it has climbed. */
  level(d: Discipline): number {
    return Math.floor(this.bonus(d) / VITALS_TUNING.training.levelStep + 1e-9);
  }

  /**
   * ONE STEP OF WHAT SHE DID, turned into XP (VITALS_TUNING.training.feed). Called by HeroineVitals.step after it has
   * worked out her effort and her stamina; each discipline's level step crossed is kept for `takeLevelUps`.
   */
  feed(f: TrainingFeed): void {
    const T = VITALS_TUNING.training.feed, dt = f.dt;
    if (!(dt > 0)) return;
    const pool = f.pool;
    // (no pool to speak of, her energy all gone: only a walk, nothing to drain or refill)
    const hasPool = pool > 0.5;
    const shareAfter = hasPool ? f.staminaAfter / pool : 1;

    // FITNESS: seconds at a real effort, weighted by how hard (`hardness`)
    const fitness = hardness(f.effort) * dt;

    // ENDURANCE: seconds her pool is draining, more the deeper into it she is (1 a second full, 1 + `enduranceDeep`
    // near empty)
    const endurance = hasPool && f.rate < 0 && f.staminaBefore > 0 ? (1 + T.enduranceDeep * (1 - shareAfter)) * dt : 0;

    // RECOVERY: seconds refilling from low. Run empty, the whole way back to `recoveryAfterEmpty` counts; otherwise
    // only under `recoveryUnder`. Only the part of this step spent under that line (a long step, such as the minute
    // steps of a night's sleep, crosses it part way)
    if (hasPool && f.staminaAfter <= T.emptyBelow * pool) this.fromEmpty = true;
    let recovery = 0;
    if (hasPool && f.rate > 0) {
      const line = (this.fromEmpty ? T.recoveryAfterEmpty : T.recoveryUnder) * pool;
      if (f.staminaBefore < line) recovery = Math.min(dt, (Math.min(f.staminaAfter, line) - f.staminaBefore) / f.rate);
    }
    if (hasPool && shareAfter >= T.recoveryAfterEmpty) this.fromEmpty = false;

    // STRENGTH: the extra work of hills and loads, `strengthUnit` of it a second making 1 a second
    const strength = (Math.max(0, f.extraWork) / T.strengthUnit) * dt;

    const speed = Math.max(0, this.speed);
    this.add('fitness', fitness * speed);
    this.add('endurance', endurance * speed);
    this.add('recovery', Math.max(0, recovery) * speed);
    this.add('strength', strength * speed);
  }

  /** XP added to a discipline; a level step crossed is a level-up (once each, as Beyond Extinction's `leveled`). */
  private add(d: Discipline, amount: number): void {
    if (!(amount > 0)) return;
    this.xp[d] += amount;
    const level = this.level(d);
    if (level > this.told[d]) {
      this.told[d] = level;
      this.ups.push(d);
    }
  }

  /** The level-ups since last asked, oldest first (the game shows them as cues), and the list cleared. */
  takeLevelUps(): Discipline[] {
    if (!this.ups.length) return [];
    const ups = this.ups;
    this.ups = [];
    return ups;
  }

  /**
   * TO TEST (Settings -> TEST TOOLS sliders): a discipline set to `value` (0..1, as `value` reads it; fitness from its
   * floor) by giving it the XP that makes it: the curve turned round, xp = halfway x bonus / (cap - bonus). Its level is
   * set to match, so no cue is shown for it. A value at or past the cap is held just under it (the curve never gets
   * there).
   */
  setValue(d: Discipline, value: number): void {
    const T = VITALS_TUNING.training;
    const bonus = clamp(value - (d === 'fitness' ? T.startFitness : 0), 0, T.cap[d] * 0.999);
    this.xp[d] = (T.halfway[d] * bonus) / (T.cap[d] - bonus);
    this.told[d] = this.level(d);
  }

  /** Everything back to the start (Settings -> TEST TOOLS -> Reset training): fitness 20, no upgrades. */
  reset(): void {
    for (const d of DISCIPLINES) { this.xp[d] = 0; this.told[d] = 0; }
    this.ups = [];
    this.fromEmpty = false;
  }

  /** What is kept on the phone. */
  save(): TrainingSave {
    return { v: 1, xp: { ...this.xp } };
  }

  /** Back from a save: its XP, each level set to match (a load never shows old level-ups again, as in BE). */
  load(save: TrainingSave): void {
    for (const d of DISCIPLINES) {
      const x = Number(save?.xp?.[d]);
      this.xp[d] = Number.isFinite(x) && x > 0 ? x : 0;
      this.told[d] = this.level(d);
    }
    this.ups = [];
  }
}

/**
 * THE CUES, AT MOST ONE EVERY FEW SECONDS (VITALS_TUNING.training.cueGap): level-ups waiting are shown one at a time,
 * the oldest first ("💪 Mary's endurance improved"). Pure: the game tells it the time and shows what it gives back.
 */
export class TrainingCues {
  private waiting: string[] = [];
  private lastAt = -Infinity;

  /** A level-up of `who`'s `discipline`, to be shown. */
  push(who: string, discipline: Discipline): void {
    const text = `💪 ${who}'s ${discipline} improved`;
    // (the same cue already waiting is not shown twice: at 100x training speed several steps can come at once)
    if (!this.waiting.includes(text)) this.waiting.push(text);
  }

  /** The cue to show now (`now` in seconds of any one clock), or null: nothing waiting, or one was shown too lately. */
  next(now: number): string | null {
    if (!this.waiting.length || now - this.lastAt < VITALS_TUNING.training.cueGap) return null;
    this.lastAt = now;
    return this.waiting.shift() ?? null;
  }
}
