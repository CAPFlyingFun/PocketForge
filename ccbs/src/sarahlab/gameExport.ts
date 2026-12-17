/**
 * A CHARACTER FOR A GAME: ONE FILE THAT SAYS ALL OF HER, WITH NOTHING TO LOOK UP (Joshua, 2026-11-28: "figure out in the
 * CCBS side, how to export more for game including TRADDOMIUM, BE, GDM, and all future games the ability for easy export
 * looks and stats"; of PocketForge showing his Kimberly in the room's bikini where she was saved in her own outfit: "it's
 * like it's not reading the stats in the ZIP correctly or maybe it needs the same outfits in the Repo?").
 *
 * A save in the book (`characterSaves.ts`) is a RECIPE for this room: her clothes may be "a shared outfit of the book's
 * and her changes to it" (`OutfitRef`), her outfit is named and the room's own table says what it is, her body is a text
 * of the sliders moved. Only the room's code reads it, and where one link of it does not hold in a game's copy the room
 * dresses her in something it can show. This is the same character WRITTEN OUT (`gameCharacter`):
 *   - `body`: which body, her belly, and every body control with its value, unit, approved value and range;
 *   - `head`: her head's look whole (a colour null is the body's own);
 *   - `clothes`: what she wears RESOLVED -- no shared outfit to find: the room's outfit she starts from, what of it she
 *     has taken off, and each painted piece top first with its template, its sliders by name, its fabric (family,
 *     colour's name and hex, her own picture's file) and its edging; the modelled garments, the cloth tee's and the
 *     skirt's own numbers;
 *   - `stats`: her lungs and heart (her own numbers), what they come to at rest and at her hardest, and her pregnancy as
 *     typed and as it stands by the rule;
 *   - `recipe`: the book holding her alone and the shared outfits she needs, so a game running this builder's code (Galaxy
 *     Defender, PocketForge) loads her EXACTLY -- `importBook` takes this file as it takes a book;
 *   - `problems`: what could not be written out (a shared outfit she is based on missing from the book).
 * Pure: no DOM, no storage. The format is written up for a game's own code in `docs/GAME_EXPORT.md`.
 */
import { BODY_CONTROLS, parseShape, type BodyShape } from '../actor/bodyShape';
import { vitalsFor, type Heart, type Lungs } from '../actor/vitals';
import { herChart, herWeek } from './baby';
import {
  exportBook, headOf, heartOf, lungsOf, maleNavelOf, resolveClothes,
  type CharacterBook, type CharacterSave, type SavedClothes, type SavedLayer,
} from './characterSaves';
import { strToU8, zipSync } from 'fflate';
import { EXPORT_JSON_NAME, bookFor, type PackedPicture } from './characterExport';
import { pictureExtension } from './pictureStore';
import { FABRIC_COLOURS, FABRIC_FAMILIES, SWATCH_HEX, type FabricChoice, type FabricPick } from './fabricLibrary';
import { finishIsPlain, type Accent, type Finish } from './accents';
import { finishNumbers } from './fabricFinish';
import type { HeadLook } from './headLook';
import { COVERAGE_DIALS, COVERAGE_TEMPLATES, dialValue, dialsFor, pieceKind, type CoverageParams } from './paintTemplates';
import { bellySize, pregnancyOf, type Pregnancy } from './pregnancy';
import { OUTFITS, isMaleModel, outfitNamed } from './sarahLabTool';
import type { GarmentRecord } from './garment/settings';
import type { SkirtRecord } from './skirt/skirtDraft';

export const GAME_CHARACTER_FORMAT = 'ccbs-character';
export const GAME_CHARACTER_VERSION = 1;
/** Where a game file goes in an export's zip, and its picture beside it. */
export const GAME_FOLDER = 'game';

/** Which builder made it: its version, its commit and its site (where its bodies, fabrics and pictures are). */
export interface GameBuilder { readonly version: string; readonly commit: string; readonly site: string }

