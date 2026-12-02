// scripts/test-mechanics-ui.mts
// ------------------------------------------------------------
// 🧩 Tests for mechanics in the editor (src/editor/mechanicsUi), without a browser:
//   npx tsx scripts/test-mechanics-ui.mts
//
//  1. THE MECHANICS CARD'S VIEW MODEL: each use's rows (linked: the node's own values and the mechanic's, grey;
//     copied: where its events are), the version it's pinned to and the newer one on offer (the game's, My Library's),
//     a definition the game doesn't keep; and THE CHANGES EACH BUTTON MAKES, applied for real (applyOps) and checked:
//     set, ↺ reset to inherited, ⬆ update (from the game, from My Library), ⇄ Turn into events, 🔓 Forget, 🗑 Take off,
//     ＋ Use. The picker's list.
//  2. SAVE AS MECHANIC: the draft (values found, ticks, the group's name), the definition and its free id, the changes
//     "use it now" makes -- copied and linked each give back the very events the group had; not now changes nothing.
//  3. THE COMMAND EDITOR: phrases checked as typed (the grammar's problems, values a phrase hasn't, twins), the slot
//     list, ＋ a value / rename / kind / default, what it does in words (blocks read back; an editor command's changes
//     as Review changes says them, or refused), a test's answer in words (✅ this command), where it's used, and the
//     version a save gets -- new, the same, a newer one, or kept as your own -- on a real My Library in memory.
//  4. ON A STAND-IN PAGE: the card, the save sheet and the command editor drawn, their buttons pressed, and the
//     changes they hand to runOps -- run for real on the game.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { register } from 'node:module';

// (node can't load .css: a screen's stylesheet is made an empty module here)
register('data:text/javascript,' + encodeURIComponent("export async function load(url, ctx, next) { if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true }; return next(url, ctx); }"));

// ============================================================
// A stand-in page: just what ui.ts and the three screens touch
// ============================================================
type Listener = (e: unknown) => void;
class FakeNode {
  parent: FakeEl | null = null;
  remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } }
  get textContent(): string { return ''; }
}
class FakeText extends FakeNode {
  constructor(public text: string) { super(); }
  get textContent() { return this.text; }
}
class FakeEl extends FakeNode {
  children: FakeNode[] = [];
  attrs = new Map<string, string>();
  listeners: Record<string, Listener[]> = {};
  className = ''; value = ''; checked = false; disabled = false; hidden = false; type = ''; placeholder = ''; title = '';
  selected = false; step = ''; rows = 0; min = ''; max = '';
  style: Record<string, unknown> = { setProperty: () => {} };
  constructor(public tagName: string) { super(); }
  get childNodes() { return this.children; }
  get classList() {
    const list = () => this.className.split(/\s+/).filter(Boolean);
    return {
      add: (...c: string[]) => { this.className = [...new Set([...list(), ...c])].join(' '); },
      remove: (...c: string[]) => { this.className = list().filter((x) => !c.includes(x)).join(' '); },
      contains: (c: string) => list().includes(c),
      toggle: () => true,
    };
  }
  setAttribute(k: string, v: string) { this.attrs.set(k, String(v)); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  hasAttribute(k: string) { return this.attrs.has(k); }
  removeAttribute(k: string) { this.attrs.delete(k); }
  addEventListener(t: string, fn: Listener) { (this.listeners[t] ??= []).push(fn); }
  removeEventListener() { /* not needed */ }
  appendChild(n: FakeNode) { n.remove(); n.parent = this; this.children.push(n); return n; }
  append(...ns: (FakeNode | string)[]) { for (const n of ns) this.appendChild(typeof n === 'string' ? new FakeText(n) : n); }
  prepend(...ns: FakeNode[]) { for (const n of ns.reverse()) { n.remove(); n.parent = this; this.children.unshift(n); } }
  replaceChildren(...ns: (FakeNode | string)[]) { for (const c of this.children) c.parent = null; this.children = []; this.append(...ns); }
  get textContent(): string { return this.children.map((c) => c.textContent).join(''); }
  set textContent(v: string) { this.replaceChildren(new FakeText(v)); }
  focus() { /* nothing */ }
  getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 40, width: 100, height: 40 }; }
  /** Every element under it (and it). */
  all(): FakeEl[] { return [this, ...this.children.flatMap((c) => (c instanceof FakeEl ? c.all() : []))]; }
  fire(t: string, extra: Record<string, unknown> = {}) { for (const fn of this.listeners[t] ?? []) fn({ target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...extra }); }
}
const page = { body: new FakeEl('body'), createElement: (t: string) => new FakeEl(t), createTextNode: (t: string) => new FakeText(t) };
const g = globalThis as Record<string, unknown>;
g.document = page;
g.Node = FakeNode;
g.HTMLElement = FakeEl;
g.window = { innerWidth: 430, innerHeight: 932, devicePixelRatio: 2, addEventListener: () => {} };
g.requestAnimationFrame = (f: (t: number) => void) => { f(0); return 1; };
const kept = new Map<string, string>();
g.localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, String(v)); }, removeItem: (k: string) => { kept.delete(k); } };

// ============================================================
// The modules (after the stand-in page is up)
// ============================================================
import type { EventDef, ObjectDef, Project } from '../src/types.ts';
import type { MechanicDef } from '../src/mechanics/types.ts';
import type { Op, OpsResult } from '../src/ops/types.ts';
import type { SayAnswer, SayReading } from '../src/say/types.ts';
import type { MechanicsUiHooks, MechanicsRunOptions } from '../src/editor/mechanicsUi/hooks.ts';
const { applyOps, checkOps, findNode } = await import('../src/ops/index.ts');
const { MECHANICS, mechanicEvents, checkMechanic, isWarning } = await import('../src/mechanics/index.ts');
const { memoryLibrary, whereUsed } = await import('../src/library/index.ts');
const card = await import('../src/editor/mechanicsUi/mechanicsCard.ts');
const save = await import('../src/editor/mechanicsUi/saveSheet.ts');
const cmd = await import('../src/editor/mechanicsUi/commandEditor.ts');
const { isOpen } = await import('../src/editor/folds.ts');

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ') ?? err}`); }
  page.body.replaceChildren();
}

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const counter = () => { let n = 0; return () => `id${n++}`; };
function ok(r: OpsResult): asserts r is Extract<OpsResult, { ok: true }> { assert.ok(r.ok, r.ok ? '' : `refused at ${r.at}: ${r.problem}`); }
const node = (p: Project, name: string) => findNode(p, { name })!;
const strip = (e: EventDef) => { const { from: _f, group: _g, ...rest } = e; return rest; };
const useOf = (o: ObjectDef, mechanic: string) => (o.mechanics ?? []).find((u) => u.mechanic === mechanic)!;
const later = (ms = 5) => new Promise((r) => setTimeout(r, ms));

/** A small game: a Ship (a step, a 🗂 Pickup group of two events, another step in 🗂 Other; hp 3), a Rock, a Player. */
function game(): Project {
  return {
    format: 'pocketforge', version: 1, name: 'Space game', assets: [{ id: 'a1', name: 'pop', mime: 'audio/wav', dataUrl: 'data:audio/wav;base64,' }],
    settings: { width: 800, height: 600, background: '#000000', showScore: true },
    objects: [
      { id: 'o-ship', name: 'Ship', sprite: { shape: 'emoji', emoji: '🚀', color: '#ffffff', w: 40, h: 40 }, vars: [{ name: 'hp', value: 3 }], events: [
        { type: 'step', actions: [{ block: 'moveBy', args: { dx: 1, dy: 0 } }] },
        { type: 'collision', param: 'Rock', group: 'Pickup', actions: [
          { block: 'addScore', args: { amount: 10 } },
          { block: 'playSound', args: { sound: 'pop', volume: 100, pitch: 1, loop: '' } },
        ] },
        { type: 'timer', param: '2', group: 'Pickup', actions: [{ block: 'addVar', args: { name: 'hp', of: '', amount: 1 } }] },
        { type: 'step', group: 'Other', actions: [{ block: 'moveBy', args: { dx: 2, dy: 0 } }] },
      ] },
      { id: 'o-rock', name: 'Rock', sprite: { shape: 'circle', color: '#888888', w: 50, h: 50 }, events: [] },
      { id: 'o-player', name: 'Player', sprite: { shape: 'emoji', emoji: '🙂', color: '#ffffff', w: 40, h: 40 }, events: [] },
    ],
    rooms: [{ id: 'r1', name: 'Room 1', scene: [] }],
    globals: [{ name: 'level', value: 1 }],
  } as unknown as Project;
}

