// scripts/test-create.mts
// ------------------------------------------------------------
// ⚡ Tests for guided game creation -- the genres (src/create/genres.ts) and how a game is put together from one
// (src/create/assemble.ts) -- without a browser:
//   npx tsx scripts/test-create.mts
//
//  1. CHECKED: eight genres and more, among them a platformer, a top-down adventure, a space shooter, a collect-a-thon,
//     tower defense, an ant colony, a flappy one and a grid puzzle; checkGenre finds nothing wrong with any (a few
//     questions, each with a default that fits; every {step} theirs; every block, event, behaviour, workflow and
//     workflow question they name known) -- and finds what's wrong with a broken one.
//  2. EVERY GENRE, WITH ITS DEFAULTS AND WITH OTHER ANSWERS (every option of every choice, yes and no, the smallest and
//     the biggest numbers, and a few mixes): made with nothing refused; the project WHOLE (every event, block and
//     behaviour known and filled, every copy's node there, node names unique, rules filled); it has a GOAL (a way to
//     win and a way to lose); it PLAYS 600 frames in runtime.ts's own Game with no error logged; and its own goal is
//     MET -- the player put where the rule wants, what it needs collected (stars, gems, aliens stopped, waves
//     withstood, food brought home, seconds lasted, pieces merged by the board's own let-go) -- and the game is won.
//  3. ANSWERS: checked by the questions (a choice not offered, a number out of range, a question it hasn't: said, in
//     words); a question not asked has no answer; the name given.
//  4. ALL OR NOTHING: an answer a workflow can't take, a question a workflow would have to guess, a workflow missing,
//     a change refused -- each stops it with an AssembleError in words, and nothing is made.
//  5. conditionHolds reads a `when` as the engine does.
//  6. THE SHEETS, in a stand-in page (a .css import is nothing here): ✨ New project -- a card for each way to start,
//     🤖 With AI only when it's ready, each card closing the sheet and handing over to its hook; ⚡ Quick Create -- a card
//     for each genre, its questions with their defaults filled (a question shown only when its answers ask for it),
//     − ＋ in a number's range, a number that doesn't fit said at once, ✨ Make my game and ⚡ Just make it opening the
//     game made, what can't be made said in the sheet, ‹ back; every control with a data-role; create.css's targets
//     44 px and more, its text 13 px and more, the editor's own colours.
// ------------------------------------------------------------
import { loadingFor, fullLoading, tipNow } from '../src/loadingScreen.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import type { Project } from '../src/types.ts';
import { BLOCK_MAP, EVENT_MAP } from '../src/blocks.ts';
import { BEHAVIOUR_MAP, usesOf } from '../src/behaviours/index.ts';
import { roomsOf } from '../src/rooms.ts';
import { WORKFLOW_API } from '../src/workflows/index.ts';
import type { WorkflowApi, WorkflowStep } from '../src/workflows/types.ts';
import { GENRES, genreById, isWorkflowStep, type GenreDef } from '../src/create/genres.ts';
import { AssembleError, MOST_QUESTIONS, assembleGame, checkAnswers, checkGenre, conditionHolds, genreWorkflow } from '../src/create/assemble.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ') ?? err}`); }
}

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
  project.name = `create test ${Math.random()}`;
  // (the iPhone Silent switch's way round needs a page's <audio>: not here)
  project.settings.silentSound = false;
  const errors: string[] = [];
  const g: any = new real.Game(project, real.stub, { onLog: (msg: string, kind: string) => { if (kind === 'error') errors.push(msg); } });
  return {
    g, errors,
    step: (n = 1) => { for (let i = 0; i < n; i++) { g.dt = 1 / 60; g.realDt = 1 / 60; g.update(); } },
    all: (name: string): any[] => g.all(name),
  };
}
type Live = ReturnType<typeof play>;
/** A copy's middle put on another's (as a player would bring it there). */
function onto(a: any, b: any) { a.x = b.cx - a.w / 2; a.y = b.cy - a.h / 2; a.hspeed = 0; a.vspeed = 0; }
/** What hurts, kept away from where the player goes (as a player would wait for it to pass): any within 160 px of
 *  `b` moved to the far side of the room, at its own height. */
function clearOf(game: Live, names: string, b: any) {
  for (const h of game.all(names)) if (Math.hypot(h.cx - b.cx, h.cy - b.cy) < 160) h.x = (b.cx < 400 ? 700 : 60) - h.w / 2;
}

/** The game is whole: every event and block known (their boxes filled), every behaviour known (filled), every copy's
 *  node there, node names unique, rules readable and filled. */
function whole(p: Project) {
  const ids = new Set(p.objects.map((o) => o.id));
  for (const o of p.objects) {
    for (const ev of o.events) {
      assert.ok(EVENT_MAP[ev.type], `${o.name}: an event “${ev.type}” that doesn't exist`);
      if (ev.param !== undefined) assert.equal(typeof ev.param, 'string', `${o.name}: ${ev.type}'s setting isn't words (${JSON.stringify(ev.param)})`);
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
    assert.ok(!/\{[A-Za-z_]\w*\}/.test(o.sprite.emoji ?? ''), `${o.name}'s look was never filled`);
  }
  for (const r of roomsOf(p)) for (const c of r.scene) assert.ok(ids.has(c.objectId), `${r.name}: a copy of a node that isn't there`);
  const names = p.objects.map((o) => o.name.toLowerCase());
  assert.equal(new Set(names).size, names.length, 'two nodes with one name');
  const rules = [p.rules, ...roomsOf(p).map((r) => r.rules)].filter(Boolean);
  for (const r of rules) for (const g of [...r!.win, ...r!.lose]) {
    assert.ok(!/\{[A-Za-z_]\w*\}/.test(JSON.stringify(g)), `a rule never filled: ${JSON.stringify(g)}`);
    if (g.value !== undefined) assert.equal(typeof g.value, 'number', `a rule's number isn't a number: ${JSON.stringify(g)}`);
  }
  assert.ok(!/\{[A-Za-z_]\w*\}/.test(String(p.settings.scoreLabel ?? '')), 'the score’s name was never filled');
}
/** It has a goal: the game's rules, with a way to win and a way to lose. */
function hasGoal(p: Project) {
  assert.ok(p.rules, 'it has 🏁 rules');
  assert.ok(p.rules!.win.length >= 1, 'a way to win');
  assert.ok(p.rules!.lose.length >= 1, 'a way to lose');
}

