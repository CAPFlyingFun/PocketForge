// editor/roomStage.ts
// ------------------------------------------------------------
// 🎮 THE ROOM IS THE WORKSPACE (on a phone): what floats over the room instead of docks round it.
//   • a strip of round tool buttons down the left (✋ Move, ＋ Place, ⤢ Size, ▦ Tiles, 〰 Path, ⋯ the rest),
//     that folds to one button;
//   • a tray of the nodes along the bottom (📁 Nodes: folders and search, ＋ New, a card for each node with how many
//     are in this room) — tap one to pick it, then ＋ Place to put copies in; it folds away too;
//   • a toolbar that floats by the copy you pick (🎨 Look, 🎮 Controls, 🧲 Behaviours, 📍 Points, 🔗 Joints,
//     📊 Stats, ⚡ Events, 🎥 Camera, ⋯ More), over it or under it -- never on it -- and, with several picked
//     (a long press adds one), ⧉ Copy, 🔒 Lock, 🗑 Delete for all of them;
//   • held upright, a card for the picked copy over the tray (its x, y, turn, layer, 🔒, Edit node).
// Each button opens the same panels as before (the inspector, as a drawer), so there's one of everything.
// ------------------------------------------------------------
import { h, menu, mount, toast } from '../ui';
import type { Instance, ObjectDef } from '../types';
import { changed, editRoom, pickedIds, state, type Tool } from './state';
import type { SceneView } from './sceneView';
import { sizeOf } from './sceneView';
import { hasOwn, resetAllOwn } from '../copies';
import { uid } from '../sample';
import { view3dOf } from '../scene3d';
import { groundAt as tileGroundAt, tileDefs } from '../tiles';
import { terrainHeight } from '../terrain';
import { readings, setHeight } from '../placement';

/** What the stage asks of the editor round it. */
export interface StageHooks {
  scene: SceneView;
  /** The inspector, as a drawer (sideways) or the sheet pulled up (upright), at the card whose title holds this. */
  openPanel(card?: string, opts?: { thisCopy?: boolean }): void;
  /** ⚡ The node's events, big. */
  openEvents(): void;
  /** 📁 All the nodes: folders, subfolders, search. */
  openNodes(): void;
  /** 🎥 This room's camera. */
  openCamera(): void;
  /** ＋ A new node. */
  addNode(): void;
  /** Change the tool (the editor redraws its toolbar). */
  setTool(t: Tool): void;
  /** The tools' own extras (UI, terrain, 3D…): the ⋯ menu's items. */
  moreTools?(anchor: HTMLElement): void;
  /** 🛠 Tools (v2.4): one button over the room, a sheet of every tool. */
  openTools?(anchor: HTMLElement): void;
  /** 💬 Ask (v2.4): Say it and the Forge Assistant, one button. */
  ask?(): void;
  /** 💬 Say it 2's box, made for the room (editor/sayBox.ts): opened at the room's top by its 💬 button. */
  sayBox?(): HTMLElement;
  /** 🧭 The Forge Assistant, opened (or brought back) by its 🧭 button. */
  assistant?(): void;
}

const KEPT = 'pocketforge-stage';
type Kept = { strip?: boolean; tray?: boolean; bar?: boolean };
const kept = (): Kept => { try { return JSON.parse(localStorage.getItem(KEPT) ?? '{}') ?? {}; } catch { return {}; } };
const keep = (k: Kept) => { try { localStorage.setItem(KEPT, JSON.stringify({ ...kept(), ...k })); } catch { /* not kept */ } };

