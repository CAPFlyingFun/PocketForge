// workflows/defs/collectibles.ts
// ------------------------------------------------------------
// 🪙 COLLECTIBLES: coins, gems, stars to pick up -- what's collected, who picks it up (the player, or nodes named),
// how many points each is worth, a sound, how many are placed in the room, and whether they come back. One 🧲
// behaviour on what's collected (💰 Collectible), set from the answers; copies placed until there are so many. Run
// again, its settings change and more are placed (never fewer: copies placed are the maker's to take away).
// ------------------------------------------------------------
import type { WorkflowDef } from '../types';
import { filledNumber } from '../engine';

/** Where coins go in a room 800 by 400, the first first. */
const SPOTS: [number, number][] = [[400, 110], [540, 290], [660, 130], [300, 310], [720, 260], [470, 200], [590, 60], [350, 70], [760, 60], [250, 200], [640, 340], [480, 340]];

export const collectibles: WorkflowDef = {
  id: 'pf.collectibles',
  name: 'Collectibles',
  icon: '🪙',
  version: 1,
  what: 'Coins, gems or stars to pick up: worth points, with a sound, placed round the room, gone for good or coming back.',
  words: 'collect collects collecting collectible collectibles coin coins gem gems star stars pick up pickup pickups power up powerup item items treasure loot points score money gold ding grab',
  steps: [
    {
      id: 'item', ask: 'What’s collected?', notPlayer: true, kind: 'node', from: 'nodes', allowNew: true, default: 'Coin',
      teach: { feature: 'collectible', how: 'Pick the node in Assets › 🔷 Nodes — or ＋ make one (a 🪙 coin, a 💎 gem).' },
    },
    {
      id: 'by', ask: 'Who picks up a {item}?', kind: 'node', from: 'playable', default: '',
      options: [{ value: '', label: 'the player (whoever you control)', icon: '🎮' }],
      teach: { feature: 'collectible', how: '💰 Collectible’s card › Picked up by (blank: the one the player controls — tick 🎮 Playable on your player).' },
    },
    {
      id: 'points', ask: 'How many points is a {item} worth?', kind: 'number', default: 1, min: 0, max: 100000,
      teach: { feature: 'collectible', how: '💰 Collectible’s card › Picked up, it: 🏆 adds to the score; How much.' },
    },
    {
      id: 'sound', ask: 'A sound when a {item} is picked up?', kind: 'choice', default: 'ding',
      options: [
        { value: 'ding', label: 'a ding (no sound file needed)', icon: '🔔' },
        { value: 'mine', label: 'one of the game’s sounds', icon: '🔊' },
        { value: 'none', label: 'no sound', icon: '🔇' },
      ],
      teach: { feature: 'collectible', how: '💰 Collectible’s card › Sound.' },
    },
    {
      id: 'soundName', ask: 'Which sound?', kind: 'sound', from: 'sounds', when: { step: 'sound', is: 'mine' },
      teach: { feature: 'sounds', how: '💰 Collectible’s card › Which sound (Game tab › 🔊 Sounds has the game’s sounds).' },
    },
    {
      id: 'count', ask: 'How many {item}s in the room?', kind: 'number', default: 5, min: 0, max: 100,
      teach: { feature: 'place', how: 'Put them in the room with ➕ Place.' },
    },
    {
      id: 'respawn', ask: 'Once picked up, does a {item} come back? After how many seconds (0: gone for good)?', kind: 'number', default: 0, min: 0, max: 3600,
      teach: { feature: 'collectible', how: '💰 Collectible’s card › Comes back after (seconds).' },
    },
  ],
  makes: [
    {
      kind: 'ops', title: '{item}: what’s collected',
      teach: { feature: 'new-object', how: 'Make the node (＋ in Assets) and give it a look (Node tab › 🧩 Name & look).' },
      ops: [{ op: 'node.ensure', name: '{item}', look: { emoji: '🪙', w: 32, h: 32 } }],
    },
    {
      kind: 'ops', title: '{count} {item}s round the room',
      teach: { feature: 'place', how: '➕ Place copies of {item} round the room.' },
      ops: [{ op: 'copy.ensure', node: { name: '{item}' }, count: filledNumber('{count}'), at: SPOTS }],
    },
    {
      kind: 'ops', title: 'A {item} picked up by {by} is worth {points}',
      teach: { feature: 'collectible', how: 'Node tab › 🧲 Behaviours › ＋ Add behaviour › 🎒 Items › 💰 Collectible; set Picked up by, How much and Comes back after.' },
      ops: [
        { op: 'behaviour.ensure', node: { name: '{item}' }, id: 'collectible', settings: { by: '{by}', gives: 'score', amount: '{points}', respawn: '{respawn}' } },
        { op: 'setting.set', key: 'showScore', value: true },
      ],
    },
    {
      kind: 'ops', title: 'Picked up: {sound}', when: { step: 'sound', in: ['ding', 'none'] },
      teach: { feature: 'collectible', how: '💰 Collectible’s card › Sound.' },
      ops: [{ op: 'behaviour.ensure', node: { name: '{item}' }, id: 'collectible', settings: { sound: '{sound}', soundName: '' } }],
    },
    {
      kind: 'ops', title: 'Picked up, it plays {soundName}', when: { step: 'sound', is: 'mine' },
      teach: { feature: 'sounds', how: '💰 Collectible’s card › Sound: 🔊 a sound of yours, and Which sound.' },
      ops: [{ op: 'behaviour.ensure', node: { name: '{item}' }, id: 'collectible', settings: { sound: 'mine', soundName: '{soundName}' } }],
    },
  ],
  checks: [
    { kind: 'node', node: '{item}', text: '{item} is in the game' },
    { kind: 'placed', node: '{item}', text: '{item}s are placed in the room' },
    { kind: 'behaviour', node: '{item}', id: 'collectible', text: 'A {item} can be picked up' },
  ],
};
