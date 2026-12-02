// gml/expr.ts
// ------------------------------------------------------------
// 🎮 A SUM, WRITTEN FOR A BLOCK'S BOX: GML's words for signs as JavaScript's (and → &&, mod → %, div, <>, = in an
// If's test → ==), GameMaker's names as PocketForge's (score → game.score, mouse_x → game.pointer.x, obj_rock → Rock,
// snd_hit → "hit", other.image_angle → other.angle, irandom(6) → irandom(0, 6)) -- and everything else exactly as it
// was typed (a part that needs nothing changed is the script's own text).
// A sum that can't be a box's -- a function PocketForge doesn't know, a name GameMaker has and PocketForge hasn't, a
// struct, an accessor -- throws Bad, saying why: its line stays code.
// Pure: no page.
// ------------------------------------------------------------
import type { Expr } from './parse';
import { PREC } from './parse';
import type { Lexed } from './lex';
import { hasPrefix, nodeInCode, roomNamed, soundNamed, type World } from './match';
import {
  BLOCK_FUNCS, GML_GAME, GML_KEYS, GML_KEY_NAMES, GML_MEMBER, GML_REWRITE, GML_SELF, GML_VALUES, PASS_NAMES, RUNTIME_FUNCS,
  TRUE_FALSE_FUNCS, gmlOnly, gmlOnlyMember, gmlOnlyWhy, own,
} from './table';

/** A sum that can't be a block's box: why, in words. */
export class Bad extends Error {}

export interface TrCx {
  lx: Lexed;
  w: World;
  /** In an If's test: = is "is equal" (GML). Anywhere else it's unclear (JavaScript reads it "becomes"). */
  cond?: boolean;
}

/** A sum written out: its text, how tightly it binds (to put brackets where they're needed), whether it was changed. */
export interface Out { text: string; prec: number; changed: boolean; op?: string }

/** How tightly things bind (JavaScript): a name or a bracket, a call / member, x++, !x / -x. */
export const ATOM = 20, CALL = 16, POSTFIX = 15, UNARY = 14;
const COMPARE = new Set(['==', '!=', '===', '!==', '<', '<=', '>', '>=']);
const BITWISE = new Set(['&', '|', '^']);

/** The script's text of a part. */
const slice = (e: Expr, cx: TrCx) => cx.lx.src.slice(e.s, e.e);
/** A part's own text can go in a box as it is: on one line, with no comment in it. */
function clean(e: Expr, cx: TrCx): boolean {
  if (cx.lx.src.slice(e.s, e.e).includes('\n')) return false;
  return !cx.lx.comments.some((c) => c.s >= e.s && c.e <= e.e);
}
/** A part in brackets when it binds less tightly than `need` (or as tightly, on the wrong side). */
export function wrap(o: Out, need: number, tieNeeds = false): string {
  return o.prec < need || (tieNeeds && o.prec === need) ? `(${o.text})` : o.text;
}

