// copies.ts
// ------------------------------------------------------------
// 🔹 THIS COPY vs 🔷 EVERY COPY: a copy placed in a room is its node, but it can have settings of its own -- its own
// colour, emoji, size, turn, mirror, layer, starting hidden, and its own starting values for the node's variables.
// Whatever it hasn't got of its own is its node's, so changing the node changes every copy that hasn't its own,
// and ↺ gives a setting back to the node. (Like a Godot scene's instance, or GameMaker's variables set in the room.)
// Used by the editor (the inspector and the room) and by the game, which makes each copy with them.
// ------------------------------------------------------------
import type { CopyOwn, Instance, ObjectDef, VarDef } from './types';

/** A copy's own settings, by the words people use for them (for "Ship2 has its own colour, hp"). */
export const OWN_NAMES: Record<Exclude<keyof CopyOwn, 'vars'>, string> = {
  color: 'colour', emoji: 'emoji', angle: 'turn', flipX: 'mirror', layer: 'layer', hidden: 'hidden', view: 'camera angle',
};

/** What a copy has of its own, in words: its look and size, then its variables' names. */
export function ownList(inst: Instance, obj?: ObjectDef): string[] {
  const out: string[] = [];
  const o = inst.own ?? {};
  if ((inst.sx ?? 1) !== 1 || (inst.sy ?? 1) !== 1) out.push('size');
  for (const k of Object.keys(OWN_NAMES) as (keyof typeof OWN_NAMES)[]) if (o[k] !== undefined) out.push(OWN_NAMES[k]);
  // (only the node's own variables count: one it no longer has is left alone)
  for (const name of Object.keys(o.vars ?? {})) if (!obj || obj.vars?.some((v) => v.name === name)) out.push(name);
  return out;
}

/** Has it anything of its own (its place aside)? */
export const hasOwn = (inst: Instance, obj?: ObjectDef) => ownList(inst, obj).length > 0;

/** Tidy: an own setting that's gone (its last one taken off) leaves no empty box behind in the project. */
export function tidyOwn(inst: Instance) {
  const o = inst.own;
  if (!o) return;
  if (o.vars && !Object.keys(o.vars).length) delete o.vars;
  for (const k of Object.keys(o) as (keyof CopyOwn)[]) if (o[k] === undefined) delete o[k];
  if (!Object.keys(o).length) delete inst.own;
}

/** ↺ Give one of its own settings back to its node ('size' and a variable's name too). */
export function resetOwn(inst: Instance, what: keyof CopyOwn | 'size' | { variable: string }) {
  if (what === 'size') { delete inst.sx; delete inst.sy; return; }
  if (typeof what === 'object') { if (inst.own?.vars) delete inst.own.vars[what.variable]; }
  else if (inst.own) delete inst.own[what];
  tidyOwn(inst);
}

/** ↺ All of it back to its node (it keeps its place, its pin and its ID). */
export function resetAllOwn(inst: Instance) { delete inst.own; delete inst.sx; delete inst.sy; }

/** Set one of its own settings (undefined: back to the node's). */
export function setOwn<K extends Exclude<keyof CopyOwn, 'vars'>>(inst: Instance, key: K, value: CopyOwn[K] | undefined) {
  if (value === undefined) { resetOwn(inst, key); return; }
  (inst.own ??= {})[key] = value;
}

/** Set its own starting value for one of its node's variables (undefined: back to the node's). */
export function setOwnVar(inst: Instance, name: string, value: VarDef['value'] | undefined) {
  if (value === undefined) { resetOwn(inst, { variable: name }); return; }
  ((inst.own ??= {}).vars ??= {})[name] = value;
}

/** A node's variable renamed: its copies' own values keep up with it. */
export function renameOwnVar(copies: Instance[], from: string, to: string) {
  if (!from || from === to) return;
  for (const c of copies) {
    const v = c.own?.vars;
    if (v && from in v) { v[to] = v[from]; delete v[from]; }
  }
}

/**
 * How a copy looks in the room editor: its node's look with its own colour, emoji, turn, mirror and layer over it.
 * (The game makes the same of it: Game.addPlaced.)
 */
export function lookOf(inst: Instance, obj: ObjectDef) {
  const o = inst.own ?? {};
  return {
    color: o.color ?? obj.sprite.color,
    emoji: o.emoji ?? obj.sprite.emoji ?? '',
    angle: o.angle ?? 0,
    flipX: !!o.flipX,
    layer: o.layer ?? obj.layer ?? 0,
    hidden: !!o.hidden,
  };
}

/** The copies of a node in some rooms' scenes. */
export function copiesOf(rooms: { scene: Instance[] }[], objId: string): Instance[] {
  return rooms.flatMap((r) => r.scene.filter((i) => i.objectId === objId));
}

/** A value copied out of the project (a list is its own list, not the project's). */
export const cloneValue = (v: VarDef['value']): VarDef['value'] => (Array.isArray(v) ? v.slice() : v);
