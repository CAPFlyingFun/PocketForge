// library/items.ts
// ------------------------------------------------------------
// 📚 THINGS IN MY LIBRARY: a mechanic (a custom Say it command is a mechanic with a phrase), a workflow, a vocabulary
// pack or a Forge Pack, as a LibraryItem -- its id, version, name, where it came from, its content and a hash of that
// content (the same thing kept twice is kept once). Pure: no browser, no database.
//
// THE HASH is of what a thing IS: its content with its keys in one order, where it came from and when it was saved
// left out (a mechanic's `source` and `savedAt`: the same mechanic from a pack and from a project is one mechanic).
//
// THE CHECKS (checkItem) are what a thing needs to be kept: an id (never control characters: it's part of a key), a
// name, a version (a whole number from 1); a mechanic its params (a list, each with a key) and what it makes; a
// workflow its steps and what it makes; a vocabulary pack its entries, and every check words/index.ts checkPack makes;
// a Forge Pack lists for its parts. What's wrong is said in words.
// ------------------------------------------------------------
import type { ForgePack, LibraryItem, LibraryKind } from './types';
import type { MechanicDef } from '../mechanics/types';
import type { WorkflowDef } from '../workflows/types';
import type { VocabPack } from '../words/types';
import { fingerprint } from '../home/library';
import { checkPack } from '../words/index';

export type LibraryData = LibraryItem['data'];

export const LIBRARY_KINDS: LibraryKind[] = ['mechanic', 'workflow', 'words', 'pack'];
export const KIND_ICON: Record<LibraryKind, string> = { mechanic: '🧩', workflow: '🧭', words: '📘', pack: '📦' };
/** A custom Say it command's icon (a mechanic with a phrase). */
export const COMMAND_ICON = '💬';
export const KIND_WORDS: Record<LibraryKind, string> = { mechanic: 'mechanic', workflow: 'workflow', words: 'vocabulary pack', pack: 'Forge Pack' };
const KIND_ORDER: Record<LibraryKind, number> = { mechanic: 0, workflow: 1, words: 2, pack: 3 };

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const str = (x: unknown) => (typeof x === 'string' ? x : '');
/** A {param}'s key (mechanics/fill.ts PARAM_KEY). */
const PARAM_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** An id: no control characters (it's part of the database's key), no spaces round it. */
const ID_OK = /^[^\u0000-\u001f\u007f\uffff]{1,200}$/;

// ============================================================
// 🏷️ Which kind a thing is
// ============================================================

/** What an object from a file is, by its shape (null: none of them). */
export function kindOfData(x: unknown): LibraryKind | null {
  if (!isObj(x) || typeof x.format === 'string') return null;
  if (Array.isArray(x.entries)) return 'words';
  if (Array.isArray(x.steps) && Array.isArray(x.makes)) return 'workflow';
  if (Array.isArray(x.params) && isObj(x.makes)) return 'mechanic';
  if (Array.isArray(x.mechanics) || Array.isArray(x.workflows) || Array.isArray(x.words) || typeof x.by === 'string') return 'pack';
  return null;
}

/** A mechanic that's a custom Say it command (it has phrases). */
export function isCommand(x: LibraryItem | { kind: LibraryKind; data: unknown }): boolean {
  return x.kind === 'mechanic' && isObj(x.data) && isObj((x.data as Record<string, unknown>).command);
}

/** A thing's icon when it hasn't one of its own. */
export function iconFor(kind: LibraryKind, data: unknown): string {
  return isCommand({ kind, data }) ? COMMAND_ICON : KIND_ICON[kind];
}

/** A thing in words for a report: 🧩 “Heal over time” v2. */
export function itemLabel(kind: LibraryKind, data: unknown): string {
  const d = isObj(data) ? data : {};
  const name = str(d.name).trim() || str(d.id).trim() || `a ${KIND_WORDS[kind]}`;
  const v = Number.isInteger(d.version) ? ` v${d.version as number}` : '';
  return `${iconFor(kind, data)} “${name}”${v}`;
}

// ============================================================
// 🧭 Where a thing came from
// ============================================================

export const packSource = (id: string) => `pack:${id}`;
export const projectSource = (name: string) => `project:${name}`;

/** A source as kept: 'mine', 'official', 'pack:<id>' or 'project:<name>' ('project': a game not named) -- null: none. */
export function validSource(s: unknown): string | null {
  return typeof s === 'string' && /^(?:mine|official|pack:[^\n]+|project(?::[^\n]*)?)$/.test(s) ? s : null;
}

/** A source's parts: which kind of place, and its name (a pack's id, a project's name). */
export function sourceOf(source: string): { from: 'mine' | 'official' | 'pack' | 'project'; name: string } {
  if (source.startsWith('pack:')) return { from: 'pack', name: source.slice(5) };
  if (source === 'project' || source.startsWith('project:')) return { from: 'project', name: source.slice(8) };
  return { from: source === 'official' ? 'official' : 'mine', name: '' };
}

