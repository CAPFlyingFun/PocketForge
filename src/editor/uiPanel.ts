// uiPanel.ts
// ------------------------------------------------------------
// 🖼 THE UI TOOL's INSPECTOR: the pieces of UI (the room's 📌 / 🗺 and the
// selected object's 🔗, children under their parents), and the selected
// piece's settings -- where it goes, how it looks, what it shows, and the
// 👁 PREVIEW slider (the editor's alone: the game never reads it).
// ------------------------------------------------------------

import { h, mount } from '../ui';
import { uid } from '../sample';
import { ANCHORS } from '../uiDraw';
import type { ObjectDef, StickBind, UiNode, UiTemplate } from '../types';
import { sheet, toast } from '../ui';
import { setOpen } from './folds';
import { changed, editRoom, selectedObject, state } from './state';
import { field } from './inspector';
import { textValues, valueTextBox } from './textValues';
import { placeTarget, tidyUi, turnedKey, uiListOf, uiSelected } from './uiEdit';
import { THEMES, THEME_TOKENS } from '../shell/theme';

export const KIND_ICON: Record<UiNode['kind'], string> = { text: '🔤', bar: '📊', panel: '▭', image: '🖼', group: '⬚', slider: '🎚', check: '☑', dropdown: '▾', scroll: '📜', use: '⭐', stick: '🕹', button: '🔘', tabs: '🗂', tree: '🌳' };
const CONTAINER = new Set<UiNode['kind']>(['panel', 'group', 'scroll']);
const SPACE_ICON = { screen: '📌', room: '🗺', follow: '🔗' } as const;

/** A setting changed: drawn again (the inspector stays, so typing keeps its place). */
const redraw = () => changed('scene');
/** A setting that changes which settings show: the inspector too. */
const rebuild = () => changed('all');

function num(n: UiNode, key: keyof UiNode, step = 1) {
  return h('input', { type: 'number', inputmode: 'decimal', step, value: Number((n as any)[key] ?? 0), onchange: (e: Event) => { (n as any)[key] = Number((e.target as HTMLInputElement).value) || 0; redraw(); } });
}
/** 📏 One side of a piece's stretch: blank (its own size) or a gap from that edge. */
function stretchNum(t: Partial<UiNode>, side: 'right' | 'bottom') {
  return h('input', { type: 'number', inputmode: 'decimal', value: t.stretch?.[side] ?? '', placeholder: 'blank: off', onchange: (e: Event) => {
    const raw = (e.target as HTMLInputElement).value.trim();
    const st = { ...(t.stretch ?? {}) };
    if (raw === '') delete st[side]; else st[side] = Number(raw) || 0;
    if (st.right === undefined && st.bottom === undefined) delete t.stretch; else t.stretch = st;
    redraw();
  } });
}
function txt(get: () => string | undefined, set: (v: string) => void, placeholder = '') {
  return h('input', { value: get() ?? '', placeholder, spellcheck: false, autocapitalize: 'off', oninput: (e: Event) => { set((e.target as HTMLInputElement).value); redraw(); } });
}
/** A colour: picked, or 🎨 one of the theme's by name ($primary: it changes with the theme). */
function colour(get: () => string | undefined, set: (v: string) => void, dflt = '#ffffff') {
  const now = get() ?? '';
  const T = THEMES[state.project.theme?.base ?? 'shell'].colours as Record<string, string>;
  const pick = h('input', { type: 'color', value: now.startsWith('$') ? (T[now.slice(1).split('@')[0]] ?? dflt) : now || dflt, oninput: (e: Event) => { set((e.target as HTMLInputElement).value); redraw(); rebuild(); } });
  const token = h('select', { class: 'theme-pick', title: '🎨 A theme colour: it changes with the theme (Game tab › 🎨 Theme)', onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v) { set(v); redraw(); rebuild(); } } },
    h('option', { value: '' }, now.startsWith('$') ? now : '🎨'), THEME_TOKENS.map((t) => h('option', { value: `$${t}`, selected: now === `$${t}` }, `$${t}`)));
  return h('span', { class: 'colour-pair' }, pick, token);
}
function check(label: string, get: () => boolean, set: (v: boolean) => void, again = false) {
  return h('label', { class: 'field check' }, h('input', { type: 'checkbox', checked: get(), onchange: (e: Event) => { set((e.target as HTMLInputElement).checked); again ? rebuild() : redraw(); } }), h('span', null, label));
}
function choose<T extends string>(get: () => T | undefined, set: (v: T) => void, options: [T, string][], again = false) {
  return h('select', { onchange: (e: Event) => { set((e.target as HTMLSelectElement).value as T); again ? rebuild() : redraw(); } },
    options.map(([v, l]) => h('option', { value: v, selected: (get() ?? options[0][0]) === v }, l)));
}

/** 🔘 A button's settings: its label and look, and its job (no event needed). */
export const BUTTON_JOBS: [NonNullable<UiNode['does']>['job'], string][] = [
  ['action', '🎮 holds an action while pressed'], ['nextRoom', '▶ goes to the next room (a ▶ Start or Next button)'], ['gotoRoom', '🚪 goes to a room…'],
  ['camTurn', '🧭 camera: North up ⇄ Node up'], ['zoomIn', '🔍 camera: zoom in'], ['zoomOut', '🔎 camera: zoom out'],
  ['recentre', '🎯 camera: back on what it follows'], ['nextPlayer', '🎮 switch to the next playable node'], ['pause', '⏸ pause / go on'], ['restart', '🔄 restart the game'], ['mute', '🔇 sound off / on'],
];
/** 🔘 A button widened to fit words put on it (a round 🔘 with "▶ START" spilt out of it, found playtesting): never
 *  narrowed (a size set by hand stays), its corners kept round as a pill. A {variable} label is measured as typed. */
