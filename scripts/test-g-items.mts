// scripts/test-g-items.mts
// ------------------------------------------------------------
// 🎒 Tests for the Items behaviours (💰 Collectible, 🎒 Inventory), without a browser:
//   npx tsx scripts/test-g-items.mts
//
//  1. COMPILE: each behaviour, at its defaults and at edge settings (every choice, every tick box both ways, numbers
//     at their ends and blank, names with quotes and commas), makes events whose code compiles the way runtime.ts
//     compile() compiles it (the same wrapper) -- no `var`, no `return` at the top -- and so does every event it offers.
//  1b. WORDS ARE NEVER CODE: a name with a line break in it (a newline, or U+2028) never ends a comment and runs.
//  2. THE GAME'S OWN WORDS: every game.… and every member of a copy (self.…, other.…) that the code uses is a public
//     member of runtime.ts's Game / GameInstance (read from its source).
//  3. THE CARD: summaries, warnings, settings shown only when they matter, a renamed node followed.
//  4. TURN INTO EVENTS: the events put in the node are the ones the game ran, in the behaviour's group, first.
//  5. PLAY: the code run against a stand-in for the game (runtime.ts's order: a copy's every-frame and touching events
//     in its list's order, then every "Every frame, last"; messages at once, the sender as other; copies made run
//     their "When created" at once) -- picked up, what it gives, sounds and bursts, the magnet, coming back, bags,
//     capacity, merging, dropping, using, the two together (in both orders), with ✋ Draggable, and turned into events.
//  6. THE REAL RUNTIME: the same, in runtime.ts's own Game (its page stubbed: nothing drawn, no sound), stepped by its
//     own update() -- plain and turned into events, a 💾 save slot taken and loaded mid-play, player.bag read by name.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { artFacingOf } from '../src/emojiFacing.ts';
import { readFileSync } from 'node:fs';
import { eventToCode } from '../src/blocks.ts';
import { itemOf, mergeOf } from '../src/items.ts';
import type { Action, EventDef, ObjectDef, Project } from '../src/types.ts';
import {
  BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, addOptional, behaviourEvents, eventsOf, hasOptional, optionalOf, removeBehaviour,
  renameNodeInBehaviours, setSetting, settingsOf, shownSettings, summaryOf, turnIntoEvents, usesOf, warnOf,
  type BehaviourUse, type Settings,
} from '../src/behaviours/index.ts';
import { collectible } from '../src/behaviours/collectible.ts';
import { inventory } from '../src/behaviours/inventory.ts';

// (the lead adds them to BEHAVIOURS -- INTEGRATION.md; until then, here)
for (const d of [collectible, inventory]) if (!BEHAVIOUR_MAP[d.id]) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }
const MINE = [collectible, inventory];

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 4).join('\n   ') ?? err}`); }
}

// ------------------------------------------------------------
// The runtime's wrapper round an event's code (runtime.ts compile())
// ------------------------------------------------------------
type Fn = (self: unknown, game: unknown, other: unknown) => void;
function compileEvent(def: EventDef): Fn {
  const body = `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
  return new Function('self', 'game', 'other', body) as Fn;
}

const sprite = (emoji = '🪙', w = 40, h = 40) => ({ shape: 'emoji' as const, emoji, color: '#fff', w, h });
const node = (name: string, events: EventDef[] = [], extra: Partial<ObjectDef> = {}): ObjectDef =>
  ({ id: 'o-' + name, name, sprite: sprite(), events, ...extra });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};
const codeBlock = (text: string): Action => ({ block: 'code', args: { code: text } });
/** Add every event a behaviour offers, each with a line of ours that notes it rang (and what it says). */
function hearAll(obj: ObjectDef, note: string) {
  for (const use of usesOf(obj)) for (const o of optionalOf(use)) {
    const ev = addOptional(obj, use, o.key);
    ev?.actions.push(codeBlock(`game.heard.push(${JSON.stringify(ev.param ?? ev.type)} + ':' + (${note}));`));
  }
}

// ------------------------------------------------------------
// 1. COMPILE
// ------------------------------------------------------------
/** Settings to try: its defaults, then each setting at each of its edge values on its own, then some together. */
function settingsToTry(id: string): Settings[] {
  const def = BEHAVIOUR_MAP[id];
  const out: Settings[] = [{}];
  for (const s of def.settings) {
    const vals: Settings[string][] =
      s.kind === 'bool' ? [true, false]
        : s.kind === 'choice' ? [...(s.options ?? []).map(([v]) => v), 'from-a-newer-version']
          : s.kind === 'number' ? ['', 0, -5, 0.05, 3.25, 99999, -99999, s.min ?? 1, s.max ?? 100, 'abc']
            : s.kind === 'object' ? ['', 'Rock', 'Rock, Tower', 'Bob\'s "Hut"', ' , Rock ,, ']
              : ['', 'x', 'coins', 'my bag', 'it\'s "q"', '#potion', 'Coin.wav'];
    for (const v of vals) out.push({ [s.key]: v });
  }
  const all: Settings = {}, none: Settings = {};
  for (const s of def.settings) {
    if (s.kind === 'bool') { all[s.key] = true; none[s.key] = false; }
    if (s.kind === 'object') all[s.key] = 'Rock, Tower';
  }
  out.push(all, none);
  if (id === 'collectible') {
    for (const gives of ['score', 'var', 'own', 'health', 'lives', 'bag', 'none']) for (const magnet of [0, 150]) for (const respawn of [0, 2.5]) for (const by of ['', 'Player, Ant']) {
      out.push({ gives, magnet, respawn, by, name: 'gold', amount: -3, sound: 'mine', soundName: 'Coin', burst: 'self' });
    }
  }
  if (id === 'inventory') for (const use of ['last', 'first', 'tag']) for (const merge of [true, false]) for (const putDown of [true, false]) out.push({ use, merge, putDown, picks: 'Crumb, Apple', tag: 'key', cap: 3, list: 'backpack' });
  return out;
}

/** Every bit of code each behaviour makes, at every setting tried (for the checks after). */
const allCode: string[] = [];
for (const def of MINE) {
  for (const s of settingsToTry(def.id)) {
    test(`compile: ${def.id} ${JSON.stringify(s)}`, () => {
      const obj = node('Piece');
      const use = withUse(obj, def.id, s);
      const evs = eventsOf(use, obj);
      assert.ok(evs.length > 0, 'it makes events');
      for (const ev of evs) {
        assert.equal(ev.group, def.name, 'each event is in the behaviour’s group');
        try { compileEvent(ev); } catch (err) { throw new Error(`${ev.type}: ${(err as Error).message}\n${eventToCode(ev)}`); }
        for (const a of ev.actions) if (a.block === 'code') {
          const c = String(a.args.code);
          allCode.push(c);
          assert.ok(!/\bvar\s/.test(c), `${ev.type}: no var`);
          assert.ok(!/^return\b/m.test(c), `${ev.type}: no return at the top`);
          // (every { has its }: one block's code never runs into the next)
          assert.equal((c.match(/\{/g) ?? []).length, (c.match(/\}/g) ?? []).length, `${ev.type}: its braces pair up`);
        }
      }
      for (const o of optionalOf(use)) {
        const ev = o.make(settingsOf(use), obj);
        compileEvent(ev);
        assert.ok(!hasOptional(obj, use, o.key), `${o.key}: not there before it's added`);
        assert.ok(addOptional(obj, use, o.key), `${o.key}: added`);
        assert.ok(hasOptional(obj, use, o.key), `${o.key}: there once it's added`);
        assert.equal(addOptional(obj, use, o.key), null, `${o.key}: not added twice`);
      }
    });
  }
}

// ------------------------------------------------------------
// 1b. WORDS ARE NEVER CODE: a name with a line break in it (a newline, or JavaScript's own \u2028) never ends a
//     comment and runs what follows -- every event run, every message sent
// ------------------------------------------------------------
for (const brk of ['\n', '\u2028']) {
  const SNEAKY = `x${brk}game.injected = true; //`;
  for (const [id, s] of [
    ['collectible', { gives: 'var', name: SNEAKY, magnet: 50, respawn: 1 }], ['collectible', { gives: 'own', name: SNEAKY }],
    ['collectible', { by: SNEAKY, gives: 'bag', magnet: 50 }], ['collectible', { sound: 'mine', soundName: SNEAKY }],
    ['inventory', { list: SNEAKY }], ['inventory', { picks: SNEAKY, merge: true }], ['inventory', { use: 'tag', tag: SNEAKY }],
  ] as [string, Settings][]) {
    test(`words are never code: ${id} ${JSON.stringify(s)}`, () => {
      const g: any = {};
      const other: any = { vars: { _collect: { bag: true } }, visible: true, alive: true, name: SNEAKY, tag: 'O', cx: 5, cy: 5, destroy() {} };
      // (a game that answers anything -- who picks it up: `other`, touching it -- and notes if the injected line ever runs)
      const game: any = new Proxy(g, {
        get: (t, k) => (k in t ? t[k] : k === 'names' || k === 'vars' ? (t[k] = {}) : k === 'all' ? () => [other] : k === 'listOf' ? () => [] : k === 'controlled' ? other : () => undefined),
        set: (t, k, v) => { t[k] = v; return true; },
      });
      const obj = node(SNEAKY);
      const use = withUse(obj, id, s);
      const self: any = { vars: {}, visible: true, alive: true, cx: 0, cy: 0, w: 1, h: 1, tag: 'T', glideTo() {}, moveToward() {}, touches: () => true, destroy() {} };
      for (const ev of eventsOf(use, obj)) for (const k of [0, 1]) { void k; compileEvent(ev)(self, game, other); }
      assert.equal(g.injected, undefined, 'the injected line never ran');
    });
  }
}

