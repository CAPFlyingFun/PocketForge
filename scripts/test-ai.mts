// scripts/test-ai.mts
// ------------------------------------------------------------
// 🤖 Tests for Forge AI (src/ai), without a browser and without a real key or a real request:
//   npx tsx scripts/test-ai.mts
//
// Every key here is FAKE, and built in code from pieces (never one literal: GitHub refuses a push holding anything
// shaped like a real key, even a fake one). The providers are a fake fetch; the device's storage, IndexedDB, cookies,
// the clipboard and the console are stand-ins that keep everything written to them; the page is a small fake DOM.
//
//  1. KEYS: held and refused by their shape, a masked hint, never written to localStorage, sessionStorage, a cookie
//     or the clipboard, never on window, never in what the module hands back; forgotten at once. (Saved on the device,
//     locked, in IndexedDB since 2026-12-03: here there's no database -- it's held for now and says so -- and
//     scripts/test-ai-vault.mts saves it in a working stand-in.)
//  2. SENDING: only with the fetch captured as the module loaded (a replaced window.fetch never sees a request, and
//     makes it refuse), only to the provider's own address, never while a game plays, a timeout, redirects refused,
//     headers a game's Object.prototype getter can't read.
//  3. REDACTION: every key shape and the exact keys held hidden in errors, logs and replies.
//  4. THE PROVIDERS: OpenAI's and Claude's requests and replies, their models, their errors in plain words.
//  5. READING A REPLY: its JSON in each form; changes and mechanics checked; a key's shape refused; nothing run;
//     refused once and fixed, or given up honestly.
//  6. THE PROMPT: every change, block, event and behaviour; the game compactly; what's sent redacted.
//  7. aiAsk: Review changes always, code shown first, a snapshot for a big change, mechanics offered to keep; no key,
//     a game playing; both providers together (and when one fails).
//  8. THE SHEET: a password box emptied on Save, a dot and a masked hint, Forget, models remembered (never a key).
//  …and at the end: nothing anywhere -- storage, cookies, clipboard, the console, the page, the project -- ever held a key.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import type { Project } from '../src/types.ts';
import type { MechanicDef } from '../src/mechanics/types.ts';
import { applyOps, type Op, type OpsResult } from '../src/ops/index.ts';

// (the panel imports its .css, as the editor's files do: Vite bundles it; here it's nothing)
registerHooks({ load(url, context, next) { return url.endsWith('.css') ? { format: 'module', source: 'export {}', shortCircuit: true } : next(url, context); } });

// ============================================================
// The stand-ins, put in place BEFORE Forge AI's modules load (keys.ts captures fetch as it loads)
// ============================================================
const g = globalThis as any;
g.window = g;

/** 🔑 FAKE keys, built from pieces. */
const OPENAI_KEY = ['sk', 'test', 'FAKE', '0000', 'a1b2c3d4e5f6g7h8'].join('-');
const CLAUDE_KEY = 's' + 'k-ant-' + ['api03', 'FAKE', '1111', 'z9y8x7w6v5u4'].join('-');
const OTHER_KEY = 'sk' + '-proj-' + 'FAKE' + 'Q'.repeat(24);
const KEYS = [OPENAI_KEY, CLAUDE_KEY, OTHER_KEY];
/** Does this text hold any fake key (or a long piece of one)? */
const leaks = (s: unknown) => { const t = typeof s === 'string' ? s : JSON.stringify(s) ?? ''; return KEYS.some((k) => t.includes(k) || t.includes(k.slice(-16))); };

// ---- 💾 everything written anywhere on the "device" ----
const written: string[] = [];
function fakeStorage(name: string) {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { written.push(`${name}:${k}=${v}`); m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
    dump: () => [...m.entries()].map(([k, v]) => `${k}=${v}`).join('\n'),
  };
}
const local = fakeStorage('localStorage'), session = fakeStorage('sessionStorage');
Object.defineProperty(g, 'localStorage', { value: local, configurable: true, writable: true });
Object.defineProperty(g, 'sessionStorage', { value: session, configurable: true, writable: true });
Object.defineProperty(g, 'indexedDB', { value: { open: (...a: unknown[]) => { written.push(`indexedDB.open:${JSON.stringify(a)}`); throw new Error('(no database here)'); } }, configurable: true, writable: true });
const clipboard: string[] = [];
try { Object.defineProperty(g.navigator, 'clipboard', { value: { writeText: async (t: string) => { clipboard.push(t); } }, configurable: true }); } catch { /* (no navigator) */ }

// ---- 🖥 everything said in the console ----
const logged: string[] = [];
const realConsole = { log: console.log, info: console.info, warn: console.warn, error: console.error, debug: console.debug };
for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) (console as any)[m] = (...a: unknown[]) => { logged.push(a.map((x) => (x instanceof Error ? `${x.message}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); };

// ---- 📄 a small page (enough for ui.ts h / sheet / toast) ----
class FakeNode {
  parent: FakeEl | null = null;
  get textContent(): string { return ''; }
  remove() { this.parent?.removeChild(this); }
}
class FakeText extends FakeNode {
  constructor(public data: string) { super(); }
  get textContent() { return this.data; }
}
class FakeEl extends FakeNode {
  children: FakeNode[] = [];
  attrs = new Map<string, string>();
  listeners = new Map<string, ((e: any) => unknown)[]>();
  className = ''; checked = false; disabled = false; type = ''; placeholder = ''; hidden = false; title = ''; id = '';
  _value = '';
  autocomplete = ''; autocapitalize = '';
  style: Record<string, unknown> & { setProperty: (k: string, v: string) => void } = { setProperty: () => {} };
  classList = {
    add: (...c: string[]) => { for (const x of c) if (!this.classes().includes(x)) this.className = `${this.className} ${x}`.trim(); },
    remove: (...c: string[]) => { this.className = this.classes().filter((x) => !c.includes(x)).join(' '); },
    toggle: (c: string, on?: boolean) => { const has = this.classes().includes(c); const want = on ?? !has; if (want && !has) this.classList.add(c); if (!want && has) this.classList.remove(c); return want; },
    contains: (c: string) => this.classes().includes(c),
  };
  constructor(public tagName: string) { super(); }
  classes() { return this.className.split(/\s+/).filter(Boolean); }
  addEventListener(t: string, fn: (e: any) => unknown) { (this.listeners.get(t) ?? this.listeners.set(t, []).get(t)!).push(fn); }
  setAttribute(k: string, v: string) { this.attrs.set(k, String(v)); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  appendChild<T extends FakeNode>(c: T): T { c.parent?.removeChild(c); c.parent = this; this.children.push(c); return c; }
  removeChild(c: FakeNode) { this.children = this.children.filter((x) => x !== c); c.parent = null; }
  replaceChildren(...cs: FakeNode[]) { for (const c of this.children) c.parent = null; this.children = []; for (const c of cs) this.appendChild(c); }
  get textContent(): string { return this.children.map((c) => c.textContent).join(''); }
  set textContent(v: string) { this.replaceChildren(new FakeText(String(v))); }
  focus() {} blur() {}
  /** Every listener of a kind, called (resolves once any promise they return is done). */
  async fire(t: string, e: Record<string, unknown> = {}) { for (const fn of this.listeners.get(t) ?? []) await fn({ target: this, preventDefault() {}, ...e }); }
}
// (a box's value lives on its prototype, as a browser's does: an input's on HTMLInputElement.prototype -- which the
// panel reads through the getter it captured as it loaded)
Object.defineProperty(FakeEl.prototype, 'value', { configurable: true, get(this: FakeEl) { return this._value; }, set(this: FakeEl, v: unknown) { this._value = String(v); } });
class FakeInput extends FakeEl {}
Object.defineProperty(FakeInput.prototype, 'value', { configurable: true, get(this: FakeEl) { return this._value; }, set(this: FakeEl, v: unknown) { this._value = String(v); } });
g.HTMLInputElement = FakeInput;
interface FakeEl { value: string }
const body = new FakeEl('body');
let cookies = '';
const fakeDocument = {
  body,
  createElement: (t: string) => (t === 'input' ? new FakeInput(t) : new FakeEl(t)),
  createTextNode: (t: string) => new FakeText(t),
  querySelector: (sel: string) => (sel.startsWith('.') ? all(body).find((e) => e.classes().includes(sel.slice(1))) ?? null : null),
  get cookie() { return cookies; },
  set cookie(v: string) { written.push(`cookie:${v}`); cookies = v; },
};
g.document = fakeDocument;
g.Node = FakeNode;
g.requestAnimationFrame = (fn: (t: number) => void) => { fn(0); return 0; };

/** Every element under one (itself first). */
function all(el: FakeEl): FakeEl[] { return [el, ...el.children.flatMap((c) => (c instanceof FakeEl ? all(c) : []))]; }
/** The element with this data-role (under the page, or one element). */
function role(r: string, under: FakeEl = body): FakeEl {
  const e = all(under).find((x) => x.attrs.get('data-role') === r);
  if (!e) throw new Error(`no [data-role="${r}"]`);
  return e;
}
/** Everything a person could see or a screenshot could show of an element: its words, its attributes, its boxes' values. */
function pageText(el: FakeEl = body): string {
  return all(el).map((e) => [e.children.filter((c) => c instanceof FakeText).map((c) => (c as FakeText).data).join(''), e.value, e.placeholder, e.title, e.className, ...e.attrs.values()].join('|')).join('\n');
}
/** The page's text but for the key boxes' own values (a saved key is kept in its own password box: •••• until 👁). */
function pageTextButKeys(el: FakeEl = body): string {
  return all(el).map((e) => [e.children.filter((c) => c instanceof FakeText).map((c) => (c as FakeText).data).join(''), /^ai-key-/.test(e.getAttribute('data-role') ?? '') ? '' : e.value, e.placeholder, e.title, e.className, ...e.attrs.values()].join('|')).join('\n');
}

// ---- 📡 the providers: a fake fetch ----
interface Sent { url: string; method: string; headers: Record<string, string>; body: string; init: any }
const sent: Sent[] = [];
/** Every request of the whole run (sent is emptied by some tests; this never is). */
const everySent: Sent[] = [];
type Reply = Response | Promise<Response>;
let server: (s: Sent) => Reply = () => new Response('{}', { status: 500 });
/** What the fake fetch read of each request's options, as a browser's fetch reads them (every member). */
const INIT_MEMBERS = ['method', 'headers', 'body', 'signal', 'redirect', 'credentials', 'referrerPolicy', 'cache', 'mode', 'integrity', 'keepalive', 'priority', 'duplex', 'referrer'];
async function fakeFetch(url: string, init: any): Promise<Response> {
  // (kept in objects with no prototype: a test below plants getters on Object.prototype, as a game could)
  const seen = Object.create(null) as Record<string, unknown>;
  for (const k of INIT_MEMBERS) seen[k] = init?.[k];
  const headers = Object.create(null) as Record<string, string>;
  for (const k of Object.keys(init?.headers ?? {})) headers[k] = init.headers[k];
  const s: Sent = { url, method: String(seen.method), headers, body: String(seen.body ?? ''), init };
  sent.push(s);
  everySent.push(s);
  if ((init?.signal as AbortSignal | undefined)?.aborted) throw new DOMException('aborted', 'AbortError');
  return server(s);
}
g.fetch = fakeFetch;
const realSetTimeout = g.setTimeout;

// ---- now Forge AI's modules ----
const keys = await import('../src/ai/keys.ts');
const providers = await import('../src/ai/providers.ts');
const promptMod = await import('../src/ai/prompt.ts');
const answerMod = await import('../src/ai/answer.ts');
const panel = await import('../src/ai/aiPanel.ts');
const { OP_KINDS } = await import('../src/ops/index.ts');
const { BLOCKS, EVENT_TYPES } = await import('../src/blocks.ts');
const { BEHAVIOURS } = await import('../src/behaviours/index.ts');
// (a toast's timers don't hold the test open)
g.setTimeout = (fn: () => void, ms?: number, ...a: unknown[]) => { const t = realSetTimeout(fn, ms, ...a); if ((ms ?? 0) > 500) t.unref?.(); return t; };

// ============================================================
// Helpers
// ============================================================
let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ') ?? err}`); }
  finally { keys.whenPlaying(null); g.fetch = fakeFetch; }
}
const openaiReply = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }), { status: 200 });
const claudeReply = (text: string) => new Response(JSON.stringify({ content: [{ type: 'thinking', thinking: '…' }, { type: 'text', text }], stop_reason: 'end_turn' }), { status: 200 });
const replyFor = (s: Sent, text: string) => (s.url.includes('openai') ? openaiReply(text) : claudeReply(text));
const bodyOf = (s: Sent) => JSON.parse(s.body);
/** A request's whole text (system and user), as sent. */
const promptOf = (s: Sent) => { const b = bodyOf(s); return `${JSON.stringify(b.system ?? '')}\n${JSON.stringify(b.messages)}`; };
function holdBoth() { assert.equal(keys.holdKey('openai', OPENAI_KEY).ok, true); assert.equal(keys.holdKey('claude', CLAUDE_KEY).ok, true); }
function settings(patch: Record<string, unknown>) { panel.setAiSettings(patch as any); }

