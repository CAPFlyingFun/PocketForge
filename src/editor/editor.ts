// editor/editor.ts
// ------------------------------------------------------------
// Builds the whole editor screen (landscape, docked panels; held upright the scene is on top
// and Objects / Inspector take turns underneath it, chosen by two tabs):
//
//   ┌ File  View  Help ─────── Game name ── ● Offline ── ▶ Play ┐
//   │ Objects │        Scene (room)          │  Inspector       │
//   │  list   │   ✋ Move  ➕ Place  🗑       │  Object/Code/Game│
//   │         │   console (errors)            │                  │
//   └─────────┴──────────────────────────────┴──────────────────┘
// ------------------------------------------------------------
import { icon as pfIcon } from '../icons';
import { earn } from '../progress';
import { usesOf } from '../whereUsed';
import { helloAcademy, openAcademy } from '../tutorial/academyScreen';
import { resumeOnLoad, runningTutorial } from '../tutorial/engine';
import { autoHide, keepFullHeight, screenLine } from '../autoHide';
import { editorHooks, playWatch } from '../tutorial/hooks';
import type { TileDef } from '../types';
import type { LoadingScreen } from '../types';
import { drawLoadingScreen, fullLoading, LOADING_DEFAULT } from '../loadingScreen';
import { imageFileToAsset } from '../files';
import type { ObjectDef, Project } from '../types';
import { existingStudio, PREVIEW_ID } from './studioRef';
import { Game, type LogWhere } from '../runtime';
import { blankProject, bugCatcher, uid } from '../sample';
import { antBag } from '../samples/antBag';
import { featureDemos } from '../samples/features';
import { antFarm } from '../samples/antFarm';
import { antTrail } from '../samples/antTrail';
import { tankBattle } from '../samples/tankBattle';
import { TEMPLATES } from '../samples/templates';
import { buildHtml, download, downloadEditorHtml, openProjectFile, openSpriteFile, saveProject } from '../files';
import { h, menu, mount, pickFile, sheet, toast } from '../ui';
import { renderInspector, unfoldEvent } from './inspector';
import { createWorkspace, roomHost } from './workspace';
import { outputHook } from './workspace/outputHook';
import { setOpen } from './folds';
import { assetTree, folderOf, pickFolder, setFolder, type TreeKind } from './assetTree';
import { addUiPiece, placeTemplate } from './uiPanel';
import { uiSelected } from './uiEdit';
import { newUiNode } from '../uiNodes';
import { roomCameraFields, roomSheets } from './roomCard';
import { endPreview, startPreview } from './state';
import { TILE_SIZE } from '../tiles';
import { openSpritePainter } from './spritePainter';
import { SceneView, VIEW_ZOOM } from './sceneView';
import { changed, editRoom, loadAutosave, onChange, saveNow, selectedObject, setProject, state, undoRedo } from './state';
// (handy for poking at the editor from a debugger, as pfGame is for the game)
(window as any).pfEditor = { state, changed: (w?: Parameters<typeof changed>[0]) => changed(w) };
import { openSearch } from './codeHelp';
import { openSearch as openFinder, searchHooks } from './search';
import { buildGoalNav, classicNavOn, keepClassicNav, toggleGoal, type GoalArea } from './goalNav';
import { openControlKits } from './controlKits';
import { openRoomsOverview } from './roomsOverview';
import { autoSnapshot, openSnapshots } from './snapshots';
import { openHome } from '../home/homeScreen';
import { currentGameId, homeHooks, homeStatus, keepNote, keepNow, newBlank, newGame, startHome } from '../home/homeLink';
import { LESSONS, startLesson } from '../tutorial/lessons';
import { BLOCKS } from '../blocks';
import { blockHelp } from '../blockHelp';
import { roomMusicSheet } from './soundsPanel';
import { is3dViewOpen, lookThrough, throughId, toggle3dView } from './scene3dView';
import { cameraPanel } from './cameraPanel';
import { closeLive, liveCameraId, liveSync, toggleLive } from './liveCamera';
import { CAMERA3D_KINDS, newCamera3d } from '../camera3d';
import { sayBox } from './sayBox';
import { hereNow, readingOps, sayNow } from './sayHere';
import { checkHere, runOps } from './opsRun';
import { roomStage, deletePicked, duplicatePicked, lockPicked, nodeIcon } from './roomStage';
import { dockGrip, drawRoomTree, tileSheet as tiles5, type TreeHooks } from './shell5';
import { openUiAdd } from './uiQuick';
import { openNodePopup } from './nodePopup';
import { nodeSection, sectionOfCard, setNodeSection, showNodeCard, subStrip, type SubTab } from './cardNav';
import { GROUNDS } from '../terrain';
import { canRedo, canUndo, historyCounts, historyReset, onHistory } from './history';
import { newRoomName, roomsOf } from '../rooms';
import type { Camera3D, Room, Transition, TransitionKind } from '../types';

/**
 * 📸 A whole project swapped in (a sample, a template, a file, a new one): the one before is kept as a snapshot
 * first -- and 🏠 it becomes a game of its own in Your games, the one before kept there FIRST (home/homeLink.ts
 * newGame: on a full device the open game stays open, and it says so). False: it wasn't put in.
 */
function keepAndSet(p: Project): Promise<boolean> {
  void autoSnapshot(`before ${p.name || 'a new project'}`);
  return newGame(p);
}

