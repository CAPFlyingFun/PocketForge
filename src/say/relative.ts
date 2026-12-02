// say/relative.ts
// ------------------------------------------------------------
// 💬 RELATIVE CHANGES, as editor changes worked out from the project: "make the ship twice as fast", "50% faster",
// "make the rocks fall faster" (a way of moving before it: the speed),
// "slower by 20%", "make it bigger", "half the size", "double the ship's speed", "speed it up", "make the rock 3 times
// as big".
//   SPEED: everything speed-like the node has, each times the factor --
//     • its behaviours' speeds (🦘 Platformer, 🏃 Top-down, 🚗 Vehicle, 🚶 Wander, 🐟 Flock, 🧭 Pathfinding,
//       🎯 Follow & attack: speed; 🧱 Platform: its speed along a path) → behaviour.ensure with the new settings,
//       kept in each setting's own range;
//     • its blocks' speed boxes (Set speed →/↓, Move toward, Move with the joystick, Walk with joystick, Follow finger,
//       Set direction & speed, Thrust and Steer's top speed, Tank drive, Find a way, Wander, Flock, Follow path, Move
//       where it faces; Move by in an every-frame event) → block.set, each where it is;
//     • its own starting variables with "speed" in their name → var.set.
//     A box that holds code (random(1, 3), a variable) isn't a number to multiply: it's left as it is, and said so.
//   SIZE: its look's width and height (or one of them: taller, wider…) → node.look.
// `said` says exactly what was changed ("Ship’s 🏃 Top-down movement speed 4 → 8, its Move toward speed 2 → 4").
// A node with nothing speed-like is told plainly (the parser answers "none" with that hint): nothing is invented.
// GAME TUNING: "faster" / "bigger" with no amount is ×1.25 (and "slower" / "smaller" ×0.8, its inverse).
// ------------------------------------------------------------
import type { EventRef, Op } from '../ops/types';
import type { ObjectDef } from '../types';
import { BLOCK_MAP } from '../blocks';
import { BEHAVIOUR_MAP, settingsOf, usesOf } from '../behaviours';
import type { Tok } from './tokens';
import { pastFillers, plainNumber, readRefs, type ReadCx, type Ref } from './roles';
import type { NodeInfo } from './world';

/** GAME TUNING: what "faster" / "bigger" with no amount multiplies by (and "slower" / "smaller": its inverse). */
export const STEP_UP = 1.25;

/** What changes. */
export type RelWhat = 'speed' | 'size' | 'w' | 'h' | 'jump';
/** A relative change said: whose (null: the node it's about), what, by what factor, and how it was said. */
export interface RelSpec { target: Ref | null; what: RelWhat; factor: number; shown: string }
export interface RelRead { end: number; spec: RelSpec; lit: number }

const COMPARATIVE: Record<string, [RelWhat, 1 | -1]> = {
  faster: ['speed', 1], quicker: ['speed', 1], speedier: ['speed', 1], slower: ['speed', -1],
  bigger: ['size', 1], larger: ['size', 1], huger: ['size', 1], smaller: ['size', -1], tinier: ['size', -1], littler: ['size', -1],
  taller: ['h', 1], shorter: ['h', -1], wider: ['w', 1], fatter: ['w', 1], narrower: ['w', -1], thinner: ['w', -1], skinnier: ['w', -1],
};
const BASE: Record<string, [RelWhat, 1 | -1]> = {
  fast: ['speed', 1], quick: ['speed', 1], speedy: ['speed', 1], slow: ['speed', -1],
  big: ['size', 1], large: ['size', 1], huge: ['size', 1], small: ['size', -1], little: ['size', -1], tiny: ['size', -1],
  tall: ['h', 1], wide: ['w', 1], short: ['h', -1], narrow: ['w', -1], thin: ['w', -1],
};
const NOUN: Record<string, RelWhat> = { speed: 'speed', pace: 'speed', size: 'size', height: 'h', width: 'w' };
const VERB: Record<string, number> = { double: 2, triple: 3, quadruple: 4, halve: 0.5 };
const UP_VERB = new Set(['increase', 'raise', 'boost', 'grow', 'up']);
const DOWN_VERB = new Set(['decrease', 'reduce', 'lower', 'cut', 'shrink', 'drop']);
const LEAD = new Set(['make', 'set', 'turn', 'get']);
/** A way of moving said before "faster" / "slower": "make the rocks FALL faster", "make my ant MOVE slower" -- speed. */
const MOTION = new Set(['fall', 'move', 'go', 'run', 'drop', 'fly', 'drive', 'swim', 'walk', 'roll', 'travel', 'come', 'race', 'crawl', 'scroll']);
/**
 * 🦘 "make the dodo JUMP higher / lower / twice as high / 50% higher": its jump (the 🦘 Platformer's jump height, its
 * Jump blocks' power). It had gone to "When should it happen?" and made "create Dodo here" (found playtesting).
 */
