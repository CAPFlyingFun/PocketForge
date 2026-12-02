// gml/functions.ts
// ------------------------------------------------------------
// 🎮 GAMEMAKER'S FUNCTIONS FOR GML SCRIPTS: the ones a pasted GameMaker script calls that the runtime's own `gml` table
// (runtime.ts: instance_destroy, point_direction, choose, keyboard_check…) hasn't -- strings (1-based, as GameMaker
// counts), arrays, ds_lists / ds_maps / ds_grids / ds_stacks / ds_queues, maths in degrees, points and rectangles,
// collisions, alarms, time, variables by name -- and `__with`, which runs a `with (…) { … }` body once for each copy.
//
// The runtime spreads them into its table: `{ ...gmlFunctions(ctx), ...runtimeOwn }` -- its own come LAST and win, and
// none of these has one of its names (the test checks). What they need of the game is `ctx` (GmlFnContext, below), a
// handful of small hooks the runtime fills in.
//
// HOW THE DATA STRUCTURES ARE KEPT: as the things themselves, never as numbers behind ids. A ds_list IS a JavaScript
// array (so it is also a 📋 PocketForge list: the list blocks read it, `array_length` counts it); a ds_map IS a
// JavaScript Map (its keys keep their kind: 1 and "1" are two keys, as in GameMaker); a ds_grid is a DsGrid (its width,
// its height and its cells, column by column); a ds_stack and a ds_queue are arrays too. So nothing is left behind in
// a table when a game ends, and `_destroy` just empties one. A variable holding one is saved as what it holds.
//
// GameMaker's results where they're known: string_copy("Hello", 2, 3) is "ell"; string_pos("z", "abc") is 0; reading
// past a list's end is undefined; a grid starts full of 0; median of an even count is the smaller middle one.
// Pure apart from `ctx`: nothing is done at import.
// ------------------------------------------------------------

/** GameMaker's `all` (every copy) as a GML script is written into JavaScript: a word no node's name in code can be. */
export const GML_ALL = '<all>';

/**
 * GameMaker counts alarms in steps; PocketForge's alarms count seconds. GAME TUNING: GameMaker's default game speed,
 * 60 steps a second (alarm[0] = 30 is half a second).
 */
export const GML_STEPS_PER_SECOND = 60;

/** A ds_grid: its width and height and its cells, column by column (cell x, y is cells[x * h + y]). */
export class DsGrid {
  cells: unknown[];
  constructor(public w: number, public h: number) { this.cells = new Array(w * h).fill(0); }
}

/**
 * What the GML functions need of the running game -- the runtime fills it in (see "Needs from the lead"):
 * the copy whose code is running, the copies of a node, and a few of the game's own doings.
 */
export interface GmlFnContext {
  /** The copy whose code is running now (runtime.ts curSelf), or null. */
  me(): any;
  /** The live copies of a node: its name in code (Rock), its name as words ("Rock"), a list of them (runtime.ts game.all). */
  all(target: unknown): any[];
  /** Every live copy in the room. */
  everyone(): any[];
  /** Whether a value is one copy (runtime.ts GameInstance). */
  isCopy(v: unknown): boolean;
  /** Run `fn` as `copy` (curSelf = copy, curOther = other), putting both back after, and give back what it gave. */
  runAs<T>(copy: any, other: any, fn: () => T): T;
  /** A random number from a to b (b not included). */
  random(a: number, b: number): number;
  /** A random whole number from a to b, both included. */
  irandom(a: number, b: number): number;
  /** A line for the console. */
  log(text: string): void;
  /** Milliseconds since the game started (GameMaker's current_time); left out, since this page started. */
  now?(): number;
  /** 🌐 The game's own variables (runtime.ts game.vars), for variable_global_…; left out, a table of its own. */
  globals?(): Record<string, unknown>;
  /** show_message: a message on the screen (runtime.ts game.message); left out, the console. */
  message?(text: string): void;
  /** audio_play_sound: a sound by its name (runtime.ts game.playSound); left out, the console says it wasn't played. */
  playSound?(name: string, loop: boolean): void;
  /** audio_stop_sound: a sound by its name stopped. */
  stopSound?(name: string): void;
  /** room_goto: to a room by its name (runtime.ts game.gotoRoom). */
  gotoRoom?(name: string): void;
}

/** A copy as these functions read it: its top-left corner and its size (runtime.ts GameInstance), its alarms. */
interface Copy {
  x: number; y: number; w: number; h: number; alive?: boolean; vars?: Record<string, unknown>;
  alarms?: number[]; setAlarm?(n: number, seconds: number): void; cancelAlarm?(n: number): void; alarmLeft?(n: number): number;
}

/** GameMaker's names for a copy's own values and their names on a PocketForge copy (the same as table.ts GML_SELF). */
const SELF_NAMES: Record<string, string> = {
  x: 'x', y: 'y', speed: 'speed', direction: 'direction', hspeed: 'hspeed', vspeed: 'vspeed', gravity: 'gravity',
  image_angle: 'angle', image_alpha: 'alpha', visible: 'visible', image_index: 'imageIndex', image_speed: 'imageSpeed',
  xprevious: 'xprevious', yprevious: 'yprevious',
};

/**
 * Every name gmlFunctions gives (the GML translator, script.ts, knows a call of one is fine; the test checks this list
 * is exactly its keys).
 */
