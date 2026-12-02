// scripts/test-workflows.mts
// ------------------------------------------------------------
// 🧭 Tests for the workflow engine and the twelve built-in workflows (src/workflows), without a browser:
//   npx tsx scripts/test-workflows.mts
//
//  1. CHECKED: checkWorkflow finds nothing wrong with the twelve (their teach lines' features read from
//     tutorial/finder.ts's TEXT), and finds what's wrong with a broken one.
//  2. EVERY WORKFLOW, EVERY WAY, EVERY GAME: 🎓 Teach me, 🤝 Build with me and ⚡ Build for me, on a blank game, a game
//     with a playable Hero and a Rock, and a game with an Ant, a Plant and a Nest -- every question answered (by its
//     default, by picking options, by typing), a dead end gone back from; its changes applied (none refused); the game
//     whole after (every event, block and behaviour known, every copy's node there); every check passing; and the game
//     PLAYED 300 frames in runtime.ts's own Game with no error.
//  3. 🤝 BUILD WITH ME: the parts come as they're ready, each once (markDone), none left at the end; 🎓 a part at a time.
//  4. ASKING: words filled, options from the game (its nodes with their ids and pictures), ＋ a new node, which of how
//     many, the teach line; ANSWERS checked by kind; BACK and SKIP; answers given at the start.
//  5. RUN AGAIN with other answers: what it made CHANGES, nothing is doubled (nodes, behaviours, events, blocks, copies);
//     "take the whole plant", "twice as fast".
//  6. THE TIDY PASS: a node's look kept, "take off if it's there", rules added up, a mechanic part.
//  7. 🔎 FINDING: requests find their workflows first.
//  8. PLAYED: the player moves when a key is held, a coin picked up scores, the rule met wins -- and ants bring food
//     home, towers shoot the waves, a shooter fires, an enemy chases, the camera follows, a spike hurts.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EventDef, ObjectDef, Project } from '../src/types.ts';
import { applyOps, findNode, type Op } from '../src/ops/index.ts';
import { BLOCK_MAP, EVENT_MAP } from '../src/blocks.ts';
import { BEHAVIOUR_MAP, usesOf } from '../src/behaviours/index.ts';
import { blankProject } from '../src/sample.ts';
import { roomsOf } from '../src/rooms.ts';
import type { Asking, WorkflowDef, WorkflowMode, WorkflowRun } from '../src/workflows/types.ts';
import {
  BUILT_IN_WORKFLOWS, WORKFLOW_API, answer, asking, back, checkRun, checkWorkflow, findWorkflows, markDone, readyParts,
  remainingOps, setMoreWorkflows, skip, startRun, tidyOps, workflowById, workflows,
} from '../src/workflows/index.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ') ?? err}`); }
}

// ------------------------------------------------------------
// The Feature Finder's ids, read from its TEXT (importing it would pull in the editor's page)
// ------------------------------------------------------------
const here = dirname(fileURLToPath(import.meta.url));
const FEATURES = [...readFileSync(join(here, '../src/tutorial/finder.ts'), 'utf8').matchAll(/\{ id: '([a-z0-9-]+)', icon:/g)].map((m) => m[1]);

// ------------------------------------------------------------
// runtime.ts's own Game, its page stubbed (nothing drawn, no sound) -- scripts/test-rules.mts's way
// ------------------------------------------------------------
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
  try { return { stub, ...(await import('../src/runtime.ts')) }; } finally { console.warn = warn; }
})();
/** A game played: its project (a copy), stepped by its own update(); errors it logs kept. */
function play(p: Project) {
  const project = structuredClone(p);
  project.name = `workflows test ${Math.random()}`;
  // (the iPhone Silent switch's way round needs a page's <audio>: not here)
  project.settings.silentSound = false;
  const errors: string[] = [];
  const g: any = new real.Game(project, real.stub, { onLog: (msg: string, kind: string) => { if (kind === 'error') errors.push(msg); } });
  return {
    g, errors,
    step: (n = 1) => { for (let i = 0; i < n; i++) { g.dt = 1 / 60; g.realDt = 1 / 60; g.update(); } },
    all: (name: string): any[] => g.all(name),
    /** ⌨ A key held down, as the runtime reads one (its keys held, and the frame it went down). */
    hold: (key: string) => { g.keys.add(key); g.pressedIn.add(key); },
    letGo: (key: string) => { g.keys.delete(key); g.releasedIn.add(key); },
  };
}

// ------------------------------------------------------------
// Three games to build in
// ------------------------------------------------------------
const sprite = (emoji: string, w = 40, h = 40) => ({ shape: 'emoji' as const, emoji, color: '#ffffff', w, h });
/** A playable Hero and a Rock, in one room. */
function heroGame(): Project {
  return {
    format: 'pocketforge', version: 1, name: 'Hero game', assets: [],
    settings: { width: 800, height: 400, background: '#223344', showScore: true },
    objects: [
      { id: 'o-hero', name: 'Hero', sprite: sprite('🦸'), events: [], playable: true },
      { id: 'o-rock', name: 'Rock', sprite: sprite('🪨'), events: [] },
    ],
    rooms: [{ id: 'r1', name: 'Room 1', scene: [{ id: 'c1', objectId: 'o-hero', x: 80, y: 180 }, { id: 'c2', objectId: 'o-rock', x: 380, y: 40 }] }],
  } as Project;
}
/** An Ant, a Plant and a Nest, placed. */
function antGame(): Project {
  return {
    format: 'pocketforge', version: 1, name: 'Ant game', assets: [],
    settings: { width: 800, height: 400, background: '#7a5b3a', showScore: true },
    objects: [
      { id: 'o-ant', name: 'Ant', sprite: { ...sprite('🐜', 24, 24), facing: 180 }, events: [] },
      { id: 'o-plant', name: 'Plant', sprite: sprite('🌿', 36, 36), events: [] },
      { id: 'o-nest', name: 'Nest', sprite: sprite('🕳️', 48, 48), events: [] },
    ],
    rooms: [{
      id: 'r1', name: 'Garden', scene: [
        { id: 'c1', objectId: 'o-nest', x: 60, y: 170 }, { id: 'c2', objectId: 'o-ant', x: 140, y: 180 },
        { id: 'c3', objectId: 'o-plant', x: 300, y: 100 }, { id: 'c4', objectId: 'o-plant', x: 320, y: 260 },
      ],
    }],
  } as Project;
}
const GAMES: [string, () => Project][] = [['blank', () => blankProject()], ['hero', heroGame], ['ants', antGame]];

// ------------------------------------------------------------
// Running a workflow through, as the assistant would
// ------------------------------------------------------------
/** How the questions are answered: by their defaults, by picking options (the last of a choice: the other branches),
 *  or by typing (numbers and names as words, yes / no, a label for a choice). */
type Way = 'defaults' | 'options' | 'typed';
function candidates(a: Asking, way: Way): unknown[] {
  const s = a.step;
  const nodes = a.options.filter((o) => o.node);
  if (way === 'options') {
    if (s.kind === 'choice') return [a.options[a.options.length - 1]?.value];
    if (s.kind === 'node') return [nodes[0]?.value];
    if (s.kind === 'number') return [Math.min(s.max ?? Infinity, Math.max(s.min ?? -Infinity, Number(a.default ?? s.min ?? 1) + 1))];
    if (s.kind === 'bool') return [!(a.default ?? false)];
    return [a.options[0]?.value];
  }
  if (way === 'typed') {
    if (s.kind === 'node') return [String((s.must ? nodes[0]?.value : undefined) ?? a.default ?? nodes[0]?.value ?? '').toLowerCase()];
    if (s.kind === 'number') return [String(a.default ?? s.min ?? 1)];
    if (s.kind === 'bool') return [a.default === false ? 'no' : 'yes'];
    if (s.kind === 'choice') return [a.options.find((o) => o.value === a.default)?.label ?? a.options[0]?.label];
    if (s.kind === 'key') return ['space'];
    return [a.default];
  }
  // (by its default -- but the node a question must ask about is the maker's own, when the game has one)
  if (s.kind === 'node' && s.must) return [nodes[0]?.value];
  return [];
}
interface Drive { run: WorkflowRun; asked: string[]; applied: number; backs: number }
/**
 * A workflow run through on `p`: each question answered (the way's answer, else its default, else each of its
 * options); a dead end (nothing fits) gone back from, that answer not given again. 🤝 each answer's changes applied
 * as they come (none refused) and marked done; at the end what's left, applied as one list.
 */
function drive(def: WorkflowDef, mode: WorkflowMode, p: Project, way: Way, avoid: Record<string, unknown[]> = {}, given?: Record<string, unknown>): Drive {
  const run = startRun(def, mode, p, given);
  const not = new Map<string, Set<string>>(Object.entries(avoid).map(([k, v]) => [k, new Set(v.map((x) => JSON.stringify(x)))]));
  const out: Drive = { run, asked: [], applied: 0, backs: 0 };
  const apply = (ops: Op[], what: string) => {
    if (!ops.length) return;
    const r = applyOps(p, ops);
    assert.ok(r.ok, `${def.id} ${mode}: ${what} refused at ${!r.ok ? r.at : ''}: ${!r.ok ? r.problem : ''} -- ${!r.ok ? JSON.stringify(ops[r.at]) : ''}`);
    out.applied += ops.length;
  };
  for (let guard = 0; guard < 200; guard++) {
    const a = asking(run, def, p);
    if (!a) break;
    out.asked.push(a.step.id);
    const bad = not.get(a.step.id) ?? new Set();
    const tries = [...candidates(a, way), a.default, ...a.options.map((o) => o.value)].filter((v) => v !== undefined && !bad.has(JSON.stringify(v)));
    let took = false;
    for (const v of tries) {
      const r = answer(run, def, p, v);
      if (!r.ok) continue;
      took = true;
      if (mode === 'with') { apply(r.ops, `the answer to ${a.step.id}`); markDone(run, r.parts); }
      else assert.deepEqual([r.ops, r.parts], [[], []], `${mode}: nothing is done as it's answered`);
      break;
    }
    if (!took) {
      // (a dead end: back to the question before, and not that answer again)
      const before = { ...run.answers };
      back(run, def, p);
      out.backs++;
      assert.ok(run.at && run.at !== a.step.id, `${def.id}: stuck at ${a.step.id} with nothing before it to go back to`);
      const set = not.get(run.at!) ?? new Set();
      set.add(JSON.stringify(before[run.at!]));
      not.set(run.at!, set);
    }
  }
  assert.equal(asking(run, def, p), null, 'every question answered');
  const rest = remainingOps(run, def, p);
  if (mode === 'with') assert.deepEqual(rest.parts, [], `${def.id} 🤝: every part done as it came (left: ${rest.parts})`);
  apply(rest.ops, 'what was left');
  markDone(run, rest.parts);
  assert.deepEqual(remainingOps(run, def, p), { ops: [], parts: [] }, 'nothing left after');
  return out;
}

