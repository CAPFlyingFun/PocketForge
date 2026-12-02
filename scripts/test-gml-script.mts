// scripts/test-gml-script.mts
// ------------------------------------------------------------
// 🎮 Tests for GML scripts made into the runtime's JavaScript (src/gml/script.ts) and GameMaker's functions for them
// (src/gml/functions.ts), without a browser:
//   npx tsx scripts/test-gml-script.mts
//
//  1. CONSTRUCTS: every construct translated and RUN -- compiled with new Function inside the very scope chain the
//     runtime gives a block's code (with (game.names) with (game.vars) with (self.vars)), with stand-ins for the game:
//     copies, a __with made by gmlFunctions, the runtime's own GML functions -- and what it did checked.
//  2. LINES: line n of the JavaScript is line n of the script; a runtime error's line is the script's.
//  3. SCRIPTS: GameMaker-tutorial-style scripts (a player's step, a spawner, an inventory with ds_list, a dialogue with
//     ds_map, a grid with ds_grid, a state machine, items as constructors) run end to end.
//  4. PROBLEMS: what isn't understood is said with its line and why; the rest still runs; the script stops there.
//  5. NEVER THROWS: 300 random statements (and garbage) -- the translator never throws, its JavaScript always compiles.
//  6. FUNCTIONS: every function in functions.ts with ordinary and edge values (GameMaker's own results where known),
//     none of them the runtime's own.
//  7. THE REAL RUNTIME: runtime.ts's own Game (its page stubbed) with the wiring the lead adds -- with sets the copy,
//     other and puts them back; a spawner on alarms; a ds_list inventory; obj_ names matched to the game's nodes.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { gmlScriptToJs, type GmlScriptResult } from '../src/gml/script.ts';
import { DsGrid, GML_ALL, GML_FUNCTION_NAMES, gmlFunctions, type GmlFnContext } from '../src/gml/functions.ts';
import { RUNTIME_FUNCS } from '../src/gml/table.ts';
import type { Project } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
const counts: Record<string, number> = {};
function test(group: string, name: string, fn: () => void) {
  counts[group] = (counts[group] ?? 0) + 1;
  try { fn(); passed++; } catch (err) { failures.push(`✖ [${group}] ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ') ?? err}`); }
}

// ============================================================
// The sandbox: a game's stand-in, as runtime.ts gives a block's code its names
// ============================================================
/** A seeded random (so a script's random numbers are the same each run). */
function rng(seed = 7) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

class Copy {
  vars: Record<string, any> = {};
  alive = true;
  speed = 0; direction = 0; hspeed = 0; vspeed = 0; gravity = 0; angle = 0; alpha = 1; visible = true;
  imageIndex = 0; imageSpeed = 1; xprevious = 0; yprevious = 0;
  alarms: number[] = new Array(10).fill(-1);
  constructor(public name: string, public x = 0, public y = 0, public w = 32, public h = 32, public tag = name + '1') {}
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  setAlarm(n: number, s: number) { this.alarms[n] = Math.max(0, s); }
  cancelAlarm(n: number) { this.alarms[n] = -1; }
  alarmLeft(n: number) { return this.alarms[n]; }
  destroy() { this.alive = false; }
}
/** A node in code (runtime.ts nodeRef): says its name as text, reads its first copy's, sets every copy's. */
function nodeRef(sb: Sandbox, name: string): any {
  return new Proxy({}, {
    get(_t, k) {
      if (k === Symbol.toPrimitive || k === 'toString' || k === 'valueOf') return () => name;
      if (k === '__node') return name;
      if (typeof k === 'symbol') return undefined;
      const first = sb.copies.find((c) => c.alive && c.name === name);
      return first ? (k in first ? (first as any)[k] : first.vars[k]) : undefined;
    },
    set(_t, k, v) { for (const c of sb.copies.filter((c) => c.alive && c.name === name)) { if (typeof k === 'string' && k in c) (c as any)[k] = v; else c.vars[k as string] = v; } return true; },
  });
}

interface Sandbox {
  copies: Copy[];
  game: any;
  ctx: GmlFnContext;
  logs: string[];
  keys: Set<string>;
  add(name: string, x?: number, y?: number, vars?: Record<string, any>): Copy;
  /** Run JavaScript as a copy's code (as runtime.ts compiles an event: its names round it). */
  run(js: string, self: Copy, other?: Copy | null): unknown;
  /** Translate a GML script and run it as a copy's code (its problems must be none unless `allow`). */
  gml(code: string, self: Copy, other?: Copy | null, allow?: boolean): GmlScriptResult;
}

const NODES = ['Player', 'Enemy', 'Bullet', 'Coin', 'Spawner'];
function sandbox(seed = 7): Sandbox {
  const random = rng(seed);
  const copies: Copy[] = [];
  const logs: string[] = [];
  const keys = new Set<string>();
  const game: any = { vars: {} as Record<string, any>, score: 0, lives: 3, health: 100, dt: 1 / 60, width: 640, height: 480, pointer: { x: 10, y: 20 }, room: 'Room 1', fps: 60, curSelf: null, curOther: null };
  game.random = (a: number, b: number) => a + random() * (b - a);
  game.irandom = (a: number, b: number) => a + Math.floor(random() * (b - a + 1));
  const sb = { copies, game, logs, keys } as Sandbox;
  const allOf = (t: unknown): Copy[] => {
    if (t === GML_ALL) return copies.filter((c) => c.alive);
    if (t instanceof Copy) return t.alive ? [t] : [];
    if (Array.isArray(t)) return t.flatMap(allOf);
    const n = typeof t === 'string' ? t : t && typeof t === 'object' ? (t as any).__node : undefined;
    return typeof n === 'string' ? copies.filter((c) => c.alive && c.name === n) : [];
  };
  const ctx: GmlFnContext = {
    me: () => game.curSelf,
    all: allOf,
    everyone: () => copies.filter((c) => c.alive),
    isCopy: (v) => v instanceof Copy,
    runAs: (copy, other, fn) => { const s = game.curSelf, o = game.curOther; game.curSelf = copy; game.curOther = other; try { return fn(); } finally { game.curSelf = s; game.curOther = o; } },
    random: game.random, irandom: game.irandom,
    log: (t) => logs.push(t),
    now: () => 1234,
    globals: () => game.vars,
    message: (t) => logs.push('message: ' + t),
  };
  sb.ctx = ctx;
  sb.add = (name, x = 0, y = 0, vars = {}) => { const c = new Copy(name, x, y); c.tag = name + (copies.filter((k) => k.name === name).length + 1); Object.assign(c.vars, vars); copies.push(c); return c; };
  // (the runtime's own gml table, as much of it as these scripts use -- runtime.ts `gml`)
  const own: Record<string, (...a: any[]) => any> = {
    instance_destroy: (t?: any) => { const x = t ?? game.curSelf; for (const c of allOf(x)) c.destroy(); },
    instance_exists: (t: any) => allOf(t).length > 0,
    instance_number: (t: any) => allOf(t).length,
    instance_create_layer: (x: number, y: number, _l: unknown, t: any) => sb.add(typeof t === 'string' ? t : t.__node, x, y),
    place_meeting: (x: number, y: number, t: any) => { const m = game.curSelf as Copy; return allOf(t).some((c) => c !== m && x < c.x + c.w && x + m.w > c.x && y < c.y + c.h && y + m.h > c.y); },
    instance_nearest: (x: number, y: number, t: any) => { let best: Copy | null = null, bd = Infinity; for (const c of allOf(t)) { const d = Math.hypot(c.x - x, c.y - y); if (d < bd) { bd = d; best = c; } } return best; },
    point_distance: (x1: number, y1: number, x2: number, y2: number) => Math.hypot(x2 - x1, y2 - y1),
    point_direction: (x1: number, y1: number, x2: number, y2: number) => (((Math.atan2(-(y2 - y1), x2 - x1) * 180) / Math.PI) + 360) % 360,
    lengthdir_x: (l: number, d: number) => Math.cos((d * Math.PI) / 180) * l,
    lengthdir_y: (l: number, d: number) => -Math.sin((d * Math.PI) / 180) * l,
    random_range: (a: number, b: number) => game.random(a, b),
    irandom_range: (a: number, b: number) => game.irandom(a, b),
    choose: (...a: unknown[]) => a[Math.floor(random() * a.length)],
    clamp: (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)),
    lerp: (a: number, b: number, t: number) => a + (b - a) * t,
    abs: Math.abs, sign: Math.sign, round: Math.round, floor: Math.floor, ceil: Math.ceil, sqrt: Math.sqrt, min: Math.min, max: Math.max, power: Math.pow,
    sqr: (v: number) => v * v,
    keyboard_check: (k: unknown) => keys.has(String(k)),
    ord: (c: unknown) => String(c),
    string: (v: unknown) => String(v),
    real: (v: unknown) => Number(v),
    show_debug_message: (...m: unknown[]) => logs.push(m.map(String).join(' ')),
    array_length: (a: unknown[]) => (Array.isArray(a) ? a.length : 0),
    array_push: (a: unknown[], ...v: unknown[]) => { if (Array.isArray(a)) a.push(...v); },
  };
  const table: Record<string, any> = { ...gmlFunctions(ctx), ...own };
  game.names = new Proxy({}, {
    has: (_t, k) => typeof k === 'string' && (k === 'global' || k in table || NODES.includes(k)),
    get: (_t, k) => (k === 'global' ? game.vars : typeof k === 'string' && NODES.includes(k) ? nodeRef(sb, k) : table[k as string]),
    set: () => true,
  });
  sb.run = (js, self, other = null) => {
    // (runtime.ts learnNames: a variable's name typed after a dot reads and sets that variable of a copy)
    for (const m of js.matchAll(/\.\s*([A-Za-z_$][\w$]*)/g)) {
      const n = m[1];
      if (n in Copy.prototype || ['x', 'y', 'w', 'h', 'vars', 'alive', 'name', 'tag', 'alarms', 'speed', 'direction', 'hspeed', 'vspeed', 'gravity', 'angle', 'alpha', 'visible', 'imageIndex', 'imageSpeed', 'xprevious', 'yprevious'].includes(n)) continue;
      Object.defineProperty(Copy.prototype, n, { get(this: Copy) { return this.vars[n]; }, set(this: Copy, v: unknown) { this.vars[n] = v; }, configurable: true });
    }
    const body = `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nwith (game.names) with (game.vars) with (self.vars) {\n${js}\n}`;
    const fn = new Function('self', 'game', 'other', body) as (s: Copy, g: unknown, o: unknown) => unknown;
    return ctx.runAs(self, other, () => fn(self, game, other));
  };
  sb.gml = (code, self, other = null, allow = false) => {
    const r = gmlScriptToJs(code, { project: PROJECT });
    if (!allow) assert.deepEqual(r.problems, [], `problems in:\n${code}\n→\n${r.js}`);
    sb.run(r.js, self, other);
    return r;
  };
  return sb;
}

/** A project for GameMaker's names: obj_enemy → Enemy, snd_hit → "hit", rm_level2 → "Level 2". */
const sprite = { shape: 'rect' as const, color: '#fff', w: 32, h: 32 };
const PROJECT = {
  format: 'pocketforge', version: 1, name: `gml script test ${Math.random()}`,
  settings: { width: 640, height: 480, background: '#000000', silentSound: false },
  objects: NODES.map((n) => ({ id: 'o-' + n.toLowerCase(), name: n, sprite, events: [] })),
  rooms: [{ id: 'r1', name: 'Room 1', scene: [] }, { id: 'r2', name: 'Level 2', scene: [] }],
  assets: [{ id: 'a-hit', name: 'hit', mime: 'audio/wav', dataUrl: 'data:audio/wav;base64,' }],
  globals: [{ name: 'level', value: 1 }],
} as unknown as Project;

/** Run a script on a fresh Player (its variables given) and hand back the Player and the sandbox. */
function runOn(code: string, vars: Record<string, any> = {}, allow = false) {
  const sb = sandbox();
  const me = sb.add('Player', 100, 50, vars);
  const r = sb.gml(code, me, null, allow);
  return { sb, me, r, v: me.vars };
}
const js = (code: string) => gmlScriptToJs(code).js;

