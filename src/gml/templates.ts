// gml/templates.ts
// ------------------------------------------------------------
// 🎮 POCKETFORGE'S OWN LINES BACK INTO THEIR BLOCKS: every block's code (blocks.ts toCode) made once with a marker in
// each box -- `game.score += __pf_amount__;`, `game.playSound("__pf_sound__", __pf_volume__ / 100, __pf_pitch__);` --
// for each of its choices (and each box left empty), and a script's statements matched against those, token by token
// (spaces, comments and ; don't matter; "a" and 'a' are the same string). A marker takes the sum (or the string) that
// stands in its place.
//
// A match is CHECKED: the block made from it writes its code again, and that has to be the very tokens of the
// statements it came from -- so a block made here means exactly what the lines meant. When several blocks fit, the
// one that fits most closely wins (the most of its own words matched: Create at a random spot over Create).
// ------------------------------------------------------------
import { BLOCKS, IF_OPENERS, actionToCode, defaultArgs, type BlockDef } from '../blocks';
import type { Action } from '../types';
import { lex, type Lexed, type Tok } from './lex';
import { ParseError, parse, type Stmt } from './parse';

/** A template's token: one of the block's own, or a box's marker (a sum, a "string" or a `text with {names}`). */
type TTok = { k: Tok['k']; v: string } | { hole: string; kind: 'expr' | 'str' | 'tmpl' };

interface Tpl {
  block: string;
  /** The boxes this variant sets itself: its choices, and the boxes left empty. */
  fixed: Record<string, string>;
  stmts: TTok[][];
  /** How many of its own tokens (not markers): the more, the closer a fit. */
  literal: number;
  /** How many boxes it leaves empty (a box filled is the better reading). */
  empties: number;
}

/** Blocks that aren't a statement of their own: the parts of an If / For each section, Custom code. */
const NOT_ALONE = new Set(['code', 'elseThen', 'endIf', 'forEach', 'forEachTouching', 'endForEach', 'nextItem', ...IF_OPENERS]);
/** When two blocks make the very same code, the one named here is chosen (the plainer, or the one meant for it). */
const PREFER: Record<string, number> = { setGlobal: -1, addGlobal: -1, spawnRandom: -1 };
/** The most variants one block is tried in (its choices times its boxes left empty or not). */
const MOST_VARIANTS = 192;
const HOLE = '\u0000hole';
const mark = (key: string) => `__pf_${key}__`;
const MARKED = /__pf_/;

let built: { all: Tpl[]; byFirst: Map<string, Tpl[]>; longest: number; blocks: Set<string> } | null = null;

/** A statement's tokens as a template compares them: comments aren't tokens; a ; at its end doesn't count. */
export function stmtToks(lx: Lexed, st: Stmt): Tok[] {
  const toks = lx.toks.slice(st.ti, st.tj);
  if (toks.length && toks[toks.length - 1].k === 'op' && toks[toks.length - 1].v === ';') toks.pop();
  return toks;
}

/**
 * Whether leaving a box empty makes the block's code another shape (a fps box left empty leaves `, fps` out) -- not
 * just another value in its place (an empty number box is its default there: the marked template reads that too).
 */
function emptyChangesShape(def: BlockDef, base: Record<string, string>, baseToks: Tok[] | null, key: string): boolean {
  let b: Tok[];
  try { b = lex(def.toCode({ ...base, [key]: '' })).toks; } catch { return true; }
  if (!baseToks || baseToks.length !== b.length) return true;
  const m = mark(key);
  return baseToks.some((t, i) => t.t !== b[i].t && !t.t.includes(m));
}

