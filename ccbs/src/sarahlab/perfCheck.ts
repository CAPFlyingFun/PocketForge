/**
 * THE PERFORMANCE CHECK'S NUMBERS (the bake room's PERFORMANCE; Joshua, 2026-12-02, of the 9K and 20K game skins: "I
 * rather just one, and we already have "Detail" in our games… maybe you can looks at GDM and Anthill Airways to see what
 * they did, and apply the same in room to run smoother but keeping max detail when close"; of the order put to him -- a
 * check on his own phone first, then her shapes locked in, then DETAIL -- "Yeah, looks good!").
 *
 * Before anything is built to make the room faster, his phone says what slows it. The page's frame loop (main.ts) keeps
 * each frame's time here: the whole frame, the room's own JavaScript (`scene.update`) and the handing of the frame to the
 * graphics (`render`, its CPU side; what the graphics chip then takes is the rest of the frame). The check reads them a
 * few seconds at a time -- standing, walking, then with each candidate switched on in turn: the screen at 1x (and at 3x: what it costs), her shapes
 * held off as a lock-in would hold them, her triangles at 50% and 25% as DETAIL would draw them, her hair off, and her
 * hidden (what the rest of the room costs) -- each try between two readings of her as she was, so a phone warming up
 * over the check is not read as a try's doing.
 *
 * A phone already at its screen's top speed shows no gain however much a try saves: the check then draws the room more
 * than once a frame (`FrameTimes.extraDraws`), so the graphics chip is the limit and what each try saves shows.
 *
 * Pure: no DOM, no three.
 */

/** One frame as the page's loop timed it (milliseconds), and what three drew in it. */
export interface FrameSample {
  readonly intervalMs: number;
  readonly jsMs: number;
  readonly drawMs: number;
  readonly triangles: number;
  readonly calls: number;
}

const FIELDS = 5;

/** The last frames' times, in a ring (the page's loop pushes; the check reads from a mark). */
export class FrameTimes {
  /** How many more times each frame the room is drawn: the check's stress, 0 in the room as he uses it. */
  extraDraws = 0;
  private readonly ring: Float64Array;
  private pushed = 0;

  constructor(readonly size = 2048) {
    this.ring = new Float64Array(size * FIELDS);
  }

  /** Frames kept since the page started: a mark for `since`. */
  get count(): number { return this.pushed; }

  push(intervalMs: number, jsMs: number, drawMs: number, triangles: number, calls: number): void {
    const o = (this.pushed % this.size) * FIELDS;
    this.ring[o] = intervalMs; this.ring[o + 1] = jsMs; this.ring[o + 2] = drawMs; this.ring[o + 3] = triangles; this.ring[o + 4] = calls;
    this.pushed++;
  }

  /** The frames pushed since `mark`, oldest first (at most the ring's size: the newest). */
  since(mark: number): FrameSample[] {
    const out: FrameSample[] = [];
    for (let k = Math.max(mark, this.pushed - this.size); k < this.pushed; k++) {
      const o = (k % this.size) * FIELDS;
      out.push({ intervalMs: this.ring[o], jsMs: this.ring[o + 1], drawMs: this.ring[o + 2], triangles: this.ring[o + 3], calls: this.ring[o + 4] });
    }
    return out;
  }
}

/** A few seconds of frames, read. */
export interface PerfReading {
  readonly frames: number;
  readonly seconds: number;
  /** Frames a second over the window (its frames over its time: a mean, which shows a small change a median hides). */
  readonly fps: number;
  /** The frames' own times: the middle one, the 10th and 90th of a hundred, the worst. */
  readonly medianMs: number;
  readonly p10Ms: number;
  readonly p90Ms: number;
  readonly worstMs: number;
  /** The room's JavaScript a frame, and the handing of the frame to the graphics (the middle frame's). */
  readonly jsMs: number;
  readonly drawMs: number;
  /** What three drew in the middle frame (each draw, when the room is drawn more than once a frame). */
  readonly triangles: number;
  readonly calls: number;
}

const r1 = (x: number): number => Math.round(x * 10) / 10;
const at = (sorted: readonly number[], q: number): number => sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))] : 0;
const sortedOf = (xs: readonly number[]): number[] => [...xs].sort((a, b) => a - b);

export function readFrames(frames: readonly FrameSample[]): PerfReading {
  const n = frames.length;
  if (!n) return { frames: 0, seconds: 0, fps: 0, medianMs: 0, p10Ms: 0, p90Ms: 0, worstMs: 0, jsMs: 0, drawMs: 0, triangles: 0, calls: 0 };
  const iv = sortedOf(frames.map((f) => f.intervalMs)), total = iv.reduce((s, x) => s + x, 0);
  return {
    frames: n,
    seconds: r1(total / 1000),
    fps: total > 0 ? r1(n / (total / 1000)) : 0,
    medianMs: r1(at(iv, 0.5)), p10Ms: r1(at(iv, 0.1)), p90Ms: r1(at(iv, 0.9)), worstMs: r1(iv[n - 1]),
    jsMs: r1(at(sortedOf(frames.map((f) => f.jsMs)), 0.5)),
    drawMs: r1(at(sortedOf(frames.map((f) => f.drawMs)), 0.5)),
    triangles: Math.round(at(sortedOf(frames.map((f) => f.triangles)), 0.5)),
    calls: Math.round(at(sortedOf(frames.map((f) => f.calls)), 0.5)),
  };
}

