// editor/mechanicsUi/mechanicsCard.ts
// ------------------------------------------------------------
// 🧩 A NODE'S MECHANICS CARD (the 🔷 Node tab, beside 🧲 Behaviours): each mechanic put on the node, as the
// Behaviours card shows a behaviour -- folded to a line, opened to its parts:
//   🔗 LINKED   it stays the mechanic's: its values, the node's own over the mechanic's (grey when it's the
//              mechanic's own, ↺ back to it), 📌 the version it's pinned to and ⬆ Update when the game -- or My
//              Library -- keeps a newer one, ⇄ Turn into events, 🗑 Take off;
//   📋 COPIED   its events are the node's own: where they are, ✏️ Change its values (its events made again, said in
//              Review changes), 🔓 Forget it was a mechanic (the events stay, just events), 🗑 Take off;
// and ＋ Use a mechanic (hooks.pickMechanic, then copied or linked). Every button is a change of the operations layer
// (mechanic.set / .update / .remove / .use) run through hooks.runOps: checked, looked at when big, one ↶ undo step.
//
// The card is two layers: VIEW MODELS (useViews, the ops each button makes -- pure, tested without a page) and the
// card drawn from them. Also here, shared by the other two screens: what each kind of value is called, and the box
// a value is typed or picked in (valueBox).
//
// Built for a phone held upright (430 px wide) or sideways (932 × 430): every button at least 36 px tall, text 13 px
// and up, nothing that needs a mouse hovering over it.
// ------------------------------------------------------------
import './mechanicsUi.css';
import type { ObjectDef, Project } from '../../types';
import type { NodeRef, Op, OpLine, ParamValue } from '../../ops/types';
import type { LibraryItem } from '../../library/types';
import type { MechanicDef, MechanicParam, MechanicParamKind, MechanicUse, MechanicsApi } from '../../mechanics/types';
import type { MechanicsUiHooks } from './hooks';
import { h, sheet, toast } from '../../ui';
import { isOpen, setOpen } from '../folds';
import { roomsOf } from '../../rooms';
import { keptDef, keptVersions, mechanicUses, taggedAt, updateFor } from '../../mechanics/uses';
import { labelOf, paramsOf, sameValue, takeValue, valuesOf, valueWords } from '../../mechanics/values';
import { openCommandEditor, phrasesOf } from './commandEditor';

// ============================================================
// 🏷️ What each kind of value is (shared by the three screens)
// ============================================================
/** Each kind of value: its icon, its name, and how Say it reads it in a command's {slot}. */
export const PARAM_KIND_WORDS: Record<MechanicParamKind, { icon: string; words: string; reads: string }> = {
  number: { icon: '🔢', words: 'number', reads: 'a number (25, half, random(1, 5))' },
  text: { icon: '🔤', words: 'words', reads: 'words (game over, “hello there”)' },
  bool: { icon: '🔘', words: 'on / off', reads: 'on or off' },
  choice: { icon: '☰', words: 'choice', reads: 'one of its choices' },
  node: { icon: '🔷', words: 'node', reads: 'a node’s name (Rock, the big rock)' },
  var: { icon: '📦', words: 'variable', reads: 'a variable’s name (hp, score)' },
  sound: { icon: '🔊', words: 'sound', reads: 'one of the game’s sounds' },
  room: { icon: '🚪', words: 'room', reads: 'one of the game’s rooms' },
  key: { icon: '⌨️', words: 'key', reads: 'a key (space, left, a)' },
  color: { icon: '🎨', words: 'colour', reads: 'a colour (red, #ff0000)' },
  table: { icon: '🎲', words: 'random table', reads: 'one of the game’s 🎲 random tables' },
  emoji: { icon: '😀', words: 'emoji', reads: 'an emoji' },
};
/** A kind in words, with its icon: "🔢 number" (one this PocketForge doesn't know: as it's written). */
export const kindWords = (kind: string) => { const k = PARAM_KIND_WORDS[kind as MechanicParamKind]; return k ? `${k.icon} ${k.words}` : `❓ ${kind}`; };

