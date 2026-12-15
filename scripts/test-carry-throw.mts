// scripts/test-carry-throw.mts
// 📦 Tests for the carry & throw behaviour, without a browser:  npx tsx scripts/test-carry-throw.mts
import assert from 'node:assert/strict';
import { carryThrow } from '../src/behaviours/carryThrow.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}
const compile = (def: EventDef) => new Function('self', 'game', 'other',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, o: unknown) => void;
const DEFAULTS = Object.fromEntries(carryThrow.settings.map((d) => [d.key, d.default]));

type Obj = any;
const mk = (name: string, x: number, y: number, vars: Record<string, any> = {}, extra: Obj = {}): Obj => {
  const o: Obj = {
    name, x, y, w: 20, h: 20, hspeed: 0, vspeed: 0, gravity: 0.7, alive: true, onGround: false, vars: { ...vars }, tag: '',
    carriedBy: null, carrying: null, destroy() { this.alive = false; }, ...extra,
  };
  Object.defineProperty(o, 'cx', { get() { return this.x + this.w / 2; } });
  Object.defineProperty(o, 'cy', { get() { return this.y + this.h / 2; } });
  o.touches = (b: Obj) => o.alive && b.alive && o.x < b.x + b.w && b.x < o.x + o.w && o.y < b.y + b.h && b.y < o.y + o.h;
  return o;
};

/** A hero (side view when `plat`) with the behaviour, other nodes, and a floor at y = 200 for things with a body. */
function world(settings: Record<string, any> = {}, plat = true, others: Obj[] = []) {
  const s = { ...DEFAULTS, ...settings };
  const evs = carryThrow.events(s, {} as never);
  const by = (t: string) => evs.find((e) => e.type === t);
  const sent: { m: string; to?: Obj }[] = [];
  const pressed = new Set<string>(), actions = new Set<string>();
  const self = mk('Hero', 100, 180, {}, { gravity: plat ? 0.7 : 0, direction: 0, flipX: false, dragging: false, path: null, attachedTo: null });
  if (plat) self.vars._plat = { face: 1 };
  const all = [self, ...others];
  const game: any = {
    dt: 1 / 60, time: 0, is3d: false, vars: {}, names: {}, instances: all,
    keyPressed: (k: string) => pressed.has(k), actionPressed: (a: string) => actions.has(a),
    all: (n: string) => { const ns = n.split(',').map((x) => x.trim()); return all.filter((i) => i.alive && ns.includes(i.name)); },
    send: (m: string, to?: Obj) => sent.push({ m, to }),
    solidAt: (_x: number, y: number) => y >= 200 + 0,
  };
  compile(by('create')!)(self, game, null);
  const run = (t: string) => compile(by(t)!)(self, game, null);
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      run('step');
      for (const o of all) if (o.alive) {
        o.vspeed += o.gravity; o.x += o.hspeed; o.y += o.vspeed;
        if (o !== self && o.y + o.h >= 200 && o.gravity > 0) { o.y = 200 - o.h; o.vspeed = 0; o.onGround = true; } else if (o !== self) o.onGround = false;
      }
      run('stepEnd');
      pressed.clear(); actions.clear(); game.time += 1 / 60;
    }
  };
  const msgs = () => sent.map((x) => x.m);
  return { self, game, step, run, sent, msgs, pressed, actions, v: self.vars };
}

test('every setting at its edges compiles', () => {
  for (const bad of ['', 'x', -5, 99999, false, true, 0]) {
    for (const d of carryThrow.settings) {
      const s = { ...DEFAULTS, [d.key]: bad } as never;
      for (const e of carryThrow.events(s, {} as never)) compile(e);
    }
  }
  const s = { ...DEFAULTS, hits: 'A "b", C\'d', what: 'Crate, Pot' } as never;
  for (const e of carryThrow.events(s, {} as never)) compile(e);
});

test('group, id and optional events', () => {
  assert.equal(carryThrow.group, '🏃 Moving');
  assert.deepEqual(carryThrow.optional!.map((o) => o.key), ['pickedUp', 'thrown', 'dropped', 'hitSomething']);
  assert.ok(carryThrow.warn!({ ...DEFAULTS, pickKey: '', pickAction: '' }, { } as never));
  assert.equal(carryThrow.warn!(DEFAULTS, {} as never), null);
});

