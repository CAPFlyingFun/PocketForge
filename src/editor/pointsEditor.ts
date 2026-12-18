// editor/pointsEditor.ts
// ------------------------------------------------------------
// 📍 THE PIVOT & POINTS EDITOR: a node's look drawn big, its pivot as a yellow cross and each named point as a
// dot -- drag them with a finger (or tap where the selected one goes), or type exact places.
//   • ✛ Pivot (GameMaker's origin): where it turns round, mirrors round, and where riders sit. Nine quick places.
//   • ● Points (room for MAX_POINTS: 8 to start): a name each (Muzzle, Hand…), one place for every frame -- or, on
//     a sprite sheet, a place of its own on this frame. On a sheet of directions, each way it faces can have its
//     own place (left out: turned from the way it faces right).
//   • 🔄 Try turning (and ⇋ mirrored): see where everything goes as the game turns it -- the same sums the game uses
//     (points.ts pointAt), so what you see here is what plays.
// Its card in the Node tab (pointsCard) shows them small, with the pivot's quick places and the Edit button.
// Everything is kept in the node's sprite: sprite.pivot and sprite.points (shares of its box, so they grow with it).
// ------------------------------------------------------------
import './points.css';
import { h, mount, sheet } from '../ui';
import { drawSprite } from '../runtime';
import { state } from './state';
import type { Asset, ObjectDef } from '../types';
import {
  MAX_POINTS, POINT_COLOURS, artPose, drawPointMarks, frameKey, isPivotName, localAt, pivotOf, pointAt, pointsOf, turnArt,
  type PointNode, type PointSprite, type SpritePoint,
} from '../points';

/** Names to start a new point with (the first one not taken). */
const NAME_IDEAS = ['Muzzle', 'Hand', 'Head', 'Feet', 'Front', 'Back', 'Turret', 'Hook', 'Hitch', 'Exhaust', 'Eye', 'Spawn'];
/** The pivot's nine quick places: shares of the box, and how each is shown. */
const PRESETS: [number, number, string, string][] = [
  [0, 0, '↖', 'top left'], [0.5, 0, '↑', 'top middle'], [1, 0, '↗', 'top right'],
  [0, 0.5, '←', 'left middle'], [0.5, 0.5, '•', 'the middle'], [1, 0.5, '→', 'right middle'],
  [0, 1, '↙', 'bottom left'], [0.5, 1, '↓', 'bottom middle (feet)'], [1, 1, '↘', 'bottom right'],
];
/** A sheet of directions' arrows: 4 or 8 ways (0 facing right, counter-clockwise). */
const ARROWS8 = ['→', '↗', '↑', '↖', '←', '↙', '↓', '↘'];

