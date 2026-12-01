// home/store.ts
// ------------------------------------------------------------
// 🏠 WHERE YOUR GAMES ARE KEPT ON THIS DEVICE: the browser's own database (IndexedDB), which holds far more than
// the editor's quick backup in localStorage (about 5 MB). Four stores:
//   cards   one small record a game: its name, dates, picture, size -- the Home screen lists these alone
//   bodies  each game's project as text, its pictures', sounds' and models' bytes left out
//   blobs   those bytes, ONCE each, by what they are: a game kept again, a copy of a game, or the same model in
//           two games share one copy
//   meta    the library's own notes: when it first ran, which game was open last
// A store is this small interface, so the library's logic (library.ts) runs in a test without a browser:
// memoryStore() below (scripts/test-home.mts).
// ------------------------------------------------------------

/** 🗂 One game on the Home screen (small: its project isn't in it). */
export interface GameCard {
  id: string;
  name: string;
  /** When it was first kept, and when what's in it last changed (ms since 1970). */
  created: number;
  updated: number;
  /** A small picture of its first room (a data: URL), and what it was drawn from (drawn again only when that changes). */
  picture?: string;
  pictureKey?: string;
  /** The first room's colour (behind its picture, or behind its icon when it has none). */
  colour?: string;
  /** An emoji for it when there's no picture (its first emoji node). */
  icon?: string;
  /** Its size on this device in bytes: its project, and the pictures, sounds and models inside it. */
  size: number;
  /** The kept bytes it uses (the blobs' keys). */
  blobs: string[];
  /** A fingerprint of what's in it (a keep with nothing changed writes nothing). */
  sum: string;
  /** 🗑 Deleted (ms): hidden, and gone for good a few seconds later unless ↶ Undo brings it back. */
  binned?: number;
}

/** A game's project as kept: its JSON text, each asset's bytes replaced by their blob's key, and its live models'
 *  still pictures apart (they're taken again by themselves: not a change to the game). */
export interface KeptBody { text: string; thumbs: string[] }

/** Bytes kept once: an asset's picture, sound or model. */
export interface KeptBlob {
  key: string;
  /** What comes before the bytes in its data: URL ("data:image/png;base64,"). */
  head: string;
  /** Its bytes (its base64 decoded) -- or, with `text`, the URL's own text after its head (UTF-8). */
  bytes: Uint8Array;
  text?: boolean;
}

/** One write, all of it or none of it. */
export interface StoreWrite {
  card: GameCard;
  /** Its project (left out: the card alone changed). */
  body?: KeptBody;
  /** Bytes not kept yet. */
  put?: KeptBlob[];
  /** Bytes it uses that are kept already: if one isn't (tidied away meanwhile), nothing is written (MissingBlobs). */
  need?: string[];
  meta?: Record<string, unknown>;
}

export interface LibraryStore {
  readonly kind: 'idb' | 'memory';
  cards(): Promise<GameCard[]>;
  card(id: string): Promise<GameCard | undefined>;
  body(id: string): Promise<KeptBody | undefined>;
  blob(key: string): Promise<KeptBlob | undefined>;
  /** Which of these blobs are kept. */
  has(keys: string[]): Promise<Set<string>>;
  write(w: StoreWrite): Promise<void>;
  /** Forget games (their cards and projects). */
  drop(ids: string[]): Promise<void>;
  /** Let go of the bytes no card uses (a deleted card's included: one in the bin can still come back). How many. */
  sweep(): Promise<number>;
  meta<T = unknown>(key: string): Promise<T | undefined>;
  setMeta(key: string, value: unknown): Promise<void>;
  /** How much this site keeps on the device, and may (when the browser says). */
  estimate(): Promise<{ usage: number; quota: number } | null>;
}

/**
 * Why the library couldn't do something, in plain words for the screen:
 *   'full'         the device (or the browser's share of it) has no room;
 *   'unavailable'  no database here (private browsing, website data turned off, an old browser) or it was lost;
 *   'missing'      that game isn't kept here (deleted, or on another device);
 *   'broken'       what's kept of it is incomplete.
 */
