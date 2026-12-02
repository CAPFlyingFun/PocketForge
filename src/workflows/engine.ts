// workflows/engine.ts
// ------------------------------------------------------------
// 🧭 THE WORKFLOW ENGINE: runs any workflow (workflows/types.ts) -- its questions one at a time, with their options
// drawn from the game as it is (its own nodes, with their pictures), each answer checked by its kind, and what the
// answers make filled in (mechanics/fill.ts) as changes for the operations layer (ops/). The same engine runs every
// workflow in every way the assistant builds:
//   🎓 Teach me        every question is asked; nothing is done as it's answered (remainingOps / readyParts offer
//                      "do this part for me", a part at a time);
//   🤝 Build with me   every question is asked; each answer hands back the parts it made ready, to be done at once;
//   ⚡ Build for me    only the questions it must ask (`must`, or no default); the rest take their defaults, and it's
//                      all done at the end as ONE list (one undo step).
//
// HOW A WORKFLOW READS (its data's rules, kept here):
//   • A question is ASKED when its `when` holds; one that isn't asked has no answer, and a {step} of it fills as ''
//     (blank) -- so a part can name an optional question's answer and get nothing when it wasn't asked.
//   • A part is READY when its `when` holds and every question it uses is answered (or won't be asked).
//   • A question that isn't asked makes a check that names it left out (checks have no `when` of their own); so does a
//     check about a node that came out blank.
//   • In words (a question, an option's label, a part's title, a check) an answer is said as a person would: a node by
//     its name, a choice by its label, yes / no.
//   • "{{name}}" is braces a block fills itself (Text at the top: "🧺 {food}"): it comes out {name} -- or, a question's,
//     {its answer}.
//   • A node question's answer is a node's name (an id or any case is read as its name), or -- `allowNew` -- a new name;
//     a text question drawn `from` the game's variables is a variable's name.
//
// THE CHANGES, TIDIED as the project is (so a workflow can be run again with other answers and CHANGE what it made,
// never double it -- the changes it's built from are the repeat-safe ones: node.ensure, behaviour.ensure, block.add
// with ensure, event.ensure, copy.ensure, var.set, rules.set, setting.set):
//   • node.ensure's look is a NEW node's look: a node that's there keeps its own;
//   • behaviour.remove and event.off of something the node hasn't got (as the list goes) are left out -- "take X off
//     if it's there", so switching from one way to another takes the other off;
//   • copy.ensure's count is a whole number from 0 to 500;
//   • rules.set: a room with no name is the game's rules; and every rules.set of the run to the same place is put
//     together into ONE (their ways to win and to lose added up, in the order of the parts) -- so a workflow writes a
//     part for each way to win, each way to lose and the stars, and they add up to one set of rules. (🤝: a part done
//     already still counts in the next rules part.)
//
// Pure: no page, no editor state -- the project is read, never changed (changes go back to the caller).
// scripts/test-workflows.mts runs every built-in workflow in every mode, on three games, and plays them.
// ------------------------------------------------------------
import type { ObjectDef, Project, Room, WinLoseRules } from '../types';
import type { EventRef, NodeRef, Op, ParamValue, RoomRef } from '../ops/types';
import { OP_KINDS, SETTING_KEYS, findEvent, findNode } from '../ops/index';
import { BLOCK_MAP, EVENT_MAP } from '../blocks';
import { BEHAVIOUR_MAP, usesOf } from '../behaviours';
import { PARAM_KEY, asText, fillParams, paramsUsed } from '../mechanics/fill';
import type {
  AnswerResult, Asking, Condition, StepFrom, StepKind, StepOption, WorkflowCheck, WorkflowDef, WorkflowMake, WorkflowMode,
  WorkflowRun, WorkflowStep,
} from './types';

// ============================================================
// Small helpers
// ============================================================
const KINDS: StepKind[] = ['node', 'nodes', 'choice', 'number', 'text', 'bool', 'key', 'sound', 'color', 'emoji'];
const FROMS: StepFrom[] = ['nodes', 'playable', 'notPlayable', 'sounds', 'rooms', 'vars', 'globals', 'tables', 'actions'];
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
/** Blank: no answer, '' or an empty list. */
const isBlank = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);
/** Two answers the same: words whatever their case, numbers and words alike ("3" is 3, "true" is true). */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === undefined || a === null || b === undefined || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) return JSON.stringify(a) === JSON.stringify(b);
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}
/** A new node's name: so many letters at the most (ops/core.ts NAME_MAX). */
const NODE_NAME_MAX = 60;
/** The rooms, read (never made: roomsOf would move an older project's scene into a room). */
function roomsIn(p: Project): Room[] {
  return p.rooms && p.rooms.length ? p.rooms : [{ id: 'room-1', name: 'Room 1', scene: p.scene ?? [] }];
}
/** A node's picture as an icon for an option. */
function iconOf(o: ObjectDef): string {
  const s = o.sprite;
  switch (s.shape) {
    case 'emoji': return s.emoji || '⭐';
    case 'circle': return '⚪';
    case 'rect': return '⬛';
    case 'image': return '🖼️';
    case 'sheet': return '🎞️';
    case 'model': return '🧍';
    default: return '⬚';
  }
}
/** The game's sounds (its audio assets). */
const soundsIn = (p: Project) => p.assets.filter((a) => typeof a.mime === 'string' && a.mime.startsWith('audio/'));
/** A variable's name as code reads it (ops/core.ts VAR_NAME). */
const VAR_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** Keys by the names a person types (the runtime's keyCode reads them, whatever their case). */
const KEY_NAMES: Record<string, string> = {
  ' ': 'Space', space: 'Space', spacebar: 'Space', up: 'Up', arrowup: 'Up', down: 'Down', arrowdown: 'Down', left: 'Left',
  arrowleft: 'Left', right: 'Right', arrowright: 'Right', enter: 'Enter', return: 'Enter', shift: 'Shift', control: 'Control',
  ctrl: 'Control', alt: 'Alt', tab: 'Tab', esc: 'Escape', escape: 'Escape', backspace: 'Backspace', delete: 'Delete',
};
const PAD = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'LS', 'RS', 'Up', 'Down', 'Left', 'Right'];
/** A key's name ('Space', 'W', 'Up', 'Pad A'), or null: not a key. */
export function keyName(v: unknown): string | null {
  const t = String(v ?? '');
  if (t === ' ') return 'Space';
  const s = t.trim();
  if (!s) return null;
  if (s.length === 1) return /[\x21-\x7e]/.test(s) ? s.toUpperCase() : null;
  const named = KEY_NAMES[s.toLowerCase()];
  if (named) return named;
  const pad = /^pad\s*(\w+)$/i.exec(s);
  if (pad) { const b = PAD.find((x) => x.toLowerCase() === pad[1].toLowerCase()); if (b) return `Pad ${b}`; }
  return null;
}
/** A few colours by name (anything else: #rgb / #rrggbb / #rrggbbaa). */
const COLOUR_NAMES: Record<string, string> = {
  red: '#e24b4a', orange: '#f28c28', yellow: '#f5d142', green: '#3ecf5a', blue: '#4da3ff', purple: '#9b59d0', pink: '#ff7eb6',
  brown: '#8b5a2b', black: '#000000', white: '#ffffff', grey: '#888888', gray: '#888888',
};
const isEmoji = (s: string) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(s);

