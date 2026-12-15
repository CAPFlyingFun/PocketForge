// scripts/test-hotbar.mts -- 🎯 Hotbar, without a browser:   npx tsx scripts/test-hotbar.mts
// (hotbar isn't in behaviours/index.ts's list yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type Settings } from '../src/behaviours/index.ts';
import { hotbar, slotList } from '../src/behaviours/hotbar.ts';

if (!BEHAVIOUR_MAP[hotbar.id]) { BEHAVIOURS.push(hotbar); BEHAVIOUR_MAP[hotbar.id] = hotbar; }
let passed = 0; const failures: string[] = [];
function test(name: string, fn: () => void) { try { fn(); passed++; } catch (e) { failures.push(`x ${name}\n   ${(e as Error).stack?.split('\n').slice(0, 5).join('\n   ')}`); } }
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', 'other', wrap(def)) as Fn;
const node = (name: string): ObjectDef => ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🎒', color: '#fff', w: 20, h: 20 }, events: [] });
const withBar = (obj: ObjectDef, settings: Settings) => { const b = addBehaviour(obj, 'hotbar')!; assert.ok(b); for (const [k, v] of Object.entries(settings)) setSetting(b, k, v); return b; };

class Inst {
  alive = true; vars: Record<string, any> = {}; events: { def: EventDef; fn: Fn }[] = [];
  constructor(public name: string, o?: ObjectDef) { if (o) this.events = behaviourEvents(o).map((def) => ({ def, fn: compileEvent(def) })); }
}
class G {
  vars: Record<string, any> = {}; names = {}; width = 400; height = 300; sent: string[] = []; keys = new Set<string>();
  pointerScreen = { x: 0, y: 0 }; texts: string[] = []; rects = 0;
  draw: any = { alpha: 1, rect: () => { this.rects++; }, text: (t: string) => { this.texts.push(String(t)); } };
  send(m: string) { this.sent.push(m); }
  keyPressed(k: string) { return this.keys.has(k); }
  run(i: Inst, t: string) { for (const e of i.events) if (e.def.type === t) e.fn(i, this, null); }
  frame(i: Inst) { this.run(i, 'stepEnd'); this.run(i, 'drawGui'); }
  tap(i: Inst, x: number, y: number) { this.pointerScreen = { x, y }; this.run(i, 'tapScreen'); }
}
const setup = (settings: Settings) => {
  const g = new G(); const o = node('HUD'); withBar(o, settings);
  const h = new Inst('HUD', o); g.run(h, 'create'); g.frame(h);
  return { g, h };
};
/** The middle of slot i, from the boxes the draw wrote. */
const mid = (h: Inst, i: number) => { const r = h.vars._hotbar.hit[i]; return [r.x + r.w / 2, r.y + r.h / 2] as const; };

test('parse', () => {
  assert.deepEqual(slotList('wood:🪵, stone:🪨, potion, wood:x, , my item:💎'), [
    { name: 'wood', icon: '🪵' }, { name: 'stone', icon: '🪨' }, { name: 'potion', icon: '' }, { name: 'my_item', icon: '💎' }]);
  assert.equal(slotList('a,b,c,d,e,f,g,h,i,j,k').length, 9);
});
for (const extra of [{}, { slots: 'a"b:\'c, d\\e', where: 'top', size: 9999, takeOne: true, keys: false }, { slots: '' }]) {
  test(`compile ${JSON.stringify(extra)}`, () => {
    const o = node('HUD'); const b = withBar(o, extra);
    for (const ev of eventsOf(b, o)) compileEvent(ev);
    hotbar.warn?.(b.settings, o as never); hotbar.summary?.(b.settings);
  });
}
test('draws icon and count, writes one box a slot, starts with none selected', () => {
  const { g, h } = setup({ slots: 'wood:🪵, stone:🪨' });
  g.vars.wood = 7; g.frame(h);
  assert.ok(g.texts.includes('🪵') && g.texts.includes('7') && g.texts.includes('0'));
  assert.equal(h.vars._hotbar.hit.length, 2); assert.equal(g.vars.selectedItem, '');
});
test('tap selects, sets selectedItem; same tap again uses (📨 used)', () => {
  const { g, h } = setup({ slots: 'wood:🪵, stone:🪨' });
  g.tap(h, ...mid(h, 1));
  assert.equal(g.vars.selectedItem, 'stone'); assert.ok(g.sent.includes('selected')); assert.ok(!g.sent.includes('used'));
  g.tap(h, ...mid(h, 1)); assert.deepEqual(g.sent.filter((m) => m === 'used'), ['used']); assert.equal(h.vars._hotbar.item, 'stone');
  g.tap(h, ...mid(h, 0)); assert.equal(g.vars.selectedItem, 'wood'); assert.equal(g.sent.filter((m) => m === 'used').length, 1);
});
test('tap off the bar does nothing', () => {
  const { g, h } = setup({ slots: 'wood' });
  g.tap(h, 1, 1); assert.equal(g.vars.selectedItem, ''); assert.equal(g.sent.length, 0);
});
test('keys 1-9: select, again uses; beyond the slots ignored; keys off', () => {
  const { g, h } = setup({ slots: 'wood, stone' });
  g.keys.add('2'); g.frame(h); assert.equal(g.vars.selectedItem, 'stone');
  g.frame(h); assert.ok(g.sent.includes('used'));
  g.keys.clear(); g.keys.add('5'); g.frame(h); assert.equal(g.vars.selectedItem, 'stone');
  const off = setup({ slots: 'wood', keys: false }); off.g.keys.add('1'); off.g.frame(off.h); assert.equal(off.g.vars.selectedItem, '');
});
test('takeOne: decrements on use, 📨 empty at zero and no used', () => {
  const { g, h } = setup({ slots: 'potion:🧪', takeOne: true });
  g.vars.potion = 1; g.tap(h, ...mid(h, 0)); g.tap(h, ...mid(h, 0));
  assert.equal(g.vars.potion, 0); assert.ok(g.sent.includes('used'));
  g.sent.length = 0; g.tap(h, ...mid(h, 0)); assert.deepEqual(g.sent, ['empty']); assert.equal(g.vars.potion, 0);
});
test('without takeOne the count is untouched', () => {
  const { g, h } = setup({ slots: 'potion', takeOne: false });
  g.vars.potion = 3; g.tap(h, ...mid(h, 0)); g.tap(h, ...mid(h, 0)); assert.equal(g.vars.potion, 3);
});
test('no emoji: name letters shown; top placement', () => {
  const { g, h } = setup({ slots: 'potion', where: 'top' });
  assert.ok(g.texts.includes('pot')); assert.equal(h.vars._hotbar.hit[0].y, 10);
});
console.log(failures.length ? failures.join('\n') : '', `\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
