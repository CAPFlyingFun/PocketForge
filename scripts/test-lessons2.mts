// scripts/test-lessons2.mts
// ------------------------------------------------------------
// ⏱ Tests for the five two-minute lessons on the new ways to build -- 💬 Say it, 🧩 Save as mechanic, 🗣 Your own Say
// it command, 🧭 The Forge Assistant, 🩺 Check my game -- without a browser:   npx tsx scripts/test-lessons2.mts
// (as scripts/test-lessons.mts tests the eight before them; these aren't in index.ts's LESSON_DEFS yet: the test
// registers them itself, as index.ts will)
//
//  1. WELL FORMED: ids unique (among the lessons and the tutorials), 3 to 6 steps each with an id, words, a target,
//     hints, a check and a "Do it for me"; 2 minutes; its listing says what its tutorial says; the Feature Finder entry
//     it teaches exists (say-it, mechanics, assistant, check; the command lesson also say-it); a fresh project each
//     time, the same each time, valid; and nothing a lesson file loads as the editor starts brings a stylesheet.
//  2. SELECTORS: every selector written in the five files, and every target worked out at every step (with nothing on
//     the screen, and with everything on it), is the editor's own: its classes, its attributes, their values.
//  3. DO IT FOR ME: each lesson from its start, step by step as the editor would run it: a step isn't done before it's
//     reached; "Do it for me" makes its check pass, never refused, and done again changes nothing; the project stays
//     valid; a ▶ Play step waits for what it watches for in a stand-in game. What it does beyond the project (the
//     command editor, My Library, the 🧭) is asked for, and stood in for here.
//  4. WHAT THE MAKER REALLY DOES: the words each lesson tells the maker to say, read by Say it itself; the mechanic
//     the save sheet itself makes (and the lesson's the same); the 🧭's own workflow answered as it's told; the
//     checker's own fix -- each passes its step's check, and the near misses don't.
//  5. DOORS: with just some controls on the screen (the box open, a sheet, a menu, a choice in the conversation),
//     each step points at the right one.
//  6. PLAYED: each lesson's end, as "Do it for me" leaves it, played in runtime.ts's own Game (its page stood in for):
//     coins tapped score, the butterfly buzzes about, the fly pops, the bear picks up a coin, rocks pour out -- and
//     the check lesson's start, broken, makes none.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// (the save sheet and the command editor, read here to compare, bring a stylesheet in, as Vite does: an empty module)
register('data:text/javascript,' + encodeURIComponent("export async function load(url, ctx, next) { if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true }; return next(url, ctx); }"));

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${((err as Error).stack ?? String(err)).split('\n').slice(0, 5).join('\n   ')}`); }
}

// ============================================================
// A stand-in browser: just what the editor's state, the lessons and their targets touch
// ============================================================
/** What a control on the screen is: its words, or its words, attributes, value and tick. */
type Spec = string | { words?: string; attrs?: Record<string, string>; value?: string; checked?: boolean };
/** 'none': nothing on the screen; 'all': every query finds a shown element (but the events shown big over everything);
 *  a Map: just those selectors are on the screen (as those). */
let domMode: 'none' | 'all' | Map<string, Spec> = 'none';
const onScreenNow = (m: Record<string, Spec>) => { domMode = new Map(Object.entries(m)); };

class FakeNode {
  parent: FakeEl | null = null;
  remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } }
  get isConnected(): boolean { let n: FakeNode | null = this; while (n?.parent) n = n.parent; return n === page.documentElement; }
  get textContent(): string { return ''; }
}
class FakeText extends FakeNode {
  constructor(public text: string) { super(); }
  get textContent() { return this.text; }
}
class FakeStyle { [k: string]: unknown; setProperty(k: string, v: string) { this[k] = v; } removeProperty(k: string) { delete this[k]; } }
class FakeEl extends FakeNode {
  children: FakeNode[] = [];
  attrs = new Map<string, string>();
  listeners: Record<string, ((e: unknown) => void)[]> = {};
  style = new FakeStyle();
  dataset: Record<string, string> = {};
  className = '';
  tabIndex = 0;
  shown = false;
  value = '';
  checked = false;
  constructor(public tagName: string) { super(); }
  get classList() {
    const list = () => this.className.split(/\s+/).filter(Boolean);
    return {
      add: (...c: string[]) => { this.className = [...new Set([...list(), ...c])].join(' '); },
      remove: (...c: string[]) => { this.className = list().filter((x) => !c.includes(x)).join(' '); },
      toggle: (c: string, on?: boolean) => { const has = list().includes(c); const want = on ?? !has; if (want && !has) this.className = [...list(), c].join(' '); if (!want && has) this.className = list().filter((x) => x !== c).join(' '); return want; },
      contains: (c: string) => list().includes(c),
    };
  }
  setAttribute(k: string, v: string) { this.attrs.set(k, String(v)); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  removeAttribute(k: string) { this.attrs.delete(k); }
  hasAttribute(k: string) { return this.attrs.has(k); }
  toggleAttribute(k: string, on?: boolean) { if (on ?? !this.attrs.has(k)) this.attrs.set(k, ''); else this.attrs.delete(k); }
  addEventListener(t: string, fn: (e: unknown) => void) { (this.listeners[t] ??= []).push(fn); }
  removeEventListener() { /* not needed */ }
  appendChild(n: FakeNode) { n.remove(); n.parent = this; this.children.push(n); return n; }
  append(...ns: (FakeNode | string)[]) { for (const n of ns) this.appendChild(typeof n === 'string' ? new FakeText(n) : n); }
  prepend(...ns: FakeNode[]) { for (const n of ns.reverse()) { n.remove(); n.parent = this; this.children.unshift(n); } }
  replaceChildren(...ns: FakeNode[]) { for (const c of this.children) c.parent = null; this.children = []; this.append(...ns); }
  get textContent(): string { return this.children.map((c) => c.textContent).join(''); }
  set textContent(v: string) { this.replaceChildren(new FakeText(v)); }
  all(): FakeEl[] { return this.children.flatMap((c) => (c instanceof FakeEl ? [c, ...c.all()] : [])); }
  matches(sel: string): boolean {
    // (only what the code here asks of the stand-in page: a compound of classes, ".a.b")
    const m = /^((?:\.[\w-]+)+)$/.exec(sel.trim());
    if (!m) return false;
    return m[1].split('.').filter(Boolean).every((c) => this.classList.contains(c));
  }
  querySelector(sel: string): FakeEl | null { return this.querySelectorAll(sel)[0] ?? null; }
  querySelectorAll(sel: string): FakeEl[] {
    if (domMode === 'all') return sel === '.layout.events-full' ? [] : [shownEl()];
    if (domMode instanceof Map) { const real = this.all().filter((e) => e.matches(sel)); return domMode.has(sel) ? [shownEl(domMode.get(sel)), ...real] : real; }
    return this.all().filter((e) => sel.split(',').some((s) => e.matches(s)));
  }
  closest(sel: string): FakeEl | null { for (let e: FakeEl | null = this; e; e = e.parent) if (sel.split(',').some((s) => e!.matches(s))) return e; return null; }
  contains(n: FakeNode) { return n === this || this.all().includes(n as FakeEl); }
  getBoundingClientRect() { return this.shown ? { left: 10, top: 10, right: 610, bottom: 410, width: 600, height: 400 } : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  scrollIntoView() { /* nothing */ }
  focus() { /* nothing */ }
  click() { for (const fn of this.listeners.click ?? []) fn({ target: this, stopPropagation() {}, preventDefault() {} }); }
  get offsetWidth() { return 0; }
  get offsetHeight() { return 0; }
}
/** A control as if shown on the screen (its words, and what a Spec gives it). */
const shownEl = (spec: Spec = '') => {
  const e = new FakeEl('div');
  e.shown = true;
  const s = typeof spec === 'string' ? { words: spec, value: spec } : spec;
  if (s.words) e.append(s.words);
  if (s.value !== undefined) e.value = s.value;
  if (s.checked) e.checked = true;
  for (const [k, v] of Object.entries(s.attrs ?? {})) e.setAttribute(k, v);
  return e;
};
const page = {
  documentElement: new FakeEl('html'),
  body: new FakeEl('body'),
  createElement: (t: string) => new FakeEl(t),
  createTextNode: (t: string) => new FakeText(t),
  querySelector: (sel: string) => page.documentElement.querySelector(sel),
  querySelectorAll: (sel: string) => page.documentElement.querySelectorAll(sel),
  elementFromPoint: () => null,
};
page.documentElement.appendChild(page.body);

const store = new Map<string, string>();
const g = globalThis as Record<string, unknown>;
g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); } };
g.Node = FakeNode;
g.document = page;
g.getComputedStyle = () => ({ display: 'block', visibility: 'visible' });
g.requestAnimationFrame = () => 0;
g.cancelAnimationFrame = () => {};
/** Held upright (the editor's tabs at the bottom), or sideways. */
let upright = false;
const fakeWindow: Record<string, unknown> = {
  matchMedia: () => ({ matches: upright }),
  // (the editor's half-second autosave and undo step aren't wanted here)
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
  innerWidth: 1000, innerHeight: 700, devicePixelRatio: 1,
};
g.window = fakeWindow;
g.innerWidth = 1000;
g.innerHeight = 700;

// ============================================================
// The source (now that the stand-in browser is up)
// ============================================================
const { BLOCK_MAP, EVENT_MAP, eventToCode } = await import('../src/blocks.ts');
const { behaviourEvents, usesOf } = await import('../src/behaviours/index.ts');
const { MECHANICS } = await import('../src/mechanics/index.ts');
const { state } = await import('../src/editor/state.ts');
const { editorHooks, playWatch } = await import('../src/tutorial/hooks.ts');
const { context } = await import('../src/tutorial/ops.ts');
const { TUTORIALS } = await import('../src/tutorial/engine.ts');
const { records } = await import('../src/tutorial/academy.ts');
const lessonsIndex = await import('../src/tutorial/lessons/index.ts');
const run = await import('../src/tutorial/lessons/run.ts');
const kit = await import('../src/tutorial/lessons/kit.ts');
const { lessonsAbout } = await import('../src/tutorial/lessons/screen.ts');
const { FEATURES } = await import('../src/tutorial/finder.ts');
const { applyOps } = await import('../src/ops/index.ts');
const { CHECKER } = await import('../src/checker/index.ts');
const { WORKFLOW_API, findWorkflows, readyParts } = await import('../src/workflows/index.ts');
const { EXAMPLES, cid } = await import('../src/assistant/brain.ts');
const sayHere = await import('../src/editor/sayHere.ts');
const saveSheet = await import('../src/editor/mechanicsUi/saveSheet.ts');
const cmdEditor = await import('../src/editor/mechanicsUi/commandEditor.ts');
const mxCard = await import('../src/editor/mechanicsUi/mechanicsCard.ts');
const sayItMod = await import('../src/tutorial/lessons/sayIt.ts');
const mechMod = await import('../src/tutorial/lessons/mechanic.ts');
const cmdMod = await import('../src/tutorial/lessons/command.ts');
const asstMod = await import('../src/tutorial/lessons/assistant.ts');
const checkMod = await import('../src/tutorial/lessons/check.ts');
import type { EventDef, Project } from '../src/types.ts';
import type { MechanicDef } from '../src/mechanics/types.ts';
import type { Op } from '../src/ops/types.ts';
import type { Step, Tutorial, TutCtx } from '../src/tutorial/types.ts';
import type { LessonDef } from '../src/tutorial/lessons/kit.ts';

const NEW: LessonDef[] = [sayItMod.SAY_IT_LESSON, mechMod.MECHANIC_LESSON, cmdMod.COMMAND_LESSON, asstMod.ASSISTANT_LESSON, checkMod.CHECK_LESSON];
const NEW_FILES = ['sayIt.ts', 'mechanic.ts', 'command.ts', 'assistant.ts', 'check.ts'];
const OLD_FILES = ['events.ts', 'draggable.ts', 'gridSnap.ts', 'turret.ts', 'copies.ts', 'tidy.ts', 'finger.ts', 'timer.ts'];
/** The tutorials there were before these were registered (their ids mustn't be taken). */
const BEFORE = TUTORIALS.map((t) => t.id);
// (registered as index.ts will: their listings, their tutorials among the engine's)
const ENTRIES = NEW.map((d) => run.registerLesson(d));

// ---------- what a lesson does beyond the project: stood in for, and noted ----------
let asked: string[] = [];
cmdMod.COMMAND_UI.openEditor = (def: MechanicDef) => { asked.push(`openEditor:${def.name}`); };
cmdMod.COMMAND_UI.keep = (def: MechanicDef) => { asked.push(`keep:${def.name}:${def.command?.phrases.join('|')}`); };
cmdMod.COMMAND_UI.closeEditor = () => { asked.push('closeEditor'); };
asstMod.ASSISTANT_UI.askForCoins = () => { asked.push('askForCoins'); };

// ---------- the editor's hooks, stood in for (what editor.ts fills in) ----------
let tab: 'room' | 'objects' | 'events' | 'game' = 'room';
editorHooks.showTab = (t) => { if (t === 'events' && state.eventsView) state.eventsView = false; tab = t; };
editorHooks.showEvents = () => { state.eventsView = true; state.tab = 'object'; };
editorHooks.leaveEvents = () => { state.eventsView = false; };
editorHooks.tab = () => tab;
editorHooks.play = () => { playWatch.game = fakeGame(state.project) as never; playWatch.plays++; };
editorHooks.stop = () => { playWatch.game = null; };

// ---------- a stand-in game: the room's copies, score, all / count / spawn ----------
interface FakeInst { name: string; x: number; y: number; w: number; h: number; cx: number; cy: number; dragging: boolean; alive: boolean; vars: Record<string, unknown> }
function fakeGame(p: Project) {
  const insts: FakeInst[] = [];
  const game = {
    score: 0,
    all: (name: string) => insts.filter((i) => i.alive && i.name === name),
    count: (name: string) => game.all(name).length,
    spawn: (name: string, x: number, y: number): FakeInst | null => {
      const o = p.objects.find((n) => n.name === name);
      if (!o) return null;
      const i: FakeInst = { name, x, y, w: o.sprite.w, h: o.sprite.h, dragging: false, alive: true, vars: {}, get cx() { return this.x + this.w / 2; }, get cy() { return this.y + this.h / 2; } };
      insts.push(i);
      return i;
    },
  };
  for (const c of (p.rooms ?? [])[0]?.scene ?? []) { const o = p.objects.find((n) => n.id === c.objectId); if (o) game.spawn(o.name, c.x, c.y); }
  return game;
}

// ---------- the runtime's own wrapper round an event's code (runtime.ts compile()) ----------
function compiles(def: EventDef) {
  const body = `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
  new Function('self', 'game', 'other', body);
}
/** The project as the game would take it: every block and event known, every copy's node there, every mechanic it
 *  uses kept and sound, everything compiling. */
