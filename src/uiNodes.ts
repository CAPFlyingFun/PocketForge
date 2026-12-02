// uiNodes.ts
// ------------------------------------------------------------
// 🖼 THE UI MADE IN THE UI TOOL: laid out, drawn and touched -- one module,
// used by the game as it plays and by the editor as you design (with preview
// values), so what you see while designing is what the game draws.
//
// 1. EXPAND: a ⭐ template placed ('use') becomes its pieces (with its inputs);
//    a piece with 🔁 `repeat` makes what's inside it once for each item of a
//    list (with `item` and `index`). Each piece made is a LIVE piece: its own
//    id (a path), its parent, and its scope (the inputs, the item).
// 2. PLACE (its box: x, y, w, h):
//      📌 'screen'  pinned: x / y in from a corner or edge, clear of the notch
//      🗺 'room'    at x, y in the room
//      🔗 'follow'  on an object's copy: x / y from just over its middle
//      a child:     from its parent's top left -- or, if its parent lays out
//                   (▦ row / column / grid), where the layout puts it; inside a
//                   📜 scroll box, moved by how far it's scrolled, and cut to it
// 3. DRAW by layer (lower first), and on a layer in the list's order.
// 4. HITS: every live piece's box in the order drawn, for taps (the top one wins).
// ------------------------------------------------------------

import type { DrawApi } from './drawApi';
import type { UiNode, UiTemplate } from './types';
import type { BarKind } from './uiDraw';
import { THEMES, themed, type Theme } from './shell/theme';

/** 🌳 An upgrade as a tree piece draws it. */
export interface TreeItem { name: string; icon: string; tier: number; col: number; level: number; levels: number; state: 'max' | 'locked' | 'short' | 'ready' | 'none'; needs: string[]; cost: number }
/** (the Shell theme's colours, for $tokens in a game without a theme of its own) */
const SHELL_THEME: Theme = { ...THEMES.shell };

/** What a piece's settings are worked out with (the game: its variables; the editor: their starting values). */
export interface UiEval {
  /** Code worked out ('' or an error: `fallback`), with a piece's scope (a template's inputs, a list's item). */
  val(expr: string | undefined, fallback: unknown, scope?: Record<string, unknown>): any;
  /** A text with {name}s filled in. */
  text(t: string, scope?: Record<string, unknown>): string;
  /** Shown or hidden by a block or code (undefined: as it was made). */
  shown?(n: UiNode): boolean | undefined;
  /** Settings changed by a block or code. */
  set?(n: UiNode): Partial<UiNode> | undefined;
  /** The ⭐ templates. */
  templates?: UiTemplate[];
  /** How far each 📜 scroll box is scrolled, and which ▾ dropdown is open (by live id). */
  scroll?: Map<string, number>;
  open?: string | null;
  /** 🔘 Is a piece held down now (by its live id)? */
  pressed?(liveId: string): boolean;
  /** 🕹 A joystick piece's state as it plays: where it's held (on), its push (-1..1). */
  stick?(n: UiNode, liveId: string): { on: boolean; ox: number; oy: number; x: number; y: number } | null;
  /** In the editor: preview values, hidden pieces drawn faint, nothing skipped for its showIf. */
  editor?: boolean;
  /** 🎨 The game's theme ($primary in a colour: its), and whether the game has one (then a piece's own round and font
   *  'theme' are its). */
  theme?: Theme;
  themed?: boolean;
  /** 🗂 The page open (a piece with another page isn't made). Left out: every page's pieces. */
  page?: string;
  /** 📱 Held upright (true) or sideways (false): a piece's place for that way is laid over its own. */
  upright?: boolean;
  /** 🌳 The upgrades as the tree draws them now, and the one picked. */
  tree?(): TreeItem[];
  /** (lag trails and live ids are kept apart by this) */
  key: string;
}
/** Where a list of pieces hangs from. */
export type UiBase =
  | { kind: 'screen'; ox: number; oy: number }
  | { kind: 'room' }
  | { kind: 'follow'; x: number; y: number; w: number; h: number };
export interface UiBox { x: number; y: number; w: number; h: number; shown: boolean }
/** A piece as it is now: the piece (with what blocks changed), its own id, its parent's, its scope, and where it is. */
export interface LivePiece {
  id: string;
  node: UiNode;
  /** The piece as made (its id in its list: what the editor selects, what blocks find by name). */
  src: UiNode;
  parent: string | null;
  scope: Record<string, unknown>;
  box: UiBox;
  /** The 📜 scroll boxes' cut (x, y, w, h) it's drawn in, if any. */
  clip: { x: number; y: number; w: number; h: number } | null;
  /** (from inside a ⭐ template: it can't be selected on its own in the editor) */
  inTemplate: boolean;
  /** (a ▾ dropdown near the bottom of the screen opens upward) */
  dropUp?: boolean;
  /** (how far scroll boxes moved it up when it was placed) */
  shift: number;
}

const EMOJI_RE = /\p{Extended_Pictographic}/u;
/** A piece's settings with what a block or code changed over them. */
const withSet = (n: UiNode, e: UiEval): UiNode => {
  // 📱 its place for the way the phone is held, over its own; then what blocks changed
  const turned = e.upright === undefined ? undefined : e.upright ? n.upright : n.sideways;
  const t = turned ? { ...n, ...turned } : n;
  const s = e.set?.(n);
  return s ? { ...t, ...s } : t;
};
/** 🗂 On another page than the one open (not made at all). */
const offPage = (n: UiNode, e: UiEval) => !!n.page && e.page !== undefined && n.page !== e.page;
const CONTAINERS = new Set(['panel', 'group', 'scroll']);