/** A body control as a game reads it: its value, and what that value is. */
export interface GameControl {
  readonly value: number; readonly unit: string; readonly approved: number; readonly min: number; readonly max: number;
  readonly group: string; readonly label: string;
}
export interface GameBody {
  /** 'female' or 'male': which base body. */
  readonly sex: 'female' | 'male';
  /** The builder's own id of it (`SARAH_LAB_MODELS`). */
  readonly model: string;
  /** Her belly slider, percent: 0 flat, 100 her body file's own bump, 200 the most (`size` adds her Depth past 200). */
  readonly belly: { readonly percent: number; readonly size: number };
  /** Her belly's refined 0% shape on (the builder's REFINE). */
  readonly refine: boolean;
  /** Every body control, moved or not. */
  readonly controls: Readonly<Record<string, GameControl>>;
  /** His navel (the male base body's NAVEL): 0 innie, 0.5 half out, 1 outie; 0 for hers. */
  readonly navelOut: number;
}
/** A fabric as a game reads it. */
export interface GameFabric {
  /** 'jersey', 'athletic', 'sweater', 'ribbed', 'pantyhose' or 'flat' (no weave). */
  readonly family: string;
  readonly familyName: string;
  /** Its colour: the swatch's name and hex, or the custom colour she picked (`custom` true). */
  readonly colour: string;
  readonly hex: string;
  readonly custom: boolean;
  /** Her own picture on it in place of the swatch: its file in the export (`pictures/<id>.<ext>`), or its id alone. */
  readonly picture: string | null;
  /** How wide one repeat of its weave is on her, cm (at stitch 1), how matte (0 glossy .. 1 flat), and see-through. */
  readonly tileCm: number; readonly roughness: number; readonly sheer: boolean;
}
export interface GamePiece {
  /** 1 is drawn over every other piece; higher numbers lie under it. */
  readonly order: number;
  /** Its paint layer in the save, 0 the bottom. */
  readonly slot: number;
  /** 'top', 'bottom', 'onePiece' or 'legwear'; null for a piece painted by hand. */
  readonly kind: string | null;
  /** The template it is cut by (null: painted by hand) and its name on screen. */
  readonly template: string | null;
  readonly name: string;
  /** Its sliders as the editor shows them: each one's value and range (shares of her trunk or leg: docs/GAME_EXPORT.md). */
  readonly sliders: Readonly<Record<string, { readonly label: string; readonly value: number; readonly min: number; readonly max: number }>>;
  /** Its fabric (null: the template's own look), its edging ('match': the fabric's own), stitch size and opacity. */
  readonly fabric: GameFabric | null;
  readonly edging: GameFabric | 'match' | null;
  readonly stitch: number;
  /** 1 opaque; less shows what is under it. Null: its family's own. */
  readonly opacity: number | null;
  /** Every number of its cut, as the builder keeps it (to rebuild it exactly with the builder's code). */
  readonly params: CoverageParams | null;
  /** Its FINISH as kept (GLOSS, METAL, SHIMMER, each 0..1; absent: the fabric's own) and the physical numbers it comes to (null: none set). */
  readonly finish: GameFinish | null;
  /** Its ACCENTS (stripes, bands, panels, body-part shapes), as the builder keeps them: accents.ts and docs/GAME_EXPORT.md say what each number is. */
  readonly accents: readonly Accent[];
}
export interface GameFinish extends Finish { readonly roughness: number; readonly metalness: number; readonly shimmer: number }
export interface GameClothes {
  /** The room's outfit she starts from (`OUTFITS`), and whether this builder has it. */
  readonly outfit: string;
  readonly outfitKnown: boolean;
  /** The shared outfit of the book her clothes were based on, resolved here (null: her own). */
  readonly basedOn: string | null;
  /** What the outfit wears that is not paint: its modelled garments, a cloth tee, a cloth skirt. */
  readonly wears: { readonly garments: readonly string[]; readonly clothTee: boolean; readonly skirt: boolean };
  /** What she has taken off of them, and her shoes ('sneakers', 'none', or null: as the outfit leaves her feet). */
  readonly takenOff: readonly string[];
  readonly shoes: string | null;
  /** The painted pieces, top first. */
  readonly pieces: readonly GamePiece[];
  /** A modelled or cloth garment's fabric, by its name. */
  readonly garmentFabrics: Readonly<Record<string, { readonly fabric: GameFabric | null; readonly edging: GameFabric | 'match' | null; readonly finish?: GameFinish | null }>>;
  /** The cloth tee's and the skirt's own numbers, where she has them (the builder's records). */
  readonly clothTee: GarmentRecord | null;
  readonly skirt: SkirtRecord | null;
  /** Breast, navel, vulva and body (the trunk's muscles: bodySmoothing.ts) detail through the clothes: null each is AUTO, else 0..1. */
  readonly detailThrough: { readonly nipple: number | null; readonly navel: number | null; readonly vulva: number | null; readonly body: number | null };
  /** Pieces made in the clothing builder (straps, cords): how many (the recipe holds them). */
  readonly builtPieces: number;
}
export interface GameVitals { readonly breathsPerMinute: number; readonly breathL: number; readonly airLPerMin: number; readonly heartPerMinute: number }
export interface GameStats {
  /** Her lungs: litres, breaths a minute; her heart: beats a minute (actor/vitals.ts `Lungs`, `Heart`). */
  readonly lungs: Lungs;
  readonly heart: Heart;
  /** What they come to at rest and at her hardest, at `age` (her pregnancy's weeks laid on). */
  readonly age: number;
  readonly atRest: GameVitals;
  readonly hardest: GameVitals;
  /** Null for the male base body. */
  readonly pregnancy: {
    /** As kept: PREGNANT, and what was typed (null each: not typed). */
    readonly asSaved: Pregnancy;
    /** As it stands for one baby (the count of babies she carries is the room's, not a save's): her START, her BIGGEST and
     * its week, her END (belly %), and her week at her belly now. */
    readonly inForce: { readonly startBelly: number; readonly biggestBelly: number; readonly deliveryWeek: number; readonly endBelly: number; readonly weekNow: number };
  } | null;
}
export interface GameCharacter {
  readonly format: typeof GAME_CHARACTER_FORMAT;
  readonly version: typeof GAME_CHARACTER_VERSION;
  readonly builder: GameBuilder;
  readonly name: string;
  readonly savedAt: string;
  /** Her card's picture in the export (`game/<file>.jpg`), or null. */
  readonly picture: string | null;
  readonly body: GameBody | null;
  readonly head: HeadLook | null;
  readonly clothes: GameClothes | null;
  readonly stats: GameStats | null;
  readonly problems: readonly string[];
  /** The builder's own save of her and the shared outfits she needs: `importBook` loads it exactly. */
  readonly recipe: CharacterBook;
}