// ============================================================
// 🧮 The card's view model
// ============================================================
/** One value of a use, as the card shows it. */
export interface ValueRow {
  param: MechanicParam;
  key: string;
  label: string;
  /** What the use has: its own value, or (inherited) the mechanic's. */
  value: ParamValue;
  /** The mechanic's own value (its default, at the version the use is on). */
  inherited: ParamValue;
  /** Set on this node (shown as its own, with ↺ back to the mechanic's); false: inherited (grey). */
  own: boolean;
  /** The value in words ("on", "(blank)", a choice's words). */
  words: string;
  inheritedWords: string;
}

/** One use on the node, as the card shows it. */
export interface UseView {
  use: MechanicUse;
  /** Its definition as the game keeps it, at the use's version (null: the game doesn't keep that version). */
  def: MechanicDef | null;
  /** The use in a line (MechanicsApi.useWords): "🧩 Heal over time · 5 every 2 s (linked, v2)". */
  line: OpLine;
  /** "💚 Heal over time" (or the mechanic's id, when the game doesn't keep it). */
  title: string;
  how: 'linked' | 'copied';
  off: boolean;
  /** The version it's on. */
  pinned: number;
  /** ⬆ A newer version the game keeps (null: none). */
  newer: MechanicDef | null;
  /** Its values, in the mechanic's order (none when the game doesn't keep its version). */
  values: ValueRow[];
  /** Copied: its events in the node (how many, and the group they're in -- null: none, or several). */
  events: { count: number; group: string | null };
  /** The game doesn't keep the version it's on (it makes nothing; it can be taken off, or updated to `newest`). */
  missing: boolean;
  /** The newest version the game keeps (null: none at all). */
  newest: MechanicDef | null;
}

/** A use's values: each the node's own or the mechanic's. */
export function valueRows(def: MechanicDef, use: MechanicUse): ValueRow[] {
  const values = valuesOf(def, use.params);
  const given = use.params && typeof use.params === 'object' ? use.params : {};
  return paramsOf(def).map((q) => {
    const has = Object.prototype.hasOwnProperty.call(given, q.key) && given[q.key] !== undefined && takeValue(q, given[q.key]).ok;
    const own = has && !sameValue(values[q.key], q.default);
    return {
      param: q, key: q.key, label: labelOf(q), value: values[q.key], inherited: q.default, own,
      words: valueWords(q, values[q.key]), inheritedWords: valueWords(q, q.default),
    };
  });
}

/** 🧩 Every use on a node, as the card shows them, in the order they were put on. */
export function useViews(p: Project, obj: ObjectDef, api: MechanicsApi): UseView[] {
  return mechanicUses(obj).map((use) => {
    const def = keptDef(p, use.mechanic, use.version);
    const newest = keptDef(p, use.mechanic);
    const at = use.linked ? [] : taggedAt(obj, use.id);
    const groups = [...new Set(at.map((i) => obj.events[i].group ?? ''))];
    return {
      use, def, line: api.useWords(use, def),
      title: def ? `${def.icon && def.icon !== '🧩' ? `${def.icon} ` : ''}${def.name}` : (newest ? `${newest.icon && newest.icon !== '🧩' ? `${newest.icon} ` : ''}${newest.name}` : use.mechanic),
      how: use.linked ? 'linked' : 'copied', off: !!use.off, pinned: use.version,
      newer: updateFor(p, use),
      values: def ? valueRows(def, use) : [],
      events: { count: at.length, group: groups.length === 1 && groups[0] ? groups[0] : null },
      missing: !def, newest,
    };
  });
}

/** A use folded to a line: its values in words ("5 every 2 s"), from MechanicsApi.useWords' line. */
export function foldedWords(v: UseView): string {
  const t = v.line.text;
  const dot = t.indexOf(' · ');
  const tail = dot >= 0 ? t.slice(dot + 3) : '';
  return tail.replace(/\s*\((linked|copied), v\d+\)$/, '').trim();
}

/** 📚 A newer version of a use's mechanic in My Library than the game keeps (null: none) -- offered as an update. */
export function libraryNewer(items: LibraryItem[], p: Project, use: MechanicUse): MechanicDef | null {
  const inGame = Math.max(use.version, ...keptVersions(p, use.mechanic).map((d) => d.version));
  let best: LibraryItem | null = null;
  for (const it of items) {
    if (it.kind !== 'mechanic' || it.id !== use.mechanic || !(it.version > inGame)) continue;
    if (!best || it.version > best.version) best = it;
  }
  return best ? (best.data as MechanicDef) : null;
}

