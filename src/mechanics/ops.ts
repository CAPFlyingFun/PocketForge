// mechanics/ops.ts
// ------------------------------------------------------------
// 🧩 The operations layer's changes for mechanics (ops/types.ts), each with its check, its words and how it's done,
// built from ops/core.ts as ops/index.ts's own are (ops/index.ts spreads MECHANIC_OPS into its own, so applyOps and
// checkOps do mechanics, all or nothing, with Review changes and one undo step). What each does is worked out as a
// plan first (mechanics/plan.ts): the words say the plan, and the plan is what's done.
//
//   mechanic.use     put a mechanic on a node, COPIED (the default) or LINKED. `mechanic`: its definition (kept in
//                    the game if it hasn't that version) or the id of one the game keeps (its newest). REPEAT-SAFE: a
//                    node with a use of that mechanic gets the new values on that use (as mechanic.set, at the version
//                    it's on: a newer definition given is kept in the game, and an update is offered) -- never a
//                    second use. New: 🧩 "Ship: new mechanic Heal over time (copied)…", big. New values: small.
//   mechanic.set     a use's values (those given over its own; a value equal to the default is dropped -- "reset to
//                    inherited"). Linked: just its values. Copied: its events made again with them where they are; an
//                    event the maker changed since is replaced all the same, and said so (big, so Review changes shows
//                    it). Small otherwise -- unless something is made or taken away (a variable named by a value).
//   mechanic.remove  a use taken off, its events with it -- `keep`: a copied use's events stay, untagged; a linked
//                    use's are put in the node's own (⇄ Turn into events). Unless kept, the behaviours, variables and
//                    🌐 game variables it added go too (not ones the node had before), and settings it changed are put
//                    back. Big.
//   mechanic.update  a use moved to another version the game keeps (its newest, none given): its values kept where
//                    the version still has them; copied, its events made again. Refused if the game hasn't that
//                    version. Big (the same version: as set).
// ------------------------------------------------------------
import type { ObjectDef, Project } from '../types';
import type { Defs } from '../ops/core';
import type { NodeRef, Op, OpLine } from '../ops/types';
import type { MechanicUse } from './types';
import { findNode, line, needNode } from '../ops/core';
import { BEHAVIOUR_MAP } from '../behaviours';
import { mechanicErrors } from './check';
import { doChange, doRemove, gotDef, planChange, planRemove, useChange, valuesChange, type Plan, type RemovePlan } from './plan';
import { keptDef, keptVersions, useById, useOfMechanic } from './uses';
import { badParams, labelOf, paramsOf, sameValue, valueWords } from './values';

type MechanicOps = Pick<Defs, 'mechanic.use' | 'mechanic.set' | 'mechanic.remove' | 'mechanic.update'>;
type UseOp = Extract<Op, { op: 'mechanic.use' }>;

// ------------------------------------------------------------
// In words
// ------------------------------------------------------------
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const behaviourName = (id: string) => { const d = BEHAVIOUR_MAP[id]; return d ? `${d.icon} ${d.name}` : id; };
const shown = (v: unknown) => (Array.isArray(v) ? `[${v.join(', ')}]` : JSON.stringify(v));

