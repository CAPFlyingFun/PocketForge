// workflows/defs/loot.ts
// ------------------------------------------------------------
// 🎁 LOOT: "when an enemy is destroyed it drops something" -- which node drops it, when (destroyed any way, or its ❤️
// hit points run out), what (one thing -- a coin, a gem, a node named like one of your 🎒 item types --, one of two
// things by chance, kept as a new 🎲 random table, or what one of the game's 🎲 tables picks), how many, the chance
// each is nothing, whether they pop out round it, who picks them up (the player for points, or into a 🎒 bag), and
// whether they vanish if they're left lying.
//
// What it makes:
//   👾 "{dropper}"   🧲 🎁 Drops loot (behaviours/loot.ts), set from the answers: when, from what, how many picks,
//                    the chance of nothing, the scatter and the pop
//   🎲 "{dropper} loot"   (one of two things) a random table: each thing and its share
//   🪙 each thing dropped (not a 🎲 table of yours: its entries are yours to set up)
//                    🧲 💰 Collectible: points, or into a 🎒 bag (the one who carries it gets 🎒 Inventory and is
//                    🎮 playable) -- or taken off ("nobody picks them up")
//                    its own variable vanish (seconds; 0: it stays) -- ✨ When created › ⏲ Start timer "vanish";
//                    ⏲ When timer "vanish" runs out › Only continue if vanish > 0, Destroy this. (It's the node's,
//                    so a copy of it placed in the room by hand vanishes too: said in its question.)
//
// Two things by chance: the second is picked up its own way (asked; its usual answer is the first one's).
// Run again with other answers: the behaviours' settings, the table's rows and the variable change where they are;
// "nobody picks them up" takes 💰 Collectible off.
// ------------------------------------------------------------
import type { Op } from '../../ops/types';
import type { Condition, WorkflowDef, WorkflowMake } from '../types';
import { filledNumber } from '../engine';

const D = { name: '{dropper}' };
/** GAME TUNING: how far round it they land when they pop out (px), the behaviour's own 32 a little wider for coins. */
const SCATTER = 44;

/** The steps that say how one thing dropped is picked up, by which: the first thing's, or the second's (`2`). */
const k = (two: boolean) => ({
  node: two ? '{drop2}' : '{drop}',
  collect: two ? 'collect2' : 'collect',
  points: two ? '{points2}' : '{points}',
  carrier: two ? '{carrier2}' : '{carrier}',
});
/** The parts that make one thing dropped picked up (as its `collect` answer says) and vanish (as `vanish` says). */
function pickedUp(two: boolean, when: Condition): WorkflowMake[] {
  const s = k(two);
  const N = { name: s.node };
  const on = (is: string): Condition => ({ step: s.collect, is });
  return [
    {
      kind: 'ops', when: on('score'), title: `The player picks up a ${s.node} for ${s.points} point(s)`,
      teach: { feature: 'collectible', how: `${s.node}: 🧲 Behaviours › ＋ 💰 Collectible (Picked up by: the player, it 🏆 adds ${s.points} to the score).` },
      ops: [
        { op: 'behaviour.ensure', node: N, id: 'collectible', settings: { by: '', gives: 'score', amount: s.points, magnet: '{magnet}' } },
        { op: 'setting.set', key: 'showScore', value: true },
      ],
    },
    {
      kind: 'ops', when: on('bag'), title: `${s.carrier} picks up a ${s.node} into a 🎒 bag`,
      teach: { feature: 'inventory', how: `${s.carrier}: 🧲 Behaviours › ＋ 🎒 Inventory (and 🎮 Playable); ${s.node}: 💰 Collectible, Picked up by ${s.carrier}, it 🎒 goes in their bag.` },
      ops: [
        { op: 'node.ensure', name: s.carrier, look: { emoji: '🙂' } },
        { op: 'node.flag', node: { name: s.carrier }, flag: 'playable', value: true },
        { op: 'copy.ensure', node: { name: s.carrier }, count: 1, at: [[160, 200]] },
        { op: 'behaviour.ensure', node: { name: s.carrier }, id: 'inventory' },
        { op: 'behaviour.ensure', node: N, id: 'collectible', settings: { by: s.carrier, gives: 'bag', magnet: '{magnet}' } },
      ],
    },
    {
      kind: 'ops', when: on('none'), title: `Nobody picks up a ${s.node} (your own events say what it does)`,
      teach: { feature: 'collectible', how: `${s.node}: 🧲 Behaviours › 💰 Collectible › 🗑 (if it has it).` },
      ops: [{ op: 'behaviour.remove', node: N, id: 'collectible' }],
    },
    {
      kind: 'ops', when, title: `A ${s.node} left lying vanishes after {vanish} s (0: it stays)`,
      teach: { feature: 'timers', how: `${s.node}’s variable vanish {vanish}; ✨ When created › ⏲ Start timer “vanish” for vanish s; ⏲ When timer “vanish” runs out › Only continue if vanish > 0, Destroy this.` },
      ops: [
        { op: 'var.set', node: N, name: 'vanish', value: filledNumber('{vanish}') },
        { op: 'block.add', node: N, event: { type: 'create' }, block: 'timerStart', args: { name: 'vanish', seconds: 'vanish', repeat: 'once', whose: 'mine', offline: 'no' }, ensure: { match: ['name'] } },
        { op: 'block.add', node: N, event: { type: 'timerDone', param: 'vanish' }, block: 'ifCompare', args: { what: 'vanish', op: '>', value: 0 }, ensure: { match: ['what'] } },
        { op: 'block.add', node: N, event: { type: 'timerDone', param: 'vanish' }, block: 'destroySelf', args: {}, ensure: {} },
      ],
    },
  ];
}

