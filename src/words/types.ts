// words/types.ts
// ------------------------------------------------------------
// 💬 WORDS FOR THE REGISTRY: what a block, an event, a behaviour or an editor change is CALLED, as data -- the
// phrases a person might say for it, which part of a phrase fills which box, and how it reads back as a sentence.
// One table serves Say it (sentences → blocks), Read it back (blocks → sentences), custom commands (stage 3) and the
// assistant. Kept in VOCABULARY PACKS (words/packs/): Native (PocketForge's own words), Beginner English, GML words…
//
// THE PHRASE GRAMMAR (the parser, say/, reads it exactly so):
//   • words, matched whatever their case; a pack's synonyms count as the word ("health" is "hp" when they're listed
//     together); a plural is its singular ("rocks" is "rock");
//   • {slot}      a part filled from the sentence: its role (Slot.role) says how it's read -- a number, a node's name,
//                 a variable, who... `slots` says which box it fills;
//   • [words]     optional words ("add {amount} to [the] score");
//   • (a|b|c)     one of these ("(gain|get|earn) {amount} points"); an alternative may be several words;
//   • …nothing else: no regular expressions, so a pack is safe to share and fast to match.
// Filler words ("the", "a", "please", "my"...) may come anywhere and are never "not caught".
//
// WORDS: a phrase's words and a sentence's are compared lower-cased; ’ is '; a word may hold letters, digits, ' and _
// ("don't", "instance_destroy"); the signs % + - * / = < > ! are words of their own ("{amount}%" is a slot, then %);
// a sentence's commas, full stops, ? and ! at a word's end are dropped (a comma may part two clauses: say/).
//
// WHAT A SLOT FILLS (Slot.to):
//   • a BLOCK's box (one of its params' keys), with the value as the box takes it: a 'node' slot the node's name, a
//     'number' slot a number or code, a 'var' slot the variable's name...;
//   • an EVENT's setting: `to` is 'param';
//   • a BEHAVIOUR's setting (one of its settings' keys);
//   • an OP's field, by a dotted path ('node', 'look.color', 'to'); a 'node' slot fills an op's field with
//     { name } (ops name nodes by NodeRef), any other with the value.
// A target's own fixed values (WordTarget's args / settings / fields) go in first; the slots' values over them.
// ------------------------------------------------------------
import type { Args } from '../ops/types';
import type { Settings } from '../behaviours/types';

/** What a slot in a phrase holds: the parser knows how to read each one from the sentence. */
export type Role =
  /** a number, or code: 25, 0.5, -3, "twenty", "half", "a third", random(1, 5), self.x + 10 */
  | 'number'
  /** a variable's name: the game's own (hp, score), or a word the pack lists for one ("health" → hp) */
  | 'var'
  /** a node's name: Rock, Big_Rock, "rocks", "the big rock" */
  | 'node'
  /** whose / who: me, it, the touched one (other), 🌐 the game (global), a node (every one), a copy's ID (Ship1) */
  | 'who'
  /** words, quoted or not ("game over") */
  | 'text'
  | 'sound' | 'room' | 'story' | 'table' | 'path' | 'tile' | 'action' | 'anim'
  /** a key: space, left, a, enter… */
  | 'key'
  /** a colour: red, #ff0000 */
  | 'color'
  | 'emoji'
  /** seconds: 2, "2 seconds", "half a second", 1.5s, 300ms */
  | 'seconds'
  /** an angle: 90, "a quarter turn", "half a turn" */
  | 'degrees'
  /** a way: left, right, up, down (the slot's box says whether it's degrees or a key) */
  | 'direction'
  /** a comparison: below, under, at least, is, isn't → < <= > >= == != */
  | 'compare';

/** One slot of a phrase: the box it fills and what it holds. */
export interface Slot {
  role: Role;
  /** The box it fills: a block's arg, an event's param ('param'), a behaviour's setting, an op's field. Left out:
   *  the slot's own name. */
  to?: string;
  /** Not said: this value. A slot with no default that isn't said leaves the reading "not caught" there. */
  default?: string | number | boolean;
  /** Its value turned before it goes in the box: 'negate' ("lose 3 hp" is add -3), 'percent' (20% → 0.2). */
  map?: 'negate' | 'percent';
}

/** What a phrase stands for. */
export type WordTarget =
  /** A block; `args`: boxes it always fills ("lose a life" is addVar with name lives and amount -1). */
  | { kind: 'block'; id: string; args?: Args }
  /** An event ("when touching {node}": its param from the slot). */
  | { kind: 'event'; type: string; param?: string }
  /** A behaviour put on the node, and settings it sets. */
  | { kind: 'behaviour'; id: string; settings?: Settings }
  /** An editor change (ops/types.ts: "make a node called {name}" is node.create); `fields`: ones it always sets. */
  | { kind: 'op'; op: string; fields?: Record<string, unknown> }
  /** A custom Say it command (stage 3: a mechanic with a phrase). */
  | { kind: 'command'; id: string };

/** A word entry: the phrases for one thing, and how its slots fill its boxes. */
export interface WordEntry {
  /** Stable, never reused: "<pack>/<kind>/<target id>/<n>" -- "native/block/addScore/1". */
  id: string;
  target: WordTarget;
  /** Its phrases, best first (the grammar above). */
  phrases: string[];
  /** Its slots, by the name used in the phrases. */
  slots?: Record<string, Slot>;
  /** Read it back: how it's said with its boxes' values ("add {amount} to the score"); the first phrase if left out. */
  says?: string;
  /** The sentence test bench: what each sentence must make (checked on every build: scripts/test-words.mts). */
  tests?: WordTest[];
}

/** A sentence and what it must make: the thing (its kind and id / type) and the boxes it must fill. */
export interface WordTest {
  say: string;
  make: { kind: WordTarget['kind']; id?: string; type?: string; param?: string; args?: Args; fields?: Record<string, unknown> };
}

/** A part of a pack, kept in a file of its own (words/packs/native/*.ts): its entries and any synonyms it adds. */
export interface PackPart {
  entries: WordEntry[];
  synonyms?: string[][];
}

/** A vocabulary pack: a way of talking about the same blocks. */
export interface VocabPack {
  /** 'native', 'beginner', 'gml', or a pack of one's own. */
  id: string;
  name: string;
  icon: string;
  /** Whole numbers; a newer one replaces an older one in My Library (stage 3). */
  version: number;
  /** What it's for, in a line ("Plain English: say what you want, the way you'd say it"). */
  what: string;
  /** Words that mean the same; each list's FIRST is the one the entries use: ["hp", "health", "life", "hit points"]. */
  synonyms?: string[][];
  entries: WordEntry[];
}