/** What a mechanic itself says it came from (MechanicDef.source: 'mine', 'pack:<id>', 'project'). */
export const defSource = (source: string) => (source.startsWith('project:') ? 'project' : source);

// ============================================================
// #️⃣ What a thing IS: its content's hash
// ============================================================

function omit(o: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (!keys.includes(k)) out[k] = v;
  return out;
}

/** (where a mechanic came from and when it was saved aren't what it is) */
function withoutWhereFrom(kind: LibraryKind, data: unknown): unknown {
  const VOLATILE = ['savedAt', 'source'];
  if (kind === 'mechanic' && isObj(data)) return omit(data, VOLATILE);
  if (kind === 'pack' && isObj(data) && Array.isArray(data.mechanics)) {
    return { ...data, mechanics: data.mechanics.map((m) => (isObj(m) ? omit(m, VOLATILE) : m)) };
  }
  return data;
}

/** A value with every object's keys in one order (and what JSON leaves out, left out). */
function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (isObj(v)) {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) {
      const x = v[k];
      if (x === undefined || typeof x === 'function') continue;
      out[k] = canonical(x);
    }
    return out;
  }
  return v;
}

/** A thing's content as one text: the same thing gives the same text, however its keys were ordered. */
export function canonicalText(kind: LibraryKind, data: unknown): string {
  return JSON.stringify(canonical(withoutWhereFrom(kind, data))) ?? '';
}

/** A hash of a thing's content (its text's length and its 64-bit fingerprint, as home/library.ts keys bytes). */
export function contentHash(kind: LibraryKind, data: unknown): string {
  const t = canonicalText(kind, data);
  return `${t.length.toString(36)}.${fingerprint(t)}`;
}

// ============================================================
// ✅ What a thing needs to be kept
// ============================================================

/** What's wrong with a thing (none: it can be kept). In words, without its name (itemLabel says that). */
export function checkItem(kind: LibraryKind, data: unknown): string[] {
  if (!LIBRARY_KINDS.includes(kind)) return [`PocketForge doesn’t know a kind of thing called “${String(kind)}”`];
  if (!isObj(data)) return ['it’s empty'];
  const out: string[] = [];
  const d = data;
  if (typeof d.id !== 'string' || !d.id.trim()) out.push('it has no id (the short name it’s known by, which never changes)');
  else if (!ID_OK.test(d.id) || d.id !== d.id.trim()) out.push('its id has spaces round it, or characters an id can’t have');
  if (typeof d.name !== 'string' || !d.name.trim()) out.push('it has no name');
  if (!Number.isInteger(d.version) || (d.version as number) < 1) out.push('its version isn’t a whole number from 1');
  if (kind === 'mechanic') out.push(...checkMechanic(d));
  else if (kind === 'workflow') out.push(...checkWorkflow(d));
  else if (kind === 'words') out.push(...checkWords(d));
  else out.push(...checkForgePack(d));
  return out;
}

function checkMechanic(d: Record<string, unknown>): string[] {
  const out: string[] = [];
  if (!Array.isArray(d.params)) out.push('it has no params (its settings: a list, even an empty one)');
  else d.params.forEach((p, i) => {
    if (!isObj(p) || typeof p.key !== 'string' || !PARAM_KEY.test(p.key)) out.push(`its setting ${i + 1} has no key (letters, digits and _)`);
  });
  if (!isObj(d.makes)) out.push('it has no makes (what it puts on a node)');
  if (d.command !== undefined) {
    const c = d.command;
    if (!isObj(c) || !Array.isArray(c.phrases) || !c.phrases.every((ph) => typeof ph === 'string')) out.push('its command has no phrases (a list of ways to say it)');
  }
  return out;
}

function checkWorkflow(d: Record<string, unknown>): string[] {
  const out: string[] = [];
  if (!Array.isArray(d.steps)) out.push('it has no steps (its questions: a list)');
  else d.steps.forEach((s, i) => { if (!isObj(s) || typeof s.id !== 'string' || !s.id) out.push(`its step ${i + 1} has no id`); });
  if (!Array.isArray(d.makes)) out.push('it has no makes (what it builds: a list)');
  return out;
}

