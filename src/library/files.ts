// library/files.ts
// ------------------------------------------------------------
// 📄 MY LIBRARY AS FILES (.pfpack.json): what's kept on a phone can be cleared with the website's data, so things
// travel as files -- to keep, to share, to take to another device. Pure: text in, text out (the screen saves and
// picks the files: libraryScreen.ts).
//
// WRITTEN as:
//   • a LIBRARY FILE (LibraryFile): { format: 'pocketforge-library', version: 1, exportedAt, items } -- things of
//     any kind, each as kept (its savedAt left out);
//   • a FORGE PACK's own JSON (ForgePack): a pack shared as itself.
// READ from either, and also from one thing's own JSON (a mechanic, a workflow, a vocabulary pack) or a game's
// project JSON (the mechanics it carries, from 'project:<its name>'). Whatever comes in:
//   • is cleared of anything that looks like a credential (credentials.ts), and that's said;
//   • is checked (items.ts checkItem: a vocabulary pack passes words/index.ts checkPack): what fails is said, and
//     the rest still comes in;
//   • a Forge Pack brings its parts too, each a thing of its own from 'pack:<its id>';
//   • is taken once: the same thing twice in a file is one, and two different things with the same id and version
//     is the first (the second is said).
// Whether something is kept already, newer or older, is the library's to say (keep.ts importText).
// ------------------------------------------------------------
import type { ForgePack, LibraryFile, LibraryItem, LibraryKind } from './types';
import {
  LIBRARY_KINDS, checkItem, contentHash, defSource, itemLabel, kindOfData, packParts, packSource, projectSource, validSource,
  type LibraryData,
} from './items';
import { fieldOf, scrubCredentials } from './credentials';
import { keyOf } from './store';

export const LIBRARY_FORMAT = 'pocketforge-library';
export const LIBRARY_FILE_VERSION = 1;
/** A library file's name ends so: it's JSON, and Files on an iPhone opens it as such. */
export const FILE_EXT = '.pfpack.json';
/** The most a library file may hold (characters): far past any library's; anything bigger isn't one. */
export const MOST_FILE_CHARS = 40_000_000;

const NOT_ONE = 'This file isn’t a library file (.pfpack.json) or a Forge Pack.';

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const str = (x: unknown) => (typeof x === 'string' ? x : '');

// ============================================================
// ⤓ Writing
// ============================================================

/** Things as a library file's text (each without savedAt; its content cleared of anything like a credential). */
export function libraryFileText(items: LibraryItem[], now = Date.now()): string {
  const file: LibraryFile = {
    format: LIBRARY_FORMAT,
    version: LIBRARY_FILE_VERSION,
    exportedAt: now,
    items: items.map((it) => {
      const data = scrubCredentials(it.data).clean;
      // (named one by one: nothing the store adds -- its key -- goes in the file)
      return { kind: it.kind, id: it.id, version: it.version, name: it.name, icon: it.icon, what: it.what, source: it.source, data, hash: contentHash(it.kind, data) };
    }),
  };
  return JSON.stringify(file, null, 2);
}

/** A Forge Pack as its own JSON (cleared of anything like a credential). */
export function packFileText(pack: ForgePack): string {
  return JSON.stringify(scrubCredentials(pack).clean, null, 2);
}

/** A file's name for a thing: "Heal over time" → Heal-over-time.pfpack.json. */
export function fileNameFor(name: string): string {
  const safe = name.replace(/[^\p{L}\p{N}_\- ]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 60);
  return `${safe || 'My-Library'}${FILE_EXT}`;
}

/** Everything's file name: My-Library-2026-12-01.pfpack.json. */
export function allFileName(now = Date.now()): string {
  const d = new Date(now);
  const two = (n: number) => String(n).padStart(2, '0');
  return `My-Library-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}${FILE_EXT}`;
}

// ============================================================
// ⤒ Reading
// ============================================================

/** One thing read from a file, ready to keep. */
export interface FileEntry {
  kind: LibraryKind;
  /** Its content (cleared, checked; a mechanic's `source` set to where it came from). */
  data: LibraryData;
  source: string;
  hash: string;
  /** It in words: 🧩 “Heal over time” v2. */
  label: string;
}

/** What a file held. */
export interface FileRead {
  /** A library file, a Forge Pack, one thing's own JSON, a game's project, or none of them. */
  what: 'library' | 'pack' | 'thing' | 'game' | 'none';
  /** What can be kept, each once, in the file's order (a pack, then its parts). */
  entries: FileEntry[];
  /** What couldn't be read, or was left out, in words. */
  problems: string[];
}