/** Each way a block is tried: its choices' values, each other box marked -- or left empty, where that changes its code. */
function variants(def: BlockDef): Record<string, string>[] | null {
  const base: Record<string, string> = {};
  for (const p of def.params) base[p.key] = p.kind === 'choice' ? (p.options?.[0]?.[0] ?? String(p.default)) : mark(p.key);
  let baseToks: Tok[] | null = null;
  try { baseToks = lex(def.toCode(base)).toks; } catch { /* (it can't be made: every box tried empty too) */ }
  const lists = def.params.map((p) => (p.kind === 'choice' ? (p.options?.length ? p.options.map(([v]) => v) : [String(p.default)]) : emptyChangesShape(def, base, baseToks, p.key) ? [HOLE, ''] : [HOLE]));
  const count = (ls: string[][]) => ls.reduce((n, l) => n * l.length, 1);
  if (count(lists) > MOST_VARIANTS) return null;
  const out: Record<string, string>[] = [];
  const walk = (i: number, at: Record<string, string>) => {
    if (i === def.params.length) { out.push({ ...at }); return; }
    for (const v of lists[i]) { at[def.params[i].key] = v; walk(i + 1, at); }
  };
  walk(0, {});
  return out;
}

/** A block's code, read into statements (null: it can't be). */
function readCode(code: string): { lx: Lexed; stmts: Stmt[] } | null {
  const lx = lex(code);
  if (lx.problems.length) return null;
  let stmts: Stmt[];
  try { stmts = parse(lx, false); } catch (err) { if (err instanceof ParseError) return null; throw err; }
  if (!stmts.length || stmts.some((s) => s.k === 'bad' || s.k === 'english')) return null;
  return { lx, stmts };
}

/** The block's code for a variant, as a template (null: a marker landed where it can't be told apart). */
function template(def: BlockDef, v: Record<string, string>): Tpl | null {
  const args: Record<string, string> = {};
  for (const [k, x] of Object.entries(v)) args[k] = x === HOLE ? mark(k) : x;
  let code: string;
  try { code = def.toCode(args); } catch { return null; }
  const read = readCode(code);
  if (!read) return null;
  let literal = 0;
  const stmts: TTok[][] = [];
  for (const st of read.stmts) {
    const out: TTok[] = [];
    for (const t of stmtToks(read.lx, st)) {
      const key = /^__pf_(\w+?)__$/.exec(t.k === 'id' ? t.v : t.k === 'str' ? t.v : t.k === 'tmpl' ? t.t.slice(1, -1) : '')?.[1];
      if (key && v[key] === HOLE && (t.k !== 'str' || t.q === '"')) { out.push({ hole: key, kind: t.k === 'id' ? 'expr' : t.k === 'str' ? 'str' : 'tmpl' }); continue; }
      if (MARKED.test(t.t) || t.k === 'hash') return null;
      out.push({ k: t.k, v: t.k === 'tmpl' ? t.t : t.v });
      literal++;
    }
    stmts.push(out);
  }
  if (literal < 2) return null;
  const fixed: Record<string, string> = {};
  for (const [k, x] of Object.entries(v)) if (x !== HOLE) fixed[k] = x;
  const empties = def.params.filter((p) => p.kind !== 'choice' && v[p.key] === '').length;
  return { block: def.id, fixed, stmts, literal, empties };
}

