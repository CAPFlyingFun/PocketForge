// gml/script.ts
// ------------------------------------------------------------
// 🎮 A GML SCRIPT, MADE INTO THE RUNTIME'S JAVASCRIPT: what a maker writes or pastes from GameMaker -- repeat, with,
// do … until, switch, and / or / mod / div, `=` as "is equal" in a test, #macro, $FF, @"…" and $"… {x} …" strings,
// a[i, j], the accessors list[| i] map[? k] grid[# x, y], functions, constructors and structs -- turned, statement by
// statement, into JavaScript the runtime runs as a Custom code block (runtime.ts compiles a block's code inside
// `with (game.names) with (game.vars) with (self.vars) { … }`, so GameMaker's functions are there by name).
//
// EACH LINE STAYS ON ITS LINE: line n of the JavaScript is line n of the script (what's added goes on line 1 and on
// the lines it belongs to), so an error's line is the script's line.
//
// HOW GML'S NAMES ARE WRITTEN:
//   • a `var` (and a function's parameter) is a name of its own, `$name` -- kept for the whole script as GameMaker
//     keeps it, never mistaken for a copy's variable or a function of the game's;
//   • x, y, speed, image_angle… are the copy's own: self.x, self.angle (inside `with`, the copy the with is on);
//   • score, lives, health are the game's (game.score); room_width, mouse_x… as PocketForge has them;
//   • any other name set is a variable of the copy -- or the game's 🌐 when the game has it and the copy hasn't
//     (PocketForge's way: `level` is the game's level) -- made if it's new ($$own); `global.` and globalvar are the
//     game's; noone is null, all every copy, other the other copy;
//   • obj_bullet / snd_hit / rm_level2 are the game's node / sound / room when a project is given (match.ts).
// `with (t) { … }` is `__with(t, (self, other) => { … })` (functions.ts makes __with: the runtime runs the body as each
// copy). A top-level `function f()` is a method of the copy (self.vars.f: its other events call it, as GameMaker's
// are); a `constructor` is a JavaScript constructor (its own names are `this.`'s).
//
// WHAT ISN'T UNDERSTOOD IS SAID, NEVER GUESSED: a statement that can't be read is a problem with its line and why, and
// in the JavaScript it is `throw new Error(…)` there -- the script stops at that line, saying so. A GameMaker name or
// function PocketForge hasn't (image_xscale, draw_sprite…) is a problem too (a note: the script still runs).
// Pure, and never throws.
// ------------------------------------------------------------
import type { Project } from '../types';
import { bracketProblems, lex, type Tok } from './lex';
import { GML_GAME, GML_KEY_NAMES, GML_MEMBER, GML_SELF, GML_VALUES, RUNTIME_FUNCS, gmlOnly, gmlOnlyWhy, own } from './table';
import { GML_ALL, GML_FUNCTION_NAMES } from './functions';
import { hasPrefix, nodeInCode, roomNamed, soundNamed, worldOf, type World } from './match';

/** Something in a script that isn't (or isn't wholly) turned into JavaScript. */
export interface GmlScriptProblem {
  /** Its line (from 1). */
  line: number;
  /** That line, as typed. */
  text: string;
  /** Why, in words. */
  why: string;
  /** true: the statement isn't translated -- the script stops there with this message when it runs; false: a note
   *  (the line runs, but something in it does nothing or may fail: a GameMaker name PocketForge hasn't). */
  stops: boolean;
}
/** A script made into JavaScript: the code, and its problems. */
export interface GmlScriptResult {
  /** The JavaScript, line n for line n of the script. */
  js: string;
  /** What wasn't translated, or may not work, and why. */
  problems: GmlScriptProblem[];
}
/** What a translation may know of the game (both left out: the names stay as typed, functions are the copy's). */
export interface GmlScriptOptions {
  /** The game: GameMaker's names for its nodes, sounds and rooms (obj_bullet → Bullet, snd_hit → "hit"). */
  project?: Project;
  /**
   * Where a top-level `function name()` goes: 'self' (default) a method of the copy running the script, as in a
   * GameMaker object's event; 'global' the game's (🌐: every node's code can call it, as a GameMaker script asset's).
   */
  functions?: 'self' | 'global';
}

// ============================================================
// The tree
// ============================================================
interface FnDef {
  name: string | null;
  params: { name: string; def: E | null }[];
  body: S[];
  ctor: boolean;
  parent: { name: string; args: E[]; line: number } | null;
  line: number;
  endLine: number;
}
type E = { line: number } & (
  | { k: 'num'; v: string }
  | { k: 'str'; v: string }
  /** a JavaScript `…` template string, kept as it is */
  | { k: 'raw'; js: string }
  /** GML's $"… {x} …" */
  | { k: 'tstr'; parts: (string | E)[] }
  | { k: 'id'; name: string }
  /** ! - + ~ */
  | { k: 'un'; op: string; arg: E }
  | { k: 'upd'; op: '++' | '--'; prefix: boolean; arg: E }
  /** a sign between two, JavaScript's ('&&' for and, '==' for = in a test), or GML's own 'div' and '^^' (xor) */
  | { k: 'bin'; op: string; l: E; r: E }
  | { k: 'cond'; c: E; a: E; b: E }
  | { k: 'call'; fn: E; args: E[]; end: number }
  | { k: 'mem'; obj: E; name: string }
  /** a[i], a[i, j], and the accessors: acc '|' list, '?' map, '#' grid, '@' array, '$' struct ('' none) */
  | { k: 'idx'; obj: E; acc: string; index: E[] }
  | { k: 'arr'; items: E[]; end: number }
  | { k: 'struct'; props: { key: string; value: E }[]; end: number }
  | { k: 'fn'; f: FnDef }
  | { k: 'new'; callee: E; args: E[]; end: number }
);
type S = { line: number } & (
  | { k: 'empty' }
  | { k: 'expr'; e: E }
  | { k: 'assign'; target: E; op: string; value: E }
  | { k: 'var'; decls: { name: string; init: E | null }[] }
  | { k: 'globalvar'; names: string[] }
  | { k: 'static'; decls: { name: string; init: E | null }[] }
  | { k: 'if'; c: E; then: S; else: S | null }
  | { k: 'while'; c: E; body: S }
  | { k: 'do'; body: S; c: E; until: boolean; cline: number }
  | { k: 'for'; init: S | null; c: E | null; step: S | null; body: S }
  | { k: 'repeat'; n: E; body: S }
  | { k: 'with'; t: E; body: S }
  | { k: 'switch'; e: E; cases: { test: E | null; body: S[]; line: number }[]; endLine: number }
  | { k: 'block'; body: S[]; endLine: number }
  | { k: 'break' } | { k: 'continue' } | { k: 'exit' }
  | { k: 'return'; e: E | null }
  | { k: 'func'; f: FnDef }
  | { k: 'enum'; name: string; members: [string, number][] }
  | { k: 'try'; body: S; param: string | null; handler: S | null; fin: S | null }
  | { k: 'throw'; e: E }
  | { k: 'delete'; target: E }
  /** couldn't be read: the script stops here */
  | { k: 'bad'; why: string }
);

/** Something couldn't be read: why, and the line. */
class Fail extends Error {
  constructor(message: string, readonly line: number) { super(message); }
}

// ============================================================
// What GML's words are
// ============================================================
/** Sign → how tightly it binds (JavaScript's order; GML's is the same where it matters). */
const PREC: Record<string, number> = {
  '??': 3, '||': 4, '^^': 4, '&&': 5, '|': 6, '^': 7, '&': 8,
  '==': 9, '!=': 9, '===': 9, '!==': 9,
  '<': 10, '<=': 10, '>': 10, '>=': 10,
  '<<': 11, '>>': 11, '>>>': 11,
  '+': 12, '-': 12,
  '*': 13, '/': 13, '%': 13, div: 13,
  '**': 14,
};
const SIGN_OPS = new Set(['??', '||', '^^', '&&', '|', '^', '&', '==', '!=', '===', '!==', '<', '<=', '>', '>=', '<<', '>>', '>>>', '+', '-', '*', '/', '%', '**']);
/** GML's words for signs. */
const WORD_OPS: Record<string, string> = { and: '&&', or: '||', xor: '^^', mod: '%', div: 'div' };
const ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '>>>=', '??=', '&&=', '||=']);
/** Words that start a statement and can't be a name in a sum. */
const STATEMENT_WORDS = new Set(['if', 'else', 'var', 'let', 'const', 'globalvar', 'static', 'while', 'for', 'do', 'until', 'repeat', 'switch', 'case', 'default', 'break', 'continue', 'exit', 'return', 'with', 'enum', 'try', 'catch', 'finally', 'throw', 'then', 'begin', 'end', 'delete']);
/** Statements with a body: one that can't be read takes its body with it. */
const COMPOUND = new Set(['if', 'else', 'with', 'for', 'while', 'repeat', 'do', 'switch', 'function', 'try', 'enum']);
/** JavaScript's own words a GML name may be (class = "mage"): written another way. */
const JS_RESERVED = new Set([
  'class', 'debugger', 'export', 'extends', 'import', 'super', 'this', 'void', 'yield', 'implements', 'interface',
  'package', 'private', 'protected', 'public', 'await', 'arguments', 'eval', 'in', 'instanceof', 'typeof', 'let',
  'const', 'var', 'new', 'function', 'null', 'catch', 'finally', 'try', 'throw', 'case', 'default', 'switch', 'with',
  'do', 'while', 'for', 'if', 'else', 'return', 'break', 'continue', 'delete', 'enum', 'static',
]);
/** GameMaker's keys by name: runtime.ts's (vk_left is "Left"), GML_KEY_NAMES', and a few more. */
const KEY_NAMES: Record<string, string> = {
  vk_left: 'Left', vk_right: 'Right', vk_up: 'Up', vk_down: 'Down', vk_space: 'Space', vk_enter: 'Enter', vk_shift: 'Shift',
  vk_control: 'Control', vk_alt: 'Alt', vk_escape: 'Escape', vk_tab: 'Tab', vk_backspace: 'Backspace',
  vk_home: 'Home', vk_end: 'End', vk_pageup: 'PageUp', vk_pagedown: 'PageDown', vk_insert: 'Insert',
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`vk_f${i + 1}`, `F${i + 1}`])),
  ...GML_KEY_NAMES,
};
/** GameMaker's ds_type_ words, as ds_exists (functions.ts) reads them. */
const DS_TYPES: Record<string, string> = { ds_type_list: 'list', ds_type_map: 'map', ds_type_grid: 'grid', ds_type_stack: 'stack', ds_type_queue: 'queue' };
/** Names whose call is fine: the runtime's, functions.ts's, JavaScript's. */
const KNOWN_FUNCS = new Set([...RUNTIME_FUNCS, ...GML_FUNCTION_NAMES, 'instance_create', 'event_inherited', 'typeof']);
/** GameMaker's own functions start like this: one that isn't known is a note ("isn't a function PocketForge has"). */
const GM_FUNCTION = /^(draw_|audio_|sprite_|surface_|shader_|layer_|room_|view_|camera_|window_|display_|physics_|phy_|part_|path_|mp_|file_|ini_|buffer_|network_|font_|tile_|tilemap_|instance_|object_|event_|keyboard_|mouse_|gamepad_|device_|os_|string_|array_|ds_|struct_|variable_|script_|method_|collision_|place_|position_|point_|rectangle_|motion_|move_|game_|show_|get_|date_|alarm_|effect_|vertex_|matrix_|gpu_|texture_|sequence_|animcurve_|timeline_|asset_|json_|base64_|md5_|sha1_|url_|http_|clipboard_|steam_|make_colo|colour_|color_|merge_colo|io_|highscore_|sound_|background_|action_|d3d_)/;

