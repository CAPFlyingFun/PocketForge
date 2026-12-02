// ============================================================
// 🧭 ART FACES: which way a node's picture points
// ------------------------------------------------------------
// Read whenever something turns or mirrors the node (🧭 Faces where it goes, Point at, its angle), so a picture
// drawn pointing up (a bug seen from above) turns with its head first. Set it three ways:
//   - the 8 arrows of a compass (→ ↗ ↑ ↖ ← ↙ ↓ ↘),
//   - any angle in degrees (0 is East →, counting counter-clockwise: 90 ↑, 180 ←, 270 ↓),
//   - 📐 Measure: its picture, big; tap its BACK end, then its FRONT end -- the line between the two taps is the way it
//     points (no centre needed: the game turns the picture round its 📍 pivot, which changes where it spins, never
//     which way it faces). 🧲 Snap rounds it to the nearest of the 8 arrows; off, it's the exact degree.
// 🧭 Auto (an emoji whose Art faces isn't set): the emoji's own way on the device it's played on -- an iPhone's,
// Windows' and Android's emoji don't all point the same way (emojiFacing.ts). Set by hand, it's the same everywhere.
// ============================================================

import { h, sheet } from '../ui';
import { drawSprite } from '../runtime';
import { emojiArtFacing, emojiArtFacings } from '../emojiFacing';
import type { Project, Sprite } from '../types';

/** The compass: [degrees, arrow, name] in a 3 × 3 grid, 📐 Measure in its middle. */
const COMPASS: [number, string, string][] = [
  [135, '↖', 'Up-left'], [90, '↑', 'Up'], [45, '↗', 'Up-right'],
  [180, '←', 'Left'], [-1, '📐', 'Measure'], [0, '→', 'Right'],
  [225, '↙', 'Down-left'], [270, '↓', 'Down'], [315, '↘', 'Down-right'],
];
const SNAP_KEY = 'pf-facing-snap';

/** An angle in whole degrees, 0..359. */
const norm = (a: number) => ((Math.round(a) % 360) + 360) % 360;
/** Its arrow and name, when it's one of the 8 (else its degrees). */
export function facingName(deg: number): string {
  const c = COMPASS.find(([d]) => d === norm(deg));
  return c ? `${c[1]} ${c[2]}` : `${norm(deg)}°`;
}
/** The way from the back end to the front end, in degrees (0 →, counter-clockwise; y grows down the screen). */
export function angleFromTaps(back: { x: number; y: number }, front: { x: number; y: number }, snap = false): number {
  const a = (Math.atan2(-(front.y - back.y), front.x - back.x) * 180) / Math.PI;
  return snap ? norm(Math.round(a / 45) * 45) : norm(a);
}

/** Which way a look's picture points now: set by hand, or (🧭 Auto) its emoji's own on this device. */
export function effectiveFacing(sprite: Sprite): number {
  return norm(sprite.facing ?? (sprite.shape === 'emoji' ? emojiArtFacing(sprite.emoji) ?? 0 : 0));
}

/** The Art faces setting: 🧭 Auto (an emoji), the compass, a degrees box, and 📐 Measure. */
export function artFacesField(sprite: Sprite, project: Project, changed: () => void): HTMLElement {
  // (set by hand, even → Right, it's kept: the same on every device)
  const set = (deg: number) => { sprite.facing = norm(deg); changed(); };
  const isEmoji = sprite.shape === 'emoji', auto = isEmoji && sprite.facing === undefined;
  const now = effectiveFacing(sprite);
  const grid = h('div', { class: 'facing-compass' }, COMPASS.map(([deg, arrow, name]) => deg < 0
    ? h('button', { class: 'facing-btn measure', title: 'Measure: tap its back end, then its front end', 'aria-label': 'Measure which way it faces', onclick: () => measureFacing(sprite, project, set) }, arrow)
    : h('button', { class: 'facing-btn' + (now === deg ? (auto ? ' auto' : ' active') : ''), title: `${name} (${deg}°)`, 'aria-label': name, onclick: () => set(deg) }, arrow)));
  const degrees = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 359, step: 1, value: now, 'aria-label': 'Art faces, in degrees',
    onchange: (e: Event) => set(Number((e.target as HTMLInputElement).value) || 0) });
  // 🧭 Auto: what this emoji is on each kind of device
  const each = isEmoji ? emojiArtFacings(sprite.emoji) : null;
  const known = !!each && (each.apple !== undefined || each.google !== undefined || each.microsoft !== undefined);
  const way = (d: number | undefined) => (d === undefined ? '→ (no way)' : facingName(d));
  const autoBtn = isEmoji && h('button', { class: 'btn small facing-auto' + (auto ? ' active' : ''), title: 'Its emoji’s own way, on each device',
    onclick: () => { delete sprite.facing; changed(); } }, auto ? '🧭 Auto ✓' : '🧭 Auto');
  const hint = auto
    ? known ? `🧭 Auto: its emoji’s own way on each device — iPhone ${way(each!.apple)}, Android ${way(each!.google)}, Windows ${way(each!.microsoft)}. Tap an arrow to set one for every device.`
      : `🧭 Auto: this emoji isn’t one PocketForge knows a way for (→). Tap an arrow, or 📐 measure it.`
    : `Set by hand: ${facingName(now)}, the same on every device.${isEmoji ? ' 🧭 Auto: its emoji’s own on each.' : ''} 0° is →, counting round to the left (90° ↑). 📐 measures it: tap its back, then its front.`;
  return h('div', { class: 'facing-field' },
    grid,
    h('div', { class: 'facing-side' },
      autoBtn || null,
      h('label', { class: 'facing-deg' }, degrees, h('span', null, '°')),
      h('div', { class: 'hint tiny' }, hint)));
}

