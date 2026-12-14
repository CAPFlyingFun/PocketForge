// loadingScreen.ts
// ------------------------------------------------------------
// ⏳ LOADING SCREENS: what covers the game while a room starts and its 3D models load (Joshua, 2026-12-14: "do we have the
// ability to create loading or transition screens where you can customize it by size, time, etc, add images, etc?").
//
// Pure, no game in it: the settings with their defaults, which screen a room goes in behind, and how one is DRAWN -- by the
// game as it covers, and by the editor's little preview, the same function. A picture is asked for by its asset's name.
// ------------------------------------------------------------
import type { LoadingScreen, Project, Room } from './types';

/** What a screen is when a field is left out. GAME TUNING. */
export const LOADING_DEFAULT: Required<Omit<LoadingScreen, 'on' | 'image' | 'logo' | 'title' | 'text'>> & { image: string; logo: string; title: string; text: string; on: boolean } = {
  on: true, background: '#101018', image: '', fit: 'cover', logo: '', logoSize: 0.4, logoY: 0.35, title: '', text: '',
  textColour: '#ffffff', textSize: 18, textY: 0.6, bar: 'bar', barColour: '#ffd24a', barY: 0.85,
  minSeconds: 0.8, maxSeconds: 12, fadeSeconds: 0.35, waitForModels: true, atStart: true, percent: true, eta: true, stats: false,
};
export type LoadingFull = typeof LOADING_DEFAULT;

/** A screen with every field filled in (numbers held to their ranges). */
export function fullLoading(l: LoadingScreen | undefined | null): LoadingFull {
  const d = LOADING_DEFAULT, x = l ?? {};
  const n = (v: unknown, fb: number, lo: number, hi: number) => { const k = Number(v); return Number.isFinite(k) && v !== '' && v != null ? Math.max(lo, Math.min(hi, k)) : fb; };
  return {
    on: x.on !== false,
    background: x.background || d.background, image: x.image ?? '', fit: x.fit ?? d.fit,
    logo: x.logo ?? '', logoSize: n(x.logoSize, d.logoSize, 0.05, 1), logoY: n(x.logoY, d.logoY, 0, 1),
    title: x.title ?? '', text: x.text ?? '',
    textColour: x.textColour || d.textColour, textSize: n(x.textSize, d.textSize, 8, 64), textY: n(x.textY, d.textY, 0, 1),
    bar: x.bar ?? d.bar, barColour: x.barColour || d.barColour, barY: n(x.barY, d.barY, 0, 1),
    minSeconds: n(x.minSeconds, d.minSeconds, 0, 30), maxSeconds: n(x.maxSeconds, d.maxSeconds, 0.5, 120), fadeSeconds: n(x.fadeSeconds, d.fadeSeconds, 0.05, 3),
    waitForModels: x.waitForModels !== false, atStart: x.atStart !== false,
    percent: x.percent !== false, eta: x.eta !== false, stats: x.stats === true,
  };
}

/** The screen a room goes in behind: its own, else the game's; null when neither exists or it is switched off. */
export function loadingFor(room: Room | undefined, project: Pick<Project, 'settings'>): LoadingFull | null {
  const own = room?.loading ?? project.settings.loading;
  if (!own || own.on === false) return null;
  const f = fullLoading(own);
  // (never longer than the most it may wait, and never a minimum past it)
  f.minSeconds = Math.min(f.minSeconds, f.maxSeconds);
  return f;
}

/** The line of a message that shows now: several lines rotate every 3 seconds. */
export function tipNow(text: string, time: number): string {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.length ? lines[Math.floor(Math.max(0, time) / 3) % lines.length] : '';
}

export interface LoadingDrawn {
  /** 0 to 1: how far along (the bar). */
  progress: number;
  /** Seconds since it began (rotating tips, moving dots). */
  time: number;
  /** 0 to 1: how much of it shows (a fade in or out). */
  alpha: number;
  /** An image asset's picture by its name (null: none by that name, or not decoded yet). */
  imageOf: (name: string) => CanvasImageSource | null;
  /** What is known about the wait: models ready of all (total 0: none to wait for), seconds so far, and seconds left as best estimated (null: not known). */
  stats?: { done: number; total: number; elapsed: number; eta: number | null };
  /** The sizes of a picture (a loaded <img>'s natural size, a canvas's). */
  sizeOf?: (img: CanvasImageSource) => { w: number; h: number };
}

const sizeOfDefault = (img: CanvasImageSource) => {
  const a = img as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
  return { w: a.naturalWidth || a.width || 1, h: a.naturalHeight || a.height || 1 };
};