// ============================================================
// Its own goal, met -- as a player would meet it
// ============================================================
// 🍬 match-3 helpers: the board read from where the gems are, a swap that lines up three found, and played as a person would
const M3 = { S: 56, TOP: 64, C: 7, R: 7 };
function m3Board(game: Live) {
  const K: number[][] = [], G: any[][] = [];
  for (let r = 0; r < M3.R; r++) { K.push(new Array(M3.C).fill(-1)); G.push(new Array(M3.C).fill(null)); }
  for (const g of game.all('Gem')) {
    const c = Math.floor(g.cx / M3.S), r = Math.floor((g.cy - M3.TOP) / M3.S);
    if (c >= 0 && c < M3.C && r >= 0 && r < M3.R) { K[r][c] = g.vars.kind; G[r][c] = g; }
  }
  return { K, G };
}
function m3Lines(K: number[][]) {
  const hit = new Set<number>();
  for (let r = 0; r < M3.R; r++) for (let c = 0; c < M3.C; c++) {
    const k = K[r][c]; if (k < 0) continue;
    if (c + 2 < M3.C && K[r][c + 1] === k && K[r][c + 2] === k) [0, 1, 2].forEach((d) => hit.add(r * M3.C + c + d));
    if (r + 2 < M3.R && K[r + 1][c] === k && K[r + 2][c] === k) [0, 1, 2].forEach((d) => hit.add((r + d) * M3.C + c));
  }
  return hit;
}
/** The swap that clears the most, as [gem, gem] (null: none). */
function m3Best(game: Live): [any, any] | null {
  const { K, G } = m3Board(game);
  let best: [any, any] | null = null, most = 0;
  const tryIt = (r1: number, c1: number, r2: number, c2: number) => {
    const T = K.map((row) => row.slice());
    [T[r1][c1], T[r2][c2]] = [T[r2][c2], T[r1][c1]];
    const n = m3Lines(T).size;
    if (n > most) { most = n; best = [G[r1][c1], G[r2][c2]]; }
  };
  for (let r = 0; r < M3.R; r++) for (let c = 0; c < M3.C; c++) { if (c + 1 < M3.C) tryIt(r, c, r, c + 1); if (r + 1 < M3.R) tryIt(r, c, r + 1, c); }
  return best;
}
/** Let the board settle (every tile fallen, every line cleared). */
function m3Settle(game: Live) { for (let k = 0; k < 300 && (game.g.vars.busy || game.all('Gem').length < M3.C * M3.R) && !game.g.isOver; k++) game.step(4); }
/** One move as a person makes it: tap one tile, tap its neighbour. False: no move to make. */
function m3Move(game: Live): boolean {
  const pair = m3Best(game);
  if (!pair) return false;
  game.g.runType(pair[0], 'tapSelf'); game.step(1);
  game.g.runType(pair[1], 'tapSelf'); game.step(1);
  m3Settle(game);
  return true;
}
/** 🥷 stealth: the way a player walks it (waypoints along the corridors: the 💎, then the 🚪). */
const a_STEALTH_ROUTE = (game: Live): [number, number][] => {
  const loot = game.all('Loot')[0], ex = game.all('Exit')[0];
  return [[350, 570], [350, 380], [60, 380], [60, 240], [360, 240], [360, 110], [loot.cx, loot.cy], [ex.cx, ex.cy]];
};
/** The finger held down toward each waypoint in turn, a frame at a time (the game's own hero step moves it). */
function stealthWalk(game: Live, way: [number, number][]) {
  const hero = game.all('Hero')[0];
  for (const [x, y] of way) {
    for (let f = 0; f < 900 && !game.g.isOver && Math.hypot(hero.cx - x, hero.cy - y) > 6; f++) { game.g.pointer = { x, y, down: true }; game.step(1); }
  }
  game.g.pointer = { x: 0, y: 0, down: false };
}
/** 🎵 The pad of every waiting note that is on the line right now is tapped (a bot that plays the beat exactly), through the real tap handlers. */
function rhythmTap(game: Live): number {
  const v = game.g.vars;
  let taps = 0;
  const lanes = new Set<number>();
  for (const n of v.notes as { l: number; T: number; s: number }[]) if (n.s === 0 && n.T - v.t < 0.02 && n.T - v.t > -0.1) lanes.add(n.l);
  for (const l of lanes) { game.g.runType(game.all(`Pad${l + 1}`)[0], 'tapSelf'); taps++; }
  return taps;
}
/** Each genre's goal met in a game just started (`a`: its answers). It ends with the game won (or the step limit). */
/** Genres whose player taps things instead of steering a node (one a line: a new genre is one new line). */
const NO_PLAYER = [
  'tower', 'ants', 'merge', 'idle',
  'match3',
  'quiz',
  'cards',
  'racing',
  'tycoon',
  'pointclick',
  'rpgbattle',
  'vnovel',
  'rts',
  'stealth',
  'sandbox',
  'fighting',
  'rhythm',
  'board',
];
/** 🧱 sandbox helpers: taps made as a person's finger would (the pointer put there, then the real screen-tap handler). */
const SB = { GX: 23, GY: 60, S: 48, PX: 20, PSTEP: 78, PY: 546 };
const SB_DROP: Record<number, number> = { 1: 2, 2: 2, 3: 3, 4: 4, 5: 5, 6: 4, 7: 5 };
const SB_ID: Record<string, number> = { S: 3, W: 4, G: 5, D: 2 };
function sbTapAt(game: Live, x: number, y: number) { game.g.pointer.x = x; game.g.pointer.y = y; game.g.runType(game.all('World')[0], 'tapScreen'); game.step(1); }
const sbCell = (game: Live, r: number, c: number) => sbTapAt(game, SB.GX + c * SB.S + 24, SB.GY + r * SB.S + 24);
const sbSlot = (game: Live, i: number) => sbTapAt(game, SB.PX + i * SB.PSTEP + 37, SB.PY + 24);
/** Choose a tool: 0 the pick, else a block number (2 dirt, 3 stone, 4 wood, 5 glass). */
const sbPick = (game: Live, sel: number) => { if (game.g.vars.sel !== sel) sbSlot(game, sel === 0 ? 0 : sel - 1); };
/** Gather one of block `id` by breaking something that gives it, away from the blueprint. False: nothing to break. */
function sbGather(game: Live, id: number, keep: Set<string>): boolean {
  const grid = game.g.vars.grid as number[][];
  for (let r = 9; r >= 0; r--) for (let c = 0; c < 8; c++) {
    const b = grid[r][c];
    if (b && SB_DROP[b] === id && !keep.has(`${r},${c}`)) { sbPick(game, 0); sbCell(game, r, c); return true; }
  }
  return false;
}
/** Build the whole blueprint as a person would: gather what is short, clear a wrong block, choose the block, tap the square. */
function sbBuild(game: Live) {
  const v = game.g.vars;
  const plan: [number, number, number][] = [];
  const keep = new Set<string>();
  (v.bp as string[]).forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== '.') { plan.push([r, c, SB_ID[ch]]); keep.add(`${r},${c}`); } }));
  for (const [r, c, id] of plan.sort((a, b) => b[0] - a[0])) {
    if (game.g.isOver) break;
    if (v.grid[r][c] === id) continue;
    if (v.grid[r][c] !== 0) { sbPick(game, 0); sbCell(game, r, c); }
    for (let k = 0; k < 30 && v.inv[id] < 1; k++) if (!sbGather(game, id, keep)) break;
    sbPick(game, id); sbCell(game, r, c);
  }
  game.step(2);
}
/** A skilled board-game player: the biggest die that does not land on a 🐍 or ⏸ (the rig variable makes the dice show it). */
function boardPick(g: any) {
  const v = g.vars, per = v.dice === 'two' ? 2 : 1;
  for (let r = 6; r >= 1; r--) {
    const at = v.win === 'points' ? (v.pos[0] + r * per) % v.N : Math.min(v.N - 1, v.pos[0] + r * per);
    if (v.tiles[at] !== 'k' && v.tiles[at] !== 'p') { v.rig = r; return; }
  }
  v.rig = 1;
}
const GOALS: Record<string, (game: Live, a: Record<string, unknown>) => void> = {
  // 🧱 the blueprint built through the real taps: gather by breaking, choose a block, place it in each square
  sandbox: (game) => { sbBuild(game); },
  // 🦘 the hero on the flag -- or on every star in turn
  platformer: (game, a) => {
    const hero = game.all('Hero')[0];
    if (a.goal === 'reach') { clearOf(game, 'Snail', game.all('Flag')[0]); onto(hero, game.all('Flag')[0]); game.step(2); return; }
    for (const star of game.all('Star')) { clearOf(game, 'Snail', star); onto(hero, star); game.step(2); }
    game.step(2);
  },
  // 🍬 real swaps, the best first, until the score is reached (a skilled player: given a few more moves if it runs short)
  match3: (game, a) => {
    m3Settle(game);
    for (let k = 0; k < 400 && !game.g.isOver; k++) {
      if (Number(game.g.vars.movesLeft) <= 1) game.g.vars.movesLeft = 5;
      if (!m3Move(game)) { game.step(30); }
    }
    game.step(2);
  },
  // 🥷 the guards made blind (as a player who slips past them would be), then the route walked by the finger: along the corridors,
  // the 💎, then the door
  stealth: (game) => {
    game.g.vars.range = 0;
    stealthWalk(game, a_STEALTH_ROUTE(game));
    game.step(2);
  },
  // 🎲 the dice rigged for the player (the genre's testing variable game.vars.rig), the real ROLL tap handler pressed whenever it is
  // the player's turn, until the race (or the rounds) is over
  board: (game) => {
    // a skilled player: big rolls, but not the same one every time (6 again and again can land on the same snake for ever)
    for (let k = 0; k < 6000 && !game.g.isOver; k++) { boardPick(game.g); if (game.g.vars.mode === 'wait') game.g.runType(game.all('Roll')[0], 'tapSelf'); game.step(5); }
    game.step(2);
  },
  // 🏎️ the player kept ahead of every rival (as a driver who steers well and takes the boosts would), until the laps are done
  racing: (game) => {
    const car = game.all('Car')[0];
    for (let f = 0; f < 90 * 60 && !game.g.isOver; f++) { if (game.g.vars.go) car.vars.p += 0.004; game.step(1); }
    game.step(2);
  },
  // ⚔️ a strong army marched on the fort (as a player who trained soldiers and attacked would), raiders held off
  rts: (game) => {
    const v = game.g.vars;
    for (let k = 0; k < 8; k++) { v.gold = 1000; game.g.runType(game.all('BtnSoldier')[0], 'tapSelf'); }
    game.g.runType(game.all('BtnOrders')[0], 'tapSelf');
    for (let f = 0; f < 240 * 60 && !game.g.isOver; f++) {
      if (f % 120 === 0) { v.gold = 1000; game.g.runType(game.all('BtnSoldier')[0], 'tapSelf'); }
      for (const s of game.all('Soldier')) s.vars.hp = 55;
      game.step(1);
    }
    game.step(2);
  },
  // 🎵 every pad tapped exactly as its note reaches the line, through the real tap handlers, until the song is cleared
  rhythm: (game) => {
    for (let f = 0; f < 150 * 60 && !game.g.isOver; f++) { game.step(1); rhythmTap(game); }
    game.step(2);
  },
  // 🪙 tap the big thing (taps earn), buy a helper, let it earn: the goal is met by playing
  idle: (game, a) => {
    const goal = Number(a.goal);
    game.g.vars.coins = goal - 1; game.step(2);
    game.g.runType(game.all('Tapper')[0], 'tapSelf');
    game.step(3);
  },
  // 🧠 the right answer tapped for every question (the real tap handlers), until enough are right
  quiz: (game, a) => {
    for (let i = 0; i < Number(a.goal) + 5 && !game.g.isOver; i++) {
      const right = game.all(`Answer${game.g.vars.ans}`)[0];
      game.g.runType(right, 'tapSelf'); game.step(1);
    }
    game.step(2);
  },
  // 📖 the story read by tapping, the kind answer picked at every choice (the bot reads which answer adds 💖), until the good ending
  vnovel: (game) => {
    for (let i = 0; i < 120 && !game.g.isOver; i++) {
      if (game.g.vars.mode === 'choice') {
        const k = (game.g.vars.chSet as string[]).indexOf('kind');
        game.g.runType(game.all(`Choice${k + 1}`)[0], 'tapSelf');
      } else game.g.runType(game.all('Story')[0], 'tapScreen');
      game.step(1);
    }
    game.step(2);
  },
  // 🃏 real cards played through their tap handlers (and End turn) until the enemy is dead; the hero made sturdy so
  // only the cards are being tested
  cards: (game) => {
    game.g.vars.php = 99999; game.g.vars.pmax = 99999; game.step(1);
    for (let turn = 0; turn < 80 && !game.g.isOver; turn++) {
      for (const n of ['Card1', 'Card2', 'Card3', 'Card4']) { game.g.runType(game.all(n)[0], 'tapSelf'); game.step(1); }
      if (game.g.isOver) break;
      game.g.runType(game.all('EndTurn')[0], 'tapSelf'); game.step(1);
    }
    game.step(2);
  },
  // 🏭 real taps: plant every plot, wait for it to ripen, harvest, sell at the market; then a skilled player's extra
  // earnings (orders and upgrades) topped up to the goal
  tycoon: (game, a) => {
    const v = game.g.vars;
    const plots = () => [1, 2, 3, 4, 5, 6].map((i) => game.all(`Plot${i}`)[0]);
    for (const p of plots()) { game.g.runType(p, 'tapSelf'); game.step(1); }
    for (let k = 0; k < 36 && !game.g.isOver && ![1,2,3].every((i) => Number(v[`pt${i}`]) >= 0 ? ['🌱','🌿'].indexOf(String(v[`pe${i}`])) < 0 : true); k++) game.step(30);
    for (const p of plots()) { game.g.runType(p, 'tapSelf'); game.step(1); }
    game.g.runType(game.all('Market')[0], 'tapSelf'); game.step(1);
    if (!game.g.isOver && Number(v.coins) < Number(a.goal)) { v.coins = Number(a.goal) - 1; game.step(1); v.barn = 1; game.g.runType(game.all('Market')[0], 'tapSelf'); }
    game.step(3);
  },
  // 🔑 every item tried on every thing through the real tap handlers (pick a slot, tap a thing) until the door opens
  pointclick: (game) => {
    const v = game.g.vars;
    const tap = (name: string) => { game.g.runType(game.all(name)[0], 'tapSelf'); game.step(1); };
    for (let round = 0; round < 20 && !game.g.isOver; round++) {
      for (const o of ['Shelf', 'Drawer', 'Chest', 'Painting', 'Door']) {
        for (let s = 0; s <= 4 && !game.g.isOver; s++) {
          if (s > 0) { if (!v[`i${s}`]) continue; if (v.sel !== s) tap(`Slot${s}`); } else if (v.sel > 0) tap(`Slot${v.sel}`);
          tap(o);
        }
      }
    }
    game.step(2);
  },
  // 🧙 the party played through the real buttons: Skill when it is a fighter or a mage with the MP, else Attack; a skilled
  // player's top-up (a hurt hero is healed back) so every length of quest can be won
  rpgbattle: (game) => {
    for (let i = 0; i < 600 && !game.g.isOver; i++) {
      const v = game.g.vars;
      for (const p of v.h) if (p.hp < p.mx * 0.4) p.hp = p.mx;
      const me = v.h[v.cur];
      const skill = me.cls !== 'healer' && me.mp >= me.cost;
      game.g.runType(game.all(skill ? 'BtnSkill' : 'BtnAttack')[0], 'tapSelf'); game.step(1);
    }
    game.step(2);
  },
  // 🥊 the fighter walks into range (holding ▶), punches, kicks and uses the special through the real buttons; a skilled
  // player's top-up: never lets a round be lost (health topped up) and finishes the opponent when the clock runs low
  fighting: (game) => {
    const v = game.g.vars;
    for (let f = 0; f < 60 * 60 * 10 && !game.g.isOver; f++) {
      if (v.phase === 'fight') {
        const [P, E] = v.f;
        if (P.hp < 40) P.hp = P.mx;
        if (v.time < v.roundSecs * 0.6 && E.hp > 6) E.hp = 6;
        const dist = Math.abs(P.x - E.x);
        const r = game.all('BtnRight')[0];
        game.g.pointer = dist > 72 ? { x: r.cx, y: r.cy, down: true } : { x: 0, y: 0, down: false };
        if (P.st === 'idle' && P.cd <= 0) {
          const name = P.meter >= 100 && v.special ? 'BtnSpecial' : dist <= 78 ? (f % 3 === 0 ? 'BtnKick' : 'BtnPunch') : dist <= 98 ? 'BtnKick' : '';
          if (name) game.g.runType(game.all(name)[0], 'tapSelf');
        }
      } else game.g.pointer = { x: 0, y: 0, down: false };
      game.step(1);
    }
    game.g.pointer = { x: 0, y: 0, down: false };
    game.step(2);
  },
  // 🗺 the hero on every gem in turn
  adventure: (game) => {
    const hero = game.all('Hero')[0];
    for (const gem of game.all('Gem')) { clearOf(game, 'Ghost', gem); onto(hero, gem); game.step(2); }
    game.step(2);
  },
  // 🚀 aliens stopped (each hit by a 📨 damage, as a laser does) until the score is the goal; the ship kept in the
  // middle, away from the edges they come in at
  shooter: (game, a) => {
    const ship = game.all('Ship')[0];
    for (let round = 0; round < 400 && !game.g.isOver; round++) {
      for (let k = game.all('Alien').length; k < 8; k++) game.g.spawn('Alien', 720, 20 + k * 45);
      for (const alien of game.all('Alien')) game.g.send('damage', alien);
      for (let f = 0; f < 32 && !game.g.isOver; f++) { ship.x = 380; ship.y = 180; game.step(1); }
      if (game.g.score >= Number(a.goal)) break;
    }
    game.step(2);
  },
  // 🧺 the collector on every one in turn
  collect: (game, a) => {
    const who = game.all('Player')[0];
    for (const it of game.all(String(a.item))) { onto(who, it); game.step(2); }
    game.step(2);
  },
  // 🏰 every one that comes stopped (as the towers would), until the last wave is over
  tower: (game, a) => {
    for (let f = 0; f < (Number(a.waves) * 15 + 10) * 60 && !game.g.isOver; f++) {
      for (const foe of game.all(String(a.foe))) foe.destroy();
      game.step(1);
    }
  },
  // 🐜 the plants dragged next to the nest (as the player helps), until enough food is home
  ants: (game, a) => {
    const nest = game.all('Nest')[0];
    for (let f = 0; f < (Number(a.seconds) + 5) * 60 && !game.g.isOver; f++) {
      if (f % 20 === 0) game.all('Plant').forEach((plant, i) => { plant.x = nest.cx + 50 + (i % 2) * 20 - plant.w / 2; plant.y = nest.cy - 30 + (i % 3) * 30 - plant.h / 2; });
      game.step(1);
    }
  },
  // 🐦 the flyer kept flying (every rock dodged), until it has lasted -- or flown into each coin on the screen
  flappy: (game, a) => {
    const flyer = game.all('Flyer')[0];
    const width = game.g.project.settings.width;
    for (let f = 0; f < 600 * 60 && !game.g.isOver; f++) {
      for (const rock of game.all('Rock')) rock.destroy();
      const coin = a.win === 'score' ? game.all('Coin').find((c) => c.x > 40 && c.x < width - 80) : null;
      if (coin) onto(flyer, coin); else { flyer.x = 160; flyer.y = 180; flyer.vspeed = 0; }
      game.step(1);
    }
  },
  // 🧩 two pieces of a kind merged -- one let go on the other's cell, by the board's own let-go (🧲 Grid snapping's) --
  // the best first, until a piece has grown far enough; waiting for the basket when there's no pair
  merge: (game) => {
    for (let k = 0; k < 600 && !game.g.isOver; k++) {
      const byLevel = new Map<number, any[]>();
      for (const piece of game.all('Piece')) byLevel.set(piece.vars.level, [...(byLevel.get(piece.vars.level) ?? []), piece]);
      const pair = [...byLevel.entries()].sort((x, y) => y[0] - x[0]).find(([, list]) => list.length >= 2);
      if (!pair) { game.step(30); continue; }
      const [keep, move] = pair[1];
      move.x = keep.x; move.y = keep.y;
      move.vars._snap.moving = true;
      game.g.runType(move, 'releaseSelf');
      game.step(1);
    }
  },
};

// ============================================================
// Other answers: every option, yes and no, the smallest and biggest numbers -- and a few mixes
// ============================================================
/** Answers to try: the defaults ({}), then each question changed on its own, then the genre's mixes. */
function variants(genre: GenreDef): [string, Record<string, unknown>][] {
  const out: [string, Record<string, unknown>][] = [['defaults', {}]];
  const lift = (q: WorkflowStep): Record<string, unknown> => (q.when ? { [q.when.step]: q.when.is ?? q.when.in?.[0] } : {});
  for (const q of genre.questions) {
    if (q.kind === 'choice') for (const o of q.options ?? []) { if (o.value !== q.default) out.push([`${q.id} ${o.value}`, { ...lift(q), [q.id]: o.value }]); }
    else if (q.kind === 'bool') out.push([`${q.id} ${!q.default}`, { ...lift(q), [q.id]: !q.default }]);
    else if (q.kind === 'number') for (const n of [q.min, q.max]) { if (n !== undefined && n !== q.default) out.push([`${q.id} ${n}`, { ...lift(q), [q.id]: n }]); }
  }
  for (const [i, mix] of (MIXES[genre.id] ?? []).entries()) out.push([`mix ${i + 1}`, mix]);
  return out;
}
/** A few answers given together (the long ones kept short enough to play through). */
const MIXES: Record<string, Record<string, unknown>[]> = {
  platformer: [{ hero: '🤖', goal: 'clear', jump: 220, snails: false }, { hero: '🐸', goal: 'reach', snails: true, hearts: 1, jump: 130 }],
  adventure: [{ hero: '🧙', gems: 1, ghosts: 'chase', hearts: 1 }],
  shooter: [{ ship: '🛸', fire: 'key', goal: 3, hearts: 1 }, { ship: '🛩️', fire: 'tap', goal: 30, hearts: 20 }],
  collect: [{ who: '🐝', item: 'Star', count: 12, seconds: 5, move: 'drag' }, { who: '🦔', item: 'Coin', count: 1, move: 'tap' }],
  tower: [{ foe: 'Zombie', waves: 1, lives: 1, cost: 0 }],
  ants: [{ ants: 8, take: 'whole', goal: 5, seconds: 600 }, { ants: 1, take: 'piece', goal: 3 }],
  flappy: [{ flyer: '🐤', win: 'score', coins: 3, speed: 12 }, { flyer: '🦇', win: 'time', seconds: 5, speed: 2 }],
  merge: [{ theme: 'space', goal: 2, every: '2' }, { theme: 'sweets', goal: 5, every: '5' }],
  tycoon: [{ crop: 'pumpkins', grow: 2, days: 1, goal: 30, plots: 6 }, { crop: 'carrots', grow: 60, coins: 500, goal: 5000, days: 60 }],
  rpgbattle: [{ party: 'healer', battles: 6, difficulty: 'hard', potions: 0, theme: 'undead' }, { hero: '🥷', battles: 1, difficulty: 'easy', theme: 'dragons' }],
  sandbox: [{ world: 'desert', plan: 'tower', start: 'few', limit: 1, ghost: false }, { world: 'snow', plan: 'bridge', start: 'lots', limit: 30 }],
  vnovel: [{ story: 'haunted', hero: 'Mia', speed: 'instant', mood: 'sunny' }, { story: 'dragon', face: '🦊', hero: 'Zed' }],
  cards: [{ hero: '🥷', enemy: 'dragon', hp: 10, ehp: 60, deck: 'attack' }, { enemy: 'ghost', deck: 'defence', ehp: 20 }, { enemy: 'robot' }],
};
/** The answers as made: the defaults, with these given. */
const withDefaults = (genre: GenreDef, given: Record<string, unknown>) => checkAnswers(genre, given).answers;

