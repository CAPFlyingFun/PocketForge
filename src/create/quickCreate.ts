// create/quickCreate.ts
// ------------------------------------------------------------
// ⚡ QUICK CREATE: a playable game in a few taps.
//   1. GENRE CARDS: a card for each kind of game (create/genres.ts) -- its icon, its name, what it is, how it's won.
//   2. ITS FEW QUESTIONS, their defaults already filled: chips for a choice and yes / no, − ＋ and a box for a number,
//      its name. A question that only matters for some answers shows when they're picked. ⚡ Just make it takes the
//      usual answers; ✨ Make my game takes yours.
//   3. THE GAME MADE (create/assemble.ts) -- and opened: hooks.open(project).
// One sheet (ui.ts sheet), its page swapped as it goes; ‹ goes back a page. What can't be made is said in the sheet,
// in words (AssembleError), never guessed round.
//
// Phone first: 430 × 932 upright (cards two across) and 932 × 430 sideways (four across, the sheet scrolls); every
// target 44 px; the editor's own colours (style.css). Every control has a data-role.
// ------------------------------------------------------------
import './create.css';
import type { Project } from '../types';
import type { WorkflowApi, WorkflowStep } from '../workflows/types';
import { WORKFLOW_API } from '../workflows/index';
import { h, mount, sheet, toast } from '../ui';
import { GENRES, type GenreDef } from './genres';
import { AssembleError, assembleGame, checkAnswers, conditionHolds } from './assemble';

/** What ⚡ Quick Create asks of the editor. */
export interface QuickCreateHooks {
  /** 🎮 The game made, opened in the editor (as a new game of Your games); `made`: what was made, a line a step. */
  open(project: Project, made: string[]): void | Promise<void>;
  /** ‹ Back to where it was opened from (✨ New project) -- left out, no ‹ on the first page. */
  back?(): void;
}

/** A number question's − ＋ step: 1 for a small range, more for a big one. GAME TUNING. */
export function stepOf(q: WorkflowStep): number {
  const range = (q.max ?? 100) - (q.min ?? 0);
  return range <= 100 ? 1 : range <= 400 ? 5 : 10;
}
/** A number kept in a question's range, on its step from its smallest (a typed one is kept as typed: checked later). */
export function nudge(q: WorkflowStep, value: unknown, by: number): number {
  const n = Number(value);
  const lo = q.min ?? -Infinity, hi = q.max ?? Infinity;
  const base = Number.isFinite(n) ? n : Number(q.default ?? 0);
  return Math.max(lo, Math.min(hi, base + by));
}

/** One question as the sheet draws it (chips, − ＋, a box or text): `pick` hears each answer. Also the 💬 Say it builder's. */
export function questionRow(q: WorkflowStep, value: unknown, pick: (q: WorkflowStep, value: unknown) => void): HTMLElement {
  const label = h('span', { class: 'qc-ask', id: `qc-ask-${q.id}` }, q.ask);
  let control: HTMLElement;
  if (q.kind === 'choice' || q.kind === 'bool') {
    const options = q.kind === 'bool' ? [{ value: 'true', label: 'Yes', icon: '✅' }, { value: 'false', label: 'No', icon: '🚫' }] : (q.options ?? []);
    control = h('div', { class: 'qc-chips', role: 'radiogroup', 'aria-labelledby': `qc-ask-${q.id}` },
      options.map((o) => {
        const on = String(value) === o.value;
        return h('button', {
          class: 'qc-chip' + (on ? ' on' : ''), role: 'radio', 'aria-checked': String(on), 'data-role': 'qc-option', 'data-question': q.id, 'data-value': o.value,
          onclick: () => pick(q, q.kind === 'bool' ? o.value === 'true' : o.value),
        }, o.icon && h('span', { class: 'qc-chip-icon', 'aria-hidden': 'true' }, o.icon), o.label);
      }));
  } else if (q.kind === 'number') {
    const step = stepOf(q);
    const input = h('input', {
      class: 'qc-num-input', type: 'number', inputmode: 'decimal', value: String(value ?? ''), min: q.min, max: q.max, step,
      'aria-labelledby': `qc-ask-${q.id}`, 'data-role': 'qc-number', 'data-question': q.id,
      onchange: () => pick(q, input.value),
    }) as HTMLInputElement;
    control = h('div', { class: 'qc-num' },
      h('button', { class: 'qc-num-btn', 'aria-label': 'Less', 'data-role': 'qc-less', 'data-question': q.id, disabled: q.min !== undefined && Number(value) <= q.min, onclick: () => pick(q, nudge(q, value, -step)) }, '−'),
      input,
      h('button', { class: 'qc-num-btn', 'aria-label': 'More', 'data-role': 'qc-more', 'data-question': q.id, disabled: q.max !== undefined && Number(value) >= q.max, onclick: () => pick(q, nudge(q, value, step)) }, '＋'));
  } else {
    const input = h('input', {
      class: 'qc-text', type: 'text', value: String(value ?? ''), 'aria-labelledby': `qc-ask-${q.id}`, 'data-role': 'qc-text', 'data-question': q.id,
      onchange: () => pick(q, input.value),
    }) as HTMLInputElement;
    control = input;
  }
  return h('div', { class: 'qc-q', 'data-question': q.id }, label, control);
}

