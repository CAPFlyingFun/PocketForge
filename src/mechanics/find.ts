// mechanics/find.ts
// ------------------------------------------------------------
// 🔎 SAVE AS A MECHANIC: the values in a group of events that could be its parameters, and a definition made from
// the events with the ones chosen put in as {key}s. Pure.
//
// WHAT'S FOUND, box by box (blocks.ts says each box's kind) and event by event (its setting's kind):
//   • a node named: an 'object' box, a "When touching …" event's node                       → node   (ticked)
//   • a sound, a room, a 🎲 table                                                            → sound / room / table
//   • a variable's name: the boxes of the Variables blocks, a list's name, "keep it in …"   → var    (ticked)
//   • a key ("Only continue if key …", "When key … is pressed")                             → key
//   • words: a message's text, a message's name (sending it, and "When it gets message …")  → text
//   • a colour, an emoji                                                                     → color / emoji
//   • a plain number in a number box, an event's seconds                                     → number (ticked; 0, 1
//     and the box's own default offered unticked)
// Code, a number box holding code (self.x), a choice and an empty box aren't offered (a value in Custom code isn't a
// parameter: it stays as it's written).
// THE SAME VALUE IN SEVERAL PLACES IS ONE PARAMETER (its `at` lists them all): the same node, sound, variable or
// words wherever they are; a number when it's the same number in the same kind of box ("amount 10" twice -- not an
// amount of 10 and a speed of 10). KEYS are made from what the value is -- target (the node touched), node, sound,
// variable, key, message, seconds, amount… -- each used once (amount, amount2), and never one the events already
// hold as a {name} of the game's own ("{score}" in a text).
//
// mechanicFromEvents: each value chosen is put in as "{key}" where it was found (a box holding exactly the value
// holds exactly "{key}", so filling it gives a number back as a number), version 1, source 'mine'. Filled with its
// defaults it makes the very events it was made from. The node's variables and the game's that the events use go
// with it (made on a node that hasn't them).
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef, Project, VarDef } from '../types';
import type { FoundParam, MechanicDef, MechanicParam, MechanicParamKind } from './types';
import { BLOCK_MAP, EVENT_MAP, blockSummary, eventTitle, type ParamDef } from '../blocks';
import { paramsUsed } from './fill';
import { asNumber, clone, labelOf, MECHANIC_ID, PARAM_KEY, sameValue, takeValue, VAR_NAME } from './values';

/** Text boxes that hold a variable's name (a list's name too: a 📋 list is a variable). */
const VAR_BOXES: Record<string, string[]> = {
  setVar: ['name'], addVar: ['name'], setVarRandom: ['name'], setGlobal: ['name'], addGlobal: ['name'], clampVar: ['name'],
  setVarOf: ['name'], ifVar: ['name'], setNoise: ['name'], askText: ['name'],
  listPick: ['into'], tablePick: ['into'], timerRead: ['into'], itemNumber: ['into'], itemInfo: ['into'], mergeTwo: ['into'],
  shapeSet: ['into'], shapeRandom: ['into'],
};
/** Text boxes that hold a key. */
const KEY_BOXES: Record<string, string[]> = { ifKey: ['key'] };
/** The game's variables named by these boxes (the rest name the node's own, or either). */
const GLOBAL_BOXES: Record<string, string[]> = { setGlobal: ['name'], addGlobal: ['name'] };
/** An event's setting, by its kind: the value's kind and key (a 'name' setting's key is its event's). */
const EVENT_SETTING: Record<string, { kind: MechanicParamKind; key: string; label?: string }> = {
  object: { kind: 'node', key: 'target', label: 'Node touched' },
  seconds: { kind: 'number', key: 'seconds' },
  key: { kind: 'key', key: 'key' },
  name: { kind: 'text', key: 'name' },
  story: { kind: 'text', key: 'story' },
  path: { kind: 'text', key: 'path' },
  ui: { kind: 'text', key: 'ui' },
  action: { kind: 'text', key: 'action' },
  dir: { kind: 'text', key: 'way' },
  alarm: { kind: 'number', key: 'alarm' },
  fps: { kind: 'number', key: 'fps' },
};
const NAME_KEYS: Record<string, string> = { message: 'message', timerDone: 'timer', stateEnter: 'state', stateStep: 'state', stateExit: 'state', animEnd: 'anim', tileEnter: 'tile' };

