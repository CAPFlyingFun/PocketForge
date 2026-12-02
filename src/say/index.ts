// say/index.ts
// ------------------------------------------------------------
// 💬 SAY IT 2: a sentence in, typed blocks and editor changes out -- with no AI (say/types.ts SayApi). How it reads:
//
//  1. WORDS (say/tokens.ts): the text in words and sentences; each word given the meaning the packs that are on give it
//     (a synonym list's first word: "health" is "hp", both ways), and its singular's ("rocks" is "rock").
//  2. PIECES: everything in the sentence that could mean something --
//       • every phrase of the packs' entries (and the custom commands that are on) that the sentence has the words for
//         (say/compile.ts finds them by an index built once per set of packs), matched at every word it could start
//         at, its slots read by their roles from the sentence and the game's own names (say/match.ts, say/roles.ts);
//       • conditions -- "if hp is below 1", "if near a rock", "while space is held" -- by the parser's own grammar
//         (say/conditions.ts), and "otherwise";
//       • relative changes -- "make the ship twice as fast", "50% faster", "half the size" (say/relative.ts).
//  3. THE BEST WAYS TO COVER THE SENTENCE with pieces that don't overlap (a few best kept at each word): a word no piece
//     uses is MISSED -- unless it's a filler ("the", "please", "and", a comma), which never counts. Ways are ranked by
//     the words they miss, then the guesses they make, then the slots left to defaults, then how many of their
//     phrases' own words they matched (the more specific first).
//  4. WHAT A WAY MEANS (the shape of the sentence):
//       • its EVENT clause ("when this is tapped", "every 2 seconds", "when the ship touches a rock"), before or after
//         what's done ("destroy it when it's tapped"); a second event in one sentence starts a second part;
//       • WHICH NODE: the one named as the subject ("when the SHIP touches…", or standing for "it": "make the ROCK
//         red"), else the one picked (Here.node -- in the assistant, the one last talked about); none at all: asked;
//       • WHICH EVENT: the one said, else the one before it in the same text, else the one open (Here.event), else
//         "when hp is below 1" is every frame, else ASKED ("When should it happen?") -- never assumed;
//       • CONDITIONS make an If section (ifThen / ifNearThen / ifDistThen … Else … End if) holding what's done -- after
//         the condition ("if hp is below 1 destroy me and play pop") or before it ("destroy me if hp is below 1");
//         "otherwise" is its Else; never an "Only continue if" guard (the blocks go at the END of an event that may
//         have blocks already);
//       • "the rock" (or "it") said where the thing touched is meant, while touching a Rock (or inside "if near a rock"),
//         is `other`; said about something else, that way of reading doesn't hold;
//       • EDITOR CHANGES (ops) stand alone: one said with "when…" or "if…" doesn't hold.
//     Several sentences (". " / "; ") are read in turn: one with no event of its own carries on the one before it.
//  5. THE ANSWER: up to `max` readings, best first, each different. When the same words make an editor change AND game
//     logic ("make the rock red"), Here says which comes first (the room: the editor; the events view: the logic) and
//     the assistant ASKS. When a node is unclear ("the ship": Red Ship or Blue Ship) or no event can be told, it ASKS,
//     each option a whole reading. Nothing caught: "none", with the words and a hint. A relative change on a node with
//     nothing speed-like: "none", saying so.
// Every reading's changes (readingOps) pass the operations layer's own check on the project it was read for.
// Pure: it reads the project and never changes it.
// ------------------------------------------------------------
import type { Action } from '../types';
import type { EventRef, Op } from '../ops/types';
import type { VocabPack } from '../words/types';
import type { Here, SayAnswer, SayApi, SayIntent, SayOptions, SayReading } from './types';
import { checkOps } from '../ops';
import { BLOCK_MAP } from '../blocks';
import { isFree, singular, tokenize, type Tok } from './tokens';
import { candidates, compileSet, isGuard, type CEntry, type CSet, type Lexicon } from './compile';
import { matchPhrase, startsOf, type Hit } from './match';
import { negate, readConditions, type CondRead } from './conditions';
import { readRelative, type RelRead } from './relative';
import { sayWorldOf, type NodeInfo, type SayWorld } from './world';
import { Bad, Hole, buildBlock, buildCommand, buildEdit, buildEvent, choose, eventSaid, nodeOfRef, oneNode, renderCond, type Clause, type Env } from './build';
import type { ReadCx, Ref } from './roles';

export { sayWorldOf, type SayWorld } from './world';
export { compileSet } from './compile';

// ============================================================
// Pieces of a sentence
// ============================================================
/** A piece of a sentence: what it is, which words it covers, and what it is made of. */
interface Item {
  id: number;
  kind: 'event' | 'action' | 'cond' | 'else' | 'edit';
  from: number;
  to: number;
  lit: number;
  guess: number;
  text: number;
  /** Fillers stepped past inside it (a word read as something counts over one stepped past). */
  skipped: number;
  defaults: number;
  entry?: CEntry;
  hit?: Hit;
  cond?: CondRead;
  rel?: RelRead;
  /** A condition's introducer: if, when, while, whenever, once. */
  intro?: string;
  /** "unless": the condition turned round. */
  neg?: boolean;
}

