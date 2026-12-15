// words/packs/native/blocksB.ts
// ------------------------------------------------------------
// 📘 NATIVE WORDS for the second half of the blocks: 🔀 Logic, 🎮 Game, 🧱 Objects, 🏆 Score, 🔢 Variables, 📋 Lists,
// 🎒 Items and the Custom code block. Each block's own label words come first, then the plain ways people say the
// same. (The first half -- Move, Looks, Sound, Camera… -- is blocksA.ts; events are events.ts.)
//
// A CONDITION said ("if hp is below 1, …") is an If SECTION: ifThen / ifNearThen / ifDistThen … endIf, so those three
// have "if …" phrases. The "Only continue if" checks (ifVar, ifKey, ifChance…) are said on purpose: "only continue
// if …", "only go on if …". A choice box is filled by the entry itself (its args): "pause the timer" and "reset the
// timer" are two entries of one block.
//
// HOW A VALUE GOES IN A BOX (the tests say exactly so, and the sentence test bench compares them as text):
//   • a number box: 10, -1, 0.5 -- or code as it's said (self.y > 100);
//   • WORDS said into a code box (an item, a list's value: "add sword to the inventory") go in quoted: "sword" (a
//     number said there stays a number);
//   • a choice box: its option's value ('2' for alarm 2);
//   • a node: its name as the game has it (Rock); whose: other, global, a node's name or a copy's ID;
//   • a variable: its name (hp); seconds: a number.
// A slot that may be left out has a default; what isn't said isn't listed in a test.
// ------------------------------------------------------------
import type { Args } from '../../../ops/types';
import type { PackPart, Role, Slot, WordEntry } from '../../types';

/** A test: the sentence, and the boxes it fills (the entry's own fixed boxes are added to them). */
type T = [say: string, args?: Args];

/** A slot: its role, and anything more (`to`, `default`, `map`). */
const s = (role: Role, more: Partial<Slot> = {}): Slot => ({ role, ...more });
/** A number taken away ("lose {n} lives" is add -n). */
const less = (more: Partial<Slot> = {}): Slot => s('number', { map: 'negate', ...more });

/** An entry for block `id`: native/block/<id>/<n>. */
function b(id: string, n: number, e: { phrases: string[]; slots?: Record<string, Slot>; args?: Args; says: string; tests: T[] }): WordEntry {
  return {
    id: `native/block/${id}/${n}`,
    target: e.args ? { kind: 'block', id, args: e.args } : { kind: 'block', id },
    phrases: e.phrases,
    ...(e.slots ? { slots: e.slots } : {}),
    says: e.says,
    tests: e.tests.map(([say, args]) => {
      const all = { ...(e.args ?? {}), ...(args ?? {}) };
      return { say, make: { kind: 'block' as const, id, ...(Object.keys(all).length ? { args: all } : {}) } };
    }),
  };
}

/** "only continue if" / "only go on if": a check that stops the event. */
const ONLY = 'only (continue|go on)';
/** Who it is, when it's said: "I'm", "it is"… (may be left out). */
const AM = "[(I am|I'm|it is|it's)]";

