// workflows/defs/tower-defense.ts
// ------------------------------------------------------------
// 🏰 TOWER DEFENSE: waves of enemies come along a lane (straight to the base, or the room's 🛤 path first) and the
// towers shoot the nearest in range; an enemy that gets to the base takes a life; each one stopped earns 💰 money,
// and a tap on the screen builds another tower for its cost. Won when the last wave is over -- every one of its enemies
// sent (🌐 toCome back at 0) -- and none are left; lost when the lives run out. Kept simple and playable:
//   🏰 the base   ✨ When created: its waves' timers   ⏲ "wave": a wave starts (🌐 wavesLeft goes down, its own
//                 variable left = how many come, and 🌐 toCome the same)   ⏲ "next …": one more comes, level with it
//                 at the room's left edge (left and toCome go down by one)
//                 👆 When screen is tapped: pay the cost (stop if there isn't enough), build a tower there
//                 🔁 Every frame: waves left and money at the top
//   👾 an enemy   ✨ When created: 🔀 the state of its lane ("straight", "path")   🔀 straight: walk to the base
//                 🔀 path: follow the path, then walk to the base   💥 touching the base: a life lost, gone
//                 ❤️ hit points (hurt by the towers' shots), 📨 died: 💰 +5
//   🗼 a tower    🔫 Auto-shooter at the nearest enemy in range (160 px), its shot gone off the screen or after 2 s
// Run again with other answers, the numbers change where they are; another lane is only another state.
//
// WHY 🌐 toCome (version 2): the win rule was wavesLeft ≤ 0 and none left -- and wavesLeft reaches 0 the moment the
// last wave STARTS, so a field cleared just then was won with that wave still to come (MEASURED by the create
// agent: won at 31.0 s with 10 of 15 bugs sent). The game's rules read only game variables, so the base's own `left`
// has a game-wide twin, 🌐 toCome: set as a wave starts, one less as each comes. Won needs it back at 0 as well.
// ------------------------------------------------------------
import type { WorkflowDef } from '../types';
import { filledNumber } from '../engine';

const E = { name: '{enemy}' };
const B = { name: '{base}' };
const SHOT = { name: '{tower} Shot' };

