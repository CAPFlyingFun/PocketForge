// say/tokens.ts
// ------------------------------------------------------------
// 💬 A SENTENCE AS WORDS, the way the phrase grammar (words/types.ts) reads them:
//   • lower-cased, ’ and ‘ made '; a word holds letters, digits, ' and _ (and the dots of Player.hp, 0.5, self.x);
//   • the signs % + - * / = < > ! are words of their own ("20%" is 20, then %), but a - written against a number
//     ("-3") is the number's own, and a ! that ends a word ("Nice!") ends a sentence;
//   • commas (and colons) are kept as a word of their own -- a comma may part two clauses -- and full stops, ;, ? and !
//     at a word's end part SENTENCES ("When tapped, add 1. Play pop." is two);
//   • quoted text ("game over", “game over”, ‘hi’, 'hi') is ONE word, its case and its marks kept, for a text slot;
//   • code written as code stays one word: random(1, 5), nearest('Rock');
//   • contractions are said out ("it's" is it is, "isn't" is is not) and a possessive is a word of its own ("the
//     ship's hp" is the ship 's hp) -- phrases are read the same way, so "when it's tapped" in a pack and "when it is
//     tapped" in a sentence are the same words;
//   • a number written against its unit is two words ("300ms" is 300 ms, "2x" is 2 x).
// A PLURAL IS ITS SINGULAR ("rocks" is "rock"): each word keeps both, and two words are the same when either agrees.
// Pure and small: no packs or project here (say/compile.ts gives each word its synonym's meaning).
// ------------------------------------------------------------

/** What a word is. */
export type TokKind =
  /** a word: letters, digits, ', _, a dotted name (Player.hp), a colour (#ff0000) */
  | 'word'
  /** a number (25, -3, 0.5) */
  | 'num'
  /** one of the signs % + - * / = < > ! */
  | 'sign'
  /** quoted text, one word, its marks and case kept */
  | 'quote'
  /** code written as code: random(1, 5) */
  | 'code'
  /** a possessive: the 's of "the ship's" */
  | 'poss'
  /** a comma (or a colon): it may part two clauses */
  | 'comma'
  /** an emoji: ⭐ 🚀 */
  | 'emoji';

/** One word of a sentence. */
export interface Tok {
  /** As typed: its case kept (a name or a message's words go in as they were typed). */
  raw: string;
  /** Lower-cased, ’ made '. */
  w: string;
  /** The word as the packs that are on mean it: a synonym's first word ("health" → "hp"). Set by keyTokens. */
  k: string;
  /** The same, of its singular ("rocks" → "rock"). Set by keyTokens. */
  ks: string;
  kind: TokKind;
  /** A number's value. */
  num?: number;
  /** Where it is in the text typed (start, end). */
  start: number;
  end: number;
  /** Written against the word before it, with no space between ("20%", "twenty-five", "Ship's"). */
  glued: boolean;
}

