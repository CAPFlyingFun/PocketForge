// checker/rules/read.ts
// ------------------------------------------------------------
// 🩺 WHAT THE CHECKER'S RULES READ: the project gone through once -- its nodes by name, where copies are placed, the
// blocks that run, and what every node's events DO as far as the checker reads them (Facts: the messages listened for
// and sent, the nodes made as the game runs, the variables set, whether the game can end) -- its own events, its
// linked mechanics' and its behaviours' -- shared by every rule of one check (checker/index.ts runs them all over the
// same reading), plus small helpers: an event as a change names it (EventRef), a name close to another, things in words.
//
// It READS: blocks, behaviours (their settings, and the events they write), mechanics, rules, rooms. A Custom code
// block is searched as text for a few plain things -- game.spawn('Bug'), game.send('hit'), a variable given a value --
// and nothing more is claimed about what it does. Nothing here changes the project (not even an older project's one
// scene: rooms.ts roomsOf would move it; this reads it where it is).
// QUICK: what a behaviour's events do is kept between checks by how it's set (its events are big Custom code, written
// from its settings) -- a game checked again reads only what's its own.
// Pure: no page, no editor state.
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef, Project, Room, WinLoseRules } from '../../types';
import type { BehaviourUse } from '../../behaviours/types';
import type { EventRef } from '../../ops/types';
import type { Issue, IssueWhere } from '../types';
import { BLOCK_MAP, EVENT_MAP, IF_OPENERS, blockSummary, eventTitle, offMask } from '../../blocks';
import { BEHAVIOUR_MAP, eventsOf as behaviourEventsOf, settingsOf, usesOf } from '../../behaviours';
import { parseWaves } from '../../behaviours/waveDirector';
import { mechanicEvents } from '../../mechanics/uses';
import { SELF_PROPS } from '../../names';
import { WEATHER_VAR_NAMES } from '../../weather';
import { UNIT_VAR_NAMES } from '../../units';

// ============================================================
// Small helpers
// ============================================================
/** A list of things in one box ("Rock, Pebble"): each, trimmed, blanks left out. */
export const namesIn = (v: unknown): string[] => String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
/** A list of nodes each with a number after it ("Bullet 1, Spike 3", "Big Rock 2", "Spike: 3"): the names (as the
 *  behaviours read them: behaviours/index.ts renameNodeInBehaviours). */
export const nameOfAmount = (x: string) => x.replace(/(?:\s*[:=]\s*|\s+[x×*]?\s*)-?\d+(?:\.\d+)?$/, '').trim();
/** The events of a node, as the project keeps them (a broken one: none). */
export const eventsOf = (o: ObjectDef): EventDef[] => (Array.isArray(o.events) ? o.events.filter((e) => e && typeof e === 'object') : []);
/** An event's blocks (a broken one: none). */
export const actionsOf = (ev: EventDef): Action[] => (Array.isArray(ev.actions) ? ev.actions.filter((a) => a && typeof a === 'object') : []);
/** A block's boxes (none: an empty set). */
export const argsOf = (a: Action): Record<string, string | number | boolean> => (a.args && typeof a.args === 'object' ? a.args : {});
/** A box's value as text. */
export const argText = (a: Action, key: string) => String(argsOf(a)[key] ?? '').trim();

/** An event in words ("💥 When touching Bug"); a kind PocketForge doesn't know, as it's kept. */
export function eventSaid(ev: EventDef): string {
  try { return EVENT_MAP[ev.type] ? eventTitle(ev) : `“${ev.type}”`; } catch { return String(ev.type); }
}
/** A block in words ("Add 1 to score"). */
export function blockSaid(a: Action): string {
  try { return BLOCK_MAP[a.block] ? blockSummary(a) : `“${a.block}”`; } catch { return String(a.block); }
}
/** A node in words: its emoji (when it's drawn as one) and its name. */
export function nodeSaid(o: ObjectDef): string {
  const e = o.sprite?.shape === 'emoji' && o.sprite.emoji ? `${o.sprite.emoji} ` : '';
  return `${e}${o.name}`;
}
/** A behaviour in words ("❤️ Health & damage"). */
export function behaviourSaid(id: string): string {
  const d = BEHAVIOUR_MAP[id];
  return d ? `${d.icon} ${d.name}` : `“${id}”`;
}
/** A count in words ("3 copies", "1 copy"). */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * ⚡ The event at index `i` of a node as a change names it (ops/types.ts EventRef): its kind, its setting, and which
 * of those it is -- so a fix reaches exactly that event, whatever else the node has.
 */
