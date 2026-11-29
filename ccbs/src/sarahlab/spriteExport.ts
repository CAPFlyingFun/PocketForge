/**
 * SPRITES FOR POCKETFORGE (Joshua, 2026-11-28: his phone game maker, PocketForge, turns 3D models into 2D sprites; of
 * a plain GLB export losing what the room draws -- her painted clothes, her skin's colour, her face -- "do option 1":
 * the room photographs the character itself and hands PocketForge the pictures). The character as the room draws her,
 * from 1, 4 or 8 directions, in the pose she is in, walking, in poses of the library and in his own clips, packed as
 * ONE sprite sheet and a few numbers, in a .zip PocketForge opens with File › Import sprite sheet.
 *
 * This file is the pure part: where the camera stands for a direction, how the sheet is laid out, how a picture's
 * see-through edge is worked out from two shots, and the file itself. What photographs her is the room's
 * (`SarahLabScene.ts` `exportSprites`); its controls are `spriteExportPanel.ts`.
 *
 * Kept as numbers PocketForge reads (its `SpriteSheet`): rows are animation x direction, columns are frames, direction 0
 * faces RIGHT on the screen and the directions go round counter-clockwise (90 faces up the screen, away from the
 * camera), as PocketForge's angles do (GameMaker's).
 */
import { strToU8, zipSync } from 'fflate';

export const SPRITE_FORMAT = 'pocketforge-sprite';
export const SPRITE_VERSION = 1;
export const SPRITE_JSON_NAME = 'sprite.json';
export const SPRITE_PNG_NAME = 'sheet.png';

/** Where the camera looks from: its height angle over the floor (degrees). GAME TUNING, PocketForge's own four. */
export const SPRITE_VIEWS = Object.freeze([
  { id: 'side', label: 'SIDE', elevation: 0 },
  { id: 'three', label: '¾', elevation: 30 },
  { id: 'high', label: 'HIGH', elevation: 55 },
  { id: 'top', label: 'TOP', elevation: 90 },
] as const);
export const SPRITE_DIRECTIONS = Object.freeze([1, 4, 8] as const);
export const SPRITE_SIZES = Object.freeze([64, 96, 128, 192, 256] as const);

/**
 * The biggest sheet made: a phone's canvas is refused past about 16.7 million pixels (iOS), and some will not go past
 * 4096 a side. A sheet over either is refused with words that say what to lower.
 */
export const SPRITE_SHEET_MOST = Object.freeze({ side: 4096, area: 16_000_000 });

/** One animation to photograph. */
export interface SpriteTake {
  /** Its name in PocketForge (`self.playAnim("walk")`). */
  readonly name: string;
  /** 'still': as she is now; 'walk': her walk's own cycle; 'pose': a library pose; 'clip': one of his clips. */
  readonly kind: 'still' | 'walk' | 'pose' | 'clip';
  /** A library pose's or a clip's id. */
  readonly id?: string;
  /** Frames (a still or a pose: 1). */
  readonly frames: number;
}

export interface SpriteOptions {
  readonly name: string;
  readonly directions: 1 | 4 | 8;
  /** Camera height angle, degrees (0 side .. 90 top). */
  readonly elevation: number;
  /** Pixels a frame (square). */
  readonly frameSize: number;
  /** Frames a second PocketForge plays them at. */
  readonly fps: number;
  readonly takes: readonly SpriteTake[];
}

/** PocketForge's `SpriteSheet`, and what made it. */
export interface SpriteSheetFile {
  readonly format: typeof SPRITE_FORMAT;
  readonly version: typeof SPRITE_VERSION;
  readonly name: string;
  readonly frameW: number;
  readonly frameH: number;
  readonly cols: number;
  readonly rows: number;
  readonly directions: number;
  readonly fps: number;
  readonly anims: readonly { readonly name: string; readonly frames: number; readonly row: number }[];
  readonly source: { readonly app: 'CCBS'; readonly model: string; readonly elevation: number; readonly made: string };
}

/**
 * The camera's turn round her for a direction (radians, as `frameBox` and the room's orbit read it: 0 in front of her,
 * on +z, where she faces). Direction 0 is her facing screen-right: the camera on her right side (-x, yaw -90°); 90 is
 * her facing away up the screen: the camera behind her (180°); 270 her facing the camera.
 */
export function cameraYaw(directionDeg: number): number {
  const deg = -90 - directionDeg;
  return (((deg % 360) + 540) % 360 - 180) * Math.PI / 180;
}

