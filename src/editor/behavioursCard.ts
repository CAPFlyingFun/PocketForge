// editor/behavioursCard.ts
// ------------------------------------------------------------
// 🧲 THE BEHAVIOURS CARD (the 🔷 Node tab): a node's behaviours, each with its
// on / off switch, its settings, the events it offers to add with one tap,
// ℹ️ how it works (and the very events it makes), ⇄ Turn into events and
// 🗑 Remove; and ＋ Add behaviour, a searchable list in groups.
//
// Built for a phone held upright (430 px wide): every button at least 36 px
// tall, nothing that needs a mouse hovering over it.
// ------------------------------------------------------------
import { earn } from '../progress';
import './behaviours.css';
import type { ObjectDef } from '../types';
import { roomsOf } from '../rooms';
import { h, sheet, toast } from '../ui';
import { eventTitle, eventToCode } from '../blocks';
import { state } from './state';
import { isOpen, setOpen } from './folds';
import { soundPicker } from './soundsPanel';
import { openJointEditor } from './jointEditor';
import {
  BEHAVIOURS, BEHAVIOUR_GROUPS, BEHAVIOUR_MAP, addBehaviour, addOptional, eventsOf, findBehaviours, hasBehaviour, hasOptional,
  optionalOf, removeBehaviour, setOff, setSetting, settingsOf, shownSettings, summaryOf, turnIntoEvents, usesOf, warnOf,
  type BehaviourDef, type BehaviourUse, type SettingDef,
} from '../behaviours';

/** What the card needs from the inspector: to say something changed (and what), and its labelled rows. */
export interface BehavioursCardHooks {
  changed(what?: 'all' | 'inspector' | 'scene'): void;
  field(label: string, input: HTMLElement): HTMLElement;
}

/** 🧲 The card: the node's behaviours, and ＋ Add behaviour. */
export function behavioursCard(obj: ObjectDef, hooks: BehavioursCardHooks): HTMLElement {
  const uses = usesOf(obj);
  return h('div', { class: 'card bh-card' },
    h('div', { class: 'section-title' }, '🧲 Behaviours'),
    !uses.length && h('p', { class: 'hint tiny' }, 'Ready-made ways it moves and acts: dragged by a finger, kept on a grid… Each one runs as events of its own, set by a few settings; ⇄ Turn into events hands you those events to read and change.'),
    uses.map((use, i) => behaviourItem(obj, use, i, hooks)),
    h('button', { class: 'btn small bh-add', type: 'button', onclick: () => openBehaviourPicker(obj, hooks) }, '＋ Add behaviour'),
    // 🎓 the two-minute lessons on behaviours (✋ Draggable, 🧲 Grid snapping)
    h('button', { class: 'btn small bh-learn', type: 'button', title: 'Two-minute lessons on behaviours', onclick: () => void import('../tutorial/lessons').then((m) => m.openLessons({ about: 'behaviours' })) }, '🎓 Lessons'),
  );
}

