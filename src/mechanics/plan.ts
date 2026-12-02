// mechanics/plan.ts
// ------------------------------------------------------------
// 🧩 WHAT PUTTING ON, CHANGING, UPDATING AND TAKING OFF A USE DOES -- worked out first as a PLAN (pure: it changes
// nothing), which the change's words read and which is then done exactly (mechanics/ops.ts). So what Review
// changes says is what happens.
//
// PUT ON (a new use): the definition is kept in the game if it hasn't that version (one copy per id and version);
// the use is added to the node (its id, its version, copied or linked, and only the values that differ from the
// defaults). COPIED: what it makes goes into the node's own events, in a group named after it, each tagged with the
// use, where ⇄ Turn into events puts a behaviour's (uses.ts insertAt). LINKED: none of its events (the game makes
// them: uses.ts mechanicEvents). Either way its behaviours are put on (one the node has gets the settings, as
// behaviour.ensure does), and its variables and 🌐 the game's are made where they aren't there (one that is keeps
// its value). The use remembers what it made (MechanicUse.made).
// CHANGED (new values, or another version): a copied use's events are made again IN THE SAME PLACES -- the i-th
// of its tagged events gives way to the i-th new one, in its group; more are put after the last, fewer take the
// last away; an event the maker changed since (told by setting what's there against what the use made) is
// replaced all the same, and the words say so. A variable it made that's still as it made it starts at the new
// value; what it made that the new values or version don't make any more is taken away.
// TAKEN OFF: a copied use's tagged events go (kept: left, untagged); a linked use's are put in the node's own (kept,
// as ⇄ Turn into events does) or nothing; what it made goes too unless kept -- the behaviours, variables and 🌐
// game variables it ADDED, and the settings it changed on a behaviour the node had put back (if they weren't
// changed since); a definition it kept is let go when no use is on that version any more.
// WHAT ANOTHER USE STILL NEEDS STAYS: a variable, behaviour or game variable (or a kept version) another use makes
// too is handed to that use (its `made`), not taken away -- so taking off one use never breaks another.
// ------------------------------------------------------------
import type { EventDef, ObjectDef, Project, VarDef } from '../types';
import type { BehaviourUse, Settings } from '../behaviours/types';
import type { MechanicDef, MechanicMade, MechanicUse } from './types';
import { BEHAVIOUR_MAP, addBehaviour, removeBehaviour, setSetting, usesOf as behavioursOn } from '../behaviours';
import { freeGroup, filledOf, insertAt, keptDef, mechanicUses, taggedAt, useAsEvents, useFilled, useOfMechanic, type Filled } from './uses';
import { canon, clone, defaultsOf, ownValues, paramsOf, takeValue, valuesOf, VAR_NAME, type Values } from './values';

/** A use put on, or its values or version changed: what it is now, and what it'll be. */
export interface Change {
  obj: ObjectDef;
  /** The use there (null: a new one). */
  use: MechanicUse | null;
  /** The definition it'll be at. */
  def: MechanicDef;
  /** A definition the game hasn't at that version, to keep in it. */
  keep: MechanicDef | null;
  /** The version of a definition given that differs from the game's own at that version (the game's is used); null:
   *  none given, or the same. */
  differs: number | null;
  linked: boolean;
  /** Its whole values before (null: new, or its definition isn't kept any more) and after. */
  before: Values | null;
  after: Values;
  /** After, only those that differ from the defaults (MechanicUse.params). */
  own: Values;
  /** Values that couldn't come along (a key this version hasn't, or a value its parameter can't take). */
  left: string[];
  /** What it made before (null: new, or not known) and what it makes after. */
  was: Filled | null;
  now: Filled;
}

/** Something a use made, handed to another use that needs it too. */
export interface Pass { name: string; to: MechanicUse }
type ListKind = 'vars' | 'globals';
export interface ListPlan { add: VarDef[]; reset: VarDef[]; take: string[]; pass: Pass[] }
export interface Plan {
  ch: Change;
  /** COPIED: the events it makes now, how many of its tagged events are there, and how many the maker changed. */
  events: { fresh: EventDef[]; there: number; changed: number } | null;
  behaviours: { add: string[]; set: string[]; take: string[]; pass: Pass[]; restore: string[]; forget: string[] };
  vars: ListPlan;
  globals: ListPlan;
}

