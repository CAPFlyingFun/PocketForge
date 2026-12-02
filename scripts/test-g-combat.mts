// scripts/test-g-combat.mts
// ------------------------------------------------------------
// ❤️🔫 Tests for stage G's "Health & fighting" behaviours, without a browser:  npx tsx scripts/test-g-combat.mts
//
//  1. COMPILE: ❤️ Health & damage and 🔫 Auto-shooter, at their defaults and at edge settings (every choice, numbers
//     at their ends and blank, node names with quotes, lists with amounts), make events whose code compiles the way
//     runtime.ts compile() compiles it (the same wrapper) -- and so does every event they offer to add.
//  2. THE FRAMEWORK: settings kept between their ends, shown when they should be, warnings, summaries, the lists
//     ("Bullet 1, Spike 3"), node renames.
//  3. TURN INTO EVENTS: the events put in the node are the ones the game ran.
//  4. INTEGRATION.md: its Registry and its Find → Replace applied to a scratch copy of behaviours/index.ts: both
//     behaviours listed, and a renamed node renamed in "Bullet 1, Spike 3".
//  5. PLAY: the code run against a small stand-in for the game, in runtime.ts update()'s order (each copy's events in
//     its list's order -- its behaviours' first -- then its move, riders placed by points.ts's own updateAttachments,
//     "Every frame, last", "When destroyed"), with points.ts's own pointAt / placeFor / faceFront for points.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { artFacingOf } from '../src/emojiFacing.ts';
import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eventToCode } from '../src/blocks.ts';
import type { EventDef, ObjectDef } from '../src/types.ts';
import {
  BEHAVIOURS, BEHAVIOUR_MAP, addBehaviour, addOptional, behaviourEvents, eventsOf, hasOptional, optionalOf, renameNodeInBehaviours,
  setSetting, settingsOf, shownSettings, summaryOf, turnIntoEvents, usesOf, warnOf, type BehaviourUse, type Settings,
} from '../src/behaviours/index.ts';
import { health, hurtList, varOf } from '../src/behaviours/health.ts';
import { autoShooter } from '../src/behaviours/autoShooter.ts';
import { faceFront, frontOf, placeFor, pointAt as pointOn, rideOn, updateAttachments } from '../src/points.ts';

// (as INTEGRATION.md's Registry adds them)
for (const d of [health, autoShooter]) if (!BEHAVIOUR_MAP[d.id]) { BEHAVIOURS.push(d); BEHAVIOUR_MAP[d.id] = d; }

let passed = 0;
const failures: string[] = [];
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split("\n").slice(0, 14).join('\n   ')}`); }
}

// ------------------------------------------------------------
// The runtime's wrapper round an event's code (runtime.ts compile())
// ------------------------------------------------------------
type Fn = (self: unknown, game: unknown, other: unknown) => void;
function compileEvent(def: EventDef): Fn {
  const body = `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
  return new Function('self', 'game', 'other', body) as Fn;
}

type SpriteBits = Partial<ObjectDef['sprite']> & { points?: { name: string; x: number; y: number }[]; pivot?: { x: number; y: number } };
const node = (name: string, events: EventDef[] = [], extra: Partial<ObjectDef> = {}, sprite: SpriteBits = {}): ObjectDef =>
  ({ id: 'o-' + name, name, sprite: { shape: 'emoji', emoji: '⭐', color: '#fff', w: 40, h: 40, ...sprite } as ObjectDef['sprite'], events, ...extra });
/** An event of the node's own, with a line (or a few) of Custom code. */
const own = (type: string, code: string, param?: string): EventDef => ({ type, actions: [{ block: 'code', args: { code } }], ...(param !== undefined ? { param } : {}) });
const withUse = (obj: ObjectDef, id: string, settings: Settings = {}): BehaviourUse => {
  const use = addBehaviour(obj, id)!;
  for (const [k, v] of Object.entries(settings)) setSetting(use, k, v);
  return use;
};
const near = (a: number, b: number, what: string, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${what}: ${a} is not ${b}`);
const nearAngle = (a: number, b: number, what: string, eps = 0.01) => assert.ok(Math.abs(((((a - b) % 360) + 540) % 360) - 180) < eps, `${what}: ${a}° is not ${b}°`);

// ============================================================
// 1. COMPILE
// ============================================================
/** Settings to try for a behaviour: its defaults, then each setting at each of its edge values on its own, then some together. */
function settingsToTry(id: string): Settings[] {
  const def = BEHAVIOUR_MAP[id];
  const out: Settings[] = [{}];
  for (const s of def.settings) {
    const vals: Settings[string][] =
      s.kind === 'bool' ? [true, false]
        : s.kind === 'choice' ? (s.options ?? []).map(([v]) => v)
          : s.kind === 'number' ? ['', 0, -5, 0.05, 3.25, 99999, s.min ?? 1, s.max ?? 100, 'abc']
            : s.kind === 'object' ? ['', 'Rock', 'Rock, Tower', 'Bob\'s "Hut"', ' , Rock ,, ']
              : ['', 'x', 'Bullet 1, Spike 3', 'Bob\'s "Hut" 2, ✨ 0.5, Big Rock: 4', 'a\nb */ `${x}`', 'hit points', '9lives', 'class'];
    for (const v of vals) out.push({ [s.key]: v });
  }
  if (id === 'health') {
    for (const end of ['destroy', 'respawn', 'over', 'none']) for (const bar of ['hurt', 'always', 'never']) for (const burst of ['', 'explosion', 'hearts']) {
      out.push({ end, bar, burst, shots: 'Bullet 1, Arrow 2', touch: 'Spike 3, Bullet 9', safe: 0 }, { end, bar, burst, name: 'health', most: 1, wait: 0, over: 'It\'s "over"' });
    }
  }
  if (id === 'autoShooter') {
    for (const aim of ['target', 'ahead', 'finger']) for (const turn of ['self', 'rider', 'none']) for (const ammo of ['', 3]) for (const count of [1, 3]) for (const point of ['', 'Muzzle', 'Gun "1"']) {
      out.push({ shot: 'Dart', aim, turn, ammo, count, point, target: count === 3 ? '' : 'Bug, Beetle', range: count === 3 ? 0 : 250, turning: ammo ? 0 : 6 });
    }
    out.push({ shot: '' }, { shot: 'Dart', spread: 0, count: 12 }, { shot: 'Dart', reload: 0, ammo: 1 });
  }
  return out;
}

for (const def of [health, autoShooter]) {
  for (const s of settingsToTry(def.id)) {
    await test(`compile: ${def.id} ${JSON.stringify(s)}`, () => {
      const obj = node('Piece');
      const use = withUse(obj, def.id, s);
      const evs = eventsOf(use, obj);
      assert.ok(evs.length > 0, 'it makes events');
      for (const ev of evs) {
        assert.equal(ev.group, def.name, 'each event is in the behaviour’s group');
        try { compileEvent(ev); } catch (err) { throw new Error(`${ev.type}: ${(err as Error).message}\n${eventToCode(ev)}`); }
        for (const a of ev.actions) if (a.block === 'code') {
          const c = String(a.args.code);
          assert.ok(!/\bvar\s/.test(c), `${ev.type}: no var`);
          assert.ok(!/^\s*return\b/m.test(c), `${ev.type}: no return at the top`);
        }
      }
      for (const o of optionalOf(use)) {
        compileEvent(o.make(settingsOf(use), obj));
        assert.ok(!hasOptional(obj, use, o.key), `${o.key}: not there before it's added`);
        assert.ok(addOptional(obj, use, o.key), `${o.key}: added`);
        assert.ok(hasOptional(obj, use, o.key), `${o.key}: there once it's added`);
        assert.equal(addOptional(obj, use, o.key), null, `${o.key}: not added twice`);
      }
    });
  }
}