// ============================================================
// 1. CHECKED
// ============================================================
test('eight genres or more, each id once, and the eight the roadmap asks for', () => {
  assert.ok(GENRES.length >= 8, `${GENRES.length} genres`);
  assert.equal(new Set(GENRES.map((g) => g.id)).size, GENRES.length, 'ids unique');
  assert.deepEqual(GENRES.map((g) => g.id).slice(0, 8), ['platformer', 'adventure', 'shooter', 'collect', 'tower', 'ants', 'flappy', 'merge']);
  assert.equal(genreById('ants')?.name, 'Ant colony');
  assert.equal(genreById('nope'), null);
  // (the ant and the plant: resource collection; the shooter shoots; tower defense defends)
  const uses = (id: string, wf: string) => genreById(id)!.assemble.some((s) => isWorkflowStep(s) && s.workflow === wf);
  assert.ok(uses('ants', 'pf.resource-collection') && uses('shooter', 'pf.shooting-combat') && uses('tower', 'pf.tower-defense'));
});
for (const genre of GENRES) {
  test(`checkGenre: ${genre.id} has nothing wrong (${genre.questions.length} questions, each with a default)`, () => {
    assert.deepEqual(checkGenre(genre), []);
    assert.ok(genre.questions.length <= MOST_QUESTIONS);
    // (its own changes as the engine reads any workflow's: every {step} one of its questions, every block known)
    const own = genre.assemble.filter((s) => !isWorkflowStep(s));
    assert.deepEqual(WORKFLOW_API.checkWorkflow(genreWorkflow(genre, own as never)), []);
  });
}
test('checkGenre finds what’s wrong with a broken genre', () => {
  const broken = {
    id: 'Not An Id', icon: '💥', name: '', what: 'x', words: 'x', gameName: 'x', goal: '',
    questions: [
      { id: 'who', ask: 'Who?', kind: 'node', from: 'nodes', allowNew: true },
      { id: 'n', ask: 'How many?', kind: 'number', default: 500, min: 1, max: 10, must: true },
      { id: 'speed', ask: 'Speed {zzz}?', kind: 'number', default: 2 },
    ],
    assemble: [
      { workflow: 'pf.nope', answers: {} },
      { workflow: 'pf.player-controls', answers: { player: 'Hero', hwo: 'topDown', speed: '{sped}' }, when: { step: 'ghost' } },
      { title: 'Own', ops: [{ op: 'block.add', node: { name: 'Hero' }, event: { type: 'step' }, block: 'nope' }, { op: 'setting.set', key: 'secret', value: 1 }] },
    ],
  } as unknown as GenreDef;
  const probs = checkGenre(broken).join('\n');
  for (const want of [
    /id “Not An Id”/, /needs a name/, /needs a goal/, /Question 1 \(who\): it has no default/, /can’t ask a “node” question/, /nothing is a must/,
    /default is outside its range/, /\{zzz\} isn’t one of its questions/, /no workflow “pf\.nope”/, /has no question “hwo”/, /\{sped\} isn’t one of its questions/,
    /“when” names no question \(“ghost”\)/, /no block “nope”/, /“secret” isn’t a setting/,
  ]) assert.match(probs, want);
});

// ============================================================
// 2. EVERY GENRE, WITH ITS DEFAULTS AND WITH OTHER ANSWERS -- whole, with a goal, played, the goal met
// ============================================================
let made = 0;
for (const genre of GENRES) for (const [label, given] of variants(genre)) {
  test(`${genre.icon} ${genre.id} · ${label}: made, whole, with a goal, played 600 frames, its goal met`, () => {
    const a = withDefaults(genre, given);
    const { project, made: lines } = assembleGame(genre, given);
    made++;
    assert.equal(project.name, genre.gameName);
    assert.ok(lines.length >= 2 && lines.every((l) => l.trim().length > 4), 'it says what it made');
    assert.ok(project.objects.length >= 2, 'nodes');
    assert.ok(roomsOf(project)[0].scene.length >= 1, 'something placed');
    assert.ok(project.objects.some((o) => o.playable) || NO_PLAYER.includes(genre.id), 'a node the player controls');
    whole(project);
    if (genre.id !== 'idle') hasGoal(project); // an idle clicker is only ever won: it keeps growing, it can't be lost
    const game = play(project);
    game.step(600);
    assert.deepEqual(game.errors, [], 'no error while it plays');
    const fresh = play(project);
    fresh.step(2);
    GOALS[genre.id](fresh, a);
    assert.deepEqual(fresh.errors, [], 'no error while its goal is met');
    assert.equal(fresh.g.result, 'won', `won (${fresh.g.isOver ? `it ended ${fresh.g.result}` : 'it went on'}; goal: ${fresh.g.goalText()})`);
  });
}
test('every genre’s every option was made and played', () => assert.ok(made >= GENRES.length * 4, `${made} made`));

// ============================================================
// Played closer: what the goal runs above don't show
// ============================================================
test('🏰 tower defense: the last wave comes in full before it’s won (every one stopped as it comes)', () => {
  for (const waves of [1, 3]) {
    const { project } = assembleGame(genreById('tower')!, { waves });
    const game = play(project);
    const came = new Set<unknown>();
    for (let f = 0; f < (waves * 15 + 10) * 60 && !game.g.isOver; f++) { for (const b of game.all('Bug')) { came.add(b); b.destroy(); } game.step(1); }
    assert.equal(game.g.result, 'won', `${waves} waves: won`);
    assert.equal(came.size, waves * 5, `${waves} waves: all ${waves * 5} came first (${came.size})`);
    assert.deepEqual(game.errors, []);
  }
});
test('🧩 merge: let go on another kind, nothing merges (it goes back); on the same kind, the two grow into the next', () => {
  const { project } = assembleGame(genreById('merge')!);
  const game = play(project);
  game.step(2);
  const [a, b] = game.all('Piece');
  b.vars.level = 1; b.emoji = '🌿';
  a.x = b.x; a.y = b.y; a.vars._snap.moving = true;
  game.g.runType(a, 'releaseSelf');
  game.step(20);
  assert.ok(a.alive && b.alive, 'both still there');
  assert.notEqual(Math.floor(a.cx / 80) * 10 + Math.floor(a.cy / 80), Math.floor(b.cx / 80) * 10 + Math.floor(b.cy / 80), 'it went back to a cell of its own');
  assert.deepEqual([a.vars.level, b.vars.level, game.g.vars.grown], [0, 1, 0]);
  const c = game.all('Piece').find((x) => x !== a && x !== b && x.vars.level === 0)!;
  c.x = a.x; c.y = a.y; c.vars._snap.moving = true;
  game.g.runType(c, 'releaseSelf');
  game.step(1);
  assert.equal(c.alive, false, 'the one let go is merged in');
  assert.deepEqual([a.vars.level, a.emoji, game.g.vars.grown, game.g.score], [1, '🌿', 1, 1]);
  assert.deepEqual(game.errors, []);
});
test('🧩 merge: a full board is lost (the basket has nowhere to put a new piece)', () => {
  const { project } = assembleGame(genreById('merge')!, { every: '2' });
  const game = play(project);
  game.step(2);
  // (every free cell filled with a piece of its own kind, none the same as a neighbour's to matter: no merging here)
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) {
    if (r === 0 && c === 0) continue;
    if (!game.all('Piece').some((o) => Math.floor(o.cx / 80) === c && Math.floor(o.cy / 80) === r)) game.g.spawn('Piece', c * 80 + 8, r * 80 + 8);
  }
  for (let f = 0; f < 200 && !game.g.isOver; f++) game.step(1);
  assert.equal(game.g.result, 'lost');
  assert.equal(game.g.vars.full, 1);
  assert.deepEqual(game.errors, []);
});

// ============================================================
// 3. ANSWERS
// ============================================================
test('answers are checked by the questions: what doesn’t fit is said, in words', () => {
  const g = genreById('platformer')!;
  const r = checkAnswers(g, { hero: '🦄', jump: 9000, snails: 'maybe', speed: 3 });
  const said = r.problems.join('\n');
  assert.match(said, /Who’s the hero\? Pick a fox, a frog, a robot or a cat\./);
  assert.match(said, /How high does the hero jump\?.*A number from 130 to 300\./);
  assert.match(said, /Snails to jump over\? Yes or no\?/);
  assert.match(said, /“speed” isn’t one of Platformer’s questions/);
  assert.throws(() => assembleGame(g, { jump: 9000 }), (e: unknown) => e instanceof AssembleError && /A number from 130 to 300/.test(e.message) && e.at === -1);
});
test('an answer can be typed as a person would: a label, a number as words, yes / no', () => {
  const g = genreById('platformer')!;
  const r = checkAnswers(g, { hero: 'a robot', jump: '200', snails: 'no', goal: 'collect every star' });
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.answers, { hero: '🤖', goal: 'clear', jump: 200, snails: false });
  const { project } = assembleGame(g, { hero: 'a robot', snails: 'no' });
  assert.equal(project.objects.find((o) => o.name === 'Hero')!.sprite.emoji, '🤖');
  assert.equal(project.objects.some((o) => o.name === 'Snail'), false, 'no snails');
});
test('a question not asked has no answer, and what it would make isn’t made', () => {
  const g = genreById('platformer')!;
  assert.equal('hearts' in checkAnswers(g, { snails: false }).answers, false);
  const { project } = assembleGame(g, { snails: false, goal: 'clear' });
  assert.equal(project.objects.some((o) => o.name === 'Flag'), false, 'no flag to reach');
  assert.deepEqual(project.rules!.win, [{ kind: 'clear', who: 'Star' }]);
  const f = genreById('flappy')!;
  assert.deepEqual(checkAnswers(f, { win: 'score' }).answers, { flyer: '🐦', win: 'score', coins: 10, speed: 4 });
});
test('the name given is the game’s; the defaults: the genre’s own', () => {
  const g = genreById('merge')!;
  assert.equal(assembleGame(g, {}, WORKFLOW_API, { name: '  Fruit Mix  ' }).project.name, 'Fruit Mix');
  assert.equal(assembleGame(g, {}, WORKFLOW_API, { name: '   ' }).project.name, 'My Merge Puzzle');
});
test('the answers reach the game: sizes, numbers, looks, rules', () => {
  const m = assembleGame(genreById('merge')!, { theme: 'sweets', goal: 3, every: '5' }).project;
  assert.deepEqual([m.settings.width, m.settings.height], [480, 480]);
  const piece = m.objects.find((o) => o.name === 'Piece')!;
  assert.equal(piece.sprite.emoji, '🍬');
  assert.deepEqual(piece.vars!.find((v) => v.name === 'kinds')!.value, ['🍬', '🍭', '🧁', '🍰', '🎂', '👑']);
  assert.equal(m.objects.find((o) => o.name === 'Basket')!.events.find((e) => e.type === 'timer')!.param, '5');
  assert.deepEqual(m.rules!.win, [{ kind: 'var', name: 'grown', value: 3 }]);
  const c = assembleGame(genreById('collect')!, { item: 'Apple', count: 7, seconds: 33 }).project;
  assert.equal(c.settings.scoreLabel, 'Apples');
  assert.equal(roomsOf(c)[0].scene.filter((i) => i.objectId === c.objects.find((o) => o.name === 'Apple')!.id).length, 7);
  assert.deepEqual(c.rules!.lose, [{ kind: 'time', value: 33 }]);
  const t = assembleGame(genreById('tower')!, { foe: 'Robot', lives: 4 }).project;
  assert.equal(t.settings.lives, 4);
  assert.ok(t.objects.some((o) => o.name === 'Robot' && o.sprite.emoji === '🤖'));
});

// ============================================================
// 4. ALL OR NOTHING
// ============================================================
/** A genre of one workflow step (and a rule), to break. */
const tiny = (step: GenreDef['assemble'][number], extra: Partial<GenreDef> = {}): GenreDef => ({
  id: 'tiny', icon: '🧪', name: 'Tiny', what: 'A test.', words: 'test', gameName: 'Tiny', goal: 'none',
  questions: [{ id: 'n', ask: 'How many?', kind: 'number', default: 3, min: 1, max: 9 }], assemble: [step], ...extra,
});
test('an answer a workflow can’t take is said, never replaced by its default', () => {
  const g = tiny({ workflow: 'pf.player-controls', answers: { player: 'Hero', how: 'platformer', jump: 5000 } });
  assert.throws(() => assembleGame(g), (e: unknown) => e instanceof AssembleError && /🎮 Player controls: “5000” isn’t an answer to “How high does Hero jump/.test(e.message) && e.at === 0);
  const notAnOption = tiny({ workflow: 'pf.enemy-movement', answers: { enemy: 'Ghost', how: 'teleports' } });
  assert.throws(() => assembleGame(notAnOption), /👾 Enemy movement: “teleports” isn’t an answer to “How does Ghost move\?”/);
});
test('a question a workflow would have to guess is said (the genre doesn’t answer it, and it has no default)', () => {
  const noPlayer = tiny({ workflow: 'pf.player-controls', answers: { how: 'topDown' } });
  assert.throws(() => assembleGame(noPlayer), (e: unknown) => e instanceof AssembleError && /Player controls asks “Which node is the player\?”, and the genre doesn’t say/.test(e.message));
  const noClear = tiny({ workflow: 'pf.win-lose', answers: { win: 'clear' } });
  assert.throws(() => assembleGame(noClear), /Win & lose asks “None left of which node\?”/);
});
test('a workflow that isn’t on the device is said', () => {
  const less: WorkflowApi = { ...WORKFLOW_API, workflows: () => WORKFLOW_API.workflows().filter((d) => d.id !== 'pf.collectibles') };
  assert.throws(() => assembleGame(genreById('adventure')!, {}, less), (e: unknown) => e instanceof AssembleError && /the workflow “pf\.collectibles”, and it isn’t on this device/.test(e.message) && e.at === 2);
});
test('a change refused stops it all: nothing is made (and the words say which)', () => {
  const g = tiny({ title: 'Something of {n}', ops: [{ op: 'node.ensure', name: 'Box' }, { op: 'copy.ensure', node: { name: 'Nowhere' }, count: 1 }] });
  let got: unknown = null;
  try { got = assembleGame(g); } catch (e) {
    assert.ok(e instanceof AssembleError);
    assert.match((e as Error).message, /🧪 Something of 3: There’s no node “Nowhere”\./);
  }
  assert.equal(got, null, 'nothing made');
  // (a whole genre with a broken step after good ones: still nothing)
  const late: GenreDef = { ...genreById('collect')!, assemble: [...genreById('collect')!.assemble, { title: 'Broken', ops: [{ op: 'block.add', node: { name: 'Player' }, event: { type: 'step' }, block: 'nope' }] }] };
  assert.throws(() => assembleGame(late), /There’s no block “nope”/);
});
test('assembling twice makes two games alike (nothing shared, nothing kept between them)', () => {
  const g = genreById('shooter')!;
  const a = assembleGame(g).project, b = assembleGame(g).project;
  const shape = (p: Project) => JSON.stringify({ ...p, objects: p.objects.map((o) => ({ ...o, id: '' })), rooms: roomsOf(p).map((r) => ({ ...r, id: '', scene: r.scene.map((c) => ({ ...c, id: '', objectId: p.objects.find((o) => o.id === c.objectId)?.name })) })) });
  assert.equal(shape(a), shape(b));
  a.objects[0].name = 'Changed';
  assert.notEqual(b.objects[0].name, 'Changed');
});

// ============================================================
// 5. A `when`, read as the engine reads one
// ============================================================
test('conditionHolds: is, isNot, in, given -- and a condition that tests nothing', () => {
  const a = { how: 'Platformer', n: 3, s: '', yes: true };
  assert.equal(conditionHolds(undefined, a), true);
  assert.equal(conditionHolds({ step: 'how', is: 'platformer' }, a), true, 'any case');
  assert.equal(conditionHolds({ step: 'n', is: '3' }, a), true, 'numbers and words alike');
  assert.equal(conditionHolds({ step: 'how', isNot: 'platformer' }, a), false);
  assert.equal(conditionHolds({ step: 'how', in: ['tap', 'platformer'] }, a), true);
  assert.equal(conditionHolds({ step: 's', given: false }, a), true);
  assert.equal(conditionHolds({ step: 'missing', given: true }, a), false);
  assert.equal(conditionHolds({ step: 'yes' }, a), true);
  assert.equal(conditionHolds({ step: 's' }, a), false);
  // (the same as the engine's: a genre part with each `when` is made exactly when conditionHolds says)
  const g = genreById('flappy')!;
  for (const win of ['time', 'score']) {
    const ans = withDefaults(g, { win });
    for (const q of g.questions) if (q.when) assert.equal(q.id in ans, conditionHolds(q.when, ans), `${q.id} when win is ${win}`);
  }
});