/** What a plan makes, takes away and sets, in words. */
function partsOf(plan: Plan): { made: string[]; taken: string[]; set: string[] } {
  const made = [
    ...plan.behaviours.add.map((id) => `behaviour ${behaviourName(id)}`),
    ...plan.vars.add.map((v) => `variable ${v.name}`),
    ...plan.globals.add.map((v) => `🌐 ${v.name}`),
  ];
  const taken = [
    ...plan.behaviours.take.map((id) => `behaviour ${behaviourName(id)}`),
    ...plan.vars.take.map((n) => `variable ${n}`),
    ...plan.globals.take.map((n) => `🌐 ${n}`),
  ];
  const set = [
    ...[...plan.vars.reset, ...plan.globals.reset].map((v) => `${v.name} starts at ${shown(v.value)}`),
    ...plan.behaviours.restore.map((id) => `${behaviourName(id)}’s settings put back`),
  ];
  return { made, taken, set };
}
/** The values that change, in words ("Amount 10 (was 5)"). */
function changesOf(plan: Plan): string[] {
  const { ch } = plan;
  if (!ch.before) return [];
  return paramsOf(ch.def).filter((q) => q.key in ch.before! && !sameValue(ch.before![q.key], ch.after[q.key]))
    .map((q) => `${labelOf(q)} ${valueWords(q, ch.after[q.key])} (was ${valueWords(q, ch.before![q.key])})`);
}
/** The notes every change of a use's values or version may have, and whether they make it big. */
function notesOf(plan: Plan): { notes: string[]; big: boolean } {
  const { ch } = plan;
  const notes: string[] = [];
  const changed = plan.events?.changed ?? 0;
  if (changed) notes.push(`${plural(changed, 'event')} you changed ${changed === 1 ? 'is' : 'are'} made again`);
  const parts = partsOf(plan);
  if (parts.made.length) notes.push(`new ${parts.made.join(', ')}`);
  if (parts.taken.length) notes.push(`${parts.taken.join(', ')} taken away`);
  notes.push(...parts.set);
  const has = (k: string) => paramsOf(ch.def).some((q) => q.key === k);
  const notIn = ch.left.filter((k) => !has(k)), cant = ch.left.filter(has);
  if (notIn.length) notes.push(`${notIn.join(', ')}: not in v${ch.def.version} (left out)`);
  if (cant.length) notes.push(`${cant.join(', ')}: a value v${ch.def.version} can’t take (left out)`);
  if (ch.use && !ch.linked && !ch.was && plan.events?.there) notes.push('what it made before can’t be told from your changes (the version it was on isn’t kept)');
  if (ch.keep && ch.keep.version !== ch.def.version) notes.push(`v${ch.keep.version} kept in the game: an update is offered`);
  if (ch.differs !== null) notes.push(`this game’s own v${ch.differs} of it is used`);
  return { notes, big: changed > 0 || parts.made.length > 0 || parts.taken.length > 0 };
}

/** 🧩 A new use: "Ship: new mechanic Heal over time (copied): 2 events, variable hp · Amount 10". */
function newLine(plan: Plan): OpLine {
  const { ch } = plan;
  const makes = [...(plan.events?.fresh.length ? [plural(plan.events.fresh.length, 'event')] : []), ...partsOf(plan).made];
  const own = paramsOf(ch.def).filter((q) => q.key in ch.own).map((q) => `${labelOf(q)} ${valueWords(q, ch.own[q.key])}`);
  let text = `${ch.obj.name}: new mechanic ${ch.def.name} (${ch.linked ? `linked, v${ch.def.version}` : 'copied'})`;
  if (makes.length) text += `: ${makes.join(', ')}`;
  if (own.length) text += ` · ${own.join(', ')}`;
  if (ch.differs !== null) text += ` (this game’s own v${ch.differs} of it)`;
  return line('🧩', text, 'big');
}
/** 🧩 A use's values: "Ship · Heal over time: Amount 10 (was 5)". */
function setLine(plan: Plan, linkedAsked?: boolean): OpLine {
  const { ch } = plan;
  const changes = changesOf(plan);
  const { notes, big } = notesOf(plan);
  if (linkedAsked !== undefined && linkedAsked !== ch.linked) notes.push(`it’s ${ch.linked ? 'linked' : 'copied'} there already`);
  const text = `${ch.obj.name} · ${ch.def.name}: ${changes.length ? changes.join(', ') : 'as it is'}${notes.length ? ` — ${notes.join('; ')}` : ''}`;
  return line('🧩', text, big ? 'big' : 'small');
}
/** 🧩 A use moved to another version: "Ship · Heal over time: v1 → v2 — 2 events made again…". */
function updateLine(plan: Plan, from: number): OpLine {
  const { ch } = plan;
  const moved = from !== ch.def.version;
  const { notes, big } = notesOf(plan);
  if (moved && plan.events && (plan.events.fresh.length || plan.events.there)) notes.unshift(`${plural(plan.events.fresh.length, 'event')} made again`);
  const changes = changesOf(plan);
  const text = `${ch.obj.name} · ${ch.def.name}: ${moved ? `v${from} → v${ch.def.version}` : `on v${from} already`}${changes.length ? `, ${changes.join(', ')}` : ''}${notes.length ? ` — ${notes.join('; ')}` : ''}`;
  return line('🧩', text, moved || big ? 'big' : 'small');
}
/** 🧩 A use taken off: "Ship: mechanic Heal over time taken off: its 2 events with it; and variable hp". */
function removeLine(plan: RemovePlan): OpLine {
  const { obj, use, keep } = plan;
  const notes: string[] = [];
  const n = plan.events;
  if (!use.linked) {
    if (n && keep) notes.push(`its ${plural(n, 'event')} stay, as ${obj.name}’s own`);
    else if (n) notes.push(`its ${plural(n, 'event')} with it`);
  } else if (keep && n) notes.push(`its ${plural(n, 'event')} put in ${obj.name}’s own events (⇄ as Turn into events does)`);
  const taken = [
    ...plan.behaviours.take.map((id) => `behaviour ${behaviourName(id)}`),
    ...plan.vars.take.map((x) => `variable ${x}`),
    ...plan.globals.take.map((x) => `🌐 ${x}`),
  ];
  if (taken.length) notes.push(`and ${taken.join(', ')}`);
  for (const id of plan.behaviours.restore) notes.push(`${behaviourName(id)}’s settings put back`);
  return line('🧩', `${obj.name}: mechanic ${plan.def?.name ?? use.mechanic} taken off${notes.length ? `: ${notes.join('; ')}` : ''}`, 'big');
}