/** Every block's templates (made once). */
function templates() {
  if (built) return built;
  const all: Tpl[] = [];
  const seen = new Set<string>();
  for (const def of BLOCKS) {
    if (NOT_ALONE.has(def.id)) continue;
    for (const v of variants(def) ?? []) {
      const t = template(def, v);
      if (!t) continue;
      const sig = `${t.block}|${JSON.stringify(t.stmts)}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      all.push(t);
    }
  }
  const byFirst = new Map<string, Tpl[]>();
  for (const t of all) {
    const f = t.stmts[0][0];
    const key = !f || 'hole' in f ? '*' : `${f.k}:${f.v}`;
    if (!byFirst.has(key)) byFirst.set(key, []);
    byFirst.get(key)!.push(t);
  }
  built = { all, byFirst, longest: Math.max(1, ...all.map((t) => t.stmts.length)), blocks: new Set(all.map((t) => t.block)) };
  return built;
}

/** The blocks a PocketForge line can be turned back into (a template of theirs was made). */
export function templateBlocks(): Set<string> { return templates().blocks; }

/** Two tokens the same: a template's and a script's ("a" and 'a' are one string; 0.5 and .5 one number). */
function sameTok(a: { k: Tok['k']; v: string }, b: Tok): boolean {
  if (a.k === 'str') return b.k === 'str' && b.q !== '$' && a.v === b.v;
  if (a.k === 'num') return b.k === 'num' && (a.v === b.v || (Number.isFinite(Number(a.v)) && Number(a.v) === Number(b.v)));
  if (a.k === 'tmpl') return b.k === 'tmpl' && a.v === b.t;
  return a.k === b.k && a.v === b.v;
}

/** `text with {names}` from the template string a block's text box made (blocks.ts filled / textTemplate), or null. */
export function unfill(raw: string): string | null {
  if (!raw.startsWith('`') || !raw.endsWith('`')) return null;
  const inner = raw.slice(1, -1);
  let out = '';
  for (let i = 0; i < inner.length;) {
    const c = inner[i];
    if (c === '\\') { out += inner[i + 1] ?? ''; i += 2; continue; }
    if (c === '$' && inner[i + 1] === '{') {
      const end = inner.indexOf('}', i);
      const part = end < 0 ? '' : inner.slice(i + 2, end);
      let name: string | null = null;
      if (part === 'Math.floor(game.score)') name = 'score';
      else if (part === 'game.room') name = 'room';
      else {
        const m = /^typeof (\w+) === 'undefined' \? '' : (?:Array\.isArray\((\w+)\) \? (\w+)\.join\(' '\) : )?(\w+)$/.exec(part);
        if (m && [m[2], m[3], m[4]].every((x) => x === undefined || x === m[1])) name = m[1];
      }
      if (!name) return null;
      out += `{${name}}`;
      i = end + 1;
      continue;
    }
    if (c === '`') return null;
    out += c;
    i++;
  }
  return out;
}

/** A sum's text as a box keeps it: as typed (on one line, without comments); else its tokens, a space between. */
function holeText(lx: Lexed, toks: Tok[]): string {
  const s = toks[0].s, e = toks[toks.length - 1].e;
  const text = lx.src.slice(s, e);
  if (!text.includes('\n') && !lx.comments.some((c) => c.s >= s && c.e <= e)) return text;
  return toks.map((t) => t.t).join(' ');
}

interface Bound { kind: 'expr' | 'str' | 'tmpl'; text: string; toks?: Tok[] }

/** Match a template's statements to the script's, filling its markers (false: no fit). */
function matchTpl(t: Tpl, inp: Tok[][], lx: Lexed): Map<string, Bound> | null {
  const binds = new Map<string, Bound>();
  const seq = (si: number, ti: number, ii: number): boolean => {
    const tt = t.stmts[si], it = inp[si];
    if (ti === tt.length) return ii === it.length && (si + 1 === t.stmts.length || seq(si + 1, 0, 0));
    const x = tt[ti];
    if (!('hole' in x)) return ii < it.length && sameTok(x, it[ii]) && seq(si, ti + 1, ii + 1);
    const had = binds.get(x.hole);
    if (x.kind === 'str' || x.kind === 'tmpl') {
      const tok = it[ii];
      if (!tok) return false;
      let text: string | null = null;
      if (x.kind === 'str' && tok.k === 'str' && tok.q !== '$') text = tok.v;
      if (x.kind === 'tmpl' && tok.k === 'tmpl') text = unfill(tok.t);
      if (text === null || (had && had.text !== text)) return false;
      if (!had) binds.set(x.hole, { kind: x.kind, text });
      if (seq(si, ti + 1, ii + 1)) return true;
      if (!had) binds.delete(x.hole);
      return false;
    }
    // a sum: one or more tokens, its brackets its own, no , or ; outside them
    let depth = 0;
    for (let j = ii; j < it.length; j++) {
      const tok = it[j];
      if (tok.k === 'op') {
        if (tok.v === '(' || tok.v === '[' || tok.v === '{') depth++;
        else if (tok.v === ')' || tok.v === ']' || tok.v === '}') { if (--depth < 0) return false; }
        else if (depth === 0 && (tok.v === ',' || tok.v === ';')) return false;
      }
      if (depth !== 0) continue;
      const run = it.slice(ii, j + 1);
      if (had) {
        if (!had.toks || had.toks.length !== run.length || !had.toks.every((a, k) => sameTok({ k: a.k, v: a.k === 'tmpl' ? a.t : a.v }, run[k]))) continue;
        if (seq(si, ti + 1, j + 1)) return true;
        continue;
      }
      binds.set(x.hole, { kind: 'expr', text: holeText(lx, run), toks: run });
      if (seq(si, ti + 1, j + 1)) return true;
      binds.delete(x.hole);
    }
    return false;
  };
  return seq(0, 0, 0) ? binds : null;
}

/** Whether a block's code is exactly these statements' tokens. */
function writesSame(action: Action, inp: Tok[][]): boolean {
  let code: string;
  try { code = actionToCode(action); } catch { return false; }
  const read = readCode(code);
  if (!read || read.stmts.length !== inp.length) return false;
  return read.stmts.every((st, i) => {
    const toks = stmtToks(read.lx, st);
    return toks.length === inp[i].length && toks.every((a, k) => sameTok({ k: a.k, v: a.k === 'tmpl' ? a.t : a.v }, inp[i][k]));
  });
}

/**
 * 🧩 The block that `n` statements from `i` are the code of -- the longest run first -- or null. `allowed`: how many
 * statements from `i` may be taken (a var group or a pair stops it).
 */
export function matchBlock(stmts: Stmt[], i: number, lx: Lexed, allowed = Infinity): { action: Action; n: number } | null {
  const { byFirst, longest } = templates();
  const first = lx.toks[stmts[i]?.ti];
  if (!first) return null;
  const pool = [...(byFirst.get(`${first.k}:${first.k === 'tmpl' ? first.t : first.v}`) ?? []), ...(byFirst.get('*') ?? [])];
  for (let n = Math.min(longest, stmts.length - i, allowed); n >= 1; n--) {
    const run = stmts.slice(i, i + n);
    if (run.some((s) => s.k === 'english' || s.k === 'bad')) continue;
    const inp = run.map((s) => stmtToks(lx, s));
    const found: { action: Action; t: Tpl }[] = [];
    for (const t of pool) {
      if (t.stmts.length !== n) continue;
      const binds = matchTpl(t, inp, lx);
      if (!binds) continue;
      const def = BLOCKS.find((b) => b.id === t.block)!;
      const args: Action['args'] = { ...defaultArgs(def, ''), ...t.fixed };
      for (const [k, b] of binds) args[k] = b.text;
      const action: Action = { block: t.block, args };
      if (writesSame(action, inp)) found.push({ action, t });
    }
    if (!found.length) continue;
    const order = (b: string) => BLOCKS.findIndex((x) => x.id === b);
    found.sort((a, b) => b.t.literal - a.t.literal || a.t.empties - b.t.empties || (PREFER[a.t.block] ?? 0) - (PREFER[b.t.block] ?? 0) || order(a.t.block) - order(b.t.block));
    // (of that block, its boxes filled with what's typed rather than left empty where both write it: "self.x" typed is
    // Spawn's X as self.x, not an empty X that writes self.x)
    const same = found.filter((f) => f.t.block === found[0].t.block).sort((a, b) => a.t.empties - b.t.empties);
    return { action: same[0].action, n };
  }
  return null;
}