export function eventRef(o: ObjectDef, i: number): EventRef {
  const evs = Array.isArray(o.events) ? o.events : [];
  const ev = evs[i];
  const param = String(ev?.param ?? '');
  let nth = 0;
  for (let k = 0; k < i; k++) if (evs[k]?.type === ev?.type && String(evs[k]?.param ?? '') === param) nth++;
  return { type: ev?.type ?? '', param, nth };
}

/** Levenshtein distance between two words (small: names). */
function distance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length];
}
/**
 * 🔤 The one name among `names` that `name` was probably meant to be (null: none, or more than one as close): the
 * same but for its case or spaces round it, then one with an s more or less, then the nearest by a letter or two
 * (one for a name of 4 letters or fewer, two for longer -- GAME TUNING: further than that, it's another word), then --
 * for a name of two words or more -- the one name that has all its words, in order (a room renamed with more words).
 */
export function closeName(name: string, names: Iterable<string>): string | null {
  const want = name.trim().toLowerCase();
  if (!want) return null;
  const all = [...new Set(names)].filter((n) => n !== name);
  const pick = (ok: (n: string) => boolean) => { const found = all.filter(ok); return found.length === 1 ? found[0] : found.length > 1 ? undefined : null; };
  const same = pick((n) => n.trim().toLowerCase() === want);
  if (same !== null) return same ?? null;
  const plurals = pick((n) => { const l = n.trim().toLowerCase(); return l === `${want}s` || `${l}s` === want || l === `${want}es` || `${l}es` === want; });
  if (plurals !== null) return plurals ?? null;
  const most = want.length <= 4 ? 1 : 2;
  let best: string | null = null, bestD = most + 1, ties = 0;
  for (const n of all) {
    const d = distance(want, n.trim().toLowerCase());
    if (d < bestD) { best = n; bestD = d; ties = 0; } else if (d === bestD) ties++;
  }
  if (best && bestD <= most && !ties) return best;
  // (a name of two words or more whose every word is in one name's, in order: "1 Sounds — tap" for "1 · 🔊 Sounds: tap 🔔…")
  const words = (n: string) => n.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const typed = words(want);
  if (typed.length < 2) return null;
  const inOrder = (have: string[]) => { let k = 0; for (const w of have) if (w === typed[k]) k++; return k === typed.length; };
  const found = pick((n) => inOrder(words(n)));
  return found ?? null;
}