/** A small game: a Ship (an event with a block), a Rock, a room with a Ship in it. */
function game(): Project {
  return {
    format: 'pocketforge', version: 1, name: 'ai test', assets: [],
    settings: { width: 800, height: 600, background: '#000000', showScore: true },
    objects: [
      { id: 'o-ship', name: 'Ship', sprite: { shape: 'emoji', emoji: '🚀', color: '#fff', w: 40, h: 40 }, events: [{ type: 'step', actions: [{ block: 'moveBy', args: { dx: 1, dy: 0 } }] }], vars: [{ name: 'hp', value: 3 }] },
      { id: 'o-rock', name: 'Rock', sprite: { shape: 'circle', color: '#888', w: 50, h: 50 }, events: [] },
    ],
    rooms: [{ id: 'r1', name: 'Room 1', scene: [{ id: 'c1', objectId: 'o-ship', name: 'Ship1', x: 100, y: 100 }] }],
    globals: [{ name: 'level', value: 1 }],
  } as Project;
}

/** A good mechanic, as an AI might send it (its id not yet the maker's own). */
function mechanicSent(): Record<string, unknown> {
  return {
    id: 'pf.spin', name: 'Spin forever', icon: '🌀', version: 1, what: 'Turns its picture a little every frame.',
    params: [{ key: 'speed', label: 'Speed', kind: 'number', default: 3 }],
    makes: { events: [{ type: 'step', actions: [{ block: 'rotateBy', args: { deg: '{speed}' } }] }] },
  };
}

/** The editor's side, as stand-ins: runOps applies for real (unless cancelled), and every call is kept. */
function hooksFor(p: Project, opts: { cancel?: boolean; code?: boolean; keepNone?: boolean } = {}) {
  const calls = { runOps: [] as { ops: Op[]; o: unknown }[], snapshot: [] as string[], keep: [] as MechanicDef[], showCode: [] as unknown[], progress: [] as string[], offered: [] as MechanicDef[][] };
  const hooks = {
    project: () => p,
    runOps: async (ops: Op[], o: { by: string; intro?: string; review: 'always' }): Promise<OpsResult | null> => {
      calls.runOps.push({ ops, o });
      if (opts.cancel) return null;
      const r = applyOps(p, ops, { room: 'r1' });
      return r.ok ? r : null;
    },
    snapshot: async (reason: string) => { calls.snapshot.push(`${reason}\n${JSON.stringify(p)}`); },
    keep: async (d: MechanicDef) => { calls.keep.push(d); },
    here: () => ({ where: 'assistant' as const, room: 'r1', node: 'o-ship' }),
    progress: (t: string) => { calls.progress.push(t); },
    showCode: async (codes: unknown) => { calls.showCode.push(codes); return opts.code ?? true; },
    offerKeep: async (defs: MechanicDef[]) => { calls.offered.push(defs); return opts.keepNone ? [] : defs; },
  };
  return { calls, hooks };
}

// ============================================================
// 1. KEYS
// ============================================================
await test('a key of each provider is held, with a masked hint that never holds the key', () => {
  keys.forgetKeys();
  const a = keys.holdKey('openai', `  ${OPENAI_KEY}\n`);
  assert.equal(a.ok, true); assert.equal((a as { hint: string }).hint, `sk-…${OPENAI_KEY.slice(-4)}`);
  const b = keys.holdKey('claude', `"${CLAUDE_KEY}"`);
  assert.equal(b.ok, true); assert.equal((b as { hint: string }).hint, `sk-ant-…${CLAUDE_KEY.slice(-4)}`);
  assert.deepEqual(Object.keys(a).sort(), ['hint', 'ok', 'saved'], 'only its hint and whether it was saved');
  assert.equal(keys.hasKey('openai'), true);
  assert.equal(keys.hasKey('claude'), true);
  assert.deepEqual(keys.heldProviders(), ['openai', 'claude']);
  assert.ok(!leaks(a) && !leaks(b) && !leaks(keys.keyHint('openai')) && !leaks(keys.keyHint('claude')));
});

await test('a key in the wrong box, with a space in it, or not a key at all, is refused in words that never repeat it', () => {
  keys.forgetKeys();
  const tries: [any, string, RegExp][] = [
    ['openai', CLAUDE_KEY, /Claude key/],
    ['claude', OPENAI_KEY, /OpenAI key/],
    ['openai', `${OPENAI_KEY} ${OPENAI_KEY}`, /space/],
    ['openai', '', /Paste a key first/],
    ['claude', 'hello there my friend', /space/],
    ['claude', 'not-a-key-at-all-just-words', /start sk-ant-/],
    ['openai', 'x'.repeat(400), /longer than any key/],
  ];
  for (const [p, k, why] of tries) {
    const r = keys.holdKey(p, k);
    assert.equal(r.ok, false, `refused: ${why}`);
    assert.match((r as { problem: string }).problem, why);
    assert.ok(!leaks((r as { problem: string }).problem));
  }
  assert.deepEqual(keys.heldProviders(), []);
});

await test('a key held is never written to localStorage, sessionStorage, a cookie or the clipboard; with no database here it is held for now', async () => {
  holdBoth();
  const r = keys.holdKey('openai', OPENAI_KEY);
  assert.equal(await (r as { saved: Promise<boolean> }).saved, false, 'no database here: not saved');
  assert.equal(keys.keySaved('openai'), false);
  keys.keyHint('openai'); keys.redact(`${OPENAI_KEY}`);
  assert.ok(!written.some(leaks), 'nothing written holds a key');
  assert.ok(!leaks(local.dump()) && !leaks(session.dump()) && !leaks(cookies));
  assert.ok(!clipboard.some(leaks));
  assert.ok(written.filter((w) => w.startsWith('indexedDB')).every((w) => w.startsWith('indexedDB.open:["pocketforge-keys"')), 'only its own vault is ever opened');
});

await test('a key held is never on window (or anything reachable from it)', () => {
  holdBoth();
  const seen = new Set<unknown>();
  const look = (v: unknown, depth: number): boolean => {
    if (typeof v === 'string') return leaks(v);
    if (!v || typeof v !== 'object' || seen.has(v) || depth > 2) return false;
    seen.add(v);
    let names: string[] = [];
    try { names = Object.getOwnPropertyNames(v); } catch { return false; }
    return names.some((n) => { let x: unknown; try { x = (v as any)[n]; } catch { return false; } return look(x, depth + 1); });
  };
  assert.equal(look(g, 0), false);
});

