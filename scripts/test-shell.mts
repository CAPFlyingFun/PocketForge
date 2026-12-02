// scripts/test-shell.mts
// ------------------------------------------------------------
// 🐚 Tests for the Game Shell's tools, without a browser:   npx tsx scripts/test-shell.mts
//
//  1. PROGRESS (shell/progress.ts), on a clock of its own: ⚡ energy back by the clock (while closed too), ⏳ cooldowns,
//     📅 a new day, 🏕 idle rewards, 🌳 the upgrade tree, 📈 totals, 🛡 equipment, 🃏 the collection, 🎰 summons,
//     🗺 levels and chests, 📋 daily goals, 🃏 picks; numbers and times as words.
//  2. THE PROFILE SAVE (shell/profile.ts): slots, the slot chosen, a save file out and in, Clear test save.
//  3. THEMES (shell/theme.ts): $tokens, a colour at a share, a theme's own colours over its base.
//  (The game's side -- its API, the profile kept between plays, pages, tab bars, sideways places, badges, the blocks
//   and the presets -- is scripts/test-shell-game.mts.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { Shell, dayKey, freshState, shortNumber, stateFrom, timeText, type Wallet } from '../src/shell/progress.ts';
import { chooseSlot, chosenSlot, clearAll, loadSaveFile, readSlot, saveFileText, slotKey, writeSlot, type Store } from '../src/shell/profile.ts';
import { THEMES, themeOf, themed } from '../src/shell/theme.ts';
import type { Project } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 5).join('\n   ') ?? err}`); }
}

// ------------------------------------------------------------
// 1. PROGRESS
// ------------------------------------------------------------
const MIN = 60000, HOUR = 60 * MIN;
function world(extra: Partial<Project> = {}) {
  const vars: Record<string, number> = { coins: 100, gems: 10, energy: 30 };
  const wallet: Wallet = { get: (n) => Number(vars[n]) || 0, set: (n, v) => { vars[n] = v; } };
  let t = new Date(2026, 11, 1, 10, 0, 0).getTime();
  const project = {
    format: 'pocketforge', version: 1, name: 'shell test', settings: { width: 430, height: 932, background: '#000' }, objects: [], assets: [],
    currencies: [
      { id: 'c1', name: 'coins', start: 100 },
      { id: 'c2', name: 'gems', start: 10 },
      { id: 'c3', name: 'energy', start: 30, max: 99, refill: { minutes: 5, upTo: 30 } },
    ],
    stats: [{ id: 's1', name: 'attack', base: 10 }, { id: 's2', name: 'hp', base: 1000 }],
    upgrades: [
      { id: 'u1', name: 'Fortify', tier: 1, col: 0, levels: 3, cost: { currency: 'coins', base: 10, grow: 2 }, bonus: [{ stat: 'hp', add: 100 }] },
      { id: 'u2', name: 'Rapidfire', tier: 2, col: 0, levels: 1, cost: { currency: 'coins', base: 50 }, needs: ['Fortify'], needLevel: 2, bonus: [{ stat: 'attack', pct: 10 }] },
    ],
    items: [
      { id: 'i1', name: 'Blaster', icon: '🔫', rarity: 'rare', slot: 'weapon', bonus: [{ stat: 'attack', add: 5 }], upgrade: { currency: 'coins', base: 20, grow: 1.5, maxLevel: 3 }, collect: [10, 30] },
      { id: 'i2', name: 'Cannon', icon: '💣', rarity: 'legendary', slot: 'weapon', bonus: [{ stat: 'attack', add: 9 }] },
      { id: 'i3', name: 'Shield', icon: '🛡', rarity: 'common', slot: 'gadget', bonus: [{ stat: 'hp', pct: 20 }] },
      { id: 'i4', name: 'Sharp', icon: '🗡', bonus: [{ stat: 'attack', add: 2 }] },
    ],
    slots: [{ id: 'sl1', name: 'Weapon', kind: 'weapon' }, { id: 'sl2', name: 'Gadget', kind: 'gadget' }],
    tables: [{ id: 't1', name: 'Gear', rows: [{ value: 'Blaster', weight: 1 }] }],
    summons: [{ id: 'm1', name: 'Gear', table: 'Gear', currency: 'gems', cost: 5, cost10: 45, freeHours: 2 }],
    levels: [
      { id: 'l1', name: 'Dustoria', room: 'Battle', cost: { currency: 'energy', amount: 5 }, rewards: { coins: 50 }, chests: [{ wave: 2, rewards: { gems: 1 } }, { wave: 5, rewards: { gems: 3 } }], waves: 5 },
      { id: 'l2', name: 'Frostfell', room: 'Battle', rewards: { coins: 80 } },
    ],
    goals: [{ id: 'g1', name: 'Defeat 50', counter: 'defeat', target: 50, reward: { gems: 5 } }],
    idle: { rates: [{ currency: 'coins', perMinute: 0.5 }], maxHours: 4 },
    ...extra,
  } as unknown as Project;
  let picks = ['Blaster', 'Cannon', 'Shield', 'Sharp'];
  let at = 0;
  const shell = new Shell(project, wallet, () => t, () => picks[at++ % picks.length]);
  return { shell, vars, project, pass: (ms: number) => { t += ms; }, now: () => t, setPicks: (p: string[]) => { picks = p; at = 0; } };
}

await test('⚡ energy comes back 1 every 5 minutes up to 30 -- while the game is closed too -- and not past it', () => {
  const w = world();
  w.shell.tick();
  assert.equal(w.shell.spend('energy', 5), true);
  assert.equal(w.vars.energy, 25);
  assert.equal(Math.round(w.shell.refillIn('energy')), 300);
  w.pass(4 * MIN + 58 * 1000);
  w.shell.tick();
  assert.equal(w.vars.energy, 25);
  assert.equal(timeText(w.shell.refillIn('energy')), '0:02');
  w.pass(3 * 1000);
  w.shell.tick();
  assert.equal(w.vars.energy, 26);
  // closed for an hour: back to its top, no further
  w.pass(HOUR);
  w.shell.tick();
  assert.equal(w.vars.energy, 30);
  assert.equal(w.shell.refillIn('energy'), 0);
  // earned past its top (to its most), it stays: the clock only fills up to its top
  w.shell.earn('energy', 200);
  assert.equal(w.vars.energy, 99);
  w.pass(HOUR); w.shell.tick();
  assert.equal(w.vars.energy, 99);
});
await test('⚡ full until spent: the clock starts when it goes under its top, not before', () => {
  const w = world();
  w.pass(HOUR); w.shell.tick();
  w.shell.spend('energy', 1);
  assert.equal(Math.round(w.shell.refillIn('energy')), 300);
  assert.equal(Math.round(w.shell.fullIn('energy')), 300);
  w.shell.spend('energy', 4);
  assert.equal(Math.round(w.shell.fullIn('energy')), 5 * 300);
});
await test('⏳ a cooldown, and times as words', () => {
  const w = world();
  w.shell.startCool('Free', 2 * 3600 - 3);
  assert.equal(timeText(w.shell.coolLeft('Free')), '1:59:57');
  assert.equal(w.shell.coolReady('Free'), false);
  w.pass(2 * HOUR);
  assert.equal(w.shell.coolReady('Free'), true);
  assert.equal(timeText(65), '1:05');
  assert.equal(timeText(0), '0:00');
  assert.equal(timeText(3 * 86400 + 3600), '3d 01:00');
});
await test('🔢 numbers made short', () => {
  assert.deepEqual([950, 1100, 5350, 12345, 123456, 1250000, 3.2e9, -4200].map(shortNumber), ['950', '1.1K', '5.35K', '12.3K', '123K', '1.25M', '3.2B', '-4.2K']);
});
await test('🏕 idle: half a coin a minute, up to 4 hours; claimed, it starts again', () => {
  const w = world();
  w.pass(30 * MIN);
  assert.deepEqual(w.shell.idleNow().amounts, { coins: 15 });
  assert.equal(w.shell.idleNow().ready, true);
  w.pass(10 * HOUR);
  const n = w.shell.idleNow();
  assert.equal(n.minutes, 240); assert.equal(n.full, true); assert.deepEqual(n.amounts, { coins: 120 });
  assert.deepEqual(w.shell.claimIdle(2), { coins: 240 });
  assert.equal(w.vars.coins, 340);
  assert.equal(w.shell.idleNow().ready, false);
});
await test('🌳 upgrades: costs that grow, what they need, their states, bought and rung', () => {
  const w = world();
  assert.equal(w.shell.upgradeState('Rapidfire'), 'locked');
  assert.equal(w.shell.upgradeCost('Fortify'), 10);
  assert.equal(w.shell.buyUpgrade('Fortify'), true);
  assert.equal(w.shell.upgradeCost('Fortify'), 20);
  assert.equal(w.shell.upgradeState('Rapidfire'), 'locked');
  w.shell.buyUpgrade('Fortify');
  assert.equal(w.shell.upgradeState('Rapidfire'), 'ready');
  assert.equal(w.vars.coins, 70);
  assert.equal(w.shell.buyUpgrade('Rapidfire'), true);
  assert.equal(w.shell.upgradeState('Rapidfire'), 'max');
  assert.equal(w.shell.buyUpgrade('Rapidfire'), false);
  assert.equal(w.shell.upgradeState('Fortify'), 'short');
  assert.deepEqual(w.shell.rings.filter((r) => r.type === 'upgraded').map((r) => r.name), ['Fortify', 'Fortify', 'Rapidfire']);
  // 📈 totals: hp 1000 + 2×100; attack 10 × 110%
  assert.equal(w.shell.total('hp'), 1200);
  assert.equal(w.shell.total('attack'), 11);
  assert.equal(w.shell.totalText('hp'), '1.2K');
});
await test('🛡 equipment: given, worn in its slot, auto equip by a stat, upgraded, removed', () => {
  const w = world();
  const b = w.shell.giveGear('Blaster');
  const c = w.shell.giveGear('Cannon');
  w.shell.giveGear('Shield');
  assert.equal(w.shell.equip(b.id), true);
  assert.equal(w.shell.worn('Weapon')?.item, 'Blaster');
  assert.equal(w.shell.total('attack'), 15);
  w.shell.autoEquip('attack');
  assert.equal(w.shell.worn('Weapon')?.item, 'Cannon');
  assert.equal(w.shell.worn('Gadget')?.item, 'Shield');
  assert.equal(w.shell.total('attack'), 19);
  assert.equal(w.shell.total('hp'), 1200);
  // upgrading a piece: 20, then 30, then at its top
  assert.equal(w.shell.gearCost(b.id), 20);
  assert.equal(w.shell.upgradeGear(b.id), true);
  assert.equal(w.shell.gearCost(b.id), 30);
  w.shell.upgradeGear(b.id);
  assert.equal(w.shell.gearCost(b.id), 0);
  assert.equal(w.shell.upgradeGear(b.id), false);
  assert.equal(w.vars.coins, 50);
  w.shell.equip('Blaster');
  assert.equal(w.shell.total('attack'), 25);
  assert.equal(w.shell.gearList()[0].item, 'Blaster');
  assert.equal(w.shell.equip('Sharp'), false, 'an item with no slot');
  assert.equal(w.shell.removeGear(b.id), true);
  assert.equal(w.shell.worn('Weapon'), null);
  assert.equal(w.shell.gearList().length, 2);
  void c;
});
await test('🃏 the collection: uses toward the next level, rung as it levels', () => {
  const w = world();
  assert.equal(w.shell.useLevel('Blaster'), 1);
  w.shell.addUse('Blaster', 9);
  assert.deepEqual(w.shell.useNext('Blaster'), { have: 9, need: 10 });
  w.shell.addUse('Blaster');
  assert.equal(w.shell.useLevel('Blaster'), 2);
  w.shell.addUse('Blaster', 100);
  assert.equal(w.shell.useLevel('Blaster'), 3);
  assert.deepEqual(w.shell.useNext('Blaster'), { have: 110, need: 0 });
  assert.equal(w.shell.rings.filter((r) => r.type === 'levelUp').length, 2);
});
await test('🎰 summons: the free one, then paid; ten at once; gear given', () => {
  const w = world();
  assert.equal(w.shell.freeIn('Gear'), 0);
  assert.deepEqual(w.shell.doSummon('Gear'), ['Blaster']);
  assert.equal(w.vars.gems, 10, 'the free one costs nothing');
  assert.equal(timeText(w.shell.freeIn('Gear')), '2:00:00');
  assert.deepEqual(w.shell.doSummon('Gear'), ['Cannon']);
  assert.equal(w.vars.gems, 5);
  assert.deepEqual(w.shell.doSummon('Gear', 10), [], 'can’t pay for ten');
  w.vars.gems = 50;
  assert.equal(w.shell.doSummon('Gear', 10).length, 10);
  assert.equal(w.vars.gems, 5);
  assert.equal(w.shell.state.gear.length, 12);
});
await test('🗺 levels: locked until the one before is won; energy paid; rewards; chests the first time reached', () => {
  const w = world();
  assert.equal(w.shell.levelState('Dustoria'), 'open');
  assert.equal(w.shell.levelState('Frostfell'), 'locked');
  assert.equal(w.shell.startLevel('Frostfell'), '');
  assert.equal(w.shell.startLevel('Dustoria'), 'Battle');
  assert.equal(w.vars.energy, 25);
  assert.deepEqual(w.shell.finishLevel('Dustoria', false, 3), { rewards: { gems: 1 }, chests: [2] });
  assert.equal(w.shell.levelState('Frostfell'), 'locked');
  assert.deepEqual(w.shell.finishLevel('Dustoria', true, 5), { rewards: { coins: 50, gems: 3 }, chests: [5] });
  assert.deepEqual(w.shell.finishLevel('Dustoria', true, 5), { rewards: { coins: 50 }, chests: [] });
  assert.equal(w.shell.levelState('Dustoria'), 'beaten');
  assert.equal(w.shell.levelState('Frostfell'), 'open');
  assert.equal(w.shell.furthestLevel(), 1);
  w.vars.energy = 2;
  assert.equal(w.shell.startLevel('Dustoria'), '', 'not enough energy');
});
await test('📋 daily goals: counted, claimed once, and started again the next day', () => {
  const w = world();
  w.shell.goalAdd('defeat', 30);
  assert.deepEqual(w.shell.goalNow('Defeat 50'), { have: 30, target: 50, done: false, claimed: false });
  assert.equal(w.shell.claimGoal('Defeat 50'), false);
  w.shell.goalAdd('defeat', 25);
  assert.equal(w.shell.anyGoalReady(), true);
  assert.equal(w.shell.claimGoal('Defeat 50'), true);
  assert.equal(w.vars.gems, 15);
  assert.equal(w.shell.claimGoal('Defeat 50'), false);
  w.pass(24 * HOUR);
  w.shell.tick();
  assert.deepEqual(w.shell.goalNow('Defeat 50'), { have: 0, target: 50, done: false, claimed: false });
  assert.equal(w.shell.rings.some((r) => r.type === 'newDay' && r.name === dayKey(w.now())), true);
});
await test('🃏 picks between waves: three different, taken into the run, their bonuses counted, gone with the run', () => {
  const w = world();
  w.setPicks(['Sharp', 'Sharp', 'Cannon', 'Shield']);
  assert.deepEqual(w.shell.offer('Gear', 3), ['Sharp', 'Cannon', 'Shield']);
  w.shell.takePick('Sharp');
  assert.equal(w.shell.total('attack'), 12);
  w.shell.clearRun();
  assert.equal(w.shell.total('attack'), 10);
});
await test('a state read from a save: every part there, nonsense left out, picks never kept', () => {
  const now = Date.now();
  const s = stateFrom({ ups: { Fortify: 2 }, gear: [{ id: 'g1', item: 'Blaster', level: '3' }, { bad: 1 }], picks: ['x'], goals: 'no' }, now);
  assert.deepEqual(s.ups, { Fortify: 2 });
  assert.deepEqual(s.gear, [{ id: 'g1', item: 'Blaster', level: 3 }]);
  assert.deepEqual(s.picks, []);
  assert.deepEqual(s.goals, freshState(now).goals);
  assert.deepEqual(stateFrom(null, now), freshState(now));
});

// ------------------------------------------------------------
// 2. THE PROFILE SAVE
// ------------------------------------------------------------
function memStore(): Store & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, String(v)), removeItem: (k) => void map.delete(k) };
}
await test('💾 slots: slot 1 is the game’s own save (as it always was); the slot chosen is kept', () => {
  const s = memStore();
  assert.equal(slotKey('Ants'), 'pocketforge-save:Ants');
  assert.equal(slotKey('Ants', 2), 'pocketforge-save:Ants#2');
  assert.equal(chosenSlot('Ants', 3, s), 1);
  chooseSlot('Ants', 2, s);
  assert.equal(chosenSlot('Ants', 3, s), 2);
  assert.equal(chosenSlot('Ants', 1, s), 1, 'never past the slots the game has');
  writeSlot('Ants', 2, { vars: { coins: 5 }, at: 1 }, s);
  assert.deepEqual(readSlot('Ants', 2, s), { vars: { coins: 5 }, at: 1 });
  clearAll('Ants', 3, s);
  assert.equal(readSlot('Ants', 2, s), null);
  assert.equal(chosenSlot('Ants', 3, s), 1);
});
await test('💾 a save file out, and back in (only into the same game; never anything but numbers and words)', () => {
  const s = memStore();
  writeSlot('Ants', 1, { vars: { coins: 77 }, shell: { ups: { Fortify: 1 } } }, s);
  const text = saveFileText('Ants', 1, s);
  assert.equal(loadSaveFile('Ants', 3, text, s), '');
  assert.deepEqual(readSlot('Ants', 3, s), { vars: { coins: 77 }, shell: { ups: { Fortify: 1 } } });
  assert.match(loadSaveFile('Bees', 1, text, s), /for “Ants”/);
  assert.match(loadSaveFile('Ants', 1, '{nope', s), /isn’t a save file/);
  assert.match(loadSaveFile('Ants', 1, '{"format":"x"}', s), /PocketForge/);
});

// ------------------------------------------------------------
// 3. THEMES
// ------------------------------------------------------------
await test('🎨 $tokens are the theme’s; a colour of its own stays; a share makes it see-through; a theme’s own colours over its base', () => {
  const t = themeOf(null);
  assert.equal(themed('$primary', t), THEMES.shell.colours.primary);
  assert.equal(themed('#ff0000', t), '#ff0000');
  assert.equal(themed('$nope', t), '$nope');
  assert.equal(themed('$panel@0.5', t), THEMES.shell.colours.panel + '80');
  const g = themeOf({ theme: { base: 'galaxy', colours: { primary: '#123456' }, round: 20 } });
  assert.equal(themed('$primary', g), '#123456');
  assert.equal(themed('$spend', g), THEMES.galaxy.colours.spend);
  assert.equal(g.round, 20);
  assert.equal(themeOf({ theme: { base: 'neutral' } }).glow, false);
});

for (const f of failures) console.error(f);
console.log(`${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
