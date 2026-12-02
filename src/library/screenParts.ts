// library/screenParts.ts
// ------------------------------------------------------------
// 📚 THE MY LIBRARY SCREEN'S CHOICES AND WORDS, without a browser (libraryScreen.ts draws them; scripts/test-library.mts
// checks them): the tabs and which tab a thing is on, what a search finds, a card's words, an import's report in
// words, where a thing is used in words, the question asked before removing one, and what's said about where the
// library is kept.
// ------------------------------------------------------------
import type { ForgePack, ImportReport, LibraryItem } from './types';
import type { MechanicDef } from '../mechanics/types';
import type { WorkflowDef } from '../workflows/types';
import type { VocabPack } from '../words/types';
import { groupVersions, isCommand, sourceOf, type ItemGroup } from './items';
import type { UsedIn } from './used';
import { agoText } from '../home/library';

export type LibraryTab = 'mechanics' | 'commands' | 'workflows' | 'words' | 'packs';

export interface TabInfo {
  id: LibraryTab;
  icon: string;
  label: string;
  /** What goes here and how, when there's nothing yet. */
  empty: string;
}

export const LIBRARY_TABS: TabInfo[] = [
  { id: 'mechanics', icon: '🧩', label: 'Mechanics', empty: 'No mechanics yet. A mechanic is a piece of a game kept to use again in any game — heal over time, shoot at the nearest enemy, collect and carry. Save a group of events as a mechanic: its ⋯ menu › 🧩 Save as mechanic. Or ⤒ Import a .pfpack.json.' },
  { id: 'commands', icon: '💬', label: 'Commands', empty: 'No commands yet. A command is a Say it sentence of your own — “heal {amount}” — that makes blocks, or changes the game for you. Save one from the command editor, or ⤒ Import a pack that has some.' },
  { id: 'workflows', icon: '🧭', label: 'Workflows', empty: 'No workflows yet. A workflow is a guided way to build one thing — player controls, health and damage: the assistant asks, then builds it. They come in Forge Packs: ⤒ Import one.' },
  { id: 'words', icon: '📘', label: 'Words', empty: 'No vocabulary packs yet. A vocabulary pack is another way of talking to Say it — plainer English, GameMaker’s names. ⤒ Import one (.pfpack.json).' },
  { id: 'packs', icon: '📦', label: 'Packs', empty: 'No Forge Packs yet. A Forge Pack is a set of mechanics, commands, workflows and words with a version, made to share. ⤒ Import one: its parts show on the other tabs too.' },
];

