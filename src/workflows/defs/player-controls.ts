// workflows/defs/player-controls.ts
// ------------------------------------------------------------
// 🎮 PLAYER CONTROLS: which node the player moves, and how -- walking any way (top-down), running and jumping
// (platformer), going where the screen is tapped, dragged by a finger, or driven like a car -- by the joystick (it
// shows by itself), the arrow keys or WASD. The node is made 🎮 playable and put in the room.
//
// Run again with other answers it CHANGES how the player moves: the way chosen is put on, the other ways are taken
// off (each is one 🧲 behaviour), a speed is set where it is. The checker's "No node is playable" opens it.
// ------------------------------------------------------------
import type { Op } from '../../ops/types';
import type { WorkflowDef } from '../types';

/** The behaviours that move a player, by the way picked. */
const MOVERS: Record<string, string> = { topDown: 'topDown', platformer: 'platformer', tap: 'pathfinding', drag: 'draggable', car: 'vehicle' };
/** The other ways taken off (each only if it's there). */
const offBut = (keep: string): Op[] => Object.values(MOVERS).filter((b) => b !== keep).map((id) => ({ op: 'behaviour.remove', node: { name: '{player}' }, id }));
/** A floor of 20 blocks along the bottom of a room 800 wide and 400 high (a room of its own size keeps them where they are). */
const FLOOR: [number, number][] = Array.from({ length: 20 }, (_, i) => [20 + i * 40, 380]);

