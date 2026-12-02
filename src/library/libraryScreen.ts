// library/libraryScreen.ts
// ------------------------------------------------------------
// 📚 MY LIBRARY: a sheet over the editor, of the things kept on this device to use in any game.
//
//   ┌ 📚 My Library ───────────────────────────────────────────────────────────── ✕ ┐
//   │  🧩 3        💬 1        🧭          📘          📦 1                           │
//   │ Mechanics  Commands  Workflows    Words      Packs                             │
//   │ [🔍 Find in My Library…                       ] [⤒ Import] [⤓ All]             │
//   │ 📥 Platformer.pfpack.json · 3 added · 1 already here                       ✕   │
//   │ ┌─────────────────────────────────────┐ ┌─────────────────────────────────────┐ │
//   │ │ 🧩 Heal over time                   │ │ 🧩 Shoot at the nearest              │ │
//   │ │    v2 · 👤 mine                     │ │    v1 · 📦 Platformer basics         │ │
//   │ │ Heals 5 every 2 s while it’s hurt.  │ │ …                                   │ │
//   │ │ 2 settings · makes 1 event          │ │                                     │ │
//   │ │ saved 3 days ago                    │ │                                     │ │
//   │ │ [⊕ Use] [⤓ Export] [🔎 Used?] [🗑]  │ │                                     │ │
//   │ │ 🕘 1 older version                  │ │                                     │ │
//   │ └─────────────────────────────────────┘ └─────────────────────────────────────┘ │
//   │ 📱 Kept on this device. …                                                       │
//   └─────────────────────────────────────────────────────────────────────────────────┘
// Upright the cards are one column, sideways two (and the tabs and the bar share a line). A card: ⊕ Use (hooks.use;
// dimmed, with the reason under it, when hooks.canUse says why not), ⤓ Export (a .pfpack.json in Files › Downloads;
// a Forge Pack as its own JSON), 🔎 where it's used (a mechanic or a pack), 🗑 Remove -- asked first, in the card,
// saying where it's used -- and its older versions, each with its own. At the top: ⤒ Import (the report said in
// words) and ⤓ All. Controls carry data-role="lib-…" for tests and screenshots.
// ------------------------------------------------------------
import './library.css';
import type { ForgePack, ImportReport, Library, LibraryItem } from './types';
import { h, menu, pickFile, sheet, toast } from '../ui';
import { download } from '../files';
import { allFileName, fileNameFor, MOST_FILE_CHARS, packFileText } from './files';
import type { ItemGroup } from './items';
import type { UsedIn } from './used';
import {
  LIBRARY_TABS, cardWords, itemsFor, keptWords, packsKept, removeQuestion, reportWords, tabCounts, tabOf, usedWords,
  type LibraryTab,
} from './screenParts';

/** What the screen needs from the editor. */
export interface LibraryHooks {
  /** The library (openLibrary(): the screen says "Opening…" until it's there). */
  library: Library | Promise<Library>;
  /** ⊕ Use: put a thing to work in the game open now -- a mechanic on the node picked, a command switched on, a
   *  workflow started, a vocabulary pack switched on. The screen closes after, unless it gives back false. */
  use(item: LibraryItem): unknown;
  /** Whether ⊕ Use can be pressed now: null, or why not in words ("Pick a node first: ⊕ Use puts it on that node"). */
  canUse(item: LibraryItem): string | null;
  /** Where a thing is used: the games kept on this device and the one open now (index.ts usesOfItem). */
  whereUsed(item: LibraryItem): Promise<UsedIn[]>;
  /** Told after the library changed here (an import, a removal): Say it's commands and the pickers read it again. */
  changed?(): void;
}

/** (the tab last looked at: the screen opens on it again) */
let lastTab: LibraryTab = 'mechanics';

