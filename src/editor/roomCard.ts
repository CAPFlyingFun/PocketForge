// roomCard.ts
// ------------------------------------------------------------
// 🚪 THE ROOM YOU'RE EDITING and 🎥 ITS CAMERA, and 🕹 THE GAME'S CONTROLS, in one place each (the Game tab):
//   - the room: its size, background, and its transition, music and 3D (their sheets);
//   - its camera: what it follows, North up / Node up, zoom and its range, smoothness, kept inside the edges,
//     👀 look-ahead, and what the PLAYER may do with it -- 🤏 pinch to zoom, ✌️ two fingers to look round;
//   - the controls: every 🕹 joystick and 🔘 button on its screen, every 🎮 action and its inputs, and who's
//     🎮 playable -- each a tap away from its settings.
// (The room's ⋯ menu › 📐 Size & camera opens the same settings in a sheet.)
// ------------------------------------------------------------

import { h } from '../ui';
import type { Room, UiNode } from '../types';
import { changed, editRoom, state } from './state';
import { addUiPiece, BUTTON_JOBS } from './uiPanel';
import { newUiNode } from '../uiNodes';
import { openControlKits } from './controlKits';
import { gameView } from '../views';
import { viewPick } from './viewPick';

/** (the room's other sheets, opened from here: set by the editor) */
export const roomSheets: { transition?: (r: Room) => void; loading?: (r: Room) => void; music?: (r: Room) => void; threeD?: (r: Room) => void; toRoom?: () => void } = {};

const lab = (label: string, input: HTMLElement) => h('label', { class: 'field' }, h('span', null, label), input);
const tick = (label: string, on: boolean, set: (v: boolean) => void) =>
  h('label', { class: 'field check' }, h('input', { type: 'checkbox', checked: on, onchange: (e: Event) => set((e.target as HTMLInputElement).checked) }), h('span', null, label));

/** 📐 A room's size and 🎥 its camera's settings (the Game tab's card, and the ⋯ menu's sheet). `again`: drawn again. */
export function roomCameraFields(room: Room, again: () => void): HTMLElement {
  const st = state.project.settings;
  const cam = (room.camera ??= {});
  const save = (whole = false) => { if (!Object.keys(cam).length) delete room.camera; changed('scene'); if (whole) again(); };
  const num = (label: string, v: number, set: (n: number) => void, opts: { min?: number; max?: number; step?: number } = {}) => lab(label,
    h('input', { type: 'number', inputmode: 'decimal', step: opts.step ?? 1, min: opts.min ?? 0, max: opts.max, value: v, onchange: (e: Event) => { set(Number((e.target as HTMLInputElement).value)); save(); } }));
  const preset = (k: number) => h('button', { class: 'btn small', onclick: () => { room.width = st.width * k; room.height = st.height * (k > 2 ? 2 : 1); save(true); } }, `${k}× wide${k > 2 ? ', 2× tall' : ''}`); // (it says the height too: "3× wide" made a room twice as tall, found playtesting)
  const zlo = cam.zoomMin ?? 0.25, zhi = cam.zoomMax ?? 4;
  return h('div', null,
    h('p', { class: 'hint tiny' }, `The camera view is ${st.width} × ${st.height}. A room bigger than it scrolls: the camera shows a part of it, following what you pick. In the scene, the yellow dashed box is what the screen shows as the room starts.`),
    h('div', { class: 'row2' },
      num('Room width', room.width ?? st.width, (n) => { if (n > st.width) room.width = Math.round(n); else delete room.width; }, { min: st.width, step: 10 }),
      num('Room height', room.height ?? st.height, (n) => { if (n > st.height) room.height = Math.round(n); else delete room.height; }, { min: st.height, step: 10 }),
    ),
    h('div', { class: 'row-btns' }, preset(2), preset(3), preset(4), h('button', { class: 'btn small', onclick: () => { delete room.width; delete room.height; save(true); } }, 'Camera view size')),
    h('div', { class: 'section-title small' }, '🎥 Camera'),
    lab('🎥 Follows', h('select', { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v) cam.follow = v; else delete cam.follow; save(true); } },
      h('option', { value: '' }, '(nothing: it stays put)'),
      h('option', { value: '@player', selected: cam.follow === '@player' }, '🎮 the one the player controls'),
      state.project.objects.map((o) => h('option', { value: o.name, selected: cam.follow === o.name }, o.name)))),
    lab('🧭 Turns', h('select', { onchange: (e: Event) => { if ((e.target as HTMLSelectElement).value === 'node') cam.turn = 'node'; else delete cam.turn; save(); } },
      h('option', { value: 'north', selected: cam.turn !== 'node' }, 'North up (the room stays as it is)'),
      h('option', { value: 'node', selected: cam.turn === 'node' }, 'Node up (turns so what it follows points up)'))),
    h('div', { class: 'row2' },
      num('🔍 Zoom (1 = screen)', cam.zoom ?? 1, (n) => { if (n && n !== 1) cam.zoom = Math.max(zlo, Math.min(zhi, n)); else delete cam.zoom; }, { min: 0.1, max: 8, step: 0.25 }),
      num('Smooth (0 snaps – 0.95)', cam.smooth ?? 0.85, (n) => { if (n !== 0.85) cam.smooth = Math.max(0, Math.min(0.98, n)); else delete cam.smooth; }, { min: 0, max: 0.98, step: 0.05 }),
    ),
    h('div', { class: 'row2' },
      num('Zoom: closest out', zlo, (n) => { if (n && n !== 0.25) cam.zoomMin = Math.max(0.1, Math.min(4, n)); else delete cam.zoomMin; }, { min: 0.1, max: 4, step: 0.05 }),
      num('closest in', zhi, (n) => { if (n && n !== 4) cam.zoomMax = Math.max(0.25, Math.min(8, n)); else delete cam.zoomMax; }, { min: 0.25, max: 8, step: 0.25 }),
    ),
    cam.follow ? num('👀 Look-ahead (frames; 0 none)', cam.ahead ?? 0, (n) => { if (n > 0) cam.ahead = Math.min(120, n); else delete cam.ahead; }, { min: 0, max: 120, step: 5 })
      : h('div', { class: 'row2' },
        num('Starts at x', cam.x ?? 0, (n) => { if (n) cam.x = n; else delete cam.x; }, { step: 10 }),
        num('y', cam.y ?? 0, (n) => { if (n) cam.y = n; else delete cam.y; }, { step: 10 })),
    tick('🧱 Kept inside the room’s edges (off: it can show past them)', cam.edges !== false, (v) => { if (v) delete cam.edges; else cam.edges = false; save(); }),
    h('div', { class: 'section-title small' }, '👆 What the player can do with it'),
    tick('🤏 Pinch to zoom (within the range above)', !!cam.pinch, (v) => { if (v) cam.pinch = true; else delete cam.pinch; save(); }),
    tick(cam.follow ? '✌️ Two fingers drag to look round (it eases back when let go)' : '✌️ Two fingers drag to move the camera', !!cam.look, (v) => { if (v) cam.look = true; else delete cam.look; save(); }),
    h('p', { class: 'hint tiny' }, '🔘 Buttons (UI tool › ＋ 🔘 Button) can turn it, zoom it in / out and re-centre it with no event. Blocks change it too (the Camera blocks); code: game.camera.zoom = 2, game.camera.turn = \'node\', game.camera.recentre().'),
  );
}