export function startEditor(root: HTMLElement) {
  // (🌍 📦 🧠 🖼️ 🧰: the goal bar says which tab is lit whenever what you work on changes; goalNav.ts)
  let goalRefresh: () => void = () => {};
  // Reopen what you were working on last time (if anything).
  const saved = loadAutosave();
  if (saved) state.project = saved;
  const firstTime = !saved;
  // (the Character Builder's bodies kept as plain models: one copy shared with its live characters)
  void import('../modelStore').then((m) => m.shareWithBuilder()).catch(() => {});
  state.selectedObjectId = state.project.objects[0]?.id ?? null;
  historyReset(state.project);

  const scene = new SceneView();
  /** (the room fitted again round what floats over it, once the stage is made: roomStage.ts) */
  let fitStage = () => {};
  scene.canvas.dataset.tut = 'scene';
  // (for the editor's own checks: where a copy is on the screen)
  (window as any).pfEditor.scene = scene;
  scene.refreshImages();

  // ---------- (a) the top bar (v2.4) ----------
  const nameEl = h('span', { class: 'project-name' });
  const netEl = h('span', { class: 'net' });
  // ☰ what File, View and Help held, as one sheet of tiles (v2.4; the class keeps the Academy's "File menu" pointer)
  const menuBtn: HTMLButtonElement = h('button', { class: 'menu-btn menu5', 'aria-label': 'Menu', title: 'Your games, saving, export, checking, help', onclick: () => mainMenu() }, '☰');
  // ↶ ↷ undo / redo (up to 50 changes back; Ctrl/⌘+Z, Shift+Ctrl/⌘+Z or Ctrl+Y)
  const undoBtn = h('button', { class: 'icon-btn undo-btn', 'aria-label': 'Undo', title: 'Undo', onclick: () => { if (!undoRedo(-1)) toast('Nothing to undo', 1200); } }, '↶') as HTMLButtonElement;
  const redoBtn = h('button', { class: 'icon-btn undo-btn', 'aria-label': 'Redo', title: 'Redo', onclick: () => { if (!undoRedo(1)) toast('Nothing to redo', 1200); } }, '↷') as HTMLButtonElement;
  const showHistory = () => {
    const { back, ahead } = historyCounts();
    undoBtn.disabled = !canUndo(); redoBtn.disabled = !canRedo();
    undoBtn.title = `Undo (${back} back)`; redoBtn.title = `Redo (${ahead} ahead)`;
  };
  onHistory(showHistory);
  showHistory();
  // (a change still waiting its half second to be taken can be undone already)
  onChange((what) => { if (what !== 'selection' && what !== 'picture') undoBtn.disabled = false; });
  // 🧹 the 3D models no node uses let go, a few seconds after the nodes or the project change
  onChange((what) => { if (what === 'all' || what === 'objects' || what === 'inspector') sweepModelsSoon(); });
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || document.querySelector('.play-overlay')) return;
    // (🔍 search: from anywhere, a code box too -- it puts a function where you were typing)
    if (e.key.toLowerCase() === 'k') {
      e.preventDefault();
      // (typing code: the code search puts a function where you were; anywhere else: search everything)
      const t = e.target as HTMLElement;
      if (t?.tagName === 'TEXTAREA') openSearch(); else openFinder();
      return;
    }
    // (typing in a box: the box's own undo)
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !['range', 'checkbox', 'color', 'radio'].includes((t as HTMLInputElement).type)) || t.isContentEditable)) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undoRedo(-1); }
    else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); undoRedo(1); }
  });
  const searchBtn = h('button', { class: 'icon-btn undo-btn search5', 'aria-label': 'Search everything', title: 'Search everything: settings, blocks, code, nodes, UI, rooms (/ or Ctrl/⌘+K)', onclick: () => openFinder() }, '🔍');
  // 🗺 🧊 🧩 📦 WHAT YOU WORK ON (Godot's 2D · 3D · Script · AssetLib): the room, the room in 3D, the picked node's
  // events big, and Packs (a screen of its own, over everything)
  type Env = 'room' | '3d' | 'events' | 'workspace';
  const envBtn = (e: Env | 'packs', icon: string, label: string, title: string) => h('button', {
    type: 'button', class: 'env5-b tool', 'data-env': e, title, 'aria-label': label,
    onclick: () => { if (e === 'packs') void import('./libraryLink').then((m) => m.openPacks()); else setEnv(e === env && e !== 'room' ? 'room' : e); },
  }, h('i', null, icon), h('span', null, label));
  const envBar = h('nav', { class: 'env5', 'aria-label': 'What you work on' },
    envBtn('room', '🗺', 'Room', 'The room: put things in and arrange them'),
    envBtn('3d', '🧊', '3D', 'Look round the room in 3D'),
    envBtn('events', '🧩', 'Events', 'The picked node’s events, big'),
    envBtn('workspace', '🪟', 'Workspace', 'Floating windows on one big board: a node’s settings and events side by side'),
    envBtn('packs', '📦', 'Packs', 'Packs from PocketForge (mechanics and words), and My Library'));
  const viewName = h('span', null, 'Scene');
  const viewsBtn = h('button', {
    type: 'button', class: 'tool mobile-view-btn', 'data-role': 'views-menu',
    'aria-label': 'Views', title: 'Choose an editor view', onclick: () => viewsSheet(),
  }, h('span', { 'aria-hidden': 'true' }, '▦'), viewName, h('span', { 'aria-hidden': 'true' }, '⌄'));
  const topbar = h('header', { class: 'topbar top5' },
    menuBtn,
    viewsBtn,
    // (🏠 a tap on ⚒️ opens Home, as the name did; sideways it has the game's name beside it)
    h('span', { class: 'logo logo5', role: 'button', tabindex: 0, title: '🏠 Home: your games', style: { cursor: 'pointer' }, onclick: () => openHome(),
      onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openHome(); } } }, '⚒️'),
    nameEl,
    envBar,
    h('span', { class: 'spacer' }),
    netEl,
    searchBtn,
    undoBtn, redoBtn,
    h('button', { class: 'btn play', 'data-tut': 'play', onclick: () => play() }, '▶ Play'),
  );

  // ---------- the parts ----------
  const left = h('aside', { class: 'panel left' });   // (c) 📁 Library's own content (renderLeft)
  const right = h('aside', { class: 'panel right' }); // (e) 🔧 Inspector's own content (renderInspector)
  // 🐞 OUTPUT (Godot's and GameMaker's): what the game said as it played -- its errors and its log -- in a drawer under
  // the room. An error opens its one line by itself; a tap opens the lot (⧉ Copy, 🧹 Clear). ☰ › 🐞 Output opens it.
  // 📍 an error that came from a node's blocks knows where (runtime.ts LogWhere): its line, tapped, or its "📍 Go to
  // error", stops the game if it's playing and opens that event in ⚡ Events, unfolded and lit (Joshua, 2026-12-03)
  type OutLine = { at: string; msg: string; kind: 'error' | 'info'; where?: LogWhere };
  const outLines: OutLine[] = [];
  let outOpen = false;
  const outList = h('div', { class: 'out5-list' });
  const outLast = h('span', { class: 'out5-last' });
  // (📍 the newest error that knows where it came from: one tap there from the drawer's one line, open or not)
  let outGoTo: LogWhere | null = null;
  const outGo = h('button', { class: 'btn small go5-btn go5-head', 'data-role': 'go-to-error', hidden: true, onclick: (e: Event) => { e.stopPropagation(); if (outGoTo) goToError(outGoTo); } }, '📍 Go to error');
  const outHead = h('div', { class: 'out5-head', role: 'button', 'aria-label': 'Output: open or close', onclick: (e: Event) => { if ((e.target as HTMLElement).closest('button')) return; setOut(!outOpen); } },
    h('b', null, '🐞 Output'), outLast, h('span', { class: 'spacer' }), outGo,
    h('button', { class: 'btn small', title: 'Copy all of it', onclick: () => { const t = outLines.map((l) => `${l.at} ${l.kind === 'error' ? '⚠️' : 'ℹ️'} ${l.msg}`).join('\n'); void navigator.clipboard?.writeText(t).then(() => toast('⧉ Copied the output', 1200), () => toast('Couldn’t copy: hold the text to copy it', 2000)); } }, '⧉ Copy'),
    h('button', { class: 'btn small', title: 'Clear it', onclick: () => { outLines.length = 0; drawOut(); } }, '🧹 Clear'),
    h('button', { class: 'icon-btn', 'aria-label': 'Close the output', onclick: () => { setOut(false); consoleEl.classList.remove('has'); } }, '✕'));
  const consoleEl = h('div', { class: 'console out5' }, outHead, outList);
  outputHook.lines = outLines; outputHook.clear = () => { outLines.length = 0; drawOut(); };
  function drawOut() {
    outputHook.changed?.();
    const errs = outLines.filter((l) => l.kind === 'error').length;
    const last = outLines[outLines.length - 1];
    outLast.textContent = last ? `${errs ? `⚠️ ${errs} · ` : ''}${last.msg}` : 'nothing yet';
    outGoTo = [...outLines].reverse().find((l) => l.kind === 'error' && l.where)?.where ?? null;
    outGo.hidden = !outGoTo;
    outList.replaceChildren(...(outLines.length ? outLines.slice().reverse().map((l) => {
      const go = l.where && (() => goToError(l.where as LogWhere));
      return h('div', { class: 'log ' + l.kind + (go ? ' go5' : ''), onclick: go || undefined, role: go ? 'button' : undefined },
        h('small', null, l.at), ` ${l.kind === 'error' ? '⚠️' : 'ℹ️'} ${l.msg}`,
        go && h('button', { class: 'btn small go5-btn', 'data-role': 'go-to-error', onclick: (e: Event) => { e.stopPropagation(); goToError(l.where as LogWhere); } }, '📍 Go to error'));
    })
      : [h('p', { class: 'hint tiny' }, 'Errors and what the game logs as you ▶ Play show here.')]));
    if (!outLines.length && !outOpen) consoleEl.classList.remove('has');
  }
  /** 📍 Where an error came from, opened: the game stopped, its node picked, the event unfolded in ⚡ Events and lit. */
  function goToError(w: LogWhere) {
    editorHooks.stop?.();
    const obj = state.project.objects.find((o) => o.id === w.node);
    if (!obj) { toast('That node isn’t in the game any more', 2000); return; }
    if (w.part !== 'event' || w.event === undefined || !obj.events[w.event]) {
      // (🧲 a behaviour's or 🧩 a mechanic's: its card in the node's settings)
      searchHooks.toNodeCard?.(obj.id, w.part === 'mechanic' ? 'Mechanics' : 'Behaviours');
      return;
    }
    roomPicked = false; state.selectedObjectId = obj.id; state.tab = 'object';
    unfoldEvent(obj, w.event);
    if (env !== 'events') setEnv('events'); else changed('inspector');
    changed('all');
    const ei = w.event;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = right.querySelector<HTMLElement>(`.event[data-evi="${ei}"]`);
      if (!el) return;
      el.classList.remove('folded');
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.add('err-flash5'); setTimeout(() => el.classList.remove('err-flash5'), 2400);
    }));
  }
  outputHook.goTo = (w) => goToError(w);
  function setOut(open: boolean) { outOpen = open; consoleEl.classList.toggle('open', open); if (open) consoleEl.classList.add('has'); drawOut(); requestAnimationFrame(() => fitStage()); }
  const toolbar = h('div', { class: 'scene-toolbar bar5' });
  // (under the bar: the tool in use and its own controls -- ▦ the tiles to paint with, 🛤 the path, ＋ the node placed)
  const toolRow = h('div', { class: 'tool-row5' });
  const sceneWrap = h('div', { class: 'scene-wrap' }, scene.canvas);
  const center = h('main', { class: 'panel center' }, toolbar, toolRow, sceneWrap, consoleEl);
  // 📱 HELD UPRIGHT the room has the screen, and 🌳 In this room, 📁 Library and 🔧 Inspector take turns in one dock
  // under it, by three tabs (tapped again: the dock goes). Which one, and how tall, are kept on this device.
  type Dock = 'tree' | 'lib' | 'insp';
  const SHELL = 'pocketforge-shell5';
  const shellKept = (() => { try { return JSON.parse(localStorage.getItem(SHELL) ?? '{}') ?? {}; } catch { return {}; } })() as { dock?: Dock | null; share?: number; left?: 'tree' | 'lib'; lw?: number; rw?: number; foldL?: boolean; foldR?: boolean };
  /** (sideways: the side columns' widths dragged to, and whether each is folded to its rail) */
  const colW: { l?: number; r?: number } = { l: shellKept.lw, r: shellKept.rw };
  const colFold = { l: !!shellKept.foldL, r: !!shellKept.foldR };
  let env: Env = 'room';
  let dock: Dock | null = shellKept.dock ?? null;
  let dockShare = typeof shellKept.share === 'number' ? Math.max(0.25, Math.min(0.82, shellKept.share)) : 0.42;
  // (a phone held sideways has no height for 🌳 and 📁 one over the other: they take turns, by a button in each's head)
  let leftTab: 'tree' | 'lib' = shellKept.left === 'lib' ? 'lib' : 'tree';
  const keepShell = () => { try { localStorage.setItem(SHELL, JSON.stringify({ dock, share: dockShare, left: leftTab, lw: colW.l, rw: colW.r, foldL: colFold.l, foldR: colFold.r })); } catch { /* not kept */ } };
  /** (two buttons, 🌳 Room · 📁 Library, the one shown lit: in each one's head, seen only on a phone held sideways) */
  const swapTo = (now: 'tree' | 'lib') => h('span', { class: 'swap5' },
    ...(['tree', 'lib'] as const).map((t) => h('button', { type: 'button', class: t === now ? 'on' : '', title: t === 'lib' ? '📁 Library: everything the game has' : '🌳 In this room', onclick: () => { leftTab = t; keepShell(); markShell(); } }, t === 'lib' ? '📁 Library' : '🌳 Room')));
  /** 🚪 The room itself picked (its row in the tree, or a tap on empty room): 🔧 Inspector shows the room's own settings. */
  let roomPicked = false;
  const upright = () => window.matchMedia('(orientation: portrait) and (max-width: 900px)').matches;
  const grip = () => dockGrip(() => dockShare, (s, done) => {
    dockShare = s; shell.style.setProperty('--dock-share', String(s));
    if (done) { keepShell(); requestAnimationFrame(() => fitStage()); }
  }, () => openDock(null));
  const treeBody = h('div', { class: 'tree5' });
  const pTree = h('section', { class: 'dockp', id: 'pTree', 'data-role': 'room-tree' }, grip(),
    // (another room: 🚪 Room ⌄ on the bar over the room -- one place for it)
    h('div', { class: 'dockp-head' }, h('b', null, '🌳 In this room'), swapTo('tree'), h('span', { class: 'spacer' }),
      h('button', { class: 'icon-btn colfold5', title: 'Fold this column away (more room)', 'aria-label': 'Fold the column', onclick: () => setCol('l', true) }, '«')),
    treeBody);
  let libView: 'tiles' | 'list' = (() => { try { return localStorage.getItem('pocketforge-lib-view') === 'list' ? 'list' : 'tiles'; } catch { return 'tiles'; } })();
  const pLib = h('section', { class: 'dockp', id: 'pLib', 'data-view': libView }, grip(), left);
  const inspName = h('small', { class: 'dockp-sub' });
  const roomInsp = h('div', { class: 'room-insp5', hidden: true });
  // 🔍 FIND A SETTING in what the inspector shows (its cards, or the room's tiles): what doesn't have the words hides,
  // a folded card with them opens; nothing here: 🔍 Everywhere searches the whole game for them
  let inspQuery = '';
  let inspWas: ReturnType<typeof nodeSection> | null = null;
  const inspCount = h('small', { class: 'find5-count' });
  const inspFind = h('input', { class: 'find5-in', type: 'search', placeholder: 'Find a setting…', 'aria-label': 'Find a setting', spellcheck: false, autocapitalize: 'off', autocorrect: 'off',
    oninput: () => { inspQuery = inspFind.value; findInInspector(); } }) as HTMLInputElement;
  const inspFindRow = h('div', { class: 'find5', hidden: true }, inspFind, inspCount,
    h('button', { class: 'btn small', title: 'Search the whole game for these words', onclick: () => openFinder(inspQuery) }, '🔍 Everywhere'),
    h('button', { class: 'icon-btn', 'aria-label': 'Close find', onclick: () => toggleInspFind(false) }, '✕'));
  const inspFindBtn = h('button', { class: 'icon-btn find5-btn', title: 'Find a setting in here', 'aria-label': 'Find a setting', onclick: () => toggleInspFind() }, '🔍');
  // (sideways: the inspector's column folded to a thin rail, or back)
  const foldR = h('button', { class: 'icon-btn colfold5', title: 'Fold the inspector away (more room)', 'aria-label': 'Fold the inspector', onclick: () => setCol('r', true) }, '»');
  // 🪟 the picked node, opened in the Workspace: a button of its own, so nothing switches away while moving or placing
  const inspWs = h('button', { class: 'icon-btn', title: 'Open this node in the Workspace', 'aria-label': 'Open in Workspace', onclick: () => { const o = selectedObject(); if (!o) { toast('Pick a node first.'); return; } setEnv('workspace'); workspace.openNode(o.id); } }, '🪟');
  const pInsp = h('section', { class: 'dockp', id: 'pInsp' }, grip(),
    h('div', { class: 'dockp-head' }, h('b', null, '🔧 Inspector'), inspName, h('span', { class: 'spacer' }), inspWs, inspFindBtn, foldR), inspFindRow, right, roomInsp);
  function toggleInspFind(open = inspFindRow.hidden) {
    inspFindRow.hidden = !open;
    inspFindBtn.classList.toggle('on', open);
    if (open) {
      // (every card of a node at once while finding -- its sub-tab put back after)
      if (inspWas === null) { inspWas = nodeSection(); if (inspWas !== 'all') { setNodeSection('all'); changed('inspector'); } }
      requestAnimationFrame(() => inspFind.focus());
    } else {
      inspQuery = ''; inspFind.value = '';
      if (inspWas !== null && inspWas !== 'all') { setNodeSection(inspWas); changed('inspector'); }
      inspWas = null;
    }
    findInInspector();
  }
  function findInInspector() {
    const q = inspQuery.trim().toLowerCase();
    const root = roomPicked || camPicked() ? roomInsp : right;
    const parts = [...root.querySelectorAll<HTMLElement>('.card, .tile5')];
    let found = 0;
    for (const el of parts) {
      const hit = !q || (el.textContent ?? '').toLowerCase().includes(q) || [...el.querySelectorAll<HTMLInputElement>('input, select')].some((i) => (i.value ?? '').toLowerCase().includes(q));
      el.classList.toggle('find5-hid', !hit);
      if (q && hit) { found++; if (el.classList.contains('folded')) { el.classList.remove('folded'); el.dataset.findOpened = '1'; } }
      else if (!q && el.dataset.findOpened) { el.classList.add('folded'); delete el.dataset.findOpened; }
    }
    inspCount.textContent = q ? (found ? `${found} found` : 'none here') : '';
  }
  const dockSub: Record<Dock, HTMLElement> = { tree: h('small'), lib: h('small'), insp: h('small') };
  const dockTab = (d: Dock, icon: string, label: string) => h('button', { type: 'button', class: 'dock-tab', 'data-dock': d, 'aria-label': label, onclick: () => tapDock(d) },
    h('i', null, icon), h('span', null, h('b', null, label), dockSub[d]));
  const dockTabs = h('nav', { class: 'docktabs', 'aria-label': 'Panels' }, dockTab('tree', '🌳', 'In this room'), dockTab('lib', '📁', 'Library'), dockTab('insp', '🔧', 'Inspector'));
  const phoneAction = (id: string, icon: string, label: string, act: () => void) => h('button', {
    type: 'button', class: 'phone-action', 'data-phone-action': id, 'aria-label': label, title: label, onclick: act,
  }, h('i', { 'aria-hidden': 'true' }, pfIcon(id) ?? icon), h('span', null, label));
  const phoneActions = h('nav', { class: 'phone-actions', 'aria-label': 'Create, select, edit, and logic' },
    phoneAction('create', '＋', 'Create', createActionSheet),
    phoneAction('select', '⌖', 'Select', selectActionSheet),
    phoneAction('edit', '✎', 'Edit', editAction),
    phoneAction('logic', '🧩', 'Logic', logicActionSheet));
  // ↔ SIDEWAYS, THE TWO SIDE COLUMNS: a bar on each one's inner edge drags it wider or narrower (dragged almost shut:
  // it folds); « » fold one to a thin rail of its buttons, a tap on the rail opens it again. Kept on this device.
  const railBtn = (icon: string, title: string, act: () => void) => h('button', { type: 'button', class: 'rail5-b', title, 'aria-label': title, onclick: act }, icon);
  const railL = h('div', { class: 'rail5 rail5-l' },
    railBtn('🌳', 'In this room', () => { leftTab = 'tree'; setCol('l', false); }),
    railBtn('📁', 'Library', () => { leftTab = 'lib'; setCol('l', false); }));
  const railR = h('div', { class: 'rail5 rail5-r' }, railBtn('🔧', 'Inspector', () => setCol('r', false)));
  const colGrip = (side: 'l' | 'r') => {
    const g = h('div', { class: `colgrip5 colgrip5-${side}`, role: 'separator', 'aria-label': side === 'l' ? 'Drag to size the left column' : 'Drag to size the inspector' });
    let x0 = 0, w0 = 0, id = -1;
    g.addEventListener('pointerdown', (e) => {
      id = e.pointerId; x0 = e.clientX;
      w0 = (side === 'l' ? pTree.offsetWidth || pLib.offsetWidth : pInsp.offsetWidth);
      try { g.setPointerCapture(id); } catch { /* fine */ }
      g.classList.add('on');
    });
    g.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const w = Math.round(w0 + (side === 'l' ? 1 : -1) * (e.clientX - x0));
      const most = Math.round(shell.clientWidth * 0.42);
      colW[side] = Math.max(120, Math.min(most, w));
      shell.style.setProperty(side === 'l' ? '--lw-user' : '--rw-user', `${colW[side]}px`);
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1; g.classList.remove('on');
      // (dragged almost shut: folded to its rail)
      if ((colW[side] ?? 999) <= 130) { colW[side] = undefined; shell.style.removeProperty(side === 'l' ? '--lw-user' : '--rw-user'); setCol(side, true); return; }
      keepShell(); requestAnimationFrame(() => fitStage());
    };
    g.addEventListener('pointerup', up);
    g.addEventListener('pointercancel', up);
    return g;
  };
  const workspace = createWorkspace();
  roomHost.el = center; roomHost.fit = () => fitStage();
  const shell = h('div', { class: 'shell5' }, center, pTree, pLib, pInsp, dockTabs, phoneActions, railL, railR, colGrip('l'), colGrip('r'), workspace.el);
  shell.style.setProperty('--dock-share', String(dockShare));
  // 🌍 📦 🧠 🖼️ 🧰 THE GOAL BAR (v3 Phase 1): the editor's areas by what you want to do. Each tile calls what was already
  // here, so no project state moves when you switch tabs; Classic (the old four-button bar) stays in 🧰 More.
  const goalHooks = {
    node: () => { const o = selectedObject(); return o ? { id: o.id, name: o.name } : null; },
    find: (q?: string) => openFinder(q),
    viewScene: () => setEnv('room'), view3d: () => setEnv('3d'), rooms: () => roomsSheet(),
    roomSettings: () => { setEnv('room'); pickRoom(true); openDock('insp'); }, tools: () => toolsSheet(),
    addObject: () => { setEnv('room'); addObject(); },
    addSprite: () => { setEnv('room'); void import('./spriteAdd').then((m) => m.openSpriteAdd()); },
    backToRoom: () => {
      if (goalArea() === 'room') return false;
      if (state.tool === 'ui') { state.tool = 'move'; changed('selection'); }
      roomPicked = false; setEnv('room'); openDock(null); return true;
    },
    paste: () => { setEnv('room'); void import('./pasteIn').then((m) => m.openPaste()); },
    manageRooms: () => openRoomsOverview(), copyRoom: () => copyRoom(),
    snapToggle: () => ({ on: state.snap, flip: () => { state.snap = !state.snap; renderToolbar(); stage.draw(); toast(state.snap ? '🧲 Snap on' : '🧲 Snap off', 1000); } }),
    inRoom: () => { state.viewPan = false; state.tool = 'move'; setEnv('room'); openDock('tree'); },
    wholeProject: () => { setEnv('room'); openDock('lib'); }, settings: () => editAction(),
    objectsList: () => { setEnv('room'); assetSection = 'nodes'; try { localStorage.setItem('pocketforge-assets-section', 'nodes'); } catch { /* fine */ } leftTab = 'lib'; libView = 'list'; try { localStorage.setItem('pocketforge-lib-view', 'list'); } catch { /* fine */ } pLib.dataset.view = 'list'; keepShell(); openDock('lib'); },
    inObjects: () => goalArea() === 'objects',
    card: (name: 'Behaviours' | 'Mechanics') => { const o = selectedObject(); if (!o) return; setEnv('room'); searchHooks.toNodeCard?.(o.id, name); if (upright()) openDock('insp'); },
    blocks: () => setEnv('events'), code: () => { setEnv('room'); state.tab = 'code'; changed('inspector'); openDock('insp'); },
    hybrid: () => { const o = selectedObject(); if (o) { setEnv('workspace'); workspace.openCode(o.id); } },
    say: () => { setEnv('room'); stage.toggleSay(true); },
    assistant: () => { void import('./assistantLink').then((m) => m.toggleAssistant()); },
    checkGame: () => { void import('./checkerLink').then((m) => m.openGameCheck()); },
    addUi: () => { setEnv('room'); openDock(null); uiAdd(); },
    arrangeUi: () => { setEnv('room'); state.viewPan = false; state.tool = 'ui'; state.tab = 'object'; roomPicked = false; changed('selection'); },
    previewDevice: () => { sheet('📱 Preview on a device', h('div', { class: 'field' }, previewPicker())); },
    play: () => play(),
    sounds: () => { setEnv('workspace'); workspace.openAssets('sounds'); }, images: () => { setEnv('workspace'); workspace.openAssets('sprites'); },
    packs: () => { void import('./libraryLink').then((m) => m.openPacks()); }, library: () => { void import('./libraryLink').then((m) => m.openMyLibrary()); },
    sayWords: () => { void import('./sayPacks').then((m) => m.openSayPacks()); }, academy: () => openAcademy(),
    workspace: () => setEnv('workspace'), allMenu: () => mainMenu(),
    output: () => { if (env !== 'room') setEnv('room'); setOut(!outOpen); },
    playtest: () => { void import('./checkerLink').then((m) => m.openGamePlaytest()); },
    whereIs: () => { void import('../tutorial/finder').then((m) => m.openFinder()); }, help: () => showHelp(),
    classic: () => classicNavOn(),
    setClassic: (on: boolean) => { keepClassicNav(on); shell.dataset.nav = on ? 'classic' : 'goal'; toast(on ? '🕹 Classic bar on' : '🌍 Room · Objects · Rules · Screens · More', 1800); requestAnimationFrame(() => fitStage()); },
  };
  /** Which tab is lit: where you are, as far as the editor knows it. */
  const goalArea = (): GoalArea => {
    if (env === 'events') return 'rules';
    if (env === 'workspace') return 'more';
    if (state.tool === 'ui' && !roomPicked) return 'screens';
    if (upright() && (dock === 'tree' || dock === 'lib' || (dock === 'insp' && !roomPicked))) return 'objects';
    return 'room';
  };
  const goal = buildGoalNav((a) => toggleGoal(a, goalHooks), goalArea);
  goalRefresh = goal.refresh;
  shell.dataset.nav = classicNavOn() ? 'classic' : 'goal';
  for (const side of ['l', 'r'] as const) if (colW[side]) shell.style.setProperty(side === 'l' ? '--lw-user' : '--rw-user', `${colW[side]}px`);
  function setCol(side: 'l' | 'r', folded: boolean) {
    colFold[side] = folded;
    keepShell(); markShell();
    requestAnimationFrame(() => fitStage());
  }

  /** Which part shows where: what you work on, the dock open (held upright), the tabs lit. */
  function markShell() {
    shell.dataset.env = env;
    shell.dataset.docked = dock ?? '';
    shell.dataset.left = leftTab;
    shell.dataset.foldL = colFold.l ? '1' : '';
    shell.dataset.foldR = colFold.r ? '1' : '';
    viewName.textContent = env === 'room' ? 'Scene' : env === '3d' ? '3D' : env === 'events' ? 'Events' : 'Workspace';
    envBar.querySelectorAll<HTMLElement>('[data-env]').forEach((b) => { const on = b.dataset.env === env; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    dockTabs.querySelectorAll<HTMLElement>('[data-dock]').forEach((b) => b.classList.toggle('on', b.dataset.dock === dock && !(env === 'events' && dock === 'insp')));
    goalRefresh();
  }
  function openDock(d: Dock | null) {
    dock = d; keepShell(); markShell();
    requestAnimationFrame(() => fitStage());
  }
  function tapDock(d: Dock) {
    // (🧩 Events has the inspector in the middle: 🔧 takes you back to the room, with it in the dock)
    if (d === 'insp' && env === 'events') { setEnv('room'); openDock('insp'); return; }
    openDock(dock === d ? null : d);
  }
  /** Held upright, a thing tapped again: its settings come up. */
  function settingsUp() { if (upright() && (dock !== 'insp' || env === 'events')) { if (env === 'events') setEnv('room'); openDock('insp'); } }
  /** Held upright, a thing picked: the 🔧 tab says so (a ring for a moment). */
  function pingInsp() {
    if (!upright() || dock === 'insp') return;
    const t = dockTabs.querySelector('[data-dock="insp"]');
    t?.classList.add('ping'); setTimeout(() => t?.classList.remove('ping'), 700);
  }
  function setEnv(e: Env) {
    const was = env;
    env = e;
    if (upright()) { dock = null; keepShell(); }
    if (was === '3d' && e !== '3d' && is3dViewOpen()) toggle3dView(sceneWrap, scene.pictures, renderToolbar);
    if (e === '3d' && !is3dViewOpen()) toggle3dView(sceneWrap, scene.pictures, renderToolbar);
    const ev = e === 'events';
    if (ev) { if (state.tab === 'game') state.tab = 'object'; if (state.tool === 'ui') state.tool = 'move'; roomPicked = false; }
    const evWas = state.eventsView;
    state.eventsView = ev;
    // (the room editor is lent to the Workspace's Room window while it's shown, and goes back to its own place after)
    if (e !== 'workspace' && center.parentElement !== shell) shell.prepend(center);
    workspace.setShown(e === 'workspace');
    // (an empty board shows the Room window, so Workspace is never a blank page)
    if (e === 'workspace' && !workspace.board.all().length) workspace.openRoom();
    markShell();
    if (evWas !== ev || was !== e) changed('inspector');
    requestAnimationFrame(() => fitStage());
  }
  /** (the events opened or closed some other way -- a card's ⤢ Big, the events' own ‹: what you work on follows) */
  function syncEnv() {
    if (state.eventsView && env !== 'events') setEnv('events');
    else if (!state.eventsView && env === 'events') setEnv('room');
    else if (env === '3d' && !is3dViewOpen()) { env = 'room'; markShell(); }
  }

  // (what the rest of the editor, a lesson or a search asks for by the old tabs' names)
  type PtTab = 'room' | 'objects' | 'node' | 'events' | 'game';
  function showTab(t: PtTab) {
    if (t === 'room') { if (env !== 'room') setEnv('room'); return; }
    if (t === 'objects') { openDock('lib'); return; }
    if (t === 'events') { setEnv('events'); return; }
    roomPicked = false;
    if (t === 'game') state.tab = 'game';
    else if (state.tab === 'game') state.tab = 'object';
    if (env === 'events') setEnv('room');
    openDock('insp');
    changed('inspector');
  }
  function setSheet(at: 'peek' | 'half' | 'full') {
    if (!upright()) return;
    if (at === 'peek') { openDock(null); return; }
    dockShare = at === 'full' ? 0.72 : 0.42; shell.style.setProperty('--dock-share', String(dockShare));
    openDock('insp');
  }
  roomSheets.toRoom = () => { if (env !== 'room') setEnv('room'); };
  // 🎓 what a tutorial may ask of the editor (tutorial/hooks.ts)
  // (a lesson's or a search's "the inspector" -- showTab('events') with the events not shown big -- is all of a node's
  // settings, its events among them)
  openSpritesWindow = () => { setEnv('workspace'); workspace.openAssets('sprites'); };
  editorHooks.showTab = (t) => {
    if (t === 'events') { state.eventsView = false; setNodeSection('all'); showTab('node'); return; }
    showTab(t);
  };
  editorHooks.showEvents = () => { if (state.tab === 'game') state.tab = 'object'; setEnv('events'); };
  editorHooks.leaveEvents = () => setEnv('room');
  editorHooks.setSheet = setSheet;
  editorHooks.tab = () => (env === 'events' ? 'events' : dock === 'lib' ? 'objects' : dock === 'insp' ? (state.tab === 'game' ? 'game' : 'node') : 'room');
  editorHooks.play = () => play();
  editorHooks.playProject = (p) => play(p);
  window.addEventListener('resize', () => { markShell(); drawTree(); requestAnimationFrame(() => fitStage()); });

  // ---------- 🎥 a room's 3D cameras (camera3d.ts, cameraPanel.ts) ----------
  /** (the node picked as the camera was: picking another one -- in 📁 Library -- unpicks the camera) */
  let camPickedObj: string | null = null;
  /** The camera picked, in the room being edited. */
  const camPicked = () => (state.cam3dSel ? editRoom().cameras3d?.find((c) => c.id === state.cam3dSel) ?? null : null);
  function pickCamera(id: string, settings = false) {
    const again = state.cam3dSel === id;
    roomPicked = false;
    state.cam3dSel = id;
    state.selectedInstanceId = null; state.selectedIds = [];
    if (state.tool === 'ui') { state.tool = 'move'; state.uiSel = null; }
    if (state.tab === 'game') state.tab = 'object';
    if (env === 'events') setEnv('room');
    camPickedObj = state.selectedObjectId;
    changed('selection');
    if (again || settings) settingsUp(); else pingInsp();
  }
  /** 🎥 Open the room's 🎥 Cameras row in 🌳 In this room (unfolded), so they are one tap away. */
  function showCameras() {
    setOpen('room5:cams', true);
    openDock('tree');
    changed('selection');
  }
  /** 🎥 ＋ a camera: its kind picked, then placed (a static one at the room's south edge, looking in). */
  function addCamera() {
    const room = editRoom(), p = state.project;
    const RW = Math.max(p.settings.width, room.width ?? 0), RH = Math.max(p.settings.height, room.height ?? 0);
    // (what a camera on a node is on: the player's, or the node picked, or the first)
    const node = p.objects.some((o) => o.playable) ? '@player' : selectedObject()?.name ?? p.objects[0]?.name;
    tiles5('🎥 Add a 3D camera', [{ tiles: CAMERA3D_KINDS.map((k) => ({ icon: k.icon, label: k.label, sub: k.about.split(':')[0].split(',')[0], attrs: { 'data-role': `add-camera-${k.kind}` }, act: () => {
      const cam = newCamera3d(room, k.kind, uid(), RW, RH, node);
      (room.cameras3d ??= []).push(cam);
      if (!room.view3d?.on) toast('🎥 Added · this room plays flat: 🧊 Play this room in 3D (in its settings) to see by it', 3200);
      setOpen('room5:cams', true);
      changed('scene');
      pickCamera(cam.id, true);
    } })) }]);
  }
  function drawCamInsp(cam: Camera3D) {
    const room = editRoom();
    mount(roomInsp, cameraPanel(room, cam, {
      changed: (whole) => { changed(whole ? 'inspector' : 'scene'); if (whole) drawTree5(); liveSync(); },
      live: (id) => toggleLive(id, () => {}),
      liveOn: (id) => liveCameraId() === id,
      lookThrough: (id) => { lookThrough(id); if (env !== '3d') setEnv('3d'); if (upright()) openDock('insp'); },
      duplicate: () => {
        const list = room.cameras3d ?? [];
        const copy: Camera3D = { ...structuredClone(cam), id: uid(), name: `${cam.name} copy` };
        if (copy.kind === 'static' && copy.look !== 'ride') { copy.x = (copy.x ?? 0) + 40; copy.y = (copy.y ?? 0) - 40; }
        list.splice(list.indexOf(cam) + 1, 0, copy);
        changed('scene'); pickCamera(copy.id, true);
      },
      remove: () => {
        room.cameras3d = (room.cameras3d ?? []).filter((c) => c !== cam);
        if (!room.cameras3d.length) delete room.cameras3d;
        if (room.startCamera3d === cam.id) delete room.startCamera3d;
        if (throughId() === cam.id) lookThrough(null);
        if (liveCameraId() === cam.id) closeLive();
        state.cam3dSel = null;
        changed('all');
      },
    }));
  }

  // ---------- 🌳 picking (one rule: tap once to pick it, again for its settings) ----------
  function pickRoom(settings = false, quiet = false) {
    const again = roomPicked && !quiet;
    roomPicked = true;
    state.cam3dSel = null;
    state.selectedInstanceId = null; state.selectedIds = [];
    if (state.tool === 'ui') { state.tool = 'move'; state.uiSel = null; }
    if (state.tab === 'game') state.tab = 'object';
    if (env === 'events') setEnv('room');
    changed('selection');
    if (again || settings) settingsUp(); else pingInsp();
  }
  const treeHooks: TreeHooks = {
    game: () => {
      state.cam3dSel = null;
      const again = state.tab === 'game' && !roomPicked;
      roomPicked = false; state.tab = 'game';
      if (env === 'events') setEnv('room');
      changed('inspector');
      if (again) settingsUp(); else pingInsp();
    },
    room: () => pickRoom(),
    roomPicked: () => roomPicked,
    copy: (id) => {
      const inst = editRoom().scene.find((i) => i.id === id);
      if (!inst) return;
      state.cam3dSel = null;
      const again = !roomPicked && state.tab !== 'game' && state.selectedInstanceId === id;
      roomPicked = false;
      if (state.tab === 'game') state.tab = 'object';
      if (state.tool !== 'move' && state.tool !== 'scale') state.tool = 'move';
      state.selectedObjectId = inst.objectId; state.selectedInstanceId = id; state.selectedIds = [id]; state.uiSel = null;
      changed('selection');
      if (again) settingsUp(); else pingInsp();
    },
    node: (id) => {
      state.cam3dSel = null;
      const again = !roomPicked && state.tab !== 'game' && state.selectedObjectId === id && !state.selectedInstanceId;
      roomPicked = false;
      if (state.tab === 'game') state.tab = 'object';
      if (state.tool === 'ui') state.tool = 'move';
      state.selectedObjectId = id; state.selectedInstanceId = null; state.selectedIds = []; state.openBlocks.clear();
      changed('selection');
      if (again) settingsUp(); else pingInsp();
    },
    ui: (id, owner = 'room') => {
      state.cam3dSel = null;
      const again = state.tool === 'ui' && state.uiSel?.owner === owner && state.uiSel.id === id;
      roomPicked = false;
      state.tool = 'ui'; state.tab = 'object'; state.uiSel = { owner, id };
      if (owner !== 'room') state.selectedObjectId = owner;
      if (env === 'events') setEnv('room');
      changed('all');
      if (again) settingsUp(); else pingInsp();
    },
    addUi: () => { roomPicked = false; if (env !== 'room') setEnv('room'); uiAdd(); },
    tool: (t, path) => {
      state.viewPan = false; state.tool = t;
      if (t === 'path') state.pathId = path ?? '';
      if (env !== 'room') setEnv('room');
      changed('selection');
    },
    background: () => { const r = editRoom(); pickColour(r.background ?? state.project.settings.background, (c) => { r.background = c; changed('scene'); }); },
    camera: (id) => pickCamera(id),
    addCamera: () => addCamera(),
  };
  // (a copy tapped again in the room: its settings; empty room tapped: the room picked)
  scene.onRetap = () => settingsUp();
  // (🎥 a camera's 🎥 tapped in the room: picked -- again, its settings)
  scene.onCamPick = (id) => pickCamera(id);
  // (quietly: a double tap on empty room fits the view, it doesn't open the room's settings)
  scene.onEmptyTap = () => { if (!state.viewPan) pickRoom(false, true); };

  // ---------- ☰ 🛠 🚪 💬: the sheets of tiles ----------
  function mainMenu() {
    const sample = (what: string, make: () => Project) => () => { if (confirm(`Load ${what}? ${keepNote()}`)) void keepAndSet(make()); };
    tiles5(`⚒️ ${state.project.name || 'PocketForge'}`, [
      { title: 'Views', tiles: [
        { icon: '🗺', label: 'Scene', sub: 'select and arrange', act: () => setEnv('room') },
        { icon: '🧊', label: '3D', sub: 'look round the room', act: () => setEnv('3d') },
        { icon: '🧩', label: 'Events', sub: 'blocks for the selected node', act: () => setEnv('events') },
        { icon: '🪟', label: 'Workspace', sub: 'advanced board', act: () => setEnv('workspace') },
        { icon: '📦', label: 'Packs', sub: 'PocketForge library', act: () => { void import('./libraryLink').then((m) => m.openPacks()); } },
      ] },
      { title: 'Your games', tiles: [
        { icon: '🏠', label: 'Home', sub: 'your games', act: () => openHome() },
        { icon: '📄', label: 'New game', sub: 'empty', act: () => { if (confirm(`Start a new empty project? ${keepNote()}`)) { void autoSnapshot('before a new project'); void newBlank().then((ok) => { if (ok) homeHooks.gameBasics(); }); } } },
        { icon: '⚡', label: 'Quick Create', sub: 'a few questions', act: () => { void import('../create/quickCreate').then((m) => m.openQuickCreate({ open: (p) => { if (!homeStatus().available && !confirm(`Make “${p.name}” in place of this game? ${keepNote()}`)) return; void autoSnapshot('before a new project'); void newGame(p).then((ok) => { if (ok) toast(`${p.name}: tap ▶ Play`, 1800); }); } })); } },
        { icon: '🧩', label: 'From a template', sub: 'tank, platformer…', act: () => openTemplates() },
        { icon: '📂', label: 'Open .zip', act: openProject },
        { icon: '💾', label: 'Save .zip', sub: 'to Downloads', act: () => void saveZip() },
        { icon: '🎮', label: 'Export game', sub: 'web, .exe, .apk', act: () => openExport() },
        { icon: '📸', label: 'Snapshots', sub: 'go back', act: () => openSnapshots() },
        { icon: '📥', label: 'Offline copy', sub: 'PocketForge.html', act: () => { if (downloadEditorHtml()) toast('Saved PocketForge.html — open it from Files anytime'); else toast('Works in the built app (not dev mode).'); } },
      ] },
      { title: 'Bring in', tiles: [
        { icon: '🧍', label: 'Live 3D models', sub: '.glb, CCBS bodies', act: () => { void import('./liveModelPanel').then((m) => m.openModelPicker(null)); } },
        { icon: '🧍', label: 'Character Builder', act: () => { void import('./builderLink').then((m) => m.openBuilder()); } },
        { icon: '🧊', label: '3D model', sub: '.glb → sprites', act: importModel },
        { icon: '🎞', label: 'Sprite sheet', sub: '.zip (CCBS)', act: importSprite },
      ] },
      { title: 'Check', tiles: [
        { icon: '🩺', label: 'Check my game', sub: 'problems, with fixes', act: () => { void import('./checkerLink').then((m) => m.openGameCheck()); } },
        { icon: '🐞', label: 'Output', sub: outLines.length ? `${outLines.length} lines` : 'errors, logs', on: outOpen, act: () => { if (env !== 'room') setEnv('room'); setOut(!outOpen); } },
        { icon: '🤖', label: 'Playtest', sub: 'played for you', act: () => { void import('./checkerLink').then((m) => m.openGamePlaytest()); } },
      ] },
      { title: 'Help & more', tiles: [
        { icon: '🎓', label: 'Academy', sub: 'tutorials, lessons', act: () => openAcademy() },
        { icon: '🔍', label: 'Search everything', act: () => openFinder() },
        { icon: '🔎', label: 'Where is…?', sub: 'find a feature', act: () => { void import('../tutorial/finder').then((m) => m.openFinder()); } },
        { icon: '🧭', label: 'Forge assistant', act: () => { void import('./assistantLink').then((m) => m.toggleAssistant()); } },
        { icon: '🤖', label: 'Forge AI', sub: 'your own key', act: () => { void import('../ai/aiPanel').then((m) => m.openForgeAi()); } },
        { icon: '📚', label: 'My Library', sub: 'mechanics, commands', act: () => { void import('./libraryLink').then((m) => m.openMyLibrary()); } },
        { icon: '🗂', label: 'Say it’s words', sub: 'vocabulary packs', act: () => { void import('./sayPacks').then((m) => m.openSayPacks()); } },
        { icon: '🎬', label: 'Show me', sub: 'record what you do', act: () => { void import('./recordLink').then((m) => m.toggleRecording()); } },
        { icon: '🏅', label: 'Your progress', sub: 'XP and badges', act: () => { void import('../progress/progressScreen').then((m) => m.openProgress()); } },
        { icon: '❓', label: 'How it works', act: () => showHelp() },
        { icon: '🔄', label: 'Updates', act: () => void checkForUpdates() },
        { icon: '🧹', label: 'Clear saved files', sub: 'your games stay', act: () => void clearAppFiles() },
      ] },
      { title: 'Samples', tiles: [
        { icon: '🐜', label: 'Bug Catcher', act: sample('the Bug Catcher sample', bugCatcher) },
        { icon: '🐜', label: 'Ant Bag Battle', act: sample('the Ant Bag Battle sample', antBag) },
        { icon: '🧪', label: 'Feature demos', act: sample('the feature demos', featureDemos) },
        { icon: '🐜', label: 'Ant Trail', act: sample('the Ant Trail sample', antTrail) },
        { icon: '🐜', label: 'Ant Farm', act: sample('the Ant Farm', antFarm) },
      ] },
    ], null,
    // (what the phone tells of its memory and screen, and the version: a screenshot of it says what an iPhone did)
    h('div', { class: 'menu5-foot' }, h('div', null, memoryLine()), h('div', null, screenLine()), h('div', null, `PocketForge ${__PF_VERSION__} · ${navigator.onLine ? '● online' : '● offline'}`)));
  }
  /** The existing editor areas, kept reachable from one Views menu on phones. */
  function viewsSheet() {
    tiles5('Views', [
      { title: 'Editor areas', tiles: [
        { icon: '🗺', label: 'Scene', sub: 'select and arrange', on: env === 'room', act: () => setEnv('room') },
        { icon: '🧊', label: '3D', sub: 'look round the room', on: env === '3d', act: () => setEnv('3d') },
        { icon: '🧩', label: 'Events', sub: 'blocks for the selected node', on: env === 'events', act: () => setEnv('events') },
        { icon: '🪟', label: 'Workspace', sub: 'advanced board', on: env === 'workspace', act: () => setEnv('workspace') },
        { icon: '📦', label: 'Packs', sub: 'PocketForge library', act: () => { void import('./libraryLink').then((m) => m.openPacks()); } },
      ] },
    ]);
  }
  async function saveZip() {
    // (models kept only on this device go inside the zip, so it opens anywhere; downloadable ones stay links)
    const { withModelsInside } = await import('../modelBytes');
    endPreview();
    try { saveProject(await withModelsInside(state.project, 'portable')); toast('Saved — check Files › Downloads 💾'); earn('game.exported', { id: currentGameId() ?? state.project.name }); }
    catch (err) { alert('Could not save:\n' + (err as Error).message); }
  }
  /** 🛠 Tools: what a finger does in the room. */
  function toolsSheet() {
    const obj = selectedObject();
    const use = (t: typeof state.tool) => () => { state.viewPan = false; state.tool = t; if (t === 'ui') state.tab = 'object'; roomPicked = false; changed('selection'); };
    const on = (t: typeof state.tool) => state.tool === t && !state.viewPan;
    tiles5('🛠 Tools', [
      { title: 'Put things in', tiles: [
        { icon: '＋', label: 'Place', sub: obj ? obj.name : 'pick a node first', on: on('place'), disabled: !obj, act: use('place'), attrs: { title: 'Place: tap the room to put copies of the picked node in' } },
        { icon: '⤢', label: 'Size', sub: 'stretch a copy', on: on('scale'), act: use('scale'), attrs: { title: 'Size: drag a copy’s corner' } },
        { icon: '🖼', label: 'UI', sub: 'score, health, buttons', on: on('ui'), hot: !(editRoom().ui ?? []).length, act: () => uiAdd(), attrs: { title: 'Design the UI: text, bars, panels, pictures' } },
      ] },
      { title: 'Shape the room', tiles: [
        { icon: '▦', label: 'Tiles', sub: 'walls & floor', on: on('tiles'), act: use('tiles'), attrs: { title: 'Paint tiles (floors, walls)' } },
        { icon: '〰', label: 'Paths', sub: 'a route to follow', on: on('path'), act: use('path'), attrs: { title: 'Draw paths to follow' } },
        { icon: '⛰', label: 'Terrain', sub: 'shape & paint', on: on('terrain'), act: use('terrain'), attrs: { title: 'Shape and paint the ground' } },
      ] },
      { title: 'Cameras', tiles: ((): Parameters<typeof tiles5>[1][number]['tiles'] => {
        // the one 🎥 Camera button follows the room: a 3D room's cameras, or a flat room's 2D camera
        const room = editRoom(), is3d = !!room.view3d?.on, n = (room.cameras3d ?? []).length;
        return [
          is3d
            ? { icon: '🎥', label: '3D cameras', sub: n ? `${n} here · tap to see` : 'none yet · add one', attrs: { 'data-role': 'tools-camera', title: 'This room plays in 3D: its 3D cameras' }, act: () => (n ? showCameras() : addCamera()) }
            : { icon: '🎥', label: 'Camera', sub: 'size, follow, zoom (2D)', attrs: { 'data-role': 'tools-camera', title: 'This room plays flat: its camera' }, act: () => roomCameraSheet(room) },
          is3d && { icon: '＋', label: 'Add 3D camera', sub: 'first person, third, orbit…', attrs: { 'data-role': 'tools-add-camera' }, act: () => addCamera() },
          is3d && { icon: '📐', label: 'Room camera', sub: 'what it follows, zoom', attrs: { 'data-role': 'tools-room-camera' }, act: () => roomCameraSheet(room) },
          { icon: '🧊', label: is3d ? 'Play flat (2D)' : 'Play in 3D', sub: is3d ? 'cameras are kept' : 'turns this room 3D', attrs: { 'data-role': 'tools-room-3d' }, act: () => {
            room.view3d = { ...(room.view3d ?? {}), on: !is3d };
            toast(is3d ? '🚪 This room plays flat again · its 3D cameras are kept' : '🧊 This room plays in 3D · add a camera in 🎥', 3000);
            changed('all');
          } },
        ];
      })() },
      { title: 'View', tiles: [
        { icon: '🧲', label: 'Snap to grid', sub: state.snap ? 'on' : 'off', on: state.snap, act: () => { state.snap = !state.snap; renderToolbar(); stage.draw(); toast(state.snap ? '🧲 Snap on' : '🧲 Snap off', 1000); } },
        { icon: '🫰', label: 'Turn snap', sub: state.turnSnap ? `${state.turnSnap}°` : 'off', act: () => { const o = [0, 1, 5, 10, 15, 30, 90]; state.turnSnap = o[(o.indexOf(state.turnSnap) + 1) % o.length]; try { localStorage.setItem('pocketforge-turn-snap', String(state.turnSnap)); } catch { /* fine */ } renderToolbar(); stage.draw(); toast(`🫰 Turn snap ${state.turnSnap ? state.turnSnap + '°' : 'off'}`, 1000); } },
        { icon: '▦', label: 'Grid', sub: `${editRoom().tiles?.size ?? TILE_SIZE} px cells`, act: () => gridSheet() },
        { icon: '📱', label: 'Preview', sub: state.preview ? state.preview.name : 'on a device', on: !!state.preview, act: () => { sheet('📱 Preview on a device', h('div', { class: 'field' }, previewPicker())); } },
        { icon: '🎬', label: 'Show me', sub: 'record what you do', act: () => { void import('./recordLink').then((m) => m.toggleRecording()); } },
      ] },
    ]);
  }
  /** 🚪 Rooms: go to one, make one, the order. */
  function roomsSheet() {
    const p = state.project, rooms = roomsOf(p), room = editRoom(), at = rooms.indexOf(room);
    const moveTo = (k: number) => { rooms.splice(at, 1); rooms.splice(k, 0, room); changed('all'); };
    tiles5('🚪 Rooms', [
      { title: 'Go to', tiles: rooms.map((r, i) => ({ icon: r.view3d?.on ? '🧊' : '🚪', label: `${i + 1}. ${r.name}`, sub: r.id === room.id ? 'you’re here' : `${r.scene.length} things`, on: r.id === room.id, act: () => goRoom(r.id) })) },
      { title: 'Rooms', tiles: [
        { icon: '＋', label: 'New room', act: () => { const r = { id: uid(), name: newRoomName(p), scene: [] }; rooms.splice(at + 1, 0, r); goRoom(r.id); } },
        { icon: '⧉', label: 'Copy this one', sub: 'with all in it', act: copyRoom },
        { icon: '🗂', label: 'All rooms', sub: 'side by side', act: () => openRoomsOverview() },
        at > 0 && { icon: '⬆️', label: 'Move earlier', act: () => moveTo(at - 1) },
        at < rooms.length - 1 && { icon: '⬇️', label: 'Move later', act: () => moveTo(at + 1) },
        { icon: '🔧', label: 'This room’s settings', sub: 'in 🔧 Inspector', act: () => pickRoom(true) },
      ] },
    ]);
  }
  function createActionSheet() {
    tiles5('Create', [
      { title: 'Add to this game', tiles: [
        { icon: '🔷', label: 'Object', sub: 'make and place a node', act: () => { setEnv('room'); addObject(); } },
        { icon: '🎨', label: 'Sprite', sub: 'draw one, or add a picture, GIF, emoji or 3D model', act: () => { setEnv('room'); void import('./spriteAdd').then((m) => m.openSpriteAdd()); } },
        { icon: '🚪', label: 'Room', sub: 'add a new room', act: () => {
          const p = state.project, room = { id: uid(), name: newRoomName(p), scene: [] };
          roomsOf(p).push(room); goRoom(room.id); setEnv('room'); pickRoom(true); openDock('insp');
        } },
        { icon: '🗂', label: 'Manage rooms', sub: 'open, duplicate, rename, delete', act: () => openRoomsOverview() },
        { icon: '🖼', label: 'Screen UI', sub: 'buttons, text, health bars', act: () => { setEnv('room'); openDock(null); uiAdd(); } },
      ] },
      { title: 'Assets', tiles: [
        { icon: '🎞', label: 'Import sprite sheet', sub: 'make an animated node', act: () => { setEnv('room'); void importSprite(); } },
        { icon: '🔊', label: 'Sounds', sub: 'add or pick audio', act: () => { setEnv('workspace'); workspace.openAssets('sounds'); } },
        { icon: '🖼', label: 'Sprites & images', sub: 'browse or draw', act: () => { setEnv('workspace'); workspace.openAssets('sprites'); } },
      ] },
    ]);
  }
  function selectActionSheet() {
    tiles5('Select', [
      { title: 'Find something to work on', tiles: [
        { icon: '🌳', label: 'In this room', sub: 'objects and screen UI', act: () => { state.viewPan = false; state.tool = 'move'; setEnv('room'); openDock('tree'); } },
        { icon: '📁', label: 'Whole project', sub: 'objects, rooms, and assets', act: () => { setEnv('room'); openDock('lib'); } },
        { icon: '🔍', label: 'Search everything', sub: 'settings, blocks, code, rooms', act: () => openFinder() },
        { icon: '🗺', label: 'Select in scene', sub: 'tap an object to pick it', act: () => { state.viewPan = false; state.tool = 'move'; setEnv('room'); } },
      ] },
    ]);
  }
  function editAction() {
    if (env !== 'room') setEnv('room');
    if (state.tab === 'game' && !roomPicked) state.tab = 'object';
    openDock('insp');
    changed('inspector');
  }
  function logicActionSheet() {
    const obj = selectedObject();
    tiles5('Logic', [
      { title: obj ? `Logic · ${obj.name}` : 'Choose a node first', tiles: [
        { icon: '🧩', label: 'Blocks & events', sub: 'edit when / do blocks', disabled: !obj, act: () => { if (obj) setEnv('events'); } },
        { icon: '</>', label: 'Code + blocks', sub: 'open linked code editor', disabled: !obj, act: () => { if (obj) { setEnv('workspace'); workspace.openCode(obj.id); } } },
        { icon: '🚪', label: 'Room settings', sub: 'this room’s own settings', act: () => { setEnv('room'); pickRoom(true); openDock('insp'); } },
      ] },
    ]);
    if (!obj) toast('Pick a node in the room or Select menu to edit its logic.');
  }
  /** </> The Code button on a held copy: how do you want to open its logic? */
  function codeActionSheet() {
    const obj = selectedObject();
    if (!obj) { toast('Pick a node first.'); return; }
    tiles5('Code', [
      { title: `Code · ${obj.name}`, tiles: [
        { icon: '🧩', label: 'Blocks', sub: 'when / do blocks', act: () => setEnv('events') },
        { icon: '</>', label: 'Code', sub: 'its script, in the inspector', act: () => { setEnv('room'); state.tab = 'code'; changed('inspector'); openDock('insp'); } },
        { icon: '⚡', label: 'Hybrid', sub: 'blocks and code side by side', act: () => { setEnv('workspace'); workspace.openCode(obj.id); } },
      ] },
    ]);
  }
  window.addEventListener('pf:code', codeActionSheet);
  function goRoom(id: string) { state.roomId = id; state.selectedInstanceId = null; state.selectedIds = []; changed('all'); }
  function copyRoom() {
    const p = state.project, rooms = roomsOf(p), room = editRoom(), at = rooms.indexOf(room);
    const r = { ...JSON.parse(JSON.stringify(room)), id: uid(), name: newRoomName(p, room.name.replace(/\s*\d+$/, '') || 'Room') };
    for (const i of r.scene) i.id = uid();
    rooms.splice(at + 1, 0, r); goRoom(r.id);
  }
  /** 🔧 The room's own settings, in the inspector (its row in the tree, or empty room tapped). */
  function drawRoomInsp() {
    const p = state.project, room = editRoom(), rooms = roomsOf(p), at = rooms.indexOf(room);
    const tile = (icon: string, label: string, sub: string, act: () => void) => h('button', { type: 'button', class: 'tile5', onclick: act }, h('i', null, icon), h('span', { class: 'tile5-l' }, label), sub ? h('small', null, sub) : null);
    mount(roomInsp,
      h('div', { class: 'ih5' }, h('span', { class: 'ih5-ic' }, room.view3d?.on ? '🧊' : '🚪'),
        h('div', null, h('h3', null, room.name), h('p', null, `room ${at + 1} of ${rooms.length} · ${room.width ?? p.settings.width} × ${room.height ?? p.settings.height}`))),
      h('div', { class: 'sec5' }, 'This room'),
      h('div', { class: 'tile-grid5' },
        tile('✏️', 'Rename', '', () => { const n = prompt('Room name:', room.name)?.trim(); if (n && n !== room.name) { renameRoomReferences(room.name, n); room.name = n; changed('all'); } }),
        tile('📐', 'Size & camera', room.width || room.height ? `${room.width ?? p.settings.width}×${room.height ?? p.settings.height}` : 'the game’s', () => roomCameraSheet(room)),
        tile('🧊', '3D', room.view3d?.on ? 'plays in 3D' : 'off', () => room3dSheet(room)),
        tile('🎥', '3D cameras', (room.cameras3d ?? []).length ? `${(room.cameras3d ?? []).length} here` : 'add one', () => ((room.cameras3d ?? []).length ? showCameras() : addCamera())),
        tile('🎬', 'Transition in', room.transition ? room.transition.kind : 'none', () => transitionSheet(room)),
        tile('⏳', 'Loading screen', room.loading ? (room.loading.on === false ? 'off' : 'its own') : p.settings.loading ? 'the game’s' : 'none', () => loadingSheet(room)),
        tile('🎵', 'Music', room.music ? room.music : room.music === '' ? 'silence' : 'the game’s', () => roomMusicSheet(room.id)),
        tile('🎨', 'Background', room.background ? 'its own' : 'the game’s', () => treeHooks.background()),
        tile('▦', 'Grid', `${room.tiles?.size ?? TILE_SIZE} px cells`, () => gridSheet()),
        // 🖥 the score, lives and goal at the top here: auto (none on a title screen) → shown → hidden → auto
        tile('🖥', 'Score, lives & goal', room.hud === undefined ? 'auto' : room.hud ? 'shown here' : 'hidden here', () => {
          if (room.hud === undefined) room.hud = true; else if (room.hud) room.hud = false; else delete room.hud;
          toast(`🖥 Score, lives & goal in ${room.name}: ${room.hud === undefined ? 'auto — not on a title screen (the first room, with a button that goes on)' : room.hud ? 'shown' : 'hidden'}`, 3500);
          changed('scene');
        }),
      ),
      h('div', { class: 'acts5' },
        h('button', { class: 'btn', onclick: copyRoom }, '⧉ Copy room'),
        rooms.length > 1 ? h('button', { class: 'btn danger', onclick: () => { if (confirm(`Delete "${room.name}" and everything placed in it?`)) { rooms.splice(at, 1); roomPicked = false; goRoom(rooms[Math.max(0, at - 1)].id); } } }, '🗑 Delete room') : null));
  }
  /** 🖼 Add to the screen (uiQuick.ts): ready-made pieces and quick setups; ✋ Arrange: the UI tool on what's there. */
  function uiAdd() { openUiAdd(() => { state.viewPan = false; state.tool = 'ui'; state.tab = 'object'; roomPicked = false; changed('selection'); }); }
  /** 💬 Ask: Say it, or the Forge Assistant. */
  function askSheet() {
    tiles5('💬 Ask', [{ tiles: [
      { icon: '💬', label: 'Say it', sub: '“make the bug chase the ant”', act: () => stage.toggleSay(true), attrs: { 'data-role': 'ask-say' } },
      { icon: '🧭', label: 'Forge assistant', sub: 'build, find, fix', act: () => { void import('./assistantLink').then((m) => m.toggleAssistant()); }, attrs: { 'data-role': 'fab-assistant', 'data-tut': 'assistant' } },
    ] }]);
  }

  mount(root, topbar, shell, goal.el);
  markShell();
  // Start on the scene on phones; keep the full Workspace as the desktop starting view.
  const startInWorkspace = !upright();
  setEnv(startInWorkspace ? 'workspace' : 'room');
  if (startInWorkspace) setTimeout(() => { if (env === 'workspace') workspace.openRoom(); }, 0);

  // ---------- redraw functions ----------
  function renderTop() {
    nameEl.textContent = state.project.name;
  }

  let scrollToCard = '';
  // (the search box lives across redraws, so typing in it keeps its place)
  let treeQuery = '';
  // 📦 Assets' sub-tabs, held upright (the same strip as 🔷 Node's): its kinds a few at a time (kept on this device)
  const ASSET_SECTIONS: SubTab[] = [
    { id: 'nodes', icon: '🔷', label: 'Nodes' }, { id: 'rooms', icon: '🚪', label: 'Rooms' }, { id: 'sounds', icon: '🔊', label: 'Sounds' },
    { id: 'images', icon: '🖼', label: 'Images' }, { id: 'more', icon: '⋯', label: 'More', title: 'Item types, recipes, currencies, random tables, shapes, stories, game variables' },
  ];
  const ASSET_KINDS: Record<string, string[]> = { nodes: ['objects'], rooms: ['rooms'], sounds: ['sounds'], images: ['images'], more: ['items', 'recipes', 'currencies', 'tables', 'shapes', 'stories'] };
  let assetSection = (() => { try { const v = localStorage.getItem('pocketforge-assets-section'); return v && ASSET_KINDS[v] ? v : 'nodes'; } catch { return 'nodes'; } })();
  const treeBox = h('div', { class: 'obj-list' });
  const treeFind = h('input', { class: 'search-box tree-find', type: 'search', placeholder: '🔍 Find an asset or folder…', spellcheck: false, autocapitalize: 'off', autocorrect: 'off',
    oninput: () => { treeQuery = treeFind.value; drawTree(); } }) as HTMLInputElement;
  /** ✏️ Rename a node from its row in the Objects list: a small box, Enter or Rename. */
  function renameNodeSheet(o: ObjectDef) {
    const input = h('input', { class: 'search-box', value: o.name, 'data-role': 'rename-input', spellcheck: false, autocapitalize: 'off', autocorrect: 'off', style: { width: '100%' } }) as HTMLInputElement;
    let close = () => {};
    const go = () => { const v = input.value; close(); void import('./inspector').then((m) => m.renameNodeTo(o, v)); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    close = sheet(`✏️ Rename ${o.name}`, h('div', { class: 'rename-box' }, input, h('p', { class: 'hint tiny' }, 'Blocks, rules and code that name it follow the new name.'),
      h('button', { class: 'btn', type: 'button', onclick: go }, 'Rename')));
    setTimeout(() => { input.focus(); input.select(); }, 60);
  }
  function drawTree() {
    const p = state.project;
    const room = editRoom();
    const sel = selectedObject();
    const toGame = (card: string) => { try { localStorage.setItem('pocketforge-game-section', 'All'); } catch { /* fine */ } setOpen(`game:card:${card}`, true); scrollToCard = card; state.tab = 'game'; if (window.matchMedia('(orientation: portrait) and (max-width: 900px)').matches) showTab('game'); changed('inspector'); };
    const objIcon = (o: ObjectDef) => o.sprite.shape === 'model' && o.sprite.model?.thumb
      ? h('img', { class: 'obj-icon', src: o.sprite.model.thumb, alt: '', style: { objectFit: 'contain', background: 'transparent' } })
      : h('span', { class: 'obj-icon', style: { background: o.sprite.shape === 'emoji' || o.sprite.shape === 'model' ? 'transparent' : o.sprite.color } }, o.sprite.shape === 'emoji' ? (o.sprite.emoji || '❓') : o.sprite.shape === 'image' ? '🖼️' : o.sprite.shape === 'sheet' ? '🧊' : o.sprite.shape === 'model' ? '🧍' : '');
    const rooms = roomsOf(p);
    const kinds: TreeKind[] = [
      { key: 'objects', title: '🔷 Nodes', open: true,
        items: p.objects.map((o) => ({ id: o.id, label: o.playable ? `${o.name} 🎮` : o.name, icon: objIcon(o), count: String(room.scene.filter((i) => i.objectId === o.id).length), active: o.id === state.selectedObjectId,
          onTap: () => treeHooks.node(o.id), onRename: () => renameNodeSheet(o) })),
        extra: sel ? h('button', { class: 'icon-btn', title: `Move ${sel.name} to a folder`, 'aria-label': 'Move the selected node to a folder',
          onclick: () => pickFolder(p, 'objects', `📁 Move ${sel.name} to…`, folderOf(p, 'objects', sel.id), (f) => { setFolder(p, 'objects', sel.id, f); if (f) setOpen(`tree:objects:${f}`, true); changed('all'); }) }, '📁') : null },
      { key: 'rooms', title: '🚪 Rooms',
        items: rooms.map((r, i) => ({ id: r.id, label: `${i + 1}. ${r.name}`, icon: r.view3d?.on ? '🧊' : '🚪', count: String(r.scene.length), active: r.id === room.id,
          onTap: () => { if (r.id === room.id) pickRoom(); else goRoom(r.id); } })) },
      { key: 'sounds', title: '🔊 Sounds', items: p.assets.filter((a) => a.mime.startsWith('audio/')).map((a) => ({ id: a.id, label: a.name, icon: '🎵', onTap: () => toGame('🔊 Sounds & music') })) },
      { key: 'images', title: '🖼 Images', items: p.assets.filter((a) => a.mime.startsWith('image/')).map((a) => ({ id: a.id, label: a.name, icon: h('img', { class: 'obj-icon', src: a.dataUrl, alt: '', style: { objectFit: 'contain' } }),
        onTap: () => { const o = p.objects.find((x) => x.sprite.assetId === a.id); if (o) { state.selectedObjectId = o.id; changed('selection'); } else toast('No node uses this image yet'); } })) },
      { key: 'items', title: '🎒 Item types', items: (p.items ?? []).map((it) => ({ id: it.id, label: it.name, icon: it.icon || '🎒', onTap: () => toGame('🎒 Item types') })) },
      { key: 'recipes', title: '⚗️ Recipes', items: (p.recipes ?? []).map((r) => ({ id: r.id, label: r.name, icon: r.merge ? '⚗️' : '🔨', onTap: () => toGame('⚗️ Recipes') })) },
      { key: 'currencies', title: '💰 Currencies', items: (p.currencies ?? []).map((c) => ({ id: c.id, label: c.name, icon: c.icon || '💰', count: String(c.start), onTap: () => toGame('💰 Currencies') })) },
      { key: 'tables', title: '🎲 Random tables', items: (p.tables ?? []).map((t) => ({ id: t.id, label: t.name, icon: '🎲', count: String(t.rows.length), onTap: () => toGame('🎲 Random tables') })) },
      { key: 'shapes', title: '🧩 Shapes', items: (p.shapes ?? []).map((sh) => ({ id: sh.id, label: sh.name, icon: '🧩', onTap: () => toGame('🧩 Shapes') })) },
      { key: 'stories', title: '💬 Stories', items: (p.stories ?? []).map((st) => ({ id: st.id, label: st.name, icon: '💬', count: String(st.lines.length), onTap: () => toGame('💬 Stories') })) },
    ];
    // (upright, a sub-tab's kinds alone -- a search looks through all of them)
    // (v2.4: a sub-tab's kinds alone, sideways too -- a search looks through all of them)
    const one = !treeQuery;
    const shown = one ? kinds.filter((k) => ASSET_KINDS[assetSection].includes(k.key)) : kinds;
    treeBox.replaceChildren(
      assetTree(p, shown, treeQuery, () => changed('all')),
      ...(treeQuery || (one && assetSection !== 'more') ? [] : [h('button', { class: 'obj-item tree-link', onclick: () => toGame('🌍 Game variables') }, h('span', { class: 'obj-icon' }, '🌍'), h('span', { class: 'obj-name' }, `Game variables (${p.globals?.length ?? 0})`))]),
    );
  }
  // 📂 THE ASSET TREE (GameMaker's asset browser): every kind of asset in folders of your own (assetTree.ts)
  function renderLeft() {
    drawTree();
    const sel = selectedObject();
    mount(left,
      h('div', { class: 'panel-head lib5-head' }, h('span', null, '📁 Library'), swapTo('lib'), h('span', { class: 'spacer' }),
        h('button', { class: 'icon-btn libview5', title: libView === 'list' ? 'Show them as tiles' : 'Show them as a list', 'aria-label': libView === 'list' ? 'Tiles' : 'List',
          onclick: () => { libView = libView === 'list' ? 'tiles' : 'list'; try { localStorage.setItem('pocketforge-lib-view', libView); } catch { /* fine */ } pLib.dataset.view = libView; renderLeft(); } }, libView === 'list' ? '▦' : '☰'),
        h('button', { class: 'icon-btn colfold5', title: 'Fold this column away (more room)', 'aria-label': 'Fold the column', onclick: () => setCol('l', true) }, '«'),
        h('button', { class: 'icon-btn', 'data-tut': 'new-object', onclick: addObject, 'aria-label': 'New node', title: 'New node' }, '＋')),
      h('div', { class: 'tree-search' }, treeFind),
      subStrip(ASSET_SECTIONS, assetSection, (id) => { assetSection = id; try { localStorage.setItem('pocketforge-assets-section', id); } catch { /* fine */ } drawTree(); }, 'asset-sub'),
      treeBox,
      sel && h('div', { class: 'obj-actions' },
        // (🔷 held upright: from the node picked in the list to its settings)
        h('button', { class: 'btn small node-open', type: 'button', onclick: () => { state.eventsView = false; if (state.tab === 'game') state.tab = 'object'; showTab('node'); changed('inspector'); } }, '🔧 Settings'),
        h('button', { class: 'btn small', 'data-tut': 'copy-object', onclick: duplicateObject }, '⧉ Copy'),
        h('button', { class: 'btn small', 'data-role': 'node-where-used', title: 'Where this node is used', onclick: () => { void import('./whereUsedLink').then((m) => m.openUsed({ kind: 'node', id: sel.id })); } }, '🔎 Used'),
        h('button', { class: 'btn small danger', onclick: deleteObject }, '🗑 Delete'),
      ),
    );
  }

  /** ⤢ Scale's controls for the selected copy: width and height in %, linked or not, and back to 100%. */
  function scaleControls(): HTMLElement[] {
    const inst = editRoom().scene.find((i) => i.id === state.selectedInstanceId);
    if (state.tool !== 'scale' || !inst) return [];
    const set = (which: 'sx' | 'sy', pct: number) => {
      const v = Math.max(0.1, Math.min(10, (Number(pct) || 100) / 100));
      if (state.scaleLinked) { const k = v / (inst[which] ?? 1); inst.sx = Math.round((inst.sx ?? 1) * k * 100) / 100; inst.sy = Math.round((inst.sy ?? 1) * k * 100) / 100; }
      else inst[which] = v;
      changed('scene');
    };
    const box = (label: string, which: 'sx' | 'sy') => h('label', { class: 'tool scale-box' }, label,
      h('input', { type: 'number', inputmode: 'numeric', min: 10, max: 1000, step: 5, value: Math.round((inst[which] ?? 1) * 100), onchange: (e: Event) => set(which, Number((e.target as HTMLInputElement).value)) }), '%');
    return [
      box('W', 'sx'),
      h('button', { class: 'tool' + (state.scaleLinked ? ' active' : ''), title: 'Width and height together', onclick: () => { state.scaleLinked = !state.scaleLinked; renderToolbar(); } }, state.scaleLinked ? '🔗' : '⛓️‍💥'),
      box('H', 'sy'),
      h('button', { class: 'tool', title: 'Back to 100%', onclick: () => { delete inst.sx; delete inst.sy; changed('scene'); } }, '↺'),
    ];
  }

  /** 🖼 The UI tool: ＋ a piece (text, bar, panel, picture), where it goes, and the 📱 notch shown or not. */
  /** (held upright on a phone: a function, so the toolbar can ask before the editor's own `upright` is made) */
  function heldUpright() { return window.matchMedia('(orientation: portrait) and (max-width: 900px)').matches; }
  /** 🖼 Every UI piece ＋ can add, as one menu: held upright on a phone, where the toolbar's row of ＋ buttons ran off
   *  the screen's right edge (only "＋ Text" showed: found playtesting), it's this, at the start of the row. */
  function uiAddMenu(): HTMLElement {
    const b: HTMLButtonElement = h('button', { class: 'tool tool-ui-add', 'data-role': 'ui-add', onclick: () => menu(b, [
      { label: '🔤 Text', action: () => addUiPiece('text', newUiNode) },
      { label: '🔘 Button (▶ Start, a jump, pause…)', action: () => addUiPiece('button', newUiNode) },
      { label: '📊 Bar (health, a timer)', action: () => addUiPiece('bar', newUiNode) },
      { label: '▭ Panel (holds pieces)', action: () => addUiPiece('panel', newUiNode) },
      { label: '🖼 Picture', action: () => addUiPiece('image', newUiNode) },
      { label: '🕹 Joystick', action: () => addUiPiece('stick', newUiNode) },
      '-',
      ...uiMoreItems(),
    ]) }, '＋ UI ▾');
    return b;
  }
  function uiMoreItems() {
    return [
      { label: '⬚ Group (holds and lays out pieces)', action: () => addUiPiece('group', newUiNode) },
      { label: '📜 Scroll box', action: () => addUiPiece('scroll', newUiNode) },
      '-' as const,
      { label: '🎚 Slider', action: () => addUiPiece('slider', newUiNode) },
      { label: '☑ Checkbox', action: () => addUiPiece('check', newUiNode) },
      { label: '▾ Dropdown', action: () => addUiPiece('dropdown', newUiNode) },
      '-' as const,
      { label: '🗂 Tab bar (pages)', action: () => addUiPiece('tabs', newUiNode) },
      { label: '🌳 Upgrade tree', action: () => addUiPiece('tree', newUiNode) },
      '-' as const,
      { label: '🎮 Add controls for… (top-down, platformer, tank, car, crane, twin-stick)', action: () => openControlKits() },
      ...((state.project.uiTemplates ?? []).length ? ['-' as const, ...(state.project.uiTemplates ?? []).map((t) => ({ label: `⭐ ${t.name}`, action: () => placeTemplate(t) }))] : []),
    ];
  }

  function uiControls(): HTMLElement[] {
    const obj = selectedObject();
    // (v2.4: ＋ a piece is the one ＋ UI ▾ menu at the front of the row, sideways too)
    const compact = true;
    return [
      ...(compact ? [] : [
      h('button', { class: 'tool', onclick: () => addUiPiece('text', newUiNode) }, '＋ 🔤 Text'),
      h('button', { class: 'tool', onclick: () => addUiPiece('bar', newUiNode) }, '＋ 📊 Bar'),
      h('button', { class: 'tool', onclick: () => addUiPiece('panel', newUiNode) }, '＋ ▭ Panel'),
      h('button', { class: 'tool', onclick: () => addUiPiece('image', newUiNode) }, '＋ 🖼 Picture'),
      h('button', { class: 'tool', onclick: () => addUiPiece('stick', newUiNode) }, '＋ 🕹 Joystick'),
      h('button', { class: 'tool', onclick: () => addUiPiece('button', newUiNode) }, '＋ 🔘 Button'),
      (() => { const b: HTMLButtonElement = h('button', { class: 'tool', onclick: () => menu(b, [
        { label: '⬚ Group (holds and lays out pieces)', action: () => addUiPiece('group', newUiNode) },
        { label: '📜 Scroll box', action: () => addUiPiece('scroll', newUiNode) },
        '-',
        { label: '🎚 Slider', action: () => addUiPiece('slider', newUiNode) },
        { label: '☑ Checkbox', action: () => addUiPiece('check', newUiNode) },
        { label: '▾ Dropdown', action: () => addUiPiece('dropdown', newUiNode) },
        '-',
        { label: '🗂 Tab bar (pages)', action: () => addUiPiece('tabs', newUiNode) },
        { label: '🌳 Upgrade tree', action: () => addUiPiece('tree', newUiNode) },
        '-',
        { label: '🎮 Add controls for… (top-down, platformer, tank, car, crane, twin-stick)', action: () => openControlKits() },
        ...((state.project.uiTemplates ?? []).length ? ['-' as const, ...(state.project.uiTemplates ?? []).map((t) => ({ label: `⭐ ${t.name}`, action: () => placeTemplate(t) }))] : []),
      ]) }, '＋ More ▾'); return b; })(),
      ]),
      h('select', { class: 'tool', title: 'Where ＋ puts it', onchange: (e: Event) => { state.uiAddTo = (e.target as HTMLSelectElement).value as typeof state.uiAddTo; } },
        h('option', { value: 'screen', selected: state.uiAddTo === 'screen' }, '📌 on the screen'),
        h('option', { value: 'room', selected: state.uiAddTo === 'room' }, '🗺 in the room'),
        obj && h('option', { value: 'follow', selected: state.uiAddTo === 'follow' }, `🔗 on every ${obj.name}`)),
      h('button', { class: 'tool' + (state.uiSafe ? ' active' : ''), title: 'Show where a phone’s notch and home bar are', onclick: () => { state.uiSafe = !state.uiSafe; renderToolbar(); scene.draw(); } }, '📱 Notch'),
      // 📱↻ the UI held the other way (a piece moved then gets its place for that way); 🗂 one page's pieces
      h('button', { class: 'tool' + (state.uiTurned ? ' active' : ''), title: 'See the UI held the other way: a piece moved or sized then keeps its own place for that way', onclick: () => { state.uiTurned = !state.uiTurned; renderToolbar(); changed('all'); } },
        state.uiTurned ? (state.project.settings.height >= state.project.settings.width ? '📱↻ Sideways' : '📱↻ Upright') : '📱↻ Turn'),
      ...(() => {
        const pages = [...new Set([...(editRoom().ui ?? []).flatMap((n) => (n.kind === 'tabs' ? (n.tabs ?? []).map((t) => t.page) : n.page ? [n.page] : []))])];
        return pages.length ? [h('select', { class: 'tool', title: '🗂 Which page’s pieces to show', onchange: (e: Event) => { state.uiPage = (e.target as HTMLSelectElement).value; changed('all'); } },
          h('option', { value: '' }, '🗂 every page'), pages.map((pg) => h('option', { value: pg, selected: state.uiPage === pg }, `🗂 ${pg}`)))] : [];
      })(),
    ];
  }

  /** 🧱 The Tiles tool's palette: each tile (tap to paint with it, again to change it), the rubber, ＋ a new tile. */
  function tileControls(): HTMLElement[] {
    const tiles = state.project.tiles ?? [];
    const chip = (t: TileDef) => h('button', {
      class: 'tool tile-chip' + (state.tileBrush === t.id ? ' active' : ''), title: `${t.name}${t.solid ? ' (solid)' : ''} — tap again to change it`,
      style: t.color ? { background: t.color } : {},
      onclick: () => { if (state.tileBrush === t.id) tileSheet(t, renderToolbar); else { state.tileBrush = t.id; renderToolbar(); } },
    }, t.emoji || (t.assetId ? '🖼' : ''), t.solid ? h('span', { class: 'tile-solid' }, '■') : null);
    // 📱 held upright: how they're laid and ▦ the grid are one small menu at the front -- in the bar they were off the
    // right edge, found only by swiping it (found playtesting)
    const SHAPES = [['paint', '✏️ Paint'], ['box', '▭ Box'], ['circle', '◯ Oval'], ['polygon', '⬠ Polygon'], ['fill', '🪣 Fill']] as const;
    const pickShape = (v: typeof state.tileShape) => { state.tileShape = v; state.polyPts = []; renderToolbar(); scene.draw(); };
    const howMenu: HTMLButtonElement | null = heldUpright() ? h('button', { class: 'tool', title: 'How tiles are laid, and the grid', onclick: () => menu(howMenu!, [
      ...SHAPES.map(([v, l]) => ({ label: `${state.tileShape === v ? '✓ ' : ''}${l}`, action: () => pickShape(v) })),
      '-',
      { label: '▦ Grid: cell size, shown while playing…', action: () => gridSheet() },
    ]) }, `${(SHAPES.find(([v]) => v === state.tileShape) ?? SHAPES[0])[1].split(' ')[0]} ▾`) : null;
    // (the rubber and ＋ first, the tiles after them: with the tiles first, each new one moved the rubber along and a tap
    // meant for it painted -- found playtesting)
    return [
      ...(howMenu ? [howMenu] : []),
      h('button', { class: 'tool' + (!state.tileBrush ? ' active' : ''), title: 'Rub out', onclick: () => { state.tileBrush = ''; renderToolbar(); } }, '🧽'),
      h('button', { class: 'tool', title: 'New tile', onclick: () => {
        const t: TileDef = { id: uid(), name: `Tile ${tiles.length + 1}`, emoji: '🟫', solid: true };
        (state.project.tiles ??= []).push(t); state.tileBrush = t.id; changed('scene'); tileSheet(t, renderToolbar);
      } }, '＋'),
      ...tiles.map(chip),
      // ▦ how they're laid: one by one, a box, an oval, a polygon (tap its corners), or a fill
      ...(howMenu ? [] : [h('select', { class: 'tool', title: 'How tiles are laid', onchange: (e: Event) => pickShape((e.target as HTMLSelectElement).value as typeof state.tileShape) },
        SHAPES.map(([v, l]) => h('option', { value: v, selected: state.tileShape === v }, l)))]),
      ...(state.tileShape === 'polygon' ? [
        h('button', { class: 'tool', title: 'Fill the polygon', onclick: () => { scene.closePolygon(); renderToolbar(); } }, '✓ Fill it'),
        h('button', { class: 'tool', title: 'Start the polygon again', onclick: () => { state.polyPts = []; scene.draw(); } }, '✕'),
      ] : []),
      ...(howMenu ? [] : [h('button', { class: 'tool', title: 'The grid: cell size, shown while playing', onclick: () => gridSheet() }, '▦ Grid')]),
    ];
  }
  /** ▦ The room's grid: its cell size (the tiles laid stay on their cells), and its lines while playing. */
  function gridSheet() {
    const room = editRoom();
    const layer = (room.tiles ??= { size: TILE_SIZE, cells: {} });
    sheet(`▦ ${room.name}'s grid`, h('div', null,
      h('label', { class: 'field' }, h('span', null, 'Cell size (px)'), h('input', { type: 'number', inputmode: 'numeric', min: 8, max: 256, value: layer.size || TILE_SIZE, onchange: (e: Event) => { layer.size = Math.max(8, Math.min(256, Math.round(Number((e.target as HTMLInputElement).value) || TILE_SIZE))); changed('scene'); } })),
      h('div', { class: 'row-btns' }, ...[16, 24, 32, 40, 48, 64].map((n) => h('button', { class: 'btn small', onclick: () => { layer.size = n; changed('scene'); } }, `${n}`))),
      h('label', { class: 'field check' }, h('input', { type: 'checkbox', checked: !!layer.showGrid, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) layer.showGrid = true; else delete layer.showGrid; changed('scene'); } }), h('span', null, '▦ Show its lines while playing too (a board, a map)')),
      h('p', { class: 'hint tiny' }, 'Every tile kind is a kind of cell: tap one in the toolbar twice to change its look (colour, emoji, picture, shape), whether it’s solid (a wall: paths go round it), and its path cost. Nodes find their way with 🧭 Find a way to… (Move › Paths); “When it steps onto a tile …” is an event.'),
    ));
  }

  /** 📱 Preview on another screen: the room as a device shows it (the game's own size is kept and put back). */
  function previewPicker(): HTMLElement {
    const pv = state.preview, st = state.project.settings;
    const own = pv ? { w: pv.w, h: pv.h } : { w: st.width, h: st.height };
    const ds = [Math.round(Math.min(screen.width, screen.height)), Math.round(Math.max(screen.width, screen.height))];
    const opts: [string, number, number][] = [
      [`This game (${own.w}×${own.h})`, 0, 0],
      ['📱 iPhone sideways', 932, 430], ['📱 iPhone upright', 430, 932],
      ['iPad sideways', 1024, 768], ['iPad upright', 768, 1024],
      ['🖥 PC / TV', 960, 540], [`This device sideways`, ds[1], ds[0]], [`This device upright`, ds[0], ds[1]],
    ];
    return h('select', { class: 'tool' + (pv ? ' active' : ''), title: '📱 Preview on another screen (your game’s size is kept)', onchange: (e: Event) => {
      const i = Number((e.target as HTMLSelectElement).value), [name, w, hh] = opts[i];
      if (!i) endPreview(); else startPreview(name, w, hh);
    } }, opts.map(([name], i) => h('option', { value: i, selected: pv ? pv.name === name : i === 0 }, i === 0 ? (pv ? `↩ Back to ${name}` : `📱 ${name}`) : `Preview: ${name}`)));
  }

  /** ⛰ The Terrain tool's controls: raise, lower, flatten, smooth or paint a ground; the brush's size and strength. */
  function terrainControls(): HTMLElement[] {
    const mode = (m: typeof state.terrainBrush, label: string, title: string) => h('button', { class: 'tool' + (state.terrainBrush === m ? ' active' : ''), title, onclick: () => { state.terrainBrush = m; renderToolbar(); } }, label);
    return [
      mode('raise', '⬆', 'Raise: hills'), mode('lower', '⬇', 'Lower: dips, a lake bed'), mode('flatten', '▬', 'Flatten to the height where you start'), mode('smooth', '〰', 'Smooth'),
      mode('paint', '🖌', 'Paint a ground'),
      state.terrainBrush === 'paint' && h('select', { class: 'tool', onchange: (e: Event) => { state.terrainGround = (e.target as HTMLSelectElement).value; } },
        Object.entries(GROUNDS).map(([k, g]) => h('option', { value: k, selected: state.terrainGround === k }, g.label)),
        h('option', { value: '', selected: state.terrainGround === '' }, '🧽 Rub out (the floor)')),
      h('label', { class: 'tool brush-size', title: 'Brush size' }, '◯', h('input', { type: 'range', min: 20, max: 240, step: 10, value: state.terrainSize, oninput: (e: Event) => { state.terrainSize = Number((e.target as HTMLInputElement).value); } })),
      state.terrainBrush !== 'paint' && h('label', { class: 'tool brush-size', title: 'Strength' }, '💪', h('input', { type: 'range', min: 1, max: 20, step: 1, value: state.terrainStrength, oninput: (e: Event) => { state.terrainStrength = Number((e.target as HTMLInputElement).value); } })),
      h('button', { class: 'tool', title: 'Clear this room’s terrain', onclick: () => { const r = editRoom(); if (r.terrain && confirm('Clear this room’s terrain (heights and grounds)?')) { delete r.terrain; changed('scene'); } } }, '🗑'),
    ].filter(Boolean) as HTMLElement[];
  }

  /** 🛤 The Path tool's controls: which path, a new one, its last point off, loop, delete. */
  function pathControls(): HTMLElement[] {
    const room = editRoom();
    const paths = room.paths ?? [];
    const path = paths.find((p) => p.id === state.pathId);
    return [
      h('select', { class: 'tool', title: 'The path you’re drawing: tap empty space to add a point to its end, tap its line to put one in, drag a point to move it, hold a point to take it off; drag empty space to move the view', onchange: (e: Event) => { state.pathId = (e.target as HTMLSelectElement).value; renderToolbar(); scene.draw(); } },
        h('option', { value: '' }, '＋ new path'),
        paths.map((p) => h('option', { value: p.id, selected: p.id === state.pathId }, `${p.name} (${p.points.length})`))),
      path && h('button', { class: 'tool', title: 'Take its last point off', onclick: () => { path.points.pop(); changed('scene'); } }, '↩︎'),
      path && h('button', { class: 'tool' + (path.closed ? ' active' : ''), title: 'Closed: it joins back to its first point', onclick: () => { path.closed = !path.closed || undefined; changed('scene'); } }, '🔁'),
      path && h('button', { class: 'tool', title: 'Rename', onclick: () => { const n = prompt('Path name:', path.name)?.trim(); if (n) { renamePathReferences(path.name, n); path.name = n; changed('all'); } } }, '✏️'),
      path && h('button', { class: 'tool', title: 'Delete this path', onclick: () => { if (confirm(`Delete "${path.name}"?`)) { room.paths = paths.filter((p) => p !== path); if (!room.paths.length) delete room.paths; state.pathId = ''; changed('scene'); } } }, '🗑'),
    ].filter(Boolean) as HTMLElement[];
  }

  // 🔍 the view's zoom: － a slider ＋ and how far, under the room's 🔍 (open until 🔍 or ✕ again)
  let zoomPop: HTMLElement | null = null;
  const zoomTo = (v: number) => VIEW_ZOOM.min * Math.pow(VIEW_ZOOM.max / VIEW_ZOOM.min, v / 100);
  const zoomAt = (z: number) => (Math.log(z / VIEW_ZOOM.min) / Math.log(VIEW_ZOOM.max / VIEW_ZOOM.min)) * 100;
  function toggleZoom(anchor?: HTMLElement) {
    if (zoomPop || !anchor) { zoomPop?.remove(); zoomPop = null; renderToolbar(); return; }
    const slider = h('input', { type: 'range', min: 0, max: 100, step: 0.5, value: zoomAt(scene.zoom), 'aria-label': 'Zoom', oninput: (e: Event) => scene.setZoom(zoomTo(Number((e.target as HTMLInputElement).value))) }) as HTMLInputElement;
    zoomPop = h('div', { class: 'zoom-pop' },
      h('button', { class: 'icon-btn', 'aria-label': 'Zoom out', onclick: () => scene.setZoom(scene.zoom / 1.5) }, '－'),
      slider,
      h('button', { class: 'icon-btn', 'aria-label': 'Zoom in', onclick: () => scene.setZoom(scene.zoom * 1.5) }, '＋'),
      h('b', { class: 'zoom-pct' }, `${Math.round(scene.zoom * 100)}%`),
      h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: () => toggleZoom() }, '✕'));
    document.body.append(zoomPop);
    const r = anchor.getBoundingClientRect();
    zoomPop.style.top = `${r.bottom + 6}px`;
    zoomPop.style.left = `${Math.max(8, Math.min(window.innerWidth - zoomPop.offsetWidth - 8, r.left))}px`;
    renderToolbar();
  }
  // (the zoom said wherever it changes: a pinch, the wheel, a double tap, the slider)
  scene.onZoom = (z) => {
    const pct = `${Math.round(z * 100)}%`;
    const label = toolbar.querySelector('.zoom-label');
    if (label && label.textContent !== pct) label.textContent = pct;
    if (zoomPop) {
      const b = zoomPop.querySelector('.zoom-pct'), sl = zoomPop.querySelector<HTMLInputElement>('input[type=range]');
      if (b && b.textContent !== pct) b.textContent = pct;
      if (sl && document.activeElement !== sl) sl.value = String(zoomAt(z));
    }
  };
  window.addEventListener('resize', () => { if (zoomPop) toggleZoom(); });
  /** 🤚 🔍 ⛶ The view of the room: move it with a finger, zoom it, fit it all again. */
  function viewControls(): HTMLElement[] {
    return [
      h('button', {
        class: 'tool view-btn' + (state.viewPan ? ' active' : ''), 'aria-pressed': String(state.viewPan),
        title: 'Move the view: drag anywhere to look round the room (nothing in it moves); tap 🤚 again to edit',
        onclick: () => { state.viewPan = !state.viewPan; renderToolbar(); if (state.viewPan) toast('🤚 Drag anywhere to move the view · 🤚 again to edit', 2200); },
      }, '🤚'),
      h('button', { class: 'tool view-btn zoom-btn' + (zoomPop ? ' active' : ''), title: 'Zoom the view', onclick: (e: Event) => toggleZoom(e.currentTarget as HTMLElement) },
        '🔍 ', h('span', { class: 'zoom-label' }, `${Math.round(scene.zoom * 100)}%`)),
      h('button', { class: 'tool view-btn', title: 'Fit: the whole room and everything in it, outside it too', onclick: () => scene.fitAll() }, '⛶ Fit'),
    ];
  }

  /** (d) The bar over the room: 🚪 the room · 👆 Select · ✋ Pan · 🔍 zoom · ⛶ Fit; under it, the tool in use. */
  function renderToolbar() {
    const room = editRoom();
    const select = state.tool === 'move' && !state.viewPan;
    const toMove = () => { const was = state.tool; state.viewPan = false; state.tool = 'move'; if (was === 'ui') state.uiSel = null; changed('selection'); };
    mount(toolbar,
      h('button', { class: 'tool room-select room5', title: 'The room you’re editing (▶ Play starts here): go to another, or make one', onclick: () => roomsSheet() },
        h('span', { class: 'room5-n' }, `🚪 ${room.name} ⌄`)),
      h('button', { class: 'tool mode5' + (select ? ' active' : ''), 'aria-pressed': String(select), title: 'Select: tap a thing to pick it, drag it to move it', onclick: toMove }, '👆 Select'),
      h('button', {
        class: 'tool mode5 view-btn' + (state.viewPan ? ' active' : ''), 'aria-pressed': String(state.viewPan),
        title: 'Pan: drag anywhere to look round the room (nothing in it moves)',
        onclick: () => { state.viewPan = !state.viewPan; renderToolbar(); stage.draw(); if (state.viewPan) toast('✋ Drag anywhere to look round the room · 👆 Select to edit again', 2200); },
      }, '✋ Pan'),
      h('button', { class: 'tool view-btn zoom-btn' + (zoomPop ? ' active' : ''), title: 'Zoom the view', onclick: (e: Event) => toggleZoom(e.currentTarget as HTMLElement) },
        '🔍 ', h('span', { class: 'zoom-label' }, `${Math.round(scene.zoom * 100)}%`)),
      h('button', { class: 'tool view-btn', title: 'Fit: the whole room and everything in it, outside it too', onclick: () => scene.fitAll() }, '⛶ Fit'),
    );
    renderToolRow();
  }
  /** Under the bar: the tool in use, its own controls and ✓ Done -- or, a node picked, ＋ Place it. */
  function renderToolRow() {
    const obj = selectedObject();
    const t = state.tool;
    const done = h('button', { class: 'tool done5', title: 'Done: back to 👆 Select', onclick: () => { const was = state.tool; state.viewPan = false; state.tool = 'move'; if (was === 'ui') state.uiSel = null; changed('selection'); } }, '✓ Done');
    const lbl = (txt: string) => h('span', { class: 'row5-lbl' }, txt);
    let parts: (HTMLElement | null | false)[] = [];
    if (t === 'move') {
      // (a node picked, no copy of it: put some in)
      if (obj && !state.selectedInstanceId && !roomPicked && state.tab !== 'game')
        parts = [h('button', { class: 'tool tool-pick place5', 'data-tut': 'tool-place', title: `Place ${obj.name}: tap the room to put copies in`, onclick: () => { state.viewPan = false; state.tool = 'place'; changed('selection'); } },
          '＋ Place ', nodeIcon(obj), ` ${obj.name}`)];
    } else if (t === 'place') parts = obj ? [h('span', { class: 'row5-lbl' }, '＋ Placing ', nodeIcon(obj), ` ${obj.name}: tap the room`), h('span', { class: 'spacer' }), h('button', { class: 'tool' + (state.placeMany ? ' on' : ''), title: 'Many: keep placing copies until Done. Off: one copy, then back to Select', onclick: () => { state.placeMany = !state.placeMany; changed('selection'); } }, state.placeMany ? '＋ Many: on' : '＋ Many: off'), done] : [lbl('＋ Pick a node in 📁 Library first'), h('span', { class: 'spacer' }), done];
    else if (t === 'scale') parts = [lbl('⤢ Size'), ...scaleControls(), h('span', { class: 'spacer' }), done];
    else if (t === 'tiles') parts = [lbl('▦'), ...tileControls(), h('span', { class: 'spacer' }), done];
    else if (t === 'path') parts = [lbl('〰'), ...pathControls(), h('span', { class: 'spacer' }), done];
    else if (t === 'terrain') parts = [lbl('⛰'), ...terrainControls(), h('span', { class: 'spacer' }), done];
    else if (t === 'ui') parts = [h('button', { class: 'tool place5', 'data-role': 'ui-add', title: 'Add to the screen: score, health, buttons…', onclick: () => uiAdd() }, '＋ Add'), ...uiControls(), h('span', { class: 'spacer' }), done];
    const shown = parts.filter(Boolean) as HTMLElement[];
    mount(toolRow, ...shown);
    toolRow.hidden = !shown.length;
  }

  // 🔍 SEARCH EVERYTHING: where each hit goes (search.ts)
  /** (to a card of the inspector, opened, scrolled to: its title holds this) */
  const toCard = (scope: string, has: string) => requestAnimationFrame(() => {
    const t = [...right.querySelectorAll<HTMLElement>('.card > .section-title')].find((e) => (e.textContent ?? '').includes(has));
    if (!t) return;
    const card = t.parentElement as HTMLElement;
    // (🔷 in a sub-tab that isn't open: that one opens)
    showNodeCard(card);
    setOpen(`${scope}:card:${(t.textContent ?? '').trim()}`, true);
    card.classList.remove('folded'); card.style.display = '';
    // (clear of the jump chips stuck over the cards: two or three rows of them in a narrow drawer)
    const chips = right.querySelector<HTMLElement>('.jump-chips, .inspector-body > .sub-strip');
    t.style.scrollMarginTop = `${(chips && chips.offsetParent ? chips.offsetHeight : 0) + 16}px`;
    t.scrollIntoView({ block: 'start', behavior: 'smooth' });
    card.classList.add('card-flash'); setTimeout(() => card.classList.remove('card-flash'), 1400);
  });
  searchHooks.toGameCard = (has) => { try { localStorage.setItem('pocketforge-game-section', 'All'); } catch { /* fine */ } roomPicked = false; state.tab = 'game'; showTab('game'); changed('inspector'); toCard('game', has); };
  searchHooks.toNodeCard = (id, has) => {
    roomPicked = false; state.selectedObjectId = id; state.tab = 'object'; state.eventsView = false; if (!has) setNodeSection('all');
    showTab('node'); changed('all'); if (has) toCard(id, has);
  };
  // (a piece of UI picked -- by a search, or tapped in the room: the 🖼 UI tool, the piece picked, its settings)
  searchHooks.selectUi = (owner, id) => { roomPicked = false; state.tool = 'ui'; state.tab = 'object'; state.uiSel = { owner, id }; if (owner !== 'room') state.selectedObjectId = owner; if (env !== 'room') setEnv('room'); changed('all'); pingInsp(); };
  searchHooks.openRoom = (id) => { state.roomId = id; state.selectedInstanceId = null; changed('all'); };
  searchHooks.openBlockHelp = (id) => { const b = BLOCKS.find((x) => x.id === id); if (b) sheet(`🧩 ${b.label.replace(/\{(\w+)\}/g, '…')}`, h('div', null, h('p', null, blockHelp(id)?.help ?? ''), h('p', { class: 'hint tiny' }, `In the block picker: ${b.category}. Add it to an event with ＋ in an event.`))); };
  // 🎮 THE STAGE over the room (roomStage.ts): the tools, the nodes, the picked copy's toolbar and card
  /** The inspector at a card ("A|B": the first of them there is): a drawer sideways, the sheet pulled up upright. */
  const openPanel = (card?: string, opts?: { thisCopy?: boolean }) => {
    const o = selectedObject();
    void opts; // (v2.5.37: one page for the picked object: no 🔹 This copy / 🔷 Every choice)
    state.thisCopyOf = null;
    state.tab = 'object';
    state.eventsView = false;
    // (🎮 Playable is in 🕹 Move's 🎮 Controls card now, as well as in 🧩 Name & look)
    if (card === 'Playable') card = 'Controls';
    // (the card's sub-tab open: 🎯 Collision → 🎯 Shape)
    if (card) setNodeSection(sectionOfCard(card));
    // (🔧 the inspector: in the dock held upright, the room still in sight over it; sideways it's always there)
    roomPicked = false;
    if (env === 'events') setEnv('room');
    if (upright()) openDock('insp');
    changed('inspector');
    if (!card || !o) return;
    // (a setting that isn't a card of its own: 🎮 Playable, in Name & look)
    const want = card.split('|').find((c) => [...right.querySelectorAll('.card > .section-title')].some((t) => (t.textContent ?? '').includes(c)));
    toCard(o.id, want ?? card);
  };
  const stage = roomStage(sceneWrap, {
    scene,
    openPanel,
    openEvents: () => editorHooks.showEvents(),
    openNodes: () => openDock('lib'),
    openTools: () => toolsSheet(),
    ask: () => askSheet(),
    openCamera: () => roomCameraSheet(editRoom()),
    addNode: () => addObject(),
    setTool: (t) => {
      // (a tool picked is a tool to use: 🤚 moving the view stops, or nothing it does would happen)
      state.viewPan = false;
      state.tool = t;
      roomPicked = false;
      if (t === 'ui') { state.tab = 'object'; changed('all'); return; }
      changed('selection');
    },
    // 💬 Say it over the room, and 🧭 the Forge Assistant (loaded the first time it's tapped)
    sayBox: () => sayBox({
      where: 'room',
      here: () => hereNow('room'),
      read: (text, here) => sayNow(text, here),
      ops: readingOps,
      check: checkHere,
      apply: (ops, intro) => runOps(ops, { by: '💬 Say it', intro, selectMade: true }).then((r) => { if (r) earn('say.done'); return r; }),
      toAssistant: (text) => { void import('./assistantLink').then((m) => m.askAssistant(text)); },
    }),
    assistant: () => { void import('./assistantLink').then((m) => m.toggleAssistant()); },
  });
  fitStage = () => stage.fit();
  // 📚 once the editor is up and quiet: My Library opened (its Say it commands, words and workflows go where they're
  // used), and the GML reader's patterns made, so the first line of code typed into Say it is read at once
  const idle = (f: () => void) => ('requestIdleCallback' in window ? (window as Window & { requestIdleCallback(cb: () => void): number }).requestIdleCallback(f) : setTimeout(f, 1500));
  idle(() => { void import('./libraryLink').then((m) => { void m.library(); setTimeout(() => m.autoUpdatePacks(), 4000); }).catch(() => { /* My Library says why when opened */ }); });
  window.addEventListener('online', () => { void import('./libraryLink').then((m) => m.autoUpdatePacks()); });
  idle(() => { void import('../gml').then((m) => m.templateBlocks()); });
  window.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || document.querySelector('.play-overlay')) return;
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    e.preventDefault(); openFinder();
  });
  onChange((what) => {
    // (🧩 the events opened or closed some other way: what you work on follows)
    syncEnv();
    goalRefresh();
    // (another copy, a piece of UI or the game picked: the room no longer is)
    if (roomPicked && (state.selectedInstanceId || (state.tool === 'ui' && state.uiSel) || state.tab === 'game')) roomPicked = false;
    // (🎥 the same for a camera: or another node picked, or it isn't in this room)
    if (state.cam3dSel && (roomPicked || state.selectedInstanceId || (state.tool === 'ui' && state.uiSel) || state.tab === 'game' || state.selectedObjectId !== camPickedObj || !camPicked())) state.cam3dSel = null;
    if (what === 'all') scene.refreshImages();
    if (env === 'workspace' && what !== 'selection' && what !== 'picture') workspace.refresh();
    renderTop();
    if (what !== 'inspector') { renderLeft(); renderToolbar(); }
    drawTree5();
    stage.draw();
    if (what === 'all' || what === 'inspector' || what === 'selection' || (roomPicked && what === 'scene')) {
      const cam = camPicked();
      right.hidden = roomPicked || !!cam; roomInsp.hidden = !(roomPicked || cam);
      if (roomPicked) drawRoomInsp(); else if (cam) drawCamInsp(cam); else renderInspector(right);
      if (inspQuery) findInInspector();
    }
    if (scrollToCard) {
      const t = [...right.querySelectorAll<HTMLElement>('.section-title')].find((e) => (e.textContent ?? '').trim() === scrollToCard);
      scrollToCard = '';
      requestAnimationFrame(() => t?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    }
    {
      // (what each part holds now, on its tab and over the inspector)
      const o = selectedObject(), room = editRoom();
      const inst = room.scene.find((i) => i.id === state.selectedInstanceId);
      const piece = state.tool === 'ui' ? uiSelected(state.project, room, state.uiSel)?.node : undefined;
      const icon = o && o.sprite.shape === 'emoji' ? (o.sprite.emoji || '') + ' ' : '';
      const cam5 = camPicked();
      const what5 = roomPicked ? `🚪 ${room.name}` : cam5 ? `🎥 ${cam5.name}` : state.tab === 'game' ? '🎮 the game' : piece ? `🖼 ${piece.name}` : inst && o ? `${icon}${inst.name ?? o.name}` : o ? `${icon}every ${o.name}` : 'nothing picked';
      inspName.textContent = what5;
      dockSub.insp.textContent = what5;
      dockSub.tree.textContent = `🚪 ${room.name} · ${room.scene.length + (room.ui?.length ?? 0)} in it`;
      dockSub.lib.textContent = `${state.project.objects.length} nodes · ${roomsOf(state.project).length} rooms`;
    }
    scene.draw();
  });
  function drawTree5() { drawRoomTree(treeBody, treeHooks); }
  scene.onSized = () => renderToolbar();
  changed('all');
  // 🎓 a tutorial in progress on this project carries on where it was
  resumeOnLoad();
  helloAcademy(firstTime);
  // 🏠 Your games on this device (home/): the newest copy of this game shown, and kept from now on
  // 🎓 Home's two-minute lessons
  homeHooks.lessons = () => LESSONS.map((l) => ({ id: l.id, icon: l.icon, title: l.title, minutes: l.minutes, about: l.about }));
  homeHooks.openLesson = (id) => { void startLesson(id); };
  void startHome({ fromBackup: !!saved });
  reopenExport();

  // ---------- 📱 the page never left scrolled ----------
  // An iPhone scrolls the whole page to keep a box above its keyboard, and doesn't always scroll it back when the
  // keyboard goes: the editor (and a game started then) sat a strip up the screen with a gap under it.
  window.visualViewport?.addEventListener('resize', () => { if (!isTyping()) unshift(); });
  document.addEventListener('focusout', () => setTimeout(() => { if (!isTyping()) unshift(); }, 50));

  // ---------- online / offline badge ----------
  const updateNet = () => {
    const online = navigator.onLine;
    netEl.textContent = online ? '● Online' : '● Offline';
    netEl.className = 'net ' + (online ? 'on' : 'off');
  };
  window.addEventListener('online', updateNet);
  window.addEventListener('offline', updateNet);
  updateNet();

  // ---------- object actions ----------
  function addObject() {
    const p = state.project;
    const emojis = ['🙂', '⭐', '🐞', '🪨', '🍎', '🚀', '🐸', '💎'];
    let n = p.objects.length + 1;
    while (p.objects.some((o) => o.name === `Node${n}`)) n++;
    const obj: ObjectDef = {
      id: uid(),
      name: `Node${n}`,
      sprite: { shape: 'emoji', emoji: emojis[p.objects.length % emojis.length], color: '#4da3ff', w: 40, h: 40, mask: { kind: 'precise' } },
      events: [],
    };
    p.objects.push(obj);
    state.selectedObjectId = obj.id;
    state.tab = 'object';
    state.tool = 'place';
    changed('all');
    toast(`Made ${obj.name} — tap the scene to place it`);
  }

  /** 🎨 Paint a sprite and immediately turn it into a placeable object. */
  function paintSprite() {
    void import('./spritePainter').then(({ openSpritePainter }) => openSpritePainter({
      name: 'Sprite', w: 32, h: 32, title: '🎨 New sprite',
      onSave: (url, name, w, h) => {
        const p = state.project;
        const asset = { id: uid(), name, mime: 'image/png', dataUrl: url };
        p.assets.push(asset);
        const base = name.trim().replace(/[^\w]+/g, '') || 'Sprite';
        let nodeName = base, suffix = 2;
        while (p.objects.some((o) => o.name === nodeName)) nodeName = `${base}${suffix++}`;
        const obj: ObjectDef = {
          id: uid(), name: nodeName,
          sprite: { shape: 'image', assetId: asset.id, color: '#ffffff', w, h, mask: { kind: 'precise' } },
          events: [],
        };
        p.objects.push(obj);
        state.selectedObjectId = obj.id; state.selectedInstanceId = null; state.selectedIds = [];
        state.tab = 'object'; state.tool = 'place'; state.viewPan = false;
        changed('all');
        toast(`Made ${nodeName} — tap the scene to place it`);
      },
    })).catch((err) => toast(`Could not open the sprite painter: ${(err as Error).message}`, 3000));
  }

  function duplicateObject() {
    const obj = selectedObject();
    if (!obj) return;
    const copy: ObjectDef = structuredClone(obj);
    copy.id = uid();
    copy.name = obj.name + 'Copy';
    state.project.objects.push(copy);
    state.selectedObjectId = copy.id;
    changed('all');
  }

  function deleteObject() {
    const obj = selectedObject();
    if (!obj) return;
    // (🔎 what still names it is said first: those places would name a node that isn't there)
    const named = usesOf(state.project, { kind: 'node', id: obj.id }).filter((u) => u.spot !== 'copies' && u.spot !== 'copy' && u.node !== obj.id).length;
    if (!confirm(`Delete ${obj.name}? This also removes it from the scene.${named ? `\n\n🔎 ${named === 1 ? '1 other place names' : `${named} other places name`} it (🔎 Used shows where): they’d name a node that isn’t there.` : ''}`)) return;
    const p = state.project;
    p.objects = p.objects.filter((o) => o.id !== obj.id);
    for (const r of roomsOf(p)) r.scene = r.scene.filter((i) => i.objectId !== obj.id);
    state.selectedObjectId = p.objects[0]?.id ?? null;
    state.selectedInstanceId = null;
    changed('all');
  }

  // ---------- what ☰ opens (mainMenu, above) ----------
  async function importModel() {
    // No file-type filter: iPhone's picker greys out .glb files if we ask for them by type.
    const file = await pickFile('');
    if (!file) return;
    toast('Loading 3D model… 🧊');
    const { openModelImport } = await import('./modelImport');
    await openModelImport(file);
  }

  /** A sprite sheet made elsewhere (CCBS's "Sprites for PocketForge") becomes an object. */
  async function importSprite() {
    const file = await pickFile('');
    if (!file) return;
    try {
      const got = await openSpriteFile(file, uid());
      const p = state.project;
      p.assets.push(got.asset);
      let name = got.name.replace(/[^\w]+/g, '') || 'Sprite';
      for (let n = 2; p.objects.some((o) => o.name === name); n++) name = (got.name.replace(/[^\w]+/g, '') || 'Sprite') + n;
      const obj: ObjectDef = {
        id: uid(),
        name,
        // characters come in a bit bigger than a 3D prop (GAME TUNING)
        sprite: { shape: 'sheet', assetId: got.asset.id, sheet: got.sheet, color: '#ffffff', w: 96, h: 96 },
        events: [],
      };
      p.objects.push(obj);
      state.selectedObjectId = obj.id;
      state.tab = 'object';
      state.tool = 'place';
      changed('all');
      toast(`Made ${name}: ${got.sheet.directions} directions, ${got.sheet.anims.map((a) => a.name).join(', ')} — tap the scene to place it`, 4000);
    } catch (err) {
      alert('Could not import that sprite sheet:\n' + (err as Error).message);
    }
  }

  async function openProject() {
    const file = await pickFile('.zip,.json,application/zip,application/json');
    if (!file) return;
    try {
      const p = await openProjectFile(file);
      if (await keepAndSet(p)) toast(`Opened ${p.name} 📂`);
    } catch (err) {
      alert('Could not open that file:\n' + (err as Error).message);
    }
  }

  // ---------- console ----------
  function log(msg: string, kind: 'error' | 'info', where?: LogWhere) {
    const d = new Date();
    outLines.push({ at: `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`, msg, kind, where });
    if (outLines.length > 300) outLines.splice(0, outLines.length - 300);
    // (an error shows its line by itself; what the game only logs waits to be opened)
    if (kind === 'error') consoleEl.classList.add('has');
    drawOut();
  }

  // ---------- play ----------
  function play(other?: Project) {
    // (one game at a time; and the ▶ button doesn't keep the keyboard's focus, so a Space or Enter later can't press it again)
    if (document.querySelector('.play-overlay')) return;
    closeLive(); // (one game at a time: the live camera window's copy stops)
    (document.activeElement as HTMLElement | null)?.blur?.();
    // (an iPhone may have left the page scrolled or zoomed after its keyboard: the game would start a strip short)
    unshift();
    // (each ▶ Play starts the output afresh, as Godot's does)
    outLines.length = 0; drawOut();
    if (!outOpen) consoleEl.classList.remove('has');
    const canvas = h('canvas', { class: 'play-canvas' });
    const errors = h('div', { class: 'play-errors' });
    // (the editor's 3D drawer, if it has one, is lent to the game: one canvas, and her preview's room is handed over)
    const studio = existingStudio();
    studio?.ccbsLend(PREVIEW_ID);
    const game = new Game(structuredClone(other ?? state.project), canvas, {
      live: studio,
      startRoom: other ? undefined : editRoom().id,
      onLog: (msg, kind, where) => {
        log(msg, kind, where);
        if (kind === 'error') {
          // (📍 the strip over the game, tapped, takes you to it too)
          errors.replaceChildren('⚠️ ' + msg, where ? h('button', { class: 'btn small go5-btn', 'data-role': 'go-to-error', onclick: (e: Event) => { e.stopPropagation(); goToError(where); } }, '📍 Go to error') : '');
          errors.classList.add('show');
          errors.onclick = where ? () => goToError(where) : null;
          errors.classList.toggle('go5', !!where);
        }
      },
    });
    // 📱 with 🐞 on, what the phone tells of its screen, at the foot of the game (a screenshot of it says what happened)
    const screenInfo = h('div', { class: 'play-screen-line', hidden: true });
    const showScreen = () => {
      if (screenInfo.hidden) return;
      const r = overlay.getBoundingClientRect();
      screenInfo.textContent = `${screenLine()} · layer ${Math.round(r.top)}…${Math.round(r.bottom)} · canvas ${canvas.clientWidth}×${canvas.clientHeight} · ${__PF_VERSION__}`;
    };
    const screenTimer = window.setInterval(showScreen, 1000);
    const stop = () => { window.clearInterval(screenTimer); document.documentElement.classList.remove('pf-playing'); unhide(); unfit(); game.stop(); overlay.remove(); studio?.setLog((msg) => toast(msg, 4000)); if (playWatch.game === game) playWatch.game = null; editorHooks.stop = () => {}; };
    const bar = h('div', { class: 'play-bar' },
        h('button', { class: 'icon-btn big', onclick: () => game.restart(), 'aria-label': 'Restart' }, '↻'),
        // 🐞 debug: the numbers and boxes; ⏸ pause / ⏭ one frame while it's on
        (() => {
          const step = h('button', { class: 'icon-btn big', 'aria-label': 'One frame', hidden: true, onclick: () => game.step() }, '⏭');
          const pause = h('button', { class: 'icon-btn big', 'aria-label': 'Pause', hidden: true, onclick: () => { game.paused = !game.paused; pause.textContent = game.paused ? '▶' : '⏸'; } }, '⏸');
          const bug = h('button', { class: 'icon-btn big', 'aria-label': 'Debug', onclick: () => {
            game.debug = !game.debug; bug.classList.toggle('on', game.debug); pause.hidden = step.hidden = !game.debug;
            screenInfo.hidden = !game.debug; showScreen();
            if (!game.debug && game.paused) { game.paused = false; pause.textContent = '⏸'; }
          } }, '🐞');
          return h('span', { class: 'debug-btns' }, step, pause, bug);
        })(),
        (() => { const b = h('button', { class: 'icon-btn big', 'aria-label': 'Mute', onclick: () => { game.sound.muted = !game.sound.muted; b.textContent = game.sound.muted ? '🔇' : '🔊'; } }, game.sound.muted ? '🔇' : '🔊'); return b; })(),
        h('button', { class: 'icon-btn big', 'data-tut': 'stop', onclick: stop, 'aria-label': 'Stop' }, '■'),
    );
    const overlay = h('div', { class: 'play-overlay' }, canvas, errors, screenInfo, bar);
    document.body.appendChild(overlay);
    // (the page black behind a game while it plays: where an iPhone leaves the page short of the screen, the strip under
    // the game is the page's own colour -- black, it is one with the game's letterbox bars)
    document.documentElement.classList.add('pf-playing');
    // 🙈 the buttons fade a few seconds in (and after each use) -- back with three fingers, U, or the dot (autoHide.ts)
    const unhide = autoHide(bar, { keep: () => game.debug || game.paused || !!runningTutorial() });  // (🎓 a lesson's “tap ■”: they stay)
    // 📱 an iPhone Home Screen app reporting its screen a status bar short: the game the whole screen anyway
    const unfit = keepFullHeight(overlay);
    (window as any).pfGame = game; // handy for poking at the running game from a debugger
    // 🎓 the Academy watches the game being played (a tutorial's step: "fly the ship", "score a point")
    playWatch.game = game; playWatch.plays++;
    earn('game.played');
    editorHooks.stop = stop;
    game.start();
  }

  function showHelp() {
    sheet('How PocketForge works', h('div', { class: 'help' },
      h('p', null, h('b', null, 'Objects'), ' are the things in your game (Player, Bug, Wall). Make one with ＋ on the left.'),
      h('p', null, h('b', null, 'Events'), ' say WHEN something happens: every frame, every few seconds, when tapped, when touching another node…'),
      h('p', null, h('b', null, 'Blocks'), ' say WHAT happens: move, create, add score, beep, game over. Tap a block to change its numbers.'),
      h('p', null, h('b', null, 'Code: '), 'every block is real JavaScript. See it in the </> Code tab, use a Custom code block, or turn a whole event into code.'),
      h('p', null, h('b', null, 'Scene: '), 'use ➕ Place to drop nodes in, ✋ Move to drag them around. Then ▶ Play!'),
      h('p', null, h('b', null, 'Saving: '), 'File › Save project makes a .zip in Files › Downloads. That zip is your real save — open it later, or share it.'),
      h('p', { class: 'hint tiny' }, `PocketForge ${__PF_VERSION__}`),
      h('p', null, h('b', null, 'Offline: '), 'add PocketForge to your Home Screen while online and it works with no signal. Or File › Download PocketForge.html and open it in Edge from Files.'),
    ));
  }
}

