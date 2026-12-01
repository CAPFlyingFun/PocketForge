// editor/history.ts
// ------------------------------------------------------------
// ↶ UNDO / ↷ REDO: the project as it stood after each change, up to 50 back.
// A change is taken once the editing pauses (the same half second the
// autosave waits), so a slider dragged is one step, not a hundred.
// Kept light: the project's assets (images, sounds, models: the big part)
// are kept by reference, not copied, and a live model's picture (`thumb`,
// taken again by itself after a change) is not a change of its own.
// ------------------------------------------------------------
import type { Asset, Project } from '../types';

/** How many changes back (GAME TUNING: his "maybe up to 50"). */
export const HISTORY_MAX = 50;

interface Step { text: string; assets: Asset[] }

let steps: Step[] = [];
/** Each object's last live picture seen (an object undone back into being gets its picture again). */
const knownThumb = new Map<string, string>();
let at = -1;
const listeners: (() => void)[] = [];

/** Its text without the assets and the live pictures (what a change is). */
function textOf(p: Project): string {
  // (🏠 nor its card id in Your games, home/library.ts: giving a project its id isn't a change -- a step back gets it
  // again from the game it's a step of, home/homeLink.ts)
  return JSON.stringify(p, (k, v) => (k === 'assets' || k === 'thumb' || k === 'libraryId' ? undefined : v));
}

/** Start again from this project (a new or opened project: nothing to undo). */
export function historyReset(p: Project) {
  steps = [{ text: textOf(p), assets: p.assets }];
  at = 0;
  tell();
}

/** Take the project as it is now, if it changed since the last step. */
export function historyTake(p: Project) {
  for (const o of p.objects) if (o.sprite.model?.thumb) knownThumb.set(o.id, o.sprite.model.thumb);
  const text = textOf(p);
  if (at >= 0 && steps[at].text === text && steps[at].assets.length === p.assets.length) { steps[at].assets = p.assets; return; }
  steps = steps.slice(0, at + 1);
  steps.push({ text, assets: p.assets.slice() });
  // (the oldest let go past 50 changes: 51 states, 50 steps back)
  if (steps.length > HISTORY_MAX + 1) steps.splice(0, steps.length - (HISTORY_MAX + 1));
  at = steps.length - 1;
  tell();
}

export const canUndo = () => at > 0;
export const canRedo = () => at >= 0 && at < steps.length - 1;
export const historyCounts = () => ({ back: Math.max(0, at), ahead: Math.max(0, steps.length - 1 - at) });

/** The project one step back (or forward), with the current one's live pictures kept; null when there's none. */
export function historyMove(by: -1 | 1, now: Project): Project | null {
  const to = at + by;
  if (to < 0 || to >= steps.length) return null;
  at = to;
  const step = steps[at];
  const p = JSON.parse(step.text) as Project;
  p.assets = step.assets.slice();
  // (live models' pictures: the ones on screen, where the object is still there)
  const thumbs = new Map(now.objects.map((o) => [o.id, o.sprite.model?.thumb]));
  for (const o of p.objects) { const t = thumbs.get(o.id) ?? knownThumb.get(o.id); if (t && o.sprite.model) o.sprite.model.thumb = t; }
  tell();
  return p;
}

export function onHistory(fn: () => void) { listeners.push(fn); }
function tell() { listeners.forEach((fn) => fn()); }
