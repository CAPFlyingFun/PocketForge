// gml/parse.ts
// ------------------------------------------------------------
// 🎮 A SCRIPT, READ AS STATEMENTS: GML and PocketForge's JavaScript, mixed, each statement with exactly where it is
// in the script (so what's kept as code is kept as it was typed). Statements end with ; or where a line's sum can't
// go on (GML needs no ;). `if (…) … else …`, `{ … }` (and a bare `{ … }`), `var`, `exit`, assignments (= += -= *= /=
// := and the rest), ++ / --, calls -- read in full; `with`, `for`, `while`, `do … until`, `repeat`, `switch`,
// `function`, `return x`, `enum`, `try`, `#macro`… -- read only to know where they end (they stay code).
// A line of plain words ("when tapped play pop") at a statement's start is a statement of its own: 'english'.
//
// Sums are read with JavaScript's order of signs (GML's is the same where it matters); GML's words for signs are
// read as signs (and, or, not, xor, mod, div, <>), and = inside a sum as "is equal" (GML) -- marked, because
// JavaScript reads it as "becomes".
// A statement that can't be read is kept (a 'bad' one) to the end of its line or its ;. One with a body that can't
// be read (if, with, for…) makes the whole script unreadable: its body can't be told from what comes after it.
// ------------------------------------------------------------
import type { Lexed, Tok } from './lex';
import { codeLike } from './looks';

interface At { s: number; e: number }

/** A sum (an expression), with where it is. */
export type Expr = At & (
  | { k: 'num'; t: Tok }
  | { k: 'str'; t: Tok }
  | { k: 'tmpl'; t: Tok }
  | { k: 'id'; name: string; t: Tok }
  | { k: 'paren'; inner: Expr }
  /** ! - + ~ typeof void ++ -- (in front); `ot` the sign as typed (not is !) */
  | { k: 'un'; op: string; ot: string; arg: Expr }
  /** x++ / x-- */
  | { k: 'post'; op: string; arg: Expr }
  /** a sign between two: its JavaScript sign ('&&' for and, '%' for mod, '!=' for <>, '==' for = with `eq`; 'div'
   *  and '^^' are GML's own) */
  | { k: 'bin'; op: string; ot: string; l: Expr; r: Expr; eq?: boolean }
  | { k: 'cond'; c: Expr; a: Expr; b: Expr }
  | { k: 'call'; fn: Expr; args: Expr[] }
  | { k: 'mem'; obj: Expr; name: string; opt: boolean }
  | { k: 'idx'; obj: Expr; index: Expr }
  | { k: 'arr'; items: Expr[] }
  /** read only to know where it ends: a struct, a function, an accessor (list[| i]), new … */
  | { k: 'bad'; why: string }
);

/** A statement: where it is (offsets) and its tokens [ti, tj). */
export type Stmt = At & { ti: number; tj: number } & (
  | { k: 'expr'; expr: Expr }
  | { k: 'assign'; target: Expr; op: string; value: Expr }
  | { k: 'incdec'; target: Expr; op: string }
  /** `thenFrom` / `elseFrom`: where the part after the condition / after else begins (its comments are inside) */
  | { k: 'if'; cond: Expr; then: Stmt | null; else: Stmt | null; thenFrom: number; elseFrom: number }
  /** { … }: `open` just past its {, `close` at its } */
  | { k: 'block'; body: Stmt[]; open: number; close: number }
  | { k: 'var'; kw: string; names: string[] }
  /** exit, or return with nothing */
  | { k: 'exit' }
  | { k: 'with'; target: Expr; body: Stmt | null }
  /** read for where it ends only: it stays code, for `why` */
  | { k: 'other'; kw: string; why: string }
  /** a line of plain words */
  | { k: 'english' }
  /** couldn't be read: `why` */
  | { k: 'bad'; why: string }
);

export class ParseError extends Error {
  constructor(message: string, readonly fatal = false) { super(message); }
}