// ------------------------------------------------------------
// Small parts
// ------------------------------------------------------------
type Lists = 'defs' | 'behaviours' | 'vars' | 'globals' | 'lists';
function addOnce(made: MechanicMade, key: Lists, v: string | number) {
  const list = ((made as Record<string, unknown[]>)[key] ??= []);
  if (!list.includes(v)) list.push(v);
}
function dropFrom(made: MechanicMade | undefined, key: Lists, v: string | number) {
  const list = made?.[key] as unknown[] | undefined;
  if (!list) return;
  const i = list.indexOf(v);
  if (i >= 0) list.splice(i, 1);
}
/** Something a use made, handed to another use: that use made it now (a behaviour's settings it kept to put back
 *  are let go -- the behaviour goes with it). */
function handTo(to: MechanicUse, key: 'behaviours' | ListKind | 'defs', v: string | number) {
  const made = (to.made ??= {});
  addOnce(made, key, v);
  if (key === 'behaviours' && made.settings) { delete made.settings[v as string]; if (!Object.keys(made.settings).length) delete made.settings; }
}
/** A use's record of what it made, empty parts left out (none at all: no record). */
function tidyMade(use: MechanicUse) {
  const m = use.made;
  if (!m) return;
  for (const k of ['defs', 'behaviours', 'vars', 'globals', 'lists'] as const) if (m[k] && !m[k]!.length) delete m[k];
  if (m.settings && !Object.keys(m.settings).length) delete m.settings;
  if (!Object.keys(m).length) delete use.made;
}
const listOf = (p: Project, obj: ObjectDef, kind: ListKind): VarDef[] | undefined => (kind === 'vars' ? obj.vars : p.globals);
/** A variable's starting value and its ways, for comparing. */
const varCore = (v: VarDef) => canon({ value: v.value, random: v.random, saved: v.saved });
/** An event as the maker sees it (its tag and group aside), for comparing. */
const bare = (e: EventDef) => { const { from: _f, group: _g, ...rest } = e; return canon(rest); };
/** How many of the events a use made aren't there as it made them (changed, taken away, or added to). */
function changedCount(now: EventDef[], was: EventDef[]): number {
  const a = was.map(bare), b = now.map(bare);
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  const same = dp[a.length][b.length];
  return Math.max(a.length - same, b.length - same);
}

/** Another use that needs this too (its node's, or for 🌐 the game's variables any node's), or null. */
export function heirOf(p: Project, obj: ObjectDef, use: MechanicUse, kind: 'behaviours' | ListKind, name: string): MechanicUse | null {
  const pool = kind === 'globals' ? p.objects.flatMap((o) => mechanicUses(o)) : mechanicUses(obj);
  for (const u of pool) {
    if (u === use) continue;
    const f = useFilled(p, u);
    if (f && (kind === 'behaviours' ? f.behaviours.some((b) => b.id === name) : f[kind].some((v) => v.name === name))) return u;
  }
  return null;
}
/** Whether a behaviour's settings are still as a use left them (so they can be put back as they were before). */
function settingsAsLeft(obj: ObjectDef, id: string, before: Settings, was: Filled | null): boolean {
  const bu = behavioursOn(obj).find((u) => u.id === id);
  if (!bu || !was) return false;
  const expect: BehaviourUse = { id, settings: clone(before) };
  for (const [k, v] of Object.entries(was.behaviours.find((b) => b.id === id)?.settings ?? {})) setSetting(expect, k, v);
  return canon(bu.settings ?? {}) === canon(expect.settings);
}

// ------------------------------------------------------------
// The change
// ------------------------------------------------------------
/** The definition a 'mechanic.use' means: the one given (or the newest the game keeps, by its id). */
export type Got = { def: MechanicDef; keep: MechanicDef | null; differs: boolean };
export function gotDef(p: Project, m: MechanicDef | string): Got | null {
  if (typeof m === 'string') { const def = keptDef(p, m); return def ? { def, keep: null, differs: false } : null; }
  if (!m || typeof m !== 'object') return null;
  const kept = keptDef(p, m.id, m.version);
  if (!kept) return { def: m, keep: m, differs: false };
  const plain = (d: MechanicDef) => { const { source: _s, savedAt: _t, ...rest } = d; return canon(rest); };
  return { def: kept, keep: null, differs: plain(kept) !== plain(m) };
}

