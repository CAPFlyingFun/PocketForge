// tutorial/ops.ts
// ------------------------------------------------------------
// 🎓 The small edits a tutorial's "Do it for me" makes, done the way the editor does them (the same project, the
// same selection, the same redraw and autosave), and the ways a step's check reads the project. Each edit leaves
// what is already there alone: a "Do it for me" after the maker did half of a step does only the other half.
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef } from '../types';
import { BLOCK_MAP, defaultArgs } from '../blocks';
import { changed, editRoom, state } from '../editor/state';
import { uid } from '../sample';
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
 * An object by its name, made if there's none. A new object the maker made and hasn't named yet ("Object1") is
 * given the name rather than making another.
 */
export function ensureObject(name: string, emoji?: string, size?: number): ObjectDef {
  const p = state.project;
  let o = p.objects.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (!o) {
    o = p.objects.find((x) => /^Object\d+$/.test(x.name));
    if (o) o.name = name;
  }
  if (!o) {
    o = { id: uid(), name, sprite: { shape: 'emoji', emoji: emoji ?? '⭐', color: '#4da3ff', w: size ?? 40, h: size ?? 40 }, events: [] };
    p.objects.push(o);
  }
  if (emoji) { o.sprite.shape = 'emoji'; o.sprite.emoji = emoji; }
  if (size) { o.sprite.w = size; o.sprite.h = size; }
  state.selectedObjectId = o.id;
  changed('all');
  return o;
}

/** An object's event, added if it has none of that kind (and setting). */
export function ensureEvent(name: string, type: string, param?: string): EventDef {
  const o = ensureObject(name);
  let ev = o.events.find((e) => e.type === type && (param === undefined || (e.param ?? '') === param));
  if (!ev) {
    // (an event of that kind with another setting -- "When touching (pick)" -- is set rather than adding a second)
    ev = o.events.find((e) => e.type === type && param !== undefined && !e.actions.length);
    if (ev) ev.param = param;
  }
  if (!ev) {
    ev = { type, actions: [] };
    if (param !== undefined) ev.param = param;
    o.events.push(ev);
  }
  select(o);
  changed('inspector');
  return ev;
}

/** A block in an object's event, added if it isn't there; `args` are set on it either way. */
export function ensureBlock(name: string, type: string, blockId: string, args: Record<string, string | number> = {}, param?: string, match?: string[]): Action {
  const ev = ensureEvent(name, type, param);
  // (with `match`: the block whose boxes say these -- "Set dx" not "Set dy" -- or one not set up yet)
  const defaults = BLOCK_MAP[blockId] ? defaultArgs(BLOCK_MAP[blockId], '') : {};
  let a = match
    ? ev.actions.find((x) => x.block === blockId && match.every((k) => same(x.args[k], args[k])))
      ?? ev.actions.find((x) => x.block === blockId && match.every((k) => same(x.args[k], defaults[k])))
    : ev.actions.find((x) => x.block === blockId);
  if (!a) {
    const other = state.project.objects.find((o) => o.name !== name)?.name ?? name;
    a = { block: blockId, args: defaultArgs(BLOCK_MAP[blockId], other) };
    ev.actions.push(a);
  }
  Object.assign(a.args, args);
  changed('inspector');
  return a;
}

/** Place copies of an object in the room until there are `n`, at these spots (or spread out). */
export function ensurePlaced(name: string, n: number, spots: [number, number][] = []) {
  const o = ensureObject(name);
  const room = editRoom();
  let have = room.scene.filter((i) => i.objectId === o.id).length;
  let k = 0;
  while (have < n) {
    const [x, y] = spots[k] ?? [100 + ((k * 170) % 600), 60 + ((k * 110) % 260)];
    room.scene.push({ id: uid(), objectId: o.id, x: x - o.sprite.w / 2, y: y - o.sprite.h / 2 });
    have++; k++;
  }
  changed('all');
}

/** Two block settings the same (5 and "5" alike; spaces ignored). */
export function same(a: unknown, b: unknown) { return String(a ?? '').replace(/\s+/g, '') === String(b ?? '').replace(/\s+/g, ''); }

/** A block's setting, as text. */
export const arg = (a: Action | undefined, key: string) => String(a?.args[key] ?? '');

/** ⧉ A copy of an object, under a new name (its events and look with it), as ⧉ Copy makes one. */
export function ensureCopy(from: string, name: string): ObjectDef {
  const p = state.project;
  let o = p.objects.find((x) => x.name.toLowerCase() === name.toLowerCase()) ?? p.objects.find((x) => x.name === `${from}Copy`);
  if (o) { o.name = name; }
  else {
    const src = p.objects.find((x) => x.name === from) ?? ensureObject(from);
    o = structuredClone(src);
    o.id = uid();
    o.name = name;
    p.objects.push(o);
  }
  state.selectedObjectId = o.id;
  changed('all');
  return o;
}
