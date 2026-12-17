/**
 * CHARACTER SAVES (Joshua, 2026-10-22: "I can adjust how Sarah looks, do any minor adjustments, maybe change her outfit
 * color/style, etc and it gives me the option to save all, just the body, or just clothing... it will save all the
 * value and that will be like the starting").
 *
 * A save is a NAME (Sarah, Lena, ...) holding a body, an outfit, or both:
 *   - the BODY: which model, her bump (the STARTING size; the story clock that grows and later eases it is the game's,
 *     later), every body-shape control, the belly refinement, RANDOMIZE's ranges and locks (`actor/bodyRandom.ts`), and
 *     her pregnancy -- PREGNANT on or off and her weeks as typed (`pregnancy.ts`), numbers the game can grow her by --
 *     and her own lungs and heart (actor/vitals.ts `Lungs`, `Heart`), numbers a game breathes her by;
 *   - the CLOTHES: the outfit she wears, each paint layer (its template and dial settings, or the hand-painted mask
 *     when there is no template), its fabric, colour, stitch and detail-through-paint, each modelled garment's fabric,
 *     the shirt length, the outfit's BREAST and NAVEL DETAIL (each AUTO or a manual value: `DetailOverride`), the
 *     pieces made in the clothing builder (`built`: straps and cords as data, `strapData.ts`), and the NEW TEE's
 *     settings with the cloth dials it is worn with (`garment`, `garment/settings.ts`) -- never its mesh: loading
 *     remakes the tee from them and her own body.
 * Saving one part under a name keeps the other part that name already holds, so a body and an outfit can be built and
 * saved separately and still make one character. Loading puts on only what the save holds.
 *
 * OUTFITS are a library of their own (Joshua, 2026-10-22: "Sarah's personal red maternity outfit, Lena's utility outfit,
 * a generic academy uniform... reusable by any compatible female character without duplicating their underlying
 * geometry or texture files. A personal outfit can reference a shared preset and store character-specific overrides
 * such as colors, fabrics, or garment choices. Editing that character's copy should not unexpectedly change the shared
 * original"). An outfit is paint and fabric choices on the shared base model -- no geometry or image of its own -- so
 * any character on that model can wear it. A character's clothes are either a whole outfit of her own, or a REFERENCE
 * to a library outfit with only what she changed (`OutfitRef`): her colours, fabrics, detail, garment choices, shirt
 * length, and the new tee's settings and dials she moved. Saving her copy writes only her overrides; the library outfit
 * is never touched by it.
 *
 * The whole book is one versioned document (`persistence/store.ts`); the room keeps it on the device and can export
 * it as a file and import one, which is how a character moves to another device and, later, into the game.
 *
 * Pure: no DOM, no storage. Reading is defensive -- an imported file is untrusted -- and never throws.
 */
import type { FabricChoice } from './fabricLibrary';
import type { LayerDetail } from './detailMaterials';
import type { CoverageParams } from './paintTemplates';
import type { RandomRule, RandomRules } from '../actor/bodyRandom';
import { builtToJson, sanitizeBuilt, type BuiltPieces } from './strapData';
import { readTint } from './fabricTint';
import { readPregnancy, type Pregnancy } from './pregnancy';
import { headDefault, isDefaultHead, normaliseHead, type HeadLook } from './headLook';
import {
  GARMENT_DEFAULTS, GARMENT_RECORD_VERSION, clampGarmentSettings, sameGarment, type GarmentRecord, type GarmentSettings,
} from './garment/settings';
import { CLOTH_TUNE_DEFAULT, isMaleModel, type ClothTune } from './sarahLabTool';
import { heartDefault, lungsDefault, readHeart, readLungs, type Heart, type Lungs } from '../actor/vitals';
import { readSkirtRecord, sameSkirt, type SkirtRecord } from './skirt/skirtDraft';

import { PICTURE_ID } from './pictureStore';
import { finishIsPlain, readAccents, readFinish, type Accent, type Finish } from './accents';
export type SaveScope = 'all' | 'body' | 'clothes';

