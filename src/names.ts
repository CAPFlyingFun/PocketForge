// names.ts
// ------------------------------------------------------------
// 🏷️ IDS AND NAMES IN CODE
//   Every copy placed in a room has an ID: its node's name and a number (Ship1, Ship2, Rock1…), which can
//   be renamed (Player_Ship1). In code an ID is that one copy; a node's name is all its copies
//   (Ship.range += 10, like GameMaker's obj_ship.range); `global` is the game's own variables.
// ------------------------------------------------------------
import type { Project } from './types';

/** A name as code can type it: letters, numbers and _ ("Big Rock" → Big_Rock; "1up" → _1up). */
export function codeName(name: string): string {
  const s = String(name ?? '').trim().replace(/[^A-Za-z0-9_$]+/g, '_').replace(/^_+|_+$/g, '');
  return !s ? '_' : /^[0-9]/.test(s) ? '_' + s : s;
}

/** Can this be an ID (typed in code as it is)? */
export const isIdName = (s: string) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(s) && !RESERVED.has(s);

/** Words code already means something by (an ID can't be one of these). */
export const RESERVED = new Set([
  'self', 'other', 'game', 'global', 'all', 'noone', 'true', 'false', 'null', 'undefined', 'this', 'var', 'let', 'const',
  'if', 'else', 'for', 'while', 'do', 'return', 'function', 'new', 'delete', 'typeof', 'in', 'of', 'with', 'switch',
  'case', 'break', 'continue', 'default', 'try', 'catch', 'finally', 'throw', 'class', 'Math', 'random', 'irandom',
  'nearest', 'farthest', 'randomOne', 'pick', 'shuffle', 'draw', 'dt', 'x', 'y',
]);

/** Every ID in the project (all rooms). */
export function allIds(p: Project): Set<string> {
  const out = new Set<string>();
  for (const r of p.rooms ?? []) for (const i of r.scene) if (i.name) out.add(i.name);
  for (const i of p.scene ?? []) if (i.name) out.add(i.name);
  return out;
}

/** The next free ID for a copy of a node: its name and the next number not taken (Ship1, Ship2…). */
export function nextId(base: string, taken: Set<string>): string {
  const b = codeName(base);
  for (let n = 1; ; n++) if (!taken.has(b + n)) return b + n;
}

/**
 * Give every placed copy without an ID one (its node's name + #), and an ID that's taken twice a new one
 * (a copy pasted). Returns whether anything changed.
 */
export function ensureIds(p: Project): boolean {
  const taken = new Set<string>();
  let changed = false;
  const scenes = [...(p.rooms ?? []).map((r) => r.scene), ...(p.scene ? [p.scene] : [])];
  // (the ones already named keep their names: the first of a name keeps it)
  const named = new Set<string>();
  for (const sc of scenes) for (const i of sc) if (i.name && isIdName(i.name) && !named.has(i.name)) { named.add(i.name); taken.add(i.name); }
  const kept = new Set<string>();
  for (const sc of scenes) for (const i of sc) {
    if (i.name && named.has(i.name) && !kept.has(i.name)) { kept.add(i.name); continue; }
    const obj = p.objects.find((o) => o.id === i.objectId);
    if (!obj) continue;
    const id = nextId(idBase(obj), taken);
    taken.add(id);
    i.name = id;
    changed = true;
  }
  return changed;
}

/**
 * ✏️ Rename an ID (or a node, in code) everywhere it's typed: every block's boxes, code, conditions and UI
 * settings. Whole words only (Ship1 doesn't touch Ship10).
 */
export function renameInCode(p: Project, from: string, to: string) {
  if (!from || from === to) return;
  const re = new RegExp(`(?<![\\w$.'"])${from.replace(/[$]/g, '\\$')}(?![\\w$])`, 'g');
  const fix = (v: unknown): unknown => {
    if (typeof v === 'string') return v.replace(re, to);
    if (Array.isArray(v)) return v.map(fix);
    if (v && typeof v === 'object') { for (const k of Object.keys(v)) (v as any)[k] = fix((v as any)[k]); return v; }
    return v;
  };
  for (const o of p.objects) { fix(o.events); fix(o.ui); }
  if (p.settings.startControl === from) p.settings.startControl = to;
  for (const r of p.rooms ?? []) fix(r.ui);
}