/** 🧮 A sum written for a block's box (or Bad: why it can't be). */
export function tr(e: Expr, cx: TrCx): Out {
  switch (e.k) {
    case 'num': return e.t.t.startsWith('$') ? { text: e.t.v, prec: ATOM, changed: true } : { text: e.t.t, prec: ATOM, changed: false };
    case 'str': return e.t.q === '"' || e.t.q === "'" ? { text: e.t.t, prec: ATOM, changed: false } : { text: JSON.stringify(e.t.v), prec: ATOM, changed: true };
    case 'tmpl': return { text: e.t.t, prec: ATOM, changed: false };
    case 'bad': throw new Bad(e.why);
    case 'id': return ident(e.name, cx);
    case 'paren': {
      const inner = tr(e.inner, cx);
      return inner.changed || !clean(e, cx) ? { text: `(${inner.text})`, prec: ATOM, changed: true } : { text: slice(e, cx), prec: ATOM, changed: false };
    }
    case 'un': {
      if (e.op === 'void' || e.op === 'delete' || e.op === 'await') throw new Bad(`${e.op} stays code`);
      const arg = tr(e.arg, cx);
      const changed = arg.changed || e.ot !== e.op || !clean(e, cx);
      if (!changed) return { text: slice(e, cx), prec: UNARY, changed: false };
      const a = wrap(arg, UNARY);
      const text = e.op === 'typeof' ? `typeof ${a}` : (e.op === '-' || e.op === '+') && /^[-+]/.test(a) ? `${e.op}(${a})` : `${e.op}${a}`;
      return { text, prec: UNARY, changed: true };
    }
    case 'post': {
      const arg = tr(e.arg, cx);
      return arg.changed || !clean(e, cx) ? { text: `${wrap(arg, POSTFIX)}${e.op}`, prec: POSTFIX, changed: true } : { text: slice(e, cx), prec: POSTFIX, changed: false };
    }
    case 'bin': return binary(e, cx);
    case 'cond': {
      const c = tr(e.c, cx), a = tr(e.a, { ...cx, cond: false }), b = tr(e.b, { ...cx, cond: false });
      if (!c.changed && !a.changed && !b.changed && clean(e, cx)) return { text: slice(e, cx), prec: 1, changed: false };
      return { text: `${wrap(c, 2)} ? ${wrap(a, 1)} : ${wrap(b, 1)}`, prec: 1, changed: true };
    }
    case 'call': return call(e, cx);
    case 'mem': {
      const obj = tr(e.obj, { ...cx, cond: false });
      const base = e.obj.k === 'id' ? e.obj.name : null;
      // (global.x, game.x, Math.x, self.vars.x: their own names, not a copy's)
      const plain = base === 'global' || base === 'game' || base === 'Math' || base === 'JSON' || (e.obj.k === 'mem' && e.obj.name === 'vars');
      let name = e.name, renamed = false;
      if (!plain) {
        const to = own(GML_MEMBER, name);
        if (to) { name = to; renamed = true; }
        else if (gmlOnlyMember(name)) throw new Bad(gmlOnlyWhy(name));
      }
      if (!obj.changed && !renamed && clean(e, cx)) return { text: slice(e, cx), prec: CALL, changed: false };
      return { text: `${wrap(obj, CALL)}${e.opt ? '?.' : '.'}${name}`, prec: CALL, changed: true };
    }
    case 'idx': {
      if (e.obj.k === 'id' && e.obj.name === 'alarm') throw new Bad('reading alarm[…] stays code (PocketForge’s alarms count seconds)');
      const obj = tr(e.obj, cx), index = tr(e.index, { ...cx, cond: false });
      if (!obj.changed && !index.changed && clean(e, cx)) return { text: slice(e, cx), prec: CALL, changed: false };
      return { text: `${wrap(obj, CALL)}[${index.text}]`, prec: CALL, changed: true };
    }
    case 'arr': {
      const items = e.items.map((x) => tr(x, { ...cx, cond: false }));
      if (!items.some((x) => x.changed) && clean(e, cx)) return { text: slice(e, cx), prec: ATOM, changed: false };
      return { text: `[${items.map((x) => x.text).join(', ')}]`, prec: ATOM, changed: true };
    }
  }
}

/** A name in a sum: a variable of yours as it is; GameMaker's names PocketForge's way; a node, a sound, a room. */
function ident(name: string, cx: TrCx): Out {
  const same: Out = { text: name, prec: ATOM, changed: false };
  const w = cx.w;
  // (a variable of the node's own, or the game's, comes first -- as it does when the game runs)
  if (w.own.has(name) || w.globals.has(name)) return same;
  if (name === 'id') throw new Bad('id stays code (a copy is self in PocketForge; its ID is a name, not a number)');
  if (own(GML_SELF, name)) return same;
  const game = own(GML_GAME, name);
  if (game) return { text: `game.${game}`, prec: CALL, changed: true };
  const v = own(GML_VALUES, name);
  if (v) return { text: v, prec: /^[\w.]+$/.test(v) ? CALL : ATOM, changed: true };
  if (PASS_NAMES.has(name) || GML_KEYS.has(name)) return same;
  const key = own(GML_KEY_NAMES, name);
  if (key) return { text: JSON.stringify(key), prec: ATOM, changed: true };
  if (/^vk_/.test(name)) throw new Bad(gmlOnlyWhy(name));
  const node = nodeInCode(w, name);
  if (node) return node === name ? same : { text: node, prec: ATOM, changed: true };
  if (w.ids.has(name)) return same;
  if (/^obj/i.test(name) && hasPrefix('node', name)) throw new Bad(`there’s no node ${name} in this game`);
  if (hasPrefix('sound', name)) {
    const s = soundNamed(w, name);
    if (s) return { text: JSON.stringify(s), prec: ATOM, changed: true };
    throw new Bad(`there’s no sound ${name} in this game`);
  }
  if (hasPrefix('room', name)) {
    const r = roomNamed(w, name);
    if (r) return { text: JSON.stringify(r), prec: ATOM, changed: true };
    throw new Bad(gmlOnly(name) ? gmlOnlyWhy(name) : `there’s no room ${name} in this game`);
  }
  if (RUNTIME_FUNCS.has(name)) return same;
  if (gmlOnly(name)) throw new Bad(gmlOnlyWhy(name));
  // (a variable of yours)
  return same;
}

