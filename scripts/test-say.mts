// scripts/test-say.mts
// ------------------------------------------------------------
// 💬 SAY IT 2's OWN TESTS: the parser (src/say/) on three small games and its own fixture pack.
//      npx tsx scripts/test-say.mts            (VERBOSE=1: every failure in full, and every answer it gave)
//  • a corpus of sentences, each with EXACTLY what its best reading makes (its intents in order: a logic intent's node,
//    event and every block in order with the args that matter; an edit's every op), or the question it asks, or that it
//    caught nothing -- typed values, synonyms, plurals, number words, negation, events said first or last or alone,
//    conditions (else, and, or, unless, near, far, touching, keys, chance, counts), compound sentences and several,
//    which node and which event, questions (game logic or an editor change? which Ship? when?), editor changes,
//    relative changes ("twice as fast"), custom commands of both kinds, words missed, a lone check and "otherwise";
//  • every reading of every answer: its changes (readingOps) pass checkOps, and no two readings of one answer are the
//    same;
//  • the fixture pack passes checkPack, and its own tests pass as the lead's bench runs them;
//  • properties: 1,000 random word salads never throw; no reading names a node, sound or room the game hasn't;
//  • timing: the fixture pack, and it with a made-up pack of 1,500 entries (warm, measured, and bounded generously).
// The games are src/say/fixtures/projects.ts: benchGame (as the lead's bench), spaceGame (a Ship that moves),
// fleetGame (Red Ship and Blue Ship). Ends with one line: "💬 say: all N tests passed".
// ------------------------------------------------------------
import type { Action, Project } from '../src/types.ts';
import type { Op } from '../src/ops/types.ts';
import type { Here, SayAnswer, SayIntent, SayReading } from '../src/say/types.ts';
import type { VocabPack, WordEntry } from '../src/words/types.ts';
import type { MechanicDef } from '../src/mechanics/types.ts';
import { say, readingOps, sayWorldOf } from '../src/say/index.ts';
import { checkOps } from '../src/ops/index.ts';
import { BUILT_IN_PACKS, checkPack } from '../src/words/index.ts';
import { FIXTURE_PACK } from '../src/say/fixtures/pack.ts';
import { bigPack } from '../src/say/fixtures/big.ts';
import { benchGame, BENCH_HERE, spaceGame, fleetGame } from '../src/say/fixtures/projects.ts';

const VERBOSE = !!process.env.VERBOSE;
let passed = 0;
const failures: string[] = [];
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) passed++;
  else failures.push(`✖ ${name}${detail ? `\n     ${detail}` : ''}`);
}

// ---------------- the games, and where things are said ----------------
const GAMES: Record<string, () => Project> = { bench: benchGame, space: spaceGame, fleet: fleetGame };
type G = keyof typeof GAMES;
const idOf = (p: Project, name: string) => p.objects.find((o) => o.name.toLowerCase() === name.toLowerCase())?.id ?? name;
/** Where it's said, in short: 'bench' (Ship's Every frame), 'room' / 'room:Rock', 'ev:Rock' / 'ev:Coin:collision:Ship',
 *  'asst' / 'asst:Rock'. */
function hereOf(p: Project, h: string): Here {
  if (h === 'bench') return BENCH_HERE;
  const [where, node, type, param] = h.split(':');
  const n = node ? idOf(p, node) : undefined;
  if (where === 'room') return { where: 'room', node: n, room: 'r1' };
  if (where === 'asst') return { where: 'assistant', lastNode: n };
  return { where: 'events', node: n, event: type ? { type, ...(param ? { param } : {}) } : undefined };
}

// ---------------- what a sentence must make ----------------
type BlockWant = [string, Record<string, unknown>?];
type IntentWant = { node: string; event: string; param?: string; blocks: BlockWant[] } | { ops: Record<string, unknown>[] };
type Want =
  | { t: 'readings'; intents: IntentWant[]; missed?: string[] }
  | { t: 'ask'; q: RegExp; labels?: string[]; first?: IntentWant[] }
  | { t: 'none'; hint?: RegExp };
/** A block wanted: its id and the args that matter. */
const B = (id: string, args?: Record<string, unknown>): BlockWant => [id, args];
/** Game logic wanted on a node ('collision:Rock' an event with its param). */
const L = (node: string, event: string, ...blocks: BlockWant[]): IntentWant => {
  const [type, param] = event.split(':');
  return { node, event: type, param, blocks };
};
/** Editor changes wanted (each op's fields that matter; a NodeRef as the node's name). */
const E = (...ops: Record<string, unknown>[]): IntentWant => ({ ops });
const R = (...intents: IntentWant[]): Want => ({ t: 'readings', intents });
const RM = (missed: string[], ...intents: IntentWant[]): Want => ({ t: 'readings', intents, missed });
const ASK = (q: RegExp, labels?: string[], first?: IntentWant[]): Want => ({ t: 'ask', q, labels, first });
const NONE = (hint?: RegExp): Want => ({ t: 'none', hint });

const same = (a: unknown, b: unknown) => String(a ?? '').replace(/\s+/g, '').toLowerCase() === String(b ?? '').replace(/\s+/g, '').toLowerCase();
/** Whether `got` holds `want` (a NodeRef by its name or id; objects by the keys wanted; text loosely). */
function holds(p: Project, got: unknown, want: unknown): boolean {
  if (typeof want === 'string' && got && typeof got === 'object' && ('name' in got || 'id' in got)) {
    const g = got as { id?: string; name?: string };
    return same(g.name, want) || (g.id !== undefined && g.id === idOf(p, want));
  }
  if (want && typeof want === 'object' && !Array.isArray(want)) {
    if (!got || typeof got !== 'object') return false;
    return Object.entries(want as Record<string, unknown>).every(([k, v]) => holds(p, (got as Record<string, unknown>)[k], v));
  }
  if (Array.isArray(want)) return Array.isArray(got) && got.length === want.length && want.every((w, i) => holds(p, got[i], w));
  if (typeof want === 'number') return typeof got === 'number' ? Math.abs(got - want) < 1e-9 : same(got, want);
  return same(got, want);
}
function intentWhy(p: Project, got: SayIntent, want: IntentWant): string | null {
  if ('ops' in want) {
    if (got.kind !== 'edit') return `a logic intent, wanted editor changes`;
    if (got.ops.length !== want.ops.length) return `${got.ops.length} ops, wanted ${want.ops.length}`;
    for (let i = 0; i < want.ops.length; i++) if (!holds(p, got.ops[i], want.ops[i])) return `op ${i + 1} is ${JSON.stringify(got.ops[i])}, wanted ${JSON.stringify(want.ops[i])}`;
    return null;
  }
  if (got.kind !== 'logic') return `editor changes, wanted logic`;
  if (got.node !== idOf(p, want.node)) return `on ${got.node}, wanted ${want.node}`;
  if (got.event.type !== want.event || (want.param !== undefined && !same(got.event.param, want.param))) return `in ${got.event.type}${got.event.param ? `(${got.event.param})` : ''}, wanted ${want.event}${want.param ? `(${want.param})` : ''}`;
  const ids = got.actions.map((a) => a.block);
  if (ids.length !== want.blocks.length || want.blocks.some(([id], i) => ids[i] !== id)) return `blocks ${ids.join(' ') || 'none'}, wanted ${want.blocks.map(([id]) => id).join(' ') || 'none'}`;
  for (let i = 0; i < want.blocks.length; i++) {
    const [, args] = want.blocks[i];
    if (args && !holds(p, got.actions[i].args, args)) return `${ids[i]} with ${JSON.stringify(got.actions[i].args)}, wanted ${JSON.stringify(args)}`;
  }
  return null;
}
function readingWhy(p: Project, r: SayReading, want: IntentWant[]): string | null {
  if (r.intents.length !== want.length) return `${r.intents.length} intents, wanted ${want.length}`;
  for (let i = 0; i < want.length; i++) { const w = intentWhy(p, r.intents[i], want[i]); if (w) return w; }
  return null;
}
const shortIntent = (i: SayIntent) => (i.kind === 'logic'
  ? `${i.node}/${i.event.type}${i.event.param ? `(${i.event.param})` : ''}[${i.actions.map((a) => `${a.block}${JSON.stringify(a.args)}`).join(' ')}]`
  : `EDIT${JSON.stringify(i.ops)}`);