/** A node's little picture for its card: its emoji, its colour, or its picture. */
export function nodeIcon(o: ObjectDef): HTMLElement {
  const s = o.sprite;
  if (s.shape === 'emoji') return h('span', { class: 'tray-ico' }, s.emoji || '❓');
  // (🧊 a 3D model: its own snapshot, small; an older model with none keeps the stand-in)
  if (s.shape === 'model') {
    const box = h('span', { class: 'tray-ico' }, s.model?.thumb ? h('img', { src: s.model.thumb, alt: '' }) : '🧍');
    // (no snapshot yet: the real model is loaded and pictured, and the picture swapped in when it is ready)
    if (!s.model?.thumb) void import('./liveModelPanel').then((m) => m.pictureOfNode(o)).then((url) => { if (url) box.replaceChildren(h('img', { src: url, alt: '' })); });
    return box;
  }
  if (s.shape === 'none') return h('span', { class: 'tray-ico' }, '👻');
  const asset = s.assetId ? state.project.assets.find((a) => a.id === s.assetId) : undefined;
  if (asset && (s.shape === 'image' || s.shape === 'sheet')) return h('span', { class: 'tray-ico' }, h('img', { src: asset.dataUrl, alt: '' }));
  return h('span', { class: 'tray-ico' }, h('i', { class: 'tray-swatch' + (s.shape === 'circle' ? ' round' : ''), style: { background: s.color } }));
}

/** ⧉ Copies of the picked copies, a little to the right and down (their own settings with them; new IDs). */
export function duplicatePicked() {
  const room = editRoom(), ids = pickedIds();
  if (!ids.length) return;
  const step = state.snap ? 20 : 16;
  const made = ids.map((id) => room.scene.find((i) => i.id === id)).filter((i): i is Instance => !!i).map((i) => {
    const c: Instance = JSON.parse(JSON.stringify(i));
    c.id = uid(); delete c.name; delete c.locked;
    c.x += step; c.y += step;
    if (c.at) delete c.at;
    return c;
  });
  room.scene.push(...made);
  state.selectedIds = made.map((c) => c.id);
  state.selectedInstanceId = made[made.length - 1]?.id ?? null;
  changed('scene');
  toast(made.length === 1 ? '⧉ Copied' : `⧉ ${made.length} copied`, 1200);
}

/** 🔒 Lock the picked copies (or unlock them, if they're all locked). */
export function lockPicked() {
  const room = editRoom(), list = pickedIds().map((id) => room.scene.find((i) => i.id === id)).filter((i): i is Instance => !!i);
  if (!list.length) return;
  const all = list.every((i) => i.locked);
  for (const i of list) { if (all) delete i.locked; else i.locked = true; }
  changed('scene');
  toast(all ? '🔓 Unlocked' : `🔒 Locked: it stays put (tap 🔓 to move it again)`, 1500);
}

/** 🗑 Delete the picked copies. */
export function deletePicked() {
  const room = editRoom(), ids = new Set(pickedIds());
  if (!ids.size) return;
  room.scene = room.scene.filter((i) => !ids.has(i.id));
  state.selectedInstanceId = null; state.selectedIds = [];
  changed('scene');
}

