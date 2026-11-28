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
export interface Sprite {
  shape: 'rect' | 'circle' | 'image' | 'emoji';
  color: string;
  w: number;
  h: number;
  /** For shape "image": the id of an image in project.assets. */
  assetId?: string;
  /** For shape "emoji": the emoji/text to draw. */
  emoji?: string;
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

/** An imported file (image for now; sounds later). */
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