/** 1. Expand: templates placed, lists repeated -- every live piece, a parent before its own. */
function expand(nodes: UiNode[], e: UiEval): { live: Omit<LivePiece, 'box' | 'clip' | 'shift'>[] } {
  const out: Omit<LivePiece, 'box' | 'clip' | 'shift'>[] = [];
  const emit = (list: UiNode[], raw: UiNode, parent: string | null, scope: Record<string, unknown>, prefix: string, inTpl: boolean, depth: number) => {
    if (depth > 12 || offPage(raw, e)) return;
    const n = withSet(raw, e);
    const id = prefix + raw.id;
    out.push({ id, node: n, src: raw, parent, scope, inTemplate: inTpl });
    const kids = list.filter((k) => k.parent === raw.id);
    if (n.kind === 'use') {
      const tpl = e.templates?.find((t) => t.id === n.template);
      if (!tpl) return;
      // the template's inputs, worked out here (the place's scope)
      const inner: Record<string, unknown> = {};
      for (const name of tpl.inputs) inner[name] = e.val(n.inputs?.[name], undefined, scope);
      for (const t of tpl.nodes.filter((t) => !t.parent || !tpl.nodes.some((x) => x.id === t.parent))) emit(tpl.nodes, t, id, inner, id + '/', true, depth + 1);
      return;
    }
    if (n.repeat?.trim()) {
      let items = e.val(n.repeat, [], scope);
      if (typeof items === 'number') items = Array.from({ length: Math.max(0, Math.min(200, Math.floor(items))) }, (_, i) => i + 1);
      if (!Array.isArray(items)) items = [];
      (items as unknown[]).slice(0, 200).forEach((item, index) => {
        const cellId = `${id}#${index}`;
        const cs = { ...scope, item, index };
        out.push({ id: cellId, node: { id: cellId, name: `${n.name} ${index + 1}`, kind: 'group', x: 0, y: 0, w: n.cellW ?? 64, h: n.cellH ?? 64 }, src: raw, parent: id, scope: cs, inTemplate: inTpl });
        for (const k of kids) emit(list, k, cellId, cs, cellId + '/', inTpl, depth + 1);
      });
      return;
    }
    for (const k of kids) emit(list, k, id, scope, prefix, inTpl, depth + 1);
  };
  for (const n of nodes) if (!n.parent || !nodes.some((x) => x.id === n.parent)) emit(nodes, n, null, {}, '', false, 0);
  return { live: out };
}

/** 2. Place: every live piece's box (and the scroll cut it's in). */
export function layoutUi(draw: DrawApi, nodes: UiNode[], base: UiBase, e: UiEval): LivePiece[] {
  const { live } = expand(nodes, e);
  const byId = new Map<string, LivePiece>();
  const slot = new Map<string, { i: number; x: number; y: number; rowH: number }>();
  const out: LivePiece[] = [];
  for (const lp of live) {
    const n = lp.node;
    let w = Math.max(1, Number(n.bind?.w ? e.val(n.bind.w, n.w, lp.scope) : n.w) || n.w);
    let h = Math.max(1, Number(n.bind?.h ? e.val(n.bind.h, n.h, lp.scope) : n.h) || n.h);
    let shown = e.shown?.(lp.src) ?? !n.hidden;
    if (!e.editor && shown && n.showIf?.trim()) shown = !!e.val(n.showIf, true, lp.scope);
    let x = n.x, y = n.y, clip: LivePiece['clip'] = null, shift = 0;
    const parent = lp.parent ? byId.get(lp.parent) : undefined;
    if (parent) {
      const pn = parent.node, pb = parent.box;
      const lay = pn.layout && pn.layout !== 'none' ? pn.layout : pn.repeat ? 'grid' : 'none';
      if (lay !== 'none') {
        // ▦ laid out by its parent: one after another, `gap` apart, `pad` in from its edges
        const pad = pn.pad ?? 8, gap = pn.gap ?? 6;
        const s = slot.get(parent.id) ?? { i: 0, x: pad, y: pad, rowH: 0 };
        if (lay === 'row') { x = s.x; y = pad; s.x += w + gap; }
        else if (lay === 'column') { x = pad; y = s.y; s.y += h + gap; }
        else {
          const cols = Math.max(1, Math.floor(pn.cols ?? Math.max(1, Math.floor((pb.w - pad * 2 + gap) / (w + gap)))));
          if (s.i > 0 && s.i % cols === 0) { s.x = pad; s.y += s.rowH + gap; s.rowH = 0; }
          x = s.x; y = s.y; s.x += w + gap; s.rowH = Math.max(s.rowH, h);
        }
        s.i++;
        slot.set(parent.id, s);
      }
      x += pb.x; y += pb.y;
      // 📏 stretched to its parent's right / bottom (a parent that lays nothing out)
      if (n.stretch && lay === 'none') {
        if (n.stretch.right !== undefined) w = Math.max(1, pb.x + pb.w - n.stretch.right - x);
        if (n.stretch.bottom !== undefined) h = Math.max(1, pb.y + pb.h - n.stretch.bottom - y);
      }
      // 📜 in a scroll box: moved by how far it's scrolled, and cut to it
      shift = parent.shift;
      if (pn.kind === 'scroll') {
        const off = e.scroll?.get(`${e.key}:${parent.id}`) ?? 0;
        y -= off; shift += off;
        clip = { x: pb.x, y: pb.y, w: pb.w, h: pb.h };
      }
      if (parent.clip) clip = clip ? intersect(clip, parent.clip) : parent.clip;
      shown = shown && parent.box.shown;
    } else if (base.kind === 'screen') {
      const a = draw.anchor(n.pin ?? 'tl', n.x, n.y, w, h);
      x = base.ox + a.x; y = base.oy + a.y;
      // 📏 stretched to the screen's right / bottom, clear of a phone's notch and home bar
      if (n.stretch) {
        const sc = draw.screen;
        if (n.stretch.right !== undefined) w = Math.max(1, base.ox + sc.w - sc.safe.r - n.stretch.right - x);
        if (n.stretch.bottom !== undefined) h = Math.max(1, base.oy + sc.h - sc.safe.b - n.stretch.bottom - y);
      }
    } else if (base.kind === 'follow') {
      x = base.x + base.w / 2 - w / 2 + n.x; y = base.y - h - 4 + n.y;
    }
    const p: LivePiece = { ...lp, box: { x, y, w, h, shown }, clip, shift };
    byId.set(lp.id, p);
    out.push(p);
  }
  centreLaidOut(out);
  return out;
}
/** ▦ A row (or column) laid out with its `align` 'center': what's in it moved to its middle, with all inside them. */
function centreLaidOut(out: LivePiece[]) {
  const kidsOf = new Map<string, LivePiece[]>();
  for (const l of out) if (l.parent) { const k = kidsOf.get(l.parent); if (k) k.push(l); else kidsOf.set(l.parent, [l]); }
  const move = (l: LivePiece, dx: number, dy: number, depth = 0) => {
    l.box.x += dx; l.box.y += dy;
    if (depth < 30) for (const k of kidsOf.get(l.id) ?? []) move(k, dx, dy, depth + 1);
  };
  for (const p of out) {
    const n = p.node, lay = n.layout && n.layout !== 'none' ? n.layout : n.repeat ? 'grid' : 'none';
    if (n.align !== 'center' || lay === 'none' || lay === 'grid' || !CONTAINERS.has(n.kind) && n.kind !== 'group') continue;
    const kids = kidsOf.get(p.id) ?? [];
    if (!kids.length) continue;
    if (lay === 'row') {
      const lo = Math.min(...kids.map((k) => k.box.x)), hi = Math.max(...kids.map((k) => k.box.x + k.box.w));
      if (hi - lo > p.box.w) continue; // (wider than its box: left as laid, from its own left)
      const dx = p.box.x + (p.box.w - (hi - lo)) / 2 - lo;
      if (Math.abs(dx) > 0.5) for (const k of kids) move(k, dx, 0);
    } else {
      const lo = Math.min(...kids.map((k) => k.box.y)), hi = Math.max(...kids.map((k) => k.box.y + k.box.h));
      if (hi - lo > p.box.h) continue;
      const dy = p.box.y + (p.box.h - (hi - lo)) / 2 - lo;
      if (Math.abs(dy) > 0.5) for (const k of kids) move(k, 0, dy);
    }
  }
}
const intersect = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
};