/** Where a value is: an event's setting (block null), or a block's box. */
interface Place { ev: number; block: number | null; box: string }
interface Group { found: FoundParam; places: Place[]; ident: string; base: string }

/** An event's title in words, without its icon ("When touching Rock", "When it gets message “hit”"). */
function titleOf(ev: EventDef): string {
  const et = EVENT_MAP[ev.type];
  if (!et) return String(ev.type);
  // (a named setting goes where the label's … is: "When timer “Cooldown” runs out")
  if (et.param?.kind === 'name' && ev.param && et.label.includes('…')) return et.label.replace('…', `“${ev.param}”`);
  return eventTitle(ev).replace(/^\S+\s+/, '');
}
/** A block box's kind of value, and its key (null: not offered). */
function boxKind(a: Action, q: ParamDef, v: unknown): { kind: MechanicParamKind; key: string } | null {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string' && !v.trim()) return null;
  switch (q.kind) {
    case 'object': return typeof v === 'string' ? { kind: 'node', key: q.key === 'object' ? 'node' : q.key } : null;
    case 'sound': return typeof v === 'string' ? { kind: 'sound', key: 'sound' } : null;
    case 'room': return typeof v === 'string' ? { kind: 'room', key: 'room' } : null;
    case 'table': return typeof v === 'string' ? { kind: 'table', key: 'table' } : null;
    case 'color': return typeof v === 'string' ? { kind: 'color', key: q.key } : null;
    case 'expr': return asNumber(v) !== null ? { kind: 'number', key: q.key } : null;
    case 'text': {
      if (typeof v !== 'string') return null;
      if (VAR_BOXES[a.block]?.includes(q.key) || q.key === 'list') return VAR_NAME.test(v) ? { kind: 'var', key: q.key === 'list' ? 'list' : 'variable' } : null;
      if (KEY_BOXES[a.block]?.includes(q.key)) return { kind: 'key', key: 'key' };
      if (q.key === 'emoji') return { kind: 'emoji', key: 'emoji' };
      return { kind: 'text', key: q.key };
    }
    default: return null;
  }
}

