// clipboard.ts
// ------------------------------------------------------------
// 📋 Copy and paste events and blocks: between nodes, and between projects.
// What's copied is kept on this device (localStorage), so it survives a reload
// or opening another project. It's plain project data (the same shape a
// project file keeps), so pasting can't bring anything else with it.
// ------------------------------------------------------------

import type { Action, EventDef } from '../types';

const KEY = 'pocketforge.clipboard';

/** What's on the clipboard: some events (from one node), or some blocks (from one event). */
export type Clip =
  | { kind: 'events'; items: EventDef[]; from: string }
  | { kind: 'blocks'; items: Action[]; from: string };

/** Put events or blocks on the clipboard (a copy: changing the originals later doesn't change it). */
export function copyClip(clip: Clip) {
  try { localStorage.setItem(KEY, JSON.stringify(clip)); } catch { /* full or blocked: nothing kept */ }
}

/** What's on the clipboard, or null. Anything that isn't events or blocks is ignored. */
export function readClip(): Clip | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!c || !Array.isArray(c.items) || !c.items.length) return null;
    if (c.kind === 'events' && c.items.every((e: any) => typeof e?.type === 'string' && Array.isArray(e.actions))) return c;
    if (c.kind === 'blocks' && c.items.every((a: any) => typeof a?.block === 'string' && a.args && typeof a.args === 'object')) return c;
  } catch { /* not ours */ }
  return null;
}

/** Fresh copies to paste (so two pastes never share their blocks). */
export function pasteCopies<T>(items: T[]): T[] {
  // (🧩 a pasted copy is the maker's own: not a mechanic's events any more -- its tag left behind)
  return JSON.parse(JSON.stringify(items), (k, v) => (k === 'from' && v && typeof v === 'object' && 'use' in v && 'mechanic' in v ? undefined : v));
}

/** "2 blocks", "1 event": what a paste button says it will add. */
export function clipCount(c: Clip): string {
  const n = c.items.length;
  return c.kind === 'events' ? (n === 1 ? '1 event' : `${n} events`) : n === 1 ? '1 block' : `${n} blocks`;
}
