// scripts/test-mechanics.mts
// ------------------------------------------------------------
// 🧩 Tests for mechanics (src/mechanics), without a browser:
//   npx tsx scripts/test-mechanics.mts
//
//  1. A DEFINITION CHECKED: good ones pass; every kind of mistake is said; a value used nowhere is only a ⚠️ warning;
//     a text's "{score}" and code's braces aren't mistakes; broken input never throws.
//  2. WHAT IT MAKES: filled with the defaults and with values; a number stays a number; an event's setting is words.
//  3. PUT ON, COPIED: its events land at the front (after those turned from behaviours), in its group, tagged; the
//     definition kept once; its variables, 🌐 game variables and behaviours made where they aren't there.
//  4. PUT ON, LINKED: nothing in the node's events; the game makes them (mechanicEvents) -- the same events a copy
//     puts in the node.
//  5. REPEAT-SAFE: twice is once; again with new values is mechanic.set, never a second use.
//  6. SET: copied events made again in the same places; an event the maker changed (or took away) made again, said
//     so, big; a value back at its default dropped; a variable named by a value made / taken away; a variable's
//     starting value follows unless the maker changed it.
//  7. REMOVE: its events, behaviours, variables and game variables go (not ones that were there before); settings it
//     changed are put back; kept: copied events untagged, linked ones turned into events; what another use needs is
//     handed to it.
//  8. UPDATE: to the newest kept, or a version; values kept where the version has them; copied events made again;
//     a version not kept refused.
//  9. REFUSED: each with the project left exactly as it was.
// 10. ALL OR NOTHING in a longer list with other changes; the same ids on checkOps and applyOps.
// 11. THE GAME'S EVENTS (mechanicEvents): overrides, switched off, a definition missing, never throwing; every event
//     compiles the way runtime.ts compile() compiles it.
// 12. SAVE AS A MECHANIC: findParams on real-looking groups (a Coin's collision with the Player; an enemy's timer
//     that spawns a Bullet; a player's keys and messages), and mechanicFromEvents' round trip -- filled with its
//     defaults it makes the events it was made from, exactly; checkMechanic passes on it.
// 13. A USE IN WORDS, AND WHERE A GAME USES A MECHANIC.
// 14. PROPERTY: random definitions, games and values -- use then remove leaves the game as it was (JSON-equal), copied
//     and linked; use twice is use once; use, set, remove is as it was; what's made compiles.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import type { EventDef, ObjectDef, Project, Sprite, VarDef } from '../src/types.ts';
import { OP_KINDS, applyOps, checkOps, findNode, needsReview, type Op, type OpsResult } from '../src/ops/index.ts';
import {
  MECHANICS, checkMechanic, findParams, isWarning, mechanicErrors, mechanicEvents, mechanicFromEvents, mechanicMakes,
  renameNodeInMechanics, updateFor, useAsEvents, useWords, usesIn, type MechanicDef, type MechanicParam, type MechanicUse,
} from '../src/mechanics/index.ts';
import { EVENT_MAP, eventToCode } from '../src/blocks.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ') ?? err}`); }
}

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const json = (p: unknown) => JSON.stringify(p);
/** Ids made in order: id0, id1… (so a test knows them). */
const counter = () => { let n = 0; return () => `id${n++}`; };
function ok(r: OpsResult): asserts r is Extract<OpsResult, { ok: true }> {
  assert.ok(r.ok, r.ok ? '' : `refused at ${r.at}: ${r.problem}`);
}
const node = (p: Project, name: string) => findNode(p, { name })!;
const tagged = (o: ObjectDef, use: string) => o.events.filter((e) => e.from?.use === use);
const strip = (e: EventDef) => { const { from: _f, group: _g, ...rest } = e; return rest; };
const useOf = (r: OpsResult) => { ok(r); const m = r.made.find((x) => x.kind === 'mechanic'); assert.ok(m && m.kind === 'mechanic'); return m.use; };

/** The runtime's wrapper round an event's code (runtime.ts compile()). */
type Fn = (self: unknown, game: unknown, other: unknown) => void;
function compile(def: EventDef): Fn {
  const body = `const random = (a, b) => game.random(a, b);\nconst irandom = (a, b) => game.irandom(a, b);\nconst pick = (list) => game.pick(list);\nconst shuffle = (list) => game.shuffle(list);\nconst pickFrom = (table) => game.pickFrom(table);\nconst dt = game.dt;\nconst draw = game.draw;\nwith (game.names) with (game.vars) with (self.vars) {\n${eventToCode(def)}\n}`;
  return new Function('self', 'game', 'other', body) as Fn;
}
function compiles(evs: EventDef[], why: string) {
  for (const ev of evs) {
    assert.ok(EVENT_MAP[ev.type], `${why}: ${ev.type} is an event there is`);
    try { compile(ev); } catch (err) { throw new Error(`${why}: ${ev.type} doesn't compile: ${(err as Error).message}\n${eventToCode(ev)}`); }
  }
}

const emoji = (e: string, w = 40): Sprite => ({ shape: 'emoji', emoji: e, color: '#ffffff', w, h: w });
/** A small game: a Ship (an event, hp, a behaviour), a Rock, a Bullet, a Player (shield 9), a room, 🌐 level. */
function game(): Project {
  return {
    format: 'pocketforge', version: 1, name: 'mechanics test', assets: [],
    settings: { width: 800, height: 600, background: '#000000', showScore: true },
    objects: [
      { id: 'o-ship', name: 'Ship', sprite: emoji('🚀'), events: [{ type: 'step', actions: [{ block: 'moveBy', args: { dx: 1, dy: 0 } }] }], vars: [{ name: 'hp', value: 3 }], behaviours: [{ id: 'wander', settings: {} }] },
      { id: 'o-rock', name: 'Rock', sprite: { shape: 'circle', color: '#888888', w: 50, h: 50 }, events: [] },
      { id: 'o-bullet', name: 'Bullet', sprite: emoji('•', 10), events: [] },
      { id: 'o-player', name: 'Player', sprite: emoji('🙂'), events: [], vars: [{ name: 'shield', value: 9 }] },
    ],
    rooms: [{ id: 'r1', name: 'Room 1', scene: [{ id: 'c1', objectId: 'o-ship', name: 'Ship1', x: 100, y: 100 }] }],
    globals: [{ name: 'level', value: 1 }],
  } as Project;
}

// ------------------------------------------------------------
// Mechanics to try
// ------------------------------------------------------------
/** 💚 Heal over time, v1: a timer that adds to a variable (and plays a sound); the variable made; 🌐 healed. */
const HEAL: MechanicDef = {
  id: 'pf.heal', name: 'Heal over time', icon: '💚', version: 1, what: 'Gains health every few seconds.', source: 'pack:pf',
  summary: '{amount} every {seconds} s',
  params: [
    { key: 'amount', label: 'Amount', kind: 'number', default: 5, min: 0, max: 1000 },
    { key: 'seconds', label: 'Every (seconds)', kind: 'number', default: 2, min: 0.1, max: 60 },
    { key: 'stat', label: 'Variable', kind: 'var', default: 'hp' },
    { key: 'sound', label: 'Sound', kind: 'sound', default: '' },
  ],
  makes: {
    events: [
      { type: 'timer', param: '{seconds}', actions: [
        { block: 'addVar', args: { name: '{stat}', of: '', amount: '{amount}' } },
        { block: 'playSound', args: { sound: '{sound}', volume: 100, pitch: 1, loop: '' } },
      ] },
      { type: 'create', actions: [{ block: 'setVar', args: { name: '{stat}', of: '', value: 10 } }] },
    ],
    vars: [{ name: '{stat}', value: 10 }],
    globals: [{ name: 'healed', value: 0 }],
  },
};
/** 💚 Heal over time, v2: no sound; "every" now 3 s by default; at most {most}; a heal message; a regen flag. */
const HEAL2: MechanicDef = {
  ...clone(HEAL), version: 2,
  params: [
    { key: 'amount', label: 'Amount', kind: 'number', default: 5, min: 0, max: 1000 },
    { key: 'seconds', label: 'Every (seconds)', kind: 'number', default: 3, min: 0.1, max: 60 },
    { key: 'stat', label: 'Variable', kind: 'var', default: 'hp' },
    { key: 'most', label: 'At most', kind: 'number', default: 100 },
  ],
  makes: {
    events: [
      { type: 'timer', param: '{seconds}', actions: [
        { block: 'addVar', args: { name: '{stat}', of: '', amount: '{amount}' } },
        { block: 'clampVar', args: { name: '{stat}', min: 0, max: '{most}' } },
      ] },
      { type: 'create', actions: [{ block: 'setVar', args: { name: '{stat}', of: '', value: 10 } }] },
      { type: 'message', param: 'heal', actions: [{ block: 'addVar', args: { name: '{stat}', of: '', amount: '{amount}' } }] },
    ],
    vars: [{ name: '{stat}', value: 10 }, { name: 'regen', value: true }],
    globals: [{ name: 'healed', value: 0 }],
  },
};
/** 🛡 A shield: its variable starts at {start}, a touch of a Rock takes one off; it bobs (🎈 Bob & sway). */
const SHIELD: MechanicDef = {
  id: 'mine.shield', name: 'Shield', icon: '🛡', version: 1, what: 'A shield that bobs.', source: 'mine',
  params: [
    { key: 'start', label: 'Starts at', kind: 'number', default: 3 },
    { key: 'bob', label: 'Bobs by', kind: 'number', default: 8, min: 0, max: 200 },
    { key: 'name', label: 'Variable', kind: 'var', default: 'shield' },
  ],
  makes: {
    events: [{ type: 'collision', param: 'Rock', actions: [
      { block: 'addVar', args: { name: '{name}', of: '', amount: -1 } },
      { block: 'code', args: { code: 'if (self.vars.{name} <= 0) { self.visible = false; }\n' } },
    ] }],
    behaviours: [{ id: 'bobSway', settings: { bob: '{bob}' } }],
    vars: [{ name: '{name}', value: '{start}' }],
  },
};
/** 🔫 Shoot every few seconds: a node, seconds, a speed, a sound. */
const SHOOTER: MechanicDef = {
  id: 'pf.shooter', name: 'Shoot every few seconds', icon: '🔫', version: 1, what: 'Shoots where it faces, again and again.', source: 'pack:pf',
  params: [
    { key: 'bullet', label: 'Bullet', kind: 'node', default: 'Bullet' },
    { key: 'seconds', label: 'Every (seconds)', kind: 'number', default: 1.5, min: 0.1 },
    { key: 'speed', label: 'Speed', kind: 'number', default: 8 },
    { key: 'sound', label: 'Sound', kind: 'sound', default: 'zap' },
  ],
  makes: {
    events: [{ type: 'timer', param: '{seconds}', actions: [
      { block: 'shootForward', args: { object: '{bullet}', speed: '{speed}', spread: 0, ahead: 0 } },
      { block: 'playSound', args: { sound: '{sound}', volume: 80, pitch: 1, loop: '' } },
    ] }],
  },
};
/** 🎉 A custom Say it command (game logic): "cheer for 20 points". A text's {score} is the game's own. */
const CHEER: MechanicDef = {
  id: 'mine.cheer', name: 'Cheer', icon: '🎉', version: 1, what: 'Adds points and says a word.', source: 'mine',
  params: [
    { key: 'points', label: 'Points', kind: 'number', default: 10, role: 'number' },
    { key: 'word', label: 'Word', kind: 'text', default: 'Yay!' },
  ],
  makes: { events: [{ type: 'tapSelf', actions: [{ block: 'addScore', args: { amount: '{points}' } }, { block: 'message', args: { text: '{word} You have {score}', seconds: 1.5 } }] }] },
  command: { phrases: ['cheer [for] {points} [points]', '(celebrate|party) with {word}'] },
};
/** 🎨 An editor command: "paint Rock #00ff00". */
const PAINT: MechanicDef = {
  id: 'mine.paint', name: 'Paint', icon: '🎨', version: 1, what: 'Colours a node.', source: 'mine',
  params: [{ key: 'who', label: 'Node', kind: 'node', default: 'Rock' }, { key: 'colour', label: 'Colour', kind: 'color', default: '#ff0000' }],
  makes: {},
  command: { phrases: ['paint {who} {colour}'], editor: true, ops: [{ op: 'node.look', node: { name: '{who}' }, look: { color: '{colour}' } }] },
};
const use = (nodeName: string, mechanic: MechanicDef | string, params?: Record<string, string | number | boolean>, linked?: boolean): Op =>
  ({ op: 'mechanic.use', node: { name: nodeName }, mechanic, ...(params ? { params } : {}), ...(linked !== undefined ? { linked } : {}) });