/** 💚 Heal over time, v1 (a pack's). */
const HEAL: MechanicDef = {
  id: 'pf.heal', name: 'Heal over time', icon: '💚', version: 1, what: 'Gains health every few seconds.', source: 'pack:pf',
  summary: '{amount} every {seconds} s',
  params: [
    { key: 'amount', label: 'Amount', kind: 'number', default: 5, min: 0, max: 1000 },
    { key: 'seconds', label: 'Every (seconds)', kind: 'number', default: 2, min: 0.1, max: 60 },
    { key: 'stat', label: 'Variable', kind: 'var', default: 'hp' },
    { key: 'sound', label: 'Sound', kind: 'sound', default: '' },
  ],
  makes: {
    events: [
      { type: 'timer', param: '{seconds}', actions: [
        { block: 'addVar', args: { name: '{stat}', of: '', amount: '{amount}' } },
        { block: 'playSound', args: { sound: '{sound}', volume: 100, pitch: 1, loop: '' } },
      ] },
      { type: 'create', actions: [{ block: 'setVar', args: { name: '{stat}', of: '', value: 10 } }] },
    ],
    vars: [{ name: '{stat}', value: 10 }],
  },
};
/** v2: "every" 3 s by default. */
const HEAL2: MechanicDef = { ...clone(HEAL), version: 2, params: HEAL.params.map((q) => (q.key === 'seconds' ? { ...q, default: 3 } : q)) };
/** v3: Amount 7 by default (My Library's only). */
const HEAL3: MechanicDef = { ...clone(HEAL2), version: 3, params: HEAL2.params.map((q) => (q.key === 'amount' ? { ...q, default: 7 } : q)) };

/** A game with Heal on the Rock (linked, Amount 10) and on the Player (copied); v2 kept in the game. */
function healed(): Project {
  const p = game();
  ok(applyOps(p, [
    { op: 'mechanic.use', node: { name: 'Rock' }, mechanic: HEAL, linked: true, params: { amount: 10 } },
    { op: 'mechanic.use', node: { name: 'Player' }, mechanic: HEAL },
  ], { newId: counter() }));
  return p;
}

/** Hooks over a game, a library in memory, and what was handed to runOps (each list run for real on the game). */
function hooksFor(p: Project, more: Partial<MechanicsUiHooks> = {}) {
  const lib = memoryLibrary({ now: () => 1000 });
  const ran: { ops: Op[]; opts: MechanicsRunOptions }[] = [];
  const said: { sentence: string; def: MechanicDef }[] = [];
  let changes = 0;
  const ids = counter();
  const hooks: MechanicsUiHooks = {
    project: () => p,
    node: () => node(p, 'Ship'),
    runOps: async (ops, opts) => { ran.push({ ops: clone(ops), opts }); const r = applyOps(p, ops, { newId: ids }); return r.ok ? r : null; },
    checkOps: (ops) => checkOps(p, ops),
    api: MECHANICS,
    keep: (def) => lib.put('mechanic', def, 'mine'),
    list: (kind) => lib.list(kind),
    trySay: (sentence, def) => { said.push({ sentence, def: clone(def) }); return { kind: 'none', missed: sentence.split(' '), hint: 'Try “heal 5”.' }; },
    whereUsed: (def) => whereUsed(def.id, null, p),
    pickMechanic: async () => null,
    changed: () => { changes++; },
    ...more,
  };
  return { hooks, lib, ran, said, changes: () => changes };
}

// ============================================================
// 1. THE MECHANICS CARD
// ============================================================
await test('card: a linked use -- its values, the node’s own (Amount 10) and the mechanic’s (grey), pinned to v1', () => {
  const p = healed();
  const [v] = card.useViews(p, node(p, 'Rock'), MECHANICS);
  assert.equal(v.how, 'linked');
  assert.equal(v.pinned, 1);
  assert.equal(v.title, '💚 Heal over time');
  assert.equal(v.newer, null);
  assert.equal(v.missing, false);
  assert.deepEqual(v.values.map((r) => [r.key, r.value, r.inherited, r.own]), [['amount', 10, 5, true], ['seconds', 2, 2, false], ['stat', 'hp', 'hp', false], ['sound', '', '', false]]);
  assert.deepEqual(v.values.map((r) => r.label), ['Amount', 'Every', 'Variable', 'Sound']);
  assert.equal(v.values[3].words, '(blank)');
  assert.equal(card.foldedWords(v), '10 every 2 s');
});

await test('card: a copied use -- where its events are (its group), and its values said', () => {
  const p = healed();
  const [v] = card.useViews(p, node(p, 'Player'), MECHANICS);
  assert.equal(v.how, 'copied');
  assert.deepEqual(v.events, { count: 2, group: 'Heal over time' });
  assert.equal(v.values.every((r) => !r.own), true);
  assert.equal(card.foldedWords(v), '5 every 2 s');
});

await test('card: ✏️ set (linked: just its values), ↺ reset to inherited drops the node’s own', () => {
  const p = healed();
  const rock = node(p, 'Rock');
  const use = useOf(rock, 'pf.heal');
  ok(applyOps(p, card.CARD_OPS.set(rock, use, { seconds: 4 })));
  assert.deepEqual(useOf(rock, 'pf.heal').params, { amount: 10, seconds: 4 });
  const [v] = card.useViews(p, rock, MECHANICS);
  ok(applyOps(p, card.CARD_OPS.reset(rock, useOf(rock, 'pf.heal'), v.values[0].param)));
  assert.deepEqual(useOf(rock, 'pf.heal').params, { seconds: 4 });
  assert.equal(card.useViews(p, rock, MECHANICS)[0].values[0].own, false, 'Amount is the mechanic’s again');
  assert.equal(rock.events.length, 0, 'linked: nothing in the node’s own events');
});

await test('card: ✏️ Change its values (copied): its events made again with them, where they are', () => {
  const p = healed();
  const player = node(p, 'Player');
  const [v] = card.useViews(p, player, MECHANICS);
  const changes = card.changedValues(v.values, { amount: 5, seconds: '3', stat: 'hp', sound: '' });
  assert.deepEqual(changes, { seconds: '3' }, 'only what changed (a number typed as text is the same number)');
  assert.deepEqual(card.changedValues(v.values, { amount: '5' }), {}, '"5" is Amount 5');
  ok(applyOps(p, card.CARD_OPS.set(player, v.use, changes)));
  const timer = player.events.find((e) => e.type === 'timer')!;
  assert.equal(timer.param, '3');
  assert.equal(timer.from?.mechanic, 'pf.heal');
});

await test('card: ⬆ Update offered when the game keeps a newer version -- and done', () => {
  const p = healed();
  ok(applyOps(p, [{ op: 'mechanic.use', node: { name: 'Ship' }, mechanic: HEAL2, linked: true }], { newId: counter() }));
  const rock = node(p, 'Rock');
  const [v] = card.useViews(p, rock, MECHANICS);
  assert.equal(v.newer?.version, 2);
  ok(applyOps(p, card.CARD_OPS.update(rock, v.use, 2)));
  const after = card.useViews(p, rock, MECHANICS)[0];
  assert.equal(after.pinned, 2);
  assert.equal(after.newer, null);
  assert.deepEqual(after.values.map((r) => [r.key, r.value, r.own]).slice(0, 2), [['amount', 10, true], ['seconds', 3, false]], 'its own Amount kept; Every is v2’s default');
});