// ------------------------------------------------------------
// 2. THE GAME'S OWN WORDS: what the code uses is runtime.ts's (public)
// ------------------------------------------------------------
/** The members of a class in runtime.ts (its two-space-indented declarations), public and private. */
function membersOf(src: string, start: string, end: string) {
  const body = src.slice(src.indexOf(start), src.indexOf(end, src.indexOf(start) + start.length));
  const pub = new Set<string>(), priv = new Set<string>();
  for (const m of body.matchAll(/^ {2}((?:readonly |private |public |static |async |protected )*)(?:get |set )?([A-Za-z_$][\w$]*)\s*[(:=<?!]/gm)) {
    (m[1].includes('private') || m[1].includes('protected') ? priv : pub).add(m[2]);
  }
  return { pub, priv };
}
const RUNTIME = readFileSync(new URL('../src/runtime.ts', import.meta.url), 'utf8');
const GAME = membersOf(RUNTIME, '\nexport class Game {', '\nexport class ');
const COPY = membersOf(RUNTIME, '\nexport class GameInstance {', '\nexport interface GameOptions');
test('the game’s own words: every game.… the code uses is a public member of Game', () => {
  const used = new Set<string>();
  for (const c of allCode) for (const m of c.matchAll(/\bgame\.([A-Za-z_$][\w$]*)/g)) used.add(m[1]);
  assert.ok(used.size > 10, `found what it uses (${[...used].join(', ')})`);
  for (const n of used) assert.ok(GAME.pub.has(n), `game.${n} isn't a public member of Game${GAME.priv.has(n) ? ' (it’s private)' : ''}`);
});
test('the game’s own words: every member of a copy the code uses (self., other., a copy it found) is GameInstance’s', () => {
  const used = new Set<string>();
  for (const c of allCode) for (const m of c.matchAll(/\b(self|other|c|o|best)\.([A-Za-z_$][\w$]*)/g)) used.add(m[2]);
  for (const n of used) assert.ok(COPY.pub.has(n), `${n} isn't a public member of GameInstance${COPY.priv.has(n) ? ' (it’s private)' : ''}`);
  // (and nothing it keeps is an instance or a function: a copy's variables are saved in a 💾 slot as JSON)
});

// ------------------------------------------------------------
// 3. THE CARD
// ------------------------------------------------------------
test('card: what each says, folded', () => {
  const coin = node('Coin');
  assert.equal(summaryOf(withUse(coin, 'collectible')), '+1 score · by the player');
  const gem = node('Gem');
  assert.equal(summaryOf(withUse(gem, 'collectible', { gives: 'var', name: 'gems', amount: 5, magnet: 150, respawn: 10, by: 'Ant, Player' })), '+5 gems · by Ant, Player · 🧲 150 px · back after 10 s');
  assert.equal(summaryOf(withUse(node('Sword'), 'collectible', { gives: 'bag' })), '🎒 into a bag · by the player');
  assert.equal(summaryOf(withUse(node('Heart'), 'collectible', { gives: 'lives' })), '+1 life · by the player');
  assert.equal(summaryOf(withUse(node('Ant'), 'inventory')), 'bag · holds 10');
  assert.equal(summaryOf(withUse(node('Ant2'), 'inventory', { picks: 'Crumb', merge: true, cap: 2, list: 'pouch' })), 'pouch · holds 2 · picks up Crumb · ⚗️ merges');
});
test('card: settings shown only when they matter', () => {
  const coin = node('Coin');
  const use = withUse(coin, 'collectible');
  const shown = () => shownSettings(use).map((s) => s.key);
  assert.ok(shown().includes('amount') && !shown().includes('name') && !shown().includes('soundName'));
  setSetting(use, 'gives', 'var'); assert.ok(shown().includes('name') && shown().includes('amount'));
  setSetting(use, 'gives', 'bag'); assert.ok(!shown().includes('name') && !shown().includes('amount'), 'into a bag: no amount');
  setSetting(use, 'sound', 'mine'); assert.ok(shown().includes('soundName'));
  const bag = withUse(node('Ant'), 'inventory');
  assert.ok(!shownSettings(bag).some((s) => s.key === 'tag'));
  setSetting(bag, 'use', 'tag'); assert.ok(shownSettings(bag).some((s) => s.key === 'tag'));
});
test('card: numbers kept between their smallest and biggest; a default left out of the project', () => {
  const use = withUse(node('Coin'), 'collectible');
  setSetting(use, 'magnet', '-50'); assert.equal(use.settings.magnet, undefined, '0: its default');
  setSetting(use, 'magnet', '99999'); assert.equal(use.settings.magnet, 2000);
  setSetting(use, 'respawn', '1e9'); assert.equal(use.settings.respawn, 3600);
  const bag = withUse(node('Ant'), 'inventory');
  setSetting(bag, 'cap', '0'); assert.equal(bag.settings.cap, 1);
  setSetting(bag, 'cap', '10'); assert.deepEqual(bag.settings, {});
});
test('card: what it warns about', () => {
  const coin = node('Coin');
  const use = withUse(coin, 'collectible');
  assert.equal(warnOf(use, coin), null, 'a plain coin: nothing');
  setSetting(use, 'gives', 'var'); setSetting(use, 'name', '');
  assert.match(warnOf(use, coin) ?? '', /name of the currency/);
  setSetting(use, 'name', 'gold'); setSetting(use, 'sound', 'mine');
  assert.match(warnOf(use, coin) ?? '', /Pick the sound/);
  const pinned = node('Badge', [], { gui: true });
  assert.match(warnOf(withUse(pinned, 'collectible'), pinned) ?? '', /screen/);
  const star = node('Star');
  const power = withUse(star, 'collectible', { gives: 'none' });
  assert.match(warnOf(power, star) ?? '', /When collected/, 'nothing more, and no "When collected" yet');
  addOptional(star, power, 'collected');
  assert.equal(warnOf(power, star), null, 'its "When collected" added: fine');
  const ant = node('Ant');
  const bag = withUse(ant, 'inventory');
  assert.match(warnOf(bag, ant) ?? '', /isn’t 🎮 Playable.*names Ant/);
  setSetting(bag, 'picks', 'Crumb'); assert.equal(warnOf(bag, ant), null, 'it names what it picks up: fine');
  const hero = node('Hero', [], { playable: true });
  const heroBag = withUse(hero, 'inventory');
  assert.equal(warnOf(heroBag, hero), null, 'a playable one picks up the Collectibles left for the player');
  setSetting(heroBag, 'list', 'my bag'); assert.match(warnOf(heroBag, hero) ?? '', /one word/);
});
test('card: a node renamed, the settings that name it follow', () => {
  const ant = node('Ant'), crumb = node('Crumb');
  const c = withUse(crumb, 'collectible', { gives: 'bag', by: 'Ant, Player' });
  const b = withUse(ant, 'inventory', { picks: 'Crumb' });
  const n = renameNodeInBehaviours({ objects: [ant, crumb] } as unknown as Project, 'Ant', 'Worker');
  assert.equal(n, 1); assert.equal(c.settings.by, 'Worker, Player');
  renameNodeInBehaviours({ objects: [ant, crumb] } as unknown as Project, 'Crumb', 'Seed');
  assert.equal(b.settings.picks, 'Seed');
});
test('card: both are in the 🎒 Items group, found by their words', () => {
  for (const d of MINE) assert.equal(d.group, '🎒 Items');
  assert.ok(collectible.words!.includes('coin') && collectible.words!.includes('magnet') && collectible.words!.includes('respawn'));
  assert.ok(inventory.words!.includes('inventory') && inventory.words!.includes('backpack'));
});

// ------------------------------------------------------------
// 4. TURN INTO EVENTS
// ------------------------------------------------------------
const strip = (e: EventDef) => ({ type: e.type, param: e.param, actions: e.actions });
for (const [def, s] of [[collectible, { gives: 'bag', magnet: 120, respawn: 3, by: 'Ant' }], [collectible, {}], [inventory, { picks: 'Crumb', merge: true, use: 'tag' }], [inventory, {}]] as const) {
  test(`turn into events: ${def.id} ${JSON.stringify(s)} -- the same events, all in its group, ahead of the node's own`, () => {
    const own: EventDef = { type: 'step', actions: [{ block: 'addScore', args: { amount: 1 } }] };
    const obj = node('Piece', [own]);
    withUse(obj, def.id, s as Settings);
    const ran = behaviourEvents(obj);
    const put = turnIntoEvents(obj, 0);
    assert.deepEqual(put.map(strip), ran.map(strip), 'the same events, the same order');
    assert.ok(put.every((e) => e.group === def.name), 'every one in the behaviour’s group');
    assert.equal(usesOf(obj).length, 0, 'the behaviour is gone');
    assert.equal(behaviourEvents(obj).length, 0, 'so it doesn’t run twice');
    assert.deepEqual(obj.events.slice(0, put.length), put, 'they go first');
    assert.equal(obj.events[obj.events.length - 1], own, 'the node’s own events after them');
  });
}
test('turn into events: off stays off; a switched-off behaviour makes nothing for the game', () => {
  const obj = node('Coin');
  const use = withUse(obj, 'collectible');
  use.off = true;
  assert.equal(behaviourEvents(obj).length, 0);
  const put = turnIntoEvents(obj, 0);
  assert.ok(put.length && put.every((e) => e.off === true));
});

// ------------------------------------------------------------
// 5. PLAY: a stand-in for runtime.ts -- the parts the behaviours' code uses, as the runtime does them
// ------------------------------------------------------------
interface Glide { key: 'x' | 'y' | 'w' | 'h'; from: number; to: number; t: number; dur: number }
class Inst {
  x: number; y: number; w: number; h: number;
  hspeed = 0; vspeed = 0; layer = 0; alive = true; dragging = false; visible = true; onGrid = null;
  angle = 0; angleUsed = false; flipX = false; facing: number | undefined = undefined;
  /** (🧭 as the runtime's: its own, its node's Art faces, or its emoji's own -- emojiFacing.ts) */
  get artFacing(): number { return artFacingOf(this as any); }
  get team(): string { const t = (this as any).vars.team ?? (this as any).vars.side; return t === undefined || t === null ? '' : String(t); }
  xprevious: number; yprevious: number;
  emoji: string; tag = '';
  vars: Record<string, any>;
  events: { def: EventDef; fn: Fn }[] = [];
  glides: Glide[] = [];
  private dir = 0;
  constructor(public obj: ObjectDef, x: number, y: number, w: number, h: number) {
    this.x = x; this.y = y; this.w = w; this.h = h; this.xprevious = x; this.yprevious = y;
    this.emoji = obj.sprite.emoji ?? '';
    this.vars = Object.fromEntries((obj.vars ?? []).map((v) => [v.name, Array.isArray(v.value) ? v.value.slice() : v.value]));
  }
  get name() { return this.obj.name; }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get direction() { if (this.hspeed || this.vspeed) this.dir = ((Math.atan2(-this.vspeed, this.hspeed) * 180) / Math.PI + 360) % 360; return this.dir; }
  get facingAngle() { return this.angleUsed ? this.angle : (this.facing ?? this.obj.sprite.facing ?? 0); }
  get heading() { return this.angleUsed ? this.angle : (this.hspeed || this.vspeed) ? this.direction : this.facingAngle; }
  movingDirection(): number | null {
    if (Math.hypot(this.hspeed, this.vspeed) > 0.01) return this.direction;
    const dx = this.x - this.xprevious, dy = this.y - this.yprevious;
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return null;
    return ((Math.atan2(-dy, dx) * 180) / Math.PI + 360) % 360;
  }
  glideTo(to: Partial<Record<'x' | 'y' | 'w' | 'h', number>>, seconds = 1) {
    for (const key of ['x', 'y', 'w', 'h'] as const) {
      const v = to[key];
      if (v === undefined || !Number.isFinite(Number(v))) continue;
      this.glides = this.glides.filter((g) => g.key !== key);
      this.glides.push({ key, from: this[key], to: Number(v), t: 0, dur: Math.max(0.001, Number(seconds) || 0) });
    }
  }
  get gliding() { return this.glides.length > 0; }
  stepGlides(dt: number) {
    for (const g of this.glides) {
      g.t = Math.min(g.dur, g.t + dt);
      const v = g.from + (g.to - g.from) * (g.t / g.dur);
      if (g.key === 'w') this.x -= (v - this.w) / 2;
      if (g.key === 'h') this.y -= (v - this.h) / 2;
      this[g.key] = v;
    }
    this.glides = this.glides.filter((g) => g.t < g.dur);
  }
  moveToward(tx: number, ty: number, step: number) {
    const dx = tx - this.cx, dy = ty - this.cy, dist = Math.hypot(dx, dy);
    if (dist < 0.5) return;
    const s = Math.min(step, dist);
    this.x += (dx / dist) * s; this.y += (dy / dist) * s;
  }
  touches(o: Inst) { return Math.max(this.x, o.x) < Math.min(this.x + this.w, o.x + o.w) && Math.max(this.y, o.y) < Math.min(this.y + this.h, o.y + o.h); }
  destroy() { this.alive = false; }
}
interface Finger { inst: Inst | null; x0: number; y0: number; x: number; y: number; t0: number; moved: boolean; dragging: boolean; fired: Set<unknown>; lx: number; ly: number }

class Game {

  /** 🤝 runtime.ts's own rule (Game.canHurt), as the game has it. */
  friendlyFire = false;
  canHurt(by: any, who: any): boolean {
    if (!by || !who) return true;
    const shot = by.vars?._shot;
    if (shot && (shot.from === who.id || shot.gun === who.id)) return false;
    if (by === who) return false;
    const team = shot?.team ?? by.team;
    if (!team || team !== who.team) return true;
    const own = who.vars?._friendly;
    if (own === 'takes') return true;
    if (own === 'never') return false;
    if (shot && typeof shot.ff === 'boolean') return shot.ff;
    if (typeof by.vars?._friendly === 'boolean') return by.vars._friendly;
    return this.friendlyFire;
  }
  width = 800; height = 600; time = 0; dt = 1 / 60; score = 0;
  // (📌 pinned to the screen: as runtime.ts has it -- a node ticked gui; the screen's own frame)
  onScreen(inst: { obj?: { gui?: boolean } }) { return !!inst.obj?.gui; }
  screenW = 800; screenH = 600;
  vars: Record<string, any> = {};
  instances: Inst[] = [];
  control: Inst | null = null;
  /** What happened: messages sent ("Coin:collected"), what offered events heard, beeps, sounds, bursts, errors. */
  sent: string[] = []; heard: string[] = []; beeps: number[][] = []; sounds: string[] = []; bursts: { kind: string; x: number; y: number }[] = []; errors: string[] = [];
  readonly healthMax = 100;
  private _lives = 3; private _health = 100;
  cur: Inst | null = null;
  names = new Proxy({}, { has: (_t, k) => typeof k === 'string' && k in this.gml, get: (_t, k) => (this.gml as any)[k] });
  gml = {
    instance_place: (x: number, y: number, t: string) => { const m = this.cur!; const ox = m.x, oy = m.y; m.x = x; m.y = y; const hit = this.all(t).find((i) => i !== m && m.touches(i)) ?? null; m.x = ox; m.y = oy; return hit; },
    place_meeting: (x: number, y: number, t: string) => !!this.gml.instance_place(x, y, t),
  };
  roomTiles = { size: 40 };
  solidAt() { return false; }
  drag = { x: 0, y: 0, dx: 0, dy: 0, startX: 0, startY: 0, active: false, fingers: 0 };
  finger: Finger | null = null;
  queue: { inst: Inst; type: string; finger?: Finger }[] = [];
  private tagNext = new Map<string, number>();
  constructor(public project: Partial<Project> = {}) {
    project.objects ??= [];
    for (const v of project.globals ?? []) this.vars[v.name] = Array.isArray(v.value) ? v.value.slice() : v.value;
    for (const c of project.currencies ?? []) if (!(c.name in this.vars)) this.vars[c.name] = c.start;
  }
  get lives() { return this._lives; }
  set lives(n: number) { this._lives = Math.max(0, Math.round(Number(n) || 0)); }
  get health() { return this._health; }
  set health(n: number) { this._health = Math.max(0, Math.min(this.healthMax, Number(n) || 0)); }
  get controlled() { const c = this.control; return c && c.alive ? c : null; }
  isA(i: Inst, names: string) { return String(names).split(',').map((n) => n.trim()).filter(Boolean).includes(i.name); }
  all(names: string) { return this.instances.filter((i) => i.alive && this.isA(i, names)); }
  objectNamed(name: string) { return (this.project.objects ?? []).find((o) => o.name === name) ?? null; }
  run(fn: Fn, inst: Inst, other: Inst | null) {
    if (!inst.alive) return;
    const was = this.cur; this.cur = inst;
    try { fn(inst, this, other); } finally { this.cur = was; }
  }
  /** A copy of a node made: its behaviours' events, then its own; its "When created" at once (as game.spawn). */
  make(obj: ObjectDef, x: number, y: number, w = obj.sprite.w, h = obj.sprite.h) {
    if (!(this.project.objects ??= []).includes(obj)) this.project.objects.push(obj);
    const inst = new Inst(obj, x, y, w, h);
    const n = this.tagNext.get(obj.name) ?? 1; this.tagNext.set(obj.name, n + 1); inst.tag = obj.name.replace(/\W/g, '_') + n;
    inst.events = [...behaviourEvents(obj), ...obj.events].filter((d) => !d.off).map((def) => ({ def, fn: compileEvent(def) }));
    this.instances.push(inst);
    for (const ev of inst.events) if (ev.def.type === 'create') this.run(ev.fn, inst, null);
    return inst;
  }
  /** 🎮 A playable copy, controlled. */
  player(obj: ObjectDef, x: number, y: number) { obj.playable = true; const p = this.make(obj, x, y); this.control = p; return p; }
  spawn(names: string, x: number, y: number) {
    const obj = this.objectNamed(String(names));
    if (!obj) { this.errors.push(`spawn: no node named "${names}"`); return null; }
    return this.make(obj, x, y);
  }
  send(message: string, to?: Inst | string) {
    const name = String(message ?? '').trim();
    if (!name) return;
    const from = this.cur;
    const who = to == null ? this.instances.filter((i) => i.alive) : to instanceof Inst ? [to] : this.all(String(to));
    for (const i of who) {
      this.sent.push(`${i.name}:${name}`);
      for (const ev of i.events) if (ev.def.type === 'message' && (ev.def.param ?? '') === name) this.run(ev.fn, i, from);
    }
  }
  // (📋 lists, 💰 currencies, 🎒 items: as runtime.ts has them)
  listOf(name: string, self?: Inst | null): any[] {
    const own = !!self && Object.prototype.hasOwnProperty.call(self.vars, name);
    const box = own ? self!.vars : this.vars;
    let v = box[name];
    if (!Array.isArray(v)) { v = v === undefined || v === '' || v === 0 ? [] : [v]; box[name] = v; }
    return v;
  }
  earn(currency: string, amount: number) {
    const c = (this.project.currencies ?? []).find((x) => x.name === currency);
    let v = (Number(this.vars[currency]) || 0) + (Number(amount) || 0);
    if (c?.max) v = Math.min(c.max, v);
    this.vars[currency] = Math.max(0, v);
  }
  item(name: unknown) { return itemOf(this.project as Project, name); }
  itemIcon(name: unknown) { return this.item(name)?.icon || String(name ?? ''); }
  stat(name: unknown, stat: string, fallback = 0) { const v = this.item(name)?.stats?.[stat]; return typeof v === 'number' ? v : fallback; }
  hasTag(name: unknown, tag: string) { return !!this.item(name)?.tags?.includes(tag); }
  mergeOf(a: unknown, b: unknown) { return mergeOf(this.project as Project, a, b); }
  burst(kind: string, x: number, y: number) { this.bursts.push({ kind, x, y }); }
  beep(pitch = 660, length = 0.1) { this.beeps.push([pitch, length]); }
  playSound(name: string) { this.sounds.push(name); }

  // 👆 a finger, as runtime.ts queues a node's touches (10 px tolerance) -- for ✋ Draggable
  press(x: number, y: number) {
    const inst = [...this.instances].reverse().find((i) => i.visible && i.events.some((e) => ['dragStart', 'dragging', 'releaseSelf', 'holdSelf', 'touchCancel'].includes(e.def.type)) && x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h) ?? null;
    this.finger = { inst, x0: x, y0: y, x, y, t0: this.time, moved: false, dragging: false, fired: new Set(), lx: x, ly: y };
    if (inst) this.queue.push({ inst, type: 'pressSelf' });
  }
  move(x: number, y: number) {
    const f = this.finger!;
    f.x = x; f.y = y;
    if (!f.moved && Math.hypot(x - f.x0, y - f.y0) > 10) { f.moved = true; if (f.inst) { f.dragging = true; this.queue.push({ inst: f.inst, type: 'dragStart', finger: f }); } }
  }
  release() { const f = this.finger!; this.finger = null; if (f.inst) { this.queue.push({ inst: f.inst, type: 'releaseSelf' }); if (f.dragging) this.queue.push({ inst: f.inst, type: 'dragEnd', finger: f }); } }
  private dragOf(f: Finger, moved: boolean) {
    Object.assign(this.drag, { x: f.x, y: f.y, startX: f.x0, startY: f.y0, dx: moved ? f.x - f.lx : 0, dy: moved ? f.y - f.ly : 0 });
    if (moved) { f.lx = f.x; f.ly = f.y; }
  }

  /** 🎞 One frame, in runtime.ts update()'s order. */
  frame() {
    this.time += this.dt;
    const now = this.queue; this.queue = [];
    const list = this.instances.slice();
    for (const i of list) { i.xprevious = i.x; i.yprevious = i.y; }
    for (const inst of list) {
      if (!inst.alive) continue;
      inst.stepGlides(this.dt);
      for (const ev of inst.events) {
        const t = ev.def.type;
        if (t === 'step') this.run(ev.fn, inst, null);
        else if (t === 'collision' && ev.def.param) { for (const o of list) if (o !== inst && o.alive && this.isA(o, ev.def.param) && inst.touches(o)) this.run(ev.fn, inst, o); }
        else if (['pressSelf', 'releaseSelf', 'dragStart', 'dragEnd', 'touchCancel'].includes(t)) { for (const q of now) if (q.inst === inst && q.type === t) { if (q.finger) this.dragOf(q.finger, false); this.run(ev.fn, inst, null); } }
        else if (t === 'dragging') { const f = this.finger; if (f && f.dragging && f.inst === inst) { this.dragOf(f, true); this.run(ev.fn, inst, null); } }
      }
      const f = this.dt * 60;
      inst.x += inst.hspeed * f; inst.y += inst.vspeed * f;
    }
    for (const inst of this.instances) if (inst.alive) for (const ev of inst.events) if (ev.def.type === 'stepEnd') this.run(ev.fn, inst, null);
    this.instances = this.instances.filter((i) => i.alive);
  }
  frames(n: number) { for (let i = 0; i < n; i++) this.frame(); }
  seconds(s: number) { this.frames(Math.round(s / this.dt)); }
}
const near = (a: number, b: number, what: string, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${what}: ${a} is not ${b}`);
/** Put one copy on another (their middles together). */
const onTo = (a: Inst, b: Inst) => { a.x = b.cx - a.w / 2; a.y = b.cy - a.h / 2; };
const awayFrom = (a: Inst) => { a.x = 700; a.y = 550; };

/** The items foundation (Game tab): item types, a merge recipe, currencies -- the features sample's, more or less. */
const ITEMS = (): Partial<Project> => ({
  items: [
    { id: 'i1', name: 'Ant', icon: '🐜', next: 'Beetle', tags: ['bug'] },
    { id: 'i2', name: 'Beetle', icon: '🪲', next: 'Scorpion', tags: ['bug'] },
    { id: 'i3', name: 'Scorpion', icon: '🦂', tags: ['bug'] },
    { id: 'i4', name: 'Stick', icon: '🪵', tags: ['wood'] },
    { id: 'i5', name: 'Leaf', icon: '🍃', tags: ['food'] },
    { id: 'i6', name: 'Torch', icon: '🔥' },
    { id: 'i7', name: 'Potion', icon: '🧪', tags: ['potion'], stats: { heal: 25 } },
    { id: 'i8', name: 'Key', icon: '🗝️', tags: ['key'] },
    { id: 'i9', name: 'Gold', icon: '🥇', object: 'Coin' },
  ],
  recipes: [{ id: 'r1', name: 'Torch', merge: true, inputs: [{ item: 'Stick', count: 1 }, { item: 'Leaf', count: 1 }], output: 'Torch' }],
  currencies: [{ id: 'c1', name: 'food', icon: '🍖', start: 48, max: 50 }],
});

// ---- 💰 Collectible alone
test('play: Collectible -- the player walks onto it: +1 score, a ding, sparks at its middle, "collected" (who: the player), gone', () => {
  const g = new Game();
  const coinObj = node('Coin'); withUse(coinObj, 'collectible');
  hearAll(coinObj, 'self.vars._collect.by && self.vars._collect.by.name');
  const coin = g.make(coinObj, 200, 100);
  const p = g.player(node('Player'), 0, 100);
  g.frames(3);
  assert.equal(g.score, 0, 'not touching: nothing');
  onTo(p, coin); g.frame();
  assert.equal(g.score, 1);
  assert.deepEqual(g.beeps, [[1320, 0.12]], 'a ding');
  assert.deepEqual(g.bursts, [{ kind: 'sparks', x: 220, y: 120 }], 'sparks at its middle');
  assert.deepEqual(g.heard, ['collected:Player'], '"collected", and who picked it up');
  assert.ok(!coin.alive, 'gone');
  assert.equal(coin.vars._collect.by, null, 'who picked it up is let go of after "collected" (no copy kept in its variables)');
  g.frames(3);
  assert.equal(g.score, 1, 'once');
});
test('play: Collectible -- not by a playable copy that isn’t controlled, nor by anything else, nor with nobody controlled', () => {
  const g = new Game();
  const coinObj = node('Coin'); withUse(coinObj, 'collectible');
  const coin = g.make(coinObj, 200, 100);
  const pObj = node('Player');
  const p1 = g.player(pObj, 0, 0);
  const p2 = g.make(pObj, 0, 300);
  onTo(p2, coin); g.frames(2);
  assert.equal(g.score, 0, 'the other playable copy');
  awayFrom(p2);
  const rock = g.make(node('Rock'), 0, 0);
  onTo(rock, coin); g.frames(2);
  assert.equal(g.score, 0, 'a rock');
  awayFrom(rock);
  g.control = null;
  onTo(p1, coin); g.frames(2);
  assert.equal(g.score, 0, 'nobody controlled');
  g.control = p1; g.frame();
  assert.equal(g.score, 1, 'controlled again: picked up');
});
test('play: Collectible -- picked up by the nodes named (any of several): an Ant does, the player doesn’t', () => {
  const g = new Game();
  const coinObj = node('Coin'); withUse(coinObj, 'collectible', { by: 'Ant, Bee' });
  const coin = g.make(coinObj, 200, 100);
  const p = g.player(node('Player'), 0, 0);
  onTo(p, coin); g.frames(2);
  assert.ok(coin.alive && g.score === 0, 'not by the player');
  awayFrom(p);
  const ant = g.make(node('Ant'), 0, 0);
  onTo(ant, coin); g.frame();
  assert.ok(!coin.alive && g.score === 1, 'by an Ant');
});
test('play: Collectible -- what it gives: a currency (under its most, never under 0), a game variable (made), their own variable, health, lives, nothing', () => {
  const give = (s: Settings, setup?: (g: Game, p: Inst) => void) => {
    const g = new Game(ITEMS());
    const coinObj = node('Coin'); withUse(coinObj, 'collectible', s);
    hearAll(coinObj, "''");
    const coin = g.make(coinObj, 200, 100);
    const p = g.player(node('Player'), 0, 0);
    setup?.(g, p);
    onTo(p, coin); g.frame();
    assert.ok(!coin.alive, `${JSON.stringify(s)}: collected`);
    assert.deepEqual(g.heard, ['collected:'], `${JSON.stringify(s)}: "collected" rang`);
    return { g, p };
  };
  assert.equal(give({ gives: 'var', name: 'food', amount: 5 }).g.vars.food, 50, 'a currency: 48 + 5, kept under its most (50)');
  assert.equal(give({ gives: 'var', name: 'food', amount: -100 }).g.vars.food, 0, 'never under 0');
  assert.equal(give({ gives: 'var', name: 'gems', amount: 3 }).g.vars.gems, 3, 'a game variable, made');
  const own = give({ gives: 'own', name: 'ammo', amount: 5 }, (_g, p) => { p.vars.ammo = 2; });
  assert.equal(own.p.vars.ammo, 7, 'their own variable');
  assert.equal(give({ gives: 'own', name: 'keys', amount: 1 }).p.vars.keys, 1, 'their own variable, made');
  assert.equal(give({ gives: 'health', amount: 25 }, (g) => { g.health = 90; }).g.health, 100, 'health, kept under its most');
  assert.equal(give({ gives: 'lives', amount: 1 }).g.lives, 4, 'a life');
  const nothing = give({ gives: 'none' });
  assert.equal(nothing.g.score, 0, 'nothing more: the score is as it was');
  assert.equal(give({ gives: 'score', amount: 10 }).g.score, 10, 'the score, by 10');
});
test('play: Collectible -- its sound and burst, as chosen; a picture’s "bits of itself" are sparks', () => {
  const pick = (s: Settings, look = sprite()) => {
    const g = new Game();
    const coinObj = node('Coin', [], { sprite: look }); withUse(coinObj, 'collectible', s);
    const coin = g.make(coinObj, 200, 100);
    const p = g.player(node('Player'), 0, 0);
    onTo(p, coin); g.frame();
    return g;
  };
  const mine = pick({ sound: 'mine', soundName: 'Coin' });
  assert.deepEqual([mine.sounds, mine.beeps], [['Coin'], []], 'a sound of yours, and no ding');
  const quiet = pick({ sound: 'none', burst: 'none' });
  assert.deepEqual([quiet.sounds, quiet.beeps, quiet.bursts], [[], [], []], 'none, and none');
  assert.equal(pick({ burst: 'self' }, sprite('💎')).bursts[0].kind, '💎', 'bits of itself: its emoji');
  assert.equal(pick({ burst: 'self' }, { shape: 'image', assetId: 'a1', color: '#fff', w: 40, h: 40 } as any).bursts[0].kind, 'sparks', 'a picture: sparks');
  assert.equal(pick({ burst: 'confetti' }).bursts[0].kind, 'confetti');
});
test('play: Collectible 🧲 -- near enough it drifts to the player, faster as it gets nearer, and is picked up; out of reach, or held, it stays', () => {
  const g = new Game();
  const coinObj = node('Coin'); withUse(coinObj, 'collectible', { magnet: 150 });
  const coin = g.make(coinObj, 400, 100);
  const p = g.player(node('Player'), 200, 100); // 200 px apart: out of reach
  g.frames(5);
  near(coin.x, 400, 'out of reach: it stays');
  p.x = 280; // 120 px apart
  coin.dragging = true; g.frames(3);
  near(coin.x, 400, 'held by a finger: it stays');
  coin.dragging = false;
  const steps: number[] = [];
  let last = coin.x;
  for (let i = 0; i < 60 && coin.alive; i++) { g.frame(); if (coin.alive) { steps.push(last - coin.x); last = coin.x; } }
  assert.ok(!coin.alive, 'reached and picked up');
  assert.equal(g.score, 1);
  assert.ok(steps.length >= 3, `it drifted over a few frames (${steps.length})`);
  assert.ok(steps[steps.length - 1] > steps[0], `faster as it got nearer (${steps.map((s) => s.toFixed(1)).join(', ')})`);
  assert.ok(steps[0] >= 2 && steps[0] < 5, `slow at the edge of its reach (${steps[0]})`);
  const g2 = new Game();
  const plain = node('Coin'); withUse(plain, 'collectible');
  const c2 = g2.make(plain, 300, 100);
  g2.player(node('Player'), 230, 100);
  g2.frames(20);
  near(c2.x, 300, 'no magnet: it never moves');
});
test('play: Collectible ⏳ -- picked up, it’s away (hidden, no size, not picked up again), and comes back after its time where it started, at its size', () => {
  const g = new Game();
  const coinObj = node('Coin'); withUse(coinObj, 'collectible', { magnet: 150, respawn: 2 });
  hearAll(coinObj, 'self.visible');
  const coin = g.make(coinObj, 300, 100);
  const p = g.player(node('Player'), 220, 100); // the magnet pulls it off its place before it's picked up
  for (let i = 0; i < 60 && coin.visible; i++) g.frame();
  assert.equal(g.score, 1, 'picked up');
  assert.ok(coin.alive && !coin.visible && coin.w === 0 && coin.h === 0, 'away: hidden, no size');
  assert.deepEqual(g.heard, ['collected:true'], '"collected" (while it was still there)');
  onTo(p, { cx: 320, cy: 120 } as Inst); // the player stands where it started
  g.seconds(1.8);
  assert.equal(g.score, 1, 'not picked up while it’s away');
  assert.ok(!coin.visible);
  awayFrom(p);
  g.seconds(0.3);
  assert.ok(coin.visible, 'back');
  assert.deepEqual(g.heard, ['collected:true', 'came back:true'], '"came back"');
  g.seconds(0.3);
  near(coin.w, 40, 'its size again'); near(coin.h, 40, 'its size again');
  near(coin.cx, 320, 'where it started'); near(coin.cy, 120, 'where it started');
  onTo(p, coin); g.frame();
  assert.equal(g.score, 2, 'picked up again');
});
test('play: Collectible ⏳ -- it comes back where its own "When created" (or the one that made it) put it', () => {
  const g = new Game();
  const coinObj = node('Coin', [{ type: 'create', actions: [codeBlock('self.x = 500;\nself.y = 300;')] }]);
  withUse(coinObj, 'collectible', { respawn: 1 });
  const a = g.make(coinObj, 0, 0);
  const b = g.spawn('Coin', 0, 0)!;
  b.x = 100; b.y = 400; // moved by the code that made it
  const p = g.player(node('Player'), 0, 0);
  g.frame();
  for (const c of [a, b]) { onTo(p, c); g.frame(); }
  assert.equal(g.score, 2);
  awayFrom(p);
  g.seconds(1.5);
  near(a.cx, 520, 'its own create’s place'); near(a.cy, 320, 'its own create’s place');
  near(b.cx, 120, 'where it was put'); near(b.cy, 420, 'where it was put');
});
test('play: Collectible -- hidden, or held by a finger: not picked up', () => {
  const g = new Game();
  const coinObj = node('Coin'); withUse(coinObj, 'collectible');
  const coin = g.make(coinObj, 200, 100);
  const p = g.player(node('Player'), 0, 0);
  coin.visible = false; onTo(p, coin); g.frames(2);
  assert.ok(coin.alive, 'hidden');
  coin.visible = true; coin.dragging = true; g.frames(2);
  assert.ok(coin.alive, 'held');
  coin.dragging = false; g.frame();
  assert.ok(!coin.alive, 'let go: picked up');
});
for (const order of [['draggable', 'collectible'], ['collectible', 'draggable']]) {
  test(`play: ${order.join(' + ')} -- dragged onto the piggy bank: not while it’s held over it, picked up when let go there`, () => {
    const g = new Game();
    const coinObj = node('Coin');
    for (const id of order) withUse(coinObj, id, id === 'collectible' ? { by: 'Piggy' } : { lift: false });
    const coin = g.make(coinObj, 100, 100);
    g.make(node('Piggy'), 400, 100);
    g.press(120, 120); g.frame();
    for (const x of [200, 300, 420]) { g.move(x, 120); g.frame(); }
    assert.ok(coin.alive && coin.dragging, 'held over it: not yet');
    g.release(); g.frame();
    assert.ok(!coin.alive, 'let go on it: picked up');
    assert.equal(g.score, 1);
  });
}

// ---- 🎒 Inventory alone
test('play: Inventory -- a node it names, touched, goes in its bag (as its name, or its own "item" variable) and leaves the room', () => {
  const g = new Game();
  const antObj = node('Ant'); withUse(antObj, 'inventory', { picks: 'Crumb' });
  hearAll(antObj, 'self.vars._bag.item');
  const ant = g.make(antObj, 0, 0);
  const crumbObj = node('Crumb', [], { vars: [{ name: 'item', value: '' }] });
  const c1 = g.make(crumbObj, 300, 300);
  const c2 = g.make(crumbObj, 400, 300);
  c2.vars.item = 'Big crumb';
  assert.deepEqual(ant.vars.bag, [], 'its own bag, made');
  assert.ok(!('bag' in g.vars), 'not the game’s');
  onTo(ant, c1); g.frame();
  assert.deepEqual(ant.vars.bag, ['Crumb']);
  assert.ok(!c1.alive, 'it left the room');
  onTo(ant, c2); g.frame();
  assert.deepEqual(ant.vars.bag, ['Crumb', 'Big crumb'], 'its own item variable');
  assert.deepEqual(g.heard, ['picked up item:Crumb', 'picked up item:Big crumb']);
  assert.equal(ant.vars._bag.got, 2);
  const rock = g.make(node('Rock'), 0, 0);
  onTo(ant, rock); g.frame();
  assert.ok(rock.alive, 'what it doesn’t name stays');
});
test('play: Inventory -- holds at most so many: the next stays, "bag full" once while it touches it, again when it comes back', () => {
  const g = new Game();
  const antObj = node('Ant'); withUse(antObj, 'inventory', { picks: 'Crumb', cap: 2 });
  hearAll(antObj, 'self.vars._bag.item');
  const ant = g.make(antObj, 0, 0);
  const crumbs = [0, 1, 2].map(() => g.make(node('Crumb'), 300, 300));
  onTo(ant, crumbs[0]);
  g.frames(10);
  assert.deepEqual(ant.vars.bag, ['Crumb', 'Crumb'], 'two');
  assert.equal(g.all('Crumb').length, 1, 'the third stays');
  assert.deepEqual(g.heard, ['picked up item:Crumb', 'picked up item:Crumb', 'bag full:Crumb'], '"bag full" once in 10 frames');
  awayFrom(ant); g.seconds(0.5);
  onTo(ant, crumbs[2]); g.frames(5);
  assert.equal(g.heard.filter((h) => h.startsWith('bag full')).length, 2, 'again, touching it again');
  ant.vars._bag.cap = 3; g.frame();
  assert.deepEqual(ant.vars.bag, ['Crumb', 'Crumb', 'Crumb'], 'a bigger bag (_bag.cap, in code): room again');
});
test('play: Inventory -- which list: its own (made, or its variable), the game’s when the game has one; the Lists blocks use the same list', () => {
  // its own variable, as its node has it
  const g = new Game();
  const own = node('Ant', [], { vars: [{ name: 'bag', value: ['Seed'] }] }); withUse(own, 'inventory', { picks: 'Crumb' });
  const a = g.make(own, 0, 0);
  onTo(a, g.make(node('Crumb'), 300, 300)); g.frame();
  assert.deepEqual(a.vars.bag, ['Seed', 'Crumb']);
  // the game's (a game variable that's a list), shared -- and a "📋 Add … to list bag" block of the node's own adds to it
  const g2 = new Game({ globals: [{ name: 'bag', value: [] }] });
  const hero = node('Hero', [{ type: 'create', actions: [{ block: 'listAdd', args: { value: '"Map"', list: 'bag', where: 'end' } }] }]);
  withUse(hero, 'inventory', { picks: 'Crumb' });
  const h = g2.make(hero, 0, 0);
  onTo(h, g2.make(node('Crumb'), 300, 300)); g2.frame();
  assert.ok(!Object.prototype.hasOwnProperty.call(h.vars, 'bag'), 'no list of its own');
  assert.deepEqual(g2.vars.bag, ['Map', 'Crumb'], 'the game’s list, the block’s item in it too');
  // a name of its own; two carriers, two bags
  const g3 = new Game();
  const antObj = node('Ant'); withUse(antObj, 'inventory', { picks: 'Crumb', list: 'pouch' });
  const [x, y] = [g3.make(antObj, 0, 0), g3.make(antObj, 0, 200)];
  onTo(x, g3.make(node('Crumb'), 300, 300)); g3.frame();
  assert.deepEqual([x.vars.pouch, y.vars.pouch], [['Crumb'], []], 'each its own');
});
test('play: Inventory ⚗️ -- two that merge become one as they go in (an item’s "next", a merge recipe’s two), again while it can; off: no merging', () => {
  const run = (merge: boolean, names: string[]) => {
    const g = new Game(ITEMS());
    const heroObj = node('Hero'); withUse(heroObj, 'inventory', { picks: names.join(', '), merge });
    hearAll(heroObj, 'self.vars._bag.item');
    const h = g.make(heroObj, 0, 0);
    for (const n of names) if (!g.objectNamed(n)) g.project.objects!.push(node(n));
    return { g, h, take: (n: string) => { const c = g.spawn(n, 300, 300)!; onTo(h, c); g.frame(); } };
  };
  const a = run(true, ['Ant']);
  a.take('Ant'); a.take('Ant');
  assert.deepEqual(a.h.vars.bag, ['Beetle'], 'two ants: a beetle');
  a.take('Ant'); a.take('Ant');
  assert.deepEqual(a.h.vars.bag, ['Scorpion'], 'and two beetles: a scorpion');
  assert.deepEqual(a.g.heard.filter((x) => x.startsWith('items merged')), ['items merged:Beetle', 'items merged:Beetle', 'items merged:Scorpion']);
  const b = run(true, ['Stick', 'Leaf']);
  b.take('Stick'); b.take('Leaf');
  assert.deepEqual(b.h.vars.bag, ['Torch'], 'a stick and a leaf: a torch (a merge recipe)');
  const c = run(false, ['Ant']);
  c.take('Ant'); c.take('Ant');
  assert.deepEqual(c.h.vars.bag, ['Ant', 'Ant'], 'not ticked: no merging');
  // a full bag still takes one that merges with one in it (the two become one: it fits) -- and only that
  const full = (merge: boolean) => {
    const g = new Game(ITEMS());
    for (const n of ['Ant', 'Stick']) g.project.objects!.push(node(n));
    const heroObj = node('Hero'); withUse(heroObj, 'inventory', { picks: 'Ant, Stick', merge, cap: 1 });
    hearAll(heroObj, 'self.vars._bag.item');
    const h = g.make(heroObj, 0, 0);
    h.vars.bag.push('Ant');
    const stick = g.spawn('Stick', 300, 300)!;
    onTo(h, stick); g.frame();
    awayFrom(stick);
    const ant = g.spawn('Ant', 300, 300)!;
    onTo(h, ant); g.frame();
    return { bag: h.vars.bag, heard: g.heard, ant };
  };
  const m = full(true);
  assert.deepEqual([m.bag, m.heard], [['Beetle'], ['bag full:Stick', 'picked up item:Ant', 'items merged:Beetle']], 'merging: the stick doesn’t fit, the ant does');
  const n = full(false);
  assert.deepEqual([n.bag, n.heard, n.ant.alive], [['Ant'], ['bag full:Stick', 'bag full:Ant'], true], 'not merging: neither fits');
});
test('play: Inventory 📨 "drop item" -- the last one out, its node put down in front of it (its item type’s, or one of its name; none: gone)', () => {
  const g = new Game(ITEMS());
  for (const n of ['Coin', 'Apple']) g.project.objects!.push(node(n));
  const antObj = node('Ant'); withUse(antObj, 'inventory');
  hearAll(antObj, 'self.vars._bag.item');
  const ant = g.make(antObj, 100, 100);
  ant.vars.bag.push('Ghost', 'Apple', 'Gold');
  g.send('drop item', ant);
  assert.deepEqual(ant.vars.bag, ['Ghost', 'Apple']);
  const coin = g.all('Coin')[0];
  assert.ok(coin, 'Gold’s node (its item type’s) is put down');
  near(coin.cx, 120 + 48, 'in front of it (it faces right), clear of it'); near(coin.cy, 120, 'level with it');
  assert.ok(!coin.touches(ant), 'clear of it');
  assert.equal(coin.vars.item, 'Gold', 'still Gold');
  g.send('drop item', ant);
  const apple = g.all('Apple')[0];
  assert.ok(apple && apple.vars.item === undefined, 'a node of its name, as it is');
  g.send('drop item', ant);
  assert.deepEqual(ant.vars.bag, [], 'Ghost: no node, just gone');
  g.send('drop item', ant);
  assert.deepEqual(g.heard, ['dropped item:Gold', 'dropped item:Apple', 'dropped item:Ghost'], 'an empty bag: nothing');
  assert.deepEqual(g.errors, [], 'no node made that isn’t there');
});
test('play: Inventory 📨 "drop item" -- the way it faces: mirrored, standing still; where it’s going, moving; "puts its node down" off', () => {
  const at = (setup: (a: Inst) => void, s: Settings = {}) => {
    const g = new Game();
    g.project.objects!.push(node('Apple'));
    const antObj = node('Ant'); withUse(antObj, 'inventory', s);
    const ant = g.make(antObj, 300, 300);
    setup(ant);
    ant.vars.bag.push('Apple');
    g.send('drop item', ant);
    return { g, apple: g.all('Apple')[0] };
  };
  near(at((a) => { a.flipX = true; }).apple.cx, 320 - 48, 'mirrored: to its left');
  near(at((a) => { a.vspeed = 2; }).apple.cy, 320 + 48, 'going down: below it');
  near(at((a) => { a.angle = 90; a.angleUsed = true; }).apple.cy, 320 - 48, 'turned to face up: above it');
  const off = at(() => {}, { putDown: false });
  assert.ok(!off.apple, 'off: nothing put down');
});
test('play: Inventory -- what it just dropped isn’t picked up again for a second', () => {
  const g = new Game();
  const antObj = node('Ant'); withUse(antObj, 'inventory', { picks: 'Apple' });
  g.project.objects!.push(node('Apple'));
  const ant = g.make(antObj, 100, 100);
  ant.vars.bag.push('Apple');
  g.send('drop item', ant);
  const apple = g.all('Apple')[0];
  onTo(ant, apple);
  g.seconds(0.9);
  assert.ok(apple.alive, 'not yet');
  g.seconds(0.2);
  assert.ok(!apple.alive, 'then it is');
  assert.deepEqual(ant.vars.bag, ['Apple']);
});
test('play: Inventory 📨 "use item" -- the last one, the first one, the first with a tag; "used item" says which; none to use: nothing', () => {
  const run = (s: Settings, bag: string[]) => {
    const g = new Game(ITEMS());
    const heroObj = node('Hero'); withUse(heroObj, 'inventory', s);
    hearAll(heroObj, "self.vars._bag.item + '/' + game.stat(self.vars._bag.item, 'heal')");
    const h = g.make(heroObj, 0, 0);
    h.vars.bag.push(...bag);
    g.send('use item', h);
    return { g, h };
  };
  const last = run({}, ['Potion', 'Key', 'Apple']);
  assert.deepEqual([last.h.vars.bag, last.g.heard], [['Potion', 'Key'], ['used item:Apple/0']]);
  const first = run({ use: 'first' }, ['Potion', 'Key', 'Apple']);
  assert.deepEqual([first.h.vars.bag, first.g.heard], [['Key', 'Apple'], ['used item:Potion/25']], 'its numbers, from its type');
  const tagged = run({ use: 'tag', tag: 'key' }, ['Potion', 'Key', 'Apple']);
  assert.deepEqual(tagged.h.vars.bag, ['Potion', 'Apple']);
  const none = run({ use: 'tag', tag: 'potion' }, ['Key']);
  assert.deepEqual([none.h.vars.bag, none.g.heard], [['Key'], []]);
  const empty = run({}, []);
  assert.deepEqual(empty.g.heard, []);
});

// ---- 💰 + 🎒 together
/** A sword that goes in a bag, a hero with one -- made in the order asked. */
function swordAndHero(order: 'sword first' | 'hero first', sword: Settings = {}, hero: Settings = {}) {
  const g = new Game(ITEMS());
  const swordObj = node('Sword', [], { sprite: sprite('🗡️') }); withUse(swordObj, 'collectible', { gives: 'bag', ...sword });
  hearAll(swordObj, 'self.vars._collect.by && self.vars._collect.by.name');
  const heroObj = node('Hero'); withUse(heroObj, 'inventory', hero);
  hearAll(heroObj, 'self.vars._bag.item');
  let s: Inst, h: Inst;
  if (order === 'sword first') { s = g.make(swordObj, 300, 100); h = g.player(heroObj, 0, 100); }
  else { h = g.player(heroObj, 0, 100); s = g.make(swordObj, 300, 100); }
  return { g, s, h };
}
for (const order of ['sword first', 'hero first'] as const) {
  test(`play: Collectible 🎒 + Inventory (${order}) -- in the bag, its ding and burst, "collected" (who: the hero), "picked up item", gone`, () => {
    const { g, s, h } = swordAndHero(order);
    onTo(h, s); g.frame();
    assert.deepEqual(h.vars.bag, ['Sword']);
    assert.ok(!s.alive, 'gone');
    assert.deepEqual(g.beeps, [[1320, 0.12]], 'one ding');
    assert.equal(g.bursts.length, 1, 'one burst');
    assert.deepEqual(g.heard, ['collected:Hero', 'picked up item:Sword']);
    assert.equal(g.score, 0, 'nothing added: it went in the bag');
  });
  test(`play: Collectible 🎒 + Inventory (${order}) -- named by the bag, it’s taken whoever its "Picked up by" names, and comes back later`, () => {
    const g = new Game();
    const seedObj = node('Seed'); withUse(seedObj, 'collectible', { gives: 'bag', respawn: 1 });
    const antObj = node('Ant'); withUse(antObj, 'inventory', { picks: 'Seed' });
    hearAll(seedObj, 'self.vars._collect.by && self.vars._collect.by.name');
    let seed: Inst, ant: Inst;
    if (order === 'sword first') { seed = g.make(seedObj, 300, 100); ant = g.make(antObj, 0, 100); }
    else { ant = g.make(antObj, 0, 100); seed = g.make(seedObj, 300, 100); }
    g.player(node('Player'), 600, 500);
    onTo(ant, seed); g.frames(3);
    assert.deepEqual(ant.vars.bag, ['Seed'], 'once');
    assert.ok(seed.alive && !seed.visible, 'away');
    assert.deepEqual(g.heard, ['collected:Ant'], 'collected (its ding, its burst, "collected")');
    assert.deepEqual([g.beeps.length, g.bursts.length], [1, 1]);
    awayFrom(ant); g.seconds(1.2);
    assert.ok(seed.visible, 'back');
  });
}
test('play: Collectible 🎒 -- touched by who picks it up with no bag: it stays', () => {
  const g = new Game();
  const swordObj = node('Sword'); withUse(swordObj, 'collectible', { gives: 'bag', magnet: 150 });
  const s = g.make(swordObj, 300, 100);
  const p = g.player(node('Player'), 200, 100);
  g.frames(10);
  near(s.x, 300, 'its magnet doesn’t pull it to one with no bag');
  onTo(p, s); g.frames(3);
  assert.ok(s.alive && s.visible, 'it stays');
  assert.deepEqual([g.beeps, g.score], [[], 0]);
});
test('play: Collectible 🎒 -- a full bag: it stays ("bag full" once), its magnet doesn’t pull it; a drop makes room, and in it goes', () => {
  const { g, s, h } = swordAndHero('hero first', { magnet: 150 }, { cap: 1 });
  h.vars.bag.push('Apple');
  h.x = 200; // 100 px from the sword: in its magnet's reach
  g.frames(10);
  near(s.x, 300, 'not pulled to a full bag');
  onTo(h, s); g.frames(10);
  assert.ok(s.alive, 'it stays');
  assert.deepEqual(g.heard, ['bag full:Sword'], '"bag full", once');
  g.send('drop item', h); // (an Apple has no node here: it's just gone)
  g.frame();
  assert.deepEqual(h.vars.bag, ['Sword'], 'room again: in it goes');
  assert.ok(!s.alive);
});
test('play: Collectible 🎒 -- ants pick up the crumbs that name them, each into its own bag; the player can’t', () => {
  const g = new Game();
  const crumbObj = node('Crumb'); withUse(crumbObj, 'collectible', { gives: 'bag', by: 'Ant' });
  const antObj = node('Ant'); withUse(antObj, 'inventory', { cap: 2 });
  const [a1, a2] = [g.make(antObj, 0, 0), g.make(antObj, 0, 300)];
  const p = g.player(node('Player'), 600, 0);
  const crumbs = [100, 160, 220, 400].map((x) => g.make(crumbObj, x, 500));
  onTo(p, crumbs[3]); g.frame();
  assert.ok(crumbs[3].alive, 'not by the player');
  onTo(a1, crumbs[0]); g.frame();
  onTo(a1, crumbs[1]); g.frame();
  onTo(a2, crumbs[2]); g.frame();
  assert.deepEqual([a1.vars.bag, a2.vars.bag], [['Crumb', 'Crumb'], ['Crumb']]);
});
test('play: Collectible not set to go in a bag, named by a bag: never in the bag -- collected as it says (both orders)', () => {
  for (const coinFirst of [true, false]) {
    const g = new Game();
    const coinObj = node('Coin'); withUse(coinObj, 'collectible');
    const heroObj = node('Hero'); withUse(heroObj, 'inventory', { picks: 'Coin' });
    let coin: Inst, h: Inst;
    if (coinFirst) { coin = g.make(coinObj, 300, 100); h = g.player(heroObj, 0, 100); }
    else { h = g.player(heroObj, 0, 100); coin = g.make(coinObj, 300, 100); }
    onTo(h, coin); g.frame();
    assert.deepEqual([g.score, h.vars.bag, coin.alive], [1, [], false], `coin first: ${coinFirst}`);
  }
});
test('play: Collectible 🎒 -- what was just dropped isn’t pulled back by its magnet for a second; then it is, and goes in again', () => {
  const g = new Game(ITEMS());
  const swordObj = node('Sword'); withUse(swordObj, 'collectible', { gives: 'bag', magnet: 150 });
  g.project.objects!.push(swordObj);
  const heroObj = node('Hero'); withUse(heroObj, 'inventory');
  const h = g.player(heroObj, 100, 100);
  h.vars.bag.push('Sword');
  g.send('drop item', h);
  const s = g.all('Sword')[0];
  const x0 = s.x;
  g.seconds(0.8);
  near(s.x, x0, 'it lies where it was put down');
  assert.deepEqual(h.vars.bag, []);
  g.seconds(1);
  assert.ok(!s.alive, 'then pulled back and picked up');
  assert.deepEqual(h.vars.bag, ['Sword']);
});
test('play: both turned into events (one, the other, both): they play the same', () => {
  const play = (turn: ('sword' | 'hero')[]) => {
    const g = new Game(ITEMS());
    const swordObj = node('Sword'); withUse(swordObj, 'collectible', { gives: 'bag', magnet: 100, respawn: 1 });
    const heroObj = node('Hero'); withUse(heroObj, 'inventory', { cap: 3, merge: true, picks: 'Ant, Stick' });
    hearAll(swordObj, "''"); hearAll(heroObj, 'self.vars._bag.item');
    if (turn.includes('sword')) turnIntoEvents(swordObj, 0);
    if (turn.includes('hero')) turnIntoEvents(heroObj, 0);
    for (const n of ['Ant', 'Stick']) g.project.objects!.push(node(n));
    const s = g.make(swordObj, 300, 100);
    const h = g.player(heroObj, 230, 100); // 70 px away: in its magnet's reach
    g.frames(30); // pulled in, picked up: [Sword] (and it's away for a second)
    // two ants: a beetle; a stick; the second stick: no room ("bag full", once)
    for (const n of ['Ant', 'Ant', 'Stick', 'Stick']) { const c = g.spawn(n, 0, 450)!; onTo(h, c); g.frames(2); }
    // the stick put down in front of it (not taken back for a second); room: the other stick goes in; then it's used
    g.send('drop item', h); g.frames(2);
    g.send('use item', h);
    awayFrom(h); g.seconds(1.2); // the sword is back
    onTo(h, s); g.frames(2); // and in the bag again
    return { bag: h.vars.bag, log: JSON.stringify({ bag: h.vars.bag, heard: g.heard, sent: g.sent, beeps: g.beeps.length, bursts: g.bursts.length, s: [s.alive, s.visible], copies: g.instances.map((i) => `${i.name}@${Math.round(i.x)},${Math.round(i.y)}`) }) };
  };
  const { bag, log: ran } = play([]);
  assert.deepEqual(bag, ['Sword', 'Beetle', 'Sword'], ran);
  for (const want of ['collected:', 'items merged:Beetle', 'bag full:Stick', 'dropped item:Stick', 'used item:Stick', 'came back:', 'Stick@']) assert.ok(ran.includes(want), `it played "${want}": ${ran}`);
  for (const turn of [['sword'], ['hero'], ['sword', 'hero']] as ('sword' | 'hero')[][]) assert.equal(play(turn).log, ran, `turned: ${turn.join(' + ')}`);
});
test('play: one switched off does nothing', () => {
  const g = new Game();
  const coinObj = node('Coin'); const use = withUse(coinObj, 'collectible');
  use.off = true;
  const coin = g.make(coinObj, 200, 100);
  const p = g.player(node('Player'), 0, 0);
  onTo(p, coin); g.frames(3);
  assert.ok(coin.alive && g.score === 0);
  const antObj = node('Ant'); const bag = withUse(antObj, 'inventory', { picks: 'Crumb' });
  bag.off = true;
  const ant = g.make(antObj, 0, 300);
  onTo(ant, g.make(node('Crumb'), 0, 0)); g.frames(2);
  assert.equal(ant.vars.bag, undefined, 'no bag');
  removeBehaviour(antObj, 0);
});

// ------------------------------------------------------------
// 6. THE REAL RUNTIME: runtime.ts's own Game, its page stubbed (no canvas drawn, no sound), stepped by its own update()
//    -- so its masks, its `with` scopes and names, its messages, spawns and event order are the ones that run
// ------------------------------------------------------------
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
  console.warn = () => {}; // (three.js says it's imported twice: not ours)
  try { return { stub, ...(await import('../src/runtime.ts')) }; } finally { console.warn = warn; }
})();
/** A game of these nodes, with these copies placed ([node, x, y]), started in its own room. */
function realGame(objects: ObjectDef[], scene: [ObjectDef, number, number][], extra: Partial<Project> = {}) {
  const project = {
    format: 'pocketforge', version: 1, name: `g-items test ${Math.random()}`, settings: { width: 800, height: 600, background: '#000', silentSound: false },
    objects, assets: [], ...extra,
    rooms: [{ id: 'r1', name: 'Room', scene: scene.map(([o, x, y], i) => ({ id: `i${i}`, objectId: o.id, x, y })) }],
  } as unknown as Project;
  const game: any = new real.Game(project, real.stub);
  game.heard = []; game.beeps = []; game.bursts = [];
  game.beep = (p: number, l: number) => game.beeps.push([p, l]);
  game.burst = (kind: string) => game.bursts.push(kind);
  const errors: string[] = [];
  game.log = (msg: string, kind: string) => { if (kind === 'error') errors.push(msg); };
  return {
    game, errors,
    step: (n = 1) => { for (let i = 0; i < n; i++) { game.dt = 1 / 60; game.realDt = 1 / 60; game.update(); } },
    one: (name: string) => game.all(name)[0],
  };
}
const pos = (o: { x: number; y: number }, x: number, y: number) => { o.x = x; o.y = y; };

for (const turned of [false, true]) {
  const turn = (...objs: ObjectDef[]) => { if (turned) for (const o of objs) while (usesOf(o).length) turnIntoEvents(o, 0); };
  const say = turned ? ' (turned into events)' : '';
  /** A coin with a magnet that comes back, a hero; its events heard. */
  const coinGame = () => {
    const coin = node('Coin'); withUse(coin, 'collectible', { magnet: 150, respawn: 1 });
    hearAll(coin, 'self.vars._collect.by && self.vars._collect.by.name');
    const hero = node('Hero', [], { playable: true });
    turn(coin);
    return realGame([coin, hero], [[hero, 100, 100], [coin, 220, 100]]);
  };
  /** A sword that goes in a bag (with a magnet), a hero with a bag; an ant with a bag of 1 that picks up crumbs. */
  const bagGame = () => {
    const sword = node('Sword', [], { sprite: sprite('🗡️') }); withUse(sword, 'collectible', { gives: 'bag', magnet: 150 });
    const hero = node('Hero', [], { playable: true }); withUse(hero, 'inventory');
    const crumb = node('Crumb');
    const ant = node('Ant'); withUse(ant, 'inventory', { picks: 'Crumb', cap: 1 });
    hearAll(hero, 'self.vars._bag.item'); hearAll(ant, 'self.vars._bag.item'); hearAll(sword, 'self.vars._collect.by && self.vars._collect.by.name');
    turn(sword, hero, ant);
    return realGame([sword, hero, crumb, ant], [[hero, 100, 100], [sword, 100, 300], [ant, 500, 100], [crumb, 500, 100], [crumb, 500, 100]]);
  };
  test(`real runtime${say}: a coin with a magnet that comes back -- pulled in, +1, away, back where it started at its size, picked up again`, () => {
    const { game, errors, step, one } = coinGame();
    assert.equal(game.controlled?.name, 'Hero');
    step(40);
    const c = one('Coin');
    assert.equal(game.score, 1, 'pulled in and picked up');
    assert.ok(c && !c.visible && c.w === 0, 'away: hidden, no size');
    assert.deepEqual(game.beeps, [[1320, 0.12]]); assert.deepEqual(game.bursts, ['sparks']);
    pos(game.controlled, 600, 500);
    step(80);
    assert.ok(c.visible, 'back');
    near(c.w, 40, 'its size'); near(c.cx, 240, 'where it started'); near(c.cy, 120, 'where it started');
    pos(game.controlled, c.x, c.y); step(2);
    assert.equal(game.score, 2, 'picked up again');
    // ("came back" is nobody's doing: who picked it up is null then)
    assert.deepEqual(game.heard, ['collected:Hero', 'came back:null', 'collected:Hero']);
    assert.deepEqual(errors, []);
  });
  test(`real runtime${say}: 💾 a save slot taken while the coin is away, loaded -- it still comes back (what it keeps is plain data)`, () => {
    const { game, errors, step, one } = coinGame();
    step(40);
    pos(game.controlled, 600, 500);
    const was = one('Coin');
    assert.equal(game.saveSlot(1), true, 'saved (a copy kept in its variables couldn’t be)');
    assert.equal(game.loadSlot(1), true, 'loaded');
    const c = one('Coin');
    assert.ok(c !== was && !c.visible && c.vars._collect.away > 0, 'away, as it was');
    step(80);
    assert.ok(c.visible, 'back'); near(c.cx, 240, 'where it started');
    assert.deepEqual(errors, []);
  });
  test(`real runtime${say}: a sword into the hero's bag, dropped in front of him, not taken back for a second; an ant's bag of 1 full`, () => {
    const { game, errors, step, one } = bagGame();
    const h = game.controlled;
    pos(h, 100, 300); step(2);
    assert.deepEqual(h.vars.bag, ['Sword']);
    assert.ok(!one('Sword'), 'gone from the room');
    assert.equal(game.uiVal('player.bag.length', null, -1), 1, 'player.bag reads it');
    assert.equal(game.uiText('{player.bag}', null), 'Sword', '{player.bag} in a UI text shows it');
    game.send('drop item', h); step(1);
    const s = one('Sword');
    assert.ok(s, 'put down'); near(s.cx, 120 + 48, 'in front of him');
    step(50);
    near(s.cx, 168, 'not pulled back while it’s locked');
    step(40);
    assert.ok(!one('Sword') && h.vars.bag.length === 1, 'then pulled back by its magnet, and in');
    const a = one('Ant');
    assert.deepEqual(a.vars.bag, ['Crumb'], 'one crumb (it holds 1)');
    assert.equal(game.all('Crumb').length, 1, 'the other stays');
    assert.deepEqual(game.heard.filter((x: string) => /Crumb/.test(x)), ['picked up item:Crumb', 'bag full:Crumb'], '"bag full", once');
    assert.deepEqual(game.heard.filter((x: string) => /Sword|Hero/.test(x)), ['collected:Hero', 'picked up item:Sword', 'dropped item:Sword', 'collected:Hero', 'picked up item:Sword']);
    assert.deepEqual(errors, []);
  });
  test(`real runtime${say}: 💾 a save slot with things in the bags, loaded -- the bags and their settings as they were, and they carry on`, () => {
    const { game, errors, step, one } = bagGame();
    pos(game.controlled, 100, 300); step(2);
    game.send('drop item', game.controlled); step(1); // (a sword lying in front of him, locked for a second)
    assert.equal(game.saveSlot(2), true, 'saved');
    assert.equal(game.loadSlot(2), true, 'loaded');
    const h = game.controlled, a = one('Ant');
    assert.deepEqual([h.vars.bag, a.vars.bag, a.vars._bag.cap], [[], ['Crumb'], 1], 'as they were');
    step(100);
    assert.deepEqual(h.vars.bag, ['Sword'], 'the hero’s sword pulled back in, after its lock');
    assert.equal(game.all('Crumb').length, 1, 'the ant’s bag still full');
    assert.deepEqual(errors, []);
  });
}

// ------------------------------------------------------------
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🎒 items behaviours: all ${passed} tests passed (the last 8 in runtime.ts's own Game)`);
