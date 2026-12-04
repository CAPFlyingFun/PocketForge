// editor/gameBasics.ts
// ------------------------------------------------------------
// 🎮 A NEW GAME'S BASICS: asked once as an empty game is started (🏠 Home › New game › Start from scratch, and
// File › New project), each changeable later in ⚙️ Game:
//   📱 Held       sideways (800 × 400), upright (400 × 800), or either way -- its shape, its hint to turn a phone,
//                 and which way its Android app is held;
//   📐 Screen     this screen's own size (picked on a phone or tablet), or a custom width × height (400 × 800 to
//                 start) -- the screen the game is played on;
//   🎥 Camera view how much the game shows at once: the same as the screen (the default), or its own width × height
//                 (a phone screen of 430 × 932 with a view of 720 × 1024);
//   🗺 Room       how big the first room is: the same as the camera view, or its own width × height (2000 × 4000),
//                 the camera showing a part of it;
//   ⏱ Frames     as many as the screen shows, at most 60, or at most 30 (a battery spared);
//   🎥 3D seen    from the side, three-quarter, high or top-down: how its live 3D models are seen.
// ------------------------------------------------------------
import { h, sheet } from '../ui';
import { changed, state } from './state';
import { basicsSize, deviceScreen, type Hold, type Size } from './gameSize';

const HOLDS: [Hold, string, string][] = [['sideways', '📱↔', 'Sideways'], ['upright', '📱↕', 'Upright'], ['either', '🔄', 'Either']];
const FPS: [0 | 60 | 30, string][] = [[0, 'Screen’s own'], [60, '60'], [30, '30']];
const VIEWS: [number, string][] = [[0, 'Side'], [30, '¾'], [55, 'High'], [90, 'Top']];