// ============================================================
// Where a run is: which questions are answered, open, not asked, or not known yet
// ============================================================
/** 'answered' (asked and answered), 'open' (to be asked), 'skipped' (not asked: its `when` doesn't hold), 'unknown'
 *  (its `when` names a question not answered yet). */
type StepState = 'answered' | 'open' | 'skipped' | 'unknown';
interface RunState {
  state: Map<string, StepState>;
  /** The answers of the questions asked and answered. */
  live: Record<string, unknown>;
}

/** Does a condition hold, for an answer (undefined: the question wasn't asked)? */
function test(c: Condition, v: unknown): boolean {
  let tested = false, ok = true;
  if (c.is !== undefined) { tested = true; ok = ok && same(v, c.is); }
  if (c.isNot !== undefined) { tested = true; ok = ok && !same(v, c.isNot); }
  if (c.in !== undefined) { tested = true; ok = ok && Array.isArray(c.in) && c.in.some((x) => same(v, x)); }
  if (c.given !== undefined) { tested = true; ok = ok && !isBlank(v) === c.given; }
  // (a condition that tests nothing: the question was answered with something)
  return tested ? ok : !isBlank(v);
}
/** A condition as things stand: true, false, or 'unknown' (the question it names isn't answered yet). */
function holds(c: Condition | undefined, st: RunState): boolean | 'unknown' {
  if (!c) return true;
  const s = st.state.get(c.step);
  if (s === 'open' || s === 'unknown') return 'unknown';
  return test(c, s === 'answered' ? st.live[c.step] : undefined);
}
function stateOf(def: WorkflowDef, answers: Record<string, unknown>): RunState {
  const st: RunState = { state: new Map(), live: {} };
  for (const step of def.steps) {
    const h = holds(step.when, st);
    let s: StepState;
    if (h === 'unknown') s = 'unknown';
    else if (!h) s = 'skipped';
    else if (has(answers, step.id) && answers[step.id] !== undefined) { s = 'answered'; st.live[step.id] = answers[step.id]; }
    else s = 'open';
    st.state.set(step.id, s);
  }
  return st;
}
/** The values {step}s fill with: each answer as it is; a question not asked, '' (blank). */
function rawValues(def: WorkflowDef, st: RunState): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const step of def.steps) {
    const s = st.state.get(step.id);
    if (s === 'answered') out[step.id] = st.live[step.id];
    else if (s === 'skipped') out[step.id] = '';
  }
  return out;
}
/** A step's answer in words: a node by its name, a choice by its label (its {step}s said too), yes / no. */
function wordOf(step: WorkflowStep, v: unknown, p: Project, words: Record<string, string>): string {
  if (Array.isArray(v)) return v.map((x) => wordOf(step, x, p, words)).join(', ');
  if (step.kind === 'bool') return v === true ? 'yes' : v === false ? 'no' : asText(v);
  const opt = (step.options ?? []).find((o) => same(o.value, v) && (step.kind !== 'node' || o.value === v));
  if (opt) return say(opt.label, words);
  if (step.kind === 'choice' && step.from) {
    const drawn = drawnOptions(step.from, p).find((o) => same(o.value, v));
    if (drawn) return drawn.label;
  }
  return asText(v);
}
/** The values {step}s fill with in WORDS (a question, a label, a title, a check). */
function wordValues(def: WorkflowDef, st: RunState, p: Project): Record<string, string> {
  const out: Record<string, string> = {};
  for (const step of def.steps) {
    const s = st.state.get(step.id);
    if (s === 'answered') out[step.id] = wordOf(step, st.live[step.id], p, out);
    else if (s === 'skipped') out[step.id] = '';
  }
  return out;
}
/**
 * "{{name}}": braces a block fills itself, in a text like Text at the top's ("🧺 {food}"): it comes out as {name} --
 * or, for a question, {its answer} ("{{count}}" → "{food}"; the inner {count} is filled as any {step} is).
 */
const LITERAL = /\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}/g;
function unbrace<T>(x: T): T {
  if (typeof x === 'string') return x.replace(LITERAL, '{$1}') as unknown as T;
  if (Array.isArray(x)) return x.map((v) => unbrace(v)) as unknown as T;
  if (x && typeof x === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) out[k] = unbrace(v);
    return out as T;
  }
  return x;
}
/** The {step}s a thing uses -- a "{{name}}" that isn't a question's is a block's own, not a {step}. */
function stepsUsed(x: unknown, steps: string[]): string[] {
  const strip = (v: unknown): unknown => {
    if (typeof v === 'string') return v.replace(LITERAL, (_m, k: string) => (steps.includes(k) ? `{${k}}` : ''));
    if (Array.isArray(v)) return v.map(strip);
    if (v && typeof v === 'object') return Object.values(v).map(strip);
    return v;
  };
  return paramsUsed(strip(x));
}
/** More than one, in words: an Enemy → Enemies, a Box → Boxes, a Coin → Coins. */
const plural = (w: string) => (/[^aeiou]y$/i.test(w) ? `${w.slice(0, -1)}ies` : /(s|x|z|ch|sh)$/i.test(w) ? `${w}es` : `${w}s`);
/** Words with {step}s filled (an answer not known yet is left as it is); "{step}s" says more than one of it, and "a
 *  {step}" is "an" before a vowel (an Enemy). */
function say(text: string, words: Record<string, string>): string {
  const known = (k: string) => has(words, k) && !!words[k];
  return unbrace(fillParams(String(text ?? '')
    .replace(/\b([Aa]) \{([A-Za-z_][A-Za-z0-9_]*)\}/g, (m, a: string, k: string) => (known(k) && /^[aeiou]/i.test(words[k]) ? `${a}n {${k}}` : m))
    .replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}s\b/g, (m, k: string) => (known(k) ? plural(words[k]) : m)), words));
}

/**
 * In a workflow's changes, a number filled from an answer: `filledNumber('{count}')` -- a change's type wants a
 * number there, and the exact "{step}" becomes the answer itself (a number) as it's filled.
 */
