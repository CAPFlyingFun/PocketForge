// say/roles.ts
// ------------------------------------------------------------
// 💬 READING A SLOT'S VALUE FROM THE SENTENCE, by its role (words/types.ts Role). Each reader looks at the words from a
// place and says every way it could read them there (the longest first), how far each reaches, and what it shows
// back ("25", "the player's hp", "red (#ff0000)"). Nothing is guessed silently: a reading that had to guess (a
// variable the game hasn't got yet) says so (`guess`), and the parser counts it against how sure it is.
//   number   25, -3, 0.5, "twenty-five", "a hundred", "half", "a third", "twice"; code (random(1, 5), self.x + 10, a
//            variable: hp); "random 1 to 5"; with a % after it (map 'percent' makes 20% 0.2)
//   var      the game's variables by their words ("max hp" is maxHp) and the packs' synonyms ("health" is hp); whose:
//            "Player.hp", "the player's hp", "hp of Ship1", "global gold", "the game's gold", "the touched one's hp"
//   node     a node by its words (longest first), a placed copy's ID, "it" / "this" (the node it's about)
//   who      me / myself / this (me), it / them, the thing touched (other), the game (🌐 global), a node (every one),
//            a copy's ID (Ship1), "the nearest rock" / "the farthest" / "a random rock", the player
//   text     quoted, or the words up to the next part of the sentence ("show message game over")
//   sound / room / story / table / path / tile / action / anim   by the project's own names
//   key      space, enter, the up arrow, a, 7…        color  red, light blue, #ff0000        emoji  ⭐, "star"
//   seconds  2, "2 seconds", "half a second", 1.5s, 300ms, "a minute", "1 to 3 seconds" (a random wait: "1-3")
//   degrees  90, "90 degrees", "a quarter turn", "half a turn"      direction  left, right, up, down, any
//   compare  below, under, at least, at most, is, isn't, more than, <, >=… → < <= > >= == !=
// ------------------------------------------------------------
import type { Role } from '../words/types';
import type { Lexicon } from './compile';
import { FILLER, NOT_TEXT_START, PRONOUNS, normalize, singular, typed, type Tok } from './tokens';
import { matchNames, type NodeInfo, type SayWorld, type VarInfo } from './world';

/** Who a sentence names: me, it, the thing touched, the game, a node, a copy, a node's nearest one… */
export type Ref =
  | { t: 'self' }
  | { t: 'it' }
  | { t: 'other' }
  | { t: 'global' }
  | { t: 'player' }
  | { t: 'node'; node: NodeInfo }
  /** A word that's part of several nodes' names ("ship": Red Ship, Blue Ship): which is asked. */
  | { t: 'nodes'; nodes: NodeInfo[]; word: string }
  | { t: 'copy'; id: string; node: NodeInfo }
  | { t: 'find'; fn: 'nearest' | 'farthest' | 'randomOne'; node: NodeInfo };

/** A variable said: its name, whether the game has it, and whose it is when that was said. */
export interface VarRef { name: string; known: boolean; owner?: Ref; info?: VarInfo }

/** A comparison's sign. */
export type Cmp = '<' | '<=' | '>' | '>=' | '==' | '!=';

/** A value read from the sentence. */
export type RV =
  | { r: 'num'; n: number }
  | { r: 'code'; code: string }
  /** a random time between two ("1 to 3 seconds") */
  | { r: 'range'; a: number; b: number }
  | { r: 'var'; v: VarRef }
  | { r: 'ref'; ref: Ref }
  | { r: 'text'; s: string }
  /** a project's own name: a sound, a room, a story… */
  | { r: 'name'; s: string }
  | { r: 'key'; s: string }
  | { r: 'color'; s: string; word?: string }
  | { r: 'emoji'; s: string }
  | { r: 'dir'; s: 'left' | 'right' | 'up' | 'down' | 'any' }
  | { r: 'cmp'; op: Cmp; reach?: boolean };

/** One way of reading a slot's words: where it ends, its value, how it's said back. */
export interface Read {
  end: number;
  v: RV;
  shown: string;
  /** Guesses made (a variable the game hasn't got). */
  guess?: number;
  /** Words of the sentence taken as plain text (a text slot's). */
  text?: number;
  /** Words it used that mean something of their own (a unit, a %): they count as said. */
  lit?: number;
  /** A % (or "percent") came after the number. */
  pct?: boolean;
}

/** What a reader reads with. */
export interface ReadCx { text: string; toks: Tok[]; world: SayWorld; lex: Lexicon }

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const wordAt = (toks: Tok[], i: number) => (toks[i] && (toks[i].kind === 'word' || toks[i].kind === 'poss') ? toks[i].w : '');
/** Past any fillers from i (the, a…), at most a few. */
export function pastFillers(toks: Tok[], i: number, most = 3): number {
  let k = i;
  while (k < toks.length && k - i < most && (toks[k].kind === 'word' || toks[k].kind === 'poss') && FILLER.has(toks[k].w) && toks[k].w !== 'and' && toks[k].w !== 'or' && toks[k].w !== 'then') k++;
  return k;
}

