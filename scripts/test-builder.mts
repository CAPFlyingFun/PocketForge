// scripts/test-builder.mts -- 🏗 Builder, without a browser:   npx tsx scripts/test-builder.mts
// (builder isn't in behaviours/index.ts's list yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type Settings } from '../src/behaviours/index.ts';
import { builder, buildList } from '../src/behaviours/builder.ts';

if (!BEHAVIOUR_MAP[builder.id]) { BEHAVIOURS.push(builder); BEHAVIOUR_MAP[builder.id] = builder; }
let passed = 0; const failures: string[] = [];
function test(name: string, fn: () => void) { try { fn(); passed++; } catch (e) { failures.push(`x ${name}\n   ${(e as Error).stack?.split('\n').slice(0, 5).join('\n   ')}`); } }
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', 'other', wrap(def)) as Fn;
const node = (name: string): ObjectDef => ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🏗', color: '#fff', w: 20, h: 20 }, events: [] });
const withB = (obj: ObjectDef, settings: Settings) => { const b = addBehaviour(obj, 'builder')!; assert.ok(b); for (const [k, v] of Object.entries(settings)) setSetting(b, k, v); return b; };

class Inst {
  alive = true; vars: Record<string, any> = {}; events: { def: EventDef; fn: Fn }[] = [];
  x = 0; y = 0; w = 20; h = 20; facingAngle = 0;
  constructor(public name: string, o?: ObjectDef) { if (o) this.events = behaviourEvents(o).map((def) => ({ def, fn: compileEvent(def) })); }
  get cx() { return this.x + this.w / 2; } get cy() { return this.y + this.h / 2; }
  destroy() { this.alive = false; }
}
class G {
  vars: Record<string, any> = { gold: 100 }; names = {}; width = 400; height = 300; sent: string[] = []; keys = new Set<string>();
  pointer = { x: 0, y: 0 }; pointerScreen = { x: 0, y: 0 }; controlled: Inst | null = null;
  made: Inst[] = []; solid = new Set<string>(); texts: string[] = []; rects: string[] = []; sprites = 0;
  draw: any = { alpha: 1, rect: (_x: number, _y: number, _w: number, _h: number, c: string, f?: boolean) => { if (f) this.rects.push(c); }, text: (t: string) => { this.texts.push(String(t)); }, sprite: () => { this.sprites++; } };
  send(m: string) { this.sent.push(m); }
  keyPressed(k: string) { return this.keys.has(k); }
  solidAt(x: number, y: number) { return this.solid.has(`${Math.floor(x / 32)},${Math.floor(y / 32)}`); }
  spawn(name: string, x: number, y: number) { const i = new Inst(name); i.x = x; i.y = y; this.made.push(i); return i; }
  all(n: string) { const want = n.split(',').map((s) => s.trim()); return this.made.filter((i) => i.alive && want.includes(i.name)); }
  run(i: Inst, t: string) { for (const e of i.events) if (e.def.type === t) e.fn(i, this, null); }
  frame(i: Inst) { this.run(i, 'stepEnd'); this.run(i, 'draw'); this.run(i, 'drawGui'); }
  at(x: number, y: number) { this.pointer = { x, y }; this.pointerScreen = { x, y }; }
  tap(i: Inst, x: number, y: number) { this.at(x, y); this.run(i, 'stepEnd'); this.run(i, 'tapScreen'); }
  press(i: Inst, k: string) { this.keys.add(k); this.frame(i); this.keys.delete(k); }
}
const setup = (settings: Settings = {}) => {
  const g = new G(); const o = node('Ctl'); withB(o, settings);
  const h = new Inst('Ctl', o); g.run(h, 'create'); g.frame(h);
  return { g, h };
};

