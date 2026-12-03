// scripts/test-lessons.mts
// ------------------------------------------------------------
// ⏱ Tests for the two-minute lessons, without a browser:   npx tsx scripts/test-lessons.mts
//
//  1. WELL FORMED: ids unique (among the tutorials too), 3 to 6 steps each with an id (unique), words, a target, hints,
//     a check and a "Do it for me"; 1 to 3 minutes; what it's listed as says what its tutorial says; its Feature
//     Finder entries exist; lessonsFor / lessonsForEvent / lessonsAbout find them.
//  2. SELECTORS: every selector a lesson points at -- written in its files, and worked out by every step's target
//     with nothing on the screen and with everything on it (a stand-in DOM), at each step of the lesson -- is the
//     editor's: each class is one the source gives an element, each attribute one it sets, each value one it can have
//     (a literal, a template's, or a name in the lesson's own project).
//  3. DO IT FOR ME: each lesson from its start, step by step as the editor would run it (its own project opened, the
//     editor's hooks stood in for): a step isn't done before it's reached; "Do it for me" makes its check pass, and
//     done again changes nothing; the project stays valid -- every block and event known, every placed copy's node
//     there, and every event (a behaviour's too) compiles in the runtime's own wrapper. A ▶ Play step's check is read
//     against a stand-in game: not passed until what it waits for happens, passed once its "Do it for me" makes it.
//  4. PUT ASIDE, GIVEN BACK (a stand-in DOM and IndexedDB, the real engine): the maker's project comes back exactly as
//     it was (an empty one too, a previewed one at its own size), the editor where it was, a tutorial they were in
//     carries on (its card, or its ⏸ pill); a lesson started from another keeps what the first put aside; another
//     project opened over a lesson is kept as a 📸 snapshot; a device that won't keep anything: no lesson, nothing
//     lost; ↺ Again: a fresh project; nothing written in the Academy's 'mine'. With INTEGRATION.md applied (the engine
//     knows `short`): leaving by the engine (↩ Back to my game) gives it back, and finishing keeps no 📂 version.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message.split('\n').join('\n   ')}`); }
}

// ============================================================
// A stand-in browser: just what the editor's state, the Academy and the engine touch
// ============================================================
/** 'none': nothing on the screen (queries find what's really in the stand-in page); 'all': every query finds a shown
 *  element (but the events shown big over everything); a Map: just those selectors are on the screen (with those words). */
let domMode: 'none' | 'all' | Map<string, string> = 'none';
/** Just these on the screen (a selector, and the words in it). */
const onScreenNow = (m: Record<string, string>) => { domMode = new Map(Object.entries(m)); };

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
  addEventListener(t: string, fn: (e: unknown) => void) { (this.listeners[t] ??= []).push(fn); }
  removeEventListener() { /* not needed */ }
  appendChild(n: FakeNode) { n.remove(); n.parent = this; this.children.push(n); return n; }
  append(...ns: (FakeNode | string)[]) { for (const n of ns) this.appendChild(typeof n === 'string' ? new FakeText(n) : n); }
  prepend(...ns: FakeNode[]) { for (const n of ns.reverse()) { n.remove(); n.parent = this; this.children.unshift(n); } }
  replaceChildren(...ns: FakeNode[]) { for (const c of this.children) c.parent = null; this.children = []; this.append(...ns); }
  get textContent(): string { return this.children.map((c) => c.textContent).join(''); }
  set textContent(v: string) { this.replaceChildren(new FakeText(v)); }
  /** (the elements under it) */
  all(): FakeEl[] { return this.children.flatMap((c) => (c instanceof FakeEl ? [c, ...c.all()] : [])); }
  matches(sel: string): boolean {
    // (only what the code here asks of the stand-in page: a compound of classes, ".a.b")
    const m = /^((?:\.[\w-]+)+)$/.exec(sel.trim());
    if (!m) return false;
    const want = m[1].split('.').filter(Boolean);
    return want.every((c) => this.classList.contains(c));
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
/** An element as if shown on the screen (every query, in 'all' mode), with these words in it. */
const shownEl = (words = '') => { const e = new FakeEl('div'); e.shown = true; if (words) e.append(words); return e; };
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
/** Keys the stand-in localStorage refuses to keep (a full or private device). */
const refuse = new Set<string>();
const g = globalThis as Record<string, unknown>;
g.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { if (refuse.has(k)) throw new Error('QuotaExceededError'); store.set(k, String(v)); },
  removeItem: (k: string) => { store.delete(k); },
};
g.Node = FakeNode;
g.document = page;
g.getComputedStyle = () => ({ display: 'block', visibility: 'visible' });
g.requestAnimationFrame = () => 0;
g.cancelAnimationFrame = () => {};
g.window = {
  matchMedia: () => ({ matches: false }),
  // (the editor's half-second autosave and undo step aren't wanted here; the engine's tick runs by hand)
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
  innerWidth: 1000, innerHeight: 700, devicePixelRatio: 1,
};
g.innerWidth = 1000;
g.innerHeight = 700;

