// cardNav.ts
// ------------------------------------------------------------
// 🗂 FINDING YOUR WAY ROUND THE INSPECTOR:
//   - the ⚙️ Game tab in SECTIONS (Screen · Room & Camera · Controls · Data · Progress · Sound & Stories · All): chips at its
//     top show that section's cards alone (which one is kept on this device);
//   - the Node tab's JUMP CHIPS: a chip a card (its title, short), tap to open it and go to it;
//   - (v2.1) the 🔷 Node tab's SUB-TABS: 🎨 Look · 🕹 Move · 🎯 Shape · 📊 Stats · </> Code · ☰ All, its cards a
//     sub-tab at a time (Joshua, 2026-12-01: "combine tabs like press general tab, it opens a sub tabs");
//   - ONE STRIP for all of them (subStrip): an icon over a short name, the one open underlined in blue -- the same on
//     🔷 Node, ⚙️ Game and 📦 Assets.
// ------------------------------------------------------------
import { h } from '../ui';
import { setOpen } from './folds';

const SECTION_KEY = 'pocketforge-game-section';
export const GAME_SECTIONS: [string, string[]][] = [
  ['🖥 Screen', ['Game & screen']],
  ['🎥 Room & Camera', ['This room']],
  ['🏁 Win & lose', ['Win & lose']],
  ['🕹 Controls', ['Controls', 'Actions', 'Player control']],
  ['📦 Data', ['Global variables', 'Random tables', 'Item types', 'Recipes', 'Currencies', 'Shapes']],
  // (v2.3: the 🐚 Game Shell's cards -- a game's progress between rounds, and its look)
  ['🏆 Progress', ['Theme', 'Profile save', 'Stats', 'Upgrade tree', 'Equipment slots', 'Summons', 'Levels', 'Daily goals', 'Idle rewards', 'Currencies']],
  ['🔊 Sound & Stories', ['Sounds', 'Stories']],
  ['All', []],
];
/** (each section's icon and short name on the strip) */
const GAME_SECTION_LOOK: Record<string, [string, string]> = {
  '🖥 Screen': ['🖥', 'Screen'], '🎥 Room & Camera': ['🎥', 'Camera'], '🏁 Win & lose': ['🏁', 'Win'], '🕹 Controls': ['🕹', 'Controls'],
  '📦 Data': ['📦', 'Data'], '🏆 Progress': ['🏆', 'Progress'], '🔊 Sound & Stories': ['🔊', 'Sound'], All: ['☰', 'All'],
};
const cardsOf = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(':scope > .card')]
  .map((card) => ({ card, title: (card.querySelector(':scope > .section-title')?.textContent ?? '').trim() }))
  .filter((c) => c.title);

/** 🗂 The Game tab's section chips: its cards shown a section at a time (the rest of the tab too, under 'All'). */
export function gameSections(root: HTMLElement) {
  let now = 'All';
  try { now = localStorage.getItem(SECTION_KEY) || '🖥 Screen'; } catch { /* fine */ }
  if (!GAME_SECTIONS.some(([n]) => n === now)) now = 'All';
  const cards = cardsOf(root);
  const others = [...root.children].filter((el) => !el.classList.contains('card')) as HTMLElement[];
  const show = (name: string, tapped = false) => {
    now = name;
    try { localStorage.setItem(SECTION_KEY, name); } catch { /* fine */ }
    const want = GAME_SECTIONS.find(([n]) => n === name)?.[1] ?? [];
    for (const { card, title } of cards) card.style.display = !want.length || want.some((w) => title.includes(w)) ? '' : 'none';
    // (a chip tapped for a section of one card: that card opened, not shown folded)
    const lone = tapped && want.length === 1 ? cards.filter(({ title }) => title.includes(want[0])) : [];
    if (lone.length === 1) {
      const { card, title } = lone[0];
      setOpen(`game:card:${title}`, true);
      card.classList.remove('folded');
      card.querySelector(':scope > .section-title')?.setAttribute('aria-expanded', 'true');
    }
    for (const el of others) el.style.display = !want.length || name === '🖥 Screen' ? '' : 'none';
    markSub(bar, name);
  };
  // (the same strip as 🔷 Node's: an icon over a short name -- the sections' names kept, as this device keeps them)
  const bar = subStrip(GAME_SECTIONS.map(([n]) => ({ id: n, icon: GAME_SECTION_LOOK[n]?.[0] ?? '☰', label: GAME_SECTION_LOOK[n]?.[1] ?? n, title: n })), now, (n) => show(n, true), 'game-sub');
  root.prepend(bar);
  show(now);
}

