// scripts/test-shell-game.mts
// ------------------------------------------------------------
// 🐚 The Game Shell as it PLAYS (runtime.ts's own Game, its page stubbed):   npx tsx scripts/test-shell-game.mts
//
//  1. THE TEMPLATE: made, it plays from the title into the hub with no error; the hub's page is the big tab's; a
//     tab tapped opens its page (only its pieces are made); the tree picks an upgrade, the button buys it; a level
//     started pays its energy and goes to it; lost (the base falls) and won (every wave) each end on the results
//     with what was given; the next world opens.
//  2. THE PROFILE: what was bought, the currencies and the page are there in the next play; a slot of its own;
//     Start over; when the player comes back the camp has built up.
//  3. HELD SIDEWAYS: the game's own size turns with the phone; the tab bar becomes a rail; a page lays out in a row.
//  4. THE BLOCKS: every 🏆 Progress block's code (at its defaults, and each choice) runs in the game's wrapper.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { BLOCKS, eventToCode } from '../src/blocks.ts';
import { gameShell } from '../src/samples/gameShell.ts';
import { antBag2 } from '../src/samples/antBag2.ts';
import { treeSpots } from '../src/uiNodes.ts';
import type { Project } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ') ?? err}`); }
}

// ------------------------------------------------------------
// The real runtime, its page stubbed (scripts/test-loot.mts's way)
// ------------------------------------------------------------
const store = new Map<string, string>();
const real = await (async () => {
  const stub: any = new Proxy(function () {}, {
    get(_t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k === 'then') return undefined; if (k === Symbol.iterator) return function* () {}; if (k === 'length') return 0; return stub; },
    apply() { return stub; }, construct() { return stub; }, set() { return true; }, has() { return false; },
  });
  const g = globalThis as any;
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, String(v)), removeItem: (k: string) => store.delete(k) };
  g.window = stub; g.document = stub; g.Image = function () { return stub; };
  g.matchMedia = () => ({ matches: false }); g.requestAnimationFrame = () => 0; g.cancelAnimationFrame = () => {};
  g.getComputedStyle = () => ({ getPropertyValue: () => '0px' }); g.performance ??= { now: () => Date.now() };
  const warn = console.warn;
  console.warn = () => {};
  try { return { stub, ...(await import('../src/runtime.ts')) }; } finally { console.warn = warn; }
})();

function play(project: Project) {
  const game: any = new real.Game(project, real.stub);
  const errors: string[] = [];
  game.log = (msg: string, kind: string) => { if (kind === 'error') errors.push(msg); };
  const frame = () => { game.dt = 1 / 60; game.realDt = 1 / 60; game.runUiQueue(); game.update(); game.render(); };
  const step = (n = 1) => { for (let i = 0; i < n; i++) frame(); };
  /** The live pieces drawn last frame (on the screen). */
  const live = () => (game.uiHits as any[]).filter((h) => h.screen).flatMap((h) => h.live);
  const piece = (name: string) => live().find((l: any) => l.src.name === name && l.box.shown);
  /** A tap on a piece (its middle, or a place in it). */
  const tapUi = (name: string, at?: (b: any) => { x: number; y: number }) => {
    const l = piece(name);
    assert.ok(l, `${name} is on the screen`);
    const p = at ? at(l.box) : { x: l.box.x + l.box.w / 2, y: l.box.y + l.box.h / 2 };
    const q = { x: p.x, y: p.y, sx: p.x, sy: p.y };
    assert.equal(game.uiDown(q), true, `${name} takes the touch`);
    game.uiUp(q);
    step(2);
  };
  /** Through a room change (its transition). */
  const settle = () => step(90);
  step(2);
  return { game, errors, step, settle, live, piece, tapUi };
}
const fresh = (name: string) => { const p = gameShell(name); p.settings.silentSound = false; return p; };

