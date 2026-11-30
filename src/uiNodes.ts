// uiNodes.ts
// ------------------------------------------------------------
// 🖼 DRAWING THE UI MADE IN THE UI TOOL -- one function, used by the game as it
// plays and by the editor as you design (with preview values), so what you see
// while designing is what the game draws.
//
// Where a piece goes (its box: x, y, w, h):
//   📌 'screen'  pinned: draw.anchor(pin, x, y, w, h) -- x / y in from that corner or edge, clear of the notch
//   🗺 'room'    at x, y in the room
//   🔗 'follow'  on an object's copy: x / y from just over its middle (0, 0: centred over its head)
//   a child:     from its parent's top left, and only while its parent shows
// Then drawn by layer (lower first), and on a layer in the list's order.
// ------------------------------------------------------------

import type { DrawApi } from './drawApi';
import type { UiNode } from './types';
import type { BarKind } from './uiDraw';

/** What a piece's settings are worked out with (the game: its variables; the editor: their starting values). */
export interface UiEval {
  /** A setting's code (a variable's name, or more), worked out ('' or an error: `fallback`). */
  val(expr: string | undefined, fallback: unknown): any;
  /** A text with {name}s filled in. */
  text(t: string): string;
  /** Shown or hidden by a block or code (undefined: as it was made). */
  shown?(n: UiNode): boolean | undefined;
  /** Settings changed by a block or code. */
  set?(n: UiNode): Partial<UiNode> | undefined;
  /** In the editor: preview values, hidden pieces drawn faint, nothing skipped for its showIf. */
  editor?: boolean;
  /** (lag trails are kept apart by this, and the piece's id) */
  key: string;
}
/** Where a list of pieces hangs from. */
export type UiBase =
  | { kind: 'screen'; ox: number; oy: number }
  | { kind: 'room' }
  | { kind: 'follow'; x: number; y: number; w: number; h: number };
export interface UiBox { x: number; y: number; w: number; h: number; shown: boolean }

/** A piece's settings with what a block or code changed over them. */
const withSet = (n: UiNode, e: UiEval): UiNode => { const s = e.set?.(n); return s ? { ...n, ...s } : n; };

/** Every piece's box (where it is) and whether it shows. */
export function uiBoxes(draw: DrawApi, nodes: UiNode[], base: UiBase, e: UiEval): Map<string, UiBox> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out = new Map<string, UiBox>();
  const visiting = new Set<string>();
  const boxOf = (raw: UiNode): UiBox => {
    const got = out.get(raw.id);
    if (got) return got;
    const n = withSet(raw, e);
    const w = Math.max(1, Number(n.bind?.w ? e.val(n.bind.w, n.w) : n.w) || n.w);
    const h = Math.max(1, Number(n.bind?.h ? e.val(n.bind.h, n.h) : n.h) || n.h);
    let shown = e.shown?.(raw) ?? !n.hidden;
    if (!e.editor && shown && n.showIf?.trim()) shown = !!e.val(n.showIf, true);
    let x = n.x, y = n.y;
    const parent = n.parent ? byId.get(n.parent) : undefined;
    if (parent && !visiting.has(parent.id)) {
      visiting.add(raw.id);
      const pb = boxOf(parent);
      visiting.delete(raw.id);
      x = pb.x + n.x; y = pb.y + n.y; shown = shown && pb.shown;
    } else if (base.kind === 'screen') {
      const a = draw.anchor(n.pin ?? 'tl', n.x, n.y, w, h);
      x = base.ox + a.x; y = base.oy + a.y;
    } else if (base.kind === 'follow') {
      x = base.x + base.w / 2 - w / 2 + n.x; y = base.y - h - 4 + n.y;
    }
    const b = { x, y, w, h, shown };
    out.set(raw.id, b);
    return b;
  };
  for (const n of nodes) boxOf(n);
  return out;
}

/** The pieces in the order they're drawn: by layer (a child on its parent's unless it has its own), then the list's. */
export function drawOrder(nodes: UiNode[]): UiNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const layerOf = (n: UiNode, depth = 0): number => n.layer ?? (n.parent && depth < 20 && byId.get(n.parent) ? layerOf(byId.get(n.parent)!, depth + 1) : 0);
  return nodes.map((n, i) => ({ n, i, l: layerOf(n) })).sort((a, b) => a.l - b.l || a.i - b.i).map((x) => x.n);
}