/** A name as a file's: lower case, letters and digits, dashes between. */
export function fileStem(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'character';
}

const round = (v: number, places = 3): number => { const k = 10 ** places; return Math.round(v * k) / k; };

/** A fabric pick as a game reads it; `pictureFile` names her own picture's file in the export. */
export function gameFabric(pick: FabricPick | null | undefined, pictureFile: (id: string) => string | null = () => null): GameFabric | null {
  if (!pick) return null;
  const family = FABRIC_FAMILIES.find((f) => f.id === pick.family);
  if (!family) return null;
  const hexes = SWATCH_HEX[family.id], index = Math.min(hexes.length - 1, Math.max(0, Math.round(pick.colour)));
  const custom = typeof pick.tint === 'string' && /^#[0-9a-f]{6}$/i.test(pick.tint);
  return {
    family: family.id, familyName: family.name,
    colour: custom ? 'custom' : FABRIC_COLOURS[index] ?? 'custom', hex: (custom ? pick.tint! : hexes[index]).toLowerCase(), custom,
    picture: pick.image ? pictureFile(pick.image) ?? pick.image : null,
    tileCm: family.tileCm, roughness: family.roughness, sheer: family.sheer,
  };
}
function gameChoice(choice: FabricChoice, pictureFile: (id: string) => string | null): { fabric: GameFabric | null; edging: GameFabric | 'match' | null; finish: GameFinish | null } {
  return { fabric: gameFabric(choice.fabric, pictureFile), edging: choice.match ? 'match' : gameFabric(choice.trim, pictureFile), finish: gameFinish(choice) };
}
/** A choice's finish as a game reads it: as kept, and the roughness, metalness and shimmer it comes to over its fabric. */
function gameFinish(choice: FabricChoice): GameFinish | null {
  if (finishIsPlain(choice.finish) || !choice.fabric) return null;
  const family = FABRIC_FAMILIES.find((f) => f.id === choice.fabric!.family), n = finishNumbers(choice.finish, family?.roughness ?? 0.9);
  return { ...choice.finish, roughness: round(n.roughness), metalness: round(n.metalness), shimmer: round(n.shimmer) };
}