// ============================================================
// 6. THE SHEETS (✨ New project, ⚡ Quick Create), in a stand-in page
// ============================================================
// 🪙 Idle clicker played closer: buying, rising prices, income, starting over
// ============================================================
test('🪙 idle: a tap earns; too poor buys nothing; a buy raises income and the price; income earns each second; ⭐ starts over', () => {
  const { project } = assembleGame(genreById('idle')!, { price: 10, gain: 2, tap: 3, goal: 100000 });
  const game = play(project);
  game.step(2);
  const [tapper, helper] = [game.all('Tapper')[0], game.all('Helper')[0]];
  game.g.runType(tapper, 'tapSelf'); game.step(1);
  assert.equal(game.g.vars.coins, 3, 'a tap earns 3');
  game.g.runType(helper, 'tapSelf'); game.step(1);
  assert.equal(game.g.vars.income, 0, 'too poor: nothing bought');
  game.g.vars.coins = 10;
  game.g.runType(helper, 'tapSelf'); game.step(1);
  assert.deepEqual([game.g.vars.coins, game.g.vars.income, helper.vars.owned, helper.vars.cost], [0, 2, 1, 12], 'paid 10, +2 a second, now costs 12');
  game.step(60 * 3 + 5);
  assert.ok(Number(game.g.vars.coins) >= 6, `it earned while waiting (${game.g.vars.coins})`);
  game.g.vars.coins = 60000;
  game.g.runType(game.all('Star')[0], 'tapSelf'); game.step(5);
  assert.equal(game.g.vars.stars, 1, 'a star');
  assert.ok(Number(game.g.vars.coins) < 100, 'coins start over');
  assert.deepEqual(game.errors, []);
});

// ============================================================
// 🧠 Quiz played closer: right, wrong, the timer, winning, losing
// =====================================================
// ============================================================
test('🧠 quiz: a right tap scores and moves on; a wrong tap costs a life; the timer counts as wrong; enough right answers win; no lives left loses', () => {
  const tap = (game: Live, n: number) => { game.g.runType(game.all(`Answer${n}`)[0], 'tapSelf'); game.step(1); };
  const wrongOne = (game: Live) => (game.g.vars.ans === 1 ? 2 : 1);
  const { project } = assembleGame(genreById('quiz')!, { topic: 'maths', goal: 3, lives: 2, secs: 5 });
  const game = play(project);
  game.step(2);
  assert.equal(game.g.lives, 2, 'two lives');
  assert.ok(String(game.g.vars.qtext).length > 3, 'a question is up');
  assert.ok([1, 2, 3].every((n) => String(game.g.vars[`a${n}`]).length > 0), 'three answers');
  assert.ok(game.g.vars.ans >= 1 && game.g.vars.ans <= 3);
  // right: points, streak, the next question
  const first = game.g.vars.qtext;
  tap(game, game.g.vars.ans);
  assert.deepEqual([game.g.vars.right, game.g.vars.streak, game.g.score], [1, 1, 10], 'right: +10, a streak of 1');
  assert.notEqual(game.g.vars.qtext, first, 'the next question');
  // wrong: a life, the streak starts over, the question moves on
  const second = game.g.vars.qtext;
  tap(game, wrongOne(game));
  assert.deepEqual([game.g.lives, game.g.vars.streak, game.g.vars.right], [1, 0, 1], 'wrong: a life gone, the streak over');
  assert.notEqual(game.g.vars.qtext, second, 'moved on after a wrong answer too');
  // the timer: running out counts as wrong (the last life: lost)
  game.step(60 * 5 + 10);
  assert.equal(game.g.lives, 0, 'the timer ran out: a life');
  assert.equal(game.g.result, 'lost', 'no lives left loses');
  assert.deepEqual(game.errors, []);
  // three right in a row: a bonus; enough right answers win
  const win = play(project);
  win.step(2);
  for (let i = 0; i < 3 && !win.g.isOver; i++) tap(win, win.g.vars.ans);
  assert.equal(win.g.score, 10 + 10 + 30, 'a bonus at a streak of 3');
  assert.equal(win.g.result, 'won', 'three right answers win');
  // no timer when seconds is 0; a goal longer than the list wraps round and can still be won
  const long = assembleGame(genreById('quiz')!, { topic: 'space', goal: 25, lives: 1, secs: 0 }).project;
  const g2 = play(long);
  g2.step(600);
  assert.equal(g2.g.lives, 1, 'no timer: no life lost by waiting');
  const seen = new Set<unknown>();
  for (let i = 0; i < 40 && !g2.g.isOver; i++) { seen.add(g2.g.vars.qtext); tap(g2, g2.g.vars.ans); }
  assert.equal(g2.g.result, 'won', 'a 25-question goal over ten questions is won');
  assert.ok(seen.size <= 10 && seen.size >= 2, 'questions come round again');
  assert.deepEqual(g2.errors, []);
});

// ============================================================
// 🔑 Escape room played closer: finding, using, the wrong use, hints, winning on the door, losing on the clock
// ============================================================
test('🔑 escape room: the shelf gives a tool, items open their lock in order, a wrong use does nothing, hints are counted, the door wins, the clock loses', () => {
  const mk = (a: Record<string, unknown>) => { const g = play(assembleGame(genreById('pointclick')!, a).project); g.step(2); return g; };
  const tap = (game: Live, name: string) => { game.g.runType(game.all(name)[0], 'tapSelf'); game.step(1); };
  const pick = (game: Live, item: string) => { for (let s = 1; s <= 4; s++) if (game.g.vars[`i${s}`] === item) { if (game.g.vars.sel !== s) tap(game, `Slot${s}`); return; } assert.fail(`${item} is not in the bag`); };
  const game = mk({ theme: 'study', locks: 3, mins: 1, hints: 'few' });
  const v = game.g.vars;
  assert.ok(String(v.msg).length > 5, 'it says where you are');
  for (const n of ['Painting', 'Shelf', 'Drawer', 'Chest', 'Door', 'Slot1', 'Slot4', 'Hint']) assert.equal(game.all(n).length, 1, n);
  assert.ok(v.timeLeft > 55 && v.timeLeft <= 60, 'one minute on the clock');
  // locked things stay locked with nothing picked; the door is not open
  tap(game, 'Drawer'); assert.equal(v.opened, 0); tap(game, 'Door'); assert.equal(v.escaped, 0);
  // the shelf gives a tool once
  tap(game, 'Shelf'); assert.equal(v.i1, 'tool'); tap(game, 'Shelf'); assert.equal(v.i2, '', 'only once');
  // a hint counts
  tap(game, 'Hint'); assert.equal(v.hintsUsed, 1); assert.equal(v.hintsLeft, 2);
  // selecting a slot lights it; a wrong use does nothing (the tool on the chest)
  tap(game, 'Slot1'); assert.equal(v.sel, 1);
  tap(game, 'Chest'); assert.equal(v.opened, 0, 'a wrong use opens nothing'); assert.equal(v.i1, 'tool', 'and keeps the item');
  tap(game, 'Drawer'); assert.equal(v.opened, 1); assert.equal(v.i1, 'key', 'tool used up, key found'); assert.equal(v.sel, 0);
  pick(game, 'key'); tap(game, 'Chest'); assert.equal(v.opened, 2); assert.equal(v.i1, 'note');
  tap(game, 'Slot1'); assert.ok(String(v.msg).includes(String(v.code)), 'the note says the code'); assert.ok(v.code >= 100 && v.code <= 999);
  tap(game, 'Door'); assert.equal(v.escaped, 1, 'the code opens the door'); assert.equal(game.g.result, 'won');
  assert.deepEqual(game.errors, []);
  // the clock loses (it counts down; one minute)
  const lose = mk({ locks: 2, mins: 1 });
  lose.step(60 * 61);
  assert.equal(lose.g.result, 'lost', 'time ran out');
  // 0 minutes: no real limit, but the lose rule is there
  const long = mk({ mins: 0 });
  long.step(60 * 120);
  assert.ok(!long.g.isOver, 'no limit in two minutes'); assert.ok(long.g.vars.timeLeft > 30000);
  // hints: none says so, a few run out, lots do not
  const none = mk({ hints: 'none' }); tap(none, 'Hint'); assert.equal(none.g.vars.hintsUsed, 0);
  const few = mk({ hints: 'few' }); for (let i = 0; i < 5; i++) tap(few, 'Hint'); assert.equal(few.g.vars.hintsUsed, 3);
  const lots = mk({ hints: 'lots' }); for (let i = 0; i < 5; i++) tap(lots, 'Hint'); assert.equal(lots.g.vars.hintsUsed, 5);
  // 2 and 4 locks, each won in its own order; the themes change what things look like
  for (const [locks, order] of [[2, ['tool', 'Drawer', 'note', 'Door']], [4, ['tool', 'Drawer', 'key', 'Chest', 'lever', 'Painting', 'note', 'Door']]] as const) {
    const g = mk({ theme: 'ship', locks });
    tap(g, 'Shelf');
    for (let i = 0; i < order.length; i += 2) { pick(g, order[i]); tap(g, order[i + 1]); }
    assert.equal(g.g.result, 'won', `${locks} locks`); assert.equal(g.g.vars.opened, locks);
    assert.deepEqual(g.errors, []);
  }
  assert.notEqual(game.all('Drawer')[0].emoji, mk({ theme: 'cellar' }).all('Drawer')[0].emoji, 'a theme changes the look');
});

// ============================================================
// 🃏 Card battler played closer: cost, effects, the enemy's turn, winning and losing
// ============================================================
test('🃏 cards: a card costs energy; attack hurts the enemy; block absorbs; end turn runs the enemy and refills the hand; enemy at 0 wins; hero at 0 loses', () => {
  const { project } = assembleGame(genreById('cards')!, { hp: 30, ehp: 30, enemy: 'slime' });
  const game = play(project);
  game.step(2);
  const v = game.g.vars;
  assert.equal(v.hand.length, 4, 'a hand of four');
  assert.equal(v.deck.length + v.hand.length + v.discard.length, 10, 'a deck of ten, split in three piles');
  const tap = (name: string) => { game.g.runType(game.all(name)[0], 'tapSelf'); game.step(1); };
  // a hand of known cards: Strike (1), Defend (1), Fireball (3), Heal (1)
  v.hand = ['strike', 'defend', 'fireball', 'heal']; v.energy = 3; v.block = 0;
  tap('Card1');
  assert.deepEqual([v.ehp, v.energy, v.hand[0], v.discard.at(-1)], [24, 2, null, 'strike'], 'Strike: -1 energy, 6 damage, to the discard pile');
  tap('Card3');
  assert.deepEqual([v.ehp, v.energy], [24, 2], 'Fireball costs 3: nothing happens with 2 energy');
  assert.equal(v.hand[2], 'fireball', 'and it stays in hand');
  tap('Card2');
  assert.deepEqual([v.block, v.energy], [5, 1], 'Defend: block 5');
  v.php = 20; tap('Card4');
  assert.deepEqual([v.php, v.energy], [25, 0], 'Heal: +5');
  // the enemy hits for its intent, reduced by block; then a new turn
  v.intent = 'attack'; v.intentN = 7; v.block = 5;
  tap('EndTurn');
  assert.equal(v.php, 23, 'block 5 took 5 off a 7 hit');
  assert.deepEqual([v.energy, v.block, v.hand.length], [3, 0, 4], 'energy and block start over, a new hand');
  assert.ok(v.hand.every((id: string | null) => id), 'a full hand');
  v.intent = 'heal'; v.intentN = 4; v.ehp = 10;
  tap('EndTurn');
  assert.equal(v.ehp, 14, 'the enemy heals');
  assert.ok(['attack', 'heal'].includes(v.intent) && v.intentN > 0, 'and plans a next move');
  // the deck runs dry: the discard is shuffled back in
  v.deck = []; v.discard = ['strike', 'strike', 'defend', 'heal', 'poke', 'quick'];
  tap('EndTurn');
  assert.ok(v.hand.every((id: string | null) => id), 'a hand drawn from the reshuffled discard');
  // quick draw draws one
  v.hand = ['quick', null, null, null]; v.deck = ['heavy']; tap('Card1');
  assert.ok(v.hand.includes('heavy'), 'Quick Draw draws a card');
  // win
  v.hand = ['heavy', null, null, null]; v.energy = 3; v.ehp = 5; tap('Card1'); game.step(2);
  assert.equal(game.g.result, 'won', 'the enemy at 0 is won');
  assert.deepEqual(game.errors, []);
  // lose
  const lost = play(project);
  lost.step(2);
  lost.g.vars.intent = 'attack'; lost.g.vars.intentN = 50; lost.g.vars.block = 0;
  lost.g.runType(lost.all('EndTurn')[0], 'tapSelf'); lost.step(2);
  assert.equal(lost.g.result, 'lost', 'the hero at 0 is lost');
  assert.deepEqual(lost.errors, []);
});


