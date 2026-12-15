// scripts/test-waves.mts
// ------------------------------------------------------------
// 🌊 Tests for 🌊 Waves, without a browser:   npx tsx scripts/test-waves.mts
//  1. COMPILE: settings at their edges make events that compile as runtime.ts compile() does.
//  2. PLAY (a small stand-in game): wave sizes base + growth × (n - 1), enemies one by one, intermission and its HUD text,
//     the variables wave / enemiesLeft, the three messages, a path then a target, leaks, a lives variable, the end.
// (waves isn't in index.ts's list yet: it is put in here.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';
import { waves } from '../src/behaviours/waves.ts';

if (!BEHAVIOUR_MAP[waves.id]) { BEHAVIOURS.push(waves); BEHAVIOUR_MAP[waves.id] = waves; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`x ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`); }
}
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', 'other', wrap(def)) as Fn;
const node = (name: string, extra: Partial<ObjectDef> = {}, size = 20): ObjectDef =>
  ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🐞', color: '#fff', w: size, h: size }, events: [], ...extra });
const withUse = (obj: ObjectDef, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, 'waves')!;
  assert.ok(use, 'waves added');
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

class Inst {
  hspeed = 0; vspeed = 0; alive = true; visible = true;
  vars: Record<string, any> = {};
  events: { def: EventDef; fn: Fn }[] = [];
  constructor(public obj: ObjectDef, public x: number, public y: number, public w = obj.sprite.w, public h = obj.sprite.h) {}
  get name() { return this.obj.name; }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  destroy() { this.alive = false; }
}
class Game {
  width = 800; height = 600; time = 0; dt = 1 / 60;
  camera = { x: 0, y: 0, width: 800, height: 600 };
  vars: Record<string, any> = {};
  instances: Inst[] = [];
  nodes: Record<string, ObjectDef> = {};
  sent: string[] = [];
  won = '';
  calls: { fn: string; args: unknown[] }[] = [];
  draw: any = new Proxy({}, { get: (_t, k) => (k === 'alpha' ? 1 : (...args: unknown[]) => { this.calls.push({ fn: String(k), args }); }), set: () => true });
  names = new Proxy({}, { has: () => false });
  spawn(name: string, x: number, y: number) { const o = this.nodes[name]; return o ? this.make(o, x, y) : null; }
  all(names: unknown) { const want = String(names).split(',').map((n) => n.trim()); return this.instances.filter((i) => i.alive && want.includes(i.name)); }
  send(message: string, to?: unknown) {
    this.sent.push(message + (to instanceof Inst ? '>' + to.name : ''));
    const who = to instanceof Inst ? [to] : this.instances.filter((i) => i.alive);
    for (const i of who) for (const ev of i.events) if (ev.def.type === 'message' && (ev.def.param ?? '') === message) this.run(ev.fn, i);
  }
  win(t = '') { this.won = t || 'won'; }
  run(fn: Fn, inst: Inst) { if (inst.alive) fn(inst, this, null); }
  make(obj: ObjectDef, x: number, y: number) {
    const inst = new Inst(obj, x, y);
    inst.events = [...behaviourEvents(obj), ...obj.events].filter((d) => !d.off).map((def) => ({ def, fn: compileEvent(def) }));
    this.instances.push(inst);
    return inst;
  }
  frame() {
    this.time += this.dt;
    for (const inst of this.instances.slice()) if (inst.alive) for (const ev of inst.events) if (ev.def.type === 'step') this.run(ev.fn, inst);
    for (const i of this.instances) if (i.alive) { i.x += i.hspeed; i.y += i.vspeed; }
    this.instances = this.instances.filter((i) => i.alive);
  }
  play(seconds: number, each?: () => void) { const n = Math.round(seconds / this.dt); for (let i = 0; i < n; i++) { this.frame(); each?.(); } }
  hud() { this.calls = []; for (const i of this.instances) for (const ev of i.events) if (ev.def.type === 'drawGui') this.run(ev.fn, i); return this.calls.filter((c) => c.fn === 'text').map((c) => String(c.args[0])); }
  count(m: string) { return this.sent.filter((s) => s === m).length; }
}
/** A game with a waves node (at 100, 100) bringing "Bug"; settings as given. */
function setup(settings: Settings, extra: (g: Game) => void = () => {}) {
  const g = new Game();
  g.nodes.Bug = node('Bug');
  const ctl = node('Controller');
  withUse(ctl, { what: 'Bug', ...settings });
  extra(g);
  const c = g.make(ctl, 100, 100);
  return { g, c };
}

