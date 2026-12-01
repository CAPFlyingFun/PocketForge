// tutorial/lessons/tidy.ts
// ------------------------------------------------------------
// ⏱ LESSON: 🗂 TIDY EVENTS. A frog with four events: its moving put in a group (🗂), its hopping switched off (⏸,
// kept but not run), and its tap event copied to the fly (📋 Copy, 📋 Paste) -- then ▶ Play and tap the fly.
// ------------------------------------------------------------
import type { EventDef } from '../../types';
import { changed, state } from '../../editor/state';
import { readClip } from '../../editor/clipboard';
import { setOpen } from '../../editor/folds';
import { SEL, anyReachable, blk, doorTo, evSel, eventMenuStep, evt, firstReachable, lesson, lessonProject, menuItem, menuOpen, node, openEventsStep, playStep, selectedName } from './kit';

/** The frog's tap event's ⋯ (in its events, big or in its settings). */
const tapMore = `${evSel('tapSelf')} .ev-more`;

export const TIDY_LESSON = lesson({
  id: 'lesson-tidy', icon: '🗂', title: 'Tidy events', minutes: 3, level: 'Builder', topic: 'events',
  about: 'Put events in a group, switch one off, and copy one to another node.',
  feature: 'event-groups', also: ['switch-off', 'copy-paste'],
  start: () => lessonProject('Tidy', '#1d3328', [
    node('frog', 'Frog', { emoji: '🐸', w: 56, h: 56 }, [
      evt('create', [blk('setSpeed', { h: 1.5, v: 0 })]),
      evt('step', [blk('bounceEdges')]),
      evt('tapSelf', [blk('beep', { pitch: 520, length: 0.08 }), blk('addScore', { amount: 1 })]),
      evt('timer', [blk('jumpRandom')], '2'),
    ]),
    node('fly', 'Fly', { emoji: '🪰', w: 44, h: 44 }),
  ], [{ node: 'Frog', x: 200, y: 172 }, { node: 'Fly', x: 560, y: 176 }]),
  steps: [
    openEventsStep('lt6-open', 'Frog', '🐸', { tip: 'Four events: it moves, bounces, scores when tapped, and hops every 2 seconds. Time to tidy.' }),
    eventMenuStep('lt6-group', 'Frog', 'step', { key: 'group', label: '🗂 Put in a group' }, {
      say: 'Put **🔁 Every frame** in a group: its **⋯** → **🗂 Put in a group…**, and call it **Moving**.',
      tip: 'Put **✨ When created** in it too: the name is offered. A group folds to one line, and has a ⋯ of its own.',
      hints: ['**⋯** is at the right of the event’s line.', 'Type **Moving** when it asks for the group’s name.'],
      check: (c) => !!c.ev('Frog', 'step')?.group,
      doIt: (c) => {
        const frog = c.obj('Frog')!;
        const moving = frog.events.filter((e) => e.type === 'create' || e.type === 'step');
        moving.forEach((e) => (e.group = 'Moving'));
        // (a group is the events next to each other with its name: these two, first)
        frog.events = [...moving, ...frog.events.filter((e) => !moving.includes(e))];
        setOpen(`${frog.id}:grp:Moving`, true);
        changed('inspector');
        return 'I put **✨ When created** and **🔁 Every frame** in a group, **Moving**.';
      },
    }),
    eventMenuStep('lt6-off', 'Frog', 'timer', { key: 'off', label: '⏸ Switch off' }, {
      say: 'Switch off **⏱️ Every 2 seconds** (its hop): its **⋯** → **⏸ Switch off**. It stays — just OFF.',
      tip: 'An event that’s off is kept but never runs: try the game without it. Tap **OFF** to switch it on again.',
      hints: ['The ⋯ at the right of **⏱️ Every 2 seconds**.'],
      check: (c) => !!c.ev('Frog', 'timer')?.off,
      doIt: (c) => { const ev = c.ev('Frog', 'timer'); if (ev) ev.off = true; changed('inspector'); return 'I switched **⏱️ Every 2 seconds** off: it shows OFF.'; },
    }),
    {
      id: 'lt6-copy',
      where: () => (state.eventsView ? 'sheet' : 'inspector'),
      say: 'Copy **🎯 When this is tapped** to the 🪰: its **⋯** → **📋 Copy**; then the 🪰’s events → **📋 Paste**.',
      tip: 'What’s copied is kept on this device: paste it into any node, even in another game.',
      target: () => {
        const clip = readClip();
        if (!(clip?.kind === 'events' && clip.items.some((e: EventDef) => e.type === 'tapSelf'))) {
          if (menuOpen()) return menuItem('copy', '📋 Copy', true) ?? tapMore;
          return selectedName() === 'Frog' && anyReachable(tapMore) ? tapMore : doorTo('Frog', 'events');
        }
        // (copied: the fly's events, and 📋 Paste there)
        if (selectedName() === 'Fly') return firstReachable(SEL.pasteEvents) ?? doorTo('Fly', 'events');
        return doorTo('Fly', 'events');
      },
      hints: [
        'The ⋯ of **🎯 When this is tapped** → **📋 Copy**.',
        'Then ‹ back to the room, tap the 🪰, **⚡ Events** on its bar, and **📋 Paste** beside ＋ Add event.',
      ],
      check: (c) => !!c.obj('Fly')?.events.some((e) => e.type === 'tapSelf' && e.actions.length > 0),
      doIt: (c) => {
        const fly = c.obj('Fly')!;
        if (!fly.events.some((e) => e.type === 'tapSelf' && e.actions.length > 0)) {
          const from = c.ev('Frog', 'tapSelf') ?? evt('tapSelf', [blk('beep', { pitch: 520, length: 0.08 }), blk('addScore', { amount: 1 })]);
          const copy = JSON.parse(JSON.stringify(from)) as EventDef;
          delete copy.group;
          delete copy.off;
          fly.events.push(copy);
        }
        state.selectedObjectId = fly.id;
        changed('inspector');
        return 'I copied **🎯 When this is tapped** into the 🪰’s events.';
      },
    },
    playStep('lt6-play', '▶ **Play**: the 🐸 hops no more (its ⏱️ is off). Tap the 🪰 — its copied event scores too.',
      (g) => g.score > 0,
      (g) => { g.score += 1; },
      'I scored one for you — tap the 🪰 yourself.',
      { hints: ['Tap the 🪰 itself.'] }),
  ],
  learned: [
    '**🗂 A group** folds events that go together under a name; its own ⋯ renames it, switches it all off, copies or ungroups it.',
    '**⏸ Switch off** keeps an event but leaves it out of the game (OFF); tap OFF to switch it on.',
    '**📋 Copy** an event (or a group, or a block) and **📋 Paste** it into any node.',
  ],
  recap: ['Try next: the group’s ⋯ › **📋 Copy the group**, and paste all of Moving into the 🪰.'],
});