export interface SavedBody {
  /** `SARAH_LAB_MODELS` id. */
  readonly model: string;
  /** Her starting bump, percent. */
  readonly bump: number;
  /** `serializeShape` text. */
  readonly shape: string;
  readonly refine: boolean;
  /** RANDOMIZE's ranges and locks (`RandomRules`), as kept; each is clamped to its slider when used. */
  readonly random: RandomRules;
  /**
   * Her pregnancy (`pregnancy.ts`): PREGNANT on or off, and her weeks as typed (the exact week for a belly %, her belly %
   * at week 1 and at delivery, the delivery week; each null when not typed). Left out by a save from before, which
   * `pregnancyOf` reads from her shape.
   */
  readonly pregnancy?: Pregnancy;
  /**
   * Her head's look (`headLook.ts`: her hair's style, length and colour, her eyes', brows' and lips' colours and amounts,
   * her lashes, her face's sliders; Joshua, 2026-11-14: "making the eye color adjustable and more hairstyles and colors so
   * we can do Lena"). Left out when it is the head she always had (`HEAD_DEFAULT`), and by every save from before:
   * `headOf` reads those as that head.
   */
  readonly head?: HeadLook;
  /**
   * Her own lungs and heart (actor/vitals.ts `Lungs`, `Heart`; Galaxy Defender, 2026-11-25: "Per-character lung settings,
   * saved with the character and in its JSON export, as customizable defaults (not fixed by sex)"): every number, as the
   * room breathes her by them -- the body's own (`FEMALE_LUNGS`, `MALE_LUNGS`...) with whatever was typed over them.
   * Left out by every save from before: `lungsOf`, `heartOf` read those as the body's own.
   */
  readonly lungs?: Lungs;
  readonly heart?: Heart;
  /**
   * HIS NAVEL (the male base model's NAVEL · INNIE / HALF OUT / OUTIE: 0, 0.5 or 1, `maleBelly.ts` `maleOutieField`). Left
   * out when it is his innie, and by every save from before: `maleNavelOf` reads those as his innie.
   */
  readonly maleNavel?: number;
}
/** A saved body's navel, his (0 innie, 0.5 half out, 1 outie: the nearest of those to what it kept); 0 for hers. */
export function maleNavelOf(body: SavedBody | null | undefined): number {
  if (!body || !isMaleModel(body.model) || typeof body.maleNavel !== 'number' || !Number.isFinite(body.maleNavel)) return 0;
  const v = Math.max(0, Math.min(1, body.maleNavel));
  return v < 0.25 ? 0 : v < 0.75 ? 0.5 : 1;
}
/** A saved body's lungs: what it kept, or its model's own (the male base body's, or the female's). */
export function lungsOf(body: SavedBody | null | undefined): Lungs {
  const own = lungsDefault(!!body && isMaleModel(body.model));
  return body?.lungs ? readLungs(body.lungs, own) : own;
}
/** A saved body's heart, the same way. */
export function heartOf(body: SavedBody | null | undefined): Heart {
  const own = heartDefault(!!body && isMaleModel(body.model));
  return body?.heart ? readHeart(body.heart, own) : own;
}
/** A saved body's head: what it kept, or the head she had before a head could be chosen (his own, for the male base model). */
export function headOf(body: SavedBody | null | undefined, male = false): HeadLook {
  const own = headDefault(male);
  return body?.head ? normaliseHead(body.head, own) : own;
}
/** A head as a save keeps it: nothing at all when it is the body's own head (a save from before and a save of an untouched head are the same text). */
export function savedHead(head: HeadLook, male = false): { readonly head?: HeadLook } {
  const own = headDefault(male);
  return isDefaultHead(head, own) ? {} : { head: normaliseHead(head, own) };
}

export interface SavedLayer {
  readonly choice: FabricChoice;
  readonly detail: LayerDetail;
  /** The template and its dial settings; null when the layer was painted by hand (then `mask` holds it). */
  readonly template: { readonly id: string; readonly params: CoverageParams } | null;
  /** Base64 of one byte a vertex, only for a hand-painted layer ('' otherwise). */
  readonly mask: string;
}

/**
 * BREAST and NAVEL DETAIL through the clothes (Joshua, 2026-10-22: "one shared underlying setting... Each should have its
 * own AUTO/MANUAL state"): null is AUTO (each piece's own fabric and construction decides, `detailMaterials.ts`), a number
 * is MANUAL, 0 to 1, for every piece over that detail. One per outfit, saved with the clothes, never with the body.
 */
export interface DetailOverride { readonly nipple: number | null; readonly navel: number | null; /** absent: AUTO (saves from before it had one) */ readonly vulva?: number | null; /** BODY DETAIL (bodySmoothing.ts); absent: AUTO */ readonly body?: number | null }
export const AUTO_DETAIL: DetailOverride = Object.freeze({ nipple: null, navel: null });

/**
 * What the room puts on for an outfit whose save holds no garment record: the approved tee (GARMENT_DEFAULTS) worn with
 * the cloth's own dials (CLOTH_TUNE_DEFAULT). No record and this one are the same clothes (`sameClothes`).
 */
export const GARMENT_RECORD_DEFAULT: GarmentRecord = Object.freeze({ version: GARMENT_RECORD_VERSION, settings: GARMENT_DEFAULTS, dials: CLOTH_TUNE_DEFAULT });