/** The pieces in the order they're drawn: by layer (a child on its parent's unless it has its own), then the list's. */
export function drawOrder(live: LivePiece[]): LivePiece[] {
  const byId = new Map(live.map((l) => [l.id, l]));
  const layerOf = (l: LivePiece, depth = 0): number => l.node.layer ?? (l.parent && depth < 30 && byId.get(l.parent) ? layerOf(byId.get(l.parent)!, depth + 1) : 0);
  return live.map((l, i) => ({ l, i, k: layerOf(l) })).sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.l);
}

/** A widget's variable: its value now. */
export function widgetValue(n: UiNode, e: UiEval, scope: Record<string, unknown>): unknown {
  return n.varName ? e.val(n.varName, undefined, scope) : undefined;
}
/** A dropdown's choices. */
export function optionsOf(n: UiNode, e: UiEval, scope: Record<string, unknown>): string[] {
  const o = String(n.options ?? '').trim();
  if (o.startsWith('=')) { const v = e.val(o.slice(1), [], scope); return Array.isArray(v) ? v.map(String) : []; }
  return o.split(',').map((x) => x.trim()).filter(Boolean);
}
/** A slider's range. */
export function rangeOf(n: UiNode, e: UiEval, scope: Record<string, unknown>) {
  const lo = Number(e.val(n.min || '0', 0, scope)) || 0, hi = Number(e.val(n.max || '100', 100, scope));
  return { lo, hi: isFinite(hi) && hi !== lo ? hi : lo + 1, step: n.step ?? 1 };
}

