// types.ts
// ------------------------------------------------------------
// The shape of a PocketForge project. Everything you make is stored
// as plain data like this, which is why it can be saved as a .zip,
// sent to Claude, or pushed to GitHub.
// ------------------------------------------------------------

/** One block inside an event, e.g. "Add 1 to score". */
export interface Action {
  /** Which block this is (an id from blocks.ts, e.g. "addScore"). */
  block: string;
  /** The numbers/text you typed into the block's boxes. */
  args: Record<string, string | number | boolean>;
}

/** When an event happens — e.g. "Every frame" or "Collides with Bug". */
export interface EventDef {
  /** Event type id from blocks.ts (e.g. "step", "collision"). */
  type: string;
  /** Extra setting for the event (seconds for timers, object name for collisions). */
  param?: string;
  /** The blocks that run, top to bottom. */
  actions: Action[];
}

/** How an object looks. */
/** One animation inside a sprite sheet (e.g. "walk" with 8 frames). */
export interface SheetAnim {
  name: string;
  /** Number of frames. */
  frames: number;
  /** First row of this animation in the sheet (one row per direction). */
  row: number;
}

/**
 * A sprite sheet: a grid of frames in ONE image.
 * Rows = animation × direction, columns = frames.
 * (Made by "Import 3D model", or later by the sprite editor.)
 */
export interface SpriteSheet {
  frameW: number;
  frameH: number;
  cols: number;
  rows: number;
  /** 1, 4 or 8. With more than 1, the frame is picked from the angle instead of rotating. */
  directions: number;
  anims: SheetAnim[];
  /** Default animation speed in frames per second. */
  fps: number;
  /** If it came from a 3D model: which asset + the settings used, so it can be re-rendered. */
  source?: { modelAssetId?: string; settings: Record<string, any> };
}

/**
 * A LIVE 3D model: drawn fresh every frame, so it can face any direction
 * and play its animations smoothly (sprite sheets are pictures taken ahead).
 * Works for any .glb: Meshy models, the fire ants, the Character Builder's bodies.
 */
export interface ModelLook {
  /** The model when it's inside this project ("just this project"). */
  assetId?: string;
  /** The model when it's kept on this device ("My models", modelStore.ts). */
  keptId?: string;
  /** Where it can be downloaded again (a kept model's web address), for another device. */
  url?: string;
  /** Its name, for the lists. */
  name: string;
  /** Camera height angle: 0 = side view, 90 = straight down (like the sprite importer). */
  elevation: number;
  /** Extra turn so the model faces RIGHT at direction 0. */
  yaw: number;
  /** 1 = the model fills its box; bigger = closer. */
  zoom: number;
  /** Light strength (1 = normal). */
  light: number;
  /** % of its triangles to draw, or 'auto' (by how big it is on screen). */
  detail: 'auto' | number;
  /** Its animation names (its clips, plus walk/run/stand for human rigs), for the block menus. */
  anims: string[];
  /** It's a human skeleton: PocketForge can walk it itself (the Character Builder's walk). */
  human?: boolean;
  /**
   * Its own shape keys (glTF morph targets), by name, 0..1: baked into this object's copy of the model once (no
   * cost per frame). The Character Builder's body files have 43 of them.
   */
  shapes?: Record<string, number>;
  /** The Character Builder's body: its belly, 0-200 % (its own BELLY slider), and bust size -100..100. */
  belly?: number;
  bust?: number;
  /** Hide the parts with these material names (e.g. the builder body's bikini). */
  hide?: string[];
  /**
   * A Character Builder CHARACTER, live (no model file: the builder's own room
   * runs her, clothes and all — src/ccbsLive). The book is the builder's export
   * (this character and the outfits hers are based on).
   */
  ccbs?: {
    book: unknown; name: string; male?: boolean;
    /** Wear one of the Character Builder's built-in outfits instead of her own (its name, as in its OUTFIT list). */
    outfit?: string;
    /** Her belly, 0-200 % (the builder's BELLY slider); her bust size, -100..100; pregnant or not. Left out: as saved. */
    belly?: number;
    bust?: number;
    pregnant?: boolean;
    /** CCBS LITE: a head over her own — a hairstyle id ('none' bald), hair and eye colours ('#rrggbb'), his facial hair. */
    head?: { hair?: string; hairColour?: string; eyes?: string; beard?: string };
    /** Made in PocketForge (CCBS Lite's ＋ New), not imported from the builder. */
    fresh?: boolean;
    /** 💾 What the game changes on her (belly, outfit, hair...) is saved on this device: the next play starts her that way. */
    remember?: boolean;
  };
  /** A small still picture, for the editor and while loading (data: URL). */
  thumb?: string;
}