/** The signs that are words of their own (words/grammar.ts SIGNS). */
const SIGN_CHARS = '%+-*/=<>!';
const WORD_CHAR = /[\p{L}\p{N}_'’#$°]/u;
const PICTO = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/u;

/** Contractions said out (a phrase's words and a sentence's alike). */
const CONTRACTIONS: Record<string, string[]> = {
  "it's": ['it', 'is'], "that's": ['that', 'is'], "there's": ['there', 'is'], "here's": ['here', 'is'], "what's": ['what', 'is'],
  "who's": ['who', 'is'], "he's": ['he', 'is'], "she's": ['she', 'is'], "let's": ['let', 'us'],
  "isn't": ['is', 'not'], "aren't": ['are', 'not'], "wasn't": ['was', 'not'], "weren't": ['were', 'not'],
  "don't": ['do', 'not'], "doesn't": ['does', 'not'], "didn't": ['did', 'not'], "can't": ['can', 'not'], cannot: ['can', 'not'],
  "won't": ['will', 'not'], "wouldn't": ['would', 'not'], "shouldn't": ['should', 'not'], "couldn't": ['could', 'not'],
  "hasn't": ['has', 'not'], "haven't": ['have', 'not'], "i'm": ['i', 'am'], "i've": ['i', 'have'], "i'd": ['i', 'would'],
  "i'll": ['i', 'will'], "you're": ['you', 'are'], "they're": ['they', 'are'], "we're": ['we', 'are'], "you'll": ['you', 'will'],
  "it'll": ['it', 'will'], "that'll": ['that', 'will'], "we'll": ['we', 'will'], "they'll": ['they', 'will'],
};

/** A word as phrases and sentences compare it: lower-cased, ’ and ‘ made ' (words/grammar.ts normWord). */
export const normalize = (w: string) => w.toLowerCase().replace(/[’‘]/g, "'");

/**
 * One written word as the words it says: a contraction said out ("it's" → it, is), a possessive parted ("ship's" →
 * ship, 's), a number and its unit parted ("300ms" → 300, ms). Already lower-cased.
 */
export function splitWords(w: string): string[] {
  if (CONTRACTIONS[w]) return CONTRACTIONS[w].slice();
  const poss = /^(.+?)(?:'s|s')$/.exec(w);
  if (poss && poss[1].length >= 1 && !/'/.test(poss[1])) return [w.endsWith("s'") ? `${poss[1]}s` : poss[1], "'s"];
  const unit = /^(-?\d+(?:\.\d+)?)([a-z%°]+)$/.exec(w);
  if (unit) return [unit[1], unit[2]];
  return [w];
}

/** Words that end in s and aren't plurals (a plural's s is taken off: "rocks" is "rock"). */
const NOT_PLURAL = new Set(['its', 'this', 'his', 'hers', 'ours', 'yours', 'theirs', 'is', 'as', 'us', 'was', 'has', 'does', 'yes',
  'plus', 'minus', 'bus', 'gas', 'always', 'perhaps', 'lens', 'news', 'series', 'species', 'canvas', 'atlas', 'alias', 'bonus',
  'status', 'focus', 'radius', 'virus', 'chaos', 'axis', 'basis', 'thus', 'whereas', 'towards', 'afterwards', 'sideways', 'nowadays']);

/** A word's singular ("rocks" → rock, "enemies" → enemy, "touches" → touch, "bosses" → boss); not a plural: itself. */
export function singular(w: string): string {
  if (w.length < 3 || NOT_PLURAL.has(w) || !/^[a-z]+$/.test(w)) return w;
  if (w.length > 4 && /[^aeiou]ies$/.test(w)) return w.slice(0, -3) + 'y';
  if (/(ch|sh|x|z|ss)es$/.test(w)) return w.slice(0, -2);
  if (/(ss|us|is)$/.test(w)) return w;
  if (w.endsWith('s')) return w.slice(0, -1);
  return w;
}

/** A name's words: "Player_Ship1" → player ship 1; "BigRock" → big rock; "pop.mp3" → pop mp3. */
export function nameWords(name: string): string[] {
  return String(name ?? '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/(\d)([A-Za-z])/g, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((x) => normalize(x));
}

/** Read a number written in digits ("25", "-3", "0.5", ".5"). */
const DIGITS = /^-?(?:\d+(?:\.\d+)?|\.\d+)$/;

/** Every word of a text, its sentences apart (a full stop, ;, ? or ! ends one). */
export function tokenize(text: string): Tok[][] {
  const s = String(text ?? '');
  const sentences: Tok[][] = [];
  let cur: Tok[] = [];
  let lastEnd = -2;
  const stop = () => { if (cur.length) sentences.push(cur); cur = []; };
  const add = (raw: string, kind: TokKind, start: number, end: number, glued = start === lastEnd) => {
    lastEnd = end;
    const w = kind === 'quote' || kind === 'code' ? raw.trim() : normalize(raw);
    const t: Tok = { raw, w, k: w, ks: w, kind, start, end, glued };
    if (kind === 'num') t.num = Number(raw);
    cur.push(t);
  };
  /** A word read: said out into the words it is. */
  const addWord = (raw: string, start: number, end: number) => {
    const lower = normalize(raw);
    if (DIGITS.test(lower)) { add(raw, 'num', start, end); return; }
    const parts = splitWords(lower);
    if (parts.length === 1) { add(raw, 'word', start, end); return; }
    // (the parts share the word's place; the first keeps its spacing, the rest are written against it)
    const glued = start === lastEnd;
    let rawLeft = raw;
    parts.forEach((part, k) => {
      const kind: TokKind = part === "'s" ? 'poss' : DIGITS.test(part) ? 'num' : 'word';
      // (its own letters as typed, where they can be found; else the part itself)
      const at = normalize(rawLeft).indexOf(part);
      const r = at >= 0 && part !== "'s" ? rawLeft.slice(at, at + part.length) : part;
      if (at >= 0 && part !== "'s") rawLeft = rawLeft.slice(at + part.length);
      add(r, kind, start, end, k > 0 ? true : glued);
    });
  };
  let i = 0;
  while (i < s.length) {
    const cp = s.codePointAt(i)!;
    const full = String.fromCodePoint(cp);
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }
    // ---- quoted text: one word ----
    const prev = i > 0 ? s[i - 1] : ' ';
    if (ch === '"' || ch === '“' || ch === '‘' || ch === '«' || (ch === "'" && /[\s(,:]/.test(prev))) {
      const close = ch === '“' ? ['”', '"'] : ch === '‘' ? ['’', "'"] : ch === '«' ? ['»'] : [ch];
      let j = -1;
      for (const c of close) { const at = s.indexOf(c, i + 1); if (at > i && (j < 0 || at < j)) j = at; }
      if (j > i) { add(s.slice(i + 1, j), 'quote', i, j + 1); i = j + 1; continue; }
      i++;
      continue;
    }
    if (ch === ',' || ch === ':') { add(ch, 'comma', i, i + 1); i++; continue; }
    if (ch === ';' || ch === '?') { stop(); i++; continue; }
    if (ch === '!') {
      if (s[i + 1] === '=') { add('!', 'sign', i, i + 1); i++; continue; }
      stop(); i++; continue;
    }
    if (ch === '.' && !/\d/.test(s[i + 1] ?? '')) { stop(); i++; continue; }
    if ('()[]{}'.includes(ch)) { i++; continue; }
    if (ch === '&') { add('and', 'word', i, i + 1); i++; continue; }
    // (a - against a number, not against the word before it: the number's own sign)
    if (ch === '-' && /[\d.]/.test(s[i + 1] ?? '') && !WORD_CHAR.test(prev)) {
      let j = i + 1;
      while (j < s.length && /[\d.]/.test(s[j]) && !(s[j] === '.' && !/\d/.test(s[j + 1] ?? ''))) j++;
      // ("-3%", "-3s": its unit is a word of its own)
      addWord(s.slice(i, j), i, j);
      i = j;
      continue;
    }
    if (SIGN_CHARS.includes(ch)) { add(ch, 'sign', i, i + 1); i++; continue; }
    if (PICTO.test(full)) {
      // an emoji and what joins it (a skin tone, a variation, a zero-width joiner and the next one, a keycap)
      let j = i + full.length;
      for (;;) {
        const c = s.codePointAt(j);
        if (c === undefined) break;
        const cs = String.fromCodePoint(c);
        if (c === 0xfe0f || c === 0x20e3 || (c >= 0x1f3fb && c <= 0x1f3ff) || (c >= 0xe0020 && c <= 0xe007f)) { j += cs.length; continue; }
        if (c === 0x200d) {
          const n = s.codePointAt(j + 1);
          if (n !== undefined && PICTO.test(String.fromCodePoint(n))) { j += 1 + String.fromCodePoint(n).length; continue; }
          j += 1; continue;
        }
        // (two regional letters make a flag)
        if (c >= 0x1f1e6 && c <= 0x1f1ff && cp >= 0x1f1e6 && cp <= 0x1f1ff && j === i + 2) { j += cs.length; continue; }
        break;
      }
      add(s.slice(i, j), 'emoji', i, j);
      i = j;
      continue;
    }
    if (WORD_CHAR.test(ch) || (ch === '.' && /\d/.test(s[i + 1] ?? ''))) {
      let j = i;
      while (j < s.length) {
        const c = s[j];
        if (WORD_CHAR.test(c)) { j++; continue; }
        // (a dot between two word characters stays: Player.hp, 0.5, self.x)
        if (c === '.' && j > i && WORD_CHAR.test(s[j - 1]) && WORD_CHAR.test(s[j + 1] ?? '')) { j++; continue; }
        if (c === '.' && j === i && /\d/.test(s[j + 1] ?? '')) { j++; continue; }
        break;
      }
      let raw = s.slice(i, j);
      // code written as code: name( … ) is one word
      if (s[j] === '(' && /^[A-Za-z_$][\w$.]*$/.test(raw)) {
        let depth = 0, k = j;
        for (; k < s.length; k++) {
          if (s[k] === '(') depth++;
          else if (s[k] === ')') { depth--; if (depth === 0) { k++; break; } }
        }
        if (depth === 0) { add(s.slice(i, k), 'code', i, k); i = k; continue; }
      }
      // (a ' that closes a word, "players'", is its possessive; one that's left alone is dropped)
      raw = raw.replace(/^['’]+/, '');
      if (!raw) { i = j; continue; }
      addWord(raw, i, j);
      i = j;
      continue;
    }
    // anything else (a symbol on its own): nothing
    i++;
  }
  stop();
  return sentences;
}

/** The text a run of words was typed as (its case and its marks kept): a text slot's value. */
export function typed(text: string, toks: Tok[], from: number, to: number): string {
  if (to <= from) return '';
  if (to - from === 1 && toks[from].kind === 'quote') return toks[from].raw;
  return text.slice(toks[from].start, toks[to - 1].end).replace(/\s+/g, ' ').trim();
}

// ============================================================
// Words that are said round what's meant
// ============================================================
/**
 * 🫧 FILLER WORDS: they may come anywhere -- inside a phrase or between two -- and are never "not caught". A phrase
 * that has one uses it ("add {amount} to [the] score"); one that hasn't steps past it.
 */
export const FILLER = new Set([
  'the', 'a', 'an', 'please', 'pls', 'plz', 'my', 'our', 'your', 'its', 'his', 'her', 'their', 'just', 'also', 'so', 'now',
  'really', 'very', 'kindly', 'can', 'could', 'would', 'will', 'should', 'shall', 'you', 'we', 'let', 'lets', 'want', 'wanna',
  'need', 'to', 'of', 'by', 'at', 'on', 'in', 'into', 'onto', 'with', 'for', 'from', 'as', 'is', 'are', 'was', 'were', 'be',
  'being', 'been', 'am', 'do', 'does', 'did', 'gets', 'got', 'has', 'have', 'had', 'that', 'which', 'there', 'some', 'any',
  'value', 'variable', 'var', 'number', 'amount', 'px', 'pixel', 'pixels', "'s", 'and', 'then', 'or', 'but', 'okay', 'ok',
  'hey', 'actually', 'maybe', 'too',
]);
/** Fillers a text slot never starts with: they're the phrase's own small words ("rename Ship TO Hero"). */
export const NOT_TEXT_START = new Set(['to', 'of', 'by', 'at', 'on', 'in', 'into', 'onto', 'with', 'for', 'from', 'as', 'is', 'are',
  'was', 'were', 'be', 'and', 'then', 'or', 'but', 'that', 'which', "'s"]);
/** Words that join actions ("add 1 and play pop", "…, then…"): fillers too. */
export const JOINERS = new Set(['and', 'then', 'also', 'or', 'but', 'plus', 'after', 'afterwards', 'next']);
/** "it", "this", "me"… in a phrase: the node it's about -- a node's name may stand there ("make the rock draggable"). */
export const SELF_WORDS = new Set(['it', 'this', 'me', 'myself', 'itself', 'self', 'i', 'him', 'herself', 'himself', 'yourself']);
/** Pronouns a sentence may use for the node it's about (or, touching something, for the thing touched). */
export const PRONOUNS = new Set(['it', 'this', 'me', 'myself', 'itself', 'self', 'i', 'them', 'him', 'her', 'they', 'that', 'herself', 'himself', 'themselves', 'yourself']);
/** Of those, the ones that can mean the thing touched ("when the ship touches a rock, destroy it"). */
export const FAR_PRONOUNS = new Set(['it', 'them', 'that', 'him', 'her', 'they']);
/** Words a when / if clause starts with: an event's or a condition's subject may come after one ("when the ship is tapped"). */
export const INTRODUCERS = new Set(['when', 'whenever', 'if', 'once', 'while', 'unless', 'as', 'after', 'every', 'each']);

/** Whether a word may be stepped past: a filler (a comma isn't: phrases never reach across one). */
export const isFiller = (t: Tok | undefined) => !!t && (t.kind === 'word' || t.kind === 'poss') && FILLER.has(t.w);
/** Whether a word costs nothing left over: a filler, a joiner, a comma. */
export const isFree = (t: Tok | undefined) => !!t && (t.kind === 'comma' || isFiller(t) || (t.kind === 'word' && JOINERS.has(t.w)));