// ---------- a stand-in IndexedDB (the Academy's projects put aside, and 📸 snapshots) ----------
type Stores = Map<string, { key?: string; rows: Map<unknown, unknown> }>;
const dbs = new Map<string, Stores>();
/** Make IndexedDB fail (a device that won't keep anything). */
let idbBroken = false;
class FakeRequest { result: unknown; error: unknown = null; onsuccess: ((e: unknown) => void) | null = null; onerror: ((e: unknown) => void) | null = null; onupgradeneeded: ((e: unknown) => void) | null = null; }
const later = (fn: () => void) => setTimeout(fn, 0);
function answer(result: unknown): FakeRequest { const r = new FakeRequest(); r.result = result; later(() => r.onsuccess?.({})); return r; }
g.indexedDB = {
  open(name: string) {
    const req = new FakeRequest();
    later(() => {
      if (idbBroken) { req.error = new Error('no IndexedDB'); req.onerror?.({}); return; }
      let stores = dbs.get(name);
      const fresh = !stores;
      if (!stores) { stores = new Map(); dbs.set(name, stores); }
      const s = stores;
      req.result = {
        objectStoreNames: { contains: (n: string) => s.has(n) },
        createObjectStore: (n: string, opts?: { keyPath?: string }) => { s.set(n, { key: opts?.keyPath, rows: new Map() }); },
        transaction: () => {
          const tx: Record<string, unknown> = { oncomplete: null, onerror: null, onabort: null, error: null };
          tx.objectStore = (n: string) => {
            const st = s.get(n)!;
            return {
              put: (v: unknown, k?: unknown) => { st.rows.set(k ?? (v as Record<string, unknown>)[st.key!], structuredClone(v)); return answer(k); },
              get: (k: unknown) => answer(st.rows.has(k) ? structuredClone(st.rows.get(k)) : undefined),
              delete: (k: unknown) => { st.rows.delete(k); return answer(undefined); },
              getAll: () => answer([...st.rows.values()].map((v) => structuredClone(v))),
            };
          };
          later(() => (tx.oncomplete as ((e: unknown) => void) | null)?.({}));
          return tx;
        },
        close: () => {},
      };
      if (fresh) req.onupgradeneeded?.({});
      req.onsuccess?.({});
    });
    return req;
  },
};
/** What the Academy's database holds under a name ('mine', 'lesson:aside'…). */
const kept = (name: string) => dbs.get('pocketforge-academy')?.get('projects')?.rows.get(name);
/** The 📸 snapshots kept. */
const snaps = () => [...(dbs.get('pocketforge-snapshots')?.get('snaps')?.rows.values() ?? [])] as { name: string; data: string }[];

// ============================================================
// The source (now that the stand-in browser is up)
// ============================================================
const { BLOCK_MAP, EVENT_MAP, eventToCode } = await import('../src/blocks.ts');
const { behaviourEvents } = await import('../src/behaviours/index.ts');
const stateMod = await import('../src/editor/state.ts');
const { state, setProject, changed, startPreview } = stateMod;
const { editorHooks, playWatch } = await import('../src/tutorial/hooks.ts');
const { context } = await import('../src/tutorial/ops.ts');
const engine = await import('../src/tutorial/engine.ts');
const { TUTORIALS, runningTutorial } = engine;
const academy = await import('../src/tutorial/academy.ts');
const { records, updateRecords } = academy;
const lessons = await import('../src/tutorial/lessons/index.ts');
const { LESSONS, LESSON_DEFS, lessonsFor, lessonsForEvent, lessonsAbout, startLesson, giveBack, readAside, inLesson, beforeLesson, leaveLessonFirst } = lessons;
const run = await import('../src/tutorial/lessons/run.ts');
const kit = await import('../src/tutorial/lessons/kit.ts');
const clip = await import('../src/editor/clipboard.ts');
const { FEATURES } = await import('../src/tutorial/finder.ts');
const { bugCatcher, blankProject } = await import('../src/sample.ts');
import type { EventDef, Project } from '../src/types.ts';
import type { Step, Tutorial, TutCtx } from '../src/tutorial/types.ts';

// ---------- the editor's hooks, stood in for (what editor.ts fills in) ----------
let tab: 'room' | 'objects' | 'events' | 'game' = 'room';
editorHooks.showTab = (t) => { if (t === 'events' && state.eventsView) state.eventsView = false; tab = t; };
editorHooks.showEvents = () => { state.eventsView = true; state.tab = 'object'; };
editorHooks.leaveEvents = () => { state.eventsView = false; };
editorHooks.tab = () => tab;
editorHooks.play = () => { playWatch.game = fakeGame(state.project) as never; playWatch.plays++; };
editorHooks.stop = () => { playWatch.game = null; };