/** A line marker in what's printed: the text after it belongs on that line (resolved at the end). */
const M = (line: number) => `\u0001${line}\u0002`;

// ============================================================
// Macros: #macro NAME value, put in where NAME is used
// ============================================================
interface Macro { toks: Tok[]; line: number }

/** The script's tokens with its #macros put in (and its # lines taken out), and what was wrong with them. */
function withMacros(toks: Tok[], problem: (line: number, why: string, stops: boolean) => void): Tok[] {
  const macros = new Map<string, Macro>();
  const rest: Tok[] = [];
  for (const t of toks) {
    if (t.k !== 'hash') { rest.push(t); continue; }
    const m = /^#macro\s+(?:\w+:)?([A-Za-z_][A-Za-z0-9_]*)\s*([\s\S]*)$/.exec(t.t.trim());
    if (m) {
      if (/\\\s*$/.test(m[2])) { problem(t.line, `a #macro carried on to the next line (with \\) isn’t understood`, true); continue; }
      const lx = lex(m[2]);
      if (lx.problems.length) { problem(t.line, `#macro ${m[1]}: ${lx.problems[0].replace(/^line \d+: /, '')}`, true); continue; }
      macros.set(m[1], { toks: lx.toks, line: t.line });
      continue;
    }
    if (/^#macro\b/.test(t.t)) { problem(t.line, '#macro wants a name and a value (#macro SPEED 4)', true); continue; }
    problem(t.line, `${t.t.split(/\s/)[0]} lines aren’t understood (only #macro, #region and #endregion)`, true);
  }
  if (!macros.size) return rest;
  const out: Tok[] = [];
  const put = (t: Tok, seen: Set<string>, at: Tok, first: boolean) => {
    const m = t.k === 'id' ? macros.get(t.v) : undefined;
    if (!m) { out.push({ ...t, line: at.line, s: at.s, e: at.e, nl: first ? at.nl : false }); return; }
    if (seen.has(t.v)) { problem(at.line, `#macro ${t.v} names itself (a loop of macros)`, true); out.push({ ...t, k: 'num', v: '0', t: '0', line: at.line, s: at.s, e: at.e, nl: first ? at.nl : false }); return; }
    const inner = new Set(seen).add(t.v);
    m.toks.forEach((mt, k) => put(mt, inner, at, first && k === 0));
  };
  for (const t of rest) {
    if (t.k === 'id' && macros.has(t.v)) put(t, new Set(), t, true);
    else out.push(t);
  }
  return out;
}

// ============================================================
// Reading: tokens → statements and sums
// ============================================================
class Parser {
  i = 0;
  constructor(readonly toks: Tok[], readonly problem: (line: number, why: string, stops: boolean) => void) {}

  private peek(k = 0): Tok | undefined { return this.toks[this.i + k]; }
  private isOp(t: Tok | undefined, v: string): boolean { return !!t && t.k === 'op' && t.v === v; }
  private isWord(t: Tok | undefined, w: string): boolean { return !!t && t.k === 'id' && t.v === w; }
  private lineNow(): number { return (this.peek() ?? this.toks[this.toks.length - 1])?.line ?? 1; }
  /** The line of the token just read. */
  private lastLine(): number { return this.toks[this.i - 1]?.line ?? 1; }
  private fail(msg: string, t: Tok | undefined = this.peek()): never { throw new Fail(msg, t?.line ?? this.lineNow()); }
  private expectOp(v: string, what = `a ${v}`): Tok {
    const t = this.peek();
    if (!this.isOp(t, v)) this.fail(`${what} was wanted${t ? ` before “${t.t}”` : ' at the end'}`);
    this.i++;
    return t!;
  }
  private semi() { if (this.isOp(this.peek(), ';')) this.i++; }
  /** A name (a word that isn't one of GML's statement words). */
  private name(what: string): string {
    const t = this.peek();
    if (!t || t.k !== 'id' || STATEMENT_WORDS.has(t.v)) this.fail(`${what} wants a name${t ? ` (not “${t.t}”)` : ''}`);
    this.i++;
    return t.v;
  }

  // ---------------- statements ----------------
  /** Statements up to a } or end (inside a block) or the end of the script. */
  list(inBlock: boolean, inSwitch = false): S[] {
    const out: S[] = [];
    while (this.i < this.toks.length) {
      const t = this.peek()!;
      if (inBlock && (this.isOp(t, '}') || this.isWord(t, 'end'))) break;
      if (inSwitch && (this.isWord(t, 'case') || this.isWord(t, 'default'))) break;
      const at = this.i;
      try {
        out.push(this.stmt());
      } catch (err) {
        if (!(err instanceof Fail)) throw err;
        this.i = at;
        out.push(this.recover(err));
      }
    }
    return out;
  }

  /** A statement that can't be read: to its ; or its line's end (its brackets carry it on), with the body after it. */
  private recover(err: Fail): S {
    const ti = this.i, first = this.toks[ti];
    let depth = 0, j = ti, bySemi = false;
    for (; j < this.toks.length; j++) {
      const t = this.toks[j];
      if (j > ti && t.nl && depth === 0) break;
      if (t.k !== 'op') continue;
      if (t.v === '(' || t.v === '[' || t.v === '{') depth++;
      else if (t.v === ')' || t.v === ']' || t.v === '}') { if (depth === 0) break; depth--; }
      else if (t.v === ';' && depth === 0) { j++; bySemi = true; break; }
    }
    if (depth > 0) for (; j < this.toks.length && depth > 0; j++) { const t = this.toks[j]; if (t.k === 'op') { if ('([{'.includes(t.v)) depth++; else if (')]}'.includes(t.v)) depth--; } }
    if (j === ti) j = ti + 1;
    // (a loop or an if that can't be read takes its { … } body on the next line with it)
    const next = this.toks[j];
    if (!bySemi && first.k === 'id' && COMPOUND.has(first.v) && next && (this.isOp(next, '{') || this.isWord(next, 'begin'))) {
      let d = 0;
      for (; j < this.toks.length; j++) {
        const t = this.toks[j];
        if (this.isOp(t, '{') || this.isWord(t, 'begin')) d++;
        else if (this.isOp(t, '}') || this.isWord(t, 'end')) { d--; if (d === 0) { j++; break; } }
      }
    }
    this.i = j;
    return { k: 'bad', line: first.line, why: err.message };
  }

  /** One statement. */
  stmt(): S {
    const t = this.peek()!;
    const line = t.line;
    if (this.isOp(t, ';')) { this.i++; return { k: 'empty', line }; }
    if (this.isOp(t, '{') || this.isWord(t, 'begin')) return this.block();
    if (t.k === 'id') {
      switch (t.v) {
        case 'if': {
          this.i++;
          const c = this.expr(0);
          if (this.isWord(this.peek(), 'then')) this.i++;
          const then = this.body('if');
          let els: S | null = null;
          if (this.isWord(this.peek(), 'else')) { this.i++; els = this.body('else'); }
          return { k: 'if', line, c, then, else: els };
        }
        case 'var': case 'let': case 'const': { this.i++; const decls = this.decls('var'); this.semi(); return { k: 'var', line, decls }; }
        case 'static': { this.i++; const decls = this.decls('static'); this.semi(); return { k: 'static', line, decls }; }
        case 'globalvar': {
          this.i++;
          const names = [this.name('globalvar')];
          while (this.isOp(this.peek(), ',')) { this.i++; names.push(this.name('globalvar')); }
          this.semi();
          return { k: 'globalvar', line, names };
        }
        case 'while': { this.i++; const c = this.expr(0); return { k: 'while', line, c, body: this.body('while') }; }
        case 'repeat': { this.i++; const n = this.expr(0); return { k: 'repeat', line, n, body: this.body('repeat') }; }
        case 'with': { this.i++; const tg = this.expr(0); return { k: 'with', line, t: tg, body: this.body('with') }; }
        case 'do': {
          this.i++;
          const body = this.body('do');
          const u = this.peek();
          if (!this.isWord(u, 'until') && !this.isWord(u, 'while')) this.fail('do … wants until (or while) after it');
          this.i++;
          const c = this.expr(0);
          this.semi();
          return { k: 'do', line, body, c, until: u!.v === 'until', cline: u!.line };
        }
        case 'for': {
          this.i++;
          this.expectOp('(', 'for wants ( … ; … ; … ) and');
          const init = this.isOp(this.peek(), ';') ? null : this.simple(true);
          this.expectOp(';', 'for wants ; after its start');
          const c = this.isOp(this.peek(), ';') ? null : this.expr(0);
          this.expectOp(';', 'for wants ; after its test');
          const step = this.isOp(this.peek(), ')') ? null : this.simple(false);
          this.expectOp(')', 'for wants ) after its step');
          return { k: 'for', line, init, c, step, body: this.body('for') };
        }
        case 'switch': return this.switchStmt();
        case 'break': case 'continue': case 'exit': this.i++; this.semi(); return { k: t.v, line } as S;
        case 'return': {
          this.i++;
          const n = this.peek();
          let e: E | null = null;
          if (n && !n.nl && !this.isOp(n, ';') && !this.isOp(n, '}') && !this.isWord(n, 'end')) e = this.expr(0);
          this.semi();
          return { k: 'return', line, e };
        }
        case 'function': {
          this.i++;
          const f = this.fn(line);
          if (!f.name) this.fail('a function on its own wants a name (function hurt(n) { … })', t);
          this.semi();
          return { k: 'func', line, f };
        }
        case 'enum': return this.enumStmt();
        case 'try': {
          this.i++;
          const body = this.block();
          let param: string | null = null, handler: S | null = null, fin: S | null = null;
          if (this.isWord(this.peek(), 'catch')) {
            this.i++;
            if (this.isOp(this.peek(), '(')) { this.i++; param = this.name('catch'); this.expectOp(')'); }
            handler = this.block();
          }
          if (this.isWord(this.peek(), 'finally')) { this.i++; fin = this.block(); }
          if (!handler && !fin) this.fail('try wants catch or finally after it');
          return { k: 'try', line, body, param, handler, fin };
        }
        case 'throw': {
          this.i++;
          const n = this.peek();
          if (!n || n.nl) this.fail('throw wants what to throw on its line', t);
          const e = this.expr(0);
          this.semi();
          return { k: 'throw', line, e };
        }
        case 'delete': { this.i++; const target = this.postfix(this.primary()); this.semi(); return { k: 'delete', line, target }; }
        case 'else': this.fail('an else with no if before it');
        case 'case': case 'default': this.fail(`“${t.v}” outside a switch`);
        case 'end': this.fail('an end with no begin before it');
        case 'until': case 'catch': case 'finally': case 'then': this.fail(`“${t.v}” can’t start a statement`);
      }
    }
    const s = this.simple(false);
    this.semi();
    return s;
  }

  /** `name = value, name…` after var / static (and in a for's start). */
  private decls(kw: string): { name: string; init: E | null }[] {
    const out: { name: string; init: E | null }[] = [];
    for (;;) {
      const name = this.name(kw);
      let init: E | null = null;
      if (this.isOp(this.peek(), '=')) { this.i++; init = this.expr(0); }
      out.push({ name, init });
      if (this.isOp(this.peek(), ',')) { this.i++; continue; }
      break;
    }
    return out;
  }

  /** An assignment, a ++ / --, a call -- what a line does (`forStart`: var is allowed). */
  private simple(forStart: boolean): S {
    const t = this.peek();
    if (!t) this.fail('the script ends too soon');
    const line = t.line;
    if (forStart && (this.isWord(t, 'var') || this.isWord(t, 'let'))) { this.i++; return { k: 'var', line, decls: this.decls('var') }; }
    const left = this.expr(0, true);
    const n = this.peek();
    if (n && n.k === 'op' && ASSIGN_OPS.has(n.v)) {
      this.i++;
      const value = this.expr(0);
      return { k: 'assign', line, target: left, op: n.v, value };
    }
    if (left.k === 'call' || left.k === 'upd' || left.k === 'new') return { k: 'expr', line, e: left };
    this.fail(n && !n.nl ? `“${n.t}” wasn’t expected here` : 'a value on its own does nothing (set it, or call it)', n && !n.nl ? n : t);
  }

  /** { … } or begin … end (either closes either). */
  private block(): S {
    const open = this.peek()!;
    this.i++;
    const body = this.list(true);
    const close = this.peek();
    if (!this.isOp(close, '}') && !this.isWord(close, 'end')) this.fail(`a ${open.t} (line ${open.line}) is never closed`, open);
    this.i++;
    return { k: 'block', line: open.line, body, endLine: close!.line };
  }

  /** The body of an if, a loop, a with: one statement (a block is one), or nothing (a lone ;). */
  private body(of: string): S {
    const t = this.peek();
    if (!t) this.fail(`the ${of} has nothing to do`);
    if (this.isOp(t, '}') || this.isWord(t, 'end')) this.fail(`the ${of} has nothing to do`);
    return this.stmt();
  }

  private switchStmt(): S {
    const line = this.peek()!.line;
    this.i++;
    const e = this.expr(0);
    const open = this.peek();
    if (!this.isOp(open, '{') && !this.isWord(open, 'begin')) this.fail('switch wants { case …: … }');
    this.i++;
    const cases: { test: E | null; body: S[]; line: number }[] = [];
    for (;;) {
      const t = this.peek();
      if (!t) this.fail('a switch’s { is never closed', open);
      if (this.isOp(t, '}') || this.isWord(t, 'end')) { this.i++; return { k: 'switch', line, e, cases, endLine: t.line }; }
      if (this.isWord(t, 'case')) {
        this.i++;
        const test = this.expr(1);
        this.expectOp(':', 'case wants : after its value and');
        cases.push({ test, body: this.list(true, true), line: t.line });
      } else if (this.isWord(t, 'default')) {
        this.i++;
        this.expectOp(':', 'default wants : after it and');
        cases.push({ test: null, body: this.list(true, true), line: t.line });
      } else this.fail('a switch’s statements go after a case …: or default:');
    }
  }

  private enumStmt(): S {
    const line = this.peek()!.line;
    this.i++;
    const name = this.name('enum');
    this.expectOp('{', 'an enum wants { … } and');
    const members: [string, number][] = [];
    let next = 0;
    const known = new Map<string, number>();
    while (!this.isOp(this.peek(), '}')) {
      const m = this.name(`enum ${name}`);
      if (this.isOp(this.peek(), '=')) {
        this.i++;
        const v = constOf(this.expr(1), known, name);
        if (v === null) this.fail(`enum ${name}: ${m}’s value has to be a whole number (or a sum of them)`);
        next = v;
      }
      members.push([m, next]);
      known.set(m, next);
      next++;
      if (this.isOp(this.peek(), ',')) { this.i++; continue; }
      if (!this.isOp(this.peek(), '}')) this.fail(`enum ${name} wants , between its names`);
    }
    this.i++;
    this.semi();
    return { k: 'enum', line, name, members };
  }

  /** A function (after `function`): its name, parameters, parent, `constructor` and body. */
  private fn(line: number): FnDef {
    let name: string | null = null;
    if (this.peek()?.k === 'id' && !this.isOp(this.peek(), '(')) name = this.name('function');
    this.expectOp('(', 'a function wants ( … ) and');
    const params: { name: string; def: E | null }[] = [];
    while (!this.isOp(this.peek(), ')')) {
      const p = this.name('a function’s value');
      let def: E | null = null;
      if (this.isOp(this.peek(), '=')) { this.i++; def = this.expr(1); }
      params.push({ name: p, def });
      if (this.isOp(this.peek(), ',')) { this.i++; continue; }
      if (!this.isOp(this.peek(), ')')) this.fail('a function’s values want , between them');
    }
    this.i++;
    let parent: FnDef['parent'] = null, ctor = false;
    if (this.isOp(this.peek(), ':')) {
      const at = this.i++;
      const pn = this.name('a constructor’s parent');
      this.expectOp('(', 'a constructor’s parent wants ( … ) and');
      parent = { name: pn, args: this.args(')'), line: this.toks[at].line };
    }
    if (this.isWord(this.peek(), 'constructor')) { this.i++; ctor = true; }
    if (parent && !ctor) this.fail('a function with a parent (: Parent()) has to be a constructor');
    const t = this.peek();
    if (!this.isOp(t, '{') && !this.isWord(t, 'begin')) this.fail('a function wants { … }');
    const b = this.block() as Extract<S, { k: 'block' }>;
    return { name, params, body: b.body, ctor, parent, line, endLine: b.endLine };
  }

  // ---------------- sums ----------------
  /** A sum whose signs bind at least as tightly as `min`; `noEq`: a = here is "becomes" (a statement's left side). */
  expr(min: number, noEq = false): E {
    let left = this.unary();
    for (;;) {
      const t = this.peek();
      if (!t) break;
      if (this.isOp(t, '?') && min <= 2) {
        this.i++;
        const a = this.expr(2);
        this.expectOp(':', 'a ? b : c wants : and');
        const b = this.expr(2);
        left = { k: 'cond', line: left.line, c: left, a, b };
        continue;
      }
      let op: string | null = null;
      if (t.k === 'op' && SIGN_OPS.has(t.v)) op = t.v;
      else if (t.k === 'op' && t.v === '<>') op = '!=';
      else if (t.k === 'op' && t.v === '=' && !noEq) op = '==';
      else if (t.k === 'id' && own(WORD_OPS, t.v)) op = WORD_OPS[t.v];
      if (!op) break;
      const p = PREC[op];
      if (p < min) break;
      this.i++;
      const right = this.expr(op === '**' ? p : p + 1);
      left = { k: 'bin', line: left.line, op, l: left, r: right };
    }
    return left;
  }

  private unary(): E {
    const t = this.peek();
    if (!t) this.fail('the script ends too soon');
    if ((t.k === 'op' && ['!', '-', '+', '~'].includes(t.v)) || this.isWord(t, 'not')) {
      this.i++;
      return { k: 'un', line: t.line, op: t.v === 'not' ? '!' : t.v, arg: this.unary() };
    }
    if (this.isOp(t, '++') || this.isOp(t, '--')) {
      this.i++;
      return { k: 'upd', line: t.line, op: t.v as '++' | '--', prefix: true, arg: this.unary() };
    }
    if (this.isWord(t, 'new')) {
      this.i++;
      let callee = this.primary();
      while (this.isOp(this.peek(), '.')) { this.i++; callee = { k: 'mem', line: callee.line, obj: callee, name: this.member() }; }
      let args: E[] = [];
      if (this.isOp(this.peek(), '(')) { this.i++; args = this.args(')'); }
      return this.postfix({ k: 'new', line: t.line, callee, args, end: this.lastLine() });
    }
    return this.postfix(this.primary());
  }

  /** A name after a dot (any word: GML's keywords are fine as a struct's names). */
  private member(): string {
    const n = this.peek();
    if (!n || n.k !== 'id') this.fail('a name was wanted after .');
    this.i++;
    return n.v;
  }

  /** Values up to `close`, between commas (a , before it is fine). */
  private args(close: string): E[] {
    const out: E[] = [];
    while (!this.isOp(this.peek(), close)) {
      out.push(this.expr(1));
      if (this.isOp(this.peek(), ',')) { this.i++; continue; }
      if (!this.isOp(this.peek(), close)) this.fail(`a , or ${close} was wanted${this.peek() ? ` before “${this.peek()!.t}”` : ''}`);
    }
    this.i++;
    return out;
  }

  postfix(e: E): E {
    for (;;) {
      const t = this.peek();
      if (!t) break;
      if (this.isOp(t, '(')) { this.i++; const args = this.args(')'); e = { k: 'call', line: e.line, fn: e, args, end: this.lastLine() }; continue; }
      if (this.isOp(t, '.')) { this.i++; e = { k: 'mem', line: e.line, obj: e, name: this.member() }; continue; }
      if (this.isOp(t, '[')) {
        this.i++;
        const n = this.peek();
        let acc = '';
        if (n && n.k === 'op' && ['|', '?', '#', '@'].includes(n.v)) { acc = n.v; this.i++; }
        else if (this.isWord(n, '$')) { acc = '$'; this.i++; }
        else if (n && n.k === 'str' && n.q === '$' && n.s === t.e) {
          // (s[$"key"]: GML's struct accessor, its key written straight after the $)
          this.i++;
          this.expectOp(']');
          e = { k: 'idx', line: e.line, obj: e, acc: '$', index: [{ k: 'str', line: n.line, v: unescapeGml(n.v) }] };
          continue;
        }
        const index = this.args(']');
        if (!index.length) this.fail('[ ] wants something in it');
        const most = acc === '#' ? 2 : acc === '|' || acc === '?' || acc === '$' ? 1 : 2;
        if (index.length > most || (acc === '#' && index.length < 2)) this.fail(acc === '#' ? 'a grid’s [# x, y] wants two values' : `[${acc} …] wants ${most === 1 ? 'one value' : 'one or two values'}`);
        e = { k: 'idx', line: e.line, obj: e, acc, index };
        continue;
      }
      if ((this.isOp(t, '++') || this.isOp(t, '--')) && !t.nl) { this.i++; e = { k: 'upd', line: e.line, op: t.v as '++' | '--', prefix: false, arg: e }; continue; }
      break;
    }
    return e;
  }

  primary(): E {
    const t = this.peek();
    if (!t) this.fail('the script ends too soon');
    const line = t.line;
    if (t.k === 'num') {
      this.i++;
      // (GML's 010 is ten: JavaScript would read it as eight)
      const v = t.v.replace(/_/g, '');
      return { k: 'num', line, v: /^0\d/.test(v) ? String(Number(v)) : v };
    }
    if (t.k === 'str') {
      this.i++;
      if (t.q === '$') return { k: 'tstr', line, parts: this.templateParts(t) };
      return { k: 'str', line, v: t.v };
    }
    if (t.k === 'tmpl') { this.i++; return { k: 'raw', line, js: t.v }; }
    if (t.k === 'id') {
      if (t.v === 'function') { this.i++; return { k: 'fn', line, f: this.fn(line) }; }
      if (STATEMENT_WORDS.has(t.v)) this.fail(`“${t.v}” can’t be in a sum`);
      this.i++;
      return { k: 'id', line, name: t.v };
    }
    if (this.isOp(t, '(')) {
      this.i++;
      const inner = this.expr(0);
      this.expectOp(')');
      return inner;
    }
    if (this.isOp(t, '[')) { this.i++; const items = this.args(']'); return { k: 'arr', line, items, end: this.lastLine() }; }
    if (this.isOp(t, '{')) {
      this.i++;
      const props: { key: string; value: E }[] = [];
      while (!this.isOp(this.peek(), '}')) {
        const k = this.peek();
        if (!k || (k.k !== 'id' && k.k !== 'str' && k.k !== 'num')) this.fail('a struct’s names go before :  ({ hp: 3 })');
        this.i++;
        const key = k.k === 'num' ? String(Number(k.v)) : k.v;
        if (this.isOp(this.peek(), ':')) { this.i++; props.push({ key, value: this.expr(1) }); }
        else if (k.k === 'id') props.push({ key, value: { k: 'id', line: k.line, name: k.v } });
        else this.fail('a struct’s name wants : and its value');
        if (this.isOp(this.peek(), ',')) { this.i++; continue; }
        if (!this.isOp(this.peek(), '}')) this.fail('a struct wants , between its values');
      }
      this.i++;
      return { k: 'struct', line, props, end: this.lastLine() };
    }
    if (this.isOp(t, '=>')) this.fail('arrow functions (=>) aren’t GML: write function (…) { … }');
    this.fail(`“${t.t}” can’t be read here`);
  }

  /** GML's $"… {x} …": its words and its sums. */
  private templateParts(t: Tok): (string | E)[] {
    const body = t.v;
    const parts: (string | E)[] = [];
    let lit = '';
    for (let i = 0; i < body.length; i++) {
      const c = body[i];
      if (c === '\\' && i + 1 < body.length) { lit += unescapeGml(body.slice(i, i + 2)); i++; continue; }
      if (c === '}') { lit += c; continue; }
      if (c !== '{') { lit += c; continue; }
      // (to the } that closes it, past strings in it)
      let depth = 1, j = i + 1;
      for (; j < body.length && depth > 0; j++) {
        const d = body[j];
        if (d === '"' || d === "'") { const end = body.indexOf(d, j + 1); if (end < 0) break; j = end; continue; }
        if (d === '{') depth++;
        else if (d === '}') depth--;
      }
      if (depth > 0) throw new Fail('a { in a $"…" string is never closed with }', t.line);
      const inner = body.slice(i + 1, j - 1);
      const lx = lex(inner);
      if (!inner.trim() || lx.problems.length || bracketProblems(lx.toks).length) throw new Fail(`{${inner}} in a $"…" string can’t be read`, t.line);
      const sub = new Parser(lx.toks.map((x) => ({ ...x, line: t.line })), this.problem);
      let e: E;
      try { e = sub.expr(0); } catch (err) { if (err instanceof Fail) throw new Fail(`{${inner}} in a $"…" string can’t be read: ${err.message}`, t.line); throw err; }
      if (sub.i < sub.toks.length) throw new Fail(`{${inner}} in a $"…" string can’t be read`, t.line);
      if (lit) parts.push(lit);
      lit = '';
      parts.push(e);
      i = j - 1;
    }
    if (lit) parts.push(lit);
    return parts;
  }
}

/** A string's escapes (\n \t \" \\ …) as their letters. */
function unescapeGml(s: string): string {
  return s.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[\s\S])/g, (_, c: string) => {
    if (c[0] === 'u' && c.length > 1) return String.fromCodePoint(parseInt(c[1] === '{' ? c.slice(2, -1) : c.slice(1), 16));
    if (c[0] === 'x' && c.length > 1) return String.fromCharCode(parseInt(c.slice(1), 16));
    return ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', '0': '\0' } as Record<string, string>)[c] ?? c;
  });
}

