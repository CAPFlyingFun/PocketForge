// ai/aiPanel.ts
// ------------------------------------------------------------
// 🤖 FORGE AI: OPTIONAL, BRING YOUR OWN KEY. Games never need AI to run, and everything offline stays free; with a key
// of their own (OpenAI, or Claude), a maker can ask in their own words when nothing offline understood them -- and
// the answer comes back as the SAME CHANGES every other way of building makes, looked over in Review changes first.
//
//   THE SHEET (openForgeAi): each provider's key -- a password box; Save keeps it ON THIS DEVICE, locked, until Forget
//   (said in words), then a dot and a masked hint ("sk-…4f2a") and Forget; the box keeps the saved key as ••••••••, and
//   👁 shows it to be selected and copied, as Joshua's Storm Tracker does (2026-12-03); its model (a box with the models its key can use,
//   loaded from the provider and remembered on the device: a model's name isn't a secret); which provider answers
//   (OpenAI, Claude, or both together: each plans, one merges); "Forget keys now"; and where keys go -- "only to the
//   provider, from this phone; saved on this device, locked, until Forget; never in your games, exports or snapshots".
//
//   aiAsk(request, mode, hooks): for the 🧭 Forge Assistant and 💬 Say it, when nothing offline understood a request.
//   The game is described (ai/prompt.ts), the provider asked straight from the browser (ai/providers.ts, with the key
//   added in ai/keys.ts and nowhere else), the reply read as DATA (ai/answer.ts: checked, a refused one sent back
//   once to be fixed). Then, when it has changes (BUILD, DEBUG):
//     • checked again against the game as it is now (it may have changed while the AI thought);
//     • any Custom code it writes -- and any box whose words reach past the game (the page, the network, storage) --
//       is SHOWN to the maker first, whole (📝), and goes on only if they say so;
//     • a 📸 snapshot is taken first when a change is big (hooks.snapshot);
//     • it goes through the editor's Review changes, always (hooks.runOps, review 'always'): one undo step;
//     • a mechanic it made is offered to keep in 📚 My Library (hooks.keep) -- "so next time it works offline".
//   It never runs anything itself, never throws (a problem comes back in words), and sends nothing while a game plays.
//
// The settings kept on the device (localStorage 'pocketforge-ai') are which provider answers and the models --
// never a key (a key typed into a model's box is refused, not kept). The editor wires it (see the lead's notes).
// ------------------------------------------------------------
import type { EventDef, ObjectDef, Project } from '../types';
import type { Op, OpsResult } from '../ops/types';
import type { MechanicDef } from '../mechanics/types';
import type { Here } from '../say/types';
import type { Issue } from '../checker/types';
import { checkOps, findEvent, findNode } from '../ops';
import { BLOCK_MAP } from '../blocks';
import { BEHAVIOUR_MAP } from '../behaviours';
import { h, sheet, toast } from '../ui';
import {
  AiError, PROVIDERS, PROVIDER_NAME, forgetKey, forgetKeys, hasKey, holdKey, keyHint, keyIntoBox, keySaved, looksLikeKey, onKeysChange, playedBefore, redact, sendProblem,
  type Provider,
} from './keys';
import { OPENAI_FALLBACK_MODEL, callProvider, loadModels, pickClaudeModel } from './providers';
import { MODE_MAP, buildPrompt, changesIn, mergePrompt, plannerPrompt, retryPrompt, type AiMode, type Prompt, type PromptInput } from './prompt';
import { readWithRetry, type AiAnswer, type ReadOptions } from './answer';
import { pinLoaded, pinScreenClosed, pinStatus } from './keyPin';
import { askPinScreen, makePinScreen, pinSettings } from './pinScreen';
import './ai.css';

export type { AiAnswer } from './answer';
export type { AiMode } from './prompt';
export { AI_MODES, MODE_MAP } from './prompt';
export { whenPlaying, whenPlayed, forgetKeys, hasKey, keyHint, onKeysChange } from './keys';

// ------------------------------------------------------------
// ⚙️ The settings kept on the device (never a key)
// ------------------------------------------------------------
/** Who answers: one provider, or both together (each plans, one merges). */
export type AiUse = Provider | 'both';

/** Forge AI's settings, as kept on the device. Nothing in them is secret. */
export interface AiSettings {
  /** Who answers. */
  use: AiUse;
  /** Both together: who merges the two plans into the answer. */
  merger: Provider;
  /** Each provider's model ('' : its default). */
  models: Record<Provider, string>;
  /** The models last loaded from each provider (offered in its box). */
  lists: Record<Provider, string[]>;
}

/** Where they're kept (localStorage). */
const SETTINGS_KEY = 'pocketforge-ai';
/** The settings before any are chosen. */
export const AI_DEFAULTS: AiSettings = { use: 'claude', merger: 'claude', models: { openai: '', claude: '' }, lists: { openai: [], claude: [] } };
/** A model's name, as kept: letters, digits and . _ - : / (and no key's shape). */
const MODEL_NAME = /^[A-Za-z0-9._:/-]{1,100}$/;

