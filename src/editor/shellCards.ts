// shellCards.ts
// ------------------------------------------------------------
// 🐚 THE GAME SHELL'S CARDS on the Game tab: 🎨 Theme, 💾 Profile save,
// 📈 Stats, 🌳 Upgrade tree (placed on a grid, the lines between them
// drawn), 🛡 Equipment slots, 🎰 Summons, 🗺 Levels, 📋 Daily goals and
// 🏕 Idle rewards. Each is plain data on the project (types.ts): a game that
// doesn't use one has none of it.
// ------------------------------------------------------------
import { h, toast } from '../ui';
import { uid } from '../sample';
import { roomsOf } from '../rooms';
import { THEMES, THEME_TOKENS } from '../shell/theme';
import { clearAll, loadSaveFile, saveFileText } from '../shell/profile';
import type { Bonus, GoalDef, LevelDef, Project, StatDef, SummonDef, UpgradeDef } from '../types';
import { changed, state } from './state';

// ------------------------------------------------------------
// words ⇄ data
// ------------------------------------------------------------
/** "coins 50, gems 2" ⇄ { coins: 50, gems: 2 } */
export const amountsText = (r?: Record<string, number>) => Object.entries(r ?? {}).map(([k, v]) => `${k} ${v}`).join(', ');
export function amountsFrom(t: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of t.split(',')) {
    const m = part.trim().match(/^([A-Za-z_$][\w$]*)\s*[:= ]\s*(-?\d+(?:\.\d+)?)$/);
    if (m) out[m[1]] = Number(m[2]);
  }
  return out;
}
/** "attack +5, hp +10%" ⇄ [{ stat: 'attack', add: 5 }, { stat: 'hp', pct: 10 }] */
export const bonusText = (b?: Bonus[]) => (b ?? []).map((x) => `${x.stat}${x.add ? ` ${x.add >= 0 ? '+' : ''}${x.add}` : ''}${x.pct ? ` ${x.pct >= 0 ? '+' : ''}${x.pct}%` : ''}`).join(', ');
export function bonusFrom(t: string): Bonus[] {
  const out: Bonus[] = [];
  for (const part of t.split(',')) {
    const m = part.trim().match(/^([A-Za-z_$][\w$]*)((?:\s*[+-]?\s*\d+(?:\.\d+)?%?)+)$/);
    if (!m) continue;
    const b: Bonus = { stat: m[1] };
    for (const n of m[2].match(/[+-]?\s*\d+(?:\.\d+)?%?/g) ?? []) {
      const v = Number(n.replace(/[\s%]/g, ''));
      if (n.includes('%')) b.pct = (b.pct ?? 0) + v; else b.add = (b.add ?? 0) + v;
    }
    out.push(b);
  }
  return out;
}
/** "2: gems 1; 5: gems 3" ⇄ chests */
const chestsText = (c?: LevelDef['chests']) => (c ?? []).map((x) => `${x.wave}: ${amountsText(x.rewards)}`).join('; ');
function chestsFrom(t: string): LevelDef['chests'] {
  const out: NonNullable<LevelDef['chests']> = [];
  for (const part of t.split(';')) {
    const m = part.trim().match(/^(\d+)\s*:\s*(.+)$/);
    if (m) out.push({ wave: Number(m[1]), rewards: amountsFrom(m[2]) });
  }
  return out.sort((a, b) => a.wave - b.wave);
}

const redo = () => changed('inspector');
const inp = (value: string | number, placeholder: string, set: (v: string) => void, cls = '', type = 'text') =>
  h('input', { class: cls, type, value, placeholder, spellcheck: false, autocapitalize: 'off', onchange: (e: Event) => { set((e.target as HTMLInputElement).value.trim()); redo(); } });
const num = (value: number | undefined, title: string, set: (v: number) => void, cls = 'rtable-w') =>
  h('input', { class: cls, type: 'number', inputmode: 'decimal', value: value ?? '', title, placeholder: title, onchange: (e: Event) => { set(Number((e.target as HTMLInputElement).value) || 0); redo(); } });
