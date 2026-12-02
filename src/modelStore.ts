// modelStore.ts
// ------------------------------------------------------------
// 📦 MY MODELS — 3D models kept ON THIS DEVICE (not inside a project).
//
// A 3D model can be used two ways:
//   • KEEP ON THIS DEVICE: saved once in the browser's own database
//     (IndexedDB). Every project can use it, nothing is copied into the
//     project, and it works with no internet. Best for big models like the
//     Character Builder's bodies (~16 MB each).
//   • JUST THIS PROJECT (one-time): the model is put inside the project
//     itself (project.assets), like an image.
//
// A kept model remembers where it came from (its web address, if it had
// one), so a project that uses it can fetch it again on another device.
// An exported game always carries the models it uses inside it.
// ------------------------------------------------------------
import type { ModelLook } from './types';

/** What the list shows about a kept model (the bytes are fetched separately). */
export interface KeptModel {
  id: string;
  name: string;
  /** Size in bytes. */
  size: number;
  /** Where it was downloaded from, if anywhere (so it can be fetched again). */
  url?: string;
  /** When it was kept (ms since 1970). */
  added: number;
  /**
   * Kept ONCE with the Character Builder's own files (its bodies come from the builder's site): the same copy the
   * live character's room uses, not a second one.
   */
  shared?: boolean;
}

/** The service worker's cache of the Character Builder's files (public/sw.js CCBS_CACHE). */
const BUILDER_CACHE = 'pocketforge-ccbs-files';
/** A file of the Character Builder's site on this same website (the service worker keeps those in its cache). */
export function isBuilderFile(url?: string): boolean {
  try { return !!url && new URL(url).origin === location.origin && new URL(url).pathname.startsWith('/Custom-Character-Builder-System/'); } catch { return false; }
}
async function builderCache(): Promise<Cache | null> {
  try { return typeof caches === 'undefined' ? null : await caches.open(BUILDER_CACHE); } catch { return null; }
}
/** Put a builder file's bytes where the live character's room will find them (unless they're there already). */
async function shareBytes(url: string, blob: Blob): Promise<boolean> {
  const cache = await builderCache();
  if (!cache) return false;
  try {
    if (!(await cache.match(url))) await cache.put(url, new Response(blob, { headers: { 'content-type': 'model/gltf-binary', 'content-length': String(blob.size) } }));
    return true;
  } catch { return false; }
}

