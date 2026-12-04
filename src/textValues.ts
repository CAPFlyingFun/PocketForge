// ============================================================
// 🔤 A UI TEXT'S {VALUES} (what's offered; editor/textValues.ts is the box that offers them)
// ============================================================
// A drawn text fills in {name}s as the game plays: {score}, a variable of the game's or of its own node, or
// another node's with a dot ({Char1.belly}, {Ship.count}). Nobody can be expected to know those names, so the
// text box offers them: type { (or tap ＋ Value) and the game's values are listed, narrowed as you type;
// tapping one puts it in, braces and all. A {name} that isn't one of them but is close to one ({Char1.setbelly})
// is told which it may be, under the box.
// (Joshua, 2026-12-02: "when you type in the text, it should be smart and automatically let you select different
// node's stats as available")
import type { ObjectDef, Project } from './types';
import { codeName, knownVars } from './names';
import { BODY_CONTROL_LIST, PLAIN_CONTROLS, type BodyControlSpec } from './ccbsControls';

/**
 * 🩺 A body's stats a text can show (a node with 🩺 Body stats: body/bodyStats.ts), each with its unit.
 * (Joshua, 2026-12-03: "as values a game can read and show with UI pieces")
 */
export const VITALS_VALUES: readonly [string, string][] = [
  ['heart', '❤️ heart rate, beats a minute'], ['breathing', '🫁 breathing, breaths a minute'], ['speed', '🏃 speed, mph'],
  ['speedKmh', '🏃 speed, km/h'], ['health', '⛑️ health, 0-100'], ['water', '💧 water, 0-100'], ['food', '🍽️ food, 0-100'],
  ['stamina', '⚡️ stamina, 0-100'], ['energy', '🔋 energy, 0-100'], ['bathroom', '🚽 bathroom, 0-100'],
  ['fear', '👻 fear, 0-100'], ['adrenaline', '🔥 adrenaline, 0-100'], ['mood', '🙂 mood, 0-100'], ['moodFace', '🙂 mood as a face'],
  ['temperature', '🌡️ temperature, °F'], ['temperatureC', '🌡️ temperature, °C'], ['effort', '💪 effort, % of what it can'],
  ['weeks', '🤰 weeks pregnant (0: not)'],
];
/** A node has 🩺 Body stats (switched on). */
export const hasVitals = (o: ObjectDef) => ((o as { behaviours?: { id: string; off?: boolean }[] }).behaviours ?? []).some((b) => b.id === 'bodyStats' && !b.off);

/** 🧍 Human controls' values a text can show (`self.human.paceName`): its pace and speed. */
export const HUMAN_VALUES: readonly [string, string][] = [
  ['paceName', '🏃 its pace: Walk, Jog, Run, Sprint, Winded'], ['speed', '🏃 speed, mph'], ['speedKmh', '🏃 speed, km/h'],
  ['level', '🏃 its pace as a number, 0-4'], ['ring', '🕹 the MOVE stick’s ring, 0-4'],
];
/** A node has 🧍 Human controls (switched on). */
export const hasHuman = (o: ObjectDef) => ((o as { behaviours?: { id: string; off?: boolean }[] }).behaviours ?? []).some((b) => b.id === 'humanControls' && !b.off);

/** One value a text can show: what goes between the braces, a line on what it is, and whose it is. */
export interface TextValue { insert: string; desc: string; group: string }

/** A Character Builder body (live, or its body as a plain model): it has a belly and a bust to read. */
export function hasBody(o: ObjectDef): boolean {
  const m = o.sprite.shape === 'model' ? o.sprite.model : undefined;
  if (!m) return false;
  return !!m.ccbs || m.belly != null || m.bust != null || /character-builder|ccbs/i.test(`${m.url ?? ''} ${m.name ?? ''}`);
}

/** A body's controls a text can show: a live character's every one, the builder's body as a plain model the ones its file has shapes for. */
export function bodyControlsOf(o: ObjectDef): readonly BodyControlSpec[] {
  const m = o.sprite.model;
  return (m?.ccbs ? BODY_CONTROL_LIST : PLAIN_CONTROLS).filter((k) => k.key !== 'breastSize');
}

/**
 * Every value a text can show, the closest to hand first: (a text on a node) that node's own variables, then
 * the game's (score, lives, health, its variables), then each node's -- a character's belly and bust, its
 * variables, how many there are.
 */
