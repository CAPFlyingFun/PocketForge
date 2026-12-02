// workflows/defs/spawner.ts
// ------------------------------------------------------------
// 🌀 SPAWNER: "make rocks fall from the top every 2 seconds", "spawn enemies at the edges" -- what comes, where it
// comes (along the top edge, at any edge, at one spot, or round a node such as the player), how often, how many at
// most, and how it moves once it's there.
//
// What it makes:
//   🌀 "{what} Spawner"   a node that isn't drawn, put in the room once (one spawner for each thing that comes, so
//                         rocks and enemies can each have their own):
//                         ✨ When created: ⏲ Start timer "spawn" (it starts again by itself)
//                         ⏲ When timer "spawn" runs out: Only continue if there are fewer than {most} {what}
//                         (then, for an edge or round a node, where it comes is picked), Create {what} there
//   🪨 "{what}"          ✨ When created: Set direction and speed (and gravity) by how it moves -- or 🎯 Follow &
//                         attack, coming at the player; 🚪 When it leaves the screen: Destroy this (so the most at
//                         once is room for new ones, not things fallen out of sight)
//
// Run again with other answers: the timer, the most, where and how it moves are set where they are -- the one
// Create block, the one Set direction block -- and a way of moving not picked is taken off (🎯 only if it's there).
// Round a node, the spawner keeps the node's name and the distance as its own variables (around, reach), so the
// code never has a name typed into it.
// ------------------------------------------------------------
import type { Op } from '../../ops/types';
import type { WorkflowDef } from '../types';
import { filledNumber } from '../engine';

const W = { name: '{what}' };
const S = { name: '{what} Spawner' };
/** The spawner's timer event, where each one is made. */
const DONE = { type: 'timerDone', param: 'spawn' } as const;
/** Where the spawner itself is put (it isn't drawn: anywhere does), in a room 800 by 400. */
const SPAWNER_AT: [number, number][] = [[400, 20]];
/**
 * GAME TUNING: a made thing is put with its top left there, so its middle is about where it was meant to come -- 20 px
 * is half of a new node's 40.
 */
const HALF = 20;

/**
 * The spawner itself (made if there's none, put in the room once): every part that gives it a block starts with this,
 * so a part done on its own (🎓 "do this part for me", 🤝 parts coming as they're answered) has it there.
 */
const SPAWNER: Op[] = [
  { op: 'node.ensure', name: '{what} Spawner', look: { shape: 'none' } },
  { op: 'copy.ensure', node: S, count: 1, at: SPAWNER_AT },
];
/** The one Create block of the spawner's timer, its place by where things come (x, y: code). */
const spawnAt = (x: string, y: string): Op => ({ op: 'block.add', node: S, event: DONE, block: 'spawn', args: { object: '{what}', x, y }, ensure: { match: ['object'] } });
/** How a made one moves, set on its "When created": its direction and speed, and its gravity. */
const moves = (dir: string, speed: string, gravity: number | string): Op[] => [
  { op: 'block.add', node: W, event: { type: 'create' }, block: 'setDirSpeed', args: { dir, speed }, ensure: {} },
  { op: 'block.add', node: W, event: { type: 'create' }, block: 'gravity', args: { g: gravity }, ensure: {} },
];
/** 🎯 Coming at the player is Follow & attack's: taken off for every other way (only if it's there). */
const notChasing: Op = { op: 'behaviour.remove', node: W, id: 'followAttack' };
/** GAME TUNING: falling, the pull down a frame (px a frame, each frame) -- a rock that drops, not a feather. */
const FALL_GRAVITY = 0.15;