function valid(p: Project, where: string) {
  JSON.parse(JSON.stringify(p));
  for (const o of p.objects) {
    for (const ev of [...behaviourEvents(o), ...MECHANICS.mechanicEvents(o, p), ...o.events]) {
      assert.ok(EVENT_MAP[ev.type], `${where}: ${o.name} has an event of a kind there isn't: ${ev.type}`);
      for (const a of ev.actions) assert.ok(BLOCK_MAP[a.block], `${where}: ${o.name}'s ${ev.type} has a block there isn't: ${a.block}`);
      if (ev.off) continue;
      try { compiles(ev); } catch (err) { throw new Error(`${where}: ${o.name}'s ${ev.type} doesn't compile: ${(err as Error).message}\n${eventToCode(ev)}`); }
    }
    for (const u of o.mechanics ?? []) assert.ok((p.mechanics ?? []).some((d) => d.id === u.mechanic && d.version === u.version), `${where}: ${o.name} uses a mechanic the game doesn't keep (${u.mechanic} v${u.version})`);
  }
  for (const d of p.mechanics ?? []) assert.deepEqual(MECHANICS.checkMechanic(d).filter((x) => !x.startsWith('⚠')), [], `${where}: the mechanic ${d.name} is sound`);
  for (const r of p.rooms ?? []) for (const i of r.scene) assert.ok(p.objects.some((o) => o.id === i.objectId), `${where}: a copy in ${r.name} of a node that isn't there`);
}

const tutorialOf = (id: string) => NEW.find((d) => d.entry.id === id)!.tutorial;
const stepsOf = (t: Tutorial): Step[] => t.lessons.flatMap((l) => l.steps);
const stepOf = (lessonId: string, stepId: string) => stepsOf(tutorialOf(lessonId)).find((s) => s.id === stepId)!;
const ctxOf = (seen: Record<string, unknown>): TutCtx => context(seen);
const sinceNow = (): Record<string, unknown> => ({ __plays: playWatch.plays });
const ctx = () => ctxOf(sinceNow());
const targetOf = (s: Step) => (typeof s.target === 'function' ? s.target(ctx()) : s.target);
/** Everything a lesson's project names: its nodes' names, its events' settings, its groups. */
const projectWords = (p: Project) => new Set([...p.objects.map((o) => o.name), ...p.objects.flatMap((o) => o.events.flatMap((e) => [e.param ?? '', e.group ?? ''])).filter(Boolean)]);
/** A lesson's own project open, fresh, as it starts (Say it knowing no command; nothing asked of the editor yet). */
function openFresh(id: string) {
  playWatch.game = null;
  sayHere.setCommands([]);
  asked = [];
  page.body.replaceChildren();
  domMode = 'none';
  run.openLessonProject(tutorialOf(id));
}
const node = (name: string) => state.project.objects.find((o) => o.name === name)!;

