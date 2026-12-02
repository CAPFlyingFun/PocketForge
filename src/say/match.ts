// say/match.ts
// ------------------------------------------------------------
// 💬 A PHRASE AGAINST A SENTENCE: every way a phrase (say/compile.ts) can be said starting at a word of the sentence --
// where it ends, what each {slot} was filled with (say/roles.ts), and who it's about.
//   • a word matches a sentence's word when either's meaning agrees (synonyms; a plural is its singular);
//   • FILLER words ("the", "a", "please"…) the phrase hasn't got are stepped past (never across a comma);
//   • [optional words] may be there or not; (a|b) is any one of them;
//   • "it", "this", "me"… in a phrase are the node it's about: any of those words fits there, and so does a NODE'S
//     NAME -- "make the rock draggable" is "make it draggable" said about the Rock (a SELF place);
//   • a choice that means the thing touched ("(the thing touched|other)") fits "it" and a node's name too -- "when the
//     ship touches a rock, destroy the rock" -- whether that's right is the parser's to check (an OTHER place);
//   • an event's or a condition's phrase that starts "when" / "if"… may have its subject said next ("when the SHIP is
//     tapped": the event is the Ship's).
// Pure: it only reads.
// ------------------------------------------------------------
import type { CNode, CPhrase, CWord } from './compile';
import { FAR_PRONOUNS, INTRODUCERS, PRONOUNS, isFiller, type Tok } from './tokens';
import { nodeRefs, readRefs, readRole, type Read, type ReadCx, type Ref } from './roles';

/** A slot's value, and where in the sentence it was said. */
export interface Fill { read: Read; from: number }
/** A SELF place in the phrase ("it"), and what the sentence said there: one of those words, or a node's name. */
export interface SelfRef { via: 'word' | 'node'; ref?: Ref; from: number; to: number }
/** An OTHER place (the thing touched), and what was said there: its own words, "it", or a node's name. */
export interface OtherRef { via: 'lit' | 'pron' | 'node'; ref?: Ref; from: number; to: number }

/** One way a phrase is said in the sentence. */
export interface Hit {
  phrase: CPhrase;
  from: number;
  to: number;
  fills: Record<string, Fill>;
  /** The phrase's own words matched (and words a slot read that mean something: a unit). */
  lit: number;
  /** Guesses its slots made. */
  guess: number;
  /** Sentence words taken as plain text. */
  text: number;
  /** Fillers stepped past inside it. */
  skipped: number;
  selfs: SelfRef[];
  others: OtherRef[];
  /** A subject said after its first word ("when the ship is tapped"). */
  subject: Ref | null;
}

interface St {
  pos: number;
  fills: Record<string, Fill>;
  lit: number;
  guess: number;
  text: number;
  skipped: number;
  selfs: SelfRef[];
  others: OtherRef[];
  subject: Ref | null;
  /** Something of the phrase is matched (fillers may be stepped past from then on). */
  started: boolean;
}

/** The most ways one phrase is tried from one word (a long run of text is many). */
const MOST = 48;
/** The most fillers stepped past in a row. */
const SKIP = 3;
/** Subject introducers ("when the ship…", "if the player…"). */
const SUBJECT_AFTER = new Set(['when', 'whenever', 'if', 'once', 'while', 'unless', 'as']);

/** Whether a sentence's word is a phrase's word. */
export function sameTok(t: Tok | undefined, n: CWord): boolean {
  if (!t || t.kind === 'quote' || t.kind === 'code' || t.kind === 'comma') return false;
  return t.w === n.w || t.k === n.k || t.ks === n.ks;
}

const refOf = (r: Read) => (r.v as { r: 'ref'; ref: Ref }).ref;