/** 📐 Its picture, big: tap its back end, then its front end; Save sets which way it faces. */
export function measureFacing(sprite: Sprite, project: Project, save: (deg: number) => void) {
  const SIZE = 280;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const canvas = h('canvas', { class: 'facing-canvas', width: SIZE * dpr, height: SIZE * dpr, style: { width: `${SIZE}px`, height: `${SIZE}px` } }) as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  const images = new Map<string, HTMLImageElement>();
  const asset = sprite.shape === 'image' && sprite.assetId ? project.assets.find((a) => a.id === sprite.assetId) : undefined;
  if (asset) { const img = new Image(); img.onload = () => draw(); img.src = asset.dataUrl; images.set(asset.id, img); }
  let snap = false;
  try { snap = localStorage.getItem(SNAP_KEY) === '1'; } catch { /* (no storage: off) */ }
  const taps: { x: number; y: number }[] = [];
  const say = h('div', { class: 'facing-say' });
  const saveBtn = h('button', { class: 'btn primary', disabled: true, onclick: () => { if (taps.length === 2) { save(angleFromTaps(taps[0], taps[1], snap)); close(); } } }, '✓ Save') as HTMLButtonElement;
  const arrowLine = (from: { x: number; y: number }, to: { x: number; y: number }, colour: string, width: number, dash: number[] = []) => {
    const a = Math.atan2(to.y - from.y, to.x - from.x), head = 14;
    ctx.strokeStyle = colour; ctx.fillStyle = colour; ctx.lineWidth = width; ctx.setLineDash(dash);
    ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(to.x - head * Math.cos(a - 0.45), to.y - head * Math.sin(a - 0.45));
    ctx.lineTo(to.x - head * Math.cos(a + 0.45), to.y - head * Math.sin(a + 0.45));
    ctx.closePath(); ctx.fill();
  };
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    // (a faint grid, East → marked, so a picture's own edges show)
    ctx.fillStyle = '#14161c'; ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1;
    for (let i = 20; i < SIZE; i += 20) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, SIZE); ctx.moveTo(0, i); ctx.lineTo(SIZE, i); ctx.stroke(); }
    // its picture, as big as it fits, its own shape kept
    const k = 220 / Math.max(1, sprite.w, sprite.h), w = Math.max(1, sprite.w * k), hh = Math.max(1, sprite.h * k);
    drawSprite(ctx, sprite, (SIZE - w) / 2, (SIZE - hh) / 2, w, hh, sprite.color ?? '#ffffff', sprite.shape === 'emoji' ? sprite.emoji ?? '' : '', images);
    const mid = { x: SIZE / 2, y: SIZE / 2 };
    // (the way it faces now: a faint dashed arrow from its middle)
    if (taps.length < 2) {
      const a = (effectiveFacing(sprite) * Math.PI) / 180;
      arrowLine(mid, { x: mid.x + Math.cos(a) * 110, y: mid.y - Math.sin(a) * 110 }, 'rgba(255,255,255,0.35)', 2, [6, 6]);
    }
    // the taps: its back (blue), its front (red), and the arrow between them
    if (taps.length === 2) arrowLine(taps[0], taps[1], '#ffb547', 4);
    taps.forEach((t, i) => {
      ctx.fillStyle = i === 0 ? '#4da3ff' : '#ff5a6a';
      ctx.beginPath(); ctx.arc(t.x, t.y, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
    });
    say.textContent = taps.length === 0 ? '1️⃣ Tap its BACK end (its tail)'
      : taps.length === 1 ? '2️⃣ Now tap its FRONT end (its head)'
        : (() => {
          // (snapped: its arrow, and what was measured; exact: the degree, and its nearest arrow)
          const exact = angleFromTaps(taps[0], taps[1]), arrow = angleFromTaps(taps[0], taps[1], true);
          const words = snap ? `${facingName(arrow)} (measured ${exact}°)` : exact === arrow ? facingName(exact) : `${exact}° (nearest ${facingName(arrow)})`;
          return `It faces ${words} · tap again to start over`;
        })();
    saveBtn.disabled = taps.length !== 2;
  }
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    if (taps.length >= 2) taps.length = 0;
    taps.push({ x: ((e.clientX - r.left) / r.width) * SIZE, y: ((e.clientY - r.top) / r.height) * SIZE });
    draw();
  });
  const snapBox = h('input', { type: 'checkbox', checked: snap, onchange: (e: Event) => {
    snap = (e.target as HTMLInputElement).checked;
    try { localStorage.setItem(SNAP_KEY, snap ? '1' : '0'); } catch { /* (kept for now only) */ }
    draw();
  } });
  const close = sheet('📐 Which way does it face?', h('div', { class: 'facing-measure' },
    h('p', { class: 'hint' }, 'Tap its back end, then its front end. The arrow between them is the way its picture points (0° is → East). When the game turns it, it spins round its 📍 pivot — that changes where it spins, not which way it faces.'),
    canvas,
    say,
    h('label', { class: 'field check' }, snapBox, h('span', null, '🧲 Snap to the 8 arrows (off: the exact degree, for a picture that points in between)')),
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn', onclick: () => { taps.length = 0; draw(); } }, '↺ Start over'),
      saveBtn)));
  draw();
}
