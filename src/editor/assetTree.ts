// assetTree.ts
// ------------------------------------------------------------
// 📂 ONE FOLDER SYSTEM FOR EVERY KIND OF ASSET (objects, rooms, sounds,
// images, tables, shapes, stories… and any kind added later).
//
// A kind of asset only hands the tree its items -- an ID, a name, an icon,
// what a tap does. The tree does the rest, the same for every kind:
//   * folders and sub-folders, kept even while empty;
//   * fold and open (kept on the device);
//   * ⋯ on a folder: new sub-folder, rename, move the folder, delete it
//     (what was in it goes up a level -- an asset is never deleted with it);
//   * HOLD an asset or a folder: a menu (📁 Move to folder…), or keep holding
//     and DRAG it onto a folder (or onto its kind's title: out of all folders);
//   * 🔍 search by name and by folder.
//
// Where things are is kept in the project by each asset's STABLE ID
// (project.tree), never by its name, and nothing in a game reads it: moving or
// renaming a folder can't break a reference, an event, a room or any code.
// ------------------------------------------------------------

import type { Project } from '../types';
import { h, menu, sheet } from '../ui';
import { isOpen, setOpen } from './folds';
/** (the kinds that can be looked up: whereUsedLink.ts TREE_USED, kept here so the tree needn't load it) */
const USED_KIND: Record<string, true> = { objects: true, rooms: true, sounds: true, images: true, items: true, currencies: true, tables: true, shapes: true, stories: true };

/** One asset as the tree shows it. */
export interface TreeItem { id: string; label: string; icon: Node | string; count?: string; active?: boolean; onTap: () => void; onRename?: () => void }
/** One kind of asset: its key (where its folders are kept), title, items, and maybe buttons beside its title. */
export interface TreeKind { key: string; title: string; items: TreeItem[]; extra?: HTMLElement | null; open?: boolean }

// ---------- where things are (project.tree) ----------
type Tree = NonNullable<Project['tree']>;
const treeOf = (p: Project): Tree => (p.tree ??= { folders: {}, at: {} });
/** A folder path made tidy: "a / b/" → "a/b". */
export const cleanPath = (t: string) => t.split('/').map((x) => x.trim()).filter(Boolean).join('/');
const parentOf = (f: string) => (f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '');
const lastOf = (f: string) => f.split('/').pop() ?? f;

/** The folder an asset is in ('' none). */
export function folderOf(p: Project, kind: string, id: string): string { return p.tree?.at[kind]?.[id] ?? ''; }
/** Put an asset in a folder ('' takes it out of all of them). */
export function setFolder(p: Project, kind: string, id: string, f: string) {
  const t = treeOf(p);
  const at = (t.at[kind] ??= {});
  if (f) at[id] = f; else delete at[id];
  tidy(p);
}
/** Every folder of a kind: those kept, those an asset is in, and every folder above them; a parent before its own. */
export function foldersOf(p: Project, kind: string): string[] {
  const set = new Set<string>();
  for (const f of [...(p.tree?.folders[kind] ?? []), ...Object.values(p.tree?.at[kind] ?? {})]) {
    const parts = f.split('/');
    for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join('/'));
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}
/** A new (empty) folder. */
export function addFolder(p: Project, kind: string, path: string) {
  const t = treeOf(p);
  // (each folder above it is kept too: taking a sub-folder out later doesn't make its parent vanish)
  const parts = path.split('/');
  t.folders[kind] = [...new Set([...(t.folders[kind] ?? []), ...parts.map((_, i) => parts.slice(0, i + 1).join('/'))])];
}
/** Move (or rename) a folder and everything in it: `from` becomes `to` ('' = its contents go to the top). */
export function moveFolder(p: Project, kind: string, from: string, to: string) {
  if (to === from || to.startsWith(from + '/')) return; // (not into itself)
  const re = (x: string) => (x === from ? to : x.startsWith(from + '/') ? (to ? to + x.slice(from.length) : x.slice(from.length + 1)) : x);
  const t = treeOf(p);
  // (the folders it leaves behind, and the one it goes into, stay: moving can't make a folder vanish)
  if (parentOf(from)) addFolder(p, kind, parentOf(from));
  if (to && parentOf(to)) addFolder(p, kind, parentOf(to));
  t.folders[kind] = [...new Set((t.folders[kind] ?? []).map(re).filter(Boolean))];
  const at = t.at[kind] ?? {};
  for (const id of Object.keys(at)) { const n = re(at[id]); if (n) at[id] = n; else delete at[id]; }
  tidy(p);
}
/** Delete a folder: what's in it (assets and sub-folders) goes up one level. Nothing is deleted but the folder. */
export function deleteFolder(p: Project, kind: string, f: string) { moveFolder(p, kind, f, parentOf(f)); }
/** Assets that are gone are forgotten; an empty tree is taken out of the project (so old projects stay as they were). */
export function forgetMissing(p: Project, kind: string, ids: Set<string>) {
  const at = p.tree?.at[kind];
  if (!at) return;
  for (const id of Object.keys(at)) if (!ids.has(id)) delete at[id];
  tidy(p);
}
function tidy(p: Project) {
  const t = p.tree;
  if (!t) return;
  for (const k of Object.keys(t.folders)) if (!t.folders[k]?.length) delete t.folders[k];
  for (const k of Object.keys(t.at)) if (!Object.keys(t.at[k] ?? {}).length) delete t.at[k];
  if (!Object.keys(t.folders).length && !Object.keys(t.at).length) delete p.tree;
}

