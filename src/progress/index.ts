// progress/index.ts
// ------------------------------------------------------------
// 🏅 CREATOR PROGRESS: optional XP, badges and Forge Coins, kept on this device and never inside a game.
//
// Joshua's rule (2026-11-29): "optional Creator XP / achievements / Forge Coins for cosmetics only -- never lock engine
// features, tutorials, templates, importing, exporting or saving behind rewards." So:
//   • it is ON by default, with an OFF switch: off, nothing is counted, nothing is shown, nothing is celebrated (the
//     record is kept as it was, for if it's switched back on);
//   • the editor tells it about MOMENTS (`earn('lesson.done', { id })`): a lesson finished, a game made, ▶ Play, an
//     export, a mechanic saved… Each is worth some XP (GAME TUNING below). It can't be farmed: the same thing twice is
//     counted once (a repeat is worth a small share, now and then), each kind of moment gives XP a few times a day at
//     most, and each one more the same day is worth a little less;
//   • XP makes LEVELS (a gentle curve), and BADGES (badges.ts) are earned by counts of moments;
//   • FORGE COINS come with XP, levels and badges, and buy COSMETICS ONLY: the editor's accent colour, a theme of its
//     panels, a profile icon, a celebration style. Purely visual. Nothing here answers "may I…?" for any part of
//     PocketForge: there is no such function (scripts/test-progress.mts checks).
//
// The record: localStorage 'pocketforge.progress.v1' (in memory only, when the device keeps nothing -- private
// browsing). Read once and kept in memory; written when it changes. A record that can't be read starts fresh.
//
// Pure apart from applyCosmetics() (which sets CSS variables on the page): no work at import time.
// ------------------------------------------------------------
import { BADGES, BADGE_MAP, type BadgeDef } from './badges';

export { BADGES, BADGE_MAP, type BadgeDef, type BadgeBy } from './badges';

// ============================================================
// ✨ Moments: what the editor tells progress about
// ============================================================

/** Every moment progress knows. The editor calls `earn(id, { id: … })` when one happens (see MOMENTS for when). */
export type MomentId =
  | 'lesson.done' | 'tutorial.done'
  | 'game.made' | 'game.played' | 'game.exported'
  | 'mechanic.saved' | 'command.made' | 'workflow.done' | 'check.clean' | 'pack.installed'
  | 'room.made' | 'asset.imported' | 'behaviour.added' | 'say.done';

/** What a moment is worth, and how often (all GAME TUNING). */
export interface MomentDef {
  id: MomentId;
  icon: string;
  /** In a line, for 🏅 Your progress › How XP is earned. */
  name: string;
  /** When the editor calls it (for whoever wires it in). */
  when: string;
  /** XP for the first one of the day. */
  xp: number;
  /** Counted at most this many times a day (XP; and, for moments without an id, badges too). */
  perDay: number;
  /** Each one more the same day is worth this share of the one before (left out: DAY_DECAY; 1: no less). */
  decay?: number;
  /** `detail.id` names the thing (a lesson, a mechanic, a game…): the same thing is counted once. */
  keyed?: boolean;
  /** The same thing again is worth this share of the XP -- once a day, AGAIN_MOST times in all (0 / left out: none). */
  again?: number;
}

/** Each one more of a kind the same day is worth this share of the one before. GAME TUNING. */
export const DAY_DECAY = 0.75;
/** How many times the same thing done again gives XP, in all (never twice the same day). GAME TUNING. */
export const AGAIN_MOST = 3;
/** Things remembered per moment (the oldest forgotten after): so the record stays small. GAME TUNING. */
export const KEYS_KEPT = 300;
/** Days remembered per moment (badges ask for 7 at most). GAME TUNING. */
export const DAYS_KEPT = 60;

