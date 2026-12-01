// library/types.ts
// ------------------------------------------------------------
// 📚 MY LIBRARY: what's kept on this device to use in any game -- mechanics, custom Say it commands, workflows,
// vocabulary packs and Forge Packs -- each kept ONCE (by its id and version), with where it came from and where it's
// used. A project carries the mechanics it uses inside it (Project.mechanics), so it opens anywhere; the library is
// for using them again. Exported and imported as files (.pfpack.json), so nothing is only in a phone's storage.
// ------------------------------------------------------------
import type { MechanicDef } from '../mechanics/types';
import type { WorkflowDef } from '../workflows/types';
import type { VocabPack } from '../words/types';

export type LibraryKind = 'mechanic' | 'workflow' | 'words' | 'pack';

/** A Forge Pack: a named set of mechanics, workflows and words, with a version and what it needs. */
export interface ForgePack {
  /** Stable: 'pf.platformer-basics', 'mine.k3x9a2'. */
  id: string;
  name: string;
  icon: string;
  version: number;
  what: string;
  /** Who made it ('PocketForge' for the official ones). */
  by: string;
  /** Other packs it needs, and their least version. */
  needs?: { id: string; version: number }[];
  mechanics?: MechanicDef[];
  workflows?: WorkflowDef[];
  words?: VocabPack[];
}

/** One thing in the library. */
export interface LibraryItem {
  kind: LibraryKind;
  id: string;
  version: number;
  name: string;
  icon: string;
  what: string;
  /** 'mine', 'pack:<id>', 'project:<project name>', 'official'. */
  source: string;
  /** When it was added or last changed here, ms since 1970. */
  savedAt: number;
  /** Its content, as kept. */
  data: MechanicDef | WorkflowDef | VocabPack | ForgePack;
  /** A hash of its content: the same thing kept twice is kept once. */
  hash: string;
}

/** A file of library things, as exported (and imported). */
export interface LibraryFile {
  format: 'pocketforge-library';
  version: 1;
  exportedAt: number;
  items: Omit<LibraryItem, 'savedAt'>[];
}
