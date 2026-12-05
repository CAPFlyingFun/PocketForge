// spritePainter.ts
// ------------------------------------------------------------
// 🎨 THE SPRITE PAINTER: a built-in pixel-art editor (like GameMaker's
// sprite editor). A full-screen overlay: tools on the left, the picture in
// the middle, colours + options on the right, name / size / undo / save on top.
//
//   openSpritePainter({ onSave: (url, name, w, h) => addAsset(...) })
//
// The picture lives in one ImageData (exact RGBA, no smoothing), so what
// you paint is exactly what is saved. Pointer events: touch, pen, mouse.
// Two fingers pinch-zoom and pan; the ✋ tool pans with one finger.
// ------------------------------------------------------------

import { h } from '../ui';

export interface PainterOptions {
  name?: string;
  dataUrl?: string;
  w?: number;
  h?: number;
  title?: string;
  onSave: (dataUrl: string, name: string, w: number, h: number) => void;
}

type Tool = 'pencil' | 'eraser' | 'fill' | 'line' | 'rect' | 'ellipse' | 'picker' | 'move';
type RGBA = [number, number, number, number];

const TOOLS: [Tool, string, string][] = [
  ['pencil', '✏️', 'Pencil (B)'], ['eraser', '🧽', 'Eraser (E)'], ['fill', '🪣', 'Fill (G)'],
  ['line', '📏', 'Line (L)'], ['rect', '▭', 'Rectangle (R)'], ['ellipse', '◯', 'Ellipse (O)'],
  ['picker', '💧', 'Colour picker (I)'], ['move', '✋', 'Move the view (M)'],
];
const SIZES = [16, 32, 48, 64, 128, 256];
const PALETTE = [
  '', '#000000', '#ffffff', '#7f7f7f', '#c3c3c3', '#880015', '#ed1c24', '#ff7f27',
  '#ffc90e', '#fff200', '#b5e61d', '#22b14c', '#00a2e8', '#3f48cc', '#a349a4', '#ffaec9',
  '#b97a57', '#5b3a1e', '#1b4d3e', '#7092be', '#ff5ea8', '#40e0d0', '#2d2d44', '#f5deb3',
];
const MAX_HISTORY = 100;
const MAX_SIDE = 1024;

// 🎨 the styles, added once
const CSS = `
.sp-root{position:fixed;inset:0;z-index:1000;padding:var(--st,0px) var(--sr,0px) var(--sb,0px) var(--sl,0px);display:flex;flex-direction:column;background:#14161c;color:#e8eaf0;font:13px system-ui,sans-serif;user-select:none;-webkit-user-select:none;touch-action:manipulation}
.sp-root *{box-sizing:border-box}
.sp-top{display:flex;gap:6px;align-items:center;padding:4px 6px;background:#1a1d24;border-bottom:1px solid #262a34;white-space:nowrap;flex:none;min-height:48px}
.sp-top-scroll{flex:1 1 auto;min-width:0;overflow-x:auto;display:flex;gap:6px;align-items:center}
.sp-top-scroll>*{flex:none}
.sp-top>*{flex:none}
.sp-top>.sp-top-scroll{flex:1 1 0}
.sp-body{flex:1;display:flex;min-height:0}
.sp-tools{display:flex;flex-wrap:wrap;align-content:flex-start;gap:4px;padding:4px;width:96px;background:#1a1d24;border-right:1px solid #262a34;overflow-y:auto;flex:none}
.sp-side{width:190px;background:#1a1d24;border-left:1px solid #262a34;overflow-y:auto;padding:6px;flex:none}
.sp-view{flex:1;position:relative;overflow:hidden;touch-action:none;background:#0d0e12;cursor:crosshair;min-width:0}
.sp-btn{min-width:40px;height:40px;padding:0 10px;border-radius:8px;border:1px solid #262a34;background:#232733;color:#e8eaf0;font-size:15px;cursor:pointer}
.sp-btn.on{background:#3b82f6;border-color:#3b82f6}
.sp-btn:disabled{opacity:.35}
.sp-btn.sp-tool{width:40px;padding:0;font-size:20px}
.sp-in{height:36px;border-radius:8px;border:1px solid #262a34;background:#0d0e12;color:#e8eaf0;padding:0 6px;font-size:14px}
.sp-in.n{width:56px}
.sp-lbl{font-size:11px;opacity:.7;margin:6px 0 3px}
.sp-pal{display:flex;flex-wrap:wrap;gap:3px}
.sp-sw{width:26px;height:26px;border-radius:5px;border:2px solid #262a34;cursor:pointer;background-clip:padding-box}
.sp-sw.on{border-color:#3b82f6}
.sp-checker{background-color:#fff;background-image:linear-gradient(45deg,#bbb 25%,transparent 25%,transparent 75%,#bbb 75%),linear-gradient(45deg,#bbb 25%,transparent 25%,transparent 75%,#bbb 75%);background-size:12px 12px;background-position:0 0,6px 6px}
.sp-art{position:absolute;left:0;top:0;transform-origin:0 0}
.sp-art canvas{position:absolute;left:0;top:0;width:100%;height:100%;image-rendering:pixelated}
.sp-grid{position:absolute;left:0;top:0;pointer-events:none}
.sp-range{width:100%;height:28px}
.sp-row{display:flex;gap:4px;align-items:center;flex-wrap:wrap}
.sp-cur{width:100%;height:30px;border-radius:6px;border:1px solid #262a34;margin-bottom:4px}
.sp-info{font-size:11px;opacity:.7;margin-left:4px}
/* upright phone: colours on top, the picture in the middle, tools along the bottom (both always clear of the notch and home bar) */
@media (orientation:portrait) and (max-width:700px){
.sp-body{flex-direction:column}
.sp-side{order:1;width:auto;max-height:30%;border-left:0;border-bottom:1px solid #262a34}
.sp-view{order:2}
.sp-tools{order:3;width:auto;flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;border-right:0;border-top:1px solid #262a34;padding:4px 6px}
.sp-tools>*{flex:none}
}
`;

