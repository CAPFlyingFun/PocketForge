// scripts/test-record.mts
// ------------------------------------------------------------
// 🎬 Tests for "Show me what you mean" (src/record), without a browser:
//   npx tsx scripts/test-record.mts
//
//  1. A RECORDING: the project as text without its assets; recording, comparing and drafting never change the project;
//     nothing recorded → no changes and nothing offered; another game opened meanwhile is said.
//  2. WHAT CHANGED, IN WORDS: every kind of change, each made with applyOps (src/ops) on a small game, said as a line
//     -- and a node renamed isn't seen again in every event that names it.
//  3. 🧩 A MECHANIC: the new events and blocks of one node, its behaviours and variables, its values found; put on
//     ANOTHER node with mechanic.use it makes the same events (and with other values, those); checkMechanic finds
//     nothing wrong (no warning either); when the save sheet would keep just that (fits); what it leaves out.
//  4. 💬 A COMMAND: the phrase guessed ("make {node} draggable", "give {node} {most} health", "add {amount} to
//     score"), said to be a guess, read by the phrase grammar, its slots its values; an editor command's changes, run
//     on another node, do it there.
//  5. 🧭 A WORKFLOW: checkWorkflow finds nothing wrong; ⚡ Build for me on the project AS IT WAS, every default taken,
//     passes checkOps and makes the same events, behaviours, variables and copies again; run again on the project as it
//     is, it changes nothing (repeat-safe); answered with another node, it's done there; its questions are capped; a
//     text's own {score} stays {score}; a mechanic put on goes with it.
//  6. ON A STAND-IN PAGE: the 🔴 bar (time, ■ Stop, ✕ Throw away, a minute at most), "🎬 What you showed me" and its
//     three offers handing their drafts to the hooks, "Nothing to make from that", and recordHooks() opening the
//     merged 🧩 Save as mechanic sheet and 💬 command editor.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { register } from 'node:module';

// (node can't load .css: a screen's stylesheet is made an empty module here)
register('data:text/javascript,' + encodeURIComponent("export async function load(url, ctx, next) { if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true }; return next(url, ctx); }"));

// ============================================================
// A stand-in page: just what ui.ts and the screens touch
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
  click() { this.fire('click'); }
  getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 40, width: 100, height: 40 }; }
  /** Every element under it (and it). */
  all(): FakeEl[] { return [this, ...this.children.flatMap((c) => (c instanceof FakeEl ? c.all() : []))]; }
  fire(t: string, extra: Record<string, unknown> = {}) { for (const fn of this.listeners[t] ?? []) fn({ target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...extra }); }
}
const page = { body: new FakeEl('body'), createElement: (t: string) => new FakeEl(t), createTextNode: (t: string) => new FakeText(t) };
const gl = globalThis as Record<string, unknown>;
gl.document = page;
gl.Node = FakeNode;
gl.HTMLElement = FakeEl;
gl.window = { innerWidth: 430, innerHeight: 932, devicePixelRatio: 2, addEventListener: () => {} };
gl.requestAnimationFrame = (f: (t: number) => void) => { f(0); return 1; };
const kept = new Map<string, string>();
gl.localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, String(v)); }, removeItem: (k: string) => { kept.delete(k); } };

