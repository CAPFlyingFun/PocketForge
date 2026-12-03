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
//  5. A PHONE'S OWN SIZE (v2.3.1): a hub page is a 📜 scroll box stretched to just over the tab bar; dragged it
//     scrolls (a tap on what's in it still picks), flicked it glides on, it never stays scrolled past its end;
//     🧭 Faces where it goes; Art faces measured by two taps; game.safe; a Home Screen app a status bar short.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { BLOCKS, eventToCode } from '../src/blocks.ts';
import { gameShell } from '../src/samples/gameShell.ts';
import { antBag2 } from '../src/samples/antBag2.ts';
import { treeSpots } from '../src/uiNodes.ts';
import { fullScreenHeight } from '../src/autoHide.ts';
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

// ------------------------------------------------------------
// 5. A PHONE'S OWN SIZE
// ------------------------------------------------------------
await test('📜 a page reaches to just over the tab bar, whatever the screen’s height, and scrolls what doesn’t fit', () => {
  store.clear();
  const { game, settle, piece, step } = play(fresh('Shell S'));
  game.gotoRoom('Hub'); settle();
  game.vars.page = 'upgrades'; step(2);
  const tabs = piece('Tabs').box;
  let pg = piece('UpPage').box;
  assert.equal(pg.y, 56);
  assert.equal(pg.y + pg.h, tabs.y - 6, 'down to 6 over the tab bar');
  // (a phone shorter than the game's own 932: the page is shorter, and the rest scrolls)
  game.viewH = game.height = 780; step(2);
  pg = piece('UpPage').box;
  assert.equal(pg.y + pg.h, 780 - 92);
  const buyAt = () => piece('UpInfo').box;
  const before = buyAt().y;
  // a drag up on the tree: the page scrolls, and nothing is picked
  const start = { x: 215, y: 400, sx: 215, sy: 400 };
  assert.equal(game.uiDown(start), true);
  game.uiMove({ x: 215, y: 100, sx: 215, sy: 100 });
  game.uiUp({ x: 215, y: 100, sx: 215, sy: 100 });
  step(2);
  assert.equal(game.vars.picked ?? '', '', 'a drag is not a tap');
  const moved = before - buyAt().y;
  assert.ok(moved > 100, `scrolled up (${moved})`);
  const info = buyAt();
  assert.ok(info.y + info.h <= pg.y + pg.h + 0.5, 'the one picked, bought from, is all in view at the end');
  // (taller again -- the phone turned back: never left scrolled past its end)
  game.viewH = game.height = 932; step(3);
  assert.equal(buyAt().y, before, 'back where it was: nothing to scroll');
});

await test('📜 flicked, a scroll box glides on and slows; a touch stops it', () => {
  store.clear();
  const { game, settle, piece, step } = play(fresh('Shell F'));
  game.gotoRoom('Hub'); settle();
  game.vars.page = 'base';
  for (let i = 0; i < 40; i++) game.giveGear('Blaster');
  step(2);
  const now = performance.now.bind(performance);
  let t = 1000;
  (performance as any).now = () => t;
  try {
    const top0 = piece('GearPanel').box.y;
    assert.equal(game.uiDown({ x: 215, y: 600, sx: 215, sy: 600 }), true);
    for (let i = 1; i <= 4; i++) { t += 16; game.uiMove({ x: 215, y: 600 - i * 30, sx: 215, sy: 600 - i * 30 }); }
    game.uiUp({ x: 215, y: 480, sx: 215, sy: 480 });
    step(1);
    const a = top0 - piece('GearPanel').box.y;
    step(20);
    const b = top0 - piece('GearPanel').box.y;
    assert.ok(b > a + 20, `it went on after the finger let go (${a} → ${b})`);
    step(400);
    const c = top0 - piece('GearPanel').box.y;
    step(30);
    assert.equal(top0 - piece('GearPanel').box.y, c, 'and stopped');
  } finally { (performance as any).now = now; }
});