export interface SavedClothes {
  /** `OUTFITS` name. */
  readonly outfit: string;
  readonly shirtLength: number;
  /** Absent in saves made before it existed: AUTO. */
  readonly detail?: DetailOverride;
  /** One per paint layer, bottom first; null for an empty layer. */
  readonly layers: readonly (SavedLayer | null)[];
  /** A modelled garment's fabric choice, by garment name. */
  readonly garments: Readonly<Record<string, FabricChoice>>;
  /**
   * Pieces made in the clothing builder (`strapBuilder.ts`): straps and cords pinned to her skin by triangle and
   * barycentric weights, as editable data; their meshes are made from it. Absent in saves made before it existed, and
   * when nothing is built.
   */
  readonly built?: BuiltPieces;
  /**
   * THE NEW TEE (Stage 3): its settings and the cloth dials it is worn with, one versioned record and never its mesh;
   * loading remakes the tee from it and her own body. Present only for an outfit whose tee is the procedural garment:
   * absent for every other outfit, and in saves made before it, which load exactly as they did.
   */
  readonly garment?: GarmentRecord;
  /**
   * HER SKIRT'S NUMBERS (`skirt/skirtDraft.ts` `SkirtRecord`; Joshua, 2026-11-17: "is the length adjustable yet…?
   * …will add customization like the painted bottoms"): its length, its fit, its flare and its anchors as its panel
   * left them, never its mesh. Present only where they are not the outfit's own: absent for every outfit with no skirt,
   * for a skirt nobody moved, and in saves made before, which load as that outfit's skirt. Part of how an outfit is
   * MADE, as a painted bottom's sliders are (`sameMake`): a character who moves it wears an outfit of her own.
   */
  readonly skirt?: SkirtRecord;
  /**
   * WHAT SHE HAS TAKEN OFF of her outfit's garments (REMOVE PIECE; Joshua, 2026-11-20: "make the skirts as a layer to
   * remove"): their names -- 'skirt', and a modelled or cloth garment's ('shirtSpandexLite'). Absent: nothing; and in every
   * save made before, which load as they did. Part of how an outfit is MADE (`sameMake`).
   */
  readonly off?: readonly string[];
  /**
   * HER SHOES (sneakers.ts; Joshua, 2026-11-07): 'sneakers' or 'none'. Absent in saves made before them and in the
   * room's own outfits: whatever she has on her feet stays on.
   */
  readonly shoes?: Shoes;
}

/** What she has on her feet. */
export type Shoes = 'sneakers' | 'none';

/** What a character changed on a library outfit: per paint layer her fabric choice and detail, her garments, her length. */
export interface ClothesOverrides {
  readonly layers: readonly ({ readonly choice: FabricChoice; readonly detail: LayerDetail } | null)[];
  readonly garments: Readonly<Record<string, FabricChoice>>;
  readonly shirtLength: number | null;
  /** Her breast and navel detail when it differs from the outfit's; absent or null keeps the outfit's. */
  readonly detail?: DetailOverride | null;
  /** Her changes to the outfit's new tee; absent or null keeps the outfit's. */
  readonly garment?: GarmentOverride | null;
  /** Her shoes when they differ from the outfit's; absent or null keeps the outfit's. */
  readonly shoes?: Shoes | null;
}

/**
 * What a character changed on a library outfit's NEW TEE: only the settings and dials she moved, the way her colours
 * are kept. EASE is one field -- when any of its three numbers differs, all three are carried -- so an override never
 * holds half of one.
 */
export interface GarmentOverride {
  readonly settings?: Partial<GarmentSettings>;
  readonly dials?: Partial<ClothTune>;
}

/** A character's clothes as a library outfit plus her own changes. */
export interface OutfitRef {
  readonly basedOn: string;
  readonly overrides: ClothesOverrides;
}

export interface CharacterSave {
  readonly name: string;
  /** A small picture of her as saved (a JPEG data URL, `readThumb`), for her card. */
  readonly thumb?: string;
  /** ISO time of the last save into it. */
  readonly savedAt: string;
  readonly body: SavedBody | null;
  readonly clothes: SavedClothes | OutfitRef | null;
}

/** A library outfit. */
export interface OutfitSave {
  readonly name: string;
  /** A small picture of the outfit on her when it was saved (a JPEG data URL, `readThumb`), for its card. */
  readonly thumb?: string;
  readonly savedAt: string;
  readonly clothes: SavedClothes;
}

export interface CharacterBook {
  readonly version: 1;
  readonly characters: readonly CharacterSave[];
  readonly outfits: readonly OutfitSave[];
}

export const CHARACTER_BOOK_VERSION = 1;
export const CHARACTER_BOOK_KEY = 'traddomium.sarahlab.characters';
export const EMPTY_BOOK: CharacterBook = Object.freeze({ version: 1, characters: Object.freeze([]) as readonly CharacterSave[], outfits: Object.freeze([]) as readonly OutfitSave[] });

/** Names match whatever their case and spacing. */
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** A name as it is kept: trimmed, at most 40 characters, never empty. */
export function cleanName(name: string): string {
  const n = name.replace(/\s+/g, ' ').trim().slice(0, 40);
  return n || 'Unnamed';
}

