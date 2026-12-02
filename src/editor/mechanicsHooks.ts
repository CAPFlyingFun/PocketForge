// editor/mechanicsHooks.ts
// ------------------------------------------------------------
// 🧩 The mechanics screens' hooks (mechanicsUi/hooks.ts), made from the editor's own parts: the project, the node
// picked, the operations layer, the mechanics module, My Library, Say it (for a command's 🧪 TEST) and where a
// mechanic is used in this game and the games kept on this device.
// ------------------------------------------------------------
import { earn } from '../progress';
import type { MechanicsUiHooks } from './mechanicsUi/hooks';
import { MECHANICS } from '../mechanics';
import { whereUsed } from '../library/used';
import { homeStore } from '../home/homeLink';
import { editorHooks } from '../tutorial/hooks';
import { openMechanicPicker } from './mechanicsUi/mechanicsCard';
import { setOpen } from './folds';
import { changed, state } from './state';
import { checkHere, runOps } from './opsRun';
import { library } from './libraryLink';
import { commandsOn, hereNow, sayWithCommands } from './sayHere';

export function mechanicsHooks(): MechanicsUiHooks {
  return {
    project: () => state.project,
    node: () => state.project.objects.find((o) => o.id === state.selectedObjectId) ?? null,
    runOps: (ops, opts) => runOps(ops, opts),
    checkOps: checkHere,
    api: MECHANICS,
    keep: async (d) => {
      const r = await (await library()).put('mechanic', d, 'mine');
      earn(d.command?.phrases?.length ? 'command.made' : 'mechanic.saved', { id: d.id });
      return r;
    },
    list: async (k) => (await library()).list(k),
    trySay: (sentence, def) => sayWithCommands(sentence, hereNow('events'), [...commandsOn().filter((c) => c.id !== def.id), { ...def, command: def.command ? { ...def.command, on: true } : def.command }]),
    whereUsed: (d) => whereUsed(d.id, homeStore(), state.project),
    pickMechanic: () => openMechanicPicker(async () => (await library()).list('mechanic'), state.project),
    changed: (w) => changed(w ?? 'inspector'),
    showEvents: (o, g) => { setOpen(`${o.id}:grp:${g}`, true); state.selectedObjectId = o.id; editorHooks.showEvents(); },
  };
}
