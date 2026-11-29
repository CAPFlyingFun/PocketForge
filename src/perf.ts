// perf.ts
// ------------------------------------------------------------
// ⏱ FRAMES A SECOND, and what a game can do about them.
//
//   game.fps          now (smoothed over about half a second)
//   game.fpsAverage   over the last 3 seconds
//   game.fpsLow       the slow moments: the worst 5% of the last 3 seconds' frames
//   game.quality      'high' or 'low' (Game tab › Automatic quality turns it down by itself)
//
// "When FPS drops below N" rings once when the frames a second have stayed
// under N for half a second; "When FPS is back above N" once they have stayed
// at N or over for a whole second -- so a single slow frame rings nothing, and
// nothing flickers on and off at the line.
// ------------------------------------------------------------

/** How long a drop has to last before it rings, and a recovery (seconds; GAME TUNING). */
export const FPS_DROP_S = 0.5;
export const FPS_BACK_S = 1;
/** Seconds of frames kept for the average and the slow moments. */
const KEEP_S = 3;
/** Automatic quality: down when under its line for this long, back up when over it (and 15 more) for this long. */
const QUALITY_DOWN_S = 1;
const QUALITY_UP_S = 3;
const QUALITY_UP_MARGIN = 15;

interface Line { below: boolean; t: number; dropped: boolean; back: boolean }

export class FrameRate {
  /** Smoothed now (about half a second). */
  now = 60;
  average = 60;
  low = 60;
  quality: 'high' | 'low' = 'high';
  /** Frame lengths, newest last (seconds). */
  private times: number[] = [];
  private lines = new Map<number, Line>();
  private qT = 0;

  /** A frame went by, `dt` seconds long. `autoBelow`: automatic quality's line (0: off). */
  frame(dt: number, autoBelow: number) {
    if (!(dt > 0)) return;
    const f = 1 / dt;
    this.now += (f - this.now) * Math.min(1, dt * 4);
    this.times.push(dt);
    let sum = 0;
    for (const t of this.times) sum += t;
    while (this.times.length > 2 && sum - this.times[0] > KEEP_S) sum -= this.times.shift()!;
    this.average = this.times.length / Math.max(1e-6, sum);
    // the worst 5%: the longest frames' share of the time
    const sorted = this.times.slice().sort((a, b) => b - a);
    const n = Math.max(1, Math.round(sorted.length * 0.05));
    let worst = 0;
    for (let i = 0; i < n; i++) worst += sorted[i];
    this.low = n / Math.max(1e-6, worst);
    // each line a game asked about
    for (const [n2, l] of this.lines) {
      l.dropped = l.back = false;
      const under = this.now < n2;
      if (under !== l.below) {
        l.t += dt;
        if (l.t >= (l.below ? FPS_BACK_S : FPS_DROP_S)) {
          l.below = under; l.t = 0;
          if (under) l.dropped = true; else l.back = true;
        }
      } else l.t = 0;
    }
    // ⏬ automatic quality
    if (autoBelow > 0) {
      if (this.quality === 'high') { this.qT = this.now < autoBelow ? this.qT + dt : 0; if (this.qT >= QUALITY_DOWN_S) { this.quality = 'low'; this.qT = 0; } }
      else { this.qT = this.now >= autoBelow + QUALITY_UP_MARGIN ? this.qT + dt : 0; if (this.qT >= QUALITY_UP_S) { this.quality = 'high'; this.qT = 0; } }
    }
  }

  /** Watch a line (an event "When FPS drops below N" does once, as the game starts). */
  watch(n: number) { if (n > 0 && !this.lines.has(n)) this.lines.set(n, { below: false, t: 0, dropped: false, back: false }); }
  /** Whether the frames a second dropped under N this frame / came back to it this frame. */
  droppedBelow(n: number) { return this.lines.get(n)?.dropped ?? false; }
  cameBack(n: number) { return this.lines.get(n)?.back ?? false; }
}