await test('🧭 Faces where it goes: off by itself; mirror, turn and upright, read with Art faces; still, it keeps its way', () => {
  const p = antBag2(); p.settings.silentSound = false;
  // (off unless asked: a new node turns nothing by itself)
  assert.ok(gameShell('x').objects.every((o) => o.faceMove === undefined));
  const fighters = p.objects.filter((o) => (o.behaviours ?? []).some((b) => b.id === 'laneFighter'));
  assert.ok(fighters.length >= 5 && fighters.every((o) => o.faceMove === 'upright'), 'the lane fighters face where they walk');
  const { game, step, settle } = play(p);
  game.gotoRoom('Battle'); settle();
  const ant = game.spawn('Ant Soldier', 120, 300), spider = game.spawn('Spider', 300, 300);
  // (the ant drawn facing left walks right: turned to 0 and mirrored upright; the spider, seen from above, turned left)
  ant.x += 2; spider.x -= 2;
  ant.faceWhereMoving('upright'); spider.faceWhereMoving('upright');
  assert.equal(ant.angle, 0); assert.equal(ant.flipY, true);
  assert.equal(spider.angle, 180); assert.equal(spider.flipY, false);
  // mirror: flipped by which way it moves against its art; still, as it was
  const bug = game.spawn('Ant Soldier', 200, 300);
  bug.xprevious = bug.x; bug.x -= 3; bug.faceWhereMoving('mirror');
  assert.equal(bug.flipX, false, 'art faces left, going left: as drawn');
  bug.xprevious = bug.x; bug.x += 3; bug.faceWhereMoving('mirror');
  assert.equal(bug.flipX, true, 'going right: mirrored');
  bug.xprevious = bug.x; bug.faceWhereMoving('mirror');
  assert.equal(bug.flipX, true, 'standing still: it keeps the way it faced');
  // turn: points where it goes
  bug.xprevious = bug.x; bug.yprevious = bug.y; bug.y -= 4; bug.faceWhereMoving('turn');
  assert.equal(Math.round(bug.angle), 90);
  void step;
});

await test('🎯 A lane fighter’s Reach is from its edge to its foe’s (their masks): the battle’s bugs fight touching', async () => {
  const p = antBag2(); p.settings.silentSound = false;
  const fighters = p.objects.filter((o) => (o.behaviours ?? []).some((b) => b.id === 'laneFighter'));
  assert.ok(fighters.every((o) => o.sprite.mask?.kind === 'preciseAll'), 'each one’s mask is its art');
  assert.ok(fighters.every((o) => Number(o.behaviours!.find((b) => b.id === 'laneFighter')!.settings.range) <= 4), 'close combat');
  const { game, step, settle, errors } = play(p);
  game.gotoRoom('Battle'); settle();
  for (const i of [...game.instances]) if (i.vars?._lane) i.destroy();
  game.vars.phase = 'battle';
  const ant = game.spawn('Ant Soldier', 100, 300), spider = game.spawn('Spider', 220, 300);
  const apart = () => spider.edges.left - ant.edges.right;
  assert.ok(apart() > 50, `${apart()} px apart`);
  const hp = spider.vars.hp;
  step(150);
  assert.ok(apart() <= 4 && apart() >= -3, `they meet: ${apart().toFixed(1)} px apart`);
  assert.ok(spider.vars.hp < hp, 'and bite');
  // (its edges are its mask's: a box mask, its box; a precise one with nothing read yet -- no pictures here -- its box)
  const e = ant.edges;
  assert.deepEqual([e.left, e.right, e.top, e.bottom].map(Math.round), [ant.x, ant.x + ant.w, ant.y, ant.y + ant.h].map(Math.round));
  assert.deepEqual(errors, []);
});

