// views.ts
// ------------------------------------------------------------
// 🎥 VIEW DEFAULTS: the camera angle a live 3D model is seen from, as ONE setting inherited game → room → node →
// copy, each over the one before and ↺ back to it (roadmap stage 6: "One inherited setting, project to room to node to
// copy, with reset to inherited"). The game's 3D view (ProjectSettings.view3d) is the first; a room may have its own
// (Room.viewAngle); a node either has its own (ModelLook.elevation) or follows (ModelLook.inheritView); a placed copy
// may have its own (CopyOwn.view). The runtime draws each copy from its angle (its box stays its node's: the model is
// fitted inside it); the editor says where each one comes from.
// Pure: used by the runtime and the editor alike.
// ------------------------------------------------------------
import type { Instance, ModelLook, ObjectDef, Project, Room } from './types';

/** The angles offered, as the editor names them. */
export const VIEW_ANGLES: [string, number][] = [['Side', 0], ['Three-quarter (¾)', 30], ['High angle', 55], ['Top-down', 90]];

/** Where a copy's angle comes from. */
export type ViewFrom = 'game' | 'room' | 'node' | 'copy';
export interface ViewAngle { angle: number; from: ViewFrom }

const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
/** An angle kept between side-on and straight down. */
export const clampView = (n: number) => Math.max(0, Math.min(90, n));

/** An angle in words: its name when it's one of the four, else "40°". */
export function viewName(angle: number): string {
  return VIEW_ANGLES.find(([, v]) => v === angle)?.[0] ?? `${Math.round(angle)}°`;
}

/** 🎮 The game's angle. */
export function gameView(p: Project): ViewAngle {
  return { angle: clampView(ok(p.settings.view3d) ? p.settings.view3d : 0), from: 'game' };
}
/** 🚪 A room's: its own, or the game's. */
export function roomView(p: Project, room: Room | undefined): ViewAngle {
  return room && ok(room.viewAngle) ? { angle: clampView(room.viewAngle), from: 'room' } : gameView(p);
}
/** 🔷 A node's in a room: its own, or (following) its room's. */
export function nodeView(p: Project, room: Room | undefined, look: ModelLook | undefined): ViewAngle {
  if (!look) return roomView(p, room);
  return look.inheritView ? roomView(p, room) : { angle: clampView(ok(look.elevation) ? look.elevation : 0), from: 'node' };
}
/** 🔹 A placed copy's: its own, or its node's. */
export function copyView(p: Project, room: Room | undefined, obj: ObjectDef, inst: Pick<Instance, 'own'> | undefined): ViewAngle {
  const own = inst?.own?.view;
  return ok(own) ? { angle: clampView(own), from: 'copy' } : nodeView(p, room, obj.sprite.model);
}

/** Where an angle comes from, in words ("as the game", "the room's own"…), for the editor. */
export function fromWords(v: ViewAngle): string {
  return v.from === 'game' ? 'the game’s' : v.from === 'room' ? 'its room’s' : v.from === 'node' ? 'its node’s own' : 'this copy’s own';
}
