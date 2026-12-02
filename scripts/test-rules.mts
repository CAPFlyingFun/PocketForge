// scripts/test-rules.mts
// ------------------------------------------------------------
// 🏁 Tests for win & lose (types.ts WinLoseRules, runtime.ts checkRules / the end screen), without a browser:
//   npx tsx scripts/test-rules.mts
//
// In runtime.ts's own Game (its page stubbed: nothing drawn, no sound), stepped by its own update():
//   - each way to win (score, none left -- only once there were some --, reaching, surviving, a variable) and to lose
//     (lives, health, none of the player left, a node reaching another, time, a variable falling); lost first
//   - any one vs all at once; a rule switched off; a room's own rules over the game's; none (old games as they were)
//   - the end screen: its buttons by how it ended and where (next, retry, restart), a tap on a button, a tap anywhere,
//     Enter; not in its first half second; ↺ Try again starts the room as it was (score, variables, lives)
//   - ⭐ stars by time and by score, the best kept on the device
//   - "When it's won" / "When it's lost" ring once; the You win and Game over blocks end it the same way
//   - the goal's words
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import type { EventDef, ObjectDef, Project, WinLoseRules } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 4).join('\n   ') ?? err}`); }
}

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
  try { return { stub, store, ...(await import('../src/runtime.ts')) }; } finally { console.warn = warn; }
})();

const sprite = (emoji = '🙂', w = 40, h = 40) => ({ shape: 'emoji' as const, emoji, color: '#fff', w, h });
const node = (name: string, events: EventDef[] = [], extra: Partial<ObjectDef> = {}): ObjectDef => ({ id: 'o-' + name, name, sprite: sprite(), events, ...extra });
const code = (text: string): EventDef['actions'][number] => ({ block: 'code', args: { code: text } });

/** A game: these nodes; rooms of copies placed ([node, x, y]); its rules and settings. */
function game(objects: ObjectDef[], rooms: [ObjectDef, number, number][][], extra: Partial<Project> = {}, roomRules: (WinLoseRules | undefined)[] = []) {
  const project = {
    format: 'pocketforge', version: 1, name: `rules test ${Math.random()}`, settings: { width: 800, height: 600, background: '#000', silentSound: false, showScore: true },
    objects, assets: [], ...extra,
    rooms: rooms.map((scene, r) => ({ id: `r${r}`, name: `Level ${r + 1}`, ...(roomRules[r] ? { rules: roomRules[r] } : {}), scene: scene.map(([o, x, y], i) => ({ id: `i${r}-${i}`, objectId: o.id, x, y })) })),
  } as unknown as Project;
  const g: any = new real.Game(project, real.stub);
  g.heard = [];
  const errors: string[] = [];
  g.log = (msg: string, kind: string) => { if (kind === 'error') errors.push(msg); };
  // (performance.now: moved on by hand, so "not in its first half second" can be stepped past)
  let now = 1000;
  (globalThis as any).performance = { now: () => now };
  return {
    g, errors,
    step: (n = 1) => { for (let i = 0; i < n; i++) { g.dt = 1 / 60; g.realDt = 1 / 60; g.update(); } },
    later: (ms: number) => { now += ms; },
    tap: (sx: number, sy: number) => { g.tapped = { x: sx, y: sy, sx, sy }; },
    all: (name: string) => g.all(name),
  };
}
const hearing = (type: string) => ({ type, actions: [code(`game.heard.push(${JSON.stringify(type)});`)] }) as EventDef;

test('no rules: an old game plays on as it was (nothing ends it)', () => {
  const hero = node('Hero', [], { playable: true });
  const { g, step } = game([hero], [[[hero, 100, 100]]]);
  step(120);
  assert.equal(g.isOver, false);
  assert.equal(g.goalText(), '');
});

test('won: none left of Alien -- only once there were some; the goal counts them', () => {
  const alien = node('Alien', [], { sprite: sprite('👾') });
  const rules: WinLoseRules = { win: [{ kind: 'clear', who: 'Alien' }], lose: [] };
  const { g, step, all } = game([alien], [[[alien, 100, 100], [alien, 300, 100]]], { rules });
  step(2);
  assert.equal(g.goalText(), '👾 2 left');
  all('Alien')[0].destroy(); step(2);
  assert.equal(g.isOver, false);
  assert.equal(g.goalText(), '👾 1 left');
  all('Alien')[0].destroy(); step(2);
  assert.equal(g.isOver, true);
  assert.equal(g.result, 'won');
  const g2 = game([alien], [[]], { rules });
  g2.step(30);
  assert.equal(g2.g.isOver, false, 'never any Aliens: not won');
});

test('won: the player reaches the Flag; the score; surviving; a variable', () => {
  const hero = node('Hero', [], { playable: true });
  const flag = node('Flag', [], { sprite: sprite('🚩') });
  const a = game([hero, flag], [[[hero, 100, 100], [flag, 400, 100]]], { rules: { win: [{ kind: 'reach', what: 'Flag' }], lose: [] } });
  a.step(2);
  assert.equal(a.g.goalText(), '🏁 🚩');
  assert.equal(a.g.isOver, false);
  const h = a.all('Hero')[0], f = a.all('Flag')[0];
  h.x = f.x; h.y = f.y; a.step(1);
  assert.equal(a.g.result, 'won');
  const b = game([hero], [[[hero, 100, 100]]], { rules: { win: [{ kind: 'score', value: 50 }], lose: [] } });
  b.step(2); b.g.score = 49; b.step(1); assert.equal(b.g.isOver, false);
  assert.equal(b.g.goalText(), '🏆 49 / 50');
  b.g.score = 50; b.step(1); assert.equal(b.g.result, 'won');
  const c = game([hero], [[[hero, 100, 100]]], { rules: { win: [{ kind: 'time', value: 1 }], lose: [] } });
  c.step(30); assert.equal(c.g.isOver, false); assert.equal(c.g.goalText(), '⏱ 0:01');
  c.step(32); assert.equal(c.g.result, 'won');
  const d = game([hero], [[[hero, 100, 100]]], { rules: { win: [{ kind: 'var', name: 'coins', value: 3 }], lose: [] }, globals: [{ name: 'coins', value: 0 }] });
  d.step(2); assert.equal(d.g.goalText(), 'coins 0 / 3');
  d.g.vars.coins = 3; d.step(1); assert.equal(d.g.result, 'won');
});

test('lost: lives, health, none of the player left, a Bug reaching the Base, time, a variable falling', () => {
  const hero = node('Hero', [], { playable: true });
  const bug = node('Bug'), base = node('Base');
  const lose = (rules: WinLoseRules, extra: Partial<Project> = {}, scene: [ObjectDef, number, number][] = [[hero, 100, 100]]) => game([hero, bug, base], [scene], { rules, ...extra });
  const a = lose({ win: [], lose: [{ kind: 'lives' }] }, { settings: { width: 800, height: 600, background: '#000', silentSound: false, lives: 2 } as any });
  a.step(2); a.g.lives = 1; a.step(1); assert.equal(a.g.isOver, false); a.g.lives = 0; a.step(1); assert.equal(a.g.result, 'lost');
  const b = lose({ win: [], lose: [{ kind: 'health' }] }, { settings: { width: 800, height: 600, background: '#000', silentSound: false, showHealth: true } as any });
  b.step(2); b.g.health = 0; b.step(1); assert.equal(b.g.result, 'lost');
  const c = lose({ win: [], lose: [{ kind: 'clear' }] });
  c.step(2); c.all('Hero')[0].destroy(); c.step(2); assert.equal(c.g.result, 'lost', 'none of the player left');
  const d = lose({ win: [], lose: [{ kind: 'reach', who: 'Bug', what: 'Base' }] }, {}, [[hero, 100, 100], [bug, 500, 300], [base, 100, 300]]);
  d.step(2); assert.equal(d.g.isOver, false);
  const bb = d.all('Bug')[0]; bb.x = 100; bb.y = 300; d.step(1); assert.equal(d.g.result, 'lost');
  const e = lose({ win: [], lose: [{ kind: 'time', value: 0.5 }] });
  e.step(2); assert.equal(e.g.goalText(), '⏳ 0:01'); e.step(40); assert.equal(e.g.result, 'lost');
  const f = lose({ win: [], lose: [{ kind: 'var', name: 'base', value: 0, below: true }] }, { globals: [{ name: 'base', value: 3 }] });
  f.step(2); f.g.vars.base = 1; f.step(1); assert.equal(f.g.isOver, false); f.g.vars.base = 0; f.step(1); assert.equal(f.g.result, 'lost');
  const g = lose({ win: [], lose: [{ kind: 'lives' }] });
  g.step(10); assert.equal(g.g.isOver, false, 'no lives in this game: the rule never fires');
});

test('lost is checked first; all at once; a rule switched off; a room\'s own rules', () => {
  const hero = node('Hero', [], { playable: true });
  const a = game([hero], [[[hero, 100, 100]]], { rules: { win: [{ kind: 'score', value: 1 }], lose: [{ kind: 'var', name: 'hp', value: 0, below: true }] }, globals: [{ name: 'hp', value: 5 }] });
  a.step(2); a.g.score = 1; a.g.vars.hp = 0; a.step(1);
  assert.equal(a.g.result, 'lost');
  const b = game([hero], [[[hero, 100, 100]]], { rules: { win: [{ kind: 'score', value: 1 }, { kind: 'time', value: 1 }], winAll: true, lose: [] } });
  b.step(2); b.g.score = 5; b.step(10); assert.equal(b.g.isOver, false, 'not all yet');
  b.step(60); assert.equal(b.g.result, 'won');
  const c = game([hero], [[[hero, 100, 100]]], { rules: { win: [{ kind: 'score', value: 1, off: true }], lose: [] } });
  c.step(2); c.g.score = 5; c.step(5); assert.equal(c.g.isOver, false, 'off');
  const d = game([hero], [[[hero, 100, 100]], [[hero, 100, 100]]], { rules: { win: [{ kind: 'score', value: 1 }], lose: [] } }, [{ win: [], lose: [] }]);
  d.step(2); d.g.score = 5; d.step(5); assert.equal(d.g.isOver, false, 'the first room\'s own rules (none) over the game\'s');
});

// (since v2.3.4 the end screen acts on its buttons (or Enter / Space), not on a tap anywhere: a tap meant for the
// game -- a joystick held as it ended -- restarted it, found playtesting)
test('the end screen: Level complete in a middle room -- ▶ Next level, ↺ Play it again; a tap on its first button; not at once', () => {
  const hero = node('Hero', [], { playable: true });
  const rules: WinLoseRules = { win: [{ kind: 'score', value: 1 }], lose: [] };
  const { g, step, later, tap } = game([hero], [[[hero, 100, 100]], [[hero, 200, 200]]], { rules });
  step(2); g.score = 1; step(1);
  assert.equal(g.overText, 'Level complete! 🏆');
  g.drawEnd(canvasStub());
  assert.deepEqual(g.endButtons.map((b: any) => b.act), ['next', 'retry']);
  const next = g.endButtons[0];
  tap(next.x + 2, next.y + 2); step(1);
  assert.equal(g.isOver, true, 'a tap in its first half second does nothing');
  later(600); tap(1, 1); step(1);
  assert.equal(g.isOver, true, 'a tap off its buttons does nothing');
  later(600); tap(next.x + 2, next.y + 2); step(1);
  assert.equal(g.isOver, false);
  step(120);
  assert.equal(g.room, 'Level 2', 'on to the next level');
});

test('the end screen: the last room -- You win, ↺ Play again (and 🚪 This level again); a tap on a button', () => {
  const hero = node('Hero', [], { playable: true });
  const rules: WinLoseRules = { win: [{ kind: 'score', value: 1 }], lose: [] };
  const { g, step, later, tap } = game([hero], [[[hero, 100, 100]], [[hero, 200, 200]]], { rules });
  step(2); g.score = 1; step(1);
  g.drawEnd(canvasStub());
  const next = g.endButtons[0];
  later(600); tap(next.x + 2, next.y + 2); step(130);
  assert.equal(g.room, 'Level 2');
  g.score = 10; step(1);
  assert.equal(g.overText, 'You win! 🎉');
  g.drawEnd(canvasStub());
  assert.deepEqual(g.endButtons.map((b: any) => b.act), ['restart', 'retry']);
  const retry = g.endButtons[1];
  later(600); tap(retry.x + 2, retry.y + 2); step(130);
  assert.equal(g.room, 'Level 2', 'this level again');
  assert.equal(g.score, 1, 'as it was when the level started');
  assert.equal(g.isOver, false);
});

test('Game over: ↺ Play again in the first room; ↺ Try again (as the room started) and ⏮ Start over later; Enter presses the first', () => {
  const hero = node('Hero', [], { playable: true });
  const rules: WinLoseRules = { win: [{ kind: 'score', value: 5 }], lose: [{ kind: 'var', name: 'hp', value: 0, below: true }] };
  const { g, step, later } = game([hero], [[[hero, 100, 100]], [[hero, 200, 200]]], { rules, globals: [{ name: 'hp', value: 3 }, { name: 'gold', value: 0 }] });
  step(2); g.vars.hp = 0; step(1);
  g.drawEnd(canvasStub());
  assert.deepEqual(g.endButtons.map((b: any) => b.act), ['restart']);
  later(600); g.pressedIn.add('Enter'); step(1);
  assert.equal(g.isOver, false); assert.equal(g.vars.hp, 3, 'the game again: its variables at their start');
  g.score = 5; g.vars.gold = 7; step(1); later(600); g.pressedIn.add(' '); step(130);
  assert.equal(g.room, 'Level 2');
  g.score = 8; g.vars.gold = 99; g.vars.hp = 0; step(1);
  assert.equal(g.result, 'lost');
  g.drawEnd(canvasStub());
  assert.deepEqual(g.endButtons.map((b: any) => b.act), ['retry', 'restart']);
  later(600); g.pressedIn.add('Enter'); step(130);
  assert.equal(g.room, 'Level 2');
  assert.equal(g.score, 5, 'the score as the level started');
  assert.equal(g.vars.gold, 7, 'its variables as the level started');
  assert.equal(g.vars.hp, 3);
});

test('⭐ stars by time and by score; the best kept on the device', () => {
  const hero = node('Hero', [], { playable: true });
  const byTime: WinLoseRules = { win: [{ kind: 'score', value: 1 }], lose: [], stars: { by: 'time', two: 2, three: 1 } };
  const a = game([hero], [[[hero, 100, 100]]], { rules: byTime, name: 'starry' });
  a.step(30); a.g.score = 1; a.step(1);
  assert.equal(a.g.ended.stars, 3);
  const b = game([hero], [[[hero, 100, 100]]], { rules: byTime, name: 'starry' });
  b.step(150); b.g.score = 1; b.step(1);
  assert.equal(b.g.ended.stars, 1);
  assert.equal(b.g.ended.best, 3, 'the best kept');
  const c = game([hero], [[[hero, 100, 100]]], { rules: { win: [{ kind: 'time', value: 0.1 }], lose: [], stars: { by: 'score', two: 10, three: 20 } } });
  c.step(2); c.g.score = 12; c.step(10);
  assert.equal(c.g.ended.stars, 2);
});

test('"When it\'s won" / "When it\'s lost" ring once; the You win and Game over blocks end it the same way', () => {
  const hero = node('Hero', [hearing('won'), hearing('lost')], { playable: true });
  const a = game([hero], [[[hero, 100, 100]]], { rules: { win: [{ kind: 'score', value: 1 }], lose: [] } });
  a.step(2); a.g.score = 1; a.step(10);
  assert.deepEqual(a.g.heard, ['won']);
  const blocky = node('Hero', [hearing('lost'), { type: 'timer', param: '0.2', actions: [{ block: 'gameOver', args: { text: 'Oops' } }] }], { playable: true });
  const b = game([blocky], [[[blocky, 100, 100]]]);
  b.step(30);
  assert.equal(b.g.overText, 'Oops'); assert.equal(b.g.result, 'lost');
  assert.deepEqual(b.g.heard, ['lost']);
  b.g.drawEnd(canvasStub());
  assert.deepEqual(b.g.endButtons.map((x: any) => x.act), ['restart']);
  const winner = node('Hero', [hearing('won'), { type: 'timer', param: '0.2', actions: [{ block: 'youWin', args: { text: 'Yay' } }] }], { playable: true });
  const c = game([winner], [[[winner, 100, 100]]]);
  c.step(30);
  assert.equal(c.g.overText, 'Yay'); assert.equal(c.g.result, 'won');
  assert.deepEqual(c.g.heard, ['won']);
});

/** A canvas context that draws nothing (its text measured by length). */
function canvasStub(): any {
  return new Proxy({}, {
    get(_t, k) {
      if (k === 'measureText') return (t: string) => ({ width: String(t).length * 8 });
      return () => undefined;
    },
    set() { return true; },
  });
}

if (failures.length) {
  console.log(failures.join('\n'));
  console.log(`🏁 rules: ${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🏁 rules: all ${passed} tests passed`);