// ============================================================
// Numbers
// ============================================================
const UNITS: Record<string, number> = {
  zero: 0, nought: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
  twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const FRACTIONS: Record<string, number> = { half: 1 / 2, halves: 1 / 2, third: 1 / 3, thirds: 1 / 3, quarter: 1 / 4, quarters: 1 / 4, fourth: 1 / 4, fourths: 1 / 4, fifth: 1 / 5, fifths: 1 / 5, tenth: 1 / 10, tenths: 1 / 10 };
/** Words that are numbers on their own (so a variable's name is never guessed from one). */
export const NUMBER_WORDS = new Set([...Object.keys(UNITS), ...Object.keys(TENS), 'hundred', 'thousand', 'dozen', 'half', 'third', 'quarter', 'twice', 'double', 'triple', 'thrice']);

/** A number said in words ("twenty-five", "a hundred and five", "two thirds", "one and a half", "half"). */
export function numberWords(toks: Tok[], p: number): { end: number; n: number } | null {
  const w = (k: number) => wordAt(toks, k);
  let i = p, total = 0, cur = 0, any = false;
  for (;;) {
    const x = w(i);
    if (x in UNITS) { cur += UNITS[x]; any = true; i++; continue; }
    if (x in TENS) {
      cur += TENS[x]; any = true; i++;
      // ("twenty-five", "twenty five")
      if (toks[i]?.kind === 'sign' && toks[i].w === '-' && toks[i].glued && w(i + 1) in UNITS && UNITS[w(i + 1)] < 10) { cur += UNITS[w(i + 1)]; i += 2; }
      else if (w(i) in UNITS && UNITS[w(i)] > 0 && UNITS[w(i)] < 10) { cur += UNITS[w(i)]; i++; }
      continue;
    }
    if ((x === 'a' || x === 'an') && !any && ['hundred', 'thousand', 'dozen'].includes(w(i + 1))) { cur = 1; any = true; i++; continue; }
    if (x === 'hundred' && any) { cur = (cur || 1) * 100; i++; continue; }
    if (x === 'thousand' && any) { total += (cur || 1) * 1000; cur = 0; i++; continue; }
    if (x === 'dozen' && any) { cur = (cur || 1) * 12; i++; continue; }
    // ("a hundred and five")
    if (x === 'and' && any && (w(i + 1) in UNITS || w(i + 1) in TENS) && w(i + 2) !== 'and') { i++; continue; }
    break;
  }
  if (any) {
    let n = total + cur;
    // "two thirds", "three quarters", "one half"
    if (w(i) in FRACTIONS && n > 0 && n < 20) return { end: i + 1, n: round3(n * FRACTIONS[w(i)]) };
    // "one and a half"
    if (w(i) === 'and' && (w(i + 1) === 'a' || w(i + 1) === 'one') && w(i + 2) in FRACTIONS) { n += FRACTIONS[w(i + 2)]; i += 3; }
    return { end: i, n: round3(n) };
  }
  // a fraction on its own: "half", "a half", "a third", "a quarter"
  if (w(p) in FRACTIONS && !w(p).endsWith('s')) return { end: p + 1, n: round3(FRACTIONS[w(p)]) };
  if ((w(p) === 'a' || w(p) === 'an') && w(p + 1) in FRACTIONS && !w(p + 1).endsWith('s')) return { end: p + 2, n: round3(FRACTIONS[w(p + 1)]) };
  return null;
}

/** A plain number at p: digits, words, "minus 3", "twice" (2), "triple" (3). */
export function plainNumber(toks: Tok[], p: number): { end: number; n: number } | null {
  const t = toks[p];
  if (!t) return null;
  if (t.kind === 'num' && Number.isFinite(t.num)) return { end: p + 1, n: t.num! };
  const w = wordAt(toks, p);
  if (w === 'minus' || w === 'negative') { const r = plainNumber(toks, p + 1); return r ? { end: r.end, n: -r.n } : null; }
  if (w === 'twice' || w === 'double') return { end: p + 1, n: 2 };
  if (w === 'triple' || w === 'thrice') return { end: p + 1, n: 3 };
  return numberWords(toks, p);
}

/** A name code can type: a dotted one (self.x, Player.hp, game.score). */
const DOTTED = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)+$/;

/** A part of a sum: a number, code, a dotted name, or one of the game's variables. */
function operand(cx: ReadCx, p: number): { end: number; code: string; n?: number; shown: string } | null {
  const t = cx.toks[p];
  if (!t) return null;
  const num = plainNumber(cx.toks, p);
  if (num) return { end: num.end, code: String(num.n), n: num.n, shown: String(num.n) };
  if (t.kind === 'code') return { end: p + 1, code: t.raw, shown: t.raw };
  if (t.kind === 'word' && DOTTED.test(t.raw)) return { end: p + 1, code: t.raw, shown: t.raw };
  if (t.kind === 'word' && (t.w === 'self' || t.w === 'other')) return null;
  const v = varsAt(cx, p)[0];
  if (v) return { end: v.end, code: v.info.name, shown: v.info.name };
  return null;
}

/** "random 1 to 5", "a random number from 1 to 5", "random between 1 and 5" → random(1, 5). */
function randomAt(cx: ReadCx, p: number): Read | null {
  const toks = cx.toks;
  let i = p;
  if (wordAt(toks, i) !== 'random') return null;
  i++;
  if (wordAt(toks, i) === 'number' || wordAt(toks, i) === 'amount' || wordAt(toks, i) === 'value') i++;
  if (['from', 'between'].includes(wordAt(toks, i))) i++;
  const a = plainNumber(toks, i);
  if (!a) return null;
  i = a.end;
  if (!['to', 'and', '-'].includes(toks[i]?.w ?? '')) return null;
  const b = plainNumber(toks, i + 1);
  if (!b) return null;
  const code = `random(${a.n}, ${b.n})`;
  return { end: b.end, v: { r: 'code', code }, shown: code, lit: 2 };
}