// ============================================================
// The modules (after the stand-in page is up)
// ============================================================
import type { EventDef, ObjectDef, Project } from '../src/types.ts';
import type { MechanicDef } from '../src/mechanics/types.ts';
import type { Op, OpsResult } from '../src/ops/types.ts';
import type { WorkflowDef } from '../src/workflows/types.ts';
import type { MechanicsUiHooks } from '../src/editor/mechanicsUi/hooks.ts';
const { applyOps, checkOps, findNode, OP_KINDS } = await import('../src/ops/index.ts');
const { MECHANICS, checkMechanic, fillParams, defaultsOf } = await import('../src/mechanics/index.ts');
const { checkWorkflow, startRun, asking, answer, remainingOps } = await import('../src/workflows/index.ts');
const { parsePhrase, phraseSlots } = await import('../src/words/grammar.ts');
const { canon } = await import('../src/mechanics/values.ts');
const { memoryLibrary, whereUsed } = await import('../src/library/index.ts');
const R = await import('../src/record/index.ts');
const UI = await import('../src/record/recordBar.ts');

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 9).join('\n   ') ?? err}`); }
  page.body.replaceChildren();
}

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const counter = (from = 0) => { let n = from; return () => `id${n++}`; };
function ok(r: OpsResult): asserts r is Extract<OpsResult, { ok: true }> { assert.ok(r.ok, r.ok ? '' : `refused at ${r.at}: ${r.problem}`); }
const node = (p: Project, name: string) => findNode(p, { name })!;
const strip = (e: EventDef) => { const { from: _f, group: _g, ...rest } = e; return rest; };
const later = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const json = (p: Project) => JSON.stringify(p);

/** A small game: a Ship (an Every frame that moves it; hp 3; it wanders), a Rock, a Player; a Ship in the room; a sound. */
function game(): Project {
  return {
    format: 'pocketforge', version: 1, name: 'Record test', assets: [{ id: 'a1', name: 'pop', mime: 'audio/wav', dataUrl: 'data:audio/wav;base64,AAAA' }],
    settings: { width: 800, height: 600, background: '#000000', showScore: true },
    objects: [
      { id: 'o-ship', name: 'Ship', sprite: { shape: 'emoji', emoji: '🚀', color: '#ffffff', w: 40, h: 40 }, vars: [{ name: 'hp', value: 3 }], behaviours: [{ id: 'wander', settings: {} }],
        events: [{ type: 'step', actions: [{ block: 'moveBy', args: { dx: 1, dy: 0 } }] }] },
      { id: 'o-rock', name: 'Rock', sprite: { shape: 'circle', color: '#888888', w: 50, h: 50 }, events: [] },
      { id: 'o-player', name: 'Player', sprite: { shape: 'emoji', emoji: '🙂', color: '#ffffff', w: 40, h: 40 }, events: [] },
    ],
    rooms: [{ id: 'r1', name: 'Room 1', scene: [{ id: 'c1', objectId: 'o-ship', name: 'Ship1', x: 80, y: 80 }] }],
    globals: [{ name: 'level', value: 1 }],
  } as unknown as Project;
}

/** Record `ops` done to a game (applyOps, as the editor does them): the recording, the game as it was and as it is. */
function recorded(ops: Op[], start: Project = game()) {
  const before = clone(start);
  const p = start;
  const rec = R.startRecording(p, 1_700_000_000_000);
  ok(applyOps(p, ops, { newId: counter(100) }));
  return { rec, p, before };
}

/** 🪙 A coin that's picked up by the Player: a new node, its event, three blocks, two copies placed. */
const COIN_OPS: Op[] = [
  { op: 'node.ensure', name: 'Coin', look: { emoji: '🪙', w: 30, h: 30 } },
  { op: 'block.add', node: { name: 'Coin' }, event: { type: 'collision', param: 'Player' }, block: 'addScore', args: { amount: 10 } },
  { op: 'block.add', node: { name: 'Coin' }, event: { type: 'collision', param: 'Player' }, block: 'playSound', args: { sound: 'pop' } },
  { op: 'block.add', node: { name: 'Coin' }, event: { type: 'collision', param: 'Player' }, block: 'destroySelf', args: {} },
  { op: 'copy.ensure', node: { name: 'Coin' }, count: 2, at: [[300, 200], [400, 200]] },
];

/** 💚 Heal over time (a pack's mechanic), for a recording that puts one on. */
const HEAL: MechanicDef = {
  id: 'pf.heal', name: 'Heal over time', icon: '💚', version: 1, what: 'Gains health every few seconds.', source: 'pack:pf',
  params: [
    { key: 'amount', label: 'Amount', kind: 'number', default: 5 },
    { key: 'seconds', label: 'Every (seconds)', kind: 'number', default: 2 },
  ],
  makes: { events: [{ type: 'timer', param: '{seconds}', actions: [{ block: 'addVar', args: { name: 'hp', of: '', amount: '{amount}' } }] }] },
};

// ============================================================
// 1. A RECORDING
// ============================================================
await test('a recording is the project as text, without its pictures, sounds and models', () => {
  const p = game();
  const rec = R.startRecording(p, 42);
  assert.equal(rec.startedAt, 42);
  assert.ok(!rec.text.includes('data:audio'), 'no asset data in it');
  assert.deepEqual(rec.assets, [{ id: 'a1', name: 'pop', mime: 'audio/wav' }]);
  const was = R.recordedProject(rec);
  assert.deepEqual(was.objects, p.objects);
  assert.deepEqual(was.assets, []);
  assert.notEqual(R.recordedProject(rec), was, 'a new copy each time');
});
await test('nothing recorded: no changes, and nothing is offered', () => {
  const p = game();
  const rec = R.startRecording(p);
  assert.deepEqual(R.whatChanged(rec, p), []);
  assert.equal(R.draftMechanic(rec, p), null);
  assert.equal(R.draftCommand(rec, p), null);
  assert.equal(R.draftWorkflow(rec, p), null);
  const s = R.whatYouShowed(rec, p);
  assert.equal(s.nothing, 'Nothing changed while it recorded.');
  assert.deepEqual(UI.offerViews(s), []);
});
await test('recording, comparing and drafting never change the project', () => {
  const p = game();
  const before = json(p);
  const rec = R.startRecording(p);
  assert.equal(json(p), before);
  ok(applyOps(p, [...COIN_OPS, { op: 'behaviour.ensure', node: { name: 'Rock' }, id: 'draggable' }, { op: 'node.rename', node: { name: 'Ship' }, to: 'Boat' }], { newId: counter() }));
  const after = json(p);
  R.whatChanged(rec, p); R.draftMechanic(rec, p); R.draftCommand(rec, p); R.workflowDraft(rec, p); R.whatYouShowed(rec, p);
  assert.equal(json(p), after, 'the project as it is: untouched');
  assert.equal(p.assets[0].dataUrl, 'data:audio/wav;base64,AAAA', 'its assets kept');
});
await test('another game opened while it recorded: said, nothing compared', () => {
  const p = { ...game(), libraryId: 'g1' } as Project;
  const rec = R.startRecording(p);
  const other = { ...game(), libraryId: 'g2', objects: [] } as Project;
  const ch = R.whatChanged(rec, other);
  assert.equal(ch.length, 1);
  assert.equal(ch[0].kind, 'other');
  assert.match(ch[0].text, /Another game/);
  assert.match(R.whatYouShowed(rec, other).nothing ?? '', /Another game/);
});

// ============================================================
// 2. WHAT CHANGED, IN WORDS
// ============================================================
const WORDS: { name: string; ops: Op[]; kinds: string[]; says: RegExp[] }[] = [
  { name: 'a node made', ops: [{ op: 'node.ensure', name: 'Coin', look: { emoji: '🪙' } }], kinds: ['node.made'], says: [/^New node Coin \(🪙\)$/] },
  { name: 'a node renamed (and nothing that names it said again)', ops: [{ op: 'block.add', node: { name: 'Ship' }, event: { type: 'collision', param: 'Rock' }, block: 'addScore', args: { amount: 1 } }], kinds: [], says: [] },
  { name: 'a node deleted, with its copies', ops: [{ op: 'node.delete', node: { name: 'Ship' } }], kinds: ['node.removed'], says: [/^Ship deleted \(and its 1 copy in the rooms\)$/] },
  { name: 'a look', ops: [{ op: 'node.look', node: { name: 'Rock' }, look: { color: '#ff0000', w: 80 } }], kinds: ['node.look'], says: [/^Rock looks: colour #ff0000, 80 wide$/] },
  { name: 'a switch', ops: [{ op: 'node.flag', node: { name: 'Ship' }, flag: 'playable', value: true }], kinds: ['node.flag'], says: [/^Ship: playable$/] },
  { name: 'a layer', ops: [{ op: 'node.layer', node: { name: 'Rock' }, layer: 3 }], kinds: ['node.flag'], says: [/^Rock on layer 3$/] },
  { name: 'an event added, empty', ops: [{ op: 'event.ensure', node: { name: 'Rock' }, event: { type: 'tapSelf' } }], kinds: ['event.added'], says: [/^Rock: new event 🎯 When this is tapped \(no blocks yet\)$/] },
  { name: 'an event added, with blocks', ops: [{ op: 'block.add', node: { name: 'Rock' }, event: { type: 'collision', param: 'Ship' }, block: 'addScore', args: { amount: 5 } }], kinds: ['event.added'], says: [/^Rock: new event 💥 When touching Ship → Add 5 to score$/] },
  { name: 'a block added to an event there', ops: [{ op: 'block.add', node: { name: 'Ship' }, event: { type: 'step' }, block: 'addScore', args: { amount: 2 } }], kinds: ['block.added'], says: [/^Ship · 🔁 Every frame → Add 2 to score$/] },
  { name: 'a block’s boxes changed', ops: [{ op: 'block.set', node: { name: 'Ship' }, event: { type: 'step' }, at: 0, args: { dx: 5 } }], kinds: ['block.changed'], says: [/^Ship · 🔁 Every frame · block 1: Move by\s+x5\s+y0 \(was Move by\s+x1\s+y0\)$/] },
  { name: 'a block deleted', ops: [{ op: 'block.delete', node: { name: 'Ship' }, event: { type: 'step' }, at: 0 }], kinds: ['block.removed'], says: [/^Ship · 🔁 Every frame: Move by\s+x1\s+y0 deleted$/] },
  { name: 'an event deleted', ops: [{ op: 'event.delete', node: { name: 'Ship' }, event: { type: 'step' } }], kinds: ['event.removed'], says: [/^Ship: event 🔁 Every frame deleted \(and its 1 block\)$/] },
  { name: 'an event switched off', ops: [{ op: 'event.off', node: { name: 'Ship' }, event: { type: 'step' }, off: true }], kinds: ['event.changed'], says: [/^Ship: 🔁 Every frame — switched off$/] },
  { name: 'a behaviour put on', ops: [{ op: 'behaviour.ensure', node: { name: 'Rock' }, id: 'draggable', settings: { lift: false } }], kinds: ['behaviour.on'], says: [/^Rock: new behaviour Draggable \(Lifted while held: off\)$/] },
  { name: 'a behaviour’s settings', ops: [{ op: 'behaviour.ensure', node: { name: 'Ship' }, id: 'wander', settings: { speed: 3 } }], kinds: ['behaviour.set'], says: [/^Ship · Wander: Speed: 3 \(was 1\.5\)$/] },
  { name: 'a behaviour taken off', ops: [{ op: 'behaviour.remove', node: { name: 'Ship' }, id: 'wander' }], kinds: ['behaviour.off'], says: [/^Ship: behaviour Wander taken off$/] },
  { name: 'a variable changed', ops: [{ op: 'var.set', node: { name: 'Ship' }, name: 'hp', value: 5 }], kinds: ['var.changed'], says: [/^Ship’s hp starts at 5 \(was 3\)$/] },
  { name: 'a variable made', ops: [{ op: 'var.set', node: { name: 'Ship' }, name: 'speed', value: 4 }], kinds: ['var.made'], says: [/^New variable: Ship’s speed, starting at 4$/] },
  { name: 'a variable deleted', ops: [{ op: 'var.delete', node: { name: 'Ship' }, name: 'hp' }], kinds: ['var.removed'], says: [/^Variable Ship’s hp deleted$/] },
  { name: 'a game variable made', ops: [{ op: 'var.set', name: 'coins', value: 0, saved: true }], kinds: ['var.made'], says: [/^New variable: 🌐 the game’s coins, starting at 0, 💾 saved$/] },
  { name: 'a copy placed', ops: [{ op: 'copy.place', node: { name: 'Rock' }, x: 300, y: 200 }], kinds: ['copy.placed'], says: [/^A copy of Rock placed in Room 1 at 300, 200$/] },
  { name: 'copies placed', ops: [{ op: 'copy.ensure', node: { name: 'Rock' }, count: 3 }], kinds: ['copy.placed'], says: [/^3 copies of Rock placed in Room 1$/] },
  { name: 'a copy moved', ops: [{ op: 'copy.move', copy: 'Ship1', x: 300, y: 300 }], kinds: ['copy.moved'], says: [/^Ship1 moved to 300, 300$/] },
  { name: 'a copy taken out', ops: [{ op: 'copy.delete', copy: 'c1' }], kinds: ['copy.removed'], says: [/^Ship1 taken out of Room 1$/] },
  { name: 'a room made', ops: [{ op: 'room.ensure', name: 'Level 2' }], kinds: ['room.made'], says: [/^New room Level 2$/] },
  { name: 'the game’s rules', ops: [{ op: 'rules.set', rules: { win: [{ kind: 'score', value: 10 }], lose: [] } }], kinds: ['rules'], says: [/^🌐 the game’s win & lose rules: 1 way to win, 0 ways to lose$/] },
  { name: 'a room’s own rules', ops: [{ op: 'rules.set', room: { name: 'Room 1' }, rules: { win: [], lose: [{ kind: 'time', value: 30 }] } }], kinds: ['rules'], says: [/^🚪 Room 1’s own win & lose rules: 0 ways to win, 1 way to lose$/] },
  { name: 'a setting', ops: [{ op: 'setting.set', key: 'lives', value: 3 }], kinds: ['setting'], says: [/^Game setting lives: 3 \(was \(none\)\)$/] },
  { name: 'something it doesn’t read: said as changed', ops: [{ op: 'table.set', name: 'Loot', rows: [{ value: 'Coin', weight: 1 }] }], kinds: ['other'], says: [/^Random tables changed$/] },
  { name: 'a folder', ops: [{ op: 'folder.move', kind: 'objects', item: 'o-rock', folder: 'Hazards' }], kinds: ['other'], says: [/^Folders changed$/] },
];
for (const c of WORDS) {
  await test(`in words: ${c.name}`, () => {
    // (the rename case: an event that names the Rock is there first, then the Rock is renamed)
    const start = game();
    if (/renamed/.test(c.name)) ok(applyOps(start, c.ops));
    const { rec, p } = recorded(/renamed/.test(c.name) ? [{ op: 'node.rename', node: { name: 'Rock' }, to: 'Stone' }] : c.ops, start);
    const ch = R.whatChanged(rec, p);
    if (/renamed/.test(c.name)) {
      assert.deepEqual(ch.map((x) => x.kind), ['node.renamed']);
      assert.equal(ch[0].text, 'Rock renamed Stone');
      assert.equal(node(p, 'Ship').events[1].param, 'Stone', 'the rename reached the event that names it…');
      return;
    }
    assert.deepEqual(ch.map((x) => x.kind), c.kinds, ch.map((x) => x.text).join(' | '));
    c.says.forEach((re, i) => assert.match(ch[i].text, re));
    for (const x of ch) assert.ok(x.icon && x.text.length > 3, 'said with an icon');
  });
}
await test('in words: an event’s setting changed (its blocks kept) is one change, not one gone and one new', () => {
  const start = game();
  ok(applyOps(start, [{ op: 'block.add', node: { name: 'Rock' }, event: { type: 'collision', param: 'Ship' }, block: 'addScore', args: { amount: 5 } }]));
  const rec = R.startRecording(start);
  start.objects[1].events[0].param = 'Player'; // (the event's setting box, as the editor changes it)
  const ch = R.whatChanged(rec, start);
  assert.deepEqual(ch.map((x) => x.kind), ['event.changed']);
  assert.match(ch[0].text, /^Rock: 💥 When touching Player — was 💥 When touching Ship$/);
});
await test('in words: a mechanic put on is ONE change (its events aren’t listed again)', () => {
  const { rec, p } = recorded([{ op: 'mechanic.use', node: { name: 'Player' }, mechanic: HEAL }]);
  const ch = R.whatChanged(rec, p);
  assert.ok(ch.some((x) => x.kind === 'mechanic' && /^Player: mechanic Heal over time put on \(copied\)$/.test(x.text)), ch.map((x) => x.text).join(' | '));
  assert.ok(!ch.some((x) => x.kind === 'event.added'), 'its events: not listed');
});
await test('in words: a sound added is said (the assets aren’t in the text, their names are)', () => {
  const p = game();
  const rec = R.startRecording(p);
  p.assets.push({ id: 'a2', name: 'zap', mime: 'audio/wav', dataUrl: 'data:audio/wav;base64,' });
  assert.deepEqual(R.whatChanged(rec, p).map((x) => x.text), ['New sound zap']);
});
await test('in words: many changes are listed up to LINES_MAX, then "…and N more"', () => {
  const ops: Op[] = Array.from({ length: R.LINES_MAX + 5 }, (_, i) => ({ op: 'node.ensure', name: `N${i}` } as Op));
  const { rec, p } = recorded(ops);
  const { lines, more } = R.changeLines(R.whatChanged(rec, p));
  assert.equal(lines.length, R.LINES_MAX);
  assert.equal(more, 5);
});

// ============================================================
// 3. 🧩 A MECHANIC
// ============================================================
/** Put a mechanic on a node of a copy of `p` (copied): that node's events, without their tags and group. */
function putOn(p: Project, target: string, def: MechanicDef, params: Record<string, string | number | boolean> = {}) {
  const q = clone(p);
  ok(applyOps(q, [{ op: 'mechanic.use', node: { name: target }, mechanic: def, params }], { newId: counter(500) }));
  return { q, events: node(q, target).events.filter((e) => e.from).map(strip) };
}
const noProblems = (def: MechanicDef) => assert.deepEqual(checkMechanic(def, { opKinds: OP_KINDS }), []);

await test('🧩 a coin picked up: its event as one mechanic, its values found, and the save sheet fits', () => {
  const { rec, p } = recorded(COIN_OPS);
  const d = R.draftMechanic(rec, p)!;
  assert.ok(d);
  noProblems(d.def);
  assert.equal(d.node.name, 'Coin');
  assert.deepEqual(d.def.params.map((q) => [q.key, q.kind, q.default]), [['target', 'node', 'Player'], ['amount', 'number', 10], ['sound', 'sound', 'pop']]);
  assert.equal(d.def.makes.events?.length, 1);
  assert.equal(d.def.makes.events![0].param, '{target}');
  assert.match(d.def.id, /^mine\.[a-z0-9-]+$/);
  assert.equal(d.def.source, 'mine');
  assert.equal(d.def.version, 1);
  assert.deepEqual(d.sheet, { node: node(p, 'Coin').id, at: [0] });
  assert.equal(d.fits, true, 'a whole new event: the save sheet keeps just this');
  assert.ok(d.found.some((f) => f.key === 'volume' && !f.suggested), 'every value found is listed, the unticked ones too');
  assert.ok(d.notes.some((n) => /Copies placed/.test(n)) && d.notes.some((n) => /Making a node/.test(n)), d.notes.join(' | '));
});
await test('🧩 put on ANOTHER node with mechanic.use, it makes the same events (and other values, theirs)', () => {
  const { rec, p } = recorded(COIN_OPS);
  const d = R.draftMechanic(rec, p)!;
  const shown = node(p, 'Coin').events.map(strip);
  assert.deepEqual(putOn(p, 'Rock', d.def).events, shown);
  const other = putOn(p, 'Rock', d.def, { amount: 25, target: 'Ship' }).events;
  assert.equal(other[0].param, 'Ship');
  assert.equal(other[0].actions[0].args.amount, 25);
  // (and filled by hand -- mechanics/fill.ts -- with its defaults, the same again)
  assert.deepEqual(fillParams(d.def.makes.events, defaultsOf(d.def)), shown);
});
await test('🧩 blocks added to an event that was there: only those blocks, in an event of its kind; the sheet doesn’t fit', () => {
  const { rec, p } = recorded([
    { op: 'block.add', node: { name: 'Ship' }, event: { type: 'step' }, block: 'addScore', args: { amount: 2 } },
    { op: 'block.add', node: { name: 'Ship' }, event: { type: 'step' }, block: 'turnBy', args: { deg: 5 } },
  ]);
  const d = R.draftMechanic(rec, p)!;
  noProblems(d.def);
  assert.deepEqual(d.def.makes.events!.map((e) => [e.type, e.actions.map((a) => a.block)]), [['step', ['addScore', 'turnBy']]]);
  assert.equal(d.fits, false);
  assert.deepEqual(d.sheet, { node: 'o-ship', at: [0] });
  assert.deepEqual(putOn(p, 'Player', d.def).events, [{ type: 'step', actions: [{ block: 'addScore', args: { amount: 2 } }, { block: 'turnBy', args: { deg: 5 } }] }]);
});
await test('🧩 a behaviour alone: a mechanic of it (no events, no sheet)', () => {
  const { rec, p } = recorded([{ op: 'behaviour.ensure', node: { name: 'Rock' }, id: 'draggable' }]);
  const d = R.draftMechanic(rec, p)!;
  noProblems(d.def);
  assert.deepEqual(d.def.makes.behaviours, [{ id: 'draggable', settings: {} }]);
  assert.equal(d.def.makes.events, undefined);
  assert.equal(d.sheet, null);
  assert.equal(d.fits, false);
  assert.equal(d.def.icon, '✋');
  const { q } = putOn(p, 'Player', d.def);
  assert.deepEqual(node(q, 'Player').behaviours?.map((b) => b.id), ['draggable']);
});
await test('🧩 a behaviour’s settings are values too: health, Most hit points 10 → {most}; put on with 7, 7', () => {
  const { rec, p } = recorded([{ op: 'behaviour.ensure', node: { name: 'Player' }, id: 'health', settings: { most: 10 } }]);
  const d = R.draftMechanic(rec, p)!;
  noProblems(d.def);
  assert.deepEqual(d.def.params.map((q) => [q.key, q.kind, q.default, q.min]), [['most', 'number', 10, 1]]);
  assert.deepEqual(d.def.makes.behaviours, [{ id: 'health', settings: { most: '{most}' } }]);
  const { q } = putOn(p, 'Rock', d.def, { most: 7 });
  assert.equal(node(q, 'Rock').behaviours?.find((b) => b.id === 'health')?.settings.most, 7);
});
await test('🧩 a variable made, and an event using it: the variable goes with it (made on a node that hasn’t it)', () => {
  const { rec, p } = recorded([
    { op: 'var.set', node: { name: 'Ship' }, name: 'coins', value: 0 },
    { op: 'block.add', node: { name: 'Ship' }, event: { type: 'collision', param: 'Rock' }, block: 'addVar', args: { name: 'coins', of: '', amount: 1 } },
  ]);
  const d = R.draftMechanic(rec, p)!;
  noProblems(d.def);
  const v = d.def.makes.vars ?? [];
  assert.equal(v.length, 1);
  const { q } = putOn(p, 'Player', d.def);
  assert.deepEqual(node(q, 'Player').vars, [{ name: 'coins', value: 0 }]);
});
await test('🧩 two nodes changed: the one with the most done to it; the other said to be left out', () => {
  const { rec, p } = recorded([
    { op: 'block.add', node: { name: 'Rock' }, event: { type: 'tapSelf' }, block: 'addScore', args: { amount: 1 } },
    { op: 'block.add', node: { name: 'Player' }, event: { type: 'tapSelf' }, block: 'addScore', args: { amount: 3 } },
    { op: 'block.add', node: { name: 'Player' }, event: { type: 'tapSelf' }, block: 'destroySelf', args: {} },
  ]);
  const d = R.draftMechanic(rec, p)!;
  assert.equal(d.node.name, 'Player');
  assert.ok(d.notes.some((n) => /What you did to Rock isn’t in it/.test(n)), d.notes.join(' | '));
});
await test('🧩 drafted again with no values chosen: the events exactly as recorded', () => {
  const { rec, p } = recorded(COIN_OPS);
  const d = R.draftMechanic(rec, p, MECHANICS, { chosen: [], name: 'Coin pickup', icon: '🪙' })!;
  assert.deepEqual(d.def.params, []);
  assert.equal(d.def.name, 'Coin pickup');
  assert.equal(d.def.icon, '🪙');
  assert.deepEqual(d.def.makes.events, node(p, 'Coin').events.map(strip));
  noProblems(d.def);
});
await test('🧩 nothing a mechanic makes: copies only moved, things only deleted → none', () => {
  for (const ops of [[{ op: 'copy.move', copy: 'Ship1', x: 10, y: 10 }], [{ op: 'node.delete', node: { name: 'Rock' } }], [{ op: 'setting.set', key: 'lives', value: 3 }]] as Op[][]) {
    const { rec, p } = recorded(ops);
    assert.equal(R.draftMechanic(rec, p), null, JSON.stringify(ops));
    assert.equal(R.draftCommand(rec, p), null);
  }
});
await test('🧩 a text’s own {score} stays as it is (a text box’s braces are the game’s)', () => {
  const { rec, p } = recorded([{ op: 'block.add', node: { name: 'Rock' }, event: { type: 'tapSelf' }, block: 'say', args: { text: 'Score {score}' } }]);
  const d = R.draftMechanic(rec, p, MECHANICS, { chosen: [] })!;
  noProblems(d.def);
  assert.equal(d.def.makes.events![0].actions[0].args.text, 'Score {score}');
});

// ============================================================
// 4. 💬 A COMMAND
// ============================================================
/** A command's phrase, read by the grammar: its slots, each one of its values. */
function phraseOk(def: MechanicDef, phrase: string) {
  const r = parsePhrase(phrase);
  assert.ok(r.ok, r.ok ? '' : r.problem);
  if (r.ok) for (const s of phraseSlots(r.seq)) assert.ok(def.params.some((q) => q.key === s), `{${s}} is one of its values`);
  assert.ok(phrase.length <= R.PHRASE_MAX);
}
await test('💬 a behaviour put on: an editor command, “make {node} draggable” -- said to be a guess -- that does it to the node named', () => {
  const { rec, p } = recorded([{ op: 'behaviour.ensure', node: { name: 'Rock' }, id: 'draggable' }]);
  const c = R.draftCommand(rec, p)!;
  assert.equal(c.phrase, 'make {node} draggable');
  assert.equal(c.guessed, true);
  assert.equal(c.editor, true);
  assert.match(c.notes[0], /is a guess from what you did/);
  assert.deepEqual(c.def.command?.phrases, ['make {node} draggable']);
  assert.equal(c.def.params[0].key, 'node');
  assert.equal(c.def.params[0].default, 'Rock');
  noProblems(c.def);
  phraseOk(c.def, c.phrase);
  const q = clone(p);
  ok(applyOps(q, fillParams(c.def.command!.ops!, { ...defaultsOf(c.def), node: 'Player' })));
  assert.deepEqual(node(q, 'Player').behaviours?.map((b) => b.id), ['draggable']);
});
await test('💬 health with its most: “give {node} {most} health”', () => {
  const { rec, p } = recorded([{ op: 'behaviour.ensure', node: { name: 'Player' }, id: 'health', settings: { most: 10 } }]);
  const c = R.draftCommand(rec, p)!;
  assert.equal(c.phrase, 'give {node} {most} health');
  noProblems(c.def);
  phraseOk(c.def, c.phrase);
  const q = clone(p);
  ok(applyOps(q, fillParams(c.def.command!.ops!, { ...defaultsOf(c.def), node: 'Rock', most: 25 })));
  assert.equal(node(q, 'Rock').behaviours?.find((b) => b.id === 'health')?.settings.most, 25);
});
await test('💬 one event of blocks: GAME LOGIC, its first block’s words (“add {amount} to score”), its blocks put where it’s said', () => {
  const { rec, p } = recorded([{ op: 'block.add', node: { name: 'Rock' }, event: { type: 'tapSelf' }, block: 'addScore', args: { amount: 10 } }]);
  const c = R.draftCommand(rec, p)!;
  assert.equal(c.phrase, 'add {amount} to score');
  assert.equal(c.editor, false);
  assert.equal(c.def.command?.editor, undefined);
  assert.equal(c.def.command?.ops, undefined);
  assert.equal(c.def.makes.events![0].actions[0].args.amount, '{amount}');
  noProblems(c.def);
  phraseOk(c.def, c.phrase);
  assert.ok(c.notes.some((n) => /go where you are/.test(n)));
});
await test('💬 a variable alone: “set {node} speed to {speed}”', () => {
  const { rec, p } = recorded([{ op: 'var.set', node: { name: 'Ship' }, name: 'speed', value: 4 }]);
  const c = R.draftCommand(rec, p)!;
  assert.equal(c.phrase, 'set {node} speed to {speed}');
  noProblems(c.def);
  const q = clone(p);
  ok(applyOps(q, fillParams(c.def.command!.ops!, { node: 'Rock', speed: 9 })));
  assert.deepEqual(node(q, 'Rock').vars, [{ name: 'speed', value: 9 }]);
});
await test('💬 two events: an editor command (“give {node} …”) that makes both on the node named', () => {
  const { rec, p } = recorded([
    { op: 'block.add', node: { name: 'Rock' }, event: { type: 'tapSelf' }, block: 'addScore', args: { amount: 1 } },
    { op: 'block.add', node: { name: 'Rock' }, event: { type: 'create' }, block: 'turnBy', args: { deg: 45 } },
  ]);
  const c = R.draftCommand(rec, p)!;
  assert.equal(c.editor, true);
  assert.match(c.phrase, /^give \{node\} /);
  noProblems(c.def);
  phraseOk(c.def, c.phrase);
  const q = clone(p);
  ok(applyOps(q, fillParams(c.def.command!.ops!, { ...defaultsOf(c.def), node: 'Player' })));
  assert.deepEqual(node(q, 'Player').events.map(strip), node(p, 'Rock').events.map(strip));
  // (said twice, it makes them once)
  ok(applyOps(q, fillParams(c.def.command!.ops!, { ...defaultsOf(c.def), node: 'Player' })));
  assert.deepEqual(node(q, 'Player').events.map(strip), node(p, 'Rock').events.map(strip));
});
await test('💬 a coin: its phrase reads, its slots are its values, and it’s an editor command (a node made goes with it)', () => {
  const { rec, p } = recorded(COIN_OPS);
  const c = R.draftCommand(rec, p)!;
  noProblems(c.def);
  phraseOk(c.def, c.phrase);
});

// ============================================================
// 5. 🧭 A WORKFLOW
// ============================================================
/** ⚡ Build for me on a copy of `start`: every default taken (none asked), checked, applied. */
function buildFor(def: WorkflowDef, start: Project, answers?: Record<string, unknown>) {
  const q = clone(start);
  const run = startRun(def, 'for', q, answers);
  assert.equal(asking(run, def, q), null, 'every question has a default that fits');
  const { ops } = remainingOps(run, def, q);
  const tried = checkOps(q, ops);
  assert.ok(tried.ok, tried.ok ? '' : `refused at ${tried.at} (${JSON.stringify(ops[tried.at])}): ${tried.problem}`);
  ok(applyOps(q, ops, { newId: counter(900) }));
  return q;
}
/** A node, as a workflow should make it again: its events (no group), behaviours, variables, and its copies' count. */
function nodeState(p: Project, name: string) {
  const o = node(p, name);
  if (!o) return null;
  const copies = (p.rooms ?? []).reduce((t, r) => t + r.scene.filter((i) => i.objectId === o.id).length, 0);
  return canon({ events: o.events.map(strip), behaviours: o.behaviours ?? [], vars: o.vars ?? [], copies, look: o.sprite.emoji });
}
const RECORDINGS: { name: string; ops: Op[]; nodes: string[]; then?: (again: Project, p: Project) => void }[] = [
  { name: 'a coin made, picked up, placed', ops: COIN_OPS, nodes: ['Coin'] },
  { name: 'health and a variable on the Player', ops: [{ op: 'behaviour.ensure', node: { name: 'Player' }, id: 'health', settings: { most: 10, bar: 'always' } }, { op: 'var.set', node: { name: 'Player' }, name: 'speed', value: 4 }], nodes: ['Player'] },
  { name: 'blocks added to, and changed in, an event that was there', ops: [{ op: 'block.add', node: { name: 'Ship' }, event: { type: 'step' }, block: 'addScore', args: { amount: 2 }, at: 0 }, { op: 'block.set', node: { name: 'Ship' }, event: { type: 'step' }, at: 1, args: { dx: 4 } }], nodes: ['Ship'] },
  { name: 'a behaviour set, one taken off, a switch', ops: [{ op: 'behaviour.ensure', node: { name: 'Rock' }, id: 'draggable', settings: { axis: 'x' } }, { op: 'behaviour.remove', node: { name: 'Ship' }, id: 'wander' }, { op: 'node.flag', node: { name: 'Rock' }, flag: 'playable', value: true }], nodes: ['Rock', 'Ship'],
    then: (again) => assert.equal(node(again, 'Rock').playable, true) },
  { name: 'the game’s own: a variable, a setting, rules, a room', ops: [{ op: 'var.set', name: 'coins', value: 5 }, { op: 'setting.set', key: 'lives', value: 3 }, { op: 'rules.set', rules: { win: [{ kind: 'score', value: 50 }], lose: [] } }, { op: 'room.ensure', name: 'Level 2' }], nodes: [],
    then: (again, p) => { assert.deepEqual(again.globals, p.globals); assert.equal(again.settings.lives, 3); assert.deepEqual(again.rules, p.rules); assert.deepEqual(again.rooms?.map((x) => x.name), p.rooms?.map((x) => x.name)); } },
  { name: 'a mechanic put on', ops: [{ op: 'mechanic.use', node: { name: 'Player' }, mechanic: HEAL, params: { amount: 3 } }], nodes: ['Player'],
    then: (again) => assert.deepEqual(node(again, 'Player').mechanics?.map((u) => [u.mechanic, u.params]), [['pf.heal', { amount: 3 }]]) },
  { name: 'a text with the game’s own {score}', ops: [{ op: 'block.add', node: { name: 'Rock' }, event: { type: 'tapSelf' }, block: 'say', args: { text: 'Score {score}' } }], nodes: ['Rock'] },
  { name: 'an event switched off and a look', ops: [{ op: 'event.off', node: { name: 'Ship' }, event: { type: 'step' }, off: true }, { op: 'node.look', node: { name: 'Player' }, look: { emoji: '😎' } }], nodes: ['Ship', 'Player'],
    then: (again) => { assert.equal(node(again, 'Player').sprite.emoji, '😎'); assert.equal(node(again, 'Ship').events[0].off, true); } },
];
for (const r of RECORDINGS) {
  await test(`🧭 ${r.name}: checkWorkflow finds nothing wrong; built for me on the game as it was, it makes it again`, () => {
    const { rec, p, before } = recorded(clone(r.ops));
    const w = R.workflowDraft(rec, p)!;
    assert.ok(w, 'a workflow');
    assert.deepEqual(checkWorkflow(w.def), []);
    assert.ok(w.def.steps.length <= R.QUESTIONS_MAX);
    const again = buildFor(w.def, before);
    for (const n of r.nodes) assert.equal(nodeState(again, n), nodeState(p, n), `${n} made again`);
    r.then?.(again, p);
  });
  await test(`🧭 ${r.name}: run again on the game as it is, it changes nothing (repeat-safe)`, () => {
    const { rec, p } = recorded(clone(r.ops));
    const w = R.workflowDraft(rec, p)!;
    const again = buildFor(w.def, p);
    for (const o of p.objects) assert.equal(nodeState(again, o.name), nodeState(p, o.name), `${o.name} as it was`);
    assert.equal(again.objects.length, p.objects.length);
  });
}
await test('🧭 its questions: each node first (the one shown on its default), then each value with what was recorded', () => {
  const { rec, p } = recorded(COIN_OPS);
  const w = R.workflowDraft(rec, p)!;
  const steps = w.def.steps.map((s) => [s.id, s.kind, s.default]);
  assert.deepEqual(steps, [['coin', 'node', 'Coin'], ['target', 'node', 'Player'], ['amount', 'number', 10], ['sound', 'sound', 'pop'], ['count', 'number', 2]]);
  assert.equal(w.def.steps[0].allowNew, true, 'a node made in the recording may be a new one');
  assert.equal(w.def.steps[1].allowNew, undefined, 'the node it touches was there before: one of the game’s');
  assert.match(w.def.steps[0].ask, /You made Coin/);
  assert.match(w.def.steps[1].ask, /^Node touched: which node, in \{coin\}’s “When touching Player”\?$/);
  assert.match(w.def.steps[2].ask, /^Amount for \{coin\}’s “When touching Player · Add 10 to score”\?$/);
  assert.match(w.def.steps[4].ask, /^How many \{coin\}s in the room\?$/);
  assert.equal(w.def.icon, '🎬');
  assert.match(w.def.id, /^mine\.shown-[a-z0-9-]+$/);
});
await test('🧭 answered with another node and other values, it’s done there', () => {
  const { rec, p, before } = recorded(COIN_OPS);
  const w = R.workflowDraft(rec, p)!;
  const again = buildFor(w.def, before, { coin: 'Gem', amount: 50 });
  const gem = node(again, 'Gem');
  assert.ok(gem, 'a new node, named');
  assert.equal(gem.sprite.emoji, '🪙');
  assert.equal(gem.events[0].param, 'Player');
  assert.equal(gem.events[0].actions[0].args.amount, 50);
  assert.equal(again.rooms![0].scene.filter((i) => i.objectId === gem.id).length, 2);
});
await test('🧭 🤝 build with me: each question asked, each part done as it’s ready', () => {
  const { rec, p, before } = recorded([{ op: 'behaviour.ensure', node: { name: 'Player' }, id: 'health', settings: { most: 10 } }]);
  const w = R.workflowDraft(rec, p)!;
  const q = clone(before);
  const run = startRun(w.def, 'with', q);
  let a = asking(run, w.def, q);
  assert.equal(a?.step.id, 'player');
  let got = answer(run, w.def, q, 'Rock');
  assert.ok(got.ok);
  a = asking(run, w.def, q);
  assert.equal(a?.ask, 'Most hit points for Rock’s “❤️ Health & damage”?');
  got = answer(run, w.def, q, 12);
  assert.ok(got.ok && got.ops.length > 0);
  if (got.ok) ok(applyOps(q, got.ops));
  assert.equal(node(q, 'Rock').behaviours?.find((b) => b.id === 'health')?.settings.most, 12);
});
await test('🧭 a node another node’s event names, made in the same recording, is ONE question', () => {
  const { rec, p } = recorded([
    { op: 'node.ensure', name: 'Gem', look: { emoji: '💎' } },
    { op: 'block.add', node: { name: 'Player' }, event: { type: 'collision', param: 'Gem' }, block: 'addScore', args: { amount: 5 } },
  ]);
  const w = R.workflowDraft(rec, p)!;
  assert.deepEqual(checkWorkflow(w.def), []);
  assert.deepEqual(w.def.steps.filter((s) => s.kind === 'node').map((s) => s.id), ['gem', 'player'], 'the node made first; the Gem touched is the Gem’s question');
  const ev = w.def.makes.flatMap((m) => (m.kind === 'ops' ? m.ops : [])).find((o) => o.op === 'event.ensure') as Extract<Op, { op: 'event.ensure' }>;
  assert.equal(ev.event.param, '{gem}');
});
await test('🧭 at most QUESTIONS_MAX questions: the rest stay as recorded, and it says so', () => {
  const ops: Op[] = Array.from({ length: 16 }, (_, i) => ({ op: 'block.add', node: { name: 'Rock' }, event: { type: 'tapSelf' }, block: 'addScore', args: { amount: 10 + i } } as Op));
  const { rec, p, before } = recorded(ops);
  const w = R.workflowDraft(rec, p)!;
  assert.equal(w.def.steps.length, R.QUESTIONS_MAX);
  assert.ok(w.notes.some((n) => /stay as you recorded/.test(n)), w.notes.join(' | '));
  assert.deepEqual(checkWorkflow(w.def), []);
  assert.equal(nodeState(buildFor(w.def, before), 'Rock'), nodeState(p, 'Rock'));
});
await test('🧭 a text’s own {score} comes out {score} (kept as {{score}} in the workflow)', () => {
  const { rec, p, before } = recorded([{ op: 'block.add', node: { name: 'Rock' }, event: { type: 'tapSelf' }, block: 'say', args: { text: 'Score {score}' } }]);
  const w = R.workflowDraft(rec, p)!;
  assert.ok(JSON.stringify(w.def.makes).includes('{{score}}') || w.def.steps.some((s) => s.kind === 'text'), 'kept as the block’s own');
  assert.equal(node(buildFor(w.def, before), 'Rock').events[0].actions[0].args.text, 'Score {score}');
});
await test('🧭 only copies moved, or only things deleted: no workflow, and why', () => {
  const moved = recorded([{ op: 'copy.move', copy: 'Ship1', x: 300, y: 300 }]);
  assert.equal(R.draftWorkflow(moved.rec, moved.p), null);
  assert.match(R.whatYouShowed(moved.rec, moved.p).nothing ?? '', /Only copies were moved/);
  const gone = recorded([{ op: 'node.delete', node: { name: 'Rock' } }, { op: 'var.delete', node: { name: 'Ship' }, name: 'hp' }]);
  assert.equal(R.draftWorkflow(gone.rec, gone.p), null);
  assert.match(R.whatYouShowed(gone.rec, gone.p).nothing ?? '', /Only things deleted/);
  const other = recorded([{ op: 'table.set', name: 'Loot', rows: [{ value: 'Coin', weight: 1 }] }]);
  assert.match(R.whatYouShowed(other.rec, other.p).nothing ?? '', /panels of their own/);
});
await test('🧭 a second event of a kind the node has: made in the first one (said), never changing a block that was there', () => {
  const { rec, p, before } = recorded([
    { op: 'event.add', node: { name: 'Ship' }, event: { type: 'step' } },
    { op: 'block.add', node: { name: 'Ship' }, event: { type: 'step', nth: 1 }, block: 'moveBy', args: { dx: 0, dy: 2 } },
  ]);
  const ch = R.whatChanged(rec, p);
  assert.deepEqual(ch.map((x) => x.kind), ['event.added']);
  const w = R.workflowDraft(rec, p)!;
  assert.deepEqual(checkWorkflow(w.def), []);
  assert.ok(w.notes.some((n) => /second event of the same kind/.test(n)), w.notes.join(' | '));
  const again = buildFor(w.def, before);
  assert.deepEqual(node(again, 'Ship').events.map(strip), [{ type: 'step', actions: [{ block: 'moveBy', args: { dx: 1, dy: 0 } }, { block: 'moveBy', args: { dx: 0, dy: 2 } }] }], 'the Move by that was there is as it was');
  // (as a mechanic, put on another node: its own event, as recorded)
  const d = R.draftMechanic(rec, p, MECHANICS, { chosen: [] })!;
  assert.deepEqual(putOn(p, 'Rock', d.def).events, [{ type: 'step', actions: [{ block: 'moveBy', args: { dx: 0, dy: 2 } }] }]);
});
await test('🧭 what it leaves out is said (things deleted, copies moved)', () => {
  const { rec, p } = recorded([...COIN_OPS, { op: 'copy.move', copy: 'Ship1', x: 9, y: 9 }, { op: 'var.delete', node: { name: 'Ship' }, name: 'hp' }]);
  const w = R.workflowDraft(rec, p)!;
  assert.ok(w.notes.some((n) => /deleted/.test(n)) && w.notes.some((n) => /moved/.test(n)), w.notes.join(' | '));
});
await test('every draft of every recording here: the checkers find nothing wrong', () => {
  for (const r of [...RECORDINGS, { name: 'coin', ops: COIN_OPS, nodes: [] }]) {
    const { rec, p } = recorded(clone(r.ops));
    const s = R.whatYouShowed(rec, p);
    if (s.mechanic) noProblems(s.mechanic.def);
    if (s.command) { noProblems(s.command.def); phraseOk(s.command.def, s.command.phrase); }
    if (s.workflow) assert.deepEqual(checkWorkflow(s.workflow.def), [], r.name);
    assert.ok(s.workflow, `${r.name}: a workflow`);
  }
});

// ============================================================
// 6. ON A STAND-IN PAGE
// ============================================================
const byRole = (role: string) => page.body.all().filter((e) => e.getAttribute('data-role') === role);
const one = (role: string) => { const got = byRole(role); assert.equal(got.length, 1, `one ${role} (${got.length})`); return got[0]; };

/** Hooks over a game, with what each offer handed over. */
function hooksFor(p: Project) {
  const got = { mechanic: [] as unknown[], command: [] as unknown[], workflow: [] as WorkflowDef[], state: [] as boolean[] };
  const hooks: import('../src/record/recordBar.ts').RecordHooks = {
    project: () => p,
    saveMechanic: (d) => { got.mechanic.push(d); },
    makeCommand: (d) => { got.command.push(d); },
    keepWorkflow: async (def) => { got.workflow.push(def); },
    onState: (r) => { got.state.push(r); },
  };
  return { hooks, got };
}

await test('🔴 the bar: its time of a minute at most, ■ Stop and ✕ Throw away; one recording at a time', () => {
  const p = game();
  const { hooks, got } = hooksFor(p);
  let now = 0;
  const c = UI.startRecordBar(hooks, { clock: () => now });
  try {
    assert.equal(UI.isRecording(), true);
    assert.equal(one('rec-time').textContent, '0:00 / 1:00');
    one('rec-stop'); one('rec-throw');
    assert.equal(one('rec-throw').getAttribute('aria-label'), 'Throw away');
    now = 12_400; c.tick();
    assert.equal(one('rec-time').textContent, '0:12 / 1:00');
    assert.equal(UI.startRecordBar(hooks), c, 'a second start: the one under way');
    assert.equal(byRole('rec-bar').length, 1);
    assert.deepEqual(got.state, [true]);
  } finally { c.throwAway(); }
});
await test('✕ Throw away: the bar goes, nothing offered, the game as it was', () => {
  const p = game();
  const { hooks, got } = hooksFor(p);
  const c = UI.startRecordBar(hooks);
  ok(applyOps(p, COIN_OPS));
  const after = json(p);
  one('rec-throw').fire('click');
  assert.equal(UI.isRecording(), false);
  assert.equal(byRole('rec-bar').length, 0);
  assert.equal(byRole('rec-sheet').length, 0, 'no sheet');
  assert.equal(json(p), after);
  assert.deepEqual(got.state, [true, false]);
  c.stop(); // (after it's thrown away: nothing)
  assert.equal(byRole('rec-sheet').length, 0);
});
await test('■ Stop: "🎬 What you showed me" -- a line each, three offers, each handing its draft to the hooks', async () => {
  const p = game();
  const { hooks, got } = hooksFor(p);
  UI.startRecordBar(hooks);
  ok(applyOps(p, [{ op: 'behaviour.ensure', node: { name: 'Player' }, id: 'health', settings: { most: 10 } }, { op: 'copy.move', copy: 'Ship1', x: 200, y: 200 }]));
  one('rec-stop').fire('click');
  assert.equal(UI.isRecording(), false);
  assert.equal(byRole('rec-bar').length, 0);
  one('rec-sheet');
  assert.deepEqual(byRole('rec-line').map((l) => l.getAttribute('data-kind')), ['behaviour.on', 'copy.moved']);
  assert.match(byRole('rec-line')[0].textContent, /Player: new behaviour Health & damage/);
  one('rec-mechanic'); one('rec-command'); one('rec-workflow'); one('rec-again'); one('rec-done');
  assert.match(page.body.textContent, /“give \{node\} \{most\} health”/);
  assert.match(page.body.textContent, /A guess from what you did/);
  one('rec-command').fire('click');
  assert.equal(byRole('rec-sheet').length, 0, 'the sheet closes');
  assert.equal(got.command.length, 1);
  assert.equal((got.command[0] as { phrase: string }).phrase, 'give {node} {most} health');
  // the other two, from a sheet opened again
  const rec = R.startRecording(game());
  UI.openShowedSheet(rec, hooks, { seconds: 7 });
  assert.match(page.body.textContent, /Recorded for 0:07/);
  one('rec-mechanic').fire('click');
  assert.equal((got.mechanic[0] as { def: MechanicDef }).def.makes.behaviours?.[0].id, 'health');
  UI.openShowedSheet(rec, hooks);
  one('rec-workflow').fire('click');
  await later();
  assert.equal(got.workflow.length, 1);
  assert.deepEqual(checkWorkflow(got.workflow[0]), []);
});
await test('⏱ a minute is the most: it stops by itself, and says so', () => {
  const p = game();
  const { hooks } = hooksFor(p);
  let now = 1000;
  const c = UI.startRecordBar(hooks, { clock: () => now });
  ok(applyOps(p, [{ op: 'var.set', node: { name: 'Rock' }, name: 'size', value: 2 }]));
  now += 59_000; c.tick();
  assert.equal(UI.isRecording(), true);
  now += 1_000; c.tick();
  assert.equal(UI.isRecording(), false);
  assert.equal(byRole('rec-bar').length, 0);
  assert.match(one('rec-timeup').textContent, /1:00 is the most: it stopped by itself/);
  assert.equal(byRole('rec-line').length, 1);
});
await test('🤷 nothing to make from that: said, with why, and no offers', () => {
  const p = game();
  const { hooks } = hooksFor(p);
  UI.startRecordBar(hooks);
  ok(applyOps(p, [{ op: 'copy.move', copy: 'Ship1', x: 5, y: 5 }]));
  one('rec-stop').fire('click');
  const n = one('rec-nothing');
  assert.match(n.textContent, /Nothing to make from that/);
  assert.match(n.textContent, /Only copies were moved/);
  assert.equal(byRole('rec-mechanic').length + byRole('rec-command').length + byRole('rec-workflow').length, 0);
  one('rec-again').fire('click');
  assert.equal(UI.isRecording(), true, '🔴 Record again');
  UI.currentRecording()!.throwAway();
});
await test('🎬 nothing recorded: "Nothing changed while it recorded"', () => {
  const p = game();
  const { hooks } = hooksFor(p);
  UI.startRecordBar(hooks).stop();
  one('rec-none');
  one('rec-nothing');
});
await test('offerViews: what each offer says it would be', () => {
  const { rec, p } = recorded(COIN_OPS);
  const v = UI.offerViews(R.whatYouShowed(rec, p));
  assert.deepEqual(v.map((x) => x.role), ['rec-mechanic', 'rec-command', 'rec-workflow']);
  assert.match(v[0].what, /from Coin: 1 event/);
  assert.match(v[0].sub[0], /Its values, found for you: Node touched Player, Amount 10, Sound pop/);
  assert.match(v[0].sub[1], /Opens 🧩 Save as mechanic/);
  assert.match(v[2].what, /5 questions, 1 part/);
});

// ---- recordHooks(): the merged mechanics screens ----
function mxFor(p: Project) {
  const lib = memoryLibrary({ now: () => 1000 });
  const ran: Op[][] = [];
  const kept: MechanicDef[] = [];
  const mx: MechanicsUiHooks = {
    project: () => p,
    node: () => node(p, 'Player'),
    runOps: async (ops) => { ran.push(clone(ops)); const r = applyOps(p, ops); return r.ok ? r : null; },
    checkOps: (ops) => checkOps(p, ops),
    api: MECHANICS,
    keep: async (def) => { kept.push(clone(def)); return lib.put('mechanic', def, 'mine'); },
    list: (kind) => lib.list(kind),
    trySay: () => ({ kind: 'none', missed: [], hint: '' }),
    whereUsed: (def) => whereUsed(def.id, null, p),
    pickMechanic: async () => null,
    changed: () => {},
  };
  return { mx, lib, ran, kept };
}
await test('recordHooks: 🧩 a whole new event opens the merged 🧩 Save as mechanic sheet on it', async () => {
  const { rec, p } = recorded(COIN_OPS);
  const { mx } = mxFor(p);
  const h = UI.recordHooks(mx, async () => {});
  h.saveMechanic(R.draftMechanic(rec, p)!);
  await later();
  one('mx-save');
  assert.ok(page.body.textContent.includes('From 1 event of 🔷 Coin'), 'on the Coin’s event');
});
await test('recordHooks: 🧩 a behaviour (the sheet wouldn’t keep it) is kept in My Library as drafted, under an id of its own', async () => {
  const { rec, p } = recorded([{ op: 'behaviour.ensure', node: { name: 'Rock' }, id: 'draggable' }]);
  const { mx, lib, kept } = mxFor(p);
  await lib.put('mechanic', { ...R.draftMechanic(rec, p)!.def, id: 'mine.draggable' }, 'mine');
  await UI.saveDraftMechanic(R.draftMechanic(rec, p)!, mx);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].id, 'mine.draggable-2', 'an id not taken');
  assert.deepEqual(kept[0].makes.behaviours, [{ id: 'draggable', settings: {} }]);
  assert.ok((await lib.list('mechanic')).some((i) => i.id === 'mine.draggable-2'), 'My Library took it');
  assert.equal(byRole('mx-save').length, 0, 'no sheet');
});
await test('recordHooks: 💬 opens the merged command editor on the drafted command', async () => {
  const { rec, p } = recorded([{ op: 'behaviour.ensure', node: { name: 'Rock' }, id: 'draggable' }]);
  const { mx } = mxFor(p);
  const h = UI.recordHooks(mx, async () => {});
  h.makeCommand(R.draftCommand(rec, p)!);
  await later(20);
  assert.ok(byRole('cmd-phrase').some((e) => e.value === 'make {node} draggable'), 'its phrase, to change');
  one('cmd-save');
});
await test('recordHooks: 🧭 hands the workflow to the keeper it’s given', async () => {
  const { rec, p } = recorded(COIN_OPS);
  const { mx } = mxFor(p);
  const keptW: WorkflowDef[] = [];
  const h = UI.recordHooks(mx, (def) => { keptW.push(def); });
  UI.openShowedSheet(rec, h);
  one('rec-workflow').fire('click');
  await later();
  assert.equal(keptW.length, 1);
  assert.equal(keptW[0].steps[0].id, 'coin');
});
await test('a drafted workflow is one My Library keeps (its own checks), and the workflow engine reads it back', async () => {
  const { rec, p } = recorded(COIN_OPS);
  const lib = memoryLibrary({ now: () => 1000 });
  const def = R.draftWorkflow(rec, p)!;
  await lib.put('workflow', def, 'mine');
  const back = (await lib.newest('workflow')).map((i) => i.data as WorkflowDef);
  assert.deepEqual(back.map((d) => d.id), [def.id]);
  assert.deepEqual(checkWorkflow(back[0]), []);
});
await test('a keeper that fails: said, nothing else happens', async () => {
  const { rec, p } = recorded(COIN_OPS);
  const { hooks } = hooksFor(p);
  hooks.keepWorkflow = async () => { throw new Error('the device is full'); };
  UI.openShowedSheet(rec, hooks);
  one('rec-workflow').fire('click');
  await later();
  assert.ok(page.body.all().some((e) => e.className.includes('toast') && /the device is full/.test(e.textContent)));
});

if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n🎬 record: ${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🎬 record: all ${passed} tests passed`);
process.exit(0);