await test('📐 Art faces measured by two taps: back → front, from East counter-clockwise; snapped to the 8 arrows or exact', async () => {
  const { angleFromTaps, facingName } = await import('../src/editor/artFacing.ts');
  const c = { x: 140, y: 140 };
  assert.equal(angleFromTaps(c, { x: 200, y: 140 }), 0, '→');
  assert.equal(angleFromTaps(c, { x: 140, y: 80 }), 90, '↑ (the screen’s y grows down)');
  assert.equal(angleFromTaps(c, { x: 80, y: 140 }), 180, '←');
  assert.equal(angleFromTaps(c, { x: 140, y: 200 }), 270, '↓');
  assert.equal(angleFromTaps(c, { x: 100, y: 180 }), 225, '↙ South West');
  assert.equal(angleFromTaps(c, { x: 180, y: 180 }), 315, '↘ South East');
  // a picture pointing a little off down-left: exact, or snapped to its nearest arrow
  const off = { x: 120, y: 190 };
  assert.equal(angleFromTaps(c, off), 248);
  assert.equal(angleFromTaps(c, off, true), 270);
  assert.equal(facingName(225), '↙ Down-left');
  assert.equal(facingName(248), '248°');
});

await test('🧭 Auto: an emoji’s own way on each kind of device; set by hand, the same everywhere', async () => {
  const { emojiArtFacing, emojiFamily, artFacingOf, EMOJI_FACING_COUNT } = await import('../src/emojiFacing.ts');
  assert.ok(EMOJI_FACING_COUNT > 150, `${EMOJI_FACING_COUNT} emoji known`);
  // (which family a device draws)
  assert.equal(emojiFamily('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'apple');
  assert.equal(emojiFamily('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), 'apple');
  assert.equal(emojiFamily('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/131'), 'microsoft');
  assert.equal(emojiFamily('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), 'google');
  // (as Joshua measured on his iPhone: 🐜 ←, 🐞 🪲 🕷️ ↑, 🦂 ↙ -- and where the others differ)
  assert.deepEqual(['🐜', '🐞', '🪲', '🕷️', '🦂'].map((e) => emojiArtFacing(e, 'apple')), [180, 90, 90, 90, 225]);
  assert.equal(emojiArtFacing('🕷️', 'google'), 270, 'Google’s spider faces down');
  assert.equal(emojiArtFacing('🦂', 'microsoft'), 270);
  assert.equal(emojiArtFacing('🐌', 'apple'), 0, 'Apple’s snail faces right');
  // (a skin tone or a gender: the same picture's way; one turned to face right: right everywhere)
  assert.equal(emojiArtFacing('🚶🏽‍♀️', 'apple'), 180);
  assert.equal(emojiArtFacing('🏃‍➡️', 'google'), 0);
  assert.equal(emojiArtFacing('🦉', 'apple'), undefined, 'a front view: no way');
  // (people: most face you; the ones seen side-on, in every gender, skin tone and family)
  assert.equal(emojiArtFacing('🙋‍♀️', 'apple'), undefined, 'a person facing you: no way');
  assert.deepEqual(['🧎‍♂️', '⛹🏿‍♀️', '🤺', '🤛🏻'].map((e) => emojiArtFacing(e, 'microsoft')), [180, 180, 180, 180]);
  assert.deepEqual(['🗣️', '🤜', '🚣‍♀️', '👢'].map((e) => emojiArtFacing(e, 'google')), [0, 0, 0, 0]);
  assert.equal(emojiArtFacing('👩🏽‍🦽', 'apple'), 180, 'a woman in a wheelchair: as 🧑‍🦽');
  assert.equal(emojiArtFacing('🧎‍♀️‍➡️', 'apple'), 0);
  assert.deepEqual(['apple', 'google', 'microsoft'].map((f) => emojiArtFacing('🤰🏼', f as any)), [0, 180, 180], 'half turned: Apple’s to the right');
  assert.equal(emojiArtFacing('🦸‍♀️', 'google'), 60, 'Google’s superhero flies up and right');
  assert.equal(emojiArtFacing('🦸‍♀️', 'apple'), undefined);
  // a node: a copy's own, then its Art faces (even → set by hand), then its emoji's own
  const node = (sprite: any, own?: number, emoji?: string) => ({ facing: own, emoji, obj: { sprite } });
  assert.equal(artFacingOf(node({ shape: 'emoji', emoji: '🐜' })), 180);
  assert.equal(artFacingOf(node({ shape: 'emoji', emoji: '🐜', facing: 0 })), 0, 'set by hand to →');
  assert.equal(artFacingOf(node({ shape: 'emoji', emoji: '🐜', facing: 45 }, 300)), 300, 'a copy’s own');
  assert.equal(artFacingOf(node({ shape: 'emoji', emoji: '🐜' }, undefined, '⭐')), 0, 'a copy changed to an emoji with no way');
  assert.equal(artFacingOf(node({ shape: 'image' })), 0);
  // (the examples leave it Auto)
  const p = antBag2();
  for (const n of ['Ant', 'Ladybug', 'Beetle', 'Ant Soldier', 'Ladybug Soldier', 'Beetle Soldier', 'Spider', 'Scorpion'])
    assert.equal(p.objects.find((o) => o.name === n)?.sprite.facing, undefined, `${n}: 🧭 Auto`);
});

await test('📱 game.safe: nothing in from the edges with no phone around it', () => {
  const { game } = play(fresh('Shell N'));
  assert.deepEqual(game.safe, { l: 0, r: 0, t: 0, b: 0 });
});

await test('📱 a Home Screen app on an iPhone reporting its screen a status bar short: the full height', () => {
  const g = globalThis as any;
  const saved = { navigator: Object.getOwnPropertyDescriptor(g, 'navigator'), screen: g.screen, window: g.window };
  try {
    Object.defineProperty(g, 'navigator', { value: { standalone: true }, configurable: true });
    g.screen = { width: 430, height: 932 };
    g.window = { innerWidth: 430, innerHeight: 873 };
    assert.equal(fullScreenHeight(), 932);
    g.window = { innerWidth: 932, innerHeight: 371 };
    assert.equal(fullScreenHeight(), 430, 'sideways');
    g.window = { innerWidth: 430, innerHeight: 932 };
    assert.equal(fullScreenHeight(), 932, 'reported right: the screen’s height all the same (2026-12-03: told right, laid short)');
    g.window = { innerWidth: 320, innerHeight: 873 };
    assert.equal(fullScreenHeight(), null, 'not the whole width (split view): left alone');
    // (the window told right, its page laid out short -- seen in the editor after a turn, 2026-12-03)
    const savedDoc = Object.getOwnPropertyDescriptor(g, 'document');
    g.window = { innerWidth: 430, innerHeight: 932 };
    Object.defineProperty(g, 'document', { value: { defaultView: g.window, documentElement: { clientHeight: 873 } }, configurable: true });
    assert.equal(fullScreenHeight(), 932, 'the page laid out short');
    g.document.documentElement.clientHeight = 932;
    assert.equal(fullScreenHeight(), 932, 'the page laid out right: the same height');
    g.document.documentElement.clientHeight = 500;
    assert.equal(fullScreenHeight(), null, 'far shorter: something else (left alone)');
    if (savedDoc) Object.defineProperty(g, 'document', savedDoc); else delete g.document;
    Object.defineProperty(g, 'navigator', { value: { standalone: false }, configurable: true });
    g.window = { innerWidth: 430, innerHeight: 873 };
    assert.equal(fullScreenHeight(), null, 'in Safari: left alone');
  } finally {
    if (saved.navigator) Object.defineProperty(g, 'navigator', saved.navigator); else delete g.navigator;
    g.screen = saved.screen; g.window = saved.window;
  }
});

for (const f of failures) console.error(f);
console.log(`🐚 shell game: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
