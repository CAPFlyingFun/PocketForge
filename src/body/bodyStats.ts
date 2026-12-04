// ============================================================
// 🩺 BODY STATS: a person's body as numbers a game can read and show (Joshua, 2026-12-03: "the body stats linked to
// both models (heart rate, breathing, speed, health, water, food, stamina, energy, bathroom, fear, adrenaline, mood,
// temperature, effort) as values a game can read and show with UI pieces, not tied to one game").
//
// THE NUMBERS ARE GALAXY DEFENDERS' (body/vitals.ts, its HeroineVitals, ported unchanged): her heart and breathing run
// on the Character Builder's own lungs and heart (a woman's or a man's, or a saved character's own), her food and
// water on the builder's own gut, her stamina from how hard she works (her speed, a slope, what she carries) against
// what she can (her fitness, thirst, pain, pregnancy...). This file is PocketForge's wiring round it, nothing more:
//   • what it is ON (`BodySubject`): where the copy is, how tall its box is, its model (a man's or a woman's body), its
//     belly and whether she is pregnant, and a Character Builder save's own lungs and heart;
//   • how the game sets it up (`BodySetup`: the 🩺 Body stats behaviour's settings);
//   • its numbers in plain units for blocks, code and UI pieces ({self.vitals.heart}, {Player.vitals.stamina}), and
//     what a game can do to it (eat, drink, the bathroom, sleep, hurt and heal).
//
// HOW FAST IT MOVES: its speed from how far its copy really moved this frame, in metres: the copy's box is as tall as
// the person (BodySetup.tall: 1.68 m a woman, 1.78 a man, unless set). Her stamina, heart, breathing and effort run on
// real seconds; her stomach, bladder, water and sleepiness on the BODY CLOCK (game hours a real hour: 6, GDM's normal,
// a day in 4 real hours).
// ============================================================
import { herWeek } from '@ccbs/sarahlab/baby';
import { readPregnancy } from '@ccbs/sarahlab/pregnancy';
import { HeroineVitals, VITALS_TUNING, lungsOfSave, type HeroineBody, type VitalsReading } from './vitals';

/** A Character Builder save's body, as far as body stats read it. */
export interface SavedBody { readonly model?: string; readonly lungs?: unknown; readonly heart?: unknown; readonly pregnancy?: unknown }

/** What a body's stats are on: kept up by the game (runtime.ts makes one per copy). */
export interface BodySubject {
  /** Its middle on the floor and its height off it (room pixels). */
  readonly cx: number;
  readonly cy: number;
  readonly z: number;
  /** How tall its box is (room pixels): the person's height. */
  readonly h: number;
  /** Its model is a man's body (the builder's male base body, or a character on it). */
  readonly male: boolean;
  /** Its belly now, 0-200 % (the builder's BELLY slider). */
  readonly belly: number;
  /** Its look says she is pregnant. */
  readonly pregnant: boolean;
  /** A Character Builder save's body: its own lungs, heart and pregnancy chart (null: none). */
  readonly saved: SavedBody | null;
  /** Seconds since the last frame. */
  readonly dt: number;
}

/** How a body's stats are set up (the 🩺 Body stats behaviour's settings). */
export interface BodySetup {
  /** A woman's or a man's lungs and heart ('auto': its model's). */
  sex: 'auto' | 'female' | 'male';
  /** Years old (0: GDM's, 28 a woman, 32 a man). */
  age: number;
  /** How tall the person is, metres (0: 1.68 a woman, 1.78 a man): its box's height is this many metres. */
  tall: number;
  /** The body clock: game hours a real hour (6: a day in 4 real hours, GDM's normal). */
  clock: number;
  /** 'auto': pregnant as its look says (a woman's body only); 'off': never. */
  pregnancy: 'auto' | 'off';
}
export const BODY_SETUP_DEFAULT: Readonly<BodySetup> = { sex: 'auto', age: 0, tall: 0, clock: 6, pregnancy: 'auto' };

