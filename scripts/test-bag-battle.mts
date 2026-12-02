// scripts/test-bag-battle.mts
// ------------------------------------------------------------
// ⚔️ Tests for the Battle Bag presets (⏳ Bag spawner, ✨ Merge levels, 🚶 Lane fighter, 🌊 Wave director, 🎲 Summon
// tray, 🗑 Trash, 📊 Totals and card, 🏰 Base) and the ready battle room (samples/bagBattle.ts), without a browser:
//   npx tsx scripts/test-bag-battle.mts
//
//  1. THE WORDS: the waves and the abilities read from their words.
//  2. THE REAL RUNTIME (runtime.ts's own Game, its page stubbed), on addBagBattle's room: it starts with no errors and
//     its starters; a weapon touching a troop sends a unit; twins merge a level up; units fight and a foe out pays,
//     counts a goal and a use; the waves run to the end, the level is finished and the results room comes; picks
//     between waves; the trash sells; Summon and Summon Cell; totals and a tapped piece's card; the base's HP from
//     the hp stat, an ability on its cooldown, the base falling loses; laid out sideways; hundreds of frames clean.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import type { Project } from '../src/types.ts';
import { blankProject } from '../src/sample.ts';
import { addBagBattle } from '../src/samples/bagBattle.ts';
import { parseWaves } from '../src/behaviours/waveDirector.ts';
import { parseAbilities } from '../src/behaviours/laneBase.ts';
import { BEHAVIOUR_MAP, setSetting, usesOf } from '../src/behaviours/index.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 5).join('\n   ') ?? err}`); }
}

// ------------------------------------------------------------
// 1. THE WORDS
// ------------------------------------------------------------
test('the waves from their words: how many of what, a hard one, the boss last; nonsense never empty', () => {
  assert.deepEqual(parseWaves('Spider 3; Spider×5; 2 Beetle, Spider x 4!; Scorpion'), [
    { foes: [{ name: 'Spider', n: 3 }], hard: false },
    { foes: [{ name: 'Spider', n: 5 }], hard: false },
    { foes: [{ name: 'Beetle', n: 2 }, { name: 'Spider', n: 4 }], hard: true },
    { foes: [{ name: 'Scorpion', n: 1 }], hard: false },
  ]);
  assert.deepEqual(parseWaves(''), [{ foes: [{ name: 'Spider', n: 3 }], hard: false }]);
  assert.deepEqual(parseWaves('Big Rat 2 hard'), [{ foes: [{ name: 'Big Rat', n: 2 }], hard: true }]);
});
test('the abilities from their words: a name and its cooldown', () => {
  assert.deepEqual(parseAbilities('Slow 20, Rocket 30s, EMP, Slow 5'), [{ name: 'Slow', cd: 20 }, { name: 'Rocket', cd: 30 }, { name: 'EMP', cd: 20 }]);
  assert.deepEqual(parseAbilities(''), []);
});

// ------------------------------------------------------------
// 2. THE REAL RUNTIME
// ------------------------------------------------------------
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

/** A blank project with the battle room in it (and a Results room after it, unless `results` is false). */
function battleProject(tune: (p: Project) => void = () => {}, results = true): Project {
  const p = blankProject(`bag battle ${Math.random()}`);
  p.settings.width = 430; p.settings.height = 932; p.settings.hold = 'either'; p.settings.silentSound = false;
  addBagBattle(p);
  if (results) p.rooms!.push({ id: 'res', name: 'Results', scene: [] });
  tune(p);
  return p;
}
/** The behaviour settings of a node (to change for a test). */
function setOn(p: Project, node: string, id: string, settings: Record<string, string | number | boolean>) {
  const obj = p.objects.find((o) => o.name === node)!;
  const u = usesOf(obj).find((x) => x.id === id)!;
  for (const [k, v] of Object.entries(settings)) setSetting(u, k, v);
}
function play(p: Project) {
  const errors: string[] = [];
  const game: any = new real.Game(p, real.stub, { onLog: (msg: string, kind: string) => { if (kind === 'error') errors.push(msg); } } as any);
  game.said = [];
  const say = game.message.bind(game);
  game.message = (t: string, s?: number) => { game.said.push(t); say(t, s); };
  game.burst = () => {};
  const step = (n = 1) => { for (let i = 0; i < n; i++) { game.dt = 1 / 60; game.realDt = 1 / 60; game.runUiQueue(); game.update(); } };
  const tap = (name: string, item?: unknown) => { game.uiQueue.push({ type: 'uiRelease', name, inst: null, scope: item === undefined ? {} : { item } }); };
  const bagPieces = () => [...game.all('Bag')[0].grid.pieces].filter((x: any) => x.alive);
  step(2);
  return { game, errors, step, tap, all: (n: string) => game.all(n), bagPieces };
}