const JUMP_UP: Record<string, 1 | -1> = { higher: 1, further: 1, farther: 1, lower: -1, less: -1 };

const W = (toks: Tok[], i: number) => (toks[i] && (toks[i].kind === 'word' || toks[i].kind === 'poss' || toks[i].kind === 'sign') ? toks[i].w : '');
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** A factor said before "as" / "the": twice, double, triple, half, a third, "3 times", "3x". */
function factorAt(toks: Tok[], i: number): { end: number; f: number } | null {
  const w = W(toks, i);
  if (w === 'twice' || w === 'double') return { end: i + 1, f: 2 };
  if (w === 'triple' || w === 'thrice') return { end: i + 1, f: 3 };
  if (w === 'half') return { end: i + 1, f: 0.5 };
  if ((w === 'a' || w === 'one') && W(toks, i + 1) === 'third') return { end: i + 2, f: 1 / 3 };
  if ((w === 'a' || w === 'one') && W(toks, i + 1) === 'quarter') return { end: i + 2, f: 0.25 };
  const n = plainNumber(toks, i);
  if (n && (W(toks, n.end) === 'times' || W(toks, n.end) === 'x')) return { end: n.end + 1, f: n.n };
  return null;
}
/** An amount said with a comparative: "50%", "50 percent", "3 times", "half" (by half), "a third". */
function amountAt(toks: Tok[], i: number): { end: number; pct?: number; times?: number; part?: number } | null {
  const w = W(toks, i);
  if (w === 'half') return { end: i + 1, part: 0.5 };
  if ((w === 'a' || w === 'one') && W(toks, i + 1) === 'third') return { end: i + 2, part: 1 / 3 };
  if ((w === 'a' || w === 'one') && W(toks, i + 1) === 'quarter') return { end: i + 2, part: 0.25 };
  const n = plainNumber(toks, i);
  if (!n) return null;
  if (W(toks, n.end) === '%' || W(toks, n.end) === 'percent') return { end: n.end + 1, pct: n.n };
  if (W(toks, n.end) === 'times' || W(toks, n.end) === 'x') return { end: n.end + 1, times: n.n };
  return null;
}
/** The factor an amount makes, up or down. */
function byAmount(a: { pct?: number; times?: number; part?: number }, dir: 1 | -1): number {
  if (a.pct !== undefined) return dir > 0 ? 1 + a.pct / 100 : Math.max(0.01, 1 - a.pct / 100);
  if (a.times !== undefined) return dir > 0 ? a.times : 1 / a.times;
  return dir > 0 ? 1 + (a.part ?? 0) : Math.max(0.01, 1 - (a.part ?? 0));
}

/** Whose: a node's name, me / it / this, said at i (a possessive after it is stepped past: "the ship's"). */
function targetsAt(cx: ReadCx, i: number): { end: number; ref: Ref | null }[] {
  const out: { end: number; ref: Ref | null }[] = [{ end: i, ref: null }];
  const q = pastFillers(cx.toks, i);
  for (const r of readRefs(cx, q)) {
    const ref = (r.v as { r: 'ref'; ref: Ref }).ref;
    if (ref.t === 'other' || ref.t === 'global' || ref.t === 'find' || ref.t === 'player') continue;
    let end = r.end;
    if (cx.toks[end]?.kind === 'poss') end++;
    out.push({ end, ref: ref.t === 'self' || ref.t === 'it' ? null : ref });
  }
  return out;
}

