// editor/workspace/board.ts
// ------------------------------------------------------------
// 🪟 The Workspace board: ONE big pannable, zoomable board (5000 x 5000 LOGICAL pixels, never a bitmap) with floating
// windows on it. A window is a plain DOM box in logical coordinates; the board's view (x, y, zoom) is one CSS transform
// on the layer that holds them, so windows grow and shrink with the zoom like GameMaker's.
//
//   - drag empty space = pan (one finger / mouse); two fingers = pinch zoom; wheel = zoom (over empty space; Ctrl+wheel
//     anywhere); a window's title bar drags it, its blue corner resizes it, ▢ maximizes / restores, ✕ closes;
//   - double-tap a title = zoom the board so that window fills the screen at a readable size ("focus");
//   - windows off screen are not drawn (their content stays mounted but hidden); at very small zoom a window is just
//     its title bar (a lightweight placeholder);
//   - the layout (windows, positions, sizes, view) is saved and restored by the caller (`serialize` / `restore`).
//
// The board knows nothing about objects or events: a window's `kind` is drawn by a renderer the caller registers.
// ------------------------------------------------------------
import { h } from '../../ui';

export const WORLD = 5000;
export const MIN_ZOOM = 0.08;
export const MAX_ZOOM = 2.5;
/** Under this zoom a window is only its title bar (GAME TUNING). */
export const PLACEHOLDER_ZOOM = 0.28;
/** The most a double-tapped title zooms in: readable, never blown up (GAME TUNING). */
const FOCUS_MAX_ZOOM = 1.6;

export interface WinSpec {
  id: string;
  kind: string;
  /** What the window is about (a node's id), if anything. */
  ref?: string;
  x: number; y: number; w: number; h: number;
  /** 🔗 The window this one is drawn connected to (a line on the board: an editor relationship, nothing that runs). */
  link?: string;
  /** Maximized: it fills the board's screen (its own rectangle is kept). */
  max?: boolean;
  /** Folded to its title bar. */
  fold?: boolean;
}

export interface WinKind {
  /** The title, with its icon first ("🧱 Player"). */
  title(spec: WinSpec): string;
  /** Draw the window's content into `body` (called again when the project changes). */
  render(body: HTMLElement, spec: WinSpec): void;
  minW?: number; live?: boolean; minH?: number;
  /** A colour for its connecting lines. */
  color?: string;
}

export interface BoardSave {
  view: { x: number; y: number; z: number };
  wins: WinSpec[];
  order: string[];
  recent: string[];
}

interface Live { spec: WinSpec; el: HTMLElement; titleEl: HTMLElement; body: HTMLElement; maxBtn: HTMLElement; dirty: boolean; off: boolean }

export class Board {
  readonly el: HTMLElement;
  private world: HTMLElement;
  private lines: SVGSVGElement;
  private wins = new Map<string, Live>();
  /** Back to front. */
  private order: string[] = [];
  recent: string[] = [];
  view = { x: 0, y: 0, z: 1 };
  private kinds = new Map<string, WinKind>();
  private pts = new Map<number, { x: number; y: number }>();
  private pinch: { d: number; z: number; wx: number; wy: number } | null = null;
  private pan: { id: number; sx: number; sy: number; vx: number; vy: number } | null = null;
  private raf = 0;
  /** Called whenever the layout changes (the caller saves it, the dock redraws). */
  onLayout: () => void = () => {};
  /** Called when the view moves (the mini-map follows). */
  onView: () => void = () => {};
  /** a window went full-screen (Focus) or came back */
  onMax: () => void = () => {};
  private zoomTimer = 0;