// ============================================================
// 1. WELL FORMED
// ============================================================
await test('the five new lessons: registered once each, their ids their own', () => {
  assert.equal(NEW.length, 5);
  assert.deepEqual(ENTRIES.map((e) => e.id), ['lesson-say-it', 'lesson-mechanic', 'lesson-command', 'lesson-assistant', 'lesson-check']);
  for (const e of ENTRIES) {
    assert.ok(!BEFORE.includes(e.id), `${e.id} isn't a tutorial's or another lesson's id`);
    assert.equal(TUTORIALS.filter((t) => t.id === e.id).length, 1, `${e.id} among the tutorials once`);
    assert.ok(run.isLessonId(e.id));
  }
  assert.ok(!lessonsIndex.LESSON_DEFS.some((d) => ENTRIES.some((e) => e.id === d.entry.id)), 'not in index.ts’s list yet (the lead adds them)');
  const ids = TUTORIALS.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, 'every tutorial and lesson id different');
});

for (const d of NEW) {
  const { entry: l, tutorial: t } = d;
  await test(`${l.id}: well formed`, () => {
    assert.ok(l.icon && l.title && l.about, 'an icon, a title and a line on what it teaches');
    assert.equal(l.minutes, 2, 'two minutes');
    assert.equal(t.id, l.id); assert.equal(t.title, l.title); assert.equal(t.icon, l.icon); assert.equal(t.minutes, l.minutes); assert.equal(t.blurb, l.about);
    assert.ok(['Start', 'Builder', 'Systems', '3D'].includes(t.level));
    assert.equal(t.lessons.length, 1, 'a tutorial of one lesson');
    const steps = stepsOf(t);
    assert.ok(steps.length >= 3 && steps.length <= 6, `3 to 6 steps (${steps.length})`);
    assert.equal(new Set(steps.map((s) => s.id)).size, steps.length, 'step ids all different');
    for (const s of steps) {
      assert.ok(s.say && s.say.length > 10, `${s.id}: what to do`);
      assert.ok(typeof s.check === 'function', `${s.id}: a check`);
      assert.ok(typeof s.doIt === 'function', `${s.id}: a Do it for me`);
      assert.ok(s.target !== undefined, `${s.id}: something to point at`);
      assert.ok((s.hints ?? []).length >= 1, `${s.id}: a hint`);
      assert.ok(!s.optional, `${s.id}: no optional steps in a lesson`);
      for (const words of [s.say, s.tip ?? '', ...(s.hints ?? [])]) assert.ok((words.match(/\*\*/g) ?? []).length % 2 === 0, `${s.id}: its **bold** is closed (${words})`);
    }
    assert.ok(t.lessons[0].learned.length >= 2, 'what it taught');
    assert.ok(t.recap.length >= 1, 'a try-next');
    assert.equal(typeof (t as Tutorial & { short?: unknown }).short, 'object', 'it gives back what it put aside (short)');
    const p = t.start();
    assert.equal(p.format, 'pocketforge');
    assert.ok(p.objects.length >= 1 && (p.rooms ?? []).length === 1, 'a small project, one room');
    assert.equal(p.name, `${l.icon} ${l.title} (a lesson)`);
    valid(p, `${l.id} as it starts`);
    assert.notEqual(t.start(), t.start(), 'a fresh project each time');
    assert.equal(JSON.stringify(t.start()), JSON.stringify(t.start()), 'the same project each time');
  });
}

await test('what each teaches: its Feature Finder entry (and the command lesson Say it too), the topic they share', () => {
  const want: Record<string, { feature: string; also?: string[] }> = {
    'lesson-say-it': { feature: 'say-it' },
    'lesson-mechanic': { feature: 'mechanics' },
    'lesson-command': { feature: 'mechanics', also: ['say-it'] },
    'lesson-assistant': { feature: 'assistant' },
    'lesson-check': { feature: 'check' },
  };
  for (const e of ENTRIES) {
    assert.equal(e.feature, want[e.id].feature, `${e.id} teaches ${want[e.id].feature}`);
    for (const a of want[e.id].also ?? []) assert.ok(e.also?.includes(a), `${e.id} also covers ${a}`);
    for (const f of [e.feature, ...(e.also ?? [])].filter(Boolean) as string[]) assert.ok(FEATURES.some((x) => x.id === f), `finder entry ${f}`);
    for (const ev of e.events ?? []) assert.ok(EVENT_MAP[ev], `event ${ev}`);
    assert.equal(e.topic, 'building');
  }
  // (as index.ts's lessonsFor will find them once they're in its list; screen.ts lists the registered ones already)
  const lessonsFor = (f: string) => ENTRIES.filter((l) => l.feature === f || (l.also ?? []).includes(f)).map((l) => l.id);
  assert.deepEqual(lessonsFor('say-it'), ['lesson-say-it', 'lesson-command']);
  assert.deepEqual(lessonsFor('mechanics'), ['lesson-mechanic', 'lesson-command']);
  assert.deepEqual(lessonsFor('assistant'), ['lesson-assistant']);
  assert.deepEqual(lessonsFor('check'), ['lesson-check']);
  assert.deepEqual(lessonsAbout({ about: 'building' }).map((l) => l.id), ENTRIES.map((e) => e.id));
  assert.ok(lessonsAbout({ feature: 'say-it' }).some((l) => l.id === 'lesson-command'));
});

// (a module's static imports, followed: what's loaded with it)
function staticImports(file: string, seen = new Map<string, string | null>(), from: string | null = null): Map<string, string | null> {
  if (seen.has(file)) return seen;
  seen.set(file, from);
  if (file.endsWith('.css')) return seen;
  const src = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]/g)) {
    if (!m[1].startsWith('.')) continue;
    const p = resolve(dirname(file), m[1]);
    const hit = [p, `${p}.ts`, join(p, 'index.ts')].find((c) => existsSync(c) && statSync(c).isFile());
    if (hit) staticImports(hit, seen, file);
  }
  return seen;
}
await test('nothing a lesson file loads as the editor starts brings a stylesheet (or the editor’s lazily loaded screens)', () => {
  const lazy = ['editor/mechanicsUi/commandEditor.ts', 'editor/mechanicsHooks.ts', 'editor/libraryLink.ts', 'editor/assistantLink.ts', 'editor/checkerLink.ts', 'assistant/assistant.ts', 'checker/checkerSheet.ts'];
  for (const f of NEW_FILES) {
    const all = staticImports(join(ROOT, 'src/tutorial/lessons', f));
    const css = [...all.keys()].filter((k) => k.endsWith('.css'));
    assert.deepEqual(css.map((c) => relative(ROOT, c)), [], `${f} loads no stylesheet`);
    for (const l of lazy) assert.ok(!all.has(join(ROOT, 'src', l)), `${f} doesn't load ${l} as it starts`);
  }
  // (the walk finds what it should: the save sheet does bring one)
  assert.ok([...staticImports(join(ROOT, 'src/editor/mechanicsUi/saveSheet.ts')).keys()].some((k) => k.endsWith('.css')));
});

// ============================================================
// 2. SELECTORS: the editor's own
// ============================================================
const filesIn = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? filesIn(p) : [p]; });
const LESSON_DIR = join(ROOT, 'src/tutorial/lessons');
/** The lessons' own step files: they're what's checked, never evidence for themselves. */
const STEP_FILES = new Set([...OLD_FILES, ...NEW_FILES].map((f) => join(LESSON_DIR, f)));

/** The string and template literals of some code (comments and regular expressions skipped): a template's parts
 *  split at its ${…}. (scripts/test-lessons.mts's own reader) */
