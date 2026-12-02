// workflows/types.ts
// ------------------------------------------------------------
// 🧭 WORKFLOWS: a guided way to build one thing -- player controls, health and damage, collectibles... -- as DATA:
// the questions it asks (with options drawn from the game itself: its own nodes, with their pictures), when each is
// asked, what it makes from the answers (changes through the operations layer, mechanics put on nodes), and how it
// checks that it worked. One engine (workflows/engine.ts) runs every workflow in every way the assistant works:
//   🎓 Teach me        it asks, and shows where each thing is done in the editor (the maker does it);
//   🤝 Build with me   it asks, and does each part as it's answered (the maker sees it happen);
//   ⚡ Build for me    it asks only what it must, takes the defaults, and does it all at once (one undo step).
// A workflow is never code: a pack can carry one safely.
// ------------------------------------------------------------
import type { Project } from '../types';
import type { EventRef, Op } from '../ops/types';

/** What a question's answer is. */
export type StepKind =
  /** one node of the game (`from` says which are offered); `allowNew`: or a new one, named in the answer */
  | 'node'
  /** several nodes */
  | 'nodes'
  /** one of `options` (or options drawn `from` the game) */
  | 'choice'
  | 'number' | 'text' | 'bool' | 'key' | 'sound' | 'color' | 'emoji';

/** Where a question's options come from, in the game as it is. */
export type StepFrom = 'nodes' | 'playable' | 'notPlayable' | 'sounds' | 'rooms' | 'vars' | 'globals' | 'tables' | 'actions';

/** Asked (or a part made) only when an earlier answer is (or isn't) this, or one of these. */
export interface Condition {
  step: string;
  is?: unknown;
  isNot?: unknown;
  in?: unknown[];
  /** The answer was given (not skipped / not left blank). */
  given?: boolean;
}

export interface WorkflowStep {
  /** Stable within the workflow: what {id} in its changes is replaced by. */
  id: string;
  /** The question, as said ("Which node is the player?"). It may hold {step}s of earlier answers. */
  ask: string;
  kind: StepKind;
  options?: { value: string; label: string; icon?: string }[];
  from?: StepFrom;
  /** A node question: "a new node" offered too (its name the answer; it's made by the workflow's changes). */
  allowNew?: boolean;
  /**
   * A node question the player's own node never answers from the words of the request (what's collected, what's
   * reached): "add coins the hero collects" had answered What's collected? with Hero (found playtesting).
   */
  notPlayer?: boolean;
  /** Its answer when the maker doesn't say (⚡ Build for me takes it without asking, unless `must`). */
  default?: unknown;
  /** Always asked, even building for the maker (there's no good default: which node is the player). */
  must?: boolean;
  /** A number's range. */
  min?: number;
  max?: number;
  when?: Condition;
  /** 🎓 Teach me: where it's done in the editor -- a Feature Finder id (tutorial/finder.ts) -- and a line saying how. */
  teach?: { feature?: string; how: string };
}

/** What a workflow makes from its answers. Strings in it may hold {step}s; a string that is exactly "{step}" takes
 *  the answer as it is (a number stays a number). */
export type WorkflowMake = (
  | { kind: 'ops'; ops: Op[] }
  /** A mechanic (mechanics/) put on a node, copied (the default) or linked. */
  | { kind: 'mechanic'; mechanic: string; node: string; params: Record<string, unknown>; linked?: boolean }
) & {
  /** Made only when this holds. */
  when?: Condition;
  /** What this part does, in a few words ("Ant walks with the arrow keys"). May hold {step}s. */
  title?: string;
  /** 🎓 Teach me: where the maker does this part in the editor, and how, in a line (a Feature Finder id: tutorial/finder.ts). */
  teach?: { feature?: string; how: string };
};

/** How it checks it worked, after. Strings may hold {step}s. */
export type WorkflowCheck =
  | { kind: 'node'; node: string; text: string }
  | { kind: 'event'; node: string; event: EventRef; text: string }
  | { kind: 'behaviour'; node: string; id: string; text: string }
  | { kind: 'var'; node?: string; name: string; text: string }
  | { kind: 'placed'; node: string; text: string }
  | { kind: 'rules'; text: string };

