// editor/shell5.ts
// ------------------------------------------------------------
// 🎛 v2.4: THE EDITOR IN FIVE PARTS, like Godot (Joshua's mockup v5, 2026-12-03: "I really like it… seems a
// little easier to navigate… go ahead and update to this look and UI style"):
//   (a) the top: ☰, what you work on (🗺 Room · 🧊 3D · 🧩 Events · 📦 Packs), ↶ ↷, ▶ Play
//   (b) 🌳 In this room: the room's own things, in a tree   (c) 📁 Library: everything the game has
//   (d) the room, its bar (🚪 Room · 👆 Select · ✋ Pan · 🔍 · ⛶ Fit), 🛠 Tools and 💬 Ask over it
//   (e) 🔧 Inspector: the settings of what's picked
// editor.ts lays them out; this file has the parts that are its own: the sheets of tiles (☰, 🛠 Tools, 🚪 Rooms,
// 💬 Ask), the tree of the room, and the bar a dock is pulled up and down by.
// One rule everywhere: tap a thing once to pick it, again for its settings.
// ------------------------------------------------------------
import './shell5.css';
import { h, sheet } from '../ui';
import type { Tool } from './state';
import { changed, editRoom, state } from './state';
import { isOpen, setOpen } from './folds';
import { nodeIcon } from './roomStage';
import { roomsOf } from '../rooms';
import { kindOf, startCamera } from '../camera3d';

// ---------- sheets of tiles ----------
/** One tile: its picture, its word, a line under it, what a tap does. */
export interface Tile {
  icon: string;
  label: string;
  sub?: string;
  act: () => void;
  /** Lit (the tool in use, a switch that's on). */
  on?: boolean;
  /** Ringed in yellow: the one to look at first. */
  hot?: boolean;
  danger?: boolean;
  disabled?: boolean;
  /** Anything else for the button (a title, a data-tut for the Academy). */
  attrs?: Record<string, string>;
  /** Kept open after a tap (a switch). */
  stay?: boolean;
}
export interface TileGroup { title?: string; tiles: (Tile | null | false | undefined)[] }

/** A sheet of tiles in groups (☰, 🛠 Tools, 🚪 Rooms, 💬 Ask): a tap does its thing and the sheet goes. */
export function tileSheet(title: string, groups: TileGroup[], top?: Node | null, foot?: Node | null, onClose?: () => void): () => void {
  let close = () => {};
  const tileEl = (t: Tile): HTMLElement => {
    const b = h('button', {
      type: 'button', class: 'tool tile5' + (t.on ? ' on' : '') + (t.hot ? ' hot' : '') + (t.danger ? ' danger' : ''), disabled: !!t.disabled, ...(t.attrs ?? {}),
      onclick: () => { if (!t.stay) close(); t.act(); if (t.stay) b.replaceWith(tileEl({ ...t, on: !t.on })); },
    }, h('i', null, t.icon), h('span', { class: 'tile5-l' }, t.label), t.sub ? h('small', null, t.sub) : null);
    return b;
  };
  const body = h('div', { class: 'tiles5' },
    top ?? null,
    ...groups.map((g) => {
      const tiles = g.tiles.filter(Boolean) as Tile[];
      return tiles.length ? h('div', { class: 'tile-group5' }, g.title ? h('div', { class: 'sec5' }, g.title) : null, h('div', { class: 'tile-grid5' }, tiles.map(tileEl))) : null;
    }),
    foot ?? null);
  close = sheet(title, body, { onClose });
  return close;
}

// ---------- 🌳 the room's own things, in a tree ----------
/** What a row of the tree asks of the editor. */
export interface TreeHooks {
  /** 🎮 The game's settings, in the inspector. */
  game(): void;
  /** 🚪 The room's own settings, in the inspector. */
  room(): void;
  /** True while the room itself is picked. */
  roomPicked(): boolean;
  /** One copy picked (as a tap on it in the room does). */
  copy(id: string): void;
  /** A node picked, every copy of it. */
  node(id: string): void;
  /** A piece of UI picked (its settings, in the 🖼 UI tool): the room's, or riding on a node (owner: its id). */
  ui(id: string, owner?: string): void;
  /** 🖼 Add to the screen (🛠 Tools › UI). */
  addUi(): void;
  /** A tool to work on a layer with (▦ Tiles, 🛤 a path, ⛰ Terrain). */
  tool(t: Tool, path?: string): void;
  /** 🎨 The room's background colour. */
  background(): void;
  /** 🎥 A 3D camera picked (its settings in the inspector). */
  camera(id: string): void;
  /** 🎥 ＋ a 3D camera. */
  addCamera(): void;
}

/** (one row of the tree) */
interface Row {
  depth: number;
  icon: string | HTMLElement;
  label: string;
  sub?: string;
  on?: boolean;
  /** Lit softly: what's picked is the node -- every copy of it -- and this is one of them. */
  soft?: boolean;
  group?: boolean;
  hint?: boolean;
  /** ▾ open / ▸ shut; absent: no fold. */
  fold?: { key: string; open: boolean };
  tap?: () => void;
  lock?: { on: boolean; flip: () => void };
  attrs?: Record<string, string>;
}