/** 🖼 Draw a list of pieces. Hands back their boxes (for taps, and the editor's handles). */
export function drawUi(draw: DrawApi, nodes: UiNode[], base: UiBase, e: UiEval): Map<string, UiBox> {
  const boxes = uiBoxes(draw, nodes, base, e);
  const a0 = draw.alpha;
  for (const raw of drawOrder(nodes)) {
    const b = boxes.get(raw.id)!;
    if (!b.shown && !e.editor) continue;
    const n = withSet(raw, e);
    const alpha = Math.max(0, Math.min(1, (n.alpha ?? 1) * (n.bind?.alpha ? Number(e.val(n.bind.alpha, 1)) : 1)));
    draw.alpha = a0 * alpha * (b.shown ? 1 : 0.3);
    const colour = n.bind?.colour ? String(e.val(n.bind.colour, n.colour ?? '')) || undefined : undefined;
    const image = n.bind?.image ? String(e.val(n.bind.image, n.image ?? '')) : n.image;
    try {
      if (n.kind === 'panel') {
        draw.panel(b.x, b.y, b.w, b.h, { fill: colour ?? n.fill, round: n.round, border: n.border, borderW: n.borderW, image: image || undefined, slice: n.slice });
      } else if (n.kind === 'image') {
        if (image && /\p{Extended_Pictographic}/u.test(image)) draw.icon(image, b.x + (b.w - Math.min(b.w, b.h)) / 2, b.y + (b.h - Math.min(b.w, b.h)) / 2, Math.min(b.w, b.h));
        else if (image) draw.image(image, b.x, b.y, b.w, b.h);
      } else if (n.kind === 'bar') {
        const max = Number(e.val(n.max || '100', 100)) || 100;
        const value = e.editor && n.preview !== undefined ? n.preview * max : Number(e.val(n.value || '0', 0)) || 0;
        const st = n.bar ?? {};
        const icon = st.icon?.trim();
        draw.bar(b.x, b.y, b.w, b.h, value, max, {
          kind: (st.kind ?? 'pill') as BarKind, colour: colour ?? st.colour, back: st.back, lowAt: st.lowAt, lowColour: st.lowColour,
          border: st.border, borderW: st.borderW, trail: e.editor ? false : st.trail, key: `${e.key}:${raw.id}`, label: (st.label ?? 'none') as any,
          dir: (st.dir || undefined) as any, gap: st.gap, ccw: st.ccw, segments: st.segments,
          ...(st.kind === 'shape' ? { shape: icon || 'XX/XX' } : st.kind === 'icon' && icon && !/\p{Extended_Pictographic}/u.test(icon) ? { image: icon } : icon ? { icon } : {}),
        });
      } else if (n.kind === 'text') {
        const t = n.bind?.text ? String(e.val(n.bind.text, '')) : e.text(n.text ?? '');
        const align = n.align ?? 'left', valign = n.valign ?? 'top';
        const px = align === 'left' ? b.x : align === 'right' ? b.x + b.w : b.x + b.w / 2;
        const py = valign === 'top' ? b.y : valign === 'bottom' ? b.y + b.h : b.y + b.h / 2;
        draw.text(t, px, py, { size: n.size ?? 18, colour: colour ?? n.colour ?? '#fff', font: n.font ?? 'system', bold: n.bold !== false, align, valign,
          outline: (n.outlineW ?? 3) > 0 ? (n.outline ?? '#000000') : '', outlineW: n.outlineW ?? 3, shadow: n.shadow ? 'rgba(0,0,0,0.6)' : '', wrap: n.wrap ? b.w : 0 });
      }
    } catch { /* a setting's code that fails draws nothing, and the game goes on */ }
  }
  draw.alpha = a0;
  return boxes;
}

/** A piece that's new, of a kind, with its own starting look. */
export function newUiNode(kind: UiNode['kind'], space: NonNullable<UiNode['space']>, id: string, name: string): UiNode {
  const base: UiNode = { id, name, kind, space, x: 12, y: 12, w: 120, h: 30, ...(space === 'screen' ? { pin: 'tl' as const } : {}) };
  if (space === 'follow') { base.x = 0; base.y = 0; }
  if (kind === 'text') return { ...base, w: 160, h: 28, text: space === 'follow' ? '{hp}' : 'Score {score}', size: 20, colour: '#ffffff', font: 'rounded', align: space === 'follow' ? 'center' : 'left', valign: 'middle' };
  if (kind === 'bar') return { ...base, ...(space === 'follow' ? { w: 56, h: 8 } : { w: 160, h: 14 }), value: 'hp', max: 'maxHp', bar: { kind: 'pill', colour: '#3ecf5a', back: '#1b1d22', lowAt: 0.25, lowColour: '#e24b4a', trail: true, label: 'none', gap: 70, segments: 5 }, preview: 0.7 };
  if (kind === 'panel') return { ...base, w: 200, h: 80, fill: '#14161c', round: 12, alpha: 0.85 };
  return { ...base, w: 40, h: 40, image: '⭐' };
}