export const filledNumber = (step: string) => step as unknown as number;

/** Is a step one ⚡ Build for me asks (`must`, or with no default to take)? */
const forAsks = (s: WorkflowStep) => !!s.must || s.default === undefined;

// ============================================================
// Options: the workflow's own, then the game's
// ============================================================
/** The options the game itself gives for a question (its nodes with their pictures, its sounds, rooms...). */
export function drawnOptions(from: StepFrom, p: Project): StepOption[] {
  switch (from) {
    case 'nodes': case 'playable': case 'notPlayable':
      return p.objects
        .filter((o) => from === 'nodes' || (from === 'playable' ? !!o.playable : !o.playable))
        .map((o) => ({ value: o.name, label: o.name, icon: iconOf(o), node: o.id }));
    case 'sounds': return soundsIn(p).map((a) => ({ value: a.name, label: a.name, icon: '🔊' }));
    case 'rooms': return roomsIn(p).map((r) => ({ value: r.name, label: r.name, icon: '🚪' }));
    case 'vars': {
      const seen = new Set<string>();
      const out: StepOption[] = [];
      for (const o of p.objects) for (const v of o.vars ?? []) if (!seen.has(v.name)) { seen.add(v.name); out.push({ value: v.name, label: v.name, icon: '📦' }); }
      return out;
    }
    case 'globals': {
      const out: StepOption[] = (p.globals ?? []).map((v) => ({ value: v.name, label: v.name, icon: '🌐' }));
      for (const c of p.currencies ?? []) if (!out.some((o) => o.value === c.name)) out.push({ value: c.name, label: c.name, icon: c.icon || '💰' });
      return out;
    }
    case 'tables': return (p.tables ?? []).map((t) => ({ value: t.name, label: t.name, icon: '🎲' }));
    case 'actions': return (p.settings.actions ?? []).map((a) => ({ value: a.name, label: a.name, icon: '🎮' }));
    default: return [];
  }
}
/** Where a question's game options come from: its `from`, or -- a node question, a sound -- the game's nodes, sounds. */
function fromOf(step: WorkflowStep): StepFrom | undefined {
  if (step.from) return step.from;
  if (step.kind === 'node' || step.kind === 'nodes') return 'nodes';
  if (step.kind === 'sound') return 'sounds';
  return undefined;
}
/** The emoji a new node made for a question gets (the first node.ensure of exactly "{step}" with a look's emoji). */
function newEmoji(def: WorkflowDef, stepId: string): string | undefined {
  for (const part of def.makes) {
    if (part.kind !== 'ops') continue;
    for (const op of part.ops) if (op.op === 'node.ensure' && op.name === `{${stepId}}` && op.look?.emoji) return op.look.emoji;
  }
  return undefined;
}
/** Buttons for a yes / no question, and for a key, when the workflow gives none of its own. */
const YES_NO: StepOption[] = [{ value: 'true', label: 'Yes', icon: '✅' }, { value: 'false', label: 'No', icon: '🚫' }];
const KEYS_OFFERED: StepOption[] = ['Space', 'Enter', 'Z', 'X', 'Shift'].map((k) => ({ value: k, label: k, icon: '⌨️' }));
function optionsFor(step: WorkflowStep, def: WorkflowDef, p: Project, words: Record<string, string>, raw: Record<string, unknown>): StepOption[] {
  const own = step.options?.length ? step.options : step.kind === 'bool' ? YES_NO : step.kind === 'key' ? KEYS_OFFERED : [];
  const out: StepOption[] = own.map((o) => ({ value: o.value, label: say(o.label, words), ...(o.icon ? { icon: o.icon } : {}) }));
  const from = fromOf(step);
  if (from) for (const o of drawnOptions(from, p)) if (!out.some((x) => x.value === o.value)) out.push(o);
  // ＋ a new node: the name it takes when the maker doesn't say (its default), when there's none of that name yet
  if (step.allowNew && (step.kind === 'node' || step.kind === 'nodes') && step.default !== undefined) {
    const d = fillParams(step.default, raw);
    for (const name of (Array.isArray(d) ? d : [d]).map((x) => String(x ?? '').trim()).filter(Boolean)) {
      if (findNode(p, { name }) || out.some((x) => same(x.value, name))) continue;
      out.push({ value: name, label: `＋ ${name} (new)`, icon: newEmoji(def, step.id) ?? '＋' });
    }
  }
  return out;
}

