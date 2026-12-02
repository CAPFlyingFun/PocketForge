// ============================================================
// 🔤 A UI TEXT'S BOX: type { (or tap ＋ Value) and the game's values are listed (src/textValues.ts says which)
// ============================================================
import { h } from '../ui';
import { afterTap } from './codeHelp';
import { braceAt, matchValues, valueHints, type TextValue } from '../textValues';

export { textValues } from '../textValues';

/**
 * A text box for a UI text: type { and its values are listed (or tap ＋ Value), and a line under it says when a
 * {name} isn't one. `set` is told each change, as the box's own input was.
 */
export function valueTextBox(start: string, set: (v: string) => void, values: () => TextValue[], rows = 2): HTMLElement {
  // (no AutoFill: on an iPhone a box whose label says "name" was offered his contact card -- found playtesting)
  const box = h('textarea', { rows, value: start, autocomplete: 'off', autocorrect: 'off', 'data-form-type': 'other', class: 'value-text' }) as HTMLTextAreaElement;
  box.spellcheck = false;
  const list = h('div', { class: 'ac-list', hidden: true });
  const hints = h('div', { class: 'hint tiny value-hints' });
  let items: TextValue[] = [], pick = -1, at: ReturnType<typeof braceAt> = null;
  const hide = () => { list.hidden = true; list.remove(); items = []; pick = -1; };
  const tell = () => { const said = valueHints(box.value, values()); hints.replaceChildren(...said.map((s) => h('div', null, '⚠️ ' + s))); };
  const accept = (i: number, byTap = true) => {
    const it = items[i];
    if (!it || !at) return;
    const text = `{${it.insert}}`, caret = at.start + text.length;
    box.value = box.value.slice(0, at.start) + text + box.value.slice(at.end);
    box.setSelectionRange(caret, caret);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    const place = () => { box.focus(); box.setSelectionRange(caret, caret); };
    hide(); place();
    // (the finger lifting lands on the box under the list, which is gone, and would put the caret there)
    if (byTap) afterTap(place);
  };
  const show = () => {
    at = braceAt(box.value, box.selectionStart ?? box.value.length);
    items = at ? matchValues(values(), at.typed).slice(0, 40) : [];
    pick = -1;
    if (!items.length) { hide(); return; }
    let group = '';
    const rows: HTMLElement[] = [];
    items.forEach((it, i) => {
      if (it.group !== group) { group = it.group; rows.push(h('div', { class: 'ac-group' }, group)); }
      rows.push(h('button', {
        class: 'ac-item', type: 'button',
        // (pointerdown, not click: the box keeps its focus and its keyboard on a phone)
        onpointerdown: (e: Event) => { e.preventDefault(); accept(i); },
      }, h('span', { class: 'ac-label' }, `{${it.insert}}`), h('span', { class: 'ac-desc' }, it.desc)));
    });
    list.replaceChildren(...rows);
    // under the box, or over it when the keyboard would cover it
    const r = box.getBoundingClientRect();
    const room = (window.visualViewport?.height ?? window.innerHeight) - r.bottom;
    list.style.left = `${Math.max(4, r.left)}px`;
    list.style.width = `${Math.min(Math.max(r.width, 240), window.innerWidth - 8)}px`;
    if (room > 200 || room > r.top) { list.style.top = `${r.bottom + 2}px`; list.style.bottom = ''; }
    else { list.style.top = ''; list.style.bottom = `${window.innerHeight - r.top + 2}px`; }
    list.hidden = false;
    if (!list.isConnected) document.body.append(list);
  };
  const mark = () => list.querySelectorAll('.ac-item').forEach((el, i) => el.classList.toggle('on', i === pick));
  box.addEventListener('input', () => { set(box.value); tell(); show(); });
  box.addEventListener('blur', () => setTimeout(hide, 150));
  box.addEventListener('keydown', (e: KeyboardEvent) => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown') { pick = (pick + 1) % items.length; mark(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { pick = (pick - 1 + items.length) % items.length; mark(); e.preventDefault(); }
    else if (e.key === 'Tab' || (e.key === 'Enter' && pick >= 0)) { accept(Math.max(0, pick), false); e.preventDefault(); }
    else if (e.key === 'Escape') { hide(); e.preventDefault(); }
  });
  // ＋ Value: a { where the caret is (or at the end), and the whole list
  const more = h('button', {
    class: 'btn small value-add', type: 'button',
    onpointerdown: (e: Event) => {
      e.preventDefault();
      const focused = document.activeElement === box;
      const c = focused ? box.selectionStart ?? box.value.length : box.value.length;
      // (inside a { already: just the list)
      if (!braceAt(box.value, c)) {
        const gap = c > 0 && !/\s$/.test(box.value.slice(0, c)) ? ' ' : '';
        box.value = box.value.slice(0, c) + gap + '{' + box.value.slice(c);
        box.setSelectionRange(c + gap.length + 1, c + gap.length + 1);
        set(box.value);
      } else box.setSelectionRange(c, c);
      box.focus();
      show();
    },
  }, '＋ Value');
  tell();
  return h('div', { class: 'value-text-wrap' }, box, h('div', { class: 'value-row' }, more, h('span', { class: 'hint tiny' }, 'or type { for score, variables, a character’s belly…')), hints);
}