function literals(code: string): { text: string; parts?: string[] }[] {
  const out: { text: string; parts?: string[] }[] = [];
  const before = (i: number) => { let j = i - 1; while (j >= 0 && /\s/.test(code[j])) j--; return j < 0 ? '' : code[j]; };
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (ch === '/' && code[i + 1] === '/') { while (i < code.length && code[i] !== '\n') i++; continue; }
    if (ch === '/' && code[i + 1] === '*') { i = code.indexOf('*/', i + 2) + 1; if (i <= 0) break; continue; }
    if (ch === '/' && (/[(,=:[!&|?{};]/.test(before(i)) || /\breturn\s*$/.test(code.slice(Math.max(0, i - 8), i)))) {
      let cls = false;
      for (i++; i < code.length && code[i] !== '\n'; i++) {
        if (code[i] === '\\') { i++; continue; }
        if (code[i] === '[') cls = true;
        else if (code[i] === ']') cls = false;
        else if (code[i] === '/' && !cls) break;
      }
      continue;
    }
    if (ch === '\'' || ch === '"') {
      let s = '';
      for (i++; i < code.length && code[i] !== ch; i++) { if (code[i] === '\\') { s += code[i + 1]; i++; } else s += code[i]; }
      out.push({ text: s });
      continue;
    }
    if (ch === '`') {
      const parts: string[] = [];
      let s = '';
      for (i++; i < code.length && code[i] !== '`'; i++) {
        if (code[i] === '\\') { s += code[i + 1]; i++; continue; }
        if (code[i] === '$' && code[i + 1] === '{') {
          parts.push(s); s = '';
          let depth = 1;
          for (i += 2; i < code.length && depth; i++) {
            if (code[i] === '{') depth++;
            else if (code[i] === '}') depth--;
            else if (code[i] === '`') { const end = code.indexOf('`', i + 1); if (end > 0) i = end; }
          }
          i--;
          continue;
        }
        s += code[i];
      }
      parts.push(s);
      out.push(parts.length > 1 ? { text: parts.join('⟪x⟫'), parts } : { text: s });
    }
  }
  return out;
}
/** Does it look like a CSS selector (not a class list, not words)? */
const selectorLike = (s: string) => !/^#[0-9a-f]{3,8}$/i.test(s.trim()) && (/\[(data|aria)-[\w-]+/.test(s) || /^\s*[.#][\w-]/.test(s) || s.includes(' || ') || /^\s*\[[\w-]+/.test(s) || /^[a-z]+\.[a-z][\w-]*$/.test(s) || /\[[\w-]+\^?="/.test(s));

const evidenceFiles = filesIn(join(ROOT, 'src')).filter((f) => f.endsWith('.ts') && !STEP_FILES.has(f));
const code = evidenceFiles.map((f) => readFileSync(f, 'utf8')).join('\n');
const lits = new Set<string>();
const templates: RegExp[] = [];
const templatePrefixes: string[] = [];
const words = new Set<string>();
for (const f of evidenceFiles) {
  for (const l of literals(readFileSync(f, 'utf8'))) {
    if (selectorLike(l.text)) continue;
    if (l.parts) {
      const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (l.parts.join('').length >= 3) templates.push(new RegExp(`^${l.parts.map(esc).join('[\\s\\S]*')}$`));
      if (l.parts[0].length >= 3) templatePrefixes.push(l.parts[0]);
      for (const part of l.parts) for (const w of part.split(/\s+/)) if (w) words.add(w);
    } else {
      lits.add(l.text);
      for (const w of l.text.split(/\s+/)) if (w) words.add(w);
    }
  }
}
const camel = (s: string) => s.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** What's wrong with a selector (nothing: []). `extra`: values a selector may take from the lesson's project. */
function selectorProblems(sel: string, extra: Set<string> = new Set()): string[] {
  const out: string[] = [];
  for (const alt of sel.split(' || ')) {
    const compounds: string[] = [];
    let cur = '', depth = 0, quote = '';
    for (const ch of alt) {
      if (quote) { cur += ch; if (ch === quote) quote = ''; continue; }
      if (ch === '"' || ch === '\'') { quote = ch; cur += ch; continue; }
      if (ch === '[' || ch === '(') depth++;
      if (ch === ']' || ch === ')') depth--;
      if (!depth && /[\s>+~,]/.test(ch)) { if (cur) compounds.push(cur); cur = ''; continue; }
      cur += ch;
    }
    if (cur) compounds.push(cur);
    for (const c of compounds) {
      if (c === '⟪x⟫') continue;
      const rest = c.replace(/(\.[\w-]+)|(#[\w-]+)|(\[[^\]]*\])|(:[\w-]+(\([^)]*\))?)|(^[a-z][a-z0-9]*)/g, (_m, cls?: string, id?: string, attr?: string, pseudo?: string) => {
        if (cls && !words.has(cls.slice(1))) out.push(`${sel}: no element has the class ${cls}`);
        if (id && !lits.has(id.slice(1))) out.push(`${sel}: no element has the id ${id}`);
        if (pseudo && !/^:(last-child|first-child|not|scope|has)/.test(pseudo)) out.push(`${sel}: ${pseudo}?`);
        if (attr) {
          const a = /^\[([\w-]+)(?:([~|^$*]?=)"((?:[^"\\]|\\.)*)")?\]$/.exec(attr);
          if (!a) { out.push(`${sel}: can't read ${attr}`); return ''; }
          const [, name, op, raw] = a;
          const value = raw?.replace(/\\(.)/g, '$1');
          const named = name.startsWith('data-') ? code.includes(`'${name}'`) || code.includes(`"${name}"`) || code.includes(`dataset.${camel(name.slice(5))}`) || code.includes(`\`${name}`)
            : name.startsWith('aria-') ? code.includes(`'${name}'`) : true;
          if (!named) out.push(`${sel}: nothing sets the attribute ${name}`);
          if (value === undefined || value.includes('⟪x⟫') || name === 'data-lesson-mark') return '';
          const ok = op === '^='
            ? [...lits].some((t) => t.startsWith(value)) || templatePrefixes.some((p) => p.startsWith(value) || value.startsWith(p))
            : lits.has(value) || extra.has(value) || templates.some((r) => r.test(value));
          if (!ok) out.push(`${sel}: ${name} is never "${value}" in the source`);
        }
        return '';
      });
      if (rest.replace(/⟪x⟫/g, '').trim()) out.push(`${sel}: can't read "${rest}"`);
    }
  }
  return out;
}

await test('the selector checker tells a real selector from a made-up one', () => {
  assert.deepEqual(selectorProblems('[data-role="fab-say"]'), []);
  assert.deepEqual(selectorProblems('.chk-issue[data-rule="missing-node"] [data-role="checker-fix"]'), []);
  assert.deepEqual(selectorProblems('.say2-reading:not([disabled])'), []);
  assert.deepEqual(selectorProblems('.mx-pick[data-id="mine.buzz-about"]'), [], 'a mine.<name> id: a template of the source’s');
  assert.ok(selectorProblems('[data-role="mx-command"]').length > 0, 'a data-role nothing has');
  assert.ok(selectorProblems('.no-such-class').length > 0);
  assert.ok(selectorProblems('[data-nothing="x"]').length > 0);
});

await test('every selector written in the five lessons’ files is the editor’s', () => {
  const problems: string[] = [];
  let n = 0;
  for (const f of NEW_FILES.map((x) => join(LESSON_DIR, x))) {
    for (const l of literals(readFileSync(f, 'utf8'))) {
      if (!selectorLike(l.text)) continue;
      n++;
      problems.push(...selectorProblems(l.text, new Set(['⟪x⟫'])).map((p) => `${relative(ROOT, f)}: ${p}`));
    }
  }
  assert.ok(n >= 25, `found the lessons' selectors (${n})`);
  assert.deepEqual(problems, []);
});

await test('what a lesson finds by its words or ids is what the editor says', () => {
  // (a menu item, the 🧭's offered request and its choices' ids, the command editor's first phrase)
  const inspector = readFileSync(join(ROOT, 'src/editor/inspector.ts'), 'utf8');
  assert.ok(inspector.includes('\'🧩 Save as mechanic (reuse it in any node or game)\''), 'a group’s ⋯ › 🧩 Save as mechanic (…');
  assert.ok(/'🧩 Save as mechanic', action/.test(inspector), 'an event’s own ⋯ › 🧩 Save as mechanic (the one the lessons pass over)');
  assert.ok(EXAMPLES.some((e) => e.text === 'Coins to collect' && !e.type), 'Coins to collect is offered');
  assert.ok(cid('wf.opt', 'item', JSON.stringify('Coin')).startsWith('wf.opt|item|'));
  assert.equal(cid('wf.skip', 'item'), 'wf.skip|item');
  assert.ok(cid('wf.part', 'do', 2).startsWith('wf.part|do|'));
  const brain = readFileSync(join(ROOT, 'src/assistant/brain.ts'), 'utf8');
  for (const id of ['wf.opt', 'wf.skip', 'wf.part', 'wf.rest']) assert.ok(brain.includes(`'${id}'`), `the 🧭’s ${id}`);
  const wf = WORKFLOW_API.workflows().find((w) => w.id === 'pf.collectibles')!;
  assert.deepEqual(wf.steps.slice(0, 2).map((s) => s.id), ['item', 'by'], 'its first two questions: item, by');
});