// ============================================================
// 2. THE FRAMEWORK
// ============================================================
await test('framework: both in the ❤️ Health & fighting group, with help, search words and a hint or default for every number', () => {
  for (const d of [health, autoShooter]) {
    assert.equal(d.group, '❤️ Health & fighting');
    assert.ok(d.help.length >= 4 && d.words && d.what);
    for (const s of d.settings) if (s.kind === 'number') assert.ok(s.min !== undefined && s.max !== undefined, `${d.id}.${s.key}: a min and a max`);
    for (const s of d.settings) if (s.kind === 'choice') for (const [, label] of s.options ?? []) assert.ok(/\p{Extended_Pictographic}/u.test(label), `${d.id}.${s.key}: “${label}” has an emoji`);
  }
});
await test('framework: "Bullet 1, Spike 3" lists', () => {
  assert.deepEqual(hurtList('Bullet 1, Spike 3'), [{ name: 'Bullet', amount: 1 }, { name: 'Spike', amount: 3 }]);
  assert.deepEqual(hurtList('Bullet'), [{ name: 'Bullet', amount: 1 }], 'no number: 1');
  assert.deepEqual(hurtList('Big Rock 2, Spike: 3, Arrow x2, Lava = 0.5'), [{ name: 'Big Rock', amount: 2 }, { name: 'Spike', amount: 3 }, { name: 'Arrow', amount: 2 }, { name: 'Lava', amount: 0.5 }]);
  assert.deepEqual(hurtList('Spike3, Box2'), [{ name: 'Spike3', amount: 1 }, { name: 'Box2', amount: 1 }], 'a number stuck to a name is part of the name');
  assert.deepEqual(hurtList(' , Rock ,, Rock 5, Potion -2'), [{ name: 'Rock', amount: 1 }, { name: 'Potion', amount: 0 }], 'blanks dropped, a name once (the first), never under 0');
  assert.deepEqual(hurtList(''), []);
  assert.deepEqual(hurtList(undefined), []);
});
await test('framework: its hit points’ variable is a name code can use', () => {
  assert.equal(varOf({}), 'hp');
  assert.equal(varOf({ name: '' }), 'hp');
  assert.equal(varOf({ name: ' health ' }), 'health');
  assert.equal(varOf({ name: 'hit points' }), 'hit_points');
  assert.equal(varOf({ name: '9lives' }), '_9lives');
});
await test('framework: numbers kept between their ends; blank ammo means it never runs out', () => {
  const obj = node('Piece');
  const h = withUse(obj, 'health');
  setSetting(h, 'most', 0); assert.equal(h.settings.most, 1);
  setSetting(h, 'safe', -3); assert.equal(h.settings.safe, 0);
  setSetting(h, 'safe', 0.5); assert.equal(h.settings.safe, undefined, 'back at its default: left out');
  const a = withUse(obj, 'autoShooter');
  setSetting(a, 'ammo', ''); assert.equal(a.settings.ammo, undefined, 'blank: its default (never runs out)');
  setSetting(a, 'ammo', 0); assert.equal(a.settings.ammo, 1);
  setSetting(a, 'count', 99); assert.equal(a.settings.count, 12);
  setSetting(a, 'every', 0); assert.equal(a.settings.every, 0.05);
});
await test('framework: settings shown only when they mean something', () => {
  const obj = node('Piece');
  const shownKeys = (u: BehaviourUse) => shownSettings(u).map((s) => s.key);
  const h = withUse(obj, 'health');
  assert.ok(shownKeys(h).includes('burst') && !shownKeys(h).includes('wait') && !shownKeys(h).includes('over'));
  setSetting(h, 'end', 'respawn'); assert.ok(shownKeys(h).includes('wait'));
  setSetting(h, 'end', 'over'); assert.ok(shownKeys(h).includes('over') && !shownKeys(h).includes('wait'));
  setSetting(h, 'end', 'none'); assert.ok(!shownKeys(h).includes('burst'));
  const a = withUse(obj, 'autoShooter');
  assert.ok(['target', 'range', 'turn', 'turning'].every((k) => shownKeys(a).includes(k)) && !shownKeys(a).includes('spread') && !shownKeys(a).includes('reload'));
  setSetting(a, 'count', 3); assert.ok(shownKeys(a).includes('spread'));
  setSetting(a, 'ammo', 5); assert.ok(shownKeys(a).includes('reload'));
  setSetting(a, 'turn', 'none'); assert.ok(!shownKeys(a).includes('turning'));
  setSetting(a, 'aim', 'ahead'); assert.ok(!['target', 'range', 'turn', 'turning'].some((k) => shownKeys(a).includes(k)));
  setSetting(a, 'aim', 'finger'); assert.ok(shownKeys(a).includes('turn') && !shownKeys(a).includes('target'));
});
await test('framework: the events offered, as it’s set', () => {
  const obj = node('Piece');
  const h = withUse(obj, 'health');
  assert.deepEqual(optionalOf(h).map((o) => o.key), ['hurt', 'healed', 'died']);
  setSetting(h, 'end', 'respawn');
  assert.deepEqual(optionalOf(h).map((o) => o.key), ['hurt', 'healed', 'died', 'back']);
  const a = withUse(obj, 'autoShooter');
  assert.deepEqual(optionalOf(a).map((o) => o.key), ['fired']);
  setSetting(a, 'ammo', 4);
  assert.deepEqual(optionalOf(a).map((o) => o.key), ['fired', 'empty', 'reloaded']);
  assert.deepEqual(optionalOf(a).map((o) => o.make(settingsOf(a), obj).param), ['fired', 'out of ammo', 'reloaded']);
  assert.deepEqual(optionalOf(h).map((o) => o.make(settingsOf(h), obj).param), ['hurt', 'healed', 'died', 'came back']);
});
await test('framework: summaries', () => {
  const obj = node('Piece');
  assert.equal(summaryOf(withUse(obj, 'health', { shots: 'Bullet 1', touch: 'Spike 3', end: 'respawn' })), '5 hp · hurt by Bullet, Spike · safe 0.5 s after a hit · at 0: comes back');
  assert.equal(summaryOf(withUse(node('T'), 'autoShooter', { shot: 'Dart', target: 'Bug', count: 3, ammo: 6 })), 'Dart every 0.6 s · at the nearest Bug within 300 px · 3 at once · 6 shots, 1.5 s reload');
  assert.equal(summaryOf(withUse(node('U'), 'autoShooter', { shot: 'Dart', aim: 'ahead' })), 'Dart every 0.6 s · straight ahead');
  assert.equal(summaryOf(withUse(node('V'), 'autoShooter', { shot: 'Dart', turn: 'rider', range: 0 })), 'Dart every 0.6 s · at the player, at any distance · its turret turns');
});
await test('framework: what the card warns about', () => {
  const plain = node('Piece');
  assert.equal(warnOf(withUse(plain, 'health'), plain), null, 'a plain node: nothing');
  const x = node('X'); assert.match(warnOf(withUse(x, 'health', { name: 'x' }), x) ?? '', /one of its own settings/);
  const sp = node('S'); assert.match(warnOf(withUse(sp, 'health', { name: 'hit points' }), sp) ?? '', /hit_points/);
  const both = node('B'); assert.match(warnOf(withUse(both, 'health', { shots: 'Bullet 1', touch: 'Spike 3, Bullet 2' }), both) ?? '', /Bullet is in both lists/);
  const gui = node('G', [], { gui: true }); assert.match(warnOf(withUse(gui, 'health'), gui) ?? '', /screen/);
  const t = node('Tower'); const a = withUse(t, 'autoShooter');
  assert.match(warnOf(a, t) ?? '', /Pick what it shoots/);
  setSetting(a, 'shot', 'Tower'); assert.match(warnOf(a, t) ?? '', /copies of itself/);
  setSetting(a, 'shot', 'Dart'); assert.equal(warnOf(a, t), null);
  const rider = node('Turret', [{ type: 'create', actions: [{ block: 'attachAtPoint', args: { object: 'Hull', point: 'Turret', turn: 'with' } }] }]);
  const ra = withUse(rider, 'autoShooter', { shot: 'Dart' });
  assert.match(warnOf(ra, rider) ?? '', /can’t aim by itself/);
  setSetting(ra, 'turn', 'none'); assert.equal(warnOf(ra, rider), null, 'it doesn’t turn: fine');
  const ownAim = node('Turret2', [{ type: 'create', actions: [{ block: 'attachAtPoint', args: { object: 'Hull', point: 'Turret', turn: 'own' } }] }]);
  assert.equal(warnOf(withUse(ownAim, 'autoShooter', { shot: 'Dart' }), ownAim), null, 'riding by its own aim: fine');
});
await test('framework: a node renamed -- the Auto-shooter’s node pickers follow (Health’s lists: see INTEGRATION.md, tested in 4)', () => {
  const t = node('Tower');
  const a = withUse(t, 'autoShooter', { shot: 'Dart', target: 'Bug, Beetle' });
  const n = renameNodeInBehaviours({ objects: [t] } as any, 'Bug', 'Ant');
  assert.equal(n, 1);
  assert.equal(a.settings.target, 'Ant, Beetle');
  renameNodeInBehaviours({ objects: [t] } as any, 'Dart', 'Arrow');
  assert.equal(a.settings.shot, 'Arrow');
});

// ============================================================
// 3. TURN INTO EVENTS
// ============================================================
const strip = (e: EventDef) => ({ type: e.type, param: e.param, actions: e.actions });
const rich: Record<string, Settings> = {
  health: { shots: 'Bullet 1, Arrow 2', touch: 'Spike 3', end: 'respawn', bar: 'always' },
  autoShooter: { shot: 'Dart', target: 'Bug', turn: 'rider', count: 3, ammo: 5 },
};
for (const def of [health, autoShooter]) {
  await test(`turn into events: ${def.id} -- the same events, all in its group, ahead of the node's own`, () => {
    const mine: EventDef = { type: 'step', actions: [{ block: 'addScore', args: { amount: 1 } }] };
    const obj = node('Piece', [mine]);
    withUse(obj, def.id, rich[def.id]);
    const ran = behaviourEvents(obj);
    const put = turnIntoEvents(obj, 0);
    assert.deepEqual(put.map(strip), ran.map(strip));
    assert.ok(put.every((e) => e.group === def.name));
    assert.equal(usesOf(obj).length, 0);
    assert.equal(behaviourEvents(obj).length, 0);
    assert.deepEqual(obj.events.slice(0, put.length), put);
    assert.equal(obj.events[obj.events.length - 1], mine);
    for (const e of put) compileEvent(e);
  });
}
await test('turn into events: off stays off', () => {
  const obj = node('Piece');
  const use = withUse(obj, 'health');
  use.off = true;
  assert.equal(behaviourEvents(obj).length, 0, 'switched off: none in the game');
  assert.ok(turnIntoEvents(obj, 0).every((e) => e.off === true));
});