// ------------------------------------------------------------
// 0. WIRED IN
// ------------------------------------------------------------
test('the operations layer has the four mechanic changes, and MECHANICS has every entry point', () => {
  for (const k of ['mechanic.use', 'mechanic.set', 'mechanic.remove', 'mechanic.update']) assert.ok((OP_KINDS as string[]).includes(k), k);
  for (const k of ['checkMechanic', 'mechanicMakes', 'findParams', 'mechanicFromEvents', 'mechanicEvents', 'usesIn', 'useWords'] as const) assert.equal(typeof MECHANICS[k], 'function', k);
});

// ------------------------------------------------------------
// 1. A DEFINITION CHECKED
// ------------------------------------------------------------
test('good definitions pass: no problems at all', () => {
  for (const d of [HEAL, HEAL2, SHIELD, SHOOTER, CHEER]) assert.deepEqual(checkMechanic(d), [], d.id);
  assert.deepEqual(checkMechanic(PAINT, { opKinds: OP_KINDS }), []);
});
const BAD: [string, (d: MechanicDef) => void, RegExp][] = [
  ['an id with no source', (d) => { d.id = 'heal'; }, /its id/],
  ['an id with a space', (d) => { d.id = 'pf.he al'; }, /its id/],
  ['an id in capitals before the dot', (d) => { d.id = 'PF.heal'; }, /its id/],
  ['version 0', (d) => { d.version = 0; }, /version is a whole number/],
  ['version 1.5', (d) => { d.version = 1.5; }, /version is a whole number/],
  ['no name', (d) => { d.name = '  '; }, /needs a name/],
  ['no source', (d) => { d.source = ''; }, /source/],
  ['two values with one key', (d) => { d.params.push({ ...d.params[0] }); }, /two values are called amount/],
  ['a key that starts with a digit', (d) => { d.params[0].key = '2x'; }, /can’t be a value’s key/],
  ['a kind there isn’t', (d) => { (d.params[0] as { kind: string }).kind = 'colour'; }, /isn’t a kind there is/],
  ['a number’s default that isn’t one', (d) => { d.params[0].default = 'lots'; }, /default: Amount is a number/],
  ['a default under its smallest', (d) => { d.params[0].default = -3; }, /0 or more/],
  ['a choice with no options', (d) => { d.params.push({ key: 'how', label: 'How', kind: 'choice', default: 'a' }); }, /choice with no options/],
  ['a choice’s default not one of them', (d) => { d.params.push({ key: 'how', label: 'How', kind: 'choice', default: 'c', options: [['a', 'A'], ['b', 'B']] }); }, /one of: a, b/],
  ['a role there isn’t', (d) => { (d.params[0] as { role: string }).role = 'colourful'; }, /role/],
  ['an event there isn’t', (d) => { d.makes.events![0].type = 'whenever'; }, /no event “whenever”/],
  ['an event’s kind as a value', (d) => { d.makes.events![0].type = '{stat}'; }, /no event/],
  ['a block there isn’t', (d) => { d.makes.events![0].actions[0].block = 'fly'; }, /no block “fly”/],
  ['a box a block hasn’t', (d) => { d.makes.events![0].actions[0].args.gee = 1; }, /has no box “gee”/],
  ['a behaviour there isn’t', (d) => { d.makes.behaviours = [{ id: 'teleport', settings: {} }]; }, /no behaviour “teleport”/],
  ['a setting a behaviour hasn’t', (d) => { d.makes.behaviours = [{ id: 'bobSway', settings: { warp: 1 } }]; }, /has no setting “warp”/],
  ['a {value} that isn’t one, in an event’s setting', (d) => { d.makes.events![0].param = '{secs}'; }, /\{secs\}, which isn’t one of its values/],
  ['a {value} that isn’t one, a number box exactly', (d) => { d.makes.events![0].actions[0].args.amount = '{amout}'; }, /\{amout\}/],
  ['a {value} that isn’t one, in a sound box', (d) => { d.makes.events![0].actions[1].args.sound = '{noise}'; }, /\{noise\}/],
  ['a {value} that isn’t one, in a variable’s name', (d) => { d.makes.vars = [{ name: '{what}', value: 1 }]; }, /\{what\}/],
  ['a variable’s name that can’t be one, filled', (d) => { d.makes.vars = [{ name: 'my var', value: 1 }]; }, /can’t be a variable’s name/],
  ['a variable’s value that can’t be one', (d) => { d.makes.globals = [{ name: 'x', value: { a: 1 } as never }]; }, /starts at a number/],
  ['a command’s phrase that doesn’t read', (d) => { d.command = { phrases: ['heal {amount'] }; }, /a \{slot\} is/],
  ['a command’s slot that isn’t a value', (d) => { d.command = { phrases: ['heal {lots}'] }; }, /uses \{lots\}, which isn’t one of its values/],
  ['a command with no phrase', (d) => { d.command = { phrases: [] }; }, /needs a phrase/],
  ['a game-logic command that makes no events', (d) => { d.makes = {}; d.command = { phrases: ['heal {amount}'] }; }, /makes no events/],
  ['an editor command with no changes', (d) => { d.command = { phrases: ['heal {amount}'], editor: true, ops: [] }; }, /has none/],
  ['an editor command’s change that isn’t one', (d) => { d.command = { phrases: ['heal {amount}'], editor: true, ops: [{ op: 'node.fly' } as never] }; }, /no change “node.fly”/],
  ['an editor command’s {value} that isn’t one', (d) => { d.command = { phrases: ['heal {amount}'], editor: true, ops: [{ op: 'node.look', node: { name: '{who}' }, look: {} } as never] }; }, /\{who\}/],
  ['what it makes isn’t an object', (d) => { (d as { makes: unknown }).makes = 5; }, /what it makes/],
  ['events that aren’t a list', (d) => { (d.makes as { events: unknown }).events = 'many'; }, /events are a list/],
];
for (const [what, change, why] of BAD) {
  test(`checkMechanic says it: ${what}`, () => {
    const d = clone(HEAL);
    change(d);
    const problems = checkMechanic(d, { opKinds: OP_KINDS });
    const errors = problems.filter((x) => !isWarning(x));
    assert.ok(errors.some((x) => why.test(x)), `expected ${why} in:\n  ${problems.join('\n  ')}`);
    assert.deepEqual(mechanicErrors(d, { opKinds: OP_KINDS }), errors);
  });
}
test('a value used nowhere is only a ⚠️ warning', () => {
  const d = clone(SHOOTER);
  d.params.push({ key: 'spare', label: 'Spare', kind: 'number', default: 1 });
  const problems = checkMechanic(d);
  assert.equal(problems.length, 1);
  assert.ok(isWarning(problems[0]) && /spare is used nowhere/.test(problems[0]), problems[0]);
  assert.deepEqual(mechanicErrors(d), []);
});
test('the game’s own braces aren’t mistakes: a text’s {score}, code’s braces, a shape’s {piece}', () => {
  const d = clone(SHOOTER);
  d.makes.events!.push({ type: 'step', actions: [
    { block: 'setHud', args: { text: 'Wave {wave} · {score}' } },
    { block: 'code', args: { code: 'const o = {x: 1};\nif (o.x) {o.x = 2}\n' } },
    { block: 'drawShape', args: { shape: '{piece}', x: 'self.x', y: 'self.y', cell: 40, color: '#ffcc33' } },
  ] });
  assert.deepEqual(checkMechanic(d), []);
});
test('broken input never throws: it says what’s wrong', () => {
  for (const x of [null, undefined, 5, 'heal', [], {}, { id: 'pf.x', params: 'no', makes: [] }, { ...clone(HEAL), params: [null, 3] }]) {
    const problems = checkMechanic(x as never);
    assert.ok(Array.isArray(problems) && problems.length > 0, JSON.stringify(x));
  }
});

