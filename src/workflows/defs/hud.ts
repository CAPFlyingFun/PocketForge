// workflows/defs/hud.ts
// ------------------------------------------------------------
// 📊 SCORE AND HUD: one thing shown at the top of the screen each time it's run -- the score, lives, the player's hit
// points, a timer, or a game variable -- with a label and an icon; a ⏸ pause button; and a "Game over — tap to
// restart" screen. Run it again for the next thing: each has its own place, so they add up, and the same thing run
// again with other answers changes where it is.
//
// What shows where:
//   🏆 the score    the game's own score box, top left (Game tab › 🎮 Game & screen › Show score): its name is the
//                   icon and the label ("🪙 Coins: 12") -- every workflow that scores shows this same box
//   ❤️ lives        the game's own hearts, top left under the score (Game tab › ❤️ Lives): how many it starts with
//   💚 hit points   of the one the player controls (❤️ Health & damage's hp / hpMax), as words with a number
//   ⏱ a timer      the time in this room, counting up -- or down from some seconds, and game over at 0:00 if asked
//   🔢 a variable   one of the game's variables or 💰 currencies (only one the game has: Game tab › 🌍)
// The last three are 📌 screen nodes of their own -- "HUD Health", "HUD Timer", "HUD coins" -- not drawn themselves:
// each draws its line (🖌 Draw (on the screen) › 🔤 Text, pinned to the top right or the top middle, on the line asked
// for; the top left is the game's own score and hearts), and keeps the number it shows in its own variable hudValue
// (🔁 Every frame). Each is its own node, so taking one away is deleting it.
//
//   📊 "HUD"   the HUD's own 📌 node, put on the screen once: the ⏸ pause button, top right (👆 When this is tapped ›
//              Say "⏸ Paused — tap to go on", the game waiting) -- or, with no pause button, not drawn and its tap
//              switched off; and the game over screen's words (💀 When it's lost › Game over "…": the end screen says
//              them, and a tap anywhere on it is ↺ Play again) -- and, if asked, 🖤 When lives run out › Game over.
// Every HUD node is 🔁 carried between rooms, so a game of many rooms keeps its HUD.
//
// Nothing of this sets 🏁 Win & lose rules: the game is lost by its rules, a Game over block, the lives (if asked)
// or the timer (if asked) -- with none of those, the game over screen never comes.
// ------------------------------------------------------------
import type { Op } from '../../ops/types';
import type { WorkflowDef, WorkflowMake, WorkflowStep } from '../types';
import { filledNumber } from '../engine';

const HUD = { name: 'HUD' };
/** GAME TUNING: a line of the HUD is 36 px tall, the first 10 px down; the right-hand ones end 60 px in from the edge,
 *  clear of the ⏸ pause button (36 px, its middle 30 px in). */
const LINE = 36, TOP = 10, RIGHT_IN = 60;
/** Where the ⏸ pause button goes (its middle, on the screen), in a game 800 wide. */
const PAUSE_AT: [number, number][] = [[770, 28]];
/** The paused message: the game waits for a tap. */
const PAUSED = '⏸ Paused — tap to go on';

/** A screen node of the HUD (not drawn itself), put on the screen once, carried between rooms. */
function hudNode(name: string): Op[] {
  return [
    { op: 'node.ensure', name, look: { shape: 'none', w: 40, h: 40 } },
    { op: 'node.flag', node: { name }, flag: 'gui', value: true },
    { op: 'node.flag', node: { name }, flag: 'persistent', value: true },
    { op: 'copy.ensure', node: { name }, count: 1, at: [[400, 20]] },
  ];
}
/**
 * One line of the HUD on a node: its text (an icon, a label and a {name} of what's shown), 📌 pinned to the screen,
 * on a line from the top -- one 🔤 Text block, set where it is when run again (where it's pinned: placeParts).
 */