function shortAnswer(a: SayAnswer): string {
  if (a.kind === 'readings') return a.readings.map((r) => `[${r.sure.toFixed(2)}${r.missed.length ? ` missed ${r.missed.join(' ')}` : ''}] ${r.intents.map(shortIntent).join(' + ')}`).join('\n       ');
  if (a.kind === 'ask') return `ASK ${a.question} :: ${a.options.map((o) => o.label).join(' | ')}`;
  return `NONE (missed ${a.missed.join(' ')}) ${a.hint.slice(0, 80)}`;
}
function answerWhy(p: Project, a: SayAnswer, want: Want): string | null {
  if (want.t === 'readings') {
    if (a.kind !== 'readings') return `got ${a.kind}`;
    const w = readingWhy(p, a.readings[0], want.intents);
    if (w) return w;
    const missed = want.missed ?? [];
    if (a.readings[0].missed.join(' ') !== missed.join(' ')) return `missed “${a.readings[0].missed.join(' ')}”, wanted “${missed.join(' ')}”`;
    return null;
  }
  if (want.t === 'ask') {
    if (a.kind !== 'ask') return `got ${a.kind}`;
    if (!want.q.test(a.question)) return `asked “${a.question}”`;
    if (want.labels && (a.options.length !== want.labels.length || want.labels.some((l, i) => !same(a.options[i].label, l)))) return `options ${a.options.map((o) => o.label).join(' | ')}`;
    if (want.first) return readingWhy(p, a.options[0].reading, want.first);
    return null;
  }
  if (a.kind !== 'none') return `got ${a.kind}`;
  if (want.hint && !want.hint.test(a.hint)) return `hint “${a.hint}”`;
  return null;
}

// ---------------- custom commands ----------------
const PATCH: MechanicDef = {
  id: 'mine.patch', name: 'Patch up', icon: '🩹', version: 1, what: 'Heal some hp and flash.', source: 'mine',
  params: [{ key: 'amount', label: 'Amount', kind: 'number', default: 5 }],
  makes: { events: [{ type: 'step', actions: [{ block: 'addVar', args: { name: 'hp', amount: '{amount}' } }, { block: 'flash', args: { seconds: 0.3 } }] }] },
  command: { phrases: ['patch (it|this|me) up [by {amount}]', 'patch up [{amount}]'] },
};
const BOSS: MechanicDef = {
  id: 'mine.boss', name: 'Boss', icon: '👑', version: 1, what: 'Make a node a big purple boss.', source: 'mine',
  params: [{ key: 'node', label: 'Node', kind: 'node', default: '' }, { key: 'most', label: 'Hp', kind: 'number', default: 20 }],
  makes: {},
  command: { phrases: ['make {node} a boss [with {most} hp]'], editor: true, ops: [{ op: 'node.look', node: { name: '{node}' }, look: { color: '#aa00ff', w: 120, h: 120 } }, { op: 'var.set', node: { name: '{node}' }, name: 'hp', value: '{most}' }] as Op[] },
};
const ZAP: MechanicDef = {
  id: 'mine.zap', name: 'Zap', icon: '⚡', version: 1, what: 'Switched off.', source: 'mine', params: [],
  makes: { events: [{ type: 'step', actions: [{ block: 'burst', args: { kind: 'sparks' } }] }] },
  command: { phrases: ['zap everything'], on: false },
};
const COMMANDS = [PATCH, BOSS, ZAP];

