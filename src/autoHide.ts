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
// Added to the Home Screen, an iPhone can lay its page out a status bar shorter than the screen after the phone is
// turned, and on opening (seen: 873 of 932 on an iPhone 15 Plus held upright; Joshua, 2026-12-03, of the editor:
// "this small gap at the bottom still… it should automatically keep the main screen and view size at the device's
// actual screen size… make sure it updates the size on each open, as well as on each rotation"). The page then
// stops that much short of the bottom, its colour in a strip under it. The screen's own size is known
// (screen.width / height): while the page is the whole screen's width and is laid out less than its height, what
// fills the screen is made that tall -- the editor's page (--app-h on <html>, style.css) and every full-screen layer
// (a game being played, Home, the bone editor…).
// WHEN IT IS LOOKED AT AGAIN: as the page opens; on a resize, a turn, the visible area changing; coming back to the
// app; and each of those again 0.1, 0.25, 0.6 and 1.2 s later -- an iPhone tells the new size a little late.
// ============================================================

/** The most an iPhone's report is believed to fall short by (a status bar and a little): more is something else. */
const SHORT_MOST = 120;

/** Opened from the Home Screen (iOS's own flag, or the app's display mode as the browser says it). */
function homeScreenApp(): boolean {
  if ((navigator as { standalone?: boolean }).standalone) return true;
  try { return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: minimal-ui)').matches; } catch { return false; }
}

/**
 * The screen's full height for an iPhone Home Screen app, in the page's CSS pixels (the screen's points over the page's
 * zoom), otherwise null: its page is always the whole screen there (viewport-fit=cover, a see-through status bar), so
 * it is given the screen's own height whatever the phone reports -- a page told 932 and laid out 873 can't be caught by
 * its numbers (Joshua, 2026-12-03, after 2.3.18: "the whole thing is still offset up"). Which way it is held, and the
 * zoom, are read by the window's WIDTH, which an iPhone tells right; its height is what it tells short.
 */
export function fullScreenHeight(): number | null {
  if (!homeScreenApp()) return null;
  const z = zoomedScreen();
  if (!z) return null;
  // (the window's height and the page's as laid out -- the page's when it is this window's: far less is something else)
  const doc = typeof document !== 'undefined' && document.defaultView === window ? document.documentElement?.clientHeight ?? 0 : 0;
  const laid = doc > 0 ? Math.min(window.innerHeight, doc) : window.innerHeight;
  // (how far short of the screen the page is laid out, in the screen's own points)
  const short = z.down - laid * z.zoom;
  return short >= -2 && short <= SHORT_MOST ? Math.ceil(z.down / z.zoom) : null;
}

/** Safari's page zoom steps (aA › − / +, Settings › Safari › Page Zoom). */
const ZOOMS = [0.5, 0.75, 0.85, 1, 1.15, 1.25, 1.5, 1.75, 2, 2.5, 3];

/**
 * 🔍 The page's zoom (Safari's page zoom: a Home Screen app takes its website's) and the screen's size across and down
 * as held, in the screen's points. Joshua's iPhone, 2026-12-03 (Help's 📱 line): "window 374×759 · screen 430×932" --
 * the page zoomed 115%, so the window is never the screen's width and nothing here thought it a Home Screen app the
 * whole screen's size (2.3.20 to 2.3.26). Which way it is held is the window's own shape; the zoom is the screen's width
 * over the window's, kept only near one of Safari's steps -- an iPad's split view (a window part of the screen's width)
 * is not a zoom, nor is a window whose height times that "zoom" is past the screen.
 */
export function zoomedScreen(): { zoom: number; across: number; down: number } | null {
  if (typeof screen === 'undefined' || typeof window === 'undefined') return null;
  const long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height);
  const w = window.innerWidth, hh = window.innerHeight;
  if (!(w > 0 && hh > 0 && long > 0)) return null;
  const upright = hh >= w;
  const across = upright ? short : long, down = upright ? long : short;
  const raw = across / w;
  const step = ZOOMS.find((z) => Math.abs(raw - z) <= z * 0.015);
  if (step === undefined) return null;
  // (a window taller, at that zoom, than the screen: not the whole screen zoomed)
  if (hh * step > down + 2) return null;
  return { zoom: step, across, down };
}

/** 📱 The page's safe-area insets now, in CSS pixels (a hidden box padded by them: env() can't be read straight). */
export function insetsNow(): { t: number; r: number; b: number; l: number } {
  let probe = document.getElementById('pf-safe-probe');
  if (!probe) {
    probe = document.createElement('div');
    probe.id = 'pf-safe-probe';
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;left:0;top:0;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
    document.body.append(probe);
  }
  const cs = getComputedStyle(probe), n = (k: string) => Math.round(parseFloat(cs.getPropertyValue(k)) || 0);
  return { t: n('padding-top'), r: n('padding-right'), b: n('padding-bottom'), l: n('padding-left') };
}

/** 📱 What the phone tells of its screen now, in a line (Help, and a game played with 🐞 on: so a screenshot of it
 *  says what an iPhone did). */