/** 🔎 Relative changes said at p: every way they read. */
export function readRelative(cx: ReadCx, p: number): RelRead[] {
  const toks = cx.toks;
  const out: RelRead[] = [];
  const w = (i: number) => W(toks, i);
  const said = (from: number, to: number) => toks.slice(from, to).map((t) => t.raw).join(' ').replace(/ %/g, '%').replace(/ 's/g, '’s');
  const push = (end: number, target: Ref | null, what: RelWhat, factor: number, lit: number) => {
    if (!(factor > 0) || !Number.isFinite(factor) || factor === 1) return;
    out.push({ end, spec: { target, what, factor: r3(factor), shown: said(p, end) }, lit });
  };
  // ---- [make] [TARGET] MOD ----
  const lead = LEAD.has(w(p)) ? 1 : 0;
  for (const t of targetsAt(cx, p + lead)) {
    // (no lead word: no target either -- "twice as fast", "50% faster" -- or it's the ship's own words)
    if (!lead && t.ref) continue;
    const k = pastFillers(toks, t.end);
    const base = lead + (t.end - p - lead);
    // FACTOR as BASE: "twice as fast", "half as big", "3 times as fast"
    const f = factorAt(toks, k);
    if (f && w(f.end) === 'as' && BASE[w(f.end + 1)]) {
      const [what, dir] = BASE[w(f.end + 1)];
      let end = f.end + 2;
      if (w(end) === 'as' && ['before', 'now', 'it', 'usual'].includes(w(end + 1))) end += w(end + 1) === 'it' && w(end + 2) === 'is' ? 3 : 2;
      push(end, t.ref, what, dir > 0 ? f.f : 1 / f.f, base + 3);
    }
    // FACTOR the NOUN: "half the size", "twice the speed"
    if (f && w(f.end) === 'the' && NOUN[w(f.end + 1)]) push(f.end + 2, t.ref, NOUN[w(f.end + 1)], f.f, base + 2);
    // 🦘 jump [AMOUNT] higher / lower; jump twice as high
    if (w(k) === 'jump' || w(k) === 'jumps') {
      const a = amountAt(toks, k + 1);
      if (a && JUMP_UP[w(a.end)]) push(a.end + 1, t.ref, 'jump', byAmount(a, JUMP_UP[w(a.end)]), base + 3);
      if (JUMP_UP[w(k + 1)]) {
        const dir = JUMP_UP[w(k + 1)];
        if (w(k + 2) === 'by') { const b = amountAt(toks, k + 3); if (b) push(b.end, t.ref, 'jump', byAmount(b, dir), base + 3); }
        push(k + 2, t.ref, 'jump', dir > 0 ? STEP_UP : 1 / STEP_UP, base + 2);
      }
      const jf = factorAt(toks, k + 1);
      if (jf && w(jf.end) === 'as' && (w(jf.end + 1) === 'high' || w(jf.end + 1) === 'far')) push(jf.end + 2, t.ref, 'jump', jf.f, base + 4);
    }
    // (a way of moving before it -- "fall faster", "move 50% slower" -- says it's the speed, and counts as a word read)
    for (const [kk, extra] of (MOTION.has(w(k)) ? [[k + 1, 1]] : [[k, 0]]) as [number, number][]) {
      const speedOnly = extra > 0;
      // AMOUNT COMPARATIVE: "50% faster", "3 times bigger"
      const a = amountAt(toks, kk);
      if (a && COMPARATIVE[w(a.end)] && (!speedOnly || COMPARATIVE[w(a.end)][0] === 'speed')) {
        const [what, dir] = COMPARATIVE[w(a.end)];
        let end = a.end + 1;
        if (w(end) === 'than' && ['before', 'now', 'usual'].includes(w(end + 1))) end += 2;
        push(end, t.ref, what, byAmount(a, dir), base + 2 + extra);
      }
      // COMPARATIVE [by AMOUNT]: "faster", "slower by 20%", "bigger by half"
      if (COMPARATIVE[w(kk)] && (!speedOnly || COMPARATIVE[w(kk)][0] === 'speed')) {
        const [what, dir] = COMPARATIVE[w(kk)];
        let end = kk + 1;
        if (w(end) === 'than' && ['before', 'now', 'usual'].includes(w(end + 1))) end += 2;
        if (w(end) === 'by') {
          const b = amountAt(toks, end + 1);
          if (b) push(b.end, t.ref, what, byAmount(b, dir), base + 2 + extra);
        }
        push(end, t.ref, what, dir > 0 ? STEP_UP : 1 / STEP_UP, base + 1 + extra);
      }
    }
  }
  // ---- double / triple / halve [TARGET's | the] NOUN [of TARGET] ----
  if (VERB[w(p)] !== undefined) {
    const f = VERB[w(p)];
    for (const t of targetsAt(cx, p + 1)) {
      const k = pastFillers(toks, t.end);
      if (!NOUN[w(k)]) continue;
      let ref = t.ref;
      let end = k + 1;
      if (!ref && w(end) === 'of') for (const o of targetsAt(cx, end + 1)) if (o.ref) { ref = o.ref; end = o.end; break; }
      push(end, ref, NOUN[w(k)], f, 2);
    }
  }
  // ---- speed [TARGET] up / slow [TARGET] down [by AMOUNT]; "speed up the ship" ----
  if (w(p) === 'speed' || w(p) === 'slow') {
    const dir: 1 | -1 = w(p) === 'speed' ? 1 : -1;
    const particle = dir > 0 ? 'up' : 'down';
    const forms: { end: number; ref: Ref | null }[] = [];
    if (w(p + 1) === particle) for (const t of targetsAt(cx, p + 2)) forms.push(t);
    for (const t of targetsAt(cx, p + 1)) if (w(t.end) === particle) forms.push({ end: t.end + 1, ref: t.ref });
    for (const t of forms) {
      if (w(t.end) === 'by') { const b = amountAt(toks, t.end + 1); if (b) push(b.end, t.ref, 'speed', byAmount(b, dir), 3); }
      push(t.end, t.ref, 'speed', dir > 0 ? STEP_UP : 1 / STEP_UP, 2);
    }
  }
  // ---- increase / reduce [TARGET's | the] NOUN [of TARGET] [by AMOUNT] ----
  if (UP_VERB.has(w(p)) || DOWN_VERB.has(w(p))) {
    const dir: 1 | -1 = UP_VERB.has(w(p)) ? 1 : -1;
    for (const t of targetsAt(cx, p + 1)) {
      const k = pastFillers(toks, t.end);
      if (!NOUN[w(k)]) continue;
      let ref = t.ref, end = k + 1;
      if (!ref && w(end) === 'of') for (const o of targetsAt(cx, end + 1)) if (o.ref) { ref = o.ref; end = o.end; break; }
      if (w(end) === 'by') { const b = amountAt(toks, end + 1); if (b) push(b.end, ref, NOUN[w(k)], byAmount(b, dir), 3); }
      push(end, ref, NOUN[w(k)], dir > 0 ? STEP_UP : 1 / STEP_UP, 2);
    }
  }
  return out;
}

// ============================================================
// Working it out on the node
// ============================================================
/** Behaviours' speed-like settings. */
const BEHAVIOUR_SPEED: Record<string, string[]> = {
  platformer: ['speed'], topDown: ['speed'], vehicle: ['speed'], wander: ['speed'], flock: ['speed'], pathfinding: ['speed'],
  followAttack: ['speed'], platform: ['pathSpeed'],
};
/** Blocks' speed-like boxes, and how each is said. */
const BLOCK_SPEED: Record<string, [string, string][]> = {
  setSpeed: [['h', 'Set speed → (right)'], ['v', 'Set speed ↓ (down)']], moveTowardObject: [['speed', 'Move toward speed']],
  joystick: [['speed', 'Move with the joystick speed']], joySpeed: [['speed', 'Walk with joystick speed']], followFinger: [['speed', 'Follow finger speed']],
  setDirSpeed: [['speed', 'Set direction & speed']], thrustJoystick: [['max', 'Thrust top speed']], steerJoystick: [['max', 'Steer top speed']],
  tankDrive: [['speed', 'Tank drive speed']], pathTo: [['speed', 'Find a way speed']], wander: [['speed', 'Wander speed']],
  flock: [['speed', 'Flock speed']], followPath: [['speed', 'Follow path speed']], dirFromAngle: [['speed', 'Move where it faces speed']],
};
/** Events that run every frame (a Move by in one is a speed). */
const EVERY_FRAME = new Set(['step', 'stepBegin', 'stepEnd', 'keyHold', 'actionHold', 'dragging']);

/** The event at index k of a node, as an EventRef that finds exactly it (ops/core.ts findEvent). */
export function eventRefOf(o: ObjectDef, k: number): EventRef {
  const ev = o.events[k];
  const ref: EventRef = { type: ev.type };
  if (ev.param !== undefined) ref.param = ev.param;
  let nth = 0;
  for (let i = 0; i < k; i++) {
    const e = o.events[i];
    if (e.type === ev.type && (ref.param === undefined || (e.param ?? '') === ref.param)) nth++;
  }
  if (nth) ref.nth = nth;
  return ref;
}

const num = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
};
const r2 = (n: number) => Math.round(n * 100) / 100;