/** A number, or code: see the top. Alternatives, longest last: the parser takes whichever lets the rest be read. */
export function readNumber(cx: ReadCx, p: number): Read[] {
  const toks = cx.toks;
  const out: Read[] = [];
  const t = toks[p];
  if (!t) return out;
  const rnd = randomAt(cx, p);
  if (rnd) out.push(rnd);
  const first = operand(cx, p);
  if (first) {
    const isVar = first.n === undefined && toks[p].kind === 'word' && !DOTTED.test(toks[p].raw);
    out.push(first.n !== undefined
      ? { end: first.end, v: { r: 'num', n: first.n }, shown: first.shown }
      : { end: first.end, v: { r: 'code', code: first.code }, shown: first.shown, ...(isVar ? { lit: 0 } : {}) });
    // a % after it ("20%", "20 percent")
    if (first.n !== undefined) {
      const q = first.end;
      if (toks[q]?.kind === 'sign' && toks[q].w === '%') out.push({ end: q + 1, v: { r: 'num', n: first.n }, shown: `${first.n}%`, pct: true, lit: 1 });
      else if (wordAt(toks, q) === 'percent') out.push({ end: q + 1, v: { r: 'num', n: first.n }, shown: `${first.n}%`, pct: true, lit: 1 });
      else if (wordAt(toks, q) === 'per' && wordAt(toks, q + 1) === 'cent') out.push({ end: q + 2, v: { r: 'num', n: first.n }, shown: `${first.n}%`, pct: true, lit: 2 });
    }
    // a sum or a test: self.x + 10, hp * 2, self.y > 100, hp != 0
    let code = first.code, end = first.end, shown = first.shown;
    for (let k = 0; k < 4; k++) {
      const op = toks[end];
      if (!op || op.kind !== 'sign') break;
      let sign = op.w, at = end + 1;
      if ('<>=!'.includes(sign) && toks[at]?.kind === 'sign' && toks[at].w === '=' && toks[at].glued) { sign += '='; at++; }
      if (sign === '=') sign = '==';
      if (!['+', '-', '*', '/', '<', '>', '<=', '>=', '==', '!='].includes(sign)) break;
      const next = operand(cx, at);
      if (!next) break;
      code = `${code} ${sign} ${next.code}`;
      shown = `${shown} ${sign} ${next.shown}`;
      end = next.end;
      out.push({ end, v: { r: 'code', code }, shown });
    }
  }
  return out;
}

// ============================================================
// Seconds and turns
// ============================================================
const TIME_UNITS: Record<string, number> = {
  s: 1, sec: 1, secs: 1, second: 1, seconds: 1, ms: 0.001, millisecond: 0.001, milliseconds: 0.001,
  min: 60, mins: 60, minute: 60, minutes: 60,
};
/** Seconds: see the top. A range is a random wait ("1-3"). */
export function readSeconds(cx: ReadCx, p: number): Read[] {
  const toks = cx.toks;
  const out: Read[] = [];
  const unitAt = (i: number) => TIME_UNITS[wordAt(toks, i)];
  const w = (i: number) => wordAt(toks, i);
  // "half a second", "half second", "a second", "a minute", "second"
  if (w(p) === 'half' && (w(p + 1) === 'a' || w(p + 1) === 'an') && unitAt(p + 2)) out.push({ end: p + 3, v: { r: 'num', n: round3(0.5 * unitAt(p + 2)) }, shown: `${round3(0.5 * unitAt(p + 2))} s`, lit: 2 });
  if (w(p) === 'half' && unitAt(p + 1)) out.push({ end: p + 2, v: { r: 'num', n: round3(0.5 * unitAt(p + 1)) }, shown: `${round3(0.5 * unitAt(p + 1))} s`, lit: 1 });
  if ((w(p) === 'a' || w(p) === 'an') && unitAt(p + 1) && !w(p + 1).endsWith('s')) out.push({ end: p + 2, v: { r: 'num', n: unitAt(p + 1) }, shown: `${unitAt(p + 1)} s`, lit: 1 });
  if (unitAt(p) && ['second', 'minute'].includes(w(p))) out.push({ end: p + 1, v: { r: 'num', n: unitAt(p) }, shown: `${unitAt(p)} s`, lit: 1 });
  // "between 1 and 3 seconds", "1 to 3 seconds", "1-3 seconds"
  let q = p;
  if (w(q) === 'between') q++;
  const a = plainNumber(toks, q);
  if (a) {
    const sep = toks[a.end];
    if (sep && (sep.w === 'to' || sep.w === '-' || (sep.w === 'and' && w(p) === 'between'))) {
      const b = plainNumber(toks, a.end + 1);
      if (b && b.n >= a.n) {
        const u = unitAt(b.end) ?? 1;
        const range: RV = { r: 'range', a: round3(a.n * u), b: round3(b.n * u) };
        const shown = `${round3(a.n * u)}–${round3(b.n * u)} s`;
        if (unitAt(b.end)) out.push({ end: b.end + 1, v: range, shown, lit: 2 });
        out.push({ end: b.end, v: range, shown, lit: 1 });
      }
    }
    if (w(p) !== 'between') {
      const u = unitAt(a.end);
      if (u) out.push({ end: a.end + 1, v: { r: 'num', n: round3(a.n * u) }, shown: `${round3(a.n * u)} s`, lit: 1 });
      out.push({ end: a.end, v: { r: 'num', n: a.n }, shown: `${a.n} s` });
    }
  }
  return out;
}

