/**
 * WHAT A CHARACTER ASKED FOR AND WHAT SHE WAS PUT IN (Joshua, 2026-11-28, of his Kimberly loaded by PocketForge in the
 * room's bikini where she was saved in her own outfit: "It says this, but no loading/updating screen... It loads the model
 * with bikini on by default… so it's like it's not reading the stats in the ZIP correctly"). Until now a character the room
 * could not dress as saved was dressed in what it could show, and said so -- if at all -- in the Library's status line,
 * which a game running the room hidden never sees. This says it in a record a game can read and a person can be told:
 *   - `loadProblems`: before she is put on, what of the save this builder has not got (her body, her outfit, a shared
 *     outfit she is based on, a piece's template, her hairstyle);
 *   - `dressedProblems`: once the room has her, what she wears against what was asked (her body, her outfit, each painted
 *     piece, her hair).
 * Pure: the room keeps the record (`SarahLabScene.ts`: `characterReport`, the status line's `data-report`, the hook
 * `onCharacterLoaded`).
 */
import type { CharacterBook, CharacterSave, SavedClothes } from './characterSaves';
import { headOf, resolveClothes } from './characterSaves';
import { isMaleModel } from './sarahLabTool';

/** The event a room's Library status line sends (bubbling) once a character is dressed: its `detail` the report. */
export const CHARACTER_LOADED_EVENT = 'ccbs:character-loaded';

/** What of a character the room was asked to put on. */
export interface LoadAsked {
  readonly name: string;
  /** Her body's model id (null: the save holds no body, and she keeps the one she has). */
  readonly model: string | null;
  /** Her outfit's name (null: the save holds no clothes). */
  readonly outfit: string | null;
  /** The shared outfit she is based on (null: her own). */
  readonly basedOn: string | null;
  /** Each painted layer's template id by its slot, '' painted by hand, null an empty slot. */
  readonly pieces: readonly (string | null)[];
  /** Her hairstyle's id ('none' no hair; null: the save holds no body). */
  readonly hair: string | null;
}
/** What she has on once the room has her. */
export interface LoadWorn {
  readonly model: string;
  readonly outfit: string;
  readonly pieces: readonly (string | null)[];
  readonly hair: string | null;
}
export interface CharacterLoadReport {
  readonly name: string;
  /**
   * 'loading' while the room puts her on; 'done' once it has. 'late' when she is not dressed `LOAD_REPORT_WAIT_MS` on:
   * `problems` says what the room is still waiting for, and a 'done' follows if she is dressed after all.
   */
  readonly state: 'loading' | 'late' | 'done';
  /** Done with nothing wrong. */
  readonly ok: boolean;
  readonly asked: LoadAsked;
  readonly worn: LoadWorn | null;
  readonly problems: readonly string[];
  /** From the load being asked to the report's end, in seconds. */
  readonly seconds: number;
}

/** A save's layers as `LoadAsked` keeps them. */
export function piecesOf(clothes: Omit<SavedClothes, 'outfit'> | null): (string | null)[] {
  return clothes ? clothes.layers.map((l) => (l ? l.template?.id ?? '' : null)) : [];
}

/** What a save asks the room for. */
export function askedOf(book: CharacterBook, save: CharacterSave): LoadAsked {
  const worn = save.clothes ? resolveClothes(book, save.clothes) : null;
  return {
    name: save.name, model: save.body?.model ?? null,
    outfit: save.clothes ? worn?.outfit ?? null : null,
    basedOn: save.clothes && 'basedOn' in save.clothes ? save.clothes.basedOn : null,
    // (a save with no head of its own has its body's own: its hairstyle is the one asked for)
    pieces: piecesOf(worn), hair: save.body ? headOf(save.body, isMaleModel(save.body.model)).hair.style : null,
  };
}

