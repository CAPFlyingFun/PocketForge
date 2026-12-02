// record/index.ts
// ------------------------------------------------------------
// 🎬 SHOW ME WHAT YOU MEAN: the maker does something in the editor for up to a minute (record/recordBar.ts shows
// 🔴 while it records), and what they did is offered back three ways -- as a 🧩 MECHANIC, a 💬 SAY IT COMMAND or a
// 🧭 WORKFLOW -- with its values found for them. This is the pure part: no page, no editor state, and the project is
// only ever READ (a recording never changes it).
//
//   startRecording(p)          the project as it was: its text, without its pictures, sounds and models (as
//                              editor/history.ts keeps an undo step), and the names of those
//   whatChanged(rec, now)      what was done, a Change each, said in words: nodes made / renamed / removed, looks and
//                              switches, events added / changed / removed (their node, kind and setting), blocks added /
//                              changed / removed (in which event), behaviours put on / taken off / set, variables made /
//                              changed / removed, copies placed / moved / removed, rooms, win & lose rules, settings --
//                              and, said plainly as "changed", everything else it doesn't read (tiles, stories...)
//   draftMechanic(rec, now)    the new events and blocks of ONE node, and the behaviours and variables they need, as one
//                              mechanic: its values found by the mechanics module (MechanicsApi.findParams), the
//                              suggested ones made its parameters (MechanicsApi.mechanicFromEvents)
//   draftCommand(rec, now)     the same with a 💬 phrase GUESSED from what was done ("make {node} draggable", "give
//                              {node} {most} health", "add {amount} to score") -- always said to be a guess
//   draftWorkflow(rec, now)    every node's changes as a 🧭 workflow: each node a question (the one shown on is its
//                              default), each value a question with what was recorded as its default, and what was
//                              done as its changes (ops with {step}s), repeat-safe so it can be run again
//   whatYouShowed(rec, now)    all of it at once, for the "🎬 What you showed me" sheet
//
// HOW EVENTS ARE TOLD APART (they have no ids): a node's events before and after are matched as two lists -- the
// longest run of events exactly the same, then one of the same kind and setting, then one of the same kind with the
// same blocks (its setting changed); what's left is added or removed. A matched pair's blocks the same way (the
// same block, then the same kind of block: its boxes changed). A node renamed is renamed in the project as it was
// first (ops/core.ts renameReferences), so "When touching Rock" becoming "When touching Stone" isn't a change of its
// own. A mechanic put on, changed or taken off is ONE change: the events it tags (EventDef.from) aren't listed again.
//
// HONEST LIMITS: only what the editor keeps as data is read; what isn't one of the kinds above is said as "changed"
// and offered as nothing. Taking things away, moving copies, renaming and mechanics taken off aren't offered (a
// mechanic, a command and a workflow make and set things); each draft says what it leaves out (`notes`).
// scripts/test-record.mts records real edits (ops/applyOps) and tries every draft.
// ------------------------------------------------------------
import type { Action, EventDef, Instance, ObjectDef, Project, Room, Sprite, VarDef, WinLoseRules } from '../types';
import type { EventRef, LookPatch, NodeRef, Op, Value } from '../ops/types';
import type { Settings, SettingValue } from '../behaviours/types';
import type { FoundParam, MechanicDef, MechanicParam, MechanicParamKind, MechanicsApi, MechanicUse } from '../mechanics/types';
import type { WorkflowCheck, WorkflowDef, WorkflowMake, WorkflowStep } from '../workflows/types';
import { SETTING_KEYS } from '../ops/types';
import { renameReferences } from '../ops/core';
import { BLOCK_MAP, EVENT_MAP, blockSummary, eventTitle } from '../blocks';
import { BEHAVIOUR_MAP, settingsOf } from '../behaviours';
import { MECHANICS } from '../mechanics';
import { fillParams, paramsUsed, PARAM_KEY } from '../mechanics/fill';
import { asNumber, canon } from '../mechanics/values';
import { keyName } from '../workflows/engine';
import { parsePhrase } from '../words/grammar';

// ============================================================
// GAME TUNING
// ============================================================
/** ⏱ How long a recording may be: a minute (the roadmap's "for a minute"). GAME TUNING. */
export const RECORD_MAX_S = 60;
/** 🧭 The most questions a workflow drafted from a recording asks: its nodes always, then its values in the order
 *  they were found until there are this many (the rest stay as they were recorded). GAME TUNING. */
export const QUESTIONS_MAX = 12;
/** 🧭 The most checks it makes ("Ship has its When touching … event"). GAME TUNING. */
export const CHECKS_MAX = 8;
/** 💬 A guessed phrase is this many letters at the most (a word is never cut). GAME TUNING. */
export const PHRASE_MAX = 60;
/** The most lines of what was done shown before "…and N more". GAME TUNING. */
export const LINES_MAX = 40;
/** Lists longer than this many × that many are matched greedily (the exact way costs their product). MEASURED: none
 *  of the sample games has a node of more than 60 events or an event of more than 80 blocks. */
const LCS_MAX = 250_000;

// ============================================================
// 🔴 A recording
// ============================================================
/** 🔴 A recording: the project as it was when it started, and when that was. */
export interface Recording {
  /** The project as text, without its pictures, sounds and models, live pictures, or its card id in Your games (what
   *  a change is: editor/history.ts). */
  text: string;
  /** When it started, ms since 1970. */
  startedAt: number;
  /** Its card id in Your games, to tell another game opened while it recorded. */
  libraryId?: string;
  /** Its pictures, sounds and models as they were: their names only (to say one was added). */
  assets: { id: string; name: string; mime: string }[];
}

/** A project's text without its assets, live pictures and card id (editor/history.ts textOf: what a change is). */
function textOf(p: Project): string {
  return JSON.stringify(p, (k, v: unknown) => (k === 'assets' || k === 'thumb' || k === 'libraryId' ? undefined : v));
}
/** A copy of a project as plain data (its assets left out): read from, never the project itself. */
function copyOf(p: Project): Project {
  const c = JSON.parse(textOf(p)) as Project;
  c.assets = [];
  return c;
}

/** 🔴 Start recording: the project as it is now (read only -- nothing of it is changed). */
export function startRecording(p: Project, at: number = Date.now()): Recording {
  return {
    text: textOf(p),
    startedAt: at,
    ...(typeof p.libraryId === 'string' ? { libraryId: p.libraryId } : {}),
    assets: (Array.isArray(p.assets) ? p.assets : []).map((a) => ({ id: a.id, name: a.name, mime: a.mime })),
  };
}
/** The project as it was when the recording started (a new copy each time; its assets left out). */
export function recordedProject(rec: Recording): Project {
  const p = JSON.parse(rec.text) as Project;
  p.assets = [];
  return p;
}
/** Whether `now` is another game than the one recorded (its card id in Your games differs). */
export function otherGame(rec: Recording, now: Project): boolean {
  return typeof rec.libraryId === 'string' && typeof now.libraryId === 'string' && rec.libraryId !== now.libraryId;
}

// ============================================================
// What changed
// ============================================================
/** A node's switches that are one value each. */
export type NodeFlag = 'playable' | 'gui' | 'persistent' | 'solidTiles' | 'layer';
/** A placed copy and its middle. */
export interface CopyAt { id: string; name?: string; x: number; y: number }
/** An event as a change names it: its kind and setting. */
export interface EventKind { type: string; param?: string }

/** A change in words: its icon and what it says. */
interface Said { icon: string; text: string }
/** 🎬 One thing that was done, said in words (`icon`, `text`), with what it is. Node ids are the project's. */
export type Change = Said & (
  | { kind: 'node.made'; node: string; name: string }
  | { kind: 'node.renamed'; node: string; from: string; to: string }
  | { kind: 'node.removed'; node: string; name: string; copies: number }
  | { kind: 'node.look'; node: string; name: string; look: Partial<Sprite>; was: Partial<Sprite> }
  | { kind: 'node.flag'; node: string; name: string; flag: NodeFlag; value: boolean | number; was: boolean | number }
  | { kind: 'event.added'; node: string; name: string; event: EventDef; index: number }
  | { kind: 'event.removed'; node: string; name: string; event: EventDef }
  | { kind: 'event.changed'; node: string; name: string; event: EventDef; index: number; was: { param?: string; off?: boolean; group?: string } }
  | { kind: 'block.added'; node: string; name: string; event: EventKind; index: number; at: number; action: Action }
  | { kind: 'block.changed'; node: string; name: string; event: EventKind; index: number; at: number; action: Action; was: Action }
  | { kind: 'block.removed'; node: string; name: string; event: EventKind; index: number; action: Action }
  | { kind: 'behaviour.on'; node: string; name: string; id: string; settings: Settings }
  | { kind: 'behaviour.off'; node: string; name: string; id: string }
  | { kind: 'behaviour.set'; node: string; name: string; id: string; settings: Settings; was: Settings; off?: boolean }
  | { kind: 'var.made'; node?: string; name?: string; var: VarDef }
  | { kind: 'var.changed'; node?: string; name?: string; var: VarDef; was: VarDef }
  | { kind: 'var.removed'; node?: string; name?: string; var: VarDef }
  | { kind: 'copy.placed' | 'copy.removed'; node: string; name: string; room: string; roomName: string; copies: CopyAt[] }
  | { kind: 'copy.moved'; node: string; name: string; room: string; roomName: string; copies: (CopyAt & { wasX: number; wasY: number })[] }
  | { kind: 'room.made'; room: string; roomName: string }
  | { kind: 'rules'; room?: string; roomName?: string; rules: WinLoseRules | null; was: WinLoseRules | null }
  | { kind: 'setting'; key: string; value: unknown; was: unknown }
  | { kind: 'mechanic'; node: string; name: string; use: string; mechanic: string; how: 'on' | 'off' | 'changed' }
  /** Something it doesn't read as one of the kinds above: said, and offered as nothing. */
  | { kind: 'other'; node?: string }
);
export type ChangeKind = Change['kind'];

