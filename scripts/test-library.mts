// scripts/test-library.mts
// ------------------------------------------------------------
// 📚 Tests for My Library (src/library/), without a browser:  npx tsx scripts/test-library.mts
//
// THE STORE'S RULES are run twice, the same tests each time:
//   • on the memory twin (memoryItems / memoryLibrary);
//   • THROUGH THE INDEXEDDB CODE ITSELF (store.ts IdbItems: its open, its upgrade, its transactions, its key runs, its
//     retry on a lost connection, its quota errors) against a stand-in IndexedDB written below (FakeIDB) -- an in-memory
//     database with the API the store uses: open with an upgrade, object stores with a keyPath, transactions that
//     commit all or nothing (after their requests, as a browser's do), getAll over a key range, get / put / delete,
//     values copied in and out, a quota, a connection that's lost once, and a database that can't be opened.
// Then: openLibrary (the database, or the memory twin where there's none), files (export → import into a fresh
// library gives the same things back; every part of the report; files that aren't ones), a Forge Pack's import (its
// parts kept from 'pack:<id>'), credentials left out (coming in, going out), where a mechanic is used across Your
// games (home/store.ts memoryStore) and the game open now, and the screen's words (screenParts.ts) without a DOM.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import type { Project } from '../src/types.ts';
import type { MechanicDef } from '../src/mechanics/types.ts';
import type { WorkflowDef } from '../src/workflows/types.ts';
import type { VocabPack } from '../src/words/types.ts';
import { checkPack } from '../src/words/index.ts';
import {
  ForgeLibrary, LibraryError, canonicalText, checkItem, contentHash, credentialName, groupVersions, isCommand, itemOf,
  keepProjectMechanics, kindOfData, memoryItems, memoryLibrary, openIdbItems, openLibrary, packItem, packParts,
  readLibraryText, scrubCredentials, secretText, sortItems, usesOfItem, whereUsed, whereUsedMany, mechanicItem,
  fileNameFor, allFileName, libraryFileText, packFileText,
  type ForgePack, type ImportReport, type LibraryFile, type LibraryItem, type UsedIn,
} from '../src/library/index.ts';
import {
  LIBRARY_TABS, cardWords, detailWords, itemsFor, keptWords, matches, packsKept, removeQuestion, reportWords, sourceWords,
  tabCounts, tabOf, usedWords,
} from '../src/library/screenParts.ts';
import { memoryStore } from '../src/home/store.ts';
import { Library as HomeLibrary, stampProject } from '../src/home/library.ts';

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => Promise<void> | void) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${((err as Error).stack ?? String(err)).split('\n').slice(0, 7).join('\n   ')}`); }
}

// ============================================================
// 🗄 A stand-in IndexedDB: what store.ts uses of it, in memory
// ============================================================
type Rec = Record<string, unknown>;
interface FakeStoreData { keyPath: string; data: Map<string, unknown> }
interface FakeDbData { version: number; stores: Map<string, FakeStoreData> }
const later = (fn: () => void) => setTimeout(fn, 0);
const domError = (name: string, message = name) => new DOMException(message, name);

class FakeKeyRange {
  constructor(readonly lower: string, readonly upper: string) {}
  static bound(lower: string, upper: string) { return new FakeKeyRange(lower, upper); }
  includes(k: string) { return k >= this.lower && k <= this.upper; }
}

class FakeRequest<T = unknown> {
  result: T | undefined;
  error: DOMException | null = null;
  onsuccess: (() => void) | null = null;
  onerror: (() => void) | null = null;
}
class FakeOpenRequest extends FakeRequest<FakeConn> {
  onupgradeneeded: (() => void) | null = null;
  onblocked: (() => void) | null = null;
}

class FakeIDB {
  dbs = new Map<string, FakeDbData>();
  /** characters each database may hold (its values as JSON) */
  quota = new Map<string, number>();
  /** readwrite transactions committed, by database */
  commits = new Map<string, number>();
  /** the next open fails (private browsing) */
  failOpen = false;
  /** the next transaction() throws InvalidStateError (the connection closing as the phone put the app away) */
  breakNext = false;
  opens = 0;
  factory = {
    open: (name: string, version: number) => {
      const req = new FakeOpenRequest();
      this.opens++;
      later(() => {
        if (this.failOpen) { req.error = domError('UnknownError', 'The operation failed for reasons unrelated to the database itself.'); req.onerror?.(); return; }
        let db = this.dbs.get(name);
        const upgrade = !db || db.version < version;
        if (!db) { db = { version, stores: new Map() }; this.dbs.set(name, db); }
        const conn = new FakeConn(this, name, db);
        req.result = conn;
        if (upgrade) { db.version = version; conn.upgrading = true; req.onupgradeneeded?.(); conn.upgrading = false; }
        req.onsuccess?.();
      });
      return req;
    },
  };
  size(name: string) {
    let n = 0;
    for (const s of this.dbs.get(name)?.stores.values() ?? []) for (const v of s.data.values()) n += JSON.stringify(v).length;
    return n;
  }
}

class FakeConn {
  upgrading = false;
  closed = false;
  onversionchange: (() => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(readonly idb: FakeIDB, readonly name: string, readonly db: FakeDbData) {}
  get objectStoreNames() { return { contains: (n: string) => this.db.stores.has(n) }; }
  createObjectStore(n: string, opts: { keyPath: string }) {
    if (!this.upgrading) throw domError('InvalidStateError');
    this.db.stores.set(n, { keyPath: opts.keyPath, data: new Map() });
  }
  transaction(names: string[], mode: 'readonly' | 'readwrite') {
    if (this.idb.breakNext) { this.idb.breakNext = false; throw domError('InvalidStateError', 'The database connection is closing.'); }
    if (this.closed) throw domError('InvalidStateError');
    for (const n of names) if (!this.db.stores.has(n)) throw domError('NotFoundError');
    return new FakeTx(this, mode);
  }
  close() { this.closed = true; }
}

class FakeTx {
  oncomplete: (() => void) | null = null;
  onabort: (() => void) | null = null;
  onerror: (() => void) | null = null;
  error: DOMException | null = null;
  private queue: (() => void)[] = [];
  private writes: { store: string; op: 'put' | 'delete'; key: string; value?: unknown }[] = [];
  private done = false;
  private scheduled = false;
  constructor(readonly conn: FakeConn, readonly mode: 'readonly' | 'readwrite') { this.schedule(); }
  objectStore(name: string) { return new FakeObjectStore(this, name); }
  abort() {
    if (this.done) throw domError('InvalidStateError');
    this.done = true;
    this.writes = [];
    later(() => this.onabort?.());
  }
  /** a request: run after the code that made it, in order */
  request<T>(run: () => T): FakeRequest<T> {
    if (this.done) throw domError('TransactionInactiveError');
    const req = new FakeRequest<T>();
    this.queue.push(() => { req.result = run(); req.onsuccess?.(); });
    this.schedule();
    return req;
  }
  write(store: string, op: 'put' | 'delete', key: string, value?: unknown) {
    if (this.mode !== 'readwrite') throw domError('ReadOnlyError');
    this.writes.push({ store, op, key, value: value === undefined ? undefined : structuredClone(value) });
  }
  /** what a read sees: what's committed, and this transaction's own writes over it */
  view(store: string): Map<string, unknown> {
    const m = new Map(this.conn.db.stores.get(store)!.data);
    for (const w of this.writes) if (w.store === store) { if (w.op === 'put') m.set(w.key, w.value); else m.delete(w.key); }
    return m;
  }
  private schedule() {
    if (this.scheduled) return;
    this.scheduled = true;
    later(() => { this.scheduled = false; this.step(); });
  }
  private step() {
    if (this.done) return;
    while (this.queue.length) { this.queue.shift()!(); if (this.done) return; }
    // nothing more asked: it commits -- all of it, or (over the quota) none of it
    this.done = true;
    if (this.mode === 'readwrite' && this.writes.length) {
      const idb = this.conn.idb, name = this.conn.name;
      const stores = this.conn.db.stores;
      const after = new Map<string, Map<string, unknown>>();
      for (const [n] of stores) after.set(n, this.view(n));
      let size = 0;
      for (const m of after.values()) for (const v of m.values()) size += JSON.stringify(v).length;
      if (size > (idb.quota.get(name) ?? Infinity)) {
        this.error = domError('QuotaExceededError', 'The quota has been exceeded.');
        this.writes = [];
        this.onerror?.();
        this.onabort?.();
        return;
      }
      for (const [n, m] of after) stores.get(n)!.data = m;
      idb.commits.set(name, (idb.commits.get(name) ?? 0) + 1);
    }
    this.oncomplete?.();
  }
}

class FakeObjectStore {
  constructor(readonly tx: FakeTx, readonly name: string) {}
  private get keyPath() { return this.tx.conn.db.stores.get(this.name)!.keyPath; }
  get(key: string) { return this.tx.request(() => structuredClone(this.tx.view(this.name).get(key))); }
  getAll(range?: FakeKeyRange) {
    return this.tx.request(() => [...this.tx.view(this.name).entries()]
      .filter(([k]) => !range || range.includes(k))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, v]) => structuredClone(v)));
  }
  put(value: Rec) {
    const key = value[this.keyPath];
    if (typeof key !== 'string') throw domError('DataError');
    this.tx.write(this.name, 'put', key, value);
    return this.tx.request(() => key);
  }
  delete(key: string) {
    this.tx.write(this.name, 'delete', key);
    return this.tx.request(() => undefined);
  }
}

const fake = new FakeIDB();
const g = globalThis as Record<string, unknown>;
function installFakeIDB() { g.indexedDB = fake.factory; g.IDBKeyRange = FakeKeyRange; }
function removeFakeIDB() { delete g.indexedDB; delete g.IDBKeyRange; }

// ============================================================
// Things to keep
// ============================================================
function heal(version = 1, amount = 5): MechanicDef {
  return {
    id: 'mine.heal', name: 'Heal over time', icon: '💚', version, what: 'Heals a little every few seconds while it’s hurt.',
    words: 'health regen regenerate', source: 'mine', savedAt: 1_700_000_000_000,
    params: [
      { key: 'amount', label: 'How much', kind: 'number', default: amount },
      { key: 'every', label: 'Every (seconds)', kind: 'number', default: 2 },
    ],
    makes: {
      events: [{ type: 'timer', param: '{every}', actions: [{ block: 'addVar', args: { name: 'hp', of: 'self', amount: '{amount}' } }] }],
      vars: [{ name: 'hp', value: 10 }],
    },
  };
}
const shoot: MechanicDef = {
  id: 'pf.shoot', name: 'Shoot at the nearest', icon: '🔫', version: 1, what: 'Fires at the nearest enemy.', source: 'mine',
  params: [{ key: 'target', label: 'Enemy', kind: 'node', default: 'Spider' }],
  makes: { events: [{ type: 'step', actions: [{ block: 'addScore', args: { amount: 1 } }] }] },
};
const healCommand: MechanicDef = {
  id: 'mine.healme', name: 'Heal me', icon: '', version: 1, what: 'Say “heal 5”.', source: 'mine',
  params: [{ key: 'amount', label: 'Amount', kind: 'number', default: 1 }],
  makes: { events: [{ type: 'step', actions: [{ block: 'addVar', args: { name: 'hp', of: 'self', amount: '{amount}' } }] }] },
  command: { phrases: ['heal [me] {amount}', 'regen {amount}'] },
};
const controls: WorkflowDef = {
  id: 'pf.player-controls', name: 'Player controls', icon: '🕹', version: 1, what: 'Walk with a joystick.', words: 'move walk controls joystick',
  steps: [{ id: 'player', ask: 'Which node is the player?', kind: 'node', must: true }, { id: 'speed', ask: 'How fast?', kind: 'number', default: 4 }],
  makes: [{ kind: 'mechanic', mechanic: 'mine.heal', node: '{player}', params: {} }],
};
const PIRATE: VocabPack = {
  id: 'pirate', name: 'Pirate talk', icon: '🏴‍☠️', version: 1, what: 'Say it like a pirate.',
  synonyms: [['score', 'booty', 'treasure']],
  entries: [{
    id: 'pirate/block/addScore/1',
    target: { kind: 'block', id: 'addScore' },
    phrases: ['(grab|plunder) {amount} [doubloons]'],
    slots: { amount: { role: 'number' } },
    tests: [{ say: 'plunder 5 doubloons', make: { kind: 'block', id: 'addScore', args: { amount: 5 } } }],
  }],
};
const PACK: ForgePack = {
  id: 'pf.basics', name: 'Platformer basics', icon: '🏃', version: 1, what: 'Run, jump, heal.', by: 'PocketForge',
  mechanics: [heal(1), shoot, healCommand], workflows: [controls], words: [PIRATE],
};
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));

function clock(start = 1_750_000_000_000) {
  let t = start;
  return { now: () => t, step: (ms: number) => { t += ms; } };
}

// ============================================================
// 1. The store's rules -- on the memory twin, and through the IndexedDB code
// ============================================================
interface Made { lib: ForgeLibrary; writes: () => number; step: (ms: number) => void }
let dbN = 0;
const makers: [string, (opts?: { quota?: number }) => Promise<Made>][] = [
  ['memory', async (opts = {}) => {
    const c = clock();
    const store = memoryItems({ quota: opts.quota });
    return { lib: new ForgeLibrary(store, { now: c.now }), writes: () => store.writes, step: c.step };
  }],
  ['indexeddb', async (opts = {}) => {
    installFakeIDB();
    const c = clock();
    const name = `test-library-${++dbN}`;
    if (opts.quota !== undefined) fake.quota.set(name, opts.quota);
    const store = await openIdbItems(name);
    assert.equal(store.kind, 'idb');
    return { lib: new ForgeLibrary(store, { now: c.now }), writes: () => fake.commits.get(name) ?? 0, step: c.step };
  }],
];

for (const [label, make] of makers) {
  await test(`${label}: put — new, then the same content again is 'same' and nothing is written`, async () => {
    const { lib, writes } = await make();
    const a = await lib.put('mechanic', heal(1), 'mine');
    assert.equal(a.was, 'new');
    assert.equal(a.item.id, 'mine.heal');
    assert.equal(a.item.version, 1);
    assert.equal(a.item.name, 'Heal over time');
    assert.equal(a.item.icon, '💚');
    assert.equal(a.item.source, 'mine');
    assert.match(a.item.hash, /^[0-9a-z]+\.[0-9a-z]{14}$/);
    const w = writes();
    // the same content, its keys in another order, saved at another time, from somewhere else: still the same
    const again = copy(heal(1));
    again.savedAt = 1_800_000_000_000;
    const reordered = Object.fromEntries(Object.entries(again).reverse()) as unknown as MechanicDef;
    const b = await lib.put('mechanic', reordered, 'pack:pf.basics');
    assert.equal(b.was, 'same');
    assert.equal(writes(), w, 'nothing written');
    assert.equal(b.item.source, 'mine', 'kept once, as it was first kept');
    assert.equal((await lib.list()).length, 1);
  });

  await test(`${label}: put — a newer version keeps the older; an older one is kept beside; the same version changed replaces it`, async () => {
    const { lib, step } = await make();
    await lib.put('mechanic', heal(2), 'mine');
    step(1000);
    const newer = await lib.put('mechanic', heal(3), 'mine');
    assert.equal(newer.was, 'newer');
    const older = await lib.put('mechanic', heal(1), 'mine');
    assert.equal(older.was, 'older');
    assert.deepEqual((await lib.versions('mechanic', 'mine.heal')).map((i) => i.version), [3, 2, 1]);
    step(1000);
    const changed = await lib.put('mechanic', heal(2, 99), 'mine');
    assert.equal(changed.was, 'changed');
    const v2 = await lib.get('mechanic', 'mine.heal', 2);
    assert.equal((v2!.data as MechanicDef).params[0].default, 99, 'kept as the newer save');
    assert.equal(v2!.savedAt, changed.item.savedAt);
    assert.equal((await lib.versions('mechanic', 'mine.heal')).length, 3, 'still three versions');
    assert.equal((await lib.get('mechanic', 'mine.heal'))!.version, 3, 'get: the newest');
    assert.equal(await lib.get('mechanic', 'mine.heal', 7), null);
    assert.equal(await lib.get('mechanic', 'nope'), null);
  });

  await test(`${label}: put — yours is never replaced from somewhere else (a pack, PocketForge's own, a game)`, async () => {
    const { lib } = await make();
    await lib.put('mechanic', heal(2, 5), 'mine');
    for (const from of ['pack:pf.basics', 'official', 'project:Racer']) {
      await assert.rejects(lib.put('mechanic', heal(2, 50), from), (e: LibraryError) => e.kind === 'broken' && /kept here as yours/.test(e.message), from);
    }
    assert.equal((await lib.put('mechanic', heal(2, 5), 'official')).was, 'same', 'the same content is fine');
    assert.equal((await lib.put('mechanic', heal(3, 50), 'pack:pf.basics')).was, 'newer', 'a newer version keeps both');
    assert.equal(((await lib.get('mechanic', 'mine.heal', 2))!.data as MechanicDef).params[0].default, 5, 'yours as it was');
    // a pack's own thing can be saved over (your own save of it), and a pack's newer save of its own
    await lib.put('mechanic', shoot, 'pack:pf.basics');
    assert.equal((await lib.put('mechanic', { ...shoot, what: 'Updated by the pack' }, 'pack:pf.basics')).was, 'changed');
    const mine = await lib.put('mechanic', { ...shoot, what: 'Changed by me' }, 'mine');
    assert.equal(mine.was, 'changed');
    assert.equal(mine.item.source, 'mine');
  });

  await test(`${label}: list — by name, each thing's versions newest first; of one kind`, async () => {
    const { lib } = await make();
    await lib.put('mechanic', shoot, 'mine');
    await lib.put('mechanic', heal(1), 'mine');
    await lib.put('mechanic', heal(2), 'mine');
    await lib.put('workflow', controls, 'mine');
    await lib.put('words', PIRATE, 'mine');
    await lib.put('mechanic', { ...heal(3), name: 'zz Heal renamed' }, 'mine');
    const all = await lib.list();
    assert.deepEqual(all.map((i) => `${i.name} v${i.version}`), [
      'Pirate talk v1', 'Player controls v1', 'Shoot at the nearest v1',
      'zz Heal renamed v3', 'Heal over time v2', 'Heal over time v1', // (a thing sorts by its newest version's name)
    ]);
    assert.deepEqual((await lib.list('mechanic')).map((i) => i.version), [1, 3, 2, 1]);
    assert.deepEqual((await lib.list('words')).map((i) => i.id), ['pirate']);
    assert.deepEqual(await lib.list('pack'), []);
    // the newest of each: what a list of things to use shows (never two versions of one)
    assert.deepEqual((await lib.newest()).map((i) => `${i.id} v${i.version}`), ['pirate v1', 'pf.player-controls v1', 'pf.shoot v1', 'mine.heal v3']);
    assert.deepEqual((await lib.newest('mechanic')).map((i) => i.version), [1, 3]);
  });

  await test(`${label}: remove — one version, or all of them; nothing kept: nothing happens`, async () => {
    const { lib, writes } = await make();
    for (const v of [1, 2, 3]) await lib.put('mechanic', heal(v), 'mine');
    await lib.put('mechanic', shoot, 'mine');
    await lib.remove('mechanic', 'mine.heal', 2);
    assert.deepEqual((await lib.versions('mechanic', 'mine.heal')).map((i) => i.version), [3, 1]);
    const w = writes();
    await lib.remove('mechanic', 'mine.heal', 9);
    await lib.remove('workflow', 'mine.heal');
    assert.equal(writes(), w, 'nothing to let go: nothing written');
    await lib.remove('mechanic', 'mine.heal');
    assert.deepEqual((await lib.list()).map((i) => i.id), ['pf.shoot'], 'the other thing stays');
  });

  await test(`${label}: put — what can't be kept is refused in words (a broken mechanic, a pack that fails checkPack)`, async () => {
    const { lib } = await make();
    await assert.rejects(lib.put('mechanic', { ...heal(1), version: 0 }, 'mine'), (e: LibraryError) => e instanceof LibraryError && e.kind === 'broken' && /version/.test(e.message));
    await assert.rejects(lib.put('mechanic', { ...heal(1), params: undefined } as unknown as MechanicDef, 'mine'), /params/);
    await assert.rejects(lib.put('mechanic', { ...heal(1), id: 'bad\u0000id' }, 'mine'), /id/);
    const badWords = copy(PIRATE);
    badWords.entries[0].target = { kind: 'block', id: 'noSuchBlock' };
    await assert.rejects(lib.put('words', badWords, 'mine'), (e: Error) => /noSuchBlock/.test(e.message) && /Pirate talk/.test(e.message));
    await assert.rejects(lib.put('mystery' as never, heal(1), 'mine'), /kind/);
    assert.equal((await lib.list()).length, 0, 'nothing kept');
  });

  await test(`${label}: put — fields that look like credentials are left out, and said`, async () => {
    const { lib } = await make();
    const leaky = { ...heal(1), apiKey: 'abc', makes: { events: [{ type: 'step', actions: [{ block: 'addScore', args: { amount: 1, note: 's' + 'k-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAA' } }] }] } };
    const r = await lib.put('mechanic', leaky as unknown as MechanicDef, 'mine');
    assert.deepEqual(r.dropped?.sort(), ['apiKey', 'makes.events[0].actions[0].args.note']);
    const kept = JSON.stringify((await lib.get('mechanic', 'mine.heal'))!.data);
    assert.ok(!kept.includes('apiKey') && !kept.includes('sk-ant'), 'not kept');
    assert.ok(kept.includes('"key":"amount"'), 'a parameter’s key stays');
    assert.equal((await lib.put('mechanic', heal(2), 'mine')).dropped, undefined, 'nothing like one: nothing said');
  });

  await test(`${label}: values are copied in and out (changing what was given or got changes nothing kept)`, async () => {
    const { lib } = await make();
    const def = heal(1);
    const r = await lib.put('mechanic', def, 'mine');
    def.name = 'Changed outside';
    (r.item.data as MechanicDef).name = 'Changed too';
    const got = await lib.get('mechanic', 'mine.heal');
    (got!.data as MechanicDef).params.length = 0;
    const again = await lib.get('mechanic', 'mine.heal');
    assert.equal(again!.name, 'Heal over time');
    assert.equal((again!.data as MechanicDef).name, 'Heal over time');
    assert.equal((again!.data as MechanicDef).params.length, 2);
    assert.equal((again as unknown as { key?: string }).key, undefined, 'the store’s key isn’t on an item');
  });

  await test(`${label}: one change at a time — the same thing put twice at once is kept once`, async () => {
    const { lib, writes } = await make();
    const w = writes();
    const [a, b] = await Promise.all([lib.put('mechanic', heal(1), 'mine'), lib.put('mechanic', heal(1), 'mine')]);
    assert.deepEqual([a.was, b.was], ['new', 'same']);
    assert.equal(writes() - w, 1);
  });

  await test(`${label}: a full device — refused plainly, and nothing of an import is half kept`, async () => {
    const { lib } = await make({ quota: 6000 });
    await lib.put('mechanic', shoot, 'mine');
    await assert.rejects(lib.put('words', { ...PIRATE, what: 'x'.repeat(8000) }, 'mine'), (e: LibraryError) => e instanceof LibraryError && e.kind === 'full' && /no room/.test(e.message));
    const before = await lib.list();
    const file = libraryFileText([itemOf('mechanic', heal(1), 'mine'), itemOf('words', { ...PIRATE, what: 'y'.repeat(8000) }, 'mine')]);
    await assert.rejects(lib.importText(file), (e: LibraryError) => e.kind === 'full');
    assert.deepEqual(await lib.list(), before, 'none of it kept (not even the small one)');
  });

  await test(`${label}: import never overwrites — the same version with other content is left out, and said`, async () => {
    const { lib } = await make();
    await lib.put('mechanic', heal(2, 5), 'mine');
    const file = libraryFileText([itemOf('mechanic', heal(2, 50), 'mine'), itemOf('mechanic', heal(3, 7), 'mine'), itemOf('mechanic', heal(1, 1), 'mine')]);
    const r = await lib.importText(file);
    assert.equal(r.newer.length, 1);
    assert.equal(r.older.length, 1);
    assert.equal(r.problems.length, 1);
    assert.match(r.problems[0], /Heal over time.*v2.*kept here already.*kept as it was/);
    assert.equal(((await lib.get('mechanic', 'mine.heal', 2))!.data as MechanicDef).params[0].default, 5, 'mine as it was');
  });
}