const del = (what: string, go: () => void) => h('button', { class: 'icon-btn', 'aria-label': `Delete ${what}`, onclick: () => { if (confirm(`Delete ${what}?`)) { go(); redo(); } } }, '🗑');
const sel = (value: string, options: string[], set: (v: string) => void, none = '(pick)') =>
  h('select', { onchange: (e: Event) => { set((e.target as HTMLSelectElement).value); redo(); } }, h('option', { value: '' }, none), [...new Set([...options, ...(value ? [value] : [])])].map((o) => h('option', { value: o, selected: o === value }, o)));
const card = (title: string, hint: string, ...body: unknown[]) => h('div', { class: 'card' }, h('div', { class: 'section-title' }, title), h('p', { class: 'hint tiny' }, hint), ...(body as any[]));
const curNames = (p: Project) => (p.currencies ?? []).map((c) => c.name);
const fresh = (list: { name: string }[], base: string) => { let n = list.length + 1; while (list.some((x) => x.name === `${base} ${n}`)) n++; return `${base} ${n}`; };
/**
 * (an empty list is taken out of the project as a card is drawn -- so its ＋ puts the list back as it adds to it:
 * `(p.upgrades = ups).push(…)`. Pushed only to the card's own copy, the 🌳 Upgrade tree's ＋ did nothing in a new
 * game: found playtesting)
 */
function tidy(p: Project) {
  for (const k of ['stats', 'upgrades', 'slots', 'summons', 'levels', 'goals'] as const) if (Array.isArray(p[k]) && !(p[k] as unknown[]).length) delete p[k];
}

// ============================================================
// 🎨 Theme
// ============================================================
export function themeCard() {
  const p = state.project;
  const t = p.theme;
  const base = t ? THEMES[t.base] : null;
  const chip = (b: 'shell' | 'neutral' | 'galaxy' | '') => h('button', {
    class: 'btn small' + ((t?.base ?? '') === b ? ' primary' : ''),
    onclick: () => { if (!b) delete p.theme; else p.theme = { ...(t ?? {}), base: b }; changed('all'); },
  }, b ? `${THEMES[b].icon} ${THEMES[b].name}` : '∅ None');
  return card('🎨 Theme', 'A style every UI piece follows: a colour picked as a theme colour ($primary, $panel… in the UI tool’s 🎨) and the font “theme” are the theme’s, so switching it restyles every screen at once. A piece with a colour of its own keeps it.',
    h('div', { class: 'row-btns' }, chip('shell'), chip('neutral'), chip('galaxy'), chip('')),
    t && base ? h('div', null,
      h('div', { class: 'theme-swatches' }, THEME_TOKENS.map((k) => h('label', { class: 'theme-swatch', title: `$${k}` },
        h('input', { type: 'color', value: t.colours?.[k] ?? base.colours[k], onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value; t.colours = { ...(t.colours ?? {}) }; if (v === base.colours[k]) delete t.colours[k]; else t.colours[k] = v; if (!Object.keys(t.colours).length) delete t.colours; changed('all'); } }),
        h('span', null, `$${k}`)))),
      h('div', { class: 'row2' },
        h('label', { class: 'field' }, h('span', null, 'Font'), sel(t.font ?? base.font, ['rounded', 'system', 'serif', 'mono', 'pixel'], (v) => { if (v && v !== base.font) t.font = v; else delete t.font; changed('all'); }, '(its own)')),
        h('label', { class: 'field' }, h('span', null, 'Roundness'), num(t.round ?? base.round, 'px', (v) => { if (v !== base.round) t.round = v; else delete t.round; changed('all'); }))),
      h('label', { class: 'field' }, h('span', null, 'Title spacing'), num(t.spaced ?? base.spaced, 'em', (v) => { if (v !== base.spaced) t.spaced = v; else delete t.spaced; changed('all'); })),
      h('label', { class: 'field check' }, h('input', { type: 'checkbox', checked: t.glow ?? base.glow, onchange: (e: Event) => { const v = (e.target as HTMLInputElement).checked; if (v !== base.glow) t.glow = v; else delete t.glow; changed('all'); } }), h('span', null, '✨ Glow on buttons and panels that ask for it')),
      h('button', { class: 'btn small', onclick: () => { p.theme = { base: t.base }; changed('all'); } }, '↺ The theme’s own colours'),
    ) : null,
  );
}