// ============================================================
// An answer, checked by its kind
// ============================================================
type Checked = { ok: true; value: unknown } | { ok: false; problem: string };
const bad = (problem: string): Checked => ({ ok: false, problem });
/** A list of options in words, for a problem ("walks, jumps or drives"). */
function oneOf(opts: StepOption[]): string {
  const ls = opts.map((o) => o.label);
  if (!ls.length) return '';
  return ls.length === 1 ? ls[0] : `${ls.slice(0, -1).join(', ')} or ${ls[ls.length - 1]}`;
}
/** A node question's answer: an option of its own, a node of the game (by name or id), or -- `allowNew` -- a new name. */
function checkNodeName(step: WorkflowStep, v: unknown, p: Project): Checked {
  const fixed = (step.options ?? []).find((o) => o.value === v) ?? (typeof v === 'string' ? (step.options ?? []).find((o) => same(o.value, v)) : undefined);
  if (fixed) return { ok: true, value: fixed.value };
  if (typeof v !== 'string' && typeof v !== 'number') return bad('Pick a node (or type its name).');
  const s = String(v).trim();
  if (!s) return bad('Pick a node (or type its name).');
  const node = p.objects.find((o) => o.id === s) ?? findNode(p, { name: s });
  if (node) return { ok: true, value: node.name };
  if (!step.allowNew) return bad(`There’s no node called “${s}” in the game.`);
  if (s.length > NODE_NAME_MAX) return bad(`A node’s name is ${NODE_NAME_MAX} letters at the most.`);
  if (/[,{}]/.test(s)) return bad('A node’s name can’t have a comma or { } in it.');
  return { ok: true, value: s };
}
function checkAnswer(step: WorkflowStep, value: unknown, def: WorkflowDef, run: WorkflowRun, p: Project): Checked {
  const st = stateOf(def, run.answers);
  const words = wordValues(def, st, p), raw = rawValues(def, st);
  const opts = optionsFor(step, def, p, words, raw);
  const must = !!step.must;
  switch (step.kind) {
    case 'node': return checkNodeName(step, value, p);
    case 'nodes': {
      const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [value];
      const out: string[] = [];
      for (const x of list) {
        if (typeof x === 'string' && !x.trim()) continue;
        const r = checkNodeName({ ...step, options: [] }, x, p);
        if (!r.ok) return r;
        if (!out.some((n) => same(n, r.value))) out.push(String(r.value));
      }
      if (!out.length && must) return bad('Pick at least one node.');
      return { ok: true, value: out };
    }
    case 'choice': case 'sound': {
      if (step.kind === 'sound' && isBlank(value) && !must && !opts.some((o) => o.value === '')) return { ok: true, value: '' };
      const exact = opts.find((o) => o.value === value);
      const loose = exact ?? opts.find((o) => same(o.value, value)) ?? opts.find((o) => same(o.label, value));
      if (loose) return { ok: true, value: loose.value };
      if (step.kind === 'sound') {
        const n = String(value ?? '').trim();
        return bad(soundsIn(p).length || opts.length
          ? `There’s no sound “${n}”: pick ${oneOf(opts)} (Game tab › 🔊 Sounds has the game’s).`
          : 'The game has no sounds yet: Game tab › 🔊 Sounds › ✨ make one (or go back and pick another way).');
      }
      return bad(opts.length ? `Pick ${oneOf(opts)}.` : 'There’s nothing to pick from in this game yet.');
    }
    case 'number': {
      if (isBlank(value) && !must && step.default === undefined) return { ok: true, value: '' };
      const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value.trim()) : NaN;
      if (!Number.isFinite(n)) return bad('That isn’t a number.');
      const lo = step.min ?? -Infinity, hi = step.max ?? Infinity;
      if (n < lo || n > hi) return bad(Number.isFinite(lo) && Number.isFinite(hi) ? `A number from ${lo} to ${hi}.` : Number.isFinite(lo) ? `A number of at least ${lo}.` : `A number of at most ${hi}.`);
      return { ok: true, value: n };
    }
    case 'text': {
      if (typeof value !== 'string' && typeof value !== 'number') return bad('Some words, please.');
      const s = String(value).trim();
      if (!s && must) return bad('This one needs an answer.');
      if (s.length > 200) return bad('200 letters at the most.');
      // (drawn from the game's variables: a variable's name -- one of them, or a new one)
      if ((step.from === 'vars' || step.from === 'globals') && s && !VAR_NAME.test(s)) return bad(`“${s}” can’t be a variable’s name (letters, digits and _; not a digit first).`);
      return { ok: true, value: s };
    }
    case 'bool': {
      if (typeof value === 'boolean') return { ok: true, value };
      const s = String(value ?? '').trim().toLowerCase();
      if (['yes', 'y', 'true', 'on', '1', 'ok', 'sure'].includes(s)) return { ok: true, value: true };
      if (['no', 'n', 'false', 'off', '0', 'nope'].includes(s)) return { ok: true, value: false };
      const yes = opts.find((o) => same(o.label, value) || same(o.value, value));
      if (yes) return { ok: true, value: same(yes.value, 'true') };
      return bad('Yes or no?');
    }
    case 'key': {
      const fixed = opts.find((o) => same(o.value, value) || same(o.label, value));
      const k = keyName(fixed ? fixed.value : value);
      return k ? { ok: true, value: k } : bad('A key: a letter or a digit, Space, Up, Down, Left, Right, Enter, Shift…');
    }
    case 'color': {
      const s = String(value ?? '').trim().toLowerCase();
      if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(s)) return { ok: true, value: s };
      if (COLOUR_NAMES[s]) return { ok: true, value: COLOUR_NAMES[s] };
      return bad('A colour: #1a2b3c, or red, blue, green…');
    }
    case 'emoji': {
      const s = String(value ?? '').trim();
      if (!s || s.length > 16 || !isEmoji(s)) return bad('An emoji, please (🙂).');
      return { ok: true, value: s };
    }
    default: return bad(`A question of kind “${String(step.kind)}” can’t be answered here.`);
  }
}

// ============================================================
// Moving on: the next question (⚡ taking defaults on the way)
// ============================================================
function stepById(def: WorkflowDef, id: string | null): WorkflowStep | undefined {
  return id ? def.steps.find((s) => s.id === id) : undefined;
}
/** The run at its next question: the first that's open. ⚡ Build for me takes a default that fits as it goes. */
function advance(run: WorkflowRun, def: WorkflowDef, p: Project): void {
  for (let guard = 0; guard <= def.steps.length; guard++) {
    const st = stateOf(def, run.answers);
    const next = def.steps.find((s) => st.state.get(s.id) === 'open');
    if (!next) { run.at = null; return; }
    if (run.mode === 'for' && !forAsks(next)) {
      const d = checkAnswer(next, fillParams(next.default, rawValues(def, st)), def, run, p);
      if (d.ok) { run.answers[next.id] = d.value; continue; }
    }
    run.at = next.id;
    return;
  }
  run.at = null;
}
/** The run on its question as things stand -- one kept from an older version of its workflow, or whose answers were
 *  changed, moved on to the question that's open now. */
function settle(run: WorkflowRun, def: WorkflowDef, p: Project): void {
  const st = stateOf(def, run.answers);
  if (run.at !== null ? st.state.get(run.at) === 'open' : !def.steps.some((s) => st.state.get(s.id) === 'open')) return;
  advance(run, def, p);
}

// ============================================================
// What the answers make
// ============================================================
/** The {step}s a part uses for its changes (not its title or teach line). */
function partUses(part: WorkflowMake): string[] {
  if (part.kind === 'ops') return paramsUsed(part.ops);
  return paramsUsed([part.node, part.params, part.mechanic]);
}
/** Is a part ready: its `when` holds and every question it uses is answered (or won't be asked)? */
function isReady(def: WorkflowDef, part: WorkflowMake, st: RunState): boolean {
  if (holds(part.when, st) !== true) return false;
  for (const k of partUses(part)) {
    const s = st.state.get(k);
    if (s === 'open' || s === 'unknown') return false;
  }
  return true;
}
/** A part's changes, filled with the answers (a mechanic part: putting it on its node). */
function partOps(part: WorkflowMake, raw: Record<string, unknown>): Op[] {
  if (part.kind === 'ops') return unbrace(fillParams(part.ops, raw));
  const node = String(fillParams(part.node, raw) ?? '').trim();
  const params = unbrace(fillParams(part.params ?? {}, raw));
  const vals: Record<string, ParamValue> = {};
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') vals[k] = v;
    else if (v !== undefined && v !== null) vals[k] = asText(v);
  }
  return [{ op: 'mechanic.use', node: { name: node }, mechanic: part.mechanic, params: vals, ...(part.linked !== undefined ? { linked: part.linked } : {}) }];
}