/** The game is whole: every event and block known, every behaviour known, every copy's node there, rules readable. */
function whole(p: Project) {
  const ids = new Set(p.objects.map((o) => o.id));
  for (const o of p.objects) {
    for (const ev of o.events) {
      assert.ok(EVENT_MAP[ev.type], `${o.name}: an event “${ev.type}” that doesn't exist`);
      for (const a of ev.actions) {
        assert.ok(BLOCK_MAP[a.block], `${o.name}: a block “${a.block}” that doesn't exist`);
        for (const [k, v] of Object.entries(a.args)) {
          assert.ok(BLOCK_MAP[a.block].params.some((q) => q.key === k), `${o.name}: ${a.block} has no box ${k}`);
          assert.ok(!/^\{[A-Za-z_]\w*\}$/.test(String(v)), `${o.name}: ${a.block}.${k} was never filled (${v})`);
        }
      }
    }
    for (const u of usesOf(o)) {
      assert.ok(BEHAVIOUR_MAP[u.id], `${o.name}: a behaviour “${u.id}” that doesn't exist`);
      for (const [k, v] of Object.entries(u.settings ?? {})) assert.ok(!/\{[A-Za-z_]\w*\}/.test(String(v)), `${o.name}: ${u.id}.${k} was never filled (${v})`);
    }
    assert.equal(new Set(usesOf(o).map((u) => u.id)).size, usesOf(o).length, `${o.name}: a behaviour twice`);
  }
  for (const r of roomsOf(p)) for (const c of r.scene) assert.ok(ids.has(c.objectId), `${r.name}: a copy of a node that isn't there`);
  const names = p.objects.map((o) => o.name.toLowerCase());
  assert.equal(new Set(names).size, names.length, 'two nodes with one name');
  const rules = [p.rules, ...roomsOf(p).map((r) => r.rules)].filter(Boolean);
  for (const r of rules) for (const g of [...r!.win, ...r!.lose]) assert.ok(!/\{[A-Za-z_]\w*\}/.test(JSON.stringify(g)), `a rule never filled: ${JSON.stringify(g)}`);
}
/** How much there is: nodes, behaviours, events, blocks, copies, variables, rules. */
function counts(p: Project) {
  const evs = p.objects.flatMap((o) => o.events);
  return {
    nodes: p.objects.length,
    behaviours: p.objects.reduce((t, o) => t + usesOf(o).length, 0),
    events: evs.length,
    blocks: evs.reduce((t, e) => t + e.actions.length, 0),
    copies: roomsOf(p).reduce((t, r) => t + r.scene.length, 0),
    vars: p.objects.reduce((t, o) => t + (o.vars?.length ?? 0), 0) + (p.globals?.length ?? 0),
    rules: (p.rules ? p.rules.win.length + p.rules.lose.length : 0) + roomsOf(p).reduce((t, r) => t + (r.rules ? r.rules.win.length + r.rules.lose.length : 0), 0),
  };
}
const node = (p: Project, name: string) => findNode(p, { name })!;
const behaviour = (p: Project, name: string, id: string) => usesOf(node(p, name)).find((u) => u.id === id);
const eventOf = (p: Project, name: string, type: string, param?: string): EventDef | undefined => node(p, name).events.find((e) => e.type === type && (param === undefined || (e.param ?? '') === param));

// ============================================================
// 1. CHECKED
// ============================================================
test('the Feature Finder’s ids are read from its text', () => {
  assert.ok(FEATURES.length > 50, `${FEATURES.length} read`);
  for (const id of ['behaviours', 'behaviour-health', 'collectible', 'win-lose', 'joystick', 'behaviour-top-down', 'platformer']) assert.ok(FEATURES.includes(id), id);
});
for (const def of BUILT_IN_WORKFLOWS) {
  test(`checkWorkflow: ${def.id} has nothing wrong (its teach lines' features are the Feature Finder's)`, () => {
    assert.deepEqual(checkWorkflow(def, FEATURES), []);
    assert.ok(def.steps.every((s) => s.teach?.how), 'every question says how it’s done in the editor');
    assert.ok(def.makes.every((m) => m.title && m.teach?.how), 'every part has a title and a teach line');
    assert.ok((def.checks ?? []).length >= 2, 'it checks that it worked');
  });
}
test('the twelve are there, with their ids, and WORKFLOW_API is the whole of WorkflowApi', () => {
  assert.deepEqual(BUILT_IN_WORKFLOWS.map((d) => d.id), ['pf.player-controls', 'pf.health-damage', 'pf.collectibles', 'pf.enemy-movement', 'pf.camera', 'pf.win-lose', 'pf.resource-collection', 'pf.shooting-combat', 'pf.tower-defense', 'pf.loot', 'pf.spawner', 'pf.hud']);
  assert.deepEqual(workflows().map((d) => d.id), BUILT_IN_WORKFLOWS.map((d) => d.id));
  for (const k of ['workflows', 'findWorkflows', 'checkWorkflow', 'startRun', 'asking', 'answer', 'skip', 'back', 'markDone', 'remainingOps', 'checkRun'] as const) assert.equal(typeof WORKFLOW_API[k], 'function', k);
  assert.equal(workflowById('pf.camera')?.name, 'Camera');
  assert.equal(workflowById('pf.nope'), null);
});
test('checkWorkflow finds what’s wrong with a broken workflow', () => {
  const broken = {
    id: 'not an id', name: '', icon: '🔧', version: 0, what: 'x', words: 'x',
    steps: [
      { id: 'a', ask: 'A {b}?', kind: 'choice' },
      { id: 'a', ask: '', kind: 'nope' },
      { id: 'b', ask: 'B?', kind: 'number', default: 'five', min: 10, max: 1, when: { step: 'c' } },
      { id: 'c', ask: 'C?', kind: 'node', allowNew: true, teach: { feature: 'no-such-feature', how: 'Somewhere.' } },
      { id: 'd', ask: 'D?', kind: 'bool', default: 'yes', allowNew: true },
      { id: 'e', ask: 'E?', kind: 'key', default: 'not a key' },
    ],
    makes: [
      { kind: 'ops', title: 'it {zzz}', ops: [{ op: 'node.explode', name: 'x' }, { op: 'block.add', node: { name: 'x' }, event: { type: 'nope' }, block: 'nope' }, { op: 'block.add', node: { name: 'x' }, event: { type: 'step' }, block: 'addScore', args: { amont: 1 } }, { op: 'behaviour.ensure', node: { name: 'x' }, id: 'wander', settings: { speeed: 1 } }, { op: 'behaviour.ensure', node: { name: 'x' }, id: 'nope' }, { op: 'setting.set', key: 'secret', value: 1 }] },
      { kind: 'mechanic', mechanic: '', node: '', params: {}, when: { step: 'zz' } },
    ],
    checks: [{ kind: 'event', node: '{a}', event: { type: 'nope' }, text: '' }, { kind: 'magic', text: 'x' }],
  } as unknown as WorkflowDef;
  const probs = checkWorkflow(broken, FEATURES).join('\n');
  for (const want of [
    /id “not an id”/, /version/, /needs a name/, /{b} isn’t answered yet/, /needs options/, /used twice/, /asks nothing/, /kind of answer “nope”/,
    /default isn’t a number/, /range runs backwards/, /names a question that isn’t asked before it/, /Feature Finder has no “no-such-feature”/,
    /only a node question can take a new node/, /default isn’t true \/ false/, /default isn’t a key/, /{zzz} isn’t one of its questions/,
    /no such change/, /no block “nope”/, /no event “nope”/, /has no box “amont”/, /has no setting “speeed”/, /no behaviour “nope”/,
    /“secret” isn’t a setting/, /which mechanic/, /which node is it put on/, /names no question \(“zz”\)/, /kind of check “magic”/, /it says nothing/,
  ]) assert.match(probs, want);
});

