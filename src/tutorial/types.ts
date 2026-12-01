// tutorial/types.ts
// ------------------------------------------------------------
// 🎓 A TUTORIAL IS DATA: lessons of steps, each saying what to do, what to point at, how to tell it's done, and how
// to do it for the maker. The engine (engine.ts) runs any tutorial written this way, so a new one needs no engine
// changes -- and every step's check, run by its own "Do it for me", is also a test of the editor.
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef, Project } from '../types';
import type { Game } from '../runtime';

/** Where in the editor a step's control lives (so "Show me" can bring it into view, upright or sideways). */
export type Where = 'assets' | 'inspector' | 'room' | 'top' | 'game' | 'play' | 'sheet';

/** What a step's check, target and "Do it for me" are handed. */
export interface TutCtx {
  p: Project;
  /** An object by its name. */
  obj(name: string): ObjectDef | undefined;
  /** An object's event (by its kind, and its setting if given: "Bullet" for "When touching Bullet"). */
  ev(objName: string, type: string, param?: string): EventDef | undefined;
  /** A block in an object's event. */
  block(objName: string, type: string, blockId: string, param?: string): Action | undefined;
  /** How many of an object are placed in the room being edited. */
  placed(objName: string): number;
  /** ▶ The game being played now (null in the editor). */
  game: Game | null;
  /** ▶ Play has been pressed since this step began. */
  pressedPlay: boolean;
  /** This step's own notes, kept with the tutorial's progress (a play check: "the ship has moved"). */
  seen: Record<string, unknown>;
}

export interface Step {
  /** Stable id: progress is kept by it, so a step can be added or reworded without losing anyone's place. */
  id: string;
  /** What to do, in one or two short sentences. **bold** for the thing to tap. */
  say: string;
  /** A tip under it (what this teaches, or why). */
  tip?: string;
  /** What to point at: a CSS selector (usually [data-tut="…"]), or worked out each moment. */
  target?: string | ((c: TutCtx) => string | null);
  /** Where its control lives. */
  where?: Where | ((c: TutCtx) => Where);
  /** The object to select when bringing it into view (its inspector, its Place tool). */
  obj?: string;
  /** 💡 Hints, one at a time: from a nudge to the exact control. */
  hints?: string[];
  /** Done? None: a step to read, with a Next button. */
  check?: (c: TutCtx) => boolean;
  /** 🪄 Do it for me: does the step and says what it changed. */
  doIt?: (c: TutCtx) => string;
  /** Can be skipped without missing anything the game needs. */
  optional?: boolean;
  /** A step only when this is true (skipped otherwise). */
  when?: (c: TutCtx) => boolean;
}

export interface Lesson {
  id: string;
  title: string;
  /** What it teaches, shown when it is finished. */
  learned: string[];
  steps: Step[];
}

export interface Tutorial {
  id: string;
  /** Raised when its steps change; saved progress finds its place by step id. */
  version: number;
  title: string;
  icon: string;
  blurb: string;
  minutes: number;
  level: 'Start' | 'Builder' | 'Systems' | '3D';
  /** The project it starts from. */
  start: () => Project;
  lessons: Lesson[];
  /** Shown at its end. */
  recap: string[];
  /**
   * ⏱ A TWO-MINUTE LESSON (tutorial/lessons/), not a whole game: one mechanic on a tiny project of its own. It has one
   * card at its end (what it taught, ↺ Again, ↩ Back to my game), no 📂 version of it is kept, it isn't paused, and
   * leaving it gives back what was open before it -- the maker's project as it was, where they were in it, and a
   * tutorial they were in (`resume: false`: not brought back on the screen yet) -- by its own `leave`.
   */
  short?: { leave(opts?: { resume?: boolean }): Promise<void>; again(): Promise<void> };
}