await test('indexeddb: a connection lost under a transaction (the phone put the app away) is opened again, and the work done', async () => {
  installFakeIDB();
  const store = await openIdbItems('test-library-lost');
  const lib = new ForgeLibrary(store);
  await lib.put('mechanic', shoot, 'mine');
  const opens = fake.opens;
  fake.breakNext = true;
  assert.equal((await lib.put('mechanic', heal(1), 'mine')).was, 'new');
  assert.equal(fake.opens, opens + 1, 'opened again once');
  assert.equal((await lib.list()).length, 2);
});

await test('indexeddb: kept on the device — a library opened again later finds it all', async () => {
  installFakeIDB();
  const a = new ForgeLibrary(await openIdbItems('test-library-again'));
  await a.put('mechanic', heal(1), 'mine');
  await a.put('pack', PACK, 'pack:pf.basics');
  const b = new ForgeLibrary(await openIdbItems('test-library-again'));
  assert.deepEqual((await b.list()).map((i) => `${i.kind}:${i.id}`), ['mechanic:mine.heal', 'pack:pf.basics']);
  assert.equal(b.lasting, true);
});

// ============================================================
// 2. openLibrary: the database, or the memory twin
// ============================================================
await test('openLibrary: nothing opened until asked; then the database (lasting), the same one each time', async () => {
  installFakeIDB();
  const opens = fake.opens;
  await import('../src/library/index.ts');
  assert.equal(fake.opens, opens, 'importing opens nothing');
  const a = openLibrary();
  const b = openLibrary();
  assert.equal(a, b, 'the same one');
  const lib = await a;
  assert.equal(lib.lasting, true);
  assert.equal(fake.opens, opens + 1);
  assert.ok(fake.dbs.has('pocketforge-forge-library'), 'its own database');
});

