// library/keep.ts
// ------------------------------------------------------------
// 📚 MY LIBRARY'S RULES, over a store (store.ts: the browser's database, or memory):
//   • each thing kept ONCE, by its kind, id and version, with a hash of its content (items.ts):
//       put() the same content again             → 'same'     nothing written
//       nothing of that id kept                  → 'new'
//       a version newer than the newest kept     → 'newer'    kept; the older ones stay too
//       a version older than the newest kept     → 'older'    kept beside it
//       the same version, other content          → 'changed'  kept as the newer save (the command editor saving again) --
//                                                             but the maker's own ('mine') is never replaced from
//                                                             anywhere else (a pack, 'official', a game): refused
//   • an IMPORT never overwrites: a version kept is kept -- the same version with other content is left out, and said
//     (personal libraries and project dependencies are never overwritten);
//   • nothing that looks like a credential is kept, from a save or a file (credentials.ts);
//   • one change at a time, in order: an import and a save never meet half done; an import is written all at once
//     or not at all (a full device keeps none of it, and says so).
// ------------------------------------------------------------
import type { ForgePack, ImportReport, Library, LibraryItem, LibraryKind, PutResult } from './types';
import { LibraryError, keyOf, type ItemStore, type KeptItem } from './store';
import { checkItem, contentHash, groupVersions, itemLabel, itemOf, sortItems, thingKey, validSource, type LibraryData } from './items';
import { scrubCredentials } from './credentials';
import { asKept, libraryFileText, readLibraryText } from './files';

/** What put() did -- and, when it left fields out because they looked like credentials, where they were. */
export interface PutDone extends PutResult { dropped?: string[] }

/** A kept record as an item (the store's key left off). */
const asItem = (r: KeptItem): LibraryItem => { const { key: _key, ...it } = r; return it; };

export class ForgeLibrary implements Library {
  /** (one change at a time, in order) */
  private q: Promise<unknown> = Promise.resolve();
  private listeners = new Set<() => void>();
  readonly now: () => number;
  /** Why it isn't kept on the device (the database couldn't be opened), when it isn't. */
  readonly why?: string;

  constructor(readonly store: ItemStore, opts: { now?: () => number; why?: string } = {}) {
    this.now = opts.now ?? (() => Date.now());
    if (opts.why) this.why = opts.why;
  }

  /** Kept on the device for good (the browser's database), or only until the page closes (memory). */
  get lasting(): boolean { return this.store.kind === 'idb'; }