// ------------------------------------------------------------
// 2. WHAT IT MAKES
// ------------------------------------------------------------
test('mechanicMakes: its defaults, and values over them (a number stays a number; an event’s setting is words)', () => {
  const m = mechanicMakes(HEAL);
  assert.equal(m.events![0].param, '2');
  assert.deepEqual(m.events![0].actions[0], { block: 'addVar', args: { name: 'hp', of: '', amount: 5 } });
  assert.deepEqual(m.vars, [{ name: 'hp', value: 10 }]);
  const n = mechanicMakes(HEAL, { amount: 7, seconds: '1.5', stat: 'mana' });
  assert.equal(n.events![0].param, '1.5');
  assert.deepEqual(n.events![0].actions[0].args, { name: 'mana', of: '', amount: 7 });
  assert.deepEqual(n.vars, [{ name: 'mana', value: 10 }]);
});
test('mechanicMakes: a value it can’t take, or one it hasn’t, changes nothing (its default stays)', () => {
  assert.deepEqual(mechanicMakes(HEAL, { amount: 'lots', zzz: 1 }), mechanicMakes(HEAL));
});
test('mechanicMakes: new objects every time (what it gives can be changed; the definition can’t be)', () => {
  const before = json(HEAL);
  const m = mechanicMakes(HEAL);
  m.events![0].actions[0].args.amount = 99;
  m.vars![0].name = 'changed';
  assert.equal(json(HEAL), before);
  assert.notEqual(mechanicMakes(HEAL).events, mechanicMakes(HEAL).events);
});

// ------------------------------------------------------------
// 3. PUT ON, COPIED
// ------------------------------------------------------------
test('copied: its events land at the front (after behaviours’ turned events), in its group, tagged with the use', () => {
  const p = game();
  const ship = node(p, 'Ship');
  ship.events.unshift({ type: 'dragStart', group: 'Draggable', actions: [] }); // (turned from a behaviour before)
  const r = applyOps(p, [use('Ship', HEAL, { amount: 8 })], { newId: counter() });
  ok(r);
  assert.deepEqual(r.made, [{ kind: 'mechanic', node: 'o-ship', use: 'id0', isNew: true }]);
  assert.equal(r.lines[0].icon, '🧩');
  assert.equal(r.lines[0].size, 'big');
  assert.match(r.lines[0].text, /^Ship: new mechanic Heal over time \(copied\): 2 events, 🌐 healed · Amount 8$/);
  assert.deepEqual(ship.events.map((e) => e.type), ['dragStart', 'timer', 'create', 'step']);
  for (const e of ship.events.slice(1, 3)) { assert.deepEqual(e.from, { use: 'id0', mechanic: 'pf.heal' }); assert.equal(e.group, 'Heal over time'); }
  assert.equal(ship.events[1].param, '2');
  assert.deepEqual(ship.events[1].actions[0], { block: 'addVar', args: { name: 'hp', of: '', amount: 8 } });
  assert.deepEqual(ship.mechanics, [{ id: 'id0', mechanic: 'pf.heal', version: 1, linked: false, params: { amount: 8 }, made: { defs: [1], globals: ['healed'] } }]);
  assert.deepEqual(p.mechanics, [HEAL], 'the definition kept in the game');
  assert.notEqual(p.mechanics![0], HEAL, '(a copy of it)');
  assert.deepEqual(ship.vars, [{ name: 'hp', value: 3 }], 'a variable it has keeps its value');
  assert.deepEqual(p.globals, [{ name: 'level', value: 1 }, { name: 'healed', value: 0 }]);
  assert.equal(needsReview(r), true);
});
test('copied: a second mechanic’s events go after the first’s; the definition is kept once per version', () => {
  const p = game();
  ok(applyOps(p, [use('Ship', HEAL), use('Ship', SHOOTER), use('Rock', HEAL)], { newId: counter() }));
  const ship = node(p, 'Ship');
  assert.deepEqual(ship.events.map((e) => `${e.type}:${e.from?.mechanic ?? ''}`), ['timer:pf.heal', 'create:pf.heal', 'timer:pf.shooter', 'step:']);
  assert.deepEqual(p.mechanics!.map((d) => `${d.id}@${d.version}`), ['pf.heal@1', 'pf.shooter@1']);
  assert.deepEqual(node(p, 'Rock').mechanics![0].made, { vars: ['hp'], lists: ['vars'] }, 'Rock’s use didn’t keep the definition: Ship’s did');
});
test('copied: a group name the node uses already gets a number; behaviours are put on with their settings', () => {
  const p = game();
  const rock = node(p, 'Rock');
  rock.events.push({ type: 'tapSelf', group: 'Shield', actions: [] });
  ok(applyOps(p, [use('Rock', SHIELD, { bob: 12 })], { newId: counter() }));
  assert.equal(rock.events[0].group, 'Shield 2');
  assert.deepEqual(rock.behaviours, [{ id: 'bobSway', settings: { bob: 12 } }]);
  assert.deepEqual(rock.vars, [{ name: 'shield', value: 3 }]);
  assert.deepEqual(rock.mechanics![0].made, { defs: [1], behaviours: ['bobSway'], lists: ['vars'], vars: ['shield'] });
});
test('a definition given that the game keeps at that version (but changed): the game’s own is used, and said', () => {
  const p = game();
  p.mechanics = [clone(HEAL)];
  const changed = { ...clone(HEAL), what: 'Something else.', makes: { events: [] } };
  const r = applyOps(p, [use('Rock', changed)], { newId: counter() });
  ok(r);
  assert.match(r.lines[0].text, /this game’s own v1 of it/);
  assert.equal(node(p, 'Rock').events.length, 2, 'the game’s v1 made its two events');
  assert.equal(p.mechanics.length, 1);
  assert.equal(node(p, 'Rock').mechanics![0].made?.defs, undefined, 'it kept nothing');
});

// ------------------------------------------------------------
// 4. PUT ON, LINKED
// ------------------------------------------------------------
test('linked: nothing in the node’s events; its variables made; the game makes its events', () => {
  const p = game();
  const r = applyOps(p, [use('Rock', HEAL, { amount: 3, stat: 'shield' }, true)], { newId: counter() });
  ok(r);
  assert.match(r.lines[0].text, /^Rock: new mechanic Heal over time \(linked, v1\): variable shield, 🌐 healed · Amount 3, Variable shield$/);
  const rock = node(p, 'Rock');
  assert.deepEqual(rock.events, []);
  assert.deepEqual(rock.vars, [{ name: 'shield', value: 10 }]);
  assert.deepEqual(rock.mechanics, [{ id: 'id0', mechanic: 'pf.heal', version: 1, linked: true, params: { amount: 3, stat: 'shield' }, made: { defs: [1], lists: ['vars'], vars: ['shield'], globals: ['healed'] } }]);
  const evs = mechanicEvents(rock, p);
  assert.deepEqual(evs.map((e) => e.type), ['timer', 'create']);
  assert.deepEqual(evs[0].from, { use: 'id0', mechanic: 'pf.heal' });
  assert.equal(evs[0].group, 'Heal over time');
  assert.deepEqual(evs[0].actions[0].args, { name: 'shield', of: '', amount: 3 });
  compiles(evs, 'linked heal');
});
test('linked and copied make the same events', () => {
  const p = game();
  ok(applyOps(p, [
    { op: 'node.create', name: 'Twin' },
    use('Rock', SHOOTER, { speed: 12, sound: 'pew' }, true),
    use('Twin', SHOOTER, { speed: 12, sound: 'pew' }),
  ], { newId: counter() }));
  const linked = mechanicEvents(node(p, 'Rock'), p).map(strip);
  const copied = node(p, 'Twin').events.map(strip);
  assert.deepEqual(copied, linked);
  compiles(mechanicEvents(node(p, 'Rock'), p), 'shooter');
});

// ------------------------------------------------------------
// 5. REPEAT-SAFE
// ------------------------------------------------------------
for (const linked of [false, true]) {
  test(`${linked ? 'linked' : 'copied'}: put on twice is put on once; the second time is small`, () => {
    const ops = [use('Ship', HEAL, { amount: 8, sound: 'pop' }, linked), use('Rock', SHIELD, { start: 4 }, linked)];
    const once = game(); ok(applyOps(once, ops, { newId: counter() }));
    const twice = game(); ok(applyOps(twice, ops, { newId: counter() }));
    const again = applyOps(twice, ops, { newId: counter() });
    ok(again);
    assert.equal(json(twice), json(once));
    assert.ok(again.lines.every((l) => l.size === 'small'), again.lines.map((l) => l.text).join(' | '));
    assert.match(again.lines[0].text, /^Ship · Heal over time: as it is$/);
    assert.ok(again.made.every((m) => m.kind === 'mechanic' && !m.isNew));
    // by its id, the game keeping it: the same
    ok(applyOps(twice, [use('Ship', 'pf.heal', { amount: 8 })]));
    assert.equal(json(twice), json(once));
  });
}
test('put on again with new values: that use gets them (as mechanic.set) -- never a second use', () => {
  const p = game();
  ok(applyOps(p, [use('Ship', HEAL, { amount: 8 })], { newId: counter() }));
  const r = applyOps(p, [use('Ship', HEAL, { amount: 12 }, true)], { newId: counter() });
  ok(r);
  const ship = node(p, 'Ship');
  assert.equal(ship.mechanics!.length, 1);
  assert.deepEqual(ship.mechanics![0].params, { amount: 12 });
  assert.equal(ship.mechanics![0].linked, false, 'it stays copied');
  assert.match(r.lines[0].text, /Amount 12 \(was 8\).*it’s copied there already/);
  assert.equal(r.lines[0].size, 'small');
  assert.equal(tagged(ship, 'id0')[0].actions[0].args.amount, 12);
});
test('put on again with a newer version: values set at the version it’s on; the newer one kept, an update offered', () => {
  const p = game();
  const before = json(p);
  ok(applyOps(p, [use('Ship', HEAL, { amount: 8 })], { newId: counter() }));
  const r = applyOps(p, [use('Ship', HEAL2, { amount: 9, most: 50 })], { newId: counter() });
  ok(r);
  const u = node(p, 'Ship').mechanics![0];
  assert.equal(u.version, 1);
  assert.deepEqual(u.params, { amount: 9 });
  assert.deepEqual(p.mechanics!.map((d) => d.version), [1, 2]);
  assert.deepEqual(u.made?.defs, [1, 2]);
  assert.match(r.lines[0].text, /most: not in v1 \(left out\)/);
  assert.match(r.lines[0].text, /v2 kept in the game: an update is offered/);
  assert.equal(updateFor(p, u)?.version, 2);
  ok(applyOps(p, [{ op: 'mechanic.remove', node: { name: 'Ship' }, use: u.id }]));
  assert.equal(json(p), before, 'taken off: both versions it kept are let go');
});

