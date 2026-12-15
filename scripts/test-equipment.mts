// scripts/test-equipment.mts -- 🧥 Equipment, without a browser:   npx tsx scripts/test-equipment.mts
// (equipment isn't in behaviours/index.ts's list yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type Settings } from '../src/behaviours/index.ts';
import { equipment, parseItems, parseSlots, parseStats } from '../src/behaviours/equipment.ts';

if (!BEHAVIOUR_MAP[equipment.id]) { BEHAVIOURS.push(equipment); BEHAVIOUR_MAP[equipment.id] = equipment; }
let passed = 0; const failures: string[] = [];
function test(name: string, fn: () => void) { try { fn(); passed++; } catch (e) { failures.push(`x ${name}\n   ${(e as Error).stack?.split('\n').slice(0, 5).join('\n   ')}`); } }
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', 'other', wrap(def)) as Fn;
const node = (name: string): ObjectDef => ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🧙', color: '#fff', w: 20, h: 20 }, events: [] });
const withEq = (obj: ObjectDef, settings: Settings) => { const b = addBehaviour(obj, 'equipment')!; assert.ok(b); for (const [k, v] of Object.entries(settings)) setSetting(b, k, v); return b; };

class Inst {
  alive = true; vars: Record<string, any> = {}; events: { def: EventDef; fn: Fn }[] = [];
  constructor(public name: string, o?: ObjectDef) { if (o) this.events = behaviourEvents(o).map((def) => ({ def, fn: compileEvent(def) })); }
}
class G {
  vars: Record<string, any> = {}; names = {}; width = 400; height = 300; sent: string[] = []; keys = new Set<string>(); texts: string[] = []; rects: number[][] = [];
  draw: any = { alpha: 1, rect: (...a: number[]) => { this.rects.push(a); }, text: (t: string) => { this.texts.push(String(t)); } };
  send(m: string) { this.sent.push(m); }
  keyPressed(k: string) { return this.keys.has(k); }
  run(i: Inst, t: string) { for (const e of i.events) if (e.def.type === t) e.fn(i, this, null); }
  say(i: Inst, m: string) { for (const e of i.events) if (e.def.type === 'message' && e.def.param === m) e.fn(i, this, null); }
  frame(i: Inst) { this.run(i, 'stepEnd'); this.run(i, 'drawGui'); }
}
const setup = (settings: Settings = {}) => {
  const g = new G(); const o = node('Hero'); withEq(o, settings);
  const h = new Inst('Hero', o); g.run(h, 'create'); g.frame(h);
  return { g, h };
};