// ============================================================
// 2. EVERY WORKFLOW, EVERY WAY, EVERY GAME -- and played
// ============================================================
const MODES: [WorkflowMode, Way][] = [['teach', 'options'], ['with', 'typed'], ['for', 'defaults']];
/** (a game with no path: tower defense's enemies keep to the straight lane) */
const AVOID: Record<string, Record<string, unknown[]>> = { 'pf.tower-defense': { lane: ['path'] }, 'pf.loot': { source: ['table'] }, 'pf.hud': { show: ['var'] } };
/** The finished games, kept for the play tests below (by workflow, game and mode). */
const built = new Map<string, Project>();
for (const def of BUILT_IN_WORKFLOWS) for (const [gname, make] of GAMES) for (const [mode, way] of MODES) {
  test(`${def.id} · ${gname} game · ${mode} (${way}): answered, applied, whole, checked, played 300 frames`, () => {
    const p = make();
    const d = drive(def, mode, p, way, AVOID[def.id]);
    assert.ok(d.applied > 0, 'it made something');
    if (mode === 'for') assert.ok(d.asked.every((id) => { const s = def.steps.find((x) => x.id === id)!; return s.must || s.default === undefined; }), `⚡ asks only what it must (asked ${d.asked})`);
    whole(p);
    const checks = checkRun(d.run, def, p);
    assert.ok(checks.length >= 1, 'it checks something');
    for (const c of checks) assert.ok(c.ok, `check failed: ${c.text}`);
    const game = play(p);
    game.step(300);
    assert.deepEqual(game.errors, [], 'no error while it plays');
    built.set(`${def.id}|${gname}|${mode}`, p);
  });
}
test('a dead end is gone back from: “one of the game’s sounds” in a game with none, then another answer', () => {
  const p = heroGame();
  const def = workflowById('pf.collectibles')!;
  const d = drive(def, 'with', p, 'defaults', {}, undefined);
  assert.equal(d.backs, 0);
  const q = heroGame();
  const run = startRun(def, 'teach', q, { item: 'Coin', by: '', points: 2 });
  answer(run, def, q, 'mine');
  assert.equal(run.at, 'soundName');
  const r = answer(run, def, q, 'Boing');
  assert.ok(!r.ok && /no sounds yet/.test(r.problem), 'no sound to pick');
  back(run, def, q);
  assert.equal(run.at, 'sound');
  assert.ok(answer(run, def, q, 'ding').ok);
  assert.equal(run.at, 'count');
});

/** Answers that make a question asked: what each `when` on the way needs. */
function enable(def: WorkflowDef, stepId: string, out: Record<string, unknown> = {}): Record<string, unknown> {
  const s = def.steps.find((x) => x.id === stepId)!;
  const c = s.when;
  if (!c) return out;
  const parent = def.steps.find((x) => x.id === c.step)!;
  enable(def, parent.id, out);
  if (c.is !== undefined) out[parent.id] = c.is;
  else if (c.in) out[parent.id] = c.in[0];
  else if (c.given === true && out[parent.id] === undefined) out[parent.id] = parent.default ?? parent.options?.[0]?.value;
  return out;
}
/** A game with a sound and a path, for every branch. */
function richGame(): Project {
  const p = heroGame();
  p.assets.push({ id: 's1', name: 'Boing', mime: 'audio/wav', dataUrl: 'data:audio/wav;base64,' });
  roomsOf(p)[0].paths = [{ id: 'path1', name: 'Path 1', points: [{ x: 20, y: 200 }, { x: 400, y: 60 }, { x: 700, y: 200 }] }];
  p.globals = [{ name: 'coins', value: 0 }, { name: 'base', value: 3 }];
  p.tables = [{ id: 't1', name: 'Treasure', rows: [{ value: 'Rock', weight: 1 }] }];
  return p;
}
for (const def of BUILT_IN_WORKFLOWS) for (const step of def.steps) {
  if (step.kind !== 'choice' || !step.options) continue;
  for (const o of step.options) {
    test(`${def.id} · ${step.id} = ${o.value}: applied, whole, checked, played 300 frames`, () => {
      const p = richGame();
      const given = { ...enable(def, step.id), [step.id]: o.value };
      const d = drive(def, 'for', p, 'defaults', {}, given);
      assert.equal(d.run.answers[step.id], o.value);
      whole(p);
      for (const c of checkRun(d.run, def, p)) assert.ok(c.ok, `check failed: ${c.text}`);
      const game = play(p);
      game.step(300);
      assert.deepEqual(game.errors, [], 'no error while it plays');
    });
  }
}

// ============================================================
// 3. 🤝 BUILD WITH ME, 🎓 TEACH ME
// ============================================================
test('🤝 each answer hands back the parts it made ready -- each part once -- and markDone keeps them done', () => {
  const p = antGame();
  const def = workflowById('pf.resource-collection')!;
  const run = startRun(def, 'with', p);
  const seen: number[] = [];
  let a: Asking | null;
  while ((a = asking(run, def, p))) {
    const r = answer(run, def, p, a.default);
    assert.ok(r.ok);
    for (const i of r.parts) assert.ok(!seen.includes(i), `part ${i} handed back twice`);
    if (r.parts.length) { const res = applyOps(p, r.ops); assert.ok(res.ok, !res.ok ? res.problem : ''); }
    markDone(run, r.parts);
    seen.push(...r.parts);
    if (a.step.id === 'home') assert.deepEqual(r.parts, [0], 'the worker, home and resource as soon as they’re named');
  }
  assert.deepEqual([...seen].sort(), [0, 1, 2, 3], 'every part (the piece one too: a piece is the default)');
  assert.deepEqual(run.done, [0, 1, 2, 3]);
  markDone(run, [1, 1, 99.5, -1]);
  assert.deepEqual(run.done, [0, 1, 2, 3], 'marked once; nonsense left out');
});
test('🤝 a part not applied comes back with the next answer (it isn’t done)', () => {
  const p = heroGame();
  const def = workflowById('pf.player-controls')!;
  const run = startRun(def, 'with', p);
  const r1 = answer(run, def, p, 'Hero');
  assert.ok(r1.ok && r1.parts.includes(0));
  const r2 = answer(run, def, p, 'topDown');
  assert.ok(r2.ok && r2.parts.includes(0), 'part 0 again: not marked done');
});
test('🎓 teach me: nothing done as it’s answered; each ready part offered on its own, with its title and teach line', () => {
  const p = heroGame();
  const def = workflowById('pf.player-controls')!;
  const run = startRun(def, 'teach', p);
  for (const v of ['Hero', 'platformer', 6, 200, 'keys', true, false]) { const r = answer(run, def, p, v); assert.deepEqual(r, { ok: true, ops: [], parts: [] }); }
  assert.equal(run.at, null);
  const parts = readyParts(run, def, p);
  assert.deepEqual(parts.map((x) => x.part), [0, 2, 4, 6]);
  assert.deepEqual(parts.map((x) => x.title), ['Hero is playable and in the room', 'Hero runs and jumps 200 px high', 'Hero jumps with Space, ⬆ or W', 'A floor along the bottom for Hero to stand on']);
  assert.ok(parts.every((x) => x.teach?.how && x.ops.length));
  // "do this part for me": the floor only
  assert.ok(applyOps(p, parts[3].ops).ok);
  markDone(run, [6]);
  assert.equal(roomsOf(p)[0].scene.filter((c) => c.objectId === node(p, 'Ground').id).length, 20);
  assert.deepEqual(readyParts(run, def, p).map((x) => x.part), [0, 2, 4]);
  const rest = remainingOps(run, def, p);
  assert.deepEqual(rest.parts, [0, 2, 4]);
  assert.ok(applyOps(p, rest.ops).ok);
  assert.deepEqual(behaviour(p, 'Hero', 'platformer')?.settings, { speed: 6, jump: 200, tap: false });
});

