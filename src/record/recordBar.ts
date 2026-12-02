// record/recordBar.ts
// ------------------------------------------------------------
// 🎬 SHOW ME WHAT YOU MEAN, on the screen:
//   • THE 🔴 RECORDING BAR while it records -- a pill under the top bar (never on it): the time, of a minute at the
//     most (RECORD_MAX_S, GAME TUNING, said as it starts and on the bar: "0:12 / 1:00"), ■ Stop and ✕ Throw away.
//     It sits under the sheets (they're modal), so it never covers one; a minute up, it stops by itself and says so.
//   • THEN THE SHEET "🎬 What you showed me": what was done, a line each (record/index.ts whatChanged), and what can be
//     made of it -- 🧩 Save as a mechanic (hooks.saveMechanic), 💬 Make it a Say it command (hooks.makeCommand), 🧭 Make
//     it a workflow (hooks.keepWorkflow) -- each with what it would be and what it leaves out; or "🤷 Nothing to make
//     from that" (only copies moved, say), and why. 🔴 Record again, or Done.
// The bar and the sheet never change the game: what's made is the hooks' to do (the editor's: Review changes, undo).
// recordHooks() makes the hooks from the mechanics screens' own (editor/mechanicsUi/hooks.ts), opening the merged
// 🧩 Save as mechanic sheet and the 💬 command editor with the draft.
// Phone first: 430 × 932 upright, 932 × 430 sideways (the sheet's two halves side by side); every control 36 px and
// more, text 13 px and more, inside the safe areas.
// ------------------------------------------------------------
import './record.css';
import type { Project } from '../types';
import type { MechanicDef, MechanicsApi } from '../mechanics/types';
import type { WorkflowDef } from '../workflows/types';
import type { MechanicsUiHooks } from '../editor/mechanicsUi/hooks';
import type { LibraryItem } from '../library/types';
import { h, sheet, toast } from '../ui';
import { MECHANICS } from '../mechanics';
import { valueWords } from '../mechanics/values';
import { openSaveAsMechanic, takenIds } from '../editor/mechanicsUi/saveSheet';
import { freeMechanicId, openCommandEditor } from '../editor/mechanicsUi/commandEditor';
import {
  RECORD_MAX_S, changeLines, startRecording, whatYouShowed,
  type CommandDraft, type MechanicDraft, type Recording, type Showed, type WorkflowDraft,
} from './index';

// ============================================================
// The hooks
// ============================================================
/** 🎬 What the bar and its sheet need from the editor -- and nothing else. */
export interface RecordHooks {
  /** The project being edited (read: a recording never changes it). */
  project(): Project;
  /** The mechanics module (mechanics/index.ts MECHANICS: left out, that one). */
  api?: MechanicsApi;
  /** 🧩 "Save as a mechanic" picked: the lead opens 🧩 Save as mechanic with it (recordHooks does: saveDraftMechanic). */
  saveMechanic(draft: MechanicDraft): void;
  /** 💬 "Make it a Say it command" picked: the command editor, opened on it (recordHooks does: openDraftCommand). */
  makeCommand(draft: CommandDraft): void;
  /** 🧭 "Make it a workflow" picked: keep it (My Library: ForgeLibrary.put('workflow', def, 'mine')). A promise that
   *  fails is said in a toast. */
  keepWorkflow(def: WorkflowDef): void | Promise<unknown>;
  /** Told as it starts and stops recording (the editor may mark its 🎬 button). */
  onState?(recording: boolean): void;
}

/** A free id for a drafted mechanic (mine.<its name>, …-2): My Library's, the game's and its nodes' ids aside. */
async function withFreeId(def: MechanicDef, mx: MechanicsUiHooks): Promise<MechanicDef> {
  let items: LibraryItem[] = [];
  try { items = await mx.list('mechanic'); } catch { items = []; }
  return { ...def, id: freeMechanicId(def.name, takenIds(mx.project(), items)) };
}

/**
 * 🧩 A drafted mechanic, saved the mechanics screens' way: when the save sheet would keep just what was shown
 * (draft.fits: whole new events), 🧩 Save as mechanic opens on those events -- its values found again there, a name,
 * "use it on <node> now"; otherwise (blocks added to events that were there, behaviours, variables) it's kept in My
 * Library as it was drafted, under an id of its own, and the toast says how to use it.
 */
