/**
 * A SKIRT'S WAIST CORD (Joshua, 2026-12-03, of the pencil skirt's top: "skirts have elastic bands at the top so it stays
 * pretty consistent all around and the top doesn't fold over… can you add a 0.5mm round cord along the top of the skirt
 * and actually make it like a real skirt and you can adjust how tight or loose to set it, but the default is just enough
 * to stop it from falling, and it should… automatically sit and fall like above her hip bone, and her hips would naturally
 * hold it in place?").
 *
 * - A CLOSED LOOP OF ELASTIC, a point a column of the skirt (its ring's columns, each kept to its own way round her from the
 *   skirt's axis: it can move up and down her and in and out, never round her), simulated every frame in her REST FRAME as
 *   her pelvis carries it (so it goes where her hips go, and falls and settles on her by itself as she moves):
 *   - GRAVITY pulls it down (her rest frame's down as she is posed: seated, her pelvis tips back and so does that down);
 *   - ITS ELASTIC pulls it in where it is longer than its own length (it never pushes: a cord goes slack);
 *   - HER SKIN pushes it out (each point kept `standOff` out of the plane of the nearest of her skin, as found last frame).
 *   On her hips, which widen downward, the elastic's pull inward turns into a lift up her skin, and the cord comes to rest
 *   where her hips are just too wide for it to go lower. Under a bump it drops under the belly in front, where she narrows
 *   going down, and rests over her seat behind.
 * - ITS LENGTH at TIGHTNESS 50%, the default ("just enough to stop it from falling"), is `grip` shorter than the skirt's
 *   ring as it was cut (`SKIRT_LATCH`'s line round her): it presses on her there, and HER SKIN HOLDS IT by that press
 *   (`friction`). Looser is longer, `slack` at the slider's end: it presses less, slides down her, and stops lower where
 *   her hips are wide enough to grip it again; tighter is shorter: it presses harder and stays put. It never goes more
 *   than `mostDrop` under where it was cut (a cord let out further would leave the skirt hanging from nothing).
 * - ROUND, `diameter` across (his 0.5 mm), and drawn as the skirt's top wrapped round it: a tube `casing` across along the
 *   skirt's top edge, in the skirt's colour (`cordTubePoints`).
 *
 * Pure: no three. Metres; her rest frame (the skirt draft's).
 */