// ============================================================
// 4. ASKING, ANSWERS, BACK, SKIP, ANSWERS GIVEN
// ============================================================
test('asking: words filled with earlier answers, options from the game with their pictures and ids, ＋ a new node, which of how many', () => {
  const p = antGame();
  const def = workflowById('pf.resource-collection')!;
  const run = startRun(def, 'with', p);
  const a1 = asking(run, def, p)!;
  assert.equal(a1.ask, 'Who does the collecting?');
  assert.deepEqual(a1.options.map((o) => [o.value, o.icon, o.node]), [['Ant', '🐜', 'o-ant'], ['Plant', '🌿', 'o-plant'], ['Nest', '🕳️', 'o-nest']]);
  assert.equal(a1.default, 'Ant');
  assert.deepEqual([a1.index, a1.of], [1, 9]);
  assert.equal(a1.teach?.feature, 'new-object');
  answer(run, def, p, 'o-ant');
  assert.equal(run.answers.worker, 'Ant', 'a node’s id is read as its name');
  answer(run, def, p, 'plant');
  assert.equal(run.answers.resource, 'Plant', 'any case is read as its name');
  answer(run, def, p, 'Burrow');
  const a4 = asking(run, def, p)!;
  assert.equal(a4.ask, 'Does Ant take a piece of Plant, or the whole Plant?');
  assert.deepEqual(a4.options.map((o) => o.label), ['a piece (the Plant stays)', 'the whole Plant']);
  assert.deepEqual([a4.index, a4.of], [4, 9]);
  answer(run, def, p, 'the whole Plant');
  assert.equal(run.answers.take, 'whole', 'a choice by its label');
  const a5 = asking(run, def, p)!;
  assert.equal(a5.step.id, 'perTrip', 'the piece’s name isn’t asked for the whole plant');
  assert.deepEqual([a5.index, a5.of], [5, 8]);
  // a new node offered, with the emoji it will have
  const q = blankProject();
  const r2 = startRun(def, 'with', q);
  assert.deepEqual(asking(r2, def, q)!.options, [{ value: 'Ant', label: '＋ Ant (new)', icon: '🐜' }]);
});
test('in words: “{step}s” says more than one, “a {step}” is “an” before a vowel, a label’s own {step}s are said', () => {
  const p = blankProject();
  const sc = workflowById('pf.shooting-combat')!;
  const run = startRun(sc, 'teach', p, { shooter: 'Hero', how: 'auto', range: 600, bullet: 'Bullet', target: 'Enemy' });
  assert.equal(asking(run, sc, p)!.ask, 'How many hits does it take to stop an Enemy?');
  const td = workflowById('pf.tower-defense')!;
  const r2 = startRun(td, 'for', p, { enemy: 'Box', base: 'Fort' });
  const titles = readyParts(r2, td, p).map((x) => x.title);
  assert.ok(titles.includes('Boxes come in a straight lane to the Fort'), titles.join(' / '));
  assert.ok(titles.includes('A Box takes 3 hits; each one stopped earns 💰 5'));
  const r3 = startRun(td, 'teach', p, { enemy: 'Ladybug' });
  assert.equal(asking(r3, td, p)!.ask, 'What are the Ladybugs after?');
  const r4 = startRun(workflowById('pf.enemy-movement')!, 'teach', p, { enemy: 'Fly' });
  assert.equal(asking(r4, workflowById('pf.enemy-movement')!, p)!.ask, 'How does Fly move?');
  answer(r4, workflowById('pf.enemy-movement')!, p, 'wander');
  answer(r4, workflowById('pf.enemy-movement')!, p, 'room');
  answer(r4, workflowById('pf.enemy-movement')!, p, 2);
  assert.equal(asking(r4, workflowById('pf.enemy-movement')!, p)!.ask, 'How many Flies?');
});
test('asking: a yes / no and a key get buttons; ⚡ asks only what it must, counting only those', () => {
  const p = heroGame();
  const pc = workflowById('pf.player-controls')!;
  const run = startRun(pc, 'with', p, { player: 'Hero', how: 'topDown', speed: 4, ways: 'any' });
  const a = asking(run, pc, p)!;
  assert.equal(a.step.id, 'camera');
  assert.deepEqual(a.options.map((o) => o.value), ['true', 'false']);
  assert.ok(answer(run, pc, p, 'Yes').ok);
  assert.equal(run.answers.camera, true);
  const sc = workflowById('pf.shooting-combat')!;
  const r2 = startRun(sc, 'with', p, { shooter: 'Hero', how: 'key' });
  const k = asking(r2, sc, p)!;
  assert.equal(k.step.id, 'key');
  assert.ok(k.options.some((o) => o.value === 'Space'));
  const f = startRun(sc, 'for', p);
  const fa = asking(f, sc, p)!;
  assert.deepEqual([fa.step.id, fa.index, fa.of], ['shooter', 1, 1]);
  answer(f, sc, p, 'Hero');
  assert.equal(f.at, null, '⚡ every other question takes its default');
  assert.equal(f.answers.how, 'auto');
  assert.equal(f.answers.every, 0.5);
});
test('answers are checked by their kind', () => {
  const p = heroGame();
  const try1 = (id: string, step: object, value: unknown) => {
    const def = { id: 'pf.t', name: 'T', icon: 'T', version: 1, what: 'x', words: 'x', steps: [{ id, ask: 'Q?', ...step }], makes: [{ kind: 'ops', ops: [{ op: 'node.ensure', name: 'X' }] }] } as WorkflowDef;
    const run = startRun(def, 'with', p);
    const r = answer(run, def, p, value);
    return r.ok ? run.answers[id] : r.problem;
  };
  assert.equal(try1('n', { kind: 'node', from: 'nodes' }, 'Ghost'), 'There’s no node called “Ghost” in the game.');
  assert.equal(try1('n', { kind: 'node', from: 'nodes', allowNew: true }, ' Ghost '), 'Ghost');
  assert.match(String(try1('n', { kind: 'node', from: 'nodes', allowNew: true }, 'A, B')), /comma/);
  assert.match(String(try1('n', { kind: 'node', from: 'nodes', allowNew: true }, 'x'.repeat(61))), /60 letters/);
  assert.deepEqual(try1('ns', { kind: 'nodes', from: 'nodes' }, 'hero, rock, Hero'), ['Hero', 'Rock']);
  assert.equal(try1('x', { kind: 'number', min: 1, max: 10 }, '11'), 'A number from 1 to 10.');
  assert.equal(try1('x', { kind: 'number', min: 1, max: 10 }, 'lots'), 'That isn’t a number.');
  assert.equal(try1('x', { kind: 'number', min: 1, max: 10 }, ' 2.5 '), 2.5);
  assert.match(String(try1('c', { kind: 'choice', options: [{ value: 'a', label: 'Apple' }, { value: 'b', label: 'Banana' }] }, 'cherry')), /Pick Apple or Banana/);
  assert.equal(try1('c', { kind: 'choice', options: [{ value: 'a', label: 'Apple' }, { value: 'b', label: 'Banana' }] }, 'BANANA'), 'b');
  assert.equal(try1('b', { kind: 'bool' }, 'nope'), false);
  assert.equal(try1('b', { kind: 'bool' }, 'maybe'), 'Yes or no?');
  assert.equal(try1('k', { kind: 'key' }, 'space'), 'Space');
  assert.equal(try1('k', { kind: 'key' }, 'w'), 'W');
  assert.equal(try1('k', { kind: 'key' }, 'arrowup'), 'Up');
  assert.equal(try1('k', { kind: 'key' }, 'pad a'), 'Pad A');
  assert.match(String(try1('k', { kind: 'key' }, 'banana')), /A key/);
  assert.equal(try1('col', { kind: 'color' }, '#ABC'), '#abc');
  assert.equal(try1('col', { kind: 'color' }, 'blue'), '#4da3ff');
  assert.match(String(try1('col', { kind: 'color' }, 'bluish')), /A colour/);
  assert.equal(try1('e', { kind: 'emoji' }, '🐸'), '🐸');
  assert.match(String(try1('e', { kind: 'emoji' }, 'frog')), /An emoji/);
  assert.equal(try1('t', { kind: 'text', from: 'globals' }, 'food'), 'food');
  assert.match(String(try1('t', { kind: 'text', from: 'globals' }, 'my food')), /can’t be a variable’s name/);
  assert.match(String(try1('t', { kind: 'text', must: true }, '  ')), /needs an answer/);
  assert.match(String(try1('s', { kind: 'sound', from: 'sounds' }, 'Boing')), /no sounds yet/);
  const withSound = heroGame();
  withSound.assets.push({ id: 's1', name: 'Boing', mime: 'audio/wav', dataUrl: 'data:audio/wav;base64,' });
  const sdef = { id: 'pf.t', name: 'T', icon: 'T', version: 1, what: 'x', words: 'x', steps: [{ id: 's', ask: 'Q?', kind: 'sound', from: 'sounds' }], makes: [{ kind: 'ops', ops: [{ op: 'node.ensure', name: 'X' }] }] } as WorkflowDef;
  const sr = startRun(sdef, 'with', withSound);
  assert.deepEqual(asking(sr, sdef, withSound)!.options, [{ value: 'Boing', label: 'Boing', icon: '🔊' }]);
  assert.ok(answer(sr, sdef, withSound, 'boing').ok);
  assert.equal(sr.answers.s, 'Boing');
});
test('back: the question before, its answer forgotten (⚡: the defaults after it taken again); skip: the default, or blank, or refused', () => {
  const p = heroGame();
  const def = workflowById('pf.player-controls')!;
  const run = startRun(def, 'with', p);
  back(run, def, p);
  assert.equal(run.at, 'player', 'nothing before the first: stays');
  answer(run, def, p, 'Hero');
  answer(run, def, p, 'platformer');
  assert.equal(run.at, 'speed');
  back(run, def, p);
  assert.equal(run.at, 'how');
  assert.equal(run.answers.how, undefined);
  answer(run, def, p, 'car');
  assert.equal(run.at, 'speed');
  const s = skip(run, def, p);
  assert.ok(s.ok);
  assert.equal(run.answers.speed, 4);
  assert.equal(run.at, 'steer', 'the platformer’s questions aren’t asked for a car');
  skip(run, def, p);
  assert.equal(run.answers.steer, 'point');
  skip(run, def, p);
  assert.equal(run.at, null);
  back(run, def, p);
  assert.equal(run.at, 'camera', 'back from the end: the last question');
  // a must with no default can't be skipped; one that isn't is left blank
  const hd = workflowById('pf.health-damage')!;
  const r2 = startRun(hd, 'with', p);
  const mustless = { ...hd, steps: hd.steps.map((x) => (x.id === 'who' ? { ...x, default: undefined } : x)) } as WorkflowDef;
  const r3 = startRun(mustless, 'with', p);
  assert.deepEqual(skip(r3, mustless, p), { ok: false, problem: 'This one needs an answer.' });
  assert.ok(skip(r2, hd, p).ok, 'a must with a default: skip takes it');
  assert.equal(r2.answers.who, 'Player');
  // ⚡ back past defaults: they're taken again
  const f = startRun(def, 'for', p);
  answer(f, def, p, 'Rock');
  assert.equal(f.at, null);
  assert.equal(f.answers.speed, 4);
  back(f, def, p);
  assert.equal(f.at, 'player');
  assert.deepEqual(Object.keys(f.answers), [], 'the defaults after it forgotten too');
  answer(f, def, p, 'Hero');
  assert.equal(f.answers.how, 'topDown');
});
test('answers given at the start are taken (one that doesn’t fit is asked instead); a run asked with every answer is done at once', () => {
  const p = heroGame();
  const def = workflowById('pf.player-controls')!;
  const run = startRun(def, 'with', p, { player: 'hero', how: 'flying', speed: 99 });
  assert.equal(run.answers.player, 'Hero');
  assert.equal(run.answers.how, undefined, '“flying” isn’t a way: asked');
  assert.equal(run.at, 'how');
  const all = startRun(def, 'for', p, { player: 'Hero' });
  assert.equal(all.at, null, 'the checker’s fix: "No node is playable" → player controls with the node named');
  const rest = remainingOps(all, def, p);
  assert.ok(applyOps(p, rest.ops).ok);
  assert.equal(behaviour(p, 'Hero', 'topDown')?.id, 'topDown');
  assert.equal(node(p, 'Hero').playable, true);
});
test('a run kept from an older version of its workflow carries on at the question that’s open now', () => {
  const p = heroGame();
  const def = workflowById('pf.player-controls')!;
  const run = startRun(def, 'with', p, { player: 'Hero', how: 'topDown', speed: 5, ways: 'any', camera: false });
  assert.equal(run.at, null);
  const v2 = { ...def, version: 2, steps: [...def.steps, { id: 'colour', ask: 'What colour is {player}?', kind: 'color', default: '#ff0000', teach: { how: 'x' } }] } as WorkflowDef;
  const a = asking(run, v2, p)!;
  assert.equal(a.step.id, 'colour', 'a question the newer version asks');
  assert.equal(a.ask, 'What colour is Hero?');
  assert.equal(run.at, null, 'asking changes nothing');
  assert.ok(answer(run, v2, p, 'red').ok);
  assert.equal(run.answers.colour, '#e24b4a');
  const stale: WorkflowRun = { ...run, at: 'gone', answers: { player: 'Hero' } };
  assert.equal(asking(stale, def, p)!.step.id, 'how', 'a question gone from it: on to the one that’s open');
  back(stale, def, p);
  assert.equal(stale.at, 'player');
});
test('checks: a check naming a question that isn’t asked is left out; a node check comes out false when it isn’t there', () => {
  const p = heroGame();
  const def = workflowById('pf.enemy-movement')!;
  const run = startRun(def, 'for', p, { enemy: 'Rock', how: 'wander' });
  assert.deepEqual(checkRun(run, def, p).map((c) => [c.text, c.ok]), [['Rock is in the game', true], ['Rocks are placed in the room', true], ['Rock wanders (anywhere in the room)', false]]);
  assert.ok(applyOps(p, remainingOps(run, def, p).ops).ok);
  assert.ok(checkRun(run, def, p).every((c) => c.ok));
});

