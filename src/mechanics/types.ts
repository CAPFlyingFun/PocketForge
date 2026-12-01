// mechanics/types.ts
// ------------------------------------------------------------
// 🧩 MECHANICS: a piece of a game kept to use again -- "heal over time", "shoot at the nearest enemy", "collect and
// carry" -- as DATA: its typed parameters, and the events, behaviours and variables it makes with {param}s in them.
// The same one format is a saved event group, a library entry, a custom Say it command (one with a phrase) and what
// the assistant's workflows put on a node. A game never needs a mechanic to run: what it makes are ordinary events.
//
// Put on a node it's COPIED (the default: its events go into the node's own, each tagged with the use it came from)
// or LINKED (its events are made from the definition as the game starts, like a behaviour's, with the node's own
// values over the definition's defaults, at the version it was put on with -- an update is offered, never forced).
// ------------------------------------------------------------
import type { EventDef, VarDef } from '../types';
import type { Settings } from '../behaviours/types';
import type { Op } from '../ops/types';
import type { Role } from '../words/types';

/** What a parameter holds (its box in the editor; its slot's role in a command). */
export type MechanicParamKind = 'number' | 'text' | 'bool' | 'choice' | 'node' | 'var' | 'sound' | 'room' | 'key' | 'color' | 'table' | 'emoji';

export interface MechanicParam {
  /** Stable within the mechanic: what {key} in what it makes is replaced by. Letters, digits and _. */
  key: string;
  label: string;
  kind: MechanicParamKind;
  default: string | number | boolean;
  /** A choice's options: value and words. */
  options?: [string, string][];
  /** A number's range. */
  min?: number;
  max?: number;
  hint?: string;
  /** A command's slot reads it as this (words/types.ts); left out, from its kind. */
  role?: Role;
}

/**
 * What it makes on the node it's put on. Any string in it may hold {param}s, replaced by the values; a string that
 * is exactly "{param}" takes the value as it is (a number stays a number, true stays true).
 */
export interface MechanicMakes {
  events?: EventDef[];
  behaviours?: { id: string; settings: Settings }[];
  /** Its own variables: made if the node has none of that name (one it has keeps its value). */
  vars?: VarDef[];
  /** 🌐 The game's variables it needs: made if the game has none of that name. */
  globals?: VarDef[];
}

export interface MechanicDef {
  /** Stable, never reused: '<source>.<slug>' -- 'pf.heal', 'mine.k3x9a2'. */
  id: string;
  name: string;
  icon: string;
  /** Whole numbers, from 1. */
  version: number;
  /** What it does, in a line. */
  what: string;
  /** Search words. */
  words?: string;
  params: MechanicParam[];
  makes: MechanicMakes;
  /**
   * 💬 A custom Say it command: its phrases ({param} slots, words/types.ts grammar). Game logic by default (it makes
   * its events' blocks where it's said); `editor`: an editor command, running `ops` ({param}s in them).
   */
  command?: { phrases: string[]; editor?: boolean; ops?: Op[] };
  /** Where it came from: 'mine' (made on this device), 'pack:<pack id>', 'project' (came with a project). */
  source: string;
  /** When it was saved, ms since 1970. */
  savedAt?: number;
}

/** A mechanic put on a node (ObjectDef.mechanics). */
export interface MechanicUse {
  /** This use's own id, stable (its copied events are tagged with it: EventDef.from). */
  id: string;
  /** MechanicDef.id. */
  mechanic: string;
  /** The definition's version it was put on with. */
  version: number;
  /** Linked: made from the definition as the game starts; copied (false): its events are the node's own now. */
  linked: boolean;
  /** The values given (a linked use's own values over the definition's defaults; what's left out is the default). */
  params: Record<string, string | number | boolean>;
  /** ⏸ Switched off (a linked use: its events aren't in the game). */
  off?: boolean;
}