// (each step's target worked out with nothing on the screen and with everything on it -- before and after Do it for
// me, the events shown big and not -- so every branch a target takes is seen)
const worked = new Map<string, Set<string>>();
function targetsNow(s: Step, lessonId: string) {
  const c = ctx();
  for (const mode of ['none', 'all'] as const) {
    domMode = mode;
    for (const eventsView of [false, true]) {
      const was = state.eventsView;
      state.eventsView = eventsView;
      try {
        const t = typeof s.target === 'function' ? s.target(c) : s.target;
        if (t) { const set = worked.get(lessonId) ?? new Set(); set.add(t); worked.set(lessonId, set); }
      } catch (err) { throw new Error(`${s.id}'s target threw (${mode}, events ${eventsView ? 'big' : 'not big'}): ${(err as Error).message}`); }
      finally { state.eventsView = was; domMode = 'none'; }
    }
  }
}

// ============================================================
// 3. DO IT FOR ME, step by step
// ============================================================
/** Each lesson's project as its last Do it for me leaves it (played in 6). */
const ends = new Map<string, Project>();
/** What each lesson asked of the editor beyond the project. */
const askedBy = new Map<string, string[]>();

for (const d of NEW) {
  const t = d.tutorial;
  await test(`${t.id}: every step, done for the maker, passes; never refused; the project stays valid`, () => {
    openFresh(t.id);
    assert.equal(state.project.tutorial?.id, t.id, 'its own project is open');
    assert.equal(records().active?.tut, t.id, 'its run is the Academy’s');
    for (const s of stepsOf(t)) {
      targetsNow(s, t.id);
      const seen = sinceNow();
      if (s.when && !s.when(ctxOf(seen))) continue;
      const isPlay = /\bPlay\b/.test(s.say) && typeof s.where === 'function' && s.id.endsWith('-play');
      if (isPlay) {
        editorHooks.play();
        const watch: Record<string, unknown> = {};
        assert.equal(s.check!(ctxOf(watch)), false, `${s.id}: passed before anything happened in the game`);
        assert.equal(s.check!(ctxOf(watch)), false, `${s.id}: passed before anything happened in the game (read again)`);
        const said = s.doIt!(ctxOf(seen));
        assert.ok(said.length > 5, `${s.id}: says what it did`);
        assert.equal(s.check!(ctxOf(watch)), true, `${s.id}: what Do it for me made happen is what it waits for`);
        editorHooks.stop();
        const seen2 = sinceNow();
        assert.equal(s.check!(ctxOf(seen2)), false, `${s.id}: passed in the editor`);
        s.doIt!(ctxOf(seen2));
        assert.ok(playWatch.game, `${s.id}: Do it for me pressed ▶ Play`);
        assert.equal(s.check!(ctxOf(seen2)), true, `${s.id}: passed after Do it for me from the editor`);
        editorHooks.stop();
        continue;
      }
      assert.equal(s.check!(ctxOf(seen)), false, `${s.id}: already done when it's reached`);
      const said = s.doIt!(ctxOf(seen));
      assert.ok(said.length > 5 && !/couldn/i.test(said), `${s.id}: says what it did (${said})`);
      assert.equal(s.check!(ctxOf(seen)), true, `${s.id}: its check passes after Do it for me`);
      valid(state.project, `${t.id} after ${s.id}`);
      const before = JSON.stringify(state.project);
      const askedBefore = asked.length;
      s.doIt!(ctxOf(seen));
      assert.equal(JSON.stringify(state.project), before, `${s.id}: Do it for me twice changes nothing more`);
      assert.deepEqual(asked.slice(askedBefore).filter((a) => !a.startsWith('closeEditor') && a !== 'askForCoins'), [], `${s.id}: done again, it asks nothing more of the editor`);
      assert.equal(s.check!(ctxOf(seen)), true, `${s.id}: still passed`);
      targetsNow(s, t.id);
    }
    valid(state.project, `${t.id} at its end`);
    ends.set(t.id, structuredClone(state.project));
    askedBy.set(t.id, asked.slice());
  });
}

await test('what the lessons asked of the editor beyond the project: the command editor, My Library, the 🧭', () => {
  assert.deepEqual(askedBy.get('lesson-say-it'), []);
  assert.deepEqual(askedBy.get('lesson-mechanic'), [], 'a mechanic saved for the maker: the game only (no My Library)');
  assert.deepEqual(askedBy.get('lesson-check'), []);
  const cmd = askedBy.get('lesson-command') ?? [];
  assert.equal(cmd.filter((a) => a === 'openEditor:Pop').length, 1, `the command editor opened on 🧩 Pop once (${cmd.join(', ')})`);
  assert.equal(cmd.filter((a) => a === 'keep:Pop:pop for {amount}').length, 1, 'the command kept in My Library once, with its phrase');
  assert.ok(cmd.includes('closeEditor'), 'the editor closed once its phrase was given');
  assert.deepEqual((askedBy.get('lesson-assistant') ?? []).filter((a) => a === 'askForCoins').length >= 1, true, 'the 🧭 asked for coins');
});

await test('every target worked out, at every step, is the editor’s', () => {
  const problems: string[] = [];
  for (const [id, sels] of worked) {
    const w = projectWords(tutorialOf(id).start());
    for (const sel of sels) problems.push(...selectorProblems(sel, w).map((p) => `${id}: ${p}`));
  }
  const n = [...worked.values()].reduce((k, s) => k + s.size, 0);
  assert.ok(worked.size === NEW.length && n >= 25, `the targets were worked out (${n}, in ${worked.size} lessons)`);
  assert.deepEqual(problems, []);
});

// ============================================================
// 4. WHAT THE MAKER REALLY DOES
// ============================================================
/** What Say it makes of a sentence, here (its best reading's changes; null: none, or a question). */
function said(text: string, here: Parameters<typeof sayHere.sayNow>[1]): { ops: Op[]; used: string[]; said: string } | null {
  const a = sayHere.sayNow(text, here);
  if (a.kind !== 'readings' || !a.readings.length) return null;
  const r = a.readings[0];
  return { ops: sayHere.readingOps(r), used: r.used, said: r.said };
}
/** Changes made to the project open, as the editor makes them (refused: the test fails). */
function make(ops: Op[], what: string) {
  const res = applyOps(state.project, ops, { room: state.roomId });
  assert.ok(res.ok, `${what}: ${res.ok ? '' : res.problem}`);
}

await test('💬 Say it: “place 3 coins” over the room, “when tapped add 1 to the score” in a coin’s events — Say it’s own reading', () => {
  openFresh('lesson-say-it');
  const place = said('place 3 coins', { where: 'room', room: state.roomId });
  assert.ok(place, 'Say it reads “place 3 coins”');
  assert.equal(stepOf('lesson-say-it', 'ls-place').check!(ctx()), false);
  make(place!.ops, 'place 3 coins');
  assert.equal(stepOf('lesson-say-it', 'ls-place').check!(ctx()), true, 'its copies count');
  const coin = node('Coin');
  const tap = said('when tapped add 1 to the score', { where: 'events', node: coin.id, room: state.roomId });
  assert.ok(tap && /When this is tapped/.test(tap.said), `Say it reads it as the tap event (${tap?.said})`);
  make(tap!.ops, 'when tapped add 1 to the score');
  assert.equal(stepOf('lesson-say-it', 'ls-say').check!(ctx()), true);
  // (said over the room with the piggy picked, it would go in the piggy: not the coin's)
  openFresh('lesson-say-it');
  make(said('place 3 coins', { where: 'room', room: state.roomId })!.ops, 'place 3 coins');
  make(said('when tapped add 1 to the score', { where: 'room', node: node('Piggy').id, room: state.roomId })!.ops, 'said for the piggy');
  assert.equal(stepOf('lesson-say-it', 'ls-say').check!(ctx()), false, 'the piggy’s tap isn’t the coin’s');
  // (what its card says it understands: “make the coin red”, and a line of code in a coin's events)
  assert.ok(said('make the coin red', { where: 'room', room: state.roomId }), 'make the coin red');
  const gml = said('score += 5', { where: 'events', node: node('Coin').id, room: state.roomId });
  assert.ok(gml && gml.used.includes('gml'), 'score += 5 read as code');
});

