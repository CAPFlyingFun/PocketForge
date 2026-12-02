// mechanics/uses.ts
// ------------------------------------------------------------
// 🧩 MECHANICS IN A GAME: the definitions a project keeps (Project.mechanics, one copy per id and version), what a
// mechanic makes with a use's values, the events a node's LINKED uses make as the game starts (the runtime takes
// them beside its behaviours' events), and a use in words for its node's card. Pure; never throws on a broken or
// missing definition -- a use whose definition the game doesn't keep makes nothing (the checker says so).
//
// WHERE A NODE'S MECHANIC EVENTS GO: a copied use's events are the node's own, put where ⇄ Turn into events puts a
// behaviour's -- at the front, after the events turned from behaviours and those of the uses put on before it -- in
// a group named after the mechanic, each tagged with its use (EventDef.from). A linked use's are made as the game
// starts, in the same group, and run before the node's own events, as a behaviour's do (the runtime:
// [...behaviourEvents(o), ...mechanicEvents(o, p), ...o.events]), so copied and linked run the same.
// ------------------------------------------------------------
import type { EventDef, ObjectDef, Project, VarDef } from '../types';
import type { Settings } from '../behaviours/types';
import type { OpLine } from '../ops/types';
import type { MechanicDef, MechanicMakes, MechanicUse } from './types';
import { BEHAVIOURS } from '../behaviours';
import { asText, fillParams } from './fill';
import { labelOf, paramsOf, valueWords, valuesOf, type Values } from './values';

// ------------------------------------------------------------
// The definitions a game keeps
// ------------------------------------------------------------
/** Every version of a mechanic the game keeps, oldest first. */
export function keptVersions(p: Project, id: string): MechanicDef[] {
  const all = Array.isArray(p.mechanics) ? p.mechanics : [];
  return all.filter((d) => d && d.id === id && Number.isInteger(d.version)).sort((a, b) => a.version - b.version);
}
/** A mechanic as the game keeps it: that version, or (none given) its newest (null: the game hasn't it). */
export function keptDef(p: Project, id: string, version?: number): MechanicDef | null {
  const all = keptVersions(p, id);
  if (version === undefined) return all[all.length - 1] ?? null;
  return all.find((d) => d.version === version) ?? null;
}
/** 🔔 A newer version than a use's that the game keeps (null: none) -- an update offered, never forced. */
export function updateFor(p: Project, use: MechanicUse): MechanicDef | null {
  const newest = keptDef(p, use.mechanic);
  return newest && newest.version > use.version ? newest : null;
}

// ------------------------------------------------------------
// A node's uses
// ------------------------------------------------------------
/** A node's mechanic uses (none: an empty list). */
export function mechanicUses(obj: ObjectDef): MechanicUse[] {
  return Array.isArray(obj.mechanics) ? obj.mechanics.filter((u) => u && typeof u === 'object') : [];
}
/** A node's use by its id (null: none). */
export const useById = (obj: ObjectDef, id: string) => mechanicUses(obj).find((u) => u.id === id) ?? null;
/** A node's use of a mechanic (null: none) -- a node has one use of a mechanic at the most. */
export const useOfMechanic = (obj: ObjectDef, mechanic: string) => mechanicUses(obj).find((u) => u.mechanic === mechanic) ?? null;
/** Where a node's events tagged with a (copied) use are. */
export function taggedAt(obj: ObjectDef, useId: string): number[] {
  const out: number[] = [];
  obj.events.forEach((e, i) => { if (e.from?.use === useId) out.push(i); });
  return out;
}

// ------------------------------------------------------------
// What it makes
// ------------------------------------------------------------
/** What a mechanic makes, filled, with every list there. */
export interface Filled {
  events: EventDef[];
  behaviours: { id: string; settings: Settings }[];
  vars: VarDef[];
  globals: VarDef[];
}

/**
 * What a mechanic makes with these values (its defaults under them), filled (fill.ts) -- new objects each time. An
 * event's setting is words (a number put in one is written as its text); an event a definition carried a use's tag
 * on is left untagged (whoever puts it on a node tags it).
 */
export function mechanicMakes(def: MechanicDef, params: Record<string, string | number | boolean> = {}): MechanicMakes {
  const values = valuesOf(def, params);
  const made = fillParams((def?.makes && typeof def.makes === 'object' ? def.makes : {}) as MechanicMakes, values);
  if (Array.isArray(made.events)) {
    made.events = made.events.filter((e) => e && typeof e === 'object');
    for (const e of made.events) {
      if (e.param !== undefined && typeof e.param !== 'string') e.param = asText(e.param);
      if (!Array.isArray(e.actions)) e.actions = [];
      delete e.from;
    }
  }
  return made;
}
/** What it makes with a use's whole set of values, every list there (a list that isn't one: empty). */
export function filledOf(def: MechanicDef, values: Values): Filled {
  const m = mechanicMakes(def, values);
  const list = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]).filter((v) => v && typeof v === 'object') : []);
  return { events: list<EventDef>(m.events), behaviours: list(m.behaviours), vars: list<VarDef>(m.vars), globals: list<VarDef>(m.globals) };
}
/** What a use of the game's makes now (null: the game doesn't keep its definition). */
export function useFilled(p: Project, use: MechanicUse): Filled | null {
  const def = keptDef(p, use.mechanic, use.version);
  return def ? filledOf(def, valuesOf(def, use.params)) : null;
}

