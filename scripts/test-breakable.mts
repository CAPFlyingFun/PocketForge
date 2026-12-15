// scripts/test-breakable.mts
// ------------------------------------------------------------
// 🧱 Tests for 🧱 Breakable, without a browser:   npx tsx scripts/test-breakable.mts
//  1. COMPILE: settings at their edges make events that compile as runtime.ts compile() does.
//  2. PLAY (a small stand-in game, with the real ❤️ Health and 🎒 Loot drop): hits, damage, shake, debris, respawn,
//     touching, speed, landing, loot, teams. (breakable isn't in index.ts's list yet: put in it here.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';
import { breakable } from '../src/behaviours/breakable.ts';
import { lootDrop } from '../src/behaviours/lootDrop.ts';
import { health } from '../src/behaviours/health.ts';

for (const d of [breakable, health, lootDrop]) if (!BEHAVIOUR_MAP[d.id]) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`x ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ')}`); }
}
type Fn = (self: unknown, game: unknown, other: unknown) => void;
const wrap = (def: EventDef) => `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
const compileEvent = (def: EventDef): Fn => new Function('self', 'game', 'other', wrap(def)) as Fn;
const node = (name: string, events: EventDef[] = [], extra: Partial<ObjectDef> = {}, size = 20): ObjectDef =>
  ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '🐞', color: '#fff', w: size, h: size }, events, ...extra });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  assert.ok(use, `${id} added`);
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};

let nextId = 1;
class Inst {
  hspeed = 0; vspeed = 0; alive = true; dragging = false; visible = true;
  vars: Record<string, any> = {};
  readonly id = nextId++;
  events: { def: EventDef; fn: Fn }[] = [];
  angle = 0; angleUsed = false;
  cooldowns = new Map<string, number>();
  flashed = 0; emoji = '🧱'; color = '#c80';
  constructor(public obj: ObjectDef, public game: Game, public x: number, public y: number, public w = obj.sprite.w, public h = obj.sprite.h) {}
  get name() { return this.obj.name; }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get team(): string { const t = this.vars.team; return t === undefined || t === null ? '' : String(t); }
  destroy() { this.alive = false; }
  flash(_s: number) { this.flashed++; }
  burst(..._a: unknown[]) {}
  /** (runtime.ts turnToward, as it is, without smoothing) */
  turnToward(want: number, maxTurn = 0) {
    const from = this.angleUsed ? this.angle : 0;
    const turn = ((((want - from) % 360) + 540) % 360) - 180;
    const k = this.game.dt * 60;
    const step = maxTurn > 0 ? Math.max(-maxTurn * k, Math.min(maxTurn * k, turn)) : turn;
    this.angle = ((from + step) % 360 + 360) % 360; this.angleUsed = true;
    return Math.abs(turn - step);
  }
  touches(o: Inst) { return this.x < o.x + o.w && o.x < this.x + this.w && this.y < o.y + o.h && o.y < this.y + this.h; }
  ready(name = 'fire', seconds = 0.5) {
    const last = this.cooldowns.get(name);
    if (last !== undefined && this.game.time - last < seconds) return false;
    this.cooldowns.set(name, this.game.time);
    return true;
  }
}
interface Call { fn: string; args: unknown[] }
class Game {
  friendlyFire = false;
  width = 800; height = 600; time = 0; dt = 1 / 60;
  vars: Record<string, any> = {};
  names = {};
  bursts: unknown[][] = [];
  burst(...a: unknown[]) { this.bursts.push(a); }
  instances: Inst[] = [];
  sent: string[] = [];
  controlledInst: Inst | null = null;
  selected: unknown = null;
  /** what was drawn this frame */
  calls: Call[] = [];
  alpha = 1;
  draw: any = new Proxy({}, { get: (_t, k) => (k === 'alpha' ? this.alpha : (...args: unknown[]) => { this.calls.push({ fn: String(k), args }); }), set: (_t, k, v) => { if (k === 'alpha') this.alpha = v; return true; } });
  get controlled() { const c = this.controlledInst; return c && c.alive ? c : null; }
  canHurt(by: any, who: any): boolean {
    if (!by || !who || by === who) return false;
    const team = by.team;
    return !team || team !== who.team || this.friendlyFire;
  }
  random(a = 0, b = 1) { return a + Math.random() * (b - a); }
  pointDirection(x1: number, y1: number, x2: number, y2: number) { return (((Math.atan2(-(y2 - y1), x2 - x1) * 180) / Math.PI) + 360) % 360; }
  all(names: unknown) { const want = String(names).split(',').map((n) => n.trim()).filter(Boolean); return this.instances.filter((i) => i.alive && want.includes(i.name)); }
  warnOnce(_m: string) {}
  send(message: string, to?: unknown) {
    const from = this.cur;
    const who = to instanceof Inst ? [to] : this.instances.filter((i) => i.alive);
    for (const i of who) {
      this.sent.push(`${i.name}:${message}<${from?.name ?? ''}`);
      for (const ev of i.events) if (ev.def.type === 'message' && (ev.def.param ?? '') === message) this.run(ev.fn, i, from);
    }
  }
  cur: Inst | null = null;
  run(fn: Fn, inst: Inst, other: Inst | null = null) { if (!inst.alive) return; const was = this.cur; this.cur = inst; try { fn(inst, this, other); } finally { this.cur = was; } }
  make(obj: ObjectDef, x: number, y: number) {
    const inst = new Inst(obj, this, x, y);
    inst.events = [...behaviourEvents(obj), ...obj.events].filter((d) => !d.off).map((def) => ({ def, fn: compileEvent(def) }));
    this.instances.push(inst);
    for (const ev of inst.events) if (ev.def.type === 'create') this.run(ev.fn, inst);
    return inst;
  }
  roomStart() { for (const i of this.instances) for (const ev of i.events) if (ev.def.type === 'roomStart') this.run(ev.fn, i); }
  frame() {
    this.time += this.dt;
    const f = this.dt * 60;
    for (const i of this.instances.slice()) if (i.alive) { i.x += i.hspeed * f; i.y += i.vspeed * f; }
    for (const i of this.instances) if (i.alive) for (const ev of i.events) if (ev.def.type === 'stepEnd') this.run(ev.fn, i);
    this.instances = this.instances.filter((i) => i.alive);
  }
  play(seconds: number) { const n = Math.round(seconds / this.dt); for (let i = 0; i < n; i++) this.frame(); }
  drawAll() { this.calls = []; for (const i of this.instances) for (const ev of i.events) if (ev.def.type === 'draw') this.run(ev.fn, i); }
  count(what: string) { return this.sent.filter((m) => m.split('<')[0].endsWith(':' + what)).length; }
}

// ============================================================
// 1. COMPILE
// ============================================================
for (const extra of [{}, { hits: 5 }, { hits: 3, touchTag: 'Boulder, Axe', breakSpeed: 4 }, { debris: 8, respawn: 3 }, { breakSpeed: 6, respawn: 1, debris: 0 }, { touchTag: 'Bob\'s "Hut", Orc' }, { hits: -4, debris: 99, respawn: 'abc', breakSpeed: -1, touchTag: '' }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Crate');
    const use = withUse(obj, 'breakable', extra);
    const evs = eventsOf(use, obj);
    assert.ok(evs.length >= 4);
    for (const ev of evs) {
      assert.equal(ev.group, breakable.name);
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c) && !/^(const|let)\s/m.test(c), `${ev.type}: style rules`);
      }
    }
    for (const o of breakable.optional ?? []) compileEvent(o.make(use.settings as Settings, obj));
    breakable.summary?.(use.settings as Settings); breakable.warn?.(use.settings as Settings, obj);
  });
}
test('group is ❤️ Health & fighting', () => assert.equal(breakable.group, '❤️ Health & fighting'));

// ============================================================
// 2. PLAY
// ============================================================
const sender = (g: Game, damage?: number) => { const o = node('Hitter'); const i = g.make(o, 500, 500); if (damage !== undefined) i.vars.damage = damage; return i; };
const setup = (settings: Settings = {}) => {
  const g = new Game();
  const crate = g.make(withUse(node('Crate'), 'breakable', settings) && (() => { const o = node('Crate'); withUse(o, 'breakable', settings); return o; })(), 100, 100);
  return { g, crate };
};

test('starts with hitsLeft = hits (default 1)', () => {
  assert.equal(setup().crate.vars.hitsLeft, 1);
  assert.equal(setup({ hits: 4 }).crate.vars.hitsLeft, 4);
});
test('one hit breaks a default crate: "broke" and "died" told, destroyed', () => {
  const { g, crate } = setup();
  g.send('damage', crate); // (sent by nobody: no sender)
  assert.equal(crate.alive, true, 'a message with no sender is not a hit');
  const s = sender(g); g.cur = s; g.send('damage', crate); g.cur = null;
  assert.equal(g.count('broke'), 1); assert.equal(g.count('died'), 1);
  assert.equal(crate.alive, false);
});
test('N hits: cracked each time (not the last), hitsLeft counts down, then broke', () => {
  const { g, crate } = setup({ hits: 3 });
  const s = sender(g);
  const hitIt = () => { g.cur = s; g.send('attack', crate); g.cur = null; };
  hitIt(); assert.equal(crate.vars.hitsLeft, 2); assert.equal(g.count('cracked'), 1); assert.equal(crate.alive, true);
  hitIt(); assert.equal(crate.vars.hitsLeft, 1); assert.equal(g.count('cracked'), 2);
  hitIt(); assert.equal(crate.vars.hitsLeft, 0); assert.equal(g.count('cracked'), 2, 'the last hit breaks, not cracks');
  assert.equal(g.count('broke'), 1); assert.equal(crate.alive, false);
});
test('damage: a strong hit takes more off ("damage" 3 against 5 hits)', () => {
  const { g, crate } = setup({ hits: 5 });
  const s = sender(g, 3); g.cur = s; g.send('damage', crate); g.cur = null;
  assert.equal(crate.vars.hitsLeft, 2);
  g.cur = s; g.send('damage', crate); g.cur = null;
  assert.equal(crate.alive, false, '3 + 3 breaks 5');
});
test('damage 0 does nothing; a missing damage variable is 1', () => {
  const { g, crate } = setup({ hits: 2 });
  const zero = sender(g, 0); g.cur = zero; g.send('damage', crate); g.cur = null;
  assert.equal(crate.vars.hitsLeft, 2);
  const plain = sender(g); g.cur = plain; g.send('damage', crate); g.cur = null;
  assert.equal(crate.vars.hitsLeft, 1);
});
test('a hit flashes it', () => {
  const { g, crate } = setup({ hits: 2 });
  const s = sender(g); g.cur = s; g.send('damage', crate); g.cur = null;
  assert.equal(crate.flashed, 1);
});
test('its own team does not hurt it (game.canHurt)', () => {
  const { g, crate } = setup({ hits: 2 });
  crate.vars.team = 'red';
  const s = sender(g); s.vars.team = 'red'; g.cur = s; g.send('damage', crate); g.cur = null;
  assert.equal(crate.vars.hitsLeft, 2);
});
test('shake: it jitters for a moment after a hit and ends exactly where it began', () => {
  const { g, crate } = setup({ hits: 3 });
  const s = sender(g); g.cur = s; g.send('damage', crate); g.cur = null;
  let moved = false;
  for (let i = 0; i < 6; i++) { g.frame(); if (crate.x !== 100) moved = true; }
  assert.ok(moved, 'it shook');
  g.play(0.5);
  assert.equal(crate.x, 100, 'put back'); assert.equal(crate.y, 100);
});
test('shake is put back even if something moved it meanwhile (only the jitter is undone)', () => {
  const { g, crate } = setup({ hits: 3 });
  const s = sender(g); g.cur = s; g.send('damage', crate); g.cur = null;
  g.frame(); crate.x += 50; g.play(0.5);
  assert.equal(crate.x, 150);
});
test('debris: that many bursts of its own emoji at its middle; none when 0', () => {
  const a = setup({ debris: 5 }); const s = sender(a.g); a.g.cur = s; a.g.send('damage', a.crate); a.g.cur = null;
  assert.equal(a.g.bursts.length, 1); assert.equal(a.g.bursts[0][0], '🧱'); assert.equal(a.g.bursts[0][3], 5);
  assert.equal(a.g.bursts[0][1], a.crate.cx);
  const b = setup({ debris: 0 }); const s2 = sender(b.g); b.g.cur = s2; b.g.send('damage', b.crate); b.g.cur = null;
  assert.equal(b.g.bursts.length, 0);
});
test('debris: a node with no emoji bursts sparks', () => {
  const { g, crate } = setup({ debris: 2 }); crate.emoji = '';
  const s = sender(g); g.cur = s; g.send('damage', crate); g.cur = null;
  assert.equal(g.bursts[0][0], 'sparks');
});
test('respawn: hides instead of being destroyed, comes back whole after the time, tells "rebuilt"', () => {
  const { g, crate } = setup({ hits: 2, respawn: 1 });
  const s = sender(g, 5); g.cur = s; g.send('damage', crate); g.cur = null;
  assert.equal(crate.alive, true); assert.equal(crate.visible, false); assert.equal(g.count('broke'), 1);
  g.play(0.5); assert.equal(crate.visible, false);
  g.cur = s; g.send('damage', crate); g.cur = null; assert.equal(g.count('broke'), 1, 'nothing hits it while it is gone');
  g.play(0.7); assert.equal(crate.visible, true); assert.equal(crate.vars.hitsLeft, 2); assert.equal(g.count('rebuilt'), 1);
  assert.equal(crate.x, 100);
  g.cur = s; g.send('damage', crate); g.cur = null; assert.equal(crate.vars.hitsLeft, 2 - 5 < 0 ? 0 : 1, 'a damage-5 hit breaks it again');
  assert.equal(g.count('broke'), 2);
});
test('touchTag: each node that starts touching it is one hit; staying on it is not more', () => {
  const g = new Game();
  const o = node('Crate'); withUse(o, 'breakable', { hits: 3, touchTag: 'Boulder' });
  const crate = g.make(o, 100, 100);
  const rock = g.make(node('Boulder'), 500, 500);
  const other = g.make(node('Bird'), 105, 105);
  g.play(0.2); assert.equal(crate.vars.hitsLeft, 3, 'an unnamed node does nothing');
  rock.x = 105; rock.y = 105; g.play(0.5);
  assert.equal(crate.vars.hitsLeft, 2, 'one hit however long it stays');
  rock.x = 500; g.play(0.2); rock.x = 105; g.play(0.2);
  assert.equal(crate.vars.hitsLeft, 1, 'touching again is another');
  void other;
});
test('breakSpeed + touchTag: a named node counts only moving fast enough', () => {
  const g = new Game();
  const o = node('Crate'); withUse(o, 'breakable', { hits: 2, touchTag: 'Boulder', breakSpeed: 5 });
  const crate = g.make(o, 100, 100);
  const rock = g.make(node('Boulder'), 105, 105);
  g.play(0.3); assert.equal(crate.vars.hitsLeft, 2, 'resting against it: no hit');
  rock.x = 400; g.play(0.1); rock.hspeed = 8; rock.x = 60; rock.y = 100; g.play(0.1);
  assert.ok(crate.vars.hitsLeft < 2 || !crate.alive, 'fast: a hit');
});
test('breakSpeed alone: the hero hitting it fast counts, slowly does not', () => {
  const g = new Game();
  const hero = g.make(node('Hero'), 400, 400); g.controlledInst = hero;
  const o = node('Crate'); withUse(o, 'breakable', { hits: 2, breakSpeed: 4 });
  const crate = g.make(o, 100, 100);
  hero.x = 105; hero.y = 105; hero.hspeed = 1; g.play(0.3);
  assert.equal(crate.vars.hitsLeft, 2);
  hero.x = 400; g.play(0.1); hero.hspeed = 6; hero.x = 90; hero.y = 100; g.play(0.05);
  assert.equal(crate.vars.hitsLeft, 1);
});
test('breakSpeed: it takes a hit itself when it falls fast and is stopped (landing)', () => {
  const g = new Game();
  const o = node('Crate'); withUse(o, 'breakable', { hits: 2, breakSpeed: 5 });
  const crate = g.make(o, 100, 100);
  crate.vspeed = 8; g.play(0.2); assert.equal(crate.vars.hitsLeft, 2, 'falling is not a hit');
  crate.vspeed = 0; g.play(0.1);
  assert.equal(crate.vars.hitsLeft, 1, 'landing is');
  crate.vspeed = 2; g.play(0.1); crate.vspeed = 0; g.play(0.1);
  assert.equal(crate.vars.hitsLeft, 1, 'a slow stop is not');
});
test('a dragged crate is not hit by landing/touching', () => {
  const g = new Game();
  const o = node('Crate'); withUse(o, 'breakable', { breakSpeed: 5 });
  const crate = g.make(o, 100, 100);
  crate.dragging = true; crate.vspeed = 8; g.play(0.1); crate.vspeed = 0; g.play(0.1);
  assert.equal(crate.alive, true);
});
test('loot: 🎒 Loot drop (when its Health runs out) on the same node drops from "died", without any dependency', () => {
  const g = new Game();
  const o = node('Crate'); withUse(o, 'breakable', { hits: 1 }); withUse(o, 'lootDrop', { when: 'died', table: 'coin:1:3' });
  const crate = g.make(o, 100, 100);
  const s = sender(g); g.cur = s; g.send('damage', crate); g.cur = null;
  assert.equal(g.vars.coin, 3);
});
test('loot: a user "When it gets broke" event runs', () => {
  const g = new Game();
  const o = node('Crate'); withUse(o, 'breakable', {});
  o.events.push({ type: 'message', param: 'broke', actions: [{ block: 'code', args: { code: 'game.vars.smashed = (game.vars.smashed || 0) + 1;\n' } }] } as EventDef);
  const crate = g.make(o, 100, 100);
  const s = sender(g); g.cur = s; g.send('damage', crate); g.cur = null;
  assert.equal(g.vars.smashed, 1);
});
test('it works with ❤️ Health on the same node without trouble (both take the damage)', () => {
  const g = new Game();
  const o = node('Crate'); withUse(o, 'health', { most: 10, bar: 'never', safe: 0 }); withUse(o, 'breakable', { hits: 2 });
  const crate = g.make(o, 100, 100);
  const s = sender(g, 1); g.cur = s; g.send('damage', crate); g.cur = null;
  assert.equal(crate.vars.hitsLeft, 1); assert.equal(crate.vars.hp, 9);
});
test('warn: broken by its own kind', () => {
  const obj = node('Crate'); const use = withUse(obj, 'breakable', { touchTag: 'Crate' });
  assert.ok(breakable.warn?.(use.settings as Settings, obj));
  assert.equal(breakable.warn?.({}, obj), null);
});

console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(f);
process.exit(failures.length ? 1 : 0);