function lineOps(node: string, text: string, line: string): Op[] {
  return [{
    op: 'block.add', node: { name: node }, event: { type: 'drawGui' }, block: 'drawTextBox',
    args: { text, where: 'pin', y: `${TOP} + ${LINE} * (${line} - 1)`, size: 20, color: '#ffffff' },
    ensure: {},
  }];
}
/** Its line pinned to the top right (clear of the ⏸ button) or the top middle, as its `where` question says. */
function placeParts(node: string, where: string): WorkflowMake[] {
  const at = (pin: 'tr' | 'tc', x: number, said: string): WorkflowMake => ({
    kind: 'ops', when: { step: where, is: pin }, title: `${node}’s line at the ${said}`,
    teach: { feature: 'blocks', how: `${node}’s 🔤 Text › Where: 📌 pinned to the screen › Pinned to: ${said}, x ${x}.` },
    ops: [...hudNode(node), { op: 'block.add', node: { name: node }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { where: 'pin', pin, x }, ensure: {} }],
  });
  return [at('tr', RIGHT_IN, 'top right'), at('tc', 0, 'top middle')];
}
/** A number kept in the HUD node's own variable each frame (hudValue, …), for its line to show -- the first block of
 *  its 🔁 Every frame (so a block after it that stops the frame never stops it). */
const keep = (node: string, name: string, value: string): Op => ({ op: 'block.add', node: { name: node }, event: { type: 'step' }, block: 'setVar', args: { name, of: '', value }, at: 0, ensure: { match: ['name'] } });
/** Where a line goes, asked for each thing shown (so a part knows its node by the question alone). */
const whereStep = (kind: 'var' | 'health' | 'timer'): WorkflowStep => ({
  id: `${kind}Where`, ask: 'Top right, or top middle? (the top left is the score box and hearts)', kind: 'choice', default: 'tr', when: { step: 'show', is: kind },
  options: [
    { value: 'tr', label: 'top right', icon: '↗' },
    { value: 'tc', label: 'top middle', icon: '⬆' },
  ],
  teach: { feature: 'blocks', how: 'The 🔤 Text › Where: 📌 pinned to the screen › Pinned to.' },
});
/** Seconds as m:ss, as code (t: whole seconds). */
const MSS = (t: string) => `(t => Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'))(${t})`;