// ------------------------------------------------------------
// 1. THE TEMPLATE
// ------------------------------------------------------------
await test('the Game Shell: title → hub, its page the big tab’s (Play), only that page’s pieces made', () => {
  store.clear();
  const { game, errors, step, settle, piece } = play(fresh('Shell A'));
  assert.equal(game.room, 'Title');
  assert.ok(piece('TapToStart'));
  game.tapped = { x: 200, y: 400, sx: 200, sy: 400 };
  step(1);
  game.gotoRoom('Hub'); settle();
  assert.equal(game.room, 'Hub');
  assert.ok(piece('StartBtn'), 'Play’s Start');
  assert.ok(piece('Tabs'));
  assert.equal(piece('Tree'), undefined, 'not the upgrades page');
  assert.equal(game.page, '', 'no page chosen yet: the big tab’s shows');
  assert.ok(piece('CoinsText'));
  assert.deepEqual(errors, []);
});
await test('a tab opens its page; the tree picks an upgrade; the button buys it (paid, levelled, its badge)', () => {
  store.clear();
  const { game, errors, settle, piece, tapUi } = play(fresh('Shell B'));
  game.gotoRoom('Hub'); settle();
  assert.equal(game.anyUpgradeReady, true, 'the Upgrades tab’s badge');
  // the second of five tabs: Upgrades
  tapUi('Tabs', (b) => ({ x: b.x + b.w * 0.3, y: b.y + b.h / 2 }));
  assert.equal(game.page, 'upgrades');
  assert.ok(piece('Tree'), 'the tree');
  assert.equal(piece('StartBtn'), undefined, 'Play’s pieces gone');
  // tap Fortify (tier 1, column 0) in the tree
  const tree = piece('Tree');
  const items = game.treeItems();
  const spot = treeSpots(tree, items).at.get('Fortify');
  tapUi('Tree', () => ({ x: spot.x, y: spot.y }));
  assert.equal(game.vars.picked, 'Fortify');
  const coins = game.vars.coins;
  tapUi('BuyUp');
  assert.equal(game.upgradeLevel('Fortify'), 1);
  assert.equal(game.vars.coins, coins - 50);
  assert.equal(game.total('hp'), 1100);
  assert.deepEqual(errors, []);
});

await test('a level: started (energy paid, its room), lost when the base falls -- results, then won over every wave and the next world opens', () => {
  store.clear();
  const { game, errors, step, settle, piece, tapUi } = play(fresh('Shell C'));
  game.gotoRoom('Hub'); settle();
  const energy = game.vars.energy;
  tapUi('StartBtn');
  settle();
  assert.equal(game.room, 'Level');
  assert.equal(game.vars.energy, energy - 5);
  assert.equal(game.levelNow, 'Meadow');
  step(120);
  assert.ok(game.count('Foe') > 0, 'foes come');
  // the base falls
  game.vars.baseHp = 0;
  step(2); settle();
  assert.equal(game.room, 'Results');
  assert.equal(game.lastResult.won, false);
  assert.ok(piece('ResultTitle'));
  // again, and every wave beaten: tap each foe to death as it comes
  tapUi('NextBtn'); settle();
  assert.equal(game.room, 'Level');
  for (let f = 0; f < 4000 && game.room === 'Level'; f++) {
    for (const foe of game.all('Foe')) { foe.vars.hp = 0.0001; game.runType(foe, 'tapSelf'); }
    step(1);
  }
  settle();
  assert.equal(game.room, 'Results');
  assert.equal(game.lastResult.won, true);
  assert.equal(game.lastResult.wave, 5);
  assert.ok(game.lastResult.rewards.coins >= 60, 'won: its coins');
  assert.equal(game.levelState('Meadow'), 'beaten');
  assert.equal(game.levelState('Dustoria'), 'open');
  assert.equal(game.levelPicked, 'Dustoria', 'the picker moved on');
  assert.ok(game.goalNow('Defeat 50 foes').have > 20, 'foes defeated counted toward the daily goal');
  assert.equal(game.goalNow('Win 3 levels').have, 1);
  assert.deepEqual(errors, []);
});

// ------------------------------------------------------------
// 2. THE PROFILE
// ------------------------------------------------------------
await test('💾 the profile: bought, earned and the page open are there in the next play; Start over is fresh', () => {
  store.clear();
  const p = fresh('Shell D');
  const a = play(p);
  a.game.gotoRoom('Hub'); a.settle();
  a.game.buyUpgrade('Sharpen');
  a.game.giveGear('Stone Keep', 3);
  a.game.autoEquip('hp');
  a.game.goPage('base');
  a.game.earn('gems', 7);
  a.game.stop();
  const b = play(p);
  assert.equal(b.game.upgradeLevel('Sharpen'), 1);
  assert.equal(b.game.vars.gems, 32);
  assert.equal(b.game.worn('Fortress')?.item, 'Stone Keep');
  assert.equal(b.game.page, 'base');
  assert.equal(b.game.total('hp'), Math.round((1000 + 150 * 3) * 1.05 * 1000) / 1000);
  // a change is kept within a couple of seconds, without stopping
  b.game.buyUpgrade('Lucky');
  b.game.profileCheckAt = 0;
  b.step(1);
  const c = play(p);
  assert.equal(c.game.upgradeLevel('Lucky'), 1);
  c.game.profile.reset();
  assert.equal(c.game.upgradeLevel('Sharpen'), 0);
  assert.equal(c.game.vars.gems, 25);
});
await test('💾 slots: another slot is another profile; the slot chosen is the next play’s', () => {
  store.clear();
  const p = fresh('Shell E');
  const a = play(p);
  a.game.buyUpgrade('Fortify');
  a.game.profile.useSlot(2);
  assert.equal(a.game.profile.slot, 2);
  assert.equal(a.game.upgradeLevel('Fortify'), 0, 'slot 2 starts fresh');
  a.game.earn('gems', 100);
  a.game.stop();
  const b = play(p);
  assert.equal(b.game.profile.slot, 2);
  assert.equal(b.game.vars.gems, 125);
  b.game.profile.useSlot(1);
  assert.equal(b.game.upgradeLevel('Fortify'), 1);
});
await test('🏕 back after hours away: the camp has built up (to its 4 hours), "When the player comes back" rings and shows it', () => {
  store.clear();
  const p = fresh('Shell F');
  const a = play(p);
  a.game.stop();
  // (the save kept 5 hours ago)
  const key = [...store.keys()].find((k) => k === 'pocketforge-save:Shell F')!;
  const data = JSON.parse(store.get(key)!);
  data.at -= 5 * 3600e3; data.shell.idleFrom -= 5 * 3600e3;
  store.set(key, JSON.stringify(data));
  const b = play(p);
  assert.ok(b.game.away >= 299);
  assert.equal(b.game.idle.full, true);
  assert.equal(b.game.idle.amounts.coins, 480);
  b.game.gotoRoom('Hub'); b.settle();
  // (the hub listens: the camp opens as the player comes back -- here it rang in the title, so ring it again)
  b.game.shell.rings.push({ type: 'cameBack', name: '' });
  b.step(2);
  assert.ok(b.piece('CampClaim'), 'the camp shows, Claim ready');
  const coins = b.game.vars.coins;
  b.tapUi('CampClaim');
  assert.equal(b.game.vars.coins, coins + 480);
  assert.equal(b.piece('CampClaim'), undefined, 'closed');
});

