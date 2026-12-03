// ai/pinScreen.ts
// ------------------------------------------------------------
// 🔐 The keys screen's PIN, on the 🤖 Forge AI sheet (its rules: ai/keyPin.ts):
//   • makePinScreen: the first time (or 🔁 Change PIN) -- the PIN typed twice, a 🫆 hint of his own, and when it's
//     asked: Always (on close) · After 15 minutes · Never.
//   • askPinScreen: a PIN saved and the screen locked -- the PIN, 🫆 Show hint, and Forgot PIN? (a warning that it
//     erases both saved keys and the PIN, answered Yes or No).
//   • pinSettings: inside the unlocked screen -- when it's asked, the hint, 🔁 Change PIN.
// Every control has a data-role (tests, the tutorial).
// ------------------------------------------------------------
import { h, toast } from '../ui';
import {
  PIN_ASKS, PIN_ASK_LABEL, PIN_HINT_MOST, PIN_LEAST, PIN_MOST, forgotPin, makePin, pinAsk, pinHint, pinWait, setPinAsk, tryPin, waitWords, type PinAsk,
} from './keyPin';

/** A PIN's box: digits on a phone's keypad, hidden as it's typed, never filled in by the browser. */
function pinBox(role: string, label: string, submit?: () => void): HTMLInputElement {
  const el = h('input', {
    class: 'ai-input ai-pin', type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: String(PIN_MOST),
    autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', 'data-role': role, 'aria-label': label, placeholder: label,
    onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && submit) { e.preventDefault?.(); submit(); } },
  }) as HTMLInputElement;
  el.setAttribute('spellcheck', 'false');
  return el;
}

/** The three "when it's asked" chips (one on). */
function askChips(on: PinAsk, pick: (a: PinAsk) => void): HTMLElement {
  const chips = PIN_ASKS.map((a) => h('button', { class: `ai-chip${a === on ? ' on' : ''}`, type: 'button', 'data-role': `ai-pin-ask-${a}`, 'aria-pressed': String(a === on), onclick: () => {
    for (const c of chips) { const me = c.getAttribute('data-role') === `ai-pin-ask-${a}`; c.classList.toggle('on', me); c.setAttribute('aria-pressed', String(me)); }
    pick(a);
  } }, PIN_ASK_LABEL[a]));
  return h('div', { class: 'ai-chips' }, chips);
}

/**
 * 🔐 Make a PIN (the first time) or change it. `done` once it's kept; `cancel` (changing only) back to the keys.
 */
export function makePinScreen(opts: { first: boolean; done: () => void; cancel?: () => void }): HTMLElement {
  let ask: PinAsk = pinAsk() ?? 'always';
  const status = h('p', { class: 'ai-status', 'data-role': 'ai-pin-status', 'aria-live': 'polite' });
  const go = async () => {
    btn.disabled = true;
    const r = await makePin(pin.value, again.value, hint.value, ask);
    btn.disabled = false;
    pin.value = ''; again.value = '';
    if (!r.ok) { status.textContent = r.problem; status.className = 'ai-status bad'; pin.focus?.(); return; }
    toast(opts.first ? '🔐 PIN made: it guards your keys on this device' : '🔐 PIN changed', 1800);
    opts.done();
  };
  const pin = pinBox('ai-pin-new', `New PIN (${PIN_LEAST}–${PIN_MOST} digits)`);
  const again = pinBox('ai-pin-again', 'The same PIN again', () => void go());
  const hint = h('input', { class: 'ai-input', type: 'text', maxlength: String(PIN_HINT_MOST), value: opts.first ? '' : pinHint(), 'data-role': 'ai-pin-hint',
    placeholder: 'e.g. My favorite day (optional)', 'aria-label': 'Hint', autocomplete: 'off' }) as HTMLInputElement;
  const btn = h('button', { class: 'ai-btn primary', type: 'button', 'data-role': 'ai-pin-make', onclick: () => void go() }, opts.first ? '🔐 Make PIN' : '🔁 Change PIN') as HTMLButtonElement;
  return h('div', { class: 'ai ai-pin-screen', 'data-role': opts.first ? 'ai-pin-first' : 'ai-pin-change' },
    h('p', { class: 'ai-lead' }, opts.first
      ? '🔐 First, make a PIN for your AI keys on this device. It’s asked before your keys can be seen, changed or forgotten. Asking Forge AI never needs it.'
      : '🔁 A new PIN for your AI keys on this device.'),
    h('label', { class: 'ai-label' }, 'PIN'), pin,
    h('label', { class: 'ai-label' }, 'Again'), again,
    h('label', { class: 'ai-label' }, '🫆 Hint (your own question)'), hint,
    h('p', { class: 'ai-small' }, 'A question only you know the answer to, shown if you forget. Never the PIN itself.'),
    h('label', { class: 'ai-label' }, 'Ask for the PIN'), askChips(ask, (a) => { ask = a; }),
    status,
    h('div', { class: 'ai-row ai-end' }, opts.cancel && h('button', { class: 'ai-btn', type: 'button', 'data-role': 'ai-pin-cancel', onclick: opts.cancel }, 'Cancel'), btn));
}

