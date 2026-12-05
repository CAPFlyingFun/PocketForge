// editor/workspace/index.ts
// ------------------------------------------------------------
// 🪟 The Workspace: the board (board.ts) + the Assets dock on the right + a small toolbar and mini-map. It draws the
// editor's OWN Object and Events cards (inspector.ts) inside windows -- nothing is rewritten -- and keeps where the
// windows are, per game, on this device.
// ------------------------------------------------------------
import './workspace.css';
import { h, toast } from '../../ui';
import { state, selectedObject, changed } from '../state';
import { roomsOf } from '../../rooms';
import { currentGameId } from '../../home/homeLink';
import { renderEventsWindow, renderObjectWindow } from '../inspector';
import { renderAssetsWindow, showAssets, type AssetTab } from './assetsWindow';
import { renderVarsWindow, renderOutputWindow } from './varsWindow';
import { outputHook } from './outputHook';
import { openCodeHook } from './codeHook';
import { renderCodeWindow } from './codeWindow';
import { nodeIcon } from '../roomStage';
import { Board, WORLD, type BoardSave, type WinSpec } from './board';

const KEY = 'pocketforge-workspace-v1:';
const DOCK_KEY = 'pocketforge-workspace-dock';

/** The room editor (the editor's own centre: tools, room map, output), lent to the Room window. Set by editor.ts. */
export const roomHost: { el?: HTMLElement; fit?: () => void } = {};

export interface Workspace {
  el: HTMLElement;
  board: Board;
  /** The project or the picked node changed: draw the windows on screen again. */
  refresh(): void;
  /** Open a node's windows (Object + Events), or bring them into view if they are already open. */
  openNode(objId: string): void;
  /** Open (or bring up) a node's Code window, linked to its Events window. */
  openCode(objId: string): void;
  /** Open (or bring up) the one Assets window on a tab. */
  openAssets(tab: 'sprites' | 'sounds', pick?: string): void;
  /** Open (or bring up) the Room window (the room editor), on a room if one is given. */
  openRoom(roomId?: string): void;
  /** Open (or bring up) one of the single windows: Variables or Output. */
  openTool(which: 'vars' | 'output'): void;
  /** The workspace is shown / hidden (it saves when hidden). */
  setShown(on: boolean): void;
}