// ---------- a stand-in game: the room's copies, score, all / count / spawn ----------
interface FakeInst { name: string; x: number; y: number; w: number; h: number; cx: number; cy: number; dragging: boolean; alive: boolean; vars: Record<string, unknown>; spawnAt(what: string, point?: string, speed?: number): FakeInst | null }
function fakeGame(p: Project) {
  const insts: FakeInst[] = [];
  const game = {
    score: 0,
    all: (name: string) => insts.filter((i) => i.alive && i.name === name),
    count: (name: string) => game.all(name).length,
    spawn: (name: string, x: number, y: number): FakeInst | null => {
      const o = p.objects.find((n) => n.name === name);
      if (!o) return null;
      const i: FakeInst = {
        name, x, y, w: o.sprite.w, h: o.sprite.h, dragging: false, alive: true, vars: {},
        get cx() { return this.x + this.w / 2; }, get cy() { return this.y + this.h / 2; },
        spawnAt(what: string) { return game.spawn(what, this.x + this.w, this.y + this.h / 2); },
      };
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
/** The project as the game would take it: every block and event known, every copy's node there, everything compiling. */
function valid(p: Project, where: string) {
  JSON.parse(JSON.stringify(p));
  for (const o of p.objects) {
    for (const ev of [...behaviourEvents(o), ...o.events]) {
      assert.ok(EVENT_MAP[ev.type], `${where}: ${o.name} has an event of a kind there isn't: ${ev.type}`);
      for (const a of ev.actions) assert.ok(BLOCK_MAP[a.block], `${where}: ${o.name}'s ${ev.type} has a block there isn't: ${a.block}`);
      if (ev.off) continue;
      try { compiles(ev); } catch (err) { throw new Error(`${where}: ${o.name}'s ${ev.type}${ev.param ? ` ${ev.param}` : ''} doesn't compile: ${(err as Error).message}\n${eventToCode(ev)}`); }
    }
  }
  for (const r of p.rooms ?? []) for (const i of r.scene) assert.ok(p.objects.some((o) => o.id === i.objectId), `${where}: a copy in ${r.name} of a node that isn't there`);
}

const tutorialOf = (id: string) => LESSON_DEFS.find((d) => d.entry.id === id)!.tutorial;
const stepsOf = (t: Tutorial): Step[] => t.lessons.flatMap((l) => l.steps);
const ctxOf = (seen: Record<string, unknown>): TutCtx => context(seen);
const sinceNow = (): Record<string, unknown> => ({ __plays: playWatch.plays });
/** Everything a lesson's project names: its nodes' names, its events' settings (a value a selector may take from it). */
const projectWords = (p: Project) => new Set([...p.objects.map((o) => o.name), ...p.objects.flatMap((o) => o.events.map((e) => e.param ?? '')).filter(Boolean)]);
/** Wait for the stand-in database's answers. */
const settle = () => new Promise((r) => setTimeout(r, 5));

// ============================================================
// 1. WELL FORMED
// ============================================================
await test('there are the eight lessons, each registered with the engine once', () => {
  assert.equal(LESSONS.length, 14);
  assert.deepEqual(LESSONS.map((l) => l.id), LESSON_DEFS.map((d) => d.entry.id));
  for (const l of LESSONS) assert.equal(TUTORIALS.filter((t) => t.id === l.id).length, 1, `${l.id} among the tutorials once`);
  const ids = TUTORIALS.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, 'tutorial and lesson ids are all different');
  assert.ok(LESSONS.every((l) => l.id.startsWith('lesson-')), 'lesson ids start with lesson-');
});

for (const d of LESSON_DEFS) {
  const { entry: l, tutorial: t } = d;
  await test(`${l.id}: well formed`, () => {
    assert.ok(l.icon && l.title && l.about, 'an icon, a title and a line on what it teaches');
    assert.ok(l.minutes >= 1 && l.minutes <= 3, `1 to 3 minutes (${l.minutes})`);
    assert.equal(t.id, l.id); assert.equal(t.title, l.title); assert.equal(t.icon, l.icon); assert.equal(t.minutes, l.minutes); assert.equal(t.blurb, l.about);
    assert.ok(['Start', 'Builder', 'Systems', '3D'].includes(t.level));
    assert.equal(t.lessons.length, 1, 'a tutorial of one lesson');
    const steps = stepsOf(t);
    assert.ok(steps.length >= 3 && steps.length <= 6, `3 to 6 steps (${steps.length})`);
    const sids = steps.map((s) => s.id);
    assert.equal(new Set(sids).size, sids.length, 'step ids are all different');
    for (const s of steps) {
      assert.ok(s.say && s.say.length > 10, `${s.id}: what to do`);
      assert.ok(typeof s.check === 'function', `${s.id}: a check`);
      assert.ok(typeof s.doIt === 'function', `${s.id}: a Do it for me`);
      assert.ok(s.target !== undefined, `${s.id}: something to point at`);
      assert.ok((s.hints ?? []).length >= 1, `${s.id}: a hint`);
      assert.ok(!s.optional, `${s.id}: no optional steps in a lesson`);
      assert.ok((s.say.match(/\*\*/g) ?? []).length % 2 === 0, `${s.id}: its **bold** is closed`);
    }
    assert.ok(t.lessons[0].learned.length >= 2, 'what it taught');
    assert.ok(t.recap.length >= 1, 'a try-next');
    assert.equal(typeof (t as Tutorial & { short?: unknown }).short, 'object', 'it gives back what it put aside (short)');
    const p = t.start();
    assert.equal(p.format, 'pocketforge');
    assert.ok(p.objects.length >= 1 && (p.rooms ?? []).length === 1, 'a small project, one room');
    valid(p, `${l.id} as it starts`);
    assert.notEqual(t.start(), t.start(), 'a fresh project each time');
    // (the same each time, but for its pictures' ids: the 🔫 template makes new ones)
    const same = (x: Project) => JSON.stringify(x).replace(/"(assetId|id)":"[a-z0-9]{6}"/g, '"$1":"…"');
    assert.equal(same(t.start()), same(t.start()), 'the same project each time');
  });
  await test(`${l.id}: its Feature Finder entries and event kinds exist`, () => {
    for (const f of [l.feature, ...(l.also ?? [])].filter(Boolean) as string[]) assert.ok(FEATURES.some((x) => x.id === f), `finder entry ${f}`);
    assert.ok(l.feature, 'it teaches a Feature Finder entry');
    for (const e of l.events ?? []) assert.ok(EVENT_MAP[e], `event ${e}`);
    assert.ok(['events', 'behaviours', 'points', 'copies', 'building', '3d'].includes(l.topic), `topic ${l.topic}`);
    assert.ok(lessonsFor(l.feature!).includes(l), 'lessonsFor finds it');
    for (const e of l.events ?? []) assert.ok(lessonsForEvent(e).includes(l), `lessonsForEvent(${e}) finds it`);
    assert.ok(lessonsAbout({ about: l.topic }).includes(l), 'lessonsAbout its topic finds it');
  });
}
await test('lessonsFor / lessonsAbout: the Feature Finder and the events’ 🎓', () => {
  assert.deepEqual(lessonsFor('events').map((l) => l.id), ['lesson-events']);
  assert.deepEqual(lessonsFor('behaviours').map((l) => l.id), ['lesson-draggable', 'lesson-grid']);
  assert.deepEqual(lessonsFor('this-copy').map((l) => l.id), ['lesson-copies']);
  assert.deepEqual(lessonsFor('no-such-thing'), []);
  assert.equal(lessonsAbout({ about: 'events' })[0].id, 'lesson-events');
  assert.ok(lessonsAbout({ event: 'timer' }).some((l) => l.id === 'lesson-timer') && lessonsAbout({ event: 'timer' }).some((l) => l.id === 'lesson-events'), 'an event: its lessons and the one on events');
  for (const f of FEATURES) for (const l of lessonsFor(f.id)) assert.ok(l.feature === f.id || l.also?.includes(f.id));
});

// ============================================================
// 2. SELECTORS: the editor's own
// ============================================================
/** Every file under a folder. */
const filesIn = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? filesIn(p) : [p]; });
const LESSON_DIR = join(ROOT, 'src/tutorial/lessons');
/** The lessons' own step files: they're what's checked, never evidence for themselves. */
const STEP_FILES = new Set(['events.ts', 'draggable.ts', 'gridSnap.ts', 'turret.ts', 'copies.ts', 'tidy.ts', 'finger.ts', 'timer.ts', 'sayIt.ts', 'mechanic.ts', 'command.ts', 'assistant.ts', 'check.ts'].map((f) => join(LESSON_DIR, f)));