/**
 * 🔐 The keys screen locked: the PIN asked for. `done` once it's right; `erased` after Forgot PIN → Yes (the keys and
 * the PIN gone: a new PIN is made next). `stop` stops its clock (the sheet calls it as it closes).
 */
export function askPinScreen(opts: { done: () => void; erased: () => void }): { el: HTMLElement; stop: () => void } {
  const status = h('p', { class: 'ai-status', 'data-role': 'ai-pin-status', 'aria-live': 'polite' });
  const bad = (t: string) => { status.textContent = t; status.className = 'ai-status bad'; };
  let timer = 0;
  // (while it's waiting after too many wrong tries: the box off, and how long is left, each second)
  const tick = () => {
    const w = pinWait();
    pin.disabled = btn.disabled = w > 0;
    if (w > 0) { bad(`Too many wrong tries: wait ${waitWords(w)}.`); if (!timer) timer = window.setInterval(tick, 1000); }
    else if (timer) { window.clearInterval(timer); timer = 0; status.textContent = ''; status.className = 'ai-status'; pin.focus?.(); }
  };
  const go = async () => {
    btn.disabled = true;
    const r = await tryPin(pin.value);
    pin.value = '';
    btn.disabled = false;
    if (r.ok) { opts.done(); return; }
    bad(r.problem);
    if (r.wait) tick();
  };
  const pin = pinBox('ai-pin', 'PIN', () => void go());
  const btn = h('button', { class: 'ai-btn primary', type: 'button', 'data-role': 'ai-pin-unlock', onclick: () => void go() }, '🔓 Unlock') as HTMLButtonElement;
  const hintText = pinHint();
  const shownHint = h('p', { class: 'ai-pin-hint', 'data-role': 'ai-pin-hint-shown', hidden: true }, `🫆 ${hintText}`);
  const warn = h('div', { class: 'ai-warn ai-pin-warn', 'data-role': 'ai-pin-forgot-warn', hidden: true },
    h('p', null, '⚠️ Warning: this will erase ALL saved API keys (OpenAI and Claude) and your PIN on this device. Are you sure?'),
    h('div', { class: 'ai-row ai-end' },
      h('button', { class: 'ai-btn', type: 'button', 'data-role': 'ai-pin-forgot-no', onclick: () => { warn.hidden = true; } }, 'No'),
      h('button', { class: 'ai-btn danger', type: 'button', 'data-role': 'ai-pin-forgot-yes', onclick: async () => {
        await forgotPin();
        toast('🗑 Keys and PIN erased: make a new PIN, then paste your keys again', 2600);
        opts.erased();
      } }, 'Yes, erase them')));
  const el = h('div', { class: 'ai ai-pin-screen', 'data-role': 'ai-pin-locked' },
    h('p', { class: 'ai-lead' }, '🔐 Your AI keys are locked. Type your PIN to see, change or forget them. Asking Forge AI doesn’t need it.'),
    h('div', { class: 'ai-row' }, pin, btn),
    status,
    h('div', { class: 'ai-row ai-pin-links' },
      hintText && h('button', { class: 'ai-btn', type: 'button', 'data-role': 'ai-pin-show-hint', onclick: () => { shownHint.hidden = false; } }, '🫆 Show hint'),
      h('button', { class: 'ai-btn', type: 'button', 'data-role': 'ai-pin-forgot', onclick: () => { warn.hidden = false; } }, 'Forgot PIN?')),
    shownHint,
    warn);
  tick();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { if (!pin.disabled) pin.focus?.(); });
  return { el, stop: () => { if (timer) window.clearInterval(timer); timer = 0; } };
}

/** 🔐 Inside the unlocked keys screen: when the PIN is asked for, its hint, and 🔁 Change PIN. */
export function pinSettings(change: () => void): HTMLElement {
  const now = pinAsk() ?? 'always';
  const hint = pinHint();
  const said = h('p', { class: 'ai-small', 'data-role': 'ai-pin-said' });
  return h('section', { class: 'ai-card ai-pin-card', 'data-role': 'ai-pin-settings' },
    h('div', { class: 'ai-card-head' }, h('b', { class: 'ai-name' }, '🔐 PIN'), h('span', { class: 'ai-hint' }, hint ? `🫆 ${hint}` : 'no hint')),
    h('label', { class: 'ai-label' }, 'Ask for the PIN'),
    askChips(now, async (a) => { said.textContent = (await setPinAsk(a)) ? `✓ ${PIN_ASK_LABEL[a]}` : 'This device wouldn’t save that.'; }),
    said,
    h('div', { class: 'ai-row ai-end' }, h('button', { class: 'ai-btn', type: 'button', 'data-role': 'ai-pin-change', onclick: change }, '🔁 Change PIN')));
}