export const playerControls: WorkflowDef = {
  id: 'pf.player-controls',
  name: 'Player controls',
  icon: '🎮',
  version: 1,
  what: 'A node the player moves: walking any way, running and jumping, tapped to go, dragged, or driven like a car -- by the joystick, the arrow keys or WASD.',
  words: 'player controls control controller move moving movement walk walking run running arrow arrows key keys keyboard wasd joystick stick steer drive driving car tank platformer jump jumping top down topdown drag tap playable character hero hold how do i move',
  steps: [
    {
      id: 'player', ask: 'Which node is the player?', kind: 'node', from: 'nodes', allowNew: true, must: true, default: 'Player',
      teach: { feature: 'new-object', how: 'Pick it in Assets › 🔷 Nodes — or ＋ make one and give it a look (Node tab › 🧩 Name & look).' },
    },
    {
      id: 'how', ask: 'How does {player} move?', kind: 'choice', default: 'topDown',
      options: [
        { value: 'topDown', label: 'walks any way (top-down)', icon: '🏃' },
        { value: 'platformer', label: 'runs and jumps (platformer)', icon: '🦘' },
        { value: 'tap', label: 'goes where you tap', icon: '👆' },
        { value: 'drag', label: 'dragged by a finger', icon: '✋' },
        { value: 'car', label: 'drives like a car', icon: '🚗' },
      ],
      teach: { feature: 'behaviours', how: 'Node tab › 🧲 Behaviours › ＋ Add behaviour: 🏃 Moving has Top-down movement, Platformer character and Vehicle steering; ✋ Draggable is under 👆 Touch & placing, 🧭 Pathfinding under 🧠 Thinking.' },
    },
    {
      id: 'speed', ask: 'How fast does {player} go? (px a frame: 4 is a brisk walk)', kind: 'number', default: 4, min: 0.5, max: 30,
      when: { step: 'how', in: ['topDown', 'platformer', 'tap', 'car'] },
      teach: { feature: 'behaviours', how: 'Its behaviour’s card (Node tab › 🧲 Behaviours): Top speed, Run speed or Speed.' },
    },
    {
      id: 'ways', ask: 'Which ways can {player} walk?', kind: 'choice', default: 'any', when: { step: 'how', is: 'topDown' },
      options: [
        { value: 'any', label: 'any way, as the stick points', icon: '🧭' },
        { value: '8', label: '8 ways (with the diagonals)', icon: '✳️' },
        { value: '4', label: '4 ways (up, down, left, right)', icon: '➕' },
      ],
      teach: { feature: 'behaviour-top-down', how: '🏃 Top-down movement’s card › Moves.' },
    },
    {
      id: 'jump', ask: 'How high does {player} jump? (px: 140 is three and a half tiles)', kind: 'number', default: 140, min: 20, max: 1000,
      when: { step: 'how', is: 'platformer' },
      teach: { feature: 'platformer', how: '🦘 Platformer character’s card › Jump height. It jumps with Space, ⬆ or W, or a tap on the right half of the screen.' },
    },
    {
      id: 'jumpWith', ask: 'What makes {player} jump?', kind: 'choice', default: 'both', when: { step: 'how', is: 'platformer' },
      options: [
        { value: 'both', label: 'Space, ⬆ or W — or a tap on the right half of the screen', icon: '⌨️' },
        { value: 'keys', label: 'Space, ⬆ or W only', icon: '⌨️' },
        { value: 'tap', label: 'a tap on the right half of the screen only', icon: '👆' },
      ],
      teach: { feature: 'platformer', how: '🦘 Platformer character’s card › Jumps with Space, ⬆, W and Jumps with a tap on the right half of the screen.' },
    },
    {
      id: 'floor', ask: 'Give {player} a floor to stand on?', kind: 'bool', default: true, when: { step: 'how', is: 'platformer' },
      teach: { feature: 'platform', how: 'Paint solid tiles with the 🧱 Tiles tool — or give a node 🧲 Behaviours › ＋ Add behaviour › 🧱 Platform and put a row of it along the bottom.' },
    },
    {
      id: 'steer', ask: 'How does the joystick drive {player}?', kind: 'choice', default: 'point', when: { step: 'how', is: 'car' },
      options: [
        { value: 'point', label: 'push where to go: it turns that way and drives', icon: '🧭' },
        { value: 'drive', label: 'up / down drive, left / right turn (as the keys do)', icon: '🕹' },
      ],
      teach: { feature: 'behaviour-vehicle', how: '🚗 Vehicle steering’s card › The joystick. The arrow keys and WASD always drive as keys.' },
    },
    {
      id: 'camera', ask: 'Should the camera follow {player}? (in a room bigger than the screen)', kind: 'bool', default: false,
      teach: { how: 'A 🎥 Camera follows block in {player}’s 🚪 When a room starts event (Node tab › Events › ＋ Add event).' },
    },
  ],
  makes: [
    {
      kind: 'ops', title: '{player} is playable and in the room',
      teach: { feature: 'place', how: 'Node tab › 🧩 Name & look › tick 🎮 Playable; then put one in the room with ➕ Place.' },
      ops: [
        { op: 'node.ensure', name: '{player}', look: { emoji: '🙂' } },
        { op: 'node.flag', node: { name: '{player}' }, flag: 'playable', value: true },
        { op: 'copy.ensure', node: { name: '{player}' }, count: 1, at: [[160, 200]] },
      ],
    },
    {
      kind: 'ops', title: '{player} walks with the joystick, the arrow keys or WASD ({ways})', when: { step: 'how', is: 'topDown' },
      teach: { feature: 'behaviour-top-down', how: 'Node tab › 🧲 Behaviours › ＋ Add behaviour › 🏃 Moving › 🏃 Top-down movement; set its Top speed.' },
      ops: [...offBut('topDown'), { op: 'behaviour.ensure', node: { name: '{player}' }, id: 'topDown', settings: { speed: '{speed}', ways: '{ways}' } }],
    },
    {
      kind: 'ops', title: '{player} runs and jumps {jump} px high', when: { step: 'how', is: 'platformer' },
      teach: { feature: 'platformer', how: 'Node tab › 🧲 Behaviours › ＋ Add behaviour › 🏃 Moving › 🦘 Platformer character; set its Run speed and Jump height.' },
      ops: [...offBut('platformer'), { op: 'behaviour.ensure', node: { name: '{player}' }, id: 'platformer', settings: { speed: '{speed}', jump: '{jump}' } }],
    },
    {
      kind: 'ops', title: '{player} jumps with Space, ⬆ or W, or a tap on the right half', when: { step: 'jumpWith', is: 'both' },
      teach: { feature: 'platformer', how: '🦘 Platformer character’s card: tick Jumps with Space, ⬆, W and Jumps with a tap.' },
      ops: [{ op: 'behaviour.ensure', node: { name: '{player}' }, id: 'platformer', settings: { keys: true, tap: true } }],
    },
    {
      kind: 'ops', title: '{player} jumps with Space, ⬆ or W', when: { step: 'jumpWith', is: 'keys' },
      teach: { feature: 'platformer', how: '🦘 Platformer character’s card: tick Jumps with Space, ⬆, W; untick Jumps with a tap.' },
      ops: [{ op: 'behaviour.ensure', node: { name: '{player}' }, id: 'platformer', settings: { keys: true, tap: false } }],
    },
    {
      kind: 'ops', title: '{player} jumps with a tap on the right half of the screen', when: { step: 'jumpWith', is: 'tap' },
      teach: { feature: 'platformer', how: '🦘 Platformer character’s card: tick Jumps with a tap; untick Jumps with Space, ⬆, W.' },
      ops: [{ op: 'behaviour.ensure', node: { name: '{player}' }, id: 'platformer', settings: { keys: false, tap: true } }],
    },
    {
      kind: 'ops', title: 'A floor along the bottom for {player} to stand on', when: { step: 'floor', is: true },
      teach: { feature: 'platform', how: 'Make a node Ground (＋ in Assets), give it 🧲 Behaviours › ＋ Add behaviour › 🏃 Moving › 🧱 Platform, and place a row of it along the bottom.' },
      ops: [
        { op: 'node.ensure', name: 'Ground', look: { emoji: '🟫' } },
        { op: 'behaviour.ensure', node: { name: 'Ground' }, id: 'platform', settings: { kind: 'solid' } },
        { op: 'copy.ensure', node: { name: 'Ground' }, count: 20, at: FLOOR },
      ],
    },
    {
      kind: 'ops', title: '{player} goes where the screen is tapped', when: { step: 'how', is: 'tap' },
      teach: { feature: 'bh-pathfinding', how: 'Node tab › 🧲 Behaviours › ＋ Add behaviour › 🧠 Thinking (AI) › 🧭 Pathfinding, Goes to: 👆 where the screen is tapped.' },
      ops: [...offBut('pathfinding'), { op: 'behaviour.ensure', node: { name: '{player}' }, id: 'pathfinding', settings: { to: 'tap', speed: '{speed}' } }],
    },
    {
      kind: 'ops', title: '{player} is dragged by a finger', when: { step: 'how', is: 'drag' },
      teach: { feature: 'behaviours', how: 'Node tab › 🧲 Behaviours › ＋ Add behaviour › 👆 Touch & placing › ✋ Draggable.' },
      ops: [...offBut('draggable'), { op: 'behaviour.ensure', node: { name: '{player}' }, id: 'draggable', settings: {} }],
    },
    {
      kind: 'ops', title: '{player} drives like a car ({steer})', when: { step: 'how', is: 'car' },
      teach: { feature: 'behaviour-vehicle', how: 'Node tab › 🧲 Behaviours › ＋ Add behaviour › 🏃 Moving › 🚗 Vehicle steering; set its Top speed and The joystick.' },
      ops: [...offBut('vehicle'), { op: 'behaviour.ensure', node: { name: '{player}' }, id: 'vehicle', settings: { mode: 'car', speed: '{speed}', stick: '{steer}' } }],
    },
    {
      kind: 'ops', title: 'The camera follows {player}', when: { step: 'camera', is: true },
      teach: { feature: 'events', how: 'Node tab › Events › ＋ Add event › 🚪 When a room starts, then ＋ Add action › Camera › 🎥 Camera follows (blank: itself).' },
      ops: [{ op: 'block.add', node: { name: '{player}' }, event: { type: 'roomStart' }, block: 'cameraFollow', args: { who: '', smooth: 0.85 }, ensure: {} }],
    },
  ],
  checks: [
    { kind: 'node', node: '{player}', text: '{player} is in the game' },
    { kind: 'placed', node: '{player}', text: '{player} is placed in the room' },
    { kind: 'behaviour', node: '{player}', id: 'topDown', text: '{player} walks ({ways})' },
    { kind: 'behaviour', node: '{player}', id: 'platformer', text: '{player} jumps {jump} px high' },
    { kind: 'behaviour', node: '{player}', id: 'vehicle', text: '{player} drives ({steer})' },
  ],
};
