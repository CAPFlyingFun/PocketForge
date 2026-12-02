// playtest/index.ts
// ------------------------------------------------------------
// 🤖 THE OFFLINE PLAYTESTER: a bot that plays a game's rooms with the game's own runtime and says what it finds -- the
// flag can't be reached, a win rule can never fire, a room has no way out, an event throws, copies fall out of the
// room for good. It is the AI playtester idea, without AI: no model, no network, and the same answer every time (its
// own dice and the game's are seeded).
//
// For each room it:
//   1. 🗺 LOOKS at the room's map, without playing: a walkability grid from its solid tiles and the player's size,
//      flood filled from where the player starts. Can the player reach what the win rules need (reach X, clear all
//      X)? Is each win rule possible at all (it needs Coins cleared, and none are placed or made)? Does any way lead
//      out of a room the game must leave (a win rule; a Next room, Go to room or You win block that can run there)?
//   2. 🎮 LEARNS THE CONTROLS: the room played a moment with nothing pressed, then once for each of → ← ↑ ↓ (with
//      WASD), Space and a tap -- with the same dice each time, so what differs is the key's doing: which copy the keys
//      move (the player), and how (walking, a platformer's run and jump, a car's drive and turn, a tap sends it).
//   3. ▶ PLAYS it three ways, so many seconds of game time each, in the real runtime (runtime.ts Game) stepped fast
//      with nothing drawn: 🧍 STANDING STILL (does something lose it, or win it, on its own?), 🎲 WANDERING (keys,
//      the joystick -- the arrow keys drive it --, taps and actions at random), 🧭 SEEKING (to each goal by a path on
//      the grid, pressing the keys its controls read; when nothing pressed moves the player, it SETS ITS PLACE along
//      the way, and says so). It notes errors thrown by event code (the node and the event), copies falling out of
//      the room for good, the player stuck, won or lost and how long it took, and the time each frame took.
//   4. 📋 REPORTS what it found in the checker's words (checker/types.ts Issue: a level, words for a person, where,
//      and a fix -- changes through the operations layer, or a workflow to answer -- never applied here).
//
// IT NEVER CHANGES THE PROJECT: it reads and plays copies of it. The copies it plays are named PLAYTEST_NAME, so what
// a game keeps on the device (its save, best score, stars, timers) is kept under that name and wiped after -- never
// the game's own; they have no sounds and no pictures (a precise mask on a picture counts as its box), and they're
// stopped as they're made, so no live 3D model loads and no "ask the player" box shows. A seen-to page is all a Game
// needs: in the browser, a canvas never put in the page (a detached canvas); in tests, a stand-in.
//
// What it can't tell: whether it's fun, what Custom code means (it plays it, it doesn't read it), touches on nodes
// and on-screen UI (it presses keys, actions and taps on the screen, never a node or a button), more than one room in
// a row (each room is started on its own: a player carried in from an earlier room isn't there).
//
// scripts/test-playtest.mts plays small games: a flag walled in, one reachable, a win rule needing nodes never placed,
// a room with no way out, an event that throws, a game won by walking right, a falling copy -- and checks that the
// project is the same, to the letter, after.
// ------------------------------------------------------------
import type { Issue, IssueWhere } from '../checker/types';
import type { Op } from '../ops/types';
import type { EventDef, GameRule, Instance, ObjectDef, Project, Room, TileDef, TileLayer, WinLoseRules } from '../types';
import { Game, keyCode, type GameInstance } from '../runtime';
import { TILE_SIZE, tileDefs } from '../tiles';
import { BEHAVIOUR_MAP, behaviourEvents, settingsOf, usesOf } from '../behaviours';
import { mechanicEvents } from '../mechanics/uses';
import { EVENT_MAP, eventTitle, eventToCode } from '../blocks';

// ============================================================
// 🎛 Tuning
// ============================================================
/** ▶ Game seconds each way of playing goes on, when the maker doesn't say (GAME TUNING: long enough for a small level,
 *  short enough to wait for on a phone). */
export const PLAY_SECONDS = 20;
/** Frames a game is left to settle before a control is tried, and how long each is held (GAME TUNING). */
const SETTLE_FRAMES = 30;
const PROBE_FRAMES = 36;
/** How far (px) a key must move the player -- against the same game with nothing pressed -- to count (GAME TUNING). */
const MIN_MOVE = 6;
/** How far (px) Space or ↑ must lift it to count as a jump (GAME TUNING). */
const MIN_RISE = 10;
/** How many degrees a key must turn it to count as steering (GAME TUNING). */
const MIN_TURN = 8;
/** A copy this far out of the room (px), for this long (s), and still going further, has fallen out for good (GAME TUNING). */
const OUT_MARGIN = 200;
const OUT_SECONDS = 2;
/** Seeking: no nearer its goal for this long (s), and that goal is given up (GAME TUNING). */
const GIVE_UP_SECONDS = 4;
/** Seeking: touching a goal this many frames with nothing happening, and it's taken as done (GAME TUNING). */
const TOUCH_DONE_FRAMES = 45;
/** Frame time (ms; the game's step alone, nothing drawn): over SLOW_MS on average leaves too little of a 60 fps frame
 *  (16.7 ms) for drawing; one over SPIKE_MS is a hitch a player feels (GAME TUNING). */
const SLOW_MS = 8;
const SPIKE_MS = 50;
/** More copies alive at once than this, and they're piling up (GAME TUNING). */
const PILE_UP = 1500;
/** The room's map has at most this many places; a bigger room isn't mapped (GAME TUNING: about 30 ms on a phone). */
const MOST_PLACES = 250_000;
/** Async: work in slices this long (ms), the page drawn between them (GAME TUNING). */
const SLICE_MS = 12;
/** Frames between progress reports (and chances to cancel). */
const CHUNK = 20;
/** A place's edge is kept this far off a wall's (px), so a box at it doesn't touch the wall. */
const EDGE = 0.01;
/** The name the copies it plays are given: what they keep on the device is under it, and wiped after. */
export const PLAYTEST_NAME = '🤖 PocketForge playtest';

// ============================================================
// 📋 What it says
// ============================================================
/** 🎮 The three ways it plays a room. */
export type Strategy = 'still' | 'wander' | 'seek';
/** The ways, in the order they're played, in words. */
export const STRATEGIES: { id: Strategy; icon: string; name: string; what: string }[] = [
  { id: 'still', icon: '🧍', name: 'Standing still', what: 'nothing pressed: does something lose it, or win it, on its own?' },
  { id: 'wander', icon: '🎲', name: 'Wandering', what: 'the arrow keys, WASD, Space, taps and actions at random' },
  { id: 'seek', icon: '🧭', name: 'Seeking', what: 'to each goal by a path on the room’s grid' },
];

/** A finding's level, as the checker has them: 'error' a problem, 'warning' a warning, 'tip' a note. */
export type FindingLevel = Issue['level'];
/** What each level is called and shown with. */
export const LEVEL_WORDS: Record<FindingLevel, { one: string; many: string; icon: string }> = {
  error: { one: 'problem', many: 'problems', icon: '⛔' },
  warning: { one: 'warning', many: 'warnings', icon: '⚠️' },
  tip: { one: 'note', many: 'notes', icon: '📝' },
};

/**
 * 🔎 One thing it found: the checker's Issue (its id stable -- the same thing found again keeps it --, the rule, the
 * level, words for a person, where, a fix), and how it was found.
 * where.room and where.node are IDS (a room's, a node's); where.event is an event's place in the node's own list.
 */
export interface PlaytestFinding extends Issue {
  /** 🗺 its map ('look'), 🎮 trying the controls ('probe'), or a way of playing. */
  by: 'look' | 'probe' | Strategy;
  /** When in that play (game seconds). */
  at?: number;
}

/** How a way of playing ended: won (by a rule, or a You win block -- on to the next room); lost; left (for another
 *  room); restarted (the room started again: a Restart this room block); played (still going when the time was up, or
 *  every goal gone to); broke (the game itself stopped with an error); skipped (not played: nothing to steer, nothing
 *  to go to); cancelled. */
export type Outcome = 'won' | 'lost' | 'left' | 'restarted' | 'played' | 'broke' | 'skipped' | 'cancelled';

/** ▶ One way of playing one room. */
export interface PlayRun {
  strategy: Strategy;
  outcome: Outcome;
  /** Game seconds played (when it ended, or all of them). */
  at: number;
  /** In words: "won at 4.3 s: the 🧍 Hero touching the 🚩 Flag". */
  words: string;
  frames: number;
  /** MEASURED: the game's step a frame (ms, nothing drawn) on this device -- on average, and at the most. */
  msMean: number;
  msMost: number;
  /** The nodes the player touched (their names). */
  touched: string[];
  /** The nodes that had a copy in the room as it played (their names; looked at twice a second). */
  seen: string[];
}

/** 🚪 One room's play. */
export interface RoomReport {
  room: string;
  name: string;
  /** The node it took as the player (null: none). */
  player: string | null;
  /** What its controls are, in words ("→ ← ↑ ↓ move it"). */
  controls: string;
  runs: PlayRun[];
}

/** 📋 What a playtest found and did. */
export interface PlaytestReport {
  /** Problems first, then warnings, then notes. */
  findings: PlaytestFinding[];
  rooms: RoomReport[];
  /** What it did, in a line ("It played Level 1 three ways for 20 s each…"). */
  did: string;
  /** What it can't tell (said with the findings). */
  limits: string[];
  /** Cancelled before the end: what it found until then. */
  cancelled: boolean;
  /** Game seconds each way was played. */
  seconds: number;
  /** MEASURED: real time it took (ms). */
  ms: number;
}

/** ⏳ How far it is. */
export interface PlaytestProgress {
  /** 0..1 */
  done: number;
  /** "Level 1 · 🎲 Wandering · 12 s of 20" */
  text: string;
}

/** ⚙️ How to playtest. */
export interface PlaytestOptions {
  /** The rooms to play (their ids or names); left out: every room. */
  rooms?: string[];
  /** Game seconds each way of playing goes on (PLAY_SECONDS when left out; 1 to 600). */
  seconds?: number;
  /** The ways to play (all three when left out). */
  strategies?: Strategy[];
  /** The dice: the same seed, the same playtest. */
  seed?: number;
  /** Told as it goes. */
  onProgress?: (p: PlaytestProgress) => void;
  /** Set `aborted` to stop it: it ends soon after, with what it found until then. (An AbortSignal will do.) */
  signal?: { readonly aborted: boolean };
  /** The page a game plays on. Left out: in the browser, a canvas never put in the page. */
  page?: () => HTMLCanvasElement;
  /** Async: how long (ms) it works before letting the page draw (SLICE_MS). */
  sliceMs?: number;
}

/** What it can't tell, always (said with every report, and in the sheet before it's run). */
export const PLAYTEST_LIMITS = [
  'It can’t judge whether it’s fun, fair or too hard: it only says what happened.',
  'Custom code is played, not understood: what it does shows only when it runs.',
  'It presses keys, actions and taps on the screen -- never a node, a dragged piece or an on-screen button.',
  'Each room is started on its own: a player carried in from an earlier room (🔁) isn’t there.',
  'Its pictures and sounds are left out while it plays (a precise mask on a picture counts as its box), and nothing is drawn.',
];

// ============================================================
// ▶ Running it
// ============================================================
/**
 * 🤖 PLAYTEST a project: its rooms looked at and played (see the header), in slices so the page stays alive, told as it
 * goes; cancel with opts.signal. The project is never changed.
 */
export async function playtest(p: Project, opts: PlaytestOptions = {}): Promise<PlaytestReport> {
  const cx = makeCx(p, opts);
  const work = runAll(cx);
  const slice = Math.max(2, opts.sliceMs ?? SLICE_MS);
  for (;;) {
    const t0 = now();
    for (;;) {
      const r = stepWork(cx, work);
      if (r.done) return r.value;
      opts.onProgress?.(r.value);
      if (now() - t0 >= slice) break;
    }
    await new Promise<void>((res) => setTimeout(res, 0));
  }
}

/** 🤖 The same playtest all at once (for tests, and anything that can wait): the report. */
export function playtestNow(p: Project, opts: PlaytestOptions = {}): PlaytestReport {
  const cx = makeCx(p, opts);
  const work = runAll(cx);
  for (;;) {
    const r = stepWork(cx, work);
    if (r.done) return r.value;
    opts.onProgress?.(r.value);
  }
}