/** 🖼 Lay out and draw a list of pieces. Hands back every live piece in the order drawn (for taps, the editor's handles). */
export function drawUi(draw: DrawApi, nodes: UiNode[], base: UiBase, e: UiEval): LivePiece[] {
  const live = drawOrder(layoutUi(draw, nodes, base, e));
  const a0 = draw.alpha;
  const T = e.theme ?? SHELL_THEME;
  let dropdown: LivePiece | null = null;
  for (const lp of live) {
    const b = lp.box, sc = lp.scope;
    // 🎨 its $colours made the theme's (and, a game with a theme: its round and font 'theme' too)
    const n = themedNode(lp.node, T, !!e.themed);
    if (!b.shown && !e.editor) continue;
    const alpha = Math.max(0, Math.min(1, (n.alpha ?? 1) * (n.bind?.alpha ? Number(e.val(n.bind.alpha, 1, sc)) : 1)));
    draw.alpha = a0 * alpha * (b.shown ? 1 : 0.3);
    const colour = n.bind?.colour ? themed(String(e.val(n.bind.colour, n.colour ?? '', sc)) || undefined, T) : undefined;
    const image = n.bind?.image ? String(e.val(n.bind.image, n.image ?? '', sc)) : n.image;
    if (lp.clip) draw.clipTo(lp.clip.x, lp.clip.y, lp.clip.w, lp.clip.h);
    try {
      if (n.kind === 'panel' || n.kind === 'scroll') {
        if (n.kind === 'panel' || n.fill) draw.panel(b.x, b.y, b.w, b.h, { fill: colour ?? n.fill, round: n.round, border: n.border, borderW: n.borderW, image: image || undefined, slice: n.slice, glow: n.glow, drop: n.drop, shadow: T.colours.shadow });
        if (e.editor && n.kind === 'scroll' && !n.fill) draw.rect(b.x, b.y, b.w, b.h, 'rgba(255,255,255,0.35)', false);
      } else if (n.kind === 'group') {
        if (e.editor && !lp.id.includes('#')) draw.rect(b.x, b.y, b.w, b.h, 'rgba(255,255,255,0.25)', false);
      } else if (n.kind === 'use') {
        if (e.editor && !e.templates?.some((t) => t.id === n.template)) draw.text('⭐ ?', b.x, b.y, '#f88', 14);
      } else if (n.kind === 'image') {
        if (image && EMOJI_RE.test(image)) draw.icon(image, b.x + (b.w - Math.min(b.w, b.h)) / 2, b.y + (b.h - Math.min(b.w, b.h)) / 2, Math.min(b.w, b.h));
        else if (image) draw.image(image, b.x, b.y, b.w, b.h);
      } else if (n.kind === 'bar') {
        const max = Number(e.val(n.max || '100', 100, sc)) || 100;
        const value = e.editor && n.preview !== undefined && !lp.inTemplate ? n.preview * max : Number(e.val(n.value || '0', 0, sc)) || 0;
        const st = n.bar ?? {};
        const icon = st.icon?.trim();
        draw.bar(b.x, b.y, b.w, b.h, value, max, {
          kind: (st.kind ?? 'pill') as BarKind, colour: colour ?? st.colour, back: st.back, lowAt: st.lowAt, lowColour: st.lowColour,
          border: st.border, borderW: st.borderW, trail: e.editor ? false : st.trail, key: `${e.key}:${lp.id}`, label: (st.label ?? 'none') as any,
          dir: (st.dir || undefined) as any, gap: st.gap, ccw: st.ccw, segments: st.segments,
          ...(st.kind === 'shape' ? { shape: icon || 'XX/XX' } : st.kind === 'icon' && icon && !EMOJI_RE.test(icon) ? { image: icon } : icon ? { icon } : {}),
        });
      } else if (n.kind === 'text') {
        const t = n.bind?.text ? String(e.val(n.bind.text, '', sc)) : e.text(n.text ?? '', sc);
        drawLabel(draw, t, b, n, colour);
      } else if (n.kind === 'slider') {
        // 🎚 a track, filled to its value, and a knob
        const { lo, hi } = rangeOf(n, e, sc);
        const v = Number(widgetValue(n, e, sc) ?? lo);
        const share = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
        const th = Math.max(4, Math.min(10, b.h / 3));
        draw.bar(b.x, b.y + (b.h - th) / 2, b.w, th, share, 1, { kind: 'pill', colour: colour ?? n.colour ?? '#4fc3f7', back: n.fill ?? 'rgba(255,255,255,0.18)' });
        draw.circle(b.x + share * b.w, b.y + b.h / 2, Math.max(6, b.h / 2.4), '#ffffff');
        draw.circle(b.x + share * b.w, b.y + b.h / 2, Math.max(6, b.h / 2.4), 'rgba(0,0,0,0.35)', false);
      } else if (n.kind === 'check') {
        // ☑ a box, ticked while its variable is true, and its label beside it
        const on = !!widgetValue(n, e, sc);
        const s = Math.min(b.h, 28);
        draw.panel(b.x, b.y + (b.h - s) / 2, s, s, { fill: on ? (colour ?? n.colour ?? '#4fc3f7') : 'rgba(255,255,255,0.12)', round: 6, border: '#ffffff', borderW: on ? 0 : 2 });
        if (on) draw.text('✓', b.x + s / 2, b.y + b.h / 2, { size: s * 0.8, colour: '#10131a', align: 'center', valign: 'middle', outline: '' });
        drawLabel(draw, e.text(n.text ?? '', sc), { ...b, x: b.x + s + 8, w: b.w - s - 8 }, { ...n, align: 'left', valign: 'middle' });
      } else if (n.kind === 'dropdown') {
        // ▾ its choice now, in a box; open, its choices under it (drawn last, over everything)
        draw.panel(b.x, b.y, b.w, b.h, { fill: n.fill ?? '#1d2028', round: n.round ?? 8, border: '#ffffff', borderW: 1.5 });
        drawLabel(draw, String(widgetValue(n, e, sc) ?? '—'), { ...b, x: b.x + 10, w: b.w - 34 }, { ...n, align: 'left', valign: 'middle' }, colour);
        draw.text('▾', b.x + b.w - 12, b.y + b.h / 2, { size: (n.size ?? 18), colour: '#fff', align: 'center', valign: 'middle', outline: '' });
        if (e.open === `${e.key}:${lp.id}`) dropdown = lp;
      } else if (n.kind === 'button') {
        // 🔘 a button: its panel (a little darker while held) and its label in the middle
        const down = !!e.pressed?.(lp.id), a1 = draw.alpha;
        if (down) draw.alpha = a1 * 0.7;
        // (pressed, a chunky button sinks onto its shadow)
        const sink = down && n.drop ? n.drop : 0;
        draw.panel(b.x, b.y + sink, b.w, b.h, { fill: colour ?? n.fill ?? '#3d5a80', round: n.round ?? Math.min(b.w, b.h) / 2, border: n.border, borderW: n.borderW, image: image || undefined, slice: n.slice, glow: n.glow, drop: n.drop ? n.drop - sink : 0, shadow: T.colours.shadow });
        draw.alpha = a1;
        // (its label worked out as it plays, when it has one: bind.text)
        const label = n.bind?.text ? String(e.val(n.bind.text, '', sc)) : e.text(n.text ?? '', sc);
        drawLabel(draw, label, { ...b, y: b.y + sink }, { ...n, align: 'center', valign: 'middle', colour: n.colour ?? '#ffffff' });
      } else if (n.kind === 'stick') {
        // 🕹 a joystick: its base, and its knob pushed as far as the stick is (in the editor: at rest, its name on it)
        const st = n.stick ?? {}, now = e.stick?.(n, lp.id) ?? null, floating = st.mode === 'floating';
        if (e.editor && floating) draw.rect(b.x, b.y, b.w, b.h, 'rgba(255,255,255,0.35)', false);
        const r = stickRadius(n, b);
        const on = !!now?.on, a1 = draw.alpha;
        if (st.show !== 'touch' || on || e.editor) {
          const cx = on ? now!.ox : b.x + b.w / 2, cy = on ? now!.oy : b.y + b.h / 2;
          draw.alpha = a1 * (on ? 0.5 : 0.26);
          draw.circle(cx, cy, r, n.fill || '#ffffff');
          draw.alpha = a1 * (on ? 0.9 : 0.5);
          draw.circle(cx + (now?.x ?? 0) * r * 0.75, cy + (now?.y ?? 0) * r * 0.75, r * 0.44, colour ?? n.colour ?? '#ffffff');
          draw.alpha = a1;
          if (e.editor) draw.text(`🕹 ${st.name || 'left'}`, cx, cy + r + 10, { size: 13, colour: '#fff', align: 'center', valign: 'middle', outline: '#000000', outlineW: 3 });
        }
      } else if (n.kind === 'tabs') {
        drawTabs(draw, lp, n, e, T);
      } else if (n.kind === 'tree') {
        drawTree(draw, lp, n, e, T);
      }
      // 🔴 its badge, on its top right corner, while its code is true
      if (n.badge?.when?.trim()) {
        const v = e.editor ? (n.badge.kind === 'count' ? 3 : true) : e.val(n.badge.when, false, sc);
        if (v && v !== '0') drawBadge(draw, b.x + b.w, b.y, n.badge.kind ?? 'alert', v, T);
      }
    } catch { /* a setting's code that fails draws nothing, and the game goes on */ }
    if (lp.clip) draw.unclip();
  }
  // 📜 a scroll box with more in it than shows: a thin bar down its right edge, where it's scrolled to
  if (!e.editor) for (const lp of live) {
    if (lp.node.kind !== 'scroll' || !lp.box.shown) continue;
    const b = lp.box, most = scrollRange(live, lp);
    if (most < 2 || b.h < 40) continue;
    const off = Math.max(0, Math.min(most, e.scroll?.get(`${e.key}:${lp.id}`) ?? 0));
    const track = b.h - 12, thumb = Math.max(28, track * b.h / (b.h + most));
    draw.alpha = a0 * 0.5;
    if (lp.clip) draw.clipTo(lp.clip.x, lp.clip.y, lp.clip.w, lp.clip.h);
    draw.panel(b.x + b.w - 6, b.y + 6 + (track - thumb) * (off / most), 4, thumb, { fill: T.colours.dim, round: 2, border: undefined, borderW: 0 });
    if (lp.clip) draw.unclip();
  }
  draw.alpha = a0;
  // the open dropdown's choices: over everything
  if (dropdown) {
    const { box: b, node: n, scope } = dropdown;
    draw.alpha = a0;
    const opts = optionsOf(n, e, scope);
    // (no room under it: its choices open upward)
    dropdown.dropUp = b.y + b.h + 2 + opts.length * b.h > draw.screen.h && b.y - 2 - opts.length * b.h >= 0;
    const top = dropdown.dropUp ? b.y - 2 - opts.length * b.h : b.y + b.h + 2;
    draw.panel(b.x, top, b.w, opts.length * b.h, { fill: '#262a34', round: 8, border: '#ffffff', borderW: 1.5 });
    opts.forEach((o, i) => drawLabel(draw, o, { x: b.x + 10, y: top + i * b.h, w: b.w - 20, h: b.h }, { ...n, align: 'left', valign: 'middle' }));
  }
  draw.alpha = a0;
  return live;
}
/** A text in a box, lined up in it as the piece says. */
function drawLabel(draw: DrawApi, t: string, b: { x: number; y: number; w: number; h: number }, n: UiNode, colour?: string) {
  const align = n.align ?? 'left', valign = n.valign ?? 'top';
  const px = align === 'left' ? b.x : align === 'right' ? b.x + b.w : b.x + b.w / 2;
  const py = valign === 'top' ? b.y : valign === 'bottom' ? b.y + b.h : b.y + b.h / 2;
  draw.text(t, px, py, { size: n.size ?? 18, colour: colour ?? n.colour ?? '#fff', font: n.font ?? 'system', bold: n.bold !== false, align, valign,
    outline: (n.outlineW ?? 3) > 0 ? (n.outline ?? '#000000') : '', outlineW: n.outlineW ?? 3, shadow: n.shadow ? 'rgba(0,0,0,0.6)' : '', wrap: n.wrap ? b.w : 0 });
}

