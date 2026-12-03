// main.ts
// ------------------------------------------------------------
// Starting point. Two modes:
//   • Exported game  -> a project is embedded in the page, so just PLAY it.
//   • Normal         -> open the editor.
// ------------------------------------------------------------
import './style.css';
// 🤖 Forge AI's keys: loaded FIRST, before anything can be played, so what a key is sent with (fetch, and the
// built-ins it's read with) is taken as the page started -- a game played later can't stand in for them (ai/keys.ts)
import { whenPlayed, whenPlaying } from './ai/keys';
// 🔑 the Android signing key's holder, loaded as early, for the same reason (export/keyHold.ts)
import './export/keyHold';
import { installKeyboardDone } from './keyboardDone';
import { autoHide, keepFullHeight, keepPageHeight } from './autoHide';
import { playWatch } from './tutorial/hooks';
import type { Project } from './types';
import { Game } from './runtime';
import { startEditor } from './editor/editor';
import { upgradeProject } from './projectFormat';
import { applyCosmetics } from './progress';
import { startCelebrations } from './progress/celebrate';

declare global {
  interface Window { __POCKETFORGE_PLAY__?: Project }
}

const app = document.getElementById('app')!;
// 📱 the page the screen's whole height, looked at again on opening, each turn and coming back (autoHide.ts)
keepPageHeight();
// (no key is ever sent while a game is playing, and the Forge AI sheet warns once one has been: keys.ts)
whenPlaying(() => playWatch.game !== null || !!document.querySelector('.play-overlay'));
whenPlayed(() => playWatch.plays > 0);

if (window.__POCKETFORGE_PLAY__) {
  // ---------- Play-only mode (exported .html game) ----------
  document.title = window.__POCKETFORGE_PLAY__.name;
  // (the whole page is the game: no text selection, copy menu or magnifier anywhere on it -- iOS)
  document.body.classList.add('play-only');
  const canvas = document.createElement('canvas');
  canvas.className = 'play-canvas standalone';
  app.appendChild(canvas);
  // (📄 an older export's project brought up to date, as the editor does: projectFormat.ts)
  upgradeProject(window.__POCKETFORGE_PLAY__);
  const game = new Game(window.__POCKETFORGE_PLAY__, canvas);
  game.start();
  // 🔊 / 🔇 (kept on the device); a game with sounds only
  if (window.__POCKETFORGE_PLAY__.assets.some((a: { mime: string }) => a.mime.startsWith('audio/'))) {
    const b = document.createElement('button');
    b.className = 'mute-btn';
    const show = () => { b.textContent = game.sound.muted ? '🔇' : '🔊'; };
    b.onclick = () => { game.sound.muted = !game.sound.muted; show(); };
    show();
    app.appendChild(b);
    // 🙈 it fades a few seconds in (and after each use): back with three fingers, U, or the dot (autoHide.ts)
    autoHide(b);
  }
  // 📱 an iPhone Home Screen app reporting its screen a status bar short: the game the whole screen anyway
  keepFullHeight(canvas);
} else {
  // ---------- Editor ----------
  // 🏅 a bought accent or theme worn, and what's earned celebrated (progress/: optional, never a gate)
  applyCosmetics();
  startCelebrations();
  startEditor(app);
  // ⌨️ a ✓ Done over a phone's keyboard, and sheets kept above it (keyboardDone.ts)
  installKeyboardDone();

  // Offline support: only works when hosted (https), not when opened as a local file.
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && import.meta.env.PROD) {
    navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service worker failed:', err));
  }
}
