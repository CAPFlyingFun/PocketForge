// assistant/types.ts
// ------------------------------------------------------------
// 🧭 THE FORGE ASSISTANT: a conversation that builds with you -- offline, from patterns written down (never claimed to
// understand everything). Asked in plain words, it
//   • starts a WORKFLOW (workflows/) -- "make my player move", "add health" -- and asks its questions, with options from
//     the game itself (its own nodes, with their pictures), in the way picked: 🎓 Teach me, 🤝 Build with me, ⚡ Build
//     for me;
//   • makes a change said in one sentence through SAY IT (say/): "make the rock red", "when tapped add 1 to the score";
//   • CHECKS the game (checker/) and offers each fix;
//   • finds where something is (the Feature Finder) and shows it;
//   • knows what "it", "that plant", "my player" and "undo that" mean in the conversation.
// Every change goes through the operations layer (Review changes when big, one undo step). Held sideways it's a drawer
// at the side; upright a sheet from the bottom; it can be minimised, opened half or full screen, and the room stays
// usable while it asks. The conversation, and a workflow under way, are kept on the device.
//
// The assistant never reaches into the editor: everything it uses comes in through AssistantDeps (the lead wires
// them in editor/), so it can be tried with stand-ins.
// ------------------------------------------------------------
import type { Project } from '../types';
import type { Op, OpLine, OpsResult } from '../ops/types';
import type { Here, SayAnswer } from '../say/types';
import type { WorkflowApi, WorkflowMode, WorkflowRun } from '../workflows/types';
import type { Issue } from '../checker/types';

/** A feature the Feature Finder knows (tutorial/finder.ts), as the assistant needs it. */
export interface FeatureRef { id: string; icon: string; title: string; what: string; where: string }

/** What the assistant may use. */
export interface AssistantDeps {
  /** The project being edited (read it; never change it -- changes go through runOps). */
  project(): Project;
  /** Where the maker is: the node picked, the room, the event open. */
  here(): Here;
  /** 💬 Say it 2, with the packs and commands that are on. */
  say(text: string, here: Here): SayAnswer;
  /** The changes a Say it reading makes. */
  readingOps: (reading: Extract<SayAnswer, { kind: 'readings' }>['readings'][number]) => Op[];
  /** 🧾 Apply changes the editor's way (checked, Review changes when big, one undo step). null: refused or cancelled. */
  runOps(ops: Op[], opts: { by: string; intro?: string; review?: 'auto' | 'always' | 'never' }): Promise<OpsResult | null>;
  /** 🔍 What changes would do, in words (nothing changed). */
  checkOps(ops: Op[]): OpsResult;
  /** ↶ Undo the last change (false: nothing to undo). */
  undo(): boolean;
  /** 🧭 The workflows. */
  workflows: WorkflowApi;
  /** 🩺 Check the game. */
  check(): Issue[];
  /** 🔍 THIS GAME's own things matching some words -- its nodes, UI pieces (by name or the words they show), rooms,
   *  variables -- best first, each with a way to go to it (select it, open its settings). "Find my Start button". */
  findInGame?(text: string): { label: string; detail?: string; go: () => void }[];
  /** 🔎 Features matching some words (the Feature Finder), and ▶ Show me one (opens its tab, rings its control). */
  findFeatures(text: string): FeatureRef[];
  showFeature(id: string): void;
  /** Pick a node in the editor (its panels show it). */
  select(nodeId: string): void;
  /** A node's picture, small (its emoji, shape or image), for an option or a message. */
  nodePicture(nodeId: string): HTMLElement | null;
  /** The layout: held sideways (a drawer at the side) or upright (a sheet from the bottom). */
  upright(): boolean;
  /** ⚡ Whole new games of a kind (Quick Create's genres): which fit some words, and one opened at its questions. */
  newGames?: { find(text: string): { id: string; icon: string; name: string }[]; open(id: string): void };
  /** 🏅 Something done worth counting (progress/: optional XP, never a gate) -- a workflow finished. */
  moment?(name: 'workflow.done', id: string): void;
  /** 🤖 Forge AI (optional, the maker's own key; ai/): offered only when nothing offline understood a request, and
   *  only used on a tap. Left out: never offered. */
  ai?: {
    ready(): { ready: boolean; why?: string };
    /** Ask it: 'build' changes the game (through Review changes, one undo step); 'ask' answers in words. */
    ask(text: string, mode: 'build' | 'ask'): Promise<{ say: string; problem?: string; plan?: string; by?: string }>;
    /** Its sheet: the keys, who answers. */
    open(): void;
  };
}

/** One message in the conversation. */
export interface ChatMessage {
  from: 'me' | 'forge';
  text: string;
  at: number;
  /** Buttons under a message from the assistant (a workflow's options, readings to pick, fixes). Kept with the
   *  conversation; a choice already made is shown picked. */
  choices?: { id: string; label: string; icon?: string; node?: string; picked?: boolean }[];
  /** Changes made (or offered), said in words. */
  changes?: OpLine[];
}

/** A conversation, kept on the device (one at a time per game; older ones kept a while). */
export interface Session {
  id: string;
  /** The game it's about (its Home card id, or its name). */
  game: string;
  startedAt: number;
  updatedAt: number;
  /** Its first request, as a title. */
  title: string;
  messages: ChatMessage[];
  /** How it builds: 🎓 Teach me, 🤝 Build with me, ⚡ Build for me. */
  mode: WorkflowMode;
  /** A workflow under way. */
  run?: WorkflowRun;
  /** What "it" means: the node last talked about (its id). */
  lastNode?: string;
}

/** The drawer's (or sheet's) size. */
export type AssistantSize = 'min' | 'half' | 'full';