/**
 * ⚡ Open Quick Create (over whatever is on the screen). `start`: a genre's id, to open on its questions.
 * Returns close().
 */
export function openQuickCreate(hooks: QuickCreateHooks, opts: { start?: string; api?: WorkflowApi } = {}): () => void {
  const api = opts.api ?? WORKFLOW_API;
  const page = h('div', { class: 'qc', 'data-role': 'quick-create' });
  const close = sheet('⚡ Quick Create', page, { wide: true });
  const first = opts.start ? GENRES.find((g) => g.id === opts.start) : undefined;
  if (first) showQuestions(first); else showGenres();

  // ---------- 1. the genre cards ----------
  function showGenres() {
    mount(page,
      h('div', { class: 'qc-head' },
        hooks.back && h('button', { class: 'qc-back', 'data-role': 'qc-back', 'aria-label': 'Back to New project', onclick: () => { close(); hooks.back!(); } }, '‹'),
        h('p', { class: 'qc-lead' }, 'Pick a kind of game: a few questions (or none), and it’s made — ready to ▶ play, and yours to change.')),
      h('div', { class: 'qc-genres', role: 'list' },
        GENRES.map((g) => h('button', {
          class: 'qc-genre', role: 'listitem', 'data-role': 'qc-genre', 'data-genre': g.id,
          'aria-label': `${g.name}: ${g.what}`, onclick: () => showQuestions(g),
        },
        h('span', { class: 'qc-genre-head' },
          h('span', { class: 'qc-genre-icon', 'aria-hidden': 'true' }, g.icon),
          h('b', { class: 'qc-genre-name' }, g.name)),
        h('span', { class: 'qc-genre-what' }, g.what),
        h('span', { class: 'qc-genre-goal' }, `🏁 ${g.goal}`)))),
    );
    page.closest('.sheet-body')?.scrollTo?.(0, 0);
  }

  // ---------- 2. its questions ----------
  function showQuestions(genre: GenreDef) {
    /** What the maker has picked so far (the rest: the defaults). */
    const given: Record<string, unknown> = {};
    let name = genre.gameName;
    const list = h('div', { class: 'qc-questions' });
    const problem = h('p', { class: 'qc-problem', role: 'alert', 'data-role': 'qc-problem', hidden: true });

    const drawQuestions = () => {
      // (what's shown: the answers as they'd be taken -- a question only some answers ask about shows with them -- and
      // one typed that doesn't fit, as typed, with why under the questions)
      const { answers: now, problems } = checkAnswers(genre, given, api);
      mount(list, genre.questions.filter((q) => conditionHolds(q.when, now)).map((q) => question(q, given[q.id] ?? now[q.id] ?? q.default)));
      problem.textContent = problems.join(' ');
      problem.hidden = !problems.length;
    };
    const pick = (q: WorkflowStep, value: unknown) => { given[q.id] = value; drawQuestions(); };

    const question = (q: WorkflowStep, value: unknown) => questionRow(q, value, pick);

    const nameInput = h('input', {
      class: 'qc-text qc-name', type: 'text', value: name, maxlength: 80, autocomplete: 'off', 'aria-label': 'Its name', 'data-role': 'qc-name',
      oninput: () => { name = nameInput.value; },
    }) as HTMLInputElement;

    const make = (answers: Record<string, unknown>) => {
      try {
        const { project, made } = assembleGame(genre, answers, api, { name });
        close();
        void hooks.open(project, made);
        toast(`${genre.icon} ${project.name}: made — tap ▶ Play`, 2400);
      } catch (err) {
        problem.textContent = err instanceof AssembleError ? `It can’t be made yet: ${err.message}` : `Something went wrong making it: ${(err as Error).message}`;
        problem.hidden = false;
      }
    };

    mount(page,
      h('div', { class: 'qc-head' },
        h('button', { class: 'qc-back', 'data-role': 'qc-back', 'aria-label': 'Back to the kinds of game', onclick: () => (first && hooks.back ? (close(), hooks.back()) : showGenres()) }, '‹'),
        h('span', { class: 'qc-title' }, h('span', { class: 'qc-genre-icon', 'aria-hidden': 'true' }, genre.icon), h('b', null, genre.name))),
      h('p', { class: 'qc-lead' }, genre.what),
      h('p', { class: 'qc-goal' }, `🏁 ${genre.goal}`),
      h('label', { class: 'qc-q' }, h('span', { class: 'qc-ask' }, 'Its name'), nameInput),
      list,
      problem,
      h('div', { class: 'qc-go' },
        h('button', { class: 'qc-btn', 'data-role': 'qc-just-make', title: 'Make it with the usual answers', onclick: () => make({}) }, '⚡ Just make it'),
        h('button', { class: 'qc-btn primary', 'data-role': 'qc-make', onclick: () => make({ ...given }) }, '✨ Make my game')),
    );
    drawQuestions();
    page.closest('.sheet-body')?.scrollTo?.(0, 0);
  }

  return close;
}
