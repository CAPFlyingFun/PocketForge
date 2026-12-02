// gml/convert.ts
// ------------------------------------------------------------
// 🎮 STATEMENTS INTO BLOCKS. Each statement of a script, in order:
//   • POCKETFORGE'S OWN CODE a block writes (game.score += 10; self.x += 4; self.y += 0;) → that very block
//     (templates.ts: checked by writing it again);
//   • GML's assignments → the block that does the same: x += 4 → Move by; image_angle = 90 → Set angle; hp -= 1 →
//     Add -1 to hp; global.level = 2 → Set 🌐 level; score += 10 → Add 10 to score; alarm[0] = 30 → Set alarm 0 to
//     0.5 s; two in a row that one block does (x = 1; y = 2 → Jump to);
//   • GML's calls → their blocks: instance_destroy(), instance_create_layer(…, obj_bullet), audio_play_sound(snd_hit,
//     1, false), room_goto(rm_menu), room_goto_next(), motion_set(…), show_message("…")…;
//   • if (…) … else … → If … Else … End if (one comparison in the If's boxes; any other test held whole: "… == true");
//     `if (…) exit;` → Only continue if (not …);
//   • ANYTHING ELSE STAYS CODE, exactly as typed: a Custom code block, one for each run of such lines, and a line in
//     `kept` saying why. A `var` and the lines that use it stay code together (a block can't see a var).
// Comments: those beside a line kept as code stay with it; those beside a line made a block go (the block's words say
// what it does); a comment on its own (a blank line after it, or nothing after it) stays, as a note: a code block of
// its own, or in the code beside it.
// A line of plain words (not code: looksLikeCode) is a code block of its own, and `kept` says Say it can read it.
// Pure: the project is read, never changed.
// ------------------------------------------------------------
import type { Action, Project } from '../types';
import type { GmlKept, GmlResult } from './types';
import { BLOCK_MAP, defaultArgs } from '../blocks';
import { bracketProblems, lex, lineAt, type Lexed, type Tok } from './lex';
import { ParseError, parse, type Expr, type Stmt } from './parse';
import { Bad, UNARY, constOf, isTrueFalse, joined, negated, positive, tr, unwrapParens, wrap, type TrCx } from './expr';
import { hasPrefix, nodeInCode, nodeNamed, roomNamed, soundNamed, worldOf, type World } from './match';
import { matchBlock } from './templates';
import { BLOCK_FUNCS, GML_GAME, GML_SELF, GML_VALUES, INSTANCE_MEMBERS, NOT_SETTABLE, RUNTIME_FUNCS, gmlOnly, gmlOnlyMember, gmlOnlyWhy, own } from './table';

/** What a script comes to, in order, before code blocks are put together. */
type Item =
  | { kind: 'block'; action: Action }
  | { kind: 'kept'; s: number; e: number; why: string }
  | { kind: 'note'; s: number; e: number }
  | { kind: 'english'; s: number; e: number };

interface Cx extends TrCx { lx: Lexed; w: World; src: string; decl: Map<Stmt, Set<string>>; used: Map<Stmt, Set<string>> }

/** A block, its boxes filled: the given ones over its own defaults. */
function blockOf(id: string, args: Record<string, string> = {}): Item {
  const def = BLOCK_MAP[id];
  return { kind: 'block', action: { block: id, args: { ...defaultArgs(def, ''), ...args } } };
}
/** A Custom code block: what was kept is GML (run through gml/script.ts as the game starts); a plain-words line is a
 *  JavaScript block of its own, for Say it to read. */
const codeAction = (code: string, lang: 'gml' | 'js' = 'gml'): Action => ({ block: 'code', args: { code, lang } });

// ============================================================
// The script
// ============================================================
/** 🎮 Turn a script into blocks (types.ts GmlApi.gmlToBlocks). */
export function gmlToBlocks(code: string, p: Project, node?: string): GmlResult {
  const src = String(code ?? '');
  if (!src.trim()) return { actions: [], kept: [], problems: [] };
  const lx = lex(src);
  const problems = lx.problems.length ? lx.problems : bracketProblems(lx.toks);
  if (problems.length) return unreadable(src, lx, problems);
  let stmts: Stmt[];
  try { stmts = parse(lx); } catch (err) { if (err instanceof ParseError) return unreadable(src, lx, [err.message]); throw err; }
  const cx: Cx = { lx, w: worldOf(p, node), src, decl: new Map(), used: new Map() };
  return assemble(list(stmts, { s: 0, e: src.length }, cx), cx);
}

/** A script that can't be read at all: one code block, all of it. */
function unreadable(src: string, lx: Lexed, problems: string[]): GmlResult {
  const text = src.trim();
  const line = lineAt(lx.lineStarts, src.indexOf(text[0]));
  return { actions: [codeAction(text)], kept: [{ line, text, why: `it can’t be read: ${problems[0]}` }], problems };
}

/** The items as blocks: each run of kept lines (and notes beside them) one code block; a plain-words line one of its own. */
function assemble(items: Item[], cx: Cx): GmlResult {
  const actions: Action[] = [];
  const kept: GmlKept[] = [];
  let run: Item[] = [];
  const at = (s: number) => lineAt(cx.lx.lineStarts, s);
  const flush = () => {
    if (!run.length) return;
    const s = (run[0] as { s: number }).s, e = (run[run.length - 1] as { e: number }).e;
    actions.push(codeAction(textOf(cx, s, e)));
    const lines = run.filter((r): r is Extract<Item, { kind: 'kept' }> => r.kind === 'kept');
    if (lines.length) for (const r of lines) kept.push({ line: at(r.s), text: textOf(cx, r.s, r.e), why: r.why });
    else kept.push({ line: at(s), text: textOf(cx, s, e), why: 'a comment on its own (kept as a note)' });
    run = [];
  };
  for (const it of items) {
    if (it.kind === 'kept' || it.kind === 'note') { run.push(it); continue; }
    flush();
    if (it.kind === 'english') {
      const text = cx.src.slice(it.s, it.e);
      actions.push(codeAction(text, 'js'));
      kept.push({ line: at(it.s), text, why: 'not code (Say it can read it)' });
      continue;
    }
    actions.push(it.action);
  }
  flush();
  return { actions, kept, problems: [] };
}

