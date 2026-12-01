// tutorial/lessons/finger.ts
// ------------------------------------------------------------
// ⏱ LESSON: 👆 TAP AND FOLLOW THE FINGER. A bee: 🎯 When this is tapped → a Beep (a buzz), and 🔁 Every frame →
// Follow finger. Then ▶ Play: hold a finger down and it flies to it; tap it and it buzzes.
// ------------------------------------------------------------
import { addBlock, addEvent } from '../steps';
import { lesson, lessonProject, movedFar, node, nudge, playStep, viaDoor } from './kit';

export const FINGER_LESSON = lesson({
  id: 'lesson-finger', icon: '👆', title: 'Tap and follow the finger', minutes: 2, level: 'Start', topic: 'events',
  about: 'A tap event on a node, and a node that flies after your finger.',
  feature: 'finger', events: ['tapSelf', 'tapScreen'],
  start: () => lessonProject('Finger', '#2f3a52', [
    node('bee', 'Bee', { emoji: '🐝', w: 48, h: 48 }),
  ], [{ node: 'Bee', x: 376, y: 176 }]),
  steps: [
    viaDoor(addEvent('lf-tap', 'Bee', 'tapSelf', 'Give the 🐝 a **🎯 When this is tapped** event: its events (⚡ on its bar), **＋ Add event**.'), 'Bee', 'events'),
    viaDoor(addBlock('lf-buzz', 'Bee', 'tapSelf', 'beep', {
      find: 'beep', say: 'In it, **＋ Add action** → **Beep**: a buzz each time it’s tapped.',
      tip: '🎯 When **this** is tapped rings on a quick tap on the 🐝; 👆 When **screen** is tapped, on a tap anywhere.',
    }), 'Bee', 'events'),
    viaDoor(addEvent('lf-every', 'Bee', 'step', 'Now **＋ Add event** → **🔁 Every frame**: it runs 60 times a second.'), 'Bee', 'events'),
    viaDoor(addBlock('lf-follow', 'Bee', 'step', 'followFinger', {
      find: 'finger', say: 'In it, **＋ Add action** → **Follow finger**: while a finger is down, the 🐝 flies toward it.',
      tip: 'Its Speed is how fast it flies: 5 pixels a frame.',
    }), 'Bee', 'events'),
    playStep('lf-play', '▶ **Play**: hold a finger down and move it — the 🐝 follows. Tap the 🐝 itself for a buzz.',
      (g, c) => movedFar(g, c, 'Bee', 60),
      (g) => nudge(g.all('Bee')[0], -150, 40),
      'I flew the 🐝 a little way for you — now hold your finger down somewhere.',
      { hints: ['Touch and hold anywhere in the game: the 🐝 flies there.', 'With a mouse: hold the button down.'] }),
  ],
  learned: [
    '**🎯 When this is tapped** rings on a quick tap on it; **👆 When screen is tapped** on a tap anywhere.',
    '**Follow finger** in 🔁 Every frame flies toward the finger while it’s down.',
    '**✋ Move with the finger** (in ✋ While this is dragged) moves it exactly with the finger instead.',
  ],
  recap: ['Try next: **🎯 Face the finger** in Every frame, so it turns toward where you touch.'],
});
