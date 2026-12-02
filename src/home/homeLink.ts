// home/homeLink.ts
// ------------------------------------------------------------
// 🏠 YOUR GAMES AND THE EDITOR, JOINED. The editor works on one game at a time (editor/state.ts) and backs it up in
// localStorage as it goes, as before; this keeps the library (library.ts) in step with it:
//   • startHome(), as the editor starts: the database opened; on the first run the game that's open becomes the
//     first of Your games; then the newer of the backup's copy and the library's is shown (a game too big for the
//     backup comes back from the library). From then on the open game is kept every so often while it changes, as
//     🏠 Home opens, and as the app is put away.
//   • A WATCH on every change (state.ts onChange): ↶ ↷ undo and redo keep the game's card; a whole project swapped in
//     by anything else -- File › New, a sample, a template, a .zip, 📸 going back, a tutorial -- keeps the one left
//     and gives the one come in its card (library.ts adopt). So nothing that changes the open game HAS to know about
//     the library; what's routed through it (newGame, openGame) is only made safer: the open game is kept FIRST, and
//     on a full device it stays open and you're told.
//   • What 🏠 Home does (homeScreen.ts): open, start, import, export, rename, duplicate, delete and ↶ undo.
// What it needs of the rest of PocketForge is in homeHooks, each with a working default (INTEGRATION.md).
// ------------------------------------------------------------
import { earn } from '../progress';
import { heldProviders } from '../ai/keys';
/** (a key held now: keys.ts is loaded first by main.ts, so this costs nothing) */
const aiKeysHeld = () => heldProviders().length > 0;
import type { Project } from '../types';
import { changed, onChange, setProject, state, withoutPreview, type ChangeKind } from '../editor/state';
import { historyCounts, historyReset } from '../editor/history';
import { blankProject } from '../sample';
import { h, pickFile, sheet, toast } from '../ui';
import { Library, LibraryError, libraryIdOf, newGameName, stampProject, unstamped, type GameCard } from './library';
import { UNAVAILABLE_TEXT, asLibraryError, openIdbStore, type LibraryStore } from './store';
import { roomPicture } from './picture';

/** How often the open game is kept while it changes (ms). GAME TUNING. */
export const KEEP_EVERY_MS = 20_000;
/** (state.ts writes when its backup was last written beside it: INTEGRATION.md §3) */
export const BACKUP_AT_KEY = 'pocketforge.autosave.v1.at';

/** A two-minute lesson, as 🎓 Learn shows it (the lessons' own module gives them: homeHooks.lessons). */
export interface LessonCard { id: string; icon: string; title: string; minutes: number; about: string }

/** What 🏠 Home asks of the rest of PocketForge. Each works as it is; editor.ts may fill them in (INTEGRATION.md). */
export const homeHooks = {
  /** 🎓 The two-minute lessons, and opening one (in the editor, over the open game or a lesson's own). */
  lessons: (): LessonCard[] => [],
  openLesson: (_id: string) => { /* (the lessons' module) */ },
  /** 🎓 The Academy's whole tutorials. */
  openAcademy: () => { void import('../tutorial/academyScreen').then((m) => m.openAcademy()); },
  /** 📸 Snapshots (a game going back to one comes through the watch). */
  openSnapshots: () => { void import('../editor/snapshots').then((m) => m.openSnapshots()); },
  /** 📚 My Library: mechanics, commands, workflows and packs kept on this device. */
  openLibrary: () => { void import('../editor/libraryLink').then((m) => m.openMyLibrary()); },
  openPacks: () => { void import('../editor/libraryLink').then((m) => m.openPacks()); },
  /** 🧭 The Forge Assistant opened (a request sent, when given). */
  openAssistant: (ask?: string) => { void import('../editor/assistantLink').then((m) => { if (ask) m.askAssistant(ask); else m.toggleAssistant(); }); },
  /** 🤖 Forge AI set up and ready (a key held): its New game card shows only then. */
  aiReady: (): boolean => { try { return aiKeysHeld(); } catch { return false; } },
  /** 📂 A picked .zip (or project.json) read into a project: files.ts openProjectFile, as File › Open project. */
  readZip: async (file: File): Promise<Project> => (await import('../files')).openProjectFile(file),
  /** 💾 A project saved as a .zip download, the models kept only on this device put inside: as File › Save project. */
  saveZip: async (p: Project): Promise<void> => {
    const [{ withModelsInside }, { saveProject }] = await Promise.all([import('../modelBytes'), import('../files')]);
    saveProject(await withModelsInside(p, 'portable'));
  },
  /** Before another game is opened over the open one. A tutorial in progress is put aside, to carry on from 🎓
   *  Academy › Continue; false: stay. */
  beforeSwitch: (): Promise<boolean> => putTutorialAside(),
  /** 🎮 An empty game just started: its basics asked (held, frames a second, 3D seen from: editor/gameBasics.ts). */
  gameBasics: () => { void import('../editor/gameBasics').then((m) => m.openGameBasics()); },
  /** A game put in by 🏠 Home: the editor's own (the room, the selection and undo start afresh). */
  setProject: (p: Project) => setProject(p),
  /** When the editor's backup was last written (ms; 0: not known). */
  backupAt: (): number => { try { return Number(localStorage.getItem(BACKUP_AT_KEY)) || 0; } catch { return 0; } },
};