function fitLabel(n: UiNode) {
  const label = (n.text ?? '').trim();
  if (!label || [...label].length <= 2) return;
  const c = document.createElement('canvas').getContext('2d');
  if (!c) return;
  c.font = `bold ${n.size ?? 28}px system-ui, sans-serif`;
  const want = Math.ceil(c.measureText(label).width + (n.size ?? 28) * 1.1);
  if (want > n.w) {
    if ((n.round ?? 0) * 2 >= n.w - 1) n.round = Math.round(n.h / 2);
    n.w = want;
  }
}
function buttonSettings(n: UiNode): HTMLElement {
  const d = (n.does ??= { job: 'action', name: '' });
  const actions = (state.project.settings.actions ?? []).map((a) => a.name);
  return h('div', null,
    h('div', { class: 'section-title small' }, '🔘 Button'),
    field('Label (an emoji, words, or {variable})', txt(() => n.text, (v) => { n.text = v; fitLabel(n); }, '🔥')),
    h('div', { class: 'row2' }, field('Label size', num(n, 'size')), field('Label colour', colour(() => n.colour, (v) => { n.colour = v; }))),
    h('div', { class: 'row2' }, field('Colour', colour(() => n.fill, (v) => { n.fill = v; }, '#3d5a80')), field('Roundness', num(n, 'round'))),
    field('Or a picture (its name)', txt(() => n.image, (v) => { n.image = v || undefined; }, 'Button')),
    glowDrop(n),
    field('🔘 What it does', choose(() => d.job, (v) => { d.job = v; }, BUTTON_JOBS, true)),
    d.job === 'action' && field('Action', h('select', { onchange: (e: Event) => { d.name = (e.target as HTMLSelectElement).value; redraw(); } },
      h('option', { value: '' }, actions.length ? '(pick an action)' : '(none yet: Game tab › 🎮 Actions)'), [...new Set([...actions, ...(d.name ? [d.name] : [])])].map((a) => h('option', { value: a, selected: a === d.name }, a)))),
    d.job === 'gotoRoom' && field('Room', h('select', { onchange: (e: Event) => { d.name = (e.target as HTMLSelectElement).value; redraw(); } },
      h('option', { value: '' }, '(pick a room)'), (state.project.rooms ?? []).map((r) => h('option', { value: r.name, selected: r.name === d.name }, `🚪 ${r.name}`)))),
    h('p', { class: 'hint tiny' }, 'It does its job by itself: no event needed. Its 👆 events below still ring too, for anything more.'),
  );
}

/** 🕹 A joystick's settings: which stick, fixed or floating, what up on it means, and its 🎛 assignments (up to 8). */
const STICK_PARTS: [StickBind['part'], string][] = [
  ['x', '← → (left -1 … right 1)'], ['y', '↓ ↑ (down -1 … up 1)'], ['push', '◎ how far it’s pushed (0 … 1)'],
  ['up', '⬆️ pushed up'], ['down', '⬇️ pushed down'], ['left', '⬅️ pushed left'], ['right', '➡️ pushed right'],
  ['upLeft', '↖️ up-left'], ['upRight', '↗️ up-right'], ['downLeft', '↙️ down-left'], ['downRight', '↘️ down-right'],
];
function stickSettings(n: UiNode): HTMLElement {
  const st = (n.stick ??= { name: 'left' });
  const binds = (st.binds ??= []);
  const actions = (state.project.settings.actions ?? []).map((a) => a.name);
  const bindRow = (bd: StickBind, i: number) => h('div', { class: 'stick-bind' },
    h('div', { class: 'stick-bind-top' },
      h('b', null, `${i + 1}.`),
      choose(() => bd.part, (v) => { bd.part = v; }, STICK_PARTS, true),
      h('button', { class: 'icon-btn', 'aria-label': 'Remove', onclick: () => { binds.splice(i, 1); rebuild(); } }, '🗑')),
    h('div', { class: 'stick-bind-top' },
      choose(() => bd.to, (v) => { bd.to = v; }, [['var', '🌐 sets a game variable'], ['pvar', '🎮 sets the player’s variable'], ['action', '🎮 holds an action']], true),
      bd.to === 'action'
        ? h('select', { onchange: (e: Event) => { bd.name = (e.target as HTMLSelectElement).value; redraw(); } },
          h('option', { value: '' }, '(pick an action)'), [...new Set([...actions, ...(bd.name ? [bd.name] : [])])].map((a) => h('option', { value: a, selected: a === bd.name }, a)))
        : txt(() => bd.name, (v) => { bd.name = v.trim().replace(/^global\./, '').replace(/[^\w]/g, '_'); }, 'cableSpeed')),
    bd.to !== 'action' && field('Times (its value × this)', h('input', { type: 'number', inputmode: 'decimal', step: 0.1, value: bd.scale ?? 1, onchange: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); if (isNaN(v) || v === 1) delete bd.scale; else bd.scale = v; redraw(); } })),
  );
  return h('div', null,
    h('div', { class: 'section-title small' }, '🕹 Joystick'),
    field('Which stick', choose(() => (st.name === 'right' ? 'right' : st.name && st.name !== 'left' ? 'own' : 'left'), (v) => { st.name = v === 'own' ? (st.name && st.name !== 'left' && st.name !== 'right' ? st.name : 'Stick2') : v; }, [['left', 'Left (game.joy; arrow keys / WASD too)'], ['right', 'Right (game.joy2; I J K L too)'], ['own', 'A name of its own…']], true)),
    st.name && st.name !== 'left' && st.name !== 'right' && field('Its name (code: game.stick(\'name\'))', txt(() => st.name, (v) => { st.name = v.trim() || 'Stick2'; }, 'Aim')),
    field('Kind', choose(() => st.mode ?? 'fixed', (v) => { st.mode = v; }, [['fixed', '📍 Fixed: always there'], ['floating', '👆 Floating: where the thumb lands']], true)),
    field('Shows', choose(() => st.show ?? 'always', (v) => { st.show = v; }, [['always', 'always on the screen'], ['touch', 'only while touched']])),
    st.mode === 'floating' && h('p', { class: 'hint tiny' }, '👆 Its box is where a thumb can start it: make it big (half the screen).'),
    st.mode === 'floating' && field('Stick size (across)', h('input', { type: 'number', inputmode: 'numeric', value: st.size ?? 110, onchange: (e: Event) => { st.size = Math.max(30, Number((e.target as HTMLInputElement).value) || 110); redraw(); } })),
    field('🧭 Up on the stick means', choose(() => st.up ?? 'screen', (v) => { st.up = v; }, [['screen', '📱 up the screen (turns with a Node-up camera)'], ['room', '🗺 the room’s north (whatever the camera does)'], ['node', '🔺 the node’s front (left / right its own)']])),
    h('p', { class: 'hint tiny' }, '🔺 Node’s front: moving, up is ahead; 🕹 Face the stick on a turret riding a tank aims from the tank’s front; on its own, left / right turn it. 🛡 Tank drive (auto) gives tank controls. A block can still say otherwise.'),
    h('div', { class: 'row2' },
      field('Dead middle %', h('input', { type: 'number', inputmode: 'numeric', value: Math.round((st.dead ?? 0.15) * 100), onchange: (e: Event) => { st.dead = Math.max(0, Math.min(90, Number((e.target as HTMLInputElement).value) || 0)) / 100; redraw(); } })),
      field('Base colour', colour(() => n.fill, (v) => { n.fill = v; }))),
    h('div', { class: 'row2' },
      field('Knob colour', colour(() => n.colour, (v) => { n.colour = v; })),
      h('div', null)),
    check('↩️ Springs back to the middle when let go (off: stays, like a throttle)', () => st.back !== false, (v) => { if (v) delete st.back; else st.back = false; }),
    h('div', { class: 'section-title small' }, `🎛 What it does by itself (${binds.length} of 8)`),
    h('p', { class: 'hint tiny' }, 'Each line: a part of the stick sets a variable or holds an action, every frame (a 🏗️ crane: ↓ ↑ → cableSpeed, ← → → boom; ⬆️ pushed up → an action that spawns). Blocks and code can read the stick too.'),
    binds.map(bindRow),
    binds.length < 8 && h('button', { class: 'btn small', onclick: () => { binds.push({ part: binds.some((b) => b.part === 'x') ? 'y' : 'x', to: 'var', name: '' }); rebuild(); } }, '＋ Assignment'),
  );
}

