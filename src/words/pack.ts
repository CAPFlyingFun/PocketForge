// words/pack.ts
// ------------------------------------------------------------
// 💬 A pack put together from parts kept in files of their own (words/packs/native/*.ts). (Apart from words/index.ts
// so a pack's files can use it without importing the packs in a circle.)
// ------------------------------------------------------------
import type { PackPart, VocabPack } from './types';

/** A pack made of parts: their entries and synonyms together, in the parts' order. */
export function packOf(head: Omit<VocabPack, 'entries' | 'synonyms'>, parts: PackPart[]): VocabPack {
  return { ...head, entries: parts.flatMap((p) => p.entries), synonyms: parts.flatMap((p) => p.synonyms ?? []) };
}