/** GAME TUNING: what each thing counts in ranking the ways of reading a sentence. */
const SCORE = { missed: 100, guess: 12, lit: 1, item: 0.3, text: 0.02, cover: 0.05, skip: 0.03, entry: 0.1, other: -0.5, empty: 3, tie: 1, alt: 1.5, whenCond: 1.5 };
/** How many ways of covering a sentence are kept at each word. */
const KEEP = 24;
/** The events offered when one can't be told. */
const WHEN_OPTIONS: EventRef[] = [{ type: 'create' }, { type: 'step' }, { type: 'tapSelf' }];
/** Introducers a pack's event phrase may be said after ("WHEN this is tapped" for a phrase "this is tapped"). */
const EVENT_INTROS = new Set(['when', 'whenever', 'once']);
const COND_INTROS = new Set(['if', 'when', 'whenever', 'while', 'once', 'unless']);

/** A sentence's words with the packs' meanings (and a run of words that's one synonym made one word). */
function keyed(sentence: Tok[], lex: Lexicon): Tok[] {
  let toks = sentence;
  if (lex.multi.length) {
    const out: Tok[] = [];
    for (let i = 0; i < toks.length; i++) {
      const m = lex.multi.find((x) => x.words.every((w, k) => toks[i + k]?.w === w));
      if (m) {
        const last = toks[i + m.words.length - 1];
        out.push({ ...toks[i], raw: toks.slice(i, i + m.words.length).map((t) => t.raw).join(' '), w: m.words.join(' '), k: m.to, ks: m.to, end: last.end, kind: 'word' });
        i += m.words.length - 1;
        continue;
      }
      out.push(toks[i]);
    }
    toks = out;
  }
  for (const t of toks) {
    if (t.kind === 'word' || t.kind === 'poss') { t.k = lex.canon(t.w); t.ks = lex.canon(singular(t.w)); }
    else { t.k = t.w; t.ks = t.w; }
  }
  return toks;
}

let nextItem = 1;
/** Every piece the sentence could be made of. */
function itemsOf(cx: ReadCx, set: CSet): Item[] {
  const toks = cx.toks;
  const items: Item[] = [];
  const keys = new Set<string>();
  for (const t of toks) { keys.add(t.k); keys.add(t.ks); keys.add(t.w); }
  for (const ph of candidates(set, keys)) {
    const entry = ph.entry;
    for (const at of startsOf(ph, toks)) {
      for (const hit of matchPhrase(ph, cx, at)) {
        const kind: Item['kind'] = entry.kind === 'event' ? 'event' : entry.kind === 'cond' ? 'cond' : entry.kind === 'else' ? 'else'
          : entry.kind === 'action' || entry.kind === 'command' ? 'action' : 'edit';
        const defaults = ph.slotNames.filter((s) => !hit.fills[s]).length;
        const base: Item = { id: nextItem++, kind, from: hit.from, to: hit.to, lit: hit.lit, guess: hit.guess, text: hit.text, skipped: hit.skipped, defaults, entry, hit };
        items.push(base);
        // ("when" / "if" said before a phrase that hasn't it: the event's or the condition's own word)
        const before = toks[hit.from - 1];
        if (before && before.kind === 'word') {
          if (kind === 'event' && EVENT_INTROS.has(before.w)) items.push({ ...base, id: nextItem++, from: hit.from - 1, lit: hit.lit + 1 });
          if (kind === 'cond' && COND_INTROS.has(before.w)) items.push({ ...base, id: nextItem++, from: hit.from - 1, lit: hit.lit + 1, intro: before.w === 'unless' ? 'if' : before.w, neg: before.w === 'unless' });
        }
      }
    }
  }
  for (let p = 0; p < toks.length; p++) {
    // ("when …" / "while …" is first of all an event: a condition said so gives way to an event that reads the same words)
    for (const c of readConditions(cx, p)) items.push({ id: nextItem++, kind: 'cond', from: p, to: c.end, lit: c.lit - (c.intro === 'if' ? 0 : SCORE.whenCond), guess: c.guess, text: 0, skipped: 0, defaults: 0, cond: c, intro: c.intro });
    for (const r of readRelative(cx, p)) items.push({ id: nextItem++, kind: 'edit', from: p, to: r.end, lit: r.lit, guess: 0, text: 0, skipped: 0, defaults: 0, rel: r });
    // "otherwise", "else", "or else", "if not" (then a comma or "then")
    const w = (i: number) => (toks[i]?.kind === 'word' ? toks[i].w : '');
    if (w(p) === 'otherwise' || w(p) === 'else') items.push({ id: nextItem++, kind: 'else', from: p, to: p + 1, lit: 1, guess: 0, text: 0, skipped: 0, defaults: 0 });
    if (w(p) === 'or' && w(p + 1) === 'else') items.push({ id: nextItem++, kind: 'else', from: p, to: p + 2, lit: 2, guess: 0, text: 0, skipped: 0, defaults: 0 });
    if (w(p) === 'if' && w(p + 1) === 'not' && (toks[p + 2]?.kind === 'comma' || w(p + 2) === 'then' || p + 2 >= toks.length)) items.push({ id: nextItem++, kind: 'else', from: p, to: p + 2, lit: 2, guess: 0, text: 0, skipped: 0, defaults: 0 });
  }
  return items.filter((it) => it.to > it.from);
}