export function screenLine(): string {
  const vv = window.visualViewport;
  const doc = document.documentElement;
  const kept = getComputedStyle(doc).getPropertyValue('--app-h').trim();
  const i = insetsNow();
  const full = fullScreenHeight();
  return `📱 window ${window.innerWidth}×${window.innerHeight} · page ${doc.clientHeight} · screen ${screen.width}×${screen.height}`
    + `${vv ? ` · seen ${Math.round(vv.height)}${vv.offsetTop ? ` @${Math.round(vv.offsetTop)}` : ''}` : ''}${window.scrollY ? ` · scrolled ${Math.round(window.scrollY)}` : ''}`
    + ` · safe ${i.t}/${i.r}/${i.b}/${i.l}`
    + `${(() => { const z = zoomedScreen(); return z ? (z.zoom !== 1 ? ` · zoom ${Math.round(z.zoom * 100)}%` : '') : ' · zoom ?'; })()}`
    + ` · ${homeScreenApp() ? 'app' : 'browser'}${kept ? ` · kept ${kept}` : ''}${full ? ` · full ${full}` : ' · full —'}`
    + `${heals ? ` · healed ×${heals}` : ''}`;
}

// ============================================================
// 🩹 AN IPHONE ASKED TO MEASURE AGAIN
// ------------------------------------------------------------
// The page laid out short of the screen in a Home Screen app is iOS's own mistake (WebKit bug 301994, and after the
// keyboard): the web view stays short until something makes WebKit lay the page out afresh. Taking the page away and
// putting it back in one go does that (one reported cure: dev.to, "Fixing the iOS standalone-PWA keyboard bug that
// shrinks your viewport for good") -- nothing is drawn between, so nothing flickers. Done when the window is short of
// the screen, at most once every 3 s, never while a text box is typed in (it would close the keyboard). What was
// scrolled is put back. NOT MEASURED on an iPhone yet (Joshua's phone is the test): the 📱 line says "healed ×n".
// ============================================================
let heals = 0;
let healedAt = -Infinity;
function healViewport() {
  if (typeof document === 'undefined' || !document.body || !homeScreenApp() || typing()) return;
  const z = zoomedScreen();
  if (!z) return;
  // (how far short of the screen the window is, in the screen's points)
  const gap = z.down - window.innerHeight * z.zoom;
  if (gap < 20 || gap > SHORT_MOST) return;
  const now = performance.now();
  if (now - healedAt < 3000) return;
  healedAt = now;
  heals++;
  // (what was scrolled, put back after: a box taken off the page forgets where it was scrolled to)
  const scrolled: [Element, number, number][] = [];
  for (const el of document.body.querySelectorAll('*')) if (el.scrollTop || el.scrollLeft) scrolled.push([el, el.scrollTop, el.scrollLeft]);
  const body = document.body, was = body.style.display;
  body.style.display = 'none';
  void body.offsetHeight;
  body.style.display = was;
  void body.offsetHeight;
  for (const [el, t, l] of scrolled) { el.scrollTop = t; el.scrollLeft = l; }
}

/** What is kept the screen's height, each told again whenever the screen may have changed. */
const fits = new Set<() => void>();
let wired = false;
let later: number[] = [];
const fitAll = () => { healViewport(); for (const f of fits) f(); };
const fitSoon = () => {
  fitAll();
  for (const t of later) window.clearTimeout(t);
  later = [100, 250, 600, 1200].map((ms) => window.setTimeout(fitAll, ms));
};
function wire() {
  if (wired) return;
  wired = true;
  window.addEventListener('resize', fitSoon);
  window.addEventListener('orientationchange', fitSoon);
  window.addEventListener('pageshow', fitSoon);
  window.addEventListener('focus', fitSoon);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) fitSoon(); });
  window.visualViewport?.addEventListener('resize', fitSoon);
  try { screen.orientation?.addEventListener('change', fitSoon); } catch { /* (older Safari: no screen.orientation) */ }
}
function keep(fit: () => void): () => void {
  wire();
  fits.add(fit);
  fitSoon();
  return () => { fits.delete(fit); };
}

/** A text box being typed in (the keyboard up): the page left where the phone put it. */
function typing(): boolean {
  const a = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
  if (!a) return false;
  if (a.isContentEditable || a.tagName === 'TEXTAREA') return true;
  return a.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|color|file)$/i.test((a as HTMLInputElement).type);
}
/** The page put back at its top: an iPhone can leave it shifted up after a turn, the keyboard, or coming back (Joshua,
 *  2026-12-03: "it shifted the whole thing up sometimes") -- the editor and a game never scroll the page itself. */
function unshift() {
  if (typing()) return;
  if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
  const se = document.scrollingElement as HTMLElement | null;
  if (se && (se.scrollTop || se.scrollLeft)) { se.scrollTop = 0; se.scrollLeft = 0; }
}

/** The page kept the screen's whole height: --app-h on <html> (style.css), and .pf-tall while it is set; and kept at its top. */
export function keepPageHeight(): () => void {
  let was = '';
  const onScroll = () => { if (window.scrollY || window.scrollX) requestAnimationFrame(unshift); };
  window.addEventListener('scroll', onScroll, { passive: true });
  const unkeep = keep(() => {
    unshift();
    const h = fullScreenHeight();
    const v = h ? `${h}px` : '';
    if (v === was) return;
    was = v;
    const root = document.documentElement;
    if (v) root.style.setProperty('--app-h', v); else root.style.removeProperty('--app-h');
    root.classList.toggle('pf-tall', !!v);
  });
  return () => { unkeep(); window.removeEventListener('scroll', onScroll); };
}

/** Keeps a fixed, full-screen element (a game's overlay or canvas) the screen's whole height. */
export function keepFullHeight(el: HTMLElement): () => void {
  return keep(() => {
    const h = fullScreenHeight();
    el.style.height = h ? `${h}px` : '';
    el.style.bottom = h ? 'auto' : '';
  });
}