// ---------- asking ----------
/** 📂 Ask for a new folder's name (a "/" makes sub-folders); '' when cancelled. */
export function askFolderName(p: Project, kind: string, parent: string): string {
  const name = cleanPath(prompt(parent ? `📂 New folder inside "${lastOf(parent)}":` : '📂 New folder (a "/" makes a sub-folder: Enemies/Flying):', '') ?? '');
  if (!name) return '';
  const path = parent ? `${parent}/${name}` : name;
  addFolder(p, kind, path);
  setOpen(`tree:${kind}:${path}`, true);
  if (parent) setOpen(`tree:${kind}:${parent}`, true);
  setOpen(`tree:${kind}`, true);
  return path;
}
/** 📁 Pick a folder from a list (indented by depth), the top, or a new one. `skip`: a folder that can't be picked (itself and inside). */
export function pickFolder(p: Project, kind: string, title: string, current: string, done: (f: string) => void, skip = '') {
  const row = (label: string, path: string, depth = 0) => h('button', {
    class: 'obj-item' + (current === path ? ' active' : ''), style: { paddingLeft: `${8 + depth * 16}px` },
    onclick: () => { close(); done(path); },
  }, label);
  const close = sheet(title, h('div', { class: 'folder-pick' },
    row('📦 No folder (the top)', ''),
    foldersOf(p, kind).filter((f) => !skip || (f !== skip && !f.startsWith(skip + '/'))).map((f) => row(`📁 ${lastOf(f)}`, f, f.split('/').length)),
    h('button', { class: 'btn small', onclick: () => { close(); const f = askFolderName(p, kind, ''); if (f) done(f); } }, '📂 ＋ New folder…'),
  ));
}

// ---------- the tree ----------
/**
 * Draw the tree. `query` filters by name and folder; `changed()` is called after anything moves (it saves, can
 * be undone, and draws again).
 */
export function assetTree(p: Project, kinds: TreeKind[], query: string, changed: () => void): HTMLElement {
  const q = query.trim().toLowerCase();
  const root = h('div', { class: 'tree' });
  for (const kind of kinds) {
    forgetMissing(p, kind.key, new Set(kind.items.map((i) => i.id)));
    root.append(q ? searchKind(p, kind, q) : drawKind(p, kind, changed));
  }
  if (q && !root.querySelector('.obj-item')) root.append(h('p', { class: 'hint' }, 'Nothing has that name or is in a folder of that name.'));
  return root;
}

/** Searching: every match, flat, with the folder it's in under its name. */
function searchKind(p: Project, kind: TreeKind, q: string): HTMLElement {
  const hits = kind.items.filter((i) => i.label.toLowerCase().includes(q) || folderOf(p, kind.key, i.id).toLowerCase().includes(q));
  if (!hits.length) return h('div');
  return h('div', { class: 'tree-group' },
    h('div', { class: 'tree-head open' }, h('span', { class: 'tree-toggle' }, h('span', { class: 'tree-title' }, kind.title), h('span', { class: 'obj-count' }, String(hits.length)))),
    h('div', { class: 'tree-body' }, hits.map((i) => itemRow(i, folderOf(p, kind.key, i.id)))));
}