/**
 * Save into `book` under `name`: `all` replaces both parts, `body` or `clothes` only that one (the other part the
 * name already holds is kept). The save moves to the top of the list.
 */
export function saveInto(book: CharacterBook, name: string, scope: SaveScope, body: SavedBody, clothes: SavedClothes | OutfitRef, now: string, thumb?: string | null): CharacterBook {
  const clean = cleanName(name);
  const had = book.characters.find((c) => same(c.name, clean));
  const picture = readThumb(thumb) ?? had?.thumb;
  const next: CharacterSave = {
    name: had?.name ?? clean,
    savedAt: now,
    body: scope === 'clothes' ? had?.body ?? null : body,
    clothes: scope === 'body' ? had?.clothes ?? null : clothes,
    ...(picture ? { thumb: picture } : {}),
  };
  return { ...book, characters: [next, ...book.characters.filter((c) => !same(c.name, clean))] };
}

export function removeFrom(book: CharacterBook, name: string): CharacterBook {
  return { ...book, characters: book.characters.filter((c) => !same(c.name, name)) };
}

/** Save an outfit into the library under `name` (replacing one of that name). */
export function saveOutfit(book: CharacterBook, name: string, clothes: SavedClothes, now: string, thumb?: string | null): CharacterBook {
  const clean = cleanName(name);
  const picture = readThumb(thumb) ?? findOutfit(book, clean)?.thumb;
  return { ...book, outfits: [{ name: clean, savedAt: now, clothes, ...(picture ? { thumb: picture } : {}) }, ...book.outfits.filter((o) => !same(o.name, clean))] };
}
export function removeOutfit(book: CharacterBook, name: string): CharacterBook {
  return { ...book, outfits: book.outfits.filter((o) => !same(o.name, name)) };
}
export function findOutfit(book: CharacterBook, name: string): OutfitSave | undefined {
  return book.outfits.find((o) => same(o.name, name));
}

const json = (v: unknown) => JSON.stringify(v ?? null);
/**
 * A layer's template without its shirt length: the length is the character's own (`shirtLength`), not the outfit's make.
 * Nor, on a piece that follows her belly (`CoverageParams.follow`: a waistband's rises, a tee's hem), what follows: it
 * is her belly's, and what moved it on top is the make.
 */
const make = (t: SavedLayer['template']) => json(t ? { id: t.id, params: { ...t.params, length: null, ...(t.params.follow ? { riseFront: null, riseSide: null, riseBack: null, hemFront: null, hemBack: null } : {}) } } : null);
/** Two outfits built the same way: same outfit, same templates and dials, same hand-painted masks, layer for layer. */
function sameMake(a: SavedClothes, b: SavedClothes): boolean {
  if (a.outfit !== b.outfit) return false;
  // built pieces are part of how an outfit is made: a character's own straps make it her own outfit
  if (json(a.built ? builtToJson(a.built) : null) !== json(b.built ? builtToJson(b.built) : null)) return false;
  // ...and so are a skirt's numbers
  if (!sameSkirtRecord(a.skirt, b.skirt)) return false;
  // ...and what she has taken off of it
  if (json(a.off ?? []) !== json(b.off ?? [])) return false;
  const n = Math.max(a.layers.length, b.layers.length);
  for (let i = 0; i < n; i++) {
    const x = a.layers[i] ?? null, y = b.layers[i] ?? null;
    if (!x !== !y) return false;
    if (x && y && (make(x.template) !== make(y.template) || x.mask !== y.mask)) return false;
  }
  return true;
}

/**
 * A character's clothes as she wears them now, kept as a REFERENCE to the library outfit she put on (`wornFrom`) with
 * only her changes, when they are that outfit with different colours, fabrics, detail, garments, length or new-tee
 * settings and dials; otherwise (no library outfit, or she changed its make -- a template, a dial, a painted mask) as a
 * whole outfit of her own. The new tee is never part of the make: what she moved on it is an override, like a colour.
 */
export function clothesFor(book: CharacterBook, current: SavedClothes, wornFrom: string | null): SavedClothes | OutfitRef {
  const base = wornFrom ? findOutfit(book, wornFrom) : undefined;
  if (!base || !sameMake(base.clothes, current)) return current;
  const layers = current.layers.map((l, i) => {
    const b = base.clothes.layers[i];
    return l && b && (json(l.choice) !== json(b.choice) || json(l.detail) !== json(b.detail)) ? { choice: l.choice, detail: l.detail } : null;
  });
  const garments: Record<string, FabricChoice> = {};
  for (const [k, g] of Object.entries(current.garments)) if (json(g) !== json(base.clothes.garments[k])) garments[k] = g;
  const detail = json(current.detail ?? AUTO_DETAIL) !== json(base.clothes.detail ?? AUTO_DETAIL) ? { detail: current.detail ?? AUTO_DETAIL } : {};
  // her tee against the outfit's, or against the default tee the room puts on for an outfit that holds no record
  const garment = current.garment ? garmentOverride(base.clothes.garment ?? GARMENT_RECORD_DEFAULT, current.garment) : null;
  // her shoes, where she has some the outfit says nothing of or other than it says
  const shoes = current.shoes && current.shoes !== (base.clothes.shoes ?? 'none') ? { shoes: current.shoes } : {};
  return { basedOn: base.name, overrides: { layers, garments, shirtLength: current.shirtLength !== base.clothes.shirtLength ? current.shirtLength : null, ...detail, ...(garment ? { garment } : {}), ...shoes } };
}