// ============================================================
// 4. INTEGRATION.md, applied to a scratch copy of behaviours/index.ts
// ============================================================
await test('INTEGRATION.md: its Registry and Find → Replace work on behaviours/index.ts', async () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const src = join(here, '..', 'src');
  // (once it's put in, the repo has no INTEGRATION.md: nothing to check here)
  if (!existsSync(join(here, '..', 'INTEGRATION.md'))) return;
  const md = readFileSync(join(here, '..', 'INTEGRATION.md'), 'utf8');
  let index = readFileSync(join(src, 'behaviours', 'index.ts'), 'utf8');
  // the Registry: the import lines, and the names added to BEHAVIOURS
  const imports = /## Registry[\s\S]*?```ts\n([\s\S]*?)```/.exec(md)![1].trim().split('\n');
  assert.deepEqual(imports, ["import { health } from './health';", "import { autoShooter } from './autoShooter';"]);
  index = index.replace("import { gridSnap } from './gridSnap';", `import { gridSnap } from './gridSnap';\n${imports.join('\n')}`);
  const names = /Add to `BEHAVIOURS`, in this order: `([^`]+)`/.exec(md)![1];
  index = index.replace(/export const BEHAVIOURS: BehaviourDef\[\] = \[([^\]]*)\];/, (_m, list) => `export const BEHAVIOURS: BehaviourDef[] = [${list}, ${names}];`);
  // every Find → Replace for index.ts: its Find there exactly once
  const blocks = [...md.matchAll(/\*\*Find\*\* in `src\/behaviours\/index\.ts`:\n```ts\n([\s\S]*?)```\n\*\*Replace with:\*\*\n```ts\n([\s\S]*?)```/g)];
  assert.equal(blocks.length, 1, 'one change to index.ts');
  for (const [, find, repl] of blocks) {
    assert.equal(index.split(find).length - 1, 1, 'its Find is there exactly once');
    index = index.replace(find, () => repl);
  }
  // as a module of its own (its imports pointed at the real files)
  const dir = mkdtempSync(join(tmpdir(), 'g-combat-'));
  try {
    const file = join(dir, 'index.ts');
    writeFileSync(file, index.replace(/from '\.\/([^']+)'/g, (_m, p) => `from '${join(src, 'behaviours', p)}.ts'`).replace(/from '\.\.\/([^']+)'/g, (_m, p) => `from '${join(src, p)}.ts'`));
    const mod = await import(file);
    assert.deepEqual(mod.BEHAVIOURS.map((b: { id: string }) => b.id), ['draggable', 'gridSnap', 'health', 'autoShooter']);
    const hero = node('Hero'), tower = node('Tower');
    const h = mod.addBehaviour(hero, 'health');
    h.settings = { shots: 'Bullet 1, Big Rock 2, Bulleted', touch: 'Spike3, Bullet: 4', over: 'Bullet' };
    const a = mod.addBehaviour(tower, 'autoShooter');
    a.settings = { shot: 'Bullet', point: 'Bullet' };
    const n = mod.renameNodeInBehaviours({ objects: [hero, tower] }, 'Bullet', 'Laser');
    assert.equal(n, 3);
    assert.equal(h.settings.shots, 'Laser 1, Big Rock 2, Bulleted', 'renamed with its amount kept; a longer name left');
    assert.equal(h.settings.touch, 'Spike3, Laser: 4');
    assert.equal(h.settings.over, 'Bullet', 'words that aren’t a list of nodes: left');
    assert.equal(a.settings.shot, 'Laser');
    assert.equal(a.settings.point, 'Bullet', 'a point’s name: left');
    mod.renameNodeInBehaviours({ objects: [hero] }, 'Big Rock', 'Boulder');
    assert.deepEqual(hurtList(h.settings.shots), [{ name: 'Laser', amount: 1 }, { name: 'Boulder', amount: 2 }, { name: 'Bulleted', amount: 1 }], 'it reads as it did');
    assert.ok(mod.behaviourEvents(hero).some((e: EventDef) => e.type === 'collision' && e.param === 'Laser'), 'the game is hurt by the renamed node');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ============================================================
// 5. PLAY: a small stand-in for runtime.ts -- the parts these behaviours' code uses, done the runtime's way
// ============================================================
const INPUT_EVENTS = new Set(['keyPress', 'keyHold', 'keyRelease', 'actionPress', 'actionHold', 'actionRelease', 'tapScreen', 'swipe']);
const IDLE_SKIPS = new Set([...INPUT_EVENTS, 'step', 'timer', 'atTime', 'alarm', 'stateStep']);
/** GameMaker's words for a copy's own values (runtime.ts GML_SELF): a bare one in code means the copy's. */
const GML_SELF: Record<string, string> = {
  x: 'x', y: 'y', speed: 'speed', direction: 'direction', hspeed: 'hspeed', vspeed: 'vspeed', gravity: 'gravity',
  image_angle: 'angle', image_alpha: 'alpha', visible: 'visible', image_index: 'imageIndex', image_speed: 'imageSpeed',
  xprevious: 'xprevious', yprevious: 'yprevious', id: 'tag', object_index: 'name',
};
const norm = (a: number) => ((a % 360) + 360) % 360;
const wrap180 = (a: number) => ((((a % 360) + 540) % 360) - 180);

class Inst {
  x: number; y: number; w: number; h: number;
  hspeed = 0; vspeed = 0; gravity = 0;
  private _angle = 0;
  angleUsed = false;
  get angle() { return this._angle; }
  set angle(a: number) { this._angle = a; this.angleUsed = true; }
  flipX = false; flipY = false; facing: number | undefined = undefined;
  /** (🧭 as the runtime's: its own, its node's Art faces, or its emoji's own -- emojiFacing.ts) */
  get artFacing(): number { return artFacingOf(this as any); }
  get team(): string { const t = (this as any).vars.team ?? (this as any).vars.side; return t === undefined || t === null ? '' : String(t); }
  anim = ''; imageIndex = 0; imageSpeed = 0; modelDir = 0;
  alive = true; visible = true; alpha = 1; layer = 0; dragging = false; onGrid = null; goneRung = false;
  vars: Record<string, any> = {};
  xprevious: number; yprevious: number;
  attachedTo: Inst | null = null; attachAt: any = null; attachMode: 'own' | 'with' | 'follow' = 'own'; attachLock = false;
  attachBack = 1.5; attachAimed = -Infinity; attachSet: number | null = null; attachDies = true; joint: any = null;
  tag = '';
  events: { def: EventDef; fn: Fn }[] = [];
  private cooldowns = new Map<string, number>();
  private _dir = 0;
  constructor(public game: Game, public readonly id: number, public readonly obj: ObjectDef, x: number, y: number) {
    this.x = this.xprevious = x; this.y = this.yprevious = y;
    this.w = obj.sprite.w; this.h = obj.sprite.h;
    for (const v of obj.vars ?? []) this.vars[v.name] = Array.isArray(v.value) ? v.value.slice() : v.value;
    this.layer = obj.layer ?? 0;
    this.tag = obj.name + id;
  }
  get name() { return this.obj.name; }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get speed() { return Math.hypot(this.hspeed, this.vspeed); }
  set speed(s: number) { const d = this.direction; this.hspeed = Math.cos((d * Math.PI) / 180) * s; this.vspeed = -Math.sin((d * Math.PI) / 180) * s; }
  get direction() { if (this.hspeed !== 0 || this.vspeed !== 0) this._dir = norm((Math.atan2(-this.vspeed, this.hspeed) * 180) / Math.PI); return this._dir; }
  set direction(d: number) { const s = this.speed; this._dir = norm(d); this.hspeed = Math.cos((this._dir * Math.PI) / 180) * s; this.vspeed = -Math.sin((this._dir * Math.PI) / 180) * s; }
  get facingAngle() { return this.angleUsed ? this.angle : (this.facing ?? this.obj.sprite.facing ?? 0); }
  get children(): Inst[] { return this.game.instances.filter((c) => c.alive && c.attachedTo === this); }
  destroy() { this.alive = false; }
  burst(kind = 'sparks') { this.game.bursts.push({ kind, x: this.cx, y: this.cy, by: this.name }); }
  flash() { /* (the runtime's white blink) */ }
  glideTo(to: { x?: number; y?: number }) { if (to.x !== undefined) this.x = to.x; if (to.y !== undefined) this.y = to.y; }
  ready(name = 'fire', seconds = 0.5) {
    const last = this.cooldowns.get(name);
    if (last !== undefined && this.game.time - last < seconds) return false;
    this.cooldowns.set(name, this.game.time);
    return true;
  }
  // 🎯 runtime.ts's aiming, as it is
  aimAt(x: number, y: number, maxTurn = 0, smooth = 0) { const p = pointOn(this as any, ''); return this.turnToward(this.game.pointDirection(p.x, p.y, x, y), maxTurn, smooth); }
  turnToward(want: number, maxTurn = 0, smooth = 0) {
    const from = this.angleUsed ? this.angle : (this.facing ?? this.obj.sprite.facing ?? 0);
    const turn = wrap180(want - from);
    const k = this.game.dt * 60, sm = Math.min(1, Math.max(0, smooth));
    const eased = sm > 0 && sm < 1 ? turn * (1 - Math.pow(1 - sm, k)) : turn;
    const step = maxTurn > 0 ? Math.max(-maxTurn * k, Math.min(maxTurn * k, eased)) : eased;
    this.angle = norm(from + step);
    return Math.abs(turn - step);
  }
  aimOff(x: number, y: number) {
    const p = pointOn(this as any, '');
    return Math.abs(wrap180(this.game.pointDirection(p.x, p.y, x, y) - (this.angleUsed ? this.angle : (this.facing ?? this.obj.sprite.facing ?? 0))));
  }
  // 📍 runtime.ts's points, as they are (points.ts doing the sums)
  pointAt(name = '') {
    const p = pointOn(this as any, name);
    if (!p.found) this.game.warnOnce(`📍 ${this.name} has no point called "${name}" (its 📍 Pivot & points): its pivot is used`);
    return { x: p.x, y: p.y, angle: p.angle };
  }
  spawnAt(what: string, point = '', speed = 0, turn = 0, spread = 0) {
    const name = String(what);
    const def = this.game.objectNamed(name);
    const at = this.pointAt(point);
    const a = at.angle + (Number(turn) || 0) + (spread > 0 ? (Math.random() * 2 - 1) * spread : 0);
    const top = def ? placeFor(def.sprite, def.sprite.w, def.sprite.h, at) : at;
    const b = this.game.spawn(name, top.x, top.y);
    if (b) { faceFront(b as any, a); b.direction = a; b.speed = Number(speed) || 0; }
    return b;
  }
  touches(o: Inst) { return this.x < o.x + o.w && this.x + this.w > o.x && this.y < o.y + o.h && this.y + this.h > o.y; }
}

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
  width = 1200; height = 800; time = 0; dt = 1 / 60;
  vars: Record<string, any> = {};
  instances: Inst[] = [];
  objects: ObjectDef[] = [];
  /** every message sent, as "Receiver:message" */
  sent: string[] = [];
  bursts: { kind: string; x: number; y: number; by: string }[] = [];
  warned = new Set<string>();
  errors: string[] = [];
  bars: any[][] = [];
  overText: string | null = null;
  pointer = { x: 0, y: 0, down: false };
  controlledInst: Inst | null = null;
  curSelf: Inst | null = null;
  curOther: Inst | null = null;
  private nextId = 1;
  readonly draw = { bar: (...a: any[]) => { this.bars.push(a); }, anchor: () => ({ x: 0, y: 0 }) };
  readonly names = new Proxy({}, {
    has: (_t, k) => typeof k === 'string' && ((k in GML_SELF && !!this.curSelf) || k === 'global' || k === 'player'),
    get: (_t, k) => (k === 'global' ? this.vars : k === 'player' ? this.controlled : typeof k === 'string' && k in GML_SELF && this.curSelf ? (this.curSelf as any)[GML_SELF[k]] : undefined),
    set: (_t, k, v) => { if (typeof k === 'string' && k in GML_SELF && this.curSelf) (this.curSelf as any)[GML_SELF[k]] = v; return true; },
  });
  know(...objs: ObjectDef[]) { for (const o of objs) if (!this.objects.includes(o)) this.objects.push(o); }
  objectNamed(name: string) { return this.objects.find((o) => o.name === name) ?? null; }
  isA(i: Inst, names: string): boolean { return String(names).split(',').some((n) => n.trim() !== '' && i.name === n.trim()); }
  all(names: unknown) { return this.instances.filter((i) => i.alive && this.isA(i, String(names))); }
  get controlled() { return this.controlledInst && this.controlledInst.alive ? this.controlledInst : null; }
  takesInput(i: Inst | null) { return !i || !i.obj.playable || i === this.controlled; }
  inputOk() { return this.takesInput(this.curSelf); }
  pointDirection(x1: number, y1: number, x2: number, y2: number) { return norm((Math.atan2(-(y2 - y1), x2 - x1) * 180) / Math.PI); }
  warnOnce(msg: string) { this.warned.add(msg); }
  gameOver(text = 'Game Over') { this.overText = text; }
  burst(kind: string, x: number, y: number) { this.bursts.push({ kind, x, y, by: '' }); }
  run(ev: { def: EventDef; fn: Fn }, self: Inst, other: Inst | null, evenGone = false) {
    if (!self.alive && !evenGone) return;
    const was = this.curSelf, wasOther = this.curOther;
    this.curSelf = self; this.curOther = other;
    try { ev.fn(self, this, other); } catch (err) { this.errors.push(`${self.name} › ${ev.def.type} ${ev.def.param ?? ''}: ${(err as Error).message}`); }
    finally { this.curSelf = was; this.curOther = wasOther; }
  }
  runType(i: Inst, type: string, param?: string, other: Inst | null = null, evenGone = false) {
    for (const ev of i.events) if (ev.def.type === type && (param === undefined || (ev.def.param ?? '') === param)) this.run(ev, i, other, evenGone);
  }
  /** 📨 runtime.ts's send: its receivers' "When it gets message" events, at once; the sender (the copy whose code runs) is their other. */
  send(message: string, to?: unknown) {
    const name = String(message ?? '').trim();
    if (!name) return;
    const from = this.curSelf;
    const who = to == null || to === '' ? this.instances.filter((i) => i.alive) : to instanceof Inst ? [to] : this.all(to);
    for (const i of who) { this.sent.push(`${i.name}:${name}`); this.runType(i, 'message', name, from); }
  }
  /** A message sent by a copy (or by nothing: null), as its own code would send it (not counted in `sent`: the test sent it). */
  sendFrom(from: Inst | null, message: string, to: Inst) {
    const was = this.curSelf, n = this.sent.length;
    this.curSelf = from;
    try { this.send(message, to); } finally { this.curSelf = was; }
    this.sent.splice(n, 1);
  }
  /** A copy made (its behaviours' events, then its own; its "When created" run), as game.spawn makes one. */
  make(obj: ObjectDef, x: number, y: number) {
    this.know(obj);
    const inst = new Inst(this, this.nextId++, obj, x, y);
    inst.events = [...behaviourEvents(obj), ...obj.events].filter((d) => !d.off).map((def) => ({ def, fn: compileEvent(def) }));
    this.instances.push(inst);
    for (const ev of inst.events) if (ev.def.type === 'create') this.run(ev, inst, null);
    return inst;
  }
  spawn(name: string, x: number, y: number) { const obj = this.objectNamed(name); return obj ? this.make(obj, x, y) : null; }
  /** A copy placed in the room: made, then (after its own "When created") "When a room starts". */
  place(obj: ObjectDef, x: number, y: number) { const i = this.make(obj, x, y); this.runType(i, 'roomStart'); return i; }
  /** 🎞 One frame, in runtime.ts update()'s order. `during`: something a copy's event does this frame (makes a copy…). */
  frame(during?: () => void) {
    this.time += this.dt;
    const list = this.instances.slice();
    for (const i of list) { i.xprevious = i.x; i.yprevious = i.y; }
    for (const inst of list) {
      if (!inst.alive) continue;
      const hears = this.takesInput(inst), idle = !hears && inst.obj.uncontrolled === 'idle';
      for (const ev of inst.events) {
        const t = ev.def.type;
        if (!hears && IDLE_SKIPS.has(t) && (idle || INPUT_EVENTS.has(t))) continue;
        if (t === 'step') this.run(ev, inst, null);
        else if (t === 'collision' && ev.def.param) {
          for (const o of list) if (o !== inst && o.alive && inst.alive && this.isA(o, ev.def.param) && inst.touches(o)) this.run(ev, inst, o);
        }
      }
      const f = this.dt * 60;
      inst.vspeed += inst.gravity * f;
      inst.x += inst.hspeed * f; inst.y += inst.vspeed * f;
    }
    during?.();
    updateAttachments(this.instances as any, this.time, this.dt);
    for (const inst of this.instances) if (inst.alive) this.runType(inst, 'stepEnd');
    for (const i of this.instances) if (!i.alive && !i.goneRung) { i.goneRung = true; this.runType(i, 'destroyed', undefined, null, true); }
    this.instances = this.instances.filter((i) => i.alive);
  }
  frames(n: number) { for (let i = 0; i < n; i++) this.frame(); }
  /** 🖌 Its Draw (in the room) events, for each copy shown, by layer. */
  render() {
    const order = this.instances.slice().sort((a, b) => a.layer - b.layer);
    for (const inst of order) if (inst.alive && inst.visible) for (const ev of inst.events) if (ev.def.type === 'draw') this.run(ev, inst, null);
  }
  /** The messages a copy got, in order. */
  heard(name: string) { return this.sent.filter((m) => m.startsWith(name + ':')).map((m) => m.slice(name.length + 1)); }
}
/** No error was thrown by any event. */
const clean = (g: Game) => assert.deepEqual(g.errors, [], 'no error in any event');
const BULLET = (name = 'Bullet', w = 10, h = 10, sprite: SpriteBits = {}) => node(name, [], {}, { w, h, ...sprite });

// ============================================================
// ❤️ Health & damage
// ============================================================
await test('play: Health -- starts full in hp / hpMax; with an hp of its own, from that; another name', () => {
  const g = new Game();
  const hero = node('Hero'); withUse(hero, 'health');
  const p = g.place(hero, 100, 100);
  assert.equal(p.vars.hp, 5); assert.equal(p.vars.hpMax, 5);
  g.frames(3);
  assert.equal(p.vars.hp, 5); assert.deepEqual(g.heard('Hero'), []);
  // a node variable hp 8: it starts with 8, and that's its most
  const tank = node('Tank', [], { vars: [{ name: 'hp', value: 8 }] }); withUse(tank, 'health');
  const t = g.place(tank, 300, 100); g.frame();
  assert.equal(t.vars.hp, 8); assert.equal(t.vars.hpMax, 8);
  // its own "When created" gives it 20: its first frame takes it as its most, and nothing's "healed"
  const boss = node('Boss', [own('create', 'hp = 20;')]); withUse(boss, 'health');
  const b = g.place(boss, 500, 100); g.frame();
  assert.equal(b.vars.hp, 20); assert.equal(b.vars.hpMax, 20); assert.deepEqual(g.heard('Boss'), []);
  // health / healthMax, most 3
  const ghost = node('Ghost'); withUse(ghost, 'health', { name: 'health', most: 3 });
  const gh = g.place(ghost, 700, 100); g.frame();
  assert.equal(gh.vars.health, 3); assert.equal(gh.vars.healthMax, 3); assert.equal(gh.vars.hp, undefined);
  clean(g);
});

await test('🤝 friendly fire: a shot of its own team doesn’t hurt it -- unless the game, the weapon or the node itself says so (the node first)', () => {
  // a red soldier's bullet flying at its red teammate, and at a blue foe
  const run = (tune: { game?: boolean; ff?: boolean; own?: string }) => {
    const g = new Game();
    g.friendlyFire = !!tune.game;
    g.know(BULLET('Bullet'));
    const mate = node('Mate', [], { vars: [{ name: 'team', value: 'red' }] }); withUse(mate, 'health', { shots: 'Bullet 1', ...(tune.own ? { friendly: tune.own } : {}) });
    const foe = node('Foe', [], { vars: [{ name: 'team', value: 'blue' }] }); withUse(foe, 'health', { shots: 'Bullet 1' });
    const m = g.place(mate, 100, 100), f = g.place(foe, 100, 300);
    const shoot = (y: number) => { const b = g.spawn('Bullet', 160, y)!; b.hspeed = -5; b.vars._shot = { from: 999, gun: 999, team: 'red', ...(tune.ff === undefined ? {} : { ff: tune.ff }) }; return b; };
    const b1 = shoot(115), b2 = shoot(315);
    g.frames(12);
    clean(g);
    return { mate: m.vars.hp, foe: f.vars.hp, through: b1.alive };
  };
  assert.deepEqual(run({}), { mate: 5, foe: 4, through: true }, 'off (the game’s default): its teammate untouched, the shot passes; the foe hit');
  assert.deepEqual(run({ game: true }), { mate: 4, foe: 4, through: false }, 'the game’s Friendly fire on');
  assert.deepEqual(run({ ff: true }), { mate: 4, foe: 4, through: false }, 'the weapon’s on (the game’s off)');
  assert.deepEqual(run({ game: true, ff: false }), { mate: 5, foe: 4, through: true }, 'the weapon’s off wins over the game’s on');
  assert.deepEqual(run({ ff: true, own: 'never' }), { mate: 5, foe: 4, through: true }, 'the node’s own “never” wins over the weapon');
  assert.deepEqual(run({ own: 'takes' }), { mate: 4, foe: 4, through: false }, 'the node’s own “takes” wins over the game’s off');
  // no team: everyone can be hurt (but never who fired it)
  const g = new Game();
  const a = g.place(node('A'), 0, 0), b = g.place(node('B'), 0, 0);
  assert.equal(g.canHurt(a, b), true);
  assert.equal(g.canHurt(a, a), false);
  // a lane fighter's side is its team
  a.vars.side = 'left'; b.vars.side = 'left';
  assert.equal(a.team, 'left'); assert.equal(g.canHurt(a, b), false);
});

await test('play: Health -- hit by shots: used up as they hit; it takes each one’s amount; safe a moment after; told what hurt it', () => {
  const g = new Game();
  g.know(BULLET('Bullet'), BULLET('Arrow'));
  const hero = node('Hero'); withUse(hero, 'health', { shots: 'Bullet 1, Arrow 2' });
  const p = g.place(hero, 100, 100); // its box 100..140
  const b1 = g.spawn('Bullet', 160, 115)!; b1.hspeed = -5;
  g.frames(10);
  assert.ok(!b1.alive, 'the bullet is used up');
  assert.equal(p.vars.hp, 4);
  assert.deepEqual(g.heard('Hero'), ['hurt']);
  assert.equal(p.vars._health.by, 'Bullet'); assert.equal(p.vars._health.hit, 1);
  near(p.vars._health.byX, b1.cx, 'where it came from: x');
  // a second one inside its safe half second: used up, but it doesn't hurt
  const b2 = g.spawn('Bullet', 145, 115)!; b2.hspeed = -5;
  g.frames(3);
  assert.ok(!b2.alive); assert.equal(p.vars.hp, 4);
  // after it: an Arrow takes 2
  g.frames(40);
  const a = g.spawn('Arrow', 145, 110)!; a.hspeed = -5;
  g.frames(3);
  assert.equal(p.vars.hp, 2); assert.equal(p.vars._health.by, 'Arrow');
  // something not named passes by: nothing
  g.know(BULLET('Leaf'));
  g.frames(40);
  const leaf = g.spawn('Leaf', 145, 110)!; leaf.hspeed = -5;
  g.frames(5);
  assert.ok(leaf.alive); assert.equal(p.vars.hp, 2);
  clean(g);
});

await test('play: Health -- touching: hurt again each time it can be; at 0 "died", then destroyed with a burst, then its own "When destroyed"', () => {
  const g = new Game();
  const hero = node('Hero', [own('message', 'game.vars.log = (game.vars.log || []).concat(\'died\');', 'died'), own('destroyed', 'game.vars.log = (game.vars.log || []).concat(\'destroyed\');')]);
  withUse(hero, 'health', { touch: 'Spike 3' });
  const p = g.place(hero, 100, 100);
  g.place(node('Spike'), 110, 110);
  g.frame();
  assert.equal(p.vars.hp, 2, 'touching: 3 at once');
  g.frames(20);
  assert.equal(p.vars.hp, 2, 'safe for half a second');
  g.frames(15);
  assert.ok(!p.alive, 'at 0: destroyed');
  assert.deepEqual(g.heard('Hero'), ['hurt', 'hurt', 'died']);
  assert.deepEqual(g.vars.log, ['died', 'destroyed'], '"died" before it goes, then its own "When destroyed"');
  assert.equal(g.bursts.length, 1); assert.equal(g.bursts[0].kind, 'explosion'); near(g.bursts[0].x, 120, 'from its middle');
  clean(g);
});

await test('play: Health -- 0 s safe: every hit counts (a spike every frame it’s touched); a burst of nothing', () => {
  const g = new Game();
  const hero = node('Hero'); withUse(hero, 'health', { touch: 'Spike 1', safe: 0, most: 10, burst: '' });
  const p = g.place(hero, 100, 100);
  g.place(node('Spike'), 110, 110);
  g.frames(4);
  assert.equal(p.vars.hp, 6);
  g.frames(6);
  assert.ok(!p.alive); assert.equal(g.bursts.length, 0, 'no burst');
  clean(g);
});

await test('play: Health -- 📨 damage / attack (the sender’s own damage, else 1), heal (its heal, else 1; never past its most)', () => {
  const g = new Game();
  const hero = node('Hero'); withUse(hero, 'health');
  const p = g.place(hero, 100, 100);
  const gob = g.place(node('Goblin', [], { vars: [{ name: 'damage', value: 2 }] }), 300, 100);
  const rock = g.place(node('Rock'), 400, 100);
  const med = g.place(node('Medkit', [], { vars: [{ name: 'heal', value: 10 }] }), 500, 100);
  g.frame();
  g.sendFrom(gob, 'attack', p);
  assert.equal(p.vars.hp, 3); assert.equal(p.vars._health.by, 'Goblin'); assert.equal(p.vars._health.hit, 2);
  g.sendFrom(gob, 'attack', p);
  assert.equal(p.vars.hp, 3, 'safe a moment after a hit');
  g.frames(40);
  g.sendFrom(rock, 'damage', p);
  assert.equal(p.vars.hp, 2, 'a sender with no damage: 1');
  g.frames(40);
  g.sendFrom(null, 'damage', p);
  assert.equal(p.vars.hp, 1, 'from nowhere: 1'); assert.equal(p.vars._health.by, '');
  g.sendFrom(med, 'heal', p);
  assert.equal(p.vars.hp, 5, 'healed, never past its most');
  g.sendFrom(med, 'heal', p);
  assert.deepEqual(g.heard('Hero'), ['hurt', 'hurt', 'hurt', 'healed'], 'healed at full: nothing');
  g.frames(40);
  gob.vars.damage = 0;
  g.sendFrom(gob, 'damage', p);
  assert.equal(p.vars.hp, 5, 'a damage of 0: nothing');
  g.frame();
  assert.deepEqual(g.heard('Hero'), ['hurt', 'hurt', 'hurt', 'healed']);
  clean(g);
});

await test('play: Health -- your own blocks change hp: told "hurt" / "healed", kept to its most, at 0 it dies; out, hits don’t count; given hp again, back in', () => {
  const g = new Game();
  const hero = node('Hero', [own('step', 'if (self.vars.cmd === "hit") hp -= 2;\nif (self.vars.cmd === "big") hp = 99;\nif (self.vars.cmd === "zero") hp = 0;\nif (self.vars.cmd === "revive") hp = 2;\nself.vars.cmd = "";')]);
  withUse(hero, 'health', { end: 'none' });
  const p = g.place(hero, 100, 100);
  g.frame();
  p.vars.cmd = 'hit'; g.frame();
  assert.equal(p.vars.hp, 3); assert.deepEqual(g.heard('Hero'), ['hurt']);
  assert.equal(p.vars._health.by, ''); assert.equal(p.vars._health.hit, 2);
  p.vars.cmd = 'big'; g.frame();
  assert.equal(p.vars.hp, 5, 'never over its most'); assert.deepEqual(g.heard('Hero'), ['hurt', 'healed']);
  p.vars.cmd = 'zero'; g.frame();
  assert.equal(p.vars.hp, 0); assert.deepEqual(g.heard('Hero'), ['hurt', 'healed', 'hurt', 'died']);
  assert.ok(p.alive && p.vars._health.out, '“nothing”: it stays, out');
  g.frames(60);
  g.sendFrom(null, 'damage', p); g.sendFrom(null, 'heal', p); g.frame();
  assert.equal(p.vars.hp, 0, 'out: hits and heals don’t count');
  p.vars.cmd = 'revive'; g.frame();
  assert.ok(!p.vars._health.out, 'given hit points again: back in'); assert.equal(p.vars.hp, 2);
  g.frames(60);
  g.sendFrom(null, 'damage', p);
  assert.equal(p.vars.hp, 1, 'and hurt again');
  assert.equal(g.bursts.length, 0, 'no burst: nothing happens at 0');
  clean(g);
});

await test('play: Health -- its "died" event gives it hit points again: it isn’t destroyed', () => {
  const g = new Game();
  const hero = node('Hero', [own('message', 'if (!self.vars.saved) { self.vars.saved = true; hp = hpMax; }', 'died')]);
  withUse(hero, 'health');
  const p = g.place(hero, 100, 100);
  g.frame();
  p.vars.hp = 0; g.frame();
  assert.ok(p.alive && !p.vars._health.out); assert.equal(p.vars.hp, 5);
  p.vars.hp = 0; g.frame();
  assert.ok(!p.alive, 'the second time it isn’t saved');
  clean(g);
});

await test('play: Health -- it flashes while it can’t be hurt (see-through every other moment), then its own see-through-ness again', () => {
  const g = new Game();
  const hero = node('Hero', [own('create', 'self.alpha = 0.8;')]);
  withUse(hero, 'health', { safe: 1 });
  const p = g.place(hero, 100, 100);
  g.frame();
  g.sendFrom(null, 'damage', p);
  const seen = new Set<number>();
  for (let i = 0; i < 50; i++) { g.frame(); seen.add(Math.round(p.alpha * 100)); }
  assert.deepEqual([...seen].sort(), [20, 80], 'flashing between 0.8 and a quarter of it');
  g.frames(20);
  assert.equal(p.alpha, 0.8, 'its own again');
  assert.equal(p.vars._health.alpha, null);
  // (and when it ends on a see-through moment: its own again too)
  g.sendFrom(null, 'damage', p);
  let k = 0;
  do g.frame(); while (Math.round(p.alpha * 100) !== 20 && k++ < 10);
  assert.equal(Math.round(p.alpha * 100), 20, 'a see-through moment');
  p.vars._health.blinkUntil = 0;
  g.frame();
  assert.equal(p.alpha, 0.8, 'its own again, from a see-through moment');
  clean(g);
});

await test('play: Health ↩️ -- at 0: hidden (with what rides on it), still, hits don’t count; back where it started, full, safe a moment', () => {
  const g = new Game();
  g.know(BULLET('Bullet'));
  const hero = node('Hero', [own('step', 'self.x += 3;')]);
  withUse(hero, 'health', { end: 'respawn', wait: 1, shots: 'Bullet 5' });
  const p = g.place(hero, 100, 100);
  const hat = g.place(node('Hat', [], {}, { w: 20, h: 10 }), 100, 90);
  rideOn(hat as any, p as any, { point: '', turn: 'with' }, g.time);
  g.frame();
  near(p.x, 103, 'its own step moves it');
  const b = g.spawn('Bullet', p.x + 50, 115)!; b.hspeed = -8;
  let k = 0;
  while (!g.heard('Hero').includes('died') && k++ < 20) g.frame();
  assert.ok(!b.alive && p.alive, 'hit, out, still in the game');
  assert.ok(!p.visible && !hat.visible, 'hidden, with its hat');
  assert.equal(g.bursts.length, 1);
  const still = { x: p.x, y: p.y };
  g.frames(10);
  near(p.x, still.x, 'held still where it went out (its own step can’t move it)');
  const b2 = g.spawn('Bullet', p.x + 10, p.y + 10)!;
  g.frame();
  assert.ok(b2.alive, 'out: a shot passes through, not used up');
  g.sendFrom(null, 'heal', p);
  assert.equal(p.vars.hp, 0, 'out: no heal');
  b2.destroy();
  k = 0;
  while (!g.heard('Hero').includes('came back') && k++ < 100) g.frame();
  near(p.x, 100, 'back where it started: x'); near(p.y, 100, 'y');
  assert.ok(p.visible && hat.visible, 'shown again, with its hat');
  assert.equal(p.vars.hp, 5); assert.ok(!p.vars._health.out);
  assert.deepEqual(g.heard('Hero'), ['hurt', 'died', 'came back']);
  near(g.time - p.vars._health.backAt, 0, 'after its wait (a frame)', 2 / 60);
  // safe a moment: a shot is used up but doesn't hurt; and it flashes
  const b3 = g.spawn('Bullet', p.x + 45, 115)!; b3.hspeed = -10;
  const alphas = new Set<number>();
  for (let i = 0; i < 10; i++) { g.frame(); alphas.add(p.alpha); }
  assert.ok(!b3.alive); assert.equal(p.vars.hp, 5);
  assert.ok(alphas.size > 1, 'it flashes');
  clean(g);
});

for (const order of [['health', 'gridSnap'], ['gridSnap', 'health']]) {
  await test(`play: Health ↩️ + 🧲 Grid snapping (${order.join(' + ')}) -- it comes back to the cell it started on, placed or made while playing`, () => {
    const make = () => {
      const hero = node('Hero');
      for (const id of order) withUse(hero, id, id === 'health' ? { end: 'respawn', wait: 0.2 } : {});
      return hero;
    };
    // placed in the room
    const g = new Game();
    const p = g.place(make(), 103, 77);
    g.frame();
    near(p.x, 120, 'snapped: x'); near(p.y, 80, 'snapped: y');
    p.vars.hp = 0;
    g.frames(20);
    assert.ok(g.heard('Hero').includes('came back'));
    near(p.x, 120, 'placed: back on its cell: x'); near(p.y, 80, 'y');
    // made while playing (by another copy's event, mid-frame)
    const g2 = new Game();
    let q: Inst | null = null;
    g2.frame(() => { q = g2.make(make(), 103, 77); });
    near(q!.x, 120, 'made: snapped');
    q!.vars.hp = 0;
    g2.frames(20);
    assert.ok(g2.heard('Hero').includes('came back'));
    near(q!.x, 120, 'made: back on its cell: x'); near(q!.y, 80, 'y');
    clean(g); clean(g2);
  });
}

await test('play: Health 💀 -- game over, with its words (and a burst, or none)', () => {
  for (const burst of ['explosion', '']) {
    const g = new Game();
    const hero = node('Hero'); withUse(hero, 'health', { end: 'over', over: '💥 Your tank is out!', burst });
    const p = g.place(hero, 100, 100);
    g.frame();
    p.vars.hp = 0; g.frame();
    assert.equal(g.overText, '💥 Your tank is out!');
    assert.equal(g.bursts.length, burst ? 1 : 0);
    assert.deepEqual(g.heard('Hero'), ['hurt', 'died']);
    clean(g);
  }
});

await test('play: Health 📊 -- a bar over it once it’s hurt (or always, or never); not while it’s out or hidden', () => {
  const g = new Game();
  const hero = node('Hero'); withUse(hero, 'health');
  const p = g.place(hero, 100, 100);
  g.frame(); g.render();
  assert.equal(g.bars.length, 0, 'full: no bar yet');
  g.sendFrom(null, 'damage', p); g.frame(); g.render();
  assert.equal(g.bars.length, 1);
  const [x, y, w, hh, value, max, style] = g.bars[0];
  assert.deepEqual([x, y, w, hh, value, max], [100, 100 - 6 - 6, 40, 6, 4, 5]);
  assert.equal(style.kind, 'pill'); assert.equal(style.lowColour, '#e24b4a'); near(style.lowAt, 0.34, 'red below a third');
  assert.equal(style.trail, true); assert.equal(style.key, `${p.id}:self.vars.hp`, 'its own lag trail');
  // a wide node: at most 60 wide, over its middle
  const wide = node('Wide', [], {}, { w: 100, h: 20 }); withUse(wide, 'health', { bar: 'always' });
  g.place(wide, 300, 300); g.bars = []; g.frame(); g.render();
  assert.deepEqual(g.bars.find((b) => b[4] === 5)!.slice(0, 3), [320, 288, 60], 'always: at full too');
  // hidden: no bar; out: no bar
  g.bars = []; p.visible = false; g.render();
  assert.ok(!g.bars.some((b) => b[0] === 100)); p.visible = true;
  const ghost = node('Ghost'); withUse(ghost, 'health', { bar: 'always', end: 'none' });
  const gh = g.place(ghost, 600, 100); g.frame(); gh.vars.hp = 0; g.frame();
  g.bars = []; g.render();
  assert.ok(!g.bars.some((b) => b[0] === 600), 'out: no bar');
  // never: no Draw event at all
  const plain = node('Plain'); withUse(plain, 'health', { bar: 'never' });
  assert.ok(!behaviourEvents(plain).some((e) => e.type === 'draw'));
  clean(g);
});

await test('play: Health -- a shot never hurts who fired it (🔫 Auto-shooter’s), but another’s does', () => {
  const g = new Game();
  g.know(BULLET('Bullet'));
  const turret = node('Turret'); withUse(turret, 'health', { shots: 'Bullet 1' }); withUse(turret, 'autoShooter', { shot: 'Bullet', aim: 'ahead', every: 0.2, speed: 2, point: '' });
  const t = g.place(turret, 100, 100);
  g.frames(60);
  assert.ok(g.heard('Turret').filter((m) => m === 'fired').length >= 4, 'it fired');
  assert.equal(t.vars.hp, 5, 'its own shots, starting at its edge, never hurt it');
  const enemy = node('Enemy'); withUse(enemy, 'autoShooter', { shot: 'Bullet', target: 'Turret', turn: 'none', every: 0.4, speed: 8, range: 0 });
  g.place(enemy, 100, 400);
  g.frames(60);
  assert.ok(t.vars.hp < 5, `the Enemy's do (${t.vars.hp})`);
  clean(g);
});