export async function saveDraftMechanic(d: MechanicDraft, mx: MechanicsUiHooks): Promise<void> {
  const p = mx.project();
  const obj = d.sheet ? p.objects.find((o) => o.id === d.sheet!.node) : undefined;
  if (d.fits && obj && d.sheet && d.sheet.at.every((i) => i < obj.events.length)) {
    openSaveAsMechanic(obj, d.sheet.at, mx, { name: d.def.name });
    return;
  }
  const def = await withFreeId(d.def, mx);
  try {
    await mx.keep(def);
    toast(`📚 ${def.icon} ${def.name} kept in My Library`, 3200);
  } catch (e) {
    toast(`It wasn’t kept: ${(e as Error)?.message ?? String(e)}`, 3200);
  }
}
/** 💬 A drafted command, in the 💬 command editor (under an id of its own): its phrase to change, 🧪 TEST, 💾 Save. */
export async function openDraftCommand(d: CommandDraft, mx: MechanicsUiHooks): Promise<void> {
  openCommandEditor(await withFreeId(d.def, mx), mx);
}
/** 🎬 The hooks, made from the mechanics screens' own and a way to keep a workflow (the editor's: My Library). */
export function recordHooks(mx: MechanicsUiHooks, keepWorkflow: (def: WorkflowDef) => void | Promise<unknown>, onState?: (recording: boolean) => void): RecordHooks {
  return {
    project: () => mx.project(),
    api: mx.api,
    saveMechanic: (d) => { void saveDraftMechanic(d, mx); },
    makeCommand: (d) => { void openDraftCommand(d, mx); },
    keepWorkflow,
    ...(onState ? { onState } : {}),
  };
}

// ============================================================
// 🔴 The bar
// ============================================================
/** The recording under way. */
export interface RecordControl {
  readonly recording: Recording;
  /** ■ Stop: the bar goes, and "🎬 What you showed me" opens. */
  stop(): void;
  /** ✕ Throw away: the bar goes; nothing is offered. */
  throwAway(): void;
  /** Look at the clock now (it's looked at twice a second): past the limit it stops by itself. */
  tick(): void;
}
/** How the bar runs (the clock and the limit are for tests). */
export interface RecordOptions {
  /** Seconds at the most (left out: RECORD_MAX_S). */
  maxS?: number;
  /** The time now, ms (left out: Date.now). */
  clock?: () => number;
}

let live: RecordControl | null = null;
/** Is it recording? */
export const isRecording = () => live !== null;
/** The recording under way (null: none). */
export const currentRecording = () => live;

/** 0:42 */
const clockWords = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** 🔴 Start recording: the bar shows until ■ Stop, ✕ Throw away or the limit. One at a time (a second start hands
 *  back the one under way). */
export function startRecordBar(hooks: RecordHooks, opts: RecordOptions = {}): RecordControl {
  if (live) return live;
  const clock = opts.clock ?? (() => Date.now());
  const maxS = Math.max(1, opts.maxS ?? RECORD_MAX_S);
  const rec = startRecording(hooks.project(), clock());
  const seconds = () => Math.max(0, (clock() - rec.startedAt) / 1000);
  const time = h('span', { class: 'rec-time', 'data-role': 'rec-time', 'aria-live': 'off' });
  const draw = (s: number) => { time.textContent = `${clockWords(Math.min(s, maxS))} / ${clockWords(maxS)}`; };
  const bar = h('div', { class: 'rec-bar', role: 'status', 'aria-label': 'Recording', 'data-role': 'rec-bar' },
    h('span', { class: 'rec-dot', 'aria-hidden': 'true' }, '🔴'),
    time,
    h('button', { class: 'rec-btn rec-stop', type: 'button', 'data-role': 'rec-stop', onclick: () => control.stop() }, '■ Stop'),
    h('button', { class: 'rec-btn rec-throw', type: 'button', 'data-role': 'rec-throw', 'aria-label': 'Throw away', title: 'Throw away', onclick: () => control.throwAway() }, '✕'));
  draw(0);
  document.body.appendChild(bar);
  const timer = setInterval(() => control.tick(), 500);
  const end = () => { clearInterval(timer); bar.remove(); live = null; hooks.onState?.(false); };
  const control: RecordControl = {
    recording: rec,
    stop: () => { if (live !== control) return; const s = seconds(); end(); openShowedSheet(rec, hooks, { seconds: s }); },
    throwAway: () => { if (live !== control) return; end(); toast('🗑 Recording thrown away: nothing was changed'); },
    tick: () => {
      if (live !== control) return;
      const s = seconds();
      draw(s);
      if (s >= maxS) { end(); openShowedSheet(rec, hooks, { seconds: maxS, timeUp: true }); }
    },
  };
  live = control;
  hooks.onState?.(true);
  // (a toast doesn't wrap: kept short for a phone held upright)
  toast(`🔴 Recording: ${maxS === 60 ? 'a minute' : clockWords(maxS)} at most · ■ Stop when done`, 3200);
  return control;
}

