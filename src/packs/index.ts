// packs/index.ts
// ------------------------------------------------------------
// 📦 OFFICIAL PACKS FROM THE POCKETFORGE SITE: Forge Packs kept as plain files on GitHub Pages beside the app
// (public/packs/), so no server is needed --
//   packs/index.json             the list: each pack's id, version, what it is, its file, its size and a hash of it,
//                                and what it needs (other packs, at a least version)
//   packs/pf.starter-mechanics.json, packs/pf.more-words.json …   the packs themselves (ForgePack: data, never code)
//
// THE PACK MANAGER (packManager()):
//   checkForUpdates()   asks the site for its list (never the browser's copy: cache 'no-store'), waiting
//                       FETCH_WAIT_MS at most. Offline, or no answer in time, it says so in words and never throws;
//                       the packs kept here keep working. The list is kept on the device, so the screen can show
//                       what was on the site last time, offline.
//   the plan            each pack on the site: NEW (not here), NEWER (an update), SAME, or OLDER (what's here is newer:
//                       never a downgrade) -- and whether what it needs is here.
//   install / update    its file fetched, its size and hash checked (a sync fingerprint of its text, as Your games key
//                       their bytes: home/library.ts), read as JSON (never run), refused whole if anything in it looks
//                       like a key or a password, or if any part fails its checks (a mechanic: checkMechanic; a
//                       vocabulary pack: checkPack), then kept in 📚 My Library ALL AT ONCE (Library.importText: a full
//                       device keeps none of it) -- the pack from 'official', its parts from 'pack:<its id>'.
//                       What it needs is installed first, or it's refused in words.
//   the BACKUP          the version an update replaces stays in My Library (the library keeps versions side by side),
//                       its parts with it: ↺ rollback goes back to it. One backup a pack: a version older than the
//                       backup is let go when a newer one comes.
//   rollback            back to the backup: its parts brought back if any went, the newer version and what only it
//                       brought let go; automatic updates then skip that version (a newer one is offered again).
//   uninstall           every version of it, and what only it brought; refused while another pack needs it.
//   AUTOMATIC updates   at most once a day (AUTO_EVERY_MS), online, while the switch is on (localStorage
//                       'pocketforge.packs.auto': ON unless switched off): only packs already installed, only to a
//                       newer version, never a downgrade, never a new pack.
//
// NEVER TOUCHED: a project (it carries the mechanics it uses inside it: Project.mechanics), and anything of the
// maker's own (source 'mine') or a game's ('project:…') -- nothing is overwritten (an import never overwrites) and
// nothing but the pack's own things ('official', 'pack:<its id>') is ever removed.
//
// Pure of the page: the library, fetch, the clock, the settings and "am I online" come in as options, so
// scripts/test-packs.mts runs it all with a fake fetch and the memory library. The screen is packsScreen.ts.
// ------------------------------------------------------------
import type { ForgePack, Library, LibraryItem, LibraryKind } from '../library/types';
import { checkItem, itemLabel, itemOf, kindOfData, packParts, packSource } from '../library/items';
import { libraryFileText } from '../library/files';
import { scrubCredentials, fieldOf } from '../library/credentials';
import { checkMechanic, isWarning } from '../mechanics/check';
import type { MechanicDef } from '../mechanics/types';
import { OP_KINDS } from '../ops';
import { agoText, fingerprint, sizeText } from '../home/library';

// ============================================================
// ⚙️ Where, how long, how often
// ============================================================

/** The list's format and version (public/packs/index.json). */
export const PACKS_FORMAT = 'pocketforge-packs';
export const PACKS_INDEX_VERSION = 1;
/** The PocketForge site: where the packs are when the app isn't opened from it (PocketForge.html opened in Files). */
export const PACKS_SITE = 'https://capflyingfun.github.io/PocketForge/';
/** The packs' folder on the site. */
export const PACKS_DIR = 'packs/';
/** The automatic switch ('1' on, '0' off; nothing kept: on). */
export const AUTO_KEY = 'pocketforge.packs.auto';
/** What's kept between visits: when the site was last asked, its last list, the last automatic run, held versions. */
export const STATE_KEY = 'pocketforge.packs.state';
/** How long the site is waited for (ms). GAME TUNING: a phone on a weak signal answers a small file well within it. */
export const FETCH_WAIT_MS = 8000;
/** How often automatic updates may run (ms): once a day. GAME TUNING */
export const AUTO_EVERY_MS = 24 * 60 * 60 * 1000;
/** The most a pack's file may hold (characters): far past any pack of data; anything bigger isn't one. GAME TUNING */
export const MOST_PACK_CHARS = 4_000_000;
/** The most the list may hold (characters). GAME TUNING */
export const MOST_INDEX_CHARS = 400_000;

// ============================================================
// 📃 The site's list
// ============================================================

/** A pack on the site's list. */
export interface PackIndexEntry {
  id: string;
  name: string;
  icon: string;
  version: number;
  what: string;
  by: string;
  /** Its file in packs/ ("pf.starter-mechanics.json"). */
  file: string;
  /** Its file's size in bytes (UTF-8), as the site serves it. */
  bytes: number;
  /** A hash of its file's text (packFileHash). */
  hash: string;
  /** Other packs it needs, and their least version. */
  needs: { id: string; version: number }[];
}

