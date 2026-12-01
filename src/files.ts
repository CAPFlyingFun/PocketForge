// files.ts
// ------------------------------------------------------------
// Saving and opening projects, and exporting playable games.
//
//   Save Project  -> MyGame.pocketforge.zip   (project.json + assets/ folder)
//   Open Project  <- a .zip (or a plain project.json)
//   Export Game   -> MyGame.html  (one file anyone can play, no internet)
//
// On iPhone, "downloads" land in the Files app (Downloads folder).
// ------------------------------------------------------------
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import type { Asset, Project } from './types';

const safeName = (s: string) => s.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'game';

/** Trigger a download of some bytes/text. */
export function download(filename: string, data: Uint8Array | string, mime: string) {
  const blob = new Blob([data as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ---------- data: URL <-> bytes (for putting images in the zip) ----------
function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return `data:${mime};base64,${btoa(bin)}`;
}
const extFor = (mime: string) =>
  mime === 'model/gltf-binary' ? 'glb' : (mime.split('/')[1] || 'bin').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
const mimeFor = (file: string) => {
  const ext = file.split('.').pop()?.toLowerCase();
  return ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', glb: 'model/gltf-binary' } as Record<string, string>)[ext ?? ''] ?? 'application/octet-stream';
};

/** Build the project .zip bytes. Images go in assets/ as real files you can open. */
export function projectToZip(project: Project): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  // In the json, assets point to their file instead of holding the big data URL.
  const lite = {
    ...project,
    assets: project.assets.map((a) => {
      const file = `assets/${a.id}-${safeName(a.name)}.${extFor(a.mime)}`;
      files[file] = dataUrlToBytes(a.dataUrl);
      return { id: a.id, name: a.name, mime: a.mime, file };
    }),
  };
  files['project.json'] = strToU8(JSON.stringify(lite, null, 2));
  files['README.txt'] = strToU8(`${project.name}\nMade with PocketForge. Open this .zip in PocketForge (File › Open Project).\n`);
  return zipSync(files, { level: 6 });
}

export function saveProject(project: Project) {
  download(`${safeName(project.name)}.pocketforge.zip`, projectToZip(project), 'application/zip');
}

/** Read a project from a picked file (.zip or .json). */
export async function openProjectFile(file: File): Promise<Project> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // zips start with "PK"
  if (!isZip) return validate(JSON.parse(strFromU8(bytes)));

  const files = unzipSync(bytes);
  // project.json might be inside a folder if the zip was re-zipped on a computer
  const jsonPath = Object.keys(files).find((p) => p.endsWith('project.json') && !p.startsWith('__MACOSX'));
  if (!jsonPath) throw new Error('No project.json found in this zip.');
  const base = jsonPath.slice(0, -'project.json'.length);
  const raw = JSON.parse(strFromU8(files[jsonPath]));
  raw.assets = (raw.assets ?? []).map((a: any): Asset => {
    if (a.dataUrl) return a;
    const data = files[base + a.file];
    return { id: a.id, name: a.name, mime: a.mime || mimeFor(a.file), dataUrl: data ? bytesToDataUrl(data, a.mime || mimeFor(a.file)) : '' };
  });
  return validate(raw);
}

/**
 * Make sure a loaded file really is a PocketForge project (and fill in anything missing). Everything else it holds
 * comes along as it is -- 🎒 item types, ⚗️ recipes, 💰 currencies, 🎲 random tables, 🧩 shapes, ⭐ UI templates,
 * 📂 folders… (they were left out until v1.14) -- but not a tutorial's tag, nor 🏠 a card id from Your games
 * (home/library.ts): a .zip always opens as a game of its own.
 */
function validate(raw: any): Project {
  if (!raw || raw.format !== 'pocketforge') throw new Error("This doesn't look like a PocketForge project.");
  const { tutorial: _tutorial, libraryId: _libraryId, rooms, scene, ...rest } = raw;
  return {
    ...rest,
    format: 'pocketforge',
    // (📄 its own version: setProject brings an older one up to date, projectFormat.ts)
    version: Number.isInteger(raw.version) && raw.version >= 1 ? raw.version : 1,
    name: raw.name || 'Untitled',
    settings: { width: 800, height: 400, background: '#2d3a2e', showScore: true, ...raw.settings },
    objects: raw.objects ?? [],
    ...(Array.isArray(rooms) && rooms.length ? { rooms } : { scene: scene ?? [] }),
    assets: raw.assets ?? [],
  };
}