// ============================================================
// 5. RUN AGAIN WITH OTHER ANSWERS: changed, never doubled
// ============================================================
/** Run a workflow on p (⚡, these answers), applied. */
function runFor(def: WorkflowDef, p: Project, answers: Record<string, unknown>) {
  const run = startRun(def, 'for', p, answers);
  assert.equal(run.at, null, `every question answered (at ${run.at})`);
  const r = applyOps(p, remainingOps(run, def, p).ops);
  assert.ok(r.ok, !r.ok ? `${r.problem} at ${r.at}` : '');
  whole(p);
  return run;
}
const same = (a: ReturnType<typeof counts>, b: ReturnType<typeof counts>, but: Partial<Record<keyof ReturnType<typeof counts>, number>> = {}) => {
  for (const k of Object.keys(a) as (keyof typeof a)[]) assert.equal(b[k], a[k] + (but[k] ?? 0), `${k}: ${a[k]} → ${b[k]}`);
};
for (const def of BUILT_IN_WORKFLOWS) for (const [gname, make] of GAMES) {
  test(`${def.id} · ${gname} game: run again with the SAME answers, nothing changes`, () => {
    const p = make();
    const first = drive(def, 'for', p, 'defaults', AVOID[def.id]);
    const was = JSON.stringify(p);
    const again = startRun(def, 'for', p, first.run.answers);
    assert.equal(again.at, null);
    assert.ok(applyOps(p, remainingOps(again, def, p).ops).ok);
    assert.equal(JSON.stringify(p), was, 'the very same project');
  });
}
test('🎮 run again: twice as fast, then a platformer, then dragged -- the way switched, nothing doubled', () => {
  const p = heroGame();
  const def = workflowById('pf.player-controls')!;
  runFor(def, p, { player: 'Hero' });
  const c1 = counts(p);
  assert.equal(node(p, 'Hero').sprite.emoji, '🦸', 'its own look kept');
  runFor(def, p, { player: 'Hero', speed: 8 });
  same(c1, counts(p));
  assert.equal(behaviour(p, 'Hero', 'topDown')?.settings.speed, 8);
  runFor(def, p, { player: 'Hero', how: 'platformer', floor: false });
  same(c1, counts(p));
  assert.deepEqual(usesOf(node(p, 'Hero')).map((u) => u.id), ['platformer'], 'top-down taken off');
  runFor(def, p, { player: 'Hero', how: 'drag' });
  assert.deepEqual(usesOf(node(p, 'Hero')).map((u) => u.id), ['draggable']);
  runFor(def, p, { player: 'Hero', camera: true });
  runFor(def, p, { player: 'Hero', camera: true, speed: 3 });
  assert.equal(eventOf(p, 'Hero', 'roomStart')!.actions.length, 1, 'one Camera follows');
});
test('🐜 run again: “take the whole plant”, “twice as fast”, more workers -- changed, never doubled', () => {
  const p = antGame();
  const def = workflowById('pf.resource-collection')!;
  runFor(def, p, {});
  const c1 = counts(p);
  const ant = () => node(p, 'Ant');
  assert.equal(ant().vars!.find((v) => v.name === 'takes')!.value, 'piece');
  runFor(def, p, { take: 'whole', speed: 3 });
  same(c1, counts(p));
  assert.equal(ant().vars!.find((v) => v.name === 'takes')!.value, 'whole');
  const speeds = ant().events.flatMap((e) => e.actions).filter((a) => a.block === 'pathTo').map((a) => a.args.speed);
  assert.deepEqual(speeds, [3, 3], 'twice as fast, both ways');
  runFor(def, p, { take: 'whole', speed: 3, perTrip: 5, workers: 5 });
  same(c1, counts(p), { copies: 2 });
  const add = ant().events.flatMap((e) => e.actions).filter((a) => a.block === 'addVar');
  assert.equal(add.length, 1);
  assert.equal(add[0].args.amount, 5);
  runFor(def, p, { take: 'piece', speed: 3, perTrip: 5, workers: 5 });
  same(c1, counts(p), { copies: 2 });
  assert.equal(ant().vars!.find((v) => v.name === 'takes')!.value, 'piece');
});
test('👾 run again: chase → wander → patrol → flock → chase: one way at a time, nothing doubled', () => {
  const p = heroGame();
  const def = workflowById('pf.enemy-movement')!;
  runFor(def, p, {});
  const enemy = () => node(p, 'Enemy');
  assert.deepEqual(usesOf(enemy()).map((u) => u.id), ['followAttack']);
  runFor(def, p, { how: 'wander' });
  assert.deepEqual(usesOf(enemy()).map((u) => u.id), ['wander']);
  runFor(def, p, { how: 'patrol', way: '90' });
  assert.deepEqual(usesOf(enemy()).map((u) => u.id), []);
  const c1 = counts(p);
  runFor(def, p, { how: 'flock' });
  assert.deepEqual(usesOf(enemy()).map((u) => u.id), ['flock']);
  runFor(def, p, { how: 'patrol', way: '0', speed: 5 });
  same(c1, counts(p));
  assert.deepEqual(eventOf(p, 'Enemy', 'stateEnter', 'patrol')!.actions.map((a) => [a.args.dir, a.args.speed]), [['0', 5]]);
  runFor(def, p, {});
  assert.deepEqual(usesOf(enemy()).map((u) => u.id), ['followAttack']);
  assert.deepEqual(enemy().events.find((e) => e.type === 'create')!.actions.map((a) => a.args.state), ['chase'], 'its state: chase (the patrol’s events stay, in a state it isn’t in)');
});
test('🪙 run again: worth more, more of them, a sound of the game’s', () => {
  const p = heroGame();
  p.assets.push({ id: 's1', name: 'Coin', mime: 'audio/wav', dataUrl: 'data:audio/wav;base64,' });
  const def = workflowById('pf.collectibles')!;
  runFor(def, p, {});
  const c1 = counts(p);
  runFor(def, p, { points: 5, count: 8, sound: 'mine', soundName: 'coin' });
  same(c1, counts(p), { copies: 3 });
  assert.deepEqual(behaviour(p, 'Coin', 'collectible')!.settings, { amount: 5, sound: 'mine', soundName: 'Coin' });
  runFor(def, p, { points: 5, count: 3, sound: 'none' });
  same(c1, counts(p), { copies: 3 });
  assert.deepEqual(behaviour(p, 'Coin', 'collectible')!.settings, { amount: 5, sound: 'none' });
});
test('🏁 run again: the rules replaced, never added to', () => {
  const p = heroGame();
  const def = workflowById('pf.win-lose')!;
  runFor(def, p, {});
  assert.deepEqual(p.rules, { win: [{ kind: 'score', value: 10 }], lose: [{ kind: 'clear' }] });
  runFor(def, p, { win: 'time', winTime: 30, lose: 'lives', lives: 5, stars: 'time', fastThree: 10, fastTwo: 20 });
  assert.deepEqual(p.rules, { win: [{ kind: 'time', value: 30 }], lose: [{ kind: 'lives' }], stars: { by: 'time', two: 20, three: 10 } });
  assert.equal(p.settings.lives, 5);
  runFor(def, p, { win: 'reach', lose: 'none', where: 'room', room: 'Room 1' });
  assert.deepEqual(roomsOf(p)[0].rules, { win: [{ kind: 'reach', what: 'Flag' }], lose: [] }, 'the room’s own');
  runFor(def, p, { win: 'reach', lose: 'none', where: 'room', room: 'room 1' });
  assert.equal(roomsOf(p)[0].scene.filter((c) => c.objectId === node(p, 'Flag').id).length, 1, 'one Flag');
  runFor(def, p, { win: 'none', lose: 'none', stars: 'none' });
  assert.deepEqual(p.rules, { win: [], lose: [] });
});
test('🎥 run again: closer, past the edges, the shake on and off -- the blocks set where they are', () => {
  const p = heroGame();
  const def = workflowById('pf.camera')!;
  runFor(def, p, { follow: 'Hero' });
  const c1 = counts(p);
  runFor(def, p, { follow: 'Hero', zoom: 2, edges: false, shake: 8 });
  same(c1, counts(p), { events: 1, blocks: 1, vars: 0 });
  assert.deepEqual(eventOf(p, 'Hero', 'roomStart')!.actions.map((a) => a.block), ['cameraFollow', 'cameraZoom', 'code']);
  assert.equal(eventOf(p, 'Hero', 'roomStart')!.actions[1].args.zoom, 2);
  assert.deepEqual(node(p, 'Hero').vars, [{ name: 'camEdges', value: false }, { name: 'camShake', value: 8 }]);
  const c2 = counts(p);
  runFor(def, p, { follow: 'Hero', zoom: 1, shake: 0 });
  same(c2, counts(p));
  assert.equal(node(p, 'Hero').vars!.find((v) => v.name === 'camShake')!.value, 0, 'its shake: 0 (the block reads it)');
});
test('❤️ 🔫 🏰 run again with other numbers: changed, nothing doubled', () => {
  const p = heroGame();
  const hd = workflowById('pf.health-damage')!;
  runFor(hd, p, { who: 'Hero' });
  const c1 = counts(p);
  runFor(hd, p, { who: 'Hero', most: 9, hurtBy: 'Rock', hurtHow: 'shot', hit: 2, end: 'respawn', wait: 3 });
  same(c1, counts(p));
  assert.deepEqual(behaviour(p, 'Hero', 'health')!.settings, { most: 9, shots: 'Rock 2', end: 'respawn', wait: 3 }, 'a setting at its default is left out (setSetting)');
  const q = heroGame();
  const sc = workflowById('pf.shooting-combat')!;
  runFor(sc, q, { shooter: 'Hero', how: 'key', key: 'Z' });
  const c2 = counts(q);
  runFor(sc, q, { shooter: 'Hero', how: 'auto', every: 0.25 });
  same(c2, counts(q), { behaviours: 1 });
  assert.equal(node(q, 'Hero').vars!.find((v) => v.name === 'shoots')!.value, 'auto', 'the key’s event goes on only for "key"');
  runFor(sc, q, { shooter: 'Hero', how: 'key', key: 'Z' });
  same(c2, counts(q), { behaviours: 0 });
  const t = antGame();
  const td = workflowById('pf.tower-defense')!;
  runFor(td, t, {});
  const c3 = counts(t);
  runFor(td, t, { waves: 6, perWave: 8, cost: 20, speed: 3 });
  same(c3, counts(t));
  assert.equal(t.globals!.find((v) => v.name === 'wavesLeft')!.value, 6);
});