/** The site's list (public/packs/index.json). */
export interface PackIndex {
  format: typeof PACKS_FORMAT;
  version: number;
  /** When it was last changed (a date: "2026-12-01"). */
  updated: string;
  packs: PackIndexEntry[];
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const str = (x: unknown) => (typeof x === 'string' ? x : '');
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** A pack's id on the list: letters, digits, '.', '_' and '-' ("pf.starter-mechanics"). */
const PACK_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
/** A pack's file: a name in packs/ itself, ending .json -- never a path (no '/', no '..'). */
const PACK_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.json$/;
const HASH = /^[0-9a-z]+\.[0-9a-z]+$/;

/**
 * A hash of a pack file's text: its length and its 64-bit fingerprint (home/library.ts fingerprint, as Your games
 * key their bytes) -- for telling a file that arrived whole from one cut short or changed, not for secrets.
 */
export function packFileHash(text: string): string {
  return `${text.length.toString(36)}.${fingerprint(text)}`;
}

/** A text's size in bytes, as UTF-8 (what the site serves). */
export function utf8Bytes(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length && (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

/** What reading the list found. */
export interface IndexRead {
  /** The list (its entries that could be read); null: it isn't one. */
  index: PackIndex | null;
  /** What couldn't be read, in words (the rest still came in). */
  problems: string[];
}

/** The site's list read from its text: its entries checked one by one (a broken one is left out and said). */
export function readPackIndex(text: string): IndexRead {
  const none = (why: string): IndexRead => ({ index: null, problems: [why] });
  if (typeof text !== 'string' || !text.trim()) return none('The list of packs is empty.');
  if (text.length > MOST_INDEX_CHARS) return none('The list of packs is far too big to be one.');
  let x: unknown;
  try { x = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { return none('The list of packs isn’t JSON text.'); }
  if (!isObj(x) || x.format !== PACKS_FORMAT) return none('It isn’t a list of PocketForge packs.');
  const problems: string[] = [];
  const v = Number.isInteger(x.version) ? (x.version as number) : 1;
  if (v > PACKS_INDEX_VERSION) problems.push(`The list was made for a newer PocketForge (list version ${v}): what this one could read is shown. Update PocketForge for the rest.`);
  const packs: PackIndexEntry[] = [];
  const seen = new Set<string>();
  (Array.isArray(x.packs) ? x.packs : []).forEach((e, i) => {
    const bad = (why: string) => problems.push(`The list’s pack ${i + 1}${isObj(e) && typeof e.id === 'string' ? ` (“${e.id}”)` : ''} was left out: ${why}.`);
    if (!isObj(e)) return bad('it isn’t a pack');
    if (typeof e.id !== 'string' || !PACK_ID.test(e.id)) return bad('its id isn’t one');
    if (typeof e.name !== 'string' || !e.name.trim()) return bad('it has no name');
    if (!Number.isInteger(e.version) || (e.version as number) < 1) return bad('its version isn’t a whole number from 1');
    if (typeof e.file !== 'string' || !PACK_FILE.test(e.file) || e.file.includes('..')) return bad('its file isn’t a .json in packs/');
    if (!Number.isInteger(e.bytes) || (e.bytes as number) < 0) return bad('its size isn’t a number of bytes');
    if (typeof e.hash !== 'string' || !HASH.test(e.hash)) return bad('it has no hash to check its file by');
    const needs = e.needs === undefined ? [] : e.needs;
    if (!Array.isArray(needs) || !needs.every((n) => isObj(n) && typeof n.id === 'string' && PACK_ID.test(n.id) && Number.isInteger(n.version) && (n.version as number) >= 1)) {
      return bad('what it needs isn’t a list of packs and versions');
    }
    if (seen.has(e.id)) return bad('it’s on the list twice (the first is kept)');
    seen.add(e.id);
    packs.push({
      id: e.id, name: e.name.trim(), icon: str(e.icon).trim() || '📦', version: e.version as number, what: str(e.what).trim(),
      by: str(e.by).trim() || 'PocketForge', file: e.file, bytes: e.bytes as number, hash: e.hash,
      needs: (needs as { id: string; version: number }[]).map((n) => ({ id: n.id, version: n.version })),
    });
  });
  return { index: { format: PACKS_FORMAT, version: v, updated: str(x.updated), packs }, problems };
}

// ============================================================
// ✅ What a pack needs to be kept
// ============================================================

/** What's wrong with a pack read from its file (none: it can be kept). Every part is checked as My Library checks
 *  it (items.ts checkItem: a vocabulary pack passes checkPack), and a mechanic as it's checked before it's put on a
 *  node (checkMechanic with the changes there are; its ⚠️ warnings left out). In words. */
export function packProblems(pack: ForgePack): string[] {
  const out: string[] = [];
  const label = itemLabel('pack', pack);
  for (const p of checkItem('pack', pack)) out.push(`${label}: ${p}`);
  if (out.length) return out;
  const seen = new Set<string>();
  for (const part of packParts(pack)) {
    const d = part.data as unknown as Record<string, unknown>;
    const what = itemLabel(part.kind, part.data);
    const key = `${part.kind}\u0000${String(d.id)}`;
    if (seen.has(key)) out.push(`${what} is in it twice`);
    seen.add(key);
    for (const p of checkItem(part.kind, part.data)) out.push(`${what}: ${p}`);
    if (part.kind === 'mechanic') {
      for (const p of checkMechanic(part.data as MechanicDef, { opKinds: OP_KINDS })) if (!isWarning(p)) out.push(p);
    }
  }
  // (a part that isn't a mechanic, a workflow or a vocabulary pack: packParts leaves it out, so it's said here)
  for (const k of ['mechanics', 'workflows', 'words'] as const) {
    const list = (pack as unknown as Record<string, unknown>)[k];
    if (Array.isArray(list)) list.forEach((x, i) => { if (!isObj(x)) out.push(`${label}: its ${k} ${i + 1} isn’t one`); });
  }
  return out;
}

/** Where in a pack fields that look like credentials are (none: it's clear). */
export function packCredentials(pack: unknown): string[] {
  return scrubCredentials(pack).dropped;
}

// ============================================================
// 🗺 The plan: each pack on the site against what's kept here
// ============================================================

/** A pack on the site against this device: NEW (not here), NEWER (an update), SAME, OLDER (here's is newer). */
export type PackStatus = 'new' | 'newer' | 'same' | 'older';

/** One thing a pack needs, and whether it's here. */
export interface NeedState {
  id: string;
  /** Its least version. */
  version: number;
  /** Its name (the site's, or the kept one's; its id when neither knows it). */
  name: string;
  /** The version kept here (null: none). */
  has: number | null;
  met: boolean;
  /** The site has it, at that version or newer (so it can be installed first). */
  onSite: boolean;
}

/** A pack on the site, and what installing or updating it would be. */
export interface PackPlanEntry {
  entry: PackIndexEntry;
  status: PackStatus;
  /** The version kept here (null: not installed). */
  installed: number | null;
  needs: NeedState[];
  needsMet: boolean;
  /** Rolled back from this version: automatic updates skip it, and anything not newer than it. */
  held?: number;
}

/** Each kept pack's newest version, by id. */
function newestVersions(kept: LibraryItem[]): Map<string, LibraryItem> {
  const out = new Map<string, LibraryItem>();
  for (const it of kept) {
    if (it.kind !== 'pack') continue;
    const n = out.get(it.id);
    if (!n || it.version > n.version) out.set(it.id, it);
  }
  return out;
}

/** The needs of a pack, against what's kept (and what's on the site). */
export function needsOf(needs: { id: string; version: number }[], kept: LibraryItem[], index: PackIndex | null): NeedState[] {
  const newest = newestVersions(kept);
  return (needs ?? []).map((n) => {
    const k = newest.get(n.id);
    const site = index?.packs.find((e) => e.id === n.id);
    return {
      id: n.id, version: n.version, name: k?.name ?? site?.name ?? n.id,
      has: k ? k.version : null, met: !!k && k.version >= n.version, onSite: !!site && site.version >= n.version,
    };
  });
}

/** The plan (pure): every pack on the site's list against the packs kept (`kept`: the library's 'pack' items, every
 *  version), in the list's order. `held`: versions rolled back from. */
export function planOf(index: PackIndex, kept: LibraryItem[], held: Record<string, number> = {}): PackPlanEntry[] {
  const newest = newestVersions(kept);
  return index.packs.map((entry) => {
    const k = newest.get(entry.id);
    const installed = k ? k.version : null;
    const status: PackStatus = installed === null ? 'new' : entry.version > installed ? 'newer' : entry.version === installed ? 'same' : 'older';
    const needs = needsOf(entry.needs, kept, index);
    const out: PackPlanEntry = { entry, status, installed, needs, needsMet: needs.every((n) => n.met) };
    if (held[entry.id] !== undefined) out.held = held[entry.id];
    return out;
  });
}

/** A pack kept here that came from the site (or is on its list). */
export interface InstalledPack {
  id: string;
  /** The newest version kept: what's in use. */
  item: LibraryItem;
  pack: ForgePack;
  version: number;
  /** The version kept as a backup (the one before), null: none. */
  backup: number | null;
  /** The site's entry for it (from the last list read), null: not on the site's list. */
  site: PackIndexEntry | null;
  status: PackStatus | null;
  /** Rolled back from this version. */
  held?: number;
}

/** The packs kept here that are the site's (on its list, or kept from 'official'), by name (pure). */
export function installedOf(kept: LibraryItem[], index: PackIndex | null, held: Record<string, number> = {}): InstalledPack[] {
  const byId = new Map<string, LibraryItem[]>();
  for (const it of kept) if (it.kind === 'pack') { const l = byId.get(it.id) ?? []; l.push(it); byId.set(it.id, l); }
  const out: InstalledPack[] = [];
  for (const [id, list] of byId) {
    const site = index?.packs.find((e) => e.id === id) ?? null;
    if (!site && !list.some((it) => it.source === 'official')) continue;
    list.sort((a, b) => b.version - a.version);
    const item = list[0];
    const p: InstalledPack = {
      id, item, pack: item.data as ForgePack, version: item.version, backup: list[1]?.version ?? null, site,
      status: site ? (site.version > item.version ? 'newer' : site.version === item.version ? 'same' : 'older') : null,
    };
    if (held[id] !== undefined) p.held = held[id];
    out.push(p);
  }
  return out.sort((a, b) => a.item.name.localeCompare(b.item.name));
}

// ============================================================
// 🗣 In words (the screen's, and the results')
// ============================================================

/** What's in a pack, in a line: "13 mechanics: Heal over time, Damage on touch, … · 1 vocabulary pack: More words". */
export function contentsWords(pack: ForgePack, most = 4): string {
  const part = (list: unknown, one: string, many?: string) => {
    const names = (Array.isArray(list) ? list : []).filter(isObj).map((x) => str(x.name).trim() || str(x.id));
    if (!names.length) return '';
    return `${count(names.length, one, many)}: ${names.slice(0, most).join(', ')}${names.length > most ? ', …' : ''}`;
  };
  return [part(pack.mechanics, 'mechanic'), part(pack.workflows, 'workflow'), part(pack.words, 'vocabulary pack')].filter(Boolean).join(' · ') || 'nothing in it yet';
}

/** How many things a pack brings: "13 mechanics", "1 vocabulary pack and 2 mechanics". */
function thingsWords(pack: ForgePack): string {
  const n = (list: unknown) => (Array.isArray(list) ? list.filter(isObj).length : 0);
  const parts = [
    n(pack.mechanics) && count(n(pack.mechanics), 'mechanic'),
    n(pack.workflows) && count(n(pack.workflows), 'workflow'),
    n(pack.words) && count(n(pack.words), 'vocabulary pack'),
  ].filter(Boolean) as string[];
  return parts.length ? parts.join(', ') : 'nothing';
}

/** A plan entry's state in words, for its card. */
export function statusWords(p: { status: PackStatus | null; installed?: number | null; version?: number; entry?: PackIndexEntry; site?: PackIndexEntry | null; held?: number }): string {
  const site = p.entry ?? p.site ?? null;
  const here = p.installed ?? p.version ?? null;
  if (!site) return 'Not on the PocketForge site’s list any more: it keeps working here.';
  switch (p.status) {
    case 'new': return `On the site: v${site.version}, ${sizeText(site.bytes)}.`;
    case 'newer': return `v${site.version} is on the site (you have v${here})${p.held !== undefined && site.version <= p.held ? ` — rolled back from v${p.held}: automatic updates skip it` : ''}.`;
    case 'same': return `Up to date (v${here}).`;
    case 'older': return `You have v${here}, newer than the site’s v${site.version}: kept (never a downgrade).`;
    default: return '';
  }
}

/** What a pack needs that isn't here, in words (null: nothing). */
export function needWords(needs: NeedState[]): string | null {
  const missing = needs.filter((n) => !n.met);
  if (!missing.length) return null;
  return `Needs ${missing.map((n) => `📦 ${n.name} v${n.version}${n.has !== null ? ` (you have v${n.has})` : ''}${n.onSite ? '' : ' — not on the site'}`).join(', ')}.`;
}

/** When the site was last asked, in words. */
export function checkedWords(at: number | null, now = Date.now()): string {
  return at ? `Checked ${agoText(at, now)}.` : 'Not checked yet.';
}

// ============================================================
// 📦 The pack manager
// ============================================================

/** What fetch gives back (the parts the manager reads): a browser's Response, or a test's stand-in. */
export interface FetchAnswer { ok: boolean; status: number; text(): Promise<string> }
/** fetch(), or a stand-in for tests. */
export type PackFetch = (url: string, init?: { cache?: RequestCache; signal?: AbortSignal; credentials?: RequestCredentials }) => Promise<FetchAnswer>;
/** Where the settings are kept: localStorage, or a stand-in. */
export interface SettingsStore { getItem(key: string): string | null; setItem(key: string, value: string): void }

/** What the manager is made from. Left out: the browser's own. */
export interface PackManagerOptions {
  /** 📚 My Library (editor/libraryLink.ts library()). */
  library: Library | Promise<Library>;
  /** fetch() (left out: the browser's). */
  fetch?: PackFetch;
  /** The clock, ms since 1970. */
  now?: () => number;
  /** Where the site is (the folder packs/ is in): left out, packsBase(). */
  base?: string;
  /** Where the switch and what's kept between visits go: left out, localStorage (or memory where there's none). */
  settings?: SettingsStore;
  /** Whether the device says it's online (left out: navigator.onLine). */
  online?: () => boolean;
  /** How long the site is waited for (ms): left out, FETCH_WAIT_MS. */
  waitMs?: number;
}

/** What asking the site for its list found. */
export interface PackCheck {
  /** The site answered with a list. */
  ok: boolean;
  /** No network, or no answer in time (the packs here keep working). */
  offline: boolean;
  /** What happened, in words. */
  words: string;
  /** More, in words (entries of the list left out…). */
  problems: string[];
  /** The list: the site's now, or (not ok) the one read last time -- null: never read. */
  index: PackIndex | null;
  /** The plan against what's kept (from `index`). */
  plan: PackPlanEntry[];
  /** When the list was last read from the site (null: never). */
  checkedAt: number | null;
}

/** What an install, an update, a rollback or an uninstall did. */
export interface PackDone {
  /** It happened (or there was nothing to do: `changed` false). */
  ok: boolean;
  /** Something in My Library changed. */
  changed: boolean;
  id: string;
  /** What happened, in a line. */
  words: string;
  /** More, in words: what was refused, things kept as they were. */
  problems: string[];
  /** The version kept now (null: none -- uninstalled). */
  version?: number | null;
  /** The version before. */
  from?: number | null;
  /** It couldn't reach the site. */
  offline?: boolean;
  /** Packs it needed that were installed first. */
  installedFirst?: string[];
}

/** What an automatic run did. */
export interface AutoResult {
  /** It asked the site. */
  ran: boolean;
  /** Why it didn't, or didn't finish: switched off, already today, offline, the site's trouble. */
  why?: 'off' | 'today' | 'offline' | 'site';
  /** The updates it made (and tried). */
  updated: PackDone[];
  words: string;
}

/** What the screen shows, read without the network: what's kept, and the list read last. */
export interface PacksView {
  installed: InstalledPack[];
  /** The packs on the site's list (read last), with the plan. */
  plan: PackPlanEntry[];
  index: PackIndex | null;
  checkedAt: number | null;
  auto: boolean;
}

/** What's kept between visits (STATE_KEY). */
interface KeptState {
  /** When the site's list was last read. */
  checkedAt?: number;
  /** The list read last. */
  index?: PackIndex;
  /** When automatic updates last asked the site. */
  autoAt?: number;
  /** Versions rolled back from, by pack id. */
  held?: Record<string, number>;
}

/** Where the packs' folder is: the site the app was opened from, or (opened from a file) the PocketForge site. */
export function packsBase(loc: { protocol: string; href: string } | undefined = (globalThis as { location?: Location }).location): string {
  try { if (loc && /^https?:$/.test(loc.protocol)) return new URL('./', loc.href).href; } catch { /* (an odd address: the site) */ }
  return PACKS_SITE;
}

/** Settings in memory (where there's no localStorage: tests, a locked-down browser). */
export function memorySettings(): SettingsStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } };
}

/** localStorage, wrapped so that a browser that refuses it (Safari's private browsing) only costs what's kept. */
function browserSettings(): SettingsStore {
  const mem = memorySettings();
  const ls = (globalThis as { localStorage?: Storage }).localStorage;
  return {
    getItem: (k) => { try { return ls ? ls.getItem(k) : mem.getItem(k); } catch { return mem.getItem(k); } },
    setItem: (k, v) => { try { if (ls) ls.setItem(k, v); else mem.setItem(k, v); } catch { mem.setItem(k, v); } },
  };
}

/** The words for "no signal". */
export const OFFLINE_WORDS = '📴 You’re offline: the packs you have keep working. ↻ Check again when you have signal.';

/** A pack's records that the manager may let go: the site's ('official') or a pack's own -- never the maker's own
 *  ('mine') or a game's ('project:…'). */
const isPacks = (source: string) => source === 'official' || source.startsWith('pack:');
/** One version of one thing, as a key. */
const partKey = (kind: LibraryKind, id: string, version: number) => `${kind}\u0000${id}\u0000${version}`;

type Got = { text: string } | { offline: true; why: string } | { status: number };

/** 📦 The pack manager (see the top). Its changes happen one at a time, in order. */
export class PackManager {
  private readonly opts: PackManagerOptions;
  private readonly settings: SettingsStore;
  private q: Promise<unknown> = Promise.resolve();
  /** The list read from the site in this visit (an install uses it; the screen reads it again as it opens). */
  private fresh: PackIndex | null = null;

