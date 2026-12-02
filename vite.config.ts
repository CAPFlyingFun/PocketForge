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
import { execSync } from 'node:child_process';

/** PocketForge's own version, shown on the rotate screen and in Help: package version · build date · commit. */
function pfVersion(): string {
  const pkg = (JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')) as { version: string }).version;
  let commit = '';
  try { commit = execSync('git rev-parse --short HEAD', { cwd: import.meta.dirname }).toString().trim(); } catch { /* not a git checkout */ }
  const date = new Date().toISOString().slice(0, 10);
  return `v${pkg} · ${date}${commit ? ` · ${commit}` : ''}`;
}
import { viteSingleFile } from 'vite-plugin-singlefile';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// ------------------------------------------------------------
// THE CHARACTER BUILDER, LIVE (ccbs/): a copy of the Custom Character Builder
// System's code, never edited by hand (ccbs/COPIED_FROM.md), read through the
// "@ccbs" alias — as Galaxy Defenders reads its Char_B. Its models and pictures
// are NOT copied: the builder's loader builds every address from
// `import.meta.env.BASE_URL`, which here is changed (as the file goes by) to the
// builder's own site, so they come from there (same website as PocketForge) and
// the service worker keeps them on the device.
// ------------------------------------------------------------
const CCBS_SRC = resolve(import.meta.dirname, 'ccbs/src').split('\\').join('/');
// (PF_CCBS_SITE: a local copy of the website for testing a build, e.g. http://127.0.0.1:8777/Custom-Character-Builder-System/;
// a normal build reads the builder's own site)
const CCBS_SITE = process.env.PF_CCBS_SITE || 'https://capflyingfun.github.io/Custom-Character-Builder-System/';
function ccbs(): Plugin {
  const version = (JSON.parse(readFileSync(resolve(import.meta.dirname, 'ccbs/package.json'), 'utf8')) as { version: string }).version;
  return {
    name: 'pocketforge-ccbs',
    enforce: 'pre',
    config() {
      return {
        define: {
          __APP_VERSION__: JSON.stringify(version),
          __BUILD_COMMIT__: JSON.stringify('in-pocketforge'),
          __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
          __RELAY_URL__: JSON.stringify(''),
          __PUBLIC_REV__: JSON.stringify({}),
          __PUBLIC_SIZE__: JSON.stringify({}),
        },
      };
    },
    transform(code, id) {
      const file = id.split('?')[0].split('\\').join('/');
      if (!file.startsWith(CCBS_SRC + '/')) return null;
      if (!code.includes('import.meta.env.BASE_URL')) {
        if (file.endsWith('/assets/assets.ts')) this.error('ccbs/src/assets/assets.ts no longer reads import.meta.env.BASE_URL: update the ccbs() plugin in vite.config.ts.');
        return null;
      }
      // (a test page can point it elsewhere: window.__PF_CCBS_SITE__)
      return { code: code.replaceAll('import.meta.env.BASE_URL', `((globalThis).__PF_CCBS_SITE__ ?? ${JSON.stringify(CCBS_SITE)})`), map: null };
    },
  };
}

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
  plugins: [ccbs(), viteSingleFile(), pocketForgeExtras()],
  define: { __PF_VERSION__: JSON.stringify(pfVersion()) },
  resolve: { alias: { '@ccbs': resolve(import.meta.dirname, 'ccbs/src') } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