await test('card: 📚 a newer version in My Library (not in the game) is offered, and updating keeps it in the game first', async () => {
  const p = healed();
  const lib = memoryLibrary({ now: () => 1 });
  await lib.put('mechanic', HEAL, 'pack:pf');
  await lib.put('mechanic', HEAL3, 'pack:pf');
  const items = await lib.list('mechanic');
  const rock = node(p, 'Rock');
  const use = useOf(rock, 'pf.heal');
  const newer = card.libraryNewer(items, p, use)!;
  assert.equal(newer.version, 3);
  assert.equal(card.libraryNewer(items.filter((i) => i.version < 3), p, use), null, 'v1 is no newer than the game’s');
  const r = applyOps(p, card.CARD_OPS.updateFromLibrary(rock, use, newer));
  ok(r);
  assert.equal(r.lines.length, 2);
  assert.equal(useOf(rock, 'pf.heal').version, 3);
  assert.ok(p.mechanics!.some((d) => d.id === 'pf.heal' && d.version === 3), 'the game keeps v3 now');
  assert.equal(useOf(node(p, 'Player'), 'pf.heal').version, 1, 'another node’s use stays where it was');
  assert.equal(card.libraryNewer(items, p, useOf(rock, 'pf.heal')), null, 'nothing newer now');
});

await test('card: ⇄ Turn into events (linked), 🔓 Forget it was a mechanic (copied), 🗑 Take off', () => {
  const p = healed();
  const rock = node(p, 'Rock'), player = node(p, 'Player');
  ok(applyOps(p, card.CARD_OPS.keepEvents(rock, useOf(rock, 'pf.heal'))));
  assert.equal((rock.mechanics ?? []).length, 0);
  assert.deepEqual(rock.events.map((e) => [e.type, e.param, e.from]), [['timer', '2', undefined], ['create', undefined, undefined]]);
  assert.equal(rock.events[0].actions[0].args.amount, 10, 'its own Amount went with it');
  const copied = player.events.map(strip);
  ok(applyOps(p, card.CARD_OPS.keepEvents(player, useOf(player, 'pf.heal'))));
  assert.deepEqual(player.events.map(strip), copied);
  assert.equal(player.events.some((e) => e.from), false, 'just events now');
  const q = healed();
  const qp = node(q, 'Player');
  ok(applyOps(q, card.CARD_OPS.takeOff(qp, useOf(qp, 'pf.heal'))));
  assert.equal(qp.events.length, 0);
  assert.equal((qp.mechanics ?? []).length, 0);
});

await test('card: ＋ Use (copied by default, or linked); a node has one use of a mechanic', () => {
  const p = game();
  const ship = node(p, 'Ship');
  ok(applyOps(p, card.CARD_OPS.use(ship, HEAL, false)));
  assert.equal(useOf(ship, 'pf.heal').linked, false);
  assert.equal(card.hasUseOf(ship, 'pf.heal'), true);
  assert.equal(card.hasUseOf(node(p, 'Rock'), 'pf.heal'), false);
  ok(applyOps(p, card.CARD_OPS.use(node(p, 'Rock'), HEAL, true)));
  assert.equal(useOf(node(p, 'Rock'), 'pf.heal').linked, true);
});

await test('card: a use whose version the game doesn’t keep -- said, nothing to set, an update to the one it keeps', () => {
  const p = healed();
  ok(applyOps(p, [{ op: 'mechanic.use', node: { name: 'Ship' }, mechanic: HEAL2 }], { newId: counter() }));
  p.mechanics = p.mechanics!.filter((d) => d.version !== 1);
  const [v] = card.useViews(p, node(p, 'Rock'), MECHANICS);
  assert.equal(v.missing, true);
  assert.equal(v.def, null);
  assert.equal(v.values.length, 0);
  assert.equal(v.newest?.version, 2);
  assert.equal(v.title, '💚 Heal over time', 'named by the version the game keeps');
  assert.ok(v.line.text.includes('doesn’t keep'));
  ok(applyOps(p, card.CARD_OPS.update(node(p, 'Rock'), v.use, 2)));
  assert.equal(useOf(node(p, 'Rock'), 'pf.heal').version, 2);
});

await test('card: the picker lists My Library’s newest of each, then the game’s own; found by words', async () => {
  const p = healed();
  const other: MechanicDef = { ...clone(HEAL), id: 'mine.zap', name: 'Zap', icon: '⚡', what: 'Shoots.', source: 'mine', words: 'laser' };
  const lib = memoryLibrary();
  await lib.put('mechanic', other, 'mine');
  let entries = card.pickerEntries(await lib.list('mechanic'), p);
  assert.deepEqual(entries.map((e) => [e.def.id, e.from, e.label]), [['mine.zap', 'library', '⚡ Zap · v1'], ['pf.heal', 'game', '💚 Heal over time · v1']]);
  await lib.put('mechanic', HEAL, 'pack:pf');
  await lib.put('mechanic', HEAL2, 'pack:pf');
  entries = card.pickerEntries(await lib.list('mechanic'), p);
  assert.deepEqual(entries.map((e) => [e.def.id, e.from, e.def.version]), [['pf.heal', 'library', 2], ['mine.zap', 'library', 1]], 'once in My Library, the game’s own isn’t listed twice');
  assert.deepEqual(entries.filter((e) => card.entryHas(e, 'LASER')).map((e) => e.def.id), ['mine.zap']);
  assert.deepEqual(entries.filter((e) => card.entryHas(e, 'health')).map((e) => e.def.id), ['pf.heal']);
});

await test('card: what a value can be picked from (nodes, sounds, rooms, tables; typed otherwise); kinds in words', () => {
  const p = game();
  assert.deepEqual(card.namesFor('node', p), ['Ship', 'Rock', 'Player']);
  assert.deepEqual(card.namesFor('sound', p), ['pop']);
  assert.deepEqual(card.namesFor('room', p), ['Room 1']);
  assert.deepEqual(card.namesFor('table', p), []);
  assert.equal(card.namesFor('number', p), null);
  assert.equal(card.kindWords('number'), '🔢 number');
  assert.equal(card.kindWords('nope'), '❓ nope');
});

// ============================================================
// 2. SAVE AS MECHANIC
// ============================================================
await test('save: the draft -- the group’s values found (ticked as offered), its name, copied by default', () => {
  const p = game();
  const ship = node(p, 'Ship');
  const d = save.saveDraft(ship, [2, 1, 1, 99], p, MECHANICS);
  assert.deepEqual(d.at, [1, 2], 'each once, in order; a place it hasn’t left out');
  assert.equal(d.name, 'Pickup');
  assert.equal(d.group, 'Pickup');
  assert.equal(d.how, 'copied');
  assert.deepEqual(d.rows.map((r) => [r.found.key, r.found.kind, r.found.default, r.tick]), [
    ['target', 'node', 'Rock', true], ['amount', 'number', 10, true], ['sound', 'sound', 'pop', true],
    ['volume', 'number', 100, false], ['pitch', 'number', 1, false], ['seconds', 'number', '2', true], ['variable', 'var', 'hp', true], ['amount2', 'number', 1, false],
  ]);
  assert.equal(save.whereWords(d.rows[0].found.at), 'When touching Rock · Node touched');
  assert.equal(save.whereWords(['a', 'b', 'c', 'd']), 'a; b; and 2 more');
});

