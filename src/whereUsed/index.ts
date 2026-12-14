// whereUsed/index.ts
// ------------------------------------------------------------
// 🔎 WHERE USED, EVERYWHERE: every place a game names one of its things -- a node, a sound, a room, a variable (a
// node's own, or 🌐 the game's), a path, a tile, a random table, a story, an item type, a currency, an action, a
// shape, a behaviour, a mechanic, a picture -- each with WHERE it is (so 📍 Go there can take the maker to it) and a
// line in words ("🚀 Ship › 🔁 Every frame › Play sound pop"). whereUsedSheet.ts shows them; library/used.ts does the
// same for a mechanic across every game kept on the device.
//
// It READS, by what each box IS (blocks.ts's param kinds, and the boxes this file knows name a variable, a currency,
// an action, an item or a picture):
//   • every node's events -- a 💥 touching event's nodes, a story's or a path's end, an action, a tile stepped on --
//     and their blocks' boxes: its own (switched off too, said ⏸), and what its LINKED 🧩 mechanics make as the game
//     starts ("from 🧩 Heal over time", with the mechanic value it came from); a copied mechanic's events ARE its own;
//   • its 🧲 behaviours' settings (those shown as it's set, as the checker reads them -- a behaviour switched off
//     too, said ⏸), its 🧩 mechanic uses, its look (a picture, a 3D model, what a sprite sheet was made from), its
//     parent, its shape on a grid, its own 🖼 UI;
//   • every room: the copies placed (and a copy's own starting values), its 🎵 music, its 🎥 camera, its painted 🧱
//     tiles, its own 🏁 win & lose rules, its 🖼 UI;
//   • the game: its 🏁 rules, who it starts with, 🎒 items, ⚗️ recipes, 🎲 tables, 💬 stories, 🧱 tiles' pictures,
//     ⭐ UI templates;
//   • CUSTOM CODE AND EXPRESSIONS AS WORDS ONLY: a name written there (a word, or a word in quotes) is a place that
//     MAYBE uses it -- said "in some code: maybe" -- and never more: what code does as it runs isn't read. A box that
//     names a thing for sure and has it in its code too is one place, for sure.
//
// WHOSE A 🔢 VARIABLE IS, as the game tells it: Set … (me) is this node's own; Set … of Ship (or nearest('Ship'), or
// one of Ship's copies' IDs) is Ship's; Set 🌐 global … is the game's; a box that takes the node's own variable first
// -- a list, Pick … → into, Ask … -- is the node's when the node has one by that name (its Variables list, or a block
// of its own that sets it as its own), the game's otherwise. A 💰 CURRENCY IS A GAME VARIABLE of its name: its places
// are that variable's (Earn, Pay, prices, a collectible, a 🏁 rule, Set 🌐 global…). In code a word is this node's
// variable when it has one by that name, else the game's when the game has one: another node's (Ship.hp, other.hp)
// isn't told.
//
// A name is matched THE GAME'S WAY: a node, a path, a tile, a table, a shape, an action and a picture exactly
// (capitals too); a sound by its name in any case, with its file ending or not, and a room and a story by name in any
// case or by id -- the first that matches, as the game finds it; an item by its exact name (the first).
//
// Pure: no page, no editor state, nothing changed (not even an older project's one scene: it's read where it is).
// QUICK: countUses reads a whole game once (code is read only when its maybes are asked for). MEASURED on the build
// machine (shared, busy; scripts/test-where-used.mts, five runs): a 100-node, 20-room game counted in 3.7 to 4.6 ms
// (the fastest of 15; a first count, 11 to 47 ms), its code's maybes as well in 4.5 to 5.5 ms; one usesOf in 4.6 to
// 5.8 ms -- under the 30 ms a list of counts may take.
// ------------------------------------------------------------
import type { Action, Asset, EventDef, GameRule, ObjectDef, Project, Room, UiNode, WinLoseRules } from '../types';
import type { BehaviourUse } from '../behaviours/types';
import type { MechanicDef, MechanicUse } from '../mechanics/types';
import { BLOCK_MAP, EVENT_MAP, NODE_EVENTS, blockSummary, eventTitle, offMask } from '../blocks';
import { BEHAVIOUR_MAP, settingsOf, shownSettings } from '../behaviours';
import { keptDef, linkedEvents } from '../mechanics/uses';
import { paramsUsed } from '../mechanics/fill';
import { lootList } from '../loot';
import { codeName } from '../names';

// ============================================================
// What can be looked for, and where it can be
// ============================================================
/** The kinds of thing whose places can be found. */
export type UsedKind = 'node' | 'sound' | 'room' | 'var' | 'global' | 'path' | 'tile' | 'table' | 'story' | 'item' | 'currency' | 'action' | 'shape' | 'behaviour' | 'mechanic' | 'asset';
/** Every kind, in the order the editor lists them. */
export const USED_KINDS: readonly UsedKind[] = ['node', 'sound', 'room', 'var', 'global', 'path', 'tile', 'table', 'story', 'item', 'currency', 'action', 'shape', 'behaviour', 'mechanic', 'asset'];

/**
 * 🔎 One thing of a game, as where-used looks for it. `id` is its id (ObjectDef.id, an Asset's id, Room.id, PathDef.id,
 * TileDef.id, RandomTable.id, Story.id, ItemType.id, Currency.id, a shape's id, a behaviour's id, MechanicDef.id) --
 * or, for a 🔢 variable ('var': a node's own; 'global': 🌐 the game's) and a 🎮 action, its NAME. A 'var' says whose
 * in `node` (the node's id). An 'asset' that's a sound is looked for as the 'sound' it is.
 */
export type UsedRef = { kind: UsedKind; id: string; node?: string /* for 'var': whose (its node's id) */ };

/** What sort of place a use is (what 📍 Go there opens). */
export type UseSpot =
  /** An event's own setting names it (`node`, `event`; `box` 'param'). */
  | 'event'
  /** A block's box names it (`node`, `event`, `block`, `box`: the box's key). */
  | 'block'
  /** A 🧲 behaviour on a node (`node`, `behaviour`; `setting`: the setting that names it -- none: the behaviour itself). */
  | 'behaviour'
  /** A 🧩 mechanic use on a node (`node`, `mechanic.use`); with `mechanic.event` / `.block`, what a LINKED use makes
   *  as the game starts (places in its made events), and `mechanic.param` the value it came from. */
  | 'mechanic'
  /** One of a node's own settings (`node`, `field`: 'look' its picture, 'model' its live 3D model, 'sheet' what its
   *  sprite sheet was made from, 'parent', 'pieceShape'). */
  | 'node'
  /** A node's copies placed in a room (`room`, `node`, `copies`: their ids; `copy` the first). */
  | 'copies'
  /** A placed copy's own starting value (`room`, `copy`, `node`, `box`: the variable). */
  | 'copy'
  /** One of a room's settings (`room`, `field`: 'music', 'camera', 'tiles'). */
  | 'room'
  /** A 🏁 win & lose rule (`rules`: 'game' or a room's id; `room` too for a room's own; `side`, `rule` its place). */
  | 'rules'
  /** A piece of 🖼 UI (`ui`: whose list it's in and the piece's id; `field` what of it). */
  | 'ui'
  /** One of the game's settings (`field`: 'startControl'). */
  | 'settings'
  /** A 🎒 item type (`item`: its id; `field`: 'next', 'object', 'shape', 'price', 'sell'). */
  | 'item'
  /** A ⚗️ recipe (`recipe`: its id; `field`: 'input' or 'output'; `row`: which input). */
  | 'recipe'
  /** A 🎲 random table's entry (`table`: its id; `row`). */
  | 'table'
  /** A 💬 story's line (`story`: its id; `line`; `field`: 'image' or 'live'). */
  | 'story'
  /** A 🧱 tile kind's picture (`tile`: its id). */
  | 'tile';