// ============================================================
// The best ways to cover a sentence
// ============================================================
interface Path {
  score: number;
  items: Item[];
  missed: number[];
  guess: number;
  defaults: number;
  sig: string;
}
/** (a slot left to its default counts against how sure a reading is, not its rank: two phrases of one entry pick the
 *  same defaults whether or not they could have said them; a word a piece takes counts a little over one stepped past:
 *  "say Hello there" is all of it, not "Hello") */
const scoreOf = (it: Item) => SCORE.lit * it.lit - SCORE.guess * it.guess - SCORE.item - SCORE.text * it.text - SCORE.skip * it.skipped + SCORE.cover * (it.to - it.from) + (it.entry ? SCORE.entry : 0);

/** The few best ways to cover a sentence's words with pieces (a word no piece takes: missed, unless it's free). */
function bestPaths(toks: Tok[], items: Item[]): Path[] {
  const n = toks.length;
  const byStart: Item[][] = toks.map(() => []);
  for (const it of items) if (it.from < n) byStart[it.from].push(it);
  const best: Path[][] = Array.from({ length: n + 1 }, () => []);
  const add = (list: Path[], p: Path) => {
    if (list.some((q) => q.sig === p.sig)) return;
    list.push(p);
    if (list.length > KEEP * 2) { list.sort((a, b) => b.score - a.score); list.length = KEEP; }
  };
  best[0].push({ score: 0, items: [], missed: [], guess: 0, defaults: 0, sig: '' });
  for (let i = 0; i < n; i++) {
    const here = best[i];
    if (!here.length) continue;
    here.sort((a, b) => b.score - a.score);
    if (here.length > KEEP) here.length = KEEP;
    const t = toks[i];
    const free = isFree(t);
    for (const p of here) {
      add(best[i + 1], free
        ? { ...p, sig: `${p.sig}.` }
        : { ...p, missed: [...p.missed, i], score: p.score - SCORE.missed, sig: `${p.sig}x${i}` });
      for (const it of byStart[i]) {
        add(best[it.to], { score: p.score + scoreOf(it), items: [...p.items, it], missed: p.missed, guess: p.guess + it.guess, defaults: p.defaults + it.defaults, sig: `${p.sig}|${it.id}` });
      }
    }
  }
  return best[n].sort((a, b) => b.score - a.score).slice(0, KEEP);
}

// ============================================================
// What a way of reading means
// ============================================================
interface Group { event?: Item; items: Item[] }
/** A sentence's pieces in parts, each around its event (see the top: 4). */
function groupsOf(items: Item[]): Group[] {
  const groups: Group[] = [];
  let cur: Group & { at: number } = { items: [], at: -1 };
  for (const it of items) {
    if (it.kind !== 'event') { cur.items.push(it); continue; }
    if (!cur.event) { cur.event = it; cur.at = cur.items.length; continue; }
    if (cur.at === 0) { groups.push(cur); cur = { items: [], event: it, at: 0 }; continue; }
    const moved = cur.items.splice(cur.at);
    groups.push(cur);
    cur = { items: moved, event: it, at: moved.length };
  }
  groups.push(cur);
  return groups.filter((g) => g.event || g.items.length);
}

/** A reading worked out (before it's checked). */
interface Draft {
  intents: SayIntent[];
  said: string;
  used: string[];
  missed: string[];
  words: number;
  missedCount: number;
  guess: number;
  defaults: number;
  score: number;
  holes: { key: string; question: string; label: string; i: number }[];
  kind: 'edit' | 'logic' | 'mixed';
  pathKey: string;
  /** It has an If with nothing inside. */
  empty: boolean;
  /** How many pieces of the sentences it's read from. */
  pieces: number;
  /** It has an event with no blocks in it ("when it gets the message boom explode" read as one message, "boom explode"). */
  bare: boolean;
  nothing?: string;
}

interface Sentence { text: string; toks: Tok[]; path: Path }