/** 📚 Open My Library. Gives back a function that closes it. */
export function openLibraryScreen(hooks: LibraryHooks): () => void {
  let lib: Library | null = null;
  let items: LibraryItem[] = [];
  let tab: LibraryTab = lastTab;
  let query = '';
  let open = true;

  const tabsRow = h('div', { class: 'lib-tabs', role: 'tablist', 'aria-label': 'Kinds of things', 'data-role': 'lib-tabs' });
  const find = h('input', {
    class: 'lib-find', type: 'search', placeholder: '🔍 Find in My Library…', 'aria-label': 'Find in My Library', 'data-role': 'lib-search',
    autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off', enterkeyhint: 'search',
    oninput: () => { query = find.value; drawTabs(); drawList(); },
  }) as HTMLInputElement;
  find.setAttribute('spellcheck', 'false'); // (h() leaves out a false)
  const importBtn = h('button', { class: 'lib-btn', type: 'button', 'data-role': 'lib-import', title: 'Bring in a .pfpack.json: a library file or a Forge Pack', onclick: () => void doImport() }, '⤒ Import') as HTMLButtonElement;
  const allBtn = h('button', { class: 'lib-btn', type: 'button', 'data-role': 'lib-export-all', 'aria-label': 'Export all of My Library as a file', title: 'Save everything here as one .pfpack.json', disabled: true, onclick: () => exportAll() }, '⤓ All') as HTMLButtonElement;
  const reportBox = h('div', { class: 'lib-report', role: 'status', 'data-role': 'lib-report', hidden: true });
  const list = h('div', { class: 'lib-list', 'data-role': 'lib-list' }, h('p', { class: 'lib-empty', 'data-role': 'lib-empty' }, 'Opening My Library…'));
  const foot = h('p', { class: 'lib-foot', 'data-role': 'lib-lasting' });
  const root = h('div', { class: 'lib', 'data-role': 'library' },
    h('div', { class: 'lib-head' }, tabsRow, h('div', { class: 'lib-bar' }, find, importBtn, allBtn)),
    reportBox, list, foot);
  const close = sheet('📚 My Library', root, { wide: true, onClose: () => { open = false; } });
  drawTabs(); // (at once: their counts come with the library)

  // ---------- reading the library ----------
  const reload = async () => {
    if (!lib) return;
    try { items = await lib.list(); } catch (e) { toast(`⚠️ ${(e as Error)?.message || e}`, 4000); }
    if (!open) return;
    allBtn.disabled = !items.length;
    drawTabs();
    drawList();
  };
  Promise.resolve(hooks.library).then((l) => {
    if (!open) return;
    lib = l;
    const k = keptWords(l as Library & { why?: string });
    foot.textContent = k.text;
    foot.classList.toggle('warn', k.warn);
    void reload();
  }, (e) => {
    list.replaceChildren(h('p', { class: 'lib-empty', 'data-role': 'lib-empty' }, `⚠️ My Library couldn’t be opened: ${(e as Error)?.message || e}`));
    importBtn.disabled = allBtn.disabled = true;
  });

  const busy = async <T>(work: () => Promise<T>): Promise<T> => {
    root.classList.add('busy');
    try { return await work(); } finally { root.classList.remove('busy'); }
  };

  // ---------- the tabs ----------
  function drawTabs() {
    const counts = tabCounts(items, query);
    tabsRow.replaceChildren(...LIBRARY_TABS.map((t) => {
      const on = t.id === tab;
      return h('button', {
        class: 'lib-tab' + (on ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': String(on), 'data-role': 'lib-tab', 'data-tab': t.id,
        'aria-label': `${t.label}: ${counts[t.id]}`,
        onclick: () => { tab = lastTab = t.id; drawTabs(); drawList(); },
      },
      h('span', { class: 'lib-tab-ico', 'aria-hidden': 'true' }, t.icon),
      h('span', { class: 'lib-tab-label' }, t.label),
      counts[t.id] > 0 && h('span', { class: 'lib-tab-n', 'aria-hidden': 'true' }, String(counts[t.id])));
    }));
  }

  // ---------- the cards ----------
  function drawList() {
    if (!lib) return;
    const groups = itemsFor(items, tab, query);
    // (the packs kept, read once: a pack's things say its name, and a pack what it needs that isn't here)
    const packs = packsKept(items);
    if (groups.length) { list.replaceChildren(...groups.map((g) => card(g, packs))); return; }
    const t = LIBRARY_TABS.find((x) => x.id === tab)!;
    if (query.trim()) {
      const elsewhere = Object.entries(tabCounts(items, query)).filter(([, n]) => n > 0)
        .map(([id, n]) => { const o = LIBRARY_TABS.find((x) => x.id === id)!; return `${o.icon} ${o.label} has ${n}`; });
      list.replaceChildren(h('p', { class: 'lib-empty', 'data-role': 'lib-empty' }, `Nothing on ${t.icon} ${t.label} has those words.${elsewhere.length ? ` (${elsewhere.join(' · ')}.)` : ''}`));
      return;
    }
    list.replaceChildren(h('div', { class: 'lib-empty', 'data-role': 'lib-empty' },
      h('p', null, t.empty),
      h('button', { class: 'lib-btn', type: 'button', 'data-role': 'lib-import-empty', onclick: () => void doImport() }, '⤒ Import a .pfpack.json')));
  }

  function card(g: ItemGroup, packs: ReturnType<typeof packsKept>): HTMLElement {
    const it = g.newest;
    const w = cardWords(it, { packNames: packs.names, packVersions: packs.versions });
    const why = canUse(it);
    const whereBox = h('div', { class: 'lib-where', 'data-role': 'lib-where-box', hidden: true });
    const askBox = h('div', { class: 'lib-ask-slot' });
    const removeBtn = h('button', {
      class: 'lib-btn danger', type: 'button', 'data-role': 'lib-remove', 'aria-label': `Remove ${it.name}`,
      onclick: () => {
        if (!g.older.length) { void ask(it, false, 1, askBox); return; }
        const n = g.older.length + 1;
        menu(removeBtn, [
          { label: `🗑 v${it.version} only (the newest)`, action: () => void ask(it, false, n, askBox) },
          { label: `🗑 All ${n} versions`, danger: true, action: () => void ask(it, true, n, askBox) },
        ]);
      },
    }, '🗑') as HTMLButtonElement;
    return h('div', { class: 'lib-card', 'data-role': 'lib-card', 'data-kind': it.kind, 'data-id': it.id, 'data-version': String(it.version) },
      h('div', { class: 'lib-card-top' },
        h('span', { class: 'lib-ico', 'aria-hidden': 'true' }, it.icon),
        h('div', { class: 'lib-card-title' },
          h('b', { class: 'lib-name' }, it.name),
          h('span', { class: 'lib-meta' }, `${w.version} · ${w.from}`))),
      w.what && h('p', { class: 'lib-what' }, w.what),
      w.detail && h('p', { class: 'lib-detail' }, w.detail),
      h('p', { class: 'lib-saved' }, w.saved),
      h('div', { class: 'lib-actions' },
        h('button', { class: 'lib-btn primary', type: 'button', 'data-role': 'lib-use', disabled: !!why, 'aria-label': `Use ${it.name}`, onclick: () => void use(it) }, '⊕ Use'),
        h('button', { class: 'lib-btn', type: 'button', 'data-role': 'lib-export', 'aria-label': `Export ${it.name} as a file`, onclick: () => exportOne(it) }, '⤓ Export'),
        (it.kind === 'mechanic' || it.kind === 'pack') && h('button', { class: 'lib-btn', type: 'button', 'data-role': 'lib-where', 'aria-label': `Where ${it.name} is used`, onclick: () => void where(it, whereBox) }, '🔎 Used?'),
        removeBtn),
      why && h('p', { class: 'lib-why', 'data-role': 'lib-use-why' }, why),
      whereBox,
      askBox,
      g.older.length > 0 && versions(g, askBox, packs.names));
  }

  /** Its older versions, each with its own ⊕ ⤓ 🗑. */
  function versions(g: ItemGroup, askBox: HTMLElement, packNames: Map<string, string>): HTMLElement {
    const n = g.older.length;
    return h('details', { class: 'lib-versions', 'data-role': 'lib-versions' },
      h('summary', null, `🕘 ${n} older version${n === 1 ? '' : 's'}`),
      g.older.map((o) => {
        const w = cardWords(o, { packNames });
        const why = canUse(o);
        return h('div', { class: 'lib-version', 'data-role': 'lib-version', 'data-version': String(o.version) },
          h('span', { class: 'lib-version-text' }, `v${o.version} · ${w.saved}${o.source !== g.newest.source ? ` · ${w.from}` : ''}`),
          h('button', { class: 'lib-btn', type: 'button', 'data-role': 'lib-use', disabled: !!why, title: why ?? undefined, 'aria-label': `Use ${o.name} v${o.version}`, onclick: () => void use(o) }, '⊕ Use'),
          h('button', { class: 'lib-btn', type: 'button', 'data-role': 'lib-export', 'aria-label': `Export ${o.name} v${o.version}`, onclick: () => exportOne(o) }, '⤓'),
          h('button', { class: 'lib-btn danger', type: 'button', 'data-role': 'lib-remove', 'aria-label': `Remove ${o.name} v${o.version}`, onclick: () => void ask(o, false, n + 1, askBox) }, '🗑'));
      }));
  }

  // ---------- ⊕ Use ----------
  function canUse(it: LibraryItem): string | null {
    try { return hooks.canUse(it); } catch (e) { return (e as Error)?.message || 'It can’t be used now.'; }
  }
  async function use(it: LibraryItem) {
    let r: unknown;
    try { r = await hooks.use(it); } catch (e) { toast(`⚠️ ${(e as Error)?.message || e}`, 3500); return; }
    if (r !== false) close();
  }

  // ---------- 🔎 Where used ----------
  async function where(it: LibraryItem, box: HTMLElement) {
    if (!box.hidden) { box.hidden = true; return; }
    box.hidden = false;
    box.replaceChildren('🔎 Looking through your games…');
    let uses: UsedIn[];
    try { uses = await hooks.whereUsed(it); } catch (e) { box.replaceChildren(`⚠️ ${(e as Error)?.message || e}`); return; }
    const names = new Map<string, string>();
    if (it.kind === 'pack') for (const m of (it.data as ForgePack).mechanics ?? []) if (m?.id) names.set(m.id, m.name);
    const u = usedWords(uses, names);
    box.replaceChildren(h('b', null, u.head), ...(u.lines.length ? [h('ul', null, u.lines.map((l) => h('li', null, l)))] : []));
  }

  // ---------- 🗑 Remove: asked in the card first, saying where it's used ----------
  async function ask(it: LibraryItem, all: boolean, versionsKept: number, slot: HTMLElement) {
    let uses: UsedIn[] = [];
    if (it.kind === 'mechanic' || it.kind === 'pack') {
      slot.replaceChildren(h('div', { class: 'lib-ask' }, '🔎 Looking through your games…'));
      try { uses = await hooks.whereUsed(it); } catch { /* (asked without it) */ }
    }
    const panel = h('div', { class: 'lib-ask', role: 'alertdialog', 'data-role': 'lib-remove-ask' },
      h('span', null, removeQuestion(it, { versions: versionsKept, all, uses })),
      h('div', { class: 'lib-ask-btns' },
        h('button', { class: 'lib-btn danger', type: 'button', 'data-role': 'lib-remove-yes', onclick: () => void remove(it, all) }, all && versionsKept > 1 ? `🗑 Remove all ${versionsKept}` : '🗑 Remove'),
        h('button', { class: 'lib-btn', type: 'button', 'data-role': 'lib-remove-no', onclick: () => slot.replaceChildren() }, 'Keep it')));
    slot.replaceChildren(panel);
    panel.scrollIntoView?.({ block: 'nearest' });
  }
  async function remove(it: LibraryItem, all: boolean) {
    if (!lib) return;
    try { await busy(() => lib!.remove(it.kind, it.id, all ? undefined : it.version)); }
    catch (e) { toast(`⚠️ ${(e as Error)?.message || e}`, 4000); return; }
    toast(`🗑 ${it.name}${all ? '' : ` v${it.version}`} removed from My Library`, 2200);
    hooks.changed?.();
    await reload();
  }

  // ---------- ⤓ Export ----------
  function save(name: string, text: string) {
    try { download(name, text, 'application/json'); toast(`⤓ ${name} — in Files › Downloads`, 2600); }
    catch (e) { toast(`⚠️ ${(e as Error)?.message || e}`, 3500); }
  }
  function exportOne(it: LibraryItem) {
    if (!lib) return;
    const name = fileNameFor(`${it.name} v${it.version}`);
    save(name, it.kind === 'pack' ? packFileText(it.data as ForgePack) : lib.exportItems([it]));
  }
  function exportAll() {
    if (!lib || !items.length) return;
    save(allFileName(), lib.exportItems(items));
  }

  // ---------- ⤒ Import ----------
  async function doImport() {
    if (!lib) return;
    // (the file picker first, while the tap is still the tap: Safari opens it only then)
    const f = await pickFile('.json,application/json');
    if (!f || !open) return;
    if (f.size > MOST_FILE_CHARS) { showReport(f.name, 'too big', [`⚠️ This file is far too big to be a library file (${Math.round(f.size / 1e6)} MB).`], false); return; }
    let text: string;
    try { text = await f.text(); } catch (e) { showReport(f.name, 'not read', [`⚠️ It couldn’t be read: ${(e as Error)?.message || e}`], false); return; }
    let report: ImportReport;
    try { report = await busy(() => lib!.importText(text)); }
    catch (e) { showReport(f.name, 'nothing kept', [`⚠️ ${(e as Error)?.message || e}`], false); return; }
    const words = reportWords(report);
    showReport(f.name, words.head, words.lines, words.ok && !report.problems.length);
    const first = report.added[0] ?? report.newer[0] ?? report.older[0];
    if (first) tab = lastTab = tabOf(first);
    if (report.added.length + report.newer.length + report.older.length) hooks.changed?.();
    await reload();
  }
  function showReport(file: string, head: string, lines: string[], ok: boolean) {
    reportBox.hidden = false;
    reportBox.classList.toggle('warn', !ok);
    reportBox.replaceChildren(
      h('div', { class: 'lib-report-head' },
        h('span', { class: 'lib-report-text' }, h('b', null, `📥 ${file}`), ` · ${head}`),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close the report', 'data-role': 'lib-report-close', onclick: () => { reportBox.hidden = true; } }, '✕')),
      ...(lines.length ? [h('ul', null, lines.map((l) => h('li', null, l)))] : []));
  }

  return close;
}
