// editor/opsRun.ts
// ------------------------------------------------------------
// 🧾 THE OPERATIONS LAYER IN THE EDITOR. Every way of building that changes the project for the maker -- 🪄 Do it for
// me, 💬 Say it, the 🧭 Forge Assistant, a 🧩 mechanic put on, a 🩺 checker's fix -- hands its changes here as a list
// (ops/types.ts), and gets:
//   • ALL OR NOTHING: the list is tried on a copy first (ops/index.ts); one refused change and nothing happens;
//   • 👀 REVIEW CHANGES when the list is big -- something made, taken away or replaced, or more than a few changes --
//     a sheet saying each change in words, big ones marked, ✓ Apply or Cancel. Small, clear ones are done at once;
//   • ONE UNDO STEP for the whole list: ↶ takes all of it back, and nothing done before it or after it with it.
// ------------------------------------------------------------
import { applyOps, checkOps, needsReview, tryOps, type Made, type Op, type OpLine, type OpsResult } from '../ops';
import type { Instance, Project } from '../types';
import { roomsOf } from '../rooms';
import { h, sheet, toast } from '../ui';
import { beforeChanges, changed, editRoom, state, takeChanges, type ChangeKind } from './state';
import { editorHooks, isUpright } from '../tutorial/hooks';
import './ops.css';

export interface RunOptions {
  /** Who's asking: the sheet's title says it ("💬 Say it", "🧭 Forge Assistant"). */
  by?: string;
  /** 'auto' (the default): looked at when the list is big; 'always'; 'never' (it says what it does elsewhere). */
  review?: 'auto' | 'always' | 'never';
  /** A line over the list in the sheet ("I understood: …"). */
  intro?: string;
  /** What's redrawn after (default 'all'). */
  redraw?: ChangeKind;
  /** Pick the node a change made or named (the last one), so its panels show it. */
  selectMade?: boolean;
  /** No toast once applied (the caller says it its own way). */
  quiet?: boolean;
}

/** 🔍 What a list would do, in words (or the change it's refused at), for the project being edited. Nothing changes. */
export const checkHere = (ops: Op[]): OpsResult => checkOps(state.project, ops, { room: state.roomId });

/** The project as it stood (its text; the pictures and sounds kept as they are): to put back if applying fails. */
function keep(p: Project): () => void {
  const text = JSON.stringify({ ...p, assets: [] });
  return () => {
    const back = JSON.parse(text) as Project;
    back.assets = p.assets;
    state.project = back;
    roomsOf(back);
  };
}

/**
 * ✅ Apply a list now, as ONE undo step (nothing is asked). The result says what happened -- or, refused, what was
 * refused and why, and the project is as it was.
 */
export function applyNow(ops: Op[], opts: RunOptions = {}): OpsResult {
  beforeChanges();
  const putBack = keep(state.project);
  const res = applyOps(state.project, ops, { room: state.roomId });
  if (!res.ok) { putBack(); changed('all'); return res; }
  if (opts.selectMade) pickMade(res.made);
  changed(opts.redraw ?? 'all');
  takeChanges();
  return res;
}

/** The last node a change made or named: picked. */
function pickMade(made: Made[]) {
  const node = [...made].reverse().find((m) => m.kind === 'node');
  if (node && node.kind === 'node' && state.selectedObjectId !== node.id) {
    state.selectedObjectId = node.id;
    state.selectedInstanceId = null;
    state.openBlocks.clear();
  }
}

/**
 * 🧾 Apply a list the way the editor does: checked, looked at first when it's big (👀 Review changes), applied as one
 * undo step. Resolves to the result once applied -- or null when it was refused or cancelled (nothing changed).
 */
export function runOps(ops: Op[], opts: RunOptions = {}): Promise<OpsResult | null> {
  const tried = checkHere(ops);
  if (!tried.ok) { refusedSheet(tried, opts); return Promise.resolve(null); }
  if (!tried.lines.length) { if (!opts.quiet) toast('Nothing to change: it’s like that already'); return Promise.resolve(tried); }
  const review = opts.review ?? 'auto';
  if (review === 'always' || (review === 'auto' && needsReview(tried))) {
    return new Promise((resolve) => reviewSheet(tried, opts, (yes) => {
      if (!yes) { resolve(null); return; }
      const res = applyNow(ops, opts);
      if (!res.ok) { refusedSheet(res, opts); resolve(null); return; }
      if (!opts.quiet) toast(doneWords(res.lines));
      resolve(res);
    }, ops));
  }
  const res = applyNow(ops, opts);
  if (!res.ok) { refusedSheet(res, opts); return Promise.resolve(null); }
  if (!opts.quiet) toast(doneWords(res.lines));
  return Promise.resolve(res);
}

/** "✓ Coin: new event When touching Ship" / "✓ 6 changes made". */
export function doneWords(lines: OpLine[]): string {
  if (lines.length === 1) return `✓ ${lines[0].icon} ${lines[0].text}  ·  ↶ to undo`;
  return `✓ ${lines.length} changes made  ·  ↶ to undo`;
}

/** One line of changes, as the sheet shows it. */
export function opLineEl(l: OpLine): HTMLElement {
  return h('li', { class: 'ops-line' + (l.size === 'big' ? ' big' : '') },
    h('span', { class: 'ops-icon' }, l.icon),
    h('span', { class: 'ops-text' }, l.text),
    l.size === 'big' && h('span', { class: 'ops-tag' }, 'new / removed'));
}