/** Make the stage: it sits over the room (`wrap`), and `draw()` brings it up to date. */
export function roomStage(wrap: HTMLElement, hooks: StageHooks) {
  const k = kept();
  let stripOpen = k.strip !== false, trayOpen = k.tray !== false, barOpen = k.bar !== false;
  const stage = h('div', { class: 'stage' });
  const strip = h('div', { class: 'stage-strip' });
  const tray = h('div', { class: 'stage-tray' });
  const bar = h('div', { class: 'stage-bar' });
  const card = h('div', { class: 'stage-card' });
  // 💬 Say it over the room (its box at the top, opened by its button) and 🧭 the Forge Assistant: round buttons at
  // the bottom right, over the nodes
  const dock = h('div', { class: 'stage-say', 'data-role': 'stage-say' });
  const fabs = h('div', { class: 'stage-fabs' });
  let sayOpen = false;
  function toggleSay(open = !sayOpen) {
    sayOpen = open && !!hooks.sayBox;
    dock.classList.toggle('on', sayOpen);
    if (sayOpen) {
      if (!dock.firstChild) dock.append(hooks.sayBox!(), h('button', { class: 'stage-say-x', type: 'button', 'aria-label': 'Close Say it', onclick: () => toggleSay(false) }, '✕'));
      requestAnimationFrame(() => dock.querySelector<HTMLInputElement>('input')?.focus());
    }
    drawFabs();
    fit();
  }
  function drawFabs() {
    // (v2.4: one 💬 Ask -- Say it and the Forge Assistant behind it)
    if (hooks.ask) {
      mount(fabs, h('button', { class: 'stage-tool fab ask5' + (sayOpen ? ' on' : ''), title: 'Ask: 💬 Say it, or 🧭 the Forge Assistant', 'aria-label': 'Ask', 'data-role': 'fab-say', 'data-tut': 'say-it', onclick: () => (sayOpen ? toggleSay(false) : hooks.ask!()) },
        h('span', { class: 'st-ico' }, '💬'), h('span', { class: 'st-cap' }, 'Ask')));
      return;
    }
    mount(fabs,
      hooks.sayBox ? h('button', { class: 'stage-tool fab' + (sayOpen ? ' on' : ''), title: 'Say it: tell it what you want', 'aria-label': 'Say it', 'data-role': 'fab-say', 'data-tut': 'say-it', onclick: () => toggleSay() }, h('span', { class: 'st-ico' }, '💬'), h('span', { class: 'st-cap' }, 'Say it')) : null,
      hooks.assistant ? h('button', { class: 'stage-tool fab', title: 'Forge Assistant', 'aria-label': 'Forge Assistant', 'data-role': 'fab-assistant', 'data-tut': 'assistant', onclick: () => hooks.assistant!() }, h('span', { class: 'st-ico' }, '🧭'), h('span', { class: 'st-cap' }, 'Forge')) : null,
    );
  }
  // (v2.4: no tray of nodes -- they're in 📁 Library -- and no card for the picked copy: it's in 🔧 Inspector)
  stage.append(strip, bar, dock, fabs);
  wrap.append(stage);

  const tool = (t: Tool, icon: string, label: string, tut?: string) => h('button', {
    class: 'stage-tool' + (state.tool === t ? ' on' : ''), title: label, 'aria-label': label, ...(tut ? { 'data-tut': tut } : {}),
    onclick: () => hooks.setTool(t),
  }, h('span', { class: 'st-ico' }, icon));

  /** (v2.4) The one 🛠 Tools button: the tool in use shown on it (✋ Move: plain 🛠 Tools). */
  const TOOL_LOOK: Record<Tool, [string, string]> = { move: ['🛠', 'Tools'], place: ['＋', 'Place'], scale: ['⤢', 'Size'], tiles: ['▦', 'Tiles'], path: ['〰', 'Paths'], terrain: ['⛰', 'Terrain'], ui: ['🖼', 'UI'] };
  function drawStrip() {
    if (hooks.openTools) {
      const [ico, word] = TOOL_LOOK[state.tool] ?? TOOL_LOOK.move;
      const node = state.tool === 'place' ? state.project.objects.find((o) => o.id === state.selectedObjectId) : undefined;
      strip.classList.remove('folded');
      strip.replaceChildren(h('button', {
        class: 'stage-tools' + (state.tool !== 'move' ? ' on' : ''), 'data-role': 'tools', title: 'Tools: what your finger does in the room', 'aria-label': 'Tools',
        onclick: (e: Event) => hooks.openTools!(e.currentTarget as HTMLElement),
      }, node ? nodeIcon(node) : h('span', { class: 'st-ico' }, ico), h('span', { class: 'st-cap' }, word)));
      return;
    }
    strip.classList.toggle('folded', !stripOpen);
    strip.replaceChildren(
      ...(stripOpen ? [
        tool('move', '✋', 'Move and pick'),
        tool('place', '＋', state.project.objects.find((o) => o.id === state.selectedObjectId) ? `Place ${state.project.objects.find((o) => o.id === state.selectedObjectId)!.name}` : 'Place'),
        tool('scale', '⤢', 'Size'),
        tool('tiles', '▦', 'Tiles'),
        tool('path', '〰', 'Paths'),
        h('button', { class: 'stage-tool' + (['terrain', 'ui'].includes(state.tool) ? ' on' : ''), title: 'More tools', 'aria-label': 'More tools', onclick: (e: Event) => hooks.moreTools?.(e.currentTarget as HTMLElement) }, h('span', { class: 'st-ico' }, '⋯')),
      ] : []),
      h('button', { class: 'stage-fold', title: stripOpen ? 'Fold the tools' : 'The tools', 'aria-label': stripOpen ? 'Fold the tools' : 'Show the tools',
        onclick: () => { stripOpen = !stripOpen; keep({ strip: stripOpen }); drawStrip(); } }, stripOpen ? '‹' : '🛠'),
    );
  }

  function drawTray() {
    const room = editRoom();
    tray.classList.toggle('folded', !trayOpen);
    const count = (o: ObjectDef) => room.scene.filter((i) => i.objectId === o.id).length;
    tray.replaceChildren(
      h('button', { class: 'tray-fold', title: trayOpen ? 'Fold the nodes away' : 'The nodes', 'aria-label': trayOpen ? 'Fold the nodes away' : 'Show the nodes', onclick: () => { trayOpen = !trayOpen; keep({ tray: trayOpen }); drawTray(); } }, trayOpen ? '▾' : '▴ Nodes'),
      ...(trayOpen ? [
        h('button', { class: 'tray-btn', title: 'All the nodes: folders and search', onclick: () => hooks.openNodes() }, h('b', null, '📁 Nodes'), h('small', null, `${state.project.objects.length}`)),
        h('button', { class: 'tray-btn tray-new', 'data-tut': 'tray-new', onclick: () => hooks.addNode() }, h('b', null, '＋'), h('small', null, 'New')),
        h('div', { class: 'tray-cards' }, state.project.objects.map((o) => h('button', {
          class: 'tray-card' + (o.id === state.selectedObjectId ? ' on' : ''), 'data-node': o.name,
          title: `${o.name}: tap to pick it (then ＋ Place), tap again to edit it`,
          onclick: () => {
            // (picked already: its panel; else picked, and ＋ Place puts it in)
            if (o.id === state.selectedObjectId && !state.selectedInstanceId) { hooks.openPanel('Name & look'); return; }
            state.selectedObjectId = o.id; state.selectedInstanceId = null; state.selectedIds = [];
            changed('selection');
          },
        }, nodeIcon(o), h('span', { class: 'tray-txt' }, h('b', null, o.name), h('small', null, `${count(o)} here`))))),
      ] : []),
    );
    // (the picked node's card in sight)
    requestAnimationFrame(() => tray.querySelector('.tray-card.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  }

  const barBtn = (icon: string, label: string, act: (e: Event) => void, tut?: string) => h('button', { class: 'bar-btn', title: label, 'aria-label': label, ...(tut ? { 'data-tut': tut } : {}), onclick: (e: Event) => act(e) }, h('span', { class: 'bar-ico' }, icon), h('span', { class: 'bar-lbl' }, label));

  /** 📍 X / Y / ° (and Z in a 3D room): where it is and how it's turned. Shows the numbers; tap one to type a new one (like Blender). */
  function readout(inst: Instance, obj: ObjectDef): HTMLElement {
    const room = editRoom();
    const is3d = !!room.view3d?.on;
    const { w, h: hh } = sizeOf(inst, obj);
    const ground = () => { const gx = inst.x + w / 2, gy = inst.y + hh / 2; return Math.max(terrainHeight(room.terrain, gx, gy), tileGroundAt(room.tiles, tileDefs(state.project.tiles), gx, gy, view3dOf(room).wall)); };
    const r1 = (v: number) => Math.round(v * 10) / 10;
    const cell = (name: string, shown: number, unit: string, commit: (v: number) => void) => {
      const box = h('button', { class: 'ro-cell', 'data-ro': name, 'aria-label': `${name}: ${shown}${unit}. Tap to type a number`, onclick: () => {
        const inp = h('input', { class: 'ro-in', type: 'number', inputmode: 'decimal', step: 'any', value: shown, 'aria-label': name }) as HTMLInputElement;
        let done = false;
        const finish = (save: boolean) => { if (done) return; done = true; const v = Number(inp.value); if (save && inp.value.trim() !== '' && Number.isFinite(v)) commit(v); else drawBar(); };
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
        inp.addEventListener('blur', () => finish(true));
        box.replaceChildren(h('span', { class: 'ro-n' }, name), inp);
        inp.focus(); inp.select();
      } }, h('span', { class: 'ro-n' }, name), h('span', { class: 'ro-v' }, `${shown}${unit}`));
      return box;
    };
    const ang = inst.own?.angle ?? 0;
    return h('div', { class: 'stage-readout', 'data-role': 'readout' },
      cell('X', r1(inst.x), '', (v) => { inst.x = v; changed('all'); }),
      cell('Y', r1(inst.y), '', (v) => { inst.y = v; changed('all'); }),
      ...(is3d ? [cell('Z', r1(readings(inst, ground()).agl), '', (v) => { setHeight(inst, v); changed('all'); })] : []),
      cell('°', r1(ang), '°', (v) => { const a = ((v % 360) + 360) % 360; if (a) (inst.own ??= {}).angle = a; else if (inst.own) { delete inst.own.angle; if (!Object.keys(inst.own).length) delete inst.own; } changed('all'); }));
  }

  function drawBar() {
    const ids = pickedIds();
    const room = editRoom();
    const one = ids.length === 1 ? room.scene.find((i) => i.id === ids[0]) : undefined;
    const obj = one && state.project.objects.find((o) => o.id === one.objectId);
    // (v2.4: one copy's settings are in 🔧 Inspector -- the bar is for several picked at once)
    const show = ids.length > 0 && (state.tool === 'move' || state.tool === 'scale');
    // (…and one copy still gets a small bar of its own: ⟲ ⟳ to turn it, 🔧 for the rest -- a turn is a tap away, not a trip to the inspector)
    const compact = ids.length === 1 && !!hooks.openTools;
    bar.classList.toggle('on', show);
    if (!compact || ids.length !== 1) bar.classList.remove('has-readout');
    if (!show) { bar.replaceChildren(); card.classList.remove('on'); return; }
    if (ids.length > 1) {
      const all = ids.map((id) => room.scene.find((i) => i.id === id)).filter((i): i is Instance => !!i);
      bar.classList.remove('mini');
      bar.replaceChildren(
        h('span', { class: 'bar-count' }, `☑ ${ids.length} picked`),
        barBtn('⧉', 'Copy', duplicatePicked),
        barBtn(all.every((i) => i.locked) ? '🔓' : '🔒', all.every((i) => i.locked) ? 'Unlock' : 'Lock', lockPicked),
        barBtn('🗑', 'Delete', () => { if (confirm(`Delete these ${ids.length} copies?`)) deletePicked(); }),
        barBtn('✕', 'Unpick', () => { state.selectedIds = []; state.selectedInstanceId = null; changed('selection'); }),
      );
    } else if (one && obj && compact) {
      bar.classList.remove('mini');
      bar.classList.add('has-readout');
      bar.replaceChildren(readout(one, obj), barBtn('⟲', `Turn left ${turnStep()}°`, () => turnOne(one, turnStep())), barBtn('⟳', `Turn right ${turnStep()}°`, () => turnOne(one, -turnStep())),
        barBtn('🔧', 'Its settings', () => hooks.openPanel('Name & look')));
    } else if (one && obj) {
      bar.classList.toggle('mini', !barOpen);
      bar.replaceChildren(...(!barOpen
        ? [barBtn('⟲', 'Turn left', () => turnOne(one, turnStep())), barBtn('⟳', 'Turn right', () => turnOne(one, -turnStep())),
           h('button', { class: 'bar-btn bar-open', title: 'Its toolbar', onclick: () => { barOpen = true; keep({ bar: true }); drawBar(); } }, h('span', { class: 'bar-ico' }, '🧰'), h('span', { class: 'bar-lbl' }, one.name ?? obj.name))]
        : [
          barBtn('⟲', 'Turn left', () => turnOne(one, turnStep())),
          barBtn('⟳', 'Turn right', () => turnOne(one, -turnStep())),
          barBtn('🎨', 'Look', () => hooks.openPanel('Name & look'), 'bar-look'),
          barBtn('🎮', 'Controls', () => hooks.openPanel('Playable')),
          barBtn('🧲', 'Behaviours', () => hooks.openPanel('Behaviours')),
          barBtn('📍', 'Points', () => hooks.openPanel('Pivot & points')),
          barBtn('🔗', 'Joints', () => hooks.openPanel('Joint')),
          // 🎯 its collision mask (box, ellipse, precise) a tap away, as its look is
          barBtn('🎯', 'Collision', () => hooks.openPanel('Collision mask'), 'bar-collision'),
          barBtn('📊', 'Stats', () => hooks.openPanel('Variables')),
          barBtn('⚡', 'Events', () => hooks.openEvents(), 'bar-events'),
          barBtn('🎥', 'Camera', () => hooks.openCamera()),
          barBtn('⋯', 'More', (e: Event) => {
            menu((e.currentTarget as HTMLElement) ?? bar, [
              { label: '📐 Its size, turn & layer', action: () => hooks.openPanel('its own') },
              '-',
              { label: '⧉ Copy it', action: duplicatePicked },
              { label: one.locked ? '🔓 Unlock' : '🔒 Lock it in place', action: lockPicked },
              ...(hasOwn(one, obj) ? [{ label: `↺ All of it back to ${obj.name}`, action: () => { resetAllOwn(one); changed('all'); } }] : []),
              '-',
              { label: '🗑 Delete it', danger: true, action: deletePicked },
              { label: '– Fold this toolbar', action: () => { barOpen = false; keep({ bar: false }); drawBar(); } },
            ]);
          }),
        ]));
    }
    place();
    drawCard(one, obj);
  }

  /** The toolbar by the picked copies: over them if there's room, else under them; never on them, never off the screen. */
  function place() {
    if (!bar.classList.contains('on')) return;
    const ids = pickedIds();
    const boxes = ids.map((id) => hooks.scene.screenBox(id)).filter((b): b is NonNullable<typeof b> => !!b);
    if (!boxes.length) return;
    const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
    const x1 = Math.max(...boxes.map((b) => b.x + b.w)), y1 = Math.max(...boxes.map((b) => b.y + b.h));
    const W = wrap.clientWidth, H = wrap.clientHeight, ins = hooks.scene.insets;
    // (between the tools and a drawer: as wide as there's room for, scrolling sideways past that)
    const lo = ins.l + 4, hi = W - ins.r - 6;
    bar.style.maxWidth = `${Math.max(120, hi - lo)}px`;
    const bw = bar.offsetWidth, bh = bar.offsetHeight;
    // (room kept for the turn handle over it, and the ID under it)
    const gapUp = 44, gapDown = 34;
    const left = Math.max(lo, Math.min(hi - bw, (x0 + x1) / 2 - bw / 2));
    const trayTop = tray.classList.contains('folded') ? H : H - tray.offsetHeight - 8;
    // (never over the room's own row -- the room picker and its ⋯ -- where that sits over the room)
    const row = wrap.parentElement?.querySelector<HTMLElement>('.scene-toolbar');
    const rowBottom = row && row.offsetParent ? row.getBoundingClientRect().bottom - wrap.getBoundingClientRect().top : 0;
    const minTop = Math.max(6, rowBottom + 4);
    let top = y0 - gapUp - bh;
    if (top < minTop) top = y1 + gapDown;
    if (top + bh > trayTop) top = Math.max(minTop, Math.min(trayTop - bh, y0 - gapUp - bh));
    bar.style.left = `${left}px`;
    bar.style.top = `${top}px`;
  }

  /** ⟲ ⟳ Turn the picked copy a step (15°): its own turn, as 🔹 This copy › Turned sets it (nothing else moves). */
  /** One ⟲ ⟳ step: the Turn snap (Off steps 1°). */
  function turnStep() { return state.turnSnap || 1; }
  function turnOne(inst: Instance, d: number) {
    const a = (((inst.own?.angle ?? 0) + d) % 360 + 360) % 360;
    if (a) (inst.own ??= {}).angle = a; else if (inst.own) { delete inst.own.angle; if (!Object.keys(inst.own).length) delete inst.own; }
    changed('all');
  }

  /** Upright: the picked copy's card over the tray (its place, turn, layer, 🔒, and Edit node). */
  function drawCard(one?: Instance, obj?: ObjectDef) {
    card.classList.toggle('on', !!(one && obj));
    if (!one || !obj) { card.replaceChildren(); return; }
    const { w, h: hh } = sizeOf(one, obj);
    const chip = (label: string, val: string, act: () => void) => h('button', { class: 'card-chip', onclick: act }, h('small', null, label), h('b', null, val));
    card.replaceChildren(
      h('div', { class: 'card-top' },
        h('b', null, one.name ?? obj.name),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn small card-edit', onclick: () => hooks.openPanel('Name & look') }, '🎨 Look')),
      h('div', { class: 'card-chips' },
        chip('X', String(Math.round(one.x)), () => hooks.openPanel('Where it goes')),
        chip('Y', String(Math.round(one.y)), () => hooks.openPanel('Where it goes')),
        chip('Size', `${Math.round(w)}×${Math.round(hh)}`, () => hooks.openPanel('its own')),
        h('span', { class: 'card-turn' },
          h('button', { class: 'card-chip', 'aria-label': `Turn left ${turnStep()} degrees`, onclick: () => turnOne(one, turnStep()) }, h('b', null, '⟲')),
          chip('Turn', `${one.own?.angle ?? 0}°`, () => hooks.openPanel('its own')),
          h('button', { class: 'card-chip', 'aria-label': `Turn right ${turnStep()} degrees`, onclick: () => turnOne(one, -turnStep()) }, h('b', null, '⟳'))),
        chip('Layer', String(one.own?.layer ?? obj.layer ?? 0), () => hooks.openPanel('its own')),
        h('button', { class: 'card-chip card-lock' + (one.locked ? ' on' : ''), title: one.locked ? 'Unlock it' : 'Lock it in place', 'aria-label': one.locked ? 'Unlock' : 'Lock', onclick: lockPicked }, one.locked ? '🔒' : '🔓')),
    );
  }

  /** 🎮 The room fitted into what the stage leaves clear: right of the tools, over the tray, under the floating
   *  toolbar, left of an open drawer. */
  function fit() {
    const on = getComputedStyle(stage).display !== 'none';
    const tb = wrap.parentElement?.querySelector<HTMLElement>('.scene-toolbar');
    const floatTop = !!tb && getComputedStyle(tb).position === 'absolute';
    const drawer = document.querySelector<HTMLElement>('.layout.docks-room.drawer-open > .insp-sheet');
    // (the floating chips at the top don't take room: they sit over the room's edge)
    void floatTop;
    // (v2.4: 🛠 Tools beside the room, or over it -- whichever leaves the room bigger: a wide room on a phone held
    // upright has room to spare over it, a tall one beside it)
    let side = stripOpen || hooks.openTools ? strip.offsetWidth + 12 : 0, over = 0;
    if (hooks.openTools && side) {
      const room = editRoom(), st = state.project.settings;
      const RW = Math.max(1, room.width ?? st.width), RH = Math.max(1, room.height ?? st.height);
      const W = wrap.clientWidth, H = wrap.clientHeight, up = strip.offsetHeight + 12;
      if (Math.min(W / RW, (H - up) / RH) > Math.min((W - side) / RW, H / RH)) { over = up; side = 0; }
    }
    const ins = on ? {
      l: side,
      t: Math.max(over, sayOpen ? dock.offsetHeight + 8 : 0),
      r: drawer && getComputedStyle(drawer).position === 'absolute' ? drawer.offsetWidth : 0,
      b: tray.offsetHeight + 14,
    } : { l: 0, t: 0, r: 0, b: 0 };
    const was = hooks.scene.insets;
    if (ins.l !== was.l || ins.t !== was.t || ins.r !== was.r || ins.b !== was.b) { hooks.scene.insets = ins; hooks.scene.draw(); }
  }

  hooks.scene.onDrawn = () => place();
  new ResizeObserver(() => { fit(); place(); }).observe(wrap);

  return {
    el: stage,
    /** Brought up to date after a change. */
    draw() { drawStrip(); drawTray(); drawBar(); drawFabs(); fit(); },
    /** The room fitted again (a drawer opened or closed). */
    fit,
    /** 💬 Say it's box over the room, opened or closed (no argument: the other way). */
    toggleSay,
  };
}