// ---------------- the corpus ----------------
type Case = [G, string, string, Want];
const C: Case[] = [
  // ---- typed values ----
  ['bench', 'bench', 'Restore 25 HP', R(L('Ship', 'step', B('addVar', { name: 'hp', amount: 25 })))],
  ['bench', 'bench', 'Add 25 to Player.hp', R(L('Ship', 'step', B('addVar', { name: 'hp', amount: 25, of: 'Player' })))],
  ['bench', 'bench', 'heal me by 25', R(L('Ship', 'step', B('addVar', { name: 'hp', amount: 25, of: '' })))],
  ['bench', 'bench', 'add 10 to the score', R(L('Ship', 'step', B('addScore', { amount: 10 })))],
  ['bench', 'bench', 'gain 5 points', R(L('Ship', 'step', B('addScore', { amount: 5 })))],
  ['bench', 'bench', 'add -5 to the score', R(L('Ship', 'step', B('addScore', { amount: -5 })))],
  ['bench', 'bench', 'set the score to 100', R(L('Ship', 'step', B('setScore', { value: 100 })))],
  ['bench', 'bench', 'reset the score', R(L('Ship', 'step', B('setScore', { value: 0 })))],
  ['bench', 'bench', 'lose 2 lives', R(L('Ship', 'step', B('addLives', { n: -2 })))],
  ['bench', 'bench', 'lose 3 hp', R(L('Ship', 'step', B('addVar', { name: 'hp', amount: -3 })))],
  ['bench', 'bench', 'take 2 damage', R(L('Ship', 'step', B('addVar', { name: 'hp', amount: -2 })))],
  ['bench', 'bench', 'set the volume to 50', R(L('Ship', 'step', B('setVolume', { volume: 50 })))],
  ['bench', 'bench', 'set ammo to 20', R(L('Ship', 'step', B('setVar', { name: 'ammo', value: 20 })))],
  ['bench', 'bench', 'add 5 to ammo', R(L('Ship', 'step', B('addVar', { name: 'ammo', amount: 5 })))],
  ['bench', 'bench', 'add 2.5 to speed', R(L('Ship', 'step', B('addVar', { name: 'speed', amount: 2.5 })))],
  ['bench', 'bench', 'subtract 1 from ammo', R(L('Ship', 'step', B('addVar', { name: 'ammo', amount: -1 })))],
  ['bench', 'bench', 'teleport to 100 200', R(L('Ship', 'step', B('jumpTo', { x: 100, y: 200 })))],
  ['bench', 'bench', 'spawn a rock at 50 60', R(L('Ship', 'step', B('spawn', { object: 'Rock', x: 50, y: 60 })))],
  ['bench', 'bench', 'spawn a coin at random', R(L('Ship', 'step', B('spawnRandom', { object: 'Coin' })))],
  ['bench', 'bench', 'rotate by 90', R(L('Ship', 'step', B('rotateBy', { deg: 90 })))],
  ['bench', 'bench', 'rotate by half a turn', R(L('Ship', 'step', B('rotateBy', { deg: 180 })))],
  ['bench', 'bench', 'set the gravity to 0.5', R(L('Ship', 'step', B('gravity', { g: 0.5 })))],
  ['bench', 'bench', 'flash for 2 seconds', R(L('Ship', 'step', B('flash', { seconds: 2 })))],
  ['bench', 'bench', 'shake the screen for half a second', R(L('Ship', 'step', B('cameraShake', { seconds: 0.5 })))],
  ['bench', 'bench', 'show message game over', R(L('Ship', 'step', B('message', { text: 'game over' })))],
  ['bench', 'bench', 'show "Well done!"', R(L('Ship', 'step', B('message', { text: 'Well done!' })))],
  ['bench', 'bench', 'show message Hello there for 3 seconds', R(L('Ship', 'step', B('message', { text: 'Hello there', seconds: 3 })))],
  ['bench', 'bench', 'set the colour to red', R(L('Ship', 'step', B('setColor', { color: '#ff0000' })))],
  ['bench', 'bench', 'set the color to #12ab34', R(L('Ship', 'step', B('setColor', { color: '#12ab34' })))],
  ['bench', 'bench', 'show the emoji ⭐', R(L('Ship', 'step', B('setEmoji', { emoji: '⭐' })))],
  ['bench', 'bench', 'go to level 2', R(L('Ship', 'step', B('gotoRoom', { room: 'Level 2' })))],
  ['bench', 'bench', 'go to the menu', R(L('Ship', 'step', B('gotoRoom', { room: 'Menu' })))],
  ['bench', 'bench', 'go to the next level', R(L('Ship', 'step', B('nextRoom')))],
  ['bench', 'bench', 'start the level again', R(L('Ship', 'step', B('restartRoom')))],
  ['bench', 'bench', 'send the message boom to the rock', R(L('Ship', 'step', B('sendMessage', { message: 'boom', to: 'Rock' })))],
  ['bench', 'bench', 'jump 15', R(L('Ship', 'step', B('jump2d', { power: 15 })))],
  ['bench', 'bench', 'move toward the player at speed 3', R(L('Ship', 'step', B('moveTowardObject', { object: 'Player', speed: 3 })))],
  ['bench', 'bench', 'follow the coin', R(L('Ship', 'step', B('moveTowardObject', { object: 'Coin', speed: 2 })))],
  ['bench', 'bench', 'set the speed to 5', R(L('Ship', 'step', B('setSpeed', { h: 5 })))],
  ['bench', 'bench', 'set the size to 64 by 32', R(L('Ship', 'step', B('setSize', { w: 64, h: 32 })))],
  ['bench', 'bench', 'go to the state angry', R(L('Ship', 'step', B('setState', { state: 'angry' })))],
  ['bench', 'bench', 'make a burst of confetti', R(L('Ship', 'step', B('burst', { kind: 'confetti' })))],
  ['bench', 'bench', 'play hit', R(L('Ship', 'step', B('playSound', { sound: 'hit' })))],
  ['bench', 'bench', 'make the pop sound', R(L('Ship', 'step', B('playSound', { sound: 'pop' })))],
  ['bench', 'bench', 'stop the music', R(L('Ship', 'step', B('stopMusic')))],
  ['bench', 'bench', 'set the global gold to 7', R(L('Ship', 'step', B('setGlobal', { name: 'gold', value: 7 })))],
  ['space', 'ev:Ship:step', 'play the Big Boom sound', R(L('Ship', 'step', B('playSound', { sound: 'Big Boom.mp3' })))],

  // ---- synonyms, plurals, number words, negation ----
  ['bench', 'bench', 'boost health by 4', R(L('Ship', 'step', B('addVar', { name: 'hp', amount: 4 })))],
  ['bench', 'bench', 'raise hitpoints by ten', R(L('Ship', 'step', B('addVar', { name: 'hp', amount: 10 })))],
  ['bench', 'bench', 'add twenty to the score', R(L('Ship', 'step', B('addScore', { amount: 20 })))],
  ['bench', 'bench', 'gain three points', R(L('Ship', 'step', B('addScore', { amount: 3 })))],
  ['bench', 'bench', 'add one hundred to the score', R(L('Ship', 'step', B('addScore', { amount: 100 })))],
  ['bench', 'bench', 'get a point', R(L('Ship', 'step', B('addScore', { amount: 1 })))],
  ['bench', 'bench', 'lose three lives', R(L('Ship', 'step', B('addLives', { n: -3 })))],
  ['bench', 'bench', 'lose 1 life', R(L('Ship', 'step', B('addLives', { n: -1 })))],
  ['bench', 'bench', 'add 2 lives', R(L('Ship', 'step', B('addLives', { n: 2 })))],
  ['bench', 'bench', 'reduce ammo by 2', R(L('Ship', 'step', B('addVar', { name: 'ammo', amount: -2 })))],
  ['bench', 'bench', 'lower health by five', R(L('Ship', 'step', B('addVar', { name: 'hp', amount: -5 })))],
  ['bench', 'bench', 'spawn bullets', R(L('Ship', 'step', B('spawn', { object: 'Bullet' })))],
  ['bench', 'bench', 'create a coin', R(L('Ship', 'step', B('spawn', { object: 'Coin' })))],
  ['bench', 'bench', 'kill it', R(L('Ship', 'step', B('destroySelf')))],
  ['bench', 'bench', 'delete this', R(L('Ship', 'step', B('destroySelf')))],
  ['bench', 'bench', 'vanish', R(L('Ship', 'step', B('destroySelf')))],
  ['bench', 'bench', 'spin by 45', R(L('Ship', 'step', B('rotateBy', { deg: 45 })))],
  ['bench', 'bench', 'hop', R(L('Ship', 'step', B('jump2d', { power: 10 })))],
  ['bench', 'bench', 'leap 20', R(L('Ship', 'step', B('jump2d', { power: 20 })))],
  ['bench', 'bench', 'display message hi', R(L('Ship', 'step', B('message', { text: 'hi' })))],
  ['bench', 'bench', 'blow up', R(L('Ship', 'step', B('burst', { kind: 'explosion' })))],
  ['bench', 'bench', 'sparkle', R(L('Ship', 'step', B('burst', { kind: 'sparks' })))],
  ['bench', 'room', 'place five coins', R(E({ op: 'copy.ensure', node: 'Coin', count: 5 }))],
  ['bench', 'room', 'place 3 rocks', R(E({ op: 'copy.ensure', node: 'Rock', count: 3 }))],
  ['bench', 'bench', 'add a point', R(L('Ship', 'step', B('addScore', { amount: 1 })))],
  ['bench', 'bench', 'gain a dozen points', R(L('Ship', 'step', B('addScore', { amount: 12 })))],
  ['bench', 'bench', 'add fifty to ammo', R(L('Ship', 'step', B('addVar', { name: 'ammo', amount: 50 })))],
  ['bench', 'bench', 'decrease hp by 1', R(L('Ship', 'step', B('addVar', { name: 'hp', amount: -1 })))],

  // ---- events: first, last, alone ----
  ['bench', 'bench', 'when this is tapped play pop', R(L('Ship', 'tapSelf', B('playSound', { sound: 'pop' })))],
  ['bench', 'bench', 'play pop when this is tapped', R(L('Ship', 'tapSelf', B('playSound', { sound: 'pop' })))],
  ['bench', 'bench', 'when it is clicked add 1 to the score', R(L('Ship', 'tapSelf', B('addScore', { amount: 1 })))],
  ['bench', 'bench', 'when it touches a rock lose a life', R(L('Ship', 'collision:Rock', B('addLives', { n: -1 })))],
  ['bench', 'bench', 'lose a life when it hits a rock', R(L('Ship', 'collision:Rock', B('addLives', { n: -1 })))],
  ['bench', 'bench', 'every 2 seconds spawn a rock', R(L('Ship', 'timer:2', B('spawn', { object: 'Rock' })))],
  ['bench', 'bench', 'spawn a rock every 3 seconds', R(L('Ship', 'timer:3', B('spawn', { object: 'Rock' })))],
  ['bench', 'bench', 'when space is pressed jump', R(L('Ship', 'keyPress:Space', B('jump2d')))],
  ['bench', 'bench', 'jump when I press space', R(L('Ship', 'keyPress:Space', B('jump2d')))],
  ['bench', 'bench', 'while the left arrow is held rotate by 5', R(L('Ship', 'keyHold:Left', B('rotateBy', { deg: 5 })))],
  ['bench', 'bench', 'when the game starts reset the score', R(L('Ship', 'gameStart', B('setScore', { value: 0 })))],
  ['bench', 'bench', 'when it gets the message boom explode', R(L('Ship', 'message:boom', B('burst', { kind: 'explosion' })))],
  ['bench', 'bench', 'when it dies play hit', R(L('Ship', 'destroyed', B('playSound', { sound: 'hit' })))],
  ['bench', 'bench', 'when swiped left go to the menu', R(L('Ship', 'swipe:left', B('gotoRoom', { room: 'Menu' })))],
  ['bench', 'bench', 'when the screen is tapped jump', R(L('Ship', 'tapScreen', B('jump2d')))],
  ['bench', 'bench', 'every frame wrap around the screen', R(L('Ship', 'step', B('wrapEdges')))],
  ['bench', 'bench', 'when this is created set the colour to green', R(L('Ship', 'create', B('setColor')))],
  ['bench', 'bench', 'at the start set ammo to 10', R(L('Ship', 'create', B('setVar', { name: 'ammo', value: 10 })))],
  ['bench', 'bench', 'on tap explode', R(L('Ship', 'tapSelf', B('burst', { kind: 'explosion' })))],
  ['bench', 'bench', 'always bounce off the edges', R(L('Ship', 'step', B('bounceEdges')))],
  ['bench', 'bench', 'when this is tapped', R(L('Ship', 'tapSelf'))],
  ['bench', 'bench', 'every 5 seconds', R(L('Ship', 'timer:5'))],
  ['bench', 'bench', 'when it touches a coin', R(L('Ship', 'collision:Coin'))],
  ['bench', 'bench', 'when space is pressed', R(L('Ship', 'keyPress:Space'))],
  ['bench', 'bench', 'every half a second flash', R(L('Ship', 'timer:0.5', B('flash')))],

  // ---- conditions: If sections ----
  ['bench', 'bench', 'if hp is below 1 destroy it', R(L('Ship', 'step', B('ifThen', { op: '<', value: 1 }), B('destroySelf'), B('endIf')))],
  ['bench', 'bench', 'destroy it if hp is below 1', R(L('Ship', 'step', B('ifThen', { op: '<', value: 1 }), B('destroySelf'), B('endIf')))],
  ['bench', 'bench', 'if the score is at least 10 you win', R(L('Ship', 'step', B('ifThen', { op: '>=', value: 10 }), B('youWin'), B('endIf')))],
  ['bench', 'bench', 'if the score is more than 5 go to the next level', R(L('Ship', 'step', B('ifThen', { op: '>', value: 5 }), B('nextRoom'), B('endIf')))],
  ['bench', 'bench', 'if hp is less than or equal to 0 explode', R(L('Ship', 'step', B('ifThen', { op: '<=', value: 0 }), B('burst'), B('endIf')))],
  ['bench', 'bench', 'if ammo equals 0 play hit', R(L('Ship', 'step', B('ifThen', { op: '==', value: 0 }), B('playSound', { sound: 'hit' }), B('endIf')))],
  ['bench', 'bench', 'if gold is at least 100 you win', R(L('Ship', 'step', B('ifThen', { op: '>=', value: 100 }), B('youWin'), B('endIf')))],
  ['bench', 'bench', 'if hp is below 1 game over otherwise play pop', R(L('Ship', 'step', B('ifThen'), B('gameOver'), B('elseThen'), B('playSound'), B('endIf')))],
  ['bench', 'bench', 'if hp is below 1 game over, else lose a life', R(L('Ship', 'step', B('ifThen'), B('gameOver'), B('elseThen'), B('addLives', { n: -1 }), B('endIf')))],
  ['bench', 'bench', 'unless hp is above 2 flash', R(L('Ship', 'step', B('ifThen', { op: '<=', value: 2 }), B('flash'), B('endIf')))],
  ['bench', 'bench', 'if hp is below 1 and ammo is 0 game over', R(L('Ship', 'step', B('ifThen', { op: '<', value: 1 }), B('ifThen', { op: '==', value: 0 }), B('gameOver'), B('endIf'), B('endIf')))],
  ['bench', 'bench', 'if hp is below 1 or ammo is 0 game over', R(L('Ship', 'step', B('ifThen'), B('gameOver'), B('endIf')))],
  ['bench', 'bench', 'if a rock is near explode', R(L('Ship', 'step', B('ifNearThen', { object: 'Rock' }), B('burst'), B('endIf')))],
  ['bench', 'bench', 'if the player is far away flash', R(L('Ship', 'step', B('ifDistThen'), B('flash'), B('endIf')))],
  ['bench', 'bench', 'if space is held jump', R(L('Ship', 'step', B('ifThen'), B('jump2d'), B('endIf')))],
  ['bench', 'bench', 'if space is not held stop the music', R(L('Ship', 'step', B('ifThen', { value: 'false' }), B('stopMusic'), B('endIf')))],
  ['bench', 'bench', '50% of the time play pop', R(L('Ship', 'step', B('ifThen', { op: '<', value: 50 }), B('playSound'), B('endIf')))],
  ['bench', 'bench', 'play pop 50% of the time', R(L('Ship', 'step', B('ifThen', { op: '<', value: 50 }), B('playSound'), B('endIf')))],
  ['bench', 'bench', 'if it is raining play pop', R(L('Ship', 'step', B('ifThen', { what: "(game.vars.weatherKind === 'rain')", value: 'true' }), B('playSound'), B('endIf')))],
  ['bench', 'bench', 'when it is night flash', R(L('Ship', 'step', B('ifThen', { what: '(game.dayNight.enabled ? game.vars.isNight === 1 : game.vars.weatherDay === 0)', value: 'true' }), B('flash'), B('endIf')))],
  ['bench', 'bench', 'unless the weather is snowy flash', R(L('Ship', 'step', B('ifThen', { what: "(game.vars.weatherKind === 'snow')", value: 'false' }), B('flash'), B('endIf')))],
  ['bench', 'bench', "if it's stormy play pop", R(L('Ship', 'step', B('ifThen', { what: "(game.vars.weatherKind === 'storm')", value: 'true' }), B('playSound'), B('endIf')))],
  ['bench', 'bench', 'half the time spawn a rock', R(L('Ship', 'step', B('ifThen', { op: '<', value: 50 }), B('spawn'), B('endIf')))],
  ['bench', 'bench', 'with a 20% chance play pop', R(L('Ship', 'step', B('ifThen', { op: '<', value: 20 }), B('playSound'), B('endIf')))],
  ['bench', 'bench', 'when tapped, 1 in 4 times spawn a coin', R(L('Ship', 'tapSelf', B('ifThen', { op: '<', value: 25 }), B('spawn', { object: 'Coin' }), B('endIf')))],
  ['bench', 'bench', 'if there are no rocks left you win', R(L('Ship', 'step', B('ifThen', { op: '==', value: 0 }), B('youWin'), B('endIf')))],
  ['bench', 'bench', 'if there are fewer than 3 rocks spawn a rock', R(L('Ship', 'step', B('ifThen', { op: '<', value: 3 }), B('spawn', { object: 'Rock' }), B('endIf')))],
  ['bench', 'bench', 'when it touches a rock if hp is below 1 explode', R(L('Ship', 'collision:Rock', B('ifThen'), B('burst'), B('endIf')))],
  ['bench', 'bench', 'when this is tapped if ammo is above 0 spawn a bullet and subtract 1 from ammo', R(L('Ship', 'tapSelf', B('ifThen', { op: '>', value: 0 }), B('spawn', { object: 'Bullet' }), B('addVar', { name: 'ammo', amount: -1 }), B('endIf')))],
  ['bench', 'bench', 'if it is touching a rock flash', R(L('Ship', 'step', B('ifThen'), B('flash'), B('endIf')))],
  ['bench', 'bench', 'only continue if space is held', R(L('Ship', 'step', B('ifKey', { key: 'Space', how: 'held' })))],
  ['bench', 'bench', 'only continue if a rock is within 50', R(L('Ship', 'step', B('ifNear', { object: 'Rock', px: 50 })))],
  ['bench', 'bench', 'otherwise', R(L('Ship', 'step', B('elseThen')))],
  ['bench', 'bench', 'else', R(L('Ship', 'step', B('elseThen')))],
  ['bench', 'bench', 'when this is tapped, if hp is below 1 game over, otherwise lose a life', R(L('Ship', 'tapSelf', B('ifThen', { op: '<', value: 1 }), B('gameOver'), B('elseThen'), B('addLives', { n: -1 }), B('endIf')))],
  ['bench', 'bench', 'if the score is 10 play pop', R(L('Ship', 'step', B('ifThen', { op: '==', value: 10 }), B('playSound'), B('endIf')))],
  ['bench', 'bench', 'if lives are below 2 flash', R(L('Ship', 'step', B('ifThen', { what: 'game.lives', op: '<', value: 2 }), B('flash'), B('endIf')))],
  ['bench', 'bench', 'if a rock is within 50 px flash', R(L('Ship', 'step', B('ifNearThen', { object: 'Rock', px: 50 }), B('flash'), B('endIf')))],
  ['bench', 'bench', 'if a rock is not near flash', R(L('Ship', 'step', B('ifDistThen', { px: 100 }), B('flash'), B('endIf')))],
  ['bench', 'bench', 'if near a coin add 1 to the score', R(L('Ship', 'step', B('ifNearThen', { object: 'Coin' }), B('addScore', { amount: 1 }), B('endIf')))],
  ['bench', 'bench', 'if fewer than 3 rocks are left spawn a rock', R(L('Ship', 'step', B('ifThen', { op: '<', value: 3 }), B('spawn', { object: 'Rock' }), B('endIf')))],

  // ---- compound sentences, and several ----
  ['bench', 'bench', 'when this is tapped add 1 to the score and play pop', R(L('Ship', 'tapSelf', B('addScore', { amount: 1 }), B('playSound', { sound: 'pop' })))],
  ['bench', 'bench', 'play pop, flash and explode', R(L('Ship', 'step', B('playSound'), B('flash'), B('burst')))],
  ['bench', 'bench', 'play pop then destroy it', R(L('Ship', 'step', B('playSound'), B('destroySelf')))],
  ['bench', 'bench', 'explode and destroy it', R(L('Ship', 'step', B('burst'), B('destroySelf')))],
  ['bench', 'bench', 'add 10 to the score, play pop and shake the screen', R(L('Ship', 'step', B('addScore', { amount: 10 }), B('playSound'), B('cameraShake')))],
  ['bench', 'bench', 'when this is tapped play pop. every 2 seconds spawn a rock.', R(L('Ship', 'tapSelf', B('playSound')), L('Ship', 'timer:2', B('spawn', { object: 'Rock' })))],
  ['bench', 'bench', 'when space is pressed jump and play pop. when it touches a coin add 10 to the score.', R(L('Ship', 'keyPress:Space', B('jump2d'), B('playSound')), L('Ship', 'collision:Coin', B('addScore', { amount: 10 })))],
  ['bench', 'bench', 'when it touches a rock lose a life and flash; when it touches a coin score a point', R(L('Ship', 'collision:Rock', B('addLives'), B('flash')), L('Ship', 'collision:Coin', B('addScore', { amount: 1 })))],
  // (two sentences for one event: one intent, in order)
  ['bench', 'bench', 'play pop. then explode.', R(L('Ship', 'step', B('playSound'), B('burst')))],
  ['bench', 'room', 'make the rock red and make the coin blue', R(E({ op: 'node.look', node: 'Rock', look: { color: '#ff0000' } }, { op: 'node.look', node: 'Coin' }))],

  // ---- which node, which event ----
  ['bench', 'bench', 'when the rock is tapped explode', R(L('Rock', 'tapSelf', B('burst')))],
  ['bench', 'bench', 'when the coin touches the player destroy it', R(L('Coin', 'collision:Player', B('destroySelf')))],
  ['bench', 'bench', 'when the rock touches the ship play hit', R(L('Rock', 'collision:Ship', B('playSound', { sound: 'hit' })))],
  ['bench', 'bench', 'when it touches a rock destroy the thing touched', R(L('Ship', 'collision:Rock', B('destroyOther')))],
  ['bench', 'ev:Rock:tapSelf', 'play pop', R(L('Rock', 'tapSelf', B('playSound')))],
  ['bench', 'ev:Rock:tapSelf', 'every 2 seconds flash', R(L('Rock', 'timer:2', B('flash')))],
  ['bench', 'room:Rock', 'when this is tapped play pop', R(L('Rock', 'tapSelf', B('playSound')))],
  ['bench', 'room:Rock', 'play pop', ASK(/when should it happen/i)],
  ['bench', 'ev:Rock', 'play pop', ASK(/when should it happen/i)],
  ['fleet', 'room', 'every 2 seconds play pop', ASK(/which node|which/i)],
  ['bench', 'asst:Rock', 'when it is tapped explode', R(L('Rock', 'tapSelf', B('burst')))],
  ['bench', 'asst:Coin', 'when it touches the player add 5 to the score', R(L('Coin', 'collision:Player', B('addScore', { amount: 5 })))],
  ['space', 'room', 'when the big rock is tapped explode', R(L('Big Rock', 'tapSelf', B('burst')))],
  ['space', 'ev:Coin:collision:Ship', 'add 1 to the score', R(L('Coin', 'collision:Ship', B('addScore', { amount: 1 })))],
  ['space', 'ev:Coin:collision:Ship', 'destroy it', R(L('Coin', 'collision:Ship', B('destroySelf')))],
  ['fleet', 'room', 'when the red ship is tapped play pop', R(L('Red Ship', 'tapSelf', B('playSound')))],
  ['fleet', 'room', 'when the ship is tapped play pop', ASK(/which/i, ['Red Ship', 'Blue Ship'])],
  ['fleet', 'room', 'make the ship red', ASK(/which/i, ['Red Ship', 'Blue Ship'])],
  ['fleet', 'room', 'make the blue ship red', R(E({ op: 'node.look', node: 'Blue Ship', look: { color: '#ff0000' } }))],
  ['fleet', 'ev:Rock:tapSelf', 'when the rock is tapped lose 1 hp', R(L('Rock', 'tapSelf', B('addVar', { amount: -1 })))],
  ['fleet', 'room', 'when the red ship touches the blue ship explode', R(L('Red Ship', 'collision:Blue Ship', B('burst')))],
  ['fleet', 'room', 'when the blue ship touches a rock lose 1 hp', R(L('Blue Ship', 'collision:Rock', B('addVar', { name: 'hp', amount: -1 })))],

  // ---- game logic or an editor change ----
  ['bench', 'asst:Rock', 'make it red', ASK(/game logic|editor|now|change/i)],
  ['bench', 'room', 'make the rock red', R(E({ op: 'node.look', node: 'Rock', look: { color: '#ff0000' } }))],
  ['bench', 'room:Rock', 'make it red', R(E({ op: 'node.look', node: 'Rock', look: { color: '#ff0000' } }))],
  ['bench', 'bench', 'make it red', R(L('Ship', 'step', B('setColor', { color: '#ff0000' })))],
  ['bench', 'ev:Rock:tapSelf', 'turn green', R(L('Rock', 'tapSelf', B('setColor')))],

  // ---- editor changes ----
  ['bench', 'room', 'make a node called Gem', R(E({ op: 'node.create', name: 'Gem' }))],
  ['bench', 'room', 'rename Ship to Hero', R(E({ op: 'node.rename', node: 'Ship', to: 'Hero' }))],
  ['bench', 'room', 'make the rock playable', R(E({ op: 'node.flag', node: 'Rock', flag: 'playable', value: true }))],
  ['bench', 'room', 'delete the node coin', R(E({ op: 'node.delete', node: 'Coin' }))],
  ['bench', 'room', 'make a room called Boss Fight', R(E({ op: 'room.ensure', name: 'Boss Fight' }))],
  ['bench', 'room:Ship', 'start hp at 5', R(E({ op: 'var.set', node: 'Ship', name: 'hp', value: 5 }))],
  ['bench', 'room', 'start gold at 100', R(E({ op: 'var.set', name: 'gold', value: 100 }))],
  ['bench', 'room', 'start with 5 lives', R(E({ op: 'setting.set', key: 'lives', value: 5 }))],
  ['bench', 'room', 'make the coin look like ⭐', R(E({ op: 'node.look', node: 'Coin', look: { emoji: '⭐' } }))],
  ['bench', 'room', 'colour the bullet blue', R(E({ op: 'node.look', node: 'Bullet' }))],
  ['bench', 'room:Rock', 'make it draggable', R(E({ op: 'behaviour.ensure', node: 'Rock', id: 'draggable' }))],
  ['bench', 'room', 'give the ship top-down movement at speed 6', R(E({ op: 'behaviour.ensure', node: 'Ship', id: 'topDown', settings: { speed: 6 } }))],
  ['bench', 'room:Coin', 'let it wander', R(E({ op: 'behaviour.ensure', node: 'Coin', id: 'wander' }))],
  ['bench', 'room:Rock', 'give it 30 hit points', R(E({ op: 'behaviour.ensure', node: 'Rock', id: 'health' }))],
  ['bench', 'room', 'win at 200 points', R(E({ op: 'rules.set', rules: { win: [{ kind: 'score', value: 200 }], lose: [] } }))],

  // ---- relative changes ----
  // (Ship: 🏃 Top-down movement at 4, Set speed 2 when created, Move toward at 2 and Move by random(1, 3) every frame -- code,
  // left as it is and said so -- and a speed variable at 3)
  ['space', 'room', 'make the ship twice as fast', R(E(
    { op: 'behaviour.ensure', node: 'Ship', id: 'topDown', settings: { speed: 8 } },
    { op: 'block.set', node: 'Ship', event: { type: 'create' }, at: 0, args: { h: 4 } },
    { op: 'block.set', node: 'Ship', event: { type: 'step' }, at: 0, args: { speed: 4 } },
    { op: 'var.set', node: 'Ship', name: 'speed', value: 6 },
  ))],
  ['space', 'room', 'make the ship faster', R(E(
    { op: 'behaviour.ensure', node: 'Ship', id: 'topDown', settings: { speed: 5 } },
    { op: 'block.set', node: 'Ship', at: 0, args: { h: 2.5 } }, { op: 'block.set', node: 'Ship', at: 0, args: { speed: 2.5 } },
    { op: 'var.set', name: 'speed', value: 3.75 },
  ))],
  ['space', 'room', 'make the ship half as fast', R(E(
    { op: 'behaviour.ensure', settings: { speed: 2 } }, { op: 'block.set', args: { h: 1 } }, { op: 'block.set', args: { speed: 1 } }, { op: 'var.set', value: 1.5 },
  ))],
  ['space', 'room', 'make the ship 3 times slower', R(E(
    { op: 'behaviour.ensure', settings: { speed: 1.33 } }, { op: 'block.set', args: { h: 0.67 } }, { op: 'block.set', args: { speed: 0.67 } }, { op: 'var.set', value: 1 },
  ))],
  ['space', 'room', 'double the speed of the ship', R(E(
    { op: 'behaviour.ensure', settings: { speed: 8 } }, { op: 'block.set', args: { h: 4 } }, { op: 'block.set', args: { speed: 4 } }, { op: 'var.set', value: 6 },
  ))],
  ['space', 'room:Ship', 'speed it up', R(E(
    { op: 'behaviour.ensure', settings: { speed: 5 } }, { op: 'block.set' }, { op: 'block.set' }, { op: 'var.set', value: 3.75 },
  ))],
  // (the Player's 🦘 Platformer has no speed set: its own default, 4, is doubled)
  ['space', 'room', 'make the player twice as fast', R(E({ op: 'behaviour.ensure', node: 'Player', id: 'platformer', settings: { speed: 8 } }))],
  ['space', 'room', 'make the big rock twice as big', R(E({ op: 'node.look', node: 'Big Rock', look: { w: 240, h: 200 } }))],
  ['space', 'room', 'make the rock twice as fast', NONE(/speed|fast|mov/i)],
  // 🦘 a jump made higher (its 🦘 Platformer's jump height, default 140) -- about the node named, whichever is picked
  ['space', 'room', 'make the player jump higher', R(E({ op: 'behaviour.ensure', node: 'Player', id: 'platformer', settings: { jump: 175 } }))],
  ['space', 'room', 'make the player jump twice as high', R(E({ op: 'behaviour.ensure', node: 'Player', id: 'platformer', settings: { jump: 280 } }))],
  ['space', 'room', 'make the player jump 50% lower', R(E({ op: 'behaviour.ensure', node: 'Player', id: 'platformer', settings: { jump: 70 } }))],
  ['space', 'room', 'make the rock jump higher', NONE(/jump/i)],

  // ---- custom commands ----
  ['bench', 'bench', 'patch up 7', R(L('Ship', 'step', B('addVar', { name: 'hp', amount: 7 }), B('flash', { seconds: 0.3 })))],
  ['bench', 'bench', 'patch me up by 3', R(L('Ship', 'step', B('addVar', { name: 'hp', amount: 3 }), B('flash')))],
  ['bench', 'bench', 'patch up', R(L('Ship', 'step', B('addVar', { name: 'hp', amount: 5 }), B('flash')))],
  ['bench', 'bench', 'when this is tapped patch up 3 and play pop', R(L('Ship', 'tapSelf', B('addVar', { amount: 3 }), B('flash'), B('playSound')))],
  ['bench', 'room', 'make the rock a boss', R(E({ op: 'node.look', node: 'Rock', look: { color: '#aa00ff', w: 120, h: 120 } }, { op: 'var.set', node: 'Rock', name: 'hp', value: 20 }))],
  ['bench', 'room', 'make the coin a boss with 50 hp', R(E({ op: 'node.look', node: 'Coin' }, { op: 'var.set', node: 'Coin', name: 'hp', value: 50 }))],
  ['bench', 'bench', 'zap everything', NONE()],

  // ---- words missed, nothing caught ----
  ['bench', 'bench', 'play pop loudly', RM(['loudly'], L('Ship', 'step', B('playSound', { sound: 'pop' })))],
  ['bench', 'bench', 'play pop and wobble a lot', RM(['wobble', 'lot'], L('Ship', 'step', B('playSound', { sound: 'pop' })))],
  ['bench', 'bench', 'please play pop', R(L('Ship', 'step', B('playSound', { sound: 'pop' })))],
  // (a condition not understood: its words are said missed, "if" among them -- never an If on a guess)
  ['bench', 'bench', 'if the moon is blue destroy it', RM(['if', 'moon', 'blue'], L('Ship', 'step', B('destroySelf')))],
  ['bench', 'bench', 'blorp the flimflam', NONE()],
  ['bench', 'bench', '', NONE()],
  ['bench', 'bench', 'the and of to', NONE()],
  ['bench', 'bench', 'play the banjo', NONE()],
  ['bench', 'bench', '🤷', NONE()],
];

