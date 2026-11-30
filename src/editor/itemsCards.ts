// itemsCards.ts
// ------------------------------------------------------------
// 🎒 ITEM TYPES, ⚗️ RECIPES and 💰 CURRENCIES -- their cards on the Game tab.
// An item is its name everywhere (in lists, on copies); its type says the rest.
// ------------------------------------------------------------

import { h } from '../ui';
import { uid } from '../sample';
import { mergeOf } from '../items';
import type { ItemType, Recipe } from '../types';
import { changed, state } from './state';

/** "attack 3, heal 10" ⇄ { attack: 3, heal: 10 } */
const statsText = (s?: Record<string, number>) => Object.entries(s ?? {}).map(([k, v]) => `${k} ${v}`).join(', ');
function statsFrom(t: string): Record<string, number> | undefined {
  const out: Record<string, number> = {};
  for (const part of t.split(',')) {
    const m = part.trim().match(/^([A-Za-z_$][\w$]*)\s*[:= ]\s*(-?\d+(?:\.\d+)?)$/);
    if (m) out[m[1]] = Number(m[2]);
  }
  return Object.keys(out).length ? out : undefined;
}
const tidy = () => {
  const p = state.project;
  if (!p.items?.length) delete p.items;
  if (!p.recipes?.length) delete p.recipes;
  if (!p.currencies?.length) delete p.currencies;
};
const input = (value: string, placeholder: string, set: (v: string) => void, cls = '') =>
  h('input', { class: cls, value, placeholder, spellcheck: false, autocapitalize: 'off', onchange: (e: Event) => { set((e.target as HTMLInputElement).value.trim()); tidy(); changed('inspector'); } });

/** 🎒 Item types: an emoji, a name, a rarity, tags, numbers, what two make, its shape on a grid, its price. */
export function itemsCard() {
  const p = state.project;
  const items = (p.items ??= []);
  const names = items.map((i) => i.name);
  const curs = (p.currencies ?? []).map((c) => c.name);
  const row = (it: ItemType, i: number) => h('div', { class: 'item-type' },
    h('div', { class: 'var-row' },
      input(it.icon ?? '', '🗡️', (v) => { if (v) it.icon = v; else delete it.icon; }, 'item-icon'),
      input(it.name, 'name', (v) => { if (v) it.name = v; }, 'var-name'),
      input(it.rarity ?? '', 'rarity', (v) => { if (v) it.rarity = v; else delete it.rarity; }, 'item-rarity'),
      h('button', { class: 'icon-btn', 'aria-label': 'Delete item type', onclick: () => { if (confirm(`Delete the item type “${it.name}”?`)) { items.splice(i, 1); tidy(); changed('inspector'); } } }, '🗑')),
    h('div', { class: 'item-fields' },
      input(statsText(it.stats), 'numbers: attack 3, heal 10', (v) => { const s = statsFrom(v); if (s) it.stats = s; else delete it.stats; }, 'mono'),
      input((it.tags ?? []).join(', '), 'tags: weapon, fire', (v) => { const t = v.split(',').map((x) => x.trim()).filter(Boolean); if (t.length) it.tags = t; else delete it.tags; }),
      h('div', { class: 'row2' },
        h('select', { title: 'Two of it merge into', onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v) it.next = v; else delete it.next; tidy(); changed('inspector'); } },
          h('option', { value: '' }, '2 of it merge into: (nothing)'), names.filter((n) => n !== it.name).map((n) => h('option', { value: n, selected: it.next === n }, `2 → ${n}`))),
        input(it.shape ?? '', 'shape on a grid: 1x2, L…', (v) => { if (v) it.shape = v; else delete it.shape; }, 'mono')),
      curs.length ? h('div', { class: 'row2' },
        input(statsText(it.price), `price: ${curs[0]} 10`, (v) => { const s = statsFrom(v); if (s) it.price = s; else delete it.price; }, 'mono'),
        input(statsText(it.sell), `sells for: ${curs[0]} 4`, (v) => { const s = statsFrom(v); if (s) it.sell = s; else delete it.sell; }, 'mono')) : null),
  );
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '🎒 Item types'),
    h('p', { class: 'hint tiny' }, 'What each item is. In lists (and on copies) an item is just its name; its type gives the rest. Blocks: 🎒 Items. Code: game.item("Sword"), game.stat("Sword", "attack"), game.itemIcon(name).'),
    items.map(row),
    h('button', { class: 'btn small', onclick: () => { let n = items.length + 1; while (items.some((x) => x.name === `Item ${n}`)) n++; items.push({ id: uid(), name: `Item ${n}`, icon: '⭐' }); changed('inspector'); } }, '＋ Item type'),
  );
}

