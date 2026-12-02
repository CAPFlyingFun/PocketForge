// workflows/defs/health-damage.ts
// ------------------------------------------------------------
// ❤️ HEALTH & DAMAGE: who has hit points and how many, what hurts it (a hazard it touches, or a shot used up as it
// hits) and by how much, a health bar over it, and what happens at 0 -- destroyed, back where it started after a
// wait, or game over. One 🧲 behaviour (❤️ Health & damage), set from the answers: run again, its settings change.
// It's hurt by 📨 "damage" and "attack" too (🎯 Follow & attack's enemies send "attack").
// ------------------------------------------------------------
import type { WorkflowDef } from '../types';

export const healthDamage: WorkflowDef = {
  id: 'pf.health-damage',
  name: 'Health & damage',
  icon: '❤️',
  version: 1,
  what: 'Hit points for a node: hurt by what it touches or what hits it, a health bar over it, and what happens when they run out.',
  words: 'health hp hit points hitpoints damage hurt hurts hit hits life lives heal die dies dying death dead respawn come back game over spike spikes lava hazard bullet health bar bar invincible armour armor',
  steps: [
    {
      id: 'who', ask: 'Who has health?', kind: 'node', from: 'nodes', allowNew: true, must: true, default: 'Player',
      teach: { feature: 'behaviour-health', how: 'Pick the node in Assets › 🔷 Nodes; health is one of its behaviours (Node tab › 🧲 Behaviours).' },
    },
    {
      id: 'most', ask: 'How many hit points does {who} have?', kind: 'number', default: 5, min: 1, max: 100000,
      teach: { feature: 'behaviour-health', how: '❤️ Health & damage’s card › Most hit points.' },
    },
    {
      id: 'hurtBy', ask: 'What hurts {who}?', notPlayer: true, kind: 'node', from: 'nodes', allowNew: true, default: 'Spike',
      options: [{ value: '', label: 'only what attacks it (📨 damage, attack)', icon: '📨' }],
      teach: { feature: 'behaviour-health', how: '❤️ Health & damage’s card › Hurt by touching (a hazard that stays) or Hit by shots (used up as they hit).' },
    },
    {
      id: 'hurtHow', ask: 'Does a {hurtBy} stay, or is it used up as it hits?', kind: 'choice', default: 'touch', when: { step: 'hurtBy', given: true },
      options: [
        { value: 'touch', label: 'it stays (a hazard: it hurts again while touched)', icon: '🌵' },
        { value: 'shot', label: 'it’s used up as it hits (a shot)', icon: '🔫' },
      ],
      teach: { feature: 'behaviour-health', how: 'Its name goes in Hurt by touching, or in Hit by shots.' },
    },
    {
      id: 'hit', ask: 'How much does a hit from a {hurtBy} take?', kind: 'number', default: 1, min: 0, max: 100000, when: { step: 'hurtBy', given: true },
      teach: { feature: 'behaviour-health', how: 'After its name: Spike 3 takes 3 (no number: 1).' },
    },
    {
      id: 'bar', ask: 'A health bar over {who}?', kind: 'choice', default: 'hurt',
      options: [
        { value: 'hurt', label: 'once it’s hurt', icon: '🩹' },
        { value: 'always', label: 'always', icon: '📊' },
        { value: 'never', label: 'never', icon: '🚫' },
      ],
      teach: { feature: 'health-bar', how: '❤️ Health & damage’s card › Health bar over it.' },
    },
    {
      id: 'end', ask: 'What happens when {who} has none left?', kind: 'choice', default: 'destroy',
      options: [
        { value: 'destroy', label: 'it’s destroyed', icon: '💥' },
        { value: 'respawn', label: 'it goes back where it started, after a wait', icon: '↩️' },
        { value: 'over', label: 'game over', icon: '💀' },
      ],
      teach: { feature: 'behaviour-health', how: '❤️ Health & damage’s card › At 0.' },
    },
    {
      id: 'wait', ask: 'Back after how many seconds?', kind: 'number', default: 2, min: 0, max: 120, when: { step: 'end', is: 'respawn' },
      teach: { feature: 'behaviour-health', how: '❤️ Health & damage’s card › Back after (s).' },
    },
  ],
  makes: [
    {
      kind: 'ops', title: '{who} is in the room',
      teach: { feature: 'place', how: 'Put one in the room with ➕ Place.' },
      ops: [
        { op: 'node.ensure', name: '{who}', look: { emoji: '🙂' } },
        { op: 'copy.ensure', node: { name: '{who}' }, count: 1, at: [[160, 200]] },
      ],
    },
    {
      kind: 'ops', title: '{hurtBy}: what hurts {who}', when: { step: 'hurtBy', given: true },
      teach: { feature: 'new-object', how: 'Make a node for it (＋ in Assets) and give it a look.' },
      ops: [{ op: 'node.ensure', name: '{hurtBy}', look: { emoji: '🌵' } }],
    },
    {
      kind: 'ops', title: 'Some {hurtBy}s in the room to watch out for', when: { step: 'hurtHow', is: 'touch' },
      teach: { feature: 'place', how: 'Put a few in the room with ➕ Place.' },
      ops: [{ op: 'copy.ensure', node: { name: '{hurtBy}' }, count: 2, at: [[420, 200], [600, 120]] }],
    },
    {
      kind: 'ops', title: '{who} has {most} hit points, a health bar {bar}, and at 0 {end}',
      teach: { feature: 'behaviour-health', how: 'Node tab › 🧲 Behaviours › ＋ Add behaviour › ❤️ Health & fighting › ❤️ Health & damage; set Most hit points, Health bar over it and At 0.' },
      ops: [{ op: 'behaviour.ensure', node: { name: '{who}' }, id: 'health', settings: { most: '{most}', bar: '{bar}', end: '{end}' } }],
    },
    {
      kind: 'ops', title: 'Touching a {hurtBy} takes {hit}', when: { step: 'hurtHow', is: 'touch' },
      teach: { feature: 'behaviour-health', how: '❤️ Health & damage’s card › Hurt by touching: “{hurtBy} {hit}”.' },
      ops: [{ op: 'behaviour.ensure', node: { name: '{who}' }, id: 'health', settings: { touch: '{hurtBy} {hit}', shots: '' } }],
    },
    {
      kind: 'ops', title: 'A {hurtBy} that hits takes {hit}, and is used up', when: { step: 'hurtHow', is: 'shot' },
      teach: { feature: 'behaviour-health', how: '❤️ Health & damage’s card › Hit by shots: “{hurtBy} {hit}”.' },
      ops: [{ op: 'behaviour.ensure', node: { name: '{who}' }, id: 'health', settings: { shots: '{hurtBy} {hit}', touch: '' } }],
    },
    {
      kind: 'ops', title: 'Only what attacks {who} hurts it', when: { step: 'hurtBy', given: false },
      teach: { feature: 'behaviour-health', how: '❤️ Health & damage’s card › leave Hurt by touching and Hit by shots blank: 📨 damage and attack messages still hurt it.' },
      ops: [{ op: 'behaviour.ensure', node: { name: '{who}' }, id: 'health', settings: { touch: '', shots: '' } }],
    },
    {
      kind: 'ops', title: '{who} comes back after {wait} s', when: { step: 'end', is: 'respawn' },
      teach: { feature: 'behaviour-health', how: '❤️ Health & damage’s card › Back after (s).' },
      ops: [{ op: 'behaviour.ensure', node: { name: '{who}' }, id: 'health', settings: { wait: '{wait}' } }],
    },
  ],
  checks: [
    { kind: 'behaviour', node: '{who}', id: 'health', text: '{who} has hit points' },
    { kind: 'placed', node: '{who}', text: '{who} is in the room' },
    { kind: 'node', node: '{hurtBy}', text: '{hurtBy} is in the game, to hurt {who}' },
  ],
};