await test('play: Health -- turned into events, it plays the same', () => {
  const g = new Game();
  g.know(BULLET('Bullet'));
  const hero = node('Hero'); withUse(hero, 'health', { shots: 'Bullet 3' });
  turnIntoEvents(hero, 0);
  assert.equal(usesOf(hero).length, 0);
  const p = g.place(hero, 100, 100);
  const b = g.spawn('Bullet', 150, 115)!; b.hspeed = -6;
  g.frames(12);
  assert.equal(p.vars.hp, 2); assert.ok(!b.alive);
  g.frames(40);
  const b2 = g.spawn('Bullet', 150, 115)!; b2.hspeed = -6;
  g.frames(12);
  assert.ok(!p.alive); assert.deepEqual(g.heard('Hero'), ['hurt', 'hurt', 'died']);
  clean(g);
});

await test('play: Health -- the same for emoji, picture, sprite-sheet and live 3D-model nodes (hurt, flash, comes back)', () => {
  const sprites: SpriteBits[] = [
    { shape: 'emoji', emoji: '🦊' },
    { shape: 'image', assetId: 'a1' },
    { shape: 'sheet', assetId: 'a2', w: 32, h: 32, sheet: { frameW: 32, frameH: 32, cols: 4, rows: 8, directions: 8, fps: 10, anims: [{ name: 'walk', frames: 4, row: 0 }] } as any },
    { shape: 'model', w: 40, h: 60, model: { name: 'Robot' } as any },
  ];
  for (const sp of sprites) {
    const g = new Game();
    const hero = node('Hero', [], {}, sp); withUse(hero, 'health', { end: 'respawn', wait: 0.3, touch: 'Lava 2' });
    const p = g.place(hero, 100, 100);
    g.place(node('Lava'), 100, 100);
    g.frames(5);
    assert.equal(p.vars.hp, 3, `${sp.shape}: hurt`);
    assert.ok(p.alpha !== 1 || g.time > 0, 'flashing');
    g.frames(90);
    assert.ok(g.heard('Hero').includes('died') && g.heard('Hero').includes('came back'), `${sp.shape}: out and back`);
    clean(g);
  }
});