  constructor() {
    this.lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as SVGSVGElement;
    this.lines.setAttribute('class', 'ws-lines');
    this.lines.setAttribute('width', String(WORLD)); this.lines.setAttribute('height', String(WORLD));
    this.world = h('div', { class: 'ws-world', style: { width: `${WORLD}px`, height: `${WORLD}px` } });
    this.world.appendChild(this.lines);
    this.el = h('div', { class: 'ws-board', tabindex: -1 }, this.world);
    this.el.addEventListener('pointerdown', (e) => this.down(e));
    this.el.addEventListener('pointermove', (e) => this.move(e));
    this.el.addEventListener('pointerup', (e) => this.up(e));
    this.el.addEventListener('pointercancel', (e) => this.up(e));
    this.el.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    // (iOS Safari reports a pinch as gesture events even over a window's own scrolling content)
    let gz = 1;
    this.el.addEventListener('gesturestart', (e) => { e.preventDefault(); gz = this.view.z; });
    this.el.addEventListener('gesturechange', (e) => { e.preventDefault(); const r = this.el.getBoundingClientRect(); const g = e as unknown as { scale: number; clientX?: number; clientY?: number }; this.zoomAt(gz * g.scale, (g.clientX ?? r.left + r.width / 2) - r.left, (g.clientY ?? r.top + r.height / 2) - r.top); });
    this.el.addEventListener('gestureend', (e) => e.preventDefault());
    new ResizeObserver(() => this.cull()).observe(this.el);
    this.apply();
  }

  register(kind: string, def: WinKind) { this.kinds.set(kind, def); }

  // ---------- the view ----------
  get size() { const r = this.el.getBoundingClientRect(); return { w: r.width || 800, h: r.height || 400 }; }