/** 🗂 Jump chips over a tab's cards: a tap opens the card and scrolls to it. `scope`: its folds' (foldCards's). */
export function jumpChips(root: HTMLElement, scope: string) {
  const cards = cardsOf(root);
  if (cards.length < 3) return;
  const short = (t: string) => t.replace(/\s*\(.*$/, '').replace(/:.*$/, '').trim().slice(0, 22);
  const bar = h('div', { class: 'section-chips jump-chips' }, cards.map(({ card, title }) => h('button', {
    class: 'btn small',
    onclick: () => {
      setOpen(`${scope}:card:${title}`, true);
      card.classList.remove('folded');
      card.querySelector(':scope > .section-title')?.setAttribute('aria-expanded', 'true');
      // (clear of this bar of chips, stuck over the cards: as tall as its rows)
      card.style.scrollMarginTop = `${bar.offsetHeight + 8}px`;
      card.scrollIntoView({ block: 'start', behavior: 'smooth' });
    },
  }, short(title))));
  root.prepend(bar);
}


// ============================================================
// 🗂 ONE STRIP OF SUB-TABS (🔷 Node, ⚙️ Game, 📦 Assets): an icon over a short name, the open one underlined in blue
// ============================================================
export type SubTab = { id: string; icon: string; label: string; title?: string };
/** The strip: `pick(id)` when one is tapped (the strip marks it as it goes). */
export function subStrip(items: SubTab[], now: string, pick: (id: string) => void, role = 'sub-tabs'): HTMLElement {
  const strip = h('div', { class: 'sub-strip', role: 'tablist', 'data-role': role },
    items.map((it) => h('button', {
      class: 'sub-tab' + (it.id === now ? ' active' : ''), type: 'button', role: 'tab', 'aria-selected': String(it.id === now), 'data-sub': it.id, title: it.title ?? it.label,
      onclick: () => { markSub(strip, it.id); pick(it.id); },
    }, h('span', { class: 'sub-ico' }, it.icon), h('span', { class: 'sub-lbl' }, it.label))));
  return strip;
}
function markSub(strip: HTMLElement, id: string) {
  strip.querySelectorAll<HTMLElement>('.sub-tab').forEach((b) => { const on = b.dataset.sub === id; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
}

// ============================================================
// 🔷 THE NODE TAB'S SUB-TABS: its cards grouped (what each holds is by its cards' titles)
// ============================================================
export type NodeSection = 'look' | 'move' | 'shape' | 'stats' | 'all';
export const NODE_SECTIONS: { id: Exclude<NodeSection, 'all'>; icon: string; label: string; cards: string[] }[] = [
  { id: 'look', icon: '🎨', label: 'Look', cards: ['ID', 'Where this copy goes', 'Name & look'] },
  { id: 'move', icon: '🕹', label: 'Move', cards: ['Controls', 'Behaviours'] },
  { id: 'shape', icon: '🎯', label: 'Shape', cards: ['Collision mask', 'Pivot & points', 'Joint', 'Grid'] },
  { id: 'stats', icon: '📊', label: 'Stats', cards: ['Variables', 'Mechanics'] },
];
const NODE_SECTION_KEY = 'pocketforge-node-section';
let nodeNow: NodeSection = (() => {
  try { const v = localStorage.getItem(NODE_SECTION_KEY) as NodeSection | null; return v && (v === 'all' || NODE_SECTIONS.some((x) => x.id === v)) ? v : 'look'; } catch { return 'look'; }
})();
/** The Node tab's open sub-tab (kept on this device). */
export const nodeSection = (): NodeSection => nodeNow;
export function setNodeSection(s: NodeSection) { nodeNow = s; try { localStorage.setItem(NODE_SECTION_KEY, s); } catch { /* fine */ } }
/** Which sub-tab a card is in (by its title: one it doesn't know is 🎨 Look's). */
export function sectionOfCard(title: string): Exclude<NodeSection, 'all'> {
  return NODE_SECTIONS.find((x) => x.cards.some((c) => title.includes(c)))?.id ?? 'look';
}
/** The strip's sub-tabs, in order: the four, </> Code, ☰ All. */
export const NODE_SUB_TABS: SubTab[] = [
  ...NODE_SECTIONS.map((x) => ({ id: x.id, icon: x.icon, label: x.label, title: `${x.label}: ${x.cards.join(', ')}` })),
  { id: 'code', icon: '</>', label: 'Code', title: 'Its code' },
  { id: 'all', icon: '☰', label: 'All', title: 'All of it, its events too' },
];

/**
 * 🔷 The Node tab's sub-tabs over `root` (an inspector body): its cards shown a sub-tab at a time -- each card is marked
 * with its sub-tab, and the body says which is open, so a style shows them (and `showNodeCard` can open the one a card
 * is in with nothing drawn again). On </> Code (`code`) the strip alone, Code marked. `toCode` / `toNode`: switch tab.
 */
export function nodeSections(root: HTMLElement, opts: { code: boolean; toCode: () => void; toNode: () => void }) {
  for (const { card, title } of cardsOf(root)) card.dataset.nsec = sectionOfCard(title);
  root.dataset.nsecNow = opts.code ? 'code' : nodeNow;
  root.classList.add('node-sub-on');
  const strip = subStrip(NODE_SUB_TABS, opts.code ? 'code' : nodeNow, (id) => {
    if (id === 'code') { opts.toCode(); return; }
    setNodeSection(id as NodeSection);
    if (opts.code) { opts.toNode(); return; }
    root.dataset.nsecNow = id;
    root.scrollTop = 0;
  }, 'node-sub');
  root.prepend(strip);
}
/** Open the sub-tab a card is in (after a search, a lesson or a 🎯 button: it shows, wherever it is). */
export function showNodeCard(card: HTMLElement) {
  const root = card.closest<HTMLElement>('.node-sub-on');
  const sec = card.dataset.nsec as NodeSection | undefined;
  if (!root || !sec || root.dataset.nsecNow === 'all' || root.dataset.nsecNow === sec) return;
  setNodeSection(sec);
  root.dataset.nsecNow = sec;
  const strip = root.querySelector<HTMLElement>(':scope > .sub-strip');
  if (strip) markSub(strip, sec);
}
