// scripts/test-turn-battle.mts
// ------------------------------------------------------------
// ⚔️ Turn battles, pure and in the REAL game (runtime.ts's own Game, its page stubbed), without a browser:
//   npx tsx scripts/test-turn-battle.mts
//
//  1. TurnBattle (pure): speed order, a fallen unit passed over, a unit made mid-battle joins next round, won / lost.
//  2. ⚔️ Turn battler copies fight it out: turns in speed order, hit points going down, the loser's team gone, 🏆 rung.
//  3. A healer heals the most hurt of its team; a lunge comes back to where it started.
//  4. 👆 A unit that waits for a tap strikes the foe tapped, and only on its turn.
//  5. 🎲 Turn battle waves: wave after wave, each stronger, global.wave counted, the game won after the last;
//     waiting for its next-wave message; the heroes fallen: game over.
//  6. The ⚔️ Battle blocks' code runs: start, strike, heal, pick into a variable, only on my turn, end my turn.
//  7. 🫗 Peg Knights (the demo) pours, fights its first wave and pours again.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { blankProject } from '../src/sample.ts';
import { addBehaviour, setSetting } from '../src/behaviours/index.ts';
import { BLOCK_MAP } from '../src/blocks.ts';
import { TurnBattle, type Unit } from '../src/turnBattle.ts';
import type { EventDef, ObjectDef, Project } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 5).join('\n   ') ?? err}`); }
}

// ------------------------------------------------------------
// 1. pure
// ------------------------------------------------------------
const unit = (id: number, team: string, speed: number, hp = 5, x = id * 10): Unit => ({ id, alive: true, x, vars: { team, speed, hp } });

await test('pure: turns go fastest first, round after round', () => {
  const all = [unit(1, 'heroes', 2), unit(2, 'foes', 9), unit(3, 'heroes', 5)];
  const b = new TurnBattle();
  assert.deepEqual([b.next(all), b.next(all), b.next(all)].map((u) => u?.id), [2, 3, 1]);
  assert.equal(b.round, 1);
  assert.equal(b.next(all)?.id, 2);
  assert.equal(b.round, 2);
});
await test('pure: a fallen unit is passed over; one made mid-battle joins next round', () => {
  const all = [unit(1, 'heroes', 3), unit(2, 'foes', 2), unit(3, 'foes', 1)];
  const b = new TurnBattle();
  assert.equal(b.next(all)?.id, 1);
  all[1].vars.hp = 0;
  assert.equal(b.next(all)?.id, 3, 'the fallen foe passed over');
  all.push(unit(4, 'heroes', 10));
  assert.equal(b.next(all)?.id, 4, 'the new hero first in round 2');
});
await test('pure: won when their team has no one standing, lost when ours has none', () => {
  const all = [unit(1, 'heroes', 3), unit(2, 'foes', 2)];
  const b = new TurnBattle();
  all[1].alive = false;
  assert.equal(b.check(all), 'won');
  assert.equal(b.next(all), null);
  const c = new TurnBattle();
  all[1].alive = true; all[0].vars.hp = 0;
  assert.equal(c.check(all), 'lost');
});
await test('pure: a copy with no team is no unit; ties go left first', () => {
  const all: Unit[] = [unit(1, 'heroes', 4, 5, 50), unit(2, 'heroes', 4, 5, 10), { id: 3, alive: true, x: 0, vars: {} }, unit(4, 'foes', 1)];
  const b = new TurnBattle();
  assert.deepEqual(b.orderOf(all).map((u) => u.id), [2, 1, 4]);
});

// ------------------------------------------------------------
// the real game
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

type Settings = Record<string, string | number | boolean>;
const node = (p: Project, name: string, events: EventDef[] = [], uses: [string, Settings][] = []) => {
  const o: ObjectDef = { id: 'o-' + name, name, sprite: { shape: 'rect', color: '#888', w: 40, h: 40 } as ObjectDef['sprite'], events };
  for (const [id, s] of uses) { const u = addBehaviour(o, id)!; for (const [k, v] of Object.entries(s)) setSetting(u, k, v); }
  p.objects.push(o);
  return o;
};
const put = (p: Project, name: string, x: number, y: number) => p.scene.push({ id: `i${p.scene.length}`, objectId: 'o-' + name, x, y } as never);
const code = (text: string) => ({ block: 'code', args: { code: text } });
const blk = (id: string, args: Record<string, unknown> = {}) => {
  const def = BLOCK_MAP[id];
  const full: Record<string, unknown> = {};
  for (const p of def.params) full[p.key] = p.default;
  return { block: id, args: { ...full, ...args } };
};

function project(tune: (p: Project) => void): Project {
  const p = blankProject('battle');
  p.settings.width = 480; p.settings.height = 360; p.settings.silentSound = false;
  tune(p);
  return p;
}
function play(p: Project) {
  const errors: string[] = [];
  const game: any = new real.Game(p, real.stub, { onLog: (msg: string, kind: string) => { if (kind === 'error') errors.push(msg); } } as any);
  game.burst = () => {};
  const step = (n = 1) => { for (let i = 0; i < n; i++) { game.dt = 1 / 60; game.realDt = 1 / 60; game.runUiQueue(); game.update(); } };
  step(1);
  return { game, errors, step, all: (n: string) => game.all(n) };
}
const seconds = (s: number) => Math.round(s * 60);

await test('game: two teams of ⚔️ Turn battlers fight until the foes are gone, fastest first', () => {
  const p = project((p) => {
    node(p, 'Hero', [], [['turnBattler', { team: 'heroes', hp: 20, attack: 4, speed: 6 }]]);
    node(p, 'Slime', [], [['turnBattler', { team: 'foes', hp: 6, attack: 1, speed: 2 }]]);
    node(p, 'Boss', [{ type: 'create', actions: [code("game.startBattle('heroes', 'foes', 0.2)")] }, { type: 'battleWon', actions: [code('global.won = (global.won ?? 0) + 1')] }]);
    put(p, 'Hero', 60, 160); put(p, 'Hero', 110, 160); put(p, 'Slime', 300, 160); put(p, 'Slime', 350, 160); put(p, 'Boss', 0, 0);
  });
  const { game, errors, step, all } = play(p);
  const order: string[] = [];
  let was: any = null;
  for (let i = 0; i < seconds(30) && !game.battleOver; i++) { step(); if (game.turn && game.turn !== was) order.push(game.turn.obj.name); was = game.turn; }
  assert.deepEqual(errors, []);
  assert.equal(game.battleOver, 'won');
  assert.equal(all('Slime').length, 0, 'the slimes are gone');
  assert.equal(all('Hero').length, 2);
  assert.deepEqual(order.slice(0, 2), ['Hero', 'Hero'], `the heroes first: ${order.join(' ')}`);
  step(2);
  assert.equal(game.vars.won, 1, '🏆 rung once');
  assert.ok(all('Hero').some((h: any) => h.vars.hp < 20) || order.length <= 3, 'a slime struck back (or none lived to)');
});

await test('game: a lunge goes out and comes back to where it started; −hp pops', () => {
  const p = project((p) => {
    node(p, 'Hero', [], [['turnBattler', { team: 'heroes', hp: 20, attack: 2, speed: 6 }]]);
    node(p, 'Slime', [], [['turnBattler', { team: 'foes', hp: 50, attack: 0, speed: 1 }]]);
    node(p, 'Boss', [{ type: 'create', actions: [code("game.startBattle('heroes', 'foes', 0.1)")] }]);
    put(p, 'Hero', 60, 160); put(p, 'Slime', 300, 160); put(p, 'Boss', 0, 0);
  });
  const { game, errors, step, all } = play(p);
  const h = all('Hero')[0];
  let far = 0;
  for (let i = 0; i < seconds(0.8); i++) { step(); far = Math.max(far, h.x - 60); }
  assert.deepEqual(errors, []);
  assert.ok(far > 40, `it lunged ${far.toFixed(1)} px`);
  step(seconds(0.3));
  assert.ok(Math.abs(h.x - 60) < 0.5, `back at ${h.x}`);
  assert.equal(all('Slime')[0].vars.hp, 48);
});

await test('game: a healer heals the most hurt of its team, never past its hpMax', () => {
  const p = project((p) => {
    node(p, 'Medic', [], [['turnBattler', { team: 'heroes', hp: 10, speed: 9, act: 'heal', heal: 5 }]]);
    node(p, 'Knight', [{ type: 'create', actions: [code('self.vars.hp = 12')] }], [['turnBattler', { team: 'heroes', hp: 20, attack: 0, speed: 1 }]]);
    node(p, 'Slime', [], [['turnBattler', { team: 'foes', hp: 50, attack: 0, speed: 0 }]]);
    node(p, 'Boss', [{ type: 'create', actions: [code("game.startBattle('heroes', 'foes', 0.1)")] }]);
    put(p, 'Medic', 40, 160); put(p, 'Knight', 100, 160); put(p, 'Slime', 300, 160); put(p, 'Boss', 0, 0);
  });
  const { game, errors, step, all } = play(p);
  step(seconds(0.5));
  assert.deepEqual(errors, []);
  assert.equal(all('Knight')[0].vars.hp, 17, 'healed 12 → 17');
  step(seconds(6));
  assert.equal(all('Knight')[0].vars.hp, 20, 'never past its 20');
  assert.ok(all('Slime')[0].vars.hp < 50, 'no one hurt: the medic strikes instead');
});

await test('game: 👆 a tap unit waits for the tap, strikes the foe tapped, only on its turn', () => {
  const p = project((p) => {
    node(p, 'Hero', [], [['turnBattler', { team: 'heroes', hp: 20, attack: 3, speed: 6, act: 'tap', move: 'now' }]]);
    node(p, 'Slime', [], [['turnBattler', { team: 'foes', hp: 9, attack: 0, speed: 1 }]]);
    node(p, 'Boss', [{ type: 'create', actions: [code("game.startBattle('heroes', 'foes', 0.1)")] }]);
    put(p, 'Hero', 40, 160); put(p, 'Slime', 300, 160); put(p, 'Slime', 380, 160); put(p, 'Boss', 0, 0);
  });
  const { game, errors, step, all } = play(p);
  step(seconds(1));
  const hero = all('Hero')[0], [a, b] = all('Slime');
  assert.equal(game.turn, hero, 'its turn, waiting');
  assert.equal(a.vars.hp + b.vars.hp, 18, 'nothing struck before a tap');
  // a tap on the second slime
  game.pointer.x = 400; game.pointer.y = 180;
  game.runAll?.('tapScreen') ?? game.ringAll('tapScreen');
  step(1);
  assert.deepEqual(errors, []);
  assert.equal(b.vars.hp, 6, 'the slime tapped struck');
  assert.equal(a.vars.hp, 9);
  assert.equal(hero.myTurn, false, 'its turn over');
  game.ringAll('tapScreen');
  step(1);
  assert.equal(b.vars.hp, 6, 'a tap off its turn does nothing');
});

const wavesProject = (settings: Settings, heroHp = 30, heroAttack = 10) => project((p) => {
  node(p, 'Hero', [], [['turnBattler', { team: 'heroes', hp: heroHp, attack: heroAttack, speed: 6, move: 'now' }]]);
  node(p, 'Slime', [], [['turnBattler', { team: 'foes', hp: 4, attack: 1, speed: 2, move: 'now' }]]);
  node(p, 'Director', [], [['battleWaves', { foe: 'Slime', waves: '1, 2, 3', grow: 50, x: '300', y: '160', pause: 0.5, ...settings }]]);
  put(p, 'Hero', 60, 160); put(p, 'Hero', 110, 160); put(p, 'Director', 0, 0);
});

await test('game: 🎲 waves come one after another, each stronger, and the game is won after the last', () => {
  const { game, errors, step, all } = play(wavesProject({}));
  step(seconds(1.2));
  assert.equal(game.vars.wave, 1);
  assert.equal(all('Slime').length, 1);
  assert.equal(all('Slime')[0].vars.hp, 4);
  let saw2 = false, hp2 = 0;
  for (let i = 0; i < seconds(30) && game.vars.wave < 3; i++) { step(); if (!saw2 && game.vars.wave === 2 && all('Slime').length) { saw2 = true; hp2 = all('Slime')[0].vars.hp; assert.equal(all('Slime').length, 2); } }
  assert.ok(saw2, 'wave 2 came');
  assert.equal(hp2, 6, 'wave 2 foes 50% stronger: 4 → 6');
  assert.equal(game.vars.wave, 3);
  assert.equal(all('Slime')[0].vars.hp, 8, 'wave 3: 4 × 2');
  for (let i = 0; i < seconds(30) && !game.ended; i++) step();
  assert.deepEqual(errors, []);
  assert.equal(game.ended?.how, 'won', 'the game won');
});

await test('game: 🎲 waits for its next-wave message, then brings the next', () => {
  const { game, errors, step, all } = play(wavesProject({ next: 'message' }));
  step(seconds(4));
  assert.equal(game.vars.wave, 1);
  assert.equal(all('Slime').length, 0, 'wave 1 beaten');
  step(seconds(3));
  assert.equal(game.vars.wave, 1, 'still waiting');
  game.send('nextWave');
  step(2);
  assert.deepEqual(errors, []);
  assert.equal(game.vars.wave, 2);
  assert.equal(all('Slime').length, 2);
});

await test('game: 🎲 the heroes all fall: game over', () => {
  const { game, errors, step } = play(wavesProject({ waves: '6' }, 2, 0));
  for (let i = 0; i < seconds(30) && !game.ended; i++) step();
  assert.deepEqual(errors, []);
  assert.equal(game.ended?.how, 'lost');
});

await test('game: the ⚔️ Battle blocks run: start, strike, heal, pick, only on my turn, end my turn', () => {
  const p = project((p) => {
    node(p, 'Hero', [
      { type: 'create', actions: [code("self.vars.team = 'heroes'; self.vars.hp = 10; self.vars.hpMax = 10; self.vars.attack = 3; self.vars.speed = 5; self.vars.target = null;")] },
      { type: 'turnStart', actions: [blk('ifMyTurn'), blk('pickUnitInto', { how: 'weakest', into: 'target' }), blk('strikeUnit', { how: 'weakest', move: 'now' }), blk('healUnit', { who: 'self', amount: 2 }), blk('endTurn', { after: 0.1 })] },
    ]);
    node(p, 'Slime', [{ type: 'create', actions: [code("self.vars.team = 'foes'; self.vars.hp = 7; self.vars.speed = 1;")] }]);
    node(p, 'Boss', [{ type: 'create', actions: [blk('startBattle', { delay: 0.1 })] }]);
    put(p, 'Hero', 40, 160); put(p, 'Slime', 300, 160); put(p, 'Slime', 360, 160); put(p, 'Boss', 0, 0);
  });
  const { game, errors, step, all } = play(p);
  all('Slime')[1].vars.hp = 4;
  step(seconds(0.15));
  assert.deepEqual(errors, []);
  const hero = all('Hero')[0];
  assert.equal(all('Slime')[1].vars.hp, 1, 'the weakest struck');
  assert.equal(hero.vars.target, all('Slime')[1], 'picked into target');
  assert.equal(hero.vars.hp, 10, 'healed, never past 10');
  assert.equal(game.round, 1);
  // the slimes have no turnStart: they pass; the hero again in round 2
  step(seconds(0.4));
  assert.ok(game.round >= 2, `round ${game.round}`);
});

await test('demo: 🫗 Peg Knights pours, fights its first wave, and pours again — no errors', async () => {
  const { pegKnights } = await import('../src/samples/pegKnights.ts');
  const p = pegKnights(); p.settings.silentSound = false;
  const { game, errors, step } = play(p);
  for (let f = 0; game.vars.phase === 'pour' && f < seconds(40); f++) { game.pointer.down = game.vars.balls > 0; game.pointer.x = 200 + Math.sin(f / 30) * 120; game.pointer.y = 100; step(); }
  game.pointer.down = false;
  assert.equal(game.vars.phase, 'fight', 'every ball poured and gone: the fight');
  assert.equal(game.vars.wave, 1);
  assert.equal(game.count('Grub'), 2);
  for (let f = 0; game.vars.phase === 'fight' && f < seconds(60); f++) step();
  assert.deepEqual(errors, []);
  assert.equal(game.vars.phase, 'pour', 'wave 1 won: pour again');
  assert.equal(game.vars.balls, 13);
  assert.equal(game.vars.power, 0);
});

console.log(failures.join('\n\n'));
console.log(failures.length ? `${passed} passed, ${failures.length} failed` : `⚔️ turn battle: all ${passed} tests passed`);
if (failures.length) process.exit(1);