/** Whether a node has a use of a mechanic already (a second one isn't made: mechanic.use sets the one there). */
export const hasUseOf = (obj: ObjectDef, mechanicId: string) => mechanicUses(obj).some((u) => u.mechanic === mechanicId);

// ------------------------------------------------------------
// The changes each button makes
// ------------------------------------------------------------
const nodeRef = (obj: ObjectDef): NodeRef => ({ id: obj.id });

/** The changes behind the card's buttons (each a list, for hooks.runOps). */
export const CARD_OPS = {
  /** A value of the node's own (or several): mechanic.set. Linked, just its values; copied, its events made again. */
  set: (obj: ObjectDef, use: MechanicUse, values: Record<string, ParamValue>): Op[] =>
    [{ op: 'mechanic.set', node: nodeRef(obj), use: use.id, params: values }],
  /** ↺ Back to the mechanic's own value: set to the default, which mechanic.set drops ("reset to inherited"). */
  reset: (obj: ObjectDef, use: MechanicUse, param: MechanicParam): Op[] =>
    [{ op: 'mechanic.set', node: nodeRef(obj), use: use.id, params: { [param.key]: param.default } }],
  /** ⬆ Moved to a newer version the game keeps (its newest, none given). */
  update: (obj: ObjectDef, use: MechanicUse, version?: number): Op[] =>
    [{ op: 'mechanic.update', node: nodeRef(obj), use: use.id, ...(version !== undefined ? { version } : {}) }],
  /** ⬆ Moved to a newer version from My Library: the game keeps it first (mechanic.use on the node with the newer
   *  definition sets nothing but keeps it), then the use is moved to it -- one list, one ↶ undo. */
  updateFromLibrary: (obj: ObjectDef, use: MechanicUse, def: MechanicDef): Op[] => [
    { op: 'mechanic.use', node: nodeRef(obj), mechanic: def },
    { op: 'mechanic.update', node: nodeRef(obj), use: use.id, version: def.version },
  ],
  /** ⇄ Turn into events (linked) / 🔓 Forget it was a mechanic (copied): taken off, its events kept as the node's own. */
  keepEvents: (obj: ObjectDef, use: MechanicUse): Op[] => [{ op: 'mechanic.remove', node: nodeRef(obj), use: use.id, keep: true }],
  /** 🗑 Take off: the use and what it made (its events, and the variables and behaviours it added). */
  takeOff: (obj: ObjectDef, use: MechanicUse): Op[] => [{ op: 'mechanic.remove', node: nodeRef(obj), use: use.id }],
  /** ＋ Use a mechanic: put on, copied (the default) or linked. */
  use: (obj: ObjectDef, def: MechanicDef, linked: boolean): Op[] => [{ op: 'mechanic.use', node: nodeRef(obj), mechanic: def, linked }],
};

/** The values a ✏️ Change its values sheet changes (those that differ from what the use has now). */
export function changedValues(rows: ValueRow[], draft: Record<string, ParamValue>): Record<string, ParamValue> {
  const out: Record<string, ParamValue> = {};
  for (const r of rows) if (draft[r.key] !== undefined && !sameValue(draft[r.key], r.value)) out[r.key] = draft[r.key];
  return out;
}

// ============================================================
// 🎛 A value's box (shared: the card, Change its values, the command editor's defaults)
// ============================================================
/** The names a value of this kind can be picked from in the game (null: it's typed). */
export function namesFor(kind: MechanicParamKind, p: Project): string[] | null {
  switch (kind) {
    case 'node': return p.objects.map((o) => o.name);
    case 'sound': return (p.assets ?? []).filter((a) => typeof a.mime === 'string' && a.mime.startsWith('audio/')).map((a) => a.name);
    case 'room': return roomsOf(p).map((r) => r.name);
    case 'table': return (p.tables ?? []).map((t) => t.name);
    default: return null;
  }
}
/** What a blank box means, by kind. */
const BLANK: Partial<Record<MechanicParamKind, string>> = { node: '(blank: me / anything)', sound: '(none)', room: '(none)', table: '(none)' };

