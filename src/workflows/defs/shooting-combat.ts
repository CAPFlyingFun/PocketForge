// workflows/defs/shooting-combat.ts
// ------------------------------------------------------------
// 🔫 SHOOTING & COMBAT: who shoots -- by itself at the nearest target, while a key is held, or at the finger while the
// screen is held -- what it shoots, at what, how fast the shots fly and how often it fires; the targets get ❤️ hit
// points (each hit takes one, a point for each one stopped); and new targets keep coming in at the room's edges.
//
// The ways to fire: 🔫 Auto-shooter (by itself, or at the finger), or the shooter's own ⌨️ "While key … is held"
// event (⏳ Only continue if ready → 🔫 Shoot … where I face). Its variable `shoots` says which way it fires (the key's
// event goes on only for "key"), so run again with another way, nothing fires twice. New targets come by a named
// ⏲ timer on the shooter ("new …"), a few at a time (Only continue if there are fewer than …).
// ------------------------------------------------------------
import type { WorkflowDef } from '../types';

const S = { name: '{shooter}' };
/** Where the first targets go, in a room 800 by 400. */
const TARGETS: [number, number][] = [[560, 120], [640, 300]];

export const shootingCombat: WorkflowDef = {
  id: 'pf.shooting-combat',
  name: 'Shooting & combat',
  icon: '🔫',
  version: 1,
  what: 'Something that shoots -- by itself, with a key, or at the finger -- at targets with hit points, and more targets coming in.',
  words: 'shoot shoots shooting shooter shot shots gun guns fire firing bullet bullets laser lasers blaster arrow arrows combat fight fighting battle attack kill enemies enemy targets target space shooter spaceship turret aim',
  steps: [
    {
      id: 'shooter', ask: 'Who shoots?', kind: 'node', from: 'nodes', allowNew: true, must: true, default: 'Player',
      teach: { feature: 'new-object', how: 'Pick the node in Assets › 🔷 Nodes — or ＋ make one.' },
    },
    {
      id: 'how', ask: 'How does {shooter} fire?', kind: 'choice', default: 'auto',
      options: [
        { value: 'auto', label: 'by itself, at the nearest target', icon: '🔫' },
        { value: 'key', label: 'while a key is held', icon: '⌨️' },
        { value: 'tap', label: 'at the finger, while the screen is held', icon: '👆' },
      ],
      teach: { feature: 'behaviour-autoshooter', how: 'Node tab › 🧲 Behaviours › ＋ Add behaviour › ❤️ Health & fighting › 🔫 Auto-shooter — or your own ⌨️ While key … is held event with 🔫 Shoot … where I face.' },
    },
    {
      id: 'key', ask: 'Which key fires?', kind: 'key', default: 'Space', when: { step: 'how', is: 'key' },
      teach: { feature: 'events', how: 'Node tab › Events › ＋ Add event › ⌨️ While key … is held.' },
    },
    {
      id: 'range', ask: 'How far away can {shooter} hit a target? (px)', kind: 'number', default: 600, min: 20, max: 5000, when: { step: 'how', is: 'auto' },
      teach: { feature: 'behaviour-autoshooter', how: '🔫 Auto-shooter’s card › Range (px).' },
    },
    {
      id: 'bullet', ask: 'What does {shooter} shoot?', notPlayer: true, kind: 'node', from: 'nodes', allowNew: true, default: 'Bullet',
      teach: { feature: 'spawn', how: 'A small node for a shot (＋ in Assets, 🔸): each shot is a copy of it.' },
    },
    {
      id: 'target', ask: 'What does {shooter} shoot at?', kind: 'node', from: 'notPlayable', allowNew: true, default: 'Enemy',
      teach: { feature: 'new-object', how: 'Pick the node — or ＋ make one (👾).' },
    },
    {
      id: 'hits', ask: 'How many hits does it take to stop a {target}?', kind: 'number', default: 3, min: 1, max: 1000,
      teach: { feature: 'behaviour-health', how: '{target}’s ❤️ Health & damage › Most hit points; Hit by shots: “{bullet} 1”.' },
    },
    {
      id: 'speed', ask: 'How fast do {bullet}s fly? (px a frame)', kind: 'number', default: 8, min: 1, max: 60,
      teach: { feature: 'behaviour-autoshooter', how: '🔫 Auto-shooter’s card › Shot speed (or the Shoot block’s speed).' },
    },
    {
      id: 'every', ask: 'How often can {shooter} fire? (seconds between shots)', kind: 'number', default: 0.5, min: 0.05, max: 10,
      teach: { feature: 'behaviour-autoshooter', how: '🔫 Auto-shooter’s card › Every (s) (or ⏳ Only continue if ready).' },
    },
    {
      id: 'spawnEvery', ask: 'A new {target} comes every how many seconds?', kind: 'number', default: 3, min: 0.5, max: 120,
      teach: { feature: 'timers', how: '{shooter}’s ✨ When created › ⏲ Start timer “new {target}” (repeats); its ⏲ When timer runs out makes one.' },
    },
    {
      id: 'most', ask: 'How many {target}s at once, at most? (0: no new ones come)', kind: 'number', default: 6, min: 0, max: 100,
      teach: { feature: 'spawn', how: 'Only continue if there are fewer than … {target}, before Create {target}.' },
    },
  ],
  makes: [
    {
      kind: 'ops', title: '{shooter} is in the room',
      teach: { feature: 'place', how: 'Put one in the room with ➕ Place.' },
      ops: [
        { op: 'node.ensure', name: '{shooter}', look: { emoji: '🙂' } },
        { op: 'copy.ensure', node: S, count: 1, at: [[160, 200]] },
      ],
    },
    {
      kind: 'ops', title: '{bullet}: a shot, gone once it’s off the screen',
      teach: { feature: 'events', how: '{bullet}’s 🚪 When it leaves the screen › Destroy this.' },
      ops: [
        { op: 'node.ensure', name: '{bullet}', look: { emoji: '🔸', w: 14, h: 14 } },
        { op: 'block.add', node: { name: '{bullet}' }, event: { type: 'offscreen' }, block: 'destroySelf', args: {}, ensure: {} },
      ],
    },
    {
      kind: 'ops', title: '{target}s to shoot at',
      teach: { feature: 'place', how: 'Make the node (＋ in Assets), then ➕ Place a couple.' },
      ops: [
        { op: 'node.ensure', name: '{target}', look: { emoji: '👾' } },
        { op: 'copy.ensure', node: { name: '{target}' }, count: 2, at: TARGETS },
      ],
    },
    {
      kind: 'ops', title: 'A {target} takes {hits} hits from {bullet}s; each one stopped is a point',
      teach: { feature: 'behaviour-health', how: '{target}: 🧲 Behaviours › ＋ ❤️ Health & damage (Most hit points {hits}, Hit by shots “{bullet} 1”); its 📨 died event › Add 1 to score.' },
      ops: [
        { op: 'behaviour.ensure', node: { name: '{target}' }, id: 'health', settings: { most: '{hits}', shots: '{bullet} 1', end: 'destroy', bar: 'hurt' } },
        { op: 'block.add', node: { name: '{target}' }, event: { type: 'message', param: 'died' }, block: 'addScore', args: { amount: 1 }, ensure: {} },
        { op: 'setting.set', key: 'showScore', value: true },
      ],
    },
    {
      kind: 'ops', title: '{shooter} fires: {how}',
      teach: { feature: 'variables', how: '{shooter}’s variable shoots (Node tab › 📦 Variables): auto, key or tap.' },
      ops: [{ op: 'var.set', node: S, name: 'shoots', value: '{how}' }],
    },
    {
      kind: 'ops', title: '{shooter} fires {bullet}s at the nearest {target} within {range} px, every {every} s', when: { step: 'how', is: 'auto' },
      teach: { feature: 'behaviour-autoshooter', how: 'Node tab › 🧲 Behaviours › ＋ Add behaviour › ❤️ Health & fighting › 🔫 Auto-shooter: Shoots {bullet}, At 🎯 the nearest target, Target {target}.' },
      ops: [{ op: 'behaviour.ensure', node: S, id: 'autoShooter', settings: { shot: '{bullet}', aim: 'target', target: '{target}', range: '{range}', every: '{every}', speed: '{speed}', turn: 'none', point: '' } }],
    },
    {
      kind: 'ops', title: '{shooter} fires {bullet}s at the finger while the screen is held', when: { step: 'how', is: 'tap' },
      teach: { feature: 'behaviour-autoshooter', how: '🔫 Auto-shooter: At 👆 the finger, while it’s held.' },
      ops: [{ op: 'behaviour.ensure', node: S, id: 'autoShooter', settings: { shot: '{bullet}', aim: 'finger', every: '{every}', speed: '{speed}', turn: 'none', point: '' } }],
    },
    {
      kind: 'ops', title: '{shooter} fires {bullet}s while {key} is held', when: { step: 'how', is: 'key' },
      teach: { feature: 'spawn', how: '{shooter}’s ⌨️ While key {key} is held: ⏳ Only continue if ready (every {every} s), then 🔫 Shoot {bullet} where I face.' },
      ops: [
        { op: 'behaviour.remove', node: S, id: 'autoShooter' },
        { op: 'block.add', node: S, event: { type: 'keyHold', param: '{key}' }, block: 'ifCode', args: { condition: 'self.vars.shoots === \'key\'' }, ensure: { match: ['condition'] } },
        { op: 'block.add', node: S, event: { type: 'keyHold', param: '{key}' }, block: 'ifReady', args: { name: 'fire', seconds: '{every}' }, ensure: { match: ['name'] } },
        { op: 'block.add', node: S, event: { type: 'keyHold', param: '{key}' }, block: 'shootForward', args: { object: '{bullet}', speed: '{speed}' }, ensure: { match: ['object'] } },
      ],
    },
    {
      kind: 'ops', title: 'A new {target} comes in every {spawnEvery} s, up to {most} at once',
      teach: { feature: 'timers', how: '{shooter}: ✨ When created › ⏲ Start timer “new {target}” for {spawnEvery} s (it starts again); ⏲ When timer “new {target}” runs out › Only continue if there are fewer than {most} {target}, Create {target} at an edge.' },
      ops: [
        { op: 'block.add', node: S, event: { type: 'create' }, block: 'timerStart', args: { name: 'new {target}', seconds: '{spawnEvery}', repeat: 'repeat', whose: 'mine', offline: 'no' }, ensure: { match: ['name'] } },
        { op: 'block.add', node: S, event: { type: 'timerDone', param: 'new {target}' }, block: 'capCopies', args: { n: '{most}', object: '{target}' }, ensure: { match: ['object'] } },
        { op: 'block.add', node: S, event: { type: 'timerDone', param: 'new {target}' }, block: 'spawn', args: { object: '{target}', x: 'random(0, 1) < 0.5 ? 0 : game.width - 40', y: 'random(0, game.height - 40)' }, ensure: { match: ['object'] } },
      ],
    },
  ],
  checks: [
    { kind: 'node', node: '{bullet}', text: '{bullet} is in the game, to be shot' },
    { kind: 'behaviour', node: '{target}', id: 'health', text: '{target}s can be shot down ({hits} hits)' },
    { kind: 'behaviour', node: '{shooter}', id: 'autoShooter', text: '{shooter} fires at {target}s within {range} px' },
    { kind: 'event', node: '{shooter}', event: { type: 'keyHold', param: '{key}' }, text: '{shooter} fires while {key} is held' },
    { kind: 'event', node: '{shooter}', event: { type: 'timerDone', param: 'new {target}' }, text: 'New {target}s come in' },
  ],
};
