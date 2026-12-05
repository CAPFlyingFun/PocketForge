// editor/codeBackup.ts
// ------------------------------------------------------------
// ↔ Blocks <-> Code without losing anything. Turning an event into code keeps its blocks beside it, with the exact code
// they made. "Back to blocks" gives them back when the code is still that code; if it was edited, it says so first and
// only then drops the edits. The game only ever runs ev.actions: the backup never runs (logic is not run twice).
// ------------------------------------------------------------
import { eventToCode } from '../blocks';
import type { EventDef } from '../types';

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
export const isOnlyCode = (ev: EventDef) => ev.actions.length === 1 && ev.actions[0].block === 'code';

export function turnIntoCode(ev: EventDef): void {
  const code = ev.actions.length ? eventToCode(ev) + '\n' : '';
  if (ev.actions.length && !isOnlyCode(ev)) ev.blocksBackup = { actions: clone(ev.actions), code };
  ev.actions = [{ block: 'code', args: { code } }];
}
export const canGoBack = (ev: EventDef) => isOnlyCode(ev) && !!ev.blocksBackup;
export const codeEdited = (ev: EventDef) => canGoBack(ev) && String(ev.actions[0].args.code ?? '') !== ev.blocksBackup!.code;
export function backToBlocks(ev: EventDef): void {
  if (!ev.blocksBackup) return;
  ev.actions = clone(ev.blocksBackup.actions); delete ev.blocksBackup;
}