/**
 * The script's text from s to e, as a code block holds it: its lines as typed, only the indent they had inside an If
 * taken off (never inside a string that runs over lines).
 */
function textOf(cx: Cx, s: number, e: number): string {
  const raw = cx.src.slice(s, e);
  if (!raw.includes('\n')) return raw;
  const indent = cx.src.slice(cx.src.lastIndexOf('\n', s - 1) + 1, s);
  if (!indent || /\S/.test(indent)) return raw;
  if (cx.lx.toks.some((t) => t.s >= s && t.e <= e && (t.k === 'str' || t.k === 'tmpl') && t.t.includes('\n'))) return raw;
  const lines = raw.split('\n');
  if (!lines.slice(1).every((l) => !l.trim() || l.startsWith(indent))) return raw;
  return [lines[0], ...lines.slice(1).map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l.trim() ? l : ''))].join('\n');
}

// ============================================================
// A list of statements (the script, or what's inside { })
// ============================================================
const DECLARES = new Set(['var', 'let', 'const', 'globalvar', 'static']);

/** The names a statement makes with var / let / const / function (inside it too). */
function declaredIn(st: Stmt, cx: Cx): Set<string> {
  let out = cx.decl.get(st);
  if (out) return out;
  out = new Set<string>();
  const toks = cx.lx.toks.slice(st.ti, st.tj);
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.k !== 'id') continue;
    if ((t.v === 'function' || t.v === 'class') && toks[k + 1]?.k === 'id') out.add(toks[k + 1].v);
    if (!DECLARES.has(t.v)) continue;
    let depth = 0, want = true;
    for (let j = k + 1; j < toks.length; j++) {
      const u = toks[j];
      if (u.k === 'op') {
        if (u.v === '(' || u.v === '[' || u.v === '{') { if (want && depth === 0) want = false; depth++; continue; }
        if (u.v === ')' || u.v === ']' || u.v === '}') { if (depth === 0) break; depth--; continue; }
        if (depth === 0 && u.v === ',') { want = true; continue; }
        if (depth === 0 && u.v === ';') break;
      }
      if (want && depth === 0 && u.k === 'id') { out.add(u.v); want = false; }
    }
  }
  cx.decl.set(st, out);
  return out;
}
/** The names a statement uses (not a member's name after a dot). */
function usedIn(st: Stmt, cx: Cx): Set<string> {
  let out = cx.used.get(st);
  if (out) return out;
  out = new Set<string>();
  if (st.k !== 'english') {
    for (let k = st.ti; k < st.tj; k++) {
      const t = cx.lx.toks[k], p = cx.lx.toks[k - 1];
      if (t.k === 'id' && !(p && p.k === 'op' && (p.v === '.' || p.v === '?.'))) out.add(t.v);
    }
  }
  cx.used.set(st, out);
  return out;
}
const meets = (a: Set<string>, b: Set<string>) => { for (const x of a) if (b.has(x)) return true; return false; };

/**
 * Comments that are never notes: GML's #region / #endregion (its editor's folds, not JavaScript) and the Code tab's own
 * words for an If's parts (// Else, // end if) -- an event's code turned back into blocks has those parts again.
 */
