// scripts/test-playtest.mts
// ------------------------------------------------------------
// 🤖 Tests for the offline playtester (src/playtest), without a browser:
//   npx tsx scripts/test-playtest.mts
//
// The runtime's own Game plays (its page a stand-in, as scripts/test-rules.mts has it: nothing drawn, no sound).
// Small games, each with what the playtester should find -- and what it shouldn't:
//   1. 🗺 THE MAP: a flag walled in (found, its fix moves it where it can be reached); a flag reachable (not found); a
//      corridor just as wide as the player (not found -- it fits); a player too big for the way (found, and said so).
//   2. 🏁 RULES: a win rule needing nodes never placed or made (found; its fix places one) -- but made by code
//      (not found); a room with no way out when the next is needed (found) -- and with a door (not found); lives with
//      none; a room nothing leads to.
//   3. ▶ PLAYING: an event that throws (found with its node and event); a game won by walking right (seeking wins
//      it, pressing → as its controls read); a falling copy (found, with a fix); lost standing still; a platformer's
//      controls (→ ← run, Space jumps); nothing moves the player (it says so, and seeks by setting its place).
//   4. NEVER CHANGES THE PROJECT: its JSON the same before and after; nothing it kept on the device left behind.
//   5. EVERY FIX passes the operations layer's check (ops/index.ts checkOps); the same seed, the same report; the
//      async playtest says how far it is and can be cancelled.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { register } from 'node:module';
import type { EventDef, ObjectDef, Project, TileLayer, WinLoseRules } from '../src/types.ts';

// (the sheet brings its .css in, as Vite does: an empty module here)
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true }; return next(url, ctx); }')}`);

let passed = 0;
const failures: string[] = [];
const queue: { name: string; fn: () => void | Promise<void> }[] = [];
function test(name: string, fn: () => void | Promise<void>) { queue.push({ name, fn }); }

// ---- the stand-in page (as scripts/test-rules.mts) ----
const stub: any = new Proxy(function () {}, {
  get(_t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k === 'then') return undefined; if (k === Symbol.iterator) return function* () {}; if (k === 'length') return 0; return stub; },
  apply() { return stub; }, construct() { return stub; }, set() { return true; }, has() { return false; },
});
const store = new Map<string, string>();
const g = globalThis as any;
g.localStorage = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, String(v)), removeItem: (k: string) => store.delete(k),
  key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; },
};
g.window = stub; g.document = stub; g.Image = function () { return stub; };
g.matchMedia = () => ({ matches: false }); g.requestAnimationFrame = () => 0; g.cancelAnimationFrame = () => {};
const warn = console.warn;
console.warn = () => {};
const PT = await import('../src/playtest/index.ts');
const { checkOps } = await import('../src/ops/index.ts');
console.warn = warn;
const page = () => stub as HTMLCanvasElement;

// ---- small games ----
const sprite = (emoji = '🙂', w = 40, h = 40) => ({ shape: 'emoji' as const, emoji, color: '#fff', w, h });
const node = (name: string, extra: Partial<ObjectDef> = {}, events: EventDef[] = []): ObjectDef => ({ id: 'o-' + name, name, sprite: sprite(), events, ...extra });
const code = (text: string): EventDef['actions'][number] => ({ block: 'code', args: { code: text } });
/** 🧍 A hero walked by the arrow keys (🏃 Top-down movement), stopped by walls. */
const hero = (extra: Partial<ObjectDef> = {}) => node('Hero', { sprite: sprite('🧍'), playable: true, solidTiles: true, behaviours: [{ id: 'topDown', settings: {} }], ...extra });
const flag = () => node('Flag', { sprite: sprite('🚩') });
const WALL = { id: 't-wall', name: 'Wall', color: '#888', solid: true };
/** Walls as a picture: '#' a wall, '.' none, a row a string (40 px cells). */
function tiles(rows: string[]): TileLayer {
  const cells: Record<string, string> = {};
  rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') cells[`${c},${r}`] = 't-wall'; }));
  return { size: 40, cells };
}
interface RoomSpec { scene: [ObjectDef, number, number][]; tiles?: TileLayer; rules?: WinLoseRules; name?: string }
function game(objects: ObjectDef[], rooms: RoomSpec[], extra: Partial<Project> = {}): Project {
  return {
    format: 'pocketforge', version: 1, name: `playtest test ${Math.random()}`, settings: { width: 800, height: 600, background: '#000', showScore: true },
    objects, assets: [], tiles: [WALL], ...extra,
    rooms: rooms.map((r, k) => ({
      id: `r${k}`, name: r.name ?? `Level ${k + 1}`, ...(r.rules ? { rules: r.rules } : {}), ...(r.tiles ? { tiles: r.tiles } : {}),
      scene: r.scene.map(([o, x, y], i) => ({ id: `i${k}-${i}`, objectId: o.id, x, y })),
    })),
  } as unknown as Project;
}
const reachFlag: WinLoseRules = { win: [{ kind: 'reach', what: 'Flag' }], lose: [] };
const quick = { page, seconds: 6 };
const has = (r: ReturnType<typeof PT.playtestNow>, rule: string) => r.findings.filter((f) => f.rule === `playtest.${rule}`);
const rulesOf = (r: ReturnType<typeof PT.playtestNow>) => r.findings.map((f) => f.rule.replace('playtest.', '')).join(', ');

