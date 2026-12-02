// editor/sayHere.ts
// ------------------------------------------------------------
// 💬 SAY IT, AS THE EDITOR HEARS IT: the one place the parts are put together -- the Say it 2 parser (say/) with the
// vocabulary packs that are switched on (words/) and the custom commands kept in My Library, and GML read into blocks
// (gml/) when what's typed looks like code. The Say it box over the room, the one in the events view and the 🧭 Forge
// Assistant all ask here, so a sentence means the same wherever it's said.
// ------------------------------------------------------------
import type { Op } from '../ops/types';
import type { Here, SayAnswer, SayReading } from '../say/types';
import type { MechanicDef } from '../mechanics/types';
import type { VocabPack } from '../words/types';
import { GML } from '../gml';
import { BUILT_IN_PACKS } from '../words';
import { sayActions } from '../words/readBack';
import { state } from './state';

/** 🗂 Which vocabulary packs are on (kept on the device; the Native pack can't be switched off). */
const PACKS_KEY = 'pocketforge-say-packs';
export function packsOff(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(PACKS_KEY) ?? '[]') as string[]); } catch { return new Set(); }
}
export function setPackOn(id: string, on: boolean) {
  const off = packsOff();
  if (on) off.delete(id); else off.add(id);
  try { localStorage.setItem(PACKS_KEY, JSON.stringify([...off])); } catch { /* kept for this visit only */ }
}
/** Packs from My Library and Forge Packs (vocab packs kept there), beside the built-in ones. */
let morePacks: VocabPack[] = [];
export function setMorePacks(list: VocabPack[]) { morePacks = list; }
/** 💬 Custom Say it commands that are on (mechanics with phrases, kept in My Library). */
let commands: MechanicDef[] = [];
export function setCommands(list: MechanicDef[]) { commands = list; }
export function commandsOn(): MechanicDef[] { return commands; }

/** The packs a sentence is read with now. */
export function packsNow(): VocabPack[] {
  const off = packsOff();
  return [...BUILT_IN_PACKS, ...morePacks].filter((p) => p.id === 'native' || !off.has(p.id));
}
export function allPacks(): VocabPack[] { return [...BUILT_IN_PACKS, ...morePacks]; }

/** Where it's said, as the editor stands. */
export function hereNow(where: Here['where'], extra: Partial<Here> = {}): Here {
  return { where, node: state.selectedObjectId ?? undefined, room: state.roomId || undefined, ...extra };
}

/** The parser, once it's there (say/index.ts), put in by the editor as it starts. */
type Parser = { say: (text: string, p: typeof state.project, packs: VocabPack[], opts?: { here?: Here; commands?: MechanicDef[]; max?: number }) => SayAnswer; readingOps: (r: SayReading) => Op[] };
let parser: Parser | null = null;
export function useParser(p: Parser) { parser = p; }

/** 🎮 GML (or PocketForge code) typed into Say it: its blocks, for the node picked, in the event open (else Step). */
function gmlReading(text: string, here: Here): SayAnswer | null {
  if (!GML.looksLikeCode(text)) return null;
  const node = here.node ?? here.lastNode;
  if (!node) return { kind: 'none', missed: [], hint: 'That looks like code: pick a node first, and its blocks go in its event.' };
  const r = GML.gmlToBlocks(text, state.project, node);
  const event = here.event ?? { type: 'step' };
  const kept = r.actions.filter((a) => a.block === 'code').length;
  const sure = r.problems.length ? 0.3 : kept ? Math.max(0.5, 1 - kept / Math.max(1, r.actions.length)) : 1;
  const name = state.project.objects.find((o) => o.id === node)?.name ?? 'the node';
  const said = `🎮 Code read as ${r.actions.length} block${r.actions.length === 1 ? '' : 's'} for ${name}: ${sayActions(r.actions, packsNow())}` +
    (kept ? ` (${kept} kept as code: ${r.kept.map((k) => k.why).filter((w, i, a) => a.indexOf(w) === i).slice(0, 2).join('; ')})` : '');
  return { kind: 'readings', readings: [{ intents: [{ kind: 'logic', node, event, actions: r.actions }], missed: [], sure, said, used: ['gml'] }] };
}

/** 💬 What a sentence (or a line of code) comes to, here. */
export function sayNow(text: string, here: Here): SayAnswer {
  const code = gmlReading(text, here);
  if (code) return code;
  if (!parser) return { kind: 'none', missed: [], hint: 'Say it is getting ready…' };
  return parser.say(text, state.project, packsNow(), { here, commands });
}

/** 💬 Said with these commands instead of the ones that are on (the command editor's 🧪 TEST: the command being made
 *  added, switched on). */
export function sayWithCommands(text: string, here: Here, list: MechanicDef[]): SayAnswer {
  const code = gmlReading(text, here);
  if (code) return code;
  if (!parser) return { kind: 'none', missed: [], hint: 'Say it is getting ready…' };
  return parser.say(text, state.project, packsNow(), { here, commands: list });
}

/** A reading as the changes it makes. */
export function readingOps(r: SayReading): Op[] {
  if (parser) return parser.readingOps(r);
  const ops: Op[] = [];
  for (const it of r.intents) {
    if (it.kind === 'edit') { ops.push(...it.ops); continue; }
    ops.push({ op: 'event.ensure', node: { id: it.node }, event: it.event });
    for (const a of it.actions) ops.push({ op: 'block.add', node: { id: it.node }, event: it.event, block: a.block, args: a.args });
  }
  return ops;
}
