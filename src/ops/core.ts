// ops/core.ts
// ------------------------------------------------------------
// 🧾 The operations layer's shared parts: finding what a change names, saying it in words, the checks every change
// uses, and the shape of a change's definition (OpDef). ops/index.ts defines the changes themselves; a module with
// changes of its own (mechanics/ops.ts) builds them from these, so nothing imports in a circle.
// Pure: no page, no editor state.
// ------------------------------------------------------------
import type { Action, EventDef, Instance, ObjectDef, Project, Room, Sprite } from '../types';
import type { Made, Op, OpLine, OpSize, NodeRef, EventRef, RoomRef, Args, LookPatch, SettingKey } from './types';
import { BLOCK_MAP, EVENT_MAP, NODE_EVENTS } from '../blocks';
import { renameNodeInBehaviours } from '../behaviours';
import { renameNodeInMechanics } from '../mechanics/rename';
import { findRoom, roomsOf } from '../rooms';

// ============================================================
// Finding what a change names
// ============================================================
export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** A node by its id or name (null: none). */
export function findNode(p: Project, ref: NodeRef | undefined): ObjectDef | null {
  if (!ref) return null;
  if (ref.id) { const o = p.objects.find((x) => x.id === ref.id); if (o) return o; }
  return ref.name ? p.objects.find((x) => same(x.name, ref.name!)) ?? null : null;
}
/** An event of a node, and where it is (null: none). */
export function findEvent(obj: ObjectDef, ref: EventRef): { ev: EventDef; index: number } | null {
  let n = ref.nth ?? 0;
  for (let i = 0; i < obj.events.length; i++) {
    const e = obj.events[i];
    if (e.type !== ref.type) continue;
    if (ref.param !== undefined && (e.param ?? '') !== ref.param) continue;
    if (n-- === 0) return { ev: e, index: i };
  }
  return null;
}
/** A room (the one given; left out: `fallback`'s, or the first). */
export function roomOf(p: Project, ref: RoomRef | undefined, fallback: string | undefined): Room | null {
  const rooms = roomsOf(p);
  if (ref?.id || ref?.name) return (ref.id ? rooms.find((r) => r.id === ref.id) : null) ?? (ref.name ? findRoom(p, ref.name) : null);
  return rooms.find((r) => r.id === fallback) ?? rooms[0] ?? null;
}
/** A placed copy, by its id or its ID in code (Ship1), in any room. */
export function findCopy(p: Project, key: string): { copy: Instance; room: Room } | null {
  for (const room of roomsOf(p)) {
    const copy = room.scene.find((i) => i.id === key) ?? room.scene.find((i) => i.name === key);
    if (copy) return { copy, room };
  }
  return null;
}
/** A node in words: its name, or what was asked for. */
export const nodeWords = (p: Project, ref: NodeRef | undefined) => findNode(p, ref)?.name ?? ref?.name ?? ref?.id ?? '?';
/** An event in words: its label, with its setting. */
export function eventWords(ref: EventRef): string {
  const t = EVENT_MAP[ref.type];
  const label = t ? `${t.icon} ${t.label}` : ref.type;
  return ref.param ? `${label.replace(/…/, ref.param)}${/…/.test(label) ? '' : ` (${ref.param})`}` : label;
}