/** GAME TUNING: who a person is when nothing says (GDM's Blaze and John). */
export const BODY_DEFAULTS = {
  femaleAge: 28, maleAge: 32,
  femaleTall: 1.68, maleTall: 1.78,
  /** Faster than this (m/s) in one frame is a jump to a new place (a room change, a respawn), not running. */
  jumpSpeed: 15,
  /** How quickly its measured speed follows its movement (seconds): a frame's unevenness smoothed away. */
  speedSeconds: 0.12,
} as const;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round1 = (v: number) => Math.round(v * 10) / 10;
const pct = (v: number) => Math.round(clamp(v, 0, 1) * 100);

/** 🩺 One person's body stats. Step it once a frame (the behaviour does: `self.vitals.step()`), read its numbers. */
export class BodyStats {
  private setup: BodySetup = { ...BODY_SETUP_DEFAULT };
  private v: HeroineVitals;
  /** (who it was made for: a new sex or age makes a new body) */
  private madeFor = '';
  private weeksFor = '';
  private last: { x: number; y: number } | null = null;
  private speedMs = 0;
  private r: VitalsReading;

  /** 🔫 Is it fighting now (shooting, swinging)? Set by the game; it works harder and its adrenaline rises. */
  firing = false;
  /** 😨 How much danger it is in now, 0 calm .. 1 terrifying: its fear rises toward it, and fades after. */
  threat = 0;
  /** 🪑 Sitting (its energy comes back faster). */
  seated = false;
  /** 💤 Asleep: its sleepiness goes down, its heart and breathing settle. */
  asleep = false;
  /** 🎒 What it carries besides its own body, kg. */
  load = 0;

  constructor(private readonly subject: BodySubject) {
    this.v = this.makeBody();
    this.r = this.v.reading;
  }

  /** Set it up (the 🩺 Body stats behaviour, as it's made): a new sex or age starts a new body; the rest goes on. */
  configure(setup: Partial<BodySetup> = {}): void {
    const s = { ...BODY_SETUP_DEFAULT, ...this.setup, ...setup };
    this.setup = {
      sex: s.sex === 'female' || s.sex === 'male' ? s.sex : 'auto',
      age: Number.isFinite(Number(s.age)) ? clamp(Number(s.age), 0, 120) : 0,
      tall: Number.isFinite(Number(s.tall)) ? clamp(Number(s.tall), 0, 3) : 0,
      clock: Number.isFinite(Number(s.clock)) ? clamp(Number(s.clock), 0, 3600) : 6,
      pregnancy: s.pregnancy === 'off' ? 'off' : 'auto',
    };
    if (this.who() !== this.madeFor) { this.v = this.makeBody(); this.r = this.v.reading; }
  }

  /** Is it a man's body? (its setting, or its model's) */
  get male(): boolean { return this.setup.sex === 'auto' ? this.subject.male : this.setup.sex === 'male'; }
  private get age(): number { return this.setup.age > 0 ? this.setup.age : this.male ? BODY_DEFAULTS.maleAge : BODY_DEFAULTS.femaleAge; }
  /** How tall it is, metres. */
  get tall(): number { return this.setup.tall > 0 ? this.setup.tall : this.male ? BODY_DEFAULTS.maleTall : BODY_DEFAULTS.femaleTall; }
  private who(): string { return `${this.male ? 'm' : 'f'}${this.age}`; }

  /** Its body for the vitals: its sex, age, and a save's own lungs and heart (or its sex's). */
  private makeBody(): HeroineVitals {
    this.madeFor = this.who();
    this.weeksFor = '';
    const saved = this.subject.saved;
    const own = saved && (saved.lungs != null || saved.heart != null) ? lungsOfSave({ ...saved, model: this.male ? 'male-base' : 'v2-body' }) : {};
    const body: HeroineBody = { age: this.age, weeks: 0, male: this.male, ...own };
    const v = new HeroineVitals(body);
    v.gameHoursPerSecond = this.setup.clock / 3600;
    return v;
  }