// ------------------------------------------------------------
// Where its events go
// ------------------------------------------------------------
/** The group names events turned from behaviours have ("Draggable", "Draggable 2"…). */
function behaviourGroup(group: string | undefined): boolean {
  if (!group) return false;
  return BEHAVIOURS.some((b) => group === b.name || (group.startsWith(`${b.name} `) && /^\d+$/.test(group.slice(b.name.length + 1))));
}
/** Where a mechanic's events go in a node's own list: after the leading events turned from behaviours and those of
 *  the uses put on before it (as ⇄ Turn into events puts a behaviour's). */
export function insertAt(obj: ObjectDef): number {
  let at = 0;
  while (at < obj.events.length && (obj.events[at].from || behaviourGroup(obj.events[at].group))) at++;
  return at;
}
/** A group name the node isn't using yet ("Heal over time", else "Heal over time 2"…). */
export function freeGroup(obj: ObjectDef, name: string): string {
  const used = new Set(obj.events.map((e) => e.group));
  if (!used.has(name)) return name;
  let n = 2;
  while (used.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

// ------------------------------------------------------------
// 🎮 For the game: a node's linked uses
// ------------------------------------------------------------
/** The events a linked use makes, as the game runs them: in the mechanic's group, tagged with the use. */
export function linkedEvents(use: MechanicUse, def: MechanicDef): EventDef[] {
  return filledOf(def, valuesOf(def, use.params)).events.map((e) => ({ ...e, group: def.name, from: { use: use.id, mechanic: def.id } }));
}
/**
 * ⚡ FOR THE GAME (runtime.ts compile(), beside behaviourEvents): the events of every LINKED use on a node that isn't
 * switched off, in the order they were put on -- each made from the definition the game keeps at the version the use
 * was put on with, its values over the defaults. A definition the game doesn't keep makes none (never an error
 * here: the checker says so); a second use of the same mechanic on a node makes none either.
 */
export function mechanicEvents(obj: ObjectDef, p: Project): EventDef[] {
  const out: EventDef[] = [];
  const seen = new Set<string>();
  for (const use of mechanicUses(obj)) {
    if (!use.linked || use.off || seen.has(use.mechanic)) continue;
    seen.add(use.mechanic);
    try {
      const def = keptDef(p, use.mechanic, use.version);
      if (def) out.push(...linkedEvents(use, def));
    } catch (err) {
      console.warn(`🧩 ${use.mechanic} on ${obj.name}: its events couldn't be made`, err);
    }
  }
  return out;
}

/**
 * ⇄ The events a use comes to as the node's own, without changing anything: a LINKED use's made from the definition
 * the game keeps -- untagged, in a group named after it that the node isn't using, switched off if the use is (what
 * taking it off with `keep` puts in the node, as ⇄ Turn into events does); a COPIED use's are its tagged events.
 */
export function useAsEvents(obj: ObjectDef, use: MechanicUse, p: Project): EventDef[] {
  if (!use.linked) return taggedAt(obj, use.id).map((i) => obj.events[i]);
  const def = keptDef(p, use.mechanic, use.version);
  if (!def) return [];
  const group = freeGroup(obj, def.name);
  return filledOf(def, valuesOf(def, use.params)).events.map((e) => ({ ...e, group, ...(use.off ? { off: true } : {}) }));
}

// ------------------------------------------------------------
// In words
// ------------------------------------------------------------
/** Where a project uses a mechanic (or every mechanic): the node, the use, the definition the game keeps for it. */
export function usesIn(p: Project, mechanicId?: string): { node: ObjectDef; use: MechanicUse; def: MechanicDef | null }[] {
  const out: { node: ObjectDef; use: MechanicUse; def: MechanicDef | null }[] = [];
  for (const node of p.objects) for (const use of mechanicUses(node)) {
    if (mechanicId !== undefined && use.mechanic !== mechanicId) continue;
    out.push({ node, use, def: keptDef(p, use.mechanic, use.version) });
  }
  return out;
}

/** A mechanic's values in words: its summary filled ("5 every 2 s"), or each value ("Amount 5 · Seconds 2"). */
export function valuesSaid(def: MechanicDef, values: Values): string {
  if (typeof def.summary === 'string' && def.summary.trim()) {
    const shown: Record<string, string> = {};
    for (const q of paramsOf(def)) shown[q.key] = valueWords(q, values[q.key]);
    return fillParams(def.summary, shown);
  }
  const params = paramsOf(def);
  const said = params.slice(0, 4).map((q) => `${labelOf(q)} ${valueWords(q, values[q.key])}`);
  if (params.length > 4) said.push('…');
  return said.join(' · ');
}

/** A use in words, for its node's card: "🧩 Heal over time · 5 every 2 s (linked, v2)". */
export function useWords(use: MechanicUse, def: MechanicDef | null): OpLine {
  const how = `(${use.linked ? 'linked' : 'copied'}, v${use.version})`;
  const off = use.off ? '⏸ ' : '';
  if (!def) return { icon: '🧩', text: `${off}${use.mechanic} · this game doesn’t keep it any more ${how}`, size: 'small' };
  const values = valuesSaid(def, valuesOf(def, use.params));
  const icon = def.icon && def.icon !== '🧩' ? `${def.icon} ` : '';
  return { icon: '🧩', text: `${off}${icon}${def.name}${values ? ` · ${values}` : ''} ${how}`, size: 'small' };
}