/** Sign → how tightly it binds (JavaScript's order). */
export const PREC: Record<string, number> = {
  '??': 2, '||': 3, '^^': 3, '&&': 4, '|': 5, '^': 6, '&': 7,
  '==': 8, '!=': 8, '===': 8, '!==': 8,
  '<': 9, '<=': 9, '>': 9, '>=': 9, in: 9, instanceof: 9,
  '<<': 10, '>>': 10, '>>>': 10,
  '+': 11, '-': 11,
  '*': 12, '/': 12, '%': 12, div: 12,
  '**': 13,
};
const SIGN_OPS = new Set(['??', '||', '^^', '&&', '|', '^', '&', '==', '!=', '===', '!==', '<', '<=', '>', '>=', '<<', '>>', '>>>', '+', '-', '*', '/', '%', '**']);
/** GML's words for signs. */
const WORD_OPS: Record<string, string> = { and: '&&', or: '||', xor: '^^', mod: '%', div: 'div', in: 'in', instanceof: 'instanceof' };
/** The ways of setting something. */
export const ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '>>>=', '**=', '??=', '&&=', '||=']);
/** Words that start a statement, and can't be in a sum. */
const STATEMENT_WORDS = new Set(['if', 'else', 'var', 'let', 'const', 'globalvar', 'static', 'while', 'for', 'do', 'until', 'repeat', 'switch', 'case', 'default', 'break', 'continue', 'exit', 'return', 'with', 'enum', 'try', 'catch', 'finally', 'throw', 'then', 'class']);
/** Statements with a body: if one of these can't be read, nothing after it can be told apart from its body. */
const COMPOUND = new Set(['if', 'else', 'with', 'for', 'while', 'repeat', 'do', 'switch', 'function', 'try', 'enum', 'class']);

/**
 * Read a script's statements. Throws a ParseError only when it can't be read at all (a body that can't be read).
 * `english`: lines of plain words are statements of their own (false: a block's own code, which has none).
 */
export function parse(lx: Lexed, english = true): Stmt[] {
  return new Parser(lx, english).list(false);
}

class Parser {
  i = 0;
  readonly toks: Tok[];
  constructor(readonly lx: Lexed, readonly english: boolean) { this.toks = lx.toks; }

  private peek(k = 0): Tok | undefined { return this.toks[this.i + k]; }
  private isOp(t: Tok | undefined, v: string): boolean { return !!t && t.k === 'op' && t.v === v; }
  private isWord(t: Tok | undefined, w: string): boolean { return !!t && t.k === 'id' && t.v === w; }
  private fail(msg: string, fatal = false): never { throw new ParseError(msg, fatal); }
  private where(t: Tok | undefined): string { return t ? `line ${t.line}: ` : 'at the end: '; }
  private expectOp(v: string): Tok {
    const t = this.peek();
    if (!this.isOp(t, v)) this.fail(`${this.where(t)}a ${v} was wanted${t ? ` before “${t.t}”` : ''}`);
    this.i++;
    return t!;
  }
  private semi() { if (this.isOp(this.peek(), ';')) this.i++; }
  /** A statement from token `ti` to where the parser is now. */
  private mk<T extends object>(ti: number, rest: T): Stmt {
    const first = this.toks[ti], last = this.toks[Math.max(ti, this.i - 1)];
    return { s: first.s, e: last.e, ti, tj: Math.max(this.i, ti + 1), ...rest } as unknown as Stmt;
  }
  /** Past a bracket and everything in it (the parser is at its opening one): its closing token. */
  private skipBracket(): Tok {
    const open = this.peek()!;
    const close = open.v === '(' ? ')' : open.v === '[' ? ']' : '}';
    let depth = 0;
    for (; this.i < this.toks.length; this.i++) {
      const t = this.toks[this.i];
      if (t.k !== 'op') continue;
      if (t.v === '(' || t.v === '[' || t.v === '{') depth++;
      else if (t.v === ')' || t.v === ']' || t.v === '}') { depth--; if (depth === 0) { this.i++; return t; } }
    }
    this.fail(`${this.where(open)}a ${open.v} is never closed (no ${close})`);
  }

  // ============================================================
  // Statements
  // ============================================================
  /** Statements up to a } (inside a block) or the end. */
  list(inBlock: boolean): Stmt[] {
    const out: Stmt[] = [];
    while (this.i < this.toks.length) {
      const t = this.peek()!;
      if (inBlock && this.isOp(t, '}')) break;
      if (this.isOp(t, ';')) { this.i++; continue; }
      const at = this.i;
      try {
        const st = this.stmt();
        if (st) out.push(st);
      } catch (err) {
        if (!(err instanceof ParseError)) throw err;
        const first = this.toks[at];
        if (err.fatal || (first.k === 'id' && COMPOUND.has(first.v))) throw new ParseError(err.message, true);
        this.i = at;
        out.push(this.recover(err.message));
      }
    }
    return out;
  }