await test('save: the definition -- the ticked values as {keys} with their labels, under a free id', async () => {
  const p = game();
  const ship = node(p, 'Ship');
  const d = save.saveDraft(ship, [1, 2], p, MECHANICS);
  d.rows.find((r) => r.found.key === 'sound')!.tick = false;
  d.rows.find((r) => r.found.key === 'amount')!.label = 'Points';
  d.name = 'Coin pickup'; d.icon = '💰'; d.what = 'Points when it touches a rock.';
  const lib = memoryLibrary();
  const got = save.prepareSave(d, ship, p, MECHANICS, await lib.list('mechanic'));
  assert.ok('def' in got);
  const def = got.def;
  assert.equal(def.id, 'mine.coin-pickup');
  assert.equal(def.version, 1);
  assert.equal(def.source, 'mine');
  assert.deepEqual(def.params.map((q) => [q.key, q.label]), [['target', 'Node touched'], ['amount', 'Points'], ['seconds', 'Seconds'], ['variable', 'Variable']]);
  assert.equal(def.makes.events![0].param, '{target}');
  assert.equal(def.makes.events![0].actions[1].args.sound, 'pop', 'an unticked value stays as it is');
  assert.deepEqual(checkMechanic(def).filter((x) => !isWarning(x)), []);
  // (an id that's taken: the next one)
  await lib.put('mechanic', def, 'mine');
  const again = save.prepareSave(d, ship, p, MECHANICS, await lib.list('mechanic'));
  assert.ok('def' in again && again.def.id === 'mine.coin-pickup-2');
  assert.ok('problem' in save.prepareSave({ ...d, name: '  ' }, ship, p, MECHANICS, []));
  assert.ok('problem' in save.prepareSave({ ...d, at: [] }, ship, p, MECHANICS, []));
});

await test('save: “use it now, copied” takes the events out and puts them back as the mechanic’s -- the very same events', () => {
  const p = game();
  const ship = node(p, 'Ship');
  const before = ship.events.slice(1, 3).map(strip);
  const d = save.saveDraft(ship, [1, 2], p, MECHANICS);
  const got = save.prepareSave(d, ship, p, MECHANICS, []);
  assert.ok('def' in got);
  const ops = save.saveOps(ship, d.at, got.def, 'copied');
  assert.deepEqual(ops.map((o) => o.op), ['event.delete', 'event.delete', 'mechanic.use']);
  ok(applyOps(p, ops, { newId: counter() }));
  const use = useOf(ship, got.def.id);
  assert.equal(use.linked, false);
  const mine = ship.events.filter((e) => e.from?.use === use.id);
  assert.deepEqual(mine.map(strip), before, 'filled with what they were, they are what they were');
  assert.equal(ship.events.length, 4, 'as many as before');
  assert.deepEqual(ship.events.filter((e) => !e.from).map((e) => e.group ?? ''), ['', 'Other'], 'the rest are where they were');
  assert.ok(save.saveIntro(ship, got.def, 'copied', 2).includes('put back as 🧩 Pickup, copied'));
});

await test('save: “use it now, linked” takes them out; the game makes the same events from the mechanic', () => {
  const p = game();
  const ship = node(p, 'Ship');
  const before = ship.events.slice(1, 3).map(strip);
  const d = save.saveDraft(ship, [1, 2], p, MECHANICS);
  const got = save.prepareSave(d, ship, p, MECHANICS, []);
  assert.ok('def' in got);
  ok(applyOps(p, save.saveOps(ship, d.at, got.def, 'linked'), { newId: counter() }));
  assert.equal(ship.events.length, 2);
  assert.deepEqual(mechanicEvents(ship, p).map(strip), before);
  assert.deepEqual(save.saveOps(ship, d.at, got.def, 'none'), [], 'not now: nothing changes');
});

await test('save: each event named as a change names it -- the second of two steps is nth 1; taken out last first', () => {
  const p = game();
  const ship = node(p, 'Ship');
  assert.deepEqual(save.eventRefAt(ship, 3), { type: 'step', param: '', nth: 1 });
  assert.deepEqual(save.eventRefAt(ship, 0), { type: 'step', param: '', nth: 0 });
  const ops = save.takeOutOps(ship, [0, 3]);
  assert.deepEqual(ops.map((o) => (o.op === 'event.delete' ? o.event.nth : -1)), [1, 0]);
  ok(applyOps(p, ops));
  assert.deepEqual(ship.events.map((e) => e.type), ['collision', 'timer'], 'the two steps, not the others');
});

await test('save: events that came from a mechanic already -- said, and left as they are by default', () => {
  const p = healed();
  const player = node(p, 'Player');
  const d = save.saveDraft(player, [0, 1], p, MECHANICS);
  assert.deepEqual(d.tagged, ['pf.heal']);
  assert.equal(d.how, 'none');
  const got = save.prepareSave(d, player, p, MECHANICS, []);
  assert.ok('def' in got);
  assert.equal(got.def.makes.events!.some((e) => e.from), false, 'a definition’s events belong to no node');
});

// ============================================================
// 3. THE COMMAND EDITOR
// ============================================================
const CMD = (): MechanicDef => ({ ...clone(HEAL), source: 'mine', id: 'mine.heal', command: { phrases: ['heal [by] {amount}'] } });

await test('command: a free id from a name (mine.<slug>, -2, -3…)', () => {
  assert.equal(cmd.freeMechanicId('Heal over time!', []), 'mine.heal-over-time');
  assert.equal(cmd.freeMechanicId('Heal over time', ['mine.heal-over-time', 'mine.heal-over-time-2']), 'mine.heal-over-time-3');
  assert.equal(cmd.freeMechanicId('Café ☕', []), 'mine.cafe');
  assert.equal(cmd.freeMechanicId('🚀🚀', []), 'mine.mechanic');
  assert.match(cmd.freeMechanicId('x'.repeat(90), []), /^mine\.x{40}$/);
});

await test('command: a mechanic made a command starts with a phrase it can read (its name, its first value)', () => {
  const d = cmd.asCommand(HEAL);
  assert.deepEqual(d.command!.phrases, ['heal over time {amount}']);
  assert.equal(HEAL.command, undefined, 'the one given isn’t changed');
  assert.equal(cmd.starterPhrase({ ...HEAL, name: '[[(|)]]' }), 'do this {amount}');
  assert.equal(cmd.starterPhrase({ ...HEAL, params: [] }), 'heal over time');
  assert.deepEqual(cmd.asCommand(CMD()).command!.phrases, ['heal [by] {amount}'], 'one with phrases keeps them');
  assert.deepEqual(checkMechanic(cmd.asCommand(HEAL)).filter((x) => !isWarning(x)), []);
});

await test('command: phrases read as typed -- the grammar’s problems, values a phrase hasn’t, twins, values said nowhere', () => {
  const d = cmd.withPhrases(CMD(), ['heal [by] {amount}', 'heal {amount', '', 'cure {who} by {amount}', 'Heal  [by] {amount}', '{amount}']);
  const c = cmd.checkPhrases(d);
  assert.deepEqual(c.phrases.map((x) => x.problem), [
    null,
    'a {slot} is {a name}: letters, digits and _',
    'it’s empty: say something',
    '{who} isn’t one of its values: tap it below to make it one',
    'the same as phrase 1',
    'it has no words of its own (only slots)',
  ]);
  assert.deepEqual(c.phrases[0].slots, ['amount']);
  assert.deepEqual(c.phrases[3].unknown, ['who']);
  assert.deepEqual(c.unused.map((q) => q.key), ['seconds', 'stat', 'sound']);
});

await test('command: the slot list -- its phrases’ slots in order, then values no phrase says; what it does uses them or not', () => {
  const d = cmd.withPhrases(CMD(), ['give {who} {seconds} [and] {amount}']);
  const s = cmd.slotList(d);
  assert.deepEqual(s.map((x) => [x.key, !!x.param, x.inPhrases, x.inWhat]), [
    ['who', false, true, false], ['seconds', true, true, false], ['amount', true, true, true], ['stat', true, false, true], ['sound', true, false, true],
  ]);
  assert.equal(s[0].reads, 'nothing yet: it isn’t one of its values');
  assert.equal(s[1].reads, card.PARAM_KIND_WORDS.number.reads);
  assert.equal(s[2].defaultWords, '5');
});