/** ⚗️ Recipes: these items make that one, by merging two pieces or crafting from a list. */
export function recipesCard() {
  const p = state.project;
  const recipes = (p.recipes ??= []);
  const names = (p.items ?? []).map((i) => i.name);
  const tags = [...new Set((p.items ?? []).flatMap((i) => i.tags ?? []))].map((t) => `#${t}`);
  const out = h('div', { class: 'hint tiny table-try' });
  const pick = (value: string, set: (v: string) => void) => h('select', { onchange: (e: Event) => { set((e.target as HTMLSelectElement).value); changed('inspector'); } },
    h('option', { value: '' }, '(pick)'), [...names, ...tags].map((n) => h('option', { value: n, selected: value === n }, n)));
  const row = (r: Recipe, i: number) => h('div', { class: 'rtable' },
    h('div', { class: 'var-row' },
      input(r.name, 'recipe name', (v) => { if (v) r.name = v; }, 'var-name'),
      h('label', { class: 'check-inline', title: 'Two pieces dropped on each other make it' }, h('input', { type: 'checkbox', checked: !!r.merge, onchange: (e: Event) => { r.merge = (e.target as HTMLInputElement).checked || undefined; changed('inspector'); } }), ' merge'),
      h('button', { class: 'icon-btn', 'aria-label': 'Delete recipe', onclick: () => { recipes.splice(i, 1); tidy(); changed('inspector'); } }, '🗑')),
    r.inputs.map((inp, k) => h('div', { class: 'var-row rtable-row' },
      h('input', { class: 'rtable-w', type: 'number', min: 1, value: inp.count, onchange: (e: Event) => { inp.count = Math.max(1, Number((e.target as HTMLInputElement).value) || 1); changed('inspector'); } }),
      pick(inp.item, (v) => { inp.item = v; }),
      h('button', { class: 'icon-btn', 'aria-label': 'Take out', onclick: () => { r.inputs.splice(k, 1); changed('inspector'); } }, '✕'))),
    h('div', { class: 'var-row' },
      h('button', { class: 'btn small', onclick: () => { r.inputs.push({ item: names[0] ?? '', count: 1 }); changed('inspector'); } }, '＋ Needs'),
      h('span', { class: 'hint tiny' }, '→ makes'),
      h('input', { class: 'rtable-w', type: 'number', min: 1, value: r.count ?? 1, onchange: (e: Event) => { const n = Math.max(1, Number((e.target as HTMLInputElement).value) || 1); if (n > 1) r.count = n; else delete r.count; changed('inspector'); } }),
      pick(r.output, (v) => { r.output = v; })),
  );
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '⚗️ Recipes'),
    h('p', { class: 'hint tiny' }, 'What items make together. "merge": two pieces dropped on each other (exactly two needs). Otherwise crafted from a list: its needs taken out, what it makes put in. A need can be "#tag": any item with that tag. Two of an item with "2 merge into" merge without a recipe.'),
    recipes.map(row),
    out,
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn small', onclick: () => { let n = recipes.length + 1; while (recipes.some((x) => x.name === `Recipe ${n}`)) n++; recipes.push({ id: uid(), name: `Recipe ${n}`, inputs: [{ item: names[0] ?? '', count: 2 }], output: names[1] ?? names[0] ?? '' }); changed('inspector'); } }, '＋ Recipe'),
      names.length > 1 && h('button', { class: 'btn small', title: 'Every pair of items: what they merge into', onclick: () => {
        const found: string[] = [];
        for (let a = 0; a < names.length; a++) for (let b = a; b < names.length; b++) { const m = mergeOf(p, names[a], names[b]); if (m) found.push(`${names[a]} + ${names[b]} → ${m}`); }
        out.textContent = found.length ? `⚗️ ${found.join(' · ')}` : '⚗️ Nothing merges yet.';
      } }, '⚗️ What merges?')),
  );
}

/** 💰 Currencies: each a game variable (its name), with a start and a most. */
export function currenciesCard() {
  const p = state.project;
  const curs = (p.currencies ??= []);
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '💰 Currencies'),
    h('p', { class: 'hint tiny' }, 'Food, EXP, gold… each is a game variable of its own ({food} in a UI text), starting at its start, never above its most. Blocks: 💰 Earn, Pay, Only continue if there’s…, 🛒 Buy, 💸 Sell. Code: game.earn("food", 5), game.spend("food", 10).'),
    curs.map((c, i) => h('div', { class: 'var-row' },
      input(c.icon ?? '', '🍖', (v) => { if (v) c.icon = v; else delete c.icon; }, 'item-icon'),
      input(c.name, 'name', (v) => { if (/^[A-Za-z_$][\w$]*$/.test(v)) c.name = v; }, 'var-name mono'),
      h('input', { class: 'rtable-w', type: 'number', value: c.start, title: 'Start', onchange: (e: Event) => { c.start = Number((e.target as HTMLInputElement).value) || 0; changed('inspector'); } }),
      h('input', { class: 'rtable-w', type: 'number', value: c.max ?? 0, title: 'Most (0: none)', onchange: (e: Event) => { const n = Number((e.target as HTMLInputElement).value) || 0; if (n > 0) c.max = n; else delete c.max; changed('inspector'); } }),
      h('button', { class: 'icon-btn', 'aria-label': 'Delete currency', onclick: () => { curs.splice(i, 1); tidy(); changed('inspector'); } }, '🗑'))),
    curs.length ? h('p', { class: 'hint tiny' }, 'icon · name (a variable’s name) · start · most (0: none)') : null,
    h('button', { class: 'btn small', onclick: () => { const base = curs.some((c) => c.name === 'food') ? (curs.some((c) => c.name === 'exp') ? 'gold' : 'exp') : 'food'; curs.push({ id: uid(), name: base, icon: base === 'food' ? '🍖' : base === 'exp' ? '⭐' : '🪙', start: 0 }); changed('inspector'); } }, '＋ Currency'),
  );
}