/** The directions photographed, degrees (0 right, counter-clockwise). */
export function directionsOf(count: number): number[] {
  const n = Math.max(1, Math.round(count));
  return Array.from({ length: n }, (_, k) => (360 / n) * k);
}

/** Names unique and fit for code ("Walk", "walk2"…): spaces to _, nothing but letters, digits, _ and -. */
export function cleanTakes(takes: readonly SpriteTake[]): SpriteTake[] {
  const used = new Set<string>();
  return takes.map((t, i) => {
    const base = (t.name || `anim${i + 1}`).trim().replace(/\s+/g, '_').replace(/[^\w-]/g, '') || `anim${i + 1}`;
    let name = base, n = 2;
    while (used.has(name)) name = `${base}${n++}`;
    used.add(name);
    return { ...t, name, frames: t.kind === 'still' || t.kind === 'pose' ? 1 : Math.max(1, Math.min(32, Math.round(t.frames))) };
  });
}

/** The sheet's layout: one row per animation and direction, a column per frame. */
export function planSheet(opts: SpriteOptions): { cols: number; rows: number; width: number; height: number; anims: { name: string; frames: number; row: number }[]; takes: SpriteTake[]; tooBig: string | null } {
  const takes = cleanTakes(opts.takes);
  const dirs = opts.directions;
  const anims = takes.map((t, i) => ({ name: t.name, frames: t.frames, row: i * dirs }));
  const cols = Math.max(1, ...takes.map((t) => t.frames));
  const rows = Math.max(1, takes.length * dirs);
  const width = cols * opts.frameSize, height = rows * opts.frameSize;
  let tooBig: string | null = null;
  if (!takes.length) tooBig = 'Pick at least one thing to photograph.';
  else if (width > SPRITE_SHEET_MOST.side || height > SPRITE_SHEET_MOST.side || width * height > SPRITE_SHEET_MOST.area) {
    tooBig = `That sheet would be ${width} x ${height} px: too big for a phone. Lower the size, the frames, the directions or what is in it.`;
  }
  return { cols, rows, width, height, anims, takes, tooBig };
}

/**
 * Her picture with a see-through background, from two shots of the same frame: one over black, one over white. Where
 * she covers a pixel the two agree; where she does not, they are the backgrounds; at her edge a pixel is part her and
 * part background, and how far the two shots differ there is how much of it is background (alpha = 1 - (white - black)).
 * Her colour there is the black shot's over that alpha. Exact for any blend of her over the background, so her outline
 * is as smooth as the room draws it, with no fringe of a key colour.
 */
export function matte(black: Uint8ClampedArray, white: Uint8ClampedArray, out: Uint8ClampedArray = new Uint8ClampedArray(black.length)): Uint8ClampedArray {
  for (let i = 0; i < black.length; i += 4) {
    const dr = white[i] - black[i], dg = white[i + 1] - black[i + 1], db = white[i + 2] - black[i + 2];
    const a = Math.max(0, Math.min(255, 255 - (dr + dg + db) / 3));
    out[i + 3] = a;
    if (a < 1) { out[i] = 0; out[i + 1] = 0; out[i + 2] = 0; continue; }
    const k = 255 / a;
    out[i] = Math.min(255, black[i] * k);
    out[i + 1] = Math.min(255, black[i + 1] * k);
    out[i + 2] = Math.min(255, black[i + 2] * k);
  }
  return out;
}

/** The numbers PocketForge reads, with what made them. */
export function sheetFile(opts: SpriteOptions, plan: ReturnType<typeof planSheet>, model: string, made = new Date().toISOString()): SpriteSheetFile {
  return {
    format: SPRITE_FORMAT, version: SPRITE_VERSION,
    name: opts.name.trim() || 'Character',
    frameW: opts.frameSize, frameH: opts.frameSize, cols: plan.cols, rows: plan.rows,
    directions: opts.directions, fps: opts.fps, anims: plan.anims,
    source: { app: 'CCBS', model, elevation: opts.elevation, made },
  };
}

/** The file: `sprite.json` and `sheet.png` in a zip, as PocketForge's Import sprite sheet reads it. */
export function packSprite(file: SpriteSheetFile, png: Uint8Array): Uint8Array {
  return zipSync({ [SPRITE_JSON_NAME]: strToU8(JSON.stringify(file, null, 2)), [SPRITE_PNG_NAME]: png }, { level: 0 });
}

/** A file name for it: "Mary-sprites.pfsprite.zip". */
export function spriteFileName(name: string): string {
  return `${(name.trim() || 'character').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'character'}-sprites.pfsprite.zip`;
}
