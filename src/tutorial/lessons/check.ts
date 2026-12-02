// tutorial/lessons/check.ts
// ------------------------------------------------------------
// ⏱ LESSON: 🩺 CHECK MY GAME. A volcano that should throw rocks every 0.6 seconds -- but its Create block names "Rok",
// and the node is "Rock": none ever come. ⚙️ Game › 🩺 Check my game finds it (⛔ there's no node called “Rok”, did you
// mean Rock?) and its fix, ✏️ Use Rock, puts the name right. Then the volcano's events show the block it fixed, and
// ▶ Play: rocks.
//
// CHECK: the project checker itself (checker/ CHECKER.checkProject) finds no missing node. 🪄 Do it for me takes the
// checker's own fix: its changes, through the operations layer. (The checker is pure and quick -- no page, no editor
// state -- and is read only when a step is checked.)
// ------------------------------------------------------------
import type { Project } from '../../types';
import type { Issue } from '../../checker/types';
import { CHECKER } from '../../checker';
import { applyOps } from '../../ops';
import { changed, state } from '../../editor/state';
import { blk, evt, firstReachable, has, lesson, lessonProject, node, openEventsStep, playStep } from './kit';
import { APPLY_SEL, SHEET_CLOSE } from './sayIt';

// ============================================================
// Selectors (each the editor's own: scripts/test-lessons2.mts checks them against its source)
// ============================================================
/** 🩺 What the check lesson points at. */
export const CHECK_SEL = {
  /** ⚙️ Game › 🩺 Check my game. */
  open: '[data-role="game-check"]',
  /** Its sheet, and the fix of a ⛔ name that isn't a node. */
  sheet: '[data-role="checker"]',
  fix: '.chk-issue[data-rule="missing-node"] [data-role="checker-fix"]',
  /** ■ Stop, over the game being played. */
  stop: '[data-tut="stop"]',
} as const;

/** What the checker finds named that isn't a node (its ⛔ and ⚠️ "missing-node" issues). */
export function missingNodes(p: Project): Issue[] {
  return CHECKER.checkProject(p).filter((i) => i.rule === 'missing-node');
}

/** ⏱ 🩺 Check my game: “Rok” found and fixed by the checker, the block it changed seen, ▶ Play. */
export const CHECK_LESSON = lesson({
  id: 'lesson-check', icon: '🩺', title: 'Check my game', minutes: 2, level: 'Start', topic: 'building',
  about: 'It reads your whole game and finds what won’t work — here a name that isn’t a node — with a fix for each.',
  feature: 'check',
  start: () => lessonProject('Check', '#3a2420', [
    node('volcano', 'Volcano', { emoji: '🌋', w: 96, h: 72 }, [
      evt('timer', [blk('spawn', { object: 'Rok', x: 'self.x + 32', y: 'self.y' })], '0.6'),
    ]),
    node('rock', 'Rock', { emoji: '🪨', w: 32, h: 32 }, [
      evt('create', [blk('setSpeed', { h: 'random(-3, 3)', v: -7 }), blk('gravity', { g: 0.25 })]),
      evt('offscreen', [blk('destroySelf')]),
    ]),
  ], [{ node: 'Volcano', x: 352, y: 300 }]),
  steps: [
    {
      id: 'lk-fix', where: (c) => (c.game ? 'play' : has(CHECK_SEL.sheet) ? 'sheet' : 'game'),
      say: 'The 🌋 should throw 🪨 rocks, but none ever come. Tap **⚙️ Game** › **🩺 Check my game**: under ⛔ Problems, tap its fix, **✏️ Use Rock**.',
      tip: 'It reads the whole game — names, blocks, behaviours, rules, rooms — and offers a fix for each problem, its changes looked at first when they’re big. Only what’s written is checked: what code does as it runs isn’t.',
      target: (c) => (c.game ? CHECK_SEL.stop : firstReachable(APPLY_SEL) ?? firstReachable(CHECK_SEL.fix) ?? CHECK_SEL.open),
      hints: [
        'Held upright: the **⚙️ Game** tab at the bottom; sideways: **Game** at the top of the right panel. **🩺 Check my game** is first in it.',
        'Under **⛔ Problems**: “there’s no node called “Rok” (did you mean Rock?)” — tap **✏️ Use Rock**.',
      ],
      check: (c) => missingNodes(c.p).length === 0,
      doIt: () => {
        for (const it of missingNodes(state.project)) {
          if (!it.fix?.ops?.length) continue;
          const res = applyOps(state.project, it.fix.ops, { room: state.roomId });
          if (!res.ok) throw new Error(`Lesson step: ${res.problem}`);
        }
        changed('all');
        return 'I took the checker’s fix, **✏️ Use Rock**: the 🌋’s **Create** block makes **Rock** now, not “Rok”.';
      },
    },
    (() => {
      const look = openEventsStep('lk-look', 'Volcano', '🌋', {
        say: 'See what it changed: tap the 🌋 in the room, then **⚡ Events** — its **⏱️ Every 0.6 seconds** creates **Rock** now.',
        tip: '**📍 Go there** in the checker takes you straight to a problem’s block, too.',
      });
      const inner = look.target;
      // (its sheet left open over everything: its ✕ first)
      return { ...look, target: (c) => (has(CHECK_SEL.sheet) ? firstReachable(SHEET_CLOSE) : null) ?? (typeof inner === 'function' ? inner(c) : inner ?? null) };
    })(),
    playStep('lk-play', '▶ **Play**: rocks pour out of the 🌋 now.',
      (g) => g.count('Rock') >= 2,
      (g) => { const v = g.all('Volcano')[0]; if (v) { g.spawn('Rock', v.x + 32, v.y); g.spawn('Rock', v.x + 48, v.y); } },
      'I threw two for you — they come every 0.6 seconds by themselves.',
      { hints: ['Just watch: a 🪨 every 0.6 seconds.'] }),
  ],
  learned: [
    '**🩺 Check my game** (⚙️ Game, or File) reads the whole game: ⛔ problems, ⚠️ warnings, 💡 tips.',
    'Each with a fix where there’s a clear one — looked at first, one ↶ undo — and **📍 Go there**.',
    'Names must match exactly: “Rok” is not “Rock”, and “rock” isn’t either.',
  ],
  recap: ['Try next: its 💡 tips — **🏁 Set up win & lose** asks the 🧭 a few questions.'],
});
