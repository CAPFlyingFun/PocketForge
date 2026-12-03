// knowledge.ts
// ------------------------------------------------------------
// 📚 WHAT POCKETFORGE KNOWS ABOUT ITSELF, as ONE index (roadmap: "The Feature Finder, code help and the block registry
// are three separate lists of the same features → one generated index the assistant reads: which feature, where it
// is, which blocks, which code"). Made, the first time it's asked, from the lists that already exist -- the Feature
// Finder's features, every block (with its ℹ️ help), every event, every behaviour, code help's words -- and searched by
// the words people use. The 🧭 Forge Assistant answers "where is…" and "how do I…" from it.
// ------------------------------------------------------------
import { BLOCKS, EVENT_TYPES, type Category } from './blocks';
import { blockHelp } from './blockHelp';
import { BEHAVIOURS } from './behaviours';

/** One thing known. */
export interface KnowItem {
  kind: 'feature' | 'block' | 'event' | 'behaviour' | 'code';
  /** Its id within its kind ('addScore', 'collision', 'health', 'win-lose', 'self.x'). */
  id: string;
  icon: string;
  title: string;
  /** What it does, in a sentence. */
  what: string;
  /** Where it is in the editor, in words. */
  where?: string;
  /** Other words it's found by. */
  words?: string;
  /** Blocks that go with it. */
  blocks?: string[];
  /** Code that uses it. */
  code?: string;
}

/** What a block's category is, as an icon (the block picker's). */
const CATEGORY_ICON: Record<Category, string> = {
  Move: '🏃', Physics: '🎱', Battle: '⚔️', Objects: '🧱', Score: '⭐', Variables: '📦', Lists: '📋', Items: '🎒', Progress: '🏆', Shapes: '🧩', Grids: '▦', Looks: '🎨', Draw: '✏️',
  Character: '🧍', Bug: '🐜', Animate: '🎞', Logic: '🔀', Sound: '🔊', Camera: '🎥', Game: '🎮', Code: '⌨️',
};

/** Words that say nothing about WHAT is meant ("how do I make a…"). */
const FILLER = new Set(['a', 'an', 'the', 'to', 'of', 'in', 'on', 'for', 'and', 'or', 'my', 'me', 'i', 'it', 'is', 'are', 'how', 'do', 'does', 'can', 'where', 'what', 'which', 'when', 'find', 'show', 'make', 'get', 'add', 'use', 'with', 'want', 'need', 'please', 'there', 'that', 'this', 'some', 'way', 'set', 'up', 'so', 'be', 'you', 'your', 'again', 'help']);
/** A word as it's compared: lower-cased, its plural's s gone. */
function stem(w: string): string {
  const x = w.toLowerCase().replace(/[’']/g, '');
  if (x.length > 4 && x.endsWith('ies')) return x.slice(0, -3) + 'y';
  if (x.length > 3 && /(ch|sh|x|ss)es$/.test(x)) return x.slice(0, -2);
  if (x.length > 3 && x.endsWith('s') && !x.endsWith('ss')) return x.slice(0, -1);
  return x;
}
/** The words of a text that mean something. */
export function wordsOf(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9’'_.-]+/).map((w) => w.replace(/^[._-]+|[._-]+$/g, '')).filter((w) => w && !FILLER.has(w)).map(stem);
}

let index: KnowItem[] | null = null;
/** Extra items given by the editor (its Feature Finder's features: tutorial/finder.ts), put first. */
let features: KnowItem[] = [];

/** The editor hands its Feature Finder's features over as it starts (the finder lives with the editor's page). */
export function knowFeatures(items: KnowItem[]) { features = items; index = null; }

/** 📚 Everything known (made the first time it's asked). */
export function knowledge(): KnowItem[] {
  if (index) return index;
  const out: KnowItem[] = [...features];
  for (const b of BLOCKS) {
    const help = blockHelp(b.id);
    out.push({
      kind: 'block', id: b.id, icon: CATEGORY_ICON[b.category] ?? '🧱',
      title: b.label.replace(/\{\w+\}/g, '…').replace(/\s+/g, ' ').trim(),
      what: help?.help ?? '',
      where: `${b.category} blocks (＋ in an event)`,
      words: `${b.id} ${b.category} ${(help?.more ?? '').slice(0, 200)}`,
    });
  }
  for (const e of EVENT_TYPES) out.push({ kind: 'event', id: e.type, icon: e.icon, title: e.label, what: e.help ?? '', where: 'An event (＋ Event on a node)', words: e.type });
  for (const d of BEHAVIOURS) out.push({ kind: 'behaviour', id: d.id, icon: d.icon, title: d.name, what: d.what, where: 'Node tab › 🧲 Behaviours › ＋ Add', words: `${d.words ?? ''} ${d.group}` });
  index = out;
  return out;
}

/** Search some items by a request's words: best first, how well each fits (0 none). */
export function searchItems(items: KnowItem[], text: string, max = 6): { item: KnowItem; score: number }[] {
  const asked = [...new Set(wordsOf(text))];
  if (!asked.length) return [];
  const scored: { item: KnowItem; score: number }[] = [];
  for (const item of items) {
    const title = new Set(wordsOf(item.title));
    const words = new Set(wordsOf(`${item.words ?? ''} ${item.id}`));
    const what = new Set(wordsOf(`${item.what} ${item.where ?? ''}`));
    let score = 0, hit = 0;
    for (const w of asked) {
      const s = title.has(w) ? 3 : words.has(w) ? 2 : what.has(w) ? 1 : 0;
      if (s) hit++;
      score += s;
    }
    if (!hit) continue;
    // (a thing that has every word asked for beats one that has the most of one; a feature beats a single block)
    score = score / asked.length + (hit === asked.length ? 1 : 0) + (item.kind === 'feature' ? 0.5 : item.kind === 'behaviour' ? 0.3 : 0);
    scored.push({ item, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, max);
}

/** 🔎 What's known that a request is about ("where is the health bar", "how do I shoot"), best first. */
export function findKnowledge(text: string, max = 6): { item: KnowItem; score: number }[] {
  return searchItems(knowledge(), text, max);
}