/**
 * COLLISION MASK (like GameMaker's): which part of the object counts as "touching".
 *   box        a rectangle (the whole sprite, or the part you set)
 *   ellipse    an oval in that rectangle
 *   precise    the art's own edges, THIS frame (follows the animation exactly)
 *   preciseAll the art's edges over ALL its frames together (one steady shape)
 * x / y / w / h: the rectangle inside the sprite's box, in pixels (left out = the whole box).
 * Turns with the angle, like GameMaker's.
 */
export interface CollisionMask {
  kind: 'box' | 'ellipse' | 'precise' | 'preciseAll';
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}

export interface Sprite {
  shape: 'rect' | 'circle' | 'image' | 'emoji' | 'sheet' | 'model';
  color: string;
  w: number;
  h: number;
  /** For shape "image": the id of an image in project.assets. */
  assetId?: string;
  /** For shape "emoji": the emoji/text to draw. */
  emoji?: string;
  /** For shape "sheet": the frame layout (image is assetId). */
  sheet?: SpriteSheet;
  /** For shape "model": a live 3D model. */
  model?: ModelLook;
  /** The collision mask (left out: the whole box, or an ellipse for a circle). */
  mask?: CollisionMask;
  /** Which way the artwork points, in degrees (0 = right, like GameMaker sprites; 180 = left). */
  facing?: number;
}

/** An object "type" (like a GameMaker object): Player, Bug, Wall... */
/**
 * A VARIABLE with its starting value (like GameMaker's Variable Definitions). An object's are given to each copy of
 * it as it's made (self.vars.hp); the game's (Game tab) are game.vars. `random`: start on a random number instead,
 * between min and max (whole numbers, or any).
 */
export interface VarDef {
  name: string;
  value: number | string | boolean;
  random?: { min: number; max: number; whole: boolean };
  /** 💾 Saved on this device: the next play starts it at the value it had (instead of its starting value). */
  saved?: boolean;
}

export interface ObjectDef {
  id: string;
  name: string;
  sprite: Sprite;
  events: EventDef[];
  /** Its own variables and their starting values. */
  vars?: VarDef[];
  /** Which layer it's drawn on: a higher number is drawn on top (default 0). */
  layer?: number;
  /**
   * 🔁 Keeps going between rooms (GameMaker's "persistent"): its copies are carried into the next room with
   * everything they have — place, variables, size, a character's belly and outfit. A copy placed in the next room
   * becomes where the carried one stands.
   */
  persistent?: boolean;
}

/** A placed copy of an object in the scene (room). */
export interface Instance {
  id: string;
  objectId: string;
  x: number;
  y: number;
  /** Its size in this scene, as a share of its object's (GameMaker's image_xscale / image_yscale in the room). 1 when left out. */
  sx?: number;
  sy?: number;
}

/** An imported file: images, sprite sheets, 3D models (.glb). */
export interface Asset {
  id: string;
  name: string;
  mime: string;
  /** data: URL so it works offline with no server. */
  dataUrl: string;
}

export interface ProjectSettings {
  width: number;
  height: number;
  background: string;
  showScore: boolean;
  /** Draw every object's collision mask while playing (for tuning). */
  showMasks?: boolean;
  /** The 3D camera live models start with: 0 side (platformer), 30 ¾, 55 high, 90 top-down. */
  view3d?: number;
  /** 💾 The score is saved on this device (it always carries from room to room). */
  saveScore?: boolean;
  /** 💾 The game starts again at the last room reached (saved on this device). */
  saveRoom?: boolean;
}

/** A room (level): its own placed objects, and its own background if it has one. */
export interface Room {
  id: string;
  name: string;
  scene: Instance[];
  /** Its background colour (the game's when left out). */
  background?: string;
}

/** A whole game project. */
export interface Project {
  format: 'pocketforge';
  version: 1;
  name: string;
  settings: ProjectSettings;
  objects: ObjectDef[];
  /** The rooms (levels), in order: the game starts in the first. */
  rooms?: Room[];
  /** (an older project's one scene: moved into its first room, rooms.ts `roomsOf`) */
  scene?: Instance[];
  assets: Asset[];
  /** The game's own variables (game.vars) and their starting values. */
  globals?: VarDef[];
}
