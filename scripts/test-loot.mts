// scripts/test-loot.mts
// ------------------------------------------------------------
// 🎁 Tests for loot (loot.ts, Game.dropLoot, 🎁 Drops loot, the 🎁 Drop loot block), without a browser:
//   npx tsx scripts/test-loot.mts
//
//  1. THE LIST: "Coin 60, Gold Coin 2.5, Heart, nothing 20" read as names and weights; picks by weight; chances in words.
//  2. COMPILE: 🎁 Drops loot at its defaults and at edge settings makes events whose code compiles in the runtime's
//     own wrapper -- no `var`, no top-level `return` -- and so does every event it offers, and the block's code.
//  3. THE CARD: summaries and warnings; settings shown only when they matter.
//  4. THE REAL RUNTIME (runtime.ts's own Game, its page stubbed), plain and turned into events: an enemy that drops as
//     it's destroyed (picks, always, nothing, a table, scattered and popped, inside the room); a chest opened by
//     touch with and without its key; one tapped; one opened by a message; one ready again after a while; dropping
//     as ❤️ Health says "died"; a name that's no node; the block.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { BLOCK_MAP, eventToCode } from '../src/blocks.ts';
import { chancesText, isNothing, lootChances, lootList, pickLoot, scatterOffsets } from '../src/loot.ts';
import type { Action, EventDef, ObjectDef, Project } from '../src/types.ts';
import {
  BEHAVIOUR_MAP, addBehaviour, addOptional, behaviourEvents, optionalOf, setSetting, shownSettings, summaryOf, turnIntoEvents, usesOf, warnOf,
  type BehaviourUse, type Settings,
} from '../src/behaviours/index.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 4).join('\n   ') ?? err}`); }
}

// ------------------------------------------------------------
// 1. THE LIST
// ------------------------------------------------------------
test('a list reads as names and weights', () => {
  assert.deepEqual(lootList('Coin 60, Gold Coin 2.5, Heart, nothing 20'), [
    { name: 'Coin', weight: 60 }, { name: 'Gold Coin', weight: 2.5 }, { name: 'Heart', weight: 1 }, { name: '', weight: 20 },
  ]);
  assert.deepEqual(lootList(' Gem 30% ;Key\n- 5,, '), [{ name: 'Gem', weight: 30 }, { name: 'Key', weight: 1 }, { name: '', weight: 5 }]);
  assert.deepEqual(lootList(''), []);
  assert.deepEqual(lootList(undefined), []);
  assert.deepEqual(lootList('Level 2 Key'), [{ name: 'Level 2 Key', weight: 1 }], 'a number inside a name is the name');
  assert.deepEqual(lootList('Coin 0'), [{ name: 'Coin', weight: 0 }]);
  assert.ok(isNothing('Nothing') && isNothing(' none ') && isNothing('-') && isNothing('') && !isNothing('Coin'));
});
test('picks go by weight; nothing comes back as \'\'', () => {
  const list = lootList('Coin 3, Gem 1');
  assert.equal(pickLoot(list, () => 0), 'Coin');
  assert.equal(pickLoot(list, () => 0.74), 'Coin');
  assert.equal(pickLoot(list, () => 0.76), 'Gem');
  assert.equal(pickLoot(list, () => 0.999), 'Gem');
  assert.equal(pickLoot(lootList('Coin 1, nothing 1'), () => 0.9), '');
  assert.equal(pickLoot(lootList('Coin 0'), () => 0.5), '', 'nothing can come up');
  assert.equal(pickLoot([], () => 0.5), '');
  let coins = 0;
  for (let i = 0; i < 4000; i++) if (pickLoot(list) === 'Coin') coins++;
  assert.ok(coins > 2800 && coins < 3200, `about three in four: ${coins}`);
});
test('chances in words', () => {
  assert.equal(chancesText(lootList('Coin 60, Gem 30, Heart 10')), 'Coin 60% · Gem 30% · Heart 10%');
  assert.equal(chancesText(lootList('Coin 1, Coin 1, nothing 2')), 'Coin 50% · nothing 50%');
  assert.equal(chancesText(lootList('Coin 1000, Gem 1')), 'Coin 100% · Gem <1%');
  assert.deepEqual(lootChances(lootList('Coin 0')), []);
});
test('scatter: evenly round, within its reach', () => {
  const ring = scatterOffsets(4, 40, 0, () => 0.5);
  assert.equal(ring.length, 4);
  for (const { dx, dy } of ring) { const r = Math.hypot(dx, dy); assert.ok(r >= 40 * 0.65 - 1e-9 && r <= 40 + 1e-9, `${r}`); }
  assert.ok(Math.abs(ring[0].dx - 40 * 0.825) < 1e-9 && Math.abs(ring[0].dy) < 1e-9, 'the first at the ring\'s turn');
  assert.deepEqual(scatterOffsets(3, 0, 1).map(({ dx, dy }) => Math.hypot(dx, dy)), [0, 0, 0], '0: on the spot');
  assert.ok(Math.hypot(scatterOffsets(1, 50, 0, () => 0.999)[0].dx, scatterOffsets(1, 50, 0, () => 0.999)[0].dy) <= 50);
});