/** GAME TUNING but `diameter` (his). */
export const SKIRT_CORD = Object.freeze({
  /** his: "a 0.5mm round cord" (metres) */
  diameter: 0.0005,
  /**
   * the skirt's top wrapped round it, as it is drawn: its fabric round the cord, in the skirt's own colour, this far across
   * (his: "or even 1mm would be big enough and not visible…. The best is to somehow wrap the top fabric around it like real
   * cloth with sewing… but it can be faked")
   */
  casing: 0.001,
  /** TIGHTNESS where a skirt says nothing: the cord exactly the length of the ring as cut */
  tight: 0.5,
  /** at TIGHTNESS 50% the cord is this share shorter than the ring as cut: it grips her there, and her skin holds it */
  grip: 0.02,
  /** ...and at TIGHTNESS 0 this share longer than that, at 1 this share shorter */
  slack: 0.06,
  /** her skin's hold on it: a point slides along her only as far as it goes past this share of how hard it presses on her */
  friction: 0.5,
  /** metres a second squared */
  gravity: 9.81,
  /** of its speed lost a second (it settles, it does not bounce on her) */
  damping: 10,
  /** constraint rounds a step, and steps a frame */
  rounds: 12, steps: 2,
  /** how far off the plane of her skin each point keeps (metres) */
  standOff: 0.002,
  /**
   * never further under where it was cut, nor over it (metres). MEASURED 2026-12-03 in the room (the pencil, no bikini
   * bottom): standing at 0% it settles at most 3.1 cm under where it was cut (in front, where she narrows going down);
   * seated at 100%, with 15 cm, it was caught under her seat behind (as she sits down from standing it is laid on her
   * afresh, where her seat spreads) and its front was pushed up between her bump and her thighs, 6.7 cm over its cut.
   */
  mostDrop: 0.02, mostRise: 0.01,
  /** what it collides with where a skirt gives it her outline: 'skin' (the nearest of her under each point) or 'outline' (`WaistCord.mode`) */
  collide: 'skin' as 'skin' | 'outline',
  /** ...nor further out from the skirt's axis than it was cut (metres): seated at her 200% her thighs, come up under her bump, carried its front out along them, and it lay a third as long again as its own, in teeth (MEASURED in the room) */
  mostOut: 0.03,
  /** rounds of a half its start's heights are evened round the loop (with her outline) */
  startEven: 24,
  /** it starts this much over the ring as cut where her outline lets it, and on her outline there (metres; his "about 3cm higher") */
  startUp: 0.03,
  /**
   * ...and her front this much (his "raise only front up about 4cm"), all of it within `full` degrees of her front's
   * middle and none from `none`, up onto her skin no more than `out` further out than it was cut (metres) and where it
   * leans out no more than `slope` (metres out a metre up); and none of it under a bump that stands more than `overhang`
   * further out `over` above where it was cut
   */
  front: Object.freeze({ up: 0.04, out: 0.045, full: 30, none: 70, slope: 3, over: 0.06, overhang: 0.1 }),
  /** how far under where it was cut it may start, in the crease under her bump, and what a centimetre lower costs there in centimetres in (with her outline) */
  crease: 0.06, creaseCost: 0.3,
  /** her skin under it pushes it only where that skin faces no further down than this (her rest frame's facing's height) */
  ceiling: -0.3,
  /** how much each point's height goes toward its neighbours' a step, and how many times (GAME TUNING) */
  even: 0.3, evenRounds: 2,
  /** LET IT FALL (his: "Loose should allow it to fall off completely… but like, only if you allow it (a toggle or button)"): its length this many times its own, no grip and no limit, to the floor */
  fallLength: 1.5,
  /** the sheet's rows under it go with it, all of it at the ring and none by `follow` under it (metres, at rest) */
  follow: 0.1,
  /** sides round its tube */
  sides: 6,
});

/** How much of her front's start (`SKIRT_CORD.front`) column `c` of `columns` takes: 1 at her front's middle, 0 from her sides. */
export function frontShare(c: number, columns: number): number {
  const F = SKIRT_CORD.front, deg = (Math.min(c, columns - c) / columns) * 360;
  if (deg <= F.full) return 1;
  if (deg >= F.none) return 0;
  const t = (F.none - deg) / (F.none - F.full);
  return t * t * (3 - 2 * t);
}

/** A skirt's TIGHTNESS, 0..1: the cord's own where it says nothing. */
export const tightOf = (s: { readonly tight?: number | undefined }): number => (Number.isFinite(s.tight) ? Math.min(1, Math.max(0, s.tight!)) : SKIRT_CORD.tight);
/** The cord's own length for a ring cut `cut` long, at `tight`. */
export const cordLength = (cut: number, tight: number): number => cut * (1 - SKIRT_CORD.grip + SKIRT_CORD.slack * (1 - 2 * Math.min(1, Math.max(0, tight))));

/** What the cord is told each step: for each of its points, the nearest of her skin (a point and its facing, her rest frame), or a zero facing for none. */
export interface CordContacts { readonly point: ArrayLike<number>; readonly normal: ArrayLike<number> }
/**
 * HER OUTLINE ROUND HER AT EACH HEIGHT, as the skirt was cut on her (`garment/measure.ts` dressForm: the convex outline of
 * her trunk and legs, her arms left out, her rest frame): how far out from the skirt's axis it reaches in column `c`'s way
 * at height `y` (metres). A cord stretched round her spans every hollow of hers, as this outline does.
 */
