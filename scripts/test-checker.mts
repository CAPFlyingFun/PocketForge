// scripts/test-checker.mts
// ------------------------------------------------------------
// 🩺 Tests for the project checker (src/checker), without a browser:
//   npx tsx scripts/test-checker.mts
//
//  1. EVERY RULE: a small game that has the issue (found, at the right level, in the right place) and the same game
//     without it (not found); its fix, when it has one: its changes pass checkOps and, applied with applyOps, the
//     issue is gone -- or it's the right 🧭 workflow, with the likely player named.
//  2. EVERY FIX, AT ONCE: a game with nearly every issue there is: each fix with changes is checked and applied on a
//     copy, and its issue goes.
//  3. THE SAMPLES: Bug Catcher, a blank game and every template have no problems (errors).
//  4. THE WHOLE: errors first, then warnings, then tips; ids unique; the project never changed (an older project's one
//     scene too); a broken project checked without throwing; the summary in words; every rule listed.
//  5. SPEED: a 100-node, 20-room game checked in under 30 ms.
//  6. THE SHEET: 🩺 Check my game on a small stand-in for a page -- its summary and levels, a fix applied through the
//     editor's hook and the game checked again, a workflow started, 📍 Go there, Check again, Show more.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { register } from 'node:module';
import type { Project, ObjectDef, Action, EventDef } from '../src/types.ts';
import type { MechanicDef } from '../src/mechanics/types.ts';
import type { Issue } from '../src/checker/types.ts';
import { CHECKER, checkProject, closeName, rules, summaryOf } from '../src/checker/index.ts';
import { applyOps, checkOps } from '../src/ops/index.ts';
import { bugCatcher, blankProject } from '../src/sample.ts';
import { TEMPLATES } from '../src/samples/templates.ts';
import { addBehaviour, addOptional, optionalOf } from '../src/behaviours/index.ts';

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ') ?? err}`); }
}

// ------------------------------------------------------------
// A small game with nothing wrong in it
// ------------------------------------------------------------
const b = (block: string, args: Action['args'] = {}): Action => ({ block, args });
const ev = (type: string, actions: Action[], param?: string): EventDef => (param === undefined ? { type, actions } : { type, param, actions });
/**
 * 🎮 Player (playable, walks with the joystick, picks up coins), 🪙 Coin, a room with both, won when no Coin is left.
 * Nothing in it is wrong: every rule finds nothing.
 */
function game(): Project {
  return {
    format: 'pocketforge', version: 1, name: 'checker test', assets: [],
    settings: { width: 800, height: 600, background: '#000000', showScore: true },
    objects: [
      {
        id: 'o-player', name: 'Player', playable: true, sprite: { shape: 'emoji', emoji: '🙂', color: '#fff', w: 40, h: 40 },
        events: [ev('step', [b('joystick', { speed: 4 })]), ev('collision', [b('destroyOther'), b('addScore', { amount: 1 })], 'Coin')],
      },
      { id: 'o-coin', name: 'Coin', sprite: { shape: 'emoji', emoji: '🪙', color: '#fc0', w: 30, h: 30 }, events: [] },
    ],
    rooms: [{ id: 'r1', name: 'Room 1', scene: [
      { id: 'c1', objectId: 'o-player', name: 'Player1', x: 100, y: 100 },
      { id: 'c2', objectId: 'o-coin', name: 'Coin1', x: 300, y: 100 },
    ] }],
    rules: { win: [{ kind: 'clear', who: 'Coin' }], lose: [] },
  } as Project;
}
const node = (p: Project, name: string) => p.objects.find((o) => o.name === name)!;
const of = (p: Project, rule: string) => checkProject(p).filter((i) => i.rule === rule);
const clone = (p: Project) => JSON.parse(JSON.stringify(p)) as Project;
/** Ids made in order: id0, id1… (so applying gives the same ids as checking). */
const counter = () => { let n = 0; return () => `id${n++}`; };

test('the small game has nothing wrong with it', () => {
  assert.deepEqual(checkProject(game()).map((i) => i.id), []);
});