const MARKERS = /^(#(end)?region\b|\/\/\s*(Else|end if|end for each)\s*$)/i;

/** Comments in a list: beside a statement (with it), or on their own (notes). */
function commentsOf(stmts: Stmt[], box: { s: number; e: number }, cx: Cx) {
  const { lx, src } = cx;
  const inside = lx.comments.filter((c) => c.s >= box.s && c.e <= box.e && !stmts.some((st) => c.s >= st.s && c.e <= st.e));
  const outer = stmts.map((st) => ({ s: st.s, e: st.e }));
  const notes: { s: number; e: number; before: number }[] = [];
  const blankBetween = (a: number, b: number) => /\n[ \t\r\f\v]*\n/.test(src.slice(a, b));
  const lineEnd = (at: number) => lineAt(lx.lineStarts, at);
  // which statement each comment is beside
  const left = [...inside];
  for (let i = 0; i <= stmts.length; i++) {
    const prev = stmts[i - 1], next = stmts[i];
    const here: typeof inside = [];
    while (left.length && (!next || left[0].e <= next.s)) here.push(left.shift()!);
    // (on the line the statement before ends: with it)
    while (prev && here.length && here[0].s >= prev.e && lineAt(lx.lineStarts, here[0].s) === lineEnd(prev.e - 1)) { outer[i - 1].e = Math.max(outer[i - 1].e, here[0].e); here.shift(); }
    // (straight above the next statement, no blank line between: with it)
    let lead = here.length;
    if (next) {
      let to = next.s;
      while (lead > 0 && !blankBetween(here[lead - 1].e, to)) { to = here[lead - 1].s; lead--; }
      if (lead < here.length) outer[i].s = Math.min(outer[i].s, here[lead].s);
    }
    for (const c of here.slice(0, next ? lead : here.length)) if (!MARKERS.test(c.text)) notes.push({ s: c.s, e: c.e, before: i });
  }
  return { outer, notes };
}

/** A list's statements into items (`box`: where it is: the script, or inside { }). */
function list(stmts: Stmt[], box: { s: number; e: number }, cx: Cx): Item[] {
  const n = stmts.length;
  const { outer, notes } = commentsOf(stmts, box, cx);
  const noteBetween = (i: number, j: number) => notes.some((x) => x.before > i && x.before <= j);
  // 1. PocketForge's own code: a block's code (a run of statements, or one) -- unless what it makes is used after it
  const tpl: ({ action: Action; n: number } | null)[] = new Array(n).fill(null);
  const usedAfter = (j: number) => { const all = new Set<string>(); for (let k = j; k < n; k++) for (const x of usedIn(stmts[k], cx)) all.add(x); return all; };
  for (let i = 0; i < n;) {
    const m = matchBlock(stmts, i, cx.lx, n - i);
    const decl = new Set<string>();
    if (m) for (let k = i; k < i + m.n; k++) for (const x of declaredIn(stmts[k], cx)) decl.add(x);
    if (m && !noteBetween(i, i + m.n - 1) && !(decl.size && meets(decl, usedAfter(i + m.n)))) { tpl[i] = m; i += m.n; } else i++;
  }
  // 2. var groups: a var (let, const…) and the statements after it that use what it makes
  let groups: number[] = [];
  for (let round = 0; round < 4; round++) {
    const inTpl = new Array(n).fill(false);
    tpl.forEach((m, i) => { if (m) for (let k = i; k < i + m.n; k++) inTpl[k] = true; });
    groups = varGroups(stmts, inTpl, cx);
    let dropped = false;
    tpl.forEach((m, i) => { if (m && groups.slice(i, i + m.n).some((g) => g >= 0)) { tpl[i] = null; dropped = true; } });
    if (!dropped) break;
  }
  // 3. each statement
  const out: Item[] = [];
  const emitNotes = (i: number) => { for (const x of notes) if (x.before === i) out.push({ kind: 'note', s: x.s, e: x.e }); };
  for (let i = 0; i < n;) {
    emitNotes(i);
    if (groups[i] >= 0) {
      let j = i;
      while (j + 1 < n && groups[j + 1] === groups[i]) j++;
      const why = j === i && stmts[i].k === 'var' ? `${(stmts[i] as { kw: string }).kw} lines stay code` : 'a var and the lines that use it stay code together';
      out.push({ kind: 'kept', s: outer[i].s, e: outer[j].e, why });
      i = j + 1;
      continue;
    }
    const m = tpl[i];
    if (m) { out.push({ kind: 'block', action: m.action }); i += m.n; continue; }
    if (i + 1 < n && groups[i + 1] < 0 && !tpl[i + 1] && !noteBetween(i, i + 1)) {
      const pair = pairOf(stmts[i], stmts[i + 1], cx);
      if (pair) { out.push(pair); i += 2; continue; }
    }
    out.push(...one(stmts[i], outer[i], cx));
    i++;
  }
  emitNotes(n);
  return out;
}

/** Which var group each statement is in (-1: none). */
function varGroups(stmts: Stmt[], inTpl: boolean[], cx: Cx): number[] {
  const n = stmts.length;
  const groups = new Array(n).fill(-1);
  let g = 0;
  for (let i = 0; i < n; i++) {
    if (groups[i] >= 0 || inTpl[i]) continue;
    const decl = declaredIn(stmts[i], cx);
    if (!decl.size) continue;
    const usedLater = (j: number) => stmts.slice(j).some((s) => meets(decl, usedIn(s, cx)));
    // (a var made inside an if and used only there is that if's own: its body's list groups it)
    if (stmts[i].k !== 'var' && !usedLater(i + 1)) continue;
    const names = new Set<string>();
    let end = i, grew = true;
    while (grew) {
      grew = false;
      for (let k = i; k <= end; k++) if (!inTpl[k] || k === i) for (const x of declaredIn(stmts[k], cx)) names.add(x);
      for (let j = end + 1; j < n; j++) if (meets(names, usedIn(stmts[j], cx))) { end = j; grew = true; }
    }
    for (let k = i; k <= end; k++) groups[k] = g;
    g++;
  }
  return groups;
}

// ============================================================
// One statement
// ============================================================
function one(st: Stmt, outer: { s: number; e: number }, cx: Cx): Item[] {
  const keep = (why: string): Item[] => [{ kind: 'kept', s: outer.s, e: outer.e, why }];
  switch (st.k) {
    case 'english': return [{ kind: 'english', s: st.s, e: st.e }];
    case 'bad': return keep(`it can’t be read: ${st.why}`);
    case 'other': return keep(st.why);
    case 'var': return keep(`${st.kw} lines stay code`);
    case 'exit': return [blockOf('ifCode', { condition: 'false' })];
    case 'block': {
      // ({ … } on its own: one block's code, braced -- as the Code tab shows a block that makes a const)
      const whole = st.body.length ? matchBlock(st.body, 0, cx.lx, st.body.length) : null;
      if (whole && whole.n === st.body.length) return [{ kind: 'block', action: whole.action }];
      // (or what's in it, unless it makes a let / const / var -- those are its own)
      if (st.body.some((s) => declaredIn(s, cx).size)) return keep('a { } that makes its own names stays code');
      const inner = list(st.body, { s: st.open, e: st.close }, cx);
      if (!inner.some((it) => it.kind === 'block')) return keep((inner.find((it) => it.kind === 'kept') as { why?: string } | undefined)?.why ?? 'nothing in it is a block');
      return inner;
    }
    case 'with': {
      // (GameMaker's "with (other) instance_destroy();": the thing touched, destroyed)
      const body = st.body?.k === 'block' && st.body.body.length === 1 ? st.body.body[0] : st.body;
      const target = unwrapParens(st.target);
      if (target.k === 'id' && target.name === 'other' && body?.k === 'expr' && isCall(body.expr, 'instance_destroy', 0)) return [blockOf('destroyOther')];
      return keep('with blocks aren’t turned into blocks');
    }
    case 'if': return ifOf(st, outer, cx);
    case 'expr': case 'assign': case 'incdec': {
      try {
        return st.k === 'expr' ? callOf(st.expr, cx) : st.k === 'incdec' ? setOf(st.target, st.op === '++' ? '+=' : '-=', ONE, cx) : setOf(st.target, st.op, st.value, cx);
      } catch (err) { if (err instanceof Bad) return keep(err.message); throw err; }
    }
  }
}

const isCall = (e: Expr, name: string, args: number) => e.k === 'call' && e.fn.k === 'id' && e.fn.name === name && e.args.length === args;
/** The number 1 (x++ is x += 1). */
const ONE: Expr = { k: 'num', s: -1, e: -1, t: { k: 'num', t: '1', v: '1', s: -1, e: -1, line: 0, nl: false } };

// ============================================================
// If
// ============================================================
function ifOf(st: Extract<Stmt, { k: 'if' }>, outer: { s: number; e: number }, cx: Cx): Item[] {
  // (a test that can't be a box's: the whole if stays code)
  try { tr(st.cond, { ...cx, cond: true }); } catch (err) { if (err instanceof Bad) return [{ kind: 'kept', s: outer.s, e: outer.e, why: err.message }]; throw err; }
  // if (…) exit;  →  Only continue if (not …)
  const exits = (b: Stmt | null) => !!b && (b.k === 'exit' || (b.k === 'block' && b.body.length === 1 && b.body[0].k === 'exit'));
  if (exits(st.then) && !st.else) return [blockOf('ifCode', { condition: notOf(st.cond, cx) })];
  const head = ifHead(st.cond, cx);
  const bodyOf = (b: Stmt | null, from: number): Item[] => (!b ? [] : b.k === 'block' ? list(b.body, { s: b.open, e: b.close }, cx) : list([b], { s: from, e: b.e }, cx));
  const out: Item[] = [blockOf('ifThen', head), ...bodyOf(st.then, st.thenFrom)];
  if (st.else) out.push(blockOf('elseThen'), ...bodyOf(st.else, st.elseFrom));
  out.push(blockOf('endIf'));
  return out;
}

/** An If's boxes: one comparison in them (what · op · value), or the test held whole: test == true. */
function ifHead(cond: Expr, cx: Cx): Record<string, string> {
  const x = unwrapParens(cond);
  if (x.k === 'bin' && ['<', '<=', '>', '>=', '==', '!='].includes(x.op)) {
    const l = tr(unwrapParens(x.l), { ...cx, cond: true }), r = tr(unwrapParens(x.r), { ...cx, cond: true });
    return { what: l.text, op: x.op, value: r.text };
  }
  const whole = tr(x, { ...cx, cond: true });
  const what = isTrueFalse(x) ? whole.text : whole.prec >= UNARY ? `!!${whole.text}` : `!!(${whole.text})`;
  return { what, op: '==', value: 'true' };
}

/** "Not" a test, written plainly: !a → a, a == b → a != b; else !(…). */
function notOf(cond: Expr, cx: Cx): string {
  const c = { ...cx, cond: true };
  const x = unwrapParens(cond);
  if (x.k === 'un' && x.op === '!') return tr(unwrapParens(x.arg), c).text;
  const flip: Record<string, string> = { '==': '!=', '!=': '==', '===': '!==', '!==': '===' };
  if (x.k === 'bin' && flip[x.op]) return `${wrap(tr(x.l, c), 9)} ${flip[x.op]} ${wrap(tr(x.r, c), 9)}`;
  const o = tr(x, c);
  return o.prec >= UNARY ? `!${o.text}` : `!(${o.text})`;
}

// ============================================================
// Setting something: x = …, hp -= 1, global.level += 1, alarm[0] = 30…
// ============================================================
type Target =
  /** a variable of the node's own (`read`: how it's read in a sum) */
  | { kind: 'own'; name: string; read: string }
  /** 🌐 one of the game's */
  | { kind: 'global'; name: string; read: string }
  /** a variable of one other: the thing touched, or a copy by its ID */
  | { kind: 'whose'; who: string; name: string }
  /** a variable of every copy of a node (obj_enemy.hp) */
  | { kind: 'every'; node: string; name: string }
  /** a copy's own value (PocketForge's name for it: x, angle, alpha…; `gml`: as typed) */
  | { kind: 'self'; prop: string; gml: string }
  /** the game's: score, lives, health */
  | { kind: 'game'; prop: string }
  | { kind: 'alarm'; n: number };

/** A copy's own values a block can set, by PocketForge's names (self.angle) as well as GameMaker's. */
const SELF_PF = new Set(['x', 'y', 'hspeed', 'vspeed', 'speed', 'direction', 'gravity', 'angle', 'alpha', 'imageIndex', 'imageSpeed', 'visible']);
const NAME = /^[A-Za-z_$][\w$]*$/;

/** What a statement sets (or Bad). */
function targetOf(e: Expr, cx: Cx): Target {
  const w = cx.w;
  if (e.k === 'bad') throw new Bad(e.why);
  if (e.k === 'id') {
    const n = e.name;
    if (NOT_SETTABLE.has(n)) throw new Bad(`${n} can’t be set`);
    if (w.own.has(n)) return { kind: 'own', name: n, read: n };
    if (w.globals.has(n)) return { kind: 'global', name: n, read: n };
    const prop = own(GML_SELF, n);
    if (prop) return { kind: 'self', prop, gml: n };
    if (own(GML_GAME, n)) return { kind: 'game', prop: n };
    if (own(GML_VALUES, n)) throw new Bad(`${n} can’t be set (it’s the game’s own)`);
    if (nodeInCode(w, n) || w.ids.has(n)) throw new Bad(`${n} is a node (or a copy), not a variable`);
    if (RUNTIME_FUNCS.has(n) || BLOCK_FUNCS.has(n)) throw new Bad(`${n} is a function, not a variable`);
    if (gmlOnly(n) || /^vk_/.test(n)) throw new Bad(gmlOnlyWhy(n));
    if (hasPrefix('sound', n) || (/^obj/i.test(n) && hasPrefix('node', n)) || /^rm_/i.test(n)) throw new Bad(`${n} looks like a node’s, a sound’s or a room’s name, not a variable`);
    return { kind: 'own', name: n, read: n };
  }
  if (e.k === 'mem') {
    const name = e.name;
    const base = e.obj;
    if (base.k === 'mem' && base.name === 'vars' && base.obj.k === 'id' && (base.obj.name === 'self' || base.obj.name === 'game')) {
      return base.obj.name === 'self' ? { kind: 'own', name, read: `self.vars.${name}` } : { kind: 'global', name, read: `game.vars.${name}` };
    }
    if (base.k !== 'id') throw new Bad('a block can’t set this');
    switch (base.name) {
      case 'self': {
        if (w.own.has(name)) return { kind: 'own', name, read: `self.${name}` };
        const gml = own(GML_SELF, name);
        if (gml) return { kind: 'self', prop: gml, gml: name };
        if (SELF_PF.has(name)) return { kind: 'self', prop: name, gml: `self.${name}` };
        if (INSTANCE_MEMBERS.has(name)) throw new Bad(`self.${name} is the copy’s own (not a variable of yours): no block sets it`);
        if (gmlOnlyMember(name)) throw new Bad(gmlOnlyWhy(name));
        return { kind: 'own', name, read: `self.${name}` };
      }
      case 'other': {
        if (INSTANCE_MEMBERS.has(name) || own(GML_SELF, name)) throw new Bad(`other.${name}: blocks set only a variable of the thing touched`);
        if (gmlOnlyMember(name)) throw new Bad(gmlOnlyWhy(name));
        return { kind: 'whose', who: 'other', name };
      }
      case 'global': return { kind: 'global', name, read: `global.${name}` };
      case 'game': {
        if (own(GML_GAME, name)) return { kind: 'game', prop: name };
        throw new Bad(`no block sets game.${name}`);
      }
    }
    const node = nodeInCode(w, base.name);
    const copy = w.ids.has(base.name);
    if (node || copy) {
      if (INSTANCE_MEMBERS.has(name) || own(GML_SELF, name)) throw new Bad(`${base.name}.${name}: blocks set only a variable of another node`);
      if (gmlOnlyMember(name)) throw new Bad(gmlOnlyWhy(name));
      return node ? { kind: 'every', node: nodeNamed(w, base.name) ?? base.name, name } : { kind: 'whose', who: base.name, name };
    }
    if (/^obj/i.test(base.name) && hasPrefix('node', base.name)) throw new Bad(`there’s no node ${base.name} in this game`);
    throw new Bad(`${base.name}.${name}: a block can’t set this`);
  }
  if (e.k === 'idx') {
    const idx = unwrapParens(e.index);
    if (e.obj.k === 'id' && e.obj.name === 'alarm') {
      const n = constOf(idx);
      if (n === null || !Number.isInteger(n) || n < 0 || n > 9) throw new Bad('an alarm is 0 to 9 (a number, here)');
      return { kind: 'alarm', n };
    }
    const vars = e.obj.k === 'mem' && e.obj.name === 'vars' && e.obj.obj.k === 'id' ? e.obj.obj.name : null;
    if ((vars === 'self' || vars === 'game') && idx.k === 'str' && NAME.test(idx.t.v)) {
      const name = idx.t.v;
      return vars === 'self' ? { kind: 'own', name, read: `self.vars[${JSON.stringify(name)}]` } : { kind: 'global', name, read: `game.vars[${JSON.stringify(name)}]` };
    }
    throw new Bad('setting an array’s item stays code');
  }
  throw new Bad('a block can’t set this');
}

/** The sign of a "… op= …" (*= is *). */
const signOf = (op: string) => op.slice(0, -1);

/** A statement that sets something: its block(s), or Bad. */
function setOf(target: Expr, op: string, value: Expr, cx: Cx): Item[] {
  const t = targetOf(target, cx);
  const v = () => tr(value, { ...cx, cond: false });
  const sum = (read: string) => (op === '=' ? v().text : joined(read, signOf(op), v()));
  switch (t.kind) {
    case 'own': {
      if (op === '=') {
        const random = randomOf(value, cx);
        if (random) return [blockOf('setVarRandom', { name: t.name, ...random })];
        const x = unwrapParens(value);
        if (x.k === 'call' && x.fn.k === 'id' && x.fn.name === 'clamp' && x.args.length === 3 && sameVar(x.args[0], t, cx)) {
          return [blockOf('clampVar', { name: t.name, min: tr(x.args[1], cx).text, max: tr(x.args[2], cx).text })];
        }
      }
      if (op === '+=') return [blockOf('addVar', { name: t.name, of: '', amount: v().text })];
      if (op === '-=') return [blockOf('addVar', { name: t.name, of: '', amount: negated(value, v()) })];
      return [blockOf('setVar', { name: t.name, of: '', value: sum(t.read) })];
    }
    case 'global': {
      if (op === '+=') return [blockOf('addGlobal', { name: t.name, amount: v().text })];
      if (op === '-=') return [blockOf('addGlobal', { name: t.name, amount: negated(value, v()) })];
      return [blockOf('setGlobal', { name: t.name, value: sum(t.read) })];
    }
    case 'whose': {
      if (op === '=') return [blockOf('setVar', { name: t.name, of: t.who, value: v().text })];
      if (op === '+=' || op === '-=') {
        if (hasWords(value)) throw new Bad(`adding words to ${t.who}’s ${t.name} stays code (the block adds numbers)`);
        return [blockOf('addVar', { name: t.name, of: t.who, amount: op === '+=' ? v().text : negated(value, v()) })];
      }
      throw new Bad(`${t.who}.${t.name} ${op} … stays code`);
    }
    case 'every': {
      if (op === '=') return [blockOf('setVarOf', { object: t.node, name: t.name, value: v().text })];
      throw new Bad(`changing every ${t.node}’s ${t.name} by a sum stays code (GameMaker reads it from the first ${t.node} only)`);
    }
    case 'game': {
      const set = t.prop === 'score' ? 'setScore' : t.prop === 'lives' ? 'setLives' : 'setHealth';
      const add = t.prop === 'score' ? 'addScore' : t.prop === 'lives' ? 'addLives' : 'addHealth';
      // (Add to score's box is its amount; Set score's its value; lives' and health's both n)
      const addBox = t.prop === 'score' ? 'amount' : 'n', setBox = t.prop === 'score' ? 'value' : 'n';
      if (op === '+=') return [blockOf(add, { [addBox]: v().text })];
      if (op === '-=') return [blockOf(add, { [addBox]: negated(value, v()) })];
      return [blockOf(set, { [setBox]: sum(`game.${t.prop}`) })];
    }
    case 'alarm':
      if (op !== '=') throw new Bad('changing an alarm by a sum stays code');
      return alarmSet(t.n, value, cx);
    case 'self': return selfSet(t.prop, t.gml, op, value, cx);
  }
}

/**
 * alarm[n] = steps (GameMaker counts steps, 60 a second; PocketForge's alarms count seconds): a number over 0 → Set alarm
 * n to steps / 60 s; 0 or less → Cancel alarm n (GameMaker never rings it); a sum surely over 0 → Set alarm to it / 60;
 * a sum that could be 0 or less stays code.
 */
function alarmSet(n: number, value: Expr, cx: Cx): Item[] {
  const steps = constOf(value);
  if (steps !== null) return steps <= 0 ? [blockOf('cancelAlarm', { n: String(n) })] : [blockOf('setAlarm', { n: String(n), seconds: secondsOf(steps) })];
  if (positive(value)) return [blockOf('setAlarm', { n: String(n), seconds: `${wrap(tr(value, { ...cx, cond: false }), 12)} / 60` })];
  throw new Bad(`alarm[${n}] set to what could be 0 or less stays code (GameMaker switches the alarm off then)`);
}

/** A copy's own value set: x, y, speeds, direction, angle, gravity, alpha… */
function selfSet(prop: string, gml: string, op: string, value: Expr, cx: Cx): Item[] {
  const v = () => tr(value, { ...cx, cond: false });
  const sum = (read: string) => (op === '=' ? v().text : joined(read, signOf(op), v()));
  switch (prop) {
    case 'x': case 'y': {
      if (op === '+=' || op === '-=') { const d = op === '+=' ? v().text : negated(value, v()); return [blockOf('moveBy', prop === 'x' ? { dx: d, dy: '0' } : { dx: '0', dy: d })]; }
      const to = sum(`self.${prop}`);
      return [blockOf('jumpTo', prop === 'x' ? { x: to, y: 'self.y' } : { x: 'self.x', y: to })];
    }
    case 'hspeed': return [blockOf('setSpeed', { h: sum('self.hspeed'), v: 'self.vspeed' })];
    case 'vspeed': return [blockOf('setSpeed', { h: 'self.hspeed', v: sum('self.vspeed') })];
    case 'speed': return [blockOf('setDirSpeed', { dir: 'self.direction', speed: sum('self.speed') })];
    case 'direction':
      if (op === '+=') return [blockOf('turnBy', { deg: v().text })];
      if (op === '-=') return [blockOf('turnBy', { deg: negated(value, v()) })];
      return [blockOf('setDirSpeed', { dir: sum('self.direction'), speed: 'self.speed' })];
    case 'angle':
      if (op === '+=') return [blockOf('rotateBy', { deg: v().text })];
      if (op === '-=') return [blockOf('rotateBy', { deg: negated(value, v()) })];
      return [blockOf('setAngle', { deg: sum('self.angle') })];
    case 'gravity': return [blockOf('gravity', { g: sum('self.gravity') })];
    case 'alpha': {
      const pct = op === '=' ? percentOf(value) : null;
      if (pct === null) throw new Bad(`${gml} set by a sum stays code (the See-through block holds a whole %)`);
      return [blockOf('setAlpha', { pct })];
    }
    case 'imageSpeed':
      if (op === '=' && constOf(value) === 0) return [blockOf('animSpeed', { fps: '0' })];
      throw new Bad(`${gml} stays code (GameMaker counts it another way)`);
    case 'imageIndex': throw new Bad(`${gml} alone stays code (Show frame stops the animation as well)`);
  }
  throw new Bad(`no block sets ${gml}`);
}

/** Two statements one block does: x = a; y = b → Jump to; x += a; y += b → Move by; hspeed, vspeed → Set speed; … */
function pairOf(a: Stmt, b: Stmt, cx: Cx): Item | null {
  const part = (st: Stmt): { prop: string; op: string; value: Expr } | null => {
    if (st.k !== 'assign' && st.k !== 'incdec') return null;
    let t: Target;
    try { t = targetOf(st.target, cx); } catch (err) { if (err instanceof Bad) return null; throw err; }
    if (t.kind !== 'self') return null;
    return st.k === 'assign' ? { prop: t.prop, op: st.op, value: st.value } : { prop: t.prop, op: st.op === '++' ? '+=' : '-=', value: ONE };
  };
  const p = part(a), q = part(b);
  if (!p || !q) return null;
  try {
    const v = (x: { value: Expr }) => tr(x.value, { ...cx, cond: false });
    const add = (x: { op: string; value: Expr }) => (x.op === '+=' ? v(x).text : negated(x.value, v(x)));
    const both = (pa: string, pb: string, ops: (o: string) => boolean) => p.prop === pa && q.prop === pb && ops(p.op) && ops(q.op);
    const isSet = (o: string) => o === '=';
    const isAdd = (o: string) => o === '+=' || o === '-=';
    if (both('x', 'y', isSet)) return blockOf('jumpTo', { x: v(p).text, y: v(q).text });
    if (both('x', 'y', isAdd)) return blockOf('moveBy', { dx: add(p), dy: add(q) });
    if (both('hspeed', 'vspeed', isSet)) return blockOf('setSpeed', { h: v(p).text, v: v(q).text });
    if (both('direction', 'speed', isSet)) return blockOf('setDirSpeed', { dir: v(p).text, speed: v(q).text });
    if (both('imageSpeed', 'imageIndex', isSet) && constOf(p.value) === 0) return blockOf('setFrame', { index: v(q).text });
  } catch (err) { if (err instanceof Bad) return null; throw err; }
  return null;
}

/** hp = irandom_range(1, 6) and the like: Set hp to a random number's boxes (or null). */
function randomOf(value: Expr, cx: Cx): Record<string, string> | null {
  const x = unwrapParens(value);
  if (x.k !== 'call' || x.fn.k !== 'id') return null;
  const n = x.fn.name, a = x.args;
  const whole = n === 'irandom_range' || n === 'irandom' ? 'whole' : n === 'random_range' || n === 'random' ? 'any' : null;
  if (!whole) return null;
  if (cx.w.own.has(n) || cx.w.globals.has(n)) return null;
  if (a.length === 2) return { min: tr(a[0], cx).text, max: tr(a[1], cx).text, whole };
  if (a.length === 1 && (n === 'irandom' || n === 'random')) return { min: '0', max: tr(a[0], cx).text, whole };
  return null;
}
/** Whether a sum is the very variable being set (hp = clamp(hp, 0, 100)). */
function sameVar(e: Expr, t: Extract<Target, { kind: 'own' }>, cx: Cx): boolean {
  const x = unwrapParens(e);
  try { const u = targetOf(x, cx); return u.kind === 'own' && u.name === t.name; } catch { return false; }
}
/** Whether a sum has words in it (a string): adding it would join words, not add. */
function hasWords(e: Expr): boolean {
  switch (e.k) {
    case 'str': case 'tmpl': return true;
    case 'paren': return hasWords(e.inner);
    case 'un': return e.op !== '-' && e.op !== '+' && hasWords(e.arg);
    case 'bin': return e.op === '+' && (hasWords(e.l) || hasWords(e.r));
    case 'cond': return hasWords(e.a) || hasWords(e.b);
    case 'call': return e.fn.k === 'id' && e.fn.name === 'string';
  }
  return false;
}
/** GameMaker's steps as seconds (60 a second): 30 → 0.5; 20 → 20 / 60 (so nothing is rounded). */
function secondsOf(steps: number): string {
  const s = steps / 60;
  const r = Math.round(s * 10000) / 10000;
  return Math.abs(r - s) < 1e-12 ? String(r) : `${steps} / 60`;
}
/** A number from 0 to 1 typed plainly (0.5, .25, 1) as a whole % (50, 25, 100), or null. */
function percentOf(e: Expr): string | null {
  if (e.k !== 'num' || !/^(\d+)?(\.\d+)?$/.test(e.t.t) || e.t.t === '.') return null;
  const [int = '', frac = ''] = e.t.t.split('.');
  if (frac.replace(/0+$/, '').length > 2) return null;
  const pct = String(Number(`${int || '0'}${(frac + '00').slice(0, 2)}`));
  return pct;
}

// ============================================================
// Calls: instance_destroy(), audio_play_sound(…), room_goto(…)…
// ============================================================
function callOf(e: Expr, cx: Cx): Item[] {
  if (e.k !== 'call') throw new Bad(e.k === 'bad' ? e.why : 'it does nothing by itself');
  const a = e.args;
  const w = cx.w;
  const v = (x: Expr) => tr(x, { ...cx, cond: false }).text;
  const count = (name: string, ...ok: number[]) => { if (!ok.includes(a.length)) throw new Bad(`${name} takes ${ok.join(' or ')} thing${ok.length === 1 && ok[0] === 1 ? '' : 's'} in its ( )`); };
  if (e.fn.k === 'id') {
    const name = e.fn.name;
    if (w.own.has(name) || w.globals.has(name)) throw new Bad(`${name} is a variable of yours: calling it stays code`);
    switch (name) {
      case 'instance_destroy': {
        if (!a.length) return [blockOf('destroySelf')];
        const x = unwrapParens(a[0]);
        if (a.length === 1 && x.k === 'id' && (x.name === 'self' || x.name === 'id')) return [blockOf('destroySelf')];
        if (a.length === 1 && x.k === 'id' && x.name === 'other') return [blockOf('destroyOther')];
        throw new Bad('destroying other copies has no block');
      }
      case 'instance_create_layer': case 'instance_create_depth': case 'instance_create': {
        const n = name === 'instance_create' ? 3 : 4;
        count(name, n);
        if (n === 4 && !harmless(a[2])) throw new Bad(`its ${name === 'instance_create_layer' ? 'layer' : 'depth'} has to be plain (a name, a number or "words")`);
        return [blockOf('spawn', { object: assetOf('node', a[n - 1], cx), x: v(a[0]), y: v(a[1]) })];
      }
      case 'audio_play_sound': {
        count(name, 3, 4, 5, 6);
        const sound = assetOf('sound', a[0], cx);
        if (!harmless(a[1])) throw new Bad('its priority has to be plain (a number or a name)');
        const loop = flagOf(a[2]);
        if (loop === null) throw new Bad('its loop has to be true or false');
        let volume = '100';
        if (a.length > 3) { const pct = percentOf(unwrapParens(a[3])); if (pct === null) throw new Bad('its gain has to be a number from 0 to 1 typed as it is (0.5)'); volume = pct; }
        if (a.length > 4 && constOf(a[4]) !== 0) throw new Bad('playing from part-way in (its offset) stays code');
        return [blockOf('playSound', { sound, volume, pitch: a.length > 5 ? v(a[5]) : '1', loop: loop ? 'loop' : '' })];
      }
      case 'audio_stop_sound': count(name, 1); return [blockOf('stopSound', { sound: assetOf('sound', a[0], cx) })];
      case 'audio_stop_all': count(name, 0); return [blockOf('stopSound', { sound: '' })];
      case 'room_goto': count(name, 1); return [blockOf('gotoRoom', { room: assetOf('room', a[0], cx), how: '' })];
      case 'room_goto_next': count(name, 0); return [blockOf('nextRoom', { how: '' })];
      case 'room_restart': count(name, 0); return [blockOf('restartRoom', { how: '' })];
      case 'game_restart': count(name, 0); return [blockOf('restart')];
      case 'show_message': {
        count(name, 1);
        const text = plainText(a[0]);
        if (text === null) throw new Bad('show_message of anything but "words" stays code');
        return [blockOf('message', { text, seconds: '1.5' })];
      }
      case 'motion_set': count(name, 2); return [blockOf('setDirSpeed', { dir: v(a[0]), speed: v(a[1]) })];
      case 'move_towards_point': count(name, 3); return [blockOf('setDirSpeed', { dir: `point_direction(self.x, self.y, ${v(a[0])}, ${v(a[1])})`, speed: v(a[2]) })];
      case 'alarm_set': {
        count(name, 2);
        const n = constOf(a[0]);
        if (n === null || !Number.isInteger(n) || n < 0 || n > 9) throw new Bad('an alarm is 0 to 9 (a number, here)');
        return alarmSet(n, a[1], cx);
      }
    }
    if (RUNTIME_FUNCS.has(name)) throw new Bad(`${name} has no block`);
    if (/^ds_/.test(name)) throw new Bad('ds_ lists, maps and grids stay code');
    throw new Bad(`${name} isn’t a function PocketForge knows`);
  }
  if (e.fn.k === 'mem' && e.fn.obj.k === 'id') {
    // PocketForge's own, written shorter than a block writes it
    const who = e.fn.obj.name, fn = e.fn.name;
    if (who === 'other' && fn === 'destroy' && !a.length) return [blockOf('destroyOther')];
    if (who === 'game') {
      if ((fn === 'playSound' || fn === 'loopSound') && a.length >= 1 && a.length <= 3) {
        const sound = plainText(a[0]);
        const volume = a.length > 1 ? percentOf(unwrapParens(a[1])) : '100';
        if (sound !== null && volume !== null) return [blockOf('playSound', { sound, volume, pitch: a.length > 2 ? v(a[2]) : '1', loop: fn === 'loopSound' ? 'loop' : '' })];
      }
      if (fn === 'message' && (a.length === 1 || a.length === 2)) {
        const text = plainText(a[0]);
        if (text !== null) return [blockOf('message', { text, seconds: a.length > 1 ? v(a[1]) : '1.5' })];
      }
      if (fn === 'gameOver' && !a.length) return [blockOf('gameOver', { text: 'Game Over' })];
      if (fn === 'win' && !a.length) return [blockOf('youWin', { text: 'You win! 🎉' })];
    }
  }
  throw new Bad('no block does this');
}

/** A box's words from a plain "string" -- one with no {name} in it (a text box puts a variable there) -- or null. */
function plainText(e: Expr): string | null {
  const x = unwrapParens(e);
  if (x.k !== 'str' || x.t.q === '$') return null;
  return /\{\w+\}/.test(x.t.v) ? null : x.t.v;
}
/** true / false / 1 / 0 as it's typed (null: anything else). */
function flagOf(e: Expr): boolean | null {
  const x = unwrapParens(e);
  if (x.k === 'id' && (x.name === 'true' || x.name === 'false')) return x.name === 'true';
  const n = constOf(x);
  return n === 1 ? true : n === 0 ? false : null;
}
/** Plain enough to leave out (a layer's or a priority's): a name, a number, "words". */
function harmless(e: Expr): boolean {
  const x = unwrapParens(e);
  return x.k === 'id' || x.k === 'num' || x.k === 'str' || (x.k === 'un' && (x.op === '-' || x.op === '+') && x.arg.k === 'num');
}
/** The node / sound / room a box needs, from GameMaker's name for it (obj_bullet, snd_hit, rm_menu) or "its name". */
function assetOf(kind: 'node' | 'sound' | 'room', e: Expr, cx: Cx): string {
  const x = unwrapParens(e);
  const w = cx.w;
  let name: string | null = null;
  if (x.k === 'str' && x.t.q !== '$') name = x.t.v;
  else if (x.k === 'id') {
    if (w.own.has(x.name) || w.globals.has(x.name)) throw new Bad(`${x.name} is a variable: the ${kind} has to be named here`);
    name = x.name;
  } else throw new Bad(`the ${kind} has to be named here`);
  const found = kind === 'node' ? nodeNamed(w, name) : kind === 'sound' ? soundNamed(w, name) : roomNamed(w, name);
  if (!found) throw new Bad(`there’s no ${kind} ${name} in this game`);
  return found;
}