/** 👀 Review changes: each change in words, the big ones marked; ✓ Apply or Cancel -- or 👻 see it in the room first. */
function reviewSheet(res: Extract<OpsResult, { ok: true }>, opts: RunOptions, answer: (yes: boolean) => void, ops?: Op[]) {
  let said = false, ghosting = false;
  const say = (yes: boolean) => { if (said) return; said = true; close(); answer(yes); };
  const big = res.lines.filter((l) => l.size === 'big').length;
  const marks = ops ? ghostMarks(ops) : null;
  const body = h('div', { class: 'ops-review' },
    opts.intro && h('p', { class: 'ops-intro' }, opts.intro),
    h('p', { class: 'hint' }, `${res.lines.length} change${res.lines.length === 1 ? '' : 's'}${big ? ` · ${big} make${big === 1 ? 's' : ''} or remove${big === 1 ? 's' : ''} something` : ''} · all of it is one ↶ undo`),
    h('ul', { class: 'ops-list' }, res.lines.map(opLineEl)),
    h('div', { class: 'ops-buttons' },
      marks && h('button', { class: 'btn ops-ghost', type: 'button', 'data-role': 'ops-ghost', onclick: () => {
        // (👻 the sheet steps aside; the bar over the room applies it, cancels it, or brings the list back)
        ghosting = true; close();
        ghostBar(marks, res, opts, (what) => { if (what === 'list') reviewSheet(res, opts, answer, ops); else answer(what === 'apply'); });
      } }, '👻 See it'),
      h('button', { class: 'btn', type: 'button', onclick: () => say(false) }, 'Cancel'),
      h('button', { class: 'btn ops-apply', type: 'button', 'data-role': 'ops-apply', onclick: () => say(true) }, `✓ Apply ${res.lines.length === 1 ? 'it' : `all ${res.lines.length}`}`)));
  const close = sheet(`👀 Review changes${opts.by ? ` · ${opts.by}` : ''}`, body, { onClose: () => { if (!said && !ghosting) { said = true; answer(false); } } });
}

/** What a ghost preview marks in the room being edited: the project as the changes leave it, its new copies, the
 *  copies that would go, and the nodes whose look changes. null: nothing to see in the room. */
function ghostMarks(ops: Op[]): NonNullable<typeof state.ghost> | null {
  const t = tryOps(state.project, ops, { room: state.roomId });
  if (!t.project) return null;
  const room = editRoom();
  const after = roomsOf(t.project).find((r) => r.id === room.id);
  if (!after) return null;
  const before = new Set(room.scene.map((i) => i.id)), now = new Set(after.scene.map((i) => i.id));
  const fresh = new Set(after.scene.filter((i) => !before.has(i.id)).map((i) => i.id));
  const gone: Instance[] = room.scene.filter((i) => !now.has(i.id));
  const placed = new Set(after.scene.map((i) => i.objectId));
  const changedLooks = new Set(t.project.objects.filter((o) => {
    if (!placed.has(o.id)) return false;
    const was = state.project.objects.find((x) => x.id === o.id);
    return !!was && JSON.stringify(was.sprite) !== JSON.stringify(o.sprite);
  }).map((o) => o.id));
  if (!fresh.size && !gone.length && !changedLooks.size) return null;
  return { project: t.project, fresh, gone, changed: changedLooks };
}

/** 👻 The changes drawn in the room, with a bar over it: ‹ the list again · Cancel · ✓ Apply. */
function ghostBar(marks: NonNullable<typeof state.ghost>, res: Extract<OpsResult, { ok: true }>, opts: RunOptions, done: (what: 'apply' | 'cancel' | 'list') => void) {
  state.ghost = marks;
  if (isUpright()) editorHooks.showTab('room');
  changed('scene');
  const end = (what: 'apply' | 'cancel' | 'list') => { state.ghost = null; bar.remove(); changed('scene'); done(what); };
  const n = marks.fresh.size, g = marks.gone.length, c = marks.changed.size;
  const bar = h('div', { class: 'ghost-bar', 'data-role': 'ghost-bar' },
    h('div', { class: 'ghost-say' }, h('b', null, '👻 Preview'), h('span', null, [n && `✨ ${n} new`, g && `✕ ${g} gone`, c && `✏️ ${c} changed`].filter(Boolean).join(' · ') + (opts.by ? ` · ${opts.by}` : ''))),
    h('div', { class: 'ghost-btns' },
      h('button', { class: 'btn', type: 'button', onclick: () => end('list') }, `‹ ${res.lines.length} change${res.lines.length === 1 ? '' : 's'}`),
      h('button', { class: 'btn', type: 'button', onclick: () => end('cancel') }, 'Cancel'),
      h('button', { class: 'btn ops-apply', type: 'button', 'data-role': 'ghost-apply', onclick: () => end('apply') }, '✓ Apply')));
  document.body.appendChild(bar);
}

/** ✋ Refused: which change, and why -- and that nothing was changed. */
function refusedSheet(res: Extract<OpsResult, { ok: false }>, opts: RunOptions) {
  const body = h('div', { class: 'ops-review' },
    h('p', { class: 'ops-problem' }, `✋ ${res.problem}`),
    h('p', { class: 'hint' }, `Nothing was changed${res.lines.length ? ' -- not even the changes before it:' : '.'}`),
    res.lines.length > 0 && h('ul', { class: 'ops-list done-not' }, res.lines.map(opLineEl)),
    h('div', { class: 'ops-buttons' }, h('button', { class: 'btn', type: 'button', onclick: () => close() }, 'OK')));
  const close = sheet(`✋ Can’t do that${opts.by ? ` · ${opts.by}` : ''}`, body);
}