// ------------------------------------------------------------
// 1. EVERY RULE
// ------------------------------------------------------------
interface Case {
  /** What's tried. */
  name: string;
  rule: string;
  level: Issue['level'];
  /** Makes the issue (on the small game). */
  make: (p: Project) => void;
  /** Where it's said to be (each field given must match). */
  where?: (p: Project) => Partial<Issue['where']>;
  /** Its fix: 'ops' (changes, the issue gone after), a workflow's id, or 'none'. */
  fix: 'ops' | 'none' | { workflow: string; answers?: Record<string, unknown> };
  /** Words its text must have. */
  says?: RegExp;
  /** A game like it without the issue (left out: the small game). */
  without?: (p: Project) => void;
}
const def = (version: number, deg = 5): MechanicDef => ({
  id: 'pf.spin', name: 'Spin', icon: '🌀', version, what: 'It turns round.', source: 'mine',
  params: [{ key: 'deg', label: 'Degrees', kind: 'number', default: deg }],
  makes: { events: [{ type: 'step', actions: [{ block: 'rotateBy', args: { deg: '{deg}' } }] }] },
});
const CASES: Case[] = [
  // ---- nodes ----
  { name: 'a block names a node that isn’t there', rule: 'missing-node', level: 'error', fix: 'ops', says: /no node called “Ghost”/,
    make: (p) => node(p, 'Player').events[0].actions.push(b('moveTowardObject', { object: 'Ghost', speed: 1 })),
    where: (p) => ({ node: node(p, 'Player').id, event: 0, block: 1 }),
    without: (p) => node(p, 'Player').events[0].actions.push(b('moveTowardObject', { object: 'Coin', speed: 1 })) },
  { name: 'a block names a node in the wrong case: the node put in', rule: 'missing-node', level: 'error', fix: 'ops', says: /the node is “Coin”/,
    make: (p) => node(p, 'Player').events[0].actions.push(b('pointToObject', { object: 'coin' })) },
  { name: 'a block names a placed copy’s ID: its node put in', rule: 'missing-node', level: 'error', fix: 'ops', says: /placed copy’s ID/,
    make: (p) => node(p, 'Player').events[0].actions.push(b('pointToObject', { object: 'Coin1' })) },
  { name: 'a block names a node in a list: only that one swapped', rule: 'missing-node', level: 'error', fix: 'ops',
    make: (p) => node(p, 'Player').events[0].actions.push(b('pointToObject', { object: 'Player, Coins' })) },
  { name: 'a touching event names a node that isn’t there', rule: 'missing-node', level: 'error', fix: 'ops', says: /Spidr/,
    make: (p) => node(p, 'Player').events.push(ev('collision', [b('destroySelf')], 'Spidr')),
    where: (p) => ({ node: node(p, 'Player').id, event: 2 }) },
  { name: 'a behaviour’s setting names a node that isn’t there', rule: 'missing-node', level: 'error', fix: 'ops',
    make: (p) => { node(p, 'Player').behaviours = [{ id: 'health', settings: { touch: 'Spike 2' } }]; },
    where: (p) => ({ node: node(p, 'Player').id, behaviour: 'health' }),
    without: (p) => { node(p, 'Player').behaviours = [{ id: 'health', settings: { touch: 'Coin 2' } }]; } },
  { name: 'a behaviour’s setting names a node by a close name: the right one put in', rule: 'missing-node', level: 'error', fix: 'ops', says: /did you mean Coin/,
    make: (p) => { node(p, 'Player').behaviours = [{ id: 'health', settings: { touch: 'Coins 2' } }]; } },
  { name: 'a win rule names a node by a close name: the rule set again', rule: 'missing-node', level: 'error', fix: 'ops',
    make: (p) => { p.rules = { win: [{ kind: 'clear', who: 'Coins' }], lose: [{ kind: 'time', value: 60 }] }; },
    where: () => ({ rules: 'game' }) },
  { name: 'a room’s own rule names a node that isn’t there', rule: 'missing-node', level: 'error', fix: 'ops',
    make: (p) => { p.rooms![0].rules = { win: [{ kind: 'reach', what: 'Flag' }], lose: [] }; },
    where: (p) => ({ rules: p.rooms![0].id, room: p.rooms![0].id }) },
  { name: 'a room’s camera follows a node that isn’t there', rule: 'missing-node', level: 'error', fix: 'ops',
    make: (p) => { p.rooms![0].camera = { follow: 'Hero' }; },
    without: (p) => { p.rooms![0].camera = { follow: '@player' }; } },
  { name: 'a linked mechanic’s event names a node that isn’t there', rule: 'missing-node', level: 'error', fix: 'ops', says: /🧩 Chase/,
    make: (p) => { p.mechanics = [{ ...def(1), id: 'pf.chase', name: 'Chase', params: [{ key: 'who', label: 'Who', kind: 'node', default: 'Ghost' }], makes: { events: [{ type: 'step', actions: [{ block: 'moveTowardObject', args: { object: '{who}', speed: 1 } }] }] } }]; node(p, 'Coin').mechanics = [{ id: 'u1', mechanic: 'pf.chase', version: 1, linked: true, params: {} }]; },
    where: (p) => ({ node: node(p, 'Coin').id }),
    without: (p) => { p.mechanics = [{ ...def(1), id: 'pf.chase', name: 'Chase', params: [{ key: 'who', label: 'Who', kind: 'node', default: 'Player' }], makes: { events: [{ type: 'step', actions: [{ block: 'moveTowardObject', args: { object: '{who}', speed: 1 } }] }] } }]; node(p, 'Coin').mechanics = [{ id: 'u1', mechanic: 'pf.chase', version: 1, linked: true, params: {} }]; } },
  { name: 'a message to “all” and a camera on “@player” name no node, and that’s fine', rule: 'missing-node', level: 'error', fix: 'ops',
    make: (p) => node(p, 'Coin').events.push(ev('tapSelf', [b('sendMessage', { message: 'hi', to: 'Al' })])),
    without: (p) => { node(p, 'Coin').events.push(ev('tapSelf', [b('sendMessage', { message: 'hi', to: 'all' }), b('cameraFollow', { who: '@player' })]), ev('message', [b('flash')], 'hi')); } },
  { name: 'a node never placed or made', rule: 'never-placed', level: 'tip', fix: 'ops', says: /Ghost is never in the game/,
    make: (p) => { p.objects.push({ id: 'o-ghost', name: 'Ghost', sprite: { shape: 'emoji', emoji: '👻', color: '#fff', w: 40, h: 40 }, events: [] }); },
    without: (p) => { p.objects.push({ id: 'o-ghost', name: 'Ghost', sprite: { shape: 'emoji', emoji: '👻', color: '#fff', w: 40, h: 40 }, events: [] }); node(p, 'Coin').events.push(ev('timer', [b('code', { code: "game.spawn('Ghost', 0, 0);" })], '3')); } },
  { name: 'a node only made by a Create block is in the game', rule: 'never-placed', level: 'tip', fix: 'ops',
    make: (p) => { p.objects.push({ id: 'o-ghost', name: 'Ghost', sprite: { shape: 'emoji', emoji: '👻', color: '#fff', w: 40, h: 40 }, events: [] }); },
    without: (p) => { p.objects.push({ id: 'o-ghost', name: 'Ghost', sprite: { shape: 'emoji', emoji: '👻', color: '#fff', w: 40, h: 40 }, events: [] }); node(p, 'Coin').events.push(ev('timer', [b('spawnRandom', { object: 'Ghost' })], '3')); } },
  { name: 'a node only made as a shot in code (self.shoot, the Twin-stick kit\'s fire) is in the game', rule: 'never-placed', level: 'tip', fix: 'ops',
    make: (p) => { p.objects.push({ id: 'o-ghost', name: 'Ghost', sprite: { shape: 'emoji', emoji: '👻', color: '#fff', w: 40, h: 40 }, events: [] }); },
    without: (p) => { p.objects.push({ id: 'o-ghost', name: 'Ghost', sprite: { shape: 'emoji', emoji: '👻', color: '#fff', w: 40, h: 40 }, events: [] }); node(p, 'Coin').events.push(ev('step', [b('code', { code: "if (self.ready('fire', 0.2)) self.shoot('Ghost', 10, 3, 18);" })])); } },
  { name: 'a node only sent in waves by the 🌊 Wave director is in the game', rule: 'never-placed', level: 'tip', fix: 'ops',
    make: (p) => { p.objects.push({ id: 'o-ghost', name: 'Ghost', sprite: { shape: 'emoji', emoji: '👻', color: '#fff', w: 40, h: 40 }, events: [] }); },
    without: (p) => { p.objects.push({ id: 'o-ghost', name: 'Ghost', sprite: { shape: 'emoji', emoji: '👻', color: '#fff', w: 40, h: 40 }, events: [] }); (node(p, 'Coin') as any).behaviours = [{ id: 'waveDirector', settings: { waves: 'Ghost 3; Ghost 5!' } }]; } },
  { name: 'two nodes whose names differ only in case', rule: 'name-case', level: 'warning', fix: 'ops',
    make: (p) => { p.objects.push({ id: 'o-p2', name: 'player', sprite: { shape: 'emoji', emoji: '🙃', color: '#fff', w: 40, h: 40 }, events: [] }); p.rooms![0].scene.push({ id: 'c9', objectId: 'o-p2', x: 0, y: 0 }); },
    where: () => ({ node: 'o-p2' }) },
  { name: 'two nodes with the same name', rule: 'name-case', level: 'warning', fix: 'none', says: /Two nodes are called Coin/,
    make: (p) => { p.objects.push({ id: 'o-c2', name: 'Coin', sprite: { shape: 'emoji', emoji: '🪙', color: '#fff', w: 40, h: 40 }, events: [] }); } },
  // ---- events and blocks ----
  { name: 'an event PocketForge doesn’t know', rule: 'unknown', level: 'error', fix: 'none',
    make: (p) => node(p, 'Coin').events.push(ev('whenever', [b('destroySelf')])), where: (p) => ({ node: node(p, 'Coin').id, event: 0 }) },
  { name: 'a block PocketForge doesn’t know', rule: 'unknown', level: 'error', fix: 'none',
    make: (p) => node(p, 'Player').events[0].actions.push(b('teleport', { to: 1 })), where: (p) => ({ node: node(p, 'Player').id, event: 0, block: 1 }) },
  { name: 'a behaviour PocketForge doesn’t know', rule: 'unknown', level: 'error', fix: 'none',
    make: (p) => { node(p, 'Coin').behaviours = [{ id: 'hover', settings: {} }]; }, where: (p) => ({ node: node(p, 'Coin').id, behaviour: 'hover' }) },
  { name: 'an If with no End if', rule: 'if-no-end', level: 'warning', fix: 'ops', says: /no End if/,
    make: (p) => node(p, 'Player').events[0].actions.push(b('ifThen', { what: 'self.x', op: '>', value: 100 }), b('addScore', { amount: 1 })),
    where: (p) => ({ node: node(p, 'Player').id, event: 0, block: 1 }),
    without: (p) => node(p, 'Player').events[0].actions.push(b('ifThen', { what: 'self.x', op: '>', value: 100 }), b('addScore', { amount: 1 }), b('endIf')) },
  { name: 'a For each inside an If, neither ended: the outer one’s fix ends both', rule: 'if-no-end', level: 'warning', fix: 'ops',
    make: (p) => node(p, 'Player').events[0].actions.push(b('ifThen', { what: 'self.x', op: '>', value: 1 }), b('forEach', { list: 'bag', item: 'it' }), b('addScore')) },
  { name: 'an End if with nothing to end', rule: 'if-no-end', level: 'tip', fix: 'ops', says: /no If above it/,
    make: (p) => node(p, 'Player').events[0].actions.push(b('endIf')) },
  { name: 'an empty event', rule: 'empty-event', level: 'tip', fix: 'ops',
    make: (p) => node(p, 'Coin').events.push(ev('tapSelf', [])), where: (p) => ({ node: node(p, 'Coin').id, event: 0 }),
    without: (p) => node(p, 'Coin').events.push(ev('tapSelf', [b('destroySelf')])) },
  { name: 'a touching event with no node', rule: 'collision-no-node', level: 'error', fix: 'none',
    make: (p) => node(p, 'Coin').events.push(ev('collision', [b('destroySelf')], '')) },
  { name: 'a title room’s Start button whose tapped event is on a node never in that room', rule: 'ui-event-elsewhere', level: 'warning', fix: 'none', says: /never in Title/,
    make: (p) => {
      p.rooms!.push({ id: 'r-title', name: 'Title', scene: [], ui: [{ id: 'u-start', name: 'Start', kind: 'button', x: 0, y: 0, w: 120, h: 50 }] } as any);
      node(p, 'Player').events.push(ev('uiRelease', [b('nextRoom', { how: '' })], 'Start'));
    },
    without: (p) => {
      p.rooms!.push({ id: 'r-title', name: 'Title', scene: [{ id: 'c9', objectId: 'o-coin', name: 'Coin9', x: 0, y: 0 }], ui: [{ id: 'u-start', name: 'Start', kind: 'button', x: 0, y: 0, w: 120, h: 50 }] } as any);
      node(p, 'Coin').events.push(ev('uiRelease', [b('nextRoom', { how: '' })], 'Start'));
    } },
  { name: 'a timer at 0 seconds', rule: 'timer-zero', level: 'error', fix: 'none',
    make: (p) => node(p, 'Coin').events.push(ev('timer', [b('flash', { seconds: 0.1 })], '0')),
    without: (p) => node(p, 'Coin').events.push(ev('timer', [b('flash', { seconds: 0.1 })], '1-3')) },
  { name: 'a timer that isn’t a number', rule: 'timer-zero', level: 'warning', fix: 'none',
    make: (p) => node(p, 'Coin').events.push(ev('timer', [b('flash', { seconds: 0.1 })], 'soon')) },
  { name: 'a message sent that nothing listens for', rule: 'message-unheard', level: 'warning', fix: 'none', says: /Coin never listens for “boom”/,
    make: (p) => node(p, 'Player').events[0].actions.push(b('sendMessage', { message: 'boom', to: 'Coin' })),
    without: (p) => { node(p, 'Player').events[0].actions.push(b('sendMessage', { message: 'boom', to: 'Coin' })); node(p, 'Coin').events.push(ev('message', [b('destroySelf')], 'boom')); } },
  { name: 'a message sent by a close name: the name it listens for put in', rule: 'message-unheard', level: 'warning', fix: 'ops', says: /Did you mean “boom”/,
    make: (p) => { node(p, 'Player').events[0].actions.push(b('sendMessage', { message: 'bom', to: 'Coin' })); node(p, 'Coin').events.push(ev('message', [b('destroySelf')], 'boom')); node(p, 'Coin').events.push(ev('tapSelf', [b('sendMessage', { message: 'boom', to: 'Coin' })])); } },
  { name: '🗡 Follow & attack attacks a node that doesn’t take attacks: ❤️ given', rule: 'message-unheard', level: 'warning', fix: 'ops', says: /doesn’t take attacks/,
    make: (p) => { node(p, 'Coin').behaviours = [{ id: 'followAttack', settings: { target: 'Player' } }]; },
    where: (p) => ({ node: node(p, 'Coin').id, behaviour: 'followAttack' }),
    without: (p) => { node(p, 'Coin').behaviours = [{ id: 'followAttack', settings: { target: 'Player' } }]; node(p, 'Player').behaviours = [{ id: 'health', settings: {} }]; } },
  { name: 'a message event nothing sends', rule: 'message-unsent', level: 'tip', fix: 'none', says: /nothing sends “ping”/,
    make: (p) => node(p, 'Coin').events.push(ev('message', [b('destroySelf')], 'ping')),
    without: (p) => { node(p, 'Coin').events.push(ev('message', [b('destroySelf')], 'ping')); node(p, 'Player').events[0].actions.push(b('code', { code: "if (self.x > 9) game.send('ping', Coin);" })); } },
  { name: 'a variable read that nothing sets: started at 0', rule: 'var-unset', level: 'warning', fix: 'ops', says: /“lives2”/,
    make: (p) => node(p, 'Player').events[1].actions.push(b('ifVar', { name: 'lives2', value: 0 })),
    where: (p) => ({ node: node(p, 'Player').id, event: 1, block: 2 }),
    without: (p) => { node(p, 'Player').events[1].actions.push(b('ifVar', { name: 'lives2', value: 0 })); node(p, 'Player').events.push(ev('create', [b('setVar', { name: 'lives2', value: 3 })])); } },
  { name: 'a variable added to by a close name: the right one put in', rule: 'var-unset', level: 'warning', fix: 'ops', says: /Did you mean hp/,
    make: (p) => { node(p, 'Player').vars = [{ name: 'hp', value: 3 }]; node(p, 'Player').events[1].actions.push(b('addVar', { name: 'hpp', amount: -1 })); } },
  { name: 'a 🌐 game variable added to that the game hasn’t: made', rule: 'var-unset', level: 'warning', fix: 'ops',
    make: (p) => node(p, 'Player').events[1].actions.push(b('addGlobal', { name: 'gold', amount: 1 })),
    without: (p) => { node(p, 'Player').events[1].actions.push(b('addGlobal', { name: 'gold', amount: 1 })); p.globals = [{ name: 'gold', value: 0 }]; } },
  { name: 'a variable a behaviour makes (❤️ hp) is there', rule: 'var-unset', level: 'warning', fix: 'ops',
    make: (p) => node(p, 'Player').events[1].actions.push(b('ifVar', { name: 'hp', value: 0 })),
    without: (p) => { node(p, 'Player').events[1].actions.push(b('ifVar', { name: 'hp', value: 0 })); node(p, 'Player').behaviours = [{ id: 'health', settings: {} }]; } },
  { name: 'a sound that isn’t there', rule: 'missing-thing', level: 'error', fix: 'none', says: /no 🔊 sound called “boing”/,
    make: (p) => node(p, 'Player').events[1].actions.push(b('playSound', { sound: 'boing' })),
    without: (p) => { node(p, 'Player').events[1].actions.push(b('playSound', { sound: 'boing' })); p.assets.push({ id: 'a1', name: 'Boing.wav', mime: 'audio/wav', dataUrl: 'data:,' }); } },
  { name: 'a room that isn’t there: made', rule: 'missing-thing', level: 'error', fix: 'ops',
    make: (p) => node(p, 'Player').events[1].actions.push(b('gotoRoom', { room: 'Level 2' })),
    without: (p) => node(p, 'Player').events[1].actions.push(b('gotoRoom', { room: 'room 1' })) },
  { name: 'a random table by a close name: the right one put in', rule: 'missing-thing', level: 'error', fix: 'ops',
    make: (p) => { p.tables = [{ id: 't1', name: 'Loot', rows: [{ value: 'Coin', weight: 1 }] }]; node(p, 'Player').events[1].actions.push(b('tablePick', { table: 'loot', into: 'got' })); } },
  { name: 'a path that isn’t there', rule: 'missing-thing', level: 'error', fix: 'none',
    make: (p) => node(p, 'Coin').events.push(ev('create', [b('followPath', { path: 'Loop', speed: 2, mode: 'loop' })])),
    without: (p) => { node(p, 'Coin').events.push(ev('create', [b('followPath', { path: 'Loop', speed: 2, mode: 'loop' })])); p.rooms![0].paths = [{ id: 'pa', name: 'Loop', points: [{ x: 0, y: 0 }, { x: 9, y: 9 }] }]; } },
  { name: 'a room’s music that isn’t there', rule: 'missing-thing', level: 'error', fix: 'none',
    make: (p) => { p.rooms![0].music = 'Theme'; }, where: (p) => ({ room: p.rooms![0].id }),
    without: (p) => { p.rooms![0].music = ''; } },
  { name: 'a story that isn’t there', rule: 'missing-thing', level: 'error', fix: 'none', says: /no 💬 story called “Intro”/,
    make: (p) => node(p, 'Coin').events.push(ev('tapSelf', [b('playStory', { story: 'Intro' })])),
    without: (p) => { node(p, 'Coin').events.push(ev('tapSelf', [b('playStory', { story: 'intro' })])); p.stories = [{ id: 's1', name: 'Intro', lines: [{ text: 'Hi' }] }]; } },
  { name: 'a tile by a close name: the right one put in', rule: 'missing-thing', level: 'error', fix: 'ops',
    make: (p) => { p.tiles = [{ id: 't1', name: 'Lava', color: '#f00' }]; node(p, 'Coin').events.push(ev('tapSelf', [b('setTile', { tile: 'lava' })])); },
    without: (p) => { p.tiles = [{ id: 't1', name: 'Lava', color: '#f00' }]; node(p, 'Coin').events.push(ev('tapSelf', [b('setTile', { tile: 'Lava' })])); } },
  // ---- behaviours ----
  { name: 'a behaviour’s own warning', rule: 'behaviour-warn', level: 'warning', fix: 'none', says: /one of its own settings/,
    make: (p) => { node(p, 'Player').behaviours = [{ id: 'health', settings: { name: 'x' } }]; }, where: (p) => ({ node: node(p, 'Player').id, behaviour: 'health' }) },
  { name: 'a behaviour that needs a player, none playable: the workflow, the player named', rule: 'behaviour-player', level: 'error', fix: { workflow: 'pf.player-controls', answers: { player: 'Player' } },
    make: (p) => { delete node(p, 'Player').playable; node(p, 'Coin').behaviours = [{ id: 'collectible', settings: {} }]; },
    without: (p) => { node(p, 'Coin').behaviours = [{ id: 'collectible', settings: {} }]; } },
  { name: 'a behaviour on twice', rule: 'behaviour-twice', level: 'warning', fix: 'none',
    make: (p) => { node(p, 'Coin').behaviours = [{ id: 'bobSway', settings: {} }, { id: 'bobSway', settings: {} }]; } },
  // ---- the game ----
  { name: 'no node playable while the camera follows the player', rule: 'no-player', level: 'error', fix: { workflow: 'pf.player-controls', answers: { player: 'Player' } },
    make: (p) => { delete node(p, 'Player').playable; p.rooms![0].camera = { follow: '@player' }; },
    without: (p) => { p.rooms![0].camera = { follow: '@player' }; } },
  { name: 'no node playable while a rule is about the player', rule: 'no-player', level: 'error', fix: { workflow: 'pf.player-controls', answers: { player: 'Player' } },
    make: (p) => { delete node(p, 'Player').playable; p.rules!.lose = [{ kind: 'clear' }]; } },
  { name: 'a joystick with no node playable (nothing needing one): a tip, made playable', rule: 'input-not-playable', level: 'tip', fix: 'ops',
    make: (p) => { delete node(p, 'Player').playable; } },
  { name: 'nothing placed in any room', rule: 'nothing-placed', level: 'warning', fix: 'ops',
    make: (p) => { p.rooms![0].scene = []; } },
  { name: 'the first room empty', rule: 'first-room-empty', level: 'warning', fix: 'none',
    make: (p) => { p.rooms!.push({ id: 'r2', name: 'Room 2', scene: p.rooms![0].scene }); p.rooms![0].scene = []; }, where: () => ({ room: 'r1' }) },
  { name: 'a room bigger than the screen, its camera following nothing', rule: 'camera-free', level: 'tip', fix: { workflow: 'pf.camera', answers: { follow: 'Player' } },
    make: (p) => { p.rooms![0].width = 2400; },
    without: (p) => { p.rooms![0].width = 2400; p.rooms![0].camera = { follow: 'Player' }; } },
  { name: 'a big 🧊 3D room needs no following camera; a small one none at all', rule: 'camera-free', level: 'tip', fix: { workflow: 'pf.camera', answers: { follow: 'Player' } },
    make: (p) => { p.rooms![0].height = 900; },
    without: (p) => { p.rooms![0].height = 900; p.rooms![0].view3d = { on: true }; } },
  // ---- win & lose ----
  { name: 'a rule about a game variable the game hasn’t: made', rule: 'rule-var', level: 'error', fix: 'ops',
    make: (p) => { p.rules!.win.push({ kind: 'var', name: 'gems', value: 10 }); },
    without: (p) => { p.rules!.win.push({ kind: 'var', name: 'gems', value: 10 }); p.currencies = [{ id: 'cu', name: 'gems', start: 0 }]; } },
  { name: 'a rule about a game variable by a close name', rule: 'rule-var', level: 'error', fix: 'ops', says: /Did you mean gems/,
    make: (p) => { p.globals = [{ name: 'gems', value: 0 }]; p.rules!.win.push({ kind: 'var', name: 'gem', value: 10 }); } },
  { name: 'none left of a node never placed: one placed', rule: 'rule-never', level: 'warning', fix: 'ops',
    make: (p) => { p.objects.push({ id: 'o-bug', name: 'Bug', sprite: { shape: 'emoji', emoji: '🐞', color: '#fff', w: 30, h: 30 }, events: [] }); node(p, 'Coin').events.push(ev('tapSelf', [b('pointToObject', { object: 'Bug' })])); p.rules!.win = [{ kind: 'clear', who: 'Bug' }]; },
    without: (p) => { p.objects.push({ id: 'o-bug', name: 'Bug', sprite: { shape: 'emoji', emoji: '🐞', color: '#fff', w: 30, h: 30 }, events: [] }); node(p, 'Coin').events.push(ev('timer', [b('spawn', { object: 'Bug' })], '2')); p.rules!.win = [{ kind: 'clear', who: 'Bug' }]; } },
  { name: 'won by clearing nothing named', rule: 'rule-never', level: 'warning', fix: 'none',
    make: (p) => { p.rules!.win = [{ kind: 'clear' }]; } },
  { name: 'lost when the lives run out, with no lives: lives given', rule: 'rule-never', level: 'warning', fix: 'ops',
    make: (p) => { p.rules!.lose = [{ kind: 'lives' }]; },
    without: (p) => { p.rules!.lose = [{ kind: 'lives' }]; p.settings.lives = 3; } },
  { name: 'lost when the health runs out, with no health bar: one shown', rule: 'rule-never', level: 'warning', fix: 'ops',
    make: (p) => { p.rules!.lose = [{ kind: 'health' }]; } },
  { name: 'no way to win or lose', rule: 'no-win-lose', level: 'tip', fix: { workflow: 'pf.win-lose' },
    make: (p) => { delete p.rules; },
    without: (p) => { delete p.rules; node(p, 'Coin').events.push(ev('collision', [b('gameOver', { text: 'Boom' })], 'Player')); } },
  // ---- mechanics ----
  { name: 'a linked mechanic the game doesn’t keep', rule: 'mechanic-missing', level: 'error', fix: 'none',
    make: (p) => { node(p, 'Coin').mechanics = [{ id: 'u1', mechanic: 'pf.spin', version: 1, linked: true, params: {} }]; },
    without: (p) => { node(p, 'Coin').mechanics = [{ id: 'u1', mechanic: 'pf.spin', version: 1, linked: true, params: {} }]; p.mechanics = [def(1)]; } },
  { name: 'a linked mechanic whose version the game doesn’t keep: moved to the one it keeps', rule: 'mechanic-version', level: 'error', fix: 'ops',
    make: (p) => { node(p, 'Coin').mechanics = [{ id: 'u1', mechanic: 'pf.spin', version: 1, linked: true, params: {} }]; p.mechanics = [def(2)]; } },
  { name: 'a newer version kept: updated', rule: 'mechanic-update', level: 'tip', fix: 'ops', says: /v2 is kept/,
    make: (p) => { node(p, 'Coin').mechanics = [{ id: 'u1', mechanic: 'pf.spin', version: 1, linked: true, params: {} }]; p.mechanics = [def(1), def(2, 9)]; },
    without: (p) => { node(p, 'Coin').mechanics = [{ id: 'u1', mechanic: 'pf.spin', version: 2, linked: true, params: {} }]; p.mechanics = [def(1), def(2, 9)]; } },
  { name: 'a copied mechanic’s events changed since', rule: 'mechanic-changed', level: 'tip', fix: 'none',
    make: (p) => { applyOps(p, [{ op: 'mechanic.use', node: { name: 'Coin' }, mechanic: def(1) }], { newId: counter() }); node(p, 'Coin').events[0].actions[0].args.deg = 45; },
    without: (p) => { applyOps(p, [{ op: 'mechanic.use', node: { name: 'Coin' }, mechanic: def(1) }], { newId: counter() }); } },
  // ---- performance ----
  { name: 'many copies with a precise mask', rule: 'perf-precise', level: 'tip', fix: 'none',
    make: (p) => { node(p, 'Coin').sprite.mask = { kind: 'precise' }; for (let k = 0; k < 25; k++) p.rooms![0].scene.push({ id: `x${k}`, objectId: 'o-coin', x: k, y: 0 }); },
    without: (p) => { node(p, 'Coin').sprite.mask = { kind: 'precise' }; for (let k = 0; k < 19; k++) p.rooms![0].scene.push({ id: `x${k}`, objectId: 'o-coin', x: k, y: 0 }); } },
  { name: 'a Create block every frame', rule: 'every-frame', level: 'warning', fix: 'none',
    make: (p) => node(p, 'Player').events[0].actions.push(b('spawn', { object: 'Coin', x: 0, y: 0 })),
    without: (p) => node(p, 'Player').events[0].actions.push(b('ifChance', { percent: 1 }), b('spawn', { object: 'Coin', x: 0, y: 0 })) },
  { name: 'a burst every frame', rule: 'every-frame', level: 'tip', fix: 'none',
    make: (p) => node(p, 'Coin').events.push(ev('step', [b('burst', { kind: 'sparks' })])) },
];

