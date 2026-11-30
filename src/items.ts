// items.ts
// ------------------------------------------------------------
// 🎒 ITEM TYPES, ⚗️ RECIPES AND 💰 CURRENCIES -- the logic, apart from the
// game (so it can be tested alone, and used by the editor's "Try it").
//
// An item in a list (or on a copy, `item` variable) is just its NAME; its
// type says the rest (icon, shape, stats, what it merges into, its price).
//   MERGE: two of the same item that has a `next` make that next item; or a
//          recipe marked merge, of exactly two inputs (either order).
//   CRAFT: a recipe's inputs taken from a list (by name, or "#tag": any item
//          with the tag), its output put in.
// ------------------------------------------------------------

import type { ItemType, Project, Recipe } from './types';

/** An item type by its name (or null). */
export function itemOf(p: Project, name: unknown): ItemType | null {
  const n = String(name ?? '');
  return (p.items ?? []).find((i) => i.name === n) ?? null;
}
/** Does an item match a recipe's input: the same name, or "#tag" and the item has the tag? */
export function matches(p: Project, input: string, item: unknown): boolean {
  const name = String(item ?? '');
  if (input.startsWith('#')) return !!itemOf(p, name)?.tags?.includes(input.slice(1));
  return input === name;
}
/** What two items merge into ('' if they don't): two of an item with a `next`, or a merge recipe of the two. */
export function mergeOf(p: Project, a: unknown, b: unknown): string {
  const A = String(a ?? ''), B = String(b ?? '');
  if (!A || !B) return '';
  if (A === B) { const t = itemOf(p, A); if (t?.next) return t.next; }
  for (const r of p.recipes ?? []) {
    if (!r.merge) continue;
    const ins = r.inputs.flatMap((i) => Array(Math.max(1, i.count)).fill(i.item) as string[]);
    if (ins.length !== 2) continue;
    if ((matches(p, ins[0], A) && matches(p, ins[1], B)) || (matches(p, ins[0], B) && matches(p, ins[1], A))) return r.output;
  }
  return '';
}
/** The places in a list a recipe would take its inputs from (or null if the list hasn't got them all). */
function takeFrom(p: Project, r: Recipe, list: unknown[]): number[] | null {
  const used = new Set<number>();
  for (const inp of r.inputs) {
    for (let k = 0; k < Math.max(1, inp.count); k++) {
      const at = list.findIndex((x, i) => !used.has(i) && matches(p, inp.item, x));
      if (at < 0) return null;
      used.add(at);
    }
  }
  return [...used];
}
/** Can a list make a recipe? */
export function canCraft(p: Project, r: Recipe | null | undefined, list: unknown): boolean {
  return !!r && Array.isArray(list) && takeFrom(p, r, list) !== null;
}
/** Make a recipe from a list: its inputs taken out, its output put in (at the end). False if it can't. */
export function craft(p: Project, r: Recipe | null | undefined, list: unknown): boolean {
  if (!r || !Array.isArray(list)) return false;
  const at = takeFrom(p, r, list);
  if (!at) return false;
  for (const i of at.sort((x, y) => y - x)) list.splice(i, 1);
  for (let k = 0; k < Math.max(1, r.count ?? 1); k++) list.push(r.output);
  return true;
}
/** The recipes a list can make now. */
export function craftable(p: Project, list: unknown): Recipe[] {
  return (p.recipes ?? []).filter((r) => !r.merge && canCraft(p, r, list));
}
/** Can these currencies (variables) pay a price? */
export function affords(vars: Record<string, unknown>, price: Record<string, number> | undefined): boolean {
  for (const [cur, n] of Object.entries(price ?? {})) if ((Number(vars[cur]) || 0) < n) return false;
  return true;
}
