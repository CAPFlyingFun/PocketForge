// export/exportSheet.ts
// ------------------------------------------------------------
// 🎮 EXPORT GAME: one sheet, three kinds -- 🌐 a web page (.html), 🪟 Windows (.exe), 🤖 Android (.apk) -- made here on
// the phone, offline, with nothing from anyone else (the players ship with PocketForge: public/players/).
//   Shared: the app's icon (🔷 a node's picture, 😀 an emoji, 🖼 an image), its name and version.
//   Windows: a window the game's shape, or the whole screen.
//   Android: its app ID (the same for every update), which way the phone is held (the game's own ⚙️ Held), and the signing key (keyHold.ts:
//   held for this session only, kept by the person as a file).
// What's chosen is kept in the project (settings.app): nothing in it is secret.
// ------------------------------------------------------------
import { h, pickFile, sheet, toast } from '../ui';
import type { AppSettings, ObjectDef, Project } from '../types';
import { validAppId, type Hold } from './axml';
import { ANDROID_ICON_SIZES, apkFor, newAppId, versionCodeNow, type Density } from './apk';
import { exeFor, exeId } from './exe';
import { drawIcon, iconPngs, icoFromPngs, WINDOWS_ICON_SIZES, type IconSource } from './icons';
import { forgetKey, heldKey, heldSigner, keyBlocked, makeKey, onKeyChange, useKeyFile } from './keyHold';

export interface ExportHooks {
  project(): Project;
  /** The project with every 3D model it uses put inside (modelBytes.ts withModelsInside 'all'). */
  withModels(p: Project): Promise<Project>;
  /** The game as one page (files.ts buildHtml; null in dev mode). */
  html(p: Project, title: string): string | null;
  download(name: string, data: Uint8Array | string, mime: string): void;
  /** settings.app changed (the editor saves it). */
  changed(): void;
  /** The page opened afresh, the game kept first, and this sheet opened again on Android. */
  reopen(): void;
  /** A node's little picture (the editor's nodeIcon). */
  nodeIcon(o: ObjectDef): HTMLElement;
  /** An export made (a 🏅). */
  exported?(): void;
}

const KINDS = [
  { id: 'html', icon: '🌐', name: 'Web page', ext: '.html' },
  { id: 'exe', icon: '🪟', name: 'Windows', ext: '.exe' },
  { id: 'apk', icon: '🤖', name: 'Android', ext: '.apk' },
] as const;
type Kind = (typeof KINDS)[number]['id'];

/** The player programs, beside PocketForge on its site (kept offline by the service worker). */
const PLAYERS: Record<'exe' | 'apk', string> = { exe: 'players/pf-player-windows.exe', apk: 'players/pf-player-android.apk' };

const fileName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim() || 'My game';

/** The node an icon is taken from by default: the one the player controls, else the first with a picture. */
function defaultNode(p: Project): ObjectDef | undefined {
  const pictured = (o: ObjectDef) => ['emoji', 'image', 'sheet'].includes(o.sprite.shape);
  return p.objects.find((o) => o.playable && pictured(o)) ?? p.objects.find(pictured) ?? p.objects[0];
}

/** What an app's icon is drawn from. */
export function iconSourceOf(p: Project, app: AppSettings): IconSource {
  const bg = p.settings.background || '#2d3a2e';
  const icon = app.icon;
  if (icon?.from === 'emoji') return { kind: 'emoji', emoji: icon.emoji || '🎮', background: bg };
  if (icon?.from === 'image' && icon.dataUrl) return { kind: 'image', src: icon.dataUrl };
  const o = (icon?.from === 'node' ? p.objects.find((x) => x.id === icon.node) : undefined) ?? defaultNode(p);
  if (!o) return { kind: 'emoji', emoji: '🎮', background: bg };
  const s = o.sprite;
  if (s.shape === 'emoji') return { kind: 'emoji', emoji: s.emoji || '🎮', background: bg };
  const asset = s.assetId ? p.assets.find((a) => a.id === s.assetId) : undefined;
  if (asset && s.shape === 'image') return { kind: 'picture', src: asset.dataUrl, background: bg };
  if (asset && s.shape === 'sheet' && s.sheet) return { kind: 'picture', src: asset.dataUrl, background: bg, crop: { x: 0, y: 0, w: s.sheet.frameW, h: s.sheet.frameH } };
  if (s.shape === 'rect' || s.shape === 'circle') return { kind: 'shape', color: s.color, round: s.shape === 'circle', background: bg };
  return { kind: 'emoji', emoji: s.shape === 'model' ? '🧍' : '🎮', background: bg };
}