await test('🧩 Save as mechanic: the save sheet’s own mechanic is the lesson’s; 📋 Copied passes, Not now and one event don’t', () => {
  openFresh('lesson-mechanic');
  // (the sheet's way: saveSheet.ts's draft, as it opens, kept as it is)
  const bee = node('Bee');
  const at = bee.events.map((_, i) => i);
  const draft = saveSheet.saveDraft(bee, at, state.project, MECHANICS, 'Buzz about');
  assert.equal(draft.how, 'copied', 'it starts at 📋 Copied');
  const ready = saveSheet.prepareSave(draft, bee, state.project, MECHANICS, []);
  assert.ok('def' in ready, 'it can be kept');
  const sheetDef = (ready as { def: MechanicDef }).def;
  // (the lesson's way, on a fresh copy)
  const lessonDef = (() => { openFresh('lesson-mechanic'); return mechMod.saveGroupAsMechanic('Bee', 'Buzz about')!; })();
  assert.deepEqual(JSON.parse(JSON.stringify(lessonDef)), JSON.parse(JSON.stringify(sheetDef)), 'the same mechanic: its id, values and events');
  // the sheet's changes, made: the step passes
  openFresh('lesson-mechanic');
  const bee2 = node('Bee');
  make(saveSheet.saveOps(bee2, at, sheetDef, draft.how), 'the sheet’s changes');
  assert.equal(stepOf('lesson-mechanic', 'lm-save').check!(ctx()), true);
  // ＋ Use a mechanic › Buzz about › 📋 Copied (the card's own change)
  assert.equal(stepOf('lesson-mechanic', 'lm-use').check!(ctx()), false);
  make(mxCard.CARD_OPS.use(node('Butterfly'), mechMod.mechanicNamed(state.project, 'Buzz about')!, false), 'the card’s ＋ Use');
  assert.equal(stepOf('lesson-mechanic', 'lm-use').check!(ctx()), true);
  // 🔗 linked counts too
  openFresh('lesson-mechanic');
  mechMod.saveGroupAsMechanic('Bee', 'Buzz about');
  make(mxCard.CARD_OPS.use(node('Butterfly'), mechMod.mechanicNamed(state.project, 'Buzz about')!, true), 'linked');
  assert.equal(stepOf('lesson-mechanic', 'lm-use').check!(ctx()), true, 'a linked use');
  // Not now: kept in My Library only -- the game hasn't it (the step says 📋 Copied)
  openFresh('lesson-mechanic');
  make(saveSheet.saveOps(node('Bee'), at, sheetDef, 'none'), 'not now');
  assert.equal(stepOf('lesson-mechanic', 'lm-save').check!(ctx()), false, 'not now: not in the game');
  // an event's own ⋯ › 🧩 Save as mechanic: one event of the two
  const one = saveSheet.saveDraft(node('Bee'), [1], state.project, MECHANICS);
  const oneDef = (saveSheet.prepareSave(one, node('Bee'), state.project, MECHANICS, []) as { def: MechanicDef }).def;
  make(saveSheet.saveOps(node('Bee'), [1], oneDef, 'copied'), 'one event');
  assert.equal(stepOf('lesson-mechanic', 'lm-save').check!(ctx()), false, 'one event isn’t the group');
});

await test('🗣 Your own command: saved with its tick, its phrase, then “when tapped pop for 5” said with the fly picked', () => {
  openFresh('lesson-command');
  const frog = node('Frog');
  const draft = saveSheet.saveDraft(frog, [0], state.project, MECHANICS, 'Pop');
  draft.command = true;
  const def = (saveSheet.prepareSave(draft, frog, state.project, MECHANICS, []) as { def: MechanicDef }).def;
  make(saveSheet.saveOps(frog, draft.at, def, draft.how), 'saved');
  assert.equal(stepOf('lesson-command', 'lc-save').check!(ctx()), true);
  // its first phrase as the command editor starts it -- what the hint says
  assert.equal(cmdEditor.starterPhrase(def), 'pop {amount}');
  // its phrase made, 💾 kept: Say it is handed what My Library keeps
  const phrase = stepOf('lesson-command', 'lc-phrase');
  assert.equal(phrase.check!(ctx()), false);
  const cmd = cmdEditor.withPhrases(cmdEditor.asCommand(def), ['pop for {amount}']);
  assert.deepEqual(MECHANICS.checkMechanic(cmd).filter((x) => !x.startsWith('⚠')), [], 'a sound command');
  sayHere.setCommands([cmdEditor.withOn(cmd, false)]);
  assert.equal(phrase.check!(ctx()), false, 'switched off: Say it doesn’t read it');
  sayHere.setCommands([cmd]);
  assert.equal(phrase.check!(ctx()), true);
  // said with the fly picked: the command's blocks in the fly's tap event, its amount 5
  const fly = node('Fly');
  const r = said('when tapped pop for 5', { where: 'room', node: fly.id, room: state.roomId });
  assert.ok(r && r.used.some((u) => u.includes('command/')), `read as the command (${r?.said})`);
  assert.equal(stepOf('lesson-command', 'lc-say').check!(ctx()), false);
  make(r!.ops, 'when tapped pop for 5');
  assert.equal(stepOf('lesson-command', 'lc-say').check!(ctx()), true);
  assert.equal(fly.events.find((e) => e.type === 'tapSelf')!.actions.find((a) => a.block === 'addScore')!.args.amount, 5);
  // the phrase left as it starts reads the same sentence; its try-next too
  sayHere.setCommands([cmdEditor.asCommand(def)]);
  assert.ok(said('when tapped pop for 5', { where: 'room', node: fly.id, room: state.roomId })?.used.some((u) => u.includes('command/')), 'pop {amount} hears it too');
  sayHere.setCommands([cmd]);
  const next = said('every 2 seconds pop for 1', { where: 'room', node: frog.id, room: state.roomId });
  assert.ok(next && next.used.some((u) => u.includes('command/')) && next.ops.some((o) => o.op === 'event.ensure' && o.event.type === 'timer'), `its try-next: ${next?.said}`);
  // the lesson's Do it for me puts in what the command does
  openFresh('lesson-command');
  const steps = stepsOf(tutorialOf('lesson-command'));
  for (const s of steps.slice(0, 4)) s.doIt!(ctx());
  const tapped = node('Fly').events.find((e) => e.type === 'tapSelf')!;
  assert.deepEqual(tapped.actions.map((a) => [a.block, a.args]), r!.ops.filter((o) => o.op === 'block.add').map((o) => [(o as { block: string }).block, (o as { args: unknown }).args]), 'the same blocks Say it makes');
});

await test('🧭 The assistant: its own workflow answered as the lesson says — 🤝 With me, ⚡ For me, 🎓 Teach me', () => {
  const def = WORKFLOW_API.workflows().find((w) => w.id === 'pf.collectibles')!;
  assert.equal(findWorkflows('coins to collect')[0]?.def.id, 'pf.collectibles', '“coins to collect” is its workflow');
  assert.equal(findWorkflows('add health')[0]?.def.id, 'pf.health-damage', 'the try-next’s');
  for (const mode of ['with', 'for', 'teach'] as const) {
    openFresh('lesson-assistant');
    const ask = stepOf('lesson-assistant', 'la-ask'), answer = stepOf('lesson-assistant', 'la-answer');
    const wfRun = WORKFLOW_API.startRun(def, mode, state.project, {});
    if (mode === 'for') {
      // ⚡ For me asks only what it must -- here nothing: all of it at once (👀 Review changes, ✓ Apply)
      assert.equal(WORKFLOW_API.asking(wfRun, def, state.project), null, 'for me: no questions');
      assert.equal(ask.check!(ctx()), false);
      make(WORKFLOW_API.remainingOps(wfRun, def, state.project).ops, 'all of it at once');
      assert.equal(ask.check!(ctx()), true, 'for me: a Coin');
      assert.equal(answer.check!(ctx()), true, 'for me: collectible, placed');
      assert.equal(usesOf(node('Coin')).find((u) => u.id === 'collectible')!.settings?.by ?? '', '', 'picked up by the player: the bear, the one playable');
      continue;
    }
    // What's collected? ＋ Coin (new)
    const q1 = WORKFLOW_API.asking(wfRun, def, state.project)!;
    const coin = q1.options.find((o) => /coin/i.test(o.label))!;
    assert.ok(coin && /＋ Coin/.test(coin.label), `its new Coin offered (${q1.options.map((o) => o.label).join(', ')})`);
    const r1 = WORKFLOW_API.answer(wfRun, def, state.project, coin.value);
    assert.ok(r1.ok);
    if (mode === 'with') { make(r1.ops, 'Coin'); assert.equal(ask.check!(ctx()), true, 'with me: the Coin, made as it’s answered'); }
    // Who picks up a Coin? the 🐻 Bear; the rest ⏭ Skip
    const q2 = WORKFLOW_API.asking(wfRun, def, state.project)!;
    const bear = q2.options.find((o) => /bear/i.test(o.label))!;
    assert.ok(bear, 'the bear offered');
    const r2 = WORKFLOW_API.answer(wfRun, def, state.project, bear.value);
    if (mode === 'with' && r2.ok) make(r2.ops, 'Bear');
    for (let k = 0; k < 8 && WORKFLOW_API.asking(wfRun, def, state.project); k++) {
      const rs = WORKFLOW_API.skip(wfRun, def, state.project);
      assert.ok(rs.ok);
      if (mode === 'with') make(rs.ops, 'skipped');
    }
    if (mode === 'teach') for (const part of readyParts(wfRun, def, state.project)) make(part.ops, `🪄 ${part.title}`);
    assert.equal(ask.check!(ctx()), true, `${mode}: a Coin`);
    assert.equal(answer.check!(ctx()), true, `${mode}: collectible, placed`);
    const c = node('Coin');
    assert.equal(usesOf(c).find((u) => u.id === 'collectible')!.settings?.by, 'Bear', `${mode}: picked up by the bear`);
    // (and the lesson's Do it for me makes the same)
    const made = JSON.stringify(state.project.objects.map((o) => [o.name, o.sprite, o.behaviours]));
    openFresh('lesson-assistant');
    ask.doIt!(ctx()); answer.doIt!(ctx());
    assert.equal(JSON.stringify(state.project.objects.map((o) => [o.name, o.sprite, o.behaviours])), made, `${mode}: the lesson’s Do it for me makes what the workflow makes`);
  }
  // (a Coin and nothing else: not yet)
  openFresh('lesson-assistant');
  stepOf('lesson-assistant', 'la-ask').doIt!(ctx());
  assert.equal(stepOf('lesson-assistant', 'la-answer').check!(ctx()), false, 'a Coin alone');
  assert.equal(state.project.rooms![0].scene.length, 1, 'its first step places none');
});