export const GML_FUNCTION_NAMES: readonly string[] = [
  '__with', '__typeof',
  // strings
  'string_length', 'string_upper', 'string_lower', 'string_copy', 'string_pos', 'string_pos_ext', 'string_last_pos',
  'string_last_pos_ext', 'string_replace', 'string_replace_all', 'string_char_at', 'string_ord_at', 'string_repeat',
  'string_digits', 'string_letters', 'string_lettersdigits', 'string_format', 'string_count', 'string_insert',
  'string_delete', 'string_trim', 'string_trim_start', 'string_trim_end', 'string_split', 'string_join',
  'string_join_ext', 'string_starts_with', 'string_ends_with', 'chr',
  // kinds
  'is_string', 'is_real', 'is_numeric', 'is_bool', 'is_array', 'is_struct', 'is_undefined', 'is_method', 'is_callable',
  'is_nan', 'is_infinity', 'bool',
  // arrays
  'array_create', 'array_get', 'array_set', 'array_delete', 'array_insert', 'array_sort', 'array_contains', 'array_pop',
  'array_shift', 'array_first', 'array_last', 'array_reverse', 'array_copy', 'array_resize', 'array_get_index',
  'array_concat', 'array_equals', 'array_foreach', 'array_map', 'array_filter', 'array_reduce', 'array_find_index',
  'array_any', 'array_all',
  // ds_list
  'ds_list_create', 'ds_list_add', 'ds_list_find_value', 'ds_list_find_index', 'ds_list_delete', 'ds_list_size',
  'ds_list_clear', 'ds_list_destroy', 'ds_list_shuffle', 'ds_list_sort', 'ds_list_insert', 'ds_list_replace',
  'ds_list_set', 'ds_list_empty', 'ds_list_copy',
  // ds_map
  'ds_map_create', 'ds_map_add', 'ds_map_set', 'ds_map_replace', 'ds_map_find_value', 'ds_map_exists', 'ds_map_delete',
  'ds_map_size', 'ds_map_clear', 'ds_map_empty', 'ds_map_destroy', 'ds_map_keys_to_array', 'ds_map_values_to_array',
  'ds_map_find_first', 'ds_map_find_next', 'ds_map_find_last', 'ds_map_copy',
  // ds_grid
  'ds_grid_create', 'ds_grid_get', 'ds_grid_set', 'ds_grid_add', 'ds_grid_width', 'ds_grid_height', 'ds_grid_clear',
  'ds_grid_resize', 'ds_grid_set_region', 'ds_grid_get_sum', 'ds_grid_get_max', 'ds_grid_get_min',
  'ds_grid_value_exists', 'ds_grid_destroy',
  // ds_stack, ds_queue, any
  'ds_stack_create', 'ds_stack_push', 'ds_stack_pop', 'ds_stack_top', 'ds_stack_size', 'ds_stack_empty',
  'ds_stack_clear', 'ds_stack_destroy', 'ds_queue_create', 'ds_queue_enqueue', 'ds_queue_dequeue', 'ds_queue_head',
  'ds_queue_tail', 'ds_queue_size', 'ds_queue_empty', 'ds_queue_clear', 'ds_queue_destroy', 'ds_exists',
  // maths
  'irandom', 'random', 'median', 'mean', 'frac', 'sin', 'cos', 'tan', 'arcsin', 'arccos', 'arctan', 'arctan2', 'dtan',
  'darcsin', 'darccos', 'darctan', 'darctan2', 'degtorad', 'radtodeg', 'exp', 'ln', 'log2', 'log10', 'logn',
  'dot_product',
  // points, rectangles, collisions
  'point_in_rectangle', 'point_in_circle', 'point_in_triangle', 'rectangle_in_rectangle', 'rectangle_in_circle',
  'collision_point', 'collision_circle', 'collision_rectangle', 'collision_line', 'instance_position',
  'position_meeting',
  // alarms, time
  'alarm_get', 'alarm_set', 'current_time', 'date_current_datetime', 'get_timer',
  // variables by name, methods
  'variable_instance_get', 'variable_instance_set', 'variable_instance_exists', 'variable_instance_get_names',
  'variable_global_get', 'variable_global_set', 'variable_global_exists', 'variable_struct_get', 'variable_struct_set',
  'variable_struct_exists', 'variable_struct_remove', 'variable_struct_get_names', 'struct_get', 'struct_set',
  'struct_exists', 'struct_remove', 'struct_get_names', 'method', 'script_execute',
  // the screen, sounds, rooms
  'show_message', 'audio_play_sound', 'audio_stop_sound', 'room_goto',
];

// ------------------------------------------------------------
// Small helpers
// ------------------------------------------------------------
/** A value as text (GameMaker's functions take any value where they want a string). */
const txt = (v: unknown) => (typeof v === 'string' ? v : v === undefined ? 'undefined' : String(v));
/** A number as GameMaker reads one (whole where it counts places: floored). */
const int = (v: unknown) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? n : 0; };
const num = (v: unknown) => { const n = Number(v); return Number.isNaN(n) ? 0 : n; };
const RAD = Math.PI / 180;
/** Whether a value is a plain struct (not a list, a map, a grid, a copy, a function). */
function isStruct(v: unknown, ctx?: GmlFnContext): boolean {
  if (!v || typeof v !== 'object' || Array.isArray(v) || v instanceof Map || v instanceof DsGrid || ctx?.isCopy(v)) return false;
  // (a node's name in code says its own name as text; a struct says [object Object])
  try { return Object.prototype.toString.call(v) === '[object Object]' && String(v) === '[object Object]'; } catch { return false; }
}
/** GameMaker's order for sorting: numbers by size, words alphabetically, numbers before words. */
function gmlCompare(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'number') return -1;
  if (typeof b === 'number') return 1;
  const x = txt(a), y = txt(b);
  return x < y ? -1 : x > y ? 1 : 0;
}
/** A list's (or an array's) index from the end when it's under 0 (array_delete(a, -1, 1) takes the last). */
const fromEnd = (a: unknown[], i: number) => (i < 0 ? Math.max(0, a.length + i) : i);

/** A box: its corners, the smaller first. */
const box = (x1: number, y1: number, x2: number, y2: number) => ({ l: Math.min(x1, x2), t: Math.min(y1, y2), r: Math.max(x1, x2), b: Math.max(y1, y2) });
/** A copy's box. */
const boxOf = (c: Copy) => ({ l: c.x, t: c.y, r: c.x + c.w, b: c.y + c.h });
/** How far a point is from a box (0 inside it). */
function distToBox(px: number, py: number, b: { l: number; t: number; r: number; b: number }): number {
  const dx = Math.max(b.l - px, 0, px - b.r), dy = Math.max(b.t - py, 0, py - b.b);
  return Math.hypot(dx, dy);
}
/** Whether a line from (x1, y1) to (x2, y2) crosses a box (Liang–Barsky). */
function lineHitsBox(x1: number, y1: number, x2: number, y2: number, b: { l: number; t: number; r: number; b: number }): boolean {
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dy = y2 - y1;
  const edges: [number, number][] = [[-dx, x1 - b.l], [dx, b.r - x1], [-dy, y1 - b.t], [dy, b.b - y1]];
  for (const [p, q] of edges) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return true;
}

/**
 * The copies a `with (…)` (or a collision) is about: none for noone / undefined, every copy for `all`, the copy itself
 * for a copy, a struct for a struct (with runs on structs too), and for a node (its name, a list) its live copies.
 */
export function withTargets(target: unknown, ctx: GmlFnContext): any[] {
  if (target == null || target === false) return [];
  if (target === GML_ALL) return ctx.everyone();
  if (ctx.isCopy(target)) return [target];
  if (Array.isArray(target)) return target.flatMap((t) => withTargets(t, ctx));
  if (typeof target === 'object' || typeof target === 'string') {
    const copies = ctx.all(target);
    if (copies.length) return copies;
    // (a struct: with runs its body as the struct -- a node's name in code says its own name instead)
    if (isStruct(target, ctx)) return [target];
  }
  return [];
}

/**
 * GameMaker's functions for GML scripts (see the top of this file), to spread into the runtime's `gml` table UNDER its
 * own: `{ ...gmlFunctions(ctx), ...ownGml }`.
 */