/** An angle: see the top. */
export function readDegrees(cx: ReadCx, p: number): Read[] {
  const toks = cx.toks;
  const w = (i: number) => wordAt(toks, i);
  const out: Read[] = [];
  // "a quarter turn", "half a turn", "a full turn", "three quarters of a turn", "2 turns"
  let i = p;
  let part: number | null = null;
  if (w(i) === 'full' || w(i) === 'whole') { part = 1; i++; }
  else if ((w(i) === 'a' || w(i) === 'an') && (w(i + 1) === 'full' || w(i + 1) === 'whole')) { part = 1; i += 2; }
  else { const n = plainNumber(toks, i); if (n) { part = n.n; i = n.end; } else if (w(i) === 'a' && (w(i + 1) === 'turn')) { part = 1; i++; } }
  if (part !== null) {
    let j = i;
    if (w(j) === 'of') j++;
    if (w(j) === 'a' || w(j) === 'an') j++;
    if (w(j) === 'turn' || w(j) === 'turns' || w(j) === 'rotation' || w(j) === 'spin') {
      const deg = round3(part * 360);
      out.push({ end: j + 1, v: { r: 'num', n: deg }, shown: `${deg}°`, lit: 1 });
    }
  }
  const n = plainNumber(toks, p);
  if (n) {
    const u = w(n.end);
    if (u === 'degrees' || u === 'degree' || u === 'deg' || u === '°' || toks[n.end]?.w === '°') out.push({ end: n.end + 1, v: { r: 'num', n: n.n }, shown: `${n.n}°`, lit: 1 });
    out.push({ end: n.end, v: { r: 'num', n: n.n }, shown: `${n.n}°` });
  }
  return out;
}

// ============================================================
// Variables
// ============================================================
/** Whether a sentence's word is a variable's word: by its meaning (synonyms: "health" is hp) or its singular's. */
function varWord(cx: ReadCx, t: Tok | undefined, word: string): boolean {
  if (!t || t.kind !== 'word') return false;
  if (t.w === word) return true;
  const k = cx.lex.canon(word), ks = cx.lex.canon(singular(word));
  return t.k === k || t.ks === ks || t.k === ks;
}

/** The game's variables said at p (by their words, longest first). */
export function varsAt(cx: ReadCx, p: number): { end: number; info: VarInfo }[] {
  const t = cx.toks[p];
  if (!t || t.kind !== 'word') return [];
  let best = 0;
  let hits: VarInfo[] = [];
  for (const v of cx.world.vars) {
    let len = 0;
    const n = v.words.length;
    if (n && p + n <= cx.toks.length) {
      let ok = true;
      for (let k = 0; ok && k < n; k++) ok = varWord(cx, cx.toks[p + k], v.words[k]);
      if (ok) len = n;
    }
    if (!len && (t.w === normalize(v.name) || t.k === cx.lex.canon(normalize(v.name)))) len = 1;
    if (len > best) { best = len; hits = [v]; } else if (len && len === best) hits.push(v);
  }
  return hits.map((info) => ({ end: p + best, info }));
}

/** Words that are never a new variable's name (the parser's own, and the words commands start with). */
const NOT_A_NAME = new Set([...PRONOUNS, ...NUMBER_WORDS, 'when', 'whenever', 'if', 'unless', 'while', 'every', 'each', 'all',
  'not', 'no', 'otherwise', 'else', 'add', 'set', 'make', 'play', 'spawn', 'destroy', 'show', 'give', 'take', 'lose', 'gain',
  'get', 'go', 'move', 'turn', 'game', 'global', 'other', 'random', 'true', 'false', 'yes', 'up', 'down', 'left', 'right',
  'second', 'seconds', 'times', 'time', 'tapped', 'touches', 'touching', 'node', 'room', 'sound', 'score', 'points', 'point']);

