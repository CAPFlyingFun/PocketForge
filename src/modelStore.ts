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
}

/** Models anyone can add with one tap. They live on Joshua's other sites. */
export const MODEL_PRESETS: { key: string; name: string; url: string; aboutMb: number; note: string }[] = [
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
];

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