  constructor(opts: PackManagerOptions) {
    this.opts = opts;
    this.settings = opts.settings ?? browserSettings();
  }

  private now() { return (this.opts.now ?? Date.now)(); }
  private lib() { return Promise.resolve(this.opts.library); }
  /** Whether the device says it's online (navigator.onLine, or the option): the screen dims what needs the site. */
  isOnline(): boolean {
    try { return this.opts.online ? this.opts.online() : typeof navigator === 'undefined' || navigator.onLine !== false; } catch { return true; }
  }
  private online() { return this.isOnline(); }
  private get waitMs() { return this.opts.waitMs ?? FETCH_WAIT_MS; }
  /** A file in the packs' folder, as an address. */
  url(file: string): string {
    let base = this.opts.base ?? packsBase();
    if (!base.endsWith('/')) base += '/';
    return new URL(PACKS_DIR + file, base).href;
  }

  private run<T>(job: () => Promise<T>): Promise<T> {
    const r = this.q.then(job);
    this.q = r.then(() => undefined, () => undefined);
    return r;
  }

  // ---------- kept between visits ----------
  private state(): KeptState {
    try { const x = JSON.parse(this.settings.getItem(STATE_KEY) ?? '{}'); return isObj(x) ? (x as KeptState) : {}; } catch { return {}; }
  }
  private keep(change: (s: KeptState) => void) {
    const s = this.state();
    change(s);
    try { this.settings.setItem(STATE_KEY, JSON.stringify(s)); } catch { /* (only what's kept is lost) */ }
  }
  /** Versions rolled back from, by pack id. */
  held(): Record<string, number> { const h = this.state().held; return isObj(h) ? (h as Record<string, number>) : {}; }
  /** When the site's list was last read (null: never). */
  lastChecked(): number | null { const t = this.state().checkedAt; return typeof t === 'number' ? t : null; }
  /** The list read last (this visit's, or the one kept from before; null: never read). */
  lastIndex(): PackIndex | null {
    if (this.fresh) return this.fresh;
    const kept = this.state().index;
    return kept ? readPackIndex(JSON.stringify(kept)).index : null;
  }

