// library/store.ts
// ------------------------------------------------------------
// 📚 WHERE MY LIBRARY IS KEPT ON THIS DEVICE: the browser's own database (IndexedDB), a database of its own --
// 'pocketforge-forge-library' -- beside Your games' ('pocketforge-games', home/store.ts). One store:
//   items   a record for each thing AND version: its key is its kind, id and version (keyOf), so a version is kept
//           once; in it, the thing as kept (a LibraryItem) -- its content, a hash of that content, where it came from
// A store is this small interface, so the library's rules (keep.ts) run in a test without a browser: memoryItems()
// below, and the very IndexedDB code here against a stand-in IndexedDB (scripts/test-library.mts).
//
// Errors come out as home/store.ts's LibraryError, in words for the screen: 'full' (no room), 'unavailable' (no
// database here: private browsing, website data turned off), 'broken' (something that can't be kept as it is).
// ------------------------------------------------------------
import type { LibraryItem, LibraryKind } from './types';
import { LibraryError, isQuotaError } from '../home/store';

export { LibraryError } from '../home/store';

/** A thing as the store keeps it: the item and its key. */
export interface KeptItem extends LibraryItem { key: string }

export interface ItemStore {
  readonly kind: 'idb' | 'memory';
  /** Every record (of one kind), in no particular order. */
  all(kind?: LibraryKind): Promise<KeptItem[]>;
  /** Every version kept of one thing, in no particular order. */
  versions(kind: LibraryKind, id: string): Promise<KeptItem[]>;
  /** One record, by its key. */
  get(key: string): Promise<KeptItem | undefined>;
  /** Write these records and let those go (by key): all of it, or none of it. */
  write(put: KeptItem[], drop?: string[]): Promise<void>;
}

/** The database's name. */
export const LIBRARY_DB = 'pocketforge-forge-library';
const ITEMS = 'items';
/** (a phone that never answers -- an iPhone has been known to, waking up -- is taken as "not available") */
const OPEN_WAIT_MS = 6000;

// (a record's key: its kind, id and version, parted by a character an id never holds (checkItem refuses control
//  characters), so all the versions of one thing -- and all the things of one kind -- are one run of keys)
const SEP = '\u0001';
const LAST = '\uffff';
export const keyOf = (kind: LibraryKind, id: string, version: number) => `${kind}${SEP}${id}${SEP}${version}`;
/** The run of keys for one kind, or for every version of one thing: [lowest, highest]. */
export function keyRun(kind: LibraryKind, id?: string): [string, string] {
  const head = id === undefined ? `${kind}${SEP}` : `${kind}${SEP}${id}${SEP}`;
  return [head, head + LAST];
}

export const FULL_TEXT = 'This device has no room left to keep that in My Library. Remove things you don’t use (🗑), or ⤓ Export all to keep them in a file.';
export const UNAVAILABLE_TEXT = 'This browser can’t keep My Library on this device (private browsing, or website data turned off).';

/** Any error from a store, as a LibraryError in words (a full device says so; anything else: not available). */
export function asForgeError(e: unknown): Error {
  if (e instanceof LibraryError) return e;
  if (isQuotaError(e)) return new LibraryError('full', FULL_TEXT);
  return new LibraryError('unavailable', `${UNAVAILABLE_TEXT} (${(e as Error)?.message || String(e)})`);
}

// ============================================================
// 🧪 In memory: the same rules (for tests, and where there's no database: private browsing)
// ============================================================

/** A store in memory. `quota`: about how many characters it may hold (writes over that fail as a full device's do). */
export function memoryItems(opts: { quota?: number } = {}): ItemStore & {
  /** (tests) how many writes it has taken, and about how much it holds. */
  writes: number;
  used(): number;
  quota: number;
} {
  const items = new Map<string, KeptItem>();
  // (values are copied in and out, as a database does: nothing kept changes because an object outside it did)
  const copy = <T>(v: T): T => (v === undefined ? v : structuredClone(v));
  const sizeOf = (r: KeptItem) => JSON.stringify(r).length;
  const used = () => { let n = 0; for (const r of items.values()) n += sizeOf(r); return n; };
  const inRun = (key: string, [lo, hi]: [string, string]) => key >= lo && key <= hi;
  const store = {
    kind: 'memory' as const,
    writes: 0,
    quota: opts.quota ?? Infinity,
    used,
    async all(kind?: LibraryKind) {
      const run = kind ? keyRun(kind) : null;
      return [...items.values()].filter((r) => !run || inRun(r.key, run)).map(copy);
    },
    async versions(kind: LibraryKind, id: string) {
      const run = keyRun(kind, id);
      return [...items.values()].filter((r) => inRun(r.key, run)).map(copy);
    },
    async get(key: string) { return copy(items.get(key)); },
    async write(put: KeptItem[], drop: string[] = []) {
      // what it would hold after: over its quota, nothing is written (a full device's way)
      let after = used();
      for (const k of drop) { const r = items.get(k); if (r) after -= sizeOf(r); }
      for (const r of put) { const was = items.get(r.key); after += sizeOf(r) - (was && !drop.includes(r.key) ? sizeOf(was) : 0); }
      if (after > store.quota) { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw asForgeError(e); }
      for (const k of drop) items.delete(k);
      for (const r of put) items.set(r.key, copy(r));
      store.writes++;
    },
  };
  return store;
}