/** The string and template literals of some code (comments and regular expressions skipped): a template's parts
 *  split at its ${…}. */
function literals(code: string): { text: string; parts?: string[] }[] {
  const out: { text: string; parts?: string[] }[] = [];
  /** (the last thing before here that isn't a space: a regular expression can follow `(,=:[!&|?{};` or a return) */
  const before = (i: number) => { let j = i - 1; while (j >= 0 && /\s/.test(code[j])) j--; return j < 0 ? '' : code[j]; };
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (ch === '/' && code[i + 1] === '/') { while (i < code.length && code[i] !== '\n') i++; continue; }
    if (ch === '/' && code[i + 1] === '*') { i = code.indexOf('*/', i + 2) + 1; if (i <= 0) break; continue; }
    if (ch === '/' && (/[(,=:[!&|?{};]/.test(before(i)) || /\breturn\s*$/.test(code.slice(Math.max(0, i - 8), i)))) {
      // a regular expression: to its closing / (not one in a [class] or escaped)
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

// the evidence: everything the source says, but selectors and the lessons' step files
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
    // (split into compounds at combinators and commas, outside quotes and brackets)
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
      const rest = c.replace(/(\.[\w-]+)|(#[\w-]+)|(\[[^\]]*\])|(:[\w-]+(\([^)]*\))?)|(^[a-z][a-z0-9]*)/g, (m, cls?: string, id?: string, attr?: string, pseudo?: string) => {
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
      // (a template's ${…} where a whole part of a selector goes: worked out, and checked, by the targets below)
      if (rest.replace(/⟪x⟫/g, '').trim()) out.push(`${sel}: can't read "${rest}"`);
    }
  }
  return out;
}

await test('the selector checker tells a real selector from a made-up one', () => {
  assert.deepEqual(selectorProblems('[data-tut="add-event"]'), []);
  assert.deepEqual(selectorProblems('.stage-bar .bar-btn[aria-label="Behaviours"]'), []);
  assert.deepEqual(selectorProblems('.bh-item[data-behaviour="gridSnap"] [data-setting="drag"] input'), []);
  assert.deepEqual(selectorProblems('[data-tut="event-type:tapSelf"]'), []);
  assert.deepEqual(selectorProblems('[data-tut^="event-type:"]'), []);
  assert.ok(selectorProblems('[data-tut="no-such-control"]').length > 0);
  assert.ok(selectorProblems('.no-such-class').length > 0);
  assert.ok(selectorProblems('[data-nothing="x"]').length > 0);
  assert.ok(selectorProblems('.stage-bar .bar-btn[aria-label="Nope"]').length > 0);
});

await test('every selector written in the lessons’ files is the editor’s', () => {
  const problems: string[] = [];
  let n = 0;
  for (const f of filesIn(LESSON_DIR).filter((x) => x.endsWith('.ts'))) {
    for (const l of literals(readFileSync(f, 'utf8'))) {
      if (!selectorLike(l.text)) continue;
      n++;
      problems.push(...selectorProblems(l.text, new Set(['⟪x⟫'])).map((p) => `${relative(ROOT, f)}: ${p}`));
    }
  }
  assert.ok(n > 40, `found the lessons' selectors (${n})`);
  assert.deepEqual(problems, []);
});

// (each step's target worked out with nothing on the screen and with everything on it, at each step of its lesson --
// before and after "Do it for me" -- so every branch a target takes is seen)
const worked = new Map<string, Set<string>>();
function targetsNow(s: Step, words: Set<string>, lessonId: string) {
  const c = ctxOf(sinceNow());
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
  void words;
}

// ============================================================
// 3. DO IT FOR ME, step by step
// ============================================================
for (const d of LESSON_DEFS) {
  const t = d.tutorial;
  await test(`${t.id}: every step, done for the maker, passes; the project stays valid`, () => {
    playWatch.game = null;
    run.openLessonProject(t);
    assert.equal(state.project.tutorial?.id, t.id, 'its own project is open');
    assert.equal(records().active?.tut, t.id, 'its run is the Academy’s');
    const words = projectWords(state.project);
    for (const s of stepsOf(t)) {
      targetsNow(s, words, t.id);
      const seen = sinceNow();
      if (s.when && !s.when(ctxOf(seen))) continue;
      const isPlay = /\bPlay\b/.test(s.say) && typeof s.where === 'function';
      if (isPlay) {
        // (playing: not passed until what it waits for happens -- then passed by what "Do it for me" makes happen)
        editorHooks.play();
        const watch: Record<string, unknown> = {};
        assert.equal(s.check!(ctxOf(watch)), false, `${s.id}: passed before anything happened in the game`);
        assert.equal(s.check!(ctxOf(watch)), false, `${s.id}: passed before anything happened in the game (read again)`);
        const said = s.doIt!(ctxOf(seen));
        assert.ok(said.length > 5, `${s.id}: says what it did`);
        assert.equal(s.check!(ctxOf(watch)), true, `${s.id}: what Do it for me made happen is what it waits for`);
        assert.equal(s.check!(ctxOf(seen)), true, `${s.id}: passed after Do it for me`);
        // (and from the editor, not playing: it presses ▶ Play itself)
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
      s.doIt!(ctxOf(seen));
      assert.equal(JSON.stringify(state.project), before, `${s.id}: Do it for me twice changes nothing more`);
      targetsNow(s, words, t.id);
    }
    valid(state.project, `${t.id} at its end`);
  });
}

await test('every target worked out, at every step, is the editor’s', () => {
  const problems: string[] = [];
  for (const [id, sels] of worked) {
    const words = projectWords(tutorialOf(id).start());
    for (const sel of sels) problems.push(...selectorProblems(sel, words).map((p) => `${id}: ${p}`));
  }
  const n = [...worked.values()].reduce((k, s) => k + s.size, 0);
  assert.ok(worked.size === LESSONS.length && n > 40, `the targets were worked out (${n}, in ${worked.size} lessons)`);
  assert.deepEqual(problems, []);
});

await test('a lesson’s checks read what the maker really does (not just what Do it for me does)', () => {
  const ctx = () => ctxOf(sinceNow());
  // ⚡ an If added by ＋ Add condition (an If with its End after what the event does) is a condition too
  run.openLessonProject(tutorialOf('lesson-events'));
  const ifStep = stepsOf(tutorialOf('lesson-events')).find((s) => s.id === 'le-if')!;
  state.project.objects[0].events.push({ type: 'tapSelf', actions: [{ block: 'ifThen', args: { what: 'game.score', op: '<', value: 5 } }, { block: 'endIf', args: {} }] });
  assert.equal(ifStep.check!(ctx()), true, 'an If … End if');
  state.project.objects[0].events[0].actions = [{ block: 'addScore', args: { amount: 1 } }];
  assert.equal(ifStep.check!(ctx()), false, 'an action is not a condition');
  // 🔹 a colour of its own that's the node's isn't "its own colour"
  run.openLessonProject(tutorialOf('lesson-copies'));
  const colour = stepsOf(tutorialOf('lesson-copies')).find((s) => s.id === 'lc-colour')!;
  state.project.rooms![0].scene[1].own = { color: '#4da3ff' };
  assert.equal(colour.check!(ctx()), false);
  state.project.rooms![0].scene[1].own = { color: '#ff0000' };
  assert.equal(colour.check!(ctx()), true);
  // 📍 a pivot on the right isn't its ring
  run.openLessonProject(tutorialOf('lesson-turret'));
  const pivot = stepsOf(tutorialOf('lesson-turret')).find((s) => s.id === 'lt-pivot')!;
  const turret = state.project.objects.find((o) => o.name === 'Turret')!;
  (turret.sprite as { pivot?: { x: number; y: number } }).pivot = { x: 1, y: 0.5 };
  assert.equal(pivot.check!(ctx()), false);
  (turret.sprite as { pivot?: { x: number; y: number } }).pivot = { x: 0, y: 0.5 };
  assert.equal(pivot.check!(ctx()), true, '← left middle');
  // ⏱ a range of seconds isn't 0.5
  run.openLessonProject(tutorialOf('lesson-timer'));
  const secs = stepsOf(tutorialOf('lesson-timer')).find((s) => s.id === 'lr-secs')!;
  state.project.objects[0].events.push({ type: 'timer', param: '1', actions: [] });
  assert.equal(secs.check!(ctx()), false);
  state.project.objects[0].events.at(-1)!.param = '0.5';
  assert.equal(secs.check!(ctx()), true);
  // 🧲 the turret lesson's tank: the turret first, on the hull's Turret point, the hull no longer making one
  const p = tutorialOf('lesson-turret').start();
  assert.equal(p.objects[0].name, 'Turret');
  assert.ok(!p.objects.some((o) => o.name === 'Trailer'));
  assert.ok(!p.objects.find((o) => o.name === 'Hull')!.events.some((e) => e.actions.some((a) => a.block === 'spawn')), 'the hull makes no turret');
  assert.ok(p.objects.find((o) => o.name === 'Hull')!.sprite.points?.some((x) => x.name === 'Turret'), 'the hull has its Turret point');
});

await test('a control that can’t be reached now: its door (the toolbar, a ring on the copy, the tray, ‹ back)', () => {
  const { SEL, BAR, traySel, assetSel, markSel, pickCopy } = kit;
  const win = g.window as Record<string, unknown>;
  win.pfEditor = { scene: { screenBox: () => ({ x: 100, y: 80, w: 56, h: 56 }) } };
  try {
    run.openLessonProject(tutorialOf('lesson-draggable'));
    const add = stepsOf(tutorialOf('lesson-draggable'))[0];
    const target = (s: Step = add) => (typeof s.target === 'function' ? s.target(ctxOf(sinceNow())) : s.target);
    // its settings on the screen (a drawer open, the panel at the right): ＋ Add behaviour itself
    onScreenNow({ [SEL.bhAdd]: '' });
    assert.equal(target(), SEL.bhAdd);
    // a drawer that isn't open; nothing picked; the room on the screen: a ring round the crate in the room
    page.body.replaceChildren();
    onScreenNow({ [SEL.scene]: '' });
    assert.equal(target(), SEL.spot);
    const ring = page.body.all().find((e) => e.classList.contains('lesson-spot'));
    assert.ok(ring, 'the ring is laid over the copy');
    assert.equal(ring!.style.pointerEvents, 'none', 'a tap goes through it to the room');
    assert.equal(ring!.style.left, '106px', 'where the copy is on the screen (the room’s canvas at 10, its box at 100, 4 round it)');
    // the crate picked: 🧲 Behaviours on the bar by it -- or 🧰 if that bar is folded
    pickCopy('Crate');
    onScreenNow({ [SEL.scene]: '', [BAR.behaviours]: '' });
    assert.equal(target(), BAR.behaviours);
    onScreenNow({ [SEL.scene]: '', [SEL.barOpen]: '' });
    assert.equal(target(), SEL.barOpen);
    // the room not on the screen (another tab held upright): its card in the tray, or in Assets
    state.selectedInstanceId = null; state.selectedIds = [];
    onScreenNow({ [traySel('Crate')]: '' });
    assert.equal(target(), traySel('Crate'));
    onScreenNow({ [assetSel('Crate')]: '' });
    assert.equal(target(), assetSel('Crate'));
    // the events shown big: ‹ out of them first
    state.eventsView = true;
    onScreenNow({ [SEL.evBack]: '', [SEL.scene]: '' });
    assert.equal(target(), SEL.evBack);
    state.eventsView = false;
    // its picker open (a sheet over everything): the behaviour in it
    onScreenNow({ [SEL.bhPicker]: '', '.bh-pick[data-id="draggable"]': '' });
    assert.equal(target(), '.bh-pick[data-id="draggable"]');

    // 🗂 an event's ⋯: the ⋯, then the item in the menu (found by its words, marked)
    run.openLessonProject(tutorialOf('lesson-tidy'));
    const tidy = stepsOf(tutorialOf('lesson-tidy'));
    showEventsOfNow('Frog');
    onScreenNow({ '.event[data-ev="step"] .ev-more': '' });
    assert.equal(target(tidy[1]), '.event[data-ev="step"] .ev-more');
    onScreenNow({ [SEL.menu]: '', [SEL.menuItem]: '🗂 Put in a group…' });
    assert.equal(target(tidy[1]), markSel('group'));
    onScreenNow({ [SEL.menu]: '', [SEL.menuItem]: '⧉ Duplicate' });
    assert.equal(target(tidy[1]), '.event[data-ev="step"] .ev-more', 'another menu: its ⋯');
    // 📋 copied, then pasted into the fly: ‹ out of the frog's events, the fly's ring, its events, 📋 Paste
    const copy = tidy.find((s) => s.id === 'lt6-copy')!;
    onScreenNow({ [SEL.menu]: '', [SEL.menuItem]: '📋 Copy' });
    assert.equal(target(copy), markSel('copy'));
    onScreenNow({ [SEL.menu]: '', [SEL.menuItem]: '📋 Copy the group' });
    assert.notEqual(target(copy), markSel('copy'), '“📋 Copy the group” isn’t “📋 Copy”');
    clip.copyClip({ kind: 'events', items: [JSON.parse(JSON.stringify(state.project.objects[0].events.find((e) => e.type === 'tapSelf')))], from: 'Frog' });
    onScreenNow({ [SEL.evBack]: '', [SEL.scene]: '' });
    assert.equal(target(copy), SEL.evBack, 'the frog’s events big: ‹ back to the room');
    state.eventsView = false;
    page.body.replaceChildren();
    onScreenNow({ [SEL.scene]: '' });
    assert.equal(target(copy), SEL.spot, 'in the room: the fly');
    pickCopy('Fly');
    onScreenNow({ [SEL.scene]: '', [BAR.events]: '' });
    assert.equal(target(copy), BAR.events, 'the fly picked: ⚡ Events on its bar');
    state.eventsView = true;
    onScreenNow({ [SEL.pasteEvents]: '' });
    assert.equal(target(copy), SEL.pasteEvents, 'the fly’s events: 📋 Paste');
    state.eventsView = false;

    // 🔹 ↺ on the copy that has its own colour: that copy first, if another is picked
    run.openLessonProject(tutorialOf('lesson-copies'));
    const copies = stepsOf(tutorialOf('lesson-copies'));
    copies.slice(0, 4).forEach((s) => s.doIt!(ctxOf(sinceNow())));
    pickCopy('Balloon', 0);
    page.body.replaceChildren();
    onScreenNow({ [SEL.scene]: '' });
    assert.equal(target(copies[4]), SEL.spot, 'the red one, in the room');
    pickCopy('Balloon', 1);
    state.thisCopyOf = state.project.objects[0].id;
    onScreenNow({ [SEL.ownReset]: '' });
    assert.equal(target(copies[4]), SEL.ownReset, 'its ↺');
  } finally {
    domMode = 'none';
    delete win.pfEditor;
    state.eventsView = false;
  }
});
/** (⚡ a node's events big, as ⚡ Events opens them) */
function showEventsOfNow(name: string) { kit.showEventsOf(name); }

// ============================================================
// 4. PUT ASIDE, GIVEN BACK
// ============================================================
const engineSrc = readFileSync(join(ROOT, 'src/tutorial/engine.ts'), 'utf8');
/** INTEGRATION.md applied: the engine knows a lesson (`short`). */
const engineKnows = engineSrc.includes('.short');

/** A maker's project open in the editor, somewhere in it. */
function makersGame(): Project {
  const p = bugCatcher();
  p.name = 'My big game';
  setProject(p);
  state.selectedObjectId = 'spider';
  const room = p.rooms?.[0] ?? (p as Project & { rooms: NonNullable<Project['rooms']> }).rooms[0];
  state.roomId = room.id;
  state.selectedInstanceId = room.scene[2].id;
  state.selectedIds = [room.scene[2].id];
  state.tab = 'code';
  state.tool = 'path';
  state.eventsView = false;
  changed('all');
  return JSON.parse(JSON.stringify(state.project));
}
function resetAll() {
  playWatch.game = null;
  engine.closeTutorial();
  store.clear();
  refuse.clear();
  dbs.clear();
  idbBroken = false;
  page.body.replaceChildren();
}
const pills = () => page.body.all().filter((e) => e.classList.contains('tut-pill'));

await test('put aside and given back: the project as it was, the editor where it was', async () => {
  resetAll();
  const mine = makersGame();
  const at = { node: state.selectedObjectId, copy: state.selectedInstanceId, room: state.roomId };
  assert.equal(await startLesson('lesson-events'), true);
  await settle();
  assert.equal(state.project.tutorial?.id, 'lesson-events', 'the lesson’s project is open');
  assert.equal(inLesson(), 'lesson-events');
  assert.equal(runningTutorial()?.id, 'lesson-events', 'its coach card is up');
  assert.equal(state.tool, 'move'); assert.equal(state.tab, 'object'); assert.equal(state.eventsView, false);
  assert.deepEqual(kept('lesson:aside'), mine, 'the game put aside as it was');
  assert.equal(kept('mine'), undefined, 'the Academy’s own "mine" is never touched');
  assert.equal(readAside()?.hasProject, true);
  // (a step or two done in the lesson)
  for (const s of stepsOf(tutorialOf('lesson-events')).slice(0, 2)) s.doIt!(ctxOf(sinceNow()));
  await giveBack();
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(state.project)), mine, 'the game back exactly as it was');
  assert.equal(state.selectedObjectId, at.node); assert.equal(state.selectedInstanceId, at.copy); assert.equal(state.roomId, at.room);
  assert.equal(state.tab, 'code'); assert.equal(state.tool, 'path'); assert.equal(state.eventsView, false);
  assert.equal(records().active, null, 'no run left');
  assert.equal(readAside(), null, 'nothing left put aside');
  assert.equal(kept('lesson:aside'), undefined, 'its copy gone from the database');
  assert.equal(runningTutorial(), null, 'no coach card');
  assert.equal(inLesson(), null);
});

await test('the events shown big come back shown big', async () => {
  resetAll();
  makersGame();
  state.selectedObjectId = 'ant';
  state.eventsView = true;
  await startLesson('lesson-finger');
  await settle();
  assert.equal(state.eventsView, false, 'the lesson starts in the room');
  await giveBack();
  assert.equal(state.eventsView, true);
  assert.equal(state.selectedObjectId, 'ant');
});

await test('an empty project, and one previewed on another screen, come back as they were', async () => {
  resetAll();
  const empty = blankProject('Nothing yet');
  empty.settings.background = '#123456';
  setProject(empty);
  const was = JSON.parse(JSON.stringify(state.project));
  await startLesson('lesson-timer');
  await settle();
  await giveBack();
  assert.deepEqual(JSON.parse(JSON.stringify(state.project)), was, 'not a new blank one: the same, its name and colour too');
  resetAll();
  const mine = makersGame();
  startPreview('📱 iPhone upright', 430, 932);
  await startLesson('lesson-timer');
  await settle();
  await giveBack();
  assert.equal(state.project.settings.width, mine.settings.width, 'its own width, not the preview’s');
  assert.equal(state.project.settings.height, mine.settings.height);
});

/** A tutorial of the engine's to be in the middle of. */
const TUT: Tutorial = {
  id: 'test-tut', version: 1, title: 'Test', icon: '🧪', blurb: '', minutes: 1, level: 'Start',
  start: () => { const p = blankProject('Test tutorial'); p.objects = [{ id: 'a', name: 'A', sprite: { shape: 'emoji', emoji: '🅰️', color: '#fff', w: 40, h: 40 }, events: [] }]; return p; },
  lessons: [{ id: 'one', title: 'One', learned: ['x'], steps: [{ id: 't1', say: 'Read this.' }, { id: 't2', say: 'And this.' }] }],
  recap: ['x'],
};
if (!TUTORIALS.some((t) => t.id === TUT.id)) TUTORIALS.push(TUT);

await test('a tutorial in progress: put aside with the game, and carries on after', async () => {
  resetAll();
  await engine.startTutorial(TUT);
  await settle();
  const tp = JSON.parse(JSON.stringify(state.project));
  updateRecords((r) => { r.active!.step = 't2'; r.active!.hints = 3; });
  const runWas = JSON.parse(JSON.stringify(records().active));
  assert.equal(runningTutorial()?.id, 'test-tut');
  assert.deepEqual(beforeLesson(records()).active, runWas, 'the Academy sees it as it is');
  await startLesson('lesson-copies');
  await settle();
  assert.equal(runningTutorial()?.id, 'lesson-copies', 'the lesson’s card in place of the tutorial’s');
  assert.deepEqual(beforeLesson(records()).active, runWas, 'the Academy still sees the tutorial in progress');
  assert.deepEqual(kept('lesson:aside'), tp);
  await giveBack();
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(state.project)), tp, 'its project back');
  // (its progress where it was; the engine notes the plays so far at the step it carries on at)
  const progress = (r: typeof runWas) => ({ tut: r.tut, step: r.step, hints: r.hints, assisted: r.assisted, startedAt: r.startedAt, stashed: r.stashed, mode: r.mode });
  assert.deepEqual(progress(records().active!), progress(runWas), 'its progress back, where it was');
  assert.equal(runningTutorial()?.id, 'test-tut', 'its card back');
});