/** A room renamed: the Go to room blocks that name it follow. */
function renameRoomReferences(oldName: string, newName: string) {
  for (const o of state.project.objects) for (const ev of o.events) for (const a of ev.actions) {
    if (a.block === 'gotoRoom' && a.args.room === oldName) a.args.room = newName;
  }
}

/** The phone's colour picker, for a colour that has no box of its own. */
function pickColour(now: string, done: (colour: string) => void) {
  const input = h('input', { type: 'color', value: now, style: { position: 'fixed', left: '-100px', opacity: '0' } }) as HTMLInputElement;
  input.addEventListener('input', () => done(input.value));
  input.addEventListener('change', () => { done(input.value); input.remove(); });
  document.body.appendChild(input);
  input.click();
}

/** 🧊 A room played in 3D, and its 3D camera. */
function room3dSheet(room: Room) {
  const v = (room.view3d ??= {});
  const save = () => { if (!Object.keys(v).length) delete room.view3d; changed('scene'); };
  const num = (label: string, key: 'yaw' | 'pitch' | 'distance' | 'wall' | 'fov', def: number, min: number, max: number, step: number) => {
    const out = h('span', { class: 'hint tiny' }, ` ${v[key] ?? def}`);
    return h('label', { class: 'field' }, h('span', null, label, out), h('input', { type: 'range', min, max, step, value: v[key] ?? def,
      oninput: (e: Event) => { const n = Number((e.target as HTMLInputElement).value); out.textContent = ` ${n}`; if (n === def) delete v[key]; else v[key] = n; save(); } }));
  };
  sheet(`🧊 "${room.name}" in 3D`, h('div', null,
    h('p', { class: 'hint tiny' }, 'The same room and its rules, seen in 3D: the floor is the room, solid tiles stand up as walls, every node is a standing card of its picture (a live 3D model moves on its card). Its camera follows what the room’s camera follows (📐 Size & camera). Look round it with 🎬 3D in the scene toolbar.'),
    h('label', { class: 'field check' }, h('input', { type: 'checkbox', checked: !!v.on, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) v.on = true; else delete v.on; save(); } }),
      h('span', null, '🎬 Play this room in 3D')),
    num('Camera turn (°)', 'yaw', 0, -180, 180, 5),
    num('Camera tilt down (°)', 'pitch', 40, 10, 88, 1),
    num('Camera distance', 'distance', 520, 100, 3000, 10),
    num('Wall height (tiles)', 'wall', 1, 0.25, 4, 0.25),
    num('Lens (field of view °)', 'fov', 45, 20, 90, 1),
    // 🧊 (Joshua, 2026-12-03: "real 3D models in 3D rooms instead of paper cards"; scene3d.ts View3D.models)
    h('label', { class: 'field' }, h('span', null, '🧍 Live 3D models'), h('select', { 'data-role': 'room3d-models',
      onchange: (e: Event) => { const m = (e.target as HTMLSelectElement).value; if (m === 'cards') v.models = 'cards'; else delete v.models; save(); } },
      h('option', { value: 'real', selected: v.models !== 'cards' }, '🧊 Real 3D: each stands in the room as itself'),
      h('option', { value: 'cards', selected: v.models === 'cards' }, '🃏 Paper cards: its picture, facing the camera'))),
    h('p', { class: 'hint tiny' }, 'Real 3D: a first-person camera sits at a person’s head bone (look down: its body). A live Character Builder character is a card either way (its own room draws it): bake it to make it real.'),
    h('p', { class: 'hint tiny' }, 'Code changes it while playing: game.camera.yaw, .pitch, .distance (and .zoom brings it closer). Next: heights (stairs, ramps) and terrain.'),
  ));
}