// ============================================================
// 1. CONSTRUCTS
// ============================================================
test('constructs', 'var, several on one line: names of the script’s own, not the copy’s', () => {
  const { v } = runOn('var a = 2, b = 3, c; c = a * b; result = c; none = is_undefined(c) ? 1 : 0');
  assert.equal(v.result, 6);
  assert.ok(!('a' in v) && !('c' in v), 'a var is not a variable of the copy');
});
test('constructs', 'var is the whole script’s (GameMaker’s scope), from inside an if', () => assert.equal(runOn('if (true) { var t = 5; }\nresult = t').v.result, 5));
test('constructs', 'var never touches a copy’s variable of the same name', () => {
  const { v } = runOn('var t = 9; result = t', { t: 1 });
  assert.deepEqual([v.t, v.result], [1, 9]);
});
test('constructs', 'var with the name of a function of the game’s (min) is the var', () => assert.equal(runOn('var min = 3; result = min + max(1, 2)').v.result, 5));
test('constructs', 'var with no value is undefined; var named like JavaScript’s words', () => {
  assert.equal(runOn('var q; result = is_undefined(q)').v.result, true);
  assert.equal(runOn('var class = "mage", new_ = 2; result = class + string(new_)').v.result, 'mage2');
});
test('constructs', 'globalvar: the game’s, by its bare name, from then on', () => {
  const sb = sandbox();
  const me = sb.add('Player');
  sb.gml('globalvar coins; coins = 5; coins += 2', me);
  assert.equal(sb.game.vars.coins, 7);
  assert.ok(!('coins' in me.vars));
  // (another script: the game's coins by name)
  sb.gml('got = coins; coins = 1', me);
  assert.deepEqual([me.vars.got, sb.game.vars.coins], [7, 1]);
});
test('constructs', 'global.: the game’s variables', () => {
  const { sb, v } = runOn('global.level = 2; global.level += 1; result = global.level');
  assert.deepEqual([sb.game.vars.level, v.result], [3, 3]);
});
test('constructs', 'a bare name the game has (and the copy hasn’t) is the game’s, as PocketForge’s own code has it', () => {
  const sb = sandbox();
  const me = sb.add('Player');
  sb.game.vars.level = 4;
  sb.gml('level += 1; mine = 1', me);
  assert.deepEqual([sb.game.vars.level, me.vars.mine, 'level' in me.vars], [5, 1, false]);
});
test('constructs', 'repeat (n): n times; a fraction rounded down; nested', () => {
  assert.equal(runOn('count = 0; repeat (5) count += 1').v.count, 5);
  assert.equal(runOn('count = 0; repeat (2.7) { count++ }').v.count, 2);
  assert.equal(runOn('count = 0; repeat (3) repeat (4) count += 1').v.count, 12);
  assert.equal(runOn('count = 0; repeat (0) count += 1; repeat (-2) count += 1').v.count, 0);
});
test('constructs', 'repeat counts once: n changed inside doesn’t change how many', () => assert.equal(runOn('n = 3; c = 0; repeat (n) { n += 1; c += 1 }').v.c, 3));
test('constructs', 'while', () => assert.equal(runOn('i = 0; while (i < 5) i += 1').v.i, 5));
test('constructs', 'do … until: at least once, until the test is true', () => {
  assert.equal(runOn('n = 0; do { n += 2 } until (n >= 7)').v.n, 8);
  assert.equal(runOn('k = 0; do { k += 1 } until (true)').v.k, 1);
  assert.equal(runOn('k = 0; do { k += 1 } while (k < 3)').v.k, 3);
});
test('constructs', 'for: var i, i = 0, ++ and +=, empty parts', () => {
  assert.equal(runOn('total = 0; for (var i = 1; i <= 4; i++) total += i').v.total, 10);
  assert.equal(runOn('total = 0; for (i = 0; i < 3; i += 1) { total += 2 }').v.total, 6);
  assert.equal(runOn('k = 0; for (;;) { k++; if (k == 3) break; }').v.k, 3);
});
test('constructs', 'switch: cases falling through, break, default, words and numbers', () => {
  const run = (state: string | number) => runOn(`switch (st) {\n case "idle": a += 1;\n case "walk": a += 10; break;\n case 3: a += 100; break;\n default: a += 1000;\n}`, { st: state, a: 0 }).v.a;
  assert.deepEqual([run('idle'), run('walk'), run(3), run('jump')], [11, 10, 100, 1000]);
});
test('constructs', 'break and continue in loops', () => assert.equal(runOn('s = 0; for (var i = 0; i < 10; i++) { if (i == 2) continue; if (i == 5) break; s += i }').v.s, 0 + 1 + 3 + 4));
test('constructs', 'continue inside a switch inside a loop goes on with the loop', () => assert.equal(runOn('s = 0; for (var i = 0; i < 4; i++) { switch (i) { case 1: continue; default: s += 10 } s += 1 }').v.s, 33));
test('constructs', 'exit ends the script (return)', () => {
  const { v } = runOn('result = 1; exit; result = 2');
  assert.equal(v.result, 1);
  assert.equal(runOn('result = 1; if (result == 1) exit\nresult = 2').v.result, 1);
});
test('constructs', 'return: from a function, and ending the script', () => {
  assert.equal(runOn('function sq(v) { return v * v }\nresult = sq(4)').v.result, 16);
  assert.equal(runOn('a = 1; return; a = 2').v.a, 1);
});
test('constructs', 'begin / end as braces, and then', () => {
  assert.equal(runOn('if (true) begin result = 3; other_ = 4 end').v.result, 3);
  assert.equal(runOn('if 1 > 0 then result = 4').v.result, 4);
  assert.equal(runOn('if (false) begin r = 1 end else begin r = 2 end').v.r, 2);
});
test('constructs', 'and or xor not mod div <>', () => {
  const { v } = runOn('a = true and false; b = true or false; c = true xor true; d = true xor false; e = not false; f = 7 mod 3; g = 7 div 2; h = -7 div 2; i = 3 <> 4; j = 3 <> 3');
  assert.deepEqual([v.a, v.b, v.c, v.d, v.e, v.f, v.g, v.h, v.i, v.j], [false, true, false, true, true, 1, 3, -3, true, false]);
});
test('constructs', '&& || ^^ ! % and GML’s other signs', () => {
  const { v } = runOn('a = 1 && 0; b = 0 || 2; c = 1 ^^ 0; d = !0; e = 10 % 4; f = 5 & 3; g = 5 | 3; h = 5 ^ 3; k = 1 << 3; l = ~0; m = undefined ?? 9');
  assert.deepEqual([v.a, v.b, v.c, v.d, v.e, v.f, v.g, v.h, v.k, v.l, v.m], [0, 2, true, true, 2, 1, 7, 6, 8, -1, 9]);
});
test('constructs', '= as "is equal" in if, while, until and in a value', () => {
  assert.equal(runOn('a = 3; if (a = 3) result = "yes"').v.result, 'yes');
  assert.equal(runOn('k = 0; n = 0; while (k = 0) { k = 1; n++ }').v.n, 1);
  assert.equal(runOn('j = 0; do { j++ } until (j = 3)').v.j, 3);
  assert.equal(runOn('a = 2; b = a = 2').v.b, true);
  assert.equal(runOn('a = 2; c = (a = 5) ? "five" : "not"').v.c, 'not');
});
test('constructs', '++ and -- (before and after; their value)', () => {
  const { v } = runOn('n = 5; n++; ++n; n--; a = 1; b = a++; c = ++a; d = a--');
  assert.deepEqual([v.n, v.b, v.c, v.d, v.a], [6, 1, 3, 3, 2]);
});
test('constructs', '#macro put in where used (before or after, one in another, a Config: one)', () => {
  const { v } = runOn('hp = MAX_HP;\n#macro MAX_HP (BASE * 2)\n#macro BASE 50\n#macro Release:DEBUG false\nd = DEBUG');
  assert.deepEqual([v.hp, v.d], [100, false]);
  assert.equal(runOn('#macro TWO 1+1\nr = TWO*2').v.r, 3, 'put in as typed, as GameMaker does');
});
test('constructs', '#region / #endregion are dropped', () => assert.equal(runOn('#region movement\nx2 = 1\n#endregion\n#region\ny2 = 2\n#endregion').v.y2, 2));
test('constructs', '$FF and 0xFF and GML’s other numbers', () => {
  const { v } = runOn('a = $FF; b = 0xFF; c = $ff00; d = 0b101; e = 1_000; f = .5; g = 010');
  assert.deepEqual([v.a, v.b, v.c, v.d, v.e, v.f, v.g], [255, 255, 65280, 5, 1000, 0.5, 10]);
});
test('constructs', '@"…" verbatim strings (backslashes kept, lines too)', () => {
  const { v } = runOn('p = @"C:\\new\\data"; q = @"two\nlines"; r = "a\\nb"');
  assert.deepEqual([v.p, v.q, v.r], ['C:\\new\\data', 'two\nlines', 'a\nb']);
});
test('constructs', '$"… {x} …" template strings', () => {
  const { v } = runOn('hp = 3; name = "Bo"; s = $"{name} has {hp} of {hp * 2}"; t = $"a \\{b\\} {string_upper(name) + name}"; u = $"{hp}"');
  assert.deepEqual([v.s, v.t, v.u], ['Bo has 3 of 6', 'a {b} BOBo', '3']);
});
test('constructs', 'a[i, j] is a[i][j]: set (its row made) and read', () => {
  const { v } = runOn('grid[2, 3] = "x"; grid[2, 4] = "y"; result = grid[2, 3] + grid[2, 4]; rows = array_length(grid)');
  assert.deepEqual([v.result, v.rows], ['xy', 3]);
});
test('constructs', 'an array set before it’s made is made (GameMaker’s way): a copy’s, a var’s, a struct’s, a[i][j]', () => {
  const { v } = runOn('inv[0] = "sword"; inv[1] = "shield"; n = array_length(inv); var loc; loc[2] = 7; m = array_length(loc); s = {}; s.list[0] = 1; k = array_length(s.list); deep[1][2] = 5; dd = deep[1][2]');
  assert.deepEqual([v.inv, v.n, v.m, v.k, v.dd], [['sword', 'shield'], 2, 3, 1, 5]);
});
test('constructs', 'arrays: [ ] literals, +=, ++, @ accessor', () => {
  const { v } = runOn('a = [1, 2, 3,]; a[0] += 10; a[1]++; a[@ 2] = 30; b = a[@ 0]');
  assert.deepEqual([v.a, v.b], [[11, 3, 30], 11]);
});
test('constructs', 'list[| i]: read, set, +=, ++, as a value', () => {
  const { v } = runOn('l = ds_list_create(); ds_list_add(l, 5, 6); l[| 0] = 9; l[| 1] += 4; l[| 1]++; l[| 3] = "far"; a = l[| 0]; b = l[| 9]; c = l[| 1]--; d = l[| 1]');
  assert.deepEqual([v.l, v.a, v.b, v.c, v.d], [[9, 10, 0, 'far'], 9, undefined, 11, 10]);
});
test('constructs', 'map[? k]: read, set, +=, a missing key', () => {
  const { v } = runOn('m = ds_map_create(); m[? "gold"] = 5; m[? "gold"] += 3; m[? 1] = "one"; a = m[? "gold"]; b = m[? "none"]; c = m[? 1]; d = ds_map_size(m)');
  assert.deepEqual([v.a, v.b, v.c, v.d], [8, undefined, 'one', 2]);
});
test('constructs', 'grid[# x, y]: read, set, +=, outside it', () => {
  const { v } = runOn('g = ds_grid_create(3, 2); g[# 1, 1] = 4; g[# 1, 1] *= 5; g[# 9, 9] = 1; a = g[# 1, 1]; b = g[# 0, 0]; c = g[# 5, 0]');
  assert.deepEqual([v.a, v.b, v.c], [20, 0, undefined]);
});
test('constructs', 's[$ "k"]: a struct’s value by its name', () => {
  const { v } = runOn('s = { hp: 1 }; s[$ "hp"] += 2; k = "mp"; s[$ k] = 7; a = s[$ "hp"]; b = s[$"mp"]');
  assert.deepEqual([v.a, v.b], [3, 7]);
});
test('constructs', 'an accessor’s values worked out once (a call in its place is called once)', () => {
  const { v } = runOn('n = 0; function idx() { n += 1; return 0; }\nl = ds_list_create(); ds_list_add(l, 1); l[| idx()] += 5; a = l[| 0]');
  assert.deepEqual([v.n, v.a], [1, 6]);
});
test('constructs', 'self, other, noone, all, global', () => {
  const sb = sandbox();
  const me = sb.add('Player', 5, 6, { hp: 3 });
  const you = sb.add('Enemy', 50, 60, { hp: 10 });
  sb.gml('other.hp -= 1; self.hp += 1; t = noone; a = (t == noone); b = (other != noone); c = other.x; d = self.x; e = instance_number(all); f = id == self; g = other.id == other', me, you);
  assert.deepEqual([you.vars.hp, me.vars.hp, me.vars.a, me.vars.b, me.vars.c, me.vars.d, me.vars.e, me.vars.f, me.vars.g], [9, 4, true, true, 50, 5, 2, true, true]);
});
test('constructs', 'a copy’s own values: x, y, image_angle (its angle), image_alpha, speed, direction…', () => {
  const sb = sandbox();
  const me = sb.add('Player', 10, 20);
  sb.gml('x += 5; y = x * 2; image_angle = 45; image_alpha = 0.5; speed = 3; direction = 90; hspeed = -1; visible = false; image_speed = 0; s = image_angle + image_alpha', me);
  assert.deepEqual([me.x, me.y, me.angle, me.alpha, me.speed, me.direction, me.hspeed, me.visible, me.imageSpeed, me.vars.s], [15, 30, 45, 0.5, 3, 90, -1, false, 0, 45.5]);
});
test('constructs', 'other.image_angle is other’s angle; object_index its node', () => {
  const sb = sandbox();
  const me = sb.add('Player'); const you = sb.add('Enemy'); you.angle = 30;
  sb.gml('other.image_angle += 10; a = other.image_angle; n = object_index; m = other.object_index', me, you);
  assert.deepEqual([you.angle, me.vars.a, me.vars.n, me.vars.m], [40, 40, 'Player', 'Enemy']);
});
test('constructs', 'score, lives, health are the game’s; room_width, mouse_x, pi, current_time, delta_time', () => {
  const { sb, v } = runOn('score += 10; lives -= 1; health = 50; a = room_width; b = mouse_x; c = pi; d = current_time; e = delta_time; f = room_speed');
  assert.deepEqual([sb.game.score, sb.game.lives, sb.game.health, v.a, v.b, v.c, v.d, Math.round(v.e), v.f], [10, 2, 50, 640, 10, Math.PI, 1234, 16667, 60]);
});
test('constructs', 'vk_ keys are the runtime’s names for them', () => {
  const sb = sandbox();
  const me = sb.add('Player');
  sb.keys.add('Left'); sb.keys.add('Home');
  sb.gml('a = keyboard_check(vk_left); b = keyboard_check(vk_right); c = keyboard_check(vk_home); d = vk_return', me);
  assert.deepEqual([me.vars.a, me.vars.b, me.vars.c, me.vars.d], [true, false, true, 'Enter']);
});
test('constructs', 'with (node): its body once for each copy, as that copy; other is the one running it; put back after', () => {
  const sb = sandbox();
  const me = sb.add('Player', 7, 8, { hp: 100 });
  const es = [sb.add('Enemy', 0, 0, { hp: 50 }), sb.add('Enemy', 10, 0, { hp: 20 }), sb.add('Enemy', 20, 0, { hp: 5 })];
  sb.gml('with (Enemy) {\n  hp -= 10;\n  x = other.x;\n  tagged = true;\n}\nafter = hp', me);
  assert.deepEqual(es.map((e) => [e.vars.hp, e.x, e.vars.tagged]), [[40, 7, true], [10, 7, true], [-5, 7, true]]);
  assert.deepEqual([me.vars.hp, me.vars.after, 'tagged' in me.vars], [100, 100, false]);
  assert.equal(sb.game.curSelf, null, 'put back');
});
test('constructs', 'with: instance_destroy() destroys each copy, a var of the script is read inside', () => {
  const sb = sandbox();
  const me = sb.add('Player');
  const es = [sb.add('Enemy', 0, 0, { hp: 3 }), sb.add('Enemy', 0, 0, { hp: 30 })];
  sb.gml('var dmg = 7;\nwith (Enemy) { hp -= dmg; if (hp <= 0) instance_destroy(); }', me);
  assert.deepEqual(es.map((e) => [e.alive, e.vars.hp]), [[false, -4], [true, 23]]);
});
test('constructs', 'with (other), with (all), with (noone), with (a copy made), with (a struct)', () => {
  const sb = sandbox();
  const me = sb.add('Player', 1, 2);
  const you = sb.add('Enemy');
  sb.gml('with (other) hit = true\nwith (all) seen = 1\nwith (noone) never = 1\nwith (instance_create_layer(30, 40, "Instances", Bullet)) { speed = 5; direction = other.x }\ns = { a: 1 }; with (s) { a += 1 }\nr = s.a', me, you);
  const b = sb.copies.find((c) => c.name === 'Bullet')!;
  assert.deepEqual([you.vars.hit, me.vars.seen, you.vars.seen, 'never' in me.vars, b.speed, b.direction, b.x, me.vars.r], [true, 1, 1, false, 5, 1, 30, 2]);
});
test('constructs', 'with: break stops it, continue goes on to the next copy', () => {
  const sb = sandbox();
  const me = sb.add('Player');
  const es = [1, 2, 3, 4].map((n) => sb.add('Enemy', 0, 0, { n }));
  sb.gml('with (Enemy) { if (n == 2) continue; if (n == 4) break; done = true }', me);
  assert.deepEqual(es.map((e) => !!e.vars.done), [true, false, true, false]);
});
test('constructs', 'with: exit ends the whole script; return inside a function’s with returns its value', () => {
  const sb = sandbox();
  const me = sb.add('Player');
  sb.add('Enemy', 0, 0, { hp: 0 }); sb.add('Enemy', 0, 0, { hp: 5 });
  sb.gml('reached = 0\nwith (Enemy) { reached += 1; if (hp > 0) exit; }\nafter = 1', me);
  assert.equal('after' in me.vars, false);
  sb.gml('function first_alive() { with (Enemy) { if (hp > 0) return hp; } return -1; }\nr = first_alive()', me);
  assert.equal(me.vars.r, 5);
  sb.gml('function inner() { with (Enemy) { with (Player) { return 42; } } return -1; }\nq = inner()', me);
  assert.equal(me.vars.q, 42, 'a return from a with in a with');
});
test('constructs', 'with in a with: other is the copy round it', () => {
  const sb = sandbox();
  const me = sb.add('Player', 1);
  const e = sb.add('Enemy', 2);
  sb.add('Coin', 3);
  sb.gml('with (Enemy) { with (Coin) { picked_by = other.x; } }', me);
  assert.equal(sb.copies[2].vars.picked_by, e.x);
});
test('constructs', 'function name(a, b) {…}: a method of the copy (its other scripts call it), default values, recursion', () => {
  const sb = sandbox();
  const me = sb.add('Player', 0, 0, { hp: 10 });
  sb.gml('function hurt(n, times = 1) {\n  hp -= n * times;\n  return hp;\n}\nfunction fact(k) { return k <= 1 ? 1 : k * fact(k - 1) }', me);
  assert.equal(typeof me.vars.hurt, 'function');
  sb.gml('left = hurt(2); left2 = hurt(1, 3); f = fact(5)', me);
  assert.deepEqual([me.vars.hp, me.vars.left, me.vars.left2, me.vars.f], [5, 8, 5, 120]);
});
test('constructs', 'functions: argument0…, argument[i], argument_count; a function as a value; static', () => {
  const { v } = runOn('function add() { var s = 0; for (var i = 0; i < argument_count; i++) s += argument[i]; return s + argument0 * 0; }\na = add(1, 2, 3)\nf = function(n) { return n + 1 }\nb = f(4)\nfunction counter() { static calls = 0; calls += 1; return calls; }\ncounter(); counter(); c = counter()');
  assert.deepEqual([v.a, v.b, v.c], [6, 5, 3]);
});
test('constructs', 'functions: { functions: "global" } puts them in the game’s variables', () => {
  const sb = sandbox();
  const me = sb.add('Player');
  sb.run(gmlScriptToJs('function twice(n) { return n * 2 }', { functions: 'global' }).js, me);
  assert.equal(typeof sb.game.vars.twice, 'function');
  sb.gml('r = twice(21)', sb.add('Enemy'));
  assert.equal(sb.copies[1].vars.r, 42);
});
test('constructs', 'constructors and new: own names are this.’s; static methods; a parent', () => {
  const { v } = runOn([
    'function Vec(_x, _y) constructor {',
    '  x = _x; y = _y;',
    '  static add = function(o) { return new Vec(x + o.x, y + o.y); }',
    '  function len() { return sqrt(x * x + y * y); }',
    '}',
    'function Item(_name) constructor { name = _name; uses = 0; static use = function() { uses += 1; return uses; } }',
    'function Potion(_heal) : Item("potion") constructor { heal = _heal; }',
    'var v = new Vec(1, 2).add(new Vec(2, 2));',
    'sum = v.x + v.y; l = new Vec(3, 4).len()',
    'p = new Potion(5); p.use(); u = p.use(); pn = p.name; ph = p.heal',
    'st = is_struct(p); px = x',
  ].join('\n'));
  assert.deepEqual([v.sum, v.l, v.u, v.pn, v.ph, v.st, v.px], [7, 5, 2, 'potion', 5, true, 100]);
});
test('constructs', 'struct literals left as they are; their methods see their own names', () => {
  const { v } = runOn('s = { hp: 3, "max hp": 5, 7: "seven", tag, greet: function() { return "hp " + string(hp) } }\na = s.hp + s[$ "max hp"]; b = s.greet(); c = s[$ "7"]; d = s.tag', { tag: 'T' });
  assert.deepEqual([v.a, v.b, v.c, v.d], [8, 'hp 3', 'seven', 'T']);
});
test('constructs', 'struct literal across lines, nested structs and arrays', () => {
  const { v } = runOn('data = {\n  name: "Bo",\n  stats: { str: 3, dex: [1, 2] },\n};\nr = data.stats.dex[1] + data.stats.str');
  assert.equal(v.r, 5);
});
test('constructs', 'enum: its names are numbers', () => {
  const { v } = runOn('enum Dir { up, down = 5, left, right = 1 << 4 }\na = Dir.up; b = Dir.down; c = Dir.left; d = Dir.right\nswitch (state) { case Dir.left: s = "L"; break; default: s = "?" }', { state: 6 });
  assert.deepEqual([v.a, v.b, v.c, v.d, v.s], [0, 5, 6, 16, 'L']);
});
test('constructs', 'try / catch / finally, throw', () => {
  const { v } = runOn('try { throw "boom"; got = 0 } catch (e) { got = e } finally { done = true }\ntry { x2 = 1 } finally { f = 2 }');
  assert.deepEqual([v.got, v.done, v.f], ['boom', true, 2]);
});
test('constructs', 'delete makes it undefined', () => assert.equal(runOn('s = { a: 1 }; delete s; r = is_undefined(s)').v.r, true));
test('constructs', 'GML’s maths and strings as GameMaker has them', () => {
  const { v } = runOn('a = string_copy("Hello", 2, 3); b = string_pos("l", "Hello"); c = darctan2(1, 1); d = sin(pi / 2); e = irandom(0); f = median(4, 1, 3, 2)');
  assert.deepEqual([v.a, v.b, v.c, v.d, v.e, v.f], ['ell', 3, 45, 1, 0, 2]);
});
test('constructs', 'typeof() is GameMaker’s', () => {
  const { v } = runOn('a = typeof(1); b = typeof("s"); c = typeof([1]); d = typeof({}); e = typeof(undefined); f = typeof(true); g = typeof(function() {})');
  assert.deepEqual([v.a, v.b, v.c, v.d, v.e, v.f, v.g], ['number', 'string', 'array', 'struct', 'undefined', 'bool', 'method']);
});
test('constructs', 'alarm[n]: set, read, changed by a sum, another copy’s (in steps, 60 a second)', () => {
  const sb = sandbox();
  const me = sb.add('Player'); const you = sb.add('Enemy');
  sb.gml('alarm[0] = 30; alarm[1] = 60; alarm[1] -= 15; t = alarm[0]; alarm[2] = 0; other.alarm[3] = 120; o = other.alarm[3]', me, you);
  assert.deepEqual([me.alarms[0], me.alarms[1], me.vars.t, me.alarms[2], you.alarms[3], me.vars.o], [0.5, 0.75, 30, -1, 2, 120]);
});
test('constructs', 'obj_ / snd_ / rm_ names are the game’s nodes, sounds and rooms (a project given)', () => {
  const r = gmlScriptToJs('n = instance_number(obj_enemy); audio_play_sound(snd_hit, 1, false); room_goto(rm_level2); with (o_coin) x = 0', { project: PROJECT });
  assert.ok(r.js.includes('instance_number(Enemy)') && r.js.includes('audio_play_sound("hit"') && r.js.includes('room_goto("Level 2")') && r.js.includes('__with(Coin,'), r.js);
  assert.deepEqual(r.problems, []);
  const bad = gmlScriptToJs('n = instance_number(obj_ghost)\naudio_play_sound(snd_nope, 1, false)', { project: PROJECT });
  assert.deepEqual(bad.problems.map((p) => [p.line, p.stops, /no node/.test(p.why) || /no sound/.test(p.why)]), [[1, false, true], [2, false, true]]);
});
test('constructs', 'instance_create (GameMaker 8’s) is instance_create_layer', () => {
  const sb = sandbox(); const me = sb.add('Player');
  sb.gml('b = instance_create(5, 6, obj_bullet)', me);
  assert.deepEqual([sb.copies[1].name, sb.copies[1].x, me.vars.b], ['Bullet', 5, sb.copies[1]]);
});
test('constructs', 'show_message and show_debug_message reach the game', () => {
  const { sb } = runOn('show_message("hi"); show_debug_message("dbg", 2)');
  assert.deepEqual(sb.logs, ['message: hi', 'dbg 2']);
});
test('constructs', 'a phone’s “curly quotes” and — read as GML’s', () => {
  const { v } = runOn('s = “hello”; n = 5; n—; m = n ≠ 4');
  assert.deepEqual([v.s, v.n, v.m], ['hello', 4, false]);
});
test('constructs', 'semicolons left out, statements on their own lines', () => {
  const { v } = runOn('a = 1\nb = a + 1\nc = b\n+ 1\nd = (a\n+ b)');
  assert.deepEqual([v.a, v.b, v.c, v.d], [1, 2, 3, 3]);
});
test('constructs', 'the script is a block of its own: two GML blocks in one event don’t clash', () => {
  const sb = sandbox(); const me = sb.add('Player');
  const a = js('var i = 1; first = i'), b = js('var i = 2; second = i');
  sb.run(`${a}\n${b}`, me);
  assert.deepEqual([me.vars.first, me.vars.second], [1, 2]);
});
test('constructs', 'event_inherited() does nothing here, and says why', () => {
  const r = runOn('event_inherited();\na = 1', {}, true);
  assert.equal(r.v.a, 1);
  assert.deepEqual(r.r.problems.map((p) => [p.line, p.stops]), [[1, false]]);
});

