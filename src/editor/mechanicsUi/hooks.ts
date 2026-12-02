// editor/mechanicsUi/hooks.ts
// ------------------------------------------------------------
// 🧩 WHAT THE MECHANICS SCREENS NEED FROM THE EDITOR -- and nothing else. The three screens (saveSheet.ts: 🧩 Save as
// mechanic; mechanicsCard.ts: a node's 🧩 Mechanics card; commandEditor.ts: the 💬 custom Say it command editor) never
// read the editor's state or its modules themselves: everything comes through these hooks, so the same screens run in
// the editor and in scripts/test-mechanics-ui.mts (with a game, the real mechanics module and a library in memory).
//
// Every change they make to the game is a list of operations (ops/types.ts: mechanic.use / .set / .update / .remove,
// event.delete) handed to runOps: checked, 👀 Review changes when it's big, ONE ↶ undo step.
// ------------------------------------------------------------
import type { ObjectDef, Project } from '../../types';
import type { Op, OpsResult } from '../../ops/types';
import type { MechanicDef, MechanicsApi } from '../../mechanics/types';
import type { LibraryItem, PutResult } from '../../library/types';
import type { UsedIn } from '../../library/used';
import type { SayAnswer } from '../../say/types';

/** How a list of changes is run (a part of editor/opsRun.ts RunOptions: runOps itself can be handed over as it is). */
export interface MechanicsRunOptions {
  /** Who's asking: Review changes' title says it ("🧩 Mechanics"). */
  by: string;
  /** A line over the list in Review changes ("Its 3 events are made again with the new values."). */
  intro?: string;
  /** 'auto' (left out): looked at when the list is big; 'always': looked at whatever it is. */
  review?: 'auto' | 'always';
}

/** 🧩 The hooks (the editor's own are made in one place: "Needs from the lead" in the report says how). */
export interface MechanicsUiHooks {
  /** The project being edited (editor/state.ts state.project). */
  project(): Project;
  /** The node picked in the editor (null: none) -- what "Use it on … now" and the command test mean by "here". */
  node(): ObjectDef | null;
  /** 🧾 Run changes the editor's way (editor/opsRun.ts runOps): checked, looked at when big, one undo step. Resolves to
   *  the result once done -- null when refused or cancelled (nothing changed; the editor has said why). */
  runOps(ops: Op[], opts: MechanicsRunOptions): Promise<OpsResult | null>;
  /** 🔍 What changes would do to the project being edited, in words -- nothing is changed (editor/opsRun.ts checkHere).
   *  The command editor says an EDITOR command's changes with it. */
  checkOps(ops: Op[]): OpsResult;
  /** The mechanics module's entry points (mechanics/index.ts MECHANICS). */
  api: MechanicsApi;
  /** 📚 Keep a mechanic in My Library as the maker's own (ForgeLibrary.put('mechanic', def, 'mine')). Fails with the
   *  library's own error (a full device, a definition it can't keep): the screens say its words. */
  keep(def: MechanicDef): Promise<PutResult>;
  /** 📚 What My Library keeps of a kind, every version (ForgeLibrary.list). */
  list(kind: 'mechanic'): Promise<LibraryItem[]>;
  /** 💬 Say it, with this command added (and switched on) beside those that are on, said where the maker is (the node
   *  picked). The command editor's 🧪 TEST. A reading made by this command lists its word entry in `used` as
   *  "<pack>/command/<mechanic id>/<n>" (words/types.ts ids) -- that's how it's told apart (readingIsCommand). */
  trySay(sentence: string, def: MechanicDef): SayAnswer;
  /** 🔎 Where a mechanic is used: the game open now, and the games kept on this device (library/used.ts whereUsed). */
  whereUsed(def: MechanicDef): Promise<UsedIn[]>;
  /** ＋ Choose a mechanic to put on a node (My Library's, and the ones the game keeps): null when nothing was chosen.
   *  mechanicsCard.ts openMechanicPicker is one, ready made. */
  pickMechanic(): Promise<MechanicDef | null>;
  /** Draw the inspector again (a card folded or opened: nothing in the game changed). */
  changed(what?: 'inspector'): void;
  /** 👁 Show a node's events at a group (a copied use's events): left out, the card says where they are in words. */
  showEvents?(obj: ObjectDef, group: string): void;
}
