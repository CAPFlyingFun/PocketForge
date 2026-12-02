// create/assemble.ts
// ------------------------------------------------------------
// ⚡ A STARTER GAME, PUT TOGETHER FROM A GENRE (create/genres.ts) AND ITS ANSWERS:
//   1. the answers CHECKED by the genre's own questions (by the workflow engine, as a workflow's are: a choice is one
//      of its options, a number in its range…); a question not answered takes its default; one that isn't asked (its
//      `when` doesn't hold) has no answer, and a {step} of it fills as '' (blank) -- the engine's own rule;
//   2. a blankProject() (sample.ts), given its name;
//   3. each step in order: a 🧭 workflow run ⚡ Build for me (WorkflowApi: startRun → asking / skip until it's done
//      → remainingOps → applyOps), its answers filled from the genre's; or the genre's 🧾 own changes, filled the
//      same way (they're run through the engine too, as a workflow of one part: the same filling, the same tidying);
//   4. the words for what was made: a line a step.
// EVERY LIST IS CHECKED FIRST, ALL OR NOTHING: a list of changes is tried before it's applied (ops/index.ts), and the
// first one refused -- or an answer that doesn't fit, or a question a workflow would have to GUESS (one the genre
// doesn't answer and that has no default) -- stops it all with an AssembleError, in words: nothing is made. What
// isn't understood is said, never silently guessed.
//
// Also here: checkAnswers (a genre's answers checked, as the sheet shows them), checkGenre (🩺 what's wrong with a
// genre's data -- for the tests, and for a genre a pack may carry one day), genreWorkflow (a genre's questions as a
// workflow the engine runs) and conditionHolds (a `when`, read as the engine reads one).
//
// Pure: no page, no editor state. MEASURED on the build machine: a game made in 2 to 8 ms (the eight genres, their
// defaults). scripts/test-create.mts makes every genre, plays it and meets its goal.
// ------------------------------------------------------------
import type { Project } from '../types';
import { PROJECT_VERSION } from '../projectFormat';
import type { Condition, WorkflowApi, WorkflowDef, WorkflowRun } from '../workflows/types';
import { WORKFLOW_API, readyParts } from '../workflows/index';
import { applyOps } from '../ops/index';
import { fillParams, paramsUsed } from '../mechanics/fill';
import { blankProject } from '../sample';
import { type GenreDef, type GenreOpsStep, isWorkflowStep } from './genres';

/** ✖ Why a game couldn't be made, in words. Nothing was made. */
export class AssembleError extends Error {
  /** The genre step it stopped at (from 0), or -1: its answers. */
  readonly at: number;
  constructor(message: string, at = -1) {
    super(message);
    this.name = 'AssembleError';
    this.at = at;
  }
}

/** What was made: the game, and a line for each step that made something (its icon first). */
export interface Assembled { project: Project; made: string[] }

/** Options: the game's name (left out: the genre's own, "My Platformer"). */
export interface AssembleOptions { name?: string }

/** Blank: no answer, '' or an empty list (the engine's own rule). */
const isBlank = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);
/** Two answers the same: words whatever their case, numbers and words alike (the engine's own rule). */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === undefined || a === null || b === undefined || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) return JSON.stringify(a) === JSON.stringify(b);
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}
/** Does a condition hold for the answers -- the engine's own reading (workflows/engine.ts `test`): an answer not given
 *  is undefined; `is`, `isNot`, `in` and `given` all hold; one that tests nothing holds when it was answered. */
export function conditionHolds(c: Condition | undefined, answers: Record<string, unknown>): boolean {
  if (!c) return true;
  const v = answers[c.step];
  let tested = false, ok = true;
  if (c.is !== undefined) { tested = true; ok = ok && same(v, c.is); }
  if (c.isNot !== undefined) { tested = true; ok = ok && !same(v, c.isNot); }
  if (c.in !== undefined) { tested = true; ok = ok && Array.isArray(c.in) && c.in.some((x) => same(v, x)); }
  if (c.given !== undefined) { tested = true; ok = ok && !isBlank(v) === c.given; }
  return tested ? ok : !isBlank(v);
}

/**
 * 🧭 A genre's questions as a workflow the engine can run (they're the same kind of question), and -- `parts` -- its
 * own changes as that workflow's parts: so its answers are checked, and its changes filled and tidied, exactly as a
 * workflow's are. (The test also hands it to checkWorkflow: every {step} a genre uses is one of its questions, every
 * block, event and behaviour it names is known.)
 */