/** ✨ The moments, and what each is worth. GAME TUNING (a two-minute lesson is the yardstick: 30 XP). */
export const MOMENTS: Record<MomentId, MomentDef> = {
  'lesson.done': { id: 'lesson.done', icon: '⏱', name: 'A two-minute lesson finished', when: 'a ⏱ lesson’s last step (the tutorial engine’s finish, a short tutorial)', xp: 30, perDay: 12, decay: 1, keyed: true, again: 0.2 },
  'tutorial.done': { id: 'tutorial.done', icon: '🎓', name: 'An Academy tutorial finished', when: 'a whole 🎓 Academy tutorial’s last step', xp: 120, perDay: 4, decay: 1, keyed: true, again: 0.2 },
  'game.made': { id: 'game.made', icon: '🌱', name: 'A new game started', when: '＋ New game, a template, File › New (not a duplicate or an import)', xp: 20, perDay: 3, keyed: true },
  'game.played': { id: 'game.played', icon: '▶️', name: 'A game played (▶ Play)', when: '▶ Play pressed in the editor', xp: 10, perDay: 1 },
  'game.exported': { id: 'game.exported', icon: '📦', name: 'A game exported', when: 'a game saved out as a .zip or a page to share', xp: 25, perDay: 2, keyed: true, again: 0.4 },
  'mechanic.saved': { id: 'mechanic.saved', icon: '🧩', name: 'A mechanic saved to your Library', when: 'a mechanic kept in 📚 My Library', xp: 25, perDay: 5, keyed: true },
  'command.made': { id: 'command.made', icon: '💬', name: 'A Say it command made', when: 'a custom Say it command saved', xp: 15, perDay: 6, keyed: true },
  'workflow.done': { id: 'workflow.done', icon: '🤝', name: 'A workflow finished with the Forge Assistant', when: 'the assistant’s workflow reaches its end', xp: 40, perDay: 3, keyed: true, again: 0.5 },
  'check.clean': { id: 'check.clean', icon: '✅', name: 'A check with no problems', when: 'the game check finds nothing wrong', xp: 15, perDay: 2, keyed: true, again: 0.34 },
  'pack.installed': { id: 'pack.installed', icon: '🎁', name: 'A pack installed', when: 'a pack added (words, Library)', xp: 15, perDay: 5, keyed: true },
  'room.made': { id: 'room.made', icon: '🚪', name: 'A room added to a game', when: 'a new room made', xp: 10, perDay: 3 },
  'asset.imported': { id: 'asset.imported', icon: '🖼', name: 'A picture, sound or model brought in', when: 'a picture, sound or model imported', xp: 10, perDay: 4 },
  'behaviour.added': { id: 'behaviour.added', icon: '🤖', name: 'A behaviour put on a node (each kind once)', when: 'a behaviour added to a node (id: the behaviour’s id)', xp: 10, perDay: 4, keyed: true },
  'say.done': { id: 'say.done', icon: '🪄', name: 'A Say it line done', when: 'a Say it line understood and applied', xp: 5, perDay: 6 },
};
/** Every moment's id, in MOMENTS' order. */
export const MOMENT_IDS = Object.keys(MOMENTS) as MomentId[];

/** What the editor may say about a moment: `id` names the thing (a lesson's id, a game's id, a mechanic's name…). */
export interface Detail { id?: string | number }

// ============================================================
// ⭐ Levels
// ============================================================

/** XP from level 1 to level 2. GAME TUNING (about three lessons). */
export const LEVEL_FIRST = 80;
/** Each level after needs this much more than the one before (a gentle curve). GAME TUNING. */
export const LEVEL_STEP = 20;
/** The highest level counted. */
export const LEVEL_TOP = 999;

/** The XP that reaches `level` (level 1: 0). */
export function xpToReach(level: number): number {
  const n = Math.max(0, Math.floor(level) - 1);
  return n * LEVEL_FIRST + (LEVEL_STEP * n * (n - 1)) / 2;
}

/** Where some XP stands: its level, the XP that level began at and the next begins at, and how far between. */
export interface LevelInfo { level: number; xp: number; from: number; to: number; into: number; need: number; share: number }

/** ⭐ The level `xp` reaches, and how far it is toward the next. */
export function levelOf(xp: number): LevelInfo {
  const x = Number.isFinite(xp) ? Math.max(0, xp) : 0;
  // (the curve's own answer, then put right by a step either way: never off by rounding)
  let level = Math.max(1, Math.floor(1 + (Math.sqrt((2 * LEVEL_FIRST - LEVEL_STEP) ** 2 + 8 * LEVEL_STEP * x) - (2 * LEVEL_FIRST - LEVEL_STEP)) / (2 * LEVEL_STEP)));
  while (level > 1 && xpToReach(level) > x) level--;
  while (level < LEVEL_TOP && xpToReach(level + 1) <= x) level++;
  level = Math.min(level, LEVEL_TOP);
  const from = xpToReach(level), to = xpToReach(level + 1);
  return { level, xp: x, from, to, into: x - from, need: to - from, share: Math.min(1, (x - from) / (to - from)) };
}