/** The list of pieces, children under their parents: tap to select; ↑ ↓ to change their order. */
function pieceList(list: UiNode[], owner: string, title: string) {
  const kids = (id: string | undefined) => list.filter((n) => (n.parent ?? '') === (id ?? '') || (id === undefined && n.parent && !list.some((x) => x.id === n.parent)));
  const rows: HTMLElement[] = [];
  const walk = (parent: string | undefined, depth: number) => {
    for (const n of list.filter((x) => (parent === undefined ? !x.parent || !list.some((y) => y.id === x.parent) : x.parent === parent))) {
      const on = state.uiSel?.owner === owner && state.uiSel.id === n.id;
      const i = list.indexOf(n);
      rows.push(h('div', { class: 'ui-row' + (on ? ' active' : '') },
        h('button', { class: 'ui-pick', style: { paddingLeft: `${6 + depth * 14}px` }, onclick: () => { state.uiSel = { owner, id: n.id }; if (owner !== 'room') state.selectedObjectId = owner; changed('selection'); } },
          `${KIND_ICON[n.kind]} ${n.name}`, h('span', { class: 'ui-where' }, `${SPACE_ICON[n.space ?? 'screen']}${n.layer ? ` L${n.layer}` : ''}${n.hidden ? ' 🙈' : ''}`)),
        h('button', { class: 'icon-btn', 'aria-label': 'Earlier (drawn under)', disabled: i === 0, onclick: () => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; rebuild(); } }, '↑'),
        h('button', { class: 'icon-btn', 'aria-label': 'Later (drawn over)', disabled: i === list.length - 1, onclick: () => { [list[i + 1], list[i]] = [list[i], list[i + 1]]; rebuild(); } }, '↓'),
      ));
      if (depth < 12) walk(n.id, depth + 1);
    }
  };
  void kids;
  walk(undefined, 0);
  return h('div', { class: 'card' }, h('div', { class: 'section-title' }, title), rows.length ? rows : h('p', { class: 'hint tiny' }, 'None yet: ＋ in the toolbar.'));
}

/** The UI tool's inspector. */
export function renderUiPanel(body: HTMLElement) {
  const p = state.project, room = editRoom();
  const obj = selectedObject();
  const got = uiSelected(p, room, state.uiSel);
  const parts: (HTMLElement | null)[] = [];
  if (state.uiTpl) { const t = (p.uiTemplates ?? []).find((x) => x.id === state.uiTpl); if (t) parts.push(h('div', { class: 'card tpl-editing' }, h('b', null, `⭐ Editing the template “${t.name}”`), h('p', { class: 'hint tiny' }, 'Every place it’s used changes with it. ＋ adds to it. Its inputs show as ‹name›.'), h('button', { class: 'btn small primary', onclick: () => { state.uiTpl = null; state.uiSel = null; rebuild(); } }, '✓ Done editing'))); }
  parts.push(h('p', { class: 'hint' }, '🖼 UI: ＋ in the toolbar adds to 📌 the screen, 🗺 the room or 🔗 the selected node (on every copy of it). Tap a piece to select it, drag it, pull its corner to resize. A ▭ panel selected: ＋ puts the new piece inside it.'));
  if (got) parts.push(pieceSettings(got.node, got.list, state.uiSel!.owner));
  parts.push(pieceList(room.ui ?? [], 'room', `📌 🗺 ${room.name}'s UI`));
  if (obj) parts.push(pieceList(obj.ui ?? [], obj.id, `🔗 ${obj.name}'s own UI (on every copy)`));
  parts.push(templatesCard());
  mount(body, ...parts);
}