/** Every value found, grouped (the same value in several places one group), in the order first met. */
function scan(events: EventDef[]): Group[] {
  const groups: Group[] = [];
  const add = (kind: MechanicParamKind, base: string, label: string, value: string | number | boolean, at: string, place: Place, suggested: boolean) => {
    // the same node, sound, variable, words…; a number in the same kind of box (and written the same way)
    const ident = kind === 'number' ? `number|${base}|${typeof value}|${asNumber(value)}` : `${kind}|${String(value)}`;
    const g = groups.find((x) => x.ident === ident);
    if (g) { g.places.push(place); if (!g.found.at.includes(at)) g.found.at.push(at); g.found.suggested ||= suggested; return; }
    groups.push({ ident, base, places: [place], found: { key: base, label, kind, default: value, at: [at], suggested } });
  };
  (Array.isArray(events) ? events : []).forEach((ev, i) => {
    if (!ev || typeof ev !== 'object') return;
    const title = titleOf(ev);
    // its own setting
    const et = EVENT_MAP[ev.type];
    if (et?.param && typeof ev.param === 'string' && ev.param.trim()) {
      const s = EVENT_SETTING[et.param.kind];
      if (s) {
        // (seconds that aren't one number -- "1-3", a new random wait each time -- are words)
        const notNumber = s.kind === 'number' && asNumber(ev.param) === null;
        const kind: MechanicParamKind = notNumber ? 'text' : s.kind;
        const key = et.param.kind === 'name' ? NAME_KEYS[ev.type] ?? 'name' : s.key;
        const label = s.label ?? labelOf({ key, label: et.param.label });
        const isDefault = sameValue(ev.param, et.param.default) || ev.param === et.param.default;
        const suggested = kind === 'number' ? !isDefault && asNumber(ev.param) !== 0 && asNumber(ev.param) !== 1 : !isDefault || kind === 'node';
        add(kind, key, label, ev.param, `${title} · ${label}`, { ev: i, block: null, box: 'param' }, suggested);
      }
    }
    // its blocks' boxes
    (Array.isArray(ev.actions) ? ev.actions : []).forEach((a, j) => {
      const bd = a && BLOCK_MAP[a.block];
      if (!bd || !a.args || typeof a.args !== 'object') return;
      for (const q of bd.params) {
        const v = a.args[q.key];
        const k = boxKind(a, q, v);
        if (!k) continue;
        const label = q.key === 'object' ? 'Node' : labelOf({ key: q.key, label: q.label });
        const isDefault = q.kind === 'expr' ? sameValue(v, q.default) : v === q.default;
        const suggested = k.kind === 'node' || k.kind === 'sound' || k.kind === 'var' ? true
          : k.kind === 'number' ? !isDefault && asNumber(v) !== 0 && asNumber(v) !== 1
            : !isDefault;
        add(k.kind, k.key, label, v as string | number, `${title} · ${blockSummary(a)} · ${label}`, { ev: i, block: j, box: q.key }, suggested);
      }
    });
  });
  // keys: each used once, never a {name} the events hold already
  const taken = new Set<string>(paramsUsed(events));
  for (const g of groups) { g.found.key = freeKey(g.base, taken); taken.add(g.found.key); }
  return groups;
}

/** A key like `base` that isn't taken (base, base2, base3…). */
function freeKey(base: string, taken: Set<string>): string {
  const clean = String(base ?? '').replace(/[^A-Za-z0-9_]/g, '').replace(/^\d+/, '') || 'value';
  if (!taken.has(clean)) return clean;
  let n = 2;
  while (taken.has(`${clean}${n}`)) n++;
  return `${clean}${n}`;
}

/** 🔎 The values in events that could be a mechanic's parameters (Save as a mechanic offers each). */
export function findParams(events: EventDef[], _obj: ObjectDef, _p: Project): FoundParam[] {
  return scan(events).map((g) => ({ ...g.found, at: g.found.at.slice() }));
}

/** The variables the events use, by name: in the variable boxes, and as code reads them (hp, self.vars.hp). */
function namesUsed(events: EventDef[], candidates: string[]): { any: Set<string>; global: Set<string> } {
  const any = new Set<string>(), global = new Set<string>();
  const texts: string[] = [];
  for (const ev of events) for (const a of Array.isArray(ev?.actions) ? ev.actions : []) {
    const bd = a && BLOCK_MAP[a.block];
    if (!bd || !a.args) continue;
    for (const q of bd.params) {
      const v = a.args[q.key];
      if (typeof v !== 'string') continue;
      if (VAR_BOXES[a.block]?.includes(q.key) || (q.key === 'list' && q.kind === 'text')) { any.add(v); if (GLOBAL_BOXES[a.block]?.includes(q.key)) global.add(v); }
      else if (q.kind === 'code' || q.kind === 'expr') texts.push(v);
    }
  }
  const esc = (s: string) => s.replace(/[$]/g, '\\$');
  for (const name of candidates) {
    if (any.has(name) || !VAR_NAME.test(name)) continue;
    const bare = new RegExp(`(?<![\\w$.])${esc(name)}(?![\\w$])`), dotted = new RegExp(`\\bvars\\.${esc(name)}(?![\\w$])`);
    if (texts.some((t) => bare.test(t) || dotted.test(t))) any.add(name);
  }
  return { any, global };
}