function gamePiece(layer: SavedLayer, slot: number, order: number, pictureFile: (id: string) => string | null): GamePiece {
  const t = layer.template, spec = t ? COVERAGE_TEMPLATES.find((c) => c.id === t.id) : undefined;
  const sliders: Record<string, { label: string; value: number; min: number; max: number }> = {};
  if (t) for (const id of dialsFor(t.params)) {
    const d = COVERAGE_DIALS.find((x) => x.id === id);
    if (d) sliders[id] = { label: d.name, value: round(dialValue(t.params, id)), min: d.min, max: d.max };
  }
  const { fabric, edging, finish } = gameChoice(layer.choice, pictureFile);
  return {
    order, slot, kind: t ? pieceKind(t.id) : null, template: t?.id ?? null, name: spec?.name ?? (t ? t.id : 'painted by hand'),
    sliders, fabric, edging, stitch: layer.choice.stitch, opacity: layer.choice.opacity, params: t?.params ?? null,
    finish, accents: [...(layer.choice.accents ?? [])],
  };
}

function gameClothes(worn: SavedClothes, basedOn: string | null, pictureFile: (id: string) => string | null): GameClothes {
  const index = outfitNamed(worn.outfit), own = index >= 0 ? OUTFITS[index] : undefined;
  const filled = worn.layers.map((l, slot) => ({ l, slot })).filter((x): x is { l: SavedLayer; slot: number } => !!x.l);
  // (top first: the save keeps them bottom first, and the last is drawn over the rest)
  const pieces = filled.reverse().map(({ l, slot }, k) => gamePiece(l, slot, k + 1, pictureFile));
  const garmentFabrics: Record<string, { fabric: GameFabric | null; edging: GameFabric | 'match' | null; finish?: GameFinish | null }> = {};
  for (const [name, choice] of Object.entries(worn.garments)) garmentFabrics[name] = gameChoice(choice, pictureFile);
  return {
    outfit: own?.name ?? worn.outfit, outfitKnown: !!own, basedOn,
    wears: { garments: [...(own?.garments ?? [])], clothTee: !!own?.procedural, skirt: !!own?.skirt },
    takenOff: [...(worn.off ?? [])], shoes: worn.shoes ?? null,
    pieces, garmentFabrics,
    clothTee: worn.garment ?? null, skirt: worn.skirt ?? null,
    detailThrough: { nipple: worn.detail?.nipple ?? null, navel: worn.detail?.navel ?? null, vulva: worn.detail?.vulva ?? null, body: worn.detail?.body ?? null },
    builtPieces: worn.built?.pieces.length ?? 0,
  };
}

