// tutorial/lessons/mechanic.ts
// ------------------------------------------------------------
// ⏱ LESSON: 🧩 SAVE AS MECHANIC. A bee whose two events -- set off at a speed, bounce off the edges -- are one 🗂 group,
// "Buzz about"; a butterfly with none. The group's ⋯ › 🧩 Save as mechanic keeps them as a mechanic (its speeds found
// as its values), put back on the bee as the mechanic's (📋 copied); then the butterfly's 🧩 Mechanics card › ＋ Use a
// mechanic puts it on the butterfly. ▶ Play: both buzz about.
//
// 🪄 Do it for me makes the mechanic the way the sheet does (editor/mechanicsUi/saveSheet.ts: the values the mechanics
// module finds, those it offers ticked chosen, a free mine.<name> id, then the events taken out and the mechanic put on
// copied -- one list of changes, ops/). It changes the game only: 💾 Save mechanic by hand also keeps it in 📚 My
// Library. (The sheet's own module isn't imported here: it brings a stylesheet with it, and the lessons are loaded as
// the editor starts. scripts/test-lessons2.mts holds the two to the same mechanic.)
//
// Also here, for command.ts: the way through a group's ⋯ to 🧩 Save as mechanic, and the game's mechanic by its name.
// ------------------------------------------------------------
import type { EventDef, ObjectDef, Project } from '../../types';
import type { EventRef, Op } from '../../ops/types';
import type { MechanicDef } from '../../mechanics/types';
import { applyOps } from '../../ops';
import { MECHANICS } from '../../mechanics';
import { isWarning } from '../../mechanics/check';
import { changed, state } from '../../editor/state';
import { setOpen } from '../../editor/folds';
import { select } from '../ops';
import { blk, evt, firstReachable, has, lesson, lessonProject, menuItem, menuOpen, movedFar, node, nodeNamed, nudge, openEventsStep, playStep, viaDoor } from './kit';
import { APPLY_SEL } from './sayIt';

// ============================================================
// Selectors (each the editor's own: scripts/test-lessons2.mts checks them against its source)
// ============================================================
/** 🧩 What a mechanics lesson points at. */
export const MECH_SEL = {
  /** A 🗂 group's ⋯ (in a node's events: the only group in a lesson's node). */
  groupMore: '.ev-group .ev-group-head .ev-tools .icon-btn',
  /** 🧩 Save as mechanic's 💾 Save mechanic, and its 💬 Make it a Say it command too (its label: a bigger target). */
  save: '[data-role="mx-save"]',
  commandTick: '.mx-command-tick',
  commandBox: '[data-role="mx-save-command"]',
  /** A node's 🧩 Mechanics card, its ＋ Use a mechanic, the picker's 🔍, and 📋 Copied when it asks how. */
  card: '[data-role="mx-card"]',
  use: '[data-role="mx-use"]',
  find: '[data-role="mx-find"]',
  copied: '[data-role="mx-how-copied"]',
} as const;

/** A text for an attribute selector's quotes. */
const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
/** A mechanic in ＋ Use a mechanic's list. */
export const mechPickSel = (id: string) => `.mx-pick[data-id="${q(id)}"]`;

// ============================================================
// The game's mechanics
// ============================================================
/** Names the same, whatever their case and spaces round them. */
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The game's mechanic by its name (its newest version; null: none). `events`: it makes at least that many events. */
export function mechanicNamed(p: Project, name: string, events = 1): MechanicDef | null {
  const all = (Array.isArray(p.mechanics) ? p.mechanics : []).filter((d) => d && sameName(String(d.name ?? ''), name) && (d.makes?.events?.length ?? 0) >= events);
  return all.reduce<MechanicDef | null>((best, d) => (!best || d.version > best.version ? d : best), null);
}

/** Whether a node has a use of a mechanic of that name (any version, copied or linked). */
export function usesMechanic(p: Project, o: ObjectDef | undefined, name: string): boolean {
  if (!o) return false;
  const ids = new Set((p.mechanics ?? []).filter((d) => d && sameName(String(d.name ?? ''), name)).map((d) => d.id));
  return (o.mechanics ?? []).some((u) => ids.has(u.mechanic));
}

/** A free id for a mechanic of the maker's own: mine.<its name as a slug>, or …-2, …-3 (commandEditor.ts
 *  freeMechanicId's way). */
function freeId(name: string, taken: Iterable<string>): string {
  const slug = String(name ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '') || 'mechanic';
  const used = new Set(taken);
  let id = `mine.${slug}`;
  for (let n = 2; used.has(id); n++) id = `mine.${slug}-${n}`;
  return id;
}