export const towerDefense: WorkflowDef = {
  id: 'pf.tower-defense',
  name: 'Tower defense',
  icon: '🏰',
  version: 2,
  what: 'Waves of enemies along a lane to your base, towers that shoot them, lives, and money to build more towers.',
  words: 'tower towers defense defence td waves wave lane path base castle protect defend creeps enemies attackers turret turrets build building money gold lives bloons kingdom rush',
  steps: [
    {
      id: 'enemy', ask: 'What comes along the lane?', kind: 'node', from: 'notPlayable', allowNew: true, default: 'Bug',
      teach: { feature: 'new-object', how: 'Pick the node in Assets › 🔷 Nodes — or ＋ make one (🐛).' },
    },
    {
      id: 'base', ask: 'What are the {enemy}s after?', kind: 'node', from: 'nodes', allowNew: true, default: 'Base',
      teach: { feature: 'new-object', how: 'Pick the node (🏰) — or ＋ make one; it runs the waves.' },
    },
    {
      id: 'tower', ask: 'What do you build to stop them?', kind: 'node', from: 'nodes', allowNew: true, default: 'Tower',
      teach: { feature: 'behaviour-autoshooter', how: 'Pick the node (🗼) — or ＋ make one; it gets a 🔫 Auto-shooter.' },
    },
    {
      id: 'lane', ask: 'How do the {enemy}s come?', kind: 'choice', default: 'straight',
      options: [
        { value: 'straight', label: 'in a straight lane to the {base}', icon: '➡️' },
        { value: 'path', label: 'along the room’s path, then to the {base}', icon: '🛤' },
      ],
      teach: { feature: 'states', how: '{enemy}’s ✨ When created › 🔀 Go to state: straight or path.' },
    },
    {
      id: 'pathName', ask: 'What’s the path called? (draw it with the 🛤 Path tool first)', kind: 'text', default: 'Path 1', when: { step: 'lane', is: 'path' },
      teach: { feature: 'paths', how: 'The 🛤 Path tool over the room: tap to add points; its name is on its card.' },
    },
    {
      id: 'hits', ask: 'How many hits does a {enemy} take?', kind: 'number', default: 3, min: 1, max: 1000,
      teach: { feature: 'behaviour-health', how: '{enemy}’s ❤️ Health & damage › Most hit points.' },
    },
    {
      id: 'speed', ask: 'How fast do {enemy}s walk? (px a frame)', kind: 'number', default: 1.5, min: 0.1, max: 20,
      teach: { feature: 'blocks', how: 'The speed in {enemy}’s Move toward (and Follow path) blocks.' },
    },
    {
      id: 'perWave', ask: 'How many {enemy}s in a wave?', kind: 'number', default: 5, min: 1, max: 100,
      teach: { feature: 'timers', how: '{base}’s ⏲ When timer “wave” runs out › Set left to ….' },
    },
    {
      id: 'waves', ask: 'How many waves to win?', kind: 'number', default: 3, min: 1, max: 100,
      teach: { feature: 'globals', how: 'Game tab › 🌍 Game variables › wavesLeft.' },
    },
    {
      id: 'lives', ask: 'How many lives? (each {enemy} that gets to the {base} takes one)', kind: 'number', default: 10, min: 1, max: 99,
      teach: { feature: 'lives', how: 'Game tab › 🎮 Game & screen › ❤️ Lives.' },
    },
    {
      id: 'cost', ask: 'What does a {tower} cost? (tap the screen to build one; you start with 💰 30)', kind: 'number', default: 10, min: 0, max: 100000,
      teach: { feature: 'currencies', how: '{base}’s 👆 When screen is tapped › 💰 Pay … money, then Create {tower} where it was tapped.' },
    },
  ],
  makes: [
    {
      kind: 'ops', title: '{enemy}: what comes along the lane',
      teach: { feature: 'new-object', how: 'Make the node (＋ in Assets) and give it a look.' },
      ops: [{ op: 'node.ensure', name: '{enemy}', look: { emoji: '🐛' } }],
    },
    {
      kind: 'ops', title: 'The {base}, at the end of the lane',
      teach: { feature: 'place', how: 'Make the node (＋ in Assets) and ➕ Place it on the right.' },
      ops: [
        { op: 'node.ensure', name: '{base}', look: { emoji: '🏰', w: 56, h: 56 } },
        { op: 'copy.ensure', node: B, count: 1, at: [[740, 200]] },
      ],
    },
    {
      kind: 'ops', title: 'Two {tower}s that shoot the nearest {enemy} in range',
      teach: { feature: 'behaviour-autoshooter', how: '{tower}: 🧲 Behaviours › ＋ 🔫 Auto-shooter (Shoots {tower} Shot, Target {enemy}, Range 160); its shot’s 🚪 When it leaves the screen › Destroy this.' },
      ops: [
        { op: 'node.ensure', name: '{tower}', look: { emoji: '🗼' } },
        { op: 'node.ensure', name: '{tower} Shot', look: { emoji: '🔸', w: 12, h: 12 } },
        { op: 'block.add', node: SHOT, event: { type: 'offscreen' }, block: 'destroySelf', args: {}, ensure: {} },
        { op: 'block.add', node: SHOT, event: { type: 'atTime', param: '2' }, block: 'destroySelf', args: {}, ensure: {} },
        { op: 'behaviour.ensure', node: { name: '{tower}' }, id: 'autoShooter', settings: { shot: '{tower} Shot', aim: 'target', target: '{enemy}', range: 160, every: 0.8, speed: 7, turn: 'none', point: '' } },
        { op: 'copy.ensure', node: { name: '{tower}' }, count: 2, at: [[340, 130], [520, 270]] },
      ],
    },
    {
      kind: 'ops', title: '{enemy}s come {lane}',
      teach: { feature: 'states', how: '{enemy}’s ✨ When created › 🔀 Go to state; 🔁 Every frame in state straight › Move toward {base}.' },
      ops: [
        { op: 'block.add', node: E, event: { type: 'create' }, block: 'setState', args: { state: '{lane}' }, ensure: {} },
        { op: 'block.add', node: E, event: { type: 'stateStep', param: 'straight' }, block: 'moveTowardObject', args: { object: '{base}', speed: '{speed}' }, ensure: { match: ['object'] } },
      ],
    },
    {
      kind: 'ops', title: '{enemy}s follow the path “{pathName}”, then go for the {base}', when: { step: 'lane', is: 'path' },
      teach: { feature: 'paths', how: '{enemy}’s 🔀 When it enters state path › 🛤 Follow path {pathName}; 🛤 When a path ends › 🔀 Go to state straight.' },
      ops: [
        { op: 'block.add', node: E, event: { type: 'stateEnter', param: 'path' }, block: 'followPath', args: { path: '{pathName}', speed: '{speed}', mode: 'once' }, ensure: {} },
        { op: 'block.add', node: E, event: { type: 'pathEnd' }, block: 'setState', args: { state: 'straight' }, ensure: { match: ['state'] } },
      ],
    },
    {
      kind: 'ops', title: 'A {enemy} that gets to the {base} takes a life ({lives} lives)',
      teach: { feature: 'lives', how: 'Game tab › ❤️ Lives {lives}; {enemy}’s 💥 When touching {base} › Change lives by -1, Destroy this.' },
      ops: [
        { op: 'setting.set', key: 'lives', value: '{lives}' },
        { op: 'block.add', node: E, event: { type: 'collision', param: '{base}' }, block: 'addLives', args: { n: -1 }, ensure: {} },
        { op: 'block.add', node: E, event: { type: 'collision', param: '{base}' }, block: 'destroySelf', args: {}, ensure: {} },
      ],
    },
    {
      kind: 'ops', title: 'A {enemy} takes {hits} hits; each one stopped earns 💰 5',
      teach: { feature: 'behaviour-health', how: '{enemy}: 🧲 Behaviours › ＋ ❤️ Health & damage (Most hit points {hits}, Hit by shots “{tower} Shot 1”); 📨 died › 💰 Earn 5 money.' },
      ops: [
        { op: 'behaviour.ensure', node: E, id: 'health', settings: { most: '{hits}', shots: '{tower} Shot 1', end: 'destroy', bar: 'hurt' } },
        { op: 'block.add', node: E, event: { type: 'message', param: 'died' }, block: 'earn', args: { amount: 5, currency: 'money' }, ensure: { match: ['currency'] } },
      ],
    },
    {
      kind: 'ops', title: '{waves} waves of {perWave} {enemy}s from the left',
      teach: { feature: 'timers', how: '{base}’s ✨ When created › ⏲ Start timer wave and next; ⏲ When timer wave runs out › a wave starts; ⏲ When timer next runs out › one more {enemy} comes.' },
      ops: [
        { op: 'var.set', name: 'wavesLeft', value: filledNumber('{waves}') },
        { op: 'var.set', name: 'toCome', value: 0 },
        { op: 'block.add', node: B, event: { type: 'create' }, block: 'setVar', args: { name: 'left', of: '', value: 0 }, ensure: { match: ['name'] } },
        { op: 'block.add', node: B, event: { type: 'create' }, block: 'timerStart', args: { name: 'wave', seconds: 1, repeat: 'once', whose: 'mine', offline: 'no' }, ensure: { match: ['name'] } },
        { op: 'block.add', node: B, event: { type: 'create' }, block: 'timerStart', args: { name: 'next', seconds: 0.8, repeat: 'repeat', whose: 'mine', offline: 'no' }, ensure: { match: ['name'] } },
        { op: 'block.add', node: B, event: { type: 'timerDone', param: 'wave' }, block: 'ifCompare', args: { what: 'wavesLeft', op: '>', value: 0 }, ensure: { match: ['what'] } },
        { op: 'block.add', node: B, event: { type: 'timerDone', param: 'wave' }, block: 'addGlobal', args: { name: 'wavesLeft', amount: -1 }, ensure: { match: ['name'] } },
        { op: 'block.add', node: B, event: { type: 'timerDone', param: 'wave' }, block: 'setVar', args: { name: 'left', of: '', value: '{perWave}' }, ensure: { match: ['name'] } },
        { op: 'block.add', node: B, event: { type: 'timerDone', param: 'wave' }, block: 'timerStart', args: { name: 'wave', seconds: 15, repeat: 'once', whose: 'mine', offline: 'no' }, ensure: { match: ['name'] } },
        // (🌐 toCome: how many of this wave are still to come -- the win rule waits for it to be back at 0)
        { op: 'block.add', node: B, event: { type: 'timerDone', param: 'wave' }, block: 'setGlobal', args: { name: 'toCome', value: '{perWave}' }, ensure: { match: ['name'] } },
        { op: 'block.add', node: B, event: { type: 'timerDone', param: 'next' }, block: 'ifCompare', args: { what: 'left', op: '>', value: 0 }, ensure: { match: ['what'] } },
        { op: 'block.add', node: B, event: { type: 'timerDone', param: 'next' }, block: 'spawn', args: { object: '{enemy}', x: 0, y: 'self.cy - 20' }, ensure: { match: ['object'] } },
        { op: 'block.add', node: B, event: { type: 'timerDone', param: 'next' }, block: 'addVar', args: { name: 'left', of: '', amount: -1 }, ensure: { match: ['name'] } },
        { op: 'block.add', node: B, event: { type: 'timerDone', param: 'next' }, block: 'addGlobal', args: { name: 'toCome', amount: -1 }, ensure: { match: ['name'] } },
      ],
    },
    {
      kind: 'ops', title: 'A tap builds a {tower} for 💰 {cost}',
      teach: { feature: 'currencies', how: 'Game tab › 🌍 Game variables › money 30; {base}’s 👆 When screen is tapped › 💰 Pay {cost} money (stop if there isn’t enough), Create {tower} at the finger.' },
      ops: [
        { op: 'var.set', name: 'money', value: 30 },
        { op: 'block.add', node: B, event: { type: 'tapScreen' }, block: 'spend', args: { amount: '{cost}', currency: 'money', fail: 'stop' }, ensure: { match: ['currency'] } },
        { op: 'block.add', node: B, event: { type: 'tapScreen' }, block: 'spawn', args: { object: '{tower}', x: 'game.pointer.x - 20', y: 'game.pointer.y - 20' }, ensure: { match: ['object'] } },
        { op: 'block.add', node: B, event: { type: 'step' }, block: 'setHud', args: { text: '🌊 waves left: {{wavesLeft}}   💰 {{money}}   👆 a {tower}: {cost}' }, ensure: {} },
      ],
    },
    {
      kind: 'ops', title: 'Won when the waves are over, every {enemy} sent and none left; lost when the lives run out',
      teach: { feature: 'win-lose', how: 'Game tab › 🏁 Win & lose: won when 🔢 wavesLeft falls to 0, 🔢 toCome falls to 0 and 👾 none left of {enemy} (all of them at once); lost when 🖤 lives run out.' },
      ops: [{ op: 'rules.set', rules: { win: [{ kind: 'var', name: 'wavesLeft', value: 0, below: true }, { kind: 'var', name: 'toCome', value: 0, below: true }, { kind: 'clear', who: '{enemy}' }], winAll: true, lose: [{ kind: 'lives' }] } }],
    },
  ],
  checks: [
    { kind: 'placed', node: '{base}', text: 'The {base} is in the room' },
    { kind: 'placed', node: '{tower}', text: '{tower}s are in the room' },
    { kind: 'behaviour', node: '{tower}', id: 'autoShooter', text: '{tower}s shoot {enemy}s' },
    { kind: 'behaviour', node: '{enemy}', id: 'health', text: '{enemy}s can be stopped ({hits} hits)' },
    { kind: 'event', node: '{base}', event: { type: 'timerDone', param: 'wave' }, text: 'The {base} sends waves of {enemy}s' },
    { kind: 'event', node: '{enemy}', event: { type: 'stateEnter', param: 'path' }, text: '{enemy}s follow the path {pathName}' },
    { kind: 'var', name: 'wavesLeft', text: '🌐 wavesLeft counts the waves still to come' },
    { kind: 'var', name: 'toCome', text: '🌐 toCome counts the {enemy}s of a wave still to come' },
    { kind: 'rules', text: '🏁 Won once the last wave’s {enemy}s are all sent and stopped; lost when the lives run out' },
  ],
};