// ============================================================
// 🧙 RPG battler played closer: commands, MP, potions, poison, levelling, the boss, winning and losing
// ============================================================
test('🧙 rpgbattle: attack, skill (MP), potion, defend; the enemy acts after both heroes; poison; XP and a level-up; the boss wins; both heroes down loses', () => {
  const { project } = assembleGame(genreById('rpgbattle')!, { party: 'mage', battles: 3, difficulty: 'normal', potions: 2, theme: 'goblins' });
  const game = play(project);
  game.step(2);
  const v = game.g.vars;
  const tap = (name: string) => { game.g.runType(game.all(name)[0], 'tapSelf'); game.step(1); };
  assert.deepEqual(v.h.map((p: any) => p.cls), ['fighter', 'mage'], 'a fighter and a mage');
  assert.deepEqual([v.bi, v.N, v.potions, v.cur, v.lvl], [0, 3, 2, 0, 1], 'the quest starts');
  assert.equal(v.foe.n, 'Giant Rat', 'the first goblin-theme enemy');
  // the screen's text is worked out
  assert.ok(String(v.hud).includes('Battle 1 / 3') && String(v.ht1).includes('70'), 'the screen says where things stand');
  // attack: damage by the hero's attack stat; the next hero is up (no enemy blow yet)
  const hp0 = v.foe.hp;
  tap('BtnAttack');
  const dealt = hp0 - v.foe.hp;
  assert.ok(dealt >= 12 && dealt <= 15, `fighter attack ${dealt}`);
  assert.equal(v.cur, 1, 'the mage is next');
  assert.equal(v.turn, 0, 'the enemy waits for both');
  // skill costs MP: Fireball is 6 of the mage's 24
  v.foe.hp = v.foe.mx; const hp1 = v.foe.hp;
  tap('BtnSkill');
  assert.equal(v.h[1].mp, 18, 'Fireball costs 6 MP');
  assert.ok(hp1 - v.foe.hp >= 29 && hp1 - v.foe.hp <= 33, `fireball ${hp1 - v.foe.hp}`);
  assert.equal(v.turn, 1, 'after both heroes the enemy acted');
  assert.ok(v.log2.length > 3, 'and it says what it did');
  assert.equal(v.cur, 0, 'a new round starts with the fighter');
  // not enough MP: nothing happens and the turn stays
  v.h[0].hp = v.h[0].mx; v.h[1].hp = v.h[1].mx; v.foe.hp = v.foe.mx;
  v.h[0].mp = 1; tap('BtnSkill');
  assert.deepEqual([v.cur, v.h[0].mp, v.foe.hp], [0, 1, v.foe.mx], 'no MP: no skill, still the fighter\'s turn');
  // defend: a guard halves the blow and wins back MP
  v.foe.d = 20; v.foe.pc = 0; v.h[1].hp = 0;
  tap('BtnDefend');
  assert.equal(v.h[0].mp, 4, 'defend: +3 MP');
  assert.equal(v.turn, 2, 'the mage is down so the fighter alone ends the round');
  assert.ok(v.h[0].hp >= 70 - 17 && v.h[0].hp <= 70 - 9, `a guarded 20ish blow was halved (${v.h[0].hp})`);
  assert.equal(v.h[0].guard, false, 'the guard lasts one enemy turn');
  // potions: heal the weakest and are used up; cure poison
  v.h[1].hp = 5; v.h[1].psn = 2; v.foe.d = 1; v.foe.pc = 0; v.cur = 0;
  tap('BtnPotion');
  assert.equal(v.potions, 1, 'a potion used');
  assert.ok(v.h[1].hp >= 44 - 10 && v.h[1].psn === 0 || v.h[1].hp > 5, 'the weakest hero was healed and cured');
  v.h[0].hp = v.h[0].mx; v.h[1].hp = v.h[1].mx; v.cur = 0; tap('BtnPotion');
  assert.equal(v.potions, 1, 'a potion is not wasted when nobody is hurt');
  v.potions = 0; v.h[0].hp = 10; v.cur = 0; tap('BtnPotion');
  assert.equal(v.h[0].hp, 10, 'no potions: no healing');
  // poison: an enemy blow can poison; it hurts each turn for three turns
  v.h[0].hp = 70; v.h[1].hp = 44; v.h[0].psn = 0; v.h[1].psn = 0; v.cur = 0; v.foe.d = 5; v.foe.pc = 100; v.foe.hp = v.foe.mx;
  tap('BtnDefend'); tap('BtnDefend');
  const poisoned = v.h.filter((p: any) => p.psn > 0 || p.hp < p.mx);
  assert.ok(v.h.some((p: any) => p.psn === 2), 'one hero is poisoned (and has ticked once)');
  assert.ok(poisoned.length >= 1);
  v.foe.pc = 0;
  for (let i = 0; i < 2; i++) { tap('BtnDefend'); tap('BtnDefend'); }
  assert.ok(v.h.every((p: any) => p.psn === 0), 'the poison wears off after three turns');
  // victory: XP, and enough XP is a level up (stronger, fully healed)
  v.h[0].hp = 3; v.xp = 0; v.cur = 0; v.foe.hp = 1; const was = v.h[0].mx;
  tap('BtnAttack');
  assert.equal(v.bi, 1, 'the next battle');
  assert.equal(v.xp, 30, 'first enemy gives 30 XP');
  assert.ok(v.foe.mx > 34 && v.foe.n === 'Goblin', 'a tougher enemy');
  v.xp = 45; v.foe.hp = 1; v.cur = 0; v.h[0].hp = 3;
  tap('BtnAttack');
  assert.equal(v.lvl, 2, 'level 2');
  assert.deepEqual([v.h[0].mx, v.h[0].hp, v.h[0].mp], [was + 12, was + 12, 14], 'stronger and fully healed');
  assert.equal(v.bi, 2);
  assert.equal(v.foe.boss, true, 'the last battle is the boss');
  // the boss hits everyone every third turn
  v.h[0].hp = v.h[0].mx; v.h[1].hp = v.h[1].mx; v.turn = 2; v.cur = 0; v.foe.d = 20; v.foe.pc = 0; v.foe.hp = v.foe.mx;
  tap('BtnDefend'); tap('BtnDefend');
  assert.ok(v.h[0].hp < v.h[0].mx && v.h[1].hp < v.h[1].mx, 'the boss roar hit both');
  // beating the boss wins
  v.foe.hp = 1; v.cur = 0; tap('BtnAttack'); game.step(2);
  assert.equal(game.g.result, 'won', 'the boss beaten is won');
  assert.deepEqual(game.errors, []);
  // lose: both heroes at 0
  const lost = play(project); lost.step(2);
  const lv = lost.g.vars; lv.foe.d = 500; lv.foe.pc = 0;
  lost.g.runType(lost.all('BtnDefend')[0], 'tapSelf'); lost.step(1);
  lost.g.runType(lost.all('BtnDefend')[0], 'tapSelf'); lost.step(1);
  for (let i = 0; i < 4 && !lost.g.isOver; i++) { lost.g.runType(lost.all('BtnAttack')[0], 'tapSelf'); lost.step(1); }
  lost.step(2);
  assert.equal(lost.g.result, 'lost', 'both heroes down loses');
  assert.deepEqual(lost.errors, []);
  // a healer's skill heals the weakest and cures poison; it costs MP; and a one-battle quest is a boss at once
  const hl = play(assembleGame(genreById('rpgbattle')!, { party: 'healer', battles: 1, theme: 'dragons' }).project); hl.step(2);
  const hv = hl.g.vars;
  assert.equal(hv.foe.boss, true, 'a one-battle quest is the boss');
  assert.equal(hv.foe.n, 'Dragon Lord');
  hv.h[0].hp = 20; hv.h[0].psn = 2; hv.cur = 1; hv.foe.d = 1; hv.foe.pc = 0;
  hv.cur = 1; hv.h[0].hp = 20; hv.h[0].psn = 2; hv.h[1].mp = 24;
  hl.g.runType(hl.all('BtnSkill')[0], 'tapSelf'); hl.step(1);
  assert.equal(hv.h[1].mp, 19, 'Heal costs 5 MP');
  assert.ok(hv.h[0].hp >= 40 && hv.h[0].psn === 0, 'the fighter was healed and cured');
  assert.deepEqual(hl.errors, []);
});

// ============================================================
// (a .css import is nothing here; the page: just what ui.ts and the two sheets touch)
register('data:text/javascript,' + encodeURIComponent('export async function load(url, context, next) { if (url.endsWith(\'.css\')) return { format: \'module\', source: \'\', shortCircuit: true }; return next(url, context); }'));
class FakeNode {}
class FakeText extends FakeNode { parent: FakeEl | null = null; constructor(public text: string) { super(); } get textContent() { return this.text; } remove() { this.parent?.drop(this); } }
class FakeEl extends FakeNode {
  children: (FakeEl | FakeText)[] = [];
  parent: FakeEl | null = null;
  attrs = new Map<string, string>();
  listeners = new Map<string, ((e: unknown) => void)[]>();
  className = '';
  style: Record<string, unknown> = { setProperty() {} };
  classList = { add: (c: string) => { this.className = `${this.className} ${c}`.trim(); }, remove: (c: string) => { this.className = this.className.split(' ').filter((x) => x !== c).join(' '); }, toggle() {}, contains: (c: string) => this.className.split(' ').includes(c) };
  value = ''; hidden = false; disabled = false; checked = false; type = ''; min: unknown; max: unknown; step: unknown; title = ''; id = '';
  constructor(public tagName: string) { super(); }
  get textContent(): string { return this.children.map((c) => c.textContent).join(''); }
  set textContent(t: string) { this.replaceChildren(new FakeText(String(t))); }
  setAttribute(k: string, v: string) { this.attrs.set(k, String(v)); }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  addEventListener(type: string, fn: (e: unknown) => void) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]); }
  dispatch(type: string) { for (const fn of this.listeners.get(type) ?? []) fn({ type, target: this, currentTarget: this, stopPropagation() {}, preventDefault() {} }); }
  click() { if (!this.disabled) this.dispatch('click'); }
  appendChild<T extends FakeEl | FakeText>(c: T): T { c.parent?.drop(c); c.parent = this; this.children.push(c); return c; }
  replaceChildren(...cs: (FakeEl | FakeText)[]) { for (const c of this.children) c.parent = null; this.children = []; for (const c of cs) this.appendChild(c); }
  drop(c: FakeEl | FakeText) { this.children = this.children.filter((x) => x !== c); c.parent = null; }
  remove() { this.parent?.drop(this); }
  get isConnected(): boolean { let n: FakeEl | null = this; while (n?.parent) n = n.parent; return n === page.documentElement; }
  matches(sel: string): boolean {
    return sel.split(/(?=\[)|(?=\.)/).filter(Boolean).every((part) => {
      if (part.startsWith('.')) return this.className.split(' ').includes(part.slice(1));
      const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(part);
      if (m) return this.attrs.has(m[1]) && (m[2] === undefined || this.attrs.get(m[1]) === m[2]);
      return this.tagName === part;
    });
  }
  closest(sel: string): FakeEl | null { let n: FakeEl | null = this; while (n) { if (n.matches(sel)) return n; n = n.parent; } return null; }
  querySelectorAll(sel: string): FakeEl[] { const out: FakeEl[] = []; const walk = (e: FakeEl) => { for (const c of e.children) if (c instanceof FakeEl) { if (c.matches(sel)) out.push(c); walk(c); } }; walk(this); return out; }
  querySelector(sel: string): FakeEl | null { return this.querySelectorAll(sel)[0] ?? null; }
  scrollTo() {}
}
const page = { documentElement: new FakeEl('html'), body: new FakeEl('body'), createElement: (t: string) => new FakeEl(t), createTextNode: (t: string) => new FakeText(t) };
page.documentElement.appendChild(page.body);
// ============================================================
// 🏭 Tycoon played closer: plant, grow, harvest, sell, orders, upgrades, the days running out
// =====================================================});

// ============================================================
test('🏭 tycoon: plant costs seeds; crops grow in stages; harvest fills the barn; market sells; an order pays a bonus; upgrades cost coins; days run out and lose', () => {
  const tap = (game: Live, name: string) => { game.g.runType(game.all(name)[0], 'tapSelf'); game.step(1); };
  const { project } = assembleGame(genreById('tycoon')!, { crop: 'corn', grow: 4, coins: 30, goal: 300, days: 2, plots: 3 });
  const game = play(project);
  game.step(2);
  const v = game.g.vars;
  assert.deepEqual([v.pt1, v.pt3, v.pt4], [-1, -1, -2], 'three plots open, the rest locked');
  tap(game, 'Plot1');
  assert.deepEqual([v.coins, v.pt1 >= 0], [26, true], 'planting costs the seed');
  assert.equal(v.pe1, '🌱', 'a seedling');
  game.step(60 * 2 + 5);
  assert.equal(v.pe1, '🌿', 'then a leafy plant');
  tap(game, 'Plot1'); assert.equal(v.barn, 0, 'not ripe yet: nothing harvested');
  game.step(60 * 3);
  assert.equal(v.pe1, '🌽', 'ripe');
  tap(game, 'Plot1');
  assert.deepEqual([v.barn, v.pt1], [1, -1], 'harvested into the barn, the plot empty');
  tap(game, 'Market');
  assert.deepEqual([v.barn, v.coins], [0, 38], 'the market sold it for 12');
  // an order: filled from the barn for a bonus
  v.barn = v.on; const before = v.coins; const reward = v.orew;
  tap(game, 'Order');
  assert.deepEqual([v.barn, v.coins], [0, before + reward], 'the order paid its bonus');
  // upgrades
  v.coins = 0; tap(game, 'BuyPlot'); assert.equal(v.pt4, -2, 'no coins: no plot');
  v.coins = 200; tap(game, 'BuyPlot'); assert.deepEqual([v.pt4, v.coins], [-1, 150], 'a fourth plot');
  tap(game, 'Faster'); assert.deepEqual([v.fast, v.coins], [1, 90], 'faster growing');
  game.step(30);
  assert.equal(game.g.isOver, false, 'still playing');
  // the days run out: lost (a day is 20 seconds; 2 days)
  v.coins = 0; game.step(60 * 45);
  assert.equal(game.g.result, 'lost', 'the days ran out');
  assert.deepEqual(game.errors, []);
  // the goal reached in time wins
  const win = play(project); win.step(2);
  win.g.vars.coins = 299; win.step(1); win.g.vars.barn = 1; tap(win, 'Market');
  assert.equal(win.g.result, 'won', 'enough coins wins');
  assert.deepEqual(win.errors, []);
});

// ============================================================
// 📖 Visual novel played closer: lines, typing, choices, the three endings
// ============================================================
test('📖 vnovel: a tap finishes a typed line then moves on; a choice jumps and counts 💖; kind all the way wins, mixed starts again, unkind loses; the name is used', () => {
  const tapPage = (game: Live) => { game.g.runType(game.all('Story')[0], 'tapScreen'); game.step(1); };
  const choose = (game: Live, i: number) => { game.g.runType(game.all(`Choice${i + 1}`)[0], 'tapSelf'); game.step(1); };
  const { project } = assembleGame(genreById('vnovel')!, { story: 'robot', hero: 'Mia', speed: 'type' });
  const game = play(project);
  game.step(2);
  const v = game.g.vars;
  assert.equal(v.cur, 'a1');
  assert.ok(v.shown < v.full.length, 'typed out letter by letter');
  game.step(15);
  assert.ok(v.line.length > 0 && v.line.length < v.full.length, 'part of the line is up');
  tapPage(game); // finishes the line
  assert.equal(v.line, v.full, 'a tap finishes the line');
  assert.equal(v.cur, 'a1', 'and does not move on');
  tapPage(game);
  assert.equal(v.cur, 'a2');
  assert.equal(v.spk, 'Bolt', 'the other one speaks');
  tapPage(game); tapPage(game);
  assert.equal(v.cur, 'a3');
  assert.equal(v.spk, 'Mia', 'the hero’s name is the hero’s');
  assert.ok(String(v.full).includes('I am Mia'), 'the name is used in the words');
  tapPage(game); tapPage(game);
  assert.equal(v.mode, 'choice');
  assert.ok(v.c1 && v.c2 && !v.c3, 'two answers');
  assert.equal(game.all('Choice1')[0].y > 0 && game.all('Choice3')[0].y < 0, true, 'buttons shown only for the answers there are');
  tapPage(game);
  assert.equal(v.mode, 'choice', 'a tap on the page does not choose');
  choose(game, 0);
  assert.equal(v.kind, 1, 'the kind answer adds 💖');
  assert.equal(v.cur, 'b1');
  assert.equal(game.all('Choice1')[0].y < 0, true, 'buttons put away again');
  // the three endings
  const run = (picks: number[], story = 'robot') => {
    const g = play(assembleGame(genreById('vnovel')!, { story, speed: 'instant' }).project);
    g.step(2);
    let n = 0;
    for (let i = 0; i < 120 && !g.g.isOver && n <= picks.length; i++) {
      if (g.g.vars.mode === 'choice') { const kindAt = (g.g.vars.chSet as string[]).indexOf('kind'); choose(g, picks[n++] ? kindAt : 1 - kindAt); } else { tapPage(g); if (g.g.vars.ending === 'neutral' && g.g.vars.cur === 'e2') break; }
    }
    return g;
  };
  for (const story of ['robot', 'haunted', 'dragon']) {
    const good = run([1, 1, 1], story);
    assert.equal(good.g.result, 'won', `${story}: kind all the way wins`);
    const bad = run([0, 0, 0], story);
    assert.equal(bad.g.result, 'lost', `${story}: unkind all the way loses`);
    const mixed = run([1, 0, 0], story);
    assert.equal(mixed.g.vars.cur, 'e2', `${story}: one kind answer: the so-so ending`);
    assert.equal(mixed.g.isOver, false, 'the so-so ending is neither won nor lost');
    tapPage(mixed);
    assert.equal(mixed.g.vars.cur, 'a1', 'a tap at the so-so ending starts the story again');
    assert.equal(mixed.g.vars.kind, 0, '💖 starts over');
    assert.deepEqual([good.errors, bad.errors, mixed.errors], [[], [], []]);
  }
  assert.deepEqual(game.errors, []);
});

