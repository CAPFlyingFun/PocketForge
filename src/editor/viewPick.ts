// editor/viewPick.ts
// ------------------------------------------------------------
// 🎥 One camera-angle picker for every level of the view defaults (views.ts): the game's, a room's, a node's, a copy's.
// Its first choice is ALWAYS "as the one before" (↺: the game's for a room, the room's or the game's for a node, the
// node's for a copy) with what that is now, then the four angles; an angle that isn't one of them is shown as itself.
// ------------------------------------------------------------
import { h } from '../ui';
import { VIEW_ANGLES, viewName, type ViewAngle } from '../views';

/**
 * The picker. `own`: this level's own angle (undefined: it follows); `before`: what it follows, as it is now, and its
 * name ("the game", "its room"); `set(v)`: v an angle, or undefined to follow again.
 */
export function viewPick(own: number | undefined, before: ViewAngle & { name: string }, set: (v: number | undefined) => void, role = 'view-pick'): HTMLSelectElement {
  const angles = VIEW_ANGLES.slice();
  if (own !== undefined && !angles.some(([, v]) => v === own)) angles.push([`${Math.round(own)}°`, own]);
  return h('select', {
    'data-role': role,
    onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; set(v === 'inherit' ? undefined : Number(v)); },
  },
    h('option', { value: 'inherit', selected: own === undefined }, `↺ As ${before.name} (${viewName(before.angle)})`),
    angles.map(([label, v]) => h('option', { value: v, selected: own === v }, label)),
  ) as HTMLSelectElement;
}