/** A sign between two parts. */
function binary(e: Extract<Expr, { k: 'bin' }>, cx: TrCx): Out {
  if (e.eq && !cx.cond) throw new Bad('an = inside a sum means “is equal” in GameMaker, but “becomes” in JavaScript');
  // (where GameMaker and JavaScript read signs in another order, brackets have to say which)
  const top = (x: Expr) => (x.k === 'bin' ? x.op : null);
  const kids = [top(e.l), top(e.r)];
  if (BITWISE.has(e.op) ? kids.some((k) => k && COMPARE.has(k)) : COMPARE.has(e.op) && kids.some((k) => k && BITWISE.has(k))) throw new Bad('& | ^ beside a comparison need brackets (GameMaker and JavaScript read them in another order)');
  if (e.op === '^^' ? kids.some((k) => k === '&&' || k === '||') : (e.op === '&&' || e.op === '||') && kids.includes('^^')) throw new Bad('xor beside and / or needs brackets');
  const l = tr(e.l, cx), r = tr(e.r, cx);
  if (e.op === 'div') return { text: `Math.trunc(${wrap(l, 12)} / ${wrap(r, 12, true)})`, prec: CALL, changed: true };
  if (e.op === '^^') return { text: `!(${l.text}) !== !(${r.text})`, prec: 8, changed: true, op: '!==' };
  const p = PREC[e.op];
  if (!l.changed && !r.changed && e.ot === e.op && clean(e, cx)) return { text: slice(e, cx), prec: p, changed: false, op: e.op };
  const right = e.op === '**';
  // (?? beside || or && needs brackets in JavaScript)
  const mixNullish = (o: Out) => (e.op === '??' && (o.op === '||' || o.op === '&&')) || ((e.op === '||' || e.op === '&&') && o.op === '??');
  const lt = mixNullish(l) || (right && l.prec === UNARY) ? `(${l.text})` : wrap(l, p, right);
  const rt = mixNullish(r) ? `(${r.text})` : wrap(r, p, !right);
  return { text: `${lt} ${e.op} ${rt}`, prec: p, changed: true, op: e.op };
}

/** A call: PocketForge's own functions as they are, GML's maths as JavaScript's; anything else Bad. */
function call(e: Extract<Expr, { k: 'call' }>, cx: TrCx): Out {
  const args = () => e.args.map((a) => tr(a, { ...cx, cond: false }));
  const fn = e.fn;
  if (fn.k === 'mem') {
    // (a method: game.spawn(…), self.moveToward(…), Math.max(…), a list's push(…))
    const callee = tr(fn, { ...cx, cond: false });
    const as = args();
    if (!callee.changed && !as.some((a) => a.changed) && clean(e, cx)) return { text: slice(e, cx), prec: CALL, changed: false };
    return { text: `${callee.text}(${as.map((a) => a.text).join(', ')})`, prec: CALL, changed: true };
  }
  if (fn.k !== 'id') throw new Bad('a call like this stays code');
  const name = fn.name;
  const w = cx.w;
  // (a variable of yours holding a function: as it is)
  if (w.own.has(name) || w.globals.has(name)) {
    const as = args();
    return as.some((a) => a.changed) || !clean(e, cx) ? { text: `${name}(${as.map((a) => a.text).join(', ')})`, prec: CALL, changed: true } : { text: slice(e, cx), prec: CALL, changed: false };
  }
  if ((name === 'random' || name === 'irandom') && e.args.length === 1) {
    // (GML's random(n) / irandom(n): from 0 to n; PocketForge's take the lowest too)
    const [a] = args();
    return { text: `${name}(0, ${a.text})`, prec: CALL, changed: true };
  }
  const re = own(GML_REWRITE, name);
  if (re) {
    if (e.args.length !== re.args) throw new Bad(`${name} takes ${re.args} number${re.args === 1 ? '' : 's'}`);
    if (name === 'game_get_speed' && !(e.args[0].k === 'id' && e.args[0].name === 'gamespeed_fps')) throw new Bad('game_get_speed(gamespeed_microseconds) stays code');
    const text = re.js(name === 'game_get_speed' ? [] : args().map((a) => a.text));
    // (a call or a number binds as one thing; "(a) * Math.PI / 180" as a product, "(a) === undefined" as a test)
    if (/^[\w.]+\(.*\)$|^\d+$/.test(text) && !/\)\s*[*/]/.test(text)) return { text, prec: ATOM, changed: true };
    return { text, prec: text.includes(' === ') ? PREC['==='] : PREC['*'], changed: true };
  }
  if (RUNTIME_FUNCS.has(name)) {
    const as = args();
    return as.some((a) => a.changed) || !clean(e, cx) ? { text: `${name}(${as.map((a) => a.text).join(', ')})`, prec: CALL, changed: true } : { text: slice(e, cx), prec: CALL, changed: false };
  }
  if (BLOCK_FUNCS.has(name)) throw new Bad(`${name}(…) is a block of its own: what it gives back can’t be used in a sum`);
  if (/^ds_/.test(name)) throw new Bad('ds_ lists, maps and grids stay code');
  if (nodeInCode(w, name) || w.ids.has(name)) throw new Bad(`${name} is a node, not a function`);
  throw new Bad(`${name} isn’t a function PocketForge knows`);
}

