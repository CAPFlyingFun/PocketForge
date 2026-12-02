// scripts/test-values.mts
// ------------------------------------------------------------
// 🔤 A UI text's {values}, a character's belly and bust, and a new game's size:   npx tsx scripts/test-values.mts
//  • the values a text is offered (src/textValues.ts): the game's, its own node's, each node's -- a character's belly
//    and bust among them; narrowed as it's typed ({be}: Char1.belly; {Char1.setbelly}: Char1.belly, a near miss);
//    the line under the box for a {name} that isn't one; where the { being typed is;
//  • in the game (runtime.ts's own Game, a stand-in page): a plain Character Builder body's belly and bust read
//    ({Char1.belly}, {Char1.bust}), grown by the blocks, set by code;
//  • the 🎮 New game dialog's size (editor/gameSize.ts): this phone's own screen, or a custom one, turned the
//    way the game is held;
//  • the 🧍 Character Builder opened over PocketForge (editor/builderLink.ts): which address it opens.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import type { ModelLook, ObjectDef, Project } from '../src/types.ts';
import { braceAt, hasBody, matchValues, textValues, valueHints } from '../src/textValues.ts';
import { basicsSize, deviceScreen } from '../src/editor/gameSize.ts';

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 4).join('\n   ') ?? err}`); }
}

// (his game, 2026-12-02: the builder's body as a plain model, its belly grown 1 % a second)
const body = (extra: Partial<ModelLook> = {}): ModelLook => ({
  name: 'CCBS Female Base Model', url: 'https://capflyingfun.github.io/Custom-Character-Builder-System/models/sarah-v2-body-slim.glb',
  elevation: 0, yaw: -45, zoom: 1, light: 1, detail: 'auto', anims: [], belly: 0, bust: 100, ...extra,
} as ModelLook);
const node = (id: string, name: string, sprite: ObjectDef['sprite'], extra: Partial<ObjectDef> = {}): ObjectDef => ({ id, name, sprite, events: [], ...extra });
function project(objects: ObjectDef[]): Project {
  return {
    format: 'pocketforge', version: 1, name: 'values', settings: { width: 400, height: 800, background: '#000', showScore: true, silentSound: false },
    objects, assets: [], globals: [{ name: 'coins', value: 5 }],
    rooms: [{ id: 'r0', name: 'Room 1', scene: [{ id: 'c1', objectId: 'a', x: 40, y: 30, name: 'Char11' }, { id: 'c2', objectId: 'b', x: 200, y: 30 }] }],
  } as unknown as Project;
}
const char = node('a', 'Char1', { shape: 'model', color: '#fff', w: 49, h: 112, model: body() } as ObjectDef['sprite'], { vars: [{ name: 'mood', value: 3 }] } as Partial<ObjectDef>);
const rock = node('b', 'Big Rock', { shape: 'rect', color: '#888', w: 32, h: 32 } as ObjectDef['sprite']);
const p = project([char, rock]);

// ---------------- the values offered ----------------
await test('the game’s values, then each node’s: a character’s belly and bust, its variables, how many', () => {
  const v = textValues(p).map((x) => x.insert);
  for (const want of ['score', 'lives', 'health', 'coins', 'Char1.belly', 'Char1.bust', 'Char1.mood', 'Char1.count', 'Big_Rock.count']) assert.ok(v.includes(want), want);
  // (a rock has no body: no belly)
  assert.ok(!v.includes('Big_Rock.belly'));
  assert.ok(v.indexOf('score') < v.indexOf('Char1.belly'));
});
await test('a text riding on a node: its own values first, with no name before them', () => {
  const v = textValues(p, 'a').map((x) => x.insert);
  assert.deepEqual(v.slice(0, 3), ['self.belly', 'self.bust', 'mood']);
});
await test('a body: the builder’s, live or plain; another model or a shape is not', () => {
  assert.ok(hasBody(char));
  assert.ok(hasBody(node('c', 'Her', { shape: 'model', color: '#fff', w: 1, h: 1, model: { ...body(), belly: undefined, bust: undefined, ccbs: { name: 'Sarah' } } } as unknown as ObjectDef['sprite'])));
  assert.ok(!hasBody(node('d', 'Ant', { shape: 'model', color: '#fff', w: 1, h: 1, model: { ...body(), name: 'Ant', url: 'https://x/ant.glb', belly: undefined, bust: undefined } } as unknown as ObjectDef['sprite'])));
  assert.ok(!hasBody(rock));
});
await test('narrowed as it’s typed: {be} is Char1.belly; {b} belly and bust; {Char1.setbelly} the near miss', () => {
  const all = textValues(p);
  assert.equal(matchValues(all, 'be')[0].insert, 'Char1.belly');
  const b = matchValues(all, 'b').map((x) => x.insert);
  assert.ok(b.includes('Char1.belly') && b.includes('Char1.bust'));
  assert.equal(matchValues(all, 'Char1.setbelly')[0].insert, 'Char1.belly');
  assert.equal(matchValues(all, 'char1.b')[0].insert, 'Char1.belly');
  assert.equal(matchValues(all, '').length, all.length);
  assert.equal(matchValues(all, 'zzz').length, 0);
});
await test('the line under the box: a near miss, other capitals, a variable nothing sets; a right one or code says nothing', () => {
  const all = textValues(p);
  assert.match(valueHints('Belly {Char1.setbelly}', all)[0], /did you mean \{Char1\.belly\}/);
  assert.match(valueHints('{char1.belly}', all)[0], /did you mean \{Char1\.belly\}\? \(capitals count\)/);
  assert.match(valueHints('{gems}', all)[0], /no variable by that name yet/);
  assert.deepEqual(valueHints('Belly {Char1.belly}% {score} {coins} {Ship.speed} {b', all), []);
});
await test('where the { being typed is: its name before the caret, and the rest of it and its } after', () => {
  assert.deepEqual(braceAt('Belly {b', 8), { start: 6, typed: 'b', end: 8 });
  assert.deepEqual(braceAt('Belly {Char1.setbelly}%', 9), { start: 6, typed: 'Ch', end: 22 });
  assert.equal(braceAt('Belly {b} and', 12), null);
  assert.equal(braceAt('Belly', 5), null);
});

// ---------------- in the game ----------------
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
  try { return { stub, ...(await import('../src/runtime.ts')), ...(await import('../src/blocks.ts')) }; } finally { console.warn = warn; }
})();
function play(proj: Project) {
  const g: any = new real.Game(structuredClone(proj), real.stub);
  g.log = () => {};
  return g;
}
await test('her belly and bust read in a text: {Char1.belly}, {Char1.bust}, as her object sets them', () => {
  const g = play(p);
  assert.equal(g.uiText('Belly {Char1.belly}% Bust {Char1.bust}', null), 'Belly 0% Bust 100');
});
await test('the blocks grow them (her bust held to -100..100), and code sets them', () => {
  const g = play(p);
  const her = g.all('Char1')[0];
  her.addBelly(1); her.addBelly(1);
  assert.equal(her.belly, 2);
  her.addBust(-30); assert.equal(her.bust, 70);
  her.addBust(500); assert.equal(her.bust, 100);
  g.uiVal('Char1.belly = 40', null, 0);
  assert.equal(her.belly, 40);
  g.uiVal('Char1.bust -= 150', null, 0);
  assert.equal(her.bust, -50);
  // (its own look: what's drawn -- the copy's, not her object's)
  assert.deepEqual([her.ownLook.belly, her.ownLook.bust], [40, -50]);
  assert.equal(g.uiText('{Char1.belly} {Char1.bust}', null), '40 -50');
});
await test('the grow bust block: addBust, a minus shrinks', () => {
  const def = real.BLOCK_MAP.ccbsBustAdd;
  assert.ok(def, 'the block');
  assert.match(def.toCode({ who: '', amount: 5 } as any), /addBust\(5\)/);
  assert.match(def.toCode({ who: 'Char1', amount: -3 } as any), /Char1.*addBust\(-3\)/);
});

// ---------------- a new game's size ----------------
await test('this phone’s own screen, turned the way the game is held', () => {
  const phone = deviceScreen({ width: 430, height: 932 })!;
  assert.deepEqual(phone, { long: 932, short: 430 });
  const std = { width: 400, height: 800 };
  assert.deepEqual(basicsSize('upright', 'device', std, phone), { width: 430, height: 932 });
  assert.deepEqual(basicsSize('sideways', 'device', std, phone), { width: 932, height: 430 });
  assert.deepEqual(basicsSize('either', 'device', std, phone, false), { width: 932, height: 430 });
  assert.deepEqual(basicsSize('either', 'device', std, phone, true), { width: 430, height: 932 });
});
await test('a custom size, turned the way it’s held; no screen known: the custom one', () => {
  const std = { width: 400, height: 800 };
  assert.deepEqual(basicsSize('upright', 'custom', std, null), { width: 400, height: 800 });
  assert.deepEqual(basicsSize('sideways', 'custom', std, null), { width: 800, height: 400 });
  assert.deepEqual(basicsSize('either', 'custom', std, null), { width: 400, height: 800 });
  assert.deepEqual(basicsSize('upright', 'device', std, null), { width: 400, height: 800 });
  assert.equal(deviceScreen({ width: 0, height: 0 }), null);
  assert.equal(deviceScreen(undefined), null);
});

// ---------------- the Character Builder over PocketForge ----------------
await test('the builder opens next door on the same website (its saved characters readable), else its own site', async () => {
  const { builderAddress, BUILDER_SITE } = await import('../src/editor/builderLink.ts');
  assert.equal(builderAddress('https://capflyingfun.github.io/PocketForge/'), 'https://capflyingfun.github.io/Custom-Character-Builder-System/?pf=1');
  assert.equal(builderAddress('https://capflyingfun.github.io/PocketForge/index.html#x'), 'https://capflyingfun.github.io/Custom-Character-Builder-System/?pf=1');
  // (a local copy laid out as the website is)
  assert.equal(builderAddress('http://127.0.0.1:8777/PocketForge/index.html'), 'http://127.0.0.1:8777/Custom-Character-Builder-System/?pf=1');
  // (a downloaded copy, or another server: the builder's own site)
  assert.equal(builderAddress('file:///Users/j/PocketForge.html'), `${BUILDER_SITE}?pf=1`);
  assert.equal(builderAddress('http://localhost:5173/'), `${BUILDER_SITE}?pf=1`);
  assert.equal(builderAddress(''), `${BUILDER_SITE}?pf=1`);
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n🔤 values: ${failures.length} failed, ${passed} passed`); process.exit(1); }
console.log(`🔤 values: all ${passed} tests passed`);
process.exit(0);