// ---- the tidy pass (see the top) ----
const key = (s: string) => s.trim().toLowerCase();
/** What's there as a list of changes goes: nodes, their behaviours and their events (from the project, then as made). */
class Tracker {
  private nodes = new Map<string, { behaviours: Set<string>; events: Set<string>; obj: ObjectDef | null } | null>();
  constructor(private p: Project) {}
  private nameOf(ref: NodeRef | undefined): string {
    if (!ref) return '';
    if (ref.id) { const o = this.p.objects.find((x) => x.id === ref.id); if (o) return o.name; }
    return ref.name ?? '';
  }
  private entry(ref: NodeRef | undefined) {
    const k = key(this.nameOf(ref));
    if (!this.nodes.has(k)) {
      const o = findNode(this.p, { name: this.nameOf(ref) });
      this.nodes.set(k, o ? { behaviours: new Set(usesOf(o).map((u) => u.id)), events: new Set(), obj: o } : null);
    }
    return this.nodes.get(k)!;
  }
  hasNode(ref: NodeRef) { return !!this.entry(ref); }
  addNode(name: string) { if (!this.entry({ name })) this.nodes.set(key(name), { behaviours: new Set(), events: new Set(), obj: null }); }
  dropNode(ref: NodeRef) { this.nodes.set(key(this.nameOf(ref)), null); }
  renameNode(ref: NodeRef, to: string) { const e = this.entry(ref); this.nodes.set(key(this.nameOf(ref)), null); this.nodes.set(key(to), e); }
  hasBehaviour(ref: NodeRef, id: string) { return !!this.entry(ref)?.behaviours.has(id); }
  addBehaviour(ref: NodeRef, id: string) { this.entry(ref)?.behaviours.add(id); }
  dropBehaviour(ref: NodeRef, id: string) { this.entry(ref)?.behaviours.delete(id); }
  private evKey = (ev: EventRef) => `${ev.type}|${ev.param ?? ''}`;
  hasEvent(ref: NodeRef, ev: EventRef) {
    const e = this.entry(ref);
    if (!e) return false;
    if (e.events.has(this.evKey(ev))) return true;
    return !!e.obj && !!findEvent(e.obj, ev);
  }
  addEvent(ref: NodeRef, ev: EventRef) { this.entry(ref)?.events.add(this.evKey(ev)); }
}
/** Rules to one place: the game's (''), or a room's (its name or id). */
const rulesPlace = (room: RoomRef | undefined) => (room ? `room:${key(room.id ?? '')}:${key(room.name ?? '')}` : 'game');
/** Rules put together: their ways to win and to lose added up; their other settings, the later over the earlier. */
function mergeRules(list: (WinLoseRules | null)[]): WinLoseRules {
  const out: WinLoseRules = { win: [], lose: [] };
  for (const r of list) {
    if (!r) continue;
    const { win, lose, ...rest } = r;
    out.win.push(...(Array.isArray(win) ? win : []));
    out.lose.push(...(Array.isArray(lose) ? lose : []));
    Object.assign(out, rest);
  }
  return out;
}
/** The changes, tidied as the project is (see the top). */
export function tidyOps(ops: Op[], p: Project): Op[] {
  const t = new Tracker(p);
  const out: Op[] = [];
  for (const raw of ops) {
    const op = structuredClone(raw) as Op;
    switch (op.op) {
      case 'node.ensure':
        if (t.hasNode({ name: op.name })) delete op.look;
        t.addNode(op.name);
        break;
      case 'node.create': t.addNode(op.name); break;
      case 'node.copy': t.addNode(op.name); break;
      case 'node.rename': t.renameNode(op.node, op.to); break;
      case 'node.delete': t.dropNode(op.node); break;
      case 'behaviour.ensure': t.addBehaviour(op.node, op.id); break;
      case 'behaviour.remove':
        if (!t.hasBehaviour(op.node, op.id)) continue;
        t.dropBehaviour(op.node, op.id);
        break;
      case 'event.ensure': case 'event.add': case 'block.add': t.addEvent(op.node, op.event); break;
      case 'event.off': if (!t.hasEvent(op.node, op.event)) continue; break;
      case 'copy.ensure': {
        const n = Math.round(Number(op.count));
        op.count = Number.isFinite(n) ? Math.max(0, Math.min(500, n)) : 0;
        // (a workflow's spots are for an 800 × 400 room: stretched to the room they go in)
        if (op.at?.length) op.fit = true;
        break;
      }
      case 'rules.set':
        if (op.room && !String(op.room.name ?? '').trim() && !String(op.room.id ?? '').trim()) delete op.room;
        break;
      default: break;
    }
    out.push(op);
  }
  // 🏁 every rules.set to the same place: ONE, where the first was
  const places = new Map<string, number>();
  const merged: Op[] = [];
  const parts = new Map<number, (WinLoseRules | null)[]>();
  for (const op of out) {
    if (op.op !== 'rules.set') { merged.push(op); continue; }
    const place = rulesPlace(op.room);
    const at = places.get(place);
    if (at === undefined) { places.set(place, merged.length); parts.set(merged.length, [op.rules]); merged.push(op); }
    else parts.get(at)!.push(op.rules);
  }
  for (const [at, list] of parts) {
    if (list.length < 2) continue;
    const first = merged[at] as Extract<Op, { op: 'rules.set' }>;
    merged[at] = { ...first, rules: mergeRules(list) };
  }
  return merged;
}

/** The parts' changes, in the order of `makes`, tidied -- with, when one of them sets rules, the rules of the parts done
 *  already (🤝: so the rules put together are the whole of them). */
function buildOps(def: WorkflowDef, parts: number[], run: WorkflowRun, st: RunState, p: Project): Op[] {
  const raw = rawValues(def, st);
  const ops: Op[] = [];
  const want = new Set(parts);
  const rulesNow = parts.some((i) => partOps(def.makes[i], raw).some((o) => o.op === 'rules.set'));
  def.makes.forEach((part, i) => {
    if (want.has(i)) { ops.push(...partOps(part, raw)); return; }
    // (🤝 a rules part done already: its rules are put together with the new ones, so none is lost)
    if (rulesNow && run.done.includes(i) && isReady(def, part, st)) ops.push(...partOps(part, raw).filter((o) => o.op === 'rules.set'));
  });
  return tidyOps(ops, p);
}
/** The parts not done yet that are ready now. */
function readyIndexes(def: WorkflowDef, run: WorkflowRun, st: RunState): number[] {
  const out: number[] = [];
  def.makes.forEach((part, i) => { if (!run.done.includes(i) && isReady(def, part, st)) out.push(i); });
  return out;
}
/** What an answer gives back: 🤝 the parts it made ready (and their changes); 🎓 / ⚡ nothing yet. */
function readyResult(run: WorkflowRun, def: WorkflowDef, p: Project): AnswerResult {
  if (run.mode !== 'with') return { ok: true, ops: [], parts: [] };
  const st = stateOf(def, run.answers);
  const parts = readyIndexes(def, run, st);
  return { ok: true, ops: parts.length ? buildOps(def, parts, run, st, p) : [], parts };
}