/** A phone or a tablet (a finger, no mouse): its own screen is the size picked to start with. */
const onTouch = () => { try { return matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches; } catch { return false; } };
/** The sheet, over the game just started. */
export function openGameBasics(): void {
  const st = state.project.settings;
  let hold: Hold = st.hold ?? (st.width >= st.height ? 'sideways' : 'upright');
  let fps: 0 | 60 | 30 = st.fpsCap ?? 0;
  let view = st.view3d ?? 0;
  // (Joshua, 2026-12-02: "you should be able to automatically select from the start your screen size")
  const dev = deviceScreen();
  // (Joshua, the same hour: "do either “This Screen size” or “Custom x/y”, will make it clearer and not seem like it’s
  // a fixed extra size")
  const custom = { width: st.width, height: st.height };
  let size: Size = dev && onTouch() ? 'device' : 'custom';
  // (Joshua, 2026-12-04: "there is a difference between Room Size and Screen Size, and Camera View Size... you can link
  // the camera view to your screen size or keep separate, plus the actual room size" -- GameMaker's three)
  const camSize = { width: st.width, height: st.height };
  let camOwn = false;
  const roomSize = { width: Math.max(st.width, st.height) * 2, height: Math.max(st.width, st.height) * 2 };
  let roomOwn = false;
  const heldUpright = () => (globalThis.innerHeight ?? 1) >= (globalThis.innerWidth ?? 0);
  const body = h('div', { class: 'ex gb' });
  const close = sheet('🎮 New game: the basics', body);

  const chip = (label: string, on: boolean, act: () => void, role: string, extra?: HTMLElement) =>
    h('button', { type: 'button', class: 'ex-chip' + (on ? ' on' : ''), 'data-role': role, onclick: () => { act(); draw(); } }, extra ?? null, label);

  function start() {
    const s = state.project.settings;
    // (sideways and upright turn its shape to match; either way keeps the shape it has -- or, at this phone's own
    // size, the way the phone is held now)
    const { width, height } = basicsSize(hold, size, custom, dev, heldUpright());
    // the camera view: the screen's size, or its own; the first room: the camera view's size, or its own
    const cam = camOwn ? camSize : { width, height };
    s.width = cam.width; s.height = cam.height;
    s.screen = { width, height }; // (the screen it is made for, kept apart from the camera view)
    const room0 = state.project.rooms?.[0];
    if (room0) { if (roomOwn) { room0.width = roomSize.width; room0.height = roomSize.height; } else { delete room0.width; delete room0.height; } }
    if (hold === 'either') s.hold = 'either'; else delete s.hold;
    if (fps) s.fpsCap = fps; else delete s.fpsCap;
    if (view) s.view3d = view; else delete s.view3d;
    changed('all');
    close();
  }

  function draw() {
    const end = basicsSize(hold, size, custom, dev, heldUpright());
    const own = basicsSize(hold, 'device', custom, dev, heldUpright());
    const typedBox = (box: { width: number; height: number }, key: 'width' | 'height', role: string, max: number) => h('input', {
      type: 'number', inputmode: 'numeric', min: 100, max, step: 1, value: box[key], 'data-role': role, class: 'gb-num',
      onchange: (e: Event) => {
        const v = Math.round(Number((e.target as HTMLInputElement).value));
        box[key] = Math.max(100, Math.min(max, isFinite(v) && v > 0 ? v : box[key]));
        draw();
      },
    });
    const pair = (box: { width: number; height: number }, role: string, max: number) => h('div', { class: 'gb-custom' },
      h('label', null, h('span', null, 'Width'), typedBox(box, 'width', `${role}-width`, max)), h('span', { class: 'gb-x' }, '×'),
      h('label', null, h('span', null, 'Height'), typedBox(box, 'height', `${role}-height`, max)));
    const camShown = camOwn ? camSize : end;
    // (a size typed: held the way its shape says -- wider sideways, taller upright -- so it isn't turned round)
    const typed = (key: 'width' | 'height') => h('input', {
      type: 'number', inputmode: 'numeric', min: 100, max: 4096, step: 1, value: end[key], 'data-role': `gb-custom-${key}`, class: 'gb-num',
      onchange: (e: Event) => {
        const v = Math.round(Number((e.target as HTMLInputElement).value));
        const now = { ...end, [key]: Math.max(100, Math.min(4096, isFinite(v) && v > 0 ? v : end[key])) };
        custom.width = now.width; custom.height = now.height;
        if (hold !== 'either' && now.width !== now.height) hold = now.width > now.height ? 'sideways' : 'upright';
        draw();
      },
    });
    body.replaceChildren(
      h('div', { class: 'ex-col' },
        h('span', { class: 'ex-label' }, 'Hold the phone'),
        h('div', { class: 'ex-row' }, HOLDS.map(([v, ico, label]) => chip(label, hold === v, () => { hold = v; }, `gb-hold-${v}`, h('span', { class: 'gb-ico' }, ico)))),
      ),
      h('div', { class: 'ex-col' },
        h('span', { class: 'ex-label' }, 'Screen size'),
        h('div', { class: 'ex-row' },
          dev && chip(`This screen · ${own.width} × ${own.height}`, size === 'device', () => { size = 'device'; }, 'gb-size-device', h('span', { class: 'gb-ico' }, '📱')),
          chip('Custom', size === 'custom', () => { size = 'custom'; }, 'gb-size-custom', h('span', { class: 'gb-ico' }, '✏️'))),
        size === 'custom' && h('div', { class: 'gb-custom' },
          h('label', null, h('span', null, 'Width'), typed('width')), h('span', { class: 'gb-x' }, '×'), h('label', null, h('span', null, 'Height'), typed('height'))),
        h('span', { class: 'gb-sub' }, `${end.width} × ${end.height}${hold === 'either' ? ', played either way' : ''}${size === 'device' ? ': this screen’s own size' : ''}`),
      ),
      h('div', { class: 'ex-col' },
        h('span', { class: 'ex-label' }, 'Camera view size'),
        h('div', { class: 'ex-row' },
          chip('Same as screen', !camOwn, () => { camOwn = false; }, 'gb-cam-linked', h('span', { class: 'gb-ico' }, '🔗')),
          chip('Its own size', camOwn, () => { if (!camOwn) { camSize.width = end.width; camSize.height = end.height; } camOwn = true; }, 'gb-cam-own', h('span', { class: 'gb-ico' }, '🎥'))),
        camOwn && pair(camSize, 'gb-cam', 4096),
        h('span', { class: 'gb-sub' }, camOwn ? `${camSize.width} × ${camSize.height}: how much of the room it shows at once, scaled to fit the screen.` : `${end.width} × ${end.height}: shows as much as the screen does.`),
      ),
      h('div', { class: 'ex-col' },
        h('span', { class: 'ex-label' }, 'Room size'),
        h('div', { class: 'ex-row' },
          chip('Same as camera view', !roomOwn, () => { roomOwn = false; }, 'gb-room-linked', h('span', { class: 'gb-ico' }, '🔗')),
          chip('Bigger room', roomOwn, () => { if (!roomOwn) { roomSize.width = camShown.width * 2; roomSize.height = camShown.height * 2; } roomOwn = true; }, 'gb-room-own', h('span', { class: 'gb-ico' }, '🗺'))),
        roomOwn && pair(roomSize, 'gb-room', 16000),
        h('span', { class: 'gb-sub' }, roomOwn ? `${roomSize.width} × ${roomSize.height}: the camera shows a part of it.` : `${camShown.width} × ${camShown.height}: one screen big. Change it any time in the room.`),
      ),
      h('div', { class: 'ex-col' },
        h('span', { class: 'ex-label' }, 'Frames a second, at most'),
        h('div', { class: 'ex-row' }, FPS.map(([v, label]) => chip(label, fps === v, () => { fps = v; }, `gb-fps-${v}`))),
        h('span', { class: 'gb-sub' }, fps === 30 ? 'Saves battery; smooth enough for slower games.' : fps === 60 ? 'Smooth, and the same on every phone.' : 'As smooth as the screen goes: 60, or 120 on some phones.'),
      ),
      h('div', { class: 'ex-col' },
        h('span', { class: 'ex-label' }, '3D models seen from'),
        h('div', { class: 'ex-row' }, VIEWS.map(([v, label]) => chip(label, view === v, () => { view = v; }, `gb-view-${v}`, h('span', { class: 'gb-cam', 'aria-hidden': 'true', style: { transform: `rotate(${v}deg)` } }, '➜')))),
      ),
      h('p', { class: 'ex-note' }, 'Change any of these later in ⚙️ Game.'),
      h('button', { type: 'button', class: 'ex-go', 'data-role': 'gb-start', onclick: start }, '✓ Start'),
    );
  }
  draw();
}
