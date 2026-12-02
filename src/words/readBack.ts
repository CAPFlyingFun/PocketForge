// words/readBack.ts
// ------------------------------------------------------------
// 🗣 READ IT BACK: blocks, events and behaviours said as sentences, from the same word entries Say it reads with --
// "add 10 to the score", "When this is tapped: add 1 to the score, then play the sound pop." It teaches (the words are
// the ones Say it understands), and it proves each phrase works both ways: what it says, Say it reads again into the
// same block (scripts/test-words-a.mts tries every test of every entry so).
//   • A BLOCK is said by its MOST SPECIFIC entry. An entry whose fixed boxes all match the block beats a general one
//     ("stop moving" for Set speed 0 0, "lose a life" for Change lives by -1); one whose fixed boxes don't match isn't
//     used; a box said in words of its own beats a number ("turn right by 45 degrees" for Turn by -45, "walk left" for
//     Walk 180°). Its `says` (or its first phrase, said as grammar.ts firstSaying says one) is filled with the
//     block's values: a slot's map undone (negate, percent), an [optional] part kept only round a value worth saying
//     (not the slot's default), the first (a|b) choice whose values are all there, "a" before a vowel "an". A block no
//     entry is for is said as its summary (blocks.ts blockSummary).
//   • AN EVENT is its clause, then what it does: "if …, …; otherwise …" for an If section, "for each …, …" for a For
//     each, blocks switched off left out, and Custom code said as "run some code" -- it never claims to know what code
//     means.
//   • A BEHAVIOUR is its entry (behaviours' words are another part of the pack), or its icon, its name and how it's set.
// Pure: no page, no editor.
// ------------------------------------------------------------
import type { Action, EventDef } from '../types';
import type { Slot, VocabPack, WordEntry } from './types';
import { parsePhrase } from './grammar';
import { BLOCK_MAP, EVENT_MAP, IF_OPENERS, blockSummary, eventTitle, joinsAbove, liveActions } from '../blocks';
import { BEHAVIOUR_MAP, settingsOf, summaryOf, type BehaviourUse } from '../behaviours';
import { sameArg } from '../ops/core';

/** A slot's value as it's said. */
export interface SaidValue {
  /** The words: "3", "left", "less than", "\"game over\"" (words with spaces in quotes). */
  text: string;
  /** Something to say: not empty, and not the slot's own default (an [optional] part is kept only round one). */
  worth: boolean;
  /** It can be said this way: a 'negate' slot fits a number under 0, a way fits 0, 90, 180 or 270, a comparison a sign. */
  fits: boolean;
  /** Said in words of its own (a way, a number turned round): the entry that does so is the more specific. */
  natural: boolean;
  /** Nothing in the box, said as what that means ("me", "my own kind"): no "the" or "a" before it. */
  blank?: boolean;
}

/** The entry something is said with, and its slots' values as said. */
export interface Picked {
  entry: WordEntry;
  said: Record<string, SaidValue>;
  /** How specific: its fixed values (each one matched) and its slots said in words of their own. */
  score: number;
  /** Every slot can be said the way the entry has it. */
  fits: boolean;
}

/** What a box is, as far as saying its value goes: its kind ('expr', 'choice', an event's 'dir'…) and its blank. */
export interface BoxInfo { kind?: string; blank?: string }

// ============================================================
// A value, as a slot says it
// ============================================================
/** A way in a number box (0 = right, 90 = up, as the blocks have it). */
const DIRECTION_WORDS: Record<number, string> = { 0: 'right', 90: 'up', 180: 'left', 270: 'down' };
/** A comparison's sign, as words. */
const COMPARE_WORDS: Record<string, string> = { '<': 'less than', '<=': 'at most', '==': 'exactly', '!=': 'not', '>=': 'at least', '>': 'more than' };

const isEmpty = (v: unknown) => v === undefined || v === null || String(v).trim() === '';
/** A plain number in a box (3, "-0.5"), or null for code ("self.x + 10", "random(1, 5)"). */
function numberOf(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  return typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v) ? Number(v) : null;
}
/** A number written plainly (no 20.000000000000004). */
const plain = (n: number) => String(Number.isInteger(n) ? n : Number(n.toFixed(9)));