  /** How many weeks pregnant (0: not): off her own chart (a save's), by her belly -- GDM's PregnancyPlan.weekFor. */
  private weeksNow(): number {
    const s = this.subject;
    if (this.male || this.setup.pregnancy === 'off' || !s.pregnant) return 0;
    return Math.round(herWeek(clamp(s.belly, 0, 200), 1, readPregnancy(s.saved?.pregnancy)) * 10) / 10;
  }

  /** It has been moved on at least once (a 🩺 Body stats behaviour steps it): its numbers are live. */
  get stepped(): boolean { return this.last !== null; }

  /** ⏱ Move it on by a frame (the 🩺 behaviour does, every frame): its speed from how far its copy moved. */
  step(dt: number = this.subject.dt): void {
    if (!(dt > 0)) return;
    const s = this.subject;
    // (pregnant or not, how far along: only worked out again when her belly or pregnancy change)
    const wk = `${s.pregnant}|${Math.round(s.belly * 10)}|${this.setup.pregnancy}`;
    if (wk !== this.weeksFor) { this.weeksFor = wk; this.v.setWeeks(this.weeksNow()); }
    // its speed: how far its middle moved, in metres (its box is as tall as the person)
    const mPerPx = this.tall / Math.max(1, s.h);
    let want = 0;
    if (this.last) {
      const ms = Math.hypot(s.cx - this.last.x, s.cy - this.last.y) * mPerPx / dt;
      want = ms > BODY_DEFAULTS.jumpSpeed ? 0 : ms;
    }
    this.last = { x: s.cx, y: s.cy };
    this.speedMs += (want - this.speedMs) * (1 - Math.exp(-dt / BODY_DEFAULTS.speedSeconds));
    this.v.gameHoursPerSecond = this.setup.clock / 3600;
    this.v.step(Math.min(dt, 0.25), {
      speed: this.speedMs, firing: !!this.firing, threat: clamp(Number(this.threat) || 0, 0, 1),
      seated: !!this.seated, asleep: !!this.asleep, loadKg: Math.max(0, Number(this.load) || 0),
    });
    this.r = this.v.reading;
  }

  // ---------- its numbers (for blocks, code and UI: {self.vitals.heart}) ----------
  /** ❤️ Heart rate, beats a minute. */
  get heart(): number { return Math.round(this.r.heartRate); }
  /** 🫁 Breathing, breaths a minute. */
  get breathing(): number { return Math.round(this.r.breathsPerMinute); }
  /** 🏃 Speed, miles an hour (km/h: speedKmh; metres a second: speedMs). */
  get speed(): number { return round1(this.speedMs * 2.23694); }
  get speedKmh(): number { return round1(this.speedMs * 3.6); }
  get speedMetres(): number { return Math.round(this.speedMs * 100) / 100; }
  /** ⛑️ Health, 0-100. */
  get health(): number { return Math.round(clamp(this.r.health / VITALS_TUNING.health.most, 0, 1) * 100); }
  /** 💧 Water, 0-100 (half: balanced; under a third: thirsty). */
  get water(): number { return pct(this.r.water); }
  /** 🍽️ Food, 0-100 (what's in its stomach; under a third: hungry). */
  get food(): number { return pct(this.r.food); }
  /** ⚡️ Stamina, 0-100 (of its whole pool: a tired body's pool is smaller, staminaPool). */
  get stamina(): number { return pct(this.r.stamina); }
  get staminaPool(): number { return pct(this.r.staminaPool); }
  /** 🔋 Energy, 0-100 (its sleepiness over the day and how tired it is). */
  get energy(): number { return pct(this.r.energy); }
  /** 🚽 Bathroom, 0-100 (its bladder or bowels, the fuller). */
  get bathroom(): number { return pct(this.r.bathroom); }
  /** 🚽 Its urge: 0 none, 1 needs to go, 2 badly. */
  get bathroomUrge(): number { return this.r.bathroomUrge; }
  /** 🚽 Seconds until it must go, from 85 % full (-1: not yet). */
  get bathroomEta(): number { return this.r.bathroomEta == null ? -1 : Math.round(this.r.bathroomEta); }
  /** 👻 Fear, 0-100. */
  get fear(): number { return pct(this.r.fear); }
  /** 🔥 Adrenaline, 0-100. */
  get adrenaline(): number { return pct(this.r.adrenaline); }
  /** 🙂 Mood, 0-100 (from its needs), and as a face. */
  get mood(): number { return pct(this.r.mood); }
  get moodFace(): string { const m = this.r.mood; return m >= 0.75 ? '😄' : m >= 0.5 ? '🙂' : m >= 0.25 ? '😟' : '😫'; }
  /** 🌡️ Temperature, °F (°C: temperatureC). */
  get temperature(): number { return round1(this.r.temperature * 9 / 5 + 32); }
  get temperatureC(): number { return round1(this.r.temperature); }
  /** 💪 Effort, % of what it can (over 100 working past it: uphill, hurt, pregnant). */
  get effort(): number { return Math.round(this.r.effort * 100); }
  /** 🏋️ Fitness, 0-100 (20 to start, GDM's). */
  get fitness(): number { return Math.round(this.v.fitness * 100); }
  set fitness(v: number) { this.v.fitness = clamp(Number(v) || 0, 0, 100) / 100; }
  /** 🍽️ 💧 Hungry, thirsty now. */
  get hungry(): boolean { return this.r.hunger > 0; }
  get thirsty(): boolean { return this.r.thirst > 0; }
  /** 🤰 Weeks pregnant (0: not). */
  get weeks(): number { return this.v.weeksPregnant; }
  /** Its health is above 0. */
  get alive(): boolean { return this.v.alive; }
  /** Every number GDM's body keeps, as GDM reads it (for code that wants more: breath litres, workload, pain...). */
  get reading(): VitalsReading { return this.r; }

