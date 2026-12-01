// home/library.ts
// ------------------------------------------------------------
// 🏠 YOUR GAMES, KEPT ON THIS DEVICE: every game a card (a picture of its first room, its name, when it was last
// changed, its size) and its project, in the browser's database (store.ts). The editor still works on ONE game at a
// time and still backs it up as it goes in localStorage (editor/state.ts) -- the library is a second copy, kept:
//   • when you leave a game for another (from 🏠 Home, a new one, a template, a sample, a .zip, a tutorial…),
//   • as 🏠 Home opens, every so often while you edit, and as the app is put away (homeLink.ts),
// never in place of the backup: a device that's full, or a browser with no database (private browsing), only costs
// the library, never the game that's open. And a game is only ever left for another once it's kept (switchGame).
//
// WHICH GAME IS WHICH: the project carries its card's id (`libraryId`) -- it rides along in the backup, in undo, in
// 📸 snapshots and in a tutorial's stash -- so a keep always knows its card. A project with none is a game the
// library hasn't seen (new, a template, a sample, a .zip: files.ts leaves the id out of what it opens) and gets a
// card of its own. A project with another game's id (📸 going back to a snapshot of another game) never overwrites
// that game unless it holds exactly what its card holds (adopt()).
//
// BIG GAMES: a project's pictures, sounds and models (its assets' data: URLs) are kept as BYTES apart from its text
// (a 16 MB model is 16 MB, not the 21 MB of its base64), ONCE each, by a key made from what they are: keeping a game
// again writes only what's new, a copy of a game copies no bytes, and the same model in two games is kept once.
// Models kept in "📦 My models" (modelStore.ts) aren't in a project at all and aren't copied into the library
// either: they're on the device already (a saved .zip carries them: modelBytes.ts withModelsInside).
//
// No DOM here: the browser's parts (the picture, the editor) come in as options, so scripts/test-home.mts runs it all
// against memoryStore().
// ------------------------------------------------------------
import type { Asset, Instance, Project, Room } from '../types';
import { LibraryError, MissingBlobs, asLibraryError, type GameCard, type KeptBlob, type KeptBody, type LibraryStore } from './store';

export { LibraryError } from './store';
export type { GameCard } from './store';

// ============================================================
// 🏷️ A project's card id
// ============================================================

/** The field a project carries its card's id in. (files.ts validate() leaves it out of an opened .zip: a .zip is
 *  always a game of its own.) */
export const STAMP = 'libraryId';
type Stamped = Project & { libraryId?: string };

/** The id of the card a project belongs to (undefined: none yet). */
export const libraryIdOf = (p: Project | null | undefined): string | undefined => (p as Stamped | null | undefined)?.libraryId || undefined;
export function stampProject(p: Project, id: string) { (p as Stamped).libraryId = id; }
/** A shallow copy without its card id (for a .zip: another device makes a card of its own). */
export function unstamped(p: Project): Project { const { libraryId: _drop, ...rest } = p as Stamped; return rest as Project; }

// ============================================================
// #️⃣ Fingerprints
// ============================================================

/**
 * A 64-bit fingerprint of a text (cyrb53's two 32-bit halves, both kept) in base 36. For telling texts apart, not
 * for secrets; with the text's length beside it, two different files sharing a key is about as likely as a
 * meteorite. (No crypto.subtle: PocketForge also runs from a file opened in Files, where some browsers have none.)
 */
export function fingerprint(s: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(36).padStart(7, '0') + (h1 >>> 0).toString(36).padStart(7, '0');
}

/** The key a data: URL's bytes are kept under: its length and its fingerprint. */
export const blobKey = (url: string) => `${url.length.toString(36)}.${fingerprint(url)}`;

/** (an asset's key worked out once: a 20 MB model isn't read again at every keep, only when its data: URL changes) */
const keyCache = new WeakMap<Asset, { url: string; key: string }>();

/** An asset's blob key (null: nothing to keep apart -- no data: URL). */
export function assetKey(a: Asset): string | null {
  const url = a?.dataUrl;
  if (typeof url !== 'string' || !url.startsWith('data:')) return null;
  const c = keyCache.get(a);
  if (c && c.url === url) return c.key;
  const key = blobKey(url);
  keyCache.set(a, { url, key });
  return key;
}

