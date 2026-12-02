// workflows/defs/resource-collection.ts
// ------------------------------------------------------------
// 🐜 RESOURCE COLLECTION -- the ant and the plant: workers go to a resource, take a piece of it (or the whole thing),
// carry it home, and the count goes up; then back for more. All in blocks, as the 🐜 Ant Trail sample does it:
//   ✨ When created                  🔀 Go to state "search"
//   🔁 Every frame in state search   to the nearest resource (🧭 round the walls), facing the way; (the whole thing)
//                                    pick it up when near, and carry it → state "carry"
//   💥 When touching the resource    (a piece) a piece of it is made in its jaws and picked up → state "carry"
//   🔁 Every frame in state carry    home (round the walls); there: back to "search" and, carrying something, deliver it (gone) and
//                                    add to the 🌐 count
//   🔁 Every frame (home)            the count at the top of the screen
// WHAT A WORKER TAKES is its own variable `takes` ("piece" or "whole"), read by the blocks: so "take the whole plant"
// is the same workflow run again -- only the variable (and the speed, the count…) changes, no block is added twice.
// ------------------------------------------------------------
import type { WorkflowDef } from '../types';
import { filledNumber } from '../engine';

/** A block of the worker's (repeat-safe: found by its kind -- and these boxes -- if it's there). */
const W = { name: '{worker}' };
const SEARCH = { type: 'stateStep', param: 'search' };
const CARRY = { type: 'stateStep', param: 'carry' };
const TOUCH = { type: 'collision', param: '{resource}' };
/** Where things go in a room 800 by 400: home on the left, the resource on the right, workers by home. */
const WORKERS: [number, number][] = [[200, 170], [215, 240], [180, 300], [235, 130], [250, 200], [200, 100], [260, 290], [170, 230]];
const RESOURCES: [number, number][] = [[620, 100], [690, 290], [540, 210]];