// ============================================================
// 1. COMPILE
// ============================================================
for (const extra of [{}, { what: 'Bug' }, { what: 'Bug', where: 'edges' }, { what: 'Bug', where: 'left', total: 3, win: true }, { what: 'Bob\'s "Hut"', path: 'my path', target: 'Base', leakVar: 'lives', leak: 2 },
  { what: 'Bug', base: -5, growth: 'abc', gap: 0, first: 0, pause: 0, hud: false }, { what: 'Bug', path: 'route', speed: 0 }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Controller');
    const use = withUse(obj, extra);
    const evs = eventsOf(use, obj);
    assert.ok(evs.length >= 1);
    for (const ev of evs) {
      assert.equal(ev.group, 'Waves (survival)');
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c), `${ev.type}: style rules`);
      }
    }
    for (const o of waves.optional ?? []) compileEvent(o.make(use.settings as Settings, obj));
    waves.summary?.(use.settings as Settings); waves.warn?.(use.settings as Settings, obj);
  });
}
test('it names itself as an enemy: a warning; nothing picked: a warning', () => {
  assert.ok(waves.warn!({ what: 'Controller' }, node('Controller')));
  assert.ok(waves.warn!({ what: '' }, node('Controller')));
  assert.equal(waves.warn!({ what: 'Bug' }, node('Controller')), null);
});

