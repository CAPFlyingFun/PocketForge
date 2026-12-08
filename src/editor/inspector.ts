// editor/inspector.ts
// ------------------------------------------------------------
// The right panel. Three tabs:
//   🧩 Object – how the selected object looks + its events and blocks
//   </> Code  – the real code behind those blocks (and turn blocks into code)
//   ⚙️ Game   – game name, size, background
// ------------------------------------------------------------
import { earn } from '../progress';
import { mechanicsCard } from './mechanicsUi/mechanicsCard';
import { openSaveAsMechanic } from './mechanicsUi/saveSheet';
import { mechanicsHooks } from './mechanicsHooks';
import { sayBox } from './sayBox';
import { checkHere, runOps } from './opsRun';
import { hereNow, readingOps, sayNow } from './sayHere';
import { controlsCard, roomCard } from './roomCard';
import { openSpritePainter } from './spritePainter';
import { gameSections, nodeSections } from './cardNav';
import { anchorFor, PLACE_PINS, type PlacePin } from '../anchor';
import { sizeOf } from './sceneView';
import { fromUnit, LENGTH_UNITS, modeOf, pxPerM, readings, setHeight, setMode, showLength, snapToGround, toUnit, unitOf, type HeightMode } from '../placement';
import { view3dOf } from '../scene3d';
import { groundAt as tileGroundAt, tileDefs } from '../tiles';
import { terrainHeight } from '../terrain';
import { PART_NAMES } from '../partMotion';
import { openSearch, withAutocomplete } from './codeHelp';
import { sentence, openKeyPicker, openActionPicker } from './chips';
import { sayItBar } from './sayItBar';
import { soundPicker, soundsCard } from './soundsPanel';
import { pointChoices, pointsCard } from './pointsEditor';
import { jointCard } from './jointEditor';
import { POINT_OWNER } from '../pointBlocks';
import type { PartName } from '../types';
import type { IdleMotion, Project, Story } from '../types';
import type { Action, CollisionMask, EventDef, Instance, ObjectDef, VarDef } from '../types';
import { artFacesField } from './artFacing';
import { copiesOf, hasOwn, lookOf, ownList, renameOwnVar, resetAllOwn, resetOwn, setOwn, setOwnVar } from '../copies';
import { drawSprite, saveKey } from '../runtime';
import { OUTFITS } from '@ccbs/sarahlab/sarahLabTool';

/** The Character Builder's built-in outfits, hers or his. */
/**
 * The Character Builder's built-in outfits for a body. CCBS LITE wears its PAINTED ones only (painted on her skin: no
 * cloth tee or skirt to simulate, so they put on in a moment and cost nothing a frame).
 */
export function outfitNames(male: boolean, paintedOnly = true): string[] {
  return OUTFITS.filter((o) => o.name !== 'none' && !!o.his === male && (!paintedOnly || isPainted(o))).map((o) => o.name);
}
function isPainted(o: (typeof OUTFITS)[number]): boolean {
  return (o.paint?.length ?? 0) > 0 && !o.procedural && !o.skirt && o.garments.every((g) => g === 'bikini');
}
import { BLOCKS, BLOCK_MAP, NODE_EVENTS, CATEGORY_COLORS, blockDepths, EVENT_TYPES, EVENT_GROUPS, EVENT_WHEN, whenText, EVENT_MAP, blockSummary, defaultArgs, eventTitle, secondsRange, IF_OPENERS, joinsAbove, eventToCode, actionToCode, offMask, sectionEnd, deleteBlock, opensSection, isStructural, blockTag, splitEvent, isCheck, whenTag, type Category } from '../blocks';
import { editorHooks } from '../tutorial/hooks';
import { behavioursCard } from './behavioursCard';
import { behaviourEvents, renameNodeInBehaviours } from '../behaviours';
import { renameNodeInMechanics } from '../mechanics/rename';
import { mechanicEvents } from '../mechanics/uses';
import { clipCount, copyClip, pasteCopies, readClip } from './clipboard';
import { blockHelp } from '../blockHelp';
import { openBlockPicker } from './blockPicker';
import { foldCards, isOpen, setOpen } from './folds';
import { renderUiPanel } from './uiPanel';
import { currenciesCard, itemsCard, recipesCard } from './itemsCards';
import { shellCards } from './shellCards';
import { rulesCard } from './rulesCard';
import { imageFileToAsset } from '../files';
import { uid } from '../sample';
import { STARTER_SHAPES, toShape } from '../shapes';
import { gridCells } from '../grids';
import { h, menu, mount, pickFile, sheet, toast } from '../ui';
import { turnIntoCode } from './codeBackup';
import { changed, editRoom, selectedObject, state } from './state';
import { nodeView } from '../views';
import { viewPick } from './viewPick';
import { allPlaced, roomsOf } from '../rooms';
import { allIds, codeName, isIdName, nameClashes, renameInCode, retagNode } from '../names';

/** Whether an object's parent chain reaches this object id (a parent can't be its own child). */
function descendsFrom(o: ObjectDef, id: string): boolean {
  const seen = new Set<string>();
  for (let p = o.parent; p && !seen.has(p); p = state.project.objects.find((x) => x.id === p)?.parent) { if (p === id) return true; seen.add(p); }
  return false;
}

export function renderInspector(root: HTMLElement) {
  const tabs = h('div', { class: 'tabs' },
    tabBtn('object', '🔷 Node'),
    tabBtn('code', '</> Code'),
    tabBtn('game', '⚙️ Game'),
  );
  const body = h('div', { class: 'inspector-body' });
  const obj = selectedObject();
  // ⚡ a node's events, big (‹ goes back to the room): no tabs over them
  const evView = state.eventsView && state.tab !== 'game' && state.tool !== 'ui';
  root.classList.toggle('ev-view', evView);
  if (evView) renderEventsView(body, obj ?? null);
  else if (state.tab === 'game') renderGameTab(body);
  else if (state.tool === 'ui' && state.tab === 'object') renderUiPanel(body);
  else if (!obj) mount(body, h('p', { class: 'hint' }, 'Pick a copy in the 🚪 Room or a node in 📦 Assets, or tap ＋ to make one.'));
  else if (state.tab === 'code') {
    renderCodeTab(body, obj);
    // (🔷 the Node tab's sub-tabs over its code too: </> Code marked, a tap on another back to its cards)
    nodeSections(body, { code: true, toCode: () => {}, toNode: () => { state.tab = 'object'; changed('inspector'); } });
  } else renderObjectTab(body, obj);
  // (the sub-tabs have </> Code: the 🔷 Node / </> Code tabs over them aren't needed -- ⚙️ Game's stays)
  root.classList.toggle('has-node-sub', !!body.querySelector(':scope > .sub-strip[data-role="node-sub"]'));
  // Drawn again after a change (a number typed, a block moved): kept where it was scrolled to, not thrown back to the
  // top -- as long as it's the same tab of the same object. (Again over the next frames: parts that fill in later,
  // like a live model's settings, make it taller.)
  const view = `${evView ? 'events' : state.tab}:${obj?.id ?? ''}`;
  const was = root.querySelector<HTMLElement>('.inspector-body');
  const keep = was && lastView === view ? was.scrollTop : 0;
  // 📌 the event last touched stays where it was on the screen: a block folding shut above it (a picker's choice, an
  // event's WHEN changed) moved everything under it 75 to 400 px, and the next tap landed in another event (found
  // playtesting). Kept by its place among the events, and where it was from the top of the list.
  const anchor = was && lastView === view && touched && was.contains(touched.el)
    ? { at: [...was.querySelectorAll('.event')].indexOf(touched.el), off: touched.el.getBoundingClientRect().top - was.getBoundingClientRect().top }
    : null;
  if (!root.dataset.touchKept) {
    root.dataset.touchKept = '1';
    root.addEventListener('pointerdown', (e) => { const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('.event'); touched = el ? { el } : null; }, true);
  }
  lastView = view;
  if (evView) mount(root, body); else mount(root, tabs, body);
  const again = anchor && anchor.at >= 0 ? body.querySelectorAll<HTMLElement>('.event')[anchor.at] : undefined;
  if (again) {
    const put = () => { body.scrollTop += again.getBoundingClientRect().top - body.getBoundingClientRect().top - anchor!.off; };
    put();
    touched = { el: again };
    let tries = 0;
    const settle = () => { if (body.isConnected && tries++ < 6) { put(); requestAnimationFrame(settle); } };
    requestAnimationFrame(settle);
  } else if (keep) {
    body.scrollTop = keep;
    let tries = 0;
    const again = () => { if (body.isConnected && body.scrollTop < keep && tries++ < 20) { body.scrollTop = keep; requestAnimationFrame(again); } };
    requestAnimationFrame(again);
  }
}
let lastView = '';

/** 🪟 The Workspace's windows: the SAME cards the inspector shows, drawn for one node into a window's body (no tabs,
 *  no back button; nothing of the room's selection is changed). */
export function renderObjectWindow(root: HTMLElement, obj: ObjectDef) {
  const body = h('div', { class: 'inspector-body ws-insp' });
  renderObjectTab(body, obj);
  mount(root, body);
}
export function renderEventsWindow(root: HTMLElement, obj: ObjectDef) {
  const body = h('div', { class: 'inspector-body ws-insp' });
  renderEventsView(body, obj, true);
  mount(root, body);
}
/** (the event the finger last went down in: kept in its place on the screen when the list is drawn again) */
let touched: { el: HTMLElement } | null = null;

function tabBtn(tab: typeof state.tab, label: string) {
  return h('button', { class: `tab tab-${tab}` + (state.tab === tab ? ' active' : ''), onclick: () => { state.tab = tab; changed('inspector'); } }, label);
}

/** The animation names an object has (a sheet's, or a live model's clips + walk/run/stand). */
function animNamesOf(obj: ObjectDef): string[] {
  if (obj.sprite.shape === 'model') return obj.sprite.model?.anims ?? [];
  return (obj.sprite.sheet?.anims ?? []).map((a) => a.name);
}

/**
 * An object's name -- or several ("Rock, Pebble": ⋯ Several… ticks them): any of them for touching, aiming, the
 * nearest, counting; one of them at random for Create.
 */
export function objectPicker(val: string, set: (v: string) => void, blank = '(pick)'): HTMLSelectElement {
  const names = state.project.objects.map((o) => o.name);
  const several = val.includes(',');
  const sel = h('select', {
    onchange: () => {
      if (sel.value !== '__several') { set(sel.value); return; }
      sel.value = val;
      const chosen = new Set(val.split(',').map((n) => n.trim()).filter(Boolean));
      const boxes = names.map((n) => h('label', { class: 'field check' },
        h('input', { type: 'checkbox', checked: chosen.has(n), onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) chosen.add(n); else chosen.delete(n); } }),
        h('span', null, n)));
      const close = sheet('⋯ Several nodes', h('div', null,
        h('p', { class: 'hint' }, 'Tick each one. Touching, aiming, “the nearest” and counting take any of them; Create makes one of them at random.'),
        boxes,
        h('button', { class: 'btn primary', onclick: () => { const v = names.filter((n) => chosen.has(n)).join(', '); close(); if (v) set(v); } }, 'Use these')));
    },
  },
    h('option', { value: '' }, blank),
    names.map((n) => h('option', { value: n, selected: n === val }, n)),
    several && h('option', { value: val, selected: true }, val),
    h('option', { value: '__several' }, '⋯ Several…'),
  ) as HTMLSelectElement;
  return sel;
}

/**
 * This device's screen, short side and long side, in points (CSS pixels: the game draws at the screen's full
 * sharpness on its own). A big monitor is brought down to 1280 on its long side, so objects aren't tiny.
 */
function deviceSides(): [number, number] {
  let lo = Math.min(window.screen.width, window.screen.height), hi = Math.max(window.screen.width, window.screen.height);
  if (hi > 1280) { lo = lo * 1280 / hi; hi = 1280; }
  return [Math.round(lo), Math.round(hi)];
}

/**
 * 🎮 ACTIONS: named things a player does, each set off by any of its inputs -- keys, an on-screen UI button held, a
 * tap on the screen -- so one game plays on a phone, a keyboard, or both. Events: "When action … starts".
 */
function actionsCard() {
  const st = state.project.settings;
  const acts = (st.actions ??= []);
  const tidy = () => { if (!st.actions?.length) delete st.actions; };
  const uiNames = [...new Set(roomsOf(state.project).flatMap((r) => (r.ui ?? []).flatMap(function names(n: any): string[] { return [n.name, ...(n.children ?? []).flatMap(names)]; })).filter(Boolean))] as string[];
  const chip = (label: string, remove: () => void) => h('button', { class: 'btn small act-input', type: 'button', title: 'Tap to take it off', onclick: () => { remove(); changed('inspector'); } }, label, ' ✕');
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '🎮 Actions'),
    h('p', { class: 'hint tiny' }, 'Things a player does — Fire, Jump, Dash — each set off by any of its inputs: keys, an on-screen button, a tap. Use them with “When action … starts” and “Only continue if action …”: the same game plays on a phone, a keyboard, or both.'),
    acts.map((a, i) => h('div', { class: 'act-row' },
      h('div', { class: 'row-btns' },
        h('input', { class: 'act-name', value: a.name, 'aria-label': 'Action name', onchange: (e: Event) => {
          const was = a.name, now = (e.target as HTMLInputElement).value.trim() || was;
          a.name = now;
          // (its events and blocks follow the new name)
          for (const o of state.project.objects) for (const ev of o.events) { if (ev.type.startsWith('action') && ev.param === was) ev.param = now; for (const b of ev.actions) if (b.args.action === was) b.args.action = now; }
          changed('all');
        } }),
        h('button', { class: 'icon-btn', 'aria-label': 'Delete action', onclick: () => { acts.splice(i, 1); tidy(); changed('inspector'); } }, '🗑')),
      h('div', { class: 'shape-chips' },
        ...(a.keys ?? []).map((k, j) => chip(/^Pad /.test(k) ? `🎮 ${k.slice(4)}` : `⌨ ${k}`, () => a.keys!.splice(j, 1))),
        ...(a.ui ?? []).map((u, j) => chip(`📱 ${u}`, () => a.ui!.splice(j, 1))),
        a.tap ? chip('👆 tap the screen', () => { delete a.tap; }) : null,
        h('button', { class: 'btn small', type: 'button', onclick: () => openKeyPicker('', (k) => { (a.keys ??= []).includes(k) || a.keys!.push(k); changed('inspector'); }) }, '＋ ⌨ key / 🎮 button'),
        uiNames.length ? h('select', { class: 'btn small', 'aria-label': 'Add an on-screen button', onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v && !(a.ui ??= []).includes(v)) a.ui.push(v); changed('inspector'); } },
          h('option', { value: '' }, '＋ 📱 button…'), uiNames.map((n) => h('option', { value: n }, n))) : null,
        !a.tap ? h('button', { class: 'btn small', type: 'button', onclick: () => { a.tap = true; changed('inspector'); } }, '＋ 👆 tap') : null,
      ))),
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn small', onclick: () => { let n = acts.length + 1; while (acts.some((a) => a.name === `Action ${n}`)) n++; acts.push({ name: `Action ${n}`, keys: [] }); changed('inspector'); } }, '＋ Action'),
      !acts.length && h('button', { class: 'btn small', title: 'Fire (Space, Enter, 🎮 X, RT) and Jump (W, Up, Z, 🎮 A): change them as you like', onclick: () => { acts.push({ name: 'Fire', keys: ['Space', 'Enter', 'Pad X', 'Pad RT'] }, { name: 'Jump', keys: ['W', 'Up', 'Z', 'Pad A'] }); changed('inspector'); } }, '＋ Fire & Jump')),
  );
}

/** A shape as a ratio people know: 16 : 9, 4 : 3, 19.5 : 9… (else its two numbers made small). */
function ratioText(w: number, hh: number): string {
  const lo = Math.min(w, hh), hi = Math.max(w, hh), r = hi / lo;
  const known: [number, string][] = [[1, '1 : 1'], [4 / 3, '4 : 3'], [3 / 2, '3 : 2'], [16 / 10, '16 : 10'], [16 / 9, '16 : 9'], [2, '2 : 1'], [19.5 / 9, '19.5 : 9']];
  const k = known.find(([v]) => Math.abs(v - r) < 0.02);
  const t = k ? k[1] : `${(r).toFixed(2)} : 1`;
  return w >= hh ? t : t.split(' : ').reverse().join(' : ');
}

/** A labeled input row. */
export function field(label: string, input: HTMLElement) {
  return h('label', { class: 'field' }, h('span', null, label), input);
}