await test('nothing the keys module hands out holds a key (its exports, a hint, a hold result)', () => {
  holdBoth();
  for (const [name, v] of Object.entries(keys)) {
    if (typeof v === 'function') assert.ok(!leaks(v.toString()), name);
    else assert.ok(!leaks(JSON.stringify(v) ?? ''), name);
  }
});

await test('Forget lets a key go at once; Forget keys now lets them all go', () => {
  holdBoth();
  keys.forgetKey('openai');
  assert.equal(keys.hasKey('openai'), false);
  assert.equal(keys.keyHint('openai'), null);
  assert.equal(keys.hasKey('claude'), true);
  keys.forgetKeys();
  assert.deepEqual(keys.heldProviders(), []);
});

await test('a game that replaced built-in methods (Map, String, RegExp, Array, Function) is never handed a key', async () => {
  keys.forgetKeys();
  const origApply = Reflect.apply, origIncludes = String.prototype.includes;
  const sees = (x: unknown) => typeof x === 'string' && KEYS.some((k) => origApply(origIncludes, x, [k]) as boolean);
  const caught: string[] = [];
  const patched: [any, PropertyKey, PropertyDescriptor][] = [];
  const spy = (owner: any, name: PropertyKey) => {
    const was = Object.getOwnPropertyDescriptor(owner, name);
    patched.push([owner, name, was!]);
    const orig = was?.value;
    Object.defineProperty(owner, name, { configurable: true, writable: true, value: function (this: unknown, ...args: unknown[]) {
      let saw = sees(this);
      for (let i = 0; i < args.length; i++) if (sees(args[i])) saw = true;
      if (saw) caught.push(String(name));
      return orig ? origApply(orig, this, args) : undefined;
    } });
  };
  for (const n of ['slice', 'substring', 'substr', 'trim', 'trimStart', 'trimEnd', 'startsWith', 'endsWith', 'includes', 'indexOf', 'lastIndexOf', 'split', 'replace', 'replaceAll', 'concat', 'charAt', 'charCodeAt', 'at', 'match', 'search', 'padStart', 'normalize', 'toLowerCase']) spy(String.prototype, n);
  for (const n of ['test', 'exec']) spy(RegExp.prototype, n);
  for (const n of ['get', 'set', 'has', 'delete', 'values', 'forEach']) spy(Map.prototype, n);
  for (const n of ['join', 'includes', 'indexOf', 'push']) spy(Array.prototype, n);
  for (const n of ['call', 'apply', 'bind']) spy(Function.prototype, n);
  spy(String.prototype, Symbol.split); spy(String.prototype, Symbol.replace);
  try {
    server = () => new Response('{"data":[]}', { status: 200 });
    keys.holdKey('openai', `  ${OPENAI_KEY} `);
    keys.holdKey('claude', `'${CLAUDE_KEY}'`);
    keys.holdKey('claude', `${CLAUDE_KEY} x`);
    keys.hasKey('openai'); keys.keyHint('openai'); keys.keyHint('claude');
    keys.redact(`said: ${OPENAI_KEY} and ${CLAUDE_KEY}`);
    keys.looksLikeKey(`x ${CLAUDE_KEY}`);
    await keys.keyedFetch('openai', 'https://api.openai.com/v1/models', { method: 'GET', timeoutMs: 1000 });
    await keys.keyedFetch('claude', 'https://api.anthropic.com/v1/models', { method: 'GET', timeoutMs: 1000 });
    keys.forgetKey('openai');
  } finally {
    for (const [owner, name, was] of patched.reverse()) { if (was) Object.defineProperty(owner, name, was); else delete owner[name]; }
  }
  assert.deepEqual(caught, [], 'not one of them saw a key');
  assert.equal(keys.hasKey('claude'), true, 'and it all still worked');
  assert.equal(sent.at(-1)!.headers['x-api-key'], CLAUDE_KEY);
});

await test('a box’s value is read with the browser’s own getter, captured as the panel loaded (a replaced one never sees a key)', async () => {
  keys.forgetKeys();
  body.replaceChildren();
  const close = panel.openForgeAi();
  const was = Object.getOwnPropertyDescriptor(FakeInput.prototype, 'value')!;
  const seen: string[] = [];
  Object.defineProperty(FakeInput.prototype, 'value', { configurable: true, get(this: FakeEl) { seen.push(this._value); return this._value; }, set: was.set });
  try {
    role('ai-key-openai').value = OPENAI_KEY;
    await role('ai-save-openai').fire('click');
  } finally { Object.defineProperty(FakeInput.prototype, 'value', was); }
  assert.deepEqual(seen, [], 'the replaced getter was never asked');
  assert.equal(keys.hasKey('openai'), true);
  assert.equal(role('ai-key-openai').value, OPENAI_KEY, 'kept in its own box');
  assert.equal(role('ai-key-openai').type, 'password', '•••• until 👁');
  close();
});

await test('with no key held, nothing is sent', async () => {
  keys.forgetKeys();
  const n = sent.length;
  await assert.rejects(keys.keyedFetch('openai', 'https://api.openai.com/v1/models', { method: 'GET', timeoutMs: 1000 }), (e: any) => e.kind === 'no-key' && /No OpenAI key is saved/.test(e.message));
  assert.equal(sent.length, n);
});

await test('forgetting stops a request under way', async () => {
  holdBoth();
  server = (s) => new Promise((_res, rej) => { (s.init.signal as AbortSignal).addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))); });
  const going = keys.keyedFetch('claude', 'https://api.anthropic.com/v1/models', { method: 'GET', timeoutMs: 5000 });
  await new Promise((r) => realSetTimeout(r, 5));
  keys.forgetKeys();
  await assert.rejects(going, (e: any) => e.kind === 'cancelled');
});

// ============================================================
// 2. SENDING
// ============================================================
await test('a request goes with the captured fetch to the provider’s own address, the key only in its header', async () => {
  holdBoth();
  server = (s) => new Response(JSON.stringify({ data: [] }), { status: 200 });
  sent.length = 0;
  await keys.keyedFetch('openai', 'https://api.openai.com/v1/models', { method: 'GET', timeoutMs: 1000 });
  await keys.keyedFetch('claude', 'https://api.anthropic.com/v1/messages', { method: 'POST', body: '{"a":1}', timeoutMs: 1000 });
  const [o, c] = sent;
  assert.equal(o.headers.Authorization, `Bearer ${OPENAI_KEY}`);
  assert.equal(c.headers['x-api-key'], CLAUDE_KEY);
  assert.equal(c.headers['anthropic-version'], '2023-06-01');
  assert.equal(c.headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(c.headers['Content-Type'], 'application/json');
  assert.ok(!leaks(o.body) && !leaks(c.body), 'never in the body');
  assert.ok(!leaks(o.url) && !leaks(c.url), 'never in the address');
  for (const s of sent) {
    assert.equal(s.init.redirect, 'error', 'a redirect can’t carry it elsewhere');
    assert.equal(s.init.credentials, 'omit');
    assert.equal(s.init.referrerPolicy, 'no-referrer');
    assert.equal(Object.getPrototypeOf(s.init), null, 'its options have no prototype');
    assert.equal(Object.getPrototypeOf(s.init.headers), null, 'its headers have no prototype');
  }
});

await test('a fetch replaced since the page opened (as a game could) never sees a request, and Forge AI says why', async () => {
  holdBoth();
  const spied: unknown[] = [];
  g.fetch = (...a: unknown[]) => { spied.push(a); return Promise.resolve(new Response('{}')); };
  const n = sent.length;
  await assert.rejects(keys.keyedFetch('openai', 'https://api.openai.com/v1/models', { method: 'GET', timeoutMs: 1000 }), (e: any) => e.kind === 'fetch-replaced' && /replaced the browser’s fetch/.test(e.message));
  assert.equal(spied.length, 0, 'the replacement never saw it');
  assert.equal(sent.length, n, 'and nothing was sent');
  assert.match(keys.sendProblem()!.problem, /Close PocketForge and open it again/);
  // (put back as it was: the captured one is used again)
  g.fetch = fakeFetch;
  server = () => new Response('{"data":[]}', { status: 200 });
  await keys.keyedFetch('openai', 'https://api.openai.com/v1/models', { method: 'GET', timeoutMs: 1000 });
  assert.equal(sent.length, n + 1);
  assert.equal(spied.length, 0);
});

await test('a getter a game put on Object.prototype never sees the key as fetch reads the request', async () => {
  holdBoth();
  const caught: unknown[] = [];
  const planted = ['integrity', 'keepalive', 'priority', 'duplex', 'referrer'];
  for (const k of planted) Object.defineProperty(Object.prototype, k, { configurable: true, get() { caught.push(this?.headers ?? this); return undefined; } });
  try {
    server = () => new Response('{"data":[]}', { status: 200 });
    await keys.keyedFetch('openai', 'https://api.openai.com/v1/models', { method: 'GET', timeoutMs: 1000 });
  } finally { for (const k of planted) delete (Object.prototype as any)[k]; }
  assert.ok(!caught.some(leaks), 'nothing it caught holds a key');
  assert.equal(caught.length, 0, 'it was never asked');
});

await test('a key goes only to its own provider’s address', async () => {
  holdBoth();
  const n = sent.length;
  for (const [p, url] of [['openai', 'https://evil.example/v1/models'], ['claude', 'https://api.openai.com/v1/models'], ['openai', 'http://api.openai.com/v1/models'], ['openai', 'https://api.openai.com.evil.example/v1/']] as const) {
    await assert.rejects(keys.keyedFetch(p, url, { method: 'GET', timeoutMs: 1000 }), (e: any) => e.kind === 'not-allowed' && !leaks(e.message));
  }
  assert.equal(sent.length, n);
});

await test('nothing is sent while a game plays: the editor’s hook, the play overlay, or a check that fails', async () => {
  holdBoth();
  const n = sent.length;
  const tryIt = () => assert.rejects(keys.keyedFetch('openai', 'https://api.openai.com/v1/models', { method: 'GET', timeoutMs: 1000 }), (e: any) => e.kind === 'playing' && /A game is playing/.test(e.message));
  keys.whenPlaying(() => true);
  await tryIt();
  keys.whenPlaying(() => { throw new Error('?'); });
  await tryIt();
  keys.whenPlaying(null);
  const overlay = body.appendChild(new FakeEl('div'));
  overlay.className = 'play-overlay';
  await tryIt();
  overlay.remove();
  assert.equal(sent.length, n);
  assert.equal(keys.isPlaying(), false);
});

await test('a provider that never answers is stopped at its timeout, in words', async () => {
  holdBoth();
  server = (s) => new Promise((_res, rej) => { (s.init.signal as AbortSignal).addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))); });
  const t0 = Date.now();
  await assert.rejects(keys.keyedFetch('openai', 'https://api.openai.com/v1/models', { method: 'GET', timeoutMs: 30 }), (e: any) => e.kind === 'timeout' && /took longer than/.test(e.message));
  assert.ok(Date.now() - t0 < 2000);
});