/** 🧱 The colour a tile's sheet shows when it has none (and gives it when it's left with no look at all). */
const TILE_COLOUR = '#6b4f3a';
/** 🧱 A tile's look and whether it's solid (and deleting it, from every room). */
function tileSheet(t: TileDef, after: () => void) {
  const p = state.project;
  const images = p.assets.filter((a) => a.mime.startsWith('image/'));
  const save = () => { changed('scene'); after(); };
  const close = sheet(`🧱 ${t.name}`, h('div', null,
    h('label', { class: 'field' }, h('span', null, 'Name (for code: game.tileAt)'), h('input', { value: t.name, onchange: (e: Event) => { t.name = (e.target as HTMLInputElement).value.trim() || t.name; save(); } })),
    // (its emoji taken off with no colour or picture: it takes the colour shown below -- left with none, the cells
    // painted were there but not drawn: found playtesting)
    h('label', { class: 'field' }, h('span', null, 'Emoji'), h('input', { value: t.emoji ?? '', placeholder: '(none)', onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value.trim(); if (v) t.emoji = v; else { delete t.emoji; if (!t.color && !t.assetId) t.color = TILE_COLOUR; } save(); } })),
    h('div', { class: 'row2' },
      h('label', { class: 'field' }, h('span', null, 'Colour'), h('input', { type: 'color', value: t.color ?? TILE_COLOUR, oninput: (e: Event) => { t.color = (e.target as HTMLInputElement).value; save(); } })),
      h('button', { class: 'btn small', onclick: () => { delete t.color; save(); } }, 'No colour'),
    ),
    h('label', { class: 'field' }, h('span', null, 'Image (fills the cell)'), h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v) t.assetId = v; else delete t.assetId; save(); } },
      h('option', { value: '' }, '(none)'), images.map((a) => h('option', { value: a.id, selected: t.assetId === a.id }, a.name)))),
    h('button', { class: 'btn small', onclick: () => {
      // 🎨 draw (or redraw) its picture in the sprite painter
      const was = images.find((x) => x.id === t.assetId);
      openSpritePainter({ name: was?.name ?? t.name, dataUrl: was?.dataUrl, w: 32, h: 32, onSave: (url, name) => {
        if (was) { was.dataUrl = url; was.name = name; } else { const a = { id: uid(), name, mime: 'image/png', dataUrl: url }; p.assets.push(a); t.assetId = a.id; }
        changed('all'); close(); tileSheet(t, after);
      } });
    } }, t.assetId ? '🎨 Edit its picture' : '🎨 Draw a picture'),
    h('label', { class: 'field' }, h('span', null, 'Colour drawn as'), h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v) t.shape = v as TileDef['shape']; else delete t.shape; save(); } },
      ([['', '▦ the whole cell'], ['round', '▢ a rounded square'], ['circle', '● a circle'], ['diamond', '◆ a diamond'], ['hex', '⬢ a hexagon']] as const).map(([v, l]) => h('option', { value: v, selected: (t.shape ?? '') === v }, l)))),
    h('label', { class: 'field check' }, h('input', { type: 'checkbox', checked: !!t.solid, onchange: (e: Event) => { t.solid = (e.target as HTMLInputElement).checked || undefined; save(); } }),
      h('span', null, 'Solid — a wall: nodes set to "Stops at solid tiles" can’t go into it, and 🧭 paths go round it')),
    h('label', { class: 'field' }, h('span', null, '🧭 Path cost (1 as usual; 3: avoided unless much shorter)'), h('input', { type: 'number', inputmode: 'decimal', step: 0.5, min: 0.1, max: 99, value: t.cost ?? 1, onchange: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); if (v > 0 && v !== 1) t.cost = v; else delete t.cost; save(); } })),
    h('p', { class: 'hint tiny' }, `Event: “When it steps onto a tile ${t.name}” (lava hurts, a door opens). Code: game.tileAt(x, y) is '${t.name}'.`),
    h('div', { class: 'section-title small' }, '🧊 In a 3D room'),
    h('div', { class: 'row2' },
      h('label', { class: 'field' }, h('span', null, 'Height (tiles; blank: a wall)'), h('input', { type: 'number', inputmode: 'decimal', step: 0.25, min: 0, max: 8, value: t.height ?? '', placeholder: t.solid ? 'wall' : '0',
        onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value; if (v === '') delete t.height; else t.height = Math.max(0, Number(v) || 0); save(); } })),
      h('label', { class: 'field' }, h('span', null, 'Ramp rising to'), h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v) t.ramp = v as TileDef['ramp']; else delete t.ramp; save(); } },
        ([['', '(not a ramp)'], ['right', '→ right'], ['left', '← left'], ['up', '↑ up (away)'], ['down', '↓ down (near)']] as const).map(([v, l]) => h('option', { value: v, selected: (t.ramp ?? '') === v }, l)))),
    ),
    h('p', { class: 'hint tiny' }, 'A step of 0.25 or 0.5 is walked up; a taller one stops you unless you jump onto it ("Jump up"). A ramp is walked up to its height.'),
    h('button', { class: 'btn small danger', onclick: () => {
      if (!confirm(`Delete the tile "${t.name}" (and rub it out of every room)?`)) return;
      p.tiles = (p.tiles ?? []).filter((x) => x !== t);
      for (const r of roomsOf(p)) if (r.tiles) for (const [k, v] of Object.entries(r.tiles.cells)) if (v === t.id) delete r.tiles.cells[k];
      if (state.tileBrush === t.id) state.tileBrush = '';
      close(); save();
    } }, '🗑 Delete tile'),
  ));
}