/** The node "it" means when nothing in the sentence says (the one picked; in the assistant, the one last talked about). */
function baseNode(env: Env): NodeInfo | null {
  const h = env.here;
  const id = h.where === 'assistant' ? h.lastNode ?? h.node : h.node ?? h.lastNode;
  return id ? env.world.nodes.find((n) => n.id === id) ?? null : null;
}

/** A logic part being made: the node, its event, its blocks and how they're said. */
interface Part { node: NodeInfo; event: EventRef; evSaid: string; actions: Action[]; said: string[] }

/** 🧠 One way of reading the sentences, worked out (Hole: a question to ask first; Bad: it doesn't hold). */
function interpret(sents: Sentence[], env: Env, set: CSet): Draft {
  const intents: (SayIntent | Part)[] = [];
  const editSaid = new Map<number, string[]>();
  const used: string[] = [];
  let guess = 0;
  const note = { adjust: 0, empty: false };
  let nothing: string | undefined;
  let last: Part | null = null;
  const base = baseNode(env);
  const canon = set.lex.canon;
  const useEntry = (it: Item) => { if (it.entry && !used.includes(it.entry.id)) used.push(it.entry.id); };
  const ask = (key: string) => choose(env, key, 'Which node is it for?', env.world.nodes, (n) => n.name);

  sents.forEach((s, si) => {
    groupsOf(s.path.items).forEach((g, gi) => {
      const gk = `${si}.${gi}`;
      const edits = g.items.filter((i) => i.kind === 'edit');
      const logic = g.items.filter((i) => i.kind !== 'edit');
      if (edits.length && (g.event || logic.some((i) => i.kind === 'cond'))) throw new Bad('an editor change isn’t said with “when” or “if”');
      // ---- editor changes ----
      if (edits.length) {
        const ops: Op[] = [];
        const said: string[] = [];
        for (const it of edits) {
          const stand = it.hit?.selfs.find((x) => x.via === 'node')?.ref ?? null;
          const nodeFor = () => {
            if (stand) { const r = oneNode(stand, env, it.from); const n = r.t === 'node' || r.t === 'copy' ? r.node : null; if (n) return n; }
            return base ?? ask(`node@e${it.from}`);
          };
          const cl = { env, other: null, get node() { return nodeFor(); } } as Clause;
          const b = buildEdit(it.entry ?? null, it.hit ?? null, it.rel?.spec ?? null, cl, nodeFor);
          if ('nothing' in b) { nothing = b.nothing; continue; }
          ops.push(...b.ops);
          said.push(b.said);
          useEntry(it);
        }
        if (ops.length) { intents.push({ kind: 'edit', ops }); editSaid.set(intents.length - 1, said); }
      }
      if (!g.event && !logic.length) return;
      // ---- which node ----
      let node: NodeInfo | null = null;
      let named = false;
      const subjectRefs: { ref: Ref; at: number }[] = [];
      if (g.event?.hit) {
        if (g.event.hit.subject) subjectRefs.push({ ref: g.event.hit.subject, at: g.event.from });
        for (const x of g.event.hit.selfs) if (x.via === 'node' && x.ref) subjectRefs.push({ ref: x.ref, at: x.from });
      }
      for (const it of logic) for (const x of it.hit?.selfs ?? []) if (x.via === 'node' && x.ref) subjectRefs.push({ ref: x.ref, at: x.from });
      for (const sr of subjectRefs) {
        const r = oneNode(sr.ref, env, sr.at);
        if (r.t === 'self' || r.t === 'it') continue;
        const n = r.t === 'node' || r.t === 'copy' ? r.node : null;
        if (!n) throw new Bad('that can’t have events');
        if (node && n.id !== node.id) throw new Bad(`it’s about ${node.name} and ${n.name} at once`);
        node = n;
        named = true;
      }
      let carried = false;
      if (!node && !g.event && last) { node = last.node; carried = true; }
      if (!node) node = base ?? ask(`node@${gk}`);
      // ---- which event ----
      const cl: Clause = { env, node, other: null };
      let event: EventRef;
      if (g.event) { event = buildEvent(g.event.entry!, g.event.hit!, cl).event; useEntry(g.event); }
      else if (last && last.node.id === node.id && (carried || !named)) event = last.event;
      else if (env.here.event && base && node.id === base.id) event = { ...env.here.event };
      else if (logic.some((i) => i.kind === 'cond' && ['when', 'whenever', 'while', 'once'].includes(i.intro ?? ''))) { event = { type: 'step' }; guess += 1; }
      else event = choose(env, `event@${gk}`, 'When should it happen?', WHEN_OPTIONS, eventSaid);
      if (event.type === 'collision') cl.other = { node: env.world.nodes.find((n) => n.name === event.param) ?? null };
      // ---- its blocks ----
      const body = sections(logic, cl, canon, note, useEntry);
      const same = last && intents[intents.length - 1] === last && last.node.id === node.id && sameEvent(last.event, event);
      if (same && last) { last.actions.push(...body.actions); last.said.push(...body.said); }
      else {
        const part: Part = { node, event, evSaid: eventSaid(event), actions: body.actions, said: body.said };
        intents.push(part);
        last = part;
      }
    });
  });
  // ---- the reading ----
  const out: SayIntent[] = [];
  const said: string[] = [];
  intents.forEach((x, i) => {
    if ('kind' in x) { out.push(x); said.push(cap((editSaid.get(i) ?? []).join('; '))); return; }
    out.push({ kind: 'logic', node: x.node.id, event: x.event, actions: x.actions });
    said.push(`${x.node.name} · ${x.evSaid}: ${x.said.length ? joinSaid(x.said) : '(the event, with nothing in it yet)'}`);
  });
  const words = sents.reduce((t, s) => t + s.toks.filter((k) => !isFree(k)).length, 0);
  const missedIdx = sents.flatMap((s) => s.path.missed.map((i) => s.toks[i].raw));
  const kinds = new Set(out.map((x) => x.kind));
  return {
    intents: out,
    said: said.map((x) => (/[.!?]$/.test(x) ? x : `${x}.`)).join(' '),
    used,
    missed: missedIdx,
    words,
    missedCount: missedIdx.length,
    guess: sents.reduce((t, s) => t + s.path.guess, 0) + guess,
    defaults: sents.reduce((t, s) => t + s.path.defaults, 0),
    score: sents.reduce((t, s) => t + s.path.score, 0) + note.adjust - guess * SCORE.guess,
    empty: note.empty,
    pieces: sents.reduce((t, s) => t + s.path.items.length, 0),
    bare: out.some((x) => x.kind === 'logic' && !x.actions.length),
    holes: env.holes.slice(),
    kind: kinds.size === 1 ? (kinds.has('edit') ? 'edit' : 'logic') : 'mixed',
    pathKey: sents.map((s) => s.path.sig).join('/'),
    ...(nothing ? { nothing } : {}),
  };
}