/** 'mechanic.use' on a node: a new use, or (it has one of that mechanic) that use's values set. */
export function useChange(p: Project, obj: ObjectDef, got: Got, params: Record<string, unknown> | undefined, linked: boolean | undefined): Change {
  const had = useOfMechanic(obj, got.def.id);
  if (!had) {
    const after = valuesOf(got.def, params);
    return { obj, use: null, def: got.def, keep: got.keep, differs: got.differs ? got.def.version : null, linked: !!linked, before: null, after, own: ownValues(got.def, after), left: [], was: null, now: filledOf(got.def, after) };
  }
  // repeat-safe: the use there gets the values, at the version it's on (an update is offered, never forced)
  const pinned = keptDef(p, had.mechanic, had.version) ?? (got.keep?.version === had.version ? got.keep : null);
  return valuesChange(obj, had, pinned, pinned ?? got.def, params, got.keep, got.differs ? got.def.version : null);
}
/**
 * A use's values given (`given`, over its own), at a version (`to`: its own, or another): what it'll be. `from` is
 * its definition now (null: the game doesn't keep it -- then what it made before isn't known).
 */
export function valuesChange(obj: ObjectDef, use: MechanicUse, from: MechanicDef | null, to: MechanicDef, given: Record<string, unknown> | undefined, keep: MechanicDef | null = null, differs: number | null = null): Change {
  const own = use.params && typeof use.params === 'object' && !Array.isArray(use.params) ? use.params : {};
  const before = from ? valuesOf(from, own) : null;
  const merged: Values = {};
  const params = paramsOf(to);
  /** A value put in, if `to` takes it (false: it can't come along). */
  const take = (k: string, v: unknown): boolean => {
    const q = params.find((x) => x.key === k);
    const r = q ? takeValue(q, v) : null;
    if (r?.ok) merged[k] = r.value;
    return !!r?.ok;
  };
  const leftOwn = new Set<string>(), leftGiven = new Set<string>();
  for (const [k, v] of Object.entries(own)) if (v !== undefined && !take(k, v)) leftOwn.add(k);
  for (const [k, v] of Object.entries(given ?? {})) {
    if (v === undefined) continue;
    if (take(k, v)) leftOwn.delete(k); else leftGiven.add(k);
  }
  const after = { ...defaultsOf(to), ...merged };
  return {
    obj, use, def: to, keep, differs, linked: !!use.linked, before, after, own: ownValues(to, after), left: [...new Set([...leftOwn, ...leftGiven])],
    was: from && before ? filledOf(from, before) : null, now: filledOf(to, after),
  };
}

// ------------------------------------------------------------
// The plan
// ------------------------------------------------------------
function planList(p: Project, ch: Change, kind: ListKind): ListPlan {
  const list = listOf(p, ch.obj, kind) ?? [];
  const mine = ch.use?.made?.[kind] ?? [];
  const plan: ListPlan = { add: [], reset: [], take: [], pass: [] };
  const now = new Set<string>();
  for (const v of ch.now[kind]) {
    if (typeof v.name !== 'string' || !VAR_NAME.test(v.name) || now.has(v.name)) continue;
    now.add(v.name);
    const have = list.find((x) => x.name === v.name);
    if (!have) { plan.add.push(v); continue; }
    // (one it didn't make keeps its value; one it made that's still as it made it starts at the new value)
    if (!mine.includes(v.name)) continue;
    const old = ch.was?.[kind].find((x) => x.name === v.name);
    if (old && varCore(have) === varCore(old) && varCore(have) !== varCore(v)) plan.reset.push(v);
  }
  for (const name of mine) {
    if (now.has(name) || !list.some((x) => x.name === name)) continue;
    const heir = heirOf(p, ch.obj, ch.use!, kind, name);
    if (heir) plan.pass.push({ name, to: heir }); else plan.take.push(name);
  }
  return plan;
}