let lib: Library | null = null;
/** 🏠 The games kept on this device (their store), for 📚 My Library's "where used" -- null until Home has opened it. */
export function homeStore(): LibraryStore | null { return lib?.store ?? null; }
/** Why there's no library (unavailable), or the last keep's trouble (a full device). */
let trouble: LibraryError | null = null;
let started: Promise<void> | null = null;
/** The project the watch saw last, the device preview it had (its own size is what's kept), and a project the
 *  library is putting in itself (not "swapped in by something else"). */
let seen: Project | null = null;
let seenPreview: { w: number; h: number } | null = null;
let expected: Project | null = null;
/** Changed since it was last kept. */
let dirty = false;
let toldFull = false;
const listeners = new Set<() => void>();
const tell = () => { for (const fn of listeners) { try { fn(); } catch { /* (its own trouble) */ } } };

/** Told when Your games change (a keep, a delete, the library ready). */
export function onHomeChange(fn: () => void): () => void { listeners.add(fn); return () => listeners.delete(fn); }

/** How the library is: still starting; there; not here (why); the device full (whose newest changes aren't kept). */
export function homeStatus(): { ready: boolean; available: boolean; why: string; full: boolean } {
  return { ready: !!lib || !!trouble, available: !!lib, why: lib ? '' : trouble?.message ?? '', full: trouble?.kind === 'full' };
}

/** The open game's card id (null: a tutorial's game, or none yet). */
export function currentGameId(): string | null {
  return state.project.tutorial ? null : libraryIdOf(state.project) ?? null;
}

/** Your games (none without a library). */
export async function listGames(): Promise<GameCard[]> {
  await started;
  if (!lib) return [];
  try { return await lib.list(); } catch (e) { note(e); return []; }
}

/** How much this site keeps on the device, and may. */
export async function storageUse() { await started; return lib ? lib.estimate() : null; }

/** What a "start something new?" question says about the game open now. */
export function keepNote(): string {
  return lib ? '(This one stays in 🏠 Your games.)' : '(Save first if you want to keep this one.)';
}

// ============================================================
// Starting, and keeping the open game
// ============================================================

/**
 * Start the library, once, as the editor starts (after it has opened its backup). `fromBackup`: the editor opened
 * its backup (false: there was none, its starting sample is showing). `every`: how often the open game is kept while
 * it changes (ms; 0: only as Home opens and the app is put away). `store`: (tests) where it's kept -- the browser's
 * database when left out. Never throws: with no database, Home says so and everything else is as before.
 */