/** A path renamed: its name in blocks and code that follow it. */
function renamePathReferences(from: string, to: string) {
  for (const o of state.project.objects) for (const ev of o.events) {
    if (ev.type === 'pathEnd' && ev.param === from) ev.param = to;
    for (const a of ev.actions) {
      if (a.block === 'followPath' && a.args.path === from) a.args.path = to;
      if (a.block === 'code' && typeof a.args.code === 'string') a.args.code = a.args.code.split(`'${from}'`).join(`'${to}'`).split(`"${from}"`).join(`"${to}"`);
    }
  }
}

/** 📐 A room's size (bigger than the screen: the camera shows a part of it) and 🎥 its camera (roomCard.ts: the Game tab has the same). */
function roomCameraSheet(room: Room) {
  const body = h('div', null);
  const fill = () => body.replaceChildren(roomCameraFields(room, fill));
  fill();
  sheet(`📐 "${room.name}": size & camera`, body);
}
roomSheets.transition = (r) => transitionSheet(r);
roomSheets.loading = (r) => loadingSheet(r);
roomSheets.music = (r) => roomMusicSheet(r.id);
roomSheets.threeD = (r) => room3dSheet(r);

/** 🎬 How the game goes into a room: its kind, way, colour, time and hold. */
function transitionSheet(room: Room) {
  const tr: Transition = room.transition ?? { kind: 'fade' };
  const save = () => { room.transition = { ...tr }; changed('scene'); };
  const kinds: [TransitionKind, string][] = [['fade', 'Fade'], ['wipe', 'Wipe'], ['iris', 'Circle (iris)'], ['slide', 'Slide'], ['zoom', 'Zoom'], ['crossfade', 'Crossfade'], ['cut', 'Cut (instant)']];
  const num = (label: string, key: 'seconds' | 'hold', v: number, hint: string) => h('label', { class: 'field' }, h('span', null, label),
    h('input', { type: 'number', inputmode: 'decimal', step: 0.05, min: 0, max: 5, value: v, title: hint, onchange: (e: Event) => { tr[key] = Math.max(0, Math.min(5, Number((e.target as HTMLInputElement).value) || 0)); save(); } }));
  sheet(`🎬 Into "${room.name}"`, h('div', null,
    h('label', { class: 'field' }, h('span', null, 'Kind'), h('select', { onchange: (e: Event) => { tr.kind = (e.target as HTMLSelectElement).value as TransitionKind; save(); } },
      kinds.map(([v, l]) => h('option', { value: v, selected: tr.kind === v }, l)))),
    h('label', { class: 'field' }, h('span', null, 'Way (wipe, slide)'), h('select', { onchange: (e: Event) => { tr.dir = (e.target as HTMLSelectElement).value as Transition['dir']; save(); } },
      (['left', 'right', 'up', 'down'] as const).map((d) => h('option', { value: d, selected: (tr.dir ?? 'left') === d }, d)))),
    h('label', { class: 'field' }, h('span', null, 'Colour (fade, wipe, circle)'), h('input', { type: 'color', value: tr.colour ?? '#000000', oninput: (e: Event) => { tr.colour = (e.target as HTMLInputElement).value; save(); } })),
    num('Each half (seconds)', 'seconds', tr.seconds ?? 0.35, 'How long it takes to cover, and to uncover'),
    num('Hold (seconds)', 'hold', tr.hold ?? 0.45, 'How long it stays covered: the new room settles behind it (a character changed out of sight)'),
    h('p', { class: 'hint tiny' }, 'A Go to room / Next room block can choose another kind for that one trip.'),
  ));
}