/** 🧩 What a change does (nothing is changed). */
export function planChange(p: Project, ch: Change): Plan {
  const { obj, use } = ch;
  const made = use?.made ?? {};
  let events: Plan['events'] = null;
  if (!ch.linked) {
    const at = use ? taggedAt(obj, use.id) : [];
    events = { fresh: ch.now.events, there: at.length, changed: use && ch.was ? changedCount(at.map((i) => obj.events[i]), ch.was.events) : 0 };
  }
  const on = behavioursOn(obj);
  const b: Plan['behaviours'] = { add: [], set: [], take: [], pass: [], restore: [], forget: [] };
  const now = new Set<string>();
  for (const x of ch.now.behaviours) {
    if (!BEHAVIOUR_MAP[x.id] || now.has(x.id)) continue;
    now.add(x.id);
    (on.some((u) => u.id === x.id) ? b.set : b.add).push(x.id);
  }
  for (const id of made.behaviours ?? []) {
    if (now.has(id) || !on.some((u) => u.id === id)) continue;
    const heir = heirOf(p, obj, use!, 'behaviours', id);
    if (heir) b.pass.push({ name: id, to: heir }); else b.take.push(id);
  }
  for (const [id, before] of Object.entries(made.settings ?? {})) {
    if (now.has(id)) continue;
    (settingsAsLeft(obj, id, before, ch.was) ? b.restore : b.forget).push(id);
  }
  return { ch, events, behaviours: b, vars: planList(p, ch, 'vars'), globals: planList(p, ch, 'globals') };
}

// ------------------------------------------------------------
// Doing it
// ------------------------------------------------------------
/** COPIED: its events made again where its tagged ones are (none there: where a mechanic's events go). */
function putEvents(obj: ObjectDef, use: MechanicUse, def: MechanicDef, fresh: EventDef[]) {
  const at = taggedAt(obj, use.id);
  const first = at.length ? obj.events[at[0]].group : freeGroup(obj, def.name);
  const made = fresh.map((e, i) => {
    const group = i < at.length ? obj.events[at[i]].group : at.length ? obj.events[at[at.length - 1]].group : first;
    const ev: EventDef = { ...clone(e) };
    if (group) ev.group = group; else delete ev.group;
    ev.from = { use: use.id, mechanic: def.id };
    return ev;
  });
  if (!at.length) { obj.events.splice(insertAt(obj), 0, ...made); return; }
  for (let i = 0; i < Math.min(at.length, made.length); i++) obj.events[at[i]] = made[i];
  if (made.length > at.length) obj.events.splice(at[at.length - 1] + 1, 0, ...made.slice(at.length));
  else for (let i = at.length - 1; i >= made.length; i--) obj.events.splice(at[i], 1);
}

/** Variables (the node's, or 🌐 the game's) made, set, taken away or handed on, as planned. */
function doList(p: Project, obj: ObjectDef, use: MechanicUse, plan: ListPlan, kind: ListKind) {
  const made = (use.made ??= {});
  for (const v of plan.add) {
    let into = listOf(p, obj, kind);
    if (!into) { into = []; if (kind === 'vars') obj.vars = into; else p.globals = into; addOnce(made, 'lists', kind); }
    into.push(clone(v));
    addOnce(made, kind, v.name);
  }
  const list = listOf(p, obj, kind) ?? [];
  for (const v of plan.reset) {
    const have = list.find((x) => x.name === v.name);
    if (!have) continue;
    have.value = clone(v.value);
    if (v.random) have.random = clone(v.random); else delete have.random;
    if (v.saved) have.saved = true; else delete have.saved;
  }
  for (const name of plan.take) { const i = list.findIndex((x) => x.name === name); if (i >= 0) list.splice(i, 1); dropFrom(made, kind, name); }
  for (const { name, to } of plan.pass) { handTo(to, kind, name); dropFrom(made, kind, name); }
  // (one the maker took away since is forgotten; a list it started that's empty now goes)
  if (made[kind]) made[kind] = made[kind]!.filter((n) => list.some((x) => x.name === n));
  if (made.lists?.includes(kind) && listOf(p, obj, kind) && !list.length) {
    if (kind === 'vars') delete obj.vars; else delete p.globals;
    dropFrom(made, 'lists', kind);
  }
}

