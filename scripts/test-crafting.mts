// scripts/test-crafting.mts -- 🔨 Crafting, without a browser:   npx tsx scripts/test-crafting.mts
// (crafting isn't in behaviours/index.ts's list yet -- it is put in it here, in memory.)
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type Settings } from '../src/behaviours/index.ts';
import { crafting, parseRecipes } from '../src/behaviours/crafting.ts';

if (!BEHAVIOUR_MAP[crafting.id]) { BEHAVIOURS.push(crafting); BEHAVIOUR_MAP[crafting.id] = crafting; }
let passed = 0; const failures: string[] = [];
function test(name: string, fn: () => void) { try { fn(); passed++; } catch (e) { failures.push(`x ${name}\n   ${(e as Error).stack?.split('\n').slice(0, 5).join('\n   ')}`); } }
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', 'other', wrap(def)) as Fn;
const node = (name: string): ObjectDef => ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🔨', color: '#fff', w: 20, h: 20 }, events: [] });
const withCraft = (obj: ObjectDef, settings: Settings) => { const b = addBehaviour(obj, 'crafting')!; assert.ok(b); for (const [k, v] of Object.entries(settings)) setSetting(b, k, v); return b; };

class Inst {
  alive = true; vars: Record<string, any> = {}; events: { def: EventDef; fn: Fn }[] = [];
  constructor(public name: string, public x: number, public y: number, o?: ObjectDef) { if (o) this.events = behaviourEvents(o).map((def) => ({ def, fn: compileEvent(def) })); }
  get cx() { return this.x + 10; } get cy() { return this.y + 10; }
  touches(o: Inst) { return Math.abs(this.x - o.x) < 20 && Math.abs(this.y - o.y) < 20; }
}
class G {
  vars: Record<string, any> = {}; names = {}; dt = 0.5; instances: Inst[] = []; controlled: Inst | null = null; sent: string[] = []; bars: number[][] = [];
  draw = { bar: (...a: number[]) => this.bars.push(a) };
  all(n: string) { return this.instances.filter((i) => i.name === n); }
  send(m: string) { this.sent.push(m); }
  listOf(n: string, who: Inst) { return (who.vars[n] ??= []) as string[]; }
  frame(...is: Inst[]) { for (const i of is) for (const t of ['stepEnd', 'draw']) for (const e of i.events) if (e.def.type === t) e.fn(i, this, null); }
}
const setup = (settings: Settings) => {
  const g = new G(); const o = node('Bench'); withCraft(o, settings);
  const p = new Inst('Player', 500, 500); g.instances.push(p); g.controlled = p;
  const b = new Inst('Bench', 100, 100, o); g.instances.push(b);
  for (const e of b.events) if (e.def.type === 'create') e.fn(b, g, null);
  return { g, p, b };
};

test('parse', () => {
  const r = parseRecipes('Plank: 2 Wood\nAxe: 1 Plank + 1 Stone, Arrow*5: 2x Stick + Flint; bad line');
  assert.deepEqual(r, [
    { name: 'Plank', make: 1, needs: [['Wood', 2]] },
    { name: 'Axe', make: 1, needs: [['Plank', 1], ['Stone', 1]] },
    { name: 'Arrow', make: 5, needs: [['Stick', 2], ['Flint', 1]] }]);
});
for (const extra of [{}, { where: 'bag', list: 'pack "1"', recipes: 'A"B: 1 C\'D', trigger: '', by: 'Hero, Ant', touchRecipe: 'A"B', seconds: -4 }, { recipes: '', touch: false, trigger: '' }]) {
  test(`compile ${JSON.stringify(extra)}`, () => {
    const o = node('Bench'); const b = withCraft(o, extra);
    for (const ev of eventsOf(b, o)) compileEvent(ev);
    crafting.warn?.(b.settings, o as never); crafting.summary?.(b.settings);
  });
}
test('touch crafts: takes ingredients, bar, result after N seconds', () => {
  const { g, p, b } = setup({ recipes: 'Plank: 2 Wood', seconds: 2 });
  g.vars.Wood = 5; p.x = 105; p.y = 105;
  g.frame(b); assert.equal(g.vars.Wood, 3); assert.ok(g.bars.length); assert.equal(g.vars.Plank, undefined);
  g.frame(b); g.frame(b); assert.equal(g.vars.Plank, undefined, 'not yet');
  g.frame(b); assert.equal(g.vars.Plank, 1); assert.ok(g.sent.includes('crafted')); assert.equal(b.vars._craft.item, 'Plank');
});
test('missing: nothing taken, message, lack named', () => {
  const { g, p, b } = setup({ recipes: 'Axe: 1 Plank + 1 Stone' });
  g.vars.Plank = 1; p.x = 105; p.y = 105; g.frame(b);
  assert.equal(g.vars.Plank, 1); assert.ok(g.sent.includes('missing')); assert.equal(b.vars._craft.lack, '1 Stone'); assert.ok(!b.vars._craft.busy);
});
test('var trigger by recipe name, cleared; only while idle', () => {
  const { g, b } = setup({ recipes: 'Plank: 1 Wood\nAxe: 1 Plank', touch: false, seconds: 1 });
  g.vars.Wood = 3; g.vars.craft = 'plank'; g.frame(b);
  assert.equal(g.vars.craft, ''); assert.equal(g.vars.Wood, 2);
  g.vars.craft = 'Plank'; g.frame(b); assert.equal(g.vars.Wood, 2, 'busy: ignored'); g.vars.craft = '';
  g.frame(b); assert.equal(g.vars.Plank, 1);
  g.vars.craft = 'Nope'; g.frame(b); assert.ok(g.sent.includes('missing'));
});
test('touch once per arrival; touchRecipe', () => {
  const { g, p, b } = setup({ recipes: 'A: 1 X\nB: 1 X', touchRecipe: 'B', seconds: 0 });
  g.vars.X = 5; p.x = 105; p.y = 105; g.frame(b); g.frame(b); g.frame(b);
  assert.equal(g.vars.B, 1); assert.equal(g.vars.A, undefined); assert.equal(g.vars.X, 4);
});
test('bag mode: takes names from the bag, pushes result', () => {
  const { g, p, b } = setup({ recipes: 'Arrow*2: 1 Stick + 1 Flint', where: 'bag', list: 'bag', seconds: 0 });
  p.vars.bag = ['Stick', 'Flint', 'Stick']; p.x = 105; p.y = 105; g.frame(b);
  assert.deepEqual(p.vars.bag, ['Stick', 'Arrow', 'Arrow']);
});
console.log(failures.length ? failures.join('\n') : '', `\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