// ------------------------------------------------------------
// 2. COMPILE
// ------------------------------------------------------------
type Fn = (self: unknown, game: unknown, other: unknown) => void;
function compileEvent(def: EventDef): Fn {
  const body = `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
  return new Function('self', 'game', 'other', body) as Fn;
}
const sprite = (emoji = '🧰', w = 40, h = 40) => ({ shape: 'emoji' as const, emoji, color: '#fff', w, h });
const node = (name: string, events: EventDef[] = [], extra: Partial<ObjectDef> = {}): ObjectDef => ({ id: 'o-' + name, name, sprite: sprite(), events, ...extra });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};
const codeBlock = (text: string): Action => ({ block: 'code', args: { code: text } });
const def = BEHAVIOUR_MAP.loot;
test('it is registered in 🎒 Items', () => { assert.ok(def); assert.equal(def.group, '🎒 Items'); });
function settingsToTry(): Settings[] {
  const out: Settings[] = [{}];
  for (const s of def.settings) {
    const vals: Settings[string][] =
      s.kind === 'bool' ? [true, false]
        : s.kind === 'choice' ? [...(s.options ?? []).map(([v]) => v), 'from-a-newer-version']
          : s.kind === 'number' ? ['', 0, -5, 0.05, 3.25, 99999, s.min ?? 1, s.max ?? 100, 'abc']
            : s.kind === 'object' ? ['', 'Hero', 'Hero, Ant', 'Bob\'s "Hut"']
              : ['', 'x', 'Key', 'Coin 60, Gem 30', 'it\'s "q"', 'nothing', 'a\nb', 'a b // z'];
    for (const v of vals) out.push({ [s.key]: v });
  }
  for (const when of ['destroyed', 'died', 'tapped', 'touched', 'message']) for (const after of ['stays', 'gone', 'again']) for (const needs of ['', 'Key', 'Gold "Key"\nx']) {
    out.push({ when, after, needs, opened: '📭', from: 'table', table: 'Loot', count: 1, countMax: 3, always: 'Map', sound: 'mine', soundName: 'Chime' });
    out.push({ when, after, needs, keyKept: true, nothing: 50, sound: 'none', burst: 'none', pop: false });
  }
  return out;
}
test('every setting compiles (and so does every event it offers)', () => {
  let n = 0;
  for (const s of settingsToTry()) {
    const obj = node('Chest');
    const use = withUse(obj, 'loot', s);
    for (const o of optionalOf(use)) addOptional(obj, use, o.key);
    for (const ev of [...behaviourEvents(obj), ...obj.events]) {
      const c = eventToCode(ev);
      assert.ok(!/(^|[^\w.])var\s/.test(c), 'no var');
      assert.ok(!/^\s*return\b/m.test(c.split('\n').filter((l) => !l.startsWith(' ')).join('\n')), 'no top-level return');
      compileEvent(ev);
      n++;
    }
  }
  assert.ok(n > 400, `${n}`);
});
test('words are never code: a line break in a name never ends a comment', () => {
  const obj = node('Chest');
  withUse(obj, 'loot', { when: 'touched', needs: 'Key\ngame.hacked = 1;', always: 'Map game.hacked = 2;', list: 'Coin\ngame.hacked = 3; 5', opened: '📭\ngame.hacked = 4;' });
  const g: any = { dropLoot: () => [], dt: 1 / 60, time: 0, all: () => [], controlled: null, listOf: () => [], message() {}, send() {}, beep() {}, burst() {}, names: {}, vars: {} };
  const self: any = { vars: {}, emoji: '🧰', cx: 0, cy: 0, visible: true, touches: () => true, alive: true, destroy() {} };
  for (const ev of behaviourEvents(obj)) compileEvent(ev)(self, g, null);
  assert.equal(g.hacked, undefined);
});
test('the 🎁 Drop loot block compiles', () => {
  const b = BLOCK_MAP.dropLoot;
  assert.ok(b && b.category === 'Items');
  compileEvent({ type: 'step', actions: [{ block: 'dropLoot', args: { from: 'Coin 60, Gem "30"', count: '2', scatter: '' } }] });
  assert.match(eventToCode({ type: 'step', actions: [{ block: 'dropLoot', args: { from: 'Chest loot', count: '', scatter: '0' } }] }), /game\.dropLoot\("Chest loot", self\.cx, self\.cy, 1, \{ scatter: 0 \}\)/);
});

// ------------------------------------------------------------
// 3. THE CARD
// ------------------------------------------------------------
test('summaries and warnings', () => {
  const obj = node('Bug');
  const use = withUse(obj, 'loot');
  assert.equal(summaryOf(use), '💀 destroyed · 1 × Coin 60% · Gem 30% · Heart 10%');
  setSetting(use, 'countMax', 3); setSetting(use, 'always', 'Key');
  assert.equal(summaryOf(use), '💀 destroyed · 1 to 3 × Coin 60% · Gem 30% · Heart 10% · + Key');
  assert.equal(warnOf(use, obj), null);
  setSetting(use, 'list', ''); setSetting(use, 'always', '');
  assert.match(warnOf(use, obj) ?? '', /drops nothing/);
  setSetting(use, 'from', 'table');
  assert.match(warnOf(use, obj) ?? '', /random table/);
  setSetting(use, 'table', 'Loot');
  assert.equal(summaryOf(use), '💀 destroyed · 1 to 3 × 🎲 Loot');
  setSetting(use, 'when', 'died');
  assert.match(warnOf(use, obj) ?? '', /Health & damage/);
  withUse(obj, 'health');
  assert.equal(warnOf(use, obj), null);
  const chest = node('Chest');
  const c = withUse(chest, 'loot', { when: 'touched', needs: 'Key', after: 'again', again: 20 });
  assert.equal(summaryOf(c), '🤝 touched · 1 × Coin 60% · Gem 30% · Heart 10% · 🔑 Key · again after 20 s');
});
test('settings shown only when they matter', () => {
  const keys = (s: Settings) => { const o = node('X'); return shownSettings(withUse(o, 'loot', s)).map((d) => d.key); };
  const plain = keys({});
  for (const k of ['needs', 'after', 'again', 'opened', 'message', 'by', 'table', 'soundName', 'keyKept']) assert.ok(!plain.includes(k), k);
  assert.ok(plain.includes('list'));
  assert.ok(keys({ from: 'table' }).includes('table') && !keys({ from: 'table' }).includes('list'));
  assert.ok(keys({ when: 'touched' }).includes('by') && keys({ when: 'touched' }).includes('needs') && keys({ when: 'touched' }).includes('opened'));
  assert.ok(keys({ when: 'message' }).includes('message') && !keys({ when: 'message' }).includes('by'));
  assert.ok(keys({ when: 'tapped', needs: 'Key' }).includes('keyKept'));
  assert.ok(keys({ when: 'tapped', after: 'again' }).includes('again'));
  assert.ok(!keys({ when: 'tapped', after: 'gone' }).includes('opened'));
  const offered = (s: Settings) => { const o = node('X'); return optionalOf(withUse(o, 'loot', s)).map((e) => e.key); };
  assert.deepEqual(offered({}), []);
  assert.deepEqual(offered({ when: 'died' }), ['dropped']);
  assert.deepEqual(offered({ when: 'touched', needs: 'Key', after: 'again' }), ['dropped', 'locked', 'ready']);
});

// ------------------------------------------------------------
// 4. THE REAL RUNTIME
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
function realGame(objects: ObjectDef[], scene: [ObjectDef, number, number][], extra: Partial<Project> = {}) {
  const project = {
    format: 'pocketforge', version: 1, name: `loot test ${Math.random()}`, settings: { width: 800, height: 600, background: '#000', silentSound: false },
    objects, assets: [], ...extra,
    rooms: [{ id: 'r1', name: 'Room', scene: scene.map(([o, x, y], i) => ({ id: `i${i}`, objectId: o.id, x, y })) }],
  } as unknown as Project;
  const game: any = new real.Game(project, real.stub);
  game.heard = []; game.beeps = []; game.bursts = []; game.said = [];
  game.beep = (p: number, l: number) => game.beeps.push([p, l]);
  game.burst = (kind: string) => game.bursts.push(kind);
  const say = game.message.bind(game);
  game.message = (t: string, s?: number) => { game.said.push(t); say(t, s); };
  const errors: string[] = [], warned: string[] = [];
  game.log = (msg: string, kind: string) => { if (kind === 'error') errors.push(msg); };
  const warnOnce = game.warnOnce?.bind(game);
  game.warnOnce = (msg: string) => { warned.push(msg); warnOnce?.(msg); };
  return {
    game, errors, warned,
    step: (n = 1) => { for (let i = 0; i < n; i++) { game.dt = 1 / 60; game.realDt = 1 / 60; game.update(); } },
    all: (name: string) => game.all(name),
  };
}
const hear = (obj: ObjectDef, note = '1') => {
  for (const use of usesOf(obj)) for (const o of optionalOf(use)) {
    const ev = addOptional(obj, use, o.key);
    ev?.actions.push(codeBlock(`game.heard.push(${JSON.stringify(ev.param ?? ev.type)} + ':' + (${note}));`));
  }
};
const coin = () => node('Coin', [], { sprite: sprite('🪙', 20, 20) });
const gem = () => node('Gem', [], { sprite: sprite('💎', 20, 20) });
const key = () => node('Key', [], { sprite: sprite('🔑', 20, 20) });

for (const turned of [false, true]) {
  const turn = (...objs: ObjectDef[]) => { if (turned) for (const o of objs) while (usesOf(o).length) turnIntoEvents(o, 0); };
  const say = turned ? ' (turned into events)' : '';

  test(`real runtime${say}: destroyed, it drops its picks and what it always drops -- popping out round it, inside the room`, () => {
    const bug = node('Bug'); withUse(bug, 'loot', { list: 'Coin 1', count: 2, always: 'Key', scatter: 60 });
    const coinN = coin(), keyN = key();
    turn(bug);
    const { game, errors, step, all } = realGame([bug, coinN, keyN], [[bug, 380, 280]]);
    step(2);
    const b = all('Bug')[0];
    const cx = b.cx, cy = b.cy;
    b.destroy();
    step(1);
    assert.equal(all('Coin').length, 2);
    assert.equal(all('Key').length, 1);
    const made = [...all('Coin'), ...all('Key')];
    assert.ok(made.every((m: any) => m.w < 20), 'popping: not yet its size');
    step(40);
    for (const m of made) {
      assert.equal(m.w, 20); assert.equal(m.h, 20);
      const r = Math.hypot(m.cx - cx, m.cy - cy);
      assert.ok(r <= 60 * 1.12 + 1, `within its scatter (a little past, as it pops): ${r}`);
      assert.ok(r >= 60 * 0.65 - 15, `spread round it: ${r}`);
    }
    assert.deepEqual(game.beeps.length, 1, 'one pop');
    assert.deepEqual(game.bursts, ['sparks']);
    assert.deepEqual(errors, []);
  });

  test(`real runtime${say}: at the room's edge, its loot lands inside the room; scatter 0 and no pop: on the spot`, () => {
    const bug = node('Bug'); withUse(bug, 'loot', { list: 'Coin', count: 6, scatter: 200 });
    const rock = node('Rock'); withUse(rock, 'loot', { list: 'Gem', scatter: 0, pop: false });
    const coinN = coin(), gemN = gem();
    turn(bug, rock);
    const { step, all } = realGame([bug, rock, coinN, gemN], [[bug, 0, 0], [rock, 400, 300]]);
    step(2);
    const r = all('Rock')[0];
    all('Bug')[0].destroy(); r.destroy();
    step(60);
    for (const c of all('Coin')) assert.ok(c.x >= -0.5 && c.y >= -0.5 && c.x + c.w <= 800.5 && c.y + c.h <= 600.5, `${c.x},${c.y}`);
    const g = all('Gem')[0];
    assert.ok(Math.abs(g.cx - r.cx) < 1e-6 && Math.abs(g.cy - r.cy) < 1e-6, 'on the spot');
  });

  test(`real runtime${say}: a 🎲 table (with "nothing"), nothing at 100%, and how many picks`, () => {
    const a = node('A'); withUse(a, 'loot', { from: 'table', table: 'Drops', count: 5 });
    const b = node('B'); withUse(b, 'loot', { list: 'Coin', count: 5, nothing: 100 });
    const c = node('C'); withUse(c, 'loot', { list: 'Coin 1, nothing 1', count: 20, countMax: 20 });
    turn(a, b, c);
    const tables = [{ id: 't1', name: 'Drops', rows: [{ value: 'Gem', weight: 1 }, { value: 'nothing', weight: 0 }] }];
    const { step, all } = realGame([a, b, c, coin(), gem()], [[a, 100, 100], [b, 300, 100], [c, 500, 100]], { tables } as Partial<Project>);
    step(2);
    all('A')[0].destroy(); step(1);
    assert.equal(all('Gem').length, 5);
    all('B')[0].destroy(); step(1);
    assert.equal(all('Coin').length, 0);
    all('C')[0].destroy(); step(1);
    const n = all('Coin').length;
    assert.ok(n > 2 && n < 18, `about half of 20: ${n}`);
  });

  test(`real runtime${say}: a chest the hero touches -- locked without its key (said once), opened with it (key used up), stays opened`, () => {
    const chest = node('Chest'); withUse(chest, 'loot', { when: 'touched', list: 'Gem', needs: 'Key', opened: '📭' });
    hear(chest, 'self.vars._loot.by ? self.vars._loot.by.name : "?"');
    const hero = node('Hero', [], { playable: true }); withUse(hero, 'inventory');
    turn(chest, hero);
    const { game, step, all } = realGame([chest, hero, gem()], [[hero, 100, 100], [chest, 400, 100]]);
    step(2);
    const h = all('Hero')[0], c = all('Chest')[0];
    h.x = c.x; h.y = c.y;
    step(30);
    assert.equal(all('Gem').length, 0, 'locked');
    assert.deepEqual(game.said, ['🔒 It needs a Key'], 'said once while they stand on it');
    assert.deepEqual(game.heard, ['locked:Hero']);
    h.x = 100; step(30); h.x = c.x; step(2);
    assert.equal(game.said.length, 2, 'again as they come back to it');
    game.listOf(h.vars._bag.list, h).push('Key');
    step(2);
    assert.equal(all('Gem').length, 1, 'opened');
    assert.deepEqual(game.listOf(h.vars._bag.list, h), [], 'the key used up');
    assert.equal(c.emoji, '📭');
    assert.ok(game.heard.includes('dropped loot:Hero'));
    step(60);
    assert.equal(all('Gem').length, 1, 'once');
  });

  test(`real runtime${say}: a chest tapped (the key kept), gone after; one opened by a message (by who sent it)`, () => {
    const chest = node('Chest'); withUse(chest, 'loot', { when: 'tapped', list: 'Coin', needs: 'Key', keyKept: true, after: 'gone' });
    const box = node('Box'); withUse(box, 'loot', { when: 'message', message: 'smash', list: 'Gem' });
    hear(box, 'self.vars._loot.by ? self.vars._loot.by.name : "none"');
    const hero = node('Hero', [], { playable: true }); withUse(hero, 'inventory');
    turn(chest, box, hero);
    const { game, step, all } = realGame([chest, box, hero, coin(), gem()], [[hero, 100, 100], [chest, 400, 100], [box, 600, 300]]);
    step(2);
    const h = all('Hero')[0];
    game.listOf(h.vars._bag.list, h).push('Key');
    const c = all('Chest')[0];
    game.ringOn(c, 'tapSelf', null);
    step(2);
    assert.equal(all('Coin').length, 1);
    assert.deepEqual(game.listOf(h.vars._bag.list, h), ['Key'], 'kept');
    assert.equal(all('Chest').length, 0, 'gone');
    // (sent by the hero: as its own event would send it)
    game.curSelf = h; game.send('smash', all('Box')[0]); game.curSelf = null;
    step(2);
    assert.equal(all('Gem').length, 1);
    assert.ok(game.heard.includes('dropped loot:Hero'), JSON.stringify(game.heard));
  });

  test(`real runtime${say}: a berry bush -- tapped, opened, ready again after its time, back as it was`, () => {
    const bush = node('Bush', [], { sprite: sprite('🌳') }); withUse(bush, 'loot', { when: 'tapped', list: 'Coin', after: 'again', again: 1, opened: '🪵' });
    hear(bush);
    const hero = node('Hero', [], { playable: true });
    turn(bush);
    const { game, step, all } = realGame([bush, hero, coin()], [[hero, 100, 100], [bush, 400, 100]]);
    step(2);
    const b = all('Bush')[0];
    game.ringOn(b, 'tapSelf', null); step(1);
    assert.equal(b.emoji, '🪵');
    game.ringOn(b, 'tapSelf', null); step(1);
    assert.equal(all('Coin').length, 1, 'not again yet');
    step(70);
    assert.equal(b.emoji, '🌳', 'back as it was');
    assert.ok(game.heard.includes('ready:1'));
    game.ringOn(b, 'tapSelf', null); step(1);
    assert.equal(all('Coin').length, 2, 'again');
  });

  test(`real runtime${say}: dropping as ❤️ Health runs out ("died"), even when it comes back`, () => {
    const slime = node('Slime'); withUse(slime, 'health', { most: 1, end: 'respawn', wait: 0.5 }); withUse(slime, 'loot', { when: 'died', list: 'Coin', count: 3 });
    turn(slime);
    const { game, step, all } = realGame([slime, coin()], [[slime, 300, 300]]);
    step(2);
    const s = all('Slime')[0];
    s.vars.hp = 0;
    step(3);
    assert.equal(all('Coin').length, 3, JSON.stringify(s.vars._health));
    assert.equal(all('Slime').length, 1, 'it comes back: not destroyed');
    void game;
  });

  test(`real runtime${say}: a name that's no node is said once and nothing breaks; the block drops too`, () => {
    const bug = node('Bug'); withUse(bug, 'loot', { list: 'Ghost', count: 3 });
    const thrower = node('Thrower', [{ type: 'create', actions: [{ block: 'dropLoot', args: { from: 'Coin 1, Gem 1', count: '4', scatter: '10' } }] }]);
    turn(bug);
    const { step, all, warned, errors } = realGame([bug, thrower, coin(), gem()], [[bug, 300, 300], [thrower, 500, 300]]);
    step(2);
    all('Bug')[0].destroy(); step(2);
    assert.equal(warned.filter((w) => /Ghost/.test(w)).length >= 1, true);
    assert.equal(errors.filter((e) => /Ghost/.test(e)).length, 1, 'said once: ' + JSON.stringify(errors));
    assert.deepEqual(errors.filter((e) => !/Ghost/.test(e)), []);
    assert.equal(all('Coin').length + all('Gem').length, 4, 'the block\'s four');
  });
}

if (failures.length) {
  console.log(failures.join('\n'));
  console.log(`🎁 loot: ${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🎁 loot: all ${passed} tests passed`);