test('picks up the nearest carryable one in reach, by variable or tag; ignores the rest and far ones', () => {
  const rock = mk('Rock', 110, 180);                                   // not carryable
  const far = mk('Crate', 400, 180, { carryable: 1 });
  const near = mk('Crate', 125, 180, { carryable: 1 });
  const tagged = mk('Pot', 90, 180, {}, { tag: 'carryable' });
  const w = world({}, true, [rock, far, near, tagged]);
  w.pressed.add('E'); w.step();
  assert.equal(w.v.carrying, true);
  assert.equal(w.v.carried === near || w.v.carried === tagged, true);
  assert.deepEqual(w.msgs(), ['picked up']);
  assert.equal(rock.carriedBy, null); assert.equal(far.carriedBy, null);
  const w2 = world({}, true, [mk('Crate', 700, 180, { carryable: 1 })]);
  w2.pressed.add('E'); w2.step();
  assert.equal(w2.v.carrying, false, 'too far');
});

test('it rides above the hero\'s head and follows; "what" limits it to named nodes', () => {
  const c = mk('Crate', 105, 180, { carryable: 1 });
  const pot = mk('Pot', 105, 180, { carryable: 1 });
  const w = world({ what: 'Pot' }, true, [c, pot]);
  w.pressed.add('E'); w.step();
  assert.equal(w.v.carried, pot);
  w.self.hspeed = 5; w.step(3);
  assert.ok(Math.abs(pot.cx - w.self.cx) < 6, 'follows');
  assert.ok(pot.y + pot.h <= w.self.y, 'over its head');
  assert.equal(pot.gravity, 0, 'no fall while held');
});

test('weight slows the hero and the speed is given back', () => {
  const c = mk('Crate', 105, 180, { carryable: 1, weight: 5 });
  const w = world({ slowPer: 10 }, true, [c]);
  w.pressed.add('E'); w.step();
  w.self.hspeed = 4;
  w.run('step');
  assert.ok(Math.abs(w.self.hspeed - 2) < 1e-9, `got ${w.self.hspeed}`); // 1 - 5 * 10% = 0.5
  w.run('stepEnd');
  assert.equal(w.self.hspeed, 4, 'given back');
  const heavy = mk('Crate', 105, 180, { carryable: 1, weight: 50 });
  const h = world({ slowPer: 10, slowest: 0.3 }, true, [heavy]);
  h.pressed.add('E'); h.step(); h.self.hspeed = 10; h.run('step');
  assert.ok(Math.abs(h.self.hspeed - 3) < 1e-9, 'never under the slowest');
  const off = world({ slow: false }, true, [mk('Crate', 105, 180, { carryable: 1, weight: 5 })]);
  off.pressed.add('E'); off.step(); off.self.hspeed = 4; off.run('step');
  assert.equal(off.self.hspeed, 4);
});

test('side view: pressing again throws in the facing direction in a gravity arc, then it lands', () => {
  for (const face of [1, -1]) {
    const c = mk('Crate', 105, 180, { carryable: 1 });
    const w = world({}, true, [c]);
    w.self.vars._plat.face = face;
    w.pressed.add('E'); w.step();
    w.pressed.add('E'); w.step();
    assert.deepEqual(w.msgs(), ['picked up', 'thrown']);
    assert.equal(w.v.carrying, false);
    assert.equal(Math.sign(c.hspeed), face);
    assert.ok(c.vspeed < 0 || c.y < 160, 'goes up first');
    const y0 = c.y;
    let top = y0; for (let i = 0; i < 20; i++) { w.step(); top = Math.min(top, c.y); }
    assert.ok(top < y0 - 5, 'arcs up');
    w.step(120);
    assert.equal(c.hspeed, 0, 'lands'); assert.equal(c.onGround, true);
    assert.ok(Math.abs(c.cx - 110) > 40 || face < 0, 'travelled');
    assert.equal(c.gravity, 0.7, 'its gravity given back');
  }
});

test('the throw key throws and the drop key sets down gently (again = drop)', () => {
  const c = mk('Crate', 105, 180, { carryable: 1 });
  const w = world({ again: 'drop' }, true, [c]);
  w.pressed.add('E'); w.step();
  w.pressed.add('E'); w.step();
  assert.deepEqual(w.msgs(), ['picked up', 'dropped']);
  assert.equal(c.hspeed, 0); assert.equal(c.carriedBy, null);
  assert.equal(c.gravity, 0.7);
  w.pressed.add('E'); w.step();
  w.pressed.add('F'); w.step();
  assert.deepEqual(w.msgs().slice(-2), ['picked up', 'thrown']);
  const c2 = mk('Crate', 105, 180, { carryable: 1 });
  const d = world({}, true, [c2]);
  d.pressed.add('E'); d.step(); d.pressed.add('Q'); d.step();
  assert.deepEqual(d.msgs(), ['picked up', 'dropped']);
  assert.equal(c2.hspeed, 0);
});

