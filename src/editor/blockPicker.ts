// blockPicker.ts
// ------------------------------------------------------------
// ＋ THE BLOCK PICKER: every block, sorted so a phone can find one.
//
//   * Four headings (GAME, LOGIC, WORLD, SYSTEM), and under them sections that
//     FOLD (a coloured bar and how many blocks); big sections are split into
//     small groups (Move: Speed, Position, Aim & shoot, Paths, Walking…).
//   * ⭐ Favorites (long-press a block, or its ☆) and 🕘 Recent at the top;
//     "Start here" for someone who has neither yet.
//   * Section icons to jump with: a row of chips held upright, a rail down
//     the side held sideways (CSS decides, by the screen's shape).
//   * One line a block. Tap it: its help line, ℹ️, ☆ and ＋ Add. Tap again: add.
//   * 🔍 Search looks in the names AND the help lines, in every section.
//
// What is open, favourite and recent is kept ON THIS DEVICE (localStorage),
// never in the project -- so a project opens the same anywhere.
// ------------------------------------------------------------

import { BLOCKS, CATEGORY_COLORS, MONEY_WORDS, type BlockDef, type Category } from '../blocks';
import { blockHelp } from '../blockHelp';
import { h, sheet, toast } from '../ui';

// ---- how the blocks are sorted (the editor's own: changing it changes no project) ----
interface Section { cat: Category; icon: string; groups?: [string, string[]][] }
interface Heading { name: string; sections: Section[] }

