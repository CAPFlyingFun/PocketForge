// assistant/context.ts
// ------------------------------------------------------------
// 🧭 WHAT THE CONVERSATION MEANS BY… -- read against the conversation (the node last talked about, the node picked)
// and the project (its nodes' names, which of them is playable):
//   • "it", "this", "that", "them"          the node last talked about (Session.lastNode), else the node picked;
//   • "that plant", "the ant", "my rock"    a node whose name's words are those (plurals too: "the enemies");
//   • "my player", "the hero", "make me…"   the playable node (ObjectDef.playable), else one named player / hero;
//   • "undo that", "do it again", and a bare "faster" / "twice as fast" said about the last thing.
// Patterns, not understanding: a word that names no node stays a word, and when several nodes fit, it's a question
// with them as the answers -- never a guess. Pure: no page, no editor.
// ------------------------------------------------------------
import type { ObjectDef, Project } from '../types';

// ============================================================
// Words
// ============================================================

/** A word of a sentence: lower-cased (’ is '), and where it is in the sentence. */
export interface Tok { w: string; start: number; end: number }

/** The words of a sentence, with where each is ("don't", "big_rock" and "rock2" are one word each). */
export function tokens(text: string): Tok[] {
  const out: Tok[] = [];
  for (const m of text.matchAll(/[\p{L}\p{N}_]+(?:['’][\p{L}]+)*/gu)) {
    const start = m.index ?? 0;
    out.push({ w: m[0].toLowerCase().replace(/’/g, "'"), start, end: start + m[0].length });
  }
  return out;
}

/** A sentence as the tables read it: lower case, ’ as ', no punctuation but what's in a word, single spaces. */
export function norm(text: string): string {
  return text.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”"]/g, ' ')
    .replace(/[^\p{L}\p{N}_'#%+\-*/=<>.\s]/gu, ' ')
    .replace(/(^|\s)'+|'+(?=\s|$)/g, '$1')
    .replace(/\.+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

/** A node's name as words: "BigRock", "Big_Rock" and "big rock" are all big + rock; "Rock2" is rock + 2. */
export function nameWords(name: string): string[] {
  return name.replace(/([\p{Ll}])([\p{Lu}])/gu, '$1 $2').replace(/(\p{L})(\p{N})/gu, '$1 $2').replace(/(\p{N})(\p{L})/gu, '$1 $2')
    .toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** A word and what it may be the plural of: "rocks" rock, "enemies" enemy, "boxes" box, "horses" horse. */
export function variants(w: string): string[] {
  // ("the ant's speed": the ant)
  if (w.length > 2 && w.endsWith("'s")) w = w.slice(0, -2);
  const out = [w];
  if (w.length > 2 && w.endsWith('s') && !w.endsWith('ss')) out.push(w.slice(0, -1));
  if (w.length > 3 && w.endsWith('es')) out.push(w.slice(0, -2));
  if (w.length > 4 && w.endsWith('ies')) out.push(`${w.slice(0, -3)}y`);
  return out;
}

/** Whether a word is a node's name word (or its plural). */
const fits = (w: string, nameWord: string) => w === nameWord || variants(w).includes(nameWord);

/** "the", "that", "my"... in front of a node's name. */
const DET = new Set(['the', 'that', 'this', 'these', 'those', 'my', 'our', 'your']);
/** In front of a name, these are put in by the node's name for Say it ("make that plant red" → "make Plant red"):
 *  "the" isn't (Say it reads "the rock" itself, and "the score" may be the game's score, not a node called Score). */
const PUT_IN = new Set(['that', 'this', 'these', 'those', 'my', 'our', 'your']);
/** What a person calls the node they play ("my player", "the hero"), when no node is called that. */
const PLAYER_WORDS = new Set(['player', 'hero', 'character', 'protagonist', 'guy']);
/** "make me…", "give me…": me is the player. ("teach me", "show me", "help me", "let me": me is the maker.) */
const ME_VERBS = new Set(['make', 'give', 'move', 'turn', 'paint', 'colour', 'color', 'heal', 'hurt', 'damage', 'push', 'shrink', 'grow', 'flip', 'spin', 'resize', 'speed', 'slow', 'kill']);
/** "make it red", "delete it": the node is put in by its name for Say it. ("when it is tapped" is left as it is.) */
const SAY_VERBS = new Set(['make', 'turn', 'paint', 'colour', 'color', 'set', 'move', 'delete', 'remove', 'copy', 'duplicate', 'rename', 'resize', 'hide', 'show', 'give', 'put', 'place', 'spin', 'rotate', 'flip', 'shrink', 'grow', 'scale', 'select']);
/** Words that are the game's own things, not a part of a node's name, after "the": "the score", "the game". */
const NOT_A_NAME = new Set([
  'game', 'score', 'screen', 'room', 'rooms', 'level', 'levels', 'world', 'background', 'music', 'sound', 'sounds', 'camera', 'lives', 'life',
  'health', 'hp', 'speed', 'time', 'timer', 'one', 'ones', 'thing', 'things', 'it', 'event', 'events', 'block', 'blocks', 'node', 'nodes',
  'copy', 'copies', 'last', 'first', 'next', 'same', 'other', 'rest', 'way', 'end', 'start', 'top', 'bottom', 'left', 'right', 'middle',
  'joystick', 'arrow', 'arrows', 'keys', 'key', 'finger', 'mouse', 'tap', 'click', 'bar', 'ui', 'menu', 'button', 'tutorial', 'editor',
  'player', 'hero', 'character', 'project',
]);
/** "so that", "sure that"…: "that" here joins two parts of a sentence, it doesn't point at a node. */
const THAT_JOINS = new Set(['so', 'now', 'such', 'sure', 'think', 'know', 'see', 'mean', 'than', 'given', 'except', 'ensure', 'say', 'said', 'says', 'like', 'check', 'hope', 'wish']);
const THAT_JOINS_NEXT = new Set(['is', 'it', 'the', 'a', 'an', 'i', 'you', 'he', 'she', 'they', 'there', 'when', 'if', 'way', 'was', 'will', 'can', 'my', 'its', "it's", 'we']);
/** After "this" / "that", a word that says something about it ("make that red", "that one", "this jumps"): it
 *  points at a node. Any other word after it is a name, and one that isn't a node's is said to be not there. */
const POINTS_ON = new Set([
  'one', 'ones', 'is', "isn't", 'was', 'will', 'can', 'should', 'could', 'would', 'be', 'a', 'an', 'the', 'it', 'its', 'my',
  'to', 'and', 'or', 'please', 'now', 'again', 'too', 'here', 'up', 'down', 'left', 'right', 'by', 'at',
  'in', 'on', 'with', 'for', 'into', 'onto', 'around', 'round', 'every', 'each', 'as', 'more', 'less', 'much', 'very', 'really', 'twice',
  'half', 'double', 'so', 'then', 'back', 'away', 'off', 'over', 'under', 'from', 'about', 'than', 'thing',
  'red', 'green', 'blue', 'yellow', 'orange', 'purple', 'pink', 'white', 'black', 'grey', 'gray', 'brown', 'gold', 'cyan', 'invisible', 'visible',
  'jump', 'jumps', 'move', 'moves', 'spin', 'spins', 'turn', 'turns', 'fly', 'flies', 'walk', 'walks', 'run', 'runs', 'shoot', 'shoots', 'grow',
  'grows', 'shrink', 'bounce', 'bounces', 'fall', 'falls', 'disappear', 'vanish', 'go', 'goes', 'stop', 'stops', 'follow', 'chase', 'wander',
  'die', 'dies', 'collect', 'carry', 'glow', 'flash', 'shake', 'explode', 'playable', 'solid', 'hidden', 'still', 'do', 'does', 'did', 'has', 'have',
  'fast', 'slow', 'quick', 'big', 'small', 'large', 'tall', 'wide', 'high', 'heavy', 'strong', 'loud', 'bright', 'dark', 'long',
  'faster', 'slower', 'quicker', 'bigger', 'smaller', 'larger', 'taller', 'shorter', 'wider', 'narrower', 'thinner', 'fatter', 'higher', 'lower',
  'heavier', 'lighter', 'stronger', 'weaker', 'louder', 'quieter', 'softer', 'brighter', 'darker', 'tougher', 'longer',
]);

// ============================================================
// What a sentence names
// ============================================================

/** A node named in a sentence -- or what was said for one. */
export interface Mention {
  /** 'it': it / this / that / them; 'name': by its name ("that plant", "the ant"); 'player': my player, the hero, me. */
  how: 'it' | 'name' | 'player';
  /** The words as said ("that plant"). */
  words: string;
  /** Where they are in the sentence. */
  start: number;
  end: number;
  /** The node meant (its id). Not there: several fit (`candidates`, a question) or none does. */
  node?: string;
  /** The nodes it may be, when several fit. */
  candidates?: string[];
  /** Said as a plural ("the enemies"): every node it fits is meant (`candidates`, when there are several). */
  plural?: boolean;
  /** Put in by the node's name for Say it ("that plant" → "Plant", "my player" → "Ant"). */
  putIn: boolean;
}

/** What a sentence comes to, here. */
export interface Context {
  mentions: Mention[];
  /** The first thing it can't tell -- several nodes fit (one meant): asked as a question, the nodes the answers. */
  ask?: Mention;
  /** What was said for a node that isn't there ("that plant" in a game with no plant). */
  missing: string[];
  /** The sentence for Say it: the nodes it names put in by their names where Say it couldn't know them. */
  sayText: string;
  /** The nodes it names (ids), in order: each becomes the one "it" means next. */
  nodes: string[];
}

/** Where a sentence is said: the node last talked about, the node picked, and the answers to questions asked about
 *  it already (a node each, in order, for the mentions it couldn't tell). */
export interface Said { lastNode?: string; selected?: string; picked?: string[] }

interface NodeWords { o: ObjectDef; words: string[] }

/** A node's name (its id given), or the id itself when it's gone. */
export const nodeName = (p: Project, id: string | undefined): string => (id ? p.objects.find((o) => o.id === id)?.name ?? id : '');
/** The node with this id, if it's there. */
export const nodeById = (p: Project, id: string | undefined): ObjectDef | undefined => (id ? p.objects.find((o) => o.id === id) : undefined);

/** The nodes whose whole name starts at word i (the longest names first), and whether the last word was a plural. */
function wholeNameAt(toks: Tok[], i: number, nodes: NodeWords[]): { len: number; nodes: ObjectDef[]; plural: boolean } | null {
  let best: { len: number; nodes: ObjectDef[]; plural: boolean } | null = null;
  for (const n of nodes) {
    const k = n.words.length;
    if (i + k > toks.length || (best && k < best.len)) continue;
    let ok = true;
    for (let j = 0; j < k - 1 && ok; j++) ok = toks[i + j].w === n.words[j];
    if (!ok || !fits(toks[i + k - 1].w, n.words[k - 1])) continue;
    const plural = toks[i + k - 1].w.replace(/'s$/, '') !== n.words[k - 1];
    if (!best || k > best.len) best = { len: k, nodes: [n.o], plural };
    else { best.nodes.push(n.o); best.plural = best.plural && plural; }
  }
  return best;
}

/** After "the" / "that" / "my": the nodes one of whose name's words this word is ("the queen" → Ant Queen). */
function partOfNameAt(toks: Tok[], i: number, nodes: NodeWords[]): ObjectDef[] {
  const t = toks[i];
  if (!t || NOT_A_NAME.has(t.w) || /^\d+$/.test(t.w)) return [];
  return nodes.filter((n) => n.words.some((w) => fits(t.w, w))).map((n) => n.o);
}

/**
 * 🧭 What a sentence names, read against the project and where it's said. The nodes it can tell are given; where
 * several fit, it's `ask` (a question); where none does, it's `missing`.
 */
export function readContext(text: string, p: Project, said: Said = {}): Context {
  const toks = tokens(text);
  const nodes: NodeWords[] = p.objects.map((o) => ({ o, words: nameWords(o.name) })).filter((n) => n.words.length > 0);
  const picked = [...(said.picked ?? [])];
  const mentions: Mention[] = [];
  const has = (id: string | undefined) => !!nodeById(p, id);

  /** One of several, taken from the answers given already (if it's one of them). */
  const settle = (m: Mention, cands: ObjectDef[]) => {
    const ids = [...new Set(cands.map((o) => o.id))];
    if (ids.length === 1) { m.node = ids[0]; return; }
    if (!ids.length) return;
    m.candidates = ids;
    if (m.plural) return;
    const pick = picked[0];
    if (pick && ids.includes(pick)) { picked.shift(); m.node = pick; delete m.candidates; }
  };

  /** "it": the node last talked about, else the one picked, else the only node there is; or a question. */
  const resolveIt = (m: Mention) => {
    if (has(said.lastNode)) { m.node = said.lastNode; return; }
    if (has(said.selected)) { m.node = said.selected; return; }
    settle(m, p.objects);
  };

  /** "my player": the playable node, else one called player / hero / character; or a question. */
  const resolvePlayer = (m: Mention) => {
    const playable = p.objects.filter((o) => o.playable);
    if (playable.length) { settle(m, playable); return; }
    const named = p.objects.filter((o) => nameWords(o.name).some((w) => PLAYER_WORDS.has(w)));
    settle(m, named.length ? named : p.objects);
  };

  for (let i = 0; i < toks.length;) {
    const t = toks[i];
    const prev = toks[i - 1];
    const det = prev && DET.has(prev.w) ? prev : null;

    // a node's whole name ("the big rock", "Ant", "the enemies")
    const whole = wholeNameAt(toks, i, nodes);
    if (whole) {
      const last = toks[i + whole.len - 1];
      const start = det ? det.start : t.start;
      const m: Mention = { how: 'name', words: text.slice(start, last.end), start, end: last.end, plural: whole.plural || undefined, putIn: !!det && PUT_IN.has(det.w) };
      settle(m, whole.nodes);
      mentions.push(m);
      i += whole.len;
      continue;
    }

    // my player / the hero (no node is called that)
    if (det && PLAYER_WORDS.has(t.w)) {
      const m: Mention = { how: 'player', words: text.slice(det.start, t.end), start: det.start, end: t.end, putIn: true };
      resolvePlayer(m);
      mentions.push(m);
      i++;
      continue;
    }

    // "make me bigger", "give me 3 lives": me is the player
    if ((t.w === 'me' || t.w === 'myself') && prev && ME_VERBS.has(prev.w)) {
      const m: Mention = { how: 'player', words: text.slice(t.start, t.end), start: t.start, end: t.end, putIn: true };
      resolvePlayer(m);
      mentions.push(m);
      i++;
      continue;
    }

    // it / this / that / them
    if (t.w === 'it' || t.w === "it's" || t.w === 'its' || t.w === 'them' || t.w === 'this' || t.w === 'that') {
      const next = toks[i + 1];
      const namesNext = !!next && (!!wholeNameAt(toks, i + 1, nodes) || PLAYER_WORDS.has(next.w) || partOfNameAt(toks, i + 1, nodes).length > 0);
      const demonstrative = t.w === 'this' || t.w === 'that';
      let pointing = true;
      if (demonstrative && namesNext) pointing = false; // "that plant": the name's own
      if (t.w === 'that' && ((prev && THAT_JOINS.has(prev.w)) || (next && THAT_JOINS_NEXT.has(next.w)))) pointing = false; // "so that"
      if (demonstrative && next && NOT_A_NAME.has(next.w)) pointing = false; // "this game", "that score": the game's own
      if (t.w === 'it' && prev?.w === 'make' && next?.w === 'so') pointing = false; // "make it so…"
      if (pointing && demonstrative && next && !POINTS_ON.has(next.w) && !/^\d/.test(next.w)) {
        // "that zebra": a node by a name this game hasn't
        mentions.push({ how: 'name', words: text.slice(t.start, next.end), start: t.start, end: next.end, putIn: false });
        i += 2;
        continue;
      }
      if (pointing) {
        const m: Mention = { how: 'it', words: text.slice(t.start, t.end), start: t.start, end: t.end, putIn: !!prev && SAY_VERBS.has(prev.w) && t.w !== 'its' };
        resolveIt(m);
        mentions.push(m);
      }
      i++;
      continue;
    }

    // after "the" / "that" / "my": a word of a node's name ("the queen" → Ant Queen)
    if (det) {
      const part = partOfNameAt(toks, i, nodes);
      if (part.length) {
        const bare = t.w.replace(/'s$/, '');
        const m: Mention = { how: 'name', words: text.slice(det.start, t.end), start: det.start, end: t.end, plural: bare !== singularOf(bare, part) || undefined, putIn: true };
        settle(m, part);
        mentions.push(m);
        i++;
        continue;
      }
    }
    i++;
  }

  const ask = mentions.find((m) => !m.node && !m.plural && (m.candidates?.length ?? 0) > 1);
  const missing = mentions.filter((m) => !m.node && !(m.candidates?.length)).map((m) => m.words);
  // (put in from the end, so the places before stay where they are)
  let sayText = text;
  for (const m of [...mentions].reverse()) {
    if (!m.putIn || !m.node) continue;
    sayText = sayText.slice(0, m.start) + nodeName(p, m.node) + sayText.slice(m.end);
  }
  const ids: string[] = [];
  for (const m of mentions) if (m.node) ids.push(m.node);
  return { mentions, ask, missing, sayText, nodes: ids };
}

/** The word itself, or the singular a node's name has for it. */
function singularOf(w: string, nodes: ObjectDef[]): string {
  for (const v of variants(w)) if (nodes.some((o) => nameWords(o.name).includes(v))) return v;
  return w;
}

// ============================================================
// Said about the last thing
// ============================================================

/** ↶ "undo that" · ↷ "redo" · 🔁 "do it again" · ⏩ "faster", "twice as fast" (about the last thing). */
export type Followup = { kind: 'undo' } | { kind: 'redo' } | { kind: 'again' } | { kind: 'more'; phrase: string };

const UNDO = /^(?:oops |oh no |whoops )?(?:undo|take (?:that|it|this) back|revert(?: (?:that|it|this))?|put it back(?: (?:how|as) it was)?)(?: (?:that|it|this|the last (?:thing|change|one|step)|last|please|now|again))*$/;
const REDO = /^redo(?: (?:that|it|this|please))*$/;
const AGAIN = /^(?:(?:please )?do (?:it|that|this) (?:again|once more)|again|one more time|once more|repeat(?: (?:it|that|this))?|same again|another one|and again)(?: please)?$/;
const COMPARATIVE = 'faster|slower|quicker|bigger|smaller|larger|taller|shorter|wider|narrower|thinner|fatter|higher|lower|heavier|lighter|stronger|weaker|louder|quieter|softer|brighter|darker|tougher|longer';
const ADJECTIVE = 'fast|slow|quick|big|small|large|tall|wide|high|heavy|strong|loud|bright|dark|long|far';
const MORE = new RegExp(`^(?:(?:make|now) )?(?:(?:it|this|that|them) )?((?:(?:a (?:bit|little|lot)|much|even|way|slightly|far|lots) )?(?:${COMPARATIVE})(?: still)?|(?:twice|half|three times|four times|\\d+(?:\\.\\d+)? times) as (?:${ADJECTIVE})|(?:double|half|triple) the (?:speed|size))(?: please)?$`);

/** "undo that", "do it again", a bare "faster" (said about the last thing) -- or null. */
export function followup(text: string): Followup | null {
  const t = norm(text).replace(/^(?:can you|could you|please|now|ok|okay) /, '').replace(/ please$/, '');
  if (UNDO.test(t)) return { kind: 'undo' };
  if (REDO.test(t)) return { kind: 'redo' };
  if (AGAIN.test(t)) return { kind: 'again' };
  const m = MORE.exec(t);
  if (m) return { kind: 'more', phrase: m[1] };
  return null;
}