function pieceSettings(n: UiNode, list: UiNode[], owner: string): HTMLElement {
  const space = n.space ?? 'screen';
  // 📱 previewed held the other way: where it goes, its size and layout are its place for that way
  const turned = turnedKey(state.project);
  const t = placeTarget(state.project, n);
  const descends = (x: UiNode, id: string): boolean => { for (let q: UiNode | undefined = x, k = 0; q && k < 30; q = list.find((y) => y.id === q!.parent), k++) if (q.id === id) return true; return false; };
  const bar: NonNullable<UiNode['bar']> = n.kind === 'bar' ? (n.bar ??= {}) : {};
  const sections: (HTMLElement | null | false | undefined | '' | 0)[] = [];
  const p = state.project;
  sections.push(
    h('div', { class: 'section-title' }, `${KIND_ICON[n.kind]} ${n.name}`),
    field('Name', h('input', { value: n.name, onchange: (e: Event) => { n.name = (e.target as HTMLInputElement).value.trim() || n.name; rebuild(); } })),
  );
  // ---- where ----
  if (owner === 'room' && !n.parent) sections.push(field('Where', choose(() => space as 'screen' | 'room', (v) => { n.space = v; if (v === 'screen') n.pin ??= 'tl'; }, [['screen', '📌 pinned to the screen'], ['room', '🗺 at a place in the room']], true)));
  if (turned) sections.push(h('p', { class: 'hint tiny turned-note' }, `📱 Held ${turned}: its place, size and layout here are its own for that way (the other way keeps its own). `,
    (n as any)[turned] ? h('button', { class: 'btn small', onclick: () => { delete (n as any)[turned]; rebuild(); } }, '↺ Same as the other way') : null));
  if (space === 'screen' && !n.parent) sections.push(field('📌 Pinned to', h('div', { class: 'pin-grid' }, ANCHORS.map(([a, label]) => h('button', {
    class: 'pin-btn' + ((t.pin ?? 'tl') === a ? ' active' : ''), title: label, onclick: () => {
      // (pinned to a middle, x / y are how far from it: the 12 px a corner had left it off centre -- found playtesting)
      const was = t.pin ?? 'tl';
      if (a[1] === 'c' && was[1] !== 'c') t.x = 0;
      if (a[0] === 'm' && was[0] !== 'm') t.y = 0;
      t.pin = a; rebuild();
    },
  }, label.split(' ')[0])))));
  sections.push(
    h('p', { class: 'hint tiny' }, n.parent ? 'x / y: from its parent’s top left.' : space === 'screen' ? 'x / y: how far in from the corner it’s pinned to.' : space === 'follow' ? 'x / y: moved from just over the middle of the node (0, 0: centred over its head).' : 'x / y: its place in the room.'),
    h('div', { class: 'row2' }, field('x', num(t, 'x')), field('y', num(t, 'y'))),
    h('div', { class: 'row2' }, field('Width', num(t, 'w')), field('Height', num(t, 'h'))),
    // 📏 its width / height follow the screen (or its parent): blank keeps the number above
    h('div', { class: 'row2' },
      field('📏 Reach right (gap)', stretchNum(t, 'right')),
      field('📏 Reach bottom (gap)', stretchNum(t, 'bottom'))),
    h('p', { class: 'hint tiny' }, n.parent ? '📏 Blank: its own size. A number: it stretches to that far in from its parent’s right / bottom (a parent that lays nothing out).' : '📏 Blank: its own size. A number: it stretches to that far in from the screen’s right / bottom, clear of a phone’s notch and home bar — so a page fits any phone.'),
    field('Inside (parent)', choose(() => n.parent ?? '', (v) => {
      // (it stays where it is on the screen: its x / y become from its new parent's top left)
      if (v) n.parent = v; else delete n.parent;
      n.x = 8; n.y = 8;
    }, [['', '(nothing: on its own)'], ...list.filter((x) => x.id !== n.id && !descends(x, n.id)).map((x) => [x.id, `${KIND_ICON[x.kind]} ${x.name}`] as [string, string])], true)),
    h('div', { class: 'row2' }, field('Layer (higher: over)', num(n, 'layer')), field('Solid %', h('input', { type: 'number', inputmode: 'numeric', value: Math.round((n.alpha ?? 1) * 100), onchange: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); n.alpha = Math.max(0, Math.min(1, (isNaN(v) ? 100 : v) / 100)); if (n.alpha === 1) delete n.alpha; redraw(); } }))),
    check('🙈 Hidden as the game starts (a block or code shows it)', () => !!t.hidden, (v) => { if (v) t.hidden = true; else if (turned) t.hidden = false; else delete n.hidden; }, true),
    field('Show only if (code)', txt(() => n.showIf, (v) => { if (v.trim()) n.showIf = v; else delete n.showIf; }, 'hp < 25')),
    !n.parent && field('🗂 Only on page (a 🗂 tab bar’s page; blank: every page)', txt(() => n.page, (v) => { if (v.trim()) n.page = v.trim(); else delete n.page; }, 'play')),
    h('div', { class: 'row2' },
      field('🔴 Badge while (code)', txt(() => n.badge?.when, (v) => { if (v.trim()) n.badge = { ...(n.badge ?? {}), when: v }; else delete n.badge; }, 'game.anyUpgradeReady')),
      field('Badge', choose(() => n.badge?.kind ?? 'alert', (v) => { if (n.badge) n.badge.kind = v; }, [['alert', '❗ red !'], ['up', '⬆️ green arrow'], ['count', '🔢 a number (its value)']]))),
  );
  // ---- its look ----
  if (n.kind === 'text') sections.push(
    h('div', { class: 'section-title small' }, '🔤 Text'),
    // ({score}, a variable, {Char1.belly}: type { or tap ＋ Value for the game's values -- its label says no "name",
    // which an iPhone took for a contact's name and offered AutoFill)
    field('Text ({…}: a value)', valueTextBox(n.text ?? '', (v) => { n.text = v; redraw(); }, () => textValues(state.project, owner))),
    h('div', { class: 'row2' }, field('Size', num(n, 'size')), field('Colour', colour(() => n.colour, (v) => { n.colour = v; }))),
    field('Font', choose(() => n.font ?? 'system', (v) => { n.font = v; }, [['system', 'System'], ['rounded', 'Rounded'], ['mono', 'Mono'], ['serif', 'Serif'], ['pixel', 'Pixel']])),
    h('div', { class: 'row2' },
      field('Across', choose(() => n.align ?? 'left', (v) => { n.align = v; }, [['left', '⇤ left'], ['center', '↔ middle'], ['right', '⇥ right']])),
      field('Up / down', choose(() => n.valign ?? 'top', (v) => { n.valign = v; }, [['top', '⤒ top'], ['middle', '↕ middle'], ['bottom', '⤓ bottom']]))),
    h('div', { class: 'row2' }, field('Outline', colour(() => n.outline, (v) => { n.outline = v; }, '#000000')), field('Thickness', num(n, 'outlineW'))),
    check('Bold', () => n.bold !== false, (v) => { n.bold = v; }),
    check('Shadow', () => !!n.shadow, (v) => { n.shadow = v; }),
    field('Letters spaced (em: a small title’s 0.28)', h('input', { type: 'number', step: 0.02, value: n.spaced ?? 0, onchange: (e: Event) => { const v = Number((e.target as HTMLInputElement).value) || 0; if (v) n.spaced = v; else delete n.spaced; redraw(); } })),
    check('Wrap onto more lines at its width', () => !!n.wrap, (v) => { n.wrap = v; }),
    h('p', { class: 'hint tiny' }, n.wrap ? '↘ Dragging its corner keeps the text’s size: the words wrap at the new width.' : '↘ Dragging its corner makes the text bigger or smaller with its box.'),
  );
  if (n.kind === 'bar') sections.push(
    h('div', { class: 'section-title small' }, '📊 Bar'),
    h('div', { class: 'row2' }, field('Value (code)', txt(() => n.value, (v) => { n.value = v; }, 'hp')), field('Out of', txt(() => n.max, (v) => { n.max = v; }, 'maxHp'))),
    // 👁 the preview: what it looks like at any amount, before playing (nothing in the game changes)
    field('👁 Preview', h('div', { class: 'ui-preview' },
      h('input', { type: 'range', min: 0, max: 100, step: 1, value: Math.round((n.preview ?? 1) * 100), oninput: (e: Event) => { n.preview = Number((e.target as HTMLInputElement).value) / 100; (e.target as HTMLElement).nextElementSibling!.textContent = `${Math.round(n.preview * 100)}%`; redraw(); } }),
      h('span', null, `${Math.round((n.preview ?? 1) * 100)}%`))),
    h('p', { class: 'hint tiny' }, '👁 Preview is only for designing: the game shows the real value.'),
    field('Style', choose(() => (bar.kind ?? 'pill') as string, (v) => { bar.kind = v; if ((v === 'ring' || v === 'half') && n.h < n.w / 3) { n.h = n.kind === 'bar' && v === 'half' ? n.w / 2 : n.w; } }, [['bar', '▬ bar'], ['pill', '💊 pill'], ['ring', '⭕ ring'], ['half', '🌈 half ring'], ['segments', '❤️ pieces'], ['icon', '🧪 fills up (emoji / picture)'], ['shape', '🧩 fills up (shape)']], true)),
    h('div', { class: 'row2' }, field('Colour', colour(() => bar.colour, (v) => { bar.colour = v; }, '#3ecf5a')), field('Back', colour(() => bar.back, (v) => { bar.back = v; }, '#1b1d22'))),
    h('div', { class: 'row2' },
      field('Low below %', h('input', { type: 'number', value: Math.round((bar.lowAt ?? 0) * 100), onchange: (e: Event) => { bar.lowAt = (Number((e.target as HTMLInputElement).value) || 0) / 100; redraw(); } })),
      field('Low colour', colour(() => bar.lowColour, (v) => { bar.lowColour = v; }, '#e24b4a'))),
    h('div', { class: 'row2' }, field('Border', h('input', { type: 'number', value: bar.borderW ?? 0, onchange: (e: Event) => { bar.borderW = Number((e.target as HTMLInputElement).value) || 0; redraw(); } })), field('Border colour', colour(() => bar.border, (v) => { bar.border = v; }))),
    check('📉 Lag trail after a hit', () => bar.trail !== false, (v) => { bar.trail = v; }),
    field('Number on it', choose(() => (bar.label ?? 'none') as string, (v) => { bar.label = v; }, [['none', 'none'], ['value', '72'], ['of', '72/100'], ['pct', '72%']])),
    field('Fills toward', choose(() => (bar.dir ?? '') as string, (v) => { bar.dir = v || undefined; }, [['', '(its usual)'], ['right', '→ right'], ['left', '← left'], ['up', '↑ up'], ['down', '↓ down']])),
    (bar.kind === 'ring' || bar.kind === 'half') && h('div', { class: 'row2' },
      field('Gap at the bottom °', h('input', { type: 'number', value: bar.gap ?? 70, onchange: (e: Event) => { bar.gap = Number((e.target as HTMLInputElement).value) || 0; redraw(); } })),
      field('Goes round', choose(() => (bar.ccw ? 'ccw' : 'cw'), (v) => { bar.ccw = v === 'ccw'; }, [['cw', '↻ clockwise'], ['ccw', '↺ anticlockwise']]))),
    bar.kind === 'segments' && field('How many pieces', h('input', { type: 'number', value: bar.segments ?? 5, onchange: (e: Event) => { bar.segments = Number((e.target as HTMLInputElement).value) || 5; redraw(); } })),
    (bar.kind === 'segments' || bar.kind === 'icon' || bar.kind === 'shape') && field(bar.kind === 'shape' ? '🧩 Shape (name or XX/X.)' : 'Emoji or picture', txt(() => bar.icon, (v) => { bar.icon = v; }, bar.kind === 'shape' ? 'L' : '❤️')),
  );
  if (n.kind === 'panel') sections.push(
    h('div', { class: 'section-title small' }, '▭ Panel'),
    h('div', { class: 'row2' }, field('Colour', colour(() => n.fill, (v) => { n.fill = v; }, '#14161c')), field('Roundness', num(n, 'round'))),
    h('div', { class: 'row2' }, field('Border', num(n, 'borderW')), field('Border colour', colour(() => n.border, (v) => { n.border = v; }))),
    field('Or a picture (its name)', txt(() => n.image, (v) => { n.image = v || undefined; }, 'Frame')),
    field('Picture: corners kept (9-slice px)', num(n, 'slice')),
    glowDrop(n),
  );
  if (n.kind === 'image') sections.push(
    h('div', { class: 'section-title small' }, '🖼 Picture'),
    field('A picture’s name, or an emoji', txt(() => n.image, (v) => { n.image = v; }, '⭐')),
  );
  if (n.kind === 'slider' || n.kind === 'check' || n.kind === 'dropdown') sections.push(
    h('div', { class: 'section-title small' }, `${KIND_ICON[n.kind]} ${n.kind === 'slider' ? 'Slider' : n.kind === 'check' ? 'Checkbox' : 'Dropdown'}`),
    field('Variable it sets (this copy’s, or the game’s)', txt(() => n.varName, (v) => { n.varName = v.trim(); }, n.kind === 'slider' ? 'volume' : n.kind === 'check' ? 'sound' : 'level')),
    n.kind === 'slider' && h('div', { class: 'row2' }, field('From', txt(() => n.min, (v) => { n.min = v; }, '0')), field('To', txt(() => n.max, (v) => { n.max = v; }, '100'))),
    n.kind === 'slider' && field('Step', num(n, 'step', 0.1)),
    n.kind === 'dropdown' && field('Choices (commas; or =code for a list)', txt(() => n.options, (v) => { n.options = v; }, 'Easy, Normal, Hard')),
    n.kind === 'check' && field('Label', txt(() => n.text, (v) => { n.text = v; }, 'Sound on')),
    n.kind !== 'slider' && h('div', { class: 'row2' }, field('Text size', num(n, 'size')), field('Colour', colour(() => n.colour, (v) => { n.colour = v; }, '#4fc3f7'))),
    n.kind === 'slider' && field('Colour', colour(() => n.colour, (v) => { n.colour = v; }, '#4fc3f7')),
    h('p', { class: 'hint tiny' }, `As it plays, a tap sets the variable, and “🎚 When UI “${n.name}” changes” rings.`),
  );
  if (n.kind === 'stick') sections.push(stickSettings(n));
  if (n.kind === 'tabs') sections.push(tabsSettings(n));
  if (n.kind === 'tree') sections.push(
    h('div', { class: 'section-title small' }, '🌳 Upgrade tree'),
    h('p', { class: 'hint tiny' }, 'It draws the game’s upgrades (Game tab › 🌳 Upgrade tree) in their tiers, each bought, ready, too dear or locked. A tap picks one: its variable is set and “🎚 When UI changes” rings (game.uiItem: the upgrade). Put it in a 📜 scroll box for a tall tree.'),
    field('Variable it sets (the upgrade picked)', txt(() => n.varName, (v) => { n.varName = v.trim(); }, 'picked')),
    field('Only these tiers (commas; blank: all)', txt(() => (n.tiers ?? []).join(', '), (v) => { const t = v.split(',').map((x) => Math.round(Number(x))).filter((x) => x > 0); if (t.length) n.tiers = t; else delete n.tiers; }, '1, 2')),
    field('Padding', num(n, 'pad')),
  );
  if (n.kind === 'button') sections.push(buttonSettings(n));
  if (n.kind === 'scroll') sections.push(
    h('div', { class: 'section-title small' }, '📜 Scroll box'),
    h('p', { class: 'hint tiny' }, 'What’s inside it scrolls up and down (drag), and shows only inside it.'),
    h('div', { class: 'row2' }, field('Colour (blank: none)', colour(() => n.fill, (v) => { n.fill = v; }, '#14161c')), field('Roundness', num(n, 'round'))),
  );
  if (n.kind === 'use') {
    const tpls = p.uiTemplates ?? [];
    const tpl = tpls.find((t) => t.id === n.template);
    sections.push(
      h('div', { class: 'section-title small' }, '⭐ Template'),
      field('Template', choose(() => n.template ?? '', (v) => { n.template = v; const t = tpls.find((x) => x.id === v); if (t) { n.w = t.w; n.h = t.h; } }, [['', '(pick)'], ...tpls.map((t) => [t.id, t.name] as [string, string])], true)),
      ...(tpl ? tpl.inputs.map((inp) => field(`${inp} =`, txt(() => n.inputs?.[inp], (v) => { (n.inputs ??= {})[inp] = v; }, inp === 'value' ? 'hp' : inp === 'max' ? 'maxHp' : ''))) : []),
      tpl && h('button', { class: 'btn small', onclick: () => { state.uiTpl = tpl.id; state.uiSel = null; rebuild(); } }, '✏️ Edit the template (changes every place)'),
    );
  }
  // ---- ▦ laying out what's inside it, 🔁 repeating it for a list ----
  if (CONTAINER.has(n.kind)) sections.push(
    h('div', { class: 'section-title small' }, '▦ What’s inside it'),
    field('Placed', choose(() => n.layout ?? (n.repeat ? 'grid' : 'none'), (v) => { n.layout = v; }, [['none', 'where I put them'], ['row', '→ in a row'], ['column', '↓ in a column'], ['grid', '▦ in a grid']], true)),
    (n.layout && n.layout !== 'none' || n.repeat) && h('div', { class: 'row2' }, field('Gap', num(n, 'gap')), field('Padding', num(n, 'pad'))),
    (n.layout === 'grid' || (n.repeat && !n.layout)) && field('Columns (0: as many as fit)', num(n, 'cols')),
    field('🔁 Repeat for each item of (code: a list, or a number)', txt(() => n.repeat, (v) => { if (v.trim()) n.repeat = v; else delete n.repeat; }, 'bag')),
    n.repeat && h('div', { class: 'row2' }, field('Each item’s width', num(n, 'cellW')), field('Each item’s height', num(n, 'cellH'))),
    n.repeat && h('p', { class: 'hint tiny' }, 'What’s inside it is made once per item: {item} and {index} in its texts and code; game.uiItem in its events.'),
  );
  // ---- 👆 touches and events ----
  const evTypes: [string, string][] = [['uiRelease', '👆 tapped'], ['uiPress', '👇 pressed'], ['uiHold', '✊ held'], ...(n.kind === 'slider' || n.kind === 'check' || n.kind === 'dropdown' || n.kind === 'tabs' || n.kind === 'tree' ? [['uiChange', '🎚 changes'] as [string, string]] : [])];
  sections.push(
    h('div', { class: 'section-title small' }, '👆 Touches'),
    check('Takes every tap on it (a menu over the game)', () => !!n.modal, (v) => { if (v) n.modal = true; else delete n.modal; }),
    check('⏸ The game waits while it shows (pause menu, shop)', () => !!n.pauses, (v) => { if (v) n.pauses = true; else delete n.pauses; }),
    h('div', { class: 'ui-events' }, h('span', { class: 'hint tiny' }, '⚡ Add an event:'), evTypes.map(([t, l]) => h('button', { class: 'btn small', onclick: () => addUiEvent(owner, n, t) }, l))),
  );
  // ---- worked out as it plays ----
  const bind = (n.bind ??= {});
  const bindRow = (key: keyof NonNullable<UiNode['bind']>, label: string, ph: string) => field(label, txt(() => bind[key], (v) => { if (v.trim()) bind[key] = v; else delete bind[key]; if (!Object.keys(bind).length) delete n.bind; }, ph));
  sections.push(
    h('div', { class: 'section-title small' }, '🔗 Worked out as it plays (code; blank: as set above)'),
    bindRow('colour', 'Colour', "hp < 25 ? '#f44' : '#4f4'"),
    bindRow('alpha', 'Solid (0..1)', 'stamina / 100'),
    h('div', { class: 'row2' }, bindRow('w', 'Width', 'maxHp / 2'), bindRow('h', 'Height', '')),
    n.kind !== 'bar' && bindRow(n.kind === 'text' ? 'text' : 'image', n.kind === 'text' ? 'Text' : 'Picture', n.kind === 'text' ? "'Lv ' + level" : "hurt ? 'Ouch' : 'Happy'"),
  );
  if (!Object.keys(bind).length) delete n.bind;
  // ---- copy, delete, the code ----
  const ref = owner === 'room' ? `game.ui(${JSON.stringify(n.name)})` : `game.ui(${JSON.stringify(n.name)}, self)`;
  sections.push(
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn small', onclick: () => {
        const c: UiNode = JSON.parse(JSON.stringify(n)); c.id = uid(); c.name = `${n.name} copy`; c.x += 8; c.y += 8;
        list.splice(list.indexOf(n) + 1, 0, c); state.uiSel = { owner, id: c.id }; rebuild();
      } }, '⧉ Copy'),
      !owner.startsWith('tpl:') && n.kind !== 'use' && h('button', { class: 'btn small', onclick: () => makeTemplate(n, list, owner) }, '⭐ Make a template'),
      h('button', { class: 'btn small danger', onclick: () => {
        // (what's inside it stays: it goes up to its parent)
        for (const k of list) if (k.parent === n.id) { if (n.parent) k.parent = n.parent; else delete k.parent; }
        list.splice(list.indexOf(n), 1); state.uiSel = null;
        tidyUi(editRoom(), state.project.objects);
        rebuild();
      } }, '🗑 Delete')),
    h('p', { class: 'hint tiny' }, `Code: ${ref}.hide() · .show() · .set('colour', '#f00')`),
  );
  return h('div', { class: 'card ui-settings' }, ...sections.filter((x): x is HTMLElement => !!x && typeof x === 'object'));
}

