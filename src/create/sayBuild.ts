// create/sayBuild.ts
// ------------------------------------------------------------
// 💬 BUILD WITH SAY IT: a walk from "what game?" to a playable game, for someone who has never programmed.
//   1. 💡 IDEA   say it in your own words ("a tower defense", "an idle clicker") or tap a style card; the words are
//                matched deterministically (create/styles.ts), no AI. A style whose mechanics aren't built yet is said
//                so in words, and the nearest one that works is offered.
//   2. ITS STEPS one step for each question the style's genre asks (create/genres.ts: the hero, how it's won, how hard…),
//                a question that only matters for some answers shown only then.
//   3. 🏷 NAME   and 🎉 MAKE.
// EVERY STEP CAN BE SKIPPED (the usual answer is taken), you can go ‹ back, ⚡ make it now with the usual answers for
// what's left, and ✕ cancel at any time (the sheet's own close: nothing is made). A checklist shows where you are, and
// "so far it will make" is the real game assembled from your answers each time (create/assemble.ts, 2 to 8 ms) -- so
// what you see listed is what you get. The made game is a game like any other: it never needs this sheet.
//
// Phone first: 430 × 932 upright, targets 44 px, the editor's own colours (create.css). Every control has a data-role.
// ------------------------------------------------------------
import './create.css';
import type { Project } from '../types';
import type { WorkflowApi, WorkflowStep } from '../workflows/types';
import { WORKFLOW_API } from '../workflows/index';
import { h, mount, sheet, toast } from '../ui';
import { GENRES, genreById, type GenreDef } from './genres';
import { AssembleError, assembleGame, checkAnswers, conditionHolds } from './assemble';
import { questionRow } from './quickCreate';
import { STYLES, matchStyles, styleOf, type StyleDef } from './styles';

/** What 💬 Build with Say it asks of the editor. */
export interface SayBuildHooks {
  /** 🎮 The game made, opened in the editor; `made`: what was made, a line a step. */
  open(project: Project, made: string[]): void | Promise<void>;
  /** ‹ Back to where it was opened from (✨ New project). */
  back?(): void;
}

/** One place in the checklist. */
export interface ChecklistItem { id: string; label: string; state: 'done' | 'skipped' | 'now' | 'todo' }

/** The steps of the walk for a genre's answers so far: idea, each question asked, name, make. Pure (the sheet and the test). */
export function walkSteps(genre: GenreDef | null, answers: Record<string, unknown>): string[] {
  if (!genre) return ['idea'];
  const asked = genre.questions.filter((q) => conditionHolds(q.when, answers)).map((q) => `q:${q.id}`);
  return ['idea', ...asked, 'name', 'make'];
}

/** A short label for a question's step ("Who’s the hero?" → "Who’s the hero"). */
export function stepLabel(q: WorkflowStep): string {
  const t = q.ask.replace(/\s*\(.*?\)\s*/g, ' ').replace(/[?:]+\s*$/, '').trim();
  return t.length > 28 ? t.slice(0, 27).trimEnd() + '…' : t;
}

/**
 * 💬 Open Build with Say it (over whatever is on the screen). `start`: a style's id, to begin on its steps.
 * Returns close().
 */
