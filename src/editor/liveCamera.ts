// editor/liveCamera.ts
// ------------------------------------------------------------
// 🗺 A SMALL LIVE WINDOW (Joshua, 2026-12-03: "a live view could be like a mini map that pops up only when selected which
// basically runs the game in small scale so you can tweak and adjust in real time"). A copy of the project, running in a
// floating box through one 3D camera of the room being edited. Its camera settings follow the panel as they change
// (`liveSync`); the rest of the game is as it was when the window opened -- ↻ starts it afresh with your latest edits.
// It runs only while it is open, muted, and it stops when the camera is let go.
// ------------------------------------------------------------
import { Game } from '../runtime';
import { h } from '../ui';
import { editRoom, state } from './state';

let win: { el: HTMLElement; game: Game; camId: string } | null = null;

export const liveCameraId = () => win?.camId ?? null;

/** (the canvas is in the page before the game starts: its 3D layer is laid beside it) */
function start(camId: string, canvas: HTMLCanvasElement) {
  const room = editRoom();
  const game = new Game(structuredClone(state.project), canvas, { startRoom: room.id });
  game.sound.muted = true;
  game.cam3dUse = camId; game.snap3d();
  game.viewOnly();
  game.start();
  return game;
}

/** Open the window on a camera (or, if it is already on it, close it). */
export function toggleLive(camId: string, after: () => void) {
  if (win && win.camId === camId) { closeLive(); after(); return; }
  const wasOpen = !!win;
  closeLive();
  const canvas = h('canvas', { class: 'live-canvas' }) as HTMLCanvasElement;
  const title = h('span', { class: 'live-title' }, '🗺 Live view');
  const again = () => { if (!win) return; win.game.stop(); const view = win.el.querySelector('.live-view')!; view.replaceChildren(); const c2 = h('canvas', { class: 'live-canvas' }) as HTMLCanvasElement; view.appendChild(c2); win.game = start(win.camId, c2); };
  const el = h('div', { class: 'live-win', 'data-role': 'live-win' },
    h('div', { class: 'live-bar' }, title,
      h('button', { class: 'btn small', type: 'button', 'data-role': 'live-restart', 'aria-label': 'Start it again', onclick: again }, '↻'),
      h('button', { class: 'btn small', type: 'button', 'data-role': 'live-close', 'aria-label': 'Close the live view', onclick: () => { closeLive(); after(); } }, '✕')),
    h('div', { class: 'live-view' }, canvas));
  document.body.appendChild(el);
  win = { el, game: start(camId, canvas), camId };
  void wasOpen;
  after();
}

/** The camera's settings changed: the running copy takes them as they are now. */
export function liveSync() {
  if (!win) return;
  const room = editRoom();
  const cam = room.cameras3d?.find((c) => c.id === win!.camId);
  if (!cam) { closeLive(); return; }
  const g = win.game as unknown as { rooms: { id: string; cameras3d?: { id: string }[] }[]; roomIndex: number };
  const mine = g.rooms[g.roomIndex]?.cameras3d?.find((c) => c.id === cam.id);
  if (mine) { for (const k of Object.keys(mine)) delete (mine as Record<string, unknown>)[k]; Object.assign(mine, structuredClone(cam)); }
}

export function closeLive() {
  if (!win) return;
  win.game.stop();
  win.el.remove();
  win = null;
}