// ============================================================
// 🎨 themes, 🗂 tab bars, 🌳 upgrade trees, 🔴 badges
// ============================================================
const COLOUR_KEYS = ['colour', 'fill', 'border', 'outline', 'glow'] as const;
/** A piece with its $colours the theme's (with a theme of the game's: its round and 'theme' font too). */
export function themedNode(n: UiNode, T: Theme, themedGame: boolean): UiNode {
  let out: UiNode | null = null;
  const set = <K extends keyof UiNode>(k: K, v: UiNode[K]) => { (out ??= { ...n })[k] = v; };
  for (const k of COLOUR_KEYS) { const v = n[k]; if (typeof v === 'string' && v[0] === '$') set(k, themed(v, T)); }
  if (n.bar) {
    const bar = { ...n.bar };
    let changed = false;
    for (const k of ['colour', 'back', 'lowColour', 'border'] as const) { const v = bar[k]; if (typeof v === 'string' && v[0] === '$') { bar[k] = themed(v, T)!; changed = true; } }
    if (changed) set('bar', bar);
  }
  if (n.font === 'theme') set('font', T.font);
  if (themedGame && n.round === undefined && (n.kind === 'panel' || n.kind === 'scroll' || n.kind === 'dropdown')) set('round', T.round);
  return out ?? n;
}
/** 🔴 A badge at a corner: a red !, a green ↑, or a number. */
function drawBadge(draw: DrawApi, x: number, y: number, kind: 'alert' | 'up' | 'count', v: unknown, T: Theme) {
  const r = 9;
  const text = kind === 'count' ? String(typeof v === 'number' ? (v > 99 ? '99+' : Math.floor(v)) : v) : kind === 'up' ? '↑' : '!';
  const w = Math.max(r * 2, kind === 'count' ? text.length * 8 + 8 : r * 2);
  draw.panel(x - w + 4, y - 6, w, r * 2, { fill: kind === 'up' ? T.colours.good : T.colours.bad, round: r, border: T.colours.bg, borderW: 2 });
  draw.text(text, x - w / 2 + 4, y - 6 + r, { size: 12, colour: '#ffffff', align: 'center', valign: 'middle', outline: '', bold: true, font: 'rounded' });
}
/** 🗂 A tab bar's tabs: each one's box (along a bar wider than tall, down a rail taller than wide). */
export function tabRects(lp: { node: UiNode; box: { x: number; y: number; w: number; h: number } }): { x: number; y: number; w: number; h: number }[] {
  const n = lp.node, b = lp.box, tabs = n.tabs ?? [];
  const k = Math.max(1, tabs.length), row = b.w >= b.h;
  return tabs.map((_, i) => (row ? { x: b.x + (b.w / k) * i, y: b.y, w: b.w / k, h: b.h } : { x: b.x, y: b.y + (b.h / k) * i, w: b.w, h: b.h / k }));
}
/** 🗂 Which tab is at a place (-1: none). */
export function tabAt(lp: { node: UiNode; box: { x: number; y: number; w: number; h: number } }, x: number, y: number): number {
  return tabRects(lp).findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y - 24 && y <= r.y + r.h);
}
const isEmoji = (t: string) => EMOJI_RE.test(t);
function drawTabs(draw: DrawApi, lp: LivePiece, n: UiNode, e: UiEval, T: Theme) {
  const b = lp.box, c = T.colours;
  if (n.fill) draw.panel(b.x, b.y, b.w, b.h, { fill: n.fill, round: n.round ?? 0, border: n.border, borderW: n.borderW });
  const now = e.page ?? '';
  const rects = tabRects(lp);
  (n.tabs ?? []).forEach((t, i) => {
    const r = rects[i], on = t.page === now, big = n.big === i;
    const label = t.name, icon = t.icon ?? '';
    const lab = Math.max(10, Math.min(13, r.h * 0.16));
    if (big) {
      // the big tab: a circle standing up out of the bar, ringed in the bar's colour
      // (along a bar it stands up out of it; down a rail it fits its own place, its label under it)
      const rail = b.w < b.h;
      const d = rail ? Math.min(r.w * 0.8, r.h * 0.66, 76) : Math.min(r.w * 0.92, r.h * 0.95, 76), cx = r.x + r.w / 2, cy = rail ? r.y + r.h * 0.4 : r.y + r.h * 0.42 - d * 0.18;
      draw.circle(cx, cy, d / 2 + 4, n.fill ?? c.bg);
      draw.circle(cx, cy, d / 2, on ? c.primary : c.panel);
      if (icon) { if (isEmoji(icon)) draw.icon(icon, cx - d * 0.24, cy - d * 0.24, d * 0.48); else draw.text(icon, cx, cy, { size: d * 0.42, colour: on ? c.onPrimary : c.ink, align: 'center', valign: 'middle', outline: '', font: 'rounded' }); }
      draw.text(label, cx, cy + d / 2 + 4 + lab / 2, { size: lab, colour: on ? c.ink : c.dim, align: 'center', valign: 'middle', outline: '', font: n.font ?? 'rounded' });
    } else {
      const tw = Math.min(46, r.w * 0.7), th = Math.min(36, r.h * 0.46), cx = r.x + r.w / 2, ty = r.y + r.h * 0.42 - th / 2 - lab / 2;
      if (on) draw.panel(cx - tw / 2, ty, tw, th, { fill: c.primary, round: 10 });
      if (icon) { if (isEmoji(icon)) draw.icon(icon, cx - th * 0.36, ty + th * 0.14, th * 0.72); else draw.text(icon, cx, ty + th / 2, { size: th * 0.6, colour: on ? c.onPrimary : c.dim, align: 'center', valign: 'middle', outline: '', font: 'rounded' }); }
      draw.text(label, cx, ty + th + 4 + lab / 2, { size: lab, colour: on ? c.primary : c.dim, align: 'center', valign: 'middle', outline: '', font: n.font ?? 'rounded' });
      // a tab's badge: a green dot by its icon
      const bv = t.badge?.trim() ? (e.editor ? i === 1 : e.val(t.badge, false, lp.scope)) : false;
      if (bv && bv !== '0') { draw.circle(cx + tw / 2 - 2, ty + 2, 7, n.fill ?? c.bg); draw.circle(cx + tw / 2 - 2, ty + 2, 5, c.good); }
    }
  });
}
/** 🌳 Where each upgrade of a tree piece is (its middle and size), and each tier's row. */
export function treeSpots(lp: { node: UiNode; box: { x: number; y: number; w: number; h: number } }, items: TreeItem[]) {
  const n = lp.node, b = lp.box;
  const shown = n.tiers?.length ? items.filter((u) => n.tiers!.includes(u.tier)) : items;
  const tiers = [...new Set(shown.map((u) => u.tier))].sort((a, c) => a - c);
  const cols = Math.max(1, ...shown.map((u) => u.col + 1));
  const pad = n.pad ?? 10, left = 26;
  const rowH = (b.h - pad * 2) / Math.max(1, tiers.length), colW = (b.w - pad * 2 - left) / cols;
  const size = Math.max(24, Math.min(rowH * 0.6, colW * 0.78, 76));
  const at = new Map<string, { x: number; y: number; s: number; u: TreeItem }>();
  for (const u of shown) {
    const row = tiers.indexOf(u.tier);
    at.set(u.name, { x: b.x + pad + left + colW * (u.col + 0.5), y: b.y + pad + rowH * (row + 0.5) - 6, s: size, u });
  }
  return { at, tiers, rowH, pad, left };
}
/** 🌳 The upgrade at a place ('' none). */
export function treeAt(lp: LivePiece, items: TreeItem[], x: number, y: number): string {
  for (const p of treeSpots(lp, items).at.values()) if (Math.abs(x - p.x) <= p.s / 2 + 6 && Math.abs(y - p.y) <= p.s / 2 + 14) return p.u.name;
  return '';
}
function drawTree(draw: DrawApi, lp: LivePiece, n: UiNode, e: UiEval, T: Theme) {
  const c = T.colours, b = lp.box;
  const items = e.tree?.() ?? [];
  if (!items.length) { if (e.editor) draw.text('🌳 (no upgrades yet: Game tab › 🌳 Upgrade tree)', b.x + b.w / 2, b.y + b.h / 2, { size: 13, colour: c.dim, align: 'center', valign: 'middle', outline: '' }); return; }
  const { at, tiers, rowH, pad } = treeSpots(lp, items);
  const picked = n.varName ? String(e.val(n.varName, '', lp.scope) ?? '') : '';
  // each tier's band: its name down the side; UNLOCKED once any of it is
  tiers.forEach((t, i) => {
    const y = b.y + pad + rowH * i;
    const open = [...at.values()].some((p) => p.u.tier === t && p.u.state !== 'locked');
    if (i % 2 === 0) draw.panel(b.x + 2, y + 2, b.w - 4, rowH - 4, { fill: c.panel2, round: 10 });
    draw.text(`TIER ${t}`, b.x + 14, y + rowH / 2, { size: 10, colour: open ? c.primary : c.dim, align: 'center', valign: 'middle', outline: '', font: 'rounded', angle: 90, spacing: 0.2 });
  });
  // the lines from what each needs
  for (const p of at.values()) for (const need of p.u.needs) {
    const q = at.get(need);
    if (!q) continue;
    const met = q.u.level > 0;
    draw.line(q.x, q.y + q.s / 2, p.x, p.y - p.s / 2, met ? c.primary : c.line, met ? 3 : 2);
  }
  for (const p of at.values()) {
    const u = p.u, s = p.s, x = p.x - s / 2, y = p.y - s / 2;
    const fill = u.state === 'max' ? c.primary + '33' : u.state === 'locked' ? c.panel2 : c.panel;
    const ring = u.name === picked ? c.pick : u.state === 'ready' ? c.spend : u.state === 'max' ? c.primary : c.line;
    const a = draw.alpha;
    if (u.state === 'locked') draw.alpha = a * 0.55;
    draw.panel(x, y, s, s, { fill, round: Math.min(16, s * 0.24), border: ring, borderW: u.name === picked ? 3 : 2, glow: u.state === 'ready' || u.name === picked ? ring : undefined });
    if (isEmoji(u.icon)) draw.icon(u.icon, p.x - s * 0.28, p.y - s * 0.32, s * 0.56);
    else draw.text(u.icon, p.x, p.y - s * 0.04, { size: s * 0.4, colour: c.ink, align: 'center', valign: 'middle', outline: '', font: 'rounded' });
    draw.alpha = a;
    const lvText = u.state === 'locked' ? '🔒' : `${u.level}/${u.levels}`;
    const pw = Math.max(30, s * 0.62);
    draw.panel(p.x - pw / 2, y + s - 9, pw, 18, { fill: u.state === 'max' ? c.primary : c.bg, round: 9, border: ring, borderW: 1.5 });
    draw.text(lvText, p.x, y + s, { size: 11, colour: u.state === 'max' ? c.onPrimary : c.ink, align: 'center', valign: 'middle', outline: '', font: 'rounded' });
    draw.text(u.name, p.x, y + s + 18, { size: Math.min(12, Math.max(9, s * 0.18)), colour: u.state === 'locked' ? c.dim : c.ink, align: 'center', valign: 'middle', outline: '', font: 'rounded' });
  }
}

