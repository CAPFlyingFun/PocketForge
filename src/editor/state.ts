// editor/state.ts
// ------------------------------------------------------------
// The editor's shared "memory": the open project + what's selected.
// Any part of the editor can read `state` and call `changed()` after
// editing, which autosaves and redraws whatever needs it.
// ------------------------------------------------------------
import type { Instance, Project, Room } from '../types';
import { roomsOf } from '../rooms';
import { bugCatcher } from '../sample';
import { toast } from '../ui';
import { historyMove, historyReset, historyTake } from './history';
import { ensureIds } from '../names';
import { NEWER_TEXT, upgradeProject } from '../projectFormat';

export type Tool = 'move' | 'place' | 'scale' | 'tiles' | 'path' | 'terrain' | 'ui';
export type InspectorTab = 'object' | 'code' | 'game';

export const state = {
  project: bugCatcher() as Project,
  selectedObjectId: null as string | null,
  selectedInstanceId: null as string | null,
  /** ☑ Copies picked together in the room (a long press adds or takes one): moved, copied, locked or deleted together.
   *  selectedInstanceId is the one the panels show. */
  selectedIds: [] as string[],
  /** ⚡ The selected node's events shown big, on their own (inspector.ts renderEventsView). */
  eventsView: false,
  /** 🤚 The view's pan mode: a finger anywhere moves the view of the room, nothing in it (the room's 🤚). */
  viewPan: false,
  /** 🔹 The node whose copies the inspector changes one at a time (This copy); otherwise its changes go to every copy. */
  thisCopyOf: null as string | null,
  tool: 'move' as Tool,
  /** ＋ Place keeps going (many copies) when on; off (the default) it places ONE and goes back to 👆 Select with it picked. */
  placeMany: false,
  /** ⤢ Scale: width and height together (keeps its shape) or each on its own. */
  scaleLinked: true,
  /** 🧱 The tile painted with the Tiles tool ('' rubs out). */
  /** 📱 Previewing on another screen: the game's own size kept here while the device's is tried (never saved). */
  preview: null as null | { name: string; w: number; h: number },
  tileBrush: '' as string,
  /** ▦ How the Tiles tool lays them: one at a time, a box, an oval, a polygon (tap its corners), or a fill. */
  tileShape: 'paint' as 'paint' | 'box' | 'circle' | 'polygon' | 'fill',
  /** (the polygon's corners so far, in room pixels) */
  polyPts: [] as { x: number; y: number }[],
  /** ⛰ The Terrain tool's brush: what it does, the ground it paints, how big and how strong. */
  terrainBrush: 'raise' as 'raise' | 'lower' | 'flatten' | 'smooth' | 'paint',
  terrainGround: 'grass' as string,
  terrainSize: 60,
  terrainStrength: 4,
  /** 🛤 The path being drawn with the Path tool (its id). */
  pathId: '' as string,
  snap: true,
  /** 🫰 Turn snap: degrees one turn step / the turn handle rounds to (0 = off: any whole degree; 1, 5, 10, 15, 30, 90). Kept on the device. */
  turnSnap: ((): number => { try { const v = Number(localStorage.getItem('pocketforge-turn-snap')); return [0, 1, 5, 10, 15, 30, 90].includes(v) && localStorage.getItem('pocketforge-turn-snap') !== null ? v : 15; } catch { return 15; } })(),
  tab: 'object' as InspectorTab,
  showLeft: true,
  showRight: true,
  /** 🚪 The room shown in the scene (its id; the first room when not found). */
  roomId: '' as string,
  /** 🖼 The UI tool: the piece selected (its owner: 'room' or an object's id), where ＋ puts a new one, the notch shown. */
  uiSel: null as { owner: string; id: string } | null,
  /** 🎥 The 3D camera picked in the room being edited (its id: the room's 🎥 Cameras), its settings in the inspector. */
  cam3dSel: null as string | null,
  uiAddTo: 'screen' as 'screen' | 'room' | 'follow',
  uiSafe: false,
  /** 📱 The UI previewed held the other way (sideways for an upright game): moving a piece then sets its place for that way. */
  uiTurned: false,
  /** 🗂 The page previewed ('' every page's pieces). */
  uiPage: '' as string,
  /** ⭐ The UI template being edited (its id), drawn in the middle of the screen. */
  uiTpl: null as string | null,
  /** Which blocks are opened up for editing (by "objectId:eventIndex:actionIndex"). */
  openBlocks: new Set<string>(),
  /**
   * 👻 A GHOST PREVIEW (editor/opsRun.ts): the project as changes being looked at would leave it, drawn in the room in
   * place of the real one -- what's new marked, what would go shown crossed out -- until they're applied or not. The
   * room can't be edited meanwhile.
   */
  ghost: null as null | { project: Project; fresh: Set<string>; gone: Instance[]; changed: Set<string> },
};

/** The room being edited (the first, if the one chosen is gone). */
export function editRoom(): Room {
  const rooms = roomsOf(state.project);
  return rooms.find((r) => r.id === state.roomId) ?? rooms[0];
}

const AUTOSAVE_KEY = 'pocketforge.autosave.v1';

