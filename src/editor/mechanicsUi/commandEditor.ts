// editor/mechanicsUi/commandEditor.ts
// ------------------------------------------------------------
// 💬 THE CUSTOM SAY IT COMMAND EDITOR. A command is a mechanic with a phrase ("heal {target} by {amount}"): when
// Say it hears one of its phrases, it does what the mechanic does --
//   • GAME LOGIC (the default): the blocks of its FIRST event go where it's said (its {values} filled from the
//     sentence, the rest at their defaults); that event's kind is only where it's tried here;
//   • an EDITOR command: its changes (operations, ops/types.ts) are run on the game instead.
// The sheet: its phrase and more ways to say it (aliases), each read as you type with the words/types.ts grammar --
// words · {value} · [maybe words] · (this|that) -- and what's wrong said under it; its {slots} as chips, each a value
// of the mechanic (＋ make a slot a value, rename it, its kind, its default); what it does, said in words (its blocks
// read back, or its changes as Review changes says them); 🧪 TEST: a sentence, and what Say it makes of it, ✅ when it's
// this command; ON / OFF; where it's used; 💾 Save to My Library -- a new version when it changed.
//
// HONEST LIMITS: Say it reads only what its grammar says (no free English); an editor command's changes are written
// as operations (JSON) and only those are understood -- what isn't is said, never guessed.
//
// Pure parts first (the checks, the slot list, the param edits, what it does in words, a test's answer in words, the
// version a save gets), tested without a page; the sheet after.
// ------------------------------------------------------------
import './mechanicsUi.css';
import type { Project } from '../../types';
import type { Op, OpLine, OpsResult, ParamValue } from '../../ops/types';
import type { LibraryItem } from '../../library/types';
import type { UsedIn } from '../../library/used';
import type { SayAnswer, SayIntent, SayReading } from '../../say/types';
import type { MechanicDef, MechanicParam, MechanicParamKind } from '../../mechanics/types';
import type { MechanicsUiHooks } from './hooks';
import { h, mount, sheet, toast } from '../../ui';
import { blockSummary, eventTitle } from '../../blocks';
import { parsePhrase, phraseSlots } from '../../words/grammar';
import { fillParams, paramsUsed, PARAM_KEY } from '../../mechanics/fill';
import { isWarning } from '../../mechanics/check';
import { defaultsOf, labelOf, PARAM_KINDS, paramsOf, takeValue, valueWords } from '../../mechanics/values';
import { contentHash, sourceOf } from '../../library/items';
import { fieldRow, kindWords, PARAM_KIND_WORDS, valueBox } from './mechanicsCard';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ============================================================
// 🆔 A new mechanic's id (shared with saveSheet.ts)
// ============================================================
/** A free id for a mechanic of the maker's own: mine.<its name as a slug> -- or …-2, …-3 when that's taken. */
export function freeMechanicId(name: string, taken: Iterable<string>): string {
  const slug = String(name ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '') || 'mechanic';
  const used = new Set(taken);
  let id = `mine.${slug}`;
  for (let n = 2; used.has(id); n++) id = `mine.${slug}-${n}`;
  return id;
}

// ============================================================
// 💬 Its phrases
// ============================================================
/** Its command switched on? (left out: on) */
export const isOn = (def: MechanicDef) => def.command?.on !== false;
/** Its phrases (none: an empty list). */
export const phrasesOf = (def: MechanicDef): string[] => (Array.isArray(def.command?.phrases) ? def.command!.phrases.filter((x) => typeof x === 'string') : []);

