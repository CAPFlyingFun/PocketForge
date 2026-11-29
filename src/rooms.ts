// rooms.ts
// ------------------------------------------------------------
// 🚪 ROOMS (levels): a game is a list of rooms, each with its own placed
// objects. The game starts in the first one; blocks go to another.
// An older project had one scene: it becomes "Room 1".
// ------------------------------------------------------------
import type { Instance, Project, Room } from './types';

/** The project's rooms (an older project's one scene moved into Room 1 the first time it's asked). */
export function roomsOf(p: Project): Room[] {
  if (!p.rooms || !p.rooms.length) {
    p.rooms = [{ id: 'room-1', name: 'Room 1', scene: p.scene ?? [] }];
  }
  if (p.scene) delete p.scene;
  return p.rooms;
}

/** A room by its id or name (names match whatever their case), or null. */
export function findRoom(p: Project, idOrName: string): Room | null {
  const rooms = roomsOf(p);
  const k = String(idOrName ?? '').trim().toLowerCase();
  return rooms.find((r) => r.id === idOrName) ?? rooms.find((r) => r.name.trim().toLowerCase() === k) ?? null;
}

/** Every placed copy in every room (for counting and renaming). */
export function allPlaced(p: Project): Instance[] {
  return roomsOf(p).flatMap((r) => r.scene);
}

/** A name not used by another room yet: "Room 2", "Room 3"... */
export function newRoomName(p: Project, base = 'Room'): string {
  const rooms = roomsOf(p);
  for (let n = rooms.length + 1; ; n++) if (!rooms.some((r) => r.name === `${base} ${n}`)) return `${base} ${n}`;
}
