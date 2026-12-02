// ui.ts
// ------------------------------------------------------------
// Tiny helpers for building the editor's HTML from code.
//
//   h('button', { class: 'btn', onclick: () => ... }, 'Save')
//
// is the same as writing <button class="btn">Save</button> and
// hooking up the click. Keeps the editor free of big frameworks,
// so the single offline file stays small and fast.
// ------------------------------------------------------------

type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, any> | null;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') {
        // setProperty also handles CSS variables like --cat
        for (const [sk, sv] of Object.entries(v)) {
          if (sk.startsWith('--')) el.style.setProperty(sk, String(sv));
          else (el.style as any)[sk] = sv;
        }
      }
      else if (k in el && k !== 'list') (el as any)[k] = v; // e.g. value, checked, disabled
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

/** Replace everything inside an element. */
export function mount(el: HTMLElement, ...children: Child[]) {
  el.replaceChildren();
  append(el, children);
}

/** A quick message at the bottom of the screen ("Saved!"). */
export function toast(text: string, ms = 2200) {
  const t = h('div', { class: 'toast' }, text);
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.remove(), 300);
  }, ms);
}

/** A pop-up sheet (used for menus and the block palette). Returns a close() function. */
export function sheet(title: string, body: Node, opts: { wide?: boolean; onClose?: () => void } = {}): () => void {
  let open = true;
  const close = () => { if (!open) return; open = false; backdrop.remove(); opts.onClose?.(); };
  const box = h('div', { class: 'sheet' + (opts.wide ? ' wide' : '') },
    h('div', { class: 'sheet-head' }, h('span', null, title), h('button', { class: 'icon-btn', onclick: close, 'aria-label': 'Close' }, '✕')),
    h('div', { class: 'sheet-body' }, body),
  ) as HTMLElement;
  const backdrop = h('div', { class: 'sheet-backdrop', onpointerdown: (e: Event) => { if (e.target === backdrop) close(); } }, box);
  document.body.appendChild(backdrop);
  // 📌 a sheet never shrinks under the finger: typed into its find box, its list (and so the sheet) got shorter and its
  // ✕ moved down, and a tap aimed at the ✕ after clearing the box landed on a card -- found playtesting
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { if (open && box.getBoundingClientRect) box.style.minHeight = `${box.getBoundingClientRect().height}px`; });
  return close;
}

/** A dropdown menu under a button. */
export function menu(anchor: HTMLElement, items: ({ label: string; action: () => void; disabled?: boolean; danger?: boolean } | '-')[]) {
  const close = () => { backdrop.remove(); };
  const r = anchor.getBoundingClientRect();
  // (it scrolls when the screen is shorter than it: a phone held sideways)
  const list = h('div', { class: 'menu', style: { left: `${Math.max(4, r.left)}px`, top: `${r.bottom + 2}px`, maxHeight: `${Math.max(120, window.innerHeight - r.bottom - 10)}px` } },
    items.map((it) =>
      it === '-'
        ? h('div', { class: 'menu-sep' })
        : h('button', { class: 'menu-item' + (it.danger ? ' danger' : ''), disabled: it.disabled, onclick: () => { close(); it.action(); } }, it.label),
    ),
  );
  const backdrop = h('div', { class: 'menu-backdrop', onpointerdown: (e: Event) => { if (e.target === backdrop) close(); } }, list);
  document.body.appendChild(backdrop);
  // (kept on the screen: a button at the right edge opens it leftward, and one low down opens it upward when there's
  // more room above)
  const w = list.offsetWidth, tall = list.scrollHeight, W = window.innerWidth, H = window.innerHeight;
  if (r.left + w > W - 4) list.style.left = `${Math.max(4, Math.min(r.right, W - 4) - w)}px`;
  const below = H - r.bottom - 10, above = r.top - 10;
  if (tall > below && above > below) {
    const h2 = Math.min(tall, above);
    list.style.maxHeight = `${Math.max(120, above)}px`;
    list.style.top = `${Math.max(4, r.top - 2 - h2)}px`;
  }
}

/** Ask the user to pick a file from Files / Photos. */
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept: accept || undefined, style: { display: 'none' } });
    input.addEventListener('change', () => { resolve(input.files?.[0] ?? null); input.remove(); });
    document.body.appendChild(input);
    input.click();
  });
}