export const PICKER_HEADINGS: Heading[] = [
  { name: 'Game', sections: [
    { cat: 'Move', icon: '🏃', groups: [
      ['Speed & direction', ['setSpeed', 'setDirSpeed', 'turnBy', 'dirFromAngle', 'gravity', 'jump2d']],
      ['Position', ['moveBy', 'jumpTo', 'jumpRandom', 'jumpToPoint', 'followFinger', 'moveWithFinger', 'moveTowardObject', 'pointToObject', 'pointToFinger']],
      ['Joystick', ['joystick', 'joySpeed', 'thrustJoystick', 'steerJoystick', 'tankDrive', 'faceJoystick']],
      ['🎯 Aim & shoot', ['aimFinger', 'aimNearest', 'ifAimed', 'shootForward']],
      ['Edges', ['bounceEdges', 'wrapEdges', 'keepInside']],
      ['Paths', ['followPath', 'stopPath', 'pathTo']],
      ['👣 Walking', ['walkToward', 'walkDir', 'walkJoystick']],
      ['🐜 Wander & 🐦 flock', ['wander', 'flock']],
      ['3D', ['jump3d', 'setZ']],
    ] },
    { cat: 'Physics', icon: '🎱', groups: [
      ['Bodies', ['makeBody', 'makeTrack', 'tuneBody', 'dropBody', 'physicsGravity']],
      ['💨 Pushes', ['push', 'pushToward']],
      ['👯 Copies, gates & cups', ['copyThis', 'onceEach', 'countTouching']],
    ] },
    { cat: 'Battle', icon: '⚔️', groups: [
      ['⚔️ Turn battles', ['startBattle', 'ifMyTurn', 'endTurn']],
      ['On its turn', ['strikeUnit', 'strikeThis', 'healUnit', 'pickUnitInto']],
    ] },
    { cat: 'Looks', icon: '🎨', groups: [
      ['Facing', ['angleFromDir', 'angleFromDirUpright', 'flipToMove', 'faceJoystick', 'setAngle', 'rotateBy']],
      ['Look', ['setColor', 'setSize', 'setEmoji', 'setAlpha', 'setLayer']],
      ['👣 Trails', ['trail']],
      ['Effects', ['flash', 'burst']],
    ] },
    { cat: 'Animate', icon: '🎞' },
    { cat: 'Sound', icon: '🔊' },
    { cat: 'Camera', icon: '🎥' },
    { cat: 'Draw', icon: '🖌' },
  ] },
  { name: 'Logic', sections: [
    { cat: 'Logic', icon: '🔀', groups: [
      ['If', ['ifThen', 'ifNearThen', 'ifDistThen', 'elseThen', 'endIf', 'ifCompare', 'ifCode']],
      ['Keys & actions', ['ifKey', 'ifAction']],
      ['🎮 Player control', ['takeControl', 'controlStep', 'ifControlled']],
      ['Only continue if…', ['ifChance', 'ifNear', 'ifScore', 'ifVar', 'ifOnGround', 'ifCount', 'capCopies', 'ifFps', 'ifSlot']],
      ['⏰ Alarms', ['setAlarm', 'cancelAlarm']],
      ['⏲ Timers', ['timerStart', 'timerControl', 'timerRead', 'ifTimer']],
      ['🔀 States', ['setState', 'ifState']],
      ['🤲 Carrying & 🔗 riding', ['ifCarrying', 'ifRiding']],
      ['⏳ Cooldowns', ['ifReady']],
    ] },
    { cat: 'Variables', icon: '🔢' },
    { cat: 'Score', icon: '❤️' },
    { cat: 'Items', icon: '🎒', groups: [
      ['Item types', ['itemNumber', 'itemInfo', 'ifItemTag']],
      ['⚗️ Merge & craft', ['mergeTwo', 'ifMerge', 'mergePieces', 'craftList', 'ifCanCraft']],
      ['💰 Currencies & 🛒 shop', ['earn', 'spend', 'ifAfford', 'buyItem', 'sellItem']],
    ] },
    { cat: 'Progress', icon: '🏆', groups: [
      ['🌳 Upgrades', ['buyUpgrade', 'ifUpgrade', 'setUpgradeLevel']],
      ['🛡 Gear', ['giveGear', 'equip', 'unequip', 'autoEquip', 'upgradeGear', 'summon', 'addUse']],
      ['🗺 Levels', ['startLevel', 'finishLevel', 'levelPick']],
      ['📋 Goals, 🏕 idle, ⏳ cooldowns', ['goalAdd', 'claimGoal', 'claimIdle', 'coolStart', 'ifCool']],
      ['🃏 Picks between waves', ['offerPicks', 'takePick']],
      ['🗂 Pages, 💾 profile', ['goPage', 'profileDo', 'useSlot']],
      ['🔴 Juice', ['flyTo', 'popText', 'vibrate']],
    ] },
    { cat: 'Lists', icon: '📋', groups: [
      ['Lists', ['listAdd', 'listRemove', 'listRemoveAt', 'listSetAt', 'listPick', 'listShuffle', 'listSort', 'listClear', 'ifInList']],
      ['For each', ['forEach', 'nextItem', 'endForEach']],
      ['🎲 Random tables', ['tablePick', 'tablePickToList', 'tableSpawn', 'tableWeight']],
    ] },
  ] },
  { name: 'World', sections: [
    { cat: 'Objects', icon: '🔷', groups: [
      ['Make & destroy', ['spawn', 'spawnRandom', 'spawnAtPoint', 'destroySelf', 'destroyOther']],
      ['📍 Points & 🔗 riding', ['attachAtPoint', 'letGo', 'attachTo', 'lockTurn', 'detach']],
      ['🪢 Joints', ['joinTo', 'unjoin']],
      ['🤲 Carrying', ['pickUp', 'dropIt']],
    ] },
    { cat: 'Shapes', icon: '🧩' },
    { cat: 'Grids', icon: '🔲', groups: [
      ['Pieces', ['gridSpawn', 'gridSpawnFrom', 'ifGridRoom', 'gridMoveMe', 'gridTurnMe', 'gridShapeMe', 'gridTakeOff', 'forEachTouching']],
      ['Cells', ['gridSetCell', 'ifCellIs', 'gridAddArea']],
    ] },
    { cat: 'Character', icon: '🧍' },
    { cat: 'Bug', icon: '🐜' },
  ] },
  { name: 'System', sections: [
    { cat: 'Game', icon: '🎮', groups: [
      ['On screen', ['setHud', 'message', 'say', 'askText', 'uiShow', 'uiSet']],
      ['📨 Messages', ['sendMessage']],
      ['Rooms & stories', ['gotoRoom', 'nextRoom', 'restartRoom', 'playStory']],
      ['Win & lose', ['gameOver', 'youWin', 'restart']],
      ['💾 Saving', ['saveGame', 'eraseSave', 'saveSlot', 'loadSlot']],
      ['Settings', ['setQuality']],
    ] },
    { cat: 'Code', icon: '⌨️' },
  ] },
];

/** For a brand-new maker: the blocks most games start with. */
export const START_HERE = ['setSpeed', 'joystick', 'spawn', 'destroySelf', 'addScore', 'ifThen'];