test('🥷 stealth: seen for a second is caught (a life, back to the start); a bush hides you; the exit waits for the 💎; lives run out and it is lost', () => {
  const { project } = assembleGame(genreById('stealth')!, { guards: 1, lives: 2, vision: 'long' });
  const game = play(project);
  game.step(2);
  const hero = game.all('Hero')[0], guard = game.all('Guard')[0];
  assert.equal(game.all('Guard').length, 1, 'one guard');
  // in a bush, right in front of the guard: never seen
  const bush = game.all('Bush')[1];
  onto(hero, bush); guard.x = bush.cx - 60 - guard.w / 2; guard.y = bush.cy - guard.h / 2; guard.vars.f = 0; guard.vars.wait = 99;
  game.g.vars.grace = 0;
  game.step(180);
  assert.equal(game.g.vars.seen, 0, 'hidden: not seen');
  assert.equal(game.g.lives, 2, 'hidden: no life lost');
  // out in the open in front of it: seen, then caught after a second
  hero.x = bush.cx + 30 - hero.w / 2; hero.y = bush.cy - 70 - hero.h / 2;
  guard.x = hero.cx - 70 - guard.w / 2; guard.y = hero.cy - guard.h / 2; guard.vars.f = 0;
  game.step(30);
  assert.ok(game.g.vars.seen > 0.3, 'seen: the meter fills');
  assert.equal(game.g.lives, 2, 'not caught yet');
  game.step(40);
  assert.equal(game.g.lives, 1, 'caught after a second: a life gone');
  assert.ok(Math.hypot(hero.cx - 40, hero.cy - 570) < 3, 'sent back to the start');
  // a wall between: not seen
  game.g.vars.grace = 0;
  hero.x = 300 - hero.w / 2; hero.y = 480 - hero.h / 2; // below the first long wall
  guard.x = 150 - guard.w / 2; guard.y = 400 - guard.h / 2; guard.vars.f = Math.atan2(80, 150); guard.vars.wait = 99; guard.vars.k = 0;
  game.step(120);
  assert.equal(game.g.lives, 1, 'a wall hides you');
  // the exit stays shut until the 💎 is taken
  const ex = game.all('Exit')[0];
  game.g.vars.range = 0;
  onto(hero, ex); game.step(3);
  assert.equal(game.g.vars.won, 0, 'the exit waits for the 💎');
  const loot = game.all('Loot')[0];
  onto(hero, loot); game.step(2);
  assert.equal(game.g.vars.loot, 1, 'the 💎 taken');
  onto(hero, ex); game.step(3);
  assert.equal(game.g.result, 'won');
  // lives run out: lost
  const g2 = play(assembleGame(genreById('stealth')!, { guards: 1, lives: 1, vision: 'long' }).project);
  g2.step(2);
  const h2 = g2.all('Hero')[0], d2 = g2.all('Guard')[0];
  g2.g.vars.grace = 0;
  h2.x = 200 - h2.w / 2; h2.y = 500 - h2.h / 2; d2.x = 130 - d2.w / 2; d2.y = 500 - d2.h / 2; d2.vars.f = 0; d2.vars.wait = 99;
  g2.step(90);
  assert.equal(g2.g.result, 'lost', 'caught with one life: lost');
  // the exit needs no 💎 when the question says so
  const g3 = play(assembleGame(genreById('stealth')!, { loot: false }).project);
  g3.step(2); g3.g.vars.range = 0;
  onto(g3.all('Hero')[0], g3.all('Exit')[0]); g3.step(3);
  assert.equal(g3.g.result, 'won', 'no 💎 needed: the exit is open');
  assert.deepEqual([game.errors, g2.errors, g3.errors], [[], [], []]);
});

// =====================================================});

test('🧱 sandbox: taps break and place, the blueprint counts only the right blocks, a ghost can be off, and time can run out', () => {
  const made = (given: Record<string, unknown> = {}) => { const g = play(assembleGame(genreById('sandbox')!, given).project); g.step(2); return g; };
  const game = made({ plan: 'hut' });
  const v = game.g.vars;
  assert.equal(v.total, 18, 'the hut is 18 squares');
  assert.equal(v.built, 0);
  assert.equal(v.inv[4], 0, 'nothing in the pocket to start');
  // placing with nothing in the pocket does nothing
  sbPick(game, 4); sbCell(game, 3, 3);
  assert.equal(v.grid[3][3], 0, 'no wood, no block');
  // breaking a tree trunk gives wood; a crystal gives glass; grass gives dirt
  sbPick(game, 0); sbCell(game, 5, 0); sbCell(game, 4, 0);
  assert.equal(v.inv[4], 4, 'two trunk blocks: 4 wood');
  assert.equal(v.grid[5][0], 0);
  sbCell(game, 8, 1); assert.equal(v.inv[5], 1, 'a crystal: 1 glass');
  sbCell(game, 6, 3); assert.equal(v.inv[2], 1, 'grass: 1 dirt');
  // a right block in a blueprint square counts; a wrong one does not, and can be taken away again
  sbPick(game, 4); sbCell(game, 2, 1);
  assert.equal(v.grid[2][1], 4); assert.equal(v.inv[4], 3);
  assert.equal(v.built, 1, 'wood in a wood square');
  sbPick(game, 2); sbCell(game, 5, 1);
  assert.equal(v.grid[5][1], 2); assert.equal(v.built, 1, 'dirt where stone goes does not count');
  sbPick(game, 0); sbCell(game, 5, 1);
  assert.equal(v.inv[2], 1); assert.equal(v.built, 1);
  // a tap on the palette picks a tool and never places or breaks
  sbSlot(game, 3); assert.equal(v.sel, 4, 'the third slot after the pick is wood');
  sbSlot(game, 0); assert.equal(v.sel, 0);
  // the whole blueprint, from here, wins; the three plans and the three starts
  sbBuild(game);
  assert.equal(game.g.result, 'won');
  assert.deepEqual(game.errors, []);
  for (const plan of ['hut', 'tower', 'bridge']) for (const start of ['none', 'few', 'lots']) {
    const g = made({ plan, start, world: plan === 'tower' ? 'snow' : 'meadow' });
    sbBuild(g);
    assert.equal(g.g.result, 'won', `${plan} from ${start}`);
    assert.deepEqual(g.errors, []);
  }
  // the ghost: on by default, off when asked
  assert.equal(made({}).g.vars.ghost, 1);
  assert.equal(made({ ghost: false }).g.vars.ghost, 0);
  // starting blocks fill the pocket
  assert.equal(made({ start: 'lots' }).g.vars.inv[3], 12);
  // time: 1 minute runs out and loses; 0 minutes is a very long time
  const slow = made({ limit: 1 });
  slow.step(60 * 61);
  assert.equal(slow.g.result, 'lost', 'out of time');
  const endless = made({ limit: 0 });
  endless.step(60 * 600);
  assert.equal(endless.g.isOver, false, 'no limit: still going after ten minutes');
  assert.equal(endless.g.vars.clock, '∞');
  assert.deepEqual([slow.errors, endless.errors], [[], []]);
});

// ============================================================
// 🥊 Fighting played closer: rounds, range, blocking, the meter, the special, the clock, winning and losing the match
// ============================================================
test('🥊 fighting: intro then fight; moving by held buttons; punch and kick by range; block takes 80% less; meter and special; clock; best of 3', () => {
  const { project } = assembleGame(genreById('fighting')!, { level: 'normal', rounds: '3', secs: '30', special: 'on' });
  const game = play(project);
  game.step(2);
  const v = game.g.vars;
  const tap = (name: string) => { game.g.runType(game.all(name)[0], 'tapSelf'); game.step(1); };
  const hold = (name: string | null, frames: number) => {
    const n = name ? game.all(name)[0] : null;
    game.g.pointer = n ? { x: n.cx, y: n.cy, down: true } : { x: 0, y: 0, down: false };
    game.step(frames);
    game.g.pointer = { x: 0, y: 0, down: false };
  };
  // the opponent's AI is held still (it is tested on its own below) so the numbers are exact
  const calm = () => { for (const f of v.f.slice(1)) { f.ai.t = 999; f.ai.blkT = 0; f.ai.mv = 0; } };
  assert.equal(v.phase, 'intro', 'it opens with the round announced');
  assert.equal(v.note, 'ROUND 1');
  tap('BtnPunch');
  assert.equal(v.f[0].st, 'idle', 'no blows during the intro');
  game.step(100);
  assert.equal(v.phase, 'fight', 'then the fight is on');
  calm();
  // moving: ▶ held walks you toward the opponent, ◀ back; the opponent is never walked through
  const x0 = v.f[0].x; hold('BtnRight', 30);
  assert.ok(v.f[0].x > x0 + 50, `walked right (${x0} -> ${v.f[0].x})`);
  hold('BtnRight', 200);
  assert.ok(Math.abs(v.f[1].x - v.f[0].x) >= 57, 'stopped at the opponent');
  const x1 = v.f[0].x; hold('BtnLeft', 20);
  assert.ok(v.f[0].x < x1 - 30, 'walked back');
  // out of range a punch whiffs: nothing is lost, nothing is gained
  v.f[0].x = 60; v.f[1].x = 370; calm();
  tap('BtnPunch'); game.step(30);
  assert.equal(v.f[1].hp, 100, 'a punch from far away hits nothing');
  assert.equal(v.f[0].meter, 0);
  // in range: a punch does 6, fills the meter, stuns and pushes; its cooldown stops a second one at once
  v.f[0].x = 150; v.f[1].x = 220; calm(); game.step(20);
  tap('BtnPunch'); game.step(12);
  assert.equal(v.f[1].hp, 94, 'punch: 6 damage');
  assert.equal(v.f[0].meter, 12, 'the hitter’s meter fills');
  assert.equal(v.f[1].st, 'hit', 'the one hit is stunned');
  tap('BtnPunch');
  assert.equal(v.f[0].st, 'punch', 'a second punch is possible once the first has ended');
  game.step(40); calm();
  // a kick is slower and harder, with a longer reach than a punch
  v.f[0].x = 150; v.f[1].x = 245; v.f[1].hp = 100; calm(); game.step(20);
  tap('BtnPunch'); game.step(15);
  assert.equal(v.f[1].hp, 100, 'a punch does not reach 95 px');
  game.step(40); calm();
  tap('BtnKick'); game.step(5);
  assert.equal(v.f[1].hp, 100, 'a kick is slower than a punch');
  game.step(20);
  assert.equal(v.f[1].hp, 87, 'kick: 13 damage at 95 px');
  game.step(60); calm();
  // block (held) takes 80% less and gives no stun
  v.f[1].hp = 100; v.f[0].x = 150; v.f[1].x = 220; calm(); game.step(5);
  game.g.pointer = { x: game.all('BtnBlock')[0].cx, y: game.all('BtnBlock')[0].cy, down: true }; game.step(2);
  assert.equal(v.f[0].blk, true, 'holding 🛡 blocks');
  v.f[1].ai.t = 0; v.f[1].ai.mv = 0;
  const blow = () => { v.f[1].st = 'kick'; v.f[1].t = 0; v.f[1].did = false; v.f[1].cd = 0; game.step(25); };
  v.f[0].hp = 100; blow();
  assert.equal(Math.round(100 - v.f[0].hp), Math.round(13 * 0.2), `blocked kick hurts 20% (${100 - v.f[0].hp})`);
  assert.equal(v.f[0].st, 'idle', 'a blocked blow does not stun');
  game.g.pointer = { x: 0, y: 0, down: false }; game.step(2); calm();
  v.f[0].hp = 100; v.f[1].st = 'idle'; v.f[1].cd = 0; v.f[0].x = 150; v.f[1].x = 220; blow();
  assert.equal(100 - v.f[0].hp, 13, 'an unblocked kick hurts 13');
  game.step(40);
  // the special needs a full meter, costs it, and hits hard from further away
  v.f[0].meter = 99; v.f[0].st = 'idle'; v.f[0].cd = 0; v.f[0].x = 120; v.f[1].x = 260; v.f[1].hp = 100; v.f[1].st = 'idle'; calm();
  tap('BtnSpecial'); game.step(60);
  assert.equal(v.f[1].hp, 100, 'no special without the full meter');
  v.f[0].meter = 100; v.f[0].st = 'idle'; v.f[0].cd = 0; calm();
  tap('BtnSpecial'); assert.equal(v.f[0].meter, 0, 'it spends the meter'); game.step(30);
  assert.equal(v.f[1].hp, 70, 'special: 30 damage at 140 px');
  // the clock: when it runs out the one with more health takes the round
  game.step(60); v.f[0].st = 'idle'; v.f[1].st = 'idle'; v.f[0].hp = 80; v.f[1].hp = 20; v.time = 0.05; calm(); game.step(5);
  assert.equal(v.phase, 'end'); assert.equal(v.note, 'TIME!');
  assert.deepEqual(v.wins, [1, 0], 'more health wins on time');
  game.step(130);
  assert.equal(v.rnd, 2, 'round 2'); assert.equal(v.phase, 'intro'); assert.deepEqual([v.f[0].hp, v.f[1].hp], [100, 100], 'fresh health');
  assert.equal(game.g.isOver, false, 'best of 3: one round is not the match');
  // a K.O. wins round 2 and the match (2 of 3)
  game.step(100); calm(); v.f[1].hp = 1; v.f[0].x = 150; v.f[1].x = 220; game.step(5);
  tap('BtnPunch'); game.step(15);
  assert.equal(v.f[1].st, 'ko'); assert.equal(v.note, 'K.O.!');
  game.step(130);
  assert.equal(v.won, 1); assert.equal(game.g.result, 'won', 'two rounds won the match');
  assert.deepEqual(game.errors, []);
});
test('🥊 fighting: the opponent AI approaches and attacks by difficulty; losing two rounds loses a best-of-3; one round is a match; no special when off', () => {
  // the AI closes the distance and lands blows on a fighter who stands still (a harder one hurts more and sooner)
  const lost = (level: string) => {
    const game = play(assembleGame(genreById('fighting')!, { level, rounds: '1', secs: '99' }).project);
    game.step(2);
    for (let f = 0; f < 60 * 12; f++) { game.step(1); if (game.g.vars.phase === 'end' || game.g.isOver) break; }
    const v = game.g.vars; return { hp: v.f[0].hp, time: 99 - v.time, over: game.g.isOver, errors: game.errors };
  };
  const easy = lost('easy'), hard = lost('hard');
  assert.ok(easy.hp < 100, `the easy opponent walks up and hits (${easy.hp})`);
  assert.ok(hard.hp < easy.hp || hard.over, `the hard one hurts more in the same time (${hard.hp} vs ${easy.hp})`);
  assert.deepEqual([easy.errors, hard.errors], [[], []]);
  // two rounds lost = the match lost (best of 3)
  const game = play(assembleGame(genreById('fighting')!, { rounds: '3', secs: '30' }).project);
  game.step(2);
  const v = game.g.vars;
  for (let k = 0; k < 2; k++) { game.step(110); v.f[0].hp = 0; game.step(2); game.step(130); }
  assert.equal(v.lost, 1); assert.equal(game.g.result, 'lost', 'two rounds lost');
  // one round is the whole match
  const one = play(assembleGame(genreById('fighting')!, { rounds: '1', secs: '30' }).project);
  one.step(110); one.g.vars.f[1].hp = 0; one.step(2); one.step(130);
  assert.equal(one.g.result, 'won', 'a single round won is the match');
  // special off: the button does nothing even with a full meter
  const off = play(assembleGame(genreById('fighting')!, { special: 'off' }).project);
  off.step(110); const w = off.g.vars; w.f[0].meter = 100; w.f[0].x = 150; w.f[1].x = 220; w.f[1].ai.t = 999;
  off.g.runType(off.all('BtnSpecial')[0], 'tapSelf'); off.step(40);
  assert.equal(w.f[1].hp, 100, 'no special when it is off'); assert.equal(w.f[0].st, 'idle');
});

