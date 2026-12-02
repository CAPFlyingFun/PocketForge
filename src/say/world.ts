// say/world.ts
// ------------------------------------------------------------
// 💬 WHAT SAY IT KNOWS ABOUT THE GAME: its own names, tabled as words -- nodes ("Big Rock" is big rock), placed copies'
// IDs (Ship1), variables (a node's own and 🌐 the game's: names.ts knownVars), sounds, rooms, stories, random tables,
// paths, tiles, 🎮 actions and animations. Read fresh from the project each time something is said (it's small work:
// no copy of the project is made), so a name made a moment ago is known at once.
// A name is matched by its words, in order, longest first ("big rock" is Big Rock before Rock); a word may be said as a
// plural ("rocks"); a name may be typed as code (Big_Rock, Player_Ship1). A word that's only PART of names (a node
// "Red Ship": "the ship") finds it when it's the only one; when it's part of several, it's said to be unclear (the
// parser then asks which).
// ------------------------------------------------------------
import type { ObjectDef, Project } from '../types';
import { codeName, knownVars } from '../names';
import { FILLER, PRONOUNS, nameWords, normalize, singular, type Tok } from './tokens';

/** A node, as Say it reads it. */
export interface NodeInfo {
  id: string;
  name: string;
  /** Its name as code types it (Big_Rock). */
  code: string;
  words: string[];
  obj: ObjectDef;
}
/** A placed copy's ID in code (Ship1), and its node. */
export interface CopyInfo { id: string; node: NodeInfo; words: string[] }
/** A variable: its name, whether 🌐 the game has one by that name, and the nodes that have one of their own. */
export interface VarInfo { name: string; words: string[]; global: boolean; nodes: string[] }
/** Any other named thing (a sound, a room…). */
export interface NameInfo { name: string; words: string[] }

/** What Say it knows about a game (sayWorldOf). */
export interface SayWorld {
  project: Project;
  nodes: NodeInfo[];
  copies: CopyInfo[];
  vars: VarInfo[];
  sounds: NameInfo[];
  rooms: NameInfo[];
  stories: NameInfo[];
  tables: NameInfo[];
  paths: NameInfo[];
  tiles: NameInfo[];
  actions: NameInfo[];
  anims: NameInfo[];
}

const named = (names: string[]): NameInfo[] => [...new Set(names.filter((n) => typeof n === 'string' && n.trim()))].map((name) => ({ name, words: nameWords(name) }));

/** 🗂 A project's names, tabled as words (see the top). Reads the project; changes nothing. */
export function sayWorldOf(p: Project): SayWorld {
  const nodes: NodeInfo[] = (p.objects ?? []).map((o) => ({ id: o.id, name: o.name, code: codeName(o.name), words: nameWords(o.name), obj: o }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const copies: CopyInfo[] = [];
  for (const scene of [...(p.rooms ?? []).map((r) => r.scene ?? []), p.scene ?? []]) {
    for (const i of scene) {
      const node = byId.get(i.objectId);
      if (i.name && node && !copies.some((c) => c.id === i.name)) copies.push({ id: i.name, node, words: nameWords(i.name) });
    }
  }
  const vars = new Map<string, VarInfo>();
  for (const v of knownVars(p)) {
    let x = vars.get(v.name);
    if (!x) { x = { name: v.name, words: nameWords(v.name), global: false, nodes: [] }; vars.set(v.name, x); }
    if (v.global) x.global = true;
    else if (v.node !== undefined) { const n = nodes.find((m) => m.name === v.node); if (n && !x.nodes.includes(n.id)) x.nodes.push(n.id); }
  }
  // (a sound's name as written, with its file's ending left out of its words: "pop.mp3" is pop)
  const sounds = (p.assets ?? []).filter((a) => typeof a.mime === 'string' && a.mime.startsWith('audio/'))
    .map((a) => ({ name: a.name, words: nameWords(a.name.replace(/\.(mp3|wav|ogg|m4a|aac|webm|flac)$/i, '')) }));
  return {
    project: p,
    nodes,
    copies,
    vars: [...vars.values()],
    sounds: sounds.filter((s, i) => sounds.findIndex((t) => t.name === s.name) === i),
    rooms: named((p.rooms ?? []).map((r) => r.name)),
    stories: named((p.stories ?? []).map((s) => s.name)),
    tables: named((p.tables ?? []).map((t) => t.name)),
    paths: named((p.rooms ?? []).flatMap((r) => (r.paths ?? []).map((x) => x.name))),
    tiles: named((p.tiles ?? []).map((t) => t.name)),
    actions: named((p.settings?.actions ?? []).map((a) => a.name)),
    anims: named((p.objects ?? []).flatMap((o) => (o.sprite?.sheet?.anims ?? []).map((a) => a.name))),
  };
}

// ============================================================
// Finding a name in a sentence
// ============================================================
/** Whether a sentence's word is a name's word (as written or as a plural: "rocks" is Rock's "rock"). */
export function sameWord(t: Tok | undefined, word: string): boolean {
  if (!t || (t.kind !== 'word' && t.kind !== 'num')) return false;
  if (t.w === word) return true;
  const a = singular(t.w), b = singular(word);
  return a === word || t.w === b || a === b;
}

/** Names found at a word: those that fit the most words (several when they fit the same words), `partial` when only part. */
export interface NameHit<T> { end: number; hits: T[]; partial: boolean }

/**
 * The names (of a list) said at word `p`: every word of a name in order, or the name typed as code ("big_rock") --
 * the longest that fits. With `partial`, a word that's part of names (and no name fits whole): those names.
 */
export function matchNames<T extends { words: string[]; name: string }>(list: T[], toks: Tok[], p: number, partial = false): NameHit<T> | null {
  const t = toks[p];
  if (!t || (t.kind !== 'word' && t.kind !== 'num' && t.kind !== 'quote')) return null;
  let best = 0;
  let hits: T[] = [];
  for (const x of list) {
    const n = x.words.length;
    let len = 0;
    if (t.kind === 'quote') {
      if (normalize(t.raw.trim()) === normalize(x.name.trim())) len = 1;
    } else {
      if (n && p + n <= toks.length) {
        let ok = true;
        for (let k = 0; ok && k < n; k++) ok = sameWord(toks[p + k], x.words[k]);
        if (ok) len = n;
      }
      if (!len && (t.w === normalize(x.name) || t.w === normalize(codeName(x.name)))) len = 1;
    }
    if (len > best) { best = len; hits = [x]; } else if (len && len === best && !hits.includes(x)) hits.push(x);
  }
  if (best) return { end: p + best, hits, partial: false };
  if (!partial || t.kind !== 'word' || FILLER.has(t.w) || PRONOUNS.has(t.w) || t.w.length < 2) return null;
  // (a word that's part of names: "ship" for Red Ship)
  const some = list.filter((x) => x.words.length > 1 && x.words.some((w) => !/^\d+$/.test(w) && sameWord(t, w)));
  return some.length ? { end: p + 1, hits: some, partial: true } : null;
}
