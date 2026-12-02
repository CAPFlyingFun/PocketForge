// editor/gameBasics.ts
// ------------------------------------------------------------
// 🎮 A NEW GAME'S BASICS: asked once as an empty game is started (🏠 Home › New game › Start from scratch, and
// File › New project), each changeable later in ⚙️ Game:
//   📱 Held       sideways (800 × 400), upright (400 × 800), or either way -- its shape, its hint to turn a phone,
//                 and which way its Android app is held;
//   ⏱ Frames     as many as the screen shows, at most 60, or at most 30 (a battery spared);
//   🎥 3D seen    from the side, three-quarter, high or top-down: how its live 3D models are seen.
// ------------------------------------------------------------
import { h, sheet } from '../ui';
import { changed, state } from './state';

type Hold = 'sideways' | 'upright' | 'either';

const HOLDS: [Hold, string, string][] = [['sideways', '📱↔', 'Sideways'], ['upright', '📱↕', 'Upright'], ['either', '🔄', 'Either']];
const FPS: [0 | 60 | 30, string][] = [[0, 'Screen’s own'], [60, '60'], [30, '30']];
const VIEWS: [number, string][] = [[0, 'Side'], [30, '¾'], [55, 'High'], [90, 'Top']];

/** The sheet, over the game just started. */
export function openGameBasics(): void {
  const st = state.project.settings;
  let hold: Hold = st.hold ?? (st.width >= st.height ? 'sideways' : 'upright');
  let fps: 0 | 60 | 30 = st.fpsCap ?? 0;
  let view = st.view3d ?? 0;
  const body = h('div', { class: 'ex gb' });
  const close = sheet('🎮 New game: the basics', body);

  const chip = (label: string, on: boolean, act: () => void, role: string, extra?: HTMLElement) =>
    h('button', { type: 'button', class: 'ex-chip' + (on ? ' on' : ''), 'data-role': role, onclick: () => { act(); draw(); } }, extra ?? null, label);

  function start() {
    const s = state.project.settings;
    // (sideways and upright turn its shape to match; either way keeps the shape it has)
    const long = Math.max(s.width, s.height), short = Math.min(s.width, s.height);
    if (hold === 'sideways') { s.width = long; s.height = short; }
    if (hold === 'upright') { s.width = short; s.height = long; }
    if (hold === 'either') s.hold = 'either'; else delete s.hold;
    if (fps) s.fpsCap = fps; else delete s.fpsCap;
    if (view) s.view3d = view; else delete s.view3d;
    changed('all');
    close();
  }

  function draw() {
    const s = state.project.settings;
    const long = Math.max(s.width, s.height), short = Math.min(s.width, s.height);
    body.replaceChildren(
      h('div', { class: 'ex-col' },
        h('span', { class: 'ex-label' }, 'Hold the phone'),
        h('div', { class: 'ex-row' }, HOLDS.map(([v, ico, label]) => chip(label, hold === v, () => { hold = v; }, `gb-hold-${v}`, h('span', { class: 'gb-ico' }, ico)))),
        h('span', { class: 'gb-sub' }, hold === 'sideways' ? `${long} × ${short}` : hold === 'upright' ? `${short} × ${long}` : `${s.width} × ${s.height}, played either way`),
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