test('put on again: a value the version it’s on can’t take is left out, and said; a changed copy of a kept version, said by its version', () => {
  const p = game();
  ok(applyOps(p, [use('Ship', HEAL, { amount: 8 })], { newId: counter() }));
  const wider = { ...clone(HEAL2), params: clone(HEAL2.params).map((q) => (q.key === 'amount' ? { ...q, max: 5000 } : q)) };
  const r = applyOps(p, [use('Ship', wider, { amount: 3000 })], { newId: counter() });
  ok(r);
  assert.match(r.lines[0].text, /amount: a value v1 can’t take \(left out\)/);
  assert.deepEqual(node(p, 'Ship').mechanics![0].params, { amount: 8 });
  const changed = { ...clone(wider), what: 'Changed again.' };
  const r2 = applyOps(p, [use('Ship', changed, { amount: 9 })], { newId: counter() });
  ok(r2);
  assert.match(r2.lines[0].text, /this game’s own v2 of it is used/);
});
test('update (copied) from a version the game doesn’t keep any more: done, and said that its changes can’t be told', () => {
  const p = game();
  ok(applyOps(p, [use('Ship', HEAL), use('Player', HEAL2)], { newId: counter() }));
  p.mechanics = p.mechanics!.filter((d) => d.version !== 1);
  const r = applyOps(p, [{ op: 'mechanic.update', node: { name: 'Ship' }, use: 'id0' }]);
  ok(r);
  assert.match(r.lines[0].text, /what it made before can’t be told from your changes/);
  assert.deepEqual(tagged(node(p, 'Ship'), 'id0').map((e) => e.type), ['timer', 'create', 'message']);
});

// ------------------------------------------------------------
// 6. SET
// ------------------------------------------------------------
test('set (copied): its events made again in the same places, wherever the maker put them', () => {
  const p = game();
  ok(applyOps(p, [use('Ship', HEAL, { amount: 8 })], { newId: counter() }));
  const ship = node(p, 'Ship');
  // the maker moves its "When created" to the end, and puts one of his own between
  const [cr] = ship.events.splice(1, 1);
  ship.events.push(cr);
  ship.events.splice(1, 0, { type: 'tapSelf', actions: [{ block: 'addScore', args: { amount: 1 } }] });
  const r = applyOps(p, [{ op: 'mechanic.set', node: { name: 'Ship' }, use: 'id0', params: { amount: 20 } }]);
  ok(r);
  assert.deepEqual(ship.events.map((e) => e.type), ['timer', 'tapSelf', 'step', 'create']);
  assert.equal(ship.events[0].actions[0].args.amount, 20);
  assert.equal(ship.events[3].from?.use, 'id0');
  assert.deepEqual(ship.events[1], { type: 'tapSelf', actions: [{ block: 'addScore', args: { amount: 1 } }] }, 'the maker’s own untouched');
  assert.equal(r.lines[0].size, 'small');
  assert.equal(r.lines[0].text, 'Ship · Heal over time: Amount 20 (was 8)');
  assert.deepEqual(r.made, [{ kind: 'mechanic', node: 'o-ship', use: 'id0', isNew: false }]);
});
test('set (copied): an event the maker changed is made again all the same -- and said, big', () => {
  const p = game();
  ok(applyOps(p, [use('Ship', HEAL, { amount: 8 })], { newId: counter() }));
  const ship = node(p, 'Ship');
  ship.events[0].actions[1].args.volume = 50; // the maker turned its sound down
  const r = applyOps(p, [{ op: 'mechanic.set', node: { name: 'Ship' }, use: 'id0', params: { amount: 21 } }]);
  ok(r);
  assert.equal(ship.events[0].actions[1].args.volume, 100);
  assert.equal(r.lines[0].size, 'big');
  assert.match(r.lines[0].text, /1 event you changed is made again/);
  assert.equal(needsReview(r), true);
  // one taken away: made again, after the last of its events
  ship.events.splice(1, 1);
  const r2 = applyOps(p, [{ op: 'mechanic.set', node: { name: 'Ship' }, use: 'id0', params: { amount: 22 } }]);
  ok(r2);
  assert.deepEqual(ship.events.map((e) => e.type), ['timer', 'create', 'step']);
  assert.match(r2.lines[0].text, /1 event you changed is made again/);
});
test('set: a value back at its default is dropped (inherited again); others keep theirs', () => {
  const p = game();
  ok(applyOps(p, [use('Ship', HEAL, { amount: 8, sound: 'pop' }, true)], { newId: counter() }));
  ok(applyOps(p, [{ op: 'mechanic.set', node: { name: 'Ship' }, use: 'id0', params: { amount: 5 } }]));
  assert.deepEqual(node(p, 'Ship').mechanics![0].params, { sound: 'pop' });
  ok(applyOps(p, [{ op: 'mechanic.set', node: { name: 'Ship' }, use: 'id0', params: { sound: '', amount: '6' } }]));
  assert.deepEqual(node(p, 'Ship').mechanics![0].params, { amount: 6 }, '"6" taken as the number');
});
test('set (linked): its values only; the game’s events follow', () => {
  const p = game();
  ok(applyOps(p, [use('Rock', SHOOTER, {}, true)], { newId: counter() }));
  const rock = node(p, 'Rock');
  const r = applyOps(p, [{ op: 'mechanic.set', node: { name: 'Rock' }, use: 'id0', params: { bullet: 'Player', seconds: 0.5 } }]);
  ok(r);
  assert.equal(r.lines[0].size, 'small');
  assert.deepEqual(rock.events, []);
  const evs = mechanicEvents(rock, p);
  assert.equal(evs[0].param, '0.5');
  assert.equal(evs[0].actions[0].args.object, 'Player');
});
test('set: a variable named by a value -- the new one made, the one it made taken away (big)', () => {
  const p = game();
  ok(applyOps(p, [use('Rock', HEAL, { stat: 'shield' }, true)], { newId: counter() }));
  const r = applyOps(p, [{ op: 'mechanic.set', node: { name: 'Rock' }, use: 'id0', params: { stat: 'armor' } }]);
  ok(r);
  assert.deepEqual(node(p, 'Rock').vars, [{ name: 'armor', value: 10 }]);
  assert.equal(r.lines[0].size, 'big');
  assert.match(r.lines[0].text, /new variable armor; variable shield taken away/);
  // to a variable the node had: that one keeps its value, the one it made goes, and its list with it
  ok(applyOps(p, [{ op: 'var.set', node: { name: 'Rock' }, name: 'spare', value: 1 }, { op: 'var.delete', node: { name: 'Rock' }, name: 'spare' }]));
  ok(applyOps(p, [{ op: 'mechanic.set', node: { name: 'Rock' }, use: 'id0', params: { stat: 'hp' } }]));
  assert.deepEqual(node(p, 'Rock').vars, [{ name: 'hp', value: 10 }]);
});
test('set: a variable’s starting value follows its value -- unless the maker changed it since', () => {
  const p = game();
  ok(applyOps(p, [use('Rock', SHIELD, { start: 5 })], { newId: counter() }));
  const rock = node(p, 'Rock');
  assert.equal(rock.vars![0].value, 5);
  const r = applyOps(p, [{ op: 'mechanic.set', node: { name: 'Rock' }, use: 'id0', params: { start: 7 } }]);
  ok(r);
  assert.equal(rock.vars![0].value, 7);
  assert.match(r.lines[0].text, /shield starts at 7/);
  assert.equal(r.lines[0].size, 'small');
  rock.vars![0].value = 99;
  ok(applyOps(p, [{ op: 'mechanic.set', node: { name: 'Rock' }, use: 'id0', params: { start: 8 } }]));
  assert.equal(rock.vars![0].value, 99);
});