await test('a paused tutorial: its ⏸ pill goes while the lesson runs and comes back with it', async () => {
  resetAll();
  await engine.startTutorial(TUT);
  await settle();
  updateRecords((r) => { r.active!.paused = true; });
  engine.closeTutorial();
  updateRecords((r) => { r.active = { ...r.active!, paused: true }; });
  // (closeTutorial forgets the run: put it back, paused, as ⏸ Pause leaves it)
  const runWas = { tut: 'test-tut', version: 1, step: 't1', seen: {}, hints: 0, assisted: 0, startedAt: 1, stashed: false, mode: 'guided' as const, paused: true };
  updateRecords((r) => { r.active = runWas; });
  engine.resumeOnLoad();
  assert.equal(pills().length, 1, 'its pill is up');
  await startLesson('lesson-draggable');
  await settle();
  assert.equal(pills().length, 0, 'no pill during the lesson');
  await giveBack();
  await settle();
  assert.equal(pills().length, 1, 'its pill is back');
  assert.equal(records().active?.paused, true);
  assert.equal(runningTutorial(), null, 'still paused: no card');
});

await test('a lesson started from another keeps what the first put aside; ↺ Again is a fresh project', async () => {
  resetAll();
  const mine = makersGame();
  await startLesson('lesson-events');
  await settle();
  const first = readAside()!;
  stepsOf(tutorialOf('lesson-events'))[1].doIt!(ctxOf(sinceNow()));
  await startLesson('lesson-grid');
  await settle();
  assert.equal(inLesson(), 'lesson-grid');
  assert.equal(readAside()!.at, first.at, 'the same thing put aside');
  assert.equal(readAside()!.lesson, 'lesson-grid');
  // ↺ again, after a step
  stepsOf(tutorialOf('lesson-grid'))[0].doIt!(ctxOf(sinceNow()));
  assert.ok(state.project.objects[0].behaviours?.some((u) => u.id === 'gridSnap'));
  await run.again(tutorialOf('lesson-grid'));
  assert.ok(!state.project.objects[0].behaviours?.some((u) => u.id === 'gridSnap'), 'a fresh project');
  assert.equal(records().active?.step, stepsOf(tutorialOf('lesson-grid'))[0].id, 'from its first step');
  assert.equal(readAside()!.at, first.at, 'what was put aside still is');
  await giveBack();
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(state.project)), mine);
});