// ------------------------------------------------------------
// One behaviour on the node
// ------------------------------------------------------------
function behaviourItem(obj: ObjectDef, use: BehaviourUse, index: number, hooks: BehavioursCardHooks): HTMLElement {
  const def = BEHAVIOUR_MAP[use.id];
  // (one this PocketForge doesn't know: made with a newer one -- it does nothing here, and can be taken off)
  if (!def) return h('div', { class: 'bh-item unknown' },
    h('div', { class: 'bh-head' }, h('span', { class: 'bh-name' }, `❓ ${use.id}`), removeButton(obj, index, `“${use.id}”`, hooks)),
    h('p', { class: 'hint tiny bh-body' }, 'A behaviour this PocketForge doesn’t know (made with a newer one?): it does nothing here. Its settings are kept.'));

  const key = `${obj.id}:bh:${use.id}`;
  const open = isOpen(key, true);
  const toggle = () => { setOpen(key, !open); hooks.changed('inspector'); };
  const sum = summaryOf(use);
  const warn = warnOf(use, obj);
  const offered = optionalOf(use);

  return h('div', { class: 'bh-item' + (open ? '' : ' folded') + (use.off ? ' off' : ''), 'data-behaviour': use.id },
    h('div', { class: 'bh-head' },
      h('button', { class: 'icon-btn fold-chev', type: 'button', 'aria-expanded': String(open), 'aria-label': open ? `Fold ${def.name}` : `Open ${def.name}`, onclick: toggle }, '▸'),
      h('button', { class: 'bh-name', type: 'button', onclick: toggle },
        h('span', { class: 'bh-icon' }, def.icon), ` ${def.name}`,
        !open && sum && h('span', { class: 'bh-sum' }, sum)),
      use.off && h('span', { class: 'off-tag' }, 'OFF'),
      h('label', { class: 'bh-switch', title: use.off ? 'Off: kept, not in the game' : 'On' },
        h('input', {
          type: 'checkbox', checked: !use.off, 'aria-label': `${def.name}: on or off`,
          onchange: (e: Event) => { setOff(use, !(e.target as HTMLInputElement).checked); hooks.changed('inspector'); },
        }),
        h('span', { class: 'bh-knob', 'aria-hidden': 'true' }))),
    open && h('div', { class: 'bh-body' },
      h('p', { class: 'hint tiny bh-what' }, def.what),
      warn && h('p', { class: 'hint tiny bh-warn' }, `⚠️ ${warn}`),
      shownSettings(use).map((sd) => settingRow(use, sd, hooks)),
      offered.length > 0 && h('div', { class: 'bh-events' },
        h('div', { class: 'bh-events-title' }, '📨 Its events — tap one to add it to this node’s events:'),
        h('div', { class: 'bh-chips' }, offered.map((o) => {
          const has = hasOptional(obj, use, o.key);
          return h('button', {
            class: 'btn small bh-chip' + (has ? ' has' : ''), type: 'button',
            'aria-label': has ? `${o.label}: it has this event already` : `Add the event ${o.label}`,
            onclick: () => {
              if (has) { toast(`It has “${o.label}” already: it’s in its events`); return; }
              addOptional(obj, use, o.key);
              hooks.changed('inspector');
              toast(`Added “${o.label}” to its events: put your blocks in it`);
            },
          }, `${has ? '✓' : '＋'} ${o.icon} ${o.label}`);
        }))),
      h('div', { class: 'bh-tools' },
        // (🪢 a joint: set up by eye, drawn, with ▶ Try it)
        use.id === 'joint' && h('button', { class: 'btn small', type: 'button', onclick: () => openJointEditor(obj, () => hooks.changed('inspector')) }, '🪢 Set it up by eye…'),
        h('button', { class: 'btn small', type: 'button', onclick: () => openBehaviourHelp(obj, use) }, 'ℹ️ How it works'),
        h('button', { class: 'btn small', type: 'button', title: 'Hear this behaviour as a sentence', onclick: () => { void import('./readItBack').then((m) => m.readBehaviour(use, obj.name)); } }, '🗣 Read it back'),
        h('button', {
          class: 'btn small', type: 'button',
          onclick: () => {
            const n = eventsOf(use, obj).length;
            if (!confirm(`Turn ${def.icon} ${def.name} into events?\n\nIts ${n} events go into this node’s events (in a group “${def.name}”, first, where they ran), and the behaviour is taken off: then you can read and change anything in them.\n\n↶ Undo brings the behaviour back.`)) return;
            const put = turnIntoEvents(obj, index);
            setOpen(`${obj.id}:grp:${put[0]?.group ?? def.name}`, true);
            hooks.changed('inspector');
            toast(`${def.icon} ${def.name} is now ${put.length} events: the group “${put[0]?.group ?? def.name}”`);
          },
        }, '⇄ Turn into events'),
        removeButton(obj, index, `${def.icon} ${def.name}`, hooks))),
  );
}

function removeButton(obj: ObjectDef, index: number, name: string, hooks: BehavioursCardHooks) {
  return h('button', {
    class: 'btn small danger', type: 'button', 'aria-label': `Remove ${name}`,
    onclick: () => { removeBehaviour(obj, index); hooks.changed('inspector'); toast(`Removed ${name} (↶ Undo brings it back)`); },
  }, '🗑 Remove');
}