// ---------------- run the corpus ----------------
const PACKS: VocabPack[] = [FIXTURE_PACK];
/** Every reading an answer holds (a question's too). */
const readingsOf = (a: SayAnswer): SayReading[] => (a.kind === 'readings' ? a.readings : a.kind === 'ask' ? a.options.map((o) => o.reading) : []);
const shapeKey = (r: SayReading) => JSON.stringify(r.intents);

/** Every reading's changes pass checkOps, and no two readings of an answer are the same. */
function checkReadings(name: string, p: Project, a: SayAnswer): void {
  const rs = readingsOf(a);
  for (const r of rs) {
    const res = checkOps(p, readingOps(r), { room: 'r1' });
    check(`${name}: its changes pass checkOps`, res.ok, res.ok ? '' : `${res.problem} -- ${r.intents.map(shortIntent).join(' + ')}`);
  }
  check(`${name}: its readings are distinct`, new Set(rs.map(shapeKey)).size === rs.length, rs.map((r) => r.intents.map(shortIntent).join(' + ')).join(' / '));
}

const counts: Record<string, number> = {};
for (const [g, h, text, want] of C) {
  const p = GAMES[g]();
  const name = `“${text}” (${g}, ${h})`;
  let a: SayAnswer;
  try { a = say(text, p, PACKS, { here: hereOf(p, h), commands: COMMANDS }); } catch (err) { check(name, false, `threw: ${(err as Error).stack}`); continue; }
  const why = answerWhy(p, a, want);
  check(name, !why, `${why}\n       ${shortAnswer(a)}`);
  if (VERBOSE && !why) console.log(`✓ ${name}\n       ${shortAnswer(a)}`);
  checkReadings(name, p, a);
  counts[want.t] = (counts[want.t] ?? 0) + 1;
}