/** ＋ A new piece of UI from the toolbar: on 📌 the screen, 🗺 in the room, or 🔗 on the selected object; inside a ▭ panel that's selected. */
export function addUiPiece(kind: UiNode['kind'], make: (kind: UiNode['kind'], space: NonNullable<UiNode['space']>, id: string, name: string) => UiNode) {
  const p = state.project, room = editRoom();
  const obj = selectedObject();
  const sel = uiSelected(p, room, state.uiSel);
  // (a ▭ panel, ⬚ group or 📜 scroll box selected: inside it; a ⭐ template being edited: into it)
  // (🕹 a joystick: always on the screen, the room's own)
  const stickOnly = kind === 'stick';
  const into = !stickOnly && sel && CONTAINER.has(sel.node.kind) ? sel : null;
  const tpl = !stickOnly && state.uiTpl ? (p.uiTemplates ?? []).find((t) => t.id === state.uiTpl) : undefined;
  const to = stickOnly ? 'screen' : into ? (into.node.space ?? 'screen') : tpl ? 'room' : state.uiAddTo === 'follow' && !obj ? 'screen' : state.uiAddTo;
  const owner = into ? state.uiSel!.owner : tpl ? `tpl:${tpl.id}` : to === 'follow' ? obj!.id : 'room';
  const list = uiListOf(p, room, owner)!;
  const label = { text: 'Text', bar: 'Bar', panel: 'Panel', image: 'Picture', group: 'Group', slider: 'Slider', check: 'Checkbox', dropdown: 'Dropdown', scroll: 'Scroll box', use: 'Template', stick: 'Joystick', button: 'Button', tabs: 'Tab bar', tree: 'Upgrade tree' }[kind];
  let k = 1; while (list.some((x) => x.name === `${label} ${k}`)) k++;
  const n = make(kind, to, uid(), `${label} ${k}`);
  if (into) { n.parent = into.node.id; n.x = 10; n.y = 10; delete n.pin; if (n.w > into.node.w - 20) n.w = Math.max(20, into.node.w - 20); }
  else if (tpl) { n.x = 0; n.y = 0; delete n.pin; }
  else if (to === 'room') { n.x = Math.round(p.settings.width / 2 - n.w / 2); n.y = Math.round(p.settings.height / 2 - n.h / 2); }
  list.push(n);
  state.uiSel = { owner, id: n.id };
  changed('all');
}