for (const c of CASES) {
  test(`${c.rule}: ${c.name}`, () => {
    // (without it: not found)
    const plain = game();
    c.without?.(plain);
    assert.deepEqual(of(plain, c.rule).map((i) => i.text), [], 'not found without it');
    // (with it: found, its level, where it is, its words)
    const p = game();
    c.make(p);
    const got = of(p, c.rule);
    assert.ok(got.length >= 1, `found: ${checkProject(p).map((i) => `${i.rule}: ${i.text}`).join(' | ')}`);
    const it = got.find((i) => i.level === c.level) ?? got[0];
    assert.equal(it.level, c.level, it.text);
    assert.ok(it.id.startsWith(`${c.rule}:`), `its id starts with its rule: ${it.id}`);
    if (c.says) assert.match(it.text, c.says);
    if (c.where) for (const [k, v] of Object.entries(c.where(p))) assert.equal((it.where as Record<string, unknown>)[k], v, `where.${k}`);
    // (its fix)
    if (c.fix === 'none') { assert.equal(it.fix, undefined, `no fix: ${JSON.stringify(it.fix)}`); return; }
    assert.ok(it.fix, 'it has a fix');
    assert.ok(it.fix!.label.length > 3, 'the fix says what it does');
    if (c.fix === 'ops') {
      const ops = it.fix!.ops!;
      assert.ok(ops?.length, 'changes');
      const tried = checkOps(p, ops, { newId: counter() });
      assert.ok(tried.ok, tried.ok ? '' : `refused: ${tried.problem}`);
      const done = applyOps(p, ops, { newId: counter() });
      assert.ok(done.ok, done.ok ? '' : done.problem);
      assert.deepEqual(checkProject(p).filter((i) => i.id === it.id).map((i) => i.text), [], 'the issue is gone');
    } else {
      assert.equal(it.fix!.workflow, c.fix.workflow);
      assert.deepEqual(it.fix!.answers, c.fix.answers);
      assert.equal(it.fix!.ops, undefined);
    }
  });
}
test('every rule is tried here', () => {
  const tried = new Set(CASES.map((c) => c.rule));
  assert.deepEqual(rules().map((r) => r.id).filter((id) => !tried.has(id)), []);
});