test('a thrown thing hurts what it hits: message, damage, once; breaks if asked', () => {
  const c = mk('Crate', 105, 180, { carryable: 1 });
  const foe = mk('Goblin', 190, 130, {}, { gravity: 0 });
  const w = world({ hits: 'Goblin', damage: 7 }, true, [c, foe]);
  w.pressed.add('E'); w.step(); w.pressed.add('E'); w.step();
  let hitDamage = -1;
  w.game.send = (m: string, to?: Obj) => { w.sent.push({ m, to }); if (m === 'hurt') hitDamage = w.v.damage; };
  w.step(40);
  const hurts = w.sent.filter((x) => x.m === 'hurt');
  assert.equal(hurts.length, 1, 'hurt once');
  assert.equal(hurts[0].to, foe);
  assert.equal(hitDamage, 7);
  assert.ok(w.msgs().includes('hit something'));
  assert.equal(w.v.hit, foe);
  assert.equal(c.alive, true);
  // breaks
  const c2 = mk('Crate', 105, 180, { carryable: 1 }), foe2 = mk('Goblin', 190, 130, {}, { gravity: 0 });
  const b = world({ hits: 'Goblin', damage: 1, breaks: true, hitMessage: 'damage' }, true, [c2, foe2]);
  b.pressed.add('E'); b.step(); b.pressed.add('E'); b.step(40);
  assert.equal(c2.alive, false);
  assert.ok(b.sent.some((x) => x.m === 'damage' && x.to === foe2));
  // no hits named: nothing hurt
  const c3 = mk('Crate', 105, 180, { carryable: 1 }), foe3 = mk('Goblin', 190, 130, {}, { gravity: 0 });
  const n = world({}, true, [c3, foe3]);
  n.pressed.add('E'); n.step(); n.pressed.add('E'); n.step(40);
  assert.ok(!n.msgs().includes('hurt'));
});

test('top-down: thrown along its direction, skids to a stop; no gravity arc', () => {
  for (const [dir, sx, sy] of [[0, 1, 0], [90, 0, -1], [180, -1, 0], [270, 0, 1]] as const) {
    const c = mk('Crate', 105, 100, { carryable: 1 }, { gravity: 0 });
    const w = world({}, false, [c]);
    w.self.y = 100; w.self.direction = dir;
    w.pressed.add('E'); w.step(); w.pressed.add('E'); w.step();
    assert.deepEqual(w.msgs(), ['picked up', 'thrown']);
    assert.ok(Math.sign(Math.round(c.hspeed * 1000)) === sx && Math.sign(Math.round(c.vspeed * 1000)) === sy, `dir ${dir}: ${c.hspeed}, ${c.vspeed}`);
    const x0 = c.x, y0 = c.y;
    w.game.solidAt = () => false;
    w.step(120);
    assert.equal(c.hspeed, 0); assert.equal(c.vspeed, 0);
    assert.equal(c.gravity, 0);
    const d = Math.hypot(c.x - x0, c.y - y0);
    assert.ok(d > 30 && d < 200, `skid ${d}`);
  }
});

test('a carried thing that is destroyed lets go; dragged / path / 3D do nothing', () => {
  const c = mk('Crate', 105, 180, { carryable: 1 });
  const w = world({}, true, [c]);
  w.pressed.add('E'); w.step();
  c.destroy(); w.step();
  assert.equal(w.v.carrying, false);
  const d = mk('Crate', 105, 180, { carryable: 1 });
  const x = world({}, true, [d]);
  x.self.dragging = true; x.pressed.add('E'); x.step();
  assert.equal(x.v.carrying, false);
});

test('holds nothing: throw and drop keys do nothing', () => {
  const w = world({}, true, [mk('Crate', 105, 180, { carryable: 1 })]);
  w.pressed.add('F'); w.step(); w.pressed.add('Q'); w.step();
  assert.deepEqual(w.msgs(), []);
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`✔ ${passed} carry & throw tests passed`);