// ============================================================
// Object tab
// ============================================================
function renderObjectTab(body: HTMLElement, obj: ObjectDef) {
  const s = obj.sprite;
  const project = state.project;
  // 🔹 a copy of it picked in the room, and "This copy" chosen: what that one copy has of its own
  const copy = editRoom().scene.find((i) => i.id === state.selectedInstanceId && i.objectId === obj.id);
  if (copy && state.thisCopyOf === obj.id) { renderCopyTab(body, obj, copy); return; }

  // --- Name + look ---
  const look = h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '🧩 Name & look'),
    field('Name', h('input', {
      'data-tut': 'obj-name',
      value: obj.name,
      onchange: (e: Event) => {
        const old = obj.name;
        const name = (e.target as HTMLInputElement).value.trim() || old;
        obj.name = name;
        renameObjectReferences(old, name);
        renameInCode(state.project, codeName(old), codeName(name));
        renameCopies(obj.id, old, name);
        changed('all');
      },
    })),
    field('Look', h('select', {
      'data-tut': 'obj-look',
      onchange: (e: Event) => { s.shape = (e.target as HTMLSelectElement).value as any; changed('all'); },
    },
      ([...(s.model ? ['model'] : []), ...(s.sheet ? ['sheet'] : []), 'emoji', 'rect', 'circle', 'image', 'none'] as const).map((v) =>
        h('option', { value: v, selected: s.shape === v }, ({ model: '🧍 Live 3D model', sheet: '🧊 3D model sprites', emoji: '😀 Emoji', rect: '⬛ Box', circle: '⚫ Circle', image: '🖼️ Image', none: '👻 None (not drawn: a controller)' } as Record<string, string>)[v]),
      ),
    )),
    s.shape !== 'model' && h('button', { class: 'btn small', onclick: async () => { const m = await import('./liveModelPanel'); m.openModelPicker(obj); } }, '🧍 Use a live 3D model…'),
    s.shape === 'model' && s.model && liveSlot(obj),
    s.shape === 'sheet' && s.sheet && sheetInfo(obj),
    s.shape === 'none' && h('p', { class: 'hint tiny' }, '👻 Nothing is drawn in play: good for a spawner, a score keeper or a game manager. In the room it shows as a dashed box with its name, so you can still find it. (Its minimap setting: not shown.)'),
    s.shape === 'emoji' && field('Emoji', h('input', { 'data-tut': 'obj-emoji', value: s.emoji ?? '', oninput: (e: Event) => { s.emoji = (e.target as HTMLInputElement).value; changed('scene'); } })),
    (s.shape === 'rect' || s.shape === 'circle') && field('Color', h('input', { 'data-tut': 'obj-color', type: 'color', value: s.color, oninput: (e: Event) => { s.color = (e.target as HTMLInputElement).value; changed('scene'); } })),
    s.shape === 'image' && field('Image', h('button', {
      class: 'btn small',
      onclick: async () => {
        const file = await pickFile('image/*');
        if (!file) return;
        const asset = await imageFileToAsset(file, uid());
        project.assets.push(asset);
        earn('asset.imported');
        s.assetId = asset.id;
        changed('all');
      },
    }, s.assetId ? '🖼️ Change image…' : '🖼️ Pick image…')),
    s.shape !== 'model' && s.shape !== 'sheet' && h('button', { class: 'btn small', onclick: () => {
      // 🎨 draw its picture (or edit the one it has) in the sprite painter: it becomes its look
      const was = s.shape === 'image' ? project.assets.find((a) => a.id === s.assetId) : undefined;
      openSpritePainter({ name: was?.name ?? obj.name, dataUrl: was?.dataUrl, w: 32, h: 32, onSave: (url, name) => {
        if (was) { was.dataUrl = url; was.name = name; }
        else { const a = { id: uid(), name, mime: 'image/png', dataUrl: url }; project.assets.push(a); s.assetId = a.id; s.shape = 'image'; }
        changed('all');
      } });
    } }, s.shape === 'image' && s.assetId ? '🎨 Edit its picture' : '🎨 Draw its picture'),
    s.shape !== 'sheet' && s.shape !== 'model' && s.shape !== 'none' && h('div', { 'data-tut': 'obj-facing' },
      // 🧭 which way its picture points: 8 arrows, any degree, or 📐 measured by two taps (artFacing.ts)
      field('Art faces', artFacesField(s, project, () => changed('all')))),
    // 🧭 turned or mirrored to where it goes, by itself (off: nothing turns it -- a car the player steers)
    field('🧭 Faces where it goes', h('select', {
      'data-tut': 'obj-face-move',
      onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value as NonNullable<ObjectDef['faceMove']> | ''; if (v) obj.faceMove = v; else delete obj.faceMove; changed('scene'); },
    },
      ([['', 'Off (nothing turns it)'], ['mirror', '↔ Mirror left / right'], ['turn', '🔄 Turn to point there'], ['upright', '🔄 Turn, staying upright']] as const).map(([v, label]) =>
        h('option', { value: v, selected: (obj.faceMove ?? '') === v }, label)),
    )),
    obj.faceMove && h('p', { class: 'hint tiny' }, 'Every frame, from how it really moved (speed, paths, code, behaviours…), read with its Art faces above. ↔ Mirror: side views and lanes. 🔄 Turn: top-down and paths (staying upright: mirrored rather than upside down when it goes left). Standing still, it keeps the way it faced.'),
    field('Layer', h('input', {
      type: 'number', inputmode: 'numeric', value: obj.layer ?? 0, title: 'Higher numbers are drawn on top',
      onchange: (e: Event) => { const v = Math.round(Number((e.target as HTMLInputElement).value) || 0); if (v) obj.layer = v; else delete obj.layer; changed('scene'); },
    })),
    h('label', { class: 'field check' },
      h('input', { type: 'checkbox', 'data-tut': 'obj-playable', checked: !!obj.playable, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) obj.playable = true; else { delete obj.playable; delete obj.uncontrolled; } changed('all'); } }),
      h('span', null, '🎮 Playable: the player can control it (one at a time; switch with 🎮 Take control)')),
    obj.playable && field('🎮 When not controlled', h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v === 'idle') obj.uncontrolled = 'idle'; else delete obj.uncontrolled; changed('scene'); } },
      h('option', { value: 'events', selected: obj.uncontrolled !== 'idle' }, 'runs its events, no player input (AI)'),
      h('option', { value: 'idle', selected: obj.uncontrolled === 'idle' }, 'stands idle'))),
    h('label', { class: 'field check' },
      h('input', { type: 'checkbox', 'data-tut': 'obj-prefix', checked: !!obj.playerPrefix, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) obj.playerPrefix = true; else delete obj.playerPrefix; retagNode(state.project, obj.id); changed('all'); } }),
      h('span', null, `🏷️ IDs start with Player_ (Player_${codeName(obj.name)}1) — a name only`)),
    h('label', { class: 'field check' },
      h('input', { type: 'checkbox', checked: !!obj.persistent, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) obj.persistent = true; else delete obj.persistent; changed('scene'); } }),
      h('span', null, '🔁 Keeps going between rooms (persistent)')),
    field('🗺 On the minimap', h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value as 'icon' | 'dot' | 'hide'; if (v === 'icon') delete obj.minimap; else obj.minimap = v; changed('scene'); } },
      ([['icon', 'its picture'], ['dot', 'a dot'], ['hide', 'not shown']] as const).map(([v, l]) => h('option', { value: v, selected: (obj.minimap ?? (obj.sprite.shape === 'none' ? 'hide' : 'icon')) === v }, l)))),
    h('label', { class: 'field check' },
      h('input', { type: 'checkbox', checked: !!obj.gui, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) obj.gui = true; else delete obj.gui; changed('scene'); } }),
      h('span', null, '📌 Stays on the screen (a button, a panel): placed where it is on the screen; the camera doesn’t move it')),
    h('label', { class: 'field check' },
      h('input', { type: 'checkbox', checked: !!obj.solidTiles, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) obj.solidTiles = true; else delete obj.solidTiles; changed('scene'); } }),
      h('span', null, '🧱 Stops at solid tiles (walls, floors — with gravity it lands and can jump: "Only continue if standing on a solid tile")')),
    field('🧩 Parent', h('select', {
      title: 'It does all of its parent’s events too, and counts as its parent (touching, game.all, game.count)',
      onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v) obj.parent = v; else delete obj.parent; changed('all'); },
    }, h('option', { value: '' }, '(none)'),
      // (not itself, nor one whose parent chain leads back to it)
      state.project.objects.filter((o) => o.id !== obj.id && !descendsFrom(o, obj.id)).map((o) => h('option', { value: o.id, selected: obj.parent === o.id }, o.name)))),
    h('div', { class: 'row2' },
      field('Width', h('input', { 'data-tut': 'obj-w', type: 'number', inputmode: 'numeric', value: s.w, onchange: (e: Event) => { s.w = Math.max(1, Number((e.target as HTMLInputElement).value) || 1); changed('scene'); } })),
      field('Height', h('input', { 'data-tut': 'obj-h', type: 'number', inputmode: 'numeric', value: s.h, onchange: (e: Event) => { s.h = Math.max(1, Number((e.target as HTMLInputElement).value) || 1); changed('scene'); } })),
    ),
  );

  // --- Events ---
  const events = eventsOf(obj);
  const clip = readClip();

  mount(body,
    copySwitch(obj, copy),
    ownSummary(obj),
    // (v2.4: 🏷️ this copy's ID and 📌 where it goes are this copy's alone -- under 🔹 This copy, not 🔷 Every …, so the
    // switch at the top always says what a change reaches)
    look,
    varsCard('📦 Variables', `Each ${obj.name} starts with these (its own: just its name, or self.name). 💾 = saved on this device. Others reach them as ${codeName(obj.name)}.name (every ${obj.name}), nearest(${codeName(obj.name)}).name, or by a copy's 🏷️ ID.`, () => (obj.vars ??= []), () => { if (!obj.vars?.length) delete obj.vars; },
      // (🔹 copies with their own value for it keep it under its new name)
      (from, to) => renameOwnVar(copiesOf(roomsOf(state.project), obj.id), from, to), obj.id),
    clashNote(obj.name),
    gridCard(obj),
    pointsCard(obj, { changed: () => changed('inspector'), field }),
    jointCard(obj, { changed: () => changed('inspector') }),
    collisionCard(obj),
    nodeControlsCard(obj),
    behavioursCard(obj, { changed, field }),
    mechanicsCard(obj, mechanicsHooks()),
    h('div', { class: 'section-title events-title' }, 'Events',
      h('span', { class: 'fold-all' },
        obj.events.length > 1 && [
          h('button', { class: 'btn small', onclick: () => { foldEvery(obj, false); changed('inspector'); } }, 'Fold all'),
          h('button', { class: 'btn small', onclick: () => { foldEvery(obj, true); changed('inspector'); } }, 'Open all')],
        // ⤢ the events big: WHEN · IF beside DO, found by a word
        h('button', { class: 'btn small ev-big', title: 'See them big: WHEN · IF beside DO', onclick: () => editorHooks.showEvents() }, '⤢ Big'))),
    h('div', { class: 'ev-list' }, events.length ? events : h('p', { class: 'hint' }, 'No events yet. Events say WHEN blocks run.')),
    h('div', { class: 'add-row' },
      h('button', { class: 'btn add-event', 'data-tut': 'add-event', onclick: () => openEventPicker(obj) }, '＋ Add event'),
      clip?.kind === 'events' && h('button', { class: 'btn paste-btn', title: `Paste what you copied from ${clip.from}`, onclick: () => { addEvents(obj, pasteCopies(clip.items)); changed('inspector'); toast(`Pasted ${clipCount(clip)}`); } }, `📋 Paste ${clipCount(clip)}`)),
    // (🔷 held upright, on a sub-tab but ☰ All: its events are 🧩 Events' -- one tap there)
    h('button', { class: 'btn small node-ev-link', type: 'button', onclick: () => editorHooks.showEvents() }, `🧩 Its events (${obj.events.length}) ›`),
  );
  // ▸ the cards fold (kept on this device): Name & look starts open, and a card in use (variables, a grid)
  foldCards(body, obj.id, (t) => t.includes('Name & look') || t.includes('ID') || t.includes('Controls') || t.includes('Behaviours') || (t.includes('Mechanics') && !!obj.mechanics?.length) || (t.includes('Variables') && !!obj.vars?.length) || (t.includes('Grid') && !!obj.grid) || (t.includes('Pivot & points') && (!!obj.sprite.points?.length || !!obj.sprite.pivot)) || (t.includes('Joint') && !!obj.behaviours?.some((u) => u.id === 'joint')));
  // 🗂 its sub-tabs (🎨 Look · 🕹 Move · 🎯 Shape · 📊 Stats · </> Code · ☰ All): its cards a sub-tab at a time
  nodeSections(body, { code: false, toCode: () => { state.tab = 'code'; changed('inspector'); }, toNode: () => {} });
  // (🔹 / 🔷 stays first, over the sub-tabs)
  const sw = body.querySelector(':scope > .copy-switch');
  if (sw) body.prepend(sw);
}

/**
 * 🎮 A node's controls (🔷 Node › 🕹 Move): is it the player's, what moves it, and the 🎮 control kits -- the same
 * 🎮 Playable as in 🧩 Name & look, a second way to it (Joshua, 2026-12-01: "allow a few ways to access the same
 * information").
 */
function nodeControlsCard(obj: ObjectDef): HTMLElement {
  // (the blocks that move it by the player's sticks and keys, by their short names: "🛡 Tank drive", "🚗 Steer")
  const moves = [...new Set(obj.events.flatMap((e) => e.actions).filter((a) => CONTROL_BLOCKS.has(a.block))
    .map((a) => (BLOCK_MAP[a.block]?.label ?? a.block).split(/\s*\{|\s+with the |\s*:/)[0].trim()))];
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '🎮 Controls'),
    h('label', { class: 'field check' },
      h('input', { type: 'checkbox', checked: !!obj.playable, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) obj.playable = true; else { delete obj.playable; delete obj.uncontrolled; } changed('all'); } }),
      h('span', null, '🎮 Playable: the player controls it')),
    h('p', { class: 'hint tiny' }, moves.length ? `Moved by: ${moves.join(', ')} (its 🧩 Events)` : 'Nothing in its events moves it by the player’s sticks or keys yet.'),
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn small primary', type: 'button', onclick: () => { void import('./controlKits').then((m) => m.openControlKits()); } }, '🎮 Add controls for…'),
      h('button', { class: 'btn small', type: 'button', title: 'The game’s actions, keys and on-screen buttons', onclick: () => {
        try { localStorage.setItem('pocketforge-game-section', '🕹 Controls'); } catch { /* fine */ }
        state.tab = 'game'; editorHooks.showTab('game'); changed('inspector');
      } }, '⚙️ Game’s controls')),
  );
}
/** (blocks that move a node by the player's sticks and keys) */
const CONTROL_BLOCKS = new Set(['joystick', 'joySpeed', 'walkJoystick', 'thrustJoystick', 'faceJoystick', 'steerJoystick', 'tankDrive']);

/** 🎮 Player control: which nodes are playable, and who the player controls as the game starts. */
function controlCard(): HTMLElement {
  const p = state.project;
  const playable = p.objects.filter((o) => o.playable);
  const ids = roomsOf(p).flatMap((r) => r.scene).filter((i) => i.name && playable.some((o) => o.id === i.objectId)).map((i) => i.name!);
  const cur = p.settings.startControl ?? '';
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '🎮 Player control'),
    h('p', { class: 'hint tiny' }, 'Tick 🎮 Playable on a node (🧩 Name & look) and the player can control it — one copy at a time. The one controlled gets the joysticks, keys, actions and a controller; the camera can follow it (📐 Size & camera › 🎮 the one the player controls), and UI shows it as {player.hp}. Switch with the 🎮 blocks, or in code: game.takeControl(Player_Ship1), game.controlStep(1), self.isControlled, player.hp.'),
    playable.length
      ? h('p', { class: 'hint tiny' }, `Playable: ${playable.map((o) => `${o.sprite.emoji ?? ''} ${o.name}`).join(', ')}`)
      : h('p', { class: 'hint tiny warn' }, 'No node is playable yet: then every node hears the player, as before.'),
    playable.length > 0 && field('Controls first', h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v) p.settings.startControl = v; else delete p.settings.startControl; changed('scene'); } },
      h('option', { value: '', selected: !cur }, 'the first playable copy placed'),
      ...playable.map((o) => h('option', { value: o.name, selected: cur === o.name }, `a ${o.name}`)),
      ...ids.map((id) => h('option', { value: id, selected: cur === id }, `🏷️ ${id}`)))),
  );
}

/**
 * 📌 Where the selected copy goes: x / y in the room (type a % too: 50% is the middle), or pinned to a corner, an
 * edge or the middle so it keeps its place when the screen's size or shape changes.
 */
function placeCard(obj: ObjectDef): HTMLElement | null {
  const room = editRoom(), p = state.project;
  const inst = room.scene.find((i) => i.id === state.selectedInstanceId && i.objectId === obj.id);
  if (!inst) return null;
  const W = Math.max(p.settings.width, room.width ?? 0), H = Math.max(p.settings.height, room.height ?? 0);
  const { w, h: hh } = sizeOf(inst, obj);
  const pinTo = (pin: PlacePin | '') => { if (!pin) delete inst.at; else inst.at = anchorFor(pin, inst.x, inst.y, w, hh, W, H); changed('all'); };
  /** (a number, or a % of the room: its middle there) */
  const setXY = (axis: 'x' | 'y', text: string) => {
    const t = text.trim(), pct = t.endsWith('%'), n = Number(t.replace('%', ''));
    if (!isFinite(n)) return;
    if (pct) {
      const at = inst.at?.pin === 'pct' ? inst.at : anchorFor('pct', inst.x, inst.y, w, hh, W, H);
      at[axis] = n; inst.at = at;
    } else if (inst.at) { inst.at = { ...inst.at, [axis]: n }; }
    else inst[axis] = qtr(n);
    changed('all');
  };
  const pin = inst.at?.pin ?? '';
  const val = (axis: 'x' | 'y') => (inst.at ? `${inst.at[axis]}${inst.at.pin === 'pct' ? '%' : ''}` : String(qtr(inst[axis])));
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '📌 Where this copy goes'),
    h('p', { class: 'hint tiny' }, inst.at
      ? (inst.at.pin === 'pct' ? `Its middle at ${inst.at.x}% across, ${inst.at.y}% down the room: it moves with the screen's size and shape.` : `Pinned: x / y in from the ${PLACE_PINS.find(([k]) => k === pin)?.[1].replace(/^\S+\s/, '')}. It keeps that place on any screen.`)
      : 'At x / y in the room. Type a % (50%) to keep it there on any screen, or pin it below.'),
    h('div', { class: 'row2' },
      field(inst.at && inst.at.pin !== 'pct' ? 'x (in from its pin)' : 'x', h('input', { value: val('x'), inputmode: 'decimal', onchange: (e: Event) => setXY('x', (e.target as HTMLInputElement).value) })),
      field(inst.at && inst.at.pin !== 'pct' ? 'y (in from its pin)' : 'y', h('input', { value: val('y'), inputmode: 'decimal', onchange: (e: Event) => setXY('y', (e.target as HTMLInputElement).value) }))),
    h('div', { class: 'place-pins' },
      h('div', { class: 'pin-grid' }, PLACE_PINS.map(([k, label]) => h('button', { class: 'pin-btn' + (pin === k ? ' active' : ''), title: `Pin to the ${label}`, onclick: () => pinTo(pin === k ? '' : k) }, label.split(' ')[0]))),
      h('div', { class: 'place-side' },
        h('button', { class: 'btn small' + (pin === 'pct' ? ' active' : ''), onclick: () => pinTo(pin === 'pct' ? '' : 'pct') }, '% of the room'),
        h('button', { class: 'btn small' + (!pin ? ' active' : ''), onclick: () => pinTo('') }, 'Not pinned'),
        h('button', { class: 'btn small', title: 'Right in the middle (pinned there)', onclick: () => { inst.at = { pin: 'mc', x: 0, y: 0 }; changed('all'); } }, '🎯 Middle'))),
  );
}


/** 🎛️ Move · Rotate · Resize · Snap to Ground: the beginner buttons for the selected copy. The step (and snapping it to a
 *  grid, and typing exact x / y / height) sit in Advanced Placement; nothing here is new data: x / y, own.angle, sx / sy, height. */
let nudgeStep = 10;
/** What a typed number is kept as: exactly what was typed (to a thousandth, so 0.1 + 0.2 never shows 0.30000000000000004).
 *  Only the arrow BUTTONS have a floor: their step is never under a quarter unless a number is typed (Joshua, 2026-12-08). */
const qtr = (n: number) => Math.round(n * 1000) / 1000;
function moveCard(obj: ObjectDef): HTMLElement | null {
  const room = editRoom(), p = state.project;
  const inst = room.scene.find((i) => i.id === state.selectedInstanceId && i.objectId === obj.id);
  if (!inst) return null;
  const is3d = !!room.view3d?.on;
  const pinned = !!inst.at;
  const { w, h: hh } = sizeOf(inst, obj);
  const ground = () => { const gx = inst.x + w / 2, gy = inst.y + hh / 2; return Math.max(terrainHeight(room.terrain, gx, gy), tileGroundAt(room.tiles, tileDefs(p.tiles), gx, gy, view3dOf(room).wall)); };
  const move = (dx: number, dy: number) => { inst.x = qtr(inst.x + dx); inst.y = qtr(inst.y + dy); changed('all'); };
  const lift = (d: number) => { const r = readings(inst, ground()); setHeight(inst, r.agl + d); changed('all'); };
  const turn = (d: number) => { inst.own = { ...inst.own, angle: (((inst.own?.angle ?? 0) + d) % 360 + 360) % 360 }; changed('all'); };
  const size = (f: number) => { inst.sx = Math.max(0.05, Math.round((inst.sx ?? 1) * f * 100) / 100); inst.sy = Math.max(0.05, Math.round((inst.sy ?? 1) * f * 100) / 100); changed('all'); };
  const btn = (label: string, title: string, act: () => void, role: string) => h('button', { class: 'btn small', title, 'data-role': role, disabled: pinned && /^move/.test(role), onclick: act }, label);
  const S = nudgeStep;
  return h('div', { class: 'card', 'data-role': 'move-card' },
    h('div', { class: 'section-title' }, '🎛️ Move · Rotate · Resize'),
    pinned ? h('p', { class: 'hint tiny' }, 'This copy is pinned to the screen: unpin it below to move it with the arrows.') : null,
    h('div', { class: 'row2' },
      btn('◀', `Left ${S}`, () => move(-S, 0), 'move-left'), btn('▲', `Up ${S}`, () => move(0, -S), 'move-up'),
      btn('▼', `Down ${S}`, () => move(0, S), 'move-down'), btn('▶', `Right ${S}`, () => move(S, 0), 'move-right')),
    h('div', { class: 'row2' },
      btn('⟲ 15°', 'Turn left', () => turn(15), 'rotate-left'), btn('⟳ 15°', 'Turn right', () => turn(-15), 'rotate-right'),
      btn('➖ Smaller', 'Make it smaller', () => size(1 / 1.1), 'resize-down'), btn('➕ Bigger', 'Make it bigger', () => size(1.1), 'resize-up')),
    is3d ? h('div', { class: 'row2' },
      btn('⬆ Up', `Up ${S}`, () => lift(S), 'move-z-up'), btn('⬇ Down', `Down ${S}`, () => lift(-S), 'move-z-down'),
      h('button', { class: 'btn small', 'data-role': 'move-snap-ground', onclick: () => { snapToGround(inst); changed('all'); toast('⤓ On the ground', 1000); } }, '⤓ Snap to Ground')) : null,
    h('details', { class: 'adv-place', 'data-role': 'move-advanced' },
      h('summary', null, 'Advanced Placement'),
      field('Step for the arrows (world units; 0.25 and up, or type any number)', h('input', { type: 'number', inputmode: 'decimal', min: 0.001, step: 'any', value: String(S), 'data-role': 'nudge-step',
        onchange: (e: Event) => { const n = Number((e.target as HTMLInputElement).value); if (n > 0) { nudgeStep = qtr(n); changed('inspector'); } } })),
      h('button', { class: 'btn small', 'data-role': 'snap-to-grid', onclick: () => { inst.x = qtr(Math.round(inst.x / S) * S); inst.y = qtr(Math.round(inst.y / S) * S); changed('all'); toast('🧲 On the grid', 1000); } }, '🧲 Snap position to the step'),
      h('p', { class: 'hint tiny' }, 'Exact x / y are in 📌 Where this copy goes' + (is3d ? ', and exact height in 📏 Height.' : '.'))));
}

/** 📏 Height & Placement (3D rooms only): beginner first, precision in a fold. Heights are kept in world units; the unit is
 *  only how they are shown and typed (changing it never resizes the world). placement.ts */
function heightCard(obj: ObjectDef): HTMLElement | null {
  const room = editRoom(), p = state.project;
  if (!room.view3d?.on) return null;
  const inst = room.scene.find((i) => i.id === state.selectedInstanceId && i.objectId === obj.id);
  if (!inst) return null;
  const { w, h: hh } = sizeOf(inst, obj);
  const gx = inst.x + w / 2, gy = inst.y + hh / 2;
  const ground = Math.max(terrainHeight(room.terrain, gx, gy), tileGroundAt(room.tiles, tileDefs(p.tiles), gx, gy, view3dOf(room).wall));
  const perM = pxPerM(p.settings), unit = unitOf(p.settings), mode = modeOf(inst), r = readings(inst, ground);
  const MODES: [HeightMode, string, string][] = [
    ['touch', '⤓ Touching', 'Rests on the surface under it (the default).'],
    ['agl', '↕ Above ground', 'A set height above the surface under it: moves with the ground.'],
    ['msl', '🌐 Altitude', 'A set height above the world\'s zero: stays at that altitude if the ground changes.'],
  ];
  const typed = mode === 'msl' ? r.msl : r.agl;
  return h('div', { class: 'card', 'data-role': 'height-card' },
    h('div', { class: 'section-title' }, '📏 Height'),
    h('p', { class: 'hint tiny' }, MODES.find((m) => m[0] === mode)![2]),
    h('div', { class: 'row2' }, MODES.map(([k, label, tip]) => h('button', {
      class: 'btn small' + (mode === k ? ' active' : ''), title: tip, 'data-height-mode': k,
      onclick: () => { setMode(inst, k, ground); changed('all'); },
    }, label))),
    h('div', { class: 'row2' },
      mode === 'touch' ? null : field(mode === 'msl' ? `Altitude (${unit})` : `Above ground (${unit})`, h('input', {
        value: String(Math.round(toUnit(typed, unit, perM) * 1000) / 1000), inputmode: 'decimal', 'data-role': 'height-input',
        onchange: (e: Event) => {
          const n = Number((e.target as HTMLInputElement).value);
          if (!Number.isFinite(n)) return;
          const world = fromUnit(n, unit, perM);
          if (mode === 'msl') inst.height = { mode: 'msl', v: world }; else setHeight(inst, world);
          changed('all');
        } })),
      h('button', { class: 'btn small', 'data-role': 'snap-ground', title: 'Put it back on the surface under it', onclick: () => { snapToGround(inst); changed('all'); toast('⤓ On the ground', 1000); } }, '⤓ Snap to Ground')),
    h('details', { class: 'adv-place', 'data-role': 'advanced-placement' },
      h('summary', null, 'Advanced Placement'),
      h('p', { class: 'hint tiny' }, `Ground here: ${showLength(ground, unit, perM)} · above ground: ${showLength(r.agl, unit, perM)} · altitude: ${showLength(r.msl, unit, perM)}`),
      field('Show lengths in', h('select', { 'data-role': 'unit', onchange: (e: Event) => { p.settings.unit = (e.target as HTMLSelectElement).value as typeof unit; changed('all'); } },
        LENGTH_UNITS.map((u) => h('option', { value: u, selected: u === unit }, u)))),
      field('World units in one metre', h('input', { type: 'number', inputmode: 'decimal', min: 1, value: String(perM), 'data-role': 'px-per-m',
        onchange: (e: Event) => { const n = Number((e.target as HTMLInputElement).value); if (n > 0) { p.settings.pxPerM = n; changed('all'); } } })),
      h('p', { class: 'hint tiny' }, 'Changing the unit only changes how heights are shown and typed. It never resizes the world.')));
}

