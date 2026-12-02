// ai/answer.ts
// ------------------------------------------------------------
// 📬 READING AN AI'S REPLY. What comes back is TEXT, and it's only ever read as DATA -- never eval'd, never run, never
// put anywhere as code. From it:
//   • the JSON object is found: in a ``` code fence, bare, or inside other words (its braces matched, strings and all);
//     a bare list of changes is taken as its "ops";
//   • it's checked: its "ops" through the operations layer's own check (ops/ checkOps: against the game as it is,
//     each change as it would come, all or nothing), its "mechanics" through mechanics/ checkMechanic (with the
//     changes there are, OP_KINDS) -- each mechanic made the maker's own ("ai.<name>", source 'mine') and handed to the
//     mechanic.use changes that name it;
//   • anything shaped like a key or a password in its changes or mechanics REFUSES them (a key never goes into a game);
//   • a mode that changes nothing (ASK, TEACH, PLAN, REVIEW) keeps none of the changes offered, and says so;
//   • what's kept to show -- its words, its plan -- is redacted (keys.ts redact).
// REFUSED (no JSON where changes were wanted, a change the check refuses, a bad mechanic, a key's shape): the problem
// is sent back to the AI ONCE to be fixed (readWithRetry); refused again, it's given up honestly -- the problem said,
// nothing changed. Pure: no page, no editor; scripts/test-ai.mts tries each form and each refusal.
// ------------------------------------------------------------
import type { Project } from '../types';
import type { Op, OpLine } from '../ops/types';
import type { MechanicDef } from '../mechanics/types';
import { OP_KINDS, checkOps } from '../ops';
import { checkMechanic, isWarning } from '../mechanics';
import { secretText } from '../library/credentials';
import { looksLikeKey, redact } from './keys';
import { MODE_MAP, changesIn, type AiMode } from './prompt';

/** What Forge AI answered, read and checked (the shape the 🧭 Forge Assistant and Say it take). */
export interface AiAnswer {
  /** Its words for the maker (redacted). */
  say: string;
  /** Changes, checked against the game (only in BUILD and DEBUG; never applied without Review changes). */
  ops?: Op[];
  /** New mechanics it made, checked: the maker's own ("ai.<name>"), offered to keep in My Library. */
  mechanics?: MechanicDef[];
  /** Steps, in words. */
  plan?: string[];
  /** What went wrong, in plain words (nothing was changed). */
  problem?: string;
  /** Each change in words, as Review changes says them. */
  lines?: OpLine[];
  /** Who answered ("Claude", "OpenAI", "OpenAI + Claude"). */
  by?: string;
  /** How many times it was asked: 2 when its first answer was refused and it was asked to fix it. */
  tries?: number;
  /** Its changes were applied (after Review changes): set by aiAsk. */
  applied?: boolean;
}

// (captured as this module loads: a game that replaced JSON.parse can't change what's read)
const parse = JSON.parse;
const toJson = JSON.stringify;

/** Longest words kept from an answer, and most steps. GAME TUNING. */
const SAY_MOST = 6_000;
const PLAN_MOST = 40;
const STEP_MOST = 600;
/** The most text searched for JSON, and the most places tried in it. GAME TUNING (a reply is a few KB). */
const SEARCH_MOST = 300_000;
const STARTS_MOST = 400;

// ------------------------------------------------------------
// 🔎 Finding the JSON
// ------------------------------------------------------------
/** JSON found in a reply, and how: in a code fence, the whole reply, or found inside other words. */
export interface FoundJson { value: unknown; how: 'fence' | 'bare' | 'found' }