/** Two sets of clothes that put on the same: every layer, fabric, garment, length, detail and the new tee (for "changed?"). */
export function sameClothes(a: SavedClothes, b: SavedClothes): boolean {
  // (her shoes last whoever said them, none said being none)
  const norm = (c: SavedClothes) => json({ ...c, garment: undefined, skirt: undefined, shoes: undefined, detail: c.detail ?? AUTO_DETAIL, layers: c.layers.map((l) => l ?? null), feet: c.shoes ?? 'none' });
  // no record is the default tee, so a save from before it never reads as changed once the room puts the tee on
  return norm(a) === norm(b) && sameGarmentRecord(a.garment ?? GARMENT_RECORD_DEFAULT, b.garment ?? GARMENT_RECORD_DEFAULT) && sameSkirtRecord(a.skirt, b.skirt);
}
/** Two skirt records that cut the same skirt; none on either side is the outfit's own, and only that is the same as none. */
function sameSkirtRecord(a: SkirtRecord | undefined, b: SkirtRecord | undefined): boolean {
  return a && b ? sameSkirt(a.settings, b.settings) : !a && !b;
}

/** What a character wears: her own outfit, or the library outfit her reference names with her changes on top (a copy). */
export function resolveClothes(book: CharacterBook, clothes: SavedClothes | OutfitRef | null): SavedClothes | null {
  if (!clothes) return null;
  if (!('basedOn' in clothes)) return clothes;
  const base = findOutfit(book, clothes.basedOn);
  if (!base) return null;
  const o = clothes.overrides, length = o.shirtLength ?? base.clothes.shirtLength;
  const mine = o.garment ? someOverride(o.garment.settings ?? {}, o.garment.dials ?? {}) : null;
  return {
    ...base.clothes,
    shirtLength: length,
    layers: base.clothes.layers.map((l, i) => {
      if (!l) return l;
      const own = o.layers[i] ? { choice: o.layers[i]!.choice, detail: o.layers[i]!.detail } : {};
      // a shirt takes her length
      const template = l.template && l.template.params.length !== null && l.template.params.length !== undefined ? { ...l.template, params: { ...l.template.params, length } } : l.template;
      return { ...l, ...own, template };
    }),
    garments: { ...base.clothes.garments, ...o.garments },
    detail: o.detail ?? base.clothes.detail ?? AUTO_DETAIL,
    // with her changes, her tee whole: the outfit's record (the default when it holds none) under them; without, the
    // outfit's record as it is, and no record stays none
    ...(mine ? { garment: wornGarment(base.clothes.garment ?? GARMENT_RECORD_DEFAULT, mine) } : {}),
    // her shoes over the outfit's
    ...(o.shoes ? { shoes: o.shoes } : {}),
  };
}

// ------------------------------------------------------------------ the new tee's record

const SETTING_KEYS = Object.keys(GARMENT_DEFAULTS) as (keyof GarmentSettings)[];
const DIAL_KEYS = Object.keys(CLOTH_TUNE_DEFAULT) as (keyof ClothTune)[];

/** An override holding only what it has: no empty settings or dials, and null when there is nothing at all. */
function someOverride(settings: Partial<GarmentSettings>, dials: Partial<ClothTune>): GarmentOverride | null {
  const s = Object.keys(settings).length > 0, d = Object.keys(dials).length > 0;
  return s || d ? { ...(s ? { settings } : {}), ...(d ? { dials } : {}) } : null;
}
/** Her tee against the outfit's: each setting and dial that differs, as she has it (EASE compared and carried whole). */
function garmentOverride(base: GarmentRecord, mine: GarmentRecord): GarmentOverride | null {
  const bs = clampGarmentSettings(base.settings), ms = clampGarmentSettings(mine.settings);
  const bd = readDials(base.dials), md = readDials(mine.dials);
  const settings = Object.fromEntries(SETTING_KEYS.filter((k) => json(bs[k]) !== json(ms[k])).map((k) => [k, ms[k]])) as Partial<GarmentSettings>;
  const dials = Object.fromEntries(DIAL_KEYS.filter((k) => bd[k] !== md[k]).map((k) => [k, md[k]])) as Partial<ClothTune>;
  return someOverride(settings, dials);
}
/** The outfit's tee with her changes on top: a whole record, every setting and dial clamped. */
function wornGarment(base: GarmentRecord, mine: GarmentOverride): GarmentRecord {
  const settings = clampGarmentSettings(base.settings), dials = readDials(base.dials);
  return {
    version: GARMENT_RECORD_VERSION,
    settings: clampGarmentSettings({ ...settings, ...mine.settings }, settings),
    dials: readDials({ ...dials, ...mine.dials }, dials),
  };
}
/** Two records that put on the same tee: every setting (`sameGarment`) and every dial. */
function sameGarmentRecord(a: GarmentRecord, b: GarmentRecord): boolean {
  return sameGarment(a.settings, b.settings) && json(readDials(a.dials)) === json(readDials(b.dials));
}