export interface CordOutline {
  reach(c: number, y: number): number;
  /** her skin's own furthest reach there (not spanning her hollows; 0 where none), for where it may start (`startUp`); absent, `reach` */
  skin?(c: number, y: number): number;
}

export class WaistCord {
  readonly columns: number;
  /** each point's way round her: its sine and cosine (x and z of its way out from the axis) */
  private readonly sin: Float64Array;
  private readonly cos: Float64Array;
  /** how far out from the axis each point is, and how high (metres, her rest frame), and where they were a step before */
  readonly r: Float64Array;
  readonly y: Float64Array;
  private readonly pr: Float64Array;
  private readonly py: Float64Array;
  /** where it starts (how far under that it may go), and the ring's heights as cut (evened round her) */
  private readonly r0: Float64Array;
  private readonly y0: Float64Array;
  private readonly yCut: Float64Array;
  /** how its start was laid (a probe's): whether her front climbed, how far its middle could, her bump over it (metres) */
  startNote: { frontOn: boolean; middleUp: number; overhang: number; middleProfile: number[] } | null = null;
  /** the ring as cut, how long (metres) */
  readonly cut: number;
  private seg: number;
  private tightNow: number;
  /** the cosine of the angle between two columns, and the loop's length's slope in each point's reach and height (scratch) */
  private readonly cosStep: number;
  private readonly gr: Float64Array;
  private readonly gy: Float64Array;
  /** how hard each point pressed on her this step, and the facing of her skin there in its half-plane (scratch) */
  private readonly press: Float64Array;
  private readonly nr2: Float64Array;
  private readonly ny2: Float64Array;
  /**
   * What it collides with (Joshua, 2026-12-03: "what does the collision mask look like?"): 'outline' (with an outline
   * given), HER OUTLINE AT ITS HEIGHT, and her skin under it only where that skin does not face down; 'skin', the nearest
   * of her skin under each point alone, whichever way it faces (the first build: under a bump the nearest of her to its
   * front is the bump's underside, which faces down and pushed it down her, and it went slack and slid to its limit).
   */
  mode: 'outline' | 'skin';
  constructor(readonly axis: readonly [number, number], ring: ArrayLike<number>, columns: number, tight: number = SKIRT_CORD.tight, readonly outline: CordOutline | null = null) {
    this.mode = outline && SKIRT_CORD.collide === 'outline' ? 'outline' : 'skin';
    const C = this.columns = columns;
    this.sin = new Float64Array(C); this.cos = new Float64Array(C);
    this.r = new Float64Array(C); this.y = new Float64Array(C); this.pr = new Float64Array(C); this.py = new Float64Array(C);
    this.r0 = new Float64Array(C); this.y0 = new Float64Array(C);
    this.cosStep = Math.cos((Math.PI * 2) / C); this.gr = new Float64Array(C); this.gy = new Float64Array(C);
    this.press = new Float64Array(C); this.nr2 = new Float64Array(C); this.ny2 = new Float64Array(C);
    let cut = 0;
    for (let c = 0; c < C; c++) {
      const a = (c / C) * Math.PI * 2, dx = ring[c * 3] - axis[0], dz = ring[c * 3 + 2] - axis[1];
      this.sin[c] = Math.sin(a); this.cos[c] = Math.cos(a);
      this.r0[c] = Math.max(0.01, dx * this.sin[c] + dz * this.cos[c]); this.y0[c] = ring[c * 3 + 1];
    }
    // ITS START, SMOOTH ROUND HER (his: "It looks a little pointed and not like at 0% belly"): the ring's heights as cut
    // evened round the loop (`startEven` rounds of a half) -- the latch's two straight runs meet at her hips in a corner --
    // never higher than cut (evened alone it rose in front into the underside of her bump at her 200%)
    {
      const t = new Float64Array(C), was = Float64Array.from(this.y0);
      for (let k = 0; k < SKIRT_CORD.startEven; k++) {
        for (let c = 0; c < C; c++) t[c] = (this.y0[(c + C - 1) % C] + this.y0[(c + 1) % C]) / 2 - this.y0[c];
        for (let c = 0; c < C; c++) this.y0[c] += t[c] * 0.5;
      }
      for (let c = 0; c < C; c++) if (this.y0[c] > was[c]) this.y0[c] = was[c];
    }
    this.yCut = Float64Array.from(this.y0);
    // ...AND `startUp` HIGHER (his: "It's falling too low in the front… the whole thing should probably start about 3cm higher
    // so it will fall and hold properly"), with her outline: each column as far up as that, never into her -- no higher
    // than where her outline still lies inside where the cord is (under a bump its front can hardly rise: MEASURED on her
    // body file, about half a centimetre at her 100% before the bump's underside) -- the raises evened round the loop
    // within each column's own, and each point laid on her outline there (`standOff` off it, never further out than cut
    // nor nearer her skin than `standOff`),
    // so its own length is her girth at that height, `grip` shorter: her hips hold it there (laid on the ring as cut, it
    // was a cord as long as the ring round her lower down, 3.5 cm off her back, and fell back to where it was). "Into her"
    // is told by her skin's own reach (`CordOutline.skin`): her outline at her 200% spans from her bump to her hips, and
    // by it her sides could not rise either.
    if (outline && this.mode === 'skin' && SKIRT_CORD.startUp > 0) {
      const K = SKIRT_CORD, most = new Float64Array(C), up = new Float64Array(C), t = new Float64Array(C), skin = (c: number, y: number) => (outline.skin ? outline.skin(c, y) : outline.reach(c, y));
      // how far up each column may start: `share` of her front's (0: none of it)
      const reachUp = (c: number, share: number): number => {
        // (her skin at the cut itself may reach a little past the cord as cut -- the ring is a couple of millimetres
        // inside her at her side where its two runs met -- but no more than a centimetre: under a big bump a level line
        // at the cut meets the bump's underside further out, and taken as room the cord climbed onto it, its front laid
        // out on her bump and the cord 41 cm longer at her 200% -- MEASURED in the room)
        let d = 0, was = skin(c, this.y0[c]);
        const want = K.startUp + (K.front.up - K.startUp) * share, room = this.r0[c] + Math.min(0.01, Math.max(0, was + K.standOff - this.r0[c]));
        for (let e = 0.002; e <= want + 1e-9; e += 0.002) {
          const s = skin(c, this.y0[c] + e);
          if (s > room && (share <= 0 || s > room + share * K.front.out || (s - was) / 0.002 > K.front.slope)) break;
          was = s; d = e;
        }
        return d;
      };
      // ...and HER FRONT GOES UP ONTO HER BUMP ONLY WHERE ITS MIDDLE CAN: under a bump whose underside is too steep to climb
      // (her 200%) none of it does, and the line is as it was -- climbed at the sides of her front alone it bowed up round
      // her bump; ended at 50 degrees, at her 100% the column there was held by her bump's flank, a dip of 2 cm between the
      // front's 4 and her sides' 3. Nor under a bump that stands more than `overhang` further out `over` above it (MEASURED
      // on her body file, 6 cm over the cut: 5 cm at her 100%, over 20 at her 200%)
      const middleUp = reachUp(0, 1), overhang = skin(0, this.y0[0] + K.front.over) - this.r0[0];
      const frontOn = middleUp >= K.front.up * 0.5 && overhang <= K.front.overhang;
      this.startNote = { frontOn, middleUp, overhang, middleProfile: Array.from({ length: 11 }, (_, k) => skin(0, this.y0[0] + k * 0.01) - this.r0[0]) };
      for (let c = 0; c < C; c++) {
        // (where her skin there reaches no further out than the cord as cut, or than her skin at the cut and `standOff`:
        // the ring as cut is a couple of millimetres inside her here and there, at her side where its two runs met)
        // HER FRONT higher still and up onto her bump (`front`: his, of her 100%, "raise only front up about 4cm at start
        // and see if that works after it falls down before changing any tightness"), but no further out than `front.out`
        // past where it was cut: at her 200% the underside of her bump is 12 cm further out 1 cm up (MEASURED on her body
        // file), at her 100% 4.4 cm out 4 cm up -- nor where her skin leans out more than `front.slope` a metre of height
        // (the underside of a bump: at her 200% the columns 30 to 45 degrees off her front climbed her bump's flank and the
        // cord came out 11 cm longer)
        most[c] = up[c] = reachUp(c, frontOn ? frontShare(c, C) : 0);
      }
      for (let k = 0; k < K.startEven; k++) {
        for (let c = 0; c < C; c++) t[c] = (up[(c + C - 1) % C] + up[(c + 1) % C]) / 2 - up[c];
        for (let c = 0; c < C; c++) up[c] = Math.min(most[c], up[c] + t[c] * 0.5);
      }
      for (let c = 0; c < C; c++) {
        if (up[c] <= 0) continue;
        this.y0[c] += up[c];
        const R = outline.reach(c, this.y0[c]), S = skin(c, this.y0[c]);
        if (R > 0) this.r0[c] = Math.min(this.r0[c], R + K.standOff);
        if (S > 0) this.r0[c] = Math.max(this.r0[c], S + K.standOff);
      }
    }
    // ...and, colliding with her outline (`mode` 'outline', a probe's), under her bump in its crease and ON her outline:
    // in each column, the height within `crease` under that where her outline comes in furthest (each centimetre lower
    // counted as `creaseCost` of a centimetre in), and its own length her girth there. TRIED 2026-12-03 and not the
    // default: on her body file it started with a 10 cm step at her hips (`tests/waistCordOnHer.test.ts`).
    if (outline && this.mode === 'outline') {
      for (let c = 0; c < C; c++) {
        let best = this.y0[c], score = outline.reach(c, best);
        for (let d = 0.005; d <= SKIRT_CORD.crease + 1e-9; d += 0.005) { const y = this.y0[c] - d, R = outline.reach(c, y), v = R + d * SKIRT_CORD.creaseCost; if (R > 0 && v < score) { score = v; best = y; } }
        this.y0[c] = best;
      }
      for (let c = 0; c < C; c++) { const R = outline.reach(c, this.y0[c]); if (R > 0) this.r0[c] = R + SKIRT_CORD.standOff; }
    }
    // (its length as cut, as the loop measures itself: each point on its own way round her)
    for (let c = 0; c < C; c++) { const n = (c + 1) % C, dy = this.y0[n] - this.y0[c]; cut += Math.sqrt(this.r0[c] ** 2 + this.r0[n] ** 2 - 2 * this.r0[c] * this.r0[n] * this.cosStep + dy * dy); }
    this.cut = cut;
    this.tightNow = tight; this.seg = cordLength(cut, tight) / C;
    this.reset();
  }
  /** Back where it was cut, still. */
  reset(): void { this.r.set(this.r0); this.y.set(this.y0); this.pr.set(this.r0); this.py.set(this.y0); }
  /** Its TIGHTNESS now (0..1). */
  get tight(): number { return this.tightNow; }
  set tight(t: number) { this.tightNow = Math.min(1, Math.max(0, t)); this.setLength(); }
  private setLength(): void { this.seg = (cordLength(this.cut, this.tightNow) * (this.falling ? SKIRT_CORD.fallLength : 1)) / this.columns; }
  /** LET FALL: wide enough to go over her hips, her skin's hold off, and no limit but the floor (`floor`, her rest frame's height of it). */
  get falling(): boolean { return this.fallingNow; }
  set falling(on: boolean) { this.fallingNow = on; this.setLength(); }
  private fallingNow = false;
  /** the floor's height in her rest frame (set each frame by whoever steps it; let fall, it stops there) */
  floor = -Infinity;
  /** Its own length now, and how long it is as it lies (metres). */
  get length(): number { return this.seg * this.columns; }
  lying(): number { let s = 0; const C = this.columns; for (let c = 0; c < C; c++) { const n = (c + 1) % C; s += Math.hypot(this.xAt(n) - this.xAt(c), this.y[n] - this.y[c], this.zAt(n) - this.zAt(c)); } return s; }
  xAt(c: number): number { return this.axis[0] + this.sin[c] * this.r[c]; }
  zAt(c: number): number { return this.axis[1] + this.cos[c] * this.r[c]; }
  /** How far each point is under (+) or over (-) where it was cut (metres). */
  dropAt(c: number): number { return this.y0[c] - this.y[c]; }
  /** How far each point is over (+) or under (-) the ring as cut (metres). */
  overCut(c: number): number { return this.y[c] - this.yCut[c]; }
  /** How far each point started over the ring as cut (metres). */
  startOver(c: number): number { return this.y0[c] - this.yCut[c]; }
  /** Its points, her rest frame (columns x 3). */
  points(out: Float32Array): Float32Array { for (let c = 0; c < this.columns; c++) { out[c * 3] = this.xAt(c); out[c * 3 + 1] = this.y[c]; out[c * 3 + 2] = this.zAt(c); } return out; }

