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
import type { UiNode } from '../types';
import { changed, editRoom, selectedObject, state } from './state';
import { field } from './inspector';
import { tidyUi, uiListOf, uiSelected } from './uiEdit';

const KIND_ICON: Record<UiNode['kind'], string> = { text: '🔤', bar: '📊', panel: '▭', image: '🖼' };
const SPACE_ICON = { screen: '📌', room: '🗺', follow: '🔗' } as const;

/** A setting changed: drawn again (the inspector stays, so typing keeps its place). */
const redraw = () => changed('scene');
/** A setting that changes which settings show: the inspector too. */
const rebuild = () => changed('all');

function num(n: UiNode, key: keyof UiNode, step = 1) {
  return h('input', { type: 'number', inputmode: 'decimal', step, value: Number((n as any)[key] ?? 0), onchange: (e: Event) => { (n as any)[key] = Number((e.target as HTMLInputElement).value) || 0; redraw(); } });
}
function txt(get: () => string | undefined, set: (v: string) => void, placeholder = '') {
  return h('input', { value: get() ?? '', placeholder, spellcheck: false, autocapitalize: 'off', oninput: (e: Event) => { set((e.target as HTMLInputElement).value); redraw(); } });
}
function colour(get: () => string | undefined, set: (v: string) => void, dflt = '#ffffff') {
  return h('input', { type: 'color', value: get() || dflt, oninput: (e: Event) => { set((e.target as HTMLInputElement).value); redraw(); } });
}
function check(label: string, get: () => boolean, set: (v: boolean) => void, again = false) {
  return h('label', { class: 'field check' }, h('input', { type: 'checkbox', checked: get(), onchange: (e: Event) => { set((e.target as HTMLInputElement).checked); again ? rebuild() : redraw(); } }), h('span', null, label));
}
function choose<T extends string>(get: () => T | undefined, set: (v: T) => void, options: [T, string][], again = false) {
  return h('select', { onchange: (e: Event) => { set((e.target as HTMLSelectElement).value as T); again ? rebuild() : redraw(); } },
    options.map(([v, l]) => h('option', { value: v, selected: (get() ?? options[0][0]) === v }, l)));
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
  parts.push(h('p', { class: 'hint' }, '🖼 UI: ＋ in the toolbar adds to 📌 the screen, 🗺 the room or 🔗 the selected object (on every copy of it). Tap a piece to select it, drag it, pull its corner to resize. A ▭ panel selected: ＋ puts the new piece inside it.'));
  if (got) parts.push(pieceSettings(got.node, got.list, state.uiSel!.owner));
  parts.push(pieceList(room.ui ?? [], 'room', `📌 🗺 ${room.name}'s UI`));
  if (obj) parts.push(pieceList(obj.ui ?? [], obj.id, `🔗 ${obj.name}'s own UI (on every copy)`));
  mount(body, ...parts);
}

