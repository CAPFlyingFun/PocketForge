// editor/cameraPanel.ts
// ------------------------------------------------------------
// 🎥 A 3D CAMERA'S SETTINGS, in the inspector when it's picked (the room's tree › 🎥 Cameras, or its 🎥 in the room):
// its kind (📍 Static · 🧍 Third person · 👁 First person · 🔄 Orbit · Galaxy Defenders' 🎮 Follow · 🎯 Over the shoulder ·
// ↔️ Side view · 🔝 Top), what it's on, where it is and how it's turned --
// "simple x/y/z controls like the animator editor" (Joshua, 2026-12-03): a slider, − / + and the number for each --
// how smoothly it follows, its lens, whether the room starts on it, 🎥 Look through (the 🧊 3D view seen by it), ⧉ and 🗑.
// Every control has a data-role (tests, the tutorial). The numbers' meanings: camera3d.ts.
// ------------------------------------------------------------
import { h } from '../ui';
import type { Camera3D, Room } from '../types';
import { CAMERA3D_KINDS, CAMERA3D_LOOKS, PINCH_KINDS, ZOOM_MIN, camNum, kindOf, needsNode, startCamera } from '../camera3d';
import { state } from './state';
import './cameraPanel.css';

export interface CameraPanelHooks {
  /** Saved (`whole`: the panel drawn again -- a kind or a look changed what it shows). */
  changed(whole?: boolean): void;
  /** 🎥 The 🧊 3D view, seen by this camera. */
  lookThrough(id: string): void;
  /** 🗺 The small live window (the game running, seen by this camera): open or close it. */
  live(id: string): void;
  /** Is the live window showing this camera? */
  liveOn(id: string): boolean;
  /** ⧉ A copy of it, picked. */
  duplicate(): void;
  /** 🗑 It's gone (after the question). */
  remove(): void;
}

type NumKey = 'x' | 'y' | 'z' | 'yaw' | 'pitch' | 'roll' | 'ox' | 'oy' | 'oz' | 'distance' | 'height' | 'eye' | 'fov' | 'smooth' | 'eyeAhead' | 'eyeUp' | 'zoom';