function itemRow(i: TreeItem, path?: string) {
  const row = h('button', { class: 'obj-item' + (i.active ? ' active' : ''), 'data-id': i.id, 'data-tut': `asset:${i.label}`, onclick: () => i.onTap() },
    typeof i.icon === 'string' ? h('span', { class: 'obj-icon' }, i.icon) : i.icon,
    h('span', { class: 'obj-name' }, i.label, path ? h('span', { class: 'tree-path' }, `📁 ${path}`) : null),
    i.count !== undefined ? h('span', { class: 'obj-count' }, i.count) : null);
  if (!i.onRename) return row;
  // ✏️ a rename button beside the row (a button can't hold a button, so the row and the pencil sit side by side)
  return h('div', { class: 'obj-row-rename' }, row,
    h('button', { type: 'button', class: 'icon-btn obj-rename', title: `Rename ${i.label}`, 'aria-label': `Rename ${i.label}`, 'data-role': 'obj-rename', onclick: () => i.onRename!() }, '✏️'));
}

function drawKind(p: Project, kind: TreeKind, changed: () => void): HTMLElement {
  const folders = foldersOf(p, kind.key);
  const kidsOf = (parent: string) => folders.filter((f) => parentOf(f) === parent);
  const itemsIn = (f: string) => kind.items.filter((i) => folderOf(p, kind.key, i.id) === f);
  const countIn = (f: string) => kind.items.filter((i) => { const x = folderOf(p, kind.key, i.id); return x === f || x.startsWith(f + '/'); }).length;

  /** A folding group: its head (a drop target), and what's in it (drawn only while open). */
  const group = (key: string, title: string, count: number, kids: () => HTMLElement[], extra: HTMLElement | null, dflt: boolean, folder: string | null) => {
    const open = isOpen(key, dflt);
    const body = h('div', { class: 'tree-body' + (folder !== null ? ' sub' : '') }, open ? kids() : null);
    const toggle = h('button', {
      class: 'tree-toggle', onclick: () => {
        const now = !head.classList.contains('open');
        setOpen(key, now);
        head.classList.toggle('open', now);
        body.replaceChildren(...(now ? kids() : []));
      },
    }, h('span', { class: 'tree-chev' }, '▸'), h('span', { class: 'tree-title' }, title), h('span', { class: 'obj-count' }, String(count)));
    const head = h('div', { class: 'tree-head' + (folder !== null ? ' sub' : '') + (open ? ' open' : ''), 'data-drop': folder ?? '', 'data-kind': kind.key }, toggle, extra);
    if (folder) holdToMove(toggle, { kind: kind.key, folder }, p, changed);
    return h('div', { class: 'tree-group' }, head, body);
  };
  const folderGroup = (f: string): HTMLElement => {
    const more: HTMLButtonElement = h('button', { class: 'icon-btn', 'aria-label': `Folder ${f}`, title: 'Folder', onclick: () => folderMenu(more, f) }, '⋯');
    return group(`tree:${kind.key}:${f}`, `📁 ${lastOf(f)}`, countIn(f), () => [...kidsOf(f).map(folderGroup), ...itemsIn(f).map(row)], more, true, f);
  };
  const row = (i: TreeItem) => { const r = itemRow(i); holdToMove(r, { kind: kind.key, id: i.id, label: i.label }, p, changed); return r; };
  const folderMenu = (anchor: HTMLElement, f: string) => menu(anchor, [
    { label: '📂 ＋ New sub-folder…', action: () => { if (askFolderName(p, kind.key, f)) changed(); } },
    { label: '✏️ Rename…', action: () => {
      const n = cleanPath(prompt('Folder name:', lastOf(f)) ?? '').replace(/\//g, '-');
      if (!n) return;
      const to = parentOf(f) ? `${parentOf(f)}/${n}` : n;
      setOpen(`tree:${kind.key}:${to}`, true);
      moveFolder(p, kind.key, f, to); changed();
    } },
    { label: '📁 Move folder to…', action: () => pickFolder(p, kind.key, `📁 Move "${lastOf(f)}" into…`, parentOf(f), (to) => { moveFolder(p, kind.key, f, to ? `${to}/${lastOf(f)}` : lastOf(f)); changed(); }, f) },
    { label: '🗑 Delete folder (keeps what’s in it)', action: () => { deleteFolder(p, kind.key, f); changed(); } },
  ]);
  const newBtn = h('button', { class: 'icon-btn', title: 'New folder', 'aria-label': `New folder in ${kind.title}`, onclick: () => { if (askFolderName(p, kind.key, '')) changed(); } }, '📂');
  return group(`tree:${kind.key}`, kind.title, kind.items.length,
    () => [...kidsOf('').map(folderGroup), ...itemsIn('').map(row)],
    h('span', { class: 'tree-extra' }, newBtn, kind.extra ?? null), kind.open ?? false, null);
}

// ---------- hold: a menu, or drag onto a folder ----------
type Moving = { kind: string; id: string; label: string } | { kind: string; folder: string };
let dragging: { what: Moving; ghost: HTMLElement; over: HTMLElement | null } | null = null;
// (while dragging, the page doesn't scroll under the finger)
window.addEventListener('touchmove', (e) => { if (dragging) e.preventDefault(); }, { passive: false });

function holdToMove(el: HTMLElement, what: Moving, p: Project, changed: () => void) {
  let timer = 0, held = false, x0 = 0, y0 = 0, pid = -1;
  const name = 'id' in what ? what.label : lastOf(what.folder);
  const cancel = () => { clearTimeout(timer); };
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => {
    held = false; x0 = e.clientX; y0 = e.clientY; pid = e.pointerId;
    timer = window.setTimeout(() => {
      held = true;
      el.classList.add('tree-held');
      try { el.setPointerCapture(pid); } catch { /* fine */ }
      const ghost = h('div', { class: 'tree-ghost' }, `${'id' in what ? '' : '📁 '}${name}`);
      ghost.style.left = `${x0 + 12}px`; ghost.style.top = `${y0 - 18}px`;
      document.body.append(ghost);
      dragging = { what, ghost, over: null };
    }, 420);
  });
  el.addEventListener('pointermove', (e) => {
    if (!held) { if (Math.hypot(e.clientX - x0, e.clientY - y0) > 8) cancel(); return; }
    if (!dragging) return;
    dragging.ghost.style.left = `${e.clientX + 12}px`; dragging.ghost.style.top = `${e.clientY - 18}px`;
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.tree-head');
    const ok = under && under.dataset.kind === what.kind ? under : null;
    if (dragging.over !== ok) { dragging.over?.classList.remove('tree-drop'); ok?.classList.add('tree-drop'); dragging.over = ok; }
  });
  const end = (e: PointerEvent) => {
    cancel();
    if (!held) return;
    held = false;
    el.classList.remove('tree-held');
    const d = dragging; dragging = null;
    d?.ghost.remove(); d?.over?.classList.remove('tree-drop');
    if (e.type === 'pointercancel') return;
    // (the click that follows a hold isn't a tap)
    el.addEventListener('click', (c) => { c.stopImmediatePropagation(); c.preventDefault(); }, { capture: true, once: true });
    const moved = Math.hypot(e.clientX - x0, e.clientY - y0) > 12;
    if (moved && d?.over) {
      const to = d.over.dataset.drop ?? '';
      if ('id' in what) setFolder(p, what.kind, what.id, to);
      else if (to !== what.folder && !to.startsWith(what.folder + '/')) moveFolder(p, what.kind, what.folder, to ? `${to}/${lastOf(what.folder)}` : lastOf(what.folder));
      if (to) setOpen(`tree:${what.kind}:${to}`, true);
      changed();
    } else if (!moved) {
      // held still: the menu
      menu(el, 'id' in what
        ? [
          { label: '📁 Move to folder…', action: () => pickFolder(p, what.kind, `📁 Move ${name} to…`, folderOf(p, what.kind, what.id), (f) => { setFolder(p, what.kind, what.id, f); if (f) setOpen(`tree:${what.kind}:${f}`, true); changed(); }) },
          // 🔎 where it's used (nodes, rooms, sounds, pictures, items, tables, shapes, stories)
          ...(USED_KIND[what.kind] ? [{ label: '🔎 Where used', action: () => { void import('./whereUsedLink').then((m) => m.openUsed({ kind: m.TREE_USED[what.kind], id: what.id })); } }] : []),
        ]
        : [{ label: '📁 Move folder to…', action: () => pickFolder(p, what.kind, `📁 Move "${name}" into…`, parentOf(what.folder), (to) => { moveFolder(p, what.kind, what.folder, to ? `${to}/${name}` : name); changed(); }, what.folder) }]);
    }
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