// ============================================================
// 🪙 Forge Coins, and the cosmetics they buy
// ============================================================

/** A coin for every this much XP. GAME TUNING. */
export const XP_PER_COIN = 10;
/** Coins for each level reached. GAME TUNING. */
export const LEVEL_COINS = 15;

/** What coins buy: looks, and nothing else. */
export type CosmeticKind = 'accent' | 'theme' | 'icon' | 'celebration';
/** The kinds, in the shop's order, with their names. */
export const COSMETIC_KINDS: { kind: CosmeticKind; icon: string; name: string; about: string }[] = [
  { kind: 'accent', icon: '🎨', name: 'Accent colours', about: 'the colour of the editor’s buttons, tabs and highlights' },
  { kind: 'theme', icon: '🌓', name: 'Themes', about: 'the shade of the editor’s panels' },
  { kind: 'icon', icon: '🙂', name: 'Profile icons', about: 'your picture on 🏅 Your progress and its celebrations' },
  { kind: 'celebration', icon: '🎉', name: 'Celebrations', about: 'how a moment earned is celebrated' },
];

/** The CSS variables a cosmetic may set: colours of the editor, nothing that changes what it does. */
export const COSMETIC_VARS = ['--accent', '--bg', '--panel', '--panel-2', '--line'] as const;
export type CosmeticVar = (typeof COSMETIC_VARS)[number];

/** A look coins buy. Purely visual: a colour, a shade of the panels, an emoji, an animation. */
export interface Cosmetic {
  id: string;
  kind: CosmeticKind;
  name: string;
  /** Its price in Forge Coins (0: free, everyone has it). GAME TUNING. */
  price: number;
  /** What the shop shows: a colour (#rrggbb) or an emoji. */
  show: string;
  /** The editor's own look (worn when nothing else is). */
  isDefault?: true;
  /** An accent's or a theme's CSS variables (colours only: COSMETIC_VARS). */
  vars?: Partial<Record<CosmeticVar, string>>;
}

/**
 * The shop. Accent colours keep the editor readable: each is at least 3:1 against white (the words on a button) and
 * against every theme's panels (MEASURED by the WCAG formula, scripts/test-progress.mts), as the editor's own blue is.
 * Themes keep its words readable the same way (dim words 4.5:1 and more on a panel).
 */