// ============================================================
// 2. LINES
// ============================================================
const LINE_SCRIPTS = [
  'a = 1\nb = 2\nc = 3',
  'with (Enemy) {\n  hp -= 1;\n  if (hp < 0) {\n    instance_destroy();\n  }\n}\ndone = 1',
  'function f(x) {\n  var y = x * 2;\n  return y;\n}\n\n\nr = f(2)',
  'switch (s) {\n  case 1:\n    a = 1;\n    break;\n  default:\n    a = 2;\n}',
  'repeat (3) {\n  n++;\n}\ndo {\n  m++;\n} until (m > 3)',
  '#macro A 1\n#region x\nq = A\n#endregion\nw = $"{q}"\np = @"one\ntwo\nthree"\nz = 1',
  's = {\n  a: 1,\n  b: function() {\n    return a;\n  }\n}',
  'x = 1 /* a comment\nover lines */ y = 2\n// last',
  'if (a = b) then\nbegin\n  c = 1\nend\nelse\n  c = 2',
];
LINE_SCRIPTS.forEach((code, k) => {
  test('lines', `the JavaScript has the script’s lines: ${k + 1}`, () => {
    const r = gmlScriptToJs(code);
    assert.equal(r.js.split('\n').length, code.split('\n').length, r.js);
    new Function('self', 'game', 'other', r.js);
  });
});
test('lines', 'each statement on its own line', () => {
  const out = js('a = 1\n\nwith (Enemy) {\n  hp -= 1\n}\nb = 2').split('\n');
  assert.ok(out[0].includes('.a = 1') && out[2].includes('__with(Enemy') && out[3].includes('-= 1') && out[5].includes('.b = 2'), out.join('\n'));
});
test('lines', 'a runtime error’s line is the script’s line', () => {
  const code = 'a = 1\nb = 2\n\nc = undefined_thing.field\nd = 4';
  const r = gmlScriptToJs(code);
  // (new Function puts two lines of its own above the body)
  const fn = new Function('self', 'game', 'other', r.js);
  let line = -1;
  try { fn({ vars: {} }, { vars: {} }, null); } catch (err) { const m = /<anonymous>:(\d+):/.exec((err as Error).stack ?? ''); line = m ? Number(m[1]) - 2 : -2; }
  assert.equal(line, 4);
});
test('lines', 'a line that can’t be translated stops the script there, saying its line', () => {
  const sb = sandbox(); const me = sb.add('Player');
  const r = gmlScriptToJs('a = 1\nb = = 2\nc = 3');
  assert.deepEqual(r.problems.map((p) => [p.line, p.text, p.stops]), [[2, 'b = = 2', true]]);
  assert.throws(() => sb.run(r.js, me), /GML line 2/);
  assert.deepEqual([me.vars.a, 'c' in me.vars], [1, false]);
});