export function startHome(opts: { fromBackup: boolean; every?: number; store?: LibraryStore }): Promise<void> {
  if (started) return started;
  seen = state.project;
  seenPreview = previewNow();
  onChange(watch);
  const startObject = state.project;
  // (a game the library hasn't seen gets its card id now, before anything is changed -- so every step of undo has it)
  if (!startObject.tutorial && !libraryIdOf(startObject)) { stampProject(startObject, freshId()); restartHistory(startObject); refreshBackup(); }
  started = (async () => {
    try {
      lib = new Library(opts.store ?? await openIdbStore(), { picture: (p) => roomPicture(p) });
      lib.onChange(tell);
    } catch (e) {
      trouble = asErr(e);
      tell();
      return;
    }
    try {
      const before = libraryIdOf(startObject);
      const plan = await lib.startup({ open: startObject, fromBackup: opts.fromBackup, backupAt: homeHooks.backupAt() });
      // (another card id given: written into the backup, and into undo while nothing's been changed)
      if (state.project === startObject && libraryIdOf(startObject) !== before) { restartHistory(startObject); refreshBackup(); }
      // a newer copy here than the backup's (a game too big to back up), or the game open last: shown, unless
      // something has been changed meanwhile
      const untouched = () => state.project === startObject && historyCounts().back === 0 && !startObject.tutorial;
      if (plan.openInstead && untouched()) {
        const { project } = await lib.open(plan.openInstead);
        if (untouched()) { put(project); toast(`🏠 “${project.name}”: its newest copy, from Your games`, 2600); }
      }
      // (asks the browser not to clear what's kept when space is low: iOS may, otherwise)
      try { await navigator.storage?.persist?.(); } catch { /* fine */ }
    } catch (e) {
      note(e);
    }
    tell();
    const every = opts.every ?? KEEP_EVERY_MS;
    if (every > 0) window.setInterval(() => { if (dirty) void keepNow('timer'); }, every);
    // (put away: the last moment that's sure to come -- the backup's own timer may never fire)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && dirty) void keepNow('away'); });
    window.addEventListener('pagehide', () => { if (dirty) void keepNow('away'); });
  })();
  return started;
}

/**
 * Keep the open game now (why: 'home', 🏠 Home opening; 'timer'; 'away', the app put away -- each kept the same way).
 * A tutorial's game isn't the library's. False: not kept -- no library, or a full device (said once, plainly: the
 * game is still backed up).
 */
export async function keepNow(_why: 'home' | 'timer' | 'away' = 'home'): Promise<boolean> {
  await started;
  if (!lib) return false;
  const p = state.project;
  if (p.tutorial) return true;
  const fresh = ensureId(p);
  if (fresh) refreshBackup();
  dirty = false;
  try {
    await lib.keep(withoutPreview(p), { open: true });
    if (trouble?.kind === 'full') { trouble = null; tell(); }
    toldFull = false;
    return true;
  } catch (e) {
    // (still to keep; a full device is said once, and 🏠 Home says so too)
    dirty = true;
    note(e, 'once');
    return false;
  }
}

/** (the open game given its card id now, if it has none: true when it was) */
function ensureId(p: Project): boolean {
  if (!lib || p.tutorial || libraryIdOf(p)) return false;
  stampProject(p, lib.newId());
  return true;
}

/** (its card id into the editor's backup: 'picture' saves without a step to undo -- state.ts) */
function refreshBackup() { queueMicrotask(() => changed('picture')); }

/** (undo started again from the project as it is now -- its card id in it -- while there's nothing to undo yet:
 *  else stepping back to a moment before it had its id, and giving it its id again, would look like a change and
 *  lose what could be redone. history.ts leaving the id out does away with this: INTEGRATION.md §3) */
function restartHistory(p: Project) {
  const { back, ahead } = historyCounts();
  if (p === state.project && back === 0 && ahead === 0) historyReset(p);
}