// ------------------------------------------------------------
// 7. REMOVE
// ------------------------------------------------------------
for (const linked of [false, true]) {
  test(`remove (${linked ? 'linked' : 'copied'}): its events and what it made go; the game is as it was`, () => {
    const p = game();
    const before = json(p);
    ok(applyOps(p, [use('Ship', HEAL, { amount: 8, stat: 'mana' }, linked), use('Rock', SHIELD, {}, linked)], { newId: counter() }));
    const r = applyOps(p, [{ op: 'mechanic.remove', node: { name: 'Ship' }, use: 'id0' }, { op: 'mechanic.remove', node: { name: 'Rock' }, use: 'id1' }]);
    ok(r);
    assert.equal(json(p), before);
    assert.ok(r.lines.every((l) => l.size === 'big'));
    assert.equal(r.lines[0].text, linked
      ? 'Ship: mechanic Heal over time taken off: and variable mana, 🌐 healed'
      : 'Ship: mechanic Heal over time taken off: its 2 events with it; and variable mana, 🌐 healed');
    assert.match(r.lines[1].text, /behaviour 🎈 Bob & sway, variable shield/);
  });
}
test('remove (copied), kept: its events stay as the node’s own, untagged, and what it made stays', () => {
  const p = game();
  ok(applyOps(p, [use('Ship', HEAL, { stat: 'mana' })], { newId: counter() }));
  const r = applyOps(p, [{ op: 'mechanic.remove', node: { name: 'Ship' }, use: 'id0', keep: true }]);
  ok(r);
  const ship = node(p, 'Ship');
  assert.deepEqual(ship.events.map((e) => [e.type, e.group, e.from]), [['timer', 'Heal over time', undefined], ['create', 'Heal over time', undefined], ['step', undefined, undefined]]);
  assert.ok(ship.vars!.some((v) => v.name === 'mana'));
  assert.equal(ship.mechanics, undefined);
  assert.equal(p.mechanics, undefined, 'the definition it kept is let go (nothing uses it)');
  assert.match(r.lines[0].text, /its 2 events stay, as Ship’s own/);
});
test('remove (linked), kept: its events put in the node’s own, as ⇄ Turn into events does (switched off if it was)', () => {
  const p = game();
  ok(applyOps(p, [use('Ship', SHOOTER, { speed: 3 }, true)], { newId: counter() }));
  const ship = node(p, 'Ship');
  const made = mechanicEvents(ship, p).map(strip);
  assert.deepEqual(useAsEvents(ship, ship.mechanics![0], p).map(strip), made);
  ship.events.unshift({ type: 'dragStart', group: 'Draggable', actions: [] });
  ship.mechanics![0].off = true;
  assert.deepEqual(mechanicEvents(ship, p), [], 'switched off: the game makes none');
  const r = applyOps(p, [{ op: 'mechanic.remove', node: { name: 'Ship' }, use: 'id0', keep: true }]);
  ok(r);
  assert.match(r.lines[0].text, /its 1 event put in Ship’s own events/);
  assert.deepEqual(ship.events.map((e) => e.type), ['dragStart', 'timer', 'step']);
  assert.deepEqual(strip({ ...ship.events[1], off: undefined }), { ...made[0], off: undefined });
  assert.equal(ship.events[1].off, true);
  assert.equal(ship.events[1].group, 'Shoot every few seconds');
  assert.equal(ship.events[1].from, undefined);
  assert.equal(ship.mechanics, undefined);
});
test('remove: a behaviour the node had gets its settings back -- unless they were changed since', () => {
  for (const touched of [false, true]) {
    const p = game();
    const player = node(p, 'Player');
    player.behaviours = [{ id: 'bobSway', settings: { rock: 10 } }];
    const before = json(p);
    ok(applyOps(p, [use('Player', SHIELD, { bob: 20 })], { newId: counter() }));
    assert.deepEqual(player.behaviours, [{ id: 'bobSway', settings: { rock: 10, bob: 20 } }]);
    assert.deepEqual(player.vars, [{ name: 'shield', value: 9 }], 'its shield keeps its value');
    assert.deepEqual(player.mechanics![0].made, { defs: [1], settings: { bobSway: { rock: 10 } } });
    if (touched) player.behaviours[0].settings.side = 30;
    const r = applyOps(p, [{ op: 'mechanic.remove', node: { name: 'Player' }, use: 'id0' }]);
    ok(r);
    if (!touched) { assert.equal(json(p), before); assert.match(r.lines[0].text, /🎈 Bob & sway’s settings put back/); }
    else assert.deepEqual(player.behaviours, [{ id: 'bobSway', settings: { rock: 10, bob: 20, side: 30 } }]);
  }
});
test('remove: what another use still needs is handed to it, not taken away', () => {
  const A: MechanicDef = { id: 'mine.a', name: 'A', icon: '🅰', version: 1, what: 'a', source: 'mine', params: [], makes: { vars: [{ name: 'charge', value: 0 }], globals: [{ name: 'power', value: 1 }], behaviours: [{ id: 'pulse', settings: {} }] } };
  const B: MechanicDef = { ...clone(A), id: 'mine.b', name: 'B', icon: '🅱' };
  const p = game();
  const before = json(p);
  ok(applyOps(p, [use('Rock', A), use('Rock', B), use('Bullet', B)], { newId: counter() }));
  const rock = node(p, 'Rock');
  // (B found A's Pulse there: it keeps its settings, to put back -- the node had it before B)
  assert.deepEqual(rock.mechanics!.map((u) => u.made), [{ defs: [1], behaviours: ['pulse'], lists: ['vars'], vars: ['charge'], globals: ['power'] }, { defs: [1], settings: { pulse: {} } }]);
  assert.deepEqual(node(p, 'Bullet').mechanics![0].made, { behaviours: ['pulse'], lists: ['vars'], vars: ['charge'] }, 'the Bullet’s B: its own Pulse and charge; 🌐 power was there');
  ok(applyOps(p, [{ op: 'mechanic.remove', node: { name: 'Rock' }, use: 'id0' }]));
  assert.deepEqual(rock.vars, [{ name: 'charge', value: 0 }]);
  assert.deepEqual(rock.behaviours, [{ id: 'pulse', settings: {} }]);
  assert.ok(p.globals!.some((v) => v.name === 'power'));
  assert.deepEqual(rock.mechanics![0].made, { defs: [1], behaviours: ['pulse'], vars: ['charge'], globals: ['power'], lists: ['vars'] });
  ok(applyOps(p, [{ op: 'mechanic.remove', node: { name: 'Rock' }, use: 'id1' }]));
  assert.equal(rock.vars, undefined);
  assert.equal(rock.behaviours, undefined);
  assert.ok(p.globals!.some((v) => v.name === 'power'), 'the Bullet’s B still needs 🌐 power');
  ok(applyOps(p, [{ op: 'mechanic.remove', node: { name: 'Bullet' }, use: 'id2' }]));
  assert.equal(json(p), before);
});

// ------------------------------------------------------------
// 8. UPDATE
// ------------------------------------------------------------
test('update (linked): to the newest kept; values kept where it has them; a default changed reaches it', () => {
  const p = game();
  ok(applyOps(p, [use('Rock', HEAL, { amount: 3, sound: 'pop' }, true)], { newId: counter() }));
  ok(applyOps(p, [use('Player', HEAL2)], { newId: counter() })); // (another node's use brings v2 into the game)
  const rock = node(p, 'Rock');
  const u = rock.mechanics![0];
  assert.equal(updateFor(p, u)?.version, 2);
  const r = applyOps(p, [{ op: 'mechanic.update', node: { name: 'Rock' }, use: u.id }]);
  ok(r);
  assert.equal(u.version, 2);
  assert.deepEqual(u.params, { amount: 3 });
  assert.equal(r.lines[0].size, 'big');
  assert.match(r.lines[0].text, /^Rock · Heal over time: v1 → v2, Every 3 \(was 2\) — new variable regen; sound: not in v2 \(left out\)$/);
  assert.deepEqual(mechanicEvents(rock, p).map((e) => e.type), ['timer', 'create', 'message']);
  assert.equal(mechanicEvents(rock, p)[0].param, '3');
  assert.equal(updateFor(p, u), null);
  // back to v1: what only v2 made goes
  const back = applyOps(p, [{ op: 'mechanic.update', node: { name: 'Rock' }, use: u.id, version: 1 }]);
  ok(back);
  assert.equal(u.version, 1);
  assert.match(back.lines[0].text, /variable regen taken away/);
  assert.ok(!rock.vars!.some((v) => v.name === 'regen'));
  // on the version it's on already: small
  const same = applyOps(p, [{ op: 'mechanic.update', node: { name: 'Rock' }, use: u.id, version: 1 }]);
  ok(same);
  assert.equal(same.lines[0].size, 'small');
  assert.match(same.lines[0].text, /on v1 already/);
});
test('update (copied): its events made again with the new version, in their places', () => {
  const p = game();
  ok(applyOps(p, [use('Ship', HEAL, { amount: 8 }), use('Player', HEAL2)], { newId: counter() }));
  const ship = node(p, 'Ship');
  ship.events.splice(1, 0, { type: 'tapSelf', actions: [] }); // the maker's own, between its two
  const r = applyOps(p, [{ op: 'mechanic.update', node: { name: 'Ship' }, use: 'id0' }]);
  ok(r);
  assert.deepEqual(ship.events.map((e) => `${e.type}${e.from ? '*' : ''}`), ['timer*', 'tapSelf', 'create*', 'message*', 'step']);
  assert.deepEqual(ship.events[0].actions.map((a) => a.block), ['addVar', 'clampVar']);
  assert.match(r.lines[0].text, /v1 → v2/);
  assert.match(r.lines[0].text, /3 events made again/);
  assert.ok(!/you changed/.test(r.lines[0].text));
});