// ============================================================
// 💾 Profile save
// ============================================================
export function profileCard() {
  const p = state.project;
  const pr = p.profile;
  return card('💾 Profile save', 'One save for the whole game: every 💾 variable, the currencies, upgrades, gear, levels, goals and the page last open -- kept as they change, in a few slots. Code: game.profile.save(), .reset(), .useSlot(2), .exportFile(), .importFile().',
    h('label', { class: 'field check' }, h('input', { type: 'checkbox', checked: !!pr?.on, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) p.profile = { ...(pr ?? {}), on: true }; else delete p.profile; redo(); } }), h('span', null, '💾 Keep a profile on the device')),
    pr?.on ? h('label', { class: 'field' }, h('span', null, 'Save slots'), sel(String(pr.slots ?? 1), ['1', '2', '3', '4', '5'], (v) => { const n = Number(v) || 1; if (n > 1) pr.slots = n; else delete pr.slots; }, '1')) : null,
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn small', onclick: () => { if (confirm(`Clear what “${p.name}” has saved on this device (every slot)? The next play starts fresh.`)) { clearAll(p.name, p.profile?.slots ?? 1); toast('🧹 Test save cleared'); } } }, '🧹 Clear test save'),
      h('button', { class: 'btn small', onclick: () => {
        const blob = new Blob([saveFileText(p.name, 1)], { type: 'application/json' });
        const a = h('a', { href: URL.createObjectURL(blob), download: `${p.name} save.json` }); document.body.appendChild(a); a.click(); a.remove();
      } }, '⬇️ Save file'),
      h('button', { class: 'btn small', onclick: () => {
        const input = h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } });
        input.addEventListener('change', () => { const f = input.files?.[0]; if (f) void f.text().then((txt) => { const why = loadSaveFile(p.name, 1, txt); toast(why || '💾 Save loaded into slot 1'); }); input.remove(); });
        document.body.appendChild(input); input.click();
      } }, '⬆️ Load save file')),
  );
}

// ============================================================
// 📈 Stats
// ============================================================
export function statsCard() {
  const p = state.project;
  const stats = (p.stats ??= []);
  const row = (s: StatDef, i: number) => h('div', { class: 'var-row' },
    inp(s.icon ?? '', '⚔️', (v) => { if (v) s.icon = v; else delete s.icon; }, 'item-icon'),
    inp(s.name, 'name', (v) => { if (/^[A-Za-z_$][\w$]*$/.test(v)) s.name = v; }, 'var-name mono'),
    num(s.base, 'base', (v) => { s.base = v; }),
    sel(s.show ?? 'whole', ['whole', 'decimal', 'pct'], (v) => { if (v && v !== 'whole') s.show = v as StatDef['show']; else delete s.show; }, 'whole'),
    del(`the stat “${s.name}”`, () => { stats.splice(i, 1); tidy(p); }));
  const el = card('📈 Stats', 'Named numbers with a base: upgrades, worn gear and picks add to them (+5) or by a % (+10%). Code: game.total("attack") -- its base and every bonus; game.totalText("hp") short (5.35K).',
    stats.map(row),
    h('button', { class: 'btn small', onclick: () => { (p.stats = stats).push({ id: uid(), name: stats.some((s) => s.name === 'attack') ? (stats.some((s) => s.name === 'hp') ? 'crit' : 'hp') : 'attack', base: stats.length ? 1000 : 100 }); redo(); } }, '＋ Stat'));
  tidy(p);
  return el;
}

