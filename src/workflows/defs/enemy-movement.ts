// workflows/defs/enemy-movement.ts
// ------------------------------------------------------------
// 👾 ENEMY MOVEMENT: which node is the enemy and how it moves -- chasing the player (or a node), wandering about,
// walking back and forth (a patrol), or moving as a flock -- how fast, and how many are placed.
//
// Each way is a 🧲 behaviour (🎯 Follow & attack, 🚶 Wander, 🐟 Flock) or, for a patrol, its own state's events
// (🔀 "patrol": set going when it enters it, bouncing off the room's edges every frame in it; 🔀 "path": along the
// room's 🛤 path, back and forth). Its "When created" puts
// it in the state of the way picked -- so run again with another way, the way picked is put on, the others taken off,
// and a patrol is left behind in a state it's no longer in.
// ------------------------------------------------------------
import type { Op } from '../../ops/types';
import type { WorkflowDef } from '../types';
import { filledNumber } from '../engine';

/** The thinking behaviours that move it, taken off but the one kept (each only if it's there). */
const offBut = (...keep: string[]): Op[] => ['followAttack', 'wander', 'flock'].filter((b) => !keep.includes(b)).map((id) => ({ op: 'behaviour.remove', node: { name: '{enemy}' }, id }));
/** Where enemies go in a room 800 by 400, away from the player's spot on the left. */
const SPOTS: [number, number][] = [[620, 120], [690, 300], [560, 220], [730, 70], [520, 330], [760, 190], [600, 40], [660, 360]];

