// say/compile.ts
// ------------------------------------------------------------
// 💬 THE PACKS, READ ONCE: every entry's phrases parsed (words/grammar.ts parsePhrase -- the one phrase reader), each
// word given the meaning the packs that are on give it (a synonym list's first word: "health" is "hp", both ways), and
// an INDEX from words to the phrases that use them -- so a sentence only tries the entries whose words it has. Kept
// for a set of packs (and custom commands) until the set changes; nothing is done at import time.
//
// What an entry is to the sentence (EntryKind):
//   event     "when this is tapped", "every {seconds} seconds"                   → where blocks go
//   action    a block that does something                                          → a block in the event
//   cond      an If (ifThen / ifNearThen / ifDistThen) or an "Only continue if…" → an If section (a guard is never
//             put in: say/conditions.ts makes it an If)
//   else      the Else block ("otherwise")                                        → the If section's other half
//             (said alone, "otherwise" / "only continue if …" / "end if" / "for each …" are those blocks themselves)
//   behaviour a behaviour put on a node                                            → an editor change
//   op        an editor change (ops/types.ts)                                     → an editor change
//   command / editcmd  a custom Say it command (a mechanic with phrases): game logic, or an editor command
// (End if, For each… aren't said in a sentence: the parser makes the shape itself.)
// ------------------------------------------------------------
import type { Role, Slot, VocabPack, WordEntry } from '../words/types';
import type { MechanicDef, MechanicParamKind } from '../mechanics/types';
import { parsePhrase, phraseSlots, type PNode } from '../words/grammar';
import { IF_OPENERS } from '../blocks';
import { FILLER, SELF_WORDS, normalize, singular, splitWords } from './tokens';

// ============================================================
// Words' meanings: the synonyms of the packs that are on
// ============================================================
/** What the packs that are on make of a word. */
export interface Lexicon {
  /** A word as the entries use it: its synonym list's first word, or itself. */
  canon(w: string): string;
  /** Synonyms of more than one word ("hit points"): a sentence's run of them is one word. */
  multi: { words: string[]; to: string }[];
}

/** The lexicon of some synonym lists (a word in two lists: the first list's). */
export function makeLexicon(lists: string[][]): Lexicon {
  const map = new Map<string, string>();
  const multi: { words: string[]; to: string }[] = [];
  for (const list of lists) {
    if (!Array.isArray(list) || list.length < 2) continue;
    const first = normalize(String(list[0]).trim());
    for (const item of list) {
      const n = normalize(String(item).trim());
      if (!n) continue;
      if (/\s/.test(n)) { multi.push({ words: n.split(/\s+/), to: first }); continue; }
      if (!map.has(n)) map.set(n, first);
    }
  }
  // (a list's first word that's in an earlier list: it means what that list says -- followed a few steps at most)
  const canon = (w: string) => {
    let x = w;
    for (let i = 0; i < 4; i++) { const y = map.get(x); if (y === undefined || y === x) break; x = y; }
    return x;
  };
  multi.sort((a, b) => b.words.length - a.words.length);
  return { canon, multi };
}

// ============================================================
// Phrases, read
// ============================================================
/** A word of a phrase: as written, and its meaning and its singular's meaning (two words are the same when either agrees). */
export interface CWord { t: 'word'; w: string; k: string; ks: string; self: boolean; other: boolean }
export interface CSlot { t: 'slot'; name: string; slot: Slot }
export interface COpt { t: 'opt'; seq: CNode[] }
/** (a | b | c): `self` when one choice is just "it" / "this"…; `other[i]` when choice i means the thing touched. */
export interface CAlt { t: 'alt'; options: CNode[][]; self: boolean; other: boolean[] }
export type CNode = CWord | CSlot | COpt | CAlt;

/** What an entry is to a sentence (the top of this file). */
export type EntryKind = 'event' | 'action' | 'cond' | 'else' | 'behaviour' | 'op' | 'command' | 'editcmd';