/** ⚡ An event for a piece (its name): on its object (🔗), or -- the room's or a template's -- on the selected object
 *  WHEN A COPY OF IT IS IN THIS ROOM (or it goes from room to room), or else a "UI events" object made for it (and
 *  placed in the room). A room's piece's event on a node that isn't in that room never runs: a Start button on a
 *  title screen, its event on the player who is only in the next room (a new user's dead end, found playtesting). */
function addUiEvent(owner: string, n: UiNode, type: string) {
  const p = state.project, room = editRoom();
  const here = (o: ObjectDef | null | undefined) => !!o && (room.scene.some((i) => i.objectId === o.id) || !!o.persistent);
  let obj: ObjectDef | undefined = owner !== 'room' && !owner.startsWith('tpl:') ? p.objects.find((o) => o.id === owner)
    : here(selectedObject()) ? selectedObject() ?? undefined : undefined;
  if (!obj) {
    obj = p.objects.find((o) => o.name === 'UI events');
    if (!obj) {
      obj = { id: uid(), name: 'UI events', sprite: { shape: 'emoji', emoji: '⚡', color: '#ffffff', w: 32, h: 32 }, events: [], visible: false } as unknown as ObjectDef;
      p.objects.push(obj);
    }
    if (!room.scene.some((i) => i.objectId === obj!.id)) room.scene.push({ id: uid(), objectId: obj.id, x: 4, y: 4 } as any);
  }
  if (!obj.events.some((e) => e.type === type && e.param === n.name)) obj.events.push({ type, param: n.name, actions: [] } as any);
  state.selectedObjectId = obj.id;
  setOpen(`${obj.id}:ev:${type}:${n.name}:0`, true);
  state.tool = 'move';
  toast(obj.name === 'UI events' ? `⚡ Added to “UI events”, a hidden node in ${room.name} that runs this room’s UI events: add its blocks` : `⚡ Added to ${obj.name}: add its blocks`, 4500);
  changed('all');
}