// ------------------------------------------------------------
// A setting's row, by its kind
// ------------------------------------------------------------
function settingRow(use: BehaviourUse, sd: SettingDef, hooks: BehavioursCardHooks): HTMLElement {
  const val = settingsOf(use)[sd.key];
  /** A change that may show or hide other settings: the card is drawn again. */
  const setAndRedraw = (v: string | number | boolean) => { setSetting(use, sd.key, v); hooks.changed('inspector'); };
  let row: HTMLElement;
  if (sd.kind === 'bool') {
    row = h('label', { class: 'field check bh-check' },
      h('input', { type: 'checkbox', checked: val === true, onchange: (e: Event) => setAndRedraw((e.target as HTMLInputElement).checked) }),
      h('span', null, sd.label));
  } else if (sd.kind === 'choice') {
    row = hooks.field(sd.label, h('select', { onchange: (e: Event) => setAndRedraw((e.target as HTMLSelectElement).value) },
      (sd.options ?? []).map(([v, label]) => h('option', { value: v, selected: v === String(val) }, label))));
  } else if (sd.kind === 'object') {
    row = hooks.field(sd.label, nodePicker(String(val ?? ''), (v) => setAndRedraw(v), sd.blank ? `(${sd.blank})` : '(pick)'));
  } else if (sd.kind === 'tile') {
    row = hooks.field(sd.label, h('select', { onchange: (e: Event) => setAndRedraw((e.target as HTMLSelectElement).value) },
      h('option', { value: '' }, sd.blank ? `(${sd.blank})` : '(pick)'),
      (state.project.tiles ?? []).map((t) => h('option', { value: t.name, selected: t.name === val }, `${t.emoji ?? ''} ${t.name}`))));
  } else if (sd.kind === 'table') {
    // 🎲 one of the game's random tables (Game tab › 🎲 Random tables)
    const tables = state.project.tables ?? [];
    row = hooks.field(sd.label, h('select', { onchange: (e: Event) => setAndRedraw((e.target as HTMLSelectElement).value) },
      h('option', { value: '' }, sd.blank ? `(${sd.blank})` : '(pick)'),
      tables.map((t) => h('option', { value: t.name, selected: t.name === val }, `🎲 ${t.name}`)),
      // (a name that isn't one of the tables now: kept, and shown)
      val && !tables.some((t) => t.name === val) ? h('option', { value: String(val), selected: true }, `❓ ${val}`) : null));
  } else if (sd.kind === 'path') {
    // 🛤 one of the rooms' paths (a name not drawn now: kept, and shown)
    const paths = [...new Set(roomsOf(state.project).flatMap((r) => (r.paths ?? []).map((x) => x.name)))];
    row = hooks.field(sd.label, h('select', { onchange: (e: Event) => setAndRedraw((e.target as HTMLSelectElement).value) },
      h('option', { value: '' }, sd.blank ? `(${sd.blank})` : '(pick a path)'),
      paths.map((n) => h('option', { value: n, selected: n === val }, `🛤 ${n}`)),
      val && !paths.includes(String(val)) ? h('option', { value: String(val), selected: true }, `❓ ${val}`) : null));
  } else if (sd.kind === 'sound') {
    // 🔊 one of the game's sounds (Game tab › 🔊 Sounds): ▶ hears it, ✨ makes one
    row = hooks.field(sd.label, soundPicker(String(val ?? ''), (v) => setAndRedraw(v), sd.blank ? `(${sd.blank})` : '(pick)'));
  } else if (sd.kind === 'color') {
    row = hooks.field(sd.label, h('input', { type: 'color', value: String(val || '#ffffff'), oninput: (e: Event) => { setSetting(use, sd.key, (e.target as HTMLInputElement).value); hooks.changed('scene'); } }));
  } else {
    // a number (or words): kept as it's typed, without drawing the card again (the keyboard stays open); tidied
    // (kept between its smallest and biggest) once it's left
    const isNum = sd.kind === 'number' && !sd.live; // (a live number is typed as text: a number or { })
    const box = h('input', {
      type: isNum ? 'number' : 'text', value: val === undefined ? '' : String(val),
      placeholder: sd.live ? '12 or {Power} * 2' : sd.blank ? sd.blank : '', step: isNum ? 'any' : undefined,
      // (a phone's decimal pad has no minus: only where it can't be below 0)
      inputmode: isNum && sd.min !== undefined && sd.min >= 0 ? 'decimal' : undefined,
      class: sd.kind === 'expr' || sd.live ? 'mono' : undefined, spellcheck: false, autocapitalize: 'off', autocorrect: 'off',
      oninput: (e: Event) => { setSetting(use, sd.key, (e.target as HTMLInputElement).value); hooks.changed('scene'); },
      onchange: (e: Event) => { const v = settingsOf(use)[sd.key]; (e.target as HTMLInputElement).value = v === undefined ? '' : String(v); },
    });
    row = hooks.field(sd.label, box);
  }
  row.dataset.setting = sd.key;
  return sd.hint ? h('div', { class: 'bh-setting' }, row, h('p', { class: 'hint tiny bh-hint' }, sd.hint)) : row;
}

/** A node's name -- or several ("Rock, Tower": ⋯ Several… ticks them); blank means what `blank` says. */
export function nodePicker(val: string, set: (v: string) => void, blank: string): HTMLSelectElement {
  const names = state.project.objects.map((o) => o.name);
  const several = val.includes(',');
  const sel = h('select', {
    onchange: () => {
      if (sel.value !== '__several') { set(sel.value); return; }
      sel.value = val;
      const chosen = new Set(val.split(',').map((n) => n.trim()).filter(Boolean));
      const close = sheet('⋯ Several nodes', h('div', null,
        h('p', { class: 'hint' }, 'Tick each one: any of them counts.'),
        names.map((n) => h('label', { class: 'field check bh-check' },
          h('input', { type: 'checkbox', checked: chosen.has(n), onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) chosen.add(n); else chosen.delete(n); } }),
          h('span', null, n))),
        h('button', { class: 'btn primary', type: 'button', onclick: () => { close(); set(names.filter((n) => chosen.has(n)).join(', ')); } }, 'Use these')));
    },
  },
    h('option', { value: '' }, blank),
    names.map((n) => h('option', { value: n, selected: n === val }, n)),
    // (a name that isn't a node now -- several, or one since renamed or deleted -- is kept, shown as it is)
    val && !names.includes(val) && h('option', { value: val, selected: true }, several ? val : `${val} (not a node now)`),
    h('option', { value: '__several' }, '⋯ Several…'),
  ) as HTMLSelectElement;
  return sel;
}