// ============================================================
// 2. PLAY
// ============================================================
test('wave sizes: base + growth × (n - 1), made one by one, wave variables and messages', () => {
  const { g } = setup({ base: 3, growth: 2, gap: 0.5, first: 1, pause: 2, hud: false });
  g.play(0.9);
  assert.equal(g.all('Bug').length, 0);
  assert.equal(g.vars.wave, undefined);
  g.play(0.2); // 1.1 s: wave 1 starts, the first enemy at once
  assert.equal(g.vars.wave, 1);
  assert.equal(g.count('wave started'), 1);
  assert.equal(g.all('Bug').length, 1);
  assert.equal(g.vars.enemiesLeft, 3);
  g.play(0.6);
  assert.equal(g.all('Bug').length, 2);
  g.play(0.6);
  assert.equal(g.all('Bug').length, 3);
  g.play(0.2);
  assert.equal(g.count('wave cleared'), 0, 'not while any is alive');
  for (const b of g.all('Bug')) b.destroy();
  g.play(0.1);
  assert.equal(g.count('wave cleared'), 1);
  assert.equal(g.vars.enemiesLeft, 0);
  g.play(1.8);
  assert.equal(g.vars.wave, 1, 'the intermission is not over');
  g.play(0.4);
  assert.equal(g.vars.wave, 2);
  assert.equal(g.count('wave started'), 2);
  g.play(5);
  assert.equal(g.all('Bug').length, 5, 'wave 2: 3 + 2');
});
test('the countdown is drawn on the screen, then the wave and what is left', () => {
  const { g } = setup({ base: 2, growth: 0, gap: 0.1, first: 3, pause: 5, total: 4 });
  g.play(0.02);
  assert.ok(g.hud()[0].includes('Wave 1 of 4 in 3'), g.hud()[0]);
  g.play(1.5);
  assert.ok(g.hud()[0].includes('in 2'), g.hud()[0]);
  g.play(2);
  assert.ok(/Wave 1 of 4 · \d left/.test(g.hud()[0]), g.hud()[0]);
  assert.equal(g.calls.find((c) => c.fn === 'text')!.args[1], 400);
});
test('hud off: nothing drawn', () => {
  const { g } = setup({ hud: false });
  assert.equal(g.hud().length, 0);
});
test('the last wave: "all waves cleared", it stops, and can win', () => {
  const { g } = setup({ base: 1, growth: 0, gap: 0, first: 0.1, pause: 0.2, total: 2, win: true, hud: false });
  for (let i = 0; i < 600; i++) { g.frame(); for (const b of g.all('Bug')) b.destroy(); }
  assert.equal(g.count('wave started'), 2);
  assert.equal(g.count('wave cleared'), 2);
  assert.equal(g.count('all waves cleared'), 1);
  assert.equal(g.vars.wave, 2);
  assert.ok(g.won);
  assert.equal(g.hud().length, 0, 'nothing to count down once done');
});
test('endless: it keeps going', () => {
  const { g } = setup({ base: 1, growth: 1, gap: 0, first: 0.1, pause: 0.1, hud: false });
  for (let i = 0; i < 1200; i++) { g.frame(); for (const b of g.all('Bug')) b.destroy(); }
  assert.ok(g.vars.wave >= 10, String(g.vars.wave));
  assert.equal(g.count('all waves cleared'), 0);
});
test('where: at itself, and along an edge', () => {
  const { g } = setup({ gap: 0, first: 0, base: 2, hud: false });
  g.play(0.1);
  const b = g.all('Bug')[0];
  assert.equal(b.x, 100 + (20 - 20) / 2); assert.equal(b.y, 100);
  const t = setup({ gap: 0, first: 0, base: 8, where: 'top', hud: false });
  t.g.play(0.1);
  for (const o of t.g.all('Bug')) { assert.equal(o.y, -20); assert.ok(o.x >= 0 && o.x <= 780); }
  const r = setup({ gap: 0, first: 0, base: 8, where: 'edges', hud: false });
  r.g.play(0.1);
  for (const o of r.g.all('Bug')) assert.ok(o.y === -20 || o.y === 600 || o.x === -20 || o.x === 800, `${o.x},${o.y}`);
});
test('a path, then the target: they walk it, and a leak costs a life', () => {
  const { g } = setup({ base: 1, gap: 0, first: 0, pause: 99, hud: false, path: 'route', target: 'Base', speed: 120, reach: 10, leakVar: 'lives', leak: 2 }, (gm) => {
    gm.vars.route = [{ x: 200, y: 110 }, { x: 200, y: 300 }];
    gm.vars.lives = 10;
    gm.make(node('Base', { vars: undefined }), 190, 400);
  });
  g.play(0.05);
  const b = g.all('Bug')[0];
  assert.ok(b);
  g.play(1.0); // 120 px a second: past the first point (100 px) and heading down
  assert.ok(b.x > 150 && b.alive, `${b.x},${b.y}`);
  g.play(0.5);
  assert.ok(b.vspeed > 0, 'down the second leg');
  assert.equal(g.vars.lives, 10);
  g.play(3);
  assert.ok(!b.alive, 'it got to the base');
  assert.equal(g.vars.lives, 8);
  assert.equal(g.count('leaked>Controller'), 1);
  assert.equal(g.vars.enemiesLeft, 0);
  assert.equal(g.count('wave cleared'), 1, 'a leak clears the wave');
});
test('a path alone: the end of it is a leak; a target alone: it walks straight', () => {
  const p = setup({ base: 1, gap: 0, first: 0, hud: false, path: 'route', speed: 300 }, (gm) => { gm.vars.route = [{ x: 150, y: 100 }]; });
  p.g.play(2);
  assert.equal(p.g.count('leaked>Controller'), 1);
  const t = setup({ base: 1, gap: 0, first: 0, hud: false, target: 'Base', speed: 100, reach: 5 }, (gm) => { gm.make(node('Base', {}, 40), 400, 100); });
  t.g.play(0.1);
  const b = t.g.all('Bug')[0];
  t.g.play(1);
  assert.ok(b.x > 150 && Math.abs(b.y - (100 + 10 - 10)) < 12, `${b.x},${b.y}`);
  t.g.play(5);
  assert.equal(t.g.count('leaked>Controller'), 1);
});
test('a target with ❤️ Health is attacked; no walking setting: they stay put', () => {
  const { g } = setup({ base: 1, gap: 0, first: 0, hud: false, target: 'Base', speed: 600, reach: 30 }, (gm) => {
    gm.make(node('Base', { }, 40), 130, 100);
  });
  g.instances.find((i) => i.name === 'Base')!.vars._health = { most: 10 };
  g.play(1);
  assert.equal(g.count('attack>Base'), 1);
  const s = setup({ base: 1, gap: 0, first: 0, hud: false });
  s.g.play(1);
  assert.equal(s.g.all('Bug')[0].hspeed, 0);
});
test('a blank Enemy makes nothing', () => {
  const g = new Game();
  const o = node('Controller');
  withUse(o, {});
  g.make(o, 0, 0);
  g.play(2);
  assert.equal(g.sent.length, 0);
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`ok: ${passed} passed`);
