// gml/match.ts
// ------------------------------------------------------------
// 🎮 GAMEMAKER'S NAMES FOR THE GAME'S THINGS: obj_bullet / o_bullet / oBullet is the node Bullet, snd_hit / sndHit the
// sound hit, rm_level2 / rmLevel2 the room "Level 2" -- by their words, whatever their case ("Big_Rock", "big rock" and
// obj_big_rock are the same words). And what a script's names are for the node it's for: its own variables, the
// game's (🌐), its copies' IDs.
// Pure: the project is read, never changed.
// ------------------------------------------------------------
import type { ObjectDef, Project } from '../types';
import { allIds, codeName, knownVars } from '../names';

/** What a conversion knows of the game. */
export interface World {
  p: Project;
  /** The node the script is for (its variables are "its own"). */
  node: ObjectDef | null;
  nodes: string[];
  sounds: string[];
  rooms: string[];
  /** Placed copies' IDs (Ship1, Player_Ship1). */
  ids: Set<string>;
  /** The node's own variables (in its list, or set by its blocks or code). */
  own: Set<string>;
  /** 🌐 The game's variables. */
  globals: Set<string>;
}

export function worldOf(p: Project, nodeId?: string): World {
  const node = nodeId ? p.objects.find((o) => o.id === nodeId) ?? p.objects.find((o) => o.name === nodeId) ?? null : null;
  const vars = knownVars(p);
  // (the rooms as they are: an older project's one scene is "Room 1" -- read, not moved)
  const rooms = p.rooms?.length ? p.rooms.map((r) => r.name) : ['Room 1'];
  return {
    p, node,
    nodes: p.objects.map((o) => o.name),
    sounds: p.assets.filter((a) => a.mime.startsWith('audio/')).map((a) => a.name),
    rooms,
    ids: allIds(p),
    own: new Set(node ? vars.filter((v) => !v.global && v.node === node.name).map((v) => v.name) : []),
    globals: new Set(vars.filter((v) => v.global).map((v) => v.name)),
  };
}

/** A name's words: "Big_Rock" → big rock; "oBigRock" → o big rock; "Level2" → level 2; "hit.mp3" → hit. */
export function wordsOf(name: string): string[] {
  return String(name ?? '')
    .replace(/\.[a-z0-9]{2,4}$/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/(\d)([A-Za-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
}
const sameWords = (a: string, b: string) => { const x = wordsOf(a), y = wordsOf(b); return x.length > 0 && x.join(' ') === y.join(' '); };

/** GameMaker's prefixes for each kind of asset (obj_ / o_ / oBullet; snd_ / sfx_; rm_ / room_). */
const PREFIX = {
  node: [/^obj_/i, /^o_/i, /^obj(?=[A-Z0-9])/, /^o(?=[A-Z])/],
  sound: [/^snd_/i, /^sfx_/i, /^sound_/i, /^mus_/i, /^music_/i, /^bgm_/i, /^snd(?=[A-Z0-9])/, /^sfx(?=[A-Z0-9])/],
  room: [/^rm_/i, /^room_/i, /^r_/i, /^rm(?=[A-Z0-9])/],
} as const;
type Kind = keyof typeof PREFIX;

/** Whether a name has one of a kind's prefixes (obj_bullet is surely a node's name). */
export function hasPrefix(kind: Kind, name: string): boolean {
  return PREFIX[kind].some((re) => re.test(name));
}
/** The name with its kind's prefix taken off (or as it is). */
function stripped(kind: Kind, name: string): string {
  for (const re of PREFIX[kind]) if (re.test(name)) return name.replace(re, '');
  return name;
}
/** An asset of a kind by a name for it: as it is, or its prefix taken off, by its words. */
function find(kind: Kind, names: string[], name: string): string | null {
  const n = String(name ?? '').trim();
  if (!n) return null;
  const exact = names.find((x) => x === n) ?? names.find((x) => x.toLowerCase() === n.toLowerCase());
  if (exact) return exact;
  const bare = stripped(kind, n);
  return names.find((x) => sameWords(x, bare)) ?? names.find((x) => sameWords(x, n)) ?? null;
}

/** The node a name means (Bullet, bullet, obj_bullet, oBullet, "Big Rock"…), or null. */
export const nodeNamed = (w: World, name: string) => find('node', w.nodes, name);
/** The sound a name means (hit, snd_hit, sndHit, "Hit.mp3"…), or null. */
export const soundNamed = (w: World, name: string) => find('sound', w.sounds, name);
/** The room a name means ("Level 2", rm_level2, rmLevel2, Level2…), or null. */
export const roomNamed = (w: World, name: string) => find('room', w.rooms, name);

/**
 * In a sum, a bare name that's a node: as code types it exactly (Bullet, Big_Rock -- PocketForge's own names in code),
 * or with GameMaker's prefix (obj_bullet, oBullet). Its name in code, or null.
 */
export function nodeInCode(w: World, name: string): string | null {
  const exact = w.nodes.find((n) => codeName(n) === name);
  if (exact) return codeName(exact);
  if (!hasPrefix('node', name)) return null;
  const n = nodeNamed(w, name);
  return n ? codeName(n) : null;
}