// ------------------------------------------------------------
// 2. EVERY FIX, AT ONCE
// ------------------------------------------------------------
/** A game with nearly every issue there is (each case's game, one after another, where they don't clash). */
function kitchenSink(): Project {
  const p = game();
  for (const c of CASES) if (!/no-player|behaviour-player|input-not-playable|nothing-placed|first-room-empty|no-win-lose|name-case/.test(c.rule)) { try { c.make(p); } catch { /* (one that clashes with another: left out) */ } }
  return p;
}
test('every fix with changes passes checkOps, and applied, its issue goes (in a game with nearly every issue)', () => {
  const base = kitchenSink();
  const issues = checkProject(base);
  assert.ok(issues.length >= 30, `many issues: ${issues.length}`);
  let fixes = 0;
  for (const it of issues) {
    if (!it.fix?.ops) continue;
    fixes++;
    const p = clone(base);
    const tried = checkOps(p, it.fix.ops, { newId: counter() });
    assert.ok(tried.ok, `${it.id}: ${tried.ok ? '' : tried.problem}`);
    const done = applyOps(p, it.fix.ops, { newId: counter() });
    assert.ok(done.ok, `${it.id}: ${done.ok ? '' : done.problem}`);
    assert.ok(!checkProject(p).some((i) => i.id === it.id), `${it.id} is gone after “${it.fix.label}”`);
  }
  assert.ok(fixes >= 15, `fixes tried: ${fixes}`);
});
test('a workflow fix names a workflow there is', () => {
  const ids = ['pf.player-controls', 'pf.health-damage', 'pf.collectibles', 'pf.enemy-movement', 'pf.camera', 'pf.win-lose', 'pf.resource-collection', 'pf.shooting-combat', 'pf.tower-defense'];
  const p = game();
  delete node(p, 'Player').playable;
  p.rooms![0].camera = { follow: '@player' };
  p.rooms![0].width = 3000;
  delete p.rules;
  const flows = checkProject(p).filter((i) => i.fix?.workflow);
  assert.ok(flows.length >= 2);
  for (const it of flows) assert.ok(ids.includes(it.fix!.workflow!), it.fix!.workflow);
});