/** What a relative change comes to on a node: its changes and what they are in words -- or why there's nothing to change. */
export function relativeOps(spec: RelSpec, node: NodeInfo): { ops: Op[]; said: string } | { nothing: string } {
  const o = node.obj;
  const ref = { id: node.id, name: node.name };
  const times = spec.factor >= 1 ? `×${r2(spec.factor)}` : `×${r2(spec.factor)}`;
  if (spec.what === 'jump') return jumpOps(spec, node, times);
  if (spec.what !== 'speed') {
    const w0 = o.sprite?.w ?? 40, h0 = o.sprite?.h ?? 40;
    const fit = (n: number) => Math.max(1, Math.min(4096, Math.round(n)));
    const w1 = spec.what === 'h' ? w0 : fit(w0 * spec.factor);
    const h1 = spec.what === 'w' ? h0 : fit(h0 * spec.factor);
    if (w1 === w0 && h1 === h0) return { nothing: `${node.name} is ${w0}×${h0} already: ${spec.shown} changes nothing (1 to 4096 px).` };
    const look: Record<string, number> = {};
    if (w1 !== w0) look.w = w1;
    if (h1 !== h0) look.h = h1;
    const what = spec.what === 'size' ? 'size' : spec.what === 'w' ? 'width' : 'height';
    return { ops: [{ op: 'node.look', node: ref, look }], said: `${node.name}’s ${what} ${w0}×${h0} → ${w1}×${h1} (${times})` };
  }
  const ops: Op[] = [];
  const parts: string[] = [];
  const left: string[] = [];
  // its behaviours
  for (const use of usesOf(o)) {
    const keys = BEHAVIOUR_SPEED[use.id];
    const def = BEHAVIOUR_MAP[use.id];
    if (!keys || !def) continue;
    const s = settingsOf(use);
    const settings: Record<string, number> = {};
    for (const key of keys) {
      const sd = def.settings.find((x) => x.key === key);
      const v = num(s[key]);
      if (v === null) { if (String(s[key] ?? '').trim()) left.push(`${def.icon} ${def.name}’s ${key} is ${String(s[key])}`); continue; }
      if (v === 0) continue;
      const nv = r2(Math.max(sd?.min ?? -Infinity, Math.min(sd?.max ?? Infinity, v * spec.factor)));
      if (nv === v) { left.push(`${def.icon} ${def.name}’s ${key} is at its ${spec.factor > 1 ? 'most' : 'least'} (${v})`); continue; }
      settings[key] = nv;
      parts.push(`${def.icon} ${def.name} ${key} ${v} → ${nv}`);
    }
    if (Object.keys(settings).length) ops.push({ op: 'behaviour.ensure', node: ref, id: use.id, settings });
  }
  // its blocks
  o.events.forEach((ev, k) => {
    ev.actions.forEach((a, at) => {
      let boxes = BLOCK_SPEED[a.block];
      if (!boxes && a.block === 'moveBy' && EVERY_FRAME.has(ev.type)) boxes = [['dx', 'Move by x'], ['dy', 'Move by y']];
      if (!boxes) return;
      const args: Record<string, number> = {};
      for (const [key, label] of boxes) {
        const raw = a.args[key];
        if (raw === undefined || String(raw).trim() === '') continue;
        const v = num(raw);
        if (v === null) { left.push(`${label} is code (${String(raw)}): left as it is`); continue; }
        if (v === 0) continue;
        const nv = r2(v * spec.factor);
        args[key] = nv;
        parts.push(`${label} ${v} → ${nv}`);
      }
      if (Object.keys(args).length && BLOCK_MAP[a.block]) ops.push({ op: 'block.set', node: ref, event: eventRefOf(o, k), at, args });
    });
  });
  // its own speed variables
  for (const v of o.vars ?? []) {
    if (!/speed/i.test(v.name)) continue;
    const n = num(v.value);
    if (n === null || n === 0 || typeof v.value !== 'number') continue;
    const nv = r2(n * spec.factor);
    ops.push({ op: 'var.set', node: ref, name: v.name, value: nv });
    parts.push(`its ${v.name} variable ${n} → ${nv}`);
  }
  if (!ops.length) {
    return {
      nothing: left.length
        ? `${node.name}’s speed can’t be worked out: ${left.join('; ')}.`
        : `${node.name} has nothing speed-like to change: no moving behaviour (🏃 Top-down movement, 🦘 Platformer…), no speed in its blocks, no speed variable. Give it one first.`,
    };
  }
  return { ops, said: `${node.name} ${times}: ${parts.join(', ')}${left.length ? ` (${left.join('; ')})` : ''}` };
}