/** A card id, before the library is there (the same kind it gives). */
const freshId = () => `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const previewNow = () => (state.preview ? { w: state.preview.w, h: state.preview.h } : null);

/** THE WATCH: every change the editor makes (state.ts onChange). */
function watch(what: ChangeKind) {
  const p = state.project;
  if (p === seen) {
    seenPreview = previewNow();
    if (what !== 'selection' && what !== 'picture') dirty = true;
    return;
  }
  const was = seen, wasPreview = seenPreview;
  seen = p;
  seenPreview = previewNow();
  if (p === expected) { expected = null; dirty = false; return; }
  const { back, ahead } = historyCounts();
  if (back + ahead > 0) {
    // ↶ ↷ undo or redo: the same game -- a step from before it had its card carries the card too
    const id = libraryIdOf(was);
    if (id && libraryIdOf(p) !== id) stampProject(p, id);
    dirty = true;
    return;
  }
  if (!lib) return;
  // a whole project swapped in by something else: the one left is kept (as it was, not a device being previewed)...
  const wasId = libraryIdOf(was);
  if (was && !was.tutorial) {
    const left = wasPreview ? { ...was, settings: { ...was.settings, width: wasPreview.w, height: wasPreview.h } } : was;
    void lib.keep(left).catch((e) => leftBehind(left, e));
  }
  // ...and the one come in finds its card, at once (before the editor's next backup; undo has just started afresh)
  const before = libraryIdOf(p);
  void lib.adopt(p, wasId).done.catch((e) => note(e));
  if (libraryIdOf(p) !== before) { restartHistory(p); refreshBackup(); }
  dirty = false;
}

// ============================================================
// What 🏠 Home does
// ============================================================

/** (a game put in by the library itself: the watch leaves it be) */
function put(p: Project) {
  expected = p;
  homeHooks.setProject(p);
  if (expected === p) { expected = null; seen = state.project; seenPreview = previewNow(); }
  dirty = false;
}

/**
 * Leave the open game for another, made by `next` ('open': one of Your games; 'new': a new one). The open game is
 * kept FIRST. On a full device: opening another game, you're asked whether to save the open one as a .zip first (or
 * stay); a new game that doesn't fit isn't made. Either way the open game is never lost. With no library at all:
 * the new game is put in as before (the caller has asked).
 */
async function switchTo(next: () => Promise<Project>, kind: 'open' | 'new'): Promise<boolean> {
  await started;
  if (!(await homeHooks.beforeSwitch())) return false;
  if (!lib) {
    let p: Project;
    try { p = await next(); } catch (e) { note(e, 'always'); return false; }
    put(p);
    return true;
  }
  const from = state.project.tutorial ? null : state.project;
  if (from) ensureId(from);
  const r = await lib.switchGame(from ? withoutPreview(from) : null, next, put);
  if (r.ok) { toldFull = false; return true; }
  const err = r.error;
  if (kind === 'open' && from && (err.kind === 'full' || err.kind === 'unavailable')) {
    // (it couldn't be kept: a .zip of it first, if you like, and then the other game)
    if ((await askFull(from, err)) !== 'zip') return false;
    try { put(await next()); const id = currentGameId(); if (id) await lib.setOpen(id).catch(() => {}); return true; }
    catch (e) { note(e, 'always'); return false; }
  }
  if (kind === 'new' && err.kind === 'full') {
    trouble = err;
    tell();
    toast(`📵 No room on this device for another game. “${state.project.name}” stays open — delete games you don’t need (🏠 Home › ⋯ › 🗑 Delete), then try again`, 5000);
    return false;
  }
  note(err, 'always');
  return false;
}

/** Open one of Your games. */
export async function openGame(id: string): Promise<boolean> {
  if (currentGameId() === id) return true;
  return switchTo(async () => {
    const { project, missing, card } = await lib!.open(id);
    if (missing) toast(`⚠️ ${missing} of “${card.name}”’s pictures or sounds weren’t found on this device`, 4000);
    return project;
  }, 'open');
}

/** A whole project to work on (a template, a sample, a .zip, File › New): a game of its own in Your games. */
export function newGame(p: Project): Promise<boolean> {
  return switchTo(async () => { if (lib) await lib.add(p, { open: true }); return p; }, 'new')
    .then((ok) => { if (ok) earn('game.made', { id: `${p.name}·${Date.now()}` }); return ok; });
}

/** ＋ An empty game, named so it's told apart ("My Game 2"). */
export async function newBlank(): Promise<boolean> {
  const names = (await listGames()).map((c) => c.name);
  return newGame(blankProject(newGameName(names)));
}

/** 📂 A .zip picked from Files, opened as a game of its own. */
export async function importZip(): Promise<boolean> {
  const file = await pickFile('.zip,.json,application/zip,application/json');
  if (!file) return false;
  let p: Project;
  try { p = await homeHooks.readZip(file); } catch (e) { alert('Could not open that file:\n' + (e as Error).message); return false; }
  const ok = await newGame(p);
  if (ok) toast(`📂 Opened ${p.name}${lib ? ' — it’s in 🏠 Your games now' : ''}`, 2600);
  return ok;
}

/** 💾 A game saved as a .zip (to Files › Downloads): its own copy, carrying no card id. */
export async function exportZip(id: string): Promise<void> {
  await started;
  let p: Project;
  try {
    if (id === currentGameId()) { await keepNow('home'); p = withoutPreview(state.project); }
    else if (lib) p = (await lib.open(id)).project;
    else return;
    await homeHooks.saveZip(unstamped(p));
    toast('💾 Saved — check Files › Downloads');
  } catch (e) { alert('Could not save:\n' + (e as Error).message); }
}

/** ✏️ A new name: the open game's in the editor (a change to undo), another's on its card. */
export async function renameGame(id: string, name: string): Promise<void> {
  await started;
  const clean = name.trim();
  if (!clean) return;
  if (id === currentGameId()) { state.project.name = clean; changed('all'); await keepNow('home'); return; }
  try { await lib?.rename(id, clean); } catch (e) { note(e, 'always'); }
}

/** ⧉ A copy (the open game kept first, so the copy is as it is now). */
export async function duplicateGame(id: string): Promise<GameCard | null> {
  await started;
  if (!lib) return null;
  if (id === currentGameId()) await keepNow('home');
  try { return await lib.duplicate(id); } catch (e) { note(e, 'always'); return null; }
}

/**
 * 🗑 Delete. The open game: another is opened first (the one changed last, or a new empty game). `undo`: it can be
 * brought back for a few seconds (finishDeletes lets it go). null: nothing deleted.
 */
export async function deleteGame(id: string): Promise<{ undo: boolean } | null> {
  await started;
  if (!lib) return null;
  if (id === currentGameId()) {
    const others = (await listGames()).filter((c) => c.id !== id);
    const ok = others.length ? await openGame(others[0].id) : await newBlank();
    if (!ok) return null;
  }
  try { return await lib.remove(id); } catch (e) { note(e, 'always'); return null; }
}

/** ↶ A delete undone. */
export async function undoDelete(id: string): Promise<boolean> {
  try { await lib?.restore(id); return !!lib; } catch (e) { note(e, 'always'); return false; }
}

/** Games deleted at least `olderThan` ms ago, gone for good. */
export async function finishDeletes(olderThan: number): Promise<void> {
  try { await lib?.purge(olderThan); } catch { /* (next start) */ }
}

/**
 * 🎓 A tutorial left: back to the game that was open before it -- its copy in Your games, as it was last kept --
 * rather than the Academy's own stash of it. False: none to go back to (no library, or no game): the caller does as
 * before.
 */
export async function homeBack(): Promise<boolean> {
  await started;
  if (!lib) return false;
  try {
    const id = await lib.lastOpen();
    if (!id) return false;
    put((await lib.open(id)).project);
    return true;
  } catch { return false; }
}

// ============================================================
// Plain words, and the defaults
// ============================================================

const asErr = (e: unknown): LibraryError => {
  const err = asLibraryError(e);
  return err instanceof LibraryError ? err : new LibraryError('broken', err.message);
};

/** Say what went wrong: 'once' (a keep on its own: a full device is told once until a keep works again) or 'always'. */
function note(e: unknown, how: 'once' | 'always' = 'once') {
  const err = asErr(e);
  if (err.kind === 'full' || err.kind === 'unavailable') { trouble = err; tell(); }
  if (err.kind === 'full') {
    if (how === 'once' && toldFull) return;
    toldFull = true;
    toast(`📵 This device is full: “${state.project.name}”’s newest changes aren’t in 🏠 Your games (it’s still saved as you go)`, 5000);
    return;
  }
  if (err.kind === 'unavailable') { if (how === 'always') toast(`⚠️ ${UNAVAILABLE_TEXT}`, 5000); return; }
  toast(`⚠️ ${err.message}`, 4000);
}

/** The open game couldn't be kept on the way to another: save it as a .zip first, or stay on it. */
function askFull(p: Project, err: LibraryError): Promise<'zip' | 'stay'> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: 'zip' | 'stay') => { if (done) return; done = true; close(); resolve(v); };
    const close = sheet(err.kind === 'full' ? '📵 No room on this device' : '⚠️ Your games aren’t available', h('div', { class: 'home-say' },
      h('p', null, `“${p.name}” couldn’t be kept in 🏠 Your games${err.kind === 'full' ? ': there’s no room left on this device' : ''}, so it stays open. Nothing is lost — it’s still saved as you go.`),
      err.kind === 'full' && h('p', null, 'To make room: delete games you don’t need (🏠 Home › ⋯ › 🗑 Delete), or free some space on the device (on an iPhone: Settings › General › iPhone Storage).'),
      h('p', null, 'Or save it as a .zip (to Files › Downloads) and open the other game anyway.'),
      h('div', { class: 'home-say-btns' },
        h('button', { class: 'home-btn primary', onclick: async () => {
          try { await homeHooks.saveZip(unstamped(withoutPreview(p))); } catch (e2) { alert('Could not save:\n' + (e2 as Error).message); finish('stay'); return; }
          toast('💾 Saved — check Files › Downloads');
          finish('zip');
        } }, '💾 Save .zip, then open it'),
        h('button', { class: 'home-btn', onclick: () => finish('stay') }, 'Stay here')),
    ), { onClose: () => finish('stay') });
  });
}

/** A game that was left (swapped out by something else) couldn't be kept: its newest changes only in memory now. */
function leftBehind(p: Project, e: unknown) {
  const err = asErr(e);
  if (err.kind !== 'full') { note(err); return; }
  trouble = err;
  tell();
  const close = sheet('📵 No room on this device', h('div', { class: 'home-say' },
    h('p', null, `“${p.name}” couldn’t be kept in 🏠 Your games on the way out: there’s no room left on this device. Its newest changes are only here now.`),
    h('p', null, 'Save it as a .zip to keep them (Files › Downloads; File › Open project opens it again).'),
    h('div', { class: 'home-say-btns' },
      h('button', { class: 'home-btn primary', onclick: async () => {
        close();
        try { await homeHooks.saveZip(unstamped(p)); toast('💾 Saved — check Files › Downloads'); } catch (e2) { alert('Could not save:\n' + (e2 as Error).message); }
      } }, `💾 Save “${p.name}” as a .zip`),
      h('button', { class: 'home-btn', onclick: () => close() }, 'Not now')),
  ));
}

/** (the default beforeSwitch) A tutorial in progress: its game put aside and the tutorial paused, to carry on from
 *  🎓 Academy › Continue -- as ⏸ Pause does, with its game kept too. */
async function putTutorialAside(): Promise<boolean> {
  const tut = state.project.tutorial;
  if (!tut) return true;
  const [{ records, putProject, updateRecords }, { closeTutorial }] = await Promise.all([import('../tutorial/academy'), import('../tutorial/engine')]);
  const run = records().active;
  if (run && run.tut === tut.id) {
    try { await putProject(`tut:${run.tut}`, state.project); }
    catch { if (!confirm('The tutorial’s game couldn’t be put aside here: leave it anyway? (Starting it again from the 🎓 Academy starts it from the beginning.)')) return false; }
    closeTutorial();
    updateRecords((r) => { r.active = { ...run, paused: true }; });
  } else closeTutorial();
  return true;
}