// ------------------------------------------------------------
// 3. THE SAMPLES
// ------------------------------------------------------------
test('Bug Catcher has no problems (its Ant hears the joystick without being playable: a tip)', () => {
  const issues = checkProject(bugCatcher());
  assert.deepEqual(issues.filter((i) => i.level === 'error').map((i) => i.text), []);
  assert.ok(issues.some((i) => i.rule === 'input-not-playable'));
});
test('a blank game has no problems', () => {
  assert.deepEqual(checkProject(blankProject()).filter((i) => i.level === 'error').map((i) => i.text), []);
});
for (const t of TEMPLATES) {
  test(`the ${t.name} template has no problems`, () => {
    assert.deepEqual(checkProject(t.make()).filter((i) => i.level === 'error').map((i) => i.text), []);
  });
}

// ------------------------------------------------------------
// 4. THE WHOLE
// ------------------------------------------------------------
test('errors first, then warnings, then tips; every id unique', () => {
  const issues = checkProject(kitchenSink());
  const rank = { error: 0, warning: 1, tip: 2 };
  for (let k = 1; k < issues.length; k++) assert.ok(rank[issues[k - 1].level] <= rank[issues[k].level], `${issues[k - 1].id} before ${issues[k].id}`);
  assert.equal(new Set(issues.map((i) => i.id)).size, issues.length);
  assert.deepEqual(issues.map((i) => i.id), checkProject(kitchenSink()).map((i) => i.id), 'the same game: the same ids');
});
test('checking never changes the project (an older project’s one scene too)', () => {
  const p = kitchenSink();
  const before = JSON.stringify(p);
  checkProject(p);
  assert.equal(JSON.stringify(p), before);
  const old = bugCatcher();
  assert.ok(old.scene && !old.rooms);
  const was = JSON.stringify(old);
  const issues = checkProject(old);
  assert.equal(JSON.stringify(old), was, 'its scene is read where it is');
  assert.ok(!issues.some((i) => i.rule === 'nothing-placed'), 'its scene counts as Room 1');
});
test('a broken project is checked without throwing', () => {
  const p = game() as unknown as Record<string, unknown>;
  const objs = (p.objects as ObjectDef[]);
  objs.push(null as never, { id: 'o-x', name: 'X', sprite: { shape: 'none' }, events: [null, { type: 'step', actions: null }, { type: 'step', actions: [null, { block: 'addScore', args: null }] }], behaviours: [{ id: 'health' }], mechanics: [null, { id: 'u', mechanic: 'pf.nope', linked: true }] } as never);
  (p.rooms as unknown[]).push(null, { id: 'r9', name: 'Odd', scene: [null, { objectId: 'nope' }] });
  p.rules = { win: [null, { kind: 'reach' }], lose: 'all' } as never;
  p.tables = [null] as never;
  const issues = checkProject(p as unknown as Project);
  assert.ok(Array.isArray(issues));
  assert.ok(!issues.some((i) => i.rule === 'checker'), issues.filter((i) => i.rule === 'checker').map((i) => i.text).join(' | '));
});
test('a rule run on its own reads the project as it is now', () => {
  const p = game();
  const rule = rules().find((r) => r.id === 'empty-event')!;
  assert.equal(rule.check(p).length, 0);
  node(p, 'Coin').events.push(ev('tapSelf', []));
  assert.equal(rule.check(p).length, 1);
});
test('the summary in words', () => {
  const mk = (level: Issue['level']): Issue => ({ id: level, rule: 'x', level, text: '', where: {} });
  assert.equal(summaryOf([mk('error'), mk('error'), mk('warning'), mk('tip'), mk('tip'), mk('tip')]), '2 problems · 1 warning · 3 tips');
  assert.equal(summaryOf([mk('tip')]), '1 tip');
  assert.equal(summaryOf([]), '');
});
test('every rule says what it checks; CHECKER is the API', () => {
  const all = rules();
  assert.ok(all.length >= 25, `${all.length} rules`);
  assert.equal(new Set(all.map((r) => r.id)).size, all.length);
  for (const r of all) assert.ok(r.what.length > 10 && typeof r.check === 'function', r.id);
  assert.equal(CHECKER.checkProject, checkProject);
  assert.equal(CHECKER.rules().length, all.length);
});
test('a behaviour’s own messages are heard and sent: its one-tap events aren’t “nothing sends it”', () => {
  for (const id of ['health', 'draggable', 'collectible', 'topDown', 'followAttack']) {
    const p = game();
    const o = node(p, 'Coin');
    const use = addBehaviour(o, id)!;
    if (id === 'draggable') use.settings.notOn = 'Player';
    for (const opt of optionalOf(use)) addOptional(o, use, opt.key);
    assert.ok(o.events.some((e) => e.type === 'message'), `${id}: its message events added`);
    assert.deepEqual(of(p, 'message-unsent').map((i) => i.text), [], id);
  }
  // (❤️ takes 📨 damage: a Send message "damage" to it is heard)
  const p = game();
  node(p, 'Coin').behaviours = [{ id: 'health', settings: {} }];
  node(p, 'Player').events[1].actions.push(b('sendMessage', { message: 'damage', to: 'Coin' }));
  assert.deepEqual(of(p, 'message-unheard').map((i) => i.text), []);
});
test('a close name: its case, an s more or less, a letter or two, or every word of it in one name', () => {
  assert.equal(closeName('coin', ['Coin', 'Player']), 'Coin');
  assert.equal(closeName('Coins', ['Coin', 'Player']), 'Coin');
  assert.equal(closeName('Spidr', ['Spider', 'Ant']), 'Spider');
  assert.equal(closeName('Ant', ['Bat', 'Cat']), null, 'two as close: none');
  assert.equal(closeName('Ghost', ['Ghost King', 'Bat']), null, 'one word is too little to go on');
  assert.equal(closeName('1 Sounds tap', ['1 · 🔊 Sounds: tap 🔔 for a coin', '2 ⏰ Alarm']), '1 · 🔊 Sounds: tap 🔔 for a coin');
  assert.equal(closeName('Rock', []), null);
});
test('code is searched, never claimed: a name made in code by a variable isn’t guessed', () => {
  const p = game();
  p.objects.push({ id: 'o-ghost', name: 'Ghost', sprite: { shape: 'emoji', emoji: '👻', color: '#fff', w: 40, h: 40 }, events: [] });
  node(p, 'Coin').events.push(ev('timer', [b('code', { code: "const k = 'Gh' + 'ost';\ngame.spawn(k, 0, 0);" })], '3'));
  assert.equal(of(p, 'never-placed').length, 1, 'a name worked out as code runs isn’t read');
});

