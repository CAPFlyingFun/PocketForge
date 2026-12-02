// scripts/test-assistant.mts
// ------------------------------------------------------------
// 🧭 Tests for the Forge Assistant (src/assistant), without a browser:   npx tsx scripts/test-assistant.mts
//
// Everything it uses comes through AssistantDeps, so it's tried with STAND-INS: a project (changes applied by the
// real operations layer, ops/index.ts, with an undo stack), three workflows and a small engine that keeps the
// WorkflowApi contract (asks in order, ⚡ skips what has a default, checks an answer, says which parts are ready),
// a Say it that knows a few sentences, a checker with three issues, and a Feature Finder of four features.
//
//  1. CONTEXT: it / this / that (the node last talked about, else the one picked), "that plant", "the ant",
//     plurals, a part of a name ("the queen"), "my player" / "me" (the playable node, else one called hero), several
//     that fit → a question, picked answers, "that zebra" → not there, what's put in for Say it, undo / again /
//     "faster" said about the last thing.
//  2. ROUTES: what a request is taken as, and why -- undo, redo, again, the way of building (and the rest), hello,
//     help, thanks, check, where / how, a workflow (sure, or offered), a change in a sentence (sure, offered, asked),
//     and the honest "I didn't catch that" with the words it didn't know.
//  3. EACH WAY OF BUILDING through a whole workflow: 🤝 a runOps per part as it's answered, in order; ⚡ one runOps at
//     the end (Review changes always); 🎓 none but "🪄 Do this part for me" (▶ Show me, I did it ✓, ⏭ Go on, 🪄 Do
//     the rest); the request's node answers its node question; the checks ✓ / ✗ and ▶ Play to try it.
//  4. ANSWERS typed: a node by name / plural / "it", a number in words, an option by its place, yes / no, a new
//     node's name; a request isn't taken as an answer ("make it red", "add 1 to the score", "undo that"); ⏭ ↩ ✕;
//     a button tapped twice; a typed button.
//  5. CHECK, WHERE, SAY IT's readings and questions (and after a reload), UNDO, AGAIN, "faster", the way switched
//     in the middle.
//  6. SESSIONS kept on the device: saved and restored with a workflow resumed ("carry on?"), 200 messages, 10
//     conversations, one per game, a name becoming a Home card id, keys not kept, a broken or full store.
//  7. THE DRAWER / SHEET on a stand-in page: sideways a drawer (min: the 🧭 pill, unread dot), upright a sheet
//     (min: the slim bar; the handle dragged between sizes, a sideways drag not), no backdrop, typing and tapping,
//     toggle / close / refresh / another game / destroy.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { register } from 'node:module';
import type { ObjectDef, Project } from '../src/types.ts';
import type { Op } from '../src/ops/types.ts';
import { applyOps, checkOps } from '../src/ops/index.ts';
import type { AssistantDeps, ChatMessage, FeatureRef, Session } from '../src/assistant/types.ts';
import type { Asking, StepOption, WorkflowApi, WorkflowDef, WorkflowMake, WorkflowRun } from '../src/workflows/types.ts';
import type { Here, SayAnswer, SayReading } from '../src/say/types.ts';
import type { Issue } from '../src/checker/types.ts';
import { followup, nameWords, readContext, variants } from '../src/assistant/context.ts';
import { BY, numberIn, offerResume, pickMode, respond, route, yesNo, type ReadyParts, type Route, type Talk } from '../src/assistant/brain.ts';
import { WORKFLOW_API, readyParts } from '../src/workflows/index.ts';
import { blankProject } from '../src/sample.ts';
import { MAX_MESSAGES, MAX_SESSIONS, STORE_KEY, Sessions, gameKeys, memoryStorage, redact, resumeLine, type KeepStorage } from '../src/assistant/sessions.ts';

