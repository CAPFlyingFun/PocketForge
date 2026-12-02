// ⌨️ A way out of the phone's keyboard, from any box in the app.
//
// An iPhone's number pad has no Return key at all, and its letter keyboard's Return did nothing in most of our boxes:
// once a box had the keyboard up there was no way to put it away, and the keyboard covered the box itself (a sheet
// sits in the middle of the screen, and the keyboard doesn't make the screen any shorter for it).
//
// So, on a touch screen, while a box has the keyboard:
//  - a ✓ Done button floats just above the keyboard. It puts the keyboard away (and, on a box marked
//    `data-done="enter"`, first does what that box's Return does: the value sheet's typed number is used);
//  - an open sheet is fitted into the part of the screen the keyboard leaves, and the box is scrolled into view in it.
// A mouse-and-keyboard computer never sees any of it.

/** Boxes that bring the keyboard up (not ticks, sliders, colours, files or buttons). */
const KEYBOARD_TYPES = new Set(['', 'text', 'number', 'search', 'email', 'url', 'tel', 'password']);

/** Does this element bring up the on-screen keyboard? */
export function bringsKeyboard(el: Element | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return KEYBOARD_TYPES.has((el.getAttribute('type') ?? '').toLowerCase()) && !el.readOnly && !el.disabled;
  return false;
}

/** A finger, not a mouse: a phone or a tablet. */
function touchScreen(): boolean {
  return (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints ?? 0) > 0;
}

/** ✓ Done on a box: do what its Return does (only where it is marked to), then put the keyboard away. */
export function doneWith(el: HTMLInputElement | HTMLTextAreaElement) {
  if (el.dataset.done === 'enter') el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  // (the Return may have closed the sheet the box was in: blur it only if it's still the one typed in)
  if (document.activeElement === el) el.blur();
}

let installed = false;

/** Install once, at start-up. */
export function installKeyboardDone() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const vv = window.visualViewport;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'kb-done';
  btn.dataset.role = 'keyboard-done';
  btn.textContent = '✓ Done';
  btn.setAttribute('aria-label', 'Done typing: put the keyboard away');
  btn.hidden = true;
  // (pointerdown is stopped so the box keeps the keyboard until the tap is finished: the click then does the work)
  btn.addEventListener('pointerdown', (e) => e.preventDefault());
  btn.addEventListener('mousedown', (e) => e.preventDefault());
  btn.addEventListener('click', () => {
    const el = document.activeElement;
    if (bringsKeyboard(el)) doneWith(el);
    hide();
  });
  document.body.appendChild(btn);

  /** Where the keyboard leaves the screen: the visual viewport (the whole window when there is none). */
  const visible = () => ({ top: vv?.offsetTop ?? 0, height: vv?.height ?? window.innerHeight, left: vv?.offsetLeft ?? 0, width: vv?.width ?? window.innerWidth });

  /** The ✓ Done button just above the keyboard, at the right. */
  function place() {
    const v = visible();
    btn.style.top = `${Math.round(v.top + v.height - 48)}px`;
    btn.style.left = 'auto';
    btn.style.right = `${Math.max(8, Math.round(window.innerWidth - (v.left + v.width) + 8))}px`;
  }

  /** Every open sheet fitted above the keyboard (or given the whole screen back once it's gone). */
  function fitSheets() {
    const v = visible();
    const keyboardUp = v.height < window.innerHeight - 80;
    for (const b of document.querySelectorAll<HTMLElement>('.sheet-backdrop')) {
      if (keyboardUp) { b.style.top = `${v.top}px`; b.style.height = `${v.height}px`; b.style.bottom = 'auto'; }
      else { b.style.top = ''; b.style.height = ''; b.style.bottom = ''; }
    }
  }

  /** The box being typed in, scrolled into the part of its sheet or panel the keyboard leaves. */
  function showBox() {
    const el = document.activeElement;
    if (!bringsKeyboard(el)) return;
    const v = visible();
    const r = el.getBoundingClientRect();
    if (r.bottom > v.top + v.height - 56 || r.top < v.top) el.scrollIntoView({ block: 'center', inline: 'nearest' });
  }

  function show() {
    if (!touchScreen()) return;
    btn.hidden = false;
    place();
    fitSheets();
  }
  function hide() {
    btn.hidden = true;
    fitSheets();
  }

  document.addEventListener('focusin', (e) => {
    if (bringsKeyboard(e.target as Element)) { show(); setTimeout(showBox, 350); }
  });
  document.addEventListener('focusout', () => {
    // (the next box may be taking the keyboard straight over: look once the focus has landed)
    setTimeout(() => { if (!bringsKeyboard(document.activeElement)) hide(); }, 60);
  });
  // ⏎ on a box marked for it: the keyboard put away as well (the box's own handler did the rest)
  document.addEventListener('keydown', (e) => {
    const el = e.target as Element;
    if (e.key === 'Enter' && e.isTrusted && el instanceof HTMLInputElement && bringsKeyboard(el) && el.dataset.done === 'blur') el.blur();
  });
  const follow = () => { if (!btn.hidden) { place(); fitSheets(); showBox(); } };
  vv?.addEventListener('resize', follow);
  vv?.addEventListener('scroll', follow);
  window.addEventListener('resize', follow);
}