/** ✅ Do a change as planned: the use (new or changed). `newId` gives a new use its id. */
export function doChange(p: Project, plan: Plan, newId: () => string): MechanicUse {
  const { ch } = plan;
  const { obj, def } = ch;
  if (ch.keep) (p.mechanics ??= []).push(clone(ch.keep));
  let use = ch.use;
  if (!use) {
    use = { id: newId(), mechanic: def.id, version: def.version, linked: ch.linked, params: {} };
    (obj.mechanics ??= []).push(use);
  }
  use.version = def.version;
  use.params = { ...ch.own };
  const made = (use.made ??= {});
  if (ch.keep) addOnce(made, 'defs', ch.keep.version);
  if (plan.events) putEvents(obj, use, def, plan.events.fresh);
  // behaviours: put on, or set (one the node had: its settings before are kept, to put back)
  const done = new Set<string>();
  for (const x of ch.now.behaviours) {
    if (!BEHAVIOUR_MAP[x.id] || done.has(x.id)) continue;
    done.add(x.id);
    let bu = behavioursOn(obj).find((u) => u.id === x.id);
    if (!bu) {
      bu = addBehaviour(obj, x.id)!;
      addOnce(made, 'behaviours', x.id);
      if (made.settings) delete made.settings[x.id];
    } else if (!made.behaviours?.includes(x.id) && !(made.settings && Object.prototype.hasOwnProperty.call(made.settings, x.id))) {
      (made.settings ??= {})[x.id] = clone(bu.settings ?? {});
    }
    for (const [k, v] of Object.entries(x.settings ?? {})) setSetting(bu, k, v);
  }
  for (const id of plan.behaviours.take) {
    const i = behavioursOn(obj).findIndex((u) => u.id === id);
    if (i >= 0) removeBehaviour(obj, i);
    dropFrom(made, 'behaviours', id);
  }
  for (const { name, to } of plan.behaviours.pass) { handTo(to, 'behaviours', name); dropFrom(made, 'behaviours', name); }
  for (const id of plan.behaviours.restore) {
    const bu = behavioursOn(obj).find((u) => u.id === id);
    if (bu && made.settings?.[id]) bu.settings = clone(made.settings[id]);
    if (made.settings) delete made.settings[id];
  }
  for (const id of plan.behaviours.forget) if (made.settings) delete made.settings[id];
  // (one the maker took off since, and it doesn't make now, is forgotten)
  if (made.behaviours) made.behaviours = made.behaviours.filter((id) => done.has(id) || behavioursOn(obj).some((u) => u.id === id));
  doList(p, obj, use, plan.vars, 'vars');
  doList(p, obj, use, plan.globals, 'globals');
  tidyMade(use);
  return use;
}

// ------------------------------------------------------------
// Taking a use off
// ------------------------------------------------------------
export interface RemovePlan {
  obj: ObjectDef;
  use: MechanicUse;
  def: MechanicDef | null;
  keep: boolean;
  /** How many events go (or, kept, stay / are put in). */
  events: number;
  /** LINKED, kept: the events put in the node's own (⇄ Turn into events). */
  turned: EventDef[] | null;
  behaviours: { take: string[]; pass: Pass[]; restore: string[] };
  vars: { take: string[]; pass: Pass[] };
  globals: { take: string[]; pass: Pass[] };
  /** The versions it kept that no use is on any more (let go), and those handed to a use that's on them. */
  defs: { drop: number[]; pass: { version: number; to: MechanicUse }[] };
}