export class LibraryError extends Error {
  constructor(readonly kind: 'full' | 'unavailable' | 'missing' | 'broken', message: string) {
    super(message);
    this.name = 'LibraryError';
  }
}

/** A write that named bytes as kept that aren't (another tab tidied them away): written again with them. */
export class MissingBlobs extends Error {
  constructor(readonly keys: string[]) {
    super(`${keys.length} kept file(s) missing`);
    this.name = 'MissingBlobs';
  }
}

export const FULL_TEXT = 'This device has no room left for your games.';
export const UNAVAILABLE_TEXT = 'This browser can’t keep a list of games here (private browsing, or website data turned off).';

/** Is this the browser saying it's full? (Safari, Chrome: QuotaExceededError; Firefox: its own name; old: code 22.) */
export function isQuotaError(e: unknown): boolean {
  const x = e as { name?: string; code?: number; message?: string } | null;
  if (!x) return false;
  return x.name === 'QuotaExceededError' || x.name === 'NS_ERROR_DOM_QUOTA_REACHED' || x.code === 22 || x.code === 1014
    || /quota/i.test(x.message ?? '');
}

/** Any error from a store, as a LibraryError (a full device said so; anything else: not available). */
export function asLibraryError(e: unknown): Error {
  if (e instanceof LibraryError || e instanceof MissingBlobs) return e;
  if (isQuotaError(e)) return new LibraryError('full', FULL_TEXT);
  return new LibraryError('unavailable', `${UNAVAILABLE_TEXT} (${(e as Error)?.message || String(e)})`);
}

// ============================================================
// 🧪 In memory: the same rules, for tests (and nothing else)
// ============================================================

/** A store in memory. `quota`: the bytes it may hold (its writes over that fail as a full device's do). */
export function memoryStore(opts: { quota?: number } = {}): LibraryStore & {
  /** (tests) how many writes it has taken, a kept blob let go behind the library's back, and its bytes held. */
  writes: number;
  forget(key: string): void;
  used(): number;
  quota: number;
} {
  const cards = new Map<string, GameCard>();
  const bodies = new Map<string, KeptBody>();
  const blobs = new Map<string, KeptBlob>();
  const meta = new Map<string, unknown>();
  // (values are copied in and out, as a database does: nothing kept changes because an object outside it did)
  const copy = <T>(v: T): T => (v === undefined ? v : structuredClone(v));
  const sizeOfCard = (c: GameCard) => JSON.stringify(c).length;
  const sizeOfBody = (b: KeptBody) => b.text.length + b.thumbs.reduce((n, t) => n + t.length, 0);
  const sizeOfBlob = (b: KeptBlob) => b.head.length + b.bytes.byteLength;
  const used = () => {
    let n = 0;
    for (const c of cards.values()) n += sizeOfCard(c);
    for (const b of bodies.values()) n += sizeOfBody(b);
    for (const b of blobs.values()) n += sizeOfBlob(b);
    return n;
  };
  const store = {
    kind: 'memory' as const,
    writes: 0,
    quota: opts.quota ?? Infinity,
    used,
    forget(key: string) { blobs.delete(key); },
    async cards() { return [...cards.values()].map(copy); },
    async card(id: string) { return copy(cards.get(id)); },
    async body(id: string) { return copy(bodies.get(id)); },
    async blob(key: string) { return copy(blobs.get(key)); },
    async has(keys: string[]) { return new Set(keys.filter((k) => blobs.has(k))); },
    async write(w: StoreWrite) {
      const missing = (w.need ?? []).filter((k) => !blobs.has(k));
      if (missing.length) throw new MissingBlobs(missing);
      // what it would hold after: over its quota, nothing is written (a full device's way)
      let after = used();
      const was = cards.get(w.card.id);
      after += sizeOfCard(w.card) - (was ? sizeOfCard(was) : 0);
      if (w.body) { const b = bodies.get(w.card.id); after += sizeOfBody(w.body) - (b ? sizeOfBody(b) : 0); }
      for (const b of w.put ?? []) if (!blobs.has(b.key)) after += sizeOfBlob(b);
      if (after > store.quota) { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw asLibraryError(e); }
      for (const b of w.put ?? []) blobs.set(b.key, copy(b));
      if (w.body) bodies.set(w.card.id, copy(w.body));
      cards.set(w.card.id, copy(w.card));
      for (const [k, v] of Object.entries(w.meta ?? {})) meta.set(k, copy(v));
      store.writes++;
    },
    async drop(ids: string[]) { for (const id of ids) { cards.delete(id); bodies.delete(id); } },
    async sweep() {
      const used = new Set<string>();
      for (const c of cards.values()) for (const k of c.blobs) used.add(k);
      let n = 0;
      for (const k of [...blobs.keys()]) if (!used.has(k)) { blobs.delete(k); n++; }
      return n;
    },
    async meta<T = unknown>(key: string) { return copy(meta.get(key)) as T | undefined; },
    async setMeta(key: string, value: unknown) { meta.set(key, copy(value)); },
    async estimate() { return { usage: used(), quota: store.quota }; },
  };
  return store;
}