const isProvider = (x: unknown): x is Provider => x === 'openai' || x === 'claude';
/** A model's name that's fine to keep ('' when it isn't). */
const modelOk = (x: unknown): string => (typeof x === 'string' && MODEL_NAME.test(x) && !looksLikeKey(x) ? x : '');

/** The device's storage, if it has one it lets us use (private browsing may not). */
function storage(): Storage | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

/** ⚙️ Forge AI's settings: as kept on the device, each part checked (anything odd is its default). */
export function aiSettings(): AiSettings {
  let raw: Partial<AiSettings> = {};
  try { raw = JSON.parse(storage()?.getItem(SETTINGS_KEY) ?? '{}') ?? {}; } catch { raw = {}; }
  const lists = (p: Provider) => (Array.isArray(raw.lists?.[p]) ? raw.lists![p].map(modelOk).filter(Boolean).slice(0, 200) : []);
  return {
    use: raw.use === 'both' || isProvider(raw.use) ? raw.use : AI_DEFAULTS.use,
    merger: isProvider(raw.merger) ? raw.merger : AI_DEFAULTS.merger,
    models: { openai: modelOk(raw.models?.openai), claude: modelOk(raw.models?.claude) },
    lists: { openai: lists('openai'), claude: lists('claude') },
  };
}

/** ⚙️ Change some of the settings and keep them on the device. A model's name shaped like a key is never kept. */
export function setAiSettings(patch: Partial<AiSettings>): AiSettings {
  const was = aiSettings();
  const next: AiSettings = {
    use: patch.use ?? was.use,
    merger: patch.merger ?? was.merger,
    models: { ...was.models, ...(patch.models ?? {}) },
    lists: { ...was.lists, ...(patch.lists ?? {}) },
  };
  for (const p of PROVIDERS) {
    next.models[p] = modelOk(next.models[p]);
    next.lists[p] = (next.lists[p] ?? []).map(modelOk).filter(Boolean).slice(0, 200);
  }
  const text = JSON.stringify(next);
  // (belt and braces: what's written is never shaped like a key)
  if (!looksLikeKey(text)) { try { storage()?.setItem(SETTINGS_KEY, text); } catch { /* (a full or private store: kept for this session only) */ } }
  return next;
}

/** Whether Forge AI can be asked now -- and if not, why, in words (no key, a game playing, fetch replaced…). */
export function aiReady(): { ready: boolean; why?: string; use: AiUse } {
  const s = aiSettings();
  const need = s.use === 'both' ? [...PROVIDERS] : [s.use];
  const missing = need.filter((p) => !hasKey(p));
  if (missing.length) {
    const names = missing.map((p) => PROVIDER_NAME[p]).join(' and ');
    return { ready: false, use: s.use, why: `${s.use === 'both' ? 'Both together needs both keys: ' : ''}no ${names} key is saved. Open 🤖 Forge AI and paste one (it’s saved on this device until you press Forget).` };
  }
  const why = sendProblem();
  return why ? { ready: false, use: s.use, why: why.problem } : { ready: true, use: s.use };
}

// ------------------------------------------------------------
// 🤖 Asking
// ------------------------------------------------------------
/** A piece of Custom code an answer writes, shown to the maker before Review changes. */
export interface CodeShown { where: string; code: string }

/** What Forge AI uses from the editor (the lead wires them; each can be a stand-in in a test). */
export interface AiHooks {
  /** The project being edited (read only: changes go through runOps). */
  project(): Project;
  /** 🧾 Apply changes the editor's way (editor/opsRun.ts runOps): Review changes, one undo step. null: refused or cancelled. */
  runOps(ops: Op[], opts: { by: string; intro?: string; review: 'always' }): Promise<OpsResult | null>;
  /** 📸 A snapshot before a big change (editor/snapshots.ts autoSnapshot). */
  snapshot?(reason: string): Promise<void>;
  /** 📚 Keep a mechanic in My Library (library put; it scrubs credentials as well). */
  keep?(def: MechanicDef): Promise<unknown>;
  /** Where the maker is: the node picked, the event open, the room being edited. */
  here?(): Here;
  /** 🩺 The checker's issues (DEBUG, REVIEW). */
  issues?(): Issue[];
  /** 💬 Read it back: an event as sentences. */
  readBack?(ev: EventDef, node: ObjectDef, p: Project): string;
  /** 🎓 The editor's places (the Feature Finder's titles and where they are), for TEACH. */
  places?(): { title: string; where: string }[];
  /** Told what's happening ("🤖 Asking Claude…"), for a line under a spinner. */
  progress?(text: string): void;
  /** 📝 The Custom code an answer writes, shown before Review changes; true: go on (left out: a sheet of its own). */
  showCode?(codes: CodeShown[]): Promise<boolean>;
  /** 📚 The mechanics it made, offered to keep; resolves with the ones to keep (left out: a sheet of its own). */
  offerKeep?(defs: MechanicDef[]): Promise<MechanicDef[]>;
}

