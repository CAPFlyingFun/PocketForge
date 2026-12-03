// editor/boneEditorNow.ts
// ------------------------------------------------------------
// 🎓 The bone editor open now, for a lesson's 🪄 Do it for me and for tests -- kept apart from the editor itself
// (boneEditor.ts, which brings three.js and its CSS with it), so a lesson can ask without loading it.
// ------------------------------------------------------------

/** What a lesson (or a test) may ask of the bone editor that's open. */
export interface BoneEditorNow {
  /** Its bones' names, in its layout's order. */
  bones: readonly string[];
  /** The bone picked (-1: none). */
  picked(): number;
  pick(i: number): void;
  /** The tab shown, and another opened. */
  tab(): string;
  openTab(t: 'bones' | 'parts' | 'animate' | 'people'): void;
  /** The pose on show: each bone turned from its rest. */
  pose(): Map<string, [number, number, number]>;
  /** Turn the picked bone (or the group turned) by degrees about X, Y or Z, as a ring does. */
  turn(axis: 0 | 1 | 2, deg: number): void;
  /** Keep the pose on show in its book, by name (as 💾 Save pose). */
  savePose(name: string): void;
  /** Close it (forced: without asking about a clip not saved). */
  close(force?: boolean): void;
}

let handle: BoneEditorNow | null = null;
/** The bone editor open now (null: none is). */
export const boneEditorNow = (): BoneEditorNow | null => handle;
/** (the bone editor says it's open, and closed) */
export function setBoneEditorNow(next: BoneEditorNow | null, only?: BoneEditorNow | null) {
  if (next === null && only !== undefined && handle !== only) return;
  handle = next;
}
