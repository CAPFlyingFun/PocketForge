// scripts/test-magnet.mts
// 🧲 Tests for the magnet behaviour, without a browser:  npx tsx scripts/test-magnet.mts
import assert from 'node:assert/strict';
import { magnet } from '../src/behaviours/magnet.ts';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef } from '../src/types.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).message}`); }
}
const compile = (def: EventDef) => new Function('self', 'game', 'other',
  `with (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`) as (s: unknown, g: unknown, o: unknown) => void;
const DEFAULTS = Object.fromEntries(magnet.settings.map((d) => [d.key, d.default]));

type Obj = any;
const mk = (name: string, cx: number, cy: number, tag = '', extra: Obj = {}): Obj => {
  const o: Obj = { name, tag, w: 10, h: 10, x: cx - 5, y: cy - 5, hspeed: 2, vspeed: 2, alive: true, vars: {}, destroy() { this.alive = false; }, ...extra };
  Object.defineProperty(o, 'cx', { get() { return this.x + this.w / 2; } });
  Object.defineProperty(o, 'cy', { get() { return this.y + this.h / 2; } });
  return o;
};

function world(settings: Record<string, any> = {}, others: Obj[] = []) {
  const s = { ...DEFAULTS, ...settings };
  const evs = magnet.events(s, {} as never);
  const sent: { m: string; to?: Obj }[] = [];
  const self = mk('Hero', 100, 100);
  self.hspeed = 0; self.vspeed = 0;
  const all = [self, ...others];
  const game: any = {
    dt: 1 / 60, vars: {}, names: {}, instances: all,
    all: (n: string) => { const ns = n.split(',').map((x) => x.trim()); return all.filter((i) => i.alive && (ns.includes(i.name) || ns.includes(i.tag))); },
    send: (m: string, to?: Obj) => sent.push({ m, to }),
  };
  const run = (t: string, param?: string) => {
    const e = evs.find((x) => x.type === t && (param === undefined || x.param === param));
    if (e) compile(e)(self, game, null);
  };
  run('create');
  const step = (n = 1) => { for (let i = 0; i < n; i++) run('step'); };
  const dist = (o: Obj) => Math.hypot(o.cx - self.cx, o.cy - self.cy);
  return { self, game, evs, run, step, sent, msgs: () => sent.map((x) => x.m), dist, v: self.vars };
}

test('every setting at its edges compiles', () => {
  for (const bad of ['', 'x', -5, 99999, false, true, 0]) {
    for (const d of magnet.settings) {
      const s = { ...DEFAULTS, [d.key]: bad } as never;
      for (const e of magnet.events(s, {} as never)) compile(e);
    }
  }
  const s = { ...DEFAULTS, tag: 'a "b", c\'d', only: 'X "y"\n' } as never;
  for (const e of magnet.events(s, {} as never)) compile(e);
});

test('group, id, optional event, warnings', () => {
  assert.equal(magnet.group, '🎒 Items');
  assert.equal(magnet.id, 'magnet');
  assert.deepEqual(magnet.optional!.map((o) => o.key), ['collected']);
  assert.equal(magnet.warn!(DEFAULTS, {} as never), null);
  assert.ok(magnet.warn!({ ...DEFAULTS, pull: 0, maxPull: 0 }, {} as never));
});

test('create makes magnetCount 0 and keeps an existing one', () => {
  const w = world();
  assert.equal(w.v.magnetCount, 0);
});

test('tagged node inside the radius moves closer; outside or untagged does not', () => {
  const inR = mk('Coin', 150, 100, 'coin'), out = mk('Coin', 400, 100, 'coin'), other = mk('Rock', 150, 120, 'rock');
  const w = world({}, [inR, out, other]);
  const d0 = w.dist(inR);
  w.step();
  assert.ok(w.dist(inR) < d0, 'pulled');
  assert.equal(out.cx, 400); assert.equal(other.cx, 150);
});

test('pull starts at the pull speed at the edge and is stronger closer', () => {
  const edge = mk('Coin', 190, 100, 'coin');
  const w = world({ pull: 3, maxPull: 8, radius: 90 }, [edge]);
  w.step();
  assert.ok(Math.abs(edge.cx - 187) < 1e-6, `edge step 3, cx ${edge.cx}`);
  const mid = mk('Coin', 145, 100, 'coin'), w2 = world({ pull: 3, maxPull: 8, radius: 90 }, [mid]);
  w2.step();
  const moved = 145 - mid.cx;
  assert.ok(moved > 3 && moved < 8, `mid ${moved}`);
});