/**
 * The box a value is typed or picked in, by its kind: a switch (on / off), a choice's options, the game's nodes /
 * sounds / rooms / tables, a colour, or words / a number typed. `set` is told the value as typed (a number box's text,
 * a switch's true / false) once the box is left or picked -- never on every key, so a phone's keyboard stays up.
 */
export function valueBox(q: MechanicParam, value: ParamValue, p: Project, set: (v: ParamValue) => void, opts: { inherited?: boolean; role?: string } = {}): HTMLElement {
  const role = opts.role ?? 'mx-value';
  const cls = opts.inherited ? 'mx-box mx-inherited' : 'mx-box';
  if (q.kind === 'bool') {
    return h('label', { class: 'mx-check' },
      h('input', { type: 'checkbox', checked: value === true || value === 'true', 'data-role': role, 'data-key': q.key, 'aria-label': labelOf(q), onchange: (e: Event) => set((e.target as HTMLInputElement).checked) }),
      h('span', { class: opts.inherited ? 'mx-dim' : '' }, value === true || value === 'true' ? 'on' : 'off'));
  }
  if (q.kind === 'choice') {
    return h('select', { class: cls, 'data-role': role, 'data-key': q.key, 'aria-label': labelOf(q), onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
      (q.options ?? []).map(([v, words]) => h('option', { value: v, selected: v === String(value) }, words)));
  }
  const names = namesFor(q.kind, p);
  if (names) {
    const v = String(value ?? '');
    return h('select', { class: cls, 'data-role': role, 'data-key': q.key, 'aria-label': labelOf(q), onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
      h('option', { value: '', selected: v === '' }, BLANK[q.kind] ?? '(blank)'),
      names.map((n) => h('option', { value: n, selected: n === v }, n)),
      // (a name the game hasn't now -- renamed, deleted, or from another game -- is kept, and shown)
      v && !names.includes(v) && h('option', { value: v, selected: true }, `${v} (not in this game)`));
  }
  if (q.kind === 'color' && /^#[0-9a-f]{6}$/i.test(String(value))) {
    return h('input', { type: 'color', class: cls, value: String(value), 'data-role': role, 'data-key': q.key, 'aria-label': labelOf(q), onchange: (e: Event) => set((e.target as HTMLInputElement).value) });
  }
  const isNum = q.kind === 'number';
  return h('input', {
    type: isNum ? 'number' : 'text', class: cls + (q.kind === 'var' || q.kind === 'key' ? ' mono' : ''), value: value === undefined ? '' : String(value),
    step: isNum ? 'any' : undefined, min: isNum && q.min !== undefined ? String(q.min) : undefined, max: isNum && q.max !== undefined ? String(q.max) : undefined,
    // (a phone's decimal pad has no minus: only where it can't be below 0)
    inputmode: isNum && q.min !== undefined && q.min >= 0 ? 'decimal' : undefined,
    spellcheck: false, autocapitalize: 'off', autocorrect: 'off', 'data-role': role, 'data-key': q.key, 'aria-label': labelOf(q),
    onchange: (e: Event) => set((e.target as HTMLInputElement).value),
  });
}

/** A labelled row (the inspector's own .field look). */
export function fieldRow(label: string, input: HTMLElement, extra?: HTMLElement | null): HTMLElement {
  return h('div', { class: 'mx-field' }, h('span', { class: 'mx-label' }, label), h('div', { class: 'mx-field-box' }, input, extra ?? null));
}

// ============================================================
// 🧩 The card
// ============================================================
const BY = '🧩 Mechanics';

/** 🧩 The card: the node's mechanics, and ＋ Use a mechanic. */
export function mechanicsCard(obj: ObjectDef, hooks: MechanicsUiHooks): HTMLElement {
  const p = hooks.project();
  const views = useViews(p, obj, hooks.api);
  const card = h('div', { class: 'card mx-card', 'data-role': 'mx-card' },
    h('div', { class: 'section-title' }, '🧩 Mechanics'),
    !views.length && h('p', { class: 'mx-note' }, 'Pieces of a game kept to use again — “heal over time”, “shoot at the nearest enemy”. Copied, their events become this node’s own; linked, they stay the mechanic’s, with this node’s own values, and an update is offered when there’s a newer one. Save one from an event group’s ⋯ menu.'),
    views.map((v) => useItem(obj, v, hooks)),
    h('button', { class: 'btn small mx-add', type: 'button', 'data-role': 'mx-use', onclick: () => void useMechanic(obj, hooks) }, '＋ Use a mechanic'),
  );
  // 📚 newer versions in My Library (looked up once the card is drawn: the card never waits for the library)
  if (views.some((v) => v.how === 'linked')) void offerLibraryUpdates(card, obj, views, hooks);
  return card;
}

/** One use on the node. */
function useItem(obj: ObjectDef, v: UseView, hooks: MechanicsUiHooks): HTMLElement {
  const key = `${obj.id}:mx:${v.use.id}`;
  const open = isOpen(key, true);
  const toggle = () => { setOpen(key, !open); hooks.changed('inspector'); };
  const sum = foldedWords(v);
  const run = (ops: Op[], intro?: string, review?: 'always') => hooks.runOps(ops, { by: BY, ...(intro ? { intro } : {}), ...(review ? { review } : {}) });
  const body: (HTMLElement | false | null)[] = [];
  if (open) {
    if (v.def?.what) body.push(h('p', { class: 'mx-note mx-what' }, v.def.what));
    if (v.missing) {
      body.push(h('p', { class: 'mx-note mx-warn' }, `⚠️ This game doesn’t keep v${v.pinned} of it any more (taken out, or made with a newer PocketForge): ${v.how === 'linked' ? 'it makes nothing in the game.' : 'its events are still there, as they were.'}`));
      if (v.newest && v.newest.version !== v.pinned) body.push(h('div', { class: 'mx-version' },
        h('button', { class: 'btn small mx-update', type: 'button', 'data-role': 'mx-update', onclick: () => void run(CARD_OPS.update(obj, v.use, v.newest!.version)) }, `⬆ Update to v${v.newest.version}`)));
    } else if (v.how === 'linked') {
      body.push(h('div', { class: 'mx-version', 'data-role': 'mx-version' },
        h('span', { class: 'mx-pin' }, `📌 Pinned to v${v.pinned}`),
        v.newer && h('button', { class: 'btn small mx-update', type: 'button', 'data-role': 'mx-update', 'aria-label': `Update to version ${v.newer.version}`, onclick: () => void run(CARD_OPS.update(obj, v.use, v.newer!.version)) }, `⬆ Update to v${v.newer.version}`),
        h('span', { class: 'mx-lib-newer', 'data-use': v.use.id })));
      body.push(v.values.length
        ? h('div', { class: 'mx-values' }, v.values.map((r) => linkedValueRow(obj, v, r, hooks)))
        : h('p', { class: 'mx-note' }, 'It has no values to set: it always does the same thing.'));
    } else {
      const where = v.events.count
        ? `📋 Copied: its ${v.events.count === 1 ? 'event is' : `${v.events.count} events are`} ${obj.name}’s own${v.events.group ? `, in 🗂 ${v.events.group}` : ''} — change them as you like.`
        : `📋 Copied: none of its events are left in ${obj.name} (taken out, or moved).`;
      body.push(h('p', { class: 'mx-note mx-where' }, where,
        hooks.showEvents && v.events.group && h('button', { class: 'btn small mx-show', type: 'button', 'data-role': 'mx-show-events', onclick: () => hooks.showEvents!(obj, v.events.group!) }, '👁 Show them')));
      if (v.values.length) body.push(h('p', { class: 'mx-note mx-values-said' }, `Its values: ${v.values.map((r) => `${r.label} ${r.words}`).join(' · ')}`));
    }
    body.push(h('div', { class: 'mx-tools' },
      !v.missing && v.how === 'copied' && v.values.length > 0 && h('button', { class: 'btn small', type: 'button', 'data-role': 'mx-change-values', onclick: () => openChangeValues(obj, v, hooks) }, '✏️ Change its values'),
      v.how === 'copied' && h('button', { class: 'btn small', type: 'button', 'data-role': 'mx-forget', onclick: () => void run(CARD_OPS.keepEvents(obj, v.use)) }, '🔓 Forget it was a mechanic'),
      v.how === 'linked' && !v.missing && h('button', { class: 'btn small', type: 'button', 'data-role': 'mx-turn-into-events', onclick: () => void run(CARD_OPS.keepEvents(obj, v.use), `Its events are put in ${obj.name}’s own (in a group named after it), and the mechanic is taken off: then you can read and change anything in them.`) }, '⇄ Turn into events'),
      // 💬 its own Say it command (made, or changed): the command editor
      !v.missing && v.def && h('button', { class: 'btn small', type: 'button', 'data-role': 'mx-command', onclick: () => { openCommandEditor(v.def!, hooks); } }, phrasesOf(v.def).length ? '💬 Its Say it command' : '💬 Make it a Say it command'),
      h('button', { class: 'btn small danger', type: 'button', 'data-role': 'mx-take-off', 'aria-label': `Take off ${v.title}`, onclick: () => void run(CARD_OPS.takeOff(obj, v.use)) }, '🗑 Take off')));
  }
  return h('div', { class: 'mx-item' + (open ? '' : ' folded') + (v.off ? ' off' : '') + (v.missing ? ' missing' : ''), 'data-use': v.use.id, 'data-mechanic': v.use.mechanic },
    h('div', { class: 'mx-head' },
      h('button', { class: 'icon-btn fold-chev mx-chev', type: 'button', 'data-role': 'mx-fold', 'aria-expanded': String(open), 'aria-label': open ? `Fold ${v.title}` : `Open ${v.title}`, onclick: toggle }, '▸'),
      h('button', { class: 'mx-name', type: 'button', 'data-role': 'mx-open', onclick: toggle },
        h('span', null, v.title), !open && sum && h('span', { class: 'mx-sum' }, sum)),
      h('span', { class: `mx-tag ${v.how}` }, v.how === 'linked' ? `🔗 v${v.pinned}` : '📋 copied'),
      v.off && h('span', { class: 'off-tag' }, 'OFF')),
    open && h('div', { class: 'mx-body' }, body));
}

/** A linked use's value: the node's own (↺ back to the mechanic's), or the mechanic's (grey). */
function linkedValueRow(obj: ObjectDef, v: UseView, r: ValueRow, hooks: MechanicsUiHooks): HTMLElement {
  const set = (raw: ParamValue) => {
    const t = takeValue(r.param, raw);
    if (!t.ok) { toast(`✋ ${t.problem}`); hooks.changed('inspector'); return; }
    if (sameValue(t.value, r.value)) return;
    void hooks.runOps(CARD_OPS.set(obj, v.use, { [r.key]: t.value }), { by: BY });
  };
  const box = valueBox(r.param, r.value, hooks.project(), set, { inherited: !r.own });
  return h('div', { class: 'mx-value' + (r.own ? ' own' : ' inherited'), 'data-key': r.key },
    fieldRow(r.label, box, r.own
      ? h('button', { class: 'icon-btn mx-reset', type: 'button', 'data-role': 'mx-reset', 'data-key': r.key, title: `Back to the mechanic’s own: ${r.inheritedWords}`, 'aria-label': `${r.label}: back to the mechanic’s own value (${r.inheritedWords})`, onclick: () => void hooks.runOps(CARD_OPS.reset(obj, v.use, r.param), { by: BY }) }, '↺')
      : h('span', { class: 'mx-from', title: 'The mechanic’s own value: change it to give this node its own' }, '🧩 default')));
}

/** ✏️ Change its values (a copied use): each value's box, then its events made again with them. */
function openChangeValues(obj: ObjectDef, v: UseView, hooks: MechanicsUiHooks) {
  const draft: Record<string, ParamValue> = {};
  for (const r of v.values) draft[r.key] = r.value;
  /** The values typed that can't be (each one's problem), by key. */
  const bad = new Map<string, string>();
  const problem = h('p', { class: 'mx-problem', hidden: true, 'data-role': 'mx-change-problem' });
  const sayBad = () => { problem.hidden = !bad.size; problem.textContent = bad.size ? `✋ ${[...bad.values()].join(' ')}` : ''; };
  const p = hooks.project();
  const rows = v.values.map((r) => fieldRow(r.label, valueBox(r.param, r.value, p, (raw) => {
    const t = takeValue(r.param, raw);
    if (!t.ok) bad.set(r.key, t.problem);
    else { bad.delete(r.key); draft[r.key] = t.value; }
    sayBad();
  }, { role: 'mx-change-value' })));
  const close = sheet(`✏️ ${v.title}: its values`, h('div', { class: 'mx-sheet' },
    h('p', { class: 'mx-note' }, `Its ${v.events.count === 1 ? 'event is' : `${v.events.count} events are`} made again with these values, where ${v.events.count === 1 ? 'it is' : 'they are'} in ${obj.name}. A change you made to ${v.events.count === 1 ? 'it' : 'them'} is replaced too — 👀 Review changes says so first.`),
    rows, problem,
    h('div', { class: 'mx-buttons' },
      h('button', { class: 'btn', type: 'button', 'data-role': 'mx-cancel', onclick: () => close() }, 'Cancel'),
      h('button', { class: 'btn mx-go', type: 'button', 'data-role': 'mx-change-go', onclick: () => {
        if (bad.size) return;
        const changes = changedValues(v.values, draft);
        if (!Object.keys(changes).length) { close(); toast('Nothing changed: its values are as they were'); return; }
        close();
        void hooks.runOps(CARD_OPS.set(obj, v.use, changes), { by: BY, intro: `${v.title}: its events made again with the new values.`, review: 'always' });
      } }, '✓ Make its events again'))));
}

/** 📚 Newer versions in My Library than the game keeps, offered on each linked use (put in its place on the card). */
async function offerLibraryUpdates(card: HTMLElement, obj: ObjectDef, views: UseView[], hooks: MechanicsUiHooks) {
  let items: LibraryItem[];
  try { items = await hooks.list('mechanic'); } catch { return; }
  const p = hooks.project();
  for (const v of views) {
    if (v.how !== 'linked' || v.missing) continue;
    const lib = libraryNewer(items, p, v.use);
    if (!lib) continue;
    const spot = findByData(card, 'mx-lib-newer', v.use.id);
    if (!spot) continue;
    spot.append(h('button', {
      class: 'btn small mx-update', type: 'button', 'data-role': 'mx-update-library', 'aria-label': `Update to version ${lib.version} from My Library`,
      onclick: () => void hooks.runOps(CARD_OPS.updateFromLibrary(obj, v.use, lib), { by: BY, intro: `📚 v${lib.version} of ${lib.name} comes from My Library: the game keeps it, and ${obj.name}’s use moves to it.` }),
    }, `📚 ⬆ Update to v${lib.version}`));
  }
}
/** An element under `root` with this class and data-use (the card keeps no other way to find it again). */
function findByData(root: Node, cls: string, use: string): HTMLElement | null {
  const el = root as HTMLElement;
  if (el.className && String(el.className).split(/\s+/).includes(cls) && el.getAttribute?.('data-use') === use) return el;
  for (const c of Array.from(root.childNodes ?? [])) { const got = findByData(c, cls, use); if (got) return got; }
  return null;
}

/** ＋ Use a mechanic: picked (hooks.pickMechanic), then copied or linked. */
async function useMechanic(obj: ObjectDef, hooks: MechanicsUiHooks) {
  const def = await hooks.pickMechanic();
  if (!def) return;
  if (hasUseOf(obj, def.id)) { toast(`${obj.name} has ${def.name} already: change its values in its card`); return; }
  const linked = await askHow(obj, def);
  if (linked === null) return;
  await hooks.runOps(CARD_OPS.use(obj, def, linked), { by: BY });
}

/** Copied or linked? (null: neither -- closed). */
export function askHow(obj: ObjectDef, def: MechanicDef): Promise<boolean | null> {
  return new Promise((resolve) => {
    let said = false;
    const say = (v: boolean | null) => { if (said) return; said = true; close(); resolve(v); };
    const close = sheet(`🧩 ${def.icon && def.icon !== '🧩' ? `${def.icon} ` : ''}${def.name} on ${obj.name}`, h('div', { class: 'mx-sheet mx-how' },
      def.what && h('p', { class: 'mx-note' }, def.what),
      h('button', { class: 'pick mx-how-pick', type: 'button', 'data-role': 'mx-how-copied', onclick: () => say(false) },
        h('b', null, '📋 Copied'), h('span', null, `Its events become ${obj.name}’s own, to read and change. The usual way.`)),
      h('button', { class: 'pick mx-how-pick', type: 'button', 'data-role': 'mx-how-linked', onclick: () => say(true) },
        h('b', null, '🔗 Linked'), h('span', null, `It stays the mechanic’s: set ${obj.name}’s own values in its card; a newer version is offered, never forced.`))),
    { onClose: () => say(null) });
  });
}

// ============================================================
// ＋ A mechanic to use: My Library's, and the game's own
// ============================================================
/** One mechanic the picker offers. */
export interface PickerEntry { def: MechanicDef; from: 'library' | 'game'; label: string; what: string }

/** What the picker offers: the newest version of each mechanic in My Library (commands too: a command is a mechanic),
 *  then those the game keeps that My Library hasn't -- by name. */
export function pickerEntries(items: LibraryItem[], p: Project): PickerEntry[] {
  const newest = new Map<string, LibraryItem>();
  for (const it of items) {
    if (it.kind !== 'mechanic' || !it.data) continue;
    const n = newest.get(it.id);
    if (!n || it.version > n.version) newest.set(it.id, it);
  }
  const label = (d: MechanicDef) => `${d.icon || '🧩'} ${d.name} · v${d.version}`;
  const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
  const lib = [...newest.values()].map((it) => it.data as MechanicDef).sort((a, b) => collator.compare(a.name, b.name))
    .map((d): PickerEntry => ({ def: d, from: 'library', label: label(d), what: d.what || '' }));
  const game = new Map<string, MechanicDef>();
  for (const d of Array.isArray(p.mechanics) ? p.mechanics : []) {
    if (!d || newest.has(d.id)) continue;
    const g = game.get(d.id);
    if (!g || d.version > g.version) game.set(d.id, d);
  }
  const own = [...game.values()].sort((a, b) => collator.compare(a.name, b.name))
    .map((d): PickerEntry => ({ def: d, from: 'game', label: label(d), what: d.what || '' }));
  return [...lib, ...own];
}

/** Whether an entry has these words (its name, what it does, its search words). */
export const entryHas = (e: PickerEntry, q: string) => {
  const words = q.trim().toLowerCase();
  return !words || `${e.def.name} ${e.what} ${e.def.words ?? ''}`.toLowerCase().includes(words);
};

/**
 * ＋ A ready-made hooks.pickMechanic: a searchable sheet of My Library's mechanics (newest of each) and the game's
 * own. Resolves to the one picked, or null when closed.
 */
export function openMechanicPicker(list: () => Promise<LibraryItem[]>, p: Project): Promise<MechanicDef | null> {
  return new Promise((resolve) => {
    let said = false;
    const say = (d: MechanicDef | null) => { if (said) return; said = true; close(); resolve(d); };
    const listEl = h('div', { class: 'mx-pick-list' }, h('p', { class: 'mx-note' }, '📚 Reading My Library…'));
    const draw = (entries: PickerEntry[], q: string) => {
      const shown = entries.filter((e) => entryHas(e, q));
      const part = (from: PickerEntry['from'], title: string) => {
        const these = shown.filter((e) => e.from === from);
        return these.length > 0 && h('div', { class: 'mx-pick-group' },
          h('div', { class: 'section-title' }, title),
          these.map((e) => h('button', { class: 'pick mx-pick', type: 'button', 'data-role': 'mx-pick', 'data-id': e.def.id, onclick: () => say(e.def) },
            h('b', null, e.label), e.what && h('span', null, e.what))));
      };
      listEl.replaceChildren();
      const got = [part('library', '📚 My Library'), part('game', '🎮 In this game')].filter(Boolean) as HTMLElement[];
      if (got.length) listEl.append(...got);
      else listEl.append(h('p', { class: 'mx-note' }, entries.length ? 'No mechanic has those words.' : 'No mechanics yet: save one from an event group’s ⋯ menu (🧩 Save as mechanic), or ⤒ Import a pack in 📚 My Library.'));
    };
    let entries: PickerEntry[] = [];
    const find = h('input', { class: 'mx-find', type: 'search', placeholder: '🔍 Find a mechanic', spellcheck: false, autocapitalize: 'off', autocorrect: 'off', 'data-role': 'mx-find', oninput: (e: Event) => draw(entries, (e.target as HTMLInputElement).value) });
    const close = sheet('＋ Use a mechanic', h('div', { class: 'mx-sheet' }, find, listEl), { onClose: () => say(null) });
    list().then((items) => { entries = pickerEntries(items, p); draw(entries, find.value); }, () => { entries = pickerEntries([], p); draw(entries, find.value); });
  });
}
