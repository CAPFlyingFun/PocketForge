// pastePrefs.ts: what pasted TEXT becomes. 'ask' (the default: it asks every time) or 'label' / 'code' once he picked
// "remember" on the question. Kept on the device; changed under 🧰 More › Pasted text.
export type PasteText = 'ask' | 'label' | 'code';
const KEY = 'pocketforge-paste-text';
export function pasteTextPref(): PasteText { try { const v = localStorage.getItem(KEY); return v === 'label' || v === 'code' ? v : 'ask'; } catch { return 'ask'; } }
export function keepPasteTextPref(v: PasteText): void { try { if (v === 'ask') localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch { /* not kept */ } }
export const PASTE_TEXT_NAMES: Record<PasteText, string> = { ask: 'ask every time', label: 'always a label', code: 'always code' };
/** The next one in the row, for the More tile. */
export const nextPasteTextPref = (v: PasteText): PasteText => (v === 'ask' ? 'label' : v === 'label' ? 'code' : 'ask');