await test('command: ＋ a value, ✏️ rename (everywhere it’s used), its label, its kind, its default', () => {
  let d: MechanicDef | string = cmd.withPhrases(CMD(), ['heal {who} by {amount}']);
  d = cmd.addParam(d, 'who', 'node');
  assert.ok(typeof d !== 'string');
  assert.deepEqual(d.params.at(-1), { key: 'who', label: 'Who', kind: 'node', default: '' });
  assert.equal(typeof cmd.addParam(d, 'who', 'text'), 'string', 'a value by that name is there already');
  assert.equal(typeof cmd.addParam(d, '9x', 'text'), 'string');
  assert.equal(typeof cmd.addParam(d, 'x', 'choice'), 'string', 'a choice needs options: not made here');
  // rename: phrases, what it makes, its summary
  const r = cmd.renameParam(d, 'amount', 'hp_gain');
  assert.ok(typeof r !== 'string');
  assert.deepEqual(r.command!.phrases, ['heal {who} by {hp_gain}']);
  assert.equal(r.makes.events![0].actions[0].args.amount, '{hp_gain}');
  assert.equal(r.summary, '{hp_gain} every {seconds} s');
  assert.deepEqual(checkMechanic(r).filter((x) => !isWarning(x)), []);
  assert.equal(typeof cmd.renameParam(d, 'amount', 'seconds'), 'string', 'a name taken');
  assert.equal(typeof cmd.renameParam(d, 'amount', 'two words'), 'string');
  assert.equal(typeof cmd.renameParam(d, 'nope', 'x'), 'string');
  const withText: MechanicDef = { ...clone(d), makes: { events: [{ type: 'tapSelf', actions: [{ block: 'setHud', args: { text: 'Coins {coins}' } }] }] } };
  assert.equal(typeof cmd.renameParam(withText, 'amount', 'coins'), 'string', '{coins} is the game’s own in a text there');
  // an editor command's changes follow too
  const ed = cmd.withEditor(d, true, [{ op: 'var.set', name: 'x', value: '{amount}' } as unknown as Op]);
  const er = cmd.renameParam(ed, 'amount', 'n');
  assert.ok(typeof er !== 'string' && (er.command!.ops![0] as { value: string }).value === '{n}');
  // label, kind, default
  const l = cmd.relabelParam(r, 'hp_gain', '  Health gained ');
  assert.ok(typeof l !== 'string' && l.params[0].label === 'Health gained');
  assert.equal(typeof cmd.relabelParam(r, 'hp_gain', ' '), 'string');
  const k = cmd.setParamKind(r, 'hp_gain', 'text');
  assert.ok(typeof k !== 'string');
  assert.deepEqual(k.params[0], { key: 'hp_gain', label: 'Amount', kind: 'text', default: '' }, 'a number made words starts blank; its range goes');
  const k2 = cmd.setParamKind(k, 'stat', 'text');
  assert.ok(typeof k2 !== 'string' && k2.params.find((q) => q.key === 'stat')!.default === 'hp', 'words that fit are kept');
  const v = cmd.setParamDefault(r, 'hp_gain', '12');
  assert.ok(typeof v !== 'string' && v.params[0].default === 12);
  assert.equal(cmd.setParamDefault(r, 'hp_gain', 'lots'), 'Amount is a number.');
  assert.equal(cmd.setParamDefault(r, 'hp_gain', '5000'), 'Amount is 1000 or less.');
});

await test('command: GAME LOGIC in words -- its first event’s blocks read back, the event it’s tried in, what it doesn’t put in', () => {
  const v = cmd.logicView(CMD());
  assert.deepEqual(v.blocks, ['Add ‹Amount› to ‹Variable› of me', 'Play sound ‹Sound›']);
  assert.equal(v.tried, '⏱️ Every 2 seconds', 'its event as made with its defaults');
  assert.equal(v.problem, null);
  assert.equal(v.notes.length, 2, 'its second event; its variable');
  assert.ok(cmd.logicView({ ...CMD(), makes: {} }).problem);
  assert.ok(cmd.logicView({ ...CMD(), makes: { events: [{ type: 'create', actions: [] }] } }).problem);
});

await test('command: an EDITOR command -- its changes read from JSON, said as Review changes says them, or refused', () => {
  assert.deepEqual(cmd.parseOpsText(''), { ops: [] });
  assert.ok('problem' in cmd.parseOpsText('[{"op": }'));
  assert.ok('problem' in cmd.parseOpsText('{"op":"node.ensure"}'));
  assert.ok('problem' in cmd.parseOpsText('[{"name":"x"}]'));
  const got = cmd.parseOpsText('[{"op":"node.ensure","name":"{name}","look":{"emoji":"{emoji}"}}]');
  assert.ok('ops' in got);
  const p = game();
  let d = cmd.withEditor(CMD(), true, got.ops);
  d = { ...d, params: [{ key: 'name', label: 'Name', kind: 'text', default: 'Coin' }, { key: 'emoji', label: 'Emoji', kind: 'emoji', default: '🪙' }] };
  const v = cmd.editorView(d, (ops) => checkOps(p, ops));
  assert.equal(v.problem, null);
  assert.deepEqual(v.lines.map((l) => [l.icon, l.text]), [['🔷', 'New node Coin (🪙)']]);
  assert.equal(p.objects.length, 3, 'nothing was changed');
  const bad = cmd.withEditor(d, true, [{ op: 'node.delete', node: { name: '{name}' } } as Op]);
  assert.match(cmd.editorView(bad, (ops) => checkOps(p, ops)).problem!, /^✋ Change 1: There’s no node “Coin”/);
  assert.match(cmd.editorView(cmd.withEditor(d, true, []), (ops) => checkOps(p, ops)).problem!, /no changes yet/);
  assert.deepEqual(cmd.valuesInWhat(d), ['name', 'emoji']);
  assert.equal(cmd.opsText(got.ops).includes('"op": "node.ensure"'), true);
  // back to game logic: its changes go
  const back = cmd.withEditor(d, false);
  assert.equal(back.command!.editor, undefined);
  assert.equal(back.command!.ops, undefined);
});

await test('command: a test’s answer in words -- ✅ when it read it as this command; asked; nothing caught', () => {
  const p = game();
  const reading = (used: string[], said = 'Heal by 5.'): SayReading => ({
    intents: [{ kind: 'logic', node: 'o-ship', event: { type: 'step' }, actions: [{ block: 'addScore', args: { amount: 5 } }] }],
    missed: [], sure: 0.9, said, used,
  });
  assert.equal(cmd.readingIsCommand(reading(['mine/command/mine.heal/1']), 'mine.heal'), true);
  assert.equal(cmd.readingIsCommand(reading(['mine/command/mine.heal2/1']), 'mine.heal'), false);
  assert.equal(cmd.readingIsCommand(reading(['native/block/addScore/1']), 'mine.heal'), false);
  const yes = cmd.testView({ kind: 'readings', readings: [reading(['mine/command/mine.heal/1'])] }, CMD(), p);
  assert.equal(yes.mine, true);
  assert.equal(yes.title, '✅ This command');
  assert.deepEqual(yes.rows[0].what, ['🧱 1 block in 🔁 Every frame, on Ship: Add 5 to score']);
  assert.equal(yes.rows[0].sure, 90);
  const no = cmd.testView({ kind: 'readings', readings: [reading(['native/block/addScore/1']), reading(['x/command/mine.heal/2'])] }, CMD(), p);
  assert.equal(no.mine, false);
  assert.equal(no.title, '✋ Read another way first — this command is a later reading');
  const ask = cmd.testView({ kind: 'ask', question: 'Which Ship?', options: [{ label: 'Ship1', reading: reading(['a/command/mine.heal/1']) }] }, CMD(), p);
  assert.equal(ask.mine, true);
  assert.equal(ask.rows[0].label, 'Ship1');
  const none = cmd.testView({ kind: 'none', missed: ['blorp'], hint: 'Try “heal 5”.' }, CMD(), p);
  assert.deepEqual([none.title, none.missed, none.hint], ['🙈 Nothing caught', ['blorp'], 'Try “heal 5”.']);
  assert.equal(cmd.intentWords({ kind: 'edit', ops: [{ op: 'node.ensure', name: 'Coin' }, { op: 'node.look', node: { name: 'Coin' }, look: { w: 9 } }] }, p), '🧾 2 editor changes: node.ensure, node.look');
});