/** A variable: see the top. */
export function readVar(cx: ReadCx, p: number): Read[] {
  const toks = cx.toks;
  const out: Read[] = [];
  const t = toks[p];
  if (!t || t.kind !== 'word') return out;
  const named = (name: string): VarInfo | undefined => cx.world.vars.find((v) => normalize(v.name) === normalize(name) || cx.lex.canon(normalize(v.name)) === cx.lex.canon(normalize(name)));
  const push = (end: number, name: string, owner: Ref | undefined, info: VarInfo | undefined, shown: string, guess = 0) => {
    const v: VarRef = { name: info?.name ?? name, known: !!info };
    if (owner) v.owner = owner;
    if (info) v.info = info;
    out.push({ end, v: { r: 'var', v }, shown, ...(guess ? { guess } : {}) });
  };
  // Player.hp, Ship1.hp, global.gold, other.hp
  if (DOTTED.test(t.raw) && t.raw.split('.').length === 2) {
    const [o, n] = t.raw.split('.');
    const owner = ownerNamed(cx, o);
    if (owner) { const info = named(n); push(p + 1, n, owner, info, t.raw, info ? 0 : 1); }
  }
  // "global gold", "the game's gold"
  if (t.w === 'global' || t.w === 'game') {
    let q = p + 1;
    if (toks[q]?.kind === 'poss') q++;
    q = pastFillers(toks, q);
    for (const v of varsAt(cx, q)) push(v.end, v.info.name, { t: 'global' }, v.info, `🌐 ${v.info.name}`);
  }
  // "the player's hp", "Ship1's hp", "the touched one's hp"
  for (const r of readRefs(cx, p, false)) {
    if (toks[r.end]?.kind !== 'poss') continue;
    const q = pastFillers(toks, r.end + 1);
    const vs = varsAt(cx, q);
    for (const v of vs) push(v.end, v.info.name, (r.v as { r: 'ref'; ref: Ref }).ref, v.info, `${r.shown}’s ${v.info.name}`);
    if (!vs.length && newName(toks[q], cx)) push(q + 1, toks[q].raw, (r.v as { r: 'ref'; ref: Ref }).ref, undefined, `${r.shown}’s ${toks[q].raw}`, 1);
  }
  // "hp", "max hp", "hp of the player"
  for (const v of varsAt(cx, p)) {
    push(v.end, v.info.name, undefined, v.info, v.info.name);
    if (wordAt(toks, v.end) === 'of') {
      const q = pastFillers(toks, v.end + 1);
      for (const r of readRefs(cx, q, false)) push(r.end, v.info.name, (r.v as { r: 'ref'; ref: Ref }).ref, v.info, `${r.shown}’s ${v.info.name}`);
    }
  }
  // a name the game hasn't got yet (one plain word): a guess, said so
  if (!out.length && newName(t, cx)) push(p + 1, t.raw, undefined, undefined, t.raw, 1);
  return out;
}
/** Whether a word could be a new variable's name (not a filler, not the parser's own, not one of the game's names). */
function newName(t: Tok | undefined, cx?: ReadCx): t is Tok {
  if (!t || t.kind !== 'word' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(t.raw) || FILLER.has(t.w) || NOT_A_NAME.has(t.w) || t.w.length < 2) return false;
  if (!cx) return true;
  const w = cx.world;
  const named = (list: { words: string[] }[]) => list.some((x) => x.words.includes(t.w) || x.words.includes(singular(t.w)));
  return !named(w.nodes) && !named(w.sounds) && !named(w.rooms) && !named(w.tables) && !named(w.stories);
}
/** Whose: a word written before a dot (self, other, global, a node's or a copy's name in code). */
function ownerNamed(cx: ReadCx, o: string): Ref | null {
  const w = o.toLowerCase();
  if (w === 'self' || w === 'me') return { t: 'self' };
  if (w === 'other') return { t: 'other' };
  if (w === 'global' || w === 'game') return { t: 'global' };
  const copy = cx.world.copies.find((c) => c.id.toLowerCase() === w);
  if (copy) return { t: 'copy', id: copy.id, node: copy.node };
  const node = cx.world.nodes.find((n) => n.code.toLowerCase() === w || n.name.toLowerCase() === w);
  if (node) return { t: 'node', node };
  if (w === 'player') return { t: 'player' };
  return null;
}

// ============================================================
// Nodes and who
// ============================================================
/** Nodes and copies said at p (no pronouns): a node, several (a word part of their names), a copy's ID. */
export function nodeRefs(cx: ReadCx, p: number): Read[] {
  const out: Read[] = [];
  const copy = matchNames(cx.world.copies.map((c) => ({ name: c.id, words: c.words, c })), cx.toks, p);
  if (copy) for (const h of copy.hits) out.push({ end: copy.end, v: { r: 'ref', ref: { t: 'copy', id: h.c.id, node: h.c.node } }, shown: h.c.id });
  const nodes = matchNames(cx.world.nodes, cx.toks, p, true);
  if (nodes) {
    if (nodes.hits.length === 1) out.push({ end: nodes.end, v: { r: 'ref', ref: { t: 'node', node: nodes.hits[0] } }, shown: nodes.hits[0].name });
    else out.push({ end: nodes.end, v: { r: 'ref', ref: { t: 'nodes', nodes: nodes.hits, word: cx.toks[p].raw } }, shown: cx.toks[p].raw });
  }
  return out;
}

const SELF_SAID = new Set(['me', 'myself', 'itself', 'self', 'i', 'herself', 'himself', 'yourself']);
const IT_SAID = new Set(['it', 'them', 'that', 'him', 'her', 'they', 'themselves']);
/** Ways of saying the thing touched, after "the" (already stepped past): "thing touched", "touched one", "one it hit"… */
const OTHER_SAID: string[][] = [
  ['other', 'one'], ['other'], ['touched', 'one'], ['thing', 'it', 'touched'], ['thing', 'touched'], ['thing', 'it', 'hit'],
  ['one', 'it', 'touched'], ['one', 'it', 'hit'], ['one', 'touched'], ['what', 'it', 'touched'], ['what', 'it', 'hit'],
  ['what', 'it', 'is', 'touching'], ['thing', 'it', 'is', 'touching'],
];
const FINDERS: Record<string, 'nearest' | 'farthest' | 'randomOne'> = { nearest: 'nearest', closest: 'nearest', farthest: 'farthest', furthest: 'farthest', random: 'randomOne' };

