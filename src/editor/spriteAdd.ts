// editor/spriteAdd.ts
// ------------------------------------------------------------
// ➕ ADD A SPRITE: one place to bring a look into the game, whatever it is:
//   🖼 a picture (png, jpg, webp, svg)      🎞 an animated GIF (becomes a sprite sheet that plays)
//   😀 an emoji                              🧊 a 3D model (.glb) photographed into sprites
//   🧍 a live 3D model (drawn fresh every frame)   🎨 draw one
// Each makes a node you can place straight away. Called from Create and from the Assets window.
// ------------------------------------------------------------
import type { Asset, ObjectDef, SpriteSheet } from '../types';
import { uid } from '../sample';
import { h, pickFile, sheet, toast } from '../ui';
import { imageFileToAsset } from '../files';
import { changed, state } from './state';

const EMOJIS = '😀 😎 🤖 👻 👾 🐜 🐞 🐝 🦋 🐸 🐢 🦖 🐉 🐟 🦀 🦄 🌳 🌵 🍎 🍄 ⭐ 💎 🔑 🚪 ❤️ 💣 🪙 🚀 ⚔️ 🛡️ 🏰 🪨 🔥 💧 ⚡ 🎁 🚗 ✈️ 🧱 🪵'.split(' ');

/** A free node name from a file or word. */
function freeName(base: string): string {
  const clean = base.replace(/[^\w]+/g, '') || 'Sprite';
  let name = clean, n = 2;
  while (state.project.objects.some((o) => o.name === name)) name = clean + n++;
  return name;
}

/** Make a node from a look, pick it and get ready to place it. */
function makeNode(name: string, sprite: ObjectDef['sprite']): ObjectDef {
  const p = state.project;
  const obj: ObjectDef = { id: uid(), name: freeName(name), sprite, events: [] };
  p.objects.push(obj);
  state.selectedObjectId = obj.id; state.selectedInstanceId = null; state.selectedIds = [];
  state.tab = 'object'; state.tool = 'place'; state.viewPan = false;
  changed('all');
  toast(`Made ${obj.name} — tap the scene to place it`, 3000);
  return obj;
}

const imageSize = (url: string) => new Promise<{ w: number; h: number }>((ok, bad) => {
  const im = new Image(); im.onload = () => ok({ w: im.naturalWidth || 64, h: im.naturalHeight || 64 }); im.onerror = () => bad(new Error('That picture could not be read.')); im.src = url;
});

/** 🖼 A picture file becomes an asset and a node. */
export async function addPicture(file: File): Promise<ObjectDef> {
  const asset: Asset = await imageFileToAsset(file, uid());
  state.project.assets.push(asset);
  const { w, h: hh } = await imageSize(asset.dataUrl);
  const k = Math.min(1, 96 / Math.max(w, hh));
  return makeNode(asset.name, { shape: 'image', assetId: asset.id, color: '#ffffff', w: Math.max(8, Math.round(w * k)), h: Math.max(8, Math.round(hh * k)), mask: { kind: 'precise' } });
}

/** 😀 An emoji becomes a node. */
export function addEmoji(emoji: string): ObjectDef {
  return makeNode('Emoji', { shape: 'emoji', emoji, color: '#4da3ff', w: 40, h: 40, mask: { kind: 'precise' } });
}