/** 🎁 Drops loot on the dropper, from a list or a table, with what every answer gives it. */
const dropsLoot = (from: Record<string, string>): Op => ({
  op: 'behaviour.ensure', node: D, id: 'loot',
  settings: { when: '{trigger}', ...from, count: '{count}', nothing: '{nothing}' },
});

export const loot: WorkflowDef = {
  id: 'pf.loot',
  name: 'Loot',
  icon: '🎁',
  version: 1,
  what: 'When an enemy is destroyed it drops something -- coins, a gem, an item, or a random pick -- popping out round it, for the player to pick up.',
  words: 'loot drop drops dropped dropping when killed killed kill defeated destroyed dies reward rewards treasure coin coins gem gems item items prize bounty chance random table enemy enemies pick up',
  steps: [
    {
      id: 'dropper', ask: 'Which node drops loot?', kind: 'node', from: 'notPlayable', allowNew: true, default: 'Enemy',
      teach: { feature: 'loot', how: 'Pick the node in Assets › 🔷 Nodes; loot is one of its behaviours (Node tab › 🧲 Behaviours › 🎒 Items › 🎁 Drops loot).' },
    },
    {
      id: 'trigger', ask: 'When does a {dropper} drop it?', kind: 'choice', default: 'destroyed',
      options: [
        { value: 'died', label: 'when its ❤️ hit points run out (it needs ❤️ Health & damage)', icon: '❤️' },
        { value: 'destroyed', label: 'when it’s destroyed, any way it goes', icon: '💀' },
      ],
      teach: { feature: 'loot', how: '🎁 Drops loot’s card › Drops it.' },
    },
    {
      id: 'source', ask: 'What does a {dropper} drop?', kind: 'choice', default: 'one',
      options: [
        { value: 'one', label: 'one thing (a coin, a gem, an item)', icon: '🪙' },
        { value: 'table', label: 'what one of the game’s 🎲 random tables picks', icon: '📋' },
        { value: 'two', label: 'one of two things, by chance (a new 🎲 random table)', icon: '🎲' },
      ],
      teach: { feature: 'loot', how: '🎁 Drops loot’s card › What it drops, from: 📝 a list, or 🎲 a random table (Game tab › 🎲 Random tables).' },
    },
    {
      id: 'drop', ask: 'What is it? (a node named like one of your 🎒 item types goes in a bag as that item)', notPlayer: true, kind: 'node', from: 'nodes', allowNew: true, default: 'Coin',
      when: { step: 'source', in: ['one', 'two'] },
      teach: { feature: 'items', how: 'Pick the node (or ＋ make one: 🪙). Named like an item type (Game tab › 🎒 Item types), it’s that item in a bag.' },
    },
    {
      id: 'drop2', ask: 'And the other thing?', kind: 'node', from: 'nodes', allowNew: true, default: 'Gem', when: { step: 'source', is: 'two' },
      teach: { feature: 'tables', how: 'Game tab › 🎲 Random tables › {dropper} loot: its second row.' },
    },
    {
      id: 'chance1', ask: 'Out of every 100 drops, how many are a {drop}? (shares: they needn’t add up to 100)', kind: 'number', default: 70, min: 0, max: 10000, when: { step: 'source', is: 'two' },
      teach: { feature: 'tables', how: 'Game tab › 🎲 Random tables › {dropper} loot: {drop}’s weight.' },
    },
    {
      id: 'chance2', ask: 'And how many are a {drop2}?', kind: 'number', default: 30, min: 0, max: 10000, when: { step: 'source', is: 'two' },
      teach: { feature: 'tables', how: 'Game tab › 🎲 Random tables › {dropper} loot: {drop2}’s weight.' },
    },
    {
      id: 'table', ask: 'Which 🎲 table? (its entries are node names; each node needs its own 💰 Collectible to be picked up)', kind: 'choice', from: 'tables', when: { step: 'source', is: 'table' },
      teach: { feature: 'tables', how: '🎁 Drops loot’s card › Random table (Game tab › 🎲 Random tables has the game’s).' },
    },
    {
      id: 'count', ask: 'How many things does a {dropper} drop?', kind: 'number', default: 1, min: 1, max: 20,
      teach: { feature: 'loot', how: '🎁 Drops loot’s card › How many picks.' },
    },
    {
      id: 'nothing', ask: 'How likely is each one to be nothing at all? (% — 0: there’s always something)', kind: 'number', default: 0, min: 0, max: 100,
      teach: { feature: 'loot', how: '🎁 Drops loot’s card › Chance of nothing, each pick (%).' },
    },
    {
      id: 'fly', ask: 'Do they pop out round the {dropper}? (no: they land where it was)', kind: 'bool', default: true,
      teach: { feature: 'loot', how: '🎁 Drops loot’s card › Scatter (px) and They pop out.' },
    },
    {
      id: 'collect', ask: 'Who picks up a {drop}?', kind: 'choice', default: 'score', when: { step: 'source', in: ['one', 'two'] },
      options: [
        { value: 'score', label: 'the player, for points', icon: '🏆' },
        { value: 'bag', label: 'the player, into a 🎒 bag', icon: '🎒' },
        { value: 'none', label: 'nobody (your own events say what it does)', icon: '🚫' },
      ],
      teach: { feature: 'collectible', how: '{drop}: 🧲 Behaviours › 💰 Collectible › Picked up, it.' },
    },
    {
      id: 'points', ask: 'How many points is a {drop} worth?', kind: 'number', default: 1, min: 0, max: 100000, when: { step: 'collect', is: 'score' },
      teach: { feature: 'collectible', how: '💰 Collectible’s card › How much.' },
    },
    {
      id: 'carrier', ask: 'Who carries the 🎒 bag?', kind: 'node', from: 'playable', allowNew: true, default: 'Player', when: { step: 'collect', is: 'bag' },
      teach: { feature: 'inventory', how: 'Pick the player’s node; it gets 🎒 Inventory (Node tab › 🧲 Behaviours › 🎒 Items).' },
    },
    {
      id: 'collect2', ask: 'Who picks up a {drop2}?', kind: 'choice', default: '{collect}', when: { step: 'source', is: 'two' },
      options: [
        { value: 'score', label: 'the player, for points', icon: '🏆' },
        { value: 'bag', label: 'the player, into a 🎒 bag', icon: '🎒' },
        { value: 'none', label: 'nobody (your own events say what it does)', icon: '🚫' },
      ],
      teach: { feature: 'collectible', how: '{drop2}: 🧲 Behaviours › 💰 Collectible › Picked up, it.' },
    },
    {
      id: 'points2', ask: 'How many points is a {drop2} worth?', kind: 'number', default: '{points}', min: 0, max: 100000, when: { step: 'collect2', is: 'score' },
      teach: { feature: 'collectible', how: '💰 Collectible’s card › How much.' },
    },
    {
      id: 'carrier2', ask: 'Who carries the 🎒 bag a {drop2} goes in?', kind: 'node', from: 'playable', allowNew: true, default: '{carrier}', when: { step: 'collect2', is: 'bag' },
      teach: { feature: 'inventory', how: 'Pick the player’s node; it gets 🎒 Inventory.' },
    },
    {
      id: 'magnet', ask: 'Do they drift to the player? From how far (px — 0: they wait to be touched)?', kind: 'number', default: 0, min: 0, max: 2000,
      when: { step: 'source', in: ['one', 'two'] },
      teach: { feature: 'collectible', how: '💰 Collectible’s card › 🧲 Magnet.' },
    },
    {
      id: 'vanish', ask: 'Left lying, do they vanish? After how many seconds (0: they stay)? (every copy of it — one put in the room by hand too)', kind: 'number', default: 0, min: 0, max: 3600,
      when: { step: 'source', in: ['one', 'two'] },
      teach: { feature: 'timers', how: 'Its variable vanish, and its ⏲ timer “vanish”.' },
    },
  ],
  makes: [
    {
      kind: 'ops', title: '{dropper}: what drops loot',
      teach: { feature: 'place', how: 'Make the node (＋ in Assets, 👾) and ➕ Place it.' },
      ops: [
        { op: 'node.ensure', name: '{dropper}', look: { emoji: '👾' } },
        { op: 'copy.ensure', node: D, count: 1, at: [[600, 200]] },
      ],
    },
    {
      kind: 'ops', title: 'A {dropper} drops a {drop}', when: { step: 'source', is: 'one' },
      teach: { feature: 'loot', how: '{dropper}: 🧲 Behaviours › ＋ 🎒 Items › 🎁 Drops loot (Drops it: {trigger}; 📝 Nodes and their chances: {drop}).' },
      ops: [
        { op: 'node.ensure', name: '{drop}', look: { emoji: '🪙', w: 32, h: 32 } },
        // ("{drop} 1": a weight written, so a name ending in a number -- "Coin 2" -- is read as the whole name)
        dropsLoot({ from: 'list', list: '{drop} 1' }),
      ],
    },
    {
      kind: 'ops', title: 'A {dropper} drops a {drop} or a {drop2}, by chance (🎲 {dropper} loot)', when: { step: 'source', is: 'two' },
      teach: { feature: 'tables', how: 'Game tab › 🎲 Random tables › ＋ {dropper} loot ({drop} {chance1}, {drop2} {chance2}); {dropper}’s 🎁 Drops loot › from 🎲 that table.' },
      ops: [
        { op: 'node.ensure', name: '{drop}', look: { emoji: '🪙', w: 32, h: 32 } },
        { op: 'node.ensure', name: '{drop2}', look: { emoji: '💎', w: 32, h: 32 } },
        { op: 'table.set', name: '{dropper} loot', rows: [{ value: '{drop}', weight: filledNumber('{chance1}') }, { value: '{drop2}', weight: filledNumber('{chance2}') }] },
        dropsLoot({ from: 'table', table: '{dropper} loot' }),
      ],
    },
    {
      kind: 'ops', title: 'A {dropper} drops what 🎲 {table} picks', when: { step: 'source', is: 'table' },
      teach: { feature: 'loot', how: '{dropper}’s 🎁 Drops loot › What it drops, from: 🎲 a random table › {table}.' },
      ops: [dropsLoot({ from: 'table', table: '{table}' })],
    },
    {
      kind: 'ops', title: 'They pop out round the {dropper}', when: { step: 'fly', is: true },
      teach: { feature: 'loot', how: `🎁 Drops loot’s card › Scatter ${SCATTER} px, They pop out ✔.` },
      ops: [{ op: 'behaviour.ensure', node: D, id: 'loot', settings: { scatter: SCATTER, pop: true } }],
    },
    {
      kind: 'ops', title: 'They land where the {dropper} was', when: { step: 'fly', is: false },
      teach: { feature: 'loot', how: '🎁 Drops loot’s card › Scatter 0, They pop out ✘.' },
      ops: [{ op: 'behaviour.ensure', node: D, id: 'loot', settings: { scatter: 0, pop: false } }],
    },
    ...pickedUp(false, { step: 'source', in: ['one', 'two'] }),
    ...pickedUp(true, { step: 'source', is: 'two' }),
  ],
  checks: [
    { kind: 'behaviour', node: '{dropper}', id: 'loot', text: 'A {dropper} drops loot ({trigger})' },
    { kind: 'node', node: '{drop}', text: '{drop} is in the game, to be dropped' },
    { kind: 'node', node: '{drop2}', text: '{drop2} is in the game, to be dropped' },
    { kind: 'behaviour', node: '{drop}', id: 'collectible', text: 'The player picks up a {drop} for {points}' },
    { kind: 'behaviour', node: '{carrier}', id: 'inventory', text: '{carrier} carries a 🎒 bag for what’s picked up' },
    { kind: 'behaviour', node: '{drop2}', id: 'collectible', text: 'The player picks up a {drop2} for {points2}' },
    { kind: 'behaviour', node: '{carrier2}', id: 'inventory', text: '{carrier2} carries a 🎒 bag for what’s picked up' },
  ],
};
