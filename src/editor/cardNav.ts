// cardNav.ts
// ------------------------------------------------------------
// 🗂 FINDING YOUR WAY ROUND THE INSPECTOR:
//   - the ⚙️ Game tab in SECTIONS (Screen · Room & Camera · Controls · Data · Sound & Stories · All): chips at its
//     top show that section's cards alone (which one is kept on this device);
//   - the Node tab's JUMP CHIPS: a chip a card (its title, short), tap to open it and go to it.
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
  ['🔊 Sound & Stories', ['Sounds', 'Stories']],
  ['All', []],
];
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
    bar.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.textContent === name));
  };
  const bar = h('div', { class: 'section-chips' }, GAME_SECTIONS.map(([n]) => h('button', { class: 'btn small', onclick: () => show(n, true) }, n)));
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
