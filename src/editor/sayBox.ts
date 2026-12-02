// editor/sayBox.ts
// ------------------------------------------------------------
// 💬 SAY IT 2's BOX: over the room, and at the top of a node's events. Type (or dictate) what you want -- "when this is
// tapped add 1 to the score and play pop", "make the rock red", "place 3 coins", "hp -= 1" -- and what it understood
// shows as you type: in words, with the changes it would make. A tap on a reading makes it; Enter / ➤ makes it only when
// it's SURE (every word caught, nothing guessed -- a default filled in is fine -- no question) -- otherwise it asks for a tap. Small, clear changes at
// once (↶ to undo), big ones looked at first (👀 Review changes). It never pretends: what it didn't catch is said.
// The parser is say/ (no AI); what it makes goes through the operations layer (editor/opsRun.ts).
// ------------------------------------------------------------
import type { Op, OpLine, OpsResult } from '../ops/types';
import type { Here, SayAnswer, SayReading } from '../say/types';
import { h } from '../ui';
import { opLineEl } from './opsRun';
import './sayBox.css';

/** What the box needs from the editor (the lead's wiring: editor.ts / inspector.ts). */
export interface SayBoxHooks {
  /** Over the room, or in a node's events (the placeholder and the hint differ). */
  where: 'room' | 'events';
  /** Where it's said: the node picked, the event shown, the room. */
  here(): Here;
  /** Read what's typed (Say it 2 with the packs that are on; a line of code through the GML reader). */
  read(text: string, here: Here): SayAnswer;
  /** The changes a reading makes. */
  ops(reading: SayReading): Op[];
  /** What changes would do, in words (nothing changed). */
  check(ops: Op[]): OpsResult;
  /** Make them the editor's way: checked, 👀 looked at first when big, one undo step. null: refused or cancelled. */
  apply(ops: Op[], intro: string): Promise<OpsResult | null>;
  /** 🧭 Nothing caught: hand the words to the Forge Assistant (it knows workflows, and offers Forge AI). */
  toAssistant?(text: string): void;
}

/** The most change lines shown under a reading before "+ n more". */
const LINES_SHOWN = 3;
/**
 * How sure a reading must be for ➤ / Enter to make it without a tap on it: every word used (a word missed always
 * asks), and nothing guessed -- a sensible default filled in (×0.95 each: "when held" for half a second) is fine, a
 * guess (×0.85) asks. GAME TUNING.
 */
const SURE = 0.9;
/** How long after the last key it reads (ms): GAME TUNING. */
const READ_AFTER_MS = 140;