/** 📍 One place a thing is used: where it is, and a line in words. */
export interface UsePlace {
  spot: UseSpot;
  /** The node it's on (its id). */
  node?: string;
  /** A node's own event (its place in the node's list, from 0) and a block in it. */
  event?: number;
  block?: number;
  /** Which box of the block (its key), 'param' for an event's own setting, or a copy's variable. */
  box?: string;
  /** A 🧲 behaviour's id, and its setting's key. */
  behaviour?: string;
  setting?: string;
  /** A 🧩 mechanic use: its id and its mechanic's; what a linked one makes (its event and block, from 0) and the value
   *  it came from (a parameter's key). */
  mechanic?: { use: string; mechanic: string; event?: number; block?: number; param?: string };
  /** A room (its id), a placed copy (its id), a node's copies there. */
  room?: string;
  copy?: string;
  copies?: string[];
  /** 🏁 Whose rules ('game' or a room's id), which side, which rule (from 0). */
  rules?: 'game' | string;
  side?: 'win' | 'lose';
  rule?: number;
  /** 🖼 A piece of UI: whose list it's in ('room' a room's, 'node' a node's own, 'template' a ⭐ UI template's) --
   *  that one's id -- and the piece's id. */
  ui?: { in: 'room' | 'node' | 'template'; owner: string; piece: string };
  /** What of it (see UseSpot). */
  field?: string;
  /** A 🎒 item type's, ⚗️ recipe's, 🎲 table's, 💬 story's or 🧱 tile's id; a row of a list in it, a story's line. */
  item?: string;
  recipe?: string;
  table?: string;
  story?: string;
  tile?: string;
  row?: number;
  line?: number;
  /** 💻 Found as a word in some code: it MAYBE uses it (never claimed). */
  maybe?: boolean;
  /** ⏸ Switched off (kept: it names it, and would again if switched on). */
  off?: boolean;
  /** The group it's listed under: 'node:<id>', 'room:<id>' or 'game'. */
  group: string;
  /** Its words, part by part, its group's first ("🚀 Ship", "🔁 Every frame", "Play sound pop"). */
  said: string[];
  /** Its words in one line ("🚀 Ship › 🔁 Every frame › Play sound pop"). */
  text: string;
}

/** A place before its line is joined and its maybe is set. */
type Draft = Omit<UsePlace, 'text' | 'maybe'>;
type Make = () => Draft;

/**
 * 🔑 A thing's key in countUses: `${kind}:${id}` -- a 'var''s `var:${node}:${name}` (whose first: two nodes can each
 * have an hp).
 */
export function refKey(ref: UsedRef): string {
  return ref.kind === 'var' ? `var:${ref.node ?? ''}:${ref.id}` : `${ref.kind}:${ref.id}`;
}

// ============================================================
// Small helpers
// ============================================================
const arr = <T,>(x: T[] | undefined | null): T[] => (Array.isArray(x) ? x.filter((v) => v !== null && v !== undefined) : []);
const isObj = (x: unknown): x is Record<string, any> => !!x && typeof x === 'object';
const low = (s: unknown) => String(s ?? '').trim().toLowerCase();
/** A sound's name without its file ending ("pop.wav" → "pop"), the game's way (sound.ts find). */
const plain = (s: unknown) => low(s).replace(/\.[a-z0-9]{2,4}$/, '');
const isAudio = (a: Asset) => String(a?.mime ?? '').startsWith('audio/');
const isImage = (a: Asset) => String(a?.mime ?? '').startsWith('image/');
/** A list of things in one box ("Rock, Pebble"): each, trimmed, blanks left out, each once. */
const namesIn = (v: unknown): string[] => [...new Set(String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean))];
/** A node's name before its number ("Spike 3", "Big Rock: 2" → "Spike", "Big Rock"), as the behaviours read them. */
const nameOfAmount = (x: string) => x.replace(/(?:\s*[:=]\s*|\s+[x×*]?\s*)-?\d+(?:\.\d+)?$/, '').trim();
/** The {key} a mechanic's raw value came from (none: written in). */
const paramOf = (raw: unknown): string | undefined => (typeof raw === 'string' && raw.includes('{') ? paramsUsed(raw)[0] : undefined);
/** A few names, then "…". */
const someNames = (names: string[], most = 3) => names.slice(0, most).join(', ') + (names.length > most ? '…' : '');

/** A node in words: its emoji (when it's drawn as one) and its name. */
export function nodeSaid(o: ObjectDef): string {
  const e = o?.sprite?.shape === 'emoji' && o.sprite.emoji ? `${o.sprite.emoji} ` : '';
  return `${e}${o?.name ?? '?'}`;
}
const evSaid = (ev: EventDef) => { try { return EVENT_MAP[ev.type] ? eventTitle(ev) : `“${ev.type}”`; } catch { return String(ev?.type); } };
const blockSaid = (a: Action) => { try { return BLOCK_MAP[a.block] ? blockSummary(a) : `“${a.block}”`; } catch { return String(a?.block); } };
const behaviourSaid = (id: string) => { const d = BEHAVIOUR_MAP[id]; return d ? `${d.icon} ${d.name}` : `“${id}”`; };
const offed = (s: string, off: boolean | undefined) => (off ? `⏸ ${s}` : s);
/** A 🏁 rule in a few words. */
function ruleSaid(rule: GameRule): string {
  switch (rule.kind) {
    case 'clear': return `👾 none of ${rule.who || 'the player'} are left`;
    case 'reach': return `🏁 ${rule.who || 'the player'} reaches ${rule.what || '…'}`;
    case 'score': return `🏆 the score reaches ${rule.value ?? '…'}`;
    case 'time': return `⏱ ${rule.value ?? '…'} seconds have gone`;
    case 'var': return `🔢 ${rule.name || '…'} ${rule.below ? 'falls to' : 'reaches'} ${rule.value ?? '…'}`;
    case 'lives': return '🖤 the lives run out';
    case 'health': return '💔 the health runs out';
    default: return String((rule as GameRule)?.kind);
  }
}

// ============================================================
// Which boxes name what (beyond a param's own kind)
// ============================================================
/** Whose variable a box names: 'own' this node's; 'game' 🌐 the game's; 'ownFirst' the node's if it has it, else the
 *  game's; 'of' whoever the block's Whose box says; 'object' each node of its Object box. */
type Whose = 'own' | 'game' | 'ownFirst' | 'of' | 'object';
/** The blocks whose boxes name a 🔢 variable (or a 💰 currency: a game variable), and whose it is (blocks.ts toCode;
 *  runtime.ts listOf / setVarNamed take a copy's own first). */
