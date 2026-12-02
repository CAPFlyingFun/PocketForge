// ============================================================
// 🙈 BUTTONS OVER A GAME THAT GET OUT OF ITS WAY
// ------------------------------------------------------------
// The buttons PocketForge puts over a game while it plays (the editor's ↻ 🐞 🔊 ■, an exported game's 🔇) sit in
// the game's own top corner -- over its coins, its energy, its ⚙️. So they fade away a few seconds after the game
// starts, and again a few seconds after each use. They come back with:
//   - 📱 three fingers on the screen at once,
//   - 💻 the U key (not while typing in a box),
//   - a faint dot left in their corner: tap it.
// While `keep()` says so (🐞 debug on), they stay.
//
//   const off = autoHide(bar, { keep: () => game.debug });   // ... off() when the game stops
// ============================================================

/** How long the buttons stay after the game starts, or after they're used (ms). */
export const AUTO_HIDE_MS = 3000;

export function autoHide(bar: HTMLElement, opts: { keep?: () => boolean; after?: number } = {}): () => void {
  const after = opts.after ?? AUTO_HIDE_MS;
  bar.classList.add('auto-hide');
  // the faint dot in their corner (a big enough target to tap; only the dot in its middle shows)
  const dot = document.createElement('button');
  dot.className = 'auto-hide-dot';
  dot.setAttribute('aria-label', 'Show the buttons');
  dot.hidden = true;
  bar.after(dot);
  let timer = 0;
  const hide = () => {
    window.clearTimeout(timer);
    // (🐞 debug on, or a finger still on them: they stay a while longer)
    if (opts.keep?.()) { timer = window.setTimeout(hide, after); return; }
    bar.classList.add('faded');
    dot.hidden = false;
  };
  let swallowUntil = 0;
  const show = (stay = after) => {
    bar.classList.remove('faded');
    dot.hidden = true;
    window.clearTimeout(timer);
    timer = window.setTimeout(hide, stay);
  };
  const shown = () => !bar.classList.contains('faded');
  // (using one of them: they stay for another few seconds)
  const onBar = (e: Event) => { if (performance.now() >= swallowUntil) show(); else { e.preventDefault(); e.stopPropagation(); } };
  // (the dot: the buttons come back, for longer -- and the rest of that same tap is swallowed: its click used to land
  // on the ↻ Restart that had just appeared under the finger, and restarted the game, losing what was earned --
  // found playtesting, twice)
  const onDot = (e: Event) => {
    e.preventDefault(); e.stopPropagation();
    // (held as long as the finger is down, and a moment after it lifts, for the click that follows)
    swallowUntil = Infinity;
    const lift = () => { swallowUntil = performance.now() + 400; window.removeEventListener('pointerup', lift, true); window.removeEventListener('pointercancel', lift, true); };
    window.addEventListener('pointerup', lift, true);
    window.addEventListener('pointercancel', lift, true);
    show(after * 2);
  };
  // (a click on the dot with no finger before it -- a keyboard, a screen reader -- just shows them)
  const onDotClick = (e: Event) => { e.preventDefault(); e.stopPropagation(); if (!shown()) show(after * 2); };
  const onBarClick = (e: Event) => { if (performance.now() < swallowUntil) { e.preventDefault(); e.stopPropagation(); } };
  // 📱 three fingers on the screen
  const onTouch = (e: TouchEvent) => { if (e.touches.length >= 3) show(); };
  // 💻 U, not while typing
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || (e.key !== 'u' && e.key !== 'U')) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (shown()) hide(); else show();
  };
  bar.addEventListener('pointerdown', onBar, true);
  bar.addEventListener('click', onBarClick, true);
  dot.addEventListener('pointerdown', onDot);
  dot.addEventListener('click', onDotClick);
  window.addEventListener('touchstart', onTouch, { passive: true, capture: true });
  window.addEventListener('keydown', onKey);
  show();
  return () => {
    window.clearTimeout(timer);
    bar.removeEventListener('pointerdown', onBar, true);
    bar.removeEventListener('click', onBarClick, true);
    window.removeEventListener('touchstart', onTouch, { capture: true } as EventListenerOptions);
    window.removeEventListener('keydown', onKey);
    dot.remove();
    bar.classList.remove('auto-hide', 'faded');
  };
}

// ============================================================
// 📱 A HOME SCREEN APP ON AN IPHONE, A STATUS BAR SHORT
// ------------------------------------------------------------
// Added to the Home Screen, an iPhone can report its screen a status bar shorter than it is after the phone is
// turned (seen: 873 of 932 on an iPhone 15 Plus held upright), and a full-screen game then stops that much short of
// the bottom, the page's colour in a strip under it. The screen's own size is known (screen.width / height); while
// the page is the whole screen's width and reports less than its height, what fills the screen is made that tall.
// ============================================================

/** The screen's full height, when an iPhone Home Screen app reports less (otherwise null). */
export function fullScreenHeight(): number | null {
  if (!(navigator as { standalone?: boolean }).standalone) return null;
  const long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height);
  const upright = window.innerHeight >= window.innerWidth;
  const across = upright ? short : long, tall = upright ? long : short;
  // (not the whole screen's width -- an iPad's split view: left as it is)
  if (Math.abs(window.innerWidth - across) > 2) return null;
  return tall > window.innerHeight + 1 ? tall : null;
}

/** Keeps a fixed, full-screen element (a game's overlay or canvas) the screen's whole height. */
export function keepFullHeight(el: HTMLElement): () => void {
  const fit = () => {
    const h = fullScreenHeight();
    el.style.height = h ? `${h}px` : '';
    el.style.bottom = h ? 'auto' : '';
  };
  let later = 0;
  const onTurn = () => { fit(); window.clearTimeout(later); later = window.setTimeout(fit, 400); };
  fit();
  window.addEventListener('resize', onTurn);
  window.addEventListener('orientationchange', onTurn);
  return () => {
    window.clearTimeout(later);
    window.removeEventListener('resize', onTurn);
    window.removeEventListener('orientationchange', onTurn);
  };
}
