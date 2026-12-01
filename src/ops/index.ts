// ops/index.ts
// ------------------------------------------------------------
// 🧾 THE OPERATIONS LAYER: one way to change a project. A list of changes (ops/types.ts) is
//   • CHECKED against the project as it will be when each change comes (a change may use what an earlier one made:
//     a node made, then its event, then a block in it),
//   • SAID in words, a line a change, each marked small or big (Review changes shows them),
//   • APPLIED as a whole: tried first on a copy of the project, and only if every change in it is fine, done for
//     real -- with the very ids the try gave things -- so a list either all happens or none of it does.
// The editor wraps it (editor/opsRun.ts): Review changes when a list is big, and ONE undo step for all of it.
//
// Pure: no page, no editor state. scripts/test-ops.mts tries every change, every refusal and the whole-or-nothing.
// ------------------------------------------------------------
import type { Action, EventDef, Instance, ObjectDef, Project, Room, Sprite } from '../types';
import type { Made, Op, OpLine, OpSize, OpsResult, NodeRef, EventRef, RoomRef, Args, LookPatch, SettingKey } from './types';
import { SETTING_KEYS } from './types';
import { BLOCK_MAP, EVENT_MAP, defaultArgs } from '../blocks';
import { BEHAVIOUR_MAP, addBehaviour, removeBehaviour, renameNodeInBehaviours, setSetting, usesOf } from '../behaviours';
import { findRoom, roomsOf } from '../rooms';
import { uid } from '../sample';

export * from './types';