// ---- said back, and used: a reading says what it understood and which entries it used ----
{
  const p = benchGame();
  const a = say('when this is tapped add 1 to the score and play pop', p, PACKS, { here: BENCH_HERE });
  const r = a.kind === 'readings' ? a.readings[0] : null;
  check('a reading is said back plainly', !!r && /tapped/i.test(r.said) && /score/i.test(r.said) && /pop/i.test(r.said), r?.said);
  check('a reading names the entries it used', !!r && r.used.includes('fixture/event/tapSelf/1') && r.used.includes('fixture/block/addScore/1') && r.used.includes('fixture/block/playSound/1'), r?.used.join(' '));
  check('every word used, nothing guessed: sure is 1', !!r && r.sure === 1, String(r?.sure));
  const b = say('play pop loudly', p, PACKS, { here: BENCH_HERE });
  const rb = b.kind === 'readings' ? b.readings[0] : null;
  check('words missed: less sure', !!rb && rb.sure < 1, String(rb?.sure));
  // max readings
  const many = say('make it red', p, PACKS, { here: { where: 'assistant', lastNode: 'o-rock' }, max: 1 });
  check('max: 1 gives one option at most', many.kind !== 'readings' || many.readings.length <= 1);
  const three = say('show message hi', p, PACKS, { here: BENCH_HERE });
  check('readings: never more than 3 by default', three.kind !== 'readings' || three.readings.length <= 3);
}

