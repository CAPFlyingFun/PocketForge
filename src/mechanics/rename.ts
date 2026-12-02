// mechanics/rename.ts
// ------------------------------------------------------------
// ✏️ A NODE RENAMED: what names it in the game's mechanics follows, as renameReferences (ops/core.ts) makes events,
// blocks and behaviour settings follow --
//   • a use's value of a 'node' parameter that names it -- its own, or the default it inherits -- is set to the new
//     name, so a linked use's events (made as the game starts) name it, and a copied use's, made again by
//     mechanic.set, aren't taken for events the maker changed;
//   • a name written into a definition the game keeps (a "When touching …" event's node, a block's node box), so a
//     linked use's events name it too. (The game's copy only: My Library's stays as it was -- another game's
//     Player is another node.)
// It imports nothing of ops/ (nor anything that does), so ops/core.ts can call it from renameReferences.
// ------------------------------------------------------------
import type { Project } from '../types';
import { BLOCK_MAP } from '../blocks';
import { keptDef, mechanicUses } from './uses';
import { paramsOf } from './values';

/** ✏️ A node renamed: the mechanic values and kept definitions that name it follow. How many places changed. */
export function renameNodeInMechanics(p: Project, from: string, to: string): number {
  if (!from || from === to) return 0;
  let n = 0;
  // each use's values (the definition says which are nodes)
  for (const obj of p.objects) for (const use of mechanicUses(obj)) {
    const def = keptDef(p, use.mechanic, use.version);
    if (!def) continue;
    for (const q of paramsOf(def)) {
      if (q.kind !== 'node') continue;
      const own = use.params && Object.prototype.hasOwnProperty.call(use.params, q.key) ? use.params[q.key] : undefined;
      if ((own !== undefined ? own : q.default) !== from) continue;
      use.params ??= {};
      if (to === q.default) delete use.params[q.key]; else use.params[q.key] = to;
      n++;
    }
  }
  // names written into the definitions the game keeps
  for (const def of Array.isArray(p.mechanics) ? p.mechanics : []) {
    for (const ev of Array.isArray(def?.makes?.events) ? def.makes.events : []) {
      if (!ev || typeof ev !== 'object') continue;
      if (ev.type === 'collision' && ev.param === from) { ev.param = to; n++; }
      for (const a of Array.isArray(ev.actions) ? ev.actions : []) {
        const bd = a && BLOCK_MAP[a.block];
        if (!bd || !a.args) continue;
        for (const q of bd.params) if (q.kind === 'object' && a.args[q.key] === from) { a.args[q.key] = to; n++; }
      }
    }
  }
  return n;
}
