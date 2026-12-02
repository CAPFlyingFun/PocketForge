// mechanics/index.ts
// ------------------------------------------------------------
// 🧩 MECHANICS: ONE FORMAT, COPIED OR LINKED. A mechanic is DATA (types.ts): a name, a version, typed values with
// defaults, and the events, behaviours and variables it makes with {value}s in them (fill.ts). The same format is a
// saved group of events, a library entry, what a workflow puts on a node, and a 💬 custom Say it command (one with
// a phrase: MechanicDef.command).
//
//   COPIED (the default): its events land in the node as ⇄ Turn into events puts a behaviour's -- the node's own,
//     in a group named after it, each tagged with its use (EventDef.from) so it can be changed with new values and
//     taken off again. A game never needs the mechanic to run them.
//   LINKED: it sits on the node like a behaviour; its events are made as the game starts (mechanicEvents, which the
//     runtime takes beside behaviourEvents), from the definition the game keeps (Project.mechanics) at the version
//     it was put on with, with the node's own values over the defaults. An update is offered, never forced.
// Putting one on, changing its values, updating it and taking it off are changes of the operations layer
// (ops.ts: mechanic.use / .set / .update / .remove), so they're checked, said in words, undone in one step and done
// all or nothing; doing one twice is doing it once.
//
//   check.ts   what's wrong with a definition (checkMechanic)
//   values.ts  what each kind of value takes; a use's values
//   uses.ts    what a mechanic makes; the definitions a game keeps; the events of a node's linked uses; a use in words
//   find.ts    🔎 Save as a mechanic: the values in events that could be its parameters, and a definition from them
//   plan.ts    what putting on, changing and taking off a use does (worked out, then done)
//   ops.ts     the four changes
//   rename.ts  ✏️ a node renamed: the values and kept definitions that name it follow
// Pure: no page, no editor state. scripts/test-mechanics.mts tries it all.
// ------------------------------------------------------------
import type { MechanicsApi } from './types';
import { checkMechanic } from './check';
import { findParams, mechanicFromEvents } from './find';
import { mechanicEvents, mechanicMakes, usesIn, useWords } from './uses';

export * from './types';
export { fillParams, paramsUsed, PARAM_KEY } from './fill';
export { checkMechanic, mechanicErrors, isWarning, WARN, type CheckOptions } from './check';
export { findParams, mechanicFromEvents } from './find';
export {
  mechanicMakes, filledOf, mechanicEvents, linkedEvents, useAsEvents, usesIn, useWords, valuesSaid, keptDef, keptVersions,
  updateFor, mechanicUses, useById, useOfMechanic, taggedAt, insertAt, type Filled,
} from './uses';
export { PARAM_KINDS, MECHANIC_ID, takeValue, valuesOf, defaultsOf, ownValues, badParams, sameValue, asNumber, type Values } from './values';
export { renameNodeInMechanics } from './rename';
export { MECHANIC_OPS } from './ops';

/** 🧩 The mechanics module's entry points (types.ts MechanicsApi). */
export const MECHANICS: MechanicsApi = { checkMechanic, mechanicMakes, findParams, mechanicFromEvents, mechanicEvents, usesIn, useWords };