// ============================================================
// 🌳 Upgrade tree: placed on a grid, the lines between them drawn
// ============================================================
let treeSel = '';
let treeLink = false;
export function upgradesCard() {
  const p = state.project;
  const ups = (p.upgrades ??= []);
  const curs = curNames(p);
  const CELL = 74, GAP = 10;
  const tiers = Math.max(3, ...ups.map((u) => u.tier + 1));
  const cols = Math.max(3, ...ups.map((u) => (u.col ?? 0) + 2));
  const at = (u: { tier: number; col?: number }) => ({ x: (u.col ?? 0) * (CELL + GAP) + CELL / 2, y: (u.tier - 1) * (CELL + GAP) + CELL / 2 });
  const picked = ups.find((u) => u.id === treeSel);
  const tap = (tier: number, col: number) => {
    const here = ups.find((u) => u.tier === tier && (u.col ?? 0) === col);
    if (here && picked && treeLink && here !== picked) {
      // 🔗 linking: what the picked one needs, on and off
      const needs = new Set(picked.needs ?? []);
      if (needs.has(here.name)) needs.delete(here.name); else needs.add(here.name);
      if (needs.size) picked.needs = [...needs]; else delete picked.needs;
    } else if (here) treeSel = here.id === treeSel ? '' : here.id;
    else {
      const u: UpgradeDef = { id: uid(), name: fresh(ups, 'Upgrade'), icon: '⬆️', tier, col, levels: 3, cost: { currency: curs[0] ?? 'coins', base: 50, grow: 1.6 } };
      (p.upgrades = ups).push(u); treeSel = u.id;
    }
    redo();
  };
  const grid = h('div', { class: 'tree-grid', style: { width: `${cols * (CELL + GAP)}px`, height: `${tiers * (CELL + GAP)}px` } });
  // the lines first (under the tiles)
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'tree-lines'); svg.setAttribute('width', String(cols * (CELL + GAP))); svg.setAttribute('height', String(tiers * (CELL + GAP)));
  for (const u of ups) for (const n of u.needs ?? []) {
    const q = ups.find((x) => x.name === n);
    if (!q) continue;
    const a = at(q), b = at(u);
    const line = document.createElementNS(svgNS, 'line');
    line.setAttribute('x1', String(a.x)); line.setAttribute('y1', String(a.y + CELL / 2 - 6)); line.setAttribute('x2', String(b.x)); line.setAttribute('y2', String(b.y - CELL / 2 + 6));
    line.setAttribute('class', u.id === treeSel || q.id === treeSel ? 'on' : '');
    svg.appendChild(line);
  }
  grid.appendChild(svg);
  for (let t = 1; t <= tiers; t++) for (let c = 0; c < cols; c++) {
    const u = ups.find((x) => x.tier === t && (x.col ?? 0) === c);
    grid.appendChild(h('button', {
      class: 'tree-cell' + (u ? ' has' : '') + (u && u.id === treeSel ? ' picked' : '') + (u && picked?.needs?.includes(u.name) ? ' needed' : ''),
      style: { left: `${c * (CELL + GAP)}px`, top: `${(t - 1) * (CELL + GAP)}px`, width: `${CELL}px`, height: `${CELL}px` },
      title: u ? `${u.name} (tier ${t})` : `＋ A new upgrade in tier ${t}`,
      onclick: () => tap(t, c),
    }, u ? [h('span', { class: 'tree-icon' }, u.icon ?? '⬆️'), h('span', { class: 'tree-name' }, u.name)] : '＋'));
  }
  const move = (dt: number, dc: number) => { if (!picked) return; const t2 = Math.max(1, picked.tier + dt), c2 = Math.max(0, (picked.col ?? 0) + dc); if (!ups.some((x) => x !== picked && x.tier === t2 && (x.col ?? 0) === c2)) { picked.tier = t2; picked.col = c2; redo(); } };
  const editor = picked ? h('div', { class: 'tree-edit' },
    h('div', { class: 'var-row' },
      inp(picked.icon ?? '', '⬆️', (v) => { if (v) picked.icon = v; else delete picked.icon; }, 'item-icon'),
      inp(picked.name, 'name', (v) => { if (v && !ups.some((x) => x !== picked && x.name === v)) { const was = picked.name; picked.name = v; for (const x of ups) if (x.needs) x.needs = x.needs.map((n) => (n === was ? v : n)); } }, 'var-name'),
      h('button', { class: 'icon-btn', title: 'Up a tier', onclick: () => move(-1, 0) }, '▲'),
      h('button', { class: 'icon-btn', title: 'Down a tier', onclick: () => move(1, 0) }, '▼'),
      h('button', { class: 'icon-btn', title: 'Left', onclick: () => move(0, -1) }, '◀'),
      h('button', { class: 'icon-btn', title: 'Right', onclick: () => move(0, 1) }, '▶'),
      del(`the upgrade “${picked.name}”`, () => { ups.splice(ups.indexOf(picked), 1); for (const x of ups) if (x.needs) { x.needs = x.needs.filter((n) => n !== picked.name); if (!x.needs.length) delete x.needs; } treeSel = ''; tidy(p); })),
    inp(picked.about ?? '', 'what it does, in a line', (v) => { if (v) picked.about = v; else delete picked.about; }),
    h('div', { class: 'var-row' },
      h('span', { class: 'hint tiny' }, 'levels'), num(picked.levels, 'levels', (v) => { picked.levels = Math.max(1, Math.round(v) || 1); }),
      h('span', { class: 'hint tiny' }, 'costs'), num(picked.cost.base, 'cost', (v) => { picked.cost.base = Math.max(0, v); }),
      sel(picked.cost.currency, curs, (v) => { if (v) picked.cost.currency = v; }),
      h('span', { class: 'hint tiny' }, '× each'), num(picked.cost.grow ?? 1, '×', (v) => { if (v > 0 && v !== 1) picked.cost.grow = v; else delete picked.cost.grow; })),
    h('label', { class: 'field' }, h('span', null, 'Each level gives (attack +5, hp +10%)'), inp(bonusText(picked.bonus), 'attack +5', (v) => { const b = bonusFrom(v); if (b.length) picked.bonus = b; else delete picked.bonus; }, 'mono')),
    h('div', { class: 'var-row' },
      h('button', { class: 'btn small' + (treeLink ? ' primary' : ''), onclick: () => { treeLink = !treeLink; redo(); } }, treeLink ? '🔗 Tap what it needs… (done)' : '🔗 What it needs'),
      h('span', { class: 'hint tiny' }, picked.needs?.length ? `needs ${picked.needs.join(', ')} at level` : 'needs nothing'),
      picked.needs?.length ? num(picked.needLevel ?? 1, 'level', (v) => { if (v > 1) picked.needLevel = Math.round(v); else delete picked.needLevel; }) : null),
  ) : h('p', { class: 'hint tiny' }, 'Tap ＋ for a new upgrade there, an upgrade to change it.');
  const el = card('🌳 Upgrade tree', 'Upgrades in tiers (rows): each with levels, a cost that grows, what it needs first (the lines), and what each level gives to a 📈 stat. A 🌳 tree piece in the UI tool draws it as it plays. Blocks: 🏆 Progress › 🌳. Code: game.buyUpgrade("Fortify"), game.upgradeLevel(name), game.upgradeState(name).',
    h('div', { class: 'tree-scroll' }, grid), editor);
  tidy(p);
  return el;
}