// ============================================================
// The run's entry points (workflows/types.ts WorkflowApi)
// ============================================================
/** Start a workflow. `answers` given are taken as answered (each checked: one that doesn't fit is asked instead). */
export function startRun(def: WorkflowDef, mode: WorkflowMode, p: Project, answers?: Record<string, unknown>): WorkflowRun {
  const run: WorkflowRun = { workflow: def.id, version: def.version, mode, answers: {}, at: null, done: [], startedAt: Date.now() };
  if (answers) {
    for (const step of def.steps) {
      if (!has(answers, step.id) || answers[step.id] === undefined) continue;
      const r = checkAnswer(step, answers[step.id], def, run, p);
      if (r.ok) run.answers[step.id] = r.value;
    }
  }
  advance(run, def, p);
  return run;
}

/** The question to ask now, with its words filled, its options and its default (null: nothing left to ask). */
export function asking(run: WorkflowRun, def: WorkflowDef, p: Project): Asking | null {
  // (read only: a stale run is settled on a copy -- answer() settles the run itself the same way)
  const probe: WorkflowRun = { ...run, answers: { ...run.answers } };
  settle(probe, def, p);
  const step = stepById(def, probe.at);
  if (!step) return null;
  const st = stateOf(def, probe.answers);
  const words = wordValues(def, st, p), raw = rawValues(def, st);
  const seq = def.steps.filter((s) => {
    const k = st.state.get(s.id);
    return k !== 'skipped' && (run.mode !== 'for' || forAsks(s));
  });
  const at = seq.indexOf(step);
  const out: Asking = {
    step,
    ask: say(step.ask, words),
    options: optionsFor(step, def, p, words, raw),
    index: (at < 0 ? 0 : at) + 1,
    of: Math.max(seq.length, at + 1),
  };
  if (step.default !== undefined) out.default = fillParams(step.default, raw);
  if (step.teach) out.teach = { ...(step.teach.feature ? { feature: step.teach.feature } : {}), how: say(step.teach.how, words) };
  return out;
}

/** Answer the question being asked: checked by its kind; 🤝 the changes it made ready come back. */
export function answer(run: WorkflowRun, def: WorkflowDef, p: Project, value: unknown): AnswerResult {
  settle(run, def, p);
  const step = stepById(def, run.at);
  if (!step) return { ok: false, problem: 'Every question is answered already.' };
  const r = checkAnswer(step, value, def, run, p);
  if (!r.ok) return r;
  run.answers[step.id] = r.value;
  advance(run, def, p);
  return readyResult(run, def, p);
}

/** Take the question's default and go on (one with no default: left blank, unless it's a `must`). */
export function skip(run: WorkflowRun, def: WorkflowDef, p: Project): AnswerResult {
  settle(run, def, p);
  const step = stepById(def, run.at);
  if (!step) return { ok: false, problem: 'Every question is answered already.' };
  if (step.default === undefined) {
    if (step.must) return { ok: false, problem: 'This one needs an answer.' };
    run.answers[step.id] = step.kind === 'nodes' ? [] : '';
    advance(run, def, p);
    return readyResult(run, def, p);
  }
  const d = fillParams(step.default, rawValues(def, stateOf(def, run.answers)));
  const r = checkAnswer(step, d, def, run, p);
  if (!r.ok) return { ok: false, problem: `Its usual answer (${asText(d)}) doesn’t fit this game: ${r.problem}` };
  run.answers[step.id] = r.value;
  advance(run, def, p);
  return readyResult(run, def, p);
}

/** Back to the question before: its answer forgotten (parts done stay done -- undo takes them back). */
export function back(run: WorkflowRun, def: WorkflowDef, p: Project): void {
  settle(run, def, p);
  const st = stateOf(def, run.answers);
  const atIndex = run.at ? def.steps.findIndex((s) => s.id === run.at) : def.steps.length;
  const asked = (s: WorkflowStep) => run.mode !== 'for' || forAsks(s);
  let target = -1;
  for (let i = (atIndex < 0 ? def.steps.length : atIndex) - 1; i >= 0; i--) {
    const s = def.steps[i];
    if (st.state.get(s.id) === 'answered' && asked(s)) { target = i; break; }
  }
  if (target < 0) return;
  delete run.answers[def.steps[target].id];
  // (⚡ the defaults taken after it are taken again: a default may say an earlier answer)
  if (run.mode === 'for') {
    const raw = rawValues(def, st);
    for (let i = target + 1; i < def.steps.length; i++) {
      const s = def.steps[i];
      if (!asked(s) && has(run.answers, s.id) && same(run.answers[s.id], fillParams(s.default, raw))) delete run.answers[s.id];
    }
  }
  advance(run, def, p);
}

/** Mark parts done, once their changes are applied. */
export function markDone(run: WorkflowRun, parts: number[]): void {
  for (const i of parts) if (Number.isInteger(i) && i >= 0 && !run.done.includes(i)) run.done.push(i);
  run.done.sort((a, b) => a - b);
}

/** Everything not done yet that's ready, filled, as ONE list (⚡ Build for me: one undo step). */
export function remainingOps(run: WorkflowRun, def: WorkflowDef, p: Project): { ops: Op[]; parts: number[] } {
  const st = stateOf(def, run.answers);
  const parts = readyIndexes(def, run, st);
  return { ops: parts.length ? buildOps(def, parts, run, st, p) : [], parts };
}

/** 🎓 Each part not done yet that's ready, on its own: its title and teach line in words, and its changes ("do this
 *  part for me"). */
export function readyParts(run: WorkflowRun, def: WorkflowDef, p: Project): { part: number; title: string; teach?: { feature?: string; how: string }; ops: Op[] }[] {
  const st = stateOf(def, run.answers);
  const words = wordValues(def, st, p);
  return readyIndexes(def, run, st).map((i) => {
    const part = def.makes[i];
    return {
      part: i,
      title: say(part.title ?? '', words),
      ...(part.teach ? { teach: { ...(part.teach.feature ? { feature: part.teach.feature } : {}), how: say(part.teach.how, words) } } : {}),
      ops: buildOps(def, [i], run, st, p),
    };
  });
}

