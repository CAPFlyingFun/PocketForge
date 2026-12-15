// say/build.ts
// ------------------------------------------------------------
// 💬 WHAT A MATCHED PHRASE MAKES, in its place in the sentence: a block (its boxes filled), an event, an If section, an
// editor change. The words/types.ts rules: the target's own fixed values first, the slots' values over them; a box not
// said keeps the block's default (an 'object' box left blank stays blank); a slot's map turns its value first
// ('negate': "lose 3 hp" is add -3; 'percent': 20% is 0.2).
// A value goes in as its box takes it: a node's name in an 'object' box, code in an 'expr' box ("Player.hp",
// "nearest('Rock')", "global.gold"), a variable's NAME in a variable block's name box -- and whose it is in its 'of'
// box ("add 25 to Player.hp" is Add 25 to hp of Player); "the rock" said where the thing touched is meant, while
// touching a Rock, is `other`.
// When something can't be told -- which of two nodes, which node at all, when -- it's a HOLE: the parser asks.
// ------------------------------------------------------------
import type { Action } from '../types';
import type { EventRef, NodeRef, Op } from '../ops/types';
import type { Slot } from '../words/types';
import type { PNode } from '../words/grammar';
import type { MechanicParamKind } from '../mechanics/types';
import type { Here } from './types';
import { BLOCK_MAP, EVENT_MAP, IF_OPENERS, defaultArgs, eventTitle, type ParamDef } from '../blocks';
import { BEHAVIOUR_MAP } from '../behaviours';
import { fillParams } from '../mechanics/fill';
import type { CEntry } from './compile';
import type { Hit } from './match';
import type { Read, RV, Ref, VarRef } from './roles';
import type { NodeInfo, SayWorld } from './world';
import { CMP_WORDS, guardToIf, ifCode, weatherTest, type CondLeft, type CondSpec } from './conditions';
import { relativeOps, type RelSpec } from './relative';

// ============================================================
// Questions, and readings that don't hold
// ============================================================
/** Something that can't be told from the sentence: the question, and its choices' labels (the parser asks). */
export class Hole {
  constructor(public key: string, public question: string, public labels: string[]) {}
}
/** A reading that doesn't hold together (the rock is said to be the thing touched, but it's touching a Coin…). */
export class Bad {
  constructor(public why: string) {}
}

/** What a reading is worked out with: the game, where it's said, the choices made for its holes so far. */
export interface Env {
  world: SayWorld;
  here: Here;
  text: string;
  /** A hole's key → the choice made. */
  assign: Map<string, number>;
  /** The holes this reading went through, and what was chosen (an ask's options say them). */
  holes: { key: string; question: string; label: string; i: number }[];
}

/** A choice among several: the one chosen for this hole, or a question (a Hole) when none is yet. */
export function choose<T>(env: Env, key: string, question: string, choices: T[], label: (c: T) => string): T {
  if (!choices.length) throw new Bad('there’s nothing to choose from');
  const i = env.assign.get(key);
  if (choices.length === 1) return choices[0];
  if (i === undefined) throw new Hole(key, question, choices.map(label));
  const at = Math.min(i, choices.length - 1);
  const c = choices[at];
  env.holes.push({ key, question, label: label(c), i: at });
  return c;
}

/** Where a part of a sentence is worked out: the node it's about, and the thing touched (or found) when there is one. */
export interface Clause {
  env: Env;
  /** The node the blocks are for (or the change is about). */
  node: NodeInfo;
  /** The thing touched (a collision's node), or found (If the nearest Rock is within…): `node` null when any node. */
  other: { node: NodeInfo | null } | null;
}

// ============================================================
// Who
// ============================================================
/** A node said as several ("ship": Red Ship, Blue Ship) made one: the choice made, or the question. */
export function oneNode(ref: Ref, env: Env, at: number): Ref {
  if (ref.t !== 'nodes') return ref;
  const node = choose(env, `which@${at}`, `Which ${ref.word}?`, ref.nodes, (n) => n.name);
  return { t: 'node', node };
}
/** The node a who means (me, it: the clause's own; a node, a copy's, a finder's). */
export function nodeOfRef(ref: Ref, cl: Clause): NodeInfo | null {
  switch (ref.t) {
    case 'self': case 'it': return cl.node;
    case 'node': case 'copy': case 'find': return ref.node;
    case 'other': return cl.other?.node ?? null;
    default: return null;
  }
}
const quoteName = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
/** A who as code (an 'of' box, an expression): '' (me), other, global, player, Ship, Ship1, nearest('Rock'). */
export function refCode(ref: Ref, cl: Clause): string | null {
  switch (ref.t) {
    case 'self': case 'it': return '';
    case 'other': return 'other';
    case 'global': return 'global';
    case 'player': return 'player';
    case 'node':
      if (ref.node.id === cl.node.id) return '';
      if (cl.other?.node && ref.node.id === cl.other.node.id) return 'other';
      return ref.node.code;
    case 'copy': return ref.id;
    case 'find': return `${ref.fn}(${quoteName(ref.node.name)})`;
    default: return null;
  }
}
/** A node as an op names it: its id and its name. */
export const nodeRef = (n: NodeInfo): NodeRef => ({ id: n.id, name: n.name });