export const enemyMovement: WorkflowDef = {
  id: 'pf.enemy-movement',
  name: 'Enemy movement',
  icon: '👾',
  version: 1,
  what: 'How an enemy moves: chasing the player, wandering about, patrolling back and forth, or moving in a flock.',
  words: 'enemy enemies monster monsters bad guy baddie zombie zombies ghost chase chases chasing follow follows hunt patrol patrols wander wanders roam flock swarm move moving movement ai npc guard come after me',
  steps: [
    {
      id: 'enemy', ask: 'Which node is the enemy?', kind: 'node', from: 'notPlayable', allowNew: true, default: 'Enemy',
      teach: { feature: 'new-object', how: 'Pick it in Assets › 🔷 Nodes — or ＋ make one and give it a look (👾).' },
    },
    {
      id: 'how', ask: 'How does {enemy} move?', kind: 'choice', default: 'chase',
      options: [
        { value: 'chase', label: 'it chases', icon: '🎯' },
        { value: 'wander', label: 'it wanders about', icon: '🚶' },
        { value: 'patrol', label: 'it patrols back and forth', icon: '↔️' },
        { value: 'path', label: 'it patrols along the room’s path', icon: '🛤' },
        { value: 'flock', label: 'it moves in a flock', icon: '🐟' },
      ],
      teach: { feature: 'behaviours', how: 'Node tab › 🧲 Behaviours › ＋ Add behaviour › 🧠 Thinking (AI): 🎯 Follow & attack, 🚶 Wander, 🐟 Flock.' },
    },
    {
      id: 'target', ask: 'Who does {enemy} chase?', kind: 'node', from: 'nodes', default: '', when: { step: 'how', is: 'chase' },
      options: [{ value: '', label: 'the player', icon: '🎮' }],
      teach: { feature: 'bh-follow-attack', how: '🎯 Follow & attack’s card › Chases (blank: the one the player controls).' },
    },
    {
      id: 'area', ask: 'Where does {enemy} wander?', kind: 'choice', default: 'room', when: { step: 'how', is: 'wander' },
      options: [
        { value: 'room', label: 'anywhere in the room', icon: '🗺️' },
        { value: 'home', label: 'near where it starts', icon: '🏠' },
      ],
      teach: { feature: 'bh-wander', how: '🚶 Wander’s card › Walks.' },
    },
    {
      id: 'way', ask: 'Which way does {enemy} patrol?', kind: 'choice', default: '0', when: { step: 'how', is: 'patrol' },
      options: [
        { value: '0', label: 'across and back', icon: '↔️' },
        { value: '90', label: 'up and down', icon: '↕️' },
      ],
      teach: { feature: 'states', how: 'Its 🔀 When it enters state "patrol" event sets its direction (0 across, 90 up) and speed.' },
    },
    {
      id: 'pathName', ask: 'What’s the path called? (draw it with the 🛤 Path tool first)', kind: 'text', default: 'Path 1', when: { step: 'how', is: 'path' },
      teach: { feature: 'paths', how: 'The 🛤 Path tool over the room: tap to add points; its name is on its card.' },
    },
    {
      id: 'leader', ask: 'Does the flock follow the player?', kind: 'choice', default: 'player', when: { step: 'how', is: 'flock' },
      options: [
        { value: 'player', label: 'yes: it gathers round the player', icon: '🎮' },
        { value: 'none', label: 'no: it roams by itself', icon: '🚫' },
      ],
      teach: { feature: 'bh-flock', how: '🐟 Flock’s card › Follows.' },
    },
    {
      id: 'speed', ask: 'How fast does {enemy} go? (px a frame: 2 is a steady walk)', kind: 'number', default: 2, min: 0.1, max: 30,
      teach: { feature: 'behaviours', how: 'Its behaviour’s card › Speed (a patrol: its 🔀 "patrol" event’s Set direction … speed).' },
    },
    {
      id: 'count', ask: 'How many {enemy}s?', kind: 'number', default: 3, min: 1, max: 100,
      teach: { feature: 'place', how: 'Put them in the room with ➕ Place.' },
    },
  ],
  makes: [
    {
      kind: 'ops', title: '{enemy}: the enemy',
      teach: { feature: 'new-object', how: 'Make the node (＋ in Assets) and give it a look (Node tab › 🧩 Name & look).' },
      ops: [{ op: 'node.ensure', name: '{enemy}', look: { emoji: '👾' } }],
    },
    {
      kind: 'ops', title: '{count} {enemy}s in the room',
      teach: { feature: 'place', how: '➕ Place copies of {enemy} in the room.' },
      ops: [{ op: 'copy.ensure', node: { name: '{enemy}' }, count: filledNumber('{count}'), at: SPOTS }],
    },
    {
      kind: 'ops', title: '{enemy} knows how it moves ({how})',
      teach: { feature: 'states', how: 'Node tab › Events › ✨ When created › ＋ Add action › Logic › 🔀 Go to state.' },
      ops: [{ op: 'block.add', node: { name: '{enemy}' }, event: { type: 'create' }, block: 'setState', args: { state: '{how}' }, ensure: {} }],
    },
    {
      kind: 'ops', title: '{enemy} chases {target}', when: { step: 'how', is: 'chase' },
      teach: { feature: 'bh-follow-attack', how: 'Node tab › 🧲 Behaviours › ＋ Add behaviour › 🧠 Thinking (AI) › 🎯 Follow & attack; set Chases and Chases at.' },
      ops: [...offBut('followAttack'), { op: 'behaviour.ensure', node: { name: '{enemy}' }, id: 'followAttack', settings: { target: '{target}', speed: '{speed}', sight: 600, lose: 900 } }],
    },
    {
      kind: 'ops', title: '{enemy} wanders {area}', when: { step: 'how', is: 'wander' },
      teach: { feature: 'bh-wander', how: 'Node tab › 🧲 Behaviours › ＋ Add behaviour › 🧠 Thinking (AI) › 🚶 Wander; set Walks and Speed.' },
      ops: [...offBut('wander'), { op: 'behaviour.ensure', node: { name: '{enemy}' }, id: 'wander', settings: { area: '{area}', speed: '{speed}' } }],
    },
    {
      kind: 'ops', title: '{enemy} patrols {way}', when: { step: 'how', is: 'patrol' },
      teach: { feature: 'states', how: 'Node tab › Events › ＋ Add event › 🔀 When it enters state "patrol": ＋ Set direction … speed; and 🔁 Every frame in state "patrol": ＋ Bounce off screen edges.' },
      ops: [
        ...offBut(),
        { op: 'block.add', node: { name: '{enemy}' }, event: { type: 'stateEnter', param: 'patrol' }, block: 'setDirSpeed', args: { dir: '{way}', speed: '{speed}' }, ensure: {} },
        { op: 'block.add', node: { name: '{enemy}' }, event: { type: 'stateStep', param: 'patrol' }, block: 'bounceEdges', args: {}, ensure: {} },
      ],
    },
    {
      kind: 'ops', title: '{enemy} patrols along the path “{pathName}”, back and forth', when: { step: 'how', is: 'path' },
      teach: { feature: 'paths', how: 'Node tab › Events › ＋ Add event › 🔀 When it enters state "path": ＋ 🛤 Follow path {pathName} (go back and forth).' },
      ops: [
        ...offBut(),
        { op: 'block.add', node: { name: '{enemy}' }, event: { type: 'stateEnter', param: 'path' }, block: 'followPath', args: { path: '{pathName}', speed: '{speed}', mode: 'back' }, ensure: {} },
      ],
    },
    {
      kind: 'ops', title: '{enemy}s move in a flock ({leader})', when: { step: 'how', is: 'flock' },
      teach: { feature: 'bh-flock', how: 'Node tab › 🧲 Behaviours › ＋ Add behaviour › 🧠 Thinking (AI) › 🐟 Flock; set Follows and Speed.' },
      ops: [...offBut('flock'), { op: 'behaviour.ensure', node: { name: '{enemy}' }, id: 'flock', settings: { follow: '{leader}', speed: '{speed}' } }],
    },
  ],
  checks: [
    { kind: 'node', node: '{enemy}', text: '{enemy} is in the game' },
    { kind: 'placed', node: '{enemy}', text: '{enemy}s are placed in the room' },
    { kind: 'behaviour', node: '{enemy}', id: 'followAttack', text: '{enemy} chases {target}' },
    { kind: 'behaviour', node: '{enemy}', id: 'wander', text: '{enemy} wanders ({area})' },
    { kind: 'event', node: '{enemy}', event: { type: 'stateStep', param: 'patrol' }, text: '{enemy} patrols ({way})' },
    { kind: 'event', node: '{enemy}', event: { type: 'stateEnter', param: 'path' }, text: '{enemy} patrols along {pathName}' },
    { kind: 'behaviour', node: '{enemy}', id: 'flock', text: '{enemy}s flock ({leader})' },
  ],
};