test('parse', () => {
  assert.deepEqual(parseSlots('weapon:⚔️, Armor, weapon:x, , ring:💍'), [{ name: 'weapon', icon: '⚔️' }, { name: 'Armor', icon: '' }, { name: 'ring', icon: '💍' }]);
  assert.deepEqual(parseStats('attack+5, speed bonus-2 & x+1.5, junk'), [{ name: 'attack', n: 5 }, { name: 'speed_bonus', n: -2 }, { name: 'x', n: 1.5 }]);
  assert.deepEqual(parseItems('Sword:weapon:attack+5\nNoSlot\nCap:hat:defense+1,speedBonus-1; Bare:ring'),
    [{ name: 'Sword', slot: 'weapon', stats: [{ name: 'attack', n: 5 }] }, { name: 'Cap', slot: 'hat', stats: [{ name: 'defense', n: 1 }, { name: 'speedBonus', n: -1 }] }, { name: 'Bare', slot: 'ring', stats: [] }]);
});
for (const extra of [{}, { slots: 'a"b:\'c', items: 'x\'y:a"b:z+1', where: 'game', corner: 'bottomLeft', size: 9999, toggleKey: 'I' }, { slots: '', items: '' }]) {
  test(`compile ${JSON.stringify(extra)}`, () => {
    const o = node('Hero'); const b = withEq(o, extra);
    for (const ev of eventsOf(b, o)) compileEvent(ev);
    equipment.warn?.(b.settings, o as never); equipment.summary?.(b.settings);
  });
}
test('equip sums bonuses into self vars, 📨 equipped', () => {
  const { g, h } = setup();
  h.vars.attack = 3;
  g.say(h, 'equip Iron Sword'); assert.equal(h.vars.attack, 8); assert.deepEqual(g.sent, ['equipped']);
  assert.equal(h.vars._equip.worn.weapon, 'Iron Sword'); assert.equal(h.vars._equip.item, 'Iron Sword');
  g.say(h, 'equip Traveller Hat'); assert.equal(h.vars.defense, 1); assert.equal(h.vars.speedBonus, 10);
  g.say(h, 'equip Lucky Ring'); assert.equal(h.vars.attack, 9);
});
test('equipping the same item again does nothing; another in the slot replaces it', () => {
  const { g, h } = setup({ slots: 'weapon, hat', items: 'A:weapon:attack+5\nB:weapon:attack+2,defense+1' });
  g.say(h, 'equip A'); g.say(h, 'equip A'); assert.equal(h.vars.attack, 5); assert.equal(g.sent.length, 1);
  g.say(h, 'equip B'); assert.equal(h.vars.attack, 2); assert.equal(h.vars.defense, 1); assert.equal(h.vars._equip.worn.weapon, 'B');
});
test('unequip a slot takes its bonus off (base kept), 📨 unequipped; empty slot is silent', () => {
  const { g, h } = setup(); h.vars.attack = 3;
  g.say(h, 'equip Iron Sword'); g.sent.length = 0;
  g.say(h, 'unequip armor'); assert.equal(g.sent.length, 0);
  g.say(h, 'unequip weapon'); assert.equal(h.vars.attack, 3); assert.deepEqual(g.sent, ['unequipped']); assert.equal(h.vars._equip.slot, 'weapon');
  assert.equal(h.vars._equip.worn.weapon, undefined);
});
test('unequip all', () => {
  const { g, h } = setup();
  g.say(h, 'equip Iron Sword'); g.say(h, 'equip Leather Armor'); g.sent.length = 0;
  g.say(h, 'unequip all'); assert.equal(h.vars.attack, 0); assert.equal(h.vars.defense, 0);
  assert.deepEqual(g.sent, ['unequipped', 'unequipped']);
});
test('game-variable mode leaves self alone', () => {
  const { g, h } = setup({ where: 'game' });
  g.say(h, 'equip Iron Sword'); assert.equal(g.vars.attack, 5); assert.equal(h.vars.attack, undefined);
});
test('unknown item or a slot that is not listed is ignored', () => {
  const { g, h } = setup({ slots: 'weapon', items: 'Cap:hat:defense+1' });
  g.say(h, 'equip Nothing'); g.say(h, 'equip Cap'); assert.equal(g.sent.length, 0); assert.equal(h.vars.defense, undefined);
  assert.ok(equipment.warn!({ slots: 'weapon', items: 'Cap:hat:defense+1' } as Settings, node('x') as never));
});
test('draws one box per slot, emoji, worn name; corners', () => {
  const { g, h } = setup(); assert.ok(g.texts.includes('⚔️') && g.texts.includes('💍'));
  g.say(h, 'equip Iron Sword'); g.texts.length = 0; g.rects.length = 0; g.frame(h);
  assert.ok(g.texts.includes('Iron Sw')); assert.equal(g.rects.length, 8);
  assert.ok(g.rects[0][1] === 10 && g.rects[0][0] > 200);
  const bl = setup({ corner: 'bottomLeft' }); assert.equal(bl.g.rects[0][0], 10); assert.ok(bl.g.rects[0][1] > 200);
});
test('toggle key hides / shows the doll; none without a key', () => {
  const { g, h } = setup({ toggleKey: 'I' });
  g.keys.add('I'); g.run(h, 'stepEnd'); g.keys.clear(); g.rects.length = 0; g.run(h, 'drawGui'); assert.equal(g.rects.length, 0);
  g.keys.add('I'); g.run(h, 'stepEnd'); g.rects.length = 0; g.run(h, 'drawGui'); assert.ok(g.rects.length > 0);
  assert.ok(!setup().h.events.some((e) => e.def.type === 'stepEnd'));
});
console.log(failures.length ? failures.join('\n') : '', `\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