/** The top live piece at a place (one that shows, not cut away by its scroll box), or null. */
export function pieceAt(live: LivePiece[], x: number, y: number, editor = false): LivePiece | null {
  for (let i = live.length - 1; i >= 0; i--) {
    const l = live[i], b = l.box;
    if (!b.shown && !editor) continue;
    if (l.clip && !(x >= l.clip.x && x <= l.clip.x + l.clip.w && y >= l.clip.y && y <= l.clip.y + l.clip.h)) continue;
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return l;
  }
  return null;
}
/** The open dropdown's choice at a place (its index), or -1. */
export function dropChoiceAt(lp: LivePiece, e: UiEval, x: number, y: number): number {
  const b = lp.box, n = optionsOf(lp.node, e, lp.scope).length;
  const top = lp.dropUp ? b.y - 2 - n * b.h : b.y + b.h + 2;
  if (x < b.x || x > b.x + b.w || y < top) return -1;
  const i = Math.floor((y - top) / b.h);
  return i >= 0 && i < n ? i : -1;
}
/** How far a scroll box can scroll: its pieces' lowest edge past its own. */
export function scrollRange(live: LivePiece[], box: LivePiece, _offset?: number): number {
  let bottom = box.box.y;
  for (const l of live) if (l.id.startsWith(box.id + '#') || l.id.startsWith(box.id + '/') || l.parent === box.id) bottom = Math.max(bottom, l.box.y + (l.shift - box.shift) + l.box.h);
  return Math.max(0, bottom + (box.node.pad ?? 8) - (box.box.y + box.box.h));
}