type Listener = (what: ChangeKind) => void;
/** What changed, so only the needed panels redraw. */
/** ('picture': a live model's picture taken again by itself -- drawn and saved, but not a change to undo.) */
export type ChangeKind = 'all' | 'objects' | 'scene' | 'inspector' | 'selection' | 'picture';
const listeners: Listener[] = [];

export function onChange(fn: Listener) { listeners.push(fn); }

let saveTimer = 0;
/** Call after changing anything. Redraws and autosaves (half a second later). */
export function changed(what: ChangeKind = 'all') {
  // 🏷️ every placed copy has an ID (Ship1…): a new one gets one, a pasted one a new one (names.ts)
  if (what === 'all' || what === 'scene' || what === 'objects') ensureIds(state.project);
  listeners.forEach((fn) => fn(what));
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(autosave, 500);
  // ↶ a change to undo: taken once the editing pauses half a second
  if (what !== 'selection' && what !== 'picture') { clearTimeout(historyTimer); historyTimer = window.setTimeout(take, 500); }
}
let historyTimer = 0;
function take() { historyTimer = 0; historyTake(state.project); }
/**
 * ↶ ONE undo step for changes made together (the operations layer, opsRun.ts): `beforeChanges()` takes what was still
 * waiting its half second as a step of its own, and `takeChanges()` takes the changes at once as one step (not half a
 * second later, mixed with whatever is done next).
 */
export function beforeChanges() { if (historyTimer) { clearTimeout(historyTimer); take(); } }
export function takeChanges() { clearTimeout(historyTimer); take(); }

/** The quick backup written now, not half a second from now (before the page is opened afresh). */
export function saveNow() { if (saveTimer) { clearTimeout(saveTimer); autosave(); } }

/** Quick backup in the browser. (Your real save is File › Save Project .zip!) */
let warnedFull = false;
function autosave() {
  saveTimer = 0;
  try {
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(withoutPreview(state.project)));
    // 🏠 when it was written: as the editor starts, Your games (home/library.ts startup) tells whether this backup or
    // the copy kept there is newer -- a game too big for this backup comes back from there
    try { localStorage.setItem(AUTOSAVE_KEY + '.at', String(Date.now())); } catch { /* (the backup itself is in) */ }
    warnedFull = false;
  } catch {
    // Browser backup is small (about 5 MB) — big 3D models won't fit. Warn once.
    if (!warnedFull) { warnedFull = true; toast('Project too big for quick backup — use File › Save project 💾', 4000); }
  }
}

export function loadAutosave(): Project | null {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return p && p.format === 'pocketforge' ? p : null;
  } catch { return null; }
}

/** ☑ The copies picked in the room: the ones picked together, if the one the panels show is among them, or that one. */
export function pickedIds(): string[] {
  const one = state.selectedInstanceId;
  if (!one) return [];
  return state.selectedIds.includes(one) ? state.selectedIds : [one];
}

/** Swap in a different project (New / Open / Sample). An older one is brought up to date first (projectFormat.ts). */
export function setProject(p: Project) {
  const up = upgradeProject(p);
  if (up.newer) toast(NEWER_TEXT, 5000);
  state.preview = null;
  state.project = p;
  roomsOf(p);
  state.roomId = p.rooms?.[0]?.id ?? '';
  state.selectedObjectId = p.objects[0]?.id ?? null;
  state.selectedInstanceId = null;
  state.thisCopyOf = null;
  state.openBlocks.clear();
  historyReset(p);
  changed('all');
  // (what isn't part of the editor's own drawing hears of it too: the 🧭 Forge Assistant's conversation is per game)
  try { window.dispatchEvent(new Event('pocketforge:project')); } catch { /* no window in tests */ }
}

/** ↶ / ↷ One change back or forward (what's selected stays selected where it still is). */
export function undoRedo(by: -1 | 1): boolean {
  // (a change still waiting its half second is taken first, so it can be undone too)
  if (historyTimer) { clearTimeout(historyTimer); take(); }
  const p = historyMove(by, state.project);
  if (!p) return false;
  state.project = p;
  roomsOf(p);
  if (!p.rooms?.some((r) => r.id === state.roomId)) state.roomId = p.rooms?.[0]?.id ?? '';
  if (!p.objects.some((o) => o.id === state.selectedObjectId)) state.selectedObjectId = p.objects[0]?.id ?? null;
  if (!roomsOf(p).some((r) => r.scene.some((i) => i.id === state.selectedInstanceId))) state.selectedInstanceId = null;
  changed('all');
  return true;
}

export const selectedObject = () => state.project.objects.find((o) => o.id === state.selectedObjectId) ?? null;

/** 📱 The project as it is to be kept: its own screen size, not a device being previewed. */
export function withoutPreview(p: Project): Project {
  const pv = state.preview;
  return pv && p === state.project ? { ...p, settings: { ...p.settings, width: pv.w, height: pv.h } } : p;
}
/** 📱 Try the game on another screen (its own size kept, and put back by endPreview). */
export function startPreview(name: string, w: number, h: number) {
  const st = state.project.settings;
  if (!state.preview) state.preview = { name, w: st.width, h: st.height };
  else state.preview.name = name;
  st.width = w; st.height = h;
  changed('all');
}
export function endPreview() {
  const pv = state.preview;
  if (!pv) return;
  state.preview = null;
  state.project.settings.width = pv.w; state.project.settings.height = pv.h;
  changed('all');
}
