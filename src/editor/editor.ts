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
import { earn } from '../progress';
import { usesOf } from '../whereUsed';
import { helloAcademy, openAcademy } from '../tutorial/academyScreen';
import { resumeOnLoad, runningTutorial } from '../tutorial/engine';
import { autoHide, keepFullHeight, screenLine } from '../autoHide';
import { editorHooks, playWatch } from '../tutorial/hooks';
import type { TileDef } from '../types';
import type { ObjectDef, Project } from '../types';
import { existingStudio, PREVIEW_ID } from './studioRef';
import { Game } from '../runtime';
import { blankProject, bugCatcher, uid } from '../sample';
import { antBag } from '../samples/antBag';
import { featureDemos } from '../samples/features';
import { antFarm } from '../samples/antFarm';
import { antTrail } from '../samples/antTrail';
import { tankBattle } from '../samples/tankBattle';
import { TEMPLATES } from '../samples/templates';
import { buildHtml, download, downloadEditorHtml, openProjectFile, openSpriteFile, saveProject } from '../files';
import { h, menu, mount, pickFile, sheet, toast } from '../ui';
import { renderInspector } from './inspector';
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
import { openControlKits } from './controlKits';
import { openRoomsOverview } from './roomsOverview';
import { autoSnapshot, openSnapshots } from './snapshots';
import { openHome } from '../home/homeScreen';
import { currentGameId, homeHooks, homeStatus, keepNote, keepNow, newBlank, newGame, startHome } from '../home/homeLink';
import { LESSONS, startLesson } from '../tutorial/lessons';
import { BLOCKS } from '../blocks';
import { blockHelp } from '../blockHelp';
import { roomMusicSheet } from './soundsPanel';
import { is3dViewOpen, toggle3dView } from './scene3dView';
import { sayBox } from './sayBox';
import { hereNow, readingOps, sayNow } from './sayHere';
import { checkHere, runOps } from './opsRun';
import { roomStage, deletePicked, duplicatePicked, lockPicked, nodeIcon } from './roomStage';
import { openNodePopup } from './nodePopup';
import { sectionOfCard, setNodeSection, showNodeCard, subStrip, type SubTab } from './cardNav';
import { GROUNDS } from '../terrain';
import { canRedo, canUndo, historyCounts, historyReset, onHistory } from './history';
import { newRoomName, roomsOf } from '../rooms';
import type { Room, Transition, TransitionKind } from '../types';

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

  // ---------- top bar ----------
  const nameEl = h('span', { class: 'project-name' });
  const netEl = h('span', { class: 'net' });
  const fileBtn: HTMLButtonElement = h('button', { class: 'menu-btn', onclick: () => fileMenu(fileBtn) }, 'File');
  const viewBtn: HTMLButtonElement = h('button', { class: 'menu-btn', onclick: () => viewMenu(viewBtn) }, 'View');
  const helpBtn: HTMLButtonElement = h('button', {
    class: 'menu-btn', onclick: () => menu(helpBtn, [
      { label: '🎓 Academy — learn by making games', action: () => openAcademy() },
      { label: '🏅 Your progress (optional XP, badges, coins)…', action: () => { void import('../progress/progressScreen').then((m) => m.openProgress()); } },
      { label: '🧭 Forge assistant — ask it to build or find something (the 🧭 Forge button over the room)', action: () => void import('./assistantLink').then((m) => m.toggleAssistant()) },
      { label: '🔎 Where is…? (find a feature)', action: () => void import('../tutorial/finder').then((m) => m.openFinder()) },
      { label: '❓ How PocketForge works', action: () => showHelp() },
      { label: '🔄 Check for updates', action: () => void checkForUpdates() },
      { label: '🧹 Clear the app’s saved files and reload (your games stay)', action: () => void clearAppFiles() },
      '-',
      { label: memoryLine(), action: () => {}, disabled: true },
      // (what the phone tells of its screen: a screenshot of it says what an iPhone did -- autoHide.ts)
      { label: screenLine(), action: () => {}, disabled: true },
      { label: `PocketForge ${__PF_VERSION__}`, action: () => {}, disabled: true },
    ]),
  }, 'Help');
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
  // (the layout button: ⚖️ → 🔨 → 🧩; sideways only -- upright has its tabs)
  const layoutBtn = h('button', { class: 'icon-btn undo-btn layout-btn', 'aria-label': 'Layout', onclick: () => setDocks(dockLayout === 'room' ? 'even' : dockLayout === 'even' ? 'build' : dockLayout === 'build' ? 'code' : 'room') }, '⚖️') as HTMLButtonElement;
  const topbar = h('header', { class: 'topbar' },
    // (🏠 a tap on the name opens Home: it looks just as it did)
    h('span', { class: 'logo', role: 'button', tabindex: 0, title: '🏠 Home: your games', style: { cursor: 'pointer' }, onclick: () => openHome(),
      onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openHome(); } } }, '⚒️ PocketForge'),
    fileBtn, viewBtn, helpBtn,
    h('span', { class: 'spacer' }),
    nameEl,
    h('span', { class: 'spacer' }),
    netEl,
    h('button', { class: 'icon-btn undo-btn', 'aria-label': 'Search everything', title: 'Search everything: settings, blocks, code, nodes, UI, rooms (/ or Ctrl/⌘+K)', onclick: () => openFinder() }, '🔍'),
    undoBtn, redoBtn,
    layoutBtn,
    h('button', { class: 'btn play', 'data-tut': 'play', onclick: () => play() }, '▶ Play'),
  );

  // ---------- panels ----------
  const left = h('aside', { class: 'panel left' });
  const right = h('aside', { class: 'panel right' });
  const consoleEl = h('div', { class: 'console' });
  const toolbar = h('div', { class: 'scene-toolbar' });
  const sceneWrap = h('div', { class: 'scene-wrap' }, scene.canvas);
  const center = h('main', { class: 'panel center' }, toolbar, sceneWrap, consoleEl);
  // 📱 HELD UPRIGHT (GDevelop's mobile way): one screen at a time, by tabs at the bottom in thumb reach --
  //   🚪 Room (the room, big, with the inspector as a sheet pulled up over it: peek / half / full),
  //   📦 Assets, 🔷 Node (the picked node's settings, in sub-tabs), 🧩 Events (its events, big), ⚙️ Game.
  // (v2.1, Joshua's mock-ups of 2026-12-01: 🔷 Node in the middle and biggest, the two beside it a step smaller, the
  // ends smallest, all level with the bar; whichever is open in one blue circle. On 🚪 Room, 🔷 Node pops up the
  // picked copy's settings (nodePopup.ts), and one of them opens the sheet over the room at its sub-tab.)
  // Held sideways none of this shows: the docks are as they were. Which tab and how far the sheet is up are kept on
  // this device.
  type PtTab = 'room' | 'objects' | 'node' | 'events' | 'game';
  type SheetAt = 'peek' | 'half' | 'full';
  const UPRIGHT = 'pocketforge-upright';
  const kept = (() => { try { return JSON.parse(localStorage.getItem(UPRIGHT) ?? '{}'); } catch { return {}; } })() as { tab?: PtTab; sheet?: SheetAt };
  let ptTab: PtTab = kept.tab ?? 'room';
  // (v1.13: it starts down -- the room, its tools and the picked copy's card show; a panel comes up when asked for)
  let sheetAt: SheetAt = 'peek';
  void kept.sheet;
  const keepUpright = () => { try { localStorage.setItem(UPRIGHT, JSON.stringify({ tab: ptTab, sheet: sheetAt })); } catch { /* not kept */ } };
  // (🧩 Events, tapped: the picked node's events, big; the other tabs: not)
  const ptBtn = (t: PtTab, icon: string, label: string, size: 'end' | 'mid' | 'mid-big') => h('button', { class: `pt-tab pt-${size}`, type: 'button', 'data-pt': t, 'aria-label': label, onclick: () => tapTab(t) },
    h('span', { class: 'pt-disc' }, h('span', { class: 'pt-ico' }, icon), h('span', { class: 'pt-lbl' }, label)));
  const tabs = h('nav', { class: 'portrait-tabs', 'aria-label': 'Tabs' },
    ptBtn('room', '🚪', 'Room', 'end'), ptBtn('objects', '📦', 'Assets', 'mid'), ptBtn('node', '🔷', 'Node', 'mid-big'), ptBtn('events', '🧩', 'Events', 'mid'), ptBtn('game', '⚙️', 'Game', 'end'));
  /** A tab tapped: upright, its screen (🔷 Node on 🚪 Room: its pop-up); sideways, the 🎮 Room layout's drawers. */
  function tapTab(t: PtTab) {
    closeNodePopup();
    if (!upright()) { sideTab(t); return; }
    if (t === 'node') {
      // (on 🚪 Room: the picked copy's settings pop up over the room -- tapped again, they go)
      if (ptTab === 'room') { if (popupWas !== 'node') openNodePopup2(); return; }
      state.eventsView = false;
      if (state.tab === 'game') state.tab = 'object';
      showTab('node'); changed('inspector');
      return;
    }
    // (🚪 Room again with the sheet up: the sheet goes down, all the room shows)
    if (t === 'room' && ptTab === 'room' && sheetAt !== 'peek') { setSheet('peek'); return; }
    const was = state.eventsView; state.eventsView = t === 'events'; showTab(t); if (was !== state.eventsView) changed('inspector');
  }
  /** Which tab is lit: the one open -- 🔷 Node while the picked copy's settings are up over the room (its pop-up or its sheet). */
  function markTabs() {
    let on: PtTab = ptTab;
    // (as the editor starts too, before upright() is made: asked of the screen here)
    if (!window.matchMedia('(orientation: portrait) and (max-width: 900px)').matches) on = layout.classList.contains('assets-open') ? 'objects' : layout.classList.contains('events-full') ? 'events' : layout.classList.contains('drawer-open') ? (state.tab === 'game' ? 'game' : 'node') : 'room';
    else if (ptTab === 'room' && (nodePopupClose || (sheetAt !== 'peek' && !inspSheet.classList.contains('none-picked')))) on = 'node';
    tabs.querySelectorAll<HTMLElement>('.pt-tab').forEach((b) => { const yes = b.dataset.pt === on; b.classList.toggle('active', yes); if (yes) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  }
  // 🔷 the pop-up (nodePopup.ts): open, and what closes it
  let nodePopupClose: (() => void) | null = null;
  let popupWas: PtTab | '' = '';
  function closeNodePopup() {
    // (the same tap that closes it mustn't open it again: 🔷 Node tapped with it up just closes it)
    popupWas = nodePopupClose ? 'node' : '';
    nodePopupClose?.();
    setTimeout(() => { popupWas = ''; }, 0);
  }
  function openNodePopup2() {
    const o = selectedObject();
    if (!o) { toast('Pick a copy in the room, or a node in 📦 Assets', 2200); return; }
    const inst = editRoom().scene.find((i) => i.id === state.selectedInstanceId && i.objectId === o.id);
    nodePopupClose = openNodePopup({
      icon: o.sprite.shape === 'emoji' ? (o.sprite.emoji || '🔷') : '🔷',
      name: inst?.name ?? o.name,
      sub: inst ? `🔷 every ${o.name} · tap one to open it` : 'Tap one to open it',
      above: tabs.getBoundingClientRect().height,
      open: (card) => openPanel(card),
      code: () => { state.tab = 'code'; state.eventsView = false; if (state.selectedInstanceId) { showTab('room'); setSheet('half'); } else showTab('node'); changed('inspector'); },
      copy: inst ? {
        locked: !!inst.locked,
        duplicate: () => duplicatePicked(),
        lock: () => lockPicked(),
        camera: () => roomCameraSheet(editRoom()),
        remove: () => { if (confirm(`Delete ${inst.name ?? `this ${o.name}`}?`)) deletePicked(); },
      } : null,
      onClose: () => { nodePopupClose = null; markTabs(); },
    });
    markTabs();
  }
  // the sheet's handle: what is selected, and a bar to pull it up or down (a tap: peek → half → full → peek)
  const handleName = h('span', { class: 'sheet-name' });
  const handle = h('div', { class: 'sheet-handle', role: 'button', 'aria-label': 'Pull the inspector up or down' }, h('span', { class: 'sheet-grip' }), handleName);
  const drawerTitle = h('b', { class: 'drawer-title' });
  const drawerHead = h('div', { class: 'drawer-head' }, drawerTitle, h('span', { class: 'spacer' }),
    h('button', { class: 'icon-btn', 'aria-label': 'Close', title: 'Close', onclick: () => closeDrawers() }, '✕'));
  const inspSheet = h('div', { class: 'insp-sheet' }, handle, drawerHead, right);
  const layout = h('div', { class: 'layout' }, left, center, tabs, inspSheet);
  function showTab(t: PtTab) {
    ptTab = t;
    for (const k of ['room', 'objects', 'node', 'events', 'game'] as PtTab[]) layout.classList.toggle('pt-' + k, k === t);
    markTabs();
    // the inspector's own tabs follow: ⚙️ Game shows the game's; the others an object's
    const want = t === 'game' ? 'game' : state.tab === 'game' ? 'object' : state.tab;
    if (want !== state.tab && window.matchMedia('(orientation: portrait) and (max-width: 900px)').matches) { state.tab = want; changed('inspector'); }
    keepUpright();
  }
  roomSheets.toRoom = () => { if (window.matchMedia('(orientation: portrait) and (max-width: 900px)').matches) showTab('room'); };
  function setSheet(at: SheetAt) {
    sheetAt = at;
    inspSheet.style.removeProperty('--sheet-px');
    inspSheet.dataset.at = at;
    keepUpright();
    markTabs();
    requestAnimationFrame(() => fitStage());
  }
  // pull it: follows the finger, and lands on the nearest of peek / half / full
  {
    let y0 = 0, h0 = 0, moved = false, id = -1;
    handle.addEventListener('pointerdown', (e) => { id = e.pointerId; y0 = e.clientY; h0 = inspSheet.getBoundingClientRect().height; moved = false; handle.setPointerCapture(id); });
    handle.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dy = e.clientY - y0;
      if (Math.abs(dy) > 6) moved = true;
      if (moved) inspSheet.style.setProperty('--sheet-px', `${Math.max(44, Math.min(layout.clientHeight - tabs.clientHeight - 60, h0 - dy))}px`);
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1;
      // (on 🔷 Node the handle is the tab's header, its name: nothing to pull)
      if (ptTab !== 'room') return;
      if (!moved) return setSheet(sheetAt === 'peek' ? 'half' : sheetAt === 'half' ? 'full' : 'peek');
      const room = Math.max(1, layout.clientHeight - tabs.clientHeight);
      const share = inspSheet.getBoundingClientRect().height / room;
      setSheet(share < 0.3 ? 'peek' : share < 0.72 ? 'half' : 'full');
    };
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  }
  setSheet(sheetAt);
  showTab(ptTab);
  // (turned: the rail sideways, the bar upright -- each lights its own; 📦 Assets' sub-tabs are upright's alone)
  window.addEventListener('resize', () => { markTabs(); drawTree(); });
  // 🎓 what a tutorial may ask of the editor (tutorial/hooks.ts)
  // (a lesson's "the inspector", or a search's card: all of a node's settings, not its events alone)
  // (a lesson's or a search's "the inspector" -- showTab('events') with the events not shown big: all of a node's
  // settings, its events among them -- is 🔷 Node at ☰ All now)
  editorHooks.showTab = (t) => {
    if (t === 'events' && !state.eventsView) { setNodeSection('all'); t = 'node'; changed('inspector'); }
    else if (t === 'events' && state.eventsView) { state.eventsView = false; setNodeSection('all'); t = 'node'; changed('inspector'); }
    showTab(t);
  };
  editorHooks.showEvents = () => {
    state.eventsView = true;
    if (state.tab !== 'object') state.tab = 'object';
    if (upright()) showTab('events');
    changed('inspector');
  };
  editorHooks.leaveEvents = () => {
    state.eventsView = false;
    if (upright()) showTab('room');
    changed('inspector');
  };
  editorHooks.setSheet = setSheet;
  editorHooks.tab = () => ptTab;
  editorHooks.play = () => play();
  editorHooks.playProject = (p) => play(p);
  // 🖥 SIDEWAYS / DESKTOP LAYOUTS: ⚖️ Even (as it was), 🔨 Build (the room big, the inspector narrow),
  // 🧩 Code (the inspector wide for events and code). Kept on this device.
  // 🎮 ROOM (v1.13): the room fills the screen, the tools down the left, the nodes along the bottom, a toolbar by the
  // copy you pick, and the panels slide in as drawers -- the start on a phone held sideways (bigger screens start Even).
  type DockLayout = 'even' | 'build' | 'code' | 'room';
  const DOCKS = 'pocketforge-docks2';
  const phoneSideways = () => window.matchMedia('(orientation: landscape) and (max-height: 500px)').matches;
  // (until a layout is picked, it follows the screen: 🎮 Room on a phone held sideways, ⚖️ Even on a bigger one --
  // also after the phone is turned)
  let layoutPicked = (() => { try { return !!localStorage.getItem(DOCKS); } catch { return false; } })();
  let dockLayout: DockLayout = (() => { try { return (localStorage.getItem(DOCKS) as DockLayout) || (phoneSideways() ? 'room' : 'even'); } catch { return 'even'; } })();
  window.addEventListener('resize', () => { const want = phoneSideways() ? 'room' : 'even'; if (!layoutPicked && want !== dockLayout) setDocks(want, false); });
  function setDocks(l: DockLayout, picked = true) {
    dockLayout = l;
    for (const k of ['even', 'build', 'code', 'room']) layout.classList.toggle('docks-' + k, k === l);
    layoutBtn.textContent = l === 'code' ? '🧩' : l === 'build' ? '🔨' : l === 'room' ? '🎮' : '⚖️';
    layoutBtn.title = `Layout: ${l === 'code' ? '🧩 Code (wide inspector)' : l === 'build' ? '🔨 Build (big room)' : l === 'room' ? '🎮 Room (the room big, panels slide in)' : '⚖️ Even'} — tap to change`;
    closeDrawers();
    if (picked) { layoutPicked = true; try { localStorage.setItem(DOCKS, l); } catch { /* not kept */ } }
  }
  /** (🎮 Room layout: the panels are drawers -- the nodes from the left, the inspector from the right) */
  function closeDrawers() { layout.classList.remove('drawer-open', 'assets-open'); fitStage(); markTabs(); }
  const roomLayout = () => dockLayout === 'room' && !upright();
  /**
   * Sideways (the 🎮 Room layout): the tabs are a rail down the left, and open its drawers -- 📦 Assets from the left,
   * 🔷 Node and ⚙️ Game from the right, 🧩 Events over everything; tapped again, a drawer goes.
   */
  function sideTab(t: PtTab) {
    if (!roomLayout()) return;
    if (state.eventsView && t !== 'events') { state.eventsView = false; changed('inspector'); }
    if (t === 'room') closeDrawers();
    else if (t === 'objects') {
      const open = layout.classList.contains('assets-open');
      layout.classList.remove('drawer-open'); layout.classList.toggle('assets-open', !open); fitStage();
    } else if (t === 'node') {
      if (layout.classList.contains('drawer-open') && state.tab !== 'game') { closeDrawers(); return; }
      if (!selectedObject()) { toast('Pick a copy in the room, or a node in 📦 Assets', 2200); return; }
      if (state.tab === 'game') state.tab = 'object';
      openPanel();
    } else if (t === 'events') {
      if (!selectedObject()) { toast('Pick a copy in the room, or a node in 📦 Assets', 2200); return; }
      editorHooks.showEvents();
    } else if (t === 'game') {
      if (layout.classList.contains('drawer-open') && state.tab === 'game') { closeDrawers(); return; }
      state.tab = 'game'; layout.classList.remove('assets-open'); layout.classList.add('drawer-open'); drawerTitle.textContent = '⚙️ Game';
      changed('inspector');
    }
    markTabs();
  }
  setDocks(dockLayout, layoutPicked);

  mount(root, topbar, layout);

  // ---------- redraw functions ----------
  function renderTop() {
    nameEl.textContent = state.project.name;
    layout.classList.toggle('no-left', !state.showLeft);
    layout.classList.toggle('no-right', !state.showRight);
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
          onTap: () => { state.selectedObjectId = o.id; state.selectedInstanceId = null; state.openBlocks.clear(); changed('selection'); } })),
        extra: sel ? h('button', { class: 'icon-btn', title: `Move ${sel.name} to a folder`, 'aria-label': 'Move the selected node to a folder',
          onclick: () => pickFolder(p, 'objects', `📁 Move ${sel.name} to…`, folderOf(p, 'objects', sel.id), (f) => { setFolder(p, 'objects', sel.id, f); if (f) setOpen(`tree:objects:${f}`, true); changed('all'); }) }, '📁') : null },
      { key: 'rooms', title: '🚪 Rooms',
        items: rooms.map((r, i) => ({ id: r.id, label: `${i + 1}. ${r.name}`, icon: r.view3d?.on ? '🧊' : '🚪', count: String(r.scene.length), active: r.id === room.id,
          onTap: () => { state.roomId = r.id; state.selectedInstanceId = null; changed('all'); } })) },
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
    const one = upright() && !treeQuery;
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
      h('div', { class: 'panel-head' }, h('span', null, 'Assets'), h('button', { class: 'icon-btn', 'data-tut': 'new-object', onclick: addObject, 'aria-label': 'New node', title: 'New node' }, '＋')),
      h('div', { class: 'tree-search' }, treeFind),
      subStrip(ASSET_SECTIONS, assetSection, (id) => { assetSection = id; try { localStorage.setItem('pocketforge-assets-section', id); } catch { /* fine */ } drawTree(); }, 'asset-sub'),
      treeBox,
      sel && h('div', { class: 'obj-actions' },
        // (🔷 held upright: from the node picked in the list to its settings)
        h('button', { class: 'btn small node-open', type: 'button', onclick: () => { state.eventsView = false; if (state.tab === 'game') state.tab = 'object'; showTab('node'); changed('inspector'); } }, '🔷 Node'),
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

  /** 🚪 The room being edited, and the room menu: new, rename, copy, move, background, delete. */
  function roomPicker(): HTMLElement[] {
    const p = state.project;
    const rooms = roomsOf(p);
    const room = editRoom();
    const pick = (id: string) => { state.roomId = id; state.selectedInstanceId = null; changed('all'); };
    const select = h('select', { class: 'tool room-select', title: 'The room you’re editing (▶ Play starts here)', onchange: (e: Event) => pick((e.target as HTMLSelectElement).value) },
      rooms.map((r, i) => h('option', { value: r.id, selected: r.id === room.id }, `🚪 ${i + 1}. ${r.name}`)));
    const at = rooms.indexOf(room);
    const moveTo = (k: number) => { rooms.splice(at, 1); rooms.splice(k, 0, room); changed('all'); };
    const more = h('button', {
      class: 'tool', title: 'Rooms', onclick: () => menu(more, [
        { label: '＋ New room', action: () => { const r = { id: uid(), name: newRoomName(p), scene: [] }; rooms.splice(at + 1, 0, r); pick(r.id); } },
        { label: '⧉ Copy this room', action: () => { const r = { ...JSON.parse(JSON.stringify(room)), id: uid(), name: newRoomName(p, room.name.replace(/\s*\d+$/, '') || 'Room') }; for (const i of r.scene) i.id = uid(); rooms.splice(at + 1, 0, r); pick(r.id); } },
        { label: '🗂 All rooms…', action: () => openRoomsOverview() },
        { label: '✏️ Rename…', action: () => { const n = prompt('Room name:', room.name)?.trim(); if (n && n !== room.name) { renameRoomReferences(room.name, n); room.name = n; changed('all'); } } },
        { label: `📐 Size & camera…${room.width || room.height ? ` (${room.width ?? state.project.settings.width}×${room.height ?? state.project.settings.height})` : ''}`, action: () => roomCameraSheet(room) },
        { label: `🧊 3D…${room.view3d?.on ? ' (plays in 3D)' : ''}`, action: () => room3dSheet(room) },
        { label: '🎬 Transition into this room…', action: () => transitionSheet(room) },
        { label: `🎵 Music…${room.music ? ' (' + room.music + ')' : room.music === '' ? ' (silence)' : ''}`, action: () => roomMusicSheet(room.id) },
        { label: '🎨 Background colour…', action: () => pickColour(room.background ?? p.settings.background, (c) => { room.background = c; changed('scene'); }) },
        // 🖥 the score, lives and goal at the top here: auto (none on a title screen) → shown → hidden → auto
        { label: `🖥 Score, lives & goal here: ${room.hud === undefined ? 'auto (not on a title screen)' : room.hud ? 'shown' : 'hidden'}`, action: () => {
          if (room.hud === undefined) room.hud = true; else if (room.hud) room.hud = false; else delete room.hud;
          toast(`🖥 Score, lives & goal in ${room.name}: ${room.hud === undefined ? 'auto — not on a title screen (the first room, with a button that goes on)' : room.hud ? 'shown' : 'hidden'}`, 3500);
          changed('scene');
        } },
        ...(at > 0 ? [{ label: '⬆️ Move earlier', action: () => moveTo(at - 1) }] : []),
        ...(at < rooms.length - 1 ? [{ label: '⬇️ Move later', action: () => moveTo(at + 1) }] : []),
        ...(rooms.length > 1 ? [{ label: '🗑 Delete this room', action: () => { if (confirm(`Delete "${room.name}" and everything placed in it?`)) { rooms.splice(at, 1); pick(rooms[Math.max(0, at - 1)].id); } } }] : []),
      ]),
    }, '⋯');
    return [select, more];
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
    const compact = heldUpright();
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

  function renderToolbar() {
    const obj = selectedObject();
    mount(toolbar,
      roomPicker(),
      // (🖼 held upright: ＋ a UI piece first, where it's seen)
      ...(state.tool === 'ui' && heldUpright() ? [uiAddMenu()] : []),
      // (🧱 held upright: the tiles, the rubber and ＋ first too -- after the view's buttons they were off the screen)
      ...(state.tool === 'tiles' && heldUpright() ? tileControls() : []),
      ...viewControls(),
      h('button', { class: 'tool tool-pick' + (state.tool === 'move' ? ' active' : ''), onclick: () => { state.viewPan = false; state.tool = 'move'; renderToolbar(); } }, '✋ Move'),
      h('button', {
        class: 'tool tool-pick' + (state.tool === 'place' ? ' active' : ''),
        'data-tut': 'tool-place',
        disabled: !obj,
        onclick: () => { state.viewPan = false; state.tool = 'place'; renderToolbar(); },
      }, `➕ Place ${obj ? obj.name : ''}`),
      h('button', { class: 'tool tool-pick' + (state.tool === 'scale' ? ' active' : ''), onclick: () => { state.viewPan = false; state.tool = 'scale'; renderToolbar(); scene.draw(); } }, '⤢ Scale'),
      h('button', { class: 'tool tool-pick' + (state.tool === 'tiles' ? ' active' : ''), title: 'Paint tiles (floors, walls)', onclick: () => { state.viewPan = false; state.tool = 'tiles'; renderToolbar(); scene.draw(); } }, '🧱 Tiles'),
      h('button', { class: 'tool tool-pick' + (state.tool === 'path' ? ' active' : ''), title: 'Draw paths to follow', onclick: () => { state.viewPan = false; state.tool = 'path'; renderToolbar(); scene.draw(); } }, '🛤 Path'),
      h('button', { class: 'tool tool-pick' + (state.tool === 'terrain' ? ' active' : ''), title: 'Shape and paint the ground', onclick: () => { state.viewPan = false; state.tool = 'terrain'; renderToolbar(); scene.draw(); } }, '⛰ Terrain'),
      h('button', { class: 'tool tool-pick' + (state.tool === 'ui' ? ' active' : ''), title: 'Design the UI: text, bars, panels, pictures', onclick: () => { state.viewPan = false; state.tool = 'ui'; state.tab = 'object'; changed('all'); } }, '🖼 UI'),
      h('button', { class: 'tool tool-pick' + (is3dViewOpen() ? ' active' : ''), title: 'Look round the room in 3D', onclick: () => toggle3dView(sceneWrap, scene.pictures, renderToolbar) }, '🎬 3D'),
      ...scaleControls(),
      ...(state.tool === 'tiles' && !heldUpright() ? tileControls() : []),
      ...(state.tool === 'path' ? pathControls() : []),
      ...(state.tool === 'terrain' ? terrainControls() : []),
      ...(state.tool === 'ui' ? uiControls() : []),
      h('button', {
        class: 'tool tool-pick',
        disabled: !state.selectedInstanceId,
        title: 'Delete the picked copies',
        onclick: () => deletePicked(),
      }, '🗑'),
      h('span', { class: 'spacer' }),
      // (🎮 Room layout: these two are in the strip's ⋯ instead)
      (() => { const pp = previewPicker(); pp.classList.add('room-hide'); return pp; })(),
      h('button', { class: 'tool room-hide' + (state.snap ? ' active' : ''), onclick: () => { state.snap = !state.snap; renderToolbar(); } }, '▦ Snap'),
    );
  }

  // 🔍 SEARCH EVERYTHING: where each hit goes (search.ts)
  const upright = () => window.matchMedia('(orientation: portrait) and (max-width: 900px)').matches;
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
  searchHooks.toGameCard = (has) => { try { localStorage.setItem('pocketforge-game-section', 'All'); } catch { /* fine */ } state.tab = 'game'; if (upright()) showTab('game'); changed('inspector'); toCard('game', has); };
  searchHooks.toNodeCard = (id, has) => { state.selectedObjectId = id; state.tab = 'object'; state.eventsView = false; if (!has) setNodeSection('all'); if (upright()) showTab('node'); changed('all'); if (has) toCard(id, has); };
  searchHooks.selectUi = (owner, id) => { state.tool = 'ui'; state.tab = 'object'; state.uiSel = { owner, id }; if (owner !== 'room') state.selectedObjectId = owner; if (upright()) showTab('room'); changed('all'); };
  searchHooks.openRoom = (id) => { state.roomId = id; state.selectedInstanceId = null; changed('all'); };
  searchHooks.openBlockHelp = (id) => { const b = BLOCKS.find((x) => x.id === id); if (b) sheet(`🧩 ${b.label.replace(/\{(\w+)\}/g, '…')}`, h('div', null, h('p', null, blockHelp(id)?.help ?? ''), h('p', { class: 'hint tiny' }, `In the block picker: ${b.category}. Add it to an event with ＋ in an event.`))); };
  // 🎮 THE STAGE over the room (roomStage.ts): the tools, the nodes, the picked copy's toolbar and card
  /** The inspector at a card ("A|B": the first of them there is): a drawer sideways, the sheet pulled up upright. */
  const openPanel = (card?: string, opts?: { thisCopy?: boolean }) => {
    const o = selectedObject();
    if (opts?.thisCopy === true && o) state.thisCopyOf = o.id;
    if (opts?.thisCopy === false) state.thisCopyOf = null;
    state.tab = 'object';
    state.eventsView = false;
    // (🎮 Playable is in 🕹 Move's 🎮 Controls card now, as well as in 🧩 Name & look)
    if (card === 'Playable') card = 'Controls';
    // (the card's sub-tab open: 🎯 Collision → 🎯 Shape)
    if (card) setNodeSection(sectionOfCard(card));
    // (upright: the half sheet over the room, the copy still in sight -- or, with no copy picked, the 🔷 Node tab)
    if (upright()) { if (state.selectedInstanceId) { showTab('room'); setSheet('half'); } else showTab('node'); }
    else if (roomLayout()) {
      layout.classList.remove('assets-open'); layout.classList.add('drawer-open');
      const inst = editRoom().scene.find((i) => i.id === state.selectedInstanceId);
      drawerTitle.textContent = `${o?.name ?? 'Node'}${inst?.name ? ` · ${inst.name}` : ''}`;
    }
    changed('inspector');
    if (!card || !o) return;
    // (a setting that isn't a card of its own: 🎮 Playable, in Name & look)
    const want = card.split('|').find((c) => [...right.querySelectorAll('.card > .section-title')].some((t) => (t.textContent ?? '').includes(c)));
    toCard(state.thisCopyOf === o.id ? `${o.id}:copy` : o.id, want ?? card);
  };
  const stage = roomStage(sceneWrap, {
    scene,
    openPanel,
    openEvents: () => editorHooks.showEvents(),
    openNodes: () => { if (upright()) showTab('objects'); else if (roomLayout()) { layout.classList.remove('drawer-open'); layout.classList.add('assets-open'); } },
    openCamera: () => roomCameraSheet(editRoom()),
    addNode: () => addObject(),
    setTool: (t) => {
      // (a tool picked is a tool to use: 🤚 moving the view stops, or nothing it does would happen)
      state.viewPan = false;
      state.tool = t;
      if (t === 'ui') { state.tab = 'object'; changed('all'); return; }
      renderToolbar(); scene.draw(); stage.draw();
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
    moreTools: (anchor) => menu(anchor, [
      { label: '🎬 Show me what you mean: record what you do…', action: () => { void import('./recordLink').then((m) => m.toggleRecording()); } },
      { label: '⛰ Terrain: shape and paint the ground', action: () => { state.tool = 'terrain'; renderToolbar(); scene.draw(); stage.draw(); } },
      { label: '🖼 UI: text, bars, panels, pictures', action: () => { state.tool = 'ui'; state.tab = 'object'; changed('all'); } },
      { label: `🎬 Look round in 3D${is3dViewOpen() ? ' (on)' : ''}`, action: () => toggle3dView(sceneWrap, scene.pictures, renderToolbar) },
      '-',
      { label: `▦ Snap to the grid: ${state.snap ? 'on' : 'off'}`, action: () => { state.snap = !state.snap; renderToolbar(); stage.draw(); toast(state.snap ? '▦ Snap on' : '▦ Snap off', 1000); } },
      { label: '📱 Preview on a device…', action: () => { const pp = previewPicker(); sheet('📱 Preview on a device', h('div', { class: 'field' }, pp)); } },
    ]),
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
  // ⚡ the events, big: over everything held sideways or on a bigger screen (upright, the 🧩 Events tab is them)
  const syncEvents = () => layout.classList.toggle('events-full', state.eventsView && !upright());
  window.addEventListener('resize', syncEvents);
  onChange((what) => {
    syncEvents();
    // (the drawer's title: the node and the copy it shows now -- another copy picked while it's open)
    if (layout.classList.contains('drawer-open')) {
      const o = selectedObject(), inst = editRoom().scene.find((i) => i.id === state.selectedInstanceId);
      drawerTitle.textContent = state.tab === 'game' ? '⚙️ Game' : `${o?.name ?? 'Node'}${inst?.name && inst.objectId === o?.id ? ` · ${inst.name}` : ''}`;
    }
    if (what === 'all') scene.refreshImages();
    renderTop();
    if (what !== 'inspector') { renderLeft(); renderToolbar(); }
    stage.draw();
    // (🎮 Room layout: a node picked from the drawer of nodes -- the drawer goes, the room shows)
    if (what === 'selection' && layout.classList.contains('assets-open') && !state.selectedInstanceId) layout.classList.remove('assets-open');
    // (nothing picked: no drawer of its settings)
    if ((what === 'selection' || what === 'all') && !selectedObject()) layout.classList.remove('drawer-open');
    if (what === 'all' || what === 'inspector' || what === 'selection') renderInspector(right);
    if (scrollToCard) {
      const t = [...right.querySelectorAll<HTMLElement>('.section-title')].find((e) => (e.textContent ?? '').trim() === scrollToCard);
      scrollToCard = '';
      requestAnimationFrame(() => t?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    }
    {
      const o = selectedObject();
      const piece = state.tool === 'ui' ? uiSelected(state.project, editRoom(), state.uiSel)?.node : undefined;
      handleName.textContent = piece ? `🖼 ${piece.name}` : o ? `${o.sprite.shape === 'emoji' ? (o.sprite.emoji || '') + ' ' : ''}${o.name}` : 'Nothing selected';
      // (a piece of UI picked with the sheet down: up it comes, to show its settings)
      if (what === 'selection' && piece && sheetAt === 'peek') setSheet('half');
      // (on 🚪 Room the sheet is for what's picked in the room: nothing picked, no sheet)
      inspSheet.classList.toggle('none-picked', !piece && !state.selectedInstanceId);
      markTabs();
    }
    scene.draw();
  });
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
      sprite: { shape: 'emoji', emoji: emojis[p.objects.length % emojis.length], color: '#4da3ff', w: 40, h: 40 },
      events: [],
    };
    p.objects.push(obj);
    state.selectedObjectId = obj.id;
    state.tab = 'object';
    state.tool = 'place';
    changed('all');
    toast(`Made ${obj.name} — tap the scene to place it`);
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

  // ---------- menus ----------
  function fileMenu(anchor: HTMLElement) {
    menu(anchor, [
      { label: '🏠 Home — your games, lessons, templates', action: () => openHome() },
      { label: '🎓 Start a tutorial…', action: () => openAcademy() },
      { label: '📸 Snapshots… (go back to an earlier version)', action: () => openSnapshots() },
      { label: '📦 Packs from PocketForge (starter mechanics, more words; updates)…', action: () => { void import('./libraryLink').then((m) => m.openPacks()); } },
      { label: '🩺 Check my game (problems, with fixes)…', action: () => { void import('./checkerLink').then((m) => m.openGameCheck()); } },
      { label: '🤖 Playtest my game (played for you, offline)…', action: () => { void import('./checkerLink').then((m) => m.openGamePlaytest()); } },
      { label: '🤖 Forge AI (optional, your own key)…', action: () => { void import('../ai/aiPanel').then((m) => m.openForgeAi()); } },
      { label: '🎬 Show me what you mean (record a minute → a mechanic, command or workflow)', action: () => { void import('./recordLink').then((m) => m.toggleRecording()); } },
      { label: '🗂 Say it’s words (vocabulary packs)…', action: () => { void import('./sayPacks').then((m) => m.openSayPacks()); } },
      { label: '📚 My Library… (mechanics, Say it commands, workflows, packs)', action: () => { void import('./libraryLink').then((m) => m.openMyLibrary()); } },
      { label: '📄 New project', action: () => { if (confirm(`Start a new empty project? ${keepNote()}`)) { void autoSnapshot('before a new project'); void newBlank().then((ok) => { if (ok) homeHooks.gameBasics(); }); } } },
      { label: '⚡ Quick Create (a game from a few questions)…', action: () => { void import('../create/quickCreate').then((m) => m.openQuickCreate({ open: (p) => { if (!homeStatus().available && !confirm(`Make “${p.name}” in place of this game? ${keepNote()}`)) return; void autoSnapshot('before a new project'); void newGame(p).then((ok) => { if (ok) toast(`${p.name}: tap ▶ Play`, 1800); }); } })); } },
      { label: '📂 Open project (.zip)…', action: openProject },
      { label: '🧍 Live 3D models (any .glb, CCBS bodies)…', action: async () => { const m = await import('./liveModelPanel'); m.openModelPicker(null); } },
      { label: '🧍 Character Builder (opens over PocketForge)…', action: async () => { const m = await import('./builderLink'); m.openBuilder(); } },
      { label: '🧊 Import 3D model (.glb) → sprites…', action: importModel },
      { label: '🧍 Import sprite sheet (.zip, e.g. from CCBS)…', action: importSprite },
      { label: '💾 Save project (.zip)', action: async () => {
        // (models kept only on this device go inside the zip, so it opens anywhere; downloadable ones stay links)
        const { withModelsInside } = await import('../modelBytes');
        endPreview();
        try { saveProject(await withModelsInside(state.project, 'portable')); toast('Saved — check Files › Downloads 💾'); earn('game.exported', { id: currentGameId() ?? state.project.name }); }
        catch (err) { alert('Could not save:\n' + (err as Error).message); }
      } },
      '-',
      { label: '🎮 Export game… (web page, Windows .exe, Android .apk)', action: () => openExport() },
      { label: '📥 Download PocketForge.html (offline copy)', action: () => { if (downloadEditorHtml()) toast('Saved PocketForge.html — open it from Files anytime'); else toast('Works in the built app (not dev mode).'); } },
      '-',
      { label: '🐜 Load sample: Bug Catcher', action: () => { if (confirm(`Load the Bug Catcher sample? ${keepNote()}`)) void keepAndSet(bugCatcher()); } },
      { label: '🐜 Load sample: Ant Bag Battle (merge & defend)', action: () => { if (confirm(`Load the Ant Bag Battle sample? ${keepNote()}`)) void keepAndSet(antBag()); } },
      { label: '🧪 Load sample: Feature demos (sounds, alarms, paths, parents, tiles, camera, 3D, stories)', action: () => { if (confirm(`Load the feature demos? ${keepNote()}`)) void keepAndSet(featureDemos()); } },
      { label: '🧩 New from template… (tank, platformer, racer, tower defense, match-3, runner, twin-stick)', action: () => openTemplates() },
      { label: '🐜 Load sample: Ant Trail (wander, carry, states, 🎮 a playable queen, flocking guards, smooth random)', action: () => { if (confirm(`Load the Ant Trail sample? ${keepNote()}`)) void keepAndSet(antTrail()); } },
      { label: '🐜 Load sample: Ant Farm (3D ants walked by Bug motion, a queen raising workers)', action: () => { if (confirm(`Load the Ant Farm? ${keepNote()}`)) void keepAndSet(antFarm()); } },
    ]);
  }

  function viewMenu(anchor: HTMLElement) {
    menu(anchor, [
      { label: (state.showLeft ? '✓ ' : '　') + 'Nodes panel', action: () => { state.showLeft = !state.showLeft; changed('selection'); } },
      { label: (state.showRight ? '✓ ' : '　') + 'Inspector panel', action: () => { state.showRight = !state.showRight; changed('selection'); } },
      { label: '⛶ Scene only', action: () => { state.showLeft = false; state.showRight = false; changed('selection'); } },
      { label: '▤ Show everything', action: () => { state.showLeft = true; state.showRight = true; changed('selection'); } },
      '-',
      { label: (dockLayout === 'room' ? '✓ ' : '　') + '🎮 Room layout (the room big, panels slide in)', action: () => setDocks('room') },
      { label: (dockLayout === 'even' ? '✓ ' : '　') + '⚖️ Even layout', action: () => setDocks('even') },
      { label: (dockLayout === 'build' ? '✓ ' : '　') + '🔨 Build layout (big room)', action: () => setDocks('build') },
      { label: (dockLayout === 'code' ? '✓ ' : '　') + '🧩 Code layout (wide inspector)', action: () => setDocks('code') },
    ]);
  }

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
  function log(msg: string, kind: 'error' | 'info') {
    consoleEl.classList.add('has');
    consoleEl.prepend(h('div', { class: 'log ' + kind }, (kind === 'error' ? '⚠️ ' : 'ℹ️ ') + msg));
    while (consoleEl.childElementCount > 30) consoleEl.lastElementChild?.remove();
  }

  // ---------- play ----------
  function play(other?: Project) {
    // (one game at a time; and the ▶ button doesn't keep the keyboard's focus, so a Space or Enter later can't press it again)
    if (document.querySelector('.play-overlay')) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    // (an iPhone may have left the page scrolled or zoomed after its keyboard: the game would start a strip short)
    unshift();
    consoleEl.replaceChildren();
    consoleEl.classList.remove('has');
    const canvas = h('canvas', { class: 'play-canvas' });
    const errors = h('div', { class: 'play-errors' });
    // (the editor's 3D drawer, if it has one, is lent to the game: one canvas, and her preview's room is handed over)
    const studio = existingStudio();
    studio?.ccbsLend(PREVIEW_ID);
    const game = new Game(structuredClone(other ?? state.project), canvas, {
      live: studio,
      startRoom: other ? undefined : editRoom().id,
      onLog: (msg, kind) => {
        log(msg, kind);
        if (kind === 'error') { errors.textContent = '⚠️ ' + msg; errors.classList.add('show'); }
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