// ---- a relative change says what it changed, and what it left (code) ----
{
  const a = say('make the ship twice as fast', spaceGame(), PACKS, { here: { where: 'room' } });
  const r = a.kind === 'readings' ? a.readings[0] : null;
  check('a relative change says what it changed', !!r && /4 → 8/.test(r.said) && /speed/.test(r.said), r?.said);
  check('a relative change says what it left as it is (a box of code)', !!r && /random\(1, 3\)/.test(r.said) && /left as it is/.test(r.said), r?.said);
  const n = say('make the rock twice as fast', spaceGame(), PACKS, { here: { where: 'room' } });
  check('nothing speed-like: an honest none, naming the node', n.kind === 'none' && /Rock/.test(n.hint), n.kind === 'none' ? n.hint : n.kind);
}

// ---- a node told to make more of itself, again and again: said, and unsure (so it's shown, not made) ----
{
  const p = benchGame();
  const rock = p.objects.find((o) => o.name === 'Rock')!;
  const a = say('every 6 seconds create a rock at a random spot', p, PACKS, { here: { where: 'events', node: rock.id } });
  const r = a.kind === 'readings' ? a.readings[0] : null;
  check('a node spawning itself every few seconds is warned of, and unsure', !!r && r.sure <= 0.5 && /make more of itself/.test(r.said), r ? `${r.sure} ${r.said}` : JSON.stringify(a).slice(0, 200));
  const ship = p.objects.find((o) => o.name === 'Ship')!;
  const b = say('every 6 seconds create a rock at a random spot', p, PACKS, { here: { where: 'events', node: ship.id } });
  const rb = b.kind === 'readings' ? b.readings[0] : null;
  check('…another node spawning it is not', !!rb && rb.sure === 1 && !/make more of itself/.test(rb.said), rb ? `${rb.sure} ${rb.said}` : '');
}