/**
 * A definition from events, with the values chosen (FoundParam, as findParams gave them -- their key, label and
 * default may be changed) put in as {key}s. Each chosen value is found again by where it was (`at`) -- or, failing
 * that, by its kind and value; one that can't be found is left out.
 */
export function mechanicFromEvents(events: EventDef[], obj: ObjectDef, p: Project, head: { id: string; name: string; icon: string; what: string }, chosen: FoundParam[]): MechanicDef {
  const list = (Array.isArray(events) ? events : []).filter((e) => e && typeof e === 'object');
  const groups = scan(list);
  // the events as they are (a use's tag left out: a definition's events belong to no node)
  const out: EventDef[] = list.map((e) => { const c = clone(e); delete c.from; return c; });
  const taken = new Set<string>(paramsUsed(list));
  const claimed = new Set<number>();
  const params: MechanicParam[] = [];
  /** A var's name chosen: its {key} (so the variable made goes by the name given). */
  const varKeys = new Map<string, string>();
  for (const c of Array.isArray(chosen) ? chosen : []) {
    if (!c || typeof c !== 'object') continue;
    const sameAt = (g: Group) => Array.isArray(c.at) && g.found.at.length === c.at.length && g.found.at.every((x, i) => x === c.at[i]);
    let gi = groups.findIndex((g, i) => !claimed.has(i) && g.found.kind === c.kind && sameAt(g));
    if (gi < 0) gi = groups.findIndex((g, i) => !claimed.has(i) && g.found.kind === c.kind && sameValue(g.found.default, c.default) && (typeof g.found.default === typeof c.default));
    if (gi < 0) continue;
    claimed.add(gi);
    const g = groups[gi];
    const key = freeKey(PARAM_KEY.test(String(c.key)) ? c.key : g.found.key, taken);
    taken.add(key);
    for (const pl of g.places) {
      const ev = out[pl.ev];
      if (pl.block === null) ev.param = `{${key}}`;
      else ev.actions[pl.block].args[pl.box] = `{${key}}`;
    }
    const param: MechanicParam = { key, label: typeof c.label === 'string' && c.label.trim() ? c.label.trim() : g.found.label, kind: c.kind, default: g.found.default };
    // (a default changed in the sheet, when it's one this kind takes)
    if (c.default !== undefined && !sameValue(c.default, g.found.default) && takeValue(param, c.default).ok) param.default = c.default;
    params.push(param);
    if (c.kind === 'var' && typeof g.found.default === 'string') varKeys.set(g.found.default, key);
  }
  // the variables they use: the node's own, and the game's (a var chosen is made by the name given)
  const mine = (obj?.vars ?? []).filter((v) => v && typeof v.name === 'string');
  const game = (p?.globals ?? []).filter((v) => v && typeof v.name === 'string');
  const used = namesUsed(list, [...mine.map((v) => v.name), ...game.map((v) => v.name)]);
  const take = (v: VarDef): VarDef => { const c = clone(v); if (varKeys.has(v.name)) c.name = `{${varKeys.get(v.name)}}`; return c; };
  const vars = mine.filter((v) => used.any.has(v.name) && !used.global.has(v.name)).map(take);
  const globals = game.filter((v) => used.global.has(v.name) || (used.any.has(v.name) && !mine.some((x) => x.name === v.name))).map(take);

  const slug = String(head?.id || head?.name || 'mechanic').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'mechanic';
  return {
    id: MECHANIC_ID.test(String(head?.id)) ? head.id : `mine.${slug}`,
    name: String(head?.name ?? '').trim() || 'My mechanic',
    icon: typeof head?.icon === 'string' && head.icon ? head.icon : '🧩',
    version: 1,
    what: typeof head?.what === 'string' ? head.what : '',
    params,
    makes: { events: out, ...(vars.length ? { vars } : {}), ...(globals.length ? { globals } : {}) },
    source: 'mine',
  };
}