/** The tab a thing is on (a mechanic with a phrase is a 💬 command). */
export function tabOf(item: LibraryItem): LibraryTab {
  if (item.kind === 'mechanic') return isCommand(item) ? 'commands' : 'mechanics';
  if (item.kind === 'workflow') return 'workflows';
  return item.kind === 'words' ? 'words' : 'packs';
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const arr = <T = unknown>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
/** "1 event", "3 events". */
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listOf = (names: string[], most = 6) => names.slice(0, most).join(', ') + (names.length > most ? ` and ${names.length - most} more` : '');

/** What a search looks through: its name, id, what it does, its search words, a command's phrases, a pack's parts. */
export function searchText(item: LibraryItem): string {
  const d: Record<string, unknown> = isObj(item.data) ? item.data : {};
  const parts: unknown[] = [item.name, item.id, item.what, item.icon, typeof d.words === 'string' ? d.words : ''];
  if (isObj(d.command)) parts.push(...arr(d.command.phrases));
  if (item.kind === 'pack') {
    for (const k of ['mechanics', 'workflows', 'words'] as const) for (const x of arr<Record<string, unknown>>(d[k])) if (isObj(x)) parts.push(x.name, x.id);
    parts.push(d.by);
  }
  return parts.filter((x) => typeof x === 'string' && x).join(' ').toLowerCase();
}

/** Does it have every word searched for? (Nothing searched: yes.) */
export function matches(item: LibraryItem, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = searchText(item);
  return words.every((w) => hay.includes(w));
}

/** The things on a tab that a search finds, each with its versions (found when any version has the words). */
export function itemsFor(items: LibraryItem[], tab: LibraryTab, query = ''): ItemGroup[] {
  return groupVersions(items).filter((g) => tabOf(g.newest) === tab && (matches(g.newest, query) || g.older.some((o) => matches(o, query))));
}

/** How many things each tab shows for a search. */
export function tabCounts(items: LibraryItem[], query = ''): Record<LibraryTab, number> {
  const out: Record<LibraryTab, number> = { mechanics: 0, commands: 0, workflows: 0, words: 0, packs: 0 };
  for (const g of groupVersions(items)) if (matches(g.newest, query) || g.older.some((o) => matches(o, query))) out[tabOf(g.newest)]++;
  return out;
}

/** Where a thing came from, in words: 👤 mine · 📦 <the pack's name> · 🎮 <the game's name> · ⚒️ PocketForge. */
export function sourceWords(source: string, packNames?: Map<string, string>): string {
  const s = sourceOf(source);
  if (s.from === 'pack') return `📦 ${packNames?.get(s.name) ?? s.name}`;
  if (s.from === 'project') return `🎮 ${s.name || 'a game'}`;
  return s.from === 'official' ? '⚒️ PocketForge' : '👤 mine';
}

/** What's in a thing, in a line: "2 settings · makes 1 event, 1 behaviour"; a command's first phrase; a pack's parts. */
export function detailWords(item: LibraryItem, packVersions?: Map<string, number>): string {
  const d: Record<string, unknown> = isObj(item.data) ? item.data : {};
  if (item.kind === 'mechanic') {
    const makes = isObj(d.makes) ? d.makes : {};
    const made = [
      arr(makes.events).length && count(arr(makes.events).length, 'event'),
      arr(makes.behaviours).length && count(arr(makes.behaviours).length, 'behaviour'),
      arr(makes.vars).length && count(arr(makes.vars).length, 'variable'),
      arr(makes.globals).length && count(arr(makes.globals).length, 'game variable'),
    ].filter(Boolean) as string[];
    const settings = count(arr(d.params).length, 'setting');
    if (!isObj(d.command)) return `${settings} · ${made.length ? `makes ${made.join(', ')}` : 'makes nothing yet'}`;
    const c = d.command as NonNullable<MechanicDef['command']>;
    const phrases = arr<string>(c.phrases);
    const said = phrases.length ? `“${phrases[0]}”${phrases.length > 1 ? ` and ${count(phrases.length - 1, 'more way')} to say it` : ''}` : 'no phrases yet';
    return [said, c.editor ? '✏️ changes the game for you' : '🧩 makes blocks', c.on === false ? '⏸ off' : ''].filter(Boolean).join(' · ');
  }
  if (item.kind === 'workflow') {
    const w = d as unknown as Partial<WorkflowDef>;
    return `asks ${count(arr(w.steps).length, 'question')} · builds ${count(arr(w.makes).length, 'part')}`;
  }
  if (item.kind === 'words') {
    const entries = arr<VocabPack['entries'][number]>((d as unknown as Partial<VocabPack>).entries);
    const phrases = entries.reduce((n, e) => n + arr(e?.phrases).length, 0);
    const tests = entries.reduce((n, e) => n + arr(e?.tests).length, 0);
    return `${count(entries.length, 'thing')} to say · ${count(phrases, 'phrase')} · ${count(tests, 'test sentence')}`;
  }
  const p = d as unknown as Partial<ForgePack>;
  const ms = arr<Record<string, unknown>>(p.mechanics);
  const commands = ms.filter((m) => isObj(m) && isObj(m.command)).length;
  const parts = [
    ms.length - commands && count(ms.length - commands, 'mechanic'),
    commands && count(commands, 'command'),
    arr(p.workflows).length && count(arr(p.workflows).length, 'workflow'),
    arr(p.words).length && count(arr(p.words).length, 'vocabulary pack'),
  ].filter(Boolean) as string[];
  const needs = arr<{ id: string; version: number }>(p.needs).filter((n) => isObj(n)).map((n) => {
    const have = packVersions?.get(n.id);
    return `“${n.id}” v${n.version}${packVersions && (have === undefined || have < n.version) ? ' (not here)' : ''}`;
  });
  return [
    parts.length ? parts.join(' · ') : 'nothing in it',
    typeof p.by === 'string' && p.by ? `by ${p.by}` : '',
    needs.length ? `needs ${needs.join(', ')}` : '',
  ].filter(Boolean).join(' · ');
}

/** A card's words. */
export interface CardWords {
  /** "v2" */
  version: string;
  /** where it came from: "👤 mine", "📦 Platformer basics" */
  from: string;
  what: string;
  /** "saved 3 days ago" */
  saved: string;
  detail: string;
}

export function cardWords(item: LibraryItem, opts: { now?: number; packNames?: Map<string, string>; packVersions?: Map<string, number> } = {}): CardWords {
  return {
    version: `v${item.version}`,
    from: sourceWords(item.source, opts.packNames),
    what: item.what,
    saved: `saved ${agoText(item.savedAt, opts.now ?? Date.now())}`,
    detail: detailWords(item, opts.packVersions),
  };
}

/** The packs kept, by id: their names (a pack's things say "📦 <its name>") and newest versions (what packs need). */
export function packsKept(items: LibraryItem[]): { names: Map<string, string>; versions: Map<string, number> } {
  const names = new Map<string, string>(), versions = new Map<string, number>();
  for (const it of items) {
    if (it.kind !== 'pack') continue;
    const v = versions.get(it.id);
    if (v === undefined || it.version > v) { versions.set(it.id, it.version); names.set(it.id, it.name); }
  }
  return { names, versions };
}

/** A thing in a list: 🧩 Heal over time v2. */
const named = (it: LibraryItem) => `${it.icon} ${it.name} v${it.version}`;

/** An import's report in words: a line of what happened, then each part of it. */
export function reportWords(r: ImportReport): { head: string; lines: string[]; ok: boolean } {
  const head = [
    r.added.length && `${r.added.length} added`,
    r.newer.length && count(r.newer.length, 'newer version'),
    r.older.length && count(r.older.length, 'older version'),
    r.same.length && `${r.same.length} already here`,
    r.problems.length && count(r.problems.length, 'problem'),
  ].filter(Boolean) as string[];
  const lines: string[] = [];
  if (r.added.length) lines.push(`＋ Added: ${listOf(r.added.map(named))}`);
  if (r.newer.length) lines.push(`⬆ Newer versions (the older ones stay too): ${listOf(r.newer.map(named))}`);
  if (r.older.length) lines.push(`⬇ Older versions, kept beside the newer ones: ${listOf(r.older.map(named))}`);
  if (r.same.length) lines.push(`＝ Already here, the same: ${listOf(r.same.map(named))}`);
  for (const p of r.problems) lines.push(/^\p{Extended_Pictographic}/u.test(p) ? p : `⚠️ ${p}`);
  const came = r.added.length + r.newer.length + r.older.length;
  return { head: head.length ? head.join(' · ') : 'nothing in it', lines, ok: came + r.same.length > 0 };
}

/** Where a thing is used, in words: a line, then a line a game ("🎮 Bug Catcher (open now): Ant v2 linked, Spider v1"). */
export function usedWords(uses: UsedIn[], names?: Map<string, string>): { head: string; lines: string[] } {
  if (!uses.length) return { head: 'Not used in any game kept on this device.', lines: [] };
  // (a pack's: which of its mechanics, when it's more than one)
  const many = new Set(uses.flatMap((u) => u.nodes.map((n) => n.mechanic))).size > 1;
  const lines = uses.map((u) => {
    const nodes = u.nodes.map((n) => {
      const what = many ? `${names?.get(n.mechanic) ?? n.mechanic} ` : '';
      return `${n.nodeName} (${what}v${n.version}${n.linked ? ', linked' : ''}${n.off ? ', ⏸ off' : ''})`;
    });
    return `🎮 ${u.name}${u.open ? ' (open now)' : ''}: ${listOf(nodes, 8)}`;
  });
  const nodes = uses.reduce((n, u) => n + u.nodes.length, 0);
  return { head: `Used in ${count(uses.length, 'game')}, on ${count(nodes, 'node')}.`, lines };
}

/** The question asked before removing a thing (one version of several, all of them, or its only one). */
export function removeQuestion(item: LibraryItem, opts: { versions: number; all: boolean; uses?: UsedIn[] }): string {
  const which = opts.versions > 1 ? (opts.all ? ` (all ${opts.versions} versions)` : ` (v${item.version} only)`) : '';
  const out = [`Remove ${item.icon} “${item.name}”${which} from My Library?`];
  if (item.kind === 'mechanic' || item.kind === 'pack') {
    const uses = opts.uses ?? [];
    if (uses.length) {
      const games = uses.map((u) => `${u.name}${u.open ? ' (open now)' : ''}`);
      out.push(`It’s used in ${count(uses.length, 'game')}: ${listOf(games)}. ${uses.length === 1 ? 'That game keeps' : 'Those games keep'} working — each carries its own copy.`);
    } else out.push('It isn’t used in any game kept on this device.');
  }
  if (item.kind === 'pack') out.push('Its parts stay in My Library (remove them on their own tabs).');
  out.push('This can’t be undone: ⤓ Export it first to keep a copy.');
  return out.join(' ');
}

/** What's said about where My Library is kept. */
export function keptWords(lib: { lasting: boolean; why?: string }): { text: string; warn: boolean } {
  if (!lib.lasting) {
    return { warn: true, text: '⚠️ Not kept on this device (private browsing, or website data turned off): what’s here goes when PocketForge closes. ⤓ All saves it as a file to ⤒ Import later.' };
  }
  return { warn: false, text: '📱 Kept on this device. In Safari an iPhone can clear it if PocketForge isn’t opened for a while — added to the Home Screen it stays. ⤓ All saves everything as a file now and then.' };
}
