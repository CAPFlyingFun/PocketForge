// tutorial/lessons/events.ts
// ------------------------------------------------------------
// ⏱ LESSON: ⚡ EVENTS AS SENTENCES — WHEN · IF · DO. A ladybird in a room, its events shown big; one event made as a
// sentence: WHEN it's tapped (🎯) · IF a coin toss says so (Only continue 50% of the time) · DO add 1 to the score.
// Then ▶ Play and tap it.
// ------------------------------------------------------------
import { isCheck, splitEvent } from '../../blocks';
import { changed } from '../../editor/state';
import { addBlock, addEvent } from '../steps';
import { ensureEvent } from '../ops';
import { SEL, evSel, has, lesson, lessonProject, node, openEventsStep, pickSel, playStep, viaDoor } from './kit';

export const EVENTS_LESSON = lesson({
  id: 'lesson-events', icon: '⚡', title: 'Events as sentences', minutes: 2, level: 'Start', topic: 'events',
  about: 'WHEN · IF · DO: add an event, a condition and an action, and play it.',
  feature: 'events', also: ['blocks', 'if-sections'], events: ['tapSelf'],
  start: () => lessonProject('Events', '#22314d', [
    node('bug', 'Bug', { emoji: '🐞', w: 64, h: 64 }),
  ], [{ node: 'Bug', x: 368, y: 168 }]),
  steps: [
    openEventsStep('le-open', 'Bug', '🐞', {
      tip: 'Each event reads like a sentence: **WHEN** it happens · **IF** it may go on · **DO** what it does.',
    }),
    viaDoor(addEvent('le-when', 'Bug', 'tapSelf', 'Tap **＋ Add event** and pick **🎯 When this is tapped** — that’s the WHEN.'), 'Bug', 'events'),
    viaDoor({
      id: 'le-if', where: 'inspector', obj: 'Bug',
      say: 'Under its WHEN, tap **＋ Add condition** and pick **Only continue … % of the time** — the IF: about half the taps get through.',
      tip: 'A condition is a check: when it isn’t true, the event stops there. **＋ Add condition** offers only checks.',
      target: () => (has(SEL.blockPicker) ? pickSel('ifChance') : `${evSel('tapSelf')} .add-cond`),
      hints: [
        '**＋ Add condition** is on the WHEN · IF side of the event (on the left, where there’s room).',
        'In the list, 🔍 search **time**: it’s **Only continue … % of the time**. Tap it, then tap it again (or ＋ Add).',
      ],
      check: (c) => { const ev = c.ev('Bug', 'tapSelf'); return !!ev && splitEvent(ev.actions).cond > 0; },
      doIt: () => {
        const ev = ensureEvent('Bug', 'tapSelf');
        if (!(ev.actions[0] && isCheck({ id: ev.actions[0].block }))) ev.actions.unshift({ block: 'ifChance', args: { percent: 50 } });
        changed('inspector');
        return 'I put **Only continue 50% of the time** in as its IF.';
      },
    }, 'Bug', 'events'),
    viaDoor(addBlock('le-do', 'Bug', 'tapSelf', 'addScore', {
      find: 'score',
      say: 'Now the DO: tap **＋ Add action** and pick **Add … to score**.',
      tip: 'DO is what it does, top to bottom. A block’s coloured word opens its box: 1 is a point a tap.',
    }), 'Bug', 'events'),
    playStep('le-play', '▶ **Play** and tap the 🐞 a few times: about half the taps score a point.',
      (g) => g.score > 0,
      (g) => { g.score += 1; },
      'I scored a point for you — tap it yourself and watch the score.',
      { hints: ['**▶ Play** is at the top right (and over the events, while they’re shown big).', 'Tap the 🐞 itself, not the room round it: a coin toss decides each tap.'] }),
  ],
  learned: [
    'An event is a sentence: **WHEN** (🎯 When this is tapped) · **IF** (Only continue 50% of the time) · **DO** (Add 1 to score).',
    '**＋ Add condition** offers only checks; **＋ Add action** offers everything.',
    'The tag in front says when it runs: ONCE, ALWAYS, REPEAT, WHILE, START, END.',
  ],
  recap: ['Try next: a **Beep** in its DO, or 50% made 20% (tap the coloured number).'],
});