await test('another project opened over a lesson is kept as a 📸 snapshot, and the game comes back', async () => {
  resetAll();
  const mine = makersGame();
  await startLesson('lesson-tidy');
  await settle();
  const other = blankProject('Opened during the lesson');
  other.settings.background = '#abcdef';
  setProject(other);
  assert.equal(inLesson(), null, 'its project isn’t open');
  // (Help › 🎓 › ↩ Bring back my game, or the lesson's own ↩)
  await giveBack();
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(state.project)), mine);
  assert.ok(snaps().some((s) => JSON.parse(s.data).name === 'Opened during the lesson'), 'the other one is a snapshot');
  // and a lesson started in between keeps the first thing put aside, snapshotting the one open
  resetAll();
  const mine2 = makersGame();
  await startLesson('lesson-tidy');
  await settle();
  setProject(other);
  await startLesson('lesson-finger');
  await settle();
  assert.ok(snaps().some((s) => JSON.parse(s.data).name === 'Opened during the lesson'));
  await giveBack();
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(state.project)), mine2, 'the game from before the first lesson');
});

await test('a device that won’t keep it: no lesson, and nothing lost', async () => {
  resetAll();
  const mine = makersGame();
  idbBroken = true;
  assert.equal(await startLesson('lesson-events'), false);
  assert.deepEqual(JSON.parse(JSON.stringify(state.project)), mine, 'still the game');
  assert.equal(readAside(), null);
  idbBroken = false;
  refuse.add('pocketforge-lesson-aside-v1');
  assert.equal(await startLesson('lesson-events'), false);
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(state.project)), mine, 'still the game');
  assert.equal(kept('lesson:aside'), undefined, 'its copy taken back out of the database');
  assert.equal(await startLesson('no-such-lesson'), false);
});