/**
 * A box's value as a slot says it: its map undone ("lose 3" for -3; 20 for 0.2 with 'percent'), a way as a word in a
 * number box (180 is "left"; an event's way is its own word), a comparison as words ("at least"), words with spaces in
 * quotes. An empty box is nothing to say: fine where the slot may be left out, and said as the box's blank ("me") where
 * it may not.
 */
export function sayValue(slot: Slot, value: unknown, box?: BoxInfo): SaidValue {
  if (isEmpty(value)) {
    const blank = box?.blank === 'self' ? 'me' : box?.blank?.split(/[(:]/)[0].trim() || '…';
    return { text: slot.default === undefined ? blank : '', worth: false, fits: slot.default !== undefined, natural: false, blank: true };
  }
  const n = numberOf(value);
  let text = String(value).trim(), fits = true, natural = false;
  let as: unknown = value;
  if (slot.map === 'negate') {
    if (n === null) { text = `-(${text})`; fits = false; } else { as = -n; text = plain(-n); fits = n < 0; natural = n < 0; }
  } else if (slot.map === 'percent') {
    if (n === null) { text = `(${text}) × 100`; fits = false; } else { as = n * 100; text = plain(n * 100); }
  } else if (slot.role === 'direction' && (box?.kind === 'expr' || box?.kind === undefined)) {
    const word = n === null ? undefined : DIRECTION_WORDS[((n % 360) + 360) % 360];
    if (word) { text = word; natural = true; } else if (n !== null || !/^(left|right|up|down|any)$/i.test(text)) fits = false;
  } else if (slot.role === 'compare') {
    const words = COMPARE_WORDS[text];
    if (words) text = words; else fits = false;
  } else if (slot.role === 'text' && /\s/.test(text)) text = `"${text}"`;
  const worth = slot.default === undefined || !sameArg(as, slot.default);
  return { text, worth, fits, natural };
}

// ============================================================
// Saying an entry: its `says` (or first phrase), filled
// ============================================================
type TNode = { t: 'text'; s: string } | { t: 'slot'; name: string } | { t: 'opt'; seq: TNode[] } | { t: 'alt'; options: TNode[][] };

/** A phrase (or `says`) in parts, its words kept as written -- spaces, signs and all ("{pct}% solid", "see-through"). */
function template(src: string): TNode[] {
  let i = 0;
  const seq = (stop: string): TNode[] => {
    const out: TNode[] = [];
    let text = '';
    const flush = () => { if (text) out.push({ t: 'text', s: text }); text = ''; };
    while (i < src.length && !stop.includes(src[i])) {
      const c = src[i];
      if (c === '{') { flush(); const end = src.indexOf('}', i); out.push({ t: 'slot', name: src.slice(i + 1, end).trim() }); i = end + 1; }
      else if (c === '[') { flush(); i++; out.push({ t: 'opt', seq: seq(']') }); i++; }
      else if (c === '(') {
        flush(); i++;
        const options: TNode[][] = [];
        for (;;) { options.push(seq('|)')); if (src[i++] !== '|') break; }
        out.push({ t: 'alt', options });
      } else { text += c; i++; }
    }
    flush();
    return out;
  };
  return seq('');
}
/** The slots in some parts (`deep`: those in [optional] parts too). */
function slotsIn(seq: TNode[], deep: boolean, out: string[] = []): string[] {
  for (const n of seq) {
    if (n.t === 'slot') out.push(n.name);
    else if (n.t === 'opt') { if (deep) slotsIn(n.seq, true, out); }
    else if (n.t === 'alt') for (const o of n.options) slotsIn(o, deep, out);
  }
  return out;
}
/** A (a|b) choice: the first whose values are all there, else the first with no values to say, else the first. */
function choose(options: TNode[][], said: Record<string, SaidValue>): TNode[] {
  const needs = options.map((o) => slotsIn(o, false));
  return options[needs.findIndex((s) => s.length > 0 && s.every((x) => said[x]?.worth))] ?? options[needs.findIndex((s) => !s.length)] ?? options[0];
}
function render(seq: TNode[], said: Record<string, SaidValue>): string {
  let out = '';
  for (const n of seq) {
    if (n.t === 'text') out += n.s;
    else if (n.t === 'slot') {
      const v = said[n.name]?.text || '…';
      // ("a" before a name that starts with a vowel is "an": "shoot an Arrow"; none before a blank: "follow me")
      if (said[n.name]?.blank) out = out.replace(/(^|\s)(the|an?) $/i, '$1');
      else if (/(^|\s)a $/i.test(out) && /^[aeiou]/i.test(v)) out = out.replace(/a $/i, (m) => (m[0] === 'A' ? 'An ' : 'an '));
      out += v;
    }
    else if (n.t === 'opt') { if (slotsIn(n.seq, true).some((s) => said[s]?.worth)) out += render(n.seq, said); }
    else out += render(choose(n.options, said), said);
  }
  return out;
}
/** Spaces evened, and "1 seconds" said "1 second". */
function tidy(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
    .replace(/(^|[^\d.])1 (second|degree|pixel|frame|cell|time|point)s\b/g, (_, before: string, unit: string) => `${before}1 ${unit}`)
    .replace(/(^|[^\d.])1 lives\b/g, (_, before: string) => `${before}1 life`);
}
/** What an entry is said with: its `says`, or its first phrase. */
const sayingOf = (e: WordEntry) => e.says ?? e.phrases[0] ?? '';
/** Whether an entry can be said at all (its `says` or first phrase reads). */
const sayable = (e: WordEntry) => parsePhrase(sayingOf(e)).ok;

/** The words an entry comes to with these values. */
export function fillEntry(p: Picked): string {
  return tidy(render(template(sayingOf(p.entry)), p.said));
}

/** An entry's slots said from the boxes they fill. */
function pickedOf(entry: WordEntry, fixed: number, valueOf: (box: string) => unknown, boxOf: (box: string) => BoxInfo | undefined): Picked {
  const said: Record<string, SaidValue> = {};
  let score = fixed, fits = true;
  for (const [name, s] of Object.entries(entry.slots ?? {})) {
    const box = s.to ?? name;
    const v = sayValue(s, valueOf(box), boxOf(box));
    said[name] = v;
    if (!v.fits) fits = false;
    if (v.natural) score++;
  }
  return { entry, said, score, fits };
}
/** The best: one that fits before one that doesn't; then the more specific; then the first (pack order, entry order). */
function bestOf(found: Picked[], packs?: VocabPack[]): Picked | null {
  // (the first pack that has a fitting entry says it: 📘 Native's plain words before 🌱 Beginner's "give me lots of
  //  points" for "add 10 to the score" -- another pack's way of saying it is for SAYING, not for reading back)
  if (packs && packs.length > 1) {
    for (const pack of packs) {
      const mine = found.filter((p) => p.fits && p.entry.id.startsWith(`${pack.id}/`));
      if (mine.length) return bestOf(mine);
    }
  }
  let best: Picked | null = null;
  for (const p of found) if (!best || (p.fits && !best.fits) || (p.fits === best.fits && p.score > best.score)) best = p;
  return best;
}

// ============================================================
// Blocks
// ============================================================
/** The entry a block is said with, and its values (null: no entry is for it, or none matches its fixed boxes). */
export function blockEntryFor(a: Action, packs: VocabPack[]): Picked | null {
  const def = BLOCK_MAP[a.block];
  const valueOf = (k: string) => (a.args?.[k] !== undefined ? a.args[k] : def?.params.find((p) => p.key === k)?.default);
  const boxOf = (k: string) => def?.params.find((p) => p.key === k);
  const found: Picked[] = [];
  for (const pack of packs) for (const e of pack.entries) {
    if (e.target.kind !== 'block' || e.target.id !== a.block || !sayable(e)) continue;
    const fixed = Object.entries(e.target.args ?? {});
    if (!fixed.every(([k, v]) => sameArg(valueOf(k), v))) continue;
    found.push(pickedOf(e, fixed.length, valueOf, boxOf));
  }
  return bestOf(found, packs);
}

/** 🗣 A block as a sentence: "add 10 to the score", "play the sound pop" (no entry: its summary, "Add 10 to score"). */
export function sayBlock(a: Action, packs: VocabPack[]): string {
  if (a.block === 'code') return 'run some code';
  const got = blockEntryFor(a, packs);
  return got ? fillEntry(got) : blockSummary(a);
}

/** A block as one step of an event: its sentence, a summary's icon taken off and its first word made small. */
function stepWords(a: Action, packs: VocabPack[]): string {
  if (a.block === 'code') return 'run some code';
  const got = blockEntryFor(a, packs);
  if (got) return fillEntry(got);
  const said = blockSummary(a).replace(/^[^\p{L}\p{N}"'{(]+/u, '');
  // ("Add 1 to score" → "add 1 to score"; a summary that starts with a value -- "Ship: wear outfit…" -- is left)
  const label = BLOCK_MAP[a.block]?.label.replace(/^[^\p{L}\p{N}{]+/u, '') ?? '';
  return /^\p{Lu}\p{Ll}/u.test(label) ? said.charAt(0).toLowerCase() + said.slice(1) : said;
}

// ============================================================
// Events
// ============================================================
/** An event's setting as the game uses it: what's set, or (nothing set) its own -- any way for a swipe or a flick. */
function settingOf(ev: EventDef): string {
  const p = EVENT_MAP[ev.type]?.param;
  if (!p) return ev.param ?? '';
  if (ev.param !== undefined && ev.param !== '') return ev.param;
  return p.kind === 'dir' ? 'any' : p.default;
}

/** The entry an event's clause is said with, and its setting as said (null: none). */
export function eventEntryFor(ev: EventDef, packs: VocabPack[]): Picked | null {
  const setting = settingOf(ev);
  const box: BoxInfo = { kind: EVENT_MAP[ev.type]?.param?.kind };
  const found: Picked[] = [];
  for (const pack of packs) for (const e of pack.entries) {
    if (e.target.kind !== 'event' || e.target.type !== ev.type || !sayable(e)) continue;
    const fixed = e.target.param;
    if (fixed !== undefined && !sameArg(setting, fixed)) continue;
    found.push(pickedOf(e, fixed !== undefined ? 1 : 0, () => setting, () => box));
  }
  return bestOf(found, packs);
}

/** 🗣 An event's clause: "when this is tapped", "every 2 seconds" (no entry: its title, "when this is tapped"). */
export function sayWhen(ev: EventDef, packs: VocabPack[]): string {
  const got = eventEntryFor(ev, packs);
  if (got) return fillEntry(got);
  const title = eventTitle(ev).replace(/^[^\p{L}\p{N}"'(]+/u, '');
  return EVENT_MAP[ev.type] ? title.charAt(0).toLowerCase() + title.slice(1) : title;
}

/** What an event does, in steps: a block, an If section, a For each. */
type Step =
  | { kind: 'do'; text: string }
  | { kind: 'if'; cond: string; then: Step[]; otherwise?: Step[] }
  | { kind: 'each'; head: string; body: Step[] };

/** The steps from `i` until an Else or an End (which the section above takes), or the end of the event. */
function stepsOf(actions: Action[], i: number, packs: VocabPack[], top: boolean): { steps: Step[]; at: number } {
  const steps: Step[] = [];
  while (i < actions.length) {
    const a = actions[i];
    if (a.block === 'elseThen' || a.block === 'endIf' || a.block === 'endForEach') {
      // (one that closes nothing -- an Else with no If -- is left out, as the game leaves it out)
      if (top) { i++; continue; }
      break;
    }
    if (IF_OPENERS.includes(a.block) && !joinsAbove(actions, i)) {
      let cond = stepWords(a, packs);
      let j = i + 1;
      // ("…and" / "…or" lines carry on its test)
      for (; joinsAbove(actions, j); j++) cond += ` ${actions[j].args.join === 'and' ? 'and' : 'or'} ${stepWords(actions[j], packs).replace(/^if\s+/i, '')}`;
      const then = stepsOf(actions, j, packs, false);
      let at = then.at;
      let otherwise: Step[] | undefined;
      if (actions[at]?.block === 'elseThen') { const e = stepsOf(actions, at + 1, packs, false); otherwise = e.steps; at = e.at; }
      if (actions[at]?.block === 'endIf') at++;
      steps.push({ kind: 'if', cond, then: then.steps, otherwise });
      i = at;
      continue;
    }
    if (a.block === 'forEach' || a.block === 'forEachTouching') {
      const body = stepsOf(actions, i + 1, packs, false);
      let at = body.at;
      if (actions[at]?.block === 'endForEach') at++;
      steps.push({ kind: 'each', head: stepWords(a, packs), body: body.steps });
      i = at;
      continue;
    }
    if (joinsAbove(actions, i)) { i++; continue; }
    steps.push({ kind: 'do', text: stepWords(a, packs) });
    i++;
  }
  return { steps, at: i };
}

/** A section's steps: "a and b", "a, b and c"; a section inside a section in ( ) so its "otherwise" is its own. */
function inner(steps: Step[]): string {
  if (!steps.length) return 'do nothing';
  const parts = steps.map((s) => (s.kind === 'do' ? s.text : `(${stepText(s)})`));
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
function stepText(s: Step): string {
  if (s.kind === 'do') return s.text;
  if (s.kind === 'each') return `${s.head}, ${inner(s.body)}`;
  return `${s.cond}, ${inner(s.then)}${s.otherwise ? `; otherwise ${inner(s.otherwise)}` : ''}`;
}

/**
 * 🗣 An event as a sentence: "When this is tapped: add 1 to the score, then play the sound pop." Its If sections read
 * "if …, …; otherwise …" (in ( ) when other steps are beside them), blocks switched off are left out, Custom code is
 * "run some code"; with nothing in it, "nothing yet".
 */
export function sayEvent(ev: EventDef, packs: VocabPack[]): string {
  const when = sayWhen(ev, packs);
  const head = `${when.charAt(0).toUpperCase()}${when.slice(1)}${ev.off ? ' (switched off)' : ''}`;
  const { steps } = stepsOf(liveActions(ev.actions ?? []), 0, packs, true);
  const parts = steps.map((s) => (s.kind !== 'do' && steps.length > 1 ? `(${stepText(s)})` : stepText(s)));
  const does = !parts.length ? 'nothing yet' : parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')}, then ${parts[parts.length - 1]}`;
  return `${head}: ${does}.`;
}

/** 🗣 Some blocks as words, without their event ("add 1 to the score, then play the sound pop"). */
export function sayActions(actions: Action[], packs: VocabPack[]): string {
  const { steps } = stepsOf(liveActions(actions), 0, packs, true);
  const parts = steps.map((s) => (s.kind !== 'do' && steps.length > 1 ? `(${stepText(s)})` : stepText(s)));
  return !parts.length ? 'nothing' : parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')}, then ${parts[parts.length - 1]}`;
}

// ============================================================
// Behaviours
// ============================================================
/** The entry a behaviour on a node is said with, and its settings as said (null: none). */
export function behaviourEntryFor(use: BehaviourUse, packs: VocabPack[]): Picked | null {
  const def = BEHAVIOUR_MAP[use.id];
  const set = settingsOf(use);
  const boxOf = (k: string) => def?.settings.find((s) => s.key === k);
  const found: Picked[] = [];
  for (const pack of packs) for (const e of pack.entries) {
    if (e.target.kind !== 'behaviour' || e.target.id !== use.id || !sayable(e)) continue;
    const fixed = Object.entries(e.target.settings ?? {});
    if (!fixed.every(([k, v]) => sameArg(set[k], v))) continue;
    found.push(pickedOf(e, fixed.length, (k) => set[k], boxOf));
  }
  return bestOf(found, packs);
}

/** 🗣 A behaviour on a node as words: its entry's ("wander slowly near home"), or "🐜 Wander: speed 1 · in the room". */
export function sayBehaviour(use: BehaviourUse, packs: VocabPack[]): string {
  const def = BEHAVIOUR_MAP[use.id];
  const got = behaviourEntryFor(use, packs);
  let said: string;
  if (got) said = fillEntry(got);
  else if (def) { const how = summaryOf(use); said = `${def.icon} ${def.name}${how ? `: ${how}` : ''}`; }
  else said = use.id;
  return use.off ? `${said} (switched off)` : said;
}
