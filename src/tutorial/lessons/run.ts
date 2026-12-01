// tutorial/lessons/run.ts
// ------------------------------------------------------------
// ⏱ A LESSON'S PROJECT IS ITS OWN: what was open is put aside as a lesson starts, and given back as it ends.
//
//   START  what's open is put aside, all of it: the project as it is (in the Academy's database, as a tutorial puts
//          the maker's own aside: academy.ts putProject), where they were in it (the node, the copy picked, the room,
//          the tab, the tool, the events shown big), and a tutorial they were in (its progress, paused or not). Then the
//          lesson's tiny project opens, fresh, and the tutorial engine runs its steps: a lesson is a tutorial of one
//          lesson, marked `short` (engine.ts), started by `resumeTutorial` on a run of its own -- so the engine's own
//          putting aside of the maker's project ('mine') is never touched.
//   END    its end card's ↩ Back to my game, or ⏸ › ↩ Leave the lesson (engine.ts leaveTutorial → `short.leave`): the
//          project comes back as it was, the editor where it was, and a tutorial they were in carries on (its card, or
//          its ⏸ pill).
//   AGAIN  a fresh copy of the lesson's project; what was put aside stays put aside.
//
// What's put aside is kept until it's given back: a reload or a closed tab in between keeps it (its record in
// localStorage, the project in IndexedDB), and the lesson carries on. It's NEVER written over: a lesson started from
// another keeps the first one's, and a lesson started while something put aside is still waiting (a lesson left some
// other way: another project opened over it) keeps that, with the project open then kept as a 📸 snapshot. Nothing
// is put aside, the lesson doesn't start: if the device won't keep it, the maker is told to save first.
// ------------------------------------------------------------
import type { Project } from '../../types';
import type { Tutorial } from '../types';
import { changed, editRoom, setProject, state, withoutPreview, type InspectorTab, type Tool } from '../../editor/state';
import { autoSnapshot } from '../../editor/snapshots';
import { blankProject } from '../../sample';
import { toast } from '../../ui';
import { TUTORIALS, closeTutorial, resumeOnLoad, resumeTutorial } from '../engine';
import { getProject, putProject, records, updateRecords, type Records, type Run } from '../academy';
import { editorHooks, isUpright, type PtTab } from '../hooks';
import type { LessonDef, LessonEntry } from './kit';

/** What the engine calls on a lesson (Tutorial.short, INTEGRATION.md): give back what it put aside; begin it again. */
export interface ShortLesson {
  /** Give back what was put aside (`resume: false`: a tutorial they were in isn't brought back on the screen yet). */
  leave(opts?: { resume?: boolean }): Promise<void>;
  /** The lesson again, from its start, on a fresh copy of its project. */
  again(): Promise<void>;
}
/** A lesson's tutorial, with what the engine calls on it. */
export type LessonTutorial = Tutorial & { short: ShortLesson };

// ============================================================
// The lessons there are
// ============================================================
const LIST: LessonEntry[] = [];
const BY_ID = new Map<string, LessonTutorial>();

/** Is this a lesson's id (a tutorial's or a project's)? */
export const isLessonId = (id: string | null | undefined): boolean => !!id && BY_ID.has(id);
/** A lesson's tutorial by its id. */
export const lessonTutorial = (id: string): LessonTutorial | undefined => BY_ID.get(id);
/** Every lesson registered, in order. */
export const lessonList = (): LessonEntry[] => LIST;

/**
 * Register a lesson: its listing, and its tutorial among the engine's (so a reload in the middle of it carries on,
 * as a tutorial does), with what the engine calls on it.
 */
export function registerLesson(def: LessonDef): LessonEntry {
  if (BY_ID.has(def.entry.id)) return def.entry;
  const t = def.tutorial as LessonTutorial;
  t.short = { leave: (opts) => giveBack(opts), again: () => again(t) };
  BY_ID.set(t.id, t);
  LIST.push(def.entry);
  if (!TUTORIALS.some((x) => x.id === t.id)) TUTORIALS.push(t);
  return def.entry;
}

// ============================================================
// What's put aside
// ============================================================
/** Where the maker was in their project. */
export interface Place {
  node: string | null;
  copy: string | null;
  picked: string[];
  room: string;
  tab: InspectorTab;
  tool: Tool;
  eventsView: boolean;
  thisCopyOf: string | null;
  /** Held upright: the bottom tab. */
  upright: PtTab;
}

