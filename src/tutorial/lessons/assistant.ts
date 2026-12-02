// tutorial/lessons/assistant.ts
// ------------------------------------------------------------
// ⏱ LESSON: 🧭 THE FORGE ASSISTANT. A bear you can drag about (🎮 playable, ✋ draggable), and nothing to collect. The
// 🧭 asked for "Coins to collect" runs its 🪙 Collectibles workflow (workflows/defs/collectibles.ts): What's collected?
// (＋ Coin, a node it makes), Who picks up a Coin? (the 🐻, a node of your own as an answer), and ⏭ Skip for the rest
// -- each part built as it's answered (🤝 With me, its usual way). Then the coins in the room, and ▶ Play.
//
// CHECKS read the project: a Coin node; then on it the 💰 Collectible behaviour, with copies placed. 🪄 Do it for me
// makes the same changes the workflow makes -- its own changes, from the workflow engine (WORKFLOW_API.remainingOps),
// through the operations layer -- and its first step also asks the 🧭 for coins, so the conversation goes on from
// "Who picks up a Coin?" (the assistant is loaded when first wanted, as the editor loads it).
// ------------------------------------------------------------
import type { Op } from '../../ops/types';
import { applyOps } from '../../ops';
import { usesOf } from '../../behaviours';
import { WORKFLOW_API, readyParts } from '../../workflows';
import { changed, state } from '../../editor/state';
import { isUpright } from '../hooks';
import { SEL, assetSel, firstReachable, has, lesson, lessonProject, markSel, node, pickCopy, pickedIs, playStep, reachable, spotOn, traySel } from './kit';
import { APPLY_SEL } from './sayIt';

// ============================================================
// Selectors (each the editor's own: scripts/test-lessons2.mts checks them against its source)
// ============================================================
/** 🧭 What the assistant lesson points at. */
export const ASSIST_SEL = {
  /** 🧭 over the room; minimised, its pill (sideways) or its slim bar (upright). */
  fab: '[data-role="fab-assistant"]',
  pill: '[data-role="assistant-pill"]',
  bar: '[data-role="assistant-bar"]',
  /** The assistant open (half or all of the screen). */
  open: '[data-role="assistant"][data-size="half"], [data-role="assistant"][data-size="full"]',
  /** Where a request is typed, the requests offered before anything's said, an answer offered, and ↘ down. */
  input: '[data-role="assistant-input"]',
  chip: '[data-role="assistant-quick-chip"]',
  choice: '[data-role="assistant-choice"]',
  min: '[data-role="assistant-min"]',
} as const;

/** The workflow the lesson asks for, and its answers: a Coin, picked up by the 🐻, the rest its own defaults. */
const WORKFLOW = 'pf.collectibles';
const ANSWERS = { item: 'Coin', by: 'Bear', points: 1, sound: 'ding', count: 5, respawn: 0 };

/** The assistant open, half or all of the screen. */
const assistantOpen = () => has(ASSIST_SEL.open);

/**
 * An answer the assistant offers now -- in the newest question's choices (an older, answered question's are passed
 * over), its id starting with one of these (the first that has one wins), its words matching -- marked, so it can be
 * pointed at (the choices have no names of their own but their ids: brain.ts cid).
 */
function chatChoice(key: string, prefixes: string[], words?: RegExp): string | null {
  if (typeof document === 'undefined') return null;
  const open = [...document.querySelectorAll<HTMLElement>(ASSIST_SEL.choice)].filter((b) => !b.closest('.fa-choices.done')).reverse();
  for (const pre of prefixes) {
    const hit = open.find((b) => (b.getAttribute('data-choice') ?? '').startsWith(pre) && (!words || words.test(b.textContent ?? '')) && reachable(b));
    if (hit) { hit.dataset.lessonMark = key; return markSel(key); }
  }
  return null;
}

/** The request offered before anything's said: Coins to collect (marked). */
function coinsChip(): string | null {
  if (typeof document === 'undefined') return null;
  const chip = [...document.querySelectorAll<HTMLElement>(ASSIST_SEL.chip)].find((b) => /coins to collect/i.test(b.textContent ?? '') && reachable(b));
  if (!chip) return null;
  chip.dataset.lessonMark = 'coins';
  return markSel('coins');
}

