/**
 * THE OUTFIT EDITOR'S FINISH AND ACCENTS (Joshua, 2026-12-15: stripes, bands, panels and body-part shapes over a painted
 * piece's own fabric, and how glossy, metallic and glittery it is; the contract is `accents.ts`).
 *
 * Two sections for the piece selected:
 *   FINISH            GLOSS (AUTO: the fabric family's own), METAL, SHIMMER
 *   STRIPES & PANELS  ADD (the presets by group), then one row an accent; ONE is open at a time, with its colour, SIDES,
 *                     the sliders its kind reads, BORDER, its own FINISH, ▲ ▼ and REMOVE (two taps). Not offered to a cloth
 *                     garment (`takesAccents` false); PIPING only where the piece has edges to follow.
 *
 * Every change calls the hook at once with a NEW frozen object or array (what `piece()` hands over is never mutated);
 * a slider calls on 'input' (the room changes shader numbers only: cheap). The panel keeps no copy of the piece: it
 * reads `piece()` each time. Plain DOM, as `skirtPanel.ts` and `headPanel.ts` are; looks as `fabricPanel.ts` does (its
 * `--sl-*` tokens, buttons and swatches at least 32 px tall, the custom colour a conic swatch over a hidden
 * <input type=color> throttled 120 ms). Each slider is a LINE (a div with `data-field`) and, right after it, its range
 * input, so a probe finds one by `[data-field="..."] + input`.
 */
import {
  ACCENT_PRESETS, ACCENT_RANGE, LEG_LINE, MAX_ACCENTS, readHex,
  type Accent, type AccentPart, type AccentSides, type Finish, type LegLine, type PipingEdge,
} from './accents';
import { FABRIC_COLOURS, SWATCH_HEX } from './fabricLibrary';

export interface AccentPiece {
  readonly finish: Finish;
  readonly accents: readonly Accent[];
  /** the piece's fabric family's own gloss (0..1), what GLOSS shows while it is not set */
  readonly familyGloss: number;
  /** the piece's own edges a PIPING can follow (empty: none offered, e.g. a hand-painted piece) */
  readonly edges: readonly PipingEdge[];
  /** false for a cloth garment: accents are not offered, only FINISH */
  readonly takesAccents: boolean;
}
export interface AccentPanelHooks {
  /** the piece selected, or null (the panel shows nothing) */
  piece(): AccentPiece | null;
  setFinish(f: Finish): void;
  setAccents(list: readonly Accent[]): void;
}
export interface AccentPanel { readonly element: HTMLElement; draw(): void; dispose(): void }

export const ACCENT_PANEL_ROLE = 'sarahlab-accent-panel';
type FinishKey = 'gloss' | 'metal' | 'shimmer';
const FINISH_KEYS: readonly FinishKey[] = ['gloss', 'metal', 'shimmer'];

/** `data-action` of each button. */
export const ACCENT_ACTION = Object.freeze({
  glossAuto: 'finish-gloss-auto',
  add: (presetId: string) => `accent-add-${presetId}`,
  pipingEdge: (e: string) => `accent-piping-edge-${e}`,
  open: (i: number) => `accent-open-${i}`,
  up: (i: number) => `accent-up-${i}`,
  down: (i: number) => `accent-down-${i}`,
  remove: (i: number) => `accent-remove-${i}`,
  sides: (i: number, s: AccentSides) => `accent-sides-${i}-${s}`,
  colour: (i: number, k: number) => `accent-colour-${i}-${k}`,
  colourCustom: (i: number) => `accent-colour-${i}-custom`,
  border: (i: number, k: number | 'none') => `accent-border-${i}-${k}`,
  borderCustom: (i: number) => `accent-border-${i}-custom`,
  edge: (i: number, e: string) => `accent-edge-${i}-${e}`,
  arms: (i: number) => `accent-arms-${i}`,
  finishAuto: (i: number, k: FinishKey) => `accent-finish-${i}-${k}-auto`,
});
/** `data-field` of each slider's line (its input follows it) and of the notes. */
export const ACCENT_FIELD = Object.freeze({
  gloss: 'finish-gloss', metal: 'finish-metal', shimmer: 'finish-shimmer',
  count: 'accent-count', note: 'accent-note',
  slider: (i: number, name: string) => `accent-${i}-${name}`,
  finish: (i: number, k: FinishKey) => `accent-${i}-finish-${k}`,
  summary: (i: number) => `accent-summary-${i}`,
});