// ------------------------------------------------------------
// 5. SPEED
// ------------------------------------------------------------
/** A big game: 100 nodes (events, behaviours, a mechanic or two), 20 rooms with 30 copies each, rules. */
function bigGame(): Project {
  const p = game();
  p.mechanics = [def(1), def(2)];
  const kinds = ['health', 'wander', 'collectible', 'bobSway', 'followAttack', 'topDown', 'autoShooter', 'loot'];
  for (let k = 0; k < 98; k++) {
    const o: ObjectDef = {
      id: `n${k}`, name: `Node${k}`, sprite: { shape: 'emoji', emoji: '⭐', color: '#fff', w: 40, h: 40 },
      vars: [{ name: 'hp', value: 3 }],
      events: [
        ev('create', [b('setVar', { name: 'speed', value: 2 }), b('setDirSpeed', { dir: 0, speed: 2 })]),
        ev('step', [b('ifThen', { what: 'self.x', op: '>', value: 300 }), b('moveTowardObject', { object: `Node${(k + 1) % 98}`, speed: 1 }), b('endIf'), b('keepInside')]),
        ev('collision', [b('addVar', { name: 'hp', amount: -1 }), b('ifVar', { name: 'hp', value: 0 }), b('destroySelf')], 'Player'),
        ev('timer', [b('spawnRandom', { object: 'Coin' }), b('sendMessage', { message: 'tick', to: `Node${(k + 2) % 98}` })], '2'),
        ev('message', [b('flash', { seconds: 0.2 })], 'tick'),
        ev('tapSelf', [b('code', { code: "game.score += 1;\nif (self.vars.hp > 2) game.send('tick', self);\nself.vars.hp = 3;" })]),
      ],
      behaviours: [{ id: kinds[k % kinds.length], settings: {} }],
      mechanics: k % 10 === 0 ? [{ id: `u${k}`, mechanic: 'pf.spin', version: 1, linked: true, params: {} }] : undefined,
    };
    p.objects.push(o);
  }
  p.rooms = Array.from({ length: 20 }, (_, r) => ({
    id: `r${r}`, name: `Room ${r + 1}`, width: 1600, height: 1200, camera: { follow: '@player' },
    scene: Array.from({ length: 30 }, (_, k) => ({ id: `c${r}-${k}`, objectId: k === 0 ? 'o-player' : `n${(r * 7 + k) % 98}`, name: `C${r}x${k}`, x: k * 20, y: r * 10 })),
    rules: r % 4 === 0 ? { win: [{ kind: 'score', value: 20 }], lose: [{ kind: 'clear' }] } : undefined,
  }));
  return p;
}
test('a 100-node, 20-room game is checked in under 30 ms (MEASURED: the fastest of 15 runs, after the first)', () => {
  const p = bigGame();
  assert.equal(p.objects.length, 100);
  assert.equal(p.rooms!.length, 20);
  // (the first: its behaviours' events are written and read for the first time)
  let t0 = performance.now();
  const issues = checkProject(p);
  const first = performance.now() - t0;
  const times: number[] = [];
  for (let k = 0; k < 15; k++) { t0 = performance.now(); checkProject(p); times.push(performance.now() - t0); }
  times.sort((a, b) => a - b);
  // (the fastest, not the middle: this machine is shared, and a run another program interrupts says nothing of the checker)
  console.log(`   🩺 speed: a 100-node, 20-room game in ${times[0].toFixed(1)} ms (the middle of 15: ${times[7].toFixed(1)}; the first, writing its behaviours’ events: ${first.toFixed(1)}), ${issues.length} issues`);
  assert.ok(times[0] < 30, `${times[0].toFixed(1)} ms`);
});