/** After: each check said in words, and whether it holds now (a check naming a question not asked is left out). */
export function checkRun(run: WorkflowRun, def: WorkflowDef, p: Project): { text: string; ok: boolean }[] {
  const st = stateOf(def, run.answers);
  const raw = rawValues(def, st), words = wordValues(def, st, p);
  const out: { text: string; ok: boolean }[] = [];
  for (const check of def.checks ?? []) {
    if (paramsUsed(check).some((k) => st.state.has(k) && st.state.get(k) !== 'answered')) continue;
    const c = fillParams(check, raw);
    const node = 'node' in c && c.node !== undefined ? String(c.node).trim() : undefined;
    if (node !== undefined && !node && c.kind !== 'var') continue;
    out.push({ text: say(check.text, words), ok: checkHolds(c, p) });
  }
  return out;
}
function checkHolds(c: WorkflowCheck, p: Project): boolean {
  const nodeOf = (name: string | undefined) => (name ? findNode(p, { name: String(name) }) : null);
  switch (c.kind) {
    case 'node': return !!nodeOf(c.node);
    case 'event': { const o = nodeOf(c.node); const e = o && findEvent(o, c.event); return !!e && !e.ev.off; }
    case 'behaviour': { const o = nodeOf(c.node); return !!o && usesOf(o).some((u) => u.id === c.id && !u.off); }
    case 'var': {
      if (c.node) return !!nodeOf(c.node)?.vars?.some((v) => v.name === c.name);
      return !!p.globals?.some((v) => v.name === c.name) || !!p.currencies?.some((x) => x.name === c.name);
    }
    case 'placed': { const o = nodeOf(c.node); return !!o && roomsIn(p).some((r) => r.scene.some((i) => i.objectId === o.id)); }
    // (rules set -- the game's or a room's own -- even "it isn't won or lost": that's rules too)
    case 'rules': return !!p.rules || roomsIn(p).some((r) => !!r.rules);
    default: return false;
  }
}

// ============================================================
// 🩺 What's wrong with a workflow
// ============================================================
/** A value of the right kind for a question's default (a default with {step}s is filled later: not checked). */
function badDefault(step: WorkflowStep): string | null {
  const d = step.default;
  if (d === undefined) return null;
  if (typeof d === 'string' && /\{[A-Za-z_][A-Za-z0-9_]*\}/.test(d)) return null;
  const values = (step.options ?? []).map((o) => o.value);
  switch (step.kind) {
    case 'number':
      if (typeof d !== 'number' || !Number.isFinite(d)) return 'its default isn’t a number';
      if ((step.min !== undefined && d < step.min) || (step.max !== undefined && d > step.max)) return 'its default is outside its range';
      return null;
    case 'bool': return typeof d === 'boolean' ? null : 'its default isn’t true / false';
    case 'choice':
      if (typeof d !== 'string') return 'its default isn’t one of its options';
      return step.from || values.includes(d) ? null : `its default “${d}” isn’t one of its options`;
    case 'node':
      if (typeof d !== 'string') return 'its default isn’t a node’s name';
      if (values.includes(d)) return null;
      return d.trim() && !/[,{}]/.test(d) ? null : 'its default isn’t a node’s name (or one of its options)';
    case 'nodes': return Array.isArray(d) && d.every((x) => typeof x === 'string') ? null : 'its default isn’t a list of node names';
    case 'text': return typeof d === 'string' && ((step.from !== 'vars' && step.from !== 'globals') || VAR_NAME.test(d)) ? null : 'its default isn’t words (a variable’s name, drawn from the game’s variables)';
    case 'key': return keyName(d) ? null : 'its default isn’t a key';
    case 'sound': return typeof d === 'string' && (values.includes(d) || !step.options) ? null : 'its default isn’t one of its options';
    case 'color': return typeof d === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(d) ? null : 'its default isn’t a colour (#rrggbb)';
    case 'emoji': return typeof d === 'string' && isEmoji(d) ? null : 'its default isn’t an emoji';
    default: return null;
  }
}
/** What's wrong with a part's changes, read without a game: changes, blocks, events, behaviours and settings known. */
function badOps(ops: Op[]): string[] {
  const out: string[] = [];
  const evOk = (ev: EventRef | undefined, where: string) => { if (!ev || !EVENT_MAP[ev.type]) out.push(`${where}: there’s no event “${ev?.type}”`); };
  ops.forEach((op, i) => {
    const where = `change ${i + 1} (${String(op?.op)})`;
    if (!op || !OP_KINDS.includes(op.op)) { out.push(`${where}: there’s no such change`); return; }
    switch (op.op) {
      case 'block.add': {
        const b = BLOCK_MAP[op.block];
        if (!b) { out.push(`${where}: there’s no block “${op.block}”`); break; }
        for (const k of Object.keys(op.args ?? {})) if (!b.params.some((q) => q.key === k)) out.push(`${where}: the block ${op.block} has no box “${k}”`);
        if (op.ensure?.match) for (const k of op.ensure.match) if (!b.params.some((q) => q.key === k)) out.push(`${where}: matched by a box it hasn’t (“${k}”)`);
        evOk(op.event, where);
        break;
      }
      case 'event.ensure': case 'event.add': case 'event.delete': case 'event.off': case 'block.set': case 'block.delete': evOk(op.event, where); break;
      case 'behaviour.ensure': {
        const b = BEHAVIOUR_MAP[op.id];
        if (!b) { out.push(`${where}: there’s no behaviour “${op.id}”`); break; }
        for (const k of Object.keys(op.settings ?? {})) if (!b.settings.some((s) => s.key === k)) out.push(`${where}: ${b.name} has no setting “${k}”`);
        break;
      }
      case 'behaviour.remove': if (!BEHAVIOUR_MAP[op.id]) out.push(`${where}: there’s no behaviour “${op.id}”`); break;
      case 'setting.set': if (!(SETTING_KEYS as readonly string[]).includes(op.key)) out.push(`${where}: “${op.key}” isn’t a setting a change can set`); break;
      default: break;
    }
  });
  return out;
}
/**
 * 🩺 What's wrong with a workflow (none: fine): its id and words; its questions (ids unique, a known kind, `when`
 * naming an earlier question, options or `from` for a choice or a node, a default of the right kind, a range that's a
 * range); every {step} it uses a question (in a question's words: an EARLIER one); what it makes (known changes,
 * blocks, events, behaviours and settings; a part's `when`); its checks. `features`: the Feature Finder's ids
 * (tutorial/finder.ts) -- given, a teach line's feature must be one of them.
 */
