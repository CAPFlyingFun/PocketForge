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
import type { EventDef, ObjectDef, Project, VarDef } from '../types';
import type { Settings } from '../behaviours/types';
import type { Op, OpLine } from '../ops/types';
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
   * 💬 A custom Say it command: its phrases ({param} slots, words/types.ts grammar; a slot's name is a param's key).
   * GAME LOGIC by default: the blocks of its FIRST event (makes.events[0].actions, filled) go where it's said -- that
   * event's type is only where the command editor tries it. `editor`: an EDITOR command, running `ops` ({param}s in
   * them) instead. `on`: switched on (Say it reads it); left out, on.
   */
  command?: { phrases: string[]; editor?: boolean; ops?: Op[]; on?: boolean };
  /** Where it came from: 'mine' (made on this device), 'pack:<pack id>', 'project' (came with a project). */
  source: string;
  /** When it was saved, ms since 1970. */
  savedAt?: number;
  /** How a use of it reads on a node's card, {param}s filled ("{amount} every {seconds} s"); left out, its values
   *  are listed ("Amount 5 · Seconds 2"). mechanics/uses.ts useWords */
  summary?: string;
}

/**
 * What a use put on its node and in the game (MechanicUse.made), so taking it off takes away only what it made: a
 * variable or a behaviour the node had before stays, with its value. When a use is taken off, what another use still
 * needs is handed to that use instead of being taken away.
 */
export interface MechanicMade {
  /** The versions of its mechanic it kept in the game (Project.mechanics): let go with the last use of each. */
  defs?: number[];
  /** Behaviours it put on the node. */
  behaviours?: string[];
  /** Behaviours the node had already whose settings it set: each one's settings before (put back when it's taken off,
   *  unless they were changed since). */
  settings?: Record<string, Settings>;
  /** The node's own variables it made. */
  vars?: string[];
  /** 🌐 The game's variables it made. */
  globals?: string[];
  /** The lists it started ('vars': the node's variables, 'globals': the game's): taken away again once empty. */
  lists?: ('vars' | 'globals')[];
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
  /** What it put on its node and in the game (left out: nothing). The changes keep it; nothing else needs to. */
  made?: MechanicMade;
}

/** A value in a group of events that could be a parameter ("Save as a mechanic" offers each). */
export interface FoundParam {
  /** Its key, made from what it is ("amount", "target", "sound"). */
  key: string;
  label: string;
  kind: MechanicParamKind;
  /** The value found (the parameter's default). */
  default: string | number | boolean;
  /** Where it was found, in words: "When touching Rock · Add 10 to score · amount" (the same value in several places
   *  is one parameter). */
  at: string[];
  /** Offered ticked: a node named, a sound, a variable, a number in a block's box; unticked: 0, 1, a block's own default. */
  suggested: boolean;
}

/** The mechanics module's entry points (mechanics/index.ts). */
export interface MechanicsApi {
  /** What's wrong with a definition (none: fine): ids, params, what it makes (known blocks, events, behaviours), its
   *  {param}s all defined, a command's phrases. */
  checkMechanic(def: MechanicDef): string[];
  /** What it makes with these values (defaults under them), filled (mechanics/fill.ts). */
  mechanicMakes(def: MechanicDef, params: Record<string, string | number | boolean>): MechanicMakes;
  /** 🔎 The values in events that could be parameters (Save as a mechanic). */
  findParams(events: EventDef[], obj: ObjectDef, p: Project): FoundParam[];
  /** A definition from events, with the parameters chosen put in as {key}s. */
  mechanicFromEvents(events: EventDef[], obj: ObjectDef, p: Project, head: { id: string; name: string; icon: string; what: string }, chosen: FoundParam[]): MechanicDef;
  /** ⚡ The events a node's LINKED mechanics make as the game starts (the runtime: beside its behaviours' events). */
  mechanicEvents(obj: ObjectDef, p: Project): EventDef[];
  /** Where a project uses a mechanic (or every mechanic): the node, the use, the definition the project keeps. */
  usesIn(p: Project, mechanicId?: string): { node: ObjectDef; use: MechanicUse; def: MechanicDef | null }[];
  /** A use in words, for the node's card: "🧩 Heal over time · 5 every 2 s (linked, v2)". */
  useWords(use: MechanicUse, def: MechanicDef | null): OpLine;
}