/** An image of their own, made no bigger than 512 a side (it's kept in the project). */
async function smallImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error("That picture couldn't be read.")); i.src = url; });
    const k = Math.min(1, 512 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}

async function player(kind: 'exe' | 'apk'): Promise<Uint8Array> {
  let r: Response;
  try { r = await fetch(new URL(PLAYERS[kind], document.baseURI).href); }
  catch { throw new Error('The player program couldn\'t be loaded. Open PocketForge from its website or your Home Screen app once while online, and it keeps it for offline use.'); }
  if (!r.ok) throw new Error(`The player program isn't here (${r.status}). Exporting apps works in PocketForge from its website or your Home Screen app.`);
  return new Uint8Array(await r.arrayBuffer());
}

/** Open the Export game sheet (on a kind: the one last used, else the web page). */
export function openExportSheet(hooks: ExportHooks, on?: Kind): void {
  const p = hooks.project();
  const app: AppSettings = (p.settings.app ??= {});
  let kind: Kind = on ?? app.kind ?? 'html';
  const name = () => (app.name ?? p.name).trim() || 'My game';
  // (the game's own setting, ⚙️ Game › Held: one setting for its hint to turn the phone and for its app)
  const hold = (): Hold => p.settings.hold ?? (p.settings.width >= p.settings.height ? 'sideways' : 'upright');
  if (!app.appId) app.appId = newAppId(name());
  let busy = false;
  const save = () => hooks.changed();

  const body = h('div', { class: 'ex' });
  const close = sheet('🎮 Export game', body, { onClose: () => stopKey() });
  const stopKey = onKeyChange(() => draw());

  const iconBox = h('canvas', { class: 'ex-icon', width: 144, height: 144 });
  let iconTurn = 0;
  const drawPreview = async () => {
    const turn = ++iconTurn;
    try {
      const c = await drawIcon(iconSourceOf(p, app), 144);
      if (turn !== iconTurn) return;
      const ctx = iconBox.getContext('2d')!;
      ctx.clearRect(0, 0, 144, 144);
      ctx.drawImage(c, 0, 0);
    } catch { /* (a picture that won't load: the box stays as it was) */ }
  };

  const chip = (label: string, on: boolean, act: () => void, extra = '') => h('button', { type: 'button', class: 'ex-chip' + (on ? ' on' : '') + extra, onclick: act }, label);

  function pickNode() {
    const list = h('div', { class: 'ex-nodes' }, p.objects.map((o) => h('button', {
      type: 'button', class: 'ex-node',
      onclick: () => { app.icon = { from: 'node', node: o.id }; save(); closeNodes(); void drawPreview(); },
    }, hooks.nodeIcon(o), h('span', null, o.name))));
    const closeNodes = sheet('🔷 Icon from a node', p.objects.length ? list : h('p', { class: 'ex-note' }, 'This game has no nodes yet.'));
  }

  function pickEmoji() {
    const now = app.icon?.from === 'emoji' ? app.icon.emoji : '';
    const box = h('input', { class: 'ex-inp ex-emoji-inp', value: now, placeholder: '🏎', enterkeyhint: 'done', maxlength: 16, 'aria-label': 'Emoji' }) as HTMLInputElement;
    const use = (e: string) => { const t = e.trim(); if (!t) return; app.icon = { from: 'emoji', emoji: t }; save(); closeEmoji(); void drawPreview(); };
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); use(box.value); } });
    const some = ['🎮', '🏎️', '🚀', '🐜', '🦖', '⚔️', '🏰', '👾', '⭐', '🐉', '🛡️', '🎯', '🍄', '💎', '🐸', '🌋'];
    const closeEmoji = sheet('😀 Icon from an emoji', h('div', { class: 'ex-emoji' },
      h('div', { class: 'ex-emoji-row' }, box, h('button', { type: 'button', class: 'ex-sm', onclick: () => use(box.value) }, 'Use')),
      h('div', { class: 'ex-emoji-grid' }, some.map((e) => h('button', { type: 'button', class: 'ex-emoji-btn', onclick: () => use(e) }, e))),
    ));
    setTimeout(() => box.focus(), 50);
  }

  async function pickImage() {
    const f = await pickFile('image/*');
    if (!f) return;
    try { app.icon = { from: 'image', dataUrl: await smallImage(f) }; save(); void drawPreview(); }
    catch (e) { toast((e as Error).message, 3000); }
  }

  function keyCard(): HTMLElement {
    const k = heldKey();
    const blocked = k ? null : keyBlocked();
    const when = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };
    let line: string;
    const buttons: HTMLElement[] = [];
    if (k) {
      line = `${k.madeHere ? 'Made just now · saved to Downloads' : `From your key file · made ${when(k.created)}`} · ${k.print.slice(0, 11)}`;
      buttons.push(h('button', { type: 'button', class: 'ex-sm', onclick: () => void chooseFile() }, '⤒ Use another'));
      buttons.push(h('button', { type: 'button', class: 'ex-sm', onclick: () => { forgetKey(); } }, 'Forget'));
    } else if (blocked) {
      line = blocked;
      buttons.push(h('button', { type: 'button', class: 'ex-sm', 'data-role': 'ex-reopen', onclick: () => hooks.reopen() }, '↻ Open afresh'));
    } else {
      line = 'None chosen yet this session. Kept in a file you keep, never in the browser.';
      buttons.push(h('button', { type: 'button', class: 'ex-sm', 'data-role': 'ex-key-file', onclick: () => void chooseFile() }, '⤒ Use my key file'));
      buttons.push(h('button', { type: 'button', class: 'ex-sm', 'data-role': 'ex-key-make', onclick: () => void make() }, '✨ Make a key'));
    }
    return h('div', { class: 'ex-key' + (k ? ' held' : '') },
      h('span', { class: 'ex-key-ico' }, '🔑'),
      h('div', { class: 'ex-key-text' }, h('div', { class: 'ex-key-title' }, 'Signing key'), h('div', { class: 'ex-key-line' }, line)),
      h('div', { class: 'ex-key-btns' }, buttons),
    );
  }

  async function chooseFile() {
    const f = await pickFile('');
    if (!f) return;
    try { await useKeyFile(f); toast('🔑 Key ready for this session', 1800); }
    catch (e) { alert((e as Error).message); }
  }

  async function make() {
    if (!confirm('Make a new signing key?\n\nIt\'s saved as PocketForge-signing-key.pfkey (Files › Downloads). Keep it somewhere safe and private: every update of your Android games has to be signed with it, and anyone who has it could sign one too.')) return;
    try {
      await makeKey((file) => hooks.download('PocketForge-signing-key.pfkey', file, 'application/octet-stream'));
      toast('🔑 Key made and saved: keep the file safe', 2600);
    } catch (e) { alert((e as Error).message); }
  }

  async function makeIt(btn: HTMLButtonElement) {
    if (busy) return;
    const title = name();
    if (kind === 'apk' && !validAppId(app.appId ?? '')) { alert('The app ID needs two or more parts, each starting with a letter: like com.pocketforge.racer.k7f2'); return; }
    if (kind === 'apk' && !heldSigner()) { alert('Choose a signing key first (🔑 above).'); return; }
    busy = true;
    const was = btn.textContent;
    btn.disabled = true;
    btn.textContent = '⏳ Making…';
    try {
      app.kind = kind;
      save();
      const project = await hooks.withModels(p);
      const html = hooks.html(project, title);
      if (!html) { toast('Export works in the built app (not dev mode).', 2600); return; }
      const file = fileName(title);
      if (kind === 'html') {
        hooks.download(`${file}.html`, html, 'text/html');
        toast('Exported! Open it in Edge/Safari to play 🎮', 2400);
      } else if (kind === 'exe') {
        const [base, pngs] = await Promise.all([player('exe'), iconPngs(iconSourceOf(p, app), WINDOWS_ICON_SIZES)]);
        const ico = icoFromPngs(WINDOWS_ICON_SIZES.map((size) => ({ size, png: pngs.get(size)! })));
        const exe = await exeFor(base, html, {
          id: exeId(app.appId ?? title), title, version: app.version?.trim() || '1.0',
          width: p.settings.width, height: p.settings.height, fullscreen: app.window === 'full', ico,
        });
        hooks.download(`${file}.exe`, exe, 'application/octet-stream');
        toast(`🪟 ${file}.exe made: copy it to a Windows PC and open it`, 3200);
      } else {
        const signer = heldSigner();
        if (!signer) throw new Error('Choose a signing key first (🔑 above).');
        const sizes = Object.values(ANDROID_ICON_SIZES);
        const [base, pngs] = await Promise.all([player('apk'), iconPngs(iconSourceOf(p, app), sizes)]);
        const icons: Partial<Record<Density, Uint8Array>> = {};
        for (const [d, size] of Object.entries(ANDROID_ICON_SIZES)) icons[d as Density] = pngs.get(size);
        const apk = await apkFor(base, {
          appId: app.appId!, label: title, versionCode: versionCodeNow(), versionName: app.version?.trim() || '1.0', hold: hold(), html, icons,
        }, signer);
        hooks.download(`${file}.apk`, apk, 'application/vnd.android.package-archive');
        toast(`🤖 ${file}.apk made: copy it to an Android phone or BlueStacks and open it`, 3400);
      }
      hooks.exported?.();
    } catch (e) {
      alert(`The ${KINDS.find((k) => k.id === kind)!.name} export didn't work:\n${(e as Error).message}`);
    } finally {
      busy = false;
      btn.disabled = false;
      btn.textContent = was;
    }
  }

  function draw() {
    const ext = KINDS.find((k) => k.id === kind)!.ext;
    const kinds = h('div', { class: 'ex-kinds' }, KINDS.map((k) => h('button', {
      type: 'button', class: 'ex-kind' + (k.id === kind ? ' on' : ''), 'data-kind': k.id,
      onclick: () => { kind = k.id; app.kind = k.id; save(); draw(); },
    }, h('span', { class: 'ex-kind-ico' }, k.icon), k.name, h('small', null, k.ext))));

    const nameBox = h('input', { class: 'ex-inp', value: name(), enterkeyhint: 'done', 'aria-label': 'Name' }) as HTMLInputElement;
    nameBox.addEventListener('change', () => { const v = nameBox.value.trim(); app.name = v && v !== p.name ? v : undefined; save(); draw(); });
    const verBox = h('input', { class: 'ex-inp', value: app.version ?? '1.0', enterkeyhint: 'done', inputmode: 'decimal', 'aria-label': 'Version' }) as HTMLInputElement;
    verBox.addEventListener('change', () => { const v = verBox.value.trim(); app.version = v && v !== '1.0' ? v : undefined; save(); });

    const parts: (HTMLElement | null)[] = [kinds];
    if (kind !== 'html') {
      parts.push(h('div', { class: 'ex-icon-row' },
        iconBox,
        h('div', { class: 'ex-icon-pick' },
          h('span', { class: 'ex-label' }, 'App icon'),
          h('div', { class: 'ex-row' },
            h('button', { type: 'button', class: 'ex-sm' + (!app.icon || app.icon.from === 'node' ? ' on' : ''), onclick: pickNode }, '🔷 From a node'),
            h('button', { type: 'button', class: 'ex-sm' + (app.icon?.from === 'emoji' ? ' on' : ''), onclick: pickEmoji }, '😀 Emoji'),
            h('button', { type: 'button', class: 'ex-sm' + (app.icon?.from === 'image' ? ' on' : ''), onclick: () => void pickImage() }, '🖼 Image'),
          ),
        ),
      ));
      void drawPreview();
    }
    parts.push(h('div', { class: 'ex-row' },
      h('label', { class: 'ex-fld', style: { flex: '2' } }, 'Name', nameBox),
      kind === 'html' ? null : h('label', { class: 'ex-fld' }, 'Version', verBox),
    ));
    if (kind === 'html') {
      parts.push(h('p', { class: 'ex-note' }, 'One file that plays in Safari, Edge or Chrome on any phone, tablet or PC, offline. Share it like any file.'));
    } else if (kind === 'exe') {
      parts.push(h('div', { class: 'ex-col' },
        h('span', { class: 'ex-label' }, 'Window'),
        h('div', { class: 'ex-row' },
          chip(`Game's shape ${p.settings.width}×${p.settings.height}`, app.window !== 'full', () => { app.window = undefined; save(); draw(); }),
          chip('Full screen', app.window === 'full', () => { app.window = 'full'; save(); draw(); }),
        ),
      ));
      parts.push(h('p', { class: 'ex-note' }, 'Plays on Windows 10 and 11, offline, its saves kept on that PC (F11: full screen). About 230 KB plus your game. The first time it opens, Windows may say “unknown publisher”: More info › Run anyway.'));
    } else {
      const idBox = h('input', { class: 'ex-inp ex-mono', value: app.appId ?? '', enterkeyhint: 'done', autocapitalize: 'off', autocorrect: 'off', spellcheck: false, 'aria-label': 'App ID' }) as HTMLInputElement;
      const idNote = h('span', { class: 'ex-bad' });
      const checkId = () => { const okId = validAppId(idBox.value.trim()); idBox.classList.toggle('bad', !okId); idNote.textContent = okId ? '' : 'Two or more parts, each starting with a letter (letters, digits, _)'; return okId; };
      idBox.addEventListener('input', checkId);
      idBox.addEventListener('change', () => { if (checkId()) { app.appId = idBox.value.trim(); save(); } });
      parts.push(h('label', { class: 'ex-fld' }, 'App ID (keep it the same for updates)', idBox, idNote));
      parts.push(h('div', { class: 'ex-col' },
        h('span', { class: 'ex-label' }, 'Hold the phone'),
        h('div', { class: 'ex-row' }, (['sideways', 'upright', 'either'] as const).map((w) =>
          chip(w[0].toUpperCase() + w.slice(1), hold() === w, () => { p.settings.hold = w; save(); draw(); }))),
      ));
      parts.push(keyCard());
      parts.push(h('p', { class: 'ex-note' }, 'Installs on Android 7 and up (and BlueStacks), offline, as an “unknown app”. Keep your key file backed up: an update has to be signed with the same key.'));
    }
    const go = h('button', { type: 'button', class: 'ex-go', 'data-role': 'ex-make' }, `⤓ Make ${fileName(name())}${ext}`) as HTMLButtonElement;
    go.onclick = () => void makeIt(go);
    if (kind === 'apk' && !heldKey()) go.classList.add('wait');
    parts.push(go);
    body.replaceChildren(...parts.filter((x): x is HTMLElement => !!x));
  }
  draw();
  void close;
}