const sameEvent = (a: EventRef, b: EventRef) => a.type === b.type && (a.param ?? '') === (b.param ?? '') && (a.nth ?? 0) === (b.nth ?? 0);
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** "a, b, then c". */
function joinSaid(parts: string[]): string {
  const p = parts.filter(Boolean);
  if (p.length <= 1) return p[0] ?? '';
  return `${p.slice(0, -1).join(', ')}, then ${p[p.length - 1]}`;
}

/** The blocks of a part: what's done, and its conditions as If sections (see the top: 4). */
function sections(items: Item[], cl: Clause, canon: (w: string) => string, note: { adjust: number; empty: boolean }, useEntry: (it: Item) => void): { actions: Action[]; said: string[] } {
  const actions: Action[] = [];
  const said: string[] = [];
  const act = (it: Item, c: Clause) => {
    if (it.kind === 'else' || it.kind === 'cond') throw new Bad('out of place');
    const entry = it.entry!, hit = it.hit!;
    // the thing touched: only where there is one, and the one said
    for (const o of hit.others) {
      if (o.via === 'lit') continue;
      if (!c.other) throw new Bad('there’s no thing touched here');
      if (o.via === 'node' && o.ref) {
        const r = oneNode(o.ref, c.env, o.from);
        const n = nodeOfRef(r, c);
        if (!n || !c.other.node || n.id !== c.other.node.id) throw new Bad('that isn’t the thing touched');
      }
      note.adjust += SCORE.other;
    }
    useEntry(it);
    if (entry.kind === 'command') { const b = buildCommand(entry, hit, c); actions.push(...b.actions); said.push(b.said); return; }
    const b = buildBlock(entry, hit, c, canon);
    actions.push(b.action);
    said.push(b.said);
  };
  const section = (cond: Item, then: Item[], els: Item[] | null) => {
    let spec = cond.cond ? cond.cond.spec : null;
    if (!spec) {
      const b = buildBlock(cond.entry!, cond.hit!, cl, canon);
      spec = { t: 'block', action: b.action, said: b.said };
      useEntry(cond);
    }
    if (cond.neg) spec = negate(spec);
    const r = renderCond(spec, cl, cond.from, !!els);
    const inner: Clause = { env: cl.env, node: cl.node, other: r.found ? { node: r.found } : cl.other };
    const before = said.length;
    actions.push(...r.opens);
    for (const it of then) act(it, inner);
    const thenSaid = said.splice(before);
    let elseSaid: string[] = [];
    if (els) {
      actions.push({ block: 'elseThen', args: {} });
      for (const it of els) act(it, cl);
      elseSaid = said.splice(before);
    }
    for (let k = 0; k < r.opens.length; k++) actions.push({ block: 'endIf', args: {} });
    if (!then.length && !els?.length) { note.adjust -= SCORE.empty; note.empty = true; }
    said.push(`if ${r.said}: ${thenSaid.length ? joinSaid(thenSaid) : '(nothing inside yet)'}${els ? `; otherwise ${elseSaid.length ? joinSaid(elseSaid) : 'nothing'}` : ''}`);
  };
  // said alone: "otherwise", "only continue if …", "end if" -- the block of that name itself (nothing to put inside)
  if (items.length === 1 && items[0].kind === 'else') {
    if (items[0].entry) useEntry(items[0]);
    return { actions: [{ block: 'elseThen', args: {} }], said: ['otherwise'] };
  }
  if (items.length === 1 && items[0].kind === 'cond' && items[0].entry && items[0].entry.e.target.kind === 'block' && isGuard(items[0].entry.e.target.id) && !items[0].intro) {
    const b = buildBlock(items[0].entry, items[0].hit!, cl, canon);
    useEntry(items[0]);
    return { actions: [b.action], said: [b.said] };
  }
  const run = (list: Item[]) => {
    if (!list.length) return;
    if (!list.some((i) => i.kind === 'cond')) {
      if (list.some((i) => i.kind === 'else')) throw new Bad('“otherwise” with no “if”');
      for (const it of list) act(it, cl);
      return;
    }
    if (list[0].kind === 'cond') {
      let i = 0;
      while (i < list.length) {
        const c = list[i++];
        if (c.kind !== 'cond') throw new Bad('out of place');
        const then: Item[] = [];
        let els: Item[] | null = null;
        while (i < list.length && list[i].kind !== 'cond') {
          if (list[i].kind === 'else') { if (els) throw new Bad('two “otherwise”s'); els = []; }
          else (els ?? then).push(list[i]);
          i++;
        }
        section(c, then, els);
      }
      return;
    }
    // what's done, then the condition: "destroy me if hp is below 1 (, otherwise …)"
    const ci = list.findIndex((i) => i.kind === 'cond');
    const before = list.slice(0, ci), after = list.slice(ci + 1);
    if (before.some((i) => i.kind === 'else')) throw new Bad('“otherwise” before its “if”');
    if (after[0]?.kind === 'else') {
      const els = after.slice(1);
      if (els.some((i) => i.kind !== 'action')) throw new Bad('out of place');
      section(list[ci], before, els);
      return;
    }
    section(list[ci], before, null);
    run(after);
  };
  run(items);
  return { actions, said };
}

