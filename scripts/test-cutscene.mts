// scripts/test-cutscene.mts
// ------------------------------------------------------------
// 🎞 Tests for 🎞 Cutscene, without a browser:   npx tsx scripts/test-cutscene.mts
//  1. PARSE: the steps text (every step, problems, nonsense never throws).
//  2. COMPILE: settings at their edges make events that compile as runtime.ts compile() does.
//  3. PLAY (a small stand-in game with a camera and a screen): pan/zoom/wait/say/send/letterbox run in order, the hero is
//     frozen (cutsceneActive), the camera is put back, a tap / key / message skips (sends still go), started/ended 📨.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type Settings } from '../src/behaviours/index.ts';
import { cutscene, parseCutscene } from '../src/behaviours/cutscene.ts';

for (const d of [cutscene]) if (!BEHAVIOUR_MAP[d.id]) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`x ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`); }
}
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const dt = game.dt;\nconst draw = game.draw;\nwith (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
function compileEvent(def: EventDef): Fn { return new Function('self', 'game', 'other', wrap(def)) as Fn; }
const node = (name: string): ObjectDef => ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🎞', color: '#fff', w: 20, h: 20 }, events: [] });
const withUse = (obj: ObjectDef, settings: Settings = {}) => {
  const use = addBehaviour(obj, 'cutscene')!;
  assert.ok(use, 'cutscene added');
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

/** A copy, and a stand-in game with the camera of runtime.ts (x, y its top-left, zoom, follow / moveTo). */
class Inst {
  x: number; y: number; w = 20; h = 20; alive = true; vars: Record<string, any> = {};
  events: { def: EventDef; fn: Fn }[] = [];
  constructor(public obj: ObjectDef, public game: Game, x: number, y: number) { this.x = x; this.y = y; }
  get name() { return this.obj.name; }
  get cx() { return this.x + 10; }
  get cy() { return this.y + 10; }
}
class Game {
  time = 0; dt = 1 / 60; width = 800; height = 600; viewW = 400; viewH = 300;
  vars: Record<string, any> = {};
  instances: Inst[] = [];
  sent: string[] = [];
  cur: Inst | null = null;
  pressedNow = new Set<string>();
  tapped = false;
  drawn: { kind: string; text?: string; x: number; y: number; w?: number; h?: number }[] = [];
  cam: { x: number; y: number; zoom: number; followName: string } = { x: 0, y: 0, zoom: 1, followName: '' };
  camera = ((g: Game) => ({
    follow: (who: string | null) => { g.cam.followName = who ?? ''; },
    moveTo: (x: number, y: number) => { g.cam.followName = ''; g.cam.x = x; g.cam.y = y; },
    get x() { return g.cam.x; }, get y() { return g.cam.y; },
    get zoom() { return g.cam.zoom; }, set zoom(z: number) { g.cam.zoom = z; },
    get width() { return g.viewW / g.cam.zoom; }, get height() { return g.viewH / g.cam.zoom; },
  }))(this);
  draw: any = {
    alpha: 1, screen: { w: 400, h: 300 },
    rect: (x: number, y: number, w: number, h: number) => { this.drawn.push({ kind: 'rect', x, y, w, h }); },
    text: (t: string, x: number, y: number) => { this.drawn.push({ kind: 'text', text: String(t), x, y }); },
  };
  keyPressed(k: string) { return this.pressedNow.has(k.toLowerCase()); }
  press(k: string) { this.pressedNow.add(k.toLowerCase()); }
  all(n: unknown) { return this.instances.filter((i) => i.alive && i.name === String(n)); }
  send(message: string, to?: unknown) {
    const from = this.cur;
    const who = to instanceof Inst ? [to] : to == null || to === '' ? this.instances.filter((i) => i.alive) : this.all(to);
    for (const i of who) {
      this.sent.push(`${i.name}:${message}`);
      for (const ev of i.events) if (ev.def.type === 'message' && (ev.def.param ?? '') === message) this.run(ev.fn, i, from);
    }
  }
  run(fn: Fn, inst: Inst, other: Inst | null = null) { const was = this.cur; this.cur = inst; try { fn(inst, this, other); } finally { this.cur = was; } }
  make(obj: ObjectDef, x: number, y: number) {
    const inst = new Inst(obj, this, x, y);
    inst.events = [...behaviourEvents(obj), ...obj.events].filter((d) => !d.off).map((def) => ({ def, fn: compileEvent(def) }));
    this.instances.push(inst);
    for (const ev of inst.events) if (ev.def.type === 'create') this.run(ev.fn, inst);
    return inst;
  }
  tap() { this.tapped = true; }
  frame() {
    this.time += this.dt;
    const tap = this.tapped; this.tapped = false;
    for (const i of this.instances) for (const ev of i.events) if (ev.def.type === 'tapScreen' && tap) this.run(ev.fn, i);
    for (const i of this.instances) for (const ev of i.events) if (ev.def.type === 'stepEnd') this.run(ev.fn, i);
    this.pressedNow.clear();
    this.drawn = [];
    for (const i of this.instances) for (const ev of i.events) if (ev.def.type === 'drawGui') this.run(ev.fn, i);
  }
  play(seconds: number) { const n = Math.round(seconds / this.dt); for (let i = 0; i < n; i++) this.frame(); }
  count(m: string) { return this.sent.filter((x) => x === `Director:${m}`).length; }
}
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b} (±${tol})`);

// ============================================================
// 1. PARSE
// ============================================================
test('parse: every kind of step', () => {
  const d = parseCutscene('pan 400 300 2\nzoom 1.5 0.5; wait 2\nsay Hello there, friend\nsend open door\nsend open>Door\nletterbox on\nbars off');
  assert.deepEqual(d.problems, []);
  assert.deepEqual(d.steps, [
    { t: 'pan', x: 400, y: 300, secs: 2 },
    { t: 'zoom', z: 1.5, secs: 0.5 },
    { t: 'wait', secs: 2 },
    { t: 'say', text: 'Hello there, friend' },
    { t: 'send', msg: 'open door', to: '' },
    { t: 'send', msg: 'open', to: 'Door' },
    { t: 'bars', on: true },
    { t: 'bars', on: false },
  ]);
});
test('parse: defaults, clamps, problems, nonsense never throws', () => {
  const d = parseCutscene('PAN 1 2\nwait\nzoom 3\n// a note\npan x y\nzoom -1\nsay\nletterbox maybe\ndance\nwait 9999');
  assert.deepEqual(d.steps, [{ t: 'pan', x: 1, y: 2, secs: 1 }, { t: 'wait', secs: 1 }, { t: 'zoom', z: 3, secs: 1 }, { t: 'wait', secs: 120 }]);
  assert.equal(d.problems.length, 5);
  for (const bad of ['', '   ', ';;;', '|||', 'pan', 'send', ':::', '\n\n']) parseCutscene(bad);
  assert.equal(parseCutscene('').steps.length, 0);
});

// ============================================================
// 2. COMPILE
// ============================================================
for (const extra of [{}, { steps: '' }, { steps: 'say It\'s "quoted"; wait 1' }, { skipTap: false, skipKey: '' }, { playMsg: 'a, b', skipMsg: '', size: 'x', barsHeight: 999, textSize: -3 }, { sayCharSeconds: 'abc', barsSeconds: -2 }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Director');
    const use = withUse(obj, extra);
    const evs = eventsOf(use, obj);
    assert.ok(evs.length >= 4);
    for (const ev of evs) {
      assert.equal(ev.group, 'Cutscene');
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c) && !/^(const|let)\s/m.test(c), `${ev.type}: style rules`);
      }
    }
    for (const o of cutscene.optional ?? []) compileEvent(o.make(use.settings as Settings, obj));
    cutscene.summary?.(use.settings as Settings); cutscene.warn?.(use.settings as Settings, obj);
  });
}
test('group, warn and summary', () => {
  assert.equal(cutscene.group, '🏆 Game flow');
  assert.ok(cutscene.warn!({ steps: '' }, node('x')));
  assert.equal(cutscene.warn!({ steps: 'wait 1', playMsg: 'play cutscene' }, node('x')), null);
  assert.match(cutscene.summary!({ steps: 'wait 1; wait 2', playMsg: 'go' }, node('x')), /2 steps · plays on go/);
});

// ============================================================
// 3. PLAY
// ============================================================
function stage(settings: Settings = {}) {
  const g = new Game();
  const o = node('Director');
  withUse(o, settings);
  const d = g.make(o, 0, 0);
  g.cam.x = 50; g.cam.y = 40; g.cam.zoom = 1;
  return { g, d };
}
const centre = (g: Game) => ({ x: g.cam.x + g.viewW / g.cam.zoom / 2, y: g.cam.y + g.viewH / g.cam.zoom / 2 });
const SCRIPT = 'pan 400 300 1\nsay Hello\nzoom 2 1\nwait 0.5\nsend beat\nletterbox off';

test('play: nothing happens until told; the hero is free', () => {
  const { g } = stage({ steps: SCRIPT });
  g.play(0.5);
  assert.equal(g.vars.cutsceneActive, undefined);
  assert.equal(g.cam.x, 50);
});
test('play: started, frozen, pans to the place, a say step shows a caption, zooms, sends, ends, camera back', () => {
  const { g, d } = stage({ steps: 'letterbox on\n' + SCRIPT });
  g.send('play cutscene', d);
  assert.equal(g.count('cutscene started'), 1);
  assert.equal(g.vars.cutsceneActive, 1);
  g.play(0.5);
  assert.equal(g.vars.letterbox, 1);
  const half = centre(g);
  assert.ok(half.x > 200 && half.x < 400, `mid-pan ${half.x}`);
  g.play(0.6);
  near(centre(g).x, 400, 0.5, 'pan x'); near(centre(g).y, 300, 0.5, 'pan y');
  // the caption (say Hello) is on the screen, and the bars
  assert.ok(g.drawn.some((x) => x.kind === 'text' && x.text === 'Hello'), 'caption');
  assert.ok(g.drawn.some((x) => x.kind === 'rect' && x.y === 0 && x.w === 400), 'top bar');
  g.play(2.6);
  // zoomed on the same centre
  near(g.cam.zoom, 2, 0.01, 'zoom');
  near(centre(g).x, 400, 0.5, 'zoom keeps its centre');
  assert.equal(g.vars.cutsceneActive, 1);
  g.play(1);
  assert.equal(g.count('beat'), 1);
});
test('play: send reaches everyone, the end restores the camera, frees the hero, bars slide out', () => {
  const { g, d } = stage({ steps: SCRIPT });
  const l = node('Listener');
  l.events = [{ type: 'message', param: 'beat', actions: [] }];
  const lis = g.make(l, 0, 0);
  g.send('play cutscene', d);
  g.play(5);
  assert.ok(g.sent.includes('Listener:beat'));
  assert.equal(g.count('cutscene ended'), 1);
  assert.equal(g.vars.cutsceneActive, 0);
  near(g.cam.x, 50, 0.001, 'x back'); near(g.cam.y, 40, 0.001, 'y back'); near(g.cam.zoom, 1, 0.001, 'zoom back');
  assert.equal(g.vars.letterbox, 0);
  assert.equal(g.drawn.length, 0, 'no bars or caption left');
  void lis;
});
test('play: the camera follows what it followed again after', () => {
  const { g, d } = stage({ steps: 'pan 400 300 0.2' });
  g.cam.followName = 'Hero';
  g.send('play cutscene', d);
  g.play(0.1);
  assert.equal(g.cam.followName, '', 'moved by the script');
  g.play(0.5);
  assert.equal(g.cam.followName, 'Hero');
  assert.equal(g.count('cutscene ended'), 1);
});
test('play: a send to a name goes only there; a second play message while it runs is ignored', () => {
  const { g, d } = stage({ steps: 'send open>Door\nwait 1' });
  const door = g.make(node('Door'), 0, 0);
  g.make(node('Other'), 0, 0);
  g.send('play cutscene', d);
  g.send('play cutscene', d);
  g.play(0.05);
  assert.equal(g.count('cutscene started'), 1);
  assert.deepEqual(g.sent.filter((m) => m.endsWith(':open')), ['Door:open']);
  void door;
  g.play(2);
  assert.equal(g.count('cutscene ended'), 1);
});
test('skip: a tap (after the first moment) ends it, the sends still go, the camera is back', () => {
  const { g, d } = stage({ steps: 'pan 400 300 5\nsend a\nsend b\nwait 5\nsend c' });
  g.send('play cutscene', d);
  g.tap(); g.play(0.1);
  assert.equal(g.vars.cutsceneActive, 1, 'the starting tap is ignored');
  g.play(0.5);
  g.tap(); g.play(0.05);
  assert.equal(g.vars.cutsceneActive, 0);
  assert.equal(g.count('cutscene ended'), 1);
  for (const m of ['a', 'b', 'c']) assert.equal(g.count(m), 1, m);
  near(g.cam.x, 50, 0.001, 'back');
});
test('skip: the key, the message, and a tap or key turned off', () => {
  let { g, d } = stage({ steps: 'wait 10', skipKey: 'Enter' });
  g.send('play cutscene', d); g.play(0.5);
  g.press('Enter'); g.play(0.05);
  assert.equal(g.vars.cutsceneActive, 0);
  ({ g, d } = stage({ steps: 'wait 10' }));
  g.send('play cutscene', d); g.play(0.1);
  g.send('skip cutscene', d);
  assert.equal(g.vars.cutsceneActive, 0);
  assert.equal(g.count('cutscene ended'), 1);
  ({ g, d } = stage({ steps: 'wait 10', skipTap: false, skipKey: '' }));
  g.send('play cutscene', d); g.play(0.5);
  g.tap(); g.press('Escape'); g.play(0.1);
  assert.equal(g.vars.cutsceneActive, 1, 'neither skips');
  g.play(10);
  assert.equal(g.vars.cutsceneActive, 0);
});
test('play: a custom message, runs again, and a zero-length script ends at once', () => {
  const { g, d } = stage({ steps: 'wait 0.2', playMsg: 'intro' });
  g.send('play cutscene', d);
  assert.equal(g.vars.cutsceneActive, undefined, 'only its own message');
  g.send('intro', d); g.play(0.5);
  g.send('intro', d); g.play(0.5);
  assert.equal(g.count('cutscene started'), 2);
  assert.equal(g.count('cutscene ended'), 2);
  const z = stage({ steps: 'zoom 2 0\nsend x' });
  z.g.send('play cutscene', z.d); z.g.play(0.05);
  assert.equal(z.g.count('cutscene ended'), 1);
  near(z.g.cam.zoom, 1, 0.001, 'zoom back after an instant zoom');
});
test('an empty script never starts', () => {
  const { g, d } = stage({ steps: '' });
  g.send('play cutscene', d); g.play(0.2);
  assert.equal(g.count('cutscene started'), 0);
  assert.equal(g.vars.cutsceneActive, undefined);
});

for (const f of failures) console.error(f);
console.log(`${failures.length ? '❌' : '✅'} cutscene: ${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