// ---- readingOps: logic → event.ensure + block.add each; edit → its ops ----
{
  const p = benchGame();
  const a = say('when this is tapped add 1 to the score and play pop', p, PACKS, { here: BENCH_HERE });
  const ops = a.kind === 'readings' ? readingOps(a.readings[0]) : [];
  check('readingOps: a logic intent is event.ensure, then block.add for each block', ops.length === 3 && ops[0].op === 'event.ensure' && ops[1].op === 'block.add' && ops[2].op === 'block.add'
    && (ops[0] as { node: { id?: string } }).node.id === 'o-ship' && (ops[0] as { event: { type: string } }).event.type === 'tapSelf'
    && (ops[1] as { block: string }).block === 'addScore' && (ops[2] as { block: string }).block === 'playSound', JSON.stringify(ops));
  const e = say('make the rock red', p, PACKS, { here: { where: 'room' } });
  const eo = e.kind === 'readings' ? readingOps(e.readings[0]) : [];
  check('readingOps: an edit intent is its ops', eo.length === 1 && eo[0].op === 'node.look', JSON.stringify(eo));
}

// ---------------- the fixture pack: well formed, and its own tests (as the lead's bench runs them) ----------------
{
  const problems = checkPack(FIXTURE_PACK);
  check('the fixture pack passes checkPack', !problems.length, problems.join('\n     '));
  const big = bigPack();
  const bp = checkPack(big);
  check('the big made-up pack passes checkPack', !bp.length, bp.slice(0, 5).join('\n     '));
  check('the big made-up pack has 1,500 entries', big.entries.length === 1500);
  for (const e of FIXTURE_PACK.entries as WordEntry[]) {
    for (const t of e.tests ?? []) {
      const p = benchGame();
      const a = say(t.say, p, PACKS, { here: BENCH_HERE });
      const best = a.kind === 'readings' ? a.readings[0] : a.kind === 'ask' ? a.options[0]?.reading : undefined;
      let why: string | null = best ? null : `nothing caught`;
      if (best) {
        const m = t.make;
        const blocks = best.intents.flatMap((i) => (i.kind === 'logic' ? i.actions : [])) as Action[];
        const ops = best.intents.flatMap((i) => (i.kind === 'edit' ? i.ops : [])) as Op[];
        if (m.kind === 'block') why = blocks.some((x) => x.block === m.id && Object.entries(m.args ?? {}).every(([k, v]) => holds(p, x.args[k], v))) ? null : `blocks ${JSON.stringify(blocks)}`;
        else if (m.kind === 'event') why = best.intents.some((i) => i.kind === 'logic' && i.event.type === m.type && (m.param === undefined || same(i.event.param, m.param))) ? null : `intents ${best.intents.map(shortIntent).join(' + ')}`;
        else if (m.kind === 'behaviour') why = ops.some((o) => o.op === 'behaviour.ensure' && o.id === m.id) ? null : `ops ${JSON.stringify(ops)}`;
        else if (m.kind === 'op') why = ops.some((o) => holds(p, o, m.fields ?? {})) ? null : `ops ${JSON.stringify(ops)}`;
        if (!why) { const res = checkOps(p, readingOps(best), { room: 'r1' }); if (!res.ok) why = `refused: ${res.problem}`; }
      }
      check(`fixture test ${e.id}: “${t.say}”`, !why, why ?? '');
    }
  }
}