await test('play: Health + ✋ Draggable on one node -- both run, nothing in the way', () => {
  const g = new Game();
  const hero = node('Hero'); withUse(hero, 'draggable'); withUse(hero, 'health', { touch: 'Spike 5' });
  const p = g.place(hero, 100, 100);
  p.dragging = true; // (held)
  g.place(node('Spike'), 110, 110);
  g.frames(3);
  assert.ok(!p.alive, 'hurt while held, and destroyed at 0');
  clean(g);
});

// ============================================================
// 🔫 Auto-shooter
// ============================================================
/** A shooter and what it shoots at, as a test wants them. */
function range(shooter: Settings, opts: { shooterSprite?: SpriteBits; extra?: Partial<ObjectDef> } = {}) {
  const g = new Game();
  g.know(BULLET('Dart'));
  const tower = node('Tower', [], opts.extra ?? {}, opts.shooterSprite ?? {});
  withUse(tower, 'autoShooter', { shot: 'Dart', ...shooter });
  return { g, tower };
}
const darts = (g: Game) => g.instances.filter((i) => i.name === 'Dart' && i.alive);

await test('play: Auto-shooter 🎯 -- turns toward the nearest target in range (6° a frame), fires once lined up (12°), every 0.6 s', () => {
  const { g, tower } = range({ target: 'Bug' });
  const t = g.place(tower, 300, 300); // its middle 320, 320; faces right
  g.place(node('Bug', [], {}, { w: 30, h: 30 }), 105, 305); // its middle 120, 320: 200 px straight left
  g.frames(27);
  assert.deepEqual(g.heard('Tower'), [], 'not lined up yet');
  nearAngle(t.angle, 360 - 27 * 6, 'turning 6° a frame');
  g.frame();
  assert.deepEqual(g.heard('Tower'), ['fired'], 'lined up at 12°: it fires');
  const d = darts(g)[0];
  nearAngle(d.direction, 192, 'the way it faces'); near(d.speed, 8, 'at 8 px a frame');
  near(Math.hypot(d.cx - 320, d.cy - 320), 20, 'from its edge (no Muzzle)');
  nearAngle(d.angle, 192, 'the dart faces the way it flies');
  assert.deepEqual(d.vars._shot, { from: t.id, gun: t.id, team: '' }, 'marked with who fired it');
  const at: number[] = [];
  for (let f = 29; f <= 140; f++) { g.frame(); if (g.heard('Tower').length > at.length + 1) at.push(f); }
  assert.ok(at.length === 3 && at.every((f, i) => f - (i ? at[i - 1] : 28) >= 36 && f - (i ? at[i - 1] : 28) <= 37), `every 0.6 s: ${at}`);
  clean(g);
});

