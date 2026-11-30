// tutorial/academy.ts
// ------------------------------------------------------------
// 🎓 POCKETFORGE ACADEMY'S OWN RECORDS, kept on this device and never inside a game project:
//   - the tutorial being worked through (which, which step, what it has seen, hints and help used), so it carries
//     on after the tab is closed or the page loaded again;
//   - each tutorial's history: when it was finished, how many times, which lessons;
//   - (later stages: Creator XP, Forge Coins, achievements -- separate from any game's own currencies).
// Projects themselves are put aside in the browser's database (IndexedDB), which holds far more than localStorage:
// the maker's own project while a tutorial runs, and each tutorial's project, to come back to.
// ------------------------------------------------------------
import type { Project } from '../types';

const KEY = 'pocketforge-academy-v1';

export interface Run {
  tut: string;
  /** The tutorial's version it was started on (steps are found by id, so a newer version carries on). */
  version: number;
  /** The step it is on (its id). */
  step: string;
  /** What each step has seen so far (a play check's notes: "the ship has moved"), by step id. */
  seen: Record<string, Record<string, unknown>>;
  /** 💡 hints shown and 🪄 steps done for the maker: never cost anything, but kept for the maker's own record. */
  hints: number;
  assisted: number;
  startedAt: number;
  /** 🎯 Guided (everything pointed at) or ✍️ Practice (a list of what to do; pointing only when asked). */
  mode?: 'guided' | 'practice';
  /** ⏸ Put aside by the maker (the card is hidden until they carry on). */
  paused?: boolean;
  /** True while the maker's own project is put aside (it comes back when they leave the tutorial). */
  stashed?: boolean;
}

export interface Finished { times: number; first: number; last: number; assisted: number }

/** 📂 A tutorial game kept: a finished one, or one put aside by starting over. */
export interface Version { key: string; tut: string; at: number; done: boolean }

export interface Records {
  active: Run | null;
  /** 📂 Every tutorial game kept (newest first, up to 30): play one, or open a copy as a game of your own. */
  versions?: Version[];
  finished: Record<string, Finished>;
  /** Lessons finished, by tutorial (a lesson's id), for revisiting one. */
  lessons: Record<string, string[]>;
}

export function records(): Records {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Records | null;
    if (r && typeof r === 'object') return { active: r.active ?? null, finished: r.finished ?? {}, lessons: r.lessons ?? {}, versions: r.versions ?? [] };
  } catch { /* none kept */ }
  return { active: null, finished: {}, lessons: {} };
}

export function keepRecords(r: Records) {
  try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* not kept (private mode) */ }
}

/** Change the records and keep them. */
export function updateRecords(fn: (r: Records) => void) {
  const r = records();
  fn(r);
  keepRecords(r);
  return r;
}

// ---------- 📦 projects put aside (IndexedDB) ----------
const DB = 'pocketforge-academy';
const STORE = 'projects';

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Put a project aside under a name ('mine': the maker's own; 'tut:asteroids': a tutorial's). */
export async function putProject(name: string, p: Project | null) {
  const d = await db();
  await new Promise<void>((resolve, reject) => {
    const tx = d.transaction(STORE, 'readwrite');
    if (p) tx.objectStore(STORE).put(JSON.parse(JSON.stringify(p)), name); else tx.objectStore(STORE).delete(name);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  d.close();
}

export async function getProject(name: string): Promise<Project | null> {
  const d = await db();
  const p = await new Promise<Project | null>((resolve, reject) => {
    const req = d.transaction(STORE, 'readonly').objectStore(STORE).get(name);
    req.onsuccess = () => resolve((req.result as Project) ?? null);
    req.onerror = () => reject(req.error);
  });
  d.close();
  return p;
}

/** 📂 Keep a tutorial's game as a version (its project put in the database, listed in the records). */
export async function keepVersion(tut: string, p: Project, done: boolean) {
  const key = `ver:${tut}:${Date.now()}`;
  await putProject(key, p);
  let dropped: Version[] = [];
  updateRecords((r) => {
    const all = [{ key, tut, at: Date.now(), done }, ...(r.versions ?? [])];
    r.versions = all.slice(0, 30);
    dropped = all.slice(30);
  });
  for (const v of dropped) await putProject(v.key, null).catch(() => {});
}

/** Forget a kept version. */
export async function dropVersion(key: string) {
  updateRecords((r) => { r.versions = (r.versions ?? []).filter((v) => v.key !== key); });
  await putProject(key, null).catch(() => {});
}