// ------------------------------------------------------------
// 9. REFUSED
// ------------------------------------------------------------
/** A game with Heal over time copied on the Ship (use id0) and Shoot every few seconds linked on the Rock (id1). */
function withUses(): Project {
  const p = game();
  ok(applyOps(p, [use('Ship', HEAL, { amount: 8 }), use('Rock', SHOOTER, {}, true)], { newId: counter() }));
  return p;
}
const brokenHeal = { ...clone(HEAL), id: 'pf.broken', makes: { events: [{ type: 'step', actions: [{ block: 'fly', args: {} }] }] } } as MechanicDef;
const REFUSED: [string, Op, RegExp, ((p: Project) => void)?][] = [
  ['an unknown node', use('Nope', HEAL), /no node “Nope”/],
  ['a mechanic the game doesn’t keep, by its id', use('Ship', 'pf.nothing'), /doesn’t keep the mechanic “pf.nothing”/],
  ['not a mechanic', use('Ship', 42 as never), /put on by its definition/],
  ['a definition that isn’t right', use('Ship', brokenHeal), /can’t be used: .*no block “fly”/],
  ['a value it hasn’t', use('Rock', HEAL, { speed: 1 }), /has no value “speed” \(it has: amount, seconds, stat, sound\)/],
  ['a number that isn’t one', use('Rock', HEAL, { amount: 'lots' }), /Amount is a number/],
  ['a number under its smallest', use('Rock', HEAL, { amount: -1 }), /Amount is 0 or more/],
  ['a variable’s name that can’t be one', use('Rock', HEAL, { stat: '2fast' }), /can’t be a variable’s name/],
  ['a choice that isn’t one', use('Rock', { ...clone(HEAL), id: 'pf.choice', params: [...clone(HEAL.params), { key: 'how', label: 'How', kind: 'choice', default: 'a', options: [['a', 'A'], ['b', 'B']] }] }, { how: 'c' }), /How is one of: a, b/],
  ['values that aren’t named', { op: 'mechanic.use', node: { name: 'Rock' }, mechanic: HEAL, params: [1, 2] as never }, /given by their names/],
  ['linked that isn’t true or false', { op: 'mechanic.use', node: { name: 'Rock' }, mechanic: HEAL, linked: 'yes' as never }, /Linked is true or false/],
  ['again, on a version the game doesn’t keep any more', use('Ship', HEAL2), /on version 1, which this game doesn’t keep/, (p) => { p.mechanics = p.mechanics!.filter((d) => d.id !== 'pf.heal'); }],
  ['set: a use the node hasn’t', { op: 'mechanic.set', node: { name: 'Ship' }, use: 'u9', params: { amount: 1 } }, /Ship has no mechanic “u9”/],
  ['set: a use of another node', { op: 'mechanic.set', node: { name: 'Ship' }, use: 'id1', params: { amount: 1 } }, /Ship has no mechanic “id1”/],
  ['set: no values', { op: 'mechanic.set', node: { name: 'Ship' }, use: 'id0' } as never, /Which values\?/],
  ['set: a value it hasn’t', { op: 'mechanic.set', node: { name: 'Ship' }, use: 'id0', params: { most: 1 } }, /has no value “most”/],
  ['set: a bad value', { op: 'mechanic.set', node: { name: 'Ship' }, use: 'id0', params: { seconds: 0 } }, /0.1 or more/],
  ['set: its definition not kept any more', { op: 'mechanic.set', node: { name: 'Ship' }, use: 'id0', params: { amount: 1 } }, /doesn’t keep pf.heal v1 any more/, (p) => { p.mechanics = p.mechanics!.filter((d) => d.id !== 'pf.heal'); }],
  ['remove: a use the node hasn’t', { op: 'mechanic.remove', node: { name: 'Rock' }, use: 'id0' }, /Rock has no mechanic “id0”/],
  ['remove: keep that isn’t true or false', { op: 'mechanic.remove', node: { name: 'Rock' }, use: 'id1', keep: 1 as never }, /Keep is true or false/],
  ['remove, kept: a linked use whose definition isn’t kept', { op: 'mechanic.remove', node: { name: 'Rock' }, use: 'id1', keep: true }, /can’t be turned into events/, (p) => { delete p.mechanics; }],
  ['update: a version the game doesn’t keep', { op: 'mechanic.update', node: { name: 'Ship' }, use: 'id0', version: 3 }, /doesn’t keep version 3 of Heal over time \(it keeps v1\)/],
  ['update: a version that isn’t one', { op: 'mechanic.update', node: { name: 'Ship' }, use: 'id0', version: 1.5 }, /whole number/],
  ['update: none kept at all', { op: 'mechanic.update', node: { name: 'Ship' }, use: 'id0' }, /doesn’t keep pf.heal any more/, (p) => { delete p.mechanics; }],
  ['update: an unknown node', { op: 'mechanic.update', node: { name: 'Nope' }, use: 'id0' }, /no node “Nope”/],
];
for (const [what, op, why, prepare] of REFUSED) {
  test(`refused: ${what}`, () => {
    const p = withUses();
    prepare?.(p);
    const before = json(p);
    const r = applyOps(p, [op]);
    assert.equal(r.ok, false, 'refused');
    if (!r.ok) { assert.match(r.problem, why); assert.equal(r.at, 0); }
    assert.equal(json(p), before, 'nothing changed');
    assert.equal(checkOps(p, [op]).ok, false);
  });
}

// ------------------------------------------------------------
// 10. ALL OR NOTHING
// ------------------------------------------------------------
test('in a list: a node made, a mechanic put on it, its values set by the id the list gave its use; checkOps says the same', () => {
  const ops: Op[] = [
    { op: 'node.ensure', name: 'Ball', look: { emoji: '⚽' } },
    use('Ball', HEAL, {}, true),
    { op: 'mechanic.set', node: { name: 'Ball' }, use: 'id1', params: { amount: 9 } },
    { op: 'var.set', node: { name: 'Ball' }, name: 'speed', value: 4 },
    use('Ship', SHOOTER),
  ];
  const q = game();
  const untouched = json(q);
  const tried = checkOps(q, ops, { newId: counter() });
  assert.equal(json(q), untouched, 'checkOps changes nothing');
  const p = game();
  const done = applyOps(p, ops, { newId: counter() });
  ok(tried); ok(done);
  assert.deepEqual(done.lines, tried.lines);
  assert.deepEqual(done.made, tried.made);
  assert.deepEqual(done.made.filter((m) => m.kind === 'mechanic'), [
    { kind: 'mechanic', node: 'id0', use: 'id1', isNew: true },
    { kind: 'mechanic', node: 'id0', use: 'id1', isNew: false },
    { kind: 'mechanic', node: 'o-ship', use: 'id2', isNew: true },
  ]);
  assert.deepEqual(node(p, 'Ball').mechanics![0].params, { amount: 9 });
  assert.equal(needsReview(done), true);
});
test('one change refused, late in a list: none of it happens', () => {
  const p = withUses();
  const before = json(p);
  const r = applyOps(p, [
    { op: 'node.ensure', name: 'Ball' },
    use('Ball', SHIELD, { start: 2 }),
    { op: 'mechanic.set', node: { name: 'Ship' }, use: 'id0', params: { amount: 30 } },
    { op: 'mechanic.remove', node: { name: 'Rock' }, use: 'id1', keep: true },
    { op: 'mechanic.update', node: { name: 'Ship' }, use: 'id0', version: 7 },
  ], { newId: counter() });
  assert.equal(r.ok, false);
  if (!r.ok) { assert.equal(r.at, 4); assert.equal(r.lines.length, 4); }
  assert.equal(json(p), before);
});

// ------------------------------------------------------------
// 11. THE GAME'S EVENTS
// ------------------------------------------------------------
test('mechanicEvents: linked uses in the order put on, each with its own values; copied ones make none here', () => {
  const p = game();
  ok(applyOps(p, [use('Rock', SHOOTER, { speed: 3 }, true), use('Rock', HEAL, { amount: 2 }, true), use('Rock', SHIELD)], { newId: counter() }));
  const rock = node(p, 'Rock');
  const evs = mechanicEvents(rock, p);
  assert.deepEqual(evs.map((e) => `${e.from?.mechanic}:${e.type}`), ['pf.shooter:timer', 'pf.heal:timer', 'pf.heal:create']);
  assert.equal(evs[0].actions[0].args.speed, 3);
  assert.equal(evs[1].actions[0].args.amount, 2);
  compiles(evs, 'rock');
  compiles(rock.events, 'rock’s own (Shield copied)');
});
test('mechanicEvents: switched off, a definition missing, junk -- none, and it never throws', () => {
  const p = game();
  ok(applyOps(p, [use('Rock', SHOOTER, {}, true), use('Rock', HEAL, {}, true)], { newId: counter() }));
  const rock = node(p, 'Rock');
  rock.mechanics![0].off = true;
  assert.deepEqual(mechanicEvents(rock, p).map((e) => e.from?.mechanic), ['pf.heal', 'pf.heal']);
  p.mechanics = p.mechanics!.filter((d) => d.id !== 'pf.heal');
  assert.deepEqual(mechanicEvents(rock, p), []);
  rock.mechanics![1].params = { amount: 'junk', nothing: 1 } as never;
  p.mechanics.push(clone(HEAL));
  assert.equal(mechanicEvents(rock, p)[0].actions[0].args.amount, 5, 'a value it can’t take: its default');
  for (const junk of [{ ...p, mechanics: 'junk' }, { ...p, mechanics: [null, 5, { id: 'pf.heal', version: 1, makes: 5 }] }]) {
    assert.doesNotThrow(() => mechanicEvents(rock, junk as never));
  }
  assert.deepEqual(mechanicEvents({ ...rock, mechanics: 'junk' } as never, p), []);
  assert.deepEqual(mechanicEvents({ ...rock, mechanics: [null, { id: 'x', mechanic: 'pf.heal', version: 1, linked: true, params: null }] } as never, p).length, 2);
});

// ------------------------------------------------------------
// 12. SAVE AS A MECHANIC
// ------------------------------------------------------------
/** A Coin: when it touches the Player it adds 10 to the score, plays pop and destroys itself. */
const COIN_EVENTS: EventDef[] = [{ type: 'collision', param: 'Player', actions: [
  { block: 'addScore', args: { amount: 10 } },
  { block: 'playSound', args: { sound: 'pop', volume: 100, pitch: 1, loop: '' } },
  { block: 'destroySelf', args: {} },
] }];
/** An enemy: every 1.5 s it makes a Bullet where it is. */
const ENEMY_EVENTS: EventDef[] = [{ type: 'timer', param: '1.5', actions: [{ block: 'spawn', args: { object: 'Bullet', x: 'self.x', y: 'self.y' } }] }];
/** A player: Space sets hp, says Ouch!, adds to the level, tells the Rock "hit"; "hit" takes 1 hp; every frame 10 points. */
const PLAYER_EVENTS: EventDef[] = [
  { type: 'keyPress', param: 'Space', actions: [
    { block: 'setVar', args: { name: 'hp', of: '', value: 3 } },
    { block: 'message', args: { text: 'Ouch!', seconds: 1.5 } },
    { block: 'addGlobal', args: { name: 'level', amount: 1 } },
    { block: 'sendMessage', args: { message: 'hit', to: 'Rock' } },
  ], group: 'Controls' },
  { type: 'message', param: 'hit', actions: [{ block: 'addVar', args: { name: 'hp', of: '', amount: -1 } }, { block: 'setHud', args: { text: 'HP {hp}' } }] },
  { type: 'step', actions: [{ block: 'addScore', args: { amount: 10 } }, { block: 'moveBy', args: { dx: 10, dy: 0 } }, { block: 'code', args: { code: 'if (hp < 1) self.visible = false;\n' } }] },
];
/** A text holding the game's own {amount}, beside an Add 10 to score. */
const RESERVED_EVENTS: EventDef[] = [{ type: 'tapSelf', actions: [{ block: 'setHud', args: { text: 'Coins {amount}' } }, { block: 'addScore', args: { amount: 10 } }] }];