/** What a save holds, as the list says it. */
export function holds(save: CharacterSave): string {
  const clothes = save.clothes ? ('basedOn' in save.clothes ? `"${save.clothes.basedOn}" + her changes` : 'own outfit') : '';
  return save.body && clothes ? `body + ${clothes}` : save.body ? 'body' : clothes || 'empty';
}

/** Merge an imported book in: an imported name replaces the same name here (characters and outfits alike). */
export function mergeBooks(into: CharacterBook, imported: CharacterBook): CharacterBook {
  const keep = <T extends { name: string }>(mine: readonly T[], theirs: readonly T[]) => [...theirs, ...mine.filter((c) => !theirs.some((t) => same(t.name, c.name)))];
  return { version: 1, characters: keep(into.characters, imported.characters), outfits: keep(into.outfits, imported.outfits) };
}

// ------------------------------------------------------------------ reading untrusted data

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

function readPick(v: unknown): FabricChoice['fabric'] {
  if (!isRecord(v) || typeof v.family !== 'string') return null;
  const tint = readTint(v.tint);
  // (a picture of his own: its id in the device's store, `pictureStore.ts`)
  const image = typeof v.image === 'string' && PICTURE_ID.test(v.image) ? v.image : null;
  return { family: v.family as NonNullable<FabricChoice['fabric']>['family'], colour: Math.round(num(v.colour, 0, 255, 0)), ...(tint ? { tint } : {}), ...(image ? { image } : {}) };
}
/** The most a card's picture may weigh, in characters of its data URL (a 168 × 224 JPEG is about 15 000). */
export const THUMB_MAX_CHARS = 80_000;
/** A card's picture from untrusted data: a base64 JPEG, WebP or PNG data URL no larger than THUMB_MAX_CHARS, or undefined. */
export function readThumb(v: unknown): string | undefined {
  return typeof v === 'string' && v.length <= THUMB_MAX_CHARS && /^data:image\/(?:jpeg|webp|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(v) ? v : undefined;
}
function readChoice(v: unknown): FabricChoice | null {
  if (!isRecord(v)) return null;
  return {
    fabric: readPick(v.fabric),
    match: v.match !== false,
    trim: readPick(v.trim),
    stitch: num(v.stitch, 0.1, 10, 1),
    opacity: v.opacity === null || v.opacity === undefined ? null : num(v.opacity, 0, 1, 1),
    // (its finish and its accents: only where it has them, so a save from before reads as the text it was)
    ...withFinish(v.finish), ...withAccents(v.accents),
  };
}
function withFinish(v: unknown): { finish?: Finish } { const f = readFinish(v); return finishIsPlain(f) ? {} : { finish: f }; }
function withAccents(v: unknown): { accents?: readonly Accent[] } { const a = readAccents(v); return a.length ? { accents: a } : {}; }
function readDetail(v: unknown): DetailOverride {
  if (!isRecord(v)) return AUTO_DETAIL;
  const one = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : null);
  // (VULVA DETAIL was written and never read back: a save loaded in AUTO -- a fault found 2026-11-29, fixed. Kept only
  // where it is a number, so a save without one reads as it did)
  const vulva = one(v.vulva), body = one(v.body);
  return { nipple: one(v.nipple), navel: one(v.navel), ...(vulva !== null ? { vulva } : {}), ...(body !== null ? { body } : {}) };
}
function readLayer(v: unknown): SavedLayer | null {
  if (!isRecord(v)) return null;
  const choice = readChoice(v.choice);
  if (!choice) return null;
  const t = v.template;
  const template = isRecord(t) && typeof t.id === 'string' && isRecord(t.params) ? { id: t.id, params: t.params as unknown as CoverageParams } : null;
  const mask = template ? '' : str(v.mask, 4_000_000);
  if (!template && !mask) return null;
  return { choice, detail: (isRecord(v.detail) ? v.detail : {}) as unknown as LayerDetail, template, mask };
}
/** Ranges and locks as kept: any control key, finite numbers (each is clamped to its slider when used). */
function readRandom(v: unknown): RandomRules {
  const rules: Record<string, RandomRule> = {};
  if (!isRecord(v)) return { rules, groups: [] };
  if (isRecord(v.rules)) for (const [k, r] of Object.entries(v.rules).slice(0, 200)) {
    if (!isRecord(r) || typeof r.min !== 'number' || typeof r.max !== 'number' || !Number.isFinite(r.min) || !Number.isFinite(r.max)) continue;
    rules[k.slice(0, 40)] = { min: r.min, max: r.max, locked: r.locked === true };
  }
  const groups = Array.isArray(v.groups) ? v.groups.filter((g): g is string => typeof g === 'string').slice(0, 40).map((g) => g.slice(0, 40)) : [];
  return { rules, groups };
}
function readBody(v: unknown): SavedBody | null {
  if (!isRecord(v) || typeof v.model !== 'string') return null;
  return { model: str(v.model, 40), bump: num(v.bump, 0, 1000, 0), shape: str(v.shape, 20_000), refine: v.refine === true, random: readRandom(v.random), ...(isRecord(v.pregnancy) ? { pregnancy: readPregnancy(v.pregnancy) } : {}), ...(isRecord(v.head) ? savedHead(normaliseHead(v.head)) : {}), ...lungsAndHeart(v), ...navelKept(v) };
}
/** His navel as kept (the male base body's alone; an innie, or a save from before, keeps none). */
function navelKept(v: Record<string, unknown>): { maleNavel?: number } {
  const n = maleNavelOf({ model: typeof v.model === 'string' ? v.model : '', maleNavel: v.maleNavel } as SavedBody);
  return n > 0 ? { maleNavel: n } : {};
}
/** Her lungs and heart as kept (each clamped to its range; a number missing her model's own). */
function lungsAndHeart(v: Record<string, unknown>): { lungs?: Lungs; heart?: Heart } {
  const male = typeof v.model === 'string' && isMaleModel(v.model);
  return { ...(isRecord(v.lungs) ? { lungs: readLungs(v.lungs, lungsDefault(male)) } : {}), ...(isRecord(v.heart) ? { heart: readHeart(v.heart, heartDefault(male)) } : {}) };
}
function readRef(v: unknown): OutfitRef | null {
  if (!isRecord(v) || typeof v.basedOn !== 'string' || !isRecord(v.overrides)) return null;
  const o = v.overrides, garments: Record<string, FabricChoice> = {};
  if (isRecord(o.garments)) for (const [k, g] of Object.entries(o.garments)) { const c = readChoice(g); if (c) garments[k.slice(0, 60)] = c; }
  const layers = Array.isArray(o.layers) ? o.layers.slice(0, 8).map((l) => {
    if (!isRecord(l)) return null;
    const choice = readChoice(l.choice);
    return choice ? { choice, detail: (isRecord(l.detail) ? l.detail : {}) as unknown as LayerDetail } : null;
  }) : [];
  return {
    basedOn: str(v.basedOn, 80),
    overrides: { layers, garments, shirtLength: typeof o.shirtLength === 'number' ? num(o.shirtLength, 0, 1, 0) : null, ...(isRecord(o.detail) ? { detail: readDetail(o.detail) } : {}), ...readGarmentOverride(o.garment), ...readShoes(o.shoes) },
  };
}
function readClothes(v: unknown): SavedClothes | null {
  if (!isRecord(v) || typeof v.outfit !== 'string') return null;
  const garments: Record<string, FabricChoice> = {};
  if (isRecord(v.garments)) for (const [k, g] of Object.entries(v.garments)) { const c = readChoice(g); if (c) garments[k.slice(0, 60)] = c; }
  return {
    outfit: str(v.outfit, 80),
    shirtLength: num(v.shirtLength, 0, 1, 0),
    layers: Array.isArray(v.layers) ? v.layers.slice(0, 8).map(readLayer) : [],
    garments,
    ...(isRecord(v.detail) ? { detail: readDetail(v.detail) } : {}),
    ...built(v.built),
    ...readGarment(v.garment),
    ...readSkirt(v.skirt),
    ...readOff(v.off),
    ...readShoes(v.shoes),
  };
}
/** A skirt's numbers from untrusted data: only this version's record, every number clamped (`readSkirtRecord`). */
function readSkirt(v: unknown): { skirt?: SkirtRecord } {
  const r = readSkirtRecord(v);
  return r ? { skirt: r } : {};
}
/** What she has taken off, from untrusted data: short names, at most a dozen, none twice. */
function readOff(v: unknown): { off?: readonly string[] } {
  if (!Array.isArray(v)) return {};
  const names = [...new Set(v.filter((x): x is string => typeof x === 'string' && /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(x)))].slice(0, 12).sort();
  return names.length ? { off: names } : {};
}
/** Her shoes from untrusted data: one of the known, else none said. */
function readShoes(v: unknown): { shoes?: Shoes } {
  return v === 'sneakers' || v === 'none' ? { shoes: v } : {};
}
/** Built pieces from untrusted data: only a readable set with something in it. */
function built(v: unknown): { built?: BuiltPieces } {
  const b = v === undefined ? null : sanitizeBuilt(v);
  return b && b.pieces.length ? { built: b } : {};
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Every cloth dial from untrusted data: a finite number clamped to 0..100, else `base`'s; unknown keys dropped. */
function readDials(v: unknown, base: ClothTune = CLOTH_TUNE_DEFAULT): ClothTune {
  const r = isRecord(v) ? v : {};
  return Object.fromEntries(DIAL_KEYS.map((k) => [k, num(r[k], 0, 100, base[k])])) as ClothTune;
}
/**
 * The new tee's record from untrusted data: only this version (another is left out, never misread as this one), its
 * settings through `clampGarmentSettings` and its dials through `readDials`; nothing else it carries is kept.
 */
function readGarment(v: unknown): { garment?: GarmentRecord } {
  if (!isRecord(v) || v.version !== GARMENT_RECORD_VERSION) return {};
  return { garment: { version: GARMENT_RECORD_VERSION, settings: clampGarmentSettings(v.settings), dials: readDials(v.dials) } };
}
/** Whether an override's setting can be read: a known construction, a width or null (the construction's own), all three of the ease, else a finite number. */
function readableSetting(k: keyof GarmentSettings, v: unknown): boolean {
  if (k === 'construction') return v === 'raglan' || v === 'setIn';
  if (k === 'neckWidth') return v === null || finite(v);
  if (k === 'ease') return isRecord(v) && finite(v.bust) && finite(v.waist) && finite(v.hip);
  return finite(v);
}
/**
 * Her changes to an outfit's tee from untrusted data: only the settings and dials present and readable, each clamped
 * to its range (the settings as `clampGarmentSettings` clamps them); none at all is no override.
 */
function readGarmentOverride(v: unknown): { garment?: GarmentOverride } {
  if (!isRecord(v)) return {};
  const s = isRecord(v.settings) ? v.settings : {}, d = isRecord(v.dials) ? v.dials : {};
  const clamped = clampGarmentSettings(s);
  const settings = Object.fromEntries(SETTING_KEYS.filter((k) => readableSetting(k, s[k])).map((k) => [k, clamped[k]])) as Partial<GarmentSettings>;
  const dials = Object.fromEntries(DIAL_KEYS.filter((k) => finite(d[k])).map((k) => [k, num(d[k], 0, 100, 0)])) as Partial<ClothTune>;
  const garment = someOverride(settings, dials);
  return garment ? { garment } : {};
}

/** A book from untrusted parsed JSON: known fields only, numbers clamped, unreadable characters dropped. */
export function sanitizeBook(raw: unknown): CharacterBook {
  if (!isRecord(raw)) return EMPTY_BOOK;
  const characters: CharacterSave[] = [], outfits: OutfitSave[] = [];
  for (const c of Array.isArray(raw.characters) ? raw.characters.slice(0, 200) : []) {
    if (!isRecord(c) || typeof c.name !== 'string') continue;
    const body = readBody(c.body), clothes = readRef(c.clothes) ?? readClothes(c.clothes);
    if (!body && !clothes) continue;
    if (characters.some((k) => same(k.name, c.name as string))) continue;
    const thumb = readThumb(c.thumb);
    characters.push({ name: cleanName(c.name), savedAt: str(c.savedAt, 40), body, clothes, ...(thumb ? { thumb } : {}) });
  }
  for (const o of Array.isArray(raw.outfits) ? raw.outfits.slice(0, 200) : []) {
    if (!isRecord(o) || typeof o.name !== 'string') continue;
    const clothes = readClothes(o.clothes);
    if (!clothes || outfits.some((k) => same(k.name, o.name as string))) continue;
    const thumb = readThumb(o.thumb);
    outfits.push({ name: cleanName(o.name), savedAt: str(o.savedAt, 40), clothes, ...(thumb ? { thumb } : {}) });
  }
  return { version: 1, characters, outfits };
}

/** The book as a file. */
export function exportBook(book: CharacterBook): string {
  return JSON.stringify({ version: CHARACTER_BOOK_VERSION, characters: book.characters, outfits: book.outfits }, null, 1);
}
/** A file read back; null if it is not a character book. */
export function importBook(text: string): CharacterBook | null {
  try {
    let raw = JSON.parse(text) as unknown;
    // (a character written out for a game, `gameExport.ts`: the book in it, its recipe, is hers exactly)
    if (isRecord(raw) && raw.format === 'ccbs-character' && isRecord(raw.recipe)) raw = raw.recipe;
    if (!isRecord(raw) || raw.version !== CHARACTER_BOOK_VERSION) return null;
    const book = sanitizeBook(raw);
    return book.characters.length || book.outfits.length ? book : null;
  } catch {
    return null;
  }
}