// ============================================================
// 🎬 What you showed me
// ============================================================
/** A list of things in words: "a, b and c". */
const listWords = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
/** A drafted mechanic's values in words: "Amount 10, Sound pop" (none: ""). */
function valuesLine(def: MechanicDef): string {
  return def.params.slice(0, 5).map((q) => `${q.label.split(' (')[0]} ${valueWords(q, q.default)}`).join(', ') + (def.params.length > 5 ? ', …' : '');
}
/** Notes under an offer (the first few). */
function notesEl(notes: string[], max = 3): HTMLElement | null {
  if (!notes.length) return null;
  return h('ul', { class: 'rec-offer-notes' }, notes.slice(0, max).map((n) => h('li', null, n)), notes.length > max ? h('li', null, `…and ${notes.length - max} more`) : null);
}

/** What each offer says it is (pure: the sheet shows these). */
export interface OfferView { role: string; label: string; what: string; sub: string[]; notes: string[] }
/** 🎬 The offers, in words: what each would be, and what it leaves out (an empty list: nothing to make). */
export function offerViews(s: Showed): OfferView[] {
  const out: OfferView[] = [];
  if (s.mechanic) {
    const m = s.mechanic, d = m.def;
    const n = d.makes.events?.length ?? 0, b = d.makes.behaviours?.length ?? 0, v = (d.makes.vars?.length ?? 0) + (d.makes.globals?.length ?? 0);
    const parts = [...(n ? [`${n} event${n === 1 ? '' : 's'}`] : []), ...(b ? [`${b} behaviour${b === 1 ? '' : 's'}`] : []), ...(v ? [`${v} variable${v === 1 ? '' : 's'}`] : [])];
    const values = valuesLine(d);
    out.push({
      role: 'rec-mechanic', label: '🧩 Save as a mechanic',
      what: `${d.icon} ${d.name} — from ${m.node.name}: ${listWords(parts) || 'nothing yet'}`,
      sub: [
        values ? `Its values, found for you: ${values}` : 'No values found to set each time: it does just what you did.',
        m.fits ? `Opens 🧩 Save as mechanic on ${m.node.name}’s events: name it, pick its values, use it now.` : 'Kept in 📚 My Library just as you showed it; put it on any node with its 🧩 Mechanics card.',
      ],
      notes: m.notes,
    });
  }
  if (s.command) {
    const c = s.command;
    out.push({
      role: 'rec-command', label: '💬 Make it a Say it command',
      what: `“${c.phrase}”`,
      sub: [
        'A guess from what you did: change it in the command editor (🧪 TEST it there).',
        c.editor ? `Said, it does all of it to the node you name (${c.node.name} if you name none).` : 'Said, its blocks go where you are (the node picked, the event open).',
      ],
      notes: c.notes.filter((x) => !/is a guess from what you did|^Said, /.test(x)),
    });
  }
  if (s.workflow) {
    const w = s.workflow.def;
    const asks = w.steps.slice(0, 3).map((q) => q.ask.replace(/\{\{?([A-Za-z_]\w*)\}\}?/g, '…'));
    out.push({
      role: 'rec-workflow', label: '🧭 Make it a workflow',
      what: `${w.icon} ${w.name} — ${w.steps.length ? `${w.steps.length} question${w.steps.length === 1 ? '' : 's'}` : 'no questions'}, ${w.makes.length} part${w.makes.length === 1 ? '' : 's'}`,
      sub: [
        ...(asks.length ? [`It asks: ${asks.join(' · ')}${w.steps.length > 3 ? ' …' : ''}`] : []),
        'Kept in 📚 My Library: the 🧭 Forge Assistant builds it again — on any node, in any game — each answer starting as you did it.',
      ],
      notes: s.workflow.notes,
    });
  }
  return out;
}

/** What the sheet was opened with. */
export interface ShowedInfo {
  /** How long it recorded (s). */
  seconds?: number;
  /** It stopped by itself at the limit. */
  timeUp?: boolean;
}

