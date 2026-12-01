// tutorial/lessons/timer.ts
// ------------------------------------------------------------
// ⏱ LESSON: ⏱ EVERY FEW SECONDS. A cloud that drifts to and fro, and a raindrop that falls and tidies itself away:
// the cloud gets ⏱️ Every 0.5 seconds → Create a Drop right where it is -- a spawner on a timer.
// ------------------------------------------------------------
import { blockWith, addEvent, setEventParam } from '../steps';
import { blk, evt, lesson, lessonProject, node, playStep, viaDoor } from './kit';

export const TIMER_LESSON = lesson({
  id: 'lesson-timer', icon: '⏱', title: 'Every few seconds', minutes: 2, level: 'Start', topic: 'events',
  about: 'A spawner on a timer: ⏱️ Every … seconds → Create … .',
  feature: 'repeat', also: ['spawn'], events: ['timer', 'atTime', 'alarm'],
  start: () => lessonProject('Timer', '#203247', [
    node('cloud', 'Cloud', { emoji: '☁️', w: 96, h: 60 }, [
      evt('create', [blk('setSpeed', { h: 2.5, v: 0 })]),
      evt('step', [blk('bounceEdges')]),
    ]),
    node('drop', 'Drop', { emoji: '💧', w: 24, h: 24 }, [
      evt('create', [blk('gravity', { g: 0.15 })]),
      evt('offscreen', [blk('destroySelf')]),
    ]),
  ], [{ node: 'Cloud', x: 352, y: 16 }]),
  steps: [
    viaDoor(addEvent('lr-every', 'Cloud', 'timer', 'Give the ☁️ an **⏱️ Every … seconds** event: its events (⚡ on its bar), **＋ Add event**.'), 'Cloud', 'events'),
    viaDoor(setEventParam('lr-secs', 'Cloud', 'timer', (v) => Number(v) >= 0.2 && Number(v) <= 0.9, '0.5',
      'Make it every **0.5** seconds: the box on the event’s own line.',
      ['The box is in the event’s WHEN, beside its words.', 'Type **0.5** and tap away. (1-3 would wait a new random time each go.)']), 'Cloud', 'events'),
    viaDoor(blockWith('lr-make', 'Cloud', 'timer', 'spawn', { object: 'Drop' }, {
      match: [], find: 'create',
      say: 'In it, **＋ Add action** → **Create … at x … y …** with **Drop**: x self.x, y self.y is right where the cloud is.',
      tip: 'The 💧 falls by itself (its ✨ When created sets gravity) and goes when it leaves the screen.',
      hints: ['**＋ Add action** in the ⏱️ event (🔍 **create**).', 'Open the block: its **Object** is **Drop**; leave x and y as they are.'],
    }), 'Cloud', 'events'),
    playStep('lr-play', '▶ **Play**: a 💧 every half second, from wherever the cloud has drifted.',
      (g) => g.count('Drop') >= 2,
      (g) => { const c = g.all('Cloud')[0]; if (c) { g.spawn('Drop', c.x + 20, c.y + 30); g.spawn('Drop', c.x + 50, c.y + 30); } },
      'I let two fall for you — they come every half second by themselves.',
      { hints: ['Just watch: they come by themselves.'] }),
  ],
  learned: [
    '**⏱️ Every … seconds** runs again and again by itself (REPEAT): a spawner, a shot, a wave.',
    '**1-3** in its box waits a new random time each go.',
    '**Create … at x self.x y self.y** makes a copy right where this one is.',
  ],
  recap: ['Try next: **Only continue if there are fewer than 20 Drop** first in it, so they never pile up.'],
});