// ============================================================
// 📦 A project taken apart for keeping, and put back together
// ============================================================

/** (what an asset's data: URL becomes in a kept project's text, and a live model's still picture) */
const BLOB_REF = 'pf-kept:';
const THUMB_REF = 'pf-thumb:';

export interface Split {
  body: KeptBody;
  /** A fingerprint of its text: what's in it (its live models' still pictures left out, as undo leaves them out). */
  sum: string;
  /** The blobs it uses, each once. */
  keys: string[];
  /** Each blob's data: URL (to make the bytes of the ones not kept yet). */
  urls: Map<string, string>;
  /** Its size in bytes (its text, its pictures', sounds' and models' bytes). */
  size: number;
}

/** A project as it's kept: its text (no card id, assets by key, still pictures apart) and the bytes it uses. */
export function splitProject(p: Project): Split {
  const urls = new Map<string, string>();
  const assets = (p.assets ?? []).map((a) => {
    const key = assetKey(a);
    if (!key) return a;
    if (!urls.has(key)) urls.set(key, a.dataUrl);
    return { ...a, dataUrl: BLOB_REF + key };
  });
  const thumbs: string[] = [];
  const root = { ...p, assets };
  const text = JSON.stringify(root, function (this: unknown, k: string, v: unknown) {
    if (this === root && k === STAMP) return undefined;
    // (a live model's still picture: taken again by itself after a change -- kept, but not what the game IS)
    if (k === 'thumb' && typeof v === 'string' && v.startsWith('data:')) { thumbs.push(v); return THUMB_REF + (thumbs.length - 1); }
    return v;
  });
  let size = text.length;
  for (const t of thumbs) size += t.length;
  for (const url of urls.values()) size += bytesIn(url);
  return { body: { text, thumbs }, sum: fingerprint(text), keys: [...urls.keys()], urls, size };
}

/** A kept project put back together. `urlOf(key)`: a blob's data: URL (undefined: not kept -- that asset comes back
 *  empty, and is counted in `missing`). */
export function joinProject(body: KeptBody, urlOf: (key: string) => string | undefined): { project: Project; missing: number } {
  let missing = 0;
  const project = JSON.parse(body.text, (k, v) => {
    if (k === 'thumb' && typeof v === 'string' && v.startsWith(THUMB_REF)) {
      const t = body.thumbs[Number(v.slice(THUMB_REF.length))];
      return t === undefined ? v : t;
    }
    return v;
  }) as Project;
  for (const a of project.assets ?? []) {
    if (typeof a.dataUrl !== 'string' || !a.dataUrl.startsWith(BLOB_REF)) continue;
    const key = a.dataUrl.slice(BLOB_REF.length);
    const url = urlOf(key);
    if (url === undefined) { missing++; a.dataUrl = ''; continue; }
    a.dataUrl = url;
    // (its key known already: keeping it again doesn't read its bytes again)
    keyCache.set(a, { url, key });
  }
  return { project, missing };
}

// ---------- data: URL <-> bytes ----------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** Base64 exactly as btoa writes it (so bytes -> base64 gives the very same text back). */
function canonicalBase64(s: string): boolean {
  if (s.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) return false;
  if (s.endsWith('==')) return B64.indexOf(s[s.length - 3]) % 16 === 0;
  if (s.endsWith('=')) return B64.indexOf(s[s.length - 2]) % 4 === 0;
  return true;
}
function toBase64(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}
/** About how many bytes a data: URL holds. */
function bytesIn(url: string): number {
  const comma = url.indexOf(',');
  const data = url.length - comma - 1;
  return /;base64,$/i.test(url.slice(0, comma + 1)) ? Math.floor(data * 3 / 4) : data * 2;
}

/** A data: URL as a blob to keep: base64 as its bytes; anything else (an SVG's text, an odd base64) exactly as it is. */
export function blobOf(url: string, key: string): KeptBlob {
  const comma = url.indexOf(',');
  const head = url.slice(0, comma + 1), data = url.slice(comma + 1);
  if (/;base64,$/i.test(head) && canonicalBase64(data)) {
    try {
      const bin = atob(data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { key, head, bytes };
    } catch { /* (kept as text below) */ }
  }
  // (as its UTF-16 code units: any text comes back exactly)
  const u16 = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) u16[i] = data.charCodeAt(i);
  return { key, head, bytes: new Uint8Array(u16.buffer), text: true };
}