// ------------------------------------------------------------
// Checks
// ------------------------------------------------------------
const bool = (v: unknown, what: string) => (v === undefined || typeof v === 'boolean' ? null : `${what} is true or false.`);
type Found = { obj: ObjectDef; use: MechanicUse };
/** The node and its use a change names (or what's wrong). */
function nodeAndUse(p: Project, op: { node: NodeRef; use: string }): Found | string {
  const bad = needNode(p, op.node);
  if (bad) return bad;
  const obj = findNode(p, op.node)!;
  const use = typeof op.use === 'string' ? useById(obj, op.use) : null;
  return use ? { obj, use } : `${obj.name} has no mechanic “${String(op.use)}” on it.`;
}
/** The node and its use, once the change's check has passed. */
const found = (p: Project, op: { node: NodeRef; use: string }) => nodeAndUse(p, op) as Found;
/** A definition that's in the game but isn't right (hand-made, or from a newer PocketForge). */
function wrongDef(def: { name: string; version: number }, errors: string[]): string {
  return `${def.name} v${def.version} can’t be used: ${errors[0]}${errors.length > 1 ? ` (and ${errors.length - 1} more)` : ''}`;
}
/** The change a 'mechanic.use' comes to (check has passed). */
function useChangeOf(p: Project, op: UseOp) {
  const obj = findNode(p, op.node)!;
  return useChange(p, obj, gotDef(p, op.mechanic)!, op.params, op.linked);
}
/** The change a 'mechanic.update' comes to (check has passed): the version it's on, and the plan. */
function updateOf(p: Project, op: Extract<Op, { op: 'mechanic.update' }>) {
  const { obj, use } = found(p, op);
  const to = (op.version !== undefined ? keptDef(p, use.mechanic, op.version) : keptDef(p, use.mechanic))!;
  return { from: use.version, plan: planChange(p, valuesChange(obj, use, keptDef(p, use.mechanic, use.version), to, {})) };
}