// ============================================================
// 6. THE TIDY PASS, A MECHANIC PART
// ============================================================
test('tidy: a node that’s there keeps its look; take-off of what isn’t there left out; copies whole; a room with no name is the game’s; rules added up', () => {
  const p = heroGame();
  const ops = tidyOps([
    { op: 'node.ensure', name: 'hero', look: { emoji: '🙂' } },
    { op: 'node.ensure', name: 'Newbie', look: { emoji: '🐣' } },
    { op: 'behaviour.remove', node: { name: 'Hero' }, id: 'wander' },
    { op: 'behaviour.ensure', node: { name: 'Hero' }, id: 'wander' },
    { op: 'behaviour.remove', node: { name: 'Hero' }, id: 'wander' },
    { op: 'event.off', node: { name: 'Rock' }, event: { type: 'step' }, off: true },
    { op: 'block.add', node: { name: 'Rock' }, event: { type: 'step' }, block: 'addScore', args: { amount: 1 } },
    { op: 'event.off', node: { name: 'Rock' }, event: { type: 'step' }, off: true },
    { op: 'copy.ensure', node: { name: 'Rock' }, count: 2.6 },
    { op: 'rules.set', room: { name: '' }, rules: { win: [{ kind: 'score', value: 5 }], lose: [] } },
    { op: 'setting.set', key: 'lives', value: 3 },
    { op: 'rules.set', rules: { win: [], lose: [{ kind: 'lives' }], stars: { by: 'time', two: 9, three: 5 } } },
    { op: 'rules.set', room: { name: 'Room 1' }, rules: { win: [{ kind: 'time', value: 3 }], lose: [] } },
  ] as Op[], p);
  assert.deepEqual(ops, [
    { op: 'node.ensure', name: 'hero' },
    { op: 'node.ensure', name: 'Newbie', look: { emoji: '🐣' } },
    { op: 'behaviour.ensure', node: { name: 'Hero' }, id: 'wander' },
    { op: 'behaviour.remove', node: { name: 'Hero' }, id: 'wander' },
    { op: 'block.add', node: { name: 'Rock' }, event: { type: 'step' }, block: 'addScore', args: { amount: 1 } },
    { op: 'event.off', node: { name: 'Rock' }, event: { type: 'step' }, off: true },
    { op: 'copy.ensure', node: { name: 'Rock' }, count: 3 },
    { op: 'rules.set', rules: { win: [{ kind: 'score', value: 5 }], lose: [{ kind: 'lives' }], stars: { by: 'time', two: 9, three: 5 } } },
    { op: 'setting.set', key: 'lives', value: 3 },
    { op: 'rules.set', room: { name: 'Room 1' }, rules: { win: [{ kind: 'time', value: 3 }], lose: [] } },
  ]);
  assert.ok(applyOps(p, ops).ok);
});
test('🤝 a rules part done already still counts: the way to lose answered after the way to win keeps both', () => {
  const p = heroGame();
  const def = workflowById('pf.win-lose')!;
  const run = startRun(def, 'with', p);
  const go = (v: unknown) => { const r = answer(run, def, p, v); assert.ok(r.ok); if (r.ops.length) assert.ok(applyOps(p, r.ops).ok); markDone(run, (r as { parts: number[] }).parts); };
  go('game');
  go('score'); go(25);
  assert.deepEqual(p.rules, { win: [{ kind: 'score', value: 25 }], lose: [] });
  go('lives'); go(4);
  assert.deepEqual(p.rules, { win: [{ kind: 'score', value: 25 }], lose: [{ kind: 'lives' }] });
  go('score'); go(50); go(20);
  assert.deepEqual(p.rules, { win: [{ kind: 'score', value: 25 }], lose: [{ kind: 'lives' }], stars: { by: 'score', two: 20, three: 50 } });
  assert.equal(run.at, null);
});
test('a mechanic part: put on its node as mechanic.use, its params filled', () => {
  const def = {
    id: 'pf.heal-test', name: 'Heal', icon: '💚', version: 1, what: 'x', words: 'heal',
    steps: [{ id: 'who', ask: 'Who?', kind: 'node', from: 'nodes' }, { id: 'amount', ask: 'How much?', kind: 'number', default: 5 }, { id: 'linked', ask: 'Linked?', kind: 'bool', default: false }],
    makes: [{ kind: 'mechanic', mechanic: 'pf.heal', node: '{who}', params: { amount: '{amount}', label: 'heals {amount}', on: '{linked}' }, linked: true, title: '{who} heals {amount}' }],
  } as WorkflowDef;
  assert.deepEqual(checkWorkflow(def), []);
  const p = heroGame();
  const run = startRun(def, 'with', p);
  answer(run, def, p, 'Hero');
  answer(run, def, p, 7);
  const r = answer(run, def, p, true);
  assert.ok(r.ok);
  assert.deepEqual(r.ops, [{ op: 'mechanic.use', node: { name: 'Hero' }, mechanic: 'pf.heal', params: { amount: 7, label: 'heals 7', on: true }, linked: true }]);
  assert.deepEqual(r.parts, [0]);
});
test('a {{name}} is braces a block fills itself: {name}, or {its answer}', () => {
  const p = antGame();
  const def = workflowById('pf.resource-collection')!;
  runFor(def, p, { count: 'honey' });
  assert.equal(eventOf(p, 'Nest', 'step')!.actions[0].args.text, '🧺 honey: {honey}');
  const t = blankProject();
  runFor(workflowById('pf.tower-defense')!, t, {});
  assert.equal(eventOf(t, 'Base', 'step')!.actions[0].args.text, '🌊 waves left: {wavesLeft}   💰 {money}   👆 a Tower: 10');
});
test('setMoreWorkflows: one from My Library is added; a newer version of a built-in one replaces it; a broken one is left out', () => {
  const mine = { ...workflowById('pf.camera')!, id: 'mine.cam2', name: 'My camera' };
  const newer = { ...workflowById('pf.camera')!, version: 2, name: 'Camera v2' };
  const broken = { ...workflowById('pf.camera')!, id: 'mine.broken', steps: [] as WorkflowDef['steps'], makes: [] as WorkflowDef['makes'] };
  setMoreWorkflows([mine, newer, broken]);
  try {
    assert.deepEqual(workflows().map((d) => d.id).slice(-2), ['pf.hud', 'mine.cam2']);
    assert.equal(workflowById('pf.camera')!.name, 'Camera v2');
    assert.equal(workflowById('mine.broken'), null);
  } finally { setMoreWorkflows([]); }
  assert.equal(workflowById('pf.camera')!.version, 1);
});