/** Every section in order, any category not named above added at the end of SYSTEM (so no block is ever lost). */
export function pickerSections(): { heading: string; section: Section; groups: [string, BlockDef[]][] }[] {
  const out: { heading: string; section: Section; groups: [string, BlockDef[]][] }[] = [];
  const named = new Set<string>();
  const byCat = (c: string) => BLOCKS.filter((b) => b.category === c);
  const sorted = (heading: string, s: Section) => {
    named.add(s.cat);
    const all = byCat(s.cat);
    if (!s.groups) return out.push({ heading, section: s, groups: [['', all]] });
    const placed = new Set<string>();
    const groups: [string, BlockDef[]][] = s.groups.map(([g, ids]) => [g, ids.map((id) => all.find((b) => b.id === id)).filter((b): b is BlockDef => { if (b) placed.add(b.id); return !!b; })]);
    const rest = all.filter((b) => !placed.has(b.id));
    if (rest.length) groups.push(['More', rest]);
    out.push({ heading, section: s, groups: groups.filter(([, bs]) => bs.length) });
  };
  for (const hd of PICKER_HEADINGS) for (const s of hd.sections) sorted(hd.name, s);
  for (const c of new Set(BLOCKS.map((b) => b.category))) if (!named.has(c)) sorted('System', { cat: c as Category, icon: '•' });
  return out;
}

// ---- kept on this device ----
interface Kept { open: string[]; fav: string[]; recent: string[] }
const KEY = 'pocketforge-block-picker';
function kept(): Kept {
  try { const k = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { open: k.open ?? [], fav: k.fav ?? [], recent: k.recent ?? [] }; } catch { return { open: [], fav: [], recent: [] }; }
}
function keep(k: Kept) { try { localStorage.setItem(KEY, JSON.stringify(k)); } catch { /* private mode: not kept */ } }

/** A block's one-line name: its label with its boxes as "…". */
export const shortLabel = (b: BlockDef) => b.label.replace(/\{(\w+)\}/g, '…');

/**
 * Open the picker. `onPick(block)` is called with the block chosen (the caller adds it); it closes itself after.
 * `info(id)` opens a block's ℹ️ page.
 */