// ============================================================
// Finding what a change names
// ============================================================
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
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
function roomOf(p: Project, ref: RoomRef | undefined, fallback: string | undefined): Room | null {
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
const nodeWords = (p: Project, ref: NodeRef | undefined) => findNode(p, ref)?.name ?? ref?.name ?? ref?.id ?? '?';
/** An event in words: its label, with its setting. */
function eventWords(ref: EventRef): string {
  const t = EVENT_MAP[ref.type];
  const label = t ? `${t.icon} ${t.label}` : ref.type;
  return ref.param ? `${label.replace(/…/, ref.param)}${/…/.test(label) ? '' : ` (${ref.param})`}` : label;
}

/** When a node is renamed: the events, blocks and behaviour settings that name it. */
export function renameReferences(p: Project, from: string, to: string) {
  if (from === to) return;
  for (const o of p.objects) {
    for (const ev of o.events) {
      if (ev.type === 'collision' && ev.param === from) ev.param = to;
      for (const a of ev.actions) {
        const def = BLOCK_MAP[a.block];
        def?.params.forEach((q) => { if (q.kind === 'object' && a.args[q.key] === from) a.args[q.key] = to; });
      }
    }
  }
  renameNodeInBehaviours(p, from, to);
}

// ============================================================
// The changes
// ============================================================
/** What a change can use as it's done: new ids (the same on the try and for real), the room being edited. */
interface Cx { newId: () => string; room?: string }
interface OpDef<O extends Op> {
  /** What's wrong with it, as the project is when it comes (null: fine). */
  check: (p: Project, op: O, cx: Cx) => string | null;
  /** It, in words (said before it's done, as the project is then). */
  words: (p: Project, op: O, cx: Cx) => OpLine;
  /** Do it. What it made or found. */
  apply: (p: Project, op: O, cx: Cx) => Made[];
}
type Defs = { [K in Op['op']]: OpDef<Extract<Op, { op: K }>> };

const line = (icon: string, text: string, size: OpSize): OpLine => ({ icon, text, size });
const NAME_MAX = 60;
/** What's wrong with a node's name (null: fine). */
function badName(name: unknown): string | null {
  const n = String(name ?? '').trim();
  if (!n) return 'A node needs a name.';
  if (n.length > NAME_MAX) return `A node’s name is ${NAME_MAX} letters at the most.`;
  return null;
}
/** A variable's name as code reads it. */
const VAR_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
/** A look given: what's wrong with it (null: fine). */
function badLook(look: LookPatch | undefined): string | null {
  if (!look) return null;
  for (const k of ['w', 'h'] as const) if (look[k] !== undefined && !(Number.isFinite(look[k]) && look[k]! >= 1 && look[k]! <= 4096)) return `Its ${k === 'w' ? 'width' : 'height'} is 1 to 4096 px.`;
  if (look.shape !== undefined && !['box', 'circle', 'emoji'].includes(look.shape)) return 'Its look is a box, a circle or an emoji here (pictures and models have their own panels).';
  return null;
}
function setLook(s: Sprite, look: LookPatch | undefined) {
  if (!look) return;
  for (const [k, v] of Object.entries(look)) if (v !== undefined) (s as unknown as Record<string, unknown>)[k] = v;
}
/** A new node: an emoji (a star unless one's given) 40 px. */
function newNode(id: string, name: string, look?: LookPatch): ObjectDef {
  const o: ObjectDef = { id, name: name.trim(), sprite: { shape: 'emoji', emoji: look?.emoji ?? '⭐', color: '#4da3ff', w: 40, h: 40 }, events: [] };
  setLook(o.sprite, look);
  return o;
}
const lookWords = (look: LookPatch | undefined) => (look ? Object.entries(look).filter(([, v]) => v !== undefined).map(([k, v]) => (k === 'emoji' ? String(v) : k === 'w' ? `${v} wide` : k === 'h' ? `${v} tall` : k === 'color' ? `colour ${v}` : `${k} ${v}`)).join(', ') : '');
/** A block's boxes: the keys it doesn't have (none: fine). */
function unknownArgs(block: string, args: Args | undefined): string[] {
  const def = BLOCK_MAP[block];
  if (!def || !args) return [];
  return Object.keys(args).filter((k) => !def.params.some((q) => q.key === k));
}
const sameArg = (a: unknown, b: unknown) => String(a ?? '').replace(/\s+/g, '') === String(b ?? '').replace(/\s+/g, '');
/** The event a block goes in: found, or added (a change's own `event.ensure`). */
function eventFor(obj: ObjectDef, ref: EventRef): { ev: EventDef; index: number; isNew: boolean } {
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
const checkEventType = (ref: EventRef) => (EVENT_MAP[ref.type] ? null : `There’s no event “${ref.type}”.`);
const needNode = (p: Project, ref: NodeRef) => (findNode(p, ref) ? null : `There’s no node “${ref.name ?? ref.id ?? ''}”.`);
/** A value a variable can start at. */
function badValue(v: unknown): string | null {
  const ok = (x: unknown) => typeof x === 'number' ? Number.isFinite(x) : typeof x === 'string' || typeof x === 'boolean';
  if (Array.isArray(v)) return v.every(ok) ? null : 'A list holds numbers, words and true / false.';
  return ok(v) ? null : 'A variable starts at a number, words, true / false, or a list.';
}
/** A setting's value: what's wrong with it (null: fine). */
function badSetting(key: SettingKey, v: unknown): string | null {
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

const DEFS: Defs = {
  // ---------------- nodes ----------------
  'node.ensure': {
    check: (_p, op) => badName(op.name) ?? badLook(op.look),
    words: (p, op) => findNode(p, { name: op.name }) || (op.adoptUnnamed && p.objects.some((x) => /^Object\d+$/.test(x.name)))
      ? line('🔷', `${op.name}${op.look ? `: ${lookWords(op.look)}` : ''}`, 'small')
      : line('🔷', `New node ${op.name}${op.look ? ` (${lookWords(op.look)})` : ''}`, 'big'),
    apply: (p, op, cx) => {
      let o = findNode(p, { name: op.name });
      let isNew = false;
      if (!o && op.adoptUnnamed) {
        o = p.objects.find((x) => /^Object\d+$/.test(x.name)) ?? null;
        if (o) { const was = o.name; o.name = op.name.trim(); renameReferences(p, was, o.name); }
      }
      if (!o) { o = newNode(cx.newId(), op.name, op.look); p.objects.push(o); isNew = true; }
      else setLook(o.sprite, op.look);
      return [{ kind: 'node', id: o.id, name: o.name, isNew }];
    },
  },
  'node.create': {
    check: (p, op) => badName(op.name) ?? badLook(op.look) ?? (findNode(p, { name: op.name }) ? `There’s a node called ${op.name} already.` : null),
    words: (_p, op) => line('🔷', `New node ${op.name}${op.look ? ` (${lookWords(op.look)})` : ''}`, 'big'),
    apply: (p, op, cx) => { const o = newNode(cx.newId(), op.name, op.look); p.objects.push(o); return [{ kind: 'node', id: o.id, name: o.name, isNew: true }]; },
  },
  'node.copy': {
    check: (p, op) => needNode(p, op.from) ?? badName(op.name),
    words: (p, op) => findNode(p, { name: op.name })
      ? line('⧉', `${op.name} (there already)`, 'small')
      : line('⧉', `New node ${op.name}: a copy of ${nodeWords(p, op.from)}`, 'big'),
    apply: (p, op, cx) => {
      const had = findNode(p, { name: op.name });
      if (had) return [{ kind: 'node', id: had.id, name: had.name, isNew: false }];
      const o = structuredClone(findNode(p, op.from)!);
      o.id = cx.newId();
      o.name = op.name.trim();
      p.objects.push(o);
      return [{ kind: 'node', id: o.id, name: o.name, isNew: true }];
    },
  },
  'node.rename': {
    check: (p, op) => {
      const o = findNode(p, op.node);
      if (!o) return needNode(p, op.node);
      const other = findNode(p, { name: op.to });
      return badName(op.to) ?? (other && other !== o ? `There’s a node called ${op.to} already.` : null);
    },
    words: (p, op) => line('✏️', `${nodeWords(p, op.node)} renamed ${op.to} (and everything that names it)`, 'big'),
    apply: (p, op) => {
      const o = findNode(p, op.node)!;
      const was = o.name;
      o.name = op.to.trim();
      renameReferences(p, was, o.name);
      return [{ kind: 'node', id: o.id, name: o.name, isNew: false }];
    },
  },
  'node.delete': {
    check: (p, op) => needNode(p, op.node),
    words: (p, op) => {
      const o = findNode(p, op.node);
      const n = o ? roomsOf(p).reduce((t, r) => t + r.scene.filter((i) => i.objectId === o.id).length, 0) : 0;
      return line('🗑', `${nodeWords(p, op.node)} deleted${n ? ` (and its ${n} cop${n === 1 ? 'y' : 'ies'} in the rooms)` : ''}`, 'big');
    },
    apply: (p, op) => {
      const o = findNode(p, op.node)!;
      p.objects = p.objects.filter((x) => x !== o);
      for (const r of roomsOf(p)) r.scene = r.scene.filter((i) => i.objectId !== o.id);
      if (p.tree?.at?.objects) delete p.tree.at.objects[o.id];
      return [];
    },
  },
  'node.look': {
    check: (p, op) => needNode(p, op.node) ?? badLook(op.look),
    words: (p, op) => line('🎨', `${nodeWords(p, op.node)} looks: ${lookWords(op.look)}`, 'small'),
    apply: (p, op) => { setLook(findNode(p, op.node)!.sprite, op.look); return []; },
  },
  'node.flag': {
    check: (p, op) => needNode(p, op.node) ?? (['playable', 'gui', 'persistent', 'solidTiles'].includes(op.flag) ? null : `There’s no switch “${op.flag}”.`),
    words: (p, op) => {
      const what = { playable: '🎮 playable', gui: '📌 on the screen', persistent: '🔁 carried between rooms', solidTiles: '🧱 stopped by solid tiles' }[op.flag];
      return line(what.split(' ')[0], `${nodeWords(p, op.node)}: ${op.value ? '' : 'not '}${what.slice(what.indexOf(' ') + 1)}`, 'small');
    },
    apply: (p, op) => {
      const o = findNode(p, op.node)!;
      if (op.value) o[op.flag] = true; else delete o[op.flag];
      return [];
    },
  },
  'node.layer': {
    check: (p, op) => needNode(p, op.node) ?? (Number.isInteger(op.layer) && Math.abs(op.layer) <= 1000 ? null : 'A layer is a whole number from -1000 to 1000.'),
    words: (p, op) => line('🗂', `${nodeWords(p, op.node)} on layer ${op.layer}`, 'small'),
    apply: (p, op) => { const o = findNode(p, op.node)!; if (op.layer) o.layer = op.layer; else delete o.layer; return []; },
  },

  // ---------------- variables ----------------
  'var.set': {
    check: (p, op) => (op.node ? needNode(p, op.node) : null) ?? (VAR_NAME.test(op.name) ? null : `“${op.name}” can’t be a variable’s name (letters, digits and _; not a digit first).`) ?? badValue(op.value),
    words: (p, op) => {
      const o = op.node ? findNode(p, op.node) : null;
      const list = op.node ? o?.vars : p.globals;
      const had = list?.find((v) => v.name === op.name);
      const whose = op.node ? `${nodeWords(p, op.node)}’s` : '🌐 the game’s';
      const shown = Array.isArray(op.value) ? `[${op.value.join(', ')}]` : JSON.stringify(op.value);
      return had
        ? line('🔢', `${whose} ${op.name} starts at ${shown}${JSON.stringify(had.value) !== JSON.stringify(op.value) ? ` (was ${Array.isArray(had.value) ? `[${had.value.join(', ')}]` : JSON.stringify(had.value)})` : ''}`, 'small')
        : line('🔢', `New variable: ${whose} ${op.name}, starting at ${shown}`, 'big');
    },
    apply: (p, op) => {
      const owner = op.node ? findNode(p, op.node)! : null;
      const list = owner ? (owner.vars ??= []) : (p.globals ??= []);
      const v = list.find((x) => x.name === op.name);
      const value = Array.isArray(op.value) ? op.value.slice() : op.value;
      if (v) { v.value = value; delete v.random; } else list.push({ name: op.name, value });
      const got = list.find((x) => x.name === op.name)!;
      if (op.saved !== undefined) { if (op.saved) got.saved = true; else delete got.saved; }
      return [];
    },
  },
  'var.delete': {
    check: (p, op) => {
      if (op.node && !findNode(p, op.node)) return needNode(p, op.node);
      const list = op.node ? findNode(p, op.node)!.vars : p.globals;
      return list?.some((v) => v.name === op.name) ? null : `There’s no variable “${op.name}” ${op.node ? `on ${nodeWords(p, op.node)}` : 'in the game'}.`;
    },
    words: (p, op) => line('🗑', `Variable ${op.node ? `${nodeWords(p, op.node)}’s` : '🌐 the game’s'} ${op.name} deleted`, 'big'),
    apply: (p, op) => {
      const owner = op.node ? findNode(p, op.node)! : null;
      if (owner) owner.vars = owner.vars!.filter((v) => v.name !== op.name);
      else p.globals = p.globals!.filter((v) => v.name !== op.name);
      return [];
    },
  },

  // ---------------- events and blocks ----------------
  'event.ensure': {
    check: (p, op) => needNode(p, op.node) ?? checkEventType(op.event),
    words: (p, op) => {
      const o = findNode(p, op.node);
      return o && findEvent(o, op.event)
        ? line('⚡', `${o.name}: ${eventWords(op.event)}${op.group ? ` (in 🗂 ${op.group})` : ''}`, 'small')
        : line('⚡', `${nodeWords(p, op.node)}: new event ${eventWords(op.event)}${op.group ? ` (in 🗂 ${op.group})` : ''}`, 'small');
    },
    apply: (p, op) => {
      const o = findNode(p, op.node)!;
      const got = eventFor(o, op.event);
      if (op.group !== undefined) { if (op.group) got.ev.group = op.group; else delete got.ev.group; }
      return [{ kind: 'event', node: o.id, index: got.index, isNew: got.isNew }];
    },
  },
  'event.add': {
    check: (p, op) => needNode(p, op.node) ?? checkEventType(op.event),
    words: (p, op) => line('⚡', `${nodeWords(p, op.node)}: new event ${eventWords(op.event)}`, 'small'),
    apply: (p, op) => {
      const o = findNode(p, op.node)!;
      const ev: EventDef = { type: op.event.type, actions: [] };
      if (op.event.param !== undefined) ev.param = op.event.param;
      if (op.group) ev.group = op.group;
      o.events.push(ev);
      return [{ kind: 'event', node: o.id, index: o.events.length - 1, isNew: true }];
    },
  },
  'event.delete': {
    check: (p, op) => needNode(p, op.node) ?? (findEvent(findNode(p, op.node)!, op.event) ? null : `${nodeWords(p, op.node)} has no ${eventWords(op.event)} event.`),
    words: (p, op) => {
      const got = findNode(p, op.node) && findEvent(findNode(p, op.node)!, op.event);
      const n = got ? got.ev.actions.length : 0;
      return line('🗑', `${nodeWords(p, op.node)}: event ${eventWords(op.event)} deleted${n ? ` (and its ${n} block${n === 1 ? '' : 's'})` : ''}`, 'big');
    },
    apply: (p, op) => { const o = findNode(p, op.node)!; o.events.splice(findEvent(o, op.event)!.index, 1); return []; },
  },
  'event.off': {
    check: (p, op) => needNode(p, op.node) ?? (findEvent(findNode(p, op.node)!, op.event) ? null : `${nodeWords(p, op.node)} has no ${eventWords(op.event)} event.`),
    words: (p, op) => line(op.off ? '⏸' : '▶', `${nodeWords(p, op.node)}: ${eventWords(op.event)} switched ${op.off ? 'off' : 'on'}`, 'small'),
    apply: (p, op) => { const e = findEvent(findNode(p, op.node)!, op.event)!.ev; if (op.off) e.off = true; else delete e.off; return []; },
  },
  'block.add': {
    check: (p, op) => {
      const def = BLOCK_MAP[op.block];
      if (!def) return `There’s no block “${op.block}”.`;
      const bad = unknownArgs(op.block, op.args);
      if (bad.length) return `The block ${def.label.replace(/\{(\w+)\}/g, '…')} has no box “${bad[0]}”.`;
      return needNode(p, op.node) ?? checkEventType(op.event) ?? (op.at !== undefined && !(Number.isInteger(op.at) && op.at >= 0) ? 'A block’s place is 0 or more.' : null);
    },
    words: (p, op) => {
      const def = BLOCK_MAP[op.block];
      const args = { ...defaultArgs(def, ''), ...(op.args ?? {}) };
      const said = def.label.replace(/\{(\w+)\}/g, (_, k: string) => { const v = args[k]; const q = def.params.find((x) => x.key === k); const opt = q?.options?.find(([val]) => val === String(v)); return v === undefined || v === '' ? q?.blank ?? '…' : opt ? opt[1].split(' (')[0] : String(v); });
      return line('🧱', `${nodeWords(p, op.node)} · ${eventWords(op.event)} → ${said}`, 'small');
    },
    apply: (p, op) => {
      const o = findNode(p, op.node)!;
      const got = eventFor(o, op.event);
      const made: Made[] = [{ kind: 'event', node: o.id, index: got.index, isNew: got.isNew }];
      const def = BLOCK_MAP[op.block];
      const defaults = defaultArgs(def, '');
      const args = op.args ?? {};
      // repeat-safe: the block that's there already (with `match`: whose boxes say these -- or one not set up yet)
      let a: Action | undefined;
      if (op.ensure) {
        const match = op.ensure.match;
        a = match
          ? got.ev.actions.find((x) => x.block === op.block && match.every((k) => sameArg(x.args[k], args[k])))
            ?? got.ev.actions.find((x) => x.block === op.block && match.every((k) => sameArg(x.args[k], defaults[k])))
          : got.ev.actions.find((x) => x.block === op.block);
      }
      if (a) {
        Object.assign(a.args, args);
        made.push({ kind: 'block', node: o.id, event: got.index, index: got.ev.actions.indexOf(a), isNew: false });
        return made;
      }
      // (an object box left out starts on another node: the block's own "the first node" default)
      const other = p.objects.find((x) => x !== o)?.name ?? o.name;
      a = { block: op.block, args: { ...defaultArgs(def, other), ...args } };
      const at = op.at === undefined ? got.ev.actions.length : Math.min(op.at, got.ev.actions.length);
      got.ev.actions.splice(at, 0, a);
      made.push({ kind: 'block', node: o.id, event: got.index, index: at, isNew: true });
      return made;
    },
  },
  'block.set': {
    check: (p, op) => {
      const o = findNode(p, op.node);
      if (!o) return needNode(p, op.node);
      const got = findEvent(o, op.event);
      if (!got) return `${o.name} has no ${eventWords(op.event)} event.`;
      const a = got.ev.actions[op.at];
      if (!a) return `That event has no block ${op.at + 1}.`;
      const bad = unknownArgs(a.block, op.args);
      return bad.length ? `That block has no box “${bad[0]}”.` : null;
    },
    words: (p, op) => line('🧱', `${nodeWords(p, op.node)} · ${eventWords(op.event)} · block ${op.at + 1}: ${Object.entries(op.args).map(([k, v]) => `${k} ${v}`).join(', ')}`, 'small'),
    apply: (p, op) => { const a = findEvent(findNode(p, op.node)!, op.event)!.ev.actions[op.at]; Object.assign(a.args, op.args); return []; },
  },
  'block.delete': {
    check: (p, op) => {
      const o = findNode(p, op.node);
      if (!o) return needNode(p, op.node);
      const got = findEvent(o, op.event);
      if (!got) return `${o.name} has no ${eventWords(op.event)} event.`;
      return got.ev.actions[op.at] ? null : `That event has no block ${op.at + 1}.`;
    },
    words: (p, op) => line('🗑', `${nodeWords(p, op.node)} · ${eventWords(op.event)}: block ${op.at + 1} deleted`, 'big'),
    apply: (p, op) => { findEvent(findNode(p, op.node)!, op.event)!.ev.actions.splice(op.at, 1); return []; },
  },

  // ---------------- behaviours ----------------
  'behaviour.ensure': {
    check: (p, op) => {
      const def = BEHAVIOUR_MAP[op.id];
      if (!def) return `There’s no behaviour “${op.id}”.`;
      const bad = Object.keys(op.settings ?? {}).filter((k) => !def.settings.some((s) => s.key === k));
      return needNode(p, op.node) ?? (bad.length ? `${def.icon} ${def.name} has no setting “${bad[0]}”.` : null);
    },
    words: (p, op) => {
      const def = BEHAVIOUR_MAP[op.id];
      const o = findNode(p, op.node);
      const has = !!o && usesOf(o).some((u) => u.id === op.id);
      const set = Object.entries(op.settings ?? {}).map(([k, v]) => `${def.settings.find((s) => s.key === k)?.label ?? k}: ${v}`).join(' · ');
      return has
        ? line(def.icon, `${nodeWords(p, op.node)} · ${def.name}${set ? `: ${set}` : ''}`, 'small')
        : line(def.icon, `${nodeWords(p, op.node)}: new behaviour ${def.name}${set ? ` (${set})` : ''}`, 'big');
    },
    apply: (p, op) => {
      const o = findNode(p, op.node)!;
      const use = usesOf(o).find((u) => u.id === op.id) ?? addBehaviour(o, op.id)!;
      for (const [k, v] of Object.entries(op.settings ?? {})) setSetting(use, k, v);
      return [];
    },
  },
  'behaviour.remove': {
    check: (p, op) => needNode(p, op.node) ?? (usesOf(findNode(p, op.node)!).some((u) => u.id === op.id) ? null : `${nodeWords(p, op.node)} hasn’t the behaviour “${op.id}”.`),
    words: (p, op) => line('🗑', `${nodeWords(p, op.node)}: behaviour ${BEHAVIOUR_MAP[op.id]?.name ?? op.id} taken off`, 'big'),
    apply: (p, op) => { const o = findNode(p, op.node)!; removeBehaviour(o, usesOf(o).findIndex((u) => u.id === op.id)); return []; },
  },

  // ---------------- the room ----------------
  'copy.ensure': {
    check: (p, op, cx) => needNode(p, op.node) ?? (Number.isInteger(op.count) && op.count >= 0 && op.count <= 500 ? null : 'Copies: a whole number from 0 to 500.') ?? (roomOf(p, op.room, cx.room) ? null : `There’s no room “${op.room?.name ?? op.room?.id}”.`),
    words: (p, op, cx) => {
      const o = findNode(p, op.node);
      const room = roomOf(p, op.room, cx.room);
      const have = o && room ? room.scene.filter((i) => i.objectId === o.id).length : 0;
      return have >= op.count
        ? line('📍', `${nodeWords(p, op.node)}: ${have} in the room already`, 'small')
        : line('📍', `${op.count - have} cop${op.count - have === 1 ? 'y' : 'ies'} of ${nodeWords(p, op.node)} placed${room ? ` in ${room.name}` : ''}`, 'big');
    },
    apply: (p, op, cx) => {
      const o = findNode(p, op.node)!;
      const room = roomOf(p, op.room, cx.room)!;
      const made: Made[] = [];
      let have = room.scene.filter((i) => i.objectId === o.id).length;
      let k = 0;
      while (have < op.count) {
        const [x, y] = op.at?.[k] ?? [100 + ((k * 170) % 600), 60 + ((k * 110) % 260)];
        const copy: Instance = { id: cx.newId(), objectId: o.id, x: x - o.sprite.w / 2, y: y - o.sprite.h / 2 };
        room.scene.push(copy);
        made.push({ kind: 'copy', id: copy.id, room: room.id, copy });
        have++; k++;
      }
      return made;
    },
  },
  'copy.place': {
    check: (p, op, cx) => needNode(p, op.node) ?? (Number.isFinite(op.x) && Number.isFinite(op.y) ? null : 'A place is two numbers (x, y).') ?? (roomOf(p, op.room, cx.room) ? null : `There’s no room “${op.room?.name ?? op.room?.id}”.`),
    words: (p, op) => line('📍', `A copy of ${nodeWords(p, op.node)} placed at ${Math.round(op.x)}, ${Math.round(op.y)}`, 'big'),
    apply: (p, op, cx) => {
      const o = findNode(p, op.node)!;
      const room = roomOf(p, op.room, cx.room)!;
      const copy: Instance = { id: cx.newId(), objectId: o.id, x: op.x - o.sprite.w / 2, y: op.y - o.sprite.h / 2 };
      room.scene.push(copy);
      return [{ kind: 'copy', id: copy.id, room: room.id, copy }];
    },
  },
  'copy.move': {
    check: (p, op) => (findCopy(p, op.copy) ? null : `There’s no placed copy “${op.copy}”.`) ?? (Number.isFinite(op.x) && Number.isFinite(op.y) ? null : 'A place is two numbers (x, y).'),
    words: (p, op) => line('✋', `${findCopy(p, op.copy)?.copy.name ?? op.copy} moved to ${Math.round(op.x)}, ${Math.round(op.y)}`, 'small'),
    apply: (p, op) => {
      const { copy } = findCopy(p, op.copy)!;
      const o = p.objects.find((x) => x.id === copy.objectId);
      const w = (o?.sprite.w ?? 0) * (copy.sx ?? 1), h = (o?.sprite.h ?? 0) * (copy.sy ?? 1);
      copy.x = op.x - w / 2; copy.y = op.y - h / 2;
      delete copy.at;
      return [];
    },
  },
  'copy.delete': {
    check: (p, op) => (findCopy(p, op.copy) ? null : `There’s no placed copy “${op.copy}”.`),
    words: (p, op) => line('🗑', `${findCopy(p, op.copy)?.copy.name ?? op.copy} taken out of the room`, 'big'),
    apply: (p, op) => { const { copy, room } = findCopy(p, op.copy)!; room.scene = room.scene.filter((i) => i !== copy); return []; },
  },

  // ---------------- the game ----------------
  'room.ensure': {
    check: (_p, op) => (String(op.name ?? '').trim() ? null : 'A room needs a name.'),
    words: (p, op) => (findRoom(p, op.name) ? line('🚪', `${op.name} (there already)`, 'small') : line('🚪', `New room ${op.name}`, 'big')),
    apply: (p, op, cx) => {
      const had = findRoom(p, op.name);
      if (had) return [{ kind: 'room', id: had.id, isNew: false }];
      const r: Room = { id: cx.newId(), name: op.name.trim(), scene: [] };
      roomsOf(p).push(r);
      return [{ kind: 'room', id: r.id, isNew: true }];
    },
  },
  'rules.set': {
    check: (p, op) => {
      if (op.room && !roomOf(p, op.room, undefined)) return `There’s no room “${op.room.name ?? op.room.id}”.`;
      const r = op.rules;
      if (r && !(Array.isArray(r.win) && Array.isArray(r.lose))) return 'Rules have a list of ways to win and a list of ways to lose.';
      return null;
    },
    words: (p, op) => {
      const room = op.room ? roomOf(p, op.room, undefined) : null;
      const had = room ? room.rules : p.rules;
      const whose = room ? `🚪 ${room.name}’s own` : '🌐 the game’s';
      const n = op.rules ? op.rules.win.length + op.rules.lose.length : 0;
      return line('🏁', op.rules ? `${whose} win & lose rules: ${op.rules.win.length} to win, ${op.rules.lose.length} to lose` : `${whose} win & lose rules taken away`, had || !op.rules || n === 0 ? 'big' : 'small');
    },
    apply: (p, op) => {
      const room = op.room ? roomOf(p, op.room, undefined)! : null;
      const rules = op.rules ? structuredClone(op.rules) : null;
      if (room) { if (rules) room.rules = rules; else delete room.rules; }
      else if (rules) p.rules = rules; else delete p.rules;
      return [];
    },
  },
  'table.set': {
    check: (_p, op) => (String(op.name ?? '').trim() ? null : 'A table needs a name.')
      ?? (Array.isArray(op.rows) && op.rows.every((r) => typeof r.value === 'string' && Number.isFinite(r.weight) && r.weight >= 0) ? null : 'A table’s rows are words, each with a weight of 0 or more.'),
    words: (p, op) => line('🎲', `${(p.tables ?? []).some((t) => same(t.name, op.name)) ? '' : 'New '}random table ${op.name}: ${op.rows.map((r) => `${r.value} ${r.weight}`).join(', ')}`, 'big'),
    apply: (p, op, cx) => {
      const tables = (p.tables ??= []);
      const t = tables.find((x) => same(x.name, op.name));
      const rows = op.rows.map((r) => ({ value: r.value, weight: r.weight }));
      if (t) t.rows = rows; else tables.push({ id: cx.newId(), name: op.name.trim(), rows });
      return [];
    },
  },
  'setting.set': {
    check: (_p, op) => ((SETTING_KEYS as readonly string[]).includes(op.key) ? badSetting(op.key, op.value) : `“${op.key}” isn’t a setting a change can set.`),
    words: (_p, op) => line('⚙️', `Game setting ${op.key}: ${String(op.value)}`, 'small'),
    apply: (p, op) => {
      const s = p.settings as unknown as Record<string, unknown>;
      if (op.key === 'minimap' && op.value === '') delete s.minimap; else s[op.key] = op.value;
      return [];
    },
  },
  'folder.move': {
    check: (p, op) => {
      if (op.kind === 'objects' && !p.objects.some((o) => o.id === op.item)) return `There’s no node with the id ${op.item}.`;
      if (op.kind === 'rooms' && !roomsOf(p).some((r) => r.id === op.item)) return `There’s no room with the id ${op.item}.`;
      return String(op.folder ?? '').length <= 120 ? null : 'A folder’s name is 120 letters at the most.';
    },
    words: (p, op) => {
      const what = op.kind === 'objects' ? p.objects.find((o) => o.id === op.item)?.name : op.kind === 'rooms' ? roomsOf(p).find((r) => r.id === op.item)?.name : op.item;
      return line('📂', op.folder ? `${what ?? op.item} put in 📂 ${op.folder}` : `${what ?? op.item} taken out of its folder`, 'small');
    },
    apply: (p, op) => {
      const tree = (p.tree ??= { folders: {}, at: {} });
      const at = (tree.at[op.kind] ??= {});
      if (!op.folder) { delete at[op.item]; return []; }
      at[op.item] = op.folder;
      const folders = (tree.folders[op.kind] ??= []);
      // (the folder, and each folder it's in: "Enemies/Flying" is in "Enemies")
      const parts = op.folder.split('/');
      for (let i = 1; i <= parts.length; i++) { const f = parts.slice(0, i).join('/'); if (!folders.includes(f)) folders.push(f); }
      return [];
    },
  },
};

// ============================================================
// Running a list of changes
// ============================================================
/** Options: the room a change means when it names none (the one being edited), how new ids are made. */
export interface OpsOptions { room?: string; newId?: () => string }

/** A copy of the project to try changes on: the same pictures, sounds and models (changes never touch them). */
function trial(p: Project): Project {
  const c = JSON.parse(JSON.stringify({ ...p, assets: [] })) as Project;
  c.assets = p.assets;
  return c;
}

/** Try the changes on `p` itself, each checked first: the lines, what was made -- or the first refused. */
function run(p: Project, ops: Op[], cx: Cx): OpsResult {
  const lines: OpLine[] = [];
  const made: Made[] = [];
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    const def = DEFS[op?.op as Op['op']] as OpDef<Op> | undefined;
    if (!def) return { ok: false, at: i, problem: `There’s no change “${String(op?.op)}”.`, lines };
    let why: string | null;
    try { why = def.check(p, op, cx); } catch (err) { why = `That change can’t be read: ${(err as Error).message}`; }
    if (why) return { ok: false, at: i, problem: why, lines };
    let said: OpLine;
    try { said = def.words(p, op, cx); } catch (err) { return { ok: false, at: i, problem: `That change can’t be read: ${(err as Error).message}`, lines }; }
    lines.push(said);
    try { made.push(...def.apply(p, op, cx)); } catch (err) { return { ok: false, at: i, problem: `That change didn’t work: ${(err as Error).message}`, lines }; }
  }
  return { ok: true, lines, made };
}

/** 🔍 What a list of changes would do, in words -- or which one is refused, and why. Nothing is changed. */
export function checkOps(p: Project, ops: Op[], opts: OpsOptions = {}): OpsResult {
  const make = opts.newId ?? uid;
  return run(trial(p), ops, { newId: make, room: opts.room });
}

/**
 * ✅ Apply a list of changes: ALL OF THEM OR NONE. They're tried first on a copy of the project; only if every one
 * is fine are they done to `p`, with the same ids the try gave (so what the try said is what happened).
 */
export function applyOps(p: Project, ops: Op[], opts: OpsOptions = {}): OpsResult {
  const make = opts.newId ?? uid;
  const ids: string[] = [];
  const tried = run(trial(p), ops, { newId: () => { const id = make(); ids.push(id); return id; }, room: opts.room });
  if (!tried.ok) return tried;
  let k = 0;
  const done = run(p, ops, { newId: () => ids[k++] ?? make(), room: opts.room });
  // (it can't fail now: the same changes on the same project. If it somehow did, say so: the caller undoes.)
  return done;
}

/**
 * 👀 Whether a list of changes is looked at before it's done (decision 5 of the plan): anything big -- made, taken
 * away, replaced -- or more than a few changes at once. Small, clear ones are done at once, with undo.
 */
export const REVIEW_OVER = 4;
export function needsReview(result: OpsResult): boolean {
  if (!result.ok) return true;
  return result.lines.some((l) => l.size === 'big') || result.lines.length > REVIEW_OVER;
}

/** Every kind of change there is (the test tries each). */
export const OP_KINDS = Object.keys(DEFS) as Op['op'][];