/** A whole number a sum surely is (an enum's value: numbers, + - * << | & ~, its earlier names), or null. */
function constOf(e: E, known: Map<string, number>, en: string): number | null {
  const v = (x: E): number | null => {
    switch (x.k) {
      case 'num': { const n = Number(x.v); return Number.isInteger(n) ? n : null; }
      case 'id': return known.get(x.name) ?? null;
      case 'mem': return x.obj.k === 'id' && x.obj.name === en ? known.get(x.name) ?? null : null;
      case 'un': { const a = v(x.arg); if (a === null) return null; return x.op === '-' ? -a : x.op === '+' ? a : x.op === '~' ? ~a : null; }
      case 'bin': {
        const a = v(x.l), b = v(x.r);
        if (a === null || b === null) return null;
        const r = ({ '+': a + b, '-': a - b, '*': a * b, '<<': a << b, '>>': a >> b, '|': a | b, '&': a & b, '^': a ^ b } as Record<string, number>)[x.op];
        return r === undefined || !Number.isInteger(r) ? null : r;
      }
      default: return null;
    }
  };
  return v(e);
}

// ============================================================
// Writing: statements and sums → JavaScript
// ============================================================
/** Where names are: a script's top or a function, its `var`s, and (a struct's code) its own names. */
interface Scope {
  locals: Set<string>;
  /** A constructor's or a struct's own names (written this.name), or null. */
  fields: Set<string> | null;
  /** A function (argument0… are its values). */
  fn: boolean;
  /** A constructor (its statics are each struct's). */
  ctor?: boolean;
  parent: Scope | null;
}
interface Cx {
  scope: Scope;
  /** Inside a with's body (no function between): exit and return end the with's caller. */
  inWith: boolean;
  /** The loops round here, innermost last ('with' too: break and continue in a with's body are its). */
  loops: ('loop' | 'switch' | 'with')[];
}

