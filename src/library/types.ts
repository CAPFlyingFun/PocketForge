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

/** What putting something in the library did. */
export interface PutResult {
  item: LibraryItem;
  /** 'new': not there before; 'same': there already, unchanged (kept once); 'newer': a newer version than the newest
   *  kept; 'older': an older one than the newest kept (kept beside it); 'changed': the same version, other content
   *  (kept as the newer save -- the command editor saving again). */
  was: 'new' | 'same' | 'newer' | 'older' | 'changed';
}

/** What importing a file did. */
export interface ImportReport {
  added: LibraryItem[];
  /** There already, the same. */
  same: LibraryItem[];
  /** Newer than what was kept (kept; the older stays too). */
  newer: LibraryItem[];
  /** Older than what was kept (kept beside it). */
  older: LibraryItem[];
  /** What couldn't be read (the rest still comes in). */
  problems: string[];
}

/** The library on this device (IndexedDB; a memory twin where there's none, and for tests). */
export interface Library {
  /** Everything kept (of a kind), newest version of each first, then by name. */
  list(kind?: LibraryKind): Promise<LibraryItem[]>;
  /** One thing: its newest version, or the one asked for. */
  get(kind: LibraryKind, id: string, version?: number): Promise<LibraryItem | null>;
  /** Keep something (once: the same content kept twice is kept once). */
  put(kind: LibraryKind, data: LibraryItem['data'], source: string): Promise<PutResult>;
  /** Let something go (one version, or all of them). */
  remove(kind: LibraryKind, id: string, version?: number): Promise<void>;
  /** Things as a file to share (.pfpack.json): a LibraryFile's text. */
  exportItems(items: LibraryItem[]): string;
  /** A file's things kept (a LibraryFile, or a Forge Pack's own .json). Never overwrites: a version kept is kept. */
  importText(text: string): Promise<ImportReport>;
  /** Whether it's kept on the device for good (IndexedDB), or only until the page closes. */
  readonly lasting: boolean;
}