// ------------------------------------------------------------
// 3. HELD SIDEWAYS
// ------------------------------------------------------------
await test('📱 held sideways: the game turns (932 × 430), the tab bar is a rail down the left, Play lays out in a row', () => {
  store.clear();
  const { game, settle, piece, step } = play(fresh('Shell G'));
  game.gotoRoom('Hub'); settle();
  assert.equal(game.upright, true);
  const upright = piece('Tabs').box;
  assert.equal(upright.w, 430);
  game.fitView(932 / 430);
  step(2);
  assert.equal(game.viewW, 932);
  assert.equal(game.viewH, 430);
  assert.equal(game.upright, false);
  const rail = piece('Tabs').box;
  assert.equal(rail.w, 92);
  assert.equal(rail.x, 0);
  const card = piece('PlayCard').box, info = piece('PlayInfo').box;
  assert.ok(info.x > card.x + card.w - 1, 'side by side');
  assert.ok(Math.abs(info.y - card.y) < 1);
});

await test('🐜 Ant Bag Battle 2: the shell’s worlds are played in the bag battle; it plays a while with no error', () => {
  store.clear();
  const p = antBag2(); p.settings.silentSound = false;
  assert.ok(!(p.rooms ?? []).some((r) => r.name === 'Level'), 'the placeholder level is gone');
  assert.ok((p.levels ?? []).every((l) => l.room === 'Battle'));
  const { game, errors, step, settle, tapUi } = play(p);
  game.gotoRoom('Hub'); settle();
  tapUi('StartBtn'); settle();
  assert.equal(game.room, 'Battle');
  step(600);
  assert.deepEqual(errors, []);
});

// ------------------------------------------------------------
// 4. THE BLOCKS
// ------------------------------------------------------------
await test('every 🏆 Progress block’s code runs in the game’s wrapper (its defaults, and each choice)', () => {
  store.clear();
  const { game, errors } = play(fresh('Shell H'));
  const progress = BLOCKS.filter((b) => b.category === 'Progress');
  assert.ok(progress.length >= 20);
  for (const def of progress) {
    const base: Record<string, string> = {};
    for (const q of def.params) base[q.key] = q.kind === 'choice' ? (q.options?.[0]?.[0] ?? String(q.default)) : q.kind === 'table' ? 'Gear' : String(q.default);
    if (def.id === 'useSlot' || def.id === 'profileDo') continue; // (they start the game again: run below)
    const samples = [base];
    for (const q of def.params) if (q.kind === 'choice') for (const [v] of q.options ?? []) if (v !== base[q.key]) samples.push({ ...base, [q.key]: v });
    for (const args of samples) {
      const code = eventToCode({ type: 'step', actions: [{ block: def.id, args }] });
      const body = `with (game.names) with (game.vars) with (self.vars) {\n${code}\n}`;
      const fn = new Function('self', 'game', 'other', body);
      const self = game.instances[0];
      game.uiItem = { id: 'g1', item: 'Blaster' };
      try { fn(self, game, null); } catch (err) { assert.fail(`${def.id} ${JSON.stringify(args)}: ${(err as Error).message}\n${code}`); }
    }
  }
  assert.deepEqual(errors, []);
});

for (const f of failures) console.error(f);
console.log(`🐚 shell game: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