export function openSayBuild(hooks: SayBuildHooks, opts: { start?: string; api?: WorkflowApi } = {}): () => void {
  const api = opts.api ?? WORKFLOW_API;
  const page = h('div', { class: 'qc sb', 'data-role': 'say-build' });
  const close = sheet('💬 Build with Say it', page, { wide: true });

  let style: StyleDef | null = null;
  let genre: GenreDef | null = null;
  /** What the maker picked (the rest: the usual answers). */
  const given: Record<string, unknown> = {};
  /** Steps passed with ⏭ (shown in the checklist as skipped). */
  const skipped = new Set<string>();
  const passed = new Set<string>();
  let name = '';
  let at = 'idea';
  let said = '';

  const answersNow = () => (genre ? checkAnswers(genre, given, api) : { answers: {}, problems: [] as string[] });
  const steps = () => walkSteps(genre, answersNow().answers);

  /** What the game would make with the answers so far (the real assembly). */
  function soFar(): { made: string[]; problem: string } {
    if (!genre) return { made: [], problem: '' };
    try { return { made: assembleGame(genre, given, api, { name: name || undefined }).made, problem: '' }; } catch (err) {
      return { made: [], problem: err instanceof AssembleError ? err.message : (err as Error).message };
    }
  }

  function go(to: string) { at = to; draw(); page.closest('.sheet-body')?.scrollTo?.(0, 0); }
  function next() {
    const list = steps();
    passed.add(at); skipped.delete(at);
    go(list[Math.min(list.length - 1, list.indexOf(at) + 1)] ?? 'make');
  }
  function skip() {
    const list = steps();
    skipped.add(at); passed.add(at);
    go(list[Math.min(list.length - 1, list.indexOf(at) + 1)] ?? 'make');
  }
  function back() {
    const list = steps();
    const i = list.indexOf(at);
    if (i <= 0) { if (hooks.back) { close(); hooks.back(); } return; }
    go(list[i - 1]);
  }

  function pickStyle(s: StyleDef) {
    style = s;
    genre = genreById(s.genre);
    name = genre?.gameName ?? 'My Game';
    for (const k of Object.keys(given)) delete given[k];
    skipped.clear(); passed.clear();
    passed.add('idea');
    const list = steps();
    go(list[1] ?? 'make');
  }

  const checklist = (): HTMLElement => {
    const list = steps();
    const items: ChecklistItem[] = list.map((id) => {
      const q = genre?.questions.find((x) => `q:${x.id}` === id);
      const label = id === 'idea' ? '💡 Idea' : id === 'name' ? '🏷 Name' : id === 'make' ? '🎉 Make' : stepLabel(q!);
      const state: ChecklistItem['state'] = id === at ? 'now' : skipped.has(id) ? 'skipped' : passed.has(id) ? 'done' : 'todo';
      return { id, label, state };
    });
    return h('div', { class: 'sb-check', role: 'list', 'data-role': 'sb-checklist' },
      items.map((it) => h('span', { class: `sb-item ${it.state}`, role: 'listitem', 'data-step': it.id, 'data-state': it.state },
        (it.state === 'done' ? '✅ ' : it.state === 'skipped' ? '⏭ ' : it.state === 'now' ? '👉 ' : '⬜ ') + it.label)));
  };

  const bubble = (text: string) => h('p', { class: 'sb-say', 'data-role': 'sb-say' }, '💬 ', text);

  const preview = (): HTMLElement | null => {
    const { made, problem } = soFar();
    if (problem) return h('p', { class: 'qc-problem', role: 'alert', 'data-role': 'sb-problem' }, `It can’t be made yet: ${problem}`);
    if (!made.length) return null;
    return h('div', { class: 'sb-sofar', 'data-role': 'sb-sofar' }, h('b', null, 'So far it will make'), h('ul', null, made.map((m) => h('li', null, m))));
  };

  function makeNow() {
    if (!genre) return;
    try {
      const { project, made } = assembleGame(genre, given, api, { name: name || undefined });
      close();
      void hooks.open(project, made);
      toast(`${genre.icon} ${project.name}: made — tap ▶ Play`, 2400);
    } catch (err) {
      mount(page, h('p', { class: 'qc-problem', role: 'alert', 'data-role': 'sb-problem' }, `It can’t be made yet: ${(err as Error).message}`));
    }
  }

  const footer = (nextLabel: string, canSkip: boolean): HTMLElement => h('div', { class: 'qc-go sb-go' },
    h('button', { class: 'qc-btn', 'data-role': 'sb-back', 'aria-label': 'Back a step', onclick: back }, '‹ Back'),
    canSkip && h('button', { class: 'qc-btn', 'data-role': 'sb-skip', title: 'Use the usual answer', onclick: skip }, '⏭ Skip'),
    genre && h('button', { class: 'qc-btn', 'data-role': 'sb-now', title: 'Make it now with the usual answers for the rest', onclick: makeNow }, '⚡ Make it now'),
    h('button', { class: 'qc-btn primary', 'data-role': 'sb-next', onclick: next }, nextLabel));

  // ---------- 1. the idea ----------
  function drawIdea() {
    const typed = h('input', {
      class: 'qc-text', type: 'text', value: said, placeholder: 'e.g. a tower defense, an idle clicker, a card battler…', autocomplete: 'off',
      'aria-label': 'What kind of game', 'data-role': 'sb-idea',
      oninput: () => { said = typed.value; },
      onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); sayIt(); } },
    }) as HTMLInputElement;
    const reply = h('div', { class: 'sb-reply', 'data-role': 'sb-reply' });
    function sayIt() {
      said = typed.value;
      const hits = matchStyles(said);
      if (!hits.length) {
        mount(reply, h('p', { class: 'sb-say', 'data-role': 'sb-none' }, '💬 I don’t know that one yet — tap a style below, or say it another way (a genre, a game you love…).'));
        return;
      }
      const top = hits.slice(0, 3);
      mount(reply,
        h('p', { class: 'sb-say' }, top.length === 1 ? '💬 That sounds like:' : '💬 That could be one of these — which?'),
        h('div', { class: 'qc-chips' }, top.map((m) => h('button', { class: 'qc-chip', 'data-role': 'sb-hit', 'data-style': m.style.id, onclick: () => choose(m.style) },
          h('span', { class: 'qc-chip-icon', 'aria-hidden': 'true' }, m.style.icon), m.style.name))));
    }
    mount(page,
      h('div', { class: 'qc-head' },
        hooks.back && h('button', { class: 'qc-back', 'data-role': 'sb-back', 'aria-label': 'Back to New project', onclick: () => { close(); hooks.back!(); } }, '‹'),
        h('p', { class: 'qc-lead' }, 'I’ll walk you through making a game, one small step at a time. Skip anything; cancel whenever you like.')),
      checklist(),
      bubble('What kind of game do you want to make?'),
      h('div', { class: 'sb-row' }, typed, h('button', { class: 'qc-btn primary', 'data-role': 'sb-say-it', onclick: sayIt }, 'Say it')),
      reply,
      h('p', { class: 'qc-goal' }, 'Or pick a style:'),
      h('div', { class: 'qc-genres', role: 'list' }, STYLES.map((s) => h('button', {
        class: 'qc-genre' + (s.status === 'soon' ? ' sb-soon' : ''), role: 'listitem', 'data-role': 'sb-style', 'data-style': s.id, 'data-status': s.status,
        'aria-label': `${s.name}: ${s.what}${s.status === 'soon' ? ' (coming soon)' : ''}`, onclick: () => choose(s),
      },
      h('span', { class: 'qc-genre-head' }, h('span', { class: 'qc-genre-icon', 'aria-hidden': 'true' }, s.icon), h('b', { class: 'qc-genre-name' }, s.name)),
      h('span', { class: 'qc-genre-what' }, s.what),
      s.status === 'soon' && h('span', { class: 'qc-genre-goal' }, '🔜 mechanics coming')))),
    );
  }

  /** A style chosen: a ready one starts its walk; one not ready says so and offers the nearest that works. */
  function choose(s: StyleDef) {
    if (s.status === 'ready') { pickStyle(s); return; }
    const near = styleOf(STYLES.find((x) => x.genre === s.genre && x.status === 'ready')?.id ?? '') ?? STYLES.find((x) => x.status === 'ready')!;
    mount(page,
      checklist(),
      bubble(`${s.icon} ${s.name} isn’t buildable without code yet — it still needs: ${(s.needs ?? []).join(', ')}.`),
      bubble(`For now I can make ${near.icon} ${near.name} (${near.what.toLowerCase()}) — it’s the closest, and every piece stays yours to change.`),
      h('div', { class: 'qc-go sb-go' },
        h('button', { class: 'qc-btn', 'data-role': 'sb-back', onclick: () => go('idea') }, '‹ Pick another'),
        h('button', { class: 'qc-btn primary', 'data-role': 'sb-use-near', 'data-style': near.id, onclick: () => pickStyle(near) }, `${near.icon} Use ${near.name}`)));
  }

  // ---------- 2. a question's step ----------
  function drawQuestion(q: WorkflowStep) {
    const { answers } = answersNow();
    const value = given[q.id] ?? answers[q.id] ?? q.default;
    const pick = (_q: WorkflowStep, v: unknown) => { given[q.id] = v; skipped.delete(at); draw(); };
    mount(page,
      h('div', { class: 'qc-head' },
        h('span', { class: 'qc-title' }, h('span', { class: 'qc-genre-icon', 'aria-hidden': 'true' }, genre!.icon), h('b', null, style?.name ?? genre!.name))),
      checklist(),
      bubble('Pick an answer — or ⏭ skip and I’ll use the usual one.'),
      questionRow(q, value, pick),
      preview(),
      footer('Next ›', true));
  }

  // ---------- 3. name ----------
  function drawName() {
    const input = h('input', {
      class: 'qc-text qc-name', type: 'text', value: name, maxlength: 80, autocomplete: 'off', 'aria-label': 'Its name', 'data-role': 'sb-name',
      oninput: () => { name = input.value; },
    }) as HTMLInputElement;
    mount(page, checklist(), bubble('What do you want to call your game?'), input, preview(), footer('Next ›', true));
  }

  // ---------- 4. make ----------
  function drawMake() {
    mount(page, checklist(), bubble(`Ready! Here’s what ${name || genre!.gameName} will have. You can change every bit of it afterwards.`),
      preview(),
      h('p', { class: 'qc-goal' }, `🏁 ${genre!.goal}`),
      h('div', { class: 'qc-go sb-go' },
        h('button', { class: 'qc-btn', 'data-role': 'sb-back', onclick: back }, '‹ Back'),
        h('button', { class: 'qc-btn primary', 'data-role': 'sb-make', onclick: makeNow }, '🎉 Make my game')));
  }

  function draw() {
    if (at === 'idea' || !genre) { at = 'idea'; drawIdea(); return; }
    const list = steps();
    if (!list.includes(at)) at = list[list.length - 1];
    if (at === 'name') return drawName();
    if (at === 'make') return drawMake();
    const q = genre.questions.find((x) => `q:${x.id}` === at);
    if (q) drawQuestion(q); else drawMake();
  }

  const first = opts.start ? STYLES.find((s) => s.id === opts.start && s.status === 'ready') : undefined;
  if (first) pickStyle(first); else draw();
  return close;
}

/** Every genre is reachable from some ready style (so no kind of game is hidden from the walk). */
export const unreachedGenres = (): string[] => GENRES.filter((g) => !STYLES.some((s) => s.status === 'ready' && s.genre === g.id)).map((g) => g.id);