export function openBlockPicker(onPick: (b: BlockDef) => void, info: (id: string) => void, only?: { fits: (b: BlockDef) => boolean; title: string }) {
  const k = kept();
  // (＋ Add condition: only the checks -- the sections and the top rows without them)
  const fits = (b: BlockDef) => !only || only.fits(b);
  const sections = pickerSections()
    .map((x) => ({ ...x, groups: x.groups.map(([g, bs]) => [g, bs.filter(fits)] as [string, BlockDef[]]).filter(([, bs]) => bs.length) }))
    .filter((x) => x.groups.length);
  let openRow: HTMLElement | null = null;

  const pick = (b: BlockDef) => {
    k.recent = [b.id, ...k.recent.filter((r) => r !== b.id)].slice(0, 8);
    keep(k);
    close();
    onPick(b);
  };
  const toggleFav = (id: string) => {
    const on = !k.fav.includes(id);
    k.fav = on ? [...k.fav, id] : k.fav.filter((f) => f !== id);
    keep(k);
    toast(on ? '⭐ Added to favorites' : 'Taken out of favorites');
    rebuildTop();
    list.querySelectorAll<HTMLElement>(`[data-id="${id}"] .bp-star`).forEach((s) => { s.textContent = on ? '★' : ''; });
  };

  // one row a block: tap = show its help, tap again = add; hold = ⭐
  const row = (b: BlockDef) => {
    const col = CATEGORY_COLORS[b.category];
    let held = false, timer = 0;
    const detail = h('div', { class: 'bp-detail', hidden: true },
      h('div', { class: 'bp-help' }, blockHelp(b.id)?.help ?? ''),
      h('div', { class: 'bp-acts' },
        h('button', { class: 'btn small primary', onclick: () => pick(b) }, '＋ Add'),
        h('button', { class: 'btn small', onclick: () => info(b.id) }, 'ℹ️ More'),
        h('button', { class: 'btn small', onclick: () => { toggleFav(b.id); refreshFavBtn(wrap, b.id); } }, k.fav.includes(b.id) ? '★ Favorite' : '☆ Favorite')),
    );
    const head = h('button', {
      class: 'bp-row', style: { '--cat': col } as any,
      onpointerdown: () => { held = false; timer = window.setTimeout(() => { held = true; toggleFav(b.id); }, 550); },
      onpointerup: () => clearTimeout(timer), onpointerleave: () => clearTimeout(timer), onpointercancel: () => clearTimeout(timer),
      oncontextmenu: (e: Event) => e.preventDefault(),
      onclick: () => {
        if (held) { held = false; return; }
        if (openRow === wrap) return pick(b);
        if (openRow) (openRow.querySelector('.bp-detail') as HTMLElement).hidden = true, openRow.classList.remove('open');
        detail.hidden = false; wrap.classList.add('open'); openRow = wrap;
        refreshFavBtn(wrap, b.id);
      },
    },
      h('span', { class: 'bp-name' }, shortLabel(b)),
      h('span', { class: 'bp-star' }, k.fav.includes(b.id) ? '★' : ''));
    const wrap = h('div', { class: 'bp-item', 'data-id': b.id, 'data-find': `${b.label} ${blockHelp(b.id)?.help ?? ''} ${b.category}${b.params.some((x) => x.key === 'currency') ? ` ${MONEY_WORDS}` : ''}`.toLowerCase() }, head, detail);
    return wrap;
  };
  const refreshFavBtn = (wrap: HTMLElement, id: string) => {
    const btn = wrap.querySelectorAll<HTMLButtonElement>('.bp-acts .btn')[2];
    if (btn) btn.textContent = k.fav.includes(id) ? '★ Favorite' : '☆ Favorite';
  };
  const byId = (id: string) => BLOCKS.find((b) => b.id === id && fits(b));

  // ⭐ favorites / 🕘 recent / start here
  const top = h('div', { class: 'bp-top' });
  const rebuildTop = () => {
    top.replaceChildren();
    const favs = k.fav.map(byId).filter((b): b is BlockDef => !!b);
    const rec = k.recent.map(byId).filter((b): b is BlockDef => !!b && !k.fav.includes(b.id));
    if (favs.length) top.append(h('div', { class: 'bp-group' }, '⭐ Favorites'), ...favs.map(row));
    if (rec.length) top.append(h('div', { class: 'bp-group' }, '🕘 Recent'), ...rec.slice(0, 5).map(row));
    if (!favs.length && !rec.length) top.append(h('div', { class: 'bp-group' }, '👋 Start here'), ...START_HERE.map(byId).filter((b): b is BlockDef => !!b).map(row),
      h('div', { class: 'hint tiny bp-tip' }, 'Tip: hold a block to make it a ⭐ favorite.'));
  };
  rebuildTop();

  // the sections
  const secEls: { cat: string; el: HTMLElement; body: HTMLElement; head: HTMLElement }[] = [];
  const setOpen = (cat: string, on: boolean) => {
    const s = secEls.find((x) => x.cat === cat);
    if (!s) return;
    s.el.classList.toggle('open', on);
    s.body.hidden = !on;
    k.open = on ? [...new Set([...k.open, cat])] : k.open.filter((c) => c !== cat);
    keep(k);
  };
  // 🎯 searching: the blocks whose NAME has a word starting with what's typed, first -- a block found only by its
  // help ("…in the room") no longer comes before "Go to room" (found playtesting: "room" listed dozens first)
  const best = h('div', { class: 'bp-best', hidden: true });
  const fitting = sections.flatMap((x) => x.groups.flatMap(([, bs]) => bs));
  const bestFor = (q: string): BlockDef[] => {
    const words = q.split(/\s+/).filter(Boolean);
    const partsOf = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
    const rank = (b: BlockDef): number => {
      // (its name outside brackets first: "(3D room)" says where a block works, not what it does)
      const main = partsOf(b.label.replace(/\([^)]*\)/g, ' ')), all = partsOf(b.label);
      if (words.every((w) => main.some((p) => p.startsWith(w)))) return 1 + (main[0]?.startsWith(words[0]) ? 2 : 0) + (main.includes(words[words.length - 1]) ? 1 : 0);
      return words.every((w) => all.some((p) => p.startsWith(w))) ? 0 : -1;
    };
    return fitting.map((b) => ({ b, r: rank(b) })).filter((x) => x.r >= 0)
      .sort((x, y) => y.r - x.r || x.b.label.length - y.b.label.length).slice(0, 8).map((x) => x.b);
  };
  const list = h('div', { class: 'bp-list' }, top, best);
  let lastHeading = '';
  for (const { heading, section, groups } of sections) {
    if (heading !== lastHeading) { list.append(h('div', { class: 'bp-heading' }, heading)); lastHeading = heading; }
    const count = groups.reduce((n, [, bs]) => n + bs.length, 0);
    const body = h('div', { class: 'bp-sec-body', hidden: !k.open.includes(section.cat) },
      groups.map(([g, bs]) => [g ? h('div', { class: 'bp-group' }, g) : null, ...bs.map(row)]));
    const head = h('button', { class: 'bp-sec-head', style: { '--cat': CATEGORY_COLORS[section.cat] } as any, onclick: () => setOpen(section.cat, body.hidden) },
      h('span', { class: 'bp-ico' }, section.icon), h('span', { class: 'bp-sec-name' }, section.cat === 'Objects' ? 'Nodes' : section.cat), h('span', { class: 'bp-count' }, String(count)), h('span', { class: 'bp-chev' }, '›'));
    const el = h('div', { class: `bp-sec${k.open.includes(section.cat) ? ' open' : ''}`, 'data-cat': section.cat }, head, body);
    secEls.push({ cat: section.cat, el, body, head });
    list.append(el);
  }

  // 🔍 search: every section, names and help
  const find = h('input', { class: 'search-box bp-find', type: 'search', placeholder: '🔍 Find a block…', spellcheck: false, autocapitalize: 'off', autocorrect: 'off',
    oninput: () => {
      const q = find.value.trim().toLowerCase();
      root.classList.toggle('searching', !!q);
      top.hidden = !!q;
      const hits = q ? bestFor(q) : [];
      best.hidden = !hits.length;
      best.replaceChildren(...(hits.length ? [h('div', { class: 'bp-group' }, '🎯 Best matches'), ...hits.map(row), h('div', { class: 'bp-group' }, '…and every block that mentions it')] : []));
      for (const s of secEls) {
        let any = false;
        s.body.querySelectorAll<HTMLElement>('.bp-item').forEach((it) => { const on = !q || (it.dataset.find ?? '').includes(q); it.hidden = !on; any ||= on; });
        s.body.querySelectorAll<HTMLElement>('.bp-group').forEach((g) => {
          let n = g.nextElementSibling as HTMLElement | null, show = false;
          while (n && !n.classList.contains('bp-group')) { if (!n.hidden) show = true; n = n.nextElementSibling as HTMLElement | null; }
          g.hidden = !!q && !show;
        });
        s.el.hidden = !!q && !any;
        s.body.hidden = q ? !any : !k.open.includes(s.cat);
      }
      list.querySelectorAll<HTMLElement>('.bp-heading').forEach((hd) => {
        let n = hd.nextElementSibling as HTMLElement | null, show = false;
        while (n && !n.classList.contains('bp-heading')) { if (!n.hidden) show = true; n = n.nextElementSibling as HTMLElement | null; }
        hd.hidden = !show;
      });
    } }) as HTMLInputElement;

  // section icons: chips (upright) or a rail (sideways)
  const nav = h('nav', { class: 'bp-nav', 'aria-label': 'Sections' },
    h('button', { class: 'bp-chip', title: 'Favorites & recent', onclick: () => { find.value = ''; find.dispatchEvent(new Event('input')); list.scrollIntoView({ block: 'start' }); top.scrollIntoView({ block: 'start', behavior: 'smooth' }); } }, '⭐'),
    sections.map(({ section }) => h('button', {
      class: 'bp-chip', title: section.cat, style: { '--cat': CATEGORY_COLORS[section.cat] } as any,
      onclick: () => {
        if (find.value) { find.value = ''; find.dispatchEvent(new Event('input')); }
        setOpen(section.cat, true);
        nav.querySelectorAll('.bp-chip').forEach((c) => c.classList.toggle('on', c.getAttribute('title') === section.cat));
        secEls.find((s) => s.cat === section.cat)?.el.scrollIntoView({ block: 'start', behavior: 'smooth' });
      },
    }, h('span', null, section.icon), h('span', { class: 'bp-chip-name' }, section.cat))),
  );
  const tools = h('div', { class: 'bp-tools' },
    h('button', { class: 'btn small', onclick: () => { for (const s of secEls) setOpen(s.cat, false); } }, 'Fold all'),
    h('button', { class: 'btn small', onclick: () => { for (const s of secEls) setOpen(s.cat, true); } }, 'Open all'));

  const root = h('div', { class: 'bp' }, nav, h('div', { class: 'bp-main' }, h('div', { class: 'bp-sticky' }, find), list, tools));
  const close = sheet(only?.title ?? '＋ Add action', root, { wide: true });
  return close;
}