export const hud: WorkflowDef = {
  id: 'pf.hud',
  name: 'Score and HUD',
  icon: '📊',
  version: 1,
  what: 'The score, lives, hit points, a timer or a variable at the top of the screen with a label and an icon; a pause button; a game over screen.',
  words: 'hud score scores scoreboard show shown display top of the screen label icon lives hearts health hit points timer clock countdown time variable counter coins pause pause button game over gameover restart tap to restart screen ui overlay',
  steps: [
    {
      id: 'show', ask: 'What shows at the top?', kind: 'choice', default: 'score',
      options: [
        { value: 'score', label: 'the score', icon: '🏆' },
        { value: 'var', label: 'a game variable or 💰 currency', icon: '🔢' },
        { value: 'health', label: 'the player’s hit points (❤️ Health & damage)', icon: '💚' },
        { value: 'timer', label: 'a timer', icon: '⏱' },
        { value: 'lives', label: 'lives (❤️ hearts)', icon: '❤️' },
      ],
      teach: { feature: 'score', how: 'The score and lives are the game’s own (Game tab › 🎮 Game & screen); anything else is a 📌 node of yours with a 🖌 Draw (on the screen) event.' },
    },
    // ---- 🏆 the score ----
    {
      id: 'scoreLabel', ask: 'What is the score called? (the score box’s words: 36 letters at the most)', kind: 'text', default: 'Score', when: { step: 'show', is: 'score' },
      teach: { feature: 'score', how: 'Game tab › 🎮 Game & screen › What the score is called.' },
    },
    {
      id: 'scoreIcon', ask: 'Its icon?', kind: 'emoji', default: '🏆', when: { step: 'show', is: 'score' },
      teach: { feature: 'score', how: 'An emoji at the start of what the score is called.' },
    },
    // ---- ❤️ lives ----
    {
      id: 'lives', ask: 'How many lives does the game start with? (❤️ hearts, top left)', kind: 'number', default: 3, min: 1, max: 99, when: { step: 'show', is: 'lives' },
      teach: { feature: 'lives', how: 'Game tab › 🎮 Game & screen › ❤️ Lives (Change lives by -1 takes one).' },
    },
    // ---- 🔢 a variable ----
    {
      id: 'varName', ask: 'Which variable?', kind: 'choice', from: 'globals', when: { step: 'show', is: 'var' },
      teach: { feature: 'globals', how: 'Game tab › 🌍 Game variables (or 💰 Currencies) has the game’s.' },
    },
    {
      id: 'varLabel', ask: 'Its label?', kind: 'text', default: '{varName}', when: { step: 'show', is: 'var' },
      teach: { feature: 'blocks', how: 'HUD {varName}’s 🖌 Draw (on the screen) › 🔤 Text: the words before {{varName}}.' },
    },
    {
      id: 'varIcon', ask: 'Its icon?', kind: 'emoji', default: '⭐', when: { step: 'show', is: 'var' },
      teach: { feature: 'blocks', how: 'An emoji at the start of the 🔤 Text.' },
    },
    {
      id: 'varLine', ask: 'On which line from the top? (1: the top line)', kind: 'number', default: 3, min: 1, max: 8, when: { step: 'show', is: 'var' },
      teach: { feature: 'blocks', how: 'The 🔤 Text’s y: 10 px down, 36 more for each line under the first.' },
    },
    // ---- 💚 hit points ----
    {
      id: 'hpVar', ask: 'Which of the player’s variables holds the hit points? (❤️ Health & damage’s is hp)', kind: 'text', from: 'vars', default: 'hp', when: { step: 'show', is: 'health' },
      teach: { feature: 'behaviour-health', how: '❤️ Health & damage’s card › its variable (hp, and its most hpMax).' },
    },
    {
      id: 'healthLabel', ask: 'Its label?', kind: 'text', default: 'Health', when: { step: 'show', is: 'health' },
      teach: { feature: 'blocks', how: 'HUD Health’s 🔤 Text: the words before the number.' },
    },
    {
      id: 'healthIcon', ask: 'Its icon?', kind: 'emoji', default: '💚', when: { step: 'show', is: 'health' },
      teach: { feature: 'blocks', how: 'An emoji at the start of the 🔤 Text.' },
    },
    {
      id: 'healthLine', ask: 'On which line from the top? (1: the top line)', kind: 'number', default: 1, min: 1, max: 8, when: { step: 'show', is: 'health' },
      teach: { feature: 'blocks', how: 'The 🔤 Text’s y: 10 px down, 36 more for each line under the first.' },
    },
    // ---- ⏱ a timer ----
    {
      id: 'timerHow', ask: 'Which way does it count?', kind: 'choice', default: 'up', when: { step: 'show', is: 'timer' },
      options: [
        { value: 'up', label: 'up: the time in this room', icon: '⏱' },
        { value: 'down', label: 'down from some seconds', icon: '⏳' },
      ],
      teach: { feature: 'variables', how: 'HUD Timer’s 🔁 Every frame › Set hudValue to the time (game.roomTime: seconds in this room).' },
    },
    {
      id: 'timerFrom', ask: 'Down from how many seconds?', kind: 'number', default: 60, min: 1, max: 36000, when: { step: 'timerHow', is: 'down' },
      teach: { feature: 'variables', how: 'HUD Timer’s variable hudFrom.' },
    },
    {
      id: 'timeUp', ask: 'At 0:00, is it game over?', kind: 'bool', default: true, when: { step: 'timerHow', is: 'down' },
      teach: { feature: 'variables', how: 'HUD Timer’s variable endsGame (true / false): its 🔁 Every frame ends the game at 0:00 only when it’s true.' },
    },
    {
      id: 'timerLabel', ask: 'Its label?', kind: 'text', default: 'Time', when: { step: 'show', is: 'timer' },
      teach: { feature: 'blocks', how: 'HUD Timer’s 🔤 Text: the words before the time.' },
    },
    {
      id: 'timerIcon', ask: 'Its icon?', kind: 'emoji', default: '⏱️', when: { step: 'show', is: 'timer' },
      teach: { feature: 'blocks', how: 'An emoji at the start of the 🔤 Text.' },
    },
    {
      id: 'timerLine', ask: 'On which line from the top? (1: the top line)', kind: 'number', default: 2, min: 1, max: 8, when: { step: 'show', is: 'timer' },
      teach: { feature: 'blocks', how: 'The 🔤 Text’s y: 10 px down, 36 more for each line under the first.' },
    },
    ...(['var', 'health', 'timer'] as const).map((k) => whereStep(k)),
    // ---- ⏸ pause, and game over ----
    {
      id: 'pause', ask: 'A ⏸ pause button, top right?', kind: 'bool', default: true,
      teach: { feature: 'finger', how: 'The HUD node (⏸): 👆 When this is tapped › Say … (Pause the game: yes).' },
    },
    {
      id: 'pauseText', ask: 'What does it say while paused?', kind: 'text', default: PAUSED, when: { step: 'pause', is: true },
      teach: { feature: 'stories', how: 'The HUD’s 👆 When this is tapped › Say: its words (the game waits for a tap).' },
    },
    {
      id: 'over', ask: 'A game over screen of its own?', kind: 'choice', default: 'lost',
      options: [
        { value: 'lives', label: 'yes, when the lives run out — and whenever it’s lost', icon: '🖤' },
        { value: 'lost', label: 'yes, whenever it’s lost (🏁 Win & lose, a Game over block)', icon: '💀' },
        { value: 'none', label: 'no (the game’s own end screen)', icon: '🚫' },
      ],
      teach: { feature: 'win-lose', how: 'The HUD’s 💀 When it’s lost › Game over “…” (the end screen says it; a tap anywhere plays again).' },
    },
    {
      id: 'overText', ask: 'What does it say?', kind: 'text', default: 'Game over — tap to restart', when: { step: 'over', isNot: 'none' },
      teach: { feature: 'win-lose', how: 'The HUD’s Game over block: its words.' },
    },
  ],
  makes: [
    // ---- the HUD's own node: the pause button (or nothing drawn), and the game over screen ----
    {
      kind: 'ops', title: 'The HUD’s own node, on the screen', teach: { feature: 'place', how: 'Make a node HUD; Node tab › 📌 On the screen and 🔁 Carried between rooms; ➕ Place it top right.' },
      ops: [
        { op: 'node.ensure', name: 'HUD', look: { shape: 'none', w: 36, h: 36 } },
        { op: 'node.flag', node: HUD, flag: 'gui', value: true },
        { op: 'node.flag', node: HUD, flag: 'persistent', value: true },
        { op: 'copy.ensure', node: HUD, count: 1, at: PAUSE_AT },
      ],
    },
    {
      kind: 'ops', title: '⏸ A tap on the HUD’s pause button pauses the game (“{pauseText}”)', when: { step: 'pause', is: true },
      teach: { feature: 'finger', how: 'The HUD’s look: ⏸️; 👆 When this is tapped › Say “{pauseText}” (Pause the game: yes).' },
      ops: [
        { op: 'node.ensure', name: 'HUD', look: { emoji: '⏸️', w: 36, h: 36 } },
        { op: 'node.look', node: HUD, look: { shape: 'emoji', emoji: '⏸️', w: 36, h: 36 } },
        { op: 'block.add', node: HUD, event: { type: 'tapSelf' }, block: 'say', args: { text: '{pauseText}', speaker: '', pause: 'yes' }, ensure: {} },
        { op: 'event.off', node: HUD, event: { type: 'tapSelf' }, off: false },
      ],
    },
    {
      kind: 'ops', title: 'No pause button (the HUD node isn’t drawn)', when: { step: 'pause', is: false },
      teach: { feature: 'switch-off', how: 'The HUD’s look: none; its 👆 When this is tapped switched off ⏸.' },
      ops: [
        { op: 'node.ensure', name: 'HUD', look: { shape: 'none' } },
        { op: 'node.look', node: HUD, look: { shape: 'none' } },
        { op: 'event.off', node: HUD, event: { type: 'tapSelf' }, off: true },
      ],
    },
    {
      kind: 'ops', title: 'Lost, the end screen says “{overText}” (a tap plays again)', when: { step: 'over', in: ['lost', 'lives'] },
      teach: { feature: 'win-lose', how: 'The HUD’s 💀 When it’s lost › Game over “{overText}” (the end screen’s words).' },
      ops: [
        { op: 'node.ensure', name: 'HUD', look: { shape: 'none' } },
        { op: 'block.add', node: HUD, event: { type: 'lost' }, block: 'gameOver', args: { text: '{overText}' }, ensure: {} },
        { op: 'event.off', node: HUD, event: { type: 'lost' }, off: false },
      ],
    },
    {
      kind: 'ops', title: 'Game over when the lives run out', when: { step: 'over', is: 'lives' },
      teach: { feature: 'lives', how: 'The HUD’s 🖤 When lives run out › Game over “{overText}”.' },
      ops: [
        { op: 'node.ensure', name: 'HUD', look: { shape: 'none' } },
        { op: 'block.add', node: HUD, event: { type: 'noLives' }, block: 'gameOver', args: { text: '{overText}' }, ensure: {} },
        { op: 'event.off', node: HUD, event: { type: 'noLives' }, off: false },
      ],
    },
    {
      kind: 'ops', title: 'Not game over by the lives (only as it’s lost)', when: { step: 'over', is: 'lost' },
      teach: { feature: 'switch-off', how: 'The HUD’s 🖤 When lives run out switched off ⏸ (if it has it).' },
      ops: [{ op: 'event.off', node: HUD, event: { type: 'noLives' }, off: true }],
    },
    {
      kind: 'ops', title: 'No game over screen of its own', when: { step: 'over', is: 'none' },
      teach: { feature: 'switch-off', how: 'The HUD’s 💀 When it’s lost and 🖤 When lives run out switched off ⏸ (if it has them).' },
      ops: [
        { op: 'event.off', node: HUD, event: { type: 'lost' }, off: true },
        { op: 'event.off', node: HUD, event: { type: 'noLives' }, off: true },
      ],
    },
    // ---- 🏆 the score, ❤️ lives: the game's own ----
    {
      kind: 'ops', title: 'The score at the top left: “{scoreIcon} {scoreLabel}”', when: { step: 'show', is: 'score' },
      teach: { feature: 'score', how: 'Game tab › 🎮 Game & screen › Show score ✔, What the score is called: {scoreIcon} {scoreLabel}.' },
      ops: [
        { op: 'setting.set', key: 'showScore', value: true },
        { op: 'setting.set', key: 'scoreLabel', value: '{scoreIcon} {scoreLabel}' },
      ],
    },
    {
      kind: 'ops', title: '{lives} ❤️ lives at the top left', when: { step: 'show', is: 'lives' },
      teach: { feature: 'lives', how: 'Game tab › 🎮 Game & screen › ❤️ Lives {lives}.' },
      ops: [{ op: 'setting.set', key: 'lives', value: '{lives}' }],
    },
    // ---- 🔢 a variable ----
    {
      kind: 'ops', title: '“{varIcon} {varLabel}: {{varName}}” at the top, line {varLine}', when: { step: 'show', is: 'var' },
      teach: { feature: 'blocks', how: 'A 📌 node HUD {varName} (its look: none): 🖌 Draw (on the screen) › 🔤 Text “{varIcon} {varLabel}: {{varName}}”, 📌 pinned to the top.' },
      ops: [...hudNode('HUD {varName}'), ...lineOps('HUD {varName}', '{varIcon} {varLabel}: {{varName}}', '{varLine}')],
    },
    // ---- 💚 hit points ----
    {
      kind: 'ops', title: '“{healthIcon} {healthLabel}: hp / most” of the player at the top, line {healthLine}', when: { step: 'show', is: 'health' },
      teach: { feature: 'blocks', how: 'A 📌 node HUD Health: 🔁 Every frame › Set hudValue to game.controlled’s {hpVar} (and hudMost to its {hpVar}Max); 🖌 Draw (on the screen) › 🔤 Text “{healthIcon} {healthLabel}: {{hudValue}}/{{hudMost}}”.' },
      ops: [
        ...hudNode('HUD Health'),
        { op: 'var.set', node: { name: 'HUD Health' }, name: 'hudValue', value: 0 },
        { op: 'var.set', node: { name: 'HUD Health' }, name: 'hudMost', value: 0 },
        // (the one the player controls: its hit points, a whole number -- none controlled: 0)
        keep('HUD Health', 'hudValue', 'game.controlled ? Math.max(0, Math.round(Number(game.controlled.vars.{hpVar}) || 0)) : 0'),
        keep('HUD Health', 'hudMost', 'game.controlled ? Math.round(Number(game.controlled.vars.{hpVar}Max) || 0) : 0'),
        ...lineOps('HUD Health', '{healthIcon} {healthLabel}: {{hudValue}}/{{hudMost}}', '{healthLine}'),
      ],
    },
    // ---- ⏱ a timer ----
    {
      kind: 'ops', title: '“{timerIcon} {timerLabel}: 0:00” at the top, line {timerLine}', when: { step: 'show', is: 'timer' },
      teach: { feature: 'blocks', how: 'A 📌 node HUD Timer: 🔁 Every frame › Set hudValue to the time as m:ss; 🖌 Draw (on the screen) › 🔤 Text “{timerIcon} {timerLabel}: {{hudValue}}”.' },
      ops: [
        ...hudNode('HUD Timer'),
        { op: 'var.set', node: { name: 'HUD Timer' }, name: 'hudValue', value: '0:00' },
        ...lineOps('HUD Timer', '{timerIcon} {timerLabel}: {{hudValue}}', '{timerLine}'),
      ],
    },
    {
      kind: 'ops', title: 'The timer counts up: the time in this room', when: { step: 'timerHow', is: 'up' },
      teach: { feature: 'variables', how: 'HUD Timer’s 🔁 Every frame › Set hudValue to the seconds in this room as m:ss; its variable endsGame false.' },
      ops: [
        ...hudNode('HUD Timer'),
        { op: 'var.set', node: { name: 'HUD Timer' }, name: 'endsGame', value: false },
        keep('HUD Timer', 'hudValue', MSS('Math.floor(game.roomTime)')),
      ],
    },
    {
      kind: 'ops', title: 'The timer counts down from {timerFrom} s (game over at 0:00: {timeUp})', when: { step: 'timerHow', is: 'down' },
      teach: { feature: 'variables', how: 'HUD Timer’s variables hudFrom {timerFrom} and endsGame; 🔁 Every frame › Set hudValue to what’s left as m:ss, then Only continue if endsGame, Only continue if game.roomTime ≥ hudFrom, Game over.' },
      ops: [
        ...hudNode('HUD Timer'),
        { op: 'var.set', node: { name: 'HUD Timer' }, name: 'hudFrom', value: filledNumber('{timerFrom}') },
        { op: 'var.set', node: { name: 'HUD Timer' }, name: 'endsGame', value: '{timeUp}' as unknown as boolean },
        keep('HUD Timer', 'hudValue', MSS('Math.max(0, Math.ceil(hudFrom - game.roomTime))')),
      ],
    },
    {
      // (after the time's kept: these stop the frame's blocks there; endsGame false -- counting up, or asked not to -- stops them first)
      kind: 'ops', title: 'Time’s up at 0:00 is game over, when asked', when: { step: 'show', is: 'timer' },
      teach: { feature: 'variables', how: 'HUD Timer’s 🔁 Every frame, after the time: Only continue if self.vars.endsGame === true, Only continue if game.roomTime ≥ hudFrom, Game over “⏳ Time’s up!”.' },
      ops: [
        ...hudNode('HUD Timer'),
        { op: 'block.add', node: { name: 'HUD Timer' }, event: { type: 'step' }, block: 'ifCode', args: { condition: 'self.vars.endsGame === true' }, ensure: { match: ['condition'] } },
        { op: 'block.add', node: { name: 'HUD Timer' }, event: { type: 'step' }, block: 'ifCompare', args: { what: 'game.roomTime', op: '>=', value: 'hudFrom' }, ensure: { match: ['what'] } },
        { op: 'block.add', node: { name: 'HUD Timer' }, event: { type: 'step' }, block: 'gameOver', args: { text: '⏳ Time’s up!' }, ensure: {} },
      ],
    },
    ...placeParts('HUD {varName}', 'varWhere'),
    ...placeParts('HUD Health', 'healthWhere'),
    ...placeParts('HUD Timer', 'timerWhere'),
  ],
  checks: [
    { kind: 'placed', node: 'HUD', text: 'The HUD’s own node is on the screen' },
    { kind: 'event', node: 'HUD', event: { type: 'tapSelf' }, text: '⏸ A tap on the pause button pauses the game (“{pauseText}”)' },
    { kind: 'event', node: 'HUD', event: { type: 'lost' }, text: 'Lost, the end screen says “{overText}”' },
    { kind: 'placed', node: 'HUD {varName}', text: '{varIcon} {varName} shows at the top' },
    { kind: 'var', name: '{varName}', text: '🌐 {varName} is one of the game’s variables' },
    { kind: 'placed', node: 'HUD Health', text: '{healthIcon} The player’s {hpVar} shows at the top' },
    { kind: 'placed', node: 'HUD Timer', text: '{timerIcon} The time shows at the top ({timerHow})' },
  ],
};