/** Draw the tree of the room being edited into `box`. */
export function drawRoomTree(box: HTMLElement, hooks: TreeHooks) {
  const p = state.project;
  const room = editRoom();
  const rows: HTMLElement[] = [];
  const redraw = () => drawRoomTree(box, hooks);
  const row = (r: Row) => {
    const car = r.fold
      ? h('button', { type: 'button', class: 'tr5-car', 'aria-label': r.fold.open ? 'Fold' : 'Open', onclick: () => { setOpen(r.fold!.key, !r.fold!.open); redraw(); } }, r.fold.open ? '▾' : '▸')
      : h('span', { class: 'tr5-car' });
    const tap = r.tap ?? (r.fold ? () => { setOpen(r.fold!.key, !r.fold!.open); redraw(); } : undefined);
    rows.push(h('div', { class: 'tr5' + (r.on ? ' on' : r.soft ? ' soft' : '') + (r.group ? ' grp' : '') + (r.hint ? ' hint' : ''), style: { '--d': r.depth }, ...(r.attrs ?? {}) },
      car,
      h('button', { type: 'button', class: 'tr5-l', onclick: () => tap?.() },
        typeof r.icon === 'string' ? h('i', null, r.icon) : r.icon,
        h('span', null, r.label),
        r.sub !== undefined ? h('small', null, r.sub) : null),
      r.lock ? h('button', { type: 'button', class: 'tr5-b' + (r.lock.on ? '' : ' off'), title: r.lock.on ? 'Locked: a tap in the room can’t move it (tap to unlock)' : 'Lock it in place', 'aria-label': r.lock.on ? 'Unlock' : 'Lock', onclick: r.lock.flip }, r.lock.on ? '🔒' : '🔓') : null));
  };
  const fold = (key: string, dflt: boolean) => ({ key: `room5:${key}`, open: isOpen(`room5:${key}`, dflt) });
  const tabGame = state.tab === 'game' && !hooks.roomPicked();

  row({ depth: 0, icon: '🎮', label: p.name || 'My game', sub: 'game settings', on: tabGame, tap: hooks.game, attrs: { 'data-role': 'tree-game' } });
  const rooms = roomsOf(p);
  row({ depth: 0, icon: room.view3d?.on ? '🧊' : '🚪', label: room.name, sub: rooms.length > 1 ? `room ${rooms.indexOf(room) + 1} of ${rooms.length}` : 'this room', on: hooks.roomPicked(), tap: hooks.room, attrs: { 'data-role': 'tree-room' } });

  // 🖥 what's on the screen (the room's UI)
  const ui = room.ui ?? [];
  const fUi = fold('ui', true);
  row({ depth: 1, group: true, icon: '🖥', label: 'Screen', sub: String(ui.length), fold: fUi });
  if (fUi.open) {
    row({ depth: 2, hint: true, icon: '＋', label: ui.length ? 'Add to the screen' : 'Score, health, buttons…', tap: hooks.addUi });
    const picked = state.tool === 'ui' && state.uiSel?.owner === 'room' ? state.uiSel.id : '';
    const icons: Record<string, string> = { text: '🔤', bar: '📊', panel: '▭', image: '🖼', group: '⬚', slider: '🎚', check: '☑️', dropdown: '▾', scroll: '📜', use: '⭐', stick: '🕹', button: '🔘', tabs: '🗂', tree: '🌳' };
    // (pieces inside a panel or a group sit under it)
    const kids = (parent: string | undefined, depth: number) => {
      for (const n of ui.filter((x) => (x.parent ?? undefined) === parent)) {
        row({ depth, icon: icons[n.kind] ?? '▫️', label: n.name || n.kind, sub: n.space === 'room' ? 'in the room' : n.space === 'follow' ? 'follows' : '', on: picked === n.id, tap: () => hooks.ui(n.id) });
        if (depth < 6) kids(n.id, depth + 1);
      }
    };
    kids(undefined, 2);
    // (pieces that ride on a node here: a health bar over the player)
    for (const o of p.objects) {
      if (!o.ui?.length || !room.scene.some((i) => i.objectId === o.id)) continue;
      const on = state.tool === 'ui' && state.uiSel?.owner === o.id ? state.uiSel.id : '';
      for (const n of o.ui.filter((x) => !x.parent)) row({ depth: 2, icon: icons[n.kind] ?? '▫️', label: n.name || n.kind, sub: `on ${o.name}`, on: on === n.id, tap: () => hooks.ui(n.id, o.id) });
    }
  }

  // 🙂 the things in it: one row a copy, or a node's copies under one row that folds
  const fThings = fold('things', true);
  row({ depth: 1, group: true, icon: '🙂', label: 'Things', sub: String(room.scene.length), fold: fThings });
  if (fThings.open) {
    if (!room.scene.length) row({ depth: 2, hint: true, icon: '＋', label: 'Pick a node in 📁 Library, then ＋ Place' });
    for (const o of p.objects) {
      const list = room.scene.filter((i) => i.objectId === o.id);
      if (!list.length) continue;
      const copyRow = (i: (typeof list)[number], depth: number, n: number) => row({
        depth, icon: nodeIcon(o), label: i.name ?? (list.length > 1 ? `${o.name} ${n}` : o.name), sub: list.length > 1 ? '' : (i.name ? o.name : ''),
        on: state.tab !== 'game' && !hooks.roomPicked() && (state.selectedInstanceId === i.id || state.selectedIds.includes(i.id)),
        soft: state.tab !== 'game' && !hooks.roomPicked() && !state.cam3dSel && !state.selectedInstanceId && state.selectedObjectId === o.id,
        tap: () => hooks.copy(i.id),
        lock: { on: !!i.locked, flip: () => { if (i.locked) delete i.locked; else i.locked = true; changed('scene'); } },
      });
      if (list.length === 1) { copyRow(list[0], 2, 1); continue; }
      const f = fold(`node:${o.id}`, false);
      row({ depth: 2, fold: f, icon: nodeIcon(o), label: `${o.name} ×${list.length}`, sub: 'every one',
        on: state.tab !== 'game' && !hooks.roomPicked() && state.selectedObjectId === o.id && !state.selectedInstanceId, tap: () => hooks.node(o.id) });
      if (f.open) list.forEach((i, k) => copyRow(i, 3, k + 1));
    }
  }

  // 🎥 its 3D cameras (camera3d.ts): the one it starts on marked ⭐
  const cams = room.cameras3d ?? [];
  const fCams = fold('cams', true);
  row({ depth: 1, group: true, icon: '🎥', label: 'Cameras', sub: cams.length ? String(cams.length) : '3D', fold: fCams, attrs: { 'data-role': 'tree-cameras' } });
  if (fCams.open) {
    row({ depth: 2, hint: true, icon: '＋', label: cams.length ? 'Add a camera' : 'Add a 3D camera', tap: hooks.addCamera, attrs: { 'data-role': 'tree-add-camera' } });
    const first = startCamera(room)?.id;
    for (const c of cams) row({ depth: 2, icon: kindOf(c.kind).icon, label: c.name, sub: `${first === c.id ? '⭐ ' : ''}${kindOf(c.kind).label}`, on: state.cam3dSel === c.id, tap: () => hooks.camera(c.id), attrs: { 'data-role': 'tree-camera' } });
  }

  // the room's layers: ▦ tiles, 🛤 paths, ⛰ terrain, 🎨 background
  const cells = Object.keys(room.tiles?.cells ?? {}).length;
  row({ depth: 1, icon: '🧱', label: 'Tiles', sub: cells ? String(cells) : 'none yet', on: state.tool === 'tiles', tap: () => hooks.tool('tiles') });
  const paths = room.paths ?? [];
  if (paths.length) {
    const f = fold('paths', false);
    row({ depth: 1, fold: f, icon: '🛤', label: 'Paths', sub: String(paths.length) });
    if (f.open) for (const pa of paths) row({ depth: 2, icon: '〰', label: pa.name, sub: `${pa.points.length} points`, on: state.tool === 'path' && state.pathId === pa.id, tap: () => hooks.tool('path', pa.id) });
  } else row({ depth: 1, icon: '🛤', label: 'Paths', sub: 'none yet', on: state.tool === 'path', tap: () => hooks.tool('path') });
  if (room.terrain) row({ depth: 1, icon: '⛰', label: 'Terrain', on: state.tool === 'terrain', tap: () => hooks.tool('terrain') });
  const bg = room.background ?? p.settings.background;
  row({ depth: 1, icon: h('i', { class: 'tr5-sw', style: { background: bg } }), label: 'Background', sub: room.background ? 'its own' : 'the game’s', tap: hooks.background });
  box.replaceChildren(...rows);
}