/** 🕹 A joystick's base: its radius (fixed: as big as its box; floating: its own size). */
export function stickRadius(n: UiNode, b: { w: number; h: number }) {
  return (n.stick?.mode === 'floating' ? (n.stick.size ?? 110) : Math.min(b.w, b.h)) / 2;
}

/** A piece that's new, of a kind, with its own starting look. */
export function newUiNode(kind: UiNode['kind'], space: NonNullable<UiNode['space']>, id: string, name: string): UiNode {
  const base: UiNode = { id, name, kind, space, x: 12, y: 12, w: 120, h: 30, ...(space === 'screen' ? { pin: 'tl' as const } : {}) };
  if (space === 'follow') { base.x = 0; base.y = 0; }
  if (kind === 'text') return { ...base, w: 160, h: 28, text: space === 'follow' ? '{hp}' : 'Score {score}', size: 20, colour: '#ffffff', font: 'rounded', align: space === 'follow' ? 'center' : 'left', valign: 'middle' };
  if (kind === 'bar') return { ...base, ...(space === 'follow' ? { w: 56, h: 8 } : { w: 160, h: 14 }), value: 'hp', max: 'maxHp', bar: { kind: 'pill', colour: '#3ecf5a', back: '#1b1d22', lowAt: 0.25, lowColour: '#e24b4a', trail: true, label: 'none', gap: 70, segments: 5 }, preview: 0.7 };
  if (kind === 'panel') return { ...base, w: 200, h: 80, fill: '#14161c', round: 12, alpha: 0.85 };
  if (kind === 'group') return { ...base, w: 200, h: 60, layout: 'row', gap: 6, pad: 0 };
  if (kind === 'scroll') return { ...base, w: 220, h: 160, fill: '#14161c', round: 12, layout: 'column', gap: 6, pad: 8 };
  if (kind === 'slider') return { ...base, w: 180, h: 28, varName: 'volume', min: '0', max: '100', step: 1, colour: '#4fc3f7' };
  if (kind === 'check') return { ...base, w: 180, h: 30, varName: 'sound', text: 'Sound on', size: 18, colour: '#4fc3f7' };
  if (kind === 'dropdown') return { ...base, w: 180, h: 34, varName: 'level', options: 'Easy, Normal, Hard', size: 17 };
  if (kind === 'use') return { ...base, w: 64, h: 16 };
  if (kind === 'button') return { ...base, ...(space === 'screen' ? { pin: 'br' as const, x: 40, y: 40 } : {}), w: 72, h: 72, fill: '#3d5a80', round: 36, text: '🔘', size: 28, colour: '#ffffff', does: { job: 'action', name: '' } };
  if (kind === 'stick') return { ...base, ...(space === 'screen' ? { pin: 'bl' as const, x: 30, y: 30 } : {}), w: 120, h: 120, fill: '#ffffff', colour: '#ffffff', stick: { name: 'left', mode: 'fixed', show: 'always', up: 'screen', dead: 0.15, back: true } };
  if (kind === 'tabs') return { ...base, ...(space === 'screen' ? { pin: 'bc' as const, x: 0, y: 0 } : {}), w: 430, h: 86, fill: '$bg', varName: 'page', big: 2,
    tabs: [{ name: 'Shop', icon: '🛒', page: 'shop' }, { name: 'Upgrades', icon: '⬆️', page: 'upgrades', badge: 'game.anyUpgradeReady' }, { name: 'Play', icon: '⚔️', page: 'play' }, { name: 'Base', icon: '🏰', page: 'base' }, { name: 'Cards', icon: '🃏', page: 'cards' }],
    sideways: { pin: 'ml', x: 0, y: 0, w: 92, h: 430 } };
  if (kind === 'tree') return { ...base, w: 400, h: 420, varName: 'picked', pad: 10 };
  return { ...base, w: 40, h: 40, image: '⭐' };
}