// ============================================================
// 3. SCRIPTS (in the style of GameMaker tutorials)
// ============================================================
const PLAYER_STEP = `/// @description Player: top-down movement
var _left = keyboard_check(vk_left) || keyboard_check(ord("A"));
var _right = keyboard_check(vk_right) || keyboard_check(ord("D"));
var _up = keyboard_check(vk_up);
var _down = keyboard_check(vk_down);
var _h = _right - _left;
var _v = _down - _up;

if (_h != 0 || _v != 0) {
    var _dir = point_direction(0, 0, _h, _v);
    hsp = lengthdir_x(walk_speed, _dir);
    vsp = lengthdir_y(walk_speed, _dir);
} else {
    hsp = 0;
    vsp = 0;
}

// don't walk into walls
if (place_meeting(x + hsp, y, obj_enemy)) hsp = 0;
x += hsp;
y += vsp;
x = clamp(x, 0, room_width - 32);
state = (hsp == 0 and vsp == 0) ? "idle" : "walk";
image_angle = _dir ?? image_angle;`;
test('scripts', 'a player’s step: keys, point_direction, lengthdir, place_meeting, clamp', () => {
  const sb = sandbox();
  const me = sb.add('Player', 100, 100, { walk_speed: 4 });
  sb.add('Enemy', 300, 100);
  sb.keys.add('Right');
  const r = sb.gml(PLAYER_STEP, me);
  assert.equal(r.js.split('\n').length, PLAYER_STEP.split('\n').length);
  assert.deepEqual([me.x, Math.round(me.y * 1e6) / 1e6, me.vars.state], [104, 0 + 100, 'walk']);
  sb.keys.clear(); sb.keys.add('D'); sb.keys.add('Down');
  sb.gml(PLAYER_STEP, me);
  assert.ok(Math.abs(me.x - (104 + 4 * Math.SQRT1_2)) < 1e-9 && Math.abs(me.y - (100 + 4 * Math.SQRT1_2)) < 1e-9, `${me.x}, ${me.y}`);
  assert.equal(me.angle, 315);
  sb.keys.clear();
  sb.gml(PLAYER_STEP, me);
  assert.equal(me.vars.state, 'idle');
});
const SPAWNER_CREATE = `/// Spawner: Create
max_enemies = 3;
spawned = 0;
alarm[0] = 60;`;
const SPAWNER_ALARM = `/// Spawner: Alarm 0
if (instance_number(obj_enemy) < max_enemies) {
    var _side = choose(0, 1);
    var _x = (_side == 0) ? -16 : room_width + 16;
    var _y = irandom_range(32, room_height - 32);
    var _e = instance_create_layer(_x, _y, "Instances", obj_enemy);
    with (_e) {
        hspeed = (other.x < x) ? -2 : 2;
        hp = 3;
        spawned_by = other.id;
    }
    spawned += 1;
}
alarm[0] = 60;`;
test('scripts', 'a spawner: alarms, instance_number, choose, with on the copy it made', () => {
  const sb = sandbox();
  const me = sb.add('Spawner', 320, 240);
  sb.gml(SPAWNER_CREATE, me);
  assert.equal(me.alarms[0], 1);
  for (let k = 0; k < 5; k++) sb.gml(SPAWNER_ALARM, me);
  const es = sb.copies.filter((c) => c.name === 'Enemy');
  assert.equal(es.length, 3);
  assert.equal(me.vars.spawned, 3);
  for (const e of es) {
    assert.equal(e.vars.hp, 3);
    assert.equal(e.vars.spawned_by, me);
    assert.equal(e.hspeed, e.x > 320 ? -2 : 2);
  }
});
const INVENTORY = `/// Inventory (Create)
inventory = ds_list_create();
ds_list_add(inventory, "sword", "shield", "potion");
max_hp = 10;

function inventory_has(_item) {
    return ds_list_find_index(inventory, _item) != -1;
}
function inventory_remove(_item) {
    var _i = ds_list_find_index(inventory, _item);
    if (_i >= 0) {
        ds_list_delete(inventory, _i);
        return true;
    }
    return false;
}

// use a potion
if (inventory_has("potion")) {
    inventory_remove("potion");
    hp = min(hp + 5, max_hp);
}
for (var i = 0; i < ds_list_size(inventory); i++) {
    show_debug_message(string(i) + ": " + inventory[| i]);
}
ds_list_add(inventory, "apple");
ds_list_sort(inventory, true);
count = ds_list_size(inventory);
first = inventory[| 0];
gone = inventory_remove("nothing");`;
test('scripts', 'an inventory with ds_list: functions of the copy, find, delete, sort, [| ]', () => {
  const { sb, v } = runOn(INVENTORY, { hp: 7 });
  assert.deepEqual([v.inventory, v.hp, v.count, v.first, v.gone], [['apple', 'shield', 'sword'], 10, 3, 'apple', false]);
  assert.deepEqual(sb.logs, ['0: sword', '1: shield']);
});
const DIALOGUE = `/// NPC dialogue with ds_map
dialogue = ds_map_create();
dialogue[? "greet"] = "Hello, traveller!";
dialogue[? "bye"] = "Safe travels.";
ds_map_add(dialogue, "quest", "Find the lost cat.");
ds_map_add(dialogue, "greet", "(not added: it's there)");
line_key = "greet";
current_line = dialogue[? line_key];
has_quest = ds_map_exists(dialogue, "quest");
var _keys = ds_map_keys_to_array(dialogue);
array_sort(_keys, true);
key_list = string_join_ext(",", _keys);
text = $"NPC: {current_line} ({ds_map_size(dialogue)} lines)";
typed = string_copy(text, 1, 8);
var _k = ds_map_find_first(dialogue);
walked = "";
while (!is_undefined(_k)) {
    walked += string_char_at(_k, 1);
    _k = ds_map_find_next(dialogue, _k);
}`;
test('scripts', 'a dialogue with ds_map: [? ], add (only new), exists, keys, $"…", string_copy, find_first / next', () => {
  const { v } = runOn(DIALOGUE);
  assert.deepEqual([v.current_line, v.has_quest, v.key_list, v.text, v.typed, v.walked], ['Hello, traveller!', true, 'bye,greet,quest', 'NPC: Hello, traveller! (3 lines)', 'NPC: Hel', 'gbq']);
});
const GRID = `/// A room as a grid (walls round its edge), its open cells counted with a ds_queue
#macro W 8
#macro H 6
grid = ds_grid_create(W, H);
ds_grid_clear(grid, 0);
for (var _x = 0; _x < W; _x++) { grid[# _x, 0] = 1; grid[# _x, H - 1] = 1; }
for (var _y = 0; _y < H; _y++) { grid[# 0, _y] = 1; grid[# W - 1, _y] = 1; }
var _q = ds_queue_create();
var _seen = ds_grid_create(W, H);
ds_queue_enqueue(_q, [1, 1]);
_seen[# 1, 1] = 1;
var _open = 0;
while (!ds_queue_empty(_q)) {
    var _c = ds_queue_dequeue(_q);
    _open++;
    var _dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (var i = 0; i < 4; i++) {
        var _nx = _c[0] + _dirs[i][0], _ny = _c[1] + _dirs[i][1];
        if (grid[# _nx, _ny] == 0 && _seen[# _nx, _ny] == 0) {
            _seen[# _nx, _ny] = 1;
            ds_queue_enqueue(_q, [_nx, _ny]);
        }
    }
}
open_cells = _open;
walls = ds_grid_get_sum(grid, 0, 0, W - 1, H - 1);
wide = ds_grid_width(grid);
ds_grid_destroy(_seen);
ds_queue_destroy(_q);`;
test('scripts', 'a grid with ds_grid: [# ], clear, a flood with a ds_queue, get_sum, #macro sizes', () => {
  const { v } = runOn(GRID);
  assert.deepEqual([v.open_cells, v.walls, v.wide], [24, 24, 8]);
  assert.ok(v.grid instanceof DsGrid);
});
const STATE_MACHINE = `enum ST { idle, chase, attack }
#macro RANGE 100
if (!variable_instance_exists(id, "state")) state = ST.idle;
var _p = instance_nearest(x, y, obj_player);
var _d = (_p == noone) ? infinity : point_distance(x, y, _p.x, _p.y);
switch (state) {
    case ST.idle:
        if (_d < RANGE) state = ST.chase;
        break;
    case ST.chase:
        if (_d < 20) { state = ST.attack; break; }
        direction = point_direction(x, y, _p.x, _p.y);
        speed = 2;
        break;
    case ST.attack:
        speed = 0;
        with (_p) hp -= 1;
        state = ST.idle;
        break;
}`;
test('scripts', 'a state machine: enum, switch, with on the one found, variable_instance_exists', () => {
  const sb = sandbox();
  const p = sb.add('Player', 50, 0, { hp: 5 });
  const e = sb.add('Enemy', 0, 0);
  const run = () => sb.gml(STATE_MACHINE, e);
  run(); assert.equal(e.vars.state, 1, 'idle → chase');
  run(); assert.deepEqual([e.vars.state, e.speed, Math.round(e.direction)], [1, 2, 0]);
  e.x = 40; run(); assert.equal(e.vars.state, 2, 'chase → attack');
  run(); assert.deepEqual([e.vars.state, e.speed, p.vars.hp], [0, 0, 4]);
});
const ITEMS = `function Item(_name, _value) constructor {
    name = _name;
    value = _value;
    static describe = function() {
        return $"{name} ({value}g)";
    }
}
function Weapon(_name, _value, _damage) : Item(_name, _value) constructor {
    damage = _damage;
    static hit = function(_target) {
        _target.hp -= damage;
        return _target.hp;
    }
}
var _sword = new Weapon("Sword", 12, 4);
var _bag = [new Item("Apple", 1), _sword, new Item("Gem", 50)];
total = 0;
for (var i = 0; i < array_length(_bag); i++) total += _bag[i].value;
names = string_join_ext(", ", array_map(_bag, function(_it, _i) { return _it.describe(); }));
dummy = { hp: 10 };
left = _sword.hit(dummy);
rich = array_filter(_bag, function(_it) { return _it.value >= 10; });
n_rich = array_length(rich);`;
test('scripts', 'items as constructors (a parent, statics, $"…"), array_map / array_filter with functions', () => {
  const { v } = runOn(ITEMS);
  assert.deepEqual([v.total, v.names, v.left, v.n_rich], [63, 'Apple (1g), Sword (12g), Gem (50g)', 6, 2]);
});