/** A variable as code (an expression box): hp, Player.hp, other.hp, global.gold. */
export function varCode(v: VarRef, cl: Clause): string {
  if (v.owner) {
    const c = refCode(v.owner, cl);
    return !c ? v.name : c === 'global' ? `global.${v.name}` : `${c}.${v.name}`;
  }
  // (one only the game has needs no node to tell: no question asked for it)
  if (v.info && v.info.global && (!v.info.nodes.length || !v.info.nodes.includes(cl.node.id))) return `global.${v.name}`;
  return v.name;
}
/** Whose a variable is, for an 'of' box (undefined: the node's own). */
function ownerCode(v: VarRef, cl: Clause): string | undefined {
  if (v.owner) { const c = refCode(v.owner, cl); return c ?? undefined; }
  if (v.info && v.info.global && (!v.info.nodes.length || !v.info.nodes.includes(cl.node.id))) return 'global';
  return undefined;
}

// ============================================================
// A value into a box
// ============================================================
/** Where a value goes: a block's box, a behaviour's setting, an event's setting, an op's field, a command's parameter. */
export type Box =
  | { at: 'param'; def: ParamDef }
  | { at: 'setting'; kind: string; options?: [string, string][]; min?: number; max?: number }
  | { at: 'event'; kind: string }
  | { at: 'field' }
  | { at: 'cmd'; kind: MechanicParamKind; options?: [string, string][] };
type BoxVal = string | number | boolean;

const kindOfBox = (b: Box): string => (b.at === 'param' ? b.def.kind : b.at === 'setting' || b.at === 'event' || b.at === 'cmd' ? b.kind : 'field');
const NUMERIC = new Set(['expr', 'code', 'number']);
/** Text boxes that hold a name (a speaker's, a variable's, a list's…): an article said before it isn't part of it. */
const NAMES = new Set(['speaker', 'name', 'into', 'list', 'state', 'item', 'var', 'recipe', 'currency', 'tag', 'point', 'action', 'anim', 'stat', 'from']);
const DEGREES: Record<string, number> = { right: 0, up: 90, left: 180, down: 270, any: 0 };

/** A choice's option for what was said (its value, or its words). */
function matchChoice(value: string, options: [string, string][] | undefined): string | null {
  if (!options) return null;
  const v = value.toLowerCase().trim();
  for (const [val] of options) if (val.toLowerCase() === v) return val;
  for (const [val, label] of options) { const l = label.toLowerCase(); if (l === v || l.split(' (')[0].trim() === v) return val; }
  if (v.length >= 3) for (const [val, label] of options) if (label.toLowerCase().includes(v)) return val;
  return null;
}
const optionsOf = (b: Box) => (b.at === 'param' ? b.def.options : b.at === 'setting' || b.at === 'cmd' ? b.options : undefined);

/** A slot's map ('negate', 'percent') on a value. */
function mapped(v: RV, map: Slot['map']): RV {
  if (map === 'negate') {
    if (v.r === 'num') return { r: 'num', n: -v.n };
    if (v.r === 'code') return { r: 'code', code: `-(${v.code})` };
  }
  if (map === 'percent') {
    if (v.r === 'num') return { r: 'num', n: Math.round((v.n / 100) * 1e6) / 1e6 };
    if (v.r === 'code') return { r: 'code', code: `(${v.code}) / 100` };
  }
  return v;
}

/**
 * A read value as its box takes it, and (a variable's) whose it is: `owner` when the sentence said whose ("Player.hp"),
 * `global` when it's 🌐 the game's by its name alone. null: it can't go in that box.
 */