export const resourceCollection: WorkflowDef = {
  id: 'pf.resource-collection',
  name: 'Resource collection',
  icon: '🐜',
  version: 1,
  what: 'Workers fetch a resource home -- a piece at a time or the whole thing -- and the count goes up: the ant and the plant.',
  words: 'resource resources collect collecting gather gathering harvest harvesting fetch carry carries carrying bring home food forage forager worker workers ant ants plant plants leaf leaves nest anthill colony bee bees honey hive farm mine miner wood gold deliver delivery count trip',
  steps: [
    {
      id: 'worker', ask: 'Who does the collecting?', kind: 'node', from: 'notPlayable', allowNew: true, default: 'Ant',
      teach: { feature: 'new-object', how: 'Pick the node in Assets › 🔷 Nodes — or ＋ make one (🐜).' },
    },
    {
      id: 'resource', ask: 'What does {worker} collect from?', notPlayer: true, kind: 'node', from: 'nodes', allowNew: true, default: 'Plant',
      teach: { feature: 'new-object', how: 'Pick the node (🌿) — or ＋ make one and ➕ Place a few.' },
    },
    {
      id: 'home', ask: 'Where does {worker} take it home to?', kind: 'node', from: 'nodes', allowNew: true, default: 'Nest',
      teach: { feature: 'new-object', how: 'Pick the node (🪹) — or ＋ make one and ➕ Place it.' },
    },
    {
      id: 'take', ask: 'Does {worker} take a piece of {resource}, or the whole {resource}?', kind: 'choice', default: 'piece',
      options: [
        { value: 'piece', label: 'a piece (the {resource} stays)', icon: '🍃' },
        { value: 'whole', label: 'the whole {resource}', icon: '🌿' },
      ],
      teach: { feature: 'variables', how: '{worker}’s variable takes (Node tab › 📦 Variables): piece or whole — its blocks read it.' },
    },
    {
      id: 'piece', ask: 'What’s a piece of {resource} called?', notPlayer: true, kind: 'node', from: 'nodes', allowNew: true, default: 'Leaf', when: { step: 'take', is: 'piece' },
      teach: { feature: 'new-object', how: 'Make a small node for it (＋ in Assets, 🍃): one is made each time a piece is bitten off.' },
    },
    {
      id: 'perTrip', ask: 'How much does each trip bring home?', kind: 'number', default: 1, min: 1, max: 10000,
      teach: { feature: 'blocks', how: 'In {worker}’s 🔀 state carry event: the Add … to 🌐 … block’s amount.' },
    },
    {
      id: 'count', ask: 'What’s it counted as? (a game variable)', kind: 'text', from: 'globals', default: 'food',
      teach: { feature: 'globals', how: 'Game tab › 🌍 Game variables: it starts at 0, and each trip adds to it.' },
    },
    {
      id: 'speed', ask: 'How fast does {worker} walk? (px a frame)', kind: 'number', default: 1.5, min: 0.1, max: 30,
      teach: { feature: 'blocks', how: 'The speed in its two 🧭 Find a way blocks (🔀 search and 🔀 carry).' },
    },
    {
      id: 'workers', ask: 'How many {worker}s?', kind: 'number', default: 3, min: 1, max: 50,
      teach: { feature: 'place', how: 'Put them in the room with ➕ Place.' },
    },
  ],
  makes: [
    {
      kind: 'ops', title: '{worker}, {home}, and some {resource}s to collect from',
      teach: { feature: 'place', how: 'Make the nodes (＋ in Assets) and ➕ Place one {home} and a few {resource}s.' },
      ops: [
        { op: 'node.ensure', name: '{worker}', look: { emoji: '🐜', w: 26, h: 26, facing: 180 } },
        { op: 'node.ensure', name: '{home}', look: { emoji: '🪹', w: 48, h: 48 } },
        { op: 'node.ensure', name: '{resource}', look: { emoji: '🌿', w: 36, h: 36 } },
        { op: 'copy.ensure', node: { name: '{home}' }, count: 1, at: [[110, 200]] },
        { op: 'copy.ensure', node: { name: '{resource}' }, count: 3, at: RESOURCES },
      ],
    },
    {
      kind: 'ops', title: '🌐 {count} counts what comes home, shown at the top',
      teach: { feature: 'globals', how: 'Game tab › 🌍 Game variables › ＋ {count}, starting at 0; and in {home}’s 🔁 Every frame a Text at the top block: “🧺 {count}: {{count}}”.' },
      ops: [
        { op: 'var.set', name: '{count}', value: 0 },
        { op: 'block.add', node: { name: '{home}' }, event: { type: 'step' }, block: 'setHud', args: { text: '🧺 {count}: {{count}}' }, ensure: {} },
      ],
    },
    {
      kind: 'ops', title: '{worker}s go for {resource}, carry it home to {home} (+{perTrip}) and go back for more',
      teach: { feature: 'states', how: '{worker}’s events: ✨ When created › 🔀 Go to state search; 🔁 Every frame in state search (🧭 Find a way to {resource}, pick it up when near); 🔁 Every frame in state carry (🧭 Find a way to {home}; there, 🤲 Deliver what I carry and add {perTrip} to 🌐 {count}).' },
      ops: [
        { op: 'var.set', node: W, name: 'takes', value: '{take}' },
        { op: 'block.add', node: W, event: { type: 'create' }, block: 'setState', args: { state: 'search' }, ensure: { match: ['state'] } },
        // 🔀 search: to the nearest resource; the whole of it picked up once it's near
        { op: 'block.add', node: W, event: SEARCH, block: 'pathTo', args: { target: '{resource}', speed: '{speed}', ways: '8' }, ensure: { match: ['target'] } },
        { op: 'block.add', node: W, event: SEARCH, block: 'angleFromDir', args: {}, ensure: {} },
        { op: 'block.add', node: W, event: SEARCH, block: 'ifCode', args: { condition: 'self.vars.takes === \'whole\'' }, ensure: { match: ['condition'] } },
        { op: 'block.add', node: W, event: SEARCH, block: 'pickUp', args: { object: '{resource}', range: 40, ahead: '' }, ensure: { match: ['object'] } },
        { op: 'block.add', node: W, event: SEARCH, block: 'ifCarrying', args: { is: 'is', object: '' }, ensure: { match: ['is'] } },
        { op: 'block.add', node: W, event: SEARCH, block: 'setState', args: { state: 'carry' }, ensure: { match: ['state'] } },
        // 🔀 carry: home; there, back to searching -- and what it carries delivered and counted
        { op: 'block.add', node: W, event: CARRY, block: 'pathTo', args: { target: '{home}', speed: '{speed}', ways: '8' }, ensure: { match: ['target'] } },
        { op: 'block.add', node: W, event: CARRY, block: 'angleFromDir', args: {}, ensure: {} },
        { op: 'block.add', node: W, event: CARRY, block: 'ifNear', args: { object: '{home}', px: 40 }, ensure: { match: ['object'] } },
        { op: 'block.add', node: W, event: CARRY, block: 'setState', args: { state: 'search' }, ensure: { match: ['state'] } },
        { op: 'block.add', node: W, event: CARRY, block: 'ifCarrying', args: { is: 'is', object: '' }, ensure: { match: ['is'] } },
        { op: 'block.add', node: W, event: CARRY, block: 'dropIt', args: { how: 'deliver' }, ensure: { match: ['how'] } },
        { op: 'block.add', node: W, event: CARRY, block: 'addVar', args: { name: '{count}', of: 'global', amount: '{perTrip}' }, ensure: { match: ['of'] } },
        { op: 'copy.ensure', node: W, count: filledNumber('{workers}'), at: WORKERS },
      ],
    },
    {
      kind: 'ops', title: '{worker} bites a {piece} off the {resource} and carries it', when: { step: 'take', is: 'piece' },
      teach: { feature: 'collision', how: '{worker}’s 💥 When touching {resource}: (takes is piece, in state search, carrying nothing) Create {piece} here, 🤲 Pick up the nearest {piece}, 🔀 Go to state carry.' },
      ops: [
        { op: 'node.ensure', name: '{piece}', look: { emoji: '🍃', w: 18, h: 18 } },
        { op: 'block.add', node: W, event: TOUCH, block: 'ifCode', args: { condition: 'self.vars.takes === \'piece\'' }, ensure: { match: ['condition'] } },
        { op: 'block.add', node: W, event: TOUCH, block: 'ifState', args: { is: 'is', state: 'search', for: 0 }, ensure: { match: ['state'] } },
        { op: 'block.add', node: W, event: TOUCH, block: 'ifCarrying', args: { is: 'not', object: '' }, ensure: { match: ['is'] } },
        { op: 'block.add', node: W, event: TOUCH, block: 'spawn', args: { object: '{piece}', x: 'self.x', y: 'self.y' }, ensure: { match: ['object'] } },
        { op: 'block.add', node: W, event: TOUCH, block: 'pickUp', args: { object: '{piece}', range: 60, ahead: '' }, ensure: { match: ['object'] } },
        { op: 'block.add', node: W, event: TOUCH, block: 'setState', args: { state: 'carry' }, ensure: { match: ['state'] } },
      ],
    },
  ],
  checks: [
    { kind: 'placed', node: '{worker}', text: '{worker}s are in the room' },
    { kind: 'placed', node: '{resource}', text: '{resource}s are in the room to collect from' },
    { kind: 'placed', node: '{home}', text: '{home} is in the room' },
    { kind: 'event', node: '{worker}', event: SEARCH, text: '{worker} goes looking for {resource}' },
    { kind: 'event', node: '{worker}', event: CARRY, text: '{worker} carries it home to {home}' },
    { kind: 'event', node: '{worker}', event: TOUCH, text: '{worker} bites a {piece} off the {resource}' },
    { kind: 'var', name: '{count}', text: '🌐 {count} counts what comes home' },
  ],
};