/** Who: see the top. `pronouns`: whether me / it / this count (a possessive's owner reads them as fillers). */
export function readRefs(cx: ReadCx, p: number, pronouns = true): Read[] {
  const toks = cx.toks;
  const out: Read[] = [];
  const t = toks[p];
  if (!t) return out;
  const w = wordAt(toks, p);
  if (pronouns && SELF_SAID.has(w)) out.push({ end: p + 1, v: { r: 'ref', ref: { t: 'self' } }, shown: 'me' });
  if (pronouns && w === 'this') out.push({ end: wordAt(toks, p + 1) === 'one' ? p + 2 : p + 1, v: { r: 'ref', ref: { t: 'self' } }, shown: 'this' });
  if (pronouns && IT_SAID.has(w)) out.push({ end: p + 1, v: { r: 'ref', ref: { t: 'it' } }, shown: 'it' });
  for (const ws of OTHER_SAID) {
    if (ws.every((x, k) => wordAt(toks, p + k) === x)) { out.push({ end: p + ws.length, v: { r: 'ref', ref: { t: 'other' } }, shown: 'the thing touched', lit: ws.length }); break; }
  }
  if ((w === 'game' && wordAt(toks, p + 1) !== 'over') || w === 'global') out.push({ end: p + 1, v: { r: 'ref', ref: { t: 'global' } }, shown: '🌐 the game' });
  // "the nearest rock", "a random rock"
  if (FINDERS[w]) {
    const q = pastFillers(toks, p + 1);
    for (const r of nodeRefs(cx, q)) {
      const ref = (r.v as { r: 'ref'; ref: Ref }).ref;
      if (ref.t === 'node') out.push({ end: r.end, v: { r: 'ref', ref: { t: 'find', fn: FINDERS[w], node: ref.node } }, shown: `the ${w} ${ref.node.name}`, lit: 1 });
    }
  }
  out.push(...nodeRefs(cx, p));
  // "the player": the one the player controls (when no node is called that)
  if (w === 'player' && !out.some((r) => (r.v as { r: 'ref'; ref: Ref }).ref.t === 'node' || (r.v as { r: 'ref'; ref: Ref }).ref.t === 'nodes')) {
    out.push({ end: p + 1, v: { r: 'ref', ref: { t: 'player' } }, shown: 'the player' });
  }
  return out;
}

// ============================================================
// Text, names, keys, colours, emoji, directions, comparisons
// ============================================================
/** Words a text slot never runs past (the next part of the sentence). */
const TEXT_STOPS = new Set(['then', 'when', 'whenever', 'if', 'unless', 'otherwise']);
/** Text: one quoted word, or the words from here to each place the next part of the sentence could start. */
export function readText(cx: ReadCx, p: number): Read[] {
  const toks = cx.toks;
  const t = toks[p];
  if (!t || t.kind === 'comma') return [];
  if (t.kind === 'quote') return [{ end: p + 1, v: { r: 'text', s: t.raw }, shown: `“${t.raw}”`, text: 0, lit: 1 }];
  if (t.kind === 'word' && (TEXT_STOPS.has(t.w) || t.w === 'and')) return [];
  // (a phrase's own small words never start one: "rename Ship TO Hero")
  if ((t.kind === 'word' || t.kind === 'poss') && NOT_TEXT_START.has(t.w)) return [];
  const out: Read[] = [];
  for (let j = p + 1; j <= toks.length && j - p <= 12; j++) {
    const last = toks[j - 1];
    if (last.kind === 'comma' || last.kind === 'quote' || (last.kind === 'word' && TEXT_STOPS.has(last.w))) break;
    if (last.kind === 'word' && last.w === 'and') continue;
    const s = typed(cx.text, toks, p, j);
    if (s) out.push({ end: j, v: { r: 'text', s }, shown: `“${s}”`, text: j - p });
  }
  return out;
}

/** One of the project's own names (a sound, a room…), by its words. */
function readName(list: { name: string; words: string[] }[], cx: ReadCx, p: number): Read[] {
  const m = matchNames(list, cx.toks, p);
  return m ? m.hits.map((h) => ({ end: m.end, v: { r: 'name', s: h.name } as RV, shown: h.name })) : [];
}

const KEYS: Record<string, string> = {
  space: 'Space', spacebar: 'Space', enter: 'Enter', return: 'Enter', shift: 'Shift', escape: 'Escape', esc: 'Escape', tab: 'Tab',
  up: 'Up', down: 'Down', left: 'Left', right: 'Right', control: 'Control', ctrl: 'Control', alt: 'Alt', backspace: 'Backspace',
};
/** A key: space, enter, the up arrow, "a", 7 (and "key", "button", "arrow", "bar" after it when said). */
export function readKey(cx: ReadCx, p: number): Read[] {
  const toks = cx.toks;
  const out: Read[] = [];
  let i = p;
  if (wordAt(toks, i) === 'arrow' && ['up', 'down', 'left', 'right'].includes(wordAt(toks, i + 1))) i++;
  const t = toks[i];
  if (!t) return out;
  let key = '';
  if (t.kind === 'word' && KEYS[t.w]) key = KEYS[t.w];
  else if (t.kind === 'word' && /^[a-z]$/.test(t.w)) key = t.w.toUpperCase();
  else if (t.kind === 'num' && /^\d$/.test(t.w)) key = t.w;
  else if (t.kind === 'quote' && t.raw.length === 1) key = t.raw.toUpperCase();
  if (!key) return out;
  let end = i + 1;
  if (key === 'Space' && wordAt(toks, end) === 'bar') end++;
  out.push({ end, v: { r: 'key', s: key }, shown: key });
  const after = wordAt(toks, end);
  if (after === 'key' || after === 'button' || (after === 'arrow' && ['Up', 'Down', 'Left', 'Right'].includes(key))) out.push({ end: end + 1, v: { r: 'key', s: key }, shown: key, lit: 1 });
  return out;
}