/** What a lesson put aside (its project is kept in the Academy's database, under ASIDE_PROJECT). */
export interface Aside {
  /** The lesson running (the one given back from). */
  lesson: string;
  /** The tutorial run that was going (paused or not), to carry on; null: none. */
  run: Run | null;
  place: Place;
  /** False: there was no project of the maker's to put aside (a lesson's own was open): a blank one comes back. */
  hasProject: boolean;
  at: number;
}

const ASIDE_KEY = 'pocketforge-lesson-aside-v1';
const ASIDE_PROJECT = 'lesson:aside';

/** What's put aside now (null: nothing). */
export function readAside(): Aside | null {
  try {
    const a = JSON.parse(localStorage.getItem(ASIDE_KEY) ?? 'null') as Aside | null;
    return a && typeof a === 'object' && typeof a.lesson === 'string' && a.place ? a : null;
  } catch { return null; }
}
/** (throws if the device won't keep it: the caller decides) */
function writeAside(a: Aside | null) {
  if (a) localStorage.setItem(ASIDE_KEY, JSON.stringify(a));
  else localStorage.removeItem(ASIDE_KEY);
}

/** Where the maker is now. */
export function placeNow(): Place {
  let upright: PtTab = 'room';
  try { upright = editorHooks.tab(); } catch { /* the editor isn't up */ }
  return {
    node: state.selectedObjectId, copy: state.selectedInstanceId, picked: [...state.selectedIds], room: state.roomId,
    tab: state.tab, tool: state.tool, eventsView: state.eventsView, thisCopyOf: state.thisCopyOf, upright,
  };
}

/** Back where they were (what's still there of it), after their project has come back. */
export function putPlaceBack(pl: Place) {
  const p = state.project;
  if ((p.rooms ?? []).some((r) => r.id === pl.room)) state.roomId = pl.room;
  if (pl.node && p.objects.some((o) => o.id === pl.node)) state.selectedObjectId = pl.node;
  const scene = editRoom().scene;
  const copy = pl.copy ? scene.find((i) => i.id === pl.copy) : undefined;
  state.selectedInstanceId = copy?.id ?? null;
  state.selectedIds = copy ? pl.picked.filter((id) => scene.some((i) => i.id === id)) : [];
  if (copy && !state.selectedIds.includes(copy.id)) state.selectedIds.push(copy.id);
  state.thisCopyOf = pl.thisCopyOf && p.objects.some((o) => o.id === pl.thisCopyOf) ? pl.thisCopyOf : null;
  state.tab = pl.tab;
  state.tool = pl.tool;
  if (pl.eventsView && state.selectedObjectId) {
    // (⚡ the events shown big: as ⚡ Events opens them -- held upright, on the 🧩 Events tab)
    state.eventsView = true;
    editorHooks.showEvents();
  } else {
    state.eventsView = false;
    if (isUpright()) editorHooks.showTab(pl.upright);
  }
  changed('all');
}

// ============================================================
// In a lesson
// ============================================================
/** The lesson running now, with its own project open (its id; null: none). */
export function inLesson(): string | null {
  const run = records().active;
  return run && isLessonId(run.tut) && state.project.tutorial?.id === run.tut ? run.tut : null;
}

/** Is a lesson the Academy's run now (its project open or not)? */
const lessonActive = () => isLessonId(records().active?.tut);

/**
 * The Academy's records as they are under the lesson running: its active run is the one the lesson put aside (for
 * Help › 🎓 Academy: a tutorial put aside by a lesson is still "in progress" there).
 */
export function beforeLesson(r: Records): Records {
  if (!isLessonId(r.active?.tut)) return r;
  const run = readAside()?.run ?? null;
  return { ...r, active: run && !isLessonId(run.tut) ? run : null };
}

/** If a lesson is running, give back what it put aside first (before a tutorial is started or carried on). */
export async function leaveLessonFirst(): Promise<void> {
  if (lessonActive()) await giveBack({ resume: false });
}

/** Open a lesson's own project, fresh, its run the Academy's, and the editor ready for its first step. */
export function openLessonProject(t: Tutorial): Run {
  const p: Project = t.start();
  p.tutorial = { id: t.id, version: t.version };
  setProject(p);
  const run: Run = { tut: t.id, version: t.version, step: t.lessons[0].steps[0].id, seen: {}, hints: 0, assisted: 0, startedAt: Date.now(), stashed: false, mode: 'guided' };
  updateRecords((r) => { r.active = run; });
  // (the room, nothing else in the way: the move tool, a node's own settings -- not the UI tool's, its code, the
  // game's -- and its first node picked)
  state.tool = 'move';
  state.tab = 'object';
  state.eventsView = false;
  state.thisCopyOf = null;
  state.selectedObjectId = p.objects[0]?.id ?? null;
  if (isUpright()) { editorHooks.showTab('room'); editorHooks.setSheet('peek'); }
  changed('all');
  return run;
}

