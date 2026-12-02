// uiEdit.ts
// ------------------------------------------------------------
// 🖼 THE UI TOOL's helpers: the pieces of the room and of objects, what they're
// worked out with while designing (PREVIEW: the variables' starting values --
// nothing here ever changes a game variable), and moving / resizing a piece
// whatever corner it's pinned to.
// ------------------------------------------------------------

import type { ObjectDef, Project, Room, UiNode, VarDef } from '../types';
import type { UiEval } from '../uiNodes';

/** The pieces a UI selection's owner has ('room': the room's; else the object's with that id). */
export function uiListOf(p: Project, room: Room, owner: string): UiNode[] | null {
  if (owner === 'room') return (room.ui ??= []);
  if (owner.startsWith('tpl:')) return (p.uiTemplates ?? []).find((t) => t.id === owner.slice(4))?.nodes ?? null;
  const o = p.objects.find((x) => x.id === owner);
  return o ? (o.ui ??= []) : null;
}
/** The piece selected, and its list. */
export function uiSelected(p: Project, room: Room, sel: { owner: string; id: string } | null): { node: UiNode; list: UiNode[] } | null {
  if (!sel) return null;
  const list = uiListOf(p, room, sel.owner);
  const node = list?.find((n) => n.id === sel.id);
  return node && list ? { node, list } : null;
}
/** An empty list is taken out (so a project with no UI stays as it was). */
export function tidyUi(room: Room, objects: ObjectDef[]) {
  if (room.ui && !room.ui.length) delete room.ui;
  for (const o of objects) if (o.ui && !o.ui.length) delete o.ui;
}

/** A variable's starting value as a preview: a 🎲 random one's middle, a list's items. */
function startOf(v: VarDef): unknown {
  const r = (v as any).random;
  if (r && typeof r === 'object') return Math.round(((Number(r.min) || 0) + (Number(r.max) || 0)) / 2);
  return (v as any).value;
}
const fns = new Map<string, Function>();
/** What a piece is worked out with while designing: an object's (or the game's) variables as they START. */
export function previewEval(p: Project, obj: ObjectDef | null): UiEval {
  const globals: Record<string, unknown> = {};
  for (const v of p.globals ?? []) globals[v.name] = startOf(v);
  const own: Record<string, unknown> = {};
  for (const v of obj?.vars ?? []) own[v.name] = startOf(v);
  const game = { vars: globals, score: 0, lives: p.settings.lives ?? 3, health: p.settings.healthMax ?? 100, healthMax: p.settings.healthMax ?? 100 };
  const val = (expr: string | undefined, fb: unknown, scope?: Record<string, unknown>) => {
    const src = String(expr ?? '').trim();
    if (!src) return fb;
    if (/^-?\d+(\.\d+)?$/.test(src)) return Number(src);
    let fn = fns.get(src);
    if (!fn) { try { fn = new Function('game', 'self', '$in', `with (game.vars) with (self.vars) with ($in) { return (${src}); }`); } catch { fn = () => fb; } fns.set(src, fn!); }
    try { const v = fn!(game, { vars: own }, scope ?? {}); return v === undefined || (typeof v === 'number' && !isFinite(v)) ? fb : v; } catch { return fb; }
  };
  return {
    key: 'edit', editor: true, val, templates: p.uiTemplates,
    text: (t, scope) => String(t).replace(/\{(\w+)\}/g, (_, n: string) => {
      const v = scope && n in scope ? scope[n] : n in own ? own[n] : n in globals ? globals[n] : n === 'score' ? 0 : n === 'lives' ? game.lives : n === 'health' ? game.health : n === 'room' ? 'Room' : `{${n}}`;
      return Array.isArray(v) ? v.join(' ') : String(v ?? '');
    }),
  };
}

/**
 * Move a piece by dx, dy (screen pixels, right and down): its x / y are in from the corner it's pinned to, so a
 * piece pinned on the right gets a smaller x moving right.
 */
export function nudge(n: UiNode, dx: number, dy: number) {
  const pinned = (n.space ?? 'screen') === 'screen' && !n.parent;
  const col = pinned ? (n.pin ?? 'tl')[1] : 'l', row = pinned ? (n.pin ?? 'tl')[0] : 't';
  n.x += col === 'r' ? -dx : dx;
  n.y += row === 'b' ? -dy : dy;
}
/** Grow a piece by dw, dh, its top left staying where it is (whatever it's pinned to). */
export function grow(n: UiNode, dw: number, dh: number) {
  const w = Math.max(4, n.w + dw), h = Math.max(4, n.h + dh);
  // 🔤 a text that doesn't wrap grows and shrinks with its box (its size by the side that changed the most); one that
  // wraps keeps its size and its words wrap at the new width
  if (n.kind === 'text' && !n.wrap && n.w > 0 && n.h > 0) {
    const fw = w / n.w, fh = h / n.h;
    const f = Math.abs(fh - 1) >= Math.abs(fw - 1) ? fh : fw;
    n.size = Math.round(Math.max(6, Math.min(400, (n.size ?? 16) * f)) * 10) / 10;
  }
  dw = w - n.w; dh = h - n.h;
  n.w = w; n.h = h;
  const pinned = (n.space ?? 'screen') === 'screen' && !n.parent;
  if (pinned) {
    const col = (n.pin ?? 'tl')[1], row = (n.pin ?? 'tl')[0];
    if (col === 'r') n.x -= dw; else if (col === 'c') n.x += dw / 2;
    if (row === 'b') n.y -= dh; else if (row === 'm') n.y += dh / 2;
  } else if ((n.space ?? 'screen') === 'follow' && !n.parent) {
    // (on an object it's centred over its head: keep its left edge where it was, and its bottom)
    n.x += dw / 2; n.y += dh;
  }
}
