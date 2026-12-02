// editor/libraryLink.ts
// ------------------------------------------------------------
// 📚 MY LIBRARY in the editor: where it opens (File › 📚 My Library…, the Game tab, Home), and what ⊕ Use does with a
// thing kept there -- a mechanic put on the node picked (copied, through the operations layer: Review changes when
// it's big, one undo step), a workflow started with the 🧭 Forge Assistant, a vocabulary pack or a command switched on
// for 💬 Say it. The library itself is library/ (kept on this device; exported and imported as files).
// ------------------------------------------------------------
import { isCommand, openLibrary, usesOfItem, type ForgeLibrary, type LibraryItem } from '../library';
import { openLibraryScreen } from '../library/libraryScreen';
import { packManager, type PackManager } from '../packs';
import { openPacksScreen } from '../packs/packsScreen';
import type { MechanicDef } from '../mechanics/types';
import type { WorkflowDef } from '../workflows/types';
import { setMoreWorkflows } from '../workflows';
import type { VocabPack } from '../words/types';
import type { ForgePack } from '../library/types';
import { setCommands, setMorePacks } from './sayHere';
import { homeStore } from '../home/homeLink';
import { runOps } from './opsRun';
import { toast } from '../ui';
import { earn } from '../progress';
import { selectedObject, state } from './state';

/** What else wants to know when the library changes (Say it's commands, the pickers). */
const listeners: (() => void)[] = [];
export function onLibraryChange(fn: () => void) { listeners.push(fn); }
const tell = () => listeners.forEach((fn) => { try { fn(); } catch { /* one listener's trouble isn't the rest's */ } });

/** Ways the library's things are put to work that live elsewhere (the assistant, Say it's packs): set by the editor. */
export const libraryUses: {
  workflow?: (item: LibraryItem) => void;
  words?: (item: LibraryItem) => void;
} = {};

let lib: Promise<ForgeLibrary> | null = null;
/** 📚 The library (opened the first time it's asked; the same one after). */
export function library(): Promise<ForgeLibrary> {
  if (!lib) {
    lib = openLibrary();
    lib.then((l) => { l.onChange?.(() => { void syncWorkflows(); tell(); }); void syncWorkflows(); }).catch(() => { /* the screen says so */ });
  }
  return lib;
}

/** 🧭 What's kept in My Library handed to the parts that use it: its workflows to the workflow engine (beside the
 *  built-in ones), its custom Say it commands that are on and its vocabulary packs to Say it. A Forge Pack's own
 *  workflows and words go too. */
async function syncWorkflows() {
  const l = await library();
  const packs = (await l.newest('pack')).map((i) => i.data as ForgePack);
  setMoreWorkflows([...(await l.newest('workflow')).map((i) => i.data as WorkflowDef), ...packs.flatMap((p) => p.workflows ?? [])]);
  const mechs = [...(await l.newest('mechanic')).map((i) => i.data as MechanicDef), ...packs.flatMap((p) => p.mechanics ?? [])];
  setCommands(mechs.filter((m) => m.command && m.command.on !== false && m.command.phrases?.length));
  setMorePacks([...(await l.newest('words')).map((i) => i.data as VocabPack), ...packs.flatMap((p) => p.words ?? [])]);
}

/** 📚 Open My Library. */
export function openMyLibrary() {
  openLibraryScreen({
    library: library(),
    canUse: (item) => {
      // (a command works by itself in 💬 Say it while it's kept: saying its phrase is how it's used)
      if (item.kind === 'mechanic' && isCommand(item)) return `Say “${(item.data as MechanicDef).command?.phrases[0] ?? item.name}” in 💬 Say it: it works while it’s here.`;
      if (item.kind === 'mechanic') return selectedObject() ? null : 'Pick a node first: ⊕ Use puts it on that node.';
      if (item.kind === 'workflow') return libraryUses.workflow ? null : 'The Forge Assistant runs workflows.';
      if (item.kind === 'words') return libraryUses.words ? null : 'Say it reads vocabulary packs.';
      return 'A Forge Pack’s parts are each in their own tab.';
    },
    use: async (item) => {
      if (item.kind === 'mechanic') {
        const obj = selectedObject();
        if (!obj) return false;
        const res = await runOps([{ op: 'mechanic.use', node: { id: obj.id }, mechanic: item.data as MechanicDef }], { by: '📚 My Library', selectMade: false });
        return !!res;
      }
      if (item.kind === 'workflow') { libraryUses.workflow?.(item); return true; }
      if (item.kind === 'words') { libraryUses.words?.(item); return true; }
      return false;
    },
    whereUsed: (item) => usesOfItem(item, homeStore(), state.project),
    changed: tell,
  });
}

// ============================================================
// 📦 Official packs (packs/): one manager, its updates kept in My Library
// ============================================================
let pm: PackManager | null = null;
export function packs(): PackManager {
  if (!pm) {
    pm = packManager({ library: library() });
    // 🏅 (a pack installed counts, once a pack: progress/)
    const install = pm.install.bind(pm);
    pm.install = (id, opts) => install(id, opts).then((d) => { if (d.ok && d.changed) earn('pack.installed', { id }); return d; });
  }
  return pm;
}
/** 📦 The Packs screen (File › 📦 Packs, and Home). */
export function openPacks() { openPacksScreen({ manager: packs(), changed: tell, openLibrary: openMyLibrary }); }
/** 📦 Packs already installed brought up to date (once a day, online, when the switch is on; never throws). */
export function autoUpdatePacks() {
  void packs().autoUpdate().then((r) => { if (r.updated.some((u) => u.changed)) { toast(r.words, 3500); tell(); } });
}