// ============================================================
// 7. 🔎 FINDING
// ============================================================
test('findWorkflows: each request finds its workflow first, scored 0..1', () => {
  const cases: [string, string][] = [
    ['make my player move with the arrows', 'pf.player-controls'],
    ['add health', 'pf.health-damage'],
    ['coins to collect', 'pf.collectibles'],
    ['enemies that chase me', 'pf.enemy-movement'],
    ['camera follows', 'pf.camera'],
    ['how do I win', 'pf.win-lose'],
    ['ants carry food home', 'pf.resource-collection'],
    ['shoot enemies', 'pf.shooting-combat'],
    ['tower defense', 'pf.tower-defense'],
    ['Tower Defence!', 'pf.tower-defense'],
    ['I want my hero to jump', 'pf.player-controls'],
    ['the ant should take the whole plant', 'pf.resource-collection'],
    ['zombies chasing the player', 'pf.enemy-movement'],
    ['a game over when I lose all my lives', 'pf.win-lose'],
    ['spikes that hurt', 'pf.health-damage'],
    ['zoom the camera in', 'pf.camera'],
  ];
  for (const [text, want] of cases) {
    const got = findWorkflows(text);
    assert.equal(got[0]?.def.id, want, `“${text}” → ${got.map((g) => `${g.def.id} ${g.score}`).join(', ')}`);
    assert.ok(got.every((g) => g.score > 0 && g.score <= 1));
    assert.ok(got.every((g, i) => i === 0 || got[i - 1].score >= g.score), 'best first');
  }
  assert.ok(findWorkflows('make my player move with the arrows')[0].score > 0.8);
  assert.equal(findWorkflows('make my player move', 1).length, 1);
  assert.deepEqual(findWorkflows('the and a of'), []);
  assert.deepEqual(findWorkflows('xylophone quantum'), []);
});

