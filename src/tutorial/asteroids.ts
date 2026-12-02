// tutorial/asteroids.ts
// ------------------------------------------------------------
// 🎓 TUTORIAL 1: ASTEROIDS. From an empty project to a ship that flies, wraps round the screen, shoots, breaks rocks
// into pebbles and can crash -- in six lessons, all blocks, no code. Every step is checked against the project (or,
// in a ▶ Play step, the game being played), and every step can be done for the maker.
// ------------------------------------------------------------
import { blankProject } from '../sample';
import type { Step, Tutorial } from './types';
import { addBlock, addEvent, newObject, place, playCheck, pressPlay, setArg, setEmoji, setEventParam, stopPlay } from './steps';
import { ensureBlock, ensureCopy, ensureObject, ensureEvent } from './ops';
import { changed } from '../editor/state';

/** (a step to make an object small: its Width and Height) */
function size(id: string, name: string, most: number, value: number, say: string): Step {
  return {
    id, where: 'inspector', obj: name, say,
    target: '[data-tut="obj-w"] || [data-tut="obj-h"]',
    hints: ['**Width** and **Height** are at the bottom of **🧩 Name & look**.', `Type ${value} in each, then tap away.`],
    check: (c) => { const o = c.obj(name); return !!o && o.sprite.w <= most && o.sprite.h <= most; },
    doIt: () => { ensureObject(name, undefined, value); return `I made ${name} ${value}×${value}.`; },
  };
}