await test('openLibrary: no database (private browsing, website data off) — the memory twin, not lasting, saying why', async () => {
  removeFakeIDB();
  const none = await openLibrary({ fresh: true });
  assert.equal(none.lasting, false);
  assert.match(none.why ?? '', /private browsing/);
  assert.equal((await none.put('mechanic', heal(1), 'mine')).was, 'new', 'it still works until the page closes');
  installFakeIDB();
  fake.failOpen = true;
  const failed = await openLibrary({ fresh: true, dbName: 'test-library-fails' });
  fake.failOpen = false;
  assert.equal(failed.lasting, false);
  assert.ok(failed.why);
  const mem = memoryLibrary();
  assert.equal(mem.lasting, false);
});

// ============================================================
// 3. Files: export → import, the report, files that aren't ones
// ============================================================
async function filled(): Promise<ForgeLibrary> {
  const c = clock();
  const lib = memoryLibrary({ now: c.now });
  await lib.put('mechanic', heal(1), 'mine');
  c.step(1000);
  await lib.put('mechanic', heal(2), 'mine');
  await lib.put('mechanic', healCommand, 'mine');
  await lib.put('workflow', controls, 'official');
  await lib.put('words', PIRATE, 'mine');
  await lib.importText(packFileText(PACK));
  await lib.put('mechanic', { ...shoot, id: 'project.thing', name: 'From a game' }, 'project:Bug Catcher');
  return lib;
}
const sansSaved = (items: LibraryItem[]) => items.map(({ savedAt: _s, ...rest }) => rest);

