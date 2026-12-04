// ops/types.ts
// ------------------------------------------------------------
// 🧾 THE CHANGES A PROJECT CAN BE GIVEN, as data. Every way of building -- the panels, Say it, a custom command, a
// mechanic, a workflow, the assistant, an AI's answer, a lesson's 🪄 Do it for me -- says what it wants as a list of
// these, and the operations layer (ops/index.ts) checks the list against the project, says it in words (Review
// changes), and applies it as ONE undo step, all of it or none of it.
//
// A thing is named the way a person names it -- a node by its name ("Ball") or its id, an event by its kind and its
// setting ("When created", "Collides with Rock") -- so the same list means the same thing wherever it comes from.
// The ones that make something are REPEAT-SAFE ("ensure"): done twice, they make it once.
// ------------------------------------------------------------
import type { Instance, Sprite, VarDef, WinLoseRules } from '../types';
import type { Settings } from '../behaviours/types';
import type { MechanicDef } from '../mechanics/types';

/** A node: by its id, or by its name (names match whatever their case). */
export interface NodeRef { id?: string; name?: string }
/** A room: by its id or its name; left out, the room being edited (or the first). */
export interface RoomRef { id?: string; name?: string }
/**
 * An event of a node: the first of that kind (with that setting, when one's given: "Collides with Rock"), or with
 * `nth`, the nth of them (from 0).
 */
export interface EventRef { type: string; param?: string; nth?: number }
/** A block's boxes, as typed (numbers, words, true / false). */
export type Args = Record<string, string | number | boolean>;
/** A variable's starting value: a number, words, true / false, or a 📋 list. */
export type Value = VarDef['value'];
/** A node's look, the parts given (an emoji, a colour, a size...). */
export type LookPatch = Partial<Pick<Sprite, 'shape' | 'emoji' | 'color' | 'w' | 'h' | 'facing'>>;

/** The kinds of thing in the asset tree's folders (assetTree.ts). */
export type FolderKind = 'objects' | 'rooms' | 'sounds' | 'images' | 'tables' | 'shapes' | 'stories';