export const spawner: WorkflowDef = {
  id: 'pf.spawner',
  name: 'Spawner',
  icon: '🌀',
  version: 1,
  what: 'Things that keep coming -- rocks falling from the top, enemies at the edges -- every few seconds, never more than so many at once.',
  words: 'spawn spawns spawner spawning spawned respawn appear appears keep coming more and more every seconds wave waves rain falling fall falls drop from the top edges edge random rocks asteroids meteors generate generator endless',
  steps: [
    {
      id: 'what', ask: 'What keeps coming?', kind: 'node', from: 'notPlayable', allowNew: true, default: 'Rock',
      teach: { feature: 'new-object', how: 'Pick the node in Assets › 🔷 Nodes — or ＋ make one (🪨).' },
    },
    {
      id: 'where', ask: 'Where does a {what} come?', kind: 'choice', default: 'top',
      options: [
        { value: 'top', label: 'along the top, anywhere across it', icon: '⬇️' },
        { value: 'edges', label: 'at any edge of the room', icon: '🔲' },
        { value: 'point', label: 'at one spot', icon: '📍' },
        { value: 'around', label: 'round a node (near the player)', icon: '🎯' },
      ],
      teach: { feature: 'spawn', how: '{what} Spawner’s ⏲ When timer “spawn” runs out › Create {what} at x … y … (random(…) picks a place).' },
    },
    {
      id: 'px', ask: 'How far across? (px from the left)', kind: 'number', default: 400, min: -10000, max: 100000, when: { step: 'where', is: 'point' },
      teach: { feature: 'spawn', how: 'Create {what} at x: the spot’s x (the room is as wide as Game tab › 🎮 Game & screen says).' },
    },
    {
      id: 'py', ask: 'How far down? (px from the top)', kind: 'number', default: 60, min: -10000, max: 100000, when: { step: 'where', is: 'point' },
      teach: { feature: 'spawn', how: 'Create {what} at y: the spot’s y.' },
    },
    {
      id: 'around', ask: 'Round which node?', kind: 'node', from: 'nodes', default: '', when: { step: 'where', is: 'around' },
      options: [{ value: '', label: 'the player (whoever you control)', icon: '🎮' }],
      teach: { feature: 'variables', how: '{what} Spawner’s variable around (Node tab › 📦 Variables): a node’s name, or blank for the player.' },
    },
    {
      id: 'reach', ask: 'How far from it? (px)', kind: 'number', default: 220, min: 0, max: 5000, when: { step: 'where', is: 'around' },
      teach: { feature: 'variables', how: '{what} Spawner’s variable reach.' },
    },
    {
      id: 'every', ask: 'A new {what} every how many seconds?', kind: 'number', default: 2, min: 0.1, max: 600,
      teach: { feature: 'timers', how: '{what} Spawner’s ✨ When created › ⏲ Start timer “spawn” for … s (it starts again).' },
    },
    {
      id: 'most', ask: 'How many {what}s at once, at most?', kind: 'number', default: 8, min: 1, max: 200,
      teach: { feature: 'spawn', how: 'Only continue if there are fewer than … {what}, before Create {what}.' },
    },
    {
      id: 'move', ask: 'How does a {what} move once it’s there?', kind: 'choice', default: 'fall',
      options: [
        { value: 'fall', label: 'it falls, faster and faster', icon: '🪨' },
        { value: 'down', label: 'it moves straight down', icon: '⬇️' },
        { value: 'in', label: 'it moves into the room (to its middle)', icon: '➡️' },
        { value: 'toward', label: 'it comes at the player (or a node)', icon: '🎯' },
        { value: 'random', label: 'it moves off any way', icon: '🔀' },
        { value: 'still', label: 'it stays where it comes', icon: '⏸' },
      ],
      teach: { feature: 'blocks', how: '{what}’s ✨ When created › Set direction … speed … and Set gravity (or 🧲 🎯 Follow & attack to come at the player).' },
    },
    {
      id: 'speed', ask: 'How fast? (px a frame)', kind: 'number', default: 3, min: 0.1, max: 40, when: { step: 'move', isNot: 'still' },
      teach: { feature: 'blocks', how: 'The speed in {what}’s Set direction … speed … (🎯 Follow & attack › Chases at).' },
    },
    {
      id: 'target', ask: 'What does a {what} come at?', kind: 'node', from: 'nodes', default: '', when: { step: 'move', is: 'toward' },
      options: [{ value: '', label: 'the player (whoever you control)', icon: '🎮' }],
      teach: { feature: 'bh-follow-attack', how: '🎯 Follow & attack’s card › Chases (blank: the one the player controls).' },
    },
  ],
  makes: [
    {
      kind: 'ops', title: '{what}: what keeps coming',
      teach: { feature: 'new-object', how: 'Make the node (＋ in Assets) and give it a look.' },
      ops: [{ op: 'node.ensure', name: '{what}', look: { emoji: '🪨' } }],
    },
    {
      kind: 'ops', title: 'A {what} Spawner makes one every {every} s, up to {most} at once',
      teach: { feature: 'timers', how: 'Make a node {what} Spawner (its look: none), ➕ Place it; ✨ When created › ⏲ Start timer “spawn” for {every} s (it starts again); ⏲ When timer “spawn” runs out › Only continue if there are fewer than {most} {what}.' },
      ops: [
        { op: 'node.ensure', name: '{what}', look: { emoji: '🪨' } },
        ...SPAWNER,
        { op: 'block.add', node: S, event: { type: 'create' }, block: 'timerStart', args: { name: 'spawn', seconds: '{every}', repeat: 'repeat', whose: 'mine', offline: 'no' }, ensure: { match: ['name'] } },
        // (first in its event, whenever it's made: nothing is made past the most)
        { op: 'block.add', node: S, event: DONE, block: 'capCopies', args: { n: '{most}', object: '{what}' }, at: 0, ensure: { match: ['object'] } },
      ],
    },
    {
      kind: 'ops', title: 'Each {what} comes along the top', when: { step: 'where', is: 'top' },
      teach: { feature: 'spawn', how: 'Create {what} at x random(0, game.width - 40), y 0.' },
      ops: [...SPAWNER, spawnAt('random(0, game.width - 40)', '0')],
    },
    {
      kind: 'ops', title: 'Each {what} comes at an edge of the room', when: { step: 'where', is: 'edges' },
      teach: { feature: 'spawn', how: 'Set side of me to irandom(0, 3) (0 top, 1 right, 2 bottom, 3 left), then Create {what} along that edge.' },
      ops: [
        ...SPAWNER,
        { op: 'block.add', node: S, event: DONE, block: 'setVar', args: { name: 'side', of: '', value: 'irandom(0, 3)' }, at: 1, ensure: { match: ['name'] } },
        spawnAt('side === 1 ? game.width - 40 : side === 3 ? 0 : random(0, game.width - 40)', 'side === 0 ? 0 : side === 2 ? game.height - 40 : random(0, game.height - 40)'),
      ],
    },
    {
      kind: 'ops', title: 'Each {what} comes at {px}, {py}', when: { step: 'where', is: 'point' },
      teach: { feature: 'spawn', how: 'Create {what} at x {px} - 20, y {py} - 20 (its middle on the spot).' },
      ops: [...SPAWNER, spawnAt(`{px} - ${HALF}`, `{py} - ${HALF}`)],
    },
    {
      kind: 'ops', title: 'Each {what} comes {reach} px from {around}', when: { step: 'where', is: 'around' },
      teach: { feature: 'spawn', how: '{what} Spawner’s variables around ({around}) and reach ({reach}); Set ang of me to random(0, Math.PI * 2), then Create {what} that far from the nearest one.' },
      ops: [
        ...SPAWNER,
        { op: 'var.set', node: S, name: 'around', value: '{around}' },
        { op: 'var.set', node: S, name: 'reach', value: filledNumber('{reach}') },
        { op: 'block.add', node: S, event: DONE, block: 'setVar', args: { name: 'ang', of: '', value: 'random(0, Math.PI * 2)' }, at: 1, ensure: { match: ['name'] } },
        // (the one it comes round: the nearest of the node named, or -- blank -- the one the player controls; none: the spawner)
        spawnAt(
          `((around ? game.nearest(around, self) : game.controlled) || self).cx + Math.cos(ang) * reach - ${HALF}`,
          `((around ? game.nearest(around, self) : game.controlled) || self).cy - Math.sin(ang) * reach - ${HALF}`,
        ),
      ],
    },
    {
      kind: 'ops', title: 'A {what} gone off the screen is gone (room for a new one)',
      teach: { feature: 'events', how: '{what}’s 🚪 When it leaves the screen › Destroy this.' },
      ops: [{ op: 'block.add', node: W, event: { type: 'offscreen' }, block: 'destroySelf', args: {}, ensure: {} }],
    },
    {
      kind: 'ops', title: 'A {what} falls, faster and faster', when: { step: 'move', is: 'fall' },
      teach: { feature: 'blocks', how: `{what}’s ✨ When created › Set direction 270° speed {speed}, Set gravity ${FALL_GRAVITY}.` },
      ops: [...moves('270', '{speed}', FALL_GRAVITY), notChasing],
    },
    {
      kind: 'ops', title: 'A {what} moves straight down at {speed}', when: { step: 'move', is: 'down' },
      teach: { feature: 'blocks', how: '{what}’s ✨ When created › Set direction 270° speed {speed}, Set gravity 0.' },
      ops: [...moves('270', '{speed}', 0), notChasing],
    },
    {
      kind: 'ops', title: 'A {what} moves into the room at {speed}', when: { step: 'move', is: 'in' },
      teach: { feature: 'blocks', how: '{what}’s ✨ When created › Set direction point_direction(self.cx, self.cy, game.width / 2, game.height / 2) speed {speed}.' },
      ops: [...moves('point_direction(self.cx, self.cy, game.width / 2, game.height / 2)', '{speed}', 0), notChasing],
    },
    {
      kind: 'ops', title: 'A {what} moves off any way at {speed}', when: { step: 'move', is: 'random' },
      teach: { feature: 'blocks', how: '{what}’s ✨ When created › Set direction random(0, 360) speed {speed}.' },
      ops: [...moves('random(0, 360)', '{speed}', 0), notChasing],
    },
    {
      kind: 'ops', title: 'A {what} stays where it comes', when: { step: 'move', is: 'still' },
      teach: { feature: 'blocks', how: '{what}’s ✨ When created › Set direction 0° speed 0, Set gravity 0.' },
      ops: [...moves('0', '0', 0), notChasing],
    },
    {
      kind: 'ops', title: 'A {what} comes at {target} at {speed}', when: { step: 'move', is: 'toward' },
      teach: { feature: 'bh-follow-attack', how: '{what}: 🧲 Behaviours › ＋ 🎯 Follow & attack (Chases {target}, Chases at {speed}, Sees it from far, no going round walls).' },
      // (it sees from anywhere and never gives up: a thing that comes in at an edge is always on its way; going round
      // walls is left off -- a path for each of many is a phone's whole frame)
      ops: [...moves('0', '0', 0), { op: 'behaviour.ensure', node: W, id: 'followAttack', settings: { target: '{target}', speed: '{speed}', sight: 5000, lose: 5000, round: false } }],
    },
  ],
  checks: [
    { kind: 'node', node: '{what}', text: '{what} is in the game' },
    { kind: 'placed', node: '{what} Spawner', text: 'The {what} Spawner is in the room' },
    { kind: 'event', node: '{what} Spawner', event: { type: 'timerDone', param: 'spawn' }, text: 'A {what} comes every {every} s, up to {most} at once' },
    { kind: 'behaviour', node: '{what}', id: 'followAttack', text: 'A {what} comes at {target}' },
  ],
};