await test('files: export all → import into a fresh library gives the very same things back', async () => {
  const a = await filled();
  const items = await a.list();
  const text = a.exportItems(items);
  const file = JSON.parse(text) as LibraryFile;
  assert.equal(file.format, 'pocketforge-library');
  assert.equal(file.version, 1);
  assert.equal(typeof file.exportedAt, 'number');
  assert.equal(file.items.length, items.length);
  assert.ok(file.items.every((i) => !('savedAt' in i) && !('key' in i)), 'no savedAt, no store key');
  const b = memoryLibrary();
  const r = await b.importText(text);
  assert.deepEqual(r.problems, []);
  assert.equal(r.same.length, 0);
  assert.equal(r.added.length + r.newer.length + r.older.length, items.length);
  assert.deepEqual(sansSaved(await b.list()), sansSaved(items));
  // and again: everything already there
  const again = await b.importText(text);
  assert.equal(again.same.length, items.length);
  assert.equal(again.added.length + again.newer.length + again.older.length, 0);
});

await test('files: the report — added, same, newer, older and problems, each said', async () => {
  const lib = memoryLibrary();
  await lib.put('mechanic', heal(2), 'mine');
  await lib.put('mechanic', shoot, 'mine');
  const text = JSON.stringify({
    format: 'pocketforge-library', version: 1, exportedAt: 1,
    items: [
      itemOf('mechanic', heal(3), 'mine'), // newer
      itemOf('mechanic', heal(1), 'mine'), // older
      itemOf('mechanic', shoot, 'mine'), // same
      itemOf('workflow', controls, 'pack:pf.basics'), // added
      { kind: 'mechanic', data: { ...shoot, id: 'mine.broken', params: 'none' } }, // fails its checks
      { kind: 'spaceship', data: { id: 'x' } }, // not a kind
      'just words', // not a thing
      itemOf('words', { ...PIRATE, id: 'Bad Id' }, 'mine'), // fails checkPack
    ],
  });
  const r: ImportReport = await lib.importText(text);
  assert.deepEqual(r.newer.map((i) => i.version), [3]);
  assert.deepEqual(r.older.map((i) => i.version), [1]);
  assert.deepEqual(r.same.map((i) => i.id), ['pf.shoot']);
  assert.deepEqual(r.added.map((i) => i.id), ['pf.player-controls']);
  assert.equal(r.added[0].source, 'pack:pf.basics', 'where it came from, as the file says');
  assert.equal(r.problems.length, 4, r.problems.join('\n'));
  assert.ok(r.problems.some((p) => /Thing 6 .*“spaceship”/.test(p)));
  assert.ok(r.problems.some((p) => /Thing 7 /.test(p)));
  assert.ok(r.problems.some((p) => /Shoot at the nearest.*wasn’t taken.*params/.test(p)));
  assert.ok(r.problems.some((p) => /Pirate talk.*wasn’t taken.*lower-case/.test(p)));
  assert.deepEqual((await lib.versions('mechanic', 'mine.heal')).map((i) => i.version), [3, 2, 1]);
});