/** 🏷️ The selected copy's ID (Ship1): code reaches that one copy by it. Renaming it changes the code that uses it. */
function idCard(obj: ObjectDef): HTMLElement | null {
  const inst = editRoom().scene.find((i) => i.id === state.selectedInstanceId && i.objectId === obj.id);
  if (!inst) return null;
  const msg = h('p', { class: 'hint tiny' }, `In code: ${inst.name}.x, ${inst.name}.hp… — just this copy. ${codeName(obj.name)}.hp is every ${obj.name}.`);
  const box = h('input', {
    class: 'mono', value: inst.name ?? '', spellcheck: false, autocapitalize: 'off', autocorrect: 'off', 'aria-label': 'ID',
    onchange: (e: Event) => {
      const input = e.target as HTMLInputElement;
      const want = input.value.trim().replace(/[^\w$]+/g, '_');
      const was = inst.name ?? '';
      if (want === was) return;
      const taken = allIds(state.project);
      taken.delete(was);
      const nodes = new Set(state.project.objects.map((o) => codeName(o.name)));
      if (!isIdName(want)) { msg.textContent = '⚠️ Letters, numbers and _ only, not starting with a number (Player_Ship1).'; input.value = was; return; }
      if (taken.has(want) || nodes.has(want)) { msg.textContent = `⚠️ ${want} is already taken${nodes.has(want) ? ' (a node’s name)' : ''}.`; input.value = was; return; }
      inst.name = want;
      renameInCode(state.project, was, want);
      toast(`🏷️ ${was} is now ${want} (and in your code)`, 1600);
      changed('all');
    },
  });
  return h('div', { class: 'card id-card' }, h('div', { class: 'section-title' }, '🏷️ This copy’s ID'), box, msg);
}
/** ⚠️ This node's own variables that hide a 🌐 global of the same name. */
function clashNote(node: string): HTMLElement | null {
  const c = nameClashes(state.project).filter((x) => x.node === node);
  if (!c.length) return null;
  return h('p', { class: 'hint warn clash-note' }, ...c.map((x) => `⚠️ ${node} has its own ${x.name}, and there's a 🌐 global ${x.name}: in ${node}'s code, ${x.name} means its own. Write global.${x.name} for the shared one (or use one of them only). `));
}

// ============================================================
// 🔹 This copy / 🔷 Every copy (copies.ts)
// ============================================================

/** 🔹 / 🔷 Where the Node tab's changes go while one of its copies is picked in the room: to that copy, or to the
 *  node (every copy that hasn't its own). */
function copySwitch(obj: ObjectDef, copy: Instance | undefined): HTMLElement | null {
  if (!copy) return null;
  const mine = state.thisCopyOf === obj.id;
  const n = copiesOf(roomsOf(state.project), obj.id).length;
  const set = (on: boolean) => { state.thisCopyOf = on ? obj.id : null; changed('inspector'); };
  return h('div', { class: 'copy-switch', role: 'tablist', 'aria-label': 'Change this copy or every copy' },
    h('button', { class: 'copy-opt' + (mine ? ' on' : ''), role: 'tab', 'aria-selected': String(mine), 'data-tut': 'this-copy', onclick: () => set(true) },
      h('b', null, '🔹 This copy'), h('small', null, copy.name ?? obj.name)),
    h('button', { class: 'copy-opt' + (mine ? '' : ' on'), role: 'tab', 'aria-selected': String(!mine), 'data-tut': 'every-copy', onclick: () => set(false) },
      h('b', null, `🔷 Every ${obj.name}`), h('small', null, n === 1 ? '1 copy' : `${n} copies`)));
}

/** 🔹 The copies of it with settings of their own (a change to the node leaves those alone): each one a tap away. */
function ownSummary(obj: ObjectDef): HTMLElement | null {
  const rooms = roomsOf(state.project);
  const mine = rooms.flatMap((r) => r.scene.filter((c) => c.objectId === obj.id && hasOwn(c, obj)).map((c) => ({ c, r })));
  if (!mine.length) return null;
  const pick = (c: Instance, roomId: string) => { state.roomId = roomId; state.selectedInstanceId = c.id; state.thisCopyOf = obj.id; changed('all'); };
  return h('div', { class: 'own-summary' },
    h('p', { class: 'hint tiny' }, `🔹 ${mine.length === 1 ? '1 copy has' : `${mine.length} copies have`} settings of ${mine.length === 1 ? 'its' : 'their'} own: a change here doesn't change those. Tap one to see it.`),
    h('div', { class: 'own-chips' }, mine.slice(0, 12).map(({ c, r }) => h('button', { class: 'chip own-chip', title: `${c.name}: its own ${ownList(c, obj).join(', ')}`, onclick: () => pick(c, r.id) },
      h('b', null, c.name ?? obj.name), ` ${ownList(c, obj).join(', ')}`)),
      mine.length > 12 ? h('span', { class: 'hint tiny' }, `+${mine.length - 12} more`) : null,
      h('button', { class: 'btn small', onclick: () => {
        if (!confirm(`Give every ${obj.name} back all of its settings? (${mine.length === 1 ? 'The copy keeps' : `The ${mine.length} copies keep`} their places and IDs.)`)) return;
        mine.forEach(({ c }) => resetAllOwn(c)); changed('all'); toast(`↺ Every ${obj.name} is its node's again`);
      } }, '↺ All back to the node')));
}

/** A value typed for one of a node's variables, as the variable's own kind: a list, true / false, a number, or text. */
function parseLike(text: string, like: VarDef['value']): VarDef['value'] {
  const t = text.trim();
  if (Array.isArray(like)) return listFromText(t);
  if (t === 'true' || t === 'false') return t === 'true';
  return t !== '' && !isNaN(Number(t)) ? Number(t) : t;
}

/** What a node's variable starts at, in words (for a copy's box that hasn't its own). */
function varText(v: VarDef): string {
  if (Array.isArray(v.value)) return v.value.join(', ');
  if (v.random) return `🎲 ${v.random.min}–${v.random.max}`;
  if (v.pct) return `📈 ${v.pct.min}%…${v.pct.max}% of ${v.pct.of} ${v.pct.name}`;
  if (v.formula) return `ƒ ${v.formula.text}`;
  return String(v.value);
}

/** One of a copy's settings: its label (● when it's the copy's own), the box, and ↺ to give it back to the node. */
function ownRow(label: string, own: boolean, input: HTMLElement, reset: () => void, extra?: HTMLElement | null) {
  return h('div', { class: 'field own-row' + (own ? ' is-own' : '') },
    h('span', null, label, own ? h('b', { class: 'own-dot', title: 'This copy’s own' }, ' ● its own') : null),
    h('div', { class: 'own-input' }, input, extra ?? null,
      own ? h('button', { class: 'icon-btn own-reset', title: 'Back to the node’s', 'aria-label': `${label}: back to the node’s`, onclick: () => { reset(); changed('all'); } }, '↺') : null));
}

/**
 * 🔹 THIS COPY: what one copy has of its own -- its look (colour or emoji), size, turn, mirror, layer, starting
 * hidden, and its own starting values for the node's variables. A box left as the node's shows the node's in grey.
 */
function renderCopyTab(body: HTMLElement, obj: ObjectDef, copy: Instance) {
  const s = obj.sprite, own = copy.own ?? {}, look = lookOf(copy, obj);
  const { w, h: hh } = { w: Math.round(s.w * (copy.sx ?? 1)), h: Math.round(s.h * (copy.sy ?? 1)) };
  // (as it's typed: the room redraws, the panel stays, so the keyboard stays up; done: the panel too)
  const typing = () => changed('scene'), done = () => changed('all');
  const size = (axis: 'sx' | 'sy', text: string) => {
    const px = Number(text), base = axis === 'sx' ? s.w : s.h;
    if (!isFinite(px) || px <= 0) return;
    const k = Math.round((px / base) * 1000) / 1000;
    if (k === 1) delete copy[axis]; else copy[axis] = k;
    done();
  };
  const turnTo = (deg: number) => { const d = ((Math.round(deg) % 360) + 360) % 360; setOwn(copy, 'angle', d ? d : undefined); done(); };
  const lookCard = h('div', { class: 'card own-card' },
    h('div', { class: 'section-title' }, `🔹 ${copy.name ?? obj.name}: its own`),
    h('p', { class: 'hint tiny' }, `Its own settings, over ${obj.name}'s. One you leave is ${obj.name}'s, so a change to ${obj.name} reaches it; ↺ gives one back.`),
    s.shape === 'emoji' && ownRow('Emoji', own.emoji !== undefined,
      h('input', { value: own.emoji ?? '', placeholder: s.emoji ?? '', 'aria-label': 'This copy’s emoji', oninput: (e: Event) => { setOwn(copy, 'emoji', (e.target as HTMLInputElement).value || undefined); typing(); }, onchange: done }),
      () => resetOwn(copy, 'emoji')),
    (s.shape === 'rect' || s.shape === 'circle') && ownRow('Colour', own.color !== undefined,
      h('input', { type: 'color', value: look.color, 'aria-label': 'This copy’s colour', oninput: (e: Event) => { setOwn(copy, 'color', (e.target as HTMLInputElement).value); typing(); }, onchange: done }),
      () => resetOwn(copy, 'color')),
    s.shape !== 'emoji' && s.shape !== 'rect' && s.shape !== 'circle' && h('p', { class: 'hint tiny' }, `Its picture is every ${obj.name}'s (🔷 Every ${obj.name} › Look).`),
    // 🎥 a live 3D model: the camera angle it's seen from, over its node's (views.ts)
    s.shape === 'model' && s.model && (() => {
      const before = nodeView(state.project, editRoom(), s.model);
      return ownRow('🎥 Camera angle', own.view !== undefined,
        viewPick(own.view, { ...before, name: `${obj.name}’s` }, (v) => { setOwn(copy, 'view', v); done(); }, 'copy-view'),
        () => resetOwn(copy, 'view'));
    })(),
    ownRow('Size (width × height)', (copy.sx ?? 1) !== 1 || (copy.sy ?? 1) !== 1,
      h('div', { class: 'row2 own-size' },
        h('input', { type: 'number', inputmode: 'numeric', value: w, 'aria-label': 'Width', placeholder: String(s.w), onchange: (e: Event) => size('sx', (e.target as HTMLInputElement).value) }),
        h('input', { type: 'number', inputmode: 'numeric', value: hh, 'aria-label': 'Height', placeholder: String(s.h), onchange: (e: Event) => size('sy', (e.target as HTMLInputElement).value) })),
      () => resetOwn(copy, 'size')),
    ownRow('Turned (degrees; 90 is a quarter turn left)', own.angle !== undefined,
      h('input', { type: 'number', inputmode: 'numeric', value: own.angle ?? 0, 'aria-label': 'Turned, in degrees', onchange: (e: Event) => turnTo(Number((e.target as HTMLInputElement).value) || 0) }),
      () => resetOwn(copy, 'angle'),
      h('span', { class: 'own-turns' }, [90, 180, 270].map((d) => h('button', { class: 'chip' + ((own.angle ?? 0) === d ? ' on' : ''), onclick: () => turnTo((own.angle ?? 0) === d ? 0 : d) }, `${d}°`)))),
    ownRow('Layer (higher is drawn on top)', own.layer !== undefined,
      h('input', { type: 'number', inputmode: 'numeric', value: own.layer ?? '', placeholder: String(obj.layer ?? 0), 'aria-label': 'This copy’s layer', onchange: (e: Event) => { const t = (e.target as HTMLInputElement).value.trim(); setOwn(copy, 'layer', t === '' ? undefined : Math.round(Number(t) || 0)); done(); } }),
      () => resetOwn(copy, 'layer')),
    h('label', { class: 'field check' + (own.flipX ? ' is-own' : '') },
      h('input', { type: 'checkbox', checked: !!own.flipX, onchange: (e: Event) => { setOwn(copy, 'flipX', (e.target as HTMLInputElement).checked || undefined); done(); } }),
      h('span', null, '↔ Mirrored left to right', own.flipX ? h('b', { class: 'own-dot' }, ' ● its own') : null)),
    h('label', { class: 'field check' + (own.hidden ? ' is-own' : '') },
      h('input', { type: 'checkbox', checked: !!own.hidden, onchange: (e: Event) => { setOwn(copy, 'hidden', (e.target as HTMLInputElement).checked || undefined); done(); } }),
      h('span', null, '👻 Starts hidden (show it with code: self.visible = true)', own.hidden ? h('b', { class: 'own-dot' }, ' ● its own') : null)),
  );
  const vars = obj.vars ?? [];
  const varsBox = h('div', { class: 'card own-card' },
    h('div', { class: 'section-title' }, `📦 ${copy.name ?? obj.name}'s variables`),
    vars.length
      ? h('p', { class: 'hint tiny' }, `Its own starting values. Grey: ${obj.name}'s (a change to ${obj.name} reaches it).`)
      : h('p', { class: 'hint tiny' }, `${obj.name} has no variables yet: add them in 🔷 Every ${obj.name} › 📦 Variables, then give this copy its own values here.`),
    vars.map((v) => {
      const mineV = own.vars && v.name in own.vars ? own.vars[v.name] : undefined;
      const has = mineV !== undefined;
      return ownRow(v.name, has,
        h('input', { class: 'mono', value: has ? (Array.isArray(mineV) ? mineV.join(', ') : String(mineV)) : '', placeholder: varText(v), 'aria-label': `${v.name} for this copy`, spellcheck: false, autocapitalize: 'off', autocorrect: 'off',
          onchange: (e: Event) => { const t = (e.target as HTMLInputElement).value; setOwnVar(copy, v.name, t.trim() === '' ? undefined : parseLike(t, v.value)); done(); } }),
        () => resetOwn(copy, { variable: v.name }));
    }));
  const anyOwn = hasOwn(copy, obj);
  // (its own settings first: they're why "This copy" was picked; then its ID and its place)
  mount(body,
    copySwitch(obj, copy),
    lookCard,
    varsBox,
    idCard(obj),
    moveCard(obj),
    placeCard(obj),
    heightCard(obj),
    h('div', { class: 'own-foot' },
      anyOwn ? h('button', { class: 'btn small', onclick: () => { resetAllOwn(copy); changed('all'); toast(`↺ ${copy.name ?? 'It'} is ${obj.name}'s again`); } }, `↺ All of it back to ${obj.name}`) : null,
      h('p', { class: 'hint tiny' }, `🔷 Its events, its picture and its other settings are every ${obj.name}'s: tap 🔷 Every ${obj.name} to change those.`)),
  );
  foldCards(body, `${obj.id}:copy`, () => true);
}

/** Fold all / Open all: every event, and every group (🗂) they're in. */
function foldEvery(obj: ObjectDef, open: boolean) {
  obj.events.forEach((ev, i) => setOpen(eventKey(obj, ev, i), open));
  for (const g of groupNames(obj)) setOpen(`${obj.id}:grp:${g}`, open);
}

/** 📍 An event and its 🗂 group opened up, so the 🐞 Output's "Go to error" lands on its blocks (drawn as `[data-evi]`). */
export function unfoldEvent(obj: ObjectDef, ei: number) {
  const ev = obj.events[ei];
  if (!ev) return;
  setOpen(eventKey(obj, ev, ei), true);
  if (ev.group) setOpen(`${obj.id}:grp:${ev.group}`, true);
  // (one Custom code block in it -- where most errors are -- its code opened too)
  const code = ev.actions.flatMap((a, ai) => (a.block === 'code' ? [ai] : []));
  if (code.length === 1) state.openBlocks.add(`${obj.id}:${ei}:${code[0]}`);
}

/** An event's fold key: its object, its kind and setting, and which of that kind it is. */
function eventKey(obj: ObjectDef, ev: EventDef, ei: number) {
  const nth = obj.events.slice(0, ei).filter((e) => e.type === ev.type && (e.param ?? '') === (ev.param ?? '')).length;
  return `${obj.id}:ev:${ev.type}:${ev.param ?? ''}:${nth}`;
}

/** 🎲 Ask for a min and a max: hands back irandom(min, max) (whole numbers) or random(min, max). */
function askRandom(current: string, done: (code: string) => void) {
  const m = /(i?random)\(\s*([^,]+)\s*,\s*([^)]+)\)/.exec(current);
  const min = h('input', { type: 'number', inputmode: 'decimal', value: m ? m[2] : 1 });
  const max = h('input', { type: 'number', inputmode: 'decimal', value: m ? m[3] : 6 });
  const whole = h('input', { type: 'checkbox', checked: !m || m[1] === 'irandom' });
  const close = sheet('🎲 Random number', h('div', null,
    h('div', { class: 'row2' }, field('Min', min), field('Max', max)),
    h('label', { class: 'field check' }, whole, h('span', null, 'Whole numbers only (1, 2, 3…)')),
    h('p', { class: 'hint tiny' }, 'A new random number each time the block runs.'),
    h('button', { class: 'btn', onclick: () => { done(`${(whole as HTMLInputElement).checked ? 'irandom' : 'random'}(${Number((min as HTMLInputElement).value) || 0}, ${Number((max as HTMLInputElement).value) || 0})`); close(); } }, 'Use it'),
  ));
}

/**
 * VARIABLES with starting values (like GameMaker's Variable Definitions): a name, a value (a number, text, or
 * true/false), or 🎲 a random number between a min and a max, rolled for each copy as it's made.
 */
/** A list's items from text: a comma between, numbers as numbers, true/false as themselves. */
function listFromText(t: string): (number | string | boolean)[] {
  return t.split(',').map((x) => x.trim()).filter((x) => x !== '').map((x) => (x === 'true' || x === 'false' ? x === 'true' : !isNaN(Number(x)) ? Number(x) : x));
}

/** 🎲 Random tables: each a name and entries with weights (and the chance each comes up). */
function tablesCard() {
  const p = state.project;
  const tables = (p.tables ??= []);
  const tidy = () => { if (!p.tables?.length) delete p.tables; };
  const out = h('div', { class: 'hint tiny table-try' });
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '🎲 Random tables'),
    h('p', { class: 'hint tiny' }, 'Named lists to pick from, each entry with a weight: weight 3 comes up three times as often as weight 1 (rarity is just a small weight). Blocks: 🎲 Pick from…, Pick and add to a list, Make what it picks. Code: pickFrom("Summon").'),
    tables.map((t, ti) => {
      const total = t.rows.reduce((s, r) => s + Math.max(0, r.weight), 0) || 1;
      return h('div', { class: 'rtable' },
        h('div', { class: 'var-row' },
          h('input', { class: 'var-name', value: t.name, placeholder: 'table name', onchange: (e: Event) => { const was = t.name; t.name = (e.target as HTMLInputElement).value.trim() || was; renameTableUses(was, t.name); changed('inspector'); } }),
          h('button', { class: 'btn small', title: 'Pick 10 times', onclick: () => {
            const picks: string[] = [];
            for (let i = 0; i < 10; i++) { let at = Math.random() * total; const r = t.rows.find((row) => (at -= Math.max(0, row.weight)) < 0) ?? t.rows[t.rows.length - 1]; if (r) picks.push(r.value); }
            out.textContent = `🎲 ${t.name}: ${picks.join(' · ') || '(empty)'}`;
          } }, '🎲 Try it'),
          h('button', { class: 'icon-btn', 'aria-label': 'Delete table', onclick: () => { if (confirm(`Delete the table “${t.name}”?`)) { tables.splice(ti, 1); tidy(); changed('inspector'); } } }, '🗑'),
        ),
        t.rows.map((r, ri) => h('div', { class: 'var-row rtable-row' },
          h('input', { class: 'mono var-name', value: r.value, placeholder: 'entry (text, number, a node’s name)', onchange: (e: Event) => { r.value = (e.target as HTMLInputElement).value; changed('scene'); } }),
          h('input', { class: 'mono rtable-w', type: 'number', inputmode: 'decimal', min: 0, step: 'any', value: r.weight, title: 'Weight', onchange: (e: Event) => { r.weight = Math.max(0, Number((e.target as HTMLInputElement).value) || 0); changed('inspector'); } }),
          h('span', { class: 'hint tiny rtable-pct' }, `${Math.round((Math.max(0, r.weight) / total) * 1000) / 10}%`),
          h('button', { class: 'icon-btn', 'aria-label': 'Delete entry', onclick: () => { t.rows.splice(ri, 1); changed('inspector'); } }, '✕'),
        )),
        h('button', { class: 'btn small', onclick: () => { t.rows.push({ value: '', weight: 1 }); changed('inspector'); } }, '＋ Entry'),
      );
    }),
    out,
    h('button', { class: 'btn small', onclick: () => { let n = tables.length + 1; while (tables.some((t) => t.name === `Table ${n}`)) n++; tables.push({ id: uid(), name: `Table ${n}`, rows: [{ value: '', weight: 1 }] }); changed('inspector'); } }, '＋ Random table'),
  );
}
/** 🔲 Make this object a board: a grid of cells pieces sit on (its size follows the grid). */
function gridCard(obj: ObjectDef) {
  const g = obj.grid;
  const fit = () => { if (obj.grid) { obj.sprite.w = obj.grid.cols * obj.grid.cell; obj.sprite.h = obj.grid.rows * obj.grid.cell; } };
  const save = (patch: Partial<NonNullable<ObjectDef['grid']>>) => { obj.grid = { ...obj.grid!, ...patch }; fit(); changed('all'); };
  const num = (label: string, key: 'cols' | 'rows' | 'cell' | 'gap', min: number, max: number) => field(label, h('input', { type: 'number', inputmode: 'numeric', min, max, value: (g as any)?.[key] ?? 4,
    onchange: (e: Event) => {
      const n = Math.max(min, Math.min(max, Math.round(Number((e.target as HTMLInputElement).value) || min)));
      // (the cells' text grows or shrinks with the grid: new cells open)
      const next: any = { [key]: n };
      if ((key === 'cols' || key === 'rows') && g?.cells) {
        const cols = key === 'cols' ? n : g.cols, rows = key === 'rows' ? n : g.rows, old = g.cells.split('/');
        next.cells = [...Array(rows)].map((_, r) => [...Array(cols)].map((__, c) => old[r]?.[c] ?? 'X').join('')).join('/');
      }
      save(next);
    } }));
  const check = (label: string, key: 'drag' | 'swap' | 'tapTurn', def: boolean) => h('label', { class: 'field check' },
    h('input', { type: 'checkbox', checked: (g as any)?.[key] ?? def, onchange: (e: Event) => { const v = (e.target as HTMLInputElement).checked; const next: any = { ...obj.grid }; if (v === def) delete next[key]; else next[key] = v; obj.grid = next; changed('scene'); } }),
    h('span', null, label));
  // the cells: tap one to go open → locked → not there → open
  const cellEditor = () => {
    if (!g) return null;
    const states = gridCells(g, g.cols, g.rows);
    const size = Math.max(16, Math.min(34, Math.floor(260 / Math.max(g.cols, g.rows))));
    const btns: HTMLElement[] = [];
    states.forEach((st, i) => btns.push(h('button', { class: 'grid-cell ' + st, style: `width:${size}px;height:${size}px`, 'aria-label': st, onclick: () => {
      const next = st === 'open' ? 'locked' : st === 'locked' ? 'none' : 'open';
      states[i] = next;
      const text = [...Array(g.rows)].map((_, r) => [...Array(g.cols)].map((__, c) => ({ open: 'X', locked: 'L', none: '.' }[states[r * g.cols + c]])).join('')).join('/');
      save({ cells: /^[X/]+$/.test(text) ? undefined : text });
    } }, st === 'locked' ? '🔒' : '')));
    return h('div', { class: 'grid-edit', style: `grid-template-columns: repeat(${g.cols}, ${size}px)` }, btns);
  };
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '🔲 Grid (a board)'),
    field('🧩 Its shape as a piece on a grid', h('input', { class: 'mono', value: obj.pieceShape ?? '', placeholder: '1x1 (or 1x2, L, XX/X.…)', list: 'shape-names',
      onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value.trim(); if (v) obj.pieceShape = v; else delete obj.pieceShape; changed('scene'); } })),
    h('datalist', { id: 'shape-names' }, [...new Set([...(state.project.shapes ?? []).map((x) => x.name), ...Object.keys(STARTER_SHAPES)])].map((n) => h('option', { value: n }))),
    h('label', { class: 'field check' },
      h('input', { type: 'checkbox', checked: !!g, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) { obj.grid = { cols: 4, rows: 4, cell: 56 }; fit(); } else delete obj.grid; changed('all'); } }),
      h('span', null, 'Make it a board: a grid of cells that pieces (any nodes) sit on — a bag, a shelf, a farm plot, a puzzle board')),
    g ? [
      h('div', { class: 'row2' }, num('Columns', 'cols', 1, 30), num('Rows', 'rows', 1, 30)),
      h('div', { class: 'row2' }, num('Cell size (px)', 'cell', 8, 200), num('Gap', 'gap', 0, 40)),
      h('p', { class: 'hint tiny' }, 'Its cells — tap one: open → 🔒 locked (unlock it with a block) → not there (an odd-shaped board) → open:'),
      cellEditor(),
      h('div', { class: 'row2' },
        field('Open cells', h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(g.open ?? '') ? g.open : '#ebdcc8', onchange: (e: Event) => save({ open: (e.target as HTMLInputElement).value }) })),
        field('Locked cells', h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(g.locked ?? '') ? g.locked : '#3c3c46', onchange: (e: Event) => save({ locked: (e.target as HTMLInputElement).value }) }))),
      check('Pieces can be dragged (snapping to cells, a green or red outline where they’d land)', 'drag', true),
      check('A piece dropped on another swaps places with it (unless its "When dropped on another piece" event moves one)', 'swap', true),
      check('A tap turns a piece', 'tapTurn', false),
      h('p', { class: 'hint tiny' }, 'Put pieces on it with 🔲 Grids blocks (Make … on a board). A piece is any node: its color fills its shape’s cells, its picture sits in the middle. Events: on a piece — picked up, dropped, dropped on another piece, a drop that didn’t fit; on this board — a piece lands, a cell is tapped; on anything — a piece is dropped on this (a trash can). 📌 Stays on the screen keeps a board (and its pieces) where it is on the screen.'),
    ] : null,
  );
}

