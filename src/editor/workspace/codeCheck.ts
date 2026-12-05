// editor/workspace/codeCheck.ts
// ------------------------------------------------------------
// 🩺 What the Code window tells you about code, and how sure it is.
//   ERROR   = confirmed: the code can't even be read (the game would report the same thing when it starts).
//   WARNING = uncertain: it may be exactly what you meant (a new variable, a name from another node). It never changes
//             your code, renames anything or "fixes" a name for you: it says what it noticed, and what it knows.
// (Joshua, 2026-12-04: `scor += 1` is not automatically an error; a bare name is a variable of this node, as in GML.)
// Pure: no page, no project: the Code window hands in what the project knows.
// ------------------------------------------------------------

export interface Diag { line: number; severity: 'error' | 'warning'; message: string }
export interface Known { names: Set<string>; }

const KEYWORDS = new Set(['var', 'let', 'const', 'if', 'else', 'for', 'while', 'do', 'return', 'function', 'true', 'false', 'null', 'undefined', 'break', 'continue', 'switch', 'case', 'default', 'new', 'this', 'in', 'of', 'typeof', 'with', 'try', 'catch', 'finally', 'throw', 'delete', 'void', 'instanceof', 'async', 'await', 'class']);
export const CODE_GLOBALS = new Set(['self', 'game', 'global', 'other', 'random', 'irandom', 'pick', 'shuffle', 'pickFrom', 'dt', 'Math', 'Number', 'String', 'Array', 'Object', 'JSON', 'console', 'parseInt', 'parseFloat', 'isNaN', 'Infinity', 'NaN']);

/** The code with its strings and comments blanked (same length, same lines): what is left is code to look at. */
export function blank(code: string): string {
  return code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/g, (m) => m.replace(/[^\n]/g, ' '));
}

const readable = (code: string): string | null => {
  try { new Function('self', 'game', 'other', code); return null; } catch (e) { return (e as Error).message; }
};
// (a half-written block at the end of a prefix says this, which is not where the mistake is)
const UNFINISHED = /end of input|Unterminated|Unexpected end|Invalid or unexpected token/i;

function levenshtein(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

export function checkCode(code: string, known: Known): Diag[] {
  const out: Diag[] = [];
  if (!code.trim()) return out;
  const lines = code.split('\n');
  const err = readable(code);
  if (err) {
    // (which line: the first one where the code so far is wrong in a way more writing can't mend)
    let at = lines.length;
    if (lines.length <= 400) for (let L = 1; L <= lines.length; L++) {
      const m = readable(lines.slice(0, L).join('\n'));
      if (m && !UNFINISHED.test(m)) { at = L; break; }
    }
    out.push({ line: at, severity: 'error', message: err });
  }
  // ⚠ a name set at the start of a statement that this project doesn't know: a typo, or a new variable of this node
  const clean = blank(code).split('\n');
  const declared = new Set<string>();
  for (const l of clean) for (const m of l.matchAll(/\b(?:var|let|const)\s+([A-Za-z_$][\w$]*)/g)) declared.add(m[1]);
  for (const l of clean) for (const m of l.matchAll(/\bfunction\s*[\w$]*\s*\(([^)]*)\)/g)) for (const p of m[1].split(',')) declared.add(p.trim().split('=')[0].trim());
  for (const l of clean) for (const m of l.matchAll(/\bfor\s*\(\s*(?:var|let|const)\s+([A-Za-z_$][\w$]*)/g)) declared.add(m[1]);
  const seen = new Set<string>();
  clean.forEach((l, i) => {
    const m = /(?:^|[;{}]|\))\s*([A-Za-z_$][\w$]*)\s*(?:[-+*/%]|\*\*)?=(?!=)/.exec(l);
    if (!m) return;
    const n = m[1];
    if (KEYWORDS.has(n) || CODE_GLOBALS.has(n) || declared.has(n) || known.names.has(n) || seen.has(n)) return;
    seen.add(n);
    const near = [...known.names].filter((k) => levenshtein(k.toLowerCase(), n.toLowerCase()) <= Math.max(1, Math.floor(n.length / 4)))[0];
    out.push({ line: i + 1, severity: 'warning', message: `“${n}” isn't a variable this project knows yet.${near ? ` It does know “${near}”.` : ''} If it is a new one, that's fine: add it to Variables, or write var ${n} = … for one just for this event. (Nothing was changed.)` });
  });
  return out;
}