const BTN = 'min-height:32px;padding:4px 8px;border:1px solid var(--sl-btn-line,#ffffff30);border-radius:8px;background:var(--sl-btn,#151b23);color:var(--sl-ink,#e8e2d8);font:600 11px system-ui';
const ON = 'var(--sl-on,#806020)', OFF = 'var(--sl-btn,#151b23)';
const GOLD = 'var(--sl-accent,#d4a853)';
const CUSTOM_MS = 120;
const GROUPS: readonly (readonly ['line' | 'band' | 'panel' | 'part', string])[] = [['line', 'LINES'], ['band', 'BANDS'], ['panel', 'PANELS'], ['part', 'BODY PARTS']];
const KIND_NAMES: Readonly<Record<string, string>> = { stripe: 'STRIPE', ring: 'BAND', panel: 'PANEL', cups: 'CUPS', piping: 'PIPING', twoTone: 'TWO-TONE', legLine: 'LEG LINE' };
/** A leg line's four heights as its sliders name them (in his words: her hip, the front, her crotch, her seat). */
const LINE_NAMES: readonly (readonly [keyof LegLine, string])[] = [['outer', 'HIP (OUTSIDE)'], ['front', 'FRONT'], ['inner', 'CROTCH (INSIDE)'], ['back', 'SEAT (BACK)']];
const PART_NAMES: Readonly<Record<AccentPart, string>> = { leg: 'LEG', arm: 'ARM', trunk: 'TRUNK', neck: 'NECK' };
const EDGE_NAMES: Readonly<Record<PipingEdge, string>> = { neck: 'NECKLINE', sleeve: 'SLEEVES', hem: 'HEM', waist: 'WAISTBAND', leg: 'LEGS' };
const SIDE_NAMES: Readonly<Record<AccentSides, string>> = { both: 'BOTH', L: 'HER LEFT', R: 'HER RIGHT' };
const FINISH_NAMES: Readonly<Record<FinishKey, string>> = { gloss: 'GLOSS', metal: 'METAL', shimmer: 'SHIMMER' };

const pct = (u: number): number => Math.round(u * 100);
const rgb = (hex: string): [number, number, number] => { const h = readHex(hex) ?? '#000000'; return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; };
/** A colour's name: the pack's if it is (near) one of the sixteen, else its hex. */
export function colourWord(hex: string): string {
  const a = rgb(hex);
  let best = -1, far = Infinity;
  SWATCH_HEX.flat.forEach((h, k) => { const b = rgb(h); const d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2; if (d < far) { far = d; best = k; } });
  return far <= 60 * 60 ? FABRIC_COLOURS[best].toLowerCase() : hex.toLowerCase();
}
/** The swatch that contrasts `last` most (furthest by RGB). */
export function contrastingColour(last: string): string {
  const a = rgb(last);
  let best = SWATCH_HEX.flat[0], far = -1;
  for (const h of SWATCH_HEX.flat) { const b = rgb(h); const d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2; if (d > far) { far = d; best = h; } }
  return best;
}
/** Where round a part a number of degrees is, in words. */
export function aroundWords(deg: number, part: AccentPart): string {
  const a = Math.abs(deg);
  const [front, side, back, inner] = part === 'trunk' || part === 'neck' ? ['front', 'side', 'back', 'side'] : ['front', 'outer side', 'back', 'inner side'];
  if (a <= 8) return front;
  if (Math.abs(a - 90) <= 8) return part === 'trunk' || part === 'neck' ? side : deg > 0 ? side : inner;
  if (a >= 172) return back;
  return a < 90 ? `${front} to ${side}` : `${side} to ${back}`;
}
/** One accent as a list row's words: `1 · LEG STRIPE · red`. */
export function accentSummary(a: Accent, i: number): string {
  const what = a.kind === 'piping' ? `${EDGE_NAMES[a.edge]} PIPING` : a.kind === 'cups' || a.kind === 'twoTone' || a.kind === 'legLine' ? KIND_NAMES[a.kind] : `${PART_NAMES[a.part]} ${KIND_NAMES[a.kind]}`;
  return `${i + 1} · ${what} · ${colourWord(a.colour)}`;
}

