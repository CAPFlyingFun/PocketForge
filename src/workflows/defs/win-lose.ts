// workflows/defs/win-lose.ts
// ------------------------------------------------------------
// 🏁 WIN & LOSE: how a room is won (a score, none left of a node, reaching a node, surviving, a variable) and lost
// (none of the player left, lives, health, time running out, a variable falling), ⭐ stars if you like -- as the
// game's 🏁 Win & lose rules (Game tab), or one room's own. No events: the game checks them every frame.
//
// A part for each way to win, each way to lose and the stars, each a rules.set: the engine puts the run's rules
// together into ONE (workflows/engine.ts), so they add up -- and run again, the rules are replaced by the new ones.
// ------------------------------------------------------------
import type { Op } from '../../ops/types';
import type { GameRule, WinLoseRules } from '../../types';
import type { WorkflowDef } from '../types';
import { filledNumber } from '../engine';

/** A rules.set of these ways to win and lose (and more), where the answers say: the game's, or a room's own. */
const rules = (win: GameRule[], lose: GameRule[], more: Partial<WinLoseRules> = {}): Op => ({ op: 'rules.set', room: { name: '{room}' }, rules: { win, lose, ...more } });

export const winLose: WorkflowDef = {
  id: 'pf.win-lose',
  name: 'Win & lose',
  icon: '🏁',
  version: 1,
  what: 'How a room is won and lost -- a score, none left, reaching a flag, surviving; lives, health, time running out -- and ⭐ stars.',
  words: 'win wins winning won lose loses losing lost game over level complete goal goals rules rule end finish beat stars score target survive timer countdown lives health flag exit how do i win how is it won',
  steps: [
    {
      id: 'where', ask: 'For the whole game, or one room?', kind: 'choice', default: 'game',
      options: [
        { value: 'game', label: 'the whole game (every room)', icon: '🌐' },
        { value: 'room', label: 'one room’s own', icon: '🚪' },
      ],
      teach: { feature: 'win-lose', how: 'Game tab › 🏁 Win & lose: 🌐 The game’s rules, or 🚪 a room’s own.' },
    },
    { id: 'room', ask: 'Which room?', kind: 'choice', from: 'rooms', when: { step: 'where', is: 'room' }, teach: { feature: 'rooms', how: 'Pick the room over the room view, then 🚪 its own rules.' } },
    {
      id: 'win', ask: 'How is it won?', kind: 'choice', default: 'score',
      options: [
        { value: 'score', label: 'the score reaches a number', icon: '🏆' },
        { value: 'clear', label: 'none left of a node (every enemy gone, every coin collected)', icon: '👾' },
        { value: 'reach', label: 'the player reaches a node (a flag, the exit)', icon: '🏁' },
        { value: 'time', label: 'surviving for some seconds', icon: '⏱' },
        { value: 'var', label: 'a game variable reaches a number', icon: '🔢' },
        { value: 'none', label: 'it isn’t won (only lost)', icon: '🚫' },
      ],
      teach: { feature: 'win-lose', how: 'Game tab › 🏁 Win & lose › Won when › ＋.' },
    },
    { id: 'winScore', ask: 'What score wins?', kind: 'number', default: 10, min: 1, max: 1000000, when: { step: 'win', is: 'score' }, teach: { feature: 'win-lose', how: '🏆 The score reaches… (points made in the room).' } },
    { id: 'winClear', ask: 'None left of which node?', kind: 'node', from: 'notPlayable', when: { step: 'win', is: 'clear' }, teach: { feature: 'win-lose', how: '👾 None left of a node: pick the node.' } },
    { id: 'winReach', ask: 'Which node does the player reach?', notPlayer: true, kind: 'node', from: 'nodes', allowNew: true, default: 'Flag', when: { step: 'win', is: 'reach' }, teach: { feature: 'win-lose', how: '🏁 Reaching a node: pick it (and put one in the room).' } },
    { id: 'winTime', ask: 'Won after surviving how many seconds?', kind: 'number', default: 60, min: 1, max: 36000, when: { step: 'win', is: 'time' }, teach: { feature: 'win-lose', how: '⏱ Surviving for some seconds.' } },
    { id: 'winVar', ask: 'Which game variable?', kind: 'text', from: 'globals', default: 'coins', when: { step: 'win', is: 'var' }, teach: { feature: 'globals', how: '🔢 A variable or 💰 currency reaches…: one of the 🌍 Game variables (Game tab).' } },
    { id: 'winVarAt', ask: 'Won when {winVar} reaches…?', kind: 'number', default: 10, when: { step: 'win', is: 'var' }, teach: { feature: 'win-lose', how: 'The number it reaches.' } },
    {
      id: 'lose', ask: 'How is it lost?', kind: 'choice', default: 'clear',
      options: [
        { value: 'clear', label: 'none of the player left', icon: '💀' },
        { value: 'lives', label: 'lives run out', icon: '🖤' },
        { value: 'health', label: 'health runs out', icon: '💔' },
        { value: 'time', label: 'time runs out', icon: '⏳' },
        { value: 'var', label: 'a game variable falls to a number', icon: '🔢' },
        { value: 'none', label: 'it isn’t lost', icon: '🚫' },
      ],
      teach: { feature: 'win-lose', how: 'Game tab › 🏁 Win & lose › Lost when › ＋.' },
    },
    { id: 'lives', ask: 'How many lives?', kind: 'number', default: 3, min: 1, max: 99, when: { step: 'lose', is: 'lives' }, teach: { feature: 'lives', how: 'Game tab › 🎮 Game & screen › ❤️ Lives (hearts at the top; Change lives by -1 takes one).' } },
    { id: 'health', ask: 'How much health? (a bar at the top)', kind: 'number', default: 100, min: 1, max: 100000, when: { step: 'lose', is: 'health' }, teach: { feature: 'lives', how: 'Game tab › 🎮 Game & screen › ❤️ Health (Change health by -10 hurts).' } },
    { id: 'loseTime', ask: 'Time runs out after how many seconds?', kind: 'number', default: 90, min: 1, max: 36000, when: { step: 'lose', is: 'time' }, teach: { feature: 'win-lose', how: '⏳ Time runs out.' } },
    { id: 'loseVar', ask: 'Which game variable?', kind: 'text', from: 'globals', default: 'base', when: { step: 'lose', is: 'var' }, teach: { feature: 'globals', how: '🔢 A variable falls to…: one of the 🌍 Game variables (Game tab).' } },
    { id: 'loseVarAt', ask: 'Lost when {loseVar} falls to…?', kind: 'number', default: 0, when: { step: 'lose', is: 'var' }, teach: { feature: 'win-lose', how: 'The number it falls to.' } },
    {
      id: 'stars', ask: 'Give ⭐ stars when it’s won?', kind: 'choice', default: 'none',
      options: [
        { value: 'none', label: 'no stars', icon: '🚫' },
        { value: 'time', label: 'more stars for winning fast', icon: '⏱' },
        { value: 'score', label: 'more stars for a bigger score', icon: '🏆' },
      ],
      teach: { feature: 'win-lose', how: 'Game tab › 🏁 Win & lose › ⭐ Stars.' },
    },
    { id: 'fastThree', ask: '⭐⭐⭐ if won within how many seconds?', kind: 'number', default: 30, min: 1, max: 36000, when: { step: 'stars', is: 'time' }, teach: { feature: 'win-lose', how: '⭐ Stars by time: three within so many seconds.' } },
    { id: 'fastTwo', ask: '⭐⭐ if won within how many seconds?', kind: 'number', default: 60, min: 1, max: 36000, when: { step: 'stars', is: 'time' }, teach: { feature: 'win-lose', how: '⭐ Stars by time: two within so many seconds (more: one star).' } },
    { id: 'scoreThree', ask: '⭐⭐⭐ for a score of at least…?', kind: 'number', default: 30, min: 1, max: 1000000, when: { step: 'stars', is: 'score' }, teach: { feature: 'win-lose', how: '⭐ Stars by score: three at so many points.' } },
    { id: 'scoreTwo', ask: '⭐⭐ for a score of at least…?', kind: 'number', default: 15, min: 1, max: 1000000, when: { step: 'stars', is: 'score' }, teach: { feature: 'win-lose', how: '⭐ Stars by score: two at so many points (less: one star).' } },
  ],
  makes: [
    // ---- the ways to win ----
    { kind: 'ops', when: { step: 'win', is: 'score' }, title: 'Won when the score reaches {winScore}', teach: { feature: 'win-lose', how: '🏁 Win & lose › Won when › ＋ › 🏆 The score reaches… {winScore}.' }, ops: [rules([{ kind: 'score', value: filledNumber('{winScore}') }], [])] },
    { kind: 'ops', when: { step: 'win', is: 'clear' }, title: 'Won when none of {winClear} are left', teach: { feature: 'win-lose', how: '🏁 Win & lose › Won when › ＋ › 👾 None left of {winClear}.' }, ops: [rules([{ kind: 'clear', who: '{winClear}' }], [])] },
    {
      kind: 'ops', when: { step: 'win', is: 'reach' }, title: 'Won when the player reaches {winReach}',
      teach: { feature: 'win-lose', how: '🏁 Win & lose › Won when › ＋ › 🏁 Reaching {winReach}; put a {winReach} in the room with ➕ Place.' },
      ops: [
        { op: 'node.ensure', name: '{winReach}', look: { emoji: '🚩' } },
        { op: 'copy.ensure', node: { name: '{winReach}' }, count: 1, at: [[720, 200]] },
        rules([{ kind: 'reach', what: '{winReach}' }], []),
      ],
    },
    { kind: 'ops', when: { step: 'win', is: 'time' }, title: 'Won by surviving {winTime} s', teach: { feature: 'win-lose', how: '🏁 Win & lose › Won when › ＋ › ⏱ Surviving {winTime} s.' }, ops: [rules([{ kind: 'time', value: filledNumber('{winTime}') }], [])] },
    { kind: 'ops', when: { step: 'win', is: 'var' }, title: 'Won when 🌐 {winVar} reaches {winVarAt}', teach: { feature: 'win-lose', how: '🏁 Win & lose › Won when › ＋ › 🔢 {winVar} reaches {winVarAt}.' }, ops: [rules([{ kind: 'var', name: '{winVar}', value: filledNumber('{winVarAt}') }], [])] },
    { kind: 'ops', when: { step: 'win', is: 'none' }, title: 'It isn’t won', teach: { feature: 'win-lose', how: '🏁 Win & lose › Won when: none.' }, ops: [rules([], [])] },
    // ---- the ways to lose ----
    { kind: 'ops', when: { step: 'lose', is: 'clear' }, title: 'Lost when none of the player are left', teach: { feature: 'win-lose', how: '🏁 Win & lose › Lost when › ＋ › 💀 None left of the player (🎮 Playable nodes).' }, ops: [rules([], [{ kind: 'clear' }])] },
    {
      kind: 'ops', when: { step: 'lose', is: 'lives' }, title: 'Lost when the {lives} lives run out',
      teach: { feature: 'lives', how: 'Game tab › 🎮 Game & screen › ❤️ Lives {lives}; then 🏁 Win & lose › Lost when › ＋ › 🖤 Lives run out.' },
      ops: [{ op: 'setting.set', key: 'lives', value: '{lives}' }, rules([], [{ kind: 'lives' }])],
    },
    {
      kind: 'ops', when: { step: 'lose', is: 'health' }, title: 'Lost when the health ({health}) runs out',
      teach: { feature: 'lives', how: 'Game tab › 🎮 Game & screen › ❤️ Health ({health}); then 🏁 Win & lose › Lost when › ＋ › 💔 Health runs out.' },
      ops: [{ op: 'setting.set', key: 'showHealth', value: true }, { op: 'setting.set', key: 'healthMax', value: '{health}' }, rules([], [{ kind: 'health' }])],
    },
    { kind: 'ops', when: { step: 'lose', is: 'time' }, title: 'Lost when time runs out after {loseTime} s', teach: { feature: 'win-lose', how: '🏁 Win & lose › Lost when › ＋ › ⏳ Time runs out after {loseTime} s.' }, ops: [rules([], [{ kind: 'time', value: filledNumber('{loseTime}') }])] },
    { kind: 'ops', when: { step: 'lose', is: 'var' }, title: 'Lost when 🌐 {loseVar} falls to {loseVarAt}', teach: { feature: 'win-lose', how: '🏁 Win & lose › Lost when › ＋ › 🔢 {loseVar} falls to {loseVarAt}.' }, ops: [rules([], [{ kind: 'var', name: '{loseVar}', value: filledNumber('{loseVarAt}'), below: true }])] },
    { kind: 'ops', when: { step: 'lose', is: 'none' }, title: 'It isn’t lost', teach: { feature: 'win-lose', how: '🏁 Win & lose › Lost when: none.' }, ops: [rules([], [])] },
    // ---- ⭐ stars ----
    { kind: 'ops', when: { step: 'stars', is: 'time' }, title: '⭐⭐⭐ within {fastThree} s, ⭐⭐ within {fastTwo} s', teach: { feature: 'win-lose', how: '🏁 Win & lose › ⭐ Stars by time: three {fastThree}, two {fastTwo}.' }, ops: [rules([], [], { stars: { by: 'time', two: filledNumber('{fastTwo}'), three: filledNumber('{fastThree}') } })] },
    { kind: 'ops', when: { step: 'stars', is: 'score' }, title: '⭐⭐⭐ at {scoreThree} points, ⭐⭐ at {scoreTwo}', teach: { feature: 'win-lose', how: '🏁 Win & lose › ⭐ Stars by score: three {scoreThree}, two {scoreTwo}.' }, ops: [rules([], [], { stars: { by: 'score', two: filledNumber('{scoreTwo}'), three: filledNumber('{scoreThree}') } })] },
    { kind: 'ops', when: { step: 'stars', is: 'none' }, title: 'No stars', teach: { feature: 'win-lose', how: '🏁 Win & lose › ⭐ Stars: none.' }, ops: [rules([], [])] },
  ],
  checks: [
    { kind: 'rules', text: '🏁 The rules are set' },
    { kind: 'node', node: '{winClear}', text: '{winClear} is in the game' },
    { kind: 'placed', node: '{winReach}', text: 'A {winReach} is in the room to reach' },
    { kind: 'var', name: '{winVar}', text: '🌐 {winVar} is one of the game’s variables (Game tab › 🌍 Game variables)' },
    { kind: 'var', name: '{loseVar}', text: '🌐 {loseVar} is one of the game’s variables (Game tab › 🌍 Game variables)' },
  ],
};