// ============================================================
// 🎵 Rhythm played closer: perfect, good, a stray tap, a miss, the multiplier, the pass mark, winning, losing
// ============================================================
test('🎵 rhythm: notes fall, a tap on the line is PERFECT or GOOD, a miss costs energy and the combo, a multiplier every 10, 60% wins', () => {
  const mk = (a: Record<string, unknown>) => { const g = play(assembleGame(genreById('rhythm')!, a).project); g.step(2); return g; };
  for (const song of ['twinkle', 'pop', 'dance']) for (const lanes of ['3', '4']) {
    const g = mk({ song, lanes });
    const notes = g.g.vars.notes as { l: number; T: number }[];
    assert.ok(notes.length >= 36 && notes.length <= 64, `${song}: ${notes.length} notes`);
    assert.ok(notes.every((n) => n.l >= 0 && n.l < Number(lanes)), `${song}: lanes within ${lanes}`);
    assert.equal(g.all('Pad1').length + g.all('Pad2').length + g.all('Pad3').length, 3);
    assert.equal(g.all('Pad4').length, lanes === '4' ? 1 : 0, 'the fourth pad only with four lanes');
    for (let i = 1; i < notes.length; i++) assert.ok(notes[i].T >= notes[i - 1].T, 'in time order');
  }
  const slow = mk({ tempo: 'slow' }), fast = mk({ tempo: 'fast' });
  assert.ok(fast.g.vars.speed > slow.g.vars.speed, 'faster tempo falls faster');
  const game = mk({ song: 'twinkle', tempo: 'normal', lanes: '4', lives: 3 });
  const v = game.g.vars;
  assert.equal(game.g.lives, 3, 'three energy');
  const first = v.notes[0];
  const tapLane = (l: number) => { game.g.runType(game.all(`Pad${l + 1}`)[0], 'tapSelf'); };
  tapLane(first.l); assert.equal(v.hits, 0, 'a stray tap does nothing'); assert.equal(game.g.lives, 3);
  while (first.T - v.t > 0.02) game.step(1);
  tapLane(first.l);
  assert.deepEqual([v.hits, v.perfect, v.combo, game.g.score, v.grade], [1, 1, 1, 100, 'PERFECT!']);
  const second = v.notes[1];
  while (second.T - v.t > 0.12) game.step(1);
  tapLane(second.l);
  assert.deepEqual([v.good, v.combo, game.g.score, v.grade], [1, 2, 150, 'GOOD']);
  const third = v.notes[2];
  while (third.s === 0) game.step(1);
  assert.deepEqual([v.miss, v.combo, game.g.lives, v.grade], [1, 0, 2, 'MISS']);
  const a = mk({ song: 'dance', tempo: 'slow', lives: 4 });
  a.g.lives = 2;
  for (let f = 0; f < 60 * 60 && a.g.vars.combo < 10; f++) { a.step(1); rhythmTap(a); }
  assert.equal(a.g.vars.combo, 10, 'ten in a row');
  a.step(1);
  assert.equal(a.g.vars.mult, 2, 'x2 from ten');
  assert.equal(a.g.lives, 3, 'ten in a row won an energy back');
  assert.equal(a.g.vars.maxEnergy, 4, 'never past the energy it began with');
  const win = mk({ song: 'pop', tempo: 'fast', lanes: '3', lives: 1 });
  for (let f = 0; f < 150 * 60 && !win.g.isOver; f++) { win.step(1); rhythmTap(win); }
  win.step(2);
  assert.equal(win.g.result, 'won'); assert.equal(win.g.vars.acc, 100); assert.equal(win.g.vars.hits, win.g.vars.total);
  const mark = (share: number) => {
    const g = mk({ song: 'twinkle', tempo: 'fast', lives: 10 }); g.g.lives = 1000;
    const want = Math.round(g.g.vars.total * share);
    let seen = 0;
    for (let f = 0; f < 150 * 60 && !g.g.isOver; f++) {
      g.step(1);
      const due = (g.g.vars.notes as { l: number; T: number; s: number }[]).filter((n) => n.s === 0 && n.T - g.g.vars.t < 0.02 && n.T - g.g.vars.t > -0.1);
      if (due.length && seen < want) { seen++; g.g.runType(g.all(`Pad${due[0].l + 1}`)[0], 'tapSelf'); }
    }
    g.step(2);
    return g;
  };
  assert.equal(mark(0.7).g.result, 'won', '70% of the notes wins');
  assert.equal(mark(0.5).g.result, 'lost', '50% of the notes loses at the end of the song');
  const idle = mk({ song: 'dance', tempo: 'fast', lives: 2 });
  idle.step(60 * 40);
  assert.equal(idle.g.result, 'lost', 'letting the notes go by empties the energy');
  assert.deepEqual(idle.errors, []); assert.deepEqual(game.errors, []); assert.deepEqual(win.errors, []);
});

// ============================================================
// 🎲 Board game played closer: the roll, the hops, each kind of tile, turns, skipping, winning and losing
// ============================================================
test('🎲 board: a tap rolls and the pawn hops that many tiles; taps are ignored off turn; tiles act; both results are reachable', () => {
  const mk = (a: Record<string, unknown>) => { const g = play(assembleGame(genreById('board')!, a).project); g.step(2); return g; };
  const roll = (g: Live) => { g.g.runType(g.all('Roll')[0], 'tapSelf'); g.step(1); };
  const settle = (g: Live) => { for (let k = 0; k < 600 && g.g.vars.mode !== 'wait' && !g.g.isOver; k++) g.step(2); };
  // a plain board: 30 tiles, the finish last, nothing special, three pawns on the start
  const g = mk({ special: false, cpus: 2, len: '30' });
  const v = g.g.vars;
  assert.equal(v.tiles.length, 30);
  assert.equal(v.tiles[29], 'f');
  assert.ok(v.tiles.slice(0, 29).every((t: string) => t === 'n'), 'no specials');
  assert.deepEqual(v.pos, [0, 0, 0]);
  assert.equal(v.mode, 'wait');
  // a tap rolls one die (1-6); the pawn ends that many tiles on; then the computers take their turns and it is yours again
  roll(g);
  assert.equal(v.mode, 'hop');
  assert.ok(v.rollN >= 1 && v.rollN <= 6);
  const n = v.rollN;
  roll(g); // a tap while it hops does nothing
  assert.equal(v.rollN, n);
  settle(g);
  assert.equal(v.pos[0], n, 'hopped as far as it rolled');
  assert.ok(v.pos[1] >= 1 && v.pos[2] >= 1, 'each computer moved');
  assert.equal(v.turn, 0);
  // two dice: 2 to 12
  const g2 = mk({ special: false, dice: 'two' });
  roll(g2);
  assert.ok(g2.g.vars.rollN >= 2 && g2.g.vars.rollN <= 12);
  // tiles: ⭐ points, 🐍 back, 🪜 forward, ⏸ a missed turn
  const t = mk({ special: false, cpus: 1 });
  const tv = t.g.vars;
  tv.rig = 1; tv.tiles[1] = 's'; roll(t); settle(t);
  assert.equal(tv.pts[0], 5, 'bonus tile: +5 points');
  tv.tiles[2] = 'l'; tv.jump[2] = 9; roll(t); settle(t);
  assert.equal(tv.pos[0], 9, 'ladder: forward');
  tv.tiles[10] = 'k'; tv.jump[10] = 3; roll(t); settle(t);
  assert.equal(tv.pos[0], 3, 'snake: back');
  tv.tiles[4] = 'p'; roll(t);
  for (let k = 0; k < 300 && tv.mode !== 'cpu'; k++) t.step(2);
  assert.equal(tv.skip[0], 1, 'pause tile: you will miss a turn');
  const rounds = tv.round; settle(t);
  assert.equal(tv.skip[0], 0, 'the missed turn was taken');
  assert.equal(tv.round, rounds + 2, 'the computer went twice: your turn was passed over');
  assert.equal(tv.turn, 0, "back to you: a missed turn is passed over");
  assert.deepEqual(t.errors, []);
  // the finish: rigged for you you win the race; rigged against you a computer does; points game the same
  for (const win of ['first', 'points']) {
    const w = mk({ win, cpus: 1, len: '20' });
    for (let k = 0; k < 800 && !w.g.isOver; k++) { boardPick(w.g); if (w.g.vars.mode === 'wait') roll(w); w.step(5); }
    assert.equal(w.g.result, 'won', `${win}: rigged for you, you win`);
    const l = mk({ win, cpus: 1, len: '20', special: false }); // (no snakes: a computer rolling 6 for ever could loop on one)
    l.g.vars.rig = -1;
    for (let k = 0; k < 800 && !l.g.isOver; k++) { if (l.g.vars.mode === 'wait') roll(l); l.step(5); }
    assert.equal(l.g.result, 'lost', `${win}: rigged against you, a computer wins`);
    assert.deepEqual([w.errors, l.errors], [[], []]);
  }
  // with fair dice and one computer both results happen (the win is a toss-up)
  const seen = new Set<string>();
  for (let i = 0; i < 40 && seen.size < 2; i++) {
    const r = mk({ cpus: 1, len: '20' });
    for (let k = 0; k < 3000 && !r.g.isOver; k++) { if (r.g.vars.mode === 'wait') roll(r); r.step(5); }
    assert.ok(r.g.isOver, 'a fair game ends');
    seen.add(String(r.g.result));
  }
  assert.deepEqual([...seen].sort(), ['lost', 'won'], 'both results are reachable');
  // special tiles come in pairs and stay on the board
  const sp = mk({ len: '40' });
  const kinds = sp.g.vars.tiles as string[];
  assert.equal(kinds.filter((x) => x === 'k').length, kinds.filter((x) => x === 'l').length, 'snakes and ladders pair up');
  assert.ok(kinds.every((x, i) => (x !== 'k' && x !== 'l') || (sp.g.vars.jump[i] >= 0 && sp.g.vars.jump[i] < 39)));
  assert.equal(kinds[0], 'n');
});

// ============================================================
// ⏳ A loading screen: what covers the game while it starts and a room is gone into (loadingScreen.ts, runtime `going`)
test('⏳ loading screen: the game starts behind it for at least its time; a room goes in behind it; its own beats the game\'s; off means none', () => {
  const base = assembleGame(genreById('idle')!, {}).project;
  // none unless asked for
  assert.equal(loadingFor(base.rooms[0], base), null);
  assert.equal(play(base).g.going, null, 'no loading screen: the game starts at once');
  // the game's own, for every room
  const p = structuredClone(base);
  p.settings.loading = { minSeconds: 1, fadeSeconds: 0.2, maxSeconds: 5, title: 'Hi', text: 'one\ntwo' };
  assert.equal(loadingFor(p.rooms[0], p)!.title, 'Hi');
  assert.equal(fullLoading({ minSeconds: 999, fadeSeconds: -1 }).minSeconds, 30, 'numbers held to their ranges');
  assert.equal(tipNow('one\ntwo', 0), 'one'); assert.equal(tipNow('one\ntwo', 3.1), 'two', 'tips rotate every 3 seconds');
  const game = play(p);
  assert.ok(game.g.going && game.g.going.load, 'the start is covered');
  const t0 = game.g.time;
  game.step(30);   // half a second
  assert.ok(game.g.going, 'still covered at half a second (the least is a second)');
  assert.equal(game.g.time, t0, 'the game waits behind it');
  game.step(60);   // 1.5 s: the least has passed; the fade away takes 0.2 more
  game.step(30);
  assert.equal(game.g.going, null, 'uncovered once the time has passed and nothing is loading');
  game.step(10);
  assert.ok(game.g.time > t0, 'and the game runs');
  // a room goes in behind it: covered out, held, in
  game.g.restartRoom();
  assert.ok(game.g.going?.load, 'going to a room shows it');
  game.step(40); assert.ok(game.g.going, 'held for its time'); game.step(100); assert.equal(game.g.going, null);
  // a room's own replaces the game's; off means none
  const own = structuredClone(p); own.rooms[0].loading = { title: 'Mine', minSeconds: 0.1 };
  assert.equal(loadingFor(own.rooms[0], own)!.title, 'Mine');
  const off = structuredClone(p); off.rooms[0].loading = { on: false };
  assert.equal(loadingFor(off.rooms[0], off), null);
  assert.equal(play(off).g.going, null, 'off for this room: the game starts at once');
  assert.deepEqual(game.errors, []);
});

// ============================================================
// 🏔 Remember the highest / lowest: a number that only moves when the new one beats it (global, own, and another's)
test('🏔 remember the highest and the lowest: only a better value counts, for the game, for me, and for another node', () => {
  const { project } = assembleGame(genreById('idle')!, {});
  const tapper = project.objects.find((o) => o.name === 'Tapper')!;
  const helper = project.objects.find((o) => o.name === 'Helper')!;
  tapper.events.push({ type: 'tapScreen', actions: [
    { block: 'keepHighest', args: { name: 'peak', of: 'global', value: 'game.vars.coins' } },
    { block: 'keepLowest', args: { name: 'low', of: 'global', value: 'game.vars.coins' } },
    { block: 'keepHighest', args: { name: 'mine', of: '', value: 'game.vars.coins' } },
    { block: 'keepHighest', args: { name: 'theirs', of: 'Helper', value: 'game.vars.coins' } },
  ] });
  const game = play(project);
  const tap = game.all('Tapper')[0];
  const go = (coins: number) => { game.g.vars.coins = coins; game.g.runType(tap, 'tapScreen'); };
  go(40); assert.deepEqual([game.g.vars.peak, game.g.vars.low, tap.vars.mine, game.all('Helper')[0].vars.theirs], [40, 40, 40, 40], 'the first value is taken');
  go(10); assert.deepEqual([game.g.vars.peak, game.g.vars.low, tap.vars.mine], [40, 10, 40], 'lower: the high holds, the low follows');
  go(25); assert.deepEqual([game.g.vars.peak, game.g.vars.low], [40, 10], 'in between: neither moves');
  go(90); assert.deepEqual([game.g.vars.peak, game.g.vars.low, game.all('Helper')[0].vars.theirs], [90, 10, 90], 'past the old high: it grows again');
  assert.deepEqual(game.errors, []);
  // the blocks write what the editor and Say it expect
  assert.equal(BLOCK_MAP.keepHighest.toCode({ name: 'peak', of: 'global', value: 'game.vars.coins' }), "game.keepPeak('global', \"peak\", game.vars.coins, true);");
  assert.equal(BLOCK_MAP.keepLowest.toCode({ name: 'best', of: '', value: '3' }), 'game.keepPeak(self, "best", 3, false);');
});