export function boxValue(read: Read, slot: Slot, box: Box, cl: Clause, at: number): { v: BoxVal | NodeRef; owner?: string; global?: boolean } | null {
  const v = mapped(read.v, slot.map);
  const kind = kindOfBox(box);
  const field = box.at === 'field';
  const ev = box.at === 'event';
  const str = (s: string): BoxVal | null => {
    if (kind === 'choice') return matchChoice(s, optionsOf(box));
    if (kind === 'bool') return /^(yes|on|true|1)$/i.test(s.trim());
    if (kind === 'number') { const n = Number(s); return Number.isFinite(n) && s.trim() !== '' ? n : null; }
    return s;
  };
  switch (v.r) {
    case 'num':
      if (ev) return { v: String(v.n) };
      if (NUMERIC.has(kind) || field) return { v: v.n };
      if (kind === 'bool') return { v: v.n !== 0 };
      if (kind === 'choice') { const c = matchChoice(String(v.n), optionsOf(box)); return c === null ? null : { v: c }; }
      return { v: String(v.n) };
    case 'code':
      if (kind === 'number') { const n = Number(v.code); return Number.isFinite(n) ? { v: n } : null; }
      if (kind === 'object' || kind === 'choice' || kind === 'node') return null;
      return { v: v.code };
    case 'range':
      if (ev || field || kind === 'text') return { v: `${v.a}-${v.b}` };
      if (kind === 'expr' || kind === 'code') return { v: `random(${v.a}, ${v.b})` };
      return null;
    case 'var': {
      if (kind === 'expr' || kind === 'code') return { v: varCode(v.v, cl) };
      if (kind === 'object' || kind === 'node' || kind === 'choice') return null;
      if (v.v.owner) { const c = refCode(v.v.owner, cl); return c === null ? null : { v: v.v.name, owner: c }; }
      return { v: v.v.name, ...(ownerCode(v.v, cl) === 'global' ? { global: true } : {}) };
    }
    case 'ref': {
      const ref = oneNode(v.ref, cl.env, at);
      const node = nodeOfRef(ref, cl);
      if (field) return node ? { v: nodeRef(node) } : null;
      if (kind === 'object' || kind === 'node') {
        if (ref.t === 'self' || ref.t === 'it') {
          if (box.at === 'param' && box.def.blank !== undefined) return { v: '' };
          return box.at === 'cmd' ? { v: cl.node.name } : null;
        }
        return node && ref.t !== 'other' ? { v: node.name } : null;
      }
      if (kind === 'expr' || kind === 'code') {
        const c = refCode(ref, cl);
        if (c === null) return null;
        // ('' is "me" only in a box whose blank says so -- Whose: me; elsewhere it's nothing: "toward the Ship" is Ship)
        if (c === '' && !(box.at === 'param' && box.def.blank === 'me')) return { v: ref.t === 'node' ? ref.node.code : 'self' };
        return { v: c };
      }
      if (ev) return node && ref.t !== 'self' && ref.t !== 'it' ? { v: node.name } : null;
      return node ? { v: node.name } : null;
    }
    case 'text': {
      // (a thing's name as a value in code: "buy a Sword" is "Sword"; a name -- a speaker, a variable, a list -- has no
      // "the" either: "the Captain says…"; a message keeps its words: "the end")
      const bare = v.s.replace(/^(?:a|an|the|some)\s+(?=\S)/i, '');
      if (kind === 'expr') return { v: JSON.stringify(bare) };
      const s = str(box.at === 'param' && NAMES.has(box.def.key) ? bare : v.s);
      return s === null ? null : { v: s };
    }
    case 'name': {
      if (kind === 'expr') return { v: quoteName(v.s) };
      const s = str(v.s);
      return s === null ? null : { v: s };
    }
    case 'key': case 'color': case 'emoji': {
      const s = str(v.s);
      return s === null ? null : { v: s };
    }
    case 'dir':
      if (NUMERIC.has(kind)) return { v: DEGREES[v.s] };
      if (kind === 'key') return { v: v.s[0].toUpperCase() + v.s.slice(1) };
      { const s = str(v.s); return s === null ? null : { v: s }; }
    case 'cmp': {
      if (kind === 'choice') {
        const opts = optionsOf(box) ?? [];
        const has = (o: string) => opts.some(([x]) => x === o);
        const op = has(v.op) ? v.op : v.op === '<=' && has('<') ? '<' : v.op === '>=' && has('>') ? '>' : null;
        return op ? { v: op } : null;
      }
      return { v: v.op };
    }
  }
  return null;
}