/**
 * Draw a screen over (0,0)–(W,H), in the units of the ctx now (the game's pixels). The colour behind it fills the whole of
 * (0,0)–(W,H); a game that wants the letterbox bars covered too fills those itself first.
 */
export function drawLoadingScreen(ctx: CanvasRenderingContext2D, W: number, H: number, cfg: LoadingFull, d: LoadingDrawn) {
  const size = d.sizeOf ?? sizeOfDefault;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, d.alpha));
  ctx.fillStyle = cfg.background;
  ctx.fillRect(0, 0, W, H);
  // 🖼 the picture behind
  const bg = cfg.image ? d.imageOf(cfg.image) : null;
  if (bg) {
    const s = size(bg);
    if (cfg.fit === 'stretch') ctx.drawImage(bg, 0, 0, W, H);
    else {
      const k = cfg.fit === 'contain' ? Math.min(W / s.w, H / s.h) : Math.max(W / s.w, H / s.h);
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
      ctx.drawImage(bg, (W - s.w * k) / 2, (H - s.h * k) / 2, s.w * k, s.h * k);
      ctx.restore();
    }
  }
  // 🏷 the logo
  const lg = cfg.logo ? d.imageOf(cfg.logo) : null;
  if (lg) {
    const s = size(lg), w = W * cfg.logoSize, k = w / s.w;
    ctx.drawImage(lg, (W - w) / 2, H * cfg.logoY - (s.h * k) / 2, w, s.h * k);
  }
  // 🔤 the title and the message
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = cfg.textColour;
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 4;
  let y = H * cfg.textY;
  if (cfg.title) { ctx.font = `bold ${Math.round(cfg.textSize * 2)}px system-ui, sans-serif`; ctx.fillText(cfg.title, W / 2, y, W * 0.92); y += cfg.textSize * 1.9; }
  const tip = tipNow(cfg.text, d.time);
  if (tip) { ctx.font = `${Math.round(cfg.textSize)}px system-ui, sans-serif`; ctx.fillText(tip, W / 2, y, W * 0.92); }
  ctx.shadowBlur = 0;
  // ▬ the progress
  const p = Math.max(0, Math.min(1, d.progress));
  if (cfg.bar === 'bar') {
    const bw = W * 0.6, bh = Math.max(6, Math.round(H * 0.012)), bx = (W - bw) / 2, by = H * cfg.barY - bh / 2;
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, bh / 2); ctx.fill();
    if (p > 0) { ctx.fillStyle = cfg.barColour; ctx.beginPath(); ctx.roundRect(bx, by, Math.max(bh, bw * p), bh, bh / 2); ctx.fill(); }
  } else if (cfg.bar === 'dots') {
    const r = Math.max(4, Math.round(H * 0.01)), gap = r * 3.2, by = H * cfg.barY;
    for (let i = 0; i < 3; i++) {
      const on = (Math.floor(d.time * 3) % 3) === i;
      ctx.fillStyle = cfg.barColour; ctx.globalAlpha = Math.max(0, Math.min(1, d.alpha)) * (on ? 1 : 0.3);
      ctx.beginPath(); ctx.arc(W / 2 + (i - 1) * gap, by, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // 📊 the numbers under it: how far (%), about how long is left, and what is ready
  const st = d.stats;
  const words: string[] = [];
  if (cfg.percent) words.push(`${Math.round(p * 100)}%`);
  if (cfg.eta && st && st.eta != null && p < 1) words.push(st.eta < 0.5 ? 'almost done' : `about ${Math.ceil(st.eta)} s left`);
  const second: string[] = [];
  if (cfg.stats && st) { if (st.total > 0) second.push(`${st.done} of ${st.total} model${st.total === 1 ? '' : 's'} ready`); second.push(`${st.elapsed.toFixed(1)} s so far`); }
  if (cfg.bar !== 'none' || words.length || second.length) {
    ctx.fillStyle = cfg.textColour; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 3;
    const fs = Math.max(11, Math.round(cfg.textSize * 0.8));
    let ty = H * cfg.barY + (cfg.bar === 'none' ? 0 : Math.max(14, fs * 1.4));
    if (words.length) { ctx.font = `600 ${fs}px system-ui, sans-serif`; ctx.fillText(words.join('  ·  '), W / 2, ty, W * 0.92); ty += fs * 1.45; }
    if (second.length) { ctx.font = `${Math.round(fs * 0.85)}px system-ui, sans-serif`; ctx.globalAlpha = Math.max(0, Math.min(1, d.alpha)) * 0.8; ctx.fillText(second.join('  ·  '), W / 2, ty, W * 0.92); }
  }
  ctx.restore();
}