// ============================================================
// 🗄 IndexedDB: the real one
// ============================================================

const DB = 'pocketforge-games';
const CARDS = 'cards', BODIES = 'bodies', BLOBS = 'blobs', META = 'meta';
/** (a phone that never answers -- an iPhone has been known to, waking up -- is taken as "not available") */
const OPEN_WAIT_MS = 6000;

/** The library's database, opened (or made, the first time). Fails with LibraryError('unavailable') where there's none. */
export async function openIdbStore(): Promise<LibraryStore> {
  if (typeof indexedDB === 'undefined' || !indexedDB) throw new LibraryError('unavailable', UNAVAILABLE_TEXT);
  const store = new IdbStore();
  await store.ready();
  return store;
}

class IdbStore implements LibraryStore {
  readonly kind = 'idb' as const;
  private conn: Promise<IDBDatabase> | null = null;

  ready() { return this.db().then(() => undefined); }

  private db(): Promise<IDBDatabase> {
    if (this.conn) return this.conn;
    const p = new Promise<IDBDatabase>((resolve, reject) => {
      let req: IDBOpenDBRequest;
      try { req = indexedDB.open(DB, 1); } catch (e) { reject(new LibraryError('unavailable', `${UNAVAILABLE_TEXT} (${(e as Error).message})`)); return; }
      const timer = setTimeout(() => reject(new LibraryError('unavailable', `${UNAVAILABLE_TEXT} (no answer)`)), OPEN_WAIT_MS);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains(CARDS)) d.createObjectStore(CARDS, { keyPath: 'id' });
        if (!d.objectStoreNames.contains(BODIES)) d.createObjectStore(BODIES);
        if (!d.objectStoreNames.contains(BLOBS)) d.createObjectStore(BLOBS, { keyPath: 'key' });
        if (!d.objectStoreNames.contains(META)) d.createObjectStore(META);
      };
      req.onsuccess = () => {
        clearTimeout(timer);
        const d = req.result;
        // (another tab opening a newer version, or the browser letting the connection go: open it again next time)
        d.onversionchange = () => { d.close(); this.conn = null; };
        (d as IDBDatabase & { onclose: (() => void) | null }).onclose = () => { this.conn = null; };
        resolve(d);
      };
      req.onerror = () => { clearTimeout(timer); reject(asLibraryError(req.error)); };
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
  private async tx<T>(stores: string[], mode: IDBTransactionMode, work: (t: IDBTransaction, out: { value?: T; error?: Error }) => void, retry = true): Promise<T> {
    let d: IDBDatabase;
    try { d = await this.db(); } catch (e) { throw asLibraryError(e); }
    try {
      return await new Promise<T>((resolve, reject) => {
        const out: { value?: T; error?: Error } = {};
        let t: IDBTransaction;
        try { t = d.transaction(stores, mode); } catch (e) { reject(e); return; }
        t.oncomplete = () => resolve(out.value as T);
        t.onabort = () => reject(out.error ?? t.error ?? new Error('The database stopped the change.'));
        t.onerror = () => { /* (onabort follows, with the reason) */ };
        try { work(t, out); } catch (e) { out.error = e as Error; try { t.abort(); } catch { /* already ended */ } }
      });
    } catch (e) {
      const name = (e as Error)?.name;
      // (the connection was closing, or lost: once more on a fresh one)
      if (retry && (name === 'InvalidStateError' || name === 'UnknownError' || name === 'TransactionInactiveError')) {
        this.conn = null;
        return this.tx(stores, mode, work, false);
      }
      throw asLibraryError(e);
    }
  }

  private get<T>(store: string, key: IDBValidKey): Promise<T | undefined> {
    return this.tx<T | undefined>([store], 'readonly', (t, out) => {
      const r = t.objectStore(store).get(key);
      r.onsuccess = () => { out.value = r.result as T | undefined; };
    });
  }

  cards() {
    return this.tx<GameCard[]>([CARDS], 'readonly', (t, out) => {
      const r = t.objectStore(CARDS).getAll();
      r.onsuccess = () => { out.value = (r.result as GameCard[]) ?? []; };
    });
  }
  card(id: string) { return this.get<GameCard>(CARDS, id); }
  body(id: string) { return this.get<KeptBody>(BODIES, id); }
  blob(key: string) { return this.get<KeptBlob>(BLOBS, key); }
  meta<T = unknown>(key: string) { return this.get<T>(META, key); }

  has(keys: string[]) {
    return this.tx<Set<string>>([BLOBS], 'readonly', (t, out) => {
      const found = new Set<string>();
      out.value = found;
      const s = t.objectStore(BLOBS);
      for (const k of new Set(keys)) { const r = s.count(k); r.onsuccess = () => { if (r.result) found.add(k); }; }
    });
  }

  write(w: StoreWrite) {
    return this.tx<void>([CARDS, BODIES, BLOBS, META], 'readwrite', (t, out) => {
      const blobs = t.objectStore(BLOBS);
      const need = [...new Set(w.need ?? [])];
      const missing: string[] = [];
      const go = () => {
        // (bytes it counted on were let go meanwhile: nothing is written, and the library writes them too)
        if (missing.length) { out.error = new MissingBlobs(missing); t.abort(); return; }
        for (const b of w.put ?? []) blobs.put(b);
        if (w.body) t.objectStore(BODIES).put(w.body, w.card.id);
        t.objectStore(CARDS).put(w.card);
        for (const [k, v] of Object.entries(w.meta ?? {})) t.objectStore(META).put(v, k);
      };
      if (!need.length) { go(); return; }
      let left = need.length;
      for (const k of need) {
        const r = blobs.count(k);
        r.onsuccess = () => { if (!r.result) missing.push(k); if (--left === 0) go(); };
      }
    });
  }

  drop(ids: string[]) {
    return this.tx<void>([CARDS, BODIES], 'readwrite', (t) => {
      for (const id of ids) { t.objectStore(CARDS).delete(id); t.objectStore(BODIES).delete(id); }
    });
  }

  sweep() {
    // (in one transaction with the cards, so a game kept meanwhile can't lose the bytes it has just counted on)
    return this.tx<number>([CARDS, BLOBS], 'readwrite', (t, out) => {
      out.value = 0;
      const used = new Set<string>();
      const all = t.objectStore(CARDS).getAll();
      all.onsuccess = () => {
        for (const c of (all.result as GameCard[]) ?? []) for (const k of c.blobs ?? []) used.add(k);
        const keys = t.objectStore(BLOBS).getAllKeys();
        keys.onsuccess = () => {
          for (const k of keys.result) if (!used.has(String(k))) { t.objectStore(BLOBS).delete(k); out.value = (out.value ?? 0) + 1; }
        };
      };
    });
  }

  setMeta(key: string, value: unknown) {
    return this.tx<void>([META], 'readwrite', (t) => { t.objectStore(META).put(value, key); });
  }

  async estimate() {
    try {
      const e = await navigator.storage?.estimate?.();
      return e && typeof e.quota === 'number' ? { usage: e.usage ?? 0, quota: e.quota } : null;
    } catch { return null; }
  }
}