/** An error's words, redacted (and said in the console, redacted, for whoever's debugging). */
function problemOf(err: unknown): string {
  const words = err instanceof AiError ? err.message : `Something went wrong asking Forge AI: ${redact(err)}`;
  console.warn('🤖 Forge AI:', redact(words));
  return redact(words);
}

/** A provider's model as chosen (or its default). */
function modelFor(s: AiSettings, p: Provider): string | undefined {
  return s.models[p] || (p === 'openai' ? OPENAI_FALLBACK_MODEL : undefined);
}

/**
 * 💬 Ask Forge AI and read its answer -- NOTHING IS APPLIED (aiApply does that, through Review changes). Never throws:
 * a problem comes back in words, and nothing is sent at all without a key, while a game plays, or if the page's fetch
 * was replaced.
 */
export async function aiAnswer(request: string, mode: AiMode, hooks: AiHooks): Promise<AiAnswer> {
  if (!MODE_MAP[mode]) mode = 'ask';
  if (!String(request ?? '').trim()) return { say: '', problem: 'Ask something first.' };
  const ready = aiReady();
  if (!ready.ready) return { say: '', problem: ready.why };
  const s = aiSettings();
  const say = (t: string) => { try { hooks.progress?.(t); } catch { /* (a progress line's trouble isn't the answer's) */ } };
  try {
    const project = hooks.project();
    const here = hooks.here?.();
    const input: PromptInput = {
      request, mode, project, here,
      issues: hooks.issues?.(),
      readBack: hooks.readBack ? (ev, node, p) => hooks.readBack!(ev, node, p) : undefined,
      places: hooks.places?.(),
    };
    const read: ReadOptions = { project, mode, room: here?.room };
    const ask = (p: Provider, prompt: Prompt, inlineSystem = false) => callProvider(p, { ...prompt, model: modelFor(s, p), inlineSystem });

    if (s.use !== 'both') {
      const p = s.use;
      const base = buildPrompt(input);
      say(`🤖 Asking ${PROVIDER_NAME[p]}…`);
      const first = await ask(p, base);
      const answer = await readWithRetry(first, read, (problem, reply) => { say(`🔁 Asking ${PROVIDER_NAME[p]} to fix its answer…`); return ask(p, retryPrompt(base, problem, reply)); });
      return { ...answer, by: PROVIDER_NAME[p] };
    }

    // 🤝 both together: each plans the same request; one merges the plans into the answer (GameDev Console's way)
    say('🤝 OpenAI and Claude are each planning…');
    const planner = plannerPrompt(input);
    const settled = await Promise.allSettled(PROVIDERS.map((p) => ask(p, planner)));
    const plans = PROVIDERS.map((p, i) => {
      const r = settled[i];
      return { by: PROVIDER_NAME[p], plan: r.status === 'fulfilled' ? redact(r.value) : null, why: r.status === 'rejected' ? problemOf(r.reason) : '' };
    });
    if (plans.every((x) => !x.plan)) return { say: '', problem: `Both planners failed, so there was nothing to merge. ${plans.map((x) => `${x.by}: ${x.why}`).join(' · ')}` };
    const base = mergePrompt(input, plans);
    let merger = s.merger;
    const other: Provider = merger === 'openai' ? 'claude' : 'openai';
    const notes = plans.filter((x) => !x.plan).map((x) => `(Only one plan: ${x.by}’s failed -- ${x.why})`);
    say(`🧩 ${PROVIDER_NAME[merger]} is merging the two plans…`);
    let first: string;
    try {
      first = await ask(merger, base, merger === 'openai');
    } catch (err) {
      // (no merger, no answer: the other one merges, rather than a plan being used as it is)
      if (err instanceof AiError && ['playing', 'fetch-replaced', 'cancelled', 'offline'].includes(err.kind)) throw err;
      notes.push(`(${PROVIDER_NAME[merger]} couldn’t merge -- ${problemOf(err)} -- so ${PROVIDER_NAME[other]} did.)`);
      merger = other;
      say(`🧩 ${PROVIDER_NAME[merger]} is merging the two plans…`);
      first = await ask(merger, base, merger === 'openai');
    }
    const m = merger;
    const answer = await readWithRetry(first, read, (problem, reply) => { say(`🔁 Asking ${PROVIDER_NAME[m]} to fix its answer…`); return ask(m, retryPrompt(base, problem, reply), m === 'openai'); });
    if (notes.length) answer.say = `${answer.say}${answer.say ? '\n\n' : ''}${notes.join('\n')}`;
    return { ...answer, by: `OpenAI + Claude (merged by ${PROVIDER_NAME[merger]})` };
  } catch (err) {
    return { say: '', problem: problemOf(err) };
  }
}