test('addBagBattle: on a new project its room takes the empty first room; nodes, tables, items and stats added once', () => {
  const p = blankProject('x');
  addBagBattle(p);
  addBagBattle(p);
  assert.equal(p.rooms!.length, 1);
  assert.equal(p.rooms![0].name, 'Battle');
  for (const n of ['Bag', 'Tray', 'Acorn', 'Ant', 'Ant Soldier', 'Spider', 'Scorpion', 'Base', 'Trash', 'Battle Manager']) assert.equal(p.objects.filter((o) => o.name === n).length, 1, n);
  assert.ok(p.tables!.some((t) => t.name === 'Bag Pieces') && p.tables!.some((t) => t.name === 'Battle Picks'));
  assert.deepEqual(p.stats!.map((s) => [s.name, s.base]), [['attack', 100], ['hp', 1000]]);
  // (every behaviour it uses is one PocketForge knows)
  for (const o of p.objects) for (const u of usesOf(o)) assert.ok(BEHAVIOUR_MAP[u.id], u.id);
  // a project with rooms of its own keeps them, the battle after them
  const q = blankProject('y');
  q.rooms = [{ id: 'h', name: 'Hub', scene: [], ui: [{ id: 'u', name: 'T', kind: 'text', x: 0, y: 0, w: 10, h: 10 }] }];
  addBagBattle(q, { room: 'Fight' });
  assert.deepEqual(q.rooms.map((r) => r.name), ['Hub', 'Fight']);
});

test('it starts clean: the starters on the bag, getting ready, the crumbs, the base at the hp stat', () => {
  const { game, errors, bagPieces } = play(battleProject());
  assert.deepEqual(errors, []);
  assert.equal(game.room, 'Battle');
  assert.deepEqual(bagPieces().map((x: any) => x.name).sort(), ['Acorn', 'Acorn', 'Ant', 'Ant']);
  assert.equal(game.vars.phase, 'prep');
  assert.equal(game.vars.waves, 5);
  assert.equal(game.vars.crumbs, 12);
  const base = game.all('Base')[0];
  assert.equal(base.vars.maxHp, 1000);
  assert.equal(game.vars.baseHp, 1000);
  // 📊 totals: each acorn touches an ant
  assert.equal(game.vars.bagAttack, 16);
  assert.equal(game.vars.bagHp, 80);
});

test('⏳ a weapon touching a troop sends that troop’s unit in battle (its attack, the troop’s HP), never while getting ready', () => {
  const { game, step, all } = play(battleProject());
  step(60 * 4);
  assert.equal(all('Ant Soldier').length, 0, 'not while getting ready');
  game.vars.phase = 'battle';
  step(60 * 3 + 5);
  const units = all('Ant Soldier');
  assert.ok(units.length >= 2, `${units.length} units`);
  const u = units[0];
  assert.equal(u.vars.side, 'left');
  assert.equal(u.vars.attack, 8);
  assert.equal(u.vars.hp, 40);
  assert.equal(u.vars.item, 'Acorn');
  // 📈 the attack stat (150: ×1.5) makes the next ones stronger
  game.shell.state.picks = [];
  game.project.items.push({ id: 'z', name: 'Big Jaws', bonus: [{ stat: 'attack', add: 50 }] });
  game.takePick('Big Jaws');
  for (const x of all('Ant Soldier')) x.destroy();
  step(60 * 3 + 5);
  assert.equal(all('Ant Soldier')[0].vars.attack, 12);
});