export function genreWorkflow(genre: GenreDef, parts: GenreOpsStep[] = []): WorkflowDef {
  return {
    id: `genre.${genre.id}`,
    name: genre.name,
    icon: genre.icon,
    version: PROJECT_VERSION, // (a new game: 🧭 Auto for its emoji's Art faces, and every other newest way)
    what: genre.what,
    words: genre.words,
    steps: genre.questions,
    makes: parts.map((s) => ({ kind: 'ops' as const, ops: s.ops, title: s.title, ...(s.when ? { when: s.when } : {}) })),
  };
}

/**
 * ✅ A genre's answers, checked: every question it asks (as the answers so far say) answered -- by the answer given
 * when it fits, by its default when none is -- and `problems`, in words, for each answer that doesn't fit and each
 * that isn't one of its questions. Questions not asked (their `when` doesn't hold) have no answer.
 */
export function checkAnswers(genre: GenreDef, given: Record<string, unknown> = {}, api: WorkflowApi = WORKFLOW_API): { answers: Record<string, unknown>; problems: string[] } {
  const def = genreWorkflow(genre);
  const p = blankProject();
  const problems: string[] = [];
  for (const k of Object.keys(given)) if (!genre.questions.some((q) => q.id === k)) problems.push(`“${k}” isn’t one of ${genre.name}’s questions.`);
  const runNow = api.startRun(def, 'teach', p);
  for (let guard = 0; guard <= genre.questions.length * 2; guard++) {
    const a = api.asking(runNow, def, p);
    if (!a) break;
    const id = a.step.id;
    if (Object.prototype.hasOwnProperty.call(given, id) && given[id] !== undefined) {
      const r = api.answer(runNow, def, p, given[id]);
      if (r.ok) continue;
      problems.push(`${a.ask} ${r.problem}`);
    }
    const d = api.skip(runNow, def, p);
    if (!d.ok) { problems.push(`${a.ask} ${d.problem}`); break; }
  }
  return { answers: { ...runNow.answers }, problems };
}

/** The kinds of question a genre may ask: it starts from nothing, so none about its nodes or sounds. */
const GENRE_KINDS = ['choice', 'number', 'text', 'bool', 'key', 'color', 'emoji'];
/** The most questions a genre asks (⚡ Quick Create is quick). GAME TUNING. */
export const MOST_QUESTIONS = 6;

/**
 * 🩺 What's wrong with a genre (none: fine): its id and words; its questions -- a few, every one with a default that
 * fits, none about nodes or sounds (and, as any workflow's, ids unique, a `when` naming an earlier question…); its own
 * changes (known changes, blocks, events, behaviours and settings; every {step} one of its questions -- the engine's
 * checkWorkflow); each workflow it runs on this device, every answer it gives one of that workflow's questions and
 * every {step} in them one of its own; every `when` naming one of its questions.
 */
export function checkGenre(genre: GenreDef, api: WorkflowApi = WORKFLOW_API): string[] {
  const out: string[] = [];
  if (!genre || typeof genre !== 'object') return ['It isn’t a genre.'];
  if (!/^[a-z0-9][a-z0-9-]*$/.test(String(genre.id ?? ''))) out.push(`Its id “${genre.id}” is small letters, digits and - (platformer).`);
  for (const k of ['icon', 'name', 'what', 'words', 'gameName', 'goal'] as const) if (typeof genre[k] !== 'string' || !genre[k].trim()) out.push(`It needs a ${k}.`);
  if (!Array.isArray(genre.questions) || !Array.isArray(genre.assemble)) { out.push('It needs its questions and how it’s put together (assemble).'); return out; }
  if (!genre.questions.length || genre.questions.length > MOST_QUESTIONS) out.push(`It asks 1 to ${MOST_QUESTIONS} questions (it asks ${genre.questions.length}).`);
  const ids = genre.questions.map((q) => q.id);
  genre.questions.forEach((q, i) => {
    const where = `Question ${i + 1} (${q?.id})`;
    if (q?.default === undefined) out.push(`${where}: it has no default (⚡ Just make it takes the defaults).`);
    if (!GENRE_KINDS.includes(String(q?.kind))) out.push(`${where}: a genre starts from nothing, so it can’t ask a “${q?.kind}” question.`);
    if (q?.must) out.push(`${where}: nothing is a must (⚡ Just make it skips the questions).`);
  });
  if (!genre.assemble.length) out.push('It makes nothing (assemble).');
  const ownSteps = genre.assemble.filter((s): s is GenreOpsStep => !isWorkflowStep(s));
  for (const p of api.checkWorkflow(genreWorkflow(genre, ownSteps))) if (ownSteps.length || !/makes nothing/.test(p)) out.push(p);
  const all = api.workflows();
  genre.assemble.forEach((step, i) => {
    const where = `Step ${i + 1}${isWorkflowStep(step) ? ` (${step.workflow})` : ` (${step.title})`}`;
    if (step.when && !ids.includes(step.when.step)) out.push(`${where}: its “when” names no question (“${step.when.step}”).`);
    if (!isWorkflowStep(step)) return;
    const def = all.find((d) => d.id === step.workflow);
    if (!def) { out.push(`${where}: there’s no workflow “${step.workflow}”.`); return; }
    for (const k of Object.keys(step.answers ?? {})) if (!def.steps.some((s) => s.id === k)) out.push(`${where}: ${def.name} has no question “${k}”.`);
    for (const k of paramsUsed(step.answers ?? {})) if (!ids.includes(k)) out.push(`${where}: {${k}} isn’t one of its questions.`);
  });
  const d = checkAnswers(genre, {}, api);
  for (const p of d.problems) out.push(`Its defaults: ${p}`);
  return out;
}