/**
 * Words in a box that reach past the game: the page, the network, storage, building code from text, or a function of
 * its own. A plain box takes a number or a code expression ("random(1,5)", "self.x + 2") and goes into the game as it
 * is -- so one holding any of these is code, and is shown as code is.
 */
export const REACHES_OUT = /\b(?:window|document|globalThis|parent|top|frames|opener|fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB|caches|cookie|navigator|location|history|eval|Function|import|require|constructor|__proto__|prototype|postMessage|Worker|setTimeout|setInterval|Reflect|Proxy|function)\b|=>|`|;/;

/**
 * 📝 The code a list of changes writes, to be shown before Review changes: every Custom code block (and code box), and
 * every plain box whose words reach past the game (REACHES_OUT) -- in blocks, behaviours' settings, and the mechanics
 * a change puts on. `p`: the game (a block.set's block is found in it).
 */
export function codesIn(ops: Op[], p?: Project): CodeShown[] {
  const out: CodeShown[] = [];
  const ev = (e: { type: string; param?: string }) => `${e.type}${e.param ? ` ${e.param}` : ''}`;
  const boxes = (block: string | undefined, args: Record<string, unknown> | undefined, where: string) => {
    const def = block ? BLOCK_MAP[block] : undefined;
    for (const [k, v] of Object.entries(args ?? {})) {
      if (typeof v !== 'string') continue;
      const kind = def?.params.find((q) => q.key === k)?.kind;
      if (kind === 'code' || (block === 'code' && k === 'code') || (!def && k === 'code')) out.push({ where, code: redact(v) });
      else if ((kind === 'expr' || !def) && REACHES_OUT.test(v)) out.push({ where: `${where} · its “${k}” box`, code: redact(v) });
    }
  };
  const settings = (id: string, set: Record<string, unknown> | undefined, where: string) => {
    const def = BEHAVIOUR_MAP[id];
    for (const [k, v] of Object.entries(set ?? {})) {
      if (typeof v !== 'string') continue;
      const kind = def?.settings.find((q) => q.key === k)?.kind;
      if (kind === 'code') out.push({ where: `${where} · ${k}`, code: redact(v) });
      else if ((kind === 'expr' || !def) && REACHES_OUT.test(v)) out.push({ where: `${where} · its “${k}” setting`, code: redact(v) });
    }
  };
  for (const op of ops) {
    if (op.op === 'block.add') boxes(op.block, op.args, `${op.node.name ?? op.node.id} · ${ev(op.event)} · ${op.block}`);
    else if (op.op === 'block.set') {
      const o = p ? findNode(p, op.node) : null;
      const a = o ? findEvent(o, op.event)?.ev.actions[op.at] : undefined;
      boxes(a?.block, op.args, `${op.node.name ?? op.node.id} · ${ev(op.event)} · block ${op.at + 1}`);
    } else if (op.op === 'behaviour.ensure') settings(op.id, op.settings, `${op.node.name ?? op.node.id} · 🧲 ${op.id}`);
    else if (op.op === 'mechanic.use' && op.mechanic && typeof op.mechanic === 'object') {
      const at = `🧩 ${op.mechanic.name} on ${op.node.name ?? op.node.id}`;
      for (const e of op.mechanic.makes?.events ?? []) for (const a of e.actions ?? []) boxes(a.block, a.args, `${at} · ${ev(e)} · ${a.block}`);
      for (const b of op.mechanic.makes?.behaviours ?? []) settings(b.id, b.settings, `${at} · 🧲 ${b.id}`);
    }
  }
  return out;
}

/**
 * ✅ Apply an answer's changes the editor's way: checked against the game as it is now, its Custom code shown first,
 * a 📸 snapshot for a big change, then Review changes (always) -- one undo step. Then a mechanic it made is offered to
 * keep in My Library. Never throws; the answer comes back with `applied` (and a problem, in words, if there was one).
 */
export async function aiApply(answer: AiAnswer, hooks: AiHooks): Promise<AiAnswer> {
  if (answer.problem) return answer;
  let out: AiAnswer = { ...answer };
  try {
    if (answer.ops?.length) {
      const tried = checkOps(hooks.project(), answer.ops, { room: hooks.here?.()?.room });
      if (!tried.ok) return { ...out, applied: false, problem: redact(`The game changed while Forge AI was thinking: change ${tried.at + 1} is refused now (${tried.problem}). Nothing was changed.`) };
      const codes = codesIn(answer.ops, hooks.project());
      if (codes.length && !(await (hooks.showCode ?? showCodeSheet)(codes))) return { ...out, applied: false };
      if (tried.lines.some((l) => l.size === 'big')) {
        try { await hooks.snapshot?.('before Forge AI’s changes'); } catch { /* (best effort: Review changes and undo still stand) */ }
      }
      const intro = redact(`${answer.say ? clip(answer.say, 300) : 'Forge AI’s changes'}${codes.length ? ' · 📝 It writes Custom code (shown before this).' : ''}`);
      const res = await hooks.runOps(answer.ops, { by: '🤖 Forge AI', intro, review: 'always' });
      out = { ...out, applied: !!res && res.ok };
      if (!out.applied) return out;
    }
    if (answer.mechanics?.length && hooks.keep) {
      const chosen = await (hooks.offerKeep ?? offerKeepSheet)(answer.mechanics);
      for (const d of chosen) {
        try { await hooks.keep(d); } catch (err) { out = { ...out, problem: redact(`${d.name} wasn’t kept in My Library: ${redact(err)}`) }; }
      }
    }
  } catch (err) {
    return { ...out, problem: problemOf(err) };
  }
  return out;
}

/**
 * 🤖 Ask Forge AI, and apply what it answers the editor's way (aiAnswer, then aiApply): for the 🧭 Forge Assistant
 * and 💬 Say it when nothing offline understood a request. Resolves to the answer -- its words, plan, changes (and
 * whether they were applied), or a problem in words. Never throws.
 */
export async function aiAsk(request: string, mode: AiMode, hooks: AiHooks): Promise<AiAnswer> {
  const answer = await aiAnswer(request, mode, hooks);
  if (answer.problem || !changesIn(mode) || !(answer.ops?.length || answer.mechanics?.length)) return answer;
  return aiApply(answer, hooks);
}

/** Text at most `most` letters. */
function clip(s: string, most: number): string { return s.length > most ? `${s.slice(0, most - 1)}…` : s; }

// ------------------------------------------------------------
// 📝 Its code shown, and 📚 its mechanics offered (the sheets used when the editor gives none of its own)
// ------------------------------------------------------------
/** 📝 The Custom code an answer writes, whole, before Review changes: Cancel, or Review changes →. */
export function showCodeSheet(codes: CodeShown[]): Promise<boolean> {
  return new Promise((resolve) => {
    let said = false;
    const answer = (yes: boolean) => { if (said) return; said = true; close(); resolve(yes); };
    const body = h('div', { class: 'ai ai-codes' },
      h('p', { class: 'ai-warn' }, `📝 This answer writes Custom code${codes.length > 1 ? ` (${codes.length} pieces)` : ''}. It runs in your game exactly as written: read it before you go on. Nothing has changed yet.`),
      codes.map((c) => h('div', { class: 'ai-code-box' }, h('div', { class: 'ai-small' }, c.where), h('pre', { class: 'ai-code' }, c.code))),
      h('div', { class: 'ai-row ai-end' },
        h('button', { class: 'ai-btn', type: 'button', 'data-role': 'ai-code-cancel', onclick: () => answer(false) }, 'Cancel'),
        h('button', { class: 'ai-btn primary', type: 'button', 'data-role': 'ai-code-go', onclick: () => answer(true) }, 'Review changes →')));
    const close = sheet('📝 Code it writes · 🤖 Forge AI', body, { onClose: () => { if (!said) { said = true; resolve(false); } } });
  });
}

/** 📚 The mechanics an answer made, offered to keep in My Library (each ticked): resolves with those to keep. */
export function offerKeepSheet(defs: MechanicDef[]): Promise<MechanicDef[]> {
  return new Promise((resolve) => {
    let said = false;
    const picked = new Set(defs.map((d) => d.id));
    const answer = (keep: boolean) => { if (said) return; said = true; close(); resolve(keep ? defs.filter((d) => picked.has(d.id)) : []); };
    const body = h('div', { class: 'ai ai-keep' },
      h('p', { class: 'ai-lead' }, 'Keep what Forge AI made in 📚 My Library? Next time it works offline, with no AI and no key.'),
      defs.map((d) => h('label', { class: 'ai-keep-row' },
        h('input', { type: 'checkbox', checked: true, 'data-role': `ai-keep-${d.id}`, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) picked.add(d.id); else picked.delete(d.id); } }),
        h('span', { class: 'ai-keep-ico' }, d.icon || '🧩'),
        h('span', { class: 'ai-keep-text' }, h('b', null, d.name), h('span', { class: 'ai-small' }, d.what || d.id)))),
      h('div', { class: 'ai-row ai-end' },
        h('button', { class: 'ai-btn', type: 'button', 'data-role': 'ai-keep-skip', onclick: () => answer(false) }, 'Not now'),
        h('button', { class: 'ai-btn primary', type: 'button', 'data-role': 'ai-keep-go', onclick: () => answer(true) }, '📚 Keep')));
    const close = sheet('🧩 Keep in My Library? · 🤖 Forge AI', body, { onClose: () => { if (!said) { said = true; resolve([]); } } });
  });
}

// ------------------------------------------------------------
// 🤖 The Forge AI sheet
// ------------------------------------------------------------
// (a key box's value is read with the browser's own getter, captured as this module loads: a game's code, which runs
// in this same page, could replace HTMLInputElement.prototype.value to see what's read)
const boxValue = typeof HTMLInputElement !== 'undefined' ? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value') : undefined;
const applyFn = Reflect.apply;
/** What's typed in a box (the browser's own getter). */
function readBox(el: HTMLInputElement): string {
  const v: unknown = boxValue?.get ? applyFn(boxValue.get, el, []) : el.value;
  return typeof v === 'string' ? v : '';
}
/** A box emptied (the browser's own setter). */
function emptyBox(el: HTMLInputElement) { if (boxValue?.set) applyFn(boxValue.set, el, ['']); else el.value = ''; }

/** The words for where keys go (Joshua's). */
export const WHERE_KEYS_GO = 'Your key goes only to the provider, straight from this phone. It’s saved on this device, locked, until you press Forget — never in your games, exports or snapshots.';

/** One provider's card: its parts, kept so they're changed in place (a half-typed key in the other box stays). */
interface Card {
  p: Provider;
  el: HTMLElement;
  dot: HTMLElement;
  hint: HTMLElement;
  key: HTMLInputElement;
  eye: HTMLButtonElement;
  forget: HTMLButtonElement;
  model: HTMLInputElement;
  list: HTMLDataListElement;
  load: HTMLButtonElement;
  status: HTMLElement;
}

/**
 * 🤖 The Forge AI panel (the sheet's body): each provider's key, model and status, who answers, Forget keys now.
 * `dispose` empties the key boxes and stops listening (the sheet does it as it closes).
 */
export function forgeAiPanel(extra?: HTMLElement | null): { el: HTMLElement; dispose: () => void } {
  const say = (c: Card, text: string, bad = false) => { c.status.textContent = redact(text); c.status.className = `ai-status${bad ? ' bad' : ''}`; };

  const fillList = (c: Card, ids: string[]) => { c.list.replaceChildren(...ids.map((id) => h('option', { value: id }))); };

  const card = (p: Provider): Card => {
    const name = PROVIDER_NAME[p];
    const s = aiSettings();
    const c = {} as Card;
    c.p = p;
    c.dot = h('span', { class: 'ai-dot', 'aria-hidden': 'true' });
    c.hint = h('span', { class: 'ai-hint', 'data-role': `ai-hint-${p}` });
    c.key = h('input', {
      class: 'ai-input', type: 'password', 'data-role': `ai-key-${p}`, placeholder: p === 'claude' ? 'Paste your Claude key (sk-ant-…)' : 'Paste your OpenAI key (sk-…)',
      autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', 'aria-label': `${name} key`,
      onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault?.(); save(); } },
    }) as HTMLInputElement;
    // (no spell check or autocorrect on a key: a phone's keyboard mustn't learn it)
    c.key.setAttribute('spellcheck', 'false');
    // 👁 the key in its box shown or hidden again (•••••••• is how it starts, and how it goes back)
    const hideKey = () => { c.key.type = 'password'; c.eye.textContent = '👁'; c.eye.setAttribute('aria-label', `Show the ${name} key`); c.eye.setAttribute('aria-pressed', 'false'); };
    c.eye = h('button', { class: 'ai-btn ai-eye', type: 'button', 'data-role': `ai-eye-${p}`, 'aria-label': `Show the ${name} key`, 'aria-pressed': 'false', onclick: () => {
      if (c.key.type === 'password') { c.key.type = 'text'; c.eye.textContent = '🙈'; c.eye.setAttribute('aria-label', `Hide the ${name} key`); c.eye.setAttribute('aria-pressed', 'true'); }
      else hideKey();
    } }, '👁') as HTMLButtonElement;
    const save = () => {
      const r = holdKey(p, readBox(c.key));
      // (refused: the box back to the key that's saved, if there is one)
      if (!r.ok) { say(c, r.problem, true); emptyBox(c.key); keyIntoBox(p, c.key); hideKey(); return; }
      // (the box keeps the key, •••••••• again: 👁 shows it)
      emptyBox(c.key); keyIntoBox(p, c.key); hideKey();
      // (the one that has a key answers, when the one chosen hasn't)
      const now = aiSettings();
      if (now.use !== 'both' && !hasKey(now.use)) setAiSettings({ use: p });
      say(c, `Saving ${r.hint} on this device…`);
      refresh();
      void r.saved.then((ok) => {
        if (keyHint(p) !== r.hint) return;
        say(c, ok ? `✓ Saved on this device (${r.hint}): it stays until you press Forget.` : `Held for now (${r.hint}), but this device wouldn’t save it (private browsing, or no room): it’ll be gone when PocketForge closes.`, !ok);
        refresh();
      });
    };
    c.forget = h('button', { class: 'ai-btn danger', type: 'button', 'data-role': `ai-forget-${p}`, onclick: () => { void forgetKey(p); emptyBox(c.key); hideKey(); say(c, 'Forgotten: taken off this device, no key is held for it now.'); refresh(); } }, 'Forget') as HTMLButtonElement;
    c.list = h('datalist', { id: `ai-models-${p}` }) as HTMLDataListElement;
    fillList(c, s.lists[p]);
    c.model = h('input', {
      class: 'ai-input', type: 'text', 'data-role': `ai-model-${p}`, list: `ai-models-${p}`, value: s.models[p],
      placeholder: p === 'openai' ? `${OPENAI_FALLBACK_MODEL} (or Load models)` : 'Load models to pick one', autocomplete: 'off', autocapitalize: 'off', 'aria-label': `${name} model`,
      onchange: () => {
        const v = c.model.value.trim();
        if (v && looksLikeKey(v)) { c.model.value = ''; say(c, 'That looks like a key, not a model’s name: it wasn’t kept. Keys go in the box above.', true); return; }
        if (v && !MODEL_NAME.test(v)) { say(c, 'A model’s name is letters, digits and . _ - : / only.', true); return; }
        setAiSettings({ models: { ...aiSettings().models, [p]: v } });
        say(c, v ? `Model: ${v}` : 'Model: its default.');
      },
    }) as HTMLInputElement;
    c.model.setAttribute('spellcheck', 'false');
    c.load = h('button', { class: 'ai-btn', type: 'button', 'data-role': `ai-load-${p}`, onclick: async () => {
      if (!hasKey(p)) { say(c, `Save ${p === 'openai' ? 'an' : 'a'} ${name} key first: its models are the ones that key can use.`, true); return; }
      c.load.disabled = true;
      c.load.textContent = 'Loading…';
      try {
        const ids = await loadModels(p);
        fillList(c, ids);
        const now = aiSettings();
        const lists = { ...now.lists, [p]: ids };
        let models = now.models;
        if (!now.models[p] && ids.length) {
          const pick = p === 'claude' ? pickClaudeModel(ids) : ids.includes(OPENAI_FALLBACK_MODEL) ? OPENAI_FALLBACK_MODEL : ids[0];
          models = { ...now.models, [p]: pick };
          c.model.value = pick;
        }
        setAiSettings({ lists, models });
        say(c, ids.length ? `${ids.length} model${ids.length === 1 ? '' : 's'} this key can use: pick one in the box.` : 'That key can’t use any chat model.', !ids.length);
      } catch (err) {
        say(c, err instanceof AiError ? err.message : `Couldn’t load the models: ${redact(err)}`, true);
      } finally {
        c.load.disabled = false;
        c.load.textContent = 'Load models';
      }
    } }, 'Load models') as HTMLButtonElement;
    c.status = h('p', { class: 'ai-status', 'data-role': `ai-status-${p}`, 'aria-live': 'polite' });
    c.el = h('section', { class: 'ai-card', 'data-role': `ai-card-${p}` },
      h('div', { class: 'ai-card-head' }, c.dot, h('b', { class: 'ai-name' }, name), c.hint),
      h('div', { class: 'ai-row' }, c.key, c.eye, h('button', { class: 'ai-btn primary', type: 'button', 'data-role': `ai-save-${p}`, onclick: save }, 'Save'), c.forget),
      h('p', { class: 'ai-small' }, 'Save keeps it on this device, locked, until you press Forget. 👁 shows it (select it all to copy it). It never goes in your games, exports, snapshots or packs.'),
      h('label', { class: 'ai-label' }, 'Model'),
      h('div', { class: 'ai-row' }, c.model, c.list, c.load),
      c.status);
    return c;
  };

  const cards = PROVIDERS.map(card);
  const chip = (role: string, label: string, on: () => void) => h('button', { class: 'ai-chip', type: 'button', 'data-role': role, 'aria-pressed': 'false', onclick: () => { on(); refresh(); } }, label);
  const useChips: [AiUse, HTMLElement][] = [
    ['openai', chip('ai-use-openai', 'OpenAI', () => setAiSettings({ use: 'openai' }))],
    ['claude', chip('ai-use-claude', 'Claude', () => setAiSettings({ use: 'claude' }))],
    ['both', chip('ai-use-both', '🤝 Both together', () => setAiSettings({ use: 'both' }))],
  ];
  const mergeChips: [Provider, HTMLElement][] = PROVIDERS.map((p) => [p, chip(`ai-merge-${p}`, PROVIDER_NAME[p], () => setAiSettings({ merger: p }))]);
  const mergeRow = h('div', { class: 'ai-merge' },
    h('span', { class: 'ai-label' }, 'Merged by'), h('div', { class: 'ai-chips' }, mergeChips.map(([, el]) => el)),
    h('p', { class: 'ai-small' }, 'Both plan the same request; one merges the two plans into the answer. That’s three requests: both providers charge for theirs.'));
  const ready = h('p', { class: 'ai-ready', 'data-role': 'ai-ready', 'aria-live': 'polite' });
  const played = h('p', { class: 'ai-warn', 'data-role': 'ai-played' },
    '⚠️ A game has been played since PocketForge opened, and a game’s code runs in this same page: something it left running could watch what’s typed. Before you paste a key, close PocketForge and open it again.');

  const refresh = () => {
    const s = aiSettings();
    for (const c of cards) {
      const on = hasKey(c.p);
      c.dot.className = `ai-dot${on ? ' on' : ''}`;
      c.hint.textContent = on ? `${keyHint(c.p)} · ${keySaved(c.p) ? 'saved on this device' : 'held for now'}` : 'no key';
      c.forget.hidden = !on;
      // (a key saved, and its box empty and not being typed in: the key in it, ••••••••)
      if (on && !readBox(c.key) && (typeof document === 'undefined' || document.activeElement !== c.key)) keyIntoBox(c.p, c.key);
    }
    for (const [u, el] of useChips) { el.classList.toggle('on', s.use === u); el.setAttribute('aria-pressed', String(s.use === u)); }
    for (const [p, el] of mergeChips) { el.classList.toggle('on', s.merger === p); el.setAttribute('aria-pressed', String(s.merger === p)); }
    mergeRow.hidden = s.use !== 'both';
    played.hidden = !playedBefore();
    const r = aiReady();
    ready.textContent = r.ready
      ? `✓ Ready: ${s.use === 'both' ? `OpenAI and Claude plan, ${PROVIDER_NAME[s.merger]} merges` : `${PROVIDER_NAME[s.use]} answers`}.`
      : r.why ?? '';
    ready.className = `ai-ready${r.ready ? ' ok' : ''}`;
  };

  const el = h('div', { class: 'ai', 'data-role': 'ai-panel' },
    h('p', { class: 'ai-lead' }, 'Optional. Your games never need AI, and everything offline stays free. With a key of your own from OpenAI or Anthropic (Claude), you can ask in your own words: what it answers comes back as changes you look over in Review changes first.'),
    h('p', { class: 'ai-where', 'data-role': 'ai-where' }, `🔒 ${WHERE_KEYS_GO}`),
    played,
    h('div', { class: 'ai-cards' }, cards.map((c) => c.el)),
    h('div', { class: 'ai-use' }, h('span', { class: 'ai-label' }, 'Who answers'), h('div', { class: 'ai-chips' }, useChips.map(([, x]) => x))),
    mergeRow,
    ready,
    h('div', { class: 'ai-row ai-end' },
      h('button', { class: 'ai-btn danger', type: 'button', 'data-role': 'ai-forget-all', onclick: () => {
        void forgetKeys();
        for (const c of cards) { emptyBox(c.key); c.key.type = 'password'; say(c, ''); }
        refresh();
        toast('🗑 Keys forgotten: none is held or saved on this device now');
      } }, '🗑 Forget keys now')),
    h('p', { class: 'ai-small' }, 'Nothing is sent until you ask Forge AI something, and nothing at all while a game is playing. What it answers is only ever read as changes: it never runs.'),
    extra ?? null);

  const stop = onKeysChange(refresh);
  refresh();
  return {
    el,
    dispose: () => { stop(); for (const c of cards) emptyBox(c.key); },
  };
}

/** 🤖 Open the Forge AI sheet (its key boxes are emptied as it closes). Returns a way to close it. */
export function openForgeAi(): () => void {
  // 🔐 the keys screen behind its PIN (ai/keyPin.ts): made the first time, asked for as he chose, or open
  const box = h('div', { class: 'ai-gate', 'data-role': 'ai-gate' });
  let panel: { el: HTMLElement; dispose: () => void } | null = null;
  let stopAsk: (() => void) | null = null;
  let unlocked = false, gone = false;
  const clear = () => { panel?.dispose(); panel = null; stopAsk?.(); stopAsk = null; };
  const showKeys = () => {
    if (gone) return;
    clear();
    unlocked = true;
    const st = pinStatus();
    panel = forgeAiPanel(st === 'no-device' ? h('p', { class: 'ai-small', 'data-role': 'ai-pin-none' }, '🔐 This device won’t keep a PIN or keys (private browsing?): keys are held until PocketForge closes.')
      : pinSettings(() => { clear(); box.replaceChildren(makePinScreen({ first: false, done: showKeys, cancel: showKeys })); }));
    box.replaceChildren(panel.el);
  };
  const decide = () => {
    if (gone) return;
    clear();
    unlocked = false;
    const st = pinStatus();
    if (st === 'unknown') { box.replaceChildren(h('p', { class: 'ai-small' }, 'Opening…')); void pinLoaded.then(decide); return; }
    if (st === 'no-device' || st === 'open') { showKeys(); return; }
    if (st === 'make') { box.replaceChildren(makePinScreen({ first: true, done: showKeys })); return; }
    const ask = askPinScreen({ done: showKeys, erased: decide });
    stopAsk = ask.stop;
    box.replaceChildren(ask.el);
  };
  decide();
  return sheet('🤖 Forge AI', box, { wide: true, onClose: () => { gone = true; clear(); if (unlocked) pinScreenClosed(); } });
}