export const BLOCKS_B: PackPart = {
  entries: [
    // ============================================================
    // 🔀 LOGIC: If sections
    // ============================================================
    b('ifThen', 1, {
      phrases: ['if {what} [is] {op} {value}', 'whenever {what} [is] {op} {value}'],
      slots: { what: s('var'), op: s('compare'), value: s('number') },
      says: 'if {what} is {op} {value}',
      tests: [['if hp is below 1, game over', { what: 'hp', op: '<', value: 1 }], ['if speed is more than 5, set speed to 5', { what: 'speed', op: '>', value: 5 }]],
    }),
    b('ifThen', 2, {
      phrases: ['if {what} (runs out|is empty|is used up|is gone|hits zero)', 'if (I|it) (run|runs) out of {what}', "if (there is|there's) no {what} left"],
      slots: { what: s('var') },
      args: { op: '<=', value: 0 },
      says: 'if {what} runs out',
      tests: [['if ammo runs out, game over', { what: 'ammo' }], ['if it runs out of hp, lose a life', { what: 'hp' }]],
    }),
    b('ifNearThen', 1, {
      phrases: [
        'if [the] [(nearest|closest)] {object} is within {px} [(px|pixels)] [of {from}]',
        "if (there is|there's) {object} within {px} [(px|pixels)] [of {from}]",
      ],
      slots: { object: s('node'), px: s('number'), from: s('node', { default: '' }) },
      args: { which: 'nearest' },
      says: 'if the nearest {object} is within {px} px of {from}',
      tests: [['if the nearest rock is within 100 pixels, destroy this', { object: 'Rock', px: 100 }], ['if a coin is within 50 of the player, add 1 to the score', { object: 'Coin', px: 50, from: 'Player' }]],
    }),
    b('ifNearThen', 2, {
      phrases: ['if [the] (farthest|furthest) {object} is within {px} [(px|pixels)] [of {from}]'],
      slots: { object: s('node'), px: s('number'), from: s('node', { default: '' }) },
      args: { which: 'farthest' },
      says: 'if the farthest {object} is within {px} px of {from}',
      tests: [['if the farthest rock is within 300 pixels, add 1 to the score', { object: 'Rock', px: 300 }]],
    }),
    b('ifNearThen', 3, {
      phrases: ['if [a] random {object} is within {px} [(px|pixels)] [of {from}]'],
      slots: { object: s('node'), px: s('number'), from: s('node', { default: '' }) },
      args: { which: 'random' },
      says: 'if a random {object} is within {px} px of {from}',
      tests: [['if a random coin is within 200 pixels, add 1 to the score', { object: 'Coin', px: 200 }]],
    }),
    b('ifNearThen', 4, {
      phrases: ['if {object} is (near|nearby|close) [(by|to me|by me)]', "if (there is|there's) {object} (near|nearby|close by)"],
      slots: { object: s('node') },
      args: { which: 'nearest' },
      says: 'if a {object} is near',
      tests: [['if a rock is nearby, lose a life', { object: 'Rock' }]],
    }),
    b('ifDistThen', 1, {
      phrases: [
        'if [the] distance (from|between) {from} (to|and) {to} is (less than|under|below|smaller than) {px} [(px|pixels)]',
        'if [the] distance to {to} is (less than|under|below|smaller than) {px} [(px|pixels)]',
        'if {to} is (closer|nearer) than {px} [(px|pixels)] [away]',
      ],
      slots: { from: s('who', { default: 'self' }), to: s('node'), px: s('number') },
      args: { cmp: '<' },
      says: 'if the distance from {from} to {to} is less than {px} px',
      tests: [['if the distance from the player to the rock is less than 100, game over', { from: 'Player', to: 'Rock', px: 100 }], ['if the rock is closer than 50 pixels, add 1 to the score', { to: 'Rock', px: 50 }]],
    }),
    b('ifDistThen', 2, {
      phrases: [
        'if [the] distance (from|between) {from} (to|and) {to} is (more than|over|above|bigger than) {px} [(px|pixels)]',
        'if [the] distance to {to} is (more than|over|above|bigger than) {px} [(px|pixels)]',
        'if {to} is (further|farther) than {px} [(px|pixels)] [away]',
        'if {to} is more than {px} [(px|pixels)] away',
      ],
      slots: { from: s('who', { default: 'self' }), to: s('node'), px: s('number') },
      args: { cmp: '>' },
      says: 'if the distance from {from} to {to} is more than {px} px',
      tests: [['if the player is further than 400 pixels away, game over', { to: 'Player', px: 400 }]],
    }),
    b('elseThen', 1, { phrases: ['else', 'otherwise', 'or else'], says: 'otherwise', tests: [['otherwise'], ['else']] }),
    b('endIf', 1, { phrases: ['end [the] if', 'end of [the] if', 'close [the] if'], says: 'end if', tests: [['end if']] }),

    // ============================================================
    // 🔀 LOGIC: alarms and timers
    // ============================================================
    b('setAlarm', 1, {
      phrases: ['set alarm {n} (to|for) {seconds}', '(start|ring) alarm {n} (in|after) {seconds}'],
      slots: { n: s('number'), seconds: s('seconds') },
      says: 'set alarm {n} to {seconds} seconds',
      tests: [['set alarm 2 to 3 seconds', { n: '2', seconds: 3 }], ['ring alarm 1 in 0.5 seconds', { n: '1', seconds: 0.5 }]],
    }),
    b('setAlarm', 2, {
      phrases: ['set [an] alarm (for|in) {seconds}', 'ring [an] alarm (in|after) {seconds}'],
      slots: { seconds: s('seconds') },
      args: { n: '0' },
      says: 'set alarm 0 to {seconds} seconds',
      tests: [['set an alarm for 5 seconds', { seconds: 5 }]],
    }),
    b('cancelAlarm', 1, {
      phrases: ['(cancel|stop) alarm {n}', 'turn off alarm {n}'],
      slots: { n: s('number') },
      says: 'cancel alarm {n}',
      tests: [['cancel alarm 1', { n: '1' }]],
    }),
    b('timerStart', 1, {
      phrases: ['start [a] timer {name} (for|of) {seconds}', 'start [the] {name} timer (for|of) {seconds}'],
      slots: { name: s('text'), seconds: s('seconds') },
      says: 'start timer {name} for {seconds} seconds',
      tests: [['start a timer Cooldown for 3 seconds', { name: 'Cooldown', seconds: 3 }], ['start the dash timer for 2 seconds', { name: 'dash', seconds: 2 }]],
    }),
    b('timerStart', 2, {
      phrases: ['start [a] repeating timer {name} (for|of|every) {seconds}', 'start [the] {name} timer repeating every {seconds}', 'repeat [the] timer {name} every {seconds}'],
      slots: { name: s('text'), seconds: s('seconds') },
      args: { repeat: 'repeat' },
      says: 'start repeating timer {name} every {seconds} seconds',
      tests: [['start a repeating timer Spawn every 5 seconds', { name: 'Spawn', seconds: 5 }]],
    }),
    b('timerStart', 3, {
      phrases: ['start [a] (game|global) timer {name} (for|of) {seconds}', "start [the] game's {name} timer (for|of) {seconds}"],
      slots: { name: s('text'), seconds: s('seconds') },
      args: { whose: 'game' },
      says: 'start the game timer {name} for {seconds} seconds',
      tests: [['start a game timer Hatch for 6 seconds', { name: 'Hatch', seconds: 6 }]],
    }),
    b('timerControl', 1, {
      phrases: ['pause [the] timer {name}', 'pause [the] {name} timer'],
      slots: { name: s('text') },
      args: { do: 'pause' },
      says: 'pause timer {name}',
      tests: [['pause the timer Cooldown', { name: 'Cooldown' }]],
    }),
    b('timerControl', 2, {
      phrases: ['(resume|unpause|continue) [the] timer {name}', '(resume|unpause|continue) [the] {name} timer'],
      slots: { name: s('text') },
      args: { do: 'resume' },
      says: 'resume timer {name}',
      tests: [['resume the dash timer', { name: 'dash' }]],
    }),
    b('timerControl', 3, {
      phrases: ['reset [the] timer {name}', 'reset [the] {name} timer'],
      slots: { name: s('text') },
      args: { do: 'reset' },
      says: 'reset timer {name}',
      tests: [['reset the timer Cooldown', { name: 'Cooldown' }]],
    }),
    b('timerControl', 4, {
      phrases: ['(stop|cancel|forget) [the] timer {name}', '(stop|cancel|forget) [the] {name} timer'],
      slots: { name: s('text') },
      args: { do: 'stop' },
      says: 'stop timer {name}',
      tests: [['stop the timer Cooldown', { name: 'Cooldown' }]],
    }),
    b('timerRead', 1, {
      phrases: ['set {into} to [the] (seconds|time) left (on|of|in) [the] timer {name}', '(put|keep|store) [the] (seconds|time) left (on|of|in) [the] timer {name} in {into}'],
      slots: { into: s('var'), name: s('text') },
      args: { what: 'left' },
      says: 'set {into} to the seconds left on timer {name}',
      tests: [['set ammo to the time left on the timer Cooldown', { into: 'ammo', name: 'Cooldown' }]],
    }),
    b('timerRead', 2, {
      phrases: ['set {into} to [the] progress of [the] timer {name}', '(put|keep|store) how far along [the] timer {name} is in {into}'],
      slots: { into: s('var'), name: s('text') },
      args: { what: 'progress' },
      says: 'set {into} to how far along timer {name} is',
      tests: [['set speed to the progress of the timer Cooldown', { into: 'speed', name: 'Cooldown' }]],
    }),
    b('timerRead', 3, {
      phrases: ['set {into} to whether [the] timer {name} is running', '(put|keep|store) whether [the] timer {name} is running in {into}'],
      slots: { into: s('var'), name: s('text') },
      args: { what: 'running' },
      says: 'set {into} to whether timer {name} is running',
      tests: [['set hp to whether the timer Cooldown is running', { into: 'hp', name: 'Cooldown' }]],
    }),
    b('ifTimer', 1, {
      phrases: [`${ONLY} if [the] timer {name} is (ready|idle|not running|stopped)`, `${ONLY} if [the] {name} timer is (ready|idle|not running|stopped)`],
      slots: { name: s('text') },
      args: { state: 'idle' },
      says: 'only continue if timer {name} is ready',
      tests: [['only continue if the timer Cooldown is ready', { name: 'Cooldown' }]],
    }),
    b('ifTimer', 2, {
      phrases: [`${ONLY} if [the] timer {name} is running`, `${ONLY} if [the] {name} timer is running`],
      slots: { name: s('text') },
      args: { state: 'running' },
      says: 'only continue if timer {name} is running',
      tests: [['only go on if the dash timer is running', { name: 'dash' }]],
    }),
    b('ifTimer', 3, {
      phrases: [`${ONLY} if [the] timer {name} is paused`, `${ONLY} if [the] {name} timer is paused`],
      slots: { name: s('text') },
      args: { state: 'paused' },
      says: 'only continue if timer {name} is paused',
      tests: [['only continue if the timer Cooldown is paused', { name: 'Cooldown' }]],
    }),
    b('ifTimer', 4, {
      phrases: [`${ONLY} if [the] timer {name} (is done|is finished|has finished|has run out|ran out)`, `${ONLY} if [the] {name} timer (is done|is finished|has finished|has run out|ran out)`],
      slots: { name: s('text') },
      args: { state: 'done' },
      says: 'only continue if timer {name} has run out',
      tests: [['only continue if the timer Cooldown has run out', { name: 'Cooldown' }]],
    }),

    // ============================================================
    // 🔀 LOGIC: "Only continue if" checks
    // ============================================================
    b('ifNear', 1, {
      phrases: [`${ONLY} if {object} is within {px} [(px|pixels)]`, `${ONLY} if (there is|there's) {object} within {px} [(px|pixels)]`],
      slots: { object: s('node'), px: s('number') },
      says: 'only continue if a {object} is within {px} px',
      tests: [['only continue if a rock is within 100 pixels', { object: 'Rock', px: 100 }]],
    }),
    b('ifNear', 2, {
      phrases: [`${ONLY} if {object} is (near|nearby|close) [(by|to me|by me)]`, `${ONLY} if (there is|there's) {object} (near|nearby|close by)`],
      slots: { object: s('node') },
      says: 'only continue if a {object} is near',
      tests: [['only go on if a coin is nearby', { object: 'Coin' }]],
    }),
    b('ifCompare', 1, {
      phrases: [`${ONLY} if {what} [is] {op} {value}`, 'stop [here] unless {what} [is] {op} {value}'],
      slots: { what: s('var'), op: s('compare'), value: s('number') },
      says: 'only continue if {what} is {op} {value}',
      tests: [['only continue if hp is below 3', { what: 'hp', op: '<', value: 3 }], ['only go on if ammo is more than 0', { what: 'ammo', op: '>', value: 0 }]],
    }),
    b('ifVar', 1, {
      phrases: [`${ONLY} if {name} is (at most|no more than|not more than) {value}`, `${ONLY} if {name} is {value} or (less|lower|under)`],
      slots: { name: s('var'), value: s('number') },
      says: 'only continue if {name} is at most {value}',
      tests: [['only continue if hp is 0 or less', { name: 'hp', value: 0 }]],
    }),
    b('ifScore', 1, {
      phrases: [`${ONLY} if [the] score is at least {value}`, `${ONLY} (if|once) [the] score (reaches|has reached) {value}`],
      slots: { value: s('number') },
      says: 'only continue if the score is at least {value}',
      tests: [['only continue if the score is at least 100', { value: 100 }], ['only go on once the score reaches 50', { value: 50 }]],
    }),
    b('ifChance', 1, {
      phrases: [`${ONLY} {percent} (%|percent) of the time`, '(with|at) [a] {percent} (%|percent) chance', 'only {percent} (%|percent) of the time'],
      slots: { percent: s('number') },
      says: 'only continue {percent}% of the time',
      tests: [['only continue 30% of the time', { percent: 30 }], ['with a 25 percent chance', { percent: 25 }]],
    }),
    b('ifChance', 2, {
      phrases: [`${ONLY} half the time`, 'half the time', 'with a fifty fifty chance'],
      args: { percent: 50 },
      says: 'only continue half the time',
      tests: [['only go on half the time']],
    }),
    b('ifKey', 1, {
      phrases: [`${ONLY} (if|while) [the] {key} key is (held|down|held down)`, `${ONLY} (if|while) key {key} is (held|down|held down)`],
      slots: { key: s('key') },
      args: { how: 'held' },
      says: 'only continue if the {key} key is held',
      tests: [['only continue while the space key is held', { key: 'Space' }]],
    }),
    b('ifKey', 2, {
      phrases: [`${ONLY} if [the] {key} key (is|was) [just] pressed`, `${ONLY} if key {key} (is|was) [just] pressed`],
      slots: { key: s('key') },
      args: { how: 'pressed' },
      says: 'only continue if the {key} key was just pressed',
      tests: [['only go on if the up key was just pressed', { key: 'Up' }]],
    }),
    b('ifKey', 3, {
      phrases: [`${ONLY} if [the] {key} key (is|was) [just] (released|let go)`, `${ONLY} if key {key} (is|was) [just] (released|let go)`],
      slots: { key: s('key') },
      args: { how: 'released' },
      says: 'only continue if the {key} key was just let go',
      tests: [['only continue if the enter key is released', { key: 'Enter' }]],
    }),
    b('ifKey', 4, {
      phrases: [`${ONLY} if [the] {key} key (is not|isn't) (held|down|pressed)`, `${ONLY} if [the] {key} key is up`],
      slots: { key: s('key') },
      args: { how: 'up' },
      says: 'only continue if the {key} key is not held',
      tests: [['only continue if the space key is not held', { key: 'Space' }]],
    }),
    b('ifAction', 1, {
      phrases: [`${ONLY} (if|while) [the] {action} action is (held|down|held down)`, `${ONLY} (if|while) action {action} is (held|down|held down)`],
      slots: { action: s('action') },
      args: { how: 'held' },
      says: 'only continue if action {action} is held',
      tests: [['only continue while the Jump action is held', { action: 'Jump' }]],
    }),
    b('ifAction', 2, {
      phrases: [`${ONLY} if [the] {action} action (starts|started|just started|is pressed|was pressed)`, `${ONLY} if action {action} (starts|started|just started|is pressed|was pressed)`],
      slots: { action: s('action') },
      args: { how: 'pressed' },
      says: 'only continue if action {action} just started',
      tests: [['only go on if the Jump action just started', { action: 'Jump' }]],
    }),
    b('ifAction', 3, {
      phrases: [`${ONLY} if [the] {action} action (stops|stopped|just stopped|is released|was released)`, `${ONLY} if action {action} (stops|stopped|just stopped|is released|was released)`],
      slots: { action: s('action') },
      args: { how: 'released' },
      says: 'only continue if action {action} just stopped',
      tests: [['only continue if the Jump action just stopped', { action: 'Jump' }]],
    }),
    b('ifAction', 4, {
      phrases: [`${ONLY} if [the] {action} action (is not|isn't) held`, `${ONLY} if action {action} (is not|isn't) held`],
      slots: { action: s('action') },
      args: { how: 'up' },
      says: 'only continue if action {action} is not held',
      tests: [["only continue if the Jump action isn't held", { action: 'Jump' }]],
    }),
    b('ifCode', 1, {
      phrases: [`${ONLY} if [the] code {condition} is true`, `${ONLY} when [the] code {condition} is true`],
      slots: { condition: s('number') },
      says: 'only continue if the code {condition} is true',
      tests: [['only continue if the code self.y > 100 is true', { condition: 'self.y > 100' }]],
    }),
    b('ifOnGround', 1, {
      phrases: [`${ONLY} if ${AM} (on the ground|on solid ground|standing on [a] solid tile|standing on something)`, `${ONLY} if ${AM} (standing|landed)`],
      args: { state: 'ground' },
      says: 'only continue if it is on the ground',
      tests: [["only continue if I'm on the ground"], ['only go on if standing on a solid tile']],
    }),
    b('ifOnGround', 2, {
      phrases: [`${ONLY} if ${AM} (in the air|jumping or falling|not on the ground)`],
      args: { state: 'air' },
      says: 'only continue if it is in the air',
      tests: [['only continue if it is in the air']],
    }),
    b('ifOnGround', 3, {
      phrases: [`${ONLY} if ${AM} (against|touching|next to) a wall`],
      args: { state: 'wall' },
      says: 'only continue if it is against a wall',
      tests: [["only go on if I'm against a wall"]],
    }),
    b('ifOnGround', 4, {
      phrases: [`${ONLY} if ${AM} (under|touching|against) [a] ceiling`],
      args: { state: 'ceiling' },
      says: 'only continue if it is under a ceiling',
      tests: [["only continue if it's under a ceiling"]],
    }),
    b('ifReady', 1, {
      phrases: [`${ONLY} if [the] cooldown {name} is ready [every {seconds}]`, `${ONLY} if {name} is ready every {seconds}`, 'use [a] cooldown [called] {name} of {seconds}'],
      slots: { name: s('text'), seconds: s('seconds', { default: 0.5 }) },
      says: 'only continue if {name} is ready every {seconds} seconds',
      tests: [['only continue if fire is ready every 0.5 seconds', { name: 'fire', seconds: 0.5 }], ['only go on if the cooldown dash is ready', { name: 'dash' }]],
    }),
    b('ifReady', 2, {
      phrases: [`${ONLY} once every {seconds}`, '(at most|no more than) once every {seconds}'],
      slots: { seconds: s('seconds') },
      args: { name: 'cooldown' },
      says: 'only continue once every {seconds} seconds',
      tests: [['only continue once every 2 seconds', { seconds: 2 }]],
    }),
    b('ifCarrying', 1, {
      phrases: [`${ONLY} if ${AM} (carrying|holding) {object}`, `${ONLY} if ${AM} (carrying|holding) (anything|something)`],
      slots: { object: s('node', { default: '' }) },
      args: { is: 'is' },
      says: 'only continue if I am carrying {object}',
      tests: [["only continue if I'm carrying a coin", { object: 'Coin' }], ['only go on if I am holding something']],
    }),
    b('ifCarrying', 2, {
      phrases: [`${ONLY} if ${AM} not (carrying|holding) {object}`, `${ONLY} if ${AM} not (carrying|holding) anything`, `${ONLY} if ${AM} (carrying|holding) nothing`],
      slots: { object: s('node', { default: '' }) },
      args: { is: 'not' },
      says: 'only continue if I am not carrying {object}',
      tests: [["only continue if I'm not carrying a coin", { object: 'Coin' }], ['only go on if I am not holding anything']],
    }),
    b('ifRiding', 1, {
      phrases: [`${ONLY} if ${AM} riding [on] {object}`, `${ONLY} if ${AM} riding [on] (anything|something)`],
      slots: { object: s('node', { default: '' }) },
      args: { is: 'is' },
      says: 'only continue if I am riding on {object}',
      tests: [["only continue if I'm riding on the player", { object: 'Player' }]],
    }),
    b('ifRiding', 2, {
      phrases: [`${ONLY} if ${AM} not riding [on] {object}`, `${ONLY} if ${AM} not riding [on] anything`],
      slots: { object: s('node', { default: '' }) },
      args: { is: 'not' },
      says: 'only continue if I am not riding on {object}',
      tests: [["only go on if I'm not riding on anything"]],
    }),
    b('ifControlled', 1, {
      phrases: [
        `${ONLY} if {target} is (controlled|played) [by the player]`,
        `${ONLY} if (I am|I'm|it is|it's) (controlled|played) [by the player]`,
        `${ONLY} if the player (controls|is controlling|is playing) {target}`,
      ],
      slots: { target: s('who', { default: '' }) },
      args: { is: 'is' },
      says: 'only continue if {target} is controlled by the player',
      tests: [['only continue if Rock is controlled by the player', { target: 'Rock' }], ["only go on if I'm controlled"]],
    }),
    b('ifControlled', 2, {
      phrases: [`${ONLY} if {target} (is not|isn't) (controlled|played) [by the player]`, `${ONLY} if (I am not|I'm not|it is not|it's not|it isn't) (controlled|played) [by the player]`],
      slots: { target: s('who', { default: '' }) },
      args: { is: 'not' },
      says: 'only continue if {target} is not controlled by the player',
      tests: [["only continue if I'm not controlled by the player"]],
    }),
    b('ifFps', 1, {
      phrases: [`${ONLY} if [the] (fps|frame rate) is at least {n}`, `${ONLY} if the game runs at [least] {n} (fps|frames a second)`],
      slots: { n: s('number') },
      args: { cmp: '>=' },
      says: 'only continue if the FPS is at least {n}',
      tests: [['only continue if the fps is at least 50', { n: 50 }]],
    }),
    b('ifFps', 2, {
      phrases: [`${ONLY} if [the] (fps|frame rate) is (under|below|less than) {n}`, `${ONLY} if the game runs (under|below|slower than) {n} (fps|frames a second)`],
      slots: { n: s('number') },
      args: { cmp: '<' },
      says: 'only continue if the FPS is under {n}',
      tests: [['only go on if the frame rate is below 30', { n: 30 }]],
    }),
    b('capCopies', 1, {
      phrases: [`${ONLY} while there are (fewer|less) than {n} {object}`, '(no more than|at most|never more than) {n} {object} at (once|a time)'],
      slots: { n: s('number'), object: s('node') },
      says: 'only continue if there are fewer than {n} {object}',
      tests: [['only continue while there are fewer than 20 rocks', { n: 20, object: 'Rock' }], ['no more than 5 bullets at a time', { n: 5, object: 'Bullet' }]],
    }),
    b('ifCount', 1, {
      phrases: [`${ONLY} if [the] (number|count) of {object} is {cmp} {n}`, `${ONLY} if there are {cmp} {n} {object}`],
      slots: { object: s('node'), cmp: s('compare'), n: s('number') },
      says: 'only continue if the number of {object} is {cmp} {n}',
      tests: [['only continue if the number of coins is at least 3', { object: 'Coin', cmp: '>=', n: 3 }], ['only go on if there are more than 2 rocks', { cmp: '>', n: 2, object: 'Rock' }]],
    }),
    b('ifCount', 2, {
      phrases: [`${ONLY} if there are no {object} [left]`, `${ONLY} if (all [the] {object} are gone|every {object} is gone)`],
      slots: { object: s('node') },
      args: { cmp: '==', n: 0 },
      says: 'only continue if there are no {object} left',
      tests: [['only continue if there are no rocks left', { object: 'Rock' }]],
    }),
    b('ifState', 1, {
      phrases: [`${ONLY} if [(my|its|the)] state is {state}`, `${ONLY} if ${AM} in [the] {state} state`],
      slots: { state: s('text') },
      args: { is: 'is' },
      says: 'only continue if its state is {state}',
      tests: [['only continue if my state is idle', { state: 'idle' }], ["only go on if I'm in the attack state", { state: 'attack' }]],
    }),
    b('ifState', 2, {
      phrases: [`${ONLY} if [(my|its|the)] state (is not|isn't) {state}`, `${ONLY} if ${AM} not in [the] {state} state`],
      slots: { state: s('text') },
      args: { is: 'not' },
      says: "only continue if its state isn't {state}",
      tests: [["only continue if my state isn't idle", { state: 'idle' }]],
    }),
    b('ifState', 3, {
      phrases: [`${ONLY} if [(I have|I've|it has|it's)] been in [the] {state} state for {time}`, `${ONLY} after {time} in [the] {state} state`],
      slots: { state: s('text'), time: s('seconds', { to: 'for' }) },
      args: { is: 'is' },
      says: 'only continue if it has been in the {state} state for {time} seconds',
      tests: [["only continue if I've been in the idle state for 2 seconds", { state: 'idle', for: 2 }]],
    }),
    b('ifSlot', 1, {
      phrases: [`${ONLY} if [save] slot {n} has a save`, `${ONLY} if (there is|there's) a save in [save] slot {n}`],
      slots: { n: s('number') },
      args: { has: 'yes' },
      says: 'only continue if slot {n} has a save',
      tests: [['only continue if slot 2 has a save', { n: 2 }]],
    }),
    b('ifSlot', 2, {
      phrases: [`${ONLY} if [save] slot {n} is empty`, `${ONLY} if (there is|there's) no save in [save] slot {n}`],
      slots: { n: s('number') },
      args: { has: 'no' },
      says: 'only continue if slot {n} is empty',
      tests: [['only go on if slot 3 is empty', { n: 3 }]],
    }),

    // ============================================================
    // 🔀 LOGIC: who the player controls, and states
    // ============================================================
    b('takeControl', 1, {
      phrases: ['take control of {target}', '(control|play as) {target}', 'switch control to {target}'],
      slots: { target: s('who') },
      says: 'take control of {target}',
      tests: [['take control of the player', { target: 'Player' }], ['play as Rock', { target: 'Rock' }]],
    }),
    b('controlStep', 1, {
      phrases: ['switch [control] to the next (one|playable|player|character)', '(control|take control of|play as) the next (one|playable|player|character)', 'next (character|playable)'],
      args: { dir: 'next' },
      says: 'switch control to the next playable',
      tests: [['switch to the next character']],
    }),
    b('controlStep', 2, {
      phrases: ['switch [control] to the (previous|last) (one|playable|player|character)', '(control|take control of|play as) the (previous|last) (one|playable|player|character)', 'previous (character|playable)'],
      args: { dir: 'previous' },
      says: 'switch control to the previous playable',
      tests: [['switch control to the previous one']],
    }),
    b('setState', 1, {
      phrases: ['(go to|switch to|change to) state {state}', '(go|switch|change) (to|into) [the] {state} state', 'set [the] state to {state}'],
      slots: { state: s('text') },
      says: 'go to state {state}',
      tests: [['go to state attack', { state: 'attack' }], ['switch to the idle state', { state: 'idle' }]],
    }),

    // ============================================================
    // 🎮 GAME
    // ============================================================
    b('sendMessage', 1, {
      phrases: ['send [the] message {message} to {to}', 'send {message} to [(every|all)] {to}', 'tell {to} to {message}'],
      slots: { message: s('text'), to: s('node') },
      says: 'send message {message} to {to}',
      tests: [['send the message hit to the rocks', { message: 'hit', to: 'Rock' }], ['tell the player to jump', { to: 'Player', message: 'jump' }]],
    }),
    b('sendMessage', 2, {
      phrases: ['send [the] message {message} to everything', 'send [the] message {message}', 'broadcast [the] message {message}', 'broadcast {message}'],
      slots: { message: s('text') },
      says: 'send message {message} to everything',
      tests: [['send the message go', { message: 'go' }], ['broadcast win', { message: 'win' }]],
    }),
    b('setHud', 1, {
      phrases: ['(show|put|write) {text} at the top [of the screen]', 'set the (top text|text at the top) to {text}', 'text at the top {text}'],
      slots: { text: s('text') },
      says: 'show {text} at the top',
      tests: [['show Wave 1 at the top', { text: 'Wave 1' }], ['set the top text to Get ready', { text: 'Get ready' }]],
    }),
    b('message', 1, {
      phrases: ['show [a] message {text}', 'pop up [a] message {text}', 'show {text} on [the] screen'],
      slots: { text: s('text') },
      says: 'show message {text}',
      tests: [['show message Well done', { text: 'Well done' }]],
    }),
    b('message', 2, {
      phrases: ['show [a] message {text} for {seconds}', 'show {text} on [the] screen for {seconds}'],
      slots: { text: s('text'), seconds: s('seconds') },
      says: 'show message {text} for {seconds} seconds',
      tests: [['show message Level up for 2 seconds', { text: 'Level up', seconds: 2 }]],
    }),
    // 🌦 live weather (weather.ts)
    b('getWeather', 1, {
      phrases: ['get [the] (live|real|current) weather (here|where I am|from my (location|gps))', 'get [the] (live|real|current) weather using [the] gps'],
      args: { where: 'gps', place: '' },
      says: 'get the live weather where I am',
      tests: [['get the live weather here', {}], ['get the real weather from my location', {}]],
    }),
    b('getWeather', 2, {
      phrases: ['get [the] (live|real|current) weather (for|of) [the] (zip|zip code) {place}', 'get [the] (live|real|current) weather (for|of) zip {place}'],
      slots: { place: s('text') },
      args: { where: 'zip' },
      says: 'get the live weather for ZIP {place}',
      tests: [['get the live weather for zip 32501', { place: '32501' }]],
    }),
    b('getWeather', 3, {
      phrases: ['get [the] (live|real|current) weather (for|of|in) [the] city [of] {place}'],
      slots: { place: s('text') },
      args: { where: 'city' },
      says: 'get the live weather for {place}',
      tests: [['get the live weather for city Pensacola', { place: 'Pensacola' }]],
    }),
    b('weatherPretend', 1, {
      phrases: ['(pretend|make) [it] (is|be|the weather is) {kind}'],
      slots: { kind: s('text') },
      says: 'pretend the weather is {kind}',
      tests: [['pretend it is rain', { kind: 'rain' }], ['make the weather is snow', { kind: 'snow' }]],
    }),
    b('weatherLook', 1, {
      phrases: ['(show|draw) [the] weather [on (the|my) (screen|room)]', 'turn on [the] weather (look|effects)'],
      args: { sky: 'on', precip: 'on' },
      says: 'show the weather on the room',
      tests: [['show the weather', {}], ['turn on the weather effects', {}]],
    }),
    b('weatherLook', 2, {
      phrases: ['(hide|turn off) [the] weather (look|effects)', "(don't|do not) show [the] weather"],
      args: { sky: 'off', precip: 'off' },
      says: 'hide the weather look',
      tests: [['hide the weather look', {}]],
    }),
    b('progressAdd', 1, {
      phrases: ['add {n} to [the] progress', '(count|record) {n} (progress|win|wins)', 'progress (up|forward) by {n}'],
      slots: { n: s('number') },
      says: 'add {n} to progress',
      tests: [['add 1 to progress', { n: 1 }], ['record 3 wins', { n: 3 }]],
    }),
    b('progressAdd', 2, {
      phrases: ['(count|record) a (win|victory)', 'add (a|one) (win|point of progress)'],
      args: { n: 1 },
      says: 'record a win',
      tests: [['record a win']],
    }),
    b('progressMilestones', 1, {
      phrases: ['set [the] milestones [to] {list}', '(unlock|make) milestones {list}'],
      slots: { list: s('text') },
      says: 'set milestones {list}',
      tests: [['set milestones 5:Park map', { list: '5:Park map' }]],
    }),
    b('progressLevels', 1, {
      phrases: ['(set|use) levels [of] {base} xp [growing] {growth} times [bigger]', 'levels (start|begin) at {base} xp and grow {growth} times'],
      slots: { base: s('number'), growth: s('number') },
      says: 'levels: {base} xp, each {growth} times bigger',
      tests: [['set levels of 10 xp growing 1.5 times bigger', { base: 10, growth: 1.5 }]],
    }),
    b('progressGate', 1, {
      phrases: ['only continue if {id} is unlocked', 'only (go on|continue) if (the player|I) (has|have) unlocked {id}'],
      slots: { id: s('text') },
      says: 'only continue if {id} is unlocked',
      tests: [['only continue if skins is unlocked', { id: 'skins' }]],
    }),
    b('unitsUse', 1, {
      phrases: ['(use|show|switch to) [the] metric [units]', 'go metric'],
      args: { system: 'metric' },
      says: 'use metric units',
      tests: [['use metric units', {}], ['switch to metric', {}]],
    }),
    b('unitsUse', 2, {
      phrases: ['(use|show|switch to) [the] (imperial|us|american) [units]', 'go imperial'],
      args: { system: 'imperial' },
      says: 'use imperial units',
      tests: [['use imperial units', {}], ['go imperial', {}]],
    }),
    b('unitsUse', 3, {
      phrases: ['(use|show) units (by|from) [the] (device|player|language)', 'pick [the] units automatically'],
      args: { system: 'auto' },
      says: 'pick the units automatically',
      tests: [['pick the units automatically', {}]],
    }),
    b('unitsConvert', 1, {
      phrases: ['convert {value} {from} to {to} into {name}'],
      slots: { value: s('number'), from: s('text'), to: s('text'), name: s('text') },
      says: 'convert {value} {from} to {to} into {name}',
      tests: [['convert 100 ft to m into dist', { value: 100, from: 'ft', to: 'm', name: 'dist' }]],
    }),
    b('progressReset', 1, {
      phrases: ['(reset|clear|erase|forget) [the] progress', 'start progress over'],
      says: 'reset progress',
      tests: [['reset progress']],
    }),
    b('dayNightStart', 1, {
      phrases: ['start [the] day and night (clock|cycle)', 'start [the] day and night', 'turn on [the] day and night [cycle]', 'make it (day and night|go from day to night)'],
      says: 'start the day and night clock',
      tests: [['start the day and night clock']],
    }),
    b('dayNightSet', 1, {
      phrases: ['set [the] (time|clock) to {hour} o clock', 'make it {hour} o clock'],
      slots: { hour: s('number') },
      says: 'set the time to {hour} o clock',
      tests: [['set the time to 9 o clock', { hour: 9 }]],
    }),
    b('dayNightStop', 1, {
      phrases: ['(stop|turn off) [the] day and night (clock|cycle)', '(stop|turn off) [the] day and night'],
      says: 'stop the day and night clock',
      tests: [['stop the day and night clock']],
    }),
    b('gameOver', 1, {
      phrases: ['game over', 'end the game', 'you lose'],
      says: 'game over',
      tests: [['game over'], ['end the game']],
    }),
    b('gameOver', 2, {
      phrases: ['game over (with|saying) {text}', 'end the game (with|saying) {text}'],
      slots: { text: s('text') },
      says: 'game over {text}',
      tests: [['game over saying You crashed', { text: 'You crashed' }]],
    }),
    b('youWin', 1, {
      phrases: ['you win', '(win|beat|finish|complete) the (level|room|game)', 'level (complete|done)'],
      says: 'you win',
      tests: [['you win'], ['beat the level']],
    }),
    b('youWin', 2, {
      phrases: ['you win (with|saying) {text}', '(win|beat) the (level|room|game) (with|saying) {text}'],
      slots: { text: s('text') },
      says: 'you win {text}',
      tests: [['you win saying Great job', { text: 'Great job' }]],
    }),
    b('gotoRoom', 1, {
      phrases: ['go to [the] room {room}', '(go|switch|move) to {room}', '(load|open|enter) [the] room {room}'],
      slots: { room: s('room') },
      says: 'go to room {room}',
      tests: [['go to the room Level 2', { room: 'Level 2' }], ['go to Menu', { room: 'Menu' }]],
    }),
    b('gotoRoom', 2, {
      phrases: ['go to [the] room {room} with a {how} [transition]', '(go|switch|move) to {room} with a {how} [transition]'],
      slots: { room: s('room'), how: s('text') },
      says: 'go to room {room} with a {how}',
      tests: [['go to Menu with a fade', { room: 'Menu', how: 'fade' }]],
    }),
    b('nextRoom', 1, {
      phrases: ['(go to|load) [the] next (room|level)', 'next (room|level)', 'on to the next (room|level)'],
      says: 'go to the next room',
      tests: [['go to the next level'], ['next room']],
    }),
    b('nextRoom', 2, {
      phrases: ['(go to|load) [the] next (room|level) with a {how} [transition]'],
      slots: { how: s('text') },
      says: 'go to the next room with a {how}',
      tests: [['go to the next level with a wipe', { how: 'wipe' }]],
    }),
    b('restartRoom', 1, {
      phrases: ['restart [(this|the)] (room|level)', '(start|play|try) [(this|the)] (room|level) again', '(redo|replay) [(this|the)] (room|level)'],
      says: 'restart this room',
      tests: [['restart the level'], ['play this room again']],
    }),
    b('restartRoom', 2, {
      phrases: ['restart [(this|the)] (room|level) with a {how} [transition]'],
      slots: { how: s('text') },
      says: 'restart this room with a {how}',
      tests: [['restart the room with a crossfade', { how: 'crossfade' }]],
    }),
    b('restart', 1, {
      phrases: ['restart [the] game', 'start [the] game (again|over)', 'start over'],
      says: 'restart the game',
      tests: [['restart the game'], ['start over']],
    }),
    b('playStory', 1, {
      phrases: ['play [the] story {story}', '(start|show|tell) [the] story {story}', 'play [the] {story} story'],
      slots: { story: s('story') },
      says: 'play story {story}',
      tests: [['play the story Intro', { story: 'Intro' }]],
    }),
    b('say', 1, {
      phrases: ['say {text}', '(show|open) a speech (bubble|box) [saying] {text}'],
      slots: { text: s('text') },
      says: 'say {text}',
      tests: [['say Hello there', { text: 'Hello there' }]],
    }),
    b('say', 2, {
      phrases: ['{speaker} says {text}', '(have|let) {speaker} say {text}'],
      slots: { speaker: s('text'), text: s('text') },
      says: '{speaker} says {text}',
      tests: [['the Captain says Welcome aboard', { speaker: 'Captain', text: 'Welcome aboard' }]],
    }),
    b('say', 3, {
      phrases: ['say {text} without (pausing|stopping) [the game]', 'say {text} and (keep going|carry on|go on)'],
      slots: { text: s('text') },
      args: { pause: 'no' },
      says: 'say {text} without pausing',
      tests: [['say Watch out without pausing', { text: 'Watch out' }]],
    }),
    b('askText', 1, {
      phrases: ['ask {question} and (keep|store|save|put) [the] (answer|it) in {name}', 'ask [the player] {question} [and] (keep|store|save) [the] answer (in|as) {name}'],
      slots: { question: s('text'), name: s('var') },
      says: 'ask {question} and keep the answer in {name}',
      tests: [['ask How much gold do you want and keep the answer in gold', { question: 'How much gold do you want', name: 'gold' }]],
    }),
    b('saveGame', 1, {
      phrases: ['save the game', 'save [(my|the)] progress', 'save'],
      says: 'save the game',
      tests: [['save the game'], ['save my progress']],
    }),
    b('eraseSave', 1, {
      phrases: ['erase [the] (saved game|save|save file)', '(clear|wipe|forget) [the] (saved game|save)'],
      says: 'erase the saved game',
      tests: [['erase the saved game'], ['clear the save']],
    }),
    b('saveSlot', 1, {
      phrases: ['save [the game] (in|to|into) [save] slot {n}'],
      slots: { n: s('number') },
      says: 'save the game in slot {n}',
      tests: [['save the game in slot 2', { n: 2 }]],
    }),
    b('loadSlot', 1, {
      phrases: ['load [the game] from [save] slot {n}', 'load [save] slot {n}'],
      slots: { n: s('number') },
      says: 'load the game from slot {n}',
      tests: [['load the game from slot 1', { n: 1 }]],
    }),
    b('setQuality', 1, {
      phrases: ['set [the] quality to low', '(use|switch to) low quality', '(lower|turn down) the quality'],
      args: { q: 'low' },
      says: 'set the quality to low',
      tests: [['set the quality to low'], ['turn down the quality']],
    }),
    b('setQuality', 2, {
      phrases: ['set [the] quality to high', '(use|switch to) high quality', '(raise|turn up) the quality'],
      args: { q: 'high' },
      says: 'set the quality to high',
      tests: [['use high quality']],
    }),
    b('uiShow', 1, {
      phrases: ['show [the] (ui|panel) {name}', 'show [the] {name} (ui|panel)'],
      slots: { name: s('text') },
      args: { how: 'show' },
      says: 'show UI {name}',
      tests: [['show the UI Panel 1', { name: 'Panel 1' }], ['show the Shop panel', { name: 'Shop' }]],
    }),
    b('uiShow', 2, {
      phrases: ['hide [the] (ui|panel) {name}', 'hide [the] {name} (ui|panel)'],
      slots: { name: s('text') },
      args: { how: 'hide' },
      says: 'hide UI {name}',
      tests: [['hide the UI Panel 1', { name: 'Panel 1' }]],
    }),
    b('uiShow', 3, {
      phrases: ['(toggle|flip) [the] (ui|panel) {name}', 'show or hide [the] (ui|panel) {name}'],
      slots: { name: s('text') },
      args: { how: 'toggle' },
      says: 'show or hide UI {name}',
      tests: [['toggle the UI Menu Panel', { name: 'Menu Panel' }]],
    }),
    b('uiSet', 1, {
      phrases: ['set [the] text of [the] ui {name} to {value}', 'change [the] text (of|on) [the] ui {name} to {value}'],
      slots: { name: s('text'), value: s('text') },
      args: { setting: 'text' },
      says: 'set the text of UI {name} to {value}',
      tests: [['set the text of the UI Score Box to Hello', { name: 'Score Box', value: '"Hello"' }]],
    }),
    b('uiSet', 2, {
      phrases: ['set [the] {setting} of [the] ui {name} to {value}'],
      slots: { setting: s('text'), name: s('text'), value: s('number') },
      says: 'set the {setting} of UI {name} to {value}',
      tests: [['set the alpha of the UI Panel 1 to 0.5', { setting: 'alpha', name: 'Panel 1', value: 0.5 }]],
    }),

    // ============================================================
    // 🧱 OBJECTS
    // ============================================================
    b('spawn', 1, {
      phrases: ['(spawn|make) {object} at x {x} [and] y {y}', '(spawn|make) {object} at {x} {y}'],
      slots: { object: s('node'), x: s('number'), y: s('number') },
      says: 'create {object} at x {x} y {y}',
      tests: [['make a coin at x 100 y 200', { object: 'Coin', x: 100, y: 200 }]],
    }),
    b('spawn', 2, {
      phrases: ['(spawn|make) [(another|one more)] {object}', '(spawn|make) [(another|one more)] {object} (here|where I am|on me)'],
      slots: { object: s('node') },
      says: 'create {object} here',
      tests: [['spawn a rock', { object: 'Rock' }], ['make another bullet here', { object: 'Bullet' }]],
    }),
    // (along an edge, at a random place on it: falling rocks, coins, enemies coming in -- a dodger's or a shooter's spawner)
    b('spawn', 3, {
      phrases: ['(spawn|make|create|drop) {object} at a random (x|spot|place) at the top [of the (room|screen)]',
        '(spawn|make|create|drop) {object} at the top [of the (room|screen)] at a random (x|spot|place)',
        '(spawn|make|create|drop) {object} (at|along|across) the top [of the (room|screen)] (at random|randomly)',
        '(spawn|make|create|drop) {object} from the top [of the (room|screen)]'],
      slots: { object: s('node') },
      args: { x: 'random(16, game.width - 16)', y: '0' },
      says: 'create {object} at a random x at the top',
      tests: [['make a rock at a random x at the top', { object: 'Rock' }], ['drop a coin from the top', { object: 'Coin' }]],
    }),
    b('spawn', 4, {
      phrases: ['(spawn|make|create) {object} at a random (x|spot|place) at the bottom [of the (room|screen)]',
        '(spawn|make|create) {object} (at|along|across) the bottom [of the (room|screen)] (at random|randomly)'],
      slots: { object: s('node') },
      args: { x: 'random(16, game.width - 16)', y: 'game.height' },
      says: 'create {object} at a random x at the bottom',
      tests: [['make a rock at a random x at the bottom', { object: 'Rock' }]],
    }),
    b('spawn', 5, {
      phrases: ['(spawn|make|create) {object} at a random (y|spot|place) on the (right|right side) [of the (room|screen)]',
        '(spawn|make|create) {object} from the right [side] [of the (room|screen)]'],
      slots: { object: s('node') },
      args: { x: 'game.width', y: 'random(16, game.height - 16)' },
      says: 'create {object} at a random y on the right',
      tests: [['make a rock from the right', { object: 'Rock' }]],
    }),
    b('spawn', 6, {
      phrases: ['(spawn|make|create) {object} at a random (y|spot|place) on the (left|left side) [of the (room|screen)]',
        '(spawn|make|create) {object} from the left [side] [of the (room|screen)]'],
      slots: { object: s('node') },
      args: { x: '0', y: 'random(16, game.height - 16)' },
      says: 'create {object} at a random y on the left',
      tests: [['make a rock from the left', { object: 'Rock' }]],
    }),
    b('spawnRandom', 1, {
      phrases: ['(spawn|make) {object} (at a random (spot|place)|somewhere random|anywhere|randomly)', '(spawn|make) {object} in a random (spot|place)'],
      slots: { object: s('node') },
      says: 'create {object} at a random spot',
      tests: [['spawn a rock at a random spot', { object: 'Rock' }], ['make a coin somewhere random', { object: 'Coin' }]],
    }),
    b('destroySelf', 1, {
      phrases: ['destroy (me|myself|itself|this|it|this one)', '(disappear|vanish)'],
      says: 'destroy this',
      tests: [['destroy this'], ['disappear']],
    }),
    b('destroyOther', 1, {
      phrases: ['destroy [the] (thing|one) (touched|hit)', 'destroy [the] (other|other one|touched one)', 'destroy what (it|I) (touched|hit|touches|hits)', 'destroy [the] thing (it|I) (touched|hit|touches|hits)'],
      says: 'destroy the thing touched',
      tests: [['destroy the thing touched'], ['destroy what it hits']],
    }),
    b('setTile', 1, {
      phrases: ['(set|put|place|paint) [the] tile {tile} here', '(set|put|place|paint) [a] {tile} tile here'],
      slots: { tile: s('tile') },
      says: 'set tile {tile} here',
      tests: [['put the tile Grass here', { tile: 'Grass' }]],
    }),
    b('setTile', 2, {
      phrases: ['(set|put|place|paint) [the] tile {tile} (under the finger|where I tap)', '(set|put|place|paint) [a] {tile} tile (under the finger|where I tap)'],
      slots: { tile: s('tile') },
      args: { where: 'finger' },
      says: 'set tile {tile} under the finger',
      tests: [['paint a Grass tile under the finger', { tile: 'Grass' }]],
    }),
    b('setTile', 3, {
      phrases: ['(set|put|place|paint) [the] tile {tile} (under|below) (my|its) feet', '(set|put|place|paint) [a] {tile} tile (under|below) (me|it|my feet|its feet)'],
      slots: { tile: s('tile') },
      args: { where: 'below' },
      says: 'set tile {tile} just under its feet',
      tests: [['put a Grass tile under my feet', { tile: 'Grass' }]],
    }),
    b('setTile', 4, {
      phrases: ['(rub out|erase|clear) the tile here', '(rub out|erase|clear) the tile (under|below) (me|my feet)'],
      args: { tile: '' },
      says: 'rub out the tile here',
      tests: [['rub out the tile here']],
    }),
    b('attachTo', 1, {
      phrases: ['ride on [the] [nearest] {object}', '(attach|stick) [me] (to|onto) [the] [nearest] {object}', 'get on [the] [nearest] {object}'],
      slots: { object: s('node') },
      says: 'ride on the nearest {object}',
      tests: [['ride on the player', { object: 'Player' }], ['attach to the nearest rock', { object: 'Rock' }]],
    }),
    b('attachTo', 2, {
      phrases: ['ride on [the] [nearest] {object} turning with it', 'ride on [the] [nearest] {object} like a (hat|rider)', '(sit|stand) on [the] [nearest] {object}'],
      slots: { object: s('node') },
      args: { turns: 'with' },
      says: 'ride on the nearest {object} always turning with it',
      tests: [['ride on the player like a hat', { object: 'Player' }]],
    }),
    b('attachTo', 3, {
      phrases: ['ride on [the] [nearest] {object} (aiming|turning) by myself'],
      slots: { object: s('node') },
      args: { turns: 'own' },
      says: 'ride on the nearest {object} turning by my own aim',
      tests: [['ride on the player aiming by myself', { object: 'Player' }]],
    }),
    b('lockTurn', 1, {
      phrases: ['lock my turn [to what I ride on]', 'lock (the turret|my aim|my turning)', 'always turn with what I ride on'],
      args: { how: 'lock' },
      says: 'lock my turn to what I ride on',
      tests: [['lock the turret']],
    }),
    b('lockTurn', 2, {
      phrases: ['unlock my turn', 'unlock (the turret|my aim|my turning)', '(aim|turn) by myself again'],
      args: { how: 'unlock' },
      says: 'unlock my turn',
      tests: [['unlock the turret']],
    }),
    b('lockTurn', 3, {
      phrases: ['(toggle|switch) [(my|the)] turn lock', 'lock or unlock my turn'],
      args: { how: 'toggle' },
      says: 'switch my turn lock',
      tests: [['toggle the turn lock']],
    }),
    b('detach', 1, {
      phrases: ['get off [what I ride on]', '(detach|dismount)', 'stop riding'],
      says: 'get off what I ride on',
      tests: [['get off'], ['stop riding']],
    }),
    b('pickUp', 1, {
      phrases: ['pick up [the] [nearest] {object}', 'pick [the] [nearest] {object} up', '(grab|collect|carry|lift) [the] [nearest] {object}'],
      slots: { object: s('node') },
      says: 'pick up the nearest {object}',
      tests: [['pick up the coin', { object: 'Coin' }], ['grab the nearest rock', { object: 'Rock' }]],
    }),
    b('pickUp', 2, {
      phrases: ['pick up [the] [nearest] {object} within {range} [(px|pixels)]', '(grab|collect|carry|lift) [the] [nearest] {object} within {range} [(px|pixels)]'],
      slots: { object: s('node'), range: s('number') },
      says: 'pick up the nearest {object} within {range} px',
      tests: [['pick up the nearest coin within 60 pixels', { object: 'Coin', range: 60 }]],
    }),
    b('dropIt', 1, {
      phrases: ["(drop|put down) (it|what I carry|what I'm carrying|what I am carrying)", 'put it down', 'drop it here'],
      args: { how: 'drop' },
      says: 'drop what I carry',
      tests: [['drop it'], ['put it down']],
    }),
    b('dropIt', 2, {
      phrases: ["deliver (it|what I carry|what I'm carrying|what I am carrying)", 'use up what I carry'],
      args: { how: 'deliver' },
      says: 'deliver what I carry',
      tests: [['deliver it']],
    }),
    b('spawnAtPoint', 1, {
      phrases: ['(make|spawn|shoot|fire) {object} (from|at) my {point} point', '(make|spawn|shoot|fire) {object} (from|at) my point {point}'],
      slots: { object: s('node'), point: s('text') },
      says: 'make {object} at my {point} point',
      tests: [['shoot a bullet from my Muzzle point', { object: 'Bullet', point: 'Muzzle' }]],
    }),
    b('spawnAtPoint', 2, {
      phrases: ['(make|spawn|shoot|fire) {object} (from|at) my {point} point at [a] speed [of] {speed}'],
      slots: { object: s('node'), point: s('text'), speed: s('number') },
      says: 'make {object} at my {point} point at speed {speed}',
      tests: [['fire a bullet from my Muzzle point at speed 12', { object: 'Bullet', point: 'Muzzle', speed: 12 }]],
    }),
    b('attachAtPoint', 1, {
      phrases: ['ride on [the] [nearest] {object} at its {point} [point]', '(attach|stick) [me] (to|onto) [the] [nearest] {object} at its {point} [point]'],
      slots: { object: s('node'), point: s('text') },
      says: 'ride on the nearest {object} at its {point} point',
      tests: [['ride on the player at its Hand point', { object: 'Player', point: 'Hand' }]],
    }),
    b('attachAtPoint', 2, {
      phrases: ['ride on [the] [nearest] {object} at its {point} [point] (aiming|turning) by myself', '(attach|stick) [me] (to|onto) [the] [nearest] {object} at its {point} [point] like a turret'],
      slots: { object: s('node'), point: s('text') },
      args: { turn: 'own' },
      says: 'ride on the nearest {object} at its {point} point turning by my own aim',
      tests: [['attach me to the player at its Top point like a turret', { object: 'Player', point: 'Top' }]],
    }),
    b('letGo', 1, {
      phrases: ['let go', 'let go of what I (hang from|ride on|hold on to)'],
      args: { who: 'me' },
      says: 'let go of what I ride on',
      tests: [['let go']],
    }),
    b('letGo', 2, {
      phrases: ['(drop|throw off|shake off) (all [of] my riders|my riders|everything riding on me)', '(make|let) everything riding on me (get off|let go)'],
      args: { who: 'riders' },
      says: 'make everything riding on me get off',
      tests: [['throw off all my riders']],
    }),
    b('letGo', 3, {
      phrases: ['destroy (all [of] my riders|my riders|everything riding on me)'],
      args: { who: 'destroy' },
      says: 'destroy everything riding on me',
      tests: [['destroy everything riding on me']],
    }),
    b('joinTo', 1, {
      phrases: ['(join|tie|hang) (me|myself) (to|from) [the] [nearest] {object} [at its {point} [point]] (by|with|on) a rope', 'tie a rope (to|from) [the] [nearest] {object} [at its {point} [point]]'],
      slots: { object: s('node'), point: s('text', { default: '' }) },
      args: { kind: 'rope' },
      says: 'join me to the nearest {object} at its {point} point by a rope',
      tests: [['join me to the player by a rope', { object: 'Player' }], ['tie a rope to the player at its Hook point', { object: 'Player', point: 'Hook' }]],
    }),
    b('joinTo', 2, {
      phrases: ['(join|tie|hang) (me|myself) (to|from) [the] [nearest] {object} [at its {point} [point]] (by|with|on) a pin', 'pin (me|myself) to [the] [nearest] {object} [at its {point} [point]]'],
      slots: { object: s('node'), point: s('text', { default: '' }) },
      args: { kind: 'pin' },
      says: 'join me to the nearest {object} at its {point} point by a pin',
      tests: [['pin me to the player', { object: 'Player' }]],
    }),
    b('joinTo', 3, {
      phrases: ['(join|tie|hang) (me|myself) (to|from) [the] [nearest] {object} [at its {point} [point]] (by|with|on) a spring', 'put (me|myself) on a spring (to|from) [the] [nearest] {object}'],
      slots: { object: s('node'), point: s('text', { default: '' }) },
      args: { kind: 'spring' },
      says: 'join me to the nearest {object} at its {point} point by a spring',
      tests: [['join me to the player with a spring', { object: 'Player' }]],
    }),
    b('unjoin', 1, {
      phrases: ['(cut|break) [my] (rope|joint)', 'let go of my (joint|rope)', 'unjoin [me]'],
      says: 'let go of my joint',
      tests: [['cut the rope'], ['unjoin']],
    }),

    // ============================================================
    // 🏆 SCORE, LIVES, HEALTH (the game's own: Game tab)
    // ============================================================
    b('addScore', 1, {
      phrases: ['add {amount} to [the] score', '(get|gain|earn|score|win) {amount} [more] points', '(increase|raise) [the] score by {amount}', 'add {amount} points'],
      slots: { amount: s('number') },
      says: 'add {amount} to the score',
      tests: [['add 10 to the score', { amount: 10 }], ['get 5 points', { amount: 5 }], ['increase the score by 3', { amount: 3 }]],
    }),
    b('addScore', 2, {
      phrases: ['(score|get|gain|earn|add) a point'],
      args: { amount: 1 },
      says: 'add 1 to the score',
      tests: [['score a point']],
    }),
    b('addScore', 3, {
      phrases: ['lose {amount} points', '(subtract|take) {amount} (from [the] score|points [away])', '(decrease|lower|reduce) [the] score by {amount}'],
      slots: { amount: less() },
      says: 'take {amount} from the score',
      tests: [['lose 5 points', { amount: -5 }], ['take 10 from the score', { amount: -10 }]],
    }),
    b('setScore', 1, {
      phrases: ['set [the] score to {value}', 'make [the] score {value}', 'change [the] score to {value}'],
      slots: { value: s('number') },
      says: 'set the score to {value}',
      tests: [['set the score to 50', { value: 50 }]],
    }),
    b('setScore', 2, {
      phrases: ['(reset|clear) [the] score', 'set [the] score back to (zero|0)'],
      args: { value: 0 },
      says: 'reset the score',
      tests: [['reset the score']],
    }),
    b('addLives', 1, {
      phrases: ['(add|gain|get) {n} [extra] lives', 'add {n} to [the] lives', '(get|gain) {n} more lives'],
      slots: { n: s('number') },
      says: 'add {n} lives',
      tests: [['gain 2 lives', { n: 2 }], ['add 3 to the lives', { n: 3 }]],
    }),
    b('addLives', 2, {
      phrases: ['lose {n} lives', '(take|subtract) {n} (lives|from [the] lives)'],
      slots: { n: less() },
      says: 'lose {n} lives',
      tests: [['lose 2 lives', { n: -2 }]],
    }),
    b('addLives', 3, {
      phrases: ['lose a life', 'take a life [away]'],
      args: { n: -1 },
      says: 'lose a life',
      tests: [['lose a life']],
    }),
    b('addLives', 4, {
      phrases: ['(gain|get|add) [(an|one)] extra life', '(gain|get) a life', 'one up'],
      args: { n: 1 },
      says: 'gain a life',
      tests: [['get an extra life']],
    }),
    b('setLives', 1, {
      phrases: ['set [the] lives to {n}', '(reset|change) [the] lives to {n}', 'make [the] lives {n}'],
      slots: { n: s('number') },
      says: 'set lives to {n}',
      tests: [['set lives to 3', { n: 3 }]],
    }),
    b('addHealth', 1, {
      phrases: ['heal [by] {n}', 'add {n} to the health bar', '(increase|raise|fill) the health bar by {n}'],
      slots: { n: s('number') },
      says: 'heal by {n}',
      tests: [['heal 10', { n: 10 }], ['heal by 25', { n: 25 }]],
    }),
    b('addHealth', 2, {
      phrases: ['take {n} damage', 'get hurt [by] {n}', '(lose|take) {n} from the health bar', '(decrease|lower|reduce) the health bar by {n}'],
      slots: { n: less() },
      says: 'take {n} damage',
      tests: [['take 5 damage', { n: -5 }], ['get hurt by 10', { n: -10 }]],
    }),
    b('setHealth', 1, {
      phrases: ['set the health bar to {n}', 'make the health bar {n}'],
      slots: { n: s('number') },
      says: 'set the health bar to {n}',
      tests: [['set the health bar to 50', { n: 50 }]],
    }),
    b('setHealth', 2, {
      phrases: ['(fill|refill|restore) [the] health [bar] [to full]', 'heal (fully|completely|all the way)', 'full health'],
      args: { n: 'game.healthMax' },
      says: 'fill the health bar',
      tests: [['refill the health bar'], ['heal completely']],
    }),

    // ============================================================
    // 🔢 VARIABLES
    // ============================================================
    b('setVar', 1, {
      phrases: ['set {name} to {value}', 'change {name} to {value}', 'make {name} (be|equal) {value}'],
      slots: { name: s('var'), value: s('number') },
      says: 'set {name} to {value}',
      tests: [['set hp to 5', { name: 'hp', value: 5 }], ['change speed to 2.5', { name: 'speed', value: 2.5 }]],
    }),
    b('setVar', 2, {
      phrases: ['set [the] {name} of {of} to {value}', 'change [the] {name} of {of} to {value}'],
      slots: { name: s('var'), of: s('who'), value: s('number') },
      says: 'set {name} of {of} to {value}',
      tests: [['set the speed of the player to 3', { name: 'speed', of: 'Player', value: 3 }], ['set ammo of other to 0', { name: 'ammo', of: 'other', value: 0 }]],
    }),
    b('addVar', 1, {
      phrases: ['add {amount} to {name}', '(increase|raise) {name} by {amount}', '(gain|get) {amount} [more] {name}'],
      slots: { name: s('var'), amount: s('number') },
      says: 'add {amount} to {name}',
      tests: [['add 10 to ammo', { amount: 10, name: 'ammo' }], ['increase speed by 2', { name: 'speed', amount: 2 }]],
    }),
    b('addVar', 2, {
      phrases: ['(subtract|take) {amount} from {name}', '(decrease|lower|reduce) {name} by {amount}', '(lose|use) {amount} {name}'],
      slots: { name: s('var'), amount: less() },
      says: 'take {amount} from {name}',
      tests: [['use 1 ammo', { amount: -1, name: 'ammo' }], ['reduce speed by 2', { name: 'speed', amount: -2 }]],
    }),
    b('addVar', 3, {
      phrases: ['add {amount} to [the] {name} of {of}', 'give {of} {amount} [more] {name}'],
      slots: { of: s('who'), name: s('var'), amount: s('number') },
      says: 'add {amount} to {name} of {of}',
      tests: [['add 5 to the speed of the player', { amount: 5, name: 'speed', of: 'Player' }], ['give other 3 more ammo', { of: 'other', amount: 3, name: 'ammo' }]],
    }),
    b('addVar', 4, {
      phrases: ['(subtract|take) {amount} from [the] {name} of {of}', 'take {amount} {name} from {of}'],
      slots: { of: s('who'), name: s('var'), amount: less() },
      says: 'take {amount} from {name} of {of}',
      tests: [['take 2 from the ammo of other', { amount: -2, name: 'ammo', of: 'other' }]],
    }),
    b('setVarRandom', 1, {
      phrases: ['set {name} to [a] random [whole] number (from|between) {min} (to|and) {max}', '(pick|roll) [a] random number (from|between) {min} (to|and) {max} (for|into) {name}'],
      slots: { name: s('var'), min: s('number'), max: s('number') },
      says: 'set {name} to a random number from {min} to {max}',
      tests: [['set speed to a random number from 1 to 6', { name: 'speed', min: 1, max: 6 }]],
    }),
    b('setVarRandom', 2, {
      phrases: ['set {name} to [any] random (decimal|fraction) [number] (from|between) {min} (to|and) {max}'],
      slots: { name: s('var'), min: s('number'), max: s('number') },
      args: { whole: 'any' },
      says: 'set {name} to any random number from {min} to {max}',
      tests: [['set speed to a random decimal between 0 and 1', { name: 'speed', min: 0, max: 1 }]],
    }),
    b('setGlobal', 1, {
      phrases: ['set [the] (global|game) {name} to {value}', "set [the] game's {name} to {value}"],
      slots: { name: s('var'), value: s('number') },
      says: 'set global {name} to {value}',
      tests: [['set the global gold to 100', { name: 'gold', value: 100 }], ["set the game's gold to 0", { name: 'gold', value: 0 }]],
    }),
    b('addGlobal', 1, {
      phrases: ["add {amount} to [the] (global|game|game's) {name}", "(increase|raise) [the] (global|game|game's) {name} by {amount}"],
      slots: { name: s('var'), amount: s('number') },
      says: 'add {amount} to global {name}',
      tests: [['add 1 to the global gold', { amount: 1, name: 'gold' }]],
    }),
    b('addGlobal', 2, {
      phrases: ["(subtract|take) {amount} from [the] (global|game|game's) {name}", "(decrease|lower|reduce) [the] (global|game|game's) {name} by {amount}"],
      slots: { name: s('var'), amount: less() },
      says: 'take {amount} from global {name}',
      tests: [["take 5 from the game's gold", { amount: -5, name: 'gold' }]],
    }),
    b('clampVar', 1, {
      phrases: ['keep {name} between {min} and {max}', '(clamp|limit) {name} (between|from) {min} (and|to) {max}', "(don't|never) let {name} go (below|under) {min} or (above|over) {max}"],
      slots: { name: s('var'), min: s('number'), max: s('number') },
      says: 'keep {name} between {min} and {max}',
      tests: [['keep hp between 0 and 10', { name: 'hp', min: 0, max: 10 }], ["don't let speed go below 1 or above 8", { name: 'speed', min: 1, max: 8 }]],
    }),
    b('keepHighest', 1, {
      phrases: ['(remember|keep|save) [the] (highest|biggest|best|peak|maximum) {name} [reached] [(from|of|as)] {value}', '(hold|keep) {name} at (its|the) (peak|high|highest) of {value}'],
      slots: { name: s('var'), value: s('number') },
      says: 'remember the highest {name}: {value}',
      tests: [['remember the highest score from 50', { name: 'score', value: 50 }], ['keep the peak coins of 200', { name: 'coins', value: 200 }]],
    }),
    b('keepLowest', 1, {
      phrases: ['(remember|keep|save) [the] (lowest|smallest|fastest|minimum) {name} [reached] [(from|of|as)] {value}'],
      slots: { name: s('var'), value: s('number') },
      says: 'remember the lowest {name}: {value}',
      tests: [['remember the lowest time from 12', { name: 'time', value: 12 }]],
    }),
    b('setVarOf', 1, {
      phrases: ['set [the] {name} of (all|every|each) [the] {object} to {value}', 'give (all|every|each) {object} [a] {name} of {value}'],
      slots: { name: s('var'), object: s('node'), value: s('number') },
      says: 'set {name} of every {object} to {value}',
      tests: [['set the speed of every rock to 2', { name: 'speed', object: 'Rock', value: 2 }], ['give every coin a speed of 3', { object: 'Coin', name: 'speed', value: 3 }]],
    }),
    b('setNoise', 1, {
      phrases: ['set {name} to [a] smooth random [number] (from|between) {min} (to|and) {max} [drifting {speed}]', '(drift|wobble) {name} (from|between) {min} (to|and) {max} [drifting {speed}]'],
      slots: { name: s('var'), min: s('number'), max: s('number'), speed: s('number', { default: 1 }) },
      says: 'set {name} to smooth random {min} to {max} drifting {speed}',
      tests: [['set speed to smooth random between 1 and 3', { name: 'speed', min: 1, max: 3 }], ['set ammo to a smooth random number from 0 to 5 drifting 0.2', { name: 'ammo', min: 0, max: 5, speed: 0.2 }]],
    }),

    // ============================================================
    // 📋 LISTS and 🎲 random tables
    // ============================================================
    b('listAdd', 1, {
      phrases: ['add {value} to [the] list {list}', 'add {value} to [the] {list} list', '(put|store) {value} (in|into) [the] [list] {list} [list]'],
      slots: { value: s('text'), list: s('var') },
      says: 'add {value} to list {list}',
      tests: [['add sword to the list inventory', { value: '"sword"', list: 'inventory' }], ['put a shield in the inventory', { value: '"shield"', list: 'inventory' }]],
    }),
    b('listAdd', 2, {
      phrases: ['add {value} to the (start|front|beginning) of [the] [list] {list} [list]', '(put|store) {value} at the (start|front|beginning) of [the] [list] {list} [list]'],
      slots: { value: s('text'), list: s('var') },
      args: { where: 'start' },
      says: 'add {value} to the start of list {list}',
      tests: [['add key to the front of the inventory', { value: '"key"', list: 'inventory' }]],
    }),
    b('listRemove', 1, {
      phrases: ['remove {value} from [the] list {list}', 'remove {value} from [the] {list} [list]', 'take {value} out of [the] [list] {list} [list]'],
      slots: { value: s('text'), list: s('var') },
      says: 'remove {value} from list {list}',
      tests: [['remove sword from the inventory', { value: '"sword"', list: 'inventory' }]],
    }),
    b('listRemove', 2, {
      phrases: ['remove (every|all) {value} from [the] [list] {list} [list]', 'remove {value} from [the] [list] {list} [list] (everywhere|every time)'],
      slots: { value: s('text'), list: s('var') },
      args: { all: 'all' },
      says: 'remove every {value} from list {list}',
      tests: [['remove every coin from the inventory', { value: '"coin"', list: 'inventory' }]],
    }),
    b('listRemoveAt', 1, {
      phrases: ['remove item [number] {n} (of|from) [the] [list] {list} [list]'],
      slots: { n: s('number'), list: s('var') },
      says: 'remove item number {n} of list {list}',
      tests: [['remove item 2 from the inventory', { n: 2, list: 'inventory' }]],
    }),
    b('listRemoveAt', 2, {
      phrases: ['remove the first (item|one) (of|from) [the] [list] {list} [list]'],
      slots: { list: s('var') },
      args: { n: 1 },
      says: 'remove the first item of list {list}',
      tests: [['remove the first item from the inventory', { list: 'inventory' }]],
    }),
    b('listRemoveAt', 3, {
      phrases: ['remove the last (item|one) (of|from) [the] [list] {list} [list]'],
      slots: { list: s('var') },
      args: { n: -1 },
      says: 'remove the last item of list {list}',
      tests: [['remove the last item from the inventory list', { list: 'inventory' }]],
    }),
    b('listSetAt', 1, {
      phrases: ['set item [number] {n} (of|in) [the] [list] {list} [list] to {value}', '(change|replace) item [number] {n} (of|in) [the] [list] {list} [list] (to|with) {value}'],
      slots: { n: s('number'), list: s('var'), value: s('text') },
      says: 'set item number {n} of list {list} to {value}',
      tests: [['set item 1 of the inventory to shield', { n: 1, list: 'inventory', value: '"shield"' }]],
    }),
    b('listPick', 1, {
      phrases: ['set {into} to a random (item|one) (of|from) [the] [list] {list} [list]', 'pick a random (item|one) (of|from) [the] [list] {list} [list] [and] (keep|put|store) it in {into}'],
      slots: { into: s('var'), list: s('var') },
      says: 'pick a random item of {list} and keep it in {into}',
      tests: [['pick a random item from the inventory and keep it in ammo', { list: 'inventory', into: 'ammo' }]],
    }),
    b('listPick', 2, {
      phrases: ['take a random (item|one) (out of|from) [the] [list] {list} [list] [and] (keep|put|store) it in {into}', 'set {into} to a random (item|one) taken (out of|from) [the] [list] {list} [list]'],
      slots: { into: s('var'), list: s('var') },
      args: { take: 'take' },
      says: 'take a random item out of {list} and keep it in {into}',
      tests: [['take a random item out of the inventory and put it in ammo', { list: 'inventory', into: 'ammo' }]],
    }),
    b('listShuffle', 1, {
      phrases: ['shuffle [the] [list] {list} [list]', 'mix up [the] [list] {list} [list]'],
      slots: { list: s('var') },
      says: 'shuffle list {list}',
      tests: [['shuffle the inventory', { list: 'inventory' }]],
    }),
    b('listSort', 1, {
      phrases: ['sort [the] [list] {list} [list]', 'sort [the] [list] {list} [list] (smallest|lowest) first', 'sort [the] [list] {list} [list] (alphabetically|from a to z)'],
      slots: { list: s('var') },
      args: { order: 'up' },
      says: 'sort list {list} smallest first',
      tests: [['sort the inventory list', { list: 'inventory' }]],
    }),
    b('listSort', 2, {
      phrases: ['sort [the] [list] {list} [list] (biggest|largest|highest) first', 'sort [the] [list] {list} [list] (backwards|from z to a)'],
      slots: { list: s('var') },
      args: { order: 'down' },
      says: 'sort list {list} biggest first',
      tests: [['sort the inventory biggest first', { list: 'inventory' }]],
    }),
    b('listClear', 1, {
      phrases: ['(empty|clear) [the] [list] {list} [list]', 'remove everything from [the] [list] {list} [list]'],
      slots: { list: s('var') },
      says: 'empty list {list}',
      tests: [['empty the inventory', { list: 'inventory' }]],
    }),
    b('ifInList', 1, {
      phrases: [`${ONLY} if {value} is in [the] [list] {list} [list]`, `${ONLY} if [the] [list] {list} [list] (has|contains|holds) {value}`],
      slots: { value: s('text'), list: s('var') },
      args: { is: 'is' },
      says: 'only continue if {value} is in list {list}',
      tests: [['only continue if sword is in the inventory', { value: '"sword"', list: 'inventory' }]],
    }),
    b('ifInList', 2, {
      phrases: [`${ONLY} if {value} (is not|isn't) in [the] [list] {list} [list]`, `${ONLY} if [the] [list] {list} [list] (doesn't have|doesn't contain|has no) {value}`],
      slots: { value: s('text'), list: s('var') },
      args: { is: 'not' },
      says: "only continue if {value} isn't in list {list}",
      tests: [["only go on if the inventory doesn't have key", { value: '"key"', list: 'inventory' }]],
    }),
    b('forEach', 1, {
      phrases: ['for each {item} (in|of) [the] [list] {list} [list]', '(go|loop) through (each|every) {item} (in|of) [the] [list] {list} [list]'],
      slots: { item: s('text'), list: s('var') },
      says: 'for each {item} of list {list}',
      tests: [['for each item in the inventory', { item: 'item', list: 'inventory' }], ['for each thing in the list inventory', { item: 'thing', list: 'inventory' }]],
    }),
    b('nextItem', 1, {
      phrases: ['skip to the next item', '(skip|go on to) [the] next item', 'skip this item'],
      says: 'skip to the next item',
      tests: [['skip to the next item']],
    }),
    b('endForEach', 1, {
      phrases: ['end [the] for each', 'end [the] loop', 'end of [the] (loop|for each)'],
      says: 'end for each',
      tests: [['end for each']],
    }),
    b('tablePick', 1, {
      phrases: ['set {into} to a pick from [the] [table] {table} [table]', 'pick from [the] [table] {table} [table] [and] (keep|put|store) it in {into}', 'roll [on] [the] [table] {table} [table] (into|for) {into}'],
      slots: { into: s('var'), table: s('table') },
      says: 'pick from {table} into {into}',
      tests: [['pick from the Loot table and keep it in ammo', { table: 'Loot', into: 'ammo' }]],
    }),
    b('tablePickToList', 1, {
      phrases: ['pick from [the] [table] {table} [table] [and] add [it] to [the] [list] {list} [list]', 'add a pick from [the] [table] {table} [table] to [the] [list] {list} [list]'],
      slots: { table: s('table'), list: s('var') },
      says: 'pick from {table} and add it to list {list}',
      tests: [['pick from the Loot table and add it to the inventory', { table: 'Loot', list: 'inventory' }]],
    }),
    b('tableSpawn', 1, {
      phrases: ['(make|spawn) what [the] [table] {table} [table] picks', '(make|spawn) something from [the] [table] {table} [table]'],
      slots: { table: s('table') },
      says: 'make what {table} picks here',
      tests: [['spawn what the Loot table picks', { table: 'Loot' }]],
    }),
    b('tableWeight', 1, {
      phrases: ['set [the] (weight|chance) of {value} in [the] [table] {table} [table] to {weight}', 'make {value} (weigh|weight) {weight} in [the] [table] {table} [table]'],
      slots: { value: s('text'), table: s('table'), weight: s('number') },
      says: 'set the weight of {value} in {table} to {weight}',
      tests: [['set the weight of Gem in the Loot table to 5', { value: 'Gem', table: 'Loot', weight: 5 }]],
    }),
    b('tableWeight', 2, {
      phrases: ['never (pick|drop) {value} from [the] [table] {table} [table]'],
      slots: { value: s('text'), table: s('table') },
      args: { weight: 0 },
      says: 'never pick {value} from {table}',
      tests: [['never pick Gem from the Loot table', { value: 'Gem', table: 'Loot' }]],
    }),

    // ============================================================
    // 🎒 ITEMS: loot, item types, merging, crafting, currencies, the shop
    // ============================================================
    b('dropLoot', 1, {
      phrases: ['drop [some] loot [here]', 'drop [some] treasure [here]'],
      says: 'drop loot here',
      tests: [['drop loot'], ['drop some loot here']],
    }),
    b('dropLoot', 2, {
      phrases: ['drop loot from [the] [table] {from} [table]', 'drop [some] {from} loot'],
      slots: { from: s('table') },
      says: 'drop loot from {from}',
      tests: [['drop loot from the Loot table', { from: 'Loot' }]],
    }),
    b('dropLoot', 3, {
      phrases: ['drop {count} (loot|things|items|pieces of loot) from [the] [table] {from} [table]'],
      slots: { count: s('number'), from: s('table') },
      says: 'drop {count} loot from {from}',
      tests: [['drop 3 things from the Loot table', { count: 3, from: 'Loot' }]],
    }),
    b('itemNumber', 1, {
      phrases: ['set {into} to [the] {stat} of [the] item {item}'],
      slots: { into: s('var'), stat: s('text'), item: s('text') },
      says: 'set {into} to the {stat} of item {item}',
      tests: [['set ammo to the power of the item Sword', { into: 'ammo', stat: 'power', item: '"Sword"' }]],
    }),
    b('itemNumber', 2, {
      phrases: ['set {into} to [the] {stat} of [the] item in {item}'],
      slots: { into: s('var'), stat: s('text'), item: s('var') },
      says: 'set {into} to the {stat} of the item in {item}',
      tests: [['set speed to the weight of the item in ammo', { into: 'speed', stat: 'weight', item: 'ammo' }]],
    }),
    b('itemInfo', 1, {
      phrases: ['set {into} to [the] (icon|emoji|picture) of [the] item {item}'],
      slots: { into: s('var'), item: s('text') },
      args: { what: 'icon' },
      says: 'set {into} to the icon of item {item}',
      tests: [['set ammo to the icon of the item Sword', { into: 'ammo', item: '"Sword"' }]],
    }),
    b('itemInfo', 2, {
      phrases: ['set {into} to [the] rarity of [the] item {item}'],
      slots: { into: s('var'), item: s('text') },
      args: { what: 'rarity' },
      says: 'set {into} to the rarity of item {item}',
      tests: [['set ammo to the rarity of the item Sword', { into: 'ammo', item: '"Sword"' }]],
    }),
    b('itemInfo', 3, {
      phrases: ['set {into} to [the] shape of [the] item {item}'],
      slots: { into: s('var'), item: s('text') },
      args: { what: 'shape' },
      says: 'set {into} to the shape of item {item}',
      tests: [['set ammo to the shape of the item Sword', { into: 'ammo', item: '"Sword"' }]],
    }),
    b('itemInfo', 4, {
      phrases: ['set {into} to what two [of] [the] item {item} merge into'],
      slots: { into: s('var'), item: s('text') },
      args: { what: 'next' },
      says: 'set {into} to what two of item {item} merge into',
      tests: [['set ammo to what two of the item Gem merge into', { into: 'ammo', item: '"Gem"' }]],
    }),
    b('itemInfo', 5, {
      phrases: ['set {into} to [the] node of [the] item {item}'],
      slots: { into: s('var'), item: s('text') },
      args: { what: 'object' },
      says: 'set {into} to the node of item {item}',
      tests: [['set ammo to the node of the item Sword', { into: 'ammo', item: '"Sword"' }]],
    }),
    b('ifItemTag', 1, {
      phrases: [`${ONLY} if [the] item {item} is tagged {tag}`, `${ONLY} if [the] item {item} has [the] tag {tag}`],
      slots: { item: s('text'), tag: s('text') },
      args: { is: 'is' },
      says: 'only continue if item {item} is tagged {tag}',
      tests: [['only continue if the item Sword is tagged weapon', { item: '"Sword"', tag: 'weapon' }]],
    }),
    b('ifItemTag', 2, {
      phrases: [`${ONLY} if [the] item {item} (is not|isn't) tagged {tag}`, `${ONLY} if [the] item {item} (doesn't have|has no) [the] tag {tag}`],
      slots: { item: s('text'), tag: s('text') },
      args: { is: 'not' },
      says: "only continue if item {item} isn't tagged {tag}",
      tests: [["only go on if the item Potion isn't tagged weapon", { item: '"Potion"', tag: 'weapon' }]],
    }),
    b('mergeTwo', 1, {
      phrases: ['set {into} to what {a} and {b} merge into', '(merge|combine) {a} (and|with) {b} (into|in) {into}'],
      slots: { into: s('var'), a: s('text'), b: s('text') },
      says: 'set {into} to what {a} and {b} merge into',
      tests: [['set ammo to what Sword and Gem merge into', { into: 'ammo', a: '"Sword"', b: '"Gem"' }]],
    }),
    b('ifMerge', 1, {
      phrases: [`${ONLY} if {a} and {b} can merge`, `${ONLY} if {a} can merge with {b}`],
      slots: { a: s('text'), b: s('text') },
      args: { can: 'can' },
      says: 'only continue if {a} and {b} can merge',
      tests: [['only continue if Sword and Gem can merge', { a: '"Sword"', b: '"Gem"' }]],
    }),
    b('ifMerge', 2, {
      phrases: [`${ONLY} if {a} and {b} (can't|cannot) merge`, `${ONLY} if {a} (can't|cannot) merge with {b}`],
      slots: { a: s('text'), b: s('text') },
      args: { can: 'cant' },
      says: "only continue if {a} and {b} can't merge",
      tests: [["only go on if Sword and Gem can't merge", { a: '"Sword"', b: '"Gem"' }]],
    }),
    b('ifMerge', 3, {
      phrases: [`${ONLY} if (we|the two pieces|both pieces) can merge`],
      args: { can: 'can' },
      says: 'only continue if the two pieces can merge',
      tests: [['only continue if the two pieces can merge']],
    }),
    b('mergePieces', 1, {
      phrases: ['merge (me|myself) into the other piece', 'merge with the other piece', 'merge [the] (pieces|two pieces)'],
      says: 'merge me into the other piece',
      tests: [['merge with the other piece']],
    }),
    b('craftList', 1, {
      phrases: ['craft [a] {recipe} from [the] [list] {list} [list]', '(make|build) [a] {recipe} (from|out of) [the] [list] {list} [list]'],
      slots: { recipe: s('text'), list: s('var') },
      says: 'craft {recipe} from list {list}',
      tests: [['craft a Sword from the inventory', { recipe: 'Sword', list: 'inventory' }]],
    }),
    b('craftList', 2, {
      phrases: ['craft [a] {recipe} from [the] [list] {list} [list] (anyway|or go on anyway|and go on anyway)'],
      slots: { recipe: s('text'), list: s('var') },
      args: { fail: 'go' },
      says: 'craft {recipe} from list {list} and go on anyway',
      tests: [['craft a Shield from the inventory anyway', { recipe: 'Shield', list: 'inventory' }]],
    }),
    b('ifCanCraft', 1, {
      phrases: [`${ONLY} if [the] [list] {list} [list] can (make|craft) [a] {recipe}`, `${ONLY} if (I|we) can craft [a] {recipe} (from|with) [the] [list] {list} [list]`],
      slots: { list: s('var'), recipe: s('text') },
      args: { can: 'can' },
      says: 'only continue if list {list} can make {recipe}',
      tests: [['only continue if the inventory can make a Sword', { list: 'inventory', recipe: 'Sword' }]],
    }),
    b('ifCanCraft', 2, {
      phrases: [`${ONLY} if [the] [list] {list} [list] (can't|cannot) (make|craft) [a] {recipe}`, `${ONLY} if (I|we) (can't|cannot) craft [a] {recipe} (from|with) [the] [list] {list} [list]`],
      slots: { list: s('var'), recipe: s('text') },
      args: { can: 'cant' },
      says: "only continue if list {list} can't make {recipe}",
      tests: [["only go on if the inventory can't make a Sword", { list: 'inventory', recipe: 'Sword' }]],
    }),
    b('earn', 1, {
      phrases: ['earn {amount} {currency}', '(add|put) {amount} {currency} (in|into|to) [the] (bank|wallet|purse)'],
      slots: { amount: s('number'), currency: s('text') },
      says: 'earn {amount} {currency}',
      tests: [['earn 5 food', { amount: 5, currency: 'food' }]],
    }),
    b('spend', 1, {
      phrases: ['(spend|pay) {amount} {currency}'],
      slots: { amount: s('number'), currency: s('text') },
      says: 'pay {amount} {currency}',
      tests: [['pay 10 food', { amount: 10, currency: 'food' }]],
    }),
    b('spend', 2, {
      phrases: ['(spend|pay) {amount} {currency} (and|or) (go on|carry on|keep going) anyway'],
      slots: { amount: s('number'), currency: s('text') },
      args: { fail: 'go' },
      says: 'pay {amount} {currency} and go on anyway',
      tests: [['spend 3 food and keep going anyway', { amount: 3, currency: 'food' }]],
    }),
    b('ifAfford', 1, {
      phrases: [`${ONLY} if (I|we) (can afford|have) {amount} {currency}`, `${ONLY} if (there is|there's) [at least] {amount} {currency}`],
      slots: { amount: s('number'), currency: s('text') },
      says: "only continue if there's {amount} {currency}",
      tests: [['only continue if I can afford 10 food', { amount: 10, currency: 'food' }]],
    }),
    b('buyItem', 1, {
      phrases: ['buy [the] [item] {item} (into|for|in) [the] [list] {list} [list]'],
      slots: { item: s('text'), list: s('var') },
      says: 'buy item {item} into {list}',
      tests: [['buy a Sword into the inventory', { item: '"Sword"', list: 'inventory' }]],
    }),
    b('buyItem', 2, {
      phrases: ['buy [the] [item] {item}'],
      slots: { item: s('text') },
      says: 'buy item {item}',
      tests: [['buy a Shield', { item: '"Shield"' }]],
    }),
    b('sellItem', 1, {
      phrases: ['sell [the] [item] {item} (from|out of) [the] [list] {list} [list]'],
      slots: { item: s('text'), list: s('var') },
      says: 'sell item {item} from {list}',
      tests: [['sell the Sword from the inventory', { item: '"Sword"', list: 'inventory' }]],
    }),
    b('sellItem', 2, {
      phrases: ['sell [the] [item] {item}'],
      slots: { item: s('text') },
      says: 'sell item {item}',
      tests: [['sell the Shield', { item: '"Shield"' }]],
    }),

    // ============================================================
    // 💻 CODE: Say it never writes code -- only runs what's said as code
    // ============================================================
    b('code', 1, {
      phrases: ['run [some] code {code}', 'run [the] (javascript|custom code) {code}'],
      slots: { code: s('text') },
      says: 'run code {code}',
      tests: [['run code self.x = 0', { code: 'self.x = 0' }]],
    }),
  ],
};