/** An entry, read. */
export interface CEntry {
  id: string;
  e: WordEntry;
  kind: EntryKind;
  slots: Record<string, Slot>;
  phrases: CPhrase[];
  /** How it's said back (its `says`, or its first phrase), read. */
  says: PNode[] | null;
  /** A custom command's mechanic. */
  cmd?: MechanicDef;
  /** Its place among all the entries (an earlier pack's first). */
  order: number;
}

/** A phrase, read. */
export interface CPhrase {
  entry: CEntry;
  seq: CNode[];
  /** The words it may start with (their meanings). */
  first: Set<string>;
  /** It may start with a slot, or a word a name may stand for: tried at every word. */
  anyStart: boolean;
  /** Groups of words, each of which the sentence must have one of (the words it can't be said without). */
  need: string[][];
  /** The slots it uses. */
  slotNames: string[];
}

/** Words in a choice that make it "the thing touched" (destroy (the thing touched|other)). */
const OTHER_MARKS = new Set(['other', 'touched', 'touching', 'collided', 'bumped']);
const isOtherOption = (o: CNode[]) => {
  const ws = o.filter((n): n is CWord => n.t === 'word').map((n) => n.w);
  return ws.some((w) => OTHER_MARKS.has(w)) || (ws.includes('hit') && ws.some((w) => w === 'what' || w === 'thing' || w === 'one'));
};

function cword(w: string, lex: Lexicon): CWord {
  return { t: 'word', w, k: lex.canon(w), ks: lex.canon(singular(w)), self: SELF_WORDS.has(w), other: w === 'other' };
}

/** A phrase's parts with each word's meaning (contractions said out, as a sentence's are: say/tokens.ts). */
function compileSeq(seq: PNode[], lex: Lexicon, slots: Record<string, Slot>): CNode[] {
  const out: CNode[] = [];
  for (const n of seq) {
    if (n.t === 'word') for (const part of splitWords(n.w)) out.push(cword(part, lex));
    else if (n.t === 'slot') out.push({ t: 'slot', name: n.name, slot: slots[n.name] ?? { role: 'text' } });
    else if (n.t === 'opt') out.push({ t: 'opt', seq: compileSeq(n.seq, lex, slots) });
    else {
      const options = n.options.map((o) => compileSeq(o, lex, slots));
      out.push({
        t: 'alt', options,
        self: options.some((o) => o.length === 1 && o[0].t === 'word' && o[0].self),
        other: options.map(isOtherOption),
      });
    }
  }
  return out;
}

/** The words a phrase may start with; whether a slot or a stand-in name may start it; whether it can be empty. */
function firsts(seq: CNode[], acc: { keys: Set<string>; any: boolean }): boolean {
  for (const n of seq) {
    if (n.t === 'word') { acc.keys.add(n.k); acc.keys.add(n.ks); if (n.self || n.other) acc.any = true; return false; }
    if (n.t === 'slot') { acc.any = true; return false; }
    if (n.t === 'opt') { firsts(n.seq, acc); continue; }
    let empty = false;
    for (const o of n.options) if (firsts(o, acc)) empty = true;
    if (n.self || n.other.some(Boolean)) acc.any = true;
    if (!empty) return false;
  }
  return true;
}

/** The words a phrase can't be said without (groups: one of each), fillers and stand-in words left out. */
function needs(seq: CNode[], out: string[][]) {
  for (const n of seq) {
    if (n.t === 'word') { if (!FILLER.has(n.w) && !n.self && !n.other) out.push([n.k, n.ks]); }
    else if (n.t === 'alt') {
      if (n.self || n.other.some(Boolean)) continue;
      const groups = n.options.map((o) => { const g: string[][] = []; needs(o, g); return g; });
      if (groups.every((g) => g.length)) out.push([...new Set(groups.flatMap((g) => g[0]))]);
    }
  }
}

