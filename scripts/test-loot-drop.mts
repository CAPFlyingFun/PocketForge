// scripts/test-loot-drop.mts
// ------------------------------------------------------------
// 🎒 Tests for 🎒 Loot drop, without a browser:   npx tsx scripts/test-loot-drop.mts
//  1. PARSE: the table line, the picks, variable names, rarity.
//  2. COMPILE: settings at their edges make events that compile as runtime.ts compile() does.
//  3. PLAY (a small stand-in game): the weights, counts, floating text, 📨 "loot", pickups that bounce / are pulled
//     in by the magnet / are collected, a node with no pickup node, rarity colours, ❤️ Health ending it.
//     (lootDrop and health aren't in index.ts's list yet: put in it here.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';
import { lootDrop, lootTable, picksOf, rarityOf, varName } from '../src/behaviours/lootDrop.ts';
import { health } from '../src/behaviours/health.ts';

for (const d of [lootDrop, health]) if (!BEHAVIOUR_MAP[d.id]) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`x ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`); }
}
const realRandom = Math.random;
function seed(n: number) {
  let a = n >>> 0;
  Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const random = (a, b) => game.random(a, b);\nconst dt = game.dt;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', 'other', wrap(def)) as Fn;
const node = (name: string, events: EventDef[] = [], size = 20): ObjectDef =>
  ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🪙', color: '#fff', w: size, h: size }, events });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  assert.ok(use, `${id} added`);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

// ---------- a stand-in game: copies, variables, spawn, send, pop, a frame ----------
class Inst {
  x: number; y: number; w: number; h: number; alive = true; visible = true; vars: Record<string, any> = {};
  events: { def: EventDef; fn: Fn }[] = [];
  constructor(public obj: ObjectDef, public game: Game, x: number, y: number) { this.x = x; this.y = y; this.w = obj.sprite.w; this.h = obj.sprite.h; }
  get name() { return this.obj.name; }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  burst(..._a: unknown[]) {}
  touches(o: Inst) { return this.x < o.x + o.w && this.x + this.w > o.x && this.y < o.y + o.h && this.y + this.h > o.y; }
  destroy() {
    if (!this.alive) return;
    this.alive = false;
    for (const ev of this.events) if (ev.def.type === 'destroyed') this.game.run(ev.fn, this, null);
  }
}
class Game {
  width = 800; height = 600; time = 0; dt = 1 / 60;
  vars: Record<string, any> = {};
  instances: Inst[] = [];
  nodes: Record<string, ObjectDef> = {};
  pops: { text: string; x: number; y: number; colour: string }[] = [];
  bursts: string[] = [];
  sent: string[] = [];
  controlledInst: Inst | null = null;
  cur: Inst | null = null;
  names = new Proxy({}, { has: () => false });
  get controlled() { return this.controlledInst && this.controlledInst.alive ? this.controlledInst : null; }
  random(a = 0, b = 1) { return a + Math.random() * (b - a); }
  pop(text: unknown, x: number, y: number, colour = '#ffffff') { this.pops.push({ text: String(text), x, y, colour }); }
  burst(_k: string, _x: number, _y: number, _n?: number, colour?: string) { this.bursts.push(String(colour)); }
  all(names: unknown) { const want = String(names).split(',').map((n) => n.trim()); return this.instances.filter((i) => i.alive && want.includes(i.name)); }
  spawn(name: string, x: number, y: number) { const o = this.nodes[name]; return o ? this.make(o, x, y) : null; }
  send(message: string) {
    for (const i of this.instances.filter((k) => k.alive)) {
      this.sent.push(`${i.name}:${message}`);
      for (const ev of i.events) if (ev.def.type === 'message' && (ev.def.param ?? '') === message) this.run(ev.fn, i, this.cur);
    }
  }
  run(fn: Fn, inst: Inst, other: Inst | null = null) { const was = this.cur; this.cur = inst; try { fn(inst, this, other); } finally { this.cur = was; } }
  make(obj: ObjectDef, x: number, y: number) {
    const inst = new Inst(obj, this, x, y);
    inst.events = [...behaviourEvents(obj), ...obj.events].filter((d) => !d.off).map((def) => ({ def, fn: compileEvent(def) }));
    this.instances.push(inst);
    for (const ev of inst.events) if (ev.def.type === 'create') this.run(ev.fn, inst);
    return inst;
  }
  frame() {
    this.time += this.dt;
    for (const inst of this.instances.slice()) if (inst.alive) for (const ev of inst.events) if ((ev.def.type === 'step' || ev.def.type === 'stepEnd') && inst.alive) this.run(ev.fn, inst);
    this.instances = this.instances.filter((i) => i.alive);
  }
  play(seconds: number) { for (let i = 0, n = Math.round(seconds / this.dt); i < n; i++) this.frame(); }
}
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b} (±${tol})`);
const dropper = (g: Game, settings: Settings, x = 100, y = 100) => { const o = node('Crate'); withUse(o, 'lootDrop', settings); return g.make(o, x, y); };
const pickupNode = (name: string, settings: Settings = {}) => { const o = node(name, [], 12); withUse(o, 'lootDrop', { role: 'pickup', ...settings }); return o; };

// ============================================================
// 1. PARSE
// ============================================================
test('table: weights, counts, ranges, nothing, repeats, junk', () => {
  assert.deepEqual(lootTable('coin:60:1-3, potion:10, key:2'), [
    { name: 'coin', weight: 60, min: 1, max: 3 }, { name: 'potion', weight: 10, min: 1, max: 1 }, { name: 'key', weight: 2, min: 1, max: 1 }]);
  assert.deepEqual(lootTable('gem:5:4, Nothing:20, gem:9, , heart'), [
    { name: 'gem', weight: 5, min: 4, max: 4 }, { name: '', weight: 20, min: 1, max: 1 }, { name: 'heart', weight: 1, min: 1, max: 1 }]);
  assert.deepEqual(lootTable('a:-5:3-1, b:abc'), [{ name: 'a', weight: 0, min: 3, max: 3 }, { name: 'b', weight: 0, min: 1, max: 1 }]);
  assert.deepEqual(lootTable(undefined), []);
});
test('picks, variable names, rarity', () => {
  assert.deepEqual(picksOf('2'), [2, 2]);
  assert.deepEqual(picksOf('1-3'), [1, 3]);
  assert.deepEqual(picksOf('3 to 1'), [3, 3]);
  assert.deepEqual(picksOf('junk'), [1, 1]);
  assert.deepEqual(picksOf('99'), [20, 20]);
  assert.equal(varName('gold coin'), 'gold_coin');
  assert.equal(varName('3rd'), '_3rd');
  assert.equal(varName('  '), '_item');
  assert.equal(rarityOf(80).name, 'common');
  assert.equal(rarityOf(13.9).name, 'rare');
  assert.equal(rarityOf(1).name, 'legendary');
});

// ============================================================
// 2. COMPILE
// ============================================================
for (const extra of [{}, { mode: 'pickup' }, { mode: 'pickup', rarity: true, text: false, scatter: 0 }, { when: 'died', picks: '2-4', table: 'a b:5:2-9, "x":1' },
  { table: '', picks: 'x' }, { role: 'pickup' }, { role: 'pickup', item: 'Bob\'s "gem"', magnet: 0, amount: 0, text: false }, { role: 'pickup', magnet: 99999, colour: 'nope' }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Thing');
    const use = withUse(obj, 'lootDrop', extra);
    const evs = eventsOf(use, obj);
    assert.ok(evs.length >= 1);
    for (const ev of evs) {
      assert.equal(ev.group, 'Loot drop');
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c) && !/^(const|let)\s/m.test(c), `${ev.type}: style rules`);
      }
    }
    lootDrop.summary?.(use.settings as Settings); lootDrop.warn?.(use.settings as Settings, obj);
  });
}
test('warn: nothing to drop, died without Health', () => {
  const obj = node('Thing');
  const use = withUse(obj, 'lootDrop', { table: '' });
  assert.ok(lootDrop.warn!(use.settings as Settings, obj));
  setSetting(use, 'table', 'coin');
  assert.equal(lootDrop.warn!(use.settings as Settings, obj), null);
  setSetting(use, 'when', 'died');
  assert.ok(lootDrop.warn!(use.settings as Settings, obj));
});

// ============================================================
// 3. PLAY
// ============================================================
test('variable mode: destroyed adds to the variable, floats "+N item", sends 📨 loot', () => {
  seed(1);
  const g = new Game();
  g.vars.coin = 5;
  const listener = node('Hud', [{ type: 'message', param: 'loot', actions: [] } as EventDef]);
  g.make(listener, 0, 0);
  const c = dropper(g, { table: 'coin:1:2-2' });
  c.destroy();
  assert.equal(g.vars.coin, 7);
  assert.equal(g.pops.length, 1);
  assert.equal(g.pops[0].text, '+2 coin');
  assert.equal(g.vars.lootItem, 'coin');
  assert.equal(g.vars.lootAmount, 2);
  assert.ok(g.sent.includes('Hud:loot'));
  near(g.pops[0].x, 110, 0.01, 'over its middle');
});
test('nothing drops while it lives, and a copy drops once', () => {
  const g = new Game();
  const c = dropper(g, { table: 'coin:1' });
  g.play(1);
  assert.equal(g.vars.coin, undefined);
  c.destroy(); c.destroy();
  assert.equal(g.vars.coin, 1);
});
test('weights: over many drops each item comes about as often as its share; "nothing" drops nothing', () => {
  seed(2);
  const g = new Game();
  for (let i = 0; i < 3000; i++) dropper(g, { table: 'coin:60, potion:10, key:2, nothing:28', text: false }).destroy();
  const total = (g.vars.coin ?? 0) + (g.vars.potion ?? 0) + (g.vars.key ?? 0);
  near(g.vars.coin / 3000, 0.6, 0.04, 'coin 60%');
  near(g.vars.potion / 3000, 0.1, 0.03, 'potion 10%');
  near(g.vars.key / 3000, 0.02, 0.015, 'key 2%');
  near(total / 3000, 0.72, 0.04, 'nothing 28%');
  assert.equal(g.pops.length, 0, 'text off');
});
test('counts and picks: coin:100:1-3 with 2 picks adds 2 to 6; several items stack their text', () => {
  seed(3);
  const g = new Game();
  const seen = new Set<number>();
  for (let i = 0; i < 300; i++) { g.vars.coin = 0; dropper(g, { table: 'coin:100:1-3', picks: '2' }).destroy(); seen.add(g.vars.coin); }
  assert.deepEqual([...seen].sort(), [2, 3, 4, 5, 6]);
  const g2 = new Game(); seed(4);
  g2.pops.length = 0;
  dropper(g2, { table: 'coin:50, gem:50', picks: '12' }).destroy();
  assert.equal(g2.pops.length, 2, 'one text a kind');
  assert.ok(g2.pops[0].y !== g2.pops[1].y, 'stacked, not over one another');
  assert.equal(g2.vars.coin + g2.vars.gem, 12);
});
test('an empty table or zero weights drops nothing and does not throw', () => {
  const g = new Game();
  dropper(g, { table: 'coin:0, nothing:5' }).destroy();
  dropper(g, { table: '' }).destroy();
  assert.deepEqual(g.vars, {});
});
test('item names become variable names; the text keeps the name', () => {
  const g = new Game();
  dropper(g, { table: 'gold coin:1:3' }).destroy();
  assert.equal(g.vars.gold_coin, 3);
  assert.equal(g.pops[0].text, '+3 gold coin');
});
test('rarity colours: common white, a rare pick in its colour; off: the one colour', () => {
  seed(5);
  const g = new Game();
  dropper(g, { table: 'coin:90, crown:1', rarity: true, picks: '1' });
  const c = (name: string) => rarityOf(name === 'coin' ? 98.9 : 1.1).colour;
  g.nodes = {};
  for (let i = 0; i < 400 && !(g.pops.some((p) => p.colour === c('crown')) && g.pops.some((p) => p.colour === c('coin'))); i++) dropper(g, { table: 'coin:90, crown:1', rarity: true }).destroy();
  assert.ok(g.pops.some((p) => p.text === '+1 coin' && p.colour === '#ffffff'));
  assert.ok(g.pops.some((p) => p.text === '+1 crown' && p.colour === '#ffb020'));
  const g2 = new Game();
  dropper(g2, { table: 'coin', colour: '#123456' }).destroy();
  assert.equal(g2.pops[0].colour, '#123456');
});
test('❤️ Health running out drops it once (when: died), though it is then destroyed too', () => {
  seed(6);
  const g = new Game();
  const o = node('Slime');
  withUse(o, 'health', { most: 2, bar: 'never', safe: 0, end: 'destroy' });
  withUse(o, 'lootDrop', { table: 'coin', when: 'died' });
  const s = g.make(o, 100, 100);
  s.vars.hp = 0;
  g.frame();
  assert.equal(g.vars.coin, 1, 'it died, it dropped');
  assert.ok(!s.alive, 'and it is destroyed: the destroyed event does not drop again');
  g.frame();
  assert.equal(g.vars.coin, 1);
});
test('pickup mode: pickups pop out, bounce up, settle, and stay by the dropper with no player', () => {
  seed(7);
  const g = new Game();
  g.nodes.coin = pickupNode('coin', { magnet: 100 });
  dropper(g, { table: 'coin:1:3', mode: 'pickup', scatter: 80 }).destroy();
  const coins = g.all('coin');
  assert.equal(coins.length, 3, 'one a piece');
  assert.equal(g.vars.coin, undefined, 'not added yet');
  g.frame();
  assert.ok(coins.every((c) => c.vars._lp.z > 0 && c.vars._lp.vz > 0), 'in the air, going up');
  const peak = Math.max(...coins.map((c) => c.vars._lp.z));
  g.play(0.5);
  g.play(2);
  assert.ok(peak > 5, `hopped ${peak.toFixed(1)} px`);
  assert.ok(coins.every((c) => c.vars._lp.settled && c.vars._lp.z === 0), 'settled on the ground');
  assert.ok(coins.some((c) => Math.abs(c.x - 100) > 5), 'scattered');
  assert.ok(coins.every((c) => Math.abs(c.x - 100) <= 110), 'within the scatter');
  assert.equal(g.pops.length, 0);
});
test('magnet: inside the radius it is pulled in faster and faster and collected; outside it is not', () => {
  seed(8);
  const g = new Game();
  g.nodes.coin = pickupNode('coin', { magnet: 150 });
  const listen: string[] = [];
  const player = g.make(node('Player', [], 24), 380, 100);
  g.controlledInst = player;
  dropper(g, { table: 'coin:1', mode: 'pickup', scatter: 0, rarity: false }, 250, 100).destroy();
  const [c] = g.all('coin');
  g.play(0.2);
  const before = c.x;
  g.play(5);
  assert.ok(!c.alive, 'collected');
  assert.equal(g.vars.coin, 1);
  assert.equal(g.pops.at(-1)!.text, '+1 coin');
  assert.ok(g.sent.some((m) => m.endsWith(':loot')), '📨 loot');
  assert.ok(before < 300, 'it had not been pulled the first 0.2 s (bouncing)');
  void listen;
  // far away: it stays
  const g2 = new Game(); seed(9);
  g2.nodes.coin = pickupNode('coin', { magnet: 100 });
  g2.controlledInst = g2.make(node('Player', [], 24), 700, 500);
  dropper(g2, { table: 'coin:1', mode: 'pickup', scatter: 0 }, 100, 100).destroy();
  g2.play(4);
  assert.equal(g2.all('coin').length, 1);
  assert.equal(g2.vars.coin, undefined);
});
test('magnet speeds up (not a teleport) and magnet 0 collects only by touching', () => {
  seed(10);
  const g = new Game();
  g.nodes.coin = pickupNode('coin', { magnet: 300 });
  g.controlledInst = g.make(node('Player', [], 24), 300, 100);
  dropper(g, { table: 'coin:1', mode: 'pickup', scatter: 0 }, 100, 100).destroy();
  const [c] = g.all('coin');
  const xs: number[] = [];
  for (let i = 0; i < 120 && c.alive; i++) { g.frame(); xs.push(c.x); }
  const steps = xs.slice(1).map((x, i) => x - xs[i]).filter((d) => d > 0.01);
  assert.ok(steps.length > 10 && steps[steps.length - 3] > steps[2], 'accelerating');
  const g2 = new Game(); seed(11);
  g2.nodes.coin = pickupNode('coin', { magnet: 0 });
  g2.controlledInst = g2.make(node('Player', [], 24), 160, 100);
  dropper(g2, { table: 'coin:1', mode: 'pickup', scatter: 0 }, 100, 100).destroy();
  g2.play(3);
  assert.equal(g2.all('coin').length, 1, 'not pulled');
  g2.controlledInst.x = g2.all('coin')[0].x; g2.controlledInst.y = g2.all('coin')[0].y;
  g2.play(0.2);
  assert.equal(g2.vars.coin, 1, 'touched: collected');
});
test('pickup mode with no node of that name: the item goes straight to its variable', () => {
  const g = new Game();
  dropper(g, { table: 'ruby:1:3', mode: 'pickup' }).destroy();
  assert.equal(g.vars.ruby, 3);
  assert.equal(g.pops[0].text, '+3 ruby');
});
test('a pickup of a big count: at most 20 pickups share the count', () => {
  seed(12);
  const g = new Game();
  g.nodes.coin = pickupNode('coin');
  dropper(g, { table: 'coin:1:50', mode: 'pickup' }).destroy();
  const coins = g.all('coin');
  assert.equal(coins.length, 20);
  assert.equal(coins.reduce((a, c) => a + c.vars._lp.n, 0), 50);
});
test('rare pickups sparkle when collected, in their colour; common ones do not', () => {
  seed(13);
  const g = new Game();
  g.nodes.crown = pickupNode('crown');
  g.nodes.coin = pickupNode('coin');
  g.controlledInst = g.make(node('Player', [], 24), 100, 100);
  let coins = 0;
  for (let i = 0; i < 300; i++) { dropper(g, { table: 'crown:1, coin:99', mode: 'pickup', rarity: true, scatter: 0 }, 100, 100).destroy(); g.play(0.1); }
  g.play(1);
  coins = g.vars.coin;
  assert.ok(coins > 200, `commons collected (${coins})`);
  assert.ok(g.vars.crown >= 1, `a crown collected (${g.vars.crown})`);
  assert.equal(g.bursts.length, g.vars.crown, 'a sparkle for each rare one, none for the coins');
  assert.ok(g.bursts.every((c) => c === '#ffb020'));
});
test('a pickup placed by hand: its own item and amount, collected by touching, "+5 gem" over it', () => {
  const g = new Game();
  g.controlledInst = g.make(node('Player', [], 24), 100, 100);
  const o = pickupNode('Gem', { item: 'gem', amount: 5, magnet: 0 });
  const p = g.make(o, 105, 100);
  assert.equal(p.vars._lp.item, 'gem');
  g.play(0.5);
  assert.equal(g.vars.gem, 5);
  assert.equal(g.pops[0].text, '+5 gem');
  assert.ok(!p.alive);
});
test('a pickup with no player does nothing and does not throw', () => {
  const g = new Game();
  g.make(pickupNode('Gem'), 105, 100);
  g.play(1);
  assert.equal(g.all('Gem').length, 1);
});

Math.random = realRandom;
if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`ok: ${passed} passed`);