await test('🩺 Check my game: the start’s one ⛔ is “Rok”; the checker’s fix and a fix by hand pass; “rock” doesn’t', () => {
  openFresh('lesson-check');
  const issues = checkMod.missingNodes(state.project);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].level, 'error');
  assert.ok(/Rok/.test(issues[0].text) && /Rock/.test(issues[0].text), issues[0].text);
  assert.equal(issues[0].fix?.label, '✏️ Use Rock', 'its fix is what the lesson says');
  assert.equal(CHECKER.checkProject(state.project).filter((i) => i.level === 'error').length, 1, 'its only ⛔');
  const fix = stepOf('lesson-check', 'lk-fix');
  make(issues[0].fix!.ops!, 'the checker’s fix');
  assert.equal(fix.check!(ctx()), true);
  assert.ok(CHECKER.checkProject(state.project).some((i) => i.fix?.label === '🏁 Set up win & lose'), 'its try-next is a 💡 the checker gives');
  // by hand: the block's box
  openFresh('lesson-check');
  node('Volcano').events[0].actions[0].args.object = 'Rock';
  assert.equal(fix.check!(ctx()), true, 'Rock typed in the block');
  node('Volcano').events[0].actions[0].args.object = 'rock';
  assert.equal(fix.check!(ctx()), false, 'names match exactly: rock isn’t Rock');
});

// ============================================================
// 5. DOORS: what each step points at, with just some controls on the screen
// ============================================================
await test('the steps point at the right control as things open (a box, a sheet, a menu, a choice)', () => {
  const { SEL, markSel, traySel } = kit;
  const { SAY_SEL, APPLY_SEL, SHEET_CLOSE } = sayItMod;
  const { MECH_SEL } = mechMod;
  const { CMD_SEL } = cmdMod;
  const { ASSIST_SEL } = asstMod;
  const { CHECK_SEL } = checkMod;
  try {
    // 💬 place 3 coins: 💬, its box, its reading once it's typed, ✓ Apply
    openFresh('lesson-say-it');
    const place = stepOf('lesson-say-it', 'ls-place');
    assert.equal(targetOf(place), SAY_SEL.fab);
    onScreenNow({ [`${SAY_SEL.room} ${SAY_SEL.input}`]: '' });
    assert.equal(targetOf(place), `${SAY_SEL.room} ${SAY_SEL.input}`);
    onScreenNow({ [`${SAY_SEL.room} ${SAY_SEL.input}`]: 'place 3 coins', [`${SAY_SEL.room} ${SAY_SEL.reading}`]: 'Place 3 Coin in the room.' });
    assert.equal(targetOf(place), `${SAY_SEL.room} ${SAY_SEL.reading}`);
    onScreenNow({ '[data-role="ops-apply"]': '✓ Apply it' });
    assert.equal(targetOf(place), APPLY_SEL);
    state.eventsView = true;
    onScreenNow({ [SEL.evBack]: '' });
    assert.equal(targetOf(place), SEL.evBack, 'the events big: ‹ back to the room first');
    state.eventsView = false;
    // ... and in the coin's events: its own box
    kit.showEventsOf('Coin');
    const say = stepOf('lesson-say-it', 'ls-say');
    onScreenNow({ [`${SAY_SEL.events} ${SAY_SEL.input}`]: 'when tapped add 1 to the score', [`${SAY_SEL.events} ${SAY_SEL.reading}`]: '' });
    assert.equal(targetOf(say), `${SAY_SEL.events} ${SAY_SEL.reading}`);
    state.eventsView = false;

    // 🧩 a group's ⋯, its menu's 🧩 Save as mechanic (not an event's own), the sheet's 💾
    openFresh('lesson-mechanic');
    kit.showEventsOf('Bee');
    const save = stepOf('lesson-mechanic', 'lm-save');
    onScreenNow({ [MECH_SEL.groupMore]: '⋯' });
    assert.equal(targetOf(save), MECH_SEL.groupMore);
    onScreenNow({ [SEL.menu]: '', [SEL.menuItem]: '🧩 Save as mechanic (reuse it in any node or game)' });
    assert.equal(targetOf(save), markSel('mechanic'));
    onScreenNow({ [SEL.menu]: '', [SEL.menuItem]: '🧩 Save as mechanic' });
    assert.notEqual(targetOf(save), markSel('mechanic'), 'an event’s own ⋯ › 🧩 Save as mechanic isn’t the group’s');
    onScreenNow({ [MECH_SEL.save]: '💾 Save mechanic', [MECH_SEL.commandTick]: '' });
    assert.equal(targetOf(save), MECH_SEL.save, 'no tick wanted here');
    state.eventsView = false;
    // the butterfly's 🧩 Mechanics card: ＋ Use, the picker's Buzz about, 📋 Copied
    mechMod.saveGroupAsMechanic('Bee', 'Buzz about');
    kit.pickCopy('Butterfly');
    const use = stepOf('lesson-mechanic', 'lm-use');
    onScreenNow({ [MECH_SEL.use]: '＋ Use a mechanic' });
    assert.equal(targetOf(use), MECH_SEL.use);
    onScreenNow({ [MECH_SEL.find]: '', '.mx-pick[data-id="mine.buzz-about"]': 'Buzz about' });
    assert.equal(targetOf(use), `.mx-pick[data-id="mine.buzz-about"] || ${MECH_SEL.find}`);
    onScreenNow({ [MECH_SEL.copied]: '📋 Copied' });
    assert.equal(targetOf(use), MECH_SEL.copied);

    // 🗣 the tick first, then 💾; the command editor's phrase, then 💾 once it says pop for {amount}
    openFresh('lesson-command');
    kit.showEventsOf('Frog');
    const cSave = stepOf('lesson-command', 'lc-save');
    onScreenNow({ [MECH_SEL.save]: '', [MECH_SEL.commandTick]: '', [MECH_SEL.commandBox]: { checked: false } });
    assert.equal(targetOf(cSave), MECH_SEL.commandTick, 'its tick first');
    onScreenNow({ [MECH_SEL.save]: '', [MECH_SEL.commandTick]: '', [MECH_SEL.commandBox]: { checked: true } });
    assert.equal(targetOf(cSave), MECH_SEL.save, 'ticked: 💾');
    const cPhrase = stepOf('lesson-command', 'lc-phrase');
    onScreenNow({ [CMD_SEL.editor]: '', [CMD_SEL.phrase]: { value: 'pop {amount}' }, [CMD_SEL.save]: '' });
    assert.equal(targetOf(cPhrase), CMD_SEL.phrase);
    onScreenNow({ [CMD_SEL.editor]: '', [CMD_SEL.phrase]: { value: 'pop for {amount}' }, [CMD_SEL.save]: '' });
    assert.equal(targetOf(cPhrase), CMD_SEL.save);
    // (no editor open: a 💬 button on the frog's card, when the editor has one -- else the save again, ticked)
    onScreenNow({ [`${MECH_SEL.card} .mx-item button`]: '💬 Say it command' });
    assert.equal(targetOf(cPhrase), markSel('command'));
    onScreenNow({ [`${MECH_SEL.card} .mx-item button`]: '🗑 Take off', [MECH_SEL.groupMore]: '' });
    assert.equal(targetOf(cPhrase), MECH_SEL.groupMore);
    state.eventsView = false;
    // then the fly: picked first, then 💬
    const cSay = stepOf('lesson-command', 'lc-say');
    onScreenNow({ [CMD_SEL.editor]: '', [CMD_SEL.close]: 'Close' });
    assert.equal(targetOf(cSay), CMD_SEL.close, 'the command editor left open: Close');
    state.selectedObjectId = node('Frog').id;
    onScreenNow({ [traySel('Fly')]: '' });
    assert.equal(targetOf(cSay), traySel('Fly'), 'the fly first');
    kit.pickCopy('Fly');
    onScreenNow({ [`${SAY_SEL.room} ${SAY_SEL.input}`]: 'when tapped pop for 5', [`${SAY_SEL.room} ${SAY_SEL.reading}`]: '' });
    assert.equal(targetOf(cSay), `${SAY_SEL.room} ${SAY_SEL.reading}`);

    // 🧭 🧭, its pill, Coins to collect, ＋ Coin (new), the bear, ⏭ Skip, ↘ upright
    openFresh('lesson-assistant');
    const ask = stepOf('lesson-assistant', 'la-ask');
    assert.equal(targetOf(ask), ASSIST_SEL.fab);
    onScreenNow({ [ASSIST_SEL.pill]: '🧭' });
    assert.equal(targetOf(ask), ASSIST_SEL.pill, 'minimised: its pill');
    onScreenNow({ [ASSIST_SEL.open]: '', [ASSIST_SEL.chip]: 'Coins to collect', [ASSIST_SEL.input]: '' });
    assert.equal(targetOf(ask), markSel('coins'));
    onScreenNow({ [ASSIST_SEL.open]: '', [ASSIST_SEL.input]: '' });
    assert.equal(targetOf(ask), ASSIST_SEL.input, 'no chip (a conversation already): type it');
    onScreenNow({ [ASSIST_SEL.open]: '', [ASSIST_SEL.choice]: { words: '＋ Coin (new)', attrs: { 'data-choice': cid('wf.opt', 'item', JSON.stringify('Coin')) } } });
    assert.equal(targetOf(ask), markSel('la-item'));
    const answer = stepOf('lesson-assistant', 'la-answer');
    onScreenNow({ [ASSIST_SEL.open]: '', [ASSIST_SEL.choice]: { words: 'Bear', attrs: { 'data-choice': cid('wf.opt', 'by', JSON.stringify('Bear')) } } });
    assert.equal(targetOf(answer), markSel('la-by'));
    onScreenNow({ [ASSIST_SEL.open]: '', [ASSIST_SEL.choice]: { words: '⏭ Skip (1)', attrs: { 'data-choice': cid('wf.skip', 'points') } } });
    assert.equal(targetOf(answer), markSel('la-next'));
    onScreenNow({ [ASSIST_SEL.open]: '', [ASSIST_SEL.choice]: { words: '⏭ Skip (1)', attrs: { 'data-choice': cid('wf.skip', 'points') } }, '[data-role="ops-apply"]': '' });
    assert.equal(targetOf(answer), APPLY_SEL, '👀 asking first');
    const see = stepOf('lesson-assistant', 'la-see');
    upright = true;
    onScreenNow({ [ASSIST_SEL.open]: '', [ASSIST_SEL.min]: '↘' });
    assert.equal(targetOf(see), ASSIST_SEL.min, 'upright: ↘ the sheet down first');
    upright = false;

    // 🩺 ⚙️ Game › 🩺, its fix, ✓ Apply; ■ Stop while playing; the sheet's ✕ before the events
    openFresh('lesson-check');
    const fix = stepOf('lesson-check', 'lk-fix');
    assert.equal(targetOf(fix), CHECK_SEL.open);
    onScreenNow({ [CHECK_SEL.sheet]: '', [CHECK_SEL.fix]: '✏️ Use Rock' });
    assert.equal(targetOf(fix), CHECK_SEL.fix);
    assert.equal(typeof fix.where === 'function' ? fix.where(ctx()) : fix.where, 'sheet');
    editorHooks.play();
    assert.equal(targetOf(fix), CHECK_SEL.stop, 'playing: ■ Stop first');
    editorHooks.stop();
    const look = stepOf('lesson-check', 'lk-look');
    onScreenNow({ [CHECK_SEL.sheet]: '', [SHEET_CLOSE]: '✕' });
    assert.equal(targetOf(look), SHEET_CLOSE, 'its sheet closed first');
  } finally {
    domMode = 'none';
    upright = false;
    state.eventsView = false;
    editorHooks.stop();
  }
});