/** When a node is renamed: the events, blocks and behaviour settings that name it. */
export function renameReferences(p: Project, from: string, to: string) {
  if (from === to) return;
  // (a box can name several nodes -- "Rock, Coin" -- and each is its own name)
  const inList = (v: unknown): unknown => {
    if (typeof v !== 'string') return v;
    if (v === from) return to;
    if (!v.includes(',')) return v;
    const parts = v.split(',');
    return parts.some((x) => x.trim() === from) ? parts.map((x) => (x.trim() === from ? x.replace(from, to) : x)).join(',') : v;
  };
  // (a list with amounts -- "Rock 2, Coin 1", "Rock 50, Coin 50" -- each name its own)
  const inAmounts = (v: unknown): unknown => {
    if (typeof v !== 'string' || !v.includes(from)) return v;
    return v.split(',').map((part) => {
      const m = /^(\s*)(.*?)(\s+-?\d+(?:\.\d+)?%?)?(\s*)$/.exec(part);
      return m && m[2] === from ? `${m[1]}${to}${m[3] ?? ''}${m[4]}` : part;
    }).join(',');
  };
  for (const o of p.objects) {
    for (const ev of o.events) {
      if (NODE_EVENTS.has(ev.type) && typeof ev.param === 'string') ev.param = inList(ev.param) as string;
      for (const a of ev.actions) {
        const def = BLOCK_MAP[a.block];
        def?.params.forEach((q) => { if (q.kind === 'object') a.args[q.key] = inList(a.args[q.key]) as string; });
        // (Whose: "Rock" alone is the node; an expression naming it is code, left to the editor's renameInCode)
        if (a.args.of === from) a.args.of = to;
        if (a.block === 'dropLoot') a.args.from = inAmounts(a.args.from) as string;
      }
    }
    for (const u of o.behaviours ?? []) if (u.id === 'loot' && u.settings) {
      u.settings.list = inAmounts(u.settings.list) as never;
      u.settings.always = inList(u.settings.always) as never;
    }
  }
  renameNodeInBehaviours(p, from, to);
  renameNodeInMechanics(p, from, to);
  // 🏁 win & lose rules (the game's and each room's), 🎥 a room's camera, 🎮 who the player starts as, 🎒 an item's
  // node, 🎲 a table's picks, 💬 a story line's live picture (found missing by 🔎 Where used)
  const rules = [p.rules, ...(p.rooms ?? []).map((r) => r.rules)];
  for (const r of rules) for (const g of [...(r?.win ?? []), ...(r?.lose ?? [])]) {
    if (g.who !== undefined) g.who = inList(g.who) as string;
    if (g.what !== undefined) g.what = inList(g.what) as string;
  }
  for (const r of p.rooms ?? []) if (r.camera?.follow === from) r.camera.follow = to;
  if (p.settings.startControl === from) p.settings.startControl = to;
  for (const it of p.items ?? []) if (it.object === from) it.object = to;
  // (a table's pick that's also an item type's name is the item's: left)
  if (!(p.items ?? []).some((i) => i.name === from)) for (const t of p.tables ?? []) for (const row of t.rows) if (row.value === from) row.value = to;
  for (const st of p.stories ?? []) for (const l of st.lines) if (l.live === from) l.live = to;
}

// ============================================================
// The changes
// ============================================================
/** What a change can use as it's done: new ids (the same on the try and for real), the room being edited. */
export interface Cx { newId: () => string; room?: string }
export interface OpDef<O extends Op> {
  /** What's wrong with it, as the project is when it comes (null: fine). */
  check: (p: Project, op: O, cx: Cx) => string | null;
  /** It, in words (said before it's done, as the project is then). */
  words: (p: Project, op: O, cx: Cx) => OpLine;
  /** Do it. What it made or found. */
  apply: (p: Project, op: O, cx: Cx) => Made[];
}
export type Defs = { [K in Op['op']]: OpDef<Extract<Op, { op: K }>> };