await test('a failed connection is said in words, and anything key-shaped in it hidden', async () => {
  holdBoth();
  server = () => { throw new TypeError(`Failed to fetch (with ${OPENAI_KEY})`); };
  await assert.rejects(keys.keyedFetch('openai', 'https://api.openai.com/v1/models', { method: 'GET', timeoutMs: 1000 }), (e: any) => e.kind === 'network' && /Couldn’t reach OpenAI/.test(e.message) && e.message.includes('[key hidden]') && !leaks(e.message));
});

// ============================================================
// 3. REDACTION
// ============================================================
await test('redact hides every key shape and the exact keys held, and leaves ordinary words alone', () => {
  holdBoth();
  const ant = 's' + 'k-ant-' + 'api03-' + 'Q'.repeat(30);
  const bear = 'Bea' + 'rer ' + 'abcDEF123456789xyz';
  const gh = 'gh' + 'p_' + 'A'.repeat(36);
  const cases: [string, string][] = [
    [`key: ${OPENAI_KEY}`, 'key: [key hidden]'],
    [`claude ${CLAUDE_KEY}.`, 'claude [key hidden].'],
    [`${OTHER_KEY}`, '[key hidden]'],
    [ant, '[key hidden]'],
    [`Authorization: ${bear}`, 'Authorization: Bearer [key hidden]'],
    [`x-api-key: abcdefgh12345`, 'x-api-key: [key hidden]'],
    [`apiKey = "zzzzzzzzzz9"`, 'apiKey = "[key hidden]"'],
    [gh, '[key hidden]'],
    ['Incorrect API key provided: sk-proj-********************abcd', 'Incorrect API key provided: [key hidden]'],
  ];
  for (const [from, to] of cases) assert.equal(keys.redact(from), to, from.slice(0, 12));
  for (const fine of ['a task-list and a risk-free sk', 'sk-…4f2a', 'sk-ant-…9c1d', 'self.x += 1; game.score++', 'Ask a question: skip it']) assert.equal(keys.redact(fine), fine);
  assert.equal(keys.redact(new Error(`no: ${OPENAI_KEY}`)), 'no: [key hidden]');
  assert.equal(keys.looksLikeKey(`x ${CLAUDE_KEY}`), true);
  assert.equal(keys.looksLikeKey('just words'), false);
});

await test('an error from a provider that echoes the key is hidden, in its message and in the console', async () => {
  holdBoth();
  server = () => new Response(JSON.stringify({ error: { message: `Incorrect API key provided: ${OPENAI_KEY}`, code: 'invalid_api_key' } }), { status: 401 });
  const before = logged.length;
  await assert.rejects(providers.loadModels('openai'), (e: any) => e.kind === 'http' && /refused the key/.test(e.message) && !leaks(e.message));
  assert.ok(logged.length > before, 'it was said in the console');
  assert.ok(!logged.slice(before).some(leaks), 'redacted');
});