// ---------------- 🎞 GIF ----------------
interface GifFrame { rgba: Uint8ClampedArray; delay: number }
/** A small GIF reader (LZW, interlace, transparency, the three disposal modes), every frame composed full size. */
export function decodeGif(bytes: Uint8Array): { w: number; h: number; frames: GifFrame[] } {
  let p = 0;
  const u8 = () => bytes[p++], u16 = () => { const v = bytes[p] | (bytes[p + 1] << 8); p += 2; return v; };
  const sig = String.fromCharCode(...bytes.subarray(0, 6));
  if (sig !== 'GIF87a' && sig !== 'GIF89a') throw new Error('That is not a GIF.');
  p = 6;
  const W = u16(), H = u16(), flags = u8(); p += 2;
  let gct: Uint8Array | null = null;
  if (flags & 0x80) { const n = 3 * (1 << ((flags & 7) + 1)); gct = bytes.subarray(p, p + n); p += n; }
  const canvas = new Uint8ClampedArray(W * H * 4);
  const frames: GifFrame[] = [];
  let delay = 10, disposal = 0, trans = -1;
  const skipSub = () => { for (let n = u8(); n && p < bytes.length; n = u8()) p += n; };
  while (p < bytes.length) {
    const b = u8();
    if (b === 0x3b) break;
    if (b === 0x21) {
      const label = u8();
      if (label === 0xf9) { u8(); const f = u8(); delay = u16(); const t = u8(); disposal = (f >> 2) & 7; trans = f & 1 ? t : -1; u8(); }
      else skipSub();
    } else if (b === 0x2c) {
      const fx = u16(), fy = u16(), fw = u16(), fh = u16(), f = u8();
      let ct = gct;
      if (f & 0x80) { const n = 3 * (1 << ((f & 7) + 1)); ct = bytes.subarray(p, p + n); p += n; }
      const interlace = !!(f & 0x40);
      const min = u8();
      const data: number[] = [];
      for (let n = u8(); n && p < bytes.length; n = u8()) { for (let i = 0; i < n; i++) data.push(bytes[p + i]); p += n; }
      const idx = lzw(min, data, fw * fh);
      const before = disposal === 3 ? canvas.slice() : null;
      const rows: number[] = [];
      if (interlace) { for (const [s, st] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = s; y < fh; y += st) rows.push(y); } else for (let y = 0; y < fh; y++) rows.push(y);
      for (let r = 0; r < fh; r++) {
        const y = fy + rows[r];
        if (y >= H) continue;
        for (let x = 0; x < fw; x++) {
          const c = idx[r * fw + x];
          if (c === trans || !ct || x + fx >= W) continue;
          const o = (y * W + fx + x) * 4;
          canvas[o] = ct[c * 3]; canvas[o + 1] = ct[c * 3 + 1]; canvas[o + 2] = ct[c * 3 + 2]; canvas[o + 3] = 255;
        }
      }
      frames.push({ rgba: canvas.slice(), delay: Math.max(2, delay) * 10 });
      if (disposal === 2) for (let y = fy; y < Math.min(H, fy + fh); y++) canvas.fill(0, (y * W + fx) * 4, (y * W + Math.min(W, fx + fw)) * 4);
      else if (disposal === 3 && before) canvas.set(before);
      disposal = 0; trans = -1; delay = 10;
    } else break;
  }
  if (!frames.length) throw new Error('That GIF has no pictures in it.');
  return { w: W, h: H, frames };
}

function lzw(minCode: number, data: number[], total: number): Uint8Array {
  const out = new Uint8Array(total);
  const clear = 1 << minCode, end = clear + 1;
  const prefix = new Uint16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
  let size = minCode + 1, mask = (1 << size) - 1, next = end + 1, prev = -1, first = 0, bits = 0, acc = 0, pos = 0, o = 0;
  for (let i = 0; i < clear; i++) suffix[i] = i;
  while (o < total) {
    while (bits < size && pos < data.length) { acc |= data[pos++] << bits; bits += 8; }
    if (bits < size) break;
    const code = acc & mask; acc >>= size; bits -= size;
    if (code === clear) { size = minCode + 1; mask = (1 << size) - 1; next = end + 1; prev = -1; continue; }
    if (code === end) break;
    if (prev === -1) { out[o++] = suffix[code]; prev = code; first = code; continue; }
    let sp = 0, c = code;
    if (code >= next) { stack[sp++] = first; c = prev; }
    while (c >= clear) { stack[sp++] = suffix[c]; c = prefix[c]; }
    first = suffix[c]; stack[sp++] = first;
    if (next < 4096) { prefix[next] = prev; suffix[next] = first; next++; if ((next & mask) === 0 && next < 4096) { size++; mask = (1 << size) - 1; } }
    prev = code;
    while (sp > 0 && o < total) out[o++] = stack[--sp];
  }
  return out;
}

/** 🎞 A GIF becomes a sprite sheet (one row of frames) on a node that plays it. */
export async function addGif(file: File): Promise<ObjectDef> {
  const gif = decodeGif(new Uint8Array(await file.arrayBuffer()));
  const side = Math.min(128, Math.max(gif.w, gif.h));
  const k = side / Math.max(gif.w, gif.h);
  const fw = Math.max(1, Math.round(gif.w * k)), fh = Math.max(1, Math.round(gif.h * k));
  const n = Math.min(gif.frames.length, 64, Math.floor(4096 / fw));
  // (frames dropped evenly if a long GIF has more than fit)
  const pick = Array.from({ length: n }, (_, i) => gif.frames[Math.floor((i * gif.frames.length) / n)]);
  const cv = document.createElement('canvas'); cv.width = fw * n; cv.height = fh;
  const cx = cv.getContext('2d')!;
  const full = document.createElement('canvas'); full.width = gif.w; full.height = gif.h;
  const fx = full.getContext('2d')!;
  pick.forEach((f, i) => {
    fx.putImageData(new ImageData(f.rgba as unknown as Uint8ClampedArray<ArrayBuffer>, gif.w, gif.h), 0, 0);
    cx.imageSmoothingEnabled = true; cx.drawImage(full, i * fw, 0, fw, fh);
  });
  const avg = gif.frames.reduce((s, f) => s + f.delay, 0) / gif.frames.length;
  const fps = Math.max(1, Math.min(30, Math.round((1000 / avg) * (n / gif.frames.length))));
  const base = file.name.replace(/\.[^.]+$/, '') || 'gif';
  const asset: Asset = { id: uid(), name: `${base}-sheet`, mime: 'image/png', dataUrl: cv.toDataURL('image/png') };
  state.project.assets.push(asset);
  const sh: SpriteSheet = { frameW: fw, frameH: fh, cols: n, rows: 1, directions: 1, fps, anims: [{ name: 'play', frames: n, row: 0 }] };
  const dk = 96 / Math.max(fw, fh);
  return makeNode(base, { shape: 'sheet', assetId: asset.id, sheet: sh, color: '#ffffff', w: Math.round(fw * dk), h: Math.round(fh * dk) });
}

