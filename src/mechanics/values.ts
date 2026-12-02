// mechanics/values.ts
// ------------------------------------------------------------
// 🧩 A MECHANIC'S VALUES: what each kind of parameter takes, a use's values (its own over the definition's
// defaults), and the check a value given to a change passes. Pure.
//
//   number  a number, or a plain number written as text ("10", "1.5"): taken as the number. A definition's default
//           may be either (a box that held "10" as text gives "10" back when it's filled with its defaults).
//   bool    true / false (or "true" / "false").
//   choice  one of its options' values.
//   var     a variable's name as code reads it (letters, digits, _ and $; not a digit first).
//   key     a key's name, not blank (Space, W, Up…).
//   text, node, sound, room, table, color, emoji: words (a number given is taken as its text; blank is fine:
//           a node box left blank means "me" / "anything", as a block's does).
// A use keeps only the values that differ from the defaults (MechanicUse.params): what's left out is the default,
// so a default changed in a newer version reaches every use that never set it.
// ------------------------------------------------------------
import type { MechanicDef, MechanicParam, MechanicParamKind } from './types';
import type { ParamValue } from '../ops/types';
import { PARAM_KEY } from './fill';

export type { ParamValue } from '../ops/types';
/** A variable's name as code reads it -- ops/core.ts VAR_NAME's own rule, kept here too so that values.ts, uses.ts and
 *  rename.ts import nothing of ops/ (ops/core.ts may then call rename.ts without importing in a circle). */
export const VAR_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
/** A mechanic's values, by their keys. */
export type Values = Record<string, ParamValue>;

/** Every kind of parameter there is. */
export const PARAM_KINDS: readonly MechanicParamKind[] = ['number', 'text', 'bool', 'choice', 'node', 'var', 'sound', 'room', 'key', 'color', 'table', 'emoji'];
/** A definition's id: '<source>.<slug>' -- 'pf.heal', 'mine.k3x9a2', 'platformer-basics.jump'. */
export const MECHANIC_ID = /^[a-z0-9-]+\.[A-Za-z0-9_-]+$/;
export { PARAM_KEY };

