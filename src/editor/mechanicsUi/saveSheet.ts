// editor/mechanicsUi/saveSheet.ts
// ------------------------------------------------------------
// 🧩 SAVE AS MECHANIC: a group of events (from its ⋯ menu), or events chosen, kept as a mechanic to use again --
//   • ITS VALUES, FOUND FOR YOU (MechanicsApi.findParams): each a tick -- a node named, a sound, a variable, a number
//     in a block's box… -- with its label (change it), its kind, its value now (its default) and where it was found.
//     Ticked, it's a value you set each time it's used; unticked, it stays as it is.
//   • its name, its icon (an emoji) and what it does, in a line;
//   • 📚 KEPT IN MY LIBRARY (hooks.keep), to use in any game -- under an id of its own (mine.<name>);
//   • USE IT ON <node> NOW: 📋 copied (the default: the events taken out and put back as the mechanic's, the node's
//     own again -- tagged, first in its events, in a group named after it), 🔗 linked (the events taken out; the game
//     makes them from the mechanic as it starts) or not now (the events stay as they are). One list of changes
//     (event.delete for each, then mechanic.use): Review changes says it, one ↶ undo;
//   • 💬 MAKE IT A SAY IT COMMAND TOO: the command editor opens on it once it's kept.
// Pure parts first (the draft, the definition, the changes, the words), tested without a page; the sheet after.
// ------------------------------------------------------------
import './mechanicsUi.css';
import type { EventDef, ObjectDef, Project } from '../../types';
import type { EventRef, Op } from '../../ops/types';
import type { LibraryItem } from '../../library/types';
import type { FoundParam, MechanicDef, MechanicParam, MechanicsApi } from '../../mechanics/types';
import type { MechanicsUiHooks } from './hooks';
import { h, mount, sheet, toast } from '../../ui';
import { eventTitle } from '../../blocks';
import { valueWords } from '../../mechanics/values';
import { kindWords } from './mechanicsCard';
import { commandProblems, freeMechanicId, openCommandEditor } from './commandEditor';

/** What happens to the node's events once it's saved. */
export type SaveHow = 'copied' | 'linked' | 'none';

/** One value found, as the sheet shows it. */
export interface SaveRow {
  found: FoundParam;
  /** Ticked: one of its values (set each time it's used); unticked: it stays as it is in its events. */
  tick: boolean;
  /** Its label (the maker may change it). */
  label: string;
}

/** What the sheet holds. */
export interface SaveDraft {
  /** Where the events are in the node (sorted, each once). */
  at: number[];
  rows: SaveRow[];
  name: string;
  icon: string;
  what: string;
  how: SaveHow;
  /** 💬 Make it a Say it command too. */
  command: boolean;
  /** Mechanics some of the events came from (copied uses' tags): saving makes a new mechanic of them. */
  tagged: string[];
  /** The group they're in (null: none, or several). */
  group: string | null;
}

/** The events at these places in a node (each once, in order; places it hasn't are left out). */
export function eventsAt(obj: ObjectDef, at: number[]): { at: number[]; events: EventDef[] } {
  const places = [...new Set((Array.isArray(at) ? at : []).filter((i) => Number.isInteger(i) && i >= 0 && i < obj.events.length))].sort((a, b) => a - b);
  return { at: places, events: places.map((i) => obj.events[i]) };
}

/** 🔎 The sheet's start: the values found (ticked where they're offered ticked), a name (the group's), the events
 *  put back copied -- or left as they are, when some came from a mechanic already. */
export function saveDraft(obj: ObjectDef, at: number[], p: Project, api: MechanicsApi, name?: string): SaveDraft {
  const got = eventsAt(obj, at);
  const found = got.events.length ? api.findParams(got.events, obj, p) : [];
  const groups = [...new Set(got.events.map((e) => e.group ?? ''))];
  const group = groups.length === 1 && groups[0] ? groups[0] : null;
  const tagged = [...new Set(got.events.filter((e) => e.from).map((e) => e.from!.mechanic))];
  return {
    at: got.at, rows: found.map((f) => ({ found: f, tick: f.suggested, label: f.label })),
    name: (name ?? group ?? '').trim() || (got.events.length === 1 ? eventTitle(got.events[0]).replace(/^\S+\s+/, '') : `${obj.name}’s mechanic`),
    icon: '🧩', what: '', how: tagged.length ? 'none' : 'copied', command: false, tagged, group,
  };
}