export interface WorkflowDef {
  /** Stable, never reused: 'pf.player-controls'. */
  id: string;
  name: string;
  icon: string;
  version: number;
  /** What it builds, in a line. */
  what: string;
  /** Search words: what a person might ask for ("move my player", "controls", "walk"). */
  words: string;
  steps: WorkflowStep[];
  makes: WorkflowMake[];
  checks?: WorkflowCheck[];
}

/** How the assistant builds (see the top). */
export type WorkflowMode = 'teach' | 'with' | 'for';

/** A workflow under way: kept on the device with the conversation, so it carries on after the drawer's closed. */
export interface WorkflowRun {
  workflow: string;
  version: number;
  mode: WorkflowMode;
  /** The answers so far, by step id. */
  answers: Record<string, unknown>;
  /** The step being asked (its id), or null when every question is answered. */
  at: string | null;
  /** Parts done already (🤝 Build with me does each as it's answered), by their index in `makes`. */
  done: number[];
  startedAt: number;
}

/** An option a question offers, from the workflow or from the game itself. */
export interface StepOption {
  value: string;
  label: string;
  icon?: string;
  /** A node of the game (its id): the assistant shows its picture. */
  node?: string;
}

/** The question being asked now. */
export interface Asking {
  step: WorkflowStep;
  /** The question with earlier answers put in ("How fast should Ant walk?"). */
  ask: string;
  options: StepOption[];
  /** The answer it takes when the maker doesn't say (filled). */
  default?: unknown;
  /** Which question this is, of how many there may be (some may not be asked). */
  index: number;
  of: number;
  /** 🎓 Teach me: where it's done in the editor. */
  teach?: { feature?: string; how: string };
}

/** What an answer did: refused (why), or taken -- with the changes that are ready now (🤝 Build with me does them
 *  as they're ready; the parts, by their index in `makes`, to mark done once they're applied). */
export type AnswerResult = { ok: true; ops: Op[]; parts: number[] } | { ok: false; problem: string };

/** The workflow engine's entry points (workflows/engine.ts, workflows/index.ts). */
export interface WorkflowApi {
  /** Every workflow there is (built in, and from My Library and Forge Packs once they're added). */
  workflows(): WorkflowDef[];
  /** 🔎 The workflows a request may mean ("make my player move with the arrows"), best first, with how well each fits. */
  findWorkflows(text: string, max?: number): { def: WorkflowDef; score: number }[];
  /** What's wrong with a workflow (none: fine): steps, conditions, {step}s used, what it makes, its checks. */
  checkWorkflow(def: WorkflowDef): string[];
  /** Start one. `answers`: some answered already ("make the ANT collect…": its node). */
  startRun(def: WorkflowDef, mode: WorkflowMode, p: Project, answers?: Record<string, unknown>): WorkflowRun;
  /** The question to ask now (null: every question that's asked is answered). ⚡ Build for me skips the ones with a
   *  default that aren't `must`. */
  asking(run: WorkflowRun, def: WorkflowDef, p: Project): Asking | null;
  /** Answer the question being asked (checked: a node that's there, a number in its range…). */
  answer(run: WorkflowRun, def: WorkflowDef, p: Project, value: unknown): AnswerResult;
  /** Take the question's default and go on. */
  skip(run: WorkflowRun, def: WorkflowDef, p: Project): AnswerResult;
  /** Back to the question before (its answer forgotten; parts done stay done -- undo takes them back). */
  back(run: WorkflowRun, def: WorkflowDef, p: Project): void;
  /** Mark parts done once their changes are applied. */
  markDone(run: WorkflowRun, parts: number[]): void;
  /** Everything not done yet, filled (⚡ Build for me: all of it as one list, one undo step). */
  remainingOps(run: WorkflowRun, def: WorkflowDef, p: Project): { ops: Op[]; parts: number[] };
  /** After: whether what it made is there, each check said in words. */
  checkRun(run: WorkflowRun, def: WorkflowDef, p: Project): { text: string; ok: boolean }[];
}