/** 🚪 The room you're editing: its size and camera, background, and its other sheets. */
export function roomCard(): HTMLElement {
  const room = editRoom(), p = state.project;
  const again = () => changed('inspector');
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, `🚪 This room: ${room.name} & 🎥 camera`),
    h('p', { class: 'hint tiny' }, 'The room picked above the scene (🚪). Its ⋯ menu has the same, and more rooms.'),
    lab('🎨 Background', h('input', { type: 'color', value: room.background ?? p.settings.background, oninput: (e: Event) => { room.background = (e.target as HTMLInputElement).value; changed('scene'); } })),
    // 🎥 the camera angle its live 3D models are seen from, over the game's (views.ts) -- shown once it has any
    p.objects.some((o) => o.sprite.shape === 'model' && o.sprite.model) && lab('🎥 3D models seen from', viewPick(room.viewAngle, { ...gameView(p), name: 'the game' },
      (v) => { if (v === undefined) delete room.viewAngle; else room.viewAngle = v; changed('scene'); again(); }, 'room-view')),
    h('div', { class: 'row-btns' },
      roomSheets.transition && h('button', { class: 'btn small', onclick: () => roomSheets.transition!(room) }, '🎬 Transition…'),
      roomSheets.loading && h('button', { class: 'btn small', onclick: () => roomSheets.loading!(room) }, '⏳ Loading screen…'),
      roomSheets.music && h('button', { class: 'btn small', onclick: () => roomSheets.music!(room) }, `🎵 Music${room.music ? `: ${room.music}` : '…'}`),
      roomSheets.threeD && h('button', { class: 'btn small', onclick: () => roomSheets.threeD!(room) }, `🧊 3D${room.view3d?.on ? ' (on)' : '…'}`)),
    roomCameraFields(room, again),
  );
}

