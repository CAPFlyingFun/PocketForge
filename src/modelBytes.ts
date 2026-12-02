// modelBytes.ts
// ------------------------------------------------------------
// Where a live 3D model's file comes from, in this order:
//   1. inside the project (an asset: "just this project"),
//   2. kept on this device ("My models"),
//   3. its web address (downloaded now; kept on the device if it was a
//      kept model, so it's only fetched once per device).
// ------------------------------------------------------------
import type { ModelLook, Project } from './types';
import { download, findByUrl, getModelBytes, keepModel } from './modelStore';

/** data: URL -> bytes (without fetch, which some browsers refuse for big data URLs). */
export function dataUrlToBytes(url: string): ArrayBuffer {
  const b64 = url.slice(url.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export async function modelBytes(project: Project, look: ModelLook, asset?: string): Promise<ArrayBuffer> {
  // (a picture of the look's own: 🧊 a baked character's skin, a project asset)
  if (asset) {
    const a = project.assets.find((x) => x.id === asset);
    if (!a) throw new Error('a piece of her bake (a picture, her shape or her hair) is missing from the project');
    return dataUrlToBytes(a.dataUrl);
  }
  if (look.assetId) {
    const a = project.assets.find((x) => x.id === look.assetId);
    if (a) return dataUrlToBytes(a.dataUrl);
  }
  if (look.keptId) {
    const b = await getModelBytes(look.keptId);
    if (b) return b;
  }
  if (look.url) {
    // Another device: is it kept here under another id? Else fetch it (and keep it, as it was kept before).
    const there = await findByUrl(look.url);
    if (there) {
      const b = await getModelBytes(there.id);
      if (b) return b;
    }
    const blob = await download(look.url, () => {});
    if (look.keptId) {
      try { await keepModel(look.name, blob, look.url, look.keptId); } catch { /* full: use it once */ }
    }
    return await blob.arrayBuffer();
  }
  throw new Error(look.keptId ? 'it was kept on another device — add it to My models here' : 'the model file is missing');
}

/**
 * A copy of the project that CARRIES its models inside it:
 *   'all'      — every model (an exported game: it must play offline, anywhere);
 *   'portable' — models kept on this device that couldn't be downloaded again
 *                (no web address), so a saved .zip still opens on another device.
 * The project in the editor isn't changed.
 */
export async function withModelsInside(project: Project, which: 'all' | 'portable'): Promise<Project> {
  const copy: Project = JSON.parse(JSON.stringify(project));
  const made = new Map<string, string>(); // model key -> asset id
  for (const o of copy.objects) {
    const look = o.sprite.model;
    if (!look || o.sprite.shape !== 'model') continue;
    // (a Character Builder character has no model file: her save is in the project, her body comes from the builder's site)
    if (look.ccbs) { delete look.assetId; delete look.keptId; delete look.url; continue; }
    if (look.assetId && copy.assets.some((a) => a.id === look.assetId)) continue;
    if (which === 'portable' && look.url) continue;
    const key = look.keptId ?? look.url ?? look.name;
    let id = made.get(key);
    if (!id) {
      const bytes = await modelBytes(project, look);
      id = 'model-' + Math.random().toString(36).slice(2, 10);
      copy.assets.push({ id, name: look.name + '.glb', mime: 'model/gltf-binary', dataUrl: bytesToDataUrl(new Uint8Array(bytes)) });
      made.set(key, id);
    }
    look.assetId = id;
  }
  // 🧊 a baked character's hair is a file of the builder's (her body's site): carried inside too, so she has her hair
  // offline
  if (which === 'all') {
    const hairs = new Map<string, string>(); // its address -> asset id
    for (const o of copy.objects) {
      const h = o.sprite.model?.baked?.hair;
      if (!h || h.asset) continue;
      const url = new URL(h.file, builderSiteOf(o.sprite.model!)).href;
      let id = hairs.get(url);
      if (!id) {
        const bytes = await (await download(url, () => {})).arrayBuffer();
        id = 'hair-' + Math.random().toString(36).slice(2, 10);
        copy.assets.push({ id, name: `${h.style} hair.glb`, mime: 'model/gltf-binary', dataUrl: bytesToDataUrl(new Uint8Array(bytes)) });
        hairs.set(url, id);
      }
      h.asset = id;
    }
  }
  return copy;
}

/** The Character Builder's site a builder body came from (its file's address up to /models/), for her hair's files. */
export function builderSiteOf(look: ModelLook): string {
  const at = look.url?.search(/models\/[^/]+$/) ?? -1;
  return at > 0 ? look.url!.slice(0, at) : 'https://capflyingfun.github.io/Custom-Character-Builder-System/';
}

function bytesToDataUrl(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return `data:model/gltf-binary;base64,${btoa(bin)}`;
}
