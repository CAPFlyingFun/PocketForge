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

declare global {
  interface Window { __POCKETFORGE_PLAY__?: Project }
}

const app = document.getElementById('app')!;

if (window.__POCKETFORGE_PLAY__) {
  // ---------- Play-only mode (exported .html game) ----------
  document.title = window.__POCKETFORGE_PLAY__.name;
  const canvas = document.createElement('canvas');
  canvas.className = 'play-canvas standalone';
  app.appendChild(canvas);
  new Game(window.__POCKETFORGE_PLAY__, canvas).start();
} else {
  // ---------- Editor ----------
  startEditor(app);

  // Offline support: only works when hosted (https), not when opened as a local file.
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && import.meta.env.PROD) {
    navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service worker failed:', err));
  }
}