// ============================================================
// 🛡 Equipment slots, 🎰 Summons
// ============================================================
export function slotsCard() {
  const p = state.project;
  const slots = (p.slots ??= []);
  const kinds = [...new Set((p.items ?? []).map((i) => i.slot).filter((x): x is string => !!x))];
  const el = card('🛡 Equipment slots', 'Where gear is worn (Weapon, Gadget…): an item type whose “slot” is a slot’s kind goes in it; its bonus counts in the 📈 totals while worn. Code: game.gear, game.equip(id), game.worn("Weapon"), game.autoEquip("attack").',
    slots.map((s, i) => h('div', { class: 'var-row' },
      inp(s.icon ?? '', '🗡', (v) => { if (v) s.icon = v; else delete s.icon; }, 'item-icon'),
      inp(s.name, 'name', (v) => { if (v) s.name = v; }, 'var-value'),
      inp(s.kind ?? '', 'kind (blank: its name)', (v) => { if (v) s.kind = v; else delete s.kind; }, 'var-value mono'),
      del(`the slot “${s.name}”`, () => { slots.splice(i, 1); tidy(p); }))),
    kinds.length ? h('p', { class: 'hint tiny' }, `Item types’ slot kinds: ${kinds.join(', ')}`) : null,
    h('button', { class: 'btn small', onclick: () => { const n = ['Weapon', 'Gadget', 'Armour', 'Charm'].find((x) => !slots.some((s) => s.name === x)) ?? fresh(slots, 'Slot'); (p.slots = slots).push({ id: uid(), name: n, kind: n.toLowerCase() }); redo(); } }, '＋ Slot'));
  tidy(p);
  return el;
}
export function summonsCard() {
  const p = state.project;
  const sums = (p.summons ??= []);
  const tables = (p.tables ?? []).map((t) => t.name);
  const row = (s: SummonDef, i: number) => h('div', { class: 'item-type' },
    h('div', { class: 'var-row' },
      inp(s.name, 'name', (v) => { if (v) s.name = v; }, 'var-name'),
      sel(s.table, tables, (v) => { s.table = v; }, '(random table)'),
      del(`the summon “${s.name}”`, () => { sums.splice(i, 1); tidy(p); })),
    h('div', { class: 'var-row' },
      sel(s.currency, curNames(p), (v) => { if (v) s.currency = v; }),
      h('span', { class: 'hint tiny' }, '×1'), num(s.cost, 'cost', (v) => { s.cost = Math.max(0, v); }),
      h('span', { class: 'hint tiny' }, '×10'), num(s.cost10, 'cost ×10', (v) => { if (v > 0) s.cost10 = v; else delete s.cost10; }),
      h('span', { class: 'hint tiny' }, 'free every h'), num(s.freeHours, 'hours', (v) => { if (v > 0) s.freeHours = v; else delete s.freeHours; })));
  const el = card('🎰 Summons', 'Picks from a 🎲 random table (its entries are item names) for a price -- ten at once for less -- with a free one every so many hours. What comes is gear. Block: 🎰 Summon. Code: game.summon("Gear", 10), game.freeIn("Gear").',
    sums.map(row),
    h('button', { class: 'btn small', onclick: () => { (p.summons = sums).push({ id: uid(), name: fresh(sums, 'Summon'), table: tables[0] ?? '', currency: curNames(p)[1] ?? curNames(p)[0] ?? 'gems', cost: 5, cost10: 45, freeHours: 2 }); redo(); } }, '＋ Summon'));
  tidy(p);
  return el;
}