// ============================================================
// 🗄 IndexedDB: the real one
// ============================================================

/** My Library's database, opened (or made, the first time). Fails with LibraryError('unavailable') where there's
 *  none. `name`: (tests) another database. */
export async function openIdbItems(name = LIBRARY_DB): Promise<ItemStore> {
  if (typeof indexedDB === 'undefined' || !indexedDB) throw new LibraryError('unavailable', UNAVAILABLE_TEXT);
  const store = new IdbItems(name);
  await store.ready();
  return store;
}

class IdbItems implements ItemStore {
  readonly kind = 'idb' as const;
  private conn: Promise<IDBDatabase> | null = null;

  constructor(private readonly name: string) {}

  ready() { return this.db().then(() => undefined); }

  private db(): Promise<IDBDatabase> {
    if (this.conn) return this.conn;
    const p = new Promise<IDBDatabase>((resolve, reject) => {
      let req: IDBOpenDBRequest;
      try { req = indexedDB.open(this.name, 1); } catch (e) { reject(new LibraryError('unavailable', `${UNAVAILABLE_TEXT} (${(e as Error).message})`)); return; }
      const timer = setTimeout(() => reject(new LibraryError('unavailable', `${UNAVAILABLE_TEXT} (no answer)`)), OPEN_WAIT_MS);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains(ITEMS)) d.createObjectStore(ITEMS, { keyPath: 'key' });
      };
      req.onsuccess = () => {
        clearTimeout(timer);
        const d = req.result;
        // (another tab opening a newer version, or the browser letting the connection go: open it again next time)
        d.onversionchange = () => { d.close(); this.conn = null; };
        (d as IDBDatabase & { onclose: (() => void) | null }).onclose = () => { this.conn = null; };
        resolve(d);
      };
      req.onerror = () => { clearTimeout(timer); reject(asForgeError(req.error)); };
      req.onblocked = () => { /* (an older tab holds it: it's asked to let go, onversionchange) */ };
    });
    this.conn = p;
    p.catch(() => { if (this.conn === p) this.conn = null; });
    return p;
  }

  /**
   * One transaction. `work` issues its requests with callbacks only (no awaits inside a transaction: Safari has ended
   * transactions at a promise's turn), and says what it found through `out`. A connection lost under it (the phone
   * put the app away) is opened again and the work tried once more.
   */
  private async tx<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore, out: { value?: T }) => void, retry = true): Promise<T> {
    let d: IDBDatabase;
    try { d = await this.db(); } catch (e) { throw asForgeError(e); }
    try {
      return await new Promise<T>((resolve, reject) => {
        const out: { value?: T } = {};
        let t: IDBTransaction;
        try { t = d.transaction([ITEMS], mode); } catch (e) { reject(e); return; }
        t.oncomplete = () => resolve(out.value as T);
        t.onabort = () => reject(t.error ?? new Error('The database stopped the change.'));
        t.onerror = () => { /* (onabort follows, with the reason) */ };
        try { work(t.objectStore(ITEMS), out); } catch (e) { try { t.abort(); } catch { /* already ended */ } reject(e); }
      });
    } catch (e) {
      const name = (e as Error)?.name;
      // (the connection was closing, or lost: once more on a fresh one)
      if (retry && (name === 'InvalidStateError' || name === 'UnknownError' || name === 'TransactionInactiveError')) {
        this.conn = null;
        return this.tx(mode, work, false);
      }
      throw asForgeError(e);
    }
  }

  all(kind?: LibraryKind) {
    return this.tx<KeptItem[]>('readonly', (s, out) => {
      const r = kind ? s.getAll(IDBKeyRange.bound(...keyRun(kind))) : s.getAll();
      r.onsuccess = () => { out.value = (r.result as KeptItem[]) ?? []; };
    });
  }

  versions(kind: LibraryKind, id: string) {
    return this.tx<KeptItem[]>('readonly', (s, out) => {
      const r = s.getAll(IDBKeyRange.bound(...keyRun(kind, id)));
      r.onsuccess = () => { out.value = (r.result as KeptItem[]) ?? []; };
    });
  }

  get(key: string) {
    return this.tx<KeptItem | undefined>('readonly', (s, out) => {
      const r = s.get(key);
      r.onsuccess = () => { out.value = r.result as KeptItem | undefined; };
    });
  }

  write(put: KeptItem[], drop: string[] = []) {
    if (!put.length && !drop.length) return Promise.resolve();
    return this.tx<void>('readwrite', (s) => {
      for (const k of drop) s.delete(k);
      for (const r of put) s.put(r);
    });
  }
}