/** 🕹 The game's controls in one place: joysticks and buttons on this room's screen, actions, and who's playable. */
export function controlsCard(): HTMLElement {
  const p = state.project, room = editRoom();
  const pieces = (room.ui ?? []).filter((n) => n.kind === 'stick' || n.kind === 'button');
  // (to the 🖼 UI tool, the piece selected, its settings showing; held upright, the 🚪 Room tab)
  const toUi = () => { state.tool = 'ui'; state.tab = 'object'; roomSheets.toRoom?.(); };
  const edit = (n: UiNode) => { toUi(); state.uiSel = { owner: 'room', id: n.id }; changed('all'); };
  const add = (kind: 'stick' | 'button') => { toUi(); addUiPiece(kind, newUiNode); };
  const jobName = (n: UiNode) => { const d = n.does; if (!d) return ''; const j = BUTTON_JOBS.find(([k]) => k === d.job)?.[1] ?? d.job; return d.job === 'action' ? `holds ${d.name || '(no action yet)'}` : j.replace(/^\S+\s/, ''); };
  const upName = { screen: 'up the screen', room: 'room north', node: 'its front' } as const;
  const acts = p.settings.actions ?? [];
  const playable = p.objects.filter((o) => o.playable);
  const cam = room.camera ?? {};
  return h('div', { class: 'card' },
    h('div', { class: 'section-title' }, '🕹 Controls'),
    h('p', { class: 'hint tiny' }, `Everything the player touches or presses, in ${room.name}. Tap one to change it.`),
    pieces.length
      ? pieces.map((n) => h('button', { class: 'ui-pick control-row', onclick: () => edit(n) },
        n.kind === 'stick' ? `🕹 ${n.name}` : `🔘 ${n.name} ${n.text ?? ''}`,
        h('span', { class: 'hint tiny' }, n.kind === 'stick'
          ? ` ${n.stick?.name || 'left'} stick · ${n.stick?.mode === 'floating' ? 'floating' : 'fixed'} · up: ${upName[n.stick?.up ?? 'screen']}${n.stick?.binds?.length ? ` · 🎛 ${n.stick.binds.length}` : ''}`
          : ` ${jobName(n)}`)))
      : h('p', { class: 'hint tiny' }, 'No 🕹 joysticks or 🔘 buttons placed here: a game whose blocks use a joystick gets the automatic ones (the left and right of the screen).'),
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn small', onclick: () => add('stick') }, '＋ 🕹 Joystick'),
      h('button', { class: 'btn small', onclick: () => add('button') }, '＋ 🔘 Button'),
      h('button', { class: 'btn small primary', onclick: () => openControlKits() }, '🎮 Add controls for…')),
    h('div', { class: 'section-title small' }, '👆 Touches on nodes'),
    (() => {
      const t = (p.settings.touch ??= {});
      const num = (label: string, v: number, set: (n: number) => void, step = 1) => lab(label, h('input', { type: 'number', inputmode: 'decimal', step, value: v, onchange: (e: Event) => { set(Number((e.target as HTMLInputElement).value)); changed('scene'); } }));
      // (a line each: side by side, at a phone's width their labels ran over one another -- found playtesting)
      return h('div', null,
        num('Still a tap / hold within (px; further: a drag)', t.tolerance ?? 10, (n) => { if (n > 0 && n !== 10) t.tolerance = n; else delete t.tolerance; }),
        num('Double tap: taps within (s)', t.doubleGap ?? 0.35, (n) => { if (n > 0 && n !== 0.35) t.doubleGap = n; else delete t.doubleGap; }, 0.05),
        tick('A touch on a node is its alone (not a screen tap, swipe or hold too)', t.consume !== false, (v) => { if (v) delete t.consume; else t.consume = false; changed('scene'); }),
        h('p', { class: 'hint tiny' }, 'Each event’s own settings say the rest: how long a hold is (✊ When this is held for … seconds). Several fingers each touch their own node; a drag keeps its node until it’s let go.'));
    })(),
    h('div', { class: 'section-title small' }, '🎮 Actions'),
    acts.length
      ? acts.map((a) => h('div', { class: 'hint tiny control-act' }, h('b', null, a.name), ' · ',
        [...(a.keys ?? []).map((k) => (/^Pad /.test(k) ? `🎮 ${k.slice(4)}` : `⌨ ${k}`)), ...(a.ui ?? []).map((u) => `📱 ${u}`), ...(a.tap ? ['👆 tap'] : []),
          ...pieces.filter((n) => n.kind === 'button' && n.does?.job === 'action' && n.does.name === a.name).map((n) => `🔘 ${n.name}`),
          ...(room.ui ?? []).flatMap((n) => (n.stick?.binds ?? []).filter((b) => b.to === 'action' && b.name === a.name).map(() => `🕹 ${n.name}`))].join(', ') || 'no inputs yet'))
      : h('p', { class: 'hint tiny' }, 'None yet.'),
    h('p', { class: 'hint tiny' }, 'Their keys and buttons: the 🎮 Actions card below.'),
    h('div', { class: 'section-title small' }, '🎮 Who the player controls'),
    h('p', { class: 'hint tiny' }, playable.length ? `Playable: ${playable.map((o) => o.name).join(', ')}${p.settings.startControl ? ` · starts as ${p.settings.startControl}` : ''} (the 🎮 Player control card below).` : 'Nothing is 🎮 Playable: tick it in a node’s 🧩 Name & look (the 🎮 Player control card below).'),
    h('div', { class: 'section-title small' }, '🎥 Camera'),
    h('p', { class: 'hint tiny' }, `${cam.follow ? `Follows ${cam.follow === '@player' ? 'the player' : cam.follow}` : 'Stays put'} · ${cam.turn === 'node' ? 'Node up' : 'North up'}${cam.pinch ? ' · 🤏 pinch' : ''}${cam.look ? ' · ✌️ look' : ''} (the 🚪 room card above).`),
  );
}