/** A share kept short (4 decimals: a 1000 px picture to a tenth of a pixel). */
const share = (v: number) => Math.round(v * 10000) / 10000;
/** A name made safe to type in code ('Muzzle'): no quotes or backslashes, no spaces round it. */
const cleanName = (t: string) => t.replace(/['"`\\]/g, '').trim().slice(0, 24);

/** The pictures a node's look needs (its image or sheet, a live model's still picture), drawn again as they load. */
export function picturesFor(obj: ObjectDef, assets: Asset[], loaded: () => void): Map<string, HTMLImageElement> {
  const images = new Map<string, HTMLImageElement>();
  const s = obj.sprite;
  const add = (key: string, src: string | undefined) => {
    if (!src) return;
    const img = new Image();
    img.onload = loaded;
    img.src = src;
    images.set(key, img);
  };
  if (s.shape === 'model') add(s.model?.thumb ?? '', s.model?.thumb);
  else if (s.assetId) add(s.assetId, assets.find((a) => a.id === s.assetId)?.dataUrl);
  return images;
}

/** What the editor shows: which frame, which way, turned or mirrored to try. */
interface View { anim: string; col: number; dir: number; turn: number; mirror: boolean }

/** The node as the editor shows it: a copy whose box is at (x, y), w × h, on the frame and turn chosen. */
function nodeFor(obj: ObjectDef, box: { x: number; y: number; w: number; h: number }, v: View, emoji?: string): PointNode {
  const s = obj.sprite, dirs = s.shape === 'sheet' ? s.sheet?.directions ?? 1 : 1;
  const angle = s.shape === 'model' ? 0 : dirs > 1 ? (v.dir * 360) / dirs : s.shape === 'sheet' ? v.turn : (s.facing ?? 0) + v.turn;
  return { ...box, angle, angleUsed: true, flipX: v.mirror, flipY: false, facing: undefined, anim: v.anim, imageIndex: v.col, modelDir: 0, obj, ...(emoji ? { emoji } : {}) };
}

/** Draw its look into a node's box: turned and mirrored round its pivot as the game draws it, on its frame (and its
 *  box, dashed, unless `box` is false). */
export function paintArt(g: CanvasRenderingContext2D, obj: ObjectDef, n: PointNode, images: Map<string, HTMLImageElement>, box = true) {
  const s = obj.sprite, pose = artPose(n);
  const sh = s.shape === 'sheet' ? s.sheet : undefined;
  const anim = sh?.anims.find((a) => a.name === n.anim) ?? sh?.anims[0];
  const frame = sh ? { row: (anim?.row ?? 0) + Math.max(0, pose.dirIndex), col: pose.col } : undefined;
  g.save();
  if (pose.kind === 'flat' ? pose.rot % 360 || pose.fx < 0 || pose.fy < 0 : pose.fx < 0) turnArt(g, s, n.x, n.y, n.w, n.h, pose.kind === 'flat' ? pose.rot : 0, pose.fx < 0, pose.fy < 0);
  drawSprite(g, s, n.x, n.y, n.w, n.h, s.color, (n as { emoji?: string }).emoji || s.emoji || '', images, 0, false, false, frame);
  g.restore();
  if (!box) return;
  // its box, before it's turned (dashed): what x / y / w / h mean
  g.save();
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 1;
  g.setLineDash([4, 3]);
  g.strokeRect(n.x + 0.5, n.y + 0.5, n.w - 1, n.h - 1);
  g.restore();
}

/** The yellow ✛ of a pivot. */
function drawCross(g: CanvasRenderingContext2D, x: number, y: number, r: number, on: boolean) {
  g.save();
  g.lineCap = 'round';
  for (const [wid, col] of [[on ? 5 : 4, 'rgba(0,0,0,0.65)'], [on ? 2.5 : 2, '#ffd34d']] as const) {
    g.strokeStyle = col; g.lineWidth = wid;
    g.beginPath(); g.moveTo(x - r, y); g.lineTo(x + r, y); g.moveTo(x, y - r); g.lineTo(x, y + r); g.stroke();
  }
  if (on) { g.strokeStyle = '#ffd34d'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r + 4, 0, Math.PI * 2); g.stroke(); }
  g.restore();
}

/** A point's dot and its name. */
function drawDot(g: CanvasRenderingContext2D, x: number, y: number, colour: string, name: string, on: boolean, own: boolean) {
  g.save();
  const r = on ? 8 : 6;
  g.fillStyle = colour;
  g.strokeStyle = '#fff';
  g.lineWidth = 2;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
  // (a place of its own on this frame: a second ring)
  if (own) { g.setLineDash([3, 2]); g.beginPath(); g.arc(x, y, r + 4, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
  if (on) { g.strokeStyle = colour; g.beginPath(); g.arc(x, y, r + (own ? 8 : 5), 0, Math.PI * 2); g.stroke(); }
  g.font = '600 12px system-ui, sans-serif';
  g.textBaseline = 'middle';
  const tw = g.measureText(name).width;
  g.fillStyle = 'rgba(15,16,20,0.8)';
  g.fillRect(x + r + 4, y - 9, tw + 8, 18);
  g.fillStyle = '#fff';
  g.fillText(name, x + r + 8, y);
  g.restore();
}

/**
 * 📍 Open the Pivot & points editor for a node. `changed` is called after each change (the editor's own: autosave,
 * undo, the inspector). Returns a function that closes it.
 */
export function openPointsEditor(obj: ObjectDef, changed: () => void, opts: { assets?: Asset[]; emoji?: string } = {}): () => void {
  const s = obj.sprite as PointSprite;
  const sh = s.shape === 'sheet' ? s.sheet : undefined;
  const dirs = sh?.directions ?? 1;
  const flat = s.shape !== 'model' && dirs <= 1;
  const v: View = { anim: sh?.anims[0]?.name ?? '', col: 0, dir: 0, turn: 0, mirror: false };
  /** The handle selected: -1 the pivot, 0… a point. */
  let sel = -1;
  /** Edits to a point go to this frame's own place (a sprite sheet). */
  let frameOnly = false;
  const before = JSON.stringify({ pivot: s.pivot, points: s.points });
  const W = Math.max(1, s.w), H = Math.max(1, s.h);
  const list = () => pointsOf(s);

  const canvas = h('canvas', { class: 'pts-canvas', 'aria-label': 'The picture: drag the yellow cross (pivot) or a dot (a point)' });
  const tip = h('div', { class: 'pts-tip' });
  const images = picturesFor(obj, opts.assets ?? state.project.assets, () => paint());

  // ---------- where things are on the canvas ----------
  /** The box on the canvas (CSS px): room round it for points past its edges. */
  const boxNow = () => {
    const cw = canvas.clientWidth || 300, ch = canvas.clientHeight || 220;
    const k = Math.min(cw / (W * 1.7), ch / (H * 1.7));
    return { x: (cw - W * k) / 2, y: (ch - H * k) / 2, w: W * k, h: H * k, k };
  };
  const nodeNow = () => { const b = boxNow(); return nodeFor(obj, { x: b.x, y: b.y, w: b.w, h: b.h }, v, opts.emoji); };
  /** This frame's key for a point's own place (a sheet of directions, facing another way: that direction's own). */
  const keyNow = () => (dirs > 1 && v.dir > 0 ? frameKey(v.anim, v.col, v.dir) : frameKey(v.anim, v.col));
  /** A point's own place on the frame showing (null: it uses its place for every frame). */
  const ownHere = (p: SpritePoint) => (sh ? p.frames?.[keyNow()] ?? null : null);
  /** Edits to it go to this frame's own place. */
  const editsFrame = () => !!sh && (frameOnly || (dirs > 1 && v.dir > 0));
  /** The pivot can be moved only while the picture is shown unturned and unmirrored (it's what they turn round). */
  const pivotFree = () => !v.mirror && (flat ? v.turn % 360 === 0 : true);
  /** Where a handle shows, on its unturned box, in the node's own px (W × H). */
  const shownAt = (i: number) => {
    const n = nodeNow(), b = boxNow();
    const p = pointAt(n, i < 0 ? '' : list()[i]?.name);
    const l = localAt(n, p.x, p.y);
    return { x: l.x / b.k, y: l.y / b.k };
  };

  // ---------- drawing ----------
  let showArt = true;
  let artNote: HTMLElement | null = null;
  const fmt = (x: number) => Math.round(x * 10) / 10;
  /** The solid part of this frame's art, in box pixels (unturned, unmirrored): where its picture is not clear. */
  function solidArea(): { x: number; y: number; w: number; h: number } | null {
    const K = 4, cw = Math.max(1, Math.round(W * K)), ch = Math.max(1, Math.round(H * K));
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.scale(K, K);
    paintArt(g, obj, { ...nodeNow(), x: 0, y: 0, w: W, h: H, angle: s.shape === 'model' ? 0 : (s.shape === 'sheet' ? nodeNow().angle : s.facing ?? 0), flipX: false }, images, false);
    const d = g.getImageData(0, 0, cw, ch).data;
    let x0 = cw, x1 = -1, y0 = ch, y1 = -1;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (d[(y * cw + x) * 4 + 3] > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
    return x1 < 0 ? null : { x: x0 / K, y: y0 / K, w: (x1 + 1 - x0) / K, h: (y1 + 1 - y0) / K };
  }
  function paint() {
    if (!canvas.isConnected) return;
    const dpr = window.devicePixelRatio || 1, cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) { canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr); }
    const g = canvas.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cw, ch);
    const n = nodeNow();
    paintArt(g, obj, n, images);
    // ▭ the art's own solid area (what a Precise mask and Follow & attack measure from), on its box
    const sa = showArt ? solidArea() : null;
    if (artNote) artNote.textContent = sa ? `Solid art: ${fmt(sa.w)} × ${fmt(sa.h)} px, ${fmt(sa.x)} from the left and ${fmt(sa.y)} from the top of its ${W} × ${H} box (middle ${fmt(sa.x + sa.w / 2)}, ${fmt(sa.y + sa.h / 2)}).` : '';
    if (sa && !v.turn && !v.mirror) {
      g.save(); g.strokeStyle = '#4de3ff'; g.lineWidth = 1.5; g.setLineDash([5, 3]);
      g.strokeRect(n.x + sa.x, n.y + sa.y, sa.w, sa.h); g.restore();
    }
    if (s.shape === 'none') { g.fillStyle = 'rgba(255,255,255,0.5)'; g.font = '12px system-ui'; g.textAlign = 'center'; g.fillText('👻 not drawn', n.x + n.w / 2, n.y + n.h / 2); g.textAlign = 'start'; }
    const pv = pointAt(n, '');
    list().forEach((p, i) => {
      const at = pointAt(n, p.name);
      drawDot(g, at.x, at.y, POINT_COLOURS[i % POINT_COLOURS.length], p.name, i === sel, !!ownHere(p));
    });
    drawCross(g, pv.x, pv.y, 9, sel < 0);
    tip.textContent = sel < 0 && !pivotFree()
      ? 'Turned or mirrored: back to 0° and unmirrored to move the pivot'
      : 'Drag a dot or the ✛ — or tap where the selected one goes';
  }

  // ---------- moving a handle by finger ----------
  /** (a finger down: on a handle -- `hit` -- or on empty space, which moves the selected one there) */
  let drag: { id: number; i: number; hit: boolean; moved: boolean; sx: number; sy: number } | null = null;
  const toCanvas = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  /** Put the handle at a place on the canvas (what's under the finger), snapped to half a pixel of the picture. */
  const moveTo = (i: number, cx: number, cy: number) => {
    if (i < 0 && !pivotFree()) return;
    const n = nodeNow(), b = boxNow();
    const l = i < 0 ? { x: cx - b.x, y: cy - b.y } : localAt(n, cx, cy);
    const px = Math.round((l.x / b.k) * 2) / 2, py = Math.round((l.y / b.k) * 2) / 2;
    setPlace(i, px / W, py / H, false);
  };
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const q = toCanvas(e), n = nodeNow();
    // the nearest handle within a finger's reach (24 px)
    let best = -2, bd = 24;
    const pv = pointAt(n, '');
    const dp = Math.hypot(pv.x - q.x, pv.y - q.y);
    if (dp < bd) { bd = dp; best = -1; }
    list().forEach((p, i) => { const at = pointAt(n, p.name), d = Math.hypot(at.x - q.x, at.y - q.y); if (d < bd) { bd = d; best = i; } });
    if (best !== -2 && best !== sel) { sel = best; renderControls(); }
    drag = { id: e.pointerId, i: best === -2 ? sel : best, hit: best !== -2, moved: false, sx: q.x, sy: q.y };
    canvas.setPointerCapture(e.pointerId);
    paint();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const q = toCanvas(e);
    if (!drag.moved && Math.hypot(q.x - drag.sx, q.y - drag.sy) < 4) return;
    drag.moved = true;
    moveTo(drag.i, q.x, q.y);
  });
  const up = (e: PointerEvent) => {
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    drag = null;
    // (a tap on empty space, not a drag: the selected handle goes there; a tap on a handle just picks it)
    if (!d.moved && d.hit) { paint(); return; }
    if (!d.moved) { const q = toCanvas(e); moveTo(d.i, q.x, q.y); }
    changed();
    renderControls();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', (e) => { if (drag?.id === e.pointerId) { drag = null; changed(); renderControls(); } });

  // ---------- changing the data ----------
  /** A handle's new place (shares of its box): the pivot, a point's place for every frame, or this frame's own. */
  function setPlace(i: number, fx: number, fy: number, save = true) {
    fx = share(fx); fy = share(fy);
    if (i < 0) {
      if (fx === 0.5 && fy === 0.5) delete s.pivot; else s.pivot = { x: fx, y: fy };
    } else {
      const p = list()[i];
      if (!p) return;
      if (editsFrame()) (p.frames ??= {})[keyNow()] = { x: fx, y: fy };
      else { p.x = fx; p.y = fy; }
    }
    paint();
    syncNumbers();
    if (save) changed();
  }
  function addPoint() {
    const pts = (s.points ??= []);
    if (pts.length >= MAX_POINTS) return;
    const taken = new Set(pts.map((p) => p.name.toLowerCase()));
    let name = NAME_IDEAS.find((nm) => !taken.has(nm.toLowerCase()));
    for (let k = 1; !name; k++) if (!taken.has(`point${k}`)) name = `Point${k}`;
    // (the first goes where a muzzle would: the middle of the edge its art faces; the others in the middle)
    const f = ((s.facing ?? 0) * Math.PI) / 180;
    const at = pts.length ? { x: 0.5, y: 0.5 } : { x: share(0.5 + 0.5 * Math.cos(f)), y: share(0.5 - 0.5 * Math.sin(f)) };
    pts.push({ name, ...at });
    sel = pts.length - 1;
    changed();
    renderControls();
    paint();
  }
  function rename(i: number, want: string) {
    const p = list()[i];
    if (!p) return;
    const t = cleanName(want);
    const clash = list().some((q, k) => k !== i && q.name.toLowerCase() === t.toLowerCase());
    if (t && !isPivotName(t) && !clash) { p.name = t; changed(); }
    renderControls();
    paint();
  }
  function remove(i: number) {
    const pts = s.points ?? [];
    pts.splice(i, 1);
    if (!pts.length) delete s.points;
    sel = -1;
    changed();
    renderControls();
    paint();
  }

  // ---------- the controls ----------
  const handles = h('div', { class: 'pts-handles' });
  const edit = h('div', { class: 'pts-edit' });
  const numX = h('input', { type: 'number', inputmode: 'decimal', step: '0.5' }) as HTMLInputElement;
  const numY = h('input', { type: 'number', inputmode: 'decimal', step: '0.5' }) as HTMLInputElement;
  const typed = () => {
    const x = Number(numX.value), y = Number(numY.value);
    if (Number.isFinite(x) && Number.isFinite(y)) setPlace(sel, x / W, y / H);
    // (a frame's own place made, or the pivot's quick place matched: the controls say so)
    renderControls();
  };
  numX.addEventListener('change', typed);
  numY.addEventListener('change', typed);
  function syncNumbers() {
    const at = shownAt(sel);
    if (document.activeElement !== numX) numX.value = String(Math.round(at.x * 10) / 10);
    if (document.activeElement !== numY) numY.value = String(Math.round(at.y * 10) / 10);
    numX.disabled = numY.disabled = sel < 0 && !pivotFree();
  }

  function renderControls() {
    const pts = list();
    if (sel >= pts.length) sel = -1;
    mount(handles,
      h('button', { class: 'pts-chip' + (sel < 0 ? ' on' : ''), style: { '--k': '#ffd34d' }, onclick: () => { sel = -1; renderControls(); paint(); } },
        h('span', { class: 'pts-cross' }, '✛'), 'Pivot'),
      ...pts.map((p, i) => h('button', {
        class: 'pts-chip' + (sel === i ? ' on' : ''), style: { '--k': POINT_COLOURS[i % POINT_COLOURS.length] },
        onclick: () => { sel = i; renderControls(); paint(); },
      }, h('span', { class: 'pts-dot' }), p.name, ownHere(p) && h('span', { class: 'pts-own' }, '(this frame)'))),
      h('button', { class: 'pts-chip', disabled: pts.length >= MAX_POINTS, title: `Room for ${MAX_POINTS}`, onclick: addPoint }, `＋ Point (${pts.length} of ${MAX_POINTS})`),
    );
    const place = h('div', { class: 'pts-row' }, h('label', { class: 'field' }, h('span', null, 'x (px)'), numX), h('label', { class: 'field' }, h('span', null, 'y (px)'), numY));
    if (sel < 0) {
      const pv = pivotOf(s);
      mount(edit,
        h('p', { class: 'pts-note' }, '✛ The PIVOT (origin): what it turns round and mirrors round, and where things that ride on it sit. Its x / y in the room stay its box’s top left.'),
        place,
        h('div', { class: 'pts-row' },
          h('div', { class: 'pts-presets', role: 'group', 'aria-label': 'Quick places for the pivot' },
            PRESETS.map(([x, y, arrow, words]) => h('button', {
              class: pv.x === x && pv.y === y ? 'on' : '', title: words, 'aria-label': `Pivot: ${words}`, disabled: !pivotFree(),
              onclick: () => { setPlace(-1, x, y); renderControls(); },
            }, arrow))),
          h('p', { class: 'pts-note' }, `Now: ${Math.round(pv.x * W * 10) / 10}, ${Math.round(pv.y * H * 10) / 10} px of ${W} × ${H}. A turret’s pivot goes on its ring, a character’s at its feet.`)),
      );
    } else {
      const p = pts[sel];
      const nameBox = h('input', { value: p.name, list: 'pts-name-ideas', spellcheck: false, autocapitalize: 'off', autocorrect: 'off', maxlength: 24, onchange: (e: Event) => rename(sel, (e.target as HTMLInputElement).value), onfocus: (e: Event) => (e.target as HTMLInputElement).select() }) as HTMLInputElement;
      const facingAway = dirs > 1 && v.dir > 0;
      const own = ownHere(p);
      mount(edit,
        h('label', { class: 'field' }, h('span', null, 'Name'), nameBox),
        h('datalist', { id: 'pts-name-ideas' }, NAME_IDEAS.map((nm) => h('option', { value: nm }))),
        place,
        sh && (facingAway
          ? h('p', { class: 'pts-note' }, `Facing ${ARROWS8[Math.round((v.dir * 8) / dirs) % 8]}: moving it here gives this way its own place. ${own ? '' : 'Now it’s turned from where it is facing right.'}`)
          : h('div', { class: 'pts-row' },
            h('div', { class: 'pts-seg', role: 'group', 'aria-label': 'Which frames a move changes' },
              h('button', { class: frameOnly ? '' : 'on', onclick: () => { frameOnly = false; renderControls(); } }, 'Every frame'),
              h('button', { class: frameOnly ? 'on' : '', onclick: () => { frameOnly = true; renderControls(); } }, 'This frame only')),
            h('span', { class: 'pts-note' }, frameOnly ? `Moves change ${v.anim} frame ${v.col + 1} alone.` : 'Moves change its place on every frame (but frames with their own).'))),
        h('div', { class: 'pts-btns' },
          own && h('button', { class: 'btn small', onclick: () => { delete p.frames![keyNow()]; if (!Object.keys(p.frames!).length) delete p.frames; changed(); renderControls(); paint(); } },
            facingAway ? '↺ Turned from facing right again' : '↺ This frame: back to every frame’s place'),
          h('button', { class: 'btn small danger', onclick: () => remove(sel) }, '🗑 Delete point')),
        h('p', { class: 'pts-note' }, `In blocks: 📍 Make … at my ${p.name} · 🔗 Ride on … at its ${p.name}. In code: self.pointAt('${p.name}') → { x, y, angle }.`),
      );
    }
    syncNumbers();
  }

  // ---------- the frame bar (sprite sheets) and trying a turn ----------
  const frames = sh ? h('div', { class: 'pts-frames' }) : null;
  function renderFrames() {
    if (!frames || !sh) return;
    const anim = sh.anims.find((a) => a.name === v.anim) ?? sh.anims[0];
    const count = Math.max(1, anim?.frames ?? 1);
    const go = (d: number) => { v.col = (v.col + d + count) % count; renderFrames(); renderControls(); paint(); };
    mount(frames,
      h('select', { 'aria-label': 'Animation', onchange: (e: Event) => { v.anim = (e.target as HTMLSelectElement).value; v.col = 0; renderFrames(); renderControls(); paint(); } },
        sh.anims.map((a) => h('option', { value: a.name, selected: a.name === v.anim }, a.name))),
      h('button', { class: 'btn small', 'aria-label': 'Frame before', onclick: () => go(-1) }, '◀'),
      h('span', { class: 'pts-frame-no' }, `frame ${v.col + 1} of ${count}`),
      h('button', { class: 'btn small', 'aria-label': 'Next frame', onclick: () => go(1) }, '▶'),
      dirs > 1 && h('select', { 'aria-label': 'Which way it faces', onchange: (e: Event) => { v.dir = Number((e.target as HTMLSelectElement).value) || 0; renderControls(); paint(); } },
        Array.from({ length: dirs }, (_, d) => h('option', { value: d, selected: d === v.dir }, `${ARROWS8[Math.round((d * 8) / dirs) % 8]} facing ${Math.round((d * 360) / dirs)}°`))),
    );
  }
  renderFrames();
  const deg = h('span', { class: 'pts-deg' }, '0°');
  const turnBox = h('input', { type: 'range', min: -180, max: 180, step: 1, value: 0, 'aria-label': 'Try turning it',
    oninput: (e: Event) => { v.turn = Number((e.target as HTMLInputElement).value) || 0; deg.textContent = `${v.turn}°`; syncNumbers(); paint(); },
    onchange: () => renderControls() }) as HTMLInputElement;
  const tryBar = h('div', { class: 'pts-try' },
    flat && h('span', null, '🔄 Try turning'),
    flat && turnBox,
    flat && deg,
    flat && h('button', { class: 'btn small', onclick: () => { v.turn = 0; turnBox.value = '0'; deg.textContent = '0°'; renderControls(); paint(); } }, '↺ 0°'),
    s.shape !== 'model' && h('label', { class: 'pts-check' },
      h('input', { type: 'checkbox', onchange: (e: Event) => { v.mirror = (e.target as HTMLInputElement).checked; renderControls(); paint(); } }), '⇋ Mirrored'),
  );

  artNote = h('p', { class: 'pts-note' }, '');
  const artBar = h('label', { class: 'pts-check' },
    h('input', { type: 'checkbox', checked: true, onchange: (e: Event) => { showArt = (e.target as HTMLInputElement).checked; paint(); } }), '▭ Show the solid art (what Precise and Follow & attack measure)');
  const body = h('div', { class: 'pts' },
    frames,
    h('div', { class: 'pts-stage' }, canvas, tip),
    tryBar,
    artBar,
    artNote,
    handles,
    edit,
    h('div', { class: 'pts-btns' },
      h('button', { class: 'btn small', onclick: () => {
        const was = JSON.parse(before) as { pivot?: PointSprite['pivot']; points?: SpritePoint[] };
        if (was.pivot) s.pivot = was.pivot; else delete s.pivot;
        if (was.points) s.points = was.points; else delete s.points;
        sel = -1; changed(); renderControls(); paint();
      } }, '↶ Back to how it was'),
      h('button', { class: 'btn small primary', onclick: () => close() }, '✓ Done')),
    h('p', { class: 'hint tiny' }, `Places are shares of its box (${W} × ${H} px), so they grow with it. Collision masks are their own (🎯 Collision mask); they turn round this pivot too.`),
  );

  renderControls();
  const resize = new ResizeObserver(() => paint());
  const close = sheet(`📍 Pivot & points · ${obj.name}`, body, { wide: true, onClose: () => resize.disconnect() });
  resize.observe(canvas);
  requestAnimationFrame(paint);
  return close;
}

