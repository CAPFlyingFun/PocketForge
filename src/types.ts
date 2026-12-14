// types.ts
// ------------------------------------------------------------
// The shape of a PocketForge project. Everything you make is stored
// as plain data like this, which is why it can be saved as a .zip,
// sent to Claude, or pushed to GitHub.
// ------------------------------------------------------------

import type { BehaviourUse } from './behaviours/types';
import type { MechanicDef, MechanicUse } from './mechanics/types';
/** One block inside an event, e.g. "Add 1 to score". */
export interface Action {
  /** Which block this is (an id from blocks.ts, e.g. "addScore"). */
  block: string;
  /** The numbers/text you typed into the block's boxes. */
  args: Record<string, string | number | boolean>;
  /** ⏸ Switched off: kept, but it doesn't run. An If or a For each that's off leaves out everything inside it,
   *  up to its own End. (Else / End if / End for each can't be off by themselves.) blocks.ts offMask */
  off?: boolean;
}

/** When an event happens — e.g. "Every frame" or "Collides with Bug". */
export interface EventDef {
  /** Event type id from blocks.ts (e.g. "step", "collision"). */
  type: string;
  /** Extra setting for the event (seconds for timers, object name for collisions). */
  param?: string;
  /** The blocks that run, top to bottom. */
  actions: Action[];
  /** 🗂 The group it's shown in: events next to each other with the same group fold together under one header.
   *  (Only the editor uses it: a group changes nothing about when events run.) */
  group?: string;
  /** ⏸ Switched off: kept, but it never runs (nothing of it is in the game, its touches included). */
  off?: boolean;
  /** 🧩 Made by a mechanic copied onto the node (mechanics/): its use's id and the mechanic's -- so the mechanic is
   *  never put on twice, and what it made can be found and changed. Only the editor reads it. */
  from?: { use: string; mechanic: string };
  /** ↔ The blocks this event had before it was turned into code, and the code they made (editor only; never runs). */
  blocksBackup?: { actions: Action[]; code: string };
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
/** 🧊 A Character Builder character baked onto the builder's full body (ModelLook.baked). */
export interface BakedLook {
  /** Who she is (her save, as the builder exports it, and her name in it; the built-in outfit she wore, if any). */
  book: unknown;
  name: string;
  outfit?: string;
  /** Her pictures: project asset ids (WebP) -- her skin's colour, and her shine (G roughness, B metalness). */
  albedo: string;
  surface?: string;
  /**
   * Her shape as the builder's room had it over the body file's own (ccbsLive/bakedShape.ts: her smoothings, her face's
   * sliders, her body's fields, written into her points), a project asset; laid under the body's own shape keys.
   */
  shape?: string;
  /** Her hair: the builder's style, its file under the builder's site, colour ('#rrggbb', null: its own copper), length 0-1. */
  hair?: { style: string; file: string; colour: string | null; length: number; male?: boolean; asset?: string } | null;
  /** The body file's own modelled pieces she wears (their materials' names: the bikini's...) and those she doesn't. */
  pieces: string[];
  notPieces: string[];
  /** The belly she was baked at (her painted edges are drawn for it). */
  belly: number;
  /** When, and what a bake can't carry (her cloth tee or skirt), in words. */
  bakedAt: string;
  left?: string;
  /** Layers shown (each on unless false): her baked skin (clothes and face), her hair, the body file's pieces. */
  layers?: { skin?: boolean; hair?: boolean; pieces?: boolean; cloth?: boolean };
  /**
   * Her cloth tee and skirt, settled in the builder's room for `settle` seconds and frozen on her bones
   * (ccbsLive/frozenCloth.ts): each its mesh (PFC1, gzipped), its colour, and its shine with where it is in red -- project
   * assets.
   */
  cloth?: { name: string; mesh: string; albedo: string; surface: string }[];
  settle?: number;
  /**
   * 👙 The body file's pieces she wears (her bikini) AS THE BUILDER DRESSES HER: their points where the room has them (her
   * shapes followed, lifted off her smoothed skin) frozen on her bones, and their own fabric (the room's athletic knit,
   * red and black) baked -- each piece as a frozen cloth is. Worn in place of the file's own pieces (Joshua, 2026-12-03:
   * "remove the green one… CCBS was right, the bikini does disappear some into the skin at some settings… Keep the new
   * one"). A bake from before has none: the file's pieces are shown until she is baked again.
   */
  dressed?: { name: string; mesh: string; albedo: string; surface: string }[];
}

export interface ModelLook {
  /** The model when it's inside this project ("just this project"). */
  assetId?: string;
  /** The model when it's kept on this device ("My models", modelStore.ts). */
  keptId?: string;
  /** Where it can be downloaded again (a kept model's web address), for another device. */
  url?: string;
  /** Its name, for the lists. */
  name: string;
  /** Camera height angle: 0 = side view, 90 = straight down (like the sprite importer). With `inheritView`, the angle
   *  its box was fitted at (views.ts: what it's seen from is then its room's or the game's). */
  elevation: number;
  /** 🎥 Its camera angle FOLLOWS its room's (Room.viewAngle) or the game's (ProjectSettings.view3d): one setting, game →
   *  room → node → copy, each over the one before, ↺ back to it. Left out: its own `elevation` (as every model was). */
  inheritView?: boolean;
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
  /**
   * The Character Builder body's own controls (its Body tab: bellyWidth, breastDroop…), each in the builder's unit
   * (src/ccbsBody.ts). Left out: the builder's default. Its bust SIZE is `bust`.
   */
  body?: Record<string, number>;
  /**
   * 🫀 LIVE BODY (the builder's body as a plain model): her insides run hidden -- the builder's own room, bare, never
   * drawn -- so her baby's kicks show on her belly (src/ccbsLive/liveBody.ts). Pregnant unless `pregnant` is false.
   * ONLY WHILE A GAME PLAYS (an editor's preview stays still): this is where each copy starts; `self.liveBody` and the
   * 🫀 live body block turn it on and off.
   */
  liveBody?: boolean;
  pregnant?: boolean;
  /**
   * ✋ With a live body: her hand goes to a kick, and sometimes she looks down at it (src/ccbsLive/kickTouch.ts). On
   * unless false. `kickMood` says how often ('auto', left out: by what she is doing -- relaxed standing, balanced
   * walking, busy running).
   */
  kickTouch?: boolean;
  kickMood?: 'auto' | 'relaxed' | 'balanced' | 'busy';
  /**
   * 🧊 BAKED from a Character Builder character (src/ccbsLive/bakeLook.ts): the builder's full body wearing a picture
   * of her finished skin (colour, face, painted clothes) and her shine, with her hair on her bones. The pictures are
   * project assets; her save is kept to bake her again or make her live again.
   */
  baked?: BakedLook;
  /** Hide the parts with these material names (e.g. the builder body's bikini). */
  hide?: string[];
  /**
   * A Character Builder CHARACTER, live (no model file: the builder's own room
   * runs her, clothes and all — src/ccbsLive). The book is the builder's export
   * (this character and the outfits hers are based on).
   */
  /** 🧍 Its idle motion while it stands still (sway, bob, breathe, lean, look around). */
  idle?: IdleMotion;
  /** 👣 Animation speed ×: how quick its steps are (left out: its own natural pace). Its walking speed follows -- the
   *  "Walk…" blocks move it at its stride × its steps a second, so its feet never slide. */
  stepSpeed?: number;
  /** 👣 Stride ×: how long its steps are, on top of what its legs and its size give (left out: ×1). */
  strideScale?: number;
  /** 🐜 Bug motion: an insect's or spider's legs, antennae, jaws, head, gaster and wings moved by its own skeleton (bugMotion.ts). */
  bug?: BugMotion;
  /**
   * 🦖 Built-in moves: animations made in code for a rigged model with none of its own (madeMoves.ts), played as if
   * the file had them -- 'dilo' (the Dilophosaurus's Idle, Walk, Run, Menace, Lunge: Beyond Extinction's), 'swim' (a
   * wave down its spine and tail: Idle, Swim, SwimFast -- Beyond Extinction's sea creatures) or 'wriggle' (the same
   * wave up and down: a worm).
   */
  moves?: MadeMoves;
  /**
   * Turned toward the camera by this many degrees (0 straight side-on; 45 a three-quarter view), whichever way it faces.
   */
  toCamera?: number;
  /** Where its camera looks, as a share of its height (0.5 its middle; a close-up's is near its head). */
  focus?: number;
  ccbs?: {
    book: unknown; name: string; male?: boolean;
    /** Wear one of the Character Builder's built-in outfits instead of her own (its name, as in its OUTFIT list). */
    outfit?: string;
    /** Her belly, 0-200 % (the builder's BELLY slider); her bust size, -100..100; pregnant or not. Left out: as saved. */
    belly?: number;
    bust?: number;
    pregnant?: boolean;
    /** Her body controls over her saved ones (the builder's keys and units: src/ccbsBody.ts). Left out: as saved. */
    body?: Record<string, number>;
    /** CCBS LITE: a head over her own — a hairstyle id ('none' bald), hair and eye colours ('#rrggbb'), his facial hair. */
    head?: { hair?: string; hairColour?: string; eyes?: string; beard?: string };
    /** Made in PocketForge (CCBS Lite's ＋ New), not imported from the builder. */
    fresh?: boolean;
    /** 💾 What the game changes on her (belly, outfit, hair...) is saved on this device: the next play starts her that way. */
    remember?: boolean;
    /** 🎨 CCBS Lite's own painted outfit: a piece of each kind (any of the builder's painted styles) in a colour. In place of `outfit`. */
    paint?: LitePaint;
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

/** 📍 A named point on a node's picture -- a Muzzle, a Hand, the Turret's ring (points.ts). */
export interface SpritePoint {
  name: string;
  /** Where it is, as shares of the box: 0 its left / top edge, 1 its right / bottom edge (past them is fine). */
  x: number;
  y: number;
  /** A place of its own on some sprite-sheet frames, by "anim:frame" from 0 ("walk:0"; a sheet of directions' "walk:3:2"). */
  frames?: Record<string, { x: number; y: number }>;
}

export interface Sprite {
  /** 'none': nothing drawn (a controller: a spawner, a game manager); the room editor shows it as a dashed box. */
  shape: 'rect' | 'circle' | 'image' | 'emoji' | 'sheet' | 'model' | 'none';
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
  /**
   * 📍 Its pivot (GameMaker's origin): where it turns round and mirrors round, and where things riding on it sit --
   * shares of its box (left out: the middle, 0.5, 0.5). Its x / y in a room stay its box's top left. points.ts
   */
  pivot?: { x: number; y: number };
  /** 📍 Its named points (a Muzzle, a Hand): one place for every frame, or a frame's own. points.ts */
  points?: SpritePoint[];
}

/** An object "type" (like a GameMaker object): Player, Bug, Wall... */
/**
 * A VARIABLE with its starting value (like GameMaker's Variable Definitions). An object's are given to each copy of
 * it as it's made (self.vars.hp); the game's (Game tab) are game.vars. `random`: start on a random number instead,
 * between min and max (whole numbers, or any).
 */
/** 🔲 A board's grid (grids.ts). Its size is cols × cell by rows × cell. */
export interface GridDef {
  cols: number;
  rows: number;
  /** A cell's size in pixels, and the gap between pieces. */
  cell: number;
  gap?: number;
  /** Which cells: rows split by "/", X open, L locked, . not there (left out: all open). */
  cells?: string;
  /** Colours: an open cell, a locked one. */
  open?: string;
  locked?: string;
  /** Pieces can be dragged (left out: yes); dropped on one piece they swap places (left out: yes); a tap turns one. */
  drag?: boolean;
  swap?: boolean;
  tapTurn?: boolean;
}

/** 🎲 A random table: "Pick from Summon" picks one of its entries, a weight-3 entry three times as often as a weight-1. */
export interface RandomTable {
  id: string;
  name: string;
  rows: { value: string; weight: number }[];
}

export interface VarDef {
  name: string;
  /** A number, text, true/false -- or 📋 a LIST of them (its items, in order). */
  value: number | string | boolean | (number | string | boolean)[];
  random?: { min: number; max: number; whole: boolean };
  /**
   * 📈 Starts as a random PERCENT CHANGE of another node's variable, rolled again for every copy as it is made:
   * from min% to max% of [of].[name] -- 0% is the same, +5% is x1.05, -50% is half, +100% is double. (An enemy that
   * is -50%..+100% of the Player's hp is always about as strong as the Player is NOW.)
   */
  pct?: { of: string; name: string; min: number; max: number; whole: boolean; atLeast1?: boolean };
  /**
   * ƒ A formula (JavaScript, the same as a block's boxes: HP + Attack * 3, Player.HP / 2 ...). `always` false: worked
   * out once when the copy is made; true: again every frame (a Power that follows HP and Attack).
   */
  formula?: { text: string; always: boolean };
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
  /** 🖼 Its own UI (made in the UI tool): on each copy of it -- a health bar over every enemy. */
  ui?: UiNode[];
  /** Which layer it's drawn on: a higher number is drawn on top (default 0). */
  layer?: number;
  /**
   * 🔁 Keeps going between rooms (GameMaker's "persistent"): its copies are carried into the next room with
   * everything they have — place, variables, size, a character's belly and outfit. A copy placed in the next room
   * becomes where the carried one stands.
   */
  persistent?: boolean;
  /**
   * 🧭 Faces where it goes, every frame, from how it really moved (read with its look's Art faces): 'mirror' flips it
   * left / right and keeps it upright (side views, lanes); 'turn' points it where it goes (top-down, paths);
   * 'upright' points it there but mirrors it rather than go upside down. Left out: nothing turns it by itself
   * (a car the player steers keeps its own angle).
   */
  faceMove?: 'mirror' | 'turn' | 'upright';
  /** 🎮 Playable: the player can control a copy of it (one at a time: game.controlled; switch with Take control). */
  playable?: boolean;
  /** 🎮 A playable copy the player isn't controlling: 'events' (the default) runs its events with no player input
   *  -- AI, or nothing -- and 'idle' stands still (its every-frame, timed and input events don't run). */
  uncontrolled?: 'events' | 'idle';
  /** 🏷️ Its copies' IDs start with Player_ (Player_Ship1): a name only, nothing to do with control. */
  playerPrefix?: boolean;
  /** 🗺 How it shows on the minimap: its own picture (the default), a dot in its colour, or not at all. */
  minimap?: 'icon' | 'dot' | 'hide';
  /** 📌 It stays on the screen, over the room (GameMaker's Draw GUI): its x, y are on the screen, the camera doesn't move it -- buttons, a score panel. */
  gui?: boolean;
  /** 🔲 A board: a grid of cells that pieces (any objects) sit on (grids.ts). */
  grid?: GridDef;
  /** 🧩 Its shape when it's put on a grid without one named (left out: 1x1). */
  pieceShape?: string;
  /** 🧱 It can't go into solid tiles: it stops at walls, and lands on floors (self.onGround). */
  solidTiles?: boolean;
  /** 🧩 Its parent object's id: it does all its parent's events too (before its own), and counts as one (touching, game.all). */
  parent?: string;
  /**
   * 🧲 Ready-made behaviours (draggable, grid snapping…): each one a few settings, run as the events it makes
   * (behaviours/index.ts), before its own events. Left out: none -- an older project loads as it was.
   */
  behaviours?: BehaviourUse[];
  /** 🧩 Mechanics put on it (mechanics/): a copied one's events are its own (tagged), a linked one's are made as the
   *  game starts. Left out: none. */
  mechanics?: MechanicUse[];
}

/** A placed copy of an object in the scene (room). */
export interface Instance {
  id: string;
  objectId: string;
  /** 🏷️ Its ID in code: its node's name and a number (Ship1), or a name of your own (Player_Ship1). names.ts */
  name?: string;
  x: number;
  y: number;
  /** Its size in this scene, as a share of its object's (GameMaker's image_xscale / image_yscale in the room). 1 when left out. */
  sx?: number;
  sy?: number;
  /** 📌 Kept in its place on any screen (anchor.ts): pinned to a corner, an edge or the middle (x / y in from there),
   *  or 'pct' (x / y: the % across and down where its middle goes). x / y above are where that puts it as made. */
  at?: { pin: 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br' | 'pct'; x: number; y: number };
  /** 🔹 THIS COPY's own settings, over its node's (copies.ts). What it leaves out is its node's, so a change to the
   *  node reaches every copy that hasn't its own; ↺ in the inspector gives a setting back to the node. (Its size of
   *  its own is sx / sy above, its place x / y.) */
  own?: CopyOwn;
  /** 🔒 Locked in the room editor: it can't be dragged, sized or turned by accident (a background, a board). The
   *  game doesn't know about it. */
  locked?: boolean;
  /** 📏 How high it starts in a 3D room (placement.ts): left out = touching the surface under it. 'agl' is `v` above that
   *  surface (it follows the ground), 'msl' is `v` above the world's zero (it stays at that altitude). `v` in world units. */
  height?: { mode: 'agl' | 'msl'; v: number };
}

/** 🔹 A placed copy's own settings (Instance.own): each one left out is its node's. */
export interface CopyOwn {
  /** Its own starting values for its node's variables, by name (the node's own list says which there are). */
  vars?: Record<string, VarDef['value']>;
  /** Its own colour (a box or a circle) and emoji (an emoji look). */
  color?: string;
  emoji?: string;
  /** Turned, in degrees, as the game turns things (90 is a quarter turn to the left). */
  angle?: number;
  /** Mirrored left to right. */
  flipX?: boolean;
  /** Its own layer (higher is drawn on top). */
  layer?: number;
  /** It starts hidden (self.visible is false: code can show it). */
  hidden?: boolean;
  /** 🎥 A live 3D model: its own camera angle (0 side … 90 top-down), over its node's (views.ts). */
  view?: number;
}

/** An imported file: images, sprite sheets, 3D models (.glb). */
export interface Asset {
  id: string;
  name: string;
  mime: string;
  /** data: URL so it works offline with no server. */
  dataUrl: string;
}

/** 🎮 One action and what sets it off. */
export interface GameAction {
  name: string;
  /** Keys by name: 'W', 'Space', 'Up', 'Enter', 'Shift'… */
  keys?: string[];
  /** 📱 Pieces of on-screen UI (by name) that set it off while held. */
  ui?: string[];
  /** 👆 A tap (or a mouse click) anywhere on the screen that isn't UI. */
  tap?: boolean;
}

export interface ProjectSettings {
  /** ⏳ The loading screen every room without one of its own goes in behind (left out: none). */
  loading?: LoadingScreen;
  /** 📏 How lengths are SHOWN and typed (mm, cm, m, km; left out: m), and how many world units a metre is (left out: 32).
   *  Changing the unit never resizes the world. placement.ts */
  unit?: 'mm' | 'cm' | 'm' | 'km';
  pxPerM?: number;
  /** 🎮 Who the player controls as the game starts: a copy's ID or a node's name (left out: the first playable copy). */
  startControl?: string;
  /** 👆 Touches on nodes: how far a finger may move and still be a tap / hold (screen px, 10; further, it's a drag),
   *  whether a touch on a node that listens for it is its alone (not the screen's tap / swipe / hold too: true), and
   *  the most time between a double tap's two taps (s, 0.35). */
  touch?: { tolerance?: number; consume?: boolean; doubleGap?: number };
  /** 🎱 Its physics (physics/index.ts PhysicsSettings): ⚡ simple (our own, many balls) or 🧱 advanced (Box2D), its
   *  gravity (px a frame²), the most bodies at once. Left out: simple, 0.4, 600. */
  physics?: import('./physics').PhysicsSettings;
  /** 📺 The screen the game is made for (a phone's 430 × 932, a PC's 1920 × 1080), asked as the game starts. Left out: the
   *  camera view's own size. The camera view (`width` × `height`) is how much the game shows, scaled to the screen played on. */
  screen?: { width: number; height: number };
  /** 🎥 The camera view's size (how much the game shows at once). */
  width: number;
  height: number;
  /**
   * 📐 Played on a screen of another shape: 'exact' (the default) keeps the game's shape with bars beside it;
   * 'more' shows more of the room instead (no bars: a taller phone sees more above and below); 'crop' fills the
   * screen and trims what doesn't fit.
   */
  fit?: 'exact' | 'more' | 'crop' | 'ui';
  /**
   * 🎮 ACTIONS: named things a player does ("Fire", "Jump"), each set off by any of its inputs -- keys, a piece of
   * on-screen UI held, a tap or click on the screen -- so one game plays on a phone, a keyboard or both.
   */
  actions?: GameAction[];
  /** 🔒 Width and height change together, keeping the shape. */
  lockShape?: boolean;
  background: string;
  showScore: boolean;
  /** Draw every object's collision mask while playing (for tuning). */
  showMasks?: boolean;
  /** 🤝 Friendly fire: shots, hazards and attacks hurt their own team too (left out: they don't). A weapon's (🔫
   *  Auto-shooter) or a node's own (❤️ Health & damage) choice wins over this. */
  friendlyFire?: boolean;
  /** 🎥 The camera angle the game's live 3D models are seen from: 0 side (platformer), 30 ¾, 55 high, 90 top-down -- the
   *  first of the view settings (views.ts: game → room → node → copy). */
  view3d?: number;
  /** What the score is called on screen ("Score" when left out): "Coins", "Bugs"... */
  scoreLabel?: string;
  /** 💾 The score is saved on this device (it always carries from room to room). */
  saveScore?: boolean;
  /** 💾 The game starts again at the last room reached (saved on this device). */
  saveRoom?: boolean;
  /** ⏱ Show the frames a second in a corner while playing. */
  showFps?: boolean;
  /** ⏱ The most frames a second it's drawn at (30 or 60; left out: as many as the screen shows -- 60, or 120 on some). */
  fpsCap?: 30 | 60;
  /** 📱 Which way a phone is held for it (left out: by its shape). Its hint to turn the phone, and an Android app. */
  hold?: 'sideways' | 'upright' | 'either';
  /** 🔔 Its sound plays even with an iPhone's Silent switch on (left out: yes). The game's own mute always wins. */
  silentSound?: boolean;
  /** 🏆 Keep a best score on this device (shown beside the score; game.best in code). */
  bestScore?: boolean;
  /** ⏱ Automatic quality: when the frames a second stay under `autoQualityBelow` (40), particles and live 3D models get lighter until it recovers. */
  autoQuality?: boolean;
  autoQualityBelow?: number;
  /** ❤️ Lives the game starts with (left out: no lives shown); shown as hearts at the top. */
  lives?: number;
  /** ❤️ A health bar at the top (game.health, 0..healthMax); health reaching 0 rings "When health runs out". */
  showHealth?: boolean;
  healthMax?: number;
  /** 🗺 A little map of the room in a corner (its tiles and every object as a dot). */
  minimap?: 'tl' | 'tr' | 'bl' | 'br';
  /**
   * 🎮 How it's made into an app (File › Export game): its kind last chosen, name, version and icon; Android's app ID;
   * Windows' window. Nothing secret: the Android signing key is never in a project.
   */
  app?: AppSettings;
}

/** 🎮 The export sheet's settings for a game (ProjectSettings.app). */
export interface AppSettings {
  kind?: 'html' | 'exe' | 'apk';
  /** Its name as an app (left out: the project's name). */
  name?: string;
  /** "1.0" (left out). */
  version?: string;
  /** Its icon: a node's picture (by the node's id), an emoji, or an image of the person's own (a data: URL, 512 px at most). */
  icon?: { from: 'node'; node: string } | { from: 'emoji'; emoji: string } | { from: 'image'; dataUrl: string };
  /** Android: its app ID (keep it the same for updates). (Which way it's held is the game's own: settings.hold.) */
  appId?: string;
  /** Windows: a window the game's shape, or the whole screen. */
  window?: 'shape' | 'full';
}

/** 🎨 One painted piece: one of the builder's painted styles (its template id), its colour and fabric. */
export interface LitePiece {
  id: string; colour: string; fabric?: 'jersey' | 'athletic' | 'sweater' | 'ribbed' | 'pantyhose' | 'flat';
  /** Its style's sliders as the builder has them (NECKLINE, NECK WIDTH, LEG LENGTH, CUTOUT WIDTH…), by the builder's dial ids. */
  dials?: Record<string, number>;
  /** A one-piece's or the catsuit's NECK SHAPE ('crew' 'u' 'v' 'scoop' 'square', or 'turtle'). */
  neck?: string;
  /** Its CHEST CUTOUT's shape ('none' for none; left out: its style's own). */
  cutout?: 'none' | 'oval' | 'diamond' | 'keyhole';
}
/** 🎨 A painted outfit made in PocketForge: a piece of each kind, any left out. */
export interface LitePaint { legwear?: LitePiece; bottom?: LitePiece; onePiece?: LitePiece; top?: LitePiece }

/** 🐜 How a live 3D bug moves (bugMotion.ts). Every amount is ×1 when left out (0 stops that part). */
/** 🦖 Which built-in moves a model is given (madeMoves.ts). */
export type MadeMoves = 'dilo' | 'swim' | 'wriggle';

export interface BugMotion {
  on?: boolean;
  /** How many legs walk: 0 works it out (8 for a spider), or 4 (a croc, a lizard: diagonal pairs) / 6 / 8. */
  legs?: 0 | 4 | 6 | 8;
  /** How far the legs swing, how high the feet lift, how quick the steps are. */
  stride?: number;
  lift?: number;
  cadence?: number;
  /** How much the antennae sway, and how fast. */
  antennae?: number;
  antennaSpeed?: number;
  /** How far the jaws open (bites, feeding, the little twitch). */
  jaws?: number;
  /** How much the head scans and dips; how much the gaster bobs and curls. */
  head?: number;
  gaster?: number;
  /** Wings folded back along its body when not beating: 1 folded (left out), 0 as the model was made. */
  fold?: number;
  /** Wings beating: 0 not (left out: 0), 1 a full beat, spread; and how fast. */
  wings?: number;
  wingSpeed?: number;
}

/** 🧍 Idle motion laid on a live 3D model (in the game and in a live portrait). Each amount 0..1, speed in times a second. */
export interface IdleMotion {
  sway?: number;
  bob?: number;
  breathe?: number;
  lean?: number;
  look?: number;
  /** How fast it all goes (1 = a calm person; 2 twice as fast). */
  speed?: number;
  /** A live 3D model: 'parts' moves its body parts on its skeleton (the default once any part is set); 'picture' moves its whole picture. */
  mode?: 'parts' | 'picture';
  /** Each body part's own amount (0..1) and speed (1 its own pace). */
  parts?: Partial<Record<PartName, { amount?: number; speed?: number }>>;
}
export type PartName = 'head' | 'torso' | 'hips' | 'arms' | 'legs' | 'bounce';

/** 💬 One line of a story. */
export interface StoryLine {
  speaker?: string;
  text: string;
  /** A picture beside it: an image's asset id. */
  image?: string;
  /** Or a live 3D object drawn there, close up (its name). */
  live?: string;
  /** How close: 1 = head and shoulders, 0 = the whole of it. */
  closeUp?: number;
  /** Its idle motion for this line (the object's own when left out). */
  idle?: IdleMotion;
  side?: 'left' | 'right';
  /** The speaker's name colour. */
  colour?: string;
}
/** 💬 A story: lines played one after another in a box at the bottom. */
export interface Story {
  id: string;
  name: string;
  lines: StoryLine[];
  /** Pause the game while it plays (true unless set false): tap to go on. Not paused: lines go on by themselves. */
  pause?: boolean;
}

/**
 * ⏳ A LOADING SCREEN: what covers the game while a room (or the game) starts and its models load (loadingScreen.ts).
 * Every field is optional; a room's own replaces the game's (ProjectSettings.loading) whole.
 */
export interface LoadingScreen {
  /** Shown (true when left out of a screen that exists); false: this room has none, whatever the game's says. */
  on?: boolean;
  /** Colour behind everything ('#101018'). */
  background?: string;
  /** A picture over the background: an image asset's name, and how it fills the screen ('cover'). */
  image?: string;
  fit?: 'cover' | 'contain' | 'stretch';
  /** A logo: an image asset's name, its width as a share of the screen's (0.1 to 1: 0.4) and its height down the screen (0 to 1: 0.35). */
  logo?: string;
  logoSize?: number;
  logoY?: number;
  /** Big words (a title) and a message or tips (lines; more than one line rotate every few seconds). */
  title?: string;
  text?: string;
  textColour?: string;
  /** The words' size in game pixels (message 18; the title is twice that). */
  textSize?: number;
  /** Where the words go down the screen (0 to 1: 0.6). */
  textY?: number;
  /** The progress: a bar, dots or none ('bar'), its colour and its height down the screen (0 to 1: 0.85). */
  bar?: 'bar' | 'dots' | 'none';
  barColour?: string;
  barY?: number;
  /** It stays at least this long (seconds: 0.8), and no longer than this however slow a model is (12). */
  minSeconds?: number;
  maxSeconds?: number;
  /** How long it takes to cover the game and to uncover it (0.35). */
  fadeSeconds?: number;
  /** The words under the progress: the percentage (true), an estimate of the time left (true), and more -- the models ready of all, and the time so far (false). */
  percent?: boolean;
  eta?: boolean;
  stats?: boolean;
  /** Wait for the room's 3D models to be ready (true). */
  waitForModels?: boolean;
  /** Also cover the game as it first starts (true). */
  atStart?: boolean;
}

/** How a room is gone into (🎬). */
export type TransitionKind = 'fade' | 'wipe' | 'iris' | 'slide' | 'zoom' | 'crossfade' | 'cut';
export interface Transition {
  kind: TransitionKind;
  /** For wipe and slide: which way it goes. */
  dir?: 'left' | 'right' | 'up' | 'down';
  /** For fade, wipe and iris: its colour (black when left out). */
  colour?: string;
  /** How long each half takes, in seconds. */
  seconds?: number;
  /** How long it stays covered between the two halves (the new room settles behind it), in seconds. */
  hold?: number;
}

/** A room (level): its own placed objects, and its own background if it has one. */
/**
 * 🏁 A rule that wins or loses a room (rules.ts): what it watches, and its numbers.
 *   'score'   the score reaches `value`
 *   'clear'   none of `who` are left (their copies all destroyed or collected; blank `who`: the player's -- the 🎮
 *             playable nodes'). Only once there have been some in the room.
 *   'reach'   one of `who` (blank: the copy the player controls) touches one of `what`
 *   'time'    `value` seconds have passed in the room (won: you survived; lost: time ran out)
 *   'var'     a game variable or 💰 currency `name` reaches `value` (or falls to it: `below`)
 *   'lives'   lives run out (Game tab › Lives)
 *   'health'  health runs out (Game tab › Health)
 */
export interface GameRule {
  kind: 'score' | 'clear' | 'reach' | 'time' | 'var' | 'lives' | 'health';
  who?: string;
  what?: string;
  value?: number;
  name?: string;
  below?: boolean;
  /** ⏸ Switched off: kept, not checked. */
  off?: boolean;
}

/** 🏁 How a room is won and lost: its rules, the goal shown while playing, ⭐ stars, the end screens' words. */
export interface WinLoseRules {
  /** Won when any of these happens -- or, with `winAll`, all of them at once. */
  win: GameRule[];
  winAll?: boolean;
  /** Lost when any of these happens. */
  lose: GameRule[];
  /** 🎯 The goal at the top while playing ("👾 3 left · ⏱ 0:42"). Left out: shown. */
  showGoal?: boolean;
  /** ⭐ 1 to 3 stars when it's won: by the time it took (`two` and `three`: at most so many seconds) or the score (at least). */
  stars?: { by: 'time' | 'score'; two: number; three: number };
  /** The end screens' words (left out: "Level complete!" / "You win! 🎉" and "Game over"). */
  winText?: string;
  loseText?: string;
}

export interface Room {
  id: string;
  name: string;
  scene: Instance[];
  /** 🏁 Its own win and lose rules (rules.ts). Left out: the game's (Project.rules). */
  rules?: WinLoseRules;
  /** Its background colour (the game's when left out). */
  background?: string;
  /** 🎬 How the game goes into this room (a fade to black when left out). */
  transition?: Transition;
  /** ⏳ Its own loading screen (left out: the game's, if it has one). */
  loading?: LoadingScreen;
  /** 🖥 The score, ❤️ lives, 💚 health bar and 🎯 goal at the top: shown (true) or not (false) in this room. Left out:
   *  shown -- but on a TITLE SCREEN (the first of several rooms, with a button that goes on to another room) not. */
  hud?: boolean;
  /** 🎵 Its music as it starts: a sound's name; '' silence; left out, what was playing goes on. */
  music?: string;
  /** 📐 Its size (bigger than the screen: the camera shows a part of it). Left out: the game's width and height. */
  width?: number;
  height?: number;
  /** 🎥 Its camera as it starts: an object to follow, how close (1 the screen's own size), how smoothly. */
  camera?: RoomCamera;
  /** 🧱 Its tiles: a grid of the project's tiles painted on it (under the objects). */
  tiles?: TileLayer;
  /** 🛤 Its paths: lines of points an object can follow. */
  paths?: PathDef[];
  /** ⛰ Its terrain: grid points' heights ("x,y" → room pixels) and cells' grounds ("x,y" → 'grass', 'sand'…). */
  terrain?: Terrain;
  /** 🎬 Played in 3D (on), and its 3D camera: yaw, pitch, distance (room pixels), wall (a solid tile's height in cells), fov. */
  view3d?: { on?: boolean; yaw?: number; pitch?: number; distance?: number; wall?: number; fov?: number; models?: 'real' | 'cards' };
  /** 🎥 Its 3D cameras (camera3d.ts), placed in it: the one it starts on is `startCamera3d` (left out: the first). With
   *  none, a room in 3D is seen by `view3d`'s orbit round what its camera follows, as it always was. */
  cameras3d?: Camera3D[];
  /** 🎥 The id of the 3D camera it starts on (left out: its first). */
  startCamera3d?: string;
  /** 🎥 The camera angle its live 3D models are seen from (0 side … 90 top-down), over the game's (its 3D view);
   *  the models that follow (ModelLook.inheritView) take it. Left out: the game's (views.ts). */
  viewAngle?: number;
  /** 🖼 Its UI, made in the UI tool (uiNodes.ts): pinned to the screen, or at a place in the room. */
  ui?: UiNode[];
}

/**
 * 🖼 A piece of UI made in the UI tool (uiNodes.ts draws it, in the game and in the editor alike).
 *   'screen': 📌 pinned to the screen -- `pin` a corner or edge, x / y how far in from it, clear of the notch.
 *   'room':   at a place in the room (x / y), moved by the camera like everything there.
 *   (an object's own UI is 'follow': on each copy, x / y from just over its middle.)
 * A child (`parent` another piece's id) is placed from its parent's top left and goes where it goes.
 * Every setting with an expression (value, max, showIf, bind) is code: a variable (hp), or more (hp / maxHp * 100).
 */
export interface UiNode {
  id: string;
  name: string;
  /** text, bar, panel, picture; 'group' (an unseen box that holds and lays out pieces); the widgets: 'slider',
   *  'check' (a checkbox), 'dropdown', 'scroll' (a box its pieces scroll in); 'use' (a ⭐ template, placed). */
  kind: 'text' | 'bar' | 'panel' | 'image' | 'group' | 'slider' | 'check' | 'dropdown' | 'scroll' | 'use' | 'stick' | 'button' | 'tabs' | 'tree';
  space?: 'screen' | 'room' | 'follow';
  pin?: 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br';
  x: number;
  y: number;
  w: number;
  h: number;
  /**
   * 📏 Stretched to the screen (or, inside a piece that lays nothing out, to that piece): its right edge `right` in
   * from the right and its bottom `bottom` up from the bottom, so its width / height follow a phone's own size and
   * notch. Measured from its left / top, wherever it's pinned.
   */
  stretch?: { right?: number; bottom?: number };
  parent?: string;
  /** Drawn over the ones on a lower layer (and, on a layer, later ones over earlier ones). */
  layer?: number;
  /** Hidden as the game starts (a block or code shows it). */
  hidden?: boolean;
  /** Shown only while this is true (code: hp < 25). */
  showIf?: string;
  /** How solid (0..1). */
  alpha?: number;
  // ---- 🔤 text ----
  text?: string;
  size?: number;
  colour?: string;
  font?: string;
  bold?: boolean;
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'middle' | 'bottom';
  outline?: string;
  outlineW?: number;
  shadow?: boolean;
  wrap?: boolean;
  // ---- 📊 bar ----
  value?: string;
  max?: string;
  bar?: { kind?: string; colour?: string; back?: string; lowAt?: number; lowColour?: string; border?: string; borderW?: number; trail?: boolean; label?: string; dir?: string; gap?: number; ccw?: boolean; segments?: number; icon?: string };
  // ---- ▭ panel ----
  fill?: string;
  round?: number;
  border?: string;
  borderW?: number;
  slice?: number;
  // ---- 🖼 picture (a picture's name or an emoji; a panel's picture too) ----
  image?: string;
  /** Settings worked out as the game runs (code each): colour, alpha (0..1), w, h, image, text. */
  bind?: { colour?: string; alpha?: string; w?: string; h?: string; image?: string; text?: string };
  /** (the editor's alone: a bar's share shown while you design it, 0..1; the game never reads it) */
  preview?: number;
  // ---- ▦ laying out what's inside it (a panel, a group, a scroll box) ----
  /** Its pieces placed by themselves: in a row, a column, or a grid of `cols`; `gap` between, `pad` round them. */
  layout?: 'none' | 'row' | 'column' | 'grid';
  gap?: number;
  pad?: number;
  cols?: number;
  /** 🔁 What's inside it, made once for each item of a list (code: a list, e.g. bag): each with `item` and `index`. */
  repeat?: string;
  /** (repeated: each item's box) */
  cellW?: number;
  cellH?: number;
  // ---- ⭐ a template placed ('use') ----
  template?: string;
  /** Its inputs: each a template input's code here (value: 'hp', max: 'maxHp'). */
  inputs?: Record<string, string>;
  // ---- 🎚 widgets ----
  /** The variable a slider, checkbox or dropdown reads and sets (this copy's, or the game's). */
  varName?: string;
  /** A slider's lowest and its step (its highest is `max`). */
  min?: string;
  step?: number;
  /** A dropdown's choices: "Easy, Normal, Hard" (or code giving a list, after "=": =levels). */
  options?: string;
  // ---- 🔘 a button that does a job by itself (no event needed) ----
  does?: ButtonJob;
  // ---- 🕹 a joystick ----
  stick?: StickSettings;
  // ---- 👆 touches ----
  /** Takes every tap on it (and under it): a menu over the game. */
  modal?: boolean;
  /** While it shows, the game waits (a pause menu, a shop): only UI and its events go on. */
  pauses?: boolean;
  // ---- 🐚 the Game Shell's ----
  /** 📱 Its place, size and layout when the phone is held sideways (wider than tall), or upright, over its own. */
  sideways?: UiPlace;
  upright?: UiPlace;
  /** 🗂 Shown only on this page (game.page: a 🗂 tab bar switches it). Left out: on every page. */
  page?: string;
  /** 🗂 A tab bar's tabs: a page each (its name, an icon, a badge's code). `big`: the tab drawn big (the middle's). */
  tabs?: { name: string; icon?: string; page: string; badge?: string }[];
  big?: number;
  /** 🌳 An upgrade tree: only these tiers (left out: all). */
  tiers?: number[];
  /** 🔴 A badge on its corner while `when` is true: a red ! ('alert'), a green arrow ('up'), or a number ('count': `when`'s value). */
  badge?: { when: string; kind?: 'alert' | 'up' | 'count' };
  /** 🎨 Text: its letters spaced (em: a small title's 0.28). A panel or button: a glow round it (a colour). A button: a solid shadow under it (px). */
  spaced?: number;
  glow?: string;
  drop?: number;
}
/** 📱 A piece's place for the other way of holding the phone (each left out: its own). */
export type UiPlace = Partial<Pick<UiNode, 'pin' | 'x' | 'y' | 'w' | 'h' | 'stretch' | 'align' | 'layout' | 'cols' | 'hidden' | 'size' | 'gap' | 'pad' | 'cellW' | 'cellH'>>;

/**
 * 🕹 A joystick placed as a piece of UI. Its box is where it is (FIXED: the stick in the middle of it) or where a
 * thumb can start it (FLOATING: it appears where the thumb lands). `fill` its base's colour, `colour` its knob's.
 */
export interface StickSettings {
  /** Which joystick it is: 'left' (game.joy; arrow keys / WASD too), 'right' (game.joy2; I J K L), or a name of its own (game.stick('Aim')). */
  name?: string;
  mode?: 'fixed' | 'floating';
  /** 'always' on the screen, or only while a thumb is on it ('touch'). */
  show?: 'always' | 'touch';
  /** What up on the stick means: up the SCREEN (it turns with a Node-up camera), the ROOM's north, or the NODE's front (left / right its own). */
  up?: 'screen' | 'room' | 'node';
  /** Its middle that does nothing (0..0.9 of its reach). */
  dead?: number;
  /** Springs back to the middle when let go (false: stays where it was left, like a throttle). */
  back?: boolean;
  /** A floating stick's size (its base, across). */
  size?: number;
  /** 🎛 Up to 8 things it does by itself: a part of it (a way it's pushed) sets a variable or holds an action. */
  binds?: StickBind[];
}
/** 🔘 What a button does by itself: holds an action while pressed, or (tapped) goes to the next room or a room it
 *  names (a title screen's ▶ Start, a menu), turns / zooms / re-centres the camera, switches who the player controls,
 *  pauses, restarts, or mutes. */
export interface ButtonJob {
  job: 'action' | 'nextRoom' | 'gotoRoom' | 'camTurn' | 'zoomIn' | 'zoomOut' | 'recentre' | 'nextPlayer' | 'pause' | 'restart' | 'mute';
  /** (an action's name; for 'gotoRoom', a room's) */
  name?: string;
}
/** 🎛 One of a joystick's assignments. */
export interface StickBind {
  /** 'x' (← → as -1..1), 'y' (↓ ↑ as -1..1, up +1), 'push' (how far, 0..1), or a way: up, down, left, right, upLeft, upRight, downLeft, downRight. */
  part: 'x' | 'y' | 'push' | 'up' | 'down' | 'left' | 'right' | 'upLeft' | 'upRight' | 'downLeft' | 'downRight';
  /** Sets a 🌐 game variable, a 🎮 player's (the controlled node's) variable, or holds a 🎮 action while pushed that way. */
  to: 'var' | 'pvar' | 'action';
  name: string;
  /** (a variable: times this) */
  scale?: number;
}

/** ⭐ A UI template: pieces made once, placed anywhere (each place hands it its inputs). */
/** 🎒 An item type: an emoji or picture, its shape on a grid, its rarity, tags, numbers of its own, what two of it
 *  merge into, the object that is it in the room, and what it costs. */
export interface ItemType {
  id: string;
  name: string;
  icon?: string;
  shape?: string;
  rarity?: string;
  tags?: string[];
  /** Its numbers (attack 3, heal 10, level 1). */
  stats?: Record<string, number>;
  /** Two of it merged make this item (its name). */
  next?: string;
  /** The object a copy of it is in the room (spawned for it). */
  object?: string;
  /** What it costs to buy (currency name → amount), and what it sells for. */
  price?: Record<string, number>;
  sell?: Record<string, number>;
  /** 🛡 As equipment: the slot kind it goes in (weapon, gadget…). */
  slot?: string;
  /** 📈 What it gives while worn (or, a pick between waves, while the run lasts); at level n, n× its `add` (its % as is). */
  bonus?: Bonus[];
  /** 🛡 Its upgrade: a level costs `base` of `currency` × `grow` per level, up to `maxLevel`. */
  upgrade?: { currency: string; base: number; grow?: number; maxLevel?: number };
  /** 🃏 Its collection: uses (kills with it) needed for each next level ([10, 30, 80]); its stars are the levels reached. */
  collect?: number[];
}
/** ⚗️ A recipe: these items (by name, or "#tag" for any item with that tag) make that one. `merge`: two pieces
 *  dropped on each other make it (exactly two inputs). */
export interface Recipe {
  id: string;
  name: string;
  inputs: { item: string; count: number }[];
  output: string;
  count?: number;
  merge?: boolean;
}
/** 💰 A currency: a game variable named for it, starting at `start`, never above `max` (0: no most). */
export interface Currency {
  id: string;
  name: string;
  icon?: string;
  start: number;
  max?: number;
  /** ⚡ A CLOCK currency (energy): `amount` (1) comes back every `minutes` -- while the game is closed too -- up to
   *  `upTo` (left out: its most). Spending it can take it under; earning can take it over `upTo` (to its most). */
  refill?: { minutes: number; amount?: number; upTo?: number };
}

// ============================================================
// 🐚 THE GAME SHELL'S TOOLS (shell/): an upgrade tree, stats and bonuses, equipment, a collection, summons, levels,
// daily goals, idle rewards, picks between waves, UI themes and one save for a profile. Every one is plain data here,
// so a game can rename, delete or add to any of it; none is needed by a game that doesn't use it.
// ============================================================
/** 📈 A bonus to a stat: so much more (+5) and/or so many % more (+22%). */
export interface Bonus {
  stat: string;
  add?: number;
  pct?: number;
}
/** 📈 A named stat (attack, HP, crit…): its base, and how it's shown. game.total('attack') is base + every bonus. */
export interface StatDef {
  id: string;
  name: string;
  icon?: string;
  base: number;
  /** Shown as a whole number (the default), with decimals, or as a % . */
  show?: 'whole' | 'decimal' | 'pct';
}
/** 🌳 An upgrade in the tree: its tier (row) and column, how many levels, what a level costs, what it needs, what a
 *  level gives. */
export interface UpgradeDef {
  id: string;
  name: string;
  icon?: string;
  about?: string;
  /** Its row in the tree (1 the first) and its place in the row (0 the first). */
  tier: number;
  col?: number;
  /** How many times it can be bought (1: once). */
  levels: number;
  /** A level's price: `base` of `currency`, times `grow` for each level bought (1.5: each costs half again more). */
  cost: { currency: string; base: number; grow?: number };
  /** The upgrades it needs first (their names), each at `needLevel` (1). */
  needs?: string[];
  needLevel?: number;
  /** What EACH level gives (two levels: twice). */
  bonus?: Bonus[];
}
/** 🛡 An equipment slot (Weapon, Gadget…): items whose `slot` is its `kind` go in it. */
export interface SlotDef {
  id: string;
  name: string;
  icon?: string;
  /** The kind of item it takes (an item type's `slot`). Left out: its name. */
  kind?: string;
}
/** 🎰 A summon: picks from a random table for a price, a free one every so often; what it gives is gear. */
export interface SummonDef {
  id: string;
  name: string;
  /** The random table it picks from (its entries are item names). */
  table: string;
  currency: string;
  cost: number;
  /** Ten at once (left out: 10 × cost). */
  cost10?: number;
  /** A free one every so many hours (0 / left out: none). */
  freeHours?: number;
}
/** 🗺 A level: the room it's played in, what starting it costs, what winning gives, chests at waves. */
export interface LevelDef {
  id: string;
  name: string;
  icon?: string;
  /** A picture's name (an image of the project's), shown in the level picker. */
  image?: string;
  room: string;
  /** What starting it costs (energy 5). */
  cost?: { currency: string; amount: number };
  /** Won: these. */
  rewards?: Record<string, number>;
  /** A chest at a wave: reached (or won), its rewards. */
  chests?: { wave: number; rewards: Record<string, number> }[];
  waves?: number;
}
/** 📋 A daily goal: a counter (defeat, win…) to reach, and what claiming it gives. Every goal starts again each day. */
export interface GoalDef {
  id: string;
  name: string;
  icon?: string;
  counter: string;
  target: number;
  reward: Record<string, number>;
}
/** 🏕 Idle rewards: so much of a currency a minute while away, up to `maxHours`. */
export interface IdleDef {
  rates: { currency: string; perMinute: number }[];
  maxHours: number;
  /** Away less than this (minutes): nothing to claim yet. */
  minMinutes?: number;
}
/** 🎨 A theme's colours, by name ($primary in a piece's colour). */
export type ThemeToken = 'bg' | 'panel' | 'panel2' | 'line' | 'ink' | 'dim' | 'primary' | 'onPrimary' | 'spend' | 'onSpend' | 'pick' | 'good' | 'bad' | 'shadow';
/** 🎨 The game's UI theme: a built-in one, with colours, a font, roundness and glow of its own over it. */
export interface ThemeDef {
  base: 'shell' | 'neutral' | 'galaxy';
  colours?: Partial<Record<ThemeToken, string>>;
  font?: string;
  round?: number;
  glow?: boolean;
  /** A small title's letter spacing (em). */
  spaced?: number;
}
/** 💾 One save for the whole profile: every 💾 variable, the currencies and the shell's progress, in a few slots. */
export interface ProfileSettings {
  on?: boolean;
  /** How many save slots (1 to 5; left out: 1). */
  slots?: number;
}

export interface UiTemplate {
  id: string;
  name: string;
  /** Its inputs' names: in its pieces' code and texts ({value}). */
  inputs: string[];
  w: number;
  h: number;
  nodes: UiNode[];
}
/** ⛰ A room's painted ground (terrain.ts). */
export interface Terrain {
  /** A cell's size (room pixels). */
  size: number;
  /** Grid point "x,y" → its height. */
  h: Record<string, number>;
  /** Cell "x,y" → its ground. */
  p: Record<string, string>;
}
/** 🧱 One kind of tile (Project.tiles): an emoji, a colour or an image, solid or not. */
export interface TileDef {
  id: string;
  name: string;
  emoji?: string;
  color?: string;
  /** An image asset's id (drawn to fill the cell). */
  assetId?: string;
  /** Solid: an object set to "Stops at solid tiles" can't go into it (walls, floors). */
  solid?: boolean;
  /** 🧊 In a 3D room: how tall it stands, in cells (a solid one 1 when left out; a step 0.25, a platform 0.5…). */
  height?: number;
  /** 🧊 A ramp (3D rooms): it rises toward this side to its height; walked up, never stops anyone. */
  ramp?: 'left' | 'right' | 'up' | 'down';
  /** ◆ Drawn as a shape in its colour (not filling the cell): a rounded square, a circle, a diamond, a hexagon. */
  shape?: 'round' | 'circle' | 'diamond' | 'hex';
  /** 🧭 What stepping on it costs a path (1: as usual; 3: avoided unless it's much shorter). A solid tile is never walked. */
  cost?: number;
}
/** 🧱 A room's painted tiles: cell "x,y" (in cells) → a TileDef id. */
export interface TileLayer {
  /** A cell's size in pixels. */
  size: number;
  cells: Record<string, string>;
  /** ▦ Its grid lines drawn while playing too (a board, a map). */
  showGrid?: boolean;
}
/** 🛤 A path in a room: points in order (closed: it loops back to the first). */
export interface PathDef {
  id: string;
  name: string;
  points: { x: number; y: number }[];
  closed?: boolean;
}
/**
 * 🎥 A 3D camera placed in a room (camera3d.ts works out where it is and where it looks, each frame). Room pixels for
 * places and lengths -- x across, y into the room, z up -- and degrees for turns.
 *   📍 'static':  stands in the room at x, y, z; its `look`: 'fixed' (its own yaw / pitch / roll), 'track' (turns to look
 *                 at `node`), or 'ride' (rides along with `node`: `ox` / `oy` / `oz` from it, turned as it turns).
 *   🧍 'third':   behind and above `node`, turning with it (`distance` behind, `height` over its feet; `yaw` round it).
 *   👁 'first':   at `node`'s eyes (`eye`: a share of its height; `ox` / `oy` / `oz` from there), looking where it faces
 *                 (`yaw` / `pitch` from there). Its own picture hidden, unless `keep`.
 *   🔄 'orbit':   round `node` (or the room's middle) by `yaw`, `pitch` and `distance` -- the room's own 3D camera's way.
 */
export interface Camera3D {
  id: string;
  name: string;
  kind: 'static' | 'third' | 'first' | 'orbit' | 'follow' | 'shoulder' | 'side' | 'top';
  /** ↔️ Side view: square to its left or its right side. */
  side?: 'left' | 'right';
  /** 🎮 🎯 ↔️ 🔝 Galaxy Defenders' zoom where it starts: 0 its usual nearest, 1 its farthest (below 0 on in to half its
   *  nearest); the player pinches it while playing. */
  zoom?: number;
  /** 📍 Where it stands (static). */
  x?: number;
  y?: number;
  z?: number;
  /** Its turn round (0 looks north, into the room; 90 east), its tilt down, its roll. Riding, third or first person: from
   *  where the node faces. */
  yaw?: number;
  pitch?: number;
  roll?: number;
  /** A node's name ('@player': the one the player controls). */
  node?: string;
  /** 📍 Static: its own angle, turned to look at the node, or riding along with it. */
  look?: 'fixed' | 'track' | 'ride';
  /** From the node, in its own frame: right, forward, up. */
  ox?: number;
  oy?: number;
  oz?: number;
  /** 🧍 / 🔄 How far from the node. */
  distance?: number;
  /** 🧍 How high over the node's feet. */
  height?: number;
  /** 👁 Its eyes, as a share of the node's height (a node that isn't a person standing as a real 3D model, or `bone` 'off'). */
  eye?: number;
  /**
   * 👁 🦴 At its HEAD BONE (Galaxy Defenders' first person: the camera fixed at her eyes on her skull): 'head' (left out)
   * for a person standing in a 3D room as a real model, 'off' at its eyes' share of its height (`eye`) as before.
   */
  bone?: 'head' | 'off';
  /** 👁 🦴 From the head bone: its eyes this far ahead of it and above it, cm on a 1.7 m person (GDM's 7.5 and 5.1). */
  eyeAhead?: number;
  eyeUp?: number;
  /** 👁 Its own picture kept (left out: hidden, so it isn't in front of the lens). */
  keep?: boolean;
  /** 0 snaps to where it should be, 0.95 drifts after it. */
  smooth?: number;
  /** Lens: field of view (degrees). */
  fov?: number;
}

/** 🎥 A room's camera. */
export interface RoomCamera {
  /** An object's name: the camera keeps its first copy in the middle (left out: the camera stays put at x, y). */
  follow?: string;
  /** Where it starts (its top-left in the room), when it follows nothing. */
  x?: number;
  y?: number;
  /** 1 the screen's size; 2 twice as close. */
  zoom?: number;
  /** 0 snaps to it, 0.9 drifts after it slowly. */
  smooth?: number;
  /** 🧭 'node': turned so what it follows points up the screen (left out: north up). */
  turn?: 'north' | 'node';
  /** Kept inside the room's edges (false: it can show past them). */
  edges?: boolean;
  /** 👀 Look-ahead: leads where what it follows is going (how many frames ahead, 0: none). */
  ahead?: number;
  /** 🔍 The closest and farthest a player (pinch) or a block can zoom. */
  zoomMin?: number;
  zoomMax?: number;
  /** 🤏 The player pinches to zoom; ✌️ drags two fingers to look round (it eases back when let go, if it follows). */
  pinch?: boolean;
  look?: boolean;
}

/** A whole game project. */
export interface Project {
  format: 'pocketforge';
  /** 📄 Its format's version (projectFormat.ts: an older one is brought up to date as it opens). */
  version: number;
  name: string;
  /** 🎓 Made by a PocketForge Academy tutorial (its id and the tutorial's version): the tutorial carries on in it. */
  tutorial?: { id: string; version: number };
  /** 🏠 Its card in Your games on this device (home/library.ts): given when it's first kept. Not carried by a .zip
   *  (files.ts validate leaves it out), and not a change to undo (history.ts). */
  libraryId?: string;
  settings: ProjectSettings;
  objects: ObjectDef[];
  /** The rooms (levels), in order: the game starts in the first. */
  rooms?: Room[];
  /** (an older project's one scene: moved into its first room, rooms.ts `roomsOf`) */
  scene?: Instance[];
  assets: Asset[];
  /** The game's own variables (game.vars) and their starting values. */
  globals?: VarDef[];
  /** 🎲 Random tables: named lists of entries, each with a weight (its share of the picks). */
  tables?: RandomTable[];
  /** 🎒 Item types (Game tab): what an item is, by its name (items in lists are their names). */
  items?: ItemType[];
  /** ⚗️ Recipes (Game tab): what items make together -- by merging two, or crafting from a list. */
  recipes?: Recipe[];
  /** 💰 Currencies (Game tab): food, EXP, gold... each a game variable of its own, with a start and a most. */
  currencies?: Currency[];
  /** 🏁 How a room is won or lost, without events (Game tab › 🏁 Win & lose; a room may have its own: Room.rules). */
  rules?: WinLoseRules;
  /** 🧩 Named shapes (shapes.ts): "XX/X." -- an X a filled cell, rows split by "/". */
  shapes?: { id: string; name: string; text: string }[];
  /**
   * 📂 The asset tree's folders (assetTree.ts), the editor's alone -- nothing in a game reads it. `folders[kind]`:
   * folders kept even while empty; `at[kind][assetId]`: the folder an asset is in, by its stable ID. A path's
   * sub-folder comes after a "/" ("Enemies/Flying"). Kinds: objects, rooms, sounds, images, tables, shapes, stories…
   */
  tree?: { folders: Record<string, string[]>; at: Record<string, Record<string, string>> };
  /** ⭐ UI templates (the UI tool): a health bar made once, placed on every kind of enemy. */
  uiTemplates?: UiTemplate[];
  /** 💬 Stories (captions / dialogue) the game can play. */
  stories?: Story[];
  /** 🧱 The kinds of tile the rooms paint with. */
  tiles?: TileDef[];
  /** 🧩 The mechanics its nodes use (mechanics/), kept in it so it opens anywhere -- on a device whose library hasn't
   *  them. A game never needs them to run: a linked mechanic's events are made from here as the game starts. */
  mechanics?: MechanicDef[];
  // ---- 🐚 the Game Shell's tools (shell/) ----
  /** 🎨 Its UI theme (left out: none -- pieces keep their own colours; $tokens are the Shell theme's). */
  theme?: ThemeDef;
  /** 💾 One save for the profile. */
  profile?: ProfileSettings;
  /** 📈 Named stats. */
  stats?: StatDef[];
  /** 🌳 The upgrade tree. */
  upgrades?: UpgradeDef[];
  /** 🛡 Equipment slots. */
  slots?: SlotDef[];
  /** 🎰 Summons. */
  summons?: SummonDef[];
  /** 🗺 Levels, in order: each opens when the one before is won. */
  levels?: LevelDef[];
  /** 📋 Daily goals. */
  goals?: GoalDef[];
  /** 🏕 Idle rewards. */
  idle?: IdleDef;
  /** 🦴 What he has told PocketForge about each skeleton: one book a rig layout (rigs.ts, the bone editor). */
  rigs?: RigBook[];
  /**
   * 🧍 People's poses and clips made with the Character Builder's Pose Builder inside PocketForge (Phase 6's people's
   * extras): kept by ROLE, so each plays on any person -- the builder's own data (ccbs-poses.json's), as it reads them.
   */
  peoplePoses?: { poses: import('@ccbs/actor/poseLibrary').PoseSpec[]; clips: import('@ccbs/actor/poseClip').PoseClip[] };
}

/**
 * 🦴 A skeleton's own book (Phase 6, the bone editor): kept for every model rigged the same way -- the same model file,
 * or another with the same bones in the same tree (rigs.ts rigSignature). Never written into a model's file.
 */
export interface RigBook {
  /** The layout's signature (rigs.ts rigSignature): "<bones>-<hash>". */
  sig: string;
  /** Its name in lists: the model it was first opened on. */
  name: string;
  /** How many bones it has. */
  bones: number;
  /** 🏷 Friendly names, by the bone's name in the file (one not given: its name in the file). */
  names?: Record<string, string>;
  /** 🧩 Bones posed together (Tail, Jaw, Leg 1…), his own and a person's ready set; posed as one in the animator. */
  groups?: BoneGroup[];
  /** ↔ Left and right pairs, by the bones' names in the file (found from their names or mirrored places, or set by hand). */
  pairs?: [string, string][];
  /** 🚧 How far each bone may turn about X, Y and Z, degrees from its rest, by its name in the file (none: free). */
  limits?: Record<string, BoneLimit>;
  /** 📍 Named points riding a bone (Hand, Mouth, Hat): where a held thing goes, where a game finds a part. */
  points?: BonePoint[];
  /** 🎬 Clips made in the animator: played by name on every model rigged this way (one named like the model's own plays in its place). */
  clips?: BoneClip[];
  /** 🧍 Poses kept (one moment, no timeline): the animator's own library for this layout. */
  poses?: BonePose[];
  /** The bone the hips' moves (BoneKey.hips) move: a person's pelvis, else the first bone with children (left out: that). */
  hips?: string;
}

/** 🧩 A group of bones posed as one (the bone editor): turned together, or bent along as a chain. */
export interface BoneGroup {
  id: string;
  name: string;
  /** Its bones, by their names in the file, root first (a chain's order). */
  bones: string[];
  /** 🪢 Bent along as a chain: each bone takes a share of the turn, so a tail curls instead of swinging stiff. */
  chain?: boolean;
}

/** 🚧 A bone's turns, degrees from its rest, about its own X, Y and Z: [least, most] (an axis left out: free). */
export interface BoneLimit { x?: [number, number]; y?: [number, number]; z?: [number, number] }

/** 📍 A named point riding a bone: `at` is the offset from where the bone starts, in the bone's own frame and units. */
export interface BonePoint { name: string; bone: string; at: [number, number, number] }

/** How a key eases into the next: 'smooth' (in and out), 'linear' (straight), 'hold' (stays until the next key). */
export type BoneEase = 'smooth' | 'linear' | 'hold';

/**
 * 🎬 One key of a clip: each bone's turn from its REST, in degrees about its own X, Y and Z (Euler XYZ), by the bone's
 * name in the file -- a bone left out is at rest; and the hips moved, in the MODEL's frame (x its right, y up, z its
 * front, as loaded) in shares of the model's height.
 */
export interface BoneKey {
  /** Seconds from the clip's start. */
  t: number;
  ease?: BoneEase;
  turns: Record<string, [number, number, number]>;
  hips?: [number, number, number];
}

/** 🎬 A clip made in the animator (Phase 6), kept in its rig layout's book. */
export interface BoneClip {
  name: string;
  /** Seconds. */
  length: number;
  /** Loops (true), or plays once and holds its last pose. */
  loop: boolean;
  /** Its keys, by time. */
  keys: BoneKey[];
  /** 💪 Kept to these groups (their ids) or bones (their names): played over whatever else it plays (a wave over a walk). */
  only?: string[];
  /** 🔔 Named moments (Footstep, Hit) a game can act on. */
  markers?: { t: number; name: string }[];
}

/** 🧍 A pose kept in the animator: one moment's turns and hips (as BoneKey's, with no time). */
export interface BonePose { name: string; turns: Record<string, [number, number, number]>; hips?: [number, number, number] }