// ---- small helpers ----
const clone = <T,>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)) as T);
const sameData = (a: unknown, b: unknown) => canon(a) === canon(b);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const lower = (s: string) => s.trim().toLowerCase();
/** The rooms, read (never made: rooms.ts roomsOf would move an older project's one scene into a room). */
function roomsIn(p: Project): Room[] {
  return p.rooms && p.rooms.length ? p.rooms : [{ id: 'room-1', name: 'Room 1', scene: p.scene ?? [] }];
}
/** An event's title, with its icon ("💥 When touching Rock"). */
const titleOf = (e: EventKind) => eventTitle({ type: e.type, ...(e.param !== undefined ? { param: e.param } : {}), actions: [] });
/** An event's title without its icon ("When touching Rock"). */
const bareTitle = (e: EventKind) => titleOf(e).replace(/^\S+\s+/, '');
/** A value in words: words in quotes, a list in [ ], the rest as it is. */
function valueWords(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(valueWords).join(', ')}]`;
  if (typeof v === 'string') return `“${v}”`;
  if (v === undefined || v === null) return '(none)';
  return String(v);
}
/** A copy's middle (its box's top left and its size: ops/index.ts copy.move's way round). */
function middleOf(i: Instance, o: ObjectDef | undefined): [number, number] {
  const w = (o?.sprite.w ?? 0) * (i.sx ?? 1), h = (o?.sprite.h ?? 0) * (i.sy ?? 1);
  return [Math.round((i.x + w / 2) * 10) / 10, Math.round((i.y + h / 2) * 10) / 10];
}
/** A behaviour's setting in words: its label, and its value as its box shows it. */
function settingWords(id: string, key: string, v: SettingValue | undefined): string {
  const sd = BEHAVIOUR_MAP[id]?.settings.find((s) => s.key === key);
  const label = (sd?.label ?? key).split(' (')[0];
  const opt = sd?.options?.find(([val]) => val === String(v));
  const said = sd?.kind === 'bool' ? (v === true || v === 'true' ? 'on' : 'off') : opt ? opt[1].split(' (')[0] : v === '' || v === undefined ? '(blank)' : String(v);
  return `${label}: ${said}`;
}
const behaviourName = (id: string) => { const d = BEHAVIOUR_MAP[id]; return d ? `${d.icon} ${d.name}` : id; };

/**
 * Two lists matched: the longest run that's exactly the same (`key`), then -- of what's left -- by each looser key in
 * turn, in order. What's matched exactly, every pair (each [before, after], by after's order), and what's left of each.
 */
function pairUp<T>(before: T[], after: T[], key: (x: T) => string, looser: ((x: T) => string)[]) {
  const bk = before.map(key), ak = after.map(key);
  const pairs = lcs(bk, ak);
  const exact = new Set(pairs.map(([, j]) => j));
  const usedB = new Set(pairs.map(([i]) => i)), usedA = new Set(exact);
  for (const loose of looser) {
    const bl = before.map(loose), al = after.map(loose);
    for (let j = 0; j < after.length; j++) {
      if (usedA.has(j)) continue;
      const i = bl.findIndex((x, k) => !usedB.has(k) && x === al[j]);
      if (i >= 0) { pairs.push([i, j]); usedA.add(j); usedB.add(i); }
    }
  }
  pairs.sort((x, y) => x[1] - y[1]);
  return {
    pairs, exact,
    added: after.map((_, j) => j).filter((j) => !usedA.has(j)),
    removed: before.map((_, i) => i).filter((i) => !usedB.has(i)),
  };
}
/** The longest common run of two lists of keys, as pairs of places (greedy past LCS_MAX). */
function lcs(a: string[], b: string[]): [number, number][] {
  const n = a.length, m = b.length;
  if (!n || !m) return [];
  const out: [number, number][] = [];
  if (n * m > LCS_MAX) {
    let j = 0;
    for (let i = 0; i < n && j < m; i++) { const k = b.indexOf(a[i], j); if (k >= 0) { out.push([i, k]); j = k + 1; } }
    return out;
  }
  const dp: Int32Array[] = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push([i, j]); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  return out;
}

/** Each node renamed, renamed in the project as it was too (what names it), so a rename isn't seen again in every
 *  event that names it. Two steps by way of names no one uses, so names swapped round don't meet. */
function applyRenames(p: Project, renames: { from: string; to: string }[]) {
  const tmp = renames.map((_, i) => `\u0001rec${i}\u0001`);
  renames.forEach((r, i) => renameReferences(p, r.from, tmp[i]));
  renames.forEach((r, i) => renameReferences(p, tmp[i], r.to));
}

/** The look a change can set (ops/types.ts LookPatch), and the rest of a picture. */
const LOOK_KEYS = ['shape', 'emoji', 'color', 'w', 'h', 'facing'] as const;
const LOOK_WORDS: Record<string, (v: unknown) => string> = {
  shape: (v) => `a${v === 'emoji' ? 'n' : ''} ${String(v)}`, emoji: (v) => String(v), color: (v) => `colour ${String(v)}`,
  w: (v) => `${String(v)} wide`, h: (v) => `${String(v)} tall`, facing: (v) => `facing ${String(v)}°`,
};
const FLAG_WORDS: Record<NodeFlag, [string, string]> = {
  playable: ['🎮', 'playable'], gui: ['📌', 'on the screen'], persistent: ['🔁', 'carried between rooms'], solidTiles: ['🧱', 'stopped by solid tiles'], layer: ['🗂', 'layer'],
};
/** A node's other parts, in words (said as changed; not offered). */
const NODE_OTHER: Record<string, string> = {
  ui: '🖼 its own UI', grid: '🔲 its board', parent: '🧩 its parent', pieceShape: '🧩 its shape on a grid', minimap: '🗺 how it shows on the minimap',
  uncontrolled: '🎮 what it does when not controlled', playerPrefix: '🏷️ its copies’ IDs',
};
/** A room's other parts, in words. */
const ROOM_OTHER: Record<string, string> = {
  name: 'its name', background: 'its background', transition: 'how it’s gone into', music: 'its music', width: 'its size', height: 'its size',
  camera: 'its camera', tiles: 'its tiles', paths: 'its paths', terrain: 'its terrain', view3d: 'its 3D view', viewAngle: 'its camera angle', ui: 'its UI',
};
/** The game's other parts, in words. */
const GAME_OTHER: Record<string, string> = {
  name: '✏️ The game’s name', tables: '🎲 Random tables', items: '🎒 Item types', recipes: '⚗️ Recipes', currencies: '💰 Currencies', stories: '💬 Stories',
  tiles: '🧱 Tiles', shapes: '🧩 Shapes', uiTemplates: '⭐ UI templates', tree: '📂 Folders', tutorial: '🎓 Its tutorial', mechanics: '🧩 The mechanics it keeps',
};

/** An event in words, briefly: its title, and its first blocks. */
function eventWords(ev: EventDef): string {
  const blocks = (ev.actions ?? []).map((a) => blockSummary(a));
  const shown = blocks.slice(0, 2).join(' · ');
  return `${titleOf(ev)}${blocks.length ? ` → ${shown}${blocks.length > 2 ? ` … (${plural(blocks.length, 'block')})` : ''}` : ''}`;
}

/** Compare one node, before and after (a node made: before is it with nothing). `mechName`: a mechanic's name by
 *  its id (the game's kept definitions), for the words. */
function compareNode(b: ObjectDef, a: ObjectDef, made: boolean, out: Change[], mechName: (id: string) => string) {
  const node = a.id, name = a.name;
  if (!made && b.name !== a.name) out.push({ kind: 'node.renamed', node, from: b.name, to: a.name, icon: '✏️', text: `${b.name} renamed ${a.name}` });

  // ---- its look ----
  if (!made) {
    const look: Partial<Sprite> = {}, was: Partial<Sprite> = {};
    for (const k of LOOK_KEYS) if (!sameData(b.sprite[k], a.sprite[k])) { (look as Record<string, unknown>)[k] = a.sprite[k]; (was as Record<string, unknown>)[k] = b.sprite[k]; }
    if (Object.keys(look).length) {
      const said = Object.entries(look).map(([k, v]) => (v === undefined ? `no ${k}` : LOOK_WORDS[k](v))).join(', ');
      out.push({ kind: 'node.look', node, name, look, was, icon: '🎨', text: `${name} looks: ${said}` });
    }
    const rest = (s: Sprite) => { const c = { ...s } as Record<string, unknown>; for (const k of LOOK_KEYS) delete c[k]; return c; };
    if (!sameData(rest(b.sprite), rest(a.sprite))) out.push({ kind: 'other', node, icon: '🖼', text: `${name}: its picture changed (pictures, sheets, models and masks have panels of their own)` });
  }

  // ---- its switches ----
  for (const flag of ['playable', 'gui', 'persistent', 'solidTiles', 'layer'] as NodeFlag[]) {
    const v = flag === 'layer' ? (a.layer ?? 0) : !!a[flag], w = flag === 'layer' ? (b.layer ?? 0) : !!b[flag];
    if (v === w || (made && !v)) continue;
    const [icon, words] = FLAG_WORDS[flag];
    out.push({ kind: 'node.flag', node, name, flag, value: v, was: w, icon, text: flag === 'layer' ? `${name} on layer ${String(v)}` : `${name}: ${v ? '' : 'not '}${words}` });
  }
  for (const [k, words] of Object.entries(NODE_OTHER)) {
    const x = (a as unknown as Record<string, unknown>)[k], y = (b as unknown as Record<string, unknown>)[k];
    if (!sameData(x, y)) out.push({ kind: 'other', node, icon: '⚙️', text: `${name}: ${words} changed` });
  }

  // ---- 🧩 its mechanics (one change each: the events a use tags aren't listed again) ----
  const usesB = new Map((b.mechanics ?? []).map((u) => [u.id, u])), usesA = new Map((a.mechanics ?? []).map((u) => [u.id, u]));
  const skip = new Set<string>();
  const defName = (u: MechanicUse) => mechName(u.mechanic);
  for (const [id, u] of usesA) {
    const was = usesB.get(id);
    if (!was) { skip.add(id); out.push({ kind: 'mechanic', node, name, use: id, mechanic: u.mechanic, how: 'on', icon: '🧩', text: `${name}: mechanic ${defName(u)} put on (${u.linked ? 'linked' : 'copied'})` }); }
    else if (!sameData(was, u)) { skip.add(id); out.push({ kind: 'mechanic', node, name, use: id, mechanic: u.mechanic, how: 'changed', icon: '🧩', text: `${name}: mechanic ${defName(u)} changed (its values, version or switch)` }); }
  }
  for (const [id, u] of usesB) if (!usesA.has(id)) { skip.add(id); out.push({ kind: 'mechanic', node, name, use: id, mechanic: u.mechanic, how: 'off', icon: '🧩', text: `${name}: mechanic ${defName(u)} taken off` }); }

  // ---- its behaviours ----
  const bB = new Map((b.behaviours ?? []).map((u) => [u.id, u])), bA = new Map((a.behaviours ?? []).map((u) => [u.id, u]));
  for (const [id, u] of bA) {
    const was = bB.get(id);
    if (!was) {
      const s = clone(u.settings ?? {});
      const said = Object.entries(s).map(([k, v]) => settingWords(id, k, v)).join(' · ');
      out.push({ kind: 'behaviour.on', node, name, id, settings: s, icon: BEHAVIOUR_MAP[id]?.icon ?? '🧲', text: `${name}: new behaviour ${BEHAVIOUR_MAP[id]?.name ?? id}${said ? ` (${said})` : ''}${u.off ? ', switched off' : ''}` });
      continue;
    }
    const sa = settingsOf(u), sb = settingsOf(was);
    const keys = [...new Set([...Object.keys(sa), ...Object.keys(sb)])].filter((k) => !sameData(sa[k], sb[k]));
    const offChanged = !!u.off !== !!was.off;
    if (!keys.length && !offChanged) continue;
    const settings: Settings = {}, wasS: Settings = {};
    for (const k of keys) { settings[k] = sa[k]; wasS[k] = sb[k]; }
    const said = [...keys.map((k) => `${settingWords(id, k, sa[k])} (was ${settingWords(id, k, sb[k]).split(': ').slice(1).join(': ')})`), ...(offChanged ? [u.off ? 'switched off' : 'switched on'] : [])];
    out.push({ kind: 'behaviour.set', node, name, id, settings, was: wasS, ...(offChanged ? { off: !!u.off } : {}), icon: BEHAVIOUR_MAP[id]?.icon ?? '🧲', text: `${name} · ${BEHAVIOUR_MAP[id]?.name ?? id}: ${said.join(', ')}` });
  }
  for (const id of bB.keys()) if (!bA.has(id)) out.push({ kind: 'behaviour.off', node, name, id, icon: '🗑', text: `${name}: behaviour ${BEHAVIOUR_MAP[id]?.name ?? id} taken off` });

  // ---- its variables ----
  compareVars(b.vars ?? [], a.vars ?? [], { node, name }, out);

  // ---- its events (those a changed mechanic tags aside) ----
  const keep = (e: EventDef) => !(e.from && skip.has(e.from.use));
  const B = b.events.filter(keep);
  const A = a.events.map((e, i) => ({ e, i })).filter((x) => keep(x.e));
  const m = pairUp(B, A.map((x) => x.e), (e) => canon(e), [(e) => `${e.type}|${e.param ?? ''}`, (e) => `${e.type}|${canon(e.actions)}`]);
  const evOut: { at: number; c: Change }[] = [];
  for (const j of m.added) {
    const { e, i } = A[j];
    const ev = clone(e);
    const n = (ev.actions ?? []).length;
    evOut.push({ at: i, c: { kind: 'event.added', node, name, event: ev, index: i, icon: '⚡', text: `${name}: new event ${eventWords(ev)}${n === 0 ? ' (no blocks yet)' : ''}` } });
  }
  for (const [bi, j] of m.pairs) {
    if (m.exact.has(j)) continue;
    const { e: ae, i } = A[j];
    const be = B[bi];
    const kindNow: EventKind = { type: ae.type, ...(ae.param !== undefined ? { param: ae.param } : {}) };
    const was: { param?: string; off?: boolean; group?: string } = {};
    const said: string[] = [];
    if ((be.param ?? '') !== (ae.param ?? '')) { was.param = be.param ?? ''; said.push(`was ${titleOf(be)}`); }
    if (!!be.off !== !!ae.off) { was.off = !!be.off; said.push(ae.off ? 'switched off' : 'switched on'); }
    if ((be.group ?? '') !== (ae.group ?? '')) { was.group = be.group ?? ''; said.push(ae.group ? `put in 🗂 ${ae.group}` : 'taken out of its group'); }
    if (said.length) evOut.push({ at: i, c: { kind: 'event.changed', node, name, event: clone(ae), index: i, was, icon: '⚡', text: `${name}: ${titleOf(ae)} — ${said.join(', ')}` } });
    // its blocks
    const bm = pairUp(be.actions ?? [], ae.actions ?? [], (x) => canon(x), [(x) => x.block]);
    for (const k of bm.added) {
      const action = clone(ae.actions[k]);
      evOut.push({ at: i + (k + 1) / 1e4, c: { kind: 'block.added', node, name, event: kindNow, index: i, at: k, action, icon: '🧱', text: `${name} · ${titleOf(ae)} → ${blockSummary(action)}` } });
    }
    for (const [x, k] of bm.pairs) {
      if (bm.exact.has(k)) continue;
      const action = clone(ae.actions[k]), wasA = clone(be.actions[x]);
      const parts: string[] = [];
      if (!sameData(action.args, wasA.args)) parts.push(`${blockSummary(action)} (was ${blockSummary(wasA)})`);
      if (!!action.off !== !!wasA.off) parts.push(`${parts.length ? '' : `${blockSummary(action)} `}switched ${action.off ? 'off' : 'on'}`);
      evOut.push({ at: i + (k + 1) / 1e4, c: { kind: 'block.changed', node, name, event: kindNow, index: i, at: k, action, was: wasA, icon: '🧱', text: `${name} · ${titleOf(ae)} · block ${k + 1}: ${parts.join(', ')}` } });
    }
    for (const x of bm.removed) {
      const action = clone(be.actions[x]);
      evOut.push({ at: i + 0.9999, c: { kind: 'block.removed', node, name, event: kindNow, index: i, action, icon: '🗑', text: `${name} · ${titleOf(ae)}: ${blockSummary(action)} deleted` } });
    }
  }
  for (const bi of m.removed) {
    const ev = clone(B[bi]);
    const n = (ev.actions ?? []).length;
    evOut.push({ at: Infinity, c: { kind: 'event.removed', node, name, event: ev, icon: '🗑', text: `${name}: event ${titleOf(ev)} deleted${n ? ` (and its ${plural(n, 'block')})` : ''}` } });
  }
  evOut.sort((x, y) => x.at - y.at);
  out.push(...evOut.map((x) => x.c));
}

/** Variables, before and after (a node's own, or 🌐 the game's). */
function compareVars(before: VarDef[], after: VarDef[], who: { node?: string; name?: string }, out: Change[]) {
  const whose = who.name ? `${who.name}’s` : '🌐 the game’s';
  const bm = new Map(before.map((v) => [v.name, v]));
  const am = new Map(after.map((v) => [v.name, v]));
  for (const [n, v] of am) {
    const was = bm.get(n);
    const extra = `${v.random ? ` (random ${v.random.min} to ${v.random.max})` : ''}${v.saved ? ', 💾 saved' : ''}`;
    if (!was) out.push({ kind: 'var.made', ...who, var: clone(v), icon: '🔢', text: `New variable: ${whose} ${n}, starting at ${valueWords(v.value)}${extra}` });
    else if (!sameData(was, v)) out.push({ kind: 'var.changed', ...who, var: clone(v), was: clone(was), icon: '🔢', text: `${whose} ${n} starts at ${valueWords(v.value)}${extra}${sameData(was.value, v.value) ? '' : ` (was ${valueWords(was.value)})`}` });
  }
  for (const [n, v] of bm) if (!am.has(n)) out.push({ kind: 'var.removed', ...who, var: clone(v), icon: '🗑', text: `Variable ${whose} ${n} deleted` });
}

/** Rules in words. */
function rulesWords(whose: string, r: WinLoseRules | null): string {
  return r ? `${whose} win & lose rules: ${plural(r.win?.length ?? 0, 'way')} to win, ${plural(r.lose?.length ?? 0, 'way')} to lose` : `${whose} win & lose rules taken away`;
}

/** The changes between the project as it was (B) and as it is (A), both copies (B's renames applied). */
function changesOf(B: Project, A: Project, recAssets: Recording['assets'], nowAssets: Project['assets']): Change[] {
  const out: Change[] = [];
  const bById = new Map(B.objects.map((o) => [o.id, o]));
  const aById = new Map(A.objects.map((o) => [o.id, o]));
  const mechName = (id: string) => [...(A.mechanics ?? []), ...(B.mechanics ?? [])].find((d) => d?.id === id)?.name ?? id;
  // ---- nodes ----
  for (const a of A.objects) {
    const b = bById.get(a.id);
    if (!b) {
      out.push({ kind: 'node.made', node: a.id, name: a.name, icon: '🔷', text: `New node ${a.name}${a.sprite.shape === 'emoji' && a.sprite.emoji ? ` (${a.sprite.emoji})` : ''}` });
      compareNode({ id: a.id, name: a.name, sprite: a.sprite, events: [] }, a, true, out, mechName);
    } else compareNode(b, a, false, out, mechName);
  }
  for (const b of B.objects) {
    if (aById.has(b.id)) continue;
    const copies = roomsIn(B).reduce((t, r) => t + r.scene.filter((i) => i.objectId === b.id).length, 0);
    out.push({ kind: 'node.removed', node: b.id, name: b.name, copies, icon: '🗑', text: `${b.name} deleted${copies ? ` (and its ${plural(copies, 'copy', 'copies')} in the rooms)` : ''}` });
  }

  // ---- rooms and their copies ----
  const roomsB = new Map(roomsIn(B).map((r) => [r.id, r]));
  const roomsA = roomsIn(A);
  for (const ra of roomsA) {
    const rb = roomsB.get(ra.id);
    if (!rb) out.push({ kind: 'room.made', room: ra.id, roomName: ra.name, icon: '🚪', text: `New room ${ra.name}` });
    const was: Room = rb ?? { id: ra.id, name: ra.name, scene: [] };
    // copies, by their ids, grouped by node
    const sb = new Map(was.scene.map((i) => [i.id, i])), sa = new Map(ra.scene.map((i) => [i.id, i]));
    const groups = new Map<string, { placed: CopyAt[]; removed: CopyAt[]; moved: (CopyAt & { wasX: number; wasY: number })[] }>();
    const group = (node: string) => { let g = groups.get(node); if (!g) { g = { placed: [], removed: [], moved: [] }; groups.set(node, g); } return g; };
    for (const [id, i] of sa) {
      const o = aById.get(i.objectId);
      const old = sb.get(id);
      const [x, y] = middleOf(i, o);
      if (!old) { group(i.objectId).placed.push({ id, ...(i.name ? { name: i.name } : {}), x, y }); continue; }
      const [wx, wy] = middleOf(old, bById.get(old.objectId) ?? o);
      if (old.x !== i.x || old.y !== i.y) group(i.objectId).moved.push({ id, ...(i.name ? { name: i.name } : {}), x, y, wasX: wx, wasY: wy });
      const rest = (c: Instance) => { const { x: _x, y: _y, ...r } = c; return r; };
      if (!sameData(rest(old), rest(i))) out.push({ kind: 'other', node: i.objectId, icon: '🔹', text: `${i.name ?? o?.name ?? id} in ${ra.name}: its own settings (size, turn, pin, lock…) changed` });
    }
    for (const [id, i] of sb) {
      if (sa.has(id) || !aById.has(i.objectId)) continue;
      const [x, y] = middleOf(i, bById.get(i.objectId));
      group(i.objectId).removed.push({ id, ...(i.name ? { name: i.name } : {}), x, y });
    }
    for (const [nodeId, g] of groups) {
      const name = aById.get(nodeId)?.name ?? bById.get(nodeId)?.name ?? nodeId;
      const at = (c: CopyAt) => `${Math.round(c.x)}, ${Math.round(c.y)}`;
      if (g.placed.length) out.push({ kind: 'copy.placed', node: nodeId, name, room: ra.id, roomName: ra.name, copies: g.placed, icon: '📍', text: g.placed.length === 1 ? `A copy of ${name} placed in ${ra.name} at ${at(g.placed[0])}` : `${plural(g.placed.length, 'copy', 'copies')} of ${name} placed in ${ra.name}` });
      if (g.moved.length) out.push({ kind: 'copy.moved', node: nodeId, name, room: ra.id, roomName: ra.name, copies: g.moved, icon: '✋', text: g.moved.length === 1 ? `${g.moved[0].name ?? name} moved to ${at(g.moved[0])}` : `${plural(g.moved.length, 'copy', 'copies')} of ${name} moved in ${ra.name}` });
      if (g.removed.length) out.push({ kind: 'copy.removed', node: nodeId, name, room: ra.id, roomName: ra.name, copies: g.removed, icon: '🗑', text: g.removed.length === 1 ? `${g.removed[0].name ?? name} taken out of ${ra.name}` : `${plural(g.removed.length, 'copy', 'copies')} of ${name} taken out of ${ra.name}` });
    }
    // its rules, and the rest of it
    if (!sameData(was.rules ?? null, ra.rules ?? null)) out.push({ kind: 'rules', room: ra.id, roomName: ra.name, rules: clone(ra.rules ?? null), was: clone(was.rules ?? null), icon: '🏁', text: rulesWords(`🚪 ${ra.name}’s own`, ra.rules ?? null) });
    if (rb) {
      const said = new Set<string>();
      for (const [k, words] of Object.entries(ROOM_OTHER)) {
        if (sameData((rb as unknown as Record<string, unknown>)[k], (ra as unknown as Record<string, unknown>)[k]) || said.has(words)) continue;
        said.add(words);
        out.push({ kind: 'other', icon: '🚪', text: k === 'name' ? `Room ${rb.name} renamed ${ra.name}` : `${ra.name}: ${words} changed` });
      }
    }
  }
  for (const [id, rb] of roomsB) if (!roomsA.some((r) => r.id === id)) out.push({ kind: 'other', icon: '🗑', text: `Room ${rb.name} deleted` });

  // ---- the game ----
  if (!sameData(B.rules ?? null, A.rules ?? null)) out.push({ kind: 'rules', rules: clone(A.rules ?? null), was: clone(B.rules ?? null), icon: '🏁', text: rulesWords('🌐 the game’s', A.rules ?? null) });
  const sB = B.settings as unknown as Record<string, unknown>, sA = A.settings as unknown as Record<string, unknown>;
  for (const key of [...new Set([...Object.keys(sB ?? {}), ...Object.keys(sA ?? {})])]) {
    if (sameData(sB?.[key], sA?.[key])) continue;
    if ((SETTING_KEYS as readonly string[]).includes(key)) out.push({ kind: 'setting', key, value: clone(sA?.[key]), was: clone(sB?.[key]), icon: '⚙️', text: `Game setting ${key}: ${valueWords(sA?.[key])} (was ${valueWords(sB?.[key])})` });
    else out.push({ kind: 'other', icon: '⚙️', text: `Game setting ${key} changed (it has a panel of its own)` });
  }
  compareVars(B.globals ?? [], A.globals ?? [], {}, out);
  const anyMechanic = out.some((c) => c.kind === 'mechanic');
  for (const [k, words] of Object.entries(GAME_OTHER)) {
    if (k === 'mechanics' && anyMechanic) continue;
    if (!sameData((B as unknown as Record<string, unknown>)[k], (A as unknown as Record<string, unknown>)[k])) out.push({ kind: 'other', icon: words.split(' ')[0], text: `${words.slice(words.indexOf(' ') + 1)} changed` });
  }
  // its pictures, sounds and models (their names: they aren't in the text)
  const had = new Set(recAssets.map((x) => x.id));
  const has = new Set((nowAssets ?? []).map((x) => x.id));
  const what = (mime: string) => (mime.startsWith('audio/') ? '🔊 sound' : mime.startsWith('image/') ? '🖼 picture' : '📦 file');
  for (const x of nowAssets ?? []) if (!had.has(x.id)) { const w = what(String(x.mime)); out.push({ kind: 'other', icon: w.split(' ')[0], text: `New ${w.split(' ')[1]} ${x.name}` }); }
  for (const x of recAssets) if (!has.has(x.id)) { const w = what(String(x.mime)); out.push({ kind: 'other', icon: '🗑', text: `The ${w.split(' ')[1]} ${x.name} deleted` }); }
  return out;
}

/**
 * 🎬 What was done between a recording's start and `now`, a Change each, in words. `now` is only read. Another game
 * opened meanwhile (its card id differs): one 'other' change saying so, and nothing else.
 */
export function whatChanged(rec: Recording, now: Project): Change[] {
  if (otherGame(rec, now)) return [{ kind: 'other', icon: '🔀', text: 'Another game was opened while it recorded: nothing to compare.' }];
  const B = recordedProject(rec), A = copyOf(now);
  const bById = new Map(B.objects.map((o) => [o.id, o]));
  const renames = A.objects.filter((o) => bById.has(o.id) && bById.get(o.id)!.name !== o.name).map((o) => ({ from: bById.get(o.id)!.name, to: o.name }));
  if (renames.length) applyRenames(B, renames);
  // (the names as they were stay the nodes' own: a rename is said once)
  return changesOf(B, A, rec.assets ?? [], Array.isArray(now.assets) ? now.assets : []);
}

/** The changes as the sheet lists them: a line each, the first LINES_MAX of them (and how many more). */
export function changeLines(changes: Change[]): { lines: { icon: string; text: string; kind: ChangeKind }[]; more: number } {
  return { lines: changes.slice(0, LINES_MAX).map((c) => ({ icon: c.icon, text: c.text, kind: c.kind })), more: Math.max(0, changes.length - LINES_MAX) };
}

// ============================================================
// What a draft is made from: each node's part, and the game's
// ============================================================
/** An event offered: whole (new, or its setting changed), or only the blocks added and changed in it. */
interface Piece {
  /** Where the event is in its node (now). */
  index: number;
  /** The event as offered (no group, no mechanic tag). */
  event: EventDef;
  whole: boolean;
  /** Its group (a whole new event's), kept for a workflow. */
  group?: string;
  /** Each of its blocks: its place in the node's event; and, for a block changed, the boxes that find it again. */
  blocks: { at: number; added: boolean; match: string[] }[];
  /** Its node has more than one event of its kind and setting: its blocks are found by all their boxes (a change
   *  names the FIRST event of a kind and setting -- on another node there's no "second" to name). */
  dup?: boolean;
}
/** What was done to one node. */
interface Part {
  obj: ObjectDef;
  made: boolean;
  pieces: Piece[];
  offs: { event: EventKind; nth?: number; off: boolean }[];
  behaviours: { id: string; settings: Settings; isNew: boolean }[];
  taken: string[];
  vars: VarDef[];
  look: LookPatch | null;
  flags: { flag: NodeFlag; value: boolean | number }[];
  copies: { roomName: string; count: number; at: [number, number][] }[];
  uses: MechanicUse[];
}
/** What was done to the game itself. */
interface GamePart {
  globals: VarDef[];
  rooms: string[];
  rules: { roomName?: string; made?: boolean; rules: WinLoseRules | null }[];
  settings: { key: string; value: unknown }[];
}
interface Ctx { after: Project; changes: Change[]; parts: Part[]; game: GamePart }

/** An event's setting as a change names it: its own, or '' for a kind that has one (so "the timer with none" is
 *  found, not the first timer). */
const paramRef = (e: EventKind) => e.param ?? (EVENT_MAP[e.type]?.param ? '' : undefined);
/** Which of its node's events of the same kind and setting it is (undefined: it's the only one). */
function nthOf(obj: ObjectDef, index: number): number | undefined {
  const e = obj.events[index];
  const same = obj.events.map((x, i) => ({ x, i })).filter(({ x }) => x.type === e.type && (x.param ?? '') === (e.param ?? ''));
  return same.length > 1 ? same.findIndex(({ i }) => i === index) : undefined;
}
/** A block with only the boxes its block has (an older project's other keys left out); null: no such block. */
function knownAction(a: Action): Action | null {
  const bd = BLOCK_MAP[a.block];
  if (!bd) return null;
  const args: Action['args'] = {};
  for (const q of bd.params) if (a.args && a.args[q.key] !== undefined) args[q.key] = a.args[q.key];
  return { block: a.block, args, ...(a.off ? { off: true } : {}) };
}
/** A sprite's look as a change can make it (LookPatch: a box, a circle or an emoji; pictures and models aren't). */
function lookOf(s: Partial<Sprite>): LookPatch {
  const out: LookPatch = {};
  if (s.shape === 'circle' || s.shape === 'emoji') out.shape = s.shape;
  if (typeof s.emoji === 'string' && s.emoji) out.emoji = s.emoji;
  if (typeof s.color === 'string') out.color = s.color;
  for (const k of ['w', 'h'] as const) if (typeof s[k] === 'number' && s[k]! >= 1 && s[k]! <= 4096) out[k] = s[k];
  if (typeof s.facing === 'number' && Number.isFinite(s.facing)) out.facing = s.facing;
  return out;
}

function contextOf(rec: Recording, now: Project): Ctx {
  const changes = whatChanged(rec, now);
  const after = copyOf(now);
  const byId = new Map(after.objects.map((o) => [o.id, o]));
  const parts = new Map<string, Part>();
  const partOf = (id: string): Part | null => {
    const obj = byId.get(id);
    if (!obj) return null;
    let p = parts.get(id);
    if (!p) { p = { obj, made: false, pieces: [], offs: [], behaviours: [], taken: [], vars: [], look: null, flags: [], copies: [], uses: [] }; parts.set(id, p); }
    return p;
  };
  /** Per node, per event: whole, or the blocks added / changed. */
  const evs = new Map<string, Map<number, { whole: boolean; blocks: Map<number, { added: boolean; match: string[] }> }>>();
  const evOf = (node: string, index: number) => {
    let m = evs.get(node); if (!m) { m = new Map(); evs.set(node, m); }
    let e = m.get(index); if (!e) { e = { whole: false, blocks: new Map() }; m.set(index, e); }
    return e;
  };
  const game: GamePart = { globals: [], rooms: [], rules: [], settings: [] };
  for (const c of changes) {
    switch (c.kind) {
      case 'node.made': { const p = partOf(c.node); if (p) { p.made = true; p.look = lookOf(p.obj.sprite); } break; }
      case 'node.look': { const p = partOf(c.node); if (p) { const l = lookOf(c.look); if (Object.keys(l).length) p.look = { ...(p.look ?? {}), ...l }; } break; }
      case 'node.flag': partOf(c.node)?.flags.push({ flag: c.flag, value: c.value }); break;
      case 'event.added': evOf(c.node, c.index).whole = true; break;
      case 'event.changed':
        if (c.was.param !== undefined) evOf(c.node, c.index).whole = true;
        if (c.was.off !== undefined) partOf(c.node)?.offs.push({ event: { type: c.event.type, ...(paramRef(c.event) !== undefined ? { param: paramRef(c.event) } : {}) }, nth: nthOf(byId.get(c.node)!, c.index), off: !!c.event.off });
        break;
      case 'block.added': evOf(c.node, c.index).blocks.set(c.at, { added: true, match: Object.keys(knownAction(c.action)?.args ?? {}) }); break;
      case 'block.changed': {
        const known = knownAction(c.action)?.args ?? {};
        const match = Object.keys(known).filter((k) => sameData(known[k], c.was.args?.[k]));
        evOf(c.node, c.index).blocks.set(c.at, { added: false, match });
        break;
      }
      case 'behaviour.on': partOf(c.node)?.behaviours.push({ id: c.id, settings: clone(c.settings), isNew: true }); break;
      case 'behaviour.set': if (Object.keys(c.settings).length) partOf(c.node)?.behaviours.push({ id: c.id, settings: clone(c.settings), isNew: false }); break;
      case 'behaviour.off': partOf(c.node)?.taken.push(c.id); break;
      case 'var.made': case 'var.changed':
        if (c.node) partOf(c.node)?.vars.push(clone(c.var)); else game.globals.push(clone(c.var));
        break;
      case 'copy.placed': {
        const p = partOf(c.node);
        const obj = byId.get(c.node);
        if (!p || !obj) break;
        const room = roomsIn(after).find((r) => r.id === c.room);
        const all = (room?.scene ?? []).filter((i) => i.objectId === c.node);
        const fresh = new Set(c.copies.map((x) => x.id));
        // (the new ones' middles first: copy.ensure places the missing ones there, in order)
        const at: [number, number][] = [...c.copies.map((x) => [x.x, x.y] as [number, number]), ...all.filter((i) => !fresh.has(i.id)).map((i) => middleOf(i, obj))];
        p.copies.push({ roomName: c.roomName, count: all.length, at });
        break;
      }
      case 'room.made': game.rooms.push(c.roomName); break;
      case 'rules': game.rules.push({ ...(c.roomName ? { roomName: c.roomName } : {}), ...(c.room && changes.some((x) => x.kind === 'room.made' && x.room === c.room) ? { made: true } : {}), rules: clone(c.rules) }); break;
      case 'setting': game.settings.push({ key: c.key, value: clone(c.value) }); break;
      case 'mechanic': {
        if (c.how !== 'on') break;
        const use = byId.get(c.node)?.mechanics?.find((u) => u.id === c.use);
        if (use) partOf(c.node)?.uses.push(clone(use));
        break;
      }
      default: break;
    }
  }
  // the pieces, in each node's order
  for (const [node, m] of evs) {
    const p = partOf(node);
    if (!p) continue;
    for (const index of [...m.keys()].sort((a, b) => a - b)) {
      const got = m.get(index)!;
      const ev = p.obj.events[index];
      if (!ev || !EVENT_MAP[ev.type]) continue;
      const places = got.whole ? ev.actions.map((_, k) => k) : [...got.blocks.keys()].sort((a, b) => a - b);
      const blocks: Piece['blocks'] = [];
      const actions: Action[] = [];
      for (const k of places) {
        const a = ev.actions[k] && knownAction(ev.actions[k]);
        if (!a) continue;
        actions.push(a);
        blocks.push({ at: k, added: got.whole || !!got.blocks.get(k)?.added, match: got.whole ? [] : got.blocks.get(k)?.match ?? [] });
      }
      if (!got.whole && !actions.length) continue;
      const event: EventDef = { type: ev.type, ...(ev.param !== undefined ? { param: ev.param } : {}), actions, ...(got.whole && ev.off ? { off: true } : {}) };
      const dup = nthOf(p.obj, index) !== undefined;
      p.pieces.push({ index, event, whole: got.whole, ...(got.whole && ev.group ? { group: ev.group } : {}), blocks, ...(dup ? { dup } : {}) });
    }
  }
  // (a node made with nothing else done to it is still a part: a workflow makes it)
  const ordered = after.objects.map((o) => parts.get(o.id)).filter((p): p is Part => !!p);
  return { after, changes, parts: ordered, game };
}

/** How much of a mechanic a node's part is: its blocks, its events, behaviours (2 each) and variables. */
const mechanicWeight = (p: Part) => p.pieces.reduce((t, x) => t + x.event.actions.length + (x.whole ? 1 : 0), 0) + p.behaviours.length * 2 + p.vars.length;
/** The node a mechanic is made from: the one with the most of a mechanic done to it (the first of equals). */
function mainPart(cx: Ctx): Part | null {
  let best: Part | null = null;
  for (const p of cx.parts) if (mechanicWeight(p) > 0 && (!best || mechanicWeight(p) > mechanicWeight(best))) best = p;
  return best;
}

// ============================================================
// 🧩 A mechanic
// ============================================================
/** 🧩 A mechanic drafted from a recording. */
export interface MechanicDraft {
  def: MechanicDef;
  /** Every value found that could be one of its values (those in `def.params` were chosen: the suggested ones,
   *  unless others were asked for). Hand them back as `chosen` (DraftOptions) to draft it again with others. */
  found: FoundParam[];
  /** The node it was made from (as it is now). */
  node: { id: string; name: string };
  /** For 🧩 Save as mechanic (editor/mechanicsUi/saveSheet.ts openSaveAsMechanic): the node and where its recorded
   *  events are in it now (null: no events were recorded -- only behaviours or variables). */
  sheet: { node: string; at: number[] } | null;
  /** The save sheet, opened on `sheet`, would keep just this: each event was made whole in the recording, and
   *  nothing but variables its events use goes with them. False: it would keep the whole of each event (what was
   *  there before too), and none of the behaviours. */
  fits: boolean;
  /** What it leaves out, in words. */
  notes: string[];
}
/** How a draft is made. */
export interface DraftOptions {
  /** The values to make its parameters (found ones, as `found` lists them; their keys and labels may be changed).
   *  Left out: the suggested ones. */
  chosen?: FoundParam[];
  /** Its id (left out: mine.<its name>-<when it was recorded>). */
  id?: string;
  name?: string;
  icon?: string;
  what?: string;
}

/** Letters and digits of a name, joined by - (for an id). */
function slug(s: string, max = 32): string {
  return String(s ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/g, '') || 'shown';
}
/** A key like `base` that isn't taken (base, base2…). */
function freeKey(base: string, taken: Set<string>): string {
  const clean = String(base ?? '').replace(/[^A-Za-z0-9_]/g, '').replace(/^\d+/, '') || 'value';
  if (!taken.has(clean)) return clean;
  let n = 2;
  while (taken.has(`${clean}${n}`)) n++;
  return `${clean}${n}`;
}
/** A name for what was done to a node: its behaviours' and events' names ("Draggable + When this is tapped"). */
function guessName(parts: Part[]): string {
  const names: string[] = [];
  for (const p of parts) {
    names.push(...p.behaviours.filter((b) => b.isNew).map((b) => BEHAVIOUR_MAP[b.id]?.name ?? b.id));
    names.push(...p.pieces.map((x) => (x.whole ? bareTitle(x.event) : blockSummary(x.event.actions[0]))));
    names.push(...p.behaviours.filter((b) => !b.isNew).map((b) => BEHAVIOUR_MAP[b.id]?.name ?? b.id));
    if (!p.pieces.length && !p.behaviours.length) names.push(...p.vars.map((v) => `${v.name}`));
  }
  const unique = [...new Set(names.filter(Boolean))];
  let name = unique.slice(0, 2).join(' + ') + (unique.length > 2 ? ' …' : '');
  if (!name) name = parts.length ? `${parts[0].obj.name}’s recording` : 'What I showed';
  return name.length > 48 ? `${name.slice(0, 46).trimEnd()}…` : name;
}
/** A FoundParam's kind for a behaviour setting (null: not offered). */
function settingKind(id: string, key: string, v: SettingValue): { kind: MechanicParamKind; options?: [string, string][]; min?: number; max?: number } | null {
  const sd = BEHAVIOUR_MAP[id]?.settings.find((s) => s.key === key);
  if (!sd) return null;
  switch (sd.kind) {
    case 'number': return asNumber(v) !== null ? { kind: 'number', ...(sd.min !== undefined ? { min: sd.min } : {}), ...(sd.max !== undefined ? { max: sd.max } : {}) } : null;
    case 'expr': return asNumber(v) !== null ? { kind: 'number' } : null;
    case 'bool': return { kind: 'bool' };
    case 'choice': return sd.options?.length && sd.options.some(([x]) => x === String(v)) ? { kind: 'choice', options: sd.options.map(([x, l]) => [x, l] as [string, string]) } : null;
    case 'object': return typeof v === 'string' && v.trim() ? { kind: 'node' } : null;
    case 'text': return typeof v === 'string' ? { kind: 'text' } : null;
    case 'color': return typeof v === 'string' ? { kind: 'color' } : null;
    case 'sound': return typeof v === 'string' && v ? { kind: 'sound' } : null;
    default: return null;
  }
}
/** A value found in a behaviour's setting or a variable, with what it is (extra to FoundParam). */
interface Extra { found: FoundParam; options?: [string, string][]; min?: number; max?: number; where: 'behaviour' | 'var'; owner: string; key: string }

/** The values of a part's behaviours and variables that could be parameters (keys not in `taken`, which grows). */
function extrasOf(part: Part, taken: Set<string>): Extra[] {
  const out: Extra[] = [];
  for (const b of part.behaviours) {
    const bd = BEHAVIOUR_MAP[b.id];
    for (const [k, v] of Object.entries(b.settings)) {
      const sk = settingKind(b.id, k, v);
      if (!sk) continue;
      const label = (bd?.settings.find((s) => s.key === k)?.label ?? k).split(' (')[0];
      const key = freeKey(k, taken); taken.add(key);
      const suggested = sk.kind === 'number' ? asNumber(v) !== 0 && asNumber(v) !== 1 : sk.kind === 'node' || sk.kind === 'choice' || (sk.kind === 'text' && String(v).trim() !== '');
      out.push({ found: { key, label, kind: sk.kind, default: v, at: [`${bd?.icon ?? '🧲'} ${bd?.name ?? b.id} · ${label}`], suggested }, ...(sk.options ? { options: sk.options } : {}), ...(sk.min !== undefined ? { min: sk.min } : {}), ...(sk.max !== undefined ? { max: sk.max } : {}), where: 'behaviour', owner: b.id, key: k });
    }
  }
  for (const v of part.vars) {
    const kind: MechanicParamKind | null = typeof v.value === 'number' ? 'number' : typeof v.value === 'boolean' ? 'bool' : typeof v.value === 'string' ? 'text' : null;
    if (!kind) continue;
    const key = freeKey(v.name, taken); taken.add(key);
    const suggested = kind === 'number' ? v.value !== 0 && v.value !== 1 : kind === 'text' ? String(v.value).trim() !== '' : false;
    out.push({ found: { key, label: `${v.name} starts at`, kind, default: v.value as string | number | boolean, at: [`🔢 ${v.name} · starts at`], suggested }, where: 'var', owner: v.name, key: v.name });
  }
  return out;
}

/** A variable's name as a mechanic holds it: "{key}" when its name was made one of its values (a var value found in
 *  its events), else as it is. */
function varNameIn(def: MechanicDef, name: string): string {
  const q = def.params.find((x) => x.kind === 'var' && x.default === name);
  return q ? `{${q.key}}` : name;
}
/** The variable of a mechanic's makes that is this one (its name, or the {key} its name was made). */
const varEntryIn = (def: MechanicDef, name: string) => (def.makes.vars ?? []).find((x) => x.name === varNameIn(def, name));

/** Does a chosen value mean this found one (the same place, the same kind)? */
const meant = (c: FoundParam, f: FoundParam) => c.kind === f.kind && Array.isArray(c.at) && c.at.length === f.at.length && c.at.every((x, i) => x === f.at[i]);

/** A part's events as a mechanic makes them (no group, no tag). */
const piecesEvents = (part: Part): EventDef[] => part.pieces.map((x) => clone(x.event));

/**
 * The mechanic a part makes: its events (MechanicsApi.mechanicFromEvents, the values chosen put in), its behaviours
 * and variables (their values chosen put in too), and every value found.
 */
function mechanicOfPart(part: Part, cx: Ctx, api: MechanicsApi, opts: DraftOptions, head: { id: string; name: string; icon: string; what: string }, globals: VarDef[]): { def: MechanicDef; found: FoundParam[] } {
  const events = piecesEvents(part);
  const evFound = events.length ? api.findParams(events, part.obj, cx.after) : [];
  const taken = new Set<string>([...paramsUsed(events), ...paramsUsed(part.behaviours), ...paramsUsed(part.vars), ...evFound.map((f) => f.key)]);
  const extras = extrasOf(part, taken);
  const found = [...evFound, ...extras.map((x) => x.found)];
  const chosen = opts.chosen ?? found.filter((f) => f.suggested);
  const extraChosen = new Map<Extra, FoundParam>();
  const evChosen: FoundParam[] = [];
  for (const c of chosen) {
    if (!c || typeof c !== 'object') continue;
    const x = extras.find((e) => meant(c, e.found) && !extraChosen.has(e));
    if (x) extraChosen.set(x, c); else evChosen.push(c);
  }
  const def = api.mechanicFromEvents(events, part.obj, cx.after, head, evChosen);
  const used = new Set<string>([...def.params.map((q) => q.key), ...paramsUsed(def.makes)]);
  // its behaviours and its variables' values: a chosen one as {key}
  const behaviours = part.behaviours.map((b) => ({ id: b.id, settings: clone(b.settings) }));
  /** A variable's name → the {key} its value was made. */
  const varValueKey = new Map<string, string>();
  for (const [x, c] of extraChosen) {
    const key = freeKey(PARAM_KEY.test(String(c.key)) ? c.key : x.found.key, used);
    used.add(key);
    const param: MechanicParam = { key, label: String(c.label ?? '').trim() || x.found.label, kind: x.found.kind, default: x.found.default, ...(x.options ? { options: x.options } : {}), ...(x.min !== undefined ? { min: x.min } : {}), ...(x.max !== undefined ? { max: x.max } : {}) };
    if (x.where === 'behaviour') { const b = behaviours.find((y) => y.id === x.owner); if (b) b.settings[x.key] = `{${key}}`; }
    else varValueKey.set(x.owner, key);
    def.params.push(param);
  }
  if (behaviours.length) def.makes.behaviours = behaviours;
  // its variables: those its events use (mechanicFromEvents) and those made or changed, as they are now
  const vars = def.makes.vars ? def.makes.vars.slice() : [];
  for (const v of part.vars) {
    const name = varNameIn(def, v.name);
    const value: Value = varValueKey.has(v.name) ? `{${varValueKey.get(v.name)}}` : clone(v.value);
    const had = vars.find((y) => y.name === name);
    if (had) had.value = value; else vars.push({ name, value, ...(v.saved ? { saved: true } : {}) });
  }
  if (vars.length) def.makes.vars = vars; else delete def.makes.vars;
  const gl = def.makes.globals ? def.makes.globals.slice() : [];
  for (const v of globals) { const had = gl.find((y) => y.name === v.name); if (had) had.value = clone(v.value); else gl.push(clone(v)); }
  if (gl.length) def.makes.globals = gl; else delete def.makes.globals;
  if (Array.isArray(def.makes.events) && !def.makes.events.length) delete def.makes.events;
  return { def, found };
}

/** Notes: what of the recording a draft made from `parts` (and the game's variables) leaves out. */
function leftOut(cx: Ctx, kept: Set<string>, also: { game?: boolean; looks?: boolean; copies?: boolean; settings?: boolean; merges?: boolean } = {}): string[] {
  const notes: string[] = [];
  if (also.merges && cx.parts.some((p) => kept.has(p.obj.id) && p.pieces.some((x) => x.dup && x.whole))) notes.push('A second event of the same kind and setting is made in the first one (a change can only name the first)');
  const otherNodes = cx.parts.filter((p) => !kept.has(p.obj.id) && (p.pieces.length || p.behaviours.length || p.vars.length));
  if (otherNodes.length) notes.push(`What you did to ${otherNodes.map((p) => p.obj.name).join(', ')} isn’t in it: it goes on one node`);
  const kinds = new Set(cx.changes.map((c) => c.kind));
  const say = (k: ChangeKind[], words: string) => { if (k.some((x) => kinds.has(x))) notes.push(words); };
  say(['node.removed', 'event.removed', 'block.removed', 'var.removed', 'copy.removed'], 'Things deleted aren’t in it (it only makes and sets things)');
  say(['copy.moved'], 'Copies moved aren’t in it');
  say(['node.renamed'], 'Renaming isn’t in it');
  if (!also.looks) say(['node.look', 'node.flag', 'node.made'], 'Making a node and its look aren’t in it');
  if (!also.copies) say(['copy.placed'], 'Copies placed aren’t in it');
  if (!also.settings) say(['setting', 'rules', 'room.made'], 'Game settings, rooms and win & lose rules aren’t in it');
  say(['behaviour.off'], 'Behaviours taken off aren’t in it');
  if (!also.game) say(['mechanic'], 'Mechanics put on or taken off aren’t in it');
  if (cx.changes.some((c) => c.kind === 'behaviour.set' && c.off !== undefined)) notes.push('A behaviour switched off or on isn’t in it');
  if (cx.changes.some((c) => c.kind === 'block.changed' && !!c.action.off !== !!c.was.off) || cx.parts.some((p) => p.pieces.some((x) => x.event.actions.some((a) => a.off)))) notes.push('Blocks switched off are made switched on');
  const others = cx.changes.filter((c) => c.kind === 'other');
  if (others.length) notes.push(`${plural(others.length, 'other change')} (${others.slice(0, 2).map((c) => c.text).join('; ')}${others.length > 2 ? '…' : ''}) can’t be made again from here`);
  return notes;
}

/** An event's icon (its kind's). */
const eventIcon = (e: EventKind) => EVENT_MAP[e.type]?.icon ?? '⚡';

/**
 * 🧩 What was recorded as ONE mechanic: the node with the most done to it -- its new events, the blocks added to and
 * changed in its events (each in an event of the same kind and setting), its behaviours put on or set, and its
 * variables made or changed (with the ones its events use, and 🌐 the game's made or changed) -- the values found
 * by the mechanics module, the suggested ones made its parameters. Null: nothing recorded can be a mechanic (only
 * copies moved, say). `now` is only read.
 */
export function draftMechanic(rec: Recording, now: Project, api: MechanicsApi = MECHANICS, opts: DraftOptions = {}): MechanicDraft | null {
  return mechanicIn(contextOf(rec, now), rec, api, opts);
}
function mechanicIn(cx: Ctx, rec: Recording, api: MechanicsApi, opts: DraftOptions): MechanicDraft | null {
  const main = mainPart(cx);
  if (!main) return null;
  const name = (opts.name ?? '').trim() || guessName([main]);
  const firstNew = main.behaviours.find((b) => b.isNew);
  const icon = (opts.icon ?? '').trim() || (firstNew ? BEHAVIOUR_MAP[firstNew.id]?.icon : main.pieces[0] ? eventIcon(main.pieces[0].event) : '') || '🧩';
  const bits = [
    ...(main.pieces.length ? [plural(main.pieces.length, 'event')] : []),
    ...main.behaviours.map((b) => behaviourName(b.id)),
    ...(main.vars.length ? [plural(main.vars.length, 'variable')] : []),
  ];
  const what = opts.what ?? `What I showed on ${main.obj.name}: ${bits.join(', ')}.`;
  const id = opts.id ?? `mine.${slug(name, 28)}-${rec.startedAt.toString(36).slice(-5)}`;
  const { def, found } = mechanicOfPart(main, cx, api, opts, { id, name, icon, what }, cx.game.globals);
  const at = main.pieces.map((x) => x.index);
  let fits = false;
  if (at.length && !main.behaviours.length && !main.vars.length && !cx.game.globals.length && main.pieces.every((x) => x.whole && canon(x.event.actions) === canon(main.obj.events[x.index].actions.map(knownAction)))) {
    // (the sheet takes the events as they are, with the variables they use: the same as this?)
    const evChosen = (opts.chosen ?? found.filter((f) => f.suggested));
    const sheetDef = api.mechanicFromEvents(at.map((i) => main.obj.events[i]), main.obj, cx.after, { id, name, icon, what }, evChosen);
    const bare = (d: MechanicDef) => canon({ ...d.makes, events: (d.makes.events ?? []).map((e) => { const { group: _g, from: _f, ...rest } = e; return rest; }) });
    fits = bare(sheetDef) === bare(def);
  }
  const notes = leftOut(cx, new Set([main.obj.id]), { game: true });
  if (cx.game.globals.length) notes.unshift(`🌐 The game’s ${cx.game.globals.map((v) => v.name).join(', ')} go with it`);
  return { def, found, node: { id: main.obj.id, name: main.obj.name }, sheet: at.length ? { node: main.obj.id, at } : null, fits, notes };
}

// ============================================================
// 💬 A Say it command
// ============================================================
/** 💬 A command drafted from a recording: the mechanic, with a phrase guessed from what was done. */
export interface CommandDraft extends MechanicDraft {
  /** Its phrase (def.command.phrases[0]). */
  phrase: string;
  /** The phrase is a GUESS from what was done: say so, and let it be changed (the command editor). */
  guessed: true;
  /** An EDITOR command (it runs changes on the node said, {node}); false: GAME LOGIC (its blocks go where it's said). */
  editor: boolean;
}

/** Behaviours said "make X …" (the rest: "give X …"). */
const ADJECTIVES = new Set(['draggable', 'collectible']);
/** A phrase's words: lower-case letters, digits and ', each {slot} kept; anything else a space. */
function phraseText(s: string): string {
  return String(s ?? '').split(/(\{[A-Za-z_][A-Za-z0-9_]*\})/).map((part, i) => (i % 2 ? ` ${part} ` : part.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}'\s]+/gu, ' '))).join(' ').replace(/\s+/g, ' ').trim();
}
/** Words to the most letters there may be (a word or a slot is never cut). */
function capWords(s: string, max = PHRASE_MAX): string {
  const words = s.split(' ');
  let out = '';
  for (const w of words) { if (out && out.length + 1 + w.length > max) break; out = out ? `${out} ${w}` : w; }
  return out;
}
/** A behaviour's name as words for a phrase ("Health & damage" → health, "Top-down movement" → top down movement). */
const behaviourWords = (id: string) => phraseText((BEHAVIOUR_MAP[id]?.name ?? id).split('&')[0].split('(')[0].replace(/-/g, ' '));
/** A block as words for a phrase: its label with each box as its value's slot (or its value, as words). */
function blockPhrase(a: Action, keys: Set<string>, used: Set<string>): string {
  const bd = BLOCK_MAP[a.block];
  if (!bd) return '';
  const label = bd.label.replace(/\([^)]*\)/g, ' ');
  return phraseText(label.replace(/\{(\w+)\}/g, (_m, box: string) => {
    const v = a.args?.[box];
    const one = typeof v === 'string' ? /^\{([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(v) : null;
    if (one && keys.has(one[1]) && !used.has(one[1])) { used.add(one[1]); return ` {${one[1]}} `; }
    const q = bd.params.find((x) => x.key === box);
    if (v === undefined || v === '') return q?.blank ? ` ${q.blank} ` : ' ';
    const opt = q?.options?.find(([val]) => val === String(v));
    return ` ${opt ? opt[1].split(' (')[0] : String(v)} `;
  }));
}
/** A phrase Say it can read (it parses, it has a word of its own), or null. */
function readable(phrase: string): string | null {
  const p = capWords(phraseText(phrase));
  return p && parsePhrase(p).ok ? p : null;
}

/** The changes an editor command runs on {node}: what the mechanic makes, as changes (repeat-safe). */
function commandOps(def: MechanicDef, nodeKey: string, pieces: Piece[]): Op[] {
  const node: NodeRef = { name: `{${nodeKey}}` };
  const ops: Op[] = [];
  for (const b of def.makes.behaviours ?? []) ops.push({ op: 'behaviour.ensure', node, id: b.id, ...(Object.keys(b.settings ?? {}).length ? { settings: clone(b.settings) } : {}) });
  for (const v of def.makes.vars ?? []) ops.push({ op: 'var.set', node, name: v.name, value: clone(v.value) });
  for (const v of def.makes.globals ?? []) ops.push({ op: 'var.set', name: v.name, value: clone(v.value) });
  (def.makes.events ?? []).forEach((ev, i) => ops.push(...eventOps(ev, pieces[i], node, false)));
  return ops;
}
/**
 * An event's changes: the event there (event.ensure, its group with it when it was new), and each block put in
 * repeat-safe -- a whole event's block found by its kind when it's the only one of its kind there, else by all its
 * boxes; a block added to an event that was there found by all its boxes (and put where it was); one changed found by
 * the boxes that didn't change. `withPlaces`: blocks added go where they were (a workflow); a command puts them last.
 */
function eventOps(ev: EventDef, piece: Piece | undefined, node: NodeRef, withPlaces: boolean): Op[] {
  const p = paramRef(ev);
  const event: EventRef = { type: ev.type, ...(p !== undefined ? { param: p } : {}) };
  const ops: Op[] = [{ op: 'event.ensure', node, event, ...(withPlaces && piece?.whole && piece.group ? { group: piece.group } : {}) }];
  const actions = Array.isArray(ev.actions) ? ev.actions : [];
  actions.forEach((a, k) => {
    const meta = piece?.blocks[k];
    const once = actions.filter((x) => x.block === a.block).length === 1;
    const keys = Object.keys(a.args ?? {});
    const ensure = !meta || meta.added
      ? (piece?.whole !== false && once && !piece?.dup ? {} : { match: keys })
      : (meta.match.length ? { match: meta.match.slice() } : {});
    const at = withPlaces && meta && meta.added && piece && !piece.whole ? { at: meta.at } : {};
    ops.push({ op: 'block.add', node, event, block: a.block, args: clone(a.args ?? {}), ...at, ensure });
  });
  if (ev.off) ops.push({ op: 'event.off', node, event, off: true });
  return ops;
}

/**
 * 💬 What was recorded as a Say it command: the mechanic (draftMechanic), with a phrase GUESSED from what was done.
 * One event of blocks (and nothing else) is GAME LOGIC -- its blocks go where it's said ("add {amount} to score");
 * anything more is an EDITOR command run on the node said ("make {node} draggable", "give {node} {most} health"),
 * its changes what the mechanic makes. Null: no mechanic, or no phrase could be made.
 */
export function draftCommand(rec: Recording, now: Project, api: MechanicsApi = MECHANICS, opts: DraftOptions = {}): CommandDraft | null {
  return commandIn(contextOf(rec, now), rec, api, opts);
}
function commandIn(cx: Ctx, rec: Recording, api: MechanicsApi, opts: DraftOptions): CommandDraft | null {
  const m = mechanicIn(cx, rec, api, opts);
  if (!m) return null;
  const main = mainPart(cx)!;
  const def = clone(m.def);
  const events = def.makes.events ?? [];
  const keys = new Set(def.params.map((q) => q.key));
  const logic = events.length === 1 && events[0].actions.length > 0 && !def.makes.behaviours?.length && !main.vars.length && !cx.game.globals.length;
  let phrase: string | null = null;
  if (logic) {
    // GAME LOGIC: the first block's words, its values as slots
    phrase = readable(blockPhrase(events[0].actions[0], keys, new Set()));
    def.command = { phrases: [] };
  } else {
    // EDITOR: run on {node}
    const nodeKey = ['node', 'who'].find((k) => !keys.has(k) && !paramsUsed(def.makes).includes(k)) ?? freeKey('node', new Set([...keys, ...paramsUsed(def.makes)]));
    def.params.unshift({ key: nodeKey, label: 'Node', kind: 'node', default: main.obj.name });
    const slotOf = (p: MechanicParam | undefined) => (p ? ` {${p.key}}` : '');
    const behaviours = def.makes.behaviours ?? [];
    if (behaviours.length) {
      // "make {node} draggable", "give {node} {most} health"
      const first = behaviours[0];
      const bParam = def.params.find((q) => Object.values(first.settings ?? {}).some((v) => v === `{${q.key}}`));
      const verb = ADJECTIVES.has(first.id) && !bParam ? 'make' : 'give';
      const names = behaviours.slice(0, 2).map((b) => behaviourWords(b.id)).join(' and ');
      phrase = readable(`${verb} {${nodeKey}}${slotOf(bParam)} ${names}`);
    } else if (!events.length && main.vars.length) {
      // "set {node} speed to {speed}"
      const v = main.vars[0];
      const entry = varEntryIn(def, v.name);
      const valueKey = typeof entry?.value === 'string' ? /^\{([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(entry.value)?.[1] : undefined;
      phrase = readable(`set {${nodeKey}} ${v.name}${valueKey ? ` to {${valueKey}}` : ''}`);
    } else {
      // "give {node} when touching" (its first event's words, its own values left out)
      const first = events[0];
      const said = first ? phraseText(bareTitle(first).replace(/\{[A-Za-z_]\w*\}|[“”"]/g, ' ')) : phraseText(def.name);
      phrase = readable(`give {${nodeKey}} ${said}`);
    }
    def.command = { phrases: [], editor: true, ops: commandOps(def, nodeKey, main.pieces) };
  }
  // (a phrase that can't be read: the mechanic's name, and its first value)
  phrase ??= readable(`${phraseText(def.name)}${def.params[0] ? ` {${def.params[0].key}}` : ''}`) ?? readable(`do ${phraseText(def.name)}`);
  if (!phrase) return null;
  def.command.phrases = [phrase];
  const notes = m.notes.slice();
  if (!logic) notes.push(...leftOut(cx, new Set([main.obj.id]), { game: true, merges: true }).filter((x) => /second event/.test(x)));
  notes.unshift(`“${phrase}” is a guess from what you did: change it in the command editor`);
  if (logic) notes.push('Said, its blocks go where you are (the node picked, the event open)');
  else notes.push(`Said, it does all of it to the node you name (${main.obj.name} if you name none)`);
  return { ...m, def, phrase, guessed: true, editor: !logic, notes };
}

// ============================================================
// 🧭 A workflow
// ============================================================
/** 🧭 A workflow drafted from a recording, and what it leaves out. */
export interface WorkflowDraft { def: WorkflowDef; notes: string[] }

/** An emoji, as the workflow engine reads one. */
const isEmoji = (s: string) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(s);
/** Each {name} that isn't a question's made {{name}}: braces a block fills itself (the workflow engine's rule). */
function escapeBraces<T>(x: T, steps: Set<string>): T {
  if (typeof x === 'string') return x.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (m, k: string) => (steps.has(k) ? m : `{${m}}`)) as unknown as T;
  if (Array.isArray(x)) return x.map((v) => escapeBraces(v, steps)) as unknown as T;
  if (x && typeof x === 'object') { const o: Record<string, unknown> = {}; for (const [k, v] of Object.entries(x)) o[k] = escapeBraces(v, steps); return o as T; }
  return x;
}
/** Every "{from}" made "{to}" (strings all the way down; new objects). */
function rekey<T>(x: T, map: Map<string, string>): T {
  if (!map.size) return clone(x);
  if (typeof x === 'string') return x.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (m, k: string) => (map.has(k) ? `{${map.get(k)}}` : m)) as unknown as T;
  if (Array.isArray(x)) return x.map((v) => rekey(v, map)) as unknown as T;
  if (x && typeof x === 'object') { const o: Record<string, unknown> = {}; for (const [k, v] of Object.entries(x)) o[k] = rekey(v, map); return o as T; }
  return x;
}
/** A question's id from a name ("Big Rock" → big_rock), free. */
const stepIdFrom = (name: string, taken: Set<string>) => freeKey(lower(name).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'node', taken);

/** A value's question (null: it stays as it was -- a kind a workflow can't ask, or a default it can't take). */
function valueStep(q: MechanicParam, id: string, ask: string, newNodes: Set<string>): WorkflowStep | null {
  const d = q.default;
  switch (q.kind) {
    case 'number': {
      const n = asNumber(d);
      if (n === null) return null;
      const lo = q.min, hi = q.max;
      if ((lo !== undefined && n < lo) || (hi !== undefined && n > hi)) return null;
      return { id, ask, kind: 'number', default: n, ...(lo !== undefined ? { min: lo } : {}), ...(hi !== undefined ? { max: hi } : {}) };
    }
    case 'bool': return { id, ask, kind: 'bool', default: d === true || d === 'true' };
    case 'choice': {
      const options = (q.options ?? []).map(([value, label]) => ({ value, label: label.trim() || value }));
      if (!options.some((o) => o.value === String(d)) || new Set(options.map((o) => o.value)).size !== options.length) return null;
      return { id, ask, kind: 'choice', options, default: String(d) };
    }
    case 'node': {
      const s = String(d ?? '').trim();
      if (!s || /[,{}]/.test(s)) return null;
      return { id, ask, kind: 'node', from: 'nodes', default: s, ...(newNodes.has(lower(s)) ? { allowNew: true } : {}) };
    }
    case 'var': return typeof d === 'string' && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(d) ? { id, ask, kind: 'text', from: 'vars', default: d } : null;
    case 'text': return typeof d === 'string' && d.length <= 200 && !/\{[A-Za-z_]\w*\}/.test(d) ? { id, ask, kind: 'text', default: d } : null;
    case 'key': { const k = keyName(d); return k ? { id, ask, kind: 'key', default: k } : null; }
    case 'sound': return typeof d === 'string' && d.trim() ? { id, ask, kind: 'sound', default: d } : null;
    case 'color': return typeof d === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(d) ? { id, ask, kind: 'color', default: d.toLowerCase() } : null;
    case 'emoji': return typeof d === 'string' && d.trim().length <= 16 && isEmoji(d) ? { id, ask, kind: 'emoji', default: d.trim() } : null;
    default: return null;
  }
}
/** Where a value was found, without its own label ("When touching Coin · Add 10 to score"). */
function whereOf(f: { at: string[]; label: string }): string {
  const first = String(f.at?.[0] ?? '');
  const bits = first.split(' · ');
  return bits.length > 1 ? bits.slice(0, -1).join(' · ') : first;
}

/**
 * 🧭 What was recorded as a WORKFLOW, and what it leaves out: a question for each node it was done to (the node shown
 * on is the default; a node made in the recording may be a new one, named), then a question for each value found
 * (its default what was recorded; QUESTIONS_MAX at the most), and a part of changes for each node and one for the
 * game -- the repeat-safe ones (node.ensure, event.ensure, block.add with ensure, behaviour.ensure, var.set,
 * copy.ensure, rules.set, setting.set), so it can be run again and change what it made. Null: nothing it can make.
 */
export function workflowDraft(rec: Recording, now: Project, api: MechanicsApi = MECHANICS, opts: { id?: string; name?: string } = {}): WorkflowDraft | null {
  return workflowIn(contextOf(rec, now), rec, api, opts);
}
/** 🧭 The workflow alone (workflowDraft's `def`). */
export function draftWorkflow(rec: Recording, now: Project, api: MechanicsApi = MECHANICS): WorkflowDef | null {
  return workflowDraft(rec, now, api)?.def ?? null;
}

function workflowIn(cx: Ctx, rec: Recording, api: MechanicsApi, opts: { id?: string; name?: string }): WorkflowDraft | null {
  // (the nodes made in it first: asked about first, and made before what names them)
  const doing = cx.parts.filter((p) => p.made || p.pieces.length || p.offs.length || p.behaviours.length || p.taken.length || p.vars.length || p.look || p.flags.length || p.copies.length || p.uses.length);
  const parts = [...doing.filter((p) => p.made), ...doing.filter((p) => !p.made)];
  const g = cx.game;
  if (!parts.length && !g.globals.length && !g.rooms.length && !g.rules.length && !g.settings.length) return null;

  // ---- what it's made from, each node's values found as a mechanic finds them ----
  const made = parts.map((p) => ({ part: p, ...mechanicOfPart(p, cx, api, {}, { id: 'mine.x', name: p.obj.name, icon: '🧩', what: '' }, []) }));
  // (a question's id is never a {name} the game's own data holds -- a text's "{score}", a kept mechanic's values --
  // so those can be kept as {{name}}: workflows/engine.ts)
  const taken = new Set<string>(paramsUsed([cx.changes, cx.after.mechanics ?? [], cx.parts.map((p) => p.look)]));
  const steps: WorkflowStep[] = [];
  const stepIds = new Set<string>();
  const newNodes = new Set(parts.filter((p) => p.made).map((p) => lower(p.obj.name)));

  // ---- a question for each node ----
  const nodeStep = new Map<string, string>();
  for (const { part } of made) {
    const id = stepIdFrom(part.obj.name, new Set([...taken, ...stepIds]));
    stepIds.add(id);
    nodeStep.set(lower(part.obj.name), id);
    const okName = !/[,{}]/.test(part.obj.name) && part.obj.name.trim();
    const ask = escapeBraces(part.made ? `What’s the new node called? (You made ${part.obj.name}.)` : `Which node gets what you did to ${part.obj.name}?`, stepIds);
    steps.push(part.made
      ? { id, ask, kind: 'node', from: 'nodes', allowNew: true, ...(okName ? { default: part.obj.name } : { must: true }) }
      : { id, ask, kind: 'node', from: 'nodes', ...(okName ? { default: part.obj.name } : { must: true }) });
  }
  const notes: string[] = [];
  let room = Math.max(0, QUESTIONS_MAX - steps.length);
  let fixedCount = 0;

  // ---- each node's part: its values as questions (or as they were), its changes ----
  const makes: WorkflowMake[] = [];
  const checks: WorkflowCheck[] = [];
  for (const m of made) {
    const { part, def } = m;
    const n = nodeStep.get(lower(part.obj.name))!;
    const node: NodeRef = { name: `{${n}}` };
    // the values: a node named that's one of the nodes asked about is that question; the rest, a question each
    const map = new Map<string, string>(), fixed: Record<string, unknown> = {};
    for (const q of def.params) {
      const same = q.kind === 'node' && typeof q.default === 'string' ? nodeStep.get(lower(q.default)) : undefined;
      if (same) { map.set(q.key, same); continue; }
      const f = m.found.find((x) => x.key === q.key);
      const where = f ? whereOf(f) : '';
      const label = q.label || q.key;
      const ask = q.kind === 'node' ? `${label}: which node, in {${n}}’s “${where}”?`
        : String(f?.at?.[0] ?? '').startsWith('🔢') ? `What does {${n}}’s ${where.replace(/^🔢\s*/, '')} start at?`
          : `${label} for {${n}}’s “${where}”?`;
      const id = freeKey(q.key, new Set([...taken, ...stepIds]));
      const step = room > 0 ? valueStep(q, id, escapeBraces(ask, new Set([...stepIds, id])), newNodes) : null;
      if (step) { steps.push(step); stepIds.add(id); map.set(q.key, id); room--; }
      else { fixed[q.key] = q.default; fixedCount++; }
    }
    const filled = <T,>(x: T): T => rekey(fillParams(x, fixed), map);
    const ops: Op[] = [];
    if (part.made) ops.push({ op: 'node.ensure', name: `{${n}}`, ...(part.look && Object.keys(part.look).length ? { look: clone(part.look) } : {}) });
    else if (part.look && Object.keys(part.look).length) ops.push({ op: 'node.look', node, look: clone(part.look) });
    for (const f of part.flags) {
      if (f.flag === 'layer') { if (Number.isInteger(f.value) && Math.abs(Number(f.value)) <= 1000) ops.push({ op: 'node.layer', node, layer: Number(f.value) }); }
      else ops.push({ op: 'node.flag', node, flag: f.flag, value: !!f.value });
    }
    for (const u of part.uses) {
      const d = cx.after.mechanics?.find((x) => x.id === u.mechanic && x.version === u.version);
      if (d) ops.push({ op: 'mechanic.use', node, mechanic: clone(d), ...(Object.keys(u.params ?? {}).length ? { params: clone(u.params) } : {}), linked: !!u.linked });
    }
    for (const id of part.taken) ops.push({ op: 'behaviour.remove', node, id });
    for (const b of (def.makes.behaviours ?? []) as { id: string; settings: Settings }[]) ops.push({ op: 'behaviour.ensure', node, id: b.id, ...(Object.keys(b.settings ?? {}).length ? { settings: filled(b.settings) } : {}) });
    for (const v of part.vars) {
      const entry = varEntryIn(def, v.name);
      ops.push({ op: 'var.set', node, name: filled(entry?.name ?? v.name) as string, value: filled(entry?.value ?? v.value) as Value, ...(v.saved ? { saved: true } : {}) });
    }
    (def.makes.events ?? []).forEach((ev, i) => ops.push(...eventOps(filled(ev), part.pieces[i], node, true)));
    for (const o of part.offs) ops.push({ op: 'event.off', node, event: { ...o.event, ...(o.nth !== undefined ? { nth: o.nth } : {}) }, off: o.off });
    const copies = part.copies[0];
    if (copies) {
      const id = freeKey('count', new Set([...taken, ...stepIds]));
      const ask = `How many {${n}}s in the room?`;
      const counted = room > 0 && copies.count <= 500;
      if (counted) { steps.push({ id, ask, kind: 'number', default: copies.count, min: 0, max: 500 }); stepIds.add(id); room--; }
      else fixedCount++;
      ops.push({ op: 'copy.ensure', node, count: (counted ? `{${id}}` : Math.min(500, copies.count)) as unknown as number, at: copies.at.slice(0, Math.max(1, copies.count)) });
      if (part.copies.length > 1) notes.push(`${part.obj.name}’s copies placed in ${part.copies.slice(1).map((c) => c.roomName).join(', ')} aren’t in it: it places them in the room being edited`);
    }
    if (!ops.length) continue;
    const bits = [
      ...(part.made ? ['made'] : []),
      ...(part.pieces.length ? [plural(part.pieces.length, 'event')] : []),
      ...part.behaviours.map((b) => behaviourName(b.id)),
      ...(part.vars.length ? [plural(part.vars.length, 'variable')] : []),
      ...(part.copies.length ? ['placed'] : []),
      ...(part.look && !part.made ? ['its look'] : []),
    ];
    makes.push({ kind: 'ops', title: `{${n}}: ${bits.join(', ') || 'set as you showed'}`, ops });
    // its checks
    if (part.made) checks.push({ kind: 'node', node: `{${n}}`, text: `{${n}} is in the game` });
    for (const ev of (def.makes.events ?? []).slice(0, 3)) {
      const e = filled(ev);
      // (its title with its setting -- an answer, said by the engine: "When touching {rock}")
      const label = EVENT_MAP[e.type]?.label ?? e.type;
      const title = label.includes('…') && e.param !== undefined && e.param !== '' ? label.replace('…', String(e.param)) : label;
      checks.push({ kind: 'event', node: `{${n}}`, event: { type: e.type, ...(paramRef(e) !== undefined ? { param: paramRef(e) } : {}) }, text: `{${n}} has its “${title}” event` });
    }
    for (const b of part.behaviours.filter((x) => x.isNew)) checks.push({ kind: 'behaviour', node: `{${n}}`, id: b.id, text: `{${n}} has ${behaviourName(b.id)}` });
    if (part.copies.length) checks.push({ kind: 'placed', node: `{${n}}`, text: `{${n}} is in the room` });
  }

  // ---- the game's part ----
  const gameOps: Op[] = [];
  for (const r of g.rooms) gameOps.push({ op: 'room.ensure', name: r });
  for (const v of g.globals) {
    const kind: MechanicParamKind | null = typeof v.value === 'number' ? 'number' : typeof v.value === 'boolean' ? 'bool' : typeof v.value === 'string' ? 'text' : null;
    const id = freeKey(v.name, new Set([...taken, ...stepIds]));
    const step = kind && room > 0 ? valueStep({ key: id, label: v.name, kind, default: v.value as string | number | boolean }, id, `What does 🌐 the game’s ${v.name} start at?`, newNodes) : null;
    if (step) { steps.push(step); stepIds.add(id); room--; } else if (kind) fixedCount++;
    gameOps.push({ op: 'var.set', name: v.name, value: step ? `{${id}}` : clone(v.value), ...(v.saved ? { saved: true } : {}) });
    if (typeof v.value !== 'object') checks.push({ kind: 'var', name: v.name, text: `🌐 the game has ${v.name}` });
  }
  for (const r of g.rules) {
    if (r.roomName && !r.made) notes.push(`🚪 ${r.roomName}’s own win & lose rules need a room called ${r.roomName}`);
    gameOps.push({ op: 'rules.set', ...(r.roomName ? { room: { name: r.roomName } } : {}), rules: clone(r.rules) });
  }
  if (g.rules.some((r) => r.rules)) checks.push({ kind: 'rules', text: 'The game has win & lose rules' });
  for (const s of g.settings) {
    const v = s.value;
    const kind: MechanicParamKind | null = s.key === 'background' ? 'color' : typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'bool' : s.key === 'scoreLabel' ? 'text' : null;
    const id = freeKey(s.key, new Set([...taken, ...stepIds]));
    const range = s.key === 'width' || s.key === 'height' ? { min: 16, max: 8192 } : s.key === 'lives' ? { min: 0, max: 99 } : s.key === 'healthMax' ? { min: 1, max: 100000 } : {};
    const step = kind && room > 0 && v !== undefined ? valueStep({ key: id, label: s.key, kind, default: v as string | number | boolean, ...range }, id, `Game setting ${s.key}?`, newNodes) : null;
    if (step) { steps.push(step); stepIds.add(id); room--; } else if (kind) fixedCount++;
    if (v === undefined) continue;
    gameOps.push({ op: 'setting.set', key: s.key as (typeof SETTING_KEYS)[number], value: step ? `{${id}}` : (v as string | number | boolean) });
  }
  if (gameOps.length) makes.push({ kind: 'ops', title: `The game: ${[...(g.rooms.length ? [plural(g.rooms.length, 'room')] : []), ...(g.globals.length ? [plural(g.globals.length, '🌐 variable')] : []), ...(g.rules.length ? ['🏁 win & lose rules'] : []), ...(g.settings.length ? [plural(g.settings.length, '⚙️ setting')] : [])].join(', ')}`, ops: gameOps });
  if (!makes.length) return null;
  if (fixedCount) notes.push(`${plural(fixedCount, 'value')} ${fixedCount === 1 ? 'stays' : 'stay'} as you recorded ${fixedCount === 1 ? 'it' : 'them'} (${QUESTIONS_MAX} questions at the most, and some kinds can’t be asked)`);
  notes.push(...leftOut(cx, new Set(parts.map((p) => p.obj.id)), { game: true, looks: true, copies: true, settings: true, merges: true }).filter((x) => !/isn’t in it: it goes on one node/.test(x)));

  // ---- its head ----
  const name = (opts.name ?? '').trim() || guessName(parts);
  const wordSet = new Set<string>(['shown', 'recorded', 'showed']);
  for (const p of parts) for (const w of phraseText(`${p.obj.name} ${p.behaviours.map((b) => BEHAVIOUR_MAP[b.id]?.name ?? '').join(' ')} ${p.pieces.map((x) => EVENT_MAP[x.event.type]?.label ?? '').join(' ')}`).split(' ')) if (w.length > 2) wordSet.add(w);
  const def: WorkflowDef = {
    id: opts.id ?? `mine.shown-${slug(name, 24)}-${rec.startedAt.toString(36).slice(-5)}`,
    name,
    icon: '🎬',
    version: 1,
    what: `What you showed me: ${parts.map((p) => p.obj.name).join(', ') || 'the game'}${g.globals.length || g.rules.length || g.settings.length || g.rooms.length ? ' (and the game’s own)' : ''}, made again with your answers.`,
    words: [...wordSet].join(' '),
    // (each ask was escaped as it was made; a default is a value, never braces; an option's words may be anything)
    steps: steps.map((s) => (s.options ? { ...s, options: s.options.map((o) => ({ ...o, label: escapeBraces(o.label, stepIds) })) } : s)),
    makes: escapeBraces(makes, stepIds),
    ...(checks.length ? { checks: escapeBraces(checks.slice(0, CHECKS_MAX), stepIds) } : {}),
  };
  return { def, notes: [...new Set(notes)] };
}

// ============================================================
// 🎬 All of it at once
// ============================================================
/** 🎬 What a recording comes to: what was done, in words, and the three offers (each null when it can't be one). */
export interface Showed {
  changes: Change[];
  mechanic: MechanicDraft | null;
  command: CommandDraft | null;
  workflow: WorkflowDraft | null;
  /** Nothing to make from it: why, in words (null: something can be made). */
  nothing: string | null;
}
/** 🎬 Everything the "What you showed me" sheet shows, worked out once. `now` is only read. */
export function whatYouShowed(rec: Recording, now: Project, api: MechanicsApi = MECHANICS): Showed {
  const cx = contextOf(rec, now);
  const mechanic = mechanicIn(cx, rec, api, {});
  const command = commandIn(cx, rec, api, {});
  const workflow = workflowIn(cx, rec, api, {});
  let nothing: string | null = null;
  if (!mechanic && !command && !workflow) {
    const kinds = new Set(cx.changes.map((c) => c.kind));
    nothing = !cx.changes.length ? 'Nothing changed while it recorded.'
      : otherGame(rec, now) ? 'Another game was opened while it recorded.'
        : [...kinds].every((k) => k === 'copy.moved') ? 'Only copies were moved: moving isn’t something to make again.'
          : [...kinds].every((k) => /removed|off$/.test(k) || k === 'copy.moved' || k === 'node.renamed') ? 'Only things deleted, moved or renamed: a mechanic, a command and a workflow make and set things.'
            : 'None of what changed can be made again from here (those things have panels of their own).';
  }
  return { changes: cx.changes, mechanic, command, workflow, nothing };
}