/** A first phrase to start from: its name's words, then its first value as a {slot} ("heal over time {amount}"). */
export function starterPhrase(def: MechanicDef): string {
  const words = String(def?.name ?? '').toLowerCase().replace(/[[\](){}|%+\-*\/=<>!"“”.,;:?]+/g, ' ').replace(/\s+/g, ' ').trim();
  const first = paramsOf(def)[0];
  const said = `${words || 'do this'}${first ? ` {${first.key}}` : ''}`;
  return parsePhrase(said).ok ? said : first ? `use {${first.key}}` : 'do this';
}

/** A working copy as a command: its command there (a starter phrase when it has none), the rest as it is. */
export function asCommand(def: MechanicDef): MechanicDef {
  const d = clone(def);
  const phrases = phrasesOf(d);
  d.command = { ...(d.command && typeof d.command === 'object' ? d.command : {}), phrases: phrases.length ? phrases : [starterPhrase(d)] };
  return d;
}
/** The same command with these phrases. */
export function withPhrases(def: MechanicDef, phrases: string[]): MechanicDef {
  const d = clone(def);
  d.command = { ...(d.command ?? { phrases: [] }), phrases: phrases.slice() };
  return d;
}
/** A game-logic command (editor false), or an editor command running these changes. */
export function withEditor(def: MechanicDef, editor: boolean, ops?: Op[]): MechanicDef {
  const d = clone(def);
  const c = { ...(d.command ?? { phrases: [] }) };
  if (editor) { c.editor = true; if (ops) c.ops = clone(ops); else delete c.ops; }
  else { delete c.editor; delete c.ops; }
  d.command = c;
  return d;
}
/** Switched on (Say it reads it) or off (kept, not read). */
export function withOn(def: MechanicDef, on: boolean): MechanicDef {
  const d = clone(def);
  const c = { ...(d.command ?? { phrases: [] }) };
  if (on) delete c.on; else c.on = false;
  d.command = c;
  return d;
}

/** One phrase, read: what's wrong with it (null: fine), its {slots}, and those that aren't one of its values. */
export interface PhraseCheck { phrase: string; problem: string | null; slots: string[]; unknown: string[] }

/** 💬 Every phrase read as Say it reads it; and its values that are in none of them (they take their defaults). */
export function checkPhrases(def: MechanicDef): { phrases: PhraseCheck[]; unused: MechanicParam[] } {
  const keys = new Set(paramsOf(def).map((q) => q.key));
  const seen = new Map<string, number>();
  const phrases = phrasesOf(def).map((ph, i): PhraseCheck => {
    const r = parsePhrase(ph);
    if (!r.ok) {
      const prefix = `“${ph}”: `;
      const why = r.problem.startsWith(prefix) ? r.problem.slice(prefix.length) : r.problem;
      return { phrase: ph, problem: why === 'it says nothing' ? 'it’s empty: say something' : why, slots: [], unknown: [] };
    }
    const slots = phraseSlots(r.seq);
    const unknown = slots.filter((s) => !keys.has(s));
    const norm = ph.trim().toLowerCase().replace(/\s+/g, ' ');
    const twin = seen.get(norm);
    if (twin === undefined) seen.set(norm, i);
    const problem = twin !== undefined ? `the same as phrase ${twin + 1}`
      : unknown.length ? `${unknown.map((s) => `{${s}}`).join(', ')} ${unknown.length === 1 ? 'isn’t one of its values' : 'aren’t its values'}: tap ${unknown.length === 1 ? 'it' : 'each'} below to make ${unknown.length === 1 ? 'it one' : 'them values'}`
        : null;
    return { phrase: ph, problem, slots, unknown };
  });
  const inAny = new Set(phrases.flatMap((x) => x.slots));
  return { phrases, unused: paramsOf(def).filter((q) => !inAny.has(q.key)) };
}

// ============================================================
// 🔤 Its slots and values
// ============================================================
/** The {values} what it does uses: an editor command's changes, or the blocks of its first event (its event's own
 *  setting isn't: a command puts in only the blocks). */
export function valuesInWhat(def: MechanicDef): string[] {
  if (def.command?.editor) return paramsUsed(def.command.ops ?? []);
  const first = Array.isArray(def.makes?.events) ? def.makes.events[0] : undefined;
  return paramsUsed(first?.actions ?? []);
}

/** A slot as its chip shows it. */
export interface SlotView {
  key: string;
  /** The value it fills (null: none yet -- it's in a phrase only). */
  param: MechanicParam | null;
  label: string;
  kind: MechanicParamKind | null;
  /** How Say it reads it ("a number (25, half…)"). */
  reads: string;
  defaultWords: string;
  /** In one of its phrases (false: a value no phrase says -- it takes its default). */
  inPhrases: boolean;
  /** Used by what it does (false: said, but it changes nothing). */
  inWhat: boolean;
}

/** Its slots: those its phrases use, in order, then its values that no phrase says. */
export function slotList(def: MechanicDef): SlotView[] {
  const params = paramsOf(def);
  const said: string[] = [];
  for (const ph of phrasesOf(def)) { const r = parsePhrase(ph); if (r.ok) phraseSlots(r.seq, said); }
  const what = new Set(valuesInWhat(def));
  const keys = [...said, ...params.map((q) => q.key).filter((k) => !said.includes(k))];
  return keys.map((key) => {
    const q = params.find((x) => x.key === key) ?? null;
    const kind = q && (PARAM_KINDS as readonly string[]).includes(q.kind) ? q.kind : null;
    return {
      key, param: q, label: q ? labelOf(q) : key, kind,
      reads: kind ? PARAM_KIND_WORDS[kind].reads : 'nothing yet: it isn’t one of its values',
      defaultWords: q ? valueWords(q, q.default) : '',
      inPhrases: said.includes(key), inWhat: what.has(key),
    };
  });
}

/** What a new value of each kind starts at. GAME TUNING: a blank where blank means "me / none", a key and an emoji
 *  that say what they are. */
export const KIND_DEFAULT: Record<MechanicParamKind, ParamValue> = {
  number: 0, text: '', bool: false, choice: '', node: '', var: 'value', sound: '', room: '', key: 'Space', color: '#ffffff', table: '', emoji: '⭐',
};
/** The kinds a value can be made (a choice needs options, made elsewhere: offered only to one that's a choice). */
export const KINDS_OFFERED: MechanicParamKind[] = PARAM_KINDS.filter((k) => k !== 'choice');

/** A key's label at first: "amount" → "Amount", "hit_points" → "Hit points". */
export const labelFromKey = (key: string) => { const s = key.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().toLowerCase(); return s ? s[0].toUpperCase() + s.slice(1) : key; };

/** ＋ A slot made one of its values (or a new value): its key, kind, and the kind's first value. */
export function addParam(def: MechanicDef, key: string, kind: MechanicParamKind, label?: string): MechanicDef | string {
  if (!PARAM_KEY.test(key)) return `“${key}” can’t be a value’s name: letters, digits and _, not a digit first.`;
  if (paramsOf(def).some((q) => q.key === key)) return `It has a value called ${key} already.`;
  if (!KINDS_OFFERED.includes(kind)) return `A value can’t be made a “${kind}” here.`;
  const d = clone(def);
  d.params = [...(Array.isArray(d.params) ? d.params : []), { key, label: label?.trim() || labelFromKey(key), kind, default: KIND_DEFAULT[kind] }];
  return d;
}

/** Every "{from}" in a thing made "{to}" (strings all the way down; new objects). */
function rekey<T>(x: T, from: string, to: string): T {
  const re = new RegExp(`\\{${from}\\}`, 'g');
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return v.replace(re, `{${to}}`);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') { const o: Record<string, unknown> = {}; for (const [k, y] of Object.entries(v)) o[k] = walk(y); return o; }
    return v;
  };
  return walk(x) as T;
}

/** ✏️ A value's name (its {key}) changed -- in its phrases, in what it makes, in an editor command's changes and in
 *  its summary too, so it means the same. */
export function renameParam(def: MechanicDef, from: string, to: string): MechanicDef | string {
  const name = to.trim();
  if (name === from) return clone(def);
  if (!PARAM_KEY.test(name)) return `“${name}” can’t be a value’s name: letters, digits and _, not a digit first.`;
  if (!paramsOf(def).some((q) => q.key === from)) return `It has no value called ${from}.`;
  if (paramsOf(def).some((q) => q.key === name)) return `It has a value called ${name} already.`;
  if (paramsUsed([def.makes, def.command?.ops, def.summary, phrasesOf(def)]).includes(name)) return `{${name}} is used in it already (a variable of the game’s, shown in a text?): choose another name.`;
  const d = clone(def);
  d.params = d.params.map((q) => (q.key === from ? { ...q, key: name } : q));
  d.makes = rekey(d.makes, from, name);
  if (d.command) d.command = { ...d.command, phrases: rekey(d.command.phrases ?? [], from, name), ...(d.command.ops ? { ops: rekey(d.command.ops, from, name) } : {}) };
  if (typeof d.summary === 'string') d.summary = rekey(d.summary, from, name);
  return d;
}

/** A value's label. */
export function relabelParam(def: MechanicDef, key: string, label: string): MechanicDef | string {
  if (!label.trim()) return 'A value needs a label.';
  if (!paramsOf(def).some((q) => q.key === key)) return `It has no value called ${key}.`;
  const d = clone(def);
  d.params = d.params.map((q) => (q.key === key ? { ...q, label: label.trim() } : q));
  return d;
}

/** A value's kind: its default kept when the new kind takes it, else the kind's first value; a number's range and a
 *  choice's options only where they belong; its role read from its kind again. */
export function setParamKind(def: MechanicDef, key: string, kind: MechanicParamKind): MechanicDef | string {
  const q = paramsOf(def).find((x) => x.key === key);
  if (!q) return `It has no value called ${key}.`;
  if (q.kind === kind) return clone(def);
  if (!KINDS_OFFERED.includes(kind)) return `A value can’t be made a “${kind}” here.`;
  const next: MechanicParam = { key: q.key, label: q.label, kind, default: KIND_DEFAULT[kind], ...(q.hint ? { hint: q.hint } : {}) };
  const kept = takeValue(next, q.default);
  // (a number's 0 isn't a word worth keeping, nor false; a text that says something is)
  if (kept.ok && !(kind !== 'number' && (q.kind === 'number' || q.kind === 'bool'))) next.default = kept.value;
  const d = clone(def);
  d.params = d.params.map((x) => (x.key === key ? next : x));
  return d;
}

/** A value's default, as typed (what's wrong with it, when it can't be one). */
export function setParamDefault(def: MechanicDef, key: string, raw: unknown): MechanicDef | string {
  const q = paramsOf(def).find((x) => x.key === key);
  if (!q) return `It has no value called ${key}.`;
  const t = takeValue(q, raw);
  if (!t.ok) return t.problem;
  const d = clone(def);
  d.params = d.params.map((x) => (x.key === key ? { ...x, default: t.value } : x));
  return d;
}

// ============================================================
// ⚙️ What it does, in words
// ============================================================
/** Each value shown as its label in a block's words: ‹Amount›. */
const markers = (def: MechanicDef) => Object.fromEntries(paramsOf(def).map((q) => [q.key, `‹${labelOf(q)}›`]));

/** A GAME LOGIC command in words: the event it's tried in, its blocks read back, notes on what it doesn't put in, and
 *  what stops it doing anything (null: nothing). */
export interface LogicView { tried: string; blocks: string[]; notes: string[]; problem: string | null }
/** 🧱 A GAME LOGIC command in words: its first event's blocks read back with each value as its label (‹Amount›), the
 *  event it's tried in (made with its defaults), and what saying it doesn't put in (its other events, its variables). */
export function logicView(def: MechanicDef): LogicView {
  const events = Array.isArray(def.makes?.events) ? def.makes.events.filter((e) => e && typeof e === 'object') : [];
  if (!events.length) return { tried: '', blocks: [], notes: [], problem: 'It makes no events: a game-logic command puts the blocks of its first event where it’s said.' };
  const shown = fillParams(events[0], markers(def));
  const actions = Array.isArray(shown.actions) ? shown.actions : [];
  const notes: string[] = [];
  if (events.length > 1) notes.push(`It has ${plural(events.length, 'event')}: only the first one’s blocks are put where it’s said (the others are for when it’s put on a node as a mechanic).`);
  const m = def.makes;
  const extra = [...(m.behaviours?.length ? [plural(m.behaviours.length, 'behaviour')] : []), ...(m.vars?.length ? [plural(m.vars.length, 'variable')] : []), ...(m.globals?.length ? [plural(m.globals.length, '🌐 game variable')] : [])];
  if (extra.length) notes.push(`Its ${extra.join(', ')} aren’t made by the command: only its blocks are put in.`);
  // (the event it's tried in, as it's made with its values at their defaults: "Every 2 seconds")
  const made = fillParams(events[0], defaultsOf(def));
  return {
    tried: eventTitle({ type: made.type, param: made.param === undefined || made.param === null ? undefined : String(made.param), actions: [] }),
    blocks: actions.map((a) => (a && typeof a === 'object' ? blockSummary(a) : '?')),
    notes,
    problem: actions.length ? null : 'Its first event has no blocks: saying it would put nothing in.',
  };
}

/** An EDITOR command's changes read from their text (JSON: a list of operations), or what's wrong with it. */
export function parseOpsText(text: string): { ops: Op[] } | { problem: string } {
  if (!text.trim()) return { ops: [] };
  let x: unknown;
  try { x = JSON.parse(text); } catch (e) { return { problem: `Its changes aren’t JSON that can be read: ${(e as Error).message}` }; }
  if (!Array.isArray(x)) return { problem: 'Its changes are a list: [ { "op": "node.ensure", "name": "{name}" } ]' };
  const bad = x.findIndex((o) => !o || typeof o !== 'object' || Array.isArray(o) || typeof (o as { op?: unknown }).op !== 'string');
  if (bad >= 0) return { problem: `Change ${bad + 1} isn’t one: each is { "op": "…", … } (ops/types.ts lists them).` };
  return { ops: x as Op[] };
}
/** An editor command's changes as text, to edit. */
export const opsText = (ops: Op[] | undefined) => (ops?.length ? JSON.stringify(ops, null, 2) : '');

/** An EDITOR command in words: what its changes would do to this game, with its values at their defaults -- as Review
 *  changes says them (checkOps) -- or which change is refused, and why. */
export function editorView(def: MechanicDef, checkOps: (ops: Op[]) => OpsResult): { lines: OpLine[]; problem: string | null } {
  const ops = Array.isArray(def.command?.ops) ? def.command!.ops : [];
  if (!ops.length) return { lines: [], problem: 'It has no changes yet: write them below.' };
  let r: OpsResult;
  try { r = checkOps(fillParams(ops, defaultsOf(def)) as Op[]); } catch (e) { return { lines: [], problem: `Its changes can’t be read: ${(e as Error).message}` }; }
  return r.ok ? { lines: r.lines, problem: null } : { lines: r.lines, problem: `✋ Change ${r.at + 1}: ${r.problem}` };
}

// ============================================================
// 🧪 A test's answer, in words
// ============================================================
/** Whether a reading is this command's: its word entry ("<pack>/command/<mechanic id>/<n>") is among those it used. */
export function readingIsCommand(reading: SayReading, mechanicId: string): boolean {
  return (Array.isArray(reading?.used) ? reading.used : []).some((u) => {
    if (u === mechanicId) return true;
    const parts = String(u).split('/');
    return parts.length === 4 && parts[1] === 'command' && parts[2] === mechanicId;
  });
}

/** What a reading comes to, a line each: "🧱 2 blocks in ⏱ Every 2 seconds, on Ship" / "🧾 1 change: node.ensure". */
export function intentWords(intent: SayIntent, p: Project): string {
  if (intent.kind === 'logic') {
    const node = p.objects.find((o) => o.id === intent.node)?.name ?? intent.node;
    const ev = eventTitle({ type: intent.event.type, param: intent.event.param, actions: [] });
    const blocks = intent.actions.map((a) => blockSummary(a)).join(' · ');
    return `🧱 ${plural(intent.actions.length, 'block')} in ${ev}, on ${node}${blocks ? `: ${blocks}` : ''}`;
  }
  const kinds = [...new Set(intent.ops.map((o) => o.op))];
  return `🧾 ${plural(intent.ops.length, 'editor change')}${kinds.length ? `: ${kinds.join(', ')}` : ''}`;
}

/** One reading, as the test shows it. */
export interface TestRow { said: string; mine: boolean; sure: number; missed: string[]; what: string[]; label?: string }
/** A test's answer, as the test shows it. */
export interface TestView { kind: SayAnswer['kind']; title: string; mine: boolean; rows: TestRow[]; hint?: string; missed?: string[] }

/** 🧪 Say it's answer to a test sentence, in words: ✅ when it read it as this command. */
export function testView(answer: SayAnswer, def: MechanicDef, p: Project): TestView {
  const row = (r: SayReading, label?: string): TestRow => ({
    said: r.said, mine: readingIsCommand(r, def.id), sure: Math.round((Number(r.sure) || 0) * 100), missed: r.missed ?? [],
    what: (r.intents ?? []).map((i) => intentWords(i, p)), ...(label ? { label } : {}),
  });
  if (answer.kind === 'none') return { kind: 'none', title: '🙈 Nothing caught', mine: false, rows: [], hint: answer.hint, missed: answer.missed };
  if (answer.kind === 'ask') {
    const rows = answer.options.map((o) => row(o.reading, o.label));
    const mine = rows.some((r) => r.mine);
    return { kind: 'ask', title: `🤔 Say it would ask: ${answer.question}${mine ? ' (one answer is this command ✅)' : ''}`, mine, rows };
  }
  const rows = answer.readings.map((r) => row(r));
  const best = rows[0];
  const mine = !!best?.mine;
  const title = !rows.length ? '🙈 Nothing caught'
    : mine ? `✅ This command${best.missed.length ? `, though it didn’t catch: ${best.missed.join(' ')}` : ''}`
      : rows.some((r) => r.mine) ? '✋ Read another way first — this command is a later reading'
        : '✋ Read another way — not as this command';
  return { kind: 'readings', title, mine, rows };
}

// ============================================================
// 🔎 Where it's used
// ============================================================
/** Where a mechanic is on nodes, a line a game: "🎮 Space game (open now): Ship (linked, v2), Rock (copied, v1)". */
export function usedLines(used: UsedIn[]): string[] {
  return (Array.isArray(used) ? used : []).map((g) => {
    const nodes = g.nodes.map((n) => `${n.nodeName} (${n.linked ? 'linked' : 'copied'}, v${n.version}${n.off ? ', ⏸ off' : ''})`).join(', ');
    return `🎮 ${g.name || 'Untitled'}${g.open ? ' (open now)' : ''}: ${nodes}`;
  });
}

// ============================================================
// 💾 Saving: the version it gets
// ============================================================
/** What a save keeps: the definition (its id and version as kept), and what kind of save it is. */
export interface SaveTarget {
  def: MechanicDef;
  /** 'new': not in My Library yet; 'newer': a new version of the one there; 'same': it's there as it is (nothing to
   *  save); 'own': it came from somewhere else (a pack, a game) -- kept as the maker's own, a new mechanic. */
  was: 'new' | 'newer' | 'same' | 'own';
  /** What happened, in words (for the toast). */
  note: string;
}

/**
 * 💾 The version a save gets: the one it is when My Library hasn't it; the newest kept when it's the same as that one
 * (nothing to save); a new version (newest + 1) when it changed. One from a pack, PocketForge's own or another game is
 * never changed in place: it's kept as the maker's own -- a new id, version 1 -- so the pack's stays as it was.
 * `kept`: what My Library has (every version); `taken`: other ids in use (the game's own mechanics).
 */
export function saveTarget(def: MechanicDef, kept: LibraryItem[], taken: Iterable<string> = []): SaveTarget {
  const d = clone(def);
  const label = `${d.icon || '🧩'} ${d.name}`;
  const from = typeof d.source === 'string' ? d.source : 'mine';
  if (from !== 'mine') {
    const where = sourceOf(from);
    const whose = where.from === 'pack' ? `the pack “${where.name}”` : where.from === 'official' ? 'PocketForge' : 'a game';
    const id = freeMechanicId(d.name, [...kept.map((i) => i.id), ...taken]);
    return { def: { ...d, id, version: 1, source: 'mine' }, was: 'own', note: `${label} came from ${whose}: it’s kept as your own (a new mechanic, v1), so ${whose === 'a game' ? 'the game’s' : `${whose}’s`} stays as it was.` };
  }
  const mine = kept.filter((i) => i.kind === 'mechanic' && i.id === d.id);
  if (!mine.length) return { def: { ...d, source: 'mine', version: Number.isInteger(d.version) && d.version >= 1 ? d.version : 1 }, was: 'new', note: `${label} v${Number.isInteger(d.version) && d.version >= 1 ? d.version : 1} kept in 📚 My Library.` };
  const newest = mine.reduce((a, b) => (b.version > a.version ? b : a));
  if (contentHash('mechanic', { ...d, version: newest.version }) === contentHash('mechanic', newest.data)) {
    return { def: { ...d, version: newest.version, source: 'mine' }, was: 'same', note: `Nothing changed: ${label} v${newest.version} is in 📚 My Library as it is.` };
  }
  const version = newest.version + 1;
  return { def: { ...d, version, source: 'mine' }, was: 'newer', note: `${label} v${version} kept in 📚 My Library (v${newest.version} is kept too).` };
}

/** The problems that stop a save (the checker's, without its ⚠️ warnings), and the warnings. */
export function commandProblems(def: MechanicDef, check: (d: MechanicDef) => string[]): { errors: string[]; warnings: string[] } {
  let all: string[];
  try { all = check(def); } catch (e) { all = [`It can’t be checked: ${(e as Error).message}`]; }
  return { errors: all.filter((x) => !isWarning(x)), warnings: all.filter(isWarning) };
}

// ============================================================
// 💬 The sheet
// ============================================================
/** How the command editor is opened. */
export interface CommandEditorOptions {
  /** Told after it's kept in My Library (with the definition as kept: its id and version). */
  onSaved?(def: MechanicDef): void;
}

/** 💬 Open the command editor on a mechanic (made a command when it isn't one). Returns close(). */
export function openCommandEditor(start: MechanicDef, hooks: MechanicsUiHooks, opts: CommandEditorOptions = {}): () => void {
  let draft = asCommand(start);
  /** An editor command's changes as typed (kept while they can't be read, so nothing typed is lost). */
  let opsDraft = opsText(draft.command?.ops);
  let opsProblem: string | null = null;
  let saving = false;

  const head = h('p', { class: 'cmd-head' });
  const phrasesEl = h('div', { class: 'cmd-phrases' });
  const slotsEl = h('div', { class: 'cmd-slots' });
  const whatEl = h('div', { class: 'cmd-what' });
  const testOut = h('div', { class: 'cmd-test-out', 'aria-live': 'polite' });
  const onEl = h('div', { class: 'cmd-on' });
  const usedEl = h('div', { class: 'cmd-used' }, h('p', { class: 'mx-note' }, '🔎 Looking…'));
  const problemsEl = h('div', { class: 'cmd-problems' });
  /** Each phrase's line under its box. */
  let phraseNotes: HTMLElement[] = [];

  const drawHead = () => mount(head, `${draft.icon || '🧩'} ${draft.name}`, h('span', { class: 'mx-dim' }, ` · v${draft.version}${draft.source && draft.source !== 'mine' ? ` · from ${draft.source}` : ''}`));

  // ---- its phrases ----
  const setPhrase = (i: number, text: string) => { const list = phrasesOf(draft); list[i] = text; draft = withPhrases(draft, list); refresh(); };
  function drawPhrases() {
    const list = phrasesOf(draft);
    phraseNotes = [];
    mount(phrasesEl, list.map((ph, i) => {
      const note = h('p', { class: 'cmd-phrase-note' });
      phraseNotes.push(note);
      return h('div', { class: 'cmd-phrase' },
        h('div', { class: 'cmd-phrase-row' },
          h('input', {
            class: 'cmd-phrase-box', type: 'text', value: ph, 'data-role': 'cmd-phrase', 'data-i': String(i),
            placeholder: i === 0 ? 'heal {target} by {amount}' : 'another way to say it',
            'aria-label': i === 0 ? 'Its phrase' : `Another way to say it (${i})`,
            spellcheck: false, autocapitalize: 'off', autocorrect: 'off',
            oninput: (e: Event) => setPhrase(i, (e.target as HTMLInputElement).value),
          }),
          i > 0 && h('button', { class: 'icon-btn cmd-phrase-del', type: 'button', 'data-role': 'cmd-phrase-del', 'aria-label': `Take away “${ph}”`, onclick: () => {
            const l = phrasesOf(draft); l.splice(i, 1); draft = withPhrases(draft, l); drawPhrases(); refresh();
          } }, '🗑')),
        note);
    }), h('button', { class: 'btn small cmd-add-phrase', type: 'button', 'data-role': 'cmd-add-phrase', onclick: () => {
      draft = withPhrases(draft, [...phrasesOf(draft), '']); drawPhrases(); refresh();
    } }, '＋ Another way to say it'));
  }
  function drawPhraseNotes() {
    const checks = checkPhrases(draft).phrases;
    checks.forEach((c, i) => {
      const note = phraseNotes[i];
      if (!note) return;
      note.className = 'cmd-phrase-note' + (c.problem ? ' bad' : ' ok');
      note.textContent = c.problem ? `✋ ${c.problem}` : c.slots.length ? `✓ reads ${c.slots.map((s) => `{${s}}`).join(' ')}` : '✓ reads it (no values: always the same)';
    });
  }

  // ---- its slots ----
  function drawSlots() {
    const slots = slotList(draft);
    const { unused } = checkPhrases(draft);
    /** said in a phrase, but what it does doesn't use it */
    const idle = slots.filter((s) => s.param && s.inPhrases && !s.inWhat);
    mount(slotsEl,
      slots.length ? h('div', { class: 'cmd-chips' }, slots.map((s) => h('button', {
        class: 'chip cmd-slot' + (s.param ? '' : ' missing') + (s.inPhrases ? '' : ' unsaid'), type: 'button', 'data-role': 'cmd-slot', 'data-key': s.key,
        'aria-label': s.param ? `{${s.key}}: ${s.label}, ${s.kind ? PARAM_KIND_WORDS[s.kind].words : s.param.kind}, ${s.defaultWords}` : `{${s.key}}: not a value yet`,
        onclick: () => openSlot(s.key),
      }, h('b', null, `{${s.key}}`), ' ', s.param ? `${s.kind ? PARAM_KIND_WORDS[s.kind].icon : '❓'} ${s.label} · ${s.defaultWords}` : '＋ make it a value', s.param && s.inPhrases && !s.inWhat ? ' ⚠️' : '')))
        : h('p', { class: 'mx-note' }, 'No {values}: it always does the same thing. Put {name} in a phrase to make one.'),
      unused.length > 0 && h('p', { class: 'mx-note' }, `Not said in any phrase, so ${unused.length === 1 ? 'it takes its' : 'they take their'} default: ${unused.map((q) => `${labelOf(q)} (${valueWords(q, q.default)})`).join(', ')}.`),
      idle.length > 0 && h('p', { class: 'mx-note mx-warn' }, `⚠️ ${idle.map((s) => `{${s.key}}`).join(', ')}: what it does doesn’t use ${idle.length === 1 ? 'it' : 'them'} — saying ${idle.length === 1 ? 'it' : 'them'} changes nothing.`));
  }

  /** A slot's sheet: its label, its name, its kind, its default -- or ＋ make it a value. */
  function openSlot(key: string) {
    const q = paramsOf(draft).find((x) => x.key === key) ?? null;
    let kind: MechanicParamKind = q && KINDS_OFFERED.includes(q.kind) ? q.kind : q?.kind === 'choice' ? 'choice' : 'number';
    let label = q ? q.label : labelFromKey(key);
    let name = key;
    let raw: ParamValue | undefined = q ? q.default : undefined;
    const problem = h('p', { class: 'mx-problem', hidden: true });
    const defaultSpot = h('div', { class: 'cmd-default' });
    const readsEl = h('p', { class: 'mx-note' });
    const drawDefault = () => {
      const shownParam: MechanicParam = q && q.kind === kind ? q : { key, label, kind, default: KIND_DEFAULT[kind] };
      const v = raw !== undefined && takeValue(shownParam, raw).ok ? raw : shownParam.default;
      raw = v;
      mount(defaultSpot, fieldRow('Default', valueBox(shownParam, v, hooks.project(), (x) => { raw = x; }, { role: 'cmd-slot-default' })));
      readsEl.textContent = `Say it reads it as ${PARAM_KIND_WORDS[kind]?.reads ?? 'it is'}.`;
    };
    const kinds = h('div', { class: 'cmd-chips' });
    const drawKinds = () => mount(kinds, (q?.kind === 'choice' ? (['choice'] as MechanicParamKind[]) : []).concat(KINDS_OFFERED).map((k) => h('button', {
      class: 'chip cmd-kind' + (k === kind ? ' on' : ''), type: 'button', 'data-role': 'cmd-slot-kind', 'data-kind': k, 'aria-pressed': String(k === kind),
      onclick: () => { if (k === 'choice') return; kind = k; drawKinds(); drawDefault(); },
    }, kindWords(k))));
    drawKinds(); drawDefault();
    const close = sheet(`💬 {${key}}`, h('div', { class: 'mx-sheet cmd-slot-sheet' },
      !q && h('p', { class: 'mx-note' }, `{${key}} is in a phrase but isn’t one of its values yet: whatever is said there would have nowhere to go. Make it a value, then put {${key}} in what it does.`),
      fieldRow('Label', h('input', { type: 'text', value: label, 'data-role': 'cmd-slot-label', 'aria-label': 'Its label', oninput: (e: Event) => { label = (e.target as HTMLInputElement).value; } })),
      q && fieldRow('Name', h('input', { type: 'text', class: 'mono', value: name, 'data-role': 'cmd-slot-key', 'aria-label': 'Its name in phrases ({name})', spellcheck: false, autocapitalize: 'off', autocorrect: 'off', oninput: (e: Event) => { name = (e.target as HTMLInputElement).value.trim(); } })),
      h('div', { class: 'section-title' }, 'What it holds'), kinds, readsEl, defaultSpot, problem,
      h('div', { class: 'mx-buttons' },
        h('button', { class: 'btn', type: 'button', 'data-role': 'cmd-slot-cancel', onclick: () => close() }, 'Cancel'),
        h('button', { class: 'btn mx-go', type: 'button', 'data-role': q ? 'cmd-slot-done' : 'cmd-slot-add', onclick: () => {
          let d: MechanicDef | string = draft;
          if (!q) d = addParam(draft, key, kind === 'choice' ? 'text' : kind, label);
          else {
            d = renameParam(draft, key, name);
            if (typeof d !== 'string') d = relabelParam(d, name, label);
            if (typeof d !== 'string' && kind !== q.kind) d = setParamKind(d, name, kind);
          }
          if (typeof d !== 'string' && raw !== undefined) d = setParamDefault(d, q ? name : key, raw);
          if (typeof d === 'string') { problem.hidden = false; problem.textContent = `✋ ${d}`; return; }
          draft = d;
          close();
          drawPhrases(); refresh();
        } }, q ? '✓ Done' : '＋ Make it a value'))));
  }

  // ---- what it does ----
  function drawWhat() {
    const editor = !!draft.command?.editor;
    const kindChips = h('div', { class: 'cmd-chips' },
      h('button', { class: 'chip cmd-kind' + (editor ? '' : ' on'), type: 'button', 'data-role': 'cmd-logic', 'aria-pressed': String(!editor), onclick: () => { if (!editor) return; draft = withEditor(draft, false); opsProblem = null; refresh(); } }, '🧱 Game logic'),
      h('button', { class: 'chip cmd-kind' + (editor ? ' on' : ''), type: 'button', 'data-role': 'cmd-editor', 'aria-pressed': String(editor), onclick: () => {
        if (editor) return;
        const got = parseOpsText(opsDraft);
        draft = withEditor(draft, true, 'ops' in got ? got.ops : undefined);
        opsProblem = 'problem' in got ? got.problem : null;
        refresh();
      } }, '🛠 Editor command'));
    if (!editor) {
      const v = logicView(draft);
      mount(whatEl, kindChips,
        h('p', { class: 'mx-note' }, 'GAME LOGIC: when it’s said, these blocks go where it’s said (in the event shown, or the one the sentence names), its {values} filled from what was said.'),
        v.problem ? h('p', { class: 'mx-problem' }, `✋ ${v.problem}`) : h('ul', { class: 'cmd-blocks' }, v.blocks.map((b) => h('li', null, `🧱 ${b}`))),
        v.tried && h('p', { class: 'mx-note' }, `Tried here in: ${v.tried}`),
        v.notes.map((n) => h('p', { class: 'mx-note' }, n)));
      return;
    }
    const lines = h('div', { class: 'cmd-ops-lines' });
    const drawLines = () => {
      if (opsProblem) { mount(lines, h('p', { class: 'mx-problem' }, `✋ ${opsProblem}`)); return; }
      const v = editorView(draft, hooks.checkOps);
      mount(lines,
        v.lines.length > 0 && h('ul', { class: 'ops-list' }, v.lines.map((l) => h('li', { class: 'ops-line' + (l.size === 'big' ? ' big' : '') }, h('span', { class: 'ops-icon' }, l.icon), h('span', { class: 'ops-text' }, l.text)))),
        v.problem && h('p', { class: 'mx-problem' }, v.problem),
        !v.problem && v.lines.length > 0 && h('p', { class: 'mx-note' }, 'That’s what it would do to this game now, its values at their defaults.'));
    };
    mount(whatEl, kindChips,
      h('p', { class: 'mx-note' }, 'EDITOR COMMAND: when it’s said, these changes are made to the game (checked first, 👀 looked at when they’re big, one ↶ undo). They’re written as PocketForge’s operations — only those are understood — with {values} in them.'),
      h('textarea', {
        class: 'cmd-ops mono', rows: 6, value: opsDraft, 'data-role': 'cmd-ops', 'aria-label': 'Its changes (operations, as JSON)', spellcheck: false, autocapitalize: 'off', autocorrect: 'off',
        placeholder: '[ { "op": "node.ensure", "name": "{name}" } ]',
        oninput: (e: Event) => {
          opsDraft = (e.target as HTMLTextAreaElement).value;
          const got = parseOpsText(opsDraft);
          if ('problem' in got) opsProblem = got.problem;
          else { opsProblem = null; draft = withEditor(draft, true, got.ops); }
          drawLines(); drawSlots(); drawProblems();
        },
      }),
      lines);
    drawLines();
  }

  // ---- 🧪 test ----
  const testBox = h('input', {
    class: 'cmd-test-box', type: 'text', 'data-role': 'cmd-test-text', placeholder: 'say a sentence to try it', 'aria-label': 'A sentence to try', spellcheck: false, autocapitalize: 'off', autocorrect: 'off',
    onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); runTest(); } },
  });
  function runTest() {
    const said = testBox.value.trim();
    if (!said) { mount(testOut, h('p', { class: 'mx-note' }, 'Type a sentence first ("heal the ship by 5").')); return; }
    let answer: SayAnswer;
    try { answer = hooks.trySay(said, withOn(draft, true)); } catch (e) { mount(testOut, h('p', { class: 'mx-problem' }, `✋ It can’t be tried: ${(e as Error).message}`)); return; }
    const v = testView(answer, draft, hooks.project());
    mount(testOut,
      h('p', { class: 'cmd-test-title' + (v.mine ? ' ok' : ' bad'), 'data-role': 'cmd-test-result' }, v.title),
      v.rows.length > 0 && h('ul', { class: 'cmd-readings' }, v.rows.map((r) => h('li', { class: r.mine ? 'mine' : '' },
        h('div', null, `${r.mine ? '✅ ' : ''}${r.label ? `${r.label}: ` : ''}${r.said}`),
        r.what.map((w) => h('div', { class: 'mx-dim' }, w)),
        h('div', { class: 'mx-dim' }, `${r.sure}% sure${r.missed.length ? ` · didn’t catch: ${r.missed.join(' ')}` : ''}`)))),
      v.kind === 'none' && v.missed?.length ? h('p', { class: 'mx-note' }, `Didn’t catch: ${v.missed.join(' ')}`) : null,
      v.hint && h('p', { class: 'mx-note' }, v.hint),
      !isOn(draft) && h('p', { class: 'mx-note' }, '(It’s OFF: tried as if it were on.)'));
  }

  // ---- on / off ----
  function drawOn() {
    const on = isOn(draft);
    mount(onEl, h('label', { class: 'mx-switch' },
      h('input', { type: 'checkbox', checked: on, 'data-role': 'cmd-on', 'aria-label': 'Say it reads this command: on or off', onchange: (e: Event) => { draft = withOn(draft, (e.target as HTMLInputElement).checked); drawOn(); } }),
      h('span', { class: 'mx-knob', 'aria-hidden': 'true' }),
      h('span', { class: 'mx-switch-words' }, on ? 'ON — Say it reads it' : 'OFF — kept, but Say it doesn’t read it')));
  }

  // ---- problems ----
  function drawProblems() {
    const { errors, warnings } = commandProblems(draft, (d) => hooks.api.checkMechanic(d));
    const all = [...(opsProblem ? [opsProblem] : []), ...errors];
    mount(problemsEl,
      all.map((x) => h('p', { class: 'mx-problem' }, `✋ ${x}`)),
      warnings.map((x) => h('p', { class: 'mx-note mx-warn' }, x)));
  }

  function refresh() { drawHead(); drawPhraseNotes(); drawSlots(); drawWhat(); drawProblems(); }

  // ---- 💾 save ----
  async function save() {
    if (saving) return;
    const { errors } = commandProblems(draft, (d) => hooks.api.checkMechanic(d));
    if (opsProblem || errors.length) { drawProblems(); toast(`✋ ${opsProblem ?? errors[0]}`); return; }
    saving = true;
    try {
      let kept: LibraryItem[] = [];
      try { kept = await hooks.list('mechanic'); } catch { kept = []; }
      const p = hooks.project();
      const t = saveTarget({ ...draft, savedAt: Date.now() }, kept, [...(p.mechanics ?? []).map((d) => d.id), ...p.objects.flatMap((o) => (o.mechanics ?? []).map((u) => u.mechanic))]);
      if (t.was === 'same') { toast(t.note); return; }
      await hooks.keep(t.def);
      draft = t.def;
      refresh();
      // (linked uses in this game on an older version: an update is offered on their nodes' cards, never forced)
      const behind = [...new Set(p.objects.filter((o) => (o.mechanics ?? []).some((u) => u.linked && u.mechanic === t.def.id && u.version < t.def.version)).map((o) => o.name))];
      toast(`💾 ${t.note}${behind.length ? ` ${behind.join(', ')} ${behind.length === 1 ? 'is' : 'are'} on an older version: ⬆ update in ${behind.length === 1 ? 'its' : 'their'} 🧩 Mechanics card.` : ''}`, 3600);
      opts.onSaved?.(t.def);
    } catch (e) {
      toast(`✋ It wasn’t kept: ${(e as Error)?.message ?? e}`, 3600);
    } finally { saving = false; }
  }

  drawPhrases(); drawOn(); refresh();
  hooks.whereUsed(draft).then((used) => {
    const lines = usedLines(used);
    mount(usedEl, lines.length ? h('ul', { class: 'cmd-used-list' }, lines.map((l) => h('li', null, l))) : h('p', { class: 'mx-note' }, 'Not on any node in the games kept on this device. Say it reads it in every game while it’s ON.'));
  }, () => mount(usedEl, h('p', { class: 'mx-note' }, 'Where it’s used couldn’t be read just now.')));

  const node = hooks.node();
  const from = typeof start.source === 'string' && start.source !== 'mine' ? sourceOf(start.source) : null;
  const close = sheet('💬 Say it command', h('div', { class: 'mx-sheet cmd-editor' },
    head,
    from && h('p', { class: 'mx-note' }, `It came from ${from.from === 'pack' ? `the pack “${from.name}”` : from.from === 'official' ? 'PocketForge' : 'a game'}: 💾 Save keeps it as your own (a new mechanic), and that one stays as it was.`),
    h('p', { class: 'mx-note' }, 'Say it does what this mechanic does when it hears one of these. Grammar: words · {value} · [words that may be left out] · (this|that|one of these).'),
    h('div', { class: 'section-title' }, '💬 Its phrase, and more ways to say it'), phrasesEl,
    h('div', { class: 'section-title' }, '🔤 Its values'), slotsEl,
    h('div', { class: 'section-title' }, '⚙️ What it does'), whatEl,
    h('div', { class: 'section-title' }, '🧪 Test'),
    h('div', { class: 'cmd-test' }, testBox, h('button', { class: 'btn small', type: 'button', 'data-role': 'cmd-test', onclick: runTest }, '🧪 Try')),
    node && h('p', { class: 'mx-note' }, `Tried as if said with 🔷 ${node.name} picked.`),
    testOut,
    h('div', { class: 'section-title' }, '⏻ On / off'), onEl,
    h('div', { class: 'section-title' }, '🔎 Where it’s used'), usedEl,
    problemsEl,
    h('div', { class: 'mx-buttons' },
      h('button', { class: 'btn', type: 'button', 'data-role': 'cmd-close', onclick: () => close() }, 'Close'),
      h('button', { class: 'btn mx-go', type: 'button', 'data-role': 'cmd-save', onclick: () => void save() }, '💾 Save to My Library'))),
  { wide: true });
  return close;
}