/** ⭐ Make a piece (and what's inside it) a template: kept once, and this piece becomes a place that uses it. */
function makeTemplate(n: UiNode, list: UiNode[], owner: string) {
  const p = state.project;
  const name = prompt('⭐ Template name:', n.name)?.trim();
  if (!name) return;
  const inputsText = prompt('Its inputs (what each place hands it), with commas. A bar’s value and max: value, max', n.kind === 'bar' ? 'value, max' : '') ?? '';
  const inputs = inputsText.split(',').map((x) => x.trim()).filter((x) => /^[A-Za-z_$][\w$]*$/.test(x));
  // the piece and everything inside it, copied into the template (the piece at its top left)
  const inside = (id: string): UiNode[] => list.filter((k) => k.parent === id).flatMap((k) => [k, ...inside(k.id)]);
  const kids = inside(n.id);
  const copy = (x: UiNode): UiNode => JSON.parse(JSON.stringify(x));
  const root = copy(n);
  root.x = 0; root.y = 0; root.space = 'room'; delete root.pin; delete root.parent; delete root.preview;
  // (a bar's value and max become the inputs, if it has inputs by those names)
  if (root.kind === 'bar') { if (inputs.includes('value')) root.value = 'value'; if (inputs.includes('max')) root.max = 'max'; }
  const tpl: UiTemplate = { id: uid(), name, inputs, w: n.w, h: n.h, nodes: [root, ...kids.map(copy).map((k) => ({ ...k, space: 'room' as const }))] };
  (p.uiTemplates ??= []).push(tpl);
  // the piece becomes a place using it: what was inside it goes (it's in the template now)
  for (const k of kids) list.splice(list.indexOf(k), 1);
  const use: UiNode = { id: n.id, name: n.name, kind: 'use', space: n.space, pin: n.pin, x: n.x, y: n.y, w: n.w, h: n.h, parent: n.parent, template: tpl.id, inputs: {} };
  if (n.kind === 'bar') use.inputs = { value: n.value ?? 'hp', max: n.max ?? '100' };
  list.splice(list.indexOf(n), 1, use);
  state.uiSel = { owner, id: use.id };
  toast(`⭐ “${name}” made: place it anywhere with ＋ ⭐`);
  rebuild();
}