/** A plain number written as text: "10", "-2.5", ".5", "1e3" (not "", "0x1f", "Infinity", "1-3"). */
const PLAIN_NUMBER = /^[-+]?(\d+(\.\d*)?|\.\d+)(e[-+]?\d+)?$/i;
/** A value as a number (null: it isn't one). */
export function asNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && PLAIN_NUMBER.test(v.trim())) {
    const n = Number(v.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** A parameter's name in words: its label without what's in brackets ("Volume (%)" is "Volume"), or its key. */
export const labelOf = (q: Pick<MechanicParam, 'key' | 'label'>) => String(q.label ?? '').split(' (')[0].trim() || q.key;

export type Taken = { ok: true; value: ParamValue } | { ok: false; problem: string };
/** A value given for a parameter: as it's kept (a number as a number, "true" as true), or what's wrong with it. */
export function takeValue(q: MechanicParam, v: unknown): Taken {
  const name = labelOf(q);
  switch (q.kind) {
    case 'number': {
      const n = asNumber(v);
      if (n === null) return { ok: false, problem: `${name} is a number.` };
      if (q.min !== undefined && n < q.min) return { ok: false, problem: `${name} is ${q.min} or more.` };
      if (q.max !== undefined && n > q.max) return { ok: false, problem: `${name} is ${q.max} or less.` };
      return { ok: true, value: n };
    }
    case 'bool':
      if (v === true || v === 'true') return { ok: true, value: true };
      if (v === false || v === 'false') return { ok: true, value: false };
      return { ok: false, problem: `${name} is on or off (true / false).` };
    case 'choice': {
      const s = typeof v === 'number' && Number.isFinite(v) ? String(v) : v;
      const options = (q.options ?? []).map(([value]) => value);
      if (typeof s === 'string' && options.includes(s)) return { ok: true, value: s };
      return { ok: false, problem: `${name} is one of: ${options.join(', ') || '(none)'}.` };
    }
    case 'var':
      if (typeof v === 'string' && VAR_NAME.test(v)) return { ok: true, value: v };
      return { ok: false, problem: `${name}: “${String(v)}” can’t be a variable’s name (letters, digits and _; not a digit first).` };
    case 'key':
      if (typeof v === 'string' && v.trim()) return { ok: true, value: v };
      return { ok: false, problem: `${name} is a key (Space, W, Up, Enter…).` };
    default: {
      // text, node, sound, room, table, color, emoji
      if (typeof v === 'string') return { ok: true, value: v };
      if (typeof v === 'number' && Number.isFinite(v)) return { ok: true, value: String(v) };
      return { ok: false, problem: `${name} is words.` };
    }
  }
}

/** Whether two values are the same value (a number and its plain text are: 10 and "10"). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === 'number' || typeof b === 'number') {
    const x = asNumber(a), y = asNumber(b);
    return x !== null && x === y;
  }
  return false;
}

/** A definition's defaults, by key. */
export function defaultsOf(def: MechanicDef): Values {
  const out: Values = {};
  for (const q of paramsOf(def)) out[q.key] = q.default;
  return out;
}
/** A definition's parameters (none: an empty list -- never throws on a broken one). */
export const paramsOf = (def: MechanicDef): MechanicParam[] => (Array.isArray(def?.params) ? def.params.filter((q) => q && typeof q.key === 'string') : []);

/** Every value of a use: its own (`given`, those that fit) over the definition's defaults. */
export function valuesOf(def: MechanicDef, given: Record<string, unknown> | undefined): Values {
  const out = defaultsOf(def);
  if (!given || typeof given !== 'object') return out;
  for (const q of paramsOf(def)) {
    if (!Object.prototype.hasOwnProperty.call(given, q.key) || given[q.key] === undefined) continue;
    const r = takeValue(q, given[q.key]);
    if (r.ok) out[q.key] = r.value;
  }
  return out;
}
/** The values a use keeps: those that differ from the defaults, in the definition's order. */
export function ownValues(def: MechanicDef, values: Values): Values {
  const out: Values = {};
  for (const q of paramsOf(def)) if (values[q.key] !== undefined && !sameValue(values[q.key], q.default)) out[q.key] = values[q.key];
  return out;
}

/** What's wrong with values given to a mechanic (null: fine): a name it hasn't, or a value its parameter can't take. */
export function badParams(def: MechanicDef, given: unknown): string | null {
  if (given === undefined) return null;
  if (!given || typeof given !== 'object' || Array.isArray(given)) return `${def.name}’s values are given by their names ({ amount: 10 }).`;
  const params = paramsOf(def);
  for (const [k, v] of Object.entries(given as Record<string, unknown>)) {
    if (v === undefined) continue;
    const q = params.find((x) => x.key === k);
    if (!q) return `${def.name} has no value “${k}”${params.length ? ` (it has: ${params.map((x) => x.key).join(', ')})` : ' (it has none)'}.`;
    const r = takeValue(q, v);
    if (!r.ok) return `${def.name}: ${r.problem}`;
  }
  return null;
}

/** A value in words, as a box shows it: a choice by its option's words, on / off, "(blank)". */
export function valueWords(q: MechanicParam | undefined, v: unknown): string {
  if (v === undefined || v === '') return '(blank)';
  if (q?.kind === 'bool') return v === true || v === 'true' ? 'on' : 'off';
  if (q?.kind === 'choice') {
    const opt = q.options?.find(([value]) => value === String(v));
    if (opt) return opt[1].split(' (')[0];
  }
  const s = String(v);
  return s.length > 24 ? `${s.slice(0, 22)}…` : s;
}

/** Data as text with every object's keys in order, so two things that hold the same compare the same. */
export function canon(x: unknown): string {
  return JSON.stringify(x, (_k, v: unknown) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    const o = v as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(o).sort()) if (o[k] !== undefined) out[k] = o[k];
    return out;
  }) ?? 'undefined';
}
/** A copy of plain data (what's kept in a project: JSON's own). */
export const clone = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)) as T);