class Writer {
  /** Helpers the script uses ($$own, $$arr): put on its first line. */
  uses = new Set<string>();
  private n = 0;
  /** Names a script's functions are given (a call of one is fine). */
  readonly fnNames = new Set<string>();
  /** Notes already given (once a name a script). */
  private noted = new Set<string>();
  /** Enums, made on the first line. */
  enums: string[] = [];
  readonly globalvars = new Set<string>();

  constructor(
    readonly problem: (line: number, why: string, stops: boolean) => void,
    readonly world: World | null,
    readonly functionsTo: 'self' | 'global',
  ) {}

  private note(line: number, key: string, why: string) { if (!this.noted.has(key)) { this.noted.add(key); this.problem(line, why, false); } }
  private fresh(base: string) { return `$$${base}${this.n++}`; }

  // ---------------- names ----------------
  /** A name's own (a var's): `$name`, or a struct's `this.name`, or null. */
  private localOf(name: string, cx: Cx): string | null {
    let fieldsSeen = false;
    for (let s: Scope | null = cx.scope; s; s = s.parent) {
      if (s.locals.has(name)) return `$${name}`;
      if (s.fields && !fieldsSeen) { if (s.fields.has(name)) return `this.${name}`; fieldsSeen = true; }
    }
    return null;
  }
  private inStruct(cx: Cx) { for (let s: Scope | null = cx.scope; s; s = s.parent) if (s.fields) return true; return false; }
  private inFn(cx: Cx) { for (let s: Scope | null = cx.scope; s; s = s.parent) if (s.fn) return true; return false; }
  /** A copy's variable, read or set: as the copy (or the game) has it, made on the copy if it's new. */
  private ownVar(name: string): string {
    this.uses.add('own');
    return /^[A-Za-z_$][\w$]*$/.test(name) && !JS_RESERVED.has(name) ? `$$own(self, ${JSON.stringify(name)}).${name}` : `$$own(self, ${JSON.stringify(name)})[${JSON.stringify(name)}]`;
  }