/**
 * The index's keys for a phrase: words of which EVERY way of saying it has one -- its rarest such word (a word that
 * isn't a filler), or the choices of one of its (a|b) all of whose ways have words, or failing those a filler it can't
 * be said without ("(go|move) to {room}" is found by go or move). Empty: it can be said with no word of its own that
 * must be there (only stand-ins and slots): it's tried with every sentence.
 */
function anchors(seq: CNode[]): Set<string> {
  let best: Set<string> | null = null;
  let bestFiller = true;
  const consider = (keys: Set<string>, filler: boolean) => {
    if (!keys.size) return;
    if (!best || (bestFiller && !filler) || (filler === bestFiller && keys.size < best.size)) { best = keys; bestFiller = filler; }
  };
  for (const n of seq) {
    if (n.t === 'word') { if (!n.self && !n.other) consider(new Set([n.k, n.ks, n.w]), FILLER.has(n.w)); }
    else if (n.t === 'alt') {
      if (n.self || n.other.some(Boolean)) continue;
      const each = n.options.map((o) => anchors(o));
      if (each.every((x) => x.size)) {
        const all = new Set<string>();
        let filler = false;
        n.options.forEach((o, i) => { for (const k of each[i]) all.add(k); if (o.some((x) => x.t === 'word' && FILLER.has(x.w))) filler = true; });
        consider(all, filler);
      }
    }
  }
  return best ?? new Set();
}

// ============================================================
// Entries
// ============================================================
/** Blocks that are part of a section's shape: said, each is the block itself (the parser makes an If's own). */
const SHAPE_BLOCKS = new Set(['endIf', 'endForEach', 'forEach', 'forEachTouching', 'nextItem']);
/** A guard: an "Only continue if…" block (said, it's made an If: say/conditions.ts). */
export const isGuard = (id: string) => (/^if[A-Z]/.test(id) && !IF_OPENERS.includes(id)) || id === 'capCopies';

function kindOf(e: WordEntry, cmd?: MechanicDef): EntryKind | null {
  const t = e.target;
  if (t.kind === 'event') return 'event';
  if (t.kind === 'behaviour') return 'behaviour';
  if (t.kind === 'op') return 'op';
  if (t.kind === 'command') return cmd?.command?.editor ? 'editcmd' : 'command';
  if (SHAPE_BLOCKS.has(t.id)) return 'action';
  if (t.id === 'elseThen') return 'else';
  return IF_OPENERS.includes(t.id) || isGuard(t.id) ? 'cond' : 'action';
}

function compileEntry(e: WordEntry, lex: Lexicon, order: number, cmd?: MechanicDef): CEntry | null {
  const kind = kindOf(e, cmd);
  if (!kind || !Array.isArray(e.phrases)) return null;
  const slots = e.slots ?? {};
  const entry: CEntry = { id: e.id, e, kind, slots, phrases: [], says: null, order };
  if (cmd) entry.cmd = cmd;
  const saysRead = e.says ? parsePhrase(e.says) : null;
  for (const text of e.phrases) {
    const r = parsePhrase(String(text ?? ''));
    if (!r.ok) continue;
    if (!entry.says && !saysRead?.ok) entry.says = r.seq;
    const seq = compileSeq(r.seq, lex, slots);
    const acc = { keys: new Set<string>(), any: false };
    firsts(seq, acc);
    const need: string[][] = [];
    needs(seq, need);
    entry.phrases.push({ entry, seq, first: acc.keys, anyStart: acc.any, need, slotNames: phraseSlots(r.seq) });
  }
  if (saysRead?.ok) entry.says = saysRead.seq;
  return entry.phrases.length ? entry : null;
}

/** A command's slot role, from its parameter's kind (MechanicParam.role first). */
const ROLE_OF_KIND: Record<MechanicParamKind, Role> = {
  number: 'number', text: 'text', bool: 'text', choice: 'text', node: 'node', var: 'var', sound: 'sound', room: 'room',
  key: 'key', color: 'color', table: 'table', emoji: 'emoji',
};