/** The values chosen: the ticked ones, with their labels as typed. */
export function chosenOf(d: SaveDraft): FoundParam[] {
  return d.rows.filter((r) => r.tick).map((r) => ({ ...r.found, label: r.label.trim() || r.found.label, at: r.found.at.slice() }));
}

/** The ids in use, so a new mechanic's is its own: My Library's, the game's and its nodes' uses'. */
export function takenIds(p: Project, items: LibraryItem[]): string[] {
  return [...items.map((i) => i.id), ...(p.mechanics ?? []).map((d) => d.id), ...p.objects.flatMap((o) => (o.mechanics ?? []).map((u) => u.mechanic))];
}

/** The definition the sheet makes (MechanicsApi.mechanicFromEvents), under `id`. */
export function draftDef(d: SaveDraft, obj: ObjectDef, p: Project, api: MechanicsApi, id: string): MechanicDef {
  const { events } = eventsAt(obj, d.at);
  return api.mechanicFromEvents(events, obj, p, { id, name: d.name.trim(), icon: d.icon.trim() || '🧩', what: d.what.trim() }, chosenOf(d));
}

/** 💾 What a save keeps: the definition under a free id -- or what stops it. */
export function prepareSave(d: SaveDraft, obj: ObjectDef, p: Project, api: MechanicsApi, items: LibraryItem[]): { def: MechanicDef } | { problem: string } {
  if (!d.at.length) return { problem: 'There are no events to save.' };
  if (!d.name.trim()) return { problem: 'Give it a name.' };
  const def = draftDef(d, obj, p, api, freeMechanicId(d.name, takenIds(p, items)));
  const { errors } = commandProblems(def, (x) => api.checkMechanic(x));
  if (errors.length) return { problem: `It can’t be kept: ${errors[0]}${errors.length > 1 ? ` (and ${errors.length - 1} more)` : ''}` };
  return { def };
}

/** An event of a node as a change names it: its kind, its setting, and which of those it is (ops/core.ts findEvent). */
export function eventRefAt(obj: ObjectDef, i: number): EventRef {
  const e = obj.events[i];
  const param = e.param ?? '';
  let nth = 0;
  for (let k = 0; k < i; k++) if (obj.events[k].type === e.type && (obj.events[k].param ?? '') === param) nth++;
  return { type: e.type, param, nth };
}

/** The changes that take the events out (the last first, so each change still names the event it means). */
export function takeOutOps(obj: ObjectDef, at: number[]): Op[] {
  return eventsAt(obj, at).at.slice().reverse().map((i): Op => ({ op: 'event.delete', node: { id: obj.id }, event: eventRefAt(obj, i) }));
}

/** 🧩 The changes "Use it on <node> now" makes: none (not now); or the events taken out and the mechanic put on --
 *  copied (they come back as its, the node's own) or linked (the game makes them). */
export function saveOps(obj: ObjectDef, at: number[], def: MechanicDef, how: SaveHow): Op[] {
  if (how === 'none') return [];
  return [...takeOutOps(obj, at), { op: 'mechanic.use', node: { id: obj.id }, mechanic: def, linked: how === 'linked' }];
}

/** Review changes' line over those changes. */
export function saveIntro(obj: ObjectDef, def: MechanicDef, how: SaveHow, n: number): string {
  const evs = n === 1 ? 'event is' : `${n} events are`;
  if (how === 'linked') return `${obj.name}’s ${evs} taken out, and 🧩 ${def.name} is put on, linked: the game makes ${n === 1 ? 'it' : 'them'} from the mechanic as it starts — set ${obj.name}’s own values in its 🧩 Mechanics card.`;
  return `${obj.name}’s ${evs} taken out and put back as 🧩 ${def.name}, copied: ${obj.name}’s own again — first in its events, in 🗂 ${def.name}, marked as the mechanic’s.`;
}