  /**
   * One frame of `dt` seconds: `down`, her rest frame's down as she is posed (unit); `skin`, the nearest of her to each point
   * (her rest frame; a zero facing: none found, and that point is neither pulled down nor pushed out this frame).
   */
  step(dt: number, down: readonly [number, number, number], skin: CordContacts): void {
    const K = SKIRT_CORD, C = this.columns, h = Math.min(dt, 1 / 20) / K.steps, keep = Math.exp(-K.damping * h), g = K.gravity * h * h, off = K.standOff;
    const { r, y, pr, py, sin, cos } = this, N = skin.normal, P = skin.point;
    for (let s = 0; s < K.steps; s++) {
      for (let c = 0; c < C; c++) {
        const has = (this.mode === 'outline' && !!this.outline) || N[c * 3] !== 0 || N[c * 3 + 1] !== 0 || N[c * 3 + 2] !== 0;
        const vr = (r[c] - pr[c]) * keep, vy = (y[c] - py[c]) * keep;
        pr[c] = r[c]; py[c] = y[c];
        r[c] += vr + (has ? g * (down[0] * sin[c] + down[2] * cos[c]) : 0);
        y[c] += vy + (has ? g * down[1] : 0);
      }
      const press = this.press, nr2 = this.nr2, ny2 = this.ny2;
      press.fill(0);
      for (let k = 0; k < K.rounds; k++) {
        // ITS ELASTIC: a frictionless cord is as taut all along as anywhere, so its stretch is taken back as ONE: the
        // loop's length over its own, moved off along the loop's length's own slope in every point's height and reach
        // (each point kept to its own way round her). Taken back segment by segment, a stretch round her is along the loop,
        // which a point kept to its own way round her can not move along: the cord let go at its own length fell 15 cm.
        let L = 0;
        const gr = this.gr, gy = this.gy;
        gr.fill(0); gy.fill(0);
        for (let c = 0; c < C; c++) {
          const n = (c + 1) % C, dy = y[n] - y[c], d = Math.sqrt(r[c] * r[c] + r[n] * r[n] - 2 * r[c] * r[n] * this.cosStep + dy * dy);
          if (d < 1e-9) continue;
          L += d;
          gr[c] += (r[c] - r[n] * this.cosStep) / d; gr[n] += (r[n] - r[c] * this.cosStep) / d;
          gy[c] -= dy / d; gy[n] += dy / d;
        }
        const over = L - this.seg * C;
        if (over > 0) {
          let q = 0;
          for (let c = 0; c < C; c++) q += gr[c] * gr[c] + gy[c] * gy[c];
          if (q > 1e-12) { const k = over / q; for (let c = 0; c < C; c++) { r[c] -= k * gr[c]; y[c] -= k * gy[c]; } }
        }
        // HER OUTLINE AT ITS HEIGHT: out to it, along its own facing in the half-plane (its slope over her height)
        const O = this.mode === 'outline' ? this.outline : null;
        if (O) for (let c = 0; c < C; c++) {
          const R = O.reach(c, y[c]);
          if (!(R > 0)) continue;
          const C0 = r[c] - R - off;
          if (C0 >= 0) continue;
          const dR = (O.reach(c, y[c] + 0.005) - O.reach(c, y[c] - 0.005)) / 0.01, q = 1 + dR * dR;
          r[c] -= C0 / q; y[c] -= (C0 * -dR) / q;
          press[c] -= C0 / Math.sqrt(q); nr2[c] = 1 / Math.sqrt(q); ny2[c] = -dR / Math.sqrt(q);
        }
        // HER SKIN: out of the plane of the nearest of her, along that plane's facing as it lies in its half-plane (with her
        // outline, never where that skin faces down: `ceiling`)
        for (let c = 0; c < C; c++) {
          const nx = N[c * 3], ny = N[c * 3 + 1], nz = N[c * 3 + 2];
          if (nx === 0 && ny === 0 && nz === 0) continue;
          if (O && ny < K.ceiling) continue;
          const s2 = (this.xAt(c) - P[c * 3]) * nx + (y[c] - P[c * 3 + 1]) * ny + (this.zAt(c) - P[c * 3 + 2]) * nz - off;
          if (s2 >= 0) continue;
          const nr = nx * sin[c] + nz * cos[c], q = nr * nr + ny * ny;
          if (q < 0.05) continue;
          r[c] -= (s2 * nr) / q; y[c] -= (s2 * ny) / q;
          press[c] -= s2 / Math.sqrt(q); nr2[c] = nr / Math.sqrt(q); ny2[c] = ny / Math.sqrt(q);
        }
        // (never through her middle, nor further under where it was cut than `mostDrop` or over it than `mostRise`; let
        // fall, no further down than the floor)
        for (let c = 0; c < C; c++) {
          if (r[c] < 0.02) r[c] = 0.02;
          if (this.falling) { if (y[c] < this.floor) y[c] = this.floor; continue; }
          if (y[c] < this.y0[c] - K.mostDrop) y[c] = this.y0[c] - K.mostDrop; else if (y[c] > this.y0[c] + K.mostRise) y[c] = this.y0[c] + K.mostRise;
          if (r[c] > this.r0[c] + K.mostOut) r[c] = this.r0[c] + K.mostOut;
        }
      }
      // HER SKIN HOLDS IT (his: "her hips would naturally hold it in place"): what a point moved along her this step is
      // taken back by `friction` of how hard it pressed on her (all its pushes out of her skin this step). Frictionless,
      // a cord just long enough to hold slid down her front 6 cm standing at her 0% (MEASURED in the room), where she
      // narrows going down, and its elastic would carry a tight one up her hips to her waist.
      for (let c = 0; c < C; c++) {
        if (press[c] <= 0) continue;
        const tr = -ny2[c], ty = nr2[c], dr = r[c] - pr[c], dy = y[c] - py[c], along = dr * tr + dy * ty, hold = this.falling ? 0 : K.friction * press[c];
        const keep2 = Math.abs(along) <= hold ? 0 : along - Math.sign(along) * hold;
        r[c] += (keep2 - along) * tr; y[c] += (keep2 - along) * ty;
      }
      // ITS ELASTIC KEEPS IT SMOOTH ALONG ITSELF: how far each point is from where it was cut is drawn toward its
      // neighbours' (`even`, `evenRounds`; its own shape as cut kept).
      // Squeezed between her bump and her thighs seated at her 200%, it was pushed up and down from one point to the next
      // and lay half as long again as its own, in teeth (MEASURED in the room). Then its limits again, last.
      for (let e = 0; e < K.evenRounds; e++) {
        const t = this.gy;
        for (let c = 0; c < C; c++) { const p = (c + C - 1) % C, n = (c + 1) % C; t[c] = (y[p] - this.y0[p] + y[n] - this.y0[n]) / 2 - (y[c] - this.y0[c]); }
        for (let c = 0; c < C; c++) y[c] += t[c] * K.even;
      }
      for (let c = 0; c < C; c++) {
        if (this.falling) { if (y[c] < this.floor) y[c] = this.floor; continue; }
        if (y[c] < this.y0[c] - K.mostDrop) y[c] = this.y0[c] - K.mostDrop; else if (y[c] > this.y0[c] + K.mostRise) y[c] = this.y0[c] + K.mostRise;
          if (r[c] > this.r0[c] + K.mostOut) r[c] = this.r0[c] + K.mostOut;
      }
    }
  }
}

