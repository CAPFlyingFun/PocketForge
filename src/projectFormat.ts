// projectFormat.ts
// ------------------------------------------------------------
// 📄 A PROJECT'S FORMAT VERSION, and the steps that bring an older one up to date. A project says which version of
// the format it was saved in (Project.version); as it's opened -- from a .zip, Your games, a snapshot, the quick
// backup, an exported game -- each step from its version on is applied in turn, so every old project keeps opening.
// A project from a NEWER PocketForge than this one is opened as it is, and said so.
//   1  the first format
//   2  🧩 mechanics may live in a project (Project.mechanics, a node's mechanics, an event's "from"): optional fields;
//      🎥 view defaults (views.ts): a model at the game's camera angle follows it (ModelLook.inheritView)
//   3  🧭 an emoji's Art faces left unset is Auto -- its emoji's own way on each device (emojiFacing.ts); it was →
// ------------------------------------------------------------
import { readRigs } from './rigs';
import type { Project } from './types';

/** The format this PocketForge saves. */
export const PROJECT_VERSION = 3;

/** Each step: from a version to the next, what it changes (in words), and the change. */
const STEPS: Record<number, { what: string; step: (p: Project) => void }> = {
  1: {
    what: 'mechanics may live in a project; a 3D model seen from the game’s own camera angle follows it (views.ts)',
    step: (p) => {
      // (🎥 the game's 3D view used to be copied into every model as it was changed: a model at the game's angle now
      // follows it, so it sees the same; one at an angle of its own keeps it)
      const game = typeof p.settings.view3d === 'number' ? p.settings.view3d : 0;
      for (const o of p.objects) {
        const m = o.sprite.model;
        if (m && m.inheritView === undefined && m.elevation === game) m.inheritView = true;
      }
    },
  },
  2: {
    what: 'an emoji’s Art faces left unset is now 🧭 Auto (its emoji’s own way on each device): one in an older game keeps → Right, as it was',
    step: (p) => {
      // (an older game was made, and maybe made to look right, with it as →: it stays so -- 🧭 Auto is a tap away)
      for (const o of p.objects) if (o.sprite.shape === 'emoji' && o.sprite.facing === undefined) o.sprite.facing = 0;
    },
  },
};

/** What upgrading did: the version it was in, and whether it's from a newer PocketForge than this one. */
export interface Upgraded { from: number; newer: boolean; steps: string[] }

/** 📄 Bring a project up to this PocketForge's format, in place (it's opened as it is when it's newer). */
export function upgradeProject(p: Project): Upgraded {
  const from = Number.isInteger(p.version) && p.version >= 1 ? p.version : 1;
  // 🦴 its rig books read as a file's are: only what's well made kept (rigs.ts)
  if (p.rigs !== undefined) p.rigs = readRigs(p.rigs);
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