/** The names a block's point box can take for a node: its points' names (blank, '', is its pivot). */
export function pointChoices(obj: ObjectDef | null | undefined): string[] {
  return obj ? pointsOf(obj.sprite).map((p) => p.name) : [];
}

/** ✏️ The room editor: a placed copy's pivot (✛) and points (dots), drawn over it where they'll be as the game starts. */
export function markPlacedPoints(ctx: CanvasRenderingContext2D, obj: ObjectDef, x: number, y: number, w: number, h: number, scale: number) {
  if (!pointsOf(obj.sprite).length && !(obj.sprite as PointSprite).pivot) return;
  drawPointMarks(ctx, { x, y, w, h, angle: 0, angleUsed: false, flipX: false, flipY: false, anim: '', imageIndex: 0, modelDir: 0, obj }, 1 / Math.max(0.05, scale));
}

/**
 * 📍 The inspector's card: the pivot and points drawn small, the pivot's quick places, the points' list, and
 * Edit points… (the editor above). `hooks.changed` after a change; `hooks.field` is the inspector's labelled row.
 */
export function pointsCard(obj: ObjectDef, hooks: { changed(): void; field(label: string, input: HTMLElement): HTMLElement; emoji?: string }): HTMLElement {
  const s = obj.sprite as PointSprite;
  const W = Math.max(1, s.w), H = Math.max(1, s.h);
  const pv = pivotOf(s), pts = pointsOf(s);
  // the picture, small, with its marks
  const cv = h('canvas', { class: 'pts-preview', width: 192, height: 192 }) as HTMLCanvasElement;
  const paint = () => {
    const g = cv.getContext('2d');
    if (!g) return;
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.clearRect(0, 0, 96, 96);
    const k = Math.min(96 / (W * 1.5), 96 / (H * 1.5));
    const n = nodeFor(obj, { x: (96 - W * k) / 2, y: (96 - H * k) / 2, w: W * k, h: H * k }, { anim: s.sheet?.anims[0]?.name ?? '', col: 0, dir: 0, turn: 0, mirror: false }, hooks.emoji);
    paintArt(g, obj, n, images);
    pts.forEach((p, i) => { const at = pointAt(n, p.name); g.fillStyle = POINT_COLOURS[i % POINT_COLOURS.length]; g.strokeStyle = '#fff'; g.lineWidth = 1; g.beginPath(); g.arc(at.x, at.y, 3.5, 0, Math.PI * 2); g.fill(); g.stroke(); });
    const c = pointAt(n, '');
    drawCross(g, c.x, c.y, 5, false);
  };
  const images = picturesFor(obj, state.project.assets, paint);
  setTimeout(paint);
  // the pivot's quick places (and "its own place" when it's elsewhere)
  const preset = PRESETS.find(([x, y]) => x === pv.x && y === pv.y);
  const pick = h('select', {
    'aria-label': 'Pivot',
    onchange: (e: Event) => {
      const i = Number((e.target as HTMLSelectElement).value);
      const p = PRESETS[i];
      if (!p) return;
      if (p[0] === 0.5 && p[1] === 0.5) delete s.pivot; else s.pivot = { x: p[0], y: p[1] };
      hooks.changed();
    },
  },
    PRESETS.map(([x, y, arrow, words], i) => h('option', { value: i, selected: preset ? preset[0] === x && preset[1] === y : false }, `${arrow} ${words}`)),
    !preset && h('option', { value: -1, selected: true }, `✛ its own place (${Math.round(pv.x * W)}, ${Math.round(pv.y * H)} px)`));
  return h('div', { class: 'card pts-card' },
    h('div', { class: 'section-title' }, '📍 Pivot & points'),
    h('div', { class: 'pts-card-row' },
      cv,
      h('div', { class: 'pts-sum' },
        hooks.field('✛ Pivot', pick),
        pts.length
          ? pts.map((p, i) => {
            const own = Object.keys(p.frames ?? {}).length;
            return h('div', { class: 'pts-sum-row' }, h('span', { class: 'pts-dot', style: { '--k': POINT_COLOURS[i % POINT_COLOURS.length] } }), h('b', null, p.name),
              h('span', null, `${Math.round(p.x * W)}, ${Math.round(p.y * H)} px${own ? ` · ${own} frame${own > 1 ? 's' : ''} its own` : ''}`));
          })
          : h('p', { class: 'hint tiny' }, `No points yet (room for ${MAX_POINTS}): a Muzzle to fire from, a Hand to hold things, a Turret for a turret to ride on.`))),
    h('button', { class: 'btn', onclick: () => openPointsEditor(obj, hooks.changed, hooks.emoji ? { emoji: hooks.emoji } : {}) }, '📍 Edit pivot & points…'),
    // 🎓 the two-minute lesson: a turret on a hull (its pivot, a Muzzle, riding, firing)
    h('button', { class: 'btn small pts-learn', onclick: () => void import('../tutorial/lessons').then((m) => m.openLessons({ about: 'points' })) }, '🎓 Lesson: a turret on a hull'),
    h('p', { class: 'hint tiny' }, 'Blocks: 📍 Make … at my point (a shot from the Muzzle), 🔗 Ride on … at its point (a turret on its hull). 🪢 Joint (below) hangs it from another node’s point by a rope, a pin or a spring. Code: self.pointAt(\'Muzzle\'). It turns round its pivot, and riders sit on it.'),
  );
}
