// runtime.ts
// ------------------------------------------------------------
// The game engine that actually PLAYS your project.
// The editor's ▶ Play button and exported games both use this.
//
// Each frame (about 60 times a second) it:
//   1. reads touch / joystick / keyboard input
//   2. runs every instance's events (Every frame, timers, taps, touching...)
//   3. moves things (speed + gravity)
//   4. removes destroyed things
//   5. draws everything + the score
// ------------------------------------------------------------
import type { EventDef, GameRule, IdleMotion, Instance, ObjectDef, Project, Room, Story, StoryLine, Transition, TransitionKind, VarDef, WinLoseRules } from './types';
import { cloneValue } from './copies';
import { findRoom, roomsOf } from './rooms';
import { GameSound } from './sound';
import { FrameRate } from './perf';
import { DrawApi } from './drawApi';
import { affords, canCraft as canCraftList, craft as craftList, craftable as craftableList, itemOf, mergeOf as mergeItems } from './items';
import type { ItemType } from './types';
import { placedAt } from './anchor';
import { drawUi, dropChoiceAt, optionsOf, pieceAt, rangeOf, scrollRange, stickRadius, tabAt, treeAt, widgetValue, type LivePiece, type TreeItem, type UiBase, type UiEval } from './uiNodes';
import type { UiNode } from './types';
import { GridBoard, type PieceSpot, type CellState } from './grids';
import { toShape, turnShape as turnShapeOf, flipShape as flipShapeOf, STARTER_SHAPES, type Shape } from './shapes';
import { Particles } from './particles';
import { Scene3D, view3dOf, type Item3D } from './scene3d';
import { cameraPose, camNum, easePose, lookPitchRange, poseYaw, startCamera, LOOK_KINDS, PINCH_KINDS, ZOOM_MIN, type Cam3DPose } from './camera3d';
import { drawTerrain2D, groundKind, terrainHeight } from './terrain';
import { startZ } from './placement';
import { TILE_SIZE, cellKey, drawGridLines, drawTiles, findPath, groundAt, moveAgainstTiles, tileAt, tileDefs, tileHeight } from './tiles';
import type { TileDef } from './types';
import { movesParts } from './partMotion';
import type { CcbsChange } from './ccbsLive/ccbsActors';
import { BodyStats, BODY_DEFAULTS, type BodySubject, type SavedBody } from './body/bodyStats';
import { HumanMove } from './body/humanMove';
import { PACE_TUNING } from './body/pace';
import { Shell, shortNumber, stateFrom, timeText, RARITY_COLOURS, type Gear } from './shell/progress';
import { chooseSlot, chosenSlot, clearAll as clearSaves, loadSaveFile, saveFileText, slotKey } from './shell/profile';
import { themeOf, type Theme } from './shell/theme';

/** A variable's starting value: its value, or a new random number between its min and max. */
export function startValue(v: VarDef): VarDef['value'] {
  if (Array.isArray(v.value)) return v.value.slice(); // (a list: its own copy, so a play never changes the starting one)
  if (v.random) {
    const lo = Math.min(v.random.min, v.random.max), hi = Math.max(v.random.min, v.random.max);
    if (v.random.whole) { const a = Math.ceil(lo), b = Math.floor(hi); return b < a ? a : a + Math.floor(Math.random() * (b - a + 1)); }
    return lo + Math.random() * (hi - lo);
  }
  return v.value;
}

/** Every variable of a list, started. */
export function startVars(list: VarDef[] | undefined): Record<string, any> {
  const out: Record<string, any> = {};
  for (const v of list ?? []) if (v.name.trim()) out[v.name.trim()] = startValue(v);
  return out;
}
import { eventToCode, liveActions, secondsRange } from './blocks';
import { gmlFunctions, GML_ALL } from './gml/functions';
import { gmlScriptToJs } from './gml/script';
import { behaviourEvents } from './behaviours';
import { mechanicEvents } from './mechanics/uses';
import type { LiveModels, LiveDraw, Cell } from './live3d';
import { loadingFor, drawLoadingScreen, type LoadingFull } from './loadingScreen';
import { clampView, nodeView } from './views';
import { modelBytes } from './modelBytes';
import { Masks } from './collision';
import { TurnBattle } from './turnBattle';
import { makeWorld, physicsOf, type BodyOptions, type PhysicsWorld, type ShapeSpec } from './physics';
// 📍 pivots, points, riding on a point, joints (points.ts)
import { drawOrder, drawPointMarks, faceFront, joinOn, leadsTo, pivotOf, placeFor, placeRider, pointAt as pointOn, rideOn, turnArt, updateAttachments, type AttachAt, type AttachOptions, type Joint, type JoinOptions } from './points';
import { artFacingOf } from './emojiFacing';
import { allIds, codeName, idBase } from './names';
import { BODY_CONTROL_LIST, PLAIN_CONTROL_KEYS, bodyControl, clampControl, controlName, savedBodyControl } from './ccbsControls';
import { applyAlways, applyStartRules } from './varRules';
import { isNothing, lootList, pickLoot, scatterOffsets } from './loot';
import { DayNight } from './dayNight';
import { Progression, parseMilestones, type ProgressStorage } from './progression';
import { convertRounded, systemOf, weatherUnitVars, type UnitSystem } from './units';
import { WeatherFx, askWeather, pretendNow, weatherVars, type WeatherKind, type WeatherWhere } from './weather';

/** 🏷️ (what a node is, in code: Rock in [Rock, Pebble] knows its name by this) */
export const NODE = Symbol('node');
/** A node or nodes: a name ("Rock", "Rock, Pebble"), a node (Rock), a copy, or a list ([Rock, Pebble]). */
export type Names = string | unknown;
/** GameMaker's vk_ keys, as names (keyboard_check(vk_left)). */
/**
 * 🌊 1D gradient noise (Perlin's, in one dimension): -1..1, smooth, the same for the same t. A lattice of random
 * slopes (hashed from the whole number), eased between with Perlin's fade curve.
 */
export function noise1(t: number): number {
  const i = Math.floor(t), f = t - i;
  const g = (n: number) => { let h = (n | 0) * 374761393; h = (h ^ (h >>> 13)) * 1274126177; h ^= h >>> 16; return ((h & 0xffff) / 0x8000) - 1; };
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return Math.max(-1, Math.min(1, (g(i) * f * (1 - u) + g(i + 1) * (f - 1) * u) * 2));
}
/** (a stick at rest: what a playable copy not controlled reads) */
const NO_STICK = Object.freeze({ x: 0, y: 0 });
/** 👆 A finger (or the mouse) on the game: the node it's on, where it began and is (room px; screen px), and when. */
interface Finger { id: number; inst: GameInstance | null; x0: number; y0: number; x: number; y: number; cx: number; cy: number; cx0: number; cy0: number; t0: number; moved: boolean; dragging: boolean; fired: Set<object>; trail: { sx: number; sy: number; t: number }[]; lx: number; ly: number; mx?: number; my?: number;
  /** 📌 the same on the screen's own frame (where screen-pinned nodes are): now, as it went down, last frame, its move this frame */
  hx: number; hy: number; hx0: number; hy0: number; hlx: number; hly: number; hmx?: number; hmy?: number }
/** (a touch event waiting to ring: on a node, or the screen's) */
interface TouchQ { inst: GameInstance | null; type: string; param?: string; finger?: Finger }
/** 🕹 A joystick piece's stick: 'left', 'right' or its own name. */
const stickName = (n: UiNode) => (n.stick?.name ?? '').trim() || 'left';
/** (events a copy not controlled doesn't run: the player's input always, and when it stands idle the rest) */
const INPUT_EVENTS = new Set(['keyPress', 'keyHold', 'keyRelease', 'actionPress', 'actionHold', 'actionRelease', 'tapScreen', 'swipe']);
const IDLE_SKIPS = new Set([...INPUT_EVENTS, 'step', 'timer', 'atTime', 'alarm', 'stateStep']);
/** ❤️ After a life is lost (the Change lives block), how long no other is (seconds of the game's time). */
const LIFE_GRACE = 1;
/** 🏆 GameMaker's built-in score, lives and health, as bare words in code: the game's own. */
const GAME_WORDS = new Set(['score', 'lives', 'health']);
const GML_KEYS: Record<string, string> = {
  vk_left: 'Left', vk_right: 'Right', vk_up: 'Up', vk_down: 'Down', vk_space: 'Space', vk_enter: 'Enter', vk_shift: 'Shift',
  vk_control: 'Control', vk_alt: 'Alt', vk_escape: 'Escape', vk_tab: 'Tab', vk_backspace: 'Backspace',
};
/** GameMaker's own words for a copy's built-in values, as bare names (x += 4; image_angle = direction). */
/** 🎮 An event as it runs: its Custom code blocks written in GML (args.lang 'gml') read into the runtime's JavaScript
 *  (gml/script.ts), the game's own names matched (obj_enemy → Enemy). Other events as they are. */
function gmlInEvent(def: EventDef, project: Project): EventDef {
  if (!def.actions?.some((a) => a.block === 'code' && a.args?.lang === 'gml')) return def;
  return { ...def, actions: def.actions.map((a) => (a.block === 'code' && a.args?.lang === 'gml' ? { ...a, args: { ...a.args, code: gmlScriptToJs(String(a.args.code ?? ''), { project }).js, lang: 'js' } } : a)) };
}
const GML_SELF: Record<string, string> = {
  x: 'x', y: 'y', speed: 'speed', direction: 'direction', hspeed: 'hspeed', vspeed: 'vspeed', gravity: 'gravity',
  image_angle: 'angle', image_alpha: 'alpha', visible: 'visible', image_index: 'imageIndex', image_speed: 'imageSpeed',
  xprevious: 'xprevious', yprevious: 'yprevious', id: 'tag', object_index: 'name',
};
/** (the variables' names made into properties of every copy: self.range is self.vars.range) */
const accessorsMade = new Set<string>();
function varAccessor(inst: object, n: string) {
  if (accessorsMade.has(n) || n in inst) return;
  accessorsMade.add(n);
  Object.defineProperty(GameInstance.prototype, n, {
    get(this: { vars: Record<string, unknown> }) { return this.vars[n]; },
    set(this: { vars: Record<string, unknown> }, v: unknown) { this.vars[n] = v; },
    configurable: true,
  });
}

/** A compiled event: the code from the blocks, turned into a real function. */
type EventFn = (self: GameInstance, game: Game, other: GameInstance | null) => void;

interface CompiledEvent {
  def: EventDef;
  fn: EventFn | null;
  key: string; // used to report errors only once
  /** 📍 where its blocks are, so the editor's 🐞 Output can take you there (the node it's written on, not a child's). */
  where: LogWhere;
}

/**
 * 📍 Where an error came from: the node whose events (or 🧲 behaviours, 🧩 mechanics) hold it, and the event's place
 * in that node's events. The editor's 🐞 Output turns it into "📍 Go to error".
 */
export interface LogWhere {
  node: string;
  /** (its index in the node's own events; left out for a behaviour's or a mechanic's) */
  event?: number;
  part: 'event' | 'behaviour' | 'mechanic';
}

/** One live thing in the running game. In your block code this is `self` (or `other`). */
/** 🎮 A controller's buttons in the browser's standard layout, by their place (Xbox names; on PlayStation A = ✕, B = ○, X = □, Y = △). */
export const PAD_BUTTONS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'LS', 'RS', 'Up', 'Down', 'Left', 'Right'];

/**
 * ⌨ A key's name as the browser has it: 'W' → 'w', 'Space' → ' ', 'Up' → 'ArrowUp', 'Esc' → 'Escape'…
 * (GameMaker's vk_ names too: vk_up, vk_space, vk_enter, vk_shift…)
 */
export function keyCode(name: string): string {
  const n = String(name ?? '').trim().replace(/^vk_/i, '');
  // (🎮 'pad a' → 'Pad A')
  const pad = /^pad\s*(\w+)$/i.exec(n);
  if (pad) { const b = PAD_BUTTONS.find((x) => x.toLowerCase() === pad[1].toLowerCase()); if (b) return `Pad ${b}`; }
  if (n.length === 1) return n.toLowerCase();
  const k = n.toLowerCase();
  const named: Record<string, string> = {
    space: ' ', spacebar: ' ', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
    arrowup: 'ArrowUp', arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight',
    enter: 'Enter', return: 'Enter', shift: 'Shift', control: 'Control', ctrl: 'Control', alt: 'Alt', tab: 'Tab',
    esc: 'Escape', escape: 'Escape', backspace: 'Backspace', delete: 'Delete',
  };
  return named[k] ?? n;
}

/** A place two things can be measured between: a copy (its middle), the finger, or a point. */
export type Spot = { cx: number; cy: number } | { x: number; y: number };

export class GameInstance {
  x: number;
  y: number;
  w: number;
  h: number;
  hspeed = 0;
  vspeed = 0;
  gravity = 0;
  /** Like GameMaker's image_angle: how the sprite is DRAWN (degrees, 0 = right, 90 = up). */
  get angle() { return this.angleUsed ? this._angle : this.artFacing; }
  set angle(a: number) { this._angle = a; this.angleUsed = true; }
  private _angle = 0;
  /** True once anything sets the angle (only then do we turn the art to match). */
  angleUsed = false;
  /** Mirror the art top-to-bottom (like GameMaker image_yscale = -1). Keeps side-view art upright. */
  flipY = false;
  /** Mirror the art left-to-right (like GameMaker image_xscale = -1). */
  flipX = false;
  // ---- Sprite-sheet animation (like GameMaker sprite_index / image_index / image_speed) ----
  /** Name of the animation playing (sheet sprites only), e.g. "walk". */
  anim = '';
  /** Which frame is showing (can be fractional while animating). */
  imageIndex = 0;
  /** Frames to advance per game frame at 60fps, like GameMaker's image_speed. 0 = paused. */
  imageSpeed = 0;
  /** Like GameMaker: where this was at the start of the frame. */
  xprevious = 0;
  yprevious = 0;
  /** How far it moved during the last full frame (any kind of movement). */
  private lastDx = 0;
  private lastDy = 0;
  /** Remembers the direction while speed is 0 (so it isn't lost when stopped). */
  private _dir = 0;
  color: string;
  emoji: string;
  visible = true;
  /** Your own variables: self.vars.hp, self.vars.ammo ... */
  vars: Record<string, any> = {};
  alive = true;
  /** 🏷️ Its ID in code (Ship1, Player_Ship1): a placed copy's from the room, a made one's its node's name + #. */
  tag = '';
  /** 🎮 Is the player controlling it now? */
  get isControlled() { return this.game.isControlled(this); }
  /** 🎮 Hand the player's control to it. */
  takeControl() { return this.game.takeControl(this); }

  // Engine bookkeeping
  timers = new Map<CompiledEvent, number>();
  /** (⏱ the wait each Every … seconds event picked: a random one for a range) */
  timerWaits = new Map<CompiledEvent, number>();
  /** 🧊 Its height off the floor (3D rooms), how fast it's going up, and how hard it's pulled down (an object that "Stops at solid tiles": 0.6 when left out). */
  z = 0;
  zspeed = 0;
  zgravity: number | null = null;
  /**
   * 🎱 ITS PHYSICS BODY (self.makeBody): what it was made with, and where the world last put it -- so a change made by
   * your blocks since (a jump, a new speed, a drag) is handed to the world before it steps. null: it has none.
   */
  phys: { opts: BodyOptions; kind: 'falls' | 'fixed' | 'moved'; w: number; h: number; x: number; y: number; a: number; vx: number; vy: number } | null = null;
  /**
   * 🎱 Give it a physics body (⚙️ Game › 🎱 Physics: the game's engine): kind 'falls' (falls, bounces, rolls: a
   * ball), 'fixed' (a wall, a peg, a ramp) or 'moved' (moved only by you -- dragged, gliding -- and pushing what it
   * meets); shape 'round', 'box', 'cup' (open at its top) or 'path' (a track along the room path `path`); bounce,
   * friction, weight, gravity (its share), size, wall (a cup's, px), thick (a track's, px), spins. False if it can't
   * (a 3D room, or the game's most bodies reached).
   */
  makeBody(opts: BodyOptions = {}): boolean { return this.game.addBody(this, opts); }
  /** 🎱 Take its body away (it moves by its own speeds again). */
  dropBody() { this.game.dropBodyOf(this); }
  /** 🎱 Has it a physics body? */
  get hasBody() { return !!this.phys; }
  /** 🎱 Change its body's bounce, friction, weight or gravity (its share of the game's): self.setBody({ bounce: 0.8 }). */
  setBody(opts: BodyOptions) { this.game.tuneBody(this, opts); }
  /** 🎱 A body resting (asleep: not worked out until something touches it). */
  get resting() { return this.game.bodyResting(this); }
  /** 💨 Add to its speed (px a frame): a kick, a flick. A body is pushed. */
  push(dx: unknown = 0, dy: unknown = 0) { this.hspeed += Number(dx) || 0; this.vspeed += Number(dy) || 0; }
  /** 💨 Push it toward a thing or a point (or away, with a power under 0). */
  pushToward(what: unknown, power: unknown = 2) {
    const s = this.game.spotOf(what, this);
    if (!s) return;
    const dx = s.x - this.cx, dy = s.y - this.cy, d = Math.hypot(dx, dy) || 1, p = Number(power) || 0;
    this.push(dx / d * p, dy / d * p);
  }
  /** 👥 How many of a node (or "Ball, Marble") touch it now. */
  countTouching(what: unknown): number {
    let n = 0;
    for (const o of this.game.all(what as Names)) if (o !== this && this.touches(o)) n++;
    return n;
  }
  /** 🧊 Jump (3D rooms): up at this speed, if it's standing on something. */
  jump(power = 8) { if (this.onGround) { this.zspeed = Number(power) || 8; this.onGround = false; } }
  /** 🧱 Stopped by solid tiles this frame (its object "Stops at solid tiles"): standing on one, under one, at a wall. */
  onGround = false;
  onCeiling = false;
  onWall = false;
  /** 🤝 What each "When it starts / stops touching …" event saw it touch last frame. */
  touchingBy = new Map<CompiledEvent, Map<number, GameInstance>>();
  /** ⏰ Its ten alarms: seconds left (-1 off). "When alarm N rings" runs once as one reaches 0. */
  alarms: number[] = new Array(10).fill(-1);
  /** 🔀 Its state (a state machine's: 'idle', 'attack'...) and how long it's been in it (seconds). game.setState changes it. */
  state = '';
  stateTime = 0;
  /** Seconds since it was made (for "Once, … seconds after it's made"). */
  age = 0;
  /** ⏰ Set alarm n (0-9) to ring in this many seconds. */
  setAlarm(n: number, seconds: number) { const i = Math.max(0, Math.min(9, Math.floor(n) || 0)); this.alarms[i] = Math.max(0, Number(seconds) || 0); }
  /** ⏰ Stop alarm n from ringing. */
  cancelAlarm(n: number) { const i = Math.max(0, Math.min(9, Math.floor(n) || 0)); this.alarms[i] = -1; }
  /** 🛤 The path it's following (followPath), and how far along it is. */
  path: { name: string; pts: { x: number; y: number }[]; len: number[]; total: number; d: number; speed: number; mode: 'once' | 'loop' | 'back'; dir: 1 | -1 } | null = null;
  /**
   * 🛤 Follow one of this room's paths (its middle on the line): speed in pixels a frame (as hspeed), mode 'once'
   * (stops at its end), 'loop' (round again) or 'back' (back and forth). "When a path ends" runs at each end.
   */
  followPath(name: string, speed = 2, mode: 'once' | 'loop' | 'back' = 'once') {
    const def = this.game.pathNamed(name);
    if (!def || def.points.length < 2) { this.game.warnOnce(`No path called "${name}" with two points or more in this room (🛤 Path tool).`); return; }
    const pts = def.closed ? [...def.points, def.points[0]] : def.points.slice();
    const len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    this.path = { name: def.name, pts, len, total: len[len.length - 1], d: 0, speed: Number(speed) || 0, mode: def.closed && mode === 'once' ? 'loop' : mode, dir: 1 };
    this.hspeed = this.vspeed = 0;
    this.pathPlace();
  }
  /** 🛤 Stop following its path (it stays where it is). */
  stopPath() { this.path = null; }
  /** (its middle at its distance along its path) */
  pathPlace() {
    const p = this.path!;
    let i = 1;
    while (i < p.len.length - 1 && p.len[i] < p.d) i++;
    const a = p.pts[i - 1], b = p.pts[i], seg = p.len[i] - p.len[i - 1] || 1, t = Math.max(0, Math.min(1, (p.d - p.len[i - 1]) / seg));
    this.x = a.x + (b.x - a.x) * t - this.w / 2;
    this.y = a.y + (b.y - a.y) * t - this.h / 2;
  }
  /** ✨ A burst of particles from its middle ('sparks', 'smoke', 'confetti', 'hearts'… or any emoji). */
  burst(kind = 'sparks', count?: number, colour?: string) { this.game.burst(kind, this.cx, this.cy, count, colour); }
  /** ⏰ Seconds left on alarm n (-1 off). */
  alarmLeft(n: number) { return this.alarms[Math.max(0, Math.min(9, Math.floor(n) || 0))]; }
  wasOnScreen = true;
  flashUntil = 0;

  // 🔲 GRIDS (grids.ts)
  /** Its grid, if it's a board. */
  grid: GridBoard<GameInstance> | null = null;
  /** Where it sits on a grid, if it's a piece on one. */
  onGrid: PieceSpot<GameInstance> | null = null;
  /** (being dragged by a finger: a 🔲 board's piece, or ✋ Draggable's -- self.dragging in code) */
  dragging = false;
  /** Its column and row on its grid (-1: not on one). */
  get gridCol() { return this.onGrid?.col ?? -1; }
  get gridRow() { return this.onGrid?.row ?? -1; }
  /** Its shape on its grid, as text ("XX/X.") -- '' when it isn't on one. */
  get gridShape() { return this.onGrid?.shape.text ?? ''; }
  /** The board it's on (null: none). */
  get board() { return this.onGrid?.board.owner ?? null; }
  /** The pieces touching it side by side on its grid: [{ piece, sides, edges }]. */
  get neighbours() { return this.onGrid ? this.onGrid.board.neighbours(this) : []; }
  /** Move it to a cell of its grid (or of another board), if its shape fits there. */
  placeAt(col: number, row: number, board?: GameInstance | string | null) { return this.game.placeOnGrid(this, board ?? this.board, col, row); }
  /** Turn it on its grid a quarter clockwise (-1 back), if it fits turned. */
  turnOnGrid(turns = 1) { return this.game.turnPiece(this, turns); }

  constructor(
    public readonly id: number,
    public readonly obj: ObjectDef,
    x: number,
    y: number,
    private game: Game,
  ) {
    this.x = x;
    this.y = y;
    this.xprevious = x;
    this.yprevious = y;
    this.w = obj.sprite.w;
    this.h = obj.sprite.h;
    this.color = obj.sprite.color;
    this.emoji = obj.sprite.emoji ?? '';
    // Sheet sprites start on their first animation, playing at the sheet's speed.
    const sheet = obj.sprite.shape === 'sheet' ? obj.sprite.sheet : undefined;
    if (sheet && sheet.anims.length) {
      this.anim = sheet.anims[0].name;
      this.imageSpeed = sheet.anims[0].frames > 1 ? sheet.fps / 60 : 0;
    }
    // Its own variables, at their starting values (a random one rolled for this copy).
    this.vars = startVars(obj.vars);
    // (a 💾 saved variable starts at the value it had last play)
    const keptVars = game.savedVarsOf(obj);
    Object.assign(this.vars, keptVars);
    // 📈 / ƒ a variable that is worked out (a % of another node's, a formula)
    if (obj.vars?.some((v) => v.pct || v.formula)) applyStartRules(this, obj, game, keptVars);
    this.layer = obj.layer ?? 0;
    // 🔲 a board: its grid, and its size the grid's
    if (obj.grid) { this.grid = new GridBoard<GameInstance>(obj.grid); this.grid.owner = this; this.w = this.grid.cols * this.grid.cell; this.h = this.grid.rows * this.grid.cell; }
    // Live 3D models start on "automatic" (walk when moving, stand when still), playing.
    if (obj.sprite.shape === 'model') this.imageSpeed = 1;
  }

  /**
   * Which way THIS copy's art faces (degrees: 0 right, 90 up, 180 left), when it differs from its object's "Art faces"
   * -- e.g. an emoji changed by code (self.emoji = '🐞'; self.facing = 135), so it still turns to where it goes.
   */
  facing: number | undefined = undefined;

  /** 🧍 How much of its idle motion shows: 1 standing still, easing to 0 as it moves. */
  idleW = 0;

  /** Which layer it's drawn on (starts as its object's): higher is on top. self.layer = 5 moves it. */
  layer = 0;

  /** How solid it's drawn: 1 solid, 0 gone (self.alpha = 0.5: half see-through). */
  alpha = 1;

  /**
   * ✨ How it LOOKS this frame, on top of where it is -- drawn only: where it touches, collides, is tapped and snaps
   * stays where it is (the ✨ Looks & effects behaviours: bob, pulse, shake, flash, tween). Each frame starts it at
   * nothing again (beginFrame), and what changes it ADDS to it, every frame -- so several stack, in any order:
   *   x, y    a shift (px)                            self.look.y += 4
   *   sx, sy  a stretch (1: its own size)             self.look.sx *= 1.1
   *   turn    degrees, counter-clockwise as angle     self.look.turn += 10
   *           (the stretch and the turn round its 📍 pivot)
   *   alpha   a share of its own alpha                self.look.alpha *= 0.5
   *   tint    a colour laid over its picture, and tintK how much of it (0 none .. 1 all of it)
   */
  look = { x: 0, y: 0, sx: 1, sy: 1, turn: 0, alpha: 1, tint: '', tintK: 0 };
  /**
   * ✨ Seconds its picture fades out for once it's destroyed -- drawn only: the copy itself is gone from the game at
   * once (no events, nothing touches it, it isn't counted). 0: gone at once.
   */
  fadeOut = 0;

  // 🎞 GLIDES: a number moved smoothly to a value over some seconds (self.glideTo({ x: 300, alpha: 0 }, 1, 'smooth'))
  private glides: { key: 'x' | 'y' | 'w' | 'h' | 'alpha' | 'angle'; from: number; to: number; t: number; dur: number; ease: string }[] = [];
  /** Glide to these values over `seconds`: 'smooth' (eases in and out), 'out' (fast then slows), 'in', 'bounce', 'linear'. */
  glideTo(to: { x?: number; y?: number; w?: number; h?: number; alpha?: number; angle?: number }, seconds = 1, ease = 'smooth') {
    for (const key of ['x', 'y', 'w', 'h', 'alpha', 'angle'] as const) {
      const v = to[key];
      if (v === undefined || !Number.isFinite(Number(v))) continue;
      this.glides = this.glides.filter((g) => g.key !== key);
      if (key === 'angle') this.angleUsed = true;
      this.glides.push({ key, from: this[key], to: Number(v), t: 0, dur: Math.max(0.001, Number(seconds) || 0), ease });
    }
  }
  /** Whether it's gliding (any of its numbers still on the way). */
  get gliding() { return this.glides.length > 0; }
  /** (each frame: its glides move on) */
  stepGlides(dt: number) {
    this.stepLunge(dt);
    if (!this.glides.length) return;
    for (const g of this.glides) {
      g.t = Math.min(g.dur, g.t + dt);
      const k = easeOf(g.ease, g.t / g.dur);
      const v = g.from + (g.to - g.from) * k;
      if (g.key === 'w' || g.key === 'h') {
        // (it grows about its middle)
        const was = this[g.key];
        if (g.key === 'w') this.x -= (v - was) / 2; else this.y -= (v - was) / 2;
      }
      this[g.key] = v;
    }
    this.glides = this.glides.filter((g) => g.t < g.dur);
  }

  // ⚔️ TURN BATTLES (turnBattle.ts; the game's startBattle / endTurn / pickUnit)
  /** ⚔️ Is it this copy's turn in the turn battle? */
  get myTurn() { return this.game.battle?.current === this && !this.game.turnDone; }
  private lungeNow: { x: number; y: number; dx: number; dy: number; t: number; dur: number; hit: (() => void) | null } | null = null;
  /**
   * ⚔️ A lunge at a thing: out most of the way to it and back in `seconds`; `hit` runs at its furthest (the blow
   * landing). Its place is its own again after.
   */
  lunge(target: unknown, seconds: unknown = 0.4, hit: (() => void) | null = null) {
    const t = this.game.spotOf(target, this);
    if (this.lungeNow) { this.x = this.lungeNow.x; this.y = this.lungeNow.y; this.lungeNow.hit?.(); }
    if (!t) { hit?.(); this.lungeNow = null; return; }
    const reach = Math.max(0, Math.hypot(t.x - this.cx, t.y - this.cy) - (this.w + (target instanceof GameInstance ? target.w : 0)) / 2);
    const d = Math.hypot(t.x - this.cx, t.y - this.cy) || 1;
    this.lungeNow = { x: this.x, y: this.y, dx: (t.x - this.cx) / d * reach, dy: (t.y - this.cy) / d * reach, t: 0, dur: Math.max(0.05, Number(seconds) || 0.4), hit };
  }
  private stepLunge(dt: number) {
    const l = this.lungeNow;
    if (!l) return;
    const was = l.t;
    l.t = Math.min(l.dur, l.t + dt);
    const k = Math.sin(Math.PI * l.t / l.dur);
    this.x = l.x + l.dx * k; this.y = l.y + l.dy * k;
    if (was < l.dur / 2 && l.t >= l.dur / 2 && l.hit) { const h = l.hit; l.hit = null; h(); }
    if (l.t >= l.dur) { this.x = l.x; this.y = l.y; this.lungeNow = null; }
  }
  /**
   * ⚔️ Strike a thing for `amount` (taken off its hp): by a lunge at it (`how` 'lunge', the blow landing at its
   * furthest), a shot flying to it ('shoot': `shot` an emoji), or at once ('now'). The number pops up over it and it
   * flashes. Its ❤️ Health behaviour (if it has one) does the rest -- its bar, what happens at 0.
   */
  strike(target: unknown, amount: unknown = 1, how: 'lunge' | 'shoot' | 'now' = 'lunge', shot = '✨') {
    const t = target instanceof GameInstance ? target : null;
    if (!t || !t.alive) return;
    const n = Math.max(0, Math.round((Number(amount) || 0) * 10) / 10);
    const land = () => { if (!t.alive) return; const hp = Number(t.vars.hp); t.vars.hp = Math.max(0, Math.round(((Number.isFinite(hp) ? hp : 0) - n) * 10) / 10); t.flash(0.25); this.game.pop(`-${n}`, t.cx, t.y - 6, '#ff6b6b'); };
    if (how === 'now') land();
    else if (how === 'shoot') this.game.flyShot(shot, this.cx, this.cy, t, 0.35, land);
    else this.lunge(t, 0.4, land);
  }
  /** 💚 Heal a thing by `amount` (onto its hp, never past its hpMax when it has one). */
  heal(target: unknown, amount: unknown = 1) {
    const t = target instanceof GameInstance ? target : null;
    if (!t || !t.alive) return;
    const n = Math.max(0, Number(amount) || 0), hp = Number(t.vars.hp) || 0, most = Number(t.vars.hpMax);
    t.vars.hp = Math.round((Number.isFinite(most) && most > 0 ? Math.min(most, hp + n) : hp + n) * 10) / 10;
    this.game.pop(`+${Math.round(n * 10) / 10}`, t.cx, t.y - 6, '#5bd47a');
  }

  // 👣 WALKING BY ITS OWN LEGS: a live 3D model's stride (its legs and its size) × its steps a second -- its feet never slide.
  /** Walking or running this frame (the "Walk…" blocks set it; '' : its animation goes by its speed). */
  gait: '' | 'walk' | 'run' = '';
  /** How fast it walks by its own legs, pixels a frame (at 60 a second) -- 2 for anything without legs to go by. */
  get walkSpeed() { return this.game.walkSpeedOf(this, false); }
  /** How fast it runs by its own legs, pixels a frame. */
  get runSpeed() { return this.game.walkSpeedOf(this, true); }
  /** Walk (or run) toward the nearest of an object, at its own pace. */
  walkToward(name: string, how: 'walk' | 'run' = 'walk') {
    this.gait = how;
    const t = this.game.nearest(name, this);
    if (t) this.moveToward(t.cx, t.cy, this.game.walkSpeedOf(this, how === 'run') * this.game.dt * 60);
  }
  /** Walk (or run) toward a point, at its own pace. */
  walkTo(x: number, y: number, how: 'walk' | 'run' = 'walk') {
    this.gait = how;
    this.moveToward(x, y, this.game.walkSpeedOf(this, how === 'run') * this.game.dt * 60);
  }
  /** Walk (or run) a way: degrees, 0 right, 90 up (GameMaker's), at its own pace. */
  walkDir(deg: number, how: 'walk' | 'run' = 'walk') {
    this.gait = how;
    const s = this.game.walkSpeedOf(this, how === 'run') * this.game.dt * 60, r = (deg * Math.PI) / 180;
    this.x += Math.cos(r) * s; this.y -= Math.sin(r) * s;
  }
  /** Walk (or run) by the joystick or arrow keys, at its own pace (sets its speed: walls and solid tiles stop it). */
  walkJoystick(how: 'walk' | 'run' = 'walk', sideOnly = false) {
    this.gait = how;
    const s = this.game.walkSpeedOf(this, how === 'run');
    this.hspeed = this.game.joy.x * s;
    if (!sideOnly) this.vspeed = this.game.joy.y * s;
  }

  // 🐜 A BUG'S MOUTH (a live 3D insect or spider: its jaws, by its rig): self.jaws = 0..1 holds them open,
  // self.bite() snaps them once, self.feeding = true works them in small strokes.
  jaws = 0;
  feeding = false;
  /** (when it last bit: game time, and how many bites -- each bite its own) */
  biteAt = -1e9;
  bites = 0;
  /** Open the jaws wide and snap them shut (one bite). */
  bite() { this.biteAt = this.game.time; this.bites++; }

  /** A live Character Builder character: her belly 0-200 % (the builder's BELLY slider). */
  setBelly(percent: number) {
    const v = Math.max(0, Math.min(200, Math.round(Number(percent) || 0)));
    this.bellyNow = v;
    this.bellyChanged = true;
    // (the builder's body as a PLAIN model: the same belly, by its own shape keys -- this copy's look)
    if (this.plainShapes({ belly: v })) return;
    this.ccbs({ belly: v });
  }
  /** ...her bust size, -100..100. */
  setBust(size: number) {
    const v = Math.max(-100, Math.min(100, Math.round(Number(size) || 0)));
    this.bustNow = v;
    if (this.plainShapes({ bust: v })) return;
    this.ccbs({ bust: v });
  }
  /**
   * A plain live model's own look for THIS copy (its belly, bust): what's drawn. The builder's body as a plain model
   * has the belly's and bust's shape keys; another model without them just stays as it is. false: not a plain model.
   */
  private plainShapes(ch: { belly?: number; bust?: number; body?: Record<string, number>; pregnant?: boolean; kickTouch?: boolean; kickMood?: 'auto' | 'relaxed' | 'balanced' | 'busy'; liveBody?: boolean }): boolean {
    const look = this.obj.sprite.model;
    if (!look || look.ccbs || this.obj.sprite.shape !== 'model') return false;
    const was = this.ownLook ?? look;
    this.ownLook = { ...was, ...ch, ...(ch.body ? { body: { ...(was.body ?? {}), ...ch.body } } : {}) };
    return true;
  }
  /** This copy's own look, once a block has changed it (a plain model's belly...). */
  ownLook: import('./types').ModelLook | null = null;
  /** ...pregnant or not. */
  setPregnant(on: boolean) {
    // (the builder's body as a plain model: its 🫀 live body is told -- no kicks while she isn't)
    if (this.plainShapes({ pregnant: !!on })) return;
    this.ccbs({ pregnant: !!on });
  }
  /**
   * 🫀 How many of her baby's kicks show on her belly now (0-3): a live character's, or a plain body's with Live body
   * on (`self.kicks > 0`). Kept up by the game each frame.
   */
  kicks = 0;
  /** ...how many kicks began since the last frame (rings "when her baby kicks"). */
  kicked = 0;
  /** ✋ How many of her hands are on her belly at a kick now (0-2): a plain body's with Live body on. */
  handsOnBelly = 0;
  /**
   * 🫀 Her live body runs (the builder's body as a plain 3D model): her baby's kicks on her belly. Starts as its look's
   * Live body says; a block or `self.liveBody = true / false` turns it on or off for this copy. It runs only while the
   * game plays, and is let go the moment it is turned off, the copy is destroyed or the game stops.
   */
  get liveBody(): boolean { return !!(this.ownLook ?? this.obj.sprite.model)?.liveBody; }
  set liveBody(on: boolean) { this.setLiveBody(on); }
  /** ...the 🫀 live body block's (`self.setLiveBody(true)`, as `self.liveBody = true`). */
  setLiveBody(on: boolean) {
    if (!!on === this.liveBody) return;
    if (this.plainShapes({ liveBody: !!on || undefined })) return;
    if (on) this.game.warnOnce('🫀 liveBody: only the Character Builder\'s body as a plain 3D model has a live body (a live Character Builder character runs its own)');
  }
  /** ✋ Whether her hand goes to a kick (on unless set false), and how often: 'auto' (by what she's doing), 'relaxed'
   *  (every kick), 'balanced' (half), 'busy' (30 %). */
  get kickTouch(): boolean { return (this.ownLook ?? this.obj.sprite.model)?.kickTouch !== false; }
  set kickTouch(on: boolean) { this.plainShapes({ kickTouch: !!on }); }
  get kickMood(): string { return (this.ownLook ?? this.obj.sprite.model)?.kickMood ?? 'auto'; }
  set kickMood(mood: string) {
    const m = String(mood ?? '').toLowerCase().trim();
    if (m !== 'auto' && m !== 'relaxed' && m !== 'balanced' && m !== 'busy') { this.game.warnOnce(`kickMood: "${mood}" isn't a mood (auto, relaxed, balanced or busy)`); return; }
    this.plainShapes({ kickMood: m });
  }
  /** ...wear a Character Builder outfit by its name ('her own': her saved clothes again). */
  wearOutfit(name: string) { this.ccbs({ outfit: String(name ?? '') }); }
  /** ...her belly now, 0-200 % (as set on her object, then by blocks). */
  get belly(): number {
    if (this.bellyNow === null) {
      const c = this.obj.sprite.model?.ccbs;
      const saved = (c?.book as { characters?: { name: string; body?: { bump?: number } }[] } | undefined)?.characters?.find((x) => x.name === c?.name)?.body;
      // (a plain model: its own Belly slider's, 100 % its file as made)
      this.bellyNow = c ? (c.belly ?? saved?.bump ?? 0) : (this.obj.sprite.model?.belly ?? 100);
    }
    return this.bellyNow;
  }
  /** (code can set it too: Char1.belly = 0, self.belly += 1 -- as the Set belly block does) */
  set belly(v: number) { this.setBelly(v); }
  /** ...her bust size now, -100..100 (as set on her object, then by blocks): {Char1.bust} in a text. */
  get bust(): number {
    if (this.bustNow === null) {
      const c = this.obj.sprite.model?.ccbs;
      const saved = (c?.book as { characters?: { name: string; body?: { bust?: number } }[] } | undefined)?.characters?.find((x) => x.name === c?.name)?.body;
      this.bustNow = c ? (c.bust ?? saved?.bust ?? 0) : (this.obj.sprite.model?.bust ?? 0);
    }
    return this.bustNow;
  }
  set bust(v: number) { this.setBust(v); }
  /**
   * 🧍 HER BODY CONTROLS, the Character Builder's own (src/ccbsBody.ts: bellyWidth, breastDroop, height, milk… in its
   * units): `self.body.bellyWidth` reads one, `self.body.bellyWidth = 10` sets it, as the Set body block does. A live
   * character takes every control; the builder's body as a plain model, the ones that are shapes in its file.
   * (Joshua, 2026-12-02: "adding sliders and ability to add in code all the different parameters")
   */
  get body(): Record<string, number> {
    if (!this.bodyProxy) {
      const me = this;
      this.bodyProxy = new Proxy({}, {
        get: (_t, k) => (typeof k === 'string' ? me.bodyControl(k) : undefined),
        set: (_t, k, v) => { if (typeof k === 'string') me.setBodyControl(k, v as number); return true; },
        has: (_t, k) => typeof k === 'string' && !!bodyControl(k),
        ownKeys: () => BODY_CONTROL_LIST.map((c) => c.key),
        getOwnPropertyDescriptor: (_t, k) => (typeof k === 'string' && bodyControl(k) ? { enumerable: true, configurable: true, value: me.bodyControl(k) } : undefined),
      }) as Record<string, number>;
    }
    return this.bodyProxy;
  }
  private bodyProxy: Record<string, number> | null = null;
  /**
   * 🩺 ITS BODY STATS (body/bodyStats.ts: Galaxy Defenders' human body as numbers): heart rate, breathing, speed,
   * health, water, food, stamina, energy, bathroom, fear, adrenaline, mood, temperature, effort -- `self.vitals.heart`
   * in code, {Player.vitals.stamina} in a UI text. Made the first time it's asked for; the 🩺 Body stats behaviour sets
   * it up and steps it every frame (without one, its numbers stay as they started).
   */
  get vitals(): BodyStats { return this.bodyStats ??= new BodyStats(this.bodySubject()); }
  private bodyStats: BodyStats | null = null;
  /** (what its body stats read about it, live: where it is, how tall, a man's or a woman's body, her belly, pregnant) */
  private bodySubject(): BodySubject {
    const me = this;
    return {
      get cx() { return me.cx; }, get cy() { return me.cy; }, get z() { return me.z; }, get h() { return me.h; },
      get male() { return me.maleBody; }, get belly() { return me.belly; }, get pregnant() { return me.pregnantNow; },
      get saved() { return me.savedBody(); }, get dt() { return me.game.dt; },
    };
  }
  /**
   * 🧍 ITS HUMAN CONTROLS (body/humanMove.ts: Galaxy Defenders' MOVE stick -- five rings set its pace, walk to sprint --
   * steered by where the player looks): `self.human.paceName`, `.top = 'run'`... Made the first time it's asked for;
   * the 🧍 Human controls behaviour steps it every frame. With 🩺 Body stats on it too, its stamina has a say.
   */
  get human(): HumanMove { return this.humanMove ??= new HumanMove(this.humanSubject()); }
  private humanMove: HumanMove | null = null;
  /** 🧍 Its human controls, while they walk it (null: they don't, or not now). */
  get humanDriving(): HumanMove | null { return this.humanMove?.driving ? this.humanMove : null; }
  /** 🎥 Where the player looks with its controls (a camera on it looks there), or null: it isn't walked by them now. */
  get humanLook(): { facing: number; pitch: number } | null {
    const h = this.humanMove;
    return h && h.driving && Number.isFinite(h.look) ? { facing: 90 - h.look, pitch: h.lookPitch } : null;
  }
  /** (what its controls read about it, live) */
  private humanSubject() {
    const me = this, game = this.game;
    return {
      get h() { return me.h; },
      get tall() { return me.bodyStats ? me.bodyStats.tall : me.maleBody ? BODY_DEFAULTS.maleTall : BODY_DEFAULTS.femaleTall; },
      get belly() { return me.belly; }, get pregnant() { return me.pregnantNow; },
      // (its 🩺 Body stats' reading -- only if they're stepped: made but never stepped, they'd say "fresh" for good)
      get limits() { return me.bodyStats?.stepped ? me.bodyStats.reading : null; },
      get facing() { return me.facingAngle; },
      get ownCamera() { return game.cam3dKindOn(me); },
      get viewBearing() { return game.viewBearing; },
      get lookRange() { const c = game.cam3dKindOn(me) ? game.camera3dNow : null; return c ? lookPitchRange(c) : undefined; },
      turnRoomView: (deg: number) => game.turnRoomView(deg),
      get time() { return game.time; },
    };
  }
  /** A Character Builder character's saved body (a live one's or a baked one's: its model, lungs, heart, pregnancy), or null. */
  private savedBody(): SavedBody | null {
    const m = this.obj.sprite.model;
    const who = m?.ccbs ?? m?.baked;
    const ch = (who?.book as { characters?: { name: string; body?: SavedBody }[] } | undefined)?.characters?.find((x) => x.name === who?.name);
    return ch?.body ?? null;
  }
  /** Its model is a man's body: the builder's male base body, or a character on it. */
  get maleBody(): boolean {
    const m = this.obj.sprite.model;
    if (!m) return false;
    if (m.ccbs) return !!m.ccbs.male;
    return this.savedBody()?.model === 'male-base' || /male-base/i.test(m.url ?? '');
  }
  /** Pregnant as its look says now: a live character's (set by blocks, else as saved), or the builder's female body as a plain model (unless its look says not). */
  get pregnantNow(): boolean {
    const m = this.obj.sprite.model;
    if (!m || this.maleBody) return false;
    if (m.ccbs) return this.ccbsNow.pregnant ?? m.ccbs.pregnant ?? !!(this.savedBody()?.pregnancy as { pregnant?: boolean } | undefined)?.pregnant;
    const look = this.ownLook ?? m;
    const builderBody = !!m.baked || look.belly != null || /character-builder|ccbs|sarah/i.test(`${m.url ?? ''} ${m.name ?? ''}`);
    return builderBody && look.pregnant !== false;
  }
  /** One body control now ('bellyWidth'), in the builder's unit; one it doesn't know: undefined. */
  bodyControl(key: string): number | undefined {
    const c = bodyControl(key);
    if (!c) return undefined;
    if (c.key === 'breastSize') return this.bust;
    const look = this.ownLook ?? this.obj.sprite.model;
    const lite = this.obj.sprite.model?.ccbs;
    if (lite) {
      const now = this.ccbsNow.body?.[key] ?? lite.body?.[key];
      if (now != null) return now;
      return savedBodyControl(lite, key) ?? c.fallback;
    }
    const v = look?.body?.[key];
    return v != null && Number.isFinite(v) ? v : c.fallback;
  }
  /** Set a body control (held to its range and step); its bust size is `bust`. */
  setBodyControl(key: string, value: number) {
    const c = bodyControl(String(key));
    if (!c) { this.game.warnOnce(`"${key}" isn't one of the Character Builder's body controls`); return; }
    if (c.key === 'breastSize') { this.setBust(value); return; }
    const v = clampControl(c, value);
    if (this.plainShapes({ body: { [c.key]: v } })) {
      if (!PLAIN_CONTROL_KEYS.includes(c.key)) this.game.warnOnce(`${this.name} is a plain 3D model: its ${controlName(c)} needs a live character (only its belly and bust shapes change)`);
      return;
    }
    this.ccbs({ body: { [c.key]: v } });
  }
  /** Change a body control by this much (a minus takes away). */
  addBodyControl(key: string, amount: number) { this.setBodyControl(key, (this.bodyControl(String(key)) ?? 0) + Number(amount || 0)); }
  /** ...grow (or shrink, with a minus) her bust size by this much (-100..100). */
  addBust(amount: number) { this.setBust(this.bust + Number(amount || 0)); }
  private bustNow: number | null = null;
  private bellyNow: number | null = null;
  bellyChanged = false;
  /** Every change the game has made on her (for 💾 Remember her changes). */
  readonly ccbsNow: CcbsChange = {};
  /** ...grow (or shrink, with a minus) her belly by this many %. */
  addBelly(amount: number) { this.setBelly(this.belly + Number(amount || 0)); }
  /** ...CCBS Lite's head: her hairstyle (an id, 'none' bald), hair colour and eye colour ('#rrggbb'), his facial hair. */
  setHair(style: string) { this.ccbs({ hair: String(style ?? '') }); }
  setHairColour(colour: string) { this.ccbs({ hairColour: String(colour ?? '') }); }
  setEyeColour(colour: string) { this.ccbs({ eyes: String(colour ?? '') }); }
  setBeard(style: string) { this.ccbs({ beard: String(style ?? 'none') }); }
  private ccbs(ch: import('./ccbsLive/ccbsActors').CcbsChange) {
    const look = this.obj.sprite.model;
    if (look?.ccbs) { const body = ch.body ? { ...(this.ccbsNow.body ?? {}), ...ch.body } : this.ccbsNow.body; Object.assign(this.ccbsNow, ch); if (body) this.ccbsNow.body = body; }
    if (!look?.ccbs) {
      this.game.warnOnce(look && this.obj.sprite.shape === 'model'
        ? `${this.name} is a plain 3D model: only its belly and bust change (make it a live character for outfits, hair, eyes…)`
        : `${this.name} isn't a Character Builder character — in the Character block, pick which character it changes`);
      return;
    }
    this.game.ccbsChange(this.id, look, ch);
  }

  /** It's a live 3D model (shape "model"). */
  get isModel() { return this.obj.sprite.shape === 'model' && !!this.obj.sprite.model; }
  /** Which way a live model faces when its angle was never set: the last way it moved. */
  modelDir = 0;
  /** 🎥 This copy's own camera angle (a placed copy's, views.ts), or null: its node's. */
  ownView: number | null = null;
  /** 🎥 The camera angle it's seen from now: its own, its node's, its room's or the game's (views.ts). Its points ride it. */
  get viewElev(): number { return this.game.viewAngleOf(this); }

  /** The sheet animation that's playing (or null). */
  get currentAnim() {
    const sheet = this.obj.sprite.shape === 'sheet' ? this.obj.sprite.sheet : undefined;
    if (!sheet) return null;
    return sheet.anims.find((a) => a.name === this.anim) ?? sheet.anims[0] ?? null;
  }

  /**
   * 🧍 A pose held over its animation (the animator's, or a person's from the Character Builder's Pose Builder), by name;
   * '' lets it go. `self.pose = "Hands on hips"` the same.
   */
  pose = '';
  holdPose(name: string) { this.pose = String(name ?? ''); }
  /** 💪 A clip played over the rest (one kept to some bones in the animator: a wave over a walk), by name; '' stops it. */
  over = '';
  playOver(name: string) { this.over = String(name ?? ''); }
  stopOver() { this.over = ''; }
  /** 🔔 The markers its clip reached this frame (the animator's: Footstep, Hit…). */
  markersHit: string[] = [];

  /** Play a sheet animation by name, e.g. self.playAnim("walk"). fps is optional. */
  playAnim(name: string, fps?: number) {
    // Live 3D models: any of its clip names, or walk / run / stand for people ('' = automatic).
    if (this.isModel) { this.anim = name; this.imageSpeed = 1; return; }
    const sheet = this.obj.sprite.sheet;
    if (!sheet) return;
    if (!sheet.anims.some((a) => a.name === name)) return;
    if (this.anim !== name) { this.anim = name; this.imageIndex = 0; }
    this.imageSpeed = (fps ?? sheet.fps) / 60;
  }

  /** Which direction row of the sheet to show, picked from the angle (0 = right, counter-clockwise). */
  get dirIndex() {
    const dirs = this.obj.sprite.sheet?.directions ?? 1;
    if (dirs <= 1) return 0;
    const a = (((this.angleUsed ? this.angle : 0) % 360) + 360) % 360;
    return Math.round(a / (360 / dirs)) % dirs;
  }

  /** The object's name, e.g. "Player". */
  get name() { return this.obj.name; }
  /** Center point. */
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }

  // ---- GameMaker-style direction + speed ----
  // These are just another way of looking at hspeed/vspeed:
  //   direction = which way it's moving (degrees, 0 = right, 90 = up, 180 = left, 270 = down)
  //   speed     = how fast (pixels per frame)
  // Setting one updates hspeed/vspeed for you, exactly like GameMaker.

  get speed() { return Math.hypot(this.hspeed, this.vspeed); }
  set speed(s: number) {
    const d = this.direction;
    this.hspeed = Math.cos((d * Math.PI) / 180) * s;
    this.vspeed = -Math.sin((d * Math.PI) / 180) * s; // minus because screen y goes DOWN
  }

  get direction() {
    if (this.hspeed !== 0 || this.vspeed !== 0) {
      this._dir = (((Math.atan2(-this.vspeed, this.hspeed) * 180) / Math.PI) + 360) % 360;
    }
    return this._dir;
  }
  set direction(d: number) {
    const s = this.speed;
    this._dir = ((d % 360) + 360) % 360;
    this.hspeed = Math.cos((this._dir * Math.PI) / 180) * s;
    this.vspeed = -Math.sin((this._dir * Math.PI) / 180) * s;
  }

  /**
   * Which way it is ACTUALLY moving, from any kind of movement:
   * speed/direction, joystick, Move by, Follow finger, dragging...
   * Returns null if it isn't moving.
   */
  movingDirection(): number | null {
    if (this.speed > 0.01) return this.direction;
    // Moved so far this frame? (e.g. a joystick block above this one)
    let dx = this.x - this.xprevious;
    let dy = this.y - this.yprevious;
    // If not, use last frame's movement (so block order doesn't matter).
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) { dx = this.lastDx; dy = this.lastDy; }
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return null;
    return this.game.pointDirection(0, 0, dx, dy);
  }

  /**
   * 🧭 Its picture to the way it really moved this frame (a node's "Faces where it goes"), read with its Art faces:
   * 'mirror' flips it left / right, 'turn' points it there, 'upright' points it there but mirrors it rather than go
   * upside down. Still (or put somewhere far off at once), it keeps the way it faced.
   */
  faceWhereMoving(how: 'mirror' | 'turn' | 'upright') {
    const dx = this.x - this.xprevious, dy = this.y - this.yprevious, d = Math.hypot(dx, dy);
    if (d < 0.05 || d > 400) return;
    const art = this.artFacing;
    if (how === 'mirror') {
      if (Math.abs(dx) < 0.05) return; // (straight up or down: as it was)
      this.flipX = (dx < 0) !== (Math.cos(art * Math.PI / 180) < 0);
      return;
    }
    const way = this.game.pointDirection(0, 0, dx, dy);
    this.angle = way;
    if (how === 'upright') this.flipY = Math.cos((way - art) * Math.PI / 180) < -0.01;
  }

  /** Called by the engine at the start of each frame. */
  beginFrame() {
    this.gait = '';
    // ✨ its look starts each frame at nothing (what changes it adds to it again, this frame)
    const l = this.look;
    l.x = 0; l.y = 0; l.sx = 1; l.sy = 1; l.turn = 0; l.alpha = 1; l.tint = ''; l.tintK = 0;
    this.lastDx = this.x - this.xprevious;
    this.lastDy = this.y - this.yprevious;
    this.xprevious = this.x;
    this.yprevious = this.y;
  }

  /** Direction from this instance's center to a point. */
  directionTo(x: number, y: number) { return this.game.pointDirection(this.cx, this.cy, x, y); }

  // 🎯 AIMING (a turret, a tower, an archer): the PICTURE turns (its angle), not the way it moves
  /** Turn its picture toward a point, at most `maxTurn` degrees a frame (0: at once) -- the short way round. */
  /** `smooth` (0..1): a LERP -- each frame it closes that share of the gap (0.1: a soft swing that slows as it arrives; 0: off). */
  /** (measured from its pivot -- what it turns round, so a turret's barrel lines up on the point -- its middle unless it has one) */
  aimAt(x: number, y: number, maxTurn = 0, smooth = 0) { const p = pointOn(this, ''); return this.turnToward(this.game.pointDirection(p.x, p.y, x, y), maxTurn, smooth); }
  /**
   * 🔄 Turn its picture toward an angle, the short way round: at most `maxTurn` degrees a frame (0: at once), and
   * `smooth` (0..1) a lerp -- each frame it closes that share of the gap (a soft swing that slows as it arrives).
   * How far it still has to go.
   */
  turnToward(want: number, maxTurn = 0, smooth = 0) {
    // (not turned yet: it points the way its picture faces)
    const from = this.angleUsed ? this.angle : (this.artFacing);
    const turn = ((((want - from) % 360) + 540) % 360) - 180;
    const step = this.turnStep(turn, maxTurn, smooth);
    this.angle = ((from + step) % 360 + 360) % 360;
    return Math.abs(turn - step);
  }
  /** The same for the way it MOVES (its direction). */
  turnDirToward(want: number, maxTurn = 0, smooth = 0) {
    const turn = ((((want - this.direction) % 360) + 540) % 360) - 180;
    const step = this.turnStep(turn, maxTurn, smooth);
    this.direction = ((this.direction + step) % 360 + 360) % 360;
    return Math.abs(turn - step);
  }
  /** (this frame's share of a turn: the lerp, kept the same at any frame rate, then held to maxTurn) */
  private turnStep(turn: number, maxTurn: number, smooth: number) {
    const k = this.game.dt * 60;
    const s = Math.min(1, Math.max(0, smooth));
    const eased = s > 0 && s < 1 ? turn * (1 - Math.pow(1 - s, k)) : turn;
    return maxTurn > 0 ? Math.max(-maxTurn * k, Math.min(maxTurn * k, eased)) : eased;
  }
  /**
   * 🧭 What up on a stick means here: `frame` given ('screen', 'room', 'node'; true = 'node', false = 'screen'),
   * or the stick's own setting (its 🕹 piece: no piece, up the screen).
   */
  stickFrame(which: string, frame?: unknown): 'screen' | 'room' | 'node' {
    if (frame === true || frame === 'node' || frame === 'facing') return 'node';
    if (frame === false || frame === 'screen') return 'screen';
    if (frame === 'room') return 'room';
    return this.game.stickUpIs(which);
  }
  /** (the way that's "ahead" for a stick turned to a node: what it rides on, or its own front) */
  private get stickFront() { return this.attachedTo ? this.attachedTo.heading : this.facingAngle; }
  /** 🧭 A stick's push as a way in the room, by what up on it means: the screen's, the room's, or the node's front. */
  stickWay(which: string, frame?: unknown, front = this.facingAngle): { x: number; y: number } {
    const j = this.game.stick(which), f = this.stickFrame(which, frame);
    if (f === 'room') return { x: j.x, y: j.y };
    if (f === 'screen') return this.game.toRoomWay(j.x, j.y);
    const a = front * Math.PI / 180, ahead = -j.y, side = j.x;
    // ahead: (cos, -sin) on the screen; its right: (sin, cos)
    return { x: Math.cos(a) * ahead + Math.sin(a) * side, y: -Math.sin(a) * ahead + Math.cos(a) * side };
  }
  /**
   * 🕹 Face the way a joystick points ('left' or 'right' stick), turning as fast as `maxTurn` / `smooth` let it.
   * Up on the stick (`frame`, or the stick's own setting): up the screen, the room's north, or the NODE's front --
   * riding on something (a turret on its tank), the front of what it rides on; on its own, left / right turn it.
   */
  faceStick(which: string = 'left', maxTurn = 0, smooth = 0, frame?: unknown) {
    const j = this.game.stick(which);
    if (j.x === 0 && j.y === 0) return;
    if (this.stickFrame(which, frame) === 'node' && !this.attachedTo) {
      const k = this.game.dt * 60;
      this.angle = ((this.facingAngle - j.x * (maxTurn > 0 ? maxTurn : 4) * k) % 360 + 360) % 360;
      return;
    }
    const w = this.stickWay(which, frame, this.stickFront);
    this.turnToward(this.game.pointDirection(0, 0, w.x, w.y), maxTurn, smooth);
  }
  /**
   * 🛡 Tank drive: turns on the spot and drives ahead or back. 'point': push the stick the way to go (up the
   * screen is up) -- it turns that way, driving as it comes round (pushed behind it: it backs up); 'tank': up /
   * down drive ahead / back, left / right turn it on the spot; 'auto': 'tank' with a Node-up camera following it
   * (where 'point' would chase its own tail), 'point' otherwise.
   */
  tankDrive(which: string = 'left', speed = 2, turn = 3, mode: 'auto' | 'point' | 'tank' = 'auto') {
    const j = this.game.stick(which), k = this.game.dt * 60;
    const push = Math.min(1, Math.hypot(j.x, j.y));
    // (auto: tank controls when up on the stick is its front -- or up the screen, with a Node-up camera on it)
    const up = this.stickFrame(which);
    const tank = mode === 'tank' || (mode === 'auto' && (up === 'node' || (up === 'screen' && this.game.cam.turn === 'node' && this.game.cam.follow === this)));
    let v = 0;
    if (tank) {
      if (j.x) this.angle = ((this.facingAngle - j.x * turn * k) % 360 + 360) % 360;
      v = -j.y * speed;
    } else if (push > 0.15) {
      const w = this.stickWay(which, up === 'node' ? 'screen' : up);
      const want = this.game.pointDirection(0, 0, w.x, w.y);
      const off = (a: number) => ((((a - this.facingAngle) % 360) + 540) % 360) - 180;
      // (pushed well behind it: it backs up that way, its nose turned the other)
      const back = Math.abs(off(want)) > 150;
      const aim = back ? want + 180 : want;
      if (!this.angleUsed) this.angle = this.facingAngle;
      this.turnToward(aim, turn);
      v = speed * push * Math.max(0, Math.cos(off(aim) * Math.PI / 180)) * (back ? -1 : 1);
    }
    const a = this.facingAngle * Math.PI / 180;
    this.hspeed = Math.cos(a) * v;
    this.vspeed = -Math.sin(a) * v;
  }
  /** (👆 finger on it, 🎥 in view, 🧱 at the room's edge: what each such event last saw) */
  readonly overBy = new Map<object, boolean>();
  readonly viewWasBy = new Map<object, boolean>();
  readonly edgeWasBy = new Map<object, boolean>();
  /** (its "When destroyed" has rung) */
  goneRung = false;
  /** (🧱 the cell each "steps onto a tile" event last saw it in) */
  readonly tileWasBy = new Map<object, string>();
  // ---------- 🧭 PATH-FINDING over the room's tiles ----------
  /** (its way: the cells to go through, where it was found to, and when) */
  private pathCells: [number, number][] | null = null;
  private pathGoal = '';
  private pathFoundAt = -1;
  /**
   * 🧭 Find a way to a node (by name: the nearest; a copy) or a place {x, y} through the room's tiles -- round
   * solid ones, dearer ones avoided -- and go along it at `speed` px a frame. True while on its way.
   */
  pathTo(target: Names | GameInstance | { x: number; y: number }, speed = 2, eight = true): boolean {
    const g = this.game;
    let to: { x: number; y: number } | null = null;
    if (target instanceof GameInstance) to = target.alive ? { x: target.cx, y: target.cy } : null;
    else if (target && typeof target === 'object' && 'x' in target && typeof (target as any).x === 'number') to = target as { x: number; y: number };
    else { const t = g.nearest(g.namesOf(target as Names), this); to = t ? { x: t.cx, y: t.cy } : null; }
    if (!to) { this.pathCells = null; return false; }
    const layer = g.roomTiles, s = layer?.size || TILE_SIZE;
    const cols = Math.ceil(g.width / s), rows = Math.ceil(g.height / s);
    const me: [number, number] = [Math.floor(this.cx / s), Math.floor(this.cy / s)];
    const goal: [number, number] = [Math.floor(to.x / s), Math.floor(to.y / s)];
    const k = g.dt * 60;
    const stepTo = (x: number, y: number) => {
      const dx = x - this.cx, dy = y - this.cy, d = Math.hypot(dx, dy), m = Math.min(d, speed * k);
      if (d < 0.01) return true;
      this.x += dx / d * m; this.y += dy / d * m;
      this.direction = g.pointDirection(0, 0, dx, dy);
      return d <= speed * k;
    };
    if (me[0] === goal[0] && me[1] === goal[1]) { this.pathCells = null; return !stepTo(to.x, to.y); }
    const key = goal.join(',');
    // (found again when the goal moves to another cell, it wandered off its way, or every half second)
    const onIt = this.pathCells?.findIndex(([c, r]) => c === me[0] && r === me[1]) ?? -1;
    if (!this.pathCells || key !== this.pathGoal || onIt < 0 || g.time - this.pathFoundAt > 0.5) {
      this.pathCells = findPath(layer, g.tileDefsNow, me, goal, cols, rows, eight);
      this.pathGoal = key; this.pathFoundAt = g.time;
    }
    const path = this.pathCells;
    if (!path) return false;
    const at = Math.max(0, path.findIndex(([c, r]) => c === me[0] && r === me[1]));
    const next = path[Math.min(path.length - 1, at + 1)];
    stepTo((next[0] + 0.5) * s, (next[1] + 0.5) * s);
    return true;
  }
  /** Where it faces (its picture's angle, or the way its picture faces if it hasn't turned). */
  /** 🧭 Which way its picture points: its own, its node's Art faces, or (🧭 Auto) its emoji's own on this device. */
  get artFacing(): number { return artFacingOf(this); }
  /** 🤝 Its team: its own variable team, or a 🚶 lane fighter's side ('' : none -- nobody is its teammate). */
  get team(): string { const t = this.vars.team ?? this.vars.side; return t === undefined || t === null ? '' : String(t); }
  /** 🎯 Where what you see of it begins and ends in the room -- its collision mask's left, right, top and bottom (a
   *  precise mask: the art itself, not the empty room round it in its box). */
  get edges(): { left: number; right: number; top: number; bottom: number } { return this.game.masks.edges(this); }
  /** 🎯 Its art's own solid area -- left, right, top, bottom and middle (cx, cy) -- when its mask is Precise; null for a
   *  box or an oval (they follow the bounding shape). What Follow & attack measures its distance from. */
  get art(): { left: number; right: number; top: number; bottom: number; cx: number; cy: number } | null {
    const k = this.obj.sprite.mask?.kind;
    if (k !== 'precise' && k !== 'preciseAll') return null;
    const e = this.game.masks.edges(this);
    return { ...e, cx: (e.left + e.right) / 2, cy: (e.top + e.bottom) / 2 };
  }
  get facingAngle() { return this.angleUsed ? this.angle : (this.artFacing); }
  /**
   * 🕹 A joystick's push as a move: on the SCREEN (up is up -- "headless", like a drone), or turned to where it
   * FACES (up = ahead, down = back, left/right = a sidestep).
   */
  stickMove(which: string = 'left', facing?: unknown): { x: number; y: number } {
    // (up on the stick: up the SCREEN -- with the camera turned, another way in the room --, the room's, or where it faces)
    return this.stickWay(which, facing, this.stickFront);
  }
  /**
   * 🚗 Steer like a car or a tank (classic Asteroids): left / right TURN it (`turn` degrees a frame at full push), up
   * pushes it ahead (`power`), down backs it up (if `reverse`), and it glides on, slowed by `friction`, to `max`.
   */
  steer(which: string = 'left', turn = 4, power = 0.15, friction = 0.02, max = 6, reverse = true) {
    const j = this.game.stick(which), k = this.game.dt * 60;
    if (j.x !== 0) this.angle = ((this.facingAngle - j.x * turn * k) % 360 + 360) % 360;
    let ahead = -j.y;
    if (!reverse && ahead < 0) ahead = 0;
    const a = this.facingAngle * Math.PI / 180;
    this.hspeed += Math.cos(a) * ahead * power * k;
    this.vspeed -= Math.sin(a) * ahead * power * k;
    const keep = Math.pow(1 - Math.min(1, Math.max(0, friction)), k);
    this.hspeed *= keep; this.vspeed *= keep;
    const sp = Math.hypot(this.hspeed, this.vspeed);
    if (max > 0 && sp > max) { this.hspeed *= max / sp; this.vspeed *= max / sp; }
  }
  /** Aim at the nearest of an object within `range` pixels (0: any distance); the one it aims at (null: none). */
  aimAtNearest(name: string, maxTurn = 0, range = 0, smooth = 0, which: 'nearest' | 'farthest' | 'random' = 'nearest'): GameInstance | null {
    const t = this.pickTarget(name, which, range);
    if (!t) return null;
    this.aimAt(t.cx, t.cy, maxTurn, smooth);
    return t;
  }
  /** 🎯 Its target among the copies of an object (or "Rock, Pebble"): the nearest, the farthest, or one at random
   *  (kept until it's gone or out of range) -- within `range` px (0: any distance). */
  private target: GameInstance | null = null;
  pickTarget(name: Names, which: 'nearest' | 'farthest' | 'random' = 'nearest', range = 0): GameInstance | null {
    name = this.game.namesOf(name);
    const d = (o: GameInstance) => Math.hypot(o.cx - this.cx, o.cy - this.cy);
    const ok = (o: GameInstance) => o !== this && (range <= 0 || d(o) <= range);
    if (which === 'nearest') { const t = this.game.nearest(name, this); return t && ok(t) ? t : null; }
    if (which === 'random') {
      const t = this.target;
      if (t && t.alive && this.game.isA(t, name) && ok(t)) return t;
      const all = this.game.all(name).filter(ok);
      return (this.target = all[Math.floor(Math.random() * all.length)] ?? null);
    }
    let best: GameInstance | null = null;
    for (const o of this.game.all(name)) if (ok(o) && (!best || d(o) > d(best))) best = o;
    return best;
  }
  /** How far off (degrees) its picture points from a point. */
  aimOff(x: number, y: number) {
    // (from its pivot, as it aims)
    const p = pointOn(this, '');
    const want = this.game.pointDirection(p.x, p.y, x, y);
    return Math.abs(((((want - (this.angleUsed ? this.angle : (this.artFacing))) % 360) + 540) % 360) - 180);
  }
  /** Shoot a copy of an object out of its middle, where its picture points (± a random spread), at `speed`. */
  shoot(name: string, speed = 8, spread = 0, ahead = 0): GameInstance | null {
    // (not turned yet: the way its picture points -- a 🚀 with Art faces ↗ shoots up-right from the start)
    const a = (this.angleUsed ? this.angle : (this.artFacing)) + (spread > 0 ? (Math.random() * 2 - 1) * spread : 0);
    const r = (a * Math.PI) / 180;
    const def = this.game.objectNamed(name);
    const w = def?.sprite.w ?? 0, h = def?.sprite.h ?? 0;
    // 📍 from its pivot (its middle unless it has one), the shot's own pivot there
    const from = pointOn(this, ''), sp = def ? pivotOf(def.sprite) : { x: 0.5, y: 0.5 };
    const b = this.game.spawn(name, from.x + Math.cos(r) * ahead - sp.x * w, from.y - Math.sin(r) * ahead - sp.y * h);
    if (b) { b.direction = a; b.speed = speed; b.angle = a; }
    return b;
  }

  // ============================================================
  // 🌊 SMOOTH RANDOM (Perlin-style noise), 🐜 WANDER, 🤲 CARRY, 🐦 FLOCK
  // ============================================================
  /** (its own place in the noise: two copies never wobble alike) */
  readonly noiseSeed = Math.random() * 1000;
  /**
   * 🌊 A smooth random number between min and max that drifts over time (Perlin-style noise): `speed` how fast
   * it drifts (1: about once a second), `lane` another stream of it (x and y drifting apart).
   */
  noise(min = -1, max = 1, speed = 1, lane = 0) {
    return min + (noise1(this.game.time * speed + this.noiseSeed + lane * 131.7) * 0.5 + 0.5) * (max - min);
  }
  /**
   * 🐜 Wander: walk at `speed`, turning by smooth random up to `turn` degrees a frame (an ant's searching walk).
   * `stay` 'room' turns it back from the room's edges; 'home' keeps it within `radius` px of where it started (or
   * of a node / point given as `home`); 'free' goes anywhere.
   */
  wander(speed = 1, turn = 4, stay: 'room' | 'home' | 'free' = 'room', radius = 200, home?: unknown) {
    const k = this.game.dt * 60;
    if (this.speed < 0.01) this.direction = this.noise(0, 360, 0.05, 7);
    let d = this.direction + this.noise(-turn, turn, 0.6, 3) * k;
    const back = (tx: number, ty: number, how: number) => {
      const want = this.game.pointDirection(this.cx, this.cy, tx, ty);
      const diff = ((((want - d) % 360) + 540) % 360) - 180;
      d += Math.sign(diff) * Math.min(Math.abs(diff), turn * 2 * how * k);
    };
    if (stay === 'room') {
      const m = 30, g = this.game;
      const near = Math.min(this.cx - 0, g.width - this.cx, this.cy - 0, g.height - this.cy);
      if (near < m) back(g.width / 2, g.height / 2, 1 - Math.max(0, near) / m + 0.5);
    } else if (stay === 'home') {
      const h = home == null ? this.homeSpot : this.game.spotOf(home) ?? this.homeSpot;
      const far = Math.hypot(this.cx - h.x, this.cy - h.y);
      if (far > radius) back(h.x, h.y, Math.min(2, (far - radius) / 30 + 0.3));
    }
    this.speed = speed;
    this.direction = d;
  }
  /** (where it was made: wander's 'home') */
  private _home: { x: number; y: number } | null = null;
  get homeSpot() { return (this._home ??= { x: this.cx, y: this.cy }); }

  /** 🤲 What it carries now (null: nothing), and who carries it. */
  carrying: GameInstance | null = null;
  carriedBy: GameInstance | null = null;
  /** (where what it carries rides: px ahead of its middle, the way it faces) */
  carryAhead = 0;
  /**
   * 🤲 Pick up the nearest copy of a node (or a list) within `range` px that nobody carries: it rides along with
   * me (`ahead` px in front) until I drop or deliver it. Returns it (null: none in reach, or my hands are full).
   */
  pickUp(what: unknown, range = 40, ahead?: number): GameInstance | null {
    if (this.carrying && this.carrying.alive) return null;
    let best: GameInstance | null = null, bd = Infinity;
    for (const o of this.game.all(what)) {
      if (o === this || o.carriedBy || o.carrying === this) continue;
      const d = Math.hypot(o.cx - this.cx, o.cy - this.cy);
      if (d <= range && d < bd) { bd = d; best = o; }
    }
    if (!best) return null;
    this.carrying = best;
    best.carriedBy = this;
    best.hspeed = best.vspeed = 0;
    this.carryAhead = ahead ?? Math.max(this.w, this.h) / 2;
    return best;
  }
  /** 🤲 Put down what I carry (it stays where it is). Returns it. */
  drop(): GameInstance | null {
    const c = this.carrying;
    this.carrying = null;
    if (c) c.carriedBy = null;
    return c;
  }
  /** 🤲 Deliver what I carry: it's gone (destroyed). Returns whether there was something. */
  deliver(): boolean {
    const c = this.drop();
    if (c) c.destroy();
    return !!c;
  }
  /** 🤲 Am I carrying something (of this node, or anything)? */
  isCarrying(what?: unknown): boolean {
    const c = this.carrying;
    if (!c || !c.alive) return false;
    return what == null || what === '' ? true : this.game.isA(c, what);
  }

  /**
   * 🐦 Flock with the other copies of a node (birds, fish, a swarm of soldier ants): keep apart (`spread` px), go
   * the way the ones near go, stay together -- and head for `target` (a node, a copy, player, a point) if given,
   * each one drifting a little its own way.
   */
  flock(what: unknown, target?: unknown, speed = 2, spread = 24, turn = 6) {
    const near = spread * 3;
    let sx = 0, sy = 0, ax = 0, ay = 0, cx = 0, cy = 0, n = 0;
    for (const o of this.game.all(what ?? this.name)) {
      if (o === this) continue;
      const dx = this.cx - o.cx, dy = this.cy - o.cy, d = Math.hypot(dx, dy);
      if (d > near || d === 0) continue;
      n++;
      ax += o.hspeed; ay += o.vspeed; cx += o.cx; cy += o.cy;
      if (d < spread) { sx += (dx / d) * (spread - d) / spread; sy += (dy / d) * (spread - d) / spread; }
    }
    let wx = 0, wy = 0;
    if (n) {
      const al = Math.hypot(ax, ay) || 1;
      wx += (ax / al) * 0.6; wy += (ay / al) * 0.6;
      const tx = cx / n - this.cx, ty = cy / n - this.cy, tl = Math.hypot(tx, ty) || 1;
      wx += (tx / tl) * 0.4; wy += (ty / tl) * 0.4;
      wx += sx * 2.2; wy += sy * 2.2;
    }
    const t = target == null || target === '' ? null : this.game.spotOf(target, this);
    if (t) {
      const dx = t.x - this.cx, dy = t.y - this.cy, dl = Math.hypot(dx, dy) || 1;
      // (slows as it gets there: doesn't pile onto the target)
      const pull = Math.min(1, dl / (spread * 2));
      wx += (dx / dl) * 1.3 * pull; wy += (dy / dl) * 1.3 * pull;
    }
    // (its own drift: each one a little off)
    wx += this.noise(-0.35, 0.35, 0.4, 11); wy += this.noise(-0.35, 0.35, 0.4, 12);
    if (Math.hypot(wx, wy) < 0.05) { this.speed = Math.max(0, this.speed * Math.pow(0.9, this.game.dt * 60)); return; }
    const want = this.game.pointDirection(0, 0, wx, wy);
    if (this.speed < 0.01) this.direction = want;
    this.turnDirToward(want, turn);
    const close = t ? Math.hypot(t.x - this.cx, t.y - this.cy) : Infinity;
    this.speed = t && close < spread ? speed * Math.max(0.2, close / spread) : speed;
  }

  // ============================================================
  // 🔗 ATTACH (a turret on a tank, a rider on a mount), ⏳ COOLDOWNS, 👣 TRAILS
  // ============================================================
  /** 🔗 What it rides on (null: nothing), where on it (px, in the carrier's own frame: x forward, y to its left), and how. */
  attachedTo: GameInstance | null = null;
  attachOff = { x: 0, y: 0 };
  /**
   * (how it turns on what it rides: 'with' it always (a hat), its 'own' aim (free), or 'follow': with it -- until
   * something aims it, and back to it `attachBack` seconds after the aiming stops (0: stays aimed); and 🔐 locked:
   * with it whatever aims it)
   */
  attachMode: 'own' | 'with' | 'follow' = 'own';
  attachBack = 1.5;
  attachLock = false;
  /** (when it was last aimed by something else, and the angle the riding gave it last) */
  attachAimed = -Infinity;
  attachSet: number | null = null;
  attachDies = true;
  /** (its angle against the carrier's, when it turns with it) */
  attachAngle = 0;
  /**
   * 📍 How it rides on a POINT (points.ts: the point, a step from it, growing with it, drawn just above / below it,
   * its turn against it). null: the old way -- `attachOff` px from its carrier's middle.
   */
  attachAt: AttachAt | null = null;
  /** 🪢 Its joint: hanging from another copy's point by a pin, a rope or a spring (null: none). points.ts */
  joint: Joint | null = null;
  /** (a copy from what code or a block names: a copy, an ID, or a node -- its nearest copy) */
  private copyFor(what: unknown): GameInstance | null {
    if (what instanceof GameInstance) return what;
    if (typeof what === 'string' && this.game.tags.get(what)?.alive) return this.game.tags.get(what)!;
    return this.game.nearest(what, this);
  }
  /**
   * 🔗 Ride on another copy (a node: its nearest; an ID; a copy), two ways:
   *   📍 self.attachTo(Hull, { point: 'Turret', turn: false }) -- on one of its points (left out: its pivot), with MY
   *      pivot there; turning with it (true, the default: mirrored with it too), by my own aim (false) or 'follow';
   *      growing with it (scale), drawn just 'above' or 'below' it (draw), destroyed with it or let go (dies), a step
   *      from the point (ahead, left). points.ts
   *   🔗 self.attachTo(Body, ox, oy, turns, dies, back) -- the old way: `ox` px ahead of its middle and `oy` px to its
   *      left; `turns`: turn with it (a hat) -- or keep my own aim (a turret, false); `dies`: destroyed with it (true).
   * Returns what it's on.
   */
  attachTo(what: unknown, ox: unknown = 0, oy = 0, turns: boolean | 'own' | 'with' | 'follow' = false, dies = true, back = 1.5): GameInstance | null {
    const to = this.copyFor(what);
    if (!to || to === this) return null;
    if (ox && typeof ox === 'object') return rideOn(this, to, ox as AttachOptions, this.game.time) ? to : null;
    // (no rings: it can't ride on what rides on it -- or on what hangs from it)
    if (leadsTo(to, this)) return null;
    this.attachAt = null; this.joint = null;
    this.attachedTo = to; this.attachOff = { x: Number(ox) || 0, y: Number(oy) || 0 }; this.attachDies = dies !== false;
    this.attachMode = turns === true ? 'with' : turns === false ? 'own' : turns === 'with' || turns === 'follow' ? turns : 'own';
    this.attachBack = Math.max(0, Number(back) || 0);
    this.attachAimed = -Infinity; this.attachSet = null;
    // (a hat keeps the turn it had against what it's on; a following turret lines up with it)
    this.attachAngle = this.attachMode === 'with' ? (this.angleUsed ? this.angle : 0) - to.heading : 0;
    this.hspeed = this.vspeed = 0;
    this.game.placeAttached(this);
    return to;
  }
  /** 🔗 Get off what it rides on (it stays where it is). */
  detach() { this.attachedTo = null; this.attachAt = null; }
  /** 🔗 What it rides on (null: nothing) -- the same as attachedTo. */
  get parentNode(): GameInstance | null { return this.attachedTo; }
  /** 🔗 The copies riding on it now. */
  get children(): GameInstance[] { return this.game.childrenOf(this); }
  /** 🔗 Riding on something now (that node, or a list of them; left out: anything)? */
  isRiding(what?: unknown): boolean {
    const p = this.attachedTo;
    return !!p && p.alive && (what == null || what === '' || this.game.isA(p, what));
  }
  /** 📍 Where one of its points is in the room now ('': its pivot), and the way its art points there: { x, y, angle }. */
  pointAt(name = ''): { x: number; y: number; angle: number } {
    const p = pointOn(this, name);
    if (!p.found) this.game.warnOnce(`📍 ${this.name} has no point called "${name}" (its 📍 Pivot & points): its pivot is used`);
    return { x: p.x, y: p.y, angle: p.angle };
  }
  /**
   * 📍 Make a copy of a node at one of my points -- ITS pivot there -- facing the way my art points (+ `turn`
   * degrees, ± a random `spread`), moving at `speed`: a shell from my Muzzle. self.spawnAt('Shell', 'Muzzle', 10)
   */
  spawnAt(what: Names, point = '', speed = 0, turn = 0, spread = 0): GameInstance | null {
    let name = this.game.namesOf(what);
    // ("Rock, Pebble": one of them at random, as game.spawn picks)
    if (name.includes(',')) { const ns = name.split(',').map((n) => n.trim()).filter(Boolean); name = ns[Math.floor(Math.random() * ns.length)] ?? name; }
    const def = this.game.objectNamed(name);
    const at = this.pointAt(point);
    const a = at.angle + (Number(turn) || 0) + (spread > 0 ? (Math.random() * 2 - 1) * spread : 0);
    const top = def ? placeFor(def.sprite, def.sprite.w, def.sprite.h, at) : at;
    const b = this.game.spawn(name, top.x, top.y);
    if (b) { faceFront(b, a); b.direction = a; b.speed = Number(speed) || 0; }
    return b;
  }
  /** 📍 Put me (my pivot) on another copy's point, once (a node: its nearest copy). Whether there was one. */
  jumpToPoint(what: unknown, point = ''): boolean {
    const to = this.copyFor(what);
    if (!to || to === this) return false;
    const top = placeFor(this.obj.sprite, this.w, this.h, to.pointAt(point));
    this.x = top.x; this.y = top.y;
    return true;
  }
  /**
   * 🪢 Hang from another copy's point by a 'rope' (never further than its length), a 'pin' (swinging round it at its
   * length) or a 'spring' (pulled back to its place): self.joinTo(Crane, { kind: 'rope', point: 'Hook', length: 120 }).
   * One joint at a time; it gets off whatever it rode on. Returns what it hangs from. points.ts
   */
  joinTo(what: unknown, opts: JoinOptions = {}): GameInstance | null {
    const to = this.copyFor(what);
    if (!to || to === this) return null;
    return joinOn(this, to, opts ?? {}) ? to : null;
  }
  /** 🪢 Let go of its joint (it keeps the speed it had). */
  unjoin() { this.joint = null; }
  /** 🪢 What it hangs from by its joint (null: nothing). */
  get joinedTo(): GameInstance | null { return (this.joint?.to as GameInstance | undefined) ?? null; }
  /** 🔐 Lock its turn to what it rides on (true), 🔓 unlock it (false), or switch ('toggle'). Returns whether it's locked. */
  lockTurn(on: boolean | 'toggle' = true) { this.attachLock = on === 'toggle' ? !this.attachLock : !!on; return this.attachLock; }
  /** Which way it points: its angle when its picture is turned, else the way it moves. */
  get heading() { return this.angleUsed ? this.angle : (this.hspeed || this.vspeed) ? this.direction : this.facingAngle; }

  /** (when each cooldown was last used) */
  private cooldowns = new Map<string, number>();
  /**
   * ⏳ Ready again? True at most once every `seconds` (and marks it used): a gun's reload, a dash, a spell.
   * Each copy and each name its own. self.ready('fire', 0.5)
   */
  ready(name = 'fire', seconds = 0.5): boolean {
    const last = this.cooldowns.get(name);
    if (last !== undefined && this.game.time - last < seconds) return false;
    this.cooldowns.set(name, this.game.time);
    return true;
  }
  /** ⏳ Seconds until a cooldown is ready (0: ready now). */
  cooldownLeft(name = 'fire', seconds = 0.5) {
    const last = this.cooldowns.get(name);
    return last === undefined ? 0 : Math.max(0, seconds - (this.game.time - last));
  }

  /** (where its last trail mark was left) */
  private trailAt: { x: number; y: number } | null = null;
  /**
   * 👣 Leave a trail as it moves: a mark (an emoji, or '' for a dark smudge) every `gap` px, fading over `seconds`,
   * drawn under everything and turned the way it goes -- tyre tracks, footprints, an ant's scent trail.
   */
  trail(mark = '', gap = 14, seconds = 3, size = 0) {
    const at = this.trailAt;
    if (at && Math.hypot(this.cx - at.x, this.cy - at.y) < gap) return;
    this.trailAt = { x: this.cx, y: this.cy };
    if (!at) return;
    this.game.addMark(this.cx, this.cy, this.game.pointDirection(at.x, at.y, this.cx, this.cy), String(mark ?? ''), size || Math.max(6, Math.min(this.w, this.h) * 0.8), seconds);
  }

  /** Remove this from the game (at the end of the frame). */
  destroy() { this.alive = false; if (this.phys) this.game.dropBodyOf(this); }

  /** 📏 How far (px, middle to middle) the nearest of an object is (Infinity: there's none). self.distanceTo('Rock') */
  /** How far (px, middle to middle) to the nearest copy of an object (or "Rock, Pebble"), or to a thing or a point. */
  distanceTo(what: string | Spot | Names | null | undefined) {
    if (what != null && !(what instanceof GameInstance) && (typeof what === 'string' || Array.isArray(what) || (what as any)[NODE])) what = this.game.namesOf(what);
    if (typeof what === 'string') { const t = this.game.nearest(what, this); return t ? Math.hypot(t.cx - this.cx, t.cy - this.cy) : Infinity; }
    return this.game.dist(this, what as Spot | null | undefined);
  }
  /**
   * 🔎 One copy of an object (or "Rock, Pebble"): the nearest, the farthest, or a random one (kept until it's
   * gone), within `range` px (0: any distance). null if there's none.
   */
  find(name: Names, which: 'nearest' | 'farthest' | 'random' = 'nearest', range = 0): GameInstance | null {
    return this.pickTarget(name, which, range);
  }

  /** Blink white for a moment (good for "got hit"). */
  flash(seconds = 0.3) { this.flashUntil = this.game.time + seconds; }

  /** Step toward a point (tx, ty) by `step` pixels, centered on this instance. */
  moveToward(tx: number, ty: number, step: number) {
    const dx = tx - this.cx;
    const dy = ty - this.cy;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.5) return;
    const s = Math.min(step, dist);
    this.x += (dx / dist) * s;
    this.y += (dy / dist) * s;
  }

  /** Clamp inside the screen. */
  keepInside() {
    this.x = Math.max(0, Math.min(this.game.width - this.w, this.x));
    this.y = Math.max(0, Math.min(this.game.height - this.h, this.y));
  }

  /** Are we overlapping another instance? (simple box check) */
  /** Does this touch `o`? By both objects' collision masks (box, ellipse or precise: collision.ts). */
  touches(o: GameInstance) {
    return this.game.masks.touches(this, o);
  }
}

export interface GameOptions {
  /** Called with errors / logs so the editor can show them in its console. */
  onLog?: (msg: string, kind: 'error' | 'info', where?: LogWhere) => void;
  /** The editor's 3D drawer, borrowed: the game draws with it and hands its characters back when it stops. */
  live?: LiveModels | null;
  /** The room to start in (the editor plays the room you're looking at); the first room when left out. */
  startRoom?: string;
}

/** 🚪 Fading out / in between rooms, and the black held between them while the new room settles (seconds; GAME TUNING). */
const ROOM_FADE = 0.35;
const ROOM_HOLD = 0.45;

/** 💬 Story text typed out at this many letters a second, and read for this long (and a little more a letter) before a line goes on by itself. GAME TUNING. */
const STORY_CPS = 40;
const STORY_READ = 1.6;

/** How long (ms) after the screen changes shape the live models are left as they were, so the screen and camera come first. GAME TUNING. */
const SETTLE_MS = 450;

/** Room drawn round a live model's box, as shares of its height: each side, and under it (GAME TUNING). */
export const LIVE_PAD_X = 0.22, LIVE_PAD_B = 0.12;

/** A variable's value, short, for the 🐞 debug view. */
function fmtVal(v: unknown): string {
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2);
  const s = typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v) ?? String(v);
  return s.length > 28 ? s.slice(0, 27) + '…' : s;
}

/** No whole-picture motion. */
const IDLE_NONE = { rot: 0, dy: 0, sy: 1, yaw: 0 };

/** 🧍 A story's close-ups are drawn under these instance ids (one an object). */
const PORTRAIT_ID = -100000;

/**
 * 🧍 Idle motion at a moment, by its weight (0..1): ROT degrees about its feet (sway, lean), DY a share of its height
 * up (bob, negative), SY its height's stretch (breathe), YAW degrees it turns (look around). GAME TUNING: sway 6°,
 * lean 5°, bob 2.5 % of its height, breathe 2 %, look 25°, at a calm person's pace (speed 1).
 */
export function idleAt(m: IdleMotion | undefined, t: number, w: number): { rot: number; dy: number; sy: number; yaw: number } {
  if (!m || w <= 0.001) return { rot: 0, dy: 0, sy: 1, yaw: 0 };
  const s = m.speed ?? 1, T = 2 * Math.PI * t * s;
  const rot = w * ((m.sway ?? 0) * 6 * Math.sin(T * 0.25) + (m.lean ?? 0) * 5 * Math.sin(T * 0.07 + 1));
  const dy = -w * (m.bob ?? 0) * 0.025 * (0.5 + 0.5 * Math.sin(T * 0.5));
  const sy = 1 + w * (m.breathe ?? 0) * 0.02 * (0.5 + 0.5 * Math.sin(T * 0.25 + 0.7));
  const yaw = w * (m.look ?? 0) * 25 * (Math.sin(T * 0.06) * 0.7 + Math.sin(T * 0.17 + 2) * 0.3);
  return { rot, dy, sy, yaw };
}

/** Lines of text no wider than `w`, broken between words. */
function wrapText(ctx: CanvasRenderingContext2D, text: string, w: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let row = '';
    for (const word of para.split(' ')) {
      const next = row ? row + ' ' + word : word;
      if (ctx.measureText(next).width > w && row) { out.push(row); row = word; } else row = next;
    }
    out.push(row);
  }
  return out;
}

/** 💾 What a game keeps on the device between plays. */
export interface SaveData {
  vars?: Record<string, any>;
  objects?: Record<string, Record<string, any>>;
  characters?: Record<string, CcbsChange>;
  score?: number;
  room?: string;
  /** 💾 A profile's (shell/profile.ts): its currencies, the shell's progress, the page last open, when it was kept. */
  currencies?: Record<string, number>;
  shell?: unknown;
  page?: string;
  at?: number;
}
/** Where a game's save is kept on this device (by the game's name; a profile's slot 2 and on: …#2). */
export const saveKey = (name: string, slot = 1) => slotKey(name, slot);
function readSave(name: string, slot = 1): SaveData {
  try { const t = localStorage.getItem(saveKey(name, slot)); return t ? (JSON.parse(t) as SaveData) : {}; } catch { return {}; }
}
function writeSave(name: string, data: SaveData | null, slot = 1) {
  try {
    if (!data || !Object.keys(data).length) localStorage.removeItem(saveKey(name, slot));
    else localStorage.setItem(saveKey(name, slot), JSON.stringify(data));
  } catch { /* (a full or private store: nothing kept) */ }
}

/** The running game. In your block code this is `game`. */
export class Game {
  // ---- things your code can use ----
  /** The room's size (bigger than the screen when the room is: the camera shows a part of it). */
  width: number;
  height: number;
  /** The screen's size in game pixels (Game tab › Width × Height). */
  /** The game's screen (game pixels): its size, or, showing more of the room (settings.fit 'more'), the screen's shape. */
  viewW: number;
  viewH: number;
  /**
   * 🎥 The camera: x, y its top-left in the room, zoom (1 the screen's size), what it follows. Read it, or use
   * game.camera.follow('Player'), .moveTo(x, y), .shake(strength, seconds), .zoom = 2.
   */
  readonly camera = ((game: Game) => ({
    follow: (who: string | GameInstance | null, smooth?: number) => {
      // ('@player', or game.controlled: always the one the player controls, through every switch)
      if (who === '@player') { game.cam.follow = game.controlled; game.cam.followName = '@player'; if (smooth !== undefined) game.cam.smooth = Math.max(0, Math.min(0.98, smooth)); return; }
      game.cam.follow = who === null ? null : typeof who === 'string' ? (game.instances.find((i) => i.alive && i.name === who) ?? null) : who;
      game.cam.followName = typeof who === 'string' ? who : who?.name ?? '';
      if (smooth !== undefined) game.cam.smooth = Math.max(0, Math.min(0.98, smooth));
    },
    moveTo: (x: number, y: number) => { game.cam.follow = null; game.cam.followName = ''; game.cam.x = x; game.cam.y = y; game.clampCam(); },
    shake: (strength = 8, seconds = 0.4) => { game.cam.shakeS = strength; game.cam.shakeT = seconds; game.cam.shakeAll = seconds; },
    get x() { return game.cam.x; },
    get y() { return game.cam.y; },
    get zoom() { return game.cam.zoom; },
    set zoom(z: number) { game.zoomTo(z); },
    /** 🎯 Back on what it follows (a two-finger look let go of at once). */
    recentre: () => { game.cam.lx = 0; game.cam.ly = 0; game.cam.ax = 0; game.cam.ay = 0; game.stepCamera(0, true); },
    /** 🎬 In a 3D room: its turn round, its tilt down and its distance (left alone: the room's own). */
    get yaw() { return game.cam3d.yaw ?? view3dOf(game.rooms[game.roomIndex]).yaw; },
    set yaw(v: number) { game.cam3d.yaw = Number(v) || 0; },
    get pitch() { return game.cam3d.pitch ?? view3dOf(game.rooms[game.roomIndex]).pitch; },
    set pitch(v: number) { game.cam3d.pitch = Math.max(5, Math.min(89, Number(v) || 40)); },
    get distance() { return game.cam3d.distance ?? view3dOf(game.rooms[game.roomIndex]).distance; },
    set distance(v: number) { game.cam3d.distance = Math.max(50, Number(v) || 500); },
    /** 🎥 In a 3D room: the 3D camera in use, by its name (🎥 Cameras in the room's tree; '' the room's own orbit). */
    use: (name: string) => {
      const cams = game.rooms[game.roomIndex]?.cameras3d ?? [];
      const c = cams.find((x) => x.name === String(name)) ?? cams.find((x) => x.name.toLowerCase() === String(name).trim().toLowerCase());
      if (!c) { if (String(name).trim()) game.warnOnce(`🎥 There's no 3D camera named "${name}" in this room`); return; }
      if (game.cam3dUse !== c.id) { game.cam3dUse = c.id; game.snap3d(); }
    },
    get camera3d() { const c = game.rooms[game.roomIndex]?.cameras3d?.find((x) => x.id === game.cam3dUse); return c?.name ?? ''; },
    /** 🧭 'north' (north up) or 'node' (turned so what it follows points up). */
    get turn() { return game.cam.turn; },
    set turn(v: 'north' | 'node') { game.cam.turn = v === 'node' ? 'node' : 'north'; },
    get width() { return game.viewW / game.cam.zoom; },
    get height() { return game.viewH / game.cam.zoom; },
  }))(this);
  /** (the camera as it is: game.camera reads and sets it) */
  cam = { x: 0, y: 0, zoom: 1, follow: null as GameInstance | null, followName: '', smooth: 0.85, shakeS: 0, shakeT: 0, shakeAll: 0, sx: 0, sy: 0,
    /** 🧭 'north': north up (the room as it is); 'node': turned so what it follows points up the screen. */
    turn: 'north' as 'north' | 'node',
    /** (the turn now, degrees: a way in the room is this much more than the same way on the screen) */
    rot: 0,
    /** Kept inside the room; 👀 look-ahead (frames); 🔍 its zoom's range; 🤏 pinch, ✌️ look (the room's camera settings). */
    edges: true, ahead: 0, zoomMin: 0.25, zoomMax: 4, pinch: false, look: false,
    /** (the look-ahead's lead now, and how far two fingers have moved it to look round) */
    ax: 0, ay: 0, lx: 0, ly: 0 };
  /**
   * 📐 A cell's size that fits `cells` of them across the screen's shorter side (`share` of it, less `reserve` px kept
   * for a title or buttons): a board that fits a phone held either way.  const S = game.fit(7, 0.9, 120)
   */
  fit(cells: number, share = 0.9, reserve = 0): number {
    return Math.max(4, Math.floor(Math.min(this.viewW * share, (this.viewH - reserve) * share) / Math.max(1, cells)));
  }
  /** 🔍 A zoom kept within the camera's range. */
  private zoomIn(z: number) { return Math.max(this.cam.zoomMin, Math.min(this.cam.zoomMax, Number(z) || 1)); }
  /** 🔍 Zoomed to z about the middle of the view (what's in the middle stays there). */
  zoomTo(z: number) {
    const c = this.cam, mx = c.x + this.viewW / c.zoom / 2, my = c.y + this.viewH / c.zoom / 2;
    c.zoom = this.zoomIn(z);
    c.x = mx - this.viewW / c.zoom / 2; c.y = my - this.viewH / c.zoom / 2;
    this.clampCam();
  }
  /** 🎥 A room's camera settings onto the camera as the room starts. */
  private camFrom(rc: NonNullable<Room['camera']>) {
    const lo = Math.max(0.1, Math.min(4, rc.zoomMin ?? 0.25)), hi = Math.max(lo, Math.min(8, rc.zoomMax ?? 4));
    Object.assign(this.cam, { edges: rc.edges !== false, ahead: Math.max(0, Math.min(120, rc.ahead ?? 0)), zoomMin: lo, zoomMax: hi, pinch: !!rc.pinch, look: !!rc.look, ax: 0, ay: 0, lx: 0, ly: 0 });
    this.cam.zoom = this.zoomIn(rc.zoom ?? 1);
  }
  /** 🧭 How far the camera is turned (degrees): a way on the screen + this is that way in the room. 0: north up. */
  get camRot() { return this.cam.rot; }
  /** 🕹 A screen-way push (a stick's) turned into the room's way, with the camera's turn. */
  toRoomWay(x: number, y: number): { x: number; y: number } {
    const r = this.cam.rot;
    if (!r) return { x, y };
    const t = r * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    return { x: x * c + y * s, y: -x * s + y * c };
  }
  score = 0;
  /** Global variables shared by everything: game.vars.level ... */
  vars: Record<string, any> = {};
  /** Seconds since the last frame. */
  dt = 0;
  /** Seconds since the game started. */
  time = 0;
  /** Finger / mouse: game.pointer.x, .y, .down */
  pointer = { x: 0, y: 0, down: false };
  /** A line of your own shown at the top of the screen (game.hud = "Wave 3"). */
  hud = '';
  /** Joystick direction from -1 to 1 (on-screen stick, arrow keys or WASD). (🎮 still, to a playable copy not controlled now) */
  get joy() { return this.inputOk() ? this.joyIn : NO_STICK; }
  /** 🕹 The RIGHT joystick (the right of the screen; I J K L on a keyboard), when a game uses one: aim a turret, turn. */
  get joy2() { return this.inputOk() ? this.joy2In : NO_STICK; }
  /** (the sticks as the player holds them) */
  joyIn = { x: 0, y: 0 };
  joy2In = { x: 0, y: 0 };
  /** A joystick by side: 'left' (game.joy) or 'right' (game.joy2). */
  stick(which: string = 'left') { return which === 'right' ? this.joy2 : which === 'left' || !which ? this.joy : this.inputOk() ? this.stickIn.get(which) ?? NO_STICK : NO_STICK; }

  // ---- engine internals ----
  private ctx: CanvasRenderingContext2D;
  private instances: GameInstance[] = [];
  private nextId = 1;
  private events = new Map<string, CompiledEvent[]>(); // objectId -> events
  private images = new Map<string, HTMLImageElement>();
  private raf = 0;
  private lastT = 0;
  private lastT0 = 0;
  private tapped: { x: number; y: number; sx?: number; sy?: number; consumed?: boolean } | null = null;
  /** 👉 A swipe this frame (or an arrow key / WASD pressed): 'up' | 'down' | 'left' | 'right'. game.swipe: the last one. */
  private swiped: string | null = null;
  swipe = '';
  /** (where and when a finger went down, to tell a swipe from a tap) */
  private swipeFrom: { id: number; x: number; y: number; t: number } | null = null;
  private messages: { text: string; until: number }[] = [];
  private overText: string | null = null;
  /** 🚪 The rooms, and the one being played. */
  private rooms: Room[] = [];
  private roomIndex = 0;
  /** Going to another room: fading out, switching behind black, fading in. */
  private realDt = 1 / 60;
  private going: { to: number; t: number; phase: 'out' | 'hold' | 'in'; tr: Required<Transition>; load?: { cfg: LoadingFull; shown: number; clock: number } } | null = null;
  /** 💬 The story playing: which line, how much of it is typed out, how long it has been done. */
  private story: { s: Story; i: number; shown: number; done: number; pause: boolean } | null = null;
  /** The old room's last picture (slide, zoom, crossfade). */
  private snap: HTMLCanvasElement | null = null;
  /** 💾 What this game saved on the device last time. */
  private saved: SaveData = {};
  /** 🏆 The best score reached in this game on this device (the game's "Keep a best score" setting). */
  best = 0;
  private bestKey() { return `pocketforge-best:${this.project.name || 'Untitled'}`; }
  private bestKept = 0;
  private keepBest() {
    if (this.best <= this.bestKept) return;
    this.bestKept = this.best;
    try { localStorage.setItem(this.bestKey(), String(this.best)); } catch { /* not kept */ }
  }
  private reported = new Set<string>();
  /** 🛤 A path of this room by its name. */
  pathNamed(name: string) { return this.rooms[this.roomIndex]?.paths?.find((p) => p.name === name); }
  /** 🧱 The project's tiles by id. */
  private tiles: Map<string, TileDef>;
  /** 🧱 The tile at a place in the room: its name ('' none). */
  /** (the room's tiles now, and every kind of tile) */
  get roomTiles() { return this.rooms[this.roomIndex]?.tiles; }
  get tileDefsNow() { return this.tiles; }
  /** 🧭 The cheapest way between two places through the room's tiles: the middles of its cells, or [] (no way). */
  findPath(x1: number, y1: number, x2: number, y2: number, eight = true): { x: number; y: number }[] {
    const layer = this.roomTiles, s = layer?.size || TILE_SIZE;
    const p = findPath(layer, this.tiles, [Math.floor(x1 / s), Math.floor(y1 / s)], [Math.floor(x2 / s), Math.floor(y2 / s)], Math.ceil(this.width / s), Math.ceil(this.height / s), eight);
    return p ? p.map(([c, r]) => ({ x: (c + 0.5) * s, y: (r + 0.5) * s })) : [];
  }
  tileAt(x: number, y: number): string { return tileAt(this.rooms[this.roomIndex]?.tiles, this.tiles, x, y)?.name ?? ''; }
  /** 🧱 Whether the tile at a place is solid. */
  solidAt(x: number, y: number): boolean { return !!tileAt(this.rooms[this.roomIndex]?.tiles, this.tiles, x, y)?.solid; }
  /** 🧱 Paint a tile at a place by its name ('' takes it away) -- this play only. */
  setTile(x: number, y: number, name: string) {
    const room = this.rooms[this.roomIndex];
    if (!room) return;
    const layer = (room.tiles ??= { size: TILE_SIZE, cells: {} }), s = layer.size || TILE_SIZE;
    const key = cellKey(Math.floor(x / s), Math.floor(y / s));
    const def = [...this.tiles.values()].find((t) => t.name === name);
    if (def) layer.cells[key] = def.id; else delete layer.cells[key];
  }
  // ---------- 🐞 debug ----------
  /** 🐞 Shows FPS, every copy's box and the one tapped's numbers and variables. */
  debug = false;
  /** ⏸ Not stepped (still drawn). */
  paused = false;
  private stepOnce = false;
  private picked: GameInstance | null = null;
  /** ⏭ One frame while paused. */
  step() { this.stepOnce = true; }
  private debugPick(x: number, y: number) {
    const hit = [...this.instances].reverse().find((i) => i.alive && x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h);
    if (hit) this.picked = hit;
  }
  /** 🐞 The boxes (in the room) -- drawn with the camera. */
  private drawDebugBoxes(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.lineWidth = 1 / this.cam.zoom;
    for (const i of this.instances) {
      if (!i.alive) continue;
      ctx.strokeStyle = this.isControlled(i) ? '#ff7ad9' : i === this.picked ? '#ffd166' : 'rgba(80,255,140,0.7)';
      ctx.strokeRect(i.x, i.y, i.w, i.h);
      // (📍 its pivot and points)
      if (i.obj.sprite.points?.length || i.obj.sprite.pivot) drawPointMarks(ctx, i, 1 / this.cam.zoom);
      // (🔀 its state, 🤲 what it carries, 🔗 rides on, 🪢 hangs from, 🎮 controlled: over its head)
      const tags = [i.state ? `🔀${i.state}` : '', i.carrying ? `🤲${i.carrying.name}` : '', i.attachedTo ? `🔗${i.attachedTo.name}` : '', i.joinedTo ? `🪢${i.joinedTo.name}` : '', this.isControlled(i) ? '🎮' : ''].filter(Boolean).join(' ');
      if (tags) {
        const fs = 10 / this.cam.zoom;
        ctx.font = `600 ${fs}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; const tw = ctx.measureText(tags).width;
        ctx.fillRect(i.cx - tw / 2 - 2 / this.cam.zoom, i.y - fs * 1.4, tw + 4 / this.cam.zoom, fs * 1.3);
        ctx.fillStyle = '#ffe9a8'; ctx.fillText(tags, i.cx, i.y - fs * 0.2);
      }
    }
    for (const p of this.rooms[this.roomIndex]?.paths ?? []) {
      ctx.strokeStyle = 'rgba(77,208,225,0.6)';
      ctx.beginPath(); p.points.forEach((q, k) => (k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); if (p.closed) ctx.closePath(); ctx.stroke();
    }
    ctx.restore();
  }
  /** 🐞 The numbers (on the screen). */
  private drawDebugText(ctx: CanvasRenderingContext2D) {
    const lines = [
      `FPS ${Math.round(this.fps)} · ${this.instances.filter((i) => i.alive).length} copies · ✨ ${this.particles.count}${this.paused ? ' · ⏸ paused' : ''}`,
      `🚪 ${this.room} (${this.width}×${this.height}) · 🎥 ${Math.round(this.cam.x)}, ${Math.round(this.cam.y)} ×${this.cam.zoom}`,
      `👆 ${Math.round(this.pointer.x)}, ${Math.round(this.pointer.y)} · score ${Math.floor(this.score)}`,
      ...Object.entries(this.vars).slice(0, 8).map(([k, v]) => `🌍 ${k} = ${fmtVal(v)}`),
    ];
    const p = this.picked && this.picked.alive ? this.picked : null;
    const right = p ? [
      `🎯 ${p.name} #${p.id}`,
      `x ${p.x.toFixed(1)}  y ${p.y.toFixed(1)}  ${Math.round(p.w)}×${Math.round(p.h)}`,
      `speed ${p.speed.toFixed(2)}  dir ${Math.round(p.direction)}°  angle ${Math.round(p.angle)}°`,
      `h ${p.hspeed.toFixed(2)} v ${p.vspeed.toFixed(2)} grav ${p.gravity}${p.obj.solidTiles ? ` · ground ${p.onGround ? '✔' : '✘'}` : ''}`,
      ...(p.path ? [`🛤 ${p.path.name} ${Math.round((p.path.d / p.path.total) * 100)}%`] : []),
      ...p.alarms.map((a, k) => (a >= 0 ? `⏰ ${k}: ${a.toFixed(2)} s` : '')).filter(Boolean),
      ...Object.entries(p.vars).slice(0, 12).map(([k, v]) => `${k} = ${fmtVal(v)}`),
    ] : ['🎯 tap a copy to see it'];
    ctx.save();
    ctx.font = '12px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    const box = (list: string[], x: number, y: number, alignRight = false) => {
      const w = Math.max(...list.map((l) => ctx.measureText(l).width)) + 12, h = list.length * 15 + 8;
      const bx = alignRight ? x - w : x;
      ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(bx, y, w, h);
      ctx.fillStyle = '#9dffb0';
      list.forEach((l, i) => ctx.fillText(l, bx + 6, y + 4 + i * 15));
    };
    box(lines, 8, this.project.settings.showScore ? 44 : 8);
    box(right, this.viewW - 8, 52, true);
    ctx.restore();
  }
  /** ✨ Particles flying in the room (particles.ts). */
  readonly particles = new Particles();
  /** 🌦 live weather (weather.ts): what was read, and how it is drawn over the room */
  readonly weatherFx = new WeatherFx();
  readonly dayNight = new DayNight();
  /** ✨ A burst of particles at a place: 'sparks', 'smoke', 'confetti', 'hearts', 'stars', 'explosion', 'dust', 'bubbles', 'splash', 'leaves' -- or any emoji. */
  burst(kind = 'sparks', x = 0, y = 0, count?: number, colour?: string) { this.particles.burst(String(kind), x, y, count, colour); }
  /** 🔊 Sounds and music (sound.ts). */
  readonly sound: GameSound;
  private keys = new Set<string>();
  /** ⌨ Keys newly down / let go since the last frame (gathered), and this frame's (what events and checks see). */
  private pressedIn = new Set<string>();
  private releasedIn = new Set<string>();
  private pressedNow = new Set<string>();
  private releasedNow = new Set<string>();
  /** 🎮 Which actions were held last frame and this one. */
  private actionWas = new Set<string>();
  /** (📱 UI pieces pressed since the last frame: a quick tap, down and up between two frames, still counts) */
  private uiDownIn = new Set<string>();
  /** (👆 the screen pressed since the last frame, off the UI) */
  private tapDownIn = false;
  private actionNow = new Set<string>();
  /** ⌨ Is a key held down? By name: 'W', 'Space', 'Up', 'Enter', 'Shift'… */
  keyHeld(key: string) { return this.inputOk() && this.keys.has(keyCode(key)); }
  /** ⌨ Was a key pressed this frame (only the first frame)? */
  /** 🚗 raw press check that ignores whose turn it is for input (get-in keys) */
  keyPressedRaw(key: string) { return this.pressedNow.has(keyCode(key)); }
  keyPressed(key: string) { return this.inputOk() && this.pressedNow.has(keyCode(key)); }
  /** ⌨ Was a key let go this frame? */
  keyReleased(key: string) { return this.inputOk() && this.releasedNow.has(keyCode(key)); }
  /** 🎮 Is an action held (any of its keys, its UI held, a tap)? */
  action(name: string) { return this.inputOk() && this.actionNow.has(name); }
  /** 🎮 Did an action just start this frame? */
  actionPressed(name: string) { return this.inputOk() && this.actionNow.has(name) && !this.actionWas.has(name); }
  /** 🎮 Did an action just stop this frame? */
  actionReleased(name: string) { return this.inputOk() && !this.actionNow.has(name) && this.actionWas.has(name); }
  /** (this frame's keys and actions, read once as the frame starts) */
  private readInputs() {
    this.pressedNow = this.pressedIn; this.pressedIn = new Set();
    this.releasedNow = this.releasedIn; this.releasedIn = new Set();
    this.actionWas = this.actionNow;
    this.actionNow = new Set();
    const held = this.uiPress && !this.uiPress.scrolling ? this.uiPress.lp.src.name : null;
    const uiDown = this.uiDownIn; this.uiDownIn = new Set();
    const tapDown = this.tapDownIn; this.tapDownIn = false;
    // 🎛 a joystick's assignments (its variables set; the actions it holds)
    for (const a of this.stickBinds()) this.actionNow.add(a);
    // 🔘 a button holding an action (pressed now, or tapped since the last frame)
    const bp = this.uiPress && !this.uiPress.scrolling ? this.uiPress.lp.node : null;
    if (bp?.kind === 'button' && bp.does?.job === 'action' && bp.does.name) this.actionNow.add(bp.does.name);
    for (const a of this.buttonActsIn) this.actionNow.add(a);
    this.buttonActsIn = new Set();
    for (const a of this.project.settings.actions ?? []) {
      // (held now -- or pressed and let go again since the last frame: a quick tap of a key or a button still counts)
      const on = (a.keys ?? []).some((k) => { const c = keyCode(k); return this.keys.has(c) || this.pressedNow.has(c); })
        || (a.ui ?? []).some((u) => u === held || uiDown.has(u))
        || (a.tap && ((this.pointer.down && !this.uiPress) || tapDown));
      if (on) this.actionNow.add(a.name);
    }
  }
  private usesJoystick: boolean;
  /** (the objects whose events use the joystick: it shows while one of them is in the room -- or a child of one) */
  private joyObjects = new Set<string>();
  private joyHereAt = -1;
  private joyHereWas = false;
  /** Whether the joystick is wanted in this room now (worked out once a frame). */
  private get joystickHere(): boolean {
    if (!this.usesJoystick) return false;
    if (this.joyHereAt !== this.time) {
      this.joyHereAt = this.time;
      const names = this.project.objects.filter((o) => this.joyObjects.has(o.id)).map((o) => o.name);
      this.joyHereWas = this.instances.some((i) => i.alive && names.some((n) => this.isA(i, n)));
      const namesR = this.project.objects.filter((o) => this.joyObjectsR.has(o.id)).map((o) => o.name);
      this.joyHereR = namesR.length > 0 && this.instances.some((i) => i.alive && namesR.some((n) => this.isA(i, n)));
    }
    return this.joyHereWas || this.joyHereR;
  }
  /** Whether the LEFT joystick is wanted in this room now. */
  private get leftStickHere(): boolean { void this.joystickHere; return this.joyHereWas && !this.stickPieces.some((l) => stickName(l.node) === 'left'); }
  /** (the objects that use the RIGHT joystick) */
  private joyObjectsR = new Set<string>();
  private joyHereR = false;
  /** Whether the right joystick is wanted in this room now. */
  private get rightStickHere(): boolean { void this.joystickHere; return this.joyHereR && !this.stickPieces.some((l) => stickName(l.node) === 'right'); }
  // ---------- 🕹 JOYSTICKS PLACED AS UI ----------
  /** The 🕹 joystick pieces showing on the screen now (drawn last frame): they take the place of the automatic ones. */
  private get stickPieces(): LivePiece[] {
    if (this.stickPiecesAt !== this.frameNo) {
      this.stickPiecesAt = this.frameNo;
      this.stickPiecesWere = [];
      for (const h of this.uiHits) if (h.screen) for (const l of h.live) if (l.node.kind === 'stick' && l.box.shown) this.stickPiecesWere.push(l);
    }
    return this.stickPiecesWere;
  }
  private stickPiecesAt = -1;
  private stickPiecesWere: LivePiece[] = [];
  /** Thumbs on joystick pieces (by touch): which stick, where its middle is (on the screen UI), how far it reaches. */
  private stickTouch = new Map<number, { name: string; liveId: string; node: UiNode; ox: number; oy: number; r: number }>();
  /** 🕹 Sticks named other than left / right: their push. */
  private stickIn = new Map<string, { x: number; y: number }>();
  /** (sticks let go where they were, not sprung back: the keys don't take them back to the middle) */
  private stickKept = new Set<string>();
  /** A stick's push, to set (left / right: game.joy / joy2; any other name its own). */
  private stickSet(name: string, x: number, y: number) {
    const j = name === 'left' ? this.joyIn : name === 'right' ? this.joy2In : (this.stickIn.get(name) ?? this.stickIn.set(name, { x: 0, y: 0 }).get(name)!);
    j.x = x; j.y = y;
  }
  /** Is a joystick held by a thumb (or kept where it was left)? */
  private stickHeld(name: string) {
    for (const t of this.stickTouch.values()) if (t.name === name) return true;
    return false;
  }
  /** A thumb down on a joystick piece? (true: it's the stick's) */
  private stickDown(id: number, sx: number, sy: number): boolean {
    const ps = this.stickPieces;
    for (let i = ps.length - 1; i >= 0; i--) {
      const l = ps[i], b = l.box, name = stickName(l.node);
      if (sx < b.x || sx > b.x + b.w || sy < b.y || sy > b.y + b.h || this.stickHeld(name)) continue;
      const floating = l.node.stick?.mode === 'floating';
      const t = { name, liveId: l.id, node: l.node, ox: floating ? sx : b.x + b.w / 2, oy: floating ? sy : b.y + b.h / 2, r: stickRadius(l.node, b) };
      this.stickTouch.set(id, t);
      this.stickKept.delete(name);
      this.stickTo(t, sx, sy);
      return true;
    }
    return false;
  }
  /** A thumb on a stick moved: its push (its dead middle nothing; the rest -1..1). */
  private stickTo(t: { name: string; node: UiNode; ox: number; oy: number; r: number }, sx: number, sy: number) {
    let dx = (sx - t.ox) / Math.max(1, t.r), dy = (sy - t.oy) / Math.max(1, t.r);
    const len = Math.hypot(dx, dy), dead = Math.max(0, Math.min(0.9, t.node.stick?.dead ?? 0.15));
    if (len <= dead) { dx = 0; dy = 0; }
    else { const m = Math.min(1, (len - dead) / (1 - dead)) / len; dx *= m; dy *= m; }
    this.stickSet(t.name, dx, dy);
  }
  /** A thumb off a stick: back to the middle (or kept, if it doesn't spring back). */
  private stickUp(id: number) {
    const t = this.stickTouch.get(id);
    if (!t) return false;
    this.stickTouch.delete(id);
    if (t.node.stick?.back === false) this.stickKept.add(t.name);
    else this.stickSet(t.name, 0, 0);
    return true;
  }
  // ---------- 🤏 PINCH TO ZOOM, ✌️ TWO FINGERS TO LOOK ROUND ----------
  /** Fingers on the game itself (not on UI or a stick), by touch: where they are on the screen. */
  private freeTouch = new Map<number, { x: number; y: number }>();
  /** Two fingers held: their ids, how far apart they began, the zoom then, and their middle (screen px). */
  private gesture: { a: number; b: number; d0: number; z0: number; z3: number; mx: number; my: number; a0: number } | null = null;
  /** (a finger of a pinch that's still down: its lift isn't a tap) */
  private gestureLeft = new Set<number>();
  private gestureStart() {
    const c = this.cam;
    if (this.gesture || this.freeTouch.size !== 2 || !(c.pinch || c.look || this.pinches3d() || this.listensFor('twoFingers') || this.listensFor('twoFingersEnd')) || this.stopped) return false;
    const [[a, pa], [b, pb]] = [...this.freeTouch.entries()];
    // (a finger already on a node -- dragging a piece -- is that node's: two pieces can be moved at once)
    if (this.fingers.get(a)?.inst || this.fingers.get(b)?.inst) return false;
    this.gesture = { a, b, d0: Math.max(10, Math.hypot(pa.x - pb.x, pa.y - pb.y)), z0: c.zoom, z3: this.zoom3dOf(), mx: (pa.x + pb.x) / 2, my: (pa.y + pb.y) / 2, a0: Math.atan2(pb.y - pa.y, pb.x - pa.x) };
    Object.assign(this.twoFingers, { active: true, scale: 1, angle: 0, dx: 0, dy: 0 });
    // (the first finger's touch is a pinch's now: cancelled as a touch)
    this.fingersCancel();
    // (the first finger's press is no tap, drag or swipe now)
    this.pointer.down = false; this.tapped = null; this.tapDownIn = false; this.swipeFrom = null;
    if (this.press && !this.press.dragging) this.press = null;
    return true;
  }
  private gestureMove() {
    const g = this.gesture!, c = this.cam, pa = this.freeTouch.get(g.a), pb = this.freeTouch.get(g.b);
    if (!pa || !pb) return;
    const scale = Math.hypot(pa.x - pb.x, pa.y - pb.y) / g.d0;
    if (c.pinch) this.zoomTo(g.z0 * scale);
    // (🤏 a 3D camera of Galaxy Defenders' styles: fingers apart bring it in, together take it out)
    const c3 = this.pinches3d() ? this.cam3dNow() : null;
    if (c3) this.cam3dZoom.set(c3.id, Math.max(ZOOM_MIN, Math.min(1, g.z3 - Math.log(Math.max(0.05, scale)) * 0.6)));
    const mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2;
    const tf = this.twoFingers, turn = ((Math.atan2(pb.y - pa.y, pb.x - pa.x) - g.a0) * 180 / Math.PI + 540) % 360 - 180;
    tf.scale = scale; tf.angle = -turn; tf.dx += (mx - g.mx) / Math.max(0.01, this.scale); tf.dy += (my - g.my) / Math.max(0.01, this.scale);
    if (c.look) {
      // (the room moves with the fingers: the camera the other way, turned as the view is)
      const k = 1 / Math.max(0.01, this.scale * c.zoom), w = this.toRoomWay(-(mx - g.mx) * k, -(my - g.my) * k);
      if (c.follow) { c.lx += w.x; c.ly += w.y; } else { c.x += w.x; c.y += w.y; this.clampCam(); }
    }
    g.mx = mx; g.my = my;
  }
  private gestureEnd(id: number) {
    const g = this.gesture;
    this.freeTouch.delete(id);
    if (!g || (id !== g.a && id !== g.b)) return false;
    this.gesture = null;
    this.twoFingers.active = false;
    this.touchIn.push({ inst: null, type: 'twoFingersEnd' });
    this.gestureLeft.add(id === g.a ? g.b : g.a);
    return true;
  }
  /** 🧭 What up on a stick means: its piece's setting (no piece: up the screen). */
  stickUpIs(name: string): 'screen' | 'room' | 'node' {
    for (const l of this.stickPieces) if (stickName(l.node) === name) return l.node.stick?.up ?? 'screen';
    return 'screen';
  }
  /** 🎛 A joystick's assignments: variables set and actions held, every frame. */
  private stickBinds(): Set<string> {
    const acts = new Set<string>();
    for (const l of this.stickPieces) {
      const binds = l.node.stick?.binds;
      if (!binds?.length) continue;
      const j = this.stick(stickName(l.node));
      const mag = Math.min(1, Math.hypot(j.x, j.y)), ang = ((Math.atan2(-j.y, j.x) * 180 / Math.PI) + 360) % 360;
      const near = (deg: number) => mag > 0.5 && Math.abs(((ang - deg + 540) % 360) - 180) <= 22.5;
      for (const bd of binds.slice(0, 8)) {
        if (!bd.name) continue;
        const v = bd.part === 'x' ? j.x : bd.part === 'y' ? -j.y : bd.part === 'push' ? mag
          : bd.part === 'up' ? (-j.y > 0.5 ? 1 : 0) : bd.part === 'down' ? (j.y > 0.5 ? 1 : 0) : bd.part === 'left' ? (j.x < -0.5 ? 1 : 0) : bd.part === 'right' ? (j.x > 0.5 ? 1 : 0)
          : near(bd.part === 'upRight' ? 45 : bd.part === 'upLeft' ? 135 : bd.part === 'downLeft' ? 225 : 315) ? 1 : 0;
        if (bd.to === 'action') { if (v > 0) acts.add(bd.name); continue; }
        const val = Math.round(v * (bd.scale ?? 1) * 1000) / 1000;
        const who = bd.to === 'pvar' ? this.controlled : null;
        if (bd.to === 'pvar') { if (who) (who.vars as any)[bd.name] = val; }
        else (this.vars as any)[bd.name] = val;
      }
    }
    return acts;
  }
  private stickL: { id: number; ox: number; oy: number; x: number; y: number } | null = null;
  private stickR: { id: number; ox: number; oy: number; x: number; y: number } | null = null;
  private cleanup: (() => void)[] = [];
  private scale = 1;
  private offX = 0;
  private offY = 0;
  /** Live 3D models (loaded only if the game has any). */
  private live: LiveModels | null = null;
  private stopped = false;
  /** Where each live model was drawn last frame (precise masks read it). */
  private lastCells: Map<number, Cell> | null = null;
  /** The 3D surface's size as last drawn, and until when the live models rest after it changed (see draw3d). */
  private sizeSeen = '';
  private resizedNow = false;
  private settleUntil = 0;
  private frameNo = 0;
  /** Collision masks (collision.ts). */
  readonly masks = new Masks(this.images, (inst) => {
    const cell = this.lastCells?.get(inst.id);
    return cell && this.live ? { canvas: this.live.canvas, ...cell } : null;
  }, () => this.frameNo);
  private liveItems: LiveDraw[] = [];
  /** 🎥 A look as it's seen from another angle (a room's or a copy's own: views.ts), made once per look and angle. */
  private viewLooks = new WeakMap<import('./types').ModelLook, Map<number, import('./types').ModelLook>>();
  /** 🎥 The camera angle a copy is seen from now: its own, its node's, its room's or the game's (views.ts). */
  viewAngleOf(inst: GameInstance): number {
    if (inst.ownView !== null) return inst.ownView;
    return nodeView(this.project, this.rooms[this.roomIndex], inst.ownLook ?? inst.obj.sprite.model).angle;
  }
  private flashCanvas: HTMLCanvasElement | null = null;
  /** ⚡ A live model hit: its own shape lit white (not a box over it). */
  private flashPicture(ctx: CanvasRenderingContext2D, cell: Cell, x: number, y: number, w: number, h: number) {
    if (!this.live) return;
    const c = this.flashCanvas ??= document.createElement('canvas');
    if (c.width !== cell.sw || c.height !== cell.sh) { c.width = cell.sw; c.height = cell.sh; }
    const g = c.getContext('2d');
    if (!g) return;
    g.globalCompositeOperation = 'copy';
    g.drawImage(this.live.canvas, cell.sx, cell.sy, cell.sw, cell.sh, 0, 0, cell.sw, cell.sh);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, cell.sw, cell.sh);
    g.globalCompositeOperation = 'source-over';
    const a = ctx.globalAlpha;
    ctx.globalAlpha = a * 0.6;
    ctx.drawImage(c, x, y, w, h);
    ctx.globalAlpha = a;
  }

  /** 🎥 A live model's look as this copy is seen: its own look, from its angle (the same object while that's its own). */
  private seenFrom(inst: GameInstance): import('./types').ModelLook {
    const look = inst.ownLook ?? inst.obj.sprite.model!;
    const angle = this.viewAngleOf(inst);
    if (angle === look.elevation) return look;
    let byAngle = this.viewLooks.get(look);
    if (!byAngle) this.viewLooks.set(look, (byAngle = new Map()));
    let seen = byAngle.get(angle);
    if (!seen) byAngle.set(angle, (seen = { ...look, elevation: angle }));
    return seen;
  }

  constructor(
    private project: Project,
    private canvas: HTMLCanvasElement,
    private opts: GameOptions = {},
  ) {
    this.rooms = roomsOf(project);
    this.saveSlotNow = project.profile?.on ? chosenSlot(project.name, project.profile.slots ?? 1) : 1;
    this.saved = readSave(project.name, this.saveSlotNow);
    this.progressSync();
    try { this.best = this.bestKept = Number(localStorage.getItem(this.bestKey()) ?? 0) || 0; } catch { this.best = 0; }
    this.rememberCharacters();
    this.width = this.viewW = project.settings.width;
    this.height = this.viewH = project.settings.height;
    this.ctx = canvas.getContext('2d')!;

    // Show the on-screen joystick only if the game actually uses it -- and only in a room with something that does
    // (in a room without, it would catch taps on the left of the screen for nothing).
    // (which stick a block uses: its "stick" box, 'right' or the left one; code: game.joy2 / stick('right') is the right)
    const STICK_BLOCKS = ['joystick', 'joySpeed', 'walkJoystick', 'thrustJoystick', 'faceJoystick', 'steerJoystick', 'tankDrive'];
    const usesSide = (a: { block: string; args: Record<string, unknown> }, side: 'left' | 'right') => {
      if (STICK_BLOCKS.includes(a.block)) return (a.args.stick === 'right' ? 'right' : 'left') === side;
      const code = a.block === 'code' || a.block === 'ifCode' ? String(a.args.code ?? a.args.condition ?? '') : '';
      if (side === 'right') return /game\.joy2|stick\(\s*['"]right/.test(code);
      return /game\.joy\b(?!2)|walkJoystick|stick\(\s*\)|stick\(\s*['"]left/.test(code);
    };
    const usersOf = (side: 'left' | 'right') => new Set(project.objects.filter((o) => [...o.events, ...behaviourEvents(o), ...mechanicEvents(o, project)].some((e) => !e.off && liveActions(e.actions).some((a) => usesSide(a, side)))).map((o) => o.id));
    this.joyObjects = usersOf('left');
    this.joyObjectsR = usersOf('right');
    // (a game with only a right stick still draws it: the left one's flag says "a stick at all")
    this.usesJoystick = this.joyObjects.size > 0 || this.joyObjectsR.size > 0;

    this.sound = new GameSound(project.assets, (m) => this.warnOnce(m), project.settings.silentSound !== false);
    this.tiles = tileDefs(project.tiles);
    this.loadImages();
    // 🎮 GameMaker's functions the runtime hasn't its own of (gml/functions.ts: strings, arrays, ds_ lists / maps /
    // grids, with, alarms in steps…) put under its own -- which win where both have one
    const own = { ...this.gml };
    Object.assign(this.gml, gmlFunctions({
      me: () => this.curSelf,
      all: (t) => (t === GML_ALL ? this.instances.filter((i) => i.alive) : this.all(t as Names)),
      everyone: () => this.instances.filter((i) => i.alive),
      isCopy: (v) => v instanceof GameInstance,
      runAs: (copy, other, fn) => { const s = this.curSelf, o = this.curOther; this.curSelf = copy; this.curOther = other; try { return fn(); } finally { this.curSelf = s; this.curOther = o; } },
      random: (a, b) => this.random(a, b),
      irandom: (a, b) => this.irandom(a, b),
      log: (t) => this.log(t, 'info'),
      now: () => this.time * 1000,
      globals: () => this.vars,
      message: (t) => this.message(t),
      playSound: (n) => this.playSound(n),
      stopSound: (n) => this.stopSound(n),
      gotoRoom: (n) => this.gotoRoom(n),
    }), own);
    this.compile();
    this.startModels();
    this.bindInput();
    this.restart();
  }

  // ============================================================
  // Public API (use these from blocks / custom code)
  // ============================================================

  /** GameMaker's point_direction: degrees from (x1,y1) to (x2,y2). 0 = right, 90 = up. */
  pointDirection(x1: number, y1: number, x2: number, y2: number) {
    return (((Math.atan2(-(y2 - y1), x2 - x1) * 180) / Math.PI) + 360) % 360;
  }
  /** GameMaker's lerp: from a toward b by t (0: a, 1: b, 0.5: half-way). */
  lerp(a: number, b: number, t: number) { return a + (b - a) * t; }
  /** GameMaker's angle_difference: the shortest turn from angle b to angle a (-180..180). */
  angleDifference(a: number, b: number) { return ((((a - b) % 360) + 540) % 360) - 180; }
  /** A lerp for angles: from a toward b by t, the SHORT way round (350 → 10 goes through 0, not back through 180). */
  lerpAngle(a: number, b: number, t: number) { return (((a + this.angleDifference(b, a) * t) % 360) + 360) % 360; }
  /** GameMaker's point_distance. */
  pointDistance(x1: number, y1: number, x2: number, y2: number) { return Math.hypot(x2 - x1, y2 - y1); }
  /** GameMaker's lengthdir_x / lengthdir_y: how far x/y to go `len` pixels in direction `dir`. */
  lengthdirX(len: number, dir: number) { return Math.cos((dir * Math.PI) / 180) * len; }
  lengthdirY(len: number, dir: number) { return -Math.sin((dir * Math.PI) / 180) * len; }

  /** Random number between min and max. */
  random(min: number, max: number) { return min + Math.random() * (max - min); }

  /** Random WHOLE number from min to max, both included (GameMaker's irandom_range). */
  irandom(min: number, max: number) { return startValue({ name: '', value: 0, random: { min, max, whole: true } }) as number; }

  /**
   * Another object's variable: from its first copy in the game, or — if there's none, or it doesn't have it —
   * that object's starting value for it (Variables in its Object tab). game.varOf("Player", "hp")
   */
  varOf(objectName: string, name: string): any {
    const inst = this.all(objectName)[0];
    if (inst && name in inst.vars) return inst.vars[name];
    const def = this.project.objects.find((o) => o.name === objectName)?.vars?.find((v) => v.name === name);
    return def ? startValue(def) : undefined;
  }

  private warned = new Set<string>();
  /** A message for the console, once a game. */
  warnOnce(msg: string) { if (!this.warned.has(msg)) { this.warned.add(msg); this.log(msg, 'error'); } }

  /** (for GameInstance.setBelly & co.) */
  ccbsChange(id: number, look: import('./types').ModelLook, ch: import('./ccbsLive/ccbsActors').CcbsChange) {
    if (this.live) this.live.ccbsChange(id, look, ch);
    else this.pendingCcbs.push(() => this.live?.ccbsChange(id, look, ch));
  }
  private pendingCcbs: (() => void)[] = [];

  /** Set a variable on every copy of an object. game.setVarOf("Bug", "speed", 3) */
  setVarOf(objectName: string, name: string, value: any) {
    for (const i of this.all(objectName)) i.vars[name] = value;
  }

  /** Create a new instance of an object by name. Returns it (or null). */
  spawn(names: Names, x: number, y: number): GameInstance | null {
    let name = this.namesOf(names);
    // ("Rock, Pebble": one of these, at random)
    if (name.includes(',')) { const names = name.split(',').map((n) => n.trim()).filter(Boolean); name = names[Math.floor(Math.random() * names.length)] ?? name; }
    const obj = this.project.objects.find((o) => o.name === name);
    if (!obj) { this.log(`spawn: no node named "${name}"`, 'error'); return null; }
    const inst = this.addInstance(obj, x, y);
    // 🚪 made off the screen (a pipe coming in from the right): "When it leaves the screen" waits until it has
    // been on the screen, so it isn't destroyed the moment it's made
    if (inst) inst.wasOnScreen = inst.x + inst.w > 0 && inst.x < this.width && inst.y + inst.h > 0 && inst.y < this.height;
    return inst;
  }

  // ============================================================
  // 🎱 PHYSICS (physics/): the game's world, made the first time a copy gets a body (self.makeBody), one a room.
  // Each frame, after every copy's events and its own moving, what your blocks changed is handed to the world (a
  // new place, a new speed, a dragged cup's new place), the world steps, and each body's copy is put where it is.
  // ============================================================
  /** 🎱 The physics world (null until a body is made in this room). */
  physics: PhysicsWorld | null = null;
  /** 💥 How hard the bump being run met (px a frame, along the contact): a loud clack, a crack. */
  impact = 0;
  private bodyWarned = false;

  /** 🎱 The world's pull down, px a frame² (the game's 🎱 Physics gravity to start). */
  get physicsGravity() { return this.physics ? this.physics.gravity / 3600 : physicsOf(this.project.settings.physics).gravity; }
  set physicsGravity(g: number) { const n = Number(g); if (!Number.isFinite(n)) return; (this.physics ??= makeWorld(this.project.settings.physics)).gravity = Math.max(-5, Math.min(5, n)) * 3600; }

  /** 🎱 Give a copy a body (self.makeBody). */
  addBody(inst: GameInstance, opts: BodyOptions = {}): boolean {
    if (!inst.alive) return false;
    if (this.is3d) { if (!this.bodyWarned) { this.bodyWarned = true; this.log('🎱 Physics bodies are 2D for now: not in a 3D room', 'error'); } return false; }
    const w = (this.physics ??= makeWorld(this.project.settings.physics));
    if (!w.has(inst.id) && w.count() >= physicsOf(this.project.settings.physics).most) return false;
    const kind = opts.kind === 'fixed' || opts.kind === 'moved' ? opts.kind : 'falls';
    inst.phys = { opts: { ...opts }, kind, w: inst.w, h: inst.h, x: NaN, y: NaN, a: NaN, vx: NaN, vy: NaN };
    this.bodyIn(w, inst);
    return true;
  }

  /** (its body put in the world as it is now) */
  private bodyIn(w: PhysicsWorld, inst: GameInstance) {
    const b = inst.phys!;
    const spec: ShapeSpec = { shape: b.opts.shape ?? 'round', w: inst.w, h: inst.h };
    if (spec.shape === 'path') {
      const path = this.rooms[this.roomIndex]?.paths?.find((p) => p.name === b.opts.path);
      if (!path) this.log(`🎱 a track's path "${b.opts.path ?? ''}" isn't in this room`, 'error');
      spec.points = (path?.points ?? []).map((p) => ({ x: p.x - inst.cx, y: p.y - inst.cy }));
      spec.closed = !!path?.closed;
    }
    const a = inst.angleUsed ? -inst.angle * Math.PI / 180 : 0;
    w.add(inst.id, spec, b.opts, inst.cx, inst.cy, a);
    if (b.kind === 'falls' && (inst.hspeed || inst.vspeed)) w.setSpeed(inst.id, inst.hspeed * 60, inst.vspeed * 60);
    b.w = inst.w; b.h = inst.h; b.x = inst.cx; b.y = inst.cy; b.a = a; b.vx = inst.hspeed; b.vy = inst.vspeed;
  }

  /** 🎱 Its body taken away. */
  dropBodyOf(inst: GameInstance) {
    if (!inst.phys) return;
    this.physics?.remove(inst.id);
    inst.phys = null;
  }

  /** 🎱 Its body's bounce, friction, weight or gravity changed. */
  tuneBody(inst: GameInstance, opts: BodyOptions) {
    if (!inst.phys || !opts) return;
    for (const k of ['bounce', 'friction', 'weight', 'gravity'] as const) if (opts[k] !== undefined) inst.phys.opts[k] = opts[k];
    this.physics?.tune(inst.id, opts);
  }

  /** 🎱 Its body resting (asleep). */
  bodyResting(inst: GameInstance) { return !!inst.phys && !!this.physics?.pose(inst.id)?.asleep; }

  /** 🎱 The world stepped: what changed handed over, the world moved on, each copy put where its body is. */
  private stepPhysics() {
    const w = this.physics;
    if (!w) return;
    const bodies = this.instances.filter((i) => i.phys);
    for (const i of bodies) {
      const b = i.phys!;
      if (!i.alive) { w.remove(i.id); i.phys = null; continue; }
      // (made again: a new size, or the world started afresh in a new room)
      if (!w.has(i.id) || i.w !== b.w || i.h !== b.h) { const vx = i.hspeed, vy = i.vspeed; w.remove(i.id); i.hspeed = vx; i.vspeed = vy; this.bodyIn(w, i); continue; }
      const cx = i.cx, cy = i.cy, a = i.angleUsed ? -i.angle * Math.PI / 180 : 0;
      const movedTo = Math.abs(cx - b.x) > 1e-3 || Math.abs(cy - b.y) > 1e-3 || Math.abs(a - b.a) > 1e-5;
      if (b.kind === 'falls') {
        if (movedTo) w.place(i.id, cx, cy, a);
        if (i.hspeed !== b.vx || i.vspeed !== b.vy) w.setSpeed(i.id, i.hspeed * 60, i.vspeed * 60);
      } else if (movedTo) w.moveTo(i.id, cx, cy, a);
    }
    w.step(this.dt);
    for (const i of bodies) {
      const b = i.phys;
      if (!b || !i.alive) continue;
      const p = w.pose(i.id);
      if (!p) continue;
      if (b.kind === 'falls') {
        i.x = p.x - i.w / 2; i.y = p.y - i.h / 2;
        if (b.opts.spins !== false && (b.opts.shape ?? 'round') !== 'path') i.angle = -p.a * 180 / Math.PI;
        i.hspeed = p.vx / 60; i.vspeed = p.vy / 60;
      }
      b.x = i.cx; b.y = i.cy; b.a = i.angleUsed ? -i.angle * Math.PI / 180 : 0; b.vx = i.hspeed; b.vy = i.vspeed;
    }
    // 💥 bumps: "When it bumps into …" on both, the other as other
    const bumps = w.bumps();
    if (bumps.length && this.listensFor('bump')) {
      const byId = new Map(bodies.map((i) => [i.id, i]));
      for (const m of bumps) {
        const a = byId.get(m.a), b = byId.get(m.b);
        if (!a || !b) continue;
        this.impact = m.speed / 60;
        for (const [me, other] of [[a, b], [b, a]] as const) {
          if (!me.alive) continue;
          for (const ev of this.events.get(me.obj.id) ?? []) if (ev.def.type === 'bump' && (!ev.def.param || this.isA(other, ev.def.param))) this.run(ev, me, other);
        }
      }
      this.impact = 0;
    }
  }

  /**
   * ☝️ The first time `who` does this at `at` (a gate: each ball once): true once, then false -- for its copies too,
   * which are made with what it has done (self.vars._once).
   */
  firstTime(who: unknown, at: unknown): boolean {
    if (!(who instanceof GameInstance)) return false;
    const key = at instanceof GameInstance ? `#${at.id}` : String(at ?? '');
    const list: unknown[] = Array.isArray(who.vars._once) ? who.vars._once : (who.vars._once = []);
    if (list.includes(key)) return false;
    list.push(key);
    return true;
  }

  /**
   * 👯 Copies of a copy (a ball through a ×3 gate is three): made where it is, with its variables (a list or a
   * table in them copied, not shared), its size, turn and look, its speed (each a little different by `spread`, px
   * a frame) and, if it has one, its body. Fewer if the game's most bodies are reached. The copies made.
   */
  copyOf(what: unknown, n: unknown = 1, spread: unknown = 1): GameInstance[] {
    const src = what instanceof GameInstance ? what : null;
    const made: GameInstance[] = [];
    if (!src || !src.alive) return made;
    const count = Math.max(0, Math.min(500, Math.floor(Number(n) || 0))), sp = Math.max(0, Number(spread) || 0);
    const most = physicsOf(this.project.settings.physics).most;
    for (let k = 0; k < count; k++) {
      if (src.phys && (this.physics?.count() ?? 0) >= most) break;
      const c = this.addInstance(src.obj, src.x, src.y);
      for (const [key, v] of Object.entries(src.vars)) c.vars[key] = Array.isArray(v) ? v.slice() : v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype ? { ...v } : v;
      c.w = src.w; c.h = src.h;
      if (src.angleUsed) c.angle = src.angle;
      c.color = src.color; c.emoji = src.emoji;
      // (each a little apart, going a little differently: they don't stay one on top of the other)
      const turn = Math.random() * Math.PI * 2, off = Math.min(src.w, src.h) * 0.15;
      c.x = src.x + Math.cos(turn) * off; c.y = src.y + Math.sin(turn) * off;
      c.hspeed = src.hspeed + (Math.random() * 2 - 1) * sp; c.vspeed = src.vspeed + (Math.random() * 2 - 1) * sp * 0.5;
      if (src.phys && !c.phys) c.makeBody(src.phys.opts);
      made.push(c);
    }
    return made;
  }

  // ============================================================
  // ⚔️ TURN BATTLES (turnBattle.ts): two teams (a copy's `team` variable) take turns in speed order, round after
  // round, until one has no one standing. "When its turn starts" rings on each unit as its turn comes; it ends its turn
  // (game.endTurn) when it's done -- after its lunge, its shot, the player's tap. Then "When the battle is won / lost".
  // ============================================================
  /** ⚔️ The turn battle in this room (null: none going on). */
  battle: TurnBattle<GameInstance> | null = null;
  private battleNext = -1;
  private battleDelay = 0.5;

  /**
   * ⚔️ Start a turn battle: `us` (the player's team) against `them`, `delay` seconds between one turn's end and the
   * next one's start. The first turn starts after that delay.
   */
  startBattle(us: unknown = 'heroes', them: unknown = 'foes', delay: unknown = 0.5) {
    this.battle = new TurnBattle<GameInstance>(String(us || 'heroes'), String(them || 'foes'));
    this.battleDelay = Math.max(0, Math.min(10, Number(delay) || 0));
    this.battleNext = this.time + this.battleDelay;
    this.turnDone = false;
  }
  /** ⚔️ The unit whose turn it is has ended it (it's still game.turn until the next starts). */
  turnDone = false;
  /** ⚔️ Whose turn it is -- acting, or finishing (null: none yet, or no battle). */
  get turn(): GameInstance | null { return this.battle?.current ?? null; }
  /** ⚔️ The battle's round (1 the first; 0: none). */
  get round() { return this.battle?.round ?? 0; }
  /** ⚔️ The player's team in the battle ('' none). */
  get battleUs() { return this.battle?.us ?? ''; }
  /** ⚔️ '' going on (or none), 'won' or 'lost'. */
  get battleOver() { return this.battle?.over ?? ''; }
  /** ⚔️ End the turn of `who` (blank: whoever's it is); the next starts `after` seconds on (the battle's delay). */
  endTurn(who?: unknown, after?: unknown) {
    const b = this.battle;
    if (!b || b.over || !b.current || this.turnDone) return;
    if (who instanceof GameInstance && who !== b.current) return;
    // (its turn is done; it stays game.turn -- its lunge, its ▼ -- until the next starts)
    this.turnDone = true;
    const a = Number(after);
    this.battleNext = this.time + (Number.isFinite(a) ? Math.max(0, a) : this.battleDelay);
  }
  /** ⚔️ Its team's foes or allies (`side`) standing now. */
  sideOf(from: GameInstance | null, side: 'foes' | 'allies' = 'foes'): GameInstance[] {
    const b = this.battle, mine = from ? TurnBattle.teamOf(from) : '';
    const us = b?.us ?? 'heroes', them = b?.them ?? 'foes';
    const team = side === 'allies' ? mine : mine === them ? us : mine === us ? them : '';
    return this.instances.filter((i) => TurnBattle.standing(i) && (team ? TurnBattle.teamOf(i) === team : TurnBattle.teamOf(i) !== mine && TurnBattle.teamOf(i) !== ''));
  }
  /**
   * ⚔️ A unit to act on: of its foes (or its `allies`) the 'front' (nearest it), 'random', 'weakest' (least hp),
   * 'strongest' (most hp), 'hurt' (most hp missing: who to heal). null if there's none.
   */
  pickUnit(from: unknown, how: unknown = 'front', side: unknown = 'foes'): GameInstance | null {
    const me = from instanceof GameInstance ? from : null;
    const list = this.sideOf(me, side === 'allies' ? 'allies' : 'foes').filter((u) => side !== 'allies' || u !== me || how === 'hurt' || how === 'weakest');
    if (!list.length) return null;
    const hp = (u: GameInstance) => Number(u.vars.hp) || 0;
    switch (String(how)) {
      case 'random': return list[Math.floor(Math.random() * list.length)];
      case 'weakest': return list.reduce((a, u) => (hp(u) < hp(a) ? u : a));
      case 'strongest': return list.reduce((a, u) => (hp(u) > hp(a) ? u : a));
      case 'hurt': { const gone = (u: GameInstance) => (Number(u.vars.hpMax) || hp(u)) - hp(u); return list.reduce((a, u) => (gone(u) > gone(a) ? u : a)); }
      default: return me ? list.reduce((a, u) => (Math.hypot(u.cx - me.cx, u.cy - me.cy) < Math.hypot(a.cx - me.cx, a.cy - me.cy) ? u : a)) : list[0];
    }
  }
  /** ⚔️ One of its foes (or `allies`) under the finger's last tap (null: none there). */
  tappedUnit(from: unknown, side: unknown = 'foes'): GameInstance | null {
    const me = from instanceof GameInstance ? from : null;
    const list = this.sideOf(me, side === 'allies' ? 'allies' : 'foes');
    for (let k = list.length - 1; k >= 0; k--) if (this.masks.inside(list[k], this.pointer.x, this.pointer.y)) return list[k];
    return null;
  }
  /** ⚔️ The standing unit (of a team: blank any) under a point -- what the player tapped. */
  unitAt(x: unknown, y: unknown, team: unknown = ''): GameInstance | null {
    const px = Number(x), py = Number(y), t = String(team ?? '');
    if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
    for (let k = this.instances.length - 1; k >= 0; k--) {
      const i = this.instances[k];
      if (TurnBattle.standing(i) && TurnBattle.teamOf(i) !== '' && (!t || TurnBattle.teamOf(i) === t) && this.masks.inside(i, px, py)) return i;
    }
    return null;
  }
  /** (a shot drawn flying from a place to a thing, then `land`) */
  flyShot(emoji: unknown, x: number, y: number, to: GameInstance, seconds: number, land: () => void) {
    this.shots.push({ emoji: String(emoji || '✨'), x, y, to, t: 0, dur: Math.max(0.05, seconds), land });
  }
  private shots: { emoji: string; x: number; y: number; to: GameInstance; t: number; dur: number; land: () => void }[] = [];
  /** ⚔️ Each frame: the battle over yet (its events rung), and the next turn started once its time has come. */
  private stepBattle() {
    for (const s of this.shots) { s.t += this.dt; if (s.t >= s.dur) s.land(); }
    this.shots = this.shots.filter((s) => s.t < s.dur);
    const b = this.battle;
    if (!b) return;
    if (!b.over) {
      const over = b.check(this.instances);
      if (over) {
        const type = over === 'won' ? 'battleWon' : 'battleLost';
        if (this.listensFor(type)) for (const i of this.instances.slice()) if (i.alive) this.runType(i, type);
        return;
      }
    } else return;
    // (its unit fell in its own turn: the turn is over)
    if (b.current && !this.turnDone && !TurnBattle.standing(b.current)) this.endTurn(b.current, 0.3);
    if ((b.current && !this.turnDone) || this.battleNext < 0 || this.time < this.battleNext) return;
    this.battleNext = -1;
    this.turnDone = false;
    const u = b.next(this.instances);
    if (!u) return;
    // (a unit with nothing to do on its turn passes it)
    if (!(this.events.get(u.obj.id) ?? []).some((e) => e.def.type === 'turnStart')) { this.endTurn(u, 0); return; }
    this.runType(u, 'turnStart');
  }

  /** All live instances of an object. */
  all(name: Names) { const n = this.namesOf(name); return this.instances.filter((i) => i.alive && this.isA(i, n)); }

  // ============================================================
  // 🏷️ NAMES IN CODE (names.ts): a node's name is all its copies (Ship.range += 10), an ID one copy
  // (Player_Ship1.hp), global the game's variables; a list of nodes ([Rock, Pebble]) goes anywhere a node's
  // name does.
  // ============================================================
  /** "Rock, Pebble" from a node's name, a node (Rock), a copy, or a list of them ([Rock, Pebble], ['Rock', 'Pebble']). */
  namesOf(what: unknown): string {
    if (typeof what === 'string') return what;
    if (what == null) return '';
    if (Array.isArray(what)) return what.map((w) => this.namesOf(w)).filter(Boolean).join(', ');
    if (what instanceof GameInstance) return what.name;
    const node = (what as { [NODE]?: string })[NODE];
    if (typeof node === 'string') return node;
    return String(what);
  }
  /** 🏷️ Live copies by ID. */
  readonly tags = new Map<string, GameInstance>();
  /** The names code can type for nodes and IDs (what `names` answers for). */
  private readonly nameSet = new Set<string>(['global', 'player']);
  private nodeRefs = new Map<string, unknown>();
  private missing = new Map<string, unknown>();
  /** A node in code: reading gives its first copy's, setting sets every copy's; a method runs on each. */
  nodeRef(name: string): unknown {
    let r = this.nodeRefs.get(name);
    if (r) return r;
    const game = this;
    r = new Proxy({}, {
      get(_t, k) {
        if (k === NODE) return name;
        if (k === Symbol.toPrimitive || k === 'toString' || k === 'valueOf') return () => name;
        if (typeof k === 'symbol') return undefined;
        if (k === 'count') return game.count(name);
        // (Ship.body.bellyWidth = 10: every copy's, as Ship.x = 10 is; read, its first copy's)
        if (k === 'body') return game.nodeBody(name);
        const list = game.all(name);
        const first = list[0];
        const v = first ? (first as any)[k] : game.varOf(name, k);
        if (typeof v === 'function') return (...args: unknown[]) => { let out; for (const i of list) out = (i as any)[k](...args); return out; };
        return v;
      },
      set(_t, k, v) { if (typeof k === 'string') for (const i of game.all(name)) (i as any)[k] = v; return true; },
    });
    this.nodeRefs.set(name, r);
    return r;
  }
  /**
   * 🫀 Each copy with a live body: how many of her baby's kicks show now (self.kicks). And the drawer is told which
   * copies keep theirs: any other is let go at once (destroyed, the game restarted, turned off by a block).
   */
  /**
   * 🔔 Each model copy's clip moments since last frame: the markers reached (When its animation reaches a marker) and a
   * clip played once that ended (When its animation ends); a clip over the rest that ended is let go.
   */
  private readClipMoments() {
    if (!this.live) return;
    for (const inst of this.instances) {
      if (!inst.isModel) continue;
      const m = this.live.takeClipMoments(inst.id);
      inst.markersHit = m?.hits ?? [];
      if (!m) continue;
      if (m.ended && m.ended === inst.over) inst.over = '';
      const evs = this.events.get(inst.obj.id) ?? [];
      for (const ev of evs) {
        if (ev.def.type === 'animMarker' && m.hits.length && (!ev.def.param || m.hits.includes(ev.def.param))) this.run(ev, inst, null);
        else if (ev.def.type === 'animEnd' && m.ended && (!ev.def.param || ev.def.param === m.ended)) this.run(ev, inst, null);
      }
    }
  }

  private readKicks() {
    if (!this.live) return;
    const keep = this.bodiesKept;
    keep.clear();
    for (const inst of this.instances) {
      if (!inst.isModel) continue;
      if (!inst.alive || !inst.liveBody) { if (inst.kicks || inst.handsOnBelly || inst.kicked) { inst.kicks = 0; inst.handsOnBelly = 0; inst.kicked = 0; } continue; }
      keep.add(inst.id);
      const st = this.live.liveBodyState(inst.id);
      inst.kicks = st.kicks;
      inst.handsOnBelly = st.hands;
      inst.kicked = this.live.takeKicks(inst.id);
    }
    this.live.keepLiveBodies(keep);
  }
  /** (the copies keeping a live body this frame: readKicks) */
  private bodiesKept = new Set<number>();
  /** A node's body controls (Ship.body.x): read from its first copy, set on every copy. */
  private nodeBodies = new Map<string, Record<string, number>>();
  nodeBody(name: string): Record<string, number> {
    let r = this.nodeBodies.get(name);
    if (r) return r;
    r = new Proxy({}, {
      get: (_t, k) => (typeof k === 'string' ? this.all(name)[0]?.bodyControl(k) : undefined),
      set: (_t, k, v) => { if (typeof k === 'string') for (const i of this.all(name)) i.setBodyControl(k, v as number); return true; },
    }) as Record<string, number>;
    this.nodeBodies.set(name, r);
    return r;
  }
  /** An ID that isn't in the game now: reads nothing, sets nothing, and says so once. */
  private missingRef(id: string): unknown {
    let r = this.missing.get(id);
    if (r) return r;
    const warn = () => this.warnOnce(id === 'player' ? '🎮 player: nobody is controlled (tick 🎮 Playable on a node)' : `🏷️ ${id} isn't in this room (or is gone): nothing done`);
    r = new Proxy({}, {
      get(_t, k) { if (typeof k === 'symbol') return undefined; if (k === 'alive') return false; warn(); return k === 'alive' ? false : k === 'vars' ? {} : () => undefined; },
      set() { warn(); return true; },
    });
    this.missing.set(id, r);
    return r;
  }
  /**
   * The outermost scope of every bit of code: `global`, node names and IDs, and GameMaker's vk_ keys. Asked
   * only for names that aren't a variable (its own or the game's): those come first.
   */
  readonly names: object = new Proxy({}, {
    has: (_t, k) => typeof k === 'string' && (this.nameSet.has(k) || GAME_WORDS.has(k) || k in GML_KEYS || k in this.gml || (k in GML_SELF && !!this.curSelf)),
    get: (_t, k) => {
      if (typeof k !== 'string') return undefined;
      if (k === 'global') return this.vars;
      // (GameMaker's score, lives and health: the game's own -- an If on "score" said "score is not defined", found
      // playtesting; a variable of yours with the same name still comes first)
      if (GAME_WORDS.has(k) && !this.nameSet.has(k)) return (this as any)[k];
      if (k === 'player') return this.controlled ?? this.missingRef('player');
      if (k in GML_KEYS) return GML_KEYS[k];
      if (k in this.gml) return this.gml[k];
      if (k in GML_SELF && this.curSelf) return (this.curSelf as any)[GML_SELF[k]];
      const t = this.tags.get(k);
      if (t) return t.alive ? t : this.missingRef(k);
      const node = this.nodeNames.get(k);
      if (node !== undefined) return this.nodeRef(node);
      return this.missingRef(k);
    },
    // (GameMaker's x += 4, speed = 2, image_angle = 90: about the copy whose code is running)
    set: (_t, k, v) => {
      if (typeof k === 'string' && GAME_WORDS.has(k) && !this.nameSet.has(k)) (this as any)[k] = v;
      else if (typeof k === 'string' && k in GML_SELF && this.curSelf) (this.curSelf as any)[GML_SELF[k]] = v;
      return true;
    },
  });
  /**
   * 🟢 GameMaker's own words in code, and the finders (nearest('Rock'), nearest(global.debris)): about the copy
   * whose code is running. A variable of yours with the same name comes first.
   */
  readonly gml: Record<string, (...a: any[]) => any> = (() => {
    const me = () => this.curSelf;
    const one = (t: unknown) => (t == null ? me() : t);
    return {
      take_control: (w: unknown) => this.takeControl(w),
      lock_turn: (on: boolean | 'toggle' = true) => me()?.lockTurn(on) ?? false,
      wobble: (min = -1, max = 1, speed = 1, lane = 0) => me()?.noise(min, max, speed, lane) ?? (min + max) / 2,
      control_next: () => this.controlNext(),
      control_previous: () => this.controlPrev(),
      is_controlled: (w?: unknown) => (w == null ? this.isControlled(me()) : w instanceof GameInstance ? this.isControlled(w) : this.all(w).some((i) => this.isControlled(i))),
      nearest: (w: unknown, range = 0) => me()?.find(w, 'nearest', range) ?? null,
      farthest: (w: unknown, range = 0) => me()?.find(w, 'farthest', range) ?? null,
      randomOne: (w: unknown, range = 0) => me()?.find(w, 'random', range) ?? null,
      instance_destroy: (t?: unknown) => { const x = one(t); if (x instanceof GameInstance) x.destroy(); else if (x && (x as any).alive !== false) this.destroyAll(x); },
      instance_exists: (t: unknown) => (t instanceof GameInstance ? t.alive : t == null || (t as any).alive === false ? false : this.count(t) > 0),
      instance_number: (t: unknown) => this.count(t),
      instance_nearest: (x: number, y: number, t: unknown) => this.nearestTo(x, y, t),
      instance_furthest: (x: number, y: number, t: unknown) => { let b: GameInstance | null = null, bd = -1; for (const i of this.all(t)) { const d = Math.hypot(i.cx - x, i.cy - y); if (d > bd) { bd = d; b = i; } } return b; },
      instance_create_layer: (x: number, y: number, _layer: unknown, t: unknown) => this.spawn(t, x, y),
      instance_create_depth: (x: number, y: number, _depth: unknown, t: unknown) => this.spawn(t, x, y),
      instance_place: (x: number, y: number, t: unknown) => { const m = me(); if (!m) return null; const ox = m.x, oy = m.y; m.x = x; m.y = y; const hit = this.all(t).find((i) => i !== m && m.touches(i)) ?? null; m.x = ox; m.y = oy; return hit; },
      place_meeting: (x: number, y: number, t: unknown) => !!(this.gml.instance_place(x, y, t)),
      distance_to_object: (t: unknown) => me()?.distanceTo(t as any) ?? Infinity,
      distance_to_point: (x: number, y: number) => { const m = me(); return m ? Math.hypot(x - m.cx, y - m.cy) : Infinity; },
      point_distance: (x1: number, y1: number, x2: number, y2: number) => Math.hypot(x2 - x1, y2 - y1),
      point_direction: (x1: number, y1: number, x2: number, y2: number) => this.pointDirection(x1, y1, x2, y2),
      lengthdir_x: (l: number, d: number) => this.lengthdirX(l, d),
      lengthdir_y: (l: number, d: number) => this.lengthdirY(l, d),
      angle_difference: (a: number, b: number) => this.angleDifference(a, b),
      random_range: (a: number, b: number) => this.random(a, b),
      irandom_range: (a: number, b: number) => this.irandom(a, b),
      choose: (...a: unknown[]) => a[Math.floor(Math.random() * a.length)],
      clamp: (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)),
      lerp: (a: number, b: number, t: number) => a + (b - a) * t,
      abs: Math.abs, sign: Math.sign, round: Math.round, floor: Math.floor, ceil: Math.ceil, sqrt: Math.sqrt, min: Math.min, max: Math.max, power: Math.pow,
      sqr: (v: number) => v * v,
      dsin: (d: number) => Math.sin((d * Math.PI) / 180), dcos: (d: number) => Math.cos((d * Math.PI) / 180),
      keyboard_check: (k: unknown) => this.keyHeld(String(k)),
      keyboard_check_pressed: (k: unknown) => this.keyPressed(String(k)),
      keyboard_check_released: (k: unknown) => this.keyReleased(String(k)),
      ord: (c: unknown) => String(c),
      string: (v: unknown) => String(v),
      real: (v: unknown) => Number(v),
      show_debug_message: (...m: unknown[]) => this.log(m.map(String).join(' '), 'info'),
      array_length: (a: unknown[]) => (Array.isArray(a) ? a.length : 0),
      array_push: (a: unknown[], ...v: unknown[]) => { if (Array.isArray(a)) a.push(...v); },
      room_restart: () => this.restartRoom(),
      room_goto_next: () => this.nextRoom(),
      game_restart: () => this.restart(),
    };
  })();
  /** (a node's name as code types it → its name: Big_Rock → "Big Rock") */
  private nodeNames = new Map<string, string>();
  /** Know the project's node names, IDs and variables' names (before playing). */
  private learnNames() {
    for (const o of this.project.objects) { const c = codeName(o.name); if (!this.nodeNames.has(c)) this.nodeNames.set(c, o.name); this.nameSet.add(c); }
    for (const id of allIds(this.project)) { this.nameSet.add(id); this.placedIds.add(id); }
    // (a variable's name typed after a dot -- self.range, other.hp, Ship.range -- reads and sets that variable)
    const used = new Set<string>();
    const scan = (v: unknown, key = ''): void => {
      if (typeof v === 'string') {
        if (/^(name|list|into|item)$/.test(key) && /^[A-Za-z_$][\w$]*$/.test(v)) used.add(v);
        for (const m of v.matchAll(/\.\s*([A-Za-z_$][\w$]*)/g)) used.add(m[1]);
      } else if (Array.isArray(v)) v.forEach((x) => scan(x));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) scan(x, k);
    };
    for (const o of this.project.objects) { scan(o.events); scan(behaviourEvents(o)); scan(mechanicEvents(o, this.project)); scan(o.ui); for (const v of o.vars ?? []) used.add(v.name); }
    for (const v of this.project.globals ?? []) used.add(v.name);
    this.varNames = [...used];
  }
  private varNames: string[] = [];
  /** (the IDs placed in the project's rooms; and the next number for a made copy of each node) */
  private placedIds = new Set<string>();
  private tagNext = new Map<string, number>();
  /** A copy's ID: a placed one keeps the room's; a made one gets its node's name + the next free number. */
  private tagCopy(inst: GameInstance, id?: string) {
    if (!id || this.tags.get(id)?.alive) {
      const b = idBase(inst.obj);
      let n = this.tagNext.get(b) ?? 1;
      while (this.tags.has(b + n) || this.nameSet.has(b + n)) n++;
      id = b + n;
      this.tagNext.set(b, n + 1);
    }
    inst.tag = id;
    this.tags.set(id, inst);
    this.nameSet.add(id);
    if (this.varNames.length) { for (const n of this.varNames) varAccessor(inst, n); this.varNames = []; }
  }

  /** 🧩 Whether a copy is of this object, or of an object whose parent (or its parent…) is it. */
  /**
   * 📏 How far apart two things are (px): a copy (its middle), the finger / mouse (game.pointer), or a point
   * {x, y}. Infinity if either is missing (no such object).
   */
  dist(a: Spot | null | undefined, b: Spot | null | undefined): number {
    if (!a || !b) return Infinity;
    const ax = 'cx' in a ? a.cx : a.x, ay = 'cy' in a ? a.cy : a.y, bx = 'cx' in b ? b.cx : b.x, by = 'cy' in b ? b.cy : b.y;
    return Math.hypot(ax - bx, ay - by);
  }
  /** (a copy, or not: a point or the finger) */
  isThing(v: unknown): v is GameInstance { return v instanceof GameInstance; }
  isA(i: GameInstance, names: Names): boolean {
    const name = typeof names === 'string' ? names : this.namesOf(names);
    // ("Rock, Pebble": any of these)
    if (name.includes(',')) return name.split(',').some((n) => { const t = n.trim(); return !!t && this.isA(i, t); });
    return i.name === name || (this.kinds.get(i.obj.id)?.has(name) ?? false);
  }
  /** (each object's parents' names, for isA) */
  private kinds = new Map<string, Set<string>>();

  /** How many of an object are alive. */
  count(name: Names) { return this.all(name).length; }
  // ============================================================
  // 🎮 PLAYER CONTROL: which playable copy the player drives. A node ticked "🎮 Playable" can be controlled;
  // the one controlled now gets the input (sticks, keys, actions, a controller) -- every other playable copy
  // reads none (its events run as normal: AI, or idle). Switching moves the camera with it, and `player` in
  // code and UI ({player.hp}) means the controlled one. One player now: slots are kept for more later.
  // ============================================================
  /** Who each player controls (slot 0: the player; more slots, later: multiplayer, more controllers). */
  readonly control: (GameInstance | null)[] = [null];
  /** 🎮 The copy the player controls now (null: none). */
  get controlled(): GameInstance | null { const c = this.control[0]; return c && c.alive ? c : null; }
  /** 🎮 Every copy that can be played (its node is ticked Playable), in a steady order. */
  get players(): GameInstance[] { return this.instances.filter((i) => i.alive && i.obj.playable).sort((a, b) => a.id - b.id); }
  /** Is this copy controlled by a player (slot 0 by default)? */
  isControlled(i: GameInstance | null | undefined, slot = 0): boolean { return !!i && this.control[slot] === i && i.alive; }
  /**
   * 🎮 Take control of a copy: itself, its ID, a node (its first copy -- or the nearest to the one controlled
   * now), or 'next' / 'previous' (round the playable ones). Returns the copy now controlled.
   */
  takeControl(who: unknown, slot = 0): GameInstance | null {
    let to: GameInstance | null = null;
    if (who === 'next' || who === 'previous' || who === 'prev') return this.controlStep(who === 'next' ? 1 : -1, slot);
    if (who instanceof GameInstance) to = who;
    else if (typeof who === 'string' && this.tags.get(who)?.alive) to = this.tags.get(who)!;
    else if (who != null) {
      const list = this.all(who).filter((i) => i.obj.playable);
      const from = this.control[slot];
      to = from ? list.sort((a, b) => Math.hypot(a.cx - from.cx, a.cy - from.cy) - Math.hypot(b.cx - from.cx, b.cy - from.cy))[0] ?? null : list[0] ?? null;
    }
    if (!to || !to.alive) return this.control[slot] ?? null;
    if (!to.obj.playable) { this.warnOnce(`🎮 ${to.tag || to.name} isn't playable: tick 🎮 Playable on ${to.name} first`); return this.control[slot] ?? null; }
    const from = this.control[slot];
    if (from === to) return to;
    this.control[slot] = to;
    // 🎥 the camera goes with it (when it was following the one controlled before, or the player)
    if (slot === 0 && (this.cam.followName === '@player' || (from && this.cam.follow === from))) { this.cam.follow = to; if (this.cam.followName !== '@player') this.cam.followName = to.name; }
    // (🎥 a 3D camera on the player's one: straight to this one, looking the way it last looked -- Galaxy Defenders'
    //  🔄 swap: "they need to save and resume their last camera position per character")
    if (slot === 0 && this.cam3dNow()?.node === '@player') this.snap3d();
    // (its events: "When I lose control" on the one before, "When I get control" on this one)
    if (from && from.alive) for (const ev of this.events.get(from.obj.id) ?? []) if (ev.def.type === 'lostControl') this.run(ev, from, to);
    for (const ev of this.events.get(to.obj.id) ?? []) if (ev.def.type === 'gotControl') this.run(ev, to, from);
    return to;
  }
  /** 🎮 Control the next (1) or previous (-1) playable copy. */
  controlStep(by: number, slot = 0): GameInstance | null {
    const list = this.players;
    if (!list.length) return null;
    const at = list.indexOf(this.control[slot] as GameInstance);
    return this.takeControl(list[((at < 0 ? (by > 0 ? -1 : 0) : at) + by + list.length) % list.length], slot);
  }
  controlNext() { return this.controlStep(1); }
  controlPrev() { return this.controlStep(-1); }
  /** (the code running now may read the player's input: not a playable copy that isn't controlled) */
  inputOk(): boolean { return this.takesInput(this.curSelf); }
  /** Does this copy get the player's input? (Any copy, when it's not playable; a playable one only while controlled.) */
  takesInput(i: GameInstance | null): boolean { return !i || !i.obj.playable || this.inputSlots.includes(i); }
  /** (who hears the input this frame: control as the frame began -- a switch this frame takes effect next frame, so
   *  the copy just handed control doesn't read the same key press and hand it straight back) */
  private inputSlots: (GameInstance | null)[] = [null];
  /** 🎮 Who's controlled as a room starts: the game's choice (an ID or a node), else the first playable copy placed. */
  private startControl() {
    const now = this.control[0];
    // (kept only if it's in this room: after ↻, Restart this room, Play again or the next level, control was still
    // on the copy left behind, and the new one couldn't be moved -- found playtesting)
    if (now && now.alive && this.instances.includes(now)) return;
    this.control[0] = null;
    const want = this.project.settings.startControl;
    const list = this.players;
    if (!list.length) return;
    const pick = (want && (this.tags.get(want)?.alive ? this.tags.get(want)! : list.find((i) => i.name === want))) || list[0];
    this.takeControl(pick);
  }
  /** 🔗 The copies riding on a copy now. */
  childrenOf(i: GameInstance): GameInstance[] { return this.instances.filter((c) => c.alive && c.attachedTo === i); }
  /** 🔗 Put a rider where it rides on its carrier (and turned with it, if it turns with it). */
  placeAttached(i: GameInstance) {
    // (📍 one on a point: points.ts)
    if (i.attachAt) { placeRider(i, this.time, 0); return; }
    const to = i.attachedTo;
    if (!to) return;
    const h = to.heading * Math.PI / 180, ox = i.attachOff.x, oy = i.attachOff.y;
    const cx = to.cx + Math.cos(h) * ox - Math.sin(h) * oy, cy = to.cy - Math.sin(h) * ox - Math.cos(h) * oy;
    i.x = cx - i.w / 2; i.y = cy - i.h / 2; i.hspeed = i.vspeed = 0;
    const want = to.heading + i.attachAngle;
    if (i.attachMode === 'with' || i.attachLock) { i.angle = want; i.attachSet = i.angle; return; }
    if (i.attachMode !== 'follow') return;
    // (aimed by something else since the last frame -- a stick, Face the nearest: it keeps that aim for now)
    const off = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180;
    if (i.attachSet !== null && Math.abs(off(i.angle, i.attachSet)) > 0.01) i.attachAimed = this.time;
    const back = i.attachSet === null || (i.attachBack > 0 && this.time - i.attachAimed >= i.attachBack) || i.attachAimed === -Infinity;
    if (back) {
      const d = off(want, i.angle), step = 6 * this.dt * 60;
      i.angle = i.angle + Math.sign(d) * Math.min(Math.abs(d), step);
    }
    i.attachSet = i.angle;
  }
  /** 👣 Trail marks on the ground: where, which way, what, how big, when, how long. */
  readonly marks: { x: number; y: number; a: number; mark: string; size: number; born: number; life: number }[] = [];
  addMark(x: number, y: number, a: number, mark: string, size: number, life: number) {
    this.marks.push({ x, y, a, mark, size, born: this.time, life: Math.max(0.1, life) });
    if (this.marks.length > 800) this.marks.splice(0, this.marks.length - 800);
  }
  private drawMarks(ctx: CanvasRenderingContext2D) {
    if (!this.marks.length) return;
    let gone = 0;
    while (gone < this.marks.length && this.time - this.marks[gone].born > this.marks[gone].life) gone++;
    if (gone) this.marks.splice(0, gone);
    ctx.save();
    for (const m of this.marks) {
      const left = 1 - (this.time - m.born) / m.life;
      if (left <= 0) continue;
      ctx.globalAlpha = Math.min(1, left) * 0.7;
      ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(-m.a * Math.PI / 180);
      if (m.mark) { ctx.font = `${m.size}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(m.mark, 0, 0); }
      // (no mark named: two tread lines, as a tank or a car leaves)
      else { ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(-m.size * 0.25, -m.size * 0.5, m.size * 0.5, m.size * 0.18); ctx.fillRect(-m.size * 0.25, m.size * 0.32, m.size * 0.5, m.size * 0.18); }
      ctx.restore();
    }
    ctx.restore();
  }
  /** A place to head for: a copy, an ID, player, a point {x, y}, or a node (its nearest copy to `from`). */
  spotOf(what: unknown, from?: GameInstance | null): { x: number; y: number } | null {
    if (what instanceof GameInstance) return what.alive ? { x: what.cx, y: what.cy } : null;
    if (what && typeof what === 'object' && 'x' in (what as object) && 'y' in (what as object) && !(what as any)[NODE]) return { x: Number((what as any).x), y: Number((what as any).y) };
    if (what === 'player' || what === '@player') { const c = this.controlled; return c ? { x: c.cx, y: c.cy } : null; }
    if (typeof what === 'string' && this.tags.get(what)?.alive) { const t = this.tags.get(what)!; return { x: t.cx, y: t.cy }; }
    const o = from ? this.nearest(what, from) : this.all(what)[0];
    return o ? { x: o.cx, y: o.cy } : null;
  }
  /** 🌊 Smooth random noise for code: noise(t) is -1..1, drifting smoothly as t goes up. */
  noise(t: number) { return noise1(t); }
  /** GameMaker's instance_nearest: the copy of a node nearest a point (x, y). */
  nearestTo(x: number, y: number, name: Names) {
    let best: GameInstance | null = null, bestD = Infinity;
    for (const i of this.all(name)) { const d = Math.hypot(i.cx - x, i.cy - y); if (d < bestD) { bestD = d; best = i; } }
    return best;
  }
  /**
   * 🔢 Set (or add to) a variable of someone: me, other, a copy, an ID, a node (every copy), a list of nodes, or
   * 'global'. The variable blocks' "of" box.
   */
  setVarOn(who: unknown, name: string, value: unknown, add = false) {
    const put = (vars: Record<string, any>) => { vars[name] = add ? (Number(vars[name]) || 0) + (Number(value) || 0) : value; };
    this.varsOn(who).forEach(put);
  }
  /**
   * 🏔 Keep the highest (or the lowest) a number has been: `name` of `who` becomes `value` only if that beats what it holds
   * (a variable not set yet takes the value). So a belly set from it holds its biggest size while the coins it grew from are
   * spent, and grows again only once they pass the old high. (The 🏔 / 🕳 Remember the highest / lowest blocks.)
   */
  keepPeak(who: unknown, name: string, value: unknown, high = true) {
    const v = Number(value);
    if (!Number.isFinite(v)) return;
    for (const vars of this.varsOn(who)) {
      const c = Number(vars[name]);
      vars[name] = !Number.isFinite(c) || vars[name] === '' || vars[name] == null ? v : high ? Math.max(c, v) : Math.min(c, v);
    }
  }
  // ---------- 🌦 LIVE WEATHER (weather.ts; the 🌦 blocks) ----------
  private weatherAsked = 0;
  /** Put a reading on the game's variables (weatherTempF, weatherText…) and, if its look is on, draw it. */
  private weatherPut(now: ReturnType<typeof pretendNow> | null, ready: number) {
    Object.assign(this.vars, weatherVars(now, ready), weatherUnitVars(now, this.units));
    if (now) { this.weatherFx.now = now; this.lastWeather = { now, ready }; }
  }
  // ---------- 📏 UNITS: metric or imperial ----------
  /** The system numbers are shown in (weatherTemp, weatherWind, tempUnit…). Auto: imperial in the US, else metric. */
  units: UnitSystem = systemOf('auto');
  private lastWeather: { now: ReturnType<typeof pretendNow>; ready: number } | null = null;
  /** 📏 Show numbers in 'metric', 'imperial' or 'auto' (by the device's language); the weather variables follow at once. */
  unitsUse(choice: unknown) {
    this.units = systemOf(choice);
    Object.assign(this.vars, weatherUnitVars(this.lastWeather?.now ?? null, this.units));
  }
  /** 📏 Convert `value` from one unit to another (ft, m, mph, kph, F, C, lb, kg, gal, L…) into the game variable `name`. */
  unitsConvert(value: unknown, from: string, to: string, name: string) {
    const r = convertRounded(Number(value), from, to);
    if (name && Number.isFinite(r)) this.vars[String(name)] = r;
  }
  /**
   * 🌦 Get the real weather (free, no key): `where` is 'gps' (the device), 'zip' or 'city' (`place` is the ZIP or the city).
   * It does not wait: weatherReady is 0 until the reading lands, then 1 (live), 2 (kept from earlier, no internet) or -1.
   */
  weatherGet(where: WeatherWhere | string, place = '') {
    const w: WeatherWhere = where === 'zip' || where === 'city' ? where : 'gps';
    const ask = ++this.weatherAsked;
    this.vars.weatherReady = 0;
    askWeather(w, String(place ?? '')).then((r) => { if (ask === this.weatherAsked) this.weatherPut(r.now, r.ready); });
  }
  /** 🌦 Pretend the weather is `kind` (clear, cloudy, fog, rain, snow, storm), by day or night -- for a game that sets its own. */
  weatherPretend(kind: WeatherKind | string, time: string = 'day') {
    const k: WeatherKind = (['clear', 'cloudy', 'fog', 'rain', 'snow', 'storm'] as string[]).includes(String(kind)) ? kind as WeatherKind : 'clear';
    this.weatherAsked++; // a reading still on its way does not undo it
    this.weatherPut(pretendNow(k, time !== 'night'), 1);
  }
  /** 🌈 What the weather does to the room: its sky tint and its rain, snow, fog and lightning. */
  weatherLook(sky: unknown, precip: unknown) {
    this.weatherFx.look = { sky: !!sky && sky !== 'off', precip: !!precip && precip !== 'off' };
  }
  // ---------- 🌗 DAY & NIGHT (dayNight.ts) ----------
  /** 🌗 Start the clock at `hour`, `speed` game minutes per real second; its overlay is drawn over the room. */
  dayNightStart(hour: number, speed: number, glow: unknown = 'on') {
    this.dayNight.start(Number(hour) || 0, Number(speed) || 0, !!glow && glow !== 'off');
    this.dayNightPut();
  }
  /** 🌗 Jump the clock to hour:minute. */
  dayNightSet(hour: number, minute = 0) {
    this.dayNight.setHour((Number(hour) || 0) + (Number(minute) || 0) / 60);
    this.dayNightPut();
  }
  dayNightStop() { this.dayNight.enabled = false; }
  /** clockHour, clockMinute, clockText, isNight, daylight on the game's variables. */
  private dayNightPut() { Object.assign(this.vars, this.dayNight.vars()); }
  /** The variable tables a "whose" means: the game's ('global'), one copy's, or every copy of an object, or one by its ID. */
  private varsOn(who: unknown): Record<string, any>[] {
    if (who === 'global' || who === this.vars) return [this.vars];
    if (who instanceof GameInstance) return [who.vars];
    if (who == null || who === '') return [];
    if (typeof who === 'string' && this.tags.has(who)) { const t = this.tags.get(who)!; return t.alive ? [t.vars] : []; }
    return this.all(who as string).map((i) => i.vars);
  }


  /** The closest instance of an object to `from`. */
  nearest(name: Names, from: GameInstance) {
    name = this.namesOf(name);
    let best: GameInstance | null = null;
    let bestD = Infinity;
    for (const i of this.all(name)) {
      if (i === from) continue;
      const d = Math.hypot(i.cx - from.cx, i.cy - from.cy);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  /** Destroy every instance of an object. */
  destroyAll(name: Names) { this.all(name).forEach((i) => i.destroy()); }

  // ⏱ FRAMES A SECOND (perf.ts)
  readonly frames = new FrameRate();
  /** Frames a second now (smoothed over about half a second). */
  get fps() { return this.frames.now; }
  /** Frames a second over the last 3 seconds. */
  get fpsAverage() { return this.frames.average; }
  /** The slow moments: frames a second over the worst 5% of the last 3 seconds. */
  get fpsLow() { return this.frames.low; }
  /** 'high' or 'low': Game tab › Automatic quality turns it down when the game is slow (lighter particles and 3D models); game.quality = 'low' does it by hand. */
  get quality() { return this.frames.quality; }
  set quality(q: 'high' | 'low') { this.frames.quality = q === 'low' ? 'low' : 'high'; }

  // 🖌 DRAWING (drawApi.ts): game.draw.rect(...) and friends, in a Draw event
  readonly draw = new DrawApi();

  // ❤️ LIVES AND HEALTH
  private _lives = 0;
  private _health = 100;
  /** (they ran out this frame: their events ring at the start of the next) */
  private outNext = { health: false, lives: false };
  private outNow = { health: false, lives: false };
  /** Lives left (Game tab › Lives starts it; hearts at the top). Reaching 0 rings "When lives run out". */
  get lives() { return this._lives; }
  set lives(n: number) { const was = this._lives; this._lives = Math.max(0, Math.round(Number(n) || 0)); if (was > 0 && this._lives === 0) this.outNext.lives = true; }
  /**
   * ❤️ Lives changed by n -- a life LOST is safe for a moment after (LIFE_GRACE seconds): "When touching Slime: lose a
   * life" rings every frame it touches, and took all 3 in 3 frames (found playtesting). The Change lives block's. A
   * life gained, or game.lives set, is as it was.
   */
  changeLives(n: number) {
    const by = Math.round(Number(n) || 0);
    if (by < 0) {
      if (this.time - this.lifeLostAt < LIFE_GRACE) return;
      this.lifeLostAt = this.time;
    }
    this.lives = this._lives + by;
  }
  private lifeLostAt = -Infinity;
  /** The biggest health can be (Game tab › Health, 100 when left out). */
  get healthMax() { return Math.max(1, this.project.settings.healthMax ?? 100); }
  /** Health, 0..healthMax (a bar at the top with Game tab › Show health). Reaching 0 rings "When health runs out". */
  get health() { return this._health; }
  set health(n: number) { const was = this._health; this._health = Math.max(0, Math.min(this.healthMax, Number(n) || 0)); if (was > 0 && this._health === 0) this.outNext.health = true; }

  /** 👣 How fast a copy walks (or runs) by its own legs, pixels a frame: a live 3D model's stride × its steps a second
   *  (its sliders on top); 2 (3 running) for anything else, or while its model is still loading. */
  walkSpeedOf(inst: GameInstance, run = false): number {
    const look = inst.ownLook ?? inst.obj.sprite.model;
    const v = look && this.live ? this.live.walkSpeed(look, inst.w, inst.h, run) : null;
    return v && Number.isFinite(v) ? v / 60 : run ? 3 : 2;
  }

  // 📋 LISTS: a variable holding a list (its own first, then the game's -- made as a game variable if there's none)
  /** The list a name holds (a variable that isn't one becomes a list of just itself). */
  listOf(name: string, self?: GameInstance | null): any[] {
    const own = !!self && Object.prototype.hasOwnProperty.call(self.vars, name);
    const box = own ? self!.vars : this.vars;
    let v = box[name];
    if (!Array.isArray(v)) { v = v === undefined || v === '' || v === 0 ? [] : [v]; box[name] = v; }
    return v;
  }
  /** Set a variable by name: its own if it has one by that name, the game's otherwise. */
  setVarNamed(name: string, value: unknown, self?: GameInstance | null) {
    if (self && Object.prototype.hasOwnProperty.call(self.vars, name)) self.vars[name] = value;
    else this.vars[name] = value;
  }
  /** A random item of a list (undefined when it's empty). */
  pick<T>(list: T[]): T | undefined { return Array.isArray(list) && list.length ? list[Math.floor(Math.random() * list.length)] : undefined; }
  /** Shuffle a list in place (and hand it back). */
  shuffle<T>(list: T[]): T[] {
    if (!Array.isArray(list)) return list;
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    return list;
  }
  /** Take a list's item number n out (1 first, -1 last, 'random' any) and hand it back. */
  takeFrom(list: any[], n: number | 'random' = 'random') {
    if (!Array.isArray(list) || !list.length) return undefined;
    const i = n === 'random' ? Math.floor(Math.random() * list.length) : Number(n) < 0 ? list.length + Number(n) : Number(n) - 1;
    return i >= 0 && i < list.length ? list.splice(i, 1)[0] : undefined;
  }

  /** A variable's value by name: its own if it has one, the game's otherwise. */
  varNamed(name: string, self?: GameInstance | null): any {
    return self && Object.prototype.hasOwnProperty.call(self.vars, name) ? self.vars[name] : this.vars[name];
  }

  // 🔲 GRIDS (grids.ts): boards are objects with a grid, pieces are any objects placed on one
  /** Whether it's drawn on the screen (📌), not in the room: itself, or the board it sits on. */
  onScreen(inst: GameInstance) { return !!inst.obj.gui || !!inst.onGrid?.board.owner?.obj.gui; }
  /** 📌 The screen's own frame, where screen-pinned nodes are (the whole screen with 📌 UI on the whole screen): its width and height. */
  get screenW() { return this.hudW || this.viewW; }
  get screenH() { return this.hudH || this.viewH; }
  /** A board by its object's name (the first), or a board instance itself. */
  boardOf(b: GameInstance | string | null | undefined): GameInstance | null {
    if (!b) return null;
    if (typeof b !== 'string') return b.grid ? b : null;
    return this.instances.find((i) => i.alive && i.grid && this.isA(i, b)) ?? null;
  }
  /** Put a piece on a board at (col, row) -- with a shape, or its own -- if it fits there. True when it did. */
  placeOnGrid(piece: GameInstance, board: GameInstance | string | null | undefined, col: number, row: number, shape?: unknown): boolean {
    const b = this.boardOf(board);
    if (!b?.grid || !piece.alive || piece === b) return false;
    const sh = shape !== undefined && shape !== '' ? this.shape(shape) : piece.onGrid?.shape ?? this.shape('1x1');
    const c = Math.round(Number(col)), r = Math.round(Number(row));
    if (!b.grid.fits(sh, c, r, [piece])) return false;
    piece.onGrid?.board.pieces.delete(piece);
    piece.onGrid = { board: b.grid, col: c, row: r, shape: sh };
    b.grid.pieces.add(piece);
    this.layoutPiece(piece);
    return true;
  }
  /** Take a piece off its grid (it stays where it is, an ordinary object again). */
  takeOffGrid(piece: GameInstance) { piece.onGrid?.board.pieces.delete(piece); piece.onGrid = null; }
  /** Make a copy of an object on a board: at (col, row), or the first / a random place its shape fits. Null when there's no room. */
  spawnOnGrid(name: string, board: GameInstance | string | null, col: number, row: number, shape?: unknown, where: '' | 'first' | 'random' = ''): GameInstance | null {
    const b = this.boardOf(board);
    if (!b?.grid) { this.warnOnce(`No board called “${board}” (a node with a 🔲 Grid) in this room`); return null; }
    const def = this.project.objects.find((o) => o.name === name);
    const sh = this.shape(shape !== undefined && shape !== '' ? shape : def?.pieceShape || '1x1');
    const at = where ? b.grid.freeSpot(sh, where === 'random') : b.grid.fits(sh, Math.round(col), Math.round(row)) ? { col: Math.round(col), row: Math.round(row) } : null;
    if (!at) return null;
    const p = this.spawn(name, b.x, b.y);
    if (!p) return null;
    if (!this.placeOnGrid(p, b, at.col, at.row, sh)) { p.destroy(); return null; }
    return p;
  }
  /** Turn a piece on its grid a quarter clockwise (-1 back) about its top left, if it fits turned. */
  turnPiece(piece: GameInstance, turns = 1): boolean {
    const g = piece.onGrid;
    if (!g) return false;
    const sh = turnShapeOf(g.shape, turns);
    if (!g.board.fits(sh, g.col, g.row, [piece])) {
      // (or in the other places it covers, so a 1×2 can turn in a column)
      for (let dr = -sh.h + 1; dr <= 0; dr++) for (let dc = -sh.w + 1; dc <= 0; dc++) {
        if (g.board.fits(sh, g.col + dc, g.row + dr, [piece])) { piece.onGrid = { ...g, col: g.col + dc, row: g.row + dr, shape: sh }; this.layoutPiece(piece); return true; }
      }
      return false;
    }
    piece.onGrid = { ...g, shape: sh };
    this.layoutPiece(piece);
    return true;
  }
  /** Give a piece another shape where it is, if it fits. */
  reshapePiece(piece: GameInstance, shape: unknown): boolean {
    const g = piece.onGrid;
    if (!g) return false;
    const sh = this.shape(shape);
    if (!g.board.fits(sh, g.col, g.row, [piece])) return false;
    piece.onGrid = { ...g, shape: sh };
    this.layoutPiece(piece);
    return true;
  }
  /** Make a cell open, locked or not there at all. */
  setCell(board: GameInstance | string | null, col: number, row: number, state: CellState) { this.boardOf(board)?.grid?.setState(Math.round(col), Math.round(row), state); }
  /** Open a shape's cells on a board, its top left at (col, row): new area (a cell that isn't on the board's rectangle stays off). */
  addArea(board: GameInstance | string | null, shape: unknown, col: number, row: number) {
    const g = this.boardOf(board)?.grid;
    if (!g) return;
    for (const k of this.shape(shape).cells) g.setState(Math.round(col) + k.x, Math.round(row) + k.y, 'open');
  }
  /** A cell's state: 'open', 'locked' or 'none'. */
  cellState(board: GameInstance | string | null, col: number, row: number): CellState { return this.boardOf(board)?.grid?.stateAt(Math.round(col), Math.round(row)) ?? 'none'; }
  /** Where a shape fits on a board ({ col, row }: the first, or a random one), null when nowhere. */
  gridSpot(board: GameInstance | string | null, shape: unknown, random = false) { return this.boardOf(board)?.grid?.freeSpot(this.shape(shape), random) ?? null; }
  /** Whether a shape fits on a board at (col, row). */
  gridFits(board: GameInstance | string | null, shape: unknown, col: number, row: number) { return this.boardOf(board)?.grid?.fits(this.shape(shape), Math.round(col), Math.round(row)) ?? false; }
  /** The piece on a board's cell (null: none). */
  pieceAt(board: GameInstance | string | null, col: number, row: number) { return this.boardOf(board)?.grid?.pieceAt(Math.round(col), Math.round(row)) ?? null; }
  /** The cell last tapped on a board ("When a cell is tapped"): { col, row, state }. */
  cell = { col: -1, row: -1, state: 'none' as CellState };
  /** A piece's place and size from its spot (its box: its shape's, a gap round it). */
  private layoutPiece(p: GameInstance) {
    const g = p.onGrid;
    if (!g) return;
    const b = g.board.owner as GameInstance, k = g.board.cell, gap = g.board.gap;
    p.x = b.x + g.col * k + gap / 2;
    p.y = b.y + g.row * k + gap / 2;
    p.w = g.shape.w * k - gap;
    p.h = g.shape.h * k - gap;
    p.xprevious = p.x; p.yprevious = p.y;
  }

  // 🔲 DRAGGING PIECES: pressed, moved past a finger's slop it's lifted; let go, it lands (or slides home)
  private press: { piece: GameInstance; sx: number; sy: number; gx: number; gy: number; screen: boolean; dragging: boolean } | null = null;
  /** What happens where the dragged piece is now ('ok' fits, 'swap' / 'onto' a piece, 'bad'), for the outline. */
  private dragAim: { board: GameInstance; col: number; row: number; kind: 'ok' | 'onto' | 'bad'; over: GameInstance | null } | null = null;
  private gridQueue: { kind: 'pick' | 'drop'; piece: GameInstance; x: number; y: number }[] = [];
  /** The piece under a point (the topmost), on a board whose pieces can be dragged. */
  private pieceUnder(p: { x: number; y: number; sx: number; sy: number }): GameInstance | null {
    const list = this.instances.filter((i) => i.alive && i.visible && i.onGrid).sort((a, b) => b.layer - a.layer);
    for (const i of list) {
      const g = i.onGrid!, bd = g.board.owner as GameInstance;
      if (bd.obj.grid?.drag === false) continue;
      const scr = this.onScreen(i), px = scr ? p.sx : p.x, py = scr ? p.sy : p.y;
      const c = Math.floor((px - bd.x) / g.board.cell) - g.col, r = Math.floor((py - bd.y) / g.board.cell) - g.row;
      if (g.shape.cells.some((k) => k.x === c && k.y === r)) return i;
    }
    return null;
  }
  /** Where the dragged piece would land now. */
  private aimOf(piece: GameInstance): typeof this.dragAim {
    const sh = piece.onGrid?.shape;
    if (!sh) return null;
    const scr = this.onScreen(piece);
    let best: GameInstance | null = null, bestD = Infinity;
    const cx = piece.x + piece.w / 2, cy = piece.y + piece.h / 2;
    for (const b of this.instances) {
      if (!b.alive || !b.grid || b.obj.grid?.drag === false || !!b.obj.gui !== scr) continue;
      const inX = cx >= b.x - b.grid.cell / 2 && cx <= b.x + b.w + b.grid.cell / 2, inY = cy >= b.y - b.grid.cell / 2 && cy <= b.y + b.h + b.grid.cell / 2;
      if (!inX || !inY) continue;
      const d = Math.hypot(cx - (b.x + b.w / 2), cy - (b.y + b.h / 2));
      if (d < bestD) { bestD = d; best = b; }
    }
    if (!best?.grid) return null;
    const g = best.grid;
    const col = Math.round((piece.x - best.x - g.gap / 2) / g.cell), row = Math.round((piece.y - best.y - g.gap / 2) / g.cell);
    if (g.fits(sh, col, row, [piece])) return { board: best, col, row, kind: 'ok', over: null };
    const under = g.piecesUnder(sh, col, row, [piece]);
    if (under.size === 1 && g.onOpen(sh, col, row)) return { board: best, col, row, kind: 'onto', over: [...under][0] };
    return { board: best, col, row, kind: 'bad', over: null };
  }
  /** Each frame: a dragged piece follows the finger; queued picks and drops ring their events. */
  private stepGrids() {
    const pr = this.press;
    if (pr?.dragging && pr.piece.alive) {
      const px = pr.screen ? this.pointerScreen.x : this.pointer.x, py = pr.screen ? this.pointerScreen.y : this.pointer.y;
      pr.piece.x = px - pr.gx; pr.piece.y = py - pr.gy;
      this.dragAim = this.aimOf(pr.piece);
    } else this.dragAim = null;
    // (pieces whose board moved follow it)
    for (const i of this.instances) if (i.onGrid && !i.dragging && i.alive) {
      const b = i.onGrid.board.owner as GameInstance;
      if (!b?.alive) { this.takeOffGrid(i); continue; }
      const x = b.x + i.onGrid.col * i.onGrid.board.cell + i.onGrid.board.gap / 2, y = b.y + i.onGrid.row * i.onGrid.board.cell + i.onGrid.board.gap / 2;
      if (!i.gliding && (Math.abs(i.x - x) > 0.01 || Math.abs(i.y - y) > 0.01)) this.layoutPiece(i);
    }
    const q = this.gridQueue;
    this.gridQueue = [];
    for (const job of q) {
      if (!job.piece.alive) continue;
      if (job.kind === 'pick') this.ringOn(job.piece, 'pickedUp', null);
      else this.dropPiece(job.piece, job.x, job.y);
    }
  }
  /** Where a piece was before it was lifted (it slides back there when it can't land). */
  private home = new Map<GameInstance, { board: GridBoard<GameInstance>; col: number; row: number }>();
  /** A dragged piece let go: it lands, or swaps, or something it was dropped on takes it, or it slides home. */
  private dropPiece(piece: GameInstance, x: number, y: number) {
    piece.dragging = false;
    const aim = this.aimOf(piece), home = this.home.get(piece);
    this.home.delete(piece);
    const g = piece.onGrid!;
    const back = () => {
      if (!piece.alive || !home) return;
      piece.onGrid = { ...g, board: home.board, col: home.col, row: home.row };
      home.board.pieces.add(piece);
      const b = home.board.owner as GameInstance;
      piece.glideTo({ x: b.x + home.col * home.board.cell + home.board.gap / 2, y: b.y + home.row * home.board.cell + home.board.gap / 2 }, 0.16, 'out');
    };
    if (aim?.kind === 'ok') {
      const from = piece.onGrid?.board;
      from?.pieces.delete(piece);
      piece.onGrid = { ...g, board: aim.board.grid!, col: aim.col, row: aim.row };
      aim.board.grid!.pieces.add(piece);
      this.layoutPiece(piece);
      this.ringOn(piece, 'dropped', null);
      this.ringOn(aim.board, 'piecePlaced', piece);
      return;
    }
    if (aim?.kind === 'onto' && aim.over) {
      const over = aim.over, was = { board: over.onGrid?.board, col: over.onGrid?.col, row: over.onGrid?.row };
      // its own event first ("When dropped on a piece": a merge, a feed…), then the piece's
      this.ringOn(piece, 'droppedOnPiece', over);
      if (over.alive) this.ringOn(over, 'pieceDroppedOn', piece);
      // the piece under it was taken (a merge into this one): this one lands where it was dropped
      if (!over.alive && piece.alive && piece.onGrid && piece.onGrid.board === g.board && piece.onGrid.col === g.col && piece.onGrid.row === g.row) {
        if (this.placeOnGrid(piece, aim.board, aim.col, aim.row)) { this.ringOn(piece, 'dropped', null); this.ringOn(aim.board, 'piecePlaced', piece); return; }
      }
      // handled: one of them is gone, or moved
      const moved = !piece.alive || !over.alive || over.onGrid?.board !== was.board || over.onGrid?.col !== was.col || over.onGrid?.row !== was.row || (piece.onGrid && (piece.onGrid.col !== g.col || piece.onGrid.row !== g.row || piece.onGrid.board !== g.board));
      if (moved) return;
      // a swap: the other piece to where this one came from, this one onto its place
      if (aim.board.obj.grid?.swap !== false && home && over.onGrid) {
        const og = over.onGrid, hb = home.board;
        if (hb.fits(og.shape, home.col, home.row, [piece, over]) && aim.board.grid!.fits(g.shape, aim.col, aim.row, [piece, over])) {
          og.board.pieces.delete(over); g.board.pieces.delete(piece);
          over.onGrid = { ...og, board: hb, col: home.col, row: home.row }; hb.pieces.add(over);
          piece.onGrid = { ...g, board: aim.board.grid!, col: aim.col, row: aim.row }; aim.board.grid!.pieces.add(piece);
          this.layoutPiece(piece);
          const b = hb.owner as GameInstance;
          over.glideTo({ x: b.x + home.col * hb.cell + hb.gap / 2, y: b.y + home.row * hb.cell + hb.gap / 2 }, 0.16, 'out');
          this.ringOn(piece, 'dropped', null);
          this.ringOn(over, 'dropped', null);
          return;
        }
      }
      back();
      this.ringOn(piece, 'dropFailed', null);
      return;
    }
    // dropped on something that takes pieces ("When a piece is dropped on this": a trash can, a shop…)
    const scr = this.onScreen(piece);
    for (const t of this.instances) {
      if (!t.alive || t === piece || t.onGrid || t.grid || !this.hasEvent(t, 'pieceDroppedOn')) continue;
      const tx = scr && this.onScreen(t) ? this.pointerScreen.x : x, ty = scr && this.onScreen(t) ? this.pointerScreen.y : y;
      if (tx >= t.x && tx <= t.x + t.w && ty >= t.y && ty <= t.y + t.h) {
        this.ringOn(t, 'pieceDroppedOn', piece);
        if (!piece.alive || piece.onGrid?.board !== g.board || piece.onGrid.col !== g.col) return;
        break;
      }
    }
    back();
    this.ringOn(piece, 'dropFailed', null);
  }
  /** Run a copy's events of a kind now. */
  private ringOn(inst: GameInstance, type: string, other: GameInstance | null) {
    for (const ev of this.events.get(inst.obj.id) ?? []) if (ev.def.type === type && inst.alive) this.run(ev, inst, other);
  }
  private hasEvent(inst: GameInstance, type: string) { return (this.events.get(inst.obj.id) ?? []).some((e) => e.def.type === type); }
  private cellTaps: { board: GameInstance; col: number; row: number }[] = [];
  /** The pointer on the screen (📌 things are under it there). */
  private pointerScreen = { x: 0, y: 0 };

  // 🧩 SHAPES (shapes.ts): a shape is text ("XX/X.") or a name (Game tab › 🧩 Shapes, or a starter: 1x1, 1x2, L, T…)
  /** A shape: its cells, width, height and text. */
  shape(s: unknown): Shape { return toShape(s, (n) => this.project.shapes?.find((x) => x.name === n)?.text); }
  /** A shape turned a quarter clockwise `turns` times (-1: the other way). */
  turnShape(s: unknown, turns = 1): Shape { return turnShapeOf(this.shape(s), turns); }
  /** A shape mirrored: 'x' left-right, 'y' upside down. */
  flipShape(s: unknown, axis: 'x' | 'y' = 'x'): Shape { return flipShapeOf(this.shape(s), axis); }
  /** Every shape's name: the game's own, then the starters. */
  get shapeNames(): string[] { return [...new Set([...(this.project.shapes ?? []).map((x) => x.name), ...Object.keys(STARTER_SHAPES)])]; }

  // 🎲 RANDOM TABLES (Game tab): their weights can change while playing (game.setWeight), set back as the game starts
  private tableRows = new Map<string, { value: string; weight: number }[]>();
  /** One of a table's entries, a weight-3 entry three times as often as a weight-1 (a number comes back as a number). */
  pickFrom(name: string): string | number | boolean | undefined {
    const rows = this.tableRows.get(String(name));
    if (!rows) { this.warnOnce(`No random table called “${name}” (Game tab › 🎲 Random tables)`); return undefined; }
    let sum = 0;
    for (const r of rows) sum += Math.max(0, r.weight);
    if (sum <= 0) return undefined;
    let at = Math.random() * sum;
    for (const r of rows) { at -= Math.max(0, r.weight); if (at < 0) return asValue(r.value); }
    return asValue(rows[rows.length - 1].value);
  }
  // 🎁 LOOT (loot.ts): what a 🎲 random table or a list with chances picks, made where something was -- popping out round it
  /** One pick of loot: from a 🎲 random table (its name), or a list with chances ("Coin 60, Gem 30, Heart 10"). '' is nothing. */
  lootPick(from: string): string {
    const name = String(from ?? '').trim();
    if (!name) return '';
    if (this.tableRows.has(name)) { const v = this.pickFrom(name); return v === undefined || isNothing(v) ? '' : String(v).trim(); }
    return pickLoot(lootList(name));
  }
  /**
   * 🎁 Drop loot round x, y (a middle): what's `always` dropped ("Key", "Key, Map"), then `count` picks from `from` (a 🎲
   * random table's name, or "Coin 60, Gem 30, Heart 10") -- `nothing` % of the picks are nothing. Each is made there and
   * pops out to up to `scatter` px round it (32; 0: where it is), kept in the room and off solid tiles. With `pop` (on),
   * it grows from nothing at the loot's middle to its size as it goes (a third of a second). The copies made come back.
   */
  dropLoot(from: string, x: number, y: number, count: number = 1, opts: { scatter?: number; nothing?: number; always?: string; pop?: boolean } = {}): GameInstance[] {
    const names: string[] = [];
    for (const n of String(opts.always ?? '').split(',')) if (!isNothing(n)) names.push(n.trim());
    const picks = Math.max(0, Math.min(100, Math.floor(Number(count) || 0)));
    const none = Math.max(0, Math.min(100, Number(opts.nothing) || 0));
    for (let i = 0; i < picks; i++) {
      if (none > 0 && Math.random() * 100 < none) continue;
      const n = this.lootPick(from);
      if (n) names.push(n);
    }
    const cx = Number(x) || 0, cy = Number(y) || 0;
    const spread = Math.max(0, Number(opts.scatter ?? 32) || 0), pop = opts.pop !== false;
    const ring = scatterOffsets(names.length, spread, Math.random() * Math.PI * 2);
    const made: GameInstance[] = [];
    names.forEach((n, i) => {
      if (!this.project.objects.some((o) => o.name === n)) { this.warnOnce(`🎁 Loot: there's no node called “${n}” (check its name, or the 🎲 table's entries)`); return; }
      const d = this.spawn(n, cx, cy);
      if (!d || !d.alive) return;
      const w = d.w, h = d.h;
      // where it lands: its middle that far round the loot's (nearer, if that's in a solid tile), inside the room
      let { dx, dy } = ring[i];
      for (let k = 0; k < 3 && (dx || dy) && this.solidAt(cx + dx, cy + dy); k++) { dx /= 2; dy /= 2; }
      if (this.solidAt(cx + dx, cy + dy)) { dx = 0; dy = 0; }
      const tx = Math.max(0, Math.min(Math.max(0, this.width - w), cx + dx - w / 2));
      const ty = Math.max(0, Math.min(Math.max(0, this.height - h), cy + dy - h / 2));
      if (pop && w > 0 && h > 0) {
        // (from nothing at the loot's middle: it grows about its middle as it glides)
        d.x = cx; d.y = cy; d.w = 0; d.h = 0;
        d.glideTo({ x: tx, y: ty, w, h }, 0.35, 'back');
      } else { d.x = tx; d.y = ty; }
      made.push(d);
    });
    return made;
  }
  // ============================================================
  // ⏲ TIMERS and 🔀 STATE MACHINES
  // ============================================================
  /** Every timer, by "owner:name" (owner: a copy's id, or "game"). */
  private timersBy = new Map<string, { name: string; owner: GameInstance | null; length: number; left: number; running: boolean; done: boolean; repeat: boolean; offline: boolean; endAt: number }>();
  private offlineKey() { return `pocketforge-timers:${this.project.name || 'Untitled'}`; }
  /** (the game's ⏳ offline timers: kept on the device, so they go on while the game is closed) */
  private keepOffline() {
    try {
      const out: Record<string, { length: number; left: number; running: boolean; repeat: boolean; endAt: number }> = {};
      for (const t of this.timersBy.values()) if (t.offline && !t.owner) out[t.name] = { length: t.length, left: t.left, running: t.running, repeat: t.repeat, endAt: t.endAt };
      if (Object.keys(out).length) localStorage.setItem(this.offlineKey(), JSON.stringify(out)); else localStorage.removeItem(this.offlineKey());
    } catch { /* not kept */ }
  }
  private loadOffline() {
    try {
      const got = JSON.parse(localStorage.getItem(this.offlineKey()) ?? '{}') as Record<string, { length: number; left: number; running: boolean; repeat: boolean; endAt: number }>;
      for (const [name, t] of Object.entries(got)) this.timersBy.set(`game:${name}`, { name, owner: null, length: t.length, left: t.left, running: t.running, done: false, repeat: t.repeat, offline: true, endAt: t.endAt });
    } catch { /* none */ }
  }
  /**
   * ⏲ A timer by its name: this copy's (`self`), or the game's (none). Start it, pause, resume, reset; read how far
   * along it is. When one runs out, "⏲ When timer … runs out" rings (on its copy; a game timer on every copy with
   * the event). ⏳ offline: it goes on by the clock while the game is closed (a game timer).
   *   game.timer('Build').start(30)   game.timer('Cooldown', self).start(2)   game.timer('Build').progress
   */
  timer(name: string, self?: GameInstance | null) {
    const key = `${self ? self.id : 'game'}:${name}`;
    const game = this;
    const get = () => game.timersBy.get(key);
    const make = () => { let t = get(); if (!t) { t = { name, owner: self ?? null, length: 1, left: 1, running: false, done: false, repeat: false, offline: false, endAt: 0 }; game.timersBy.set(key, t); } return t; };
    const leftNow = (t: NonNullable<ReturnType<typeof get>>) => (t.offline && t.running ? Math.max(0, (t.endAt - Date.now()) / 1000) : t.left);
    return {
      /** Start (again) from the top: `seconds` long; `repeat`: starts again each time it runs out; `offline`: by the clock. */
      start(seconds: number, opts: { repeat?: boolean; offline?: boolean } = {}) {
        const t = make();
        t.length = Math.max(0.01, Number(seconds) || 1); t.left = t.length; t.running = true; t.done = false;
        t.repeat = !!opts.repeat; t.offline = !!opts.offline && !self; t.endAt = Date.now() + t.length * 1000;
        if (t.offline) game.keepOffline();
        return this;
      },
      pause() { const t = get(); if (t?.running) { t.left = leftNow(t); t.running = false; if (t.offline) game.keepOffline(); } return this; },
      resume() { const t = get(); if (t && !t.running && !t.done && t.left > 0) { t.running = true; t.endAt = Date.now() + t.left * 1000; if (t.offline) game.keepOffline(); } return this; },
      /** Back to its start, stopped. */
      reset() { const t = get(); if (t) { t.left = t.length; t.running = false; t.done = false; if (t.offline) game.keepOffline(); } return this; },
      /** Stopped and forgotten. */
      stop() { const t = get(); if (t) { game.timersBy.delete(key); if (t.offline) game.keepOffline(); } return this; },
      get running() { return !!get()?.running; },
      get done() { return !!get()?.done; },
      get paused() { const t = get(); return !!t && !t.running && !t.done && t.left < t.length; },
      /** Seconds left. */
      get left() { const t = get(); return t ? leftNow(t) : 0; },
      /** How far along, 0 (just started) to 1 (ran out): for a 📊 bar. */
      get progress() { const t = get(); return t ? Math.max(0, Math.min(1, 1 - leftNow(t) / t.length)) : 0; },
      get length() { return get()?.length ?? 0; },
    };
  }
  /** (each step: running timers run down; one that runs out rings, and starts again if it repeats) */
  private stepTimers() {
    for (const [key, t] of this.timersBy) {
      if (!t.running) continue;
      if (t.owner && !t.owner.alive) { this.timersBy.delete(key); continue; }
      if (t.offline) t.left = Math.max(0, (t.endAt - Date.now()) / 1000);
      else t.left -= this.dt;
      if (t.left > 0) continue;
      // (offline and long closed: a repeating timer rings once for each time it ran out, up to 100)
      let times = 1;
      if (t.repeat) {
        if (t.offline) { const over = -t.left; times = Math.min(100, 1 + Math.floor(over / t.length)); t.endAt += times * t.length * 1000; t.left = (t.endAt - Date.now()) / 1000; }
        else { while (t.left <= 0) t.left += t.length; }
      } else { t.left = 0; t.running = false; t.done = true; }
      if (t.offline) this.keepOffline();
      for (let k = 0; k < times; k++) this.ringFor(t.owner, 'timerDone', t.name);
    }
  }
  /** Ring an event (by its type and setting) on a copy -- or, for none, on every copy that has it. */
  private ringFor(inst: GameInstance | null, type: string, param: string) {
    const targets = inst ? [inst] : this.instances.slice();
    for (const i of targets) {
      if (!i.alive) continue;
      for (const ev of this.events.get(i.obj.id) ?? []) if (ev.def.type === type && (ev.def.param ?? '') === param) this.run(ev, i, null);
    }
  }
  /** 🔀 Put a copy in a state: "🔀 When it leaves state …" rings for the old one, then "🔀 When it enters state …". */
  setState(inst: GameInstance, state: string) {
    const to = String(state ?? '');
    if (!inst || inst.state === to) return;
    const from = inst.state;
    if (from) this.ringFor(inst, 'stateExit', from);
    inst.state = to;
    inst.stateTime = 0;
    this.ringFor(inst, 'stateEnter', to);
  }

  // ============================================================
  // 🎒 ITEMS, ⚗️ RECIPES, 💰 CURRENCIES (Game tab; items.ts) -- an item is its name
  // ============================================================
  /** An item type by its name (null if there's none). */
  item(name: unknown): ItemType | null { return itemOf(this.project, name); }
  /** An item's emoji (or its name, if it has none). */
  itemIcon(name: unknown): string { return this.item(name)?.icon || String(name ?? ''); }
  /** One of an item's numbers (attack, heal, level...). */
  stat(name: unknown, stat: string, fallback = 0): number { const v = this.item(name)?.stats?.[stat]; return typeof v === 'number' ? v : fallback; }
  /** Does an item have a tag? */
  hasTag(name: unknown, tag: string): boolean { return !!this.item(name)?.tags?.includes(tag); }
  /** What two items merge into ('' if they don't). */
  mergeOf(a: unknown, b: unknown): string { return mergeItems(this.project, a, b); }
  private recipe(name: string) {
    const r = (this.project.recipes ?? []).find((x) => x.name === name);
    if (!r) this.warnOnce(`No recipe called “${name}” (Game tab › ⚗️ Recipes)`);
    return r;
  }
  /** Can a list (of item names) make a recipe? */
  canCraft(recipe: string, list: unknown): boolean { return canCraftList(this.project, this.recipe(recipe), list); }
  /** Make a recipe from a list: its inputs taken out, what it makes put in. False if the list hasn't got them. */
  craft(recipe: string, list: unknown): boolean { return craftList(this.project, this.recipe(recipe), list); }
  /** The recipes a list can make now (their names). */
  craftable(list: unknown): string[] { return craftableList(this.project, list).map((r) => r.name); }
  /** 💰 Add to a currency (never past its most). */
  earn(currency: string, amount: number) {
    this.shell.earn(currency, amount);
  }
  /** 💰 Pay from a currency: false (and nothing paid) if there isn't enough. (⚡ A clock currency's clock starts.) */
  spend(currency: string, amount: number): boolean {
    return this.shell.spend(currency, amount);
  }
  /** 💰 Can the currencies pay a price ({ food: 10, exp: 5 }), or an item's price (its name)? */
  canAfford(price: Record<string, number> | string): boolean {
    return affords(this.vars, typeof price === 'string' ? this.item(price)?.price : price);
  }
  /** 🛒 Buy an item: its price paid, its name put in a list. False if it can't be paid (nothing changes). */
  buy(item: string, list?: unknown): boolean {
    const t = this.item(item);
    if (!t || !affords(this.vars, t.price)) return false;
    for (const [cur, n] of Object.entries(t.price ?? {})) this.spend(cur, n);
    if (Array.isArray(list)) list.push(item);
    return true;
  }
  /** 💸 Sell an item out of a list: taken out (one), its sell price earned. False if the list hasn't got it. */
  sell(item: string, list: unknown): boolean {
    if (!Array.isArray(list)) return false;
    const at = list.findIndex((x) => String(x) === item);
    if (at < 0) return false;
    list.splice(at, 1);
    for (const [cur, n] of Object.entries(this.item(item)?.sell ?? {})) this.earn(cur, n);
    return true;
  }
  /** Change an entry's weight while playing (0: it can't come up; an entry the table hasn't got is added). */
  setWeight(table: string, value: string, weight: number) {
    const rows = this.tableRows.get(String(table));
    if (!rows) return;
    const row = rows.find((r) => String(r.value) === String(value));
    if (row) row.weight = Math.max(0, Number(weight) || 0); else rows.push({ value: String(value), weight: Math.max(0, Number(weight) || 0) });
  }
  /** A weighted pick from a list, its weights in another list of the same length. */
  pickWeighted<T>(list: T[], weights: number[]): T | undefined {
    if (!Array.isArray(list) || !list.length) return undefined;
    let sum = 0;
    for (let i = 0; i < list.length; i++) sum += Math.max(0, Number(weights?.[i]) || 0);
    if (sum <= 0) return this.pick(list);
    let at = Math.random() * sum;
    for (let i = 0; i < list.length; i++) { at -= Math.max(0, Number(weights?.[i]) || 0); if (at < 0) return list[i]; }
    return list[list.length - 1];
  }

  /** An object's definition by its name. */
  objectNamed(name: string) { return this.project.objects.find((o) => o.name === name) ?? null; }

  /** How many copies of an object there are, compared: game.countIs("Ant", "<", 20). */
  countIs(name: string, cmp: string, n: number) { const c = this.count(name); return cmp === '<' ? c < n : cmp === '<=' ? c <= n : cmp === '>' ? c > n : cmp === '>=' ? c >= n : c === n; }

  // ⚔️ LANE BATTLES (behaviours: 🚶 Lane fighter, 🌊 Wave director, 🏰 Base): who's fighting, and whether a room is there
  /** ⚔️ Every lane fighter still in the battle (a copy with 🚶 Lane fighter): both sides. */
  get laneFighters(): GameInstance[] { return this.instances.filter((i) => i.alive && !!i.vars._lane); }

  /**
   * 🤝 Can `by` (a shot, a hazard, an attacker) hurt `who`? Never who fired it. Not of one team (by self.team, or a
   * shot's by its shooter's): yes. Teammates: FRIENDLY FIRE decides -- `who`'s own choice first (❤️ Health & damage:
   * self.vars._friendly 'takes' / 'never'), then the weapon's (🔫 Auto-shooter: its shot's ff), then the game's
   * (Game tab › 🤝 Friendly fire; off: no).
   */
  canHurt(by: GameInstance | null | undefined, who: GameInstance | null | undefined): boolean {
    if (!by || !who) return true;
    const shot = by.vars?._shot as { from?: number; gun?: number; team?: string; ff?: boolean } | undefined;
    if (shot && (shot.from === who.id || shot.gun === who.id)) return false;
    if (by === who) return false;
    const team = shot?.team ?? by.team;
    if (!team || team !== who.team) return true;
    const own = who.vars?._friendly;
    if (own === 'takes') return true;
    if (own === 'never') return false;
    if (shot && typeof shot.ff === 'boolean') return shot.ff;
    if (typeof by.vars?._friendly === 'boolean') return by.vars._friendly;
    return !!this.project.settings.friendlyFire;
  }
  /** 🚪 Whether the game has a room of this name. */
  hasRoom(name: string): boolean { return !!findRoom(this.project, String(name ?? '')); }

  // ⌨️ ASKING THE PLAYER (a box over the game; the game waits): game.ask("Your name?", "name") keeps the answer in game.vars.name
  private asking: HTMLElement | null = null;
  ask(question: string, varName = 'answer', then?: (answer: string) => void) {
    if (this.asking || this.stopped) return;
    const host = this.canvas.parentElement ?? document.body;
    const box = document.createElement('form');
    box.className = 'pf-ask';
    const label = document.createElement('div');
    label.textContent = String(question);
    const input = document.createElement('input');
    input.value = String(this.vars[varName] ?? '');
    input.maxLength = 60;
    const ok = document.createElement('button');
    ok.type = 'submit'; ok.textContent = 'OK';
    box.append(label, input, ok);
    box.onsubmit = (e) => {
      e.preventDefault();
      const answer = input.value.trim();
      this.vars[varName] = answer;
      box.remove(); this.asking = null; this.tapped = null;
      then?.(answer);
    };
    host.appendChild(box);
    this.asking = box;
    this.cleanup.push(() => box.remove());
    setTimeout(() => input.focus(), 50);
  }

  // 🏆 PROGRESS: a per-game count with milestones + optional levels (src/progression.ts), kept on this device per game
  private prog: Progression | null = null;
  private progStorage(): ProgressStorage {
    const k = (key: string) => `pocketforge-progress:${this.project.name}:${key}`;
    return {
      get: (key) => { try { return localStorage.getItem(k(key)); } catch { return null; } },
      set: (key, v) => { localStorage.setItem(k(key), v); },   // throws on purpose: Progression marks saveFailed
    };
  }
  private progress(): Progression { return (this.prog ??= new Progression({ key: 'wins', storage: this.progStorage() })); }
  /** Copy progressWins / progressLevel / progressXp / progressNext / progressUnlockedCount into game vars and show queued banners. */
  private progressSync() {
    const p = this.progress();
    Object.assign(this.vars, p.vars());
    let b: string | undefined;
    while ((b = p.takeBanner())) this.message(b, 2.5);
  }
  progressAdd(n = 1) { this.progress().add(Number(n) || 0); this.progressSync(); }
  progressMilestones(text: string) { this.progress().setMilestones(parseMilestones(text)); this.progressSync(); }
  progressLevels(base = 10, growth = 1.5) { this.progress().setLevel({ base: Number(base) || 10, growth: Number(growth) || 1 }); this.progressSync(); }
  progressUnlocked(id: string) { return this.progress().unlocked(String(id)); }
  progressReset() { this.progress().reset(); this.progressSync(); }

  // 💾 SAVE SLOTS: the whole game as it is -- its room, score, variables, lives, health and every copy where it stands
  private slotKey(n: number) { return `pocketforge-slot:${this.project.name}:${Math.round(Number(n) || 1)}`; }
  /** Keep everything as it is now in slot n (1, 2, 3…) on this device. */
  saveSlot(n = 1) {
    const data = {
      room: this.rooms[this.roomIndex]?.name, score: this.score, vars: this.vars, lives: this._lives, health: this._health, time: this.time,
      cam: { x: this.cam.x, y: this.cam.y }, hud: this.hud,
      copies: this.instances.filter((i) => i.alive).map((i) => ({
        o: i.obj.name, x: i.x, y: i.y, w: i.w, h: i.h, hs: i.hspeed, vs: i.vspeed, g: i.gravity, z: i.z, zs: i.zspeed,
        a: i.angle, au: i.angleUsed, fx: i.flipX, fy: i.flipY, an: i.anim, is: i.imageSpeed, v: i.vars, vis: i.visible, al: i.alpha,
        l: i.layer, c: i.color, e: i.emoji, ag: i.age, alarms: i.alarms, tg: i.tag, ...(this.control[0] === i ? { ctl: 1 } : {}),
        // 🔲 a board's cells, a piece's spot (its board by the copy it was)
        id: i.id, gc: i.grid?.cellsText, on: i.onGrid ? { b: (i.onGrid.board.owner as GameInstance).id, c: i.onGrid.col, r: i.onGrid.row, s: i.onGrid.shape.text } : undefined,
      })),
    };
    try { localStorage.setItem(this.slotKey(n), JSON.stringify(data)); this.message('💾 Saved', 1); return true; }
    catch { this.warnOnce('Couldn’t save: the device’s storage is full or switched off'); return false; }
  }
  /** Whether slot n has a save. */
  hasSlot(n = 1) { try { return localStorage.getItem(this.slotKey(n)) !== null; } catch { return false; } }
  /** Erase slot n. */
  clearSlot(n = 1) { try { localStorage.removeItem(this.slotKey(n)); } catch { /* fine */ } }
  /** Go back to what slot n kept (nothing happens when it's empty). Its copies come back as they were -- no Create events run. */
  loadSlot(n = 1) {
    let data: any;
    try { data = JSON.parse(localStorage.getItem(this.slotKey(n)) ?? 'null'); } catch { data = null; }
    if (!data) { this.message('Nothing saved there yet', 1.2); return false; }
    const room = data.room ? findRoom(this.project, data.room) : null;
    this.roomIndex = Math.max(0, room ? this.rooms.indexOf(room) : this.roomIndex);
    const r = this.rooms[this.roomIndex];
    this.width = Math.max(this.viewW, r?.width ?? this.viewW);
    this.height = Math.max(this.viewH, r?.height ?? this.viewH);
    this.particles.clear(); this.marks.length = 0; this.fading = [];
    this.score = Number(data.score) || 0; this.vars = data.vars ?? {}; this._lives = data.lives ?? 0; this._health = data.health ?? this.healthMax;
    this.time = Number(data.time) || 0; this.hud = data.hud ?? ''; this.overText = null; this.going = null; this.messages = [];
    this.instances = [];
    this.tags.clear(); this.control.fill(null);
    const byOld = new Map<number, GameInstance>();
    for (const c of data.copies ?? []) {
      const obj = this.project.objects.find((o) => o.name === c.o);
      if (!obj) continue;
      const i = new GameInstance(this.nextId++, obj, c.x, c.y, this);
      Object.assign(i, { w: c.w, h: c.h, hspeed: c.hs, vspeed: c.vs, gravity: c.g, z: c.z ?? 0, zspeed: c.zs ?? 0, angleUsed: c.au, flipX: c.fx, flipY: c.fy, anim: c.an ?? '', imageSpeed: c.is ?? 0, vars: c.v ?? {}, visible: c.vis !== false, alpha: c.al ?? 1, layer: c.l ?? 0, color: c.c, emoji: c.e ?? '', age: c.ag ?? 0 });
      if (c.au) i.angle = c.a;
      if (Array.isArray(c.alarms)) i.alarms = c.alarms.slice(0, 10);
      this.tagCopy(i, typeof c.tg === 'string' ? c.tg : undefined);
      if (c.ctl) this.control[0] = i;
      if (i.grid && typeof c.gc === 'string') i.grid.cellsText = c.gc;
      this.instances.push(i);
      byOld.set(c.id, i);
    }
    // 🔲 the pieces back on their boards
    this.press = null;
    data.copies?.forEach((c: any) => {
      if (!c.on) return;
      const piece = byOld.get(c.id), board = byOld.get(c.on.b);
      if (piece && board) this.placeOnGrid(piece, board, c.on.c, c.on.r, c.on.s);
    });
    this.startControl();
    const rc = r?.camera ?? {};
    Object.assign(this.cam, { shakeT: 0, sx: 0, sy: 0, x: data.cam?.x ?? 0, y: data.cam?.y ?? 0, turn: rc.turn === 'node' ? 'node' : 'north', rot: 0 });
    this.camFrom(rc);
    this.camera.follow(rc.follow ? rc.follow : null);
    this.stepCamera(0, true);
    this.message('💾 Loaded', 1);
    return true;
  }

  /**
   * 📐 The view made the screen's shape around the game's own size (never smaller than it either way); a room with
   * no size of its own is the view's size, so wrapping and edges are the screen's edges.
   */
  private fitView(aspect: number) {
    let W = this.project.settings.width, H = this.project.settings.height;
    // 📱 a game held either way: its own size turned to the phone's way (an upright game held sideways is H × W)
    if (this.project.settings.hold === 'either' && (aspect > 1) !== (W > H) && W !== H) [W, H] = [H, W];
    const vw = aspect > W / H ? Math.round(H * aspect) : W;
    const vh = aspect > W / H ? H : Math.round(W / aspect);
    if (vw === this.viewW && vh === this.viewH) return;
    this.viewW = vw; this.viewH = vh;
    const room = this.rooms[this.roomIndex];
    this.width = Math.max(this.viewW, room?.width ?? this.viewW);
    this.height = Math.max(this.viewH, room?.height ?? this.viewH);
  }

  /** Show a message in the middle of the screen. */
  /** 📱 Played on a phone held the other way from the game's own shape: a hint to turn it (a few seconds, again on each turn). */
  private turnHint() {
    let touch = false;
    try { touch = matchMedia('(pointer: coarse)').matches; } catch { /* (no media queries) */ }
    const hold = this.project.settings.hold;
    if (!touch || hold === 'either' || (!hold && this.viewW === this.viewH)) return;
    const gameUpright = hold ? hold === 'upright' : this.viewH > this.viewW, phoneUpright = window.innerHeight > window.innerWidth;
    if (gameUpright !== phoneUpright) this.message(gameUpright ? '📱↻ Hold your phone upright for this game' : '📱↻ Turn your phone sideways for this game', 3.5);
  }
  /** 🗺 A camera viewer (the editor's small live window): no stick and no messages drawn over the view. */
  viewOnly() { this.usesJoystick = false; this.quiet = true; this.messages.length = 0; }
  private quiet = false;
  message(text: string, seconds = 1.5) { if (!this.quiet) this.messages.push({ text, until: this.time + seconds }); }

  /** Play a simple beep (no sound files needed). */
  beep(pitch = 660, length = 0.1) {
    if (this.vars.soundOn === false) return;
    try {
      const ac = this.sound.ac, out = this.sound.out;
      if (!ac || !out) return;
      this.sound.wake();
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'square';
      osc.frequency.value = pitch;
      gain.gain.setValueAtTime(0.08, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + length);
      osc.connect(gain).connect(out);
      osc.start();
      osc.stop(ac.currentTime + length);
    } catch { /* sound is optional */ }
  }

  // ---------- 🔊 sounds and music ----------
  /** Play a sound (volume 0..1, pitch 1 its own). */
  playSound(name: string, volume = 1, pitch = 1) { if (this.vars.soundOn === false) return; this.sound.play(name, volume, pitch); }
  /** Play a sound over and over (until stopSound). */
  loopSound(name: string, volume = 1, pitch = 1) { this.sound.play(name, volume, pitch, true); }
  /** Stop a sound, or every sound when no name (not the music). */
  stopSound(name?: string) { this.sound.stop(name); }
  /** Whether a sound (or the music) is playing. */
  soundPlaying(name: string) { return this.sound.isPlaying(name); }
  /** 🎵 Play music: one track, looping; a new one crossfades in (the same one goes on). */
  playMusic(name: string, fade = 1, volume = 1) { if (this.vars.musicOn === false) return; this.sound.playMusic(name, fade, volume); }
  /** Stop the music, fading out. */
  stopMusic(fade = 1) { this.sound.stopMusic(fade); }
  /** The music playing now ('' none). */
  get music() { return this.sound.musicName; }
  /** Everything's volume, 0..1. */
  get volume() { return this.sound.volume; }
  set volume(v: number) { this.sound.volume = v; }

  /** Freeze the game and show a Game Over screen (↺ Play again; in a later room, ↺ Try this room again too). */
  gameOver(text = 'Game Over') { this.finish('lost', text); }

  /** Start over: the game's start room (or 💾 the last room reached), its variables at their start (or 💾 saved) values. */
  restart() {
    // (its sounds stop; the first room's music starts again)
    this.sound.stop();
    this.sound.stopMusic(0.3);
    for (const i of this.instances) i.alive = false;
    this.instances = [];
    // the game's own variables, at their starting values (a 💾 saved one at its saved value)
    this.vars = startVars(this.project.globals);
    // ⏲ timers start over (the game's ⏳ offline ones come back from the device, having run on by the clock)
    this.timersBy = new Map();
    this.loadOffline();
    // 💰 each currency: a game variable of its own, at its start (a game variable of the same name wins)
    for (const c of this.project.currencies ?? []) if (!(c.name in this.vars)) this.vars[c.name] = c.start;
    this.tableRows = new Map((this.project.tables ?? []).map((t) => [t.name, t.rows.map((r) => ({ ...r }))]));
    for (const v of this.project.globals ?? []) if (v.saved && this.saved.vars && v.name in this.saved.vars) this.vars[v.name] = this.saved.vars[v.name];
    // 🐚 the shell's progress: 💾 a profile's from its save (its currencies too), or fresh
    const prof = !!this.project.profile?.on;
    if (prof) for (const [k, v] of Object.entries(this.saved.currencies ?? {})) if ((this.project.currencies ?? []).some((c) => c.name === k)) this.vars[k] = Number(v) || 0;
    if (prof && typeof this.saved.page === 'string' && !('page' in this.vars)) this.vars.page = this.saved.page;
    this.shell = new Shell(this.project, { get: (n) => Number(this.vars[n]) || 0, set: (n, v) => { this.vars[n] = v; } }, () => Date.now(), (t) => { const v = this.pickFrom(t); return v === undefined ? undefined : String(v); },
      stateFrom(prof ? this.saved.shell : null, Date.now()));
    this.awayMin = prof && this.saved.at ? Math.max(0, (Date.now() - Number(this.saved.at)) / 60000) : 0;
    this.shell.tick();
    this.shell.rings = this.shell.rings.filter((r) => r.type === 'newDay');
    // 🏕 back after a minute or more away: "When the player comes back" rings once, on the first frame
    if (this.awayMin >= 1) this.shell.rings.push({ type: 'cameBack', name: '' });
    this.flies = []; this.pops = [];
    this.score = this.project.settings.saveScore ? Number(this.saved.score ?? 0) : 0;
    this.time = 0;
    this.lifeLostAt = -Infinity;
    this.messages = [];
    this.overText = null;
    this.ended = null;
    this.endButtons = [];
    this.going = null;
    this.hud = '';
    this._lives = Math.max(0, Math.round(this.project.settings.lives ?? 0));
    this._health = this.healthMax;
    this.outNext = { health: false, lives: false };
    const start = (this.project.settings.saveRoom && this.saved.room ? findRoom(this.project, this.saved.room) : null)
      ?? (this.opts.startRoom ? findRoom(this.project, this.opts.startRoom) : null) ?? this.rooms[0];
    this.placeRoom(Math.max(0, this.rooms.indexOf(start)));
    // ⏳ the game's first room goes in behind its loading screen too (unless it says not)
    const first = Math.max(0, this.rooms.indexOf(start)), lf = loadingFor(this.rooms[first], this.project);
    if (lf && lf.atStart) this.going = { to: first, t: 0, phase: 'hold', tr: { kind: 'fade', dir: 'left', colour: lf.background, seconds: lf.fadeSeconds, hold: 0 }, load: { cfg: lf, shown: 0, clock: 0 } };
  }

  /**
   * ⏳ What is known about the wait now: models ready, seconds so far and seconds left as best estimated -- the longer of the
   * least time still to run and the models' rate so far (seconds a model, for those left), never past the most it may take.
   */
  private loadingStats(g: NonNullable<Game['going']>): { done: number; total: number; elapsed: number; eta: number | null } {
    const L = g.load!, m = this.modelsProgress(), t = g.phase === 'hold' ? g.t : L.cfg.maxSeconds;
    const minLeft = Math.max(0, L.cfg.minSeconds - t);
    let eta: number | null = minLeft;
    if (L.cfg.waitForModels && m.total && m.done < m.total) eta = m.done > 0 ? Math.max(minLeft, (t / m.done) * (m.total - m.done)) : t > 1.5 ? null : Math.max(minLeft, 2);
    if (eta != null) eta = Math.min(eta, Math.max(0, L.cfg.maxSeconds - t));
    return { done: m.done, total: m.total, elapsed: L.clock, eta };
  }
  /** ⏳ How many of the room's 3D models are ready (a model with an error is done: nothing more will come of waiting). */
  private bodyOffSince = new Map<number, number>();
  private modelsProgress(): { done: number; total: number } {
    let done = 0, total = 0;
    for (const inst of this.instances) {
      if (!inst.alive || !inst.isModel) continue;
      total++;
      const look = inst.ownLook ?? inst.obj.sprite.model;
      if (!look || !this.live) { done++; continue; }
      const st = look.ccbs ? this.live.ccbsStatus(inst.id) : this.live.status(look);
      // 🫀 a model with its live body on is ready only once that body is running (it opens seconds after the model shows;
      // before, the loading screen lifted as soon as the model was in, and the body popped in behind it). A body that can't
      // open ("failed", "busy") is done: nothing more will come of waiting. 'off' is waited for only until the first frames.
      if (st !== 'loading' && inst.liveBody) {
        const b = this.live.liveBodyState(inst.id).state;
        // (the 2 s of grace for 'off' count from when the MODEL became ready: the body slot is made a frame later, in the draw)
        if (b === 'off') { if (!this.bodyOffSince.has(inst.id)) this.bodyOffSince.set(inst.id, performance.now()); }
        else this.bodyOffSince.delete(inst.id);
        if (b === 'opening' || (b === 'off' && performance.now() - (this.bodyOffSince.get(inst.id) ?? 0) < 2000)) continue;
      }
      if (st !== 'loading') done++;
    }
    return { done, total };
  }

  // ============================================================
  // 🚪 Rooms
  // ============================================================

  /** The room being played (its name). */
  get room(): string { return this.rooms[this.roomIndex]?.name ?? ''; }
  /** Which room it is, counting from 1. */
  get roomNumber(): number { return this.roomIndex + 1; }

  /** Go to a room, by its name (fading out and in: what changes on the way is done behind the black). */
  gotoRoom(name: string, how?: TransitionKind | '') {
    const r = findRoom(this.project, name);
    if (!r) { this.warnOnce(`There's no room called "${name}"`); return; }
    this.goTo(this.rooms.indexOf(r), 0, how);
  }
  /** The next room in the list. In the last room, the game is won. */
  nextRoom(how?: TransitionKind | '') {
    if (this.roomIndex + 1 < this.rooms.length) this.goTo(this.roomIndex + 1, 0, how);
    else this.win();
  }
  /** Start this room again (🔁 persistent objects keep everything). */
  restartRoom(how?: TransitionKind | '') { this.goTo(this.roomIndex, 0, how); }
  /** You win: on to the next room, or in the last room a "You win" screen (↺ Play again). */
  win(text = 'You win! 🎉') {
    if (this.overText !== null || this.going) return;
    if (this.roomIndex + 1 < this.rooms.length) { this.ringAll('won'); this.message(text, 1.5); this.goTo(this.roomIndex + 1, 1.2); return; }
    this.finish('won', text);
  }

  // ============================================================
  // 🏁 WIN & LOSE (types.ts WinLoseRules: Game tab › 🏁 Win & lose, or a room's own): rules checked at the end of every
  // frame, the goal shown at the top, and the end screens -- 🏆 won (⭐ stars), 💀 lost -- with their buttons. The
  // Win and Game over blocks end it the same way.
  // ============================================================
  /** How it ended, while its end screen shows: won or lost, whether there's a next room, its stars, when. */
  private ended: { how: 'won' | 'lost'; next: boolean; stars: number; best: number; seconds: number; at: number } | null = null;
  /** (the end screen's buttons, on the screen's own frame: a tap on one does it; Enter / Space, the first) */
  private endButtons: { x: number; y: number; w: number; h: number; act: 'next' | 'retry' | 'restart'; label: string }[] = [];
  /** (when this room started, the game's clock then -- and its score, variables, lives and health: ↺ Try again starts it there) */
  private roomStartAt = 0;
  private roomStart: { score: number; vars: Record<string, any>; lives: number; health: number } | null = null;
  /** (the 'clear' rules whose nodes have had copies in this room: "none left" means they've gone, not that there were none) */
  private ruleSeen = new Set<string>();
  /** 🏁 The rules now: this room's own, or the game's (null: none). */
  get rulesNow(): WinLoseRules | null { return this.rooms[this.roomIndex]?.rules ?? this.project.rules ?? null; }
  /** ⏱ Seconds since this room started. */
  get roomTime() { return Math.max(0, this.time - this.roomStartAt); }
  /** 🏆 The score made in this room (the score carries from room to room: a room's goal is its own points). */
  get roomScore() { return this.score - (this.roomStart?.score ?? 0); }
  /** Has it ended (won or lost: its end screen shows)? */
  get isOver() { return this.overText !== null; }
  /** "Won" or "lost" while its end screen shows ('' while playing). */
  get result(): '' | 'won' | 'lost' { return this.ended?.how ?? ''; }
  /** (every copy's "When it's won" / "When it's lost") */
  private ringAll(type: 'won' | 'lost') {
    if (!this.listensFor(type)) return;
    for (const i of this.instances.slice()) if (i.alive) this.runType(i, type);
  }
  /** (the end: the game kept, the end screen's words, "When it's won / lost") */
  private finish(how: 'won' | 'lost', text: string, more: { next?: boolean; stars?: number; best?: number } = {}) {
    if (this.overText !== null) { this.overText = text; return; }
    this.saveGame();
    this.keepBest();
    this.overText = text;
    this.ended = { how, next: !!more.next, stars: more.stars ?? 0, best: more.best ?? 0, seconds: this.roomTime, at: performance.now() };
    // (what was being said goes: the end card says it now -- what "When it's won / lost" says still shows)
    this.messages.length = 0;
    this.ringAll(how);
  }
  /** (the names a 'clear' rule watches: its own, or -- blank, to lose -- the 🎮 playable nodes'; blank, to win: none) */
  private ruleNames(rule: GameRule, side: 'win' | 'lose' = 'win'): string {
    const who = String(rule.who ?? '').trim();
    return who || (side === 'lose' ? this.project.objects.filter((o) => o.playable).map((o) => o.name).join(', ') : '');
  }
  /** Is this rule met now? */
  ruleMet(rule: GameRule, side: 'win' | 'lose' = 'win'): boolean {
    const v = Number(rule.value);
    switch (rule.kind) {
      case 'score': return Number.isFinite(v) && this.roomScore >= v;
      case 'time': return Number.isFinite(v) && this.roomTime >= v;
      case 'clear': {
        const names = this.ruleNames(rule, side);
        if (!names) return false;
        const key = `${side}:${names}`;
        if (this.all(names).length > 0) { this.ruleSeen.add(key); return false; }
        return this.ruleSeen.has(key);
      }
      case 'reach': {
        const what = String(rule.what ?? '').trim();
        if (!what) return false;
        const who = String(rule.who ?? '').trim();
        const movers = who ? this.all(who) : this.controlled ? [this.controlled] : [];
        const goals = this.all(what);
        return movers.some((a) => a.alive && goals.some((b) => b !== a && a.touches(b)));
      }
      case 'var': {
        const name = String(rule.name ?? '').trim();
        if (!name || !Number.isFinite(v) || !(name in this.vars)) return false;
        const x = Number(this.vars[name]);
        return Number.isFinite(x) && (rule.below ? x <= v : x >= v);
      }
      case 'lives': return (this.project.settings.lives ?? 0) > 0 && this._lives <= 0;
      case 'health': return this._health <= 0 && (!!this.project.settings.showHealth || this.project.settings.healthMax !== undefined);
      default: return false;
    }
  }
  /** (the end of every frame: is it lost -- or won? Lost is checked first.) */
  private checkRules() {
    const r = this.rulesNow;
    if (!r || this.overText !== null || this.going || this.story) return;
    for (const rule of r.lose ?? []) if (!rule.off && this.ruleMet(rule, 'lose')) { this.endWith('lost'); return; }
    const win = (r.win ?? []).filter((x) => !x.off);
    if (!win.length) return;
    const met = win.map((rule) => this.ruleMet(rule, 'win'));
    if (r.winAll ? met.every(Boolean) : met.some(Boolean)) this.endWith('won');
  }
  /** (ended by the rules: its words, its ⭐ stars and the best kept, a next room or not) */
  private endWith(how: 'won' | 'lost') {
    const r = this.rulesNow;
    const last = this.roomIndex + 1 >= this.rooms.length;
    let stars = 0, best = 0;
    if (how === 'won' && r?.stars) {
      const { by, two, three } = r.stars;
      stars = by === 'score' ? (this.roomScore >= three ? 3 : this.roomScore >= two ? 2 : 1) : (this.roomTime <= three ? 3 : this.roomTime <= two ? 2 : 1);
      best = this.keepStars(stars);
    }
    const text = how === 'won' ? (r?.winText?.trim() || (last ? 'You win! 🎉' : 'Level complete! 🏆')) : (r?.loseText?.trim() || 'Game over');
    this.finish(how, text, { next: how === 'won' && !last, stars, best });
  }
  /** ⭐ This room's best stars, kept on the device (the better of the two comes back). */
  private keepStars(stars: number): number {
    const key = `pocketforge-stars:${this.project.name || 'Untitled'}`, room = this.rooms[this.roomIndex]?.name ?? String(this.roomIndex);
    try {
      const all = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, number>;
      const best = Math.max(stars, Number(all[room]) || 0);
      if (best !== all[room]) { all[room] = best; localStorage.setItem(key, JSON.stringify(all)); }
      return best;
    } catch { return stars; }
  }
  /** (an end screen's button: on to the next room, this room again from where it started, or the whole game again) */
  private endAct(act: 'next' | 'retry' | 'restart') {
    const at = this.roomIndex;
    this.ended = null;
    this.endButtons = [];
    if (act === 'restart') { this.restart(); return; }
    this.overText = null;
    if (act === 'retry') {
      // (as it was when the room started: the score, the game's variables, lives and health)
      const s = this.roomStart;
      if (s) { this.score = s.score; this.vars = { ...s.vars }; this._lives = s.lives; this._health = s.health; this.outNext = { health: false, lives: false }; }
      this.goTo(at, 0);
      return;
    }
    this.goTo(Math.min(this.rooms.length - 1, at + 1), 0);
  }
  /** 🏁 Win now (as the rules would): the end screen -- or, with a next room, Level complete. */
  winRoom() { if (this.overText === null && !this.going) this.endWith('won'); }
  /** 💀 Lose now (as the rules would). */
  loseRoom() { if (this.overText === null && !this.going) this.endWith('lost'); }
  /** 🖥 Whether the score, lives, health bar and goal are drawn in this room: the room's own say (Room.hud), else not
   *  on a TITLE SCREEN -- the first of several rooms, with a UI piece that goes on to another room (a 🔘 button whose
   *  job is that, or a 👆 event on it with Next room / Go to room / Start level) -- and drawn everywhere else. (Found
   *  playtesting: "Score: 0", hearts and "🏆 0 / 20" over a title screen's ▶ START.) Worked out once a room. */
  private hudHere(): boolean {
    const room = this.rooms[this.roomIndex];
    if (!room) return true;
    if (room.hud !== undefined) return room.hud !== false;
    if (this.hudFor?.room === room) return this.hudFor.on;
    let title = false;
    if (this.roomIndex === 0 && this.rooms.length > 1) {
      const goesOn = new Set(['nextRoom', 'gotoRoom', 'startLevel']);
      const names = new Set<string>();
      for (const n of room.ui ?? []) {
        if (n.does && (n.does.job === 'nextRoom' || n.does.job === 'gotoRoom')) { title = true; break; }
        names.add(n.name);
      }
      if (!title) title = this.project.objects.some((o) => (o.events ?? []).some((e) => (e.type === 'uiRelease' || e.type === 'uiPress') && names.has(String(e.param ?? '')) && (e.actions ?? []).some((a) => goesOn.has(a.block))));
    }
    this.hudFor = { room, on: !title };
    return !title;
  }
  private hudFor: { room: unknown; on: boolean } | null = null;
  /** 🎯 The goal, as words for the top of the screen ("👾 3 left  ·  ⏱ 0:42"); '' none. */
  goalText(): string {
    const r = this.rulesNow;
    if (!r || r.showGoal === false) return '';
    const mmss = (sec: number) => { const t = Math.max(0, Math.ceil(sec)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
    const look = (names: string) => {
      const first = names.split(',')[0]?.trim() ?? '';
      const o = this.project.objects.find((x) => x.name === first);
      return o?.sprite.shape === 'emoji' && o.sprite.emoji ? o.sprite.emoji : first;
    };
    const bits: string[] = [];
    for (const rule of r.win ?? []) {
      if (rule.off) continue;
      const v = Number(rule.value);
      if (rule.kind === 'score' && Number.isFinite(v)) bits.push(`🏆 ${Math.floor(this.roomScore)} / ${v}`);
      else if (rule.kind === 'clear') { const names = this.ruleNames(rule); if (names) bits.push(`${look(names)} ${this.all(names).length} left`); }
      else if (rule.kind === 'reach' && String(rule.what ?? '').trim()) { const to = look(String(rule.what)); bits.push(to === '🏁' ? 'Reach 🏁' : `🏁 ${to}`); }
      else if (rule.kind === 'time' && Number.isFinite(v)) bits.push(`⏱ ${mmss(v - this.roomTime)}`);
      else if (rule.kind === 'var' && rule.name && Number.isFinite(v)) bits.push(`${rule.name} ${Math.floor(Number(this.vars[rule.name]) || 0)} / ${v}`);
    }
    for (const rule of r.lose ?? []) if (!rule.off && rule.kind === 'time' && Number.isFinite(Number(rule.value))) bits.push(`⏳ ${mmss(Number(rule.value) - this.roomTime)}`);
    return bits.join('   ·   ');
  }
  private goTo(index: number, after = 0, how?: TransitionKind | '') {
    if (this.going) return;
    const own = this.rooms[index]?.transition;
    const tr: Required<Transition> = {
      kind: how || own?.kind || 'fade', dir: own?.dir ?? 'left', colour: own?.colour ?? '#000000',
      seconds: Math.max(0.05, own?.seconds ?? ROOM_FADE), hold: Math.max(0, own?.hold ?? ROOM_HOLD),
    };
    if (tr.kind === 'cut') { tr.seconds = 0.01; }
    // ⏳ a loading screen for the room: it fades in over the game, stays while the room's models load, and fades away
    const lf = loadingFor(this.rooms[index], this.project);
    if (lf) { tr.kind = 'fade'; tr.colour = lf.background; tr.seconds = lf.fadeSeconds; tr.hold = 0; }
    this.going = { to: index, t: -after, phase: 'out', tr, ...(lf ? { load: { cfg: lf, shown: 0, clock: 0 } } : {}) };
  }
  // ============================================================
  // 💬 Stories
  // ============================================================

  /** Play a story (Game tab › Stories) by its name. Tap to go on (or, not paused, it goes on by itself). */
  playStory(name: string) {
    const k = String(name ?? '').trim().toLowerCase();
    const s = (this.project.stories ?? []).find((x) => x.name.trim().toLowerCase() === k || x.id === name);
    if (!s || !s.lines.length) { this.warnOnce(`There's no story called "${name}"`); return; }
    this.story = { s, i: 0, shown: 0, done: 0, pause: s.pause !== false };
  }
  /** One line in the story box: text, who says it, and whether the game waits for a tap. */
  say(text: string, speaker = '', pause = true) {
    this.story = { s: { id: '', name: '', lines: [{ text: String(text ?? ''), speaker: String(speaker ?? '') || undefined }] }, i: 0, shown: 0, done: 0, pause };
  }
  /** Whether a story is playing (game.storyPlaying). */
  get storyPlaying() { return !!this.story; }
  /** Its line now. */
  private storyLine(): StoryLine | null { return this.story ? this.story.s.lines[this.story.i] ?? null : null; }
  /** Typing, tapping and going on; at its end, "When a story ends". True while the game waits for it. */
  private stepStory(tap: { x: number; y: number } | null): boolean {
    const st = this.story;
    if (!st) return false;
    const line = this.storyLine();
    const len = line?.text.length ?? 0;
    if (st.shown < len) st.shown = Math.min(len, st.shown + this.realDt * STORY_CPS);
    else st.done += this.realDt;
    const next = st.pause ? !!tap : st.done >= STORY_READ + len * 0.03;
    if (st.pause && tap && st.shown < len) { st.shown = len; return true; } // (a tap shows the whole line first)
    if (next) {
      st.i++; st.shown = 0; st.done = 0;
      if (st.i >= st.s.lines.length) {
        const name = st.s.name;
        this.story = null;
        if (name) for (const inst of [...this.instances]) for (const ev of this.events.get(inst.obj.id) ?? []) {
          if (ev.def.type === 'storyEnd' && (!ev.def.param || ev.def.param.trim().toLowerCase() === name.trim().toLowerCase())) this.run(ev, inst, null);
        }
        return st.pause;
      }
    }
    return st.pause;
  }
  /** The story box: a picture (or a live model, close up) at its side, the speaker's name, the text typing out. */
  private drawStory(ctx: CanvasRenderingContext2D) {
    const st = this.story, line = this.storyLine();
    if (!st || !line) return;
    const W = this.viewW, H = this.viewH;
    const bh = Math.max(96, Math.min(180, H * 0.3)), m = 12;
    const x = m, y = H - bh - m, w = W - m * 2;
    ctx.save();
    ctx.fillStyle = 'rgba(12,14,24,0.88)';
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, bh, 12);
    ctx.fill();
    ctx.stroke();
    // the picture at its side
    const pic = bh - 16, right = line.side === 'right';
    const px = right ? x + w - pic - 8 : x + 8, py = y + 8;
    let hasPic = false;
    const img = line.image ? this.images.get(line.image) : undefined;
    if (img && img.complete && img.naturalWidth) {
      const k = Math.min(pic / img.naturalWidth, pic / img.naturalHeight);
      ctx.drawImage(img, px + (pic - img.naturalWidth * k) / 2, py + (pic - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
      hasPic = true;
    } else if (line.live) hasPic = this.drawLivePortrait(ctx, line, px, py, pic);
    const tx = hasPic && !right ? px + pic + 12 : x + 16, tw = w - 32 - (hasPic ? pic + 12 : 0);
    let ty = y + 26;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    if (line.speaker) {
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.fillStyle = line.colour ?? '#ffd166';
      ctx.fillText(line.speaker, tx, ty);
      ty += 26;
    }
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    const text = line.text.slice(0, Math.floor(st.shown));
    for (const row of wrapText(ctx, text, tw)) { if (ty > y + bh - 8) break; ctx.fillText(row, tx, ty); ty += 22; }
    if (st.pause && st.shown >= line.text.length && Math.floor(this.time * 3 + st.done * 3) % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.font = '14px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('▼ tap', right ? px - 10 : x + w - 12, y + bh - 10);
    }
    ctx.restore();
  }
  /** (a live portrait: 🧍, drawn in drawLivePortrait) */
  private livePortraits = new Map<string, { sx: number; sy: number; sw: number; sh: number }>();
  private drawLivePortrait(ctx: CanvasRenderingContext2D, line: StoryLine, x: number, y: number, size: number): boolean {
    const obj = this.project.objects.find((o) => o.name === line.live);
    const cell = obj?.sprite.model ? this.livePortraits.get(obj.sprite.model.name) : undefined;
    if (!cell || !this.live) return false;
    const m = idleAt(line.idle && Object.keys(line.idle).length ? line.idle : obj!.sprite.model!.idle, this.time, 1);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.clip();
    ctx.translate(x + size / 2, y + size);
    ctx.rotate((m.rot * Math.PI) / 180);
    ctx.scale(1, m.sy);
    ctx.drawImage(this.live.canvas, cell.sx, cell.sy, cell.sw, cell.sh, -size / 2, -size + m.dy * size, size, size);
    ctx.restore();
    return true;
  }

  /** Transitions that show the old room's picture going away (it's taken as the switch happens). */
  private snapKind(k: TransitionKind) { return k === 'slide' || k === 'zoom' || k === 'crossfade'; }

  /** Put a room's objects in (🔁 persistent ones carried in, a placed copy of one becoming where it stands) and start it. */
  private placeRoom(index: number) {
    // 🏁 the room's start: its clock, and what ↺ Try again starts it with
    this.roomStartAt = this.time;
    this.ruleSeen.clear();
    this.roomStart = { score: this.score, vars: Object.fromEntries(Object.entries(this.vars).map(([k, v]) => [k, Array.isArray(v) ? v.slice() : v])), lives: this._lives, health: this._health };
    this.roomIndex = index;
    const room = this.rooms[index];
    this.particles.clear(); this.marks.length = 0; this.fading = [];
    this.cam3d = {};
    this.lookYaw = null;
    // 🎥 the room's own 3D camera to start on (camera3d.ts), snapped to where it should be
    this.cam3dUse = startCamera(room)?.id ?? null; this.cam3dPose = null;
    // 🎱 a new room, a new physics world (a carried copy's body goes into it at the next step); ⚔️ no battle going on
    this.physics?.dispose(); this.physics = null;
    this.battle = null; this.shots = []; this.turnDone = false;
    // 📐 its size, 🎥 its camera
    this.width = Math.max(this.viewW, room?.width ?? this.viewW);
    this.height = Math.max(this.viewH, room?.height ?? this.viewH);
    const carried = this.instances.filter((i) => i.alive && i.obj.persistent);
    // (the rest are gone with the room they were in)
    for (const i of this.instances) if (!carried.includes(i)) i.alive = false;
    this.instances = carried;
    this.messages = [];
    this.tags.clear();
    for (const c of carried) if (c.tag) this.tags.set(c.tag, c);
    const used = new Set<GameInstance>();
    const made: GameInstance[] = [];
    for (const placed of room?.scene ?? []) {
      const obj = this.project.objects.find((o) => o.id === placed.objectId);
      if (!obj) continue;
      const mine = obj.persistent ? carried.find((c) => c.obj === obj && !used.has(c)) : undefined;
      if (mine) { used.add(mine); mine.x = mine.xprevious = placed.x; mine.y = mine.yprevious = placed.y; continue; }
      const made1 = this.addPlaced(obj, placed);
      // 📌 pinned: where its pin puts it in this room, whatever the screen's size
      if (placed.at && made1) { const q = placedAt(placed.at, made1.w, made1.h, this.width, this.height); made1.x = made1.xprevious = q.x; made1.y = made1.yprevious = q.y; }
      // 📏 Height & Placement: a 3D copy starts where its height says (touching: on the surface, as before)
      if (placed.height && made1 && this.is3d) made1.z = startZ(placed, this.groundAt(made1.cx, made1.cy));
      made.push(made1);
    }
    // 🎥 its camera, straight onto what it follows (no drift in from the last room)
    const rc = room?.camera ?? {};
    Object.assign(this.cam, { smooth: Math.max(0, Math.min(0.98, rc.smooth ?? 0.85)), shakeT: 0, sx: 0, sy: 0, x: rc.x ?? 0, y: rc.y ?? 0, turn: rc.turn === 'node' ? 'node' : 'north', rot: 0 });
    this.camFrom(rc);
    // 🎮 who the player controls (before the camera: it may follow them)
    this.startControl();
    this.camera.follow(rc.follow ? rc.follow : null);
    this.stepCamera(0, true);
    // 🎵 its music (left out: what was playing goes on)
    if (room?.music !== undefined) { if (room.music) this.sound.playMusic(room.music, 1); else this.sound.stopMusic(1); }
    // "When a room starts": every object in it, carried ones too
    for (const inst of [...this.instances]) {
      for (const ev of this.events.get(inst.obj.id) ?? []) if (ev.def.type === 'roomStart') this.run(ev, inst, null);
    }
    void made;
  }

  // ============================================================
  // 💾 Saved on this device
  // ============================================================

  /** A 💾 saved object variable's value from last play (the first copy's), to start a copy with. */
  savedVarsOf(obj: ObjectDef): Record<string, any> {
    const kept = this.saved.objects?.[obj.name];
    if (!kept) return {};
    const out: Record<string, any> = {};
    for (const v of obj.vars ?? []) if (v.saved && v.name in kept) out[v.name] = kept[v.name];
    return out;
  }
  /** Save what's 💾 marked now (it's also saved at every room change, a win, game over and when the game stops). */
  saveGame() {
    const data: SaveData = {};
    const gv: Record<string, any> = {};
    for (const v of this.project.globals ?? []) if (v.saved) gv[v.name] = this.vars[v.name];
    if (Object.keys(gv).length) data.vars = gv;
    const objects: Record<string, Record<string, any>> = {}, chars: Record<string, CcbsChange> = {};
    for (const obj of this.project.objects) {
      const first = this.instances.find((i) => i.alive && i.obj === obj);
      const savedVars = (obj.vars ?? []).filter((v) => v.saved);
      if (savedVars.length) {
        const keep: Record<string, any> = { ...(this.saved.objects?.[obj.name] ?? {}) };
        if (first) for (const v of savedVars) keep[v.name] = first.vars[v.name];
        objects[obj.name] = keep;
      }
      if (obj.sprite.model?.ccbs?.remember) {
        const was = this.saved.characters?.[obj.name] ?? {};
        chars[obj.name] = first ? { ...was, ...first.ccbsNow, ...(first.ccbsNow.belly === undefined && first.bellyChanged ? { belly: first.belly } : {}) } : was;
      }
    }
    if (Object.keys(objects).length) data.objects = objects;
    if (Object.keys(chars).length) data.characters = chars;
    if (this.project.settings.saveScore) data.score = Math.floor(this.score);
    if (this.project.settings.saveRoom) data.room = this.rooms[this.going?.to ?? this.roomIndex]?.name ?? this.saved.room;
    // 💾 a profile: its currencies, the shell's progress (not this run's picks), the page open, when
    if (this.project.profile?.on && this.shell) {
      const cur: Record<string, number> = {};
      for (const c of this.project.currencies ?? []) cur[c.name] = Number(this.vars[c.name]) || 0;
      data.currencies = cur;
      data.shell = { ...this.shell.state, picks: [] };
      if (typeof this.vars.page === 'string') data.page = this.vars.page;
      data.at = Date.now();
      this.profileKept = JSON.stringify([cur, this.shell.state, data.vars]);
    }
    this.saved = data;
    writeSave(this.project.name, data, this.saveSlotNow);
  }
  /** Forget everything this game saved on the device (the next play starts fresh). */
  eraseSave() {
    this.saved = {};
    writeSave(this.project.name, null, this.saveSlotNow);
  }
  /** 💾 A character who remembers her changes starts the game as she was left (laid on her look before she loads). */
  private rememberCharacters() {
    for (const obj of this.project.objects) {
      const c = obj.sprite.model?.ccbs;
      const was = c?.remember ? this.saved.characters?.[obj.name] : undefined;
      if (!c || !was) continue;
      if (was.belly != null) c.belly = was.belly;
      if (was.bust != null) c.bust = was.bust;
      if (was.body) c.body = { ...(c.body ?? {}), ...was.body };
      if (was.pregnant != null) c.pregnant = was.pregnant;
      if (was.outfit != null) c.outfit = was.outfit === '' || was.outfit === 'her own' ? undefined : was.outfit;
      if (was.paint !== undefined) { c.paint = was.paint ?? undefined; if (was.paint) c.outfit = undefined; }
      const head = { ...(c.head ?? {}) };
      if (was.hair != null) head.hair = was.hair;
      if (was.hairColour != null) head.hairColour = was.hairColour;
      if (was.eyes != null) head.eyes = was.eyes;
      if (was.beard != null) head.beard = was.beard;
      if (Object.keys(head).length) c.head = head;
    }
  }

  // ============================================================
  // Start / stop
  // ============================================================

  start() {
    this.lastT = this.lastT0 = performance.now();
    this.turnHint();
    window.addEventListener('orientationchange', () => setTimeout(() => this.turnHint(), 400));
    const loop = (t: number) => {
      // ⏱ at most 30 or 60 frames a second (a 120 Hz screen, or a battery spared): a frame come too soon is skipped
      const cap = this.project.settings.fpsCap;
      if (cap && t - this.lastT < 1000 / cap - 1.5) { this.raf = requestAnimationFrame(loop); return; }
      this.dt = Math.min(0.05, (t - this.lastT) / 1000); // cap so a lag spike doesn't teleport things
      this.realDt = Math.min(0.25, (t - this.lastT) / 1000); // (fades go by the clock, however slow the frames)
      const st = this.project.settings;
      // (⏬ automatic quality never takes a game kept to 30 for a slow one)
      this.frames.frame(Math.min(1, (t - this.lastT0) / 1000), st.autoQuality ? Math.min(st.autoQualityBelow ?? 40, (st.fpsCap ?? 1000) - 5) : 0);
      this.lastT0 = t;
      this.lastT = t;
      this.particles.light = this.frames.quality === 'low';
      if (this.live) this.live.lighter = this.frames.quality === 'low';
      if (this.s3d) this.s3d.maxRatio = this.sharpest();
      // 🐞 paused: drawn, not stepped (⏭ steps one frame); a tap picks a copy to look at
      if (this.paused && !this.stepOnce) {
        this.dt = 0;
        if (this.tapped && this.debug) this.debugPick(this.tapped.x, this.tapped.y);
        this.tapped = null;
      } else if (this.uiPausing && !this.stepOnce) {
        // ⏸ a pause menu or a shop showing (a piece that pauses): only the UI and its events go on
        this.dt = 0;
        this.tapped = null;
        this.runUiQueue();
      } else {
        if (this.stepOnce) this.dt = 1 / 60;
        this.stepOnce = false;
        if (this.debug && this.tapped) this.debugPick(this.tapped.x, this.tapped.y);
        this.runUiQueue();
        this.update();
      }
      this.render();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.keepBest();
    if (!this.stopped) this.saveGame();
    this.stopped = true;
    if (this.live && this.live === this.opts.live) this.live.releaseGame(); // (borrowed: given back, not thrown away)
    else this.live?.dispose();
    this.live = null;
    this.cleanup.forEach((fn) => fn());
    this.cleanup = [];
    this.sound.dispose();
    this.s3d?.canvas.remove();
    this.s3d?.dispose();
    this.s3d = null;
    this.physics?.dispose(); this.physics = null;
  }

  // ============================================================
  // Internals
  // ============================================================

  private log(msg: string, kind: 'error' | 'info' = 'info', where?: LogWhere) {
    if (this.opts.onLog) this.opts.onLog(msg, kind, where);
    else if (kind === 'error') console.error(msg);
  }

  /**
   * A copy placed in the room, made as the room starts: its ID, its size in the scene (⤢ Scale in the editor) and
   * 🔹 its own settings over its node's (copies.ts) -- colour, emoji, turn, mirror, layer, hidden, its variables'
   * starting values -- all before its Create event runs, so the event sees them.
   */
  private addPlaced(obj: ObjectDef, placed: Instance) {
    const inst = new GameInstance(this.nextId++, obj, placed.x, placed.y, this);
    this.tagCopy(inst, placed.name);
    const sx = placed.sx ?? 1, sy = placed.sy ?? 1;
    if (sx !== 1 || sy !== 1) { inst.w = Math.max(1, Math.round(obj.sprite.w * sx)); inst.h = Math.max(1, Math.round(obj.sprite.h * sy)); }
    const own = placed.own;
    if (own) {
      if (own.color !== undefined) inst.color = own.color;
      if (own.emoji !== undefined) inst.emoji = own.emoji;
      // (turned from the way its art points)
      if (own.angle) inst.angle = inst.artFacing + own.angle;
      if (own.flipX) inst.flipX = true;
      if (own.layer !== undefined) inst.layer = own.layer;
      if (own.hidden) inst.visible = false;
      if (typeof own.view === 'number' && Number.isFinite(own.view)) inst.ownView = clampView(own.view);
      if (own.vars) {
        // (only its node's variables: one the node has dropped is left out)
        for (const v of obj.vars ?? []) if (v.name in own.vars) inst.vars[v.name] = cloneValue(own.vars[v.name]);
        // (a 💾 saved variable still starts at the value it had last play)
        Object.assign(inst.vars, this.savedVarsOf(obj));
      }
    }
    this.instances.push(inst);
    for (const ev of this.events.get(obj.id) ?? []) if (ev.def.type === 'create') this.run(ev, inst, null);
    return inst;
  }

  /** A copy made while playing (spawned): its node's ID and the next number. */
  private addInstance(obj: ObjectDef, x: number, y: number) {
    const inst = new GameInstance(this.nextId++, obj, x, y, this);
    this.tagCopy(inst);
    this.instances.push(inst);
    for (const ev of this.events.get(obj.id) ?? []) if (ev.def.type === 'create') this.run(ev, inst, null);
    return inst;
  }

  /** If any object is a live 3D model, load the 3D code and start loading the models. */
  private startModels() {
    const looks = this.project.objects.filter((o) => o.sprite.shape === 'model' && o.sprite.model).map((o) => o.sprite.model!);
    if (!looks.length) return;
    import('./live3d').then((m) => {
      if (this.stopped) return;
      const borrowed = this.opts.live;
      if (borrowed) borrowed.setLog((msg) => this.log(msg, 'error'));
      this.live = borrowed ?? new m.LiveModels((look, asset) => modelBytes(this.project, look, asset), (msg) => this.log(msg, 'error'));
      // 🦴 the bone editor's clips and poses play by name on the models rigged their way
      this.live.setRigs(this.project.rigs);
      // 🧍 and the Pose Builder's poses and clips, held by name by its people
      this.live.setPeople(this.project.peoplePoses);
      for (const look of looks) this.live.load(look);
      for (const f of this.pendingCcbs.splice(0)) f();
    }).catch((err) => this.log(`3D models need WebGL: ${(err as Error).message}`, 'error'));
  }

  private loadImages() {
    // (a live model's still picture, shown in the editor and while it loads)
    for (const o of this.project.objects) {
      const thumb = o.sprite.shape === 'model' ? o.sprite.model?.thumb : undefined;
      if (!thumb) continue;
      const img = new Image();
      img.src = thumb;
      this.images.set('thumb:' + o.id, img);
    }
    for (const a of this.project.assets) {
      if (!a.mime.startsWith('image/')) continue; // e.g. .glb models aren't drawn directly
      const img = new Image();
      img.src = a.dataUrl;
      this.images.set(a.id, img);
    }
  }

  /** Turn every event's blocks into a JavaScript function, once, before playing. */
  private compile() {
    this.learnNames();
    for (const obj of this.project.objects) {
      const list: CompiledEvent[] = [];
      // 🧲 its behaviours run as the events they make, before its own events (behaviours/index.ts); an error in one
      // is reported with the behaviour's name ("Piece › 🧲 Draggable › dragging #2")
      const mine = [
        ...behaviourEvents(obj).map((def, k) => ({ def, at: `🧲 ${def.group} › ${def.type} #${k + 1}`, where: { node: obj.id, part: 'behaviour' } as LogWhere })),
        // 🧩 a node's LINKED mechanics: their events made from the game's own pinned definitions (mechanics/uses.ts)
        ...mechanicEvents(obj, this.project).map((def, k) => ({ def, at: `🧩 ${def.group} › ${def.type} #${k + 1}`, where: { node: obj.id, part: 'mechanic' } as LogWhere })),
        ...obj.events.map((def, i) => ({ def, at: `${def.type}${def.param ? ' ' + def.param : ''} #${i + 1}`, where: { node: obj.id, event: i, part: 'event' } as LogWhere })),
      ];
      mine.forEach(({ def, at, where }) => {
        // ⏸ an event that's switched off isn't in the game at all (it doesn't even make its node touchable)
        if (def.off) return;
        const key = `${obj.name} › ${at}`;
        // These two helpers are available in all block code.
        // (like GameMaker, a variable's name alone means it: Belly is self.vars.Belly, level is game.vars.level)
        const body = `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(gmlInEvent(def, this.project))}\n}`;
        let fn: EventFn | null = null;
        try {
          fn = new Function('self', 'game', 'other', body) as EventFn;
        } catch (err) {
          this.log(`Code error in ${key}: ${(err as Error).message}`, 'error', where);
        }
        list.push({ def, fn, key, where });
        if (def.type === 'fpsBelow' || def.type === 'fpsAbove') this.frames.watch(Number(def.param) || 30);
        if (def.type === 'draw' || def.type === 'drawGui' || def.type === 'drawUnder') this.drawers.add(def.type);
      });
      this.events.set(obj.id, list);
    }
    // 🧩 a child does its parents' events first (the oldest parent's first), then its own; and counts as each of them
    const own = new Map(this.events);
    for (const obj of this.project.objects) {
      const chain: string[] = [], names = new Set<string>();
      for (let p = obj.parent; p && !chain.includes(p) && p !== obj.id; p = this.project.objects.find((o) => o.id === p)?.parent) {
        chain.unshift(p);
        const n = this.project.objects.find((o) => o.id === p)?.name;
        if (n) names.add(n);
      }
      this.kinds.set(obj.id, names);
      if (chain.length) this.events.set(obj.id, [...chain.flatMap((id) => own.get(id) ?? []), ...(own.get(obj.id) ?? [])]);
    }
  }

  /** Run one event safely — a bug in your code shows an error instead of crashing. */
  private run(ev: CompiledEvent, self: GameInstance, other: GameInstance | null, evenGone = false) {
    if (!ev.fn || (!self.alive && !evenGone)) return;
    const was = this.curSelf, wasOther = this.curOther;
    this.curSelf = self; this.curOther = other;
    try {
      ev.fn(self, this, other);
    } catch (err) {
      if (!this.reported.has(ev.key)) {
        this.reported.add(ev.key);
        this.log(`Error in ${ev.key}: ${(err as Error).message}`, 'error', ev.where);
      }
    } finally { this.curSelf = was; this.curOther = wasOther; }
  }
  /** Every event of a kind on a copy (its param, if given, matching). */
  private runType(inst: GameInstance, type: string, param?: string, other: GameInstance | null = null, evenGone = false) {
    for (const ev of this.events.get(inst.obj.id) ?? []) if (ev.def.type === type && (param === undefined || (ev.def.param ?? '') === param)) this.run(ev, inst, other, evenGone);
  }
  /** (does any node listen for this kind of event? — so the work for it is done only then) */
  private listensFor(type: string) {
    let k = this.listensCache.get(type);
    if (k === undefined) {
      k = false;
      for (const evs of this.events.values()) if (evs.some((e) => e.def.type === type)) { k = true; break; }
      this.listensCache.set(type, k);
    }
    return k;
  }
  private listensCache = new Map<string, boolean>();
  // ---------- 📨 MESSAGES (GameMaker's user events, by name) ----------
  /**
   * 📨 Send a message: every copy it's sent to (a name: every copy of that node, a copy, a list; none: everything)
   * runs its "When it gets message …" events for it, at once. The sender is their `other`.
   */
  send(message: string, to?: unknown) {
    const name = String(message ?? '').trim();
    if (!name) return;
    const from = this.curSelf;
    let who: GameInstance[];
    if (to == null || to === '' || to === 'all') who = this.instances.filter((i) => i.alive);
    else if (to instanceof GameInstance) who = [to];
    else if (Array.isArray(to) && to.every((t) => t instanceof GameInstance)) who = to as GameInstance[];
    else who = this.all(this.namesOf(to as Names));
    for (const i of who) this.runType(i, 'message', name, from);
  }
  // ---------- 👆 TOUCHES ON A NODE: pressed, held, let go, double-tapped, dragged, flicked, cancelled ----------
  // Every finger is its own (several at once: two pieces dragged together). A finger is on the top node under it
  // that listens for touches on itself; it is that node's until it lifts (its drag captured: it goes on following
  // the finger wherever it goes). Moved further than the touch settings' tolerance, a hold becomes a drag. The app
  // losing focus, or a pinch starting, CANCELS it ("When a touch on this is cancelled"; no let-go, no drag end).
  /** Every finger (or the mouse) on the game now, by touch id. */
  private fingers = new Map<number, Finger>();
  /** (touch events waiting for the next frame, and those of this frame) */
  private touchIn: TouchQ[] = [];
  private touchNow: TouchQ[] = [];
  private lastTapAt: { inst: GameInstance | null; t: number; sx: number; sy: number } | null = null;
  /** ✋ What a drag is doing now: where its finger is (room px, as the camera moves and zooms too), how far it moved since the last frame, where it began. In a node's drag events: that node's finger. */
  readonly drag = { x: 0, y: 0, dx: 0, dy: 0, startX: 0, startY: 0, active: false, fingers: 0 };
  /** ✌️ Two fingers now: how far apart against when they began (1: the same), how far they've turned (degrees), and their middle's move. */
  readonly twoFingers = { active: false, scale: 1, angle: 0, dx: 0, dy: 0 };
  private static TOUCH_SELF = ['pressSelf', 'holdSelf', 'releaseSelf', 'doubleTapSelf', 'dragStart', 'dragging', 'dragEnd', 'flickSelf', 'touchCancel'];
  /** 👆 The game's touch settings: how far a finger may move and still be a hold or a tap (screen px), and whether a touch on a node is its alone (not the screen's too). */
  private get touchSet() { const t = this.project.settings.touch ?? {}; return { tolerance: Math.max(2, t.tolerance ?? 10), consume: t.consume !== false, doubleGap: Math.max(0.15, t.doubleGap ?? 0.35) }; }
  /**
   * The top node under a point that listens for touches on itself (no other finger's): a node in the room by where the
   * point is in the room (x, y), a 📌 screen-pinned one by where it is on the screen (hx, hy) -- so it's found wherever
   * the camera is and however it zooms.
   */
  private touchTarget(x: number, y: number, hx = x, hy = y): GameInstance | null {
    const taken = new Set([...this.fingers.values()].map((f) => f.inst));
    for (let k = this.instances.length - 1; k >= 0; k--) {
      const i = this.instances[k];
      if (!i.alive || !i.visible || taken.has(i)) continue;
      const evs = this.events.get(i.obj.id);
      if (!evs?.some((e) => Game.TOUCH_SELF.includes(e.def.type))) continue;
      if (this.onScreen(i) ? this.masks.inside(i, hx, hy) : this.masks.inside(i, x, y)) return i;
    }
    return null;
  }
  private fingerDown(id: number, x: number, y: number, sx: number, sy: number) {
    // (📌 where it is on the screen's own frame, for nodes pinned to the screen)
    const q = this.toGame(sx, sy), hx = q.sx, hy = q.sy;
    const inst = this.touchTarget(x, y, hx, hy);
    this.fingers.set(id, { id, inst, x0: x, y0: y, x, y, cx: sx, cy: sy, cx0: sx, cy0: sy, t0: this.time, moved: false, dragging: false, fired: new Set(), trail: [{ sx, sy, t: performance.now() }], lx: x, ly: y, hx, hy, hx0: hx, hy0: hy, hlx: hx, hly: hy });
    if (inst) {
      this.touchIn.push({ inst, type: 'pressSelf' });
      // (its touch captured: the finger stays this node's wherever it goes)
      try { this.canvas.setPointerCapture(id); } catch { /* fine */ }
    }
    return inst;
  }
  private fingerMove(id: number, sx: number, sy: number) {
    const f = this.fingers.get(id);
    if (!f) return;
    f.cx = sx; f.cy = sy;
    const q = this.toGame(sx, sy); f.x = q.x; f.y = q.y; f.hx = q.sx; f.hy = q.sy;
    f.trail.push({ sx, sy, t: performance.now() }); if (f.trail.length > 8) f.trail.shift();
    if (!f.moved && Math.hypot(sx - f.cx0, sy - f.cy0) > this.touchSet.tolerance) {
      f.moved = true;
      if (f.inst) { f.dragging = true; this.touchIn.push({ inst: f.inst, type: 'dragStart', finger: f }); }
    }
  }
  private fingerUp(id: number) {
    const f = this.fingers.get(id);
    if (!f) return;
    this.fingers.delete(id);
    const now = performance.now();
    // (its finger with it: in a "When this is let go" event game.drag says where it was let go, and where it went down)
    if (f.inst) this.touchIn.push({ inst: f.inst, type: 'releaseSelf', finger: f });
    if (f.dragging) {
      this.touchIn.push({ inst: f.inst, type: 'dragEnd', finger: f });
      // (a fast drag let go: a flick, its way)
      const a = f.trail.find((q) => now - q.t < 120) ?? f.trail[0], dt = Math.max(1, now - a.t) / 1000;
      const vx = (f.cx - a.sx) / dt, vy = (f.cy - a.sy) / dt;
      if (Math.hypot(vx, vy) > 700) this.touchIn.push({ inst: f.inst, type: 'flickSelf', param: Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 'right' : 'left') : (vy > 0 ? 'down' : 'up') });
    }
    // (a quick tap twice on the same place: a double tap)
    if (!f.moved && this.time - f.t0 < 0.35) {
      const l = this.lastTapAt, ts = this.touchSet;
      if (l && now - l.t < ts.doubleGap * 1000 && Math.hypot(l.sx - f.cx, l.sy - f.cy) < 30) {
        if (!(f.inst && ts.consume)) this.touchIn.push({ inst: null, type: 'doubleTapScreen' });
        if (f.inst && l.inst === f.inst) this.touchIn.push({ inst: f.inst, type: 'doubleTapSelf' });
        this.lastTapAt = null;
      } else this.lastTapAt = { inst: f.inst, t: now, sx: f.cx, sy: f.cy };
    }
  }
  /** ✖ Every touch cancelled (the app lost focus, a pinch began): a node's "touch cancelled", no let-go, no drag end. */
  private fingersCancel(keep?: number) {
    for (const f of [...this.fingers.values()]) {
      if (f.id === keep) continue;
      if (f.inst) this.touchIn.push({ inst: f.inst, type: 'touchCancel', finger: f });
      this.fingers.delete(f.id);
    }
  }
  /** ✋ game.drag set from one finger (moved: how far since the last frame it was asked). */
  private dragOf(f: Finger, moved: boolean, active = moved) {
    // (📌 a node pinned to the screen is dragged on the screen's own frame: its x, y are there, whatever the camera does)
    if (f.inst && this.onScreen(f.inst)) Object.assign(this.drag, { x: f.hx, y: f.hy, startX: f.hx0, startY: f.hy0, active: active && f.dragging, dx: moved ? f.hmx ?? 0 : 0, dy: moved ? f.hmy ?? 0 : 0 });
    else Object.assign(this.drag, { x: f.x, y: f.y, startX: f.x0, startY: f.y0, active: active && f.dragging, dx: moved ? f.mx ?? 0 : 0, dy: moved ? f.my ?? 0 : 0 });
  }
  /** (a touch event of this frame for this copy (null: the screen's), its param matching) */
  private touched(inst: GameInstance | null, type: string, param?: string) {
    return this.touchNow.some((q) => q.type === type && (inst === null || q.inst === inst) && (!param || param === 'any' || !q.param || q.param === param));
  }
  /** (a mouse is over the game: it counts as a finger for "comes onto / goes off it") */
  private pointerHover = false;
  /** (the game's first frame has run its "When the game starts") */
  private gameStarted = false;
  /** (who the code running now is about: GameMaker's functions act on it) */
  curSelf: GameInstance | null = null;
  curOther: GameInstance | null = null;

  private update() {
    // ⌨️ asking the player: the game waits for the answer
    if (this.asking) { this.tapped = null; return; }
    // 🔲 dragged pieces, picks and drops; cells tapped
    this.stepGrids();
    const taps = this.cellTaps;
    this.cellTaps = [];
    for (const t of taps) if (t.board.alive) { this.cell = { col: t.col, row: t.row, state: t.board.grid!.stateAt(t.col, t.row) }; this.ringOn(t.board, 'cellTapped', null); }
    // 🏁 Ended (won or lost): its end screen waits for a button -- tapped, or Enter / Space for its first. A tap anywhere
    // else does nothing: it restarted, and in a game of taps the win screen was gone before it was seen (found
    // playtesting)
    if (this.overText !== null) {
      const tap = this.tapped;
      const key = this.pressedIn.has('Enter') || this.pressedIn.has(' ');
      this.tapped = null;
      this.pressedIn.clear();
      // (not in its first half second: a tap meant for the game doesn't press a button)
      if ((tap || key) && (!this.ended || performance.now() - this.ended.at > 450)) {
        const b = tap && tap.sx !== undefined && tap.sy !== undefined ? this.endButtons.find((e) => tap.sx! >= e.x && tap.sx! <= e.x + e.w && tap.sy! >= e.y && tap.sy! <= e.y + e.h) : undefined;
        if (b) this.endAct(b.act);
        else if (key) this.endAct(this.endActs()[0].act);
      }
      return;
    }
    // 💬 A story playing: it takes the taps, and (paused) the game waits for it.
    if (this.story && !this.going) {
      const tap = this.tapped;
      if (this.story.pause) this.tapped = null;
      if (this.stepStory(tap)) return;
    }
    // 🚪 Going to another room: out to black, the switch (and what it changes: a character's belly...) behind it, in.
    if (this.going) {
      const g = this.going;
      g.t += this.realDt;
      // (slide, zoom and crossfade: no "out" half -- the old room's picture is taken and held while the new one settles)
      const outFor = this.snapKind(g.tr.kind) ? 0 : g.tr.seconds;
      if (g.phase === 'out' && g.t < 0) { /* (a win message shown first) */ }
      else if (g.phase === 'out' && g.t >= outFor) {
        if (this.snapKind(g.tr.kind)) this.takeSnap();
        // 🚪 the room ending: its copies' "When the room ends" first
        if (this.listensFor('roomEnd')) for (const i of this.instances) if (i.alive) this.runType(i, 'roomEnd');
        this.saveGame(); this.placeRoom(g.to); this.saveGame(); g.phase = 'hold'; g.t = 0;
      }
      else if (g.phase === 'hold' && g.load) {
        // ⏳ behind the loading screen: until its least time has passed and the room's models are ready (or its most)
        const L = g.load, m = this.modelsProgress();
        L.clock += this.realDt;
        const target = Math.min(m.total ? m.done / m.total : 1, L.cfg.minSeconds > 0 ? Math.min(1, g.t / L.cfg.minSeconds) : 1);
        L.shown += (target - L.shown) * Math.min(1, this.realDt * 8);
        const ready = !L.cfg.waitForModels || m.done >= m.total;
        if ((g.t >= L.cfg.minSeconds && ready) || g.t >= L.cfg.maxSeconds) { L.shown = 1; g.phase = 'in'; g.t = 0; }
      }
      else if (g.phase === 'hold' && g.t >= g.tr.hold) { g.phase = 'in'; g.t = 0; }
      else if (g.phase === 'in' && g.t >= g.tr.seconds) { this.going = null; this.snap = null; }
      if (this.going && this.going.phase !== 'in' && this.going.t >= 0) { this.tapped = null; return; }
    }

    this.time += this.dt;
    this.stepTimers();
    this.stepShell();
    // 🏆 a new best (kept on the device at most once a second, and as the game stops)
    if (this.project.settings.bestScore && Math.floor(this.score) > this.best) this.best = Math.floor(this.score);
    if (this.best > this.bestKept && Math.floor(this.time) !== Math.floor(this.time - this.dt)) this.keepBest();
    this.particles.step(this.dt);
    if (this.dayNight.enabled) {
      this.dayNight.weatherKind = String(this.vars.weatherKind || 'clear');
      this.dayNight.step(this.dt);
      this.dayNightPut();
    }
    if (this.weatherFx.on) this.weatherFx.step(this.dt, this.viewW, this.viewH);
    this.readKeys();
    this.readInputs();
    // (👆 this frame's look round: what was dragged since the last one)
    this.dragNow = this.inputOk() ? this.dragAcc : { x: 0, y: 0 };
    this.dragAcc = { x: 0, y: 0 };
    this.inputSlots = this.control.slice();
    const tap = this.tapped;
    this.tapped = null;
    const swiped = this.swiped;
    this.swiped = null;

    // Copy the list: things spawned this frame start running next frame.
    const list = this.instances.slice();
    // 👆 this frame's touches on nodes (and the drag's move since the last frame)
    this.touchNow = this.touchIn; this.touchIn = [];
    // (a finger held still while the camera moves or zooms is on another place of the room now)
    for (const f of this.fingers.values()) {
      const q = this.toGame(f.cx, f.cy); f.x = q.x; f.y = q.y; f.hx = q.sx; f.hy = q.sy;
      // (✋ how far it moved this frame, worked out once: every "While this is dragged" event of the frame sees it;
      // a drag's first frame counts from where the finger went down, as before -- 📌 on the screen's frame too)
      if (f.dragging) { f.mx = f.x - f.lx; f.my = f.y - f.ly; f.lx = f.x; f.ly = f.y; f.hmx = f.hx - f.hlx; f.hmy = f.hy - f.hly; f.hlx = f.hx; f.hly = f.hy; } else { f.mx = 0; f.my = 0; f.hmx = 0; f.hmy = 0; }
    }
    this.drag.fingers = this.fingers.size;
    // ✌️ two fingers: how far their middle moved since the last frame
    const twoMoved = { dx: this.twoFingers.dx, dy: this.twoFingers.dy }; this.twoFingers.dx = 0; this.twoFingers.dy = 0;

    for (const inst of list) { inst.beginFrame(); if (inst.obj.vars?.some((v) => v.formula?.always)) applyAlways(inst, inst.obj, this); }
    // 🌅 the start of every frame: before anything moves or anything else runs
    if (this.listensFor('stepBegin')) for (const inst of list) if (inst.alive) this.runType(inst, 'stepBegin');
    // 🎬 the game's first frame
    if (!this.gameStarted) { this.gameStarted = true; if (this.listensFor('gameStart')) for (const inst of list) this.runType(inst, 'gameStart'); }
    // ❤️ ran out last frame: rung this frame
    this.outNow = this.outNext;
    this.outNext = { health: false, lives: false };

    for (const inst of list) {
      if (!inst.alive) continue;
      // ⏰ its alarms run down; one reaching 0 rings this frame
      const was = inst.age;
      inst.age += this.dt;
      inst.stateTime += this.dt;
      inst.stepGlides(this.dt);
      let rang = 0;
      for (let a = 0; a < 10; a++) if (inst.alarms[a] >= 0) { inst.alarms[a] -= this.dt; if (inst.alarms[a] <= 0) { inst.alarms[a] = -1; rang |= 1 << a; } }
      // 🎮 a playable copy not controlled: no player input; "Stands idle" also skips its every-frame and timed events
      const hears = this.takesInput(inst);
      const idle = !hears && inst.obj.uncontrolled === 'idle';
      for (const ev of this.events.get(inst.obj.id) ?? []) {
        if (!hears && IDLE_SKIPS.has(ev.def.type) && (idle || INPUT_EVENTS.has(ev.def.type))) continue;
        switch (ev.def.type) {
          case 'alarm':
            if (rang & (1 << (Number(ev.def.param) || 0))) this.run(ev, inst, null);
            break;
          case 'atTime': {
            // (a range: a random moment between the two, picked once for this copy)
            const [lo, hi] = secondsRange(ev.def.param, 2);
            let at = inst.timerWaits.get(ev);
            if (at === undefined) { at = Math.max(0, lo + Math.random() * (hi - lo)); inst.timerWaits.set(ev, at); }
            if (was < at && inst.age >= at) this.run(ev, inst, null);
            break;
          }
          case 'step':
            this.run(ev, inst, null);
            break;
          case 'stateStep':
            if (inst.state === (ev.def.param ?? '')) this.run(ev, inst, null);
            break;
          case 'tileEnter': {
            // 🧱 stepped onto another cell: rings when it's that tile (or, none named, any tile)
            const s = this.rooms[this.roomIndex]?.tiles?.size || TILE_SIZE;
            const cell = `${Math.floor(inst.cx / s)},${Math.floor(inst.cy / s)}`;
            if (inst.tileWasBy.get(ev) !== cell) {
              const first = !inst.tileWasBy.has(ev);
              inst.tileWasBy.set(ev, cell);
              const name = this.tileAt(inst.cx, inst.cy), want = (ev.def.param ?? '').trim();
              if (!first && name && (!want || want === name)) this.run(ev, inst, null);
            }
            break;
          }
          case 'fpsBelow':
            if (this.frames.droppedBelow(Number(ev.def.param) || 30)) this.run(ev, inst, null);
            break;
          case 'fpsAbove':
            if (this.frames.cameBack(Number(ev.def.param) || 30)) this.run(ev, inst, null);
            break;
          case 'noHealth':
            if (this.outNow.health) this.run(ev, inst, null);
            break;
          case 'babyKick':
            // 🫀 a kick began on her belly (her live body's) since the last frame
            if (inst.kicked > 0) this.run(ev, inst, null);
            break;
          case 'noLives':
            if (this.outNow.lives) this.run(ev, inst, null);
            break;
          case 'timer': {
            // ⏱ "2" every 2 s; "1-6" a new random wait between 1 and 6 s each time it rings
            const [lo, hi] = secondsRange(ev.def.param, 1);
            let every = inst.timerWaits.get(ev);
            if (every === undefined) { every = lo + Math.random() * (hi - lo); inst.timerWaits.set(ev, every); }
            every = Math.max(0.05, every);
            const t = (inst.timers.get(ev) ?? 0) + this.dt;
            if (t >= every) {
              inst.timers.set(ev, lo === hi ? t - every : 0);
              inst.timerWaits.set(ev, lo + Math.random() * (hi - lo));
              this.run(ev, inst, null);
            } else inst.timers.set(ev, t);
            break;
          }
          case 'tapScreen':
            if (tap && !tap.consumed) this.run(ev, inst, null);
            break;
          case 'keyPress': if (ev.def.param && this.keyPressed(ev.def.param)) this.run(ev, inst, null); break;
          case 'keyHold': if (ev.def.param && this.keyHeld(ev.def.param)) this.run(ev, inst, null); break;
          case 'keyRelease': if (ev.def.param && this.keyReleased(ev.def.param)) this.run(ev, inst, null); break;
          case 'actionPress': if (ev.def.param && this.actionPressed(ev.def.param)) this.run(ev, inst, null); break;
          case 'actionHold': if (ev.def.param && this.action(ev.def.param)) this.run(ev, inst, null); break;
          case 'actionRelease': if (ev.def.param && this.actionReleased(ev.def.param)) this.run(ev, inst, null); break;
          case 'swipe':
            if (swiped && (!ev.def.param || ev.def.param === 'any' || ev.def.param === swiped)) this.run(ev, inst, null);
            break;
          case 'tapSelf': {
            // ✊ a node that can also be HELD: its tap is a press let go before the shortest hold, unmoved -- rung on
            // the finger going down, a hold was a tap too (a tower held to sell it was upgraded: found playtesting)
            const holds = (this.events.get(inst.obj.id) ?? []).filter((e) => e.def.type === 'holdSelf');
            if (holds.length) {
              const shortest = Math.min(...holds.map((e) => Math.max(0.05, Number(e.def.param) || 0.5)));
              for (const q of this.touchNow) {
                const f = q.finger;
                if (q.inst === inst && q.type === 'releaseSelf' && f && !f.moved && this.time - f.t0 < shortest && !holds.some((e) => f.fired.has(e))) this.run(ev, inst, null);
              }
              break;
            }
            // (📌 one on the screen: tapped where it is on the screen)
            if (tap && (this.onScreen(inst) ? tap.sx !== undefined && tap.sx >= inst.x && tap.sx <= inst.x + inst.w && tap.sy! >= inst.y && tap.sy! <= inst.y + inst.h : this.masks.inside(inst, tap.x, tap.y))) this.run(ev, inst, null);
            break;
          }
          case 'collision':
            if (ev.def.param) {
              for (const o of list) if (o !== inst && o.alive && this.isA(o, ev.def.param) && inst.touches(o)) this.run(ev, inst, o);
            }
            break;
          case 'touchStart': case 'touchEnd': {
            // 🤝 coming onto one / 👋 one coming off it: what it touches now, against what it touched last frame
            if (!ev.def.param) break;
            const was = inst.touchingBy.get(ev) ?? new Map<number, GameInstance>();
            const now = new Map<number, GameInstance>();
            for (const o of list) if (o !== inst && o.alive && this.isA(o, ev.def.param) && inst.touches(o)) now.set(o.id, o);
            inst.touchingBy.set(ev, now);
            if (ev.def.type === 'touchStart') { for (const [id, o] of now) if (!was.has(id) && o.alive && inst.alive) this.run(ev, inst, o); }
            else for (const [id, o] of was) if (!now.has(id) && inst.alive) this.run(ev, inst, o);
            break;
          }
          case 'pressSelf': case 'releaseSelf': case 'doubleTapSelf': case 'dragStart': case 'dragEnd': case 'touchCancel':
            for (const q of this.touchNow) if (q.inst === inst && q.type === ev.def.type) { if (q.finger) this.dragOf(q.finger, false, q.type === 'dragStart'); this.run(ev, inst, null); }
            break;
          case 'flickSelf':
            if (this.touched(inst, 'flickSelf', ev.def.param || 'any')) this.run(ev, inst, null);
            break;
          case 'dragging':
            for (const f of this.fingers.values()) if (f.dragging && f.inst === inst) { this.dragOf(f, true); this.run(ev, inst, null); }
            break;
          case 'holdSelf': case 'holdScreen': {
            // ✊ held this long without moving further than the tolerance (once a touch)
            const sec = Math.max(0.05, Number(ev.def.param) || 0.5), screen = ev.def.type === 'holdScreen';
            for (const f of this.fingers.values()) {
              if (f.moved || this.time - f.t0 < sec || f.fired.has(ev)) continue;
              if (screen ? (f.inst && this.touchSet.consume) : f.inst !== inst) continue;
              f.fired.add(ev); this.dragOf(f, false, false); this.run(ev, inst, null);
              if (screen) break;
            }
            break;
          }
          case 'doubleTapScreen': case 'twoFingersEnd':
            if (this.touched(null, ev.def.type)) this.run(ev, inst, null);
            break;
          case 'twoFingers':
            if (this.twoFingers.active) { const was = { dx: this.twoFingers.dx, dy: this.twoFingers.dy }; Object.assign(this.twoFingers, twoMoved); this.run(ev, inst, null); Object.assign(this.twoFingers, was); }
            break;
          case 'fingerOn': case 'fingerOff': {
            // (the finger -- or a mouse -- comes onto it / goes off it)
            // (📌 one pinned to the screen: by where the finger is on the screen, wherever the camera is)
            const on = this.onScreen(inst) ? this.pointerScreen : this.pointer;
            const over = (this.pointer.down || this.pointerHover) && this.masks.inside(inst, on.x, on.y);
            const was = inst.overBy.get(ev) ?? false;
            inst.overBy.set(ev, over);
            if (over !== was && over === (ev.def.type === 'fingerOn')) this.run(ev, inst, null);
            break;
          }
          case 'leaveView': {
            // 🎥 left the camera's view (the room may go on past it)
            const vx = this.cam.x, vy = this.cam.y, vw = this.viewW / this.cam.zoom, vh = this.viewH / this.cam.zoom;
            const on = inst.x + inst.w > vx && inst.x < vx + vw && inst.y + inst.h > vy && inst.y < vy + vh;
            const was = inst.viewWasBy.get(ev);
            inst.viewWasBy.set(ev, on);
            if (!on && was) this.run(ev, inst, null);
            break;
          }
          case 'hitEdge': {
            // 🧱 touches the room's edge (partly out of it), once each time
            const out = inst.x < 0 || inst.y < 0 || inst.x + inst.w > this.width || inst.y + inst.h > this.height;
            const was = inst.edgeWasBy.get(ev) ?? false;
            inst.edgeWasBy.set(ev, out);
            if (out && !was) this.run(ev, inst, null);
            break;
          }
          case 'offscreen': {
            const on = inst.x + inst.w > 0 && inst.x < this.width && inst.y + inst.h > 0 && inst.y < this.height;
            if (!on && inst.wasOnScreen) this.run(ev, inst, null);
            inst.wasOnScreen = on;
            break;
          }
        }
      }

      // 🛤 along its path (instead of its speeds)
      if (inst.path) {
        const p = inst.path, f = this.dt * 60;
        p.d += p.speed * f * p.dir;
        let ended = false;
        if (p.d >= p.total || p.d <= 0) {
          ended = true;
          if (p.mode === 'loop') p.d = ((p.d % p.total) + p.total) % p.total;
          else if (p.mode === 'back') { p.d = Math.max(0, Math.min(p.total, p.d)); p.dir = p.dir === 1 ? -1 : 1; }
          else p.d = Math.max(0, Math.min(p.total, p.d));
        }
        inst.pathPlace();
        if (ended) {
          const name = p.name;
          if (p.mode === 'once') inst.path = null;
          for (const ev of this.events.get(inst.obj.id) ?? []) if (ev.def.type === 'pathEnd' && (!ev.def.param || ev.def.param === name)) this.run(ev, inst, null);
        }
      } else if (inst.phys?.kind === 'falls') {
        // (🎱 a falling body: the physics world moves it, after every copy's events)
      } else {
      // Physics: gravity changes vertical speed; speed moves the instance.
      // Speeds are "pixels per frame at 60fps", like GameMaker.
      const f = this.dt * 60;
      inst.vspeed += inst.gravity * f;
      const tl = this.rooms[this.roomIndex]?.tiles;
      if (this.is3d && inst.obj.solidTiles) {
        // 🧊 a 3D room: tiles over its feet by more than a step stop it; it walks up steps and ramps, falls off edges
        const s = tl?.size || TILE_SIZE, wall = this.wall3d, step = s * 0.35;
        const blocks = (t: TileDef) => !t.ramp && tileHeight(t, wall) * s > inst.z + step;
        const m = tl ? moveAgainstTiles(tl, this.tiles, inst.x, inst.y, inst.w, inst.h, inst.hspeed * f, inst.vspeed * f, blocks) : { x: inst.x + inst.hspeed * f, y: inst.y + inst.vspeed * f, hitX: false, hitY: false };
        inst.onWall = m.hitX || m.hitY;
        inst.x = m.x; inst.y = m.y;
        // (the highest ground under its footprint: it stands on an edge, and is at a ramp's top as it reaches the platform)
        const gx = [inst.x + 2, inst.cx, inst.x + inst.w - 2], gy = [inst.y + 2, inst.cy, inst.y + inst.h - 2];
        let ground = 0;
        const tr = this.rooms[this.roomIndex]?.terrain;
        for (const px of gx) for (const py of gy) ground = Math.max(ground, groundAt(tl, this.tiles, px, py, wall), terrainHeight(tr, px, py));
        const zg = inst.zgravity ?? 0.6;
        if (inst.zspeed <= 0 && inst.z <= ground + step) { inst.z = ground; inst.zspeed = 0; inst.onGround = true; }
        else { inst.zspeed -= zg * f; inst.z += inst.zspeed * f; inst.onGround = false; if (inst.z <= ground) { inst.z = ground; inst.zspeed = 0; inst.onGround = true; } }
        inst.onCeiling = false;
      } else if (inst.obj.solidTiles && tl) {
        // 🧱 against solid tiles: slides along walls, lands on floors
        const m = moveAgainstTiles(tl, this.tiles, inst.x, inst.y, inst.w, inst.h, inst.hspeed * f, inst.vspeed * f);
        inst.onGround = m.hitY && inst.vspeed > 0;
        inst.onCeiling = m.hitY && inst.vspeed < 0;
        inst.onWall = m.hitX;
        if (m.hitX) inst.hspeed = 0;
        if (m.hitY) inst.vspeed = 0;
        inst.x = m.x; inst.y = m.y;
      } else {
        // (in a 3D room, something that floats: its own height, moved by zspeed)
        if (this.is3d && (inst.zspeed || inst.zgravity)) { inst.zspeed -= (inst.zgravity ?? 0) * f; inst.z = Math.max(0, inst.z + inst.zspeed * f); if (inst.z === 0 && inst.zspeed < 0) inst.zspeed = 0; }
        inst.x += inst.hspeed * f;
        inst.y += inst.vspeed * f;
      }
      }

      // Sheet animation: move to the next frame(s), looping around.
      const anim = inst.currentAnim;
      if (anim && anim.frames > 0) {
        const before = inst.imageIndex;
        inst.imageIndex += inst.imageSpeed * this.dt * 60;
        // 🎞 past its last frame (or, backwards, its first): "When its animation ends"
        const looped = inst.imageIndex >= anim.frames || inst.imageIndex < 0;
        inst.imageIndex = ((inst.imageIndex % anim.frames) + anim.frames) % anim.frames;
        if (looped && before !== inst.imageIndex) for (const ev of this.events.get(inst.obj.id) ?? []) if (ev.def.type === 'animEnd' && (!ev.def.param || ev.def.param === inst.anim)) this.run(ev, inst, null);
      }
    }

    // 🎱 the physics world steps (bodies' copies put where they are; bumps rung)
    this.stepPhysics();
    // ⚔️ the turn battle: over yet, the next turn
    this.stepBattle();
    // 🔗 what rides on something: placed on it (riders on riders after what they ride); its carrier gone: destroyed
    // with it, or let go
    for (let pass = 0; pass < 3; pass++) for (const i of this.instances) {
      const to = i.attachedTo;
      // (📍 riders on a point are placed just below: once, after what they ride on)
      if (!to || i.attachAt) continue;
      if (!to.alive) { i.attachedTo = null; if (i.attachDies) i.destroy(); continue; }
      this.placeAttached(i);
    }
    // 📍 riders on a point and 🪢 joints (points.ts): placed once a frame, what they're on first (any depth); what they
    // were on gone: destroyed with it or let go
    updateAttachments(this.instances, this.time, this.dt);
    // 🤲 what's carried rides in front of its carrier (a carrier gone: it's put down)
    for (const i of this.instances) {
      const c = i.carrying;
      if (!c) continue;
      if (!c.alive || !i.alive) { i.carrying = null; c.carriedBy = null; continue; }
      const a = (i.angleUsed ? i.angle : i.direction) * Math.PI / 180;
      c.x = i.cx + Math.cos(a) * i.carryAhead - c.w / 2; c.y = i.cy - Math.sin(a) * i.carryAhead - c.h / 2; c.hspeed = c.vspeed = 0;
    }
    // 🌇 the end of every frame: after everything moved and touched
    if (this.listensFor('stepEnd')) for (const inst of this.instances) if (inst.alive) this.runType(inst, 'stepEnd');
    // 🧭 a node that faces where it goes: from how it really moved this frame
    for (const inst of this.instances) if (inst.alive && inst.obj.faceMove) inst.faceWhereMoving(inst.obj.faceMove);
    // 💀 destroyed this frame: its "When destroyed" (once, as it goes)
    if (this.listensFor('destroyed')) for (const i of this.instances) if (!i.alive && !i.goneRung) { i.goneRung = true; this.runType(i, 'destroyed', undefined, null, true); }
    for (const i of this.instances) if (!i.alive) { this.masks.forget(i.id); if (i.tag && this.tags.get(i.tag) === i && !this.placedIds.has(i.tag)) { this.tags.delete(i.tag); this.nameSet.delete(i.tag); } }
    for (const i of this.instances) if (!i.alive && i.onGrid) this.takeOffGrid(i);
    // ✨ destroyed, its picture fades out as it goes (self.fadeOut): drawn only -- the copy is gone from the game now
    if (this.fading.length) this.fading = this.fading.filter((f) => this.time - f.at < f.inst.fadeOut);
    if (!this.is3d) for (const i of this.instances) if (!i.alive && i.fadeOut > 0 && i.visible && !this.onScreen(i)) this.fading.push({ inst: i, at: this.time, alpha: i.look.alpha });
    this.instances = this.instances.filter((i) => i.alive);
    this.messages = this.messages.filter((m) => m.until > this.time);
    // 🏁 won or lost?
    this.checkRules();
  }

  /** 🎥 The camera after what it follows (smoothly), kept in the room, and its shake. */
  stepCamera(dt: number, snap = false) {
    const c = this.cam;
    // (what it followed is gone, or a new copy of it came: the first copy of that object)
    if (c.followName === '@player') c.follow = this.controlled;
    else if (c.followName && (!c.follow || !c.follow.alive)) c.follow = this.instances.find((i) => i.alive && i.name === c.followName) ?? null;
    // 👀 look-ahead: led toward where it's going (its move this frame, so many frames on), eased
    const f = c.follow;
    const lead = (v: number) => Math.max(-this.viewW / c.zoom / 3, Math.min(this.viewW / c.zoom / 3, v * c.ahead));
    const ease = snap ? 1 : 1 - Math.pow(0.92, dt * 60);
    if (f && c.ahead > 0) { c.ax += (lead(f.x - f.xprevious) - c.ax) * ease; c.ay += (lead(f.y - f.yprevious) - c.ay) * ease; }
    else { c.ax = 0; c.ay = 0; }
    // ✌️ a two-finger look let go of: eases back to what it follows
    if (f && !this.gesture) { const back = snap ? 1 : 1 - Math.pow(0.9, dt * 60); c.lx -= c.lx * back; c.ly -= c.ly * back; }
    if (c.follow) {
      const tx = c.follow.cx + c.ax + c.lx - this.viewW / c.zoom / 2, ty = c.follow.cy + c.ay + c.ly - this.viewH / c.zoom / 2;
      const k = snap ? 1 : 1 - Math.pow(c.smooth, dt * 60);
      c.x += (tx - c.x) * k;
      c.y += (ty - c.y) * k;
    }
    // 🧭 Node up: turned (smoothly) so what it follows points up; north up: back to none
    const want = c.turn === 'node' && c.follow ? c.follow.heading - 90 : 0;
    const d = ((((want - c.rot) % 360) + 540) % 360) - 180;
    c.rot = snap ? want : (((c.rot + d * (1 - Math.pow(0.82, dt * 60))) % 360) + 360) % 360;
    if (Math.abs(d) < 0.01 && want === 0) c.rot = 0;
    this.clampCam();
    if (c.shakeT > 0) {
      c.shakeT = Math.max(0, c.shakeT - dt);
      const s = c.shakeS * (c.shakeT / Math.max(0.001, c.shakeAll));
      c.sx = (Math.random() * 2 - 1) * s; c.sy = (Math.random() * 2 - 1) * s;
    } else { c.sx = 0; c.sy = 0; }
  }
  /** The camera kept inside the room (a room smaller than its view: in its middle). */
  clampCam() {
    const c = this.cam, vw = this.viewW / c.zoom, vh = this.viewH / c.zoom;
    if (!c.edges) return;
    c.x = this.width <= vw ? (this.width - vw) / 2 : Math.max(0, Math.min(this.width - vw, c.x));
    c.y = this.height <= vh ? (this.height - vh) / 2 : Math.max(0, Math.min(this.height - vh, c.y));
  }

  private render() {
    const { ctx, canvas } = this;
    this.flingUi();
    this.uiHits = [];
    this.stepCamera(this.realDt);
    // Fit the game into the canvas, keeping its shape (letterbox).
    const dpr = window.devicePixelRatio || 1;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    // 📐 another shape of screen: show more of the room (the view takes the screen's shape), or fill and crop
    const fit = this.project.settings.fit;
    if ((fit === 'more' || this.project.settings.hold === 'either') && cw > 0 && ch > 0) this.fitView(cw / ch);
    this.scale = fit === 'crop' ? Math.max(cw / this.viewW, ch / this.viewH) : Math.min(cw / this.viewW, ch / this.viewH);
    this.offX = (cw - this.viewW * this.scale) / 2;
    this.offY = (ch - this.viewH * this.scale) / 2;
    // 📌 the screen UI's own frame: the game's view, or (fit 'ui') the whole screen, bars and all
    this.uiWhole = fit === 'ui';
    this.hudOX = this.uiWhole ? 0 : this.offX;
    this.hudOY = this.uiWhole ? 0 : this.offY;
    this.hudW = this.uiWhole ? cw / this.scale : this.viewW;
    this.hudH = this.uiWhole ? ch / this.scale : this.viewH;

    // 📐 a new shape of screen: noted here, for the 2D and the 3D drawing alike (the live models rest a moment after it)
    const sizeKey = `${cw}x${ch}@${dpr}`;
    this.resizedNow = sizeKey !== this.sizeSeen;
    if (this.resizedNow) { if (this.sizeSeen) this.settleUntil = performance.now() + SETTLE_MS; this.sizeSeen = sizeKey; }

    // 🎬 a room played in 3D: drawn by its 3D scene under this canvas, which keeps the HUD
    if (this.is3d) { this.draw3d(dpr, cw, ch); return; }
    if (this.s3d) { this.s3d.canvas.hidden = true; canvas.classList.remove('over3d'); }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, cw, ch);
    ctx.translate(this.offX, this.offY);
    ctx.scale(this.scale, this.scale);

    // Background
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.viewW, this.viewH);
    ctx.clip();
    ctx.fillStyle = this.rooms[this.roomIndex]?.background ?? this.project.settings.background;
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    // 🎥 the room as the camera sees it (what's drawn from here to the masks is in the room; the HUD after is on the screen)
    const cam = this.cam;
    ctx.save();
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-(cam.x + cam.sx), -(cam.y + cam.sy));
    let vx = cam.x, vy = cam.y, vw = this.viewW / cam.zoom, vh = this.viewH / cam.zoom;
    // 🧭 the camera turned (Node up): the room turned about the middle of the view -- and what's drawn, the view's
    // whole turned square
    if (cam.rot) {
      const mx = cam.x + vw / 2, my = cam.y + vh / 2;
      ctx.translate(mx, my); ctx.rotate(cam.rot * Math.PI / 180); ctx.translate(-mx, -my);
      const r = Math.hypot(vw, vh) / 2;
      vx = mx - r; vy = my - r; vw = vh = r * 2;
    }
    // ⛰ its terrain's grounds, then 🧱 its tiles, under the objects
    drawTerrain2D(ctx, this.rooms[this.roomIndex]?.terrain, vx, vy, vw, vh);
    drawTiles(ctx, this.rooms[this.roomIndex]?.tiles, this.tiles, this.images, vx, vy, vw, vh, !!this.project.settings.showMasks);
    // ▦ a board's / a map's grid lines, if the room shows them while playing
    { const tl = this.rooms[this.roomIndex]?.tiles; if (tl?.showGrid) drawGridLines(ctx, tl.size || TILE_SIZE, Math.max(0, vx), Math.max(0, vy), Math.min(vw, this.width - Math.max(0, vx)), Math.min(vh, this.height - Math.max(0, vy))); }
    // 👣 trails on the ground, under everything; then 🖌 Draw (under everything) events -- a road, a board's lines
    this.drawMarks(ctx);
    this.runDraws(ctx, 'drawUnder', null);

    // ✨ the copies in the room, and those destroyed whose picture is fading out as they go (drawn only: self.fadeOut)
    const drawn = this.fading.length ? this.instances.concat(this.fadingNow()) : this.instances;
    // Live 3D models: every one on screen is drawn into the 3D canvas first, then copied in draw order below.
    let cells: Map<number, Cell> | null = null;
    if (this.live) {
      const k = this.scale * dpr * cam.zoom;
      this.liveItems.length = 0;
      for (const inst of drawn) {
        if (!inst.visible || !inst.isModel || this.onScreen(inst)) continue;
        // (in the camera's view, with room for its stride)
        const on = inst.x + inst.w + inst.h * 0.3 > vx && inst.x - inst.h * 0.3 < vx + vw && inst.y + inst.h * 1.2 > vy && inst.y < vy + vh;
        // (still remembers where it moved, so it faces that way)
        const dx = inst.x - inst.xprevious, dy = inst.y - inst.yprevious;
        if (Math.abs(dx) + Math.abs(dy) > 0.01) inst.modelDir = (Math.atan2(-dy, dx) * 180) / Math.PI;
        if (!on) continue; // (off screen: not posed, not drawn)
        const pace = this.dt > 0 ? Math.hypot(dx, dy) / this.dt / Math.max(1, inst.h) : 0;
        // 🧍 its idle motion eases in while it stands still and out as it moves; its look around turns it a little
        inst.idleW += ((pace < 0.05 ? 1 : 0) - inst.idleW) * Math.min(1, this.realDt * 3);
        const idle = idleAt(inst.obj.sprite.model!.idle, this.time + inst.id * 1.7, inst.idleW);
        const dir = (inst.angleUsed ? inst.angle : inst.flipX ? 180 : inst.modelDir) + idle.yaw;
        this.liveItems.push({ id: inst.id, look: this.seenFrom(inst), pxW: inst.w * k, pxH: inst.h * k, dir, pace, anim: inst.anim, playing: inst.imageSpeed !== 0, rate: 1, idleW: inst.idleW, time: this.time + inst.id * 1.7, padX: LIVE_PAD_X, padB: LIVE_PAD_B , bug: this.bugSignals(inst), ...(inst.gait ? { gait: inst.gait } : {}), ...(inst.alive && inst.liveBody ? { liveBody: true } : {}), ...(inst.pose ? { pose: inst.pose } : {}), ...(inst.over ? { over: inst.over } : {}) });
      }
      // 💬 a story line's live close-up: the character in the game drawn again, close (or its own copy when not here)
      const line = this.storyLine();
      const portraitOf = line?.live ? this.project.objects.find((o) => o.name === line.live && o.sprite.model) : undefined;
      if (portraitOf) {
        const inGame = this.instances.find((i) => i.alive && i.obj === portraitOf);
        const c = Math.max(0, Math.min(1, line!.closeUp ?? 1));
        const look = { ...portraitOf.sprite.model!, elevation: 0, zoom: 1 + c * 2.4, focus: 0.5 + c * 0.38 };
        const size = Math.max(64, Math.min(180, this.viewH * 0.3)) * this.scale * dpr;
        const idle = idleAt(line!.idle && Object.keys(line!.idle).length ? line!.idle : look.idle, this.time, 1);
        this.liveItems.push({ id: PORTRAIT_ID - this.project.objects.indexOf(portraitOf), ...(inGame && look.ccbs ? { of: inGame.id } : {}), look, pxW: size, pxH: size, dir: 300 + idle.yaw, pace: 0, anim: 'stand', playing: true, rate: 1 });
      }
      // (a turn of the screen just now: the models keep their last pictures for a moment -- the screen's shape comes first)
      try { cells = this.lastCells && performance.now() < this.settleUntil ? this.lastCells : this.live.frame(this.liveItems, this.dt); } catch (err) { this.log(`3D drawing failed: ${(err as Error).message}`, 'error'); this.live = null; }
    }
    this.lastCells = cells;
    this.readKicks();
    this.readClipMoments();
    this.frameNo++;
    this.livePortraits.clear();
    for (const item of this.liveItems) if (item.id <= PORTRAIT_ID) { const c = cells?.get(item.id); if (c) this.livePortraits.set(item.look.name, c); }

    // Draw by layer, lowest first (copies on the same layer in the order they were made) -- and 📍 a rider on a point
    // just above (or below) what it rides on (points.ts; with none, the very same list as before)
    const order = this.tintPasses(drawOrder(drawn));
    // ✨ each copy is drawn with its look (self.look: drawn only) laid on the room's own transform
    const roomAt = this.lookStart(ctx);
    for (const inst of order) {
      if (!inst.visible || this.onScreen(inst)) continue; // (📌 on the screen: with the HUD)
      ctx.globalAlpha = Math.max(0, Math.min(1, inst.alpha * this.lookOn(ctx, inst, roomAt)));
      // 🔲 a board and its cells; a piece as its shape's cells (the one being dragged: last, on top)
      if (inst.grid) { this.drawBoard(ctx, inst); continue; }
      if (inst.onGrid) { if (!inst.dragging) this.drawPiece(ctx, inst); continue; }
      const flashing = inst.flashUntil > this.time && Math.floor(this.time * 20) % 2 === 0;
      if (inst.isModel) {
        const cell = cells?.get(inst.id);
        if (cell && this.live) {
          // 🧍 sway and lean turn it about its feet, bob lifts it, breathe stretches it a little
          // (its parts moving on its skeleton instead: the picture stays put)
          const own = inst.obj.sprite.model!.idle;
          const m = movesParts(own) ? IDLE_NONE : idleAt(own, this.time + inst.id * 1.7, inst.idleW);
          // (its cell has room round its box: a stride, a foot toward a high camera, drawn past the box, not cut off)
          const px = LIVE_PAD_X * inst.h, pb = LIVE_PAD_B * inst.h;
          if (m.rot || m.dy || m.sy !== 1) {
            ctx.save();
            ctx.translate(inst.x + inst.w / 2, inst.y + inst.h);
            ctx.rotate((m.rot * Math.PI) / 180);
            ctx.scale(1, m.sy);
            ctx.drawImage(this.live.canvas, cell.sx, cell.sy, cell.sw, cell.sh, -inst.w / 2 - px, -inst.h + m.dy * inst.h, inst.w + 2 * px, inst.h + pb);
            if (flashing) this.flashPicture(ctx, cell, -inst.w / 2 - px, -inst.h + m.dy * inst.h, inst.w + 2 * px, inst.h + pb);
            ctx.restore();
          } else {
            ctx.drawImage(this.live.canvas, cell.sx, cell.sy, cell.sw, cell.sh, inst.x - px, inst.y, inst.w + 2 * px, inst.h + pb);
            if (flashing) this.flashPicture(ctx, cell, inst.x - px, inst.y, inst.w + 2 * px, inst.h + pb);
          }
        }
        else {
          // still loading: its picture (a Character Builder character: a soft box and how it's going — her card
          // picture has a background of its own)
          const img = this.images.get('thumb:' + inst.obj.id);
          const ccbs = inst.obj.sprite.model?.ccbs;
          if (img && img.complete && img.naturalWidth && !ccbs) ctx.drawImage(img, inst.x, inst.y, inst.w, inst.h);
          else {
            ctx.fillStyle = 'rgba(255,255,255,0.15)';
            ctx.fillRect(inst.x, inst.y, inst.w, inst.h);
            if (ccbs) {
              const st = this.live?.ccbsStatus(inst.id) ?? 'loading';
              ctx.fillStyle = st === 'loading' ? '#fff' : '#ff8080';
              ctx.font = 'bold 11px system-ui, sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(st === 'loading' ? 'loading…' : '⚠ didn’t load', inst.x + inst.w / 2, inst.y + inst.h / 2);
            }
          }
        }
        // (a hit's flash: the model's own shape lit up -- its box only while it's still a box, loading)
        if (flashing && !(cell && this.live)) {
          ctx.globalAlpha = 0.5;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(inst.x, inst.y, inst.w, inst.h);
          ctx.globalAlpha = 1;
        }
        continue;
      }
      const sheet = inst.obj.sprite.shape === 'sheet' ? inst.obj.sprite.sheet : undefined;
      if (sheet) {
        // Sheet sprites: the angle picks a DIRECTION ROW instead of rotating
        // (only 1-direction sheets rotate). image_index picks the column.
        const anim = inst.currentAnim;
        const directional = sheet.directions > 1;
        const frame = { row: (anim?.row ?? 0) + inst.dirIndex, col: Math.floor(inst.imageIndex) };
        const rot = !directional && inst.angleUsed ? inst.angle : 0;
        drawSprite(ctx, inst.obj.sprite, inst.x, inst.y, inst.w, inst.h, inst.color, '', this.images, rot, inst.flipX, directional ? false : inst.flipY, frame);
        if (flashing) {
          ctx.globalAlpha = 0.5;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(inst.x, inst.y, inst.w, inst.h);
          ctx.globalAlpha = 1;
        }
        continue;
      }
      // The art is turned by (angle - which way the art already faces), once the angle is used.
      const rot = inst.angleUsed ? inst.angle - (inst.artFacing) : 0;
      drawSprite(ctx, inst.obj.sprite, inst.x, inst.y, inst.w, inst.h, flashing ? '#ffffff' : inst.color, inst.emoji, this.images, rot, inst.flipX, inst.flipY);
    }

    this.lookOff(ctx, roomAt);
    ctx.globalAlpha = 1;
    this.drawDrag(ctx, false);
    // 🖌 Draw events (in the room), over the objects
    this.runDraws(ctx, 'draw', null);
    // 🖼 the UI tool's: the room's at their places, each object's on its copies
    this.drawWorldUi(ctx, null);
    // Game › Show collision masks: every mask, in red, over the art.
    // ✨ particles, over the objects
    this.particles.draw(ctx);
    // ⚔️ shots flying to what they strike
    for (const sh of this.shots) {
      const k = Math.min(1, sh.t / sh.dur), x = sh.x + (sh.to.cx - sh.x) * k, y = sh.y + (sh.to.cy - sh.y) * k - Math.sin(Math.PI * k) * 30;
      ctx.font = '22px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(sh.emoji, x, y);
    }
    if (this.debug) this.drawDebugBoxes(ctx);
    if (this.project.settings.showMasks) for (const inst of this.instances) if (inst.visible) this.masks.draw(ctx, inst);
    ctx.restore(); // (🎥 back to the screen: the HUD)
    // (📌 UI on the whole screen: out of the game's clip, so it reaches into the bars)
    if (this.uiWhole) { ctx.restore(); ctx.save(); }

    // 🌦 the weather's look, over the room and under the HUD
    if (this.dayNight.enabled) this.dayNight.draw(ctx, this.viewW, this.viewH);
    if (this.weatherFx.on) this.weatherFx.draw(ctx, this.viewW, this.viewH);
    this.drawHud(ctx);
    ctx.restore();
    this.drawScreen(ctx, dpr, ch);
  }

  // ---------- ✨ A COPY'S LOOK (self.look: drawn only) ----------
  /** (the copy lookOn laid last: drawn again straight after itself, it's its tint's turn -- tintPasses) */
  private looked: GameInstance | null = null;
  /** (a tint's shadow is set on the canvas: taken off before the next copy) */
  private shadowed = false;
  /** ✨ Before a list of copies is drawn: the transform they're drawn in. */
  private lookStart(ctx: CanvasRenderingContext2D): DOMMatrix {
    this.looked = null;
    return ctx.getTransform();
  }
  /**
   * ✨ A copy's look laid on the canvas before it's drawn (`at`: its list's transform): shifted, turned and stretched
   * round its 📍 pivot. Drawn a second time straight after itself (tintPasses), it's drawn all in its tint: its
   * picture far off the canvas, and its shadow -- which the transform doesn't move -- in the tint's colour right where
   * it is. How solid to draw it, as a share of its alpha.
   */
  private lookOn(ctx: CanvasRenderingContext2D, inst: GameInstance, at: DOMMatrix): number {
    const l = inst.look, tinting = this.looked === inst;
    this.looked = inst;
    ctx.setTransform(at);
    if (this.shadowed) { ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; this.shadowed = false; }
    if (l.x || l.y || l.turn || l.sx !== 1 || l.sy !== 1) {
      const pv = pivotOf(inst.obj.sprite), px = inst.x + pv.x * inst.w, py = inst.y + pv.y * inst.h;
      ctx.translate(px + l.x, py + l.y);
      if (l.turn) ctx.rotate((-l.turn * Math.PI) / 180);
      ctx.scale(l.sx, l.sy);
      ctx.translate(-px, -py);
    }
    if (!tinting) return l.alpha;
    // (further off than the canvas is wide and tall, and than the copy is big)
    const m = ctx.getTransform();
    const far = (2 * (ctx.canvas.width + ctx.canvas.height)) / Math.max(1e-6, Math.hypot(m.a, m.b)) + 4 * (inst.w + inst.h) * Math.max(1, Math.abs(l.sx), Math.abs(l.sy));
    ctx.shadowColor = l.tint;
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = m.a * far;
    ctx.shadowOffsetY = m.b * far;
    ctx.translate(-far, 0);
    this.shadowed = true;
    return l.alpha * Math.max(0, Math.min(1, l.tintK));
  }
  /** ✨ After a list of copies: the canvas as it was. */
  private lookOff(ctx: CanvasRenderingContext2D, at: DOMMatrix) {
    ctx.setTransform(at);
    if (this.shadowed) { ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; this.shadowed = false; }
    this.looked = null;
  }
  /** ✨ Copies destroyed whose picture fades out as they go (self.fadeOut): drawn only -- gone from the game. */
  private fading: { inst: GameInstance; at: number; alpha: number }[] = [];
  /** ✨ (those still fading, each as see-through as it has faded: from its last look's alpha down to nothing) */
  private fadingNow(): GameInstance[] {
    this.fading = this.fading.filter((f) => this.time - f.at < f.inst.fadeOut);
    for (const f of this.fading) f.inst.look.alpha = f.alpha * (1 - (this.time - f.at) / f.inst.fadeOut);
    return this.fading.map((f) => f.inst);
  }
  /** ✨ A copy with a tint this frame is in the list twice, one straight after the other: itself, then its tint over it. */
  private tintPasses(list: GameInstance[]): GameInstance[] {
    if (!list.some((i) => i.look.tintK > 0 && i.look.tint)) return list;
    const out: GameInstance[] = [];
    for (const i of list) { out.push(i); if (i.look.tintK > 0 && i.look.tint) out.push(i); }
    return out;
  }

  // ---------- 🎬 3D ----------
  private s3d: Scene3D | null = null;
  private s3dRoom = -1;
  /** Whether this room is played in 3D. */
  get is3d() { return !!this.rooms[this.roomIndex]?.view3d?.on; }
  /** (a 3D room's wall height: a solid tile's with none of its own, in cells) */
  get wall3d() { return view3dOf(this.rooms[this.roomIndex]).wall; }
  /** 🧊 The ground's height at a place in a 3D room (a tile's top, a ramp's slope), room pixels. */
  groundAt(x: number, y: number) { const r = this.rooms[this.roomIndex]; return Math.max(groundAt(r?.tiles, this.tiles, x, y, this.wall3d), terrainHeight(r?.terrain, x, y)); }
  /** ⛰ The ground painted at a place: 'grass', 'sand', 'water'… ('' the room's own floor). */
  groundKind(x: number, y: number) { return groundKind(this.rooms[this.roomIndex]?.terrain, x, y); }
  /** 🎬 The 3D camera's turn, tilt and distance as the game has changed them (game.camera.yaw / pitch / distance). */
  cam3d: { yaw?: number; pitch?: number; distance?: number } = {};
  /** 🎥 The room's 3D camera in use (its id: camera3d.ts; null: the room's own orbit), and where it was last frame. */
  cam3dUse: string | null = null;
  private cam3dPose: Cam3DPose | null = null;
  /** (a camera switched to: straight there, not eased from the last) */
  snap3d() { this.cam3dPose = null; }
  /** (where each copy faced last, while it stands still: a 3D camera behind it or at its eyes keeps that way) */
  private faced = new Map<number, number>();
  /** 🎥 Which way a copy faces, for a 3D camera on it (degrees: 0 east, 90 north): its angle if it's turned, else the
   *  way it last moved. */
  private facingOf(inst: GameInstance): number {
    if (inst.angleUsed) return inst.angle;
    const dx = inst.x - inst.xprevious, dy = inst.y - inst.yprevious;
    if (Math.abs(dx) + Math.abs(dy) > 0.01) { const a = (Math.atan2(-dy, dx) * 180) / Math.PI; this.faced.set(inst.id, a); return a; }
    return this.faced.get(inst.id) ?? (inst.flipX ? 180 : 0);
  }
  /** 🎥 Where the view looked last frame, as a bearing (0 up the room, 90 east): the 3D view's, or up the screen in 2D. */
  private lookYaw: number | null = null;
  get viewBearing(): number {
    if (!this.is3d) return -(this.cam.rot || 0);
    return this.lookYaw ?? this.cam3d.yaw ?? view3dOf(this.rooms[this.roomIndex]).yaw;
  }
  /** 🧍 Turn the room's own 3D view (no 3D camera in use) by so many degrees; false: there's no such view to turn. */
  turnRoomView(degrees: number): boolean {
    if (!this.is3d || this.cam3dUse) return false;
    this.cam3d.yaw = (this.cam3d.yaw ?? view3dOf(this.rooms[this.roomIndex]).yaw) + degrees;
    return true;
  }
  /** 🎥 The 3D camera in use is on this copy: at its eyes ('first'); behind or over it, looking where the player looks
   *  ('third': third person, 🎮 follow, 🎯 shoulder, 🔝 top); or turning with its body ('ride': a static one riding
   *  along with it, ↔️ a side view); '' otherwise. */
  cam3dKindOn(inst: GameInstance): 'first' | 'third' | 'ride' | '' {
    const c = this.cam3dNow();
    if (!c || this.cam3dOn(c.node) !== inst) return '';
    if (c.kind === 'first') return 'first';
    if (LOOK_KINDS.includes(c.kind)) return 'third';
    return c.kind === 'side' || (c.kind === 'static' && c.look === 'ride') ? 'ride' : '';
  }
  /** 🎥 The 3D camera in use in a 3D room, or null. */
  get camera3dNow() { return this.cam3dNow(); }
  private cam3dNow() {
    if (!this.is3d || !this.cam3dUse) return null;
    return this.rooms[this.roomIndex]?.cameras3d?.find((x) => x.id === this.cam3dUse) ?? null;
  }
  /** 🤏 How far the player has pinched each of Galaxy Defenders' camera styles (by camera; left out: its own zoom). */
  private cam3dZoom = new Map<string, number>();
  /** 🤏 A two-finger pinch zooms the 3D camera in use (🎮 follow, 🎯 shoulder, ↔️ side, 🔝 top). */
  private pinches3d(): boolean { const c = this.cam3dNow(); return !!c && PINCH_KINDS.includes(c.kind); }
  /** 🤏 Its zoom now. */
  private zoom3dOf(): number { const c = this.cam3dNow(); return c ? this.cam3dZoom.get(c.id) ?? camNum(c, 'zoom') : 0; }
  /**
   * 👆 A LOOK ROUND: how far one finger (or the mouse) has been dragged across the game this frame, CSS pixels -- not on
   * a joystick, the UI or a node it holds, and not as half a pinch. Galaxy Defenders turns its view by it
   * (🧍 Human controls: `self.human.turnView`).
   */
  get lookDrag(): { x: number; y: number } { return this.dragNow; }
  private dragAcc = { x: 0, y: 0 };
  private dragNow = { x: 0, y: 0 };
  /** 🎥 The copy a 3D camera is on: '@player' the one the player controls; a node's name its first copy. */
  private cam3dOn(name: string | undefined): GameInstance | null {
    if (!name) return null;
    if (name === '@player') return this.controlled;
    return this.instances.find((i) => i.alive && i.obj.name === name) ?? null;
  }
  /** (in a 3D room: how high it's drawn -- one that walks its own heights where it is; the rest on the ground under them, and their own z above it) */
  private zDrawn(inst: GameInstance) { return inst.obj.solidTiles ? inst.z : inst.z + this.groundAt(inst.cx, inst.cy); }
  /** 🔍 The most screen pixels a CSS pixel a room in 3D and its live models draw at: 3, or 2 while the quality is low. */
  private sharpest() { return this.frames.quality === 'low' ? 2 : 3; }
  private draw3d(dpr: number, cw: number, ch: number) {
    const room = this.rooms[this.roomIndex];
    if (!this.s3d) {
      this.s3d = new Scene3D();
      this.s3d.canvas.className = this.canvas.className + ' play-canvas3d';
      this.canvas.parentElement?.insertBefore(this.s3d.canvas, this.canvas);
    }
    const s3 = this.s3d;
    s3.canvas.hidden = false;
    this.canvas.classList.add('over3d');
    // 📐 A NEW SHAPE OF SCREEN (a turn of the phone, a window resized) comes FIRST: the 3D surface takes it at once, and for a
    // moment after (SETTLE_MS) the live models are not posed again -- their last pictures stand -- so the camera and the
    // screen's shape are right at the very next frame, however heavy a body is (Joshua, 2026-12-14: "it should focus on
    // changing screen size and orientation first, then model").
    if (this.resizedNow) s3.fit(cw, ch);
    const settling = !!this.lastCells && performance.now() < this.settleUntil;
    const view = { ...view3dOf(room), ...this.cam3d };
    s3.setRoom(room, this.width, this.height, room?.background ?? this.project.settings.background, this.tiles, this.images, view);
    // 🎥 the room's 3D camera in use (camera3d.ts): where it is and where it looks, eased after it by its smooth
    const cam3 = this.cam3dUse ? room?.cameras3d?.find((c) => c.id === this.cam3dUse) ?? null : null;
    const camOn = cam3 ? this.cam3dOn(cam3.node) : null;
    // 🧊 REAL 3D (the room's 3D view, Models: real -- the default): its live models stand in the room as themselves
    // (live3d.ts `frame`'s world), each posed BEFORE the camera is placed, so a first-person camera can be at its head
    // bone this very frame; a live Character Builder character (its own hidden room draws it) is a card either way
    const real = !!this.live && view.models !== 'cards';
    let hidden = -1;
    const placeCamera = () => {
      if (cam3) {
        const on = camOn;
        const head = on && real ? this.live?.headOf(on.id) ?? null : null;
        // (🧍 walked by Human controls: a first- or third-person camera on it looks where the player looks -- GDM's
        // turret over its tank)
        const look = LOOK_KINDS.includes(cam3.kind) ? on?.humanLook ?? null : null;
        // (🤏 Galaxy Defenders' styles: as far as the player has pinched it)
        const zoom = this.cam3dZoom.get(cam3.id);
        const want = cameraPose(cam3, on ? { x: on.cx, y: on.cy, z: this.zDrawn(on), h: on.h, facing: look ? look.facing : this.facingOf(on), lookPitch: look?.pitch ?? 0, head, zoom } : null, { x: this.width / 2, y: this.height / 2 });
        const k = !this.cam3dPose || this.s3dRoom !== this.roomIndex ? 1 : 1 - Math.pow(Math.max(0, Math.min(0.98, camNum(cam3, 'smooth'))), this.realDt * 60);
        // (👁 at a head bone: straight there, never eased -- GDM: "attached to the bone no damping")
        this.cam3dPose = this.cam3dPose && k < 1 && !head ? easePose(this.cam3dPose, want, k) : want;
        this.s3dRoom = this.roomIndex;
        s3.place(this.cam3dPose, this.cam.sx, this.cam.sy);
        // (a live model's picture is turned as this camera sees it; 👁 at its own eyes, its own picture isn't drawn)
        view.yaw = poseYaw(this.cam3dPose);
        this.lookYaw = view.yaw;
      } else {
        // what it looks at: what the camera follows, or the middle of what the camera shows
        const f = this.cam.follow && this.cam.follow.alive ? this.cam.follow : null;
        const tx = f ? f.cx : this.cam.x + this.viewW / this.cam.zoom / 2, ty = f ? f.cy : this.cam.y + this.viewH / this.cam.zoom / 2;
        // (smoothly after what it follows; straight there in a new room)
        const k = this.s3dRoom !== this.roomIndex ? 1 : f ? 1 - Math.pow(this.cam.smooth, this.realDt * 60) : 1;
        this.s3dRoom = this.roomIndex;
        s3.target.x += (tx - s3.target.x) * k;
        s3.target.y = 0;
        s3.target.z += (ty - s3.target.z) * k;
        s3.aim({ ...view, distance: view.distance / this.cam.zoom }, this.cam.sx, this.cam.sy);
        this.lookYaw = view.yaw;
      }
    };
    // 👁 at its own eyes: a card is hidden whole; a real model keeps its body (look down: your belly, your hands) and
    // hides only its head
    const firstOn = cam3?.kind === 'first' && !cam3.keep && camOn ? camOn : null;
    // live 3D models: their pictures this frame, turned as the camera sees them (or, real, posed where they stand)
    let cells: Map<number, Cell> | null = null;
    const worldIds = new Set<number>();
    if (this.live) {
      this.liveItems.length = 0;
      // (its picture at the screen's sharpness: 2 to 3 pixels a game pixel)
      const cellRatio = Math.max(2, Math.min(this.sharpest(), dpr));
      const cardDirs: { item: LiveDraw; dir: number }[] = [];
      for (const inst of this.instances) {
        if (!inst.visible || !inst.isModel || !inst.alive || this.onScreen(inst)) continue;
        const look = inst.ownLook ?? inst.obj.sprite.model!;
        const inWorld = real && !look.ccbs;
        if (!inWorld && firstOn === inst) { hidden = inst.id; continue; }
        const dx = inst.x - inst.xprevious, dy = inst.y - inst.yprevious;
        if (Math.abs(dx) + Math.abs(dy) > 0.01) inst.modelDir = (Math.atan2(-dy, dx) * 180) / Math.PI;
        const pace = this.dt > 0 ? Math.hypot(dx, dy) / this.dt / Math.max(1, inst.h) : 0;
        inst.idleW += ((pace < 0.05 ? 1 : 0) - inst.idleW) * Math.min(1, this.realDt * 3);
        const facing = inst.angleUsed ? inst.angle : inst.flipX ? 180 : inst.modelDir;
        const item: LiveDraw = { id: inst.id, look: inWorld ? { ...look, elevation: 0, toCamera: 0 } : { ...look, elevation: 0 }, pxW: inst.w * cellRatio, pxH: inst.h * cellRatio, dir: facing, pace, anim: inst.anim, playing: inst.imageSpeed !== 0, rate: 1, idleW: inst.idleW, time: this.time + inst.id * 1.7, padX: LIVE_PAD_X, padB: LIVE_PAD_B , bug: this.bugSignals(inst), ...(inst.gait ? { gait: inst.gait } : {}), ...(inst.liveBody ? { liveBody: true } : {}), ...(inst.pose ? { pose: inst.pose } : {}), ...(inst.over ? { over: inst.over } : {}) };
        if (inWorld) {
          // 🧊 where it stands, and about how tall it is on the screen (last frame's camera: its lighter copy)
          const z = this.zDrawn(inst), feet = s3.project(inst.cx, inst.cy, z, cw, ch), top = s3.project(inst.cx, inst.cy, z + inst.h, cw, ch);
          const screenH = feet && top ? Math.abs(feet.sy - top.sy) * dpr : inst.h * cellRatio;
          item.at = { x: inst.cx, y: inst.cy, z, h: inst.h, screenH };
          if (firstOn === inst) item.hideHead = true;
          worldIds.add(inst.id);
        } else cardDirs.push({ item, dir: facing });
        this.liveItems.push(item);
      }
      // (the camera placed once the real models are posed -- a first-person camera at a head bone -- and the cards then
      // turned to it, before they're drawn)
      try {
        if (settling) {
          // (a turn of the screen just now: the camera only; the models keep their last pictures)
          placeCamera(); for (const c of cardDirs) c.item.dir = c.dir + view.yaw;
          cells = this.lastCells;
        } else cells = this.live.frame(this.liveItems, this.dt, real ? s3.models : null, () => { placeCamera(); for (const c of cardDirs) c.item.dir = c.dir + view.yaw; });
      } catch (err) { this.log(`3D drawing failed: ${(err as Error).message}`, 'error'); this.live = null; placeCamera(); }
      this.lastCells = cells;
      this.readKicks();
      this.readClipMoments();
    } else placeCamera();
    // (👁 a card at the lens -- or the camera's own node with no live drawing: hidden)
    if (firstOn && !worldIds.has(firstOn.id)) hidden = firstOn.id;
    const items: Item3D[] = [];
    for (const inst of this.instances) {
      if (!inst.visible || !inst.alive || this.onScreen(inst) || inst.id === hidden) continue;
      if (inst.isModel) {
        if (worldIds.has(inst.id)) continue;   // (🧊 standing in the room as itself)
        const cell = cells?.get(inst.id);
        if (!cell || !this.live) continue;
        const live = this.live, px = LIVE_PAD_X * inst.h;
        items.push({ id: inst.id, x: inst.x - px, y: inst.y, w: inst.w + 2 * px, h: inst.h * (1 + LIVE_PAD_B), z: this.zDrawn(inst) - inst.h * LIVE_PAD_B, key: '', live: true,
          draw: (g, w, h) => g.drawImage(live.canvas, cell.sx, cell.sy, cell.sw, cell.sh, 0, 0, w, h) });
        continue;
      }
      const sp = inst.obj.sprite;
      const sheet = sp.shape === 'sheet' ? sp.sheet : undefined;
      const frame = sheet ? { row: (inst.currentAnim?.row ?? 0) + inst.dirIndex, col: Math.floor(inst.imageIndex) } : undefined;
      const flashing = inst.flashUntil > this.time && Math.floor(this.time * 20) % 2 === 0;
      const colour = flashing ? '#ffffff' : inst.color;
      items.push({
        id: inst.id, x: inst.x, y: inst.y, w: inst.w, h: inst.h, z: this.zDrawn(inst), flip: inst.flipX,
        key: `${sp.shape}|${inst.emoji}|${colour}|${sp.assetId ?? ''}|${frame ? frame.row + ',' + frame.col : ''}`,
        draw: (g, w, h) => drawSprite(g, sp, 0, 0, w, h, colour, inst.emoji, this.images, 0, false, false, frame),
      });
    }
    s3.render(items, cw, ch);
    // the HUD over it, on this (see-through) canvas
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    // ✨ particles, where they are in the room as the 3D camera sees them (a little off the floor)
    this.particles.drawProjected(ctx, (x, y, z) => s3.project(x, y, z, cw, ch));
    // 🖌 Draw events (in the room): where the 3D camera sees them, at the height of what draws
    this.runDraws(ctx, 'draw', (inst) => (x, y) => s3.project(x, y, this.zDrawn(inst) + inst.h, cw, ch));
    this.drawWorldUi(ctx, (inst) => (x, y) => s3.project(x, y, inst ? this.zDrawn(inst) + inst.h : 0, cw, ch));
    // 🌗🌦 sky tint and weather cover the whole 3D screen (not just the letterboxed play area)
    if (this.dayNight.enabled) this.dayNight.draw(ctx, cw, ch);
    if (this.weatherFx.on) this.weatherFx.draw(ctx, cw, ch);
    ctx.save();
    ctx.translate(this.offX, this.offY);
    ctx.scale(this.scale, this.scale);
    this.drawHud(ctx);
    ctx.restore();
    this.drawScreen(ctx, dpr, ch);
  }

  /** 🐜 What a live bug's jaws are told this frame (nothing for a model without bug motion). */
  private bugSignals(inst: GameInstance) {
    return (inst.ownLook ?? inst.obj.sprite.model)?.bug?.on ? { jaws: inst.jaws, feeding: inst.feeding, biteAt: inst.biteAt, bites: inst.bites, now: this.time } : undefined;
  }
  /** 🖌 Every copy's Draw events of a kind (in layer order). `mapOf`: in a 3D room, how a copy's room places reach the screen. */
  private runDraws(ctx: CanvasRenderingContext2D, kind: 'draw' | 'drawGui' | 'drawUnder', mapOf: ((inst: GameInstance) => (x: number, y: number) => { sx: number; sy: number; k: number } | null) | null) {
    if (!this.drawers.has(kind)) return;
    // (what styled drawing needs: pictures by name, the screen and its safe edges, this frame's time)
    this.draw.imageOf = (name) => { const a = this.project.assets.find((x) => x.name === name && x.mime.startsWith('image/')); return a ? this.images.get(a.id) ?? null : null; };
    this.draw.screen = { w: this.viewW, h: this.viewH, safe: this.safeEdges() };
    this.draw.dt = this.realDt;
    const order = this.instances.some((i) => i.layer) ? this.instances.slice().sort((a, b) => a.layer - b.layer) : this.instances;
    for (const inst of order) {
      if (!inst.alive || !inst.visible) continue;
      const evs = this.events.get(inst.obj.id);
      if (!evs) continue;
      for (const ev of evs) {
        if (ev.def.type !== kind) continue;
        this.draw.begin(ctx, mapOf ? mapOf(inst) : null);
        this.draw.shapeOf = (sh) => this.shape(sh);
        this.draw.sprite = (name, x, y, w, h) => {
          const o = this.project.objects.find((ob) => ob.name === name);
          if (!o) return;
          const m = this.draw.map ? this.draw.map(x, y) : { sx: x, sy: y, k: 1 };
          if (m) drawSprite(ctx, o.sprite, m.sx, m.sy, (w ?? o.sprite.w) * m.k, (h ?? o.sprite.h) * m.k, o.sprite.color, o.sprite.emoji ?? '', this.images);
        };
        this.run(ev, inst, null);
        this.draw.end();
      }
    }
  }
  /**
   * 📌 How far the notch and the home bar reach into the game's screen, in game pixels (0 where the letterbox already
   * keeps clear of them). Read from the page's safe-area insets, once a second at most.
   */
  private safeEdges() {
    const now = performance.now();
    if (this.safeAt && now - this.safeAt.t < 1000) return this.safeAt.v;
    // (no page to measure -- a test, a worker: no notch)
    if (typeof document === 'undefined' || typeof getComputedStyle === 'undefined' || !this.canvas?.getBoundingClientRect) return { l: 0, r: 0, t: 0, b: 0 };
    // (a custom property keeps env() as text: a hidden box padded by the insets gives them in pixels)
    let probe = document.getElementById('pf-safe-probe');
    if (!probe) {
      probe = document.createElement('div');
      probe.id = 'pf-safe-probe';
      probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;left:0;top:0;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
      document.body.append(probe);
    }
    const cs = getComputedStyle(probe);
    // (window.pfSafeTest = { t: 59, b: 34 }: a phone's notch and home bar played out on a computer, for testing)
    const test = (window as any).pfSafeTest as Record<string, number> | undefined;
    const px = (n: string) => test ? Number(test[n.slice(3)]) || 0 : parseFloat(cs.getPropertyValue(({ '--sl': 'padding-left', '--sr': 'padding-right', '--st': 'padding-top', '--sb': 'padding-bottom' } as Record<string, string>)[n])) || 0;
    const r = this.canvas.getBoundingClientRect();
    const k = this.scale || 1;
    // (the screen's edges: an iPhone Home Screen app may report a status bar less than the canvas filling it -- autoHide.ts)
    const vw = Math.max(window.innerWidth, r.right), vh = Math.max(window.innerHeight, r.bottom);
    // (an inset counts only as far as it reaches past the letterbox's bar, into the game)
    const v = {
      l: Math.max(0, px('--sl') - r.left - this.hudOX) / k,
      r: Math.max(0, px('--sr') - (vw - r.right) - this.hudOX) / k,
      t: Math.max(0, px('--st') - r.top - this.hudOY) / k,
      b: Math.max(0, px('--sb') - (vh - r.bottom) - this.hudOY) / k,
    };
    this.safeAt = { t: now, v };
    return v;
  }
  private safeAt: { t: number; v: { l: number; r: number; t: number; b: number } } | null = null;
  // ============================================================
  // 🐚 THE GAME SHELL'S TOOLS (shell/progress.ts keeps the rules; these are the game's words for them)
  // ============================================================
  /** The shell's progress: upgrades, gear, levels, goals… (a 💾 profile keeps it between plays). */
  shell!: Shell;
  /** (the profile save's slot this play uses, and what it last kept -- a change is saved within a couple of seconds) */
  private saveSlotNow = 1;
  private profileKept = '';
  private profileCheckAt = 0;
  private shellTickAt = 0;
  /** 🏕 Minutes since the profile was last kept (as the game started): "while you were away". */
  awayMin = 0;
  /** (as it ticks: each second, the shell brought up to now; what it rang rung as events; a changed profile kept) */
  private stepShell() {
    const now = Date.now();
    if (now - this.shellTickAt >= 1000) { this.shellTickAt = now; this.shell.tick(); }
    const rings = this.shell.rings;
    if (rings.length) {
      this.shell.rings = [];
      // (one named rings its own event and the "any" one)
      for (const r of rings) {
        const named = r.type !== 'newDay' && r.type !== 'cameBack' && !!r.name;
        if (named) this.ringFor(null, r.type, r.name);
        this.ringFor(null, r.type, '');
      }
    }
    if (this.project.profile?.on && now - this.profileCheckAt >= 2000) {
      this.profileCheckAt = now;
      const cur: Record<string, number> = {};
      for (const c of this.project.currencies ?? []) cur[c.name] = Number(this.vars[c.name]) || 0;
      const gv: Record<string, any> = {};
      for (const v of this.project.globals ?? []) if (v.saved) gv[v.name] = this.vars[v.name];
      const sig = JSON.stringify([cur, this.shell.state, Object.keys(gv).length ? gv : undefined]);
      if (sig !== this.profileKept) this.saveGame();
    }
  }
  // ---------- 📱 the phone's way, 🗂 pages ----------
  /** 📱 Held upright (the screen taller than wide) -- or sideways. */
  get upright() { return this.viewH >= this.viewW; }
  get sideways() { return !this.upright; }
  /**
   * 📱 How far in from each edge of the game's view a phone's notch, rounded corners and home bar reach, in game
   * pixels ({ l, r, t, b }; all 0 on a computer) -- what UI pinned to the screen keeps clear of. Room things laid
   * out by the screen's size (game.width / height) can keep clear of them too.
   */
  get safe() { const v = this.safeEdges(); return { l: v.l, r: v.r, t: v.t, b: v.b }; }
  /** 🗂 The page open (a 🗂 tab bar sets it; pieces with a page show only on theirs). */
  get page(): string { return typeof this.vars.page === 'string' ? this.vars.page : ''; }
  set page(p: string) { this.goPage(p); }
  /** 🗂 Open a page (rings "When UI … changes" for the tab bars that show it). */
  goPage(name: string) {
    const p = String(name ?? '');
    if (this.vars.page === p) return;
    this.vars.page = p;
    for (const n of this.rooms[this.roomIndex]?.ui ?? []) if (n.kind === 'tabs') this.uiQueue.push({ type: 'uiChange', name: n.name, inst: null, scope: { item: p } });
  }
  // ---------- 🔢 words for numbers and times ----------
  /** ⏱ Seconds as a clock: 4:58, 1:53:57. */
  timeText(seconds: number) { return timeText(seconds); }
  /** 🔢 A number made short: 1.1K, 5.35K. */
  short(n: number) { return shortNumber(n); }
  // ---------- ⚡ clock currencies, ⏳ cooldowns, 📅 the day ----------
  /** ⚡ Seconds until a clock currency's next one comes back (0: full). */
  refillIn(currency: string) { return this.shell.refillIn(currency); }
  /** ⚡ "4:58" until the next (or '' when it's full). */
  refillText(currency: string) { const s = this.shell.refillIn(currency); return s > 0 ? timeText(s) : ''; }
  /** ⚡ Seconds until it's full. */
  fullIn(currency: string) { return this.shell.fullIn(currency); }
  /** ⏳ A cooldown by its name: game.cooldown('Free chest').start(7200); .ready; .left; .text ("1:53:57"). Runs by the clock. */
  cooldown(name: string) {
    const sh = () => this.shell;
    return {
      start(seconds: number) { sh().startCool(name, seconds); return this; },
      get ready() { return sh().coolReady(name); },
      get left() { return sh().coolLeft(name); },
      get text() { return timeText(sh().coolLeft(name)); },
      clear() { delete sh().state.cool[name]; return this; },
    };
  }
  /** 📅 Today, as a name ("2026-12-01"): daily goals start again when it changes ("When a new day starts"). */
  get day() { return this.shell.state.day; }
  // ---------- 🏕 idle rewards ----------
  /** 🏕 What's waiting: { minutes, amounts: { coins: 120 }, ready, full }. */
  get idle() { return this.shell.idleNow(); }
  /** 🏕 Claim the idle rewards (×2: twice as much). What was given. */
  claimIdle(times = 1) { return this.shell.claimIdle(times); }
  /** 🏕 Minutes away since the last play (while you were away). */
  get away() { return this.awayMin; }
  // ---------- 🌳 the upgrade tree ----------
  upgradeLevel(name: string) { return this.shell.upgradeLevel(name); }
  upgradeCost(name: string) { return this.shell.upgradeCost(name); }
  /** 'ready' (can be bought), 'short' (can't be paid), 'locked' (needs another first), 'max' (at its top). */
  upgradeState(name: string) { return this.shell.upgradeState(name); }
  /** 🌳 Buy an upgrade's next level: false (nothing paid) if it can't be. Rings "When an upgrade is bought". */
  buyUpgrade(name: string) { return this.shell.buyUpgrade(name); }
  setUpgradeLevel(name: string, level: number) { this.shell.setUpgradeLevel(name, level); }
  get anyUpgradeReady() { return this.shell.anyUpgradeReady(); }
  /** 🌳 An upgrade's words: its name, icon, about, level, levels, cost and what each level gives. */
  upgradeInfo(name: string) {
    const u = this.shell.upgrade(name);
    if (!u) return null;
    const cur = (this.project.currencies ?? []).find((c) => c.name === u.cost.currency);
    const gives = (u.bonus ?? []).map((b) => `${b.add ? `+${b.add}` : ''}${b.pct ? `+${b.pct}%` : ''} ${b.stat}`).join(', ');
    return { name: u.name, icon: u.icon ?? '⬆️', about: u.about ?? '', level: this.shell.upgradeLevel(name), levels: u.levels, cost: this.shell.upgradeCost(name), currency: u.cost.currency, currencyIcon: cur?.icon ?? '', gives, state: this.shell.upgradeState(name) };
  }
  // ---------- 📈 stats ----------
  /** 📈 A stat's total: its base (or `base`) and every bonus -- upgrades, worn gear, this run's picks. */
  total(stat: string, base?: number) { return this.shell.total(stat, base); }
  /** 📈 The same, short (5.35K). */
  totalText(stat: string) { return this.shell.totalText(stat); }
  // ---------- 🛡 equipment ----------
  /** 🛡 Owned gear, best first: each { id, item, icon, level, rarity, colour, worn, slot }. For a 🔁 repeated list. */
  get gear() { return this.shell.gearList().map((g) => this.gearInfo(g)); }
  gearInfo(g: Gear | string | null | undefined) {
    const piece = typeof g === 'string' ? this.shell.findGear(g) : g;
    if (!piece) return null;
    const t = this.shell.itemType(piece.item);
    const rarity = (t?.rarity ?? 'common').toLowerCase();
    const gives = this.shell.gearBonus(piece).map((b) => `${b.add ? `+${Math.round(b.add * 100) / 100}` : ''}${b.pct ? `${b.add ? ' ' : ''}+${b.pct}%` : ''} ${b.stat}`).join(', ');
    return { id: piece.id, item: piece.item, icon: t?.icon ?? '❔', level: piece.level, rarity, colour: RARITY_COLOURS[rarity] ?? RARITY_COLOURS.common, worn: this.shell.isWorn(piece.id), slot: this.shell.slotFor(piece)?.name ?? '', cost: this.shell.gearCost(piece.id), gives };
  }
  /** 🛡 The slots, each with what's worn in it: { slot, icon, kind, worn } (worn: its gear's info, or null). */
  get slotList() { return (this.project.slots ?? []).map((s) => ({ slot: s.name, icon: s.icon ?? '🛡', kind: s.kind ?? s.name, worn: this.gearInfo(this.shell.worn(s.name)) })); }
  buyGear(item: string, level = 1) { const g = this.shell.buyGear(item, level); return g ? this.gearInfo(g) : null; }
  giveGear(item: string, level = 1) { return this.gearInfo(this.shell.giveGear(item, level)); }
  equip(what: string) { return this.shell.equip(String(what)); }
  unequip(slot: string) { this.shell.unequip(slot); }
  /** 🛡 What's worn in a slot (its info), or null. */
  worn(slot: string) { return this.gearInfo(this.shell.worn(slot)); }
  autoEquip(stat = '') { this.shell.autoEquip(stat); }
  gearCost(id: string) { return this.shell.gearCost(id); }
  upgradeGear(id: string) { return this.shell.upgradeGear(id); }
  removeGear(id: string) { return this.shell.removeGear(id); }
  get anyGearReady() { return this.shell.anyGearReady(); }
  // ---------- 💰 a currency's icon (for a list of rewards) ----------
  currencyIcon(name: string) { return (this.project.currencies ?? []).find((c) => c.name === name)?.icon ?? ''; }
  /** 💰 Amounts as a list of { currency, icon, amount } (rewards, prices) for a 🔁 repeated piece. */
  amounts(r: Record<string, number> | null | undefined) { return Object.entries(r ?? {}).map(([currency, amount]) => ({ currency, icon: this.currencyIcon(currency), amount })); }
  // ---------- 🃏 the collection ----------
  /** 🃏 Every item with a collection (its "collect" counts): { item, icon, level, stars, have, need, colour }. */
  get collection() {
    return (this.project.items ?? []).filter((t) => t.collect?.length).map((t) => {
      const next = this.shell.useNext(t.name), lv = this.shell.useLevel(t.name), rarity = (t.rarity ?? 'common').toLowerCase();
      return { item: t.name, icon: t.icon ?? '❔', level: lv, stars: Math.min(5, lv - 1), have: next.have, need: next.need, colour: RARITY_COLOURS[rarity] ?? RARITY_COLOURS.common };
    });
  }
  addUse(item: string, n = 1) { this.shell.addUse(item, n); }
  useLevel(item: string) { return this.shell.useLevel(item); }
  /** 🃏 Toward its next level: { have, need } (need 0: at its top). */
  useNext(item: string) { return this.shell.useNext(item); }
  // ---------- 🎰 summons ----------
  /** 🎰 Summon (1 or 10): its free one if ready, else paid. What came (also in game.summoned). */
  summon(name: string, times: 1 | 10 = 1) { const got = this.shell.doSummon(name, Number(times) === 10 ? 10 : 1); this.summoned = got; return got; }
  summoned: string[] = [];
  /** 🎰 Seconds until its free one (0 ready, -1 none). */
  freeIn(name: string) { return this.shell.freeIn(name); }
  // ---------- 🗺 levels ----------
  /** 🗺 The levels' names, in order. */
  get levels() { return (this.project.levels ?? []).map((l) => l.name); }
  /** 'locked', 'open' or 'beaten'. */
  levelState(name: string) { return this.shell.levelState(name); }
  /** 🗺 A level's words: its name, icon, picture, room, cost, rewards, chests (with each reached or not), best wave. */
  levelInfo(name: string) {
    const l = this.shell.level(name);
    if (!l) return null;
    const rec = this.shell.state.levels[name];
    return { ...l, state: this.shell.levelState(name), best: rec?.best ?? 0, number: (this.project.levels ?? []).indexOf(l) + 1,
      chests: (l.chests ?? []).map((c) => ({ ...c, got: (rec?.chests ?? []).includes(c.wave) })) };
  }
  /** 🗺 The level a picker shows (its index; it starts at the furthest open). */
  get levelAt(): number {
    const n = (this.project.levels ?? []).length;
    if (typeof this.vars.levelAt !== 'number') this.vars.levelAt = this.shell.furthestLevel();
    return Math.max(0, Math.min(n - 1, Math.floor(this.vars.levelAt)));
  }
  set levelAt(i: number) { const n = (this.project.levels ?? []).length; this.vars.levelAt = Math.max(0, Math.min(n - 1, Math.floor(Number(i) || 0))); }
  /** 🗺 The level the picker shows (its name). */
  get levelPicked(): string { return this.levels[this.levelAt] ?? ''; }
  /** 🗺 The level being played (its name). */
  get levelNow(): string { return typeof this.vars.levelNow === 'string' ? this.vars.levelNow : ''; }
  /** 🗺 Start a level (left out: the picker's): its cost paid, its room gone to. False if it's locked or can't be paid. */
  startLevel(name = '', how?: TransitionKind | '') {
    const lv = name || this.levelPicked;
    const room = this.shell.startLevel(lv);
    if (!room) return false;
    this.vars.levelNow = lv;
    this.shell.clearRun();
    this.gotoRoom(room, how);
    return true;
  }
  /** 🗺 The level being played is over: won or not, the wave reached. Its rewards are given (game.result has them). */
  finishLevel(won: boolean, wave = 0) {
    const lv = this.levelNow;
    const r = this.shell.finishLevel(lv, !!won, Number(wave) || 0);
    this.lastResult = { level: lv, won: !!won, wave: Number(wave) || 0, rewards: r.rewards, chests: r.chests,
      lines: Object.entries(r.rewards).map(([c, n]) => ({ currency: c, icon: (this.project.currencies ?? []).find((x) => x.name === c)?.icon ?? '', amount: n })) };
    this.vars.lastResult = this.lastResult;
    this.shell.clearRun();
    return this.lastResult;
  }
  lastResult: { level: string; won: boolean; wave: number; rewards: Record<string, number>; chests: number[]; lines: { currency: string; icon: string; amount: number }[] } | null = null;
  // ---------- 📋 daily goals ----------
  /** 📋 The goals' names. */
  get goals() { return (this.project.goals ?? []).map((g) => g.name); }
  /** 📋 Count toward the goals with this counter (defeat, win…). */
  goalAdd(counter: string, n = 1) { this.shell.goalAdd(counter, n); }
  /** 📋 { have, target, done, claimed } today. */
  goalNow(name: string) { return this.shell.goalNow(name); }
  /** 📋 A goal's words and how it stands today: { name, icon, have, target, done, claimed, reward (a list of amounts) }. */
  goalInfo(name: string) { const g = this.shell.goal(name); return g ? { name: g.name, icon: g.icon ?? '📋', ...this.shell.goalNow(name), reward: this.amounts(g.reward) } : null; }
  /** 📅 Seconds until the next day (when the daily goals start again). */
  get dayLeft() { const d = new Date(); const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); return Math.max(0, (next - Date.now()) / 1000); }
  claimGoal(name: string) { return this.shell.claimGoal(name); }
  get anyGoalReady() { return this.shell.anyGoalReady(); }
  // ---------- 🃏 picks between waves ----------
  /** 🃏 `n` different picks from a random table (three upgrade cards to choose from). */
  offer(table: string, n = 3) { return this.shell.offer(table, n); }
  /** 🃏 Take a pick: this run keeps it (an item's bonus counts in the totals until the level is over). */
  takePick(name: string) { this.shell.takePick(name); }
  get picks() { return this.shell.state.picks.slice(); }
  clearRun() { this.shell.clearRun(); }
  // ---------- 💾 the profile save ----------
  /**
   * 💾 The profile: its slot (and how many), save now, reset (start fresh), use another slot (the game starts again in
   * it), and a save file out (a download) and in.
   */
  get profile() {
    const game = this, name = this.project.name, slots = Math.max(1, Math.min(5, this.project.profile?.slots ?? 1));
    return {
      get slot() { return game.saveSlotNow; },
      get slots() { return slots; },
      save() { game.saveGame(); return true; },
      reset() { game.saved = {}; writeSave(name, null, game.saveSlotNow); game.restart(); },
      useSlot(n: number) {
        const k = Math.max(1, Math.min(slots, Math.round(Number(n) || 1)));
        if (k === game.saveSlotNow) return;
        game.saveGame();
        chooseSlot(name, k); game.saveSlotNow = k; game.saved = readSave(name, k); game.restart();
      },
      /** When a slot was last kept (ms; 0 never). */
      keptAt(n = game.saveSlotNow) { return Number(readSave(name, n).at) || 0; },
      exportFile() {
        game.saveGame();
        try {
          const blob = new Blob([saveFileText(name, game.saveSlotNow)], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob); a.download = `${name.replace(/[^\w -]+/g, '').trim() || 'game'} save.json`;
          document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        } catch { game.warnOnce('Couldn’t make the save file here'); }
      },
      importFile() {
        try {
          const input = document.createElement('input');
          input.type = 'file'; input.accept = '.json,application/json';
          input.onchange = () => {
            const f = input.files?.[0];
            if (!f) return;
            f.text().then((t) => { const why = loadSaveFile(name, game.saveSlotNow, t); if (why) game.message(why, 2.5); else { game.saved = readSave(name, game.saveSlotNow); game.restart(); game.message('💾 Save loaded', 1.5); } });
          };
          input.click();
        } catch { game.warnOnce('Couldn’t open a file here'); }
      },
      /** Every slot erased (the next play starts fresh). */
      clearAll() { clearSaves(name, slots); game.saved = {}; game.saveSlotNow = 1; game.restart(); },
    };
  }
  // ---------- 🔴 juice: coins flying to their counter, number pops, a buzz ----------
  /** (what's flying, and what's popping: drawn over the screen UI) */
  private flies: { icon: string; x0: number; y0: number; to: string; t: number; delay: number; dur: number; wob: number }[] = [];
  private pops: { text: string; x: number; y: number; colour: string; t: number; room: boolean }[] = [];
  /**
   * 🪙 Icons fly from a place (the room's x, y -- or the screen's, `screen`) to a piece of UI (its name): coins into
   * their counter. `count` of them, one after another.
   */
  fly(icon: string, x: number, y: number, toUi: string, count = 6, screen = false) {
    const p = screen ? { x, y } : this.roomToScreen(x, y);
    const n = Math.max(1, Math.min(30, Math.floor(Number(count) || 1)));
    for (let i = 0; i < n; i++) this.flies.push({ icon: String(icon || '🪙'), x0: p.x + (Math.random() - 0.5) * 30, y0: p.y + (Math.random() - 0.5) * 30, to: String(toUi), t: 0, delay: i * 0.06, dur: 0.65 + Math.random() * 0.2, wob: (Math.random() - 0.5) * 120 });
  }
  /** ➕ A number (or any words) pops up at a place and floats away: +1, -58, CRIT! (`screen`: x, y on the screen). */
  pop(text: unknown, x: number, y: number, colour = '#ffffff', screen = false) {
    if (this.pops.length > 60) this.pops.shift();
    this.pops.push({ text: String(text), x, y, colour, t: 0, room: !screen });
  }
  /** 📳 A buzz (a phone that can), unless the player turned vibration off (game variable vibrateOn false). */
  vibrate(ms = 30) {
    if (this.vars.vibrateOn === false) return;
    try { (navigator as any).vibrate?.(Math.max(1, Math.min(1000, Number(ms) || 30))); } catch { /* (it can't) */ }
  }
  /** (a place in the room, on the screen's frame -- for flies and pops) */
  private roomToScreen(x: number, y: number) {
    const c = this.cam;
    return { x: (x - c.x) * c.zoom + (this.offX - this.hudOX) / this.scale, y: (y - c.y) * c.zoom + (this.offY - this.hudOY) / this.scale };
  }
  /** (flies and pops, over the screen UI) */
  private drawJuice(ctx: CanvasRenderingContext2D) {
    if (!this.flies.length && !this.pops.length) return;
    const dt = this.realDt;
    const target = (name: string) => {
      for (const h of this.uiHits) if (h.screen) for (const l of h.live) if (l.src.name === name && l.box.shown) return { x: l.box.x + Math.min(l.box.h, l.box.w) / 2, y: l.box.y + l.box.h / 2 };
      return { x: this.hudW / 2, y: 20 };
    };
    this.flies = this.flies.filter((f) => {
      f.t += dt;
      const k = (f.t - f.delay) / f.dur;
      if (k < 0) return true;
      if (k >= 1) return false;
      const to = target(f.to), e = k * k * (3 - 2 * k);
      const x = f.x0 + (to.x - f.x0) * e + Math.sin(k * Math.PI) * f.wob, y = f.y0 + (to.y - f.y0) * e - Math.sin(k * Math.PI) * 40;
      ctx.save(); ctx.globalAlpha = k > 0.85 ? (1 - k) / 0.15 : 1;
      ctx.font = `${Math.round(22 * (1 - 0.3 * k))}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(f.icon, x, y); ctx.restore();
      return true;
    });
    this.pops = this.pops.filter((p) => {
      p.t += dt;
      if (p.t >= 1) return false;
      const at = p.room ? this.roomToScreen(p.x, p.y) : { x: p.x, y: p.y };
      ctx.save(); ctx.globalAlpha = p.t > 0.6 ? (1 - p.t) / 0.4 : 1;
      const k = 1 + 0.25 * Math.max(0, 1 - p.t * 6);
      ctx.font = `900 ${Math.round(20 * k)}px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineJoin = 'round';
      ctx.strokeText(p.text, at.x, at.y - p.t * 42); ctx.fillStyle = p.colour; ctx.fillText(p.text, at.x, at.y - p.t * 42);
      ctx.restore();
      return true;
    });
  }
  /** 🎨 The game's theme (its $colours), when it has one or a piece asks for one. */
  private themeNow: Theme | null = null;
  get theme(): Theme { return (this.themeNow ??= themeOf(this.project)); }

  // ============================================================
  // 🖼 UI made in the UI tool (uiNodes.ts draws it)
  // ============================================================
  /** Shown / hidden, and settings changed, by blocks and code: by "copy id:piece id", or the piece's id. */
  private uiShownBy = new Map<string, boolean>();
  private uiSetBy = new Map<string, Partial<UiNode>>();
  private uiFns = new Map<string, (game: Game, self: any, $in: Record<string, unknown>) => any>();
  /** How far each 📜 scroll box is scrolled, and the ▾ dropdown open (by "owner key:live id"). */
  private uiScroll = new Map<string, number>();
  private uiOpen: string | null = null;
  /** A setting's code, worked out for a copy (or for the room: no copy), with a piece's scope (inputs, item). */
  uiVal(expr: string | undefined, self: GameInstance | null, fallback: unknown, scope?: Record<string, unknown>): any {
    const src = String(expr ?? '').trim();
    if (!src) return fallback;
    if (/^-?\d+(\.\d+)?$/.test(src)) return Number(src);
    let fn = this.uiFns.get(src);
    if (!fn) {
      try { fn = new Function('game', 'self', '$in', `with (game.names) with (game.vars) with (self.vars) with ($in) { return (${src}); }`) as any; }
      catch { fn = () => fallback; }
      this.uiFns.set(src, fn!);
    }
    const was = this.curSelf;
    this.curSelf = self;
    try { const v = fn!(this, self ?? { vars: {} }, scope ?? {}); return v === undefined || (typeof v === 'number' && !isFinite(v)) ? fallback : v; } catch { return fallback; } finally { this.curSelf = was; }
  }
  /** 💬 A value as a text shows it: a number to 2 places at most, a list joined, nothing as nothing (drawn texts' {name}s). */
  said(v: unknown): string { return typeof v === 'number' ? String(Math.round(v * 100) / 100) : Array.isArray(v) ? v.join(' ') : String(v ?? ''); }
  /** A UI text's {name}s: an input or item, a copy's variable, the game's, or the score, lives and health. */
  uiText(t: string, self: GameInstance | null, scope?: Record<string, unknown>): string {
    return String(t).replace(/\{([\w$.]+)\}/g, (_, n: string) => {
      // ({global.range}: the game's; {Player_Ship1.hp}, {Ship.range}: another's -- any bit of code with a dot)
      if (n.includes('.')) { const v = this.uiVal(n, self, '', scope); return typeof v === 'number' ? String(Math.round(v * 100) / 100) : Array.isArray(v) ? v.join(' ') : String(v ?? ''); }
      const v = scope && n in scope ? scope[n] : self && n in self.vars ? self.vars[n] : n in this.vars ? this.vars[n] : n === 'score' ? Math.floor(this.score) : n === 'lives' ? this.lives : n === 'health' ? this.health : n === 'room' ? this.room
        // (⏱ {time}: the time in this room, as 1:05 -- the quick UI builder's Timer)
        : n === 'time' ? (() => { const t = Math.max(0, Math.floor(this.roomTime)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; })() : '';
      return typeof v === 'number' ? String(Math.round(v * 100) / 100) : Array.isArray(v) ? v.join(' ') : String(v ?? '');
    });
  }
  private uiEval(self: GameInstance | null): UiEval {
    const pre = self ? `${self.id}:` : '';
    return {
      key: self ? String(self.id) : 'room',
      val: (expr, fb, scope) => this.uiVal(expr, self, fb, scope),
      text: (t, scope) => this.uiText(t, self, scope),
      shown: (n) => this.uiShownBy.get(pre + n.id),
      set: (n) => this.uiSetBy.get(pre + n.id),
      templates: this.project.uiTemplates,
      scroll: this.uiScroll,
      open: this.uiOpen,
      // 🐚 the theme, the page open, the way the phone's held, the upgrade tree
      theme: this.theme,
      themed: !!this.project.theme,
      page: this.pageShown(),
      upright: this.upright,
      tree: () => this.treeItems(),
      pressed: (liveId) => !!this.uiPress && !this.uiPress.scrolling && this.uiPress.lp.id === liveId && this.uiPress.hit.ev.key === (self ? String(self.id) : 'room'),
      stick: (n, liveId) => {
        const name = stickName(n);
        for (const t of this.stickTouch.values()) if (t.liveId === liveId && t.name === name) { const j = this.stick(name); return { on: true, ox: t.ox, oy: t.oy, x: j.x, y: j.y }; }
        const j = this.stick(name);
        return { on: false, ox: 0, oy: 0, x: j.x, y: j.y };
      },
    };
  }
  private prepUiDraw() {
    this.draw.imageOf = (name) => { const a = this.project.assets.find((x) => x.name === name && x.mime.startsWith('image/')); return a ? this.images.get(a.id) ?? null : null; };
    this.draw.shapeOf = (sh) => this.shape(sh);
    this.draw.screen = { w: this.viewW, h: this.viewH, safe: this.safeEdges() };
    this.draw.dt = this.realDt;
  }
  /** 🗺 The room's UI at its places, and 🔗 each object's on its copies (in the room, under the HUD). */
  private drawWorldUi(ctx: CanvasRenderingContext2D, mapOf: ((inst: GameInstance | null) => (x: number, y: number) => { sx: number; sy: number; k: number } | null) | null) {
    const room = this.rooms[this.roomIndex];
    const roomUi = (room?.ui ?? []).filter((n) => (n.space ?? 'screen') === 'room');
    const any = roomUi.length || this.instances.some((i) => i.obj.ui?.length);
    if (!any) return;
    this.prepUiDraw();
    if (roomUi.length) { const ev = this.uiEval(null); this.draw.begin(ctx, mapOf ? mapOf(null) : null); this.uiHits.push({ live: drawUi(this.draw, roomUi, { kind: 'room' }, ev), screen: false, inst: null, ev }); this.draw.end(); }
    for (const inst of this.instances) {
      if (!inst.alive || !inst.visible || !inst.obj.ui?.length || this.onScreen(inst)) continue;
      const ev = this.uiEval(inst);
      this.draw.begin(ctx, mapOf ? mapOf(inst) : null);
      this.uiHits.push({ live: drawUi(this.draw, inst.obj.ui, { kind: 'follow', x: inst.x, y: inst.y, w: inst.w, h: inst.h }, ev), screen: false, inst, ev });
      this.draw.end();
    }
  }
  /** 📌 The room's UI pinned to the screen (and 📌 objects' own UI), over everything. */
  private drawScreenUi(ctx: CanvasRenderingContext2D) {
    const room = this.rooms[this.roomIndex];
    const ui = (room?.ui ?? []).filter((n) => (n.space ?? 'screen') === 'screen');
    const pinnedObjs = this.instances.filter((i) => i.alive && i.visible && i.obj.ui?.length && this.onScreen(i));
    if (!ui.length && !pinnedObjs.length) return;
    this.prepUiDraw();
    this.draw.begin(ctx, null);
    if (ui.length) { const ev = this.uiEval(null); this.uiHits.push({ live: drawUi(this.draw, ui, { kind: 'screen', ox: 0, oy: 0 } as UiBase, ev), screen: true, inst: null, ev }); }
    for (const inst of pinnedObjs) { const ev = this.uiEval(inst); this.uiHits.push({ live: drawUi(this.draw, inst.obj.ui!, { kind: 'follow', x: inst.x, y: inst.y, w: inst.w, h: inst.h }, ev), screen: true, inst, ev }); }
    this.draw.end();
  }
  // ---------- 👆 touching the UI ----------
  /** What was drawn last frame (for taps): each list's live pieces, on the screen or in the room, and whose. */
  private uiHits: { live: LivePiece[]; screen: boolean; inst: GameInstance | null; ev: UiEval }[] = [];
  /** A press on a piece: where it began, and a 📜 scroll box it may be scrolling. */
  private uiPress: { lp: LivePiece; hit: Game['uiHits'][number]; sx: number; sy: number; scroll: LivePiece | null; scroll0: number; scrolling: boolean; vy: number; ly: number; lt: number } | null = null;
  /** 📜 A scroll box let go of while moving: it glides on, slowing (any new touch stops it). */
  private uiFlung: { key: string; id: string; hitKey: string; v: number } | null = null;
  /** (each frame, before the UI is drawn again: a flung scroll box's glide, on what was drawn last frame) */
  private flingUi() {
    // (a box that now has less in it, or turned the other way: never scrolled past its end)
    if (this.uiScroll.size && !this.uiPress) for (const hit of this.uiHits) for (const l of hit.live) {
      if (l.node.kind !== 'scroll') continue;
      const key = `${hit.ev.key}:${l.id}`, at = this.uiScroll.get(key);
      if (at !== undefined && at > 0) { const most = scrollRange(hit.live, l); if (at > most) this.uiScroll.set(key, most); }
    }
    const f = this.uiFlung;
    if (!f) return;
    const hit = this.uiHits.find((h) => h.ev.key === f.hitKey), box = hit?.live.find((l) => l.id === f.id);
    if (!hit || !box) { this.uiFlung = null; return; }
    const dt = Math.min(0.05, this.realDt || 1 / 60), most = scrollRange(hit.live, box);
    let at = (this.uiScroll.get(f.key) ?? 0) + f.v * dt;
    if (at <= 0 || at >= most) { at = Math.max(0, Math.min(most, at)); f.v = 0; }
    this.uiScroll.set(f.key, at);
    f.v *= Math.exp(-3.2 * dt);
    if (Math.abs(f.v) < 12) this.uiFlung = null;
  }
  /** UI events to ring in the next step (they run with the game's own events). */
  private uiQueue: { type: string; name: string; inst: GameInstance | null; scope: Record<string, unknown> }[] = [];
  /** 🔁 The item (and its index) of a repeated piece just touched: in its events. */
  uiItem: unknown = undefined;
  uiIndex = -1;
  /** The names of the pieces some event listens to. */
  private uiListened: Set<string> | null = null;
  private uiTouch = -1;
  private listened(): Set<string> {
    if (!this.uiListened) {
      this.uiListened = new Set();
      for (const o of this.project.objects) for (const e of [...o.events, ...behaviourEvents(o), ...mechanicEvents(o, this.project)]) if (!e.off && e.type.startsWith('ui') && e.param) this.uiListened.add(e.param);
      // (🎮 a piece that sets off an action takes a touch too)
      for (const a of this.project.settings.actions ?? []) for (const u of a.ui ?? []) this.uiListened.add(u);
    }
    return this.uiListened;
  }
  /** Is a piece one that takes a touch: a widget, a scroll box, one some event listens to, or a menu (modal)? */
  private takesTouch(lp: LivePiece) {
    const n = lp.node;
    return n.kind === 'slider' || n.kind === 'check' || n.kind === 'dropdown' || n.kind === 'scroll' || n.kind === 'button' || n.kind === 'tabs' || n.kind === 'tree' || n.modal || this.listened().has(lp.src.name);
  }
  /** 🗂 The page shown: the one open -- or, none yet, the first tab bar's big tab (or its first). */
  private pageShown(): string {
    if (typeof this.vars.page === 'string' && this.vars.page) return this.vars.page;
    const bar = (this.rooms[this.roomIndex]?.ui ?? []).find((n) => n.kind === 'tabs' && n.tabs?.length);
    return bar ? (bar.tabs![bar.big ?? 0] ?? bar.tabs![0]).page : '';
  }
  /** 🌳 The upgrades as a tree piece draws them. */
  private treeItems(): TreeItem[] {
    return (this.project.upgrades ?? []).map((u) => ({ name: u.name, icon: u.icon ?? '⬆️', tier: u.tier, col: u.col ?? 0, level: this.shell.upgradeLevel(u.name), levels: Math.max(1, u.levels), state: this.shell.upgradeState(u.name), needs: u.needs ?? [], cost: this.shell.upgradeCost(u.name) }));
  }
  /** Is any piece showing that pauses the game (a pause menu, a shop)? */
  get uiPausing(): boolean {
    if (this.buttonPaused) return true;
    for (const h of this.uiHits) for (const l of h.live) if (l.node.pauses && l.box.shown) return true;
    return false;
  }
  /** A widget's variable set: this copy's (if it has it), or the game's. */
  private uiWrite(hit: Game['uiHits'][number], lp: LivePiece, v: unknown) {
    const name = lp.node.varName?.trim();
    if (!name || !/^[A-Za-z_$][\w$]*$/.test(name)) return;
    if (hit.inst && name in hit.inst.vars) hit.inst.vars[name] = v as any;
    else this.vars[name] = v as any;
    this.uiQueue.push({ type: 'uiChange', name: lp.src.name, inst: hit.inst, scope: lp.scope });
  }
  private sliderTo(hit: Game['uiHits'][number], lp: LivePiece, x: number) {
    const { lo, hi, step } = rangeOf(lp.node, hit.ev, lp.scope);
    let v = lo + Math.max(0, Math.min(1, (x - lp.box.x) / lp.box.w)) * (hi - lo);
    if (step > 0) v = Math.round(v / step) * step;
    v = Math.round(v * 1000) / 1000;
    if (widgetValue(lp.node, hit.ev, lp.scope) !== v) this.uiWrite(hit, lp, v);
  }
  /** 👇 A finger down: on the UI? (screen pieces first, the top one; then the room's.) True: it's the UI's. */
  private uiDown(p: { x: number; y: number; sx: number; sy: number }): boolean {
    // ▾ a dropdown open: a choice, or anywhere else closes it
    if (this.uiOpen) {
      for (const h of this.uiHits) for (const lp of h.live) {
        if (`${h.ev.key}:${lp.id}` !== this.uiOpen) continue;
        const i = dropChoiceAt(lp, h.ev, h.screen ? p.sx : p.x, h.screen ? p.sy : p.y);
        if (i >= 0) this.uiWrite(h, lp, optionsOf(lp.node, h.ev, lp.scope)[i]);
      }
      this.uiOpen = null;
      return true;
    }
    const order = [...this.uiHits.filter((h) => h.screen).reverse(), ...this.uiHits.filter((h) => !h.screen).reverse()];
    for (const hit of order) {
      const x = hit.screen ? p.sx : p.x, y = hit.screen ? p.sy : p.y;
      let lp = pieceAt(hit.live, x, y);
      if (!lp) continue;
      // (a text on a button: the button takes it -- the nearest piece up its parents that takes a touch)
      const byId = new Map(hit.live.map((l) => [l.id, l]));
      let scroll: LivePiece | null = null;
      for (let q: LivePiece | undefined = lp, k = 0; q && k < 30; q = q.parent ? byId.get(q.parent) : undefined, k++) if (q.node.kind === 'scroll') { scroll = q; break; }
      let taker: LivePiece | undefined = lp;
      while (taker && !this.takesTouch(taker)) taker = taker.parent ? byId.get(taker.parent) : undefined;
      if (!taker) continue;
      lp = taker;
      this.uiDownIn.add(lp.src.name);
      this.uiFlung = null;
      this.uiPress = { lp, hit, sx: x, sy: y, scroll, scroll0: scroll ? this.uiScroll.get(`${hit.ev.key}:${scroll.id}`) ?? 0 : 0, scrolling: false, vy: 0, ly: y, lt: performance.now() };
      if (lp.node.kind === 'slider') this.sliderTo(hit, lp, x);
      // 🔘 a button holding an action: held from now (a quick tap still counts)
      if (lp.node.kind === 'button' && lp.node.does?.job === 'action' && lp.node.does.name) this.buttonActsIn.add(lp.node.does.name);
      if (this.listened().has(lp.src.name)) this.uiQueue.push({ type: 'uiPress', name: lp.src.name, inst: hit.inst, scope: lp.scope });
      return true;
    }
    return false;
  }
  private uiMove(p: { x: number; y: number; sx: number; sy: number }) {
    const pr = this.uiPress!;
    const x = pr.hit.screen ? p.sx : p.x, y = pr.hit.screen ? p.sy : p.y;
    if (pr.lp.node.kind === 'slider') return this.sliderTo(pr.hit, pr.lp, x);
    // 📜 a drag up or down in a scroll box scrolls it (and isn't a tap any more)
    if (pr.scroll && (pr.scrolling || Math.abs(y - pr.sy) > 8)) {
      pr.scrolling = true;
      const key = `${pr.hit.ev.key}:${pr.scroll.id}`;
      const now = this.uiScroll.get(key) ?? 0;
      const most = scrollRange(pr.hit.live, pr.scroll, now);
      this.uiScroll.set(key, Math.max(0, Math.min(most, pr.scroll0 - (y - pr.sy))));
      // (how fast the finger moves: kept for a flick as it lets go)
      const t = performance.now(), dtMs = t - pr.lt;
      if (dtMs > 0) { const v = (y - pr.ly) / (dtMs / 1000); pr.vy = dtMs > 120 ? v : pr.vy * 0.5 + v * 0.5; pr.ly = y; pr.lt = t; }
    }
  }
  private uiUp(p: { x: number; y: number; sx: number; sy: number }) {
    const pr = this.uiPress!;
    this.uiPress = null;
    if (pr.scrolling) {
      // 📜 let go while moving: it glides on
      if (pr.scroll && performance.now() - pr.lt < 90 && Math.abs(pr.vy) > 120) this.uiFlung = { key: `${pr.hit.ev.key}:${pr.scroll.id}`, id: pr.scroll.id, hitKey: pr.hit.ev.key, v: -Math.max(-4000, Math.min(4000, pr.vy)) };
      return;
    }
    const x = pr.hit.screen ? p.sx : p.x, y = pr.hit.screen ? p.sy : p.y;
    const b = pr.lp.box, on = x >= b.x - 6 && x <= b.x + b.w + 6 && y >= b.y - 6 && y <= b.y + b.h + 6;
    if (!on) return;
    const n = pr.lp.node;
    if (n.kind === 'check') this.uiWrite(pr.hit, pr.lp, !widgetValue(n, pr.hit.ev, pr.lp.scope));
    if (n.kind === 'dropdown') this.uiOpen = `${pr.hit.ev.key}:${pr.lp.id}`;
    if (n.kind === 'button' && n.does) this.buttonJob(n.does);
    // 🗂 a tab: its page opens; 🌳 an upgrade: it's picked (its tree's variable) -- the piece's item is which
    if (n.kind === 'tabs') {
      const t = n.tabs?.[tabAt(pr.lp, x, y)];
      if (t) { this.vars.page = t.page; if (n.varName && n.varName !== 'page' && /^[A-Za-z_$][\w$]*$/.test(n.varName)) this.vars[n.varName] = t.page; this.uiQueue.push({ type: 'uiChange', name: pr.lp.src.name, inst: pr.hit.inst, scope: { ...pr.lp.scope, item: t.page } }); }
      return;
    }
    if (n.kind === 'tree') {
      const u = treeAt(pr.lp, this.treeItems(), x, y);
      if (u) { if (n.varName && /^[A-Za-z_$][\w$]*$/.test(n.varName)) this.vars[n.varName] = u; this.uiQueue.push({ type: 'uiChange', name: pr.lp.src.name, inst: pr.hit.inst, scope: { ...pr.lp.scope, item: u } }); if (this.listened().has(pr.lp.src.name)) this.uiQueue.push({ type: 'uiRelease', name: pr.lp.src.name, inst: pr.hit.inst, scope: { ...pr.lp.scope, item: u } }); }
      return;
    }
    if (this.listened().has(pr.lp.src.name)) this.uiQueue.push({ type: 'uiRelease', name: pr.lp.src.name, inst: pr.hit.inst, scope: pr.lp.scope });
  }
  /** ⏸ Paused by a 🔘 pause button (only the UI goes on). */
  private buttonPaused = false;
  /** (actions a 🔘 button was pressed for since the last frame) */
  private buttonActsIn = new Set<string>();
  /** 🔘 A button's job, tapped. */
  private buttonJob(d: NonNullable<UiNode['does']>) {
    const c = this.cam;
    switch (d.job) {
      case 'camTurn': c.turn = c.turn === 'node' ? 'north' : 'node'; this.message(c.turn === 'node' ? '🧭 Node up' : '🧭 North up', 1); break;
      case 'zoomIn': this.zoomTo(c.zoom * 1.25); break;
      case 'zoomOut': this.zoomTo(c.zoom / 1.25); break;
      case 'recentre': this.camera.recentre(); break;
      case 'nextRoom': this.buttonPaused = false; this.nextRoom(); break;
      case 'gotoRoom': if (d.name) { this.buttonPaused = false; this.gotoRoom(d.name); } break;
      case 'nextPlayer': this.controlStep(1); break;
      case 'pause': this.buttonPaused = !this.buttonPaused; this.message(this.buttonPaused ? '⏸ Paused' : '▶ Go', 1); break;
      case 'restart': this.buttonPaused = false; this.restart(); break;
      case 'mute': this.sound.muted = !this.sound.muted; this.message(this.sound.muted ? '🔇 Muted' : '🔊 Sound on', 1); break;
      default: break;
    }
  }
  /** Ring the UI events waiting (and ✊ "held" while a press lasts). */
  private runUiQueue() {
    const pr = this.uiPress;
    if (pr && !pr.scrolling && this.listened().has(pr.lp.src.name)) this.uiQueue.push({ type: 'uiHold', name: pr.lp.src.name, inst: pr.hit.inst, scope: pr.lp.scope });
    const q = this.uiQueue;
    this.uiQueue = [];
    for (const item of q) {
      this.uiItem = item.scope.item;
      this.uiIndex = typeof item.scope.index === 'number' ? item.scope.index : -1;
      const targets = item.inst ? [item.inst] : this.instances.slice();
      for (const inst of targets) {
        if (!inst.alive) continue;
        for (const ev of this.events.get(inst.obj.id) ?? []) if (ev.def.type === item.type && ev.def.param === item.name) this.run(ev, inst, null);
      }
    }
  }
  /**
   * 🖼 A piece of UI by its name, to show, hide or change: one of this copy's own (`self`), or the room's.
   *   game.ui('Pause menu').show()   game.ui('Health', self).set('colour', '#f00')   game.ui('Score').hide()
   */
  ui(name: string, self?: GameInstance | null) {
    const own = self?.obj.ui?.find((n) => n.name === name);
    const node = own ?? this.rooms[this.roomIndex]?.ui?.find((n) => n.name === name);
    const key = node ? (own && self ? `${self.id}:${node.id}` : node.id) : '';
    const game = this;
    return {
      /** Is it showing (as made, or shown / hidden since)? */
      get shown() { return node ? game.uiShownBy.get(key) ?? !node.hidden : false; },
      show() { if (node) game.uiShownBy.set(key, true); return this; },
      hide() { if (node) game.uiShownBy.set(key, false); return this; },
      toggle() { if (node) game.uiShownBy.set(key, !(game.uiShownBy.get(key) ?? !node.hidden)); return this; },
      /** Change a setting as it plays: 'text', 'colour', 'alpha' (0..1), 'x', 'y', 'w', 'h', 'image', 'size', 'value', 'max'… */
      set(setting: string, value: unknown) {
        if (!node) return this;
        const s = { ...(game.uiSetBy.get(key) ?? {}) } as any;
        if (setting === 'value' || setting === 'max') s[setting] = typeof value === 'number' ? String(value) : String(value);
        else if (setting === 'colour' || setting === 'color') { s.colour = value; s.fill = value; s.bar = { ...(node.bar ?? {}), ...(s.bar ?? {}), colour: value }; }
        else s[setting] = value;
        game.uiSetBy.set(key, s);
        return this;
      },
      /** Back to how it was made. */
      reset() { game.uiShownBy.delete(key); game.uiSetBy.delete(key); return this; },
    };
  }
  /** (the kinds of Draw event the game has, so a game with none spends nothing) */
  private drawers = new Set<string>();

  /** 🔲 A board: its own art, then its cells (open ones a soft tile, locked ones darker with a 🔒). */
  private drawBoard(ctx: CanvasRenderingContext2D, b: GameInstance) {
    const g = b.grid!, d = b.obj.grid!, k = g.cell, gap = g.gap;
    if (b.obj.sprite.shape !== 'rect' || !/^#?(0000|00000000)$|transparent/i.test(b.color)) drawSprite(ctx, b.obj.sprite, b.x, b.y, b.w, b.h, b.color, b.emoji, this.images);
    for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) {
      const st = g.stateAt(c, r);
      if (st === 'none') continue;
      const x = b.x + c * k + gap / 2, y = b.y + r * k + gap / 2, s = k - gap;
      ctx.fillStyle = st === 'open' ? d.open ?? 'rgba(235,220,200,0.85)' : d.locked ?? 'rgba(60,60,70,0.85)';
      roundRect(ctx, x, y, s, s, Math.min(10, s * 0.18));
      ctx.fill();
      if (st === 'locked') {
        ctx.font = `${Math.round(s * 0.4)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('🔒', x + s / 2, y + s / 2);
      }
    }
  }
  /** 🔲 A piece: each cell of its shape a tile in its colour, its art in the middle of them. */
  private drawPiece(ctx: CanvasRenderingContext2D, p: GameInstance, lifted = false) {
    const g = p.onGrid!, k = g.board.cell, gap = g.board.gap;
    const ox = p.x - gap / 2, oy = p.y - gap / 2, s = k - gap;
    const flashing = p.flashUntil > this.time && Math.floor(this.time * 20) % 2 === 0;
    ctx.save();
    if (lifted) { ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6; }
    ctx.fillStyle = flashing ? '#ffffff' : p.color;
    for (const c of g.shape.cells) { roundRect(ctx, ox + c.x * k + gap / 2, oy + c.y * k + gap / 2, s, s, Math.min(10, s * 0.18)); ctx.fill(); }
    ctx.restore();
    // its art (an emoji, a picture, a model's picture), fitted in the middle of its box
    const sp = p.obj.sprite;
    if (sp.shape !== 'rect' && sp.shape !== 'circle') {
      const size = Math.min(p.w, p.h) * 0.82;
      drawSprite(ctx, sp, p.x + (p.w - size) / 2, p.y + (p.h - size) / 2, size, size, p.color, p.emoji, this.images, p.angleUsed ? p.angle : 0, p.flipX, p.flipY);
    }
  }
  /** 🔲 The piece being dragged and where it would land: green it fits, gold onto a piece, red it can't. */
  private drawDrag(ctx: CanvasRenderingContext2D, screen: boolean) {
    const pr = this.press;
    if (!pr?.dragging || !pr.piece.alive || this.onScreen(pr.piece) !== screen) return;
    const a = this.dragAim, sh = pr.piece.onGrid?.shape;
    if (a && sh && a.board.grid) {
      const g = a.board.grid, k = g.cell;
      ctx.save();
      ctx.lineWidth = 3;
      ctx.strokeStyle = a.kind === 'ok' ? '#3ecf5a' : a.kind === 'onto' ? '#ffc83d' : '#ff5a4a';
      ctx.fillStyle = a.kind === 'ok' ? 'rgba(62,207,90,0.25)' : a.kind === 'onto' ? 'rgba(255,200,61,0.25)' : 'rgba(255,90,74,0.22)';
      for (const c of sh.cells) {
        const x = a.board.x + (a.col + c.x) * k + g.gap / 2, y = a.board.y + (a.row + c.y) * k + g.gap / 2;
        roundRect(ctx, x, y, k - g.gap, k - g.gap, Math.min(10, k * 0.18)); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 0.92;
    this.drawPiece(ctx, pr.piece, true);
    ctx.globalAlpha = 1;
  }

  /** 🗺 The room small in a corner: its tiles' colours, and each copy a dot (what the camera follows a bigger white one). */
  private drawMinimap(ctx: CanvasRenderingContext2D, corner: 'tl' | 'tr' | 'bl' | 'br') {
    const size = Math.min(150, this.viewW * 0.28, this.viewH * 0.4);
    const k = size / Math.max(this.width, this.height);
    const w = this.width * k, h = this.height * k;
    const x = corner === 'tl' || corner === 'bl' ? 8 : this.viewW - w - 8;
    const y = corner === 'tl' || corner === 'tr' ? (this.project.settings.showScore && corner === 'tl' ? 44 : 8) : this.viewH - h - 8;
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    ctx.fillStyle = this.rooms[this.roomIndex]?.background ?? this.project.settings.background; ctx.fillRect(x, y, w, h);
    const tiles = this.rooms[this.roomIndex]?.tiles;
    if (tiles) {
      const cell = tiles.size ?? 40;
      for (const [key, id] of Object.entries(tiles.cells ?? {})) {
        const def = this.tiles.get(id as string);
        if (!def) continue;
        const [cx, cy] = key.split(',').map(Number);
        ctx.fillStyle = def.color ?? (def.solid ? '#8a6a4a' : '#5a8a4a');
        ctx.fillRect(x + cx * cell * k, y + cy * cell * k, Math.max(1, cell * k), Math.max(1, cell * k));
      }
    }
    // each copy as its own little picture (an object may ask for a dot, or not to be shown: its 🗺 setting)
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    for (const i of this.instances) {
      if (!i.alive || !i.visible || this.onScreen(i)) continue;
      const how = i.obj.minimap ?? (i.obj.sprite.shape === 'none' ? 'hide' : 'icon');
      if (how === 'hide') continue;
      const me = i === this.cam.follow;
      if (how === 'icon') {
        // (its size on the map, but never too small to tell what it is, nor bigger than a fifth of the map)
        const s = Math.min(size / 5, Math.max(me ? 9 : 7, Math.max(i.w, i.h) * k));
        const sw = i.w >= i.h ? s : s * i.w / i.h, sh = i.h >= i.w ? s : s * i.h / i.w;
        drawSprite(ctx, i.obj.sprite, x + i.cx * k - sw / 2, y + i.cy * k - sh / 2, sw, sh, i.color, i.emoji, this.images, i.angleUsed ? i.angle - (i.artFacing) : 0, i.flipX, i.flipY);
        continue;
      }
      ctx.fillStyle = me ? '#fff' : i.color || '#ffcc66';
      const r = me ? 3 : 2;
      ctx.fillRect(x + i.cx * k - r, y + i.cy * k - r, r * 2, r * 2);
    }
    ctx.restore();
    // what the camera sees
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1;
    ctx.strokeRect(x + this.cam.x * k, y + this.cam.y * k, ((this.gameView.w || this.viewW) / this.cam.zoom) * k, ((this.gameView.h || this.viewH) / this.cam.zoom) * k);
    ctx.restore();
  }

  /** The HUD (score, your line, messages, the cover between rooms, a story, game over): on the screen, over the room. */
  /** 📌 Where the screen UI is laid out: the game's view, or the whole screen (settings.fit 'ui'). Screen pixels for the origin, game pixels for the size. */
  private uiWhole = false;
  private hudOX = 0;
  private hudOY = 0;
  private hudW = 0;
  private hudH = 0;
  /** (the game's own view, while the HUD is drawn on the whole screen) */
  private gameView = { w: 0, h: 0 };
  private drawHud(ctx: CanvasRenderingContext2D) {
    this.gameView = { w: this.viewW, h: this.viewH };
    if (!this.uiWhole) { this.drawHudIn(ctx); return; }
    // the whole screen: its top left the HUD's (0, 0), its size the HUD's own -- what's on it is laid out there
    ctx.save();
    ctx.translate(-this.offX / this.scale, -this.offY / this.scale);
    const vw = this.viewW, vh = this.viewH;
    this.viewW = this.hudW; this.viewH = this.hudH;
    try { this.drawHudIn(ctx); } finally { this.viewW = vw; this.viewH = vh; ctx.restore(); }
  }
  private drawHudIn(ctx: CanvasRenderingContext2D) {
    // 📌 what stays on the screen (buttons…), under the HUD's text
    // ✨ each with its look (self.look: drawn only) laid on the screen's own transform
    const screenAt = this.lookStart(ctx);
    for (const inst of this.tintPasses(this.instances)) {
      if (!inst.visible || !inst.alive || !this.onScreen(inst)) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, inst.alpha * this.lookOn(ctx, inst, screenAt)));
      if (inst.grid) { this.drawBoard(ctx, inst); continue; }
      if (inst.onGrid) { if (!inst.dragging) this.drawPiece(ctx, inst); continue; }
      const flashing = inst.flashUntil > this.time && Math.floor(this.time * 20) % 2 === 0;
      drawSprite(ctx, inst.obj.sprite, inst.x, inst.y, inst.w, inst.h, flashing ? '#ffffff' : inst.color, inst.emoji, this.images, inst.angleUsed ? inst.angle - (inst.artFacing) : 0, inst.flipX, inst.flipY);
    }
    this.lookOff(ctx, screenAt);
    ctx.globalAlpha = 1;
    this.drawDrag(ctx, true);
    // 🖌 Draw events (on the screen)
    this.runDraws(ctx, 'drawGui', null);
    // 🖼 the UI tool's, pinned to the screen
    this.drawScreenUi(ctx);
    // 🪙 coins flying to their counter, ➕ number pops
    this.drawJuice(ctx);
    // 🗺 the minimap
    if (this.project.settings.minimap) this.drawMinimap(ctx, this.project.settings.minimap);
    // 📱 the built-in HUD keeps clear of a phone's status bar, notch and home bar (game.safe), as UI pinned to the screen
    // does -- held upright on an iPhone the score and game.hud were under the status bar (Joshua, 2026-12-03)
    const sf = this.safeEdges();
    // ❤️ lives and health, under the score (🖥 none on a title screen, or where the room says so)
    const st = this.project.settings;
    const hudOn = this.hudHere();
    let hy = sf.t + (st.showScore && hudOn ? 44 : 8);
    if (st.lives !== undefined && hudOn) {
      ctx.font = '18px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const shown = Math.min(this._lives, 10);
      ctx.fillText('❤️'.repeat(shown) + (this._lives > 10 ? ` ×${this._lives}` : '') || '🖤', sf.l + 10, hy + 12);
      hy += 28;
    }
    if (st.showHealth && hudOn) {
      const share = this._health / this.healthMax;
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(sf.l + 8, hy, 130, 14);
      ctx.fillStyle = share > 0.5 ? '#3ecf5a' : share > 0.25 ? '#f0c040' : '#ff5a4a';
      ctx.fillRect(sf.l + 10, hy + 2, 126 * share, 10);
    }
    // ⏱ frames a second
    if (st.showFps) {
      ctx.font = 'bold 12px ui-monospace, Menlo, monospace'; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
      const t = `${Math.round(this.frames.now)} fps · avg ${Math.round(this.frames.average)} · low ${Math.round(this.frames.low)}${this.frames.quality === 'low' ? ' · ⏬' : ''}`;
      const w = ctx.measureText(t).width + 10;
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(this.viewW - sf.r - w - 6, this.viewH - sf.b - 24, w, 18);
      // (green at the game's own most: 30 is good in a game kept to 30)
      const most = st.fpsCap ?? 60;
      ctx.fillStyle = this.frames.now >= most - 5 ? '#9dffb0' : this.frames.now >= most / 2 ? '#ffd76a' : '#ff8a80';
      ctx.fillText(t, this.viewW - sf.r - 11, this.viewH - sf.b - 8);
    }
    // HUD
    if (this.project.settings.showScore && hudOn) {
      // (one box, as wide as what it says: a fixed 130 px one under it was darker, and "Score: 0 🏆 Best: 0" looked
      // as if it ran out of its box -- found playtesting)
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const label = `${this.project.settings.scoreLabel || 'Score'}: ${Math.floor(this.score)}${this.project.settings.bestScore ? `   🏆 Best: ${this.best}` : ''}`;
      ctx.font = 'bold 18px system-ui, sans-serif';
      const bw = Math.max(130, ctx.measureText(label).width + 20);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(sf.l + 8, sf.t + 8, bw, 30);
      ctx.fillStyle = '#fff';
      ctx.fillText(label, sf.l + 16, sf.t + 23);
    }
    // 🎯 the goal (🏁 Win & lose), at the top -- under game.hud when there's one
    const goal = this.overText === null && hudOn ? this.goalText() : '';
    if (goal) {
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const gw = ctx.measureText(goal).width + 24, gy = sf.t + (this.hud ? 42 : 8);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(this.viewW / 2 - gw / 2, gy, gw, 26);
      ctx.fillStyle = '#fff';
      ctx.fillText(goal, this.viewW / 2, gy + 13);
    }
    // game.hud: a line of your own at the top (e.g. "Wave 3 / 10 · Base ❤️ 5")
    if (this.hud) {
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const tw = ctx.measureText(this.hud).width + 24;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(this.viewW / 2 - tw / 2, sf.t + 8, tw, 30);
      ctx.fillStyle = '#fff';
      ctx.fillText(this.hud, this.viewW / 2, sf.t + 23);
    }

    // Messages
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    this.messages.forEach((m, i) => {
      ctx.font = 'bold 28px system-ui, sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      const y = this.viewH / 2 - 40 + i * 36;
      ctx.strokeText(m.text, this.viewW / 2, y);
      ctx.fillStyle = '#fff';
      ctx.fillText(m.text, this.viewW / 2, y);
    });

    // 🚪 the fade between rooms
    if (this.going && this.going.t >= 0 && !this.snapKind(this.going.tr.kind)) this.drawCover(ctx);

    // 💬 the story box
    this.drawStory(ctx);
    if (this.debug) this.drawDebugText(ctx);

    // 🏁 the end screen (won or lost)
    if (this.overText !== null) this.drawEnd(ctx);
  }

  /** 🏁 The end screen: the game dimmed, a card with its words (⭐ stars, the score, the time) and its buttons. */
  /** 🏁 What the end screen offers, first what Enter / Space does: on, this room again (from where it started), or the whole game again. */
  endActs(): { act: 'next' | 'retry' | 'restart'; label: string }[] {
    const e = this.ended, won = e?.how === 'won', later = this.roomIndex > 0;
    return won && e?.next ? [{ act: 'next', label: '▶ Next level' }, { act: 'retry', label: '↺ Play it again' }]
      : won ? [{ act: 'restart', label: '↺ Play again' }, ...(later ? [{ act: 'retry' as const, label: '🚪 This level again' }] : [])]
        : later ? [{ act: 'retry', label: '↺ Try again' }, { act: 'restart', label: '⏮ Start over' }]
          : [{ act: 'restart', label: '↺ Play again' }];
  }
  private drawEnd(ctx: CanvasRenderingContext2D) {
    const W = this.viewW, H = this.viewH, e = this.ended, won = e?.how === 'won';
    const acts = this.endActs();
    // (sized to the screen: a small game's screen gets a smaller card)
    const k = Math.max(0.55, Math.min(1, (W - 24) / 440, (H - 24) / 280));
    const stars = won && !!e && e.stars > 0;
    const cw = Math.min(W - 24, 440 * k), ch = (stars ? 250 : 204) * k;
    const cx = W / 2, x0 = cx - cw / 2, y0 = Math.max(8, H / 2 - ch / 2);
    const box = (x: number, y: number, w: number, h: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    };
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, W, H);
    box(x0, y0, cw, ch, 16 * k);
    ctx.fillStyle = 'rgba(22,27,40,0.96)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = !e ? '#8a94a8' : won ? '#ffd54a' : '#ff6b6b';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // its words, made smaller if they're wider than the card
    let y = y0 + 42 * k;
    let size = Math.round(30 * k);
    ctx.font = `bold ${size}px system-ui, sans-serif`;
    while (size > 14 && ctx.measureText(this.overText ?? '').width > cw - 32 * k) { size -= 2; ctx.font = `bold ${size}px system-ui, sans-serif`; }
    ctx.fillStyle = '#ffffff';
    ctx.fillText(this.overText ?? '', cx, y);
    // ⭐ its stars (the ones not got, faint)
    if (stars && e) {
      y += 48 * k;
      ctx.font = `${Math.round(34 * k)}px system-ui, sans-serif`;
      for (let i = 0; i < 3; i++) { ctx.globalAlpha = i < e.stars ? 1 : 0.22; ctx.fillText('⭐', cx + (i - 1) * 44 * k, y); }
      ctx.globalAlpha = 1;
    }
    // the score, the time, the best
    y += 40 * k;
    const t = Math.round(e?.seconds ?? 0);
    const info = [
      // (no "Score: 0" on a game that doesn't show a score: a racer's)
      this.project.settings.showScore === false && !this.score ? '' : `${this.project.settings.scoreLabel || 'Score'}: ${Math.floor(this.score)}`,
      e ? `⏱ ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : '',
      stars && e && e.best > e.stars ? `best ${'⭐'.repeat(e.best)}` : '',
      this.project.settings.bestScore ? `🏆 Best: ${this.best}` : '',
    ].filter(Boolean).join('  ·  ');
    ctx.font = `${Math.round(17 * k)}px system-ui, sans-serif`;
    ctx.fillStyle = '#c9d1e0';
    ctx.fillText(info, cx, y);
    // its buttons: the first is what Enter / Space does
    const bh = 46 * k, gap = 12 * k, pad = 20 * k;
    const bw = (cw - 2 * pad - gap * (acts.length - 1)) / acts.length;
    const by = y0 + ch - pad - bh;
    this.endButtons = acts.map((a, i) => ({ ...a, x: x0 + pad + i * (bw + gap), y: by, w: bw, h: bh }));
    for (const [i, b] of this.endButtons.entries()) {
      box(b.x, b.y, b.w, b.h, 12 * k);
      ctx.fillStyle = i === 0 ? '#3d7eff' : 'rgba(255,255,255,0.12)';
      ctx.fill();
      let fs = Math.round(17 * k);
      ctx.font = `bold ${fs}px system-ui, sans-serif`;
      while (fs > 11 && ctx.measureText(b.label).width > b.w - 16 * k) { fs -= 1; ctx.font = `bold ${fs}px system-ui, sans-serif`; }
      ctx.fillStyle = '#ffffff';
      ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
    }
    ctx.restore();
  }

  /** On the screen's own pixels: the joystick, and the old room going away. */
  private drawScreen(ctx: CanvasRenderingContext2D, dpr: number, ch: number) {
    // On-screen joysticks (drawn in screen space, not game space): the left one, and the right one if it's used
    const pad = (s: { ox: number; oy: number } | null, homeX: number, homeY: number, j: { x: number; y: number }, reach = 40) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const baseX = s ? s.ox : homeX;
      const baseY = s ? s.oy : homeY;
      ctx.globalAlpha = s ? 0.5 : 0.22;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(baseX, baseY, reach + 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = s ? 0.85 : 0.4;
      ctx.beginPath();
      ctx.arc(baseX + j.x * reach, baseY + j.y * reach, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    };
    const cw = this.canvas.getBoundingClientRect().width;
    // (🎮 a controller in play: the on-screen sticks step aside)
    if (this.leftStickHere && !this.padActive) {
      // 🧍 a person walked by Human controls: Galaxy Defenders' MOVE stick -- twice the reach, its five rings (how far
      // it's pushed sets the pace) and the pace it's at over it
      const hm = this.humanStick(), reach = this.leftReach(), home = reach + 40;
      pad(this.stickL, home, ch - home, this.joyIn, reach);
      if (hm) this.drawPaceRings(ctx, dpr, this.stickL ? this.stickL.ox : home, this.stickL ? this.stickL.oy : ch - home, !!this.stickL, hm, reach);
    }
    if (this.joystickHere && this.rightStickHere && !this.padActive) pad(this.stickR, cw - 80, ch - 80, this.joy2In);
    // 🎬 the old room going away, over everything
    this.drawSnap(ctx);
  }

  /** 🧍 The MOVE stick's five rings round its middle (each a fifth of its push: the knob's 40 px), the ring it's in
   *  lit, and the pace over it (Galaxy Defenders' MOVE stick; body/pace.ts PACE_TUNING.ringsFrom). */
  /** 🧍 The person the MOVE stick walks with 🧍 Human controls (the one the player controls first), or null. */
  private humanStick(): HumanMove | null {
    return this.controlled?.humanDriving ?? this.instances.find((i) => i.alive && i.humanDriving)?.humanDriving ?? null;
  }
  /** 🕹 How far out the left stick's full push is (CSS px): 40, or 80 for a person walked by 🧍 Human controls. */
  private leftReach(): number { return this.humanStick() ? 80 : 40; }
  private drawPaceRings(ctx: CanvasRenderingContext2D, dpr: number, x: number, y: number, held: boolean, hm: HumanMove, reach: number) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 1.5;
    for (let r = 1; r <= 4; r++) {
      ctx.globalAlpha = (held ? 0.35 : 0.18) + (hm.ring === r ? 0.35 : 0);
      ctx.strokeStyle = hm.ring === r ? '#ffd76a' : '#fff';
      ctx.beginPath();
      ctx.arc(x, y, PACE_TUNING.ringsFrom[r - 1] * reach, 0, Math.PI * 2);
      ctx.stroke();
    }
    const word = hm.paceName;
    if (word) {
      ctx.globalAlpha = 0.9;
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.strokeText(word.toUpperCase(), x, y - reach - 16);
      ctx.fillStyle = word === 'Winded' ? '#ff9a7a' : '#fff';
      ctx.fillText(word.toUpperCase(), x, y - reach - 16);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * 🎬 The cover between rooms, in game space: 0 = none of it, 1 = all covered. FADE: its colour over all; WIPE: a
   * panel sweeping across (in its direction, on out across the other side); IRIS: a circle closing in on the middle and
   * opening again; CUT: straight across.
   */
  private drawCover(ctx: CanvasRenderingContext2D) {
    const g = this.going!, tr = g.tr, W = this.viewW, H = this.viewH;
    const p = g.phase === 'hold' ? 1 : g.phase === 'out' ? Math.min(1, g.t / tr.seconds) : Math.max(0, 1 - g.t / tr.seconds);
    const e = p * p * (3 - 2 * p); // (eased)
    // ⏳ a loading screen: its colour over the whole screen (the bars too), then its picture, words and progress
    if (g.load) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = e; ctx.fillStyle = g.load.cfg.background;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.restore();
      drawLoadingScreen(ctx, W, H, g.load.cfg, {
        progress: g.phase === 'in' ? 1 : g.load.shown, time: g.load.clock, alpha: e, stats: this.loadingStats(g),
        imageOf: (name) => { const a = this.project.assets.find((x) => x.name === name && x.mime.startsWith('image/')); const im = a ? this.images.get(a.id) : null; return im && im.complete && im.naturalWidth ? im : null; },
      });
      return;
    }
    ctx.fillStyle = tr.colour;
    if (tr.kind === 'wipe') {
      // out: the panel comes in from the start side; in: it goes on out across the far side
      const leaving = g.phase === 'in';
      if (tr.dir === 'left' || tr.dir === 'right') {
        const w = W * e, fromRight = (tr.dir === 'left') !== leaving;
        ctx.fillRect(fromRight ? W - w : 0, 0, w, H);
      } else {
        const h = H * e, fromBottom = (tr.dir === 'up') !== leaving;
        ctx.fillRect(0, fromBottom ? H - h : 0, W, h);
      }
    } else if (tr.kind === 'iris') {
      const R = Math.hypot(W, H) / 2, r = R * (1 - e);
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.arc(W / 2, H / 2, Math.max(0, r), 0, Math.PI * 2, true);
      ctx.fill('evenodd');
    } else {
      ctx.globalAlpha = tr.kind === 'cut' ? (p > 0.5 ? 1 : 0) : e;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }
  /** The old room's picture, as it was last drawn (slide, zoom, crossfade go away from it). */
  private takeSnap() {
    const c = document.createElement('canvas');
    c.width = this.canvas.width; c.height = this.canvas.height;
    try { c.getContext('2d')!.drawImage(this.canvas, 0, 0); this.snap = c; } catch { this.snap = null; }
  }
  /** SLIDE: the old room slides off the way it goes; ZOOM: it grows and fades; CROSSFADE: it fades into the new. */
  private drawSnap(ctx: CanvasRenderingContext2D) {
    const g = this.going, snap = this.snap;
    if (!g || !snap || !this.snapKind(g.tr.kind)) return;
    const p = g.phase === 'in' ? Math.min(1, g.t / g.tr.seconds) : 0;
    const e = p * p * (3 - 2 * p);
    const cw = this.canvas.width, ch = this.canvas.height;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (g.tr.kind === 'slide') {
      const dx = g.tr.dir === 'left' ? -cw * e : g.tr.dir === 'right' ? cw * e : 0;
      const dy = g.tr.dir === 'up' ? -ch * e : g.tr.dir === 'down' ? ch * e : 0;
      ctx.drawImage(snap, dx, dy);
    } else if (g.tr.kind === 'zoom') {
      const k = 1 + e * 1.5;
      ctx.globalAlpha = 1 - e;
      ctx.drawImage(snap, (cw - cw * k) / 2, (ch - ch * k) / 2, cw * k, ch * k);
    } else {
      ctx.globalAlpha = 1 - e;
      ctx.drawImage(snap, 0, 0);
    }
    ctx.restore();
  }

  /** 👉 A swipe (or an arrow key): rings "When swiped …" next frame. */
  private swipeTo(dir: string) { this.swiped = dir; this.swipe = dir; }

  /** Arrow keys / WASD also drive game.joy (handy on a laptop or iPad keyboard). */
  /**
   * 🎮 A CONTROLLER (Xbox, PlayStation, Switch… over Bluetooth or USB: the browser's standard layout). Its buttons
   * are keys named 'Pad A', 'Pad B', 'Pad X', 'Pad Y', 'Pad LB', 'Pad RB', 'Pad LT', 'Pad RT', 'Pad Back',
   * 'Pad Start', 'Pad LS', 'Pad RS', 'Pad Up', 'Pad Down', 'Pad Left', 'Pad Right' -- so actions, key events and
   * game.keyHeld('Pad A') take them. Its sticks are the left and right joysticks (its d-pad the left one too).
   */
  private readPad() {
    let pads: (Gamepad | null)[] = [];
    try { pads = navigator.getGamepads ? [...navigator.getGamepads()] : []; } catch { /* (not allowed here) */ }
    const pad = pads.find((p) => p && p.connected) ?? null;
    if (!pad) { this.padStick = null; this.padStick2 = null; return; }
    pad.buttons.forEach((b, i) => {
      const name = PAD_BUTTONS[i];
      if (!name) return;
      const key = `Pad ${name}`, down = b.pressed || b.value > 0.5;
      if (down && !this.keys.has(key)) { this.keys.add(key); this.pressedIn.add(key); this.padUsed = this.time; }
      else if (!down && this.keys.has(key)) { this.keys.delete(key); this.releasedIn.add(key); }
    });
    // (a stick inside its dead zone is at rest: a worn stick drifts a little)
    const dz = (x: number, y: number) => { const m = Math.hypot(x, y); return m < 0.2 ? null : { x: x * Math.min(1, m) / m, y: y * Math.min(1, m) / m }; };
    const ax = pad.axes;
    this.padStick = dz(ax[0] ?? 0, ax[1] ?? 0);
    this.padStick2 = dz(ax[2] ?? 0, ax[3] ?? 0);
    if (this.padStick || this.padStick2) this.padUsed = this.time;
  }
  private padStick: { x: number; y: number } | null = null;
  private padStick2: { x: number; y: number } | null = null;
  /** (when a controller was last used: the on-screen joysticks step aside while one is in play) */
  private padUsed = -Infinity;
  /** 🎮 Is a controller being played with (used in the last 20 seconds)? */
  get padActive() { return this.time - this.padUsed < 20; }
  private readKeys() {
    this.readPad();
    const k = this.keys;
    // (the right stick: I J K L)
    // (a stick held by a thumb is the thumb's; one kept where it was let go stays, until a key or a controller moves it)
    if (!this.stickR && !this.stickHeld('right')) {
      const x = (k.has('l') ? 1 : 0) - (k.has('j') ? 1 : 0), y = (k.has('k') ? 1 : 0) - (k.has('i') ? 1 : 0), p = this.padStick2;
      if (x || y || p || !this.stickKept.has('right')) { this.stickKept.delete('right'); this.joy2In.x = p ? p.x : x; this.joy2In.y = p ? p.y : y; }
    }
    if (this.stickL || this.stickHeld('left')) return;
    const x = (k.has('ArrowRight') || k.has('d') || k.has('Pad Right') ? 1 : 0) - (k.has('ArrowLeft') || k.has('a') || k.has('Pad Left') ? 1 : 0);
    const y = (k.has('ArrowDown') || k.has('s') || k.has('Pad Down') ? 1 : 0) - (k.has('ArrowUp') || k.has('w') || k.has('Pad Up') ? 1 : 0);
    if (!x && !y && !this.padStick && this.stickKept.has('left')) return;
    this.stickKept.delete('left');
    this.joyIn.x = x;
    this.joyIn.y = y;
    if (this.padStick) { this.joyIn.x = this.padStick.x; this.joyIn.y = this.padStick.y; }
  }

  private toGame(clientX: number, clientY: number) {
    const r = this.canvas.getBoundingClientRect();
    // (the screen, then the camera: a point in the room)
    const gx = (clientX - r.left - this.offX) / this.scale, gy = (clientY - r.top - this.offY) / this.scale;
    // (on the screen UI's own frame: the whole screen, with fit 'ui')
    const sx = (clientX - r.left - this.hudOX) / this.scale, sy = (clientY - r.top - this.hudOY) / this.scale;
    // 🎬 in 3D: where it points on the floor
    if (this.is3d && this.s3d) {
      const p = this.s3d.pick(clientX - r.left, clientY - r.top, r.width, r.height);
      if (p) return { x: p.x, y: p.y, sx, sy };
    }
    // (the camera turned: back through its turn, about the middle of the view)
    const vw = this.viewW / this.cam.zoom, vh = this.viewH / this.cam.zoom;
    const w = this.toRoomWay(gx / this.cam.zoom - vw / 2, gy / this.cam.zoom - vh / 2);
    return { x: this.cam.x + vw / 2 + w.x, y: this.cam.y + vh / 2 + w.y, sx, sy };
  }

  private bindInput() {
    const c = this.canvas;
    c.style.touchAction = 'none'; // stop iOS from scrolling/zooming while playing

    const down = (e: PointerEvent) => {
      e.preventDefault();
      // iOS only allows sound after a tap, so create the audio here.
      this.sound.wake();
      const r = c.getBoundingClientRect();
      const localX = e.clientX - r.left;
      // 🏁 the end screen (won / lost) is drawn over everything, and takes the touch before anything under it: its left
      // button sat on the platformer's joystick, which took the press -- "▶ Next level" did nothing (found playtesting)
      if (this.overText !== null && !this.stopped) { this.tapped = this.toGame(e.clientX, e.clientY); this.tapDownIn = true; return; }
      // 🖼 the UI first: a button, a slider, a scroll box... (then nothing else gets this touch)
      if (!this.stopped && !this.asking && this.uiHits.length) {
        const q = this.toGame(e.clientX, e.clientY);
        if (this.uiDown(q)) { this.uiTouch = e.pointerId; this.pointer = { x: q.x, y: q.y, down: true }; return; }
      }
      // 🕹 a joystick piece (placed in the UI)
      if (!this.stopped && this.stickPieces.length) {
        const q = this.toGame(e.clientX, e.clientY);
        if (this.stickDown(e.pointerId, q.sx, q.sy)) return;
      }
      // 📌 on a node pinned to the screen that listens for touches (a card to drag, a button of its own; a piece on a board
      // pinned there): the touch is that node's, never the joystick's under it
      const onPinned = !this.stopped && !this.asking && (this.leftStickHere || this.rightStickHere) && (() => {
        const q = this.toGame(e.clientX, e.clientY), t = this.touchTarget(q.x, q.y, q.sx, q.sy);
        if (t && this.onScreen(t)) return true;
        const pc = this.pieceUnder(q);
        return !!pc && this.onScreen(pc);
      })();
      // Left 40% of the screen = joystick (if the game uses one)
      if (!onPinned && this.leftStickHere && !this.stickL && localX < r.width * 0.4) {
        this.stickL = { id: e.pointerId, ox: localX, oy: e.clientY - r.top, x: 0, y: 0 };
        return;
      }
      // …and the right 40% = the right joystick (if one is used)
      if (!onPinned && this.joystickHere && this.rightStickHere && !this.stickR && localX > r.width * 0.6) {
        this.stickR = { id: e.pointerId, ox: localX, oy: e.clientY - r.top, x: 0, y: 0 };
        return;
      }
      // 🤏 a second finger on the game: a pinch / a look round (if the camera lets the player)
      this.freeTouch.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.gestureStart()) return;
      const p = this.toGame(e.clientX, e.clientY);
      this.pointer = { x: p.x, y: p.y, down: true };
      this.pointerScreen = { x: p.sx, y: p.sy };
      const onNode = this.fingerDown(e.pointerId, p.x, p.y, e.clientX, e.clientY);
      // (a touch on a node that listens for it is that node's: not the screen's tap or swipe too, unless the game says so)
      const mine = !!onNode && this.touchSet.consume;
      this.swipeFrom = mine ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
      // 🔲 on a grid piece: a press (a tap if it isn't moved, a drag if it is)
      const piece = this.stopped || this.asking ? null : this.pieceUnder(p);
      if (piece) {
        const scr = this.onScreen(piece);
        this.press = { piece, sx: p.sx, sy: p.sy, gx: (scr ? p.sx : p.x) - piece.x, gy: (scr ? p.sy : p.y) - piece.y, screen: scr, dragging: false };
        return;
      }
      this.tapped = mine ? { ...p, consumed: true } : p; this.tapDownIn = true;
      // 🔲 a board's cell tapped
      for (const b of this.instances) {
        if (!b.alive || !b.grid || !this.hasEvent(b, 'cellTapped')) continue;
        const scr = this.onScreen(b), c = b.grid.cellUnder(scr ? p.sx : p.x, scr ? p.sy : p.y, b.x, b.y);
        if (c) { this.cellTaps.push({ board: b, ...c }); break; }
      }
    };
    const move = (e: PointerEvent) => {
      if (this.uiPress && e.pointerId === this.uiTouch) { this.uiMove(this.toGame(e.clientX, e.clientY)); return; }
      const st = this.stickTouch.get(e.pointerId);
      if (st) { const q = this.toGame(e.clientX, e.clientY); this.stickTo(st, q.sx, q.sy); return; }
      const ft = this.freeTouch.get(e.pointerId);
      // (👆 one finger dragged across the game -- not on a node it holds, not half a pinch: a look round, game.lookDrag)
      if (ft && !this.gesture && this.freeTouch.size === 1 && !this.fingers.get(e.pointerId)?.inst) { this.dragAcc.x += e.clientX - ft.x; this.dragAcc.y += e.clientY - ft.y; }
      if (ft) { ft.x = e.clientX; ft.y = e.clientY; }
      if (this.gesture) { if (ft) this.gestureMove(); return; }
      if (this.gestureLeft.has(e.pointerId)) return;
      if (this.fingers.has(e.pointerId)) this.fingerMove(e.pointerId, e.clientX, e.clientY);
      // (a mouse over the game, no button down: where it is, for "finger comes onto / goes off it")
      if (e.pointerType === 'mouse' && !this.pointer.down) { const q = this.toGame(e.clientX, e.clientY); this.pointer.x = q.x; this.pointer.y = q.y; this.pointerScreen = { x: q.sx, y: q.sy }; this.pointerHover = true; }
      if (this.stickR && e.pointerId === this.stickR.id) {
        const r = c.getBoundingClientRect();
        let dx = (e.clientX - r.left - this.stickR.ox) / 40;
        let dy = (e.clientY - r.top - this.stickR.oy) / 40;
        const len = Math.hypot(dx, dy);
        if (len > 1) { dx /= len; dy /= len; }
        this.joy2In.x = dx;
        this.joy2In.y = dy;
        return;
      }
      if (this.stickL && e.pointerId === this.stickL.id) {
        const r = c.getBoundingClientRect();
        // (its full push: 40 px out -- 80 for a person walked by 🧍 Human controls, so its five rings have room)
        const reach = this.leftReach();
        let dx = (e.clientX - r.left - this.stickL.ox) / reach;
        let dy = (e.clientY - r.top - this.stickL.oy) / reach;
        const len = Math.hypot(dx, dy);
        if (len > 1) { dx /= len; dy /= len; }
        this.joyIn.x = dx;
        this.joyIn.y = dy;
        return;
      }
      if (this.pointer.down) {
        const p = this.toGame(e.clientX, e.clientY);
        this.pointer.x = p.x;
        this.pointer.y = p.y;
        this.pointerScreen = { x: p.sx, y: p.sy };
        // 🔲 a press moved past a finger's slop: the piece is lifted
        const pr = this.press;
        if (pr && !pr.dragging && Math.hypot(p.sx - pr.sx, p.sy - pr.sy) > 8 / Math.max(0.2, this.scale) && pr.piece.alive && pr.piece.onGrid) {
          pr.dragging = true;
          pr.piece.dragging = true;
          this.home.set(pr.piece, { board: pr.piece.onGrid.board, col: pr.piece.onGrid.col, row: pr.piece.onGrid.row });
          this.gridQueue.push({ kind: 'pick', piece: pr.piece, x: p.x, y: p.y });
        }
      }
    };
    const up = (e: PointerEvent) => {
      if (this.uiTouch === e.pointerId) { this.uiTouch = -1; this.pointer.down = false; if (this.uiPress) this.uiUp(this.toGame(e.clientX, e.clientY)); return; }
      if (this.stickUp(e.pointerId)) return;
      if (this.gestureEnd(e.pointerId)) return;
      if (this.gestureLeft.delete(e.pointerId)) return;
      this.fingerUp(e.pointerId);
      if (this.stickL && e.pointerId === this.stickL.id) {
        this.stickL = null;
        this.joyIn.x = 0;
        this.joyIn.y = 0;
        return;
      }
      if (this.stickR && e.pointerId === this.stickR.id) {
        this.stickR = null;
        this.joy2In.x = 0;
        this.joy2In.y = 0;
        return;
      }
      this.pointer.down = false;
      // 👉 a quick, long enough move from where it went down: a swipe (the way it went most)
      const sf = this.swipeFrom;
      this.swipeFrom = null;
      if (sf && sf.id === e.pointerId && !this.press?.dragging) {
        const dx = e.clientX - sf.x, dy = e.clientY - sf.y;
        if (Math.hypot(dx, dy) >= 30 && performance.now() - sf.t < 700) this.swipeTo(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
      }
      // 🔲 a press let go: a drag lands, an unmoved press is a tap (a turn, with "tap to turn")
      const pr = this.press;
      this.press = null;
      if (pr) {
        const p = this.toGame(e.clientX, e.clientY);
        if (pr.dragging) this.gridQueue.push({ kind: 'drop', piece: pr.piece, x: p.x, y: p.y });
        else {
          this.tapped = p;
          if ((pr.piece.onGrid?.board.owner as GameInstance | undefined)?.obj.grid?.tapTurn) this.turnPiece(pr.piece, 1);
        }
      }
    };
    // 📱 LET GO OF EVERYTHING HELD: a touch the phone took away (a call, the app switcher, a notification), the
    // window losing focus, the game going to the background. Nothing is left pressed: the joystick centres, a held
    // button stops ("held" no longer rings, and no "tapped" is made up), arrow keys are released, a dragged piece lands.
    const letGo = () => {
      if (this.uiPress) { this.uiPress = null; }
      this.uiTouch = -1;
      if (this.stickL) { this.stickL = null; this.joyIn.x = 0; this.joyIn.y = 0; }
      this.stickR = null; this.joy2In.x = 0; this.joy2In.y = 0;
      this.stickTouch.clear(); this.stickKept.clear();
      this.freeTouch.clear(); this.gesture = null; this.gestureLeft.clear();
      // (the app lost focus: every touch cancelled)
      this.fingersCancel(); this.drag.active = false; this.twoFingers.active = false;
      for (const j of this.stickIn.values()) { j.x = 0; j.y = 0; }
      this.keys.clear();
      this.joyIn.x = 0; this.joyIn.y = 0;
      const pr = this.press;
      this.press = null;
      if (pr?.dragging) this.gridQueue.push({ kind: 'drop', piece: pr.piece, x: this.pointer.x, y: this.pointer.y });
      this.pointer.down = false;
    };
    const cancel = (e: PointerEvent) => {
      if (e.pointerId === this.uiTouch || this.stickTouch.has(e.pointerId) || e.pointerId === this.stickL?.id || e.pointerId === this.stickR?.id || this.pointer.down) letGo();
    };
    const hidden = () => { if (document.hidden) letGo(); };
    // (no text selection, copy menu, magnifier or picture drag while a control is held: iOS)
    const noMenu = (e: Event) => e.preventDefault();
    const KEY_SWIPE: Record<string, string> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' };
    // (typing in a box -- the editor's search, an "Ask" question -- isn't the game's)
    const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement | null; return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); };
    const kd = (e: KeyboardEvent) => {
      if (typing(e)) return;
      // (an arrow key or WASD, newly pressed: a swipe that way)
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (!e.repeat && KEY_SWIPE[k] && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) this.swipeTo(KEY_SWIPE[k]);
      if (!e.repeat) this.pressedIn.add(k);
      // (Space and the arrows don't scroll the page under a game)
      if (k === ' ' || k.startsWith('Arrow')) e.preventDefault();
      this.sound.wake(); this.keys.add(k); };
    const ku = (e: KeyboardEvent) => {
      if (typing(e)) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      this.keys.delete(k); this.releasedIn.add(k);
    };

    c.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', letGo);
    window.addEventListener('pagehide', letGo);
    document.addEventListener('visibilitychange', hidden);
    const leave = () => { this.pointerHover = false; };
    c.addEventListener('pointerleave', leave);
    this.cleanup.push(() => c.removeEventListener('pointerleave', leave));
    c.addEventListener('contextmenu', noMenu);
    c.addEventListener('selectstart', noMenu);
    c.addEventListener('dragstart', noMenu);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    this.cleanup.push(() => {
      c.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', letGo);
      window.removeEventListener('pagehide', letGo);
      document.removeEventListener('visibilitychange', hidden);
      c.removeEventListener('contextmenu', noMenu);
      c.removeEventListener('selectstart', noMenu);
      c.removeEventListener('dragstart', noMenu);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    });
  }
}

/** Draws one sprite. Shared by the game AND the editor's scene view, so they look the same. */
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  sprite: ObjectDef['sprite'],
  x: number, y: number, w: number, h: number,
  color: string,
  emoji: string,
  images: Map<string, HTMLImageElement>,
  angle = 0,
  flipX = false,
  flipY = false,
  /** For sheet sprites: which frame (column) and row to draw. */
  frame?: { row: number; col: number },
) {
  // Rotate (degrees, counter-clockwise like GameMaker) and/or mirror around the sprite's center.
  if (angle % 360 || flipX || flipY) {
    ctx.save();
    // 📍 turned and mirrored round its pivot (points.ts) -- its middle when it has none, as always
    turnArt(ctx, sprite, x, y, w, h, angle, flipX, flipY);
    drawSprite(ctx, sprite, x, y, w, h, color, emoji, images, 0, false, false, frame);
    ctx.restore();
    return;
  }
  // 👻 nothing to draw (a controller)
  if (sprite.shape === 'none') return;
  if (sprite.shape === 'model') {
    // (the editor: its still picture; the game draws live models itself)
    const img = sprite.model?.thumb ? images.get(sprite.model.thumb) : undefined;
    if (img && img.complete && img.naturalWidth) { ctx.drawImage(img, x, y, w, h); return; }
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(x, y, w, h);
    return;
  }
  if (sprite.shape === 'sheet' && sprite.sheet && sprite.assetId) {
    const img = images.get(sprite.assetId);
    const sh = sprite.sheet;
    if (img && img.complete && img.naturalWidth) {
      const row = Math.max(0, Math.min(sh.rows - 1, frame?.row ?? 0));
      const col = Math.max(0, Math.min(sh.cols - 1, frame?.col ?? 0));
      ctx.drawImage(img, col * sh.frameW, row * sh.frameH, sh.frameW, sh.frameH, x, y, w, h);
      return;
    }
  }
  if (emoji || sprite.shape === 'emoji') {
    const text = emoji || sprite.emoji || '❓';
    ctx.fillStyle = '#ffffff'; // (opaque: emoji take the fill's see-through-ness)
    ctx.font = `${Math.min(w, h) * 0.9}px system-ui, "Apple Color Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w / 2, y + h / 2 + h * 0.05);
    return;
  }
  if (sprite.shape === 'image' && sprite.assetId) {
    const img = images.get(sprite.assetId);
    if (img && img.complete && img.naturalWidth) { ctx.drawImage(img, x, y, w, h); return; }
  }
  ctx.fillStyle = color;
  if (sprite.shape === 'circle') {
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillRect(x, y, w, h);
  }
}

/** 🎞 How a glide eases, from 0 to 1 over its time t (0..1). */
function easeOf(ease: string, t: number): number {
  t = Math.max(0, Math.min(1, t));
  switch (ease) {
    case 'linear': return t;
    case 'in': return t * t * t;
    case 'out': return 1 - Math.pow(1 - t, 3);
    case 'bounce': {
      const n = 7.5625, d = 2.75;
      if (t < 1 / d) return n * t * t;
      if (t < 2 / d) { t -= 1.5 / d; return n * t * t + 0.75; }
      if (t < 2.5 / d) { t -= 2.25 / d; return n * t * t + 0.9375; }
      t -= 2.625 / d; return n * t * t + 0.984375;
    }
    case 'back': { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
    default: return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
}

/** A table entry as a value: a number when it's a number, true/false, text otherwise. */
function asValue(v: string): string | number | boolean {
  const t = String(v).trim();
  if (t === 'true' || t === 'false') return t === 'true';
  return t !== '' && !isNaN(Number(t)) ? Number(t) : t;
}

/** A rounded rectangle's path (filled or stroked by the caller). */
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (typeof (ctx as any).roundRect === 'function') (ctx as any).roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}