/** Turn an image file into an asset. */
export async function imageFileToAsset(file: File, id: string): Promise<Asset> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = file.type || mimeFor(file.name);
  return { id, name: file.name.replace(/\.[^.]+$/, ''), mime, dataUrl: bytesToDataUrl(bytes, mime) };
}

// ------------------------------------------------------------
// Export Game (.html)
// ------------------------------------------------------------
// Trick: PocketForge itself is ONE html file with all its code inside.
// To export a game, we copy that code + your project into a new html
// file. When it opens, it sees the embedded project and goes straight
// to "play mode" instead of the editor.
/** Rebuild a standalone html file from the running editor. Pass a project to make a play-only game. */
function buildHtml(project: Project | null, title: string): string | null {
  const script = document.querySelector<HTMLScriptElement>('script[type="module"]');
  const code = script && !script.src ? script.textContent : null;
  if (!code) return null; // happens in dev mode (npm run dev) — use the built version
  const styles = Array.from(document.querySelectorAll('style')).map((s) => s.textContent).join('\n');
  // Written in pieces so a closing script tag never appears literally inside our own code
  // (that would end PocketForge's own inline script early!).
  const endScript = ['<', '/script>'].join('');
  // "<" in your project is escaped for the same reason.
  const embed = project ? `<script>window.__POCKETFORGE_PLAY__ = ${JSON.stringify(project).replace(/</g, '\\u003c')};${endScript}\n` : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<title>${title.replace(/</g, '')}</title>
<style>${styles}</style>
${embed}<script type="module">${code}${endScript}
</head>
<body><div id="app"></div></body>
</html>`;
}

/** Export Game: one .html file anyone can play, offline. */
export function exportGameHtml(project: Project): boolean {
  const html = buildHtml(project, project.name);
  if (!html) return false;
  download(`${safeName(project.name)}.html`, html, 'text/html');
  return true;
}

/** Download PocketForge itself as one file, to keep in Files and open in Edge/Safari with no signal. */
export function downloadEditorHtml(): boolean {
  const html = buildHtml(null, 'PocketForge');
  if (!html) return false;
  download('PocketForge.html', html, 'text/html');
  return true;
}

// ------------------------------------------------------------
// Import sprite sheet (.zip) — e.g. from CCBS's "Sprites for PocketForge"
// ------------------------------------------------------------
// The zip holds sprite.json (the sheet's layout) and sheet.png (the picture).
// sprite.json uses the same numbers as our SpriteSheet type.
export interface ImportedSprite {
  name: string;
  sheet: import('./types').SpriteSheet;
  asset: Asset;
}

export async function openSpriteFile(file: File, id: string): Promise<ImportedSprite> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) throw new Error('That is not a sprite .zip.');
  const files = unzipSync(bytes);
  const jsonPath = Object.keys(files).find((p) => p.endsWith('sprite.json') && !p.startsWith('__MACOSX'));
  if (!jsonPath) throw new Error('No sprite.json in this zip.');
  const base = jsonPath.slice(0, -'sprite.json'.length);
  const raw = JSON.parse(strFromU8(files[jsonPath]));
  if (raw.format !== 'pocketforge-sprite') throw new Error("This zip isn't a PocketForge sprite sheet.");
  const png = files[base + 'sheet.png'];
  if (!png) throw new Error('No sheet.png in this zip.');
  const num = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : d);
  const sheet = {
    frameW: num(raw.frameW, 128),
    frameH: num(raw.frameH, 128),
    cols: num(raw.cols, 1),
    rows: num(raw.rows, 1),
    directions: num(raw.directions, 1),
    fps: num(raw.fps, 10),
    anims: (Array.isArray(raw.anims) ? raw.anims : [])
      .filter((a: any) => a && typeof a.name === 'string')
      .map((a: any) => ({ name: a.name, frames: num(a.frames, 1), row: Math.max(0, Math.round(a.row ?? 0)) })),
  };
  if (!sheet.anims.length) sheet.anims.push({ name: 'still', frames: 1, row: 0 });
  const name = String(raw.name || file.name.replace(/\.pfsprite\.zip$|\.zip$/i, '') || 'Sprite');
  return { name, sheet, asset: { id, name: `${name}-sheet`, mime: 'image/png', dataUrl: bytesToDataUrl(png, 'image/png') } };
}