  setView(x: number, y: number, z: number) {
    const { w, h: hh } = this.size;
    z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
    // (the board can't be lost: some of it is always in view)
    const keep = 90;
    x = Math.max(keep - WORLD * z, Math.min(w - keep, x));
    y = Math.max(keep - WORLD * z, Math.min(hh - keep, y));
    this.view = { x, y, z };
    this.apply();
  }
  private apply() {
    this.world.style.transform = `translate(${this.view.x}px, ${this.view.y}px) scale(${this.view.z})`;
    this.world.classList.toggle('ws-lod', this.view.z < PLACEHOLDER_ZOOM);
    this.el.style.setProperty('--ws-z', String(this.view.z));
    if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.cull(); this.onView(); });
  }
  zoomAt(z: number, sx: number, sy: number) {
    z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
    const wx = (sx - this.view.x) / this.view.z, wy = (sy - this.view.y) / this.view.z;
    this.setView(sx - wx * z, sy - wy * z, z);
    this.saveSoon();
  }
  /** Which board point is at the middle of the screen. */
  centre() { const { w, h: hh } = this.size; return { x: (w / 2 - this.view.x) / this.view.z, y: (hh / 2 - this.view.y) / this.view.z }; }
  /** Zoom and pan so a rectangle (board pixels) fills the screen, with a margin. */
  fitRect(x: number, y: number, w: number, hh: number, maxZ = FOCUS_MAX_ZOOM, pad = 14) {
    const s = this.size;
    const z = Math.max(MIN_ZOOM, Math.min(maxZ, (s.w - pad * 2) / w, (s.h - pad * 2) / hh));
    this.setView(s.w / 2 - (x + w / 2) * z, s.h / 2 - (y + hh / 2) * z, z);
    this.saveSoon();
  }
  fitAll() {
    const ws = [...this.wins.values()].map((l) => l.spec);
    if (!ws.length) { this.setView(40, 40, 1); return; }
    const x0 = Math.min(...ws.map((w) => w.x)), y0 = Math.min(...ws.map((w) => w.y));
    const x1 = Math.max(...ws.map((w) => w.x + w.w)), y1 = Math.max(...ws.map((w) => w.y + (w.fold ? 24 : w.h)));
    this.fitRect(x0, y0, x1 - x0, y1 - y0, 1);
  }
  /** Bring one window into view (zoom kept if it is readable, else a readable zoom). */
  reveal(id: string) {
    const l = this.wins.get(id); if (!l) return;
    const sp = l.spec, s = this.size, z = this.view.z;
    const sx = sp.x * z + this.view.x, sy = sp.y * z + this.view.y;
    const inView = sx >= 0 && sy >= 0 && sx + sp.w * z <= s.w && sy + 24 * z <= s.h && z >= 0.5;
    if (!inView) this.fitRect(sp.x, sp.y, sp.w, sp.fold ? 24 : sp.h, Math.max(Math.min(z, 1), 0.6) > 0.6 ? 1 : 0.9);
    this.focus(id);
  }

  // ---------- pointers ----------
  private onEmpty(t: EventTarget | null) { return t === this.el || t === this.world || t === this.lines || (t as Element | null)?.classList?.contains('ws-lines-hit'); }
  private down(e: PointerEvent) {
    this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pts.size === 2) { this.startPinch(); return; }
    if (this.pts.size > 2) return;
    if (this.onEmpty(e.target) && !this.pinch) {
      this.pan = { id: e.pointerId, sx: e.clientX, sy: e.clientY, vx: this.view.x, vy: this.view.y };
      try { this.el.setPointerCapture(e.pointerId); } catch { /* */ }
      this.el.classList.add('ws-panning');
    }
  }
  private move(e: PointerEvent) {
    if (this.pts.has(e.pointerId)) this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pinch && this.pts.size >= 2) {
      const [a, b] = [...this.pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const r = this.el.getBoundingClientRect();
      const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
      const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.pinch.z * d / this.pinch.d));
      this.setView(mx - this.pinch.wx * z, my - this.pinch.wy * z, z);
      return;
    }
    if (this.pan && e.pointerId === this.pan.id) {
      this.setView(this.pan.vx + e.clientX - this.pan.sx, this.pan.vy + e.clientY - this.pan.sy, this.view.z);
    }
  }
  private up(e: PointerEvent) {
    this.pts.delete(e.pointerId);
    if (this.pinch && this.pts.size < 2) { this.pinch = null; this.saveSoon(); }
    if (this.pan && e.pointerId === this.pan.id) { this.pan = null; this.el.classList.remove('ws-panning'); this.saveSoon(); }
  }
  private startPinch() {
    this.pan = null; this.el.classList.remove('ws-panning');
    const [a, b] = [...this.pts.values()];
    const r = this.el.getBoundingClientRect();
    const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
    this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: this.view.z, wx: (mx - this.view.x) / this.view.z, wy: (my - this.view.y) / this.view.z };
  }
  private wheel(e: WheelEvent) {
    const overWin = !!(e.target as HTMLElement | null)?.closest?.('.ws-win:not(.ws-max)');
    // (over a window the wheel scrolls its content; Ctrl + wheel, or a trackpad pinch, zooms anywhere)
    if (overWin && !e.ctrlKey) return;
    e.preventDefault();
    const r = this.el.getBoundingClientRect();
    const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016));
    this.zoomAt(this.view.z * k, e.clientX - r.left, e.clientY - r.top);
  }

  // ---------- windows ----------
  has(id: string) { return this.wins.has(id); }
  get(id: string) { return this.wins.get(id)?.spec; }
  all(): WinSpec[] { return this.order.map((id) => this.wins.get(id)!.spec); }
  titleOf(spec: WinSpec) { return this.kinds.get(spec.kind)?.title(spec) ?? spec.kind; }

  /** Open a window, or bring the one that is already open (same id) into view: never a duplicate. */
  open(spec: WinSpec, reveal = true): WinSpec {
    const had = this.wins.get(spec.id);
    if (had) { if (reveal) this.reveal(spec.id); return had.spec; }
    const kind = this.kinds.get(spec.kind);
    const titleEl = h('span', { class: 'ws-t' });
    const maxBtn = h('button', { class: 'ws-b', type: 'button', title: 'Fill the screen / restore', 'aria-label': 'Maximize or restore', onclick: () => this.toggleMax(spec.id) }, '▢');
    const foldBtn = h('button', { class: 'ws-b', type: 'button', title: 'Fold to its title', 'aria-label': 'Fold', onclick: () => this.toggleFold(spec.id) }, '–');
    const closeBtn = h('button', { class: 'ws-b ws-x', type: 'button', title: 'Close', 'aria-label': 'Close window', onclick: () => this.close(spec.id) }, '✕');
    const bar = h('div', { class: 'ws-bar' }, titleEl, h('span', { class: 'ws-btns' }, foldBtn, maxBtn, closeBtn));
    const body = h('div', { class: 'ws-body' });
    const rz = h('div', { class: 'ws-rz', 'aria-label': 'Resize window' });
    const ph = h('div', { class: 'ws-ph' });
    const el = h('div', { class: 'ws-win', 'data-id': spec.id, 'data-kind': spec.kind }, bar, body, rz, ph);
    el.addEventListener('pointerdown', () => this.focus(spec.id), true);
    this.dragTitle(bar, spec.id);
    this.resizer(rz, spec.id, kind);
    bar.addEventListener('dblclick', (e) => { if ((e.target as HTMLElement).closest('button')) return; this.focusFit(spec.id); });
    const live: Live = { spec, el, titleEl, body, maxBtn, dirty: true, off: false };
    this.wins.set(spec.id, live); this.order.push(spec.id);
    this.world.appendChild(el);
    this.place(live);
    this.draw(live);
    this.focus(spec.id, false);
    if (reveal) this.reveal(spec.id);
    this.relink(); this.cull(); this.changed();
    return spec;
  }
  private place(l: Live) {
    const s = l.spec;
    l.el.style.left = `${s.x}px`; l.el.style.top = `${s.y}px`; l.el.style.width = `${s.w}px`; l.el.style.height = s.fold ? '' : `${s.h}px`;
    l.el.classList.toggle('ws-fold', !!s.fold);
  }
  private draw(l: Live) {
    const kind = this.kinds.get(l.spec.kind);
    l.titleEl.textContent = kind ? kind.title(l.spec) : l.spec.kind;
    l.el.querySelector<HTMLElement>('.ws-ph')!.textContent = kind ? kind.title(l.spec) : '';
    if (l.off) { l.dirty = true; return; }
    // (a window being typed in is left alone: drawing it again would drop the caret and the keyboard)
    if (kind?.live && l.body.contains(document.activeElement) && document.activeElement?.tagName === 'TEXTAREA') return;
    const sc = l.body.querySelector<HTMLElement>('.inspector-body')?.scrollTop ?? l.body.scrollTop;
    kind?.render(l.body, l.spec);
    const ib = l.body.querySelector<HTMLElement>('.inspector-body');
    if (ib) ib.scrollTop = sc; else l.body.scrollTop = sc;
    l.dirty = false;
  }
  /** The project changed: windows on screen are drawn again, the others when they come into view. */
  refresh() {
    for (const l of this.wins.values()) {
      const k = this.kinds.get(l.spec.kind);
      // (a window whose node is gone closes itself)
      if (!k) continue;
      this.draw(l);
    }
  }
  /** Re-title (a name changed) without redrawing the content. */
  retitle() { for (const l of this.wins.values()) { const k = this.kinds.get(l.spec.kind); if (k) l.titleEl.textContent = k.title(l.spec); } }
  close(id: string) {
    const l = this.wins.get(id); if (!l) return;
    l.el.remove(); this.wins.delete(id);
    this.order = this.order.filter((x) => x !== id);
    for (const w of this.wins.values()) if (w.spec.link === id) w.spec.link = undefined;
    this.relink(); this.changed();
  }
  closeWhere(f: (s: WinSpec) => boolean) { for (const s of this.all()) if (f(s)) this.close(s.id); }
  focus(id: string, restack = true) {
    const l = this.wins.get(id); if (!l) return;
    this.recent = [id, ...this.recent.filter((x) => x !== id)].slice(0, 12);
    if (restack && this.order[this.order.length - 1] !== id) {
      this.order = this.order.filter((x) => x !== id); this.order.push(id);
      this.order.forEach((x, i) => { this.wins.get(x)!.el.style.zIndex = String(i + 1); });
    } else l.el.style.zIndex = String(this.order.indexOf(id) + 1);
    for (const w of this.wins.values()) w.el.classList.toggle('ws-focus', w === l);
    this.onLayout();
  }
  get focused(): string | null { for (const [id, l] of this.wins) if (l.el.classList.contains('ws-focus')) return id; return null; }
  focusFit(id: string) {
    const l = this.wins.get(id); if (!l) return;
    this.focus(id);
    this.fitRect(l.spec.x, l.spec.y, l.spec.w, l.spec.fold ? 24 : l.spec.h);
  }
  toggleFold(id: string) {
    const l = this.wins.get(id); if (!l) return;
    l.spec.fold = !l.spec.fold; this.place(l); this.relink(); this.changed();
  }
  /** the window that is in Focus now (full screen), if any */
  get maxed(): string | null { for (const w of this.wins.values()) if (w.spec.max) return w.spec.id; return null; }
  toggleMax(id: string) {
    const l = this.wins.get(id); if (!l) return;
    for (const w of this.wins.values()) if (w !== l && w.spec.max) this.setMax(w, false);
    this.setMax(l, !l.spec.max);
    this.focus(id); this.changed();
  }
  private setMax(l: Live, on: boolean) {
    l.spec.max = on;
    l.el.classList.toggle('ws-max', on);
    l.maxBtn.textContent = on ? '❐' : '▢';
    // (a maximized window is lifted out of the zoomed layer so it fills the real screen, at full size)
    if (on) { this.el.appendChild(l.el); l.el.style.cssText = ''; } else { this.world.appendChild(l.el); this.place(l); }
    this.el.classList.toggle('ws-has-max', [...this.wins.values()].some((w) => w.spec.max));
    this.cull(); this.onMax();
  }

  private dragTitle(bar: HTMLElement, id: string) {
    let st: { px: number; py: number; ox: number; oy: number; id: number } | null = null;
    bar.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button') || this.pts.size > 0 && !this.pts.has(e.pointerId)) return;
      const l = this.wins.get(id)!; if (l.spec.max) return;
      st = { px: e.clientX, py: e.clientY, ox: l.spec.x, oy: l.spec.y, id: e.pointerId };
      bar.setPointerCapture(e.pointerId); e.stopPropagation(); this.pts.delete(e.pointerId);
      this.focus(id);
    });
    bar.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.id) return;
      const l = this.wins.get(id)!, z = this.view.z;
      l.spec.x = Math.max(0, Math.min(WORLD - 60, st.ox + (e.clientX - st.px) / z));
      l.spec.y = Math.max(0, Math.min(WORLD - 30, st.oy + (e.clientY - st.py) / z));
      this.place(l); this.relink(); this.onView();
    });
    const end = (e: PointerEvent) => { if (st && e.pointerId === st.id) { st = null; this.changed(); } };
    bar.addEventListener('pointerup', end); bar.addEventListener('pointercancel', end);
    bar.addEventListener('pointerdown', (e) => e.stopPropagation(), false);
  }
  private resizer(rz: HTMLElement, id: string, kind?: WinKind) {
    let st: { px: number; py: number; w: number; h: number; id: number } | null = null;
    rz.addEventListener('pointerdown', (e) => {
      const l = this.wins.get(id)!;
      st = { px: e.clientX, py: e.clientY, w: l.spec.w, h: l.spec.h, id: e.pointerId };
      rz.setPointerCapture(e.pointerId); e.stopPropagation(); this.pts.delete(e.pointerId); this.focus(id);
    });
    rz.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.id) return;
      const l = this.wins.get(id)!, z = this.view.z, k = this.kinds.get(l.spec.kind) ?? kind;
      l.spec.w = Math.max(k?.minW ?? 160, Math.min(2400, st.w + (e.clientX - st.px) / z));
      l.spec.h = Math.max(k?.minH ?? 90, Math.min(2400, st.h + (e.clientY - st.py) / z));
      this.place(l); this.relink(); this.onView();
    });
    const end = (e: PointerEvent) => { if (st && e.pointerId === st.id) { st = null; this.changed(); } };
    rz.addEventListener('pointerup', end); rz.addEventListener('pointercancel', end);
  }

  // ---------- connections ----------
  /** 🔗 Lines between windows that belong together (Object → Events → Code): drawn from the layout, never read by the game. */
  relink() {
    const ns = 'http://www.w3.org/2000/svg';
    this.lines.replaceChildren();
    for (const l of this.wins.values()) {
      const to = l.spec.link ? this.wins.get(l.spec.link) : undefined;
      if (!to) continue;
      const a = l.spec, b = to.spec;
      const ah = a.fold ? 24 : a.h, bh = b.fold ? 24 : b.h;
      // (from the side of one that faces the other)
      const right = b.x >= a.x + a.w - 20;
      const x1 = right ? a.x + a.w : a.x + a.w / 2, y1 = right ? a.y + 12 : a.y + ah;
      const x2 = right ? b.x : b.x + b.w / 2, y2 = right ? b.y + 12 : b.y;
      const dx = right ? Math.max(40, (x2 - x1) / 2) : 0, dy = right ? 0 : Math.max(40, (y2 - y1) / 2);
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', `M${x1},${y1} C${x1 + dx},${y1 + dy} ${x2 - dx},${y2 - dy} ${x2},${y2}`);
      p.setAttribute('class', 'ws-line');
      p.style.stroke = this.kinds.get(a.kind)?.color ?? '#3d8bff';
      this.lines.appendChild(p);
      void bh;
    }
  }

  // ---------- drawing only what is seen ----------
  cull() {
    const s = this.size, z = this.view.z, v = this.view;
    for (const l of this.wins.values()) {
      if (l.spec.max) { l.off = false; if (l.dirty) this.draw(l); continue; }
      const sx = l.spec.x * z + v.x, sy = l.spec.y * z + v.y;
      const sw = l.spec.w * z, sh = (l.spec.fold ? 24 : l.spec.h) * z;
      const off = sx > s.w + 40 || sy > s.h + 40 || sx + sw < -40 || sy + sh < -40;
      if (off !== l.off) { l.off = off; l.el.classList.toggle('ws-off', off); }
      if (!off && l.dirty && z >= PLACEHOLDER_ZOOM) this.draw(l);
    }
  }

  // ---------- keeping the layout ----------
  private saveT = 0;
  private saveSoon() { clearTimeout(this.saveT); this.saveT = window.setTimeout(() => this.onLayout(), 250); }
  private changed() { this.onLayout(); this.cull(); this.onView(); }

  serialize(): BoardSave {
    return { view: { ...this.view }, wins: this.all().map((s) => ({ ...s })), order: [...this.order], recent: [...this.recent] };
  }
  restore(save: BoardSave | null | undefined, keep: (s: WinSpec) => boolean = () => true) {
    for (const id of [...this.wins.keys()]) this.close(id);
    if (!save) return;
    for (const s of save.wins ?? []) {
      if (!this.kinds.has(s.kind) || !keep(s)) continue;
      this.open({ ...s, max: false }, false);
    }
    this.recent = (save.recent ?? []).filter((id) => this.wins.has(id));
    const ordered = (save.order ?? []).filter((id) => this.wins.has(id));
    this.order = [...ordered, ...this.order.filter((id) => !ordered.includes(id))];
    this.order.forEach((x, i) => { this.wins.get(x)!.el.style.zIndex = String(i + 1); });
    this.setView(save.view?.x ?? 0, save.view?.y ?? 0, save.view?.z ?? 1);
    for (const s of save.wins ?? []) if (s.max && this.wins.has(s.id)) this.setMax(this.wins.get(s.id)!, true);
    this.relink();
  }

  /** 🧲 Arrange every window in rows round where the screen is looking (Object, then its Events, then the rest). */
  arrange() {
    const s = this.size, z = this.view.z;
    const c = this.centre();
    const wins = this.all().filter((w) => !w.max);
    if (!wins.length) return;
    const maxRow = Math.max(500, s.w / Math.max(z, 0.5));
    let x = Math.max(0, c.x - maxRow / 2), y = Math.max(0, c.y - (s.h / z) / 2), rowH = 0;
    const x0 = x;
    for (const w of wins) {
      if (x - x0 + w.w > maxRow && x > x0) { x = x0; y += rowH + 24; rowH = 0; }
      w.x = Math.min(WORLD - w.w, x); w.y = Math.min(WORLD - 40, y);
      x += w.w + 24; rowH = Math.max(rowH, w.fold ? 24 : w.h);
      this.place(this.wins.get(w.id)!);
    }
    this.relink(); this.fitAll(); this.changed();
  }
}
