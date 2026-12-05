// editor/workspace/codeEditor.ts
// ------------------------------------------------------------
// </> The code editor of the Code window: line numbers, colours, find / replace, undo / redo, the project's own
// autocomplete (codeHelp.ts) and the checks of codeCheck.ts. A plain textarea sits over a coloured copy of its text,
// so a phone's keyboard, caret, selection and magnifier are the phone's own. The textarea is as tall as its text and
// the window scrolls, so the colours and the numbers never go out of step with it.
// ------------------------------------------------------------
import { h } from '../../ui';
import { withAutocomplete, BUILT_IN } from '../codeHelp';
import { checkCode, type Diag, type Known } from './codeCheck';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(\b\d+(?:\.\d+)?\b)|(\b(?:var|let|const|if|else|for|while|do|return|function|true|false|null|undefined|break|continue|switch|case|default|new|this|in|of|typeof|with|try|catch|finally|throw)\b)|(\b(?:self|game|global|other)\b)|(\b[A-Za-z_$][\w$]*)(?=\s*\()/g;

/** Code as coloured HTML (the same characters, in spans). */
export function highlight(code: string): string {
  let out = '', last = 0;
  for (const m of code.matchAll(TOKEN)) {
    out += esc(code.slice(last, m.index));
    const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'n' : m[4] ? 'k' : m[5] ? 'o' : 'f';
    out += `<span class="ce-${cls}">${esc(m[0])}</span>`;
    last = (m.index ?? 0) + m[0].length;
  }
  return out + esc(code.slice(last)) + '\n';
}

export interface Hit { title: string; text: string; go: () => void }
export interface CodeEditor { el: HTMLElement; focusLine(line: number): void; refresh(): void }

export function createCodeEditor(opts: {
  get: () => string;
  /** undefined: read-only (blocks, shown as the code they make) */
  set?: (code: string) => void;
  known: () => Known;
  onDiag?: (d: Diag[]) => void;
  /** where a name is made (go to definition) and where it is used (where used) */
  define?: (word: string) => Hit[];
  usages?: (word: string) => Hit[];
}): CodeEditor {
  const readOnly = !opts.set;
  const gut = h('pre', { class: 'ce-gut', 'aria-hidden': 'true' });
  const hl = h('pre', { class: 'ce-hl', 'aria-hidden': 'true' });
  const ta = h('textarea', { class: 'ce-ta', spellcheck: false, autocapitalize: 'off', autocorrect: 'off', wrap: 'off', readonly: readOnly, 'aria-label': 'Code' }) as HTMLTextAreaElement;
  if (!readOnly) withAutocomplete(ta);
  const wrap = h('div', { class: 'ce-wrap' }, hl, ta);
  const diagBox = h('div', { class: 'ce-diag' });
  const root = h('div', { class: 'ce' }, h('div', { class: 'ce-scroll' }, gut, wrap), diagBox);

  // ---- undo / redo (the textarea's own is lost when a window is drawn again) ----
  const past: string[] = [], future: string[] = [];
  let lastPush = 0;
  const bad = new Map<number, 'error' | 'warning'>();
  function paint() {
    const code = ta.value;
    const n = code.split('\n').length;
    hl.innerHTML = highlight(code);
    gut.innerHTML = Array.from({ length: n }, (_, i) => `<span class="${bad.get(i + 1) ? 'ce-bad-' + bad.get(i + 1) : ''}">${i + 1}</span>`).join('\n');
    // (as tall and as wide as its text: the window scrolls, not the box)
    const longest = code.split('\n').reduce((a, l) => Math.max(a, l.length), 20);
    ta.style.height = `${n * 20 + 16}px`; wrap.style.minWidth = `${longest + 4}ch`; wrap.style.height = `${n * 20 + 16}px`;
  }
  let checkT = 0;
  function check() {
    const d = checkCode(ta.value, opts.known());
    bad.clear();
    for (const x of d) if (bad.get(x.line) !== 'error') bad.set(x.line, x.severity);
    paint();
    diagBox.replaceChildren(...(d.length ? d.map((x) => h('button', { class: `ce-d ${x.severity}`, type: 'button', onclick: () => api.focusLine(x.line) }, h('b', null, x.severity === 'error' ? '⛔ Error' : '⚠ Check'), ` line ${x.line}: ${x.message}`)) : [h('div', { class: 'ce-ok' }, ta.value.trim() ? '✓ No problems found' : 'Empty')]));
    opts.onDiag?.(d);
  }
  const edit = (next: string, keepCaret?: [number, number]) => {
    const now = Date.now();
    if (now - lastPush > 700 || !past.length) past.push(ta.value);
    lastPush = now; future.length = 0;
    ta.value = next; if (keepCaret) ta.setSelectionRange(keepCaret[0], keepCaret[1]);
    opts.set?.(next); paint(); clearTimeout(checkT); checkT = window.setTimeout(check, 350);
  };
  ta.addEventListener('input', () => edit(ta.value));
  // Tab = two spaces (a phone's keyboard has none: the shortcut bar of a later step brings it)
  ta.addEventListener('keydown', (e) => {
    if (readOnly) return;
    if (e.key === 'Tab' && !e.defaultPrevented) { e.preventDefault(); const s = ta.selectionStart, t = ta.selectionEnd; edit(ta.value.slice(0, s) + '  ' + ta.value.slice(t), [s + 2, s + 2]); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFind(true); }
  });
  function undo() { const p = past.pop(); if (p === undefined) return; future.push(ta.value); ta.value = p; opts.set?.(p); lastPush = 0; paint(); check(); }
  function redo() { const f = future.pop(); if (f === undefined) return; past.push(ta.value); ta.value = f; opts.set?.(f); lastPush = 0; paint(); check(); }

  // ---- find / replace ----
  const findIn = h('input', { class: 'ce-in', type: 'search', placeholder: 'Find', 'aria-label': 'Find' }) as HTMLInputElement;
  const repIn = h('input', { class: 'ce-in', type: 'text', placeholder: 'Replace with', 'aria-label': 'Replace with' }) as HTMLInputElement;
  const count = h('span', { class: 'ce-count' });
  const matches = () => { const q = findIn.value; if (!q) return []; const r: number[] = []; let i = ta.value.indexOf(q); while (i >= 0) { r.push(i); i = ta.value.indexOf(q, i + q.length); } return r; };
  const showCount = () => { const m = matches(); count.textContent = findIn.value ? `${m.length} found` : ''; };
  function next(back = false) {
    const m = matches(); if (!m.length) { showCount(); return; }
    const at = back ? ta.selectionStart - 1 : ta.selectionEnd;
    const i = back ? ([...m].reverse().find((x) => x <= at) ?? m[m.length - 1]) : (m.find((x) => x >= at) ?? m[0]);
    ta.focus({ preventScroll: true }); ta.setSelectionRange(i, i + findIn.value.length);
    scrollToLine(ta.value.slice(0, i).split('\n').length);
    showCount();
  }
  const findBar = h('div', { class: 'ce-find', hidden: true },
    h('div', { class: 'ce-row' }, findIn, h('button', { class: 'ce-b', type: 'button', onclick: () => next(true), 'aria-label': 'Previous' }, '▲'), h('button', { class: 'ce-b', type: 'button', onclick: () => next(), 'aria-label': 'Next' }, '▼'), count),
    !readOnly && h('div', { class: 'ce-row' }, repIn,
      h('button', { class: 'ce-b', type: 'button', onclick: () => { const q = findIn.value; if (q && ta.value.slice(ta.selectionStart, ta.selectionEnd) === q) { const s = ta.selectionStart; edit(ta.value.slice(0, s) + repIn.value + ta.value.slice(ta.selectionEnd), [s + repIn.value.length, s + repIn.value.length]); } next(); } }, 'Replace'),
      h('button', { class: 'ce-b', type: 'button', onclick: () => { const q = findIn.value; if (q) { edit(ta.value.split(q).join(repIn.value)); showCount(); } } }, 'All')));
  findIn.addEventListener('input', showCount);
  findIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); next(e.shiftKey); } });
  function toggleFind(on?: boolean) { findBar.hidden = on === undefined ? !findBar.hidden : !on; if (!findBar.hidden) { findIn.focus(); const s = ta.value.slice(ta.selectionStart, ta.selectionEnd); if (s && !s.includes('\n')) findIn.value = s; showCount(); } }

  // ---- the name under the caret: signature, go to definition, where used ----
  const wordHere = () => {
    const t = ta.value, at = ta.selectionStart; let s = at, e = at;
    while (s > 0 && /[\w$]/.test(t[s - 1])) s--; while (e < t.length && /[\w$]/.test(t[e])) e++;
    return t.slice(s, e);
  };
  const sig = h('div', { class: 'ce-sig', hidden: true });
  const showSig = () => {
    // (the call the caret is inside: the nearest "name(" to the left that is not closed yet)
    const t = ta.value.slice(0, ta.selectionStart); let depth = 0, i = t.length - 1;
    for (; i >= 0; i--) { if (t[i] === ')') depth++; else if (t[i] === '(') { if (depth === 0) break; depth--; } }
    let item;
    if (i > 0) { const m = /([\w$.]+)$/.exec(t.slice(0, i)); const nm = m?.[1]; if (nm) item = BUILT_IN.find((b) => b.insert === nm + '(' || b.insert === 'self.' + nm + '(' || b.insert.endsWith('.' + nm + '(')); }
    sig.hidden = !item; if (item) sig.textContent = `${item.label} — ${item.desc}`;
  };
  ta.addEventListener('keyup', showSig); ta.addEventListener('click', showSig);
  const results = h('div', { class: 'ce-res', hidden: true });
  const showHits = (title: string, hits: Hit[]) => {
    results.hidden = false;
    results.replaceChildren(h('div', { class: 'ce-res-h' }, title, h('button', { class: 'ce-b', type: 'button', 'aria-label': 'Close', onclick: () => { results.hidden = true; } }, '✕')),
      ...(hits.length ? hits.map((x) => h('button', { class: 'ce-d', type: 'button', onclick: x.go }, h('b', null, x.title), ` ${x.text}`)) : [h('div', { class: 'ce-ok' }, 'Nothing found.')]));
  };
  const ask = (kind: 'define' | 'usages') => {
    const w = wordHere(); if (!w) { showHits('Put the caret on a name first', []); return; }
    const f = opts[kind]; showHits(kind === 'define' ? `Where “${w}” is made` : `Where “${w}” is used`, f ? f(w) : []);
  };
  // the keys a phone's keyboard hides
  const keys = ['Tab', '(', ')', '{', '}', '[', ']', ';', '.', '=', '"', "'", '+', '-', '!', '&', '|', '<', '>'];
  const keyBar = h('div', { class: 'ce-keys', hidden: readOnly }, ...keys.map((k) =>
    h('button', { class: 'ce-k', type: 'button', onpointerdown: (e: Event) => e.preventDefault(), onclick: () => {
      const ins = k === 'Tab' ? '  ' : k, s = ta.selectionStart, t = ta.selectionEnd;
      edit(ta.value.slice(0, s) + ins + ta.value.slice(t), [s + ins.length, s + ins.length]); ta.focus({ preventScroll: true }); showSig();
    } }, k)));

  const bar = h('div', { class: 'ce-bar' },
    !readOnly && h('button', { class: 'ce-b', type: 'button', title: 'Undo', 'aria-label': 'Undo', onclick: undo }, '↶'),
    !readOnly && h('button', { class: 'ce-b', type: 'button', title: 'Redo', 'aria-label': 'Redo', onclick: redo }, '↷'),
    h('button', { class: 'ce-b', type: 'button', title: 'Find and replace', onclick: () => toggleFind() }, '🔍 Find'),
    h('button', { class: 'ce-b', type: 'button', title: 'Where the name under the caret is made', onclick: () => ask('define') }, '➜ Definition'),
    h('button', { class: 'ce-b', type: 'button', title: 'Where the name under the caret is used', onclick: () => ask('usages') }, '🔗 Used'),
    readOnly && h('span', { class: 'ce-ro' }, 'read only: the code these blocks make'));
  root.prepend(bar, findBar);
  root.append(results, sig, keyBar);

  function scrollToLine(line: number) {
    const sc = root.querySelector<HTMLElement>('.ce-scroll')!;
    const y = (line - 1) * 20;
    if (y < sc.scrollTop || y > sc.scrollTop + sc.clientHeight - 60) sc.scrollTop = Math.max(0, y - sc.clientHeight / 3);
  }
  const api: CodeEditor = {
    el: root,
    focusLine(line) {
      const lines = ta.value.split('\n'); let s = 0;
      for (let i = 0; i < line - 1 && i < lines.length; i++) s += lines[i].length + 1;
      ta.focus({ preventScroll: true }); ta.setSelectionRange(s, s + (lines[line - 1]?.length ?? 0)); scrollToLine(line);
    },
    refresh() { if (document.activeElement !== ta && ta.value !== opts.get()) { ta.value = opts.get(); } check(); },
  };
  ta.value = opts.get();
  paint(); check();
  return api;
}