/** (the Sprites & images window, opened from the room's sheets: set where the workspace lives) */
let openSpritesWindow: () => void = () => {};

/**
 * ⏳ A LOADING SCREEN (Joshua, 2026-12-14): what covers the game while a room (or the game) starts and its models load --
 * a colour or a picture, a logo, a title and tips, a progress bar, how long it stays, and whether it waits for the room's
 * 3D models. For this room, or the whole game (every room without its own). Drawn by loadingScreen.ts, as the game draws it.
 */
function loadingSheet(room: Room) {
  const p = state.project;
  let scope: 'room' | 'game' = room.loading || !p.settings.loading ? 'room' : 'game';
  const images = () => p.assets.filter((a) => a.mime.startsWith('image/'));
  const cache = new Map<string, HTMLImageElement>();
  const imageOf = (name: string): CanvasImageSource | null => {
    const a = images().find((x) => x.name === name); if (!a) return null;
    let im = cache.get(a.id);
    if (!im) { im = new Image(); im.onload = () => draw(); im.src = a.dataUrl; cache.set(a.id, im); }
    return im.complete && im.naturalWidth ? im : null;
  };
  const target = (): LoadingScreen => scope === 'room' ? (room.loading ??= { ...(p.settings.loading ?? {}), on: true }) : (p.settings.loading ??= { on: true });
  const w = room.width ?? p.settings.width, hh = room.height ?? p.settings.height;
  const canvas = h('canvas', { class: 'loading-preview', width: 360, height: Math.max(120, Math.round(360 * hh / w)), 'data-role': 'loading-preview' }) as HTMLCanvasElement;
  canvas.style.cssText = 'height:240px;width:auto;max-width:100%;border-radius:10px;border:1px solid var(--line);display:block;margin:6px auto';
  let t0 = performance.now(), timer = 0;
  const cur = () => scope === 'room' ? room.loading : p.settings.loading;
  function draw() {
    const cfg = fullLoading(cur() ?? { on: true });
    const ctx = canvas.getContext('2d')!;
    const k = canvas.width / w;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const time = (performance.now() - t0) / 1000;
    { const pr = (time % 3) / 3; drawLoadingScreen(ctx, w, hh, cfg, { progress: pr, time, alpha: 1, imageOf, stats: { done: Math.round(pr * 4), total: 4, elapsed: time % 3, eta: 3 - (time % 3) } }); }
  }
  const save = () => { changed('scene'); draw(); };
  const body = h('div', null);
  const field = (label: string, input: HTMLElement, hint = '') => h('label', { class: 'field', title: hint }, h('span', null, label), input);
  const text = (key: 'title' | 'text', label: string, ph: string, multi = false) => field(label, multi
    ? h('textarea', { rows: 2, placeholder: ph, value: String(target()[key] ?? ''), oninput: (e: Event) => { target()[key] = (e.target as HTMLTextAreaElement).value; save(); } })
    : h('input', { type: 'text', placeholder: ph, value: String(target()[key] ?? ''), oninput: (e: Event) => { target()[key] = (e.target as HTMLInputElement).value; save(); } }));
  const colour = (key: 'background' | 'textColour' | 'barColour', label: string) => field(label, h('input', { type: 'color', value: String(fullLoading(target())[key]), oninput: (e: Event) => { target()[key] = (e.target as HTMLInputElement).value; save(); } }));
  const num = (key: 'minSeconds' | 'maxSeconds' | 'fadeSeconds' | 'textSize' | 'logoSize' | 'logoY' | 'textY' | 'barY', label: string, step: number, lo: number, hi: number, hint = '') =>
    field(label, h('input', { type: 'number', inputmode: 'decimal', step, min: lo, max: hi, value: Number(fullLoading(target())[key]), onchange: (e: Event) => { target()[key] = Math.max(lo, Math.min(hi, Number((e.target as HTMLInputElement).value) || 0)); save(); } }), hint);
  // (a picture: any image in the game's Assets -- the sprites drawn or imported for nodes are among them, named for the node
  // that wears them -- or one chosen from the phone now, which joins the Assets)
  const usedBy = (assetId: string) => p.objects.filter((o) => o.sprite.assetId === assetId).map((o) => o.name);
  let closeLoading: () => void = () => {};
  /** 🖼 Choose a picture from a grid of the game's images (its sprites among them), or add one: from this device, or in the Sprites window. */
  const choose = (key: 'image' | 'logo', label: string) => {
    let closePick: () => void = () => {};
    const take = (name: string) => { target()[key] = name; closePick(); changed('scene'); fill(); };
    const cell = (name: string, thumb: Node, sub: string, on: boolean) => h('button', { type: 'button', class: 'btn small' + (on ? ' on' : ''), style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', padding: '6px', minHeight: '86px', minWidth: '0' }, onclick: () => take(name) },
      thumb, h('span', { style: { fontSize: '11px', maxWidth: '84px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, sub));
    const thumbOf = (a: { dataUrl: string }) => h('img', { src: a.dataUrl, alt: '', style: { width: '56px', height: '56px', objectFit: 'contain', background: 'repeating-conic-gradient(#2a2d36 0 25%, #20232b 0 50%) 0 0 / 12px 12px', borderRadius: '6px' } });
    const grid = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: '8px', margin: '8px 0' } },
      cell('', h('div', { style: { width: '56px', height: '56px', display: 'grid', placeItems: 'center', fontSize: '22px' } }, '∅'), 'none', !target()[key]),
      images().map((a) => { const who = usedBy(a.id); return cell(a.name, thumbOf(a), who.length ? `${who[0]} (sprite)` : a.name, target()[key] === a.name); }));
    const device = h('button', { type: 'button', class: 'btn small', 'data-role': `loading-${key}-device`, onclick: async () => {
      // (called straight from the tap: a phone only opens its file picker from one)
      const file = await pickFile('image/*');
      if (!file) return;
      const a = await imageFileToAsset(file, uid()); p.assets.push(a); earn('asset.imported'); take(a.name);
    } }, '📂 From this device…');
    const sprites = h('button', { type: 'button', class: 'btn small', 'data-role': `loading-${key}-sprites`, onclick: () => {
      // 🖼 the Sprites & images window: add, import or draw there; the new picture is in this list when you come back
      closePick(); closeLoading(); openSpritesWindow(); toast('Add or draw a picture here, then come back to ⏳ Loading screen', 4500);
    } }, '🖼 Open Sprites & images…');
    closePick = sheet(`🖼 ${label}`, h('div', null,
      images().length ? grid : h('p', { class: 'hint' }, 'No pictures in this game yet. Add one from this device, or draw or import one in Sprites & images.'),
      h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, device, sprites)));
  };
  const pick = (key: 'image' | 'logo', label: string) => {
    const cur = images().find((a) => a.name === target()[key]);
    return field(label, h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
      cur ? h('img', { src: cur.dataUrl, alt: '', style: { width: '36px', height: '36px', objectFit: 'contain', borderRadius: '6px', background: '#20232b' } }) : '',
      h('button', { type: 'button', class: 'btn small', 'data-role': `loading-${key}`, onclick: () => choose(key, label) }, cur ? `${cur.name} — change…` : '＋ Choose a picture…'),
      cur ? h('button', { type: 'button', class: 'btn small', 'aria-label': 'No picture', onclick: () => { target()[key] = ''; save(); fill(); } }, '✕') : ''));
  };
  const check = (key: 'waitForModels' | 'atStart' | 'percent' | 'eta' | 'stats', label: string) => h('label', { class: 'field' }, h('span', null, label),
    h('input', { type: 'checkbox', checked: fullLoading(target())[key], onchange: (e: Event) => { target()[key] = (e.target as HTMLInputElement).checked; save(); } }));
  function fill() {
    const cfg = cur();
    const on = !!cfg && cfg.on !== false;
    body.replaceChildren(
      h('div', { class: 'seg', 'data-role': 'loading-scope' },
        h('button', { class: 'btn small' + (scope === 'room' ? ' on' : ''), onclick: () => { scope = 'room'; fill(); } }, `This room`),
        h('button', { class: 'btn small' + (scope === 'game' ? ' on' : ''), onclick: () => { scope = 'game'; fill(); } }, 'Every room')),
      h('p', { class: 'hint tiny' }, scope === 'room' ? `Only going into "${room.name}". A room's own screen replaces the game's.` : 'Every room without a screen of its own goes in behind this one, and so does the start of the game.'),
      h('label', { class: 'field' }, h('span', null, 'Show a loading screen'),
        h('input', { type: 'checkbox', 'data-role': 'loading-on', checked: on, onchange: (e: Event) => {
          const v = (e.target as HTMLInputElement).checked;
          if (scope === 'room') { if (v) target().on = true; else room.loading = { ...(room.loading ?? {}), on: false }; }
          else if (v) target().on = true; else delete p.settings.loading;
          changed('scene'); fill();
        } })),
      on ? h('div', null,
        canvas,
        h('div', { class: 'sec5' }, 'Look'),
        colour('background', 'Background colour'), pick('image', 'Background picture'),
        field('Picture fills', h('select', { onchange: (e: Event) => { target().fit = (e.target as HTMLSelectElement).value as LoadingScreen['fit']; save(); } },
          (['cover', 'contain', 'stretch'] as const).map((f) => h('option', { value: f, selected: fullLoading(target()).fit === f }, f === 'cover' ? 'Fill (crop the edges)' : f === 'contain' ? 'Fit (show all)' : 'Stretch')))),
        pick('logo', 'Logo'), num('logoSize', 'Logo width (0.1 to 1 of the screen)', 0.05, 0.05, 1), num('logoY', 'Logo height down (0 top to 1 bottom)', 0.05, 0, 1),
        h('div', { class: 'sec5' }, 'Words'),
        text('title', 'Title', 'My Game'), text('text', 'Message or tips (one a line; several rotate)', 'Loading…', true),
        colour('textColour', 'Words colour'), num('textSize', 'Words size', 1, 8, 64), num('textY', 'Words height down (0 to 1)', 0.05, 0, 1),
        h('div', { class: 'sec5' }, 'Progress'),
        field('Progress', h('select', { onchange: (e: Event) => { target().bar = (e.target as HTMLSelectElement).value as LoadingScreen['bar']; save(); } },
          ([['bar', 'Bar'], ['dots', 'Dots'], ['none', 'None']] as const).map(([v, l]) => h('option', { value: v, selected: fullLoading(target()).bar === v }, l)))),
        colour('barColour', 'Progress colour'), num('barY', 'Progress height down (0 to 1)', 0.05, 0, 1),
        check('percent', 'Show the percentage'), check('eta', 'Show about how long is left'), check('stats', 'Show models ready and time so far'),
        h('div', { class: 'sec5' }, 'Time'),
        num('minSeconds', 'Stays at least (seconds)', 0.1, 0, 30, 'Even if the room is ready sooner'),
        num('maxSeconds', 'Never longer than (seconds)', 1, 0.5, 120, 'However slow a model is'),
        num('fadeSeconds', 'Fade in and out (seconds)', 0.05, 0.05, 3),
        check('waitForModels', 'Wait for the room’s 3D models'), check('atStart', 'Also when the game starts'),
        h('button', { class: 'btn small', onclick: () => { t0 = performance.now(); draw(); } }, '↻ Restart the preview'),
      ) : h('p', { class: 'hint' }, scope === 'room' ? 'No loading screen going into this room.' : 'No game-wide loading screen.'),
    );
    draw();
  }
  fill();
  timer = window.setInterval(() => { if (!canvas.isConnected) { window.clearInterval(timer); return; } draw(); }, 120);
  closeLoading = sheet(`⏳ Loading screen`, body, { onClose: () => window.clearInterval(timer) });
}
void LOADING_DEFAULT;