// ------------------------------------------------------------
// The changes
// ------------------------------------------------------------
export const MECHANIC_OPS: MechanicOps = {
  'mechanic.use': {
    check: (p, op) => {
      const bad = needNode(p, op.node) ?? bool(op.linked, 'Linked');
      if (bad) return bad;
      const got = gotDef(p, op.mechanic);
      if (!got) return typeof op.mechanic === 'string'
        ? `This game doesn’t keep the mechanic “${op.mechanic}”: put it on with its definition (from My Library).`
        : 'A mechanic is put on by its definition, or by the id of one the game keeps.';
      const errors = mechanicErrors(got.def);
      if (errors.length) return got.keep ? `That mechanic can’t be used: ${errors[0]}${errors.length > 1 ? ` (and ${errors.length - 1} more)` : ''}` : wrongDef(got.def, errors);
      const obj = findNode(p, op.node)!;
      const had = useOfMechanic(obj, got.def.id);
      if (had) {
        const pinned = keptDef(p, had.mechanic, had.version) ?? (got.keep?.version === had.version ? got.keep : null);
        if (!pinned) return `${obj.name}’s ${got.def.name} is on version ${had.version}, which this game doesn’t keep any more: update it first.`;
        const wrong = pinned === got.def ? [] : mechanicErrors(pinned);
        if (wrong.length) return wrongDef(pinned, wrong);
      }
      return badParams(got.def, op.params);
    },
    words: (p, op) => {
      const ch = useChangeOf(p, op);
      const plan = planChange(p, ch);
      return ch.use ? setLine(plan, op.linked) : newLine(plan);
    },
    apply: (p, op, cx) => {
      const ch = useChangeOf(p, op);
      const use = doChange(p, planChange(p, ch), cx.newId);
      return [{ kind: 'mechanic', node: ch.obj.id, use: use.id, isNew: !ch.use }];
    },
  },

  'mechanic.set': {
    check: (p, op) => {
      const got = nodeAndUse(p, op);
      if (typeof got === 'string') return got;
      const def = keptDef(p, got.use.mechanic, got.use.version);
      if (!def) return `This game doesn’t keep ${got.use.mechanic} v${got.use.version} any more: its values can’t be set (update it to a version the game keeps).`;
      const errors = mechanicErrors(def);
      if (errors.length) return wrongDef(def, errors);
      if (op.params === undefined) return `Which values? ${def.name}’s are given by their names ({ amount: 10 }).`;
      return badParams(def, op.params);
    },
    words: (p, op) => {
      const { obj, use } = found(p, op);
      const def = keptDef(p, use.mechanic, use.version)!;
      return setLine(planChange(p, valuesChange(obj, use, def, def, op.params)));
    },
    apply: (p, op, cx) => {
      const { obj, use } = found(p, op);
      const def = keptDef(p, use.mechanic, use.version)!;
      doChange(p, planChange(p, valuesChange(obj, use, def, def, op.params)), cx.newId);
      return [{ kind: 'mechanic', node: obj.id, use: use.id, isNew: false }];
    },
  },

  'mechanic.remove': {
    check: (p, op) => {
      const got = nodeAndUse(p, op);
      if (typeof got === 'string') return got;
      const bad = bool(op.keep, 'Keep');
      if (bad) return bad;
      if (op.keep && got.use.linked && !keptDef(p, got.use.mechanic, got.use.version)) return `${got.obj.name}’s ${got.use.mechanic} can’t be turned into events: this game doesn’t keep v${got.use.version} of it any more.`;
      return null;
    },
    words: (p, op) => {
      const { obj, use } = found(p, op);
      return removeLine(planRemove(p, obj, use, !!op.keep));
    },
    apply: (p, op) => {
      const { obj, use } = found(p, op);
      doRemove(p, planRemove(p, obj, use, !!op.keep));
      return [];
    },
  },

  'mechanic.update': {
    check: (p, op) => {
      const got = nodeAndUse(p, op);
      if (typeof got === 'string') return got;
      const name = keptDef(p, got.use.mechanic)?.name ?? got.use.mechanic;
      if (op.version !== undefined && !(Number.isInteger(op.version) && op.version >= 1)) return 'A version is a whole number from 1.';
      const to = op.version !== undefined ? keptDef(p, got.use.mechanic, op.version) : keptDef(p, got.use.mechanic);
      if (!to) {
        const have = keptVersions(p, got.use.mechanic).map((d) => `v${d.version}`);
        return op.version !== undefined
          ? `This game doesn’t keep version ${op.version} of ${name}${have.length ? ` (it keeps ${have.join(', ')})` : ''}.`
          : `This game doesn’t keep ${name} any more.`;
      }
      const errors = mechanicErrors(to);
      return errors.length ? wrongDef(to, errors) : null;
    },
    words: (p, op) => { const { from, plan } = updateOf(p, op); return updateLine(plan, from); },
    apply: (p, op, cx) => {
      const { plan } = updateOf(p, op);
      const use = doChange(p, plan, cx.newId);
      return [{ kind: 'mechanic', node: plan.ch.obj.id, use: use.id, isNew: false }];
    },
  },
};