/** A slot's default, as its box takes it (its map on it too: "lose hp", amount 1, is -1). */
function defaultValue(slot: Slot): BoxVal | undefined {
  const d = slot.default;
  if (d === undefined) return undefined;
  if (typeof d === 'number' && slot.map === 'negate') return -d;
  if (typeof d === 'number' && slot.map === 'percent') return d / 100;
  return d;
}

// ============================================================
// Saying it back
// ============================================================
/** An entry said back with its values (an optional part is said when a slot in it was). */
export function sayEntry(says: PNode[] | null, shown: Record<string, string>, said: Set<string>): string {
  if (!says) return '';
  const out: string[] = [];
  const has = (seq: PNode[]): boolean => seq.some((n) => (n.t === 'slot' ? said.has(n.name) : n.t === 'opt' ? has(n.seq) : n.t === 'alt' ? n.options.some(has) : false));
  // (a node said straight after a number other than 1 is said as many: "place 4 Spiders", not "4 Spider")
  const many = (prev: string | undefined, name: string) => {
    if (!prev || !/^-?\d+(\.\d+)?$/.test(prev) || Number(prev) === 1 || !/[a-z]$/i.test(name)) return name;
    return /(s|x|z|ch|sh)$/i.test(name) ? `${name}es` : /[^aeiou]y$/i.test(name) ? `${name.slice(0, -1)}ies` : `${name}s`;
  };
  const walk = (seq: PNode[]) => {
    for (const n of seq) {
      if (n.t === 'word') out.push(n.w);
      else if (n.t === 'slot') { const s = shown[n.name]; if (s !== undefined && s !== '') out.push(n.name === 'node' ? many(out[out.length - 1], s) : s); }
      else if (n.t === 'opt') { if (has(n.seq)) walk(n.seq); }
      else walk(n.options.find(has) ?? n.options[0]);
    }
  };
  walk(says);
  return out.join(' ').replace(/ %/g, '%').replace(/ 's\b/g, '’s').replace(/\s+/g, ' ').trim();
}

/** How each slot is said back: what the sentence said (with `named`, "it" said as the node it means), or its default. */
function shownOf(entry: CEntry, hit: Hit, named?: Clause): { shown: Record<string, string>; said: Set<string> } {
  const shown: Record<string, string> = {};
  const said = new Set<string>();
  for (const [name, slot] of Object.entries(entry.slots)) {
    const f = hit.fills[name];
    if (f) {
      shown[name] = f.read.shown;
      said.add(name);
      if (named && f.read.v.r === 'ref' && (f.read.v.ref.t === 'self' || f.read.v.ref.t === 'it')) {
        try { shown[name] = named.node.name; } catch { /* (no node known: "it") */ }
      }
    } else if (slot.default !== undefined) shown[name] = String(defaultValue(slot));
  }
  return { shown, said };
}

// ============================================================
// Blocks, events, conditions, changes
// ============================================================
/** Blocks whose `name` box is a variable's name (a fixed one is the game's own by that meaning: "hp" finds "health"). */
const VAR_BLOCKS = new Set(['setVar', 'addVar', 'setVarRandom', 'setGlobal', 'addGlobal', 'clampVar', 'keepHighest', 'keepLowest', 'setVarOf', 'ifVar', 'setNoise']);
/** A fixed variable name as the game has it (its synonyms' meaning agreeing), or as it is. */
function gameVarName(name: string, env: Env, canon: (w: string) => string): string {
  const c = canon(name.toLowerCase());
  const v = env.world.vars.find((x) => x.name.toLowerCase() === name.toLowerCase()) ?? env.world.vars.find((x) => canon(x.name.toLowerCase()) === c);
  return v ? v.name : name;
}

/** 🧱 A block entry's block, its boxes filled (see the top), and how it's said. */
export function buildBlock(entry: CEntry, hit: Hit, cl: Clause, canon: (w: string) => string): { action: Action; said: string } {
  const t = entry.e.target;
  if (t.kind !== 'block') throw new Bad('not a block');
  const def = BLOCK_MAP[t.id];
  if (!def) throw new Bad(`there’s no block ${t.id}`);
  const args: Action['args'] = { ...defaultArgs(def, '') };
  for (const [k, v] of Object.entries(t.args ?? {})) {
    if (!def.params.some((q) => q.key === k)) continue;
    args[k] = k === 'name' && VAR_BLOCKS.has(t.id) && typeof v === 'string' ? gameVarName(v, cl.env, canon) : v;
  }
  let owner: string | undefined;
  let global = false;
  let ofSaid = false;
  for (const [name, slot] of Object.entries(entry.slots)) {
    const key = slot.to ?? name;
    const pd = def.params.find((q) => q.key === key);
    if (!pd) continue;
    const f = hit.fills[name];
    if (!f) { const d = defaultValue(slot); if (d !== undefined) args[key] = d; continue; }
    const got = boxValue(f.read, slot, { at: 'param', def: pd }, cl, f.from);
    if (!got) throw new Bad(`“${f.read.shown}” can’t go in ${def.label.replace(/\{\w+\}/g, '…')}’s ${pd.label}`);
    args[key] = got.v as BoxVal;
    if (key === 'of') ofSaid = true;
    if (got.owner !== undefined) owner = got.owner;
    if (got.global) global = true;
  }
  if (!ofSaid) {
    const hasOf = def.params.some((q) => q.key === 'of');
    if (owner !== undefined) {
      if (hasOf) args.of = owner;
      // (whose it is, said, where the block can't say it: not this reading -- 🌐 the game's is found by its name)
      else if (owner !== '' && owner !== 'global') throw new Bad('whose variable it is can’t be said in that block');
    } else if (global && hasOf) args.of = 'global';
  }
  const { shown, said } = shownOf(entry, hit);
  return { action: { block: t.id, args }, said: sayEntry(entry.says, shown, said) };
}

/** ⚡ An event entry's event (its setting from its slot, or its own), and how it's said. */
export function buildEvent(entry: CEntry, hit: Hit, cl: Clause): { event: EventRef; said: string } {
  const t = entry.e.target;
  if (t.kind !== 'event') throw new Bad('not an event');
  const def = EVENT_MAP[t.type];
  if (!def) throw new Bad(`there’s no event ${t.type}`);
  const event: EventRef = { type: t.type };
  if (t.param !== undefined) event.param = String(t.param);
  for (const [name, slot] of Object.entries(entry.slots)) {
    if ((slot.to ?? name) !== 'param') continue;
    const f = hit.fills[name];
    if (!f) { if (slot.default !== undefined) event.param = String(slot.default); continue; }
    const got = boxValue(f.read, slot, { at: 'event', kind: def.param?.kind ?? 'name' }, cl, f.from);
    if (!got || typeof got.v === 'object') throw new Bad(`“${f.read.shown}” can’t be ${def.label}’s setting`);
    event.param = String(got.v);
  }
  return { event, said: eventSaid(event) };
}
/** An event in words ("🎯 When this is tapped", "💥 When touching Rock"). */
export const eventSaid = (e: EventRef) => (EVENT_MAP[e.type] ? eventTitle({ type: e.type, param: e.param, actions: [] }) : e.type);

/** 🧩 A custom command's values: what was said for each parameter, as it takes it, or its default. */
function commandValues(entry: CEntry, hit: Hit, cl: Clause): Record<string, string | number | boolean> {
  const def = entry.cmd!;
  const values: Record<string, string | number | boolean> = {};
  for (const p of def.params) {
    const f = hit.fills[p.key];
    const slot = entry.slots[p.key];
    if (!f || !slot) { values[p.key] = p.default; continue; }
    const got = boxValue(f.read, slot, { at: 'cmd', kind: p.kind, options: p.options }, cl, f.from);
    if (!got) throw new Bad(`“${f.read.shown}” can’t be ${def.name}’s ${p.label}`);
    values[p.key] = typeof got.v === 'object' ? (got.v as NodeRef).name ?? '' : got.v;
  }
  return values;
}
/** 🧩 A game-logic command's blocks (its first event's, filled), and how it's said. */
export function buildCommand(entry: CEntry, hit: Hit, cl: Clause): { actions: Action[]; said: string } {
  const def = entry.cmd!;
  const ev = def.makes?.events?.[0];
  if (!ev) throw new Bad(`${def.name} has no blocks to put in`);
  const values = commandValues(entry, hit, cl);
  const actions: Action[] = [];
  for (const a of fillParams(ev.actions ?? [], values)) {
    const bd = BLOCK_MAP[a.block];
    if (!bd) throw new Bad(`${def.name} uses a block there isn’t (${a.block})`);
    const args: Action['args'] = { ...defaultArgs(bd, '') };
    for (const [k, v] of Object.entries(a.args ?? {})) if (bd.params.some((q) => q.key === k)) args[k] = v;
    actions.push({ block: a.block, args });
  }
  const shown = def.params.filter((p) => hit.fills[p.key]).map((p) => `${p.label} ${hit.fills[p.key].read.shown}`);
  return { actions, said: `${def.icon} ${def.name}${shown.length ? ` (${shown.join(', ')})` : ''}` };
}

/** The op field that names the node a change is about. */
const NODE_FIELD: Record<string, string> = {
  'node.look': 'node', 'node.flag': 'node', 'node.layer': 'node', 'node.rename': 'node', 'node.delete': 'node', 'node.copy': 'from',
  'behaviour.ensure': 'node', 'behaviour.remove': 'node', 'copy.ensure': 'node', 'copy.place': 'node', 'event.ensure': 'node',
  'event.add': 'node', 'event.delete': 'node', 'event.off': 'node', 'block.add': 'node', 'block.set': 'node', 'block.delete': 'node',
  'var.set': 'node', 'var.delete': 'node', 'mechanic.use': 'node', 'mechanic.set': 'node', 'mechanic.remove': 'node', 'mechanic.update': 'node',
};
/** Changes that may name no node (a variable then is 🌐 the game's). */
const NODE_OPTIONAL = new Set(['var.set', 'var.delete']);
function setPath(o: Record<string, unknown>, path: string, v: unknown) {
  const parts = path.split('.');
  let cur = o;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (!cur[k] || typeof cur[k] !== 'object') cur[k] = {};
    cur = cur[k] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = v;
}

/**
 * 🛠 An editor change: an op entry's change (its fields, its slots' values over them, the node it's about put in), a
 * behaviour put on, an editor command's changes, a relative change worked out. `node`: the node it's about when the
 * sentence names none (null: none is known -- a change that needs one asks).
 */
export function buildEdit(entry: CEntry | null, hit: Hit | null, rel: RelSpec | null, cl: Clause, nodeFor: () => NodeInfo): { ops: Op[]; said: string } | { nothing: string } {
  if (rel) {
    const target = rel.target ? oneNode(rel.target, cl.env, -1) : null;
    const node = (target && nodeOfRef(target, cl)) ?? nodeFor();
    return relativeOps(rel, node);
  }
  if (!entry || !hit) throw new Bad('nothing to do');
  const t = entry.e.target;
  const { shown, said } = shownOf(entry, hit, cl);
  if (t.kind === 'behaviour') {
    const def = BEHAVIOUR_MAP[t.id];
    if (!def) throw new Bad(`there’s no behaviour ${t.id}`);
    const node = nodeFor();
    const settings: Record<string, string | number | boolean> = { ...(t.settings ?? {}) };
    for (const [name, slot] of Object.entries(entry.slots)) {
      const key = slot.to ?? name;
      const sd = def.settings.find((x) => x.key === key);
      if (!sd) continue;
      const f = hit.fills[name];
      if (!f) { const d = defaultValue(slot); if (d !== undefined) settings[key] = d; continue; }
      const got = boxValue(f.read, slot, { at: 'setting', kind: sd.kind, options: sd.options, min: sd.min, max: sd.max }, cl, f.from);
      if (!got || typeof got.v === 'object') throw new Bad(`“${f.read.shown}” can’t be ${def.name}’s ${sd.label}`);
      settings[key] = got.v;
    }
    const set = Object.entries(settings).map(([k, v]) => `${def.settings.find((s) => s.key === k)?.label ?? k}: ${v}`).join(' · ');
    return { ops: [{ op: 'behaviour.ensure', node: nodeRef(node), id: t.id, settings }], said: `${node.name}: ${def.icon} ${def.name}${set ? ` (${set})` : ''}` };
  }
  if (t.kind === 'command') {
    const def = entry.cmd!;
    const values = commandValues(entry, hit, cl);
    const ops = fillParams(def.command?.ops ?? [], values) as Op[];
    if (!ops.length) throw new Bad(`${def.name} has no changes`);
    const list = def.params.filter((p) => hit.fills[p.key]).map((p) => `${p.label} ${hit.fills[p.key].read.shown}`);
    return { ops, said: `${def.icon} ${def.name}${list.length ? ` (${list.join(', ')})` : ''}` };
  }
  if (t.kind !== 'op') throw new Bad('not an editor change');
  const op: Record<string, unknown> = { ...JSON.parse(JSON.stringify(t.fields ?? {})), op: t.op };
  let varOwner: NodeInfo | null | undefined;
  for (const [name, slot] of Object.entries(entry.slots)) {
    const path = slot.to ?? name;
    const f = hit.fills[name];
    if (!f) { if (slot.default !== undefined) setPath(op, path, defaultValue(slot)); continue; }
    const got = boxValue(f.read, slot, { at: 'field' }, cl, f.from);
    if (!got) throw new Bad(`“${f.read.shown}” can’t be said there`);
    setPath(op, path, got.v);
    if (f.read.v.r === 'var') {
      const v = f.read.v.v;
      if (v.owner) varOwner = v.owner.t === 'global' ? null : nodeOfRef(oneNode(v.owner, cl.env, f.from), cl);
      // (🌐 the game's, said by its name alone, when no node has one of that name)
      else if (v.info && v.info.global && !v.info.nodes.length) varOwner = null;
    }
  }
  const field = NODE_FIELD[t.op];
  if (field && op[field] === undefined) {
    if (varOwner === null && NODE_OPTIONAL.has(t.op)) { /* 🌐 the game's */ }
    else if (varOwner) op[field] = nodeRef(varOwner);
    else op[field] = nodeRef(nodeFor());
  }
  if ((t.op === 'copy.ensure' || t.op === 'copy.place') && op.room === undefined && cl.env.here.room) op.room = { id: cl.env.here.room };
  return { ops: [op as unknown as Op], said: sayEntry(entry.says, shown, said) };
}

// ============================================================
// Conditions as If sections
// ============================================================
/** A condition put in: the If block(s) that open its section, its test as code, how it's said, what it finds. */
export interface Rendered { opens: Action[]; code: string; said: string; found: NodeInfo | null }

const nodeOf = (r: Ref, cl: Clause, at: number): NodeInfo => {
  const one = oneNode(r, cl.env, at);
  const n = one.t === 'node' || one.t === 'copy' ? one.node : null;
  if (!n) throw new Bad('a node is needed there');
  return n;
};
/** Whose a condition is about: '' (me) or code (Ship, Ship1). */
function subjectCode(s: Ref | undefined, cl: Clause, at: number): string {
  if (!s) return '';
  const one = oneNode(s, cl.env, at);
  const c = refCode(one, cl);
  if (c === null || c === 'global') throw new Bad('that can’t be near anything');
  return c;
}
function leftCode(l: CondLeft, cl: Clause): { code: string; shown: string } {
  if ('var' in l) return { code: varCode(l.var, cl), shown: l.var.owner ? varCode(l.var, cl) : l.var.name };
  if ('game' in l) return { code: `game.${l.game}`, shown: `the ${l.game}` };
  return { code: l.code, shown: l.shown };
}

/** 🔀 A condition as its If section's opening (see say/conditions.ts). `one`: one If block (an Else follows: "and" in code). */
export function renderCond(c: CondSpec, cl: Clause, at: number, one: boolean): Rendered {
  switch (c.t) {
    case 'cmp': {
      const l = leftCode(c.left, cl);
      const value = 'n' in c.right ? c.right.n : c.right.code;
      const a: Action = { block: 'ifThen', args: { what: l.code, op: c.op, value } };
      return { opens: [a], code: ifCode(a), said: `${l.shown} ${CMP_WORDS[c.op]} ${c.rightShown}`, found: null };
    }
    case 'near': case 'far': {
      const node = nodeOf(c.node, cl, at);
      const from = subjectCode(c.subject, cl, at);
      const plainFrom = !c.subject || from === '' || (c.subject.t === 'node' && from === (c.subject as { node: NodeInfo }).node.code);
      const who = from === '' ? 'it' : from;
      if (c.t === 'near' && plainFrom) {
        const fromName = from === '' ? '' : (oneNode(c.subject!, cl.env, at) as { node: NodeInfo }).node.name;
        const a: Action = { block: 'ifNearThen', args: { which: 'nearest', object: node.name, px: c.px, from: fromName } };
        return { opens: [a], code: `${from || 'self'}.distanceTo(${quoteName(node.name)}) <= ${c.px}`, said: `a ${node.name} is within ${c.px} px of ${who === 'it' ? 'it' : who}`, found: node };
      }
      const a: Action = { block: 'ifDistThen', args: { from: from || 'self', to: `nearest(${quoteName(node.name)})`, cmp: c.t === 'near' ? '<' : '>', px: c.px } };
      return { opens: [a], code: ifCode(a), said: `${who} is ${c.t === 'near' ? 'within' : 'more than'} ${c.px} px ${c.t === 'near' ? 'of' : 'from'} the nearest ${node.name}`, found: node };
    }
    case 'touch': {
      const node = nodeOf(c.node, cl, at);
      if (subjectCode(c.subject, cl, at) !== '') throw new Bad('only “it” can be asked if it’s touching something');
      const test = `place_meeting(x, y, ${quoteName(node.name)})`;
      const a: Action = { block: 'ifThen', args: { what: test, op: '==', value: c.neg ? 'false' : 'true' } };
      return { opens: [a], code: c.neg ? `!${test}` : test, said: `it’s ${c.neg ? 'not ' : ''}touching a ${node.name}`, found: null };
    }
    case 'key': {
      const made = guardToIf({ block: 'ifKey', args: { key: c.key, how: c.how } });
      if (!made) throw new Bad('that key can’t be read');
      if (c.neg) made.args.value = 'false';
      return { opens: [made], code: ifCode(made), said: `${c.key} is ${c.neg ? 'not ' : ''}${c.how}`, found: null };
    }
    case 'chance': {
      const a: Action = { block: 'ifThen', args: { what: 'random(0, 100)', op: c.neg ? '>=' : '<', value: c.pct } };
      return { opens: [a], code: ifCode(a), said: c.neg ? `the other ${100 - c.pct}% of the time` : `${c.pct}% of the time`, found: null };
    }
    case 'weather': {
      const test = weatherTest(c.kind);
      const a: Action = { block: 'ifThen', args: { what: test, op: '==', value: c.neg ? 'false' : 'true' } };
      const words = c.kind === 'night' || c.kind === 'day' ? `it’s ${c.neg ? 'not ' : ''}${c.kind === 'night' ? 'night' : 'day'}` : `the weather is ${c.neg ? 'not ' : ''}${c.kind}`;
      return { opens: [a], code: c.neg ? `!${test}` : test, said: words, found: null };
    }
    case 'count': {
      const node = nodeOf(c.node, cl, at);
      const a: Action = { block: 'ifThen', args: { what: `game.count(${quoteName(node.name)})`, op: c.op, value: c.n } };
      return { opens: [a], code: ifCode(a), said: c.op === '==' && c.n === 0 ? `there are no ${node.name}s left` : `the number of ${node.name}s ${CMP_WORDS[c.op]} ${c.n}`, found: null };
    }
    case 'block': {
      let a: Action | null = IF_OPENERS.includes(c.action.block) ? { block: c.action.block, args: { ...c.action.args } } : guardToIf(c.action);
      if (!a) throw new Bad('that condition can’t be made an If');
      if (c.neg) {
        if (a.block === 'ifThen') a.args.op = ({ '<': '>=', '<=': '>', '>': '<=', '>=': '<', '==': '!=', '!=': '==' } as Record<string, string>)[String(a.args.op)] ?? '!=';
        else if (a.block === 'ifDistThen') a.args.cmp = a.args.cmp === '>' ? '<' : '>';
        else a = { block: 'ifThen', args: { what: `!(${ifCode(a)})`, op: '==', value: 'true' } };
      }
      const found = a.block === 'ifNearThen' ? cl.env.world.nodes.find((n) => n.name === a!.args.object) ?? null : null;
      // (its own words, without the "if" the section says: "if {what} {op} {value}", "only continue if …")
      const own = c.said.replace(/^(only continue if|only if|if|when|while)\s+/i, '');
      return { opens: [a], code: ifCode(a), said: c.neg ? `not (${own})` : own, found };
    }
    case 'all': case 'any': {
      const parts = c.parts.map((p, i) => renderCond(p, cl, at * 10 + i, true));
      const said = parts.map((p) => p.said).join(c.t === 'all' ? ' and ' : ' or ');
      const found = parts.find((p) => p.found)?.found ?? null;
      if (c.t === 'all' && !one && parts.every((p) => p.opens.length === 1)) return { opens: parts.map((p) => p.opens[0]), code: parts.map((p) => `(${p.code})`).join(' && '), said, found };
      // (one If with its test in code finds nothing: only an If the nearest… makes "the thing touched")
      const code = parts.map((p) => `(${p.code})`).join(c.t === 'all' ? ' && ' : ' || ');
      return { opens: [{ block: 'ifThen', args: { what: code, op: '==', value: 'true' } }], code, said, found: null };
    }
  }
}
