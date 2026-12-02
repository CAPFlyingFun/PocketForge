// gml/lex.ts
// ------------------------------------------------------------
// 🎮 A SCRIPT, READ AS TOKENS: GameMaker's GML and PocketForge's own JavaScript, mixed. Words (names), numbers
// (12, 0.5, $FF, 0xFF), strings ("…", '…', @"…" GML's verbatim ones, `…` JavaScript's), signs (+=, ==, <>, &&, ^^…)
// and comments (// and /* */, and GML's #region lines), each with where it is (its offsets and its line).
//
// A phone types smart punctuation: “curly” quotes are read as quotes, and — (iOS's -- ) as --, ≠ ≤ ≥ as != <= >=.
// What can't be read at all -- a string or a /* comment never closed -- is a problem, said with its line.
// Pure: no page.
// ------------------------------------------------------------

/** What a token is. */
export type TokKind =
  /** a word: a name, a keyword (if, var), a word-sign (and, or, not, mod, div) */
  | 'id'
  /** a number */
  | 'num'
  /** a string: "…", '…', @"…" (GML's verbatim), “…” (a phone's), $"…" (GML's template: not turned into blocks) */
  | 'str'
  /** a JavaScript `…` template string, kept as it is */
  | 'tmpl'
  /** a sign or a bracket: + += == ( ) { } ; , . … (and any character that isn't one of the above) */
  | 'op'
  /** a GML #macro / #define line, whole */
  | 'hash';

export interface Tok {
  k: TokKind;
  /** Its text as typed. */
  t: string;
  /** Its value: a sign as code means it (— is --, := is =, ≠ is !=), a string's letters, a number's JavaScript form
   *  ($FF is 0xFF); a word's text. */
  v: string;
  /** Where it starts and ends (offsets into the script). */
  s: number;
  e: number;
  /** Its line, from 1. */
  line: number;
  /** The first token on its line (a line break -- or the script's start -- comes before it). */
  nl: boolean;
  /** A string's quote: '"', "'", '@' (verbatim), 'curly', '$' (GML's template string). */
  q?: string;
}

/** A comment: // …, /* … *\/, or a GML #region / #endregion line. */
export interface Comment { s: number; e: number; line: number; text: string }

export interface Lexed {
  src: string;
  toks: Tok[];
  comments: Comment[];
  /** What couldn't be read: a string or a comment never closed. */
  problems: string[];
  /** Where each line starts (offsets). */
  lineStarts: number[];
}

/** Signs, longest first (so >>= is one sign, not > and >=). */
const SIGNS = [
  '>>>=', '...', '===', '!==', '**=', '<<=', '>>=', '>>>', '??=', '&&=', '||=',
  '==', '!=', '<=', '>=', '<>', '&&', '||', '^^', '??', '?.', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=',
  '<<', '>>', '=>', '**', ':=',
];
/** The signs by their first character, longest first. */
const SIGNS_BY_FIRST = new Map<string, string[]>();
for (const sign of SIGNS) { const l = SIGNS_BY_FIRST.get(sign[0]) ?? []; l.push(sign); SIGNS_BY_FIRST.set(sign[0], l); }
/** A phone's signs, read as code's own. */
const PHONE_SIGNS: Record<string, string> = { '—': '--', '≠': '!=', '≤': '<=', '≥': '>=' };
const OPEN_QUOTES: Record<string, string[]> = {
  '"': ['"'], "'": ["'"],
  '“': ['”', '“', '"'], '”': ['”', '“', '"'],
  '‘': ['’', '‘', "'"], '’': ['’', '‘', "'"],
};
/** Spaces: and a phone's no-break space, line and paragraph separators, a byte-order mark. */
const SPACES = new Set([0x20, 0x09, 0x0a, 0x0d, 0x0c, 0x0b, 0xa0, 0x2028, 0x2029, 0xfeff]);
const isSpace = (c: string) => SPACES.has(c.charCodeAt(0));
const isDigit = (c: string) => c >= '0' && c <= '9';
const isHex = (c: string) => (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
const isAsciiStart = (c: string) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_' || c === '$';
const isIdStart = (c: string) => isAsciiStart(c) || (c.charCodeAt(0) > 0x7f && /^\p{L}$/u.test(c));
const isIdPart = (c: string) => isAsciiStart(c) || isDigit(c) || (c.charCodeAt(0) > 0x7f && /^[\p{L}\p{Nd}\p{Mn}\p{Mc}]$/u.test(c));

/** Where each line starts. */
export function lineStartsOf(src: string): number[] {
  const out = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') out.push(i + 1);
  return out;
}
/** The line (from 1) an offset is on. */
export function lineAt(starts: number[], at: number): number {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= at) lo = mid; else hi = mid - 1; }
  return lo + 1;
}