// (assistant.ts brings its .css in, as Vite does: an empty module here)
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true }; return next(url, ctx); }')}`);

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${((err as Error).stack ?? String(err)).split('\n').slice(0, 6).join('\n   ')}`); }
}

// ============================================================
// The stand-in game
// ============================================================
const node = (id: string, name: string, emoji: string, more: Partial<ObjectDef> = {}): ObjectDef =>
  ({ id, name, sprite: { shape: 'emoji', emoji, color: '#888888', w: 40, h: 40 }, events: [], ...more }) as ObjectDef;

/** Ant (playable, placed), Plant, Rock, Food. */
function game(objects?: ObjectDef[], name = 'Ant Garden'): Project {
  return {
    format: 'pocketforge', version: 1, name, assets: [],
    settings: { width: 800, height: 600, background: '#203020', showScore: true },
    objects: objects ?? [node('o-ant', 'Ant', '🐜', { playable: true }), node('o-plant', 'Plant', '🌱'), node('o-rock', 'Rock', '🪨'), node('o-food', 'Food', '🍎')],
    rooms: [{ id: 'r1', name: 'Room 1', scene: [{ id: 'c1', objectId: 'o-ant', x: 100, y: 100 }] }],
  } as Project;
}
const byName = (p: Project, n: string) => p.objects.find((o) => o.name.toLowerCase() === n.toLowerCase());

// ============================================================
// The stand-in workflows and their engine (the WorkflowApi contract)
// ============================================================
const CONTROLS: WorkflowDef = {
  id: 'pf.controls', name: 'Player controls', icon: '🏃', version: 1, what: 'the player walks with the joystick or the arrow keys',
  words: 'move my player walk walking controls control joystick arrow keys run steer',
  steps: [
    { id: 'player', ask: 'Which node is the player?', kind: 'node', from: 'nodes', must: true, teach: { feature: 'flag-playable', how: 'Pick it in the room.' } },
    { id: 'speed', ask: 'How fast should {player} walk?', kind: 'number', default: 4, min: 1, max: 10, teach: { feature: 'joystick', how: 'Its speed is in the 🕹 joystick block.' } },
  ],
  makes: [
    { kind: 'ops', ops: [{ op: 'node.flag', node: { name: '{player}' }, flag: 'playable', value: true }], title: '{player} is the player', teach: { feature: 'flag-playable', how: 'Tick 🎮 Playable in {player}’s settings.' } },
    { kind: 'ops', ops: [{ op: 'block.add', node: { name: '{player}' }, event: { type: 'step' }, block: 'joystick', args: { speed: '{speed}' as unknown as number } }], title: '{player} walks at speed {speed}', teach: { feature: 'joystick', how: 'Add ⚡ Every frame › 🕹 Move with joystick, speed {speed}.' } },
  ],
  checks: [
    { kind: 'node', node: '{player}', text: '{player} is there' },
    { kind: 'event', node: '{player}', event: { type: 'step' }, text: '{player} moves every frame' },
  ],
};
const HEALTH: WorkflowDef = {
  id: 'pf.health', name: 'Health & damage', icon: '❤️', version: 1, what: 'hit points: hurt, healed, and gone at 0',
  words: 'health hp damage hurt life heal die hit points',
  steps: [
    { id: 'who', ask: 'Which node has health?', kind: 'node', from: 'nodes', must: true },
    { id: 'hp', ask: 'How much health does {who} start with?', kind: 'number', default: 3, min: 1, max: 99 },
  ],
  makes: [
    { kind: 'ops', ops: [{ op: 'var.set', node: { name: '{who}' }, name: 'hp', value: '{hp}' }], title: '{who} starts with {hp} health' },
    { kind: 'ops', ops: [{ op: 'behaviour.ensure', node: { name: '{who}' }, id: 'health' }], title: '{who} can be hurt and healed', teach: { feature: 'behaviour-health', how: 'Add 🧲 Behaviours › ❤️ Health & damage to {who}.' } },
  ],
  checks: [
    { kind: 'var', node: '{who}', name: 'hp', text: '{who} has hp' },
    { kind: 'behaviour', node: '{who}', id: 'health', text: '{who} can be hurt' },
  ],
};
const COLLECT: WorkflowDef = {
  id: 'pf.collect', name: 'Collect things', icon: '🍃', version: 1, what: 'something picked up when it’s touched, for points',
  words: 'collect collecting pick gather carry food coin coins collectible items',
  steps: [
    { id: 'collector', ask: 'Which node does the collecting?', kind: 'node', from: 'nodes', must: true },
    { id: 'thing', ask: 'What does {collector} collect?', kind: 'node', from: 'nodes', allowNew: true, must: true },
  ],
  makes: [
    { kind: 'ops', ops: [{ op: 'node.ensure', name: '{thing}' }], title: 'There’s a {thing}', teach: { feature: 'new-object', how: 'Make a node called {thing} (＋ by Assets).' } },
    { kind: 'ops', ops: [{ op: 'block.add', node: { name: '{collector}' }, event: { type: 'collision', param: '{thing}' }, block: 'addScore', args: { amount: 1 } }], title: '{collector} collects {thing}', teach: { feature: 'collision', how: 'Add 💥 When touching {thing} › 🏆 Add 1 to the score, on {collector}.' } },
  ],
  checks: [{ kind: 'event', node: '{collector}', event: { type: 'collision', param: '{thing}' }, text: '{collector} collects {thing}' }],
};
const JUMP: WorkflowDef = {
  id: 'pf.jump', name: 'Jumping', icon: '🦘', version: 1, what: 'the player jumps',
  words: 'jump jumping hop leap',
  steps: [
    { id: 'who', ask: 'Who jumps?', kind: 'node', from: 'playable', must: true },
    { id: 'how', ask: 'How does {who} jump?', kind: 'choice', must: true, options: [{ value: 'tap', label: 'A tap', icon: '👆' }, { value: 'space', label: '⌨️ The space key' }, { value: 'button', label: '🔘 A jump button' }] },
    { id: 'twice', ask: 'Can {who} jump twice in the air?', kind: 'bool', default: false },
  ],
  makes: [
    { kind: 'ops', ops: [{ op: 'var.set', node: { name: '{who}' }, name: 'jumpBy', value: '{how}' }], title: '{who} jumps on {how}' },
    { kind: 'ops', ops: [{ op: 'var.set', node: { name: '{who}' }, name: 'doubleJump', value: '{twice}' as unknown as boolean }], title: 'Double jump: {twice}' },
  ],
  checks: [{ kind: 'var', node: '{who}', name: 'jumpBy', text: '{who} jumps' }],
};
const DEFS = [CONTROLS, HEALTH, COLLECT, JUMP];

function fillDeep<T>(v: T, a: Record<string, unknown>): T {
  if (typeof v === 'string') {
    const whole = /^\{(\w+)\}$/.exec(v);
    if (whole && whole[1] in a) return a[whole[1]] as T;
    return v.replace(/\{(\w+)\}/g, (all, k: string) => (k in a ? String(a[k]) : all)) as T;
  }
  if (Array.isArray(v)) return v.map((x) => fillDeep(x, a)) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fillDeep(x, a)])) as T;
  return v;
}
const needs = (v: unknown) => [...JSON.stringify(v).matchAll(/\{(\w+)\}/g)].map((m) => m[1]);

/** A small engine keeping the WorkflowApi contract (what's asked, checked, ready, done). */
function engine(defs: WorkflowDef[]): WorkflowApi & { asked: number } {
  const skipped = (run: WorkflowRun, s: WorkflowDef['steps'][number]) => run.mode === 'for' && s.default !== undefined && !s.must;
  /** The answers, and the defaults of the questions ⚡ doesn't ask. */
  const effective = (run: WorkflowRun, def: WorkflowDef) => {
    const a: Record<string, unknown> = {};
    for (const s of def.steps) if (!(s.id in run.answers) && skipped(run, s)) a[s.id] = s.default;
    return { ...a, ...run.answers };
  };
  const ready = (run: WorkflowRun, def: WorkflowDef) => {
    const a = effective(run, def);
    return def.makes.map((m, i) => (needs(m).every((k) => k in a && a[k] !== null && a[k] !== undefined) ? i : -1)).filter((i) => i >= 0);
  };
  const opsOf = (def: WorkflowDef, k: number, a: Record<string, unknown>): Op[] => {
    const m = def.makes[k] as WorkflowMake & { kind: 'ops' };
    return fillDeep(m.ops, a);
  };
  const api: WorkflowApi & { asked: number } = {
    asked: 0,
    workflows: () => defs,
    findWorkflows(text, max = 3) {
      const FILL = new Set(['the', 'a', 'an', 'my', 'to', 'make', 'add', 'set', 'give', 'let', 'have', 'some', 'for', 'me', 'please', 'i', 'want', 'with', 'can', 'you', 'it', 'and', 'of', 'in', 'on', 'how', 'do']);
      const ws = text.toLowerCase().split(/[^a-z]+/).filter((w) => w && !FILL.has(w));
      return defs.map((def) => {
        const words = new Set(def.words.split(' '));
        const score = ws.length ? ws.filter((w) => words.has(w) || words.has(w.replace(/s$/, ''))).length / ws.length : 0;
        return { def, score };
      }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, max);
    },
    checkWorkflow: () => [],
    startRun: (def, mode, _p, answers = {}) => ({ workflow: def.id, version: def.version, mode, answers: { ...answers }, at: null, done: [], startedAt: 0 }),
    asking(run, def, p): Asking | null {
      const asked = def.steps.filter((s) => !skipped(run, s));
      const i = asked.findIndex((s) => !(s.id in run.answers));
      if (i < 0) { run.at = null; return null; }
      const step = asked[i];
      run.at = step.id;
      api.asked++;
      const options: StepOption[] = step.kind === 'node' || step.kind === 'nodes'
        ? p.objects.filter((o) => step.from !== 'playable' || o.playable).map((o) => ({ value: o.name, label: o.name, icon: o.sprite.emoji, node: o.id }))
        : (step.options ?? []).map((o) => ({ ...o }));
      return { step, ask: fillDeep(step.ask, run.answers), options, default: step.default, index: i + 1, of: asked.length, teach: step.teach };
    },
    answer(run, def, p, value) {
      const a = api.asking(run, def, p);
      if (!a) return { ok: false, problem: 'There’s no question being asked.' };
      const s = a.step;
      if (s.kind === 'node' && !p.objects.some((o) => o.name === value) && !s.allowNew) return { ok: false, problem: `There’s no node called “${String(value)}”.` };
      if (s.kind === 'number') {
        const n = Number(value);
        if (!Number.isFinite(n)) return { ok: false, problem: 'That needs a number.' };
        if ((s.min !== undefined && n < s.min) || (s.max !== undefined && n > s.max)) return { ok: false, problem: `It has to be from ${s.min} to ${s.max}.` };
        value = n;
      }
      const before = new Set(ready(run, def));
      run.answers[s.id] = value;
      const parts = ready(run, def).filter((k) => !before.has(k) && !run.done.includes(k));
      const eff = effective(run, def);
      return { ok: true, ops: parts.flatMap((k) => opsOf(def, k, eff)), parts };
    },
    skip(run, def, p) {
      const a = api.asking(run, def, p);
      if (!a) return { ok: false, problem: 'There’s no question being asked.' };
      if (a.step.must && a.step.default === undefined) return { ok: false, problem: 'This one needs an answer.' };
      return api.answer(run, def, p, a.step.default);
    },
    back(run, def) {
      const last = [...def.steps].reverse().find((s) => s.id in run.answers);
      if (last) delete run.answers[last.id];
    },
    markDone(run, parts) { for (const k of parts) if (!run.done.includes(k)) run.done.push(k); },
    remainingOps(run, def) {
      const eff = effective(run, def);
      const parts = ready(run, def).filter((k) => !run.done.includes(k));
      return { ops: parts.flatMap((k) => opsOf(def, k, eff)), parts };
    },
    checkRun(run, def, p) {
      const eff = effective(run, def);
      return (def.checks ?? []).map((c) => {
        const f = fillDeep(c, eff);
        const o = 'node' in f && typeof f.node === 'string' ? byName(p, f.node) : undefined;
        let ok = false;
        if (f.kind === 'node') ok = !!o;
        else if (f.kind === 'event') ok = !!o?.events.some((e) => e.type === f.event.type && (!f.event.param || e.param === f.event.param));
        else if (f.kind === 'behaviour') ok = !!o?.behaviours?.some((b) => b.id === f.id);
        else if (f.kind === 'var') ok = !!o?.vars?.some((v) => v.name === f.name);
        return { text: f.text, ok };
      });
    },
  };
  return api;
}

// ============================================================
// The stand-in Say it, checker and Feature Finder
// ============================================================
const SAY_COLOURS: Record<string, string> = { red: '#ff0000', blue: '#0000ff', green: '#00ff00' };
function reading(said: string, ops: Op[], sure = 1, missed: string[] = []): SayReading { return { intents: [{ kind: 'edit', ops }], missed, sure, said, used: [] }; }
const readings = (...rs: SayReading[]): SayAnswer => ({ kind: 'readings', readings: rs });
/** Knows: make X red / blue / green, make X bigger, make X faster / twice as fast, make a node called X, when tapped
 *  add 1 to the score, spin the rock (two readings, not sure), make the rock fly (a question). */
function fakeSay(text: string, h: Here, p: Project): SayAnswer {
  const t = text.toLowerCase().replace(/[.!?,]/g, '').replace(/\s+/g, ' ').trim();
  const subject = (s: string) => (s === 'it' || s === 'this' ? p.objects.find((o) => o.id === (h.lastNode ?? h.node)) : byName(p, s.replace(/^the /, '')));
  let m: RegExpExecArray | null;
  if ((m = /^make (.+?) (red|blue|green)$/.exec(t))) { const o = subject(m[1]); if (o) return readings(reading(`Make ${o.name} ${m[2]}.`, [{ op: 'node.look', node: { name: o.name }, look: { color: SAY_COLOURS[m[2]] } }])); }
  if ((m = /^make (.+?) bigger$/.exec(t))) { const o = subject(m[1]); if (o) return readings(reading(`Make ${o.name} bigger.`, [{ op: 'node.look', node: { name: o.name }, look: { w: o.sprite.w + 10, h: o.sprite.h + 10 } }])); }
  if ((m = /^make (.+?) (faster|twice as fast)$/.exec(t))) {
    const o = subject(m[1]);
    if (o) { const speed = Number(o.vars?.find((v) => v.name === 'speed')?.value ?? 2); const n = m[2] === 'faster' ? speed + 1 : speed * 2; return readings(reading(`Make ${o.name} ${m[2]}: speed ${n}.`, [{ op: 'var.set', node: { name: o.name }, name: 'speed', value: n }])); }
  }
  if ((m = /^make a node called (\w+)$/.exec(t))) { const n = m[1].charAt(0).toUpperCase() + m[1].slice(1); return readings(reading(`Make a node called ${n}.`, [{ op: 'node.create', name: n }])); }
  if (t === 'when tapped add 1 to the score' && (h.node ?? h.lastNode)) {
    return readings({ intents: [{ kind: 'logic', node: (h.node ?? h.lastNode)!, event: { type: 'tapSelf' }, actions: [{ block: 'addScore', args: { amount: 1 } }] }], missed: [], sure: 1, said: 'When this is tapped: add 1 to the score.', used: [] });
  }
  if (t === 'spin the rock') return readings(reading('Rock moves along every frame.', [{ op: 'block.add', node: { name: 'Rock' }, event: { type: 'step' }, block: 'moveBy', args: { dx: 1, dy: 0 } }], 0.6, ['spin']), reading('Make Rock 60 wide.', [{ op: 'node.look', node: { name: 'Rock' }, look: { w: 60 } }], 0.5, ['spin']));
  if (t === 'make the rock fly') return { kind: 'ask', question: 'Fly how?', options: [{ label: 'Rock moves up every frame', reading: reading('Rock moves up every frame.', [{ op: 'block.add', node: { name: 'Rock' }, event: { type: 'step' }, block: 'moveBy', args: { dx: 0, dy: -1 } }]) }, { label: 'Rock looks like a bird', reading: reading('Rock looks like a bird.', [{ op: 'node.look', node: { name: 'Rock' }, look: { emoji: '🐦' } }]) }] };
  const KNOWN = new Set(['make', 'the', 'a', 'it', 'this', 'red', 'blue', 'green', 'bigger', 'faster', 'node', 'called', 'when', 'tapped', 'add', 'to', 'score', 'my', 'move', 'player', 'and', 'that', ...p.objects.map((o) => o.name.toLowerCase())]);
  return { kind: 'none', missed: t.split(' ').filter((w) => w && !KNOWN.has(w)), hint: 'Try “make the rock red”.' };
}

function fakeCheck(p: Project): Issue[] {
  const out: Issue[] = [];
  const plant = byName(p, 'Plant');
  if (plant && !(p.rooms ?? []).some((r) => r.scene.some((c) => c.objectId === plant.id))) out.push({ id: 'tip:plant', rule: 'unplaced', level: 'tip', text: 'Plant isn’t placed in any room.', where: { node: plant.id } });
  const rock = byName(p, 'Rock');
  if (rock && !rock.events.length) out.push({ id: 'warn:rock', rule: 'no-events', level: 'warning', text: 'Rock has no events: it just sits there.', where: { node: rock.id }, fix: { label: 'Give Rock a When created event', ops: [{ op: 'event.ensure', node: { name: 'Rock' }, event: { type: 'create' } }] } });
  if (!p.objects.some((o) => o.playable)) out.push({ id: 'err:no-player', rule: 'no-player', level: 'error', text: 'No node is playable: the player can’t control anything.', where: {}, fix: { label: 'Set up player controls', workflow: 'pf.controls', answers: { speed: 5 } } });
  return out;
}

const FEATURES: FeatureRef[] = [
  { id: 'joystick', icon: '🕹', title: 'Joystick', what: 'An on-screen joystick.', where: 'A block: Move ▸ Move with joystick.' },
  { id: 'health-bar', icon: '📊', title: 'A health bar', what: 'A bar over a thing.', where: 'A Draw block (📊 Bar).' },
  { id: 'behaviour-health', icon: '❤️', title: 'Health & damage (a behaviour)', what: 'Hit points, hurt and healed.', where: 'Inspector › 🧲 Behaviours › ❤️ Health & fighting.' },
  { id: 'flag-playable', icon: '🎮', title: 'Playable', what: 'The player controls it.', where: 'Inspector › 🎮 Playable.' },
];
/** As the real finder: every word typed must be found. */
const findFeatures = (q: string) => { const ws = q.toLowerCase().split(/\s+/).filter(Boolean); return FEATURES.filter((f) => ws.every((w) => `${f.title} ${f.what} ${f.where} ${f.id}`.toLowerCase().includes(w))); };

// ============================================================
// A bench: the stand-ins, a conversation, and what was asked of the editor
// ============================================================
interface Calls { runOps: { ops: Op[]; by: string; intro?: string; review?: string }[]; shown: string[]; selected: string[]; undos: number; beforeShow: number; typed: string[] }

function standIns(p: Project, opts: { selected?: string; refuse?: () => boolean; upright?: () => boolean; gate?: () => Promise<void>; workflows?: WorkflowApi } = {}) {
  const calls: Calls = { runOps: [], shown: [], selected: [], undos: 0, beforeShow: 0, typed: [] };
  const history: string[] = [];
  const wf = opts.workflows ?? engine(DEFS);
  const deps: AssistantDeps = {
    project: () => p,
    here: () => ({ where: 'room', node: opts.selected, room: 'r1' }),
    say: (text, h) => fakeSay(text, h, p),
    readingOps: (r) => r.intents.flatMap((i): Op[] => (i.kind === 'edit' ? i.ops : [
      { op: 'event.ensure', node: { id: i.node }, event: i.event },
      ...i.actions.map((a): Op => ({ op: 'block.add', node: { id: i.node }, event: i.event, block: a.block, args: a.args as Record<string, string | number | boolean> })),
    ])),
    runOps: async (ops, o) => {
      calls.runOps.push({ ops, by: o.by, intro: o.intro, review: o.review });
      // (as Review changes would: the maker takes a while to tap ✓ Apply)
      await opts.gate?.();
      if (opts.refuse?.()) return null;
      const before = JSON.stringify(p);
      const res = applyOps(p, ops);
      if (!res.ok) return null;
      history.push(before);
      return res;
    },
    checkOps: (ops) => checkOps(p, ops),
    undo: () => { const s = history.pop(); calls.undos++; if (!s) return false; const back = JSON.parse(s) as Project; p.objects = back.objects; p.rooms = back.rooms; p.globals = back.globals; return true; },
    workflows: wf,
    check: () => fakeCheck(p),
    findFeatures,
    showFeature: (id) => { calls.shown.push(id); },
    select: (id) => { calls.selected.push(id); },
    nodePicture: () => null,
    upright: () => opts.upright?.() ?? false,
  };
  return { deps, calls, wf };
}

let tick = 1_800_000_000_000;
const clock = () => (tick += 1000);

function bench(p = game(), opts: { selected?: string; refuse?: () => boolean; storage?: KeepStorage; workflows?: WorkflowApi; readyParts?: ReadyParts } = {}) {
  const { deps, calls, wf } = standIns(p, opts);
  const storage = opts.storage ?? memoryStorage();
  const sessions = new Sessions(storage, clock);
  const session = sessions.current(gameKeys(p));
  const talk: Talk = {
    deps, session, notes: sessions.notes(session), now: clock, readyParts: opts.readyParts,
    post: (m) => sessions.add(session, m),
    save: () => sessions.save(session),
    beforeShow: () => { calls.beforeShow++; },
    type: (t) => { calls.typed.push(t); },
  };
  const msgs = () => session.messages;
  const forgeMsgs = () => msgs().filter((m) => m.from === 'forge');
  const lastForge = () => forgeMsgs()[forgeMsgs().length - 1];
  const say = (text: string) => respond({ kind: 'text', text }, talk);
  /** Tap the newest button whose label matches. */
  const tap = (label: string | RegExp) => {
    for (let i = msgs().length - 1; i >= 0; i--) {
      const m = msgs()[i];
      const c = m.choices?.find((x) => (typeof label === 'string' ? x.label === label : label.test(x.label)));
      if (c) return respond({ kind: 'choice', message: m, id: c.id }, talk);
    }
    throw new Error(`no button ${String(label)} (last: ${JSON.stringify(lastForge()?.choices?.map((c) => c.label))})`);
  };
  const labels = () => lastForge()?.choices?.map((c) => c.label) ?? [];
  const since = (n: number) => msgs().slice(n).filter((m) => m.from === 'forge').map((m) => m.text).join('\n---\n');
  return { p, deps, calls, wf, sessions, session, talk, storage, msgs, lastForge, say, tap, labels, since };
}

// ============================================================
// 1. CONTEXT
// ============================================================
await test('words: a name as words, plurals', () => {
  assert.deepEqual(nameWords('BigRock'), ['big', 'rock']);
  assert.deepEqual(nameWords('Big_Rock'), ['big', 'rock']);
  assert.deepEqual(nameWords('Rock2'), ['rock', '2']);
  assert.ok(variants('enemies').includes('enemy'));
  assert.ok(variants('horses').includes('horse'));
  assert.ok(variants('boxes').includes('box'));
  assert.ok(variants("ant's").includes('ant'));
});

await test('it / this / that: the node last talked about, else the one picked, else the only one; several: a question', () => {
  const p = game();
  assert.equal(readContext('make it red', p, { lastNode: 'o-plant', selected: 'o-rock' }).nodes[0], 'o-plant');
  assert.equal(readContext('make it red', p, { selected: 'o-rock' }).nodes[0], 'o-rock');
  assert.equal(readContext('delete that', p, { lastNode: 'o-food' }).nodes[0], 'o-food');
  const one = game([node('o-x', 'Bee', '🐝')]);
  assert.equal(readContext('make it red', one).nodes[0], 'o-x');
  const cx = readContext('make it red', p);
  assert.equal(cx.ask?.how, 'it');
  assert.deepEqual(cx.ask?.candidates, ['o-ant', 'o-plant', 'o-rock', 'o-food']);
  // (a node that's gone isn't "it")
  assert.equal(readContext('make it red', p, { lastNode: 'o-gone', selected: 'o-rock' }).nodes[0], 'o-rock');
  // ("so that", "make it so": not pointing at a node)
  assert.equal(readContext('add health so that it can die', p, { lastNode: 'o-ant' }).mentions.filter((m) => m.how === 'it').length, 1);
});

await test('"that plant", "the ant", plurals, a part of a name; what is put in for Say it', () => {
  const p = game();
  const cx = readContext('make that plant bigger', p);
  assert.deepEqual(cx.nodes, ['o-plant']);
  assert.equal(cx.sayText, 'make Plant bigger');
  const the = readContext('make the ant red', p);
  assert.deepEqual(the.nodes, ['o-ant']);
  assert.equal(the.sayText, 'make the ant red', '"the ant" is left for Say it to read');
  const rocks = readContext('the rocks', p);
  assert.equal(rocks.mentions[0].node, 'o-rock');
  assert.equal(rocks.mentions[0].plural, true);
  const q = game([node('o-q', 'Ant Queen', '👑'), node('o-r', 'Rock', '🪨')]);
  const queen = readContext('make the queen blue', q);
  assert.deepEqual(queen.nodes, ['o-q']);
  assert.equal(queen.sayText, 'make Ant Queen blue');
  assert.equal(readContext('make it red', p, { lastNode: 'o-rock' }).sayText, 'make Rock red');
  assert.equal(readContext('when it is tapped add 1', p, { lastNode: 'o-rock' }).sayText, 'when it is tapped add 1', '"when it is tapped" is Say it\'s own');
  assert.deepEqual(readContext('make that zebra red', p).missing, ['that zebra']);
  assert.equal(readContext('add 1 to the score', game([node('o-s', 'Score', '🔢')])).sayText, 'add 1 to the score', '"the score" isn\'t replaced');
});

await test('my player / the hero / me: the playable node, else one called hero; several or none: a question', () => {
  const p = game();
  const cx = readContext('make my player red', p);
  assert.deepEqual(cx.nodes, ['o-ant']);
  assert.equal(cx.sayText, 'make Ant red');
  assert.deepEqual(readContext('make me bigger', p).nodes, ['o-ant']);
  assert.equal(readContext('teach me to add health', p).mentions.length, 0, 'teach me: me is the maker');
  assert.equal(readContext('show me where it is', p, { lastNode: 'o-rock' }).mentions.filter((m) => m.how === 'player').length, 0);
  const hero = game([node('o-h', 'Hero', '🦸'), node('o-r', 'Rock', '🪨')]);
  assert.deepEqual(readContext('make the player blue', hero).nodes, ['o-h'], 'none playable: the one called hero');
  const none = game([node('o-a', 'Bee', '🐝'), node('o-r', 'Rock', '🪨')]);
  const ask = readContext('make my player blue', none);
  assert.equal(ask.ask?.how, 'player');
  assert.deepEqual(ask.ask?.candidates, ['o-a', 'o-r']);
  const two = game([node('o-a', 'Bee', '🐝', { playable: true }), node('o-b', 'Wasp', '🐝', { playable: true }), node('o-r', 'Rock', '🪨')]);
  assert.deepEqual(readContext('make my player blue', two).ask?.candidates, ['o-a', 'o-b']);
  assert.deepEqual(readContext('make my player blue', two, { picked: ['o-b'] }).nodes, ['o-b'], 'answered: the one picked');
});

await test('several nodes fit "the ant": a question, the answer taken', () => {
  const p = game([node('o-red', 'Red Ant', '🐜'), node('o-black', 'Black Ant', '🐜'), node('o-rock', 'Rock', '🪨')]);
  const cx = readContext('make the ant blue', p);
  assert.deepEqual(cx.ask?.candidates, ['o-red', 'o-black']);
  const picked = readContext('make the ant blue', p, { picked: ['o-black'] });
  assert.deepEqual(picked.nodes, ['o-black']);
  assert.equal(picked.sayText, 'make Black Ant blue');
  assert.equal(readContext('make the red ant blue', p).nodes[0], 'o-red', 'its whole name: no question');
  const plural = readContext('the ants', p);
  assert.equal(plural.ask, undefined, 'a plural means all of them');
  assert.deepEqual(plural.mentions[0].candidates, ['o-red', 'o-black']);
});

await test('said about the last thing: undo, redo, again, faster', () => {
  for (const t of ['undo', 'Undo that', 'undo it', 'take that back', 'oops, undo', 'undo the last change', 'revert']) assert.deepEqual(followup(t), { kind: 'undo' }, t);
  assert.deepEqual(followup('redo'), { kind: 'redo' });
  for (const t of ['do it again', 'again', 'one more time', 'repeat that', 'Do that again please']) assert.deepEqual(followup(t), { kind: 'again' }, t);
  assert.deepEqual(followup('faster'), { kind: 'more', phrase: 'faster' });
  assert.deepEqual(followup('twice as fast!'), { kind: 'more', phrase: 'twice as fast' });
  assert.deepEqual(followup('make it a bit bigger'), { kind: 'more', phrase: 'a bit bigger' });
  assert.equal(followup('make the rock faster'), null);
  assert.equal(followup('undo the rock'), null);
});

// ============================================================
// 2. ROUTES
// ============================================================
await test('routes: what a request is taken as, and why', () => {
  const b = bench();
  const kind = (t: string) => route(t, b.talk).kind;
  assert.equal(kind('undo that'), 'undo');
  assert.equal(kind('redo'), 'redo');
  assert.equal(kind('do it again'), 'again');
  const teach = route('Teach me to add health', b.talk) as Extract<Route, { kind: 'mode' }>;
  assert.deepEqual([teach.kind, teach.mode, teach.rest], ['mode', 'teach', 'add health']);
  const forMe = route('add health for me', b.talk) as Extract<Route, { kind: 'mode' }>;
  assert.deepEqual([forMe.mode, forMe.rest], ['for', 'add health']);
  assert.equal((route('build it with me', b.talk) as Extract<Route, { kind: 'mode' }>).mode, 'with');
  assert.equal(kind('hi'), 'hello');
  assert.equal(kind('Hello there!'), 'hello');
  assert.equal(kind('what can you do?'), 'help');
  assert.equal(kind('thanks!'), 'thanks');
  for (const t of ['check my game', 'What’s wrong?', 'why doesn’t it work', 'why won’t my ant move', 'it’s not working']) assert.equal(kind(t), 'check', t);
  const where = route('where is the joystick?', b.talk) as Extract<Route, { kind: 'where' }>;
  assert.deepEqual([where.kind, where.rest], ['where', 'the joystick']);
  assert.equal(kind('how do I add health'), 'where');
  const wf = route('make my player move', b.talk) as Extract<Route, { kind: 'workflow' }>;
  assert.equal(wf.kind, 'workflow');
  assert.equal(wf.def.id, 'pf.controls');
  assert.match(wf.why, /Player controls fits best/);
  assert.equal(kind('player health'), 'workflows');
  const say = route('make the rock red', b.talk) as Extract<Route, { kind: 'say' }>;
  assert.equal(say.kind, 'say');
  assert.match(say.why, /every word/);
  assert.equal(kind('spin the rock'), 'readings');
  assert.equal(kind('make the rock fly'), 'say-ask');
  const unknown = route('florp the zazzle', b.talk) as Extract<Route, { kind: 'unknown' }>;
  assert.equal(unknown.kind, 'unknown');
  assert.deepEqual(unknown.missed, ['florp', 'zazzle']);
  assert.equal(kind('   '), 'empty');
  assert.equal(b.msgs().length, 0, 'deciding changes nothing');
});

await test('"faster": about the node last talked about; none yet: which?', () => {
  const b = bench();
  assert.equal(route('faster', b.talk).kind, 'ask-node');
  b.session.lastNode = 'o-plant';
  const r = route('faster', b.talk) as Extract<Route, { kind: 'say' }>;
  assert.equal(r.kind, 'say');
  assert.equal(r.text, 'make Plant faster');
  assert.match(r.why, /Plant, the node last talked about/);
});

// ============================================================
// 3. EACH WAY OF BUILDING, through a whole workflow
// ============================================================
await test('🤝 Build with me: the request names the player; each part applied as it\'s answered, in order', async () => {
  const b = bench();
  await b.say('make my player move');
  assert.equal(b.session.run?.workflow, 'pf.controls');
  assert.match(b.since(0), /Which node is the player\?\n→ Ant, from what you said/);
  assert.equal(b.calls.runOps.length, 1, 'the first part, as its question was answered');
  assert.deepEqual([b.calls.runOps[0].by, b.calls.runOps[0].intro, b.calls.runOps[0].review], [BY, 'Ant is the player', undefined]);
  assert.match(b.lastForge().text, /\(2 of 2\) How fast should Ant walk\?\n\(a number from 1 to 10\)/);
  assert.deepEqual(b.labels(), ['⏭ Skip (4)', '↩ Back', '✕ Stop']);
  await b.say('six');
  assert.equal(b.calls.runOps.length, 2);
  assert.equal(b.calls.runOps[1].intro, 'Ant walks at speed 6');
  const step = byName(b.p, 'Ant')!.events.find((e) => e.type === 'step')!;
  assert.deepEqual(step.actions.map((a) => [a.block, a.args.speed]), [['joystick', 6]]);
  const end = b.lastForge().text;
  assert.match(end, /^✅ 🏃 Player controls: done!/);
  assert.match(end, /✓ Ant is there\n✓ Ant moves every frame\n▶ Play to try it\./);
  assert.equal(b.session.run, undefined, 'finished');
  assert.ok(b.msgs().some((m) => m.text === '✓ Ant walks at speed 6' && m.changes?.length), 'it says what changed');
  assert.equal(b.session.lastNode, 'o-ant');
});

await test('⚡ Build for me: asks only what it must, then one runOps at the end (Review changes)', async () => {
  const b = bench();
  await b.say('add health for me');
  assert.equal(b.session.mode, 'for');
  assert.match(b.since(0), /⚡ Build for me/);
  assert.match(b.lastForge().text, /Which node has health\?/);
  assert.equal(b.calls.runOps.length, 0);
  await b.say('the rock');
  assert.equal(b.calls.runOps.length, 1, 'all of it at once');
  assert.equal(b.calls.runOps[0].review, 'always');
  assert.deepEqual(b.calls.runOps[0].ops.map((o) => o.op), ['var.set', 'behaviour.ensure']);
  assert.equal(byName(b.p, 'Rock')!.vars!.find((v) => v.name === 'hp')!.value, 3, 'its default, not asked');
  assert.match(b.lastForge().text, /✅ ❤️ Health & damage: done!\n✓ Rock has hp\n✓ Rock can be hurt/);
});

await test('🎓 Teach me: nothing made but on 🪄; "the ant" answers its node question, food not (it\'s what the workflow is about); I did it ✓ checks', async () => {
  const b = bench();
  await b.say('teach me to make the ant collect food');
  assert.equal(b.session.mode, 'teach');
  assert.match(b.since(0), /→ Ant, from what you said/);
  assert.match(b.lastForge().text, /What does Ant collect\?\n…or type a name for a new one\./);
  await b.say('food');
  assert.equal(b.calls.runOps.length, 0, 'teaching: nothing made');
  assert.match(b.lastForge().text, /^🎓 There’s a Food\nMake a node called Food/);
  assert.deepEqual(b.labels(), ['▶ Show me', '🪄 Do this part for me', 'I did it ✓', '⏭ Go on']);
  await b.tap('▶ Show me');
  assert.deepEqual(b.calls.shown, ['new-object']);
  assert.equal(b.calls.beforeShow, 1, 'out of the way first');
  await b.tap('🪄 Do this part for me');
  assert.equal(b.calls.runOps.length, 1);
  assert.deepEqual(b.calls.runOps[0].ops, [{ op: 'node.ensure', name: 'Food' }], 'that part alone');
  assert.match(b.lastForge().text, /^🎓 Ant collects Food\nAdd 💥 When touching Food/);
  // (the maker does it in the editor)
  assert.ok(applyOps(b.p, [{ op: 'block.add', node: { name: 'Ant' }, event: { type: 'collision', param: 'Food' }, block: 'addScore', args: { amount: 1 } }]).ok);
  const n = b.msgs().length;
  await b.tap('I did it ✓');
  assert.match(b.since(n), /✓ I can see it: Ant collects Food/);
  assert.equal(b.calls.runOps.length, 1, 'still only the 🪄 part');
  assert.match(b.lastForge().text, /✅ 🍃 Collect things: done!\n✓ Ant collects Food/);
  assert.equal(b.session.run, undefined);
});

await test('the node the player plays answers who picks it up, never what\'s collected or reached (it did: "What\'s collected? → Hero")', async () => {
  // (the real workflows: 🍃 Collectibles asks what's collected first, 🏁 Win & lose which node the player reaches)
  const b = bench(game(), { workflows: WORKFLOW_API });
  b.p.objects.find((o) => o.name === 'Ant')!.playable = true;
  await b.say('with me: add coins the ant collects');
  if (/Did you mean one of these\?/.test(b.since(0))) await b.tap(/Collectibles/);
  assert.match(b.since(0), /What’s collected\?/);
  assert.doesNotMatch(b.since(0), /What’s collected\?\n→ Ant/, 'not what’s collected');
  await b.say('coin');
  assert.match(b.since(0), /→ Ant, from what you said/, 'it waited for who picks one up');
});

await test('🎓 ⏭ Go on leaves a part; at the end 🪄 Do the rest for me makes it', async () => {
  const b = bench();
  await b.say('teach me to add health');
  await b.say('the rock');
  assert.match(b.lastForge().text, /^🎓 Rock can be hurt and healed/);
  await b.say('next');
  assert.match(b.since(b.msgs().length - 3), /on we go/);
  assert.match(b.lastForge().text, /How much health does Rock start with\?\n\(a number from 1 to 99\)/);
  await b.say('5');
  assert.match(b.lastForge().text, /^🎓 Rock starts with 5 health/);
  await b.say('do it for me');
  assert.equal(b.calls.runOps.length, 1);
  const end = b.lastForge();
  assert.match(end.text, /nearly — not all of it is there yet\.\n✓ Rock has hp\n✗ Rock can be hurt/);
  assert.deepEqual(end.choices?.map((c) => c.label), ['🪄 Do the rest for me']);
  await b.tap('🪄 Do the rest for me');
  assert.equal(b.calls.runOps.length, 2);
  assert.match(b.lastForge().text, /the rest is done\n✓ Rock has hp\n✓ Rock can be hurt/);
});

await test('the way switched in the middle: ⚡ takes the defaults and builds the rest at once', async () => {
  const b = bench();
  await b.say('make my player move');
  assert.equal(b.calls.runOps.length, 1);
  await pickMode(b.talk, 'for');
  assert.equal(b.session.mode, 'for');
  assert.equal(b.calls.runOps.length, 2);
  assert.equal(b.calls.runOps[1].review, 'always');
  assert.equal(b.session.run, undefined);
  assert.match(b.lastForge().text, /✅ 🏃 Player controls: done!/);
});

// ============================================================
// 4. ANSWERS typed, ⏭ ↩ ✕
// ============================================================
await test('typed answers matched to the options: a node by name, a plural, with words round it, "it", its place', async () => {
  for (const [said, want] of [['Plant', 'Plant'], ['plants', 'Plant'], ['the plant please', 'Plant'], ['the third one', 'Rock'], ['use the food', 'Food']] as const) {
    const b = bench();
    await b.say('add health');
    await b.say(said);
    assert.match(b.lastForge().text, new RegExp(`How much health does ${want} start with`), said);
  }
  const b = bench();
  b.session.lastNode = 'o-food';
  await b.say('add health');
  await b.say('it');
  assert.match(b.lastForge().text, /How much health does Food start with/);
});

await test('numbers in words, its range checked, yes / no', async () => {
  assert.equal(numberIn('twenty five'), 25);
  assert.equal(numberIn('a hundred'), 100);
  assert.equal(numberIn('2.5 please'), 2.5);
  assert.equal(numberIn('half'), 0.5);
  assert.equal(numberIn('no number'), null);
  assert.equal(yesNo('Yeah'), true);
  assert.equal(yesNo('nope'), false);
  const b = bench();
  await b.say('add health');
  await b.say('Rock');
  await b.say('a hundred');
  assert.match(b.since(b.msgs().length - 3), /✋ It has to be from 1 to 99\./);
  assert.match(b.lastForge().text, /How much health does Rock start with/, 'asked again');
  await b.say('twelve');
  assert.equal(byName(b.p, 'Rock')!.vars!.find((v) => v.name === 'hp')!.value, 12);
});

await test('a new node, named in the answer', async () => {
  const b = bench();
  await b.say('make the ant collect food');
  await b.say('a new one called spider');
  assert.ok(byName(b.p, 'Spider'), 'made');
  assert.ok(byName(b.p, 'Ant')!.events.some((e) => e.type === 'collision' && e.param === 'Spider'));
});

await test('a request in the middle is not an answer: "make it red", "add 1 to the score", "undo that"', async () => {
  const b = bench();
  b.session.lastNode = 'o-plant';
  await b.say('add health');
  await b.say('make it red');
  assert.equal(byName(b.p, 'Plant')!.sprite.color, '#ff0000', 'Say it made it');
  assert.ok(b.session.run, 'the workflow is still there');
  assert.match(b.since(b.msgs().length - 4), /↩ Back to where we were:/);
  assert.match(b.lastForge().text, /Which node has health\?/);
  await b.say('Rock');
  await b.say('add 1 to the score');
  assert.match(b.since(b.msgs().length - 3), /I didn’t catch that as an answer/);
  assert.match(b.lastForge().text, /How much health does Rock start with/);
  const before = b.calls.undos;
  await b.say('undo that');
  assert.equal(b.calls.undos, before + 1, 'undo, not an answer');
});

await test('⏭ skip takes the default, ↩ back asks the one before again, ✕ stop', async () => {
  const b = bench();
  await b.say('make the plant walk with the arrow keys');
  assert.equal(byName(b.p, 'Plant')!.playable, true);
  await b.say('skip');
  assert.equal(b.calls.runOps[1].intro, 'Plant walks at speed 4');
  assert.equal(b.session.run, undefined);

  const c = bench();
  await c.say('make the plant walk with the arrow keys');
  await c.tap('↩ Back');
  assert.match(c.lastForge().text, /Which node is the player\?/);
  assert.equal(c.session.run?.answers.player, undefined, 'its answer forgotten');
  assert.equal(byName(c.p, 'Plant')!.playable, true, 'what was made stays');
  await c.tap('Rock');
  assert.equal(c.calls.runOps.length, 2);
  assert.equal(c.calls.runOps[1].intro, 'Rock is the player');
  // (a button under a question that's been answered: said so, nothing done)
  const asked = c.msgs().filter((m) => m.choices?.some((x) => x.label === 'Rock' && x.picked)).pop()!;
  const runs = c.calls.runOps.length;
  await respond({ kind: 'choice', message: asked, id: asked.choices!.find((x) => x.label === 'Ant')!.id }, c.talk);
  assert.match(c.lastForge().text, /answered already/);
  assert.equal(c.calls.runOps.length, runs);
  assert.equal(c.session.run?.answers.player, 'Rock');
  await c.say('stop');
  assert.equal(c.session.run, undefined);
  assert.match(c.lastForge().text, /✕ Stopped 🏃 Player controls\. What it made stays/);
});

await test('an option by its words or its place, only the playable offered, yes / no', async () => {
  const b = bench();
  await b.say('make my player hop and jump');
  assert.match(b.since(0), /Who jumps\?\n→ Ant, from what you said/);
  assert.deepEqual(b.labels(), ['A tap', '⌨️ The space key', '🔘 A jump button', '↩ Back', '✕ Stop'], 'a must: no ⏭');
  assert.equal(b.lastForge().choices![0].icon, '👆');
  await b.say('the space key please');
  assert.equal(byName(b.p, 'Ant')!.vars!.find((v) => v.name === 'jumpBy')!.value, 'space');
  assert.deepEqual(b.labels(), ['Yes', 'No', '⏭ Skip (no)', '↩ Back', '✕ Stop']);
  await b.say('yeah');
  assert.equal(byName(b.p, 'Ant')!.vars!.find((v) => v.name === 'doubleJump')!.value, true);
  assert.equal(b.session.run, undefined);
  const c = bench();
  await c.say('make my player hop and jump');
  await c.say('the last one');
  assert.equal(byName(c.p, 'Ant')!.vars!.find((v) => v.name === 'jumpBy')!.value, 'button');
  await c.tap('No');
  assert.equal(byName(c.p, 'Ant')!.vars!.find((v) => v.name === 'doubleJump')!.value, false);
  const d = bench();
  await d.say('make my player hop and jump');
  await d.say('2');
  assert.equal(byName(d.p, 'Ant')!.vars!.find((v) => v.name === 'jumpBy')!.value, 'space', 'its place');
  const e = bench();
  await e.say('make my player hop and jump');
  await e.say('key or button');
  assert.match(e.lastForge().text, /How does Ant jump\?/, 'two fit as well as each other: asked again');
  assert.equal(e.session.run?.answers.how, undefined);
  await e.say('a jump');
  assert.equal(byName(e.p, 'Ant')!.vars!.find((v) => v.name === 'jumpBy')!.value, 'button', 'the one whose words it says most of');
});

await test('skip / back / stop with nothing under way, ↩ Back at the first question, "ok" isn\'t a yes to a change', async () => {
  const b = bench();
  await b.say('stop');
  assert.equal(b.lastForge().text, 'There’s nothing under way to stop.');
  await b.say('back');
  assert.match(b.lastForge().text, /no workflow under way/);
  await b.say('add health');
  await b.say('back');
  assert.match(b.since(b.msgs().length - 3), /That’s the first question/);
  assert.match(b.lastForge().text, /Which node has health\?/);
  await b.say('rock');
  await b.say('5');
  assert.match(b.lastForge().text, /✅/);
  await b.say('do it again');
  assert.deepEqual(b.labels(), ['▶ ❤️ Health & damage again']);
  await b.say('ok');
  assert.equal(b.lastForge().text, '🙂 You’re welcome!', '"ok" is a thank-you');
  await b.say('do it again');
  await b.say('yes');
  assert.equal(b.session.run?.workflow, 'pf.health', 'a clear yes taps its one button');
});

await test('a workflow that isn\'t there any more, or has changed: said so, dropped', async () => {
  const b = bench();
  b.session.run = { workflow: 'pf.gone', version: 1, mode: 'with', answers: {}, at: null, done: [], startedAt: 0 };
  assert.match(resumeLine(b.session.run, undefined, b.p), /can’t find any more/);
  assert.ok(offerResume(b.talk, resumeLine(b.session.run, undefined, b.p)));
  assert.deepEqual(b.labels(), ['✕ Drop it']);
  await b.say('make the rock red');
  assert.equal(byName(b.p, 'Rock')!.sprite.color, '#ff0000', 'the rest goes on');
  await b.tap('✕ Drop it');
  assert.equal(b.session.run, undefined);
  b.session.run = { workflow: 'pf.health', version: 7, mode: 'with', answers: {}, at: null, done: [], startedAt: 0 };
  assert.ok(offerResume(b.talk, resumeLine(b.session.run, HEALTH, b.p)));
  assert.deepEqual(b.labels(), ['▶ Start Health & damage again', '✕ Drop it']);
  await b.tap('▶ Start Health & damage again');
  assert.equal(b.session.run?.version, 1);
});

await test('stand-ins that throw: the conversation goes on, honestly', async () => {
  const b = bench();
  b.deps.workflows.findWorkflows = () => { throw new Error('no index'); };
  b.deps.say = () => { throw new Error('no packs'); };
  await b.say('make my player move');
  assert.match(b.lastForge().text, /^I didn’t catch that\./);
  const c = bench();
  c.deps.runOps = async () => { throw new Error('the project is locked'); };
  await c.say('make the rock red');
  assert.match(c.since(1), /✋ That didn’t work: the project is locked/);
  assert.match(c.lastForge().text, /^Nothing was changed\./);
  const d = bench();
  d.deps.project = () => { throw new Error('no project'); };
  await d.say('hello');
  assert.match(d.lastForge().text, /✋ Something went wrong on my side: no project/);
  assert.match(d.talk.why ?? '', /error/);
});

await test('a button typed: "health" picks the workflow offered, "no" its ✕', async () => {
  const b = bench();
  await b.say('player health');
  assert.match(b.lastForge().text, /^Did you mean one of these\?/);
  assert.deepEqual(b.labels(), ['🏃 Player controls', '❤️ Health & damage', '✕ None of these']);
  await b.say('health');
  assert.equal(b.session.run?.workflow, 'pf.health');
  const c = bench();
  await c.say('player health');
  await c.say('no');
  assert.match(c.lastForge().text, /^OK\. Say it another way/);
});

// ============================================================
// 5. CHECK, WHERE, SAY IT, UNDO, AGAIN, CONTEXT IN REQUESTS
// ============================================================
await test('🩺 check: errors first, each fix one tap (changes, or a workflow with its answers), 👀 a node', async () => {
  const p = game([node('o-ant', 'Ant', '🐜'), node('o-plant', 'Plant', '🌱'), node('o-rock', 'Rock', '🪨')]);
  const b = bench(p);
  await b.say("what's wrong?");
  const m = b.lastForge();
  assert.match(m.text, /^🩺 I found 3 things to look at \(1 will stop the game doing what it says\):\n⛔ No node is playable.*\n⚠️ Rock has no events.*\n💡 Plant isn’t placed/);
  assert.deepEqual(m.choices?.map((c) => c.label), ['⛔ Set up player controls', '⚠️ Give Rock a When created event', '👀 Plant']);
  await b.tap('👀 Plant');
  assert.deepEqual(b.calls.selected, ['o-plant']);
  await b.tap('⚠️ Give Rock a When created event');
  assert.equal(b.calls.runOps[0].intro, '🩺 Give Rock a When created event');
  assert.match(b.lastForge().text, /^✓ Fixed: Give Rock a When created event/);
  await b.tap('⚠️ Give Rock a When created event');
  assert.match(b.lastForge().text, /fixed already/);
  await b.tap('⛔ Set up player controls');
  assert.equal(b.session.run?.workflow, 'pf.controls');
  assert.equal(b.session.run?.answers.speed, 5, 'the fix\'s answers');
  await b.say('ant');
  assert.equal(byName(b.p, 'Ant')!.playable, true);
  assert.deepEqual(byName(b.p, 'Ant')!.events.find((e) => e.type === 'step')!.actions[0].args.speed, 5);
  const clean = bench();
  clean.p.rooms![0].scene.push({ id: 'c2', objectId: 'o-plant', x: 1, y: 1 });
  clean.p.objects.find((o) => o.name === 'Rock')!.events.push({ type: 'create', actions: [] });
  await clean.say('check my game');
  assert.match(clean.lastForge().text, /found nothing wrong/);
});

await test('🔎 where / how: the Feature Finder\'s best few, ▶ Show me; how: 🎓 Teach me the workflow', async () => {
  const b = bench();
  await b.say('where is the joystick?');
  assert.match(b.lastForge().text, /^🔎 Here’s where:\n🕹 Joystick — A block/);
  await b.tap('▶ Show me: 🕹 Joystick');
  assert.deepEqual(b.calls.shown, ['joystick']);
  assert.equal(b.calls.beforeShow, 1);
  await b.say('how do I add health');
  assert.deepEqual(b.labels(), ['▶ Show me: 📊 A health bar', '▶ Show me: ❤️ Health & damage (a behaviour)', '🎓 Teach me: ❤️ Health & damage'], 'each word alone, when all of them find nothing');
  await b.tap('🎓 Teach me: ❤️ Health & damage');
  assert.equal(b.session.run?.mode, 'teach');
  assert.equal(b.session.mode, 'teach');
  await b.say('where is');
  assert.match(b.lastForge().text, /What are you looking for\?/);
  await b.tap('Where is…?');
  assert.deepEqual(b.calls.typed, ['Where is the ']);
  await b.say('where is the trampoline');
  assert.match(b.lastForge().text, /I couldn’t find “the trampoline”/);
});

await test('💬 Say it: sure → applied; not sure → its readings to pick; its question; after a reload too', async () => {
  const b = bench();
  await b.say('make the rock red');
  assert.equal(b.calls.runOps[0].intro, 'I understood: Make Rock red.');
  assert.match(b.lastForge().text, /^✓ Make Rock red\./);
  assert.equal(b.session.lastNode, 'o-rock');
  await b.say('spin the rock');
  assert.match(b.lastForge().text, /I’m not sure which you mean \(I didn’t know “spin”\)/);
  assert.deepEqual(b.labels(), ['Rock moves along every frame.', 'Make Rock 60 wide.', '✕ None of these']);
  // (the page loaded again: the conversation from the device; Say it asked again about the request)
  const s2 = new Sessions(b.storage, clock);
  const kept = s2.current(gameKeys(b.p));
  const talk2: Talk = { ...b.talk, session: kept, notes: s2.notes(kept), post: (m) => s2.add(kept, m), save: () => s2.save(kept) };
  const offer = kept.messages[kept.messages.length - 1];
  await respond({ kind: 'choice', message: offer, id: offer.choices![1].id }, talk2);
  assert.equal(byName(b.p, 'Rock')!.sprite.w, 60);
  await b.say('make the rock fly');
  assert.match(b.lastForge().text, /^💬 Fly how\?/);
  await b.tap('Rock looks like a bird');
  assert.equal(byName(b.p, 'Rock')!.sprite.emoji, '🐦');
  await b.say('when tapped add 1 to the score');
  assert.ok(byName(b.p, 'Rock')!.events.some((e) => e.type === 'tapSelf'), 'game logic on the node last talked about');
});

await test('context in requests: "it", "that plant", "my player"; which ant? asked, and answered', async () => {
  const b = bench();
  await b.say('make the plant bigger');
  await b.say('make it red');
  assert.equal(byName(b.p, 'Plant')!.sprite.color, '#ff0000');
  await b.say('make that rock blue');
  assert.equal(byName(b.p, 'Rock')!.sprite.color, '#0000ff');
  await b.say('make my player green');
  assert.equal(byName(b.p, 'Ant')!.sprite.color, '#00ff00');
  const p = game([node('o-red', 'Red Ant', '🐜'), node('o-black', 'Black Ant', '🐜'), node('o-rock', 'Rock', '🪨')]);
  const c = bench(p);
  await c.say('make the ant blue');
  assert.match(c.lastForge().text, /Which one do you mean by “the ant”\?/);
  assert.deepEqual(c.lastForge().choices?.map((x) => [x.label, x.node]), [['Red Ant', 'o-red'], ['Black Ant', 'o-black'], ['✕ Never mind', undefined]]);
  await c.tap('Black Ant');
  assert.equal(byName(c.p, 'Black Ant')!.sprite.color, '#0000ff');
  assert.equal(c.session.lastNode, 'o-black');
});

await test('↶ undo that; nothing to undo; ↷ redo is the top bar\'s', async () => {
  const b = bench();
  await b.say('make the rock red');
  await b.say('undo that');
  assert.equal(b.lastForge().text, '↶ Undone.');
  assert.equal(byName(b.p, 'Rock')!.sprite.color, '#888888');
  await b.say('undo');
  assert.equal(b.lastForge().text, 'Nothing to undo.');
  await b.say('redo');
  assert.match(b.lastForge().text, /↷ at the top/);
});

await test('🔁 again and ⏩ faster: the last thing, said again to the game as it is now', async () => {
  const b = bench();
  await b.say('do it again');
  assert.match(b.lastForge().text, /Do what again\?/);
  await b.say('make the plant faster');
  assert.equal(byName(b.p, 'Plant')!.vars!.find((v) => v.name === 'speed')!.value, 3);
  await b.say('do it again');
  assert.equal(byName(b.p, 'Plant')!.vars!.find((v) => v.name === 'speed')!.value, 4);
  await b.say('twice as fast');
  assert.equal(byName(b.p, 'Plant')!.vars!.find((v) => v.name === 'speed')!.value, 8);
  const c = bench();
  await c.say('faster');
  assert.match(c.lastForge().text, /“faster” — for which node\?/);
  await c.tap('Rock');
  assert.equal(byName(c.p, 'Rock')!.vars!.find((v) => v.name === 'speed')!.value, 3);
});

await test('the honest "I didn\'t catch that": the words it didn\'t know, and things it does know', async () => {
  const b = bench();
  await b.say('florp the zazzle');
  const m = b.lastForge();
  assert.match(m.text, /^I didn’t catch that\.\nWords I don’t know here: “florp”, “zazzle”\.\n💬 Try “make the rock red”\.\nThese I do know:$/);
  assert.equal(m.choices?.length, 4);
  assert.deepEqual(m.choices?.map((c) => c.label), ['Make my player move', 'Add health', 'Coins to collect', 'Check my game']);
  await b.tap('Add health');
  assert.equal(b.session.run?.workflow, 'pf.health', 'a chip is said as if typed');
  assert.equal(b.msgs().filter((x) => x.from === 'me' && x.text === 'Add health').length, 1);
  const c = bench();
  await c.say('hello');
  assert.match(c.lastForge().text, /^👋 Hi!/);
  assert.equal(c.lastForge().choices?.length, 5);
  await c.say('help');
  assert.match(c.lastForge().text, /I don’t understand everything/);
  await c.say('thanks');
  assert.equal(c.lastForge().text, '🙂 You’re welcome!');
});

await test('a refused or cancelled change: nothing changed, said so; ⚡ can build it again', async () => {
  let refuse = true;
  const b = bench(game(), { refuse: () => refuse });
  await b.say('make the rock red');
  assert.match(b.lastForge().text, /^Nothing was changed\./);
  await b.say('add health for me');
  await b.say('rock');
  assert.match(b.lastForge().text, /^Nothing was changed\. ❤️ Health & damage is ready whenever you are\./);
  assert.ok(b.session.run, 'kept');
  refuse = false;
  await b.tap('⚡ Build it now');
  assert.match(b.lastForge().text, /✅ ❤️ Health & damage: done!/);
});

// ============================================================
// 5b. THE REAL WORKFLOWS (workflows/index.ts): 🪙 Collectibles on an empty game, each way of building
// ============================================================
const real = (refuse?: () => boolean) => bench(blankProject(), { workflows: WORKFLOW_API, readyParts, refuse });
const placed = (p: Project, name: string) => { const o = byName(p, name); return o ? (p.rooms ?? []).flatMap((r) => r.scene).filter((c) => c.objectId === o.id).length : 0; };

await test('the real engine, 🤝 Build with me: 🪙 Collectibles part by part as it\'s answered, in the order they\'re ready', async () => {
  const b = real();
  assert.equal(route('coins to collect', b.talk).kind, 'workflow');
  await b.say('coins to collect');
  assert.equal(b.session.run?.workflow, 'pf.collectibles');
  assert.match(b.lastForge().text, /What’s collected\?\n…or type a name for a new one\./);
  assert.deepEqual(b.labels(), ['＋ Coin (new)', '⏭ Skip (Coin (new))', '✕ Stop']);
  await b.tap('＋ Coin (new)');
  assert.deepEqual(b.calls.runOps.map((c) => c.intro), ['Coin: what’s collected']);
  assert.ok(byName(b.p, 'Coin'), 'made');
  assert.match(b.lastForge().text, /Who picks up a Coin\?/);
  await b.say('the player');
  await b.say('3');
  await b.say('ding');
  await b.say('four');
  await b.say('skip');
  assert.equal(b.calls.runOps.length, 4, 'one runOps a part, as each is ready');
  const intros = b.calls.runOps.map((c) => c.intro ?? '');
  assert.equal(intros[0], 'Coin: what’s collected');
  assert.equal(intros[1], 'Picked up: a ding (no sound file needed)', 'the engine’s own words');
  assert.equal(intros[2], '4 Coins round the room');
  assert.match(intros[3], /^A Coin picked up by the player .* is worth 3$/);
  assert.ok(b.calls.runOps.every((c) => c.by === BY && c.review === undefined));
  assert.equal(placed(b.p, 'Coin'), 4);
  const use = byName(b.p, 'Coin')!.behaviours!.find((x) => x.id === 'collectible')!;
  assert.equal(use.settings!.amount, 3);
  assert.equal(use.settings!.sound ?? 'ding', 'ding', '(a default isn’t kept)');
  const end = b.lastForge().text;
  assert.match(end, /^✅ 🪙 Collectibles: done!\n✓ Coin is in the game\n✓ Coins are placed in the room\n✓ A Coin can be picked up\n▶ Play to try it\.$/);
  assert.equal(b.session.run, undefined);
});

await test('the real engine, ⚡ Build for me: nothing it must ask, so all of it at once (Review changes)', async () => {
  const b = real();
  await b.say('coins to collect for me');
  assert.equal(b.calls.runOps.length, 1);
  assert.equal(b.calls.runOps[0].review, 'always');
  assert.deepEqual([...new Set(b.calls.runOps[0].ops.map((o) => o.op))], ['node.ensure', 'copy.ensure', 'behaviour.ensure', 'setting.set']);
  assert.equal(placed(b.p, 'Coin'), 5, 'its defaults');
  assert.match(b.lastForge().text, /^✅ 🪙 Collectibles: done!/);
  assert.equal(b.msgs().filter((m) => /\(\d of \d\)|\?\n/.test(m.text) && m.from === 'forge' && m.choices?.some((c) => c.id.startsWith('wf.opt|'))).length, 0, 'nothing asked');
});

await test('the real engine, 🎓 Teach me: each part taught as it\'s ready (the engine\'s words), made only on 🪄; I did it ✓; ⏭ Go on, then 🪄 the rest', async () => {
  const b = real();
  await b.say('teach me coins to collect');
  assert.equal(b.session.run?.mode, 'teach');
  assert.match(b.lastForge().text, /What’s collected\?\n🎓 Pick the node in Assets/);
  assert.ok(b.labels().includes('▶ Show me'));
  await b.say('coin');
  assert.equal(b.calls.runOps.length, 0);
  assert.match(b.lastForge().text, /^🎓 Coin: what’s collected\nMake the node \(＋ in Assets\)/);
  const want = readyParts(b.session.run!, WORKFLOW_API.workflows().find((d) => d.id === 'pf.collectibles')!, b.p)[0];
  await b.tap('🪄 Do this part for me');
  assert.deepEqual(b.calls.runOps[0].ops, want.ops, 'that part alone, as the engine says it');
  let taps = 1, did = 0, passed = 0;
  for (let guard = 0; guard < 30 && b.session.run; guard++) {
    const labels = b.labels();
    if (labels.includes('🪄 Do this part for me')) {
      const card = b.lastForge().text;
      if (/round the room/.test(card) && !passed) { passed++; await b.tap('⏭ Go on'); continue; }
      if (/Picked up/.test(card) && !did) {
        // (the maker does it by hand: the part's own changes, in the editor)
        const u = readyParts(b.session.run!, WORKFLOW_API.workflows().find((d) => d.id === 'pf.collectibles')!, b.p).find((x) => /Picked up/.test(x.title))!;
        assert.ok(applyOps(b.p, u.ops).ok);
        did++;
        await b.tap('I did it ✓');
        continue;
      }
      taps++;
      await b.tap('🪄 Do this part for me');
    } else if (labels.some((l) => l.startsWith('⏭ Skip'))) await b.say('skip');
    else break;
  }
  assert.equal(did, 1);
  assert.equal(passed, 1);
  assert.equal(b.calls.runOps.length, taps, 'made only on 🪄');
  const end = b.lastForge();
  assert.match(end.text, /nearly — not all of it is there yet\.\n✓ Coin is in the game\n✗ Coins are placed in the room\n✓ A Coin can be picked up/);
  await b.tap('🪄 Do the rest for me');
  assert.equal(placed(b.p, 'Coin'), 5);
  assert.match(b.lastForge().text, /the rest is done\n✓ Coin is in the game\n✓ Coins are placed in the room\n✓ A Coin can be picked up/);
});

await test('the real engine, 🤝: a part refused or cancelled isn\'t offered again with every answer; 🪄 does the rest at the end', async () => {
  let n = 0;
  const b = real(() => n++ === 0);
  await b.say('coins to collect');
  await b.tap('＋ Coin (new)');
  assert.match(b.since(b.msgs().length - 3), /✋ Coin: what’s collected: nothing was changed/);
  for (const a of ['the player', '3', 'ding', '4', 'skip']) await b.say(a);
  const attempts = b.calls.runOps.filter((c) => c.ops.some((o) => o.op === 'node.ensure')).length;
  assert.equal(attempts, 1, 'not again with every answer');
  assert.deepEqual(b.lastForge().choices?.map((c) => c.label), ['🪄 Do the rest for me']);
  await b.tap('🪄 Do the rest for me');
  assert.ok(byName(b.p, 'Coin'));
  assert.equal(placed(b.p, 'Coin'), 4);
  assert.match(b.lastForge().text, /✓ A Coin can be picked up/);
});

// ============================================================
// 6. SESSIONS
// ============================================================
await test('kept on the device: one per game, restored with its workflow, and "carry on?"', async () => {
  const storage = memoryStorage();
  const b = bench(game(), { storage });
  await b.say('make my player move');
  assert.equal(b.session.title, 'make my player move');
  const raw = storage.getItem(STORE_KEY)!;
  assert.ok(raw.includes('pf.controls'), 'saved on every message');
  // (the page loaded again)
  const s2 = new Sessions(storage, clock);
  const kept = s2.current(gameKeys(b.p));
  assert.equal(kept.id, b.session.id);
  assert.deepEqual(kept.run?.answers, { player: 'Ant' });
  assert.equal(kept.lastNode, 'o-ant');
  assert.equal(kept.messages.length, b.session.messages.length);
  const talk2: Talk = { ...b.talk, session: kept, notes: s2.notes(kept), post: (m) => s2.add(kept, m), save: () => s2.save(kept) };
  const line = resumeLine(kept.run!, CONTROLS, b.p);
  assert.equal(line, 'We were setting up 🏃 Player controls for Ant — carry on?');
  assert.ok(offerResume(talk2, line));
  const offer = kept.messages[kept.messages.length - 1];
  assert.deepEqual(offer.choices?.map((c) => c.label), ['▶ Carry on', '✕ Drop it']);
  await respond({ kind: 'choice', message: offer, id: offer.choices![0].id }, talk2);
  assert.match(kept.messages[kept.messages.length - 1].text, /How fast should Ant walk\?/);
  await respond({ kind: 'text', text: '7' }, talk2);
  assert.equal(kept.run, undefined, 'finished after the reload');
  assert.equal(b.calls.runOps.length, 2);
  // (another game: a conversation of its own)
  const other = s2.current(['Bee World']);
  assert.notEqual(other.id, kept.id);
  assert.equal(s2.current(gameKeys(b.p)).id, kept.id);
  assert.equal(resumeLine({ ...kept.run ?? { workflow: 'pf.controls', version: 9, mode: 'with', answers: {}, at: null, done: [], startedAt: 0 }, version: 9 }, CONTROLS, b.p), 'We were setting up 🏃 Player controls, and it’s changed since — start it again?');
});

await test('200 messages kept (the oldest go), 10 conversations (the newest), their notes with them', () => {
  const s = new Sessions(memoryStorage(), clock);
  const a = s.current(['Game A']);
  for (let i = 0; i < MAX_MESSAGES + 7; i++) s.add(a, { from: i % 2 ? 'forge' : 'me', text: `m${i}`, at: clock() });
  assert.equal(a.messages.length, MAX_MESSAGES);
  assert.equal(a.messages[0].text, 'm7');
  assert.equal(a.title, 'm0', 'its first request, as a title');
  s.notes(a).again = { say: 'x' };
  for (let g = 0; g < MAX_SESSIONS + 3; g++) s.add(s.current([`Game ${g}`]), { from: 'me', text: 'hi', at: clock() });
  assert.equal(s.all().length, MAX_SESSIONS);
  assert.ok(!s.all().some((x) => x.id === a.id), 'the oldest went');
  const again = s.current(['Game A']);
  assert.notEqual(again.id, a.id, 'a fresh one for that game');
  assert.equal(s.notes(again).again, undefined);
  assert.ok(s.all().length <= MAX_SESSIONS);
});

await test('a game kept in Your games for the first time keeps its conversation; keys are not kept; a broken or full store', () => {
  const storage = memoryStorage();
  const s = new Sessions(storage, clock);
  const p = game();
  const before = s.current(gameKeys(p));
  s.add(before, { from: 'me', text: 'my key is sk-proj-ABCDEFGHIJKLMNOPQRSTUV123 ok', at: clock() });
  assert.equal(before.messages[0].text, 'my key is [hidden] ok');
  assert.ok(!storage.getItem(STORE_KEY)!.includes('sk-proj-'));
  assert.equal(redact('ghp_abcdefghijklmnopqrstuvwxyz0123'), '[hidden]');
  p.libraryId = 'lib-123';
  const after = s.current(gameKeys(p));
  assert.equal(after.id, before.id);
  assert.equal(after.game, 'lib-123');
  const broken = memoryStorage();
  broken.setItem(STORE_KEY, '{not json');
  assert.equal(new Sessions(broken, clock).all().length, 0, 'started afresh, no crash');
  let room = 3000;
  const full: KeepStorage = { getItem: () => null, setItem: (_k, v) => { if (v.length > room) throw new Error('QuotaExceededError'); } };
  const f = new Sessions(full, clock);
  for (let g = 0; g < 6; g++) { const x = f.current([`G${g}`]); for (let i = 0; i < 6; i++) f.add(x, { from: 'me', text: 'a fairly long message to fill the store up quickly', at: clock() }); }
  assert.ok(f.all().length < 6, 'the oldest given up');
  room = 10;
  const last = f.current(['G5']);
  f.add(last, { from: 'me', text: 'still works', at: clock() });
  assert.equal(f.inMemory, true, 'kept in memory once the device refuses');
  assert.equal(last.messages[last.messages.length - 1].text, 'still works');
});

// ============================================================
// 7. THE DRAWER / SHEET on a stand-in page
// ============================================================
type Listener = (e: FakeEvent) => void;
interface FakeEvent { type: string; target?: unknown; clientX?: number; clientY?: number; pointerId?: number; key?: string; preventDefault(): void; stopPropagation(): void }
const ev = (type: string, more: Partial<FakeEvent> = {}): FakeEvent => ({ type, preventDefault() {}, stopPropagation() {}, ...more });
class FakeNode {
  parent: FakeEl | null = null;
  remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } }
  replaceWith(n: FakeNode) { const p = this.parent; if (!p) return; const i = p.children.indexOf(this); n.remove(); n.parent = p; p.children[i] = n; this.parent = null; }
  get textContent(): string { return ''; }
}
class FakeText extends FakeNode { constructor(public text: string) { super(); } get textContent() { return this.text; } }
class FakeEl extends FakeNode {
  children: FakeNode[] = [];
  attrs = new Map<string, string>();
  listeners: Record<string, Listener[]> = {};
  style: Record<string, unknown> & { setProperty(k: string, v: string): void; removeProperty(k: string): void } = Object.assign(Object.create(null), {
    setProperty(this: Record<string, unknown>, k: string, v: string) { this[k] = v; },
    removeProperty(this: Record<string, unknown>, k: string) { delete this[k]; },
  });
  className = '';
  value = '';
  hidden = false;
  scrollTop = 0;
  scrollHeight = 500;
  clientHeight = 300;
  rect = { left: 0, top: 0, right: 400, bottom: 466, width: 400, height: 466 };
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
  toggleAttribute(k: string, on?: boolean) { const want = on ?? !this.attrs.has(k); if (want) this.attrs.set(k, ''); else this.attrs.delete(k); return want; }
  addEventListener(t: string, fn: Listener) { (this.listeners[t] ??= []).push(fn); }
  removeEventListener(t: string, fn: Listener) { this.listeners[t] = (this.listeners[t] ?? []).filter((x) => x !== fn); }
  dispatch(e: FakeEvent) { e.target ??= this; for (const fn of [...(this.listeners[e.type] ?? [])]) fn(e); }
  click() { this.dispatch(ev('click')); }
  appendChild(n: FakeNode) { n.remove(); n.parent = this; this.children.push(n); return n; }
  append(...ns: (FakeNode | string)[]) { for (const n of ns) this.appendChild(typeof n === 'string' ? new FakeText(n) : n); }
  replaceChildren(...ns: FakeNode[]) { for (const c of this.children) c.parent = null; this.children = []; this.append(...ns); }
  get textContent(): string { return this.children.map((c) => c.textContent).join(''); }
  set textContent(v: string) { this.replaceChildren(new FakeText(v)); }
  focus() { /* nothing */ }
  setPointerCapture() { /* nothing */ }
  getBoundingClientRect() { return this.rect; }
  all(): FakeEl[] { return this.children.flatMap((c) => (c instanceof FakeEl ? [c, ...c.all()] : [])); }
  /** (simple selectors only: tag, .class, [attr] and [attr="value"], and lists of them) */
  matches(sel: string): boolean {
    return sel.split(',').some((one) => {
      const s = one.trim();
      const tag = /^[a-z]+/i.exec(s)?.[0];
      if (tag && tag.toLowerCase() !== this.tagName.toLowerCase()) return false;
      for (const m of s.matchAll(/\.([\w-]+)/g)) if (!this.classList.contains(m[1])) return false;
      for (const m of s.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)) { const v = this.getAttribute(m[1]); if (v === null || (m[2] !== undefined && v !== m[2])) return false; }
      return true;
    });
  }
  querySelectorAll(sel: string): FakeEl[] { return this.all().filter((e) => e.matches(sel)); }
  querySelector(sel: string): FakeEl | null { return this.querySelectorAll(sel)[0] ?? null; }
  /** Shown on the page: itself and everything round it not hidden. */
  get shown(): boolean { for (let e: FakeEl | null = this; e; e = e.parent) if (e.hidden) return false; return true; }
}
const body = new FakeEl('body');
const winListeners: Record<string, Listener[]> = {};
const fakeWindow = {
  innerWidth: 932, innerHeight: 430,
  addEventListener: (t: string, fn: Listener) => { (winListeners[t] ??= []).push(fn); },
  removeEventListener: (t: string, fn: Listener) => { winListeners[t] = (winListeners[t] ?? []).filter((x) => x !== fn); },
  setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms) as unknown as number,
  clearTimeout: (t: number) => clearTimeout(t),
};
const winDispatch = (e: FakeEvent) => { for (const fn of [...(winListeners[e.type] ?? [])]) fn(e); };
let topbar: FakeEl | null = null;
const g = globalThis as Record<string, unknown>;
g.window = fakeWindow;
g.document = {
  body,
  createElement: (t: string) => new FakeEl(t),
  createTextNode: (t: string) => new FakeText(t),
  querySelector: (sel: string) => (sel === '.topbar' ? topbar : body.querySelector(sel)),
  querySelectorAll: (sel: string) => body.querySelectorAll(sel),
};
g.Node = FakeNode;
g.requestAnimationFrame = (fn: () => void) => setTimeout(fn, 0);
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };

let upright = false;
const { openAssistant } = await import('../src/assistant/assistant.ts');
const shownMsgs = (root: FakeEl) => root.querySelectorAll('[data-role="assistant-msg"]');
/** A runOps held until released (Review changes left open a while). */
function gated() {
  let release = () => {};
  let held = false;
  const gate = () => (held ? new Promise<void>((r) => { release = r; }) : Promise.resolve());
  return { gate, hold: () => { held = true; }, release: () => { held = false; release(); } };
}

await test('the drawer, held sideways: under the top bar, no backdrop; chips, typing, tapping; sizes; the pill; ▶ Show me moves it aside', async () => {
  upright = false;
  topbar = new FakeEl('div');
  topbar.rect = { left: 0, top: 0, right: 932, bottom: 40, width: 932, height: 40 };
  const p = game();
  const { deps, calls } = standIns(p, { upright: () => upright });
  const sizes: (string | null)[] = [];
  const a = openAssistant(deps, { storage: memoryStorage(), now: clock, onSize: (s) => sizes.push(s) });
  const root = body.querySelector('[data-role="assistant"]')!;
  const pill = body.querySelector('[data-role="assistant-pill"]')!;
  assert.ok(root && pill);
  assert.equal(openAssistant(deps, { show: false }), a, 'one assistant, given back');
  assert.ok(root.classList.contains('fa-drawer'));
  assert.equal(root.getAttribute('data-size'), 'half');
  assert.equal(root.style['--fa-top'], '40px', 'under the top bar');
  assert.equal(pill.hidden, true);
  assert.equal(a.isOpen(), true);
  assert.equal(body.querySelectorAll('.sheet-backdrop, .menu-backdrop').length, 0, 'no backdrop');
  assert.deepEqual(body.children.map((c) => (c as FakeEl).getAttribute('data-role')), ['assistant', 'assistant-pill'], 'nothing else put on the page');
  // the first chips, while it's empty
  const quick = root.querySelector('[data-role="assistant-quick"]')!;
  assert.equal(quick.hidden, false);
  const chips = root.querySelectorAll('[data-role="assistant-quick-chip"]');
  assert.deepEqual(chips.map((c) => c.textContent), ['Make my player move', 'Add health', 'Coins to collect', 'Check my game', 'Where is…?']);
  chips[4].click();
  const input = root.querySelector('[data-role="assistant-input"]')!;
  assert.equal(input.value, 'Where is ', '"Where is…?" is for the maker to finish');
  assert.equal(input.getAttribute('enterkeyhint'), 'send');
  // typed and sent (the form, as Enter does)
  input.value = 'make the rock red';
  root.querySelector('[data-role="assistant-form"]')!.dispatch(ev('submit'));
  await flush();
  assert.equal(input.value, '');
  assert.equal(byName(p, 'Rock')!.sprite.color, '#ff0000');
  assert.deepEqual(shownMsgs(root).map((m) => m.getAttribute('data-from')), ['me', 'forge']);
  assert.ok(shownMsgs(root)[1].querySelector('.fa-changes'), 'what changed, listed');
  assert.equal(quick.hidden, true);
  // ➤ send
  input.value = 'player health';
  root.querySelector('[data-role="assistant-send"]')!.click();
  await flush();
  const offer = shownMsgs(root)[3];
  const health = offer.querySelectorAll('[data-role="assistant-choice"]')[1];
  assert.match(health.textContent, /Health & damage/);
  health.click();
  await flush();
  assert.equal(a.session().run?.workflow, 'pf.health');
  const offerNow = shownMsgs(root)[3];
  assert.ok(offerNow.querySelectorAll('.fa-choice')[1].classList.contains('picked'), 'the one picked, shown picked');
  assert.ok(offerNow.querySelector('.fa-choices')!.classList.contains('done'));
  // sizes: full, half, min (the pill), back
  root.querySelector('[data-role="assistant-size"]')!.click();
  assert.equal(root.getAttribute('data-size'), 'full');
  assert.equal(root.querySelector('[data-role="assistant-size"]')!.textContent, '⤡');
  root.querySelector('[data-role="assistant-size"]')!.click();
  assert.equal(root.getAttribute('data-size'), 'half');
  root.querySelector('[data-role="assistant-min"]')!.click();
  assert.equal(root.getAttribute('data-size'), 'min');
  assert.equal(pill.hidden, false, 'the 🧭 pill at the edge');
  assert.equal(a.isOpen(), true);
  pill.click();
  assert.equal(root.getAttribute('data-size'), 'half');
  a.close();
  assert.equal(a.isOpen(), false);
  assert.equal(a.size(), null);
  assert.equal(root.getAttribute('data-size'), 'closed');
  assert.equal(pill.hidden, true);
  a.toggle();
  assert.equal(root.getAttribute('data-size'), 'half', 'back where it was');
  a.toggle();
  assert.equal(a.isOpen(), false);
  assert.deepEqual([...new Set(sizes)].sort(), ['full', 'half', 'min', null].sort() as (string | null)[], 'onSize told each');
  // asked from elsewhere (a 🩺 fix, a lesson): opened to be seen
  await a.ask('Rock');
  assert.equal(root.getAttribute('data-size'), 'half');
  assert.match(a.session().messages[a.session().messages.length - 1].text, /How much health does Rock start with/);
  // the way of building, from the head
  const forMe = root.querySelector('[data-role="assistant-mode"][data-mode="for"]')!;
  forMe.click();
  await flush();
  assert.equal(a.session().mode, 'for');
  assert.equal(forMe.getAttribute('aria-pressed'), 'true');
  assert.equal(root.querySelector('[data-mode="with"]')!.getAttribute('aria-pressed'), 'false');
  assert.equal(a.session().run, undefined, '⚡ took the default and built it');
  // ▶ Show me moves it out of the way
  await a.ask('where is the joystick');
  const showMe = shownMsgs(root)[shownMsgs(root).length - 1].querySelector('[data-role="assistant-choice"]')!;
  assert.match(showMe.textContent, /Show me/);
  showMe.click();
  await flush();
  assert.deepEqual(calls.shown, ['joystick']);
  assert.equal(root.getAttribute('data-size'), 'min');
  assert.equal(pill.hidden, false);
  assert.match(a.why(), /Show me/);
  a.destroy();
  assert.equal(body.querySelector('[data-role="assistant"]'), null);
  assert.equal(body.querySelector('[data-role="assistant-pill"]'), null);
});

await test('a reply that comes while it\'s minimised: the unread dot (the pill sideways, the bar upright); gone once opened', async () => {
  upright = false;
  const p = game();
  const g1 = gated();
  const { deps } = standIns(p, { upright: () => upright, gate: g1.gate });
  const a = openAssistant(deps, { storage: memoryStorage(), now: clock });
  const root = body.querySelector('[data-role="assistant"]')!;
  const pill = body.querySelector('[data-role="assistant-pill"]')!;
  g1.hold();
  const waiting = a.ask('make the rock red');
  await flush();
  assert.equal(root.getAttribute('data-busy'), '', 'working on it');
  assert.equal(root.querySelector('[data-role="assistant-typing"]')!.hidden, false);
  a.minimise();
  g1.release();
  await waiting;
  assert.equal(root.querySelector('[data-role="assistant-typing"]')!.hidden, true);
  assert.equal(pill.getAttribute('data-unread'), '1');
  a.show();
  assert.equal(pill.hasAttribute('data-unread'), false);
  // upright: the slim bar, with the last line and the dot
  upright = true;
  fakeWindow.innerWidth = 430; fakeWindow.innerHeight = 932;
  a.refresh();
  assert.ok(root.classList.contains('fa-sheet'));
  g1.hold();
  const again = a.ask('make the plant blue');
  await flush();
  a.minimise();
  assert.equal(pill.hidden, true, 'no pill upright');
  g1.release();
  await again;
  const bar = root.querySelector('[data-role="assistant-bar"]')!;
  assert.equal(root.getAttribute('data-size'), 'min');
  assert.match(bar.textContent, /🧭✓ Make Plant blue\./);
  assert.equal(bar.getAttribute('data-unread'), '1');
  a.show();
  assert.equal(bar.hasAttribute('data-unread'), false);
  a.destroy();
});

await test('the sheet, upright: over the tabs; the handle dragged between sizes (a sideways drag isn\'t); Escape minimises', async () => {
  upright = true;
  fakeWindow.innerWidth = 430; fakeWindow.innerHeight = 932;
  const tabs = new FakeEl('nav');
  tabs.className = 'portrait-tabs';
  tabs.rect = { left: 0, top: 874, right: 430, bottom: 932, width: 430, height: 58 };
  body.append(tabs);
  const { deps } = standIns(game(), { upright: () => upright });
  const a = openAssistant(deps, { storage: memoryStorage(), now: clock });
  const root = body.querySelector('[data-role="assistant"]')!;
  assert.ok(root.classList.contains('fa-sheet'));
  assert.equal(root.getAttribute('data-size'), 'half');
  assert.equal(root.style['--fa-tabs'], '58px', 'its bottom over the tabs');
  const grip = root.querySelector('[data-role="assistant-grip"]')!;
  const bar = root.querySelector('[data-role="assistant-bar"]')!;
  root.rect = { left: 0, top: 408, right: 430, bottom: 874, width: 430, height: 466 };
  const drag = (el: FakeEl, dx: number, dy: number) => {
    el.dispatch(ev('pointerdown', { clientX: 200, clientY: 420, pointerId: 1 }));
    winDispatch(ev('pointermove', { clientX: 200 + dx / 2, clientY: 420 + dy / 2, pointerId: 1 }));
    winDispatch(ev('pointermove', { clientX: 200 + dx, clientY: 420 + dy, pointerId: 1 }));
    winDispatch(ev('pointerup', { clientX: 200 + dx, clientY: 420 + dy, pointerId: 1 }));
  };
  drag(grip, 0, -300);
  assert.equal(root.getAttribute('data-size'), 'full', 'dragged up: full');
  assert.equal(root.style.height, '', 'its own height again once let go');
  drag(grip, 80, 10);
  assert.equal(root.getAttribute('data-size'), 'full', 'a sideways drag is not a size change');
  drag(grip, 0, 300);
  assert.equal(root.getAttribute('data-size'), 'min', 'dragged down: the slim bar');
  drag(bar, 0, 0);
  assert.equal(root.getAttribute('data-size'), 'half', 'a tap on the bar opens it');
  drag(grip, 0, 0);
  assert.equal(root.getAttribute('data-size'), 'full', 'a tap on the handle: full…');
  drag(grip, 0, 0);
  assert.equal(root.getAttribute('data-size'), 'half', '…and half again');
  root.dispatch(ev('keydown', { key: 'Escape' }));
  assert.equal(root.getAttribute('data-size'), 'min');
  assert.equal(root.style['--fa-lift'], '0px');
  // (the room's tray of nodes along the bottom: the slim bar keeps clear of it, measured again after a tap)
  const tray = new FakeEl('div');
  tray.className = 'stage-tray';
  tray.rect = { left: 8, top: 800, right: 422, bottom: 866, width: 414, height: 66 };
  body.append(tray);
  winDispatch(ev('pointerup', { clientX: 10, clientY: 10, pointerId: 2 }));
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(root.style['--fa-lift'], '80px', 'above the tray');
  a.show('half');
  assert.equal(root.style['--fa-lift'], '0px', 'open, it covers what it covers');
  a.minimise();
  tray.remove();
  // turned sideways: a drawer, minimised to the pill
  upright = false;
  a.refresh();
  assert.ok(root.classList.contains('fa-drawer'));
  assert.equal(body.querySelector('[data-role="assistant-pill"]')!.hidden, false);
  tabs.remove();
  a.destroy();
});

await test('another game: its own conversation (and back); a new conversation; a workflow under way offered once on opening', async () => {
  upright = false;
  fakeWindow.innerWidth = 932; fakeWindow.innerHeight = 430;
  const storage = memoryStorage();
  const p = game();
  const { deps } = standIns(p, { upright: () => upright });
  const a = openAssistant(deps, { storage, now: clock });
  const root = body.querySelector('[data-role="assistant"]')!;
  await a.ask('make the rock red');
  const first = a.session().id;
  p.name = 'Bee World';
  a.refresh();
  assert.notEqual(a.session().id, first);
  assert.equal(shownMsgs(root).length, 0);
  assert.equal(root.querySelector('[data-role="assistant-quick"]')!.hidden, false);
  p.name = 'Ant Garden';
  a.refresh();
  assert.equal(a.session().id, first);
  assert.equal(shownMsgs(root).length, 2);
  a.newChat();
  assert.notEqual(a.session().id, first);
  assert.equal(shownMsgs(root).length, 0);
  // a workflow left under way, the page loaded again: "carry on?" when it's opened, once
  deps.nodePicture = (id) => { const e = new FakeEl('span'); e.textContent = byName(p, 'Ant')!.id === id ? '🐜' : '•'; return e as unknown as HTMLElement; };
  await a.ask('add health');
  const nodeChoice = shownMsgs(root)[shownMsgs(root).length - 1].querySelectorAll('[data-role="assistant-choice"]')[0];
  assert.equal(nodeChoice.querySelector('.fa-pic')!.textContent, '🐜', 'a node shown with its picture');
  assert.equal(nodeChoice.querySelector('.fa-choice-label')!.textContent, 'Ant');
  a.destroy();
  const b = openAssistant(deps, { storage, now: clock, show: false });
  assert.equal(b.isOpen(), false);
  b.show();
  const said = () => b.session().messages.filter((m) => /carry on\?/.test(m.text)).length;
  assert.equal(b.session().messages[b.session().messages.length - 1].text, 'We were setting up ❤️ Health & damage — carry on?');
  b.close();
  b.show();
  assert.equal(said(), 1, 'offered once');
  const root2 = body.querySelector('[data-role="assistant"]')!;
  root2.querySelectorAll('[data-role="assistant-choice"]').find((x) => /Carry on/.test(x.textContent))!.click();
  await flush();
  assert.match(b.session().messages[b.session().messages.length - 1].text, /Which node has health\?/);
  b.destroy();
});

// ============================================================
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🧭 assistant: all ${passed} tests passed`);