/** The values {step}s fill with: each answer as it is, and '' for a question that isn't asked (the engine's rule). */
function fillValues(genre: GenreDef, answers: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const q of genre.questions) out[q.id] = Object.prototype.hasOwnProperty.call(answers, q.id) ? answers[q.id] : '';
  return out;
}

/** Run a workflow ⚡ Build for me with these answers: every question it asks must be answered by them. */
function runWorkflow(def: WorkflowDef, given: Record<string, unknown>, p: Project, api: WorkflowApi, at: number): { run: WorkflowRun; titles: string[] } {
  // (an answer the engine can't take -- out of its range, not one of its options -- is said, never replaced: a 🎓 run
  // takes the answers given and no defaults, so one that's missing from it didn't fit)
  const taken = api.startRun(def, 'teach', p, given).answers;
  for (const [k, v] of Object.entries(given)) {
    const step = def.steps.find((s) => s.id === k);
    if (step && !isBlank(v) && !Object.prototype.hasOwnProperty.call(taken, k)) {
      throw new AssembleError(`${def.icon} ${def.name}: “${String(v)}” isn’t an answer to “${fillParams(step.ask, given)}”.`, at);
    }
  }
  const run = api.startRun(def, 'for', p, given);
  // (⚡ asks only what it must: a question it asks that the genre didn't answer would be a guess)
  const asked = api.asking(run, def, p);
  if (asked) throw new AssembleError(`${def.icon} ${def.name} asks “${asked.ask}”, and the genre doesn’t say.`, at);
  const titles = readyParts(run, def, p).map((x) => x.title.trim()).filter(Boolean);
  return { run, titles };
}

/**
 * ⚡ Make a starter game from a genre and its answers (any left out take their defaults): a blankProject() given its
 * name, then each of the genre's steps in order -- a workflow run ⚡ Build for me through `api`, or the genre's own
 * changes -- each list checked first and applied whole. `made`: a line for each step that made something.
 * Throws AssembleError (in words; nothing made) when an answer doesn't fit or a change is refused.
 */
export function assembleGame(genre: GenreDef, answers: Record<string, unknown> = {}, api: WorkflowApi = WORKFLOW_API, opts: AssembleOptions = {}): Assembled {
  const checked = checkAnswers(genre, answers, api);
  if (checked.problems.length) throw new AssembleError(checked.problems.join(' '));
  const values = fillValues(genre, checked.answers);
  const project = blankProject(String(opts.name ?? '').trim().slice(0, 80) || genre.gameName);
  const made: string[] = [];
  const all = api.workflows();
  genre.assemble.forEach((step, at) => {
    if (isWorkflowStep(step)) {
      if (!conditionHolds(step.when, checked.answers)) return;
      const def = all.find((d) => d.id === step.workflow);
      if (!def) throw new AssembleError(`${genre.name} is made with the workflow “${step.workflow}”, and it isn’t on this device.`, at);
      const { run, titles } = runWorkflow(def, fillParams(step.answers, values), project, api, at);
      const { ops, parts } = api.remainingOps(run, def, project);
      if (!ops.length) return;
      const r = applyOps(project, ops);
      if (!r.ok) throw new AssembleError(`${def.icon} ${def.name}: ${r.problem}`, at);
      api.markDone(run, parts);
      made.push(`${def.icon} ${def.name}: ${titles.join(' · ')}`);
      return;
    }
    // 🧾 its own changes: a workflow of one part, run on the answers already checked
    const def = genreWorkflow(genre, [step]);
    const { run, titles } = runWorkflow(def, checked.answers, project, api, at);
    const { ops, parts } = api.remainingOps(run, def, project);
    if (!ops.length) return;
    const r = applyOps(project, ops);
    if (!r.ok) throw new AssembleError(`${genre.icon} ${titles[0] ?? genre.name}: ${r.problem}`, at);
    api.markDone(run, parts);
    made.push(`${genre.icon} ${titles[0] ?? step.title}`);
  });
  return { project, made };
}