/** A string's escapes (\n \t \" \\ A …) as its letters. */
function unescape(body: string): string {
  return body.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[0-7]{1,3}|\r\n|[\s\S])/g, (_, c: string) => {
    if (c[0] === 'u') return String.fromCodePoint(parseInt(c[1] === '{' ? c.slice(2, -1) : c.slice(1), 16));
    if (c[0] === 'x') return String.fromCharCode(parseInt(c.slice(1), 16));
    if (/^[0-7]+$/.test(c)) return c === '0' ? '\0' : String.fromCharCode(parseInt(c, 8));
    return ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', '\n': '', '\r\n': '' } as Record<string, string>)[c] ?? c;
  });
}

/**
 * Read a script into tokens and comments. Never throws: a string or a comment that's never closed is a problem
 * (and the rest of the script is that string or comment).
 */
export function lex(src: string): Lexed {
  const toks: Tok[] = [];
  const comments: Comment[] = [];
  const problems: string[] = [];
  const starts = lineStartsOf(src);
  const line = (at: number) => lineAt(starts, at);
  let i = 0;
  let lastEnd = 0;
  /** (only spaces since the line began: a # here starts a GML directive) */
  const atLineStart = (at: number) => { for (let k = at - 1; k >= 0; k--) { if (src[k] === '\n') return true; if (!isSpace(src[k])) return false; } return true; };
  const push = (k: TokKind, s: number, e: number, v: string, q?: string) => {
    const between = src.slice(lastEnd, s);
    toks.push({ k, t: src.slice(s, e), v, s, e, line: line(s), nl: toks.length === 0 || between.includes('\n'), ...(q ? { q } : {}) });
    lastEnd = e;
  };
  /** A quoted string from `at` (its opening quote there): where it ends, or -1 (never closed on its line). */
  const quoted = (at: number, closers: string[], multiline: boolean, escapes: boolean): number => {
    let k = at + 1;
    while (k < src.length) {
      const c = src[k];
      if (escapes && c === '\\') { k += 2; continue; }
      if (closers.includes(c)) return k + 1;
      if (c === '\n' && !multiline) return -1;
      k++;
    }
    return -1;
  };
  while (i < src.length) {
    const c = src[i];
    if (isSpace(c)) { i++; continue; }
    // ---- comments ----
    if (c === '/' && src[i + 1] === '/') {
      let k = src.indexOf('\n', i);
      if (k < 0) k = src.length;
      if (src[k - 1] === '\r') k--;
      comments.push({ s: i, e: k, line: line(i), text: src.slice(i, k) });
      i = k;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const k = src.indexOf('*/', i + 2);
      if (k < 0) { problems.push(`line ${line(i)}: a /* comment is never closed (no */)`); comments.push({ s: i, e: src.length, line: line(i), text: src.slice(i) }); i = src.length; break; }
      comments.push({ s: i, e: k + 2, line: line(i), text: src.slice(i, k + 2) });
      i = k + 2;
      continue;
    }
    // ---- GML's # lines: #region / #endregion are comments; #macro, #define… a line of their own ----
    if (c === '#' && atLineStart(i)) {
      let k = src.indexOf('\n', i);
      if (k < 0) k = src.length;
      if (src[k - 1] === '\r') k--;
      const text = src.slice(i, k);
      if (/^#(end)?region\b/i.test(text)) comments.push({ s: i, e: k, line: line(i), text });
      else push('hash', i, k, text);
      i = k;
      continue;
    }
    // ---- strings ----
    if (c === '@' && (src[i + 1] === '"' || src[i + 1] === "'")) {
      const end = quoted(i + 1, [src[i + 1]], true, false);
      if (end < 0) { problems.push(`line ${line(i)}: a string is never closed (no ${src[i + 1]})`); push('str', i, src.length, src.slice(i + 2), '@'); i = src.length; break; }
      push('str', i, end, src.slice(i + 2, end - 1), '@');
      i = end;
      continue;
    }
    if (c === '$' && src[i + 1] === '"') {
      const end = quoted(i + 1, ['"'], false, true);
      if (end < 0) { problems.push(`line ${line(i)}: a string is never closed (no ")`); push('str', i, src.length, '', '$'); i = src.length; break; }
      push('str', i, end, src.slice(i + 2, end - 1), '$');
      i = end;
      continue;
    }
    if (OPEN_QUOTES[c]) {
      const curly = c !== '"' && c !== "'";
      const end = quoted(i, OPEN_QUOTES[c], false, true);
      if (end < 0) { problems.push(`line ${line(i)}: a string is never closed (no ${curly ? '”' : c})`); push('str', i, src.length, '', curly ? 'curly' : c); i = src.length; break; }
      push('str', i, end, unescape(src.slice(i + 1, end - 1)), curly ? 'curly' : c);
      i = end;
      continue;
    }
    if (c === '`') {
      const end = templateEnd(src, i, quoted);
      if (end < 0) { problems.push(`line ${line(i)}: a \` string is never closed`); push('tmpl', i, src.length, src.slice(i)); i = src.length; break; }
      push('tmpl', i, end, src.slice(i, end));
      i = end;
      continue;
    }
    // ---- numbers ----
    if (c === '$' && isHex(src[i + 1] ?? '') && !isIdPart(src[i - 1] ?? ' ')) {
      let k = i + 1;
      while (k < src.length && (isHex(src[k]) || src[k] === '_')) k++;
      if (!isIdPart(src[k] ?? ' ')) { push('num', i, k, '0x' + src.slice(i + 1, k)); i = k; continue; }
    }
    if (isDigit(c) || (c === '.' && isDigit(src[i + 1] ?? ''))) {
      let k = i;
      if (c === '0' && /[xXbBoO]/.test(src[i + 1] ?? '')) {
        k += 2;
        while (k < src.length && (isHex(src[k]) || src[k] === '_')) k++;
      } else {
        while (k < src.length && (isDigit(src[k]) || src[k] === '_')) k++;
        if (src[k] === '.' && src[k + 1] !== '.') { k++; while (k < src.length && (isDigit(src[k]) || src[k] === '_')) k++; }
        if (/[eE]/.test(src[k] ?? '') && (isDigit(src[k + 1] ?? '') || (/[+-]/.test(src[k + 1] ?? '') && isDigit(src[k + 2] ?? '')))) { k += 2; while (k < src.length && isDigit(src[k])) k++; }
      }
      if (src[k] === 'n') k++;
      push('num', i, k, src.slice(i, k));
      i = k;
      continue;
    }
    // ---- words ----
    if (isIdStart(c)) {
      let k = i + 1;
      while (k < src.length && isIdPart(src[k])) k++;
      push('id', i, k, src.slice(i, k));
      i = k;
      continue;
    }
    // ---- signs ----
    if (PHONE_SIGNS[c]) { push('op', i, i + 1, PHONE_SIGNS[c]); i++; continue; }
    const sign = SIGNS_BY_FIRST.get(c)?.find((s) => src.startsWith(s, i));
    if (sign) {
      // (?. only before a name: a ? b : .5 is a choice, not ?.)
      if (sign === '?.' && isDigit(src[i + 2] ?? '')) { push('op', i, i + 1, '?'); i++; continue; }
      push('op', i, i + sign.length, sign === ':=' ? '=' : sign);
      i += sign.length;
      continue;
    }
    // (a surrogate pair -- an emoji -- is one character)
    const cp = src.codePointAt(i)!;
    const len = cp > 0xffff ? 2 : 1;
    push('op', i, i + len, src.slice(i, i + len));
    i += len;
  }
  return { src, toks, comments, problems, lineStarts: starts };
}

/**
 * Where a `template string` that starts at `at` ends (just past its closing `), or -1: past any ${ … } in it, and the
 * strings and templates inside those.
 */
function templateEnd(src: string, at: number, quoted: (at: number, closers: string[], multiline: boolean, escapes: boolean) => number): number {
  let k = at + 1;
  while (k < src.length) {
    const d = src[k];
    if (d === '\\') { k += 2; continue; }
    if (d === '`') return k + 1;
    if (d === '$' && src[k + 1] === '{') {
      // (code inside: to the } that closes it)
      k += 2;
      let depth = 1;
      while (k < src.length && depth > 0) {
        const e = src[k];
        if (e === '"' || e === "'") { const end = quoted(k, [e], false, true); if (end < 0) return -1; k = end; continue; }
        if (e === '`') { const end = templateEnd(src, k, quoted); if (end < 0) return -1; k = end; continue; }
        if (e === '{') depth++;
        else if (e === '}') depth--;
        k++;
      }
      if (depth > 0) return -1;
      continue;
    }
    k++;
  }
  return -1;
}

/** What a closing bracket closes. */
const PAIR: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

/** Brackets that don't pair up: a ( never closed, a } with no { before it, a ( closed by ]… (none: fine). */
export function bracketProblems(toks: Tok[]): string[] {
  const stack: Tok[] = [];
  for (const t of toks) {
    if (t.k !== 'op') continue;
    if (t.v === '(' || t.v === '[' || t.v === '{') stack.push(t);
    else if (t.v === ')' || t.v === ']' || t.v === '}') {
      const open = stack.pop();
      if (!open) return [`line ${t.line}: a ${t.v} with no ${PAIR[t.v]} before it`];
      if (open.v !== PAIR[t.v]) return [`line ${t.line}: a ${open.v} (line ${open.line}) is closed by ${t.v}`];
    }
  }
  const open = stack.pop();
  return open ? [`line ${open.line}: a ${open.v} is never closed`] : [];
}