// ---------- the bar a dock is pulled by ----------
/**
 * The bar at the top of a dock, held upright: drag it to make the dock taller or shorter (down past a fifth of the
 * screen: it goes), tap it for tall ↔ half.
 */
export function dockGrip(get: () => number, set: (share: number, done: boolean) => void, gone: () => void): HTMLElement {
  const g = h('div', { class: 'grip5', role: 'button', 'aria-label': 'Drag to make it taller or shorter; tap for tall or half' });
  let y0 = 0, s0 = 0, moved = false, id = -1;
  const H = () => Math.max(1, window.innerHeight);
  g.addEventListener('pointerdown', (e) => { id = e.pointerId; y0 = e.clientY; s0 = get(); moved = false; try { g.setPointerCapture(id); } catch { /* fine */ } });
  g.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    if (Math.abs(e.clientY - y0) > 5) moved = true;
    if (moved) set(Math.max(0.1, Math.min(0.82, s0 + (y0 - e.clientY) / H())), false);
  });
  const up = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    if (!moved) { set(get() < 0.55 ? 0.72 : 0.42, true); return; }
    const s = get();
    if (s < 0.2) { gone(); set(0.42, true); return; }
    set(Math.max(0.25, s), true);
  };
  g.addEventListener('pointerup', up);
  g.addEventListener('pointercancel', up);
  return g;
}