test('⏳ a weapon on its own (no troop beside it) sends nothing', () => {
  const { game, step, all, bagPieces } = play(battleProject());
  for (const x of bagPieces()) if (x.name === 'Ant') x.destroy();
  game.vars.phase = 'battle';
  step(60 * 5);
  assert.equal(all('Ant Soldier').length, 0);
});

test('✨ twins dropped on each other become one a level up; not two of a kind at different levels (they swap)', () => {
  const { game, step, bagPieces } = play(battleProject());
  const [a1, a2] = bagPieces().filter((x: any) => x.name === 'Ant');
  a1.x = a2.x; a1.y = a2.y;
  game.dropPiece(a1, a2.cx, a2.cy);
  step(2);
  const ants = bagPieces().filter((x: any) => x.name === 'Ant');
  assert.equal(ants.length, 1);
  assert.equal(ants[0].vars.level, 2);
  assert.equal(ants[0].vars.hp, Math.round(40 * 1.35));
  // an acorn at level 1 dropped on one at level 2: no merge
  const [c1, c2] = bagPieces().filter((x: any) => x.name === 'Acorn');
  c2.vars.level = 2;
  c1.x = c2.x; c1.y = c2.y;
  game.dropPiece(c1, c2.cx, c2.cy);
  step(2);
  assert.equal(bagPieces().filter((x: any) => x.name === 'Acorn').length, 2);
});

test('✨ dragged over its twin, the merge is shown first (MERGE 40 → 54); over another piece, the swap’s change', () => {
  const { game, step, bagPieces } = play(battleProject());
  const [a1, a2] = bagPieces().filter((x: any) => x.name === 'Ant');
  a1.dragging = true; a1.x = a2.x; a1.y = a2.y;
  step(1);
  a1.x = a2.x; a1.y = a2.y;
  step(1);
  assert.equal(a1.vars._merge?.text, 'MERGE 40 → 54');
  const c = bagPieces().find((x: any) => x.name === 'Acorn');
  a1.x = c.x; a1.y = c.y;
  step(1);
  assert.match(a1.vars._merge?.text ?? '', /^⇄ /);
  a1.dragging = false;
});

test('🚶 a unit stops at a foe and hits it; the foe out pays its crumbs, counts a defeat and a use of what killed it', () => {
  const { game, step, all } = play(battleProject());
  game.vars.phase = 'battle';
  const base = all('Base')[0];
  const u = game.spawn('Ant Soldier', base.x + base.w + 10, game.vars.laneY - 17);
  u.vars.attack = 10; u.vars.hp = u.vars.maxHp = 500; u.vars.item = 'Acorn';
  const s = game.spawn('Spider', base.x + base.w + 200, game.vars.laneY - 19);
  s.vars.hp = s.vars.maxHp = 25;
  const crumbs = game.vars.crumbs;
  step(60 * 6);
  assert.equal(all('Spider').length, 0, 'the spider is out');
  assert.ok(u.alive && u.vars.hp < 500, 'the unit was hit back');
  assert.equal(game.vars.crumbs, crumbs + 2);
  assert.equal(game.shell.state.goals.got.defeat, 1);
  assert.equal(game.shell.state.uses.Acorn, 1);
});

test('🚶 a foe with nobody ahead marches on the base and hits it', () => {
  const { game, step, all } = play(battleProject());
  game.vars.phase = 'battle';
  const base = all('Base')[0];
  const s = game.spawn('Spider', base.x + base.w + 60, game.vars.laneY - 19);
  s.vars.attack = 25;
  step(60 * 5);
  assert.ok(base.vars.hp < 1000, `the base: ${base.vars.hp}`);
  assert.equal(game.vars.baseHp, Math.max(0, Math.round(base.vars.hp)));
});