export const COSMETICS: Cosmetic[] = [
  // 🎨 accent colours (--accent)
  { id: 'accent.blue', kind: 'accent', name: 'Forge blue', price: 0, show: '#3d8bff', isDefault: true, vars: { '--accent': '#3d8bff' } },
  { id: 'accent.teal', kind: 'accent', name: 'Teal', price: 30, show: '#14a090', vars: { '--accent': '#14a090' } },
  { id: 'accent.green', kind: 'accent', name: 'Leaf green', price: 30, show: '#2fa14f', vars: { '--accent': '#2fa14f' } },
  { id: 'accent.purple', kind: 'accent', name: 'Purple', price: 40, show: '#a066ff', vars: { '--accent': '#a066ff' } },
  { id: 'accent.indigo', kind: 'accent', name: 'Indigo', price: 40, show: '#5b7cfa', vars: { '--accent': '#5b7cfa' } },
  { id: 'accent.pink', kind: 'accent', name: 'Pink', price: 50, show: '#e8487f', vars: { '--accent': '#e8487f' } },
  { id: 'accent.orange', kind: 'accent', name: 'Ember orange', price: 50, show: '#e2661b', vars: { '--accent': '#e2661b' } },
  { id: 'accent.gold', kind: 'accent', name: 'Old gold', price: 60, show: '#b8860b', vars: { '--accent': '#b8860b' } },
  // 🌓 themes (the panels' shades; the words stay the editor's own)
  { id: 'theme.night', kind: 'theme', name: 'Night (the editor’s own)', price: 0, show: '#25272e', isDefault: true, vars: { '--bg': '#1e1f24', '--panel': '#25272e', '--panel-2': '#2d3039', '--line': '#3a3d47' } },
  { id: 'theme.sea', kind: 'theme', name: 'Deep sea', price: 80, show: '#1b2833', vars: { '--bg': '#151f28', '--panel': '#1b2833', '--panel-2': '#22323f', '--line': '#34495a' } },
  { id: 'theme.forest', kind: 'theme', name: 'Forest', price: 80, show: '#1f2a23', vars: { '--bg': '#18201b', '--panel': '#1f2a23', '--panel-2': '#27352c', '--line': '#3a4b3f' } },
  { id: 'theme.ember', kind: 'theme', name: 'Ember', price: 100, show: '#2d2221', vars: { '--bg': '#231a19', '--panel': '#2d2221', '--panel-2': '#382b29', '--line': '#4d3c39' } },
  { id: 'theme.grape', kind: 'theme', name: 'Grape', price: 100, show: '#282131', vars: { '--bg': '#1e1926', '--panel': '#282131', '--panel-2': '#322a3d', '--line': '#463c55' } },
  { id: 'theme.coal', kind: 'theme', name: 'Coal', price: 120, show: '#18191c', vars: { '--bg': '#111214', '--panel': '#18191c', '--panel-2': '#202226', '--line': '#2e3036' } },
  { id: 'theme.slate', kind: 'theme', name: 'Slate', price: 120, show: '#2a2e36', vars: { '--bg': '#22252b', '--panel': '#2a2e36', '--panel-2': '#30343f', '--line': '#464c59' } },
  // 🙂 profile icons
  { id: 'icon.forge', kind: 'icon', name: 'Forge', price: 0, show: '⚒️', isDefault: true },
  { id: 'icon.ant', kind: 'icon', name: 'Ant', price: 0, show: '🐜' },
  { id: 'icon.rocket', kind: 'icon', name: 'Rocket', price: 20, show: '🚀' },
  { id: 'icon.ladybug', kind: 'icon', name: 'Ladybug', price: 20, show: '🐞' },
  { id: 'icon.robot', kind: 'icon', name: 'Robot', price: 30, show: '🤖' },
  { id: 'icon.invader', kind: 'icon', name: 'Invader', price: 30, show: '👾' },
  { id: 'icon.fox', kind: 'icon', name: 'Fox', price: 30, show: '🦊' },
  { id: 'icon.owl', kind: 'icon', name: 'Owl', price: 30, show: '🦉' },
  { id: 'icon.dragon', kind: 'icon', name: 'Dragon', price: 40, show: '🐉' },
  { id: 'icon.dino', kind: 'icon', name: 'Dino', price: 40, show: '🦖' },
  { id: 'icon.octopus', kind: 'icon', name: 'Octopus', price: 40, show: '🐙' },
  { id: 'icon.crown', kind: 'icon', name: 'Crown', price: 60, show: '👑' },
  // 🎉 celebration styles (celebrate.ts draws them)
  { id: 'celebration.sparkle', kind: 'celebration', name: 'Sparkles', price: 0, show: '✨', isDefault: true },
  { id: 'celebration.quiet', kind: 'celebration', name: 'Quiet (no motion)', price: 0, show: '🤫' },
  { id: 'celebration.stars', kind: 'celebration', name: 'Rising stars', price: 40, show: '⭐' },
  { id: 'celebration.confetti', kind: 'celebration', name: 'Confetti', price: 40, show: '🎊' },
  { id: 'celebration.bugs', kind: 'celebration', name: 'Marching ants', price: 60, show: '🐜' },
];
/** The cosmetics by id. */
export const COSMETIC_MAP: Record<string, Cosmetic> = Object.fromEntries(COSMETICS.map((c) => [c.id, c]));
/** The look worn when nothing else is, for each kind. */
const DEFAULT_OF = Object.fromEntries(COSMETIC_KINDS.map(({ kind }) => [kind, COSMETICS.find((c) => c.kind === kind && c.isDefault)!])) as Record<CosmeticKind, Cosmetic>;

// ============================================================
// 📒 The record
// ============================================================

/** Where it's kept on the device. */
export const PROGRESS_KEY = 'pocketforge.progress.v1';

/** The record kept on the device (version 1). Its own: never part of a game. */
export interface ProgressRecord {
  v: 1;
  /** Counting and showing on (the OFF switch: false). */
  on: boolean;
  /** When it was begun (or begun again). */
  started: number;
  xp: number;
  /** Forge Coins to spend. */
  coins: number;
  /** Forge Coins earned in all (what was spent included). */
  coinsEver: number;
  /** How many of each moment were counted (badges count these). */
  counts: Partial<Record<MomentId, number>>;
  /** The things counted, by moment: '#' + its id → [times done again for XP, the last day it gave XP]. */
  keys: Partial<Record<MomentId, Record<string, [number, string]>>>;
  /** The days (YYYY-MM-DD, this device's own) each moment happened on, oldest first. */
  days: Partial<Record<MomentId, string[]>>;
  /** Today: which day, and how many of each moment gave XP. */
  today: { d: string; n: Partial<Record<MomentId, number>> };
  /** Badges earned: id → when. */
  badges: Record<string, number>;
  /** Cosmetics bought (free ones are everyone's and aren't listed). */
  owned: string[];
  /** The look worn, by kind (left out: the editor's own). */
  wearing: Partial<Record<CosmeticKind, string>>;
}

