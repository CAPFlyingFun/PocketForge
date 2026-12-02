// scripts/test-workflows2.mts
// ------------------------------------------------------------
// 🧭 Tests for the next workflows -- 🎁 Loot, 🌀 Spawner, 📊 Score and HUD -- and 🏰 Tower defense's fix, without a
// browser:
//   npx tsx scripts/test-workflows2.mts
//
// (They aren't in workflows/index.ts's BUILT_IN_WORKFLOWS yet -- that's the lead's -- so they're run as given, and
// handed in with setMoreWorkflows where the search is tried.)
//
//  1. CHECKED: checkWorkflow finds nothing wrong (their teach lines' features read from tutorial/finder.ts's TEXT);
//     every question and part says how it's done in the editor; each checks that it worked.
//  2. EVERY WORKFLOW, EVERY WAY, EVERY GAME: 🎓 Teach me, 🤝 Build with me and ⚡ Build for me, on a blank game, a game
//     with a playable Hero and a Rock, and a game with an Ant, a Plant and a Nest -- answered by defaults, by picking
//     options, by typing; nothing refused; the game whole; every check passing; PLAYED 300 frames in runtime.ts's own
//     Game with no error. And each of their choices' options, on a game with a sound, a path, variables and a table.
//  3. RUN AGAIN: with the same answers nothing changes; with other answers what it made changes, never doubled.
//  4. 🔎 FINDING: requests find the new ones first -- and the nine's requests still find theirs.
//  5. PLAYED: a destroyed enemy drops its loot and the player picks it up (points, a bag, by chance, nothing, gone
//     after a while, as its health runs out); the spawner makes one at its rate and never past its most, where it was
//     asked and moving as asked; the HUD shows the value (its drawn words read), pauses, and its game over screen
//     restarts the game; 🏰 the waves aren't won before the last bug is sent, and are once the last is stopped (and
//     the rules as they were are seen winning early, as MEASURED).
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EventDef, Project } from '../src/types.ts';
import { applyOps, findNode, type Op } from '../src/ops/index.ts';
import { BLOCK_MAP, EVENT_MAP } from '../src/blocks.ts';
import { BEHAVIOUR_MAP, usesOf } from '../src/behaviours/index.ts';
import { blankProject } from '../src/sample.ts';
import { roomsOf } from '../src/rooms.ts';
import type { Asking, WorkflowDef, WorkflowMode, WorkflowRun } from '../src/workflows/types.ts';
import {
  BUILT_IN_WORKFLOWS, answer, asking, back, checkRun, checkWorkflow, findWorkflows, markDone, remainingOps, setMoreWorkflows,
  startRun,
} from '../src/workflows/index.ts';
import { loot } from '../src/workflows/defs/loot.ts';
import { spawner } from '../src/workflows/defs/spawner.ts';
import { hud } from '../src/workflows/defs/hud.ts';
import { towerDefense } from '../src/workflows/defs/tower-defense.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ') ?? err}`); }
}

/** The three new ones, and the one fixed. */
const NEW: WorkflowDef[] = [loot, spawner, hud];
const ALL: WorkflowDef[] = [...NEW, towerDefense];

// ------------------------------------------------------------
// The Feature Finder's ids, read from its TEXT (importing it would pull in the editor's page)
// ------------------------------------------------------------
const here = dirname(fileURLToPath(import.meta.url));
const FEATURES = [...readFileSync(join(here, '../src/tutorial/finder.ts'), 'utf8').matchAll(/\{ id: '([a-z0-9-]+)', icon:/g)].map((m) => m[1]);

// ------------------------------------------------------------
// runtime.ts's own Game, its page stubbed (nothing drawn, no sound) -- scripts/test-workflows.mts's way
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
  project.name = `workflows2 test ${Math.random()}`;
  project.settings.silentSound = false;
  const errors: string[] = [];
  const g: any = new real.Game(project, real.stub, { onLog: (msg: string, kind: string) => { if (kind === 'error') errors.push(msg); } });
  return {
    g, errors,
    step: (n = 1) => { for (let i = 0; i < n; i++) { g.dt = 1 / 60; g.realDt = 1 / 60; g.update(); } },
    all: (name: string): any[] => g.all(name),
    /** 👆 A tap at a place on the screen (the room and the screen are one here: no camera moved). */
    tap: (x: number, y: number) => { g.pointer.x = x; g.pointer.y = y; g.tapped = { x, y, sx: x, sy: y }; },
    /** 🖌 What the screen's Draw events write this frame (draw.text's words). */
    drawnWords: (): string[] => {
      const out: string[] = [];
      const was = g.draw.text;
      g.draw.text = (t: unknown) => { out.push(String(t)); };
      // (the screen's safe edges read the page's CSS: none here)
      g.safeEdges = () => ({ l: 0, r: 0, t: 0, b: 0 });
      try { g.runDraws(real.stub, 'drawGui', null); } finally { g.draw.text = was; }
      return out;
    },
  };
}

// ------------------------------------------------------------
// Three games to build in (scripts/test-workflows.mts's), and a rich one for every branch
// ------------------------------------------------------------
const sprite = (emoji: string, w = 40, h = 40) => ({ shape: 'emoji' as const, emoji, color: '#ffffff', w, h });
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
/** A game with a sound, a path, game variables and a 🎲 table of node names, for every branch. */
function richGame(): Project {
  const p = heroGame();
  p.assets.push({ id: 's1', name: 'Boing', mime: 'audio/wav', dataUrl: 'data:audio/wav;base64,' });
  roomsOf(p)[0].paths = [{ id: 'path1', name: 'Path 1', points: [{ x: 20, y: 200 }, { x: 400, y: 60 }, { x: 700, y: 200 }] }];
  p.globals = [{ name: 'coins', value: 0 }, { name: 'base', value: 3 }];
  p.tables = [{ id: 't1', name: 'Treasure', rows: [{ value: 'Rock', weight: 1 }] }];
  return p;
}

// ------------------------------------------------------------
// Running a workflow through, as the assistant would (scripts/test-workflows.mts's way)
// ------------------------------------------------------------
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
  if (s.kind === 'node' && s.must) return [nodes[0]?.value];
  return [];
}
interface Drive { run: WorkflowRun; asked: string[]; applied: number; backs: number }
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
    for (const v of o.vars ?? []) assert.ok(!/^\{[A-Za-z_]\w*\}$/.test(String(v.value)), `${o.name}: variable ${v.name} never filled`);
  }
  for (const r of roomsOf(p)) for (const c of r.scene) assert.ok(ids.has(c.objectId), `${r.name}: a copy of a node that isn't there`);
  const names = p.objects.map((o) => o.name.toLowerCase());
  assert.equal(new Set(names).size, names.length, 'two nodes with one name');
  for (const t of p.tables ?? []) for (const r of t.rows) assert.ok(!/\{[A-Za-z_]\w*\}/.test(r.value), `table ${t.name}: a row never filled`);
  const rules = [p.rules, ...roomsOf(p).map((r) => r.rules)].filter(Boolean);
  for (const r of rules) for (const g of [...r!.win, ...r!.lose]) assert.ok(!/\{[A-Za-z_]\w*\}/.test(JSON.stringify(g)), `a rule never filled: ${JSON.stringify(g)}`);
}
/** How much there is: nodes, behaviours, events, blocks, copies, variables, tables, rules. */
function counts(p: Project) {
  const evs = p.objects.flatMap((o) => o.events);
  return {
    nodes: p.objects.length,
    behaviours: p.objects.reduce((t, o) => t + usesOf(o).length, 0),
    events: evs.length,
    blocks: evs.reduce((t, e) => t + e.actions.length, 0),
    copies: roomsOf(p).reduce((t, r) => t + r.scene.length, 0),
    vars: p.objects.reduce((t, o) => t + (o.vars?.length ?? 0), 0) + (p.globals?.length ?? 0),
    tables: p.tables?.length ?? 0,
    rules: (p.rules ? p.rules.win.length + p.rules.lose.length : 0) + roomsOf(p).reduce((t, r) => t + (r.rules ? r.rules.win.length + r.rules.lose.length : 0), 0),
  };
}
type Counts = ReturnType<typeof counts>;
const same = (a: Counts, b: Counts, but: Partial<Record<keyof Counts, number>> = {}) => {
  for (const k of Object.keys(a) as (keyof Counts)[]) assert.equal(b[k], a[k] + (but[k] ?? 0), `${k}: ${a[k]} → ${b[k]}`);
};
const node = (p: Project, name: string) => { const o = findNode(p, { name }); assert.ok(o, `there's a node ${name}`); return o!; };
const behaviour = (p: Project, name: string, id: string) => usesOf(node(p, name)).find((u) => u.id === id);
const eventOf = (p: Project, name: string, type: string, param?: string): EventDef | undefined => node(p, name).events.find((e) => e.type === type && (param === undefined || (e.param ?? '') === param));
/** Run a workflow on p (⚡, these answers), applied; the game whole. */
function runFor(def: WorkflowDef, p: Project, answers: Record<string, unknown>) {
  const run = startRun(def, 'for', p, answers);
  assert.equal(run.at, null, `every question answered (at ${run.at})`);
  const r = applyOps(p, remainingOps(run, def, p).ops);
  assert.ok(r.ok, !r.ok ? `${r.problem} at ${r.at}` : '');
  whole(p);
  for (const c of checkRun(run, def, p)) assert.ok(c.ok, `check failed: ${c.text}`);
  return run;
}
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