test('🌊 the waves run to the end: Battle starts each, foes come in, "Wave Cleared!", a rest; the last wins, the level is finished, then the results room', () => {
  const p = battleProject((q) => {
    setOn(q, 'Battle Manager', 'waveDirector', { waves: 'Spider 2; Spider 1', picks: '' });
    q.currencies!.push({ id: 'co', name: 'coins', start: 0 });
    q.levels = [{ id: 'l1', name: 'Dustoria', room: 'Battle', rewards: { coins: 50 }, chests: [{ wave: 1, rewards: { coins: 5 } }], waves: 2 }];
  });
  const { game, step, tap, all, errors } = play(p);
  game.vars.levelNow = 'Dustoria';
  tap('Battle');
  step(2);
  assert.equal(game.vars.phase, 'battle');
  assert.equal(game.vars.wave, 1);
  step(60 * 2);
  assert.equal(all('Spider').length, 2, 'both came in');
  for (const s of all('Spider')) s.vars.hp = 0;
  step(3);
  assert.equal(game.vars.phase, 'reward');
  assert.ok(game.said.includes('Wave Cleared!'));
  assert.equal(all('Ant Soldier').length, 0, 'the player’s units go at a wave’s end');
  step(60 * 1.5);
  assert.equal(game.vars.phase, 'prep');
  tap('Battle');
  step(60 * 1.5);
  for (const s of all('Spider')) s.vars.hp = 0;
  step(3);
  assert.equal(game.vars.phase, 'over');
  assert.equal(game.lastResult.won, true);
  assert.equal(game.lastResult.wave, 2);
  assert.equal(game.vars.coins, 55, 'its rewards and the chest at wave 1');
  step(60 * 2.5);
  step(60 * 2);
  assert.equal(game.room, 'Results');
  assert.deepEqual(errors, []);
});

test('🌊 ×1 ⇄ ×2 speed; tapping Battle in battle does nothing', () => {
  const { game, step, tap } = play(battleProject());
  tap('Speed'); step(1);
  assert.equal(game.vars.speed, 2);
  tap('Speed'); step(1);
  assert.equal(game.vars.speed, 1);
  tap('Battle'); step(1);
  tap('Battle'); step(1);
  assert.equal(game.vars.wave, 1);
});

test('🃏 three picks between waves; a tap takes one into the run, then on to getting ready', () => {
  const p = battleProject((q) => setOn(q, 'Battle Manager', 'waveDirector', { waves: 'Spider 1; Spider 1' }));
  const { game, step, tap, all } = play(p);
  tap('Battle');
  step(60);
  for (const s of all('Spider')) s.vars.hp = 0;
  step(3);
  assert.equal(game.vars.phase, 'pick');
  assert.equal(game.vars.offer.length, 3);
  assert.equal(new Set(game.vars.offer).size, 3);
  const chosen = game.vars.offer[1];
  tap('Pick', chosen);
  step(2);
  assert.deepEqual(game.picks, [chosen]);
  assert.equal(game.vars.phase, 'prep');
  assert.deepEqual(game.vars.offer, []);
});

test('🏰 the base falling loses the level (then, with no results room, the game’s own end)', () => {
  const { game, step, all } = play(battleProject(() => {}, false));
  game.vars.phase = 'battle';
  all('Base')[0].vars.hp = 0;
  step(2);
  assert.equal(game.vars.phase, 'over');
  assert.equal(game.lastResult.won, false);
  step(60 * 2.5);
  assert.equal(game.isOver, true);
});

test('🏰 an ability fires once, then waits its cooldown (in battle only); Rocket hits the nearest hard', () => {
  const { game, step, tap, all } = play(battleProject());
  tap('Rocket'); step(1);
  assert.ok(game.said.includes('In battle only'));
  game.vars.phase = 'battle';
  const near = game.spawn('Spider', 200, game.vars.laneY - 19), far = game.spawn('Spider', 380, game.vars.laneY - 19);
  near.vars.hp = far.vars.hp = 500;
  tap('Rocket'); step(1);
  assert.equal(near.vars.hp, 500 - 120);
  assert.equal(far.vars.hp, 500);
  assert.equal(game.vars.abilityCd.Rocket, 30);
  tap('Rocket'); step(1);
  assert.equal(near.vars.hp, 500 - 120, 'not again yet');
  tap('Slow'); step(1);
  assert.ok(near.vars._lane.slow > game.time && far.vars._lane.slow > game.time);
  tap('EMP'); step(1);
  assert.equal(far.vars.hp, 500 - 40);
  void all;
});