/** 🧩 Named shapes: each drawn by tapping cells on a 5 × 5 grid (its text beside it). */
function shapesCard() {
  const p = state.project;
  const shapes = (p.shapes ??= []);
  const tidy = () => { if (!p.shapes?.length) delete p.shapes; };
  const N = 5;
  const grid = (sh: { text: string }) => {
    const filled = new Set(toShape(sh.text).cells.map((c) => `${c.x},${c.y}`));
    const cells: HTMLElement[] = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      cells.push(h('button', { class: 'shape-cell' + (filled.has(`${x},${y}`) ? ' on' : ''), 'aria-label': `cell ${x + 1}, ${y + 1}`, onclick: () => {
        const k = `${x},${y}`;
        if (filled.has(k)) filled.delete(k); else filled.add(k);
        const t = toShape([...Array(N)].map((_, yy) => [...Array(N)].map((__, xx) => (filled.has(`${xx},${yy}`) ? 'X' : '.')).join('')).join('/')).text;
        sh.text = t || 'X';
        changed('inspector');
      } }));
    }
    return h('div', { class: 'shape-grid' }, cells);
  };
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '🧩 Shapes'),
    h('p', { class: 'hint tiny' }, `Footprints of cells (an L, a T, a 1×2…) for grids, bags and puzzles: tap cells to draw one. A shape is text — "XX/X." — so a variable, a 📋 list or a 🎲 table can hold it. Starters you can use by name: ${Object.keys(STARTER_SHAPES).join(', ')}.`),
    shapes.map((sh, i) => h('div', { class: 'shape-row' },
      grid(sh),
      h('div', { class: 'shape-side' },
        h('input', { class: 'var-name', value: sh.name, placeholder: 'name', onchange: (e: Event) => { sh.name = (e.target as HTMLInputElement).value.trim() || sh.name; changed('inspector'); } }),
        h('code', { class: 'hint tiny' }, sh.text),
        h('button', { class: 'icon-btn', 'aria-label': 'Delete shape', onclick: () => { shapes.splice(i, 1); tidy(); changed('inspector'); } }, '🗑'),
      ))),
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn small', onclick: () => { let n = shapes.length + 1; while (shapes.some((s) => s.name === `Shape ${n}`)) n++; shapes.push({ id: uid(), name: `Shape ${n}`, text: 'XX/X.' }); changed('inspector'); } }, '＋ Shape'),
      h('button', { class: 'btn small', title: 'Add the starter shapes as your own, to change', onclick: () => {
        for (const [name, text] of Object.entries(STARTER_SHAPES)) if (!shapes.some((s) => s.name === name)) shapes.push({ id: uid(), name, text });
        changed('inspector');
      } }, '＋ Starter shapes')),
  );
}

/** A table renamed: the blocks that pick from it follow. */
function renameTableUses(was: string, now: string) {
  if (was === now) return;
  for (const o of state.project.objects) for (const e of o.events) for (const a of e.actions) if (a.args.table === was) a.args.table = now;
}

export function varsCard(title: string, hint: string, list: () => VarDef[], tidy: () => void, renamed?: (from: string, to: string) => void, whose?: string | 'game') {
  const rows = list();
  const parse = (t: string): VarDef['value'] => {
    const v = t.trim();
    if (v === 'true' || v === 'false') return v === 'true';
    return v !== '' && !isNaN(Number(v)) ? Number(v) : v;
  };
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, title),
    h('p', { class: 'hint tiny' }, hint),
    rows.map((v, i) => h('div', { class: 'var-row var-def' },
      h('input', { class: 'mono var-name', value: v.name, placeholder: 'name', spellcheck: false, autocapitalize: 'off', autocorrect: 'off', onchange: (e: Event) => { const was = v.name; v.name = (e.target as HTMLInputElement).value.trim().replace(/[^\w]/g, '_'); renamed?.(was, v.name); changed('scene'); } }),
      Array.isArray(v.value)
        ? h('textarea', { class: 'mono var-value var-list', rows: Math.min(4, Math.max(1, Math.ceil(v.value.join(', ').length / 26))), placeholder: 'items, comma between',
          title: '📋 A list: its items, a comma between (numbers stay numbers)',
          onchange: (e: Event) => { v.value = listFromText((e.target as HTMLTextAreaElement).value); changed('scene'); } }, v.value.join(', '))
        : v.pct
        ? h('span', { class: 'var-random var-pct' },
          h('span', { class: 'hint tiny' }, '📈 from'),
          h('input', { type: 'number', inputmode: 'decimal', value: v.pct.min, title: 'Lowest change in % (-50 is half)', 'aria-label': 'Lowest change, percent', onchange: (e: Event) => { v.pct!.min = Number((e.target as HTMLInputElement).value) || 0; changed('scene'); } }),
          '% to',
          h('input', { type: 'number', inputmode: 'decimal', value: v.pct.max, title: 'Highest change in % (+100 is double)', 'aria-label': 'Highest change, percent', onchange: (e: Event) => { v.pct!.max = Number((e.target as HTMLInputElement).value) || 0; changed('scene'); } }),
          '% of',
          h('select', { 'aria-label': 'Of which node', onchange: (e: Event) => { v.pct!.of = (e.target as HTMLSelectElement).value; changed('inspector'); } },
            state.project.objects.map((o) => h('option', { value: o.name, selected: o.name === v.pct!.of }, o.name))),
          h('input', { class: 'mono', list: `pctvars-${i}`, value: v.pct.name, placeholder: 'variable', spellcheck: false, autocapitalize: 'off', autocorrect: 'off', 'aria-label': 'Its variable', onchange: (e: Event) => { v.pct!.name = (e.target as HTMLInputElement).value.trim(); changed('scene'); } }),
          h('datalist', { id: `pctvars-${i}` }, (state.project.objects.find((o) => o.name === v.pct!.of)?.vars ?? []).map((x) => h('option', { value: x.name }))),
          h('label', { class: 'check', title: 'Whole numbers only' }, h('input', { type: 'checkbox', checked: v.pct.whole, onchange: (e: Event) => { v.pct!.whole = (e.target as HTMLInputElement).checked; changed('scene'); } }), 'whole'),
          h('label', { class: 'check', title: 'Never under 1 (so it can’t start at 0)' }, h('input', { type: 'checkbox', checked: v.pct.atLeast1 !== false, onchange: (e: Event) => { v.pct!.atLeast1 = (e.target as HTMLInputElement).checked; changed('scene'); } }), 'at least 1'))
        : v.formula
        ? h('span', { class: 'var-random var-formula' },
          h('span', { class: 'hint tiny' }, 'ƒ'),
          h('input', { class: 'mono var-value', list: `fvars-${i}`, value: v.formula.text, placeholder: 'HP + Attack * 3', spellcheck: false, autocapitalize: 'off', autocorrect: 'off', title: 'A formula: its own variables by name (HP), another node’s with game.varOf("Player", "HP")', onchange: (e: Event) => { v.formula!.text = (e.target as HTMLInputElement).value; changed('scene'); } }),
          h('datalist', { id: `fvars-${i}` }, [
            ...rows.filter((r) => r !== v && r.name).map((r) => h('option', { value: r.name })),
            ...state.project.objects.flatMap((o) => (o.vars ?? []).filter((x) => x.name).map((x) => h('option', { value: `game.varOf("${o.name}", "${x.name}")` }))),
          ]),
          h('label', { class: 'check', title: 'Worked out again every frame (Power that follows HP and Attack). Off: once, when it is made' }, h('input', { type: 'checkbox', checked: v.formula.always, onchange: (e: Event) => { v.formula!.always = (e.target as HTMLInputElement).checked; changed('scene'); } }), 'always'))
        : v.random
        ? h('span', { class: 'var-random' },
          h('span', { class: 'hint tiny' }, '🎲'),
          h('input', { type: 'number', inputmode: 'decimal', value: v.random.min, title: 'min', placeholder: 'min', 'aria-label': 'Lowest', onchange: (e: Event) => { v.random!.min = Number((e.target as HTMLInputElement).value) || 0; changed('scene'); } }),
          '–',
          h('input', { type: 'number', inputmode: 'decimal', value: v.random.max, title: 'max', placeholder: 'max', 'aria-label': 'Highest', onchange: (e: Event) => { v.random!.max = Number((e.target as HTMLInputElement).value) || 0; changed('scene'); } }),
          h('label', { class: 'check', title: 'Whole numbers only' }, h('input', { type: 'checkbox', checked: v.random.whole, onchange: (e: Event) => { v.random!.whole = (e.target as HTMLInputElement).checked; changed('scene'); } }), 'whole numbers'))
        : h('input', { class: 'mono var-value', value: String(v.value), placeholder: 'value', onchange: (e: Event) => { v.value = parse((e.target as HTMLInputElement).value); changed('scene'); } }),
      h('span', { class: 'var-break' }),
      h('button', {
        class: 'icon-btn dice' + (Array.isArray(v.value) ? ' on' : ''), title: '📋 Make it a list (or back to one value)', 'aria-label': 'List',
        onclick: () => {
          if (Array.isArray(v.value)) v.value = v.value[0] ?? 0;
          else { delete v.random; v.value = v.value === '' || v.value === 0 ? [] : listFromText(String(v.value)); }
          changed('inspector');
        },
      }, '📋'),
      Array.isArray(v.value) ? null : h('button', {
        class: 'icon-btn dice' + (v.random ? ' on' : ''), title: 'Random between a min and a max', 'aria-label': 'Random',
        onclick: () => { if (v.random) delete v.random; else { delete v.pct; delete v.formula; v.random = { min: 1, max: typeof v.value === 'number' && v.value > 1 ? v.value : 6, whole: true }; } changed('inspector'); },
      }, '🎲'),
      Array.isArray(v.value) ? null : h('button', {
        class: 'icon-btn dice' + (v.pct ? ' on' : ''), title: '📈 Starts as a % change of another node’s variable (an enemy -50% to +100% of the Player’s hp)', 'aria-label': 'Percent of another',
        onclick: () => {
          if (v.pct) delete v.pct;
          else {
            delete v.random; delete v.formula;
            const others = state.project.objects.filter((o) => o.name !== (typeof whose === 'string' ? state.project.objects.find((x) => x.id === whose)?.name : ''));
            const pick = others.find((o) => o.playable) ?? others[0];
            v.pct = { of: pick?.name ?? 'Player', name: pick?.vars?.[0]?.name ?? 'HP', min: -50, max: 100, whole: true, atLeast1: true };
          }
          changed('inspector');
        },
      }, '📈'),
      Array.isArray(v.value) ? null : h('button', {
        class: 'icon-btn dice' + (v.formula ? ' on' : ''), title: 'ƒ A formula (Power = HP + Attack * 3)', 'aria-label': 'Formula',
        onclick: () => { if (v.formula) delete v.formula; else { delete v.random; delete v.pct; v.formula = { text: '', always: false }; } changed('inspector'); },
      }, 'ƒ'),
      h('label', { class: 'check var-saved', title: '💾 Saved on this device: the next play starts at the value it had' },
        h('input', { type: 'checkbox', checked: !!v.saved, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) v.saved = true; else delete v.saved; changed('scene'); } }), '💾'),
      whose && h('button', { class: 'icon-btn', 'aria-label': 'Where used', title: 'Where this variable is used', onclick: () => { const name = rows[i]?.name; if (name) void import('./whereUsedLink').then((m) => m.openUsed(whose === 'game' ? { kind: 'global', id: name } : { kind: 'var', id: name, node: whose })); } }, '🔎'),
      h('button', { class: 'icon-btn', 'aria-label': 'Delete', onclick: () => { rows.splice(i, 1); tidy(); changed('inspector'); } }, '🗑'),
    )),
    h('button', { class: 'btn small', onclick: () => { let n = rows.length + 1; while (rows.some((r) => r.name === `var${n}`)) n++; rows.push({ name: `var${n}`, value: 0 }); changed('inspector'); } }, '＋ Variable'),
  );
}

/**
 * COLLISION MASK (like GameMaker's): Box, Ellipse, Precise (this frame) or Precise (all frames), inside a rectangle
 * you can shrink and move. The picture shows the mask in red over the art.
 */
function collisionCard(obj: ObjectDef) {
  const s = obj.sprite;
  const m: CollisionMask = s.mask ?? { kind: s.shape === 'circle' ? 'ellipse' : 'box' };
  const save = (patch: Partial<CollisionMask>) => { s.mask = { ...m, ...patch }; changed('inspector'); };
  const num = (label: string, key: 'x' | 'y' | 'w' | 'h', fallback: number) =>
    field(label, h('input', {
      type: 'number', inputmode: 'numeric', value: Math.round(m[key] ?? fallback),
      onchange: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); save({ [key]: Number.isFinite(v) ? v : fallback }); },
    }));
  // the preview: the art (or its picture) with the mask over it
  const size = 120, k = size / Math.max(s.w, s.h, 1);
  const cv = h('canvas', { class: 'mask-preview', width: Math.max(1, Math.round(s.w * k)), height: Math.max(1, Math.round(s.h * k)) });
  const paint = (images: Map<string, HTMLImageElement>) => {
    const g = cv.getContext('2d')!;
    g.clearRect(0, 0, cv.width, cv.height);
    drawSprite(g, s, 0, 0, cv.width, cv.height, s.color, s.emoji ?? '', images);
    const x = (m.x ?? 0) * k, y = (m.y ?? 0) * k, w = (m.w ?? s.w - (m.x ?? 0)) * k, hh = (m.h ?? s.h - (m.y ?? 0)) * k;
    g.strokeStyle = 'rgba(255,60,60,0.95)'; g.fillStyle = 'rgba(255,60,60,0.25)'; g.lineWidth = 2;
    if (m.kind === 'precise' || m.kind === 'preciseAll') {
      // the mask IS the art: tint the art itself, no rectangle
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = 'rgba(255,60,60,0.45)';
      g.fillRect(0, 0, cv.width, cv.height);
      g.globalCompositeOperation = 'source-over';
      return;
    }
    if (m.kind === 'ellipse') { g.beginPath(); g.ellipse(x + w / 2, y + hh / 2, w / 2, hh / 2, 0, 0, Math.PI * 2); g.fill(); g.stroke(); }
    else { if (m.kind === 'box') g.fillRect(x, y, w, hh); g.setLineDash(m.kind === 'box' ? [] : [4, 3]); g.strokeRect(x, y, w, hh); }
  };
  const images = new Map<string, HTMLImageElement>();
  const src = s.shape === 'model' ? s.model?.thumb : s.assetId ? state.project.assets.find((a) => a.id === s.assetId)?.dataUrl : undefined;
  if (src) { const img = new Image(); img.onload = () => paint(images); img.src = src; images.set(s.shape === 'model' ? src : s.assetId!, img); }
  setTimeout(() => paint(images));
  const precise = m.kind === 'precise' || m.kind === 'preciseAll';
  const hints: Record<CollisionMask['kind'], string> = {
    box: 'A rectangle. Fastest.',
    ellipse: 'An oval in the rectangle: round things.',
    precise: 'The art’s real edges, this frame — follows every animation frame (and a live 3D model’s pose) exactly.',
    preciseAll: 'The art’s edges over all its frames together: one steady shape (a 3D model: per way it faces).',
  };
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '🎯 Collision mask'),
    h('div', { class: 'mask-row' },
      cv,
      h('div', { class: 'mask-fields' },
        field('Shape', h('select', { onchange: (e: Event) => save({ kind: (e.target as HTMLSelectElement).value as CollisionMask['kind'] }) },
          ([['box', '⬛ Box'], ['ellipse', '⚫ Ellipse'], ['precise', '✂️ Precise (this frame)'], ['preciseAll', '🧩 Precise (all frames)']] as const).map(([v, label]) =>
            h('option', { value: v, selected: m.kind === v }, label)))),
        h('p', { class: 'hint tiny' }, hints[m.kind]),
      ),
    ),
    precise ? null : h('div', { class: 'row2' }, num('Left', 'x', 0), num('Top', 'y', 0)),
    precise ? null : h('div', { class: 'row2' }, num('Width', 'w', s.w - (m.x ?? 0)), num('Height', 'h', s.h - (m.y ?? 0))),
    precise ? null : h('button', { class: 'btn small', onclick: () => { s.mask = { kind: m.kind }; changed('inspector'); } }, '↺ Whole box'),
    h('p', { class: 'hint tiny' }, 'Game tab › Show collision masks draws them in red while you play.'),
  );
}

/** The live model's settings (loaded on demand: the 3D code is big). */
function liveSlot(obj: ObjectDef) {
  const slot = h('div', { class: 'live-slot' }, h('p', { class: 'hint tiny' }, 'Loading 3D settings…'));
  import('./liveModelPanel').then((m) => m.fillModelSettings(slot, obj));
  return slot;
}

/** Info + preview for sprites made from a 3D model. */
function sheetInfo(obj: ObjectDef) {
  const sh = obj.sprite.sheet!;
  const asset = state.project.assets.find((a) => a.id === obj.sprite.assetId);
  const hasModel = !!sh.source?.modelAssetId && state.project.assets.some((a) => a.id === sh.source!.modelAssetId);
  // Show the first frame of the first animation as a thumbnail
  const thumb = h('canvas', { class: 'sheet-thumb', width: 64, height: 64 });
  if (asset) {
    const img = new Image();
    img.onload = () => thumb.getContext('2d')!.drawImage(img, 0, 0, sh.frameW, sh.frameH, 0, 0, 64, 64);
    img.src = asset.dataUrl;
  }
  return h('div', { class: 'sheet-info' },
    thumb,
    h('div', null,
      h('div', null, `${sh.directions} direction${sh.directions > 1 ? 's' : ''} · ${sh.frameW}px`),
      h('div', { class: 'hint tiny' }, sh.anims.map((a) => `${a.name} (${a.frames})`).join(', ')),
      hasModel
        ? h('button', {
          class: 'btn small',
          onclick: async () => { const { openModelImport } = await import('./modelImport'); openModelImport(null, obj); },
        }, '🔄 Re-render from 3D model…')
        : h('div', { class: 'hint tiny' }, '3D model not kept — import again to re-render.'),
    ),
  );
}

/** When an object is renamed, update blocks/events that point at it by name. */
/** 🏷️ A node renamed: its placed copies named after it (Node11, Node12 -- its old name and a number) take the new
 *  name (Rocket1, Rocket2), and code that names them by their IDs follows. A copy given a name of its own keeps it.
 *  (Found playtesting: the rocket's copy still said "Node11" after the node was called Rocket.) */
function renameCopies(objectId: string, oldName: string, newName: string) {
  const from = codeName(oldName), to = codeName(newName);
  if (!from || !to || from === to) return;
  const p = state.project;
  const all = (p.rooms ?? []).flatMap((r) => r.scene ?? []);
  const taken = new Set(all.map((i) => i.name).filter(Boolean));
  const own = new RegExp(`^${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+)$`);
  for (const i of all) {
    if (i.objectId !== objectId || !i.name) continue;
    const m = own.exec(i.name);
    if (!m) continue;
    let n = Number(m[1]), next = `${to}${n}`;
    while (taken.has(next)) next = `${to}${++n}`;
    taken.delete(i.name); taken.add(next);
    renameInCode(p, i.name, next);
    i.name = next;
  }
}