/** Where a value was found, in words: the first two places, and how many more. */
export function whereWords(at: string[]): string {
  const list = Array.isArray(at) ? at : [];
  if (list.length <= 2) return list.join('; ');
  return `${list.slice(0, 2).join('; ')}; and ${list.length - 2} more`;
}

/** Each "use it now" choice, in words. */
export const HOW_WORDS: Record<SaveHow, { label: string; says: (node: string) => string }> = {
  copied: { label: '📋 Copied', says: (n) => `Its events go back into ${n} as the mechanic’s: ${n}’s own, to read and change (first in its events).` },
  linked: { label: '🔗 Linked', says: (n) => `The events are taken out of ${n}; the game makes them from the mechanic. Set ${n}’s own values in its 🧩 Mechanics card; a newer version is offered, never forced.` },
  none: { label: 'Not now', says: (n) => `${n}’s events stay just as they are; the mechanic is only kept in My Library.` },
};

/** A few icons to tap (any emoji can be typed). GAME TUNING: the ones a game's mechanics reach for most. */
export const ICONS = ['🧩', '💚', '❤️', '⭐', '💰', '🔫', '🏃', '⏱', '💥', '🛡️'];

// ============================================================
// 🧩 The sheet
// ============================================================
/**
 * 🧩 Open "Save as mechanic" for events of a node (`at`: their places in its events -- a group's run, or events
 * chosen). `name`: the name to start with (a group's). Returns close().
 */