/** A kept blob as its data: URL again (the very text it was). */
export function urlOfBlob(b: KeptBlob): string {
  if (!b.text) return b.head + toBase64(b.bytes);
  const u16 = new Uint16Array(b.bytes.byteLength >> 1);
  new Uint8Array(u16.buffer).set(b.bytes.subarray(0, u16.length * 2));
  let s = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < u16.length; i += CHUNK) s += String.fromCharCode(...u16.subarray(i, i + CHUNK));
  return b.head + s;
}

// ============================================================
// 🖼 What a card shows
// ============================================================

/** A project's first room (without changing an older project's one scene into rooms: rooms.ts does that). */
export function firstRoom(p: Project): Room {
  return p.rooms?.length ? p.rooms[0] : { id: 'room-1', name: 'Room 1', scene: p.scene ?? [] };
}

/** What its picture is drawn from: drawn again only when this changes (the first room, what's placed in it, the
 *  pictures those use). */
export function pictureKeyOf(p: Project): string {
  const room = firstRoom(p);
  const used = new Set(room.scene.map((i: Instance) => i.objectId));
  const objects = p.objects.filter((o) => used.has(o.id)).map((o) => ({
    id: o.id, layer: o.layer,
    sprite: { ...o.sprite, mask: undefined, points: undefined, model: o.sprite.model ? { thumb: o.sprite.model.thumb ? fingerprint(o.sprite.model.thumb) : '' } : undefined },
  }));
  const ids = new Set<string>();
  for (const o of objects) if (o.sprite.assetId) ids.add(o.sprite.assetId);
  for (const t of p.tiles ?? []) if (t.assetId) ids.add(t.assetId);
  const assets = (p.assets ?? []).filter((a) => ids.has(a.id)).map((a) => [a.id, assetKey(a)]);
  const { ui: _ui, paths: _paths, ...shown } = room;
  return fingerprint(JSON.stringify({ v: 1, w: p.settings?.width, h: p.settings?.height, bg: p.settings?.background, room: shown, tiles: p.tiles, objects, assets }));
}

/** Its first room's colour, and an emoji for it (its first emoji node there, or anywhere). */
export function looksOf(p: Project): { colour: string; icon: string } {
  const room = firstRoom(p);
  const colour = room.background ?? p.settings?.background ?? '#2d3a2e';
  for (const i of room.scene) {
    const o = p.objects.find((x) => x.id === i.objectId);
    const e = i.own?.emoji ?? (o?.sprite.shape === 'emoji' ? o.sprite.emoji : '');
    if (e) return { colour, icon: e };
  }
  return { colour, icon: p.objects.find((o) => o.sprite.shape === 'emoji' && o.sprite.emoji)?.sprite.emoji ?? '🎮' };
}

/** "just now", "5 min ago", "2 h ago", "yesterday", "3 days ago", then the date. */
export function agoText(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const hrs = Math.floor(m / 60);
  const a = new Date(at), b = new Date(now);
  const days = Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() - new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()) / 86400000);
  if (days < 1) return `${hrs} h ago`;
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return a.toLocaleDateString([], { month: 'short', day: 'numeric', ...(a.getFullYear() !== b.getFullYear() ? { year: 'numeric' as const } : {}) });
}