function renameObjectReferences(oldName: string, newName: string) {
  if (oldName === newName) return;
  for (const o of state.project.objects) {
    for (const ev of o.events) {
      if (NODE_EVENTS.has(ev.type) && ev.param === oldName) ev.param = newName;
      for (const a of ev.actions) {
        const def = BLOCK_MAP[a.block];
        def?.params.forEach((p) => { if (p.kind === 'object' && a.args[p.key] === oldName) a.args[p.key] = newName; });
      }
    }
  }
  // (🎥 the rooms' 3D cameras on it)
  for (const r of roomsOf(state.project)) for (const c of r.cameras3d ?? []) if (c.node === oldName) c.node = newName;
  // (🧲 behaviour settings that name it: "Can't be put on: Rock, Tower", "Taken by")
  renameNodeInBehaviours(state.project, oldName, newName);
  renameNodeInMechanics(state.project, oldName, newName);
}

/**
 * ⏱ An event's seconds: one number ("2"), or a range ("1-6": a new random time each time). 🎲 sets a range by its
 * two ends (a phone's number keypad has no "-").
 */
function secondsBox(ev: EventDef, fallback: string): HTMLElement {
  const box = h('input', {
    class: 'ev-param', type: 'text', inputmode: 'decimal', value: ev.param ?? fallback, placeholder: '1 or 1-6', 'aria-label': 'Seconds (one number, or a range like 1-6)',
    onchange: (e: Event) => { ev.param = (e.target as HTMLInputElement).value.trim() || fallback; changed('inspector'); },
  }) as HTMLInputElement;
  const dice = h('button', {
    class: 'icon-btn dice', type: 'button', 'aria-label': 'Random time between a min and a max', title: 'Random time between a min and a max',
    onclick: (e: Event) => {
      e.stopPropagation();
      const [a, b] = secondsRange(ev.param, Number(fallback));
      const min = h('input', { type: 'number', inputmode: 'decimal', step: '0.1', value: a }) as HTMLInputElement;
      const max = h('input', { type: 'number', inputmode: 'decimal', step: '0.1', value: a === b ? Math.max(b * 3, b + 1) : b }) as HTMLInputElement;
      const close = sheet('🎲 A random time', h('div', null,
        h('div', { class: 'row2' }, field('At least (s)', min), field('At most (s)', max)),
        h('p', { class: 'hint tiny' }, ev.type === 'timer' ? 'Each time it rings, it picks a new wait between the two: every 1–6 s changes direction, spawns something, adds a score… at an unpredictable moment.' : 'Each copy picks its own moment between the two.'),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn', onclick: () => { close(); ev.param = String(Number(min.value) || 0); changed('inspector'); } }, 'Just the first number'),
          h('button', { class: 'btn primary', onclick: () => { const lo = Number(min.value) || 0, hi = Number(max.value) || 0; close(); ev.param = lo === hi ? String(lo) : `${Math.min(lo, hi)}-${Math.max(lo, hi)}`; changed('inspector'); } }, 'Use it'))));
    },
  }, '🎲');
  return h('span', { class: 'ev-param-wrap' }, box, dice);
}

/** Where the run of events at `i` starts and ends (a group's events, or the one event): [from, to). */
function runAt(events: EventDef[], i: number): [number, number] {
  const g = events[i]?.group;
  if (!g) return [i, i + 1];
  let from = i, to = i + 1;
  while (from > 0 && events[from - 1].group === g) from--;
  while (to < events.length && events[to].group === g) to++;
  return [from, to];
}

/** Move the run [from, to) above the event or group before it (dir -1), or below the one after it (dir 1). */
function moveRun(events: EventDef[], from: number, to: number, dir: -1 | 1) {
  if (dir < 0 ? from === 0 : to >= events.length) return;
  const run = events.splice(from, to - from);
  if (dir < 0) { const [prev] = runAt(events, from - 1); events.splice(prev, 0, ...run); }
  else { const [, next] = runAt(events, from); events.splice(next, 0, ...run); }
}

/** Pasted events go at the end; one from a group this node has already joins the end of that group. */
function addEvents(obj: ObjectDef, list: EventDef[]) {
  for (const ev of list) {
    const last = ev.group ? obj.events.map((x) => x.group).lastIndexOf(ev.group) : -1;
    if (last >= 0) obj.events.splice(last + 1, 0, ev); else obj.events.push(ev);
  }
}

/** The group names a node uses, in order. */
const groupNames = (obj: ObjectDef) => [...new Set(obj.events.map((e) => e.group).filter((g): g is string => !!g))];

/** A node's events in order, each run of events in one group under one header. */
function eventsOf(obj: ObjectDef): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (let i = 0; i < obj.events.length;) {
    const g = obj.events[i].group;
    if (!g) { out.push(renderEvent(obj, obj.events[i], i)); i++; continue; }
    const from = i;
    while (i < obj.events.length && obj.events[i].group === g) i++;
    out.push(renderGroup(obj, g, from, i));
  }
  return out;
}

/** ⚡ The events are being drawn big: they start open (folded ones stay folded). */
let bigEvents = false;
/** 🔍 What's typed in the big events' Find box (kept while they're drawn again). */
let evQuery = '';
/** 🔍 Shows only the events with the words in them (in their lines or their boxes), opened. */
function findInEvents(list: HTMLElement, q: string) {
  const words = q.trim().toLowerCase();
  const has = (el: Element | null) => !!el && ((el.textContent ?? '').toLowerCase().includes(words) || (el.getAttribute('data-find') ?? '').includes(words)
    || [...el.querySelectorAll<HTMLInputElement>('input, select, textarea')].some((x) => String(x.value).toLowerCase().includes(words)));
  list.querySelectorAll<HTMLElement>('.event').forEach((ev) => {
    const hit = !words || has(ev);
    ev.hidden = !hit;
    if (hit && words) ev.classList.remove('folded');
  });
  list.querySelectorAll<HTMLElement>('.ev-group').forEach((g) => {
    // (a group found by its name shows all its events)
    if (words && has(g.querySelector('.ev-group-head'))) g.querySelectorAll<HTMLElement>('.event').forEach((ev) => (ev.hidden = false));
    const any = [...g.querySelectorAll<HTMLElement>('.event')].some((ev) => !ev.hidden);
    g.hidden = !!words && !any;
    if (words && any) g.classList.remove('folded');
  });
  const none = list.querySelector<HTMLElement>('.ev-none');
  if (none) none.hidden = !words || [...list.querySelectorAll<HTMLElement>('.event')].some((ev) => !ev.hidden);
}

/**
 * ⚡ A node's events, big: each one a sentence -- WHEN · IF beside DO where there's room for both -- in its groups,
 * found by a word, with ＋ Event and ▶ Play at hand. ‹ goes back to the room.
 */
function renderEventsView(body: HTMLElement, obj: ObjectDef | null, embedded = false) {
  const back = embedded ? null : h('button', { class: 'icon-btn evv-back', 'aria-label': 'Back to the room', title: 'Back to the room', onclick: () => editorHooks.leaveEvents() }, '‹');
  if (!obj) {
    mount(body,
      h('div', { class: 'evv-head' }, back, h('div', { class: 'evv-title' }, h('b', null, 'Events'), h('span', null, 'each node has its own'))),
      h('p', { class: 'hint' }, state.project.objects.length ? 'Pick a node to see its events:' : 'No nodes yet: make one in the room (＋).'),
      h('div', { class: 'evv-nodes' }, state.project.objects.map((o) => h('button', { class: 'btn', onclick: () => { state.selectedObjectId = o.id; changed('selection'); } }, o.name))));
    return;
  }
  const groups = groupNames(obj).length, n = obj.events.length;
  const list = h('div', { class: 'ev-list' },
    h('div', { class: 'ev-labels' }, h('span', null, 'WHEN · IF'), h('span', null, h('span', null, 'DO'), h('span', { class: 'ev-labels-tip' }, 'Tap a coloured word to change it'))),
    n ? (() => { bigEvents = true; try { return eventsOf(obj); } finally { bigEvents = false; } })() : h('p', { class: 'hint' }, 'No events yet. An event says WHEN its blocks run: tap ＋ Event.'),
    h('p', { class: 'hint ev-none', hidden: true }, 'Nothing here with those words.'));
  // 📦 a word found that's a variable's name: where it starts, a tap away ("range" -- the events use it, the 📦
  // Variables card sets it)
  const varHint = h('div', { class: 'evv-var-hint', 'data-role': 'events-find-var', hidden: true });
  const showVarHint = () => {
    const q = evQuery.trim().toLowerCase();
    const own = q.length >= 2 ? (obj.vars ?? []).filter((v) => v.name.toLowerCase().includes(q)) : [];
    const game = q.length >= 2 ? (state.project.globals ?? []).filter((v) => v.name.toLowerCase().includes(q)) : [];
    varHint.hidden = !own.length && !game.length;
    const said = (v: VarDef) => (Array.isArray(v.value) ? 'a list' : String(v.value));
    mount(varHint,
      ...own.slice(0, 3).map((v) => h('button', { class: 'btn small', type: 'button', onclick: () => { void import('./search').then((m) => m.searchHooks.toNodeCard?.(obj.id, 'Variables')); } }, `📦 ${v.name}: ${obj.name}’s variable, starts at ${said(v)} · ✏️ Change it`)),
      ...game.slice(0, 3).map((v) => h('button', { class: 'btn small', type: 'button', onclick: () => { void import('./search').then((m) => m.searchHooks.toGameCard?.('Global variables')); } }, `🌐 ${v.name}: a game variable, starts at ${said(v)} · ✏️ Change it`)));
  };
  const find = h('input', {
    class: 'evv-find', type: 'search', placeholder: '🔍 Find', 'aria-label': 'Find in these events', value: evQuery,
    oninput: (e: Event) => { evQuery = (e.target as HTMLInputElement).value; findInEvents(list, evQuery); showVarHint(); },
  });
  showVarHint();
  const clip = readClip();
  mount(body,
    h('div', { class: 'evv-head' },
      back,
      h('div', { class: 'evv-title' },
        h('b', null, `${obj.name} · events`),
        h('span', null, [groups ? (groups === 1 ? '1 group' : `${groups} groups`) : '', n === 1 ? '1 event' : `${n} events`].filter(Boolean).join(' · '))),
      h('span', { class: 'spacer' }),
      find,
      // 🎓 the two-minute lessons on events (⚡ Events as sentences first; 🧭 Where is…? at the end); your game is put
      // aside while one runs, and comes back as it was
      h('button', { class: 'icon-btn evv-learn', 'aria-label': 'Lessons on events', title: 'Two-minute lessons on events', onclick: () => void import('../tutorial/lessons').then((m) => m.openLessons({ about: 'events', finder: 'event' })) }, '🎓'),
      h('button', { class: 'btn evv-add', onclick: () => openEventPicker(obj) }, '＋ Event'),
      !embedded && h('button', { class: 'btn play evv-play', onclick: () => editorHooks.play() }, '▶ Play')),
    varHint,
    eventsSayBox(),
    list,
    h('div', { class: 'add-row' },
      h('button', { class: 'btn add-event', 'data-tut': 'add-event', onclick: () => openEventPicker(obj) }, '＋ Add event'),
      clip?.kind === 'events' && h('button', { class: 'btn paste-btn', title: `Paste what you copied from ${clip.from}`, onclick: () => { addEvents(obj, pasteCopies(clip.items)); changed('inspector'); toast(`Pasted ${clipCount(clip)}`); } }, `📋 Paste ${clipCount(clip)}`)),
  );
  if (evQuery) findInEvents(list, evQuery);
}

/** 💬 Say it in a node's events ("when tapped add 1 to the score"): one box, kept as the view is drawn again, so what's
 *  typed stays. */
let evSay: HTMLElement | null = null;
function eventsSayBox(): HTMLElement {
  if (!evSay) {
    evSay = h('div', { class: 'evv-say' }, sayBox({
      where: 'events',
      here: () => hereNow('events'),
      read: (text, here) => sayNow(text, here),
      ops: readingOps,
      check: checkHere,
      apply: (ops, intro) => runOps(ops, { by: '💬 Say it', intro }).then((r) => { if (r) earn('say.done'); return r; }),
      toAssistant: (text) => { void import('./assistantLink').then((m) => m.askAssistant(text)); },
    }));
  }
  return evSay;
}

/** 🗂 A group of events: one header that folds them all, renames them, switches them off or on, or ungroups them. */
function renderGroup(obj: ObjectDef, name: string, from: number, to: number) {
  const evs = obj.events.slice(from, to);
  const key = `${obj.id}:grp:${name}`;
  const open = isOpen(key, true);
  const allOff = evs.every((e) => e.off);
  const toggle = () => { setOpen(key, !open); changed('inspector'); };
  const more = (e: Event) => menu(e.currentTarget as HTMLElement, [
    { label: '✏️ Rename the group', action: () => {
      const n = prompt('Group name:', name)?.trim();
      if (!n || n === name) return;
      // (a name another group has: they become one group, this one's events at the end of it)
      const other = obj.events.some((e, k) => e.group === n && (k < from || k >= to));
      evs.forEach((ev) => (ev.group = n));
      if (other) {
        obj.events.splice(from, to - from);
        const last = obj.events.map((x) => x.group).lastIndexOf(n);
        obj.events.splice(last + 1, 0, ...evs);
        toast(`Joined the group “${n}”`);
      } else setOpen(`${obj.id}:grp:${n}`, open);
      changed('inspector');
    } },
    { label: allOff ? '▶ Switch them all on' : '⏸ Switch them all off', action: () => { evs.forEach((ev) => { if (allOff) delete ev.off; else ev.off = true; }); changed('inspector'); } },
    { label: '🧩 Save as mechanic (reuse it in any node or game)', action: () => { openSaveAsMechanic(obj, Array.from({ length: to - from }, (_, k) => from + k), mechanicsHooks(), { name }); } },
    { label: '📋 Copy the group', action: () => { copyClip({ kind: 'events', items: pasteCopies(evs), from: obj.name }); toast(`Copied ${evs.length === 1 ? '1 event' : `${evs.length} events`}: paste them into any node`); changed('inspector'); } },
    { label: '⧉ Duplicate the group', action: () => {
      let n = `${name} copy`;
      for (let k = 2; groupNames(obj).includes(n); k++) n = `${name} copy ${k}`;
      obj.events.splice(to, 0, ...pasteCopies(evs).map((ev) => ({ ...ev, group: n })));
      changed('inspector');
    } },
    '-',
    { label: '↑ Move the group up', disabled: from === 0, action: () => { moveRun(obj.events, from, to, -1); changed('inspector'); } },
    { label: '↓ Move the group down', disabled: to >= obj.events.length, action: () => { moveRun(obj.events, from, to, 1); changed('inspector'); } },
    { label: '🗂 Ungroup (the events stay)', action: () => { evs.forEach((ev) => delete ev.group); changed('inspector'); } },
  ]);
  return h('div', { class: 'ev-group' + (open ? '' : ' folded') + (allOff ? ' off' : ''), 'data-group': name },
    h('div', { class: 'ev-group-head' },
      h('button', { class: 'icon-btn fold-chev', 'aria-expanded': String(open), 'aria-label': open ? 'Fold the group' : 'Open the group', onclick: toggle }, '▸'),
      h('button', { class: 'ev-group-name', type: 'button', onclick: toggle }, `🗂 ${name}`),
      h('span', { class: 'group-count' }, evs.length === 1 ? '1 event' : `${evs.length} events`),
      allOff && h('span', { class: 'off-tag' }, 'OFF'),
      h('span', { class: 'ev-tools' }, h('button', { class: 'icon-btn', 'aria-label': `${name}: group menu`, onclick: more }, '⋯'))),
    h('div', { class: 'ev-group-body' },
      evs.map((ev, k) => renderEvent(obj, ev, from + k)),
      h('button', { class: 'add-block add-in-group', onclick: () => openEventPicker(obj, { group: name, at: to }) }, `＋ Add event to ${name}`)),
  );
}