// ============================================================
// 1. CHECKED
// ============================================================
test('the Feature Finder’s ids are read from its text', () => {
  assert.ok(FEATURES.length > 50, `${FEATURES.length} read`);
  for (const id of ['loot', 'collectible', 'inventory', 'tables', 'spawn', 'timers', 'score', 'lives', 'win-lose']) assert.ok(FEATURES.includes(id), id);
});
for (const def of ALL) {
  test(`checkWorkflow: ${def.id} has nothing wrong (its teach lines' features are the Feature Finder's)`, () => {
    assert.deepEqual(checkWorkflow(def, FEATURES), []);
    assert.ok(def.steps.every((s) => s.teach?.how), 'every question says how it’s done in the editor');
    assert.ok(def.makes.every((m) => m.title && m.teach?.how), 'every part has a title and a teach line');
    assert.ok((def.checks ?? []).length >= 2, 'it checks that it worked');
  });
}
test('their ids are new, each built in once; tower defense is at version 2 (a run kept from version 1 carries on)', () => {
  assert.deepEqual(NEW.map((d) => d.id), ['pf.loot', 'pf.spawner', 'pf.hud']);
  for (const d of NEW) assert.equal(BUILT_IN_WORKFLOWS.filter((b) => b.id === d.id).length, 1, d.id);
  assert.equal(new Set(BUILT_IN_WORKFLOWS.map((b) => b.id)).size, BUILT_IN_WORKFLOWS.length, 'no id twice');
  assert.equal(towerDefense.version, 2);
  assert.ok(BUILT_IN_WORKFLOWS.includes(towerDefense), 'the built-in one is the one fixed');
});