await test('files: what isn’t a library file is said plainly (and nothing comes in)', async () => {
  const lib = memoryLibrary();
  for (const [text, words] of [
    ['', /empty/], ['   ', /empty/], ['{"oops"', /isn’t JSON/], ['[1,2,3]', /isn’t a library file/], ['"hello"', /isn’t a library file/],
    ['{"format":"something-else","items":[]}', /isn’t a library file/], ['{"name":"no idea"}', /isn’t a library file/],
    ['{"format":"pocketforge-library","version":1,"items":[]}', /nothing in it/],
  ] as const) {
    const r = await lib.importText(text);
    assert.equal(r.added.length + r.same.length + r.newer.length + r.older.length, 0, text);
    assert.equal(r.problems.length, 1, text);
    assert.match(r.problems[0], words, text);
  }
  assert.equal((await lib.list()).length, 0);
  // a newer PocketForge's file: what can be read comes in, and that's said
  const r = await lib.importText(JSON.stringify({ format: 'pocketforge-library', version: 2, exportedAt: 1, items: [itemOf('mechanic', shoot, 'mine')] }));
  assert.equal(r.added.length, 1);
  assert.match(r.problems[0], /newer PocketForge/);
  // a file with a BOM, as some apps save them
  const bom = await memoryLibrary().importText('\uFEFF' + libraryFileText([itemOf('mechanic', shoot, 'mine')]));
  assert.equal(bom.added.length, 1);
});

await test('files: the same thing twice in a file is one; two different things with one id and version — the first, and said', async () => {
  const read = readLibraryText(libraryFileText([itemOf('mechanic', heal(1), 'mine'), itemOf('mechanic', heal(1), 'mine'), itemOf('mechanic', heal(1, 77), 'mine')]));
  assert.equal(read.entries.length, 1);
  assert.equal((read.entries[0].data as MechanicDef).params[0].default, 5);
  assert.equal(read.problems.length, 1);
  assert.match(read.problems[0], /twice, different each time/);
});

await test('files: one thing’s own JSON, and a game’s project (its mechanics, from the game), come in too', async () => {
  const lib = memoryLibrary();
  const one = await lib.importText(JSON.stringify(heal(4)));
  assert.equal(one.added[0].version, 4);
  assert.equal(one.added[0].source, 'mine');
  const wf = await lib.importText(JSON.stringify(controls));
  assert.equal(wf.added[0].kind, 'workflow');
  const words = await lib.importText(JSON.stringify(PIRATE));
  assert.equal(words.added[0].kind, 'words');
  const game = { format: 'pocketforge', version: 1, name: 'Bug Catcher', settings: {}, objects: [], assets: [], mechanics: [shoot] };
  const fromGame = await lib.importText(JSON.stringify(game));
  assert.equal(fromGame.added[0].source, 'project:Bug Catcher');
  assert.equal((fromGame.added[0].data as MechanicDef).source, 'project', 'the mechanic says it came with a project');
  const empty = await lib.importText(JSON.stringify({ ...game, mechanics: [] }));
  assert.match(empty.problems[0], /a game .*no mechanics/);
});

await test('files: names — a thing’s file and everything’s', () => {
  assert.equal(fileNameFor('Heal over time v2'), 'Heal-over-time-v2.pfpack.json');
  assert.equal(fileNameFor('🏴‍☠️ Pirate / talk!'), 'Pirate-talk.pfpack.json');
  assert.equal(fileNameFor('Élan vital'), 'Élan-vital.pfpack.json');
  assert.equal(fileNameFor('💥💥'), 'My-Library.pfpack.json');
  assert.equal(allFileName(new Date(2026, 11, 1, 9, 30).getTime()), 'My-Library-2026-12-01.pfpack.json');
});

// ============================================================
// 4. A Forge Pack
// ============================================================
await test('pack: a Forge Pack’s own JSON — the pack kept, and each of its parts as a thing of its own from pack:<id>', async () => {
  const lib = memoryLibrary();
  const r = await lib.importText(packFileText(PACK));
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.added.map((i) => `${i.kind}:${i.id}`), [
    'pack:pf.basics', 'mechanic:mine.heal', 'mechanic:pf.shoot', 'mechanic:mine.healme', 'workflow:pf.player-controls', 'words:pirate',
  ]);
  assert.ok(r.added.every((i) => i.source === 'pack:pf.basics'));
  assert.equal(((await lib.get('mechanic', 'pf.shoot'))!.data as MechanicDef).source, 'pack:pf.basics', 'the mechanic says where it came from');
  assert.deepEqual(((await lib.get('pack', 'pf.basics'))!.data as ForgePack).mechanics!.map((m) => m.id), ['mine.heal', 'pf.shoot', 'mine.healme'], 'the pack whole');
  const again = await lib.importText(packFileText(PACK));
  assert.equal(again.same.length, 6, 'imported again: all there');
  assert.equal(again.added.length, 0);
  // a newer pack, with a newer part
  const v2: ForgePack = { ...PACK, version: 2, mechanics: [heal(2), shoot, healCommand] };
  const up = await lib.importText(packFileText(v2));
  assert.deepEqual(up.newer.map((i) => `${i.kind}:${i.id} v${i.version}`), ['pack:pf.basics v2', 'mechanic:mine.heal v2']);
  assert.equal(up.same.length, 4);
});

await test('pack: a part that fails its checks is said, the rest still comes in; what it needs and isn’t here is said', async () => {
  const lib = memoryLibrary();
  const broken: ForgePack = {
    ...PACK, id: 'mine.mix', name: 'Mix', needs: [{ id: 'pf.core', version: 2 }],
    mechanics: [shoot, { ...heal(1), makes: undefined } as unknown as MechanicDef], words: [], workflows: [],
  };
  const r = await lib.importText(packFileText(broken));
  assert.deepEqual(r.added.map((i) => i.id), ['mine.mix', 'pf.shoot']);
  assert.equal(r.problems.length, 2, r.problems.join('\n'));
  assert.ok(r.problems.some((p) => /Heal over time.*wasn’t taken.*makes/.test(p)));
  assert.ok(r.problems.some((p) => /needs the pack “pf.core” v2/.test(p)));
  // with what it needs here, nothing's said
  await lib.importText(packFileText({ id: 'pf.core', name: 'Core', icon: '⚙️', version: 3, what: '', by: 'PocketForge' }));
  const again = await lib.importText(packFileText({ ...broken, version: 2 }));
  assert.ok(!again.problems.some((p) => /needs/.test(p)));
});

await test('pack: its parts, and a pack’s item', () => {
  const parts = packParts(PACK);
  assert.deepEqual(parts.map((p) => p.kind), ['mechanic', 'mechanic', 'mechanic', 'workflow', 'words']);
  const it = packItem(PACK);
  assert.equal(it.source, 'pack:pf.basics');
  assert.equal(it.kind, 'pack');
  assert.deepEqual(checkItem('pack', PACK), []);
  assert.deepEqual(checkItem('pack', { ...PACK, mechanics: 'all of them' }), ['its mechanics aren’t a list']);
});

// ============================================================
// 5. Credentials never travel
// ============================================================
await test('credentials: names like one are left out at any depth; a parameter’s key and a keyboard key stay', () => {
  for (const n of ['apiKey', 'api_key', 'API_KEY', 'OPENAI_API_KEY', 'x-api-key', 'APIKey', 'clientSecret', 'client_secret', 'secret', 'password', 'passwd',
    'userPassword', 'accessToken', 'refresh_token', 'token', 'authToken', 'authorization', 'Authorization', 'privateKey', 'private_key', 'credentials',
    'openaiKey', 'anthropicKey', 'ANTHROPIC_KEY', 'githubKey', 'bearer', 'auth']) {
    assert.equal(credentialName(n), true, n);
  }
  for (const n of ['key', 'keys', 'Key', 'keyPath', 'shapeKey', 'pictureKey', 'keyRelease', 'keyHold', 'keyword', 'keywords', 'hotkey', 'monkey', 'tokens',
    'name', 'amount', 'phrases', 'author', 'path', 'passes', 'secretary_x'.slice(0, 0) || 'what']) {
    assert.equal(credentialName(n), false, n);
  }
  const x = {
    name: 'ok', params: [{ key: 'amount', label: 'Amount' }], args: { key: 'space' },
    deep: { list: [{ settings: { apiKey: 'abc', speed: 3 } }], token: 5 },
    phrases: ['heal {amount}', 's' + 'k-proj-ABCDEFGHIJKLMNOPQRSTUVWX1234'],
    note: 'Bearer abcdefghijklmnopqrstuvwxyz0123', key: 's' + 'k-ant-api03-ZZZZZZZZZZZZZZZZZZZZ',
  };
  const before = JSON.stringify(x);
  const { clean, dropped } = scrubCredentials(x);
  assert.equal(JSON.stringify(x), before, 'what was given is not changed');
  assert.deepEqual(dropped.sort(), ['deep.list[0].settings.apiKey', 'deep.token', 'key', 'note', 'phrases[1]']);
  assert.deepEqual(clean, { name: 'ok', params: [{ key: 'amount', label: 'Amount' }], args: { key: 'space' }, deep: { list: [{ settings: { speed: 3 } }] }, phrases: ['heal {amount}', ''] });
  const fine = { a: [1, { b: 'c' }] };
  assert.equal(scrubCredentials(fine).clean, fine, 'nothing like one: the very same object');
});