test('findParams: a Coin’s touch -- the node touched, the amount, the sound (the volume and pitch offered unticked)', () => {
  const p = game();
  const found = findParams(COIN_EVENTS, node(p, 'Player'), p);
  assert.deepEqual(found, [
    { key: 'target', label: 'Node touched', kind: 'node', default: 'Player', at: ['When touching Player · Node touched'], suggested: true },
    { key: 'amount', label: 'Amount', kind: 'number', default: 10, at: ['When touching Player · Add 10 to score · Amount'], suggested: true },
    { key: 'sound', label: 'Sound', kind: 'sound', default: 'pop', at: ['When touching Player · Play sound pop · Sound'], suggested: true },
    { key: 'volume', label: 'Volume', kind: 'number', default: 100, at: ['When touching Player · Play sound pop · Volume'], suggested: false },
    { key: 'pitch', label: 'Pitch', kind: 'number', default: 1, at: ['When touching Player · Play sound pop · Pitch'], suggested: false },
  ]);
});
test('findParams: an enemy’s timer -- its seconds (as written) and the node it makes; code isn’t offered', () => {
  const p = game();
  const found = findParams(ENEMY_EVENTS, node(p, 'Rock'), p);
  assert.deepEqual(found.map((f) => [f.key, f.kind, f.default, f.suggested]), [['seconds', 'number', '1.5', true], ['node', 'node', 'Bullet', true]]);
  assert.deepEqual(found[0].at, ['Every 1.5 seconds · Seconds']);
});
test('findParams: the same value in several places is one parameter; keys unique; a number by its kind of box', () => {
  const p = game();
  const found = findParams(PLAYER_EVENTS, node(p, 'Player'), p);
  const by = (k: string) => found.find((f) => f.key === k)!;
  assert.deepEqual([by('variable').kind, by('variable').default, by('variable').at.length, by('variable').suggested], ['var', 'hp', 2, true]);
  assert.deepEqual([by('variable2').kind, by('variable2').default], ['var', 'level']);
  assert.deepEqual([by('message').kind, by('message').default, by('message').at], ['text', 'hit', ['When key [Space] is pressed · 📨 Send message hit to Rock · Message', 'When it gets message “hit” · Message']]);
  assert.deepEqual([by('key').kind, by('key').default, by('key').suggested], ['key', 'Space', false]);
  assert.deepEqual([by('to').kind, by('to').default], ['node', 'Rock']);
  assert.deepEqual([by('text').default, by('text').suggested, by('text2').default], ['Ouch!', true, 'HP {hp}']);
  assert.deepEqual(found.filter((f) => f.kind === 'number').map((f) => [f.key, f.default, f.suggested]), [
    ['value', 3, false], ['seconds', 1.5, false], ['amount', 1, false], ['amount2', -1, false], ['amount3', 10, true], ['dx', 10, true], ['dy', 0, false],
  ]);
  assert.equal(new Set(found.map((f) => f.key)).size, found.length);
});
test('findParams: a key never one the events hold as the game’s own {name}', () => {
  const p = game();
  const found = findParams(RESERVED_EVENTS, node(p, 'Player'), p);
  assert.deepEqual(found.map((f) => f.key), ['text', 'amount2']);
});
for (const [name, evs] of [['coin', COIN_EVENTS], ['enemy', ENEMY_EVENTS], ['player', PLAYER_EVENTS], ['reserved', RESERVED_EVENTS]] as const) {
  test(`mechanicFromEvents (${name}): filled with its defaults it makes the very events; checkMechanic passes`, () => {
    const p = game();
    const player = node(p, 'Player');
    player.vars = [{ name: 'hp', value: 3 }, { name: 'shield', value: 9 }];
    const found = findParams(evs as EventDef[], player, p);
    for (const chosen of [found, found.filter((f) => f.suggested), []]) {
      const def = mechanicFromEvents(clone(evs) as EventDef[], player, p, { id: 'mine.k3x9a2', name: 'From events', icon: '🧪', what: 'Made from events.' }, chosen);
      assert.deepEqual(checkMechanic(def, { opKinds: OP_KINDS }), []);
      assert.deepEqual([def.id, def.version, def.source], ['mine.k3x9a2', 1, 'mine']);
      assert.deepEqual(def.params.map((q) => q.key), chosen.map((c) => c.key));
      assert.deepEqual(mechanicMakes(def).events, evs, 'its defaults give back the events exactly');
      for (const c of chosen) assert.ok(JSON.stringify(def.makes.events).includes(`"{${c.key}}"`), `${c.key} is in it`);
    }
  });
}
test('mechanicFromEvents: the variables the events use go with it (a variable chosen by the name given); keys renamed, defaults changed', () => {
  const p = game();
  const player = node(p, 'Player');
  player.vars = [{ name: 'hp', value: 3 }, { name: 'shield', value: 9 }];
  const found = findParams(PLAYER_EVENTS, player, p);
  const def = mechanicFromEvents(PLAYER_EVENTS, player, p, { id: 'Not An Id', name: 'Hurt', icon: '💥', what: 'x' }, found.filter((f) => f.key === 'variable' || f.key === 'to').map((f) => (f.key === 'to' ? { ...f, key: 'enemy', default: 'Bullet' } : f)));
  assert.equal(def.id, 'mine.not-an-id');
  assert.deepEqual(def.makes.vars, [{ name: '{variable}', value: 3 }], 'hp (the node’s own; shield isn’t used)');
  assert.deepEqual(def.makes.globals, [{ name: 'level', value: 1 }]);
  assert.deepEqual(def.params.map((q) => [q.key, q.default]), [['variable', 'hp'], ['enemy', 'Bullet']]);
  assert.equal(mechanicMakes(def).events![0].actions[3].args.to, 'Bullet');
  assert.deepEqual(mechanicMakes(def, { enemy: 'Rock' }).events, PLAYER_EVENTS);
  // put on another node, by the name given: its variable made, its events copied
  const r = applyOps(p, [use('Bullet', def, { variable: 'life', enemy: 'Ship' })], { newId: counter() });
  ok(r);
  const bullet = node(p, 'Bullet');
  assert.deepEqual(bullet.vars, [{ name: 'life', value: 3 }]);
  assert.equal(bullet.events[0].actions[0].args.name, 'life');
  assert.equal(bullet.events[0].actions[3].args.to, 'Ship');
  compiles(bullet.events, 'from events');
});
test('mechanicFromEvents: tagged events lose their tag; a chosen value matched by its value if its place moved', () => {
  const p = game();
  const evs = clone(COIN_EVENTS).map((e) => ({ ...e, from: { use: 'u1', mechanic: 'pf.coin' } }));
  const def = mechanicFromEvents(evs, node(p, 'Rock'), p, { id: 'mine.c', name: 'C', icon: '🪙', what: '' }, [{ key: 'pts', label: 'Points', kind: 'number', default: 10, at: ['somewhere else'], suggested: true }]);
  assert.equal(def.makes.events![0].from, undefined);
  assert.equal(def.makes.events![0].actions[0].args.amount, '{pts}');
});

// ------------------------------------------------------------
// 13. IN WORDS, AND WHERE
// ------------------------------------------------------------
test('useWords: its summary filled; its values when it has none; switched off; a definition not kept', () => {
  const u: MechanicUse = { id: 'u1', mechanic: 'pf.heal', version: 1, linked: true, params: { amount: 5 } };
  assert.deepEqual(useWords(u, HEAL), { icon: '🧩', text: '💚 Heal over time · 5 every 2 s (linked, v1)', size: 'small' });
  assert.equal(useWords({ ...u, linked: false, params: { speed: 12 } }, SHOOTER).text, '🔫 Shoot every few seconds · Bullet Bullet · Every 1.5 · Speed 12 · Sound zap (copied, v1)');
  assert.match(useWords({ ...u, off: true }, HEAL).text, /^⏸ /);
  assert.match(useWords(u, null).text, /pf.heal · this game doesn’t keep it any more \(linked, v1\)/);
});
test('usesIn: every use in the game, or of one mechanic, with the definition the game keeps for it', () => {
  const p = withUses();
  ok(applyOps(p, [use('Player', HEAL, {}, true)], { newId: () => 'u-player' }));
  assert.deepEqual(usesIn(p).map((x) => `${x.node.name}:${x.use.mechanic}:${x.def?.version}`), ['Ship:pf.heal:1', 'Rock:pf.shooter:1', 'Player:pf.heal:1']);
  assert.deepEqual(usesIn(p, 'pf.heal').map((x) => x.node.name), ['Ship', 'Player']);
  p.mechanics = [];
  assert.equal(usesIn(p, 'pf.heal')[0].def, null);
});

test('a node renamed: a use’s node values (its own, or the default it inherits) and the kept definitions follow', () => {
  const p = game();
  ok(applyOps(p, [use('Rock', SHOOTER, {}, true), use('Player', SHOOTER, { bullet: 'Bullet', speed: 2 }), use('Ship', mechanicFromEvents(ENEMY_EVENTS, node(p, 'Ship'), p, { id: 'mine.spawner', name: 'Spawner', icon: '⏱', what: '' }, []), {}, true)], { newId: counter() }));
  // (ops/core.ts renameReferences does it as the node is renamed: nothing's left for a second go)
  ok(applyOps(p, [{ op: 'node.rename', node: { name: 'Bullet' }, to: 'Laser' }]));
  assert.equal(renameNodeInMechanics(p, 'Bullet', 'Laser'), 0);
  assert.deepEqual(node(p, 'Rock').mechanics![0].params, { bullet: 'Laser' }, 'the default it inherited, set');
  assert.equal(mechanicEvents(node(p, 'Rock'), p)[0].actions[0].args.object, 'Laser');
  assert.equal(mechanicEvents(node(p, 'Ship'), p)[0].actions[0].args.object, 'Laser', 'a name written in a kept definition');
  // a copied use, set again: its renamed events aren't taken for the maker's changes
  const r = applyOps(p, [{ op: 'mechanic.set', node: { name: 'Player' }, use: 'id1', params: { speed: 3 } }]);
  ok(r);
  assert.equal(r.lines[0].size, 'small', r.lines[0].text);
  assert.equal(node(p, 'Player').events[0].actions[0].args.object, 'Laser');
  // and back to its default's name: inherited again
  ok(applyOps(p, [{ op: 'node.rename', node: { name: 'Laser' }, to: 'Bullet' }]));
  renameNodeInMechanics(p, 'Laser', 'Bullet');
  assert.deepEqual(node(p, 'Rock').mechanics![0].params, {});
});
test('a mechanic that makes no events: none said', () => {
  const p = game();
  const FLAG: MechanicDef = { id: 'mine.flag', name: 'Flag', icon: '🚩', version: 1, what: '', source: 'mine', params: [], makes: { vars: [{ name: 'flag', value: true }] } };
  const r = applyOps(p, [use('Rock', FLAG), use('Player', { ...clone(FLAG), version: 2 })], { newId: counter() });
  ok(r);
  assert.equal(r.lines[0].text, 'Rock: new mechanic Flag (copied): variable flag');
  const up = applyOps(p, [{ op: 'mechanic.update', node: { name: 'Rock' }, use: 'id0' }]);
  ok(up);
  assert.equal(up.lines[0].text, 'Rock · Flag: v1 → v2');
});