/** An event of a node as a change names it: its kind, its setting, and which of those it is (saveSheet.ts eventRefAt). */
function eventRefAt(o: ObjectDef, i: number): EventRef {
  const e = o.events[i];
  const param = e.param ?? '';
  let nth = 0;
  for (let k = 0; k < i; k++) if (o.events[k].type === e.type && (o.events[k].param ?? '') === param) nth++;
  return { type: e.type, param, nth };
}

/**
 * 🧩 A node's 🗂 group saved as a mechanic, as 🧩 Save as mechanic's sheet makes it -- its values found, those offered
 * ticked chosen, named after the group, a free mine.<name> id -- and put back on the node 📋 copied (its events taken
 * out, the mechanic put on: one list of changes). Repeat-safe: a node using a mechanic of that name already is left as
 * it is. Its definition (null: no such node, or no such group).
 */
export function saveGroupAsMechanic(nodeName: string, group: string): MechanicDef | null {
  const p = state.project;
  const o = nodeNamed(nodeName);
  if (!o) return null;
  const had = mechanicNamed(p, group);
  if (had && usesMechanic(p, o, group)) return had;
  const at = o.events.map((e, i) => (e.group === group ? i : -1)).filter((i) => i >= 0);
  if (!at.length) return had;
  const events: EventDef[] = at.map((i) => o.events[i]);
  const chosen = MECHANICS.findParams(events, o, p).filter((f) => f.suggested).map((f) => ({ ...f, at: f.at.slice() }));
  const taken = [...(p.mechanics ?? []).map((d) => d.id), ...p.objects.flatMap((x) => (x.mechanics ?? []).map((u) => u.mechanic))];
  const def = MECHANICS.mechanicFromEvents(events, o, p, { id: freeId(group, taken), name: group, icon: '🧩', what: '' }, chosen);
  const problems = MECHANICS.checkMechanic(def).filter((x) => !isWarning(x));
  if (problems.length) throw new Error(`Lesson step: the mechanic can’t be kept: ${problems[0]}`);
  const ops: Op[] = [
    ...at.slice().reverse().map((i): Op => ({ op: 'event.delete', node: { id: o.id }, event: eventRefAt(o, i) })),
    { op: 'mechanic.use', node: { id: o.id }, mechanic: def, linked: false },
  ];
  const res = applyOps(p, ops, { room: state.roomId });
  if (!res.ok) throw new Error(`Lesson step: ${res.problem}`);
  setOpen(`${o.id}:grp:${group}`, true);
  changed('all');
  return mechanicNamed(state.project, group) ?? def;
}

/**
 * The way through a group's ⋯ to a saved mechanic: 👀 ✓ Apply when it's asking; in the sheet, 💬 Make it a Say it
 * command too first (`command`: when it isn't ticked) and 💾 Save mechanic; the menu's 🧩 Save as mechanic (the
 * group's: an event's own ⋯ saves just that event); else the group's ⋯.
 */
export function saveFlow(command: boolean): string {
  const apply = firstReachable(APPLY_SEL);
  if (apply) return apply;
  if (has(MECH_SEL.save)) {
    const box = typeof document !== 'undefined' ? document.querySelector(MECH_SEL.commandBox) as HTMLInputElement | null : null;
    const tick = command && !box?.checked ? firstReachable(MECH_SEL.commandTick) : null;
    const save = tick ?? firstReachable(MECH_SEL.save);
    if (save) return save;
  }
  return (menuOpen() ? menuItem('mechanic', '🧩 Save as mechanic (') : null) ?? MECH_SEL.groupMore;
}

const GROUP = 'Buzz about';