/** Somewhere a record is kept: localStorage, or anything shaped like it (a test's). */
export interface ProgressStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }

let clock: () => number = () => Date.now();
/** undefined: the page's own localStorage; null: memory only. */
let storage: ProgressStorage | null | undefined;
/** The record, read once. */
let cache: ProgressRecord | null = null;
/** The record's last text, for when the device keeps nothing. */
let memory: string | null = null;
/** Whether the last write was kept on the device. */
let kept = true;

/**
 * ⚙️ Where the record is kept and what the time is: for the tests (a storage of their own, a clock they move), or a
 * page that should keep nothing (`storage: null`: memory only). Starts afresh from what that storage has.
 */
export function configureProgress(opts: { storage?: ProgressStorage | null; now?: () => number } = {}) {
  if ('storage' in opts) storage = opts.storage;
  if (opts.now) clock = opts.now;
  cache = null;
  memory = null;
  kept = true;
}

function theStorage(): ProgressStorage | null {
  if (storage !== undefined) return storage;
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

/** The day `t` falls on, on this device (YYYY-MM-DD). */
export function dayOf(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** A record as it starts: on, nothing earned, the editor's own look. */
export function freshRecord(t = clock()): ProgressRecord {
  return { v: 1, on: true, started: t, xp: 0, coins: 0, coinsEver: 0, counts: {}, keys: {}, days: {}, today: { d: dayOf(t), n: {} }, badges: {}, owned: [], wearing: {} };
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const whole = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 📖 A record from its kept text. Anything that can't be read -- not JSON, another version, the wrong shape -- starts
 * fresh; a field that's wrong is put right (a number that isn't one is 0, a badge or a look that doesn't exist is
 * dropped). So a broken record never breaks the editor.
 */
export function readRecord(text: string | null, t = clock()): ProgressRecord {
  const r = freshRecord(t);
  let raw: unknown = null;
  try { raw = text ? JSON.parse(text) : null; } catch { raw = null; }
  if (!isObj(raw) || raw.v !== 1) return r;
  r.on = raw.on !== false;
  r.started = whole(raw.started) || t;
  r.xp = whole(raw.xp);
  r.coinsEver = whole(raw.coinsEver);
  r.coins = Math.min(whole(raw.coins), r.coinsEver);
  const known = (k: string): k is MomentId => k in MOMENTS;
  if (isObj(raw.counts)) for (const [k, v] of Object.entries(raw.counts)) if (known(k) && whole(v)) r.counts[k] = whole(v);
  if (isObj(raw.keys)) {
    for (const [k, list] of Object.entries(raw.keys)) {
      if (!known(k) || !isObj(list)) continue;
      const got: Record<string, [number, string]> = {};
      for (const [key, note] of Object.entries(list).slice(-KEYS_KEPT)) {
        if (key.startsWith('#') && Array.isArray(note) && typeof note[1] === 'string' && DAY_RE.test(note[1])) got[key] = [Math.min(AGAIN_MOST, whole(note[0])), note[1]];
      }
      r.keys[k] = got;
    }
  }
  if (isObj(raw.days)) {
    for (const [k, list] of Object.entries(raw.days)) {
      if (known(k) && Array.isArray(list)) r.days[k] = [...new Set(list.filter((d): d is string => typeof d === 'string' && DAY_RE.test(d)))].sort().slice(-DAYS_KEPT);
    }
  }
  if (isObj(raw.today) && typeof raw.today.d === 'string' && DAY_RE.test(raw.today.d)) {
    r.today.d = raw.today.d;
    if (isObj(raw.today.n)) for (const [k, v] of Object.entries(raw.today.n)) if (known(k) && whole(v)) r.today.n[k] = whole(v);
  }
  if (isObj(raw.badges)) for (const [id, at] of Object.entries(raw.badges)) if (BADGE_MAP[id]) r.badges[id] = whole(at) || t;
  if (Array.isArray(raw.owned)) r.owned = [...new Set(raw.owned.filter((id): id is string => typeof id === 'string' && !!COSMETIC_MAP[id] && COSMETIC_MAP[id].price > 0))];
  if (isObj(raw.wearing)) {
    for (const { kind } of COSMETIC_KINDS) {
      const id = raw.wearing[kind];
      const c = typeof id === 'string' ? COSMETIC_MAP[id] : undefined;
      if (c && c.kind === kind && (c.price === 0 || r.owned.includes(c.id))) r.wearing[kind] = c.id;
    }
  }
  return r;
}

/** The record (read from the device the first time). */
function rec(): ProgressRecord {
  if (cache) return cache;
  let text: string | null = null;
  try { text = theStorage()?.getItem(PROGRESS_KEY) ?? null; } catch { text = null; }
  cache = readRecord(text ?? memory);
  return cache;
}

/** Keep the record (on the device if it can be; in memory always), and tell whoever listens. */
function save(r: ProgressRecord) {
  cache = r;
  const text = JSON.stringify(r);
  memory = text;
  const s = theStorage();
  try { if (s) { s.setItem(PROGRESS_KEY, text); kept = true; } else kept = false; } catch { kept = false; }
  for (const fn of [...changeListeners]) { try { fn(); } catch { /* a listener's own trouble */ } }
}

// ============================================================
// 📣 Listening
// ============================================================

const earnedListeners = new Set<(e: Earned) => void>();
const changeListeners = new Set<() => void>();

/** 🎉 Called when a moment earned something worth showing (XP, a level, a badge). Returns: stop listening. */
export function onEarned(fn: (e: Earned) => void): () => void {
  earnedListeners.add(fn);
  return () => { earnedListeners.delete(fn); };
}
/** Called whenever the record changes (anything earned, bought, worn, switched or begun again). Returns: stop. */
export function onProgressChange(fn: () => void): () => void {
  changeListeners.add(fn);
  return () => { changeListeners.delete(fn); };
}

// ============================================================
// ✨ Earning
// ============================================================

/** What a moment earned (or why it earned nothing, in plain words). */
export interface Earned {
  moment: string;
  /** It was counted: something new, or a repeat worth its share. */
  counted: boolean;
  xp: number;
  /** Forge Coins: XP's share, levels and badges. */
  coins: number;
  /** The level now, and how many levels it went up. */
  level: number;
  levelUp: number;
  /** Badges earned by it. */
  badges: BadgeDef[];
  /** Why it earned what it did ('' when it was simply counted). */
  why: string;
}

/**
 * ✨ A moment happened (the editor calls this: `earn('lesson.done', { id: tut.id })`). It's counted -- or not, and
 * `why` says why: progress is off, a moment it doesn't know, the same thing done before, enough of these today. It
 * never throws and never answers whether anything is allowed: everything in PocketForge is open whatever it says.
 */
export function earn(moment: MomentId, detail: Detail = {}): Earned {
  const r = rec();
  const out: Earned = { moment, counted: false, xp: 0, coins: 0, level: levelOf(r.xp).level, levelUp: 0, badges: [], why: '' };
  if (!r.on) return { ...out, why: 'Progress is off: nothing is counted.' };
  const def = (MOMENTS as Record<string, MomentDef | undefined>)[moment];
  if (!def) return { ...out, why: `“${String(moment)}” isn’t a moment progress knows, so nothing was counted.` };
  const t = clock(), day = dayOf(t);
  if (r.today.d !== day) r.today = { d: day, n: {} };
  let changed = noteDay(r, def.id, day);

  const id = detail && (typeof detail.id === 'string' || typeof detail.id === 'number') ? String(detail.id).trim().slice(0, 80) : '';
  const key = def.keyed && id ? `#${id}` : null;
  const seen = key ? (r.keys[def.id] ??= {}) : null;
  const note = key && seen ? seen[key] : undefined;
  const doneToday = r.today.n[def.id] ?? 0;
  const full = doneToday >= def.perDay;

  let isNew = false, again = false;
  if (key && note) {
    if (!def.again) out.why = 'Done before: the same thing is counted once.';
    else if (note[1] === day) out.why = 'Done again today already: a repeat counts once a day.';
    else if (note[0] >= AGAIN_MOST) out.why = 'Done again enough times: a repeat is worth XP a few times only.';
    else if (full) out.why = `That’s the most XP for this today (${def.perDay} a day).`;
    else again = true;
  } else if (key) {
    // (something new beyond the day's most: it counts toward badges -- it's real -- but gives no XP today)
    isNew = true;
    if (full) out.why = `That’s the most XP for this today (${def.perDay} a day); it still counts toward badges.`;
  } else if (full) out.why = `That’s the most for this today (${def.perDay} a day).`;
  else isNew = true;

  if (isNew) {
    r.counts[def.id] = (r.counts[def.id] ?? 0) + 1;
    if (key && seen) { seen[key] = [0, day]; trimKeys(seen); }
    out.counted = true;
    changed = true;
  }
  if ((isNew && !full) || again) {
    const decay = (def.decay ?? DAY_DECAY) ** doneToday;
    out.xp = Math.max(1, Math.round(def.xp * (again ? def.again! : 1) * decay));
    r.today.n[def.id] = doneToday + 1;
    if (again && key && seen && note) seen[key] = [note[0] + 1, day];
    out.counted = true;
    changed = true;
  }

  if (out.xp) {
    const before = levelOf(r.xp).level;
    const coinsBefore = Math.floor(r.xp / XP_PER_COIN);
    r.xp += out.xp;
    const after = levelOf(r.xp).level;
    out.level = after;
    out.levelUp = after - before;
    out.coins += Math.floor(r.xp / XP_PER_COIN) - coinsBefore + out.levelUp * LEVEL_COINS;
  }
  if (out.counted) {
    for (const b of BADGES) {
      if (r.badges[b.id] || !badgeMet(b, r)) continue;
      r.badges[b.id] = t;
      out.badges.push(b);
      out.coins += b.coins;
    }
  }
  if (out.coins) { r.coins += out.coins; r.coinsEver += out.coins; }
  if (changed) save(r);
  if (out.xp || out.levelUp || out.badges.length) {
    const shown = { ...out, badges: [...out.badges] };
    for (const fn of [...earnedListeners]) { try { fn(shown); } catch { /* a listener's own trouble */ } }
  }
  return out;
}

/** Note the day a moment happened on (once a day). True when it's a day not noted before. */
function noteDay(r: ProgressRecord, id: MomentId, day: string): boolean {
  const list = (r.days[id] ??= []);
  if (list[list.length - 1] === day || list.includes(day)) return false;
  list.push(day);
  list.sort();
  if (list.length > DAYS_KEPT) list.splice(0, list.length - DAYS_KEPT);
  return true;
}

/** The oldest things forgotten once a moment remembers more than KEYS_KEPT. */
function trimKeys(seen: Record<string, [number, string]>) {
  const ks = Object.keys(seen);
  for (let i = 0; i < ks.length - KEYS_KEPT; i++) delete seen[ks[i]];
}

// ============================================================
// 🏅 Badges
// ============================================================

/** How far a badge is: what's counted so far (never past what it needs), what it needs, and when it was earned. */
export interface BadgeState { have: number; need: number; earned: number | null }

/** What a badge counts in a record. */
function badgeHave(b: BadgeDef, r: ProgressRecord): number {
  switch (b.by ?? 'count') {
    case 'level': return levelOf(r.xp).level;
    case 'days': return new Set(b.moments.flatMap((m) => r.days[m] ?? [])).size;
    case 'kinds': return b.moments.filter((m) => (r.counts[m] ?? 0) > 0).length;
    default: return b.moments.reduce((n, m) => n + (r.counts[m] ?? 0), 0);
  }
}
const badgeMet = (b: BadgeDef, r: ProgressRecord) => badgeHave(b, r) >= b.count;

/** 🏅 How far one badge is. */
export function badgeState(b: BadgeDef): BadgeState {
  const r = rec();
  return { have: Math.min(b.count, badgeHave(b, r)), need: b.count, earned: r.badges[b.id] ?? null };
}

// ============================================================
// 📊 Reading it
// ============================================================

/** What 🏅 Your progress shows: a copy of the record, its level, and whether it's kept on the device. */
export interface ProgressView {
  on: boolean;
  started: number;
  xp: number;
  coins: number;
  coinsEver: number;
  level: LevelInfo;
  counts: Partial<Record<MomentId, number>>;
  days: Partial<Record<MomentId, string[]>>;
  badges: Record<string, number>;
  owned: string[];
  wearing: Record<CosmeticKind, Cosmetic>;
  /** False when the device keeps nothing (private browsing): it lasts until the page is closed. */
  kept: boolean;
}

/** 📊 The progress as it stands (a copy: changing it changes nothing). */
export function readProgress(): ProgressView {
  const r = rec();
  const copy = JSON.parse(JSON.stringify(r)) as ProgressRecord;
  return {
    on: copy.on, started: copy.started, xp: copy.xp, coins: copy.coins, coinsEver: copy.coinsEver, level: levelOf(copy.xp),
    counts: copy.counts, days: copy.days, badges: copy.badges, owned: copy.owned,
    wearing: Object.fromEntries(COSMETIC_KINDS.map(({ kind }) => [kind, worn(kind)])) as Record<CosmeticKind, Cosmetic>,
    kept,
  };
}

/** Whether progress is on (counting, showing, celebrating). */
export function progressOn(): boolean {
  return rec().on;
}

/** 🔘 The ON / OFF switch. Off: nothing is counted, shown or celebrated, and the editor wears its own look; what was
 *  earned is kept for if it's switched on again. */
export function setProgressOn(on: boolean) {
  const r = rec();
  if (r.on === !!on) return;
  r.on = !!on;
  save(r);
  applyCosmetics();
}

/** ↺ Start over: XP, levels, badges, coins, looks bought and worn all back to nothing (the switch stays as it is).
 *  The screen asks first. */
export function startOver() {
  const fresh = freshRecord();
  fresh.on = rec().on;
  save(fresh);
  applyCosmetics();
}

// ============================================================
// 🛍 Buying and wearing looks
// ============================================================

/** What buying or wearing did: done, or why not (in plain words). */
export interface ShopResult { ok: boolean; why: string }

/** 🛍 Buy a look with Forge Coins. Only a cosmetic can be bought: there is nothing else for sale. */
export function buy(id: string): ShopResult {
  const r = rec();
  const c = COSMETIC_MAP[id];
  if (!r.on) return { ok: false, why: 'Progress is off: switch it on to use the shop.' };
  if (!c) return { ok: false, why: `There’s no look called “${id}” in the shop. Coins buy looks only.` };
  if (c.price === 0 || r.owned.includes(c.id)) return { ok: false, why: `${c.name} is yours already.` };
  if (r.coins < c.price) return { ok: false, why: `${c.name} is ${c.price} 🪙: ${c.price - r.coins} more to go.` };
  r.coins -= c.price;
  r.owned.push(c.id);
  save(r);
  return { ok: true, why: `${c.name} is yours.` };
}

/** 👕 Wear a look that's yours (a free one, or one bought): it shows at once. */
export function wear(id: string): ShopResult {
  const r = rec();
  const c = COSMETIC_MAP[id];
  if (!r.on) return { ok: false, why: 'Progress is off: the editor wears its own look.' };
  if (!c) return { ok: false, why: `There’s no look called “${id}”.` };
  if (c.price > 0 && !r.owned.includes(c.id)) return { ok: false, why: `${c.name} isn’t yours yet (${c.price} 🪙).` };
  if (c.isDefault) delete r.wearing[c.kind]; else r.wearing[c.kind] = c.id;
  save(r);
  applyCosmetics();
  return { ok: true, why: `Wearing ${c.name}.` };
}

/** The look worn of a kind (the editor's own when progress is off or nothing else is worn). */
export function worn(kind: CosmeticKind): Cosmetic {
  const r = rec();
  const id = r.on ? r.wearing[kind] : undefined;
  const c = id ? COSMETIC_MAP[id] : undefined;
  return c && c.kind === kind ? c : DEFAULT_OF[kind];
}

/** Where CSS variables are set (the page's root; a test's stand-in). */
export interface StyleTarget { style: { setProperty(name: string, value: string): void; removeProperty(name: string): string } }

/**
 * 🎨 Put the worn accent colour and theme on the page as CSS variables (--accent, --bg, --panel, --panel-2, --line).
 * The editor's own look is its stylesheet's: wearing it (or progress off) takes the variables away again. The editor
 * calls this once as it starts; wearing, switching and starting over call it themselves.
 */
export function applyCosmetics(target?: StyleTarget | null) {
  const root = target ?? (typeof document !== 'undefined' ? document.documentElement : null);
  if (!root) return;
  const set: Partial<Record<CosmeticVar, string>> = {};
  for (const kind of ['theme', 'accent'] as const) {
    const c = worn(kind);
    if (!c.isDefault) Object.assign(set, c.vars ?? {});
  }
  for (const v of COSMETIC_VARS) {
    const value = set[v];
    if (value) root.style.setProperty(v, value); else root.style.removeProperty(v);
  }
}