// ============================================================
// The answer
// ============================================================
/** A hint of what it understands, in this game's own names. */
function hintFor(world: SayWorld): string {
  const node = world.nodes[0]?.name ?? 'Rock';
  const sound = world.sounds[0]?.name;
  return `Try one thing at a time, like “when this is tapped, add 1 to the score”${sound ? `, “play ${sound}”` : ''}, “if hp is below 1, destroy it”, “make ${node} red” or “make ${node} twice as fast”.`;
}

/** Every way of reading the text, worked out (holes branched into each choice). */
function drafts(sentences: { text: string; toks: Tok[]; paths: Path[] }[], world: SayWorld, here: Here, set: CSet, text: string): { list: Draft[]; bad: string[] } {
  const combos: Path[][] = [];
  const firsts = sentences.map((s) => s.paths[0]);
  combos.push(firsts);
  sentences.forEach((s, si) => {
    for (let j = 1; j < Math.min(s.paths.length, 12); j++) combos.push(firsts.map((p, k) => (k === si ? s.paths[j] : p)));
  });
  const list: Draft[] = [];
  const bad: string[] = [];
  for (const combo of combos) {
    const sents: Sentence[] = sentences.map((s, i) => ({ text: s.text, toks: s.toks, path: combo[i] }));
    const queue: Map<string, number>[] = [new Map()];
    let made = 0;
    while (queue.length && made < 12) {
      const assign = queue.shift()!;
      const env: Env = { world, here, text, assign, holes: [] };
      try {
        list.push(interpret(sents, env, set));
        made++;
      } catch (err) {
        if (err instanceof Hole) err.labels.forEach((_, i) => queue.push(new Map([...assign, [err.key, i]])));
        else if (err instanceof Bad) bad.push(err.why);
        else throw err;
      }
    }
  }
  return { list, bad };
}

/**
 * What a reading does, with the words of its text boxes left out: two readings that differ only in where a text slot
 * ended ("rename Ship to Hero" / "… to “to Hero”") are the same reading, and only the better is given.
 */
function shapeOf(intents: SayIntent[]): string {
  return JSON.stringify(intents.map((i) => i.kind === 'logic'
    ? [i.node, i.event, i.actions.map((a) => [a.block, Object.entries(a.args).filter(([k]) => BLOCK_MAP[a.block]?.params.find((q) => q.key === k)?.kind !== 'text').sort()])]
    : i.ops.map((o) => Object.entries(o).map(([k, v]) => (typeof v === 'string' && !['op', 'flag', 'key', 'id'].includes(k) ? [k, '…'] : [k, v])))));
}