test('🗑 a piece dropped on the trash sells for its item’s sell price × its level', () => {
  const { game, step, all, bagPieces } = play(battleProject());
  const trash = all('Trash')[0];
  const ant = bagPieces().find((x: any) => x.name === 'Ant');
  ant.vars.level = 2;
  const crumbs = game.vars.crumbs;
  ant.x = trash.x; ant.y = trash.y;
  game.dropPiece(ant, trash.cx, trash.cy);
  step(1);
  assert.equal(ant.alive, false);
  assert.equal(game.vars.crumbs, crumbs + 2);
});

test('🎲 Summon fills the tray (paid, its price going up); Summon Cell opens a ghost cell; only while getting ready', () => {
  const { game, step, tap, all } = play(battleProject());
  const tray = all('Tray')[0], bag = all('Bag')[0];
  tap('Summon'); step(1);
  assert.equal([...tray.grid.pieces].filter((x: any) => x.alive).length, 3);
  assert.equal(game.vars.crumbs, 9);
  assert.equal(game.vars.summonCost, 4);
  tap('Summon'); step(1);
  assert.ok(game.said.includes('The tray is full'));
  const open = bag.grid.count('open');
  tap('Summon Cell'); step(1);
  assert.equal(bag.grid.count('open'), open + 1);
  assert.equal(game.vars.crumbs, 1);
  assert.equal(game.vars.cellCost, 12);
  game.vars.phase = 'battle';
  game.vars.crumbs = 99;
  tap('Summon'); step(1);
  assert.equal(game.vars.crumbs, 99);
});

test('📊 a piece tapped: its card; a tap elsewhere hides it', () => {
  const { game, step, bagPieces } = play(battleProject());
  const acorn = bagPieces().find((x: any) => x.name === 'Acorn');
  game.pointer = { x: acorn.cx, y: acorn.cy, down: false };
  game.tapped = { x: acorn.cx, y: acorn.cy, sx: acorn.cx, sy: acorn.cy };
  step(1);
  assert.deepEqual(game.vars.card, { name: 'Acorn', icon: '🌰', level: 1, kind: 'Weapon', attack: 8, hp: 0, linked: true });
  assert.equal(game.ui('Card').shown, true);
  game.pointer = { x: 5, y: 5, down: false };
  game.tapped = { x: 5, y: 5, sx: 5, sy: 5 };
  step(1);
  assert.equal(game.ui('Card').shown, false);
});

test('📱 held sideways: the bag on the left, the lane on its right -- and back, the units moved with the lane', () => {
  const { game, step, all } = play(battleProject());
  const bag = all('Bag')[0], base = all('Base')[0];
  assert.ok(game.upright);
  assert.equal(bag.x, Math.round((430 - bag.w) / 2));
  game.vars.phase = 'battle';
  const u = game.spawn('Ant Soldier', 100, game.vars.laneY - 17);
  game.viewW = game.width = 932; game.viewH = game.height = 430;
  step(1);
  assert.equal(game.upright, false);
  assert.equal(bag.x, 40, 'sideways: the bag on the left, 40 in from the notch (none here)');
  assert.ok(base.x > bag.x + bag.w);
  assert.equal(game.vars.laneY, Math.round(430 * 0.47));
  assert.ok(Math.abs(u.cy - game.vars.laneY) < 20, 'the unit is on the lane');
  const [p1] = [...bag.grid.pieces];
  assert.ok(p1.x >= bag.x && p1.x < bag.x + bag.w, 'its pieces with it');
});

test('hundreds of frames: a whole battle at ×2 speed with the units fighting, no errors', () => {
  const { game, step, tap, errors } = play(battleProject());
  tap('Speed'); tap('Battle');
  for (let i = 0; i < 12; i++) {
    step(150);
    if (game.vars.phase === 'pick' && game.vars.offer?.length) tap('Pick', game.vars.offer[0]);
    if (game.vars.phase === 'prep') tap('Battle');
  }
  assert.deepEqual(errors, []);
  assert.ok(game.vars.wave >= 1);
});

for (const f of failures) console.error(f);
console.log(failures.length ? `⚔️ bag battle: ${passed} passed, ${failures.length} failed` : `⚔️ bag battle: all ${passed} tests passed`);
if (failures.length) process.exit(1);