export function openSpritePainter(opts: PainterOptions): void {
  if (!document.getElementById('sp-style')) {
    const st = document.createElement('style');
    st.id = 'sp-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  // ---------- 🧠 state ----------
  let W = clampSide(opts.w ?? 32), H = clampSide(opts.h ?? 32);
  let img = new ImageData(W, H);
  const art = document.createElement('canvas');   // the picture itself
  const over = document.createElement('canvas');  // nothing here yet but kept for shape previews
  void over;
  const actx = art.getContext('2d')!;
  let tool: Tool = 'pencil';
  let prevTool: Tool = 'pencil';
  let colour: RGBA = [0, 0, 0, 255];
  let alpha = 255;
  let size = 1;
  let mirrorX = false, mirrorY = false, grid = true, filled = false;
  let resizeMode: 'keep' | 'scale' = 'keep';
  let zoom = 8, ox = 0, oy = 0;
  let recent: RGBA[] = [];
  const hist: ImageData[] = [];
  let hi = -1;
  let dirty = false;

  // ---------- 🧱 pieces ----------
  const nameIn = h('input', { class: 'sp-in', value: opts.name ?? 'sprite', placeholder: 'name', style: { width: '110px' }, spellcheck: false, autocapitalize: 'off' }) as HTMLInputElement;
  nameIn.addEventListener('input', () => { dirty = true; });
  const wIn = h('input', { class: 'sp-in n', type: 'number', inputmode: 'numeric', min: 1, max: MAX_SIDE }) as HTMLInputElement;
  const hIn = h('input', { class: 'sp-in n', type: 'number', inputmode: 'numeric', min: 1, max: MAX_SIDE }) as HTMLInputElement;
  const presetSel = h('select', { class: 'sp-in', 'aria-label': 'Size presets', onchange: () => {
    const v = Number(presetSel.value); if (v) { applySize(v, v); } presetSel.value = '';
  } },
    h('option', { value: '' }, 'Size…'), SIZES.map((s) => h('option', { value: s }, `${s}×${s}`))) as HTMLSelectElement;
  const modeSel = h('select', { class: 'sp-in', 'aria-label': 'Resize mode', onchange: () => { resizeMode = modeSel.value as any; } },
    h('option', { value: 'keep' }, 'Resize: keep'), h('option', { value: 'scale' }, 'Resize: scale')) as HTMLSelectElement;
  const undoBtn = h('button', { class: 'sp-btn', onclick: () => undo() }, '↩') as HTMLButtonElement;
  const redoBtn = h('button', { class: 'sp-btn', onclick: () => redo() }, '↪') as HTMLButtonElement;
  const info = h('span', { class: 'sp-info' }, '');

  const view = h('div', { class: 'sp-view' }) as HTMLDivElement;
  const artBox = h('div', { class: 'sp-art sp-checker' }, art) as HTMLDivElement;
  const gridCv = h('canvas', { class: 'sp-grid' }) as HTMLCanvasElement;
  view.append(artBox, gridCv);

  const toolBtns = new Map<Tool, HTMLButtonElement>();
  const toolCol = h('div', { class: 'sp-tools' });
  for (const [t, ic, tip] of TOOLS) {
    const b = h('button', { class: 'sp-btn sp-tool', title: tip, 'aria-label': tip, onclick: () => setTool(t) }, ic) as HTMLButtonElement;
    toolBtns.set(t, b);
    toolCol.appendChild(b);
  }
  const filledBtn = h('button', { class: 'sp-btn sp-tool', title: 'Shapes: outline / filled', onclick: () => { filled = !filled; sync(); } }, '▣') as HTMLButtonElement;
  const gridBtn = h('button', { class: 'sp-btn sp-tool', title: 'Pixel grid', onclick: () => { grid = !grid; sync(); drawGrid(); } }, '#') as HTMLButtonElement;
  const mxBtn = h('button', { class: 'sp-btn sp-tool', title: 'Mirror left/right', onclick: () => { mirrorX = !mirrorX; sync(); } }, '⇋') as HTMLButtonElement;
  const myBtn = h('button', { class: 'sp-btn sp-tool', title: 'Mirror up/down', onclick: () => { mirrorY = !mirrorY; sync(); } }, '⇅') as HTMLButtonElement;
  const zin = h('button', { class: 'sp-btn sp-tool', title: 'Zoom in', onclick: () => zoomBy(1.5) }, '＋');
  const zout = h('button', { class: 'sp-btn sp-tool', title: 'Zoom out', onclick: () => zoomBy(1 / 1.5) }, '－');
  const zfit = h('button', { class: 'sp-btn sp-tool', title: 'Fit', onclick: () => fit() }, '⛶');
  toolCol.append(filledBtn, gridBtn, mxBtn, myBtn, zin, zout, zfit);

  // colours
  const curSw = h('div', { class: 'sp-cur sp-checker' }) as HTMLDivElement;
  const curFill = h('div', { style: { width: '100%', height: '100%', borderRadius: '5px' } }) as HTMLDivElement;
  curSw.appendChild(curFill);
  const colIn = h('input', { type: 'color', value: '#000000', style: { width: '48px', height: '36px', border: '0', background: 'none' }, oninput: () => {
    const c = hexRgb(colIn.value); colour = [c[0], c[1], c[2], alpha || 255]; if (alpha === 0) alpha = 255; sync();
  }, onchange: () => pushRecent() }) as HTMLInputElement;
  const alphaIn = h('input', { class: 'sp-range', type: 'range', min: 0, max: 255, value: 255, oninput: () => { alpha = Number(alphaIn.value); colour[3] = alpha; sync(); } }) as HTMLInputElement;
  const sizeIn = h('input', { class: 'sp-range', type: 'range', min: 1, max: 8, value: 1, oninput: () => { size = Number(sizeIn.value); sync(); } }) as HTMLInputElement;
  const sizeLbl = h('div', { class: 'sp-lbl' }, '');
  const alphaLbl = h('div', { class: 'sp-lbl' }, '');
  const palBox = h('div', { class: 'sp-pal' });
  const recentBox = h('div', { class: 'sp-pal' });
  const swatch = (c: RGBA, onPick: () => void) => h('div', { class: 'sp-sw sp-checker', onclick: onPick, style: {} }, h('div', { style: { width: '100%', height: '100%', background: c[3] ? rgbaCss(c) : 'transparent', position: 'relative' } }, c[3] ? null : h('div', { style: { position: 'absolute', inset: '0', color: '#e33', textAlign: 'center', fontSize: '16px', lineHeight: '22px' } }, '∅')));
  for (const hex of PALETTE) {
    const c: RGBA = hex ? [...hexRgb(hex), 255] as RGBA : [0, 0, 0, 0];
    palBox.appendChild(swatch(c, () => setColour(c)));
  }
  const side = h('div', { class: 'sp-side' },
    curSw, h('div', { class: 'sp-row' }, colIn, h('span', { class: 'sp-info' }, 'custom')),
    alphaLbl, alphaIn, h('div', { class: 'sp-lbl' }, 'Palette'), palBox,
    h('div', { class: 'sp-lbl' }, 'Recent'), recentBox, sizeLbl, sizeIn);

  const root = h('div', { class: 'sp-root' },
    h('div', { class: 'sp-top' },
      // (the name and size scroll sideways; undo, Cancel and Save always in reach)
      h('div', { class: 'sp-top-scroll' },
        h('b', null, opts.title ?? '🎨 Sprite painter'), nameIn, presetSel, wIn, '×', hIn,
        h('button', { class: 'sp-btn', onclick: () => applySize(clampSide(Number(wIn.value) || W), clampSide(Number(hIn.value) || H)) }, 'Set'),
        modeSel, info),
      undoBtn, redoBtn,
      h('button', { class: 'sp-btn', onclick: () => cancel() }, '✕'),
      h('button', { class: 'sp-btn on', onclick: () => save() }, '💾 Save')),
    h('div', { class: 'sp-body' }, toolCol, view, side));
  document.body.appendChild(root);

  // ---------- 🖌 pixels ----------
  const ix = (x: number, y: number) => (y * W + x) * 4;
  function put(x: number, y: number, c: RGBA) {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = ix(x, y), d = img.data;
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3];
  }
  /** One pixel, plus its mirror images. */
  function setPx(x: number, y: number, c: RGBA) {
    put(x, y, c);
    if (mirrorX) put(W - 1 - x, y, c);
    if (mirrorY) put(x, H - 1 - y, c);
    if (mirrorX && mirrorY) put(W - 1 - x, H - 1 - y, c);
  }
  /** The brush: a size×size square around the point. */
  function stamp(x: number, y: number, c: RGBA) {
    const o = Math.floor(size / 2);
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) setPx(x - o + dx, y - o + dy, c);
  }
  function line(x0: number, y0: number, x1: number, y1: number, c: RGBA) {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      stamp(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  function rect(x0: number, y0: number, x1: number, y1: number, c: RGBA) {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1);
    for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) {
      const edge = x - ax < size || bx - x < size || y - ay < size || by - y < size;
      if (filled || edge) setPx(x, y, c);
    }
  }
  function ellipse(x0: number, y0: number, x1: number, y1: number, c: RGBA) {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1) + 1, ay = Math.min(y0, y1), by = Math.max(y0, y1) + 1;
    const cx = (ax + bx) / 2, cy = (ay + by) / 2, rx = (bx - ax) / 2, ry = (by - ay) / 2;
    const inside = (x: number, y: number, a: number, b: number) => a > 0 && b > 0 && ((x + 0.5 - cx) / a) ** 2 + ((y + 0.5 - cy) / b) ** 2 <= 1;
    for (let y = ay; y < by; y++) for (let x = ax; x < bx; x++) {
      if (inside(x, y, rx, ry) && (filled || !inside(x, y, rx - size, ry - size))) setPx(x, y, c);
    }
  }
  /** 4-way flood fill of the colour under the click. */
  function flood(sx: number, sy: number, c: RGBA) {
    if (sx < 0 || sy < 0 || sx >= W || sy >= H) return;
    const d = img.data, s = ix(sx, sy);
    const t = [d[s], d[s + 1], d[s + 2], d[s + 3]];
    if (t[0] === c[0] && t[1] === c[1] && t[2] === c[2] && t[3] === c[3]) return;
    const stack = [sx, sy];
    while (stack.length) {
      const y = stack.pop()!, x = stack.pop()!;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const i = ix(x, y);
      if (d[i] !== t[0] || d[i + 1] !== t[1] || d[i + 2] !== t[2] || d[i + 3] !== t[3]) continue;
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3];
      stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
    }
  }

  // ---------- 🖼 drawing the view ----------
  function paint() { actx.putImageData(img, 0, 0); }
  function layout() {
    artBox.style.width = `${W}px`;
    artBox.style.height = `${H}px`;
    artBox.style.transform = `translate(${ox}px,${oy}px) scale(${zoom})`;
    // (the checkerboard keeps a steady size on screen whatever the zoom)
    artBox.style.backgroundSize = `${12 / zoom}px ${12 / zoom}px`;
    artBox.style.backgroundPosition = `0 0,${6 / zoom}px ${6 / zoom}px`;
    drawGrid();
    info.textContent = `${W}×${H} · ${Math.round(zoom * 100)}%`;
  }
  function drawGrid() {
    const vw = view.clientWidth, vh = view.clientHeight;
    if (gridCv.width !== vw) gridCv.width = vw;
    if (gridCv.height !== vh) gridCv.height = vh;
    const g = gridCv.getContext('2d')!;
    g.clearRect(0, 0, vw, vh);
    if (!grid || zoom < 6) return;
    g.strokeStyle = 'rgba(128,128,128,.45)';
    g.lineWidth = 1;
    g.beginPath();
    const x0 = Math.max(0, Math.floor(-ox / zoom)), x1 = Math.min(W, Math.ceil((vw - ox) / zoom));
    const y0 = Math.max(0, Math.floor(-oy / zoom)), y1 = Math.min(H, Math.ceil((vh - oy) / zoom));
    for (let x = x0; x <= x1; x++) { const sx = Math.round(ox + x * zoom) + 0.5; g.moveTo(sx, oy + y0 * zoom); g.lineTo(sx, oy + y1 * zoom); }
    for (let y = y0; y <= y1; y++) { const sy = Math.round(oy + y * zoom) + 0.5; g.moveTo(ox + x0 * zoom, sy); g.lineTo(ox + x1 * zoom, sy); }
    g.stroke();
  }
  function fit() {
    const vw = view.clientWidth || 400, vh = view.clientHeight || 300;
    let z = Math.min(vw / W, vh / H) * 0.92;
    z = z >= 1 ? Math.floor(z) : z;
    zoom = clamp(z, 0.1, 64);
    ox = (vw - W * zoom) / 2;
    oy = (vh - H * zoom) / 2;
    layout();
  }
  function zoomAt(z: number, sx: number, sy: number) {
    z = clamp(z, 0.1, 64);
    const ax = (sx - ox) / zoom, ay = (sy - oy) / zoom;
    zoom = z; ox = sx - ax * z; oy = sy - ay * z;
    layout();
  }
  function zoomBy(f: number) { zoomAt(zoom * f, view.clientWidth / 2, view.clientHeight / 2); }

  // ---------- 🕘 history ----------
  const copyImg = () => new ImageData(new Uint8ClampedArray(img.data), W, H);
  function commit() {
    hist.length = hi + 1;
    hist.push(copyImg());
    if (hist.length > MAX_HISTORY) hist.shift();
    hi = hist.length - 1;
    dirty = true;
    sync();
  }
  function restore(s: ImageData) {
    const sizeChanged = s.width !== W || s.height !== H;
    W = s.width; H = s.height;
    img = new ImageData(new Uint8ClampedArray(s.data), W, H);
    art.width = W; art.height = H;
    paint();
    if (sizeChanged) fit(); else layout();
    sync();
  }
  function undo() { if (hi > 0) { hi--; restore(hist[hi]); dirty = true; } }
  function redo() { if (hi < hist.length - 1) { hi++; restore(hist[hi]); dirty = true; } }

  // ---------- 📐 size ----------
  function applySize(nw: number, nh: number) {
    if (nw === W && nh === H) return;
    const old = document.createElement('canvas');
    old.width = W; old.height = H;
    old.getContext('2d')!.putImageData(img, 0, 0);
    art.width = nw; art.height = nh;
    actx.imageSmoothingEnabled = false;
    actx.clearRect(0, 0, nw, nh);
    if (resizeMode === 'scale') actx.drawImage(old, 0, 0, nw, nh);
    else actx.drawImage(old, 0, 0);
    W = nw; H = nh;
    img = actx.getImageData(0, 0, W, H);
    fit();
    commit();
  }

  // ---------- 🎨 colour & tools ----------
  function setColour(c: RGBA) {
    colour = [...c] as RGBA;
    alpha = c[3];
    if (tool === 'eraser' || tool === 'picker' || tool === 'move') setTool(prevTool === 'eraser' || prevTool === 'picker' || prevTool === 'move' ? 'pencil' : prevTool);
    sync();
  }
  function pushRecent() {
    if (!colour[3]) return;
    recent = [colour, ...recent.filter((c) => c.join() !== colour.join())].slice(0, 10);
    recentBox.replaceChildren(...recent.map((c) => swatch(c, () => setColour(c))));
  }
  function setTool(t: Tool) {
    if (t !== 'picker' && t !== 'move') prevTool = t;
    tool = t;
    view.style.cursor = t === 'move' ? 'grab' : 'crosshair';
    sync();
  }
  /** Buttons, labels and the colour box say what the state is. */
  function sync() {
    for (const [t, b] of toolBtns) b.classList.toggle('on', t === tool);
    filledBtn.classList.toggle('on', filled);
    gridBtn.classList.toggle('on', grid);
    mxBtn.classList.toggle('on', mirrorX);
    myBtn.classList.toggle('on', mirrorY);
    undoBtn.disabled = hi <= 0;
    redoBtn.disabled = hi >= hist.length - 1;
    wIn.value = String(W); hIn.value = String(H);
    curFill.style.background = colour[3] ? rgbaCss(colour) : 'transparent';
    colIn.value = rgbHex(colour);
    alphaIn.value = String(colour[3]);
    alphaLbl.textContent = `Opacity ${Math.round(colour[3] / 2.55)}%`;
    sizeLbl.textContent = `Brush size ${size}`;
    sizeIn.value = String(size);
    drawGrid();
  }

  // ---------- 👆 pointers ----------
  const ptrs = new Map<number, { x: number; y: number }>();
  let stroke: { snap: Uint8ClampedArray; sx: number; sy: number; lx: number; ly: number } | null = null;
  let pan: { px: number; py: number; ox: number; oy: number } | null = null;
  let pinch: { d: number; z: number; ax: number; ay: number } | null = null;

  const local = (e: PointerEvent) => { const r = view.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const cell = (p: { x: number; y: number }) => ({ x: Math.floor((p.x - ox) / zoom), y: Math.floor((p.y - oy) / zoom) });
  const drawCol = (): RGBA => tool === 'eraser' ? [0, 0, 0, 0] : colour;

  function cancelStroke() {
    if (stroke) { img.data.set(stroke.snap); paint(); stroke = null; }
  }
  view.addEventListener('pointerdown', (e) => {
    view.setPointerCapture(e.pointerId);
    const p = local(e);
    ptrs.set(e.pointerId, p);
    if (ptrs.size === 2) {
      // ✌️ a second finger: undo the dab the first one made and switch to pinch / pan
      cancelStroke(); pan = null;
      const [a, b] = [...ptrs.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: zoom, ax: (mx - ox) / zoom, ay: (my - oy) / zoom };
      return;
    }
    if (ptrs.size > 2) return;
    if (tool === 'move' || e.button === 1) { pan = { px: p.x, py: p.y, ox, oy }; view.style.cursor = 'grabbing'; return; }
    const c = cell(p);
    if (tool === 'picker') {
      if (c.x >= 0 && c.y >= 0 && c.x < W && c.y < H) {
        const i = ix(c.x, c.y), d = img.data;
        setColour([d[i], d[i + 1], d[i + 2], d[i + 3]]);
        setTool(prevTool);
        pushRecent();
      }
      return;
    }
    if (tool === 'fill') {
      flood(c.x, c.y, colour); paint(); commit(); pushRecent();
      return;
    }
    stroke = { snap: new Uint8ClampedArray(img.data), sx: c.x, sy: c.y, lx: c.x, ly: c.y };
    if (tool === 'pencil' || tool === 'eraser') stamp(c.x, c.y, drawCol());
    else previewShape(c.x, c.y);
    paint();
  });
  view.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const p = local(e);
    ptrs.set(e.pointerId, p);
    if (pinch && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      zoom = clamp(pinch.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d), 0.1, 64);
      ox = mx - pinch.ax * zoom; oy = my - pinch.ay * zoom;
      layout();
      return;
    }
    if (pan) { ox = pan.ox + p.x - pan.px; oy = pan.oy + p.y - pan.py; layout(); return; }
    if (!stroke) return;
    const c = cell(p);
    if (tool === 'pencil' || tool === 'eraser') {
      if (c.x !== stroke.lx || c.y !== stroke.ly) { line(stroke.lx, stroke.ly, c.x, c.y, drawCol()); stroke.lx = c.x; stroke.ly = c.y; paint(); }
    } else {
      img.data.set(stroke.snap);
      previewShape(c.x, c.y);
      paint();
    }
  });
  function previewShape(x: number, y: number) {
    if (!stroke) return;
    const c = colour;
    if (tool === 'line') line(stroke.sx, stroke.sy, x, y, c);
    else if (tool === 'rect') rect(stroke.sx, stroke.sy, x, y, c);
    else if (tool === 'ellipse') ellipse(stroke.sx, stroke.sy, x, y, c);
  }
  function release(e: PointerEvent) {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (pan) { pan = null; view.style.cursor = tool === 'move' ? 'grab' : 'crosshair'; }
    if (stroke) { stroke = null; commit(); pushRecent(); }
  }
  view.addEventListener('pointerup', release);
  view.addEventListener('pointercancel', (e) => { cancelStroke(); release(e); });
  view.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = { x: e.clientX - view.getBoundingClientRect().left, y: e.clientY - view.getBoundingClientRect().top };
    zoomAt(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), p.x, p.y);
  }, { passive: false });
  view.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- ⌨️ keyboard (desktop) ----------
  const keys: Record<string, Tool> = { b: 'pencil', e: 'eraser', g: 'fill', i: 'picker', l: 'line', r: 'rect', o: 'ellipse', m: 'move' };
  function onKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); }
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && keys[k]) setTool(keys[k]);
    else if (k === '+' || k === '=') zoomBy(1.5);
    else if (k === '-') zoomBy(1 / 1.5);
    else if (k === 'escape') cancel();
    e.stopPropagation();
  }
  document.addEventListener('keydown', onKey, true);
  const onResize = () => fit();
  window.addEventListener('resize', onResize);

  // ---------- 💾 save / close ----------
  function close() {
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', onResize);
    root.remove();
  }
  function cancel() {
    if (dirty && !confirm('Throw away your changes?')) return;
    close();
  }
  function save() {
    paint();
    const url = art.toDataURL('image/png');
    const name = nameIn.value.trim() || 'sprite';
    close();
    opts.onSave(url, name, W, H);
  }

  // ---------- 🚀 start ----------
  function start() {
    art.width = W; art.height = H;
    paint();
    hist.length = 0; hi = -1;
    hist.push(copyImg()); hi = 0;
    dirty = false;
    setColour([0, 0, 0, 255]);
    fit();
    sync();
  }
  start();
  if (opts.dataUrl) {
    const im = new Image();
    im.onload = () => {
      W = clampSide(im.naturalWidth || W); H = clampSide(im.naturalHeight || H);
      art.width = W; art.height = H;
      actx.imageSmoothingEnabled = false;
      actx.clearRect(0, 0, W, H);
      actx.drawImage(im, 0, 0, W, H);
      img = actx.getImageData(0, 0, W, H);
      hist.length = 0; hist.push(copyImg()); hi = 0; dirty = false;
      fit(); sync();
    };
    im.src = opts.dataUrl;
  }
  // the first fit happens before the browser has laid the overlay out: once more after
  requestAnimationFrame(() => fit());
}

// ---------- 🔧 small helpers ----------
function clamp(v: number, a: number, b: number) { return Math.max(a, Math.min(b, v)); }
function clampSide(n: number) { return clamp(Math.round(n) || 32, 1, MAX_SIDE); }
function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbHex(c: RGBA) { return '#' + [c[0], c[1], c[2]].map((v) => v.toString(16).padStart(2, '0')).join(''); }
function rgbaCss(c: RGBA) { return `rgba(${c[0]},${c[1]},${c[2]},${c[3] / 255})`; }
