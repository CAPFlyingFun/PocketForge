// tutorial/snake.ts
// ------------------------------------------------------------
// 🎓 TUTORIAL 4: SNAKE -- the bridge from Start to Builder. A head that steps across the room on a timer, turns on
// a swipe (or an arrow key), leaves a tail behind it that is as long as a game variable says, eats apples to grow,
// and ends on biting itself or leaving the room; a best score kept on the device.
// New here: variables (set by blocks, read in boxes), 👉 swipes, alarms, a block's order in its event, game settings.
// ------------------------------------------------------------
import { blankProject } from '../sample';
import type { Step, Tutorial } from './types';
import { addBlock, addEvent, blockWith, newObject, place, playCheck, pressPlay, setEmoji, setEventParam, stopPlay } from './steps';
import { ensureBlock, ensureEvent, ensureObject } from './ops';
import { changed, state } from '../editor/state';

/** (a step to make an object small: its Width and Height) */
function size(id: string, name: string, value: number, say: string): Step {
  return {
    id, where: 'inspector', obj: name, say,
    target: '[data-tut="obj-w"] || [data-tut="obj-h"]',
    hints: ['**Width** and **Height** are at the bottom of **🧩 Name & look**.', `Type ${value} in each, then tap away.`],
    check: (c) => { const o = c.obj(name); return !!o && o.sprite.w === value && o.sprite.h === value; },
    doIt: () => { ensureObject(name, undefined, value); return `I made ${name} ${value}×${value}.`; },
  };
}

/** The three other ways to turn, done the same way as up (a practice step: the list of what's needed, no pointing). */
const TURNS: { way: string; test: string; dx: number; dy: number }[] = [
  { way: 'down', test: 'dy', dx: 0, dy: 20 },
  { way: 'left', test: 'dx', dx: -20, dy: 0 },
  { way: 'right', test: 'dx', dx: 20, dy: 0 },
];
const turnDone = (c: Parameters<NonNullable<Step['check']>>[0], t: typeof TURNS[number]) => {
  const ev = c.ev('Head', 'swipe', t.way);
  if (!ev) return false;
  const has = (block: string, args: Record<string, string | number>) => ev.actions.some((a) => a.block === block && Object.entries(args).every(([k, v]) => String(a.args[k]).replace(/\s+/g, '') === String(v)));
  return has('ifCompare', { what: t.test, op: '==', value: 0 }) && has('setVar', { name: 'dx', value: t.dx }) && has('setVar', { name: 'dy', value: t.dy });
};