  // ---------- the automatic switch ----------
  /** Automatic updates: on unless switched off. */
  autoOn(): boolean { return this.settings.getItem(AUTO_KEY) !== '0'; }
  setAuto(on: boolean): void { try { this.settings.setItem(AUTO_KEY, on ? '1' : '0'); } catch { /* (only the switch is lost) */ } }

  // ---------- the network ----------
  /** A file from the site: its text, or why not (offline, no answer in time, or the site's answer). Never throws. */
  private async get(url: string): Promise<Got> {
    if (!this.online()) return { offline: true, why: OFFLINE_WORDS };
    const f = this.opts.fetch ?? ((u: string, init?: RequestInit) => fetch(u, init));
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<'late'>((resolve) => { timer = setTimeout(() => resolve('late'), this.waitMs); });
    try {
      const res = await Promise.race([f(url, { cache: 'no-store', credentials: 'omit', ...(ctl ? { signal: ctl.signal } : {}) }), late]);
      if (res === 'late') {
        ctl?.abort();
        return { offline: true, why: `📴 The PocketForge site didn’t answer in ${Math.round(this.waitMs / 1000)} s (a weak signal?). The packs you have keep working: try again in a moment.` };
      }
      if (!res.ok) return { status: res.status };
      const text = await Promise.race([res.text(), late]);
      if (text === 'late') { ctl?.abort(); return { offline: true, why: '📴 The signal dropped while the file was coming: nothing was changed. Try again in a moment.' }; }
      return { text };
    } catch {
      return { offline: true, why: this.online() ? '📴 The PocketForge site couldn’t be reached (no signal?). The packs you have keep working.' : OFFLINE_WORDS };
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  // ---------- ↻ checking ----------
  /** ↻ Ask the site for its list (never throws: offline is said in words). */
  checkForUpdates(): Promise<PackCheck> { return this.run(() => this.checkNow()); }

  private async checkNow(): Promise<PackCheck> {
    const lib = await this.lib();
    const kept = await lib.list('pack');
    const held = this.held();
    const answer = (ok: boolean, offline: boolean, words: string, problems: string[], index: PackIndex | null): PackCheck => ({
      ok, offline, words, problems, index, plan: index ? planOf(index, kept, held) : [], checkedAt: this.lastChecked(),
    });
    const got = await this.get(this.url('index.json'));
    if ('offline' in got) return answer(false, true, got.why, [], this.lastIndex());
    if ('status' in got) return answer(false, false, `⚠️ The PocketForge site answered ${got.status}: it has no list of packs there right now. The packs you have keep working.`, [], this.lastIndex());
    const read = readPackIndex(got.text);
    if (!read.index) return answer(false, false, `⚠️ The list of packs from the site couldn’t be read: ${read.problems[0]} The packs you have keep working.`, read.problems.slice(1), this.lastIndex());
    this.fresh = read.index;
    const at = this.now();
    this.keep((s) => { s.checkedAt = at; s.index = read.index!; });
    const plan = planOf(read.index, kept, held);
    const n = plan.length, fresh = plan.filter((p) => p.status === 'new').length, newer = plan.filter((p) => p.status === 'newer').length;
    const words = !n ? '✅ Checked: the site has no packs yet.'
      : `✅ Checked: ${count(n, 'pack')} on the site${fresh ? ` · ${fresh} new` : ''}${newer ? ` · ${count(newer, 'update')}` : ''}${!fresh && !newer ? ' · everything you have is up to date' : ''}.`;
    return { ok: true, offline: false, words, problems: read.problems, index: read.index, plan, checkedAt: at };
  }

  /** The list for an install: this visit's, or asked for now. */
  private async listNow(): Promise<PackCheck | PackIndex> {
    if (this.fresh) return this.fresh;
    const c = await this.checkNow();
    return c.ok && c.index ? c.index : c;
  }

  // ---------- 👀 what the screen shows (no network) ----------
  /** What's kept and the list read last: what the screen shows, online or not. */
  view(): Promise<PacksView> {
    return this.run(async () => {
      const lib = await this.lib();
      const kept = await lib.list('pack');
      const index = this.lastIndex();
      const held = this.held();
      return { installed: installedOf(kept, index, held), plan: index ? planOf(index, kept, held) : [], index, checkedAt: this.lastChecked(), auto: this.autoOn() };
    });
  }

  // ---------- ⤓ installing and updating ----------
  /** ⤓ Install a pack from the site (or bring it up to the site's version). `withNeeds`: what it needs that isn't
   *  here is installed first (from the site); without it, a pack whose needs aren't here is refused in words. */
  install(id: string, opts: { withNeeds?: boolean } = {}): Promise<PackDone> {
    return this.run(() => this.installNow(id, 'install', { withNeeds: !!opts.withNeeds, auto: false }, new Set([id])));
  }

  /** ⤓ Update an installed pack to the site's newer version (the one it replaces is kept as the backup). */
  update(id: string): Promise<PackDone> {
    return this.run(() => this.installNow(id, 'update', { withNeeds: false, auto: false }, new Set([id])));
  }

  private async installNow(id: string, how: 'install' | 'update', opts: { withNeeds: boolean; auto: boolean }, seen: Set<string>): Promise<PackDone> {
    const refuse = (words: string, more: Partial<PackDone> = {}): PackDone => ({ ok: false, changed: false, id, words, problems: [], ...more });
    const lib = await this.lib();
    const list = await this.listNow();
    if (!('packs' in list)) return refuse(list.words, { offline: list.offline });
    const entry = list.packs.find((e) => e.id === id);
    if (!entry) return refuse(`📦 “${id}” isn’t on the PocketForge site’s list.`);
    const name = `${entry.icon} ${entry.name}`;
    let kept = await lib.list('pack');
    const has = newestVersions(kept).get(id)?.version ?? null;
    if (how === 'update' && has === null) return refuse(`${name} isn’t installed: ⤓ Install it first.`);
    if (has !== null && entry.version === has) return { ok: true, changed: false, id, words: `${name} is up to date (v${has}).`, problems: [], version: has, from: has };
    if (has !== null && entry.version < has) return refuse(`${name}: you have v${has}, newer than the site’s v${entry.version}. It’s kept (never a downgrade).`, { version: has, from: has });

    // what it needs: here already, installed first (asked for), or refused
    const installedFirst: string[] = [];
    const needsHere = async (needs: { id: string; version: number }[]): Promise<PackDone | null> => {
      for (const n of needsOf(needs, kept, list)) {
        if (n.met) continue;
        if (opts.withNeeds && n.onSite && !seen.has(n.id)) {
          seen.add(n.id);
          const r = await this.installNow(n.id, n.has === null ? 'install' : 'update', opts, seen);
          if (!r.ok) return refuse(`${name} wasn’t installed: it needs 📦 ${n.name} v${n.version}, which couldn’t be installed (${r.words})`, { problems: r.problems, offline: r.offline });
          installedFirst.push(n.id);
          kept = await lib.list('pack');
          continue;
        }
        const why = n.has !== null ? `you have v${n.has}` : 'it isn’t installed';
        return refuse(`${name} needs 📦 ${n.name} v${n.version} or newer (${why})${n.onSite ? ': install it first' : ', and the site doesn’t have it'}. Nothing was changed.`);
      }
      return null;
    };
    const first = await needsHere(entry.needs);
    if (first) return first;

    // its file: fetched, its size and hash checked, read (never run), refused whole if anything in it looks like a key,
    // and checked. (What it needed and was installed first stays: said so.)
    const unchanged = () => (installedFirst.length ? `Only what it needed was installed (${installedFirst.join(', ')}).` : 'Nothing was changed.');
    const stop = (words: string, more: Partial<PackDone> = {}) => refuse(words, { installedFirst, changed: installedFirst.length > 0, ...more });
    const got = await this.get(this.url(entry.file));
    if ('offline' in got) return stop(installedFirst.length ? `${got.why} ${unchanged()}` : got.why, { offline: true });
    if ('status' in got) return stop(`⚠️ ${name} couldn’t be fetched: the site answered ${got.status}. ${unchanged()}`);
    const text = got.text;
    const again = '↻ Check for updates and try again.';
    if (text.length > MOST_PACK_CHARS) return stop(`⚠️ ${name}’s file is far too big to be a pack: refused. ${unchanged()}`);
    const bytes = utf8Bytes(text);
    if (bytes !== entry.bytes) return stop(`⚠️ ${name} arrived as ${bytes} bytes, but the list says ${entry.bytes}: it didn’t arrive whole, or it changed since the list was read. Refused. ${unchanged()} ${again}`);
    if (packFileHash(text) !== entry.hash) return stop(`⚠️ ${name} isn’t what the list says it is (its hash doesn’t match): refused. ${unchanged()} ${again}`);
    let pack: ForgePack;
    try { pack = JSON.parse(text.replace(/^\uFEFF/, '')) as ForgePack; } catch { return stop(`⚠️ ${name}’s file isn’t JSON text: refused. ${unchanged()}`); }
    if (kindOfData(pack) !== 'pack') return stop(`⚠️ ${name}’s file isn’t a Forge Pack: refused. ${unchanged()}`);
    if (pack.id !== entry.id || pack.version !== entry.version) {
      return stop(`⚠️ ${name}’s file is “${String(pack.id)}” v${String(pack.version)}, not what the list says (${entry.id} v${entry.version}): refused. ${unchanged()} ${again}`);
    }
    const secrets = packCredentials(pack);
    if (secrets.length) {
      const names = [...new Set(secrets.map(fieldOf))].slice(0, 4).join(', ');
      return stop(`🔑 ${name} holds ${secrets.length === 1 ? 'a field that looks' : `${secrets.length} fields that look`} like a key or a password (${names}): refused — keys never travel in packs. ${unchanged()}`, { problems: secrets });
    }
    const bad = packProblems(pack);
    if (bad.length) return stop(`⚠️ ${name} wasn’t installed: ${bad.length === 1 ? 'a part of it doesn’t' : `${bad.length} things in it don’t`} pass PocketForge’s checks. ${unchanged()}`, { problems: bad });
    const later = await needsHere(Array.isArray(pack.needs) ? pack.needs : []);
    if (later) return later;

    // kept, all at once: the pack from 'official', its parts from 'pack:<its id>'
    const now = this.now();
    let problems: string[];
    try { problems = (await lib.importText(libraryFileText([itemOf('pack', pack, 'official', now)], now))).problems; }
    catch (e) { return stop(`⚠️ ${name} couldn’t be kept: ${(e as Error)?.message || e} ${unchanged()}`); }

    // the version it replaced is the backup; anything older than that is let go
    let pruned = 0;
    if (has !== null) {
      const all = await lib.list();
      const older = all.filter((it) => it.kind === 'pack' && it.id === id && it.version < has && isPacks(it.source));
      if (older.length) pruned = (await this.letGo(lib, all, older, id, false)).parts.length;
    }
    if (!opts.auto) this.keep((s) => { if (s.held) delete s.held[id]; });
    const words = has === null
      ? `📦 ${name} v${entry.version} installed: ${thingsWords(pack)} in 📚 My Library.${installedFirst.length ? ` (${installedFirst.length === 1 ? 'What it needed was' : 'What it needed were'} installed first.)` : ''}`
      : `📦 ${name} updated: v${has} → v${entry.version}. v${has} is kept as a backup (↺ Roll back).${pruned ? ` (${count(pruned, 'thing')} only an older version had ${pruned === 1 ? 'was' : 'were'} let go.)` : ''}`;
    return { ok: true, changed: true, id, words, problems, version: entry.version, from: has, installedFirst };
  }

  // ---------- ↺ rolling back ----------
  /** ↺ Back to the backup (the version before): the newer one, and what only it brought, let go; automatic updates
   *  then skip that version. */
  rollback(id: string): Promise<PackDone> {
    return this.run(async () => {
      const lib = await this.lib();
      const all = await lib.list();
      const versions = all.filter((it) => it.kind === 'pack' && it.id === id).sort((a, b) => b.version - a.version);
      const refuse = (words: string): PackDone => ({ ok: false, changed: false, id, words, problems: [] });
      if (!versions.length) return refuse(`📦 “${id}” isn’t installed.`);
      const [current, backup] = versions;
      const name = `${current.icon} ${current.name}`;
      if (!backup) return refuse(`${name} has no backup to go back to (only v${current.version} is kept).`);
      if (!isPacks(current.source)) return refuse(`${name} v${current.version} is kept as yours: it isn’t rolled back.`);
      // (another pack that needs this one at the newer version)
      const needing = [...newestVersions(all).values()].filter((p) => p.id !== id && ((p.data as ForgePack).needs ?? []).some((n) => n.id === id && n.version > backup.version));
      if (needing.length) return refuse(`${name} can’t go back to v${backup.version}: ${needing.map((p) => `📦 ${p.name}`).join(', ')} ${needing.length === 1 ? 'needs' : 'need'} v${current.version}. Uninstall ${needing.length === 1 ? 'it' : 'them'} first.`);
      let problems: string[] = [];
      try {
        // (the backup's parts brought back, should any have gone; those kept are the same and stay as they are)
        problems = (await lib.importText(libraryFileText([backup], this.now()))).problems;
        await this.letGo(lib, await lib.list(), [current], id, false);
      } catch (e) {
        return { ...refuse(`⚠️ ${name} couldn’t be rolled back: ${(e as Error)?.message || e}`), problems };
      }
      this.keep((s) => { s.held = { ...(isObj(s.held) ? s.held : {}), [id]: current.version }; });
      return {
        ok: true, changed: true, id, problems, version: backup.version, from: current.version,
        words: `↺ ${name} is back to v${backup.version}; v${current.version} was let go. Automatic updates skip v${current.version} (⤓ Update brings it back).`,
      };
    });
  }

  // ---------- 🗑 uninstalling ----------
  /** 🗑 Uninstall a pack: every version of it, and what only it brought (never the maker's own things, never a game:
   *  each game carries the mechanics it uses). Refused while another pack needs it. */
  uninstall(id: string): Promise<PackDone> {
    return this.run(async () => {
      const lib = await this.lib();
      const all = await lib.list();
      const versions = all.filter((it) => it.kind === 'pack' && it.id === id).sort((a, b) => b.version - a.version);
      const refuse = (words: string): PackDone => ({ ok: false, changed: false, id, words, problems: [] });
      if (!versions.length) return refuse(`📦 “${id}” isn’t installed.`);
      const name = `${versions[0].icon} ${versions[0].name}`;
      const needing = [...newestVersions(all).values()].filter((p) => p.id !== id && ((p.data as ForgePack).needs ?? []).some((n) => n.id === id));
      if (needing.length) return refuse(`${name} is needed by ${needing.map((p) => `📦 ${p.name}`).join(', ')}: uninstall ${needing.length === 1 ? 'that' : 'those'} first.`);
      const going = versions.filter((v) => isPacks(v.source));
      if (!going.length) return refuse(`${name} is kept as yours: it isn’t uninstalled here (📚 My Library can remove it).`);
      let gone: { parts: string[]; mine: number };
      try { gone = await this.letGo(lib, all, going, id, going.length === versions.length); }
      catch (e) { return refuse(`⚠️ ${name} couldn’t be uninstalled: ${(e as Error)?.message || e}`); }
      this.keep((s) => { if (s.held) delete s.held[id]; });
      const stays = versions.length - going.length;
      return {
        ok: true, changed: true, id, problems: [], version: stays ? versions.find((v) => !isPacks(v.source))!.version : null, from: versions[0].version,
        words: `🗑 ${name} uninstalled: ${count(gone.parts.length, 'thing')} it brought left 📚 My Library.${gone.mine ? ` ${count(gone.mine, 'thing')} of yours stayed.` : ''} Your games keep working: each carries the mechanics it uses.`,
      };
    });
  }

  /**
   * Let pack versions go, and the parts only they brought: a part goes only when it's kept from 'pack:<the pack's
   * id>' and no other pack kept (another version of it among them) has it. `sweep`: also what's kept from
   * 'pack:<id>' that no pack kept has any more (left by a change cut short). Parts first, then the packs: cut short,
   * it can be done again.
   */
  private async letGo(lib: Library, all: LibraryItem[], going: LibraryItem[], id: string, sweep: boolean): Promise<{ parts: string[]; mine: number }> {
    const goingKey = new Set(going.map((p) => `${p.id}\u0000${p.version}`));
    const staying = all.filter((it) => it.kind === 'pack' && !goingKey.has(`${it.id}\u0000${it.version}`));
    const claimed = new Set<string>();
    for (const p of staying) for (const part of packParts(p.data as ForgePack)) {
      const d = part.data as unknown as { id: string; version: number };
      claimed.add(partKey(part.kind, String(d.id), Number(d.version)));
    }
    const records = new Map(all.map((it) => [partKey(it.kind, it.id, it.version), it]));
    const own = packSource(id);
    const drop = new Map<string, LibraryItem>();
    let mine = 0;
    const consider = (key: string) => {
      const rec = records.get(key);
      if (!rec || claimed.has(key) || drop.has(key)) return;
      if (rec.source === own) drop.set(key, rec);
      else if (!isPacks(rec.source)) mine++;
    };
    for (const p of going) for (const part of packParts(p.data as ForgePack)) {
      const d = part.data as unknown as { id: string; version: number };
      consider(partKey(part.kind, String(d.id), Number(d.version)));
    }
    if (sweep) for (const it of all) if (it.kind !== 'pack' && it.source === own) consider(partKey(it.kind, it.id, it.version));
    for (const rec of drop.values()) await lib.remove(rec.kind, rec.id, rec.version);
    for (const p of going) await lib.remove('pack', p.id, p.version);
    return { parts: [...drop.values()].map((r) => itemLabel(r.kind, r.data)), mine };
  }

  // ---------- 🔁 automatic updates ----------
  /**
   * 🔁 Automatic, incremental updates: at most once a day (`force`: now), online, while the switch is on -- the site
   * asked, and each pack installed here that has a newer version there updated (what it needs first), skipping a
   * version rolled back from. Never a new pack, never a downgrade. Never throws.
   */
  autoUpdate(opts: { force?: boolean } = {}): Promise<AutoResult> {
    return this.run(async () => {
      if (!this.autoOn()) return { ran: false, why: 'off', updated: [], words: 'Automatic updates are off.' };
      const last = this.state().autoAt;
      if (!opts.force && typeof last === 'number' && this.now() - last < AUTO_EVERY_MS && this.now() >= last) {
        return { ran: false, why: 'today', updated: [], words: `Automatic updates ran ${agoText(last, this.now())}: next in a day.` };
      }
      if (!this.online()) return { ran: false, why: 'offline', updated: [], words: OFFLINE_WORDS };
      // (nothing of the site's installed: nothing to update, and the site isn't asked)
      const kept = await (await this.lib()).list('pack');
      if (!installedOf(kept, this.lastIndex()).length) return { ran: false, updated: [], words: 'No packs from the site are installed: nothing to update.' };
      const c = await this.checkNow();
      if (!c.ok) {
        // (the site answered, but not with a list: not asked again until tomorrow; no answer: asked again next time)
        if (!c.offline) this.keep((s) => { s.autoAt = this.now(); });
        return { ran: true, why: c.offline ? 'offline' : 'site', updated: [], words: c.words };
      }
      this.keep((s) => { s.autoAt = this.now(); });
      const held = this.held();
      let todo = c.plan.filter((p) => p.status === 'newer' && p.installed !== null && !(held[p.entry.id] !== undefined && p.entry.version <= held[p.entry.id]));
      // (what a pack needs first: one whose needs are among the others waits for them)
      const ordered: PackPlanEntry[] = [];
      while (todo.length) {
        const ready = todo.filter((p) => !p.entry.needs.some((n) => todo.some((o) => o !== p && o.entry.id === n.id)));
        const next = ready.length ? ready : todo; // (needs in a circle: as listed)
        ordered.push(...next);
        todo = todo.filter((p) => !next.includes(p));
      }
      const updated: PackDone[] = [];
      for (const p of ordered) {
        try { updated.push(await this.installNow(p.entry.id, 'update', { withNeeds: false, auto: true }, new Set([p.entry.id]))); }
        catch (e) { updated.push({ ok: false, changed: false, id: p.entry.id, words: `⚠️ ${p.entry.name}: ${(e as Error)?.message || e}`, problems: [] }); }
      }
      const done = updated.filter((u) => u.ok && u.changed);
      const words = !ordered.length ? '✅ Packs are up to date.'
        : `🔁 ${done.length ? `Updated: ${done.map((u) => { const e = c.plan.find((p) => p.entry.id === u.id)!.entry; return `${e.icon} ${e.name} v${u.version}`; }).join(', ')}.` : 'Nothing was updated.'}${updated.length > done.length ? ` ${count(updated.length - done.length, 'update')} couldn’t be made: ${updated.filter((u) => !u.ok).map((u) => u.words).join(' ')}` : ''}`;
      return { ran: true, updated, words };
    });
  }
}

/** 📦 A pack manager (keep one for the app: the screen and automatic updates share it, one change at a time). */
export function packManager(opts: PackManagerOptions): PackManager {
  return new PackManager(opts);
}