/**
 * 🔄 Help › Check for updates: the site's page asked for afresh (past the browser's copy) and the version inside it
 * set beside this one's. Newer: loaded again (the service worker takes the network first). Offline: says so.
 */
/**
 * 🧹 The copy of PocketForge kept on the device for offline use cleared, and the app loaded fresh from the site (Joshua,
 * 2026-12-03: "I don't mind if you add a clear all cache from phone and start over"). Only the browser's saved app
 * files go -- its service worker and its Cache Storage (the app's files, the Character Builder's files kept for live
 * characters); your games, My Library, models and settings are kept elsewhere (IndexedDB, localStorage) and stay.
 */
async function clearAppFiles() {
  if (!navigator.onLine) { alert('No signal: the app couldn’t be loaded again. Try with signal.'); return; }
  if (!confirm('Clear PocketForge’s saved app files and load it fresh from the site?\n\nYour games, My Library, models and settings stay — only the copy of the app kept for offline use (and the Character Builder files kept for live characters) is cleared, and downloaded again.')) return;
  saveNow();
  try { await keepNow('away'); } catch { /* kept by the autosave */ }
  try { for (const r of (await navigator.serviceWorker?.getRegistrations?.()) ?? []) await r.unregister(); } catch { /* none */ }
  try { if (typeof caches !== 'undefined') for (const k of await caches.keys()) await caches.delete(k); } catch { /* none */ }
  location.reload();
}