export function textValues(p: Project, owner = 'room'): TextValue[] {
  const out: TextValue[] = [];
  const seen = new Set<string>();
  const add = (insert: string, desc: string, group: string) => { if (!seen.has(insert)) { seen.add(insert); out.push({ insert, desc, group }); } };
  const vars = knownVars(p);
  const starts = (v: { start?: unknown }) => (v.start !== undefined && v.start !== '' ? ` (starts ${String(v.start)})` : '');
  // (a text that rides on a node: its copy is `self` -- its own variables need no name before them)
  const own = owner !== 'room' && !owner.startsWith('tpl:') ? p.objects.find((o) => o.id === owner) : undefined;
  if (own) {
    if (hasBody(own)) {
      add('self.belly', 'this one’s belly, 0–200 %', 'This node');
      add('self.bust', 'this one’s bust size, -100 to 100', 'This node');
      for (const k of bodyControlsOf(own)) add(`self.body.${k.key}`, `this one’s ${k.label.toLowerCase()} (${k.group})`, 'This node');
    }
    if (hasVitals(own)) for (const [k, d] of VITALS_VALUES) add(`self.vitals.${k}`, `this one’s ${d}`, 'This node');
    if (hasHuman(own)) for (const [k, d] of HUMAN_VALUES) add(`self.human.${k}`, `this one’s ${d}`, 'This node');
    for (const v of vars) if (!v.global && v.node === own.name) add(v.name, `this one’s variable${starts(v)}`, 'This node');
  }
  add('score', 'the score', 'Game');
  add('lives', 'lives left', 'Game');
  add('health', 'health left', 'Game');
  for (const v of vars) if (v.global) add(v.name, `the game’s variable${starts(v)}`, 'Game');
  for (const o of p.objects) {
    const c = codeName(o.name);
    if (hasBody(o)) {
      add(`${c}.belly`, `${o.name}’s belly, 0–200 %`, o.name);
      add(`${c}.bust`, `${o.name}’s bust size, -100 to 100`, o.name);
      // (her body controls: a live character's every one, a plain body's the ones its file has shapes for)
      for (const k of bodyControlsOf(o)) add(`${c}.body.${k.key}`, `${o.name}’s ${k.label.toLowerCase()} (${k.group}, ${k.min} to ${k.max}${k.unit === 'cm' ? ' cm' : k.unit})`, o.name);
    }
    if (hasVitals(o)) for (const [k, d] of VITALS_VALUES) add(`${c}.vitals.${k}`, `${o.name}’s ${d}`, o.name);
    if (hasHuman(o)) for (const [k, d] of HUMAN_VALUES) add(`${c}.human.${k}`, `${o.name}’s ${d}`, o.name);
    for (const v of vars) if (!v.global && v.node === o.name) add(`${c}.${v.name}`, `${o.name}’s variable${starts(v)}`, o.name);
    add(`${c}.count`, `how many ${o.name} are in the room`, o.name);
  }
  return out;
}

/**
 * The values that fit what's typed after the {, best first: starting with it, then a part of it starting with it
 * ("b": belly, bust), then holding it, then a near miss whose last word is inside what's typed ({Char1.setbelly}:
 * Char1.belly). Nothing typed: all of them.
 */
export function matchValues(all: TextValue[], typed: string): TextValue[] {
  const t = typed.toLowerCase();
  if (!t) return all.slice();
  const head = t.split('.')[0], last = t.split('.').pop() ?? '';
  const rank = (v: TextValue): number => {
    const s = v.insert.toLowerCase(), parts = s.split('.'), tail = parts[parts.length - 1];
    if (s.startsWith(t)) return 0;
    if (!t.includes('.') && parts.some((x) => x.startsWith(t))) return 1;
    if (s.includes(t)) return 2;
    // (a near miss: the same node, or none said, and its last word inside the last word typed)
    if (tail.length >= 4 && last.includes(tail) && (parts.length === 1 || !t.includes('.') || head === parts[0])) return 3;
    return -1;
  };
  return all.map((v) => [v, rank(v)] as const).filter(([, r]) => r >= 0).sort((a, b) => a[1] - b[1]).map(([v]) => v);
}

/** What to tell about a text's {names}: one it may have meant, or one no part of the game sets yet. */
export function valueHints(text: string, all: TextValue[]): string[] {
  const out: string[] = [];
  const known = new Set(all.map((v) => v.insert));
  for (const m of String(text ?? '').matchAll(/\{([\w$.]+)\}/g)) {
    const n = m[1];
    if (known.has(n)) continue;
    const near = matchValues(all, n)[0];
    // (the same name in other capitals, or close to one)
    const same = all.find((v) => v.insert.toLowerCase() === n.toLowerCase());
    if (same) out.push(`{${n}}: did you mean {${same.insert}}? (capitals count)`);
    else if (near) out.push(`{${n}} isn’t a value: did you mean {${near.insert}}?`);
    // (no dot: a variable nothing sets yet -- code with a dot may be anything, so it's left alone)
    else if (!n.includes('.')) out.push(`{${n}}: no variable by that name yet (it shows blank until something sets it)`);
  }
  return out;
}

/** Where the { being typed starts, and what's typed after it (null: the caret isn't inside one). */
export function braceAt(text: string, caret: number): { start: number; typed: string; end: number } | null {
  const m = /\{([\w$.]*)$/.exec(text.slice(0, caret));
  if (!m) return null;
  // (the rest of the name after the caret, and its closing brace, are replaced too)
  const rest = /^[\w$.]*\}?/.exec(text.slice(caret))![0];
  return { start: caret - m[1].length - 1, typed: m[1], end: caret + rest.length };
}