// ============================================================
// 8. PLAYED: what each one made really plays
// ============================================================
const builtGame = (key: string) => { const p = built.get(key); assert.ok(p, `${key} was built`); return p!; };
test('🎮 played: the player walks when a key is held (top-down), and runs onto the floor and along it (platformer)', () => {
  for (const g of ['blank', 'hero']) {
    const game = play(builtGame(`pf.player-controls|${g}|for`));
    game.step(5);
    const me = game.g.controlled;
    assert.ok(me, `${g}: someone is controlled`);
    const x0 = me.x;
    game.hold('ArrowRight');
    game.step(30);
    assert.ok(me.x > x0 + 50, `${g}: walked right (${x0} → ${me.x})`);
    game.letGo('ArrowRight');
    game.hold('ArrowDown');
    const y0 = me.y;
    game.step(20);
    assert.ok(me.y > y0 + 20, `${g}: and down`);
    assert.deepEqual(game.errors, []);
  }
  const p = heroGame();
  runFor(workflowById('pf.player-controls')!, p, { player: 'Hero', how: 'platformer' });
  const game = play(p);
  game.step(90);
  const me = game.g.controlled;
  assert.ok(me.onGround, 'it landed on the floor');
  assert.ok(me.y + me.h <= 362 && me.y + me.h >= 356, `standing on the floor's top (${me.y + me.h})`);
  const x0 = me.x;
  game.hold('ArrowRight');
  game.step(30);
  assert.ok(me.x > x0 + 40, `ran right (${x0} → ${me.x})`);
  assert.deepEqual(game.errors, []);
});
test('🪙 played: the player put on a coin -- the score goes up by what it’s worth, the coin gone', () => {
  const p = heroGame();
  runFor(workflowById('pf.collectibles')!, p, { points: 3 });
  const game = play(p);
  game.step(2);
  assert.equal(game.g.score, 0);
  const coins = game.all('Coin');
  assert.equal(coins.length, 5);
  const me = game.g.controlled;
  me.x = coins[0].x; me.y = coins[0].y;
  game.step(2);
  assert.equal(game.g.score, 3);
  assert.equal(game.all('Coin').length, 4);
  assert.deepEqual(game.errors, []);
});
test('🏁 played: the game is won when its rule is met (and not before); lost when the player is gone', () => {
  const p = heroGame();
  runFor(workflowById('pf.win-lose')!, p, { winScore: 5 });
  const game = play(p);
  game.step(10);
  assert.equal(game.g.isOver, false);
  game.g.score = 4; game.step(2);
  assert.equal(game.g.isOver, false, 'not yet');
  game.g.score = 5; game.step(2);
  assert.equal(game.g.result, 'won');
  const lost = play(p);
  lost.step(5);
  lost.all('Hero')[0].destroy();
  lost.step(2);
  assert.equal(lost.g.result, 'lost', 'none of the player left');
  const q = heroGame();
  runFor(workflowById('pf.win-lose')!, q, { win: 'time', winTime: 2 });
  const t = play(q);
  t.step(100);
  assert.equal(t.g.isOver, false);
  t.step(30);
  assert.equal(t.g.result, 'won', 'survived 2 s');
});
test('🐜 played: the ants bring pieces home and the food count goes up; taking the whole plant, the plants go home', () => {
  const p = antGame();
  const def = workflowById('pf.resource-collection')!;
  runFor(def, p, { speed: 3 });
  const plants = roomsOf(p)[0].scene.filter((c) => c.objectId === node(p, 'Plant').id).length;
  const game = play(p);
  game.step(400);
  assert.ok(game.g.vars.food >= 1, `food: ${game.g.vars.food}`);
  assert.equal(game.all('Plant').length, plants, 'the plants stay');
  assert.match(String(game.g.hud), /🧺 food: \d+/);
  assert.deepEqual(game.errors, []);
  runFor(def, p, { take: 'whole', speed: 3 });
  const whole2 = play(p);
  whole2.step(500);
  assert.ok(whole2.g.vars.food >= 1, `food: ${whole2.g.vars.food}`);
  assert.ok(whole2.all('Plant').length < plants, 'plants carried home');
  assert.equal(whole2.all('Leaf').length, 0, 'no pieces bitten off');
  assert.deepEqual(whole2.errors, []);
});
test('🏰 played: a wave of bugs comes in, the towers shoot them for money, the waves count down; a tap builds a tower', () => {
  const game = play(builtGame('pf.tower-defense|blank|for'));
  game.step(2);
  assert.equal(game.g.lives, 10);
  assert.equal(game.g.vars.money, 30);
  game.step(240);
  assert.equal(game.g.vars.wavesLeft, 2, 'the first wave started');
  const kills = () => (game.g.vars.money - 30) / 5;
  assert.ok(game.all('Bug').length + kills() >= 4, `bugs came in (${game.all('Bug').length} here, ${kills()} stopped)`);
  game.step(600);
  assert.ok(kills() >= 1, `the towers shot some down (money ${game.g.vars.money})`);
  assert.ok(game.g.lives <= 10);
  const towers = game.all('Tower').length;
  game.g.pointer.x = 400; game.g.pointer.y = 330; game.g.tapped = { x: 400, y: 330, sx: 400, sy: 330 };
  game.step(1);
  assert.equal(game.all('Tower').length, towers + 1, 'a tap built one');
  assert.match(String(game.g.hud), /🌊 waves left: \d+ {3}💰 \d+ {3}👆 a Tower: 10/);
  assert.deepEqual(game.errors, []);
});
test('🏰 played along the room’s path: the bugs follow it, then go for the base', () => {
  const p = heroGame();
  roomsOf(p)[0].paths = [{ id: 'path1', name: 'Path 1', points: [{ x: 20, y: 60 }, { x: 300, y: 60 }, { x: 300, y: 340 }, { x: 600, y: 340 }] }];
  runFor(workflowById('pf.tower-defense')!, p, { lane: 'path', speed: 4 });
  const game = play(p);
  game.step(110);
  const bug = game.all('Bug')[0];
  assert.ok(bug, 'a bug came');
  assert.equal(bug.path?.name, 'Path 1', 'it follows the path');
  assert.equal(bug.state, 'path');
  game.step(400);
  assert.ok(game.g.lives < 10 || game.g.vars.money > 30, 'bugs came along (to the base, or shot down)');
  assert.deepEqual(game.errors, []);
});
test('🔫 played: the shooter fires by itself; with a key, only while it’s held', () => {
  const auto = play(builtGame('pf.shooting-combat|hero|for'));
  auto.step(60);
  assert.ok(auto.all('Bullet').length > 0 || auto.g.score > 0, 'bullets fired');
  assert.deepEqual(auto.errors, []);
  const p = heroGame();
  runFor(workflowById('pf.shooting-combat')!, p, { shooter: 'Hero', how: 'key', key: 'Z' });
  const k = play(p);
  k.step(60);
  assert.equal(k.all('Bullet').length, 0, 'none before the key');
  k.hold('z');
  k.step(30);
  assert.ok(k.all('Bullet').length >= 1, 'fired while Z is held');
  assert.deepEqual(k.errors, []);
});
test('👾 played: an enemy chases the player; 🎥 the camera follows, as close as asked; ❤️ a spike hurts', () => {
  const p = heroGame();
  runFor(workflowById('pf.enemy-movement')!, p, { count: 1, speed: 3 });
  const game = play(p);
  game.step(2);
  const e = game.all('Enemy')[0], me = game.g.controlled;
  const d0 = Math.hypot(e.cx - me.cx, e.cy - me.cy);
  game.step(60);
  assert.ok(Math.hypot(e.cx - me.cx, e.cy - me.cy) < d0 - 50, 'closer');
  const c = heroGame();
  runFor(workflowById('pf.camera')!, c, { follow: 'Hero', zoom: 2 });
  const cam = play(c);
  cam.step(2);
  assert.equal(cam.g.cam.follow, cam.g.controlled, 'follows Hero');
  assert.equal(cam.g.cam.zoom, 2);
  assert.equal(cam.g.cam.edges, true, 'kept inside the room’s edges');
  assert.deepEqual(cam.errors, []);
  runFor(workflowById('pf.camera')!, c, { follow: 'Hero', zoom: 2, edges: false, shake: 10 });
  const past = play(c);
  past.step(2);
  assert.equal(past.g.cam.edges, false, 'past the edges, as its camEdges says');
  past.g.send('hurt', past.g.controlled);
  assert.ok(past.g.cam.shakeT > 0 && past.g.cam.shakeS === 10, 'a “hurt” shakes the screen by camShake');
  assert.deepEqual(past.errors, []);
  const h = heroGame();
  runFor(workflowById('pf.health-damage')!, h, { who: 'Hero', most: 4, hit: 1 });
  const hurt = play(h);
  hurt.step(2);
  const hero = hurt.g.controlled, spike = hurt.all('Spike')[0];
  assert.equal(hero.vars.hp, 4);
  hero.x = spike.x; hero.y = spike.y;
  hurt.step(3);
  assert.equal(hero.vars.hp, 3, 'hurt once (safe a moment after)');
  assert.deepEqual(hurt.errors, []);
});

// ------------------------------------------------------------
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n🧭 workflows: ${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🧭 workflows: all ${passed} tests passed`);