/** 🔎 Every way a phrase is said starting at word `at` (its first part at that very word). */
export function matchPhrase(ph: CPhrase, cx: ReadCx, at: number): Hit[] {
  const toks = cx.toks;
  const results: St[] = [];
  const seen = new Set<string>();
  // (an event's subject is the node it's on; a condition's is part of what it asks -- its own slots read it)
  const subjects = ph.entry.kind === 'event';
  let firstWord = true;

  /** The places a part may start: here, then past fillers (once something is matched). */
  const starts = (st: St): number[] => {
    const out = [st.pos];
    if (!st.started) return out;
    for (let p = st.pos; p < toks.length && p - st.pos < SKIP && isFiller(toks[p]); p++) out.push(p + 1);
    return out;
  };

  const done = (st: St) => {
    if (results.length >= MOST || !st.started) return;
    const key = `${st.pos}|${Object.entries(st.fills).map(([k, f]) => `${k}:${f.from}-${f.read.end}:${JSON.stringify(f.read.v)}`).join(',')}|${st.selfs.map((s) => `${s.via}${s.from}`).join(',')}|${st.others.map((o) => `${o.via}${o.from}`).join(',')}|${st.subject ? JSON.stringify(st.subject.t === 'node' ? st.subject.node.id : st.subject.t) : ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push(st);
  };

  const m = (seq: CNode[], k: number, st: St, cont: (s: St) => void): void => {
    if (results.length >= MOST) return;
    if (k === seq.length) { cont(st); return; }
    const n = seq[k];
    const next = (s: St) => m(seq, k + 1, s, cont);
    if (n.t === 'word') { word(n, st, next); return; }
    if (n.t === 'slot') {
      // (a text slot starts right where it is: "the end" is the message's, and "to" in "rename Ship to Hero" the phrase's)
      for (const p of n.slot.role === 'text' ? [st.pos] : starts(st)) {
        for (const r of readRole(n.slot.role, cx, p)) {
          next({
            ...st, pos: r.end, started: true, skipped: st.skipped + (p - st.pos), fills: { ...st.fills, [n.name]: { read: r, from: p } },
            lit: st.lit + (r.lit ?? 0), guess: st.guess + (r.guess ?? 0), text: st.text + (r.text ?? 0),
          });
        }
      }
      return;
    }
    if (n.t === 'opt') { m(n.seq, 0, st, next); next(st); return; }
    // ( a | b | c )
    n.options.forEach((o, i) => {
      if (n.other[i]) m(o, 0, st, (s) => next({ ...s, others: [...s.others, { via: 'lit', from: st.pos, to: s.pos }] }));
      else m(o, 0, st, next);
    });
    if (n.self) standIn(st, 'self', next);
    if (n.other.some(Boolean)) standIn(st, 'other', next);
  };

  /** A node's name (or, for the thing touched, "it") standing in a SELF or an OTHER place. */
  const standIn = (st: St, as: 'self' | 'other', next: (s: St) => void) => {
    for (const p of starts(st)) {
      const t = toks[p];
      if (as === 'other' && t && t.kind === 'word' && FAR_PRONOUNS.has(t.w)) {
        next({ ...st, pos: p + 1, started: true, skipped: st.skipped + (p - st.pos), lit: st.lit + 1, others: [...st.others, { via: 'pron', from: p, to: p + 1 }] });
      }
      for (const r of nodeRefs(cx, p)) {
        const ref = refOf(r);
        // (a name standing in is read as a {node} slot reads it: not one of the phrase's own words)
        if (as === 'self') next({ ...st, pos: r.end, started: true, skipped: st.skipped + (p - st.pos), selfs: [...st.selfs, { via: 'node', ref, from: p, to: r.end }] });
        else next({ ...st, pos: r.end, started: true, skipped: st.skipped + (p - st.pos), others: [...st.others, { via: 'node', ref, from: p, to: r.end }] });
      }
    }
  };

  const word = (n: CWord, st: St, next: (s: St) => void) => {
    const isFirst = firstWord && !st.started;
    for (const p of starts(st)) {
      const t = toks[p];
      if (!t) break;
      if (n.self) {
        // any word for the node it's about ("this" where the phrase says "it")
        if (t.kind === 'word' && PRONOUNS.has(t.w) && !(t.w === 'that' && n.w !== 'that')) {
          next({ ...st, pos: p + 1, started: true, skipped: st.skipped + (p - st.pos), lit: st.lit + 1, selfs: [...st.selfs, { via: 'word', from: p, to: p + 1 }] });
        }
      } else if (sameTok(t, n)) {
        const s2: St = { ...st, pos: p + 1, started: true, skipped: st.skipped + (p - st.pos), lit: st.lit + 1 };
        if (n.other) s2.others = [...st.others, { via: 'lit', from: p, to: p + 1 }];
        next(s2);
        // "when the ship is tapped": its subject, said after its first word
        if (isFirst && subjects && SUBJECT_AFTER.has(n.w)) {
          firstWord = false;
          for (const q of [p + 1, ...(isFiller(toks[p + 1]) ? [p + 2] : [])]) {
            for (const r of readRefs(cx, q)) {
              const ref = refOf(r);
              if (ref.t === 'other' || ref.t === 'global') continue;
              next({ ...s2, pos: r.end, subject: ref, lit: s2.lit + 1 });
            }
          }
        }
      }
    }
    if (n.self) standIn(st, 'self', next);
    if (n.other) standIn(st, 'other', next);
  };

  const start: St = { pos: at, fills: {}, lit: 0, guess: 0, text: 0, skipped: 0, selfs: [], others: [], subject: null, started: false };
  m(ph.seq, 0, start, done);
  return results.map((st) => ({
    phrase: ph, from: at, to: st.pos, fills: st.fills, lit: st.lit, guess: st.guess, text: st.text, skipped: st.skipped,
    selfs: st.selfs, others: st.others, subject: st.subject,
  }));
}

/** The words a phrase could start at in a sentence (a sentence's words, by their meanings). */
export function startsOf(ph: CPhrase, toks: Tok[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (ph.anyStart || ph.first.has(t.k) || ph.first.has(t.ks) || ph.first.has(t.w)) out.push(i);
  }
  return out;
}
/** (an introducer word: its subject may follow it) */
export const isIntroducer = (w: string) => INTRODUCERS.has(w);