// ------------------------------------------------------------
// 14. PROPERTY: random definitions, games and values
// ------------------------------------------------------------
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
type R = () => number;
const pick = <T,>(r: R, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];

function randomGame(r: R): Project {
  const names = ['Ship', 'Rock', 'Coin', 'Bat'];
  const objects: ObjectDef[] = names.slice(0, 2 + Math.floor(r() * 3)).map((name, i) => {
    const o: ObjectDef = { id: `o${i}`, name, sprite: emoji('⭐'), events: [] };
    if (r() < 0.6) o.events.push({ type: 'step', actions: [{ block: 'moveBy', args: { dx: 1, dy: 0 } }] });
    if (r() < 0.3) o.events.unshift({ type: 'dragStart', group: 'Draggable', actions: [] });
    if (r() < 0.4) o.events.push({ type: 'tapSelf', group: 'Mine', actions: [{ block: 'addScore', args: { amount: 2 } }] });
    if (r() < 0.5) o.vars = [{ name: pick(r, ['hp', 'ammo', 'charge']), value: 4 }];
    if (r() < 0.4) o.behaviours = [{ id: 'bobSway', settings: r() < 0.5 ? { rock: 10 } : {} }];
    if (r() < 0.3) (o.behaviours ??= []).push({ id: 'wander', settings: {} });
    if (r() < 0.2) (o.behaviours ??= []).push({ id: 'draggable', settings: { axis: 'x' } });
    return o;
  });
  const p = {
    format: 'pocketforge', version: 1, name: 'random', assets: [],
    settings: { width: 800, height: 600, background: '#000000', showScore: true },
    objects, rooms: [{ id: 'r1', name: 'Room 1', scene: [] }],
  } as Project;
  if (r() < 0.6) p.globals = [{ name: pick(r, ['level', 'power']), value: 1 }];
  if (r() < 0.3) {
    p.mechanics = [clone(SHOOTER)];
    objects[0].mechanics = [{ id: 'u-old', mechanic: 'pf.shooter', version: 1, linked: true, params: {} }];
  }
  return p;
}
function randomDef(r: R, n: number): MechanicDef {
  const params: MechanicParam[] = [{ key: 'amount', label: 'Amount', kind: 'number', default: pick(r, [1, 5, 10]), min: 0, max: 100 }];
  const events: EventDef[] = [];
  const vars: VarDef[] = [], globals: VarDef[] = [];
  const behaviours: { id: string; settings: Record<string, string | number | boolean> }[] = [];
  const timer: EventDef = { type: 'timer', param: '1', actions: [{ block: 'addScore', args: { amount: '{amount}' } }] };
  if (r() < 0.7) {
    params.push({ key: 'stat', label: 'Variable', kind: 'var', default: pick(r, ['hp', 'charge', 'mana']) });
    timer.actions.push({ block: 'addVar', args: { name: '{stat}', of: '', amount: '{amount}' } });
    if (r() < 0.8) vars.push({ name: '{stat}', value: pick(r, [0, 10, '{amount}']) });
  }
  if (r() < 0.6) {
    params.push({ key: 'sound', label: 'Sound', kind: 'sound', default: pick(r, ['', 'pop']) });
    timer.actions.push({ block: 'playSound', args: { sound: '{sound}', volume: 100, pitch: 1, loop: '' } });
  }
  if (r() < 0.5) { params.push({ key: 'seconds', label: 'Seconds', kind: 'number', default: pick(r, [1, 2.5, '1.5']), min: 0.1, max: 30 }); timer.param = '{seconds}'; }
  events.push(timer);
  if (r() < 0.6) { params.push({ key: 'target', label: 'Node', kind: 'node', default: pick(r, ['Rock', 'Coin', '']) }); events.push({ type: 'collision', param: '{target}', actions: [{ block: 'destroyOther', args: {} }] }); }
  if (r() < 0.5) { params.push({ key: 'word', label: 'Words', kind: 'text', default: pick(r, ['Yay!', 'Score {score}']) }); events.push({ type: 'create', actions: [{ block: 'message', args: { text: '{word}', seconds: 1 } }] }); }
  if (r() < 0.5) { params.push({ key: 'bob', label: 'Bobs', kind: 'number', default: pick(r, [6, 12]), min: 0, max: 200 }); behaviours.push({ id: 'bobSway', settings: { bob: '{bob}' } }); }
  if (r() < 0.3) behaviours.push({ id: 'wander', settings: {} });
  if (r() < 0.4) { params.push({ key: 'lift', label: 'Lifted', kind: 'bool', default: r() < 0.5 }); behaviours.push({ id: 'draggable', settings: { lift: '{lift}' } }); }
  if (r() < 0.4) {
    params.push({ key: 'which', label: 'Message', kind: 'choice', default: 'go', options: [['go', 'Go'], ['stop', 'Stop']] });
    events.push({ type: 'message', param: '{which}', actions: [{ block: 'setSpeed', args: { h: '{amount}', v: 0 } }] });
  }
  if (r() < 0.5) globals.push({ name: pick(r, ['level', 'power', 'combo']), value: 0 });
  return {
    id: `mine.rand${n}`, name: `Random ${n}`, icon: '🎲', version: 1, what: 'A random mechanic.', source: 'mine', params,
    makes: { events, ...(behaviours.length ? { behaviours } : {}), ...(vars.length ? { vars } : {}), ...(globals.length ? { globals } : {}) },
  };
}
function randomValues(r: R, def: MechanicDef): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const q of def.params) {
    if (r() < 0.4) continue;
    switch (q.kind) {
      case 'number': { const v = Math.round(((q.min ?? 0) + r() * ((q.max ?? 50) - (q.min ?? 0))) * 10) / 10; out[q.key] = r() < 0.2 ? String(v) : v; break; }
      case 'var': out[q.key] = pick(r, ['hp', 'charge', 'mana', 'fuel', 'ammo']); break;
      case 'sound': out[q.key] = pick(r, ['', 'pop', 'zap']); break;
      case 'node': out[q.key] = pick(r, ['Rock', 'Coin', 'Ship', '']); break;
      case 'text': out[q.key] = pick(r, ['Hi', 'Go go', 'Score {score}']); break;
      case 'bool': out[q.key] = r() < 0.2 ? pick(r, ['true', 'false']) : r() < 0.5; break;
      case 'choice': out[q.key] = pick(r, ['go', 'stop']); break;
    }
  }
  return out;
}
for (let n = 0; n < 160; n++) {
  const r = rng(7919 * (n + 1));
  const base = randomGame(r);
  const def = randomDef(r, n);
  const target = pick(r, base.objects).name;
  const linked = r() < 0.5;
  const values = randomValues(r, def);
  const later = randomValues(r, def);
  test(`property #${n}: ${linked ? 'linked' : 'copied'} ${def.params.map((q) => q.key).join(',')} on ${target} -- use, remove: as it was`, () => {
    assert.deepEqual(checkMechanic(def), [], 'a definition that passes');
    const before = json(base);
    const putOn = use(target, def, values, linked);
    // use, then remove: as it was
    const p = clone(base);
    const id = useOf(applyOps(p, [putOn], { newId: counter() }));
    const obj = node(p, target);
    const u = obj.mechanics!.find((x) => x.id === id)!;
    if (linked) {
      assert.equal(tagged(obj, id).length, 0);
      compiles(mechanicEvents(obj, p), 'linked');
      assert.deepEqual(useAsEvents(obj, u, p).map(strip), mechanicEvents(obj, p).filter((e) => e.from?.use === id).map(strip));
    } else {
      assert.equal(tagged(obj, id).length, def.makes.events!.length);
      compiles(tagged(obj, id), 'copied');
      assert.deepEqual(tagged(obj, id).map(strip), mechanicMakes(def, values).events!.map(strip));
    }
    ok(applyOps(p, [{ op: 'mechanic.remove', node: { name: target }, use: id }]));
    assert.equal(json(p), before, 'use then remove: as it was');
    // twice is once
    const once = clone(base); ok(applyOps(once, [putOn], { newId: counter() }));
    const twice = clone(base); ok(applyOps(twice, [putOn, putOn], { newId: counter() }));
    assert.equal(json(twice), json(once), 'use twice: use once');
    // use, set, remove: as it was
    const q = clone(base);
    const id2 = useOf(applyOps(q, [putOn], { newId: counter() }));
    ok(applyOps(q, [{ op: 'mechanic.set', node: { name: target }, use: id2, params: later }]));
    ok(applyOps(q, [{ op: 'mechanic.set', node: { name: target }, use: id2, params: values }, { op: 'mechanic.set', node: { name: target }, use: id2, params: later }]));
    if (!linked) assert.deepEqual(tagged(node(q, target), id2).map(strip), mechanicMakes(def, { ...values, ...later }).events!.map(strip));
    ok(applyOps(q, [{ op: 'mechanic.remove', node: { name: target }, use: id2 }]));
    assert.equal(json(q), before, 'use, set, remove: as it was');
    // kept: what it made stays (copied: its events, untagged)
    const k = clone(base);
    const id3 = useOf(applyOps(k, [putOn], { newId: counter() }));
    ok(applyOps(k, [{ op: 'mechanic.remove', node: { name: target }, use: id3, keep: true }]));
    assert.equal(node(k, target).events.filter((e) => e.from).length, 0);
    assert.equal(node(k, target).events.length, base.objects.find((o) => o.name === target)!.events.length + def.makes.events!.length);
  });
}

if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🧾 mechanics: all ${passed} tests passed`);