  /** Told after anything kept changes (a save, an import, a removal): lists drawn again, Say it's commands read again. */
  onChange(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private tell() { for (const fn of this.listeners) { try { fn(); } catch { /* (one listener's trouble isn't the library's) */ } } }

  private run<T>(job: () => Promise<T>): Promise<T> {
    const r = this.q.then(job);
    this.q = r.then(() => undefined, () => undefined);
    return r;
  }

  /** Everything kept (of a kind): by name, each thing's versions newest first. */
  list(kind?: LibraryKind): Promise<LibraryItem[]> {
    return this.run(async () => sortItems((await this.store.all(kind)).map(asItem)));
  }

  /** The newest version of each thing (of a kind), by name: a list of things to USE -- Say it's custom commands, the
   *  vocabulary packs to offer, a picker -- never two versions of one thing. */
  newest(kind?: LibraryKind): Promise<LibraryItem[]> {
    return this.run(async () => groupVersions((await this.store.all(kind)).map(asItem)).map((g) => g.newest));
  }

  /** Every version kept of one thing, newest first. */
  versions(kind: LibraryKind, id: string): Promise<LibraryItem[]> {
    return this.run(async () => (await this.store.versions(kind, id)).map(asItem).sort((a, b) => b.version - a.version));
  }

  /** One thing: its newest version, or the one asked for (null: not kept). */
  get(kind: LibraryKind, id: string, version?: number): Promise<LibraryItem | null> {
    return this.run(async () => {
      if (version !== undefined) { const r = await this.store.get(keyOf(kind, id, version)); return r ? asItem(r) : null; }
      const all = await this.store.versions(kind, id);
      if (!all.length) return null;
      return asItem(all.reduce((a, b) => (b.version > a.version ? b : a)));
    });
  }

  /**
   * Keep a thing (see the top). It's checked first: one that can't be kept fails with LibraryError('broken'), saying
   * why; a full device with LibraryError('full'). Fields that looked like credentials are left out (`dropped`).
   */
  put(kind: LibraryKind, data: LibraryItem['data'], source: string): Promise<PutDone> {
    return this.run(async () => {
      const src = validSource(source) ?? (typeof source === 'string' && source.trim() ? source.trim() : 'mine');
      const { clean, dropped } = scrubCredentials(data);
      const bad = checkItem(kind, clean);
      if (bad.length) throw new LibraryError('broken', `${itemLabel(kind, clean)} can’t be kept: ${bad.slice(0, 3).join('; ')}.`);
      const item = itemOf(kind, asKept(kind, clean as LibraryData, src), src, this.now());
      const more = dropped.length ? { dropped } : {};
      const all = await this.store.versions(kind, item.id);
      const there = all.find((r) => r.version === item.version);
      let was: PutResult['was'];
      if (there) {
        if (sameContent(there, item)) return { item: asItem(there), was: 'same', ...more };
        // (the maker's own is never replaced by a version from somewhere else: a pack, PocketForge's own, a game)
        if (there.source === 'mine' && src !== 'mine') {
          throw new LibraryError('broken', `${itemLabel(kind, clean)} is kept here as yours, with other content: it wasn’t replaced. A newer version keeps both.`);
        }
        was = 'changed';
      } else if (!all.length) was = 'new';
      else was = item.version > Math.max(...all.map((r) => r.version)) ? 'newer' : 'older';
      await this.store.write([{ ...item, key: keyOf(kind, item.id, item.version) }]);
      this.tell();
      return { item, was, ...more };
    });
  }

  /** Let a thing go: one version, or all of them (nothing kept: nothing happens). */
  remove(kind: LibraryKind, id: string, version?: number): Promise<void> {
    return this.run(async () => {
      const keys = version === undefined
        ? (await this.store.versions(kind, id)).map((r) => r.key)
        : (await this.store.get(keyOf(kind, id, version))) ? [keyOf(kind, id, version)] : [];
      if (!keys.length) return;
      await this.store.write([], keys);
      this.tell();
    });
  }

  /** Things as a library file's text (.pfpack.json). */
  exportItems(items: LibraryItem[]): string {
    return libraryFileText(items, this.now());
  }

  /** A file's things kept: a library file, a Forge Pack's own JSON (and its parts), one thing's JSON, or a game's
   *  mechanics. Never overwrites. Fails only on a full or missing database (LibraryError): then nothing is kept. */
  importText(text: string): Promise<ImportReport> {
    return this.run(async () => {
      const read = readLibraryText(text);
      const report: ImportReport = { added: [], same: [], newer: [], older: [], problems: [...read.problems] };
      if (!read.entries.length) return report;
      const kept = new Map<string, KeptItem>();
      /** each thing's newest version, kept or coming in */
      const newest = new Map<string, number>();
      const note = (it: LibraryItem) => { const k = thingKey(it), n = newest.get(k); if (n === undefined || it.version > n) newest.set(k, it.version); };
      for (const r of await this.store.all()) { kept.set(r.key, r); note(r); }
      const now = this.now();
      const writes: KeptItem[] = [];
      for (const e of read.entries) {
        const item = itemOf(e.kind, e.data, e.source, now);
        const key = keyOf(item.kind, item.id, item.version);
        const there = kept.get(key);
        if (there) {
          if (sameContent(there, item)) report.same.push(asItem(there));
          else report.problems.push(`${e.label}: a different v${item.version} is kept here already — kept as it was (the file’s wasn’t taken).`);
          continue;
        }
        const top = newest.get(thingKey(item));
        (top === undefined ? report.added : item.version > top ? report.newer : report.older).push(item);
        const rec = { ...item, key };
        writes.push(rec);
        kept.set(key, rec);
        note(item);
      }
      // (a pack that needs another: said when that one isn't here, at the version it needs)
      for (const e of read.entries) {
        if (e.kind !== 'pack') continue;
        for (const need of (e.data as ForgePack).needs ?? []) {
          const top = newest.get(thingKey({ kind: 'pack', id: need.id }));
          if (top === undefined || top < need.version) report.problems.push(`${e.label} needs the pack “${need.id}” v${need.version} or newer, which isn’t in My Library: import it too.`);
        }
      }
      if (writes.length) { await this.store.write(writes); this.tell(); }
      return report;
    });
  }
}

/** The same content? (by hash -- and, should the hashes differ, the kept one's worked out again: a hash made by an
 *  older PocketForge never makes the same thing look like another) */
function sameContent(there: KeptItem, item: LibraryItem): boolean {
  return there.hash === item.hash || contentHash(there.kind, there.data) === item.hash;
}