await test('credentials: the shapes of keys’ own text are caught; ordinary words and code aren’t', () => {
  for (const s of ['s' + 'k-ant-api03-abcdefghijklmnop', 's' + 'k-proj-abcdefghijklmnopqrstuvwxyz12', 'gh' + 'p_abcdefghijklmnopqrstuvwxyz0123456789', 'AK' + 'IAABCDEFGHIJKLMNOP',
    'AI' + 'zaSyA1234567890abcdefghijklmnopqrstuv', 'xo' + 'xb-1234567890-abcdefghij', 'my key is s' + 'k-abcdefghijklmnopqrstuvwxyz', 'Bearer abcdefghijklmnopqrstuvwxyz',
    '-----BEGIN RSA PRIV' + 'ATE KEY-----\nMIIE', 'ey' + 'JhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U', 's' + 'k_live_abcdefghijklmnopqrstuvwx']) {
    assert.equal(secretText(s), true, s);
  }
  for (const s of ['self.x + 10', 'heal {amount}', 'task-list-with-many-many-many-words', 'Add 1 to score', 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA',
    'instance_destroy()', 'skip-the-boring-parts-of-the-level', 'desk-lamp-1234567890123456789012']) {
    assert.equal(secretText(s), false, s);
  }
});

await test('credentials: an import leaves them out and says so; an export never carries one', async () => {
  const lib = memoryLibrary();
  const pack = { ...PACK, id: 'mine.leaky', apiKey: 's' + 'k-ant-api03-SECRETSECRETSECRET', mechanics: [{ ...shoot, password: 'hunter2' }] };
  const r = await lib.importText(JSON.stringify(pack));
  assert.equal(r.problems.length, 1);
  assert.match(r.problems[0], /^🔑 📦 “Platformer basics” v1: 2 fields that looked like a key or a password \(apiKey, password\) left out — keys never travel in packs\.$/);
  const text = lib.exportItems(await lib.list());
  assert.ok(!/sk-ant|hunter2|apiKey|password/.test(text), 'not kept, not exported');
  // a thing kept some other way with one (an older PocketForge's store): still never exported
  const odd = itemOf('mechanic', { ...shoot, secret: 'abc' } as unknown as MechanicDef, 'mine');
  assert.ok(!libraryFileText([odd]).includes('secret'));
  assert.ok(!packFileText({ ...PACK, token: 'abc' } as unknown as ForgePack).includes('token'));
});

// ============================================================
// 6. Items: kinds, hashes, order
// ============================================================
await test('items: a thing’s kind from its shape; a command is a mechanic with phrases', () => {
  assert.equal(kindOfData(heal(1)), 'mechanic');
  assert.equal(kindOfData(controls), 'workflow');
  assert.equal(kindOfData(PIRATE), 'words');
  assert.equal(kindOfData(PACK), 'pack');
  assert.equal(kindOfData({ format: 'pocketforge-library', items: [] }), null);
  assert.equal(kindOfData({ hello: 1 }), null);
  assert.equal(kindOfData([heal(1)]), null);
  assert.equal(isCommand(mechanicItem(healCommand)), true);
  assert.equal(isCommand(mechanicItem(shoot)), false);
  assert.equal(mechanicItem(healCommand).icon, '💬', 'a command without an icon of its own');
  assert.deepEqual(checkPack(PIRATE), [], 'the test pack passes checkPack');
  assert.deepEqual(checkItem('words', PIRATE), []);
  assert.deepEqual(checkItem('mechanic', heal(1)), []);
  assert.deepEqual(checkItem('workflow', controls), []);
  assert.match(checkItem('mechanic', { ...heal(1), params: [{ label: 'no key' }] }).join(), /setting 1 has no key/);
  assert.match(checkItem('mechanic', { ...healCommand, command: { phrases: [1] } }).join(), /command has no phrases/);
  assert.match(checkItem('words', { ...PIRATE, entries: [{ id: 'x' }] }).join(), /entry 1 isn’t one/);
  assert.match(checkItem('workflow', { ...controls, steps: [{ ask: '?' }] }).join(), /step 1 has no id/);
  assert.deepEqual(checkItem('mechanic', null), ['it’s empty']);
  assert.match(checkItem('mechanic', { ...heal(1), id: 'a￿b' }).join(), /characters an id can’t have/);
  assert.match(checkItem('mechanic', { ...heal(1), id: ' mine.heal' }).join(), /spaces round it/);
  assert.match(checkItem('mechanic', { ...heal(1), name: '  ' }).join(), /no name/);
});

await test('items: the hash is of what it IS — key order, where it came from and when it was saved left out', () => {
  const a = heal(1);
  const b = { ...copy(a), source: 'pack:x', savedAt: 1 };
  const c = Object.fromEntries(Object.entries(copy(a)).reverse());
  assert.equal(contentHash('mechanic', a), contentHash('mechanic', b));
  assert.equal(contentHash('mechanic', a), contentHash('mechanic', c));
  assert.notEqual(contentHash('mechanic', a), contentHash('mechanic', heal(1, 6)));
  assert.notEqual(contentHash('mechanic', a), contentHash('mechanic', heal(2)));
  assert.ok(!canonicalText('mechanic', a).includes('savedAt'));
  // a pack's mechanics the same way
  const p1 = { ...PACK, mechanics: [heal(1)] }, p2 = { ...PACK, mechanics: [{ ...heal(1), source: 'mine', savedAt: 5 }] };
  assert.equal(contentHash('pack', p1), contentHash('pack', p2));
  // a workflow's `source`-like words are its own
  assert.notEqual(contentHash('workflow', controls), contentHash('workflow', { ...controls, what: 'other' }));
});

await test('items: in order, and grouped by thing', () => {
  const items = [itemOf('mechanic', heal(1), 'mine'), itemOf('mechanic', shoot, 'mine'), itemOf('mechanic', heal(3), 'mine'), itemOf('words', PIRATE, 'mine'), itemOf('mechanic', heal(2), 'mine')];
  assert.deepEqual(sortItems(items).map((i) => `${i.id}@${i.version}`), ['mine.heal@3', 'mine.heal@2', 'mine.heal@1', 'pirate@1', 'pf.shoot@1']);
  const groups = groupVersions(items);
  assert.deepEqual(groups.map((x) => [x.newest.id, x.newest.version, x.older.map((o) => o.version)]), [['mine.heal', 3, [2, 1]], ['pirate', 1, []], ['pf.shoot', 1, []]]);
});

