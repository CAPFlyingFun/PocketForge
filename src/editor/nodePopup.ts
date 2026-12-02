// nodePopup.ts
// ------------------------------------------------------------
// 🔷 THE NODE POP-UP (Joshua, 2026-12-01: "press general tab, it opens a sub tabs"; his pick of the mock-ups: B then
// C). Held upright on 🚪 Room, the 🔷 Node tab opens this over the room, just above the tabs: the picked copy's
// settings as nine big buttons -- 🎨 Look, 🕹 Controls, 🧲 Behaviours, 🎯 Collision, 📍 Points, 🪢 Joints, 📊 Stats,
// 🧩 Mechanics, </> Code -- and under them what's done to the copy itself (⧉ Copy, 🔒 Lock, 🎥 Camera, 🗑 Delete).
// A button opens the half sheet over the room at that sub-tab (the editor's openPanel); the tabs stay in reach, so
// 🔷 Node again (or a tap on the room) closes it.
// ------------------------------------------------------------
import { h } from '../ui';

export type NodePopupOpts = {
  /** What it's for: its picture (an emoji, or nothing), its name, a line under it. */
  icon: string;
  name: string;
  sub: string;
  /** How tall the tabs under it are (it sits just above them, and leaves them uncovered). */
  above: number;
  /** A button: open that card's sub-tab in the sheet (the card's title, as openPanel takes it). */
  open: (card: string) => void;
  /** </> Code. */
  code: () => void;
  /** The copy picked in the room (none: a node picked in Assets, and these aren't offered). */
  copy: null | { locked: boolean; duplicate: () => void; lock: () => void; camera: () => void; remove: () => void };
  /** It closed (by a button, ✕, the room tapped, or the editor). */
  onClose: () => void;
};

/** The nine buttons: [icon, name, the card it opens ('' = </> Code)]. */
export const NODE_POPUP_TILES: [string, string, string][] = [
  ['🎨', 'Look', 'Name & look'], ['🕹', 'Controls', 'Controls'], ['🧲', 'Behaviours', 'Behaviours'],
  ['🎯', 'Collision', 'Collision mask'], ['📍', 'Points', 'Pivot & points'], ['🪢', 'Joints', 'Joint'],
  ['📊', 'Stats', 'Variables'], ['🧩', 'Mechanics', 'Mechanics'], ['</>', 'Code', ''],
];

/** Open it; returns what closes it. */
export function openNodePopup(o: NodePopupOpts): () => void {
  let open = true;
  const close = () => { if (!open) return; open = false; back.remove(); o.onClose(); };
  const then = (fn: () => void) => () => { close(); fn(); };
  const tile = ([icon, label, card]: [string, string, string]) => h('button', {
    class: 'np-tile', type: 'button', 'data-np': label.toLowerCase(),
    onclick: then(() => (card ? o.open(card) : o.code())),
  }, h('span', { class: 'np-ico' }, icon), h('span', null, label));
  const panel = h('div', { class: 'np-panel', role: 'dialog', 'aria-label': `${o.name}: its settings`, 'data-role': 'node-popup' },
    h('div', { class: 'np-head' },
      h('span', { class: 'np-pic' }, o.icon),
      h('div', { class: 'np-names' }, h('b', null, o.name), h('small', null, o.sub)),
      h('button', { class: 'icon-btn np-x', type: 'button', 'aria-label': 'Close', onclick: close }, '✕')),
    h('div', { class: 'np-grid' }, NODE_POPUP_TILES.map(tile)),
    o.copy && h('div', { class: 'np-quick' },
      h('button', { class: 'btn', type: 'button', onclick: then(o.copy.duplicate) }, '⧉ Copy'),
      h('button', { class: 'btn', type: 'button', onclick: then(o.copy.lock) }, o.copy.locked ? '🔓 Unlock' : '🔒 Lock'),
      h('button', { class: 'btn', type: 'button', onclick: then(o.copy.camera) }, '🎥 Camera'),
      h('button', { class: 'btn danger', type: 'button', onclick: then(o.copy.remove) }, '🗑 Delete')),
  );
  // (the room dimmed behind it, down to the top of the tabs: a tap there closes it, the tabs still work)
  const back = h('div', { class: 'np-back', style: { bottom: `${Math.round(o.above)}px` }, onpointerdown: (e: Event) => { if (e.target === back) close(); } }, panel);
  document.body.appendChild(back);
  return close;
}