/** What this builder has, asked by the room (all of them pure lookups of its own tables). */
export interface BuilderKnows {
  model(id: string): boolean;
  /** Its outfit by name (a former name too), and whether it is offered on that model. */
  outfit(name: string, model: string | null): 'yes' | 'unknown' | 'not-on-model';
  template(id: string): boolean;
  /** A hairstyle on that model ('none' always is). */
  hair(id: string, model: string | null): boolean;
}

/** Before she is put on: what of her save this builder cannot do as saved, in plain words. */
export function loadProblems(book: CharacterBook, save: CharacterSave, knows: BuilderKnows): string[] {
  const out: string[] = [];
  const model = save.body?.model ?? null;
  if (model && !knows.model(model)) out.push(`her body "${model}" is not one of this builder's: she keeps the body she has`);
  if (save.clothes) {
    const worn = resolveClothes(book, save.clothes);
    if (!worn) out.push(`her clothes are based on the shared outfit "${(save.clothes as { basedOn: string }).basedOn}", which is not in the book: her clothes were not put on`);
    else {
      const has = knows.outfit(worn.outfit, model && knows.model(model) ? model : null);
      if (has === 'unknown') out.push(`her outfit "${worn.outfit}" is not one of this builder's: her pieces go on over the outfit she has`);
      else if (has === 'not-on-model') out.push(`her outfit "${worn.outfit}" is not offered on her body`);
      const unknown = [...new Set(worn.layers.flatMap((l) => (l?.template && !knows.template(l.template.id) ? [l.template.id] : [])))];
      for (const id of unknown) out.push(`the piece "${id}" is not one of this builder's templates`);
    }
  }
  const hair = save.body ? headOf(save.body, isMaleModel(save.body.model)).hair.style : null;
  if (hair && hair !== 'none' && !knows.hair(hair, model)) out.push(`her hairstyle "${hair}" is not one of this builder's: she has none`);
  return out;
}

const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();

/**
 * Once the room has her: what she wears against what was asked. `outfitAs` gives an outfit's name as the room calls it now
 * (a save's former name is the same outfit).
 */
export function dressedProblems(asked: LoadAsked, worn: LoadWorn, outfitAs: (name: string) => string = (n) => n): string[] {
  const out: string[] = [];
  if (asked.model && !same(asked.model, worn.model)) out.push(`she was asked for on the body "${asked.model}" and stands on "${worn.model}"`);
  if (asked.outfit !== null && !same(outfitAs(asked.outfit), worn.outfit)) out.push(`she was saved in "${asked.outfit}" and wears "${worn.outfit}"`);
  if (asked.outfit !== null) {
    const n = Math.max(asked.pieces.length, worn.pieces.length);
    for (let i = 0; i < n; i++) {
      const a = asked.pieces[i] ?? null, w = worn.pieces[i] ?? null;
      if (a === w) continue;
      const name = (id: string) => (id ? `"${id}"` : 'a piece painted by hand');
      if (a !== null && w === null) out.push(`her layer ${i + 1}, ${name(a)}, was not put on`);
      else if (a === null && w !== null) out.push(`her layer ${i + 1} wears ${name(w)}, which she was not saved in`);
      else out.push(`her layer ${i + 1} wears ${name(w!)} where she was saved in ${name(a!)}`);
    }
  }
  if (asked.hair !== null && (asked.hair === 'none' ? worn.hair !== null : !same(asked.hair, worn.hair))) out.push(`her hair was saved as "${asked.hair}" and is "${worn.hair ?? 'none'}"`);
  return out;
}

/** The report's one line for a person. */
export function reportLine(r: CharacterLoadReport): string {
  if (r.state === 'loading') return `Loading ${r.name}…`;
  if (r.state === 'late') return `Still putting ${r.name} on after ${Math.round(r.seconds)} s: ${r.problems.join('; ')}.`;
  return r.ok ? `Loaded ${r.name} as saved (${r.seconds.toFixed(1)} s).` : `Loaded ${r.name}, but ${r.problems.join('; ')}.`;
}