/** What taking a use off does (nothing is changed). */
export function planRemove(p: Project, obj: ObjectDef, use: MechanicUse, keep: boolean): RemovePlan {
  const def = keptDef(p, use.mechanic, use.version);
  const filled = def ? filledOf(def, valuesOf(def, use.params)) : null;
  const made = use.made ?? {};
  const turned = use.linked && keep && def ? useAsEvents(obj, use, p) : null;
  const plan: RemovePlan = {
    obj, use, def, keep, turned,
    events: use.linked ? turned?.length ?? 0 : taggedAt(obj, use.id).length,
    behaviours: { take: [], pass: [], restore: [] }, vars: { take: [], pass: [] }, globals: { take: [], pass: [] },
    defs: { drop: [], pass: [] },
  };
  if (!keep) {
    for (const id of made.behaviours ?? []) {
      if (!behavioursOn(obj).some((u) => u.id === id)) continue;
      const heir = heirOf(p, obj, use, 'behaviours', id);
      if (heir) plan.behaviours.pass.push({ name: id, to: heir }); else plan.behaviours.take.push(id);
    }
    for (const [id, before] of Object.entries(made.settings ?? {})) if (settingsAsLeft(obj, id, before, filled)) plan.behaviours.restore.push(id);
    for (const kind of ['vars', 'globals'] as const) {
      const list = listOf(p, obj, kind) ?? [];
      for (const name of made[kind] ?? []) {
        if (!list.some((x) => x.name === name)) continue;
        const heir = heirOf(p, obj, use, kind, name);
        if (heir) plan[kind].pass.push({ name, to: heir }); else plan[kind].take.push(name);
      }
    }
  }
  for (const version of made.defs ?? []) {
    if (!keptDef(p, use.mechanic, version)) continue;
    const to = p.objects.flatMap((o) => mechanicUses(o)).find((u) => u !== use && u.mechanic === use.mechanic && u.version === version);
    if (to) plan.defs.pass.push({ version, to }); else plan.defs.drop.push(version);
  }
  return plan;
}

/** ✅ Take a use off as planned. */
export function doRemove(p: Project, plan: RemovePlan) {
  const { obj, use, keep } = plan;
  const made = use.made ?? {};
  // its events
  if (!use.linked) {
    for (let i = obj.events.length - 1; i >= 0; i--) {
      if (obj.events[i].from?.use !== use.id) continue;
      if (keep) delete obj.events[i].from; else obj.events.splice(i, 1);
    }
  } else if (plan.turned) obj.events.splice(insertAt(obj), 0, ...plan.turned.map((e) => clone(e)));
  // the use itself (the list goes when it's empty, so the node is as it was before)
  const at = Array.isArray(obj.mechanics) ? obj.mechanics.indexOf(use) : -1;
  if (at >= 0) obj.mechanics!.splice(at, 1);
  if (Array.isArray(obj.mechanics) && !obj.mechanics.length) delete obj.mechanics;
  // what it made (kept: the node's own now)
  if (!keep) {
    for (const id of plan.behaviours.take) { const i = behavioursOn(obj).findIndex((u) => u.id === id); if (i >= 0) removeBehaviour(obj, i); }
    for (const { name, to } of plan.behaviours.pass) handTo(to, 'behaviours', name);
    for (const id of plan.behaviours.restore) { const bu = behavioursOn(obj).find((u) => u.id === id); if (bu && made.settings?.[id]) bu.settings = clone(made.settings[id]); }
    for (const kind of ['vars', 'globals'] as const) {
      const list = listOf(p, obj, kind);
      for (const name of plan[kind].take) { const i = list?.findIndex((x) => x.name === name) ?? -1; if (list && i >= 0) list.splice(i, 1); }
      for (const { name, to } of plan[kind].pass) handTo(to, kind, name);
      // a list it started: gone once empty; else another use that made some of what's in it looks after it
      if (made.lists?.includes(kind) && list) {
        if (!list.length) { if (kind === 'vars') delete obj.vars; else delete p.globals; }
        else {
          const pool = kind === 'vars' ? mechanicUses(obj) : p.objects.flatMap((o) => mechanicUses(o));
          const heir = pool.find((u) => u !== use && u.made?.[kind]?.length);
          if (heir) addOnce((heir.made ??= {}), 'lists', kind);
        }
      }
    }
  }
  // the versions it kept
  for (const { version, to } of plan.defs.pass) handTo(to, 'defs', version);
  if (plan.defs.drop.length && p.mechanics) {
    p.mechanics = p.mechanics.filter((d) => !(d && d.id === use.mechanic && plan.defs.drop.includes(d.version)));
    if (!p.mechanics.length) delete p.mechanics;
  }
}