// ============================================================
// 🗺 Levels
// ============================================================
export function levelsCard() {
  const p = state.project;
  const lv = (p.levels ??= []);
  const rooms = roomsOf(p).map((r) => r.name);
  const row = (l: LevelDef, i: number) => h('div', { class: 'item-type' },
    h('div', { class: 'var-row' },
      h('b', { class: 'hint tiny' }, `${i + 1}.`),
      inp(l.icon ?? '', '🏜', (v) => { if (v) l.icon = v; else delete l.icon; }, 'item-icon'),
      inp(l.name, 'name', (v) => { if (v) l.name = v; }, 'var-name'),
      sel(l.room, rooms, (v) => { l.room = v; }, '(its room)'),
      h('button', { class: 'icon-btn', title: 'Earlier', disabled: i === 0, onclick: () => { [lv[i - 1], lv[i]] = [lv[i], lv[i - 1]]; redo(); } }, '↑'),
      del(`the level “${l.name}”`, () => { lv.splice(i, 1); tidy(p); })),
    h('div', { class: 'var-row' },
      h('span', { class: 'hint tiny' }, 'costs'), num(l.cost?.amount, 'cost', (v) => { if (v > 0) l.cost = { currency: l.cost?.currency ?? curNames(p).find((c) => /energy/i.test(c)) ?? curNames(p)[0] ?? 'energy', amount: v }; else delete l.cost; }),
      l.cost ? sel(l.cost.currency, curNames(p), (v) => { if (v && l.cost) l.cost.currency = v; }) : null,
      h('span', { class: 'hint tiny' }, 'waves'), num(l.waves, 'waves', (v) => { if (v > 0) l.waves = Math.round(v); else delete l.waves; })),
    // (each with a short label beside it: what it is)
    h('label', { class: 'field' }, h('span', null, '🎁 Won'), inp(amountsText(l.rewards), 'coins 50, gems 2', (v) => { const r = amountsFrom(v); if (Object.keys(r).length) l.rewards = r; else delete l.rewards; }, 'mono')),
    h('label', { class: 'field' }, h('span', null, '🧰 Chests'), inp(chestsText(l.chests), 'wave: what · 2: gems 1; 5: gems 3', (v) => { const c = chestsFrom(v); if (c?.length) l.chests = c; else delete l.chests; }, 'mono')),
    h('label', { class: 'field' }, h('span', null, '🖼 Picture'), inp(l.image ?? '', 'an image’s name (blank: none)', (v) => { if (v) l.image = v; else delete l.image; })));
  const el = card('🗺 Levels', 'Levels in order: each opens when the one before is won. Starting one pays its cost (energy) and goes to its room; finishing gives its rewards, and each chest reached at its wave the first time. Blocks: 🗺 Start level, Level won / lost, Level picker. Code: game.levelAt, game.levelInfo(name), game.lastResult.',
    lv.map(row),
    h('button', { class: 'btn small', onclick: () => { (p.levels = lv).push({ id: uid(), name: fresh(lv, 'World'), icon: '🗺', room: rooms[1] ?? rooms[0] ?? '', rewards: { [curNames(p)[0] ?? 'coins']: 50 }, waves: 10 }); redo(); } }, '＋ Level'));
  tidy(p);
  return el;
}

