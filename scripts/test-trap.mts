// scripts/test-trap.mts
// ------------------------------------------------------------
// 🪤 Tests for 🪤 Trap, without a browser:   npx tsx scripts/test-trap.mts
//  1. COMPILE: settings at their edges make events that compile as runtime.ts compile() does.
//  2. PLAY (a small stand-in game, with the real ❤️ Health): arming, hidden, spikes, snare and its restore, bomb fuse and
//     radius, cycle phases, rearm, teams, messages. (trap isn't in index.ts's list yet: put in it here.)
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import { BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, behaviourEvents, eventsOf, setSetting, type BehaviourUse, type Settings } from '../src/behaviours/index.ts';
import { trap } from '../src/behaviours/trap.ts';
import { health } from '../src/behaviours/health.ts';

for (const d of [trap, health]) if (!BEHAVIOUR_MAP[d.id]) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }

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
  flashed = 0;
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
for (const extra of [{ kind: 'spikes' }, { kind: 'snare' }, { kind: 'bomb' }, { hidden: true, cycle: 2 }, { kind: 'bomb', cycle: 1, hidden: true }, { target: 'Bob\'s "Hut", Orc', rearm: '' }, { damage: -5, cycle: 'abc', active: 0, slow: 9, duration: -1, fuse: -3, radius: 'x', rearm: -1, kind: 'nope' }]) {
  test(`compile: ${JSON.stringify(extra)}`, () => {
    const obj = node('Trap');
    const use = withUse(obj, 'trap', extra);
    const evs = eventsOf(use, obj);
    assert.ok(evs.length >= 3);
    for (const ev of evs) {
      assert.equal(ev.group, trap.name);
      compileEvent(ev);
      for (const a of ev.actions) if (a.block === 'code') {
        const c = String(a.args.code);
        assert.ok(!/\bvar\s/.test(c) && !/^return\b/m.test(c) && !/^(const|let)\s/m.test(c), `${ev.type}: style rules`);
      }
    }
    for (const o of trap.optional ?? []) compileEvent(o.make(use.settings as Settings, obj));
    trap.summary?.(use.settings as Settings); trap.warn?.(use.settings as Settings, obj);
  });
}
test('group is the same as turret and combatant-style fighting', () => assert.equal(trap.group, '❤️ Health & fighting'));

// ============================================================
// 2. PLAY
// ============================================================
const heroObj = (hp = 10, safe = 0) => { const o = node('Hero'); withUse(o, 'health', { most: hp, bar: 'never', safe }); return o; };
const mkTrap = (g: Game, settings: Settings, x = 100, y = 100) => {
  const o = node('Trap');
  withUse(o, 'trap', settings);
  return g.make(o, x, y);
};
const setup = (settings: Settings, hp = 10) => {
  const g = new Game();
  const hero = g.make(heroObj(hp), 400, 400);
  g.controlledInst = hero;
  const t = mkTrap(g, settings);
  const onIt = () => { hero.x = 105; hero.y = 105; };
  const off = () => { hero.x = 400; hero.y = 400; };
  return { g, hero, t, onIt, off };
};