// ============================================================
// 7. Where a mechanic is used: Your games (home/store.ts) and the game open now
// ============================================================
function game(name: string, nodes: { name: string; uses?: { mechanic: string; version: number; linked?: boolean; off?: boolean }[] }[], carries: MechanicDef[] = []): Project {
  return {
    format: 'pocketforge', version: 1, name,
    settings: { width: 800, height: 400, background: '#2d3a2e', showScore: true },
    objects: nodes.map((n, i) => ({
      id: `o${i}`, name: n.name, sprite: { shape: 'emoji', emoji: '🐜', color: '#000', w: 40, h: 40 }, events: [],
      ...(n.uses ? { mechanics: n.uses.map((u, j) => ({ id: `u${i}${j}`, mechanic: u.mechanic, version: u.version, linked: !!u.linked, params: {}, ...(u.off ? { off: true } : {}) })) } : {}),
    })),
    rooms: [{ id: 'r1', name: 'Room 1', scene: [] }],
    assets: [],
    ...(carries.length ? { mechanics: carries } : {}),
  };
}
async function homeWith(games: Project[]) {
  const store = memoryStore();
  let n = 0;
  const home = new HomeLibrary(store, { newId: () => `g${++n}` });
  for (const p of games) await home.keep(p);
  return { store, home };
}

await test('where used: the games kept here using it, their nodes, versions, linked or not, and the version each carries', async () => {
  const { store } = await homeWith([
    game('Racer', [{ name: 'Car', uses: [{ mechanic: 'mine.heal', version: 1 }] }], [heal(1)]),
    game('Bug Catcher', [
      { name: 'Ant', uses: [{ mechanic: 'mine.heal', version: 2, linked: true }, { mechanic: 'pf.shoot', version: 1 }] },
      { name: 'Spider', uses: [{ mechanic: 'mine.heal', version: 1, off: true }] },
      { name: 'Rock' },
    ], [heal(2), heal(1)]),
    game('Unrelated', [{ name: 'Tree' }]),
  ]);
  const uses = await whereUsed('mine.heal', store);
  assert.deepEqual(uses.map((u) => u.name), ['Bug Catcher', 'Racer'], 'by name');
  const bug = uses[0];
  assert.equal(bug.open, false);
  assert.ok(bug.game);
  assert.deepEqual(bug.carries, { 'mine.heal': 2 });
  assert.deepEqual(bug.nodes.map((n) => [n.nodeName, n.version, n.linked, n.off]), [['Ant', 2, true, false], ['Spider', 1, false, true]]);
  assert.deepEqual((await whereUsed('pf.shoot', store)).map((u) => u.nodes.map((n) => n.nodeName)), [['Ant']]);
  assert.deepEqual(await whereUsed('nobody.uses', store), []);
});

await test('where used: the game open now (its newest changes, even not kept yet) first; its kept copy not read; the bin skipped', async () => {
  const kept = game('Bug Catcher', [{ name: 'Ant', uses: [{ mechanic: 'mine.heal', version: 1 }] }]);
  const doomed = game('Doomed', [{ name: 'Bee', uses: [{ mechanic: 'mine.heal', version: 1 }] }]);
  const { store, home } = await homeWith([kept, doomed]);
  await home.remove((await home.list()).find((c) => c.name === 'Doomed')!.id);
  // open now: Bug Catcher, changed since it was kept (the Ant no longer uses it, the new Queen does)
  const open = copy(kept);
  stampProject(open, (kept as Project & { libraryId: string }).libraryId);
  open.objects[0].mechanics = [];
  open.objects.push({ ...open.objects[0], id: 'q', name: 'Queen', mechanics: [{ id: 'uq', mechanic: 'mine.heal', version: 3, linked: true, params: {} }] });
  const uses = await whereUsed('mine.heal', store, open);
  assert.equal(uses.length, 1, 'the open game once (not its kept copy too); the deleted game not at all');
  assert.equal(uses[0].open, true);
  assert.deepEqual(uses[0].nodes.map((n) => `${n.nodeName} v${n.version}`), ['Queen v3']);
  // a new game, not kept yet
  const fresh = game('New one', [{ name: 'Hero', uses: [{ mechanic: 'mine.heal', version: 1 }] }]);
  const withFresh = await whereUsed('mine.heal', store, fresh);
  assert.deepEqual(withFresh.map((u) => [u.name, u.open, u.game]), [['New one', true, ''], ['Bug Catcher', false, (kept as Project & { libraryId: string }).libraryId]]);
  // no Your games at all (no database): the open game alone
  assert.deepEqual((await whereUsed('mine.heal', null, fresh)).map((u) => u.name), ['New one']);
});

await test('where used: quick — a game whose text never mentions the id isn’t parsed; one that can’t be read is passed over', async () => {
  const many = Array.from({ length: 40 }, (_, i) => game(`Game ${i}`, [{ name: 'Ant', uses: i === 7 ? [{ mechanic: 'mine.heal', version: 1 }] : [{ mechanic: 'pf.other', version: 1 }] }]));
  const { store } = await homeWith(many);
  const realParse = JSON.parse;
  let parsed = 0;
  JSON.parse = ((text: string, reviver?: never) => { parsed++; return realParse(text, reviver); }) as typeof JSON.parse;
  let uses: UsedIn[];
  try { uses = await whereUsed('mine.heal', store); } finally { JSON.parse = realParse; }
  assert.deepEqual(uses!.map((u) => u.name), ['Game 7']);
  assert.equal(parsed, 1, 'one game read past the look');
  // a store that fails, a body that's broken
  const broken = { cards: async () => [{ id: 'x', name: 'X', created: 0, updated: 0, size: 0, blobs: [], sum: '' }], body: async () => ({ text: '{"mine.heal": oops', thumbs: [] }) };
  assert.deepEqual(await whereUsed('mine.heal', broken), []);
  assert.deepEqual(await whereUsed('mine.heal', { cards: async () => { throw new Error('gone'); }, body: async () => undefined }), []);
});

await test('where used: a library thing — a mechanic, a pack (any of its mechanics), and kinds no game keeps', async () => {
  const { store } = await homeWith([game('Racer', [{ name: 'Car', uses: [{ mechanic: 'pf.shoot', version: 1 }] }, { name: 'Bus', uses: [{ mechanic: 'mine.heal', version: 2 }] }])]);
  assert.equal((await usesOfItem(mechanicItem(shoot), store)).length, 1);
  const pack = await usesOfItem(packItem(PACK), store);
  assert.deepEqual(pack[0].nodes.map((n) => `${n.nodeName}:${n.mechanic}`), ['Car:pf.shoot', 'Bus:mine.heal']);
  assert.deepEqual(await usesOfItem(itemOf('words', PIRATE, 'mine'), store), []);
  assert.deepEqual(await usesOfItem(itemOf('workflow', controls, 'mine'), store), []);
  assert.deepEqual(await whereUsedMany([], store), []);
});

await test('a game’s mechanics kept in My Library, from the game', async () => {
  const lib = memoryLibrary();
  const p = game('Bug Catcher', [], [heal(2), shoot, { ...shoot, id: 'mine.bad', version: -1 }]);
  const r = await keepProjectMechanics(lib, p);
  assert.deepEqual(r.kept.map((k) => [k.item.id, k.item.source, k.was]), [['mine.heal', 'project:Bug Catcher', 'new'], ['pf.shoot', 'project:Bug Catcher', 'new']]);
  assert.equal(r.problems.length, 1);
  assert.equal(((await lib.get('mechanic', 'pf.shoot'))!.data as MechanicDef).source, 'project');
});