await test('the game couldn’t be read back: it stays put aside, never a blank project over it', async () => {
  resetAll();
  const mine = makersGame();
  await startLesson('lesson-events');
  await settle();
  idbBroken = true;
  await giveBack();
  idbBroken = false;
  assert.ok(readAside(), 'still put aside');
  assert.ok(kept('lesson:aside'), 'still in the database');
  await giveBack();
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(state.project)), mine, 'and given back on the next try');
});

await test('leaveLessonFirst (before a tutorial is started or carried on from Help › 🎓)', async () => {
  resetAll();
  await engine.startTutorial(TUT);
  await settle();
  const runWas = JSON.parse(JSON.stringify(records().active));
  await startLesson('lesson-finger');
  await settle();
  await leaveLessonFirst();
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(records().active)), runWas);
  assert.equal(runningTutorial(), null, 'not brought back on the screen: the Academy does that');
  await leaveLessonFirst();
  assert.deepEqual(JSON.parse(JSON.stringify(records().active)), runWas, 'no lesson: nothing changes');
});

if (engineKnows) {
  await test('INTEGRATION applied: ↩ Back to my game (the engine’s leaveTutorial) gives it back', async () => {
    resetAll();
    const mine = makersGame();
    await startLesson('lesson-events');
    await settle();
    await engine.leaveTutorial(false);
    await settle();
    assert.deepEqual(JSON.parse(JSON.stringify(state.project)), mine);
    assert.equal(readAside(), null);
  });
  await test('INTEGRATION applied: a finished lesson keeps no 📂 version, and its end card offers ↺ Again and ↩ Back', async () => {
    resetAll();
    makersGame();
    await startLesson('lesson-draggable');
    await settle();
    // (the end: its run at its last step's end, the card drawn by the engine)
    updateRecords((r) => { r.active!.step = '__end'; });
    engine.closeTutorial();
    updateRecords((r) => { r.active = { tut: 'lesson-draggable', version: 1, step: stepsOf(tutorialOf('lesson-draggable')).at(-1)!.id, seen: {}, hints: 0, assisted: 0, startedAt: 1, stashed: false, mode: 'guided' }; });
    await engine.resumeTutorial();
    const card = () => page.body.all().find((e) => e.classList.contains('tut-card'))!;
    // Next ▶ (passed) to its end: the step done, then the card's own Next
    const last = stepsOf(tutorialOf('lesson-draggable')).at(-1)!;
    last.doIt!(ctxOf(records().active!.seen[last.id] ?? (records().active!.seen[last.id] = {})));
    const next = card().all().find((b) => b.tagName === 'button' && /Next|Skip/.test(b.textContent));
    next?.click();
    const words = card().textContent;
    assert.ok(/Again/.test(words) && /Back to my game/.test(words), `its end card: ${words.slice(0, 200)}`);
    assert.ok(!/Keep building/.test(words), 'no Keep building (that would leave the game put aside)');
    assert.equal((records().versions ?? []).filter((v) => v.tut === 'lesson-draggable').length, 0, 'no 📂 version');
    assert.ok(records().finished['lesson-draggable'], 'its finish recorded');
    await engine.leaveTutorial(false);
    await settle();
    assert.equal(readAside(), null);
  });
  await test('INTEGRATION applied: starting a tutorial during a lesson gives the game back first', async () => {
    resetAll();
    const mine = makersGame();
    await startLesson('lesson-events');
    await settle();
    await engine.startTutorial(TUT);
    await settle();
    assert.equal(readAside(), null, 'given back');
    assert.deepEqual(kept('mine'), mine, 'and put aside by the tutorial as the maker’s own');
  });
}

// ============================================================
console.log(failures.length ? `${failures.join('\n')}\n\n⏱ lessons: ${failures.length} failed, ${passed} passed` : `⏱ lessons: all ${passed} tests passed${engineKnows ? ' (with INTEGRATION.md applied)' : ''}`);
if (failures.length) process.exit(1);
// (the stand-in browser's timers aren't waited for)
process.exit(0);