/** One step of the work, the game's dice in Math.random while it runs (and given back after, whatever happens). */
function stepWork(cx: Cx, work: Generator<PlaytestProgress, PlaytestReport>): IteratorResult<PlaytestProgress, PlaytestReport> {
  const was = Math.random;
  Math.random = () => cx.dice();
  try { return work.next(); } finally { Math.random = was; }
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

// ============================================================
// 🧰 What it knows about the project
// ============================================================
/** An event of a node as the game runs it: its own (its place in the node's list), a behaviour's or a mechanic's. */
interface Ev { ev: EventDef; code: string; own: number; from: 'own' | 'behaviour' | 'mechanic' }

interface Cx {
  opts: PlaytestOptions;
  seconds: number;
  strategies: Strategy[];
  seed: number;
  /** A copy of the project to read (never the maker's own). */
  p: Project;
  /** The copy that's played, as text: a fresh one for every game (a game may change its rooms' tiles). */
  text: string;
  rooms: Room[];
  defs: Map<string, TileDef>;
  byId: Map<string, ObjectDef>;
  byName: Map<string, ObjectDef>;
  /** A node's name as code types it (Big Rock: Big_Rock) → its name. */
  asWords: Map<string, string>;
  /** A node's parents' names (it counts as each). */
  parents: Map<string, string[]>;
  evs: Map<string, Ev[]>;
  /** The node names each node may make while it plays. */
  makes: Map<string, Set<string>>;
  /** Some code makes things by a name worked out as it plays: "nothing makes it" is less sure. */
  unsure: boolean;
  /** Some code changes tiles as it plays (game.setTile): walls may open. */
  setsTiles: boolean;
  /** Something adds to the score. */
  addsScore: boolean;
  /** The maker's own sounds (lower case, no ending): the copy played has none, so their "No sound called" is ours. */
  sounds: Set<string>;
  /** The game's Math.random while it plays (seeded for each game). */
  dice: () => number;
  found: Map<string, PlaytestFinding>;
  page: () => HTMLCanvasElement;
  /** Progress, in frames played (and a frame's worth for each look). */
  done: number;
  total: number;
  t0: number;
  /** The play running now (stopped if the playtest is cancelled or fails). */
  live: Play | null;
}

/** The context: a copy of the project, what it knows about it, its dice. */
function makeCx(p: Project, opts: PlaytestOptions): Cx {
  // (a copy without its pictures, sounds and models' files -- the maker's project is only ever read, as text)
  const copy = JSON.parse(JSON.stringify({ ...p, assets: [] })) as Project;
  copy.assets = [];
  delete copy.libraryId;
  if (!copy.rooms || !copy.rooms.length) copy.rooms = [{ id: 'room-1', name: 'Room 1', scene: copy.scene ?? [] }];
  delete copy.scene;
  copy.name = PLAYTEST_NAME;
  copy.settings = { ...copy.settings, silentSound: false };
  for (const o of copy.objects) if (o.sprite.model) delete o.sprite.model.thumb;
  const sounds = new Set((p.assets ?? []).filter((a) => a.mime?.startsWith('audio/')).map((a) => a.name.toLowerCase().replace(/\.[a-z0-9]{2,4}$/, '')));
  const byId = new Map(copy.objects.map((o) => [o.id, o]));
  const byName = new Map(copy.objects.map((o) => [o.name, o]));
  const parents = new Map<string, string[]>();
  for (const o of copy.objects) {
    const names: string[] = [];
    const seen = new Set<string>([o.id]);
    for (let q = o.parent; q && !seen.has(q); q = byId.get(q)?.parent) { seen.add(q); const n = byId.get(q)?.name; if (n) names.push(n); }
    parents.set(o.id, names);
  }
  const evs = new Map<string, Ev[]>();
  const codeOf = (ev: EventDef) => { try { return eventToCode(ev); } catch { return ''; } };
  for (const o of copy.objects) {
    const list: Ev[] = [];
    let made: EventDef[] = [];
    try { made = behaviourEvents(o); } catch { made = []; }
    for (const ev of made) list.push({ ev, code: codeOf(ev), own: -1, from: 'behaviour' });
    try { made = mechanicEvents(o, copy); } catch { made = []; }
    for (const ev of made) list.push({ ev, code: codeOf(ev), own: -1, from: 'mechanic' });
    o.events.forEach((ev, i) => { if (!ev.off) list.push({ ev, code: codeOf(ev), own: i, from: 'own' }); });
    evs.set(o.id, list);
  }
  const allCode = [...evs.values()].flat().map((e) => e.code).join('\n');
  const cx: Cx = {
    opts,
    seconds: Math.max(1, Math.min(600, Number(opts.seconds) || PLAY_SECONDS)),
    strategies: (opts.strategies?.length ? STRATEGIES.map((s) => s.id).filter((s) => opts.strategies!.includes(s)) : STRATEGIES.map((s) => s.id)),
    seed: Number.isFinite(opts.seed) ? Number(opts.seed) : 1,
    p: copy,
    text: JSON.stringify(copy),
    rooms: copy.rooms!,
    defs: tileDefs(copy.tiles),
    byId, byName, parents, evs,
    asWords: new Map(copy.objects.map((o) => [o.name.trim().replace(/\s+/g, '_'), o.name])),
    makes: new Map(),
    unsure: false,
    setsTiles: /\bsetTile\s*\(/.test(allCode),
    addsScore: /\bgame\.score\s*(?:[-+*/]?=(?!=)|\+\+|--)|(?:^|[^.\w])score\s*(?:[-+*/]?=(?!=)|\+\+|--)/m.test(allCode),
    sounds,
    dice: dice(1),
    found: new Map(),
    page: opts.page ?? detachedCanvas,
    done: 0, total: 1, t0: now(),
    live: null,
  };
  for (const o of copy.objects) cx.makes.set(o.id, makesOf(cx, o));
  return cx;
}

/** The browser's stand-in page: a canvas never put in the page (in a holder of its own, so nothing lands in the page). */
function detachedCanvas(): HTMLCanvasElement {
  const holder = document.createElement('div');
  const c = document.createElement('canvas');
  c.width = 2; c.height = 2;
  holder.append(c);
  return c;
}

/** The seeded dice: the same seed, the same numbers (mulberry32). */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A seed of its own for each room and each way of playing (the same each playtest). */
const seedFor = (cx: Cx, index: number, what: string) => (cx.seed * 7919 + index * 104729 + [...what].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 17)) | 0;

/** A node in words: its emoji and name ("🚩 Flag"). */
function named(o: ObjectDef | undefined, fallback = '?'): string {
  if (!o) return fallback;
  return o.sprite.shape === 'emoji' && o.sprite.emoji ? `${o.sprite.emoji} ${o.name}` : o.name;
}
/** Node names in words ("Rock, Pebble" → "🪨 Rock or 🔹 Pebble"). */
function lookNames(cx: Cx, names: string[]): string {
  return names.map((n) => named(cx.byName.get(n), n)).join(' or ');
}
/** "Rock, Pebble" → ['Rock', 'Pebble']. */
const namesIn = (s: string | undefined) => String(s ?? '').split(',').map((n) => n.trim()).filter(Boolean);
/** Does a node count as one of these names (its own, or a parent's)? */
const countsAs = (cx: Cx, o: ObjectDef | undefined, names: string[]) => !!o && (names.includes(o.name) || (cx.parents.get(o.id) ?? []).some((n) => names.includes(n)));

/** The placed copy's box (its size in the scene). */
function boxOf(cx: Cx, i: Instance): Box {
  const o = cx.byId.get(i.objectId);
  return { x: i.x, y: i.y, w: (o?.sprite.w ?? 0) * (i.sx ?? 1), h: (o?.sprite.h ?? 0) * (i.sy ?? 1) };
}
interface Box { x: number; y: number; w: number; h: number }
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// ---------- what makes what ----------
/** Calls that make a copy (blocks, behaviours, GameMaker's words). */
const MAKER = /\b(?:spawn\w*|shoot\w*|dropLoot|loot\w*|instance_create\w*|instanceCreate\w*|createAt|clone\w*)\s*\(/;
/** A maker call whose first box isn't written in the code (a name worked out as it plays). */
const MAKER_BY_NAME = /\b(?:spawn|spawnAt|spawnOnGrid|shoot)\s*\(\s*(?!['"`])(?!\s*\))/;
/** Words in code (a node's name typed as a word). */
const WORDS = /[A-Za-z_$][\w$]*/g;
/** Text in quotes. */
const LITERALS = /(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g;

/** The node names a bit of text names ("Coin" -- or "Coin 60, Gem 30": a loot list). */
function namesInText(cx: Cx, text: string): string[] {
  const out: string[] = [];
  const whole = text.trim();
  if (cx.byName.has(whole)) out.push(whole);
  for (const part of whole.split(',')) {
    const n = part.trim().replace(/\s+\d+(?:\.\d+)?%?$/, '').trim();
    if (n && n !== whole && cx.byName.has(n)) out.push(n);
  }
  return out;
}

/** The node names a node may make while it plays (by what its events' code names), more if it makes by a worked-out name. */
function makesOf(cx: Cx, o: ObjectDef): Set<string> {
  const out = new Set<string>();
  for (const e of cx.evs.get(o.id) ?? []) {
    if (!MAKER.test(e.code)) continue;
    for (const m of e.code.matchAll(LITERALS)) {
      for (const n of namesInText(cx, m[2])) out.add(n);
      // (a 🎲 random table's name: its rows)
      const t = (cx.p.tables ?? []).find((x) => x.name === m[2].trim());
      if (t) for (const r of t.rows) for (const n of namesInText(cx, r.value)) out.add(n);
    }
    // (GameMaker's way: a node's name typed as a word -- Big Rock as Big_Rock)
    for (const m of e.code.matchAll(WORDS)) { const n = cx.asWords.get(m[0]); if (n) out.add(n); }
    if (MAKER_BY_NAME.test(e.code)) {
      // (a name worked out as it plays: what the tables, the items and the variables' starting values name)
      cx.unsure = true;
      for (const t of cx.p.tables ?? []) for (const r of t.rows) for (const n of namesInText(cx, r.value)) out.add(n);
      for (const it of cx.p.items ?? []) if (it.object && cx.byName.has(it.object)) out.add(it.object);
      for (const v of [...(cx.p.globals ?? []), ...cx.p.objects.flatMap((x) => x.vars ?? [])]) for (const val of Array.isArray(v.value) ? v.value : [v.value]) if (typeof val === 'string') for (const n of namesInText(cx, val)) out.add(n);
    }
  }
  return out;
}

/** The nodes that can be in a room as it plays: placed there, carried in (🔁, placed in an earlier room), and made by those. */
function presentIn(cx: Cx, index: number): Set<string> {
  const ids = new Set<string>();
  for (const i of cx.rooms[index].scene) if (cx.byId.has(i.objectId)) ids.add(i.objectId);
  for (let k = 0; k < index; k++) for (const i of cx.rooms[k].scene) if (cx.byId.get(i.objectId)?.persistent) ids.add(i.objectId);
  for (let grew = true; grew;) {
    grew = false;
    for (const id of [...ids]) for (const n of cx.makes.get(id) ?? []) { const o = cx.byName.get(n); if (o && !ids.has(o.id)) { ids.add(o.id); grew = true; } }
  }
  return ids;
}

// ---------- what reads the controls, what stops what ----------
/** Code that reads the player's input. */
const INPUT_CODE = /game\.(?:joy2?|stick|keyHeld|keyPressed|keyReleased|action|actionPressed|actionReleased)\b|\b(?:stickMove|walkJoystick|faceStick|tankDrive|keyboard_check\w*)\s*\(|\.steer\s*\(/;
const INPUT_EVENTS = new Set(['keyPress', 'keyHold', 'keyRelease', 'actionPress', 'actionHold', 'actionRelease', 'swipe']);
const readsInput = (cx: Cx, o: ObjectDef) => (cx.evs.get(o.id) ?? []).some((e) => INPUT_EVENTS.has(e.ev.type) || INPUT_CODE.test(e.code));

/** Is it stopped by solid tiles (its own switch, or a moving behaviour that keeps to them)? */
function stoppedByTiles(o: ObjectDef): boolean {
  if (o.solidTiles) return true;
  return usesOf(o).some((u) => !u.off && (u.id === 'platformer' || ((u.id === 'topDown' || u.id === 'vehicle') && settingsOf(u).solid !== false)));
}
/** The nodes it can't walk or drive through (🏃 Top-down movement's and 🚗 Vehicle's "can't go through"). */
function wallNodes(o: ObjectDef): string[] {
  return usesOf(o).filter((u) => !u.off && (u.id === 'topDown' || u.id === 'vehicle')).flatMap((u) => namesIn(String(settingsOf(u).walls ?? '')));
}

/** The room's rules: its own, or the game's. */
const rulesOf = (cx: Cx, room: Room): WinLoseRules | null => room.rules ?? cx.p.rules ?? null;

/** A rule in words, as a person would say what happened. */
function ruleWords(cx: Cx, r: GameRule, side: 'win' | 'lose'): string {
  const v = Number(r.value);
  switch (r.kind) {
    case 'score': return `🏆 a score of ${v}`;
    case 'clear': { const n = namesIn(r.who); return n.length ? `no ${lookNames(cx, n)} left` : side === 'lose' ? 'none of the player left' : 'nothing left (no node named)'; }
    case 'reach': return `${r.who ? lookNames(cx, namesIn(r.who)) : 'the player'} touching the ${lookNames(cx, namesIn(r.what)) || '?'}`;
    case 'time': return side === 'win' ? `⏱ surviving ${v} s` : `⏳ ${v} s running out`;
    case 'var': return `${r.name} ${r.below ? 'falling to' : 'reaching'} ${v}`;
    case 'lives': return '❤️ lives running out';
    case 'health': return '❤️ health running out';
    default: return String(r.kind);
  }
}

// ============================================================
// 🗺 THE ROOM'S MAP: where the player can stand, and where it can get to
// ============================================================
/** A room's solid cells, as a grid of numbers (each cell's key read once). */
interface Solid { s: number; cols: number; rows: number; at: Uint8Array }
function solidOf(cx: Cx, layer: TileLayer | undefined, W: number, H: number): Solid {
  const s = layer?.size || TILE_SIZE;
  const cols = Math.max(1, Math.ceil(W / s)), rows = Math.max(1, Math.ceil(H / s));
  const at = new Uint8Array(cols * rows);
  for (const [k, id] of Object.entries(layer?.cells ?? {})) {
    const t = cx.defs.get(id);
    if (!t?.solid || t.ramp) continue;
    const comma = k.indexOf(',');
    const c = Number(k.slice(0, comma)), r = Number(k.slice(comma + 1));
    if (c >= 0 && r >= 0 && c < cols && r < rows) at[r * cols + c] = 1;
  }
  return { s, cols, rows, at };
}
/** Does a box overlap a solid cell? (as the runtime's own check: tiles.ts boxHitsSolid) */
function boxSolid(g: Solid, x: number, y: number, w: number, h: number): boolean {
  const e = 0.001;
  const c0 = Math.max(0, Math.floor(x / g.s)), c1 = Math.min(g.cols - 1, Math.floor((x + w - e) / g.s));
  const r0 = Math.max(0, Math.floor(y / g.s)), r1 = Math.min(g.rows - 1, Math.floor((y + h - e) / g.s));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (g.at[r * g.cols + c]) return true;
  return false;
}

/**
 * 🗺 Where a box of this size can stand: its middle at the places of a grid made from the walls' own edges -- every
 * cell's middle, and just clear of each side of each cell's edge (so a box as big as a corridor still fits in it) --
 * inside the room. Two places side by side with room for the box at both have room all the way between (no cell
 * fits between them), so a way along the grid is a way the box can really go.
 */
interface WalkMap { xs: number[]; ys: number[]; free: Uint8Array; w: number; h: number }
function walkMap(solid: Solid, W: number, H: number, w: number, h: number, blockers: Box[]): WalkMap | null {
  const xs = places(W, w, solid.s, blockers.flatMap((b) => [b.x, b.x + b.w]));
  const ys = places(H, h, solid.s, blockers.flatMap((b) => [b.y, b.y + b.h]));
  if (xs.length * ys.length > MOST_PLACES) return null;
  const nx = xs.length;
  const free = new Uint8Array(nx * ys.length);
  for (let j = 0; j < ys.length; j++) {
    for (let i = 0; i < nx; i++) {
      const b = { x: xs[i] - w / 2, y: ys[j] - h / 2, w, h };
      if (!boxSolid(solid, b.x, b.y, w, h) && !blockers.some((k) => overlaps(b, k))) free[j * nx + i] = 1;
    }
  }
  return { xs, ys, free, w, h };
}
function places(L: number, size: number, s: number, edges: number[]): number[] {
  const lo = size / 2, hi = L - size / 2;
  if (hi <= lo) return [L / 2];
  const v: number[] = [lo, hi];
  const n = Math.ceil(L / s);
  for (let k = 0; k <= n; k++) v.push(k * s + size / 2 + EDGE, k * s - size / 2 - EDGE, (k + 0.5) * s);
  for (const e of edges) v.push(e - size / 2 - EDGE, e + size / 2 + EDGE);
  v.sort((a, b) => a - b);
  const out: number[] = [];
  // (only the same place twice is dropped: just clear of a wall's edge on each side of a cell's middle are three places)
  for (const x of v) if (x >= lo && x <= hi && (!out.length || x - out[out.length - 1] > EDGE / 4)) out.push(x);
  return out;
}
/** The first place at or past x (binary search). */
function firstAtOrPast(xs: number[], x: number): number {
  let lo = 0, hi = xs.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < x) lo = m + 1; else hi = m; }
  return lo;
}
/** The free place nearest a point (-1: none near it -- it stands in a wall). */
function placeNear(m: WalkMap, x: number, y: number): number {
  const nx = m.xs.length;
  const i0 = firstAtOrPast(m.xs, x), j0 = firstAtOrPast(m.ys, y);
  let best = -1, bd = Infinity;
  for (let j = Math.max(0, j0 - 4); j <= Math.min(m.ys.length - 1, j0 + 4); j++) {
    for (let i = Math.max(0, i0 - 4); i <= Math.min(nx - 1, i0 + 4); i++) {
      const k = j * nx + i;
      if (!m.free[k]) continue;
      const d = Math.hypot(m.xs[i] - x, m.ys[j] - y);
      if (d < bd) { bd = d; best = k; }
    }
  }
  return best;
}
/** Every place it can get to from one (and how: the place each was got to from). */
function flood(m: WalkMap, start: number): { reached: Uint8Array; came: Int32Array } {
  const nx = m.xs.length, ny = m.ys.length;
  const reached = new Uint8Array(m.free.length), came = new Int32Array(m.free.length).fill(-1);
  const q = new Int32Array(m.free.length);
  let head = 0, tail = 0;
  reached[start] = 1; q[tail++] = start;
  const go = (k: number, from: number) => { if (m.free[k] && !reached[k]) { reached[k] = 1; came[k] = from; q[tail++] = k; } };
  while (head < tail) {
    const k = q[head++], i = k % nx, j = (k - i) / nx;
    if (i > 0) go(k - 1, k);
    if (i < nx - 1) go(k + 1, k);
    if (j > 0) go(k - nx, k);
    if (j < ny - 1) go(k + nx, k);
  }
  return { reached, came };
}
/** The places where the box touches a target box. */
function* touching(m: WalkMap, t: Box): Generator<number> {
  const nx = m.xs.length;
  const i0 = firstAtOrPast(m.xs, t.x - m.w / 2 + EDGE), j0 = firstAtOrPast(m.ys, t.y - m.h / 2 + EDGE);
  for (let j = j0; j < m.ys.length && m.ys[j] < t.y + t.h + m.h / 2 - EDGE; j++)
    for (let i = i0; i < nx && m.xs[i] < t.x + t.w + m.w / 2 - EDGE; i++) yield j * nx + i;
}
const reaches = (m: WalkMap, reached: Uint8Array, t: Box) => { for (const k of touching(m, t)) if (reached[k]) return true; return false; };
/** The place reached nearest a point. */
function nearestReached(m: WalkMap, reached: Uint8Array, x: number, y: number): { x: number; y: number } | null {
  const nx = m.xs.length;
  let best: { x: number; y: number } | null = null, bd = Infinity;
  for (let k = 0; k < reached.length; k++) {
    if (!reached[k]) continue;
    const i = k % nx, px = m.xs[i], py = m.ys[(k - i) / nx];
    const d = Math.hypot(px - x, py - y);
    if (d < bd) { bd = d; best = { x: px, y: py }; }
  }
  return best;
}
/** The shortest way (place by place, as middles) from a place to touching a target box; null: none. */
function wayTo(m: WalkMap, start: number, t: Box): { x: number; y: number }[] | null {
  const want = new Set<number>();
  for (const k of touching(m, t)) if (m.free[k]) want.add(k);
  if (!want.size) return null;
  const nx = m.xs.length, ny = m.ys.length;
  const came = new Int32Array(m.free.length).fill(-2);
  const q = new Int32Array(m.free.length);
  let head = 0, tail = 0, end = -1;
  came[start] = -1; q[tail++] = start;
  const go = (k: number, from: number) => { if (m.free[k] && came[k] === -2) { came[k] = from; q[tail++] = k; } };
  while (head < tail) {
    const k = q[head++];
    if (want.has(k)) { end = k; break; }
    const i = k % nx, j = (k - i) / nx;
    if (i > 0) go(k - 1, k);
    if (i < nx - 1) go(k + 1, k);
    if (j > 0) go(k - nx, k);
    if (j < ny - 1) go(k + nx, k);
  }
  if (end < 0) return null;
  const out: { x: number; y: number }[] = [];
  for (let k = end; k >= 0; k = came[k]) { const i = k % nx; out.push({ x: m.xs[i], y: m.ys[(k - i) / nx] }); }
  return out.reverse();
}

// ============================================================
// 🗺 1. LOOKING AT A ROOM (no playing)
// ============================================================
/** The player as the room has it: its node, its placed copy (null: carried in from an earlier room), how it's known. */
interface PlayerGuess { node: ObjectDef; copy: Instance | null; how: 'playable' | 'input' }
/** What looking at a room found, for its play to go on from. */
interface RoomLook {
  player: PlayerGuess | null;
  /** The goals to seek, in order: a reach rule's targets, a clear rule's, things to pick up, doors. */
  goals: { names: string[]; kind: 'reach' | 'clear' | 'pick' | 'door' }[];
  /** The findings that say a node can't be reached / isn't there (by the node's name): play may show otherwise. */
  unreached: Map<string, string>;
  absent: Map<string, string>;
  /** Its rules end it some way (a possible win rule), or a block can leave it. */
  wayOut: boolean;
}

/** The player as the room has it (see PlayerGuess). */
function playerIn(cx: Cx, index: number): PlayerGuess | null {
  const room = cx.rooms[index];
  const want = cx.p.settings.startControl;
  const placed = room.scene.filter((i) => cx.byId.get(i.objectId)?.playable);
  if (placed.length) {
    const pick = (want && (placed.find((i) => i.name === want) ?? placed.find((i) => cx.byId.get(i.objectId)!.name === want))) || placed[0];
    return { node: cx.byId.get(pick.objectId)!, copy: pick, how: 'playable' };
  }
  for (let k = 0; k < index; k++) for (const i of cx.rooms[k].scene) { const o = cx.byId.get(i.objectId); if (o?.playable && o.persistent) return { node: o, copy: null, how: 'playable' }; }
  for (const i of room.scene) { const o = cx.byId.get(i.objectId); if (o && readsInput(cx, o)) return { node: o, copy: i, how: 'input' }; }
  return null;
}

/** The ways a room's events lead out of it, in the nodes that can be there. */
/** any: some way out; to: the rooms it leads to; doors: what's touched to leave; win: a You win block; free: a way out
 *  that isn't a touch (a timer, a key...). */
interface Leaves { any: boolean; to: Set<number>; doors: Set<string>; win: boolean; free: boolean }
const LEAVE_CALLS = /\b(?:game\.(nextRoom|gotoRoom|win|winRoom)|(room_goto_next))\s*\(([^)]*)\)/g;
function leavesFrom(cx: Cx, index: number, present: Set<string>, player: PlayerGuess | null): Leaves {
  const out: Leaves = { any: false, to: new Set(), doors: new Set(), win: false, free: false };
  const last = index + 1 >= cx.rooms.length;
  for (const id of present) {
    const o = cx.byId.get(id)!;
    for (const e of cx.evs.get(id) ?? []) {
      for (const m of e.code.matchAll(LEAVE_CALLS)) {
        const call = m[1] ?? m[2];
        let to = -1;
        if (call === 'gotoRoom') {
          const lit = /^\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/.exec(m[3]);
          if (lit) {
            const k = lit[2].trim().toLowerCase();
            to = cx.rooms.findIndex((r) => r.id === lit[2] || r.name.trim().toLowerCase() === k);
            if (to === index || to < 0) continue; // (this room again, or no such room: not a way out)
          } else for (let k = 0; k < cx.rooms.length; k++) if (k !== index) out.to.add(k);
        } else if (call === 'win' || call === 'winRoom') { out.win = true; if (!last) to = index + 1; }
        else if (!last) to = index + 1;
        if (to >= 0) out.to.add(to);
        out.any = true;
        if (e.ev.type === 'collision') {
          // (a door: what the player touches to leave -- this node, touched by the player, or what the player touches)
          if (player && o.id === player.node.id) for (const n of namesIn(e.ev.param)) out.doors.add(n);
          else out.doors.add(o.name);
        } else out.free = true;
      }
    }
  }
  return out;
}

/** Can a win rule ever fire in this room? (why not, and a fix; or that it fires at once) */
interface RuleCheck { possible: boolean; why?: string; fix?: Issue['fix']; atOnce?: string; node?: ObjectDef }
function checkWinRule(cx: Cx, index: number, present: Set<string>, r: GameRule, player: PlayerGuess | null): RuleCheck {
  const room = cx.rooms[index];
  const v = Number(r.value);
  const there = (names: string[]) => [...present].some((id) => countsAs(cx, cx.byId.get(id), names));
  const place = (names: string[]): Issue['fix'] | undefined => {
    const o = cx.byName.get(names[0]);
    if (!o) return undefined;
    const at = freeSpot(cx, index, o.sprite.w, o.sprite.h);
    return { label: `📍 Place a ${named(o)} in ${room.name}`, ops: [{ op: 'copy.place', node: { id: o.id }, x: Math.round(at.x), y: Math.round(at.y), room: { id: room.id } }] };
  };
  switch (r.kind) {
    case 'score':
      if (!(v > 0)) return { possible: true, atOnce: `it needs a score of ${Number.isFinite(v) ? v : '?'}, which it has as it starts` };
      return cx.addsScore ? { possible: true } : { possible: false, why: 'nothing ever adds to the score', fix: { label: '🪙 Add things to collect', workflow: 'pf.collectibles' } };
    case 'clear': {
      const n = namesIn(r.who);
      if (!n.length) return { possible: false, why: 'it names no node to clear', fix: { label: '🏁 Set how this room is won', workflow: 'pf.win-lose' } };
      if (!n.some((x) => cx.byName.has(x))) return { possible: false, why: `there’s no node called ${n.join(' or ')}`, fix: { label: '🏁 Set how this room is won', workflow: 'pf.win-lose' } };
      if (!there(n)) return { possible: false, why: `no ${lookNames(cx, n)} is placed in ${room.name}, and nothing there makes one`, fix: place(n), node: cx.byName.get(n[0]) };
      return { possible: true };
    }
    case 'reach': {
      const what = namesIn(r.what), who = namesIn(r.who);
      if (!what.length) return { possible: false, why: 'it names nothing to reach', fix: { label: '🏁 Set how this room is won', workflow: 'pf.win-lose' } };
      if (!what.some((x) => cx.byName.has(x))) return { possible: false, why: `there’s no node called ${what.join(' or ')}`, fix: { label: '🏁 Set how this room is won', workflow: 'pf.win-lose' } };
      if (!there(what)) return { possible: false, why: `no ${lookNames(cx, what)} is placed in ${room.name}, and nothing there makes one`, fix: place(what), node: cx.byName.get(what[0]) };
      if (who.length && !there(who)) return { possible: false, why: `no ${lookNames(cx, who)} is in ${room.name} to do the reaching`, fix: place(who), node: cx.byName.get(who[0]) };
      if (!who.length && player?.how !== 'playable') {
        return player
          ? { possible: false, why: `it needs a 🎮 Playable player: ${named(player.node)} moves by the controls, but isn’t ticked Playable`, fix: { label: `🎮 Make ${player.node.name} playable`, ops: [{ op: 'node.flag', node: { id: player.node.id }, flag: 'playable', value: true }] } }
          : { possible: false, why: `nothing in ${room.name} is 🎮 Playable, so there’s no player to do the reaching`, fix: { label: '🎮 Choose the player', workflow: 'pf.player-controls' } };
      }
      return { possible: true };
    }
    case 'var': {
      const name = String(r.name ?? '').trim();
      if (!name || !Number.isFinite(v)) return { possible: false, why: 'it names no variable or no number', fix: { label: '🏁 Set how this room is won', workflow: 'pf.win-lose' } };
      const def = (cx.p.globals ?? []).find((g) => g.name === name);
      const currency = (cx.p.currencies ?? []).some((c) => c.name === name);
      const changed = changesVar(cx, name);
      if (!def && !currency && !changed) return { possible: false, why: `there’s no game variable ${name}, and nothing makes one`, fix: { label: '🏁 Set how this room is won', workflow: 'pf.win-lose' } };
      const start = def && !def.random && typeof def.value === 'number' ? def.value : (cx.p.currencies ?? []).find((c) => c.name === name)?.start;
      if (typeof start === 'number' && (r.below ? start <= v : start >= v)) return { possible: true, atOnce: `${name} starts at ${start}` };
      if (!changed && !currency) return { possible: false, why: `nothing I can read changes ${name}` };
      return { possible: true };
    }
    case 'time':
      return { possible: true, ...(v > 0 ? {} : { atOnce: `it needs ${Number.isFinite(v) ? v : '?'} s` }) };
    default:
      return { possible: true };
  }
}
/** Is a game variable changed by anything it can read (code, a UI widget, a joystick's assignment, a collectible)? */
function changesVar(cx: Cx, name: string): boolean {
  const n = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const set = new RegExp(`(?:^|[^\\w])${n}\\s*(?:[-+*/]?=(?!=)|\\+\\+|--)|\\[\\s*(['"\`])${n}\\1\\s*\\]\\s*(?:[-+*/]?=(?!=)|\\+\\+|--)|(['"\`])${n}\\2`, 'm');
  for (const list of cx.evs.values()) for (const e of list) if (set.test(e.code)) return true;
  const ui = [...(cx.p.objects.flatMap((o) => o.ui ?? [])), ...cx.rooms.flatMap((r) => r.ui ?? [])];
  return ui.some((u) => u.varName === name || (u.stick?.binds ?? []).some((b) => b.to === 'var' && b.name === name));
}

/** A spot in a room where a box of this size stands clear of solid tiles: the room's middle, or the nearest clear cell to it. */
function freeSpot(cx: Cx, index: number, w: number, h: number): { x: number; y: number } {
  const room = cx.rooms[index];
  const W = Math.max(cx.p.settings.width, room.width ?? 0), H = Math.max(cx.p.settings.height, room.height ?? 0);
  const solid = solidOf(cx, room.tiles, W, H);
  let best = { x: W / 2, y: H / 2 }, bd = Infinity;
  for (let r = 0; r < solid.rows; r++) for (let c = 0; c < solid.cols; c++) {
    const x = (c + 0.5) * solid.s, y = (r + 0.5) * solid.s;
    if (x - w / 2 < 0 || y - h / 2 < 0 || x + w / 2 > W || y + h / 2 > H || boxSolid(solid, x - w / 2, y - h / 2, w, h)) continue;
    const d = Math.hypot(x - W / 2, y - H / 2);
    if (d < bd) { bd = d; best = { x, y }; }
  }
  return best;
}

/** A finding, kept once (the same id found again is the same finding). */
function find(cx: Cx, f: { rule: string; key: string; level: FindingLevel; text: string; where: IssueWhere; by: PlaytestFinding['by']; at?: number; fix?: Issue['fix'] }): string {
  const id = `playtest.${f.rule}:${f.key}`;
  if (!cx.found.has(id)) {
    cx.found.set(id, {
      id, rule: `playtest.${f.rule}`, level: f.level, text: f.text, where: f.where, by: f.by,
      ...(f.at !== undefined ? { at: r1(f.at) } : {}), ...(f.fix ? { fix: f.fix } : {}),
    });
  }
  return id;
}

/** 🗺 Look at a room without playing it: what its rules need, whether its player can get there, whether it can be left. */
function lookAt(cx: Cx, index: number, reachable: Set<number>): RoomLook {
  const room = cx.rooms[index];
  const rules = rulesOf(cx, room);
  const present = presentIn(cx, index);
  const player = playerIn(cx, index);
  const out: RoomLook = { player, goals: [], unreached: new Map(), absent: new Map(), wayOut: false };
  const last = index + 1 >= cx.rooms.length;
  const where = (node?: ObjectDef): IssueWhere => ({ room: room.id, ...(node ? { node: node.id } : {}) });
  const leaves = leavesFrom(cx, index, present, player);
  const win = (rules?.win ?? []).filter((r) => !r.off);
  const lose = (rules?.lose ?? []).filter((r) => !r.off);

  // 🏁 each win rule: can it ever fire?
  const checks = win.map((r) => ({ r, c: checkWinRule(cx, index, present, r, player) }));
  const winnable = checks.length > 0 && (rules?.winAll ? checks.every((x) => x.c.possible) : checks.some((x) => x.c.possible));
  for (const { r, c } of checks) {
    const said = ruleWords(cx, r, 'win');
    if (!c.possible) {
      const only = !winnable && !leaves.win;
      const id = find(cx, {
        rule: 'never-wins', key: `${room.id}:${win.indexOf(r)}`, by: 'look', where: { ...where(c.node), rules: room.rules ? room.id : 'game' },
        level: only ? 'error' : 'warning',
        text: `${room.name} is won by ${said}, but that can never happen: ${c.why}.${only ? ` As it is, ${room.name} can’t be won.` : ''}${cx.unsure && c.node ? ' (Some code makes things by a name worked out as it plays: if it makes this, ignore this.)' : ''}`,
        fix: c.fix,
      });
      if (c.node) out.absent.set(c.node.name, id);
    } else if (c.atOnce && (!rules?.winAll || checks.every((x) => x.c.atOnce))) {
      // (with 🏁 "all of them at once", one rule true from the start wins nothing by itself)
      find(cx, { rule: 'wins-at-once', key: `${room.id}:${win.indexOf(r)}`, by: 'look', level: 'warning', where: { room: room.id, rules: room.rules ? room.id : 'game' },
        text: `${room.name} is won by ${said} -- as soon as it starts: ${c.atOnce}.` });
    }
  }
  // 💀 lose rules that can never fire, or fire at once
  for (const r of lose) {
    const v = Number(r.value);
    const said = ruleWords(cx, r, 'lose');
    const rw = { room: room.id, rules: room.rules ? room.id : 'game' };
    if (r.kind === 'lives' && !((cx.p.settings.lives ?? 0) > 0)) {
      find(cx, { rule: 'no-lives', key: room.rules ? room.id : 'game', by: 'look', level: 'warning', where: rw, text: `${room.name} is lost by ${said}, but the game has no lives (Game tab › ❤️ Lives), so it never is.`, fix: { label: '❤️ Start with 3 lives', ops: [{ op: 'setting.set', key: 'lives', value: 3 }] } });
    } else if (r.kind === 'health' && !(cx.p.settings.showHealth || cx.p.settings.healthMax !== undefined)) {
      find(cx, { rule: 'no-health', key: room.rules ? room.id : 'game', by: 'look', level: 'warning', where: rw, text: `${room.name} is lost by ${said}, but the game has no health bar (Game tab › ❤️ Health), so it never is.`, fix: { label: '❤️ Show a health bar', ops: [{ op: 'setting.set', key: 'showHealth', value: true }] } });
    } else if (r.kind === 'time' && !(v > 0)) {
      find(cx, { rule: 'loses-at-once', key: `${room.id}:${lose.indexOf(r)}`, by: 'look', level: 'error', where: rw, text: `${room.name} is lost by ${said} -- as soon as it starts (its time is ${Number.isFinite(v) ? v : 'not a number'}).` });
    } else if (r.kind === 'var' && r.below) {
      const def = (cx.p.globals ?? []).find((g) => g.name === r.name);
      if (def && !def.random && typeof def.value === 'number' && Number.isFinite(v) && def.value <= v) {
        find(cx, { rule: 'loses-at-once', key: `${room.id}:${lose.indexOf(r)}`, by: 'look', level: 'error', where: rw, text: `${room.name} is lost by ${said} -- as soon as it starts: ${r.name} starts at ${def.value}.` });
      }
    }
  }
  // 🚪 a way out of a room the game must leave
  out.wayOut = winnable || leaves.any;
  if (!last && !out.wayOut) {
    find(cx, {
      rule: 'no-way-out', key: room.id, by: 'look', level: 'error', where: { room: room.id },
      text: `Nothing leads out of ${room.name}: no win rule ends it, and no Next room, Go to room or You win block can run in it -- so ${cx.rooms[index + 1].name}${cx.rooms.length > index + 2 ? ' and the rooms after it' : ''} can never be played.`,
      fix: { label: '🏁 Set how this room is won', workflow: 'pf.win-lose' },
    });
  }
  if (index > 0 && !reachable.has(index)) {
    find(cx, { rule: 'never-reached', key: room.id, by: 'look', level: 'warning', where: { room: room.id }, text: `Nothing leads to ${room.name}: no room before it is won or left for it, and no Go to room block names it -- in the game it’s never played.` });
  }

  // 🧭 the goals, for seeking
  for (const { r, c } of checks) {
    if (!c.possible) continue;
    if (r.kind === 'reach' && (!r.who || (player && namesIn(r.who).includes(player.node.name)))) out.goals.push({ names: namesIn(r.what), kind: 'reach' });
    if (r.kind === 'clear') out.goals.push({ names: namesIn(r.who), kind: 'clear' });
  }
  if (player && (win.some((r) => r.kind === 'score' || r.kind === 'var') || !out.goals.length)) {
    const pick = new Set<string>();
    for (const e of cx.evs.get(player.node.id) ?? []) if (e.ev.type === 'collision') for (const n of namesIn(e.ev.param)) if (cx.byName.has(n)) pick.add(n);
    for (const id of present) {
      const o = cx.byId.get(id)!;
      if (o === player.node) continue;
      if (usesOf(o).some((u) => !u.off && u.id === 'collectible')) pick.add(o.name);
      if ((cx.evs.get(id) ?? []).some((e) => e.ev.type === 'collision' && countsAs(cx, player.node, namesIn(e.ev.param)) && /\b(?:score|destroy|vars)\b/.test(e.code))) pick.add(o.name);
    }
    for (const d of leaves.doors) pick.delete(d);
    if (pick.size) out.goals.push({ names: [...pick], kind: 'pick' });
  }
  // (doors: in the last room too -- a You win touched there wins the game)
  if (leaves.doors.size) out.goals.push({ names: [...leaves.doors], kind: 'door' });

  // 🗺 can the player get to them? (on foot, against solid tiles -- only for a player walls stop, in a 2D room)
  const copy = player?.copy;
  if (player && copy && stoppedByTiles(player.node) && !room.view3d?.on) {
    const W = Math.max(cx.p.settings.width, room.width ?? 0), H = Math.max(cx.p.settings.height, room.height ?? 0);
    const solid = solidOf(cx, room.tiles, W, H);
    const pb = boxOf(cx, copy);
    const walls = wallNodes(player.node);
    const blockers = walls.length ? room.scene.filter((i) => countsAs(cx, cx.byId.get(i.objectId), walls)).map((i) => boxOf(cx, i)) : [];
    const mapped = walkMap(solid, W, H, pb.w, pb.h, blockers);
    if (boxSolid(solid, pb.x, pb.y, pb.w, pb.h)) {
      find(cx, { rule: 'in-wall', key: `${room.id}:${copy.id}`, by: 'look', level: 'warning', where: where(player.node), text: `${named(player.node)} starts in ${room.name} overlapping solid tiles: it may be stuck where it stands.` });
    }
    if (!mapped) {
      find(cx, { rule: 'too-big-to-map', key: room.id, by: 'look', level: 'tip', where: { room: room.id }, text: `${room.name} is too big to map place by place: whether its goals can be reached is left to the play.` });
    } else {
      const start = placeNear(mapped, pb.x + pb.w / 2, pb.y + pb.h / 2);
      const reached = start >= 0 ? flood(mapped, start).reached : new Uint8Array(mapped.free.length);
      const sure = cx.setsTiles ? ' (unless the game opens a way: it changes tiles as it plays)' : '';
      // (why: walls all round it -- or only the player's size: a smaller one gets there)
      const tiny = () => { const t = walkMap(solid, W, H, 2, 2, blockers); if (!t) return null; const s = placeNear(t, pb.x + pb.w / 2, pb.y + pb.h / 2); return s >= 0 ? { m: t, reached: flood(t, s).reached } : null; };
      let small: ReturnType<typeof tiny> | undefined;
      const why = (b: Box) => { if (small === undefined) small = tiny(); return small && reaches(small.m, small.reached, b) ? `${named(player.node)} is too big to get through (${Math.round(pb.w)}×${Math.round(pb.h)}: the way is narrower)` : 'solid tiles close it in'; };
      const cutOff = (names: string[]) => {
        const copies = room.scene.filter((i) => countsAs(cx, cx.byId.get(i.objectId), names) && cx.byId.get(i.objectId) !== player.node);
        return { copies, cut: copies.filter((i) => !reaches(mapped, reached, boxOf(cx, i))) };
      };
      // (a reach rule whose every target is closed in can't be won that way: is the room still winnable?)
      const blocked = new Set<GameRule>();
      for (const { r, c } of checks) {
        if (!c.possible || r.kind !== 'reach' || (r.who && !namesIn(r.who).includes(player.node.name))) continue;
        const x = cutOff(namesIn(r.what));
        if (x.copies.length && x.cut.length === x.copies.length) blocked.add(r);
      }
      const ok = (x: { r: GameRule; c: RuleCheck }) => x.c.possible && !blocked.has(x.r);
      const stillWinnable = checks.length > 0 && (rules?.winAll ? checks.every(ok) : checks.some(ok));
      // (a squeeze: reached only lined up to the pixel -- a box 2 px bigger doesn't get there. The map says it fits;
      // a player steering by keys rarely lines up that well)
      let loose: { m: WalkMap; reached: Uint8Array } | null | undefined;
      const squeezed = (bs: Box[]) => {
        if (loose === undefined) { const m = walkMap(solid, W, H, pb.w + 2, pb.h + 2, blockers); const s = m ? placeNear(m, pb.x + pb.w / 2, pb.y + pb.h / 2) : -1; loose = m && s >= 0 ? { m, reached: flood(m, s).reached } : null; }
        return !!loose && bs.length > 0 && !bs.some((b) => reaches(loose!.m, loose!.reached, b));
      };
      for (const goal of out.goals) {
        const { copies, cut } = cutOff(goal.names);
        const open = copies.filter((i) => !cut.includes(i));
        if (open.length && (goal.kind === 'reach' || goal.kind === 'door' ? squeezed(open.map((i) => boxOf(cx, i))) : false)) {
          const o = cx.byId.get(open[0].objectId)!;
          find(cx, { rule: 'squeeze', key: `${room.id}:${o.id}`, by: 'look', level: 'tip', where: where(o),
            text: `The way to the ${named(o)} in ${room.name} is exactly as wide as ${named(player.node)} (${Math.round(pb.w)}×${Math.round(pb.h)}): it fits only lined up to the pixel, which is hard to do with the keys.` });
        }
        if (!cut.length) continue;
        const o = cx.byId.get(cut[0].objectId)!;
        const b = boxOf(cx, cut[0]);
        const spot = nearestReached(mapped, reached, b.x + b.w / 2, b.y + b.h / 2);
        const move: Issue['fix'] | undefined = spot && cut.length === 1 ? { label: '📍 Move it where it can be reached', ops: [{ op: 'copy.move', copy: cut[0].id, x: Math.round(spot.x), y: Math.round(spot.y) }] } : undefined;
        const all = cut.length === copies.length;
        if (goal.kind === 'reach' || goal.kind === 'door') {
          if (!all) continue; // (one of them is enough)
          const only = goal.kind === 'door' ? !winnable && !leaves.free : !stillWinnable && !leaves.win;
          out.unreached.set(o.name, find(cx, {
            rule: 'unreachable', key: `${room.id}:${o.id}`, by: 'look', level: only ? 'error' : 'warning', where: where(o), fix: move,
            text: `${goal.kind === 'door' ? 'The way out, ' : 'The '}${named(o)}${goal.kind === 'door' ? ',' : ''} can’t be reached in ${room.name}: ${why(b)}${sure}.${only ? ` As it is, ${room.name} can’t be ${goal.kind === 'door' ? 'left' : 'won'}.` : ''}`,
          }));
        } else {
          out.unreached.set(o.name, find(cx, {
            rule: 'unreachable', key: `${room.id}:${o.id}`, by: 'look', level: 'warning', where: where(o), fix: move,
            text: `${all ? (copies.length === 1 ? `The ${named(o)}` : `All ${copies.length} of the ${named(o)}`) : `${cut.length} of the ${copies.length} ${named(o)}`} in ${room.name} can’t be reached by ${named(player.node)}: ${why(b)}${sure}.${goal.kind === 'clear' ? ` If they’re cleared by touching them, ${room.name} can’t be won.` : ''}`,
          }));
        }
      }
    }
  }
  return out;
}

/** Which rooms the game can get to from its first: on by a win, a Next room or You win block, or one a Go to room names. */
function roomsReached(cx: Cx): Set<number> {
  const seen = new Set<number>([0]);
  const todo = [0];
  while (todo.length) {
    const k = todo.pop()!;
    const present = presentIn(cx, k);
    const player = playerIn(cx, k);
    const rules = rulesOf(cx, cx.rooms[k]);
    const win = (rules?.win ?? []).filter((r) => !r.off);
    const checks = win.map((r) => checkWinRule(cx, k, present, r, player));
    const winnable = checks.length > 0 && (rules?.winAll ? checks.every((c) => c.possible) : checks.some((c) => c.possible));
    const to = new Set(leavesFrom(cx, k, present, player).to);
    if (winnable && k + 1 < cx.rooms.length) to.add(k + 1);
    for (const t of to) if (!seen.has(t)) { seen.add(t); todo.push(t); }
  }
  return seen;
}

// ============================================================
// ▶ 2. PLAYING: one game, stepped by hand
// ============================================================
/** The runtime's own insides the playtester reads and sets -- here, in one place, so a change to the runtime is one
 *  change here (runtime.ts Game: these are its private fields). */
interface Inside {
  update(): void;
  stepCamera(dt: number, snap?: boolean): void;
  swipeTo(dir: string): void;
  dt: number;
  realDt: number;
  keys: Set<string>;
  pressedIn: Set<string>;
  releasedIn: Set<string>;
  buttonActsIn: Set<string>;
  tapped: { x: number; y: number; sx?: number; sy?: number } | null;
  tapDownIn: boolean;
  pointer: { x: number; y: number; down: boolean };
  instances: GameInstance[];
  going: { to: number; t: number } | null;
  story: { pause: boolean } | null;
  overText: string | null;
  stopped: boolean;
  cam: { x: number; y: number; zoom: number };
  viewW: number;
  viewH: number;
}
const inside = (g: Game) => g as unknown as Inside;

/** What's pressed for a frame: keys (as the browser names them: 'ArrowRight', 'd', ' '), actions held, a tap (room px). */
interface Held { keys: string[]; actions?: string[]; tap?: { x: number; y: number } }
const NOTHING: Held = { keys: [] };

/** One game being played. */
interface Play {
  g: Game;
  q: Inside;
  index: number;
  logs: { msg: string; kind: string; t: number }[];
  prev: Set<string>;
  frames: number;
  msSum: number;
  msMost: number;
  msMostAt: number;
  broke: string | null;
  /** The node the controls move, when nothing is 🎮 Playable (the probe found it). */
  playerNode: string | null;
  player: GameInstance | null;
  died: { t: number; touching: string[] } | null;
  out: Map<number, { node: string; since: number; far: number; done: boolean; player: boolean }>;
  fell: Map<string, { count: number; at: number }>;
  playerFell: number | null;
  touched: Set<string>;
  seen: Set<string>;
  most: number;
  mostAt: number;
  mostNode: string;
  spot: { x0: number; x1: number; y0: number; y1: number } | null;
  storyTaps: number;
}

/** A game of the room started (a fresh copy, its own dice), or why it couldn't be. */
function startPlay(cx: Cx, index: number, seed: number, playerNode: string | null): Play | { error: string } {
  stopLive(cx);
  // (a first play every time: nothing an earlier one kept -- a 💾 saved room, variables, score -- comes back)
  clearKept();
  cx.dice = dice(seed);
  const project = JSON.parse(cx.text) as Project;
  const logs: Play['logs'] = [];
  const holder: { g: Game | null } = { g: null };
  let g: Game;
  // (no sound at all: the browser's AudioContext is out of sight while the game is made, so it makes none -- a phone
  // allows only a few, and a playtest makes a dozen games a room. It's back the moment the game is made.)
  const w = typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : null;
  const audio = w ? [w.AudioContext, w.webkitAudioContext] : [];
  try {
    if (w) { try { w.AudioContext = undefined; w.webkitAudioContext = undefined; } catch { /* (can't be hidden: it's silenced below) */ } }
    g = new Game(project, cx.page(), { onLog: (msg, kind) => logs.push({ msg: String(msg), kind, t: holder.g ? holder.g.time : 0 }), startRoom: cx.rooms[index].id });
  } catch (err) {
    return { error: (err as Error)?.message ?? String(err) };
  } finally {
    if (w) { try { w.AudioContext = audio[0]; w.webkitAudioContext = audio[1]; } catch { /* fine */ } }
  }
  holder.g = g;
  const q = inside(g);
  // (stopped as it's made: no live 3D model loads, no "ask the player" box; it plays on when stepped by hand)
  q.stopped = true;
  try { g.sound.volume = 0; } catch { /* no sound here */ }
  const play: Play = {
    g, q, index, logs, prev: new Set(), frames: 0, msSum: 0, msMost: 0, msMostAt: 0, broke: null, playerNode, player: null,
    died: null, out: new Map(), fell: new Map(), playerFell: null, touched: new Set(), seen: new Set(), most: 0, mostAt: 0, mostNode: '',
    spot: null, storyTaps: 0,
  };
  play.player = playerNow(play);
  cx.live = play;
  return play;
}
/** The play running now, stopped (its listeners gone, its sounds closed). */
function stopLive(cx: Cx) {
  const p = cx.live;
  cx.live = null;
  if (p) { try { p.g.stop(); } catch { /* fine */ } }
}

/** The player now: the copy controlled, else (nothing 🎮 Playable) the copy of the node the controls move. */
function playerNow(play: Play): GameInstance | null {
  const c = play.g.controlled;
  if (c) return c;
  if (!play.playerNode) return null;
  if (play.player?.alive && play.player.name === play.playerNode) return play.player;
  return play.g.all(play.playerNode)[0] ?? null;
}

const SWIPES: Record<string, string> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' };

/** One frame: what's pressed set as the runtime's own input would set it, the game stepped, the camera after it. */
function step(play: Play, held: Held) {
  const q = play.q;
  q.dt = 1 / 60;
  q.realDt = 1 / 60;
  const keys = new Set(held.keys);
  const pressed = new Set<string>(), released = new Set<string>();
  for (const k of keys) if (!play.prev.has(k)) pressed.add(k);
  for (const k of play.prev) if (!keys.has(k)) released.add(k);
  q.keys = keys;
  q.pressedIn = pressed;
  q.releasedIn = released;
  play.prev = new Set(keys);
  // (an arrow key newly pressed is a swipe, as on a keyboard)
  for (const k of pressed) if (SWIPES[k]) { try { q.swipeTo(SWIPES[k]); } catch { /* fine */ } }
  for (const a of held.actions ?? []) q.buttonActsIn.add(a);
  let tap = held.tap;
  // (💬 a story waiting for a tap: tapped on, now and then)
  if (!tap && q.story?.pause && play.frames % 20 === 0) { tap = { x: q.cam.x + 10, y: q.cam.y + 10 }; play.storyTaps++; }
  if (tap) {
    const z = q.cam.zoom || 1;
    q.tapped = { x: tap.x, y: tap.y, sx: (tap.x - q.cam.x) * z, sy: (tap.y - q.cam.y) * z };
    q.tapDownIn = true;
    q.pointer = { x: tap.x, y: tap.y, down: true };
  } else if (q.pointer.down) q.pointer = { x: q.pointer.x, y: q.pointer.y, down: false };
  const t0 = now();
  try { q.update(); } catch (err) { play.broke = (err as Error)?.message ?? String(err); }
  const ms = now() - t0;
  play.msSum += ms;
  if (ms > play.msMost) { play.msMost = ms; play.msMostAt = play.g.time; }
  try { q.stepCamera(1 / 60); } catch { /* (a camera that can't step: nothing drawn anyway) */ }
  play.frames++;
}

/** After each frame: the player (gone?), what it touches, copies falling out of the room, how many there are. */
function watch(play: Play) {
  const q = play.q, g = play.g, t = g.time;
  const was = play.player;
  const me = playerNow(play);
  if (was && !was.alive && !play.died) {
    const b = { x: was.x - 2, y: was.y - 2, w: was.w + 4, h: was.h + 4 };
    play.died = { t, touching: [...new Set(q.instances.filter((i) => i.alive && i !== was && overlaps(b, i)).map((i) => i.name))] };
  }
  play.player = me;
  if (me) {
    const s = play.spot;
    if (!s) play.spot = { x0: me.x, x1: me.x, y0: me.y, y1: me.y };
    else { s.x0 = Math.min(s.x0, me.x); s.x1 = Math.max(s.x1, me.x); s.y0 = Math.min(s.y0, me.y); s.y1 = Math.max(s.y1, me.y); }
    if (play.frames % 3 === 0) for (const i of q.instances) if (i.alive && i !== me && overlaps(me, i) && safeTouch(me, i)) play.touched.add(i.name);
  }
  if (play.frames % 30 !== 0) return;
  const W = g.width, H = g.height;
  let alive = 0;
  const counts = new Map<string, number>();
  for (const i of q.instances) {
    if (!i.alive) continue;
    alive++;
    play.seen.add(i.name);
    counts.set(i.name, (counts.get(i.name) ?? 0) + 1);
    if (i.obj.gui) continue;
    const far = Math.max(0, -(i.x + i.w), i.x - W, -(i.y + i.h), i.y - H);
    const o = play.out.get(i.id);
    if (far > OUT_MARGIN) {
      if (!o) play.out.set(i.id, { node: i.name, since: t, far, done: false, player: i === me });
      else if (!o.done && t - o.since >= OUT_SECONDS && far > o.far + 20) {
        o.done = true;
        if (o.player || i === me) play.playerFell ??= t;
        else { const f = play.fell.get(o.node); if (f) f.count++; else play.fell.set(o.node, { count: 1, at: o.since }); }
      }
    } else if (o && !o.done) play.out.delete(i.id);
  }
  if (alive > play.most) { play.most = alive; play.mostAt = t; play.mostNode = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''; }
}
const safeTouch = (a: GameInstance, b: GameInstance) => { try { return a.touches(b); } catch { return false; } };

/** Has the play ended -- won, lost, left the room, started it again, broken? (null: it goes on) */
function endOf(cx: Cx, play: Play): { outcome: Outcome; words: string } | null {
  const g = play.g, q = play.q, at = `${r1(g.time)} s`;
  if (play.broke) return { outcome: 'broke', words: `the game stopped with an error at ${at}: ${play.broke}` };
  if (g.isOver) {
    const how = g.result === 'won' ? 'won' : 'lost';
    return { outcome: how, words: `${how} at ${at}: ${whyEnded(cx, play, how)}` };
  }
  const going = q.going;
  if (going) {
    if (going.to === play.index) return { outcome: 'restarted', words: `the room started again at ${at}` };
    const to = cx.rooms[going.to]?.name ?? `room ${going.to + 1}`;
    return going.t < 0
      ? { outcome: 'won', words: `won at ${at} (a You win block): on to ${to}` }
      : { outcome: 'left', words: `left for ${to} at ${at}` };
  }
  return null;
}
/** Why it ended: the rules met now, or a block. */
function whyEnded(cx: Cx, play: Play, how: 'won' | 'lost'): string {
  const side = how === 'won' ? 'win' : 'lose';
  const r = play.g.rulesNow;
  const met = (r?.[side] ?? []).filter((x) => { if (x.off) return false; try { return play.g.ruleMet(x, side); } catch { return false; } });
  if (met.length) return met.map((x) => ruleWords(cx, x, side)).join(' and ');
  const text = play.q.overText;
  return `a ${how === 'won' ? 'You win' : 'Game over'} block${text ? ` (“${text}”)` : ''}`;
}

/** What a play left in its log: errors thrown by event code (the node and the event), code that can't be read, warnings. */
function readLogs(cx: Cx, play: Play, by: PlaytestFinding['by'], way: string) {
  const room = cx.rooms[play.index];
  const names = [...cx.byName.keys()].sort((a, b) => b.length - a.length);
  for (const l of play.logs) {
    if (l.kind !== 'error') continue;
    const m = /^(Error|Code error) in ([\s\S]*)$/.exec(l.msg);
    if (m) {
      const rest = m[2];
      const name = names.find((n) => rest.startsWith(`${n} › `));
      const o = name ? cx.byName.get(name) : undefined;
      const tail = o ? rest.slice(o.name.length + 3) : rest;
      const parts = /^([\s\S]*? #\d+): ([\s\S]*)$/.exec(tail);
      const label = parts ? parts[1] : tail, said = parts ? parts[2] : '';
      const ev = o ? eventAt(cx, o, label) : null;
      const thrown = m[1] === 'Error';
      find(cx, {
        rule: thrown ? 'throws' : 'code-error', key: `${o?.id ?? name ?? '?'}:${label}`, by, at: l.t, level: 'error',
        where: { room: room.id, ...(o ? { node: o.id } : {}), ...(ev?.event !== undefined ? { event: ev.event } : {}), ...(ev?.behaviour ? { behaviour: ev.behaviour } : {}) },
        text: thrown
          ? `${o ? named(o) : name ?? 'A node'}’s ${ev?.words ?? label} event throws an error${said ? `: “${said}”` : ''} (in ${room.name}, at ${r1(l.t)} s, ${way}).`
          : `${o ? named(o) : name ?? 'A node'}’s ${ev?.words ?? label} event can’t be read as code${said ? `: “${said}”` : ''} -- it never runs.`,
      });
      continue;
    }
    // ("No sound called" a sound of the maker's own: the copy played has no sounds -- ours, not the game's)
    const snd = /^No sound called "([^"]*)"/.exec(l.msg);
    if (snd && cx.sounds.has(snd[1].toLowerCase().replace(/\.[a-z0-9]{2,4}$/, ''))) continue;
    find(cx, { rule: 'said', key: `${room.id}:${l.msg}`, by, at: l.t, level: 'warning', where: { room: room.id }, text: `While ${room.name} played (${way}), the game said: “${l.msg}”` });
  }
}
/** An event of a node, by the runtime's label for it ("step #2", "🧲 Health & damage › stepEnd #3"): its place and words. */
function eventAt(cx: Cx, o: ObjectDef, label: string): { event?: number; behaviour?: string; words: string } {
  const n = Number(/#(\d+)$/.exec(label)?.[1] ?? 0);
  if (label.startsWith('🧲 ')) {
    const [group, type] = label.slice(3).replace(/ #\d+$/, '').split(' › ');
    const def = Object.values(BEHAVIOUR_MAP).find((b) => b.name === group);
    return { behaviour: def?.id, words: `🧲 ${group} behaviour’s “${EVENT_MAP[type]?.label ?? type}”` };
  }
  if (label.startsWith('🧩 ')) {
    const [group, type] = label.slice(3).replace(/ #\d+$/, '').split(' › ');
    return { words: `🧩 ${group} mechanic’s “${EVENT_MAP[type]?.label ?? type}”` };
  }
  const ev = o.events[n - 1];
  if (!ev) return { words: label };
  let words = label;
  try { words = `“${eventTitle(ev)}”`; } catch { /* its label */ }
  return { event: n - 1, words };
}

// ============================================================
// 🎮 LEARNING THE CONTROLS
// ============================================================
/** How the player is driven (what the controls do to it). */
interface Probe {
  player: string | null;
  playable: boolean;
  /** walk: keys move it each way · side: a platformer's run and jump · drive: a car's · tap: a tap sends it there ·
   *  hop: it only jumps · place: nothing pressed moves it (seeking sets its place) · none: no player. */
  mode: 'walk' | 'side' | 'drive' | 'tap' | 'hop' | 'place' | 'none';
  right: string[]; left: string[]; up: string[]; down: string[]; jump: string[]; forward: string[]; turnL: string[]; turnR: string[];
  /** A tap makes it jump (not a key). */
  jumpTap?: boolean;
  /** Px a frame it moved, pressed. */
  speed: number;
  words: string;
}
/** The inputs tried, one at a time. */
const TRIES: { id: string; keys: string[] }[] = [
  { id: 'right', keys: ['ArrowRight', 'd'] },
  { id: 'left', keys: ['ArrowLeft', 'a'] },
  { id: 'up', keys: ['ArrowUp', 'w'] },
  { id: 'down', keys: ['ArrowDown', 's'] },
  { id: 'jump', keys: [' '] },
];
/** Where each copy was, frame by frame, as a control was held (cx, cy, heading). */
interface Trace { at: Map<number, Float32Array>; names: Map<number, string>; controlled: number }
/** Play the room: settle, then hold one input (null: nothing; a tap is made on the first frame) -- where each copy went. */
function* trace(cx: Cx, index: number, seed: number, held: Held | ((p: Play) => Held) | null, say: string): Generator<PlaytestProgress, Trace | null> {
  const play = startPlay(cx, index, seed, null);
  const room = cx.rooms[index].name;
  if ('error' in play) { cx.done += SETTLE_FRAMES + PROBE_FRAMES; return null; }
  try {
    for (let f = 0; f < SETTLE_FRAMES; f++) { if (!endOf(cx, play)) step(play, NOTHING); cx.done++; }
    yield { done: progress(cx), text: `${room} · 🎮 trying ${say}` };
    const tr: Trace = { at: new Map(), names: new Map(), controlled: play.g.controlled?.id ?? -1 };
    const h = typeof held === 'function' ? held(play) : held ?? NOTHING;
    for (let f = 0; f < PROBE_FRAMES; f++) {
      if (!endOf(cx, play)) step(play, f === 0 || !h.tap ? h : { keys: h.keys, actions: h.actions });
      for (const i of play.q.instances) {
        if (!i.alive) continue;
        let a = tr.at.get(i.id);
        if (!a) { a = new Float32Array(PROBE_FRAMES * 3).fill(NaN); tr.at.set(i.id, a); tr.names.set(i.id, i.name); }
        a[f * 3] = i.cx; a[f * 3 + 1] = i.cy; a[f * 3 + 2] = i.heading;
      }
      cx.done++;
    }
    return tr;
  } finally {
    readLogs(cx, play, 'probe', 'trying its controls');
    stopLive(cx);
  }
}
/** How one input moved each copy, against nothing pressed: at the end (dx, dy), its highest lift (rise < 0), its turn. */
function effect(base: Trace, tr: Trace, id: number): { dx: number; dy: number; rise: number; turn: number } {
  const a = base.at.get(id), b = tr.at.get(id);
  if (!a || !b) return { dx: 0, dy: 0, rise: 0, turn: 0 };
  let last = -1, rise = 0;
  for (let f = 0; f < PROBE_FRAMES; f++) {
    if (Number.isNaN(a[f * 3]) || Number.isNaN(b[f * 3])) continue;
    last = f;
    rise = Math.min(rise, b[f * 3 + 1] - a[f * 3 + 1]);
  }
  if (last < 0) return { dx: 0, dy: 0, rise: 0, turn: 0 };
  const turn = ((((b[last * 3 + 2] - a[last * 3 + 2]) % 360) + 540) % 360) - 180;
  return { dx: b[last * 3] - a[last * 3], dy: b[last * 3 + 1] - a[last * 3 + 1], rise, turn };
}

/** 🎮 Learn the controls: which copy they move, and how. */
function* learn(cx: Cx, index: number): Generator<PlaytestProgress, Probe> {
  const none: Probe = { player: null, playable: false, mode: 'none', right: [], left: [], up: [], down: [], jump: [], forward: [], turnL: [], turnR: [], speed: 0, words: 'no player: nothing is 🎮 Playable, and nothing I pressed moved anything' };
  const seed = seedFor(cx, index, 'probe');
  const base = yield* trace(cx, index, seed, null, 'its controls');
  if (!base) { cx.done += (SETTLE_FRAMES + PROBE_FRAMES) * (TRIES.length + 1); return none; }
  const tries = new Map<string, Trace>();
  for (const t of TRIES) {
    if (aborted(cx)) return none;
    const tr = yield* trace(cx, index, seed, { keys: t.keys }, t.id === 'jump' ? 'Space' : `the ${t.id} key`);
    if (tr) tries.set(t.id, tr);
  }
  // who: the copy controlled -- else (nothing 🎮 Playable) the copy the keys moved most
  let who = base.controlled;
  if (who < 0) {
    let best = 0;
    for (const id of base.at.keys()) {
      let sum = 0;
      for (const tr of tries.values()) { const e = effect(base, tr, id); sum += Math.hypot(e.dx, e.dy) + Math.abs(e.rise) * 0.5; }
      if (sum > best) { best = sum; who = id; }
    }
    if (best < MIN_MOVE) who = -1;
  }
  // 👆 and a tap: to its right (a tap that sends it there moves it toward the tap; one that makes it jump lifts it)
  const zero = { dx: 0, dy: 0, rise: 0, turn: 0 };
  let tapE = zero;
  if (who >= 0) {
    const tr = yield* trace(cx, index, seed, (play) => {
      const me = play.q.instances.find((i) => i.id === who);
      return me ? { keys: [], tap: { x: Math.min(play.g.width - 4, me.cx + 160), y: me.cy } } : NOTHING;
    }, 'a tap');
    if (tr) tapE = effect(base, tr, who);
  } else cx.done += SETTLE_FRAMES + PROBE_FRAMES;
  if (who < 0) return none;
  const name = base.names.get(who) ?? null;
  const playable = !!(name && cx.byName.get(name)?.playable);
  const e = Object.fromEntries(TRIES.map((t) => [t.id, tries.has(t.id) ? effect(base, tries.get(t.id)!, who) : zero])) as Record<string, ReturnType<typeof effect>>;
  const keysOf = (id: string) => TRIES.find((t) => t.id === id)?.keys ?? [];
  const say = (id: string) => ({ right: '→', left: '←', up: '↑', down: '↓', jump: 'Space', tap: 'a tap' } as Record<string, string>)[id] ?? id;
  const p: Probe = { ...none, player: name, playable, speed: Math.max(Math.abs(e.right.dx), Math.abs(e.left.dx), Math.abs(e.up.dy), Math.abs(e.down.dy)) / PROBE_FRAMES };
  const hOk = e.right.dx > MIN_MOVE && e.left.dx < -MIN_MOVE;
  const vOk = e.down.dy > MIN_MOVE && e.up.dy < -MIN_MOVE;
  // (what lifts it -- Space, ↑ or a tap -- when ↓ doesn't move it down: a jump)
  const lifts = [{ id: 'jump', rise: e.jump.rise }, { id: 'up', rise: e.up.rise }, { id: 'tap', rise: tapE.rise }].filter((x) => x.rise < -MIN_RISE).sort((a, b) => a.rise - b.rise);
  const jumpBy = vOk ? null : lifts[0]?.id ?? null;
  const jump = (to: Probe) => { if (jumpBy === 'tap') to.jumpTap = true; else to.jump = keysOf(jumpBy!); };
  const goes = TRIES.map((t) => ({ id: t.id, ...e[t.id] })).filter((x) => Math.hypot(x.dx, x.dy) > MIN_MOVE).sort((a, b) => Math.hypot(b.dx, b.dy) - Math.hypot(a.dx, a.dy));
  if (hOk && vOk) return Object.assign(p, { mode: 'walk', right: keysOf('right'), left: keysOf('left'), up: keysOf('up'), down: keysOf('down'), words: '→ ← ↑ ↓ (and WASD) move it' });
  if (hOk && jumpBy) { Object.assign(p, { mode: 'side', right: keysOf('right'), left: keysOf('left'), words: `→ ← run, ${say(jumpBy)} jumps (a platformer)` }); jump(p); return p; }
  // 🚗 a car's: one key drives it, and with it ← or → turn the way it goes (pressed together, against driving alone)
  if (goes.length && !hOk) {
    const fwd = goes[0];
    const sides = fwd.id === 'left' || fwd.id === 'right' ? ['up', 'down'] : ['left', 'right'];
    const alone = tries.get(fwd.id);
    const turnOf: Record<string, number> = {};
    for (const side of sides) {
      if (aborted(cx) || !alone) break;
      const tr = yield* trace(cx, index, seed, { keys: [...keysOf(fwd.id), ...keysOf(side)] }, `${say(fwd.id)} with ${say(side)}`);
      if (tr) turnOf[side] = effect(alone, tr, who).turn;
    }
    const l = sides.find((x) => (turnOf[x] ?? 0) > MIN_TURN), r = sides.find((x) => (turnOf[x] ?? 0) < -MIN_TURN);
    if (l || r) {
      p.speed = Math.hypot(fwd.dx, fwd.dy) / PROBE_FRAMES;
      return Object.assign(p, { mode: 'drive', forward: keysOf(fwd.id), turnL: l ? keysOf(l) : [], turnR: r ? keysOf(r) : [], words: `${say(fwd.id)} drives it, ${[l, r].filter(Boolean).map((x) => say(x!)).join(' and ')} turn it (a car’s steering)` });
    }
  } else cx.done += 2 * (SETTLE_FRAMES + PROBE_FRAMES);
  if (hOk || vOk) {
    Object.assign(p, { mode: 'walk', ...(hOk ? { right: keysOf('right'), left: keysOf('left') } : { up: keysOf('up'), down: keysOf('down') }), words: hOk ? '→ ← move it (↑ ↓ don’t)' : '↑ ↓ move it (→ ← don’t)' });
    if (jumpBy && !vOk) { jump(p); p.words += `, ${say(jumpBy)} jumps`; }
    return p;
  }
  if (tapE.dx > MIN_MOVE && tapE.dx > Math.abs(tapE.dy)) return Object.assign(p, { mode: 'tap', words: 'a tap sends it there' });
  if (jumpBy) { Object.assign(p, { mode: 'hop', words: `${say(jumpBy)} makes it jump; nothing moves it along` }); jump(p); return p; }
  return Object.assign(p, { mode: 'place', words: 'nothing I pressed moved it: to seek, I set its place myself' });
}

// ============================================================
// ▶ 3. THE WAYS OF PLAYING
// ============================================================
/** Decides what's pressed each frame (and, once it's over, says how it went). */
interface Mind {
  next(play: Play): Held;
  /** Nothing left to do (seeking: every goal gone to). */
  done: boolean;
  say(): string[];
  /** Not played, and why. */
  skip?: string;
  /** (seeking) What it touched that stayed where it was. */
  stays?: Set<string>;
}

/** 🧍 Nothing pressed. */
const stillMind = (): Mind => ({ next: () => NOTHING, done: false, say: () => [] });

/** 🎲 At random: the arrow keys (the joystick with them), Space, taps, actions, the game's own keys -- each held a
 *  moment (a quarter of a second to a second and a bit; a tap is one frame of it). Taps come more often when a tap is
 *  what moves the player. */
function wanderMind(cx: Cx, probe: Probe, bot: () => number): Mind {
  const dirs = [['ArrowRight', 'd'], ['ArrowLeft', 'a'], ['ArrowUp', 'w'], ['ArrowDown', 's']];
  const actions = (cx.p.settings.actions ?? []).map((a) => a.name).filter(Boolean);
  const own = new Set<string>();
  for (const a of cx.p.settings.actions ?? []) for (const k of a.keys ?? []) own.add(keyCode(k));
  for (const list of cx.evs.values()) for (const e of list) if (['keyPress', 'keyHold', 'keyRelease'].includes(e.ev.type) && e.ev.param) own.add(keyCode(e.ev.param));
  const extra = [...own].filter((k) => !dirs.flat().includes(k) && k !== ' ');
  // (GAME TUNING: the share of each kind of press -- moving most, then jumping, tapping, actions, the game's own keys)
  const taps = probe.mode === 'tap' ? 0.35 : 0.12;
  let held: Held = NOTHING, left = 0;
  const pick = <T>(list: T[]) => list[Math.floor(bot() * list.length)];
  return {
    done: false,
    say: () => [],
    next(play) {
      if (left-- > 0) return held.tap ? { keys: held.keys, actions: held.actions } : held;
      left = 15 + Math.floor(bot() * 55);
      let r = bot();
      const dir = () => { const a = pick(dirs); return bot() < 0.35 ? [...a, ...pick(dirs.filter((d) => d !== a && d[0] !== opposite(a[0])))] : a; };
      if (r < taps) {
        const q = play.q, z = q.cam.zoom || 1;
        held = { keys: [], tap: { x: q.cam.x + (bot() * q.viewW) / z, y: q.cam.y + (bot() * q.viewH) / z } };
        return held;
      }
      r = (r - taps) / (1 - taps);
      if (r < 0.5) held = { keys: dir() };
      else if (r < 0.68) held = { keys: [' ', ...(bot() < 0.7 ? pick(dirs) : [])] };
      else if (r < 0.8 && actions.length) held = { keys: [], actions: [pick(actions)] };
      else if (r < 0.9 && extra.length) held = { keys: [pick(extra)] };
      else held = NOTHING;
      return held;
    },
  };
}
const opposite = (k: string) => ({ ArrowRight: 'ArrowLeft', ArrowLeft: 'ArrowRight', ArrowUp: 'ArrowDown', ArrowDown: 'ArrowUp' } as Record<string, string>)[k] ?? '';

/** 🧭 To each goal in turn by a path on the grid, pressing what the controls read (or, when nothing moves it, setting its place). */
function seekMind(cx: Cx, rl: RoomLook, probe: Probe, bot: () => number): Mind {
  const reached: string[] = [], gaveUp: string[] = [];
  const stays = new Set<string>();
  const mind: Mind = {
    done: false, next: () => NOTHING, stays,
    // (what it says about the way it went, once it's over)
    say: () => [
      reached.length ? `got to ${[...new Set(reached)].map((n) => named(cx.byName.get(n), n)).join(', ')}` : '',
      stays.size ? `touched ${[...stays].map((n) => named(cx.byName.get(n), n)).join(', ')} and ${stays.size === 1 ? 'it' : 'they'} stayed` : '',
      gaveUp.length ? `gave up on ${gaveUp.join(', ')}` : '',
      probe.mode === 'place' ? 'its place set by me: nothing pressed moved it' : '',
    ].filter(Boolean),
  };
  if (!probe.player) { mind.skip = 'no player to steer (nothing is 🎮 Playable, and nothing I pressed moved anything)'; return mind; }
  if (probe.mode === 'hop') { mind.skip = `its controls only make ${probe.player} jump: there’s no steering it to a goal`; return mind; }
  if (!rl.goals.length) { mind.skip = 'nothing to go to (no reach or clear rule, nothing to pick up, no door)'; return mind; }
  const done = new Set<number>();
  let target: GameInstance | null = null, kind: RoomLook['goals'][number]['kind'] = 'reach';
  let best = Infinity, bestAt = 0, touchFor = 0, frame = 0, idle = 0;
  let way: { x: number; y: number }[] | null = null, wayAt = -999, wayFor = { x: 0, y: 0 }, wayI = 0;
  let map: { m: WalkMap; key: string; at: number } | null = null;
  let jumpFor = 0, jumpRest = 0, wiggle = 0, wiggleHeld: Held = NOTHING;
  const lastX: number[] = [];
  const choose = (play: Play, me: GameInstance) => {
    for (const goal of rl.goals) {
      let near: GameInstance | null = null, nd = Infinity;
      for (const i of play.q.instances) {
        if (!i.alive || i === me || done.has(i.id) || !countsAs(cx, i.obj, goal.names) || i.obj === me.obj) continue;
        const d = Math.hypot(i.cx - me.cx, i.cy - me.cy);
        if (d < nd) { nd = d; near = i; }
      }
      if (near) { kind = goal.kind; return near; }
    }
    return null;
  };
  mind.next = (play) => {
    frame++;
    const me = playerNow(play);
    if (!me) return NOTHING;
    if (target && (!target.alive || done.has(target.id))) {
      // (gone as the player got to it -- taken in the frame they touched: got to)
      const b = { x: me.x - 6, y: me.y - 6, w: me.w + 12, h: me.h + 12 };
      if (!target.alive && overlaps(b, target) && !reached.includes(target.name)) reached.push(target.name);
      target = null;
    }
    if (!target) {
      target = choose(play, me);
      best = Infinity; bestAt = frame; touchFor = 0; way = null;
      // (none now: one may yet be made -- it waits two seconds for one before it's done)
      if (!target) { if (++idle > 120) mind.done = true; return NOTHING; }
      idle = 0;
    }
    const t = target;
    // touching it: taken (gone) -- or, after a while with nothing happening, done with
    if (safeTouch(me, t)) {
      if (!reached.includes(t.name)) reached.push(t.name);
      if (++touchFor > TOUCH_DONE_FRAMES) {
        done.add(t.id);
        if (kind === 'clear' || kind === 'pick') stays.add(t.name);
        target = null;
      }
      return NOTHING;
    }
    touchFor = 0;
    // 🗺 its way there (found again when the target moves, and every third of a second)
    const walls = stoppedByTiles(me.obj) && !play.g.is3d;
    let wp = { x: t.cx, y: t.cy };
    if (walls) {
      const key = `${Math.round(me.w)}x${Math.round(me.h)}`;
      if (!map || map.key !== key || (cx.setsTiles && frame - map.at > 60)) {
        const W = play.g.width, H = play.g.height;
        const names = wallNodes(me.obj);
        const blockers = names.length ? play.q.instances.filter((i) => i.alive && i !== t && countsAs(cx, i.obj, names)).map((i) => ({ x: i.x, y: i.y, w: i.w, h: i.h })) : [];
        const m = walkMap(solidOf(cx, play.g.roomTiles, W, H), W, H, me.w, me.h, blockers);
        map = m ? { m, key, at: frame } : null;
      }
      if (map && (!way || frame - wayAt > 20 || Math.hypot(t.cx - wayFor.x, t.cy - wayFor.y) > 20)) {
        const s = placeNear(map.m, me.cx, me.cy);
        way = s >= 0 ? wayTo(map.m, s, { x: t.x, y: t.y, w: t.w, h: t.h }) : null;
        wayAt = frame; wayFor = { x: t.cx, y: t.cy }; wayI = 0;
        if (!way) { done.add(t.id); gaveUp.push(`${named(t.obj)} (no way there on the map)`); target = null; return NOTHING; }
      }
      if (way) {
        while (wayI < way.length - 1 && Math.hypot(way[wayI].x - me.cx, way[wayI].y - me.cy) < Math.max(3, probe.speed * 1.5)) wayI++;
        wp = wayI >= way.length - 1 ? { x: t.cx, y: t.cy } : way[wayI];
      }
    }
    // no nearer for a while: wiggle, then give it up
    const left = (way ? way.length - wayI : 0) * 10 + Math.hypot(t.cx - me.cx, t.cy - me.cy);
    if (left < best - 4) { best = left; bestAt = frame; }
    if (frame - bestAt > GIVE_UP_SECONDS * 60) {
      done.add(t.id);
      gaveUp.push(`${named(t.obj)} (stuck at ${Math.round(me.cx)}, ${Math.round(me.cy)})`);
      target = null;
      return NOTHING;
    }
    if (wiggle > 0) { wiggle--; return wiggleHeld; }
    if (frame - bestAt > GIVE_UP_SECONDS * 30 && frame - bestAt < GIVE_UP_SECONDS * 30 + 2 && probe.mode !== 'place') {
      wiggle = 25;
      const dirs = [...probe.right, ...probe.left, ...probe.up, ...probe.down].length ? [probe.right, probe.left, probe.up, probe.down].filter((k) => k.length) : [probe.forward];
      wiggleHeld = { keys: [...dirs[Math.floor(bot() * dirs.length)], ...(probe.jump.length && bot() < 0.5 ? probe.jump : [])] };
      return wiggleHeld;
    }
    return steer(probe, play, me, wp, { x: t.cx, y: t.cy });
  };
  // (the steering: how the controls take it toward a point)
  const steer = (pr: Probe, play: Play, me: GameInstance, wp: { x: number; y: number }, goal: { x: number; y: number }): Held => {
    const dx = wp.x - me.cx, dy = wp.y - me.cy;
    const dz = Math.max(1.5, pr.speed * 0.6);
    const keys: string[] = [];
    switch (pr.mode) {
      case 'walk':
        if (pr.right.length && dx > dz) keys.push(...pr.right); else if (pr.left.length && dx < -dz) keys.push(...pr.left);
        if (pr.down.length && dy > dz) keys.push(...pr.down); else if (pr.up.length && dy < -dz) keys.push(...pr.up);
        if (!pr.up.length && !pr.down.length && Math.abs(dx) <= dz) { const gx = goal.x - me.cx; if (gx > dz) keys.push(...pr.right); else if (gx < -dz) keys.push(...pr.left); }
        return { keys };
      case 'side': {
        lastX.push(me.x); if (lastX.length > 8) lastX.shift();
        const gx = Math.abs(dx) > dz ? dx : goal.x - me.cx;
        if (gx > dz) keys.push(...pr.right); else if (gx < -dz) keys.push(...pr.left);
        const blocked = keys.length > 0 && lastX.length >= 8 && Math.abs(lastX[lastX.length - 1] - lastX[0]) < 1;
        if (jumpFor > 0) { jumpFor--; keys.push(...pr.jump); }
        else if (jumpRest > 0) jumpRest--;
        else if (dy < -me.h * 0.6 || blocked) {
          jumpFor = 14; jumpRest = 6;
          // (a tap makes it jump: one tap, on it)
          if (pr.jumpTap) return { keys, tap: { x: me.cx, y: me.cy } };
          keys.push(...pr.jump);
        }
        return { keys };
      }
      case 'drive': {
        const want = play.g.pointDirection(me.cx, me.cy, wp.x, wp.y);
        const d = play.g.angleDifference(want, me.heading);
        if (d > 12 && pr.turnL.length) keys.push(...pr.turnL); else if (d < -12 && pr.turnR.length) keys.push(...pr.turnR);
        if (Math.abs(d) < 75) keys.push(...pr.forward);
        return { keys };
      }
      case 'tap':
        return frame % 24 === 1 ? { keys: [], tap: { x: wp.x, y: wp.y } } : NOTHING;
      case 'place': {
        // (nothing pressed moves it: its place is set along the way, at the speed it could be seen to go -- or 3 px a frame)
        const v = Math.max(2, pr.speed || 3), d = Math.hypot(dx, dy);
        if (d > 0.01) { const k = Math.min(v, d) / d; me.x += dx * k; me.y += dy * k; }
        me.hspeed = 0; me.vspeed = 0;
        return NOTHING;
      }
      default: return NOTHING;
    }
  };
  return mind;
}

/** ▶ Play the room one way, for so many seconds: how it went, and what it found on the way. */
function* playWay(cx: Cx, index: number, rl: RoomLook, probe: Probe, way: Strategy): Generator<PlaytestProgress, PlayRun> {
  const room = cx.rooms[index];
  const frames = Math.round(cx.seconds * 60);
  const info = STRATEGIES.find((s) => s.id === way)!;
  const label = `${info.icon} ${info.name.toLowerCase()}`;
  const run: PlayRun = { strategy: way, outcome: 'played', at: 0, words: '', frames: 0, msMean: 0, msMost: 0, touched: [], seen: [] };
  const bot = dice(seedFor(cx, index, `bot:${way}`));
  const mind = way === 'still' ? stillMind() : way === 'wander' ? wanderMind(cx, probe, bot) : seekMind(cx, rl, probe, bot);
  if (mind.skip) { cx.done += frames; return { ...run, outcome: 'skipped', words: `not played: ${mind.skip}` }; }
  const play = startPlay(cx, index, seedFor(cx, index, `game:${way}`), probe.playable ? null : probe.player);
  if ('error' in play) {
    cx.done += frames;
    find(cx, { rule: 'wont-start', key: room.id, by: way, level: 'error', where: { room: room.id }, text: `${room.name} couldn’t be started: “${play.error}”.` });
    return { ...run, outcome: 'broke', words: `it couldn’t start: ${play.error}` };
  }
  let end: { outcome: Outcome; words: string } | null = null;
  try {
    for (let f = 0; f < frames; f++) {
      let held = NOTHING;
      try { held = mind.next(play); } catch { held = NOTHING; }
      step(play, held);
      watch(play);
      end = endOf(cx, play);
      if (end || mind.done) { cx.done += frames - f - 1; break; }
      cx.done++;
      if (f % CHUNK === CHUNK - 1) {
        yield { done: progress(cx), text: `${room.name} · ${info.icon} ${info.name} · ${Math.floor(play.g.time)} s of ${cx.seconds}` };
        if (aborted(cx)) { end = { outcome: 'cancelled', words: `stopped at ${r1(play.g.time)} s (cancelled)` }; break; }
      }
    }
  } finally {
    readLogs(cx, play, way, `${label}`);
    stopLive(cx);
  }
  const t = play.g.time;
  run.at = r1(t);
  run.frames = play.frames;
  run.msMean = r2(play.frames ? play.msSum / play.frames : 0);
  run.msMost = r2(play.msMost);
  run.outcome = end?.outcome ?? 'played';
  run.touched = [...play.touched];
  run.seen = [...play.seen];
  const said = mind.say();
  const went = said.length ? ` (${said.join('; ')})` : '';
  const wins = (rulesOf(cx, room)?.win ?? []).some((r) => !r.off);
  run.words = end ? `${end.words}${went}`
    : mind.done ? `went to each goal by ${r1(t)} s${said.length ? `: ${said.join('; ')}` : ''} -- ${wins ? `${room.name} wasn’t won` : `nothing wins ${room.name}: it has no win rule`}`
      : `played all ${cx.seconds} s: still going${went}`;
  notice(cx, play, way, label, run, rl, probe, mind);
  return run;
}

/** What a play showed: the player gone or fallen out, copies falling, won / lost on its own, stuck, slow. */
function notice(cx: Cx, play: Play, way: Strategy, label: string, run: PlayRun, rl: RoomLook, probe: Probe, mind: Mind) {
  const room = cx.rooms[play.index];
  const pn = probe.player ? cx.byName.get(probe.player) : rl.player?.node;
  const who = pn ? named(pn) : 'The player';
  const at = (t: number) => `${r1(t)} s`;
  // 💥 the game itself stopped (not an event's error: those are in its log)
  if (play.broke) {
    find(cx, { rule: 'crash', key: `${room.id}:${play.broke}`, by: way, at: run.at, level: 'error', where: { room: room.id }, text: `${room.name} stopped with an error at ${at(run.at)} (${label}): “${play.broke}”. The game can’t go on from there.` });
  }
  // 🍎 copies falling out of the room for good
  for (const [name, f] of play.fell) {
    const o = cx.byName.get(name);
    find(cx, {
      rule: 'falls-out', key: `${room.id}:${o?.id ?? name}`, by: way, at: f.at, level: 'warning', where: { room: room.id, ...(o ? { node: o.id } : {}) },
      text: `${f.count === 1 ? `A ${named(o, name)}` : `${f.count} copies of ${named(o, name)}`} left ${room.name} and kept going, never destroyed (from ${at(f.at)}, ${label}): ${f.count === 1 ? 'it goes' : 'they go'} on costing time every frame.`,
      fix: o ? { label: `🗑 Destroy a ${o.name} when it leaves the room`, ops: [{ op: 'block.add', node: { id: o.id }, event: { type: 'offscreen' }, block: 'destroySelf', ensure: {} }] } : undefined,
    });
  }
  if (play.playerFell !== null && run.outcome !== 'lost' && run.outcome !== 'restarted') {
    find(cx, {
      rule: 'player-falls-out', key: room.id, by: way, at: play.playerFell, level: 'warning', where: { room: room.id, ...(pn ? { node: pn.id } : {}) },
      text: `${who} left ${room.name} for good at ${at(play.playerFell)} (${label}), and nothing happened: no rule loses it, nothing puts it back.`,
      fix: { label: '💀 Set how this room is lost', workflow: 'pf.win-lose' },
    });
  }
  // 🧍 on its own: lost, won, the player gone
  if (way === 'still') {
    if (run.outcome === 'lost' || run.outcome === 'restarted') {
      find(cx, { rule: 'lost-standing', key: room.id, by: way, at: run.at, level: run.at < 2 ? 'warning' : 'tip', where: { room: room.id }, text: `Standing still, ${room.name} ${run.outcome === 'lost' ? 'was lost' : 'started again'} at ${at(run.at)}${run.at < 2 ? ' -- almost at once' : ''}: ${run.words.replace(/^[^:]*: /, '')}.` });
    } else if (run.outcome === 'won') {
      const byTime = /surviving/.test(run.words);
      find(cx, { rule: 'won-standing', key: room.id, by: way, at: run.at, level: byTime ? 'tip' : 'warning', where: { room: room.id }, text: `With nothing pressed, ${room.name} was won at ${at(run.at)}: ${run.words.replace(/^[^:]*: /, '')}.${byTime ? '' : ' Is it meant to be won without playing?'}` });
    } else if (run.outcome === 'left') {
      find(cx, { rule: 'left-standing', key: room.id, by: way, at: run.at, level: 'tip', where: { room: room.id }, text: `With nothing pressed, ${room.name} ${run.words}.` });
    }
    if (play.died && run.outcome !== 'lost') {
      find(cx, { rule: 'dies-standing', key: room.id, by: way, at: play.died.t, level: play.died.t < 2 ? 'warning' : 'tip', where: { room: room.id, ...(pn ? { node: pn.id } : {}) },
        text: `Standing still, ${who} was destroyed at ${at(play.died.t)}${play.died.touching.length ? ` (touching ${play.died.touching.map((n) => named(cx.byName.get(n), n)).join(', ')})` : ''}${play.died.t < 2 ? ' -- almost at once' : ''}.` });
    }
  }
  // 🎲 pressed at random for all that time, and it never moved
  if (way === 'wander' && probe.mode !== 'place' && probe.mode !== 'none' && play.spot && run.at > 3) {
    const s = play.spot;
    if (s.x1 - s.x0 < 4 && s.y1 - s.y0 < 4) {
      find(cx, { rule: 'stuck', key: room.id, by: way, level: 'warning', where: { room: room.id, ...(pn ? { node: pn.id } : {}) }, text: `${who} never moved in ${at(run.at)} of keys pressed at random in ${room.name}, though trying its controls showed ${probe.words}: it seems stuck where it starts.` });
    }
  }
  // 🧭 touched what it should collect, and it stayed
  const stays = mind.stays;
  const clears = new Set(rl.goals.filter((g) => g.kind === 'clear').flatMap((g) => g.names));
  for (const n of stays ?? []) {
    const o = cx.byName.get(n);
    if (!o || !countsAs(cx, o, [...clears])) continue;
    find(cx, { rule: 'not-collected', key: `${room.id}:${o.id}`, by: way, level: 'warning', where: { room: room.id, node: o.id }, text: `${room.name} is won when no ${named(o)} is left, but ${who} touched one and it stayed. If they’re meant to be collected, they need to go when touched.`, fix: { label: '🪙 Make them collectible', workflow: 'pf.collectibles' } });
  }
  // 📈 piling up
  if (play.most > PILE_UP) {
    find(cx, { rule: 'pile-up', key: room.id, by: way, at: play.mostAt, level: 'warning', where: { room: room.id }, text: `${play.most} copies were alive at once in ${room.name} by ${at(play.mostAt)} (${label}), most of them ${named(cx.byName.get(play.mostNode), play.mostNode)}: they pile up, and every frame gets slower.` });
  }
}

/** ⏳ Progress so far, 0..1. */
const progress = (cx: Cx) => Math.max(0, Math.min(1, cx.done / Math.max(1, cx.total)));
const aborted = (cx: Cx) => !!cx.opts.signal?.aborted;

// ============================================================
// 📋 ALL OF IT: each room looked at, its controls learned, played each way
// ============================================================
function* runAll(cx: Cx): Generator<PlaytestProgress, PlaytestReport> {
  const want = cx.opts.rooms?.length ? cx.opts.rooms.map((x) => String(x).trim().toLowerCase()) : null;
  const indexes = cx.rooms.map((_, k) => k).filter((k) => !want || want.includes(cx.rooms[k].id.toLowerCase()) || want.includes(cx.rooms[k].name.trim().toLowerCase()));
  const frames = Math.round(cx.seconds * 60);
  // (the controls tried: nothing, each of TRIES, a tap, and a car's two turns)
  cx.total = indexes.length * ((SETTLE_FRAMES + PROBE_FRAMES) * (TRIES.length + 4) + cx.strategies.length * frames + 1);
  const rooms: RoomReport[] = [];
  let cancelled = false;
  try {
    clearKept();
    const reachable = roomsReached(cx);
    for (const index of indexes) {
      const room = cx.rooms[index];
      yield { done: progress(cx), text: `${room.name} · 🗺 looking at its map` };
      const rl = lookAt(cx, index, reachable);
      cx.done += 1;
      const probe = yield* learn(cx, index);
      const report: RoomReport = { room: room.id, name: room.name, player: probe.player, controls: probe.words, runs: [] };
      rooms.push(report);
      if (rl.player && rl.player.how === 'playable' && probe.mode === 'place') {
        find(cx, { rule: 'no-controls', key: `${room.id}:${rl.player.node.id}`, by: 'probe', level: 'tip', where: { room: room.id, node: rl.player.node.id }, text: `Nothing I pressed (→ ← ↑ ↓, WASD, Space, a tap) moved ${named(rl.player.node)} in ${room.name}. If the player should move it, it needs controls.`, fix: { label: '🎮 Set up the player’s controls', workflow: 'pf.player-controls' } });
      }
      if (!rl.player?.copy && rl.player?.how === 'playable') {
        find(cx, { rule: 'carried-in', key: room.id, by: 'look', level: 'tip', where: { room: room.id }, text: `The player comes into ${room.name} from an earlier room (🔁), so it was played without one: start the playtest from that room to see it with the player.` });
      }
      for (const way of cx.strategies) {
        if (aborted(cx)) { cancelled = true; break; }
        report.runs.push(yield* playWay(cx, index, rl, probe, way));
      }
      settle(cx, index, rl, report);
      if (aborted(cx)) { cancelled = true; break; }
    }
  } finally {
    stopLive(cx);
    clearKept();
  }
  const order: Record<FindingLevel, number> = { error: 0, warning: 1, tip: 2 };
  const findings = [...cx.found.values()].sort((a, b) => order[a.level] - order[b.level]);
  const names = rooms.map((r) => r.name);
  const ways = cx.strategies.map((s) => STRATEGIES.find((x) => x.id === s)!.name.toLowerCase());
  return {
    findings, rooms, cancelled, seconds: cx.seconds, ms: Math.round(now() - cx.t0),
    did: !names.length ? 'It played nothing: no room has that name or id.' : `It played ${names.length === 1 ? names[0] : `${names.length} rooms`} ${ways.length === 1 ? `one way (${ways[0]})` : `${ways.length} ways (${ways.join(', ')})`} for ${cx.seconds} s each, with the arrow keys, WASD, Space, the joystick (the arrow keys drive it), taps and actions${cancelled ? ' -- until it was cancelled' : ''}.`,
    limits: [...PLAYTEST_LIMITS],
  };
}

/** After a room's play: what the play showed against what its map said, and how long its frames took. */
function settle(cx: Cx, index: number, rl: RoomLook, report: RoomReport) {
  const room = cx.rooms[index];
  // (what the map said can't be reached, the player got to while playing -- or said isn't there, was there: the map
  // was wrong -- walls that change, something that carries it, code that makes it -- so that's what's said instead)
  const touched = new Set(report.runs.flatMap((r) => r.touched)), seen = new Set(report.runs.flatMap((r) => r.seen));
  const won = report.runs.some((r) => r.outcome === 'won');
  for (const [name, id] of rl.unreached) {
    if (!touched.has(name) && !(won && rl.goals.some((g) => g.kind === 'reach' && g.names.includes(name)))) continue;
    const f = cx.found.get(id);
    if (!f) continue;
    cx.found.delete(id);
    find(cx, { rule: 'map-was-wrong', key: `${room.id}:${name}`, by: 'seek', level: 'tip', where: f.where, text: `The map of ${room.name} says ${named(cx.byName.get(name), name)} is closed in, but playing, the player got to it (walls that change, or something that carries it there).` });
  }
  for (const [name, id] of rl.absent) {
    if (!seen.has(name)) continue;
    const f = cx.found.get(id);
    if (!f) continue;
    cx.found.delete(id);
    find(cx, { rule: 'made-after-all', key: `${room.id}:${name}`, by: 'wander', level: 'tip', where: f.where, text: `Nothing I could read places or makes a ${named(cx.byName.get(name), name)} in ${room.name}, but one was there as it played: it’s made some way I can’t read.` });
  }
  // ⏱ frame time, over all of the room's play
  const played = report.runs.filter((r) => r.frames > 0);
  const frames = played.reduce((t, r) => t + r.frames, 0);
  if (!frames) return;
  const mean = played.reduce((t, r) => t + r.msMean * r.frames, 0) / frames;
  const most = Math.max(...played.map((r) => r.msMost));
  if (mean > SLOW_MS) {
    find(cx, { rule: 'slow', key: room.id, by: played[0].strategy, level: 'warning', where: { room: room.id }, text: `${room.name}’s frames took ${r1(mean)} ms each on average on this device -- before anything is drawn. A frame has 16.7 ms for everything, so it may stutter.` });
  } else if (most > SPIKE_MS) {
    find(cx, { rule: 'spike', key: room.id, by: played.find((r) => r.msMost === most)?.strategy ?? 'still', level: 'tip', where: { room: room.id }, text: `One of ${room.name}’s frames took ${Math.round(most)} ms on this device (most took ${r2(mean)} ms): a hitch a player would feel.` });
  }
}

/** What the copies it played kept on the device (their save, best score, stars, timers, slots): wiped. */
function clearKept() {
  let store: Storage | undefined;
  try { store = globalThis.localStorage; } catch { return; }
  if (!store) return;
  try {
    const keys: string[] = [];
    if (typeof store.key === 'function' && typeof store.length === 'number') {
      for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && k.includes(PLAYTEST_NAME)) keys.push(k); }
    }
    for (const pre of ['pocketforge-save:', 'pocketforge-best:', 'pocketforge-stars:', 'pocketforge-timers:']) keys.push(pre + PLAYTEST_NAME);
    for (const k of keys) store.removeItem(k);
  } catch { /* (a store that can't be read: nothing to wipe) */ }
}