export const SNAKE: Tutorial = {
  id: 'snake',
  version: 1,
  title: 'Snake',
  icon: '🐍',
  blurb: 'A snake that turns on a swipe, grows as it eats, and ends when it bites itself.',
  minutes: 14,
  level: 'Builder',
  start: () => {
    const p = blankProject('Snake');
    p.settings.background = '#14301c';
    p.rooms = [{ id: 'garden', name: 'Garden', scene: [] }];
    return p;
  },
  lessons: [
    {
      id: 'head', title: 'The head',
      learned: ['A **variable** is a named number an object keeps: **dx** and **dy** say which way the head goes.', '**Set … to …** gives a variable its value; a box can use it by its name.'],
      steps: [
        {
          id: 's1-welcome',
          say: '🐍 Let’s build **Snake**: a head that moves in steps, turns when you swipe, and grows a tail as it eats.',
          tip: 'New in this one: **variables**, **swipes**, and putting blocks **in order**. 💡 Hint and 🪄 Do it for me are on every step.',
        },
        newObject('s1-new', 'Head', '🟢', 'Make a new object (**＋** by Assets) and name it **Head**.'),
        setEmoji('s1-emoji', 'Head', '🟢'),
        size('s1-size', 'Head', 18, 'Snake moves on a grid of 20: make the Head **18** wide and **18** high (a little gap between squares).'),
        place('s1-place', 'Head', 1, [[400, 200]], 'Put the Head in the middle of the room: **➕ Place Head**, then tap the middle.'),
        addEvent('s1-created', 'Head', 'create', 'Add **✨ When created** to the Head.'),
        blockWith('s1-dx', 'Head', 'create', 'setVar', { name: 'dx', value: 20 }, {
          say: 'Add **Set … to …**, open it, and make it **Set dx to 20** — how far it goes right each step.', match: ['name'], find: 'set',
        }),
        blockWith('s1-dy', 'Head', 'create', 'setVar', { name: 'dy', value: 0 }, {
          say: 'Add another **Set … to …**: **Set dy to 0** — how far it goes down each step (not at all, yet).', match: ['name'], find: 'set',
        }),
      ],
    },
    {
      id: 'step', title: 'Stepping',
      learned: ['**⏱️ Every … seconds** makes the steps: one every 0.15 s.', '**Move by x dx y dy**: a box can hold a variable’s name, and uses its value.'],
      steps: [
        addEvent('s2-timer', 'Head', 'timer', 'Add **⏱️ Every … seconds** to the Head.'),
        setEventParam('s2-secs', 'Head', 'timer', (v) => Number(v) === 0.15, '0.15', 'Set its seconds to **0.15**: a step every 0.15 seconds.'),
        blockWith('s2-move', 'Head', 'timer', 'moveBy', { dx: 'dx', dy: 'dy' }, {
          say: 'In it, add **Move by x … y …** and set **X** to **dx** and **Y** to **dy** (the variables’ names).', find: 'move by',
          tip: 'A box that holds a name uses that variable’s value, so changing dx and dy changes where it goes.',
        }),
        pressPlay('s2-play', '▶ **Play**: it steps to the right… and off the room.'),
        stopPlay('s2-stop'),
      ],
    },
    {
      id: 'steer', title: 'Steering',
      learned: ['**👉 When swiped …** rings on a swipe — or an arrow key on a keyboard.', '**Only continue if …** stops the blocks under it when it isn’t true: no turning straight back into yourself.'],
      steps: [
        addEvent('s3-up', 'Head', 'swipe', 'Add **👉 When swiped …** to the Head (it starts on **up**).', 'up'),
        blockWith('s3-if', 'Head', 'swipe', 'ifCompare', { what: 'dy', op: '==', value: 0 }, {
          param: 'up', find: 'only continue if',
          say: 'A snake can’t turn straight back. Add **Only continue if …** and make it **dy = 0** (only turn up when not already going up or down).',
          hints: ['Search **continue** in the block list: it’s **Only continue if … … …**.', 'Open it: **This** dy, **Is** =, **Value** 0.'],
        }),
        blockWith('s3-dx', 'Head', 'swipe', 'setVar', { name: 'dx', value: 0 }, { param: 'up', match: ['name'], find: 'set', say: 'Then **Set dx to 0**…' }),
        blockWith('s3-dy', 'Head', 'swipe', 'setVar', { name: 'dy', value: -20 }, { param: 'up', match: ['name'], find: 'set', say: '…and **Set dy to -20** (up is minus: the room counts down from the top).' }),
        {
          id: 's3-others', where: 'inspector', obj: 'Head',
          say: 'Your turn: do the same for **down**, **left** and **right** — a 👉 When swiped event each, with its own three blocks.',
          tip: 'Down: dy = 0 → dx 0, dy 20. Left: dx = 0 → dx -20, dy 0. Right: dx = 0 → dx 20, dy 0. (An event’s way is the box on its line.)',
          target: '[data-tut="add-event"]',
          hints: ['Add **👉 When swiped …**, set its way (the box on its line), then the three blocks as for up.', 'For left and right, check **dx = 0** instead of dy.'],
          check: (c) => TURNS.every((t) => turnDone(c, t)),
          doIt: () => {
            for (const t of TURNS) {
              ensureEvent('Head', 'swipe', t.way);
              ensureBlock('Head', 'swipe', 'ifCompare', { what: t.test, op: '==', value: 0 }, t.way);
              ensureBlock('Head', 'swipe', 'setVar', { name: 'dx', value: t.dx }, t.way, ['name']);
              ensureBlock('Head', 'swipe', 'setVar', { name: 'dy', value: t.dy }, t.way, ['name']);
            }
            return 'I added **👉 When swiped** down, left and right, each with its check and its two Set blocks.';
          },
        },
        pressPlay('s3-play', '▶ **Play** and steer: swipe on the screen, or use the arrow keys.'),
        playCheck('s3-turn', 'Swipe (or press an arrow key) to turn the head.', (c) => {
          const h = c.game?.all('Head')[0];
          return !!h && (Number(h.vars.dy) !== 0 || Number(h.vars.dx) < 0);
        }, (c) => { const h = c.game?.all('Head')[0]; if (h) { h.vars.dx = 0; h.vars.dy = 20; } return 'I turned it down for you.'; },
        ['Swipe quickly up or down on the game, or press **↑** / **↓**.']),
        stopPlay('s3-stop'),
      ],
    },
    {
      id: 'grow', title: 'Apples and a tail',
      learned: ['A **game variable** (here **tail**) belongs to the whole game: any object reads it.', '**Order matters**: the tail piece is made where the head was, so it comes before Move by.', '**⏰ Alarms** ring later: each tail piece lives tail × 0.15 seconds.'],
      steps: [
        newObject('s4-apple', 'Apple', '🍎', 'Make an object named **Apple**.'),
        setEmoji('s4-apple-e', 'Apple', '🍎'),
        size('s4-apple-s', 'Apple', 18, 'Make it **18** × **18** too.'),
        place('s4-apple-p', 'Apple', 1, [[620, 120]], 'Place one Apple in the room.'),
        newObject('s4-tail', 'Tail', '🟩', 'Make an object named **Tail** — one square of the snake’s body.'),
        setEmoji('s4-tail-e', 'Tail', '🟩'),
        size('s4-tail-s', 'Tail', 18, 'And **18** × **18**.'),
        blockWith('s4-len', 'Head', 'create', 'setGlobal', { name: 'tail', value: 3 }, {
          match: ['name'], find: 'game variable',
          say: 'Back to the **Head**’s ✨ When created: add **Set game variable … to …** — **tail** to **3** (how long the snake is).',
        }),
        blockWith('s4-drop', 'Head', 'timer', 'spawn', { object: 'Tail', x: 'self.x', y: 'self.y' }, {
          match: ['object'], before: 'moveBy', find: 'create',
          say: 'In the Head’s ⏱️ event, add **Create Tail at x self.x y self.y** — and move it **above Move by** (open it, tap ↑).',
          tip: 'Each step leaves a tail square where the head was, then moves.',
          hints: ['Add **Create … at x … y …**, open it, choose **Tail**.', 'Still open: the **↑** at its bottom moves it above Move by.'],
        }),
        addEvent('s4-tail-c', 'Tail', 'create', 'Select **Tail** and add **✨ When created**.'),
        blockWith('s4-alarm', 'Tail', 'create', 'setAlarm', { n: '0', seconds: 'tail * 0.15' }, {
          match: ['n'], find: 'alarm',
          say: 'In it, **Set alarm 0** to **tail * 0.15** seconds: each square lasts as many steps as the snake is long.',
        }),
        addEvent('s4-ring', 'Tail', 'alarm', 'Add **⏰ When alarm … rings** (alarm 0) to Tail…'),
        addBlock('s4-gone', 'Tail', 'alarm', 'destroySelf', { find: 'destroy this', say: '…with **Destroy this** in it.' }),
        addEvent('s4-eat', 'Head', 'collision', 'Now eating: select **Head** and add **💥 When touching …**.'),
        setEventParam('s4-eat-a', 'Head', 'collision', (v) => v === 'Apple', 'Apple', 'Set what it touches to **Apple**.'),
        addBlock('s4-e1', 'Head', 'collision', 'destroyOther', { param: 'Apple', find: 'touched', say: 'Add **Destroy the thing touched** (the apple)…' }),
        addBlock('s4-e2', 'Head', 'collision', 'addScore', { param: 'Apple', find: 'score', say: '…**Add … to score**…' }),
        blockWith('s4-e3', 'Head', 'collision', 'addGlobal', { name: 'tail', amount: 1 }, { param: 'Apple', match: ['name'], find: 'game variable', say: '…**Add 1 to game variable tail** (it grows)…' }),
        blockWith('s4-e4', 'Head', 'collision', 'spawnRandom', { object: 'Apple' }, { param: 'Apple', find: 'random spot', say: '…and **Create Apple at a random spot** (a new one).' }),
        pressPlay('s4-play', '▶ **Play**: eat apples and watch the snake grow.'),
        playCheck('s4-ate', 'Eat an apple!', (c) => (c.game?.score ?? 0) > 0,
          (c) => { const g = c.game; const h = g?.all('Head')[0]; const a = g?.all('Apple')[0]; if (g && h && a) { a.x = h.x + Number(h.vars.dx); a.y = h.y + Number(h.vars.dy); } return 'I put an apple right in front of the head.'; },
          ['Steer the head onto the 🍎.']),
        stopPlay('s4-stop'),
      ],
    },
    {
      id: 'over', title: 'Game over and a best score',
      learned: ['**💥 When touching Tail** and **🚪 When it leaves the screen** end the game.', 'The **Game** tab holds the game’s own settings: 🏆 a best score kept on the device.'],
      steps: [
        {
          id: 's5-bite', where: 'inspector', obj: 'Head',
          say: 'Biting yourself ends it: add another **💥 When touching …** to the Head, set to **Tail**, with **Game over** in it.',
          target: (c) => (c.ev('Head', 'collision', 'Tail') ? '.event[data-ev="collision"][data-evparam="Tail"] [data-tut="add-block"]' : document.querySelector('[data-tut^="event-type:"]') ? '[data-tut="event-type:collision"]' : '.event[data-ev="collision"][data-evparam="Apple"] ~ .event[data-ev="collision"] .ev-param || [data-tut="add-event"]'),
          hints: ['**＋ Add event** → 💥 When touching …, then choose **Tail** in the box on its line.', 'Add **Game over …** in it.'],
          check: (c) => !!c.block('Head', 'collision', 'gameOver', 'Tail'),
          doIt: () => { ensureBlock('Head', 'collision', 'gameOver', {}, 'Tail'); return 'I added **💥 When touching Tail → Game over** to the Head.'; },
        },
        addEvent('s5-wall', 'Head', 'offscreen', 'And the walls: add **🚪 When it leaves the screen** to the Head…'),
        addBlock('s5-wall-o', 'Head', 'offscreen', 'gameOver', { find: 'game over', say: '…with **Game over …** in it.' }),
        {
          id: 's5-best', where: 'game',
          say: 'Last: open the **⚙️ Game** tab and tick **🏆 Keep a best score**.',
          tip: 'It’s kept on this device, and shows beside the score.',
          target: '[data-tut="set-best"]',
          hints: ['Held upright: the ⚙️ Game tab at the bottom. Sideways: Game at the top of the right panel.'],
          check: (c) => !!c.p.settings.bestScore,
          doIt: () => { state.project.settings.bestScore = true; changed('all'); return 'I ticked 🏆 Keep a best score.'; },
        },
        pressPlay('s5-play', '▶ **Play** a real game — how long can you get?'),
        playCheck('s5-end', 'Play until the game ends (bite yourself or hit a wall).', (c) => !!c.game && (c.game as unknown as { overText: string | null }).overText !== null,
          (c) => { c.game?.gameOver('Game Over'); return 'I ended the game for you.'; },
          ['Steer into a wall to see it end — then tap to play again.']),
        stopPlay('s5-stop'),
      ],
    },
  ],
  recap: [
    'Variables (dx, dy) and a game variable (tail), set by blocks and used in boxes.',
    'Swipes and arrow keys, “Only continue if”, block order, alarms, collisions and a best score.',
    'Try next: speed up as it grows (a smaller ⏱️ seconds), wrap round the walls instead of ending, or a 🍌 worth 5.',
  ],
};