// ============================================================
// 2. EVERY WORKFLOW, EVERY WAY, EVERY GAME -- and played
// ============================================================
const MODES: [WorkflowMode, Way][] = [['teach', 'options'], ['with', 'typed'], ['for', 'defaults']];
/** (games with no 🎲 table, no variable and no path: those branches are tried on the rich game below) */
const AVOID: Record<string, Record<string, unknown[]>> = {
  'pf.loot': { source: ['table'] }, 'pf.hud': { show: ['var'] }, 'pf.tower-defense': { lane: ['path'] },
};
for (const def of ALL) for (const [gname, make] of GAMES) for (const [mode, way] of MODES) {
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
  });
}
for (const def of ALL) for (const step of def.steps) {
  if (step.kind !== 'choice' || !step.options) continue;
  for (const o of step.options) {
    test(`${def.id} · ${step.id} = ${o.value}: applied, whole, checked, played 300 frames`, () => {
      const p = richGame();
      const given = { ...enable(def, step.id), [step.id]: o.value };
      // (a variable to show, and a table to drop from: the rich game's)
      if (def.id === 'pf.hud') given.varName = 'coins';
      if (def.id === 'pf.loot') given.table = 'Treasure';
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
test('🎁 a loot run: the second thing is picked up its own way -- its usual answer is the first one’s', () => {
  const p = heroGame();
  const run = startRun(loot, 'with', p, { dropper: 'Rock', trigger: 'destroyed', source: 'two', drop: 'Coin', drop2: 'Gem', chance1: 3, chance2: 1, count: 1, nothing: 0, fly: true, collect: 'bag', carrier: 'Hero' });
  const a = asking(run, loot, p)!;
  assert.equal(a.step.id, 'collect2');
  assert.equal(a.ask, 'Who picks up a Gem?');
  assert.equal(a.default, 'bag', 'the first one’s answer');
  const f = startRun(loot, 'for', p, { dropper: 'Rock', source: 'two', collect: 'bag', carrier: 'Hero' });
  assert.equal(f.at, null);
  assert.deepEqual([f.answers.collect2, f.answers.carrier2], ['bag', 'Hero'], '⚡ takes the first one’s answers for the second');
});
test('📊 a HUD for a variable asks which -- only one the game has (none: there’s nothing to pick)', () => {
  const p = richGame();
  const run = startRun(hud, 'teach', p, { show: 'var' });
  const a = asking(run, hud, p)!;
  assert.equal(a.step.id, 'varName');
  assert.deepEqual(a.options.map((o) => o.value), ['coins', 'base']);
  const r = answer(run, hud, p, 'gems');
  assert.ok(!r.ok && /Pick coins or base/.test(r.problem), !r.ok ? r.problem : '');
  const q = heroGame();
  const none = startRun(hud, 'for', q, { show: 'var' });
  assert.ok(!answer(none, hud, q, 'coins').ok, 'no variables: refused, said why');
});

test('🤝 built with me, part by part as answered: the spawner checks its most first, then picks the place, then makes one; the timer keeps its time first', () => {
  for (const where of ['top', 'edges', 'around']) {
    const p = heroGame();
    drive(spawner, 'with', p, 'defaults', {}, { what: 'Rock', where });
    const order = eventOf(p, 'Rock Spawner', 'timerDone', 'spawn')!.actions.map((a) => a.block);
    assert.equal(order[0], 'capCopies', `${where}: ${order}`);
    assert.equal(order[order.length - 1], 'spawn', `${where}: ${order}`);
  }
  const q = heroGame();
  drive(hud, 'with', q, 'defaults', {}, { show: 'timer', timerHow: 'down' });
  assert.deepEqual(eventOf(q, 'HUD Timer', 'step')!.actions.map((a) => a.block), ['setVar', 'ifCode', 'ifCompare', 'gameOver']);
});

// ============================================================
// 3. RUN AGAIN
// ============================================================
for (const def of ALL) for (const [gname, make] of GAMES) {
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
test('🎁 run again: more of them, likelier nothing, worth more, landing on the spot, vanishing, as health runs out -- changed, never doubled', () => {
  const p = heroGame();
  runFor(loot, p, { dropper: 'Rock' });
  const c1 = counts(p);
  assert.deepEqual(behaviour(p, 'Rock', 'loot')!.settings.list, 'Coin 1');
  runFor(loot, p, { dropper: 'Rock', trigger: 'died', count: 3, nothing: 20, points: 5, fly: false, vanish: 8, magnet: 120 });
  same(c1, counts(p));
  const s = behaviour(p, 'Rock', 'loot')!.settings;
  assert.deepEqual([s.when, s.count, s.nothing, s.scatter, s.pop], ['died', 3, 20, 0, false]);
  assert.deepEqual([behaviour(p, 'Coin', 'collectible')!.settings.amount, behaviour(p, 'Coin', 'collectible')!.settings.magnet], [5, 120]);
  assert.equal(node(p, 'Coin').vars!.find((v) => v.name === 'vanish')!.value, 8);
  // into a bag: the carrier gets a bag (one behaviour more), the coin goes in it
  runFor(loot, p, { dropper: 'Rock', collect: 'bag', carrier: 'Hero' });
  same(c1, counts(p), { behaviours: 1 });
  assert.equal(behaviour(p, 'Coin', 'collectible')!.settings.gives, 'bag');
  assert.ok(behaviour(p, 'Hero', 'inventory'));
  // nobody picks them up: 💰 Collectible taken off
  runFor(loot, p, { dropper: 'Rock', collect: 'none' });
  same(c1, counts(p), { behaviours: 0 });
  assert.equal(behaviour(p, 'Coin', 'collectible'), undefined);
  // one of two by chance: a table, a Gem node; then its shares changed where they are
  runFor(loot, p, { dropper: 'Rock', source: 'two', drop2: 'Gem', chance1: 60, chance2: 40 });
  const c2 = counts(p);
  assert.deepEqual(p.tables, [{ id: p.tables![0].id, name: 'Rock loot', rows: [{ value: 'Coin', weight: 60 }, { value: 'Gem', weight: 40 }] }]);
  assert.deepEqual([behaviour(p, 'Rock', 'loot')!.settings.from, behaviour(p, 'Rock', 'loot')!.settings.table], ['table', 'Rock loot']);
  runFor(loot, p, { dropper: 'Rock', source: 'two', drop2: 'Gem', chance1: 10, chance2: 90, collect: 'score', collect2: 'none' });
  same(c2, counts(p), { behaviours: -1 });
  assert.deepEqual(p.tables![0].rows, [{ value: 'Coin', weight: 10 }, { value: 'Gem', weight: 90 }]);
  assert.equal(behaviour(p, 'Gem', 'collectible'), undefined, 'the Gem picked up by nobody');
  assert.ok(behaviour(p, 'Coin', 'collectible'));
});
test('🌀 run again: faster, fewer, from the edges, round the player, coming at it, then staying -- changed, never doubled', () => {
  const p = heroGame();
  runFor(spawner, p, {});
  const c1 = counts(p);
  const sp = () => node(p, 'Rock Spawner');
  const spawnBlock = () => eventOf(p, 'Rock Spawner', 'timerDone', 'spawn')!.actions.find((a) => a.block === 'spawn')!;
  assert.equal(eventOf(p, 'Rock Spawner', 'create')!.actions[0].args.seconds, 2);
  runFor(spawner, p, { every: 0.5, most: 3, speed: 6 });
  same(c1, counts(p));
  assert.equal(eventOf(p, 'Rock Spawner', 'create')!.actions[0].args.seconds, 0.5);
  assert.equal(eventOf(p, 'Rock Spawner', 'timerDone', 'spawn')!.actions[0].args.n, 3);
  assert.equal(eventOf(p, 'Rock', 'create')!.actions.find((a) => a.block === 'setDirSpeed')!.args.speed, 6);
  runFor(spawner, p, { every: 0.5, most: 3, where: 'edges', move: 'in' });
  same(c1, counts(p), { blocks: 1 });
  assert.match(String(spawnBlock().args.x), /side === 1/);
  assert.match(String(eventOf(p, 'Rock', 'create')!.actions.find((a) => a.block === 'setDirSpeed')!.args.dir), /point_direction/);
  runFor(spawner, p, { where: 'around', reach: 150, move: 'toward' });
  same(c1, counts(p), { blocks: 2, vars: 2, behaviours: 1 });
  assert.deepEqual(sp().vars, [{ name: 'around', value: '' }, { name: 'reach', value: 150 }]);
  assert.equal(behaviour(p, 'Rock', 'followAttack')!.settings.speed, 3);
  runFor(spawner, p, { where: 'around', around: 'Hero', reach: 150, move: 'still' });
  same(c1, counts(p), { blocks: 2, vars: 2 });
  assert.equal(behaviour(p, 'Rock', 'followAttack'), undefined, '🎯 taken off');
  assert.equal(sp().vars!.find((v) => v.name === 'around')!.value, 'Hero');
  assert.equal(eventOf(p, 'Rock Spawner', 'timerDone', 'spawn')!.actions.filter((a) => a.block === 'spawn').length, 1, 'one Create block');
  // another thing that keeps coming: its own spawner
  runFor(spawner, p, { what: 'Comet' });
  assert.ok(node(p, 'Comet Spawner'));
});
test('📊 run again: the score called something else; a timer added, then moved and counting down; a variable; the pause button off and on; the game over screen’s ways', () => {
  const p = richGame();
  runFor(hud, p, {});
  assert.equal(p.settings.scoreLabel, '🏆 Score');
  const c1 = counts(p);
  runFor(hud, p, { scoreLabel: 'Coins', scoreIcon: '🪙' });
  same(c1, counts(p));
  assert.equal(p.settings.scoreLabel, '🪙 Coins');
  runFor(hud, p, { show: 'timer' });
  const c2 = counts(p);
  assert.equal(c2.nodes, c1.nodes + 1, 'HUD Timer');
  const textBox = (n: string) => eventOf(p, n, 'drawGui')!.actions.find((a) => a.block === 'drawTextBox')!.args;
  assert.deepEqual([textBox('HUD Timer').pin, textBox('HUD Timer').x, textBox('HUD Timer').text], ['tr', 60, '⏱️ Time: {hudValue}']);
  runFor(hud, p, { show: 'timer', timerHow: 'down', timerFrom: 90, timerLine: 3, timerWhere: 'tc', timerLabel: 'Left' });
  same(c2, counts(p), { vars: 1 });
  assert.deepEqual([textBox('HUD Timer').pin, textBox('HUD Timer').x, textBox('HUD Timer').y, textBox('HUD Timer').text], ['tc', 0, '10 + 36 * (3 - 1)', '⏱️ Left: {hudValue}']);
  assert.equal(eventOf(p, 'HUD Timer', 'step')!.actions[0].block, 'setVar', 'the time is kept first');
  runFor(hud, p, { show: 'var', varName: 'coins' });
  assert.equal(counts(p).nodes, c2.nodes + 1, 'HUD coins');
  assert.equal(textBox('HUD coins').text, '⭐ coins: {coins}');
  const c3 = counts(p);
  runFor(hud, p, { show: 'var', varName: 'coins', varLabel: 'Gold', varIcon: '💰', pause: false, over: 'lives' });
  same(c3, counts(p), { events: 1, blocks: 1 });
  assert.equal(textBox('HUD coins').text, '💰 Gold: {coins}');
  assert.equal(node(p, 'HUD').sprite.shape, 'none', 'no pause button: not drawn');
  assert.equal(eventOf(p, 'HUD', 'tapSelf')!.off, true);
  runFor(hud, p, { pause: true, over: 'lost' });
  same(c3, counts(p), { events: 1, blocks: 1 });
  assert.deepEqual([node(p, 'HUD').sprite.shape, node(p, 'HUD').sprite.emoji], ['emoji', '⏸️']);
  assert.equal(eventOf(p, 'HUD', 'tapSelf')!.off, undefined);
  assert.equal(eventOf(p, 'HUD', 'noLives')!.off, true, 'not by the lives now');
  runFor(hud, p, { over: 'none' });
  assert.deepEqual([eventOf(p, 'HUD', 'lost')!.off, eventOf(p, 'HUD', 'noLives')!.off], [true, true]);
  assert.equal(p.objects.filter((o) => o.name === 'HUD').length, 1);
});
test('🏰 run again with other numbers: changed, nothing doubled (its toCome blocks once)', () => {
  const t = antGame();
  runFor(towerDefense, t, {});
  const c = counts(t);
  runFor(towerDefense, t, { waves: 6, perWave: 8, cost: 20, speed: 3 });
  same(c, counts(t));
  const wave = eventOf(t, 'Base', 'timerDone', 'wave')!.actions.filter((a) => a.block === 'setGlobal');
  assert.deepEqual(wave.map((a) => [a.args.name, a.args.value]), [['toCome', 8]]);
  assert.deepEqual(t.rules!.win, [{ kind: 'var', name: 'wavesLeft', value: 0, below: true }, { kind: 'var', name: 'toCome', value: 0, below: true }, { kind: 'clear', who: 'Bug' }]);
});

// ============================================================
// 4. 🔎 FINDING
// ============================================================
test('findWorkflows: the new ones are found first for their requests -- and the nine’s still find theirs', () => {
  setMoreWorkflows(NEW);
  try {
    const cases: [string, string][] = [
      ['loot', 'pf.loot'],
      ['enemies drop coins when killed', 'pf.loot'],
      ['a reward when an enemy dies', 'pf.loot'],
      ['make rocks fall from the top every 2 seconds', 'pf.spawner'],
      ['spawn enemies at the edges', 'pf.spawner'],
      ['keep spawning asteroids', 'pf.spawner'],
      ['show the score at the top', 'pf.hud'],
      ['add a pause button', 'pf.hud'],
      ['game over screen tap to restart', 'pf.hud'],
      ['show a timer at the top', 'pf.hud'],
      ['hud', 'pf.hud'],
      // (the nine's, as scripts/test-workflows.mts asks them)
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
    }
  } finally { setMoreWorkflows([]); }
});

// ============================================================
// 5. PLAYED
// ============================================================
/** Put the player on a copy (its middle on the copy's). */
const onTo = (me: any, it: any) => { me.x = it.cx - me.w / 2; me.y = it.cy - me.h / 2; };
test('🎁 played: a Rock destroyed drops a Coin that pops out round it; the player on it -- the score goes up by its worth, the coin gone', () => {
  const p = heroGame();
  runFor(loot, p, { dropper: 'Rock', points: 2 });
  const game = play(p);
  game.step(5);
  assert.equal(game.all('Coin').length, 0);
  const rock = game.all('Rock')[0];
  const at = { x: rock.cx, y: rock.cy };
  rock.destroy();
  game.step(2);
  const coins = game.all('Coin');
  assert.equal(coins.length, 1, 'one coin dropped');
  game.step(40);
  const c = coins[0];
  assert.ok(Math.hypot(c.cx - at.x, c.cy - at.y) <= 44 + 2, `it landed round the rock (${Math.round(Math.hypot(c.cx - at.x, c.cy - at.y))} px)`);
  assert.ok(c.w > 30, 'it popped out to its size');
  assert.equal(game.g.score, 0);
  onTo(game.g.controlled, c);
  game.step(2);
  assert.equal(game.g.score, 2, 'picked up: worth 2');
  assert.equal(game.all('Coin').length, 0);
  assert.deepEqual(game.errors, []);
});
test('🎁 played: into a 🎒 bag -- the Hero picks the coin up and it’s in its bag', () => {
  const p = heroGame();
  runFor(loot, p, { dropper: 'Rock', collect: 'bag', carrier: 'Hero', fly: false });
  const game = play(p);
  game.step(3);
  game.all('Rock')[0].destroy();
  game.step(2);
  const c = game.all('Coin')[0];
  assert.ok(c, 'dropped where the rock was');
  onTo(game.g.controlled, c);
  game.step(3);
  assert.deepEqual(game.g.controlled.vars.bag, ['Coin'], 'in the bag');
  assert.equal(game.all('Coin').length, 0);
  assert.equal(game.g.score, 0, 'no points: it went in the bag');
  assert.deepEqual(game.errors, []);
});
test('🎁 played: one of two by chance (ten picks: coins and gems, both picked up for points); 100% nothing drops nothing', () => {
  const p = heroGame();
  runFor(loot, p, { dropper: 'Rock', source: 'two', drop2: 'Gem', chance1: 50, chance2: 50, count: 20, points: 1, points2: 5 });
  const game = play(p);
  game.step(3);
  game.all('Rock')[0].destroy();
  game.step(2);
  const coins = game.all('Coin').length, gems = game.all('Gem').length;
  assert.equal(coins + gems, 20, `twenty dropped (${coins} coins, ${gems} gems)`);
  assert.ok(coins > 0 && gems > 0, 'both come up');
  game.step(30);
  const me = game.g.controlled;
  for (const it of [...game.all('Coin'), ...game.all('Gem')]) { onTo(me, it); game.step(1); }
  game.step(2);
  assert.equal(game.g.score, coins + 5 * gems, 'each worth its own');
  assert.deepEqual(game.errors, []);
  const q = heroGame();
  runFor(loot, q, { dropper: 'Rock', count: 5, nothing: 100 });
  const none = play(q);
  none.step(3);
  none.all('Rock')[0].destroy();
  none.step(3);
  assert.equal(none.all('Coin').length, 0, 'nothing at all');
  assert.deepEqual(none.errors, []);
});
test('🎁 played: left lying, a coin vanishes after its seconds; dropped as ❤️ health runs out (📨 "died")', () => {
  const p = heroGame();
  runFor(loot, p, { dropper: 'Rock', vanish: 1 });
  const game = play(p);
  game.step(3);
  game.all('Rock')[0].destroy();
  game.step(2);
  assert.equal(game.all('Coin').length, 1);
  game.step(45);
  assert.equal(game.all('Coin').length, 1, 'still there at 0.8 s');
  game.step(30);
  assert.equal(game.all('Coin').length, 0, 'gone after 1 s');
  assert.deepEqual(game.errors, []);
  const q = heroGame();
  assert.ok(applyOps(q, [{ op: 'behaviour.ensure', node: { name: 'Rock' }, id: 'health', settings: { most: 2 } }]).ok);
  runFor(loot, q, { dropper: 'Rock', trigger: 'died' });
  const died = play(q);
  died.step(3);
  const rock = died.all('Rock')[0];
  died.g.send('damage', rock);
  died.step(2);
  assert.equal(died.all('Coin').length, 0, 'not while it has hit points');
  rock.vars.hp = 0;
  died.step(3);
  assert.equal(died.all('Coin').length, 1, 'dropped as they ran out');
  assert.deepEqual(died.errors, []);
});
test('🌀 played: one every 0.5 s, never past its most (3), and another once one is gone', () => {
  const p = blankProject();
  runFor(spawner, p, { every: 0.5, most: 3, move: 'still' });
  const game = play(p);
  let made = 0;
  const spawn = game.g.spawn.bind(game.g);
  game.g.spawn = (n: unknown, x: number, y: number) => { const i = spawn(n, x, y); if (i && i.name === 'Rock') made++; return i; };
  const at: number[] = [];
  for (let f = 1; f <= 600; f++) {
    game.step(1);
    assert.ok(game.all('Rock').length <= 3, `never past its most (frame ${f}: ${game.all('Rock').length})`);
    if (made > at.length) at.push(f);
  }
  assert.equal(made, 3, 'three made, then none while there are three');
  assert.deepEqual(at.map((f) => Math.round(f / 30)), [1, 2, 3], `at 0.5, 1 and 1.5 s (frames ${at})`);
  for (const r of game.all('Rock')) assert.ok(r.y >= 0 && r.y < 5 && r.x >= 0 && r.x <= 760, `along the top (${Math.round(r.x)}, ${Math.round(r.y)})`);
  game.all('Rock')[0].destroy();
  game.step(35);
  assert.equal(game.all('Rock').length, 3, 'one more once one was gone');
  assert.equal(made, 4);
  assert.deepEqual(game.errors, []);
});
test('🌀 played: falling rocks fall faster and faster and go once they’re off the screen; from the edges into the room; round the player, coming at it', () => {
  const p = blankProject();
  runFor(spawner, p, { every: 0.5, most: 50, speed: 1 });
  const game = play(p);
  game.step(32);
  const r = game.all('Rock')[0];
  const y0 = r.y;
  game.step(10);
  const v1 = r.y - y0;
  game.step(10);
  const v2 = r.y - y0 - v1;
  assert.ok(v1 > 0 && v2 > v1 + 5, `falls, faster (${v1.toFixed(1)} then ${v2.toFixed(1)} px in 10 frames)`);
  game.step(300);
  assert.ok(game.all('Rock').length < 12, `fallen ones are gone (${game.all('Rock').length} here)`);
  assert.deepEqual(game.errors, []);
  const e = blankProject();
  runFor(spawner, e, { where: 'edges', every: 0.2, most: 40, move: 'still' });
  const edges = play(e);
  edges.step(125);
  const all = edges.all('Rock');
  assert.ok(all.length >= 9, `${all.length} came`);
  const W = 800, H = 400;
  const sides = new Set<string>();
  for (const x of all) {
    const at = Math.abs(x.x) < 1 ? 'left' : Math.abs(x.x - (W - 40)) < 1 ? 'right' : Math.abs(x.y) < 1 ? 'top' : Math.abs(x.y - (H - 40)) < 1 ? 'bottom' : '';
    assert.ok(at, `at an edge (${Math.round(x.x)}, ${Math.round(x.y)})`);
    sides.add(at);
  }
  assert.ok(sides.size >= 2, `more than one edge (${[...sides]})`);
  assert.deepEqual(edges.errors, []);
  runFor(spawner, e, { where: 'edges', every: 0.2, most: 40, move: 'in', speed: 2 });
  const inward = play(e);
  inward.step(13);
  const one = inward.all('Rock')[0], d0 = Math.hypot(one.cx - W / 2, one.cy - H / 2);
  inward.step(20);
  assert.ok(Math.hypot(one.cx - W / 2, one.cy - H / 2) < d0 - 20, 'moving into the room');
  assert.deepEqual(inward.errors, []);
  const h = heroGame();
  runFor(spawner, h, { what: 'Bat', where: 'around', reach: 200, every: 0.5, most: 4, move: 'toward', speed: 2 });
  const round = play(h);
  round.step(31);
  const bat = round.all('Bat')[0], me = round.g.controlled;
  assert.ok(bat, 'a bat came');
  const d = Math.hypot(bat.cx - me.cx, bat.cy - me.cy);
  assert.ok(Math.abs(d - 200) < 25, `200 px from the player (${Math.round(d)})`);
  round.step(40);
  assert.ok(Math.hypot(bat.cx - me.cx, bat.cy - me.cy) < d - 40, 'coming at it');
  assert.deepEqual(round.errors, []);
});
test('📊 played: the timer’s line reads the time; a variable’s reads its value; the player’s hit points; the score box’s name; the lives', () => {
  const p = richGame();
  assert.ok(applyOps(p, [{ op: 'behaviour.ensure', node: { name: 'Hero' }, id: 'health', settings: { most: 5 } }]).ok);
  runFor(hud, p, { show: 'timer' });
  runFor(hud, p, { show: 'var', varName: 'coins', varIcon: '🪙', varLabel: 'Coins' });
  runFor(hud, p, { show: 'health' });
  runFor(hud, p, { show: 'score', scoreLabel: 'Points', scoreIcon: '⭐' });
  runFor(hud, p, { show: 'lives', lives: 4 });
  const game = play(p);
  game.step(2);
  assert.equal(game.g.lives, 4, '❤️ 4 lives');
  assert.equal(game.g.project.settings.scoreLabel, '⭐ Points');
  game.step(125);
  assert.equal(game.all('HUD Timer')[0].vars.hudValue, '0:02');
  let words = game.drawnWords();
  assert.ok(words.includes('⏱️ Time: 0:02'), words.join(' | '));
  assert.ok(words.includes('🪙 Coins: 0'), words.join(' | '));
  assert.ok(words.includes('💚 Health: 5/5'), words.join(' | '));
  game.g.vars.coins = 7;
  game.g.controlled.vars.hp = 3;
  game.step(60);
  words = game.drawnWords();
  assert.ok(words.includes('🪙 Coins: 7'), words.join(' | '));
  assert.ok(words.includes('💚 Health: 3/5'), words.join(' | '));
  assert.ok(words.includes('⏱️ Time: 0:03'), words.join(' | '));
  assert.deepEqual(game.errors, []);
});
test('📊 played: ⏸ a tap on the pause button stops the game until the next tap', () => {
  const p = heroGame();
  runFor(hud, p, {});
  const game = play(p);
  game.step(10);
  const btn = game.all('HUD')[0];
  assert.ok(btn && btn.obj.gui, 'the HUD node is on the screen');
  game.tap(btn.x + btn.w / 2, btn.y + btn.h / 2);
  game.step(1);
  assert.ok(game.g.storyPlaying, '“⏸ Paused — tap to go on” is up');
  const t = game.g.time;
  game.step(120);
  assert.equal(game.g.time, t, 'the game waits');
  game.tap(400, 200);
  game.step(2);
  assert.equal(game.g.storyPlaying, false);
  game.step(10);
  assert.ok(game.g.time > t, 'and goes on');
  assert.deepEqual(game.errors, []);
});
test('📊 played: “Game over” when the lives run out, and its ↺ button starts it again; the countdown at 0:00 is game over too', () => {
  const p = heroGame();
  runFor(hud, p, { show: 'lives', lives: 2, over: 'lives' });
  const game = play(p);
  game.step(5);
  game.g.lives = 0;
  game.step(3);
  assert.equal(game.g.result, 'lost');
  assert.equal(game.g.overText, 'Game over');
  game.g.ended.at -= 1000;
  game.tap(400, 120);
  game.step(2);
  assert.equal(game.g.isOver, true, 'a tap off its buttons: still over (it restarted, and a win went unseen)');
  // (its buttons are placed as it's drawn, and nothing is drawn here: Enter is its first button)
  (game.g as any).pressedIn.add('Enter');
  game.step(2);
  assert.equal(game.g.isOver, false, '↺ Play again: started again');
  assert.equal(game.g.lives, 2);
  assert.deepEqual(game.errors, []);
  const q = heroGame();
  runFor(hud, q, { show: 'timer', timerHow: 'down', timerFrom: 2, over: 'none' });
  const t = play(q);
  t.step(60);
  assert.equal(t.all('HUD Timer')[0].vars.hudValue, '0:01');
  assert.equal(t.g.isOver, false);
  t.step(70);
  assert.equal(t.g.result, 'lost', 'time’s up');
  assert.equal(t.g.overText, '⏳ Time’s up!');
  assert.deepEqual(t.errors, []);
  const r = heroGame();
  runFor(hud, r, { show: 'timer', timerHow: 'down', timerFrom: 2, timeUp: false });
  const no = play(r);
  no.step(200);
  assert.equal(no.g.isOver, false, 'asked not to: it stays at 0:00');
  assert.equal(no.all('HUD Timer')[0].vars.hudValue, '0:00');
  assert.deepEqual(no.errors, []);
});
/** 🏰 Tower defense played, every bug stopped as soon as it's out: the bugs sent, and when it's won. */
function waves(p: Project) {
  const game = play(p);
  let sent = 0;
  const spawn = game.g.spawn.bind(game.g);
  game.g.spawn = (n: unknown, x: number, y: number) => { const i = spawn(n, x, y); if (i && i.name === 'Bug') sent++; return i; };
  let wonAt = -1, sentWhenWon = -1;
  for (let f = 0; f < 60 * 60 && wonAt < 0; f++) {
    game.step(1);
    if (game.g.result === 'won') { wonAt = game.g.time; sentWhenWon = sent; }
    for (const b of game.all('Bug')) b.destroy();
  }
  return { game, sent: () => sent, wonAt, sentWhenWon };
}
test('🏰 played (the fix): not won before the last bug is sent -- won once the last is stopped; the rules as they were won early', () => {
  const p = blankProject();
  runFor(towerDefense, p, {});
  const run = waves(p);
  assert.ok(run.wonAt > 0, 'won');
  assert.equal(run.sentWhenWon, 15, 'every bug of the three waves sent first');
  assert.ok(run.wonAt > 33.5, `won after the last was sent (${run.wonAt.toFixed(1)} s)`);
  assert.equal(run.game.g.vars.toCome, 0);
  assert.deepEqual(run.game.errors, []);
  // (MEASURED: the rules as version 1 had them -- wavesLeft and none left -- won as the last wave started)
  const old = structuredClone(p);
  old.rules = { win: [{ kind: 'var', name: 'wavesLeft', value: 0, below: true }, { kind: 'clear', who: 'Bug' }], winAll: true, lose: [{ kind: 'lives' }] };
  const early = waves(old);
  assert.ok(early.wonAt > 0 && early.sentWhenWon < 15, `version 1's rules: won with ${early.sentWhenWon} of 15 sent, at ${early.wonAt.toFixed(1)} s`);
});
test('🏰 played (the fix): not won while a sent bug is still about', () => {
  const p = blankProject();
  runFor(towerDefense, p, {});
  const game = play(p);
  // (no towers: nothing stops them -- lives enough for every one)
  game.g.project.settings.lives = 99;
  game.g.lives = 99;
  for (const t of game.all('Tower')) t.destroy();
  game.step(60 * 40);
  assert.equal(game.g.vars.toCome, 0, 'every wave sent');
  assert.notEqual(game.g.result, 'won', 'not won with bugs still walking');
  game.step(60 * 30);
  assert.equal(game.g.result, 'won', 'won once the last got to the base and was gone');
  assert.deepEqual(game.errors, []);
});

// ------------------------------------------------------------
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n🧭 workflows 2: ${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🧭 workflows 2: all ${passed} tests passed`);