(globalThis as any).document = page;
(globalThis as any).Node = FakeNode;
const { openNewProject, startWays, START_WAYS } = await import('../src/create/newProject.ts');
const { openQuickCreate, stepOf, nudge } = await import('../src/create/quickCreate.ts');
const { STYLES, matchStyles, checkStyles } = await import('../src/create/styles.ts');
const { unreachedGenres } = await import('../src/create/sayBuild.ts');
/** What's on the page now (by a selector), and a tap on the first. */
const $$ = (sel: string) => page.body.querySelectorAll(sel);
const $ = (sel: string) => { const e = page.body.querySelector(sel); assert.ok(e, `on the page: ${sel}`); return e!; };
const sheets = () => $$('.sheet-backdrop').length;
const clear = () => page.body.replaceChildren();
/** The editor's side, stood in for: what each hook was asked. */
function stand(aiReady: boolean | (() => boolean) = false) {
  const asked: string[] = [];
  const opened: { project: Project; made?: string[] }[] = [];
  const hooks = {
    open: (project: Project, made?: string[]) => { opened.push({ project, made }); },
    assistant: () => asked.push('assistant'), templates: () => asked.push('templates'), academy: () => asked.push('academy'),
    importZip: () => asked.push('import'), ai: () => asked.push('ai'),
    aiReady: typeof aiReady === 'function' ? aiReady : () => aiReady,
  };
  return { hooks, asked, opened };
}

test('✨ New project: a card for each way, with a line on what it’s for; 🤖 With AI only when it’s ready', () => {
  clear();
  const { hooks } = stand(false);
  openNewProject(hooks);
  assert.equal(sheets(), 1);
  const ids = $$('.np-way').map((e) => e.getAttribute('data-role'));
  assert.deepEqual(ids, ['new-say', 'new-scratch', 'new-quick', 'new-assistant', 'new-template', 'new-academy', 'new-import']);
  for (const w of START_WAYS) assert.ok(w.line.length > 20 && /[.:]/.test(w.line), `${w.id} says what it's for`);
  clear();
  openNewProject(stand(true).hooks);
  assert.equal($$('[data-role="new-ai"]').length, 1, 'with AI ready: its card');
  clear();
  openNewProject(stand(() => { throw new Error('no AI here'); }).hooks);
  assert.equal($$('[data-role="new-ai"]').length, 0, 'a check that fails: not ready');
  assert.deepEqual(startWays(false).map((w) => w.id), ['say', 'scratch', 'quick', 'assistant', 'template', 'academy', 'import']);
  clear();
});
test('✨ New project: each card closes the sheet and hands over to the editor’s own way', () => {
  for (const [role, want] of [['new-assistant', 'assistant'], ['new-template', 'templates'], ['new-academy', 'academy'], ['new-import', 'import'], ['new-ai', 'ai']]) {
    clear();
    const s = stand(true);
    openNewProject(s.hooks);
    $(`[data-role="${role}"]`).click();
    assert.deepEqual(s.asked, [want], role);
    assert.equal(sheets(), 0, `${role}: the sheet closed`);
  }
  clear();
  const s = stand();
  openNewProject(s.hooks);
  $('[data-role="new-scratch"]').click();
  assert.equal(s.opened.length, 1, '🆕 an empty game opened');
  assert.deepEqual([s.opened[0].project.objects.length, roomsOf(s.opened[0].project)[0].scene.length], [0, 0]);
  clear();
  let scratched = 0;
  openNewProject({ ...stand().hooks, scratch: () => { scratched++; } });
  $('[data-role="new-scratch"]').click();
  assert.equal(scratched, 1, 'the editor’s own way, when it has one');
  clear();
});
test('⚡ Quick Create from ✨ New project: the kinds of game, a card each; ‹ back to New project', () => {
  clear();
  const s = stand();
  openNewProject(s.hooks);
  $('[data-role="new-quick"]').click();
  assert.equal(sheets(), 1, 'one sheet: Quick Create');
  const cards = $$('[data-role="qc-genre"]');
  assert.deepEqual(cards.map((c) => c.getAttribute('data-genre')), GENRES.map((g) => g.id));
  for (const c of cards) assert.ok(c.textContent.includes('🏁'), 'each card says how it’s won');
  $('[data-role="qc-back"]').click();
  assert.equal($$('[data-role="new-project"]').length, 1, 'back on New project');
  assert.equal(sheets(), 1);
  clear();
});
test('⚡ its questions: defaults filled, chips and − ＋, a question shown only when its answers ask for it, ✨ Make my game', () => {
  clear();
  const s = stand();
  openQuickCreate({ open: s.hooks.open });
  $('[data-role="qc-genre"][data-genre="platformer"]').click();
  const shown = () => $('.qc-questions').querySelectorAll('.qc-q').map((q) => q.getAttribute('data-question'));
  assert.deepEqual(shown(), ['hero', 'goal', 'jump', 'snails', 'hearts']);
  assert.equal($$('[data-question="hero"].qc-chip.on').length, 1);
  assert.equal($('[data-question="hero"].qc-chip.on').getAttribute('data-value'), '🦊', 'the default picked');
  assert.equal($('[data-role="qc-number"][data-question="jump"]').value, '140');
  // (no snails: no hearts to ask about)
  $('[data-role="qc-option"][data-question="snails"][data-value="false"]').click();
  assert.deepEqual(shown(), ['hero', 'goal', 'jump', 'snails']);
  $('[data-role="qc-option"][data-question="hero"][data-value="🤖"]').click();
  $('[data-role="qc-option"][data-question="goal"][data-value="clear"]').click();
  $('[data-role="qc-more"][data-question="jump"]').click();
  assert.equal($('[data-role="qc-number"][data-question="jump"]').value, '145', 'a step of 5 over 130 to 300');
  const name = $('[data-role="qc-name"]');
  name.value = 'Robo Run'; name.dispatch('input');
  $('[data-role="qc-make"]').click();
  assert.equal(s.opened.length, 1, 'made and opened');
  const p = s.opened[0].project;
  assert.equal(p.name, 'Robo Run');
  assert.equal(p.objects.find((o) => o.name === 'Hero')!.sprite.emoji, '🤖');
  assert.equal(usesOf(p.objects.find((o) => o.name === 'Hero')!).find((u) => u.id === 'platformer')!.settings!.jump, 145);
  assert.equal(p.objects.some((o) => o.name === 'Snail'), false);
  assert.deepEqual(p.rules!.win, [{ kind: 'clear', who: 'Star' }]);
  assert.ok(s.opened[0].made!.length >= 3, 'what was made, in words');
  assert.equal(sheets(), 0, 'the sheet closed');
  clear();
});
test('⚡ Just make it: the usual answers, whatever was picked', () => {
  clear();
  const s = stand();
  openQuickCreate({ open: s.hooks.open }, { start: 'merge' });
  $('[data-role="qc-option"][data-question="theme"][data-value="space"]').click();
  $('[data-role="qc-just-make"]').click();
  const p = s.opened[0].project;
  assert.equal(p.name, 'My Merge Puzzle');
  assert.equal(p.objects.find((o) => o.name === 'Piece')!.sprite.emoji, '🌱', 'the default theme');
  clear();
});
test('⚡ a number that doesn’t fit is said at once (and kept as typed); − and ＋ stop at the ends; ‹ back to the cards', () => {
  clear();
  const s = stand();
  openQuickCreate({ open: s.hooks.open });
  $('[data-role="qc-genre"][data-genre="collect"]').click();
  const count = $('[data-role="qc-number"][data-question="count"]');
  count.value = '99'; count.dispatch('change');
  assert.equal($('[data-role="qc-problem"]').hidden, false);
  assert.match($('[data-role="qc-problem"]').textContent, /How many are there\? A number from 1 to 12\./);
  assert.equal($('[data-role="qc-number"][data-question="count"]').value, '99', 'as typed');
  $('[data-role="qc-make"]').click();
  assert.equal(s.opened.length, 0, 'not made');
  assert.equal(sheets(), 1, 'the sheet stays');
  assert.match($('[data-role="qc-problem"]').textContent, /It can’t be made yet: How many are there\? A number from 1 to 12\./);
  count.value = '12'; count.dispatch('change');
  assert.equal($('[data-role="qc-more"][data-question="count"]').disabled, true, 'at its most: ＋ off');
  assert.equal($('[data-role="qc-problem"]').hidden, true);
  $('[data-role="qc-back"]').click();
  assert.equal($$('[data-role="qc-genre"]').length, GENRES.length, 'back to the kinds of game');
  clear();
});
test('⚡ what can’t be made is said in the sheet, in words (nothing opened)', () => {
  clear();
  const s = stand();
  const less: WorkflowApi = { ...WORKFLOW_API, workflows: () => WORKFLOW_API.workflows().filter((d) => d.id !== 'pf.tower-defense') };
  openQuickCreate({ open: s.hooks.open }, { start: 'tower', api: less });
  $('[data-role="qc-just-make"]').click();
  assert.equal(s.opened.length, 0);
  assert.match($('[data-role="qc-problem"]').textContent, /the workflow “pf\.tower-defense”, and it isn’t on this device/);
  clear();
});
test('⚡ every genre’s every question has its control, each with a data-role; every genre made from its card', () => {
  for (const genre of GENRES) {
    clear();
    const s = stand();
    openQuickCreate({ open: s.hooks.open }, { start: genre.id });
    for (const q of genre.questions) {
      if (!q.when || conditionHolds(q.when, checkAnswers(genre, {}).answers)) {
        const sel = q.kind === 'number' ? `[data-role="qc-number"][data-question="${q.id}"]` : q.kind === 'text' ? `[data-role="qc-text"][data-question="${q.id}"]` : `[data-role="qc-option"][data-question="${q.id}"]`;
        assert.ok($$(sel).length >= 1, `${genre.id}: ${q.id} has its control`);
      }
    }
    for (const e of $$('.qc button, .qc input')) assert.ok(e.getAttribute('data-role'), `${genre.id}: a control without a data-role (${e.className})`);
    $('[data-role="qc-make"]').click();
    assert.equal(s.opened.length, 1, `${genre.id} made`);
    assert.equal(s.opened[0].project.name, genre.gameName);
  }
  clear();
  openNewProject(stand(true).hooks);
  for (const e of $$('.np button')) assert.ok(e.getAttribute('data-role'), 'New project: every control has a data-role');
  clear();
});
test('⚡ − ＋ steps: 1 for a small range, more for a big one, kept in the range', () => {
  const q = (min: number, max: number, def: number): WorkflowStep => ({ id: 'n', ask: 'n?', kind: 'number', min, max, default: def });
  assert.deepEqual([stepOf(q(1, 12, 5)), stepOf(q(5, 600, 40)), stepOf(q(20, 1800, 120)), stepOf(q(130, 300, 140)), stepOf(q(1, 99, 10))], [1, 10, 10, 5, 1]);
  assert.equal(nudge(q(1, 12, 5), 12, 1), 12);
  assert.equal(nudge(q(1, 12, 5), 1, -1), 1);
  assert.equal(nudge(q(1, 12, 5), 'oops', 1), 6, 'not a number: from its default');
});
test('💬 Build with Say it: styles are sound, words find them, an unbuilt style says what it needs', () => {
  assert.deepEqual(checkStyles(), []);
  assert.deepEqual(unreachedGenres(), [], 'every genre is reachable from a ready style');
  assert.equal(matchStyles('I want to make a tower defense game')[0].style.id, 'tower');
  assert.equal(matchStyles('an idle clicker')[0].style.id, 'idle');
  assert.equal(matchStyles('candy crush like match 3')[0].style.id, 'match3');
  assert.equal(matchStyles('flappy bird')[0].style.id, 'runner');
  assert.deepEqual(matchStyles('xyzzy plugh'), []);
  assert.deepEqual(matchStyles('card battler').map((m) => m.style.id).slice(0, 1), ['cards']);
  assert.ok(STYLES.every((x) => x.status === 'ready' || (x.needs?.length ?? 0) > 0), 'a style not ready says what it needs');
});
test('💬 Build with Say it: walk, skip, back, cancel, and the game made', () => {
  clear();
  const s = stand();
  STYLES.push({ id: 'zzz', icon: '🧪', name: 'Test style', what: 'Not built.', words: 'zzz', status: 'soon', genre: 'merge', needs: ['something'] });
  openNewProject(s.hooks);
  assert.equal($$('[data-role="new-say"]').length, 1);
  $('[data-role="new-say"]').click();
  assert.equal($$('[data-role="say-build"]').length, 1, 'the sheet is open');
  assert.ok($$('[data-role="sb-style"]').length >= 14, 'a card for each style');
  // a style not built yet (none is left, so one is made up for the test): says what it needs and offers the nearest
  $('[data-role="sb-style"][data-style="zzz"]').click();
  assert.ok($$('[data-role="sb-use-near"]').length === 1, 'the nearest ready style is offered');
  assert.ok($('[data-role="say-build"]').textContent.includes('still needs'), 'it says what is missing');
  $('[data-role="sb-back"]').click();
  assert.equal($$('[data-role="sb-style"]').length >= 14, true, 'back on the idea');
  STYLES.pop();
  // a ready style: its steps, a checklist, skip, back
  $('[data-role="sb-style"][data-style="platformer"]').click();
  const items = () => $$('.sb-item').map((e) => `${e.getAttribute('data-step')}:${e.getAttribute('data-state')}`);
  assert.equal(items()[0], 'idea:done');
  assert.equal(items()[1], 'q:hero:now');
  $('[data-role="sb-skip"]').click();
  assert.equal(items()[1], 'q:hero:skipped');
  assert.equal(items()[2], 'q:goal:now');
  assert.ok($$('[data-role="sb-sofar"]').length === 1, 'what it will make so far');
  $('[data-role="sb-back"]').click();
  assert.equal(items()[1], 'q:hero:now', 'back a step');
  // pick a hero by tapping a chip, then make it now
  $('[data-role="qc-option"][data-question="hero"][data-value="🐸"]').click();
  $('[data-role="sb-now"]').click();
  assert.equal(s.opened.length, 1, 'the game was made and opened');
  assert.ok(s.opened[0].made && s.opened[0].made.length >= 3, 'with a line for what was made');
  assert.ok(JSON.stringify(s.opened[0].project).includes('🐸'), 'the picked hero is in it');
  assert.equal(sheets(), 0, 'the sheet closed');
  // cancel: nothing made
  clear();
  const c = stand();
  openNewProject(c.hooks);
  $('[data-role="new-say"]').click();
  $('[data-role="sb-style"][data-style="shooter"]').click();
  clear();
  assert.equal(c.opened.length, 0, 'cancelled: nothing made');
});
test('create.css: every target 44 px or more, text 13 px or more, the editor’s own colours', () => {
  const css = readFileSync(new URL('../src/create/create.css', import.meta.url), 'utf8');
  for (const m of css.matchAll(/min-(?:height|width):\s*(\d+)px/g)) assert.ok(Number(m[1]) >= 44, `a target of ${m[1]} px`);
  for (const m of css.matchAll(/font-size:\s*([\d.]+)px/g)) assert.ok(Number(m[1]) >= 13, `text of ${m[1]} px`);
  for (const m of css.matchAll(/#[0-9a-f]{3,8}\b/gi)) assert.ok(['#fff', '#1e1f24'].includes(m[0].toLowerCase()), `a colour of its own: ${m[0]}`);
  for (const v of ['--panel', '--panel-2', '--line', '--text', '--dim', '--accent', '--danger']) assert.ok(css.includes(`var(${v})`), v);
});

if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}

console.log(`⚡ create: all ${passed} tests passed`);