await test('command: where it’s used, a line a game', async () => {
  const p = healed();
  const used = await whereUsed('pf.heal', null, p);
  assert.deepEqual(cmd.usedLines(used), ['🎮 Space game (open now): Rock (linked, v1), Player (copied, v1)']);
  assert.deepEqual(cmd.usedLines([]), []);
});

await test('command: 💾 the version a save gets -- new, the same (nothing to save), a newer one, or kept as your own', async () => {
  const lib = memoryLibrary({ now: () => 5 });
  const d = cmd.asCommand(CMD());
  let t = cmd.saveTarget(d, await lib.list('mechanic'));
  assert.deepEqual([t.was, t.def.version, t.def.id], ['new', 1, 'mine.heal']);
  assert.equal((await lib.put('mechanic', t.def, 'mine')).was, 'new');
  t = cmd.saveTarget({ ...d, savedAt: 99 }, await lib.list('mechanic'));
  assert.equal(t.was, 'same', 'when it was saved isn’t what it is');
  const changed = cmd.withOn(cmd.withPhrases(d, ['heal {amount}', 'cure {amount}']), false);
  t = cmd.saveTarget(changed, await lib.list('mechanic'));
  assert.deepEqual([t.was, t.def.version], ['newer', 2]);
  assert.equal((await lib.put('mechanic', t.def, 'mine')).was, 'newer');
  assert.deepEqual((await lib.versions('mechanic', 'mine.heal')).map((i) => i.version), [2, 1], 'both kept');
  assert.equal(cmd.saveTarget(t.def, await lib.list('mechanic')).was, 'same');
  // a pack's: kept as your own, under a new id, so the pack's stays as it was
  const fromPack = cmd.asCommand(HEAL);
  await lib.put('mechanic', HEAL, 'pack:pf');
  t = cmd.saveTarget(fromPack, await lib.list('mechanic'), ['mine.heal-over-time']);
  assert.deepEqual([t.was, t.def.id, t.def.version, t.def.source], ['own', 'mine.heal-over-time-2', 1, 'mine']);
  assert.ok(t.note.includes('the pack “pf”'));
  assert.equal(cmd.isOn(changed), false);
  assert.equal(cmd.isOn(cmd.withOn(changed, true)), true);
  assert.equal(cmd.withOn(changed, true).command!.on, undefined, 'on is left out (on)');
});

await test('command: what stops a save -- the checker’s problems, its ⚠️ warnings only said', () => {
  const bad = cmd.withPhrases(CMD(), ['heal {who}']);
  const pr = cmd.commandProblems(bad, (x) => MECHANICS.checkMechanic(x));
  assert.equal(pr.errors.length, 1);
  assert.match(pr.errors[0], /\{who\}, which isn’t one of its values/);
  const good = cmd.commandProblems(CMD(), (x) => MECHANICS.checkMechanic(x));
  assert.deepEqual(good.errors, []);
  assert.deepEqual(cmd.commandProblems(CMD(), () => { throw new Error('boom'); }).errors, ['It can’t be checked: boom']);
});

// ============================================================
// 4. ON A STAND-IN PAGE
// ============================================================
const roles = (root: FakeEl, role: string) => root.all().filter((e) => e.getAttribute('data-role') === role);
function one(root: FakeEl, role: string, pick?: (e: FakeEl) => boolean): FakeEl {
  const found = roles(root, role).filter(pick ?? (() => true));
  assert.ok(found.length, `there's a [data-role=${role}]`);
  return found[0];
}
const typeInto = (el: FakeEl, value: string, ev = 'input') => { el.value = value; el.fire(ev); };
/** Every control has its data-role (the editor's tests and the Academy find them by it). */
function controlsNamed(root: FakeEl) {
  const controls = root.all().filter((e) => ['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA'].includes(e.tagName.toUpperCase()));
  // (the sheet's own ✕ is ui.ts's)
  const bare = controls.filter((e) => !e.getAttribute('data-role') && e.getAttribute('aria-label') !== 'Close');
  assert.deepEqual(bare.map((e) => `${e.tagName} ${e.className} ${e.textContent}`), [], 'every control has a data-role');
}

await test('page: the card draws each use -- buttons hand their changes to runOps, run for real', async () => {
  const p = healed();
  ok(applyOps(p, [{ op: 'mechanic.use', node: { name: 'Ship' }, mechanic: HEAL2, linked: true }], { newId: counter() }));
  const t = hooksFor(p);
  const rock = node(p, 'Rock');
  const el = card.mechanicsCard(rock, t.hooks) as unknown as FakeEl;
  page.body.appendChild(el);
  controlsNamed(el);
  assert.ok(el.textContent.includes('📌 Pinned to v1'));
  const amount = one(el, 'mx-value', (e) => e.getAttribute('data-key') === 'amount');
  assert.equal(amount.value, '10');
  assert.ok(!amount.className.includes('mx-inherited'), 'its own value: not grey');
  assert.ok(one(el, 'mx-value', (e) => e.getAttribute('data-key') === 'seconds').className.includes('mx-inherited'), 'the mechanic’s own: grey');
  assert.equal(roles(el, 'mx-reset').length, 1, '↺ only on its own value');
  // a value typed
  typeInto(one(el, 'mx-value', (e) => e.getAttribute('data-key') === 'seconds'), '4', 'change');
  await later();
  assert.deepEqual(t.ran.at(-1)!.ops, [{ op: 'mechanic.set', node: { id: 'o-rock' }, use: useOf(rock, 'pf.heal').id, params: { seconds: 4 } }]);
  assert.deepEqual(useOf(rock, 'pf.heal').params, { amount: 10, seconds: 4 });
  // one that can't be: said, nothing run
  const n = t.ran.length;
  typeInto(one(el, 'mx-value', (e) => e.getAttribute('data-key') === 'amount'), '-3', 'change');
  await later();
  assert.equal(t.ran.length, n, 'Amount is 0 or more: not run');
  assert.equal(t.changes(), 1, 'the card drawn again (the box back to what it was)');
  // ↺
  one(el, 'mx-reset').fire('click');
  await later();
  assert.deepEqual(useOf(rock, 'pf.heal').params, { seconds: 4 });
  // ⬆ update
  one(el, 'mx-update').fire('click');
  await later();
  assert.equal(useOf(rock, 'pf.heal').version, 2);
  // fold (and open again: what's folded is kept on the device)
  one(el, 'mx-fold').fire('click');
  assert.equal(t.changes(), 2);
  const key = `o-rock:mx:${useOf(rock, 'pf.heal').id}`;
  assert.equal(isOpen(key, true), false);
  const folded = card.mechanicsCard(rock, t.hooks) as unknown as FakeEl;
  assert.equal(roles(folded, 'mx-take-off').length, 0, 'folded: its body isn’t drawn');
  assert.ok(folded.textContent.includes('10 every 4 s') || folded.textContent.includes('every 4 s'), 'folded: its values in a line');
  one(folded, 'mx-fold').fire('click');
  assert.equal(isOpen(key, true), true);
});

await test('page: a copied use -- ✏️ Change its values (Review changes always), 🔓 Forget, 🗑 Take off', async () => {
  const p = healed();
  const t = hooksFor(p, { showEvents: () => {} });
  const player = node(p, 'Player');
  const el = card.mechanicsCard(player, t.hooks) as unknown as FakeEl;
  page.body.appendChild(el);
  controlsNamed(el);
  assert.ok(el.textContent.includes('📋 Copied: its 2 events are Player’s own, in 🗂 Heal over time'));
  assert.equal(roles(el, 'mx-show-events').length, 1);
  assert.equal(roles(el, 'mx-value').length, 0, 'copied: its values aren’t set here, its events are');
  one(el, 'mx-change-values').fire('click');
  const box = one(page.body, 'mx-change-value', (e) => e.getAttribute('data-key') === 'amount');
  typeInto(box, '8', 'change');
  one(page.body, 'mx-change-go').fire('click');
  await later();
  const last = t.ran.at(-1)!;
  assert.equal(last.opts.review, 'always');
  assert.deepEqual((last.ops[0] as { params: unknown }).params, { amount: 8 });
  assert.equal(player.events.find((e) => e.type === 'timer')!.actions[0].args.amount, 8);
  page.body.replaceChildren();
  const el2 = card.mechanicsCard(player, t.hooks) as unknown as FakeEl;
  one(el2, 'mx-forget').fire('click');
  await later();
  assert.deepEqual(t.ran.at(-1)!.ops.map((o) => [o.op, (o as { keep?: boolean }).keep]), [['mechanic.remove', true]]);
  assert.equal((player.mechanics ?? []).length, 0);
  assert.equal(player.events.length, 2, 'its events stay');
});

