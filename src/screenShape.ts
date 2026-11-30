// ============================================================
// 📐 THE SCREEN AROUND A GAME
// ============================================================
// With "keep it exact, UI uses the whole screen" (settings.fit 'ui') the game keeps its own shape -- a square, say,
// with bars above and below it on a phone -- and its 📌 screen UI (score, buttons, panels) is laid out on the WHOLE
// screen, bars and all. Played, the screen is the real one. In the editor it is drawn as a phone's around the game:
// this device's own shape on a phone or tablet, an iPhone's (19.5 : 9) on a computer.
import type { ProjectSettings } from './types';

/** The screen's shape to lay UI out on in the editor (long side over short side), turned the way the game is. */
export function editorScreenAspect(st: ProjectSettings): number {
  let lo = 9, hi = 19.5;
  try {
    if (matchMedia('(pointer: coarse)').matches) { lo = Math.min(screen.width, screen.height); hi = Math.max(screen.width, screen.height); }
  } catch { /* (no media queries: an iPhone's) */ }
  const r = hi / lo;
  return st.height > st.width ? 1 / r : st.height === st.width ? 1 / r : r;
}

/** A game view w × h made the screen's shape (aspect: width over height) around itself: never smaller either way. */
export function aroundView(w: number, h: number, aspect: number): { w: number; h: number } {
  return aspect > w / h ? { w: h * aspect, h } : { w, h: w / aspect };
}
