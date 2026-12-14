// create/genreKit.ts
// ------------------------------------------------------------
// The shape of a genre and the small helpers every genre file uses (a workflow step, changes of its own, an option…).
// Split out of genres.ts so each genre can live in its own file (create/genres/<id>.ts) without a circular import.
// ------------------------------------------------------------
import type { Op } from '../ops/types';
import type { WinLoseRules } from '../types';
import type { Condition, WorkflowStep } from '../workflows/types';
import { filledNumber } from '../workflows/engine';

/** 🧭 A workflow run ⚡ Build for me, its answers filled from the genre's ('{step}'). */
export interface GenreWorkflowStep {
  /** The workflow's id ('pf.player-controls'). */
  workflow: string;
  /** Its answers, by its questions' ids: every question it would ask is answered here (assemble.ts refuses a guess). */
  answers: Record<string, unknown>;
  /** Run only when this holds (of the genre's answers). */
  when?: Condition;
}
/** 🧾 Changes of the genre's own. */
export interface GenreOpsStep {
  /** What it makes, in a few words ("Two ledges to jump onto"). May hold {step}s. */
  title: string;
  ops: Op[];
  /** Made only when this holds (of the genre's answers). */
  when?: Condition;
}
/** One step of putting a game together. */
export type GenreStep = GenreWorkflowStep | GenreOpsStep;

/** ⚡ A kind of game, and how a starter one is made. */
export interface GenreDef {
  /** Stable, never reused: 'platformer'. */
  id: string;
  icon: string;
  name: string;
  /** What it is, in a line (its card says it). */
  what: string;
  /** Search words: what a person might call it ("mario jump levels"). */
  words: string;
  /** The made game's name, unless the maker gives one. */
  gameName: string;
  /** How it's won and lost, in a line (its card and its questions say it). */
  goal: string;
  /** Its few questions, each with a default (no node questions: a genre starts from nothing). */
  questions: WorkflowStep[];
  /** How it's put together, in order (rules last). */
  assemble: GenreStep[];
}

/** Is it a workflow step (or changes of its own)? */
export const isWorkflowStep = (s: GenreStep): s is GenreWorkflowStep => typeof (s as GenreWorkflowStep).workflow === 'string';

// ------------------------------------------------------------
// Helpers: a step of each kind, and an option
// ------------------------------------------------------------
/** 🧭 A workflow, run ⚡ Build for me with these answers. */
export const run = (workflow: string, answers: Record<string, unknown>, when?: Condition): GenreWorkflowStep => ({ workflow, answers, ...(when ? { when } : {}) });
/** 🧾 Changes of the genre's own, with what they make in words. */
export const own = (title: string, ops: Op[], when?: Condition): GenreOpsStep => ({ title, ops, ...(when ? { when } : {}) });
/** An option of a choice. */
export const opt = (value: string, label: string, icon?: string) => ({ value, label, ...(icon ? { icon } : {}) });
/** A choice of looks: each an emoji, said as a person would ("a fox"). */
export const looks = (...list: [string, string][]) => list.map(([emoji, label]) => opt(emoji, label, emoji));
/** A game setting. */
export const set = (key: Extract<Op, { op: 'setting.set' }>['key'], value: string | number | boolean): Op => ({ op: 'setting.set', key, value });
/** The game's own 🏁 rules (a filled '{step}' where a number goes: filledNumber). */
export const rules = (r: WinLoseRules): Op => ({ op: 'rules.set', rules: r });

/**
 * 📍 Where a node's MIDDLE goes in a room that is W × H. `copy.ensure`'s places are stretched from an 800 × 400 room to the
 * room's own size (the workflow engine's `fit`), so a genre with a room of its own size gives its places through this and
 * they land where they are said to.
 */
export const roomAt = (W: number, H: number, x: number, y: number): [number, number] => [(x * 800) / W, (y * 400) / H];
