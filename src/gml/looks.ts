// gml/looks.ts
// ------------------------------------------------------------
// 🎮 CODE OR A SENTENCE? Whether something typed is code (GML or PocketForge's own) -- "hp -= 1", "instance_destroy();",
// "if (x > 3) {", "score += 10" -- or a sentence Say it can read -- "add 10 to the score", "when tapped play pop",
// "make the ship red".
//
// Code has signs a sentence hasn't (= += ++ == ; { } a call's name( a member's a.b), and a sentence has what code
// hasn't: two words side by side ("the score", "play pop") -- in code, two names only stand side by side after a
// keyword (var x, if hp…) or where a statement ends and the next begins without a ; (x = 1 y = 2).
// Pure: no page.
// ------------------------------------------------------------
import { lex, type Tok } from './lex';

/** Words that start code's statements. */
const KEYWORDS = new Set([
  'if', 'else', 'var', 'let', 'const', 'globalvar', 'static', 'with', 'for', 'while', 'do', 'until', 'repeat', 'switch',
  'case', 'default', 'return', 'exit', 'break', 'continue', 'function', 'enum', 'try', 'catch', 'finally', 'throw', 'new',
  'delete', 'typeof', 'then', 'begin', 'end', 'void', 'class',
]);
/** GML's words for signs: "a and b" isn't two words side by side. */
const WORD_SIGNS = new Set(['and', 'or', 'xor', 'mod', 'div', 'not', 'then', 'in', 'of', 'instanceof']);
/** A statement all by itself. */
const LONE = new Set(['exit', 'break', 'continue', 'return', 'else', 'begin', 'end']);
/** Signs only code has. */
const STRONG = new Set([
  '=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '>>>=', '**=', '??=', '&&=', '||=', '++', '--',
  '==', '!=', '===', '!==', '<=', '>=', '<>', '&&', '||', '??', '=>', ';', '{', '}', '[',
]);
const ASSIGNS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '>>>=', '**=', '??=', '&&=', '||=']);

const isValue = (t: Tok | undefined) => !!t && (t.k === 'id' || t.k === 'num' || t.k === 'str' || t.k === 'tmpl' || (t.k === 'op' && (t.v === ')' || t.v === ']')));
const isWordish = (t: Tok | undefined) => !!t && (t.k === 'id' || t.k === 'num');
/** A name at `j` that starts a statement of its own: x = …, x++, f(…), a.b… (GML needs no ; between statements). */
function startsStatement(toks: Tok[], j: number): boolean {
  const t = toks[j], n = toks[j + 1];
  if (!t || t.k !== 'id' || !n || n.k !== 'op') return false;
  if (ASSIGNS.has(n.v) || n.v === '++' || n.v === '--') return true;
  return (n.v === '(' || n.v === '.') && t.e === n.s;
}

/** 🎮 Whether what's typed looks like code rather than a sentence. */
export function looksLikeCode(text: string): boolean {
  const src = String(text ?? '').trim();
  if (!src) return false;
  const lx = lex(src);
  // (a comment, or a #region line: code's own)
  if (!lx.toks.length) return lx.comments.length > 0;
  return codeLike(lx.toks);
}

/** The same, for tokens already read (a line of a script: the parser asks it of each line a statement starts on). */
export function codeLike(toks: Tok[]): boolean {
  if (!toks.length) return false;
  if (toks.some((t) => t.k === 'hash')) return true;
  if (toks.length === 1 && ((toks[0].k === 'id' && LONE.has(toks[0].v)) || (toks[0].k === 'op' && (toks[0].v === '{' || toks[0].v === '}')))) return true;
  let signals = 0, sentence = 0, depth = 0;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], n = toks[i + 1], prev = toks[i - 1];
    if (t.k === 'op') {
      if (t.v === '(' || t.v === '[' || t.v === '{') depth++;
      else if (t.v === ')' || t.v === ']' || t.v === '}') depth = Math.max(0, depth - 1);
      if (STRONG.has(t.v)) signals++;
      // a call: name( -- nothing between
      if (t.v === '(' && prev && prev.k === 'id' && prev.e === t.s && !KEYWORDS.has(prev.v)) signals++;
      // a member: a.b -- nothing between
      if ((t.v === '.' || t.v === '?.') && prev && n && prev.e === t.s && t.e === n.s && n.k === 'id' && (prev.k === 'id' || prev.v === ')' || prev.v === ']')) signals++;
      // a comparison between two values
      if ((t.v === '<' || t.v === '>') && isValue(prev) && isValue(n)) signals++;
      continue;
    }
    // two words side by side, outside brackets: a sentence ("add 10", "the score") -- but not before a keyword, where
    // code's next statement starts (if (a) x = 0 else x = 1)
    if (depth === 0 && isWordish(t) && isWordish(n) && !KEYWORDS.has(t.v) && !KEYWORDS.has(n!.v) && !WORD_SIGNS.has(t.v) && !WORD_SIGNS.has(n!.v) && !startsStatement(toks, i + 1)) sentence++;
  }
  if (sentence > 0) return false;
  const first = toks[0];
  return signals > 0 || (first.k === 'id' && KEYWORDS.has(first.v));
}