  /** A statement that can't be read: to its ; or the end of its line (never past a } that closes its block). */
  private recover(why: string): Stmt {
    const ti = this.i;
    let depth = 0, j = ti;
    for (; j < this.toks.length; j++) {
      const t = this.toks[j];
      if (j > ti && t.nl && depth === 0) break;
      if (t.k !== 'op') continue;
      if (t.v === '(' || t.v === '[' || t.v === '{') depth++;
      else if (t.v === ')' || t.v === ']' || t.v === '}') { if (depth === 0) break; depth--; }
      else if (t.v === ';' && depth === 0) { j++; break; }
    }
    // (its brackets are its own: one opened on its line and closed later takes the statement on with it)
    if (depth > 0) for (; j < this.toks.length && depth > 0; j++) { const t = this.toks[j]; if (t.k === 'op') { if ('([{'.includes(t.v)) depth++; else if (')]}'.includes(t.v)) depth--; } }
    if (j === ti) j = ti + 1;
    this.i = j;
    return this.mk(ti, { k: 'bad', why });
  }

  /** One statement (null: nothing -- a lone ;). */
  private stmt(): Stmt | null {
    const t = this.peek()!;
    const ti = this.i;
    if (this.english && (t.nl || ti === 0)) { const end = this.englishLine(); if (end > 0) { this.i = end; return this.mk(ti, { k: 'english' }); } }
    if (this.isOp(t, ';')) { this.i++; return null; }
    if (t.k === 'hash') { this.i++; return this.mk(ti, { k: 'other', kw: '#', why: `${t.t.split(/\s/)[0]} lines stay code` }); }
    if (this.isOp(t, '{')) return this.block();
    if (t.k === 'id') {
      switch (t.v) {
        case 'if': return this.ifStmt();
        case 'with': { this.i++; const target = this.expr(0); const body = this.body('with'); return this.mk(ti, { k: 'with', target, body }); }
        case 'var': case 'let': case 'const': case 'globalvar': case 'static': return this.varStmt();
        case 'exit': this.i++; this.semi(); return this.mk(ti, { k: 'exit' });
        case 'return': {
          this.i++;
          const n = this.peek();
          if (n && !n.nl && !this.isOp(n, ';') && !this.isOp(n, '}')) { this.expr(0); this.semi(); return this.mk(ti, { k: 'other', kw: 'return', why: 'return with a value stays code' }); }
          this.semi();
          return this.mk(ti, { k: 'exit' });
        }
        case 'break': case 'continue': this.i++; this.semi(); return this.mk(ti, { k: 'other', kw: t.v, why: `${t.v} stays code` });
        case 'for': {
          this.i++;
          if (!this.isOp(this.peek(), '(')) this.fail(`${this.where(this.peek())}for wants ( … )`);
          this.skipBracket();
          this.body('for');
          return this.mk(ti, { k: 'other', kw: 'for', why: 'for loops aren’t turned into blocks' });
        }
        case 'while': this.i++; this.expr(0); this.body('while'); return this.mk(ti, { k: 'other', kw: 'while', why: 'while loops aren’t turned into blocks' });
        case 'repeat': this.i++; this.expr(0); this.body('repeat'); return this.mk(ti, { k: 'other', kw: 'repeat', why: 'repeat loops aren’t turned into blocks' });
        case 'do': {
          this.i++;
          this.body('do');
          if (this.isWord(this.peek(), 'until') || this.isWord(this.peek(), 'while')) { this.i++; this.expr(0); this.semi(); }
          else this.fail(`${this.where(this.peek())}do … wants until (or while) after it`);
          return this.mk(ti, { k: 'other', kw: 'do', why: 'do … until loops aren’t turned into blocks' });
        }
        case 'switch': {
          this.i++;
          this.expr(0);
          if (!this.isOp(this.peek(), '{')) this.fail(`${this.where(this.peek())}switch wants { … }`);
          this.skipBracket();
          return this.mk(ti, { k: 'other', kw: 'switch', why: 'switch isn’t turned into blocks' });
        }
        case 'function': {
          this.i++;
          if (this.peek()?.k === 'id') this.i++;
          if (!this.isOp(this.peek(), '(')) this.fail(`${this.where(this.peek())}a function wants ( … )`);
          this.skipBracket();
          // (GML's "function Foo(a) : Bar(a) constructor { … }")
          while (this.peek() && !this.isOp(this.peek(), '{')) this.i++;
          if (!this.isOp(this.peek(), '{')) this.fail(`${this.where(this.peek())}a function wants { … }`);
          this.skipBracket();
          return this.mk(ti, { k: 'other', kw: 'function', why: 'functions and scripts stay code' });
        }
        case 'class': {
          this.i++;
          while (this.peek() && !this.isOp(this.peek(), '{')) this.i++;
          if (!this.isOp(this.peek(), '{')) this.fail(`${this.where(this.peek())}a class wants { … }`);
          this.skipBracket();
          return this.mk(ti, { k: 'other', kw: 'class', why: 'classes stay code' });
        }
        case 'enum': {
          this.i++;
          if (this.peek()?.k === 'id') this.i++;
          if (!this.isOp(this.peek(), '{')) this.fail(`${this.where(this.peek())}an enum wants { … }`);
          this.skipBracket();
          return this.mk(ti, { k: 'other', kw: 'enum', why: 'enums stay code' });
        }
        case 'try': {
          this.i++;
          if (!this.isOp(this.peek(), '{')) this.fail(`${this.where(this.peek())}try wants { … }`);
          this.skipBracket();
          while (this.isWord(this.peek(), 'catch') || this.isWord(this.peek(), 'finally')) {
            this.i++;
            if (this.isOp(this.peek(), '(')) this.skipBracket();
            if (!this.isOp(this.peek(), '{')) this.fail(`${this.where(this.peek())}catch wants { … }`);
            this.skipBracket();
          }
          return this.mk(ti, { k: 'other', kw: 'try', why: 'try … catch stays code' });
        }
        case 'throw': case 'delete': this.i++; this.expr(0); this.semi(); return this.mk(ti, { k: 'other', kw: t.v, why: `${t.v} stays code` });
        case 'else': this.fail(`${this.where(t)}an else with no if before it`);
        case 'case': case 'default': case 'until': case 'catch': case 'finally': case 'then':
          this.fail(`${this.where(t)}“${t.v}” can’t start a statement`);
      }
    }
    return this.exprStmt();
  }