/** 💬 A custom Say it command as a word entry: its phrases, a slot for each parameter they name. */
export function commandEntry(def: MechanicDef): WordEntry | null {
  const cmd = def.command;
  if (!cmd || cmd.on === false || !Array.isArray(cmd.phrases) || !cmd.phrases.length) return null;
  const slots: Record<string, Slot> = {};
  for (const ph of cmd.phrases) {
    const r = parsePhrase(String(ph ?? ''));
    if (!r.ok) continue;
    for (const name of phraseSlots(r.seq)) {
      const p = def.params.find((x) => x.key === name);
      if (p) slots[name] = { role: p.role ?? ROLE_OF_KIND[p.kind] ?? 'text', default: p.default };
    }
  }
  const safe = String(def.id).replace(/[^A-Za-z0-9_.-]/g, '-') || 'command';
  return { id: `cmd/command/${safe}/1`, target: { kind: 'command', id: def.id }, phrases: cmd.phrases.slice(), slots };
}

// ============================================================
// A set of packs, read and indexed (kept until the set changes)
// ============================================================
/** The packs and commands that are on, ready to read sentences with. */
export interface CSet {
  lex: Lexicon;
  entries: CEntry[];
  /** A word's meaning → the phrases that use it. */
  index: Map<string, CPhrase[]>;
  /** Phrases with no word of their own to find them by (only fillers and stand-ins): always tried. */
  loose: CPhrase[];
  /** How long reading it took (ms). */
  ms: number;
}

const ids = new WeakMap<object, number>();
let nextUid = 1;
const uid = (x: object) => { let n = ids.get(x); if (!n) { n = nextUid++; ids.set(x, n); } return n; };
/** The sets read lately (a few: the packs that are on seldom change). */
const SETS = new Map<string, CSet>();
const SETS_KEPT = 6;

/** 📚 The packs (and custom commands) that are on, read and indexed -- from the store when the same set was read before. */
export function compileSet(packs: VocabPack[], commands: MechanicDef[] = []): CSet {
  const on = commands.filter((d) => d && d.command && d.command.on !== false);
  const key = `${packs.map((p) => `${uid(p)}:${p.version}:${p.entries?.length ?? 0}`).join('|')}#${on.map((d) => `${uid(d)}:${d.version}`).join('|')}`;
  const had = SETS.get(key);
  if (had) { SETS.delete(key); SETS.set(key, had); return had; }
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const lex = makeLexicon(packs.flatMap((p) => p.synonyms ?? []));
  const entries: CEntry[] = [];
  let order = 0;
  for (const pack of packs) for (const e of pack.entries ?? []) {
    const c = e && compileEntry(e, lex, order++);
    if (c) entries.push(c);
  }
  for (const def of on) {
    const e = commandEntry(def);
    const c = e && compileEntry(e, lex, order++, def);
    if (c) entries.push(c);
  }
  const index = new Map<string, CPhrase[]>();
  const loose: CPhrase[] = [];
  for (const entry of entries) for (const ph of entry.phrases) {
    const keys = anchors(ph.seq);
    if (!keys.size) { loose.push(ph); continue; }
    for (const k of keys) { let list = index.get(k); if (!list) { list = []; index.set(k, list); } list.push(ph); }
  }
  const set: CSet = { lex, entries, index, loose, ms: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0 };
  SETS.set(key, set);
  while (SETS.size > SETS_KEPT) SETS.delete(SETS.keys().next().value as string);
  return set;
}

/** The phrases a sentence could be, by its words: every phrase that has one of them and none it can't be said without. */
export function candidates(set: CSet, keys: Set<string>): CPhrase[] {
  const seen = new Set<CPhrase>();
  const out: CPhrase[] = [];
  const consider = (ph: CPhrase) => {
    if (seen.has(ph)) return;
    seen.add(ph);
    if (ph.need.every((g) => g.some((k) => keys.has(k)))) out.push(ph);
  };
  for (const k of keys) for (const ph of set.index.get(k) ?? []) consider(ph);
  for (const ph of set.loose) consider(ph);
  return out;
}