// ============================================================
// 4. PROBLEMS
// ============================================================
const PROBLEM_CASES: { code: string; want: [number, boolean, RegExp][] }[] = [
  { code: 'x = = 5', want: [[1, true, /can’t be read/]] },
  { code: 'a = 1\nif (a > 0 {\n b = 2\n}', want: [[2, true, /never closed|wanted/]] },
  { code: 'a = "never closed', want: [[1, true, /never closed/]] },
  { code: 'a = 1\nelse b = 2', want: [[2, true, /else with no if/]] },
  { code: 'case 3: a = 1', want: [[1, true, /outside a switch/]] },
  { code: 'static n = 0', want: [[1, true, /static is for a function/]] },
  { code: 'f = (a) => a + 1', want: [[1, true, /arrow functions/]] },
  { code: '#define foo\na = 1', want: [[1, true, /#define/]] },
  { code: 'a = 1\nhp\nb = 2', want: [[2, true, /on its own does nothing/]] },
  { code: 'image_xscale = -1', want: [[1, false, /image_xscale isn’t in PocketForge/]] },
  { code: 'a = 1\ndraw_sprite(spr_me, 0, x, y)', want: [[2, false, /draw_sprite\(\) isn’t a GameMaker function/]] },
  { code: 'c = c_white', want: [[1, false, /colours/]] },
  { code: 'r = argument0', want: [[1, false, /inside a function/]] },
  { code: 'break', want: [[1, false, /outside a loop/]] },
  { code: 'noone = 5', want: [[1, true, /can’t be set/]] },
  { code: 'f() = 5', want: [[1, true, /can’t be set/]] },
  { code: 'switch (a) { a = 1 }', want: [[1, true, /case/]] },
  { code: 'enum E { a = "x" }', want: [[1, true, /whole number/]] },
  { code: 's = $"{a +}"', want: [[1, true, /can’t be read/]] },
  { code: '#macro LOOP LOOP\na = LOOP', want: [[2, true, /names itself/]] },
  { code: 'a = 1\nfunction (x) { }\nb = 2', want: [[2, true, /wants a name/]] },
  { code: 'with (Enemy hp -= 1', want: [[1, true, /never closed/]] },
  { code: 'do { a++ }\nb = 1', want: [[1, true, /until/]] },
  { code: 'a = vk_numpad5', want: [[1, false, /vk_numpad5/]] },
  { code: 'a = 1\nb = instance_create(1, obj_x)', want: [[2, true, /instance_create wants/]] },
  { code: 'draw_bar = function(n) { return n }\ndraw_bar(2)', want: [] },
  { code: 'repeat (3) {\n  a += 1\n  b ==== 2\n}', want: [[3, true, /wasn’t expected|can’t be read/]] },
];
for (const c of PROBLEM_CASES) {
  test('problems', JSON.stringify(c.code), () => {
    const r = gmlScriptToJs(c.code);
    assert.deepEqual(r.problems.map((p) => p.line), c.want.map((w) => w[0]), JSON.stringify(r.problems));
    r.problems.forEach((p, k) => {
      assert.equal(p.stops, c.want[k][1], p.why);
      assert.match(p.why, c.want[k][2]);
      assert.equal(p.text, c.code.split('\n')[p.line - 1].trim());
    });
    new Function('self', 'game', 'other', r.js);
  });
}
test('problems', 'a loop that can’t be read takes its body with it (never run on its own)', () => {
  const sb = sandbox(); const me = sb.add('Player');
  const r = gmlScriptToJs('a = 1\nwhile (a <) \n{\n  b = 5\n}\nc = 1');
  assert.equal(r.problems.length, 1);
  assert.throws(() => sb.run(r.js, me), /GML line 2/);
  assert.equal('b' in me.vars, false);
});
test('problems', 'notes don’t stop the script; what was fine runs', () => {
  const { v, r } = runOn('a = 1\nimage_xscale = -1\nb = image_xscale', {}, true);
  assert.deepEqual([v.a, v.b, r.problems.every((p) => !p.stops)], [1, -1, true]);
});
test('problems', 'a note is said once a name, at its first line', () => {
  const r = gmlScriptToJs('image_xscale = 1\nimage_xscale = 2\ndepth = -y');
  assert.deepEqual(r.problems.map((p) => p.line), [1, 3]);
});

// ============================================================
// 5. NEVER THROWS
// ============================================================
const PIECES = [
  'x += 1', 'hp -= 1;', 'var a = 1, b', 'if (a = 1) b = 2 else c = 3', 'repeat (3) n++', 'with (Enemy) { hp -= 1; if (hp <= 0) exit }',
  'do { k++ } until (k > 3)', 'while (i < 3) i++', 'for (var i = 0; i < 3; i++) s += i', 'switch (s) { case 1: a = 1; break; default: a = 2 }',
  'l[| 0] = 1', 'm[? "k"] += 2', 'g[# 1, 2] = 3', 'a[i, j] = 4', 'alarm[0] = 30', 'other.alarm[1] -= 1', '#macro M 3', '#region r', '#endregion',
  's = $"{a} b {c + 1}"', 'p = @"x\\y"', 'c = $FF', 'f = function(x) { return x * 2 }', 'function g(n) { static k = 0; k += n; return k }',
  'function V(x) constructor { v = x; static m = function() { return v } }', 'v = new V(1)', 's = { a: 1, b: [1, 2] }', 'globalvar gg', 'gg = 2',
  'enum E { a, b = 3 }', 'e = E.b', 'try { a = 1 } catch (e) { b = 2 }', 'throw "x"', 'exit', 'return 5', 'break', 'continue', 'begin a = 1 end',
  'if a then b = 1', 'a = b and c or not d xor e', 'n = 7 div 2 mod 3', 'z = a <> b', 'q = noone', 'with (all) seen = true', 'with (noone) never = 1',
  'image_xscale = 2', 'draw_self()', 'event_inherited()', 'delete s', 'x = y = 3', '++a[0]', 'b = a[@ 0]--', 'k = s[$ "a"]',
];
const GARBAGE = ['(', ')', '{', '}', '[', ']', ';', '=', '==', '+', '-', '*', '/', ',', '.', '?', ':', '"', "'", '@', '$', '#', '|', 'if', 'else', 'with',
  'repeat', 'var', 'function', 'case', 'default', 'until', 'do', 'end', 'begin', 'then', 'x', 'y', 'hp', '1', '0xFF', '$"a{b}"', 'not', 'and', 'mod', 'div',
  '[|', '[?', '[#', 'new', 'static', 'enum', '=>', '\n', '“', '—', '#macro', 'exit', 'return', 'self', 'other', 'all', 'noone', 'global', '.'];
const fuzz = rng(42);
const pick = <T,>(l: T[]) => l[Math.floor(fuzz() * l.length)];
for (let k = 0; k < 300; k++) {
  const code = k % 3 === 2
    ? Array.from({ length: 1 + Math.floor(fuzz() * 12) }, () => pick(GARBAGE)).join(fuzz() < 0.5 ? ' ' : '')
    : Array.from({ length: 1 + Math.floor(fuzz() * 5) }, () => pick(PIECES)).join(fuzz() < 0.5 ? '\n' : '; ');
  test('never throws', `random statement ${k + 1}`, () => {
    let r: GmlScriptResult | undefined;
    assert.doesNotThrow(() => { r = gmlScriptToJs(code); }, code);
    assert.equal(typeof r!.js, 'string');
    try { new Function('self', 'game', 'other', r!.js); } catch (err) { assert.fail(`doesn’t compile: ${(err as Error).message}\n${code}\n→ ${r!.js}`); }
    for (const p of r!.problems) assert.ok(p.line >= 1 && p.line <= code.split('\n').length && p.why, JSON.stringify(p));
  });
}
test('never throws', 'nothing, spaces, a comment, null, deep brackets', () => {
  for (const code of ['', '   ', '// only a comment', '/* open', undefined as unknown as string, null as unknown as string, '('.repeat(5000) + ')'.repeat(5000), 'a = ' + '['.repeat(3000) + ']'.repeat(3000)]) {
    const r = gmlScriptToJs(code);
    new Function('self', 'game', 'other', r.js);
  }
});

// ============================================================
// 6. FUNCTIONS
// ============================================================
const FX = sandbox(3);
const F = gmlFunctions(FX.ctx) as Record<string, (...a: any[]) => any>;
const covered = new Set<string>();
/** A function called with these values gives this (deepEqual). */
function eq(name: string, args: unknown[], want: unknown) {
  covered.add(name);
  test('functions', `${name}(${args.map((a) => JSON.stringify(a) ?? String(a)).join(', ')})`, () => assert.deepEqual(F[name](...args), want));
}
/** A function called with these values: what it gave (and what it changed) checked by `check`. */
function chk(name: string, label: string, check: () => void) {
  covered.add(name);
  test('functions', `${name}: ${label}`, check);
}
// ---- strings (GameMaker counts from 1) ----
eq('string_length', ['Hello'], 5); eq('string_length', [''], 0); eq('string_length', [123], 3);
eq('string_upper', ['abC1'], 'ABC1'); eq('string_upper', [''], '');
eq('string_lower', ['AbC'], 'abc');
eq('string_copy', ['Hello', 2, 3], 'ell'); eq('string_copy', ['Hello', 1, 99], 'Hello'); eq('string_copy', ['Hello', 9, 2], ''); eq('string_copy', ['Hello', 0, 2], 'He'); eq('string_copy', ['Hello', 2, 0], ''); eq('string_copy', ['', 1, 1], '');
eq('string_pos', ['l', 'Hello'], 3); eq('string_pos', ['z', 'Hello'], 0); eq('string_pos', ['', 'Hello'], 0); eq('string_pos', ['Hello', 'Hello'], 1);
eq('string_pos_ext', ['l', 'Hello', 3], 4); eq('string_pos_ext', ['l', 'Hello', 9], 0);
eq('string_last_pos', ['l', 'Hello'], 4); eq('string_last_pos', ['q', 'Hello'], 0);
eq('string_last_pos_ext', ['l', 'Hello', 3], 3); eq('string_last_pos_ext', ['l', 'Hello', 2], 0);
eq('string_replace', ['a-b-c', '-', '+'], 'a+b-c'); eq('string_replace', ['abc', '', 'x'], 'abc'); eq('string_replace', ['abc', 'z', 'x'], 'abc'); eq('string_replace', ['a$b', '$', '$&'], 'a$&b');
eq('string_replace_all', ['a-b-c', '-', '+'], 'a+b+c'); eq('string_replace_all', ['aaa', 'a', 'aa'], 'aaaaaa'); eq('string_replace_all', ['abc', '', 'x'], 'abc');
eq('string_char_at', ['Hello', 1], 'H'); eq('string_char_at', ['Hello', 5], 'o'); eq('string_char_at', ['Hello', 6], ''); eq('string_char_at', ['Hello', 0], ''); eq('string_char_at', ['', 1], '');
eq('string_ord_at', ['A', 1], 65); eq('string_ord_at', ['A', 2], -1);
eq('string_repeat', ['ab', 3], 'ababab'); eq('string_repeat', ['ab', 0], ''); eq('string_repeat', ['ab', -2], '');
eq('string_digits', ['a1b2c3'], '123'); eq('string_digits', ['none'], ''); eq('string_digits', [''], '');
eq('string_letters', ['a1b2!'], 'ab');
eq('string_lettersdigits', ['a1 b2!'], 'a1b2');
eq('string_format', [3.14159, 5, 2], '    3.14'); eq('string_format', [1234.5678, 0, 2], '1234.57'); eq('string_format', [12, 5, 0], '   12'); eq('string_format', [-2.5, 3, 1], ' -2.5'); eq('string_format', [7, 1, 3], '7.000');
eq('string_count', ['a', 'banana'], 3); eq('string_count', ['an', 'banana'], 2); eq('string_count', ['', 'banana'], 0); eq('string_count', ['x', ''], 0);
eq('string_insert', ['XY', 'abc', 2], 'aXYbc'); eq('string_insert', ['X', 'abc', 1], 'Xabc'); eq('string_insert', ['X', 'abc', 99], 'abcX'); eq('string_insert', ['X', '', 1], 'X');
eq('string_delete', ['abcdef', 2, 3], 'aef'); eq('string_delete', ['abc', 5, 1], 'abc'); eq('string_delete', ['abc', 0, 1], 'abc'); eq('string_delete', ['abc', 2, 0], 'abc');
eq('string_trim', ['  hi  '], 'hi'); eq('string_trim_start', ['  hi  '], 'hi  '); eq('string_trim_end', ['  hi  '], '  hi');
eq('string_split', ['a,b,,c', ','], ['a', 'b', '', 'c']); eq('string_split', ['a,b,,c', ',', true], ['a', 'b', 'c']); eq('string_split', ['', ','], ['']); eq('string_split', ['abc', ''], ['abc']);
eq('string_join', [', ', 'a', 1, true], 'a, 1, true'); eq('string_join', ['-'], '');
eq('string_join_ext', ['/', ['a', 'b']], 'a/b'); eq('string_join_ext', ['/', []], ''); eq('string_join_ext', ['/', 'nope'], '');
eq('string_starts_with', ['Hello', 'He'], true); eq('string_starts_with', ['Hello', 'lo'], false);
eq('string_ends_with', ['Hello', 'lo'], true); eq('string_ends_with', ['', 'x'], false);
eq('chr', [65], 'A'); eq('chr', [0x1F600 > 0xffff ? 97 : 0], 'a');
// ---- kinds ----
eq('is_string', ['a'], true); eq('is_string', [1], false);
eq('is_real', [1.5], true); eq('is_real', ['1'], false); eq('is_real', [true], false);
eq('is_numeric', [true], true); eq('is_numeric', ['1'], false);
eq('is_bool', [false], true); eq('is_bool', [0], false);
eq('is_array', [[]], true); eq('is_array', [{}], false);
eq('is_struct', [{ a: 1 }], true); eq('is_struct', [[]], false); eq('is_struct', [new Map()], false); eq('is_struct', [new DsGrid(1, 1)], false); eq('is_struct', [new Copy('Enemy')], false); eq('is_struct', [null], false);
eq('is_undefined', [undefined], true); eq('is_undefined', [null], false);
eq('is_method', [() => 1], true); eq('is_method', [1], false);
eq('is_callable', [Math.max], true);
eq('is_nan', [NaN], true); eq('is_nan', ['x'], false);
eq('is_infinity', [-Infinity], true); eq('is_infinity', [1e308], false);
eq('bool', [0.6], true); eq('bool', [0.5], false); eq('bool', ['x'], true);
eq('__typeof', [1], 'number'); eq('__typeof', ['s'], 'string'); eq('__typeof', [[]], 'array'); eq('__typeof', [{}], 'struct'); eq('__typeof', [undefined], 'undefined'); eq('__typeof', [true], 'bool'); eq('__typeof', [() => 0], 'method'); eq('__typeof', [new Map()], 'ref'); eq('__typeof', [null], 'null');
// ---- arrays ----
eq('array_create', [3], [0, 0, 0]); eq('array_create', [2, 'x'], ['x', 'x']); eq('array_create', [0], []); eq('array_create', [-1], []);
eq('array_get', [[1, 2], 1], 2); eq('array_get', [[1, 2], 5], undefined); eq('array_get', ['no', 0], undefined);
chk('array_set', 'sets a place, grows (filled with 0) to reach it, not below 0', () => { const a = [1]; F.array_set(a, 3, 9); F.array_set(a, -1, 5); assert.deepEqual(a, [1, 0, 0, 9]); F.array_set('x', 0, 1); });
chk('array_delete', 'takes values out (from the end under 0)', () => { const a = [1, 2, 3, 4]; F.array_delete(a, 1, 2); assert.deepEqual(a, [1, 4]); F.array_delete(a, -1, 1); assert.deepEqual(a, [1]); F.array_delete(a, 5, 1); assert.deepEqual(a, [1]); });
chk('array_insert', 'puts values in, several, past the end', () => { const a = [1, 4]; F.array_insert(a, 1, 2, 3); assert.deepEqual(a, [1, 2, 3, 4]); F.array_insert(a, 6, 9); assert.deepEqual(a, [1, 2, 3, 4, 0, 0, 9]); });
chk('array_sort', 'numbers by size, words alphabetically, either way, by a function', () => {
  const a = [3, 1, 2]; F.array_sort(a, true); assert.deepEqual(a, [1, 2, 3]);
  F.array_sort(a, false); assert.deepEqual(a, [3, 2, 1]);
  const w = ['pear', 'apple', 10, 2]; F.array_sort(w, true); assert.deepEqual(w, [2, 10, 'apple', 'pear']);
  const f = [1, 5, 3]; F.array_sort(f, (x: number, y: number) => y - x); assert.deepEqual(f, [5, 3, 1]);
  F.array_sort([], true);
});
eq('array_contains', [[1, 2, 3], 2], true); eq('array_contains', [[1, 2, 3], 9], false); eq('array_contains', [[1, 2, 3], 1, 1], false); eq('array_contains', [[1, 2, 3], 3, 1, 1], false); eq('array_contains', [[], 1], false);
chk('array_pop', 'the last off; undefined when empty', () => { const a = [1, 2]; assert.equal(F.array_pop(a), 2); assert.deepEqual(a, [1]); assert.equal(F.array_pop([]), undefined); });
chk('array_shift', 'the first off', () => { const a = [1, 2]; assert.equal(F.array_shift(a), 1); assert.deepEqual(a, [2]); assert.equal(F.array_shift([]), undefined); });
eq('array_first', [[4, 5]], 4); eq('array_first', [[]], undefined);
eq('array_last', [[4, 5]], 5); eq('array_last', [[]], undefined);
chk('array_reverse', 'a new array, the other way round', () => { const a = [1, 2, 3]; assert.deepEqual(F.array_reverse(a), [3, 2, 1]); assert.deepEqual(a, [1, 2, 3]); });
chk('array_copy', 'values from one into another at a place', () => { const d = [0, 0, 0, 0]; F.array_copy(d, 1, [7, 8, 9], 1, 2); assert.deepEqual(d, [0, 8, 9, 0]); const e: number[] = []; F.array_copy(e, 2, [1], 0, 5); assert.deepEqual(e, [0, 0, 1]); });
chk('array_resize', 'cut, or filled with 0', () => { const a = [1, 2, 3]; F.array_resize(a, 1); assert.deepEqual(a, [1]); F.array_resize(a, 3); assert.deepEqual(a, [1, 0, 0]); F.array_resize(a, -1); assert.deepEqual(a, []); });
eq('array_get_index', [[5, 6], 6], 1); eq('array_get_index', [[5, 6], 7], -1);
eq('array_concat', [[1], [2, 3], []], [1, 2, 3]); eq('array_concat', [], []);
eq('array_equals', [[1, 2], [1, 2]], true); eq('array_equals', [[1, 2], [2, 1]], false); eq('array_equals', [[], []], true);
chk('array_foreach', 'each value and its place', () => { const seen: unknown[] = []; F.array_foreach(['a', 'b'], (v: string, i: number) => seen.push(v + i)); assert.deepEqual(seen, ['a0', 'b1']); F.array_foreach([1], 'not a function'); });
eq('array_map', [[1, 2], (v: number, i: number) => v * 10 + i], [10, 21]); eq('array_map', [[], (v: number) => v], []);
eq('array_filter', [[1, 2, 3, 4], (v: number) => v % 2 === 0], [2, 4]);
eq('array_reduce', [[1, 2, 3], (s: number, v: number) => s + v], 6); eq('array_reduce', [[1, 2, 3], (s: number, v: number) => s + v, 10], 16); eq('array_reduce', [[], (s: number, v: number) => s + v], undefined);
eq('array_find_index', [[5, 6, 7], (v: number) => v > 5], 1); eq('array_find_index', [[5], (v: number) => v > 9], -1);
eq('array_any', [[1, 2], (v: number) => v > 1], true); eq('array_any', [[], () => true], false);
eq('array_all', [[1, 2], (v: number) => v > 0], true); eq('array_all', [[1, 2], (v: number) => v > 1], false); eq('array_all', [[], () => false], true);
// ---- ds_list ----
chk('ds_list_create', 'an empty array (a 📋 list too)', () => assert.deepEqual(F.ds_list_create(), []));
chk('ds_list_add', 'values to its end', () => { const l: unknown[] = []; F.ds_list_add(l, 1, 'two'); F.ds_list_add(l); assert.deepEqual(l, [1, 'two']); F.ds_list_add(undefined, 1); });
eq('ds_list_find_value', [[5, 6], 1], 6); eq('ds_list_find_value', [[5, 6], 2], undefined); eq('ds_list_find_value', [[5, 6], -1], undefined);
eq('ds_list_find_index', [[5, 6], 6], 1); eq('ds_list_find_index', [[5, 6], 7], -1);
chk('ds_list_delete', 'a place out; nothing outside the list', () => { const l = [1, 2, 3]; F.ds_list_delete(l, 1); F.ds_list_delete(l, 9); F.ds_list_delete(l, -1); assert.deepEqual(l, [1, 3]); });
eq('ds_list_size', [[1, 2]], 2); eq('ds_list_size', [undefined], 0);
chk('ds_list_clear', 'emptied', () => { const l = [1]; F.ds_list_clear(l); assert.deepEqual(l, []); });
chk('ds_list_destroy', 'emptied', () => { const l = [1]; F.ds_list_destroy(l); assert.deepEqual(l, []); });
chk('ds_list_shuffle', 'the same values, mixed', () => { const l = [1, 2, 3, 4, 5, 6, 7, 8]; F.ds_list_shuffle(l); assert.deepEqual([...l].sort(), [1, 2, 3, 4, 5, 6, 7, 8]); assert.notDeepEqual(l, [1, 2, 3, 4, 5, 6, 7, 8]); F.ds_list_shuffle([]); });
chk('ds_list_sort', 'either way', () => { const l = [3, 1, 2]; F.ds_list_sort(l, true); assert.deepEqual(l, [1, 2, 3]); F.ds_list_sort(l, false); assert.deepEqual(l, [3, 2, 1]); });
chk('ds_list_insert', 'at a place; past the end, at the end', () => { const l = [1, 3]; F.ds_list_insert(l, 1, 2); F.ds_list_insert(l, 99, 4); assert.deepEqual(l, [1, 2, 3, 4]); });
chk('ds_list_replace', 'a place’s value; nothing outside', () => { const l = [1, 2]; F.ds_list_replace(l, 1, 9); F.ds_list_replace(l, 5, 9); assert.deepEqual(l, [1, 9]); });
chk('ds_list_set', 'a place’s value; past the end, the list grows with 0', () => { const l = [1]; F.ds_list_set(l, 3, 9); assert.deepEqual(l, [1, 0, 0, 9]); });
eq('ds_list_empty', [[]], true); eq('ds_list_empty', [[0]], false);
chk('ds_list_copy', 'one made the same as another', () => { const a = [9], b = [1, 2]; F.ds_list_copy(a, b); assert.deepEqual(a, [1, 2]); assert.notEqual(a, b); });
// ---- ds_map ----
chk('ds_map_create', 'an empty Map', () => { const m = F.ds_map_create(); assert.ok(m instanceof Map); assert.equal(m.size, 0); });
chk('ds_map_add', 'only a new key (as GameMaker does)', () => { const m = new Map(); assert.equal(F.ds_map_add(m, 'a', 1), true); assert.equal(F.ds_map_add(m, 'a', 2), false); assert.equal(m.get('a'), 1); });
chk('ds_map_set', 'added or replaced; 1 and "1" are two keys', () => { const m = new Map(); F.ds_map_set(m, 'a', 1); F.ds_map_set(m, 'a', 2); F.ds_map_set(m, 1, 'n'); F.ds_map_set(m, '1', 's'); assert.deepEqual([...m], [['a', 2], [1, 'n'], ['1', 's']]); });
chk('ds_map_replace', 'replaced', () => { const m = new Map([['a', 1]]); F.ds_map_replace(m, 'a', 5); assert.equal(m.get('a'), 5); });
eq('ds_map_find_value', [new Map([['a', 1]]), 'a'], 1); eq('ds_map_find_value', [new Map(), 'a'], undefined); eq('ds_map_find_value', [undefined, 'a'], undefined);
eq('ds_map_exists', [new Map([['a', 1]]), 'a'], true); eq('ds_map_exists', [new Map(), 'a'], false);
chk('ds_map_delete', 'a key out (one not there: nothing)', () => { const m = new Map([['a', 1]]); F.ds_map_delete(m, 'b'); F.ds_map_delete(m, 'a'); assert.equal(m.size, 0); });
eq('ds_map_size', [new Map([['a', 1]])], 1);
chk('ds_map_clear', 'emptied', () => { const m = new Map([['a', 1]]); F.ds_map_clear(m); assert.equal(m.size, 0); });
eq('ds_map_empty', [new Map()], true);
chk('ds_map_destroy', 'emptied', () => { const m = new Map([['a', 1]]); F.ds_map_destroy(m); assert.equal(m.size, 0); });
eq('ds_map_keys_to_array', [new Map([['a', 1], ['b', 2]])], ['a', 'b']); chk('ds_map_keys_to_array', 'added to an array given', () => { const a = ['x']; assert.equal(F.ds_map_keys_to_array(new Map([['k', 1]]), a), a); assert.deepEqual(a, ['x', 'k']); });
eq('ds_map_values_to_array', [new Map([['a', 1], ['b', 2]])], [1, 2]);
eq('ds_map_find_first', [new Map([['a', 1], ['b', 2]])], 'a'); eq('ds_map_find_first', [new Map()], undefined);
eq('ds_map_find_next', [new Map([['a', 1], ['b', 2]]), 'a'], 'b'); eq('ds_map_find_next', [new Map([['a', 1]]), 'a'], undefined); eq('ds_map_find_next', [new Map([['a', 1]]), 'z'], undefined);
eq('ds_map_find_last', [new Map([['a', 1], ['b', 2]])], 'b');
chk('ds_map_copy', 'one made the same as another', () => { const a = new Map([['x', 0]]); F.ds_map_copy(a, new Map([['k', 1]])); assert.deepEqual([...a], [['k', 1]]); });
// ---- ds_grid ----
chk('ds_grid_create', 'w by h, every cell 0', () => { const g = F.ds_grid_create(3, 2); assert.deepEqual([g.w, g.h, g.cells], [3, 2, [0, 0, 0, 0, 0, 0]]); assert.equal(F.ds_grid_create(-1, 2).w, 0); });
chk('ds_grid_get', 'a cell; outside it undefined', () => { const g = new DsGrid(2, 2); g.cells[1 * 2 + 0] = 'r'; assert.deepEqual([F.ds_grid_get(g, 1, 0), F.ds_grid_get(g, 0, 0), F.ds_grid_get(g, 2, 0), F.ds_grid_get(g, -1, 0), F.ds_grid_get('x', 0, 0)], ['r', 0, undefined, undefined, undefined]); });
chk('ds_grid_set', 'a cell; outside it nothing', () => { const g = new DsGrid(2, 2); F.ds_grid_set(g, 1, 1, 5); F.ds_grid_set(g, 5, 5, 9); assert.deepEqual(g.cells, [0, 0, 0, 5]); });
chk('ds_grid_add', 'added to a cell', () => { const g = new DsGrid(1, 1); F.ds_grid_add(g, 0, 0, 3); F.ds_grid_add(g, 0, 0, 4); assert.equal(g.cells[0], 7); });
eq('ds_grid_width', [new DsGrid(4, 2)], 4); eq('ds_grid_width', [null], 0);
eq('ds_grid_height', [new DsGrid(4, 2)], 2);
chk('ds_grid_clear', 'every cell', () => { const g = new DsGrid(2, 1); F.ds_grid_clear(g, 'x'); assert.deepEqual(g.cells, ['x', 'x']); });
chk('ds_grid_resize', 'cells kept where they were, new ones 0', () => { const g = new DsGrid(2, 2); F.ds_grid_set(g, 1, 1, 9); F.ds_grid_resize(g, 3, 3); assert.deepEqual([g.w, g.h, F.ds_grid_get(g, 1, 1), F.ds_grid_get(g, 2, 2)], [3, 3, 9, 0]); F.ds_grid_resize(g, 1, 1); assert.deepEqual(g.cells, [0]); });
chk('ds_grid_set_region', 'a region, corners either way, held inside', () => { const g = new DsGrid(3, 3); F.ds_grid_set_region(g, 2, 2, 1, 1, 7); F.ds_grid_set_region(g, -5, 0, 0, 0, 1); assert.equal(F.ds_grid_get_sum(g, 0, 0, 2, 2), 29); });
chk('ds_grid_get_sum', 'a region added up', () => { const g = new DsGrid(2, 2); g.cells = [1, 2, 3, 4]; assert.deepEqual([F.ds_grid_get_sum(g, 0, 0, 1, 1), F.ds_grid_get_sum(g, 1, 0, 1, 1), F.ds_grid_get_sum(g, 5, 5, 6, 6)], [10, 7, 0]); });
chk('ds_grid_get_max', 'a region’s biggest; none: 0', () => { const g = new DsGrid(2, 2); g.cells = [1, -2, 3, 4]; assert.deepEqual([F.ds_grid_get_max(g, 0, 0, 1, 1), F.ds_grid_get_max(g, 9, 9, 9, 9)], [4, 0]); });
chk('ds_grid_get_min', 'a region’s smallest', () => { const g = new DsGrid(2, 2); g.cells = [1, -2, 3, 4]; assert.equal(F.ds_grid_get_min(g, 0, 0, 1, 1), -2); });
chk('ds_grid_value_exists', 'whether a region has a value', () => { const g = new DsGrid(2, 2); g.cells = [1, 2, 3, 4]; assert.deepEqual([F.ds_grid_value_exists(g, 0, 0, 0, 1, 2), F.ds_grid_value_exists(g, 1, 0, 1, 1, 2)], [true, false]); });
chk('ds_grid_destroy', 'no cells left', () => { const g = new DsGrid(2, 2); F.ds_grid_destroy(g); assert.deepEqual([g.w, g.h, g.cells], [0, 0, []]); });
// ---- ds_stack, ds_queue ----
chk('ds_stack_create', 'empty', () => assert.deepEqual(F.ds_stack_create(), []));
chk('ds_stack_push', 'on top', () => { const s: unknown[] = []; F.ds_stack_push(s, 1, 2); assert.deepEqual(s, [1, 2]); });
chk('ds_stack_pop', 'the top off; empty: undefined', () => { const s = [1, 2]; assert.equal(F.ds_stack_pop(s), 2); assert.equal(F.ds_stack_pop([]), undefined); });
eq('ds_stack_top', [[1, 2]], 2); eq('ds_stack_top', [[]], undefined);
eq('ds_stack_size', [[1, 2]], 2); eq('ds_stack_empty', [[]], true);
chk('ds_stack_clear', 'emptied', () => { const s = [1]; F.ds_stack_clear(s); assert.deepEqual(s, []); });
chk('ds_stack_destroy', 'emptied', () => { const s = [1]; F.ds_stack_destroy(s); assert.deepEqual(s, []); });
chk('ds_queue_create', 'empty', () => assert.deepEqual(F.ds_queue_create(), []));
chk('ds_queue_enqueue', 'at the back', () => { const q: unknown[] = [0]; F.ds_queue_enqueue(q, 1, 2); assert.deepEqual(q, [0, 1, 2]); });
chk('ds_queue_dequeue', 'the front off; empty: undefined', () => { const q = [1, 2]; assert.equal(F.ds_queue_dequeue(q), 1); assert.deepEqual(q, [2]); assert.equal(F.ds_queue_dequeue([]), undefined); });
eq('ds_queue_head', [[1, 2]], 1); eq('ds_queue_tail', [[1, 2]], 2); eq('ds_queue_size', [[1]], 1); eq('ds_queue_empty', [[1]], false);
chk('ds_queue_clear', 'emptied', () => { const q = [1]; F.ds_queue_clear(q); assert.deepEqual(q, []); });
chk('ds_queue_destroy', 'emptied', () => { const q = [1]; F.ds_queue_destroy(q); assert.deepEqual(q, []); });
eq('ds_exists', [[], 'list'], true); eq('ds_exists', [new Map(), 'list'], false); eq('ds_exists', [new Map(), 'map'], true); eq('ds_exists', [new DsGrid(1, 1), 'grid'], true); eq('ds_exists', [5, 'list'], false); eq('ds_exists', [undefined, undefined], false);
// ---- maths ----
chk('irandom', 'from 0 to n, both in; with two, from a to b', () => {
  const seen = new Set<number>();
  for (let k = 0; k < 300; k++) seen.add(F.irandom(3));
  assert.deepEqual([...seen].sort(), [0, 1, 2, 3]);
  for (let k = 0; k < 100; k++) { const v = F.irandom(5, 7); assert.ok(v >= 5 && v <= 7 && Number.isInteger(v)); }
  assert.equal(F.irandom(0), 0);
});
chk('random', 'from 0 to n (not n); with two, from a to b', () => {
  for (let k = 0; k < 200; k++) { const v = F.random(2); assert.ok(v >= 0 && v < 2); const w = F.random(-1, 1); assert.ok(w >= -1 && w < 1); }
  assert.equal(F.random(0), 0);
});
eq('median', [4, 1, 3, 2], 2); eq('median', [5, 1, 3], 3); eq('median', [], 0); eq('median', [7], 7);
eq('mean', [1, 2, 3, 6], 3); eq('mean', [], 0);
eq('frac', [3.75], 0.75); eq('frac', [-3.75], -0.75); eq('frac', [2], 0);
eq('sin', [0], 0); eq('cos', [0], 1); eq('tan', [0], 0);
eq('arcsin', [1], Math.PI / 2); eq('arccos', [1], 0); eq('arctan', [0], 0); eq('arctan2', [1, 0], Math.PI / 2);
chk('dtan', 'tan of degrees', () => assert.ok(Math.abs(F.dtan(45) - 1) < 1e-12));
chk('darcsin', 'degrees', () => assert.ok(Math.abs(F.darcsin(0.5) - 30) < 1e-9));
chk('darccos', 'degrees (darccos(0) is 90, darccos(-1) 180)', () => { assert.ok(Math.abs(F.darccos(0) - 90) < 1e-12); assert.ok(Math.abs(F.darccos(-1) - 180) < 1e-12); assert.ok(Number.isNaN(F.darccos(2))); });
chk('darctan', 'degrees', () => assert.ok(Math.abs(F.darctan(1) - 45) < 1e-12));
chk('darctan2', 'degrees (y, x)', () => { assert.ok(Math.abs(F.darctan2(1, 1) - 45) < 1e-12); assert.ok(Math.abs(F.darctan2(0, -1) - 180) < 1e-12); assert.equal(F.darctan2(0, 0), 0); });
eq('degtorad', [180], Math.PI); eq('radtodeg', [Math.PI], 180);
eq('exp', [0], 1); eq('ln', [1], 0); eq('log2', [8], 3); eq('log10', [1000], 3); eq('logn', [2, 8], 3);
eq('dot_product', [1, 2, 3, 4], 11);
// ---- points, rectangles, collisions ----
eq('point_in_rectangle', [5, 5, 0, 0, 10, 10], true); eq('point_in_rectangle', [10, 10, 0, 0, 10, 10], true); eq('point_in_rectangle', [11, 5, 0, 0, 10, 10], false); eq('point_in_rectangle', [5, 5, 10, 10, 0, 0], true);
eq('point_in_circle', [3, 4, 0, 0, 5], true); eq('point_in_circle', [3, 4.1, 0, 0, 5], false);
eq('point_in_triangle', [1, 1, 0, 0, 4, 0, 0, 4], true); eq('point_in_triangle', [3, 3, 0, 0, 4, 0, 0, 4], false);
eq('rectangle_in_rectangle', [1, 1, 2, 2, 0, 0, 10, 10], 1); eq('rectangle_in_rectangle', [5, 5, 15, 15, 0, 0, 10, 10], 2); eq('rectangle_in_rectangle', [20, 20, 30, 30, 0, 0, 10, 10], 0);
eq('rectangle_in_circle', [-1, -1, 1, 1, 0, 0, 10], 1); eq('rectangle_in_circle', [0, 0, 20, 20, 0, 0, 10], 2); eq('rectangle_in_circle', [20, 20, 30, 30, 0, 0, 10], 0);
{
  const sb = sandbox();
  const me = sb.add('Player', 0, 0);
  const e1 = sb.add('Enemy', 100, 100), e2 = sb.add('Enemy', 200, 100);
  const C = gmlFunctions(sb.ctx);
  sb.game.curSelf = me;
  covered.add('collision_point'); covered.add('collision_circle'); covered.add('collision_rectangle'); covered.add('collision_line'); covered.add('instance_position'); covered.add('position_meeting');
  test('functions', 'collision_point: the copy whose box the point is in, or noone (null); notme; all', () => {
    assert.equal(C.collision_point(110, 110, 'Enemy', false, false), e1);
    assert.equal(C.collision_point(210, 120, 'Enemy', false, false), e2);
    assert.equal(C.collision_point(150, 110, 'Enemy', false, false), null);
    assert.equal(C.collision_point(5, 5, GML_ALL, false, true), null, 'notme');
    assert.equal(C.collision_point(5, 5, GML_ALL, false, false), me);
    assert.equal(C.collision_point(5, 5, 'Nobody', false, false), null);
  });
  test('functions', 'collision_circle, collision_rectangle, collision_line', () => {
    assert.equal(C.collision_circle(95, 95, 8, 'Enemy', false, true), e1);
    assert.equal(C.collision_circle(90, 90, 5, 'Enemy', false, true), null);
    assert.equal(C.collision_rectangle(190, 90, 205, 105, 'Enemy', false, true), e2);
    assert.equal(C.collision_rectangle(140, 0, 160, 300, 'Enemy', false, true), null);
    assert.equal(C.collision_line(0, 116, 300, 116, 'Enemy', false, true), e1);
    assert.equal(C.collision_line(0, 0, 50, 50, 'Enemy', false, true), null);
    assert.equal(C.collision_line(0, 0, 0, 0, 'Enemy', false, true), null);
  });
  test('functions', 'instance_position, position_meeting; a copy destroyed is not hit', () => {
    assert.equal(C.instance_position(5, 5, 'Player'), me);
    assert.equal(C.position_meeting(110, 110, 'Enemy'), true);
    e1.destroy();
    assert.equal(C.position_meeting(110, 110, 'Enemy'), false);
  });
}
// ---- alarms, time ----
chk('alarm_set', 'steps (60 a second); 0 or less off; another copy’s', () => {
  const sb = sandbox(); const me = sb.add('Player'); const you = sb.add('Enemy'); const C = gmlFunctions(sb.ctx);
  sb.game.curSelf = me;
  C.alarm_set(0, 30); C.alarm_set(1, 0); C.alarm_set(2, 120, you);
  assert.deepEqual([me.alarms[0], me.alarms[1], you.alarms[2]], [0.5, -1, 2]);
  sb.game.curSelf = null; C.alarm_set(0, 30);
});
chk('alarm_get', 'steps left; -1 when off', () => {
  const sb = sandbox(); const me = sb.add('Player'); const C = gmlFunctions(sb.ctx);
  sb.game.curSelf = me; me.alarms[4] = 0.25;
  assert.deepEqual([C.alarm_get(4), C.alarm_get(5), C.alarm_get(4, me)], [15, -1, 15]);
});
eq('current_time', [], 1234);
chk('date_current_datetime', 'now in milliseconds', () => assert.ok(Math.abs(F.date_current_datetime() - Date.now()) < 1000));
eq('get_timer', [], 1234000);
// ---- variables by name, methods ----
{
  const sb = sandbox(); const c = sb.add('Enemy', 3, 4, { hp: 7 }); const C = gmlFunctions(sb.ctx);
  sb.game.vars.level = 2;
  chk('variable_instance_get', 'a variable, its own values by GameMaker’s names', () => assert.deepEqual([C.variable_instance_get(c, 'hp'), C.variable_instance_get(c, 'x'), C.variable_instance_get(c, 'image_alpha'), C.variable_instance_get(c, 'nope'), C.variable_instance_get(null, 'hp')], [7, 3, 1, undefined, undefined]));
  chk('variable_instance_set', 'a variable, its own values', () => { C.variable_instance_set(c, 'mp', 2); C.variable_instance_set(c, 'image_angle', 90); assert.deepEqual([c.vars.mp, c.angle], [2, 90]); });
  chk('variable_instance_exists', 'yes and no', () => assert.deepEqual([C.variable_instance_exists(c, 'hp'), C.variable_instance_exists(c, 'zz'), C.variable_instance_exists(c, 'x'), C.variable_instance_exists(undefined, 'x')], [true, false, true, false]));
  chk('variable_instance_get_names', 'its variables', () => assert.deepEqual(C.variable_instance_get_names(c).slice(0, 1), ['hp']));
  chk('variable_global_get', 'the game’s', () => assert.deepEqual([C.variable_global_get('level'), C.variable_global_get('none')], [2, undefined]));
  chk('variable_global_set', 'the game’s', () => { C.variable_global_set('gold', 5); assert.equal(sb.game.vars.gold, 5); });
  chk('variable_global_exists', 'yes and no', () => assert.deepEqual([C.variable_global_exists('level'), C.variable_global_exists('zz')], [true, false]));
  chk('variable_global_get', 'with no game’s table: one of its own', () => { const G = gmlFunctions({ ...sb.ctx, globals: undefined }); G.variable_global_set('a', 1); assert.equal(G.variable_global_get('a'), 1); });
}
eq('variable_struct_get', [{ a: 1 }, 'a'], 1); eq('variable_struct_get', [5, 'a'], undefined);
chk('variable_struct_set', 'set', () => { const s: any = {}; F.variable_struct_set(s, 'k', 2); assert.equal(s.k, 2); });
eq('variable_struct_exists', [{ a: undefined }, 'a'], true); eq('variable_struct_exists', [{}, 'toString'], false);
chk('variable_struct_remove', 'taken out', () => { const s: any = { a: 1 }; F.variable_struct_remove(s, 'a'); assert.deepEqual(s, {}); });
eq('variable_struct_get_names', [{ a: 1, b: 2 }], ['a', 'b']); eq('variable_struct_get_names', [null], []);
eq('struct_get', [{ a: 1 }, 'a'], 1);
chk('struct_set', 'set', () => { const s: any = {}; F.struct_set(s, 'k', 2); assert.equal(s.k, 2); });
eq('struct_exists', [{ a: 1 }, 'a'], true); eq('struct_exists', [{ a: 1 }, 'b'], false);
chk('struct_remove', 'taken out', () => { const s: any = { a: 1 }; F.struct_remove(s, 'a'); assert.deepEqual(s, {}); });
eq('struct_get_names', [{ a: 1 }], ['a']);
chk('method', 'bound to a struct', () => { const s = { v: 3 }; const m = F.method(s, function (this: { v: number }) { return this.v; }); assert.equal(m(), 3); assert.equal(F.method(s, 5), undefined); assert.equal(typeof F.method(undefined, () => 1), 'function'); });
chk('script_execute', 'called with the values', () => { assert.equal(F.script_execute((a: number, b: number) => a + b, 2, 3), 5); assert.equal(F.script_execute('nope'), undefined); });
// ---- the screen, sounds, rooms ----
chk('show_message', 'to the game’s message; with none, the console', () => {
  const sb = sandbox(); const C = gmlFunctions(sb.ctx); C.show_message(42); assert.deepEqual(sb.logs, ['message: 42']);
  const logs: string[] = []; gmlFunctions({ ...sb.ctx, message: undefined, log: (t) => logs.push(t) }).show_message('hi'); assert.deepEqual(logs, ['hi']);
});
chk('audio_play_sound', 'by name, looping or not; with no way to play, said once', () => {
  const played: unknown[] = []; const sb = sandbox();
  gmlFunctions({ ...sb.ctx, playSound: (n, l) => played.push([n, l]) }).audio_play_sound('hit', 1, true);
  assert.deepEqual(played, [['hit', true]]);
  const C = gmlFunctions(sb.ctx); C.audio_play_sound('hit', 1, false); C.audio_play_sound('hit', 1, false);
  assert.equal(sb.logs.length, 1);
});
chk('audio_stop_sound', 'by name', () => { const stopped: string[] = []; const sb = sandbox(); gmlFunctions({ ...sb.ctx, stopSound: (n) => stopped.push(n) }).audio_stop_sound('hit'); F.audio_stop_sound('x'); assert.deepEqual(stopped, ['hit']); });
chk('room_goto', 'by name; with no way to, said', () => { const went: string[] = []; const sb = sandbox(); gmlFunctions({ ...sb.ctx, gotoRoom: (n) => went.push(n) }).room_goto('Level 2'); assert.deepEqual(went, ['Level 2']); gmlFunctions(sb.ctx).room_goto('x'); assert.equal(sb.logs.length, 1); });
// ---- with ----
chk('__with', 'each copy as itself (curSelf), other the one running, false stops, { v } ends and is handed back', () => {
  const sb = sandbox(); const me = sb.add('Player'); const a = sb.add('Enemy'); const b = sb.add('Enemy');
  sb.game.curSelf = me;
  const C = gmlFunctions(sb.ctx);
  const seen: unknown[] = [];
  assert.equal(C.__with('Enemy', (s: Copy, o: Copy) => { seen.push([s, o, sb.game.curSelf, sb.game.curOther]); }), undefined);
  assert.deepEqual(seen, [[a, me, a, me], [b, me, b, me]]);
  assert.equal(sb.game.curSelf, me);
  let n = 0; C.__with('Enemy', () => { n++; return false; }); assert.equal(n, 1);
  assert.deepEqual(C.__with('Enemy', () => ({ v: 9 })), { v: 9 });
  n = 0; C.__with(null, () => { n++; }); C.__with(undefined, () => { n++; }); C.__with(5, () => { n++; }); assert.equal(n, 0);
  const st = { k: 1 }; C.__with(st, (s: any) => { s.k++; }); assert.equal(st.k, 2);
  n = 0; C.__with([a, 'Player'], () => { n++; }); assert.equal(n, 2);
  b.destroy(); n = 0; C.__with('Enemy', () => { n++; }); assert.equal(n, 1);
});

test('functions', 'every function in functions.ts is called above', () => {
  assert.deepEqual(GML_FUNCTION_NAMES.filter((n) => !covered.has(n)), []);
});
test('functions', 'GML_FUNCTION_NAMES is exactly gmlFunctions’ names, each once', () => {
  assert.deepEqual([...GML_FUNCTION_NAMES].sort(), Object.keys(F).sort());
  assert.equal(new Set(GML_FUNCTION_NAMES).size, GML_FUNCTION_NAMES.length);
});
test('functions', 'none is one of the runtime’s own (runtime.ts gml) but random and irandom (GameMaker’s one-value kind added)', () => {
  assert.deepEqual(GML_FUNCTION_NAMES.filter((n) => RUNTIME_FUNCS.has(n)).sort(), ['irandom', 'random']);
});
test('functions', 'random(a, b) and irandom(a, b) are still PocketForge’s two-value ones', () => {
  for (let k = 0; k < 100; k++) { const v = F.random(10, 11); assert.ok(v >= 10 && v < 11); const w = F.irandom(10, 11); assert.ok(w === 10 || w === 11); }
});
test('functions', 'nothing is done at import: gmlFunctions makes a fresh table each time', () => {
  const a = gmlFunctions(FX.ctx), b = gmlFunctions(FX.ctx);
  assert.notEqual(a, b);
  assert.notEqual(a.string_copy, b.string_copy);
});

// ============================================================
// 7. THE REAL RUNTIME
// ============================================================
const real = await (async () => {
  const stub: any = new Proxy(function () {}, {
    get(_t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k === 'then') return undefined; if (k === Symbol.iterator) return function* () {}; if (k === 'length') return 0; return stub; },
    apply() { return stub; }, construct() { return stub; }, set() { return true; }, has() { return false; },
  });
  const store = new Map<string, string>();
  const g = globalThis as any;
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, String(v)), removeItem: (k: string) => store.delete(k) };
  g.window = stub; g.document = stub; g.Image = function () { return stub; };
  g.matchMedia = () => ({ matches: false }); g.requestAnimationFrame = () => 0; g.cancelAnimationFrame = () => {};
  const warn = console.warn;
  console.warn = () => {};
  try { return { stub, ...(await import('../src/runtime.ts')) }; } finally { console.warn = warn; }
})();

