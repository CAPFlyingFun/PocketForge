// say/types.ts
// ------------------------------------------------------------
// 💬 SAY IT 2: a sentence in, blocks and editor changes out -- with no AI. The parser (say/index.ts) reads what's
// said with the vocabulary packs that are on (words/) and the game's own names (its nodes, copies, variables,
// sounds, rooms...), and says what it understood:
//   • GAME LOGIC: blocks in an event of a node ("when this is tapped add 1 to the score and play pop");
//   • EDITOR CHANGES: ops (ops/types.ts) -- "make the rock red", "make a node called Coin", "make the ship twice as
//     fast", "place 3 rocks";
//   • or a QUESTION when it can't tell which (game logic or an editor change? which Ship?);
//   • or what it DIDN'T CATCH -- never a guess dressed up as understanding.
// What it makes goes through the operations layer (ops/), like every other way of building: checked, said in words,
// one undo step (editor/opsRun.ts).
// ------------------------------------------------------------
import type { Action, Project } from '../types';
import type { EventRef, Op } from '../ops/types';
import type { VocabPack } from '../words/types';
import type { MechanicDef } from '../mechanics/types';

/** Where it's said: what "it", "this", "me" mean, and where blocks go when the sentence names no event. */
export interface Here {
  /** 'room': the Say it box over the room; 'events': in a node's events; 'assistant': the 🧭 Forge Assistant. */
  where: 'room' | 'events' | 'assistant';
  /** The node picked (its id). */
  node?: string;
  /** The event shown / open in the events view (blocks go there when the sentence names no event). */
  event?: EventRef;
  /** The room being edited (its id). */
  room?: string;
  /** The node the conversation was last about (the assistant: "it", "that plant"). */
  lastNode?: string;
}

export interface SayOptions {
  here?: Here;
  /** 💬 Custom Say it commands (mechanics with phrases: MechanicDef.command) that are switched on. */
  commands?: MechanicDef[];
  /** The most readings to give (default 3). */
  max?: number;
}

/** What a sentence comes to. */
export type SayIntent =
  /**
   * GAME LOGIC: blocks for an event of a node (its id). `actions` go at the end of that event's blocks (the event made
   * when the node hasn't it). A condition said ("if hp below 1 …") is an If section: ifThen … endIf, never a guard that
   * would stop blocks after it.
   */
  | { kind: 'logic'; node: string; event: EventRef; actions: Action[] }
  /** EDITOR CHANGES: ops (ops/types.ts), applied as they are. */
  | { kind: 'edit'; ops: Op[] };

/** One way of reading a sentence. */
export interface SayReading {
  /** What it comes to: several for a compound sentence ("when tapped add 1 to the score and play pop"). */
  intents: SayIntent[];
  /** Words it didn't use (shown: "didn't catch: …"). Fillers never count. */
  missed: string[];
  /** How sure, 0..1: every word used, nothing guessed (no default it had to pick), is 1. */
  sure: number;
  /** What it understood, said back plainly ("When this is tapped: add 1 to the score, then play pop."). */
  said: string;
  /** The word entries it used (their ids), for the test bench and the command editor's "used". */
  used: string[];
}

/** Say it's answer. */
export type SayAnswer =
  /** Up to `max` readings, best first. */
  | { kind: 'readings'; readings: SayReading[] }
  /** It can't tell (game logic or an editor change? which Ship?): a question, and the reading each answer gives. */
  | { kind: 'ask'; question: string; options: { label: string; reading: SayReading }[] }
  /** Nothing caught: the words it didn't use, and a hint of what it does understand. */
  | { kind: 'none'; missed: string[]; hint: string };

/** The parser's own entry points (say/index.ts). */
export interface SayApi {
  /** 💬 Read a sentence (or several, parted by "." / ";" / "then"). */
  say(text: string, p: Project, packs: VocabPack[], opts?: SayOptions): SayAnswer;
  /** A reading as the changes it makes, for the operations layer (logic: event.ensure + block.add each; edit: its ops). */
  readingOps(reading: SayReading): Op[];
}