/** One change. `op` says which; the rest is what it needs. */
export type Op =
  // ---- nodes ----
  /** 🔷 A node by this name, made if there's none (with `adoptUnnamed`: a node the maker made and hasn't named yet,
   *  "Object1", is given the name instead). Its look is set either way when one's given. */
  | { op: 'node.ensure'; name: string; look?: LookPatch; adoptUnnamed?: boolean }
  /** 🔷 A new node, always (its name taken: refused). */
  | { op: 'node.create'; name: string; look?: LookPatch }
  /** ⧉ A copy of a node under a new name: its look, events, variables and behaviours with it (repeat-safe). */
  | { op: 'node.copy'; from: NodeRef; name: string }
  /** ✏️ A node renamed, and everything that names it (events, blocks, behaviours). */
  | { op: 'node.rename'; node: NodeRef; to: string }
  /** 🗑 A node, its copies in every room, and what it is in the asset tree. */
  | { op: 'node.delete'; node: NodeRef }
  /** 🎨 A node's look. */
  | { op: 'node.look'; node: NodeRef; look: LookPatch }
  /** 🎮 📌 🔁 🧱 One of a node's switches: playable, on the screen, carried between rooms, stopped by walls. */
  | { op: 'node.flag'; node: NodeRef; flag: 'playable' | 'gui' | 'persistent' | 'solidTiles'; value: boolean }
  /** 🗂 The layer a node's drawn on (higher on top). */
  | { op: 'node.layer'; node: NodeRef; layer: number }
  // ---- variables ----
  /** 🔢 A variable's starting value (made if there's none): a node's own, or 🌐 the game's (no node). */
  | { op: 'var.set'; node?: NodeRef; name: string; value: Value; saved?: boolean }
  /** 🗑 A variable. */
  | { op: 'var.delete'; node?: NodeRef; name: string }
  // ---- events and blocks ----
  /** ⚡ An event of a node, added if it has none of that kind (and setting); its group set when one's given. */
  | { op: 'event.ensure'; node: NodeRef; event: EventRef; group?: string }
  /** ⚡ An event, always added (a second "Every frame" of its own). */
  | { op: 'event.add'; node: NodeRef; event: EventRef; group?: string }
  /** 🗑 An event and its blocks. */
  | { op: 'event.delete'; node: NodeRef; event: EventRef }
  /** ⏸ An event switched off (kept, not run) or on. */
  | { op: 'event.off'; node: NodeRef; event: EventRef; off: boolean }
  /**
   * 🧱 A block in an event (the event made if it isn't there), at the end or at `at`. With `ensure`, repeat-safe: a
   * block of that kind already there -- with `ensure.match`, the one whose boxes say these (or one not set up yet) --
   * is set rather than adding a second.
   */
  | { op: 'block.add'; node: NodeRef; event: EventRef; block: string; args?: Args; at?: number; ensure?: { match?: string[] } }
  /** 🧱 A block's boxes set (the block `at` its place in the event). */
  | { op: 'block.set'; node: NodeRef; event: EventRef; at: number; args: Args }
  /** 🗑 A block. */
  | { op: 'block.delete'; node: NodeRef; event: EventRef; at: number }
  // ---- behaviours ----
  /** 🧲 A behaviour on a node, added if it has none of it; its settings set either way. */
  | { op: 'behaviour.ensure'; node: NodeRef; id: string; settings?: Settings }
  /** 🗑 A behaviour taken off a node. */
  | { op: 'behaviour.remove'; node: NodeRef; id: string }
  // ---- the room ----
  /**
   * 📍 Copies of a node placed in a room until there are `count` (at these middles, or spread out). `fit`: the middles
   * are for an 800 × 400 room, and are stretched to the room's own size (🧭 a workflow's: in a room 3 screens wide its
   * coins were all in the first -- found playtesting).
   */
  | { op: 'copy.ensure'; node: NodeRef; count: number; at?: [number, number][]; room?: RoomRef; fit?: boolean }
  /** 📍 One more copy, its middle at (x, y). */
  | { op: 'copy.place'; node: NodeRef; x: number; y: number; room?: RoomRef }
  /** ✋ A placed copy moved (its middle to x, y). `copy`: its id, or its ID in code (Ship1). */
  | { op: 'copy.move'; copy: string; x: number; y: number }
  /** 🗑 A placed copy. */
  | { op: 'copy.delete'; copy: string }
  // ---- the game ----
  /** 🚪 A room by this name, made if there's none. */
  | { op: 'room.ensure'; name: string }
  /** 🧊 A room played in 3D or flat again (every room: `all`). Its 3D cameras, terrain and tiles are kept either way. */
  | { op: 'room.view3d'; on: boolean; room?: RoomRef; all?: boolean }
  /** 🎥 A 3D camera added to a room: a kind (first, third, follow, shoulder, side, top, orbit, static), its name if given. */
  | { op: 'camera3d.add'; kind: 'first' | 'third' | 'follow' | 'shoulder' | 'side' | 'top' | 'orbit' | 'static'; name?: string; room?: RoomRef }
  /** 🏁 Win and lose rules: the game's, or a room's own (null: none -- a room then plays by the game's). */
  | { op: 'rules.set'; room?: RoomRef; rules: WinLoseRules | null }
  /** 🎲 A random table by this name, its rows (made if there's none). */
  | { op: 'table.set'; name: string; rows: { value: string; weight: number }[] }
  /** ⚙️ One of the game's own settings (those listed in SETTING_KEYS). */
  | { op: 'setting.set'; key: SettingKey; value: string | number | boolean }
  /** 📂 Something put in a folder of the asset tree ('' takes it out). `item`: its id. */
  | { op: 'folder.move'; kind: FolderKind; item: string; folder: string }
  // ---- 🧩 mechanics (mechanics/ops.ts) ----
  /**
   * Put a mechanic on a node: COPIED (the default: its events become the node's own, each tagged with this use) or
   * LINKED (its events are made from the definition as the game starts). `mechanic`: its definition (kept in the
   * project, Project.mechanics, if the project hasn't it at that version) or the id of one the project has. Repeat-
   * safe: a node that has a use of that mechanic already gets the new values instead of a second one.
   */
  | { op: 'mechanic.use'; node: NodeRef; mechanic: MechanicDef | string; params?: Record<string, ParamValue>; linked?: boolean }
  /** Change a use's values: a linked one's own values; a copied one's events made again with them, where they were. */
  | { op: 'mechanic.set'; node: NodeRef; use: string; params: Record<string, ParamValue> }
  /** Take a use off its node -- its events with it; `keep`: a linked use's events kept as the node's own (⇄ Turn
   *  into events), a copied use's events kept, no longer tagged. */
  | { op: 'mechanic.remove'; node: NodeRef; use: string; keep?: boolean }
  /** A use moved to another version of its mechanic that the project has (the newest, when none's given). */
  | { op: 'mechanic.update'; node: NodeRef; use: string; version?: number };

/** A mechanic's parameter value. */
export type ParamValue = string | number | boolean;

/** The game settings a change may set (the rest have panels of their own). */
export const SETTING_KEYS = ['width', 'height', 'background', 'showScore', 'scoreLabel', 'saveScore', 'bestScore', 'lives', 'showHealth', 'healthMax', 'fit', 'minimap', 'showFps', 'silentSound'] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

/** What a change is: small and clear (Say it does it at once, with undo), or big (it makes or takes away, or replaces): looked at first. */
export type OpSize = 'small' | 'big';

/** One change in words, for Review changes (its icon, what it says, how big it is). */
export interface OpLine { icon: string; text: string; size: OpSize }

/** What a list of changes came to. */
export type OpsResult =
  | {
    ok: true;
    /** Each change in words, in order. */
    lines: OpLine[];
    /** What was made: the ids of new nodes, events (node id and index), blocks, copies and rooms, in order. */
    made: Made[];
  }
  | {
    ok: false;
    /** Which change was refused (from 0), and why -- in words for a person. Nothing was changed. */
    at: number;
    problem: string;
    /** The changes before it, in words (they'd have been fine). */
    lines: OpLine[];
  };

/** Something a change made or found (so a caller can go on from it: the node it made, the event it found...). */
export type Made =
  | { kind: 'node'; id: string; name: string; isNew: boolean }
  | { kind: 'event'; node: string; index: number; isNew: boolean }
  | { kind: 'block'; node: string; event: number; index: number; isNew: boolean }
  | { kind: 'copy'; id: string; room: string; copy: Instance }
  | { kind: 'room'; id: string; isNew: boolean }
  /** 🧩 A mechanic's use on a node (its own id), new or changed. */
  | { kind: 'mechanic'; node: string; use: string; isNew: boolean };