export const ASTEROIDS: Tutorial = {
  id: 'asteroids',
  version: 1,
  title: 'Asteroids',
  icon: '🚀',
  blurb: 'A ship that flies, wraps round the screen, shoots, and breaks rocks into pebbles.',
  minutes: 12,
  level: 'Start',
  start: () => {
    const p = blankProject('Asteroids');
    p.settings.background = '#0d1026';
    p.rooms = [{ id: 'space', name: 'Space', scene: [] }];
    return p;
  },
  lessons: [
    {
      id: 'ship', title: 'Your ship',
      learned: ['An **node** is a kind of thing in your game.', 'Its **look** can be an emoji, a picture or a 3D model.', '**➕ Place** puts copies of it in the room.', '**▶ Play** tries the game; **■** comes back.'],
      steps: [
        {
          id: 'a1-welcome',
          say: '👋 Welcome! You’re going to build **Asteroids**: a ship that flies, shoots, and breaks rocks into pebbles. All with blocks, no code.',
          tip: 'Each step lights up what to tap. Stuck? **💡 Hint** or **🪄 Do it for me** — they never cost anything. **⇅** moves this card, **▾** folds it, **◀** goes back.',
        },
        newObject('a1-new', 'Ship', '🚀', 'First, the ship. Tap **＋** by Assets to make a new node, then name it **Ship**.'),
        setEmoji('a1-emoji', 'Ship', '🚀'),
        {
          id: 'a1-facing', where: 'inspector', obj: 'Ship',
          say: '🚀 points up and to the right. Tell PocketForge: tap **↗** in **Art faces**.',
          tip: 'Then, when the ship turns, its nose leads the way.',
          target: '[data-tut="obj-facing"]',
          hints: ['**Art faces** is under the Emoji box: a compass of 8 arrows.', 'Tap the **↗** arrow (up-right, 45°).'],
          check: (c) => c.obj('Ship')?.sprite.facing === 45,
          doIt: (c) => { const o = c.obj('Ship') ?? ensureObject('Ship', '🚀'); o.sprite.facing = 45; changed('all'); return 'I set the Ship’s **Art faces** to ↗ Up-right.'; },
        },
        place('a1-place', 'Ship', 1, [[400, 200]], 'Put the ship in space: tap **➕ Place Ship**, then tap the middle of the room.'),
        pressPlay('a1-play', 'Tap **▶ Play** to try your game!', 'Nothing moves yet — that’s the next lesson.'),
        stopPlay('a1-stop', 'That’s your game running. Tap **■** (top right) to come back to the editor.'),
      ],
    },
    {
      id: 'fly', title: 'Fly',
      learned: ['**Events** say *when*: 🔁 Every frame runs 60 times a second.', '**Blocks** say *what*: they run in order, top to bottom.', 'A **joystick** shows by itself when a block uses it (arrow keys work too).', 'Curious? The **</> Code** tab shows the JavaScript your blocks make.'],
      steps: [
        addEvent('a2-step', 'Ship', 'step', 'Events say **when** things happen. With the Ship selected, tap **＋ Add event** and choose **🔁 Every frame**.'),
        addBlock('a2-joy', 'Ship', 'step', 'joystick', { find: 'joystick', tip: 'On a phone, a joystick shows on the left of the screen; on a computer, the arrow keys work too.' }),
        addBlock('a2-face', 'Ship', 'step', 'angleFromDir', { find: 'face moving', say: 'Now make it point where it’s going: add **Face moving direction (angle = direction)** to the same event.' }),
        addBlock('a2-wrap', 'Ship', 'step', 'wrapEdges', { find: 'wrap', say: 'Last, add **Wrap around screen edges**: fly off one side, come back on the other.' }),
        pressPlay('a2-play', 'Tap **▶ Play** and fly!'),
        playCheck('a2-fly', 'Drag on the **left of the screen** (or use the arrow keys) to fly. Try flying off an edge!',
          (c) => {
            const s = c.game?.all('Ship')[0];
            if (!s) return false;
            if (c.seen.x0 === undefined) { c.seen.x0 = s.x; c.seen.y0 = s.y; }
            return Math.hypot(s.x - Number(c.seen.x0), s.y - Number(c.seen.y0)) > 80;
          },
          (c) => { const s = c.game?.all('Ship')[0]; if (s) s.x += 120; return 'I flew the ship a little way for you — now try it yourself.'; },
          ['Hold your thumb on the **left part of the game** and slide it the way to go.', 'On a computer: the **arrow keys** or **WASD**.']),
        stopPlay('a2-stop'),
      ],
    },
    {
      id: 'rocks', title: 'Rocks',
      learned: ['**✨ When created** runs once, as each copy appears.', '**random(0, 360)** gives a new number every time: each rock goes its own way.', 'Every copy of a node follows the same events.'],
      steps: [
        newObject('a3-new', 'Rock', '🪨', 'Now the rocks. Make a new node (**＋** by Assets) and name it **Rock**.'),
        setEmoji('a3-emoji', 'Rock', '🪨'),
        addEvent('a3-created', 'Rock', 'create', 'Add **✨ When created** to Rock: its blocks run once, as each rock appears.'),
        addBlock('a3-dir', 'Rock', 'create', 'setDirSpeed', { find: 'direction', say: 'Add **Set direction …° speed …** to it.' }),
        setArg('a3-random', 'Rock', 'create', 'setDirSpeed', 'dir', (v) => /random\(/.test(v), 'random(0, 360)', {
          say: 'Make each rock drift its own way: open the block and set **Direction** to **random(0, 360)**.',
          tip: 'Or tap the 🎲 beside the box: Min 0, Max 360.',
          hints: ['Tap the block to open it.', 'In **Direction**, type random(0, 360) — or tap 🎲, set Min 0 and Max 360, then Use it.'],
        }),
        setArg('a3-speed', 'Rock', 'create', 'setDirSpeed', 'speed', (v) => Number(v) > 0 && Number(v) <= 2, 1.5, {
          say: 'Rocks are slow and heavy: set its **Speed** to **1.5**.',
        }),
        addEvent('a3-step', 'Rock', 'step', 'Rocks wrap round too: add **🔁 Every frame** to Rock…'),
        addBlock('a3-wrap', 'Rock', 'step', 'wrapEdges', { find: 'wrap', say: '…and give it **Wrap around screen edges**.' }),
        place('a3-place', 'Rock', 3, [[130, 90], [660, 100], [170, 320]], 'Put **3 rocks** in the room, away from the ship: **➕ Place Rock**, then tap three spots.'),
        pressPlay('a3-play', '▶ **Play**: watch them drift.'),
        stopPlay('a3-stop'),
      ],
    },
    {
      id: 'shoot', title: 'Shoot',
      learned: ['**⏱️ Every … seconds** repeats on its own, like a clock.', '**🔫 Shoot … where I face** makes a bullet and sends it off.', '**🚪 When it leaves the screen** + **Destroy this** tidies up what flew away.'],
      steps: [
        newObject('a4-new', 'Bullet', '🟡', 'Make a new node named **Bullet**.'),
        setEmoji('a4-emoji', 'Bullet', '🟡'),
        size('a4-size', 'Bullet', 20, 14, 'Make it small: set its **Width** and **Height** to **14**.'),
        addEvent('a4-off', 'Bullet', 'offscreen', 'Bullets that fly off the screen should vanish: add **🚪 When it leaves the screen**…'),
        addBlock('a4-destroy', 'Bullet', 'offscreen', 'destroySelf', { find: 'destroy this', say: '…and in it, **Destroy this**.' }),
        addEvent('a4-timer', 'Ship', 'timer', 'Now the Ship shoots by itself. Select **Ship** and add **⏱️ Every … seconds**.'),
        setEventParam('a4-secs', 'Ship', 'timer', (v) => Number(v) > 0 && Number(v) <= 0.6, '0.4', 'Set its seconds to **0.4** (the box beside the event’s name): two and a half shots a second.'),
        addBlock('a4-shoot', 'Ship', 'timer', 'shootForward', { find: 'shoot', say: 'Add **🔫 Shoot … where I face** to that event.' }),
        setArg('a4-what', 'Ship', 'timer', 'shootForward', 'object', (v) => v === 'Bullet', 'Bullet', {
          say: 'Open the 🔫 block and set **Node to shoot** to **Bullet**.',
          hints: ['Tap the 🔫 block to open it.', 'The first box: choose **Bullet**.'],
        }),
        pressPlay('a4-play', '▶ **Play**: fly around and fire!'),
        playCheck('a4-fire', 'Your ship fires where it faces. Turn it toward a rock!', (c) => (c.game?.all('Bullet').length ?? 0) > 0,
          () => 'It fires by itself every 0.4 seconds — wait a moment.', ['It shoots by itself: just wait half a second.']),
        stopPlay('a4-stop'),
      ],
    },
    {
      id: 'hit', title: 'Hits and score',
      learned: ['**💥 When touching …** runs when two things meet.', '**Destroy the thing touched** and **Destroy this** remove the bullet and the rock.', '**Add … to score**: the score shows at the top by itself.'],
      steps: [
        addEvent('a5-touch', 'Rock', 'collision', 'Select **Rock** and add **💥 When touching …**.'),
        setEventParam('a5-what', 'Rock', 'collision', (v) => v === 'Bullet', 'Bullet', 'Set what it touches to **Bullet** (the box beside the event’s name).', ['The box is on the event’s line: choose **Bullet**.']),
        addBlock('a5-other', 'Rock', 'collision', 'destroyOther', { param: 'Bullet', find: 'touched', say: 'In it, add **Destroy the thing touched** (the bullet).' }),
        addBlock('a5-score', 'Rock', 'collision', 'addScore', { param: 'Bullet', find: 'score', say: 'Add **Add … to score**.' }),
        setArg('a5-ten', 'Rock', 'collision', 'addScore', 'amount', (v) => Number(v) >= 10, 10, { param: 'Bullet', say: 'A rock is worth more than 1: set the **Amount** to **10**.' }),
        { ...addBlock('a5-burst', 'Rock', 'collision', 'burst', { param: 'Bullet', find: 'burst', say: 'For a bang, add **Burst of …** (sparks).' }), optional: true },
        addBlock('a5-self', 'Rock', 'collision', 'destroySelf', { param: 'Bullet', find: 'destroy this', say: 'Last, **Destroy this** — the rock itself.' }),
        pressPlay('a5-play', '▶ **Play** and shoot a rock!'),
        playCheck('a5-hit', 'Hit a rock: watch the score at the top.', (c) => (c.game?.score ?? 0) > 0,
          (c) => { const g = c.game; if (g) { const r = g.all('Rock')[0]; r?.destroy(); g.score += 10; } return 'I broke a rock for you (and scored 10).'; },
          ['Turn the ship so its nose points at a rock; bullets fly the way it faces.']),
        stopPlay('a5-stop'),
      ],
    },
    {
      id: 'danger', title: 'Danger and pebbles',
      learned: ['**⧉ Copy** makes a new node from one you have, events and all.', '**Create … at x y** makes a new copy while the game runs (self.x, self.y: right here).', '**Game over** ends the game; ↻ starts it again.'],
      steps: [
        addEvent('a6-crash', 'Ship', 'collision', 'Rocks are dangerous! Select **Ship** and add **💥 When touching …**.'),
        setEventParam('a6-rock', 'Ship', 'collision', (v) => v === 'Rock', 'Rock', 'Set what it touches to **Rock**.'),
        addBlock('a6-over', 'Ship', 'collision', 'gameOver', { param: 'Rock', find: 'game over', say: 'In it, add **Game over …**.' }),
        {
          id: 'a6-copy', where: 'assets', obj: 'Rock',
          say: 'Big rocks break into pebbles. Select **Rock** and tap **⧉ Copy** (under the Assets list).',
          tip: 'A copy keeps the rock’s look and events — pebbles drift and break just the same.',
          target: '[data-tut="copy-object"]',
          hints: ['Tap **Rock** in the Assets list first, then **⧉ Copy** under the list.'],
          check: (c) => !!c.obj('RockCopy') || !!c.obj('Pebble'),
          doIt: () => { ensureCopy('Rock', 'RockCopy'); return 'I copied Rock (it’s called RockCopy for now).'; },
        },
        {
          id: 'a6-name', where: 'inspector', obj: 'RockCopy',
          say: 'Name the copy **Pebble**.',
          target: '[data-tut="obj-name"]',
          when: (c) => !c.obj('Pebble'),
          hints: ['Its **Name** box is at the top of 🧩 Name & look.'],
          check: (c) => !!c.obj('Pebble'),
          doIt: () => { ensureCopy('Rock', 'Pebble'); return 'I named the copy **Pebble**.'; },
        },
        size('a6-small', 'Pebble', 28, 24, 'Pebbles are small: set its **Width** and **Height** to **24**.'),
        addBlock('a6-spawn', 'Rock', 'collision', 'spawn', { param: 'Bullet', find: 'create', say: 'Back to **Rock**: in its 💥 When touching Bullet event, add **Create … at x … y …**.' }),
        setArg('a6-pebble', 'Rock', 'collision', 'spawn', 'object', (v) => v === 'Pebble', 'Pebble', {
          param: 'Bullet', say: 'Open it and set **Node** to **Pebble**. (x self.x, y self.y: right where the rock was.)',
        }),
        {
          id: 'a6-two', where: 'inspector', obj: 'Rock', optional: true,
          say: 'Two pebbles are better than one: tap **⧉** in the open Create block to make a second.',
          target: '.event[data-ev="collision"][data-evparam="Bullet"] .block[data-block="spawn"].open [aria-label="Duplicate"] || .event[data-ev="collision"][data-evparam="Bullet"] .block[data-block="spawn"] .block-head',
          hints: ['Open the Create block; **⧉** is in the row of small buttons at its bottom.'],
          check: (c) => (c.ev('Rock', 'collision', 'Bullet')?.actions.filter((a) => a.block === 'spawn' && a.args.object === 'Pebble').length ?? 0) >= 2,
          doIt: () => {
            const ev = ensureEvent('Rock', 'collision', 'Bullet');
            const a = ensureBlock('Rock', 'collision', 'spawn', { object: 'Pebble' }, 'Bullet');
            // (a second only if there's one: pressed again, it doesn't make a third)
            if (ev.actions.filter((x) => x.block === 'spawn' && x.args.object === 'Pebble').length < 2) {
              ev.actions.splice(ev.actions.indexOf(a) + 1, 0, structuredClone(a));
              changed('inspector');
            }
            return 'I added a second **Create Pebble** block.';
          },
        },
        pressPlay('a6-play', '▶ **Play**: break rocks into pebbles — and don’t crash!'),
        playCheck('a6-pebbles', 'Break a rock and watch the pebbles fly.', (c) => (c.game?.all('Pebble').length ?? 0) > 0,
          (c) => { const g = c.game; const r = g?.all('Rock')[0]; if (g && r) { g.spawn('Pebble', r.x, r.y); g.spawn('Pebble', r.x, r.y); r.destroy(); } return 'I broke a rock for you.'; },
          ['Point at a rock and let the bullets hit it.']),
        stopPlay('a6-stop'),
      ],
    },
  ],
  recap: [
    'You made a whole game: **nodes**, **events**, **blocks**, **▶ Play**.',
    'Movement: joystick, facing, wrapping; spawning, shooting, collisions, score and game over.',
    'Try next: make Pebbles dangerous too (Ship: 💥 When touching Pebble → Game over), or a ⏱️ timer that makes new rocks with **Create … at a random spot**.',
  ],
};
