// tutorial/lessons/sayIt.ts
// ------------------------------------------------------------
// ⏱ LESSON: 💬 SAY IT. A piggy bank in a room, and a 🪙 Coin node with no copies yet. Typed in the 💬 over the room,
// "place 3 coins" puts three in it (said back first, then 👀 looked at: making copies is a big change); typed in a
// coin's own ⚡ Events box, "when tapped add 1 to the score" becomes its event and block. Then ▶ Play and tap them.
// Every check reads the project; every 🪄 Do it for me makes the same changes through the operations layer (ops/).
//
// Also here, for the other lessons on the new ways to build (command.ts, mechanic.ts, assistant.ts, check.ts): what
// Say it's boxes and 👀 Review changes are pointed at by, and the way through a box to the change it makes.
// ------------------------------------------------------------
import { state } from '../../editor/state';
import { ensureBlock, ensurePlaced } from '../ops';
import { SEL, firstReachable, lesson, lessonProject, node, openEventsStep, playStep, viaDoor } from './kit';

// ============================================================
// Selectors (each the editor's own: scripts/test-lessons2.mts checks them against its source)
// ============================================================
/** 💬 What a Say it lesson points at. */
export const SAY_SEL = {
  /** 💬 The round button over the room that opens its box. */
  fab: '[data-role="fab-say"]',
  /** The box's dock over the room, and the box at the top of a node's ⚡ Events (shown big). */
  room: '.stage-say',
  events: '.evv-say',
  /** Where it's typed, and a reading that can be made (a refused one is disabled). */
  input: '[data-role="say2-input"]',
  reading: '.say2-reading:not([disabled])',
} as const;

/** 👀 Review changes' ✓ Apply, or the 👻 preview's (a big list of changes is looked at first). */
export const APPLY_SEL = '[data-role="ops-apply"] || [data-role="ghost-apply"]';
/** A sheet's ✕ (the one over everything). */
export const SHEET_CLOSE = '.sheet-backdrop .sheet-head .icon-btn';

/** What's typed in a box now ('' when there's no page, or no box). */
export function typedIn(sel: string): string {
  if (typeof document === 'undefined') return '';
  const el = document.querySelector(sel) as HTMLInputElement | null;
  return typeof el?.value === 'string' ? el.value : '';
}

/**
 * The way through a Say it box to the change: 👀 ✓ Apply when it's asking; the reading once what's typed has these
 * words in it; else the box itself. Null: the box isn't on the screen.
 */
export function sayFlow(box: string, wanted: RegExp): string | null {
  const apply = firstReachable(APPLY_SEL);
  if (apply) return apply;
  const input = `${box} ${SAY_SEL.input}`;
  if (wanted.test(typedIn(input))) {
    const reading = firstReachable(`${box} ${SAY_SEL.reading}`);
    if (reading) return reading;
  }
  return firstReachable(input);
}

/** Where the three coins go (their middles), in a room 800 by 400. GAME TUNING: round the piggy bank. */
const COIN_SPOTS: [number, number][] = [[220, 120], [580, 120], [400, 320]];

/** ⏱ 💬 Say it: “place 3 coins” over the room, “when tapped add 1 to the score” in a coin’s events, ▶ Play. */
export const SAY_IT_LESSON = lesson({
  id: 'lesson-say-it', icon: '💬', title: 'Say it', minutes: 2, level: 'Start', topic: 'building',
  about: 'Type what you want in plain words: “place 3 coins”, then “when tapped add 1 to the score”.',
  feature: 'say-it',
  start: () => lessonProject('Say it', '#1f2a44', [
    node('piggy', 'Piggy', { emoji: '🐷', w: 64, h: 64 }),
    node('coin', 'Coin', { emoji: '🪙', w: 32, h: 32 }),
  ], [{ node: 'Piggy', x: 368, y: 168 }]),
  steps: [
    {
      id: 'ls-place', where: 'room',
      say: 'Tap **💬** at the bottom right of the room and type **place 3 coins**. It says what it understood: tap that (or Enter), then **✓ Apply**.',
      tip: 'Plain words in, changes out — said back first, so you know what it heard. Placing copies makes something new, so it’s looked at first (👀 Review changes): one ↶ undo takes it all back.',
      target: () => sayFlow(SAY_SEL.room, /coin/i) ?? (state.eventsView ? firstReachable(SEL.evBack) : null) ?? SAY_SEL.fab,
      hints: [
        '**💬** is the round button at the bottom right of the room (beside 🧭).',
        'Type **place 3 coins**: under the box it says “Place 3 Coin in the room.” Tap that line, then **✓ Apply**.',
      ],
      check: (c) => c.placed('Coin') >= 3,
      doIt: () => {
        ensurePlaced('Coin', 3, COIN_SPOTS);
        return 'I placed 3 🪙 Coins in the room — the change “place 3 coins” makes.';
      },
    },
    openEventsStep('ls-events', 'Coin', '🪙', {
      say: 'Tap a 🪙 in the room, then **⚡ Events** on the bar that floats by it: its events, big — with a **💬** box of their own at the top.',
      tip: 'Said in a node’s events, it goes in that node’s events.',
    }),
    viaDoor({
      id: 'ls-say', where: 'inspector', obj: 'Coin',
      say: 'In the **💬** box at the top of its events, type **when tapped add 1 to the score**, then tap what it understood.',
      tip: 'It becomes an event and a block: **🎯 When this is tapped** · **Add 1 to score** — open them and change them like any others.',
      target: () => sayFlow(SAY_SEL.events, /tap/i) ?? `${SAY_SEL.events} ${SAY_SEL.input}`,
      hints: [
        'The 💬 box is at the top of the 🪙’s events, under its name.',
        'It says back “🎯 When this is tapped: add 1 to the score.” — tap that (then **✓ Apply** if it asks).',
      ],
      check: (c) => !!c.block('Coin', 'tapSelf', 'addScore'),
      doIt: () => {
        ensureBlock('Coin', 'tapSelf', 'addScore', { amount: 1 });
        return 'I put **🎯 When this is tapped → Add 1 to score** in the 🪙’s events — what “when tapped add 1 to the score” makes.';
      },
    }, 'Coin', 'events'),
    playStep('ls-play', '▶ **Play** and tap the 🪙 coins: each tap adds 1 to the score.',
      (g) => g.score > 0,
      (g) => { g.score += 1; },
      'I scored a point for you — tap a 🪙 yourself and watch the score.',
      { hints: ['**▶ Play** is at the top right (and over the events, while they’re shown big).', 'Tap a 🪙 itself, not the room round it.'] }),
  ],
  learned: [
    '**💬 Say it** turns plain words into changes: “place 3 coins”, “make the coin red”, “when tapped add 1 to the score”.',
    'It says back what it understood before anything changes — and what it didn’t catch, it says.',
    'Over the room it changes the game; in a node’s **⚡ Events** box its blocks go in that node.',
  ],
  recap: ['Try next: **make the coin red** over the room, or a line of code in its events box: **score += 5**.'],
});