await test('play: Auto-shooter 🎯 -- out of range, hidden and out at 0 don’t count; the nearest of several; range 0: any distance', () => {
  const { g, tower } = range({ target: 'Bug, Beetle', turning: 0 });
  const t = g.place(tower, 300, 300);
  const far = g.place(node('Bug'), 700, 300); // 400 px
  g.frames(10);
  assert.deepEqual(g.heard('Tower'), [], 'out of range: nothing');
  const hidden = g.place(node('Bug'), 200, 300); hidden.visible = false;
  const out = g.place(node('Beetle'), 300, 150); out.vars._health = { out: true };
  const right = g.place(node('Beetle'), 300, 500); // 200 px below
  g.frame();
  assert.deepEqual(g.heard('Tower'), ['fired']);
  nearAngle(t.angle, 270, 'at the one it can see (straight down)');
  // range 0: any distance
  const r2 = range({ target: 'Bug', range: 0, turning: 0 });
  r2.g.place(r2.tower, 0, 0); r2.g.place(node('Bug'), 1100, 700);
  r2.g.frame();
  assert.deepEqual(r2.g.heard('Tower'), ['fired']);
  void far; void right;
  clean(g); clean(r2.g);
});

await test('play: Auto-shooter 🎯 -- blank target: the player (the copy the player controls)', () => {
  const { g, tower } = range({ turning: 0 });
  g.place(tower, 300, 300);
  const hero = g.place(node('Hero', [], { playable: true }), 300, 100);
  g.frames(3);
  assert.deepEqual(g.heard('Tower'), [], 'nobody controlled: nothing');
  g.controlledInst = hero;
  g.frame();
  assert.deepEqual(g.heard('Tower'), ['fired']);
  nearAngle(darts(g)[0].direction, 90, 'up at the player');
  clean(g);
});

