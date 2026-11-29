// editor/state.ts
// ------------------------------------------------------------
// The editor's shared "memory": the open project + what's selected.
// Any part of the editor can read `state` and call `changed()` after
// editing, which autosaves and redraws whatever needs it.
// ------------------------------------------------------------
import type { Project, Room } from '../types';
import { roomsOf } from '../rooms';
import { bugCatcher } from '../sample';
import { toast } from '../ui';

export type Tool = 'move' | 'place' | 'scale';
export type InspectorTab = 'object' | 'code' | 'game';

export const state = {
  project: bugCatcher() as Project,
  selectedObjectId: null as string | null,
  selectedInstanceId: null as string | null,
  tool: 'move' as Tool,
  /** ⤢ Scale: width and height together (keeps its shape) or each on its own. */
  scaleLinked: true,
  snap: true,
  tab: 'object' as InspectorTab,
  showLeft: true,
  showRight: true,
  /** 🚪 The room shown in the scene (its id; the first room when not found). */
  roomId: '' as string,
  /** Which blocks are opened up for editing (by "objectId:eventIndex:actionIndex"). */
  openBlocks: new Set<string>(),
};

/** The room being edited (the first, if the one chosen is gone). */
export function editRoom(): Room {
  const rooms = roomsOf(state.project);
  return rooms.find((r) => r.id === state.roomId) ?? rooms[0];
}

const AUTOSAVE_KEY = 'pocketforge.autosave.v1';

type Listener = (what: ChangeKind) => void;
/** What changed, so only the needed panels redraw. */
export type ChangeKind = 'all' | 'objects' | 'scene' | 'inspector' | 'selection';
const listeners: Listener[] = [];

export function onChange(fn: Listener) { listeners.push(fn); }

let saveTimer = 0;
/** Call after changing anything. Redraws and autosaves (half a second later). */
export function changed(what: ChangeKind = 'all') {
  listeners.forEach((fn) => fn(what));
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(autosave, 500);
}

/** Quick backup in the browser. (Your real save is File › Save Project .zip!) */
let warnedFull = false;
function autosave() {
  try {
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(state.project));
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

/** Swap in a different project (New / Open / Sample). */
export function setProject(p: Project) {
  state.project = p;
  roomsOf(p);
  state.roomId = p.rooms?.[0]?.id ?? '';
  state.selectedObjectId = p.objects[0]?.id ?? null;
  state.selectedInstanceId = null;
  state.openBlocks.clear();
  changed('all');
}

export const selectedObject = () => state.project.objects.find((o) => o.id === state.selectedObjectId) ?? null;