// ============================================================
// Code, searched as text (never claimed to be understood)
// ============================================================
/** A word written in code: 'hit', "can't go", `boom` (each quote closed by its own kind). */
const QUOTED = String.raw`(?:'([^'\\\n]*)'|"([^"\\\n]*)"|\x60([^\x60\\\n]*)\x60)`;
/** game.spawn('Bug', …), self.spawnAt('Bullet', …), game.spawnOnGrid('Gem', …): the name made. */
// (a shot is made too: self.shoot('Bullet', …) -- the 🎯 Twin-stick kit's fire; read as never made, its Bullet was
// called "never in the game", found playtesting)
const SPAWN_IN_CODE = new RegExp(String.raw`\.(?:spawn|spawnAt|spawnOnGrid|shoot|shootAt)\(\s*` + QUOTED, 'g');
/** game.send('hit', …), game.send("can't go", self): the message. */
const SEND_IN_CODE = new RegExp(String.raw`\bsend\(\s*` + QUOTED, 'g');
/** The word a QUOTED match found. */
const quoted = (m: RegExpMatchArray) => (m[1] ?? m[2] ?? m[3] ?? '').trim();
/** Something given a value in code: self.vars.hp = …, global.level += …, Ship.speed = … */
const SET_IN_CODE = /\.([A-Za-z_$][\w$]*)\s*(?:[-+*/%]|\?\?|\|\||&&)?=(?!=)/g;
/** … and game.vars['coins'] = …, self.vars["hp"] += … */
const SET_BRACKET_IN_CODE = /\[\s*(['"`])([A-Za-z_$][\w$]*)\1\s*\]\s*(?:[-+*/%]|\?\?|\|\||&&)?=(?!=)/g;
/** 🌐 The game's variable given a value in code: global.level = …, game.vars.coins += …, game.vars['gold'] = … */
const GLOBAL_SET_IN_CODE = /\b(?:global|game\.vars)(?:\.([A-Za-z_$][\w$]*)|\[\s*(['"`])([A-Za-z_$][\w$]*)\2\s*\])\s*(?:[-+*/%]|\?\?|\|\||&&)?=(?!=)/g;
/** game.camera.follow(…) / game.cam.follow = … in code. */
const CAMERA_IN_CODE = /\bcam(?:era)?\.follow\b/;
/** game.win(…), game.gameOver(…), winRoom(), loseRoom() in code. */
const END_IN_CODE = /\b(?:win|gameOver|winRoom|loseRoom)\(/;

/** The blocks that make a node (their node boxes are what's made). */
const MAKES = new Set(['spawn', 'spawnRandom', 'gridSpawn', 'spawnAtPoint', 'shootForward']);
/** The blocks that end the game: won or lost (Next room wins in the last room). */
const ENDS = new Set(['youWin', 'gameOver', 'nextRoom']);
/** The blocks that read the joystick. */
export const STICK_BLOCKS = new Set(['joystick', 'joySpeed', 'thrustJoystick', 'faceJoystick', 'tankDrive', 'steerJoystick', 'walkJoystick']);
/** The blocks that SET a variable by its name, and which of their boxes is the name. */
const SETS: Record<string, string[]> = {
  setVar: ['name'], setVarRandom: ['name'], setGlobal: ['name'], setVarOf: ['name'], setNoise: ['name'],
  listPick: ['into', 'list'], tablePick: ['into'], tablePickToList: ['list'], listAdd: ['list'], forEach: ['item'],
  shapeSet: ['into'], shapeRandom: ['into'], timerRead: ['into'], itemNumber: ['into'], itemInfo: ['into'], mergeTwo: ['into'],
  askText: ['name'], buyItem: ['list'],
};
/** What code gives a value to (self.vars.hp = …, global.level += …, vars['coins'] = …), into `out`. */
function codeSets(code: string, out: Set<string>) {
  // (a copy's own built-in values -- self.x, self.speed -- aren't variables; self.vars.x is)
  for (const m of code.matchAll(SET_IN_CODE)) if (!SELF_PROPS.has(m[1]) || code.slice(Math.max(0, (m.index ?? 0) - 4), m.index) === 'vars') out.add(m[1]);
  for (const m of code.matchAll(SET_BRACKET_IN_CODE)) out.add(m[2]);
}

/** A block that stops what's under it unless something holds (If…, Only continue if…) -- or Custom code, which may
 *  (code is read, not understood: it's taken as one). */
export function isGate(a: Action): boolean {
  if (IF_OPENERS.includes(a.block) || /^if[A-Z]/.test(a.block) || a.block === 'code') return true;
  return /^only continue/i.test(BLOCK_MAP[a.block]?.label ?? '');
}

/** The blocks of an event that run (not switched off, nor inside an If or For each that's off), with their places in
 *  its list. A block with no boxes kept is given none (so nothing reading it trips). */
export function liveBlocks(ev: EventDef): { a: Action; i: number }[] {
  if (ev.off || !Array.isArray(ev.actions)) return [];
  const kept: { a: Action; i: number }[] = [];
  ev.actions.forEach((a, i) => {
    if (!a || typeof a !== 'object') return;
    kept.push({ a: a.args && typeof a.args === 'object' ? a : { ...a, args: {} }, i });
  });
  let mask: boolean[];
  try { mask = offMask(kept.map((x) => x.a)); } catch { mask = []; }
  return kept.filter((_, k) => !mask[k]);
}

// ============================================================
// 📋 What a list of events does, as far as the checker reads it
// ============================================================
/** What some events do that the checker reads: the messages they listen for and send, the nodes they make, the
 *  variables they set, whether they end the game or move the camera. */
export interface Facts {
  /** 📨 Message events' names (not switched off). */
  listens: Set<string>;
  /** 📨 Messages sent: Send message blocks, and game.send('…') written in code. */
  sends: Set<string>;
  /** 🐣 Nodes made by name (Create blocks, game.spawn('…') in code); 🎲 tables and 🎁 loot whose picks are made. */
  spawns: Set<string>;
  spawnTables: Set<string>;
  loot: Set<string>;
  /** 🔢 Variables set by name (whoever's); 🌐 the game's set, and only added to. */
  sets: Set<string>;
  gameSets: Set<string>;
  gameAdds: Set<string>;
  /** 🏁 Something ends the game; 🎥 something moves the camera onto something. */
  ends: boolean;
  camera: boolean;
}
const noFacts = (): Facts => ({ listens: new Set(), sends: new Set(), spawns: new Set(), spawnTables: new Set(), loot: new Set(), sets: new Set(), gameSets: new Set(), gameAdds: new Set(), ends: false, camera: false });
/** What some events do (see Facts), added to `f`. */
function factsOf(events: EventDef[], live: (ev: EventDef) => { a: Action }[] = liveBlocks): Facts {
  const f = noFacts();
  for (const ev of events) {
    if (!ev || typeof ev !== 'object' || ev.off) continue;
    if (ev.type === 'message') f.listens.add(String(ev.param ?? ''));
    for (const { a } of live(ev)) {
      const args = a.args;
      const def = BLOCK_MAP[a.block];
      if (a.block === 'sendMessage') f.sends.add(String(args.message ?? '').trim() || 'hit');
      if (def && MAKES.has(a.block)) for (const q of def.params) if (q.kind === 'object' && q.key !== 'board') for (const n of namesIn(args[q.key])) f.spawns.add(n);
      if (a.block === 'tableSpawn' || a.block === 'gridSpawnFrom') f.spawnTables.add(String(args.table ?? '').trim());
      if (a.block === 'dropLoot') f.loot.add(String(args.from ?? '').trim());
      const keys = SETS[a.block];
      if (keys) for (const k of keys) { const n = String(args[k] ?? '').trim(); if (n) f.sets.add(n); }
      const of = String(args.of ?? '').trim(), name = String(args.name ?? '').trim(), global = of === 'global' || of === 'game';
      if (name && (a.block === 'setGlobal' || ((a.block === 'setVar' || a.block === 'keepHighest' || a.block === 'keepLowest') && global))) f.gameSets.add(name);
      if (name && (a.block === 'addGlobal' || (a.block === 'addVar' && global))) f.gameAdds.add(name);
      if (a.block === 'getWeather' || a.block === 'weatherPretend') for (const n of [...WEATHER_VAR_NAMES, ...UNIT_VAR_NAMES]) f.gameSets.add(n);
      if (a.block === 'unitsUse') for (const n of ['unitSystem', 'tempUnit', 'speedUnit']) f.gameSets.add(n);
      if (a.block === 'unitsConvert' && name) f.gameSets.add(name);
      if (a.block === 'dayNightStart' || a.block === 'dayNightSet') for (const n of ['clockHour', 'clockMinute', 'clockText', 'isNight', 'daylight']) f.gameSets.add(n);
      if (a.block === 'progressAdd' || a.block === 'progressMilestones' || a.block === 'progressLevels') for (const n of ['progressWins', 'progressLevel', 'progressXp', 'progressNext', 'progressUnlockedCount']) f.gameSets.add(n);
      if (ENDS.has(a.block)) f.ends = true;
      if (a.block === 'cameraFollow') f.camera = true;
      for (const v of Object.values(args)) {
        if (typeof v !== 'string' || v.length < 4) continue;
        if (v.includes('spawn') || v.includes('shoot')) for (const m of v.matchAll(SPAWN_IN_CODE)) { const w = quoted(m); if (w) f.spawns.add(w); }
        if (v.includes('send(')) for (const m of v.matchAll(SEND_IN_CODE)) { const w = quoted(m); if (w) f.sends.add(w); }
        if (v.includes('=')) {
          codeSets(v, f.sets);
          for (const m of v.matchAll(GLOBAL_SET_IN_CODE)) f.gameSets.add(m[1] ?? m[3]);
        }
        if (!f.ends && END_IN_CODE.test(v)) f.ends = true;
        if (!f.camera && CAMERA_IN_CODE.test(v)) f.camera = true;
      }
    }
  }
  return f;
}
/** Facts put together. */
function addFacts(to: Facts, f: Facts) {
  for (const k of ['listens', 'sends', 'spawns', 'spawnTables', 'loot', 'sets', 'gameSets', 'gameAdds'] as const) for (const x of f[k]) to[k].add(x);
  to.ends ||= f.ends;
  to.camera ||= f.camera;
}

/**
 * 🧲 What a behaviour's events do, KEPT between checks by what it is and how it's set: its events are written from
 * its settings (big Custom code), so they're written and read once for each way it's set, not at every check.
 */
const behaviourFacts = new Map<string, Facts>();
/** How many ways of setting behaviours are kept before the list starts again. GAME TUNING: a big game has a few
 *  dozen; a few hundred small sets of names is nothing on a phone. */
const BEHAVIOUR_FACTS_KEPT = 400;
function factsOfBehaviour(use: BehaviourUse, o: ObjectDef): Facts {
  const key = `${use.id}\u0001${o.playable ? 1 : 0}\u0001${JSON.stringify(use.settings ?? {})}`;
  let f = behaviourFacts.get(key);
  if (f) return f;
  try { f = factsOf(behaviourEventsOf(use, o)); } catch { f = noFacts(); }
  if (behaviourFacts.size >= BEHAVIOUR_FACTS_KEPT) behaviourFacts.clear();
  behaviourFacts.set(key, f);
  return f;
}

// ============================================================
// The reading
// ============================================================
/** Where an event a node runs (and that's kept as an event) comes from: its own list (its index there), or a linked
 *  mechanic. (A behaviour's events are read from what they do: Facts.) */
export interface RunEvent { ev: EventDef; own: number | null; from: 'own' | 'mechanic' }

/** A rule set of the game's or a room's: where it is, and the rooms it's played in. */
export interface RuleSet { rules: WinLoseRules; room: Room | null; where: IssueWhere; said: string; playedIn: Room[] }

/** The project read once (see the top). Everything past the first few fields is worked out the first time it's asked. */
export class Scan {
  readonly p: Project;
  /** The rooms, in order (an older project's one scene: as Room 1, read where it is). */
  readonly rooms: Room[];
  /** The nodes (broken entries left out). */
  readonly nodes: ObjectDef[];
  /** Nodes by their exact name (the game matches names exactly), by their name in lower case, by id. */
  readonly byName = new Map<string, ObjectDef[]>();
  readonly byLower = new Map<string, ObjectDef[]>();
  readonly byId = new Map<string, ObjectDef>();
  /** How many copies of each node are placed (all rooms), and how many of each node each room has. */
  readonly placed = new Map<string, number>();
  readonly placedIn = new Map<string, Map<string, number>>();
  /** Placed copies' IDs in code (Ship1) → their node's id. */
  readonly copyIds = new Map<string, string>();
  /** The 🎮 playable nodes. */
  readonly playable: ObjectDef[];

  constructor(p: Project) {
    this.p = p;
    const rooms = Array.isArray(p.rooms) && p.rooms.length ? p.rooms : [{ id: 'room-1', name: 'Room 1', scene: Array.isArray(p.scene) ? p.scene : [] }];
    this.rooms = rooms.filter((r) => r && typeof r === 'object');
    this.nodes = (Array.isArray(p.objects) ? p.objects : []).filter((o) => o && typeof o === 'object' && typeof o.name === 'string');
    for (const o of this.nodes) {
      const add = (m: Map<string, ObjectDef[]>, k: string) => { const l = m.get(k); if (l) l.push(o); else m.set(k, [o]); };
      add(this.byName, o.name);
      add(this.byLower, o.name.trim().toLowerCase());
      this.byId.set(o.id, o);
    }
    for (const r of this.rooms) {
      const here = new Map<string, number>();
      for (const i of Array.isArray(r.scene) ? r.scene : []) {
        if (!i || !this.byId.has(i.objectId)) continue;
        here.set(i.objectId, (here.get(i.objectId) ?? 0) + 1);
        this.placed.set(i.objectId, (this.placed.get(i.objectId) ?? 0) + 1);
        if (i.name) this.copyIds.set(i.name, i.objectId);
      }
      this.placedIn.set(r.id, here);
    }
    this.playable = this.nodes.filter((o) => o.playable);
  }

  /** The node with exactly this name (the first, if two share it), or null. */
  node(name: string): ObjectDef | null { return this.byName.get(name)?.[0] ?? null; }
  /** Every node's name. */
  get names(): string[] { return this.nodes.map((o) => o.name); }
  /** The first room (null: none). */
  get firstRoom(): Room | null { return this.rooms[0] ?? null; }
  private liveCache = new Map<EventDef, { a: Action; i: number }[]>();
  /** The blocks of an event that run (liveBlocks), worked out once a reading. */
  liveBlocks(ev: EventDef): { a: Action; i: number }[] {
    let got = this.liveCache.get(ev);
    if (!got) { got = liveBlocks(ev); this.liveCache.set(ev, got); }
    return got;
  }

  // ---------- the events each node runs ----------
  private runCache = new Map<string, RunEvent[]>();
  /** ⚡ The events a node runs that are kept as events: its linked mechanics' (made as the game starts), then its own
   *  -- each with where it comes from (its own: its index in its list). */
  runEvents(o: ObjectDef): RunEvent[] {
    let got = this.runCache.get(o.id);
    if (got) return got;
    got = [];
    let fromMechanics: EventDef[] = [];
    try { fromMechanics = Array.isArray(o.mechanics) && o.mechanics.length ? mechanicEvents(o, this.p) : []; } catch { fromMechanics = []; }
    for (const ev of fromMechanics) got.push({ ev, own: null, from: 'mechanic' });
    const evs = Array.isArray(o.events) ? o.events : [];
    evs.forEach((ev, i) => { if (ev && typeof ev === 'object') got!.push({ ev, own: i, from: 'own' }); });
    this.runCache.set(o.id, got);
    return got;
  }
  private factsCache = new Map<string, Facts>();
  /** 📋 What a node's events do -- its behaviours' (each on and known, the first of each), its linked mechanics', its
   *  own (Facts). Its parents' are theirs. */
  facts(o: ObjectDef): Facts {
    let f = this.factsCache.get(o.id);
    if (f) return f;
    f = factsOf(this.runEvents(o).map((r) => r.ev), (ev) => this.liveBlocks(ev));
    const seen = new Set<string>();
    for (const use of usesOf(o)) {
      if (!use || use.off || seen.has(use.id) || !BEHAVIOUR_MAP[use.id]) continue;
      seen.add(use.id);
      addFacts(f, factsOfBehaviour(use, o));
    }
    this.factsCache.set(o.id, f);
    return f;
  }
  private all: Facts | null = null;
  /** 📋 What every node's events do, together. */
  get allFacts(): Facts {
    if (this.all) return this.all;
    const f = noFacts();
    for (const o of this.nodes) addFacts(f, this.facts(o));
    this.all = f;
    return f;
  }
  /** A node's parents, nearest first (an id that's gone, or a loop, ends the chain). */
  parentsOf(o: ObjectDef): ObjectDef[] {
    const out: ObjectDef[] = [];
    for (let id = o.parent; id && id !== o.id; ) {
      const q = this.byId.get(id);
      if (!q || out.includes(q)) break;
      out.push(q);
      id = q.parent;
    }
    return out;
  }

  // ---------- what's made as the game runs ----------
  private made: Set<string> | null = null;
  /**
   * 🐣 The names of the nodes something makes as the game runs: a Create block (and its kin: at a point, a shot, on a
   * grid, what a 🎲 table picks, 🎁 loot), a behaviour's (its shots, its loot), an item's node, and Custom code's
   * game.spawn('Name') written out (a name worked out as it runs can't be told).
   */
  get spawned(): Set<string> {
    if (this.made) return this.made;
    const all = this.allFacts;
    const out = new Set<string>(all.spawns);
    const tableNames = (t: string) => { for (const r of this.table(t)?.rows ?? []) if (r && typeof r.value === 'string') out.add(r.value.trim()); };
    const lootList = (v: string) => { if (this.table(v)) tableNames(v); else for (const x of namesIn(v)) out.add(nameOfAmount(x)); };
    for (const t of all.spawnTables) tableNames(t);
    for (const l of all.loot) lootList(l);
    for (const o of this.nodes) for (const use of usesOf(o)) {
      // (🌊 the Wave director's foes, and 🏭 a Spawner's node: made as it runs -- "Enemy is never in the game" was said
      // of a tower defense's every foe, found playtesting)
      if (use && !use.off && use.id === 'waveDirector') for (const w of parseWaves(String(settingsOf(use).waves ?? ''))) for (const f of w.foes) out.add(f.name);
      if (use && !use.off && use.id === 'spawner') { const what = String(settingsOf(use).what ?? '').trim(); if (what) out.add(what); }
      if (!use || use.off || use.id !== 'loot') continue;
      const s = settingsOf(use);
      if (s.from === 'table') tableNames(String(s.table ?? '')); else lootList(String(s.list ?? ''));
      for (const x of namesIn(s.always)) out.add(nameOfAmount(x));
    }
    for (const it of Array.isArray(this.p.items) ? this.p.items : []) if (it?.object) out.add(String(it.object).trim());
    this.made = out;
    return out;
  }
  /** A 🎲 random table by its exact name (the game's way), or null. */
  table(name: string) { return (Array.isArray(this.p.tables) ? this.p.tables : []).find((t) => t && t.name === name) ?? null; }

  // ---------- messages ----------
  private heard = new Map<string, Set<string>>();
  /** 📨 The messages a node listens for (its own events, its behaviours' and linked mechanics', its parents'). */
  listensFor(o: ObjectDef): Set<string> {
    let s = this.heard.get(o.id);
    if (s) return s;
    const parents = this.parentsOf(o);
    s = parents.length ? new Set(this.facts(o).listens) : this.facts(o).listens;
    for (const par of parents) for (const m of this.facts(par).listens) s.add(m);
    this.heard.set(o.id, s);
    return s;
  }
  /** 📨 Whether anything listens for a message (any node). */
  anyoneListens(message: string): boolean { return this.allFacts.listens.has(message); }
  /** 📨 Every message sent by anything (📨 Send message blocks, and game.send('…') written in code -- a behaviour's too). */
  get sent(): Set<string> { return this.allFacts.sends; }

  // ---------- variables ----------
  private vars: Set<string> | null = null;
  /**
   * 🔢 Every variable name there is, whoever's it is: in a Variables list (a node's, the game's, a placed copy's own
   * starting values), a 💰 currency, SET by a block (Set …, Set 🌐 global …, Pick … → into, Ask … → keep in…), by a
   * slider, checkbox or dropdown, or a joystick, or given a value in code (a behaviour's too: ❤️'s hp, hpMax). Not those
   * only ever added to or kept between (Add … to, Keep … between): those read what's there.
   */
  get knownVars(): Set<string> {
    if (this.vars) return this.vars;
    const out = new Set<string>([...this.gameDeclared(), ...this.allFacts.sets]);
    for (const o of this.nodes) {
      for (const v of Array.isArray(o.vars) ? o.vars : []) if (v?.name) out.add(v.name);
      for (const u of Array.isArray(o.ui) ? o.ui : []) if (u?.varName) out.add(u.varName);
    }
    for (const r of this.rooms) for (const i of Array.isArray(r.scene) ? r.scene : []) for (const k of Object.keys(i?.own?.vars ?? {})) out.add(k);
    this.vars = out;
    return out;
  }
  /** 🌐 The game's variables as a 🏁 rule reads them: its list, 💰 currencies, those set or added to by a global block,
   *  a widget, a joystick, or global. / game.vars. in code (once given a value as it runs, a rule can read it). */
  get knownGameVars(): Set<string> { return new Set([...this.gameDeclared(), ...this.allFacts.gameAdds]); }
  private declared: Set<string> | null = null;
  private gameDeclared(): Set<string> {
    if (this.declared) return this.declared;
    const out = new Set<string>(this.allFacts.gameSets);
    for (const v of Array.isArray(this.p.globals) ? this.p.globals : []) if (v?.name) out.add(v.name);
    for (const c of Array.isArray(this.p.currencies) ? this.p.currencies : []) if (c?.name) out.add(c.name);
    const ui = [...(Array.isArray(this.p.uiTemplates) ? this.p.uiTemplates.flatMap((t) => t?.nodes ?? []) : []), ...this.rooms.flatMap((r) => r.ui ?? [])];
    for (const u of ui) {
      if (u?.varName) out.add(u.varName);
      for (const b of u?.stick?.binds ?? []) if (b?.to === 'var' && b.name) out.add(b.name);
    }
    this.declared = out;
    return out;
  }

  // ---------- the camera, the end of the game ----------
  /** 🎥 Whether any block or code moves the camera onto something as the game runs. */
  get cameraSetByBlocks(): boolean { return this.allFacts.camera; }
  /** 🏁 Whether anything can end the game: a You win or Game over block (or Next room, which wins in the last room),
   *  game.win / game.gameOver in code, or ❤️ Health & damage set to game over. */
  get somethingEnds(): boolean { return this.allFacts.ends; }

  // ---------- win & lose ----------
  /** 🏁 Every rule set: the game's (played in the rooms without their own), and each room's own. */
  get ruleSets(): RuleSet[] {
    const out: RuleSet[] = [];
    // (a room with rules of its own plays by them, the game's not at all: runtime.ts rulesNow)
    const own = (r: Room) => !!r.rules;
    if (this.p.rules && typeof this.p.rules === 'object') out.push({ rules: this.p.rules, room: null, where: { rules: 'game' }, said: '🏁 The game’s win & lose rules', playedIn: this.rooms.filter((r) => !own(r)) });
    for (const r of this.rooms) if (r.rules && typeof r.rules === 'object') out.push({ rules: r.rules, room: r, where: { rules: r.id, room: r.id }, said: `🏁 ${r.name}’s own win & lose rules`, playedIn: [r] });
    return out;
  }

  // ---------- who needs a player ----------
  /** 🎮 The nodes that read the player's input (a joystick block, 🏃 Top-down, a platformer the player moves, 🚗 a
   *  vehicle): the likely player. */
  get inputNodes(): ObjectDef[] {
    return this.nodes.filter((o) =>
      usesOf(o).some((u) => u && !u.off && (u.id === 'topDown' || u.id === 'vehicle' || (u.id === 'platformer' && settingsOf(u).player !== false)))
      || eventsOf(o).some((ev) => this.liveBlocks(ev).some(({ a }) => STICK_BLOCKS.has(a.block))));
  }
  /** 🎮 The node that's most likely the player: the one node that reads the input, else the one called Player. */
  get likelyPlayer(): ObjectDef | null {
    const input = this.inputNodes;
    if (input.length === 1) return input[0];
    const named = this.nodes.filter((o) => /^player$/i.test(o.name.trim()));
    return named.length === 1 ? named[0] : null;
  }
}

// ============================================================
// One check's reading, shared by its rules
// ============================================================
let shared: { p: Project; scan: Scan | null } | null = null;
/**
 * 📖 The reading of a project for a rule: while checkProject runs (`sharing`), the one reading every rule shares;
 * otherwise (a rule run on its own) a fresh one -- so a reading is never kept after the project changes.
 */
export function scanOf(p: Project): Scan {
  if (shared && shared.p === p) return (shared.scan ??= new Scan(p));
  return new Scan(p);
}
/** Run `fn` with one reading of `p` shared by everything it asks (checkProject). */
export function sharing<T>(p: Project, fn: () => T): T {
  const was = shared;
  shared = { p, scan: null };
  try { return fn(); } finally { shared = was; }
}

/** An issue, with its id made from the rule's and what it's about. */
export function issue(rule: string, what: string, level: Issue['level'], text: string, where: IssueWhere, fix?: Issue['fix']): Issue {
  const out: Issue = { id: `${rule}:${what}`, rule, level, text, where };
  if (fix) out.fix = fix;
  return out;
}

// ============================================================
// 🎮 What needs a player (a node ticked Playable, controlled as the game starts)
// ============================================================
/** What a behaviour does with "the player" -- a box left blank meaning 🎮 the one the player controls -- in words; null:
 *  it doesn't need one as it's set. */
export function playerUse(use: BehaviourUse): string | null {
  if (use.off) return null;
  const s = settingsOf(use);
  const blank = (k: string) => !String(s[k] ?? '').trim();
  switch (use.id) {
    case 'followAttack': return blank('target') ? 'chases and attacks the player' : null;
    case 'pathfinding': return s.to !== 'tap' && s.to !== 'message' && blank('target') ? 'finds its way to the player' : null;
    case 'autoShooter': return s.aim !== 'ahead' && s.aim !== 'finger' && blank('target') ? 'aims and shoots at the player' : null;
    case 'collectible': return blank('by') ? 'is picked up by the player' : null;
    case 'loot': return s.when === 'tapped' ? 'is opened by the player tapping it' : s.when === 'touched' && blank('by') ? 'is opened by the player touching it' : null;
    default: return null;
  }
}
/**
 * 🎮 What else needs a player (behaviours aside: playerUse): a camera following 🎮 the player, 🏁 rules about the
 * player (reached by the player; lost when none of the player are left), a 🎮 Take control / Switch control block,
 * and the game's own Start with.
 */
export function playerNeeds(scan: Scan): { said: string; where: IssueWhere }[] {
  const out: { said: string; where: IssueWhere }[] = [];
  for (const r of scan.rooms) if (r.camera?.follow === '@player') out.push({ said: `🎥 ${r.name}’s camera follows the player`, where: { room: r.id } });
  for (const o of scan.nodes) eventsOf(o).forEach((ev, e) => {
    for (const { a, i } of scan.liveBlocks(ev)) {
      if ((a.block === 'cameraFollow' && argText(a, 'who') === '@player') || a.block === 'controlStep' || a.block === 'takeControl') {
        out.push({ said: `${nodeSaid(o)} · ${blockSaid(a)}`, where: { node: o.id, event: e, block: i } });
      }
    }
  });
  for (const set of scan.ruleSets) {
    if (!set.playedIn.length) continue;
    for (const side of ['win', 'lose'] as const) for (const rule of Array.isArray(set.rules[side]) ? set.rules[side] : []) {
      if (!rule || rule.off) continue;
      if (rule.kind === 'reach' && !String(rule.who ?? '').trim()) out.push({ said: `${set.said}: ${side === 'win' ? 'won' : 'lost'} when the player reaches ${rule.what || '…'}`, where: set.where });
      if (rule.kind === 'clear' && side === 'lose' && !String(rule.who ?? '').trim()) out.push({ said: `${set.said}: lost when none of the player are left`, where: set.where });
    }
  }
  if (String(scan.p.settings?.startControl ?? '').trim()) out.push({ said: `🎮 The game starts with ${scan.p.settings.startControl} controlled`, where: {} });
  return out;
}