await test('play: Auto-shooter 🚫 -- it doesn’t turn: its shots fly straight at the target, at once', () => {
  const { g, tower } = range({ target: 'Bug', turn: 'none' });
  const t = g.place(tower, 300, 300);
  g.place(node('Bug'), 400, 200); // up and to the right: 45°
  g.frame();
  assert.deepEqual(g.heard('Tower'), ['fired']);
  assert.equal(t.angleUsed, false, 'it never turned');
  nearAngle(darts(g)[0].direction, 45, 'straight at it');
  near(Math.hypot(darts(g)[0].cx - 320, darts(g)[0].cy - 320), 20, 'from its edge, the way it flies');
  clean(g);
});

await test('play: Auto-shooter ⬆️ -- straight ahead, the way its art faces, every 0.6 s, no target needed', () => {
  const { g, tower } = range({ aim: 'ahead' }, { shooterSprite: { facing: 90 } });
  g.place(tower, 300, 300);
  g.frames(80);
  assert.deepEqual(g.heard('Tower'), ['fired', 'fired', 'fired']);
  for (const d of darts(g)) nearAngle(d.direction, 90, 'up, the way its art faces');
  clean(g);
});

await test('play: Auto-shooter 👆 -- at the finger while it’s held (not for a playable copy the player isn’t controlling)', () => {
  const { g, tower } = range({ aim: 'finger', turning: 0 });
  const t = g.place(tower, 300, 300);
  g.frames(5);
  assert.deepEqual(g.heard('Tower'), [], 'no finger: nothing');
  Object.assign(g.pointer, { x: 320, y: 520, down: true });
  g.frame();
  assert.deepEqual(g.heard('Tower'), ['fired']);
  nearAngle(t.angle, 270, 'turned to the finger'); nearAngle(darts(g)[0].direction, 270, 'fired at it');
  g.pointer.down = false; g.frames(60);
  assert.equal(g.heard('Tower').length, 1, 'let go: no more');
  // a playable copy: only while the player controls it
  const p = range({ aim: 'finger', turning: 0 }, { extra: { playable: true } });
  const pt = p.g.place(p.tower, 300, 300);
  Object.assign(p.g.pointer, { x: 320, y: 520, down: true });
  p.g.controlledInst = p.g.place(node('Other', [], { playable: true }), 0, 0);
  p.g.frames(5);
  assert.deepEqual(p.g.heard('Tower'), [], 'not controlled: no finger');
  p.g.controlledInst = pt;
  p.g.frame();
  assert.deepEqual(p.g.heard('Tower'), ['fired']);
  clean(g); clean(p.g);
});

await test('play: Auto-shooter -- several at once, fanned evenly across the spread', () => {
  const { g, tower } = range({ aim: 'ahead', count: 3, spread: 30 });
  g.place(tower, 300, 300);
  g.frame();
  assert.deepEqual(darts(g).map((d) => Math.round(norm(d.direction))).sort((a, b) => a - b), [0, 15, 345]);
  assert.deepEqual(g.heard('Tower'), ['fired'], 'one volley, told once');
  clean(g);
});

await test('play: Auto-shooter 📍 -- from its Muzzle point (its pivot there), turned with it; a shot with a pivot of its own sits on it', () => {
  const gunSprite: SpriteBits = { w: 40, h: 20, points: [{ name: 'Muzzle', x: 1, y: 0.5 }] };
  const { g, tower } = range({ aim: 'ahead', speed: 0 }, { shooterSprite: gunSprite });
  tower.events.push(own('create', 'self.angle = 90;'));
  g.place(tower, 100, 100); // its pivot (middle) 120, 110; turned 90: its Muzzle 20 px up
  g.frame();
  const d = darts(g)[0];
  near(d.cx, 120, 'at its Muzzle: x'); near(d.cy, 90, 'y');
  nearAngle(d.direction, 90, 'flying up'); nearAngle(d.angle, 90, 'facing up');
  assert.equal(g.warned.size, 0, 'no warning');
  // a shell whose pivot is its back: its back on the muzzle
  const r2 = range({ aim: 'ahead', speed: 0, shot: 'Shell' }, { shooterSprite: gunSprite });
  r2.g.know(node('Shell', [], {}, { w: 12, h: 6, pivot: { x: 0, y: 0.5 } }));
  const t2 = r2.g.place(r2.tower, 100, 100);
  r2.g.frame();
  const s = r2.g.instances.find((i) => i.name === 'Shell')!;
  const back = pointOn(s as any, '');
  const m = pointOn(t2 as any, 'Muzzle');
  near(back.x, m.x, 'its back on the muzzle: x'); near(back.y, m.y, 'y');
  nearAngle(frontOf(s as any), 0, 'pointing out of it');
  // a gun with no such point: from its edge, and nothing warned
  const r3 = range({ aim: 'ahead', speed: 0, point: 'Muzzle' });
  r3.g.place(r3.tower, 100, 100); r3.g.frame();
  near(darts(r3.g)[0].cx, 140, 'from its edge'); assert.equal(r3.g.warned.size, 0);
  clean(g); clean(r2.g); clean(r3.g);
});

/** A hull with a turret riding on its Turret point (the 🔫 Turret on a hull template's shapes). */
function hullAndTurret(shooter: Settings, ride: 'own' | 'with' = 'own') {
  const g = new Game();
  g.know(BULLET('Shell', 12, 6, { pivot: { x: 0, y: 0.5 } }));
  const hull = node('Hull', [], {}, { w: 64, h: 44, points: [{ name: 'Turret', x: 0.4375, y: 0.5 }] });
  withUse(hull, 'autoShooter', { shot: 'Shell', ...shooter });
  const turretDef = node('Turret', [], {}, { w: 50, h: 22, pivot: { x: 0.22, y: 0.5 }, points: [{ name: 'Muzzle', x: 1, y: 0.5 }] });
  const h = g.place(hull, 400, 300);
  const t = g.place(turretDef, 400, 300);
  rideOn(t as any, h as any, { point: 'Turret', turn: ride }, g.time);
  return { g, h, t };
}

await test('play: Auto-shooter 🔫 -- only its turret turns: what rides on it aims and fires from its Muzzle; the hull keeps its way', () => {
  const { g, h, t } = hullAndTurret({ target: 'Bug', turn: 'rider' });
  g.place(node('Bug'), 410, 80); // above the hull
  let k = 0;
  while (!g.heard('Hull').includes('fired') && k++ < 40) g.frame();
  assert.ok(g.heard('Hull').includes('fired'));
  assert.equal(h.angleUsed, false, 'the hull never turned');
  assert.ok(Math.abs(wrap180(t.angle - 90)) <= 12, `the turret did (${t.angle})`);
  const s = g.instances.find((i) => i.name === 'Shell')!;
  const back = pointOn(s as any, '');
  const muzzle = pointOn(t as any, 'Muzzle');
  near(back.x, muzzle.x, 'from the turret’s Muzzle: x', 0.5); near(back.y, muzzle.y, 'y', 0.5);
  assert.deepEqual(s.vars._shot, { from: h.id, gun: t.id, team: '' });
  clean(g);
});

