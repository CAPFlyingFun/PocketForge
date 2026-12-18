// editor/workspace/varsWindow.ts
// ------------------------------------------------------------
// 📊 Variables window: the game's variables and every node's, with their STARTING values (editable: the same data as
// the Game tab and the Object window) and, while ▶ Play runs, their LIVE values beside them (read-only, ~4 times a second).
// 🐞 Output window: what the game said as it played, with 📍 Go to error, Copy and Clear (the editor's own Output lines).
// ------------------------------------------------------------
import { h, toast } from '../../ui';
import { state, changed } from '../state';
import { playWatch } from '../../tutorial/hooks';
import { outputHook } from './outputHook';
import type { VarDef } from '../../types';

const show = (v: unknown) => Array.isArray(v) ? `[${v.join(', ')}]` : typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : String(v);
const parse = (old: VarDef['value'], t: string): VarDef['value'] =>
  typeof old === 'number' ? (isFinite(Number(t)) && t.trim() !== '' ? Number(t) : old)
  : typeof old === 'boolean' ? t.trim().toLowerCase() === 'true'
  : Array.isArray(old) ? t.replace(/^\[|\]$/g, '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => (isFinite(Number(x)) ? Number(x) : x))
  : t;

// (what the last ▶ Play ended with: the game covers the screen while it runs, so the values are read here after it stops)
const last: { game: Record<string, any>; copies: Record<string, Record<string, any>[]> } = { game: {}, copies: {} };
// (a copy's vars can hold other copies -- waves and traps do -- so a loop or a copy is left out, and a bad one never throws)
const plain = (o: unknown): Record<string, any> => {
  const seen = new WeakSet<object>();
  try {
    return JSON.parse(JSON.stringify(o ?? {}, (k, v) => {
      if (k.startsWith('_')) return undefined;
      if (v && typeof v === 'object') {
        if (typeof (v as any).destroy === 'function' && 'alive' in v) return undefined;
        if (seen.has(v)) return undefined;
        seen.add(v);
      }
      return v;
    }));
  } catch { return {}; }
};
const snap = () => {
  const g = playWatch.game as any; if (!g) return;
  last.game = plain(g.vars);
  last.copies = {};
  for (const c of (g.instances ?? []) as any[]) if (c.alive) (last.copies[c.name] ??= []).push(plain(c.vars));
};
setInterval(snap, 300);

export function renderVarsWindow(body: HTMLElement, redraw: () => void): void {
  const p = state.project;
  const live = playWatch.game as any;
  const section = (title: string, list: VarDef[], liveOf: () => Record<string, any> | undefined, add: () => void) => {
    const rows = list.map((v) => {
      const val = h('span', { class: 'wv-live', 'data-live': v.name });
      return h('div', { class: 'wv-row' },
        h('span', { class: 'wv-name' }, v.name),
        h('input', { class: 'ce-in wv-in', value: show(v.value), 'aria-label': `${v.name} starts as`, onchange: (e: Event) => { v.value = parse(v.value, (e.target as HTMLInputElement).value); changed('all'); redraw(); } }),
        val);
    });
    return h('div', { class: 'wv-sec' }, h('div', { class: 'wv-h' }, h('b', null, title), h('button', { class: 'ce-b', type: 'button', onclick: add }, '＋')),
      ...(rows.length ? rows : [h('div', { class: 'ws-none' }, 'None yet.')]));
  };
  const addVar = (list: VarDef[]) => () => { const n = prompt('Variable name (letters, numbers, _):')?.trim(); if (!n) return; if (!/^[A-Za-z_]\w*$/.test(n)) { toast('Use letters, numbers and _ only'); return; } if (list.some((v) => v.name === n)) { toast(`${n} already exists`); return; } list.push({ name: n, value: 0 }); changed('all'); redraw(); };
  p.globals ??= [];
  const game = h('div', { class: 'wv-live-bar' }, live ? '▶ Playing: live values at the right' : 'Green values: how the last ▶ Play ended');
  const parts: HTMLElement[] = [game, section('🌍 Game', p.globals, () => live?.vars, addVar(p.globals))];
  for (const o of p.objects) { o.vars ??= []; if (o.vars.length || o.id === state.selectedObjectId) parts.push(section(`🧱 ${o.name}`, o.vars, () => undefined, addVar(o.vars))); }
  body.replaceChildren(h('div', { class: 'ws-code wv' }, ...parts));
  const paint = () => {
    snap();
    body.querySelectorAll<HTMLElement>('.wv-sec').forEach((sec, i) => {
      const owner = i === 0 ? null : p.objects.filter((o) => (o.vars?.length) || o.id === state.selectedObjectId)[i - 1];
      sec.querySelectorAll<HTMLElement>('.wv-live').forEach((el) => {
        const k = el.dataset.live!;
        if (!owner) { el.textContent = k in last.game ? '= ' + show(last.game[k]) : ''; return; }
        const copies = last.copies[owner.name] ?? [];
        el.textContent = copies.length ? copies.slice(0, 3).map((v) => (k in v ? show(v[k]) : '–')).join(' · ') + (copies.length > 3 ? ` (+${copies.length - 3})` : '') : '';
      });
    });
  };
  paint();
  const t = window.setInterval(() => { if (!body.isConnected) { clearInterval(t); return; } paint(); }, 250);
}

export function renderOutputWindow(body: HTMLElement, redraw: () => void): void {
  const lines = outputHook.lines;
  const copy = () => { const t = lines.map((l) => `${l.at} ${l.kind === 'error' ? '⚠️' : 'ℹ️'} ${l.msg}`).join('\n'); void navigator.clipboard?.writeText(t).then(() => toast('⧉ Copied the output', 1200), () => toast('Couldn’t copy', 2000)); };
  const list = h('div', { class: 'wo-list' }, ...(lines.length ? lines.slice().reverse().map((l) => h('div', { class: 'log ' + l.kind + (l.where ? ' go5' : ''), role: l.where ? 'button' : undefined, onclick: l.where ? () => outputHook.goTo?.(l.where!) : undefined },
    h('small', null, l.at), ` ${l.kind === 'error' ? '⚠️' : 'ℹ️'} ${l.msg}`, l.where && h('button', { class: 'btn small go5-btn', type: 'button', onclick: (e: Event) => { e.stopPropagation(); outputHook.goTo?.(l.where!); } }, '📍 Go to error'))) : [h('div', { class: 'ws-none', style: { padding: '12px' } }, 'Errors and what the game logs as you ▶ Play show here.')]));
  body.replaceChildren(h('div', { class: 'ws-code wo' }, h('div', { class: 'ws-code-modes' }, h('b', null, `🐞 ${lines.length} line${lines.length === 1 ? '' : 's'}`), h('span', { class: 'sp' }),
    h('button', { class: 'ce-b', type: 'button', onclick: copy }, '⧉ Copy'), h('button', { class: 'ce-b', type: 'button', onclick: () => { outputHook.clear?.(); redraw(); } }, '🧹 Clear')), list));
}