// ---------------- the chooser ----------------
/** ➕ The "Add a sprite" sheet. `after` runs once something was made (the Assets window refreshes). */
export function openSpriteAdd(after?: () => void) {
  let close = () => { /* set below */ };
  const run = (fn: () => Promise<unknown> | unknown) => async () => {
    try { await fn(); after?.(); } catch (err) { toast(`Could not add that: ${(err as Error).message}`, 4000); }
  };
  const tile = (icon: string, label: string, sub: string, act: () => void) => h('button', { type: 'button', class: 'sa-tile', onclick: () => { close(); act(); } },
    h('i', null, icon), h('b', null, label), h('small', null, sub));
  const emojiIn = h('input', { class: 'sa-emoji-in', placeholder: 'type or paste an emoji 😀', maxlength: 8, inputmode: 'text', 'aria-label': 'Emoji' }) as HTMLInputElement;
  const body = h('div', { class: 'sa-body' },
    h('div', { class: 'sa-grid' },
      tile('🖼', 'Picture', 'png, jpg, webp, svg', run(async () => { const f = await pickFile('image/*'); if (f) await addPicture(f); })),
      tile('🎞', 'Animated GIF', 'plays as a sprite', run(async () => { const f = await pickFile('image/gif,.gif'); if (f) await addGif(f); })),
      tile('🧊', '3D model', '.glb → sprites', run(async () => { const f = await pickFile(''); if (!f) return; toast('Loading 3D model… 🧊'); const m = await import('./modelImport'); await m.openModelImport(f); })),
      tile('🧍', 'Live 3D model', '.glb, drawn live', run(async () => { const m = await import('./liveModelPanel'); await m.openModelPicker(null); })),
      tile('🎨', 'Draw one', 'pixel painter', run(async () => {
        const { openSpritePainter } = await import('./spritePainter');
        openSpritePainter({ name: 'Sprite', w: 32, h: 32, title: '🎨 New sprite', onSave: (url, name, w, hh) => {
          const asset: Asset = { id: uid(), name, mime: 'image/png', dataUrl: url }; state.project.assets.push(asset);
          makeNode(name, { shape: 'image', assetId: asset.id, color: '#ffffff', w, h: hh, mask: { kind: 'precise' } }); after?.();
        } });
      }))),
    h('div', { class: 'sa-title' }, '😀 Emoji'),
    h('div', { class: 'sa-emojis' }, ...EMOJIS.map((e) => h('button', { type: 'button', class: 'sa-e', onclick: () => { close(); addEmoji(e); after?.(); } }, e))),
    h('div', { class: 'sa-row' }, emojiIn, h('button', { type: 'button', class: 'sa-go', onclick: () => {
      const v = emojiIn.value.trim(); if (!v) { toast('Type or paste an emoji first.'); return; } close(); addEmoji(v); after?.();
    } }, 'Add')));
  ensureCss();
  close = sheet('➕ Add a sprite', body);
}

function ensureCss() {
  if (document.getElementById('sa-style')) return;
  const st = document.createElement('style'); st.id = 'sa-style';
  st.textContent = `
.sa-body{display:flex;flex-direction:column;gap:10px}
.sa-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px}
.sa-tile{display:flex;flex-direction:column;align-items:center;gap:2px;padding:10px 6px;border-radius:12px;border:1px solid #2c3140;background:#232733;color:#e8eaf0;font:inherit;min-height:84px}
.sa-tile i{font-style:normal;font-size:26px}.sa-tile b{font-size:13px}.sa-tile small{font-size:11px;opacity:.65;text-align:center}
.sa-title{font-weight:700;font-size:13px;opacity:.8}
.sa-emojis{display:flex;flex-wrap:wrap;gap:4px}
.sa-e{width:44px;height:44px;font-size:24px;border-radius:10px;border:1px solid #2c3140;background:#232733}
.sa-row{display:flex;gap:6px}.sa-emoji-in{flex:1;min-width:0;height:44px;border-radius:10px;border:1px solid #2c3140;background:#0d0e12;color:#e8eaf0;padding:0 10px;font-size:18px}
.sa-go{height:44px;padding:0 18px;border-radius:10px;border:0;background:#3b82f6;color:#fff;font-weight:700}`;
  document.head.appendChild(st);
}