// ---------------- properties ----------------
// A small seeded random (the same salads every run).
let seed = 12345;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
{
  const p0 = benchGame();
  const world = sayWorldOf(p0);
  const vocab = Array.from(new Set((FIXTURE_PACK.entries as WordEntry[]).flatMap((e) => e.phrases.join(' ').replace(/[[\](){}|]/g, ' ').split(/\s+/)).filter(Boolean)));
  const extra = ['ship', 'rock', 'coin', 'Player', 'pop', 'hit', 'menu', 'level', '2', '3', '25', '-1', 'half', 'twice', 'and', 'then', 'if', 'else', 'otherwise', 'when',
    'it', 'me', 'the', ',', '.', ';', '"hi"', '%', '50%', '+', '<', '>=', '!', 'Player.hp', 'self.x', '🚀', '⭐', 'red', '#ff00ff', 'banana', 'zorp', 'unless', 'not', 'every', 'seconds', 'random'];
  const words = [...vocab, ...extra];
  const nodeNames = new Set(p0.objects.map((o) => o.name.toLowerCase()));
  const soundNames = new Set((p0.assets ?? []).map((x) => x.name.toLowerCase()));
  const roomNames = new Set((p0.rooms ?? []).map((r) => r.name.toLowerCase()));
  const nodeIds = new Set(p0.objects.map((o) => o.id));
  const heres: Here[] = [BENCH_HERE, { where: 'room', room: 'r1' }, { where: 'room', node: 'o-rock', room: 'r1' }, { where: 'assistant', lastNode: 'o-coin' }, { where: 'events', node: 'o-coin' }];
  let threw = 0, badName = 0, badChange = 0, salads = 0;
  const firstBad: string[] = [];
  const nameOk = (ref: unknown): boolean => {
    if (!ref || typeof ref !== 'object') return true;
    const r = ref as { id?: string; name?: string };
    return (r.id !== undefined && nodeIds.has(r.id)) || (r.name !== undefined && nodeNames.has(r.name.toLowerCase()));
  };
  for (let i = 0; i < 1000; i++) {
    const n = 1 + Math.floor(rand() * 9);
    const text = Array.from({ length: n }, () => pick(words)).join(' ');
    const p = benchGame();
    salads++;
    let a: SayAnswer;
    try { a = say(text, p, [FIXTURE_PACK], { here: pick(heres), commands: COMMANDS }); } catch (err) { threw++; if (firstBad.length < 5) firstBad.push(`threw on “${text}”: ${(err as Error).message}`); continue; }
    for (const r of readingsOf(a)) {
      for (const it of r.intents) {
        if (it.kind === 'logic') {
          if (!nodeIds.has(it.node)) { badName++; firstBad.push(`“${text}”: logic on ${it.node}`); }
          for (const act of it.actions) {
            const args = act.args as Record<string, unknown>;
            if (typeof args.object === 'string' && args.object && !nodeNames.has(args.object.toLowerCase())) { badName++; if (firstBad.length < 5) firstBad.push(`“${text}”: ${act.block} object ${args.object}`); }
            if (typeof args.sound === 'string' && args.sound && !soundNames.has(args.sound.toLowerCase())) { badName++; if (firstBad.length < 5) firstBad.push(`“${text}”: ${act.block} sound ${args.sound}`); }
            if (typeof args.room === 'string' && args.room && !roomNames.has(args.room.toLowerCase())) { badName++; if (firstBad.length < 5) firstBad.push(`“${text}”: ${act.block} room ${args.room}`); }
          }
          if (it.event.type === 'collision' && it.event.param && !nodeNames.has(String(it.event.param).toLowerCase())) { badName++; if (firstBad.length < 5) firstBad.push(`“${text}”: collision with ${it.event.param}`); }
        } else {
          for (const op of it.ops) {
            // (a node, room or name being MADE is new by right: node.create, room.ensure, node.rename's `to`)
            if (op.op === 'node.create' || op.op === 'room.ensure') continue;
            if ('node' in op && !nameOk((op as { node?: unknown }).node)) { badName++; if (firstBad.length < 5) firstBad.push(`“${text}”: ${op.op} on ${JSON.stringify((op as { node?: unknown }).node)}`); }
          }
        }
      }
      const res = checkOps(p, readingOps(r), { room: 'r1' });
      if (!res.ok) { badChange++; if (firstBad.length < 5) firstBad.push(`“${text}”: refused: ${res.problem}`); }
    }
  }
  check(`1,000 random word salads: none throws`, threw === 0, firstBad.join('\n     '));
  check(`1,000 random word salads: no reading names a node, sound or room the game hasn't`, badName === 0, firstBad.join('\n     '));
  check(`1,000 random word salads: every reading's changes pass checkOps`, badChange === 0, firstBad.join('\n     '));
  check('1,000 salads were said', salads === 1000);
  // what Say it knows about a game
  check('sayWorldOf: the game’s nodes, copies, sounds, rooms and variables', world.nodes.length === 5 && world.copies.some((c) => c.id === 'Ship1' && c.node.id === 'o-ship')
    && world.sounds.some((x) => x.name === 'pop') && world.rooms.some((x) => x.name === 'Level 2') && world.vars.some((v) => v.name === 'gold' && v.global) && world.vars.some((v) => v.name === 'hp'));
  const sw = sayWorldOf(spaceGame());
  check('sayWorldOf: a sound is said without its file type ("Big Boom.mp3" is "big boom")', sw.sounds.some((x) => x.name === 'Big Boom.mp3' && x.words.join(' ') === 'big boom'), JSON.stringify(sw.sounds));
}

// ---------------- timing ----------------
function time(label: string, packs: VocabPack[], sentences: string[], rounds: number): { median: number; p95: number; most: number; first: number } {
  const p = benchGame();
  const t0 = performance.now();
  say(sentences[0], p, packs, { here: BENCH_HERE, commands: COMMANDS });
  const first = performance.now() - t0;
  const times: number[] = [];
  for (let k = 0; k < rounds; k++) for (const s of sentences) {
    const t = performance.now();
    say(s, p, packs, { here: BENCH_HERE, commands: COMMANDS });
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  const r = { median: times[Math.floor(times.length / 2)], p95: times[Math.floor(times.length * 0.95)], most: times[times.length - 1], first };
  console.log(`⏱  ${label}: first (index made) ${r.first.toFixed(1)} ms; then median ${r.median.toFixed(2)} ms, 95% under ${r.p95.toFixed(2)} ms, slowest ${r.most.toFixed(2)} ms (${times.length} sentences)`);
  return r;
}
{
  const sentences = C.map((c) => c[2]).filter((s) => s.trim());
  const a = time('the fixture pack', [FIXTURE_PACK], sentences, 2);
  const big = bigPack();
  const b = time('with 1,500 made-up entries', [FIXTURE_PACK, big], sentences, 2);
  // GAME TUNING bounds: generous (a slow build machine), to catch a parser gone quadratic, not to time a phone.
  check('timing: a sentence reads in a few ms (median under 5 ms, with 1,500 entries)', b.median < 5, `${b.median.toFixed(2)} ms`);
  check('timing: 95% of sentences under 50 ms with 1,500 entries', b.p95 < 50, `${b.p95.toFixed(2)} ms`);
  check('timing: none over 300 ms with 1,500 entries', b.most < 300, `${b.most.toFixed(2)} ms`);
  check('timing: the index of 1,500 entries is made in under 1.5 s', b.first < 1500, `${b.first.toFixed(0)} ms`);
  check('timing: the fixture pack alone, median under 3 ms', a.median < 3, `${a.median.toFixed(2)} ms`);
  // the built-in packs (Native, Beginner English...), as a smoke test: they read, and quickly
  const real = BUILT_IN_PACKS as VocabPack[];
  const c = time('the built-in packs', real, ['when this is tapped add 1 to the score and play pop', 'make the rock red', 'if hp is below 1 destroy it', 'every 2 seconds spawn a rock', 'go to level 2'], 5);
  check('timing: the built-in packs, median under 5 ms', c.median < 5, `${c.median.toFixed(2)} ms`);
  const s = say('when this is tapped add 1 to the score and play pop', benchGame(), real, { here: BENCH_HERE });
  check('the built-in packs: a plain sentence reads', s.kind === 'readings' && s.readings[0].intents.length === 1 && s.readings[0].intents[0].kind === 'logic', shortAnswer(s));
}

// ---------------- the end ----------------
const total = passed + failures.length;
console.log(`(corpus: ${C.length} sentences -- ${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ')})`);
if (failures.length) {
  console.log(failures.slice(0, VERBOSE ? failures.length : 40).join('\n'));
  if (!VERBOSE && failures.length > 40) console.log(`… ${failures.length - 40} more (VERBOSE=1)`);
  console.log(`\n💬 say: ${failures.length} failed, ${passed} passed (${total} tests)`);
  process.exit(1);
}
console.log(`💬 say: all ${total} tests passed`);
