// scripts/test-shop.mts -- 🛒 Shop, without a browser:   npx tsx scripts/test-shop.mts
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';
import { shop, parseItems, parseEffects } from '../src/behaviours/shop.ts';

let passed = 0; const failures: string[] = [];
function test(name: string, fn: () => void) { try { fn(); passed++; } catch (e) { failures.push(`x ${name}\n   ${(e as Error).stack?.split('\n').slice(0, 4).join('\n   ')}`); } }
const compile = (def: EventDef) => new Function('self', 'game', 'draw', `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, d: unknown) => void;
const defaults = () => Object.fromEntries(shop.settings.map((d) => [d.key, d.default])) as Record<string, any>;

function world(settings: Record<string, any> = {}, vars: Record<string, any> = {}) {
  const s = { ...defaults(), ...settings };
  const evs = shop.events(s, {} as never);
  const by = (t: string) => evs.find((e) => e.type === t)!;
  const player: any = { alive: true, vars: { hp: 10 }, cx: 500, cy: 500, w: 20, h: 20 };
  const self: any = { vars: {}, alive: true, cx: 100, cy: 100, w: 20, h: 20, touches: (c: any) => Math.abs(c.cx - 100) < 20 && Math.abs(c.cy - 100) < 20 };
  const sent: string[] = []; const keys = new Set<string>(); const msgs: string[] = []; const texts: string[] = [];
  const game: any = { time: 0, width: 640, height: 360, vars: { coins: 20, ...vars }, names: {}, controlled: player, pointer: { x: 0, y: 0 },
    keyPressed: (k: string) => keys.has(k), send: (m: string) => sent.push(m), message: (m: string) => msgs.push(m), all: () => [player] };
  const draw: any = { alpha: 1, rect: () => {}, text: (t: string) => texts.push(t) };
  compile(by('create'))(self, game, draw);
  const tick = () => { game.time += 0.1; compile(by('stepEnd'))(self, game, draw); compile(by('drawGui'))(self, game, draw); };
  const press = (k: string) => { keys.add(k); tick(); keys.delete(k); };
  const tapRow = (i: number) => { const h = self.vars._shop.hit.filter((x: any) => x.act === 'row')[i]; game.pointerScreen = { x: h.x + 5, y: h.y + 5 }; compile(by('tapScreen'))(self, game, draw); tick(); };
  const walk = (on: boolean) => { player.cx = on ? 100 : 500; player.cy = on ? 100 : 500; tick(); };
  return { self, game, player, sent, msgs, texts, tick, press, tapRow, walk, k: self.vars._shop, keys };
}

test('parse items, effects, stock', () => {
  const r = parseItems('Potion:5:hp+20, Key:10:hasKey\nSword:50:atk+5&noise=1:2; :3; Free');
  assert.equal(r.length, 4);
  assert.deepEqual(r[0], { name: 'Potion', price: 5, effects: [{ name: 'hp', op: '+', n: 20 }], stock: 0 });
  assert.deepEqual(r[1].effects, [{ name: 'hasKey', op: '+', n: 1 }]);
  assert.equal(r[2].stock, 2); assert.equal(r[2].effects.length, 2);
  assert.equal(r[3].price, 0);
  assert.deepEqual(parseEffects('hp-5&x=3'), [{ name: 'hp', op: '-', n: 5 }, { name: 'x', op: '=', n: 3 }]);
});
for (const extra of [{}, { items: 'A"B:1:x\'y+1', currency: 'gold "1"', how: 'key', key: 'F', by: 'Hero, Ant' }, { items: '', undo: false, sellBack: 400 }]) {
  test(`compile ${JSON.stringify(extra)}`, () => {
    const s = { ...defaults(), ...extra };
    for (const ev of shop.events(s, {} as never)) compile(ev);
    shop.summary?.(s); shop.warn?.(s, {} as never);
  });
}
test('arriving opens the menu; leaving closes it', () => {
  const w = world(); assert.ok(!w.k.open); w.walk(true); assert.ok(w.k.open); assert.ok(w.texts.some((t) => t.includes('Potion')));
  w.walk(false); assert.ok(!w.k.open);
});
test('key mode opens only on the key', () => {
  const w = world({ how: 'key' }); w.player.cx = 100; w.player.cy = 100; w.tick(); assert.ok(!w.k.open); w.press('E'); assert.ok(w.k.open);
  w.press('Escape'); assert.ok(!w.k.open);
});
test('number key buys: pays, applies effect to buyer vars, bought', () => {
  const w = world(); w.walk(true); w.press('1');
  assert.equal(w.game.vars.coins, 15); assert.equal(w.player.vars.hp, 30); assert.ok(w.sent.includes('bought')); assert.equal(w.k.item, 'Potion');
});
test('effect on a game variable when the buyer has none; bare name +1', () => {
  const w = world(); w.walk(true); w.press('2'); assert.equal(w.game.vars.hasKey, 1); assert.equal(w.game.vars.coins, 10);
});
test('no money: nothing changes, message sent', () => {
  const w = world({}, { coins: 3 }); w.walk(true); w.press('1');
  assert.equal(w.game.vars.coins, 3); assert.equal(w.player.vars.hp, 10); assert.ok(w.sent.includes('no money')); assert.ok(!w.sent.includes('bought'));
});
test('tap a row buys', () => {
  const w = world(); w.walk(true); w.tapRow(1); assert.equal(w.game.vars.hasKey, 1); assert.ok(w.k.open);
});
test('stock runs out: sold out, then sell puts one back', () => {
  const w = world({ items: 'Sword:5:atk+5:1' }, { coins: 50 }); w.walk(true);
  w.press('1'); assert.equal(w.k.stock[0], 0); w.press('1'); assert.ok(w.sent.includes('sold out')); assert.equal(w.game.vars.coins, 45);
  w.press('Tab'); assert.equal(w.k.tab, 'sell'); w.press('1');
  assert.equal(w.k.stock[0], 1); assert.equal(w.game.vars.coins, 47); assert.equal(w.game.vars.atk, 0); assert.ok(w.sent.includes('sold'));
  w.press('1'); assert.equal(w.game.vars.coins, 47, 'nothing left to sell');
});
test('sell tab only lists owned; tapping the tab and off-menu close', () => {
  const w = world(); w.walk(true);
  const t = w.k.hit.find((h: any) => h.act === 'sellTab'); w.game.pointerScreen = { x: t.x + 2, y: t.y + 2 }; compile(shop.events({ ...defaults() }, {} as never).find((e) => e.type === 'tapScreen')!)(w.self, w.game, {});
  assert.equal(w.k.tab, 'sell'); w.tick(); assert.equal(w.k.hit.filter((h: any) => h.act === 'row').length, 0);
  w.game.pointerScreen = { x: 1, y: 1 }; compile(shop.events({ ...defaults() }, {} as never).find((e) => e.type === 'tapScreen')!)(w.self, w.game, {}); assert.ok(!w.k.open);
});
test('currency on the buyer when it has one', () => {
  const w = world(); w.player.vars.coins = 7; w.walk(true); w.press('1'); assert.equal(w.player.vars.coins, 2); assert.equal(w.game.vars.coins, 20);
});
console.log(failures.length ? failures.join('\n') : '', `\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