/** 🎥 A camera's panel. */
export function cameraPanel(room: Room, cam: Camera3D, hooks: CameraPanelHooks): HTMLElement {
  const p = state.project;
  const RW = Math.max(p.settings.width, room.width ?? 0), RH = Math.max(p.settings.height, room.height ?? 0);
  const k = kindOf(cam.kind);
  const look = cam.look ?? 'fixed';

  /** One number: its name, − , a slider, + and the number itself (as the animator's turn rows). */
  const row = (key: NumKey, label: string, axis: string, min: number, max: number, step: number, shown = (v: number) => v, kept = (v: number) => v) => {
    const now = () => shown(camNum(cam, key));
    const set = (v: number) => {
      const n = Math.max(min, Math.min(max, Math.round(v / step) * step));
      cam[key] = kept(Number(n.toFixed(4)));
      range.value = String(n); num.value = String(Number(n.toFixed(2)));
      hooks.changed();
    };
    const range = h('input', { class: 'c3-range', type: 'range', min, max, step, value: now(), 'aria-label': label, 'data-role': `cam3d-${key}`,
      oninput: (e: Event) => set(Number((e.target as HTMLInputElement).value)) }) as HTMLInputElement;
    const num = h('input', { class: 'c3-num', type: 'number', min, max, step, value: Number(now().toFixed(2)), 'aria-label': `${label}: the number`, 'data-role': `cam3d-${key}-num`,
      onchange: (e: Event) => { const t = String((e.target as HTMLInputElement).value).trim(), v = Number(t); if (t && Number.isFinite(v)) set(v); else num.value = String(Number(now().toFixed(2))); } }) as HTMLInputElement;
    const nudge = (d: number) => h('button', { class: 'btn small c3-step', type: 'button', 'data-role': `cam3d-${key}-${d < 0 ? 'minus' : 'plus'}`, 'aria-label': `${label} ${d < 0 ? '−' : '+'}`,
      onclick: () => set(now() + d) }, d < 0 ? '−' : '+');
    const big = Math.max(step, (max - min) / 40);
    const nice = big >= 1 ? Math.round(big) : Number(big.toFixed(2));
    return h('div', { class: 'c3-row' }, h('span', { class: `c3-ax c3-ax-${axis}` }, label), nudge(-nice), range, nudge(nice), num);
  };
  const chip = (role: string, label: string, on: boolean, act: () => void) =>
    h('button', { class: 'btn small c3-chip' + (on ? ' on' : ''), type: 'button', 'data-role': role, 'aria-pressed': String(on), onclick: act }, label);
  const sec = (title: string, ...kids: (HTMLElement | null | false)[]) => h('div', { class: 'card c3-card' }, h('div', { class: 'section-title small' }, title), ...kids);

  // 🎯 what it's on
  const nodeSel = h('select', { 'data-role': 'cam3d-node', onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; if (v) cam.node = v; else delete cam.node; hooks.changed(true); } },
    h('option', { value: '', selected: !cam.node }, cam.kind === 'orbit' ? '(nothing: the room’s middle)' : '(pick one)'),
    h('option', { value: '@player', selected: cam.node === '@player' }, '🎮 the one the player controls'),
    p.objects.map((o) => h('option', { value: o.name, selected: cam.node === o.name }, o.name)));
  const onNode = cam.kind === 'orbit' || needsNode(cam);
  const missing = needsNode(cam) && !cam.node;

  const start = startCamera(room)?.id === cam.id;
  const flat = !room.view3d?.on;

  return h('div', { class: 'c3', 'data-role': 'cam3d-panel' },
    h('div', { class: 'ih5' }, h('span', { class: 'ih5-ic' }, k.icon),
      h('div', null, h('h3', null, cam.name), h('p', null, `${k.label}${cam.kind === 'static' ? ` · ${CAMERA3D_LOOKS.find((x) => x.look === look)?.label.replace(/^\S+ /, '').toLowerCase()}` : ''}${start ? ' · ⭐ the room starts on it' : ''}`))),
    flat ? h('div', { class: 'c3-warn', 'data-role': 'cam3d-flat' },
      h('p', null, '🧊 This room plays flat: its 3D cameras are used once it plays in 3D.'),
      h('button', { class: 'btn small', type: 'button', 'data-role': 'cam3d-play3d', onclick: () => { room.view3d = { ...(room.view3d ?? {}), on: true }; hooks.changed(true); } }, '🧊 Play this room in 3D')) : null,
    sec('🎥 Camera',
      h('label', { class: 'field' }, h('span', null, 'Name'), h('input', { value: cam.name, 'data-role': 'cam3d-name', maxlength: '40',
        onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value.trim(); if (v && !(room.cameras3d ?? []).some((c) => c !== cam && c.name === v)) cam.name = v; hooks.changed(true); } })),
      h('div', { class: 'c3-chips' }, CAMERA3D_KINDS.map((x) => chip(`cam3d-kind-${x.kind}`, `${x.icon} ${x.label}`, cam.kind === x.kind, () => { cam.kind = x.kind; hooks.changed(true); }))),
      h('p', { class: 'hint tiny' }, k.about),
      cam.kind === 'static' ? h('div', { class: 'c3-chips' }, CAMERA3D_LOOKS.map((x) => chip(`cam3d-look-${x.look}`, x.label, look === x.look, () => { cam.look = x.look; hooks.changed(true); }))) : null,
      onNode ? h('label', { class: 'field' }, h('span', null, cam.kind === 'first' ? '👁 Whose eyes' : cam.kind === 'static' ? (look === 'track' ? '🎯 Looks at' : '🔗 Rides with') : '🎯 On'), nodeSel) : null,
      missing ? h('p', { class: 'hint tiny c3-miss' }, '⚠️ Pick what it’s on: until then it looks from the room’s middle.') : null),
    // 🔭 its lens (FOV) and the live window, up where they are seen
    sec('🔭 Lens & live view',
      row('fov', 'Lens (FOV)', 'z', 15, 120, 1),
      h('p', { class: 'hint tiny' }, 'Lens: its field of view in degrees: wide 90, normal 50, zoomed in 25.'),
      h('div', { class: 'c3-chips' }, chip('cam3d-live', hooks.liveOn(cam.id) ? '🗺 Live view · on' : '🗺 Live view', hooks.liveOn(cam.id), () => { hooks.live(cam.id); hooks.changed(true); })),
      h('p', { class: 'hint tiny' }, 'A small window running the game through this camera: change any setting here and it moves as you go.')),
    // 📍 where it stands (static, not riding)
    cam.kind === 'static' && look !== 'ride' ? sec('📍 Place',
      row('x', 'X', 'x', -RW * 0.5, RW * 1.5, 1),
      row('y', 'Y', 'y', -RH * 0.5, RH * 1.5, 1),
      row('z', 'Z', 'z', -100, 2000, 1),
      h('p', { class: 'hint tiny' }, 'X across the room, Y into it (as in the room’s view), Z its height. Drag its 🎥 in the room as well.')) : null,
    // ↪ from what it's on, in its own frame
    (cam.kind === 'static' && look === 'ride') || cam.kind === 'first' || cam.kind === 'third' ? sec(cam.kind === 'first' ? '👁 Eyes' : cam.kind === 'third' ? '🧍 Behind it' : '🔗 From it',
      // 🦴 (GDM's first person: at the head bone, its eyes ahead of it and above it -- a person standing as a real 3D model)
      cam.kind === 'first' ? h('div', { class: 'c3-chips' },
        chip('cam3d-bone-head', '🦴 At its head bone', cam.bone !== 'off', () => { delete cam.bone; hooks.changed(true); }),
        chip('cam3d-bone-off', '📏 At a height', cam.bone === 'off', () => { cam.bone = 'off'; hooks.changed(true); })) : null,
      cam.kind === 'first' && cam.bone !== 'off' ? row('eyeAhead', 'Ahead', 'y', -10, 20, 0.5) : null,
      cam.kind === 'first' && cam.bone !== 'off' ? row('eyeUp', 'Eye up', 'z', -10, 25, 0.5) : null,
      cam.kind === 'first' && cam.bone !== 'off' ? h('p', { class: 'hint tiny' }, 'At a person’s head bone (a real 3D model in a 3D room), its eyes this many cm ahead of it and above it (on a 1.7 m person; 7.5 and 5.1 as Galaxy Defenders). Its head is hidden from its own camera; look down and you see its body. A node that isn’t a person: at its eyes’ height below.') : null,
      cam.kind === 'first' ? row('eye', 'Eyes', 'y', 0, 150, 1, (v) => v * 100, (v) => v / 100) : null,
      cam.kind === 'third' ? row('distance', 'Back', 'y', 20, 1500, 1) : null,
      cam.kind === 'third' ? row('height', 'Up', 'z', -100, 800, 1) : null,
      row('ox', 'Right', 'x', -400, 400, 1),
      cam.kind !== 'third' ? row('oy', 'Fwd', 'y', -800, 800, 1) : null,
      row('oz', cam.kind === 'third' ? 'Lift' : 'Up', 'z', -400, 800, 1),
      h('p', { class: 'hint tiny' }, cam.kind === 'first'
        ? 'Eyes: % of its height. Right, forward and up from there, as it faces. Look through it to tune them.'
        : cam.kind === 'third' ? 'Back: how far behind it; Up: how high over its feet. Right and Lift move what it looks at.' : 'Right, forward and up from it, turned as it turns.'),
      cam.kind === 'first' ? h('div', { class: 'c3-chips' },
        chip('cam3d-hide', '🙈 Hide its own head', !cam.keep, () => { delete cam.keep; hooks.changed(true); }),
        chip('cam3d-keep', '🧍 Keep it', !!cam.keep, () => { cam.keep = true; hooks.changed(true); })) : null,
      cam.kind === 'first' && cam.keep ? h('p', { class: 'hint tiny' }, 'Kept: its whole model is drawn, head too (a real model: its head round the lens; a card: its card at the lens). Hidden: a real model shows its body without its head, a card is not drawn.') : null) : null,
    // 🎮 Galaxy Defenders' styles: which side, how far (its zoom)
    PINCH_KINDS.includes(cam.kind) ? sec('🎮 Galaxy Defenders’',
      cam.kind === 'side' ? h('div', { class: 'c3-chips' },
        chip('cam3d-side-left', '⬅️ Its left side', cam.side !== 'right', () => { delete cam.side; hooks.changed(true); }),
        chip('cam3d-side-right', '➡️ Its right side', cam.side === 'right', () => { cam.side = 'right'; hooks.changed(true); })) : null,
      row('zoom', 'Zoom', 'y', Math.floor(ZOOM_MIN * 100) / 100, 1, 0.01),
      h('p', { class: 'hint tiny' }, cam.kind === 'follow' ? 'Behind and above it, as Galaxy Defenders’ third person: Zoom 0 is 3.2 m back, 1 is 23 m (its pivot rising from 2.1 to 9 m), below 0 on in to 0.8 m. It looks where the player looks (🧍 Human controls: a drag or the right stick) and never turns by itself; the player pinches the zoom.'
        : cam.kind === 'shoulder' ? 'Behind its right shoulder at its head (0.75 m back at zoom 0, 2.6 m at 1), looking where the player looks; looking down it rises and comes back so its hands show.'
          : cam.kind === 'side' ? 'Square to that side at its middle (1.8 m out at zoom 0, 7 m at 1), turning with it: its whole profile, its belly and back.'
            : 'High above it looking down at its Tilt (60°: Galaxy Defenders’), 6 m back at zoom 0 and 34 m at 1, turned as the player looks.')) : null,
    // 🔄 how it's turned
    sec('🔄 Turn',
      look !== 'track' || cam.kind !== 'static' ? row('yaw', cam.kind === 'third' ? 'Round' : 'Yaw', 'y', -180, 180, 1) : null,
      look !== 'track' || cam.kind !== 'static' ? row('pitch', 'Tilt', 'x', cam.kind === 'orbit' || cam.kind === 'top' ? 5 : -89, 89, 1) : null,
      row('roll', 'Roll', 'z', -180, 180, 1),
      cam.kind === 'orbit' ? row('distance', 'Dist', 'y', 20, 3000, 1) : null,
      h('p', { class: 'hint tiny' }, cam.kind === 'static' && look === 'fixed' ? 'Yaw 0 looks north, into the room; 90 east. Tilt: down (minus: up).'
        : cam.kind === 'static' && look === 'track' ? 'It turns to look at what it tracks; Roll tips it.'
          : cam.kind === 'orbit' ? 'Round it, tilted down, from a distance.'
            : cam.kind === 'follow' || cam.kind === 'shoulder' ? 'From where the player looks (or it faces), and its tilt to start (Follow: −9, a little up, so it sits low with the sky over it).'
              : 'From where it faces (0: straight ahead).')),
    sec('🎛 Feel',
      row('smooth', 'Smooth', 'x', 0, 0.95, 0.05),
      h('p', { class: 'hint tiny' }, 'Smooth: 0 snaps, 0.9 drifts after it.')),
    h('div', { class: 'c3-chips c3-acts' },
      chip('cam3d-start', start ? '⭐ The room starts on it' : '☆ Start the room on it', start, () => { room.startCamera3d = cam.id; hooks.changed(true); }),
      h('button', { class: 'btn small', type: 'button', 'data-role': 'cam3d-through', onclick: () => hooks.lookThrough(cam.id) }, '🎥 Look through')),
    h('div', { class: 'acts5' },
      h('button', { class: 'btn', type: 'button', 'data-role': 'cam3d-duplicate', onclick: () => hooks.duplicate() }, '⧉ Duplicate'),
      h('button', { class: 'btn danger', type: 'button', 'data-role': 'cam3d-delete', onclick: () => { if (confirm(`Delete the camera "${cam.name}"?`)) hooks.remove(); } }, '🗑 Delete')),
    h('p', { class: 'hint tiny' }, 'Switch cameras while playing: the 🎥 Use 3D camera block (Camera), or game.camera.use("' + cam.name + '").'));
}
