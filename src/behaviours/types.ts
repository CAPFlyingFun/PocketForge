// behaviours/types.ts
// ------------------------------------------------------------
// 🧲 BEHAVIOURS: ready-made ways a node moves and acts (draggable, grid
// snapping, and later platformer, top-down, wander, health…), each with a few
// settings. The shapes they're kept in, and the shape of a behaviour itself.
//
// KEY IDEA: a behaviour RUNS AS THE EVENTS IT MAKES. It's never a hidden
// engine feature: from its settings it writes ordinary events (with blocks and
// Custom code), the game runs them before the node's own events, and
// "⇄ Turn into events" hands you those same events to read and change.
// ------------------------------------------------------------
import type { ParamDef, ParamKind } from '../blocks';
import type { EventDef, ObjectDef } from '../types';

/** A setting's value: a number, words, or on / off. */
export type SettingValue = string | number | boolean;
/** A behaviour's settings by their keys (e.g. { start: 'hold', hold: 0.4 }). */
export type Settings = Record<string, SettingValue>;

/**
 * 🧲 One behaviour on a node, as the project keeps it (ObjectDef.behaviours): which one, switched off or not, and
 * its settings. A setting left out is its default, so an older project (or one made before a setting existed)
 * loads as it was.
 */
export interface BehaviourUse {
  /** Which behaviour (a BehaviourDef's id, e.g. 'draggable'). */
  id: string;
  /** ⏸ Switched off: kept with its settings, but its events aren't in the game. */
  off?: boolean;
  settings: Settings;
}

/** A node that may have behaviours (ObjectDef.behaviours, once types.ts has it: see INTEGRATION.md). */
export type BehaviourHost = ObjectDef & { behaviours?: BehaviourUse[] };

/**
 * One of a behaviour's settings: a block's box (ParamDef: 'choice', 'object', 'text', 'expr'…) plus two kinds of
 * its own -- 'bool' (a tick box) and 'number' (a plain number; blank allowed when `blank` says what blank means).
 */
export interface SettingDef extends Omit<ParamDef, 'kind' | 'default'> {
  kind: ParamKind | 'bool' | 'number';
  default: SettingValue;
  /** A line under it, in plain words. */
  hint?: string;
  /** Shown only when this says so (e.g. "Hold for … seconds" only when it starts after a hold). Left out: always. */
  shown?: (s: Settings) => boolean;
  /** For 'number': the smallest and biggest it can be (it's kept between them). */
  min?: number;
  max?: number;
  /** For 'number': it may also be an expression with { } (`{Power} * 2`, a node's variable), worked out as the game runs. */
  live?: boolean;
}

/**
 * 📨 An event a behaviour offers to add with one tap ("When picked up"): a normal event of the node's own,
 * of a type that already exists (a behaviour tells its node things by 📨 messages: "When it gets message …").
 */
export interface OptionalEvent {
  key: string;
  icon: string;
  label: string;
  /** What it's for, in a line. */
  help: string;
  /** Offered only when this says so (e.g. "When let go where it can't go" only when there's somewhere it can't go). */
  shown?: (s: Settings) => boolean;
  /** The event to add (its blocks: a comment saying where it comes from, then yours). */
  make: (s: Settings, obj: ObjectDef) => EventDef;
  /** Whether the node has it already (left out: an event of the same type and setting). */
  has?: (obj: ObjectDef) => boolean;
}

/** 🧲 A behaviour: what it's called, what it's for, its settings, and the events it makes from them. */
export interface BehaviourDef {
  id: string;
  icon: string;
  name: string;
  /** Which group of the ＋ Add behaviour picker it's in (BEHAVIOUR_GROUPS). */
  group: string;
  /** What it does, in one line. */
  what: string;
  /** A few lines more: how to use it, what goes with it. */
  help: string[];
  settings: SettingDef[];
  /** A few words on how it's set, for its line when it's folded ("after a 0.4 s hold · across only"). */
  summary?: (s: Settings) => string;
  /** ⚠️ Something to tell about it on this node, as it's set (null: nothing): "It never snaps: tick one of…". */
  warn?: (s: Settings, obj: ObjectDef) => string | null;
  /**
   * ⚡ The events it makes from its settings (each one new: the caller may keep or change them). They run before
   * the node's own events, in the order given.
   */
  events: (s: Settings, obj: ObjectDef) => EventDef[];
  /** 📨 Events it offers to add with one tap. */
  optional?: OptionalEvent[];
  /** Words people may search for it with (the picker's search). */
  words?: string;
}