function checkWords(d: Record<string, unknown>): string[] {
  if (!Array.isArray(d.entries)) return ['it has no entries (its phrases: a list)'];
  // (an entry's shape first: checkPack reads them as entries)
  const bad = d.entries.findIndex((e) => !isObj(e) || typeof e.id !== 'string' || !isObj(e.target) || !Array.isArray(e.phrases)
    || !e.phrases.every((ph) => typeof ph === 'string') || (e.slots !== undefined && !isObj(e.slots))
    || (e.tests !== undefined && !(Array.isArray(e.tests) && e.tests.every((t) => isObj(t) && typeof t.say === 'string' && isObj(t.make)))));
  if (bad >= 0) return [`its entry ${bad + 1} isn’t one (an id, what it stands for, its phrases)`];
  if (d.synonyms !== undefined && !(Array.isArray(d.synonyms) && d.synonyms.every((l) => Array.isArray(l) && l.every((w) => typeof w === 'string')))) {
    return ['its synonyms aren’t lists of words'];
  }
  try { return checkPack(d as unknown as VocabPack); } catch (e) { return [`it couldn’t be checked (${(e as Error)?.message ?? e})`]; }
}

function checkForgePack(d: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const k of ['mechanics', 'workflows', 'words'] as const) {
    if (d[k] !== undefined && !Array.isArray(d[k])) out.push(`its ${k} aren’t a list`);
  }
  if (d.needs !== undefined && !(Array.isArray(d.needs) && d.needs.every((n) => isObj(n) && typeof n.id === 'string' && Number.isInteger(n.version)))) {
    out.push('what it needs isn’t a list of packs and versions');
  }
  if (d.by !== undefined && typeof d.by !== 'string') out.push('who made it isn’t a name');
  return out;
}

// ============================================================
// 📦 An item
// ============================================================

/** A thing as a library item. (It isn't checked here: checkItem.) */
export function itemOf(kind: LibraryKind, data: LibraryData, source: string, savedAt = Date.now()): LibraryItem {
  const d = data as unknown as Record<string, unknown>;
  return {
    kind,
    id: String(d.id),
    version: Number(d.version),
    name: str(d.name).trim() || String(d.id),
    icon: str(d.icon).trim() || iconFor(kind, data),
    what: str(d.what).trim(),
    source,
    savedAt,
    data,
    hash: contentHash(kind, data),
  };
}

/** An item from a mechanic (or a custom Say it command). Left out, its source is the mechanic's own (or 'mine'). */
export const mechanicItem = (def: MechanicDef, source = validSource(def.source) ?? 'mine', savedAt?: number) => itemOf('mechanic', def, source, savedAt);
export const workflowItem = (def: WorkflowDef, source = 'mine', savedAt?: number) => itemOf('workflow', def, source, savedAt);
export const wordsItem = (pack: VocabPack, source = 'mine', savedAt?: number) => itemOf('words', pack, source, savedAt);
/** An item from a Forge Pack (its parts are items of their own: packParts). */
export const packItem = (pack: ForgePack, source = packSource(pack.id), savedAt?: number) => itemOf('pack', pack, source, savedAt);

/** A Forge Pack's parts, each as the kind of thing it is (objects only). */
export function packParts(pack: ForgePack): { kind: LibraryKind; data: LibraryData }[] {
  const out: { kind: LibraryKind; data: LibraryData }[] = [];
  for (const m of Array.isArray(pack.mechanics) ? pack.mechanics : []) if (isObj(m)) out.push({ kind: 'mechanic', data: m });
  for (const w of Array.isArray(pack.workflows) ? pack.workflows : []) if (isObj(w)) out.push({ kind: 'workflow', data: w });
  for (const v of Array.isArray(pack.words) ? pack.words : []) if (isObj(v)) out.push({ kind: 'words', data: v });
  return out;
}

// ============================================================
// 🔢 In order, and grouped by thing
// ============================================================

/** One thing's key (its kind and id: every version of it). */
export const thingKey = (x: { kind: LibraryKind; id: string }) => `${x.kind}\u0000${x.id}`;

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** Things in the library's order: by name (each thing's newest version's name), each thing's versions newest first. */
export function sortItems<T extends LibraryItem>(items: T[]): T[] {
  const newest = new Map<string, T>();
  for (const it of items) { const k = thingKey(it); const n = newest.get(k); if (!n || it.version > n.version) newest.set(k, it); }
  const nameOf = (it: T) => newest.get(thingKey(it))!.name;
  return [...items].sort((a, b) => {
    if (thingKey(a) !== thingKey(b)) {
      return collator.compare(nameOf(a), nameOf(b)) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.id < b.id ? -1 : 1);
    }
    return b.version - a.version;
  });
}

/** A thing and its versions: the newest, and the older ones, newest first. */
export interface ItemGroup { newest: LibraryItem; older: LibraryItem[] }

/** Items (in the library's order) grouped by thing, in that order. */
export function groupVersions(items: LibraryItem[]): ItemGroup[] {
  const groups = new Map<string, ItemGroup>();
  for (const it of sortItems(items)) {
    const k = thingKey(it);
    const g = groups.get(k);
    if (!g) groups.set(k, { newest: it, older: [] });
    else g.older.push(it);
  }
  return [...groups.values()];
}