/**
 * 🎬 "What you showed me": what was done between the recording's start and now, a line each, and what can be made of
 * it (each offer's button closes the sheet and hands its draft to the hooks). Returns close().
 */
export function openShowedSheet(rec: Recording, hooks: RecordHooks, info: ShowedInfo = {}): () => void {
  let showed: Showed;
  try { showed = whatYouShowed(rec, hooks.project(), hooks.api ?? MECHANICS); }
  catch (e) { showed = { changes: [], mechanic: null, command: null, workflow: null, nothing: `What changed couldn’t be read: ${(e as Error)?.message ?? String(e)}` }; }

  // ---- what you did ----
  const { lines, more } = changeLines(showed.changes);
  const did = lines.length
    ? h('div', { class: 'rec-lines', 'data-role': 'rec-lines' },
      lines.map((l) => h('div', { class: `rec-line${/removed|\.off$/.test(l.kind) ? ' gone' : l.kind === 'other' ? ' other' : ''}`, 'data-role': 'rec-line', 'data-kind': l.kind },
        h('span', { class: 'rec-line-icon', 'aria-hidden': 'true' }, l.icon), h('span', { class: 'rec-line-text' }, l.text))),
      more ? h('div', { class: 'rec-line rec-more' }, `…and ${more} more`) : null)
    : h('p', { class: 'rec-note', 'data-role': 'rec-none' }, '🙈 Nothing changed while it recorded.');

  // ---- what can be made of it ----
  const offers = offerViews(showed);
  const pick: Record<string, () => void | Promise<unknown>> = {
    'rec-mechanic': () => { if (showed.mechanic) hooks.saveMechanic(showed.mechanic); },
    'rec-command': () => { if (showed.command) hooks.makeCommand(showed.command); },
    'rec-workflow': async () => {
      const wf: WorkflowDraft | null = showed.workflow;
      if (!wf) return;
      try { await hooks.keepWorkflow(wf.def); toast(`🧭 ${wf.def.name} kept in My Library`, 3000); }
      catch (e) { toast(`It wasn’t kept: ${(e as Error)?.message ?? String(e)}`, 3200); }
    },
  };
  const made = offers.length
    ? h('div', { class: 'rec-offers' }, offers.map((o) => h('div', { class: 'rec-offer', 'data-offer': o.role },
      h('button', { class: 'btn rec-offer-btn', type: 'button', 'data-role': o.role, onclick: () => { close(); void pick[o.role]?.(); } }, o.label),
      h('div', { class: `rec-offer-what${o.role === 'rec-command' ? ' rec-phrase' : ''}` }, o.what),
      o.sub.map((x) => h('p', { class: `rec-note${/a guess/i.test(x) ? ' rec-guess' : ''}` }, x)),
      notesEl(o.notes))))
    : h('div', { class: 'rec-nothing', 'data-role': 'rec-nothing' },
      h('p', { class: 'rec-nothing-head' }, '🤷 Nothing to make from that'),
      h('p', { class: 'rec-note' }, showed.nothing ?? 'Nothing that changed can be made again.'),
      h('p', { class: 'rec-note' }, 'Try making or changing something: an event and its blocks, a behaviour, a variable, a node placed.'));

  const head = info.timeUp
    ? h('p', { class: 'rec-note rec-timeup', 'data-role': 'rec-timeup' }, `⏱ ${clockWords(info.seconds ?? RECORD_MAX_S)} is the most: it stopped by itself.`)
    : h('p', { class: 'rec-note' }, `Recorded for ${clockWords(info.seconds ?? 0)}.${showed.changes.length ? ` ${showed.changes.length} change${showed.changes.length === 1 ? '' : 's'}:` : ''}`);
  const body = h('div', { class: 'rec-sheet', 'data-role': 'rec-sheet' },
    h('div', { class: 'rec-cols' },
      h('div', { class: 'rec-col' }, head, h('div', { class: 'section-title' }, '🎬 What you did'), did),
      h('div', { class: 'rec-col' }, h('div', { class: 'section-title' }, '✨ What I can make of it'), made)),
    h('div', { class: 'rec-buttons' },
      h('button', { class: 'btn', type: 'button', 'data-role': 'rec-again', onclick: () => { close(); startRecordBar(hooks); } }, '🔴 Record again'),
      h('button', { class: 'btn', type: 'button', 'data-role': 'rec-done', onclick: () => close() }, 'Done')));
  const close = sheet('🎬 What you showed me', body, { wide: true });
  return close;
}