/** A project for the real runtime: each node's events GML scripts, made into code blocks as the lead's toCode will. */
function realProject(events: Record<string, Record<string, string>>, scene: [string, number, number][]): Project {
  const p = structuredClone(PROJECT) as any;
  p.name = `gml real ${Math.random()}`;
  for (const o of p.objects) {
    const evs = events[o.name] ?? {};
    o.events = Object.entries(evs).map(([type, code]) => {
      const [t, param] = type.split(':');
      const r = gmlScriptToJs(code, { project: PROJECT });
      assert.deepEqual(r.problems, [], `${o.name} ${type}`);
      return { type: t, ...(param !== undefined ? { param } : {}), actions: [{ block: 'code', args: { code: r.js } }] };
    });
  }
  p.rooms[0].scene = scene.map(([name, x, y], k) => ({ id: 'c' + k, objectId: 'o-' + name.toLowerCase(), name: name + (k + 1), x, y }));
  return p;
}
/** The real Game with the wiring the lead adds: gmlFunctions spread into its gml table (under its own), filled in. */
function realGame(p: Project) {
  const errors: string[] = [];
  const logs: string[] = [];
  const game: any = new real.Game(p, real.stub, { onLog: (msg: string, kind: string) => (kind === 'error' ? errors : logs).push(msg) });
  const ctx: GmlFnContext = {
    me: () => game.curSelf,
    all: (t) => game.all(t),
    everyone: () => game.instances.filter((i: any) => i.alive),
    isCopy: (v) => game.isThing(v),
    runAs: (copy, other, fn) => { const s = game.curSelf, o = game.curOther; game.curSelf = copy; game.curOther = other; try { return fn(); } finally { game.curSelf = s; game.curOther = o; } },
    random: (a, b) => game.random(a, b),
    irandom: (a, b) => game.irandom(a, b),
    log: (t) => game.log(t, 'info'),
    now: () => game.time * 1000,
    globals: () => game.vars,
    message: (t) => game.message(t),
    playSound: (n) => game.playSound(n),
    gotoRoom: (n) => game.gotoRoom(n),
  };
  const own = { ...game.gml };
  Object.assign(game.gml, gmlFunctions(ctx), own);
  // (its create events ran as it was made, before the table had them: again, from the start)
  errors.length = 0; logs.length = 0;
  game.reported.clear();
  game.restart();
  game.dt = 1 / 60; game.realDt = 1 / 60;
  return { game, errors, logs, step: (n = 1) => { for (let k = 0; k < n; k++) game.update(); } };
}