await test('page: ✏️ Change its values -- a value that can’t be is said and stops it, until it’s put right', async () => {
  const p = healed();
  const t = hooksFor(p);
  const player = node(p, 'Player');
  const el = card.mechanicsCard(player, t.hooks) as unknown as FakeEl;
  one(el, 'mx-change-values').fire('click');
  const amount = one(page.body, 'mx-change-value', (e) => e.getAttribute('data-key') === 'amount');
  const seconds = one(page.body, 'mx-change-value', (e) => e.getAttribute('data-key') === 'seconds');
  typeInto(amount, '-1', 'change');
  typeInto(seconds, '4', 'change');
  const problem = one(page.body, 'mx-change-problem');
  assert.equal(problem.hidden, false, 'a good value after a bad one doesn’t hide the bad one');
  assert.equal(problem.textContent, '✋ Amount is 0 or more.');
  one(page.body, 'mx-change-go').fire('click');
  await later();
  assert.equal(t.ran.length, 0);
  typeInto(amount, '6', 'change');
  assert.equal(problem.hidden, true);
  one(page.body, 'mx-change-go').fire('click');
  await later();
  assert.deepEqual((t.ran[0].ops[0] as { params: unknown }).params, { amount: 6, seconds: 4 });
  // nothing changed: nothing run
  const again = card.mechanicsCard(player, t.hooks) as unknown as FakeEl;
  one(again, 'mx-change-values').fire('click');
  one(page.body, 'mx-change-go').fire('click');
  await later();
  assert.equal(t.ran.length, 1);
});

await test('page: ＋ Use a mechanic -- picked, then copied or linked; one a node has already isn’t put on twice', async () => {
  const p = game();
  const t = hooksFor(p, { pickMechanic: async () => HEAL });
  const ship = node(p, 'Ship');
  let el = card.mechanicsCard(ship, t.hooks) as unknown as FakeEl;
  assert.ok(el.textContent.includes('Pieces of a game kept to use again'));
  one(el, 'mx-use').fire('click');
  await later();
  one(page.body, 'mx-how-linked').fire('click');
  await later();
  assert.deepEqual(t.ran.at(-1)!.ops.map((o) => [o.op, (o as { linked?: boolean }).linked]), [['mechanic.use', true]]);
  assert.equal(useOf(ship, 'pf.heal').linked, true);
  const n = t.ran.length;
  el = card.mechanicsCard(ship, t.hooks) as unknown as FakeEl;
  one(el, 'mx-use').fire('click');
  await later();
  assert.equal(roles(page.body, 'mx-how-copied').length, 0, 'not asked again');
  assert.equal(t.ran.length, n);
});

await test('page: 📚 My Library’s newer version is offered on the card once the library has been read', async () => {
  const p = healed();
  const t = hooksFor(p);
  await t.lib.put('mechanic', HEAL3, 'pack:pf');
  const rock = node(p, 'Rock');
  const el = card.mechanicsCard(rock, t.hooks) as unknown as FakeEl;
  assert.equal(roles(el, 'mx-update-library').length, 0, 'not yet: the card never waits for the library');
  await later(20);
  const btn = one(el, 'mx-update-library');
  assert.ok(btn.textContent.includes('v3'));
  btn.fire('click');
  await later();
  assert.deepEqual(t.ran.at(-1)!.ops.map((o) => o.op), ['mechanic.use', 'mechanic.update']);
  assert.equal(useOf(rock, 'pf.heal').version, 3);
});

await test('page: the picker -- My Library’s and the game’s, found by words; closing it picks nothing', async () => {
  const p = healed();
  const lib = memoryLibrary();
  await lib.put('mechanic', { ...clone(HEAL), id: 'mine.zap', name: 'Zap', source: 'mine' }, 'mine');
  const picked = card.openMechanicPicker(() => lib.list('mechanic'), p);
  await later(20);
  const picks = roles(page.body, 'mx-pick');
  assert.deepEqual(picks.map((e) => e.getAttribute('data-id')), ['mine.zap', 'pf.heal']);
  typeInto(one(page.body, 'mx-find'), 'zap');
  assert.deepEqual(roles(page.body, 'mx-pick').map((e) => e.getAttribute('data-id')), ['mine.zap']);
  one(page.body, 'mx-pick').fire('click');
  assert.equal((await picked)?.id, 'mine.zap');
  const none = card.openMechanicPicker(async () => [], p);
  await later();
  page.body.all().find((e) => e.getAttribute('aria-label') === 'Close')!.fire('click');
  assert.equal(await none, null);
});

await test('page: 🧩 Save as mechanic -- ticks and names, kept in My Library, the events put back linked, the command editor next', async () => {
  const p = game();
  const t = hooksFor(p);
  const ship = node(p, 'Ship');
  const before = ship.events.slice(1, 3).map(strip);
  save.openSaveAsMechanic(ship, [1, 2], t.hooks, { name: 'Pickup' });
  const sheet = page.body;
  controlsNamed(sheet);
  assert.equal(roles(sheet, 'mx-found-tick').length, 8);
  assert.equal(one(sheet, 'mx-save-name').value, 'Pickup');
  // untick the sound, rename the amount
  const tick = one(sheet, 'mx-found-tick', (e) => e.getAttribute('data-key') === 'sound');
  tick.checked = false; tick.fire('change');
  typeInto(one(sheet, 'mx-found-label', (e) => e.getAttribute('data-key') === 'amount'), 'Points');
  one(sheet, 'mx-save-icon-pick', (e) => e.textContent === '💰').fire('click');
  one(sheet, 'mx-save-linked').fire('click');
  const cmdTick = one(sheet, 'mx-save-command');
  cmdTick.checked = true; cmdTick.fire('change');
  one(sheet, 'mx-save').fire('click');
  await later(20);
  const kept = await t.lib.list('mechanic');
  assert.deepEqual(kept.map((i) => [i.id, i.version, i.icon]), [['mine.pickup', 1, '💰']]);
  const def = kept[0].data as MechanicDef;
  assert.deepEqual(def.params.map((q) => q.label), ['Node touched', 'Points', 'Seconds', 'Variable']);
  assert.deepEqual(t.ran.at(-1)!.ops.map((o) => o.op), ['event.delete', 'event.delete', 'mechanic.use']);
  assert.match(t.ran.at(-1)!.opts.intro!, /linked/);
  assert.equal(useOf(ship, 'mine.pickup').linked, true);
  assert.deepEqual(mechanicEvents(ship, p).map(strip), before);
  // 💬 the command editor opened on it
  assert.equal(roles(page.body, 'cmd-phrase').length, 1);
  assert.equal(one(page.body, 'cmd-phrase').value, 'pickup {target}');
});

await test('page: Save as mechanic, not now -- kept in My Library, the node’s events left just as they are', async () => {
  const p = game();
  const t = hooksFor(p);
  const ship = node(p, 'Ship');
  const before = clone(ship.events);
  save.openSaveAsMechanic(ship, [1, 2], t.hooks);
  one(page.body, 'mx-save-none').fire('click');
  assert.ok(page.body.textContent.includes('stay just as they are'));
  one(page.body, 'mx-save').fire('click');
  await later(20);
  assert.deepEqual((await t.lib.list('mechanic')).map((i) => i.id), ['mine.pickup']);
  assert.equal(t.ran.length, 0);
  assert.deepEqual(ship.events, before);
  assert.equal(roles(page.body, 'mx-save').length, 0, 'the sheet closed');
});

