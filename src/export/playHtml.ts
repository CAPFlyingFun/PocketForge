// export/playHtml.ts
// ------------------------------------------------------------
// 🎮 A GAME AS ONE WEB PAGE: PocketForge's own code (it's ONE html file, code and styles inside) with the project
// put in front of it, so on opening it goes straight to play. Every export starts here -- the .html itself, and the
// page inside a Windows .exe and an Android .apk. Pure: the editor passes its own code and styles (files.ts reads
// them off the page); GitHub's check of the players reads them off the built dist/index.html.
// ------------------------------------------------------------
import type { Project } from '../types';

export interface PageParts {
  /** PocketForge's code (its one module script) and its styles. */
  code: string;
  styles: string;
}

/** The page: PocketForge's code, and the project to play (none: the editor itself). */
export function gameHtml(parts: PageParts, project: Project | null, title: string): string {
  // Written in pieces so a closing script tag never appears literally inside our own code
  // (that would end PocketForge's own inline script early!).
  const endScript = ['<', '/script>'].join('');
  // "<" in the project is escaped for the same reason.
  const embed = project ? `<script>window.__POCKETFORGE_PLAY__ = ${JSON.stringify(project).replace(/</g, '\\u003c')};${endScript}\n` : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<title>${title.replace(/</g, '')}</title>
<style>${parts.styles}</style>
${embed}<script type="module">${parts.code}${endScript}
</head>
<body><div id="app"></div></body>
</html>`;
}

/** PocketForge's code and styles read off a built page (dist/index.html), as the editor reads them off itself. */
export function partsOfPage(html: string): PageParts | null {
  const code = /<script type="module"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!code) return null;
  const styles = Array.from(html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g), (m) => m[1]).join('\n');
  return { code, styles };
}