export function createWorkspace(): Workspace {
  const board = new Board();
  const obj = (id?: string) => state.project.objects.find((o) => o.id === id);

  board.register('object', {
    color: '#3d8bff', minW: 220, minH: 160,
    title: (s) => `🧱 ${obj(s.ref)?.name ?? '(gone)'}`,
    render: (body, s) => { const o = obj(s.ref); if (o) renderObjectWindow(body, o); else body.textContent = 'This node is gone.'; },
  });
  board.register('events', {
    color: '#3ccf7a', minW: 260, minH: 160,
    title: (s) => `⚡ ${obj(s.ref)?.name ?? '(gone)'} · events`,
    render: (body, s) => { const o = obj(s.ref); if (o) renderEventsWindow(body, o); else body.textContent = 'This node is gone.'; },
  });

  board.register('code', {
    color: '#c792ea', live: true, minW: 280, minH: 200,
    title: (s) => `</> ${obj(s.ref)?.name ?? '(gone)'} · code`,
    render: (body, s) => { const o = obj(s.ref); if (o) renderCodeWindow(body, o); else body.textContent = 'This node is gone.'; },
  });

  // 🗺 the Room window: the editor's own room editor (tools, the room's map, placing things) moved into a window --
  // not a copy: the same element, so every tool, pick and shortcut keeps working. It stays whole when the board redraws.
  board.register('room', {
    color: '#5ad1c8', live: true, minW: 300, minH: 260,
    title: () => `🗺 ${(state.project.rooms?.find((r) => r.id === state.roomId) ?? state.project.rooms?.[0])?.name ?? 'Room'}`,
    render: (body) => { const el = roomHost.el; if (!el) { body.textContent = 'The room editor is not ready.'; return; } if (el.parentElement !== body) { body.replaceChildren(el); body.classList.add('ws-room-body'); } requestAnimationFrame(() => roomHost.fit?.()); },
  });

  board.register('assets', {
    color: '#ffb84d', minW: 260, minH: 220,
    title: () => '🖼 Assets',
    render: (body) => renderAssetsWindow(body, () => board.refresh()),
  });

  board.register('vars', { color: '#7ee787', minW: 260, minH: 180, title: () => '📊 Variables', render: (body) => renderVarsWindow(body, () => board.refresh()) });
  board.register('output', { color: '#ff7b72', live: true, minW: 260, minH: 160, title: () => '🐞 Output', render: (body) => renderOutputWindow(body, () => board.refresh()) });
  outputHook.changed = () => { if (board.has('output')) board.refresh(); };

  // ---------- keeping the layout, per game ----------
  const projectKey = () => KEY + (currentGameId() ?? state.project.name ?? '');
  let keyNow = '';
  const save = () => {
    if (!keyNow) return;
    try { localStorage.setItem(keyNow, JSON.stringify(board.serialize())); } catch { /* storage full or blocked: the layout just isn't kept */ }
  };
  const load = () => {
    keyNow = projectKey();
    let s: BoardSave | null = null;
    // (a game gets its id after the page opens: a layout kept under its name is still its layout)
    try { s = JSON.parse(localStorage.getItem(keyNow) ?? localStorage.getItem(KEY + (state.project.name ?? '')) ?? 'null'); } catch { s = null; }
    board.restore(s, (w) => !w.ref || !!obj(w.ref));
    if (!s) board.setView(30, 30, 1);
  };

  // ---------- toolbar + mini-map ----------
  const zoomLbl = h('button', { class: 'ws-tb', type: 'button', title: 'Zoom back to 100%', onclick: () => { const r = board.size; board.zoomAt(1, r.w / 2, r.h / 2); } }, '100%');
  const bar = h('div', { class: 'ws-toolbar' },
    h('button', { class: 'ws-tb', type: 'button', 'aria-label': 'Zoom out', onclick: () => { const r = board.size; board.zoomAt(board.view.z / 1.25, r.w / 2, r.h / 2); } }, '−'),
    zoomLbl,
    h('button', { class: 'ws-tb', type: 'button', 'aria-label': 'Zoom in', onclick: () => { const r = board.size; board.zoomAt(board.view.z * 1.25, r.w / 2, r.h / 2); } }, '＋'),
    h('button', { class: 'ws-tb', type: 'button', title: 'Fit every window on the screen', onclick: () => board.fitAll() }, '⤢ Fit all'),
    h('button', { class: 'ws-tb', type: 'button', title: 'Open the Code window of the picked node', onclick: () => { const id = (board.focused ? board.get(board.focused)?.ref : undefined) ?? selectedObject()?.id; if (id) ws.openCode(id); else toast('Tap a node in the dock first.'); } }, '</> Code'),
    h('button', { class: 'ws-tb', type: 'button', title: 'Arrange the windows in rows', onclick: () => board.arrange() }, '🧲 Arrange'));

  const mini = h('div', { class: 'ws-mini' });
  const miniBody = h('div', { class: 'ws-mini-body' });
  const miniBtn = h('button', { class: 'ws-mini-t', type: 'button', title: 'Show or hide the map', onclick: () => { mini.classList.toggle('closed'); try { localStorage.setItem(DOCK_KEY + '-mini', mini.classList.contains('closed') ? '0' : '1'); } catch { /* */ } } }, '🗺');
  mini.append(miniBtn, miniBody);
  try { if (localStorage.getItem(DOCK_KEY + '-mini') === '0') mini.classList.add('closed'); } catch { /* */ }
  miniBody.addEventListener('pointerdown', (e) => {
    const r = miniBody.getBoundingClientRect();
    const wx = (e.clientX - r.left) / r.width * WORLD, wy = (e.clientY - r.top) / r.height * WORLD;
    const s = board.size;
    board.setView(s.w / 2 - wx * board.view.z, s.h / 2 - wy * board.view.z, board.view.z);
    e.stopPropagation();
  });
  function drawMini() {
    zoomLbl.textContent = `${Math.round(board.view.z * 100)}%`;
    if (mini.classList.contains('closed')) return;
    const k = 100 / WORLD;
    miniBody.replaceChildren(
      ...board.all().map((w) => h('i', { class: 'ws-mini-w' + (w.id === board.focused ? ' on' : ''), style: { left: `${w.x * k}px`, top: `${w.y * k}px`, width: `${Math.max(3, w.w * k)}px`, height: `${Math.max(2, (w.fold ? 24 : w.h) * k)}px` } })),
      (() => { const s = board.size, v = board.view; return h('i', { class: 'ws-mini-vp', style: { left: `${-v.x / v.z * k}px`, top: `${-v.y / v.z * k}px`, width: `${s.w / v.z * k}px`, height: `${s.h / v.z * k}px` } }); })());
  }

  // ---------- the Assets dock ----------
  const kept = (() => { try { return JSON.parse(localStorage.getItem(DOCK_KEY) ?? '{}') ?? {}; } catch { return {}; } })() as { w?: number; folded?: boolean; open?: Record<string, boolean> };
  const dockOpen: Record<string, boolean> = kept.open ?? { objects: true, sprites: true, windows: true, recent: true };
  const keepDock = () => { try { localStorage.setItem(DOCK_KEY, JSON.stringify({ w: dockW, folded: dock.classList.contains('folded'), open: dockOpen })); } catch { /* */ } };
  let dockW = Math.max(130, Math.min(420, kept.w ?? 190));
  let winQuery = '';
  const dockBody = h('div', { class: 'ws-dock-body' });
  const dockGrip = h('div', { class: 'ws-dock-grip', 'aria-label': 'Resize the dock' });
  const foldBtn = h('button', { class: 'ws-tb', type: 'button', title: 'Fold the dock away', onclick: () => { dock.classList.toggle('folded'); keepDock(); } }, '»');
  const dock = h('aside', { class: 'ws-dock' + ((kept.folded ?? (typeof window !== 'undefined' && window.innerWidth < 600)) ? ' folded' : '') }, dockGrip,
    h('div', { class: 'ws-dock-head' }, h('b', null, 'Assets'), h('span', { class: 'sp' }), foldBtn), dockBody);
  dock.style.width = `${dockW}px`;
  {
    let st: { px: number; w: number; id: number } | null = null;
    dockGrip.addEventListener('pointerdown', (e) => { st = { px: e.clientX, w: dockW, id: e.pointerId }; dockGrip.setPointerCapture(e.pointerId); });
    dockGrip.addEventListener('pointermove', (e) => { if (!st || e.pointerId !== st.id) return; dockW = Math.max(130, Math.min(420, st.w - (e.clientX - st.px))); dock.style.width = `${dockW}px`; });
    const end = () => { if (st) { st = null; keepDock(); board.cull(); } };
    dockGrip.addEventListener('pointerup', end); dockGrip.addEventListener('pointercancel', end);
  }

  const group = (key: string, title: string, rows: HTMLElement[], extra?: HTMLElement) => {
    const open = dockOpen[key] !== false;
    return h('section', { class: 'ws-grp' + (open ? ' open' : '') },
      h('button', { class: 'ws-grp-h', type: 'button', onclick: () => { dockOpen[key] = !open; keepDock(); drawDock(); } }, h('i', null, open ? '▾' : '▸'), ` ${title}`, h('em', null, rows.length ? String(rows.length) : '')),
      open && extra, open && h('div', { class: 'ws-rows' }, rows.length ? rows : h('div', { class: 'ws-none' }, 'none yet')));
  };
  const soon = (what: string) => () => toast(`${what} open in their own window in a later step.`);
  function drawDock() {
    const objs = state.project.objects;
    const imgs = state.project.assets.filter((a) => a.mime.startsWith('image/'));
    const snds = state.project.assets.filter((a) => a.mime.startsWith('audio/'));
    const rooms = roomsOf(state.project);
    const row = (ic: Node | string, name: string, on?: () => void, cur = false) =>
      h('button', { class: 'ws-row' + (cur ? ' cur' : ''), type: 'button', onclick: on }, h('span', { class: 'ws-ri' }, ic), h('span', { class: 'ws-rn' }, name));
    const q = winQuery.trim().toLowerCase();
    const winRows = board.all().filter((w) => !q || board.titleOf(w).toLowerCase().includes(q)).reverse()
      .map((w) => row(board.titleOf(w).split(' ')[0], board.titleOf(w).split(' ').slice(1).join(' '), () => { if (w.max) board.toggleMax(w.id); board.reveal(w.id); }, w.id === board.focused));
    const recents = board.recent.map((id) => board.get(id)).filter((w): w is WinSpec => !!w).slice(0, 6)
      .map((w) => row(board.titleOf(w).split(' ')[0], board.titleOf(w).split(' ').slice(1).join(' '), () => board.reveal(w.id), w.id === board.focused));
    const find = h('input', { class: 'ws-find', type: 'search', placeholder: '🔍 Find a window', value: winQuery, 'aria-label': 'Find a window', oninput: (e: Event) => { winQuery = (e.target as HTMLInputElement).value; drawDock(); requestAnimationFrame(() => dockBody.querySelector<HTMLInputElement>('.ws-find')?.focus()); } });
    dockBody.replaceChildren(
      group('objects', '🧱 Objects', objs.map((o) => row(nodeIcon(o), o.name, () => { ws.openNode(o.id); if (narrow()) closeDrawer(); }, board.focused === 'obj:' + o.id || board.focused === 'ev:' + o.id))),
      group('sprites', '🖼 Sprites', imgs.map((a) => row(h('img', { src: a.dataUrl, alt: '' }), a.name, () => { ws.openAssets('sprites', a.id); if (narrow()) closeDrawer(); }))),
      group('sounds', '🔊 Sounds', snds.map((a) => row('🔊', a.name, () => { ws.openAssets('sounds', a.id); if (narrow()) closeDrawer(); }))),
      group('rooms', '🗺 Rooms', rooms.map((r) => row('🗺', r.name, () => { ws.openRoom(r.id); if (narrow()) closeDrawer(); }, board.focused === 'room' && state.roomId === r.id))),
      group('tools', '🧰 Tools', [row('📊', 'Variables', () => { ws.openTool('vars'); if (narrow()) closeDrawer(); }), row('🐞', 'Output', () => { ws.openTool('output'); if (narrow()) closeDrawer(); })]),
      group('scripts', '📜 Scripts', [], undefined),
      group('windows', '🪟 Windows', winRows, find),
      group('recent', '🕘 Recent windows', recents));
  }

  // ---------- Focus mode: one window fills the screen, a strip on top says where you are and swaps windows ----------
  const narrow = () => window.innerWidth < 600;
  const focusBar = h('div', { class: 'ws-focusbar' });
  const main = h('div', { class: 'ws-main' }, board.el, focusBar, bar, mini);
  function drawFocus() {
    const cur = board.maxed;
    main.classList.toggle('focusing', !!cur);
    if (!cur) { focusBar.replaceChildren(); return; }
    const chips = board.all().map((w) => h('button', { class: 'ws-chip' + (w.id === cur ? ' on' : ''), type: 'button', onclick: () => { if (w.id !== cur) board.toggleMax(w.id); } }, board.titleOf(w)));
    focusBar.replaceChildren(
      h('button', { class: 'ws-chip ws-back', type: 'button', 'aria-label': 'Back to the board', onclick: () => board.toggleMax(cur) }, '‹ Board'),
      h('div', { class: 'ws-chips' }, ...chips));
  }
  board.onMax = () => { drawFocus(); drawMini(); };

  // ---------- phone navigation: the dock is a drawer from the bottom, opened from a bottom bar ----------
  const closeDrawer = () => { dock.classList.remove('drawer-open'); navAssets.classList.remove('on'); };
  const navAssets = h('button', { class: 'ws-navb', type: 'button', onclick: () => { const on = dock.classList.toggle('drawer-open'); navAssets.classList.toggle('on', on); if (on) drawDock(); } }, h('i', null, '🧱'), 'Assets');
  const nav = h('nav', { class: 'ws-nav', 'aria-label': 'Workspace' }, navAssets,
    h('button', { class: 'ws-navb', type: 'button', onclick: () => { closeDrawer(); board.fitAll(); } }, h('i', null, '⤢'), 'Fit all'),
    h('button', { class: 'ws-navb', type: 'button', onclick: () => { closeDrawer(); board.arrange(); } }, h('i', null, '🧲'), 'Arrange'),
    h('button', { class: 'ws-navb', type: 'button', onclick: () => { const c = board.focused; if (c) board.toggleMax(c); else toast('Open an object first.'); } }, h('i', null, '⛶'), 'Focus'));
  const el = h('div', { class: 'ws5' }, main, nav, dock);
  dock.append(h('button', { class: 'ws-drawer-x', type: 'button', 'aria-label': 'Close', onclick: closeDrawer }, '✕'));

  // ---------- the keyboard must never cover what is typed ----------
  // (the page keeps its size when the phone's keyboard comes up; the visible part shrinks: the Focus window stops above it)
  const vv = window.visualViewport;
  const keyboard = () => {
    const kb = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    el.style.setProperty('--ws-kb', `${kb > 80 ? kb : 0}px`);
    if (kb > 80) requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' }));
  };
  vv?.addEventListener('resize', keyboard); vv?.addEventListener('scroll', keyboard);
  // (on a phone, typing into a small floating window opens it in Focus first, so it is big and above the keyboard)
  el.addEventListener('focusin', (e) => {
    if (!narrow()) return;
    const t = e.target as HTMLElement;
    if (!t.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]), textarea, [contenteditable="true"]') || t.closest('.ws-dock')) return;
    const w = t.closest<HTMLElement>('.ws-win:not(.ws-max)');
    if (w?.dataset.id) { const id = w.dataset.id; board.toggleMax(id); requestAnimationFrame(() => t.focus({ preventScroll: true })); }
  });

  let drawT = 0;
  board.onLayout = () => { save(); clearTimeout(drawT); drawT = window.setTimeout(() => { drawDock(); drawMini(); }, 60); };
  board.onView = () => drawMini();

  const ws: Workspace = {
    el, board,
    refresh() {
      if (projectKey() !== keyNow) { if (keyNow) save(); load(); }
      // (a node deleted: its windows close)
      board.closeWhere((w) => !!w.ref && !obj(w.ref));
      board.refresh(); board.retitle(); drawDock(); drawMini();
    },
    openNode(id) {
      const o = obj(id); if (!o) return;
      const ow = 300, oh = 380, ew = 440, eh = 420;
      const oid = 'obj:' + id, eid = 'ev:' + id;
      if (!board.has(oid) || !board.has(eid)) {
        // (a new pair goes in the first free cell of a grid, with room round it: never on top of another window)
        const gap = 40, cw = ow + 24 + ew, chh = Math.max(oh, eh);
        const all = board.all();
        const free = (x: number, y: number, w: number, hh: number) => !all.some((o) => x < o.x + o.w + gap && x + w + gap > o.x && y < o.y + (o.fold ? 24 : o.h) + gap && y + hh + gap > o.y);
        let px = 200, py = 200;
        search: for (let r = 0; r < 8; r++) for (let q = 0; q < 6; q++) {
          const x = 200 + q * (cw + gap), y = 200 + r * (chh + gap);
          if (x + cw > WORLD - 100 || y + chh > WORLD - 100) continue;
          if (free(x, y, cw, chh)) { px = x; py = y; break search; }
        }
        if (!board.has(oid)) board.open({ id: oid, kind: 'object', ref: id, x: px, y: py, w: ow, h: oh }, false);
      }
      const og = board.get(oid)!;
      if (!board.has(eid)) board.open({ id: eid, kind: 'events', ref: id, x: og.x + og.w + 24, y: og.y, w: ew, h: eh, link: oid }, false);
      const eg = board.get(eid)!;
      // (both in view at a readable size: the zoom kept if they already fit)
      const x0 = Math.min(og.x, eg.x), y0 = Math.min(og.y, eg.y), x1 = Math.max(og.x + og.w, eg.x + eg.w), y1 = Math.max(og.y + og.h, eg.y + eg.h);
      // (tapping a node always brings its windows to the middle of the screen)
      board.fitRect(x0, y0, x1 - x0, y1 - y0, 1);
      board.focus(eid);
      board.cull();
    },
    openAssets(tab, pick) {
      showAssets(tab as AssetTab, pick);
      if (!board.has('assets')) {
        const all = board.all(); const w = 380, hh = 460, gap = 24;
        const free = (x: number, y: number) => !all.some((o) => x < o.x + o.w + gap && x + w + gap > o.x && y < o.y + (o.fold ? 24 : o.h) + gap && y + hh + gap > o.y);
        let x = 200, y = 200; search: for (let r = 0; r < 8; r++) for (let q = 0; q < 6; q++) { const xx = 200 + q * (w + gap), yy = 200 + r * (hh + gap); if (free(xx, yy)) { x = xx; y = yy; break search; } }
        board.open({ id: 'assets', kind: 'assets', x, y, w, h: hh }, false);
      } else board.refresh();
      const g = board.get('assets')!; board.fitRect(g.x, g.y, g.w, g.h, 1); board.focus('assets'); board.cull();
    },
    openRoom(roomId) {
      if (roomId && state.roomId !== roomId) { state.roomId = roomId; changed('all'); }
      if (!board.has('room')) {
        const all = board.all(); const w = 520, hh = 520, gap = 24;
        const free = (x: number, y: number) => !all.some((o) => x < o.x + o.w + gap && x + w + gap > o.x && y < o.y + (o.fold ? 24 : o.h) + gap && y + hh + gap > o.y);
        let x = 200, y = 200; search: for (let r = 0; r < 8; r++) for (let q = 0; q < 6; q++) { const xx = 200 + q * (w + gap), yy = 200 + r * (hh + gap); if (free(xx, yy)) { x = xx; y = yy; break search; } }
        board.open({ id: 'room', kind: 'room', x, y, w, h: hh }, false);
      } else board.refresh();
      const g = board.get('room')!; board.fitRect(g.x, g.y, g.w, g.h, 1); board.focus('room'); board.cull();
    },
    openTool(which) {
      if (!board.has(which)) {
        const all = board.all(); const w = which === 'vars' ? 340 : 380, hh = 360, gap = 24;
        const free = (x: number, y: number) => !all.some((o) => x < o.x + o.w + gap && x + w + gap > o.x && y < o.y + (o.fold ? 24 : o.h) + gap && y + hh + gap > o.y);
        let x = 200, y = 200; search: for (let r = 0; r < 8; r++) for (let q = 0; q < 6; q++) { const xx = 200 + q * (w + gap), yy = 200 + r * (hh + gap); if (free(xx, yy)) { x = xx; y = yy; break search; } }
        board.open({ id: which, kind: which, x, y, w, h: hh }, false);
      } else board.refresh();
      const g = board.get(which)!; board.fitRect(g.x, g.y, g.w, g.h, 1); board.focus(which); board.cull();
    },
    openCode(id) {
      const o = obj(id); if (!o) return;
      ws.openNode(id);
      const eg = board.get('ev:' + id)!, cid = 'code:' + id;
      if (!board.has(cid)) {
        const all = board.all(), cw = 520, ch = 460, gap = 24;
        const free = (x: number, y: number) => !all.some((w) => x < w.x + w.w + gap && x + cw + gap > w.x && y < w.y + (w.fold ? 24 : w.h) + gap && y + ch + gap > w.y);
        let x = eg.x + eg.w + gap, y = eg.y;
        if (!free(x, y)) { x = eg.x; y = eg.y + eg.h + gap; }
        if (!free(x, y)) for (let r = 0; r < 8; r++) { const yy = 200 + r * (ch + gap); if (free(200, yy)) { x = 200; y = yy; break; } }
        board.open({ id: cid, kind: 'code', ref: id, x, y, w: cw, h: ch, link: 'ev:' + id }, false);
      }
      const g = board.get(cid)!, og = board.get('obj:' + id)!;
      board.fitRect(Math.min(og.x, g.x), Math.min(og.y, g.y), Math.max(g.x + g.w, eg.x + eg.w) - Math.min(og.x, g.x), Math.max(g.y + g.h, eg.y + eg.h) - Math.min(og.y, g.y), 1);
      board.focus(cid); board.cull();
    },
    setShown(on) {
      if (on) { if (projectKey() !== keyNow) { load(); } requestAnimationFrame(() => { board.cull(); board.refresh(); drawDock(); drawMini(); }); }
      else save();
    },
  };
  openCodeHook.open = (id) => ws.openCode(id); openCodeHook.node = (id) => ws.openNode(id);
  return ws;
}
