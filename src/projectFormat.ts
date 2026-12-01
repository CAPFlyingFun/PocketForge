// projectFormat.ts
// ------------------------------------------------------------
// 📄 A PROJECT'S FORMAT VERSION, and the steps that bring an older one up to date. A project says which version of
// the format it was saved in (Project.version); as it's opened -- from a .zip, Your games, a snapshot, the quick
// backup, an exported game -- each step from its version on is applied in turn, so every old project keeps opening.
// A project from a NEWER PocketForge than this one is opened as it is, and said so.
//   1  the first format
//   2  🧩 mechanics may live in a project (Project.mechanics, a node's mechanics, an event's "from"): optional fields,
//      so nothing of a version 1 project changes
// ------------------------------------------------------------
import type { Project } from './types';

/** The format this PocketForge saves. */
export const PROJECT_VERSION = 2;

/** Each step: from a version to the next, what it changes (in words), and the change. */
const STEPS: Record<number, { what: string; step: (p: Project) => void }> = {
  1: { what: 'mechanics may live in a project (nothing to change)', step: () => {} },
};

/** What upgrading did: the version it was in, and whether it's from a newer PocketForge than this one. */
export interface Upgraded { from: number; newer: boolean; steps: string[] }

/** 📄 Bring a project up to this PocketForge's format, in place (it's opened as it is when it's newer). */
export function upgradeProject(p: Project): Upgraded {
  const from = Number.isInteger(p.version) && p.version >= 1 ? p.version : 1;
  if (from > PROJECT_VERSION) return { from, newer: true, steps: [] };
  const steps: string[] = [];
  for (let v = from; v < PROJECT_VERSION; v++) {
    const s = STEPS[v];
    if (!s) throw new Error(`No way to bring a project from version ${v} to ${v + 1}.`);
    s.step(p);
    steps.push(`${v} → ${v + 1}: ${s.what}`);
  }
  p.version = PROJECT_VERSION;
  return { from, newer: false, steps };
}

/** Words for a project from a newer PocketForge (said as it opens). */
export const NEWER_TEXT = 'This game was saved by a newer PocketForge: open it there to be sure every part of it works.';