  /** A name read. */
  private readId(name: string, line: number, cx: Cx, called = false): string {
    switch (name) {
      case 'self': return this.inStruct(cx) ? 'this' : 'self';
      case 'other': return 'other';
      case 'global': return 'global';
      case 'noone': return 'null';
      case 'all': return JSON.stringify(GML_ALL);
      case 'true': case 'false': case 'undefined': case 'NaN': case 'Infinity': case 'null': return name;
      case 'infinity': return 'Infinity';
      case 'pi': return 'Math.PI';
    }
    const local = this.localOf(name, cx);
    if (local) return local;
    if (/^argument(\d+)?$/.test(name) || name === 'argument_count') {
      if (!this.inFn(cx)) { this.note(line, `arg:${name}`, `${name} only means something inside a function: it’s undefined here`); return 'undefined'; }
      if (name === 'argument_count') return 'arguments.length';
      return name === 'argument' ? 'arguments' : `arguments[${name.slice(8)}]`;
    }
    if (name === 'current_time') return 'current_time()';
    if (name === 'delta_time') return '(game.dt * 1000000)';
    if (own(GML_GAME, name)) return `game.${GML_GAME[name]}`;
    if (own(GML_VALUES, name)) return GML_VALUES[name];
    if (name === 'id') return this.inStruct(cx) ? 'this' : 'self';
    if (own(GML_SELF, name)) return `self.${GML_SELF[name]}`;
    if (own(KEY_NAMES, name)) return JSON.stringify(KEY_NAMES[name]);
    if (own(DS_TYPES, name)) return JSON.stringify(DS_TYPES[name]);
    if (this.globalvars.has(name)) return `global.${name}`;
    if (!called && this.world) {
      const node = nodeInCode(this.world, name);
      if (node) return node;
      if (hasPrefix('sound', name)) {
        const s = soundNamed(this.world, name);
        if (s) return JSON.stringify(s);
        this.note(line, `snd:${name}`, `${name}: there’s no sound by that name in this game`);
      } else if (hasPrefix('room', name)) {
        const r = roomNamed(this.world, name);
        if (r) return JSON.stringify(r);
        this.note(line, `rm:${name}`, `${name}: there’s no room by that name in this game`);
      } else if (hasPrefix('node', name)) this.note(line, `obj:${name}`, `${name}: there’s no node by that name in this game`);
    }
    if (!called && !KNOWN_FUNCS.has(name) && !this.fnNames.has(name) && gmlOnly(name)) {
      this.note(line, `only:${name}`, `${gmlOnlyWhy(name)}: here it’s a variable of the copy, and changes nothing`);
      return this.ownVar(name);
    }
    if (/^vk_/.test(name)) { this.note(line, `vk:${name}`, gmlOnlyWhy(name)); return 'undefined'; }
    if (JS_RESERVED.has(name)) return this.ownVar(name);
    return name;
  }

  // ---------------- sums ----------------
  /** A sum, wrapped in ( ) when it binds less tightly than `min`. */
  ex(e: E, cx: Cx, min: number): string {
    const [s, p] = this.expr(e, cx);
    return p < min ? `(${s})` : s;
  }