test('real runtime', 'with: each copy as itself (x, its variables), other the one running it, put back after', () => {
  const p = realProject({
    Player: { create: 'hp = 100', step: 'with (obj_enemy) {\n  hp = 50 + x;\n  x += 1;\n  by = other.hp;\n}\nme_after = x' },
  }, [['Player', 10, 20], ['Enemy', 100, 0], ['Enemy', 200, 0]]);
  // (made in the room's order: the Enemies aren't there yet when the Player's create runs -- as in GameMaker)
  const { game, errors, step } = realGame(p);
  step(1);
  assert.deepEqual(errors, []);
  const [pl] = game.all('Player'), es = game.all('Enemy');
  assert.deepEqual(es.map((e: any) => [e.vars.hp, e.x, e.vars.by]), [[150, 101, 100], [250, 201, 100]]);
  assert.deepEqual([pl.vars.hp, pl.vars.me_after, pl.x], [100, 10, 10]);
  assert.equal(game.curSelf, null);
});
test('real runtime', 'a spawner on alarms (60 steps a second), with on the copy it made, other.id', () => {
  const p = realProject({ Spawner: { create: SPAWNER_CREATE, 'alarm:0': SPAWNER_ALARM } }, [['Spawner', 300, 200]]);
  const { game, errors, step } = realGame(p);
  assert.deepEqual(errors, []);
  assert.equal(game.all('Enemy').length, 0);
  step(62);
  assert.equal(game.all('Enemy').length, 1);
  step(61 * 3);
  const es = game.all('Enemy');
  const sp = game.all('Spawner')[0];
  assert.deepEqual([es.length, sp.vars.spawned, es.every((e: any) => e.vars.hp === 3 && e.vars.spawned_by === sp)], [3, 3, true]);
  assert.deepEqual(errors, []);
});
test('real runtime', 'an inventory with ds_list, a dialogue with ds_map, a grid with ds_grid, items as constructors', () => {
  const p = realProject({ Player: { create: `hp = 7\n${INVENTORY}` }, Enemy: { create: DIALOGUE }, Coin: { create: GRID }, Bullet: { create: ITEMS } }, [['Player', 0, 0], ['Enemy', 0, 0], ['Coin', 0, 0], ['Bullet', 0, 0]]);
  const { game, errors, logs } = realGame(p);
  assert.deepEqual(errors, []);
  const v = (n: string) => game.all(n)[0].vars;
  assert.deepEqual([v('Player').inventory, v('Player').hp, v('Player').first], [['apple', 'shield', 'sword'], 10, 'apple']);
  assert.ok(logs.includes('0: sword'), JSON.stringify(logs));
  assert.deepEqual([v('Enemy').text, v('Enemy').walked], ['NPC: Hello, traveller! (3 lines)', 'gbq']);
  assert.deepEqual([v('Coin').open_cells, v('Coin').walls], [24, 24]);
  assert.deepEqual([v('Bullet').total, v('Bullet').left], [63, 6]);
});
test('real runtime', 'a method made in Create is called from Step; x, image_angle and score are the copy’s and the game’s', () => {
  const p = realProject({
    Player: { create: 'hp = 10\nfunction hurt(n) { hp -= n; return hp }', step: 'hurt(1)\nx += 2\nimage_angle += 90\nscore += 1' },
  }, [['Player', 0, 0]]);
  const { game, errors, step } = realGame(p);
  step(3);
  const pl = game.all('Player')[0];
  assert.deepEqual(errors, []);
  assert.deepEqual([pl.vars.hp, pl.x, pl.angle % 360, game.score], [7, 6, 270, 3]);
});
test('real runtime', 'a GML script’s line that can’t be translated stops it with its line in the console', () => {
  const p = structuredClone(PROJECT) as any;
  p.name = `gml bad ${Math.random()}`;
  const r = gmlScriptToJs('a = 1\nb = = 2\nc = 3');
  p.objects[0].events = [{ type: 'create', actions: [{ block: 'code', args: { code: r.js } }] }];
  p.rooms[0].scene = [{ id: 'c1', objectId: 'o-player', name: 'Player1', x: 0, y: 0 }];
  const { game, errors } = realGame(p);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /GML line 2/);
  assert.deepEqual([game.all('Player')[0].vars.a, 'c' in game.all('Player')[0].vars], [1, false]);
});
test('real runtime', 'the runtime spreads every one of gmlFunctions into its gml table, its own still there', () => {
  const p = structuredClone(PROJECT) as any;
  p.name = `gml own ${Math.random()}`;
  const game: any = new real.Game(p, real.stub, {});
  assert.deepEqual(GML_FUNCTION_NAMES.filter((n) => !(n in game.gml)), []);
  for (const own of ['point_direction', 'instance_destroy', 'choose', 'keyboard_check']) assert.equal(typeof game.gml[own], 'function', own);
});
test('real runtime', 'PocketForge’s own code still has random(a, b) and irandom(a, b) with the table spread in', () => {
  const p = structuredClone(PROJECT) as any;
  p.name = `gml rnd ${Math.random()}`;
  p.objects[0].events = [{ type: 'create', actions: [{ block: 'code', args: { code: 'self.vars.r = random(10, 11); self.vars.i = irandom(5, 5);' } }] }];
  p.rooms[0].scene = [{ id: 'c1', objectId: 'o-player', name: 'Player1', x: 0, y: 0 }];
  const { game, errors } = realGame(p);
  const v = game.all('Player')[0].vars;
  assert.deepEqual(errors, []);
  assert.ok(v.r >= 10 && v.r < 11 && v.i === 5, JSON.stringify(v));
});

// ------------------------------------------------------------
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
const by = Object.entries(counts).map(([g, n]) => `${g} ${n}`).join(' · ');
console.log(`🎮 gml scripts: all ${passed} tests passed (${by})`);