/** ⏱ 🧩 Save as mechanic: a bee’s 🗂 group saved as a mechanic, put on a butterfly from its 🧩 Mechanics card, ▶ Play. */
export const MECHANIC_LESSON = lesson({
  id: 'lesson-mechanic', icon: '🧩', title: 'Save as mechanic', minutes: 2, level: 'Builder', topic: 'building',
  about: 'Save a group of events as a mechanic, then put it on another node from its 🧩 Mechanics card.',
  feature: 'mechanics', also: ['library'],
  start: () => lessonProject('Mechanic', '#22331f', [
    node('bee', 'Bee', { emoji: '🐝', w: 56, h: 56 }, [
      { ...evt('create', [blk('setSpeed', { h: 2, v: 1.5 })]), group: GROUP },
      { ...evt('step', [blk('bounceEdges')]), group: GROUP },
    ]),
    node('butterfly', 'Butterfly', { emoji: '🦋', w: 56, h: 56 }),
  ], [{ node: 'Bee', x: 200, y: 150 }, { node: 'Butterfly', x: 540, y: 220 }]),
  steps: [
    openEventsStep('lm-open', 'Bee', '🐝', {
      tip: 'Its two events — set off at a speed, bounce off the edges — are one 🗂 group, **Buzz about**.',
    }),
    viaDoor({
      id: 'lm-save', where: 'inspector', obj: 'Bee',
      say: 'Its 🗂 **Buzz about** group’s **⋯** → **🧩 Save as mechanic**, then **💾 Save mechanic** (and **✓ Apply**).',
      tip: 'It finds the numbers you’d change — its speeds — and offers them as its values: ticked, set each time it’s used. 📋 Copied puts the events back as the mechanic’s, and it’s kept in 📚 My Library for any game.',
      target: () => saveFlow(false),
      hints: [
        'The group’s **⋯** is at the right of its 🗂 **Buzz about** line, over its two events.',
        'In the sheet, leave its values as found and **🔷 Use it on Bee now** at **📋 Copied**: **💾 Save mechanic** is at the bottom.',
      ],
      check: (c) => !!mechanicNamed(c.p, GROUP, 2),
      doIt: () => {
        saveGroupAsMechanic('Bee', GROUP);
        return 'I saved 🗂 **Buzz about** as a 🧩 mechanic in this game, its events put back on the 🐝 as the mechanic’s (📋 copied). (💾 Save mechanic by hand also keeps it in 📚 My Library.)';
      },
    }, 'Bee', 'events'),
    viaDoor({
      id: 'lm-use', where: 'inspector', obj: 'Butterfly',
      say: 'Now the 🦋: tap it, **🧲 Behaviours** on its bar, and in its **🧩 Mechanics** card **＋ Use a mechanic** → **Buzz about** → **📋 Copied**.',
      tip: '📋 Copied: its events become the 🦋’s own, to read and change. 🔗 Linked: they stay the mechanic’s, and a newer version is offered — never forced.',
      target: () => {
        const d = mechanicNamed(state.project, GROUP);
        return firstReachable(APPLY_SEL) ?? firstReachable(MECH_SEL.copied) ?? (has(MECH_SEL.find) && d ? `${mechPickSel(d.id)} || ${MECH_SEL.find}` : null) ?? MECH_SEL.use;
      },
      hints: [
        'The **🧩 Mechanics** card is under 🧲 Behaviours in the 🦋’s settings (tap its title if it’s folded).',
        '**＋ Use a mechanic** lists 📚 My Library’s and this game’s: **Buzz about**, then **📋 Copied** (and **✓ Apply**).',
      ],
      check: (c) => usesMechanic(c.p, c.obj('Butterfly'), GROUP),
      doIt: (c) => {
        const d = mechanicNamed(c.p, GROUP) ?? saveGroupAsMechanic('Bee', GROUP);
        const o = nodeNamed('Butterfly');
        if (!d || !o) throw new Error('Lesson step: no Buzz about, or no Butterfly');
        if (!usesMechanic(state.project, o, GROUP)) {
          const res = applyOps(state.project, [{ op: 'mechanic.use', node: { id: o.id }, mechanic: d.id, linked: false }], { room: state.roomId });
          if (!res.ok) throw new Error(`Lesson step: ${res.problem}`);
        }
        setOpen(`${o.id}:card:🧩 Mechanics`, true);
        select(o);
        changed('all');
        return 'I put 🧩 **Buzz about** on the 🦋, 📋 copied: its events are the 🦋’s own now.';
      },
    }, 'Butterfly', 'behaviours'),
    playStep('lm-play', '▶ **Play**: the 🦋 buzzes about like the 🐝 — the same events, from one mechanic.',
      (g, c) => movedFar(g, c, 'Butterfly', 40),
      (g) => nudge(g.all('Butterfly')[0], 120, 60),
      'I gave the 🦋 a push — watch it buzz about by itself.',
      { hints: ['Just watch: both fly about by themselves.'] }),
  ],
  learned: [
    '**🧩 Save as mechanic** (a group’s ⋯) keeps events to use again, the numbers you’d change as its values.',
    'A node’s **🧩 Mechanics** card puts one on: **📋 copied** (its own events) or **🔗 linked** (updates offered).',
    'It’s kept in **📚 My Library**: any node, any game.',
  ],
  recap: ['Try next: the 🦋’s **🧩 Mechanics** card › **✏️ Change its values** — a faster Down speed.'],
});