export function gmlFunctions(ctx: GmlFnContext): Record<string, (...a: any[]) => any> {
  const me = (): Copy | null => ctx.me() ?? null;
  const globals = (() => { let own: Record<string, unknown> | null = null; return () => ctx.globals?.() ?? (own ??= {}); })();
  const copiesOf = (obj: unknown) => withTargets(obj, ctx) as Copy[];
  /** The first copy of `obj` (not the one running, with notme) that `hit` says yes to, or null (GameMaker's noone). */
  const firstHit = (obj: unknown, notme: unknown, hit: (c: Copy) => boolean): Copy | null => {
    const self = me();
    for (const c of copiesOf(obj)) {
      if (!c || typeof c.x !== 'number' || c.alive === false) continue;
      if (notme && c === self) continue;
      if (hit(c)) return c;
    }
    return null;
  };
  const warned = new Set<string>();
  const once = (msg: string) => { if (!warned.has(msg)) { warned.add(msg); ctx.log(msg); } };
  const listOf = (l: unknown): unknown[] => (Array.isArray(l) ? l : []);
  const mapOf = (m: unknown): Map<unknown, unknown> => (m instanceof Map ? m : new Map());
  const cell = (g: unknown, x: unknown, y: unknown): number => {
    if (!(g instanceof DsGrid)) return -1;
    const cx = int(x), cy = int(y);
    return cx >= 0 && cy >= 0 && cx < g.w && cy < g.h ? cx * g.h + cy : -1;
  };
  /** The cells of a grid's region, its corners in any order (held inside the grid). */
  const region = (g: unknown, x1: unknown, y1: unknown, x2: unknown, y2: unknown): unknown[] => {
    if (!(g instanceof DsGrid)) return [];
    const out: unknown[] = [];
    const ax = Math.max(0, Math.min(int(x1), int(x2))), bx = Math.min(g.w - 1, Math.max(int(x1), int(x2)));
    const ay = Math.max(0, Math.min(int(y1), int(y2))), by = Math.min(g.h - 1, Math.max(int(y1), int(y2)));
    for (let x = ax; x <= bx; x++) for (let y = ay; y <= by; y++) out.push(g.cells[x * g.h + y]);
    return out;
  };
  const copyFor = (c: unknown): Copy | null => (c == null ? me() : (c as Copy));

  return {
    // ---------------- with ----------------
    /**
     * `with (target) { body }`: the body (a function of the copy and the one running the with) once for each copy,
     * as that copy. It answers false to stop (break), undefined to go on, and { v } when the script ends (exit,
     * return v): that's handed back, and the copies after it aren't done.
     */
    __with: (target: unknown, body: (self: any, other: any) => unknown) => {
      const other = ctx.me();
      for (const c of withTargets(target, ctx)) {
        if (c && (c as Copy).alive === false) continue;
        const r = ctx.isCopy(c) ? ctx.runAs(c, other, () => body(c, other)) : body(c, other);
        if (r === false) return undefined;
        if (r && typeof r === 'object') return r;
      }
      return undefined;
    },
    /** GameMaker's typeof(v): "number", "string", "bool", "array", "struct", "method", "undefined", "ref" (a copy, a ds_…). */
    __typeof: (v: unknown) => {
      if (v === undefined) return 'undefined';
      if (v === null) return 'null';
      if (typeof v === 'number') return 'number';
      if (typeof v === 'string') return 'string';
      if (typeof v === 'boolean') return 'bool';
      if (typeof v === 'bigint') return 'int64';
      if (typeof v === 'function') return 'method';
      if (Array.isArray(v)) return 'array';
      if (isStruct(v, ctx)) return 'struct';
      return 'ref';
    },

    // ---------------- strings (1-based, as GameMaker counts) ----------------
    /** How many letters. */
    string_length: (s: unknown) => txt(s).length,
    string_upper: (s: unknown) => txt(s).toUpperCase(),
    string_lower: (s: unknown) => txt(s).toLowerCase(),
    /** `count` letters from letter `index` (1 is the first; under 1 is taken as 1); "" past the end or for 0 letters. */
    string_copy: (s: unknown, index: unknown, count: unknown) => {
      const t = txt(s), i = Math.max(1, int(index)), n = int(count);
      return n > 0 ? t.substr(i - 1, n) : '';
    },
    /** Where `sub` first is in `s` (1 is the first letter), 0 when it isn't (or is ""). Note the order: (sub, s). */
    string_pos: (sub: unknown, s: unknown) => { const u = txt(sub); return u ? txt(s).indexOf(u) + 1 : 0; },
    /** string_pos from just after letter `start`. */
    string_pos_ext: (sub: unknown, s: unknown, start: unknown) => { const u = txt(sub); return u ? txt(s).indexOf(u, Math.max(0, int(start))) + 1 : 0; },
    /** Where `sub` last is in `s`, 0 when it isn't. */
    string_last_pos: (sub: unknown, s: unknown) => { const u = txt(sub); return u ? txt(s).lastIndexOf(u) + 1 : 0; },
    /** string_last_pos looking back from letter `start`. */
    string_last_pos_ext: (sub: unknown, s: unknown, start: unknown) => { const u = txt(sub); return u ? txt(s).lastIndexOf(u, Math.max(0, int(start) - 1)) + 1 : 0; },
    /** `s` with the first `sub` in it made `to` ("" finds nothing). */
    string_replace: (s: unknown, sub: unknown, to: unknown) => { const t = txt(s), u = txt(sub); return u ? t.replace(u, () => txt(to)) : t; },
    /** `s` with every `sub` in it made `to`. */
    string_replace_all: (s: unknown, sub: unknown, to: unknown) => { const t = txt(s), u = txt(sub); return u ? t.split(u).join(txt(to)) : t; },
    /** The letter at `index` (1 is the first), "" outside the string. */
    string_char_at: (s: unknown, index: unknown) => { const t = txt(s), i = int(index); return i >= 1 && i <= t.length ? t[i - 1] : ''; },
    /** The letter at `index`'s code (65 for "A"), -1 outside the string. */
    string_ord_at: (s: unknown, index: unknown) => { const t = txt(s), i = int(index); return i >= 1 && i <= t.length ? t.charCodeAt(i - 1) : -1; },
    /** `s` `count` times over ("" for 0 or less). */
    string_repeat: (s: unknown, count: unknown) => txt(s).repeat(Math.max(0, int(count))),
    /** Only the digits 0-9 of `s`. */
    string_digits: (s: unknown) => txt(s).replace(/[^0-9]/g, ''),
    /** Only the letters a-z, A-Z of `s`. */
    string_letters: (s: unknown) => txt(s).replace(/[^A-Za-z]/g, ''),
    /** Only the letters and digits of `s`. */
    string_lettersdigits: (s: unknown) => txt(s).replace(/[^A-Za-z0-9]/g, ''),
    /**
     * A number as text: `places` before the point (padded with spaces in front) and `decimals` after it, rounded
     * (string_format(3.14159, 5, 2) is "    3.14").
     */
    string_format: (v: unknown, places: unknown, decimals: unknown) => {
      const d = Math.max(0, Math.min(100, int(decimals)));
      const t = num(v).toFixed(d);
      const point = t.indexOf('.');
      const whole = point < 0 ? t : t.slice(0, point);
      return whole.padStart(Math.max(0, int(places)), ' ') + (point < 0 ? '' : t.slice(point));
    },
    /** How many times `sub` is in `s` (not overlapping; 0 for ""). Note the order: (sub, s). */
    string_count: (sub: unknown, s: unknown) => { const u = txt(sub); return u ? txt(s).split(u).length - 1 : 0; },
    /** `s` with `sub` put in at letter `index` (1: in front). Note the order: (sub, s, index). */
    string_insert: (sub: unknown, s: unknown, index: unknown) => { const t = txt(s), i = Math.max(1, Math.min(t.length + 1, int(index))); return t.slice(0, i - 1) + txt(sub) + t.slice(i - 1); },
    /** `s` with `count` letters taken out from letter `index`. */
    string_delete: (s: unknown, index: unknown, count: unknown) => { const t = txt(s), i = int(index), n = int(count); return i < 1 || n <= 0 ? t : t.slice(0, i - 1) + t.slice(i - 1 + n); },
    /** `s` without spaces at either end. */
    string_trim: (s: unknown) => txt(s).trim(),
    string_trim_start: (s: unknown) => txt(s).trimStart(),
    string_trim_end: (s: unknown) => txt(s).trimEnd(),
    /** `s` cut at each `sep` into an array (remove_empty: leave out the empty pieces). */
    string_split: (s: unknown, sep: unknown, removeEmpty?: unknown) => {
      const t = txt(s), u = txt(sep);
      const parts = u ? t.split(u) : [t];
      return removeEmpty ? parts.filter((p) => p !== '') : parts;
    },
    /** The values after `sep`, joined by it: string_join(", ", "a", "b") is "a, b". */
    string_join: (sep: unknown, ...values: unknown[]) => values.map(txt).join(txt(sep)),
    /** An array's values joined by `sep`. */
    string_join_ext: (sep: unknown, values: unknown) => listOf(values).map(txt).join(txt(sep)),
    string_starts_with: (s: unknown, sub: unknown) => txt(s).startsWith(txt(sub)),
    string_ends_with: (s: unknown, sub: unknown) => txt(s).endsWith(txt(sub)),
    /** The letter with this code (chr(65) is "A"). */
    chr: (code: unknown) => String.fromCharCode(int(code)),

    // ---------------- what kind a value is ----------------
    is_string: (v: unknown) => typeof v === 'string',
    /** A number (true and false are not: GameMaker's own kind, bool). */
    is_real: (v: unknown) => typeof v === 'number',
    /** A number of any kind, or true / false. */
    is_numeric: (v: unknown) => typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint',
    is_bool: (v: unknown) => typeof v === 'boolean',
    /** An array (a ds_list is one here). */
    is_array: (v: unknown) => Array.isArray(v),
    /** A struct: { … } or one made with new (not an array, a ds_map, a grid or a copy). */
    is_struct: (v: unknown) => isStruct(v, ctx),
    is_undefined: (v: unknown) => v === undefined,
    is_method: (v: unknown) => typeof v === 'function',
    is_callable: (v: unknown) => typeof v === 'function',
    is_nan: (v: unknown) => typeof v === 'number' && Number.isNaN(v),
    is_infinity: (v: unknown) => v === Infinity || v === -Infinity,
    /** A value as true / false (GameMaker: over 0.5 is true). */
    bool: (v: unknown) => (typeof v === 'number' ? v > 0.5 : !!v),

    // ---------------- arrays (0-based, as GameMaker's are) ----------------
    /** An array of `size` values, each `value` (0 when it's left out). */
    array_create: (size: unknown, value: unknown = 0) => new Array(Math.max(0, int(size))).fill(value),
    array_get: (a: unknown, i: unknown) => listOf(a)[int(i)],
    /** Set a place in an array (it grows, filled with 0, to reach it). */
    array_set: (a: unknown, i: unknown, v: unknown) => {
      if (!Array.isArray(a)) return;
      const k = int(i);
      if (k < 0) return;
      while (a.length < k) a.push(0);
      a[k] = v;
    },
    /** Take `count` values out from place `index` (under 0: from the end). */
    array_delete: (a: unknown, index: unknown, count: unknown) => { if (Array.isArray(a)) a.splice(fromEnd(a, int(index)), Math.max(0, int(count))); },
    /** Put values in at place `index` (past the end: filled with 0 up to it). */
    array_insert: (a: unknown, index: unknown, ...values: unknown[]) => {
      if (!Array.isArray(a)) return;
      const k = fromEnd(a, int(index));
      while (a.length < k) a.push(0);
      a.splice(k, 0, ...values);
    },
    /** Sort an array where it is: true smallest first, false largest first, or by a function (a, b) → a number. */
    array_sort: (a: unknown, how: unknown = true) => {
      if (!Array.isArray(a)) return;
      if (typeof how === 'function') a.sort((x, y) => num(how(x, y)));
      else a.sort(how ? gmlCompare : (x, y) => gmlCompare(y, x));
    },
    /** Whether a value is in an array (from place `offset`, `length` of them). */
    array_contains: (a: unknown, v: unknown, offset: unknown = 0, length?: unknown) => {
      const l = listOf(a), from = Math.max(0, int(offset)), to = length === undefined ? l.length : Math.min(l.length, from + int(length));
      for (let i = from; i < to; i++) if (l[i] === v) return true;
      return false;
    },
    /** Take the last value off (undefined when it's empty). */
    array_pop: (a: unknown) => (Array.isArray(a) ? a.pop() : undefined),
    /** Take the first value off. */
    array_shift: (a: unknown) => (Array.isArray(a) ? a.shift() : undefined),
    array_first: (a: unknown) => listOf(a)[0],
    array_last: (a: unknown) => { const l = listOf(a); return l[l.length - 1]; },
    /** A new array, the other way round. */
    array_reverse: (a: unknown) => listOf(a).slice().reverse(),
    /** Copy `length` values from `src` (from `srcIndex`) into `dest` at `destIndex`. */
    array_copy: (dest: unknown, destIndex: unknown, src: unknown, srcIndex: unknown, length: unknown) => {
      if (!Array.isArray(dest)) return;
      const from = listOf(src).slice(Math.max(0, int(srcIndex)), Math.max(0, int(srcIndex)) + Math.max(0, int(length)));
      const at = Math.max(0, int(destIndex));
      while (dest.length < at) dest.push(0);
      from.forEach((v, k) => { dest[at + k] = v; });
    },
    /** Make an array this long (cut, or filled with 0). */
    array_resize: (a: unknown, size: unknown) => {
      if (!Array.isArray(a)) return;
      const n = Math.max(0, int(size));
      if (a.length > n) a.length = n; else while (a.length < n) a.push(0);
    },
    /** Where a value is in an array, -1 when it isn't. */
    array_get_index: (a: unknown, v: unknown) => listOf(a).indexOf(v),
    /** A new array: these one after another. */
    array_concat: (...arrays: unknown[]) => arrays.flatMap((a) => listOf(a)),
    /** Whether two arrays hold the same values in the same order. */
    array_equals: (a: unknown, b: unknown) => { const x = listOf(a), y = listOf(b); return x.length === y.length && x.every((v, i) => v === y[i]); },
    /** A function (value, index) on each value. */
    array_foreach: (a: unknown, f: unknown) => { if (typeof f === 'function') listOf(a).slice().forEach((v, i) => f(v, i)); },
    /** A new array: each value through a function (value, index). */
    array_map: (a: unknown, f: unknown) => (typeof f === 'function' ? listOf(a).map((v, i) => f(v, i)) : listOf(a).slice()),
    /** A new array: the values a function (value, index) says true to. */
    array_filter: (a: unknown, f: unknown) => (typeof f === 'function' ? listOf(a).filter((v, i) => !!f(v, i)) : listOf(a).slice()),
    /** The values folded into one by a function (sofar, value, index), from `init` (left out: the first value). */
    array_reduce: (a: unknown, f: unknown, ...init: unknown[]) => {
      const l = listOf(a);
      if (typeof f !== 'function') return init[0];
      return init.length ? l.reduce((s, v, i) => f(s, v, i), init[0]) : l.length ? l.reduce((s, v, i) => f(s, v, i)) : undefined;
    },
    /** Where the first value a function says true to is, -1 when there's none. */
    array_find_index: (a: unknown, f: unknown) => (typeof f === 'function' ? listOf(a).findIndex((v, i) => !!f(v, i)) : -1),
    array_any: (a: unknown, f: unknown) => (typeof f === 'function' ? listOf(a).some((v, i) => !!f(v, i)) : false),
    array_all: (a: unknown, f: unknown) => (typeof f === 'function' ? listOf(a).every((v, i) => !!f(v, i)) : true),

    // ---------------- ds_list: an array ----------------
    /** A new list (an array). */
    ds_list_create: () => [] as unknown[],
    /** Add values to a list's end. */
    ds_list_add: (l: unknown, ...values: unknown[]) => { if (Array.isArray(l)) l.push(...values); },
    /** The value at place `i` (0 is the first), undefined past the end. */
    ds_list_find_value: (l: unknown, i: unknown) => { const k = int(i); return k >= 0 ? listOf(l)[k] : undefined; },
    /** Where a value is in a list, -1 when it isn't. */
    ds_list_find_index: (l: unknown, v: unknown) => listOf(l).indexOf(v),
    /** Take place `i` out (nothing outside the list). */
    ds_list_delete: (l: unknown, i: unknown) => { const k = int(i); if (Array.isArray(l) && k >= 0 && k < l.length) l.splice(k, 1); },
    ds_list_size: (l: unknown) => listOf(l).length,
    ds_list_clear: (l: unknown) => { if (Array.isArray(l)) l.length = 0; },
    /** A list destroyed: emptied (what holds it holds an empty list). */
    ds_list_destroy: (l: unknown) => { if (Array.isArray(l)) l.length = 0; },
    /** Mix a list up, where it is. */
    ds_list_shuffle: (l: unknown) => {
      if (!Array.isArray(l)) return;
      for (let i = l.length - 1; i > 0; i--) { const j = Math.max(0, Math.min(i, int(ctx.irandom(0, i)))); [l[i], l[j]] = [l[j], l[i]]; }
    },
    /** Sort a list where it is (true: smallest first). */
    ds_list_sort: (l: unknown, ascending: unknown = true) => { if (Array.isArray(l)) l.sort(ascending ? gmlCompare : (x, y) => gmlCompare(y, x)); },
    /** Put a value in at place `pos` (past the end: at the end). */
    ds_list_insert: (l: unknown, pos: unknown, v: unknown) => { if (Array.isArray(l)) l.splice(Math.max(0, Math.min(l.length, int(pos))), 0, v); },
    /** Replace the value at place `pos` (nothing outside the list). */
    ds_list_replace: (l: unknown, pos: unknown, v: unknown) => { const k = int(pos); if (Array.isArray(l) && k >= 0 && k < l.length) l[k] = v; },
    /** Set the value at place `pos` (the list grows, filled with 0, to reach it). */
    ds_list_set: (l: unknown, pos: unknown, v: unknown) => {
      const k = int(pos);
      if (!Array.isArray(l) || k < 0) return;
      while (l.length < k) l.push(0);
      l[k] = v;
    },
    ds_list_empty: (l: unknown) => listOf(l).length === 0,
    /** Make `dest` a copy of `src`. */
    ds_list_copy: (dest: unknown, src: unknown) => { if (Array.isArray(dest)) { const from = listOf(src).slice(); dest.length = 0; dest.push(...from); } },

    // ---------------- ds_map: a Map ----------------
    /** A new map (a Map). */
    ds_map_create: () => new Map<unknown, unknown>(),
    /** Add a key only if it isn't there yet (as GameMaker does): whether it was added. */
    ds_map_add: (m: unknown, k: unknown, v: unknown) => { if (!(m instanceof Map) || m.has(k)) return false; m.set(k, v); return true; },
    /** Set a key, added or replaced. */
    ds_map_set: (m: unknown, k: unknown, v: unknown) => { if (m instanceof Map) m.set(k, v); },
    /** Replace a key's value (added if it isn't there). */
    ds_map_replace: (m: unknown, k: unknown, v: unknown) => { if (m instanceof Map) m.set(k, v); },
    /** A key's value, undefined when it isn't there. */
    ds_map_find_value: (m: unknown, k: unknown) => mapOf(m).get(k),
    ds_map_exists: (m: unknown, k: unknown) => mapOf(m).has(k),
    ds_map_delete: (m: unknown, k: unknown) => { if (m instanceof Map) m.delete(k); },
    ds_map_size: (m: unknown) => mapOf(m).size,
    ds_map_clear: (m: unknown) => { if (m instanceof Map) m.clear(); },
    ds_map_empty: (m: unknown) => mapOf(m).size === 0,
    /** A map destroyed: emptied. */
    ds_map_destroy: (m: unknown) => { if (m instanceof Map) m.clear(); },
    /** Its keys as an array (added to `into` when one's given). */
    ds_map_keys_to_array: (m: unknown, into?: unknown) => { const out = Array.isArray(into) ? into : []; out.push(...mapOf(m).keys()); return out; },
    /** Its values as an array (added to `into` when one's given). */
    ds_map_values_to_array: (m: unknown, into?: unknown) => { const out = Array.isArray(into) ? into : []; out.push(...mapOf(m).values()); return out; },
    /** Its first key (undefined when it's empty). */
    ds_map_find_first: (m: unknown) => mapOf(m).keys().next().value,
    /** The key after `k` (undefined after the last). */
    ds_map_find_next: (m: unknown, k: unknown) => { const keys = [...mapOf(m).keys()]; const i = keys.indexOf(k); return i < 0 ? undefined : keys[i + 1]; },
    ds_map_find_last: (m: unknown) => { const keys = [...mapOf(m).keys()]; return keys[keys.length - 1]; },
    /** Make `dest` a copy of `src`. */
    ds_map_copy: (dest: unknown, src: unknown) => { if (dest instanceof Map) { const from = [...mapOf(src)]; dest.clear(); for (const [k, v] of from) dest.set(k, v); } },

    // ---------------- ds_grid: a DsGrid ----------------
    /** A new grid, `w` by `h`, every cell 0. */
    ds_grid_create: (w: unknown, h: unknown) => new DsGrid(Math.max(0, int(w)), Math.max(0, int(h))),
    /** Cell x, y (0, 0 is the top left), undefined outside the grid. */
    ds_grid_get: (g: unknown, x: unknown, y: unknown) => { const i = cell(g, x, y); return i < 0 ? undefined : (g as DsGrid).cells[i]; },
    /** Set cell x, y (nothing outside the grid). */
    ds_grid_set: (g: unknown, x: unknown, y: unknown, v: unknown) => { const i = cell(g, x, y); if (i >= 0) (g as DsGrid).cells[i] = v; },
    /** Add to cell x, y. */
    ds_grid_add: (g: unknown, x: unknown, y: unknown, v: unknown) => { const i = cell(g, x, y); if (i >= 0) { const c = (g as DsGrid).cells; c[i] = (c[i] as any) + (v as any); } },
    ds_grid_width: (g: unknown) => (g instanceof DsGrid ? g.w : 0),
    ds_grid_height: (g: unknown) => (g instanceof DsGrid ? g.h : 0),
    /** Every cell set to `v`. */
    ds_grid_clear: (g: unknown, v: unknown) => { if (g instanceof DsGrid) g.cells.fill(v); },
    /** A new size (cells kept where they were; new ones 0). */
    ds_grid_resize: (g: unknown, w: unknown, h: unknown) => {
      if (!(g instanceof DsGrid)) return;
      const nw = Math.max(0, int(w)), nh = Math.max(0, int(h));
      const cells = new Array(nw * nh).fill(0);
      for (let x = 0; x < Math.min(nw, g.w); x++) for (let y = 0; y < Math.min(nh, g.h); y++) cells[x * nh + y] = g.cells[x * g.h + y];
      g.w = nw; g.h = nh; g.cells = cells;
    },
    /** Every cell of a region set to `v`. */
    ds_grid_set_region: (g: unknown, x1: unknown, y1: unknown, x2: unknown, y2: unknown, v: unknown) => {
      if (!(g instanceof DsGrid)) return;
      for (let x = Math.max(0, Math.min(int(x1), int(x2))); x <= Math.min(g.w - 1, Math.max(int(x1), int(x2))); x++)
        for (let y = Math.max(0, Math.min(int(y1), int(y2))); y <= Math.min(g.h - 1, Math.max(int(y1), int(y2))); y++) g.cells[x * g.h + y] = v;
    },
    /** A region's cells added up. */
    ds_grid_get_sum: (g: unknown, x1: unknown, y1: unknown, x2: unknown, y2: unknown) => region(g, x1, y1, x2, y2).reduce((s: number, v) => s + num(v), 0),
    /** A region's biggest cell (0 for none). */
    ds_grid_get_max: (g: unknown, x1: unknown, y1: unknown, x2: unknown, y2: unknown) => { const r = region(g, x1, y1, x2, y2).map(num); return r.length ? Math.max(...r) : 0; },
    /** A region's smallest cell (0 for none). */
    ds_grid_get_min: (g: unknown, x1: unknown, y1: unknown, x2: unknown, y2: unknown) => { const r = region(g, x1, y1, x2, y2).map(num); return r.length ? Math.min(...r) : 0; },
    /** Whether a region has a cell that is `v`. */
    ds_grid_value_exists: (g: unknown, x1: unknown, y1: unknown, x2: unknown, y2: unknown, v: unknown) => region(g, x1, y1, x2, y2).includes(v),
    /** A grid destroyed: no cells left. */
    ds_grid_destroy: (g: unknown) => { if (g instanceof DsGrid) { g.w = 0; g.h = 0; g.cells = []; } },

    // ---------------- ds_stack, ds_queue: arrays ----------------
    ds_stack_create: () => [] as unknown[],
    ds_stack_push: (s: unknown, ...values: unknown[]) => { if (Array.isArray(s)) s.push(...values); },
    /** Take the top value off (undefined when it's empty). */
    ds_stack_pop: (s: unknown) => (Array.isArray(s) ? s.pop() : undefined),
    ds_stack_top: (s: unknown) => { const l = listOf(s); return l[l.length - 1]; },
    ds_stack_size: (s: unknown) => listOf(s).length,
    ds_stack_empty: (s: unknown) => listOf(s).length === 0,
    ds_stack_clear: (s: unknown) => { if (Array.isArray(s)) s.length = 0; },
    ds_stack_destroy: (s: unknown) => { if (Array.isArray(s)) s.length = 0; },
    ds_queue_create: () => [] as unknown[],
    ds_queue_enqueue: (q: unknown, ...values: unknown[]) => { if (Array.isArray(q)) q.push(...values); },
    /** Take the value at the front off (undefined when it's empty). */
    ds_queue_dequeue: (q: unknown) => (Array.isArray(q) ? q.shift() : undefined),
    ds_queue_head: (q: unknown) => listOf(q)[0],
    ds_queue_tail: (q: unknown) => { const l = listOf(q); return l[l.length - 1]; },
    ds_queue_size: (q: unknown) => listOf(q).length,
    ds_queue_empty: (q: unknown) => listOf(q).length === 0,
    ds_queue_clear: (q: unknown) => { if (Array.isArray(q)) q.length = 0; },
    ds_queue_destroy: (q: unknown) => { if (Array.isArray(q)) q.length = 0; },
    /**
     * Whether a value is a data structure of a kind (ds_type_list / ds_type_stack / ds_type_queue: an array,
     * ds_type_map: a Map, ds_type_grid: a grid -- the GML translator writes ds_type_list as "list").
     */
    ds_exists: (v: unknown, kind: unknown) => {
      const k = txt(kind);
      if (k === 'map') return v instanceof Map;
      if (k === 'grid') return v instanceof DsGrid;
      if (k === 'list' || k === 'stack' || k === 'queue') return Array.isArray(v);
      return v instanceof Map || v instanceof DsGrid || Array.isArray(v);
    },

    // ---------------- maths ----------------
    /**
     * A random whole number from 0 to n (both included); with two, from a to b -- PocketForge's own irandom(a, b),
     * handed on exactly as it's given (this one is found before the event's own helper, so it has to be the same).
     */
    irandom: (a: unknown, b?: unknown) => (b === undefined ? ctx.irandom(0, int(a)) : ctx.irandom(a as number, b as number)),
    /** A random number from 0 to n (n not included); with two, from a to b (PocketForge's own random(a, b), as given). */
    random: (a: unknown, b?: unknown) => (b === undefined ? ctx.random(0, num(a)) : ctx.random(a as number, b as number)),
    /** The middle value (of an even count, the smaller of the two in the middle, as GameMaker does); 0 for none. */
    median: (...vals: unknown[]) => { if (!vals.length) return 0; const s = vals.map(num).sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]; },
    /** The average (0 for none). */
    mean: (...vals: unknown[]) => (vals.length ? vals.reduce((s: number, v) => s + num(v), 0) / vals.length : 0),
    /** What's after the point (frac(3.75) is 0.75, frac(-3.75) is -0.75). */
    frac: (v: unknown) => { const n = num(v); return n - Math.trunc(n); },
    sin: (r: unknown) => Math.sin(num(r)),
    cos: (r: unknown) => Math.cos(num(r)),
    tan: (r: unknown) => Math.tan(num(r)),
    arcsin: (v: unknown) => Math.asin(num(v)),
    arccos: (v: unknown) => Math.acos(num(v)),
    arctan: (v: unknown) => Math.atan(num(v)),
    /** arctan2(y, x), in radians. */
    arctan2: (y: unknown, x: unknown) => Math.atan2(num(y), num(x)),
    /** tan of degrees. */
    dtan: (d: unknown) => Math.tan(num(d) * RAD),
    /** arcsin in degrees. */
    darcsin: (v: unknown) => Math.asin(num(v)) / RAD,
    darccos: (v: unknown) => Math.acos(num(v)) / RAD,
    darctan: (v: unknown) => Math.atan(num(v)) / RAD,
    /** darctan2(y, x), in degrees. */
    darctan2: (y: unknown, x: unknown) => Math.atan2(num(y), num(x)) / RAD,
    degtorad: (d: unknown) => num(d) * RAD,
    radtodeg: (r: unknown) => num(r) / RAD,
    exp: (v: unknown) => Math.exp(num(v)),
    /** The natural log. */
    ln: (v: unknown) => Math.log(num(v)),
    log2: (v: unknown) => Math.log2(num(v)),
    log10: (v: unknown) => Math.log10(num(v)),
    /** The log of `v` to base `n`. */
    logn: (n: unknown, v: unknown) => Math.log(num(v)) / Math.log(num(n)),
    dot_product: (x1: unknown, y1: unknown, x2: unknown, y2: unknown) => num(x1) * num(x2) + num(y1) * num(y2),

    // ---------------- points, rectangles, collisions ----------------
    /** Whether a point is in a rectangle (its edges count). */
    point_in_rectangle: (px: unknown, py: unknown, x1: unknown, y1: unknown, x2: unknown, y2: unknown) => {
      const b = box(num(x1), num(y1), num(x2), num(y2)), x = num(px), y = num(py);
      return x >= b.l && x <= b.r && y >= b.t && y <= b.b;
    },
    /** Whether a point is in a circle (its edge counts). */
    point_in_circle: (px: unknown, py: unknown, cx: unknown, cy: unknown, r: unknown) => Math.hypot(num(px) - num(cx), num(py) - num(cy)) <= num(r),
    /** Whether a point is in a triangle. */
    point_in_triangle: (px: unknown, py: unknown, x1: unknown, y1: unknown, x2: unknown, y2: unknown, x3: unknown, y3: unknown) => {
      const [p, q, a, b, c, d, e, f] = [px, py, x1, y1, x2, y2, x3, y3].map(num);
      const s1 = (c - a) * (q - b) - (d - b) * (p - a), s2 = (e - c) * (q - d) - (f - d) * (p - c), s3 = (a - e) * (q - f) - (b - f) * (p - e);
      return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
    },
    /** 0: the first rectangle doesn't touch the second; 1: it's wholly inside it; 2: they overlap. */
    rectangle_in_rectangle: (sx1: unknown, sy1: unknown, sx2: unknown, sy2: unknown, dx1: unknown, dy1: unknown, dx2: unknown, dy2: unknown) => {
      const s = box(num(sx1), num(sy1), num(sx2), num(sy2)), d = box(num(dx1), num(dy1), num(dx2), num(dy2));
      if (s.r < d.l || s.l > d.r || s.b < d.t || s.t > d.b) return 0;
      return s.l >= d.l && s.r <= d.r && s.t >= d.t && s.b <= d.b ? 1 : 2;
    },
    /** 0: the rectangle doesn't touch the circle; 1: it's wholly inside it; 2: they overlap. */
    rectangle_in_circle: (sx1: unknown, sy1: unknown, sx2: unknown, sy2: unknown, cx: unknown, cy: unknown, r: unknown) => {
      const s = box(num(sx1), num(sy1), num(sx2), num(sy2)), x = num(cx), y = num(cy), rad = num(r);
      if (distToBox(x, y, s) > rad) return 0;
      const far = Math.max(Math.hypot(s.l - x, s.t - y), Math.hypot(s.r - x, s.t - y), Math.hypot(s.l - x, s.b - y), Math.hypot(s.r - x, s.b - y));
      return far <= rad ? 1 : 2;
    },
    /** The first copy of `obj` whose box a point is in (notme: not the one running), or noone. `prec` isn't used: boxes. */
    collision_point: (x: unknown, y: unknown, obj: unknown, _prec?: unknown, notme?: unknown) =>
      firstHit(obj, notme, (c) => num(x) >= c.x && num(x) < c.x + c.w && num(y) >= c.y && num(y) < c.y + c.h),
    /** The first copy of `obj` whose box a circle touches, or noone. */
    collision_circle: (x: unknown, y: unknown, r: unknown, obj: unknown, _prec?: unknown, notme?: unknown) =>
      firstHit(obj, notme, (c) => distToBox(num(x), num(y), boxOf(c)) <= num(r)),
    /** The first copy of `obj` whose box a rectangle touches, or noone. */
    collision_rectangle: (x1: unknown, y1: unknown, x2: unknown, y2: unknown, obj: unknown, _prec?: unknown, notme?: unknown) => {
      const b = box(num(x1), num(y1), num(x2), num(y2));
      return firstHit(obj, notme, (c) => c.x <= b.r && c.x + c.w >= b.l && c.y <= b.b && c.y + c.h >= b.t);
    },
    /** The first copy of `obj` whose box a line crosses, or noone. */
    collision_line: (x1: unknown, y1: unknown, x2: unknown, y2: unknown, obj: unknown, _prec?: unknown, notme?: unknown) =>
      firstHit(obj, notme, (c) => lineHitsBox(num(x1), num(y1), num(x2), num(y2), boxOf(c))),
    /** The first copy of `obj` at a point (the one running counts too), or noone. */
    instance_position: (x: unknown, y: unknown, obj: unknown) =>
      firstHit(obj, false, (c) => num(x) >= c.x && num(x) < c.x + c.w && num(y) >= c.y && num(y) < c.y + c.h),
    /** Whether a copy of `obj` is at a point. */
    position_meeting: (x: unknown, y: unknown, obj: unknown) =>
      !!firstHit(obj, false, (c) => num(x) >= c.x && num(x) < c.x + c.w && num(y) >= c.y && num(y) < c.y + c.h),

    // ---------------- alarms (in steps, 60 a second), time ----------------
    /**
     * Set alarm n to ring in `steps` steps (60 a second); 0 or less switches it off, as GameMaker does. A third value
     * (not GameMaker's) sets another copy's (the GML translator writes other.alarm[0] = 30 so).
     */
    alarm_set: (n: unknown, steps: unknown, copy?: unknown) => {
      const c = copyFor(copy);
      if (!c) return;
      const s = num(steps);
      if (s > 0) { if (c.setAlarm) c.setAlarm(int(n), s / GML_STEPS_PER_SECOND); else if (c.alarms) c.alarms[int(n)] = s / GML_STEPS_PER_SECOND; }
      else if (c.cancelAlarm) c.cancelAlarm(int(n)); else if (c.alarms) c.alarms[int(n)] = -1;
    },
    /** The steps left on alarm n (-1: off). A second value: another copy's. */
    alarm_get: (n: unknown, copy?: unknown) => {
      const c = copyFor(copy);
      if (!c) return -1;
      const left = c.alarmLeft ? c.alarmLeft(int(n)) : c.alarms?.[int(n)] ?? -1;
      return left < 0 ? -1 : Math.round(left * GML_STEPS_PER_SECOND);
    },
    /** Milliseconds since the game started (the GML translator writes GameMaker's current_time as current_time()). */
    current_time: () => (ctx.now ? ctx.now() : typeof performance !== 'undefined' ? performance.now() : Date.now()),
    /** Now, as milliseconds (since 1970: JavaScript's, not GameMaker's days). */
    date_current_datetime: () => Date.now(),
    /** Microseconds since the game started. */
    get_timer: () => Math.round((ctx.now ? ctx.now() : typeof performance !== 'undefined' ? performance.now() : Date.now()) * 1000),

    // ---------------- variables by name, methods ----------------
    /** A copy's variable by name (x, y, image_angle… are its own values). */
    variable_instance_get: (inst: unknown, name: unknown) => {
      const c = inst as any, n = txt(name);
      if (!c || typeof c !== 'object') return undefined;
      return n in SELF_NAMES ? c[SELF_NAMES[n]] : c.vars ? c.vars[n] : c[n];
    },
    variable_instance_set: (inst: unknown, name: unknown, v: unknown) => {
      const c = inst as any, n = txt(name);
      if (!c || typeof c !== 'object') return;
      if (n in SELF_NAMES) c[SELF_NAMES[n]] = v; else if (c.vars) c.vars[n] = v; else c[n] = v;
    },
    variable_instance_exists: (inst: unknown, name: unknown) => {
      const c = inst as any, n = txt(name);
      return !!c && typeof c === 'object' && (n in SELF_NAMES || (c.vars ? n in c.vars : n in c));
    },
    /** A copy's variables' names. */
    variable_instance_get_names: (inst: unknown) => { const c = inst as any; return c && typeof c === 'object' ? Object.keys(c.vars ?? c) : []; },
    /** 🌐 A game variable by name. */
    variable_global_get: (name: unknown) => globals()[txt(name)],
    variable_global_set: (name: unknown, v: unknown) => { globals()[txt(name)] = v; },
    variable_global_exists: (name: unknown) => txt(name) in globals(),
    variable_struct_get: (s: unknown, name: unknown) => (s && typeof s === 'object' ? (s as any)[txt(name)] : undefined),
    variable_struct_set: (s: unknown, name: unknown, v: unknown) => { if (s && typeof s === 'object') (s as any)[txt(name)] = v; },
    variable_struct_exists: (s: unknown, name: unknown) => !!s && typeof s === 'object' && Object.prototype.hasOwnProperty.call(s, txt(name)),
    variable_struct_remove: (s: unknown, name: unknown) => { if (s && typeof s === 'object') delete (s as any)[txt(name)]; },
    variable_struct_get_names: (s: unknown) => (s && typeof s === 'object' ? Object.keys(s) : []),
    struct_get: (s: unknown, name: unknown) => (s && typeof s === 'object' ? (s as any)[txt(name)] : undefined),
    struct_set: (s: unknown, name: unknown, v: unknown) => { if (s && typeof s === 'object') (s as any)[txt(name)] = v; },
    struct_exists: (s: unknown, name: unknown) => !!s && typeof s === 'object' && Object.prototype.hasOwnProperty.call(s, txt(name)),
    struct_remove: (s: unknown, name: unknown) => { if (s && typeof s === 'object') delete (s as any)[txt(name)]; },
    struct_get_names: (s: unknown) => (s && typeof s === 'object' ? Object.keys(s) : []),
    /** A function bound to a struct (inside it, self is the struct); undefined for the struct: as it is. */
    method: (obj: unknown, f: unknown) => (typeof f === 'function' ? (obj && typeof obj === 'object' ? f.bind(obj) : f) : undefined),
    /** Call a function with these values. */
    script_execute: (f: unknown, ...args: unknown[]) => (typeof f === 'function' ? f(...args) : undefined),

    // ---------------- the screen, sounds, rooms ----------------
    /** A message on the screen (GameMaker's pops up and waits; this one doesn't wait). */
    show_message: (text: unknown) => { if (ctx.message) ctx.message(txt(text)); else ctx.log(txt(text)); },
    /** Play a sound by its name (its priority isn't used); `loop` plays it again and again. */
    audio_play_sound: (snd: unknown, _priority?: unknown, loop?: unknown) => {
      const name = txt(snd);
      if (ctx.playSound) ctx.playSound(name, !!loop); else once(`audio_play_sound: the game can't play sounds from a script here (${name})`);
    },
    audio_stop_sound: (snd: unknown) => { if (ctx.stopSound) ctx.stopSound(txt(snd)); },
    /** Go to a room by its name. */
    room_goto: (rm: unknown) => {
      const name = txt(rm);
      if (ctx.gotoRoom) ctx.gotoRoom(name); else once(`room_goto: the game can't change rooms from a script here (${name})`);
    },
  };
}