/** Events that ring again and again: a node that makes more of itself in one runs away (or never starts). */
const AGAIN = new Set(['timer', 'step', 'stepBegin', 'stepEnd', 'alarm', 'keyHold', 'actionHold']);
/**
 * 🐇 A node told to make more of ITSELF over and over ("every 6 seconds create a Medkit", put on Medkit): with none
 * placed nothing ever comes, with one they double every 6 s (found playtesting). Said, and made unsure, so it's shown
 * before it's made: a spawner, or the node that should make them, is picked first.
 */
function selfSpawnWarned(r: SayReading, p: import('../types').Project): SayReading {
  for (const it of r.intents) {
    if (it.kind !== 'logic' || !AGAIN.has(it.event.type)) continue;
    const name = p.objects.find((o) => o.id === it.node)?.name;
    if (!name || !it.actions.some((a) => /^spawn/.test(a.block) && String(a.args.object ?? '') === name)) continue;
    return { ...r, sure: Math.min(r.sure, 0.5), said: `${r.said} ⚠️ ${name} would make more of itself: with none placed none come, with one they double. Pick the node that makes them (a spawner) first, then say it again.` };
  }
  return r;
}

/** A draft as a reading. */
function reading(d: Draft): SayReading {
  const sure = d.words ? ((d.words - d.missedCount) / d.words) * Math.pow(0.95, d.defaults) * Math.pow(0.85, d.guess) : 0;
  return { intents: d.intents, missed: d.missed, sure: Math.round(Math.max(0, Math.min(1, sure)) * 100) / 100, said: d.said, used: d.used };
}

/** Whether a draft's editor changes pass the operations layer's check (its reason when they don't). */
function refused(d: Draft, world: SayWorld, here: Here): string | null {
  const ops = d.intents.flatMap((x) => (x.kind === 'edit' ? x.ops : []));
  if (!ops.length) return null;
  const r = checkOps(world.project, ops, here.room ? { room: here.room } : {});
  return r.ok ? null : r.problem;
}

/** The most options a question offers (a phone's screen of them). */
const MOST_OPTIONS = 9;
/**
 * ❓ The question a reading needs answered first -- which node, when -- its options the readings each answer gives (the
 * same way of reading, each choice made), every node before every time when both are asked ("Which node? When…?").
 */
function question(d: Draft, found: Draft[], world: SayWorld, here: Here, evenOne = false): SayAnswer | null {
  const keys = d.holes.map((h) => h.key).join('|');
  const seen = new Set<string>();
  const options = found
    .filter((x) => x.pathKey === d.pathKey && x.holes.map((h) => h.key).join('|') === keys)
    .sort((a, b) => { for (let k = a.holes.length - 1; k >= 0; k--) { const c = a.holes[k].i - b.holes[k].i; if (c) return c; } return 0; })
    .filter((x) => { const k = JSON.stringify(x.intents); if (seen.has(k) || refused(x, world, here)) return false; seen.add(k); return true; })
    .slice(0, MOST_OPTIONS);
  if (options.length < (evenOne ? 1 : 2)) return null;
  const asked = [...new Set(d.holes.map((h) => h.question))].join(' ');
  return { kind: 'ask', question: asked, options: options.map((x) => ({ label: x.holes.map((h) => h.label).join(' · '), reading: reading(x) })) };
}