  /**
   * A line of plain words at a statement's start ("when tapped play pop"): where it ends (its last token + 1), or 0.
   * Not code by looksLikeCode, words in it, and its brackets its own.
   */
  private englishLine(): number {
    const first = this.peek()!;
    let j = this.i;
    while (j < this.toks.length && this.toks[j].line === first.line) j++;
    const toks = this.toks.slice(this.i, j);
    if (!toks.some((t) => t.k === 'id') || toks.some((t) => t.k === 'hash')) return 0;
    let depth = 0;
    for (const t of toks) { if (t.k !== 'op') continue; if ('([{'.includes(t.v)) depth++; else if (')]}'.includes(t.v)) { depth--; if (depth < 0) return 0; } }
    if (depth !== 0) return 0;
    return codeLike(toks) ? 0 : j;
  }

  private block(): Stmt {
    const ti = this.i;
    const open = this.peek()!;
    this.i++;
    const body = this.list(true);
    const close = this.expectOp('}');
    return this.mk(ti, { k: 'block', body, open: open.e, close: close.s });
  }

  /** The body of an if, a with, a loop: one statement (a { … } block is one), or nothing (a lone ;). */
  private body(of: string): Stmt | null {
    const t = this.peek();
    if (!t) this.fail(`at the end: the ${of} has nothing to do`);
    if (this.isOp(t, ';')) { this.i++; return null; }
    if (this.isOp(t, '}')) this.fail(`${this.where(t)}the ${of} has nothing to do`);
    return this.stmt();
  }

  private ifStmt(): Stmt {
    const ti = this.i;
    this.i++;
    const cond = this.expr(0);
    if (this.isWord(this.peek(), 'then')) this.i++;
    const thenFrom = this.toks[this.i - 1].e;
    const then = this.body('if');
    let els: Stmt | null = null, elseFrom = -1;
    if (this.isWord(this.peek(), 'else')) { this.i++; elseFrom = this.toks[this.i - 1].e; els = this.body('else'); }
    return this.mk(ti, { k: 'if', cond, then, else: els, thenFrom, elseFrom });
  }

  private varStmt(): Stmt {
    const ti = this.i;
    const kw = this.peek()!.v;
    this.i++;
    const names: string[] = [];
    for (;;) {
      const n = this.peek();
      if (!n || n.k !== 'id') this.fail(`${this.where(n)}${kw} wants a name`);
      names.push(n.v);
      this.i++;
      if (this.isOp(this.peek(), '=')) { this.i++; this.expr(0); }
      if (this.isOp(this.peek(), ',')) { this.i++; continue; }
      break;
    }
    this.semi();
    return this.mk(ti, { k: 'var', kw, names });
  }