/** 🔢 A variable the game uses: its name, whose it is (a node's own, or 🌐 global), and where it starts. */
export interface KnownVar { name: string; global: boolean; node?: string; start?: unknown; }
const GLOBAL_BLOCKS = new Set(['setGlobal', 'addGlobal']);
const OWN_BLOCKS = new Set(['setVar', 'addVar', 'setVarRandom', 'clampVar', 'keepHighest', 'keepLowest']);
/**
 * Every variable the game uses: in the Variables lists (a node's, the game's) and set by blocks or code
 * (Set range to 250, global.range = 250, var range = 250…), with whose it is.
 */
export function knownVars(p: Project): KnownVar[] {
  const out = new Map<string, KnownVar>();
  const add = (v: KnownVar) => { const k = (v.global ? 'g:' : 'o:' + v.node + ':') + v.name; if (!out.has(k) || (out.get(k)!.start === undefined && v.start !== undefined)) out.set(k, v); };
  for (const v of p.globals ?? []) add({ name: v.name, global: true, start: v.value });
  for (const o of p.objects) {
    for (const v of o.vars ?? []) add({ name: v.name, global: false, node: o.name, start: v.value });
    for (const e of o.events) for (const a of e.actions) {
      const n = String(a.args?.name ?? '');
      if (n && /^[A-Za-z_$][\w$]*$/.test(n)) {
        const of = String(a.args?.of ?? '').trim();
        if (GLOBAL_BLOCKS.has(a.block) || (OWN_BLOCKS.has(a.block) && (of === 'global' || of === 'game'))) add({ name: n, global: true, start: a.block === 'setGlobal' ? a.args.value : undefined });
        else if (OWN_BLOCKS.has(a.block) && (!of || of === 'self')) add({ name: n, global: false, node: o.name, start: a.block === 'setVar' ? a.args.value : undefined });
      }
      // (in code: global.x = …, game.vars.x = …, self.x = … / var x)
      for (const v of Object.values(a.args ?? {})) {
        if (typeof v !== 'string') continue;
        for (const m of v.matchAll(/\b(?:global|game\.vars)\.([A-Za-z_$][\w$]*)\s*(?:[-+*/]?=)(?!=)/g)) add({ name: m[1], global: true });
        for (const m of v.matchAll(/\bself(?:\.vars)?\.([A-Za-z_$][\w$]*)\s*(?:[-+*/]?=)(?!=)/g)) if (!SELF_PROPS.has(m[1])) add({ name: m[1], global: false, node: o.name });
      }
    }
  }
  return [...out.values()];
}
/** (a copy's own built-in values: not variables of yours) */
export const SELF_PROPS = new Set(['x', 'y', 'cx', 'cy', 'w', 'h', 'speed', 'direction', 'hspeed', 'vspeed', 'gravity', 'angle', 'alpha', 'visible', 'layer', 'color', 'emoji', 'anim', 'imageIndex', 'imageSpeed', 'flipX', 'flipY', 'z', 'vars', 'alive', 'friction', 'facing', 'dragging']);

/** ⚠️ A node's own variable with the same name as a global one: in that node's code the name means its own. */
export function nameClashes(p: Project): { name: string; node: string }[] {
  const vs = knownVars(p);
  const globals = new Set(vs.filter((v) => v.global).map((v) => v.name));
  return vs.filter((v) => !v.global && globals.has(v.name)).map((v) => ({ name: v.name, node: v.node! }));
}

/** The start of a node's copies' IDs: its name, with Player_ in front when its node says so (a name only). */
export function idBase(obj: { name: string; playerPrefix?: boolean }): string {
  const b = codeName(obj.name);
  return obj.playerPrefix && !/^Player_/i.test(b) ? 'Player_' + b : b;
}

/** 🏷️ A node's Player_ prefix turned on (or off): its copies' own IDs (Ship1 ↔ Player_Ship1) change with it, and the code that uses them. */
export function retagNode(p: Project, objectId: string) {
  const obj = p.objects.find((o) => o.id === objectId);
  if (!obj) return;
  const plain = codeName(obj.name), want = idBase(obj);
  const taken = allIds(p);
  for (const r of p.rooms ?? []) for (const i of r.scene) {
    if (i.objectId !== objectId || !i.name) continue;
    const m = new RegExp(`^(?:Player_)?${plain}(\\d+)$`).exec(i.name);
    if (!m || i.name === want + m[1]) continue;
    const to = taken.has(want + m[1]) ? nextId(want, taken) : want + m[1];
    taken.delete(i.name); taken.add(to);
    renameInCode(p, i.name, to);
    i.name = to;
  }
}