/** "12 KB", "3.4 MB". */
export function sizeText(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(n / 1e3))} KB`;
}

/** A name for a copy: "Bug Catcher copy", then "Bug Catcher copy 2"… */
export function copyName(name: string, taken: string[]): string {
  const base = `${name.replace(/ copy(?: \d+)?$/, '')} copy`;
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n++) if (!taken.includes(`${base} ${n}`)) return `${base} ${n}`;
}
/** A name for a new game: "My Game", then "My Game 2"… */
export function newGameName(taken: string[], base = 'My Game'): string {
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n++) if (!taken.includes(`${base} ${n}`)) return `${base} ${n}`;
}

// ============================================================
// 📚 The library
// ============================================================

/** The localStorage backup's room (characters): a game bigger than this can't be backed up there (state.ts says so). */
export const BACKUP_CHARS = 4_500_000;

export interface LibraryOptions {
  now?: () => number;
  newId?: () => string;
  /** Draws a game's picture (its first room): the browser's (picture.ts). Left out: cards show its icon. */
  picture?: (p: Project) => Promise<string | undefined>;
}

export interface KeepResult { id: string; changed: boolean; card?: GameCard; skipped?: boolean }
export interface Opened { project: Project; card: GameCard; missing: number }

/** How the editor started (homeLink.ts tells the library, once). */
export interface StartupInput {
  /** The project the editor opened: its backup from localStorage, or its starting sample when there was none. */
  open: Project;
  /** It came from the backup (false: the starting sample: nothing was backed up). */
  fromBackup: boolean;
  /** When the backup was last written (ms), when known (0: not known). */
  backupAt: number;
}
export interface StartupPlan {
  /** The library's first run on this device (the open game was put in it). */
  first?: boolean;
  /** The game open once the plan is followed. */
  current?: string;
  /** Open this game from the library in place of the backup's: its copy here is newer, or it's the game that was
   *  open last (a game too big for the backup, or a switch whose backup didn't land). */
  openInstead?: string;
}

export type Adopted = { how: 'tutorial' | 'same' | 'resumed' | 'new'; id: string; done: Promise<unknown> };

export class Library {
  /** (one change at a time, in order: a keep never meets a delete half done) */
  private q: Promise<unknown> = Promise.resolve();
  /** What each card holds (cards not in the bin), so a project swapped in can be placed at once (adopt). */
  private sums = new Map<string, string>();
  private known = false;
  private openNow: string | undefined;
  private listeners = new Set<() => void>();
  readonly now: () => number;
  private readonly makeId: () => string;
  private readonly picture?: (p: Project) => Promise<string | undefined>;

  constructor(readonly store: LibraryStore, opts: LibraryOptions = {}) {
    this.now = opts.now ?? (() => Date.now());
    this.makeId = opts.newId ?? (() => `g${this.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`);
    this.picture = opts.picture;
  }

  /** A new card id. */
  newId() { return this.makeId(); }

  /** Told after anything the library keeps changes (the Home screen draws itself again). */
  onChange(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private tell() { for (const fn of this.listeners) { try { fn(); } catch { /* (one listener's trouble isn't the library's) */ } } }

  private run<T>(job: () => Promise<T>): Promise<T> {
    const r = this.q.then(job);
    this.q = r.then(() => undefined, () => undefined);
    return r;
  }

  /** (the cards' fingerprints, read once) */
  private async learn() {
    if (this.known) return;
    for (const c of await this.store.cards()) if (!c.binned) this.sums.set(c.id, c.sum);
    this.known = true;
  }

  /** Your games, the one changed last first (deleted ones not among them). */
  list(): Promise<GameCard[]> {
    return this.run(async () => {
      const all = await this.store.cards();
      this.sums.clear();
      for (const c of all) if (!c.binned) this.sums.set(c.id, c.sum);
      this.known = true;
      return all.filter((c) => !c.binned).sort((a, b) => b.updated - a.updated || b.created - a.created);
    });
  }

  card(id: string): Promise<GameCard | undefined> { return this.run(() => this.store.card(id)); }

  /**
   * Keep a game (`open`: it's the one open in the editor). A project with no card yet is given one AT ONCE, before
   * this returns (so the backup the editor writes next carries it). Nothing changed since the last keep: nothing is
   * written. A tutorial's game isn't kept (the Academy keeps those). Fails with LibraryError('full') on a full device:
   * what was kept before is as it was.
   */
  keep(p: Project, opts: { open?: boolean } = {}): Promise<KeepResult> {
    if (p.tutorial) return Promise.resolve({ id: '', changed: false, skipped: true });
    if (!libraryIdOf(p)) stampProject(p, this.makeId());
    return this.run(() => this.keepIn(p, opts));
  }

  /** A game the library hasn't got (new, a template, a .zip): a card of its own, whatever id it carried. */
  add(p: Project, opts: { open?: boolean } = {}): Promise<KeepResult> {
    stampProject(p, this.makeId());
    return this.run(() => this.keepIn(p, opts));
  }

  private async keepIn(p: Project, opts: { open?: boolean; at?: number }): Promise<KeepResult> {
    const id = libraryIdOf(p)!;
    const s = splitProject(p);
    const was = await this.store.card(id);
    const now = this.now();
    if (was && was.sum === s.sum) {
      if (opts.open) await this.markOpen(id);
      return { id, changed: false, card: was };
    }
    // its picture: drawn again only when what it shows changed
    const pkey = pictureKeyOf(p);
    let picture = was?.picture, pictureKey = was?.pictureKey;
    if (this.picture && (!picture || pictureKey !== pkey)) {
      try { const got = await this.picture(p); if (got) { picture = got; pictureKey = pkey; } } catch { /* (the one before, or its icon) */ }
    }
    const { colour, icon } = looksOf(p);
    const card: GameCard = {
      id, name: (p.name ?? '').trim() || 'Untitled', created: was?.created ?? now, updated: opts.at ?? now,
      ...(picture ? { picture, pictureKey } : {}), colour, icon, size: s.size, blobs: s.keys, sum: s.sum,
      ...(was?.binned ? { binned: was.binned } : {}),
    };
    await this.writeSplit(card, s, opts.open ? { open: { id, at: now } } : undefined);
    if (opts.open) this.openNow = id;
    if (!card.binned) this.sums.set(id, s.sum);
    // (bytes it no longer uses: let go, unless another game uses them)
    if (was?.blobs.some((k) => !s.keys.includes(k))) await this.store.sweep().catch(() => 0);
    this.tell();
    return { id, changed: true, card };
  }

  /** Write a card and its project; the bytes it uses that aren't kept yet go with them, and only those. */
  private async writeSplit(card: GameCard, s: Split, meta?: Record<string, unknown>) {
    const kept = await this.store.has(s.keys);
    const make = (keys: string[]) => keys.map((k) => blobOf(s.urls.get(k)!, k));
    try {
      await this.store.write({ card, body: s.body, put: make(s.keys.filter((k) => !kept.has(k))), need: s.keys.filter((k) => kept.has(k)), meta });
    } catch (e) {
      if (!(e instanceof MissingBlobs)) throw asLibraryError(e);
      // (bytes it counted on were let go meanwhile -- another tab tidying up: written with all of them)
      await this.store.write({ card, body: s.body, put: make(s.keys), meta });
    }
  }

  /** A game, put back together to open (with its card id). Fails with LibraryError('missing'/'broken'). */
  open(id: string): Promise<Opened> { return this.run(() => this.openIn(id)); }

  private async openIn(id: string): Promise<Opened> {
    const card = await this.store.card(id);
    if (!card || card.binned) throw new LibraryError('missing', 'That game isn’t kept on this device any more.');
    const body = await this.store.body(id);
    if (!body) throw new LibraryError('broken', `What’s kept of “${card.name}” is incomplete, so it can’t be opened.`);
    const blobs = new Map<string, KeptBlob>();
    for (const k of card.blobs) { const b = await this.store.blob(k); if (b) blobs.set(k, b); }
    const urls = new Map<string, string>();
    const { project, missing } = joinProject(body, (k) => {
      if (!urls.has(k)) { const b = blobs.get(k); if (!b) return undefined; urls.set(k, urlOfBlob(b)); }
      return urls.get(k);
    });
    stampProject(project, id);
    return { project, card, missing };
  }

  /**
   * A project swapped into the editor by something else (File › New, a sample, a template, a .zip, 📸 going back, a
   * tutorial's game kept as yours…): which card it is, decided AT ONCE -- before the editor's next backup -- and
   * kept there:
   *   'same'     it carries the id of the game it replaced (📸 back to an earlier version of this game);
   *   'resumed'  it carries another game's id and holds exactly what that card holds (that game, come back);
   *   'new'      anything else -- no id, a deleted game's, or an older copy of a game kept here: a card of its own,
   *              so no other game is ever overwritten by it;
   *   'tutorial' a tutorial's game: not the library's.
   */
  adopt(p: Project, from?: string): Adopted {
    if (p.tutorial) return { how: 'tutorial', id: '', done: Promise.resolve() };
    let id = libraryIdOf(p);
    let how: Adopted['how'];
    if (id && id === from) how = 'same';
    else if (id && this.known && this.sums.get(id) === splitProject(p).sum) how = 'resumed';
    else { how = 'new'; id = this.makeId(); stampProject(p, id); }
    const at = id;
    const done = this.run<unknown>(() => (how === 'resumed' ? this.markOpen(at) : this.keepIn(p, { open: true })));
    return { how, id: at, done };
  }

  /** A copy of a game (a card of its own, "… copy"): its pictures, sounds and models aren't copied, they're shared. */
  duplicate(id: string): Promise<GameCard> {
    return this.run(async () => {
      const card = await this.store.card(id);
      const body = await this.store.body(id);
      if (!card || !body || card.binned) throw new LibraryError('missing', 'That game isn’t kept on this device any more.');
      const names = (await this.store.cards()).filter((c) => !c.binned).map((c) => c.name);
      const name = copyName(card.name, names);
      const text = renamedText(body.text, name);
      const now = this.now();
      const { binned: _b, ...rest } = card;
      const copy: GameCard = { ...rest, id: this.makeId(), name, created: now, updated: now, sum: fingerprint(text) };
      try { await this.store.write({ card: copy, body: { text, thumbs: body.thumbs }, need: card.blobs }); }
      catch (e) { throw e instanceof MissingBlobs ? new LibraryError('broken', `Some of “${card.name}”’s pictures or sounds are missing, so it can’t be copied.`) : asLibraryError(e); }
      this.sums.set(copy.id, copy.sum);
      this.tell();
      return copy;
    });
  }

  /** A new name (on its card and in its project). When it was last changed stays as it was. */
  rename(id: string, name: string): Promise<GameCard> {
    return this.run(async () => {
      const card = await this.store.card(id);
      const body = await this.store.body(id);
      if (!card || !body) throw new LibraryError('missing', 'That game isn’t kept on this device any more.');
      const clean = name.trim() || card.name;
      const text = renamedText(body.text, clean);
      const next: GameCard = { ...card, name: clean, sum: fingerprint(text) };
      await this.store.write({ card: next, body: { text, thumbs: body.thumbs } });
      if (!next.binned) this.sums.set(id, next.sum);
      this.tell();
      return next;
    });
  }

  /**
   * 🗑 Delete: into the bin (hidden). ↶ restore() brings it back; purge() lets it go for good. On a device so full
   * that even that can't be written, it goes for good at once (deleting is how room is made): `undo` false.
   */
  remove(id: string): Promise<{ undo: boolean }> {
    return this.run(async () => {
      const card = await this.store.card(id);
      if (!card) return { undo: false };
      let undo = true;
      try { await this.store.write({ card: { ...card, binned: this.now() } }); }
      catch (e) {
        const err = asLibraryError(e);
        if (!(err instanceof LibraryError) || err.kind !== 'full') throw err;
        await this.store.drop([id]);
        await this.store.sweep().catch(() => 0);
        undo = false;
      }
      this.sums.delete(id);
      if (this.openNow === id) this.openNow = undefined;
      this.tell();
      return { undo };
    });
  }

  /** ↶ Undo a delete. */
  restore(id: string): Promise<void> {
    return this.run(async () => {
      const card = await this.store.card(id);
      if (!card) throw new LibraryError('missing', 'It’s gone for good.');
      const { binned: _b, ...back } = card;
      await this.store.write({ card: back });
      this.sums.set(id, back.sum);
      this.tell();
    });
  }

  /** Games deleted at least `olderThan` ms ago, gone for good (and the bytes only they used). How many. */
  purge(olderThan = 0): Promise<number> { return this.run(() => this.purgeIn(olderThan)); }

  private async purgeIn(olderThan: number): Promise<number> {
    const now = this.now();
    const gone = (await this.store.cards()).filter((c) => c.binned && now - c.binned >= olderThan).map((c) => c.id);
    if (!gone.length) return 0;
    await this.store.drop(gone);
    await this.store.sweep().catch(() => 0);
    for (const id of gone) this.sums.delete(id);
    this.tell();
    return gone.length;
  }

  /** The game open in the editor, noted (so the next start opens it, even one too big for the backup). */
  setOpen(id: string): Promise<void> { return this.run(() => this.markOpen(id)); }
  private async markOpen(id: string) {
    if (this.openNow === id) return;
    await this.store.setMeta('open', { id, at: this.now() });
    this.openNow = id;
  }
  /** The game that was open last (undefined: none noted, or it's been deleted). */
  lastOpen(): Promise<string | undefined> {
    return this.run(async () => {
      const id = (await this.store.meta<{ id: string }>('open'))?.id;
      const card = id ? await this.store.card(id) : undefined;
      return card && !card.binned ? id : undefined;
    });
  }

  /**
   * As the editor starts: what's left in the bin goes for good; on the very first run the game that's open becomes
   * the first of Your games; after that, the backup's game is kept where it belongs -- unless the copy here is newer
   * -- and the plan says which game to show. The backup (localStorage) and the library are two copies, and the
   * newer one wins:
   *   • the backup is newer than its card (changes made after the last keep): kept into its card, and shown;
   *   • the game open last isn't the backup's (a game too big to back up, or a switch whose backup never landed):
   *     that one is opened instead;
   *   • the card's copy is newer than the backup (a game too big to back up): its copy is opened instead.
   * A tutorial's game is left alone (the Academy carries on in it).
   */
  startup(input: StartupInput): Promise<StartupPlan> {
    return this.run(async () => {
      const p = input.open;
      const at = input.backupAt || undefined;
      await this.purgeIn(0);
      await this.learn();
      if (!(await this.store.meta('firstRun'))) {
        let current: string | undefined;
        if (!p.tutorial) {
          if (!libraryIdOf(p)) stampProject(p, this.makeId());
          current = (await this.keepIn(p, { open: true, at })).id;
        }
        await this.store.setMeta('firstRun', this.now());
        return { first: true, current };
      }
      if (p.tutorial) return {};
      const marker = await this.store.meta<{ id: string }>('open');
      const lastCard = marker?.id ? await this.store.card(marker.id) : undefined;
      const last = lastCard && !lastCard.binned ? lastCard : undefined;
      let id = libraryIdOf(p);
      const card = id ? await this.store.card(id) : undefined;
      const live = card && !card.binned ? card : undefined;

      if (!input.fromBackup) {
        // (nothing was backed up: the editor's starting sample is showing -- the game open last, if there is one)
        if (last) return { current: last.id, openInstead: last.id };
        if (!live && (!id || card)) { id = this.makeId(); stampProject(p, id); }
        return { current: (await this.keepIn(p, { open: true })).id };
      }
      let same = false, newer = false;
      if (!live) {
        // a game the library hasn't got (made where there was no library, or its card deleted): a card of its own
        if (!id || card) { id = this.makeId(); stampProject(p, id); }
        await this.keepIn(p, { at });
        newer = true;
      } else {
        same = splitProject(p).sum === live.sum;
        newer = !same && this.backupNewer(input, live);
        if (newer) await this.keepIn(p, { at });
      }
      if (newer) { await this.markOpen(id!); return { current: id }; }
      if (last && last.id !== id) return { current: last.id, openInstead: last.id };
      if (!same) return { current: id, openInstead: id };
      await this.markOpen(id!);
      return { current: id };
    });
  }

  /** Is the backup's copy newer than its card's? By when each was written; when the backup's time isn't known, a
   *  game too big to fit in the backup is behind it, any other is as new as the editor left it. */
  private backupNewer(input: StartupInput, card: GameCard): boolean {
    if (input.backupAt) return input.backupAt > card.updated;
    return card.size * 4 / 3 <= BACKUP_CHARS;
  }

  /**
   * Leave the game that's open for another. The open one is kept FIRST; only then is the other one made (`next`:
   * opened from the library, or a new one added) and put in (`set`). Kept or not, made or not, it's all or nothing:
   * a full device, or a browser with no database, changes nothing -- the open game stays open -- and the error says
   * why (ok: false).
   */
  async switchGame(from: Project | null, next: () => Promise<Project>, set: (p: Project) => void): Promise<{ ok: true; project: Project } | { ok: false; error: LibraryError }> {
    try {
      if (from && !from.tutorial) await this.keep(from, { open: true });
      const p = await next();
      set(p);
      const id = libraryIdOf(p);
      if (id) await this.setOpen(id);
      return { ok: true, project: p };
    } catch (e) {
      const err = asLibraryError(e);
      return { ok: false, error: err instanceof LibraryError ? err : new LibraryError('broken', err.message) };
    }
  }

  /** How much this site keeps on the device, and may. */
  estimate() { return this.store.estimate(); }
}

/** A kept project's text with another name (its pictures' and sounds' keys, and its still pictures, as they were). */
function renamedText(text: string, name: string): string {
  const o = JSON.parse(text) as { name?: string };
  o.name = name;
  return JSON.stringify(o);
}