  private exprStmt(): Stmt {
    const ti = this.i;
    const t = this.peek()!;
    if (this.isOp(t, '++') || this.isOp(t, '--')) {
      this.i++;
      const target = this.postfix(this.primary());
      this.semi();
      return this.mk(ti, { k: 'incdec', target, op: t.v });
    }
    const left = this.expr(0, true);
    const n = this.peek();
    if (n && n.k === 'op' && ASSIGN_OPS.has(n.v)) {
      this.i++;
      const value = this.expr(0);
      this.semi();
      return this.mk(ti, { k: 'assign', target: left, op: n.v, value });
    }
    this.semi();
    if (left.k === 'post') return this.mk(ti, { k: 'incdec', target: left.arg, op: left.op });
    return this.mk(ti, { k: 'expr', expr: left });
  }

  // ============================================================
  // Sums
  // ============================================================
  /** A sum whose signs bind at least as tightly as `min`. `noEq`: a = here is "becomes" (a statement's left side). */
  expr(min: number, noEq = false): Expr {
    let left = this.unary();
    for (;;) {
      const t = this.peek();
      if (!t) break;
      if (this.isOp(t, '=>') && (left.k === 'id' || left.k === 'paren')) { left = this.arrowFrom(left); continue; }
      if (this.isOp(t, '?') && min <= 1) {
        this.i++;
        const a = this.expr(1);
        this.expectOp(':');
        const b = this.expr(1);
        left = { k: 'cond', s: left.s, e: b.e, c: left, a, b };
        continue;
      }
      let op: string | null = null, eq = false;
      if (t.k === 'op' && SIGN_OPS.has(t.v)) op = t.v;
      else if (t.k === 'op' && t.v === '<>') op = '!=';
      else if (t.k === 'op' && t.v === '=' && !noEq) { op = '=='; eq = true; }
      else if (t.k === 'id' && WORD_OPS[t.v]) op = WORD_OPS[t.v];
      if (!op) break;
      const p = PREC[op];
      if (p < min) break;
      this.i++;
      const right = this.expr(op === '**' ? p : p + 1);
      left = { k: 'bin', s: left.s, e: right.e, op, ot: t.t, l: left, r: right, ...(eq ? { eq: true } : {}) };
    }
    return left;
  }

  private unary(): Expr {
    const t = this.peek();
    if (!t) this.fail('at the end: the line ends too soon');
    let op: string | null = null;
    if (t.k === 'op' && ['!', '-', '+', '~', '++', '--'].includes(t.v)) op = t.v;
    else if (t.k === 'id' && t.v === 'not') op = '!';
    else if (t.k === 'id' && ['typeof', 'void', 'delete', 'await'].includes(t.v)) op = t.v;
    if (op) {
      this.i++;
      const arg = this.unary();
      return { k: 'un', s: t.s, e: arg.e, op, ot: t.t, arg };
    }
    if (t.k === 'id' && t.v === 'new') {
      this.i++;
      const what = this.postfix(this.primary());
      return { k: 'bad', s: t.s, e: what.e, why: 'new stays code' };
    }
    return this.postfix(this.primary());
  }

  private postfix(e: Expr): Expr {
    for (;;) {
      const t = this.peek();
      if (!t) break;
      if (this.isOp(t, '(')) {
        this.i++;
        const args: Expr[] = [];
        while (!this.isOp(this.peek(), ')')) {
          args.push(this.expr(1));
          if (this.isOp(this.peek(), ',')) { this.i++; continue; }
          if (!this.isOp(this.peek(), ')')) this.fail(`${this.where(this.peek())}a , or ) was wanted${this.peek() ? ` before “${this.peek()!.t}”` : ''}`);
        }
        const close = this.expectOp(')');
        e = { k: 'call', s: e.s, e: close.e, fn: e, args };
        continue;
      }
      if (this.isOp(t, '.') || this.isOp(t, '?.')) {
        const n = this.peek(1);
        if (this.isOp(t, '?.') && (this.isOp(n, '(') || this.isOp(n, '['))) {
          this.i++;
          const end = this.skipBracket();
          e = { k: 'bad', s: e.s, e: end.e, why: '?.( and ?.[ stay code' };
          continue;
        }
        if (!n || n.k !== 'id') this.fail(`${this.where(n ?? t)}a name was wanted after ${t.v}`);
        this.i += 2;
        e = { k: 'mem', s: e.s, e: n.e, obj: e, name: n.v, opt: t.v === '?.' };
        continue;
      }
      if (this.isOp(t, '[')) {
        const n = this.peek(1);
        if (n && ((n.k === 'op' && ['|', '?', '#', '@', '$'].includes(n.v)) || (n.k === 'id' && n.v === '$'))) {
          const end = this.skipBracket();
          e = { k: 'bad', s: e.s, e: end.e, why: `${n.v} accessors (list[${n.v} i]) stay code` };
          continue;
        }
        const at = this.i;
        this.i++;
        const index = this.expr(0);
        if (this.isOp(this.peek(), ',')) {
          // (GML's old two-number array: a[i, j])
          this.i = at;
          const end = this.skipBracket();
          e = { k: 'bad', s: e.s, e: end.e, why: 'a[i, j] arrays stay code' };
          continue;
        }
        const close = this.expectOp(']');
        e = { k: 'idx', s: e.s, e: close.e, obj: e, index };
        continue;
      }
      if ((this.isOp(t, '++') || this.isOp(t, '--')) && !t.nl) {
        this.i++;
        e = { k: 'post', s: e.s, e: t.e, op: t.v, arg: e };
        continue;
      }
      // (a`…` tagged template)
      if (t.k === 'tmpl' && !t.nl) { this.i++; e = { k: 'bad', s: e.s, e: t.e, why: 'tagged templates stay code' }; continue; }
      break;
    }
    return e;
  }

