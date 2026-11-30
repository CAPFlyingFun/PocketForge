// editor/snapshots.ts
// ------------------------------------------------------------
// 📸 Snapshots: copies of the whole project kept on this device in
// IndexedDB (a project can be many MB with its pictures, too big
// for localStorage). Go back to any of them later.
// ------------------------------------------------------------
import { h, sheet, toast } from '../ui';
import { state, setProject } from './state';

const DB = 'pocketforge-snapshots';
const STORE = 'snaps';
const MAX_PER_PROJECT = 30;

interface Snap { id: string; project: string; name: string; at: number; auto: boolean; data: string; size: number }

/** 🗄 Open the database (made the first time). */
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('no IndexedDB')); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'id' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const done = (tx: IDBTransaction) => new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
const asPromise = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

/** All snapshots (their data too: only list screens that need it). */
async function allSnaps(): Promise<Snap[]> {
  const d = await db();
  try { return await asPromise(d.transaction(STORE, 'readonly').objectStore(STORE).getAll() as IDBRequest<Snap[]>); } finally { d.close(); }
}

/** 📸 Keep a copy of the open project (at most 30 per project: the oldest automatic ones go first). */
export async function saveSnapshot(name: string, auto = false): Promise<void> {
  const data = JSON.stringify(state.project);
  const project = state.project.name;
  const rec: Snap = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, project, name, at: Date.now(), auto, data, size: data.length };
  const d = await db();
  try {
    const store = d.transaction(STORE, 'readwrite');
    store.objectStore(STORE).put(rec);
    await done(store);
    // 🧹 trim: oldest automatic first, then the oldest of all
    const mine = (await allSnaps()).filter((s) => s.project === project).sort((a, b) => a.at - b.at);
    let extra = mine.length - MAX_PER_PROJECT;
    if (extra > 0) {
      const drop = [...mine.filter((s) => s.auto), ...mine.filter((s) => !s.auto)].slice(0, extra).map((s) => s.id);
      const tx = d.transaction(STORE, 'readwrite');
      drop.forEach((id) => tx.objectStore(STORE).delete(id));
      await done(tx);
    }
  } finally { d.close(); }
}

/** 🛟 A snapshot taken by itself before something big. Never throws. */
export async function autoSnapshot(reason: string): Promise<void> {
  try { await saveSnapshot('Auto: ' + reason, true); } catch { /* best effort */ }
}

async function deleteSnap(id: string) {
  const d = await db();
  try { const tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(id); await done(tx); } finally { d.close(); }
}

const sizeText = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function whenText(at: number): string {
  const d = new Date(at), now = new Date();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff === 0) return `Today ${time}`;
  if (diff === 1) return `Yesterday ${time}`;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })} ${time}`;
}

/** 📸 The snapshots sheet. */
export function openSnapshots(): void {
  const body = h('div');
  let showAll = true;
  const sorry = (_e?: unknown) => toast('Snapshots aren’t available on this device right now. ');

  const btnStyle = { minHeight: '40px', minWidth: '40px', padding: '0 12px' };

  const render = async () => {
    let snaps: Snap[] = [];
    try { snaps = await allSnaps(); } catch (e) { sorry(e); }
    const mine = state.project.name;
    const list = snaps.filter((s) => showAll || s.project === mine).sort((a, b) => b.at - a.at);

    const nameInput = h('input', { type: 'text', placeholder: 'Name this snapshot…', style: { flex: '1', minHeight: '40px', background: '#14161c', color: '#e8eaf0', border: '1px solid #262a34', borderRadius: '8px', padding: '0 10px', minWidth: '0' } }) as HTMLInputElement;
    const save = h('button', { class: 'tool', style: btnStyle, onclick: async () => {
      try { await saveSnapshot(nameInput.value.trim() || 'Snapshot', false); toast('📸 Snapshot saved'); render(); } catch (e) { sorry(e); }
    } }, '📸 Save');

    const rows = list.map((s) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', background: '#1a1d24', border: '1px solid #262a34', borderRadius: '8px', padding: '6px 8px' } },
      h('div', { style: { flex: '1', minWidth: '0' } },
        h('div', { style: { fontWeight: '600', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, s.name),
        h('div', { style: { color: '#9aa0ad', fontSize: '12px' } }, `${whenText(s.at)} · ${sizeText(s.size)}${showAll ? ' · ' + s.project : ''}`),
      ),
      h('button', { class: 'tool', style: btnStyle, onclick: async () => {
        if (!confirm(`Go back to "${s.name}"? Your open project is kept as an automatic snapshot first.`)) return;
        try {
          const project = JSON.parse(s.data);
          await autoSnapshot('before going back');
          setProject(project);
          toast('⏪ Went back to "' + s.name + '"');
          render();
        } catch (e) { sorry(e); }
      } }, 'Go back'),
      h('button', { class: 'tool', style: btnStyle, title: 'Delete', onclick: async () => {
        try { await deleteSnap(s.id); render(); } catch (e) { sorry(e); }
      } }, '🗑'),
    ));

    body.replaceChildren(
      h('div', { style: { display: 'flex', gap: '6px', marginBottom: '8px' } }, nameInput, save),
      h('p', { class: 'hint tiny', style: { color: '#9aa0ad', margin: '0 0 8px' } }, 'Auto: one before every template, import or going back.'),
      h('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', minHeight: '40px', color: '#e8eaf0' } },
        h('input', { type: 'checkbox', checked: showAll, onchange: (e: Event) => { showAll = (e.target as HTMLInputElement).checked; render(); } }),
        'Show every project’s snapshots (off: this one’s)'),
      h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
        rows.length ? rows : h('p', { style: { color: '#9aa0ad' } }, 'No snapshots yet.')),
    );
  };

  render();
  sheet('📸 Snapshots', body, { wide: false });
}