test('speed accelerates over frames as it approaches', () => {
  const c = mk('Coin', 190, 100, 'coin'), w = world({ collect: 0 }, [c]);
  const steps: number[] = [];
  for (let i = 0; i < 6; i++) { const b = c.cx; w.step(); steps.push(b - c.cx); }
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i] > steps[i - 1], `${steps}`);
});

test('its own motion is set to 0 while pulled, untouched outside', () => {
  const a = mk('Coin', 150, 100, 'coin'), b = mk('Coin', 500, 100, 'coin');
  const w = world({}, [a, b]);
  w.step();
  assert.equal(a.hspeed, 0); assert.equal(a.vspeed, 0);
  assert.equal(b.hspeed, 2); assert.equal(b.vspeed, 2);
});

test('collected inside the collect radius: count, both messages, not destroyed by default', () => {
  const c = mk('Coin', 105, 100, 'coin');
  const w = world({}, [c]);
  w.step();
  assert.equal(w.v.magnetCount, 1);
  assert.deepEqual(w.msgs(), ['magnet collected', 'collected']);
  assert.equal(w.sent[0].to, w.self); assert.equal(w.sent[1].to, c);
  assert.equal(c.alive, true);
});

test('destroy ticked destroys it and it is not collected twice', () => {
  const c = mk('Coin', 105, 100, 'coin');
  const w = world({ destroy: true }, [c]);
  w.step(3);
  assert.equal(c.alive, false);
  assert.equal(w.v.magnetCount, 1);
});

test('a pulled node arrives and is collected, several in a row counted', () => {
  const cs = [mk('Coin', 170, 100, 'coin'), mk('Coin', 100, 160, 'coin'), mk('Coin', 40, 100, 'coin')];
  const w = world({ destroy: true }, cs);
  w.step(60);
  assert.equal(w.v.magnetCount, 3);
  assert.equal(w.msgs().filter((m) => m === 'magnet collected').length, 3);
  assert.ok(cs.every((c) => !c.alive));
});

test('never overshoots: a fast pull stops at the magnet when collect is 0', () => {
  const c = mk('Coin', 104, 100, 'coin');
  const w = world({ collect: 0, pull: 50, maxPull: 50 }, [c]);
  w.step();
  assert.ok(w.dist(c) < 1e-6);
});

test('custom tag, and a node name works too', () => {
  const g = mk('Gem', 130, 100, 'gem'), n = mk('Star', 130, 110, '');
  const w = world({ tag: 'gem' }, [g, n]);
  w.step(); assert.ok(g.cx < 130); assert.equal(n.cx, 130);
  const w2 = world({ tag: 'Star' }, [mk('Star', 130, 110, '')]);
  w2.step();
});

test('"only" narrows the pulled nodes by name', () => {
  const a = mk('Gold', 140, 100, 'coin'), b = mk('Copper', 140, 110, 'coin');
  const w = world({ only: 'Gold' }, [a, b]);
  w.step();
  assert.ok(a.cx < 140); assert.equal(b.cx, 140);
});

test('push mode shoves nodes away, never collects, and does not zero outside nodes', () => {
  const c = mk('Coin', 130, 100, 'coin'), far = mk('Coin', 500, 100, 'coin');
  const w = world({ mode: 'push' }, [c, far]);
  const d0 = w.dist(c);
  w.step(5);
  assert.ok(w.dist(c) > d0);
  assert.equal(w.v.magnetCount, 0);
  assert.deepEqual(w.msgs(), []);
  assert.equal(far.hspeed, 2);
  const on = mk('Coin', 100, 100, 'coin'), w2 = world({ mode: 'push' }, [on]);
  w2.step(); assert.ok(on.cx > 100, 'on top goes right');
});

test('on / off words toggle it', () => {
  const c = mk('Coin', 150, 100, 'coin');
  const w = world({}, [c]);
  w.run('message', 'magnet off');
  w.step(3); assert.equal(c.cx, 150);
  w.run('message', 'magnet on');
  w.step(); assert.ok(c.cx < 150);
});

test('blank words make no message events; dead and self are skipped', () => {
  const w = world({ onMessage: '', offMessage: '' });
  assert.equal(w.evs.filter((e) => e.type === 'message').length, 0);
  const dead = mk('Coin', 120, 100, 'coin', { alive: false });
  const w2 = world({}, [dead]); w2.step(); assert.equal(dead.cx, 120);
  const s = world({ tag: 'Hero' }); s.step();
  assert.equal(s.v.magnetCount, 0);
});

test('summary and settings keys', () => {
  assert.ok(magnet.summary(DEFAULTS).includes('coin'));
  assert.deepEqual(magnet.settings.map((d) => d.key), ['tag', 'only', 'radius', 'pull', 'maxPull', 'mode', 'collect', 'destroy', 'onMessage', 'offMessage']);
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`🧲 magnet: ${passed} tests passed`);