export function openSaveAsMechanic(obj: ObjectDef, at: number[], hooks: MechanicsUiHooks, opts: { name?: string } = {}): () => void {
  const p = hooks.project();
  const d = saveDraft(obj, at, p, hooks.api, opts.name);
  let busy = false;
  const problem = h('p', { class: 'mx-problem', hidden: true, 'data-role': 'mx-save-problem' });
  const say = (text: string | null) => { problem.hidden = !text; problem.textContent = text ? `✋ ${text}` : ''; };

  // ---- the values found ----
  const rows = d.rows.length
    ? d.rows.map((r) => {
      const q = { key: r.found.key, label: r.found.label, kind: r.found.kind, default: r.found.default } as MechanicParam;
      return h('div', { class: 'mx-found' + (r.tick ? ' on' : ''), 'data-key': r.found.key },
        h('label', { class: 'mx-tick' },
          h('input', { type: 'checkbox', checked: r.tick, 'data-role': 'mx-found-tick', 'data-key': r.found.key, 'aria-label': `${r.found.label}: one of its values`, onchange: (e: Event) => { r.tick = (e.target as HTMLInputElement).checked; } })),
        h('div', { class: 'mx-found-body' },
          h('div', { class: 'mx-found-top' },
            h('input', { class: 'mx-found-label', type: 'text', value: r.label, 'data-role': 'mx-found-label', 'data-key': r.found.key, 'aria-label': 'Its label', oninput: (e: Event) => { r.label = (e.target as HTMLInputElement).value; } }),
            h('span', { class: 'chip mx-kind' }, kindWords(r.found.kind))),
          h('div', { class: 'mx-dim' }, `now: ${valueWords(q, r.found.default)} · {${r.found.key}}`),
          h('div', { class: 'mx-dim mx-at' }, `found in: ${whereWords(r.found.at)}`)));
    })
    : [h('p', { class: 'mx-note' }, 'No values found to set each time: it will always do just what it does now.')];

  // ---- use it now ----
  const howEl = h('div', { class: 'mx-how-pick-row' });
  const howSays = h('p', { class: 'mx-note' });
  const drawHow = () => {
    mount(howEl, (['copied', 'linked', 'none'] as SaveHow[]).map((k) => h('button', {
      class: 'chip mx-how' + (d.how === k ? ' on' : ''), type: 'button', 'data-role': `mx-save-${k}`, 'aria-pressed': String(d.how === k),
      onclick: () => { d.how = k; drawHow(); },
    }, HOW_WORDS[k].label)));
    howSays.textContent = HOW_WORDS[d.how].says(obj.name);
  };
  drawHow();

  const iconBox = h('input', { class: 'mx-icon-box', type: 'text', value: d.icon, maxlength: '16', 'data-role': 'mx-save-icon', 'aria-label': 'Its icon (an emoji)', oninput: (e: Event) => { d.icon = (e.target as HTMLInputElement).value; } });

  const save = async () => {
    if (busy) return;
    busy = true;
    say(null);
    try {
      let items: LibraryItem[] = [];
      try { items = await hooks.list('mechanic'); } catch { items = []; }
      const ready = prepareSave(d, obj, hooks.project(), hooks.api, items);
      if ('problem' in ready) { say(ready.problem); return; }
      const def = ready.def;
      try { await hooks.keep(def); } catch (e) { say(`It wasn’t kept: ${(e as Error)?.message ?? e}`); return; }
      close();
      toast(`📚 ${def.icon} ${def.name} kept in My Library`);
      if (d.how !== 'none') {
        const done = await hooks.runOps(saveOps(obj, d.at, def, d.how), { by: '🧩 Save as mechanic', intro: saveIntro(obj, def, d.how, d.at.length) });
        if (!done) toast(`📚 ${def.name} is kept in My Library; ${obj.name} is as it was`, 3000);
      }
      if (d.command) openCommandEditor(def, hooks);
    } finally { busy = false; }
  };

  const close = sheet('🧩 Save as mechanic', h('div', { class: 'mx-sheet mx-save' },
    h('p', { class: 'mx-note' }, `From ${d.at.length === 1 ? '1 event' : `${d.at.length} events`} of 🔷 ${obj.name}${d.group ? ` (🗂 ${d.group})` : ''}.`),
    d.tagged.length > 0 && h('p', { class: 'mx-note mx-warn' }, `⚠️ Some of these events came from a mechanic already (${d.tagged.join(', ')}): saving them makes a new mechanic of their own.`),
    h('div', { class: 'section-title' }, '🔎 Its values, found for you'),
    h('p', { class: 'mx-note' }, 'Ticked: a value you set each time it’s used. Unticked: it stays as it is.'),
    h('div', { class: 'mx-found-list' }, rows),
    h('div', { class: 'section-title' }, '🏷️ About it'),
    h('div', { class: 'mx-field' }, h('span', { class: 'mx-label' }, 'Name'), h('div', { class: 'mx-field-box' },
      h('input', { type: 'text', value: d.name, 'data-role': 'mx-save-name', 'aria-label': 'Its name', oninput: (e: Event) => { d.name = (e.target as HTMLInputElement).value; } }))),
    h('div', { class: 'mx-field' }, h('span', { class: 'mx-label' }, 'Icon'), h('div', { class: 'mx-field-box' }, iconBox)),
    h('div', { class: 'mx-icons' }, ICONS.map((ic) => h('button', { class: 'chip mx-icon', type: 'button', 'data-role': 'mx-save-icon-pick', 'aria-label': `Icon ${ic}`, onclick: () => { d.icon = ic; iconBox.value = ic; } }, ic))),
    h('div', { class: 'mx-field' }, h('span', { class: 'mx-label' }, 'What it does'), h('div', { class: 'mx-field-box' },
      h('input', { type: 'text', value: d.what, placeholder: 'in a line: “Gains health every few seconds”', 'data-role': 'mx-save-what', 'aria-label': 'What it does, in a line', oninput: (e: Event) => { d.what = (e.target as HTMLInputElement).value; } }))),
    h('p', { class: 'mx-note' }, '📚 Kept in My Library: use it in any game. A game that uses it carries it inside, so it opens anywhere.'),
    h('div', { class: 'section-title' }, `🔷 Use it on ${obj.name} now`), howEl, howSays,
    h('label', { class: 'mx-check mx-command-tick' },
      h('input', { type: 'checkbox', checked: d.command, 'data-role': 'mx-save-command', onchange: (e: Event) => { d.command = (e.target as HTMLInputElement).checked; } }),
      h('span', null, '💬 Make it a Say it command too (the command editor opens once it’s kept)')),
    problem,
    h('div', { class: 'mx-buttons' },
      h('button', { class: 'btn', type: 'button', 'data-role': 'mx-save-cancel', onclick: () => close() }, 'Cancel'),
      h('button', { class: 'btn mx-go', type: 'button', 'data-role': 'mx-save', onclick: () => void save() }, '💾 Save mechanic'))),
  { wide: true });
  return close;
}