export { renderEvent as renderEventCard };
function renderEvent(obj: ObjectDef, ev: EventDef, ei: number) {
  const objNames = state.project.objects.map((o) => o.name);

  // Event setting (seconds or which object)
  let paramEl: HTMLElement | null = null;
  if (ev.type === 'timer' || ev.type === 'atTime' || EVENT_MAP[ev.type]?.param?.kind === 'seconds') {
    paramEl = secondsBox(ev, ev.type === 'timer' ? '1' : ev.type === 'atTime' ? '2' : EVENT_MAP[ev.type]?.param?.default ?? '1');
  } else if (ev.type === 'fpsBelow' || ev.type === 'fpsAbove') {
    paramEl = h('input', { class: 'ev-param', type: 'number', step: '1', inputmode: 'numeric', value: ev.param ?? '30', onchange: (e: Event) => { ev.param = (e.target as HTMLInputElement).value; changed('inspector'); } });
  } else if (EVENT_MAP[ev.type]?.param?.kind === 'key') {
    // ⌨ a key: tap, then press it (or pick it)
    paramEl = h('button', { class: 'ev-param key-btn', type: 'button', onclick: (e: Event) => { e.stopPropagation(); openKeyPicker(ev.param ?? 'Space', (k) => { ev.param = k; changed('inspector'); }); } }, `⌨ ${ev.param || 'Space'}`);
  } else if (EVENT_MAP[ev.type]?.param?.kind === 'action') {
    paramEl = h('button', { class: 'ev-param key-btn', type: 'button', onclick: (e: Event) => { e.stopPropagation(); openActionPicker(ev.param ?? '', (n) => { ev.param = n; changed('inspector'); }); } }, `🎮 ${ev.param || 'pick'}`);
  } else if (ev.type === 'swipe') {
    paramEl = h('select', { class: 'ev-param', onchange: (e: Event) => { ev.param = (e.target as HTMLSelectElement).value; changed('inspector'); } },
      [['up', '👆 up'], ['down', '👇 down'], ['left', '👈 left'], ['right', '👉 right'], ['any', 'any way']].map(([v, l]) => h('option', { value: v, selected: (ev.param ?? 'up') === v }, l)));
  } else if (ev.type === 'alarm') {
    paramEl = h('select', { class: 'ev-param', onchange: (e: Event) => { ev.param = (e.target as HTMLSelectElement).value; changed('inspector'); } },
      Array.from({ length: 10 }, (_, i) => h('option', { value: String(i), selected: (ev.param ?? '0') === String(i) }, `Alarm ${i}`)));
  } else if (ev.type === 'pathEnd') {
    paramEl = h('select', { class: 'ev-param', onchange: (e: Event) => { ev.param = (e.target as HTMLSelectElement).value; changed('inspector'); } },
      h('option', { value: '' }, '(any path)'),
      [...new Set(roomsOf(state.project).flatMap((r) => (r.paths ?? []).map((x) => x.name)))].map((n) => h('option', { value: n, selected: ev.param === n }, n)));
  } else if (ev.type === 'storyEnd') {
    paramEl = h('select', { class: 'ev-param', onchange: (e: Event) => { ev.param = (e.target as HTMLSelectElement).value; changed('inspector'); } },
      h('option', { value: '' }, '(any story)'),
      (state.project.stories ?? []).map((st) => h('option', { value: st.name, selected: ev.param === st.name }, st.name)),
    );
  } else if (EVENT_MAP[ev.type]?.param?.kind === 'name') {
    // ⏲ a timer's or 🔀 a state's name (typed; the names its blocks use are offered)
    const used = [...new Set(state.project.objects.flatMap((o) => o.events.flatMap((e) => e.actions)).filter((a) => (ev.type === 'timerDone' ? a.block.startsWith('timer') : a.block === 'setState' || a.block === 'ifState')).map((a) => String(a.args.name ?? a.args.state ?? '')).filter(Boolean))];
    const listId = `names-${ev.type}`;
    paramEl = h('span', null,
      h('input', { class: 'ev-param', value: ev.param ?? '', list: listId, placeholder: ev.type === 'timerDone' ? 'timer' : 'state', onchange: (e: Event) => { ev.param = (e.target as HTMLInputElement).value.trim(); changed('inspector'); } }),
      h('datalist', { id: listId }, used.map((n) => h('option', { value: n }))));
  } else if (EVENT_MAP[ev.type]?.param?.kind === 'ui') {
    // 🖼 a piece of UI by its name: this object's own, the rooms', the templates'
    const names = [...new Set([...(obj.ui ?? []), ...roomsOf(state.project).flatMap((r) => r.ui ?? []), ...(state.project.uiTemplates ?? []).flatMap((t) => t.nodes)].map((n) => n.name))].sort();
    paramEl = h('select', { class: 'ev-param', onchange: (e: Event) => { ev.param = (e.target as HTMLSelectElement).value; changed('inspector'); } },
      h('option', { value: '' }, '(pick)'),
      names.map((n) => h('option', { value: n, selected: ev.param === n }, n)));
  } else if (NODE_EVENTS.has(ev.type)) {
    void objNames;
    paramEl = objectPicker(ev.param ?? '', (v) => { ev.param = v; changed('inspector'); }, '(pick)');
    paramEl.classList.add('ev-param');
  }

  // ↑ / ↓ keep a group in one piece: in a group an event moves within it, and at its edge steps out of it (just
  // above or below it); an event that isn't in a group goes past a whole group in one step
  const moveEvent = (dir: -1 | 1) => {
    const evs = obj.events, j = ei + dir, there = evs[j];
    if (ev.group && there?.group !== ev.group) { toast(`Moved out of the group “${ev.group}”`); delete ev.group; }
    else if (!there) return;
    else if (!ev.group && there.group) {
      const [from, to] = runAt(evs, j);
      evs.splice(ei, 1);
      evs.splice(dir < 0 ? from : to - 1, 0, ev);
    } else [evs[ei], evs[j]] = [there, ev];
    state.openBlocks.clear();
    changed('inspector');
  };

  // ▸ folds to one line: a few events start open, many start folded (an empty one always open)
  const key = eventKey(obj, ev, ei);
  const open = isOpen(key, bigEvents || obj.events.length <= 3 || ev.actions.length === 0);
  const n = ev.actions.length;
  const toggle = () => { setOpen(key, !wrap.classList.contains('folded') ? false : true); wrap.classList.toggle('folded'); chev.setAttribute('aria-expanded', String(!wrap.classList.contains('folded'))); };
  const chev = h('button', { class: 'icon-btn fold-chev', 'aria-label': 'Fold or open this event', 'aria-expanded': String(open), onclick: toggle }, '▸');
  // ⋯ the event's menu: duplicate, copy, paste, switch off or on, put in a group
  const clip = readClip();
  const switchOff = () => { if (ev.off) delete ev.off; else ev.off = true; changed('inspector'); };
  const more = (e: Event) => menu(e.currentTarget as HTMLElement, [
    { label: '↑ Move up', disabled: ei === 0, action: () => moveEvent(-1) },
    { label: '↓ Move down', disabled: ei === obj.events.length - 1, action: () => moveEvent(1) },
    '-',
    { label: '🗣 Read it back', action: () => { void import('./readItBack').then((m) => m.readEvent(ev, obj.name)); } },
    { label: '🧩 Save as mechanic', action: () => { openSaveAsMechanic(obj, [ei], mechanicsHooks(), {}); } },
    { label: '⧉ Duplicate', action: () => { obj.events.splice(ei + 1, 0, pasteCopies([ev])[0]); state.openBlocks.clear(); changed('inspector'); } },
    // (an event copied by itself leaves its group behind: "📋 Copy the group" takes the group)
    { label: '📋 Copy', action: () => { const [c] = pasteCopies([ev]); delete c.group; copyClip({ kind: 'events', items: [c], from: obj.name }); toast('Copied the event: paste it into any node'); changed('inspector'); } },
    ...(clip?.kind === 'events' ? [{ label: `📋 Paste ${clipCount(clip)} under it`, action: () => {
      obj.events.splice(ei + 1, 0, ...pasteCopies(clip.items).map((c) => { const x: EventDef = { ...c }; if (ev.group) x.group = ev.group; else delete x.group; return x; }));
      state.openBlocks.clear(); changed('inspector');
    } }] : []),
    { label: ev.off ? '▶ Switch on' : '⏸ Switch off (keep it, don’t run it)', action: switchOff },
    '-',
    { label: ev.group ? '🗂 Move to another group…' : '🗂 Put in a group…', action: () => {
      const names = groupNames(obj).filter((g) => g !== ev.group);
      const n = prompt(names.length ? `Group name (yours: ${names.join(', ')}):` : 'Group name (for example: Movement, Shooting):', names[0] ?? '')?.trim();
      if (!n || n === ev.group) return;
      // (it joins the end of that group, or starts a new one: where it is, or just under the group it leaves, so
      // that group stays in one piece)
      const [, to] = runAt(obj.events, ei);
      obj.events.splice(ei, 1);
      const at = ev.group ? to - 1 : ei;
      ev.group = n;
      const last = obj.events.map((x) => x.group).lastIndexOf(n);
      obj.events.splice(last >= 0 ? last + 1 : at, 0, ev);
      setOpen(`${obj.id}:grp:${n}`, true);
      changed('inspector');
    } },
    ...(ev.group ? [{ label: '🗂 Take out of the group', action: () => {
      // (it goes just under the group, so the group stays in one piece)
      const [, to] = runAt(obj.events, ei);
      obj.events.splice(ei, 1);
      delete ev.group;
      obj.events.splice(to - 1, 0, ev);
      changed('inspector');
    } }] : []),
    // 🎓 the two-minute lessons on its kind of event first (⚡ Events as sentences with them), and 🧭 Where is…? for it
    { label: '🎓 Learn about this event', action: () => void import('../tutorial/lessons').then((m) => m.openLessons({ event: ev.type, finder: EVENT_MAP[ev.type]?.label.replace(/…/g, ' ').replace(/\s+/g, ' ').trim() ?? 'event' })) },
    '-',
    { label: '🗑 Delete…', danger: true, action: () => { if (confirm(`Delete "${eventTitle(ev)}" and its blocks?`)) { obj.events.splice(ei, 1); state.openBlocks.clear(); changed('inspector'); } } },
  ]);
  const when = EVENT_WHEN[ev.type] ?? 'once';
  const kind = whenTag(ev.type);
  // ⚡ WHEN · IF | DO: its leading checks are said beside its WHEN, the rest is what it does (blocks.ts splitEvent;
  // the Ends of those checks' Ifs are said by the layout, not shown)
  const split = splitEvent(ev.actions);
  const depth = blockDepths(ev), mask = offMask(ev.actions);
  // ▾ a folded If / For each hides what's inside it (its "…and" / "…or" lines stay: they're its test)
  const hidden = new Set<number>(split.ends), inside = new Map<number, number>();
  ev.actions.forEach((a, ai) => {
    if (ai < split.cond || !opensSection(a) || joinsAbove(ev.actions, ai) || isOpen(sectionKey(obj, ei, ai), true)) return;
    const end = sectionEnd(ev.actions, ai);
    let j = ai + 1;
    while (j <= end && joinsAbove(ev.actions, j)) j++;
    // (how many blocks it hides: its Else and its End aren't counted)
    let count = 0;
    for (; j <= end; j++) { hidden.add(j); if (!isStructural(ev.actions[j])) count++; }
    inside.set(ai, count);
  });
  // the WHEN in words, its setting a box in them ("When this is held for [0.5] seconds"); a tap on the words folds it
  const def = EVENT_MAP[ev.type];
  const words = def?.label.split('…') ?? [];
  const setting = paramEl && h('span', { class: 'ev-param-wrap', onclick: (e: Event) => e.stopPropagation() }, paramEl);
  const title = h('span', { class: 'event-title', onclick: toggle },
    setting && def && words.length === 2 ? [`${def.icon} ${words[0].trim()} `, setting, words[1].trim() ? ` ${words[1].trim()}` : '']
      : setting && def ? [`${def.icon} ${def.label} `, setting] : eventTitle(ev));
  // (🔍 Find reads its words too: what its blocks say and hold -- a Custom code block's code among them)
  const words4find = [eventTitle(ev), ev.param ?? '', ev.group ?? '', ...ev.actions.flatMap((a) => [BLOCK_MAP[a.block]?.label ?? a.block, ...Object.values(a.args ?? {}).map(String)])].join(' ').toLowerCase();
  const wrap = h('div', { class: `event sent${open ? '' : ' folded'}${ev.off ? ' off' : ''}`, 'data-ev': ev.type, 'data-evparam': ev.param ?? '', 'data-evi': String(ei), 'data-find': words4find },
    // WHEN · IF: its kind (ONCE, WHILE, END…), when, and the checks that must be true
    h('div', { class: 'ev-if' },
      h('div', { class: 'event-head' },
        chev,
        h('span', { class: `ev-kind kind-${kind.toLowerCase()}`, title: whenText(ev.type) }, kind),
        title,
        ev.off && h('button', { class: 'off-tag', type: 'button', title: 'Switched off: tap to switch it on', onclick: switchOff }, 'OFF'),
        h('span', { class: 'fold-count' }, n === 1 ? '1 block' : `${n} blocks`),
        h('button', { class: 'icon-btn ev-more', onclick: more, 'aria-label': 'Event menu: move, duplicate, copy, switch off, group, delete' }, '⋯')),
      // ① / 🔁 / 🏁 / ✖ when its blocks run, and what it's for (as the ＋ Add event list says it)
      whenLine(ev.type, when),
      ev.actions.map((a, ai) => (ai < split.cond ? renderBlock(obj, ev, ei, a, ai, 0, mask[ai], undefined, true) : null)),
      h('button', { class: 'add-cond', type: 'button', title: 'A check: what has to be true for it to do anything', onclick: () => openPalette(obj, ev, split.cond, true) }, '＋ Add condition')),
    // DO: what it does
    h('div', { class: 'ev-do' },
      ev.actions.map((a, ai) => (ai < split.cond || ai >= split.body || hidden.has(ai) ? null : renderBlock(obj, ev, ei, a, ai, Math.max(0, depth[ai] - split.guards), mask[ai], inside.get(ai)))),
      h('div', { class: 'add-row' },
        h('button', { class: 'add-block', 'data-tut': 'add-block', onclick: () => openPalette(obj, ev, split.body) }, '＋ Add action'),
        clip?.kind === 'blocks' && h('button', { class: 'add-block paste-btn', title: `Paste what you copied from ${clip.from}`, onclick: () => { ev.actions.splice(split.body, 0, ...pasteCopies(clip.items)); changed('inspector'); toast(`Pasted ${clipCount(clip)}`); } }, `📋 Paste ${clipCount(clip)}`)),
    ),
  );
  return wrap;
}

/** ① / 🔁 / 🏁 / ✖ when an event's blocks run, and its line on what it's for ("🔁 Every frame (60 a second): …";
 *  the timing in words too where its line doesn't start with them: "🏁 when it ends · When a named countdown …"). */
function whenLine(type: string, when: string) {
  const badge = whenText(type), help = EVENT_MAP[type]?.help ?? '';
  const icon = badge.split(' ')[0], words = badge.slice(icon.length + 1);
  const says = help.toLowerCase().startsWith(words.toLowerCase());
  return h('div', { class: `ev-when when-${when}` }, h('b', null, says ? icon : help ? `${badge} ·` : badge), help && h('span', null, ` ${help}`));
}

/** ▾ A section's fold (an If's, a For each's), kept on this device. */
const sectionKey = (obj: ObjectDef, ei: number, ai: number) => `${obj.id}:sec:${ei}:${ai}`;