export const line = (icon: string, text: string, size: OpSize): OpLine => ({ icon, text, size });
export const NAME_MAX = 60;
/** What's wrong with a node's name (null: fine). */
export function badName(name: unknown): string | null {
  const n = String(name ?? '').trim();
  if (!n) return 'A node needs a name.';
  if (n.length > NAME_MAX) return `A node’s name is ${NAME_MAX} letters at the most.`;
  return null;
}
/** A variable's name as code reads it. */
export const VAR_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
/** A look given: what's wrong with it (null: fine). */
export function badLook(look: LookPatch | undefined): string | null {
  if (!look) return null;
  for (const k of ['w', 'h'] as const) if (look[k] !== undefined && !(Number.isFinite(look[k]) && look[k]! >= 1 && look[k]! <= 4096)) return `Its ${k === 'w' ? 'width' : 'height'} is 1 to 4096 px.`;
  // ('box' is taken as 'rect', the box the editor draws; 'none' is a node that isn't drawn -- a spawner, a controller)
  if (look.shape !== undefined && !['rect', 'box', 'circle', 'emoji', 'none'].includes(look.shape)) return 'Its look is a box, a circle, an emoji or none here (pictures and models have their own panels).';
  return null;
}
export function setLook(s: Sprite, look: LookPatch | undefined) {
  if (!look) return;
  for (const [k, v] of Object.entries(look)) if (v !== undefined) (s as unknown as Record<string, unknown>)[k] = k === 'shape' && v === 'box' ? 'rect' : v;
}
/** A new node: an emoji (a star unless one's given) 40 px. */
export function newNode(id: string, name: string, look?: LookPatch): ObjectDef {
  const o: ObjectDef = { id, name: name.trim(), sprite: { shape: 'emoji', emoji: look?.emoji ?? '⭐', color: '#4da3ff', w: 40, h: 40 }, events: [] };
  setLook(o.sprite, look);
  return o;
}
export const lookWords = (look: LookPatch | undefined) => (look ? Object.entries(look).filter(([, v]) => v !== undefined).map(([k, v]) => (k === 'emoji' ? String(v) : k === 'w' ? `${v} wide` : k === 'h' ? `${v} tall` : k === 'color' ? `colour ${v}` : `${k} ${v}`)).join(', ') : '');
/** A block's boxes: the keys it doesn't have (none: fine). */
export function unknownArgs(block: string, args: Args | undefined): string[] {
  const def = BLOCK_MAP[block];
  if (!def || !args) return [];
  return Object.keys(args).filter((k) => !def.params.some((q) => q.key === k));
}
export const sameArg = (a: unknown, b: unknown) => String(a ?? '').replace(/\s+/g, '') === String(b ?? '').replace(/\s+/g, '');
/** The event a block goes in: found, or added (a change's own `event.ensure`). */
export function eventFor(obj: ObjectDef, ref: EventRef): { ev: EventDef; index: number; isNew: boolean } {
  const found = findEvent(obj, ref);
  if (found) return { ...found, isNew: false };
  // (an event of that kind with another setting and nothing in it -- "When touching (pick)" -- is set, not doubled)
  if (ref.param !== undefined && ref.nth === undefined) {
    const i = obj.events.findIndex((e) => e.type === ref.type && !e.actions.length);
    if (i >= 0) { obj.events[i].param = ref.param; return { ev: obj.events[i], index: i, isNew: false }; }
  }
  const ev: EventDef = { type: ref.type, actions: [] };
  if (ref.param !== undefined) ev.param = ref.param;
  obj.events.push(ev);
  return { ev, index: obj.events.length - 1, isNew: true };
}
export const checkEventType = (ref: EventRef) => (EVENT_MAP[ref.type] ? null : `There’s no event “${ref.type}”.`);
export const needNode = (p: Project, ref: NodeRef) => (findNode(p, ref) ? null : `There’s no node “${ref.name ?? ref.id ?? ''}”.`);
/** A value a variable can start at. */
export function badValue(v: unknown): string | null {
  const ok = (x: unknown) => typeof x === 'number' ? Number.isFinite(x) : typeof x === 'string' || typeof x === 'boolean';
  if (Array.isArray(v)) return v.every(ok) ? null : 'A list holds numbers, words and true / false.';
  return ok(v) ? null : 'A variable starts at a number, words, true / false, or a list.';
}
/** A setting's value: what's wrong with it (null: fine). */
export function badSetting(key: SettingKey, v: unknown): string | null {
  const num = (lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? null : `${key} is a number from ${lo} to ${hi}.`);
  switch (key) {
    case 'width': case 'height': return num(16, 8192);
    case 'lives': return num(0, 99);
    case 'healthMax': return num(1, 100000);
    case 'background': return typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? null : 'The background is a colour (#1a2b3c).';
    case 'scoreLabel': return typeof v === 'string' && v.length <= 40 ? null : 'What the score is called: 40 letters at the most.';
    case 'fit': return ['exact', 'more', 'crop', 'ui'].includes(String(v)) ? null : 'Fit is exact, more, crop or ui.';
    case 'minimap': return ['tl', 'tr', 'bl', 'br', ''].includes(String(v)) ? null : 'The minimap goes in a corner: tl, tr, bl or br ("" for none).';
    default: return typeof v === 'boolean' ? null : `${key} is on or off (true / false).`;
  }
}