test('parse', () => {
  assert.deepEqual(buildList('Wall:5:Stone Wall\nTurret : 20\n:3\nWall:9\nFree\nBad:x:Y'), [
    { name: 'Wall', cost: 5, node: 'Stone Wall' }, { name: 'Turret', cost: 20, node: 'Turret' },
    { name: 'Free', cost: 0, node: 'Free' }, { name: 'Bad', cost: 0, node: 'Y' }]);
  assert.equal(buildList('a;b;c;d;e;f;g;h;i;j;k').length, 9);
});
for (const extra of [{}, { items: 'a"b:\'3:c\\d', aim: 'hero', blockedBy: 'Water, Player', startOn: true, buildKey: '', placeKey: '', demolishKey: '', cancelKey: '' }, { items: '' }]) {
  test(`compile ${JSON.stringify(extra)}`, () => {
    const o = node('Ctl'); const b = withB(o, extra);
    for (const ev of eventsOf(b, o)) compileEvent(ev);
    builder.warn?.(b.settings, o as never); builder.summary?.(b.settings);
  });
}
test('off until B; nothing drawn; B picks the first buildable', () => {
  const { g, h } = setup(); assert.equal(h.vars._builder.on, false); assert.equal(g.rects.length, 0);
  g.press(h, 'B'); assert.equal(h.vars._builder.on, true); assert.equal(g.vars.buildItem, 'Wall');
  g.press(h, 'B'); assert.equal(h.vars._builder.on, false); assert.equal(g.vars.buildItem, '');
});
test('ghost snaps to the grid and is green when it fits', () => {
  const { g, h } = setup({ startOn: true }); g.at(75, 40); g.rects.length = 0; g.frame(h);
  assert.deepEqual([h.vars._builder.cell.x, h.vars._builder.cell.y], [64, 32]);
  assert.ok(g.rects.includes('#2ecc71')); assert.ok(g.sprites > 0);
});
test('tap builds: spawns on the cell, takes the cost, 📨 built', () => {
  const { g, h } = setup({ startOn: true });
  g.tap(h, 75, 40);
  assert.equal(g.made.length, 1); assert.equal(g.made[0].name, 'Wall');
  assert.equal(g.made[0].x, 64 + 6); assert.equal(g.made[0].y, 32 + 6);
  assert.equal(g.vars.gold, 95); assert.deepEqual(g.sent, ['built']); assert.equal(h.vars._builder.item, 'Wall');
});
test('blocked: a built cell, a solid tile, a Can’t-build-on node (red, no spawn)', () => {
  const { g, h } = setup({ startOn: true, blockedBy: 'Water' });
  g.tap(h, 70, 40); g.tap(h, 80, 50);                       // same cell twice
  assert.equal(g.made.length, 1); g.rects.length = 0; g.frame(h); assert.ok(g.rects.includes('#ff4d4d'));
  g.solid.add('5,5'); g.tap(h, 5 * 32 + 3, 5 * 32 + 3); assert.equal(g.made.length, 1);
  const w = g.spawn('Water', 320, 320); w.w = 32; w.h = 32;
  g.tap(h, 330, 330); assert.equal(g.made.filter((i) => i.name === 'Wall').length, 1);
  assert.equal(g.vars.gold, 95);
});
test('cannot afford: nothing spawned or taken, 📨 cannot afford, ghost red', () => {
  const { g, h } = setup({ startOn: true }); g.vars.gold = 3;
  g.tap(h, 40, 40); assert.equal(g.made.length, 0); assert.equal(g.vars.gold, 3); assert.deepEqual(g.sent, ['cannot afford']);
  g.rects.length = 0; g.frame(h); assert.ok(g.rects.includes('#ff4d4d'));
});
test('keys: number picks, Enter places, Escape cancels', () => {
  const { g, h } = setup({ startOn: true, items: 'Wall:5:Wall;Turret:20:Tower' });
  g.at(10, 10); g.press(h, '2'); assert.equal(g.vars.buildItem, 'Turret');
  g.press(h, 'Enter'); assert.equal(g.made[0].name, 'Tower'); assert.equal(g.vars.gold, 80);
  g.press(h, 'Escape'); assert.equal(h.vars._builder.on, false); assert.equal(g.vars.buildItem, '');
  g.press(h, 'Enter'); assert.equal(g.made.length, 1);
});
test('tap on the row picks, ✖ Done ends, tap on the row does not build', () => {
  const { g, h } = setup({ startOn: true, items: 'Wall:5:Wall;Turret:20:Tower' });
  const r = h.vars._builder.hit; const b = r.find((x: any) => x.i === 1);
  g.tap(h, b.x + 3, b.y + 3); assert.equal(g.vars.buildItem, 'Turret'); assert.equal(g.made.length, 0);
  const d = h.vars._builder.hit.find((x: any) => x.act === 'cancel'); g.tap(h, d.x + 3, d.y + 3); assert.equal(h.vars._builder.on, false);
});
test('demolish: X mode, tap a built cell refunds the % and removes it; empty cell does nothing', () => {
  const { g, h } = setup({ startOn: true, items: 'Turret:20:Tower', refund: 50 });
  g.tap(h, 40, 40); assert.equal(g.vars.gold, 80);
  g.press(h, 'X'); assert.equal(h.vars._builder.demolish, true);
  g.tap(h, 200, 200); assert.equal(g.sent.includes('demolished'), false);
  g.tap(h, 45, 45); assert.equal(g.made[0].alive, false); assert.equal(g.vars.gold, 90);
  assert.ok(g.sent.includes('demolished')); assert.equal(h.vars._builder.refund, 10);
  g.tap(h, 45, 45); assert.equal(g.vars.gold, 90);
  g.press(h, 'X'); g.tap(h, 45, 45); assert.equal(g.made.length, 2);   // rebuilt there
});
test('something destroyed elsewhere frees its cell', () => {
  const { g, h } = setup({ startOn: true });
  g.tap(h, 40, 40); g.made[0].alive = false; g.tap(h, 40, 40); assert.equal(g.made.length, 2);
});
test('hero aim: the cell in front of the hero', () => {
  const { g, h } = setup({ startOn: true, aim: 'hero' });
  const hero = new Inst('Hero'); hero.x = 90; hero.y = 90; hero.facingAngle = 0; g.controlled = hero; g.frame(h);
  assert.deepEqual([h.vars._builder.cell.x, h.vars._builder.cell.y], [128, 96]);   // centre (100,100) + 32 right
  g.run(h, 'tapScreen'); assert.equal(g.made.length, 1);
  hero.facingAngle = 90; g.frame(h); assert.equal(h.vars._builder.cell.y, 64);    // up
  g.controlled = null; g.frame(h); assert.equal(h.vars._builder.cell, null);
});
console.log(failures.length ? failures.join('\n') : '', `\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
