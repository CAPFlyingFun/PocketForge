// main.ts
// ------------------------------------------------------------
// Starting point. Two modes:
//   • Exported game  -> a project is embedded in the page, so just PLAY it.
//   • Normal         -> open the editor.
// ------------------------------------------------------------
import './style.css';
import type { Project } from './types';
import { Game } from './runtime';
import { startEditor } from './editor/editor';
import { upgradeProject } from './projectFormat';

declare global {
  interface Window { __POCKETFORGE_PLAY__?: Project }
}

const app = document.getElementById('app')!;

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
  }
} else {
  // ---------- Editor ----------
  startEditor(app);

  // Offline support: only works when hosted (https), not when opened as a local file.
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && import.meta.env.PROD) {
    navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service worker failed:', err));
  }
}
