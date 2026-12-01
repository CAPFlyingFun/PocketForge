// say/types.ts
// ------------------------------------------------------------
// 💬 SAY IT 2: what it knows about the game, and what a sentence comes to. The parser (say/index.ts) reads a
// sentence with the vocabulary packs (words/) and the game's own names, and says what it understood -- as GAME LOGIC
// (blocks in an event: "when this is tapped add 1 to the score") or EDITOR CHANGES (ops: "make the ship twice as
// fast", "make a node called Coin"), or asks when it can't tell which, or says what it didn't catch. Never AI: only
// patterns written down, and honest about the words it didn't use.
// What it makes goes through the operations layer (ops/), like every other way of building.
// ------------------------------------------------------------
import type { Action, Project } from '../types';
import type { EventRef, Op } from '../ops/types';

/** What Say it knows about the game (sayWorldOf in say/index.ts builds it from a project). */
export interface SayWorld {
  nodes: {
    id: string;
    name: string;
    playable?: boolean;
    /** Its own variables, and their starting values. */
    vars: { name: string; value: unknown }[];
    /** Its behaviours' ids, and their settings as they are. */
    behaviours: { id: string; settings: Record<string, unknown> }[];
  }[];
  /** Placed copies' IDs in code (Ship1, Player_Ship1), and their node's name. */
  copies: { id: string; node: string }[];
  /** 🌐 The game's own variables. */
  globals: { name: string; value: unknown }[];
  sounds: string[];
  rooms: string[];
  stories: string[];
  tables: string[];
  paths: string[];
  tiles: string[];
  /** 🎮 The actions' names (Fire, Jump). */
  actions: string[];
  /** What "it", "this", "me" mean: the node picked in the editor -- and the event shown, where blocks go when the
   *  sentence names none. */
  here?: { node: string; event?: EventRef };
}

/** What a sentence comes to. */
export type SayIntent =
  /** GAME LOGIC: blocks in an event of a node (`node` the one picked when the sentence names none). */
  | { kind: 'logic'; node: string; event: EventRef; actions: Action[] }
  /** EDITOR CHANGES: ops (ops/types.ts). */
  | { kind: 'edit'; ops: Op[] };

/** One way of reading a sentence. */
export interface SayReading {
  /** What it comes to: several for a compound sentence ("when tapped add 1 to the score and play pop"). */
  intents: SayIntent[];
  /** Words it didn't use (shown: "didn't catch: …"). Fillers never count. */
  missed: string[];
  /** How sure, 0..1: every word used and nothing guessed is 1. */
  sure: number;
  /** What it understood, in words, said back ("When this is tapped: add 1 to the score, then play pop"). */
  said: string;
}

/** Say it's answer. */
export type SayAnswer =
  /** Up to 3 readings, best first. */
  | { kind: 'readings'; readings: SayReading[] }
  /** It can't tell (game logic or an editor change? which Ship?): a question, and a reading for each answer. */
  | { kind: 'ask'; question: string; options: { label: string; reading: SayReading }[] }
  /** Nothing caught: the words it didn't use, and a hint of what it does understand. */
  | { kind: 'none'; missed: string[]; hint: string };

/** The parser's own entry points (say/index.ts), here so the rest can be written against them. */
export interface SayApi {
  sayWorldOf(p: Project, here?: SayWorld['here']): SayWorld;
  /** Read a sentence. */
  say(text: string, world: SayWorld, packs: import('../words/types').VocabPack[]): SayAnswer;
  /** A reading as the changes it makes (logic: event.ensure + block.add; edit: its ops), for the operations layer. */
  readingOps(reading: SayReading): Op[];
}