/** 💬 Read a sentence (or several): see the top of this file. */
export function say(text: string, p: import('../types').Project, packs: VocabPack[], opts: SayOptions = {}): SayAnswer {
  const here: Here = opts.here ?? { where: 'room' };
  const max = Math.max(1, Math.floor(opts.max ?? 3));
  const world = sayWorldOf(p);
  const set = compileSet(packs, opts.commands ?? []);
  const src = String(text ?? '');
  const sentences = tokenize(src).map((raw) => {
    const toks = keyed(raw, set.lex);
    const cx: ReadCx = { text: src, toks, world, lex: set.lex };
    return { text: src, toks, paths: bestPaths(toks, itemsOf(cx, set)) };
  }).filter((s) => s.toks.length && s.paths.length);
  const allMissed = sentences.flatMap((s) => s.toks.filter((t) => !isFree(t)).map((t) => t.raw));
  if (!sentences.length) return { kind: 'none', missed: [], hint: hintFor(world) };

  const { list, bad } = drafts(sentences, world, here, set, src);
  const found = list.filter((d) => d.intents.length || d.nothing);
  if (!found.length) return { kind: 'none', missed: allMissed, hint: bad.length && sentences.some((s) => s.paths[0].items.length) ? `${cap(bad[0])}. ${hintFor(world)}` : hintFor(world) };

  // best first: fewest words missed, fewest guesses, then the ranking's own score (more of the phrases' own words), then
  // fewest slots left to their defaults
  const order = (a: Draft, b: Draft) => a.missedCount - b.missedCount || a.guess - b.guess || (Math.abs(b.score - a.score) > 1e-6 ? b.score - a.score : 0) || a.defaults - b.defaults;
  found.sort(order);
  const top = found[0];
  // (equals: the same words, read about as well -- a reading stitched from more, smaller pieces isn't one)
  const peers = found.filter((d) => d.missedCount === top.missedCount && d.guess === top.guess && top.score - d.score <= SCORE.tie + 1e-6);
  const kindFirst: 'edit' | 'logic' | null = here.where === 'room' ? 'edit' : here.where === 'events' ? 'logic' : null;
  const hasEdit = peers.some((d) => d.kind === 'edit' && !d.nothing), hasLogic = peers.some((d) => d.kind === 'logic');
  // the assistant asks: an editor change, or game logic?
  if (hasEdit && hasLogic && here.where === 'assistant') {
    const e = peers.find((d) => d.kind === 'edit' && !d.nothing && !refused(d, world, here));
    const l = peers.find((d) => d.kind === 'logic');
    if (e && l) {
      return {
        kind: 'ask',
        question: 'Change it now in the editor, or in the game as it runs?',
        options: [
          { label: `🎨 Now, in the editor: ${e.said}`, reading: reading(e) },
          { label: `⚡ In the game: ${l.said}`, reading: reading(l) },
        ],
      };
    }
  }
  // among equals: whole readings before ones that need a question, then ones with something in each event before an
  // event left bare (a text slot that ran on over the blocks), then the fewest pieces (one phrase that reads the whole
  // sentence before two stitched together), then the kind Here prefers
  const rank = (d: Draft) => (d.holes.length ? 2 : 0) + (kindFirst && hasEdit && hasLogic && d.kind !== kindFirst ? 1 : 0);
  const ordered = [...peers.sort((a, b) => (a.holes.length ? 1 : 0) - (b.holes.length ? 1 : 0) || Number(a.bare) - Number(b.bare) || a.pieces - b.pieces || rank(a) - rank(b) || b.score - a.score), ...found.filter((d) => !peers.includes(d))];
  const first = ordered[0];
  if (first.nothing && !first.intents.length) return { kind: 'none', missed: [], hint: first.nothing };
  // a question first: which node, when
  if (first.holes.length) {
    const q = question(first, found, world, here);
    if (q) return q;
  }
  // the readings: whole ones, different from each other, whose changes the project takes
  const out: SayReading[] = [];
  const seen = new Set<string>();
  let why: string | null = null;
  for (const d of ordered) {
    if (out.length >= max) break;
    if (!d.intents.length || d.holes.length) continue;
    // (another reading of the same words -- never one that leaves out words the best one used, or guesses more: when
    // the best is refused, its reason is the answer)
    if (d.missedCount > first.missedCount || d.guess > first.guess) break;
    // (and only one about as good: not a far-fetched reading of the same words)
    if (out.length && first.score - d.score > SCORE.alt) continue;
    const k = shapeOf(d.intents);
    const uses = JSON.stringify([d.used, d.intents.map((i) => (i.kind === 'logic' ? [i.node, i.event.type, i.event.param ?? '', i.actions.map((a) => a.block)] : i.ops.map((o) => o.op)))]);
    if (seen.has(k) || seen.has(uses)) continue;
    // (an If with nothing in it is only the reading when there's no other)
    if (out.length && d.empty) continue;
    const no = refused(d, world, here);
    if (no) { why ??= no; continue; }
    seen.add(k);
    seen.add(uses);
    out.push(selfSpawnWarned(reading(d), p));
  }
  if (!out.length) {
    if (first.nothing) return { kind: 'none', missed: [], hint: first.nothing };
    // (only questions left: ask the first)
    const holed = ordered.find((d) => d.holes.length);
    const q = holed && question(holed, found, world, here, true);
    if (q) return q;
    // (refused: its words were understood -- the reason is what's said)
    return why ? { kind: 'none', missed: first.missed, hint: `${why} ${hintFor(world)}` } : { kind: 'none', missed: first.missed.length ? first.missed : allMissed, hint: hintFor(world) };
  }
  return { kind: 'readings', readings: out };
}

/** 🧾 A reading as the changes it makes: game logic is its event (made if the node hasn't it) and its blocks added at
 *  the end of it, in order; editor changes are their ops. */
export function readingOps(r: SayReading): Op[] {
  const ops: Op[] = [];
  for (const it of r.intents) {
    if (it.kind === 'logic') {
      ops.push({ op: 'event.ensure', node: { id: it.node }, event: { ...it.event } });
      for (const a of it.actions) ops.push({ op: 'block.add', node: { id: it.node }, event: { ...it.event }, block: a.block, args: { ...a.args } });
    } else ops.push(...(JSON.parse(JSON.stringify(it.ops)) as Op[]));
  }
  return ops;
}

/** 💬 Say it 2 (say/types.ts SayApi). */
export const SAY: SayApi = { say, readingOps };