/** ⭐ The templates: edit, place one (on the screen, the room, or every copy of the selected object), delete. */
function templatesCard() {
  const p = state.project;
  const tpls = p.uiTemplates ?? [];
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '⭐ UI templates'),
    tpls.length ? tpls.map((t) => h('div', { class: 'ui-row' + (state.uiTpl === t.id ? ' active' : '') },
      h('span', { class: 'ui-pick' }, `⭐ ${t.name}`, h('span', { class: 'ui-where' }, t.inputs.length ? `(${t.inputs.join(', ')})` : '')),
      h('button', { class: 'btn small', title: 'Edit it (every place changes)', onclick: () => { state.uiTpl = state.uiTpl === t.id ? null : t.id; state.uiSel = null; rebuild(); } }, state.uiTpl === t.id ? '✓' : '✏️'),
      h('button', { class: 'btn small', title: 'Place it (where ＋ puts things)', onclick: () => placeTemplate(t) }, '＋'),
      h('button', { class: 'icon-btn', title: 'Delete the template', onclick: () => {
        const used = [...(editRoom().ui ?? []), ...p.objects.flatMap((o) => o.ui ?? [])].some((n) => n.template === t.id);
        if (used && !confirm(`“${t.name}” is placed somewhere: those places will show nothing. Delete it?`)) return;
        p.uiTemplates = tpls.filter((x) => x !== t); if (!p.uiTemplates.length) delete p.uiTemplates;
        if (state.uiTpl === t.id) state.uiTpl = null;
        rebuild();
      } }, '🗑'))) : h('p', { class: 'hint tiny' }, 'Select a piece, then ⭐ Make a template: one health bar, placed on every kind of enemy, each with its own hp and maxHp.'),
  );
}
/** ＋ ⭐ A template placed where ＋ puts things (inputs a bar's: value hp, max maxHp). */
export function placeTemplate(t: UiTemplate) {
  const p = state.project, room = editRoom();
  const obj = selectedObject();
  const to = state.uiAddTo === 'follow' && !obj ? 'screen' : state.uiAddTo;
  const owner = to === 'follow' ? obj!.id : 'room';
  const list = uiListOf(p, room, owner)!;
  let k = 1; while (list.some((x) => x.name === `${t.name} ${k}`)) k++;
  const n: UiNode = { id: uid(), name: `${t.name} ${k}`, kind: 'use', space: to, x: to === 'follow' ? 0 : 12, y: to === 'follow' ? 0 : 12, w: t.w, h: t.h, template: t.id,
    inputs: Object.fromEntries(t.inputs.map((i) => [i, i === 'value' ? 'hp' : i === 'max' ? 'maxHp' : ''])), ...(to === 'screen' ? { pin: 'tl' as const } : {}) };
  if (to === 'room') { n.x = Math.round(p.settings.width / 2 - n.w / 2); n.y = Math.round(p.settings.height / 2 - n.h / 2); }
  list.push(n);
  state.uiSel = { owner, id: n.id };
  state.uiTpl = null;
  rebuild();
}
void sheet;

/** 🎨 A panel's or button's glow (a colour) and its solid shadow under it (px). */
function glowDrop(n: UiNode) {
  return h('div', { class: 'row2' },
    field('✨ Glow (blank: none)', h('span', { class: 'colour-pair' },
      colour(() => n.glow, (v) => { n.glow = v; }, '#5ee8c8'),
      n.glow ? h('button', { class: 'icon-btn', 'aria-label': 'No glow', onclick: () => { delete n.glow; rebuild(); } }, '✕') : null)),
    field('Shadow under it (px)', h('input', { type: 'number', inputmode: 'numeric', value: n.drop ?? 0, onchange: (e: Event) => { const v = Math.max(0, Number((e.target as HTMLInputElement).value) || 0); if (v) n.drop = v; else delete n.drop; redraw(); } })));
}
/** 🗂 A tab bar: its tabs (a name, an icon, the page it opens, a badge's code), the big one, its colour. */
function tabsSettings(n: UiNode): HTMLElement {
  const tabs = (n.tabs ??= []);
  return h('div', null,
    h('div', { class: 'section-title small' }, '🗂 Tab bar'),
    h('p', { class: 'hint tiny' }, 'Each tab opens a PAGE: pieces with “Only on page” show on theirs. Along the bottom while it’s wider than tall, down the side (a rail) while it’s taller -- give it a 📱 sideways place. Code: game.page, game.goPage("shop").'),
    tabs.map((t, i) => h('div', { class: 'tab-row' },
      h('input', { class: 'item-icon', value: t.icon ?? '', placeholder: '🛒', onchange: (e: Event) => { t.icon = (e.target as HTMLInputElement).value.trim() || undefined; redraw(); } }),
      h('input', { value: t.name, placeholder: 'Shop', onchange: (e: Event) => { t.name = (e.target as HTMLInputElement).value; redraw(); } }),
      h('input', { class: 'mono', value: t.page, placeholder: 'page', title: 'The page it opens', onchange: (e: Event) => { t.page = (e.target as HTMLInputElement).value.trim() || t.name.toLowerCase(); redraw(); } }),
      h('input', { class: 'mono', value: t.badge ?? '', placeholder: 'badge while…', title: '🔴 A dot on it while this is true (code)', onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value.trim(); if (v) t.badge = v; else delete t.badge; redraw(); } }),
      h('button', { class: 'icon-btn', 'aria-label': 'Take it out', onclick: () => { tabs.splice(i, 1); if ((n.big ?? -1) >= tabs.length) delete n.big; rebuild(); } }, '🗑'))),
    h('div', { class: 'row-btns' },
      tabs.length < 7 && h('button', { class: 'btn small', onclick: () => { tabs.push({ name: `Tab ${tabs.length + 1}`, icon: '⭐', page: `tab${tabs.length + 1}` }); rebuild(); } }, '＋ Tab')),
    field('The big tab', choose(() => String(n.big ?? -1), (v) => { const k = Number(v); if (k >= 0) n.big = k; else delete n.big; }, [['-1', '(none)'], ...tabs.map((t, i) => [String(i), `${t.icon ?? ''} ${t.name}`] as [string, string])])),
    field('Bar colour', colour(() => n.fill, (v) => { n.fill = v; }, '#0b1222')),
  );
}
