// editor/builderLink.ts
// ------------------------------------------------------------
// 🧍 THE CHARACTER BUILDER, OPENED OVER POCKETFORGE.
//
// Joshua, 2026-12-02: "keep how it is now saving from CCBS, and importing from the Zip, only add a link from PF to
// CCBS and a custom link with a x button to close after you save the look and everything so it can run over PF
// without opening in a new browser especially if I have PF saved as a PWA app."
//
// The builder's own site is shown in a full-screen frame over the editor, with a bar and ✕ on top -- no new tab, no
// leaving the app (a PocketForge kept on the Home Screen as an app would open a plain link in Safari, outside it).
// Nothing is handed across: you make her there and SAVE her (its Library) or EXPORT her, as always; then ✕. On the
// same website PocketForge reads the characters saved in the builder on this device (ccbsPicker.ts
// `buildersOwnBook`), so one saved there is in the list as soon as the frame closes; an export is imported as before.
//
// Its address carries ?pf=1 (the builder doesn't use it yet; it can tell it was opened from PocketForge later).
// Closing the frame lets the builder go -- its graphics and its memory with it.
// ------------------------------------------------------------
import { h } from '../ui';

/** The builder's own site. */
export const BUILDER_SITE = 'https://capflyingfun.github.io/Custom-Character-Builder-System/';

/**
 * Where to open the builder from here: on the same website (PocketForge's own site, or a copy laid out the same way:
 * .../PocketForge/ beside .../Custom-Character-Builder-System/), the builder next door -- the same website, so what is
 * saved there is read here; anywhere else (a downloaded copy of PocketForge), its own site.
 */
export function builderAddress(here: string = globalThis.location?.href ?? ''): string {
  try {
    const u = new URL(here);
    if (/^https?:$/.test(u.protocol) && (u.hostname === 'capflyingfun.github.io' || /\/PocketForge\//i.test(u.pathname))) {
      return new URL('/Custom-Character-Builder-System/?pf=1', u.origin).href;
    }
  } catch { /* not an address: its own site */ }
  return `${BUILDER_SITE}?pf=1`;
}

let open: { close: () => void } | null = null;

/** Open the builder over PocketForge. `onClose` runs once it's closed (to read what was saved there). */
export function openBuilder(onClose?: () => void): void {
  if (open) return;
  const frame = h('iframe', {
    class: 'builder-frame', src: builderAddress(), title: 'Character Builder',
    allow: 'fullscreen; clipboard-read; clipboard-write', 'data-role': 'builder-frame',
  }) as HTMLIFrameElement;
  const loading = h('div', { class: 'builder-loading hint' }, 'Opening the Character Builder…');
  frame.addEventListener('load', () => loading.remove(), { once: true });
  let shut = false;
  const close = () => {
    if (shut) return;
    shut = true;
    open = null;
    window.removeEventListener('popstate', onBack);
    window.removeEventListener('keydown', onKey);
    // (the frame emptied before it goes: the builder's graphics and memory let go at once)
    try { frame.src = 'about:blank'; } catch { /* fine */ }
    layer.remove();
    onClose?.();
  };
  // (a phone's back gesture closes it, rather than leaving PocketForge)
  const onBack = () => close();
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') shut || closeByHand(); };
  const closeByHand = () => { if (history.state?.pfBuilder) history.back(); else close(); };
  const layer = h('div', { class: 'builder-layer', 'data-role': 'builder-layer' },
    h('div', { class: 'builder-bar' },
      h('span', { class: 'builder-title' }, '🧍 Character Builder'),
      h('span', { class: 'builder-note hint tiny' }, 'Save her in its Library, then ✕'),
      h('button', { class: 'builder-close', type: 'button', 'aria-label': 'Close the Character Builder', 'data-role': 'builder-close', onclick: closeByHand }, '✕')),
    h('div', { class: 'builder-body' }, loading, frame));
  document.body.append(layer);
  try { history.pushState({ ...(history.state ?? {}), pfBuilder: 1 }, ''); } catch { /* fine */ }
  window.addEventListener('popstate', onBack);
  window.addEventListener('keydown', onKey);
  open = { close };
}

/** Is the builder open over PocketForge? */
export const builderOpen = () => !!open;
