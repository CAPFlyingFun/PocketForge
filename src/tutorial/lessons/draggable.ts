// tutorial/lessons/draggable.ts
// ------------------------------------------------------------
// ⏱ LESSON: ✋ MAKE IT DRAGGABLE. A crate in a room: 🧲 Behaviours › ✋ Draggable, picked up after a hold (✊
// hold-to-move: a tap or a scroll never moves it), then ▶ Play and drag it.
// ------------------------------------------------------------
import { addBehaviourStep, behaviourSettingStep, lesson, lessonProject, movedFar, node, nudge, playStep } from './kit';

const DRAGGABLE = { id: 'draggable', icon: '✋', name: 'Draggable' };

export const DRAGGABLE_LESSON = lesson({
  id: 'lesson-draggable', icon: '✋', title: 'Make it draggable', minutes: 2, level: 'Builder', topic: 'behaviours',
  about: 'The ✋ Draggable behaviour, picked up after a hold: then play and drag it.',
  feature: 'behaviours', events: ['dragStart', 'dragging', 'dragEnd', 'holdSelf', 'releaseSelf'],
  start: () => lessonProject('Draggable', '#2c3b2a', [
    node('crate', 'Crate', { emoji: '📦', w: 56, h: 56 }),
  ], [{ node: 'Crate', x: 172, y: 172 }]),
  steps: [
    addBehaviourStep('ld-add', 'Crate', DRAGGABLE,
      'Make the 📦 draggable: tap it, then **🧲 Behaviours** on its bar, **＋ Add behaviour** → **✋ Draggable**.', {
        tip: 'A behaviour is a ready-made way to move or act, set by a few settings. It runs as events of its own: ℹ️ How it works shows them.',
        hints: [
          'Tap the 📦 in the room: **🧲 Behaviours** is on the bar that floats by it (or the **🧲 Behaviours** card in its settings).',
          '**＋ Add behaviour**, then **✋ Draggable** under 👆 Touch & placing.',
        ],
      }),
    behaviourSettingStep('ld-hold', 'Crate', DRAGGABLE, 'start', 'hold',
      'Set **Picked up** to **✊ after it’s held still** — hold-to-move: a quick tap or a scroll that starts on it never moves it.',
      'I set ✋ Draggable to pick it up after a 0.4 s hold.', {
        hints: [
          'It’s the first setting in the **✋ Draggable** card (tap its name if it’s folded).',
          'Choose **✊ after it’s held still (hold-to-move)**; **Held for** 0.4 s is right.',
        ],
      }),
    playStep('ld-play', '▶ **Play**: hold the 📦 still a moment — it lifts — then drag it somewhere and let go.',
      (g, c) => g.all('Crate').some((i) => i.dragging) || movedFar(g, c, 'Crate', 40),
      (g) => nudge(g.all('Crate')[0], 140, 0),
      'I slid the 📦 along for you — now hold it and drag it yourself.',
      {
        tip: 'Let go anywhere: it stays. (It goes back from where it can’t go: solid tiles, or nodes you name in its settings.)',
        hints: ['Keep your finger still on it for under half a second, then move.', 'With a mouse: hold the button down on it, then drag.'],
      }),
  ],
  learned: [
    '**🧲 Behaviours › ✋ Draggable** makes a node draggable — no events of your own.',
    '**✊ Hold-to-move**: picked up only after it’s held still, so taps and scrolls never move it.',
    'It lifts while it’s held, and goes back if it’s let go where it can’t go.',
  ],
  recap: ['Try next: its **📨 When dropped** chip adds an event for a sound, or **Moves: ↔ across only**.'],
});