/** 🦘 A jump made higher or lower: the 🦘 Platformer's jump height (in its range), its Jump blocks' power. */
function jumpOps(spec: RelSpec, node: NodeInfo, times: string): { ops: Op[]; said: string } | { nothing: string } {
  const o = node.obj;
  const ref = { id: node.id, name: node.name };
  const ops: Op[] = [];
  const parts: string[] = [];
  const left: string[] = [];
  for (const use of usesOf(o)) {
    if (use.id !== 'platformer') continue;
    const def = BEHAVIOUR_MAP[use.id];
    const sd = def?.settings.find((x) => x.key === 'jump');
    const v = num(settingsOf(use).jump);
    if (!def || v === null || v === 0) continue;
    const nv = Math.round(Math.max(sd?.min ?? 1, Math.min(sd?.max ?? Infinity, v * spec.factor)));
    if (nv === v) { left.push(`${def.icon} ${def.name}’s jump is at its ${spec.factor > 1 ? 'most' : 'least'} (${v})`); continue; }
    ops.push({ op: 'behaviour.ensure', node: ref, id: use.id, settings: { jump: nv } });
    parts.push(`${def.icon} ${def.name} jump height ${v} → ${nv} px`);
  }
  o.events.forEach((ev, k) => {
    ev.actions.forEach((a, at) => {
      if (a.block !== 'jump2d' && a.block !== 'jump3d') return;
      const raw = a.args.power;
      const v = num(raw);
      if (v === null) { if (String(raw ?? '').trim()) left.push(`a Jump block’s power is code (${String(raw)}): left as it is`); return; }
      if (v === 0) return;
      // (a jump's height goes with its speed squared: the power is scaled by the root, so "twice as high" is twice as high)
      const nv = r2(v * Math.sqrt(spec.factor));
      ops.push({ op: 'block.set', node: ref, event: eventRefOf(o, k), at, args: { power: nv } });
      parts.push(`Jump power ${v} → ${nv}`);
    });
  });
  if (!ops.length) {
    return { nothing: left.length ? `${node.name}’s jump can’t be worked out: ${left.join('; ')}.` : `${node.name} doesn’t jump: no 🦘 Platformer character, no Jump block. Give it one first (Move › Add controls for… › 🦘 Platformer).` };
  }
  return { ops, said: `${node.name}’s jump ${times}: ${parts.join(', ')}${left.length ? ` (${left.join('; ')})` : ''}` };
}
