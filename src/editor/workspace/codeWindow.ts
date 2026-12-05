// editor/workspace/codeWindow.ts
// ------------------------------------------------------------
// </> The Code window of a node: pick one of its events (a strip of chips: easy with a thumb), then write its code.
// An event that is only code is edited here; blocks are shown as the code they make, read only, until you press
// "Turn into code" (the same button as the Code tab: Blocks <-> Code both ways is a later step). Nothing is renamed or
// corrected for you.
// ------------------------------------------------------------
import { h, toast } from '../../ui';
import { state, changed } from '../state';
import { eventTitle, eventToCode } from '../../blocks';
import { knownVars } from '../../names';
import { SELF_PROPS } from '../../names';
import { createCodeEditor, type CodeEditor } from './codeEditor';
import type { ObjectDef } from '../../types';
import type { Hit } from './codeEditor';
import { openCodeHook } from './codeHook';
import { renderEventCard } from '../inspector';
import { turnIntoCode, backToBlocks, canGoBack, codeEdited, isOnlyCode } from '../codeBackup';

type Mode = 'blocks' | 'code' | 'both';
const modes = new Map<string, Mode>(); // (how each node's window shows its event: kept while the page is open)
const picked = new Map<string, number>(); // (which event each node's window shows)

export function renderCodeWindow(body: HTMLElement, obj: ObjectDef): void {
  const evs = obj.events;
  let i = Math.min(picked.get(obj.id) ?? 0, Math.max(0, evs.length - 1));
  const root = h('div', { class: 'ws-code' });
  body.replaceChildren(root);
  if (!evs.length) { root.append(h('div', { class: 'ws-none', style: { padding: '14px' } }, 'No events yet. Add one in the Events window, then write its code here.')); return; }

  const known = () => {
    const names = new Set<string>([...SELF_PROPS]);
    for (const v of knownVars(state.project)) names.add(v.name);
    for (const v of obj.vars ?? []) names.add(v.name);
    for (const v of state.project.globals ?? []) names.add(v.name);
    return { names };
  };
  const codeOf = (e: ObjectDef['events'][number]) => e.actions.length === 1 && e.actions[0].block === 'code' ? String(e.actions[0].args.code ?? '') : eventToCode(e);
  const scan = (word: string, onlyMake: boolean): Hit[] => {
    const re = new RegExp(`(?<![\\w$])${word.replace(/\$/g, '\\$')}(?![\\w$])`);
    const make = new RegExp(`(?:\\b(?:var|let|const|function)\\s+${word.replace(/\$/g, '\\$')}\\b|(?<![\\w$.])${word.replace(/\$/g, '\\$')}\\s*(?:[-+*/]?=)(?!=)|\\b(?:self(?:\\.vars)?|global|game\\.vars)(?:\\.|\\[["'])${word.replace(/\$/g, '\\$')}["']?\\]?\\s*(?:[-+*/]?=)(?!=))`);
    const out: Hit[] = [];
    for (const o of state.project.objects) o.events.forEach((e, k) => codeOf(e).split('\n').forEach((ln, li) => {
      if ((onlyMake ? make : re).test(ln)) out.push({ title: `${o.name} › ${eventTitle(e)} · line ${li + 1}`, text: ln.trim().slice(0, 80), go: () => { picked.set(o.id, k); (openCodeHook.open?.(o.id)); renderCodeWindow(body, o.id === obj.id ? obj : o); } }) ;
    }));
    return out;
  };
  const define = (word: string): Hit[] => {
    const out = scan(word, true);
    for (const v of obj.vars ?? []) if (v.name === word) out.push({ title: `${obj.name} › Variables`, text: `${word} starts at ${JSON.stringify(v.value)}`, go: () => openCodeHook.open?.(obj.id) });
    for (const v of state.project.globals ?? []) if (v.name === word) out.push({ title: 'Game variables', text: `${word} starts at ${JSON.stringify(v.value)}`, go: () => {} });
    for (const o of state.project.objects) if (o.name === word) out.push({ title: 'Node', text: `${o.name}: tap to open its windows`, go: () => openCodeHook.node?.(o.id) });
    return out;
  };
  const chips = h('div', { class: 'ws-code-evs' }, ...evs.map((ev, k) =>
    h('button', { class: 'ws-chip' + (k === i ? ' on' : '') + (ev.actions.length === 1 && ev.actions[0].block === 'code' ? '' : ' ro'), type: 'button', onclick: () => { picked.set(obj.id, k); renderCodeWindow(body, obj); } }, eventTitle(ev))));
  root.append(chips);
  const ev = evs[i];
  const onlyCode = isOnlyCode(ev);
  const mode: Mode = modes.get(obj.id) ?? (onlyCode ? 'code' : 'both');
  const seg = (m: Mode, label: string) => h('button', { class: 'ws-chip' + (m === mode ? ' on' : ''), type: 'button', onclick: () => { modes.set(obj.id, m); renderCodeWindow(body, obj); } }, label);
  root.append(h('div', { class: 'ws-code-modes' }, seg('blocks', '🧩 Blocks'), seg('code', '</> Code'), seg('both', '◫ Both'), h('span', { class: 'sp' }),
    canGoBack(ev) && h('button', { class: 'ce-b', type: 'button', title: 'Give the blocks this event had before it was turned into code', onclick: () => {
      if (codeEdited(ev) && !confirm('You changed the code since it was made from blocks. Going back to the blocks drops those code changes. Go back?')) return;
      backToBlocks(ev); modes.delete(obj.id); changed('inspector'); toast('Back to blocks 🧩');
    } }, '↩ Back to blocks'),
    !onlyCode && h('button', { class: 'ce-b', type: 'button', onclick: () => {
      if (ev.actions.length && !confirm('Turn these blocks into code? You can come back to the blocks with "Back to blocks".')) return;
      turnIntoCode(ev); modes.set(obj.id, 'code'); changed('inspector'); toast('Turned into code ✏️');
    } }, ev.actions.length ? 'Turn into code' : 'Start writing code')));
  const card = () => h('div', { class: 'inspector-body ws-insp ws-code-card' }, onlyCode
    ? h('div', { class: 'ws-none', style: { padding: '12px' } }, 'This event is code. Press “Back to blocks” (when it has blocks to go back to), or keep writing code.')
    : renderEventCard(obj, ev, i));
  const code = () => {
    let ed: CodeEditor;
    if (onlyCode) {
      const a = ev.actions[0];
      ed = createCodeEditor({ get: () => String(a.args.code ?? ''), set: (c) => { a.args.code = c; changed('inspector'); }, known, define, usages: (w) => scan(w, false) });
    } else ed = createCodeEditor({ get: () => eventToCode(ev) || '// (no blocks yet)', known, define, usages: (w) => scan(w, false) });
    return ed.el;
  };
  // (one source of truth: the game runs the event's actions only; the code beside blocks is made from them, read only)
  if (mode === 'blocks') root.append(card());
  else if (mode === 'code') root.append(code());
  else if (onlyCode) root.append(code());
  else { const a = card(), b = code(); a.classList.add('ws-both-a'); b.classList.add('ws-both-b'); root.append(a, b); }
}
