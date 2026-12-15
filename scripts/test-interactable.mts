// scripts/test-interactable.mts
// ------------------------------------------------------------
// 🚪 Tests for 🚪 Interactable, without a browser:   npx tsx scripts/test-interactable.mts
//  1. COMPILE: each kind, settings at their edges, makes events that compile as runtime.ts compile() does.
//  2. PLAY (tiny stand-in game): a door sets the spawn + goes to a room, the spawn point moves the player; a chest gives once;
//     a switch toggles; a sign shows its text; "needs" locks; the key mode waits for the key.
// (interactable isn't in behaviours/index.ts's list yet -- it is put in it here, in memory.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type Settings } from '../src/behaviours/index.ts';
import { interactable } from '../src/behaviours/interactable.ts';

if (!BEHAVIOUR_MAP[interactable.id]) { BEHAVIOURS.push(interactable); BEHAVIOUR_MAP[interactable.id] = interactable; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`x ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`); }
}
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', 'other', wrap(def)) as Fn;
const node = (name: string, size = 20): ObjectDef => ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🚪', color: '#fff', w: size, h: size }, events: [] });
const withUse = (obj: ObjectDef, settings: Settings) => {
  const use = addBehaviour(obj, 'interactable')!;
  assert.ok(use, 'interactable added');
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

class Inst {
  alive = true; vars: Record<string, any> = {}; events: { def: EventDef; fn: Fn }[] = [];
  constructor(public name: string, public game: G, public x: number, public y: number, public w = 20, public h = 20, behaviourObj?: ObjectDef) {
    if (behaviourObj) this.events = behaviourEvents(behaviourObj).map((def) => ({ def, fn: compileEvent(def) }));
  }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  touches(o: Inst) { return this.x < o.x + o.w && this.x + this.w > o.x && this.y < o.y + o.h && this.y + this.h > o.y; }
}
class G {
  vars: Record<string, any> = {}; instances: Inst[] = []; controlled: Inst | null = null;
  names = {}; draw = { text: (...a: unknown[]) => this.drawn.push(String(a[0])) };
  drawn: string[] = []; messages: string[] = []; sent: string[] = []; rooms: string[] = []; keys = new Set<string>(); earned: Record<string, number> = {};
  all(n: string) { const w = n.split(',').map((x) => x.trim()); return this.instances.filter((i) => i.alive && w.includes(i.name)); }
  message(t: string) { this.messages.push(t); }
  gotoRoom(r: string, how?: string) { this.rooms.push(r + (how ? ':' + how : '')); }
  earn(n: string, a: number) { this.earned[n] = (this.earned[n] ?? 0) + a; }
  keyPressed(k: string) { return this.keys.has(k); }
  send(m: string, to: Inst) { this.sent.push(m); }
  add(o: ObjectDef, x: number, y: number) { const i = new Inst(o.name, this, x, y, 20, 20, o); this.instances.push(i); this.run(i, 'create'); return i; }
  run(i: Inst, type: string) { for (const e of i.events) if (e.def.type === type) e.fn(i, this, null); }
  frame() { for (const i of this.instances) { this.run(i, 'stepEnd'); this.run(i, 'draw'); } this.keys.clear(); }
}
const setup = (settings: Settings) => {
  const g = new G(); const o = node('Prop'); withUse(o, settings);
  const p = new Inst('Player', g, 500, 500); g.instances.push(p); g.controlled = p;
  const prop = g.add(o, 100, 100);
  return { g, p, prop };
};
const stand = (p: Inst) => { p.x = 105; p.y = 105; };

// 1. COMPILE
for (const kind of ['door', 'chest', 'switch', 'sign']) {
  for (const extra of [{}, { room: 'Cave "2"', spawn: "it's", name: 'Gold, "x"', message: 'Hi\nthere', needs: 'key', consume: true, how: 'key', key: 'F', prompt: 'Press F', here: 'A', reach: 0, by: 'Hero, Ant', transition: 'fade' }, { amount: 'abc', reach: -5 }]) {
    test(`compile: ${kind} ${JSON.stringify(extra)}`, () => {
      const obj = node('Prop'); const use = withUse(obj, { kind, ...extra });
      const evs = eventsOf(use, obj); assert.ok(evs.length >= 2);
      for (const ev of evs) { compileEvent(ev); for (const a of ev.actions) if (a.block === 'code') assert.ok(!/\bvar\s/.test(String(a.args.code))); }
      interactable.warn?.(use.settings, obj); interactable.summary?.(use.settings);
    });
  }
}

// 2. PLAY
test('door: walking on goes to the room with the spawn name', () => {
  const { g, p } = setup({ kind: 'door', room: 'Cave', spawn: 'west', transition: 'fade' });
  g.frame(); assert.deepEqual(g.rooms, []);
  stand(p); g.frame(); assert.deepEqual(g.rooms, ['Cave:fade']); assert.equal(g.vars._spawn, 'west');
  g.frame(); assert.equal(g.rooms.length, 1, 'once per arrival');
  assert.ok(g.sent.includes('used'));
});
test('spawn point moves the player', () => {
  const g = new G(); const o = node('Spot'); withUse(o, { kind: 'sign', here: 'west' });
  const p = new Inst('Player', g, 0, 0); g.instances.push(p); g.controlled = p;
  const spot = g.add(o, 300, 200); g.vars._spawn = 'west';
  g.run(spot, 'roomStart'); assert.equal(p.x, 300); assert.equal(p.y, 200); assert.equal(g.vars._spawn, '');
});
test('chest gives once', () => {
  const { g, p } = setup({ kind: 'chest', name: 'coins', amount: 5 });
  stand(p); g.frame(); g.frame(); p.x = 500; g.frame(); stand(p); g.frame();
  assert.equal(g.earned.coins, 5);
});
test('switch toggles', () => {
  const { g, p } = setup({ kind: 'switch', name: 'lever' });
  stand(p); g.frame(); assert.equal(g.vars.lever, true);
  p.x = 500; g.frame(); stand(p); g.frame(); assert.equal(g.vars.lever, false);
});
test('sign shows its message', () => {
  const { g, p } = setup({ kind: 'sign', message: 'Beware' });
  stand(p); g.frame(); assert.deepEqual(g.messages, ['Beware']);
});
test('needs locks, then opens and consumes', () => {
  const { g, p } = setup({ kind: 'door', room: 'Vault', needs: 'keys', consume: true });
  stand(p); g.frame(); assert.deepEqual(g.rooms, []); assert.ok(g.sent.includes('locked')); assert.ok(g.messages[0].includes('keys'));
  p.x = 500; g.frame(); g.vars.keys = 1; stand(p); g.frame();
  assert.deepEqual(g.rooms, ['Vault']); assert.equal(g.vars.keys, 0);
});
test('key mode waits for the key; prompt shows while near', () => {
  const { g, p } = setup({ kind: 'door', room: 'Inn', how: 'key', key: 'E', prompt: 'Press E' });
  stand(p); g.frame(); assert.deepEqual(g.rooms, []); assert.ok(g.drawn.includes('Press E'));
  g.keys.add('E'); g.frame(); assert.deepEqual(g.rooms, ['Inn']);
  p.x = 500; g.drawn = []; g.frame(); assert.deepEqual(g.drawn, []);
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} FAILED`); process.exit(1); }
console.log(`ok: ${passed} passed`);