/** The way to the assistant: ‹ out of the events shown big, its pill or bar when it's down, else 🧭. */
const toAssistant = () => (state.eventsView ? firstReachable(SEL.evBack) : null) ?? firstReachable(ASSIST_SEL.pill, ASSIST_SEL.bar) ?? ASSIST_SEL.fab;

/**
 * The changes the 🪙 Collectibles workflow makes with these answers, from its own engine: its parts that are ready
 * (a question not answered counts at its default) -- or just these parts of them (0: the node collected).
 */
function workflowOps(answers: Record<string, unknown>, parts?: number[]): Op[] {
  const def = WORKFLOW_API.workflows().find((w) => w.id === WORKFLOW);
  if (!def) throw new Error(`Lesson step: there’s no workflow ${WORKFLOW}`);
  const run = WORKFLOW_API.startRun(def, 'for', state.project, answers);
  if (!parts) return WORKFLOW_API.remainingOps(run, def, state.project).ops;
  return readyParts(run, def, state.project).filter((x) => parts.includes(x.part)).flatMap((x) => x.ops);
}

/**
 * What the lesson does beyond the project: the 🧭 itself, loaded when first wanted (as the editor loads it -- and it
 * brings a stylesheet the lessons mustn't load as the editor starts). Nothing here is needed for a step to pass;
 * scripts/test-lessons2.mts stands in for it.
 */
export const ASSISTANT_UI = {
  /** 🧭 Coins asked for, a Coin given as what's collected: it goes on at "Who picks up a Coin?". */
  askForCoins(): void {
    void import('../../editor/assistantLink')
      .then((m) => m.startAssistantWorkflow(WORKFLOW, { item: 'Coin' }))
      .catch(() => { /* (no page to open it on) */ });
  },
};