  /** A sum and how tightly it binds (18: a name, a value; 17: a call, a.b; 15: !x; 9: ==; 2: a ? b : c). */
  expr(e: E, cx: Cx): [string, number] {
    switch (e.k) {
      case 'num': return [M(e.line) + e.v, e.v.startsWith('-') ? 15 : 18];
      case 'str': return [M(e.line) + JSON.stringify(e.v), 18];
      case 'raw': return [M(e.line) + e.js.replace(/\u0001/g, '\\x01'), 18];
      case 'tstr': {
        const parts = e.parts.map((p) => (typeof p === 'string' ? p.replace(/[\\`]|\$\{|[\u0000-\u001f]/g, (c) => (c === '${' ? '\\${' : c.length === 1 && c < ' ' ? `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}` : '\\' + c)) : `\${${this.ex(p, cx, 0)}}`));
        return [M(e.line) + '`' + parts.join('') + '`', 18];
      }
      case 'id': return [M(e.line) + this.readId(e.name, e.line, cx), 18];
      case 'un': {
        const arg = this.ex(e.arg, cx, 15);
        const glue = (e.op === '-' || e.op === '+') && /^(\u0001\d+\u0002)*[-+]/.test(arg) ? ' ' : '';
        return [`${e.op}${glue}${arg}`, 15];
      }
      case 'upd': return this.update(e.arg, e.op, e.prefix, true, cx, e.line);
      case 'bin': {
        if (e.op === 'div') return [`Math.trunc(${this.ex(e.l, cx, 13)} / ${this.ex(e.r, cx, 14)})`, 17];
        if (e.op === '^^') return [`!(${this.ex(e.l, cx, 0)}) !== !(${this.ex(e.r, cx, 0)})`, 9];
        const p = PREC[e.op];
        // (?? can't sit beside || or && in JavaScript without brackets)
        const mixes = (x: E) => x.k === 'bin' && (e.op === '??' ? x.op === '||' || x.op === '&&' || x.op === '^^' : x.op === '??');
        const l = mixes(e.l) ? `(${this.ex(e.l, cx, 0)})` : this.ex(e.l, cx, e.op === '**' ? 16 : p);
        const r = mixes(e.r) ? `(${this.ex(e.r, cx, 0)})` : this.ex(e.r, cx, e.op === '**' ? p : p + 1);
        return [`${l} ${e.op} ${r}`, p];
      }
      case 'cond': return [`${this.ex(e.c, cx, 3)} ? ${this.ex(e.a, cx, 2)} : ${this.ex(e.b, cx, 2)}`, 2];
      case 'call': return [this.call(e, cx), 17];
      case 'mem': {
        if (e.name === 'id' && e.obj.k === 'id' && (e.obj.name === 'self' || e.obj.name === 'other')) return [this.ex(e.obj, cx, 17), 18];
        if (e.name === 'alarm') this.note(e.line, 'alarm.', 'a copy’s alarm is read one at a time (other.alarm[0])');
        const obj = e.obj.k === 'num' ? `(${this.ex(e.obj, cx, 0)})` : this.ex(e.obj, cx, 17);
        return [`${obj}.${this.memberName(e.name)}`, 17];
      }
      case 'idx': {
        const a = this.alarmOf(e, cx);
        if (a) return [`alarm_get(${a.join(', ')})`, 17];
        const obj = this.ex(e.obj, cx, 17);
        const ix = e.index.map((i) => this.ex(i, cx, 0));
        switch (e.acc) {
          case '|': return [`ds_list_find_value(${obj}, ${ix[0]})`, 17];
          case '?': return [`ds_map_find_value(${obj}, ${ix[0]})`, 17];
          case '#': return [`ds_grid_get(${obj}, ${ix[0]}, ${ix[1]})`, 17];
          default: return [obj + ix.map((i) => `[${i}]`).join(''), 17];
        }
      }
      case 'arr': return [M(e.line) + `[${e.items.map((i) => this.ex(i, cx, 2)).join(', ')}${M(e.end)}]`, 18];
      case 'struct': {
        // (a struct's functions are its methods: inside them its names are this.'s)
        const fields = new Set(e.props.map((p) => p.key));
        const props = e.props.map((p) => {
          const key = /^[A-Za-z_$][\w$]*$/.test(p.key) ? p.key : JSON.stringify(p.key);
          const value = p.value.k === 'fn' ? this.fnExpr(p.value.f, cx, { fields, bind: false }) : this.ex(p.value, cx, 2);
          return `${key}: ${value}`;
        });
        return [M(e.line) + `({ ${props.join(', ')} ${M(e.end)}})`, 18];
      }
      case 'fn': return [this.fnExpr(e.f, cx, { fields: null, bind: this.inStruct(cx) }), 2];
      case 'new': {
        const callee = e.callee.k === 'call' ? `(${this.ex(e.callee, cx, 0)})` : this.ex(e.callee, cx, 17);
        return [M(e.line) + `new ${callee}(${e.args.map((a) => this.ex(a, cx, 2)).join(', ')}${M(e.end)})`, 17];
      }
    }
  }

  /** A name after a dot: GameMaker's for a copy's own values (other.image_angle is other.angle). */
  private memberName(name: string): string { return own(GML_MEMBER, name) ?? name; }

  /** alarm[n] (its own) or other.alarm[n] (another copy's): the values for alarm_get / alarm_set, or null. */
  private alarmOf(e: E, cx: Cx): string[] | null {
    if (e.k !== 'idx' || (e.acc !== '' && e.acc !== '@') || e.index.length !== 1) return null;
    if (e.obj.k === 'id' && e.obj.name === 'alarm' && !this.localOf('alarm', cx)) return [this.ex(e.index[0], cx, 2)];
    if (e.obj.k === 'mem' && e.obj.name === 'alarm') return [this.ex(e.index[0], cx, 2), this.ex(e.obj.obj, cx, 2)];
    return null;
  }

  private call(e: Extract<E, { k: 'call' }>, cx: Cx): string {
    const args = e.args.map((a) => this.ex(a, cx, 2));
    if (e.fn.k === 'id' && !this.localOf(e.fn.name, cx)) {
      const n = e.fn.name;
      if (n === 'typeof') return M(e.line) + `__typeof(${args.join(', ')})`;
      if (n === 'instance_create') {
        if (args.length !== 3) throw new Fail('instance_create wants x, y and a node: instance_create(x, y, obj_bullet)', e.line);
        return M(e.line) + `instance_create_layer(${args[0]}, ${args[1]}, "", ${args[2]})`;
      }
      if (n === 'event_inherited') { this.note(e.line, 'inherited', 'event_inherited(): PocketForge runs a parent node’s events before its child’s by itself, so it does nothing here'); return M(e.line) + 'undefined'; }
      if (!KNOWN_FUNCS.has(n) && !this.fnNames.has(n) && GM_FUNCTION.test(n)) this.note(e.line, `fn:${n}`, `${n}() isn’t a GameMaker function PocketForge has (unless you made one by that name): the line stops with an error when it runs`);
      return `${M(e.line)}${this.readId(n, e.line, cx, true)}(${args.join(', ')}${M(e.end)})`;
    }
    const fn = e.fn.k === 'fn' ? `(${this.ex(e.fn, cx, 0)})` : this.ex(e.fn, cx, 17);
    return `${fn}(${args.join(', ')}${M(e.end)})`;
  }

  // ---------------- setting things ----------------
  /**
   * What can be set: a JavaScript place (`$x`, self.x, $$own(self, "hp").hp, a[i]…) -- or one set through functions
   * (list[| i], map[? k], grid[# x, y], alarm[n]): its values, and how to read and set it.
   */
  private place(t: E, cx: Cx, line: number): { ref: string } | { parts: string[]; get: (p: string[]) => string; set: (p: string[], v: string) => string } {
    switch (t.k) {
      case 'id': {
        const n = t.name;
        const local = this.localOf(n, cx);
        if (local) return { ref: M(t.line) + local };
        if (['self', 'other', 'global', 'noone', 'all', 'true', 'false', 'undefined', 'pi', 'id', 'object_index', 'infinity', 'NaN', 'Infinity', 'null', 'argument_count'].includes(n) || own(GML_VALUES, n) || own(KEY_NAMES, n) || own(DS_TYPES, n) || /^argument\d*$/.test(n) || n === 'current_time' || n === 'delta_time')
          throw new Fail(`${n} can’t be set`, line);
        if (n === 'alarm') throw new Fail('an alarm is set one at a time: alarm[0] = 30', line);
        if (own(GML_GAME, n)) return { ref: M(t.line) + `game.${GML_GAME[n]}` };
        if (own(GML_SELF, n)) return { ref: M(t.line) + `self.${GML_SELF[n]}` };
        if (this.globalvars.has(n)) return { ref: M(t.line) + `global.${n}` };
        if (gmlOnly(n) && !KNOWN_FUNCS.has(n)) this.note(t.line, `only:${n}`, `${gmlOnlyWhy(n)}: here it’s a variable of the copy, and changes nothing`);
        return { ref: M(t.line) + this.ownVar(n) };
      }
      case 'mem': {
        if (t.name === 'id' || t.name === 'object_index') throw new Fail(`${t.name} can’t be set`, line);
        return { ref: `${this.ex(t.obj, cx, 17)}.${this.memberName(t.name)}` };
      }
      case 'idx': {
        const a = this.alarmOf(t, cx);
        if (a) return { parts: a, get: (p) => `alarm_get(${p.join(', ')})`, set: (p, v) => `alarm_set(${p[0]}, ${v}${p[1] ? `, ${p[1]}` : ''})` };
        const ix = t.index.map((i) => this.ex(i, cx, 0));
        switch (t.acc) {
          case '|': return { parts: [this.ex(t.obj, cx, 2), ix[0]], get: (p) => `ds_list_find_value(${p[0]}, ${p[1]})`, set: (p, v) => `ds_list_set(${p[0]}, ${p[1]}, ${v})` };
          case '?': return { parts: [this.ex(t.obj, cx, 2), ix[0]], get: (p) => `ds_map_find_value(${p[0]}, ${p[1]})`, set: (p, v) => `ds_map_set(${p[0]}, ${p[1]}, ${v})` };
          case '#': return { parts: [this.ex(t.obj, cx, 2), ix[0], ix[1]], get: (p) => `ds_grid_get(${p[0]}, ${p[1]}, ${p[2]})`, set: (p, v) => `ds_grid_set(${p[0]}, ${p[1]}, ${p[2]}, ${v})` };
          case '$': return { ref: `${this.ex(t.obj, cx, 17)}[${ix[0]}]` };
        }
        // (an array set: made if it isn't one yet, as GameMaker makes it; a[i, j] is a[i][j], its row made too)
        let arr = this.arrayAt(t.obj, cx);
        for (const i of ix.slice(0, -1)) { this.uses.add('arr'); arr = `$$arr(${arr}, ${i})`; }
        return { ref: `${arr}[${ix[ix.length - 1]}]` };
      }
      default: throw new Fail('that can’t be set (a name, a.b or a[i] can)', line);
    }
  }

  /** The array a sum names, for setting a place in it: made (an empty array) if it isn't one yet. */
  private arrayAt(e: E, cx: Cx): string {
    if (e.k === 'id') {
      const local = this.localOf(e.name, cx);
      if (local && local.startsWith('$')) return `${M(e.line)}(Array.isArray(${local}) ? ${local} : (${local} = []))`;
      if (local) { this.uses.add('arr'); return `$$arr(this, ${JSON.stringify(e.name)})`; }
      const p = this.place(e, cx, e.line);
      if ('ref' in p && p.ref.includes('$$own(')) { this.uses.add('arr'); return `$$arr($$own(self, ${JSON.stringify(e.name)}), ${JSON.stringify(e.name)})`; }
      return this.ex(e, cx, 17);
    }
    if (e.k === 'mem' && e.name !== 'id') { this.uses.add('arr'); return `$$arr(${this.ex(e.obj, cx, 2)}, ${JSON.stringify(this.memberName(e.name))})`; }
    if (e.k === 'idx' && (e.acc === '' || e.acc === '@') && !this.alarmOf(e, cx)) {
      let arr = this.arrayAt(e.obj, cx);
      for (const i of e.index) { this.uses.add('arr'); arr = `$$arr(${arr}, ${this.ex(i, cx, 0)})`; }
      return arr;
    }
    return this.ex(e, cx, 17);
  }

  /** Values that can be read twice (names, a.b, numbers, words): no need to keep them first. */
  private plain(s: string) { return /^(?:\u0001\d+\u0002)*(?:[\w$.]+|"(?:[^"\\]|\\.)*")$/.test(s); }

  /** `target op= value`, as a sum. */
  assign(target: E, op: string, value: E, cx: Cx, line: number): string {
    const p = this.place(target, cx, line);
    const v = this.ex(value, cx, 2);
    if ('ref' in p) return `${p.ref} ${op} ${v}`;
    if (op === '=') return p.set(p.parts, v);
    const bin = op.slice(0, -1);
    if (p.parts.every((x) => this.plain(x))) return p.set(p.parts, `${p.get(p.parts)} ${bin} (${v})`);
    const names = p.parts.map((_, k) => `$$${'abcd'[k]}`);
    return `((${names.join(', ')}) => ${p.set(names, `${p.get(names)} ${bin} (${v})`)})(${p.parts.join(', ')})`;
  }

  /** ++ / -- on something: its value wanted (`used`) or not. */
  private update(target: E, op: '++' | '--', prefix: boolean, used: boolean, cx: Cx, line: number): [string, number] {
    const p = this.place(target, cx, line);
    if ('ref' in p) return prefix ? [`${op}${p.ref}`, 15] : [`${p.ref}${op}`, 16];
    const d = op === '++' ? '+ 1' : '- 1';
    if (!used) return [p.set(p.parts, `${p.get(p.parts)} ${d}`), 17];
    const names = p.parts.map((_, k) => `$$${'abcd'[k]}`);
    return [`((${names.join(', ')}) => { const $$v = ${p.get(names)}; ${p.set(names, `$$v ${d}`)}; return ${prefix ? `$$v ${d}` : '$$v'}; })(${p.parts.join(', ')})`, 17];
  }

  // ---------------- functions ----------------
  /** A function's names: its values, its vars, its statics; and its fields if it's a constructor. */
  private fnScope(f: FnDef, cx: Cx, fields: Set<string> | null): Scope {
    const locals = new Set(f.params.map((p) => p.name));
    // (a constructor's own functions are its methods; another function's are its own names)
    for (const n of varsIn(f.body, !f.ctor)) locals.add(n);
    let own2 = fields;
    if (f.ctor) {
      own2 = new Set<string>();
      for (const n of fieldsIn(f.body)) if (!locals.has(n)) own2.add(n);
      for (const n of staticsIn(f.body)) { locals.delete(n); own2.add(n); }
    } else for (const n of staticsIn(f.body)) locals.add(n);
    return { locals, fields: own2, fn: true, ctor: f.ctor, parent: cx.scope };
  }

  /** A function as a value (`bind`: kept to this struct; `fields`: it's a struct literal's method). */
  fnExpr(f: FnDef, cx: Cx, how: { fields: Set<string> | null; bind: boolean }): string {
    const scope = this.fnScope(f, cx, how.fields ?? (this.inStruct(cx) ? this.structFieldsOf(cx) : null));
    const inner: Cx = { scope, inWith: false, loops: [] };
    const statics = f.ctor ? [] : staticsIn(f.body);
    const params = f.params.map((p) => `$${p.name}${p.def ? ` = ${this.ex(p.def, inner, 2)}` : ''}`).join(', ');
    const lets = [...scope.locals].filter((n) => !f.params.some((p) => p.name === n) && !statics.includes(n)).map((n) => `$${n}`);
    let head = '';
    if (f.parent) head += `${M(f.parent.line)}${this.readId(f.parent.name, f.parent.line, cx, true)}.call(this${f.parent.args.map((a) => ', ' + this.ex(a, inner, 2)).join('')}); `;
    const body = f.body.map((s) => this.stmt(s, inner)).join(' ');
    const name = f.name && /^[A-Za-z_$][\w$]*$/.test(f.name) && !JS_RESERVED.has(f.name) ? ` ${f.name}` : '';
    let fn = `${M(f.line)}function${name}(${params}) {${lets.length ? ` let ${lets.join(', ')};` : ''} ${head}${body} ${M(f.endLine)}}`;
    if (how.bind) fn = `(${fn}).bind(this)`;
    if (statics.length) {
      const st = staticDecls(f.body);
      fn = `(() => { ${st.map((d) => `let $${d.name} = ${d.init ? this.ex(d.init, inner, 2) : 'undefined'};`).join(' ')} return ${fn}; })()`;
    }
    return fn;
  }
  private structFieldsOf(cx: Cx): Set<string> | null { for (let s: Scope | null = cx.scope; s; s = s.parent) if (s.fields) return s.fields; return null; }

  // ---------------- statements ----------------
  /** A statement's body: a block's statements inside { }, or the one statement. */
  private bodyOf(s: S, cx: Cx): string {
    if (s.k === 'block') return `{ ${s.body.map((x) => this.stmt(x, cx)).join(' ')} ${M(s.endLine)}}`;
    return this.stmt(s, cx);
  }

  stmt(s: S, cx: Cx): string {
    const at = M(s.line);
    try {
      return at + this.stmtInner(s, cx);
    } catch (err) {
      if (!(err instanceof Fail)) throw err;
      this.problem(err.line, err.message, true);
      return at + stops(err.line, err.message);
    }
  }

  private stmtInner(s: S, cx: Cx): string {
    switch (s.k) {
      case 'empty': return ';';
      case 'bad': this.problem(s.line, s.why, true); return stops(s.line, s.why);
      case 'expr': {
        if (s.e.k === 'upd') return this.update(s.e.arg, s.e.op, s.e.prefix, false, cx, s.line)[0] + ';';
        return this.ex(s.e, cx, 0) + ';';
      }
      case 'assign': return this.assign(s.target, s.op, s.value, cx, s.line) + ';';
      case 'var': {
        const parts = s.decls.map((d) => `${this.localOf(d.name, cx) ?? `$${d.name}`} = ${d.init ? this.ex(d.init, cx, 2) : 'undefined'}`);
        return parts.join(', ') + ';';
      }
      case 'static': {
        if (!this.inFn(cx)) throw new Fail('static is for a function’s own variables (inside function … { })', s.line);
        // (a constructor's statics are each struct's; a function's are set once, before it's first called: up top)
        if (cx.scope.ctor) return s.decls.map((d) => `if (!(${JSON.stringify(d.name)} in this)) this.${d.name} = ${d.init ? this.ex(d.init, cx, 2) : 'undefined'};`).join(' ');
        return ';';
      }
      case 'globalvar':
        for (const n of s.names) this.globalvars.add(n);
        return s.names.map((n) => `if (!(${JSON.stringify(n)} in global)) global.${n} = undefined;`).join(' ');
      case 'if': return `if (${this.ex(s.c, cx, 0)}) ${this.bodyOf(s.then, cx)}${s.else ? ` else ${this.bodyOf(s.else, cx)}` : ''}`;
      case 'while': return `while (${this.ex(s.c, cx, 0)}) ${this.bodyOf(s.body, { ...cx, loops: [...cx.loops, 'loop'] })}`;
      case 'do': return `do ${this.bodyOf(s.body, { ...cx, loops: [...cx.loops, 'loop'] })} ${M(s.cline)}while (${s.until ? `!(${this.ex(s.c, cx, 0)})` : this.ex(s.c, cx, 0)});`;
      case 'for': {
        const part = (p: S | null) => {
          if (!p) return '';
          if (p.k === 'var') return p.decls.map((d) => `${this.localOf(d.name, cx) ?? `$${d.name}`} = ${d.init ? this.ex(d.init, cx, 2) : 'undefined'}`).join(', ');
          if (p.k === 'assign') return this.assign(p.target, p.op, p.value, cx, p.line);
          if (p.k === 'expr') return p.e.k === 'upd' ? this.update(p.e.arg, p.e.op, p.e.prefix, false, cx, p.line)[0] : this.ex(p.e, cx, 0);
          throw new Fail('a for’s start and step are a setting, ++ or a call', s.line);
        };
        return `for (${part(s.init)}; ${s.c ? this.ex(s.c, cx, 0) : ''}; ${part(s.step)}) ${this.bodyOf(s.body, { ...cx, loops: [...cx.loops, 'loop'] })}`;
      }
      case 'repeat': {
        const r = this.fresh('r');
        return `for (let ${r} = Math.floor(${this.ex(s.n, cx, 0)}); ${r} > 0; ${r}--) ${this.bodyOf(s.body, { ...cx, loops: [...cx.loops, 'loop'] })}`;
      }
      case 'with': {
        const inner: Cx = { scope: cx.scope, inWith: true, loops: [...cx.loops, 'with'] };
        const body = s.body.k === 'block' ? `${s.body.body.map((x) => this.stmt(x, inner)).join(' ')} ${M(s.body.endLine)}` : `${this.stmt(s.body, inner)} `;
        const fn = `(self, other) => { with (self.vars ?? self) { ${body}} }`;
        const target = this.ex(s.t, cx, 2);
        if (!endsScript(s.body)) return `__with(${target}, ${fn});`;
        const w = this.fresh('w');
        return `{ const ${w} = __with(${target}, ${fn}); if (${w}) return ${cx.inWith ? w : `${w}.v`}; }`;
      }
      case 'switch': {
        const inner = { ...cx, loops: [...cx.loops, 'switch' as const] };
        const cases = s.cases.map((c) => `${M(c.line)}${c.test ? `case ${this.ex(c.test, cx, 0)}:` : 'default:'} ${c.body.map((x) => this.stmt(x, inner)).join(' ')}`);
        return `switch (${this.ex(s.e, cx, 0)}) { ${cases.join(' ')} ${M(s.endLine)}}`;
      }
      case 'block': return this.bodyOf(s, cx);
      case 'break': {
        const k = cx.loops[cx.loops.length - 1];
        if (k === 'with') return 'return false;';
        if (k) return 'break;';
        this.note(s.line, 'break', 'break outside a loop ends the script there (as exit does)');
        return cx.inWith ? 'return { v: undefined };' : 'return;';
      }
      case 'continue': {
        const k = [...cx.loops].reverse().find((x) => x !== 'switch');
        if (k === 'with') return 'return;';
        if (k) return 'continue;';
        this.note(s.line, 'continue', 'continue outside a loop ends the script there (as exit does)');
        return cx.inWith ? 'return { v: undefined };' : 'return;';
      }
      case 'exit': return cx.inWith ? 'return { v: undefined };' : 'return;';
      case 'return': {
        const v = s.e ? this.ex(s.e, cx, 2) : 'undefined';
        return cx.inWith ? `return { v: ${v} };` : s.e ? `return ${v};` : 'return;';
      }
      case 'func': {
        const f = s.f;
        const name = f.name!;
        if (this.inStruct(cx) && this.structFieldsOf(cx)?.has(name)) return `this.${name} = ${this.fnExpr(f, cx, { fields: null, bind: true })};`;
        const local = this.localOf(name, cx);
        if (local) return `${local} = ${this.fnExpr(f, cx, { fields: null, bind: false })};`;
        const where = this.functionsTo === 'global' ? 'global' : 'self.vars';
        const key = /^[A-Za-z_$][\w$]*$/.test(name) && !JS_RESERVED.has(name) ? `.${name}` : `[${JSON.stringify(name)}]`;
        return `${where}${key} = ${this.fnExpr(f, cx, { fields: null, bind: false })};`;
      }
      case 'enum': {
        if (this.inFn(cx)) throw new Fail('an enum goes at the top of the script, not inside a function', s.line);
        return ';';
      }
      case 'try': {
        let out = `try ${this.bodyOf(s.body, cx)}`;
        if (s.handler) {
          const scope: Scope = { locals: new Set(s.param ? [s.param] : []), fields: null, fn: false, parent: cx.scope };
          out += ` catch${s.param ? ` ($${s.param})` : ''} ${this.bodyOf(s.handler, { ...cx, scope })}`;
        }
        if (s.fin) out += ` finally ${this.bodyOf(s.fin, cx)}`;
        return out;
      }
      case 'throw': return `throw ${this.ex(s.e, cx, 2)};`;
      case 'delete': return `${this.assign(s.target, '=', { k: 'id', line: s.line, name: 'undefined' }, cx, s.line)};`;
    }
  }
}

/** The statement that stops the script where a line couldn't be translated, saying so. */
function stops(line: number, why: string): string {
  return `throw new Error(${JSON.stringify(`GML line ${line}: ${why}`)});`;
}

/** Whether a with's body has an exit or a return of its own (not a function's inside it). */
function endsScript(s: S): boolean {
  let found = false;
  walk([s], (x) => { if (x.k === 'exit' || x.k === 'return') found = true; }, false);
  return found;
}

/** Each statement, and those inside it (`intoFns`: inside functions' bodies too). */
function walk(list: S[], f: (s: S) => void, intoFns: boolean) {
  for (const s of list) {
    f(s);
    switch (s.k) {
      case 'if': walk([s.then], f, intoFns); if (s.else) walk([s.else], f, intoFns); break;
      case 'while': case 'repeat': case 'with': walk([s.body], f, intoFns); break;
      case 'do': walk([s.body], f, intoFns); break;
      case 'for': if (s.init) walk([s.init], f, intoFns); walk([s.body], f, intoFns); break;
      case 'switch': for (const c of s.cases) walk(c.body, f, intoFns); break;
      case 'block': walk(s.body, f, intoFns); break;
      case 'try': walk([s.body], f, intoFns); if (s.handler) walk([s.handler], f, intoFns); if (s.fin) walk([s.fin], f, intoFns); break;
      case 'func': if (intoFns) walk(s.f.body, f, intoFns); break;
    }
  }
}
/** The names a list of statements makes with var (not inside functions; `fnsToo`: a function's own named functions). */
function varsIn(list: S[], fnsToo: boolean): string[] {
  const out: string[] = [];
  walk(list, (s) => {
    if (s.k === 'var') for (const d of s.decls) out.push(d.name);
    if (fnsToo && s.k === 'func' && s.f.name) out.push(s.f.name);
  }, false);
  return [...new Set(out)];
}
/** A function's statics (`static n = …` straight in its body, or in its blocks). */
function staticDecls(list: S[]): { name: string; init: E | null }[] {
  const out: { name: string; init: E | null }[] = [];
  walk(list, (s) => { if (s.k === 'static') out.push(...s.decls); }, false);
  return out;
}
const staticsIn = (list: S[]) => [...new Set(staticDecls(list).map((d) => d.name))];
/** A constructor's own names: those it sets by their name alone, and its methods. */
function fieldsIn(list: S[]): string[] {
  const out: string[] = [];
  walk(list, (s) => {
    if (s.k === 'assign' && s.target.k === 'id') out.push(s.target.name);
    if (s.k === 'expr' && s.e.k === 'upd' && s.e.arg.k === 'id') out.push(s.e.arg.name);
    if (s.k === 'func' && s.f.name) out.push(s.f.name);
  }, false);
  return [...new Set(out)].filter((n) => !['self', 'other', 'global'].includes(n));
}

// ============================================================
// The whole script
// ============================================================
/**
 * 🎮 A GML script as the runtime's JavaScript (see the top of this file): line n for line n, and what isn't translated
 * (or may not work) with its line and why. Never throws.
 */
export function gmlScriptToJs(code: string, opts: GmlScriptOptions = {}): GmlScriptResult {
  const src = String(code ?? '');
  const lines = src.split('\n');
  const problems: GmlScriptProblem[] = [];
  const seen = new Set<string>();
  const problem = (line: number, why: string, stopsHere: boolean) => {
    const key = `${line}\u0000${why}`;
    if (seen.has(key)) return;
    seen.add(key);
    problems.push({ line, text: (lines[line - 1] ?? '').trim(), why, stops: stopsHere });
  };
  try {
    const lx = lex(src);
    const broken = [...lx.problems, ...bracketProblems(lx.toks)];
    if (broken.length) {
      for (const p of broken) {
        const m = /^line (\d+): (.*)$/.exec(p);
        problem(m ? Number(m[1]) : 1, m ? m[2] : p, true);
      }
      const first = problems[0];
      return { js: `{ ${stops(first.line, `the script can’t be read: ${first.why}`)} }`, problems };
    }
    const toks = withMacros(lx.toks, problem);
    const parser = new Parser(toks, problem);
    const body = parser.list(false);
    let world: World | null = null;
    if (opts.project) { try { world = worldOf(opts.project); } catch { world = null; } }
    const w = new Writer(problem, world, opts.functions === 'global' ? 'global' : 'self');
    // (the names the script's functions have, and its enums: known from the start)
    walk(body, (s) => {
      if (s.k === 'func' && s.f.name) w.fnNames.add(s.f.name);
      if ((s.k === 'assign' && s.value.k === 'fn' && s.target.k === 'id')) w.fnNames.add(s.target.name);
      if (s.k === 'var') for (const d of s.decls) if (d.init?.k === 'fn') w.fnNames.add(d.name);
    }, true);
    const enums: string[] = [];
    const scope: Scope = { locals: new Set(varsIn(body, false)), fields: null, fn: false, parent: null };
    walk(body, (s) => {
      if (s.k !== 'enum') return;
      scope.locals.add(s.name);
      enums.push(`const $${s.name} = Object.freeze({ ${s.members.map(([k, v]) => `${k}: ${v}`).join(', ')} });`);
    }, false);
    // (globalvars are the game's from the script's start)
    walk(body, (s) => { if (s.k === 'globalvar') for (const n of s.names) w.globalvars.add(n); }, true);
    const cx: Cx = { scope, inWith: false, loops: [] };
    const out = body.map((s) => w.stmt(s, cx)).join(' ');
    const lets = [...scope.locals].filter((n) => !enums.some((e) => e.startsWith(`const $${n} `))).map((n) => `$${n}`);
    const prelude = [
      lets.length ? `let ${lets.join(', ')};` : '',
      w.uses.has('own') ? 'const $$own = (s, n) => { const v = s.vars ?? s; return n in v || !(n in game.vars) ? v : game.vars; };' : '',
      w.uses.has('arr') ? 'const $$arr = (o, k) => (Array.isArray(o[k]) ? o[k] : (o[k] = []));' : '',
      ...enums,
    ].filter(Boolean).join(' ');
    return { js: resolveLines(`{ ${prelude}${prelude ? ' ' : ''}${out} ${M(lines.length)}}`), problems: problems.sort((a, b) => a.line - b.line) };
  } catch (err) {
    // (nothing gets out: a script too deep to read, or a fault of the translator's own, is a problem)
    const why = err instanceof RangeError ? 'it’s too deeply nested to read' : `it couldn’t be translated (${(err as Error)?.message ?? err})`;
    problems.push({ line: 1, text: (lines[0] ?? '').trim(), why, stops: true });
    return { js: `{ ${stops(1, why)} }`, problems };
  }
}

/** The line markers made into line breaks: each piece on its line of the script (never earlier, never a line twice). */
function resolveLines(marked: string): string {
  let out = '', line = 1, i = 0;
  while (i < marked.length) {
    const a = marked.indexOf('\u0001', i);
    if (a < 0) { out += marked.slice(i); break; }
    out += marked.slice(i, a);
    const b = marked.indexOf('\u0002', a);
    const want = Number(marked.slice(a + 1, b));
    // (count what's been written: a `…` string kept as it is may hold line breaks of its own)
    for (let k = i; k < a; k++) if (marked.charCodeAt(k) === 10) line++;
    if (want > line) { out = out.replace(/ +$/, '') + '\n'.repeat(want - line); line = want; }
    i = b + 1;
  }
  return out;
}
