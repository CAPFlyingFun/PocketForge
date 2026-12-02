// words/index.ts
// ------------------------------------------------------------
// 💬 THE VOCABULARY PACKS, and the checks every pack passes. The packs built in:
//   📘 Native            PocketForge's own words for every block, event, behaviour and editor change
//   🌱 Beginner English  plainer, looser ways of saying the same things
//   🎮 GML words         GameMaker's names for them (instance_destroy, audio_play_sound…)
// More come from My Library and Forge Packs (custom commands make a pack of their own: mechanics/).
// Say it (say/) reads with the packs that are on; Read it back (words/readBack.ts) says blocks with them.
// ------------------------------------------------------------
import type { Slot, VocabPack, WordEntry } from './types';
import { parsePhrase, phraseSlots, sureSlots, type PNode } from './grammar';
import { BLOCK_MAP, EVENT_MAP } from '../blocks';
import { BEHAVIOUR_MAP } from '../behaviours';
import { OP_KINDS } from '../ops';
import { NATIVE } from './packs/native';
import { BEGINNER } from './packs/beginner';
import { GML_WORDS } from './packs/gml';

export * from './types';
export { packOf } from './pack';
export { sayBlock, sayEvent, sayBehaviour, sayWhen } from './readBack';

/** The packs built in, in the order Say it tries them. */
export const BUILT_IN_PACKS: VocabPack[] = [NATIVE, BEGINNER, GML_WORDS];

const ROLES = new Set(['number', 'var', 'node', 'who', 'text', 'sound', 'room', 'story', 'table', 'path', 'tile', 'action', 'anim', 'key', 'color', 'emoji', 'seconds', 'degrees', 'direction', 'compare']);
const ID = /^[a-z0-9-]+\/(block|event|behaviour|op|command)\/[A-Za-z0-9_.-]+\/\d+$/;

/** The boxes a slot may fill for a target (null: any -- an op's fields aren't listed). */
function boxesOf(e: WordEntry): string[] | null {
  const t = e.target;
  if (t.kind === 'block') return BLOCK_MAP[t.id]?.params.map((q) => q.key) ?? [];
  if (t.kind === 'event') return ['param'];
  if (t.kind === 'behaviour') return BEHAVIOUR_MAP[t.id]?.settings.map((s) => s.key) ?? [];
  return null;
}