test('idle: armed, nothing sent, nobody hurt', () => {
  const { g, hero, t } = setup({});
  g.play(1);
  assert.equal(t.vars._trap.state, 'armed'); assert.equal(hero.vars.hp, 10); assert.equal(g.count('sprung'), 0);
});
test('spikes: stepping on it springs it, hurts once with the trap\'s damage, tells "sprung"', () => {
  const { g, hero, t, onIt } = setup({ damage: 3, active: 1, rearm: 5 });
  assert.equal(t.vars.damage, 3, 'self.vars.damage set first');
  onIt(); g.play(0.5);
  assert.equal(t.vars._trap.state, 'up'); assert.equal(hero.vars.hp, 7, 'once, not every frame'); assert.equal(g.count('sprung'), 1);
});
test('spikes: standing there through the up time still hurts only once; rearm brings "rearmed"', () => {
  const { g, hero, t, onIt, off } = setup({ damage: 1, active: 0.5, rearm: 1 });
  onIt(); g.play(0.4); assert.equal(hero.vars.hp, 9);
  g.play(0.3); off(); assert.equal(t.vars._trap.state, 'rearming');
  assert.equal(g.count('rearmed'), 0); g.play(1.1);
  assert.equal(t.vars._trap.state, 'armed'); assert.equal(g.count('rearmed'), 1);
});
test('a rearmed trap springs again on the one who is still on it', () => {
  const { g, hero, onIt } = setup({ damage: 1, active: 0.2, rearm: 0.3 });
  onIt(); g.play(2);
  assert.ok(hero.vars.hp <= 7, `hit again after rearming (${hero.vars.hp})`);
});
test('rearm blank: it stays sprung for good', () => {
  const { g, t, onIt, off } = setup({ active: 0.2, rearm: '' });
  onIt(); g.play(0.5); off(); g.play(5);
  assert.equal(t.vars._trap.state, 'done'); assert.equal(g.count('rearmed'), 0);
});
test('hidden: invisible until it springs, hidden again once rearmed', () => {
  const { g, t, onIt, off } = setup({ hidden: true, active: 0.3, rearm: 0.5 });
  assert.equal(t.visible, false); g.play(0.5); assert.equal(t.visible, false, 'a hidden trap still arms unseen');
  onIt(); g.play(0.1); assert.equal(t.visible, true, 'shown as it springs');
  off(); g.play(1.5); assert.equal(t.visible, false);
});
test('a named node sets it off, the hero does not unless blank target', () => {
  const g = new Game();
  const hero = g.make(heroObj(), 105, 105); g.controlledInst = hero;
  const orcObj = node('Orc'); withUse(orcObj, 'health', { most: 10, bar: 'never' });
  const orc = g.make(orcObj, 400, 400);
  const t = mkTrap(g, { target: 'Orc', damage: 2 });
  g.play(0.3); assert.equal(t.vars._trap.state, 'armed'); assert.equal(hero.vars.hp, 10);
  orc.x = 100; orc.y = 100; g.play(0.3); assert.equal(orc.vars.hp, 8); assert.equal(hero.vars.hp, 10);
});
test('teams: it never hurts its own team, and does not spring for them', () => {
  const g = new Game();
  const hero = g.make(heroObj(), 105, 105); g.controlledInst = hero; hero.vars.team = 'red';
  const o = node('Trap'); withUse(o, 'trap', {}); const t = g.make(o, 100, 100); t.vars.team = 'red';
  g.play(0.5); assert.equal(hero.vars.hp, 10); assert.equal(t.vars._trap.state, 'armed');
});
test('safe time: a victim that cannot be hurt right now does not spring it', () => {
  const g = new Game(); const hero = g.make(heroObj(10, 5), 400, 400); g.controlledInst = hero;
  hero.vars._health.safeUntil = 99; const t = mkTrap(g, {});
  hero.x = 105; hero.y = 105; g.play(0.5); assert.equal(t.vars._trap.state, 'armed'); assert.equal(hero.vars.hp, 10);
});
test('damage 0: it springs but sends no 📨 damage', () => {
  const { g, hero, onIt } = setup({ damage: 0 });
  onIt(); g.play(0.3); assert.equal(g.count('sprung'), 1); assert.equal(hero.vars.hp, 10); assert.equal(g.count('damage'), 0);
});
test('snare: speedScale goes low, then is put back after the duration', () => {
  const { g, hero, onIt, off } = setup({ kind: 'snare', slow: 0.25, duration: 1, damage: 0 });
  hero.vars.speedScale = 1;
  onIt(); g.play(0.2); assert.equal(hero.vars.speedScale, 0.25);
  off(); g.play(0.5); assert.equal(hero.vars.speedScale, 0.25, 'still held');
  g.play(0.9); assert.equal(hero.vars.speedScale, 1, 'restored');
});
test('snare: the old speedScale is what comes back, and standing in it does not stack', () => {
  const { g, hero, onIt } = setup({ kind: 'snare', slow: 0.1, duration: 0.5, damage: 1, active: 0.2, rearm: 0.2 });
  hero.vars.speedScale = 1.5; onIt(); g.play(0.1);
  assert.equal(hero.vars.speedScale, 0.1);
  g.play(0.3); hero.x = 400; hero.y = 400; g.play(1.5);
  assert.equal(hero.vars.speedScale, 1.5);
});
test('snare also hurts if it has damage', () => {
  const { g, hero, onIt } = setup({ kind: 'snare', damage: 2 });
  onIt(); g.play(0.2); assert.equal(hero.vars.hp, 8);
});
test('bomb: a fuse first, then everything within the radius is hurt (not beyond)', () => {
  const g = new Game(); const hero = g.make(heroObj(), 105, 105); g.controlledInst = hero;
  const goblinObj = node('Goblin'); withUse(goblinObj, 'health', { most: 10, bar: 'never' });
  const near = g.make(goblinObj, 160, 100), far = g.make(goblinObj, 600, 100);
  const t = mkTrap(g, { kind: 'bomb', target: 'Hero, Goblin', fuse: 1, radius: 100, damage: 4, rearm: 3 });
  g.play(0.5); assert.equal(t.vars._trap.state, 'fuse'); assert.equal(hero.vars.hp, 10, 'not yet');
  assert.equal(g.count('sprung'), 1);
  g.play(0.7);
  assert.equal(hero.vars.hp, 6); assert.equal(near.vars.hp, 6); assert.equal(far.vars.hp, 10);
  assert.equal(t.vars._trap.state, 'rearming');
});
test('bomb: a victim that walked out of the radius during the fuse is spared', () => {
  const { g, hero, onIt } = setup({ kind: 'bomb', fuse: 1, radius: 60, damage: 4 });
  onIt(); g.play(0.3); hero.x = 400; hero.y = 400; g.play(1);
  assert.equal(hero.vars.hp, 10);
});
test('bomb draws its fuse ring and its blast', () => {
  const { g, onIt } = setup({ kind: 'bomb', fuse: 0.3, radius: 100, rearm: 5 });
  onIt(); g.play(0.1); g.drawAll(); assert.ok(g.calls.some((c) => c.fn === 'circle'), 'fuse ring');
  g.play(0.3); g.drawAll(); assert.ok(g.calls.some((c) => c.fn === 'circle' && c.args[4] === true), 'the filled blast');
});
test('cycle: springs by itself, up for the active seconds, down for the cycle, hurting once each time', () => {
  const g = new Game(); const hero = g.make(heroObj(100), 105, 105); g.controlledInst = hero;
  const t = mkTrap(g, { cycle: 1, active: 0.5, damage: 1 });
  g.play(0.5); assert.equal(t.vars._trap.state, 'armed'); assert.equal(hero.vars.hp, 100);
  g.play(0.7); assert.equal(t.vars._trap.state, 'up'); assert.equal(hero.vars.hp, 99);
  g.play(0.5); assert.equal(t.vars._trap.state, 'armed'); assert.equal(g.count('rearmed'), 1);
  g.play(3); assert.ok(hero.vars.hp <= 97 && hero.vars.hp >= 96, `${hero.vars.hp}`);
});
test('cycle + hidden: shown only while up', () => {
  const g = new Game(); const t = mkTrap(g, { cycle: 1, active: 0.5, hidden: true });
  assert.equal(t.visible, false); g.play(1.1); assert.equal(t.visible, true); g.play(0.6); assert.equal(t.visible, false);
});
test('a room starting arms it again and lets snared ones go', () => {
  const { g, hero, t, onIt } = setup({ kind: 'snare', duration: 99, damage: 0 });
  hero.vars.speedScale = 1; onIt(); g.play(0.2); assert.equal(hero.vars.speedScale, 0.3);
  g.roomStart(); assert.equal(hero.vars.speedScale, 1); assert.equal(t.vars._trap.state, 'armed');
});
test('a dragged trap does not spring', () => {
  const { g, t, onIt } = setup({}); t.dragging = true; onIt(); g.play(0.5); assert.equal(t.vars._trap.state, 'armed');
});

if (failures.length) { console.error(failures.join('\n')); console.error(`\n${passed} passed, ${failures.length} failed`); process.exit(1); }
console.log(`🪤 trap: ${passed} tests passed`);
