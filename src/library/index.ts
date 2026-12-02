// library/index.ts
// ------------------------------------------------------------
// 📚 MY LIBRARY (the Forge Library): mechanics, custom Say it commands, workflows, vocabulary packs and Forge Packs
// kept on this device to use in any game -- each kept ONCE (its kind, id and version, with a hash of what it is),
// with where it came from (mine, a pack, a project) and where it's used -- and exported and imported as files
// (.pfpack.json), so nothing lives only in a phone's storage (which can be cleared with the website's data).
//
//   openLibrary()      the library on this device: IndexedDB 'pocketforge-forge-library', its own database beside
//                      Your games'. Opened the first time it's asked for (nothing is opened as the app loads), then
//                      the same one every time. Where there's no database (private browsing, website data turned
//                      off) it's the memory twin, and `lasting` is false: the screen says to ⤓ Export all.
//   memoryLibrary()    the same rules in memory (tests; private browsing).
//   whereUsed()        which games kept here, and the game open now, use a mechanic: nodes, versions, linked or not.
//   keep.ts            the rules: kept once; same / new / newer / older / changed; an import never overwrites.
//   items.ts           things as items: hashes, checks, kinds, order.   files.ts   the files.
//   credentials.ts     keys never travel in packs: anything like one is left out, coming in and going out.
//   libraryScreen.ts   the 📚 My Library sheet (screenParts.ts: its words, without a browser).
//
// A project carries the mechanics it uses inside it (Project.mechanics), so it opens anywhere without the library;
// the library is for using them again. An exported game carries only the events.
// ------------------------------------------------------------
import type { Project } from '../types';
import type { PutResult } from './types';
import { ForgeLibrary } from './keep';
import { memoryItems, openIdbItems } from './store';
import { projectSource } from './items';

export * from './types';
export { ForgeLibrary, type PutDone } from './keep';
export {
  LIBRARY_DB, FULL_TEXT, UNAVAILABLE_TEXT, LibraryError, asForgeError, keyOf, memoryItems, openIdbItems,
  type ItemStore, type KeptItem,
} from './store';
export {
  COMMAND_ICON, KIND_ICON, KIND_WORDS, LIBRARY_KINDS, canonicalText, checkItem, contentHash, defSource, groupVersions, iconFor,
  isCommand, itemLabel, itemOf, kindOfData, mechanicItem, packItem, packParts, packSource, projectSource, sortItems, sourceOf,
  thingKey, validSource, wordsItem, workflowItem, type ItemGroup, type LibraryData,
} from './items';
export {
  FILE_EXT, LIBRARY_FILE_VERSION, LIBRARY_FORMAT, allFileName, asKept, credentialWords, fileNameFor, libraryFileText, packFileText,
  readLibraryText, type FileEntry, type FileRead,
} from './files';
export { credentialName, scrubCredentials, secretText, type Scrubbed } from './credentials';
export { usesIn, usesOfItem, whereUsed, whereUsedMany, type GamesSource, type UseSite, type UsedIn } from './used';

/** My Library in memory only: the same rules, kept until the page closes (tests; private browsing).
 *  `quota`: (tests) about how many characters it may hold. `why`: why it isn't kept on the device (said on the screen). */
export function memoryLibrary(opts: { now?: () => number; quota?: number; why?: string } = {}): ForgeLibrary {
  return new ForgeLibrary(memoryItems({ quota: opts.quota }), { now: opts.now, why: opts.why });
}

let opened: Promise<ForgeLibrary> | null = null;

/**
 * My Library on this device, opened the first time it's asked for and the same one after. Never fails: where the
 * database can't be opened it's the memory twin (`lasting` false, `why` says why). `fresh`, `dbName`: (tests) a new
 * one, of another database.
 */
export function openLibrary(opts: { now?: () => number; fresh?: boolean; dbName?: string } = {}): Promise<ForgeLibrary> {
  if (opened && !opts.fresh) return opened;
  const p = (async () => {
    try { return new ForgeLibrary(await openIdbItems(opts.dbName), { now: opts.now }); }
    catch (e) { return memoryLibrary({ now: opts.now, why: (e as Error)?.message || String(e) }); }
  })();
  if (!opts.fresh) opened = p;
  return p;
}

/** The mechanics a game carries (Project.mechanics), kept in My Library from 'project:<its name>'. One that can't be
 *  kept is passed over (its problem said); a full device stops it (LibraryError). */
export async function keepProjectMechanics(lib: ForgeLibrary, p: Project): Promise<{ kept: PutResult[]; problems: string[] }> {
  const kept: PutResult[] = [], problems: string[] = [];
  for (const def of Array.isArray(p.mechanics) ? p.mechanics : []) {
    try { kept.push(await lib.put('mechanic', def, projectSource(p.name || 'a game'))); }
    catch (e) {
      if ((e as { kind?: string })?.kind !== 'broken') throw e;
      problems.push((e as Error).message);
    }
  }
  return { kept, problems };
}
