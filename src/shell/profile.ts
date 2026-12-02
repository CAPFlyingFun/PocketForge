// shell/profile.ts
// ------------------------------------------------------------
// 💾 ONE SAVE FOR A PROFILE: what a game keeps on this device -- every 💾
// variable, its currencies, its shell progress (shell/progress.ts) -- in one
// of a few SLOTS, with a slot chosen, Reset, and a save FILE to take to
// another device (export and import). The game's own save (runtime.ts
// SaveData) is the slot's: slot 1 is where a game always kept it, so a game
// that turns the profile on keeps what it had.
//
// Nothing here is secret: a save file holds a game's numbers only (never an
// API key or anything of the editor's).
// ------------------------------------------------------------

/** Where things are kept (localStorage, or a stand-in for the tests). */
export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
const store = (): Store | null => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };

/** A game's save key for a slot: slot 1 is the game's own (as it always was). */
export function slotKey(game: string, slot = 1): string {
  const base = `pocketforge-save:${game || 'Untitled'}`;
  return slot > 1 ? `${base}#${slot}` : base;
}
const chosenKey = (game: string) => `pocketforge-save-slot:${game || 'Untitled'}`;
/** The slot chosen on this device (1 when none has been). */
export function chosenSlot(game: string, slots = 1, s: Store | null = store()): number {
  const n = Math.round(Number(s?.getItem(chosenKey(game))) || 1);
  return Math.max(1, Math.min(Math.max(1, slots), n));
}
export function chooseSlot(game: string, slot: number, s: Store | null = store()) {
  try { if (slot > 1) s?.setItem(chosenKey(game), String(Math.round(slot))); else s?.removeItem(chosenKey(game)); } catch { /* fine */ }
}
/** What a slot holds (null: nothing). */
export function readSlot(game: string, slot = 1, s: Store | null = store()): Record<string, unknown> | null {
  try { const t = s?.getItem(slotKey(game, slot)); return t ? (JSON.parse(t) as Record<string, unknown>) : null; } catch { return null; }
}
/** When a slot was last saved (ms; 0: never), for a slot picker. */
export function slotTime(game: string, slot = 1, s: Store | null = store()): number {
  return Number(readSlot(game, slot, s)?.at) || 0;
}
export function writeSlot(game: string, slot: number, data: Record<string, unknown> | null, s: Store | null = store()): boolean {
  try {
    if (!data || !Object.keys(data).length) s?.removeItem(slotKey(game, slot));
    else s?.setItem(slotKey(game, slot), JSON.stringify(data));
    return true;
  } catch { return false; }
}
/** Erase every slot a game has (the editor's "Clear test save"). */
export function clearAll(game: string, slots = 5, s: Store | null = store()) {
  for (let i = 1; i <= Math.max(5, slots); i++) writeSlot(game, i, null, s);
  chooseSlot(game, 1, s);
}

/** 💾 A save FILE's words: the game's name, the slot it came from, what it held. */
export const SAVE_FILE = 'pocketforge-save';
export function saveFileText(game: string, slot = 1, s: Store | null = store()): string {
  return JSON.stringify({ format: SAVE_FILE, version: 1, game, slot, at: Date.now(), data: readSlot(game, slot, s) ?? {} }, null, 1);
}
/** Read a save file into a slot. Its own words if it can't be ('' when it's done). */
export function loadSaveFile(game: string, slot: number, text: string, s: Store | null = store()): string {
  let f: any;
  try { f = JSON.parse(text); } catch { return 'That isn’t a save file.'; }
  if (!f || f.format !== SAVE_FILE || typeof f.data !== 'object' || !f.data) return 'That isn’t a PocketForge save file.';
  if (f.game && f.game !== game) return `That save is for “${String(f.game).slice(0, 40)}”, not this game.`;
  // (a save holds numbers, words and lists only: anything else is left out)
  const clean = JSON.parse(JSON.stringify(f.data, (_k, v) => (typeof v === 'function' ? undefined : v)));
  return writeSlot(game, slot, clean, s) ? '' : 'Couldn’t keep it: the device’s storage is full or switched off.';
}