export function accentPanel(doc: Document, hooks: AccentPanelHooks): AccentPanel {
  const root = doc.createElement('div');
  root.dataset.role = ACCENT_PANEL_ROLE;
  root.style.cssText = 'display:flex;flex-direction:column;gap:8px;padding:4px 0;touch-action:pan-y;color:var(--sl-ink,#e8e2d8)';
  // keep every touch inside the panel
  const stops: [string, (e: Event) => void][] = ['pointerdown', 'pointermove', 'pointerup', 'wheel'].map((ev) => [ev, (e: Event) => e.stopPropagation()]);
  for (const [ev, fn] of stops) root.addEventListener(ev, fn);

  let open = -1, pipingEdge: PipingEdge | null = null, disposed = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  // ------------------------------------------------------------ building blocks
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, css = '') => { const e = doc.createElement(tag); if (css) e.style.cssText = css; return e; };
  const heading = (text: string) => { const h = el('div', 'font-size:11px;opacity:.75;margin-top:4px;letter-spacing:.06em'); h.textContent = text; return h; };
  const row = () => el('div', 'display:flex;gap:5px;flex-wrap:wrap');
  const grid = () => el('div', 'display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:5px');
  const button = (label: string, action: string, onClick: () => void, on?: boolean) => {
    const b = el('button', BTN); b.type = 'button'; b.textContent = label; b.dataset.action = action;
    if (on !== undefined) { b.setAttribute('aria-pressed', String(on)); b.style.background = on ? ON : OFF; }
    b.addEventListener('click', (e) => { e.stopPropagation(); if (disposed || b.disabled) return; onClick(); }); return b;
  };
  const swatch = (action: string, hex: string | null, on: boolean, onClick: () => void) => {
    const b = el('button', 'aspect-ratio:1;min-height:32px;border-radius:7px;padding:0;border:2px solid ' + (on ? GOLD : 'transparent'));
    b.type = 'button'; b.dataset.action = action; b.setAttribute('aria-pressed', String(on));
    if (hex) { b.style.background = hex; b.title = colourWord(hex); }
    b.addEventListener('click', (e) => { e.stopPropagation(); if (!disposed) onClick(); }); return b;
  };
  /** The sixteenth-and-one swatch: the system's colour picker, reported every 120 ms and once more where it stops. */
  const customPicker = (action: string, current: string | null, onPick: (hex: string) => void) => {
    const custom = el('label', 'position:relative;aspect-ratio:1;min-height:32px;border-radius:7px;border:2px solid transparent;box-sizing:border-box;overflow:hidden;cursor:pointer;'
      + 'background:conic-gradient(#e53935,#fdd835,#43a047,#1e88e5,#8e24aa,#e53935)');
    custom.dataset.action = action; custom.title = 'Any colour';
    const input = el('input', 'position:absolute;inset:0;width:100%;height:100%;opacity:0;border:0;padding:0;cursor:pointer');
    input.type = 'color'; input.setAttribute('aria-label', 'Any colour'); input.dataset.field = `${action}-input`;
    if (current) input.value = current;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const pick = () => { const h = readHex(input.value); if (h && !disposed) onPick(h); };
    input.addEventListener('input', () => { if (timer) { clearTimeout(timer); timers.delete(timer); } timer = setTimeout(() => { if (timer) timers.delete(timer); timer = null; pick(); }, CUSTOM_MS); timers.add(timer); });
    input.addEventListener('change', () => { if (timer) { clearTimeout(timer); timers.delete(timer); timer = null; } pick(); });
    custom.addEventListener('click', (e) => e.stopPropagation());
    custom.appendChild(input);
    return custom;
  };
  /** A slider: its line, then the range input. `unset` is the chip's meaning (the line says so). */
  const slider = (field: string, range: { readonly min: number; readonly max: number; readonly step: number }, value: number, line: (v: number) => string, onInput: (v: number) => void) => {
    const label = el('div', 'font-size:12px'); label.dataset.field = field; label.textContent = line(value);
    const input = el('input', `width:100%;accent-color:${GOLD}`); input.type = 'range';
    input.min = String(range.min); input.max = String(range.max); input.step = String(range.step); input.value = String(value);
    input.addEventListener('input', () => { if (disposed) return; const v = Number(input.value); label.textContent = line(v); onInput(v); });
    const wrap = el('div', 'display:flex;flex-direction:column;gap:4px'); wrap.append(label, input);
    return wrap;
  };
  /** A button that asks once: the first tap arms it for a few seconds, the second does it. */
  const twoTap = (label: string, armed: string, action: string, onConfirm: () => void) => {
    const reset = () => { b.dataset.armed = ''; b.textContent = label; b.style.borderColor = 'var(--sl-btn-line,#ffffff30)'; };
    const b = button(label, action, () => {
      if (b.dataset.armed === '1') { reset(); onConfirm(); return; }
      b.dataset.armed = '1'; b.textContent = armed; b.style.borderColor = 'var(--sl-danger,#d46a53)';
      const t = setTimeout(() => { timers.delete(t); if (b.dataset.armed === '1') reset(); }, 3000); timers.add(t);
    });
    return b;
  };

  // ------------------------------------------------------------ changes (always a new object, never a mutation)
  const piece = () => hooks.piece();
  const setAccent = (i: number, patch: Partial<Accent>) => {
    const p = piece(); if (!p || !p.accents[i]) return;
    hooks.setAccents(Object.freeze(p.accents.map((a, k) => (k === i ? Object.freeze({ ...a, ...patch }) : a))));
  };
  const setAccentFinish = (i: number, key: FinishKey, v: number | undefined) => {
    const p = piece(); const a = p?.accents[i]; if (!a) return;
    const f: { gloss?: number; metal?: number; shimmer?: number } = { ...a.finish };
    if (v === undefined) delete f[key]; else f[key] = v;
    setAccent(i, { finish: Object.freeze(f) });
  };
  const setPieceFinish = (key: FinishKey, v: number | undefined) => {
    const p = piece(); if (!p) return;
    const f: { gloss?: number; metal?: number; shimmer?: number } = { ...p.finish };
    if (v === undefined) delete f[key]; else f[key] = v;
    hooks.setFinish(Object.freeze(f));
  };
  const move = (i: number, by: number) => {
    const p = piece(); if (!p) return;
    const j = i + by; if (j < 0 || j >= p.accents.length) return;
    const list = p.accents.slice(); [list[i], list[j]] = [list[j], list[i]];
    if (open === i) open = j; else if (open === j) open = i;
    hooks.setAccents(Object.freeze(list)); draw();
  };
  const addPreset = (id: string) => {
    const p = piece(); if (!p || p.accents.length >= MAX_ACCENTS) return;
    const pre = ACCENT_PRESETS.find((x) => x.id === id); if (!pre) return;
    let a: Accent = pre.accent;
    if (p.accents.length) a = { ...a, colour: contrastingColour(p.accents[p.accents.length - 1].colour) };
    if (a.kind === 'piping') a = { ...a, edge: pipingEdge && p.edges.includes(pipingEdge) ? pipingEdge : p.edges[0] ?? a.edge };
    open = p.accents.length;
    hooks.setAccents(Object.freeze([...p.accents, Object.freeze({ ...a, finish: Object.freeze({ ...a.finish }) })])); draw();
  };
  const removeAt = (i: number) => {
    const p = piece(); if (!p) return;
    if (open === i) open = -1; else if (open > i) open--;
    hooks.setAccents(Object.freeze(p.accents.filter((_, k) => k !== i))); draw();
  };

  // ------------------------------------------------------------ the sections
  const finishSection = (p: AccentPiece) => {
    const box = el('div', 'display:flex;flex-direction:column;gap:6px');
    box.append(heading('FINISH'));
    const gl = p.finish.gloss;
    const glossLine = (v: number, set: boolean) => `GLOSS · ${pct(v)}%${set ? '' : " (fabric's own)"}`;
    const gloss = slider(ACCENT_FIELD.gloss, ACCENT_RANGE.finish, gl ?? p.familyGloss, (v) => glossLine(v, true), (v) => { setPieceFinish('gloss', v); autoBtn.setAttribute('aria-pressed', 'false'); autoBtn.style.background = OFF; });
    if (gl === undefined) gloss.querySelector('div')!.textContent = glossLine(p.familyGloss, false);
    const autoBtn = button('AUTO', ACCENT_ACTION.glossAuto, () => { setPieceFinish('gloss', undefined); draw(); }, gl === undefined);
    const glossRow = el('div', 'display:flex;gap:6px;align-items:flex-end'); gloss.style.flex = '1'; glossRow.append(gloss, autoBtn);
    box.append(glossRow);
    for (const k of ['metal', 'shimmer'] as const) {
      box.append(slider(ACCENT_FIELD[k], ACCENT_RANGE.finish, p.finish[k] ?? 0, (v) => `${FINISH_NAMES[k]} · ${pct(v)}%`, (v) => setPieceFinish(k, v)));
    }
    return box;
  };

  const addSection = (p: AccentPiece) => {
    const box = el('div', 'display:flex;flex-direction:column;gap:6px');
    box.append(heading('STRIPES & PANELS'));
    const full = p.accents.length >= MAX_ACCENTS;
    const count = el('div', 'font-size:12px'); count.dataset.field = ACCENT_FIELD.count; count.textContent = `${p.accents.length} of ${MAX_ACCENTS}`;
    box.append(count);
    if (full) { const n = el('div', 'font-size:11px;opacity:.8'); n.dataset.field = ACCENT_FIELD.note; n.textContent = `AT THE MOST ${MAX_ACCENTS} — REMOVE ONE TO ADD`; box.append(n); }
    box.append(heading('ADD'));
    for (const [group, name] of GROUPS) {
      const presets = ACCENT_PRESETS.filter((x) => x.group === group && (x.accent.kind !== 'piping' || p.edges.length > 0));
      if (!presets.length) continue;
      box.append(heading(name));
      const r = row();
      for (const pre of presets) { const b = button(pre.name, ACCENT_ACTION.add(pre.id), () => addPreset(pre.id)); b.disabled = full; b.style.opacity = full ? '.45' : ''; r.append(b); }
      box.append(r);
      if (group === 'line' && p.edges.length) {
        const want = pipingEdge && p.edges.includes(pipingEdge) ? pipingEdge : p.edges[0];
        const er = row(); er.append(Object.assign(el('div', 'font-size:11px;opacity:.75;align-self:center'), { textContent: 'PIPING FOLLOWS' }));
        for (const e of p.edges) er.append(button(EDGE_NAMES[e], ACCENT_ACTION.pipingEdge(e), () => { pipingEdge = e; draw(); }, e === want));
        box.append(er);
      }
    }
    if (p.accents.length) box.append(heading('ON THIS PIECE'));
    p.accents.forEach((a, i) => box.append(accentRow(p, a, i)));
    return box;
  };

  const colourPick = (i: number, current: string | null, none: boolean, act: (k: number) => string, custom: string, onPick: (hex: string | null) => void) => {
    const g = grid();
    if (none) g.append(button('NONE', ACCENT_ACTION.border(i, 'none'), () => { onPick(null); draw(); }, current === null));
    SWATCH_HEX.flat.forEach((h, k) => g.append(swatch(act(k), h, current?.toLowerCase() === h, () => { onPick(h); draw(); })));
    g.append(customPicker(custom, current, (h) => onPick(h)));
    return g;
  };

  const accentRow = (p: AccentPiece, a: Accent, i: number) => {
    const wrap = el('div', 'display:flex;flex-direction:column;gap:6px;border:1px solid var(--sl-line,#ffffff20);border-radius:8px;padding:4px');
    const isOpen = open === i;
    const head = button(accentSummary(a, i), ACCENT_ACTION.open(i), () => { open = open === i ? -1 : i; draw(); }, isOpen);
    head.dataset.field = ACCENT_FIELD.summary(i); head.style.textAlign = 'left'; head.style.width = '100%';
    head.setAttribute('aria-expanded', String(isOpen));
    wrap.append(head);
    if (!isOpen) return wrap;
    const part = a.part, along = ACCENT_RANGE.along[part];
    const S = (name: string, range: { readonly min: number; readonly max: number; readonly step: number }, value: number, line: (v: number) => string, key: keyof Accent) =>
      wrap.append(slider(ACCENT_FIELD.slider(i, name), range, value, line, (v) => setAccent(i, { [key]: v } as Partial<Accent>)));
    const alongLine = (name: string) => (v: number) => `${name} · ${v.toFixed(2)} along`;
    const cmLine = (name: string) => (v: number) => `${name} · ${v.toFixed(1)} cm`;

    wrap.append(heading('COLOUR'));
    wrap.append(colourPick(i, a.colour, false, (k) => ACCENT_ACTION.colour(i, k), ACCENT_ACTION.colourCustom(i), (h) => { if (h) setAccent(i, { colour: h }); }));

    if (a.kind !== 'twoTone' && a.kind !== 'piping') {
      wrap.append(heading('SIDES'));
      const r = row();
      for (const s of ['both', 'L', 'R'] as const) r.append(button(SIDE_NAMES[s], ACCENT_ACTION.sides(i, s), () => { setAccent(i, { sides: s }); draw(); }, a.sides === s));
      wrap.append(r);
    }

    switch (a.kind) {
      case 'stripe':
        S('around', ACCENT_RANGE.around, a.around, (v) => `POSITION ROUND · ${Math.round(v)}° · ${aroundWords(v, part)}`, 'around');
        S('aroundEnd', ACCENT_RANGE.around, a.aroundEnd, (v) => `END ROUND · ${Math.round(v)}° · ${aroundWords(v, part)}`, 'aroundEnd');
        S('from', along, a.from, alongLine('FROM'), 'from');
        S('to', along, a.to, alongLine('TO'), 'to');
        S('widthCm', ACCENT_RANGE.widthCm, a.widthCm, cmLine('WIDTH'), 'widthCm');
        break;
      case 'ring':
        S('from', along, a.from, alongLine('AT'), 'from');
        S('widthCm', ACCENT_RANGE.widthCm, a.widthCm, cmLine('WIDTH'), 'widthCm');
        break;
      case 'panel':
        S('around', ACCENT_RANGE.around, a.around, (v) => `MIDDLE ROUND · ${Math.round(v)}° · ${aroundWords(v, part)}`, 'around');
        S('aroundEnd', ACCENT_RANGE.halfWidth, a.aroundEnd, (v) => `HALF WIDTH · ${Math.round(v)}°${v >= 180 ? ' · all round' : ''}`, 'aroundEnd');
        S('from', along, a.from, alongLine('FROM'), 'from');
        S('to', along, a.to, alongLine('TO'), 'to');
        S('cornerCm', ACCENT_RANGE.cornerCm, a.cornerCm, cmLine('CORNERS'), 'cornerCm');
        break;
      case 'cups':
        S('widthCm', ACCENT_RANGE.widthCm, a.widthCm, cmLine('SIZE (RADIUS)'), 'widthCm');
        break;
      case 'piping': {
        wrap.append(heading('EDGE'));
        const r = row();
        for (const e of p.edges.includes(a.edge) ? p.edges : [...p.edges, a.edge]) r.append(button(EDGE_NAMES[e], ACCENT_ACTION.edge(i, e), () => { setAccent(i, { edge: e }); draw(); }, a.edge === e));
        wrap.append(r);
        S('insetCm', ACCENT_RANGE.insetCm, a.insetCm, cmLine('IN FROM EDGE'), 'insetCm');
        S('widthCm', ACCENT_RANGE.widthCm, a.widthCm, cmLine('WIDTH'), 'widthCm');
        break;
      }
      case 'legLine': {
        // its four heights round each thigh, each along her leg (0 her hip joint, 1 her ankle; under 0 up her hip)
        const line = a.line ?? LEG_LINE;
        for (const [key, name] of LINE_NAMES) {
          wrap.append(slider(ACCENT_FIELD.slider(i, `line-${key}`), ACCENT_RANGE.line, line[key], alongLine(name), (v) => {
            const now = piece()?.accents[i]?.line ?? line;
            setAccent(i, { line: Object.freeze({ ...now, [key]: v }) });
          }));
        }
        S('widthCm', ACCENT_RANGE.widthCm, a.widthCm, cmLine('WIDTH'), 'widthCm');
        break;
      }
      case 'twoTone': {
        S('from', ACCENT_RANGE.along.trunk, a.from, alongLine('LINE'), 'from');
        const r = row();
        r.append(button('ARMS TOO', ACCENT_ACTION.arms(i), () => { setAccent(i, { arms: !a.arms }); draw(); }, a.arms));
        wrap.append(r);
        break;
      }
    }

    wrap.append(heading('BORDER'));
    wrap.append(colourPick(i, a.border, true, (k) => ACCENT_ACTION.border(i, k), ACCENT_ACTION.borderCustom(i), (h) => setAccent(i, { border: h })));
    if (a.border) S('borderCm', ACCENT_RANGE.borderCm, a.borderCm, (v) => `BORDER WIDTH · ${v.toFixed(2)} cm`, 'borderCm');

    wrap.append(heading('ITS FINISH'));
    for (const k of FINISH_KEYS) {
      const v = a.finish[k];
      const r = el('div', 'display:flex;gap:6px;align-items:flex-end');
      const sl = slider(ACCENT_FIELD.finish(i, k), ACCENT_RANGE.finish, v ?? 0, (x) => `${FINISH_NAMES[k]} · ${pct(x)}%`, (x) => { setAccentFinish(i, k, x); chip.setAttribute('aria-pressed', 'false'); chip.style.background = OFF; });
      if (v === undefined) sl.querySelector('div')!.textContent = `${FINISH_NAMES[k]} · piece's own`;
      sl.style.flex = '1';
      const chip = button("PIECE'S", ACCENT_ACTION.finishAuto(i, k), () => { setAccentFinish(i, k, undefined); draw(); }, v === undefined);
      r.append(sl, chip); wrap.append(r);
    }

    const actions = row();
    actions.append(
      button('▲', ACCENT_ACTION.up(i), () => move(i, -1)),
      button('▼', ACCENT_ACTION.down(i), () => move(i, 1)),
      twoTap('REMOVE', 'REMOVE? TAP AGAIN', ACCENT_ACTION.remove(i), () => removeAt(i)),
    );
    actions.children[0].setAttribute('aria-label', 'Move up'); actions.children[1].setAttribute('aria-label', 'Move down');
    wrap.append(actions);
    return wrap;
  };

  function draw(): void {
    if (disposed) return;
    for (const t of timers) clearTimeout(t);
    timers.clear();
    root.replaceChildren();
    const p = piece();
    if (!p) { root.style.display = 'none'; return; }
    root.style.display = 'flex';
    root.append(finishSection(p));
    if (p.takesAccents) root.append(addSection(p));
  }

  draw();
  return {
    element: root,
    draw,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const t of timers) clearTimeout(t);
      timers.clear();
      for (const [ev, fn] of stops) root.removeEventListener(ev, fn);
      root.replaceChildren();
      root.remove();
    },
  };
}