  private primary(): Expr {
    const t = this.peek();
    if (!t) this.fail('at the end: the line ends too soon');
    if (t.k === 'num') { this.i++; return { k: 'num', s: t.s, e: t.e, t }; }
    if (t.k === 'str') { this.i++; return t.q === '$' ? { k: 'bad', s: t.s, e: t.e, why: '$"…" template strings stay code' } : { k: 'str', s: t.s, e: t.e, t }; }
    if (t.k === 'tmpl') { this.i++; return { k: 'tmpl', s: t.s, e: t.e, t }; }
    if (t.k === 'id') {
      if (STATEMENT_WORDS.has(t.v)) this.fail(`${this.where(t)}“${t.v}” can’t be in a sum`);
      if (t.v === 'function') {
        this.i++;
        if (this.peek()?.k === 'id') this.i++;
        if (!this.isOp(this.peek(), '(')) this.fail(`${this.where(this.peek())}a function wants ( … )`);
        this.skipBracket();
        while (this.peek() && !this.isOp(this.peek(), '{')) this.i++;
        if (!this.isOp(this.peek(), '{')) this.fail(`${this.where(this.peek())}a function wants { … }`);
        const end = this.skipBracket();
        return { k: 'bad', s: t.s, e: end.e, why: 'functions stay code' };
      }
      this.i++;
      return { k: 'id', s: t.s, e: t.e, name: t.v, t };
    }
    if (this.isOp(t, '(')) {
      // ((a, b) => …: an arrow function)
      const save = this.i;
      this.skipBracket();
      if (this.isOp(this.peek(), '=>')) return this.arrowFrom({ k: 'bad', s: t.s, e: this.toks[this.i - 1].e, why: '' });
      this.i = save + 1;
      const inner = this.expr(0);
      const close = this.expectOp(')');
      return { k: 'paren', s: t.s, e: close.e, inner };
    }
    if (this.isOp(t, '[')) {
      this.i++;
      const items: Expr[] = [];
      while (!this.isOp(this.peek(), ']')) {
        if (this.isOp(this.peek(), '...')) { this.i++; }
        items.push(this.expr(1));
        if (this.isOp(this.peek(), ',')) { this.i++; continue; }
        if (!this.isOp(this.peek(), ']')) this.fail(`${this.where(this.peek())}a , or ] was wanted`);
      }
      const close = this.expectOp(']');
      return { k: 'arr', s: t.s, e: close.e, items };
    }
    if (this.isOp(t, '{')) {
      const end = this.skipBracket();
      return { k: 'bad', s: t.s, e: end.e, why: 'structs { … } stay code' };
    }
    this.fail(`${this.where(t)}“${t.t}” can’t be read here`);
  }

  /** An arrow function, its parameters read (the parser is at =>). */
  private arrowFrom(params: Expr): Expr {
    this.i++;
    if (this.isOp(this.peek(), '{')) { const end = this.skipBracket(); return { k: 'bad', s: params.s, e: end.e, why: 'arrow functions stay code' }; }
    const body = this.expr(1);
    return { k: 'bad', s: params.s, e: body.e, why: 'arrow functions stay code' };
  }
}