/** Fields left out as credentials, in words. */
export function credentialWords(label: string, dropped: string[]): string {
  const names = [...new Set(dropped.map(fieldOf))].sort((a, b) => a.localeCompare(b));
  const n = dropped.length;
  return `🔑 ${label}: ${n === 1 ? 'a field that looked' : `${n} fields that looked`} like a key or a password (${names.slice(0, 4).join(', ')}${names.length > 4 ? '…' : ''}) left out — keys never travel in packs.`;
}

/** A thing as it's kept: a mechanic says where it came from (MechanicDef.source; its hash leaves that out). */
export function asKept(kind: LibraryKind, data: LibraryData, source: string): LibraryData {
  if (kind !== 'mechanic' || !isObj(data)) return data;
  const own = defSource(source);
  return (data as { source?: string }).source === own ? data : ({ ...data, source: own } as LibraryData);
}

/** A file's text, read (see the top). */
export function readLibraryText(text: string): FileRead {
  const none = (why: string): FileRead => ({ what: 'none', entries: [], problems: [why] });
  if (typeof text !== 'string' || !text.trim()) return none(`${NOT_ONE} (It’s empty.)`);
  if (text.length > MOST_FILE_CHARS) return none(`${NOT_ONE} (It’s far too big to be one.)`);
  let x: unknown;
  try { x = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { return none(`${NOT_ONE} (It isn’t JSON text.)`); }
  if (!isObj(x)) return none(NOT_ONE);

  const problems: string[] = [];
  const raw: { kind: LibraryKind; data: unknown; source: string }[] = [];
  let what: FileRead['what'];
  if (x.format === LIBRARY_FORMAT) {
    what = 'library';
    if (typeof x.version === 'number' && x.version > LIBRARY_FILE_VERSION) {
      problems.push(`This file was made by a newer PocketForge (library file version ${x.version}): what this one could read came in.`);
    }
    if (!Array.isArray(x.items) || !x.items.length) return { what, entries: [], problems: [...problems, 'This library file has nothing in it.'] };
    x.items.forEach((it, i) => {
      if (!isObj(it) || !LIBRARY_KINDS.includes(it.kind as LibraryKind) || !isObj(it.data)) {
        const kind = isObj(it) && typeof it.kind === 'string' ? ` (a “${it.kind}”)` : '';
        problems.push(`Thing ${i + 1} in the file isn’t one PocketForge knows${kind}: left out.`);
        return;
      }
      raw.push({ kind: it.kind as LibraryKind, data: it.data, source: validSource(it.source) ?? 'mine' });
    });
  } else if (x.format === 'pocketforge') {
    what = 'game';
    const name = str(x.name).trim() || 'a game';
    const ms = Array.isArray(x.mechanics) ? x.mechanics : [];
    if (!ms.length) problems.push(`This is a game (“${name}”), not a library file: it carries no mechanics to keep.`);
    for (const m of ms) raw.push({ kind: 'mechanic', data: m, source: projectSource(name) });
  } else {
    const kind = kindOfData(x);
    if (!kind) return none(NOT_ONE);
    what = kind === 'pack' ? 'pack' : 'thing';
    const source = kind === 'pack' ? packSource(str(x.id)) : (kind === 'mechanic' ? validSource(x.source) : null) ?? 'mine';
    raw.push({ kind, data: x, source });
  }

  const entries: FileEntry[] = [];
  const seen = new Map<string, string>();
  /** One thing: checked, and taken once. False: it failed its checks. */
  const take = (kind: LibraryKind, data: unknown, source: string): boolean => {
    const label = itemLabel(kind, data);
    const bad = checkItem(kind, data);
    if (bad.length) {
      problems.push(`${label} wasn’t taken: ${bad.slice(0, 3).join('; ')}${bad.length > 3 ? ` (and ${bad.length - 3} more)` : ''}.`);
      return false;
    }
    const kept = asKept(kind, data as LibraryData, source);
    const d = kept as unknown as { id: string; version: number };
    const key = keyOf(kind, d.id, d.version);
    const hash = contentHash(kind, kept);
    const was = seen.get(key);
    if (was !== undefined) {
      if (was !== hash) problems.push(`${label} is in this file twice, different each time: the first was taken.`);
      return true;
    }
    seen.set(key, hash);
    entries.push({ kind, data: kept, source, hash, label });
    return true;
  };
  // (the file's own things first, then what its packs bring: a thing that's both -- a library file of a pack and its
  //  parts -- keeps the file's own word for where it came from)
  const packs: ForgePack[] = [];
  for (const r of raw) {
    const { clean, dropped } = scrubCredentials(r.data);
    if (dropped.length) problems.push(credentialWords(itemLabel(r.kind, clean), dropped));
    if (take(r.kind, clean, r.source) && r.kind === 'pack') packs.push(clean as ForgePack);
  }
  for (const pack of packs) for (const part of packParts(pack)) take(part.kind, part.data, packSource(pack.id));
  return { what, entries, problems };
}