function renderBlock(obj: ObjectDef, ev: EventDef, ei: number, action: Action, ai: number, depth = 0, notRunning = false, foldedInside?: number, asCheck = false) {
  const def = BLOCK_MAP[action.block];
  const key = `${obj.id}:${ei}:${ai}`;
  const open = state.openBlocks.has(key);
  const color = def ? CATEGORY_COLORS[def.category] : '#555';
  // 🟣🟡🟢 the block's line: tap a coloured part to change just it (chips.ts); ▸ opens all its settings
  const chipSet = (k: string, v: string) => {
    const p = def?.params.find((q) => q.key === k);
    action.args[k] = p?.kind === 'expr' && v.trim() !== '' && !isNaN(Number(v)) ? Number(v) : v;
    changed('inspector');
  };
  const summary = h('span', { class: 'block-summary' });
  // 🏷 IF · ONLY IF · ELSE · FOR EACH in front of the line: what kind of step it is
  const tag = blockTag(action, ev.actions, ai);
  const redraw = () => summary.replaceChildren(
    ...(tag ? [h('span', { class: `blk-tag tag-${tag.toLowerCase().replace(/ /g, '-')}` }, tag)] : []),
    ...(action.off ? [h('span', { class: 'off-tag' }, 'OFF')] : []),
    ...sentence(action, chipSet, () => { if (!open) toggle(); }));

  const toggle = () => {
    if (open) state.openBlocks.delete(key); else state.openBlocks.add(key);
    changed('inspector');
  };
  // (an If or a For each is copied, duplicated and switched off with what's inside it, to its own End)
  const section = opensSection(action) && !joinsAbove(ev.actions, ai) ? ev.actions.slice(ai, sectionEnd(ev.actions, ai) + 1) : [action];
  const clip = open ? readClip() : null;
  redraw();
  const moveBlock = (dir: -1 | 1) => {
    const j = ai + dir;
    if (j < 0 || j >= ev.actions.length) return;
    [ev.actions[ai], ev.actions[j]] = [ev.actions[j], ev.actions[ai]];
    state.openBlocks.clear();
    changed('inspector');
  };

  const fields = open && def
    ? h('div', { class: 'block-fields' },
      // ℹ️ what it does (one line), and its manual page
      h('div', { class: 'block-help' },
        h('span', null, blockHelp(def.id)?.help ?? ''),
        h('button', { class: 'icon-btn info-btn', 'aria-label': 'More about this block', title: 'More about this block', onclick: () => openBlockInfo(def.id, action) }, 'ℹ️')),
      def.params.map((p) => {
        const val = String(action.args[p.key] ?? '');
        const set = (v: string) => {
          // Plain numbers are stored as numbers; anything else (like random(1,5)) as text/code.
          action.args[p.key] = p.kind === 'expr' && v.trim() !== '' && !isNaN(Number(v)) ? Number(v) : v;
          redraw();
          changed('scene'); // autosave without redrawing this panel (so the keyboard stays open)
        };
        let input: HTMLElement;
        if (p.key === 'camera3d') {
          // 🎥 a 3D camera's name: the rooms' cameras (🎥 Cameras in the room's tree)
          const names = [...new Set(roomsOf(state.project).flatMap((r) => (r.cameras3d ?? []).map((c) => c.name)))];
          input = h('select', { onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
            h('option', { value: '', selected: !val }, names.length ? '(pick)' : '(add one: 🎥 Cameras in the room)'),
            val && !names.includes(val) ? h('option', { value: val, selected: true }, `${val} (not in a room)`) : null,
            names.map((n) => h('option', { value: n, selected: n === val }, `🎥 ${n}`)));
        } else if (p.key === 'point' && POINT_OWNER[action.block]) {
          // 📍 a point's name: this node's points, or those of the node in the block's own Node box (pointBlocks.ts)
          const owner = POINT_OWNER[action.block] === 'self' ? obj : state.project.objects.find((o) => o.name === String(action.args.object ?? ''));
          const names = pointChoices(owner);
          input = h('select', { onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
            h('option', { value: '', selected: !val }, '✛ its pivot'),
            names.map((n) => h('option', { value: n, selected: n === val }, `● ${n}`)),
            val && !names.includes(val) && h('option', { value: val, selected: true }, `${val} (not one of its points)`));
        } else if (p.kind === 'anim') {
          const anims = animNamesOf(obj);
          input = anims.length
            ? h('select', { onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
              h('option', { value: '' }, obj.sprite.shape === 'model' ? '(automatic)' : '(none)'),
              anims.map((an) => h('option', { value: an, selected: an === val }, an)),
            )
            : h('input', { value: val, placeholder: 'animation name', oninput: (e: Event) => set((e.target as HTMLInputElement).value) });
        } else if (p.kind === 'story') {
          input = h('select', { onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
            h('option', { value: '' }, '(pick)'),
            (state.project.stories ?? []).map((st) => h('option', { value: st.name, selected: st.name === val }, st.name)),
          );
        } else if (p.kind === 'path') {
          const names = [...new Set(roomsOf(state.project).flatMap((r) => (r.paths ?? []).map((x) => x.name)))];
          input = h('select', { onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
            h('option', { value: '' }, names.length ? '(pick)' : '(draw one: 🛤 Path tool)'),
            names.map((n) => h('option', { value: n, selected: n === val }, n)));
        } else if (p.kind === 'tile') {
          input = h('select', { onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
            h('option', { value: '' }, '(rub out)'),
            (state.project.tiles ?? []).map((t) => h('option', { value: t.name, selected: t.name === val }, `${t.emoji ?? ''} ${t.name}`)));
        } else if (p.kind === 'shape') {
          const names = [...(state.project.shapes ?? []).map((x) => x.name), ...Object.keys(STARTER_SHAPES)];
          const id = 'shape-names';
          input = h('span', { class: 'shape-param' },
            h('input', { class: 'mono', value: val, list: id, placeholder: 'L, 1x2, XX/X., {piece}', oninput: (e: Event) => set((e.target as HTMLInputElement).value) }),
            h('datalist', { id }, [...new Set(names)].map((n) => h('option', { value: n }))));
        } else if (p.kind === 'table') {
          const tables = state.project.tables ?? [];
          input = h('select', { onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
            h('option', { value: '' }, tables.length ? '(pick)' : '(make one: Game tab › 🎲 Random tables)'),
            tables.map((t) => h('option', { value: t.name, selected: t.name === val }, t.name)));
        } else if (p.kind === 'sound') {
          input = soundPicker(val, set, p.blank ? `(${p.blank})` : '(pick)');
        } else if (p.kind === 'room') {
          input = h('select', { onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
            h('option', { value: '' }, '(pick)'),
            roomsOf(state.project).map((r) => h('option', { value: r.name, selected: r.name === val }, r.name)),
          );
        } else if (p.kind === 'object') {
          input = objectPicker(val, (v) => { set(v); changed('inspector'); }, p.blank ? `(${p.blank})` : '(pick)');
        } else if (p.kind === 'color') {
          input = h('input', { type: 'color', value: val || '#ffffff', oninput: (e: Event) => set((e.target as HTMLInputElement).value) });
        } else if (p.kind === 'outfit') {
          const names = outfitNames(!!obj.sprite.model?.ccbs?.male);
          input = h('select', { onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
            [['her own', obj.sprite.model?.ccbs?.male ? 'His own (as saved)' : 'Her own (as saved)'], ...names.map((n) => [n, n])].map(([v, label]) =>
              h('option', { value: v, selected: v === (val || 'her own') }, label)));
        } else if (p.kind === 'choice') {
          input = h('select', { onchange: (e: Event) => set((e.target as HTMLSelectElement).value) },
            (p.options ?? []).map(([v, label]) => h('option', { value: v, selected: v === (val || String(p.default)) }, label)));
        } else if (p.kind === 'code') {
          const code = withAutocomplete(h('textarea', { class: 'code', rows: 6, spellcheck: false, autocapitalize: 'off', autocorrect: 'off', value: val, oninput: (e: Event) => set((e.target as HTMLTextAreaElement).value) }) as HTMLTextAreaElement);
          // 💬 plain words in, code out
          input = h('div', { class: 'with-say' }, sayItBar(code, (v) => { code.value = v; set(v); }), code);
        } else if (p.key === 'condition') {
          // (a condition is code that can run long: a box that wraps and grows to show all of it, and no 🎲 --
          // a random number isn't a condition)
          const grow = (t: HTMLTextAreaElement) => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; };
          const box = h('textarea', {
            class: 'mono cond', rows: 1, value: val,
            spellcheck: false, autocapitalize: 'off', autocorrect: 'off',
            oninput: (e: Event) => { const t = e.target as HTMLTextAreaElement; grow(t); set(t.value); },
            // (Enter: done, not a new line)
            onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && !document.querySelector('.ac-list:not([hidden]) .ac-item')) { e.preventDefault(); (e.target as HTMLElement).blur(); } },
          }) as HTMLTextAreaElement;
          withAutocomplete(box);
          requestAnimationFrame(() => grow(box));
          input = h('div', { class: 'with-say' }, box, sayItBar(box, (v) => { box.value = v; grow(box); set(v); }, true));
        } else {
          const box = h('input', {
            value: val,
            spellcheck: false, autocapitalize: 'off', autocorrect: 'off',
            class: p.kind === 'expr' ? 'mono' : '',
            oninput: (e: Event) => set((e.target as HTMLInputElement).value),
          }) as HTMLInputElement;
          // (a number box can hold code too: game.vars.level * 2)
          if (p.kind === 'expr') withAutocomplete(box);
          // 🎲 a number box can be a random number between a min and a max
          input = p.kind === 'expr'
            ? h('div', { class: 'with-dice' }, box, h('button', {
              class: 'icon-btn dice', 'aria-label': 'Random number', title: 'Random number between a min and a max',
              onclick: () => askRandom(val, (code) => { (box as HTMLInputElement).value = code; set(code); }),
            }, '🎲'))
            : box;
        }
        const f = field(p.label, input);
        f.dataset.param = p.key;
        return f;
      }),
      def.params.some((p) => p.kind === 'expr' && p.key !== 'condition') && h('p', { class: 'hint tiny' }, 'Tip: number boxes also take code, like irandom(1, 5), self.vars.hp or game.varOf("Player", "hp"). 🎲 = a random number.'),
      h('div', { class: 'block-tools' },
        h('button', { class: 'icon-btn', onclick: () => moveBlock(-1), 'aria-label': 'Move up' }, '↑'),
        h('button', { class: 'icon-btn', onclick: () => moveBlock(1), 'aria-label': 'Move down' }, '↓'),
        !isStructural(action) && h('button', {
          class: 'icon-btn',
          'aria-label': 'Duplicate',
          title: section.length > 1 ? `Duplicate it with the ${section.length - 1} blocks inside` : 'Duplicate',
          onclick: () => { ev.actions.splice(sectionEnd(ev.actions, ai) + 1, 0, ...pasteCopies(section)); state.openBlocks.clear(); changed('inspector'); },
        }, '⧉'),
        !isStructural(action) && h('button', {
          class: 'icon-btn', 'aria-label': 'Copy', title: section.length > 1 ? `Copy it with the ${section.length - 1} blocks inside` : 'Copy: paste it into any event',
          onclick: () => { copyClip({ kind: 'blocks', items: pasteCopies(section), from: `${obj.name} › ${eventTitle(ev)}` }); toast(section.length > 1 ? `Copied ${section.length} blocks` : 'Copied the block'); changed('inspector'); },
        }, '📋'),
        clip?.kind === 'blocks' && h('button', {
          class: 'icon-btn', 'aria-label': 'Paste under it', title: `Paste ${clipCount(clip)} under this line`,
          onclick: () => {
            // (under an If's line and its "…and" / "…or" lines: at the top of what's inside it)
            let at = ai + 1;
            while (at < ev.actions.length && joinsAbove(ev.actions, at)) at++;
            ev.actions.splice(at, 0, ...pasteCopies(clip.items));
            state.openBlocks.clear(); changed('inspector'); toast(`Pasted ${clipCount(clip)}`);
          },
        }, '📥'),
        !isStructural(action) && h('button', {
          class: 'icon-btn' + (action.off ? ' on' : ''), 'aria-label': action.off ? 'Switch on' : 'Switch off',
          title: action.off ? 'Switch it on again' : section.length > 1 ? 'Switch it off, with the blocks inside (kept, not run)' : 'Switch it off (kept, not run)',
          onclick: () => { if (action.off) delete action.off; else action.off = true; changed('inspector'); },
        }, action.off ? '▶' : '⏸'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'icon-btn danger', 'aria-label': 'Delete block', onclick: () => {
          const r = deleteBlock(ev.actions, ai);
          state.openBlocks.clear(); changed('inspector');
          if (r.gone > 1) toast(r.withElse ? '🗑 Deleted the If, its Else and End if: the blocks inside always run now (↶ to undo)' : '🗑 Deleted it and its End: the blocks inside stay');
        } }, '🗑'),
      ),
    )
    : null;

  // ＋ and / ＋ or under the last line of an If: another check on the same If (a copy of this one, to change)
  const joinRow = IF_OPENERS.includes(action.block) && !joinsAbove(ev.actions, ai + 1)
    ? h('div', { class: 'join-row' }, (['and', 'or'] as const).map((j) => h('button', {
      class: 'join-btn', type: 'button', title: j === 'and' ? 'Both must be true' : 'Either one is enough',
      onclick: () => { ev.actions.splice(ai + 1, 0, { block: action.block, args: { ...JSON.parse(JSON.stringify(action.args)), join: j } }); changed('inspector'); },
    }, `＋ ${j}`)))
    : null;
  // ▾ an If / For each folds what's inside it
  const foldable = section.length > 1 && !asCheck;
  const foldBtn = foldable && h('button', {
    class: 'sec-fold' + (foldedInside !== undefined ? ' folded' : ''), type: 'button',
    'aria-label': foldedInside !== undefined ? `Show the ${foldedInside} blocks inside` : 'Fold the blocks inside', 'aria-expanded': String(foldedInside === undefined),
    onclick: (e: Event) => { e.stopPropagation(); setOpen(sectionKey(obj, ei, ai), foldedInside !== undefined); changed('inspector'); },
  }, foldedInside !== undefined ? `▸ ${foldedInside} inside` : '▾');
  return h('div', { class: 'block' + (open ? ' open' : '') + (action.args.join && joinsAbove(ev.actions, ai) ? ' joined' : '') + (action.off ? ' off' : notRunning ? ' inside-off' : ''), 'data-block': action.block, style: { '--cat': color, marginLeft: depth ? `${Math.min(depth, 4) * 14}px` : '' } as any },
    h('div', { class: 'block-head', onclick: toggle }, foldBtn, summary, h('button', { class: 'chev', type: 'button', 'aria-label': open ? 'Close its settings' : 'All its settings', 'aria-expanded': open ? 'true' : 'false', onclick: (e: Event) => { e.stopPropagation(); toggle(); } }, open ? '▾' : '▸')),
    fields,
    joinRow,
  );
}

/** ℹ️ A block's manual page: what it does, when to use it, the blocks that go with it, and the code it makes. */
export function openBlockInfo(id: string, action?: Action) {
  const def = BLOCK_MAP[id];
  if (!def) return;
  const info = blockHelp(id);
  const act: Action = action ?? { block: id, args: defaultArgs(def, state.project.objects[0]?.name ?? 'Thing') };
  let code = '';
  try { code = actionToCode(act); } catch { code = ''; }
  sheet(`ℹ️ ${def.label.replace(/\{(\w+)\}/g, '…')}`, h('div', { class: 'block-info' },
    h('div', { class: 'block-info-cat', style: { color: CATEGORY_COLORS[def.category] } }, def.category),
    h('p', { class: 'block-info-help' }, info?.help ?? ''),
    info?.more ? h('p', null, info.more) : null,
    def.params.length ? h('div', null,
      h('div', { class: 'section-title' }, 'Its boxes'),
      h('ul', { class: 'block-info-params' }, def.params.map((p) => h('li', null, h('b', null, p.label), p.kind === 'expr' ? ' — a number, or code' : p.kind === 'choice' ? ` — ${p.options?.map((o) => o[1]).join(' / ')}` : '')))) : null,
    info?.see?.length ? h('div', null,
      h('div', { class: 'section-title' }, 'Goes with'),
      h('div', { class: 'row-btns' }, info.see.filter((s) => BLOCK_MAP[s]).map((s) => h('button', { class: 'btn small', onclick: () => openBlockInfo(s) }, BLOCK_MAP[s].label.replace(/\{(\w+)\}/g, '…'))))) : null,
    h('div', { class: 'section-title' }, action ? 'The code this block makes' : 'The code it makes (with its starting values)'),
    h('pre', { class: 'code-view block-info-code' }, code),
    h('button', { class: 'btn small', onclick: () => { navigator.clipboard?.writeText(code).then(() => toast('Copied the code'), () => toast('Couldn’t copy')); } }, '📋 Copy the code'),
    h('p', { class: 'hint tiny' }, 'Use the code in a Custom code block to do the same thing — or change it to do more.'),
  ));
}

/**
 * Pop-up list of event types ("WHEN ..."), in groups like GameMaker's Add Event, each with a line on what it's for;
 * a search box finds one by any word.
 */
function openEventPicker(obj: ObjectDef, into?: { group: string; at: number }) {
  const add = (et: (typeof EVENT_TYPES)[number]) => {
    const ev: EventDef = { type: et.type, actions: [] };
    if (et.param) ev.param = et.param.kind === 'object' ? (state.project.objects.find((o) => o.id !== obj.id)?.name ?? '') : et.param.default;
    // (🗂 "＋ Add event to …" puts it at the end of that group)
    if (into) { ev.group = into.group; obj.events.splice(into.at, 0, ev); } else obj.events.push(ev);
    close();
    changed('inspector');
  };
  const has = new Set(obj.events.map((e) => e.type));
  const button = (et: (typeof EVENT_TYPES)[number]) => h('button', { class: 'pick event-pick' + (has.has(et.type) ? ' has' : ''), 'data-tut': `event-type:${et.type}`, 'data-find': `${et.label} ${et.help ?? ''} ${et.type}`.toLowerCase(), onclick: () => add(et) },
    h('span', null, `${et.icon} ${et.label}`), h('small', { class: 'when-' + (EVENT_WHEN[et.type] ?? 'once') }, whenText(et.type) + (et.help ? ` · ${et.help}` : '')));
  const grouped = new Set(EVENT_GROUPS.flatMap(([, ts]) => ts));
  const rest = EVENT_TYPES.filter((e) => !grouped.has(e.type));
  const body = h('div', { class: 'event-picker' },
    h('input', { class: 'event-find', placeholder: '🔍 Find an event (hold, drag, destroyed, key…)', oninput: (e: Event) => {
      const q = (e.target as HTMLInputElement).value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      body.querySelectorAll<HTMLElement>('.event-pick').forEach((b) => { b.style.display = q.every((w) => (b.dataset.find ?? '').includes(w)) ? '' : 'none'; });
      body.querySelectorAll<HTMLElement>('.event-group').forEach((g) => { g.style.display = [...g.querySelectorAll<HTMLElement>('.event-pick')].some((b) => b.style.display !== 'none') ? '' : 'none'; });
    } }),
    [...EVENT_GROUPS, ...(rest.length ? [['⚙️ Other', rest.map((e) => e.type)] as [string, string[]]] : [])].map(([name, types]) => h('div', { class: 'event-group' },
      h('div', { class: 'section-title small' }, name),
      h('div', { class: 'grid-list' }, types.map((t) => EVENT_MAP[t]).filter(Boolean).map(button)))),
  );
  const close = sheet('Add event — WHEN should blocks run?', body);
}

/** Pop-up block palette, grouped by category. */
function openPalette(obj: ObjectDef, ev: EventDef, at = ev.actions.length, check = false) {
  const firstOther = state.project.objects.find((o) => o.id !== obj.id)?.name ?? obj.name;
  openBlockPicker((b) => {
    const args = defaultArgs(b, firstOther);
    // 🧠 filled in for you: an object box starts on what you chose last time in this block (anywhere in the
    // project), or a good guess -- shooting picks something named like a bullet
    b.params.forEach((p) => {
      if (p.kind !== 'object') return;
      const used = state.project.objects.flatMap((o) => o.events.flatMap((e) => e.actions)).filter((a) => a.block === b.id && a.args[p.key]).map((a) => String(a.args[p.key]));
      const last = used[used.length - 1];
      const guess = /shoot/i.test(b.id) ? state.project.objects.find((o) => /bullet|shot|laser|arrow|missile|bolt|ball/i.test(o.name))?.name : undefined;
      if (last && state.project.objects.some((o) => last.split(',').map((n) => n.trim()).includes(o.name))) args[p.key] = last;
      else if (guess) args[p.key] = guess;
    });
    // (a distance check starts measuring to the nearest of something else)
    if (b.id === 'ifDistThen' && !args.to) args.to = `self.find('${firstOther}')`;
    // (an If starts on one of this node's own variables, or the game's -- "If Belly > 200" meant nothing in an ant game:
    // found playtesting; with none, the score)
    // (a Board box starts on a node that IS a board -- this one, or the first -- not the first node: found playtesting)
    const board = obj.grid ? obj : state.project.objects.find((o) => o.grid);
    if (board) for (const p of b.params) if (p.key === 'board' && p.kind === 'object' && p.blank === undefined) args.board = board.name;
    // (a currency box starts on the game's own: "food" was offered in a game whose money is coins -- found playtesting)
    const cur = state.project.currencies?.[0]?.name;
    if (cur) for (const p of b.params) if (p.key === 'currency' && p.default === 'food') args.currency = cur;
    if (b.id === 'ifThen') {
      const v = obj.vars?.[0]?.name ?? state.project.globals?.[0]?.name;
      if (v) { args.what = v; args.op = '>='; args.value = '1'; }
    }
    // Animation boxes start on this object's first animation
    // (smart picks: a "walk"/"run" animation for moving, a "still"/"idle" one for standing)
    const anims = animNamesOf(obj);
    const find = (re: RegExp) => anims.find((a) => re.test(a));
    b.params.forEach((p) => {
      if (p.kind !== 'anim') return;
      if (p.key === 'still') args[p.key] = find(/still|idle|stand/i) ?? '';
      else if (p.key === 'moving') args[p.key] = find(/walk|run|move/i) ?? anims[0] ?? '';
      else args[p.key] = anims[0] ?? '';
    });
    // (＋ Add condition: an If's End goes after all the event does, so all of it is inside the If)
    if (check && IF_OPENERS.includes(b.id)) ev.actions.splice(splitEvent(ev.actions).body, 0, { block: 'endIf', args: {} });
    ev.actions.splice(Math.min(at, ev.actions.length), 0, { block: b.id, args });
    changed('inspector');
  }, (id) => openBlockInfo(id), check ? { fits: isCheck, title: '＋ Add condition' } : undefined);
}

// ============================================================
// Code tab
// ============================================================
function renderCodeTab(body: HTMLElement, obj: ObjectDef) {
  mount(body,
    h('p', { class: 'hint' }, `This is the real JavaScript behind ${obj.name}'s blocks. Use "Turn into code" to edit an event as code.`),
    obj.events.length === 0 && !behaviourEvents(obj).length && !mechanicEvents(obj, state.project).length && h('p', { class: 'hint' }, 'No events yet.'),
    // 🧲 the events its behaviours make, read-only (to change them: ⇄ Turn into events, in its 🧲 Behaviours card)
    behaviourEvents(obj).map((ev) => h('div', { class: 'event' },
      h('div', { class: 'event-head' }, h('span', { class: 'event-title' }, `🧲 ${ev.group} › ${eventTitle(ev)}`)),
      h('pre', { class: 'code' }, eventToCode(ev)))),
    // 🧩 the events its LINKED mechanics make as the game starts, read-only (⇄ Turn into events in its 🧩 Mechanics card)
    mechanicEvents(obj, state.project).map((ev) => h('div', { class: 'event' },
      h('div', { class: 'event-head' }, h('span', { class: 'event-title' }, `🧩 ${ev.group} › ${eventTitle(ev)}`)),
      h('pre', { class: 'code' }, eventToCode(ev)))),
    obj.events.map((ev) => {
      const code = eventToCode(ev) || '// (no blocks yet)';
      const onlyCode = ev.actions.length === 1 && ev.actions[0].block === 'code';
      const offBlocks = offMask(ev.actions).filter((m, i) => m && !isStructural(ev.actions[i])).length;
      return h('div', { class: 'event' + (ev.off ? ' off' : '') },
        h('div', { class: 'event-head' },
          h('span', { class: 'event-title' }, `${ev.group ? `🗂 ${ev.group} › ` : ''}${eventTitle(ev)}`),
          ev.off && h('span', { class: 'off-tag' }, 'OFF'),
          h('span', { class: 'spacer' }),
          !onlyCode && h('button', {
            class: 'btn small',
            onclick: () => {
              if (!confirm(`Replace these blocks with one Custom code block? (You can still add blocks after.)${offBlocks ? `\n\n⏸ ${offBlocks === 1 ? 'The switched-off block is' : `The ${offBlocks} switched-off blocks are`} left out.` : ''}`)) return;
              turnIntoCode(ev);
              changed('inspector');
              toast('Turned into code ✏️');
            },
          }, 'Turn into code'),
        ),
        onlyCode
          ? (() => {
            const box = withAutocomplete(h('textarea', {
              class: 'code', rows: 10, spellcheck: false, autocapitalize: 'off', autocorrect: 'off',
              value: String(ev.actions[0].args.code ?? ''),
              oninput: (e: Event) => { ev.actions[0].args.code = (e.target as HTMLTextAreaElement).value; changed('scene'); },
            }) as HTMLTextAreaElement);
            return h('div', { class: 'with-say' }, sayItBar(box, (v) => { box.value = v; ev.actions[0].args.code = v; changed('scene'); }), box);
          })()
          : h('pre', { class: 'code' }, code),
        ev.off ? h('p', { class: 'hint tiny off-note' }, '⏸ Switched off: this event isn’t in the game.')
          : offBlocks ? h('p', { class: 'hint tiny off-note' }, `⏸ ${offBlocks === 1 ? '1 block is' : `${offBlocks} blocks are`} switched off and left out of the code.`) : null,
      );
    }),
    h('button', { class: 'btn', onclick: () => openSearch() }, '🔍 Search functions & blocks'),
    h('details', { class: 'card cheat' },
      h('summary', null, '📖 Code cheat sheet'),
      h('pre', { class: 'code' }, CHEAT_SHEET),
    ),
  );
}

const CHEAT_SHEET = `self.x, self.y, self.w, self.h   position & size
self.hspeed, self.vspeed         speed (pixels per frame)
self.direction, self.speed       GameMaker-style (0 = right, 90 = up)
self.angle                       image angle (rotation when drawn)
self.directionTo(x, y)
self.movingDirection()           way it's really moving (or null)
self.flipX, self.flipY           mirror (image_xscale / image_yscale = -1)
self.playAnim("walk")            sheet animation (sprite_index)
self.imageIndex, self.imageSpeed image_index / image_speed
self.xprevious, self.yprevious   position at start of frame
self.gravity                     pulls down each frame
self.vars.hp                     your own variables
self.color, self.emoji           looks
self.destroy()                   remove this
self.moveToward(x, y, step)
self.keepInside()
self.flash(0.3)

game.score, game.vars.level
game.hud = "Wave 2"              your own line at the top
self.vars.hp                      this one's variable
game.varOf("Player", "hp")        another node's (its start value if none)
game.setVarOf("Bug", "speed", 2)  set it on every Bug
irandom(1, 6)  random(0, 1)       random whole / any number
self.layer = 3                    draw on top of lower layers
game.width, game.height, game.time, dt
game.pointer.x / .y / .down      finger
game.joy.x / .y                  joystick (-1..1)
game.spawn("Bug", x, y)
game.count("Bug"), game.all("Bug")
game.nearest("Ant", self)
game.message("Hi!", 1.5)
game.beep(660, 0.1)
game.playSound("Coin"), game.stopSound()   🔊 your sounds
game.playMusic("Theme", 1), game.stopMusic(1)
game.volume = 0.5
game.camera.follow("Player")       🎥 a room bigger than the screen
game.camera.shake(8, 0.3), game.camera.zoom = 2
self.setAlarm(0, 2)               ⏰ "When alarm 0 rings"
self.burst("confetti")            ✨ sparks smoke hearts stars…
self.followPath("Path 1", 2, "loop")  🛤
self.onGround, game.tileAt(x, y)  🧱 tiles
game.gameOver("Text")
game.restart()
game.gotoRoom("Room 2"), game.nextRoom()
game.restartRoom(), game.win("Text")
game.room, game.roomNumber           this room
game.saveGame(), game.eraseSave()   💾 on this device
self.belly, self.addBelly(1)        a Character Builder character
game.pointDirection(x1, y1, x2, y2)
game.pointDistance(x1, y1, x2, y2)
game.lengthdirX(len, dir), game.lengthdirY(len, dir)
random(min, max)

🏷️ Nodes, IDs and 🌐 global
range                      my own variable (or self.range)
global.range += 10         the game's, shared by everything
Ship.range += 10           every Ship (reading: the first one's)
nearest(Ship).range        the nearest Ship's (farthest, randomOne)
Player_Ship1.hp            one placed copy, by its ID (Room › select it)
other.hp -= 1              the one I hit
global.debris = [Rock, Pebble]   a list of nodes…
nearest(global.debris)           …goes anywhere a node does

🎮 Player control (tick 🎮 Playable on a node)
player.hp                  the copy the player controls now
game.takeControl(Ship2)    control it (a node: its nearest; 'next')
game.controlStep(1)        the next playable (-1: previous)
self.isControlled          am I the one controlled?

GameMaker words that work as written
x, y, speed, direction, image_angle, visible
instance_destroy(), instance_exists(Ship), instance_number(Rock)
instance_nearest(x, y, Rock), instance_create_layer(x, y, 'Instances', Bullet)
place_meeting(x, y, Wall), distance_to_object(Rock)
point_distance, point_direction, lengthdir_x / _y
keyboard_check(vk_left), keyboard_check_pressed(ord('W'))
random_range, irandom_range, choose, clamp, lerp, show_debug_message

GameMaker → PocketForge
image_angle = direction   →  self.angle = self.direction
direction = image_angle   →  self.direction = self.angle

other   the thing touched (in "When touching")
return  stop running the rest of this event`;

// ============================================================
// Game tab
// ============================================================
function renderGameTab(body: HTMLElement) {
  const p = state.project;
  const st = p.settings;
  /** The game's screen made w × h: a room that was the old screen's size (none of its own) stays the screen's size. */
  const setShape = (w: number, hh: number) => { st.width = w; st.height = hh; changed('all'); };
  mount(body,
    // 🩺 the whole game checked (missing names, an If with no End, a win that can't happen…), each with its fix
    h('div', { class: 'row-btns game-check' },
      h('button', { class: 'btn', type: 'button', 'data-role': 'game-check', onclick: () => { void import('./checkerLink').then((m) => m.openGameCheck()); } }, '🩺 Check my game'),
      h('button', { class: 'btn', type: 'button', 'data-role': 'game-playtest', onclick: () => { void import('./checkerLink').then((m) => m.openGamePlaytest()); } }, '🤖 Playtest')),
    h('div', { class: 'card' },
      h('div', { class: 'section-title' }, '🎮 Game & screen'),
      field('Game name', h('input', { value: p.name, onchange: (e: Event) => { p.name = (e.target as HTMLInputElement).value || 'Untitled'; changed('all'); } })),
      // 📱 the game's shape: sideways or upright (its rooms grow with it where they were the screen's size)
      // (sideways, upright and square from this device's own screen: square is its short side, so it all fits)
      field('Screen shape', h('div', { class: 'shape-chips' },
        (() => {
          const [lo, hi] = deviceSides();
          return ([['🖥 Landscape', hi, lo], ['📱 Portrait', lo, hi], ['⬜ Square', lo, lo]] as const).map(([label, w, hh]) =>
            h('button', { class: 'btn small' + (st.width === w && st.height === hh ? ' active' : ''), title: `${w} × ${hh}`, onclick: () => setShape(w, hh) }, label, h('span', { class: 'hint tiny', style: { marginLeft: '4px' } }, `${w}×${hh}`)));
        })(),
        h('button', { class: 'btn small', title: 'Turn it: width and height swapped', onclick: () => setShape(st.height, st.width) }, '⇄ Turn'),
      )),
      // 📱 by device: this screen as it is (in points: the game already draws at the screen's full sharpness), or a
      // kind of device by its shape -- each the way the game is turned now
      (() => {
        const up = st.height >= st.width;
        const turned = (a: number, b: number): [number, number] => { const lo = Math.min(a, b), hi = Math.max(a, b); return up ? [lo, hi] : [hi, lo]; };
        const [dw, dh] = turned(...deviceSides());
        const kinds: [string, string, number, number][] = [
          ['📱 This device', `${dw} × ${dh}`, dw, dh],
          ['iPhone', '19.5 : 9', ...turned(430, 932)],
          ['iPad', '4 : 3', ...turned(768, 1024)],
          ['🖥 PC / TV', '16 : 9', ...turned(540, 960)],
        ];
        return field('By device', h('div', { class: 'shape-chips' }, kinds.map(([label, ratio, w, hh]) =>
          h('button', { class: 'btn small' + (st.width === w && st.height === hh ? ' active' : ''), title: `${w} × ${hh}`, onclick: () => setShape(w, hh) },
            label, h('span', { class: 'hint tiny', style: { marginLeft: '4px' } }, ratio)))));
      })(),
      // 📺 the screen it is made for, apart from the camera view (width × height just below)
      field('📺 Screen size (made for)', h('div', { class: 'row2' },
        h('input', { type: 'number', inputmode: 'numeric', 'data-role': 'game-screen-width', value: (st.screen ?? st).width, onchange: (e: Event) => { st.screen = { width: Math.max(100, Number((e.target as HTMLInputElement).value) || st.width), height: (st.screen ?? st).height }; changed('scene'); } }),
        h('input', { type: 'number', inputmode: 'numeric', 'data-role': 'game-screen-height', value: (st.screen ?? st).height, onchange: (e: Event) => { st.screen = { width: (st.screen ?? st).width, height: Math.max(100, Number((e.target as HTMLInputElement).value) || st.height) }; changed('scene'); } }))),
      h('div', { class: 'hint tiny' }, st.screen && (st.screen.width !== st.width || st.screen.height !== st.height) ? `Its camera view (below) is ${st.width} × ${st.height}: how much it shows, scaled to that screen.` : 'The camera view (below) is the same size as the screen: change it to show more or less at once.'),
      h('div', { class: 'section-title small' }, '🎥 Camera view size'),
      h('div', { class: 'row2' },
        field('Width', h('input', { type: 'number', inputmode: 'numeric', value: st.width, onchange: (e: Event) => {
          const w = Math.max(100, Number((e.target as HTMLInputElement).value) || 800);
          // (🔒: the height follows, keeping the shape)
          if (st.lockShape) st.height = Math.max(100, Math.round(w * st.height / st.width));
          st.width = w; changed(st.lockShape ? 'all' : 'scene');
        } })),
        field('Height', h('input', { type: 'number', inputmode: 'numeric', value: st.height, onchange: (e: Event) => {
          const hh = Math.max(100, Number((e.target as HTMLInputElement).value) || 400);
          if (st.lockShape) st.width = Math.max(100, Math.round(hh * st.width / st.height));
          st.height = hh; changed(st.lockShape ? 'all' : 'scene');
        } })),
      ),
      h('label', { class: 'field check' },
        h('input', { type: 'checkbox', checked: !!st.lockShape, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) st.lockShape = true; else delete st.lockShape; changed('scene'); } }),
        h('span', null, `🔒 Lock the shape (${ratioText(st.width, st.height)}): width and height change together`)),
      field('📱 Held', h('select', { 'data-role': 'game-hold', onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value as 'sideways' | 'upright' | 'either' | ''; if (v) st.hold = v; else delete st.hold; changed('scene'); } },
        ([['', `by its shape (${st.width >= st.height ? 'sideways' : 'upright'})`], ['sideways', 'sideways'], ['upright', 'upright'], ['either', 'either way']] as const)
          .map(([v, l]) => h('option', { value: v, selected: (st.hold ?? '') === v }, l)))),
      field('On another shape of screen', h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value as 'exact' | 'more' | 'crop'; if (v === 'exact') delete st.fit; else st.fit = v; changed('scene'); } },
        ([['exact', 'keep it exact (bars beside it)'], ['ui', 'keep it exact, 📌 UI on the whole screen'], ['more', 'show more of the room (no bars)'], ['crop', 'fill the screen (trim the edges)']] as const)
          .map(([v, l]) => h('option', { value: v, selected: (st.fit ?? 'exact') === v }, l)))),
      st.fit === 'ui' && h('p', { class: 'hint tiny' }, 'The game keeps its shape; its 📌 screen UI (score, buttons, panels) is laid out on the whole screen, the bars around the game too — put the controls there. The room’s 🖼 UI tool shows a phone’s screen around the game to place them on.'),
      field('Background', h('input', { type: 'color', value: st.background, oninput: (e: Event) => { st.background = (e.target as HTMLInputElement).value; changed('scene'); } })),
      h('label', { class: 'field check' },
        h('input', { type: 'checkbox', checked: st.showScore, onchange: (e: Event) => { st.showScore = (e.target as HTMLInputElement).checked; changed('scene'); } }),
        h('span', null, 'Show score'),
      ),
      h('label', { class: 'field check' },
        h('input', { type: 'checkbox', 'data-tut': 'set-best', checked: !!st.bestScore, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) st.bestScore = true; else delete st.bestScore; changed('scene'); } }),
        h('span', null, '🏆 Keep a best score (saved on this device, shown beside the score)'),
      ),
      field('Score is called', h('input', { value: st.scoreLabel ?? '', placeholder: 'Score', onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value.trim(); if (v) st.scoreLabel = v; else delete st.scoreLabel; changed('scene'); } })),
      h('label', { class: 'field check' },
        h('input', { type: 'checkbox', checked: !!st.showMasks, onchange: (e: Event) => { st.showMasks = (e.target as HTMLInputElement).checked; changed('scene'); } }),
        h('span', null, 'Show collision masks while playing (red)'),
      ),
      h('label', { class: 'field check' },
        h('input', { type: 'checkbox', checked: !!st.friendlyFire, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) st.friendlyFire = true; else delete st.friendlyFire; changed('scene'); } }),
        h('span', null, '🤝 Friendly fire: shots and attacks hurt their own team too (a node’s team: its variable team, or a lane fighter’s side). A weapon’s 🔫 or a node’s ❤️ own choice wins.'),
      ),
      // 🎱 physics: its engine, its pull, the most bodies at once
      field('🎱 Physics engine', h('select', { 'data-role': 'game-physics', onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; const p = { ...(st.physics ?? {}) }; if (v === 'advanced') p.engine = 'advanced'; else delete p.engine; if (Object.keys(p).length) st.physics = p; else delete st.physics; changed('scene'); } },
        ([['simple', '⚡ Simple: our own, fast — hundreds of balls (a falling box rolls as a ball)'], ['advanced', '🧱 Advanced: Box2D — boxes tumble, stack and spin (heavier)']] as const)
          .map(([v, l]) => h('option', { value: v, selected: (st.physics?.engine ?? 'simple') === v }, l)))),
      h('div', { class: 'row2' },
        field('🎱 Gravity (px a frame²)', h('input', { type: 'number', inputmode: 'decimal', step: 'any', value: st.physics?.gravity ?? 0.4, onchange: (e: Event) => { const n = Number((e.target as HTMLInputElement).value); const p = { ...(st.physics ?? {}) }; if (Number.isFinite(n) && n !== 0.4) p.gravity = Math.max(-5, Math.min(5, n)); else delete p.gravity; if (Object.keys(p).length) st.physics = p; else delete st.physics; changed('scene'); } })),
        field('🎱 Most bodies at once', h('input', { type: 'number', inputmode: 'numeric', value: st.physics?.most ?? 600, onchange: (e: Event) => { const n = Math.floor(Number((e.target as HTMLInputElement).value)); const p = { ...(st.physics ?? {}) }; if (n > 0 && n !== 600) p.most = Math.min(5000, n); else delete p.most; if (Object.keys(p).length) st.physics = p; else delete st.physics; changed('scene'); } })),
      ),
      h('p', { class: 'hint tiny' }, '🎱 For the 🎱 Physics body behaviour and blocks: balls, pegs, ramps, cups, marble runs. A copy past the most isn’t made, so a phone keeps up.'),
      // ⏱ frames a second
      h('label', { class: 'field check' },
        h('input', { type: 'checkbox', checked: !!st.showFps, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) st.showFps = true; else delete st.showFps; changed('scene'); } }),
        h('span', null, '⏱ Show FPS while playing (now · average · slow moments)'),
      ),
      field('⏱ FPS at most', h('select', { 'data-role': 'game-fps', onchange: (e: Event) => { const v = Number((e.target as HTMLSelectElement).value); if (v === 30 || v === 60) st.fpsCap = v; else delete st.fpsCap; changed('scene'); } },
        ([[0, 'as many as the screen shows (60, or 120 on some)'], [60, '60'], [30, '30 (saves battery)']] as const)
          .map(([v, l]) => h('option', { value: v, selected: (st.fpsCap ?? 0) === v }, l)))),
      // 🔔 the iPhone's Silent switch
      h('label', { class: 'field check' },
        h('input', { type: 'checkbox', checked: st.silentSound !== false, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) delete st.silentSound; else st.silentSound = false; changed('scene'); } }),
        h('span', null, '🔔 Play sound even when an iPhone is on Silent (the game’s own 🔇 mute still wins)'),
      ),
      h('label', { class: 'field check' },
        h('input', { type: 'checkbox', checked: !!st.autoQuality, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) st.autoQuality = true; else delete st.autoQuality; changed('all'); } }),
        h('span', null, `⏬ Automatic quality: when FPS stays under ${st.autoQualityBelow ?? 40}, particles and 3D models get lighter until it recovers (game.quality)`),
      ),
      st.autoQuality ? field('…under FPS', h('input', { type: 'number', inputmode: 'numeric', value: st.autoQualityBelow ?? 40, onchange: (e: Event) => { const n = Number((e.target as HTMLInputElement).value); if (n > 0 && n !== 40) st.autoQualityBelow = n; else delete st.autoQualityBelow; changed('all'); } })) : null,
      // ❤️ lives and health
      h('div', { class: 'row2' },
        field('❤️ Lives', h('input', { 'data-tut': 'set-lives', type: 'number', inputmode: 'numeric', placeholder: 'none', value: st.lives ?? '', onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value.trim(); if (v === '') delete st.lives; else st.lives = Math.max(0, Math.round(Number(v) || 0)); changed('scene'); } })),
        field('Health max', h('input', { type: 'number', inputmode: 'numeric', value: st.healthMax ?? 100, onchange: (e: Event) => { const n = Number((e.target as HTMLInputElement).value); if (n > 0 && n !== 100) st.healthMax = n; else delete st.healthMax; changed('scene'); } })),
      ),
      h('label', { class: 'field check' },
        h('input', { type: 'checkbox', checked: !!st.showHealth, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) st.showHealth = true; else delete st.showHealth; changed('scene'); } }),
        h('span', null, '💚 Show a health bar (game.health; at 0 “When health runs out” rings)'),
      ),
      field('🗺 Minimap', h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value as any; if (v) st.minimap = v; else delete st.minimap; changed('scene'); } },
        ([['', 'none'], ['tl', 'top left'], ['tr', 'top right'], ['bl', 'bottom left'], ['br', 'bottom right']] as const).map(([v, l]) => h('option', { value: v, selected: (st.minimap ?? '') === v }, l)))),
      h('label', { class: 'field check' },
        h('input', { type: 'checkbox', checked: !!st.saveScore, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) st.saveScore = true; else delete st.saveScore; changed('scene'); } }),
        h('span', null, '💾 Save the score on this device (it always carries from room to room)'),
      ),
      h('label', { class: 'field check' },
        h('input', { type: 'checkbox', checked: !!st.saveRoom, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) st.saveRoom = true; else delete st.saveRoom; changed('scene'); } }),
        h('span', null, '💾 Start again at the last room reached'),
      ),
      h('button', { class: 'btn small', onclick: () => { if (confirm(`Erase what "${p.name}" saved on this device? The next play starts fresh.`)) { try { localStorage.removeItem(saveKey(p.name)); } catch { /* fine */ } toast('Saved game erased'); } } }, '🗑 Erase saved game (this device)'),
      field('🎥 3D models seen from (the game’s; a room or a model may have its own)', h('select', {
        onchange: (e: Event) => {
          // every live model's camera at once, its box reshaped to fit (its longer side kept)
          const v = Number((e.target as HTMLSelectElement).value);
          st.view3d = v;
          import('./liveModelPanel').then((m) => m.setAllViews(v));
        },
      }, ([[0, 'Side (platformer)'], [30, 'Three-quarter (¾)'], [55, 'High angle'], [90, 'Top-down']] as const).map(([v, label]) =>
        h('option', { value: v, selected: (st.view3d ?? 0) === v }, label)))),
    ),
    roomCard(),
    rulesCard(),
    controlsCard(),
    soundsCard(),
    storiesCard(),
    tablesCard(),
    itemsCard(),
    recipesCard(),
    currenciesCard(),
    // 🐚 the Game Shell's: theme, profile save, stats, upgrade tree, equipment, summons, levels, goals, idle
    ...shellCards(),
    shapesCard(),
    actionsCard(),
    controlCard(),
    varsCard('🌐 Global variables', 'Shared by everything (global.name — or just its name), carried from room to room, and set back to these when the game starts or restarts. A list holds nodes too: [Rock, Pebble]. 💾 = saved on this device: the next play starts at the value it had.', () => (p.globals ??= []), () => { if (!p.globals?.length) delete p.globals; }, undefined, 'game'),
    ...[...new Set(nameClashes(p).map((c) => c.node))].map((n) => clashNote(n)),
    h('p', { class: 'hint' }, `Tip: 800 × 400 fits an iPhone held sideways, 400 × 800 held upright (📱 Portrait). This game is ${st.height > st.width ? 'upright' : st.height === st.width ? 'square' : 'sideways'}: played on a phone held the other way, it shows a hint to turn it.`),
    h('p', { class: 'hint' }, `Nodes: ${p.objects.length} · Rooms: ${roomsOf(p).length} · Placed: ${allPlaced(p).length} · Images: ${p.assets.filter((a) => a.mime.startsWith('image/')).length} · Sounds: ${p.assets.filter((a) => a.mime.startsWith('audio/')).length}`),
  );  // ▸ the cards fold (kept on this device): the game's own card starts open, a card in use starts open
  foldCards(body, 'game', (t) => t.includes('Game & screen') || t.includes('This room') || t.includes('Controls') || (t.includes('Random tables') && !!p.tables?.length) || (t.includes('Item types') && !!p.items?.length) || (t.includes('Recipes') && !!p.recipes?.length) || (t.includes('Currencies') && !!p.currencies?.length) || (t.includes('Shapes') && !!p.shapes?.length) || (t.includes('Game variables') && !!p.globals?.length) || (t.includes('Actions') && !!p.settings.actions?.length) || (t.includes('Stories') && !!p.stories?.length) || (t.includes('Win & lose') && (!!p.rules || roomsOf(p).some((r) => !!r.rules))) || shellInUse(p, t));
  gameSections(body);
}