const tryParse = (s: string): unknown => { try { return parse(s); } catch { return undefined; } };
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** An answer's shape: an object with any of its fields, or a bare list of changes. */
function answerish(v: unknown): boolean {
  if (isObj(v)) return ['say', 'ops', 'mechanics', 'plan'].some((k) => k in v);
  return Array.isArray(v) && v.length > 0 && v.every((x) => isObj(x) && typeof x.op === 'string');
}
/** Where the JSON value that starts at `i` ends (its matching brace or bracket, strings skipped), or -1. */
function balancedEnd(t: string, i: number): number {
  const close: string[] = [];
  let inStr = false;
  for (let k = i; k < t.length; k++) {
    const c = t[k];
    if (inStr) { if (c === '\\') k++; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') close.push('}');
    else if (c === '[') close.push(']');
    else if (c === '}' || c === ']') { if (close.pop() !== c) return -1; if (!close.length) return k; }
  }
  return -1;
}

/** 🔎 The answer's JSON in a reply: in a ``` fence, bare, or inside other words (null: none found). Only parsed. */
export function findJson(text: string): FoundJson | null {
  const t = String(text ?? '').slice(0, SEARCH_MOST);
  const fence = /```[^\n`]*\n([\s\S]*?)```/g;
  for (let m = fence.exec(t); m; m = fence.exec(t)) {
    const v = tryParse(m[1].trim());
    if (answerish(v)) return { value: v, how: 'fence' };
  }
  const bare = tryParse(t.trim());
  if (answerish(bare)) return { value: bare, how: 'bare' };
  let tries = 0;
  for (let i = t.search(/[{[]/); i >= 0 && tries < STARTS_MOST; i = nextStart(t, i + 1), tries++) {
    const end = balancedEnd(t, i);
    if (end < 0) continue;
    const v = tryParse(t.slice(i, end + 1));
    if (answerish(v)) return { value: v, how: 'found' };
  }
  return null;
}
function nextStart(t: string, from: number): number {
  const a = t.indexOf('{', from), b = t.indexOf('[', from);
  return a < 0 ? b : b < 0 ? a : Math.min(a, b);
}

// ------------------------------------------------------------
// 🔑 A key's shape in what would go into the game
// ------------------------------------------------------------
/** A field NAMED like a credential (a game's own words -- "token", "key" -- aren't: a coin can be a token). */
const CREDENTIAL_FIELD = /^(?:api[_-]?key|apikey|x-api-key|secret|client[_-]?secret|password|passwd|authorization|bearer|access[_-]?token|refresh[_-]?token|private[_-]?key|openai[_-]?key|anthropic[_-]?key|claude[_-]?key)$/i;

/** Where in `x` something looks like a credential (a path, "ops[2].value"), or null. */
function credentialAt(x: unknown, path: string): string | null {
  if (typeof x === 'string') return looksLikeKey(x) || secretText(x) ? path : null;
  if (Array.isArray(x)) {
    for (let i = 0; i < x.length; i++) { const at = credentialAt(x[i], `${path}[${i}]`); if (at) return at; }
    return null;
  }
  if (isObj(x)) {
    for (const [k, v] of Object.entries(x)) {
      const at = `${path}.${k}`;
      if (CREDENTIAL_FIELD.test(k)) return at;
      const got = credentialAt(v, at);
      if (got) return got;
    }
  }
  return null;
}

// ------------------------------------------------------------
// 🧩 Its mechanics: made the maker's own, and checked
// ------------------------------------------------------------
/** A name as a mechanic id's tail ("Heal over time!" → heal-over-time). */
function slugOf(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}
const AI_ID = /^ai\.[A-Za-z0-9_-]+$/;

/** A mechanic as the AI sent it, made the maker's own: id "ai.<name>", source 'mine', a version, an icon. */
function ownMechanic(m: Record<string, unknown>, i: number): MechanicDef {
  const def = parse(toJson(m)) as MechanicDef & Record<string, unknown>;
  const was = typeof def.id === 'string' ? def.id : '';
  if (!AI_ID.test(was)) {
    const tail = slugOf(was.includes('.') ? was.slice(was.lastIndexOf('.') + 1) : was) || slugOf(String(def.name ?? '')) || `mechanic-${i + 1}`;
    def.id = `ai.${tail}`;
  }
  def.source = 'mine';
  delete def.savedAt;
  if (!(Number.isInteger(def.version) && def.version >= 1)) def.version = 1;
  if (typeof def.icon !== 'string' || !def.icon.trim()) def.icon = '🧩';
  if (typeof def.what !== 'string') def.what = '';
  if (!Array.isArray(def.params)) def.params = [];
  return def;
}

/** A mechanic's content, to tell two of one id and version apart. */
const contentOf = (d: MechanicDef) => toJson({ ...d, savedAt: undefined, source: undefined });

// ------------------------------------------------------------
// 📬 Reading a reply
// ------------------------------------------------------------
/** What a reply is read against. */
export interface ReadOptions {
  /** The game as it is (read only: changes are tried on a copy). */
  project: Project;
  mode: AiMode;
  /** The room a change means when it names none (the one being edited). */
  room?: string;
}

/** Why a reply's changes were refused: in words, and which change (from 0), when it was one. */
export interface Refused { problem: string; at?: number }

/** A reply read: the answer (never with refused changes in it), and why it was refused (null: it wasn't). */
export interface ReadResult { answer: AiAnswer; refused: Refused | null }

/** 📬 Read a reply as data: its JSON found, checked against the game, its words redacted. Nothing in it is run. */
export function readReply(text: string, opts: ReadOptions): ReadResult {
  const raw = String(text ?? '');
  const found = findJson(raw);
  const mode = MODE_MAP[opts.mode] ? opts.mode : 'ask';
  if (!found) {
    const said = clip(redact(raw).trim(), SAY_MOST);
    // (words alone are an answer where nothing is to change; where changes were asked for, it's refused)
    if (!changesIn(mode)) return { answer: { say: said }, refused: null };
    return { answer: { say: said }, refused: { problem: 'The answer wasn’t the JSON object asked for, so nothing was changed.' } };
  }
  const v = found.value;
  const obj: Record<string, unknown> = Array.isArray(v) ? { ops: v } : (v as Record<string, unknown>);
  const answer: AiAnswer = { say: clip(redact(typeof obj.say === 'string' ? obj.say : obj.say == null ? '' : toJson(obj.say)).trim(), SAY_MOST) };
  const plan = Array.isArray(obj.plan) ? obj.plan : typeof obj.plan === 'string' ? [obj.plan] : [];
  if (plan.length) answer.plan = plan.slice(0, PLAN_MOST).map((s) => clip(redact(typeof s === 'string' ? s : toJson(s)).trim(), STEP_MOST)).filter(Boolean);
  if (answer.plan && !answer.plan.length) delete answer.plan;

  const refuse = (problem: string, at?: number): ReadResult => ({ answer, refused: at === undefined ? { problem } : { problem, at } });

  // ---- the shape of its changes and mechanics ----
  const opsIn = obj.ops ?? [];
  const mechIn = obj.mechanics ?? [];
  if (!Array.isArray(opsIn)) return refuse('Its “ops” isn’t a list of changes, so nothing was changed.');
  if (!Array.isArray(mechIn)) return refuse('Its “mechanics” isn’t a list, so nothing was changed.');
  if (!changesIn(mode)) {
    if (opsIn.length || mechIn.length) {
      const n = opsIn.length + mechIn.length;
      answer.say = `${answer.say}${answer.say ? '\n\n' : ''}(It offered ${n} change${n === 1 ? '' : 's'} too, but ${MODE_MAP[mode].icon} ${MODE_MAP[mode].name} changes nothing: ask in 🔨 Build to make ${n === 1 ? 'it' : 'them'}.)`;
    }
    return { answer, refused: null };
  }
  const badOp = opsIn.findIndex((o) => !isObj(o) || typeof o.op !== 'string');
  if (badOp >= 0) return refuse(`Change ${badOp + 1} isn’t a change (each one is an object with its "op").`, badOp);
  const badMech = mechIn.findIndex((m) => !isObj(m));
  if (badMech >= 0) return refuse(`Mechanic ${badMech + 1} isn’t a mechanic.`);

  // ---- 🔑 nothing shaped like a key or a password goes into a game ----
  const keyAt = credentialAt(opsIn, 'ops') ?? credentialAt(mechIn, 'mechanics');
  if (keyAt) return refuse(`Its changes held something shaped like a key or a password (at ${keyAt}), so they were refused: a key never goes into a game.`);

  // ---- 🧩 its mechanics: the maker's own, checked, handed to the changes that name them ----
  const defs: MechanicDef[] = [];
  const renamed = new Map<string, string>();
  const ops = parse(toJson(opsIn)) as Op[];
  const take = (m: Record<string, unknown>): MechanicDef | string => {
    const def = ownMechanic(m, defs.length);
    const was = typeof m.id === 'string' ? m.id : '';
    if (was && was !== def.id) renamed.set(was, def.id);
    // (the game keeps another mechanic by that id and version: this one is the next version)
    const kept = (opts.project.mechanics ?? []).filter((k) => k.id === def.id);
    if (kept.some((k) => k.version === def.version && contentOf(k) !== contentOf(def))) def.version = Math.max(...kept.map((k) => k.version)) + 1;
    const errors = checkMechanic(def, { opKinds: OP_KINDS }).filter((x) => !isWarning(x));
    if (errors.length) return errors.slice(0, 3).join('; ');
    if (defs.some((d) => d.id === def.id)) return `two mechanics are called ${def.id}`;
    defs.push(def);
    return def;
  };
  for (let i = 0; i < mechIn.length; i++) {
    const got = take(mechIn[i] as Record<string, unknown>);
    if (typeof got === 'string') return refuse(`Mechanic ${i + 1}: ${redact(got)}.`);
  }
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i] as Op & { mechanic?: unknown };
    if (op.op !== 'mechanic.use') continue;
    if (isObj(op.mechanic)) {
      // (a definition written into the change itself: made the maker's own, and kept with the others)
      const got = take(op.mechanic);
      if (typeof got === 'string') return refuse(`Change ${i + 1}’s mechanic: ${redact(got)}.`, i);
      op.mechanic = parse(toJson(got));
    } else if (typeof op.mechanic === 'string') {
      const id = renamed.get(op.mechanic) ?? op.mechanic;
      const def = defs.find((d) => d.id === id);
      if (def) op.mechanic = parse(toJson(def));
    }
  }

  // ---- 🧾 its changes, checked against the game as each would come ----
  if (ops.length) {
    const tried = checkOps(opts.project, ops, { room: opts.room });
    if (!tried.ok) return refuse(redact(`Change ${tried.at + 1} (${String(ops[tried.at]?.op)}) was refused: ${tried.problem}`), tried.at);
    answer.ops = ops;
    answer.lines = tried.lines.map((l) => ({ ...l, text: redact(l.text) }));
  }
  if (defs.length) answer.mechanics = defs;
  return { answer, refused: null };
}

/** Text at most `most` letters. */
function clip(s: string, most: number): string { return s.length > most ? `${s.slice(0, most - 1)}…` : s; }

/**
 * 🔁 Read a reply; refused, send the problem back to the AI ONCE (`again`: the problem, and the reply redacted) and
 * read its fix; refused again, give up honestly -- the problem said, and no changes in the answer. `again` failing
 * (no internet, a timeout) is said too.
 */
export async function readWithRetry(first: string, opts: ReadOptions, again: (problem: string, reply: string) => Promise<string>): Promise<AiAnswer> {
  const one = readReply(first, opts);
  if (!one.refused) return { ...one.answer, tries: 1 };
  let second: string;
  try {
    second = await again(one.refused.problem, redact(first));
  } catch (err) {
    return { ...one.answer, tries: 1, problem: redact(`${one.refused.problem} It was asked to fix that, but: ${redact(err)}`) };
  }
  const two = readReply(second, opts);
  if (!two.refused) return { ...two.answer, tries: 2 };
  return { ...two.answer, tries: 2, problem: redact(`Refused, even after it was asked to fix it once: ${two.refused.problem}`) };
}