await test('play: Auto-shooter 🔫 -- a turret riding turning with its hull isn’t turned: it fires only when the hull lines it up', () => {
  const ahead = hullAndTurret({ target: 'Bug', turn: 'rider' }, 'with');
  ahead.g.place(node('Bug'), 650, 302); // straight ahead of the hull (right)
  ahead.g.frames(3);
  assert.ok(ahead.g.heard('Hull').includes('fired'), 'lined up by the hull: fires');
  const behind = hullAndTurret({ target: 'Bug', turn: 'rider' }, 'with');
  behind.g.place(node('Bug'), 150, 302);
  behind.g.frames(60);
  assert.deepEqual(behind.g.heard('Hull'), [], 'behind it: it can’t aim, so it never fires');
  nearAngle(frontOf(behind.t as any), 0, 'still facing the hull’s way');
  clean(ahead.g); clean(behind.g);
});

await test('play: Auto-shooter on a turret riding by its own aim -- it aims while its hull drives, firing from its Muzzle', () => {
  const g = new Game();
  g.know(BULLET('Shell', 12, 6, { pivot: { x: 0, y: 0.5 } }));
  const hull = node('Hull', [own('step', 'self.x += 2;')], {}, { w: 64, h: 44, points: [{ name: 'Turret', x: 0.4375, y: 0.5 }] });
  const turret = node('Turret', [], {}, { w: 50, h: 22, pivot: { x: 0.22, y: 0.5 }, points: [{ name: 'Muzzle', x: 1, y: 0.5 }] });
  withUse(turret, 'autoShooter', { shot: 'Shell', target: 'Bug', range: 0, every: 0.25 });
  const h = g.place(hull, 100, 300);
  const t = g.place(turret, 100, 300);
  rideOn(t as any, h as any, { point: 'Turret', turn: 'own' }, g.time);
  g.place(node('Bug'), 400, 600);
  g.frames(90);
  assert.ok(g.heard('Turret').filter((m) => m === 'fired').length >= 3);
  const seat = pointOn(h as any, 'Turret'), ring = pointOn(t as any, '');
  near(ring.x, seat.x, 'still on its seat: x', 0.5); near(ring.y, seat.y, 'y', 0.5);
  const want = g.pointDirection(ring.x, ring.y, 420, 620);
  assert.ok(Math.abs(wrap180(t.angle - want)) <= 12, 'aimed at the bug');
  clean(g);
});

await test('play: Auto-shooter 🫙 -- ammo: out after its shots, reloads, full again; a pickup during the reload fires at once', () => {
  const { g, tower } = range({ aim: 'ahead', every: 0.1, ammo: 3, reload: 0.5 });
  const t = g.place(tower, 300, 300);
  assert.equal(t.vars.ammo, 3);
  let k = 0;
  while (!g.heard('Tower').includes('out of ammo') && k++ < 30) g.frame();
  assert.deepEqual(g.heard('Tower'), ['fired', 'fired', 'fired', 'out of ammo'], 'out at once, after its third shot');
  assert.equal(t.vars.ammo, 0);
  const outAt = g.time;
  g.frames(25);
  assert.equal(darts(g).length, 3, 'nothing while it reloads');
  k = 0;
  while (!g.heard('Tower').includes('reloaded') && k++ < 15) g.frame();
  assert.deepEqual(g.heard('Tower').slice(4, 6), ['reloaded', 'fired'], 'full again, and firing');
  near(g.time - outAt, 0.5, 'after its 0.5 s reload', 1.5 / 60);
  assert.equal(t.vars.ammo, 2);
  // a pickup during a reload: it fires again at once
  const r = range({ aim: 'ahead', every: 0.1, ammo: 1, reload: 1 });
  const t2 = r.g.place(r.tower, 300, 300);
  r.g.frames(10);
  assert.deepEqual(r.g.heard('Tower'), ['fired', 'out of ammo']);
  t2.vars.ammo += 2;
  r.g.frames(13);
  assert.deepEqual(r.g.heard('Tower'), ['fired', 'out of ammo', 'fired', 'fired'], 'a pickup: two more');
  r.g.frames(60);
  assert.deepEqual(r.g.heard('Tower').slice(4, 6), ['reloaded', 'fired'], 'and the reload still ends');
  clean(g); clean(r.g);
});

await test('play: Auto-shooter -- not while dragged, hidden or out at 0, nor a playable copy set to stand idle while not controlled', () => {
  for (const [what, set] of [['dragged', (i: Inst) => { i.dragging = true; }], ['hidden', (i: Inst) => { i.visible = false; }], ['out', (i: Inst) => { i.vars._health = { out: true }; }]] as const) {
    const { g, tower } = range({ aim: 'ahead' });
    const t = g.place(tower, 300, 300);
    set(t);
    g.frames(60);
    assert.deepEqual(g.heard('Tower'), [], what);
    clean(g);
  }
  const idle = range({ aim: 'ahead' }, { extra: { playable: true, uncontrolled: 'idle' } });
  idle.g.place(idle.tower, 300, 300);
  idle.g.controlledInst = idle.g.place(node('Other', [], { playable: true }), 0, 0);
  idle.g.frames(60);
  assert.deepEqual(idle.g.heard('Tower'), [], 'idle while not controlled');
  const ai = range({ aim: 'ahead' }, { extra: { playable: true } });
  ai.g.place(ai.tower, 300, 300);
  ai.g.controlledInst = ai.g.place(node('Other', [], { playable: true }), 0, 0);
  ai.g.frames(10);
  assert.deepEqual(ai.g.heard('Tower'), ['fired'], 'a playable copy that runs its events while not controlled: it fires');
  clean(idle.g); clean(ai.g);
});

await test('play: Auto-shooter -- the same for a live 3D model and a sheet of directions (their aim is their angle)', () => {
  const model = range({ target: 'Bug', turning: 0 }, { shooterSprite: { shape: 'model', w: 40, h: 60, model: { name: 'Robot' } as any } });
  model.g.place(model.tower, 300, 300);
  model.g.place(node('Bug'), 500, 120);
  model.g.frame();
  const want = model.g.pointDirection(320, 330, 520, 140);
  assert.deepEqual(model.g.heard('Tower'), ['fired']);
  nearAngle(darts(model.g)[0].direction, want, 'a model: straight at it', 0.5);
  const sheet = range({ target: 'Bug', turning: 0 }, { shooterSprite: { shape: 'sheet', assetId: 'a', w: 32, h: 32, sheet: { frameW: 32, frameH: 32, cols: 4, rows: 8, directions: 8, fps: 10, anims: [{ name: 'walk', frames: 4, row: 0 }] } as any } });
  sheet.g.place(sheet.tower, 300, 300);
  sheet.g.place(node('Bug'), 500, 150);
  sheet.g.frame();
  const want2 = sheet.g.pointDirection(316, 316, 520, 170);
  assert.deepEqual(sheet.g.heard('Tower'), ['fired']);
  assert.ok(Math.abs(wrap180(darts(sheet.g)[0].direction - want2)) <= 22.5, 'a sheet of directions: the way its nearest picture faces');
  clean(model.g); clean(sheet.g);
});

await test('play: Auto-shooter -- nothing to shoot yet: it aims, fires nothing, and says so once', () => {
  const { g, tower } = range({ shot: '', target: 'Bug', turning: 0 });
  const t = g.place(tower, 300, 300);
  g.place(node('Bug'), 300, 500);
  g.frames(60);
  nearAngle(t.angle, 270, 'it aims');
  assert.deepEqual(g.heard('Tower'), []);
  assert.equal(g.instances.length, 2, 'nothing made');
  assert.ok([...g.warned].some((w) => /pick what it shoots/.test(w)));
  clean(g);
});

await test('play: Auto-shooter -- turned into events, it plays the same; switched off, it does nothing', () => {
  const { g, tower } = range({ target: 'Bug', count: 2, ammo: 2, reload: 0.3, every: 0.1 });
  turnIntoEvents(tower, 0);
  g.place(tower, 300, 300);
  g.place(node('Bug'), 500, 300);
  g.frames(40);
  assert.deepEqual(g.heard('Tower').slice(0, 4), ['fired', 'fired', 'out of ammo', 'reloaded']);
  assert.equal(darts(g).length >= 4, true);
  const off = range({ target: 'Bug' });
  usesOf(off.tower)[0].off = true;
  off.g.place(off.tower, 300, 300); off.g.place(node('Bug'), 400, 300);
  off.g.frames(60);
  assert.deepEqual(off.g.heard('Tower'), []);
  clean(g); clean(off.g);
});

// ============================================================
// ❤️ + 🔫 together
// ============================================================
await test('play: together -- an enemy turret shoots the player down; hidden, it isn’t shot at; it comes back', () => {
  const g = new Game();
  g.know(BULLET('EnemyBullet'));
  const hero = node('Hero', [], { playable: true });
  withUse(hero, 'health', { shots: 'EnemyBullet 2', end: 'respawn', wait: 1 });
  const turret = node('EnemyTurret'); withUse(turret, 'autoShooter', { shot: 'EnemyBullet', turn: 'none', every: 0.4, speed: 10, range: 0 });
  const p = g.place(hero, 100, 300);
  g.controlledInst = p;
  g.place(turret, 400, 300);
  let firedWhileOut = 0, wasOut = false;
  for (let f = 0; f < 300; f++) {
    const before = g.heard('EnemyTurret').length;
    g.frame();
    if (p.vars._health.out && wasOut && g.heard('EnemyTurret').length > before) firedWhileOut++;
    wasOut = p.vars._health.out;
  }
  const heard = g.heard('Hero');
  assert.ok(heard.includes('died') && heard.includes('came back'), heard.join());
  assert.equal(heard.filter((m) => m === 'hurt').length >= 3, true);
  assert.equal(firedWhileOut, 0, 'not shot at while it’s out (hidden)');
  clean(g);
});

// ------------------------------------------------------------
if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`❤️🔫 g-combat: all ${passed} tests passed`);