function gameVitals(v: ReturnType<typeof vitalsFor>): GameVitals {
  return { breathsPerMinute: round(v.breathsPerMinute, 1), breathL: round(v.tidalL, 3), airLPerMin: round(v.airLPerMin, 1), heartPerMinute: round(v.beatsPerMinute, 1) };
}

/** The age her vitals' numbers are told at (`vitalsFor`'s own: her heart's peak falls with age). */
export const GAME_VITALS_AGE = 28;

/**
 * One character of a book, written out for a game. `pictureFile` names a picture of hers in the export (`pictures/<id>.<ext>`);
 * `picture` her card's file; `builder` this build.
 */
export function gameCharacter(book: CharacterBook, save: CharacterSave, builder: GameBuilder, files: { readonly pictureFile?: (id: string) => string | null; readonly picture?: string | null } = {}): GameCharacter {
  const problems: string[] = [];
  const pictureFile = files.pictureFile ?? (() => null);
  const male = !!save.body && isMaleModel(save.body.model);
  let body: GameBody | null = null, stats: GameStats | null = null;
  if (save.body) {
    const shape: BodyShape = parseShape(save.body.shape);
    const controls: Record<string, GameControl> = {};
    for (const c of BODY_CONTROLS) controls[c.key] = { value: shape[c.key], unit: c.unit, approved: c.fallback, min: c.min, max: c.max, group: c.group, label: c.label };
    body = { sex: male ? 'male' : 'female', model: save.body.model, belly: { percent: save.body.bump, size: round(bellySize(save.body.bump, shape.bellyDepth), 2) }, refine: save.body.refine, controls, navelOut: maleNavelOf(save.body) };
    const lungs = lungsOf(save.body), heart = heartOf(save.body), pregnancy = pregnancyOf(save.body);
    const chart = herChart(1, pregnancy), size = bellySize(save.body.bump, shape.bellyDepth);
    const weeks = !male && pregnancy.pregnant ? herWeek(size, 1, pregnancy) : undefined;
    stats = {
      lungs, heart, age: GAME_VITALS_AGE,
      atRest: gameVitals(vitalsFor(0, 1, { lungs, heart, age: GAME_VITALS_AGE, ...(weeks !== undefined ? { weeks } : {}) })),
      hardest: gameVitals(vitalsFor(1, 1, { lungs, heart, age: GAME_VITALS_AGE, ...(weeks !== undefined ? { weeks } : {}) })),
      pregnancy: male ? null : {
        asSaved: pregnancy,
        inForce: { startBelly: round(chart.firstWeekBump, 1), biggestBelly: round(chart.deliveryBump, 1), deliveryWeek: round(chart.deliveryWeek, 1), endBelly: round(chart.afterBump, 1), weekNow: round(herWeek(size, 1, pregnancy), 1) },
      },
    };
  }
  let clothes: GameClothes | null = null;
  if (save.clothes) {
    const basedOn = 'basedOn' in save.clothes ? save.clothes.basedOn : null;
    const worn = resolveClothes(book, save.clothes);
    if (!worn) problems.push(`her clothes are based on the shared outfit "${basedOn}", which is not in the file`);
    else {
      clothes = gameClothes(worn, basedOn, pictureFile);
      if (!clothes.outfitKnown) problems.push(`her outfit "${worn.outfit}" is not one of this builder's`);
      for (const p of clothes.pieces) if (p.template && !COVERAGE_TEMPLATES.some((c) => c.id === p.template)) problems.push(`the piece "${p.template}" is not one of this builder's templates`);
    }
  }
  return {
    format: GAME_CHARACTER_FORMAT, version: GAME_CHARACTER_VERSION, builder,
    name: save.name, savedAt: save.savedAt, picture: files.picture ?? null,
    body, head: save.body ? headOf(save.body, male) : null, clothes, stats, problems,
    recipe: bookFor(book, [save.name], false),
  };
}