// ============================================================
// 📋 Daily goals, 🏕 Idle rewards
// ============================================================
export function goalsCard() {
  const p = state.project;
  const goals = (p.goals ??= []);
  const row = (g: GoalDef, i: number) => h('div', { class: 'item-type' },
    h('div', { class: 'var-row' },
      inp(g.icon ?? '', '⚔️', (v) => { if (v) g.icon = v; else delete g.icon; }, 'item-icon'),
      inp(g.name, 'name', (v) => { if (v) g.name = v; }, 'var-name'),
      del(`the goal “${g.name}”`, () => { goals.splice(i, 1); tidy(p); })),
    h('div', { class: 'var-row' },
      inp(g.counter, 'counter', (v) => { if (v) g.counter = v; }, 'mono'),
      h('span', { class: 'hint tiny' }, 'to'), num(g.target, 'target', (v) => { g.target = Math.max(1, Math.round(v) || 1); }),
      inp(amountsText(g.reward), 'gems 5', (v) => { g.reward = amountsFrom(v); }, 'mono')));
  const el = card('📋 Daily goals', 'Goals with a counter (defeat 50, win 3) that start again each day; claimed once for their reward. Count with 📋 Count toward goals (or game.goalAdd("defeat", 1)). Code: game.goalNow(name), game.claimGoal(name), game.anyGoalReady.',
    goals.map(row),
    h('button', { class: 'btn small', onclick: () => { (p.goals = goals).push({ id: uid(), name: fresh(goals, 'Goal'), icon: '⚔️', counter: 'defeat', target: 50, reward: { [curNames(p)[1] ?? curNames(p)[0] ?? 'gems']: 5 } }); redo(); } }, '＋ Goal'));
  tidy(p);
  return el;
}
export function idleCard() {
  const p = state.project;
  const d = p.idle;
  const rates = (t: string) => Object.entries(amountsFrom(t)).map(([currency, perMinute]) => ({ currency, perMinute }));
  return card('🏕 Idle rewards', 'So much of a currency a minute while the player is away (and while playing), up to so many hours: a camp. Block: 🏕 Claim idle rewards. Code: game.idle ({ minutes, amounts, ready, full }), game.claimIdle(2).',
    h('label', { class: 'field check' }, h('input', { type: 'checkbox', checked: !!d, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) p.idle = { rates: [{ currency: curNames(p)[0] ?? 'coins', perMinute: 0.5 }], maxHours: 4 }; else delete p.idle; redo(); } }), h('span', null, '🏕 Idle rewards on')),
    d ? h('div', null,
      h('label', { class: 'field' }, h('span', null, 'A minute gives (coins 0.5, gears 0.1)'), inp(d.rates.map((r) => `${r.currency} ${r.perMinute}`).join(', '), 'coins 0.5', (v) => { d.rates = rates(v); }, 'mono')),
      h('div', { class: 'row2' },
        h('label', { class: 'field' }, h('span', null, 'Up to (hours)'), num(d.maxHours, 'hours', (v) => { d.maxHours = Math.max(0.1, v); })),
        h('label', { class: 'field' }, h('span', null, 'Claimable after (minutes)'), num(d.minMinutes ?? 1, 'minutes', (v) => { if (v > 0 && v !== 1) d.minMinutes = v; else delete d.minMinutes; })))) : null,
  );
}

/** Every card of the shell's, in the Game tab's order. */
export function shellCards(): HTMLElement[] {
  return [themeCard(), profileCard(), statsCard(), upgradesCard(), slotsCard(), summonsCard(), levelsCard(), goalsCard(), idleCard()];
}