/** (a paused tutorial's ⏸ pill goes while a lesson runs: it comes back with it) */
function dropPill() {
  if (typeof document !== 'undefined') document.querySelectorAll('.tut-pill').forEach((e) => e.remove());
}

/**
 * ⏱ Start a lesson: what's open is put aside (unless a lesson's is open: then what that one put aside stays), and the
 * lesson's project opens with its coach card. False: there's no such lesson, or nothing could be put aside.
 */
export async function startLesson(id: string): Promise<boolean> {
  const t = BY_ID.get(id);
  if (!t) return false;
  editorHooks.stop();
  const had = readAside();
  if (had) {
    // (something is put aside already -- by the lesson running now, or by one left some other way: it stays put
    // aside, and is what comes back. A project open now that isn't a lesson's is kept as a 📸 snapshot.)
    if (!inLesson() && !isLessonId(state.project.tutorial?.id)) await autoSnapshot('before a lesson');
    try { writeAside({ ...had, lesson: id }); } catch { /* it stays as it was */ }
  } else {
    const mine = isLessonId(state.project.tutorial?.id) ? null : withoutPreview(state.project);
    const active = records().active;
    const aside: Aside = { lesson: id, run: active && !isLessonId(active.tut) ? active : null, place: placeNow(), hasProject: !!mine, at: Date.now() };
    try {
      if (mine) await putProject(ASIDE_PROJECT, mine);
      writeAside(aside);
    } catch {
      await putProject(ASIDE_PROJECT, null).catch(() => {});
      toast('A lesson puts your game aside on this device while it runs, and this device won’t keep it (private browsing?). Save your game first (File › 💾 Save project).', 6000);
      return false;
    }
  }
  // (the card on the screen goes -- a tutorial's (its progress is what was put aside) or another lesson's)
  closeTutorial();
  dropPill();
  openLessonProject(t);
  await resumeTutorial();
  return true;
}

/** ↺ The lesson again, on a fresh copy of its project (what was put aside stays put aside). */
export async function again(t: Tutorial): Promise<void> {
  editorHooks.stop();
  closeTutorial();
  openLessonProject(t);
  await resumeTutorial();
}

/**
 * ↩ Give back what a lesson put aside: the project as it was, the editor where it was, and a tutorial they were in
 * (its card, or its ⏸ pill -- unless `resume` is false). The lesson's own project goes; a project opened over it
 * (not the lesson's) is kept as a 📸 snapshot first. With nothing put aside, the lesson just ends (a blank project in
 * place of its own).
 */
export async function giveBack(opts: { resume?: boolean } = {}): Promise<void> {
  editorHooks.stop();
  closeTutorial();
  dropPill();
  const aside = readAside();
  const lessonOpen = isLessonId(state.project.tutorial?.id);
  if (!aside) {
    updateRecords((r) => { if (isLessonId(r.active?.tut)) r.active = null; });
    if (lessonOpen) setProject(blankProject());
    return;
  }
  const mine = aside.hasProject ? await getProject(ASIDE_PROJECT).catch(() => null) : null;
  if (aside.hasProject && !mine) {
    // (the device didn't give it back just now: it stays put aside, to try again -- never a blank project over it)
    updateRecords((r) => { if (isLessonId(r.active?.tut)) r.active = null; });
    toast('Your game couldn’t be brought back just now — it’s still kept. Try again: Help › 🎓 Academy › ↩ Bring back my game.', 6000);
    return;
  }
  // (another project opened over the lesson: kept, before it's swapped)
  if (!lessonOpen) await autoSnapshot('open when a lesson ended');
  setProject(mine ?? blankProject());
  updateRecords((r) => { r.active = aside.run && !isLessonId(aside.run.tut) ? aside.run : null; });
  putPlaceBack(aside.place);
  try { writeAside(null); } catch { /* it's given back: a stale record is harmless, its project is gone */ }
  await putProject(ASIDE_PROJECT, null).catch(() => {});
  if (!lessonOpen) toast('📸 The project that was open is kept in File › 📸 Snapshots.', 4000);
  if (opts.resume !== false) resumeOnLoad();
}
