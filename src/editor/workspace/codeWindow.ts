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
  const chips = h('div', { class: 'ws-code-evs' }, ...evs.map((ev, k) =>
    h('button', { class: 'ws-chip' + (k === i ? ' on' : '') + (ev.actions.length === 1 && ev.actions[0].block === 'code' ? '' : ' ro'), type: 'button', onclick: () => { picked.set(obj.id, k); renderCodeWindow(body, obj); } }, eventTitle(ev))));
  root.append(chips);
  const ev = evs[i];
  const onlyCode = ev.actions.length === 1 && ev.actions[0].block === 'code';
  let ed: CodeEditor;
  if (onlyCode) {
    const a = ev.actions[0];
    ed = createCodeEditor({ get: () => String(a.args.code ?? ''), set: (c) => { a.args.code = c; changed('inspector'); }, known });
  } else {
    ed = createCodeEditor({ get: () => eventToCode(ev) || '// (no blocks yet)', known });
    root.append(h('button', { class: 'ce-b ce-turn', type: 'button', onclick: () => {
      if (ev.actions.length && !confirm('Replace these blocks with one Custom code block?')) return;
      ev.actions = [{ block: 'code', args: { code: (eventToCode(ev) ? eventToCode(ev) + '\n' : '') } }];
      changed('inspector'); toast('Turned into code ✏️');
    } }, ev.actions.length ? 'Turn into code to edit' : 'Start writing code'));
  }
  root.append(ed.el);
}