const VAR_BOXES: Record<string, [string, Whose][]> = {
  setVar: [['name', 'of']], addVar: [['name', 'of']], setVarOf: [['name', 'object']],
  setVarRandom: [['name', 'own']], clampVar: [['name', 'own']], ifVar: [['name', 'own']], setNoise: [['name', 'own']], mergePieces: [['var', 'own']],
  setGlobal: [['name', 'game']], addGlobal: [['name', 'game']], askText: [['name', 'game']],
  earn: [['currency', 'game']], spend: [['currency', 'game']], ifAfford: [['currency', 'game']],
  listAdd: [['list', 'ownFirst']], listRemove: [['list', 'ownFirst']], listRemoveAt: [['list', 'ownFirst']], listSetAt: [['list', 'ownFirst']],
  listShuffle: [['list', 'ownFirst']], listSort: [['list', 'ownFirst']], listClear: [['list', 'ownFirst']], ifInList: [['list', 'ownFirst']],
  listPick: [['list', 'ownFirst'], ['into', 'ownFirst']], forEach: [['list', 'ownFirst'], ['item', 'ownFirst']],
  tablePick: [['into', 'ownFirst']], tablePickToList: [['list', 'ownFirst']],
  shapeSet: [['into', 'ownFirst']], shapeRandom: [['into', 'ownFirst']], shapeTurn: [['var', 'ownFirst']], shapeFlip: [['var', 'ownFirst']], ifShapeCells: [['var', 'ownFirst']],
  timerRead: [['into', 'ownFirst']], itemNumber: [['into', 'ownFirst']], itemInfo: [['into', 'ownFirst']], mergeTwo: [['into', 'ownFirst']],
  craftList: [['list', 'ownFirst']], ifCanCraft: [['list', 'ownFirst']], buyItem: [['list', 'ownFirst']], sellItem: [['list', 'ownFirst']],
};
/** The blocks that set a variable as the node's OWN when their Whose box is blank (a variable it then has). */
const SETS_OWN = new Set(['setVar', 'addVar', 'setVarRandom', 'setNoise', 'clampVar', 'keepHighest', 'keepLowest']);
/** Expression boxes that say WHO (a node's name, nearest('Ship'), a copy's ID; me, other, global, next…). */
const WHO_BOXES = new Set(['setVar.of', 'addVar.of', 'keepHighest.of', 'keepLowest.of', 'takeControl.target', 'ifControlled.target', 'ifDistThen.from', 'ifDistThen.to']);
/** Expression boxes that take an item: its name in quotes is that item for sure. */
const ITEM_BOXES = new Set(['itemNumber.item', 'itemInfo.item', 'ifItemTag.item', 'mergeTwo.a', 'mergeTwo.b', 'ifMerge.a', 'ifMerge.b', 'buyItem.item', 'sellItem.item']);
/** Text boxes that take a 🖼 picture by its name (the draw API's imageOf: an image asset's exact name). */
const PICTURE_BOXES = new Set(['drawPicture.name', 'drawPanel.image']);
/** Words a node box takes that aren't nodes (runtime.ts: camera.follow('@player'), send(…, 'all')). */
const NOT_NODES: Record<string, string[]> = { 'cameraFollow.who': ['@player'], 'sendMessage.to': ['all'] };
/** A word that means "the nearest / farthest / a random one of" a node in code: nearest('Ship'). */
const ONE_OF = /^(?:nearest|farthest|randomOne)\(\s*(['"`])(.+?)\1\s*\)$/;
/** A whole expression that's one word in quotes: 'Sword', "Big Rock". */
const QUOTED_WHOLE = /^(['"`])(.*)\1$/;
/** The words in code: a word in quotes (its words, whole), or a word of code. */
const TOKENS = /(['"`])((?:\\.|(?!\1)[^\\\n])*)\1|([A-Za-z_$][\w$]*)/g;
/** {name}s in a text box (drawn texts put a variable's value there). */
const BRACES = /\{([^{}\n]+)\}/g;

// ============================================================
// The walk: every place, once
// ============================================================
/** What the walk hands each place it finds: its thing's key, an id for the spot (so a maybe at a place already
 *  found for sure isn't said twice), how to say it (only made when it's wanted), and whether it's a code maybe. */
interface Sink {
  hit(key: string, at: string, make: Make, maybe: boolean): void;
  /** Code is read as words (the maybes are wanted). */
  code: boolean;
}
/** Where an event is, as the walk goes through it. */
interface EvCx {
  o: ObjectDef;
  /** Its spot's id ('n:<node>:e3', 'm:<node>:<use>:e1'). */
  at: string;
  /** The event, and one of its blocks, as a place (`box`: what of it). */
  ev: (box: string) => Draft;
  block: (i: number, a: Action, box: string) => Draft;
  /** A linked mechanic's event as its definition has it (which value a box came from). */
  raw?: EventDef;
  off: boolean;
}

class Walk {
  private readonly p: Project;
  private readonly sink: Sink;
  private readonly rooms: Room[];
  private readonly nodes: ObjectDef[];
  private readonly byName = new Map<string, ObjectDef[]>();
  private readonly byCode = new Map<string, ObjectDef[]>();
  private readonly byId = new Map<string, ObjectDef>();
  /** A placed copy's ID in code (Ship1) → its node. */
  private readonly copyNode = new Map<string, ObjectDef>();
  private readonly sounds: Asset[];
  private readonly images = new Map<string, string[]>();
  private readonly paths = new Map<string, string[]>();
  private readonly tiles = new Map<string, string[]>();
  private readonly tables = new Map<string, string[]>();
  private readonly shapes = new Map<string, string[]>();
  private readonly items = new Map<string, string>();
  private readonly tagged = new Map<string, string[]>();
  private readonly actions = new Set<string>();
  /** 🌐 The game's variables that code can mean (its list, currencies, and every one named for sure). */
  private readonly globals = new Set<string>();
  /** Each node's own variables (its list, and those its own blocks set as its own). */
  private readonly own = new Map<string, Set<string>>();
  private readonly linked = new Map<string, { use: MechanicUse; def: MechanicDef; events: EventDef[]; raws: EventDef[] }[]>();
  private readonly mechNames = new Map<string, string>();
  private readonly codes: { text: string; o: ObjectDef | null; at: string; make: Make }[] = [];
  private readonly sure = new Set<string>();

  /** `also`: a thing looked for that the game may not list (a 🌐 variable or an 🎮 action only code names). */
  constructor(p: Project, sink: Sink, also?: { global?: string; action?: string }) {
    this.p = p;
    this.sink = sink;
    const rooms = arr(p.rooms).filter(isObj) as Room[];
    this.rooms = rooms.length ? rooms : [{ id: 'room-1', name: 'Room 1', scene: arr(p.scene) }];
    this.nodes = arr(p.objects).filter((o) => isObj(o) && typeof o.name === 'string');
    const add = <T,>(m: Map<string, T[]>, k: string, v: T) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
    for (const o of this.nodes) {
      add(this.byName, o.name, o);
      const c = codeName(o.name);
      if (c !== o.name) add(this.byCode, c, o);
      this.byId.set(o.id, o);
    }
    for (const r of this.rooms) for (const i of arr(r.scene)) {
      const o = isObj(i) ? this.byId.get(i.objectId) : undefined;
      if (o && i.name && !this.copyNode.has(i.name)) this.copyNode.set(i.name, o);
    }
    const assets = arr(p.assets).filter(isObj);
    this.sounds = assets.filter(isAudio);
    for (const a of assets) if (isImage(a)) add(this.images, a.name, a.id);
    for (const r of this.rooms) for (const x of arr(r.paths)) if (isObj(x)) add(this.paths, x.name, x.id);
    for (const t of arr(p.tiles)) if (isObj(t)) add(this.tiles, t.name, t.id);
    for (const t of arr(p.tables)) if (isObj(t)) add(this.tables, t.name, t.id);
    for (const s of arr(p.shapes)) if (isObj(s)) add(this.shapes, s.name, s.id);
    for (const it of arr(p.items)) if (isObj(it)) {
      if (!this.items.has(it.name)) this.items.set(it.name, it.id);
      for (const t of arr(it.tags)) add(this.tagged, String(t), it.id);
    }
    for (const a of arr(p.settings?.actions)) if (isObj(a) && a.name) this.actions.add(a.name);
    for (const v of arr(p.globals)) if (isObj(v) && v.name) this.globals.add(v.name);
    for (const c of arr(p.currencies)) if (isObj(c) && c.name) this.globals.add(c.name);
    if (also?.global) this.globals.add(also.global);
    if (also?.action) this.actions.add(also.action);
    for (const d of arr(p.mechanics)) if (isObj(d) && !this.mechNames.has(d.id)) this.mechNames.set(d.id, d.name);
    // (each node's own variables: before any box is read, so a box that takes its own first knows)
    for (const o of this.nodes) {
      const mine = new Set<string>();
      for (const v of arr(o.vars)) if (isObj(v) && v.name) mine.add(v.name);
      const sets = (ev: EventDef) => {
        for (const a of arr(ev?.actions)) {
          if (!isObj(a) || !SETS_OWN.has(a.block) || !isObj(a.args)) continue;
          const of = String(a.args.of ?? '').trim();
          const n = String(a.args.name ?? '').trim();
          if (n && (!of || of === 'me' || of === 'self')) mine.add(n);
        }
      };
      for (const ev of arr(o.events)) if (isObj(ev)) sets(ev);
      for (const l of this.linkedOf(o)) for (const ev of l.events) sets(ev);
      for (const use of arr(o.behaviours)) if (isObj(use) && use.id === 'health') mine.add(String(settingsOf(use).name ?? '').trim() || 'hp');
      this.own.set(o.id, mine);
    }
  }

  // ---------- finding a thing by the name a box holds, the game's way ----------
  private nodesNamed(n: string): ObjectDef[] { return this.byName.get(n) ?? []; }
  private soundKey(v: string): string | null {
    const n = low(v), pl = plain(v);
    if (!n) return null;
    const a = this.sounds.find((x) => low(x.name) === n || plain(x.name) === pl);
    return a ? `sound:${a.id}` : null;
  }
  private roomKey(v: string): string | null {
    if (!String(v ?? '').trim()) return null;
    const r = this.rooms.find((x) => x.id === v) ?? this.rooms.find((x) => low(x.name) === low(v));
    return r ? `room:${r.id}` : null;
  }
  private storyKey(v: string): string | null {
    if (!String(v ?? '').trim()) return null;
    const s = arr(this.p.stories).find((x) => isObj(x) && (low(x.name) === low(v) || x.id === v));
    return s ? `story:${s.id}` : null;
  }
  private keysOf(kind: 'path' | 'tile' | 'table' | 'shape' | 'asset', v: string): string[] {
    const m = kind === 'path' ? this.paths : kind === 'tile' ? this.tiles : kind === 'table' ? this.tables : kind === 'shape' ? this.shapes : this.images;
    return (m.get(String(v ?? '').trim()) ?? []).map((id) => `${kind}:${id}`);
  }
  private itemKey(v: string): string | null { const id = this.items.get(String(v ?? '').trim()); return id ? `item:${id}` : null; }
  /** A node's own variables. */
  private ownsVar(o: ObjectDef, name: string): boolean { return !!this.own.get(o.id)?.has(name); }
  /** A variable a box names from a node: its own (when it has it, for a box that takes its own first) or the game's. */
  private varKey(o: ObjectDef, name: string, whose: 'own' | 'game' | 'ownFirst'): string {
    if (whose === 'own' || (whose === 'ownFirst' && this.ownsVar(o, name))) return `var:${o.id}:${name}`;
    return `global:${name}`;
  }
  /** WHO an expression means: me, 🌐 the game, nodes (by name, nearest('Ship'), a copy's ID), or code. */
  private whoOf(v: unknown): { who: 'self' | 'game' | 'none' | 'code' } | { who: 'nodes'; nodes: ObjectDef[] } {
    const t = String(v ?? '').trim();
    if (!t || t === 'me' || t === 'self') return { who: 'self' };
    if (t === 'global' || t === 'game') return { who: 'game' };
    if (t === 'next' || t === 'previous' || t === 'other') return { who: 'none' };
    const one = ONE_OF.exec(t);
    const name = one ? one[2].trim() : t;
    const nodes = this.byName.get(name) ?? this.byCode.get(name) ?? [];
    if (nodes.length) return { who: 'nodes', nodes };
    const copy = this.copyNode.get(name);
    if (copy) return { who: 'nodes', nodes: [copy] };
    return { who: 'code' };
  }

  // ---------- handing places on ----------
  private hit(key: string | null, at: string, make: Make) {
    if (!key) return;
    if (key.startsWith('global:')) this.globals.add(key.slice(7));
    if (this.sink.code) this.sure.add(`${key}|${at}`);
    this.sink.hit(key, at, make, false);
  }
  /** Some code at a place: read as words at the end of the walk (when the maybes are wanted). */
  private code(text: unknown, o: ObjectDef | null, at: string, make: Make) {
    if (!this.sink.code || typeof text !== 'string' || !text.trim()) return;
    this.codes.push({ text, o, at, make });
  }
  /** The things a word of code may mean (in node `o`'s code, or the game's). */
  private wordKeys(t: string, quoted: boolean, o: ObjectDef | null, out: Set<string>) {
    if (!t) return;
    for (const n of this.byName.get(t) ?? []) out.add(`node:${n.id}`);
    for (const n of this.byCode.get(t) ?? []) out.add(`node:${n.id}`);
    const copy = this.copyNode.get(t);
    if (copy) out.add(`node:${copy.id}`);
    if (o && this.ownsVar(o, t)) out.add(`var:${o.id}:${t}`);
    else if (this.globals.has(t)) out.add(`global:${t}`);
    if (!quoted) return;
    for (const k of [this.soundKey(t), this.roomKey(t), this.storyKey(t), this.itemKey(t)]) if (k) out.add(k);
    for (const kind of ['path', 'tile', 'table', 'shape', 'asset'] as const) for (const k of this.keysOf(kind, t)) out.add(k);
    if (this.actions.has(t)) out.add(`action:${t}`);
  }
  /** The code kept, read as words: a maybe for each thing it names, once a place, unless that place names it for sure. */
  private readCode() {
    for (const c of this.codes) {
      const keys = new Set<string>();
      for (const m of c.text.matchAll(TOKENS)) {
        if (m[3] !== undefined) this.wordKeys(m[3], false, c.o, keys);
        else this.wordKeys(m[2] ?? '', true, c.o, keys);
      }
      for (const key of keys) {
        const once = `${key}|${c.at}`;
        if (this.sure.has(once)) continue;
        this.sure.add(once);
        this.sink.hit(key, c.at, c.make, true);
      }
    }
  }

  // ---------- the whole game ----------
  run() {
    for (const o of this.nodes) this.node(o);
    for (const r of this.rooms) this.room(r);
    this.game();
    if (this.sink.code) this.readCode();
  }

  // ---------- a node ----------
  /** A node's linked mechanic uses, each with what it makes as the game starts (once a walk). */
  private linkedOf(o: ObjectDef) {
    let got = this.linked.get(o.id);
    if (got) return got;
    got = [];
    const seen = new Set<string>();
    for (const use of arr(o.mechanics)) {
      // (a second use of the same mechanic makes nothing: mechanics/uses.ts mechanicEvents)
      if (!isObj(use) || !use.linked || seen.has(use.mechanic)) continue;
      seen.add(use.mechanic);
      let def: MechanicDef | null = null;
      let events: EventDef[] = [];
      try { def = keptDef(this.p, use.mechanic, use.version); events = def ? linkedEvents(use, def) : []; } catch { events = []; }
      if (!def) continue;
      const raws = arr(def.makes?.events).filter(isObj) as EventDef[];
      got.push({ use, def, events, raws });
    }
    this.linked.set(o.id, got);
    return got;
  }

  private node(o: ObjectDef) {
    const head = nodeSaid(o), group = `node:${o.id}`, node = o.id;
    // ---- its own events (a copied mechanic's among them) ----
    arr(o.events).forEach((ev, e) => {
      if (!isObj(ev)) return;
      const from = ev.from ? `🧩 ${this.mechNames.get(ev.from.mechanic) ?? ev.from.mechanic}` : null;
      const said = () => [head, ...(from ? [from] : []), offed(evSaid(ev), ev.off)];
      this.event({
        o, at: `n:${o.id}:e${e}`, off: !!ev.off,
        ev: (box) => ({ spot: 'event', node, event: e, box, group, said: said(), off: !!ev.off }),
        block: (i, a, box) => ({ spot: 'block', node, event: e, block: i, box, group, said: [...said(), offed(blockSaid(a), a.off)], off: true }),
      }, ev);
    });
    // ---- what its linked mechanics make as the game starts ----
    for (const { use, def, events, raws } of this.linkedOf(o)) {
      const from = `from 🧩 ${def.name}`;
      const mech = (k: number, extra: { block?: number; param?: string }) => ({ use: use.id, mechanic: use.mechanic, event: k, ...extra });
      events.forEach((ev, k) => {
        const raw = raws[k];
        const said = () => [head, offed(from, use.off), evSaid(ev)];
        this.event({
          o, at: `m:${o.id}:${use.id}:e${k}`, off: !!use.off, raw,
          ev: () => ({ spot: 'mechanic', node, mechanic: mech(k, { param: paramOf(raw?.param) }), group, said: said(), off: !!use.off }),
          block: (i, a, box) => ({ spot: 'mechanic', node, mechanic: mech(k, { block: i, param: paramOf(raw?.actions?.[i]?.args?.[box]) }), group, said: [...said(), blockSaid(a)], off: true }),
        }, ev);
      });
    }
    // ---- its behaviours ----
    arr(o.behaviours).forEach((use) => { if (isObj(use)) this.behaviour(o, use as BehaviourUse, head, group); });
    // ---- its mechanic uses ----
    for (const use of arr(o.mechanics)) {
      if (!isObj(use)) continue;
      const name = this.mechNames.get(use.mechanic) ?? use.mechanic;
      this.hit(`mechanic:${use.mechanic}`, `n:${o.id}:u:${use.id}`, () => ({
        spot: 'mechanic', node, mechanic: { use: use.id, mechanic: use.mechanic }, group, off: !!use.off,
        said: [head, offed(`🧩 ${name} (${use.linked ? 'linked' : 'copied'}, v${use.version})`, use.off)],
      }));
    }
    // ---- its look, its parent, its shape on a grid ----
    const s = isObj(o.sprite) ? o.sprite : null;
    if (s?.assetId) {
      const shown = s.shape === 'image' || s.shape === 'sheet';
      this.hit(`asset:${s.assetId}`, `n:${o.id}:look`, () => ({ spot: 'node', node, field: 'look', group, off: !shown,
        said: [head, shown ? `🖼 its look (${s.shape === 'sheet' ? 'a sprite sheet' : 'a picture'})` : `🖼 its picture, kept (its look is now ${s.shape === 'none' ? 'nothing' : `a${s.shape === 'emoji' ? 'n' : ''} ${s.shape === 'rect' ? 'box' : s.shape}`})`] }));
    }
    if (s?.model?.assetId) this.hit(`asset:${s.model.assetId}`, `n:${o.id}:model`, () => ({ spot: 'node', node, field: 'model', group, off: s.shape !== 'model', said: [head, '🧍 its live 3D model'] }));
    const made = s?.sheet?.source?.modelAssetId;
    if (made) this.hit(`asset:${made}`, `n:${o.id}:sheet`, () => ({ spot: 'node', node, field: 'sheet', group, said: [head, '🧊 its sprite sheet was made from it'] }));
    if (o.parent && o.parent !== o.id) this.hit(`node:${o.parent}`, `n:${o.id}:parent`, () => ({ spot: 'node', node, field: 'parent', group, said: [head, '🧬 its parent node (it does its events too)'] }));
    if (o.pieceShape) for (const k of this.keysOf('shape', o.pieceShape)) this.hit(k, `n:${o.id}:piece`, () => ({ spot: 'node', node, field: 'pieceShape', group, said: [head, '🧩 its shape on a grid'] }));
    // ---- its own UI ----
    this.ui(arr(o.ui), { in: 'node', owner: o.id, head, group, o });
  }

  /** ⚡ One event: its own setting, and its blocks' boxes. */
  private event(cx: EvCx, ev: EventDef) {
    const { o } = cx;
    const param = String(ev.param ?? '').trim();
    const ek = EVENT_MAP[ev.type]?.param?.kind;
    const evHit = (key: string | null) => this.hit(key, cx.at, () => cx.ev('param'));
    if (param) {
      if (NODE_EVENTS.has(ev.type)) for (const n of namesIn(param)) for (const x of this.nodesNamed(n)) evHit(`node:${x.id}`);
      else if (ev.type === 'tileEnter') for (const k of this.keysOf('tile', param)) evHit(k);
      else if (ek === 'story') evHit(this.storyKey(param));
      else if (ek === 'path') for (const k of this.keysOf('path', param)) evHit(k);
      else if (ek === 'action') evHit(`action:${param}`);
    }
    // (its blocks, with their places in its list: a broken entry is passed over, the others keep their places)
    const kept: { a: Action; i: number }[] = [];
    arr(ev.actions).forEach((a, i) => { if (isObj(a)) kept.push({ a: isObj(a.args) ? a : { ...a, args: {} }, i }); });
    let mask: boolean[] = [];
    try { mask = offMask(kept.map((x) => x.a)); } catch { mask = []; }
    kept.forEach(({ a, i }, k) => this.block(cx, a, i, cx.off || !!ev.off || !!mask[k]));
  }

  /** 🧱 One block's boxes. */
  private block(cx: EvCx, a: Action, i: number, off: boolean) {
    const { o } = cx;
    const def = BLOCK_MAP[a.block];
    if (!def) return;
    const at = `${cx.at}:b${i}`;
    const place = (box: string): Make => () => { const d = cx.block(i, a, box); d.off = off || undefined; return d; };
    const hit = (key: string | null, box: string) => this.hit(key, at, place(box));
    const args = a.args;
    for (const q of def.params) {
      const raw = args[q.key];
      const v = String(raw ?? '').trim();
      const kq = `${a.block}.${q.key}`;
      switch (q.kind) {
        case 'object': {
          const not = NOT_NODES[kq] ?? [];
          for (const n of namesIn(v)) if (!not.includes(n)) for (const x of this.nodesNamed(n)) hit(`node:${x.id}`, q.key);
          break;
        }
        case 'room': hit(this.roomKey(v), q.key); break;
        case 'story': hit(this.storyKey(v), q.key); break;
        case 'sound': hit(this.soundKey(v), q.key); break;
        case 'path': case 'tile': case 'table': case 'shape': for (const k of this.keysOf(q.kind, v)) hit(k, q.key); break;
        case 'expr': {
          if (WHO_BOXES.has(kq)) {
            const w = this.whoOf(v);
            if (w.who === 'nodes') { for (const x of w.nodes) hit(`node:${x.id}`, q.key); break; }
            if (w.who !== 'code') break;
          }
          if (ITEM_BOXES.has(kq)) { const m = QUOTED_WHOLE.exec(v); if (m) { hit(this.itemKey(m[2]), q.key); break; } }
          this.code(v, o, at, place(q.key));
          break;
        }
        case 'code': this.code(v, o, at, place(q.key)); break;
        case 'text': {
          if (kq === 'ifAction.action') hit(`action:${v || 'Fire'}`, q.key);
          else if (PICTURE_BOXES.has(kq)) for (const k of this.keysOf('asset', v)) hit(k, q.key);
          else if (kq === 'shapeRandom.names') for (const n of namesIn(v)) for (const k of this.keysOf('shape', n)) hit(k, q.key);
          else if (kq === 'dropLoot.from' && v) {
            // (a 🎲 table's name, or a list with chances: "Coin 60, Gem 30" -- runtime.ts lootPick)
            const tables = this.keysOf('table', v);
            if (tables.length) for (const k of tables) hit(k, q.key);
            else for (const e of lootList(v)) if (e.name) for (const x of this.nodesNamed(e.name)) hit(`node:${x.id}`, q.key);
          }
          if (typeof raw === 'string' && raw.includes('{')) for (const m of raw.matchAll(BRACES)) this.code(m[1], o, at, place(q.key));
          break;
        }
        default: break;
      }
    }
    // ---- 🔢 the variables (and 💰 currencies) its boxes name ----
    for (const [key, whose] of VAR_BOXES[a.block] ?? []) {
      // (a box never set is its default, as the block was made; one emptied is empty)
      const given = args[key] === undefined ? def.params.find((x) => x.key === key)?.default : args[key];
      const name = String(given ?? '').trim();
      if (!name) continue;
      if (whose === 'of') {
        const w = this.whoOf(args.of);
        if (w.who === 'self') hit(`var:${o.id}:${name}`, key);
        else if (w.who === 'game') hit(`global:${name}`, key);
        else if (w.who === 'nodes') for (const x of w.nodes) hit(`var:${x.id}:${name}`, key);
      } else if (whose === 'object') {
        for (const n of namesIn(args.object)) for (const x of this.nodesNamed(n)) hit(`var:${x.id}:${name}`, key);
      } else hit(this.varKey(o, name, whose), key);
    }
  }

  /** 🧲 A behaviour on a node: the behaviour itself, and its settings (those shown as it's set). */
  private behaviour(o: ObjectDef, use: BehaviourUse, head: string, group: string) {
    const node = o.id, off = !!use.off;
    const at = `n:${o.id}:h:${use.id}`;
    this.hit(`behaviour:${use.id}`, at, () => ({ spot: 'behaviour', node, behaviour: use.id, group, off, said: [head, offed(behaviourSaid(use.id), off)] }));
    const def = BEHAVIOUR_MAP[use.id];
    if (!def) return;
    let shown: ReturnType<typeof shownSettings> = [];
    let s: Record<string, unknown> = {};
    try { shown = shownSettings(use); s = settingsOf(use); } catch { return; }
    for (const sd of shown) {
      const v = String(s[sd.key] ?? '').trim();
      const here = `${at}.${sd.key}`;
      const place: Make = () => ({ spot: 'behaviour', node, behaviour: use.id, setting: sd.key, group, off, said: [head, offed(behaviourSaid(use.id), off), sd.label] });
      const hit = (key: string | null) => this.hit(key, here, place);
      const kk = `${use.id}.${sd.key}`;
      const amounts = sd.kind === 'text' && (sd as { names?: boolean }).names === true;
      if (sd.kind === 'object' || amounts) {
        for (const raw of namesIn(v)) { const n = amounts ? nameOfAmount(raw) : raw; for (const x of this.nodesNamed(n)) hit(`node:${x.id}`); }
      } else if (sd.kind === 'sound') hit(this.soundKey(v));
      else if (sd.kind === 'room') hit(this.roomKey(v));
      else if (sd.kind === 'story') hit(this.storyKey(v));
      else if (sd.kind === 'path' || sd.kind === 'tile' || sd.kind === 'table' || sd.kind === 'shape') for (const k of this.keysOf(sd.kind, v)) hit(k);
      else if (sd.kind === 'expr' || sd.kind === 'code') this.code(v, o, here, place);
      else if (kk === 'loot.list') { for (const e of lootList(v)) if (e.name) for (const x of this.nodesNamed(e.name)) hit(`node:${x.id}`); }
      else if (kk === 'loot.always') { for (const e of lootList(v)) if (e.name) for (const x of this.nodesNamed(e.name)) hit(`node:${x.id}`); }
      else if (kk === 'loot.needs') hit(this.itemKey(v));
      else if (kk === 'health.name') hit(`var:${o.id}:${v || 'hp'}`);
      else if (kk === 'platformer.action' && v) hit(`action:${v}`);
      else if (kk === 'inventory.list' && v) {
        // (its own list -- or the game's, if the game has a list by that name and it hasn't: inventory.ts)
        const mine = (arr(o.vars).some((x) => x?.name === v)) || !this.globals.has(v);
        hit(mine ? `var:${o.id}:${v}` : `global:${v}`);
      } else if (kk === 'collectible.name' && v) {
        if (s.gives === 'var') hit(`global:${v}`);
        else if (s.gives === 'own') {
          // (a variable of who picks it up: the nodes named, or 🎮 the playable ones)
          const by = namesIn(s.by);
          const who = by.length ? by.flatMap((n) => this.nodesNamed(n)) : this.nodes.filter((x) => x.playable);
          for (const x of who) hit(`var:${x.id}:${v}`);
        }
      }
    }
  }

  /** 🖼 A list of UI pieces: a room's, a node's own, or a ⭐ template's. */
  private ui(list: UiNode[], owner: { in: 'room' | 'node' | 'template'; owner: string; head: string; group: string; o: ObjectDef | null; pre?: string[] }) {
    for (const n of list) {
      if (!isObj(n)) continue;
      const at = `u:${owner.in}:${owner.owner}:${n.id}`;
      const place = (field: string, what: string): Make => () => ({ spot: 'ui', node: owner.o?.id, ui: { in: owner.in, owner: owner.owner, piece: n.id }, field, group: owner.group,
        said: [owner.head, ...(owner.pre ?? []), `🖼 UI “${n.name || n.id}”`, what] });
      const hit = (key: string | null, field: string, what: string) => this.hit(key, `${at}.${field}`, place(field, what));
      const v = String(n.varName ?? '').trim();
      // (a widget's variable: its copy's own, or the game's -- in a room's UI or a template's, the game's)
      if (v) hit(owner.o && this.ownsVar(owner.o, v) ? `var:${owner.o.id}:${v}` : `global:${v}`, 'varName', 'its variable');
      if (n.image) for (const k of this.keysOf('asset', n.image)) hit(k, 'image', 'its picture');
      if (n.does?.job === 'action' && n.does.name) hit(`action:${n.does.name}`, 'does', 'its button holds the action');
      arr(n.stick?.binds).forEach((b, k) => {
        if (!isObj(b) || !b.name) return;
        const f = `bind${k}`;
        if (b.to === 'var') hit(`global:${b.name}`, f, 'its joystick sets it');
        else if (b.to === 'action') hit(`action:${b.name}`, f, 'its joystick holds the action');
        else if (b.to === 'pvar') for (const x of this.nodes.filter((y) => y.playable)) hit(`var:${x.id}:${b.name}`, f, 'its joystick sets the player’s');
      });
      // (its expressions are code)
      const codeHere = (text: unknown) => this.code(text, owner.o, `${at}.code`, place('code', 'its code'));
      for (const t of [n.value, n.max, n.min, n.showIf, n.repeat, ...Object.values(n.bind ?? {}), ...Object.values(n.inputs ?? {})]) codeHere(t);
      if (typeof n.options === 'string' && n.options.trim().startsWith('=')) codeHere(n.options.trim().slice(1));
      if (typeof n.text === 'string' && n.text.includes('{')) for (const m of n.text.matchAll(BRACES)) codeHere(m[1]);
    }
  }

  // ---------- a room ----------
  private room(r: Room) {
    const head = `🚪 ${r.name}`, group = `room:${r.id}`, room = r.id;
    // ---- the copies placed, a node at a time (and a copy's own starting values) ----
    const placed = new Map<string, Room['scene']>();
    for (const i of arr(r.scene)) {
      if (!isObj(i) || !this.byId.has(i.objectId)) continue;
      const l = placed.get(i.objectId);
      if (l) l.push(i); else placed.set(i.objectId, [i]);
    }
    for (const [id, copies] of placed) {
      const names = copies.map((c) => c.name || c.id);
      this.hit(`node:${id}`, `r:${r.id}:c:${id}`, () => ({ spot: 'copies', room, node: id, copy: copies[0].id, copies: copies.map((c) => c.id), group,
        said: [head, `📍 ${copies.length === 1 ? '1 copy' : `${copies.length} copies`} placed (${someNames(names)})`] }));
      for (const c of copies) for (const [k, val] of Object.entries(isObj(c.own?.vars) ? c.own!.vars! : {})) {
        this.hit(`var:${id}:${k}`, `r:${r.id}:v:${c.id}:${k}`, () => ({ spot: 'copy', room, copy: c.id, node: id, box: k, group,
          said: [head, `📍 ${c.name || 'a copy'}’s own ${k}: ${Array.isArray(val) ? `[${val.join(', ')}]` : JSON.stringify(val)}`] }));
      }
    }
    // ---- its music, its camera, its painted tiles ----
    if (typeof r.music === 'string' && r.music.trim()) this.hit(this.soundKey(r.music), `r:${r.id}:music`, () => ({ spot: 'room', room, field: 'music', group, said: [head, `🎵 its music`] }));
    const follow = String(r.camera?.follow ?? '').trim();
    if (follow && follow !== '@player') for (const x of this.nodesNamed(follow)) this.hit(`node:${x.id}`, `r:${r.id}:camera`, () => ({ spot: 'room', room, field: 'camera', group, said: [head, '🎥 its camera follows it'] }));
    if (isObj(r.tiles?.cells)) {
      const cells = new Map<string, number>();
      for (const t of Object.values(r.tiles!.cells)) if (typeof t === 'string') cells.set(t, (cells.get(t) ?? 0) + 1);
      for (const [t, n] of cells) this.hit(`tile:${t}`, `r:${r.id}:tiles`, () => ({ spot: 'room', room, field: 'tiles', tile: t, group, said: [head, `🧱 painted on ${n === 1 ? '1 cell' : `${n} cells`}`] }));
    }
    // ---- its own rules, its UI ----
    if (isObj(r.rules)) this.rules(r.rules, r.id, head, group, room, '🏁 Its own win & lose rules');
    this.ui(arr(r.ui), { in: 'room', owner: r.id, head, group, o: null });
  }

  /** 🏁 A set of win & lose rules (the game's, or a room's own). */
  private rules(rules: WinLoseRules, whose: 'game' | string, head: string, group: string, room: string | undefined, title: string) {
    for (const side of ['win', 'lose'] as const) arr(rules[side]).forEach((rule, k) => {
      if (!isObj(rule)) return;
      const at = `rules:${whose}:${side}${k}`;
      const place: Make = () => ({ spot: 'rules', rules: whose, room, side, rule: k, group, off: !!rule.off || undefined,
        said: [head, title, offed(`${side === 'win' ? 'won' : 'lost'} when ${ruleSaid(rule)}`, rule.off)] });
      const fields: ('who' | 'what')[] = rule.kind === 'clear' ? ['who'] : rule.kind === 'reach' ? ['who', 'what'] : [];
      for (const f of fields) for (const n of namesIn(rule[f])) for (const x of this.nodesNamed(n)) this.hit(`node:${x.id}`, `${at}.${f}`, place);
      if (rule.kind === 'var' && String(rule.name ?? '').trim()) this.hit(`global:${String(rule.name).trim()}`, `${at}.name`, place);
    });
  }

  // ---------- the game ----------
  private game() {
    const p = this.p, head = '🎮 The game', group = 'game';
    if (isObj(p.rules)) this.rules(p.rules, 'game', head, group, undefined, '🏁 Win & lose rules');
    // ---- who it starts with: a copy's ID or a node's name ----
    const start = String(p.settings?.startControl ?? '').trim();
    if (start) {
      const who = this.nodesNamed(start).length ? this.nodesNamed(start) : this.copyNode.has(start) ? [this.copyNode.get(start)!] : [];
      for (const x of who) this.hit(`node:${x.id}`, 'settings:start', () => ({ spot: 'settings', field: 'startControl', group, said: [head, `🎮 It starts with ${start} controlled`] }));
    }
    // ---- 🎒 items ----
    for (const it of arr(p.items)) {
      if (!isObj(it)) continue;
      const at = `item:${it.id}`;
      const place = (field: string, what: string): Make => () => ({ spot: 'item', item: it.id, field, group, said: [head, `🎒 Item “${it.name}”`, what] });
      if (it.next) this.hit(this.itemKey(it.next), `${at}.next`, place('next', `two of it merge into ${it.next}`));
      if (it.object) for (const x of this.nodesNamed(String(it.object).trim())) this.hit(`node:${x.id}`, `${at}.object`, place('object', 'its node in the room'));
      if (it.shape) for (const k of this.keysOf('shape', it.shape)) this.hit(k, `${at}.shape`, place('shape', 'its shape'));
      for (const f of ['price', 'sell'] as const) for (const [cur, n] of Object.entries(isObj(it[f]) ? it[f]! : {})) {
        this.hit(`global:${cur}`, `${at}.${f}.${cur}`, place(f, f === 'price' ? `it costs ${n} ${cur}` : `it sells for ${n} ${cur}`));
      }
    }
    // ---- ⚗️ recipes ----
    for (const r of arr(p.recipes)) {
      if (!isObj(r)) continue;
      const at = `recipe:${r.id}`;
      arr(r.inputs).forEach((inp, k) => {
        if (!isObj(inp)) return;
        const name = String(inp.item ?? '').trim();
        const place: Make = () => ({ spot: 'recipe', recipe: r.id, field: 'input', row: k, group, said: [head, `⚗️ Recipe “${r.name}”`, `it takes ${inp.count ?? 1} ${name}`] });
        if (name.startsWith('#')) for (const id of this.tagged.get(name.slice(1)) ?? []) this.hit(`item:${id}`, `${at}.in${k}`, place);
        else this.hit(this.itemKey(name), `${at}.in${k}`, place);
      });
      if (r.output) this.hit(this.itemKey(r.output), `${at}.out`, () => ({ spot: 'recipe', recipe: r.id, field: 'output', group, said: [head, `⚗️ Recipe “${r.name}”`, `it makes ${r.count ?? 1} ${r.output}`] }));
    }
    // ---- 🎲 tables: an entry that's a node's or an item's name ----
    for (const t of arr(p.tables)) {
      if (!isObj(t)) continue;
      arr(t.rows).forEach((row, k) => {
        const v = isObj(row) ? String(row.value ?? '').trim() : '';
        if (!v) return;
        const place: Make = () => ({ spot: 'table', table: t.id, row: k, group, said: [head, `🎲 Table “${t.name}”`, `the entry ${v} (weight ${row.weight})`] });
        for (const x of this.nodesNamed(v)) this.hit(`node:${x.id}`, `table:${t.id}:${k}`, place);
        this.hit(this.itemKey(v), `table:${t.id}:${k}`, place);
      });
    }
    // ---- 💬 stories: a line's picture, a live 3D node close up ----
    for (const s of arr(p.stories)) {
      if (!isObj(s)) continue;
      arr(s.lines).forEach((l, k) => {
        if (!isObj(l)) return;
        const where = `line ${k + 1}${l.speaker ? ` (${l.speaker})` : ''}`;
        if (l.image) this.hit(`asset:${l.image}`, `story:${s.id}:${k}:image`, () => ({ spot: 'story', story: s.id, line: k, field: 'image', group, said: [head, `💬 Story “${s.name}”`, `${where}: its picture`] }));
        if (l.live) for (const x of this.nodesNamed(String(l.live).trim())) this.hit(`node:${x.id}`, `story:${s.id}:${k}:live`, () => ({ spot: 'story', story: s.id, line: k, field: 'live', group, said: [head, `💬 Story “${s.name}”`, `${where}: shown close up`] }));
      });
    }
    // ---- 🧱 tiles' pictures ----
    for (const t of arr(p.tiles)) if (isObj(t) && t.assetId) this.hit(`asset:${t.assetId}`, `tile:${t.id}`, () => ({ spot: 'tile', tile: t.id, group, said: [head, `🧱 Tile “${t.name}”`, 'its picture'] }));
    // ---- ⭐ UI templates ----
    for (const t of arr(p.uiTemplates)) if (isObj(t)) this.ui(arr(t.nodes), { in: 'template', owner: t.id, head, group, o: null, pre: [`⭐ UI template “${t.name}”`] });
  }
}

// ============================================================
// The API
// ============================================================
/** What a ref is looked for as: its key (a 💰 currency is its game variable; a sound asset is its sound). */
function lookFor(p: Project, ref: UsedRef): { key: string; global?: string; action?: string } {
  if (ref.kind === 'currency') {
    const c = arr(p.currencies).find((x) => isObj(x) && x.id === ref.id);
    const name = c?.name ?? ref.id;
    return { key: `global:${name}`, global: name };
  }
  if (ref.kind === 'asset') {
    const a = arr(p.assets).find((x) => isObj(x) && x.id === ref.id);
    if (a && isAudio(a)) return { key: `sound:${a.id}` };
  }
  if (ref.kind === 'global') return { key: refKey(ref), global: ref.id };
  if (ref.kind === 'action') return { key: refKey(ref), action: ref.id };
  return { key: refKey(ref) };
}
/** A place made whole: its line joined, its maybe said. */
function finish(d: Draft, maybe: boolean): UsePlace {
  const said = maybe ? [...d.said, 'in some code: maybe'] : d.said;
  const out: UsePlace = { ...d, said, text: said.join(' › ') };
  if (maybe) out.maybe = true;
  if (!out.off) delete out.off;
  return out;
}

/**
 * 🔎 Every place a game uses one thing, in the order it's read (each node -- its events, its linked mechanics', its
 * behaviours, its mechanic uses, its look, its UI -- then each room, then the game), each with where it is and a
 * line in words. A word found in some code is a place that MAYBE uses it (`maybe`, said "in some code: maybe"), after
 * the places for sure where it was found. Nothing found: an empty list.
 */
export function usesOf(p: Project, ref: UsedRef): UsePlace[] {
  if (!p || !ref || !USED_KINDS.includes(ref.kind)) return [];
  const want = lookFor(p, ref);
  const sure: UsePlace[] = [], maybes: UsePlace[] = [];
  new Walk(p, {
    code: true,
    hit: (key, _at, make, maybe) => { if (key === want.key) (maybe ? maybes : sure).push(finish(make(), maybe)); },
  }, { global: want.global, action: want.action }).run();
  return [...sure, ...maybes];
}

/**
 * 🔢 How many places use each thing of a game, all read at once (for counts in a list: "🔎 3"), by refKey -- a thing
 * missing from the map is used nowhere (`counts.get(refKey(ref)) ?? 0`). A 💰 currency is counted under its own key
 * (`currency:<id>`) and its game variable's; a sound under `sound:<id>` and `asset:<id>`. The places for sure only:
 * code is read only when `maybe` is asked for (then a maybe counts as one).
 */
export function countUses(p: Project, opts: { maybe?: boolean } = {}): Map<string, number> {
  const counts = new Map<string, number>();
  if (!p) return counts;
  new Walk(p, {
    code: !!opts.maybe,
    hit: (key) => { counts.set(key, (counts.get(key) ?? 0) + 1); },
  }).run();
  for (const c of arr(p.currencies)) if (isObj(c) && c.id) { const n = counts.get(`global:${c.name}`); if (n) counts.set(`currency:${c.id}`, n); }
  for (const a of arr(p.assets)) if (isObj(a) && a.id && isAudio(a)) { const n = counts.get(`sound:${a.id}`); if (n) counts.set(`asset:${a.id}`, n); }
  return counts;
}

/** A thing in words, as the game has it ("🚀 Ship", "Ship’s hp", "🌐 coins", "❤️ Health & damage"); one the game hasn't
 *  any more: its id. */
export function refName(p: Project, ref: UsedRef): string {
  const named = <T extends { id: string; name: string }>(list: T[] | undefined) => arr(list).find((x) => isObj(x) && x.id === ref.id)?.name;
  switch (ref.kind) {
    case 'node': { const o = arr(p.objects).find((x) => isObj(x) && x.id === ref.id); return o ? nodeSaid(o) : ref.id; }
    case 'sound': case 'asset': return named(p.assets) ?? ref.id;
    case 'room': return named(p.rooms) ?? ref.id;
    case 'var': { const o = arr(p.objects).find((x) => isObj(x) && x.id === ref.node); return `${o?.name ?? ref.node ?? '?'}’s ${ref.id}`; }
    case 'global': return `🌐 ${ref.id}`;
    case 'path': return arr(p.rooms).flatMap((r) => arr(r?.paths)).find((x) => isObj(x) && x.id === ref.id)?.name ?? ref.id;
    case 'tile': return named(p.tiles) ?? ref.id;
    case 'table': return named(p.tables) ?? ref.id;
    case 'story': return named(p.stories) ?? ref.id;
    case 'item': return named(p.items) ?? ref.id;
    case 'currency': { const c = arr(p.currencies).find((x) => isObj(x) && x.id === ref.id); return c ? `${c.icon ? `${c.icon} ` : ''}${c.name}` : ref.id; }
    case 'action': return `🎮 ${ref.id}`;
    case 'shape': return named(p.shapes) ?? ref.id;
    case 'behaviour': return behaviourSaid(ref.id);
    case 'mechanic': return arr(p.mechanics).find((x) => isObj(x) && x.id === ref.id)?.name ?? ref.id;
    default: return ref.id;
  }
}