/** Screens' top speeds (frames a second): Low Power Mode's 30, most phones' 60, ProMotion's 120 and the rest. */
const SCREEN_RATES = [30, 48, 60, 75, 90, 120, 144, 165, 240] as const;

/** A reading of fewer frames than this says nothing of the screen's top speed (a build machine's seconds-long frames). */
const CAP_FRAMES = 20;

/**
 * The fastest this screen went in any of the readings, as the nearest screen rate: what no try can go past. Null when no
 * reading has frames enough to tell.
 */
export function screenCap(readings: readonly PerfReading[]): number | null {
  const fastest = Math.min(...readings.filter((r) => r.frames >= CAP_FRAMES && r.p10Ms > 0).map((r) => r.p10Ms));
  if (!Number.isFinite(fastest)) return null;
  const rate = 1000 / fastest;
  let best: number = SCREEN_RATES[0];
  for (const s of SCREEN_RATES) if (Math.abs(s - rate) < Math.abs(best - rate)) best = s;
  return best;
}

/** What a try did against her as she was before it and after it. */
export interface PerfGain {
  readonly fps: number;
  readonly baseFps: number;
  readonly gainFps: number;
  /** Its gain as a share of her own frame rate, in percent. */
  readonly gainPct: number;
  /** How much shorter a frame was with it on (milliseconds; less than nothing: longer). */
  readonly msSaved: number;
}

export function gainOf(tried: PerfReading, before: PerfReading, after?: PerfReading): PerfGain {
  const base = after && after.fps > 0 ? (before.fps + after.fps) / 2 : before.fps;
  if (!(base > 0) || !(tried.fps > 0)) return { fps: tried.fps, baseFps: r1(base), gainFps: 0, gainPct: 0, msSaved: 0 };
  return { fps: tried.fps, baseFps: r1(base), gainFps: r1(tried.fps - base), gainPct: Math.round((tried.fps / base - 1) * 100), msSaved: r1(1000 / base - 1000 / tried.fps) };
}

/** One try as the check ran it. */
export interface PerfTry {
  readonly id: string;
  readonly label: string;
  readonly gain: PerfGain | null;
  /** Why it was not run, or what it said as it was switched on. */
  readonly note?: string;
}

export interface PerfSummary {
  /** The screen's top speed (`screenCap`): null when it could not be read. */
  readonly cap: number | null;
  readonly standing: PerfReading;
  readonly walking: PerfReading;
  /** How many times a frame the room was drawn for the tries (1: as he uses it). */
  readonly drawsAFrame: number;
  readonly tries: readonly PerfTry[];
}

/** GAME TUNING: a try that buys this share of her frame rate and more helps; within `SAME_PCT` of nothing it does not. */
export const PERF_HELPS_PCT = 5;
export const PERF_SAME_PCT = 3;

/** What the check found, in a few lines for him (and for the lead, in the report). */
export function perfVerdict(s: PerfSummary): string[] {
  const out: string[] = [];
  out.push(`Standing ${s.standing.fps} fps, walking ${s.walking.fps} fps (${s.cap ? `this screen goes to ${s.cap}` : 'too few frames to tell how fast this screen goes'}).`);
  if (s.cap !== null && s.cap <= 30) out.push('This screen never went past 30 a second: Low Power Mode may be on (it holds Safari to 30).');
  const cap = s.cap ?? 60, budget = 1000 / cap, cpu = r1(s.walking.jsMs + s.walking.drawMs);
  if (s.walking.fps >= 0.95 * cap) out.push(`Walking she is at the screen's top speed: she has time to spare in this look.${s.drawsAFrame > 1 ? ` The tries were run with the room drawn ${s.drawsAFrame} times a frame, so what each saves can show.` : ''}`);
  else out.push(`Walking she is under the screen's top speed (a frame takes ${s.walking.medianMs} ms; ${r1(budget)} ms would be its top speed).`);
  out.push(cpu > 0.7 * budget
    ? `The room's JavaScript and the handing of each frame to the graphics take ${cpu} ms of the ${r1(budget)} ms a frame has: the phone's processor is the limit, and drawing her lighter will not help much.`
    : `The room's JavaScript and the handing of each frame to the graphics take ${cpu} ms of the ${r1(budget)} ms a frame has: the rest is the graphics chip's.`);
  const run = s.tries.filter((t) => t.gain);
  const helps = run.filter((t) => t.id !== 'her' && t.gain!.gainPct >= PERF_HELPS_PCT).sort((a, b) => b.gain!.gainPct - a.gain!.gainPct);
  const same = run.filter((t) => t.id !== 'her' && Math.abs(t.gain!.gainPct) < PERF_SAME_PCT);
  out.push(helps.length ? `Helps most: ${helps.map((t) => `${t.label} (+${t.gain!.gainPct}%)`).join(', ')}.` : 'None of the tries bought frames.');
  if (same.length) out.push(`No difference: ${same.map((t) => t.label).join(', ')}.`);
  // (a try that draws MORE -- the screen at 3x -- says what it would cost)
  const costs = run.filter((t) => t.id !== 'her' && t.gain!.gainPct <= -PERF_SAME_PCT).sort((a, b) => a.gain!.gainPct - b.gain!.gainPct);
  if (costs.length) out.push(`Costs frames: ${costs.map((t) => `${t.label} (${t.gain!.gainPct}%)`).join(', ')}.`);
  const her = run.find((t) => t.id === 'her');
  if (her) out.push(`With her hidden the room goes ${her.gain!.gainPct >= 0 ? '+' : ''}${her.gain!.gainPct}%: the most anything done to her alone could buy.`);
  return out;
}