/** 🐜 Bug motion on (a preset's look: legs worked out from its skeleton). */
const BUG: Partial<ModelLook> = { bug: { on: true } };
/** Models anyone can add with one tap: the Character Builder's on its own site, the creatures beside PocketForge. */
export const MODEL_PRESETS: { key: string; name: string; url: string; aboutMb: number; note: string; look?: Partial<ModelLook> }[] = [
  {
    key: 'ccbs-female',
    name: 'CCBS Female Base Model',
    url: 'https://capflyingfun.github.io/Custom-Character-Builder-System/models/sarah-v2-body-slim.glb',
    aboutMb: 16,
    note: "The Character Builder's female body (rigged, 43 body shapes).",
  },
  {
    key: 'ccbs-male',
    name: 'CCBS Male Base Model',
    url: 'https://capflyingfun.github.io/Custom-Character-Builder-System/models/male-base.glb',
    aboutMb: 17,
    note: "The Character Builder's male body (rigged, same skeleton).",
  },
  // 🐜 TRADDOMIUM's insects (rigged, no animations: turn on 🐜 Bug motion and they walk)
  { key: 'trad-worker', name: 'Worker ant (TRADDOMIUM)', url: here('models/worker.glb'), aboutMb: 0.7, note: 'A worker ant: 6 legs, antennae, jaws. 🐜 Bug motion on.', look: BUG },
  { key: 'trad-queen', name: 'Winged queen ant (TRADDOMIUM)', url: here('models/queen-winged.glb'), aboutMb: 2.1, note: 'A winged queen: 6 legs, antennae, jaws, 4 wings (folded back). 🐜 Bug motion on.', look: { bug: { on: true, wings: 0, jaws: 1.2 } } },
  { key: 'trad-aphid', name: 'Aphid (TRADDOMIUM)', url: here('models/aphid.glb'), aboutMb: 1, note: 'An aphid: 6 legs and long antennae. 🐜 Bug motion on.', look: BUG },
  // 🐜 more of TRADDOMIUM's bugs and spiders (by way of Anthill Airways: every one rigged, 1 long, facing +z)
  { key: 'trad-major', name: 'Major ant (TRADDOMIUM)', url: here('models/major.glb'), aboutMb: 1, note: 'A major (soldier) ant: big head and jaws. 🐜 Bug motion on.', look: { bug: { on: true, jaws: 1.2 } } },
  { key: 'trad-larva', name: 'Ant larva (TRADDOMIUM)', url: here('models/larva.glb'), aboutMb: 0.2, note: 'A larva: no skeleton (it bobs, breathes and sways).', look: { idle: { bob: 0.6, breathe: 1, sway: 0.4 } } },
  { key: 'trad-housefly', name: 'Housefly (TRADDOMIUM)', url: here('models/housefly.glb'), aboutMb: 0.5, note: 'A housefly: 6 legs, wings folded back. 🐜 Bug motion on.', look: BUG },
  { key: 'trad-earthworm', name: 'Earthworm (TRADDOMIUM)', url: here('models/earthworm.glb'), aboutMb: 0.2, note: 'An earthworm: 🪱 wriggles (its own built-in moves).', look: { moves: 'wriggle' } },
  { key: 'trad-mimic', name: 'Ant-mimic spider (TRADDOMIUM)', url: here('models/ant-mimic.glb'), aboutMb: 0.5, note: 'A spider dressed as an ant: 8 legs. 🐜 Bug motion on.', look: BUG },
  { key: 'trad-jumping', name: 'Jumping spider (TRADDOMIUM)', url: here('models/jumping-spider.glb'), aboutMb: 0.5, note: 'A jumping spider: 8 legs. 🐜 Bug motion on.', look: BUG },
  { key: 'trad-wolf', name: 'Wolf spider (TRADDOMIUM)', url: here('models/wolf-spider.glb'), aboutMb: 0.6, note: 'A wolf spider: 8 legs. 🐜 Bug motion on.', look: BUG },
  { key: 'trad-widow', name: 'Black widow (TRADDOMIUM)', url: here('models/black-widow.glb'), aboutMb: 0.3, note: 'A black widow: 8 legs. 🐜 Bug motion on.', look: BUG },
  { key: 'trad-huntsman', name: 'Huntsman spider (TRADDOMIUM)', url: here('models/huntsman.glb'), aboutMb: 0.6, note: 'A huntsman: 8 long legs. 🐜 Bug motion on.', look: BUG },
  // 🦖 Beyond Extinction's island (by way of Anthill Airways)
  { key: 'be-dodo', name: 'Dodo (Beyond Extinction)', url: here('models/dodo.glb'), aboutMb: 0.5, note: 'A dodo with its own Walking and Running.' },
  { key: 'be-dilo', name: 'Dilophosaurus (Beyond Extinction)', url: here('models/dilo.glb'), aboutMb: 0.6, note: 'A Dilo: 🦖 its built-in Idle, Walk, Run, Menace (rears up) and Lunge (a bite).', look: { moves: 'dilo' } },
  { key: 'be-sarco', name: 'Sarcosuchus (Beyond Extinction)', url: here('models/sarcosuchus.glb'), aboutMb: 0.3, note: 'A giant croc: 4 legs walked by 🐜 Bug motion, its tail swaying.', look: { bug: { on: true, legs: 4 } } },
  { key: 'be-deino', name: 'Deinosuchus (Beyond Extinction)', url: here('models/deinosuchus.glb'), aboutMb: 0.4, note: 'A giant croc: 4 legs walked by 🐜 Bug motion, its tail swaying.', look: { bug: { on: true, legs: 4 } } },
  { key: 'be-megalodon', name: 'Megalodon (Beyond Extinction)', url: here('models/megalodon.glb'), aboutMb: 0.3, note: 'A giant shark: 🌊 swims (its own built-in moves).', look: { moves: 'swim' } },
  { key: 'be-mosasaurus', name: 'Mosasaurus (Beyond Extinction)', url: here('models/mosasaurus.glb'), aboutMb: 0.3, note: 'A sea lizard: 🌊 swims (its own built-in moves).', look: { moves: 'swim' } },
  { key: 'be-ichthyo', name: 'Ichthyosaurus (Beyond Extinction)', url: here('models/ichthyosaurus.glb'), aboutMb: 0.2, note: 'A fish-lizard: 🌊 swims (its own built-in moves).', look: { moves: 'swim' } },
];

/** A file that comes with PocketForge (beside its page), as a full web address. */
export function here(path: string) {
  try { return new URL(path, document.baseURI).href; } catch { return path; }
}