function pieceSettings(n: UiNode, list: UiNode[], owner: string): HTMLElement {
  const space = n.space ?? 'screen';
  const descends = (x: UiNode, id: string): boolean => { for (let q: UiNode | undefined = x, k = 0; q && k < 30; q = list.find((y) => y.id === q!.parent), k++) if (q.id === id) return true; return false; };
  const bar: NonNullable<UiNode['bar']> = n.kind === 'bar' ? (n.bar ??= {}) : {};
  const sections: (HTMLElement | null | false)[] = [];
  sections.push(
    h('div', { class: 'section-title' }, `${KIND_ICON[n.kind]} ${n.name}`),
    field('Name', h('input', { value: n.name, onchange: (e: Event) => { n.name = (e.target as HTMLInputElement).value.trim() || n.name; rebuild(); } })),
  );
  // ---- where ----
  if (owner === 'room' && !n.parent) sections.push(field('Where', choose(() => space as 'screen' | 'room', (v) => { n.space = v; if (v === 'screen') n.pin ??= 'tl'; }, [['screen', '📌 pinned to the screen'], ['room', '🗺 at a place in the room']], true)));
  if (space === 'screen' && !n.parent) sections.push(field('📌 Pinned to', h('div', { class: 'pin-grid' }, ANCHORS.map(([a, label]) => h('button', {
    class: 'pin-btn' + ((n.pin ?? 'tl') === a ? ' active' : ''), title: label, onclick: () => { n.pin = a; rebuild(); },
  }, label.split(' ')[0])))));
  sections.push(
    h('p', { class: 'hint tiny' }, n.parent ? 'x / y: from its parent’s top left.' : space === 'screen' ? 'x / y: how far in from the corner it’s pinned to.' : space === 'follow' ? 'x / y: moved from just over the middle of the object (0, 0: centred over its head).' : 'x / y: its place in the room.'),
    h('div', { class: 'row2' }, field('x', num(n, 'x')), field('y', num(n, 'y'))),
    h('div', { class: 'row2' }, field('Width', num(n, 'w')), field('Height', num(n, 'h'))),
    field('Inside (parent)', choose(() => n.parent ?? '', (v) => {
      // (it stays where it is on the screen: its x / y become from its new parent's top left)
      if (v) n.parent = v; else delete n.parent;
      n.x = 8; n.y = 8;
    }, [['', '(nothing: on its own)'], ...list.filter((x) => x.id !== n.id && !descends(x, n.id)).map((x) => [x.id, `${KIND_ICON[x.kind]} ${x.name}`] as [string, string])], true)),
    h('div', { class: 'row2' }, field('Layer (higher: over)', num(n, 'layer')), field('Solid %', h('input', { type: 'number', inputmode: 'numeric', value: Math.round((n.alpha ?? 1) * 100), onchange: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); n.alpha = Math.max(0, Math.min(1, (isNaN(v) ? 100 : v) / 100)); if (n.alpha === 1) delete n.alpha; redraw(); } }))),
    check('🙈 Hidden as the game starts (a block or code shows it)', () => !!n.hidden, (v) => { if (v) n.hidden = true; else delete n.hidden; }, true),
    field('Show only if (code)', txt(() => n.showIf, (v) => { if (v.trim()) n.showIf = v; else delete n.showIf; }, 'hp < 25')),
  );
  // ---- its look ----
  if (n.kind === 'text') sections.push(
    h('div', { class: 'section-title small' }, '🔤 Text'),
    field('Text ({name}: a variable)', h('textarea', { rows: 2, value: n.text ?? '', spellcheck: false, oninput: (e: Event) => { n.text = (e.target as HTMLTextAreaElement).value; redraw(); } })),
    h('div', { class: 'row2' }, field('Size', num(n, 'size')), field('Colour', colour(() => n.colour, (v) => { n.colour = v; }))),
    field('Font', choose(() => n.font ?? 'system', (v) => { n.font = v; }, [['system', 'System'], ['rounded', 'Rounded'], ['mono', 'Mono'], ['serif', 'Serif'], ['pixel', 'Pixel']])),
    h('div', { class: 'row2' },
      field('Across', choose(() => n.align ?? 'left', (v) => { n.align = v; }, [['left', '⇤ left'], ['center', '↔ middle'], ['right', '⇥ right']])),
      field('Up / down', choose(() => n.valign ?? 'top', (v) => { n.valign = v; }, [['top', '⤒ top'], ['middle', '↕ middle'], ['bottom', '⤓ bottom']]))),
    h('div', { class: 'row2' }, field('Outline', colour(() => n.outline, (v) => { n.outline = v; }, '#000000')), field('Thickness', num(n, 'outlineW'))),
    check('Bold', () => n.bold !== false, (v) => { n.bold = v; }),
    check('Shadow', () => !!n.shadow, (v) => { n.shadow = v; }),
    check('Wrap onto more lines at its width', () => !!n.wrap, (v) => { n.wrap = v; }),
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
  );
  if (n.kind === 'image') sections.push(
    h('div', { class: 'section-title small' }, '🖼 Picture'),
    field('A picture’s name, or an emoji', txt(() => n.image, (v) => { n.image = v; }, '⭐')),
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
      h('button', { class: 'btn small danger', onclick: () => {
        // (what's inside it stays: it goes up to its parent)
        for (const k of list) if (k.parent === n.id) { if (n.parent) k.parent = n.parent; else delete k.parent; }
        list.splice(list.indexOf(n), 1); state.uiSel = null;
        tidyUi(editRoom(), state.project.objects);
        rebuild();
      } }, '🗑 Delete')),
    h('p', { class: 'hint tiny' }, `Code: ${ref}.hide() · .show() · .set('colour', '#f00')`),
  );
  return h('div', { class: 'card ui-settings' }, ...sections.filter((x): x is HTMLElement => !!x));
}

/** ＋ A new piece of UI from the toolbar: on 📌 the screen, 🗺 in the room, or 🔗 on the selected object; inside a ▭ panel that's selected. */
export function addUiPiece(kind: UiNode['kind'], make: (kind: UiNode['kind'], space: NonNullable<UiNode['space']>, id: string, name: string) => UiNode) {
  const p = state.project, room = editRoom();
  const obj = selectedObject();
  const sel = uiSelected(p, room, state.uiSel);
  const into = sel && sel.node.kind === 'panel' ? sel : null;
  const to = into ? (into.node.space ?? 'screen') : state.uiAddTo === 'follow' && !obj ? 'screen' : state.uiAddTo;
  const owner = into ? state.uiSel!.owner : to === 'follow' ? obj!.id : 'room';
  const list = uiListOf(p, room, owner)!;
  const label = { text: 'Text', bar: 'Bar', panel: 'Panel', image: 'Picture' }[kind];
  let k = 1; while (list.some((x) => x.name === `${label} ${k}`)) k++;
  const n = make(kind, to, uid(), `${label} ${k}`);
  if (into) { n.parent = into.node.id; n.x = 10; n.y = 10; delete n.pin; if (n.w > into.node.w - 20) n.w = Math.max(20, into.node.w - 20); }
  else if (to === 'room') { n.x = Math.round(p.settings.width / 2 - n.w / 2); n.y = Math.round(p.settings.height / 2 - n.h / 2); }
  list.push(n);
  state.uiSel = { owner, id: n.id };
  changed('all');
}
