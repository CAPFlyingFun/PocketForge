// editor/workspace/assetsWindow.ts
// ------------------------------------------------------------
// 🖼 The Assets window: ONE browser for the project's pictures and sounds (the dock's Sprites and Sounds rows open it).
// Find, import, draw, rename, see who uses a picture, put it on a node, delete it (asked first, and refused while a
// node still uses it). It changes the same project data as the Object window: no copy, nothing hidden.
// ------------------------------------------------------------
import { h, toast, pickFile } from '../../ui';
import { state, changed, selectedObject } from '../state';
import { imageFileToAsset } from '../../files';
import { uid } from '../../sample';
import { openSpritePainter } from '../spritePainter';
import type { Asset } from '../../types';

export type AssetTab = 'sprites' | 'sounds';
const view = { tab: 'sprites' as AssetTab, q: '', sel: '' };
export const showAssets = (tab: AssetTab, pick = '') => { view.tab = tab; view.sel = pick; };

const usedBy = (a: Asset) => state.project.objects.filter((o) => o.sprite.assetId === a.id).map((o) => o.name);

export function renderAssetsWindow(body: HTMLElement, redraw: () => void): void {
  const p = state.project;
  const isSprites = view.tab === 'sprites';
  const list = p.assets.filter((a) => a.mime.startsWith(isSprites ? 'image/' : 'audio/') && (!view.q || a.name.toLowerCase().includes(view.q.toLowerCase())));
  const sel = list.find((a) => a.id === view.sel) ?? p.assets.find((a) => a.id === view.sel);
  const again = () => { changed('all'); redraw(); };

  const tabs = h('div', { class: 'ws-code-modes' },
    ...(['sprites', 'sounds'] as AssetTab[]).map((t) => h('button', { class: 'ws-chip' + (view.tab === t ? ' on' : ''), type: 'button', onclick: () => { view.tab = t; view.sel = ''; redraw(); } }, t === 'sprites' ? '🖼 Sprites' : '🔊 Sounds')),
    h('span', { class: 'sp' }),
    h('button', { class: 'ce-b', type: 'button', onclick: async () => {
      const file = await pickFile(isSprites ? 'image/*' : 'audio/*'); if (!file) return;
      if (isSprites) { const a = await imageFileToAsset(file, uid()); p.assets.push(a); view.sel = a.id; }
      else {
        const url = await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(file); });
        const a = { id: uid(), name: file.name.replace(/\.[^.]+$/, ''), mime: file.type || 'audio/mpeg', dataUrl: url }; p.assets.push(a); view.sel = a.id;
      }
      again();
    } }, '＋ Import'),
    isSprites && h('button', { class: 'ce-b', type: 'button', onclick: () => void import('../spriteAdd').then((m) => m.openSpriteAdd(again)) }, '➕ Add…'),
    isSprites && h('button', { class: 'ce-b', type: 'button', onclick: () => openSpritePainter({ name: 'sprite', w: 32, h: 32, onSave: (url, name) => { const a = { id: uid(), name, mime: 'image/png', dataUrl: url }; p.assets.push(a); view.sel = a.id; again(); } }) }, '🎨 Draw'));
  const find = h('input', { class: 'ws-find', type: 'search', placeholder: '🔍 Find by name', value: view.q, 'aria-label': 'Find an asset', oninput: (e: Event) => { view.q = (e.target as HTMLInputElement).value; redraw(); requestAnimationFrame(() => body.querySelector<HTMLInputElement>('.ws-find')?.focus()); } });

  const grid = h('div', { class: 'wa-grid' }, ...(list.length ? list.map((a) => h('button', { class: 'wa-cell' + (a.id === view.sel ? ' on' : ''), type: 'button', onclick: () => { view.sel = a.id; redraw(); } },
    isSprites ? h('img', { src: a.dataUrl, alt: '' }) : h('span', { class: 'wa-ic' }, '🔊'), h('span', { class: 'wa-n' }, a.name))) : [h('div', { class: 'ws-none', style: { padding: '12px' } }, isSprites ? 'No pictures yet. Import one or draw one.' : 'No sounds yet. Import one.')]));

  let detail: HTMLElement | null = null;
  if (sel) {
    const users = usedBy(sel);
    const node = selectedObject();
    const name = h('input', { class: 'ce-in', value: sel.name, 'aria-label': 'Name', onchange: (e: Event) => { sel.name = (e.target as HTMLInputElement).value.trim() || sel.name; again(); } });
    detail = h('div', { class: 'wa-detail' },
      sel.mime.startsWith('image/') ? h('img', { class: 'wa-big', src: sel.dataUrl, alt: '' }) : h('audio', { controls: true, src: sel.dataUrl, style: { width: '100%' } }),
      h('div', { class: 'ce-row' }, name),
      h('div', { class: 'wa-info' }, users.length ? `Used by: ${users.join(', ')}` : 'Not used by any node yet.'),
      h('div', { class: 'ce-row' },
        sel.mime.startsWith('image/') && node && h('button', { class: 'ce-b', type: 'button', onclick: () => { node.sprite.shape = 'image'; node.sprite.assetId = sel.id; toast(`${node.name} now looks like ${sel.name}`); again(); } }, `Use on ${node.name}`),
        sel.mime.startsWith('image/') && h('button', { class: 'ce-b', type: 'button', onclick: () => openSpritePainter({ name: sel.name, dataUrl: sel.dataUrl, w: 32, h: 32, onSave: (url, nm) => { sel.dataUrl = url; sel.name = nm; again(); } }) }, '🎨 Edit'),
        h('button', { class: 'ce-b', type: 'button', onclick: () => {
          if (users.length) { toast(`${sel.name} is still used by ${users.join(', ')}. Change those first.`); return; }
          if (!confirm(`Delete “${sel.name}”?`)) return;
          p.assets.splice(p.assets.indexOf(sel), 1); view.sel = ''; again();
        } }, '🗑 Delete')));
  }
  const keepScroll = body.querySelector<HTMLElement>('.wa-grid')?.scrollTop ?? 0;
  body.replaceChildren(h('div', { class: 'ws-code wa' }, tabs, h('div', { class: 'ce-row' }, find), grid, detail));
  const g = body.querySelector<HTMLElement>('.wa-grid'); if (g) g.scrollTop = keepScroll;
}