await test('page: Save as mechanic -- a problem keeps the sheet open, nothing kept', async () => {
  const p = game();
  const t = hooksFor(p);
  save.openSaveAsMechanic(node(p, 'Ship'), [1, 2], t.hooks);
  typeInto(one(page.body, 'mx-save-name'), '   ');
  one(page.body, 'mx-save').fire('click');
  await later(20);
  const problem = one(page.body, 'mx-save-problem');
  assert.equal(problem.hidden, false);
  assert.equal(problem.textContent, '✋ Give it a name.');
  assert.deepEqual(await t.lib.list('mechanic'), []);
  assert.equal(t.ran.length, 0);
});

await test('page: 💬 the command editor -- phrases read as typed, a slot made a value, a test, on / off, saved as v1 then v2', async () => {
  const p = healed();
  const answers: SayAnswer[] = [];
  const t = hooksFor(p, {
    trySay: (sentence, def) => {
      const r: SayReading = { intents: [{ kind: 'logic', node: 'o-ship', event: { type: 'step' }, actions: [] }], missed: [], sure: 1, said: `${sentence}.`, used: [`mine/command/${def.id}/1`] };
      const a: SayAnswer = { kind: 'readings', readings: [r] };
      answers.push(a);
      return a;
    },
  });
  cmd.openCommandEditor({ ...clone(HEAL), id: 'mine.heal', source: 'mine' }, t.hooks);
  const s = page.body;
  controlsNamed(s);
  const phrase = one(s, 'cmd-phrase');
  assert.equal(phrase.value, 'heal over time {amount}');
  // typed: a grammar problem, then a slot that isn't a value
  typeInto(phrase, 'heal {who');
  assert.ok(s.textContent.includes('✋ a {slot} is {a name}'));
  typeInto(phrase, 'heal {who} by {amount}');
  assert.ok(s.textContent.includes('{who} isn’t one of its values'));
  // ＋ make {who} a value (a node)
  one(s, 'cmd-slot', (e) => e.getAttribute('data-key') === 'who').fire('click');
  one(s, 'cmd-slot-kind', (e) => e.getAttribute('data-kind') === 'node').fire('click');
  one(s, 'cmd-slot-add').fire('click');
  assert.ok(s.textContent.includes('✓ reads {who} {amount}'));
  assert.ok(s.textContent.includes('{who}: what it does doesn’t use it'), 'said, but its blocks don’t use it: ⚠️');
  // ＋ another way to say it
  one(s, 'cmd-add-phrase').fire('click');
  typeInto(roles(s, 'cmd-phrase')[1], 'cure {amount}');
  // test
  typeInto(one(s, 'cmd-test-text'), 'heal the rock by 5');
  one(s, 'cmd-test').fire('click');
  assert.equal(one(s, 'cmd-test-result').textContent, '✅ This command');
  assert.equal(answers.length, 1);
  // off
  const on = one(s, 'cmd-on');
  on.checked = false; on.fire('change');
  assert.ok(s.textContent.includes('OFF — kept'));
  // save: v1
  one(s, 'cmd-save').fire('click');
  await later(20);
  let kept = await t.lib.versions('mechanic', 'mine.heal');
  assert.deepEqual(kept.map((i) => i.version), [1]);
  const v1 = kept[0].data as MechanicDef;
  assert.deepEqual(v1.command, { phrases: ['heal {who} by {amount}', 'cure {amount}'], on: false });
  assert.equal(v1.params.at(-1)!.key, 'who');
  // saved again unchanged: nothing; changed: v2
  one(s, 'cmd-save').fire('click');
  await later(20);
  assert.equal((await t.lib.versions('mechanic', 'mine.heal')).length, 1);
  typeInto(roles(s, 'cmd-phrase')[1], 'cure [by] {amount}');
  one(s, 'cmd-save').fire('click');
  await later(20);
  kept = await t.lib.versions('mechanic', 'mine.heal');
  assert.deepEqual(kept.map((i) => i.version), [2, 1]);
  assert.ok(s.textContent.includes('· v2'));
});

await test('page: 💬 a slot renamed in its sheet -- its phrases follow; a name taken is said, the sheet kept open', async () => {
  const p = game();
  const t = hooksFor(p);
  cmd.openCommandEditor(CMD(), t.hooks);
  const s = page.body;
  one(s, 'cmd-slot', (e) => e.getAttribute('data-key') === 'amount').fire('click');
  typeInto(one(s, 'cmd-slot-key'), 'seconds');
  one(s, 'cmd-slot-done').fire('click');
  assert.ok(s.textContent.includes('✋ It has a value called seconds already.'));
  typeInto(one(s, 'cmd-slot-key'), 'gain');
  typeInto(one(s, 'cmd-slot-label'), 'Health gained');
  typeInto(one(s, 'cmd-slot-default'), '9', 'change');
  one(s, 'cmd-slot-done').fire('click');
  assert.equal(roles(s, 'cmd-slot-done').length, 0, 'the slot’s sheet closed');
  assert.equal(one(s, 'cmd-phrase').value, 'heal [by] {gain}');
  assert.ok(one(s, 'cmd-slot', (e) => e.getAttribute('data-key') === 'gain').textContent.includes('Health gained · 9'));
  assert.ok(s.textContent.includes('Add ‹Health gained› to ‹Variable› of me'), 'its blocks say it too');
});

await test('page: 💬 an editor command -- its changes typed as JSON, said in words, a broken one stops the save', async () => {
  const p = game();
  const t = hooksFor(p);
  const start: MechanicDef = { id: 'mine.coin', name: 'Coin', icon: '🪙', version: 1, what: '', source: 'mine', params: [{ key: 'name', label: 'Name', kind: 'text', default: 'Coin' }], makes: {}, command: { phrases: ['make a coin called {name}'] } };
  cmd.openCommandEditor(start, t.hooks);
  const s = page.body;
  assert.ok(s.textContent.includes('It makes no events'), 'game logic with no events: said');
  one(s, 'cmd-editor').fire('click');
  const box = one(s, 'cmd-ops');
  typeInto(box, '[{"op":"node.ensure","name":"{name}"');
  assert.ok(s.textContent.includes('✋ Its changes aren’t JSON'));
  one(s, 'cmd-save').fire('click');
  await later(20);
  assert.deepEqual(await t.lib.list('mechanic'), [], 'not kept while its changes can’t be read');
  typeInto(box, '[{"op":"node.ensure","name":"{name}"}]');
  assert.ok(s.textContent.includes('New node Coin'));
  one(s, 'cmd-save').fire('click');
  await later(20);
  const kept = await t.lib.list('mechanic');
  assert.deepEqual((kept[0].data as MechanicDef).command, { phrases: ['make a coin called {name}'], editor: true, ops: [{ op: 'node.ensure', name: '{name}' }] });
  assert.equal(p.objects.length, 3, 'the game wasn’t changed by trying it');
});

await test('page: 💬 where it’s used is read for it; a pack’s command is saved as your own', async () => {
  const p = healed();
  const t = hooksFor(p);
  await t.lib.put('mechanic', HEAL, 'pack:pf');
  cmd.openCommandEditor(HEAL, t.hooks);
  await later(20);
  assert.ok(page.body.textContent.includes('🎮 Space game (open now): Rock (linked, v1), Player (copied, v1)'));
  one(page.body, 'cmd-save').fire('click');
  await later(20);
  const mine = (await t.lib.list('mechanic')).filter((i) => i.source === 'mine');
  assert.deepEqual(mine.map((i) => [i.id, i.version]), [['mine.heal-over-time', 1]]);
  assert.equal((await t.lib.get('mechanic', 'pf.heal'))!.version, 1, 'the pack’s stays as it was');
  assert.equal((await t.lib.versions('mechanic', 'pf.heal')).length, 1);
});

if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🧩 mechanics UI: all ${passed} tests passed`);
process.exit(0);