// ------------------------------------------------------------
// 1. THE MAP
// ------------------------------------------------------------
test('a flag walled in: found on the map (a problem: the room can’t be won), its fix moves it where the hero can get', () => {
  const h = hero(), f = flag();
  const p = game([h, f], [{
    scene: [[h, 60, 60], [f, 480, 240]], rules: reachFlag,
    tiles: tiles(['', '', '', '', '', '', '', '', '', '', '', '', '', '', ''].map((_, r) => r === 5 || r === 7 ? '...........###' : r === 6 ? '...........#.#' : '')),
  }]);
  const r = PT.playtestNow(p, { ...quick, strategies: [] });
  const u = has(r, 'unreachable');
  assert.equal(u.length, 1, rulesOf(r));
  assert.equal(u[0].level, 'error');
  assert.equal(u[0].where.node, 'o-Flag');
  assert.equal(u[0].where.room, 'r0');
  assert.match(u[0].text, /🚩 Flag can’t be reached in Level 1: solid tiles close it in/);
  const ops = u[0].fix!.ops!;
  assert.equal(ops[0].op, 'copy.move');
  assert.ok(checkOps(p, ops).ok, 'its fix passes the operations layer');
});

test('a flag reachable (round a wall): nothing found on the map -- and seeking wins it', () => {
  const h = hero(), f = flag();
  const p = game([h, f], [{
    scene: [[h, 60, 260], [f, 600, 260]], rules: reachFlag,
    tiles: tiles(['', '', '', '', '......#', '......#', '......#', '......#', '......#', '......#', '......#']),
  }]);
  const r = PT.playtestNow(p, { ...quick, strategies: ['seek'], seconds: 15 });
  assert.equal(has(r, 'unreachable').length, 0, rulesOf(r));
  assert.equal(has(r, 'never-wins').length, 0);
  const seek = r.rooms[0].runs.find((x) => x.strategy === 'seek')!;
  assert.equal(seek.outcome, 'won', seek.words);
  assert.match(seek.words, /won at .*: the player touching the 🚩 Flag/);
});