/** 🐚 A shell card in use starts open. */
function shellInUse(p: Project, t: string): boolean {
  return (t.includes('Theme') && !!p.theme) || (t.includes('Profile save') && !!p.profile?.on) || (t.includes('Stats') && !!p.stats?.length)
    || (t.includes('Upgrade tree') && !!p.upgrades?.length) || (t.includes('Equipment slots') && !!p.slots?.length) || (t.includes('Summons') && !!p.summons?.length)
    || (t.includes('Levels') && !!p.levels?.length) || (t.includes('Daily goals') && !!p.goals?.length) || (t.includes('Idle rewards') && !!p.idle);
}

// ============================================================
// 💬 Stories (Game tab)
// ============================================================
function storiesCard() {
  const p = state.project;
  const stories = (p.stories ??= []);
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '💬 Stories'),
    h('p', { class: 'hint tiny' }, 'Captions and dialogue in a box at the bottom: a name, the text typing out, and a picture or a live 3D character beside it. Play one with the "Play story" block; "When a story ends" can lead on (to the next room…).'),
    stories.map((st, i) => h('div', { class: 'var-row' },
      h('button', { class: 'btn small', style: { flex: '1', textAlign: 'left' }, onclick: () => storySheet(st) }, `💬 ${st.name} · ${st.lines.length} line${st.lines.length === 1 ? '' : 's'}`),
      h('button', { class: 'icon-btn', 'aria-label': 'Delete', onclick: () => { if (confirm(`Delete the story "${st.name}"?`)) { stories.splice(i, 1); if (!stories.length) delete p.stories; changed('inspector'); } } }, '🗑'),
    )),
    h('button', { class: 'btn small', onclick: () => {
      let n = stories.length + 1; while (stories.some((s) => s.name === `Story ${n}`)) n++;
      const st: Story = { id: uid(), name: `Story ${n}`, lines: [{ speaker: '', text: 'Once upon a time…' }] };
      stories.push(st); changed('inspector'); storySheet(st);
    } }, '＋ Story'),
  );
}

/** A story's lines, each with its speaker, text, picture (an image, or a live 3D object close up), side and colour. */
function storySheet(st: Story) {
  const p = state.project;
  const box = h('div', { class: 'story-edit' });
  const images = p.assets.filter((a) => a.mime.startsWith('image/'));
  const models = p.objects.filter((o) => o.sprite.shape === 'model' && o.sprite.model);
  const draw = () => mount(box,
    field('Name', h('input', { value: st.name, onchange: (e: Event) => { const n = (e.target as HTMLInputElement).value.trim() || st.name; for (const o of p.objects) for (const ev of o.events) { if (ev.type === 'storyEnd' && ev.param === st.name) ev.param = n; for (const a of ev.actions) if (a.block === 'playStory' && a.args.story === st.name) a.args.story = n; } st.name = n; changed('inspector'); } })),
    h('label', { class: 'field check' }, h('input', { type: 'checkbox', checked: st.pause !== false, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) delete st.pause; else st.pause = false; changed('inspector'); } }),
      h('span', null, 'Pause the game while it plays (tap to go on). Off: captions go on by themselves while it plays.')),
    st.lines.map((line, i) => h('div', { class: 'card story-line' },
      h('div', { class: 'row2' },
        field('Who', h('input', { value: line.speaker ?? '', placeholder: '(nobody)', onchange: (e: Event) => { line.speaker = (e.target as HTMLInputElement).value || undefined; changed('inspector'); } })),
        field('Name colour', h('input', { type: 'color', value: line.colour ?? '#ffd166', oninput: (e: Event) => { line.colour = (e.target as HTMLInputElement).value; changed('inspector'); } })),
      ),
      h('label', { class: 'field' }, h('span', null, `Line ${i + 1}`), h('textarea', { rows: 2, value: line.text, onchange: (e: Event) => { line.text = (e.target as HTMLTextAreaElement).value; changed('inspector'); } })),
      h('div', { class: 'row2' },
        field('Picture', h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; delete line.image; delete line.live; if (v.startsWith('img:')) line.image = v.slice(4); else if (v.startsWith('live:')) line.live = v.slice(5); changed('inspector'); draw(); } },
          h('option', { value: '' }, '(none)'),
          images.map((a) => h('option', { value: 'img:' + a.id, selected: line.image === a.id }, '🖼 ' + a.name)),
          models.map((o) => h('option', { value: 'live:' + o.name, selected: line.live === o.name }, '🧍 ' + o.name + ' (live)')),
        )),
        field('Side', h('select', { onchange: (e: Event) => { line.side = (e.target as HTMLSelectElement).value as 'left' | 'right'; changed('inspector'); } },
          h('option', { value: 'left', selected: line.side !== 'right' }, 'Left'), h('option', { value: 'right', selected: line.side === 'right' }, 'Right'))),
      ),
      line.live && idleFields(line, 'close'),
      h('div', { class: 'story-line-tools' },
        i > 0 && h('button', { class: 'icon-btn', title: 'Earlier', onclick: () => { st.lines.splice(i - 1, 0, st.lines.splice(i, 1)[0]); changed('inspector'); draw(); } }, '↑'),
        h('button', { class: 'icon-btn', title: 'Copy', onclick: () => { st.lines.splice(i + 1, 0, JSON.parse(JSON.stringify(line))); changed('inspector'); draw(); } }, '⧉'),
        st.lines.length > 1 && h('button', { class: 'icon-btn', title: 'Delete', onclick: () => { st.lines.splice(i, 1); changed('inspector'); draw(); } }, '🗑'),
      ),
    )),
    h('button', { class: 'btn small', onclick: () => { const last = st.lines[st.lines.length - 1]; st.lines.push({ speaker: last?.speaker, text: '', image: last?.image, live: last?.live, side: last?.side, colour: last?.colour }); changed('inspector'); draw(); } }, '＋ Line'),
  );
  draw();
  sheet(`💬 ${st.name}`, box, { wide: true });
}

/**
 * 🧍 Idle motion sliders (amount 0..100 %, speed): on a story line's live portrait ('close': with how close), or on a
 * live 3D object itself.
 */
export function idleFields(target: { idle?: IdleMotion; closeUp?: number }, mode: 'close' | 'object', live?: { ccbs?: boolean }) {
  const idle = () => (target.idle ??= {});
  const slider = (label: string, key: keyof IdleMotion, max = 1, step = 0.05, unit = '%', k = 100) => {
    const v = (target.idle?.[key] as number | undefined) ?? (key === 'speed' ? 1 : 0);
    const fmt = (n: number) => (unit === '×' ? n.toFixed(1) : String(Math.round(n * k)));
    const out = h('span', { class: 'hint tiny' }, ` ${fmt(v)}${unit}`);
    return h('label', { class: 'field' }, h('span', null, label, out), h('input', {
      type: 'range', min: 0, max, step, value: v,
      oninput: (e: Event) => { const n = Number((e.target as HTMLInputElement).value); (idle() as any)[key] = n; out.textContent = ` ${fmt(n)}${unit}`; changed('scene'); },
    }));
  };
  // 🦴 a live 3D model: its body parts on its skeleton, each its own amount and speed — or its whole picture, as an image
  if (live && mode === 'object') {
    const box = h('div', { class: 'idle-fields' });
    const draw = () => {
      const m = target.idle;
      const parts = m?.mode !== 'picture' && (m?.mode === 'parts' || !!m?.parts);
      const pick = (label: string, on: boolean, go: () => void) => h('button', { class: 'chip' + (on ? ' chip-on' : ''), onclick: () => { go(); changed('scene'); draw(); } }, label);
      const partRow = (id: PartName, label: string) => {
        const p = target.idle?.parts?.[id] ?? {};
        const amt = p.amount ?? 0, spd = p.speed ?? 1;
        const set = (k: 'amount' | 'speed', n: number) => { const all = (idle().parts ??= {}); all[id] = { ...all[id], [k]: n }; idle().mode = 'parts'; changed('scene'); };
        const ao = h('span', { class: 'hint tiny' }, ` ${Math.round(amt * 100)}%`), so = h('span', { class: 'hint tiny' }, ` ${spd.toFixed(1)}×`);
        return h('div', { class: 'part-row' },
          h('span', { class: 'part-name' }, label),
          h('label', { class: 'field' }, h('span', null, 'Amount', ao), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: amt, oninput: (e: Event) => { const n = Number((e.target as HTMLInputElement).value); ao.textContent = ` ${Math.round(n * 100)}%`; set('amount', n); } })),
          h('label', { class: 'field' }, h('span', null, 'Speed', so), h('input', { type: 'range', min: 0.2, max: 3, step: 0.1, value: spd, oninput: (e: Event) => { const n = Number((e.target as HTMLInputElement).value); so.textContent = ` ${n.toFixed(1)}×`; set('speed', n); } })),
        );
      };
      box.replaceChildren(
        h('div', { class: 'chips' },
          pick('🦴 Body parts', parts, () => { idle().mode = 'parts'; if (!idle().parts) idle().parts = { head: { amount: 0.5 }, torso: { amount: 0.4 }, arms: { amount: 0.3 } }; }),
          pick('🖼 Whole picture', !parts, () => { idle().mode = 'picture'; })),
        parts
          ? h('div', null,
              h('div', { class: 'hint tiny' }, 'Each part moves on the model’s own skeleton, at its own pace, while it stands still (eases out as it walks). Needs a rigged human.'),
              PART_NAMES.filter((p) => !p.ccbsOnly || live.ccbs).map((p) => partRow(p.id, p.label)),
              live.ccbs && h('div', { class: 'hint tiny' }, 'Belly & breasts: her own springs, given a little bounce now and then (more amount: more often).'),
              slider('All speed', 'speed', 3, 0.1, '×', 1))
          : h('div', null,
              h('div', { class: 'hint tiny' }, '🧍 The whole picture moves, as an image does:'),
              slider('Sway', 'sway'), slider('Bob', 'bob'), slider('Breathe', 'breathe'), slider('Lean', 'lean'), slider('Look around', 'look'),
              slider('Speed', 'speed', 3, 0.1, '×', 1)),
      );
    };
    draw();
    return box;
  }
  return h('div', { class: 'idle-fields' },
    mode === 'close' && (() => {
      const v = target.closeUp ?? 1;
      const out = h('span', { class: 'hint tiny' }, ` ${Math.round(v * 100)}%`);
      return h('label', { class: 'field' }, h('span', null, 'Close-up', out), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: v, oninput: (e: Event) => { target.closeUp = Number((e.target as HTMLInputElement).value); out.textContent = ` ${Math.round(target.closeUp * 100)}%`; changed('scene'); } }));
    })(),
    h('div', { class: 'hint tiny' }, mode === 'close' ? '🧍 Idle motion for this line (left at 0: the node’s own):' : '🧍 Idle motion while it stands still (eases out as it moves):'),
    slider('Sway', 'sway'), slider('Bob', 'bob'), slider('Breathe', 'breathe'), slider('Lean', 'lean'), slider('Look around', 'look'),
    slider('Speed', 'speed', 3, 0.1, '×', 1),
  );
}
