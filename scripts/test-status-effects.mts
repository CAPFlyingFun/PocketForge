// scripts/test-status-effects.mts
// ------------------------------------------------------------
// 🧪 Tests for 🧪 Status effects, without a browser:   npx tsx scripts/test-status-effects.mts
//  1. COMPILE: settings at their edges make events that compile as runtime.ts compile() does.
//  2. PLAY: poison / burn tick hp, regen heals, slow / haste / freeze scale speed (and give it back), stacking rules,
//     immunity, expiry + 📨 afflicted / cured, sender's effectTime / effectPower, cleanse, health-less death, drawing.
// (statusEffects isn't in behaviours/index.ts's list yet -- it is put in it here, in memory.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';
import { statusEffects, immuneList } from '../src/behaviours/statusEffects.ts';

if (!BEHAVIOUR_MAP[statusEffects.id]) { BEHAVIOURS.push(statusEffects); BEHAVIOUR_MAP[statusEffects.id] = statusEffects; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`x ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`); }
}
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', 'other', wrap(def)) as Fn;
const node = (name: string, events: EventDef[] = [], size = 20): ObjectDef =>
  ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🐞', color: '#fff', w: size, h: size }, events });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  assert.ok(use, `${id} added`);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

class Inst {
  alive = true; vars: Record<string, any> = {}; hspeed = 0; vspeed = 0;
  events: { def: EventDef; fn: Fn }[] = [];
  constructor(public obj: ObjectDef, public game: Game, public x: number, public y: number, public w = obj.sprite.w, public h = obj.sprite.h) {}
  get name() { return this.obj.name; }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  destroy() { this.alive = false; }
}
class Game {
  dt = 1 / 60; time = 0; vars: Record<string, any> = {}; instances: Inst[] = []; sent: string[] = [];
  drawn: string[] = []; names = new Proxy({}, { has: () => false });
  draw: any = { alpha: 1, circle: () => {}, text: (t: string) => { this.drawn.push(t); } };
  all(names: unknown) { const want = String(names).split(',').map((n) => n.trim()); return this.instances.filter((i) => i.alive && want.includes(i.name)); }
  send(message: string, to?: Inst, from: Inst | null = null) { this.sent.push(message); for (const ev of (to?.events ?? [])) if (ev.def.type === 'message' && ev.def.param === message) ev.fn(to, this, from); }
  make(obj: ObjectDef, x: number, y: number) {
    const inst = new Inst(obj, this, x, y);
    inst.events = [...behaviourEvents(obj), ...obj.events].map((def) => ({ def, fn: compileEvent(def) }));
    this.instances.push(inst);
    for (const ev of inst.events) if (ev.def.type === 'create') ev.fn(inst, this, null);
    return inst;
  }
  /** One frame as the runtime has it: step, then the game moves by hspeed / vspeed, then stepEnd. */
  play(seconds: number, moved?: { x: number }[]) {
    for (let i = 0; i < Math.round(seconds / this.dt); i++) {
      this.time += this.dt;
      for (const inst of this.instances) for (const ev of inst.events) if (ev.def.type === 'step') ev.fn(inst, this, null);
      for (const inst of this.instances) if (inst.alive) inst.x += inst.hspeed;
      for (const inst of this.instances) for (const ev of inst.events) if (ev.def.type === 'stepEnd') ev.fn(inst, this, null);
    }
  }
  drawAll() { for (const inst of this.instances) for (const ev of inst.events) if (ev.def.type === 'draw') ev.fn(inst, this, null); }
}
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b} (±${tol})`);

function unit(settings: Settings = {}, hp = 100) {
  const g = new Game();
  const o = node('Ant');
  withUse(o, 'statusEffects', settings);
  const a = g.make(o, 0, 0);
  a.vars.hp = hp; a.vars.hpMax = 100;
  const hit = (effect: string, vars: Record<string, number> = {}) => {
    const src = new Inst(node('Trap'), g, 0, 0); src.vars = vars;
    g.send(effect, a, src);
  };
  return { g, a, hit };
}

// 1. COMPILE / PARSE
test('parsing', () => { assert.deepEqual(immuneList('Poison, freeze; poison nope'), ['poison', 'freeze']); });
for (const extra of [{}, { mode: 'stack', maxStacks: 5, immune: 'poison, freeze', health: 'Hit points', scale: false, show: false }, { mode: 'ignore', live: false, atZero: 'nothing' }, { duration: -1, poison: 'abc', slowBy: 500, maxStacks: 0, mode: 'junk' }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Ant');
    const use = withUse(obj, 'statusEffects', extra);
    const evs = eventsOf(use, obj);
    assert.ok(evs.length >= 11);
    for (const ev of evs) {
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c) && !/^(const|let)\s/m.test(c), `${ev.type}: style rules`);
      }
    }
    for (const o of statusEffects.optional ?? []) compileEvent(o.make(use.settings as Settings, obj));
    statusEffects.summary?.(use.settings as Settings); statusEffects.warn?.(use.settings as Settings, obj);
  });
}

// 2. PLAY
test('poison and burn tick damage a second, then end (afflicted / cured told)', () => {
  const { g, a, hit } = unit({ poison: 6, duration: 2 });
  hit('poison');
  assert.equal(a.vars._fx.last, 'poison'); assert.ok(g.sent.includes('afflicted'));
  g.play(1);
  near(a.vars.hp, 94, 0.2, 'hp after 1 s');
  g.play(3);
  near(a.vars.hp, 88, 0.2, 'stops after 2 s');
  assert.ok(g.sent.includes('cured')); assert.equal(a.vars._fx.list.length, 0);
  const b = unit({ burn: 10 }); b.hit('burn'); b.g.play(1); near(b.a.vars.hp, 90, 0.2, 'burn');
});
test('the sender\'s effectTime and effectPower win over the settings', () => {
  const { g, a, hit } = unit({ poison: 1, duration: 10 });
  hit('poison', { effectTime: 1, effectPower: 20 });
  g.play(3);
  near(a.vars.hp, 80, 0.5, '20 a second for 1 s');
});
test('regen heals, never past Max; a poisoned-to-0 copy with no health behaviour is destroyed and told "died"', () => {
  const r = unit({ regenBy: 5, duration: 100 }, 50); r.hit('regen'); r.g.play(2); near(r.a.vars.hp, 60, 0.2, 'regen');
  r.g.play(20); assert.equal(r.a.vars.hp, 100);
  const d = unit({ poison: 100 }, 20); d.hit('poison'); d.g.play(1);
  assert.equal(d.a.alive, false); assert.ok(d.g.sent.includes('died'));
  const n = unit({ poison: 100, atZero: 'nothing' }, 20); n.hit('poison'); n.g.play(1);
  assert.equal(n.a.alive, true); assert.equal(n.a.vars.hp, 0);
});
test('with ❤️ Health & damage (self.vars._health) it is not destroyed here, and an "out" copy is left alone', () => {
  const { g, a, hit } = unit({ poison: 100 }, 20);
  a.vars._health = { out: false };
  hit('poison'); g.play(1);
  assert.equal(a.alive, true); assert.equal(a.vars.hp, 0);
  a.vars.hp = 5; a.vars._health.out = true; hit('poison'); g.play(0.5);
  assert.equal(a.vars.hp, 5);
});
test('slow / haste / freeze scale the speed, and give it back after the move', () => {
  const { g, a, hit } = unit({ duration: 100, freezeTime: 1 });
  a.hspeed = 4;
  hit('slow'); g.play(1);
  near(a.vars.speedScale, 0.5, 1e-9, 'speedScale slow'); near(a.x, 4 * 60 * 0.5, 0.5, 'half distance'); assert.equal(a.hspeed, 4, 'speed given back');
  hit('cleanse'); a.x = 0; hit('haste'); g.play(1);
  near(a.vars.speedScale, 1.5, 1e-9, 'haste'); near(a.x, 4 * 60 * 1.5, 0.5, 'one and a half distance');
  hit('cleanse'); a.x = 0; hit('freeze'); g.play(0.5);
  assert.equal(a.vars.speedScale, 0); assert.equal(a.x, 0); assert.equal(a.hspeed, 4); assert.equal(a.vars._fx.frozen, true);
  g.play(1);
  assert.equal(a.vars.speedScale, 1); assert.equal(a.vars._fx.frozen, false);
  a.x = 0; g.play(0.5); near(a.x, 4 * 30, 0.5, 'moves again');
  a.vars._fx.live = true;
});
test('slow and haste together multiply; scale off leaves hspeed alone but keeps speedScale', () => {
  const { g, a, hit } = unit({ duration: 100, slowBy: 50, hasteBy: 100, scale: false });
  a.hspeed = 2; hit('slow'); hit('haste'); g.play(0.5);
  near(a.vars.speedScale, 1, 1e-9, 'half x double');
  hit('freeze'); g.play(0.1); assert.equal(a.vars.speedScale, 0); assert.equal(a.hspeed, 2);
});
test('stacking rules: refresh, stack (to a most), ignore', () => {
  const r = unit({ mode: 'refresh', poison: 1, duration: 4 });
  r.hit('poison'); r.g.play(3); r.hit('poison', { effectPower: 5 });
  assert.equal(r.a.vars._fx.list.length, 1); near(r.a.vars._fx.list[0].left, 4, 0.05, 'time restarted'); assert.equal(r.a.vars._fx.list[0].power, 5);
  const s = unit({ mode: 'stack', maxStacks: 3, poison: 2, duration: 4 });
  for (let i = 0; i < 5; i++) s.hit('poison');
  assert.equal(s.a.vars._fx.list[0].n, 3); assert.equal(s.a.vars._fx.list[0].power, 6);
  s.g.play(1); near(s.a.vars.hp, 94, 0.2, 'stacked ticks');
  const i = unit({ mode: 'ignore', poison: 1, duration: 4 });
  i.hit('poison'); i.g.play(3); i.hit('poison', { effectPower: 50, effectTime: 50 });
  assert.equal(i.a.vars._fx.list[0].power, 1); near(i.a.vars._fx.list[0].left, 1, 0.05, 'not refreshed');
});
test('immune: never takes it; cleanse clears the rest (cured told each)', () => {
  const { g, a, hit } = unit({ immune: 'poison, freeze' });
  hit('poison'); hit('freeze'); assert.equal(a.vars._fx.list.length, 0);
  hit('burn'); hit('slow'); assert.equal(a.vars._fx.list.length, 2);
  hit('cleanse'); assert.equal(a.vars._fx.list.length, 0); assert.equal(a.vars.speedScale, 1);
  assert.equal(g.sent.filter((m) => m === 'cured').length, 2);
});
test('live off pauses; the draw shows an emoji for each effect (and none when show is off)', () => {
  const { g, a, hit } = unit({ duration: 100 });
  hit('burn'); hit('freeze'); g.drawAll();
  assert.deepEqual(g.drawn, ['🔥', '🧊']);
  a.vars._fx.live = false; g.play(1); near(a.vars.hp, 100, 0, 'paused');
  const off = unit({ show: false }); off.hit('burn'); off.g.drawAll(); assert.equal(off.g.drawn.length, 0);
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`ok: ${passed} passed`);