// ------------------------------------------------------------
// 6. THE SHEET (🩺 Check my game), on a small stand-in for a page
// ------------------------------------------------------------
/** Just enough of a page for ui.ts h(), sheet(), mount() and toast(): elements, text, listeners, attributes. */
class FakeNode { parent: FakeEl | null = null; remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } } }
class FakeText extends FakeNode { constructor(public textContent: string) { super(); } }
class FakeEl extends FakeNode {
  children: FakeNode[] = [];
  attrs: Record<string, string> = {};
  className = '';
  disabled = false;
  style = { setProperty() {} } as Record<string, unknown>;
  classList = { add() {}, remove() {} };
  private on: Record<string, ((e: unknown) => void)[]> = {};
  constructor(public tagName: string) { super(); }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  addEventListener(type: string, fn: (e: unknown) => void) { (this.on[type] ??= []).push(fn); }
  appendChild(c: FakeNode) { c.remove(); c.parent = this; this.children.push(c); return c; }
  replaceChildren() { for (const c of this.children) c.parent = null; this.children = []; }
  get textContent(): string { return this.children.map((c) => (c instanceof FakeText ? c.textContent : (c as FakeEl).textContent)).join(''); }
  click() { for (const fn of this.on.click ?? []) fn({ currentTarget: this, target: this }); }
  /** Every element under it (itself too) with this data-role. */
  find(role: string): FakeEl[] {
    const out: FakeEl[] = [];
    const walk = (e: FakeEl) => { if (e.attrs['data-role'] === role) out.push(e); for (const c of e.children) if (c instanceof FakeEl) walk(c); };
    walk(this);
    return out;
  }
}
const g = globalThis as Record<string, unknown>;
g.Node = FakeNode;
g.requestAnimationFrame = (fn: () => void) => { fn(); return 0; };
const body = new FakeEl('body');
g.document = { body, createElement: (t: string) => new FakeEl(t), createTextNode: (t: string) => new FakeText(String(t)) };
// (a .css import is the bundler's: here it's nothing)
register('data:text/javascript,' + encodeURIComponent('export async function load(url, context, next) { if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true }; return next(url, context); }'), import.meta.url);
const { openChecker } = await import('../src/checker/checkerSheet.ts');
/** Wait for the sheet's own promises (a fix applied, then checked again). */
const settle = () => new Promise((r) => setTimeout(r, 0));