const DB = 'pocketforge-models';
const STORE = 'models';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      // Two stores: the list (small) and the bytes (big), so listing is quick.
      req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.result.createObjectStore('bytes');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(stores: string[], mode: IDBTransactionMode, work: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  return open().then((db) => new Promise<T | undefined>((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const req = work(t);
    t.oncomplete = () => { db.close(); resolve(req ? req.result : undefined); };
    t.onerror = () => { db.close(); reject(t.error); };
    t.onabort = () => { db.close(); reject(t.error ?? new Error('storage refused')); };
  }));
}

/** Every model kept on this device, newest first. */
export async function listModels(): Promise<KeptModel[]> {
  try {
    const all = (await tx<KeptModel[]>([STORE], 'readonly', (t) => t.objectStore(STORE).getAll())) ?? [];
    return all.sort((a, b) => b.added - a.added);
  } catch {
    return [];
  }
}

/** One kept model's details. */
export async function getModelInfo(id: string): Promise<KeptModel | undefined> {
  try { return await tx<KeptModel>([STORE], 'readonly', (t) => t.objectStore(STORE).get(id)); } catch { return undefined; }
}

/** A kept model's bytes (or undefined if it isn't on this device). */
export async function getModelBytes(id: string): Promise<ArrayBuffer | undefined> {
  const info = await getModelInfo(id);
  if (info?.shared && info.url) {
    // (kept with the Character Builder's files: read from there)
    try { const res = await (await builderCache())?.match(info.url); return res ? await res.arrayBuffer() : undefined; } catch { return undefined; }
  }
  try {
    const blob = await tx<Blob>(['bytes'], 'readonly', (t) => t.objectStore('bytes').get(id));
    return blob ? await blob.arrayBuffer() : undefined;
  } catch {
    return undefined;
  }
}

/** Keep a model on this device. Returns its id. Asks the browser not to clear it when space is low. */
export async function keepModel(name: string, data: Blob | ArrayBuffer, url?: string, id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)): Promise<KeptModel> {
  const blob = data instanceof Blob ? data : new Blob([data], { type: 'model/gltf-binary' });
  // The Character Builder's own bodies: kept once, in the cache its live characters read (no second copy).
  if (url && isBuilderFile(url) && (await shareBytes(url, blob))) {
    const info: KeptModel = { id, name, size: blob.size, url, added: Date.now(), shared: true };
    await tx([STORE], 'readwrite', (t) => { t.objectStore(STORE).put(info); });
    try { await navigator.storage?.persist?.(); } catch { /* fine */ }
    return info;
  }
  const info: KeptModel = { id, name, size: blob.size, url, added: Date.now() };
  await tx([STORE, 'bytes'], 'readwrite', (t) => {
    t.objectStore('bytes').put(blob, id);
    t.objectStore(STORE).put(info);
  });
  // (iOS may otherwise clear site storage it thinks is unused)
  try { await navigator.storage?.persist?.(); } catch { /* fine */ }
  return info;
}

/** Remove a kept model from this device. */
export async function forgetModel(id: string) {
  await tx([STORE, 'bytes'], 'readwrite', (t) => {
    t.objectStore('bytes').delete(id);
    t.objectStore(STORE).delete(id);
  });
}

/**
 * Builder bodies kept before they were shared: moved into the Character Builder's cache (if it hasn't them yet) and
 * their own copy let go, so the plain model and the live character use one copy. Run once as the editor starts.
 */
export async function shareWithBuilder() {
  for (const m of await listModels()) {
    if (m.shared || !m.url || !isBuilderFile(m.url)) continue;
    try {
      const blob = await tx<Blob>(['bytes'], 'readonly', (t) => t.objectStore('bytes').get(m.id));
      if (!blob || !(await shareBytes(m.url, blob))) continue;
      await tx([STORE, 'bytes'], 'readwrite', (t) => { t.objectStore('bytes').delete(m.id); t.objectStore(STORE).put({ ...m, shared: true }); });
    } catch { /* left as it is */ }
  }
}

/** The kept model that came from this address, if there is one. */
export async function findByUrl(url: string) {
  return (await listModels()).find((m) => m.url === url);
}

/**
 * Download a file, telling `progress` how far along it is (0..1, or -1 if the
 * size isn't known). Used for the presets and "From a web address".
 */
export async function download(url: string, progress: (share: number, mb: number) => void): Promise<Blob> {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText || 'error'} for ${url.split('/').pop()}`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body) return await res.blob();
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.byteLength;
    progress(total ? got / total : -1, got / 1e6);
  }
  return new Blob(parts as BlobPart[], { type: 'model/gltf-binary' });
}