// ============================================================
// 8. The screen's words (screenParts.ts), without a DOM
// ============================================================
await test('screen: which tab a thing is on, what a search finds, how many each tab shows', async () => {
  const lib = await filled();
  const items = await lib.list();
  assert.equal(tabOf(mechanicItem(shoot)), 'mechanics');
  assert.equal(tabOf(mechanicItem(healCommand)), 'commands');
  assert.equal(tabOf(itemOf('workflow', controls, 'mine')), 'workflows');
  assert.equal(tabOf(itemOf('words', PIRATE, 'mine')), 'words');
  assert.equal(tabOf(packItem(PACK)), 'packs');
  assert.deepEqual(LIBRARY_TABS.map((t) => t.id), ['mechanics', 'commands', 'workflows', 'words', 'packs']);
  assert.ok(LIBRARY_TABS.every((t) => t.empty.length > 40), 'each tab says what goes there');
  assert.match(LIBRARY_TABS[0].empty, /Save as mechanic/);
  const mech = itemsFor(items, 'mechanics');
  assert.deepEqual(mech.map((x) => x.newest.name), ['From a game', 'Heal over time', 'Shoot at the nearest']);
  assert.deepEqual(mech[1].older.map((o) => o.version), [1], 'its older version under it');
  assert.deepEqual(itemsFor(items, 'commands').map((x) => x.newest.id), ['mine.healme']);
  assert.deepEqual(tabCounts(items), { mechanics: 3, commands: 1, workflows: 1, words: 1, packs: 1 });
  // search: name, what, search words, a command's phrases, a pack's parts; every word
  assert.deepEqual(itemsFor(items, 'mechanics', 'regen').map((x) => x.newest.id), ['mine.heal']);
  assert.deepEqual(itemsFor(items, 'commands', 'REGEN').map((x) => x.newest.id), ['mine.healme'], 'a phrase, any case');
  assert.deepEqual(itemsFor(items, 'packs', 'pirate').map((x) => x.newest.id), ['pf.basics'], 'a part’s name');
  assert.deepEqual(itemsFor(items, 'mechanics', 'heal nearest'), [], 'every word');
  assert.deepEqual(tabCounts(items, 'heal'), { mechanics: 1, commands: 1, workflows: 0, words: 0, packs: 1 });
  assert.equal(matches(mechanicItem(shoot), '   '), true, 'nothing searched: everything');
});

await test('screen: a card’s words for each kind', () => {
  const now = 1_750_000_000_000;
  const at = (it: LibraryItem) => ({ ...it, savedAt: now - 3 * 60_000 });
  const packs = packsKept([packItem(PACK)]);
  const h = cardWords(at(itemOf('mechanic', heal(2), 'pack:pf.basics')), { now, packNames: packs.names });
  assert.deepEqual(h, { version: 'v2', from: '📦 Platformer basics', what: 'Heals a little every few seconds while it’s hurt.', saved: 'saved 3 min ago', detail: '2 settings · makes 1 event, 1 variable' });
  assert.equal(detailWords(mechanicItem(healCommand)), '“heal [me] {amount}” and 1 more way to say it · 🧩 makes blocks');
  assert.equal(detailWords(mechanicItem({ ...healCommand, command: { phrases: ['make a {name}'], editor: true, on: false } })), '“make a {name}” · ✏️ changes the game for you · ⏸ off');
  assert.equal(detailWords(mechanicItem({ ...shoot, params: [], makes: {} })), '0 settings · makes nothing yet');
  assert.equal(detailWords(itemOf('workflow', controls, 'mine')), 'asks 2 questions · builds 1 part');
  assert.equal(detailWords(itemOf('words', PIRATE, 'mine')), '1 thing to say · 1 phrase · 1 test sentence');
  assert.equal(detailWords(packItem({ ...PACK, needs: [{ id: 'pf.core', version: 2 }] }), packs.versions), '2 mechanics · 1 command · 1 workflow · 1 vocabulary pack · by PocketForge · needs “pf.core” v2 (not here)');
  assert.equal(sourceWords('mine'), '👤 mine');
  assert.equal(sourceWords('official'), '⚒️ PocketForge');
  assert.equal(sourceWords('project:Bug Catcher'), '🎮 Bug Catcher');
  assert.equal(sourceWords('project'), '🎮 a game');
  assert.equal(sourceWords('pack:pf.unknown'), '📦 pf.unknown');
});

await test('screen: an import’s report in words', () => {
  const r: ImportReport = {
    added: [mechanicItem(shoot), itemOf('words', PIRATE, 'mine')], same: [mechanicItem(heal(1))], newer: [mechanicItem(heal(3))], older: [],
    problems: ['Thing 3 in the file isn’t one PocketForge knows: left out.', '🔑 📦 “X” v1: a field that looked like a key or a password (apiKey) left out — keys never travel in packs.'],
  };
  const w = reportWords(r);
  assert.equal(w.head, '2 added · 1 newer version · 1 already here · 2 problems');
  assert.deepEqual(w.lines, [
    '＋ Added: 🔫 Shoot at the nearest v1, 🏴‍☠️ Pirate talk v1',
    '⬆ Newer versions (the older ones stay too): 💚 Heal over time v3',
    '＝ Already here, the same: 💚 Heal over time v1',
    '⚠️ Thing 3 in the file isn’t one PocketForge knows: left out.',
    '🔑 📦 “X” v1: a field that looked like a key or a password (apiKey) left out — keys never travel in packs.',
  ]);
  assert.equal(w.ok, true);
  const none = reportWords({ added: [], same: [], newer: [], older: [], problems: ['This file isn’t a library file (.pfpack.json) or a Forge Pack.'] });
  assert.equal(none.head, '1 problem');
  assert.equal(none.ok, false);
  const many = reportWords({ added: Array.from({ length: 9 }, (_, i) => mechanicItem({ ...shoot, id: `m${i}`, name: `M${i}` })), same: [], newer: [], older: [], problems: [] });
  assert.match(many.lines[0], /M5 v1 and 3 more$/);
});

await test('screen: where it’s used, and the question before removing', () => {
  const uses: UsedIn[] = [
    { game: '', name: 'Bug Catcher', open: true, carries: {}, nodes: [{ node: 'o1', nodeName: 'Ant', mechanic: 'mine.heal', use: 'u1', version: 2, linked: true, off: false }, { node: 'o2', nodeName: 'Spider', mechanic: 'mine.heal', use: 'u2', version: 1, linked: false, off: true }] },
    { game: 'g2', name: 'Racer', open: false, carries: {}, nodes: [{ node: 'o3', nodeName: 'Car', mechanic: 'mine.heal', use: 'u3', version: 2, linked: false, off: false }] },
  ];
  const u = usedWords(uses);
  assert.equal(u.head, 'Used in 2 games, on 3 nodes.');
  assert.deepEqual(u.lines, ['🎮 Bug Catcher (open now): Ant (v2, linked), Spider (v1, ⏸ off)', '🎮 Racer: Car (v2)']);
  assert.equal(usedWords([]).head, 'Not used in any game kept on this device.');
  // a pack's: which mechanic, when it's more than one
  const packUses: UsedIn[] = [{ ...uses[1], nodes: [{ ...uses[1].nodes[0], mechanic: 'pf.shoot' }, { ...uses[1].nodes[0], nodeName: 'Bus' }] }];
  assert.deepEqual(usedWords(packUses, new Map([['pf.shoot', 'Shoot at the nearest'], ['mine.heal', 'Heal over time']])).lines, ['🎮 Racer: Car (Shoot at the nearest v2), Bus (Heal over time v2)']);

  const it = mechanicItem(heal(2));
  assert.equal(removeQuestion(it, { versions: 2, all: true, uses }),
    'Remove 💚 “Heal over time” (all 2 versions) from My Library? It’s used in 2 games: Bug Catcher (open now), Racer. Those games keep working — each carries its own copy. This can’t be undone: ⤓ Export it first to keep a copy.');
  assert.equal(removeQuestion(it, { versions: 3, all: false, uses: [] }),
    'Remove 💚 “Heal over time” (v2 only) from My Library? It isn’t used in any game kept on this device. This can’t be undone: ⤓ Export it first to keep a copy.');
  assert.match(removeQuestion(packItem(PACK), { versions: 1, all: false, uses: [uses[1]] }), /used in 1 game: Racer\. That game keeps working.*Its parts stay in My Library/);
  assert.equal(removeQuestion(itemOf('words', PIRATE, 'mine'), { versions: 1, all: false }), 'Remove 🏴‍☠️ “Pirate talk” from My Library? This can’t be undone: ⤓ Export it first to keep a copy.');
  assert.deepEqual(keptWords({ lasting: false }).warn, true);
  assert.match(keptWords({ lasting: false }).text, /Not kept on this device/);
  assert.match(keptWords({ lasting: true }).text, /Home Screen/);
});

// ------------------------------------------------------------
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`📚 library: all ${passed} tests passed`);
process.exit(0);