// ============================================================
// What a sum is
// ============================================================
/** Its value when it's a number known now (12, room_speed * 2, -1, 0.5 * 60), or null. */
export function constOf(e: Expr): number | null {
  switch (e.k) {
    case 'num': { const n = Number(e.t.v.replace(/_/g, '')); return Number.isFinite(n) ? n : null; }
    case 'paren': return constOf(e.inner);
    case 'id': return e.name === 'room_speed' ? 60 : null;
    case 'un': {
      if (e.op !== '-' && e.op !== '+') return null;
      const v = constOf(e.arg);
      return v === null ? null : e.op === '-' ? -v : v;
    }
    case 'bin': {
      const a = constOf(e.l), b = constOf(e.r);
      if (a === null || b === null) return null;
      const v = e.op === '+' ? a + b : e.op === '-' ? a - b : e.op === '*' ? a * b : e.op === '/' ? a / b : NaN;
      return Number.isFinite(v) ? v : null;
    }
    case 'call': return e.fn.k === 'id' && e.fn.name === 'game_get_speed' && e.args.length === 1 && e.args[0].k === 'id' && e.args[0].name === 'gamespeed_fps' ? 60 : null;
  }
  return null;
}

/** Whether it's surely more than 0 every time (a number over 0, room_speed, irandom_range(30, 60), a sum of those…). */
export function positive(e: Expr): boolean {
  const c = constOf(e);
  if (c !== null) return c > 0;
  switch (e.k) {
    case 'paren': return positive(e.inner);
    case 'bin': return (e.op === '+' || e.op === '*' || e.op === '/') && positive(e.l) && positive(e.r);
    case 'call': {
      if (e.fn.k !== 'id' || !e.args.length) return false;
      const n = e.fn.name;
      if (n === 'irandom_range' || n === 'random_range' || n === 'choose' || n === 'min') return e.args.every(positive);
      if (n === 'max') return e.args.some(positive);
      return false;
    }
  }
  return false;
}

/** Whether it's true or false (not just something that counts as true): an If can test it as it is. */
export function isTrueFalse(e: Expr): boolean {
  switch (e.k) {
    case 'paren': return isTrueFalse(e.inner);
    case 'bin':
      if (COMPARE.has(e.op) || e.op === '^^' || e.op === 'in' || e.op === 'instanceof') return true;
      return (e.op === '&&' || e.op === '||') && isTrueFalse(e.l) && isTrueFalse(e.r);
    case 'un': return e.op === '!';
    case 'id': return e.name === 'true' || e.name === 'false';
    case 'call': return e.fn.k === 'id' && TRUE_FALSE_FUNCS.has(e.fn.name);
    case 'cond': return isTrueFalse(e.a) && isTrueFalse(e.b);
  }
  return false;
}

/** A sum with a minus in front: a number's own sign turned (4 → -4, -4 → 4), else -x / -(a + b). */
export function negated(e: Expr, o: Out): string {
  if (e.k === 'num') return /^0+(\.0*)?$/.test(o.text) ? o.text : `-${o.text}`;
  if (e.k === 'un' && e.op === '-' && e.arg.k === 'num') return e.arg.t.t.startsWith('$') ? e.arg.t.v : e.arg.t.t;
  return o.prec >= UNARY && !/^[-+]/.test(o.text) ? `-${o.text}` : `-(${o.text})`;
}

/** `base op part` (self.x * 2, hp / (a + b)): the part in brackets when it needs them. */
export function joined(base: string, op: string, o: Out): string {
  return `${base} ${op} ${wrap(o, PREC[op] ?? 12, true)}`;
}

/** A part without the brackets round it: ((hp)) → hp (an If's boxes put their own). */
export function unwrapParens(e: Expr): Expr {
  let x = e;
  while (x.k === 'paren') x = x.inner;
  return x;
}