/** 💬 The box. */
export function sayBox(hooks: SayBoxHooks): HTMLElement {
  const results = h('div', { class: 'say2-results', 'data-role': 'say2-results' });
  let timer = 0;
  let last: { text: string; answer: SayAnswer } | null = null;

  const input = h('input', {
    class: 'say2-input', type: 'text', enterkeyhint: 'go', 'data-role': 'say2-input',
    placeholder: hooks.where === 'room' ? '💬 Say it: place 3 coins · make the rock red' : '💬 Say it: when tapped add 1 to the score',
    spellcheck: false, autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off', 'aria-label': 'Say it in plain words',
    oninput: () => { clearTimeout(timer); timer = window.setTimeout(draw, READ_AFTER_MS); },
    onkeydown: (e: KeyboardEvent) => {
      if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); draw(); first(); }
      if (e.key === 'Escape') { input.value = ''; draw(); }
    },
  }) as HTMLInputElement;
  const go = h('button', { class: 'say2-go', type: 'button', 'aria-label': 'Do it', 'data-role': 'say2-go', onclick: () => { clearTimeout(timer); draw(); first(); } }, '➤');

  /** The best reading, made (Enter / ➤) -- ONLY when it's sure: every word caught and nothing guessed. A question
   *  (which event? which node?) or a best guess that left words out is never made by ➤: those are tapped, the
   *  reading the maker means, having seen what it would do. (Found playtesting: ➤ made a question's FIRST option --
   *  "when the Start button is tapped go on" became "When created: go to the next room", the title screen skipped --
   *  and a best guess that dropped "at a random x at the top", each shown done with a ✅.) */
  function first() {
    const a = last?.answer;
    const best = a?.kind === 'readings' ? a.readings[0] : undefined;
    if (best && best.sure >= SURE && !best.missed.length) {
      results.querySelector<HTMLButtonElement>('.say2-reading:not([disabled])')?.click();
      return;
    }
    if (!a || a.kind === 'none') return;
    results.querySelector('.say2-hint')?.remove();
    results.prepend(h('p', { class: 'say2-hint', 'data-role': 'say2-hint' }, a.kind === 'ask'
      ? '👆 Which one? Tap it (nothing is made until you do).'
      : `⚠️ Not sure I got all of that${best?.missed.length ? ` (didn’t catch: ${best.missed.join(' ')})` : ''}. Tap the reading you mean, or say it another way.`));
    results.classList.remove('say2-nudge');
    void results.offsetWidth;
    results.classList.add('say2-nudge');
  }

  /** A reading's changes, in words -- or why they can't be made. */
  function linesOf(reading: SayReading): { lines: OpLine[]; problem: string | null; ops: Op[] } {
    const ops = hooks.ops(reading);
    const r = hooks.check(ops);
    return r.ok ? { lines: r.lines, problem: null, ops } : { lines: r.lines, problem: r.problem, ops };
  }

  /** One reading, as a button that makes it. */
  function readingEl(reading: SayReading, label: string): HTMLElement {
    const { lines, problem, ops } = linesOf(reading);
    const shown = lines.slice(0, LINES_SHOWN);
    return h('button', {
      class: 'say2-reading' + (problem ? ' refused' : ''), type: 'button', disabled: !!problem || !ops.length, 'data-role': 'say2-reading',
      onclick: async () => {
        const res = await hooks.apply(ops, reading.said);
        if (res) {
          input.value = '';
          results.replaceChildren(h('p', { class: 'say2-done', 'data-role': 'say2-done' }, reading.missed.length
            ? `⚠️ Made: ${reading.said} (didn’t catch: ${reading.missed.join(' ')}; ↶ to undo)` : `✅ ${reading.said}`));
          last = null;
        } else {
          // (cancelled: the sentence is kept, selected -- typing replaces it; new words went into its middle and the
          // next review mixed both sentences: found playtesting)
          try { input.focus(); input.select(); } catch { /* fine */ }
        }
      },
    },
      h('span', { class: 'say2-tag' }, label),
      h('span', { class: 'say2-said' }, reading.said),
      problem ? h('span', { class: 'say2-problem' }, `✋ ${problem}`) : h('ul', { class: 'ops-list say2-lines' }, shown.map(opLineEl),
        lines.length > shown.length && h('li', { class: 'say2-more' }, `+ ${lines.length - shown.length} more`)),
      reading.missed.length > 0 && h('span', { class: 'say2-missed' }, `didn’t catch: ${reading.missed.join(' ')}`));
  }

  function draw() {
    const text = input.value.trim();
    if (!text) { results.replaceChildren(); last = null; return; }
    if (last && last.text === text) return;
    let answer: SayAnswer;
    try { answer = hooks.read(text, hooks.here()); }
    catch (err) { answer = { kind: 'none', missed: [], hint: `Something went wrong reading that (${(err as Error).message}).` }; }
    last = { text, answer };
    if (answer.kind === 'none') {
      const text = input.value.trim();
      results.replaceChildren(h('p', { class: 'say2-none', 'data-role': 'say2-none' },
        answer.missed.length ? `I didn’t catch: ${answer.missed.join(' ')}. ` : 'Nothing caught yet. ', answer.hint,
        hooks.toAssistant && text.split(/\s+/).length >= 3 && h('button', { class: 'btn small say2-ask-forge', type: 'button', 'data-role': 'say2-to-assistant', onclick: () => hooks.toAssistant!(text) }, '🧭 Ask the assistant')));
      return;
    }
    if (answer.kind === 'ask') {
      results.replaceChildren(h('div', { class: 'say2-ask', 'data-role': 'say2-ask' },
        h('p', { class: 'say2-question' }, `🤔 ${answer.question}`),
        h('div', { class: 'say2-options' }, answer.options.map((o) => readingEl(o.reading, o.label)))));
      return;
    }
    results.replaceChildren(...answer.readings.map((r, i) => readingEl(r, i === 0 ? (r.sure >= 0.99 ? 'Do it' : 'Best guess') : 'Or')));
  }

  return h('div', { class: `say2 say2-${hooks.where}`, 'data-role': `say2-${hooks.where}` },
    h('div', { class: 'say2-row' }, input, go),
    results);
}
