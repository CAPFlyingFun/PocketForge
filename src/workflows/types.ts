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
import type { Op } from '../ops/types';
import type { EventRef } from '../ops/types';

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
export type WorkflowMake =
  | { kind: 'ops'; ops: Op[]; when?: Condition; title?: string }
  /** A mechanic (mechanics/) put on a node, copied (the default) or linked. */
  | { kind: 'mechanic'; mechanic: string; node: string; params: Record<string, unknown>; linked?: boolean; when?: Condition; title?: string };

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