/** What's wrong with one entry (none: fine). */
export function checkEntry(e: WordEntry, packId?: string): string[] {
  const out: string[] = [];
  const at = `${e.id}`;
  if (!ID.test(e.id)) out.push(`${at}: an id is <pack>/<kind>/<target>/<n> ("native/block/addScore/1")`);
  else if (packId && !e.id.startsWith(`${packId}/`)) out.push(`${at}: its id should start with ${packId}/`);
  const t = e.target;
  // its target is there
  if (t.kind === 'block' && !BLOCK_MAP[t.id]) out.push(`${at}: there's no block ${t.id}`);
  if (t.kind === 'event' && !EVENT_MAP[t.type]) out.push(`${at}: there's no event ${t.type}`);
  if (t.kind === 'behaviour' && !BEHAVIOUR_MAP[t.id]) out.push(`${at}: there's no behaviour ${t.id}`);
  if (t.kind === 'op' && !(OP_KINDS as string[]).includes(t.op)) out.push(`${at}: there's no change ${t.op}`);
  if (t.kind === 'event' && t.param !== undefined && !EVENT_MAP[t.type]?.param) out.push(`${at}: the event ${t.type} has no setting`);
  const boxes = boxesOf(e);
  if (t.kind === 'block' && t.args && boxes) for (const k of Object.keys(t.args)) if (!boxes.includes(k)) out.push(`${at}: the block ${t.id} has no box ${k}`);
  if (t.kind === 'behaviour' && t.settings && boxes) for (const k of Object.keys(t.settings)) if (!boxes.includes(k)) out.push(`${at}: the behaviour ${t.id} has no setting ${k}`);
  // its slots
  const slots: Record<string, Slot> = e.slots ?? {};
  for (const [name, s] of Object.entries(slots)) {
    if (!ROLES.has(s.role)) out.push(`${at}: slot ${name}'s role ${s.role} isn't one there is`);
    const to = s.to ?? name;
    if (boxes && !boxes.includes(to)) out.push(`${at}: slot ${name} fills ${to}, which ${t.kind === 'event' ? 'an event (its setting is "param")' : `${t.kind} ${'id' in t ? t.id : ''}`} hasn't`);
    if (s.map && s.map !== 'negate' && s.map !== 'percent') out.push(`${at}: slot ${name}'s map is negate or percent`);
  }
  // its phrases
  if (!e.phrases.length) out.push(`${at}: it has no phrases`);
  const used = new Set<string>();
  for (const ph of e.phrases) {
    const r = parsePhrase(ph);
    if (!r.ok) { out.push(`${at}: ${r.problem}`); continue; }
    const named = phraseSlots(r.seq);
    for (const n of named) { used.add(n); if (!slots[n]) out.push(`${at}: “${ph}” uses {${n}}, which isn't one of its slots`); }
    // (a slot with no default has to be in every way of saying every phrase)
    const sure = sureSlots(r.seq);
    for (const [n, s] of Object.entries(slots)) if (s.default === undefined && !sure.includes(n) && named.includes(n)) out.push(`${at}: “${ph}” may leave out {${n}}, which has no default`);
    for (const [n, s] of Object.entries(slots)) if (s.default === undefined && !named.includes(n)) out.push(`${at}: “${ph}” hasn't {${n}}, which has no default`);
  }
  for (const n of Object.keys(slots)) if (!used.has(n)) out.push(`${at}: slot ${n} is in none of its phrases`);
  if (e.says) {
    const r = parsePhrase(e.says);
    if (!r.ok) out.push(`${at}: says ${r.problem}`);
    else for (const n of phraseSlots(r.seq)) if (!slots[n]) out.push(`${at}: says uses {${n}}, which isn't one of its slots`);
  }
  // its tests
  for (const test of e.tests ?? []) {
    if (!test.say.trim()) out.push(`${at}: a test with nothing to say`);
    if (test.make.kind !== t.kind) out.push(`${at}: “${test.say}” makes a ${test.make.kind}, but it's a ${t.kind}'s words`);
    if (test.make.args && boxes) for (const k of Object.keys(test.make.args)) if (!boxes.includes(k)) out.push(`${at}: “${test.say}” sets ${k}, which ${t.kind} ${'id' in t ? t.id : ''} hasn't`);
  }
  return out;
}

/** What's wrong with a pack (none: fine): its head, each entry, ids used once, synonyms. */
export function checkPack(pack: VocabPack): string[] {
  const out: string[] = [];
  if (!/^[a-z0-9-]+$/.test(pack.id)) out.push(`pack ${pack.id}: an id is lower-case letters, digits and -`);
  if (!Number.isInteger(pack.version) || pack.version < 1) out.push(`pack ${pack.id}: its version is a whole number from 1`);
  const ids = new Set<string>();
  for (const e of pack.entries) {
    if (ids.has(e.id)) out.push(`${e.id}: used twice`);
    ids.add(e.id);
    out.push(...checkEntry(e, pack.id));
  }
  const firsts = new Set<string>();
  for (const list of pack.synonyms ?? []) {
    if (list.length < 2) out.push(`pack ${pack.id}: a synonyms list needs two words or more (${list.join(', ')})`);
    if (firsts.has(list[0])) out.push(`pack ${pack.id}: two synonyms lists start with ${list[0]}`);
    firsts.add(list[0]);
  }
  return out;
}

/** Every phrase of an entry, read (the parser reads each once and keeps it). */
export function entryPhrases(e: WordEntry): PNode[][] {
  return e.phrases.map((ph) => parsePhrase(ph)).filter((r): r is { ok: true; seq: PNode[] } => r.ok).map((r) => r.seq);
}