/** A game file's text (two-space indents: a person reads it too). */
export function gameCharacterText(c: GameCharacter): string {
  return JSON.stringify(c, null, 2);
}

/** Read back what a game file holds for this builder: its recipe, as a book (null when it is not a game file). */
export function recipeOf(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  return r.format === GAME_CHARACTER_FORMAT && r.recipe && typeof r.recipe === 'object' ? r.recipe : null;
}

/** The README that goes in an export's zip: what each file is. */
export const GAME_README = `Character Builder export
========================

characters.json        The Character Builder's own book: load it in the builder (Library > IMPORT), in Galaxy
                       Defender or PocketForge (their copy of the builder's code) -- exact.
game/<name>.json       Each character written out for any game: body, every body control with its unit, head,
                       clothes resolved piece by piece (fabric, colour hex, sliders), lungs, heart, pregnancy.
                       Its "recipe" is the builder's book for that one character: the builder's IMPORT takes
                       this file too. The format: docs/GAME_EXPORT.md in the Custom-Character-Builder-System repo.
game/<name>.jpg        Her card's picture.
pictures/<id>.<ext>    Pictures of your own that her fabrics or skin wear.
`;

/** Where the builder lives: its bodies, fabrics and pictures, and this format's guide beside its code. */
export const BUILDER_SITE = 'https://capflyingfun.github.io/Custom-Character-Builder-System/';

/** A card's picture (a data URL) as bytes, and its file's extension (null: none, or not a picture). */
function thumbBytes(thumb: string | undefined): { ext: string; bytes: Uint8Array } | null {
  const m = thumb ? /^data:image\/(jpeg|webp|png);base64,(.+)$/.exec(thumb) : null;
  if (!m) return null;
  try {
    const bin = atob(m[2]), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { ext: m[1] === 'jpeg' ? 'jpg' : m[1], bytes };
  } catch { return null; }
}

/**
 * AN EXPORT FOR GAMES: always a .zip -- the book as `characters.json` (what the builder's IMPORT, Galaxy Defender and
 * PocketForge read, exactly as before), each character written out as `game/<name>.json` with her card as
 * `game/<name>.<ext>`, a README, and `pictures/` of his own.
 */
export function packGameExport(book: CharacterBook, pictures: readonly PackedPicture[], stem: string, builder: GameBuilder): { name: string; type: string; data: Uint8Array; games: readonly GameCharacter[] } {
  const files: Record<string, Uint8Array> = { [EXPORT_JSON_NAME]: strToU8(exportBook(book)), 'README.txt': strToU8(GAME_README) };
  const fileOf = new Map(pictures.map((p) => [p.id, `pictures/${p.id}.${pictureExtension(p.type)}`]));
  for (const p of pictures) files[fileOf.get(p.id)!] = p.bytes;
  const taken = new Set<string>(), games: GameCharacter[] = [];
  for (const save of book.characters) {
    // (two names alike as files: the second gets a number)
    let base = fileStem(save.name), k = 2;
    while (taken.has(base)) base = `${fileStem(save.name)}-${k++}`;
    taken.add(base);
    const thumb = thumbBytes(save.thumb), picture = thumb ? `${GAME_FOLDER}/${base}.${thumb.ext}` : null;
    if (thumb && picture) files[picture] = thumb.bytes;
    const game = gameCharacter(book, save, builder, { pictureFile: (id) => fileOf.get(id) ?? null, picture });
    games.push(game);
    files[`${GAME_FOLDER}/${base}.json`] = strToU8(gameCharacterText(game));
  }
  // (pictures and her cards are already packed: stored, not squeezed again)
  const data = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, [v, { level: /\.(json|txt)$/.test(k) ? 6 : 0 }]])) as Parameters<typeof zipSync>[0]);
  return { name: `${stem}.zip`, type: 'application/zip', data, games };
}