// ------------------------------------------------------------
// ℹ️ How it works: its help, the events it offers, and the very events it makes
// ------------------------------------------------------------
function openBehaviourHelp(obj: ObjectDef, use: BehaviourUse) {
  const def = BEHAVIOUR_MAP[use.id];
  if (!def) return;
  const evs = eventsOf(use, obj);
  sheet(`${def.icon} ${def.name}`, h('div', { class: 'bh-help' },
    def.help.map((p) => h('p', null, p)),
    def.optional?.length && h('div', null,
      h('div', { class: 'section-title' }, '📨 Events it offers to add'),
      h('ul', { class: 'bh-help-list' }, def.optional.map((o) => h('li', null, h('b', null, `${o.icon} ${o.label}`), ` — ${o.help}`)))),
    h('div', { class: 'section-title' }, `⚡ The ${evs.length} events it makes, as it’s set now`),
    h('p', { class: 'hint tiny' }, `They run before ${obj.name}’s own events. Tap one to see its code; ⇄ Turn into events puts them in ${obj.name}’s events, to change.`),
    evs.map((ev) => h('details', { class: 'bh-ev' }, h('summary', null, eventTitle(ev)), h('pre', { class: 'code' }, eventToCode(ev)))),
  ), { wide: true });
}

// ------------------------------------------------------------
// ＋ Add behaviour: searchable, in groups
// ------------------------------------------------------------
function openBehaviourPicker(obj: ObjectDef, hooks: BehavioursCardHooks) {
  const extra = [...new Set(BEHAVIOURS.map((b) => b.group))].filter((g) => !BEHAVIOUR_GROUPS.includes(g));
  const groups = [...BEHAVIOUR_GROUPS, ...extra]
    .map((g) => [g, BEHAVIOURS.filter((b) => b.group === g)] as [string, BehaviourDef[]])
    .filter(([, list]) => list.length);
  const pick = (d: BehaviourDef) => {
    const has = hasBehaviour(obj, d.id);
    return h('button', {
      class: 'pick bh-pick' + (has ? ' has' : ''), type: 'button', disabled: has, 'data-id': d.id,
      onclick: () => {
        if (!addBehaviour(obj, d.id)) return;
        earn('behaviour.added', { id: d.id });
        close();
        setOpen(`${obj.id}:bh:${d.id}`, true);
        hooks.changed('inspector');
        toast(`Added ${d.icon} ${d.name}`);
      },
    }, h('span', { class: 'bh-pick-name' }, `${d.icon} ${d.name}`), h('small', null, has ? '✓ on this node already' : d.what));
  };
  const none = h('p', { class: 'hint', hidden: true }, 'No behaviour has those words.');
  const body = h('div', { class: 'bh-picker' },
    h('input', {
      class: 'bh-find', type: 'search', placeholder: '🔍 Find a behaviour (drag, grid, snap…)', spellcheck: false, autocapitalize: 'off', autocorrect: 'off',
      oninput: (e: Event) => {
        const found = new Set(findBehaviours((e.target as HTMLInputElement).value).map((b) => b.id));
        body.querySelectorAll<HTMLElement>('.bh-pick').forEach((b) => { b.style.display = found.has(b.dataset.id ?? '') ? '' : 'none'; });
        body.querySelectorAll<HTMLElement>('.bh-group').forEach((g) => { g.style.display = [...g.querySelectorAll<HTMLElement>('.bh-pick')].some((b) => b.style.display !== 'none') ? '' : 'none'; });
        none.hidden = found.size > 0;
      },
    }),
    groups.map(([g, list]) => h('div', { class: 'bh-group' },
      h('div', { class: 'section-title small' }, g),
      h('div', { class: 'grid-list' }, list.map(pick)))),
    none,
    h('p', { class: 'hint tiny' }, 'A behaviour runs as events of its own, set by its settings. ⇄ Turn into events (in its card) hands you those events, to read and change.'),
  );
  const close = sheet('＋ Add a behaviour', body);
  // ⌨ on a computer the find box is ready to type in; a phone keeps its keyboard down (it would cover half the list)
  if (matchMedia('(pointer: fine)').matches) body.querySelector<HTMLInputElement>('.bh-find')?.focus({ preventScroll: true });
}