/** How much of the cord's move from where it was cut a point of the sheet `drop` metres under the ring (at rest) takes: all at the ring, none by `follow`. */
export const cordFollow = (drop: number): number => { const t = Math.min(1, Math.max(0, drop / SKIRT_CORD.follow)); return 1 - t * t * (3 - 2 * t); };

/** Its tube's triangles: `columns` rings of `sides` points round a closed loop, facing out. */
export function cordTubeTriangles(columns: number, sides: number = SKIRT_CORD.sides): Uint32Array {
  const out: number[] = [];
  for (let c = 0; c < columns; c++) {
    const n = (c + 1) % columns;
    for (let s = 0; s < sides; s++) { const t = (s + 1) % sides, a = c * sides + s, b = c * sides + t, p = n * sides + s, q = n * sides + t; out.push(a, b, p, b, q, p); }
  }
  return Uint32Array.from(out);
}

/**
 * Its tube's points and facings (`columns` x `sides` x 3 each) round the loop `line` (columns x 3), `radius` round, its
 * middle `out` of each point along `outward` (columns x 3, unit) -- so it lies ON the skirt's top edge, not in it.
 */
export function cordTubePoints(line: ArrayLike<number>, outward: ArrayLike<number>, columns: number, radius: number, out: Float32Array, normals: Float32Array, sides: number = SKIRT_CORD.sides): void {
  for (let c = 0; c < columns; c++) {
    const p = (c + columns - 1) % columns, n = (c + 1) % columns;
    // along the loop, and the frame round it: its way out (made square to the loop) and the third way
    let tx = line[n * 3] - line[p * 3], ty = line[n * 3 + 1] - line[p * 3 + 1], tz = line[n * 3 + 2] - line[p * 3 + 2];
    const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    let ox = outward[c * 3], oy = outward[c * 3 + 1], oz = outward[c * 3 + 2];
    const along = ox * tx + oy * ty + oz * tz; ox -= tx * along; oy -= ty * along; oz -= tz * along;
    const ol = Math.hypot(ox, oy, oz) || 1; ox /= ol; oy /= ol; oz /= ol;
    const bx = ty * oz - tz * oy, by = tz * ox - tx * oz, bz = tx * oy - ty * ox;
    const mx = line[c * 3] + ox * radius, my = line[c * 3 + 1] + oy * radius, mz = line[c * 3 + 2] + oz * radius;
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), nx = ox * ca + bx * sa, ny = oy * ca + by * sa, nz = oz * ca + bz * sa, i = (c * sides + s) * 3;
      out[i] = mx + nx * radius; out[i + 1] = my + ny * radius; out[i + 2] = mz + nz * radius;
      normals[i] = nx; normals[i + 1] = ny; normals[i + 2] = nz;
    }
  }
}
