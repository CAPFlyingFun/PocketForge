// tutorial/ops.ts
// ------------------------------------------------------------
// 🎓 The small edits a tutorial's "Do it for me" makes, done the way the editor does them (the same project, the
// same selection, the same redraw and autosave), and the ways a step's check reads the project. Each edit leaves
// what is already there alone: a "Do it for me" after the maker did half of a step does only the other half. Each edit
// is a list of changes for the operations layer (ops/): the same checks and the same words as Say it and the assistant.
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef } from '../types';
import { applyOps, findNode, type EventRef, type LookPatch, type Made, type Op } from '../ops';
import { changed, editRoom, state } from '../editor/state';
import type { TutCtx } from './types';
import { playWatch } from './hooks';

/** Everything a step looks at, as it stands now. */
export function context(seen: Record<string, unknown>): TutCtx {
  const p = state.project;
  const obj = (name: string) => p.objects.find((o) => o.name.toLowerCase() === name.toLowerCase());
  const ev = (name: string, type: string, param?: string) => obj(name)?.events.find((e) => e.type === type && (param === undefined || (e.param ?? '').toLowerCase() === param.toLowerCase()));
  return {
    p, obj, ev,
    block: (name, type, blockId, param) => ev(name, type, param)?.actions.find((a) => a.block === blockId),
    placed: (name) => { const o = obj(name); return o ? editRoom().scene.filter((i) => i.objectId === o.id).length : 0; },
    game: playWatch.game,
    pressedPlay: playWatch.plays > Number(seen.__plays ?? playWatch.plays),
    seen,
  };
}

/** Select an object (its inspector shows it). */
export function select(o: ObjectDef | undefined) {
  if (!o || state.selectedObjectId === o.id) return;
  state.selectedObjectId = o.id;
  state.selectedInstanceId = null;
  state.openBlocks.clear();
  changed('selection');
}

/**
 * 🧾 The changes a step makes go through the operations layer (ops/), as every way of building does: checked, then
 * done all together. A tutorial's own step that asks for something impossible is a mistake in the tutorial -- said
 * loudly, so its tests catch it. (Not one undo step of its own: a Do it for me's few changes, made together, are
 * taken as one step by the editor's half-second pause, as they always were.)
 */
function doOps(ops: Op[]): Made[] {
  const res = applyOps(state.project, ops, { room: state.roomId });
  if (!res.ok) throw new Error(`Tutorial step: ${res.problem}`);
  return res.made;
}
/** The node a change made or named. */
function madeNode(made: Made[]): ObjectDef {
  const m = [...made].reverse().find((x) => x.kind === 'node');
  const o = m && m.kind === 'node' ? state.project.objects.find((x) => x.id === m.id) : undefined;
  if (!o) throw new Error('Tutorial step: no node was made');
  return o;
}
/** A node made if there's none -- or the one the maker made and hasn't named yet ("Object1"), given the name. */
const nodeOp = (name: string, look?: LookPatch): Op => ({ op: 'node.ensure', name, adoptUnnamed: true, ...(look ? { look } : {}) });

/**
 * An object by its name, made if there's none. A new object the maker made and hasn't named yet ("Object1") is
 * given the name rather than making another.
 */
export function ensureObject(name: string, emoji?: string, size?: number): ObjectDef {
  const look: LookPatch = {};
  if (emoji) { look.shape = 'emoji'; look.emoji = emoji; }
  if (size) { look.w = size; look.h = size; }
  const o = madeNode(doOps([nodeOp(name, Object.keys(look).length ? look : undefined)]));
  state.selectedObjectId = o.id;
  changed('all');
  return o;
}

/** An object's event, added if it has none of that kind (and setting). */
export function ensureEvent(name: string, type: string, param?: string): EventDef {
  const event: EventRef = param === undefined ? { type } : { type, param };
  const made = doOps([nodeOp(name), { op: 'event.ensure', node: { name }, event }]);
  const o = madeNode(made);
  const m = made.find((x) => x.kind === 'event');
  const ev = m && m.kind === 'event' ? o.events[m.index] : undefined;
  if (!ev) throw new Error('Tutorial step: no event was made');
  state.selectedObjectId = o.id;
  changed('all');
  select(o);
  changed('inspector');
  return ev;
}

/** A block in an object's event, added if it isn't there; `args` are set on it either way. */
export function ensureBlock(name: string, type: string, blockId: string, args: Record<string, string | number> = {}, param?: string, match?: string[]): Action {
  const event: EventRef = param === undefined ? { type } : { type, param };
  // (with `match`: the block whose boxes say these -- "Set dx" not "Set dy" -- or one not set up yet)
  const made = doOps([nodeOp(name), { op: 'block.add', node: { name }, event, block: blockId, args, ensure: match ? { match } : {} }]);
  const o = madeNode(made);
  const m = [...made].reverse().find((x) => x.kind === 'block');
  const a = m && m.kind === 'block' ? o.events[m.event]?.actions[m.index] : undefined;
  if (!a) throw new Error('Tutorial step: no block was made');
  state.selectedObjectId = o.id;
  changed('all');
  select(o);
  changed('inspector');
  return a;
}

/** Place copies of an object in the room until there are `n`, at these spots (or spread out). */
export function ensurePlaced(name: string, n: number, spots: [number, number][] = []) {
  const made = doOps([nodeOp(name), { op: 'copy.ensure', node: { name }, count: n, ...(spots.length ? { at: spots } : {}) }]);
  state.selectedObjectId = madeNode(made).id;
  changed('all');
}

/** Two block settings the same (5 and "5" alike; spaces ignored). */
export function same(a: unknown, b: unknown) { return String(a ?? '').replace(/\s+/g, '') === String(b ?? '').replace(/\s+/g, ''); }

/** A block's setting, as text. */
export const arg = (a: Action | undefined, key: string) => String(a?.args[key] ?? '');

/** ⧉ A copy of an object, under a new name (its events and look with it), as ⧉ Copy makes one. */
export function ensureCopy(from: string, name: string): ObjectDef {
  const p = state.project;
  const named = findNode(p, { name });
  // (a copy the maker made with ⧉ Copy and hasn't named yet -- "ShipCopy" -- is given the name)
  const unnamed = !named && p.objects.find((x) => x.name === `${from}Copy`);
  const ops: Op[] = named
    ? (named.name !== name ? [{ op: 'node.rename', node: { id: named.id }, to: name }] : [])
    : unnamed
      ? [{ op: 'node.rename', node: { id: unnamed.id }, to: name }]
      : [...(p.objects.some((x) => x.name === from) ? [] : [nodeOp(from)]), { op: 'node.copy', from: { name: from }, name }];
  if (ops.length) doOps(ops);
  const o = findNode(state.project, { name })!;
  state.selectedObjectId = o.id;
  changed('all');
  return o;
}