async function checkForUpdates() {
  toast('Checking for updates…', 1500);
  let page = '';
  try {
    const res = await fetch(`./index.html?check=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    page = await res.text();
  } catch {
    alert('Couldn’t check: no connection. Try again with signal.');
    return;
  }
  const found = page.match(/v\d+\.\d+\.\d+ · \d{4}-\d{2}-\d{2}(?: · [0-9a-f]{6,})?/)?.[0];
  if (!found) { alert('Couldn’t read the newest version from the site.'); return; }
  if (found === __PF_VERSION__) { alert(`You have the newest version ✅\nPocketForge ${__PF_VERSION__}`); return; }
  if (!confirm(`A newer PocketForge is out:\n${found}\n(you have ${__PF_VERSION__})\n\nYour project is backed up. Load the new one now?`)) return;
  try { const reg = await navigator.serviceWorker?.getRegistration(); await reg?.update(); } catch { /* fine */ }
  location.reload();
}

/** Is a text box being typed in? */
function isTyping(): boolean {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
}
/** Put the page back where it belongs (scrolled to the top: the editor scrolls inside its panels, never the page). */
/** 🧠 Help's memory line (Joshua, 2026-12-03: "how many models are loaded and roughly how many MB, so you can watch it
 *  on your phone"): the 3D drawer's models, copies and live bodies, and the page's own memory where the browser says. */
function memoryLine(): string {
  const s = existingStudio();
  const held = s?.heldNow();
  const js = (performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
  const parts = [held ? `🧠 3D: ${held.models} model${held.models === 1 ? '' : 's'} loaded · ~${Math.round(held.mb)} MB` : '🧠 3D: no models loaded'];
  if (held?.copies) parts.push(`${held.copies} cop${held.copies === 1 ? 'y' : 'ies'} drawn`);
  if (held?.bodies) parts.push(`${held.bodies} live bod${held.bodies === 1 ? 'y' : 'ies'}`);
  if (js) parts.push(`page ~${Math.round(js / (1024 * 1024))} MB`);
  return parts.join(' · ');
}

/**
 * 🧹 MODELS NO NODE USES LET GO (Joshua, 2026-12-03): a few seconds after the project changes -- Change model…, a node
 * deleted, another project opened -- the 3D drawer lets go of every model file no node uses (live3d.ts keepOnly). Not
 * while a game plays (its copies are kept anyway): looked at again once it stops.
 */
let sweepAt = 0;
function sweepModelsSoon(ms = SWEEP_AFTER_MS) {
  window.clearTimeout(sweepAt);
  sweepAt = window.setTimeout(() => {
    const s = existingStudio();
    if (!s) return;
    if (playWatch.game || document.querySelector('.play-overlay')) { sweepModelsSoon(); return; }
    const looks = state.project.objects.map((o) => o.sprite.model).filter((m): m is NonNullable<typeof m> => !!m);
    const gone = s.keepOnly(looks);
    if (gone) console.info(`🧹 ${gone} 3D model${gone === 1 ? '' : 's'} no node uses let go`);
  }, ms);
}
/** How long after a change the drawer is looked at (GAME TUNING: long enough that Change model… has put the new one on). */
const SWEEP_AFTER_MS = 3000;

function unshift() {
  if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
  const se = document.scrollingElement as HTMLElement | null;
  if (se && se.scrollTop) se.scrollTop = 0;
}

/** 🎮 Export game: a web page, a Windows .exe or an Android .apk (export/exportSheet.ts), made here, offline. */
const REOPEN_EXPORT = 'pocketforge-reopen-export';
function openExport(on?: 'apk') {
  void import('../export/exportSheet').then((m) => m.openExportSheet({
    project: () => state.project,
    withModels: async (p) => (await import('../modelBytes')).withModelsInside(p, 'all'),
    html: (p, title) => buildHtml(p, title),
    download,
    changed: () => changed('inspector'),
    // (the game kept, then the page opened afresh and this sheet with it: a key is taken in only before any game plays)
    reopen: () => { saveNow(); void keepNow('away').finally(() => { try { sessionStorage.setItem(REOPEN_EXPORT, 'apk'); } catch { /* opened without it */ } location.reload(); }); },
    nodeIcon,
    exported: () => earn('game.exported', { id: currentGameId() ?? state.project.name }),
  }, on));
}
/** (opened afresh to take a signing key in: the export sheet opened again on Android) */
function reopenExport() {
  let again: string | null = null;
  try { again = sessionStorage.getItem(REOPEN_EXPORT); sessionStorage.removeItem(REOPEN_EXPORT); } catch { /* none */ }
  if (again === 'apk') setTimeout(() => openExport('apk'), 400);
}

/** 🧩 New from template: a small working game to change (samples/templates.ts, tankBattle.ts). */
function openTemplates() {
  const all = [{ icon: '🛡', name: 'Tank battle', about: 'Steer the tank with the left stick, aim its turret with the right; enemy tanks patrol and attack.', make: tankBattle }, ...TEMPLATES];
  let close = () => {};
  const body = h('div', { class: 'tpl-list' },
    h('p', { class: 'hint' }, `A small working game to change: every rule is a block you can open. ${keepNote()}`),
    ...all.map((t) => h('button', { class: 'tpl-card', type: 'button', 'data-tpl': t.name, onclick: () => { close(); void keepAndSet(t.make()).then((ok) => { if (ok) toast(`${t.icon} ${t.name}: tap ▶ Play`, 1800); }); } },
      h('span', { class: 'tpl-icon' }, t.icon), h('span', { class: 'tpl-text' }, h('b', null, t.name), h('span', null, t.about)))),
  );
  close = sheet('🧩 New from template', body);
}