export function checkWorkflow(def: WorkflowDef, features?: readonly string[]): string[] {
  const out: string[] = [];
  const add = (s: string) => out.push(s);
  if (!def || typeof def !== 'object') return ['It isn’t a workflow.'];
  if (!/^[a-z0-9]+\.[a-z0-9][a-z0-9-]*$/i.test(String(def.id ?? ''))) add(`Its id “${def.id}” isn’t <source>.<name> (pf.player-controls).`);
  if (!Number.isInteger(def.version) || def.version < 1) add('Its version is a whole number from 1.');
  for (const k of ['name', 'icon', 'what', 'words'] as const) if (typeof def[k] !== 'string' || !def[k].trim()) add(`It needs a ${k}.`);
  if (!Array.isArray(def.steps)) { add('It needs a list of questions (steps).'); return out; }
  if (!Array.isArray(def.makes) || !def.makes.length) add('It makes nothing (makes).');
  const ids: string[] = [];
  const teachOk = (t: { feature?: string; how: string } | undefined, where: string) => {
    if (!t) return;
    if (typeof t.how !== 'string' || !t.how.trim()) add(`${where}: its teach line says nothing.`);
    if (t.feature !== undefined) {
      if (!/^[a-z0-9][a-z0-9-]*$/.test(t.feature)) add(`${where}: “${t.feature}” isn’t a Feature Finder id.`);
      else if (features && !features.includes(t.feature)) add(`${where}: the Feature Finder has no “${t.feature}”.`);
    }
  };
  const allIds = def.steps.map((s) => s?.id).filter((x): x is string => typeof x === 'string');
  const usesKnown = (x: unknown, where: string, earlier?: string[]) => {
    for (const k of stepsUsed(x, allIds)) {
      if (!ids.includes(k) && !def.steps.some((s) => s.id === k)) add(`${where}: {${k}} isn’t one of its questions.`);
      else if (earlier && !earlier.includes(k)) add(`${where}: {${k}} isn’t answered yet when it’s asked.`);
    }
  };
  const condOk = (c: Condition | undefined, where: string, earlier: string[] | null) => {
    if (!c) return;
    if (typeof c.step !== 'string' || !def.steps.some((s) => s.id === c.step)) { add(`${where}: its “when” names no question (“${c?.step}”).`); return; }
    if (earlier && !earlier.includes(c.step)) add(`${where}: its “when” names a question that isn’t asked before it (“${c.step}”).`);
    if (c.in !== undefined && !Array.isArray(c.in)) add(`${where}: its “when … in” isn’t a list.`);
  };
  def.steps.forEach((step, i) => {
    const where = `Question ${i + 1} (${step?.id})`;
    if (!step || typeof step.id !== 'string' || !PARAM_KEY.test(step.id)) add(`${where}: its id is letters, digits and _ (not a digit first).`);
    else if (ids.includes(step.id)) add(`${where}: its id is used twice.`);
    if (typeof step.ask !== 'string' || !step.ask.trim()) add(`${where}: it asks nothing.`);
    if (!KINDS.includes(step.kind)) add(`${where}: there’s no kind of answer “${String(step.kind)}”.`);
    if (step.from !== undefined && !FROMS.includes(step.from)) add(`${where}: options can’t come from “${String(step.from)}”.`);
    if ((step.kind === 'choice' || step.kind === 'node' || step.kind === 'nodes') && !step.from && !(step.options && step.options.length)) add(`${where}: a ${step.kind} question needs options, or options drawn from the game (from).`);
    for (const o of step.options ?? []) if (typeof o?.value !== 'string' || typeof o?.label !== 'string' || !o.label.trim()) add(`${where}: an option needs a value and a label (words).`);
    const vals = (step.options ?? []).map((o) => o.value);
    if (new Set(vals).size !== vals.length) add(`${where}: two of its options have the same value.`);
    if (step.allowNew && step.kind !== 'node' && step.kind !== 'nodes') add(`${where}: only a node question can take a new node (allowNew).`);
    if ((step.min !== undefined || step.max !== undefined) && step.kind !== 'number') add(`${where}: only a number has a range.`);
    if (step.min !== undefined && step.max !== undefined && !(step.min <= step.max)) add(`${where}: its range runs backwards.`);
    const d = badDefault(step);
    if (d) add(`${where}: ${d}.`);
    condOk(step.when, where, ids.slice());
    usesKnown(step.ask, `${where}'s words`, ids.slice());
    usesKnown(step.default, `${where}'s default`, ids.slice());
    for (const o of step.options ?? []) usesKnown(o.label, `${where}'s option ${o.value}`, ids.slice());
    teachOk(step.teach, where);
    if (step.teach) usesKnown(step.teach.how, `${where}'s teach line`, ids.slice());
    if (step && typeof step.id === 'string') ids.push(step.id);
  });
  (def.makes ?? []).forEach((part, i) => {
    const where = `Part ${i + 1}${part?.title ? ` (${part.title})` : ''}`;
    if (!part || (part.kind !== 'ops' && part.kind !== 'mechanic')) { add(`${where}: a part makes changes (ops) or puts on a mechanic.`); return; }
    condOk(part.when, where, null);
    if (part.kind === 'ops') {
      if (!Array.isArray(part.ops) || !part.ops.length) add(`${where}: it has no changes.`);
      else for (const p of badOps(part.ops)) add(`${where}, ${p}.`);
      usesKnown(part.ops, where);
    } else {
      if (typeof part.mechanic !== 'string' || !part.mechanic.trim()) add(`${where}: which mechanic?`);
      if (typeof part.node !== 'string' || !part.node.trim()) add(`${where}: which node is it put on?`);
      usesKnown([part.node, part.params], where);
    }
    usesKnown(part.title, `${where}'s title`);
    teachOk(part.teach, where);
    if (part.teach) usesKnown(part.teach.how, `${where}'s teach line`);
  });
  (def.checks ?? []).forEach((c, i) => {
    const where = `Check ${i + 1}`;
    if (!c || !['node', 'event', 'behaviour', 'var', 'placed', 'rules'].includes(c.kind)) { add(`${where}: there’s no kind of check “${String(c?.kind)}”.`); return; }
    if (typeof c.text !== 'string' || !c.text.trim()) add(`${where}: it says nothing.`);
    if (c.kind === 'event' && !EVENT_MAP[c.event?.type]) add(`${where}: there’s no event “${c.event?.type}”.`);
    if (c.kind === 'behaviour' && !BEHAVIOUR_MAP[c.id]) add(`${where}: there’s no behaviour “${c.id}”.`);
    if (c.kind === 'var' && !String(c.name ?? '').trim()) add(`${where}: which variable?`);
    if ((c.kind === 'node' || c.kind === 'event' || c.kind === 'behaviour' || c.kind === 'placed') && !String(c.node ?? '').trim()) add(`${where}: which node?`);
    usesKnown(c, where);
  });
  return out;
}