test('a corridor exactly as wide as the player: it fits (not found); a player too big for it: found, and said so', () => {
  // (a corridor one cell high from the open left of the room to its right edge, walls above and below it)
  const corridor = ['.....###############', '....................', '.....###############'];
  const f = flag();
  const fits = hero();
  const a = PT.playtestNow(game([fits, f], [{ scene: [[fits, 40, 300], [f, 720, 40]], rules: reachFlag, tiles: tiles(corridor) }]), { ...quick, strategies: ['seek'], seconds: 12 });
  assert.equal(has(a, 'unreachable').length, 0, rulesOf(a));
  assert.equal(has(a, 'squeeze').length, 1, 'a squeeze: it fits lined up to the pixel');
  // (and playing, steering by the keys, it doesn't line up: it gets stuck at the corridor's mouth -- what a player finds too)
  assert.match(a.rooms[0].runs[0].words, /gave up on 🚩 Flag \(stuck at/);
  const roomy = PT.playtestNow(game([fits, f], [{ scene: [[fits, 40, 300], [f, 720, 40]], rules: reachFlag, tiles: tiles(['.....###############', '....................', '....................', '.....###############']) }]), { ...quick, strategies: ['seek'], seconds: 12 });
  assert.equal(has(roomy, 'squeeze').length, 0, rulesOf(roomy));
  assert.equal(roomy.rooms[0].runs[0].outcome, 'won', roomy.rooms[0].runs[0].words);
  const big = hero({ sprite: sprite('🧍', 60, 60) });
  const b = PT.playtestNow(game([big, f], [{ scene: [[big, 40, 300], [f, 720, 40]], rules: reachFlag, tiles: tiles(corridor) }]), { ...quick, strategies: [] });
  const u = has(b, 'unreachable');
  assert.equal(u.length, 1, rulesOf(b));
  assert.match(u[0].text, /too big to get through \(60×60/);
});

// ------------------------------------------------------------
// 2. RULES
// ------------------------------------------------------------
test('a win rule needing nodes never placed: found (a problem), its fix places one; made by code: not found', () => {
  const h = hero(), coin = node('Coin', { sprite: sprite('🪙') });
  const rules: WinLoseRules = { win: [{ kind: 'clear', who: 'Coin' }], lose: [] };
  const p = game([h, coin], [{ scene: [[h, 100, 100]], rules }]);
  const r = PT.playtestNow(p, { ...quick, strategies: ['still'] });
  const n = has(r, 'never-wins');
  assert.equal(n.length, 1, rulesOf(r));
  assert.equal(n[0].level, 'error');
  assert.match(n[0].text, /no 🪙 Coin is placed in Level 1, and nothing there makes one/);
  assert.equal(n[0].fix!.ops![0].op, 'copy.place');
  assert.ok(checkOps(p, n[0].fix!.ops!).ok);
  // made by a block, or by code
  const maker = node('Spawner', {}, [{ type: 'create', actions: [{ block: 'spawn', args: { object: 'Coin', x: 300, y: 300 } }] }]);
  const q = PT.playtestNow(game([h, coin, maker], [{ scene: [[h, 100, 100], [maker, 0, 0]], rules }]), { ...quick, strategies: [] });
  assert.equal(has(q, 'never-wins').length, 0, rulesOf(q));
  const coder = node('Spawner', {}, [{ type: 'timer', param: '1', actions: [code('instance_create_layer(10, 10, "Instances", Coin);')] }]);
  const c = PT.playtestNow(game([h, coin, coder], [{ scene: [[h, 100, 100], [coder, 0, 0]], rules }]), { ...quick, strategies: [] });
  assert.equal(has(c, 'never-wins').length, 0, 'GameMaker’s way, the node’s name as a word');
});

test('a room with no way out when the next is needed: found; with a door to the next: not found', () => {
  const h = hero();
  const p = game([h], [{ scene: [[h, 100, 100]] }, { scene: [[h, 100, 100]] }]);
  const r = PT.playtestNow(p, { ...quick, strategies: [] });
  const w = has(r, 'no-way-out');
  assert.equal(w.length, 1, rulesOf(r));
  assert.equal(w[0].where.room, 'r0');
  assert.equal(w[0].level, 'error');
  assert.equal(w[0].fix!.workflow, 'pf.win-lose');
  assert.equal(has(r, 'never-reached').length, 1, 'and nothing leads to Level 2');
  const door = node('Door', { sprite: sprite('🚪') }, [{ type: 'collision', param: 'Hero', actions: [{ block: 'nextRoom', args: { how: '' } }] }]);
  const q = PT.playtestNow(game([h, door], [{ scene: [[h, 100, 100], [door, 600, 100]] }, { scene: [[h, 100, 100]] }]), { ...quick, strategies: ['seek'] });
  assert.equal(has(q, 'no-way-out').length, 0, rulesOf(q));
  assert.equal(has(q, 'never-reached').length, 0);
  const seek = q.rooms[0].runs.find((x) => x.strategy === 'seek')!;
  assert.equal(seek.outcome, 'left', seek.words);
  assert.match(seek.words, /left for Level 2/);
});

test('lose rules that can’t fire (lives with none) and win rules at once; its fixes pass the check', () => {
  const h = hero();
  const p = game([h], [{ scene: [[h, 100, 100]], rules: { win: [{ kind: 'score', value: 0 }], lose: [{ kind: 'lives' }] } }]);
  const r = PT.playtestNow(p, { ...quick, strategies: [] });
  const l = has(r, 'no-lives');
  assert.equal(l.length, 1, rulesOf(r));
  assert.ok(checkOps(p, l[0].fix!.ops!).ok);
  assert.equal(has(r, 'wins-at-once').length, 1);
});

// ------------------------------------------------------------
// 3. PLAYING
// ------------------------------------------------------------
test('an event that throws: found, with its node and its event', () => {
  const h = hero();
  const bad = node('Gremlin', { sprite: sprite('👺') }, [{ type: 'create', actions: [] }, { type: 'step', actions: [code('const x = null; x.boom = 1;')] }]);
  const r = PT.playtestNow(game([h, bad], [{ scene: [[h, 100, 100], [bad, 300, 300]] }]), { ...quick, strategies: ['still'] });
  const t = has(r, 'throws');
  assert.equal(t.length, 1, rulesOf(r));
  assert.equal(t[0].level, 'error');
  assert.deepEqual({ node: t[0].where.node, event: t[0].where.event, room: t[0].where.room }, { node: 'o-Gremlin', event: 1, room: 'r0' });
  assert.match(t[0].text, /👺 Gremlin’s “🔁 Every frame” event throws an error: “.*null/);
});

test('a game won by walking right: seeking presses → (its controls, learned) and wins it; standing still doesn’t', () => {
  const h = node('Hero', { sprite: sprite('🧍'), playable: true }, [{ type: 'step', actions: [code('if (game.keyHeld("Right")) self.x += 4;\nif (game.keyHeld("Left")) self.x -= 4;')] }]);
  const f = flag();
  const r = PT.playtestNow(game([h, f], [{ scene: [[h, 40, 300], [f, 700, 300]], rules: reachFlag }]), { ...quick, seconds: 10 });
  const room = r.rooms[0];
  assert.equal(room.player, 'Hero');
  assert.match(room.controls, /→ ← move it/);
  const still = room.runs.find((x) => x.strategy === 'still')!, seek = room.runs.find((x) => x.strategy === 'seek')!;
  assert.equal(still.outcome, 'played');
  assert.equal(seek.outcome, 'won', seek.words);
  assert.ok(seek.at > 2 && seek.at < 4, `it walked there: 660 px at 4 px a frame is 2.75 s (${seek.at})`);
  assert.ok(seek.msMean >= 0 && seek.frames > 100);
});

test('a falling copy: found (it never leaves the room’s count), with a fix that passes the check', () => {
  const h = hero();
  const apple = node('Apple', { sprite: sprite('🍎') }, [{ type: 'create', actions: [code('self.gravity = 0.5;')] }]);
  const p = game([h, apple], [{ scene: [[h, 100, 100], [apple, 400, 100]] }]);
  const r = PT.playtestNow(p, { ...quick, strategies: ['still'] });
  const f = has(r, 'falls-out');
  assert.equal(f.length, 1, rulesOf(r));
  assert.equal(f[0].where.node, 'o-Apple');
  assert.match(f[0].text, /A 🍎 Apple left Level 1 and kept going/);
  assert.ok(checkOps(p, f[0].fix!.ops!).ok);
  // destroyed as it leaves: not found
  const tidy = node('Apple', { sprite: sprite('🍎') }, [{ type: 'create', actions: [code('self.gravity = 0.5;')] }, { type: 'offscreen', actions: [{ block: 'destroySelf', args: {} }] }]);
  const q = PT.playtestNow(game([h, tidy], [{ scene: [[h, 100, 100], [tidy, 400, 100]] }]), { ...quick, strategies: ['still'] });
  assert.equal(has(q, 'falls-out').length, 0, rulesOf(q));
});

test('lost standing still: a spider that chases the hero; and the hero’s end is told', () => {
  const h = hero({ events: [{ type: 'collision', param: 'Spider', actions: [{ block: 'destroySelf', args: {} }] }] });
  const spider = node('Spider', { sprite: sprite('🕷️') }, [{ type: 'step', actions: [{ block: 'moveTowardObject', args: { object: 'Hero', speed: 3 } }] }]);
  const r = PT.playtestNow(game([h, spider], [{ scene: [[h, 100, 100], [spider, 300, 100]], rules: { win: [{ kind: 'time', value: 30 }], lose: [{ kind: 'clear' }] } }]), { ...quick, strategies: ['still'] });
  const l = has(r, 'lost-standing');
  assert.equal(l.length, 1, rulesOf(r));
  assert.match(l[0].text, /Standing still, Level 1 was lost at \d\.\d s -- almost at once: none of the player left/);
});

test('a platformer’s controls are learned (→ ← run, Space jumps); nothing that moves the player: said, and seeking sets its place', () => {
  const runner = node('Runner', { sprite: sprite('🏃'), playable: true, behaviours: [{ id: 'platformer', settings: {} }] });
  const floor = tiles(Array.from({ length: 15 }, (_, r) => (r === 12 ? '#'.repeat(20) : '')));
  const a = PT.playtestNow(game([runner], [{ scene: [[runner, 100, 400]], tiles: floor }]), { ...quick, strategies: [] });
  assert.match(a.rooms[0].controls, /→ ← run, (Space|↑) jumps/);
  const statue = node('Statue', { sprite: sprite('🗿'), playable: true });
  const f = flag();
  const b = PT.playtestNow(game([statue, f], [{ scene: [[statue, 100, 100], [f, 500, 100]], rules: reachFlag }]), { ...quick, strategies: ['seek'] });
  assert.match(b.rooms[0].controls, /nothing I pressed moved it/);
  assert.equal(has(b, 'no-controls').length, 1, rulesOf(b));
  assert.equal(has(b, 'no-controls')[0].fix!.workflow, 'pf.player-controls');
  const seek = b.rooms[0].runs[0];
  assert.equal(seek.outcome, 'won', seek.words);
  assert.match(seek.words, /its place set by me/);
});

test('a clear rule whose coins stay when touched: seeking finds it (touched, and it stayed)', () => {
  const h = hero();
  const coin = node('Coin', { sprite: sprite('🪙', 30, 30) });
  const r = PT.playtestNow(game([h, coin], [{ scene: [[h, 100, 100], [coin, 300, 100]], rules: { win: [{ kind: 'clear', who: 'Coin' }], lose: [] } }]), { ...quick, strategies: ['seek'] });
  const n = has(r, 'not-collected');
  assert.equal(n.length, 1, rulesOf(r));
  assert.equal(n[0].fix!.workflow, 'pf.collectibles');
});

test('a reach rule whose mover isn’t 🎮 Playable (it moves by the joystick block): found, its fix ticks Playable', () => {
  const ant = node('Ant', { sprite: sprite('🐜') }, [{ type: 'step', actions: [{ block: 'joystick', args: { speed: 4 } }] }]);
  const f = flag();
  const p = game([ant, f], [{ scene: [[ant, 100, 100], [f, 500, 100]], rules: reachFlag }]);
  const r = PT.playtestNow(p, { ...quick, strategies: ['seek'] });
  const n = has(r, 'never-wins');
  assert.equal(n.length, 1, rulesOf(r));
  assert.match(n[0].text, /🐜 Ant moves by the controls, but isn’t ticked Playable/);
  assert.deepEqual(n[0].fix!.ops, [{ op: 'node.flag', node: { id: 'o-Ant' }, flag: 'playable', value: true }]);
  assert.ok(checkOps(p, n[0].fix!.ops!).ok);
  assert.equal(r.rooms[0].player, 'Ant', 'the controls move it: it’s taken as the player');
});

test('the templates: a car’s steering, a runner’s jump, a platformer whose snails fall into a pit for good', async () => {
  const T = await import('../src/samples/templates.ts');
  const car = PT.playtestNow(T.racer(), { page, seconds: 2, strategies: [] });
  // (🛡 Tank drive, pointed: push the stick the way to go, whichever way the car faces -- Joshua's, 2026-12-01)
  assert.match(car.rooms[0].controls, /→ ← ↑ ↓ \(and WASD\) move it/);
  const run = PT.playtestNow(T.runner(), { page, seconds: 2, strategies: ['seek'] });
  assert.match(run.rooms[0].controls, /Space makes it jump/);
  assert.equal(run.rooms[0].runs[0].outcome, 'skipped');
  assert.equal(has(run, 'no-controls').length, 0, 'a jump is a control');
  const plat = PT.playtestNow(T.platformer(), { page, seconds: 6, strategies: ['still'] });
  assert.match(plat.rooms[0].controls, /→ ← run, Space jumps/);
  const snail = has(plat, 'falls-out');
  assert.equal(snail.length, 1, rulesOf(plat));
  assert.match(snail[0].text, /🐌 Snail/);
});

test('the racer: driven by 🛡 Tank drive (pointed), the grass slowing it after the drive, and its laps counted to 3 of 3, not 4', async () => {
  const T = await import('../src/samples/templates.ts');
  const p = T.racer();
  const car = p.objects.find((o) => o.name === 'Car')!;
  const step = car.events.find((e) => e.type === 'step')!.actions;
  assert.deepEqual(step[0], { ...step[0], block: 'tankDrive', args: { stick: 'left', speed: 5, turn: 6, mode: 'auto' } });
  const grass = step.findIndex((a) => a.block === 'code' && /Road/.test(String(a.args.code)));
  assert.ok(grass > 0, 'the grass after the drive (which sets the speed afresh each frame)');
  assert.equal(step.filter((a) => a.block === 'steerJoystick').length, 0);
  // the checkpoint code, run as the game runs it: round the track three times (0 the start line, then 1, 2, 3)
  const code = String(car.events.find((e) => e.type === 'collision')!.actions[0].args.code);
  const run = new Function('self', 'other', 'game', code) as (s: unknown, o: unknown, g: unknown) => void;
  const self = { vars: { next: 0, lap: 1, started: false } as Record<string, unknown> };
  const wins: string[] = [], said: string[] = [], laps: number[] = [];
  const game = { time: 30, win: (t: string) => wins.push(t), message: (t: string) => said.push(t) };
  for (const n of [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1]) { run(self, { vars: { n } }, game); laps.push(Number(self.vars.lap)); }
  assert.equal(Math.max(...laps), 3, `never past 3 of 3 (${laps.join(' ')})`);
  assert.deepEqual(said, ['Lap 2 of 3', 'Lap 3 of 3']);
  assert.equal(wins.length, 1);
  assert.match(wins[0], /3 laps in 30 s/);
});

// ------------------------------------------------------------
// 4. NEVER CHANGES THE PROJECT
// ------------------------------------------------------------
test('a playtest never changes the project (its JSON the same before and after), and leaves nothing on the device', () => {
  const h = hero({ vars: [{ name: 'hp', value: 3, saved: true }] });
  const f = flag();
  const painter = node('Painter', {}, [{ type: 'timer', param: '0.5', actions: [code('game.setTile(20, 20, "Wall"); game.score += 1;')] }]);
  const p = game([h, f, painter], [
    { scene: [[h, 60, 60], [f, 600, 60], [painter, 0, 0]], rules: { win: [{ kind: 'score', value: 3 }], lose: [] }, tiles: tiles(['', '....#']) },
    { scene: [[h, 60, 60]], rules: reachFlag },
  ], { settings: { width: 800, height: 600, background: '#000', showScore: true, saveScore: true, bestScore: true }, globals: [{ name: 'gold', value: 1, saved: true }] } as any);
  (p as any).scene = undefined;
  delete (p as any).scene;
  const before = JSON.stringify(p);
  const kept = new Set(store.keys());
  PT.playtestNow(p, { page, seconds: 4 });
  assert.equal(JSON.stringify(p), before);
  assert.deepEqual([...store.keys()].filter((k) => !kept.has(k)), [], 'nothing kept on the device');
  // an older project, its one scene: read, not moved into a room
  const old = { ...game([h], [{ scene: [] }]), rooms: undefined, scene: [{ id: 'c1', objectId: 'o-Hero', x: 10, y: 10 }] } as unknown as Project;
  const was = JSON.stringify(old);
  PT.playtestNow(old, { page, seconds: 1, strategies: ['still'] });
  assert.equal(JSON.stringify(old), was);
});

// ------------------------------------------------------------
// 5. FIXES, THE SAME SEED, ASYNC
// ------------------------------------------------------------
test('every fix it offers passes the operations layer’s check; the same seed gives the same report', () => {
  const h = hero(), f = flag(), coin = node('Coin', { sprite: sprite('🪙') });
  const apple = node('Apple', { sprite: sprite('🍎') }, [{ type: 'create', actions: [code('self.gravity = 0.5;')] }]);
  const p = game([h, f, coin, apple], [
    { scene: [[h, 60, 60], [f, 480, 240], [apple, 300, 50]], rules: { win: [{ kind: 'reach', what: 'Flag' }, { kind: 'clear', who: 'Coin' }], lose: [{ kind: 'lives' }, { kind: 'health' }] }, tiles: tiles(['', '', '', '', '', '...........###', '...........#.#', '...........###']) },
    { scene: [[h, 60, 60]] },
    { scene: [[h, 60, 60]] },
  ]);
  const a = PT.playtestNow(p, { page, seconds: 5, seed: 7 });
  assert.ok(a.findings.length >= 5, rulesOf(a));
  for (const f of a.findings) if (f.fix?.ops) assert.ok(checkOps(p, f.fix.ops).ok, `${f.rule}: ${JSON.stringify(f.fix.ops)}`);
  const levels = a.findings.map((f) => f.level);
  assert.deepEqual(levels, [...levels].sort((x, y) => ['error', 'warning', 'tip'].indexOf(x) - ['error', 'warning', 'tip'].indexOf(y)), 'problems first');
  const b = PT.playtestNow(p, { page, seconds: 5, seed: 7 });
  const strip = (r: typeof a) => JSON.stringify({ ...r, ms: 0, rooms: r.rooms.map((x) => ({ ...x, runs: x.runs.map((y) => ({ ...y, msMean: 0, msMost: 0 })) })), findings: r.findings.filter((f) => f.rule !== 'playtest.spike' && f.rule !== 'playtest.slow') });
  assert.equal(strip(a), strip(b));
});

test('async: it says how far it is (0 to 1), and stops soon after it’s cancelled, with what it found', async () => {
  const h = hero(), f = flag();
  const p = game([h, f], [{ scene: [[h, 60, 60], [f, 600, 400]], rules: reachFlag }, { scene: [[h, 60, 60]], rules: reachFlag }]);
  const seen: number[] = [];
  const full = await PT.playtest(p, { page, seconds: 3, onProgress: (x) => seen.push(x.done) });
  assert.ok(seen.length > 10);
  assert.ok(seen.every((x, i) => x >= 0 && x <= 1 && (i === 0 || x >= seen[i - 1])), 'it only goes up');
  assert.equal(full.cancelled, false);
  assert.equal(full.rooms.length, 2);
  const signal = { aborted: false };
  let texts = 0;
  const cut = await PT.playtest(p, { page, seconds: 30, signal, onProgress: () => { if (++texts > 5) signal.aborted = true; } });
  assert.equal(cut.cancelled, true);
  assert.ok(cut.rooms.length <= 1);
  assert.match(cut.did, /until it was cancelled/);
});

test('only the rooms asked for; the words of its levels; what it can’t tell', () => {
  const h = hero();
  const p = game([h], [{ scene: [[h, 100, 100]], name: 'Start' }, { scene: [[h, 100, 100]], name: 'Boss' }]);
  const r = PT.playtestNow(p, { page, seconds: 1, rooms: ['boss'] });
  assert.deepEqual(r.rooms.map((x) => x.name), ['Boss']);
  assert.deepEqual(r.rooms[0].runs.map((x) => x.strategy), ['still', 'wander', 'seek']);
  assert.equal(PT.LEVEL_WORDS.error.one, 'problem');
  assert.equal(PT.LEVEL_WORDS.tip.one, 'note');
  assert.ok(r.limits.some((l) => /fun/.test(l)));
  assert.match(r.did, /It played Boss 3 ways .* for 1 s each/);
});

// ------------------------------------------------------------
// 6. THE SHEET, on a stand-in page of its own (a few elements: enough for ui.ts's h(), sheet() and mount())
// ------------------------------------------------------------
class FakeNode { parentElement: FakeEl | null = null; remove() { this.parentElement?.removeChild(this); } get textContent(): string { return ''; } }
class FakeText extends FakeNode { constructor(public data: string) { super(); } override get textContent() { return this.data; } }
class FakeEl extends FakeNode {
  children: FakeNode[] = []; attrs: Record<string, string> = {}; listeners: Record<string, ((e: unknown) => void)[]> = {};
  style: Record<string, unknown> = { setProperty() {} }; className = ''; hidden = false; disabled = false; open = false;
  constructor(public tagName: string) { super(); }
  get classList() { const el = this; return { add: (c: string) => { if (!el.className.split(' ').includes(c)) el.className += ` ${c}`; }, remove: (c: string) => { el.className = el.className.split(' ').filter((x) => x !== c).join(' '); }, contains: (c: string) => el.className.split(' ').includes(c) }; }
  setAttribute(k: string, v: string) { this.attrs[k] = String(v); }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  addEventListener(t: string, f: (e: unknown) => void) { (this.listeners[t] ??= []).push(f); }
  removeEventListener() {}
  click() { if (!this.disabled) for (const f of this.listeners.click ?? []) f({ target: this }); }
  appendChild<T extends FakeNode>(c: T) { c.parentElement?.removeChild(c); c.parentElement = this; this.children.push(c); return c; }
  append(...cs: (FakeNode | string)[]) { for (const c of cs) this.appendChild(typeof c === 'string' ? new FakeText(c) : c); }
  removeChild(c: FakeNode) { this.children = this.children.filter((x) => x !== c); c.parentElement = null; }
  replaceChildren(...cs: (FakeNode | string)[]) { for (const c of this.children) c.parentElement = null; this.children = []; this.append(...cs); }
  override get textContent(): string { return this.children.map((c) => c.textContent).join(''); }
  set textContent(v: string) { this.replaceChildren(String(v)); }
  all(): FakeEl[] { return this.children.flatMap((c) => (c instanceof FakeEl ? [c, ...c.all()] : [])); }
  role(r: string) { return this.all().filter((e) => e.attrs['data-role'] === r); }
  querySelectorAll(tag: string) { return this.all().filter((e) => e.tagName === tag); }
  getContext() { return stub; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0 }; }
  setPointerCapture() {}
}

test('the sheet: ▶ Run plays it, says how far, and shows what it found -- each with 📍 Go there and its fix, wired to the editor', async () => {
  const fakeDoc = { body: new FakeEl('body'), createElement: (t: string) => new FakeEl(t), createTextNode: (t: string) => new FakeText(t), addEventListener() {}, removeEventListener() {}, hidden: false };
  const was = { document: g.document, Node: g.Node };
  g.document = fakeDoc; g.Node = FakeNode;
  try {
    const { openPlaytest } = await import('../src/playtest/playtestSheet.ts');
    const h = hero(), f = flag();
    const bad = node('Gremlin', { sprite: sprite('👺') }, [{ type: 'step', actions: [code('null.boom();')] }]);
    const p = game([h, f, bad], [
      { scene: [[h, 60, 60], [f, 480, 240], [bad, 300, 400]], rules: reachFlag, tiles: tiles(['', '', '', '', '', '...........###', '...........#.#', '...........###']) },
      { scene: [[h, 60, 60]], rules: reachFlag, name: 'Level 2' },
    ]);
    const before = JSON.stringify(p);
    const fixed: { ops: unknown[]; label: string }[] = [], went: unknown[] = [], flows: string[] = [];
    const close = openPlaytest({
      project: () => p, roomNow: () => 'r0',
      goTo: (w) => { went.push(w); }, fix: async (ops, label) => { fixed.push({ ops, label }); return true; }, workflow: (id) => { flows.push(id); },
    });
    const sheetEl = fakeDoc.body.children[0] as FakeEl;
    const role = (r: string) => sheetEl.role(r);
    assert.equal(role('playtest-rooms-here').length, 1, 'This room offered');
    assert.match(role('playtest-rooms-here')[0].textContent, /This room · Level 1/);
    assert.equal(role('playtest-limits').length, 1, 'what it can’t tell, before it runs');
    role('playtest-time-10')[0].click();
    assert.equal(role('playtest-time-10')[0].getAttribute('aria-pressed'), 'true');
    role('playtest-run')[0].click();
    assert.equal(role('playtest-cancel')[0].hidden, false, 'its Cancel shows while it runs');
    for (let i = 0; i < 2000 && role('playtest-cancel')[0].hidden === false; i++) await new Promise((r) => setTimeout(r, 2));
    assert.equal(role('playtest-cancel')[0].hidden, true, 'done');
    assert.match(role('playtest-run')[0].textContent, /Run again/);
    const cards = role('playtest-finding');
    assert.ok(cards.length >= 2, `${cards.length} findings`);
    assert.match(role('playtest-summary')[0].textContent, /problem/);
    const throws = cards.find((c) => /Gremlin/.test(c.textContent))!;
    assert.ok(throws, 'the event that throws');
    const flagCard = cards.find((c) => /🚩 Flag can’t be reached/.test(c.textContent))!;
    flagCard.role('playtest-fix')[0].click();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(fixed.length, 1);
    assert.equal((fixed[0].ops[0] as { op: string }).op, 'copy.move');
    assert.match(flagCard.role('playtest-fix')[0].textContent, /Done/);
    assert.equal(role('playtest-did').length, 1, 'what it did');
    assert.match(role('playtest-did')[0].textContent, /The player: Hero/);
    throws.role('playtest-goto')[0].click();
    assert.deepEqual(went, [{ room: 'r0', node: 'o-Gremlin', event: 0 }]);
    assert.equal(fakeDoc.body.children.length, 0, 'Go there closes the sheet');
    assert.equal(JSON.stringify(p), before, 'the project as it was');
    // opened again: the last report is there
    openPlaytest({ project: () => p, roomNow: () => 'r0', goTo: () => {}, fix: async () => true, workflow: () => {} });
    assert.ok((fakeDoc.body.children[0] as FakeEl).role('playtest-finding').length >= 2, 'the last report, shown again');
    void close;
  } finally { g.document = was.document; g.Node = was.Node; }
});

// ------------------------------------------------------------
for (const t of queue) {
  try { await t.fn(); passed++; } catch (err) { failures.push(`✖ ${t.name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ') ?? err}`); }
}
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n🤖 playtest: ${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🤖 playtest: all ${passed} tests passed`);