/** Colours by name (as the web names them). */
export const COLOURS: Record<string, string> = {
  red: '#ff0000', orange: '#ffa500', yellow: '#ffff00', green: '#008000', lime: '#00ff00', blue: '#0000ff', purple: '#800080',
  pink: '#ffc0cb', white: '#ffffff', black: '#000000', gray: '#808080', grey: '#808080', brown: '#a52a2a', cyan: '#00ffff',
  magenta: '#ff00ff', gold: '#ffd700', golden: '#ffd700', silver: '#c0c0c0', navy: '#000080', teal: '#008080', maroon: '#800000',
  olive: '#808000', violet: '#ee82ee', indigo: '#4b0082', turquoise: '#40e0d0', beige: '#f5f5dc', tan: '#d2b48c', aqua: '#00ffff',
  crimson: '#dc143c', coral: '#ff7f50', salmon: '#fa8072', lavender: '#e6e6fa',
};
const SHADES: Record<string, Record<string, string>> = {
  light: { red: '#ff7f7f', green: '#90ee90', blue: '#add8e6', gray: '#d3d3d3', grey: '#d3d3d3', pink: '#ffb6c1', yellow: '#ffffe0', purple: '#d8b4fe', brown: '#c4a484' },
  dark: { red: '#8b0000', green: '#006400', blue: '#00008b', gray: '#a9a9a9', grey: '#a9a9a9', orange: '#ff8c00', purple: '#4b0082', brown: '#5c4033', pink: '#c71585' },
};
/** A colour: a name ("red", "light blue"), or #rgb / #rrggbb. */
export function readColor(cx: ReadCx, p: number): Read[] {
  const toks = cx.toks;
  const t = toks[p];
  if (!t) return [];
  if (t.kind === 'word' && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(t.w)) return [{ end: p + 1, v: { r: 'color', s: t.w }, shown: t.w }];
  const w = wordAt(toks, p);
  if (SHADES[w] && SHADES[w][wordAt(toks, p + 1)]) {
    const s = SHADES[w][wordAt(toks, p + 1)];
    return [{ end: p + 2, v: { r: 'color', s, word: `${w} ${wordAt(toks, p + 1)}` }, shown: `${w} ${wordAt(toks, p + 1)} (${s})` }];
  }
  if (COLOURS[w]) return [{ end: p + 1, v: { r: 'color', s: COLOURS[w], word: w }, shown: `${w} (${COLOURS[w]})` }];
  return [];
}

const EMOJI_WORDS: Record<string, string> = {
  star: '⭐', heart: '❤️', fire: '🔥', coin: '🪙', rocket: '🚀', smile: '🙂', skull: '💀', bomb: '💣', gem: '💎', diamond: '💎',
  tree: '🌳', flower: '🌸', ghost: '👻', robot: '🤖', ant: '🐜', bug: '🐛', cat: '🐱', dog: '🐶', fish: '🐟', bird: '🐦',
  apple: '🍎', key: '🔑', crown: '👑', sun: '☀️', moon: '🌙', cloud: '☁️', snowflake: '❄️', lightning: '⚡', boom: '💥', trophy: '🏆',
};
/** An emoji: one written ("⭐"), or a word for one ("star"). */
export function readEmoji(cx: ReadCx, p: number): Read[] {
  const t = cx.toks[p];
  if (!t) return [];
  if (t.kind === 'emoji') return [{ end: p + 1, v: { r: 'emoji', s: t.raw }, shown: t.raw }];
  if (t.kind === 'quote' && /\p{Extended_Pictographic}/u.test(t.raw)) return [{ end: p + 1, v: { r: 'emoji', s: t.raw }, shown: t.raw }];
  const w = wordAt(cx.toks, p);
  const e = EMOJI_WORDS[w] ?? EMOJI_WORDS[singular(w)];
  return e ? [{ end: p + 1, v: { r: 'emoji', s: e }, shown: `${e} (${w})` }] : [];
}

const DIRECTIONS: Record<string, 'left' | 'right' | 'up' | 'down' | 'any'> = {
  left: 'left', leftward: 'left', leftwards: 'left', west: 'left', right: 'right', rightward: 'right', rightwards: 'right', east: 'right',
  up: 'up', upward: 'up', upwards: 'up', north: 'up', down: 'down', downward: 'down', downwards: 'down', south: 'down', any: 'any', anywhere: 'any',
};
/** A way: left, right, up, down, any ("any way" too). */
export function readDirection(cx: ReadCx, p: number): Read[] {
  const w = wordAt(cx.toks, p);
  const d = DIRECTIONS[w];
  if (!d) return [];
  const out: Read[] = [{ end: p + 1, v: { r: 'dir', s: d }, shown: d }];
  if (d === 'any' && ['way', 'direction'].includes(wordAt(cx.toks, p + 1))) out.push({ end: p + 2, v: { r: 'dir', s: d }, shown: d, lit: 1 });
  return out;
}

