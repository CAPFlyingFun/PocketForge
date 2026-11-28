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

export interface Sprite {
  shape: 'rect' | 'circle' | 'image' | 'emoji' | 'sheet';
  color: string;
  w: number;
  h: number;
  /** For shape "image": the id of an image in project.assets. */
  assetId?: string;
  /** For shape "emoji": the emoji/text to draw. */
  emoji?: string;
  /** For shape "sheet": the frame layout (image is assetId). */
  sheet?: SpriteSheet;
  /** Which way the artwork points, in degrees (0 = right, like GameMaker sprites; 180 = left). */
  facing?: number;
}

/** An object "type" (like a GameMaker object): Player, Bug, Wall... */
export interface ObjectDef {
  id: string;
  name: string;
  sprite: Sprite;
  events: EventDef[];
}

/** A placed copy of an object in the scene (room). */
export interface Instance {
  id: string;
  objectId: string;
  x: number;
  y: number;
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
}

/** A whole game project. */
export interface Project {
  format: 'pocketforge';
  version: 1;
  name: string;
  settings: ProjectSettings;
  objects: ObjectDef[];
  scene: Instance[];
  assets: Asset[];
}