// ============================================================
// 6. PLAYED: each lesson's end in runtime.ts's own Game
// ============================================================
// (its page stood in for: nothing drawn, no sound -- scripts/test-rules.mts's way -- swapped in only while a game runs)
const stub: any = new Proxy(function () {}, {
  get(_t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k === 'then') return undefined; if (k === Symbol.iterator) return function* () {}; if (k === 'length') return 0; return stub; },
  apply() { return stub; }, construct() { return stub; }, set() { return true; }, has() { return false; },
});
async function withStubPage<T>(fn: () => T | Promise<T>): Promise<T> {
  const kept = { window: g.window, document: g.document, Image: g.Image, matchMedia: g.matchMedia };
  g.window = stub; g.document = stub; g.Image = function () { return stub; }; g.matchMedia = () => ({ matches: false });
  const warn = console.warn;
  console.warn = () => {};
  try { return await fn(); } finally { Object.assign(g, kept); console.warn = warn; }
}
const rt = await withStubPage(() => import('../src/runtime.ts'));
/** A game played: its project (a copy), stepped by its own update(); errors it logs kept. */
function play(p: Project) {
  const project = structuredClone(p);
  project.name = `lessons2 test ${Math.random()}`;
  project.settings.silentSound = false;
  const errors: string[] = [];
  const game: any = new rt.Game(project, stub, { onLog: (msg: string, kind: string) => { if (kind === 'error') errors.push(msg); } });
  return {
    g: game, errors,
    step: (n = 1) => { for (let i = 0; i < n; i++) { game.dt = 1 / 60; game.realDt = 1 / 60; game.update(); } },
    tap: (i: any) => { game.tapped = { x: i.cx, y: i.cy, sx: i.cx, sy: i.cy }; },
  };
}

await test('played: each lesson’s end does what its last step says', async () => {
  assert.equal(ends.size, NEW.length, 'every lesson ran to its end');
  await withStubPage(() => {
    // 💬 3 coins; one tapped scores
    let G = play(ends.get('lesson-say-it')!);
    G.step(2);
    assert.equal(G.g.count('Coin'), 3);
    G.tap(G.g.all('Coin')[0]); G.step(1);
    assert.equal(G.g.score, 1, 'a coin tapped: a point');
    G.step(30);
    assert.deepEqual(G.errors, []);
    // 🧩 the butterfly buzzes about, as the bee does
    G = play(ends.get('lesson-mechanic')!);
    G.step(1);
    const b0 = { ...G.g.all('Butterfly')[0] }, e0 = { ...G.g.all('Bee')[0] };
    G.step(40);
    const b1 = G.g.all('Butterfly')[0], e1 = G.g.all('Bee')[0];
    assert.ok(Math.hypot(b1.x - b0.x, b1.y - b0.y) > 20, 'the butterfly moved');
    assert.ok(Math.hypot(e1.x - e0.x, e1.y - e0.y) > 20, 'the bee still moves');
    assert.deepEqual(G.errors, []);
    // 🗣 the fly pops: 5, and off it jumps; the frog: 10
    G = play(ends.get('lesson-command')!);
    G.step(2);
    const fly = G.g.all('Fly')[0];
    const at = { x: fly.x, y: fly.y };
    G.tap(fly); G.step(1);
    assert.equal(G.g.score, 5, 'the fly tapped: 5');
    assert.ok(fly.x !== at.x || fly.y !== at.y, 'and it jumped');
    G.tap(G.g.all('Frog')[0]); G.step(1);
    assert.equal(G.g.score, 15, 'the frog: 10 more');
    assert.deepEqual(G.errors, []);
    // 🧭 the bear onto a coin: a point, a coin fewer
    G = play(ends.get('lesson-assistant')!);
    G.step(2);
    assert.equal(G.g.count('Coin'), 5);
    const bear = G.g.all('Bear')[0], coin = G.g.all('Coin')[0];
    bear.x = coin.cx - bear.w / 2; bear.y = coin.cy - bear.h / 2;
    G.step(3);
    assert.equal(G.g.score, 1, 'picked up: a point');
    assert.equal(G.g.count('Coin'), 4);
    assert.deepEqual(G.errors, []);
    // 🩺 rocks now -- and none from the start, as it was
    G = play(ends.get('lesson-check')!);
    G.step(120);
    assert.ok(G.g.count('Rock') >= 2, `rocks (${G.g.count('Rock')})`);
    assert.deepEqual(G.errors, []);
    G = play(tutorialOf('lesson-check').start());
    G.step(120);
    assert.equal(G.g.count('Rock'), 0, 'the start, broken: none');
  });
});

// ============================================================
console.log(failures.length ? `${failures.join('\n')}\n\n⏱ lessons2: ${failures.length} failed, ${passed} passed` : `⏱ lessons2: all ${passed} tests passed`);
process.exit(failures.length ? 1 : 0);
