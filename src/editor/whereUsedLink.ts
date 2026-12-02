// editor/whereUsedLink.ts
// ------------------------------------------------------------
// 🔎 WHERE USED, wired in: any node, sound, room, variable, item, table, story, shape, behaviour or mechanic asked
// "where is this used?" (whereUsed/), each place a tap away -- taken there the same way the checker takes you to an
// issue (checkerLink.ts goTo), and the places the checker doesn't know (a copy, UI, an item's card) routed here.
// ------------------------------------------------------------
import type { UsePlace, UsedKind, UsedRef } from '../whereUsed';
import { openWhereUsed } from '../whereUsed/whereUsedSheet';
import { goTo as goToIssue } from './checkerLink';
import { changed, state } from './state';
import { editorHooks, isUpright } from '../tutorial/hooks';

/** The asset tree's kinds (editor.ts drawTree's keys) as what can be looked up. */
export const TREE_USED: Record<string, UsedKind> = {
  objects: 'node', rooms: 'room', sounds: 'sound', images: 'asset', items: 'item', currencies: 'currency', tables: 'table', shapes: 'shape', stories: 'story',
};

/** 📍 A place shown. */
function goTo(w: UsePlace) {
  if (w.copy && w.room) {
    state.roomId = w.room; state.selectedInstanceId = w.copy;
    const inst = state.project.rooms?.find((r) => r.id === w.room)?.scene.find((i) => i.id === w.copy);
    if (inst) state.selectedObjectId = inst.objectId;
    if (isUpright()) editorHooks.showTab('room');
    changed('all');
    return;
  }
  if (w.mechanic && w.node) { goToIssue({ node: w.node }); return; }
  if (w.item || w.recipe || w.table || w.story || w.spot === 'settings') { goToIssue({ rules: 'game' }); return; }
  goToIssue({ node: w.node, room: w.room, event: w.event, block: w.block, behaviour: w.behaviour, rules: w.rules });
}

/** 🔎 Where a thing is used. */
export function openUsed(ref: UsedRef) {
  openWhereUsed(ref, { project: () => state.project, goTo });
}