const sheetTests: [string, () => Promise<void>][] = [
  ['🩺 the sheet: its summary, its levels, Go there, a fix applied and the game checked again, a workflow, Check again', async () => {
    body.replaceChildren();
    const p = game();
    node(p, 'Coin').events.push(ev('tapSelf', []));                                            // a tip with a fix (delete)
    node(p, 'Player').events[0].actions.push(b('pointToObject', { object: 'coin' }));          // an error with a fix (Use Coin)
    delete p.rules;                                                                             // a tip with a workflow
    const calls: string[] = [];
    const close = openChecker({
      project: () => p,
      goTo: (w) => { calls.push(`goTo ${JSON.stringify(w)}`); },
      fix: async (ops, label) => { calls.push(`fix ${label}`); return applyOps(p, ops).ok; },
      workflow: (id, answers) => { calls.push(`workflow ${id} ${JSON.stringify(answers ?? null)}`); },
    });
    const root = body.find('checker')[0];
    assert.ok(root, 'the sheet is open');
    assert.equal(root.find('checker-summary')[0].textContent, '1 problem · 2 tips');
    assert.deepEqual(root.find('checker-group').map((x) => x.attrs['data-level']), ['error', 'tip']);
    assert.equal(root.find('checker-issue').length, 3);
    for (const el of [...root.find('checker-issue'), ...root.find('checker-fix'), ...root.find('checker-goto'), ...root.find('checker-again')]) assert.ok(el.attrs['data-role'], 'every control has a data-role');
    // (a fix: applied through the hook, and the game checked again)
    const useCoin = root.find('checker-fix').find((x) => /Use Coin/.test(x.textContent))!;
    useCoin.click();
    await settle();
    assert.deepEqual(calls, ['fix ✏️ Use Coin']);
    assert.equal(body.find('checker-summary')[0].textContent, '2 tips', 'checked again after the fix');
    // (Check again)
    node(p, 'Coin').events.push(ev('collision', [b('destroySelf')], ''));
    body.find('checker-again')[0].click();
    assert.equal(body.find('checker-summary')[0].textContent, '1 problem · 2 tips');
    // (a workflow: the sheet closes, the assistant asks)
    body.find('checker-fix').find((x) => /win & lose/.test(x.textContent))!.click();
    assert.equal(calls[1], 'workflow pf.win-lose null');
    assert.equal(body.find('checker').length, 0, 'the sheet closed');
    // (📍 Go there: the sheet closes, the editor goes there)
    openChecker({ project: () => p, goTo: (w) => calls.push(`goTo ${JSON.stringify(w)}`), fix: async () => false, workflow: () => {} });
    body.find('checker-goto')[0].click();
    assert.equal(calls[2], `goTo {"node":"o-coin","event":1}`, "the problem first: Coin’s touching event");
    assert.equal(body.find('checker').length, 0);
    close();
  }],
  ['🩺 the sheet with nothing found says so, and what’s checked', async () => {
    body.replaceChildren();
    openChecker({ project: () => game(), goTo: () => {}, fix: async () => false, workflow: () => {} });
    assert.equal(body.find('checker-summary')[0].textContent, '✅ Nothing wrong found — only what’s written here is checked: code is read, not understood.');
    assert.equal(body.find('checker-issue').length, 0);
  }],
  ['🩺 the sheet: a fix that’s cancelled leaves it as it was; many tips show 25, then the rest', async () => {
    body.replaceChildren();
    const p = game();
    for (let k = 0; k < 30; k++) node(p, 'Coin').events.push(ev('tapSelf', []));
    const close = openChecker({ project: () => p, goTo: () => {}, fix: async () => false, workflow: () => {} });
    assert.equal(body.find('checker-issue').length, 25);
    const fixBtn = body.find('checker-fix')[0];
    fixBtn.click();
    await settle();
    assert.equal(fixBtn.disabled, false, 'its button can be pressed again');
    assert.equal(body.find('checker-summary')[0].textContent, '30 tips');
    body.find('checker-more')[0].click();
    assert.equal(body.find('checker-issue').length, 30);
    close();
  }],
];
for (const [name, fn] of sheetTests) {
  try { await fn(); passed++; } catch (err) { failures.push(`✖ ${name}\n   ${(err as Error).stack?.split('\n').slice(0, 6).join('\n   ') ?? err}`); }
}

if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🩺 checker: all ${passed} tests passed`);