  // ---------- what a game can do to it ----------
  /** 🍽️ Eat: millilitres of food (a snack bar 150, a small meal 400, a full meal 700) and of water with it. */
  eat(foodMl: number = 400, waterMl: number = 0): void { this.v.consume(Math.max(0, Number(foodMl) || 0), Math.max(0, Number(waterMl) || 0)); this.r = this.v.reading; }
  /** 💧 Drink: millilitres of water (a sip 100, a bottle 500). */
  drink(ml: number = 250): void { this.eat(0, ml); }
  /** 🚽 Use the bathroom: its bladder emptied, and its bowels if it needed to go. Returns how long a visit takes (s). */
  relieve(): number { const visit = this.v.bathroomVisit(); this.v.relieve(visit.bowels); this.r = this.v.reading; return visit.seconds; }
  /** 🩹 Hurt by `amount` health (0-100); heal: mended by it. A hurt frightens it and its adrenaline jumps. */
  hurt(amount: number = 10): void { this.v.changeHealth(-Math.abs(Number(amount) || 0) * VITALS_TUNING.health.most / 100); this.r = this.v.reading; }
  heal(amount: number = 10): void { this.v.changeHealth(Math.abs(Number(amount) || 0) * VITALS_TUNING.health.most / 100); this.r = this.v.reading; }
  /** 💤 Sleep `hours` game hours at once (or pass them awake: asleep false): its gut, water, sleepiness and tiredness move on. */
  sleep(hours: number = 8, asleep = true): void { this.v.passTime(clamp(Number(hours) || 0, 0, 72), !!asleep); this.r = this.v.reading; }
  /** Set its food, water or energy at once, 0-100 (a game that starts it hungry, thirsty or tired). */
  setFood(v: number): void { this.v.setFoodBar(clamp(Number(v) || 0, 0, 100) / 100); this.r = this.v.reading; }
  setWater(v: number): void { this.v.setWaterBar(clamp(Number(v) || 0, 0, 100) / 100); this.r = this.v.reading; }
  setEnergy(v: number): void { this.v.setEnergy(clamp(Number(v) || 0, 0, 100) / 100); this.r = this.v.reading; }
  /** Its bladder set to millilitres (600 full; 300 needs to go). */
  setBladder(ml: number): void { this.v.setBladder(Math.max(0, Number(ml) || 0)); this.r = this.v.reading; }
}
