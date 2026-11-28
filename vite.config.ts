// vite.config.ts
// ------------------------------------------------------------
// Build setup for PocketForge.
//
// The whole editor is packed into ONE index.html file (all code + CSS
// inlined) by vite-plugin-singlefile. That single file is used in two ways:
//   1. Hosted on GitHub Pages as a Home Screen app (with a service worker
//      so it keeps working with no signal).
//   2. Downloaded as PocketForge.html and opened locally in Edge/Safari
//      from the Files app — same file, no internet needed at all.
// ------------------------------------------------------------
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Small custom plugin that runs after the build finishes.
function pocketForgeExtras(): Plugin {
  return {
    name: 'pocketforge-extras',
    apply: 'build',
    closeBundle() {
      const dist = resolve(import.meta.dirname, 'dist');

      // 1) A copy of the editor named for downloading / opening locally.
      copyFileSync(resolve(dist, 'index.html'), resolve(dist, 'PocketForge.html'));

      // 2) Stamp the service worker with a build version, so phones notice
      //    a new build and refresh their offline copy.
      const swPath = resolve(dist, 'sw.js');
      const version = new Date().toISOString();
      const sw = readFileSync(swPath, 'utf8').replace('__BUILD_VERSION__', version);
      writeFileSync(swPath, sw);
    },
  };
}

export default defineConfig({
  // Relative paths so it works at /pocketforge/ on GitHub Pages AND from a local file.
  base: './',
  plugins: [viteSingleFile(), pocketForgeExtras()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