/** ⏱ 🧭 The Forge Assistant: “Coins to collect”, its questions answered, the coins in the room, ▶ Play. */
export const ASSISTANT_LESSON = lesson({
  id: 'lesson-assistant', icon: '🧭', title: 'The Forge Assistant', minutes: 2, level: 'Start', topic: 'building',
  about: 'Ask it for “Coins to collect”, answer its questions, and see the coins in the room.',
  feature: 'assistant', also: ['collectible'],
  start: () => lessonProject('Assistant', '#203a3a', [
    node('bear', 'Bear', { emoji: '🐻', w: 64, h: 64 }, [], { playable: true, behaviours: [{ id: 'draggable', settings: {} }] }),
  ], [{ node: 'Bear', x: 120, y: 168 }]),
  steps: [
    {
      id: 'la-ask', where: () => (assistantOpen() ? 'sheet' : 'room'),
      say: 'Tap **🧭** at the bottom right of the room — the Forge Assistant — then **Coins to collect**. It asks **What’s collected?**: tap **＋ Coin (new)**.',
      tip: 'Ask it in your own words too: “coins to collect”, “add health”, “make my player move”. It asks a few questions, with your own nodes as answers, and builds each part as you answer (🤝 With me).',
      target: () => firstReachable(APPLY_SEL)
        ?? chatChoice('la-item', ['wf.opt|item|', 'wf.skip|item'], /coin/i)
        ?? (assistantOpen() ? coinsChip() ?? firstReachable(ASSIST_SEL.input) : null)
        ?? toAssistant(),
      hints: [
        '**🧭** is the round button at the bottom right of the room, beside 💬.',
        'No **Coins to collect** to tap? Type **coins to collect**, then ➤.',
        '“What’s collected?” — **＋ Coin (new)** (or **⏭ Skip**: the same), then **✓ Apply** if it asks. (In **⚡ For me** it asks nothing: it builds it all at once — **✓ Apply**.)',
      ],
      check: (c) => !!c.obj('Coin'),
      doIt: () => {
        // (its first part alone: the node collected -- the rest waits for the next questions)
        const ops = workflowOps({ item: 'Coin' }, [0]);
        const res = applyOps(state.project, ops.length ? ops : [{ op: 'node.ensure', name: 'Coin', look: { emoji: '🪙', w: 32, h: 32 } }], { room: state.roomId });
        if (!res.ok) throw new Error(`Lesson step: ${res.problem}`);
        changed('all');
        // (a question left waiting -- or none asked yet: the workflow (re)started at its next question)
        ASSISTANT_UI.askForCoins();
        return 'I made the 🪙 **Coin** — what “What’s collected? ＋ Coin” makes — and asked the 🧭 for coins: it goes on at “Who picks up a Coin?”.';
      },
    },
    {
      id: 'la-answer', where: () => (assistantOpen() ? 'sheet' : 'room'),
      say: '**Who picks up a Coin?** Tap your **🐻 Bear**. Then **⏭ Skip** the rest — 1 point, a ding, 5 coins, gone for good — and they’re in the room.',
      tip: '**⏭ Skip** takes what’s in its brackets: the usual answer. **↩ Back** changes the one before; **✕ Stop** puts it down (what it made stays).',
      target: () => firstReachable(APPLY_SEL)
        ?? chatChoice('la-by', ['wf.opt|by|'], /bear/i)
        ?? chatChoice('la-next', ['wf.skip|', 'wf.part|do|', 'wf.rest'])
        ?? (assistantOpen() ? firstReachable(ASSIST_SEL.input) : null)
        ?? toAssistant(),
      hints: [
        'Its questions come one at a time, each with its answers as buttons under it.',
        'Not asked anything? Ask it again: **coins to collect** — then **＋ Coin**, **🐻 Bear**, and **⏭ Skip**.',
      ],
      check: (c) => { const o = c.obj('Coin'); return !!o && usesOf(o).some((u) => u.id === 'collectible') && c.placed('Coin') >= 1; },
      doIt: () => {
        const res = applyOps(state.project, workflowOps(ANSWERS), { room: state.roomId });
        if (!res.ok) throw new Error(`Lesson step: ${res.problem}`);
        changed('all');
        return 'I built the rest as those answers would: 5 🪙 round the room, each **💰 Collectible** — picked up by the 🐻 for 1 point, with a ding. (The 🧭 may still be asking: answer on, or **✕ Stop**.)';
      },
    },
    {
      id: 'la-see', where: 'room',
      say: 'There they are: tap a 🪙 in the room. It’s a **Coin** with **💰 Collectible** on it — **🧲 Behaviours** on its bar says what it gives, and who picks it up.',
      tip: 'Ask again and it changes its settings and places more — never fewer: copies placed are yours to take away.',
      target: () => (assistantOpen() && isUpright() ? firstReachable(ASSIST_SEL.min) : null) ?? (state.eventsView ? firstReachable(SEL.evBack) : null) ?? spotOn('Coin') ?? firstReachable(traySel('Coin'), assetSel('Coin')),
      hints: ['**↘** puts the 🧭 down (its conversation is kept), so all of the room shows.', 'Tap one 🪙: a bar of buttons floats by it.'],
      check: () => pickedIs('Coin'),
      doIt: () => { pickCopy('Coin'); return 'I picked a 🪙 in the room: its bar floats by it — **🧲 Behaviours** shows its 💰 Collectible.'; },
    },
    playStep('la-play', '▶ **Play** and drag the 🐻 onto a 🪙: a ding, and a point.',
      (g) => g.score > 0,
      (g) => { g.score += 1; },
      'I scored one for you — drag the 🐻 into the rest.',
      { hints: ['Hold the 🐻 and drag it: it’s ✋ Draggable.'] }),
  ],
  learned: [
    '**🧭 The Forge Assistant** builds from a request: it asks a few questions, with your own nodes as answers.',
    '**⏭ Skip** takes the usual answer; **↩ Back** changes one; **✕ Stop** puts it down — what it made stays.',
    '**🎓 Teach me · 🤝 With me · ⚡ For me** at its top: how much it does for you.',
  ],
  recap: ['Try next: ask it to **add health** to the 🐻, or to **check my game**.'],
});
