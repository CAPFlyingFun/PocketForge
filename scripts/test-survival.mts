// scripts/test-survival.mts
// ------------------------------------------------------------
// 🍖 Tests for 🍖 Survival needs, without a browser:   npx tsx scripts/test-survival.mts
//  1. COMPILE: settings at their edges make events that compile as runtime.ts compile() does.
//  2. PLAY: needs drain; a refill node refills (and pauses the drain); an empty need hurts hp; health regens; live off freezes.
// (survival isn't in behaviours/index.ts's list yet -- it is put in it here, in memory.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';
import { survival, needList, zoneList } from '../src/behaviours/survival.ts';

if (!BEHAVIOUR_MAP[survival.id]) { BEHAVIOURS.push(survival); BEHAVIOUR_MAP[survival.id] = survival; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`x ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`); }
}
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const dt = game.dt;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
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
  alive = true; vars: Record<string, any> = {}; sent: string[] = [];
  events: { def: EventDef; fn: Fn }[] = [];
  constructor(public obj: ObjectDef, public game: Game, public x: number, public y: number, public w = obj.sprite.w, public h = obj.sprite.h) {}
  get name() { return this.obj.name; }
}
class Game {
  dt = 1 / 60; time = 0; vars: Record<string, any> = {}; instances: Inst[] = []; sent: string[] = [];
  names = new Proxy({}, { has: () => false });
  all(names: unknown) { const want = String(names).split(',').map((n) => n.trim()); return this.instances.filter((i) => i.alive && want.includes(i.name)); }
  send(message: string, to?: Inst) { this.sent.push(message); for (const ev of (to?.events ?? [])) if (ev.def.type === 'message' && ev.def.param === message) ev.fn(to, this, null); }
  make(obj: ObjectDef, x: number, y: number) {
    const inst = new Inst(obj, this, x, y);
    inst.events = [...behaviourEvents(obj), ...obj.events].map((def) => ({ def, fn: compileEvent(def) }));
    this.instances.push(inst);
    for (const ev of inst.events) if (ev.def.type === 'create') ev.fn(inst, this, null);
    return inst;
  }
  play(seconds: number) { for (let i = 0; i < Math.round(seconds / this.dt); i++) { this.time += this.dt; for (const inst of this.instances) for (const ev of inst.events) if (ev.def.type === 'step') ev.fn(inst, this, null); } }
}
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b} (±${tol})`);

// 1. COMPILE / PARSE
test('parsing', () => {
  assert.deepEqual(needList('Hunger 0.5, thirst: 1, warmth=2, energy, Hunger 9, x 3'), [{ name: 'Hunger', drain: 0.5 }, { name: 'thirst', drain: 1 }, { name: 'warmth', drain: 2 }, { name: 'energy', drain: 0.3 }]);
  assert.deepEqual(zoneList('Nest:*:8, Pond:thirst:10, Fire, Bob\'s "Hut":all'), [
    { node: 'Nest', need: '*', rate: 8 }, { node: 'Pond', need: 'thirst', rate: 10 }, { node: 'Fire', need: '*', rate: 5 }, { node: 'Bob\'s "Hut"', need: '*', rate: 5 }]);
});
for (const extra of [{}, { needs: 'energy 0.2, warmth 0.1', zones: 'Nest:*:8, Fire:warmth:6', health: 'Hit points', reach: 10 }, { needs: '', zones: 'It\'s "x"', live: false, pause: false }, { harm: -1, regen: 'abc', most: 0, regenAt: 500 }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Ant');
    const use = withUse(obj, 'survival', extra);
    const evs = eventsOf(use, obj);
    assert.equal(evs.length, 2);
    for (const ev of evs) {
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c) && !/^(const|let)\s/m.test(c), `${ev.type}: style rules`);
      }
    }
    for (const o of survival.optional ?? []) compileEvent(o.make(use.settings as Settings, obj));
    survival.summary?.(use.settings as Settings); survival.warn?.(use.settings as Settings, obj);
  });
}

// 2. PLAY
function ant(settings: Settings, hp = 10) {
  const g = new Game();
  const o = node('Ant');
  withUse(o, 'survival', settings);
  const a = g.make(o, 0, 0);
  a.vars.hp = hp; a.vars.hpMax = 10;
  return { g, a };
}
test('needs start full and drain at their rates', () => {
  const { g, a } = ant({ needs: 'hunger 2, thirst 5' });
  assert.equal(a.vars.hunger, 100); assert.equal(a.vars.thirstMax, 100);
  g.play(10);
  near(a.vars.hunger, 80, 0.5, 'hunger'); near(a.vars.thirst, 50, 0.5, 'thirst');
});
test('an empty need hurts hp, tells "starving"; refilling tells "fed"', () => {
  const { g, a } = ant({ needs: 'thirst 50', zones: 'Pond:thirst:100', harm: 2, regen: 0 });
  g.play(3);
  assert.equal(a.vars.thirst, 0);
  assert.equal(a.vars._survival.starving, 'thirst');
  assert.ok(g.sent.includes('starving'));
  near(a.vars.hp, 10 - 2, 0.1, 'hp after ~1 s starving');
  g.make(node('Pond', [], 100), -10, -10);
  g.play(1);
  assert.ok(a.vars.thirst > 90, `refilled (${a.vars.thirst})`);
  assert.equal(a.vars._survival.starving, '');
  assert.ok(g.sent.includes('fed'));
});
test('a zone only refills its need; inside, the others do not drain (unless pause is off)', () => {
  for (const pause of [true, false]) {
    const { g, a } = ant({ needs: 'hunger 10, thirst 10', zones: 'Pond:thirst:0', pause });
    g.make(node('Pond', [], 100), 0, 0);
    g.play(2);
    assert.ok(a.vars._survival.inside);
    if (pause) assert.equal(a.vars.hunger, 100); else near(a.vars.hunger, 80, 0.5, 'drains');
  }
});
test('reach: outside it but near counts', () => {
  const { g, a } = ant({ needs: 'hunger 10', zones: 'Nest:*:0', reach: 30 });
  g.make(node('Nest', [], 20), 40, 0);
  g.play(1);
  assert.ok(a.vars._survival.inside);
});
test('health regens only while every need is above the threshold, never past its most', () => {
  const { g, a } = ant({ needs: 'hunger 0', regen: 1, regenAt: 40 }, 5);
  g.play(2);
  near(a.vars.hp, 7, 0.1, 'regen');
  g.play(10);
  assert.equal(a.vars.hp, 10);
  a.vars.hp = 5; a.vars.hunger = 30;
  g.play(1);
  assert.equal(a.vars.hp, 5);
});
test('live off freezes everything; on again resumes', () => {
  const { g, a } = ant({ needs: 'hunger 10', live: false });
  g.play(2);
  assert.equal(a.vars.hunger, 100);
  a.vars._survival.live = true;
  g.play(1);
  near(a.vars.hunger, 90, 0.5, 'drains now');
});
test('a need given a value of its own keeps it; no health variable is no problem', () => {
  const g = new Game();
  const o = node('Ant'); withUse(o, 'survival', { needs: 'energy 1', health: 'life' });
  const a = g.make(o, 0, 0);
  a.vars.energy = 0;
  g.play(1);
  assert.equal(a.vars.energy, 0);
  assert.equal(a.vars.life, undefined);
});

if (failures.length) { console.log(failures.join('\n')); console.log(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`ok: ${passed} passed`);