/** Comparing words → the sign; the longest first ("is at least" before "is"). */
const COMPARE: [string[], Cmp, boolean?][] = ([
  [['is', 'not', 'equal', 'to'], '!='], [['not', 'equal', 'to'], '!='], [['does', 'not', 'equal'], '!='], [['is', 'not'], '!='], [['!', '='], '!='],
  [['is', 'at', 'least'], '>='], [['at', 'least'], '>='], [['is', 'at', 'most'], '<='], [['at', 'most'], '<='],
  [['is', 'no', 'more', 'than'], '<='], [['no', 'more', 'than'], '<='], [['is', 'no', 'less', 'than'], '>='], [['no', 'less', 'than'], '>='],
  [['is', 'less', 'than', 'or', 'equal', 'to'], '<='], [['less', 'than', 'or', 'equal', 'to'], '<='],
  [['is', 'more', 'than', 'or', 'equal', 'to'], '>='], [['more', 'than', 'or', 'equal', 'to'], '>='], [['is', 'greater', 'than', 'or', 'equal', 'to'], '>='],
  [['is', 'less', 'than'], '<'], [['less', 'than'], '<'], [['is', 'fewer', 'than'], '<'], [['fewer', 'than'], '<'], [['is', 'smaller', 'than'], '<'], [['smaller', 'than'], '<'],
  [['is', 'lower', 'than'], '<'], [['lower', 'than'], '<'], [['is', 'under'], '<'], [['under'], '<'], [['is', 'below'], '<'], [['below'], '<'],
  [['drops', 'below'], '<'], [['falls', 'below'], '<'], [['goes', 'below'], '<'], [['gets', 'below'], '<'], [['<', '='], '<='], [['<'], '<'],
  [['is', 'more', 'than'], '>'], [['more', 'than'], '>'], [['is', 'greater', 'than'], '>'], [['greater', 'than'], '>'], [['is', 'bigger', 'than'], '>'], [['bigger', 'than'], '>'],
  [['is', 'higher', 'than'], '>'], [['higher', 'than'], '>'], [['is', 'over'], '>'], [['over'], '>'], [['is', 'above'], '>'], [['above'], '>'],
  [['goes', 'above'], '>'], [['rises', 'above'], '>'], [['gets', 'above'], '>'], [['>', '='], '>='], [['>'], '>'],
  [['is', 'equal', 'to'], '=='], [['equal', 'to'], '=='], [['equals'], '=='], [['=', '='], '=='], [['='], '=='],
  [['reaches'], '>=', true], [['gets', 'to'], '>=', true], [['hits'], '>=', true], [['is'], '=='], [['are'], '=='],
] as [string[], Cmp, boolean?][]).sort((a, b) => b[0].length - a[0].length);

/** A comparison: see the top. `reach`: "reaches" / "hits" / "gets to" (≥, or ≤ when what it reaches is 0 or less). */
export function readCompare(cx: ReadCx, p: number): Read[] {
  const toks = cx.toks;
  // ("lives are below 2" as "is below")
  const at = (k: number, x: string) => { const w = toks[p + k]?.w ?? ''; return (w === x || (x === 'is' && w === 'are')) && toks[p + k].kind !== 'quote'; };
  for (const [ws, op, reach] of COMPARE) {
    if (ws.every((x, k) => at(k, x))) {
      return [{ end: p + ws.length, v: { r: 'cmp', op, ...(reach ? { reach: true } : {}) }, shown: ws.join(' '), lit: ws.length }];
    }
  }
  return [];
}

// ============================================================
/** 📖 Read a slot's value by its role, at word p: every way it could be read there. */
export function readRole(role: Role, cx: ReadCx, p: number): Read[] {
  if (p >= cx.toks.length) return [];
  switch (role) {
    case 'number': return readNumber(cx, p);
    case 'var': return readVar(cx, p);
    // (it / this / me in a {node} slot count as the phrase's own word would: "make it red" reads as well as an editor
    // change as it does as a block whose phrase says "it")
    case 'node': return [...nodeRefs(cx, p), ...readRefs(cx, p).filter((r) => { const ref = (r.v as { r: 'ref'; ref: Ref }).ref; return ref.t === 'self' || ref.t === 'it'; }).map((r) => ({ ...r, lit: 1 }))];
    case 'who': return readRefs(cx, p);
    case 'text': return readText(cx, p);
    case 'sound': return readName(cx.world.sounds, cx, p);
    case 'room': return readName(cx.world.rooms, cx, p);
    case 'story': return readName(cx.world.stories, cx, p);
    case 'table': return readName(cx.world.tables, cx, p);
    case 'path': return readName(cx.world.paths, cx, p);
    case 'tile': return readName(cx.world.tiles, cx, p);
    case 'action': return readName(cx.world.actions, cx, p);
    case 'anim': {
      // (an animation is a node's own: one the game hasn't shown yet is said as it is, a guess)
      const known = readName(cx.world.anims, cx, p);
      if (known.length) return known;
      const t = cx.toks[p];
      return t && (t.kind === 'quote' || newName(t)) ? [{ end: p + 1, v: { r: 'name', s: t.raw }, shown: t.raw, guess: 1 }] : [];
    }
    case 'key': return readKey(cx, p);
    case 'color': return readColor(cx, p);
    case 'emoji': return readEmoji(cx, p);
    case 'seconds': return readSeconds(cx, p);
    case 'degrees': return readDegrees(cx, p);
    case 'direction': return readDirection(cx, p);
    case 'compare': return readCompare(cx, p);
    default: return readText(cx, p);
  }
}