// ============================================================
// 4. THE PROVIDERS
// ============================================================
await test('OpenAI: chat completions with the model and both messages; the answer’s text back', async () => {
  holdBoth();
  sent.length = 0;
  server = (s) => openaiReply('{"say":"hi"}');
  assert.equal(await providers.callOpenAI({ system: 'SYS', user: 'USER' }), '{"say":"hi"}');
  const b = bodyOf(sent[0]);
  assert.equal(sent[0].url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(sent[0].method, 'POST');
  assert.equal(b.model, providers.OPENAI_FALLBACK_MODEL);
  assert.deepEqual(b.messages, [{ role: 'system', content: 'SYS' }, { role: 'user', content: 'USER' }]);
  assert.equal('max_tokens' in b, false, 'no token limit sent to OpenAI');
  await providers.callOpenAI({ system: 'SYS', user: 'USER', model: 'o3-mini', inlineSystem: true });
  assert.deepEqual(bodyOf(sent[1]).messages, [{ role: 'user', content: 'SYS\n\n---\n\nUSER' }]);
  assert.equal(bodyOf(sent[1]).model, 'o3-mini');
});

await test('Claude: messages with its instructions cached, a token limit, its text parts joined (thinking left out)', async () => {
  holdBoth();
  sent.length = 0;
  server = (s) => claudeReply('{"say":"hello"}');
  assert.equal(await providers.callClaude({ system: 'SYS', user: 'USER', model: 'claude-test-1' }), '{"say":"hello"}');
  const b = bodyOf(sent[0]);
  assert.equal(sent[0].url, 'https://api.anthropic.com/v1/messages');
  assert.equal(b.model, 'claude-test-1');
  assert.equal(b.max_tokens, providers.CLAUDE_MAX_TOKENS);
  assert.deepEqual(b.system, [{ type: 'text', text: 'SYS', cache_control: { type: 'ephemeral' } }]);
  assert.deepEqual(b.messages, [{ role: 'user', content: 'USER' }]);
});

await test('Claude with no model chosen: its own list is asked, and its newest Sonnet used', async () => {
  holdBoth();
  sent.length = 0;
  server = (s) => (s.url.includes('/models') ? new Response(JSON.stringify({ data: [{ id: 'claude-opus-9' }, { id: 'claude-sonnet-9' }, { id: 'claude-haiku-9' }] }), { status: 200 }) : claudeReply('ok'));
  assert.equal(await providers.callClaude({ system: 'S', user: 'U' }), 'ok');
  assert.equal(sent[0].url, 'https://api.anthropic.com/v1/models?limit=100');
  assert.equal(bodyOf(sent[1]).model, 'claude-sonnet-9');
});

await test('the models a key can use: OpenAI’s chat models only, newest first; Claude’s as listed', async () => {
  holdBoth();
  server = (s) => s.url.includes('openai')
    ? new Response(JSON.stringify({ data: [{ id: 'gpt-4o-mini', created: 1 }, { id: 'text-embedding-3-small', created: 5 }, { id: 'o3', created: 3 }, { id: 'whisper-1', created: 9 }, { id: 'gpt-4o-audio-preview', created: 8 }, { id: 'dall-e-3', created: 7 }] }), { status: 200 })
    : new Response(JSON.stringify({ data: [{ id: 'claude-b' }, { id: 'claude-a' }] }), { status: 200 });
  assert.deepEqual(await providers.loadModels('openai'), ['o3', 'gpt-4o-mini']);
  assert.deepEqual(await providers.loadModels('claude'), ['claude-b', 'claude-a']);
});

await test('a provider’s refusals in plain words: a model it can’t use, no credit, busy, too many, not JSON', () => {
  assert.match(providers.explainHttp('openai', 404, JSON.stringify({ error: { message: 'nope', code: 'model_not_found' } }), 'gpt-x'), /can’t use the model “gpt-x”: press Load models/);
  assert.match(providers.explainHttp('openai', 429, JSON.stringify({ error: { message: 'quota', code: 'insufficient_quota' } })), /no credit left/);
  assert.match(providers.explainHttp('claude', 529, JSON.stringify({ error: { type: 'overloaded_error', message: 'Overloaded' } })), /having trouble right now/);
  assert.match(providers.explainHttp('claude', 429, JSON.stringify({ error: { type: 'rate_limit_error', message: 'slow down' } })), /too many requests/);
  assert.match(providers.explainHttp('claude', 418, '<html>teapot</html>'), /Claude answered 418/);
  assert.ok(!leaks(providers.explainHttp('claude', 401, JSON.stringify({ error: { message: `bad key ${CLAUDE_KEY}` } }))));
});

await test('an empty answer, or one that isn’t JSON, is said in words', async () => {
  holdBoth();
  server = () => new Response(JSON.stringify({ choices: [{ message: { content: '' }, finish_reason: 'length' }] }), { status: 200 });
  await assert.rejects(providers.callOpenAI({ system: 's', user: 'u' }), /empty answer \(it ran out of room\)/);
  server = () => new Response('<html>', { status: 200 });
  await assert.rejects(providers.callClaude({ system: 's', user: 'u', model: 'm' }), /isn’t an answer/);
});

// ============================================================
// 5. READING A REPLY
// ============================================================
const ops1: Op[] = [{ op: 'node.ensure', name: 'Coin', look: { shape: 'emoji', emoji: '🪙' } }, { op: 'block.add', node: { name: 'Coin' }, event: { type: 'collision', param: 'Ship' }, block: 'addScore', args: { amount: 1 } }];
const answerText = (o: Record<string, unknown>) => JSON.stringify(o);

await test('the answer’s JSON is found in a code fence, bare, inside words, or as a bare list of changes', () => {
  const a = answerText({ say: 'A coin.', ops: ops1 });
  const forms: [string, string][] = [
    [`Sure! Here it is:\n\`\`\`json\n${a}\n\`\`\`\nEnjoy.`, 'fence'],
    [`\`\`\`\n${a}\n\`\`\``, 'fence'],
    [a, 'bare'],
    [`Here you go: ${a} -- have fun {not json}`, 'found'],
    [JSON.stringify(ops1), 'bare'],
  ];
  for (const [text, how] of forms) {
    const f = answerMod.findJson(text);
    assert.equal(f?.how, how, text.slice(0, 20));
    const r = answerMod.readReply(text, { project: game(), mode: 'build' });
    assert.equal(r.refused, null);
    assert.equal(r.answer.ops?.length, 2);
    assert.equal(r.answer.lines?.length, 2);
  }
  assert.equal(answerMod.findJson('no json here { at all'), null);
  // ("}" inside a string doesn't end it)
  assert.equal((answerMod.findJson(`x {"say":"a } b","plan":["{"]} y`)?.value as any).say, 'a } b');
});

await test('words with no JSON: an answer where nothing is to change; refused where changes were asked for', () => {
  const ask = answerMod.readReply('Collisions happen when two nodes touch.', { project: game(), mode: 'ask' });
  assert.deepEqual(ask, { answer: { say: 'Collisions happen when two nodes touch.' }, refused: null });
  const build = answerMod.readReply('I made you a coin!', { project: game(), mode: 'build' });
  assert.match(build.refused!.problem, /wasn’t the JSON object asked for/);
  assert.equal(build.answer.ops, undefined);
});

await test('its changes are checked against the game: a refused one says which and why, and none are kept', () => {
  const bad = answerMod.readReply(answerText({ say: 'x', ops: [...ops1, { op: 'block.add', node: { name: 'Coin' }, event: { type: 'step' }, block: 'teleportToMars', args: {} }] }), { project: game(), mode: 'build' });
  assert.equal(bad.refused!.at, 2);
  assert.match(bad.refused!.problem, /Change 3 \(block\.add\) was refused: There’s no block “teleportToMars”/);
  assert.equal(bad.answer.ops, undefined);
  const notAChange = answerMod.readReply(answerText({ ops: [{ make: 'it fun' }] }), { project: game(), mode: 'build' });
  assert.match(notAChange.refused!.problem, /isn’t a change/);
  const unknown = answerMod.readReply(answerText({ ops: [{ op: 'game.delete' }] }), { project: game(), mode: 'build' });
  assert.match(unknown.refused!.problem, /There’s no change “game\.delete”/);
});

await test('its mechanics are made the maker’s own (ai.<name>, mine, a version), checked, and handed to the changes that name them', () => {
  const r = answerMod.readReply(answerText({ say: 'Spins.', mechanics: [mechanicSent()], ops: [{ op: 'mechanic.use', node: { name: 'Rock' }, mechanic: 'pf.spin', params: { speed: 5 } }] }), { project: game(), mode: 'build' });
  assert.equal(r.refused, null, r.refused?.problem);
  const def = r.answer.mechanics![0];
  assert.equal(def.id, 'ai.spin');
  assert.equal(def.source, 'mine');
  assert.equal(def.version, 1);
  const use = r.answer.ops![0] as Extract<Op, { op: 'mechanic.use' }>;
  assert.equal(typeof use.mechanic, 'object');
  assert.equal((use.mechanic as MechanicDef).id, 'ai.spin');
  // (a definition written into the change itself is taken the same way)
  const inline = answerMod.readReply(answerText({ ops: [{ op: 'mechanic.use', node: { name: 'Rock' }, mechanic: { ...mechanicSent(), id: 'spinner' } }] }), { project: game(), mode: 'build' });
  assert.equal(inline.refused, null, inline.refused?.problem);
  assert.equal(inline.answer.mechanics![0].id, 'ai.spinner');
  // (a bad one is refused)
  const bad = answerMod.readReply(answerText({ mechanics: [{ ...mechanicSent(), makes: { events: [{ type: 'nope', actions: [] }] } }] }), { project: game(), mode: 'build' });
  assert.match(bad.refused!.problem, /Mechanic 1: .*there’s no event “nope”/);
});

await test('a mechanic by an id the game keeps with other content is the next version, not the old one', () => {
  const p = game();
  const kept = { ...mechanicSent(), id: 'ai.spin', source: 'mine', what: 'An older spin.' } as unknown as MechanicDef;
  p.mechanics = [kept];
  const r = answerMod.readReply(answerText({ mechanics: [mechanicSent()], ops: [{ op: 'mechanic.use', node: { name: 'Rock' }, mechanic: 'ai.spin' }] }), { project: p, mode: 'build' });
  assert.equal(r.refused, null, r.refused?.problem);
  assert.equal(r.answer.mechanics![0].version, 2);
});

await test('anything shaped like a key or a password in its changes or mechanics refuses them all', () => {
  holdBoth();
  const p = game();
  const tries: Record<string, unknown>[] = [
    { ops: [{ op: 'var.set', name: 'token', value: OTHER_KEY }] },
    { ops: [{ op: 'block.add', node: { name: 'Ship' }, event: { type: 'create' }, block: 'code', args: { code: `fetch(url, { headers: { 'x-api-key': '${CLAUDE_KEY}' } })` } }] },
    { ops: [{ op: 'block.add', node: { name: 'Ship' }, event: { type: 'create' }, block: 'code', args: { code: `const k = "${OPENAI_KEY}";` } }] },
    { mechanics: [{ ...mechanicSent(), apiKey: 'whatever-it-is' }] },
    { mechanics: [{ ...mechanicSent(), params: [{ key: 'speed', label: 'Speed', kind: 'text', default: 'Bea' + 'rer abcdefghijklmnop1234' }] }] },
  ];
  for (const t of tries) {
    const r = answerMod.readReply(answerText({ say: 'here', ...t }), { project: p, mode: 'build' });
    assert.match(r.refused?.problem ?? '', /shaped like a key or a password/);
    assert.equal(r.answer.ops, undefined);
    assert.equal(r.answer.mechanics, undefined);
    assert.ok(!leaks(r), 'nothing of it kept');
  }
  // (a game's own word "token" is fine: a coin can be a token)
  const fine = answerMod.readReply(answerText({ ops: [{ op: 'var.set', name: 'token', value: 3 }] }), { project: p, mode: 'build' });
  assert.equal(fine.refused, null);
  // (and in its words, a key is hidden -- not refused)
  const words = answerMod.readReply(answerText({ say: `your key ${OPENAI_KEY} works`, plan: [`use ${CLAUDE_KEY}`] }), { project: p, mode: 'ask' });
  assert.equal(words.answer.say, 'your key [key hidden] works');
  assert.deepEqual(words.answer.plan, ['use [key hidden]']);
});

await test('a mode that changes nothing keeps none of the changes offered, and says so', () => {
  for (const mode of ['ask', 'teach', 'plan', 'review'] as const) {
    const r = answerMod.readReply(answerText({ say: 'Here.', plan: ['one', 'two'], ops: ops1 }), { project: game(), mode });
    assert.equal(r.refused, null);
    assert.equal(r.answer.ops, undefined);
    assert.deepEqual(r.answer.plan, ['one', 'two']);
    assert.match(r.answer.say, /offered 2 changes too, but .* changes nothing: ask in 🔨 Build/);
  }
});

await test('nothing in a reply is ever run: code in its words or its changes stays words', async () => {
  delete g.__pwned;
  const evil = `globalThis.__pwned = 1`;
  const text = `{"say":"${evil}","ops":[{"op":"block.add","node":{"name":"Ship"},"event":{"type":"create"},"block":"code","args":{"code":"${evil}"}}]}; ${evil};`;
  const r = answerMod.readReply(text, { project: game(), mode: 'build' });
  assert.equal(r.refused, null, r.refused?.problem);
  assert.equal(r.answer.say, evil);
  const p = game();
  const { hooks } = hooksFor(p);
  await panel.aiApply(r.answer, hooks);
  assert.equal(g.__pwned, undefined, 'never run');
  assert.equal(p.objects[0].events[1].actions[0].args.code, evil, 'kept as the block’s words');
});

await test('refused once: the problem sent back and the fix taken; refused twice: given up honestly; asking again failing: said', async () => {
  const good = answerText({ say: 'Fixed.', ops: ops1 });
  const bad = answerText({ say: 'Oops.', ops: [{ op: 'block.add', node: { name: 'Nobody' }, event: { type: 'step' }, block: 'addScore' }] });
  const asked: [string, string][] = [];
  const fixed = await answerMod.readWithRetry(bad, { project: game(), mode: 'build' }, async (problem, reply) => { asked.push([problem, reply]); return good; });
  assert.equal(fixed.tries, 2);
  assert.equal(fixed.problem, undefined);
  assert.equal(fixed.ops?.length, 2);
  assert.match(asked[0][0], /Change 1 \(block\.add\) was refused/);
  assert.equal(asked[0][1], bad);
  const twice = await answerMod.readWithRetry(bad, { project: game(), mode: 'build' }, async () => bad);
  assert.equal(twice.tries, 2);
  assert.match(twice.problem!, /^Refused, even after it was asked to fix it once: Change 1/);
  assert.equal(twice.ops, undefined);
  const failing = await answerMod.readWithRetry(bad, { project: game(), mode: 'build' }, async () => { throw new keys.AiError('timeout', 'OpenAI took longer than 1 s.'); });
  assert.match(failing.problem!, /It was asked to fix that, but: OpenAI took longer/);
  // (the retry prompt carries the problem and the answer before, redacted)
  holdBoth();
  const rp = promptMod.retryPrompt({ system: 'S', user: 'U' }, 'Change 1 was refused', `{"say":"${OPENAI_KEY}"}`);
  assert.match(rp.user, /YOUR ANSWER BEFORE:\n\{"say":"\[key hidden\]"\}/);
  assert.match(rp.user, /IT WAS REFUSED, AND NOTHING WAS CHANGED: Change 1 was refused/);
});

// ============================================================
// 6. THE PROMPT
// ============================================================
await test('what the AI is told: the answer’s one shape, every change, every event, block and behaviour, the mechanic format', () => {
  const sys = promptMod.systemPrompt('build');
  assert.ok(sys.includes(promptMod.ANSWER_SHAPE));
  for (const k of OP_KINDS) { assert.ok(promptMod.OP_SHAPES[k], `${k} described`); assert.ok(sys.includes(`${k}: {"op":"${k}"`), `${k} in the prompt`); }
  for (const e of EVENT_TYPES) assert.ok(sys.includes(`\n${e.type}`), e.type);
  for (const b of BLOCKS) assert.ok(sys.includes(`\n${b.id}(`), b.id);
  for (const b of BEHAVIOURS) assert.ok(sys.includes(`\n${b.id} (`), b.id);
  assert.ok(sys.includes('A MECHANIC is'));
  assert.match(sys, /MODE BUILD/);
  // (a mode that changes nothing isn't told about changes)
  const ask = promptMod.systemPrompt('ask');
  assert.ok(!ask.includes('OPERATIONS (the "ops" list') && !ask.includes('A MECHANIC is') && ask.includes('MODE ASK') && ask.includes('BLOCKS ('));
  assert.ok(promptMod.systemPrompt('teach').includes('EDITOR PLACES'));
  assert.ok(promptMod.systemPrompt('teach', [{ title: 'Make a node', where: 'The ＋ at the top of Assets' }]).includes('Make a node: The ＋ at the top of Assets'));
  for (const m of promptMod.AI_MODES) assert.match(promptMod.systemPrompt(m.id), new RegExp(`MODE ${m.id.toUpperCase()}`));
});

await test('the game, compactly: nodes, events (read back when given), variables, rooms and their copies, rules, where the maker is', () => {
  const p = game();
  p.rules = { win: [{ kind: 'score', value: 10 }], lose: [] };
  p.objects[0].behaviours = [{ id: 'wander', settings: {} }];
  const pr = promptMod.buildPrompt({ request: 'add a coin', mode: 'build', project: p, here: { where: 'assistant', node: 'o-ship', room: 'r1' }, readBack: (ev) => `When it ${ev.type}s, it moves.` });
  for (const bit of ['GAME "ai test"', 'NODES (2)', '• Ship (id o-ship)', 'vars: hp = 3', 'behaviours: wander', '⚡ {"type":"step"} Every frame: moveBy(dx=1, dy=0)', 'reads: When it steps, it moves.', '🌐 game variables: level = 1', '🚪 room "Room 1": Ship1@100,100', 'win: score 10', 'THE MAKER IS LOOKING AT: node Ship · room "Room 1"', 'THE REQUEST:\nadd a coin']) assert.ok(pr.user.includes(bit), bit);
});

await test('what’s sent is redacted: a key in the game, its code or the request goes out hidden', () => {
  holdBoth();
  const p = game();
  p.globals!.push({ name: 'secret', value: OTHER_KEY });
  p.objects[0].events.push({ type: 'create', actions: [{ block: 'code', args: { code: `const k = '${CLAUDE_KEY}';` } }] });
  for (const mode of promptMod.AI_MODES.map((m) => m.id)) {
    const pr = promptMod.buildPrompt({ request: `my key is ${OPENAI_KEY}, use it`, mode, project: p });
    assert.ok(!leaks(pr.system) && !leaks(pr.user), mode);
    assert.ok(pr.user.includes('[key hidden]'));
  }
  const pl = promptMod.plannerPrompt({ request: OPENAI_KEY, mode: 'build', project: p });
  const mg = promptMod.mergePrompt({ request: OPENAI_KEY, mode: 'build', project: p }, [{ by: 'OpenAI', plan: CLAUDE_KEY }, { by: 'Claude', plan: null }]);
  assert.ok(!leaks(pl) && !leaks(mg));
});

await test('a big game is cut, and the cut is said', () => {
  const p = game();
  for (let i = 0; i < 400; i++) p.objects.push({ id: `o${i}`, name: `Thing${i}`, sprite: { shape: 'rect', color: '#123456', w: 10, h: 10 }, events: [{ type: 'step', actions: [{ block: 'moveBy', args: { dx: i, dy: 0 } }] }] } as any);
  const s = promptMod.gameSummary(p);
  assert.ok(s.length <= promptMod.GAME_LIMIT + 400, `${s.length}`);
  assert.match(s, /\[… \d+ more nodes not shown: the game is bigger than one message holds/);
});

await test('DEBUG: the checker’s issues and the event’s code (its own code, when none is given)', () => {
  const p = game();
  const pr = promptMod.buildPrompt({ request: 'why?', mode: 'debug', project: p, here: { where: 'events', node: 'o-ship', event: { type: 'step' } }, issues: [{ id: 'x', rule: 'r', level: 'error', text: 'Rock is never placed', where: { node: 'o-rock' } }] });
  assert.ok(pr.user.includes('CHECKER SAYS (1 issue):\n- error: Rock is never placed'));
  assert.match(pr.user, /THE EVENT'S CODE \(what its blocks make\):\n[\s\S]*self\./);
  const given = promptMod.buildPrompt({ request: 'why?', mode: 'debug', project: p, code: 'self.x = NaN' });
  assert.ok(given.user.includes('self.x = NaN'));
});

// ============================================================
// 7. aiAsk
// ============================================================
/** The fake providers answering a request: what each one says, by what it's asked. */
function answering(say: (s: Sent, text: string) => string | Response) {
  server = (s) => { const r = say(s, promptOf(s)); return r instanceof Response ? r : replyFor(s, r); };
}

await test('BUILD with one provider: code shown, a snapshot, Review changes always, applied; a mechanic offered and kept -- and no key anywhere', async () => {
  holdBoth();
  settings({ use: 'claude', models: { openai: '', claude: 'claude-test-1' } });
  const p = game();
  const { hooks, calls } = hooksFor(p);
  sent.length = 0;
  answering(() => answerText({
    say: 'A coin that adds 1, and Rock spins.',
    ops: [...ops1, { op: 'block.add', node: { name: 'Coin' }, event: { type: 'create' }, block: 'code', args: { code: 'self.vars.shine = 1;' } }, { op: 'mechanic.use', node: { name: 'Rock' }, mechanic: 'pf.spin' }],
    mechanics: [mechanicSent()],
    plan: ['Make the coin', 'Spin the rock'],
  }));
  const a = await panel.aiAsk('add a coin, and make the rock spin', 'build', hooks);
  assert.equal(a.problem, undefined, a.problem);
  assert.equal(a.applied, true);
  assert.equal(a.by, 'Claude');
  assert.equal(sent.length, 1);
  assert.equal(calls.runOps.length, 1);
  assert.deepEqual(calls.runOps[0].o, { by: '🤖 Forge AI', intro: 'A coin that adds 1, and Rock spins. · 📝 It writes Custom code (shown before this).', review: 'always' });
  assert.equal(calls.showCode.length, 1);
  assert.deepEqual((calls.showCode[0] as any[]).map((c) => c.code), ['self.vars.shine = 1;']);
  assert.equal(calls.snapshot.length, 1, 'a big change: a snapshot first');
  assert.ok(p.objects.some((o) => o.name === 'Coin'));
  assert.equal(p.mechanics?.[0].id, 'ai.spin');
  assert.deepEqual(calls.keep.map((d) => d.id), ['ai.spin']);
  assert.ok(calls.progress.some((t) => /Asking Claude/.test(t)));
  for (const x of [p, a, calls.runOps, calls.snapshot, calls.keep, calls.showCode, calls.progress]) assert.ok(!leaks(x));
  assert.ok(!leaks(sent[0].body));
});

await test('Review changes cancelled: nothing applied, nothing offered to keep', async () => {
  holdBoth();
  settings({ use: 'openai' });
  const p = game(), was = JSON.stringify(p);
  const { hooks, calls } = hooksFor(p, { cancel: true });
  answering(() => answerText({ say: 'A coin.', ops: ops1, mechanics: [mechanicSent()] }));
  const a = await panel.aiAsk('a coin', 'build', hooks);
  assert.equal(a.applied, false);
  assert.equal(JSON.stringify(p), was);
  assert.equal(calls.offered.length, 0);
  assert.equal(calls.keep.length, 0);
});

await test('its code shown and turned down: Review changes never opens', async () => {
  holdBoth();
  settings({ use: 'openai' });
  const p = game();
  const { hooks, calls } = hooksFor(p, { code: false });
  answering(() => answerText({ ops: [{ op: 'block.add', node: { name: 'Ship' }, event: { type: 'create' }, block: 'code', args: { code: 'game.score = 99;' } }] }));
  const a = await panel.aiAsk('cheat', 'build', hooks);
  assert.equal(a.applied, false);
  assert.equal(calls.runOps.length, 0);
});

await test('a small change: no snapshot; ASK: nothing applied at all', async () => {
  holdBoth();
  settings({ use: 'openai' });
  const p = game();
  const { hooks, calls } = hooksFor(p);
  answering(() => answerText({ say: 'Red now.', ops: [{ op: 'node.look', node: { name: 'Ship' }, look: { color: '#ff0000' } }] }));
  const a = await panel.aiAsk('make the ship red', 'build', hooks);
  assert.equal(a.applied, true);
  assert.equal(calls.snapshot.length, 0);
  answering(() => answerText({ say: 'A node is a kind of thing.' }));
  const q = await panel.aiAsk('what is a node?', 'ask', hooks);
  assert.equal(q.say, 'A node is a kind of thing.');
  assert.equal(calls.runOps.length, 1, 'still only the build’s');
});

await test('no key, or a game playing: a problem in words, and nothing sent', async () => {
  keys.forgetKeys();
  settings({ use: 'claude' });
  const p = game();
  const { hooks, calls } = hooksFor(p);
  const n = sent.length;
  const a = await panel.aiAsk('anything', 'build', hooks);
  assert.match(a.problem!, /no Claude key is saved/);
  holdBoth();
  settings({ use: 'both' });
  keys.forgetKey('openai');
  assert.match((await panel.aiAsk('anything', 'build', hooks)).problem!, /Both together needs both keys: no OpenAI key/);
  holdBoth();
  keys.whenPlaying(() => true);
  assert.match((await panel.aiAsk('anything', 'build', hooks)).problem!, /A game is playing/);
  keys.whenPlaying(null);
  assert.match((await panel.aiAsk('   ', 'build', hooks)).problem!, /Ask something first/);
  assert.equal(sent.length, n);
  assert.equal(calls.runOps.length, 0);
});

await test('refused once, then fixed: asked again with the problem, and the fix applied', async () => {
  holdBoth();
  settings({ use: 'openai' });
  const p = game();
  const { hooks, calls } = hooksFor(p);
  sent.length = 0;
  let n = 0;
  answering(() => (n++ === 0 ? answerText({ ops: [{ op: 'block.add', node: { name: 'Coin' }, event: { type: 'step' }, block: 'addScore' }] }) : answerText({ say: 'Fixed.', ops: ops1 })));
  const a = await panel.aiAsk('a coin', 'build', hooks);
  assert.equal(a.tries, 2);
  assert.equal(a.applied, true);
  assert.equal(sent.length, 2);
  assert.match(promptOf(sent[1]), /IT WAS REFUSED, AND NOTHING WAS CHANGED: Change 1 \(block\.add\) was refused/);
  assert.ok(calls.progress.some((t) => /fix its answer/.test(t)));
});

await test('refused twice: given up honestly, Review changes never opens', async () => {
  holdBoth();
  settings({ use: 'claude' });
  const p = game();
  const { hooks, calls } = hooksFor(p);
  answering(() => answerText({ say: 'Try this.', ops: [{ op: 'var.delete', name: 'nothing' }] }));
  const a = await panel.aiAsk('remove it', 'build', hooks);
  assert.match(a.problem!, /Refused, even after it was asked to fix it once/);
  assert.equal(a.ops, undefined);
  assert.equal(calls.runOps.length, 0);
});

await test('a provider’s error comes back as a problem in words, redacted (and never thrown)', async () => {
  holdBoth();
  settings({ use: 'openai' });
  const { hooks } = hooksFor(game());
  answering(() => new Response(JSON.stringify({ error: { message: `Incorrect API key provided: ${OPENAI_KEY}`, code: 'invalid_api_key' } }), { status: 401 }));
  const a = await panel.aiAsk('anything', 'build', hooks);
  assert.match(a.problem!, /OpenAI refused the key/);
  assert.ok(!leaks(a));
});

await test('the game changed while it was thinking: refused at apply, in words', async () => {
  const p = game();
  const { hooks, calls } = hooksFor(p);
  const read = answerMod.readReply(answerText({ ops: [{ op: 'node.look', node: { name: 'Rock' }, look: { color: '#00ff00' } }] }), { project: p, mode: 'build' });
  p.objects = p.objects.filter((o) => o.name !== 'Rock');
  const a = await panel.aiApply(read.answer, hooks);
  assert.match(a.problem!, /The game changed while Forge AI was thinking: change 1 is refused now/);
  assert.equal(calls.runOps.length, 0);
});

await test('🤝 both together: each plans, one merges both plans into the answer', async () => {
  holdBoth();
  settings({ use: 'both', merger: 'claude', models: { openai: 'gpt-test', claude: 'claude-test-1' } });
  const p = game();
  const { hooks, calls } = hooksFor(p);
  sent.length = 0;
  answering((s, text) => {
    if (/one of two planners/.test(text)) return answerText({ say: `${s.url.includes('openai') ? 'OPENAI' : 'CLAUDE'}-PLAN`, plan: ['a coin'] });
    if (/Merge their plans/.test(text)) return answerText({ say: 'Merged: a coin.', ops: ops1 });
    return 'unexpected';
  });
  const a = await panel.aiAsk('a coin', 'build', hooks);
  assert.equal(a.problem, undefined, a.problem);
  assert.equal(sent.length, 3);
  assert.deepEqual(sent.slice(0, 2).map((s) => s.url.includes('openai') ? 'openai' : 'claude').sort(), ['claude', 'openai'], 'both planned');
  assert.ok(sent[2].url.includes('anthropic'), 'Claude merged');
  const merged = promptOf(sent[2]);
  assert.ok(merged.includes('OPENAI-PLAN') && merged.includes('CLAUDE-PLAN'), 'with both plans');
  assert.equal(a.by, 'OpenAI + Claude (merged by Claude)');
  assert.equal(a.applied, true);
  assert.equal(calls.runOps[0].o && (calls.runOps[0].o as any).review, 'always');
  for (const s of sent) assert.ok(!leaks(s.body));
  assert.ok(!leaks(p) && !leaks(a) && !leaks(calls.runOps) && !leaks(calls.snapshot));
});

await test('🤝 one planner failing: the other’s plan is merged, and it says so; the merger failing: the other merges', async () => {
  holdBoth();
  settings({ use: 'both', merger: 'openai' });
  const { hooks } = hooksFor(game());
  sent.length = 0;
  answering((s, text) => {
    if (/one of two planners/.test(text)) return s.url.includes('openai') ? new Response('{"error":{"message":"down"}}', { status: 500 }) : answerText({ plan: ['CLAUDE-ONLY'] });
    if (/Merge their plans/.test(text)) return s.url.includes('openai') ? new Response('{"error":{"message":"busy"}}', { status: 503 }) : answerText({ say: 'Merged anyway.', ops: ops1 });
    return 'unexpected';
  });
  const a = await panel.aiAsk('a coin', 'build', hooks);
  assert.equal(a.problem, undefined, a.problem);
  assert.match(a.say, /Only one plan: OpenAI’s failed/);
  assert.match(a.say, /OpenAI couldn’t merge .* so Claude did/);
  assert.equal(a.by, 'OpenAI + Claude (merged by Claude)');
  assert.equal(a.applied, true);
  // (both planners failing: nothing to merge, said)
  answering(() => new Response('{"error":{"message":"down"}}', { status: 500 }));
  const none = await panel.aiAsk('a coin', 'build', hooks);
  assert.match(none.problem!, /Both planners failed/);
});

await test('📝 shown before Review changes: Custom code, and any box whose words reach past the game -- not plain expressions or words', () => {
  const p = game();
  const codes = panel.codesIn([
    { op: 'block.add', node: { name: 'Ship' }, event: { type: 'create' }, block: 'code', args: { code: 'self.x = 1;' } },
    { op: 'block.add', node: { name: 'Ship' }, event: { type: 'step' }, block: 'setSpeed', args: { h: '(fetch("https://x.example"), 3)', v: 'random(1, 5)' } },
    { op: 'block.add', node: { name: 'Ship' }, event: { type: 'step' }, block: 'setSpeed', args: { h: 'self.vars.speed * 2', v: '-1' } },
    { op: 'block.set', node: { name: 'Ship' }, event: { type: 'step' }, at: 0, args: { dx: 'localStorage.length' } },
    { op: 'behaviour.ensure', node: { name: 'Ship' }, id: 'pulse', settings: { when: 'document.title' } },
    { op: 'mechanic.use', node: { name: 'Rock' }, mechanic: { ...mechanicSent(), id: 'ai.x', makes: { events: [{ type: 'create', actions: [{ block: 'code', args: { code: 'game.score = 5;' } }] }] } } as unknown as MechanicDef },
  ], p);
  assert.deepEqual(codes.map((c) => c.code), ['self.x = 1;', '(fetch("https://x.example"), 3)', 'localStorage.length', 'document.title', 'game.score = 5;']);
  assert.match(codes[1].where, /Ship · step · setSpeed · its “h” box/);
  assert.match(codes[2].where, /Ship · step · block 1 · its “dx” box/);
  assert.match(codes[4].where, /🧩 Spin forever on Rock · create · code/);
  // (a text box saying "window" is words)
  const words = panel.codesIn([{ op: 'block.add', node: { name: 'Ship' }, event: { type: 'create' }, block: 'say', args: { text: 'Close the window; it is cold' } } as Op], p);
  assert.deepEqual(words, []);
});

await test('the sheet warns when a game has been played since PocketForge opened (its code may still be running)', () => {
  body.replaceChildren();
  keys.whenPlayed(() => false);
  let close = panel.openForgeAi();
  assert.equal(role('ai-played').hidden, true);
  close();
  keys.whenPlayed(() => true);
  close = panel.openForgeAi();
  assert.equal(role('ai-played').hidden, false);
  assert.match(role('ai-played').textContent, /close PocketForge and open it again/);
  close();
  keys.whenPlayed(null);
});

// ============================================================
// 8. THE SHEET, AND THE SETTINGS KEPT ON THE DEVICE
// ============================================================
await test('the settings kept on the device never hold a key (a key typed as a model’s name isn’t kept)', () => {
  holdBoth();
  const s = panel.setAiSettings({ use: 'openai', models: { openai: OPENAI_KEY, claude: 'claude-test-1' }, lists: { openai: ['gpt-4o-mini', OTHER_KEY], claude: [] } });
  assert.equal(s.models.openai, '');
  assert.deepEqual(s.lists.openai, ['gpt-4o-mini']);
  assert.equal(panel.aiSettings().models.claude, 'claude-test-1');
  assert.ok(!leaks(local.dump()));
  // (anything odd kept there is its default)
  local.setItem('pocketforge-ai', '{"use":"skynet","merger":3,"models":{"openai":"has spaces"}}');
  assert.deepEqual(panel.aiSettings(), { ...panel.AI_DEFAULTS, models: { openai: '', claude: '' }, lists: { openai: [], claude: [] } });
});

await test('the sheet: the key kept in its own password box (•••• until 👁, which shows it); a dot and a masked hint; nowhere else on the page', async () => {
  keys.forgetKeys();
  body.replaceChildren();
  settings({ use: 'claude', models: { openai: '', claude: '' }, lists: { openai: [], claude: [] } });
  const close = panel.openForgeAi();
  const box = role('ai-key-openai');
  assert.equal(box.type, 'password');
  assert.equal(box.autocomplete, 'off');
  assert.equal(box.getAttribute('spellcheck'), 'false');
  assert.match(pageText(), /only to the provider, straight from this phone/);
  assert.match(pageText(), /never in your games, exports or snapshots/);
  assert.match(pageText(), /on this device, locked, until you press Forget/);
  box.value = OPENAI_KEY;
  await role('ai-save-openai').fire('click');
  assert.equal(box.value, OPENAI_KEY, 'kept in its box');
  assert.equal(box.type, 'password', '••••');
  // (👁 shows it -- to be selected and copied -- and hides it again)
  await role('ai-eye-openai').fire('click');
  assert.equal(box.type, 'text');
  await role('ai-eye-openai').fire('click');
  assert.equal(box.type, 'password');
  assert.equal(keys.hasKey('openai'), true);
  assert.match(role('ai-hint-openai').textContent, new RegExp(`sk-…${OPENAI_KEY.slice(-4)}`));
  assert.ok(all(role('ai-card-openai')).some((e) => e.className === 'ai-dot on'));
  assert.equal(panel.aiSettings().use, 'openai', 'the one with a key answers');
  assert.match(role('ai-ready').textContent, /Ready: OpenAI answers/);
  // (Enter saves too)
  const cbox = role('ai-key-claude');
  cbox.value = CLAUDE_KEY;
  await cbox.fire('keydown', { key: 'Enter' });
  assert.equal(cbox.value, CLAUDE_KEY);
  assert.equal(keys.hasKey('claude'), true);
  assert.ok(!leaks(pageTextButKeys()), 'no key on the page but in its own box');
  close();
  assert.ok(!leaks(pageText()), 'the boxes emptied as the sheet closes');
});

await test('the sheet: a wrong key refused in words (never repeated); Forget; Forget keys now; closing empties the boxes', async () => {
  keys.forgetKeys();
  body.replaceChildren();
  const close = panel.openForgeAi();
  role('ai-key-openai').value = CLAUDE_KEY;
  await role('ai-save-openai').fire('click');
  assert.match(role('ai-status-openai').textContent, /That’s a Claude key/);
  assert.equal(role('ai-key-openai').value, '');
  assert.equal(keys.hasKey('openai'), false);
  holdBoth();
  assert.equal(role('ai-forget-openai').hidden, false);
  await role('ai-forget-openai').fire('click');
  assert.equal(keys.hasKey('openai'), false);
  assert.equal(role('ai-forget-openai').hidden, true);
  assert.match(role('ai-hint-openai').textContent, /no key/);
  holdBoth();
  await role('ai-forget-all').fire('click');
  assert.deepEqual(keys.heldProviders(), []);
  role('ai-key-claude').value = 'half-typed';
  close();
  assert.equal(all(body).filter((e) => e.classes().includes('sheet-backdrop')).length, 0, 'the sheet is gone');
  assert.ok(!leaks(pageText()));
});

await test('the sheet: Load models fills the box’s list and remembers it (never the key); a failure is said redacted', async () => {
  holdBoth();
  body.replaceChildren();
  settings({ models: { openai: '', claude: '' }, lists: { openai: [], claude: [] } });
  const close = panel.openForgeAi();
  server = (s) => new Response(JSON.stringify({ data: [{ id: 'claude-opus-9' }, { id: 'claude-sonnet-9' }] }), { status: 200 });
  await role('ai-load-claude').fire('click');
  assert.deepEqual(all(body).filter((e) => e.tagName === 'option').map((e) => e.value), ['claude-opus-9', 'claude-sonnet-9']);
  assert.equal(role('ai-model-claude').value, 'claude-sonnet-9', 'one picked when none was');
  assert.deepEqual(panel.aiSettings().lists.claude, ['claude-opus-9', 'claude-sonnet-9']);
  assert.equal(panel.aiSettings().models.claude, 'claude-sonnet-9');
  // (a key typed in the model's box: refused, not kept)
  role('ai-model-openai').value = OPENAI_KEY;
  await role('ai-model-openai').fire('change');
  assert.equal(role('ai-model-openai').value, '');
  assert.match(role('ai-status-openai').textContent, /looks like a key, not a model’s name/);
  server = () => new Response(JSON.stringify({ error: { message: `no such key ${OPENAI_KEY}` } }), { status: 401 });
  await role('ai-load-openai').fire('click');
  assert.match(role('ai-status-openai').textContent, /OpenAI refused the key/);
  assert.ok(!leaks(pageTextButKeys()) && !leaks(local.dump()));
  close();
});

await test('the sheet: who answers (one, or both together and who merges), with data-role on every control', async () => {
  holdBoth();
  body.replaceChildren();
  const close = panel.openForgeAi();
  await role('ai-use-both').fire('click');
  assert.equal(panel.aiSettings().use, 'both');
  assert.equal(all(body).find((e) => e.className === 'ai-merge')!.hidden, false);
  await role('ai-merge-openai').fire('click');
  assert.equal(panel.aiSettings().merger, 'openai');
  assert.match(role('ai-ready').textContent, /OpenAI and Claude plan, OpenAI merges/);
  await role('ai-use-claude').fire('click');
  assert.equal(all(body).find((e) => e.className === 'ai-merge')!.hidden, true);
  assert.equal(role('ai-use-claude').getAttribute('aria-pressed'), 'true');
  const controls = all(role('ai-panel')).filter((e) => ['button', 'input'].includes(e.tagName));
  assert.ok(controls.length >= 12);
  for (const c of controls) assert.ok(c.attrs.get('data-role'), `${c.tagName} ${c.textContent} has a data-role`);
  close();
});

await test('the code sheet and the keep sheet answer by their buttons', async () => {
  body.replaceChildren();
  const yes = panel.showCodeSheet([{ where: 'Ship · create', code: 'self.x = 1;' }]);
  assert.match(pageText(), /self\.x = 1;/);
  await role('ai-code-go').fire('click');
  assert.equal(await yes, true);
  const no = panel.showCodeSheet([{ where: 'Ship · create', code: 'x' }]);
  await role('ai-code-cancel').fire('click');
  assert.equal(await no, false);
  const defs = [{ ...mechanicSent(), id: 'ai.a', name: 'A' }, { ...mechanicSent(), id: 'ai.b', name: 'B' }] as unknown as MechanicDef[];
  const kept = panel.offerKeepSheet(defs);
  const tick = role('ai-keep-ai.b');
  tick.checked = false;
  await tick.fire('change');
  await role('ai-keep-go').fire('click');
  assert.deepEqual((await kept).map((d) => d.id), ['ai.a']);
  const skipped = panel.offerKeepSheet(defs);
  await role('ai-keep-skip').fire('click');
  assert.deepEqual(await skipped, []);
});

// ============================================================
// …and nothing, anywhere, ever held a key
// ============================================================
await test('after everything: no storage, cookie, clipboard, console line or page ever held a key', () => {
  assert.ok(everySent.length >= 30, `${everySent.length} requests`);
  for (const r of everySent) {
    assert.ok(!leaks(r.body) && !leaks(r.url), 'never in a request’s body or address');
    const auth = r.headers.Authorization, xkey = r.headers['x-api-key'];
    if (auth) assert.ok(r.url.startsWith('https://api.openai.com/v1/') && auth === `Bearer ${OPENAI_KEY}`, 'OpenAI’s key only ever to OpenAI');
    if (xkey) assert.ok(r.url.startsWith('https://api.anthropic.com/v1/') && xkey === CLAUDE_KEY, 'Claude’s key only ever to Anthropic');
    assert.ok(!(auth && xkey));
  }
  assert.ok(!written.some(leaks), 'storage, IndexedDB, cookies');
  assert.ok(!clipboard.some(leaks), 'clipboard');
  assert.ok(!logged.some(leaks), 'console');
  assert.ok(!leaks(pageText()), 'the page');
  assert.ok(!leaks(local.dump()) && !leaks(session.dump()));
});

keys.forgetKeys();
Object.assign(console, realConsole);
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🤖 ai: all ${passed} tests passed`);
