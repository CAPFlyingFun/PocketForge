// tutorial/flappyBug.ts
// ------------------------------------------------------------
// 🎓 TUTORIAL 3: FLAPPY BUG. A ladybird that falls and flaps up on a tap; pipes that slide in from the right with a
// gap at a random height, a ⭐ in each gap to collect, and game over on a pipe or the edge; a best score kept.
// New here: a box shape and colour, tap events, a variable worked out once and used three times, ⧉ Copy again.
// ------------------------------------------------------------
import { blankProject } from '../sample';
import type { Step, Tutorial } from './types';
import { addBlock, addEvent, blockWith, gameSetting, newObject, place, playCheck, pressPlay, setEmoji, setEventParam, sizeStep, stopPlay } from './steps';
import { ensureCopy, ensureObject } from './ops';
import { changed, state } from '../editor/state';

/** ⬛ Its look: a box (in a colour). */
function lookBox(id: string, name: string, colour: string, say: string): Step {
  return {
    id, where: 'inspector', obj: name, say,
    target: (c) => (c.obj(name)?.sprite.shape !== 'rect' ? '[data-tut="obj-look"]' : '[data-tut="obj-color"]'),
    hints: ['**Look** is under the Name: choose **⬛ Box**.', 'Then **Color**: pick a green.'],
    check: (c) => { const o = c.obj(name); return !!o && o.sprite.shape === 'rect' && o.sprite.color.toLowerCase() !== '#4da3ff'; },
    doIt: () => { const o = ensureObject(name); o.sprite.shape = 'rect'; o.sprite.color = colour; changed('all'); return `I made ${name} a ${colour} box.`; },
  };
}

export const FLAPPY_BUG: Tutorial = {
  id: 'flappy-bug',
  version: 1,
  title: 'Flappy Bug',
  icon: '🐞',
  blurb: 'Tap to flap through gaps in the pipes; collect the stars; a best score kept.',
  minutes: 11,
  level: 'Start',
  start: () => {
    const p = blankProject('Flappy Bug');
    p.settings.background = '#8fd3ff';
    p.rooms = [{ id: 'sky', name: 'Sky', scene: [] }];
    return p;
  },
  lessons: [
    {
      id: 'flap', title: 'Flap',
      learned: ['**Gravity** pulls it down; **👆 When screen is tapped** + **Set speed ↓ -6** throws it up.', 'A minus speed goes up: the room counts down from the top.'],
      steps: [
        {
          id: 'f1-welcome',
          say: '🐞 Let’s make **Flappy Bug**: tap to flap, fly through the gaps, grab the stars.',
          tip: 'New here: tap events, box shapes, and working out a number once to use it three times.',
        },
        newObject('f1-new', 'Bug', '🐞', 'Make a new object (**＋** by Assets) and name it **Bug**.'),
        setEmoji('f1-emoji', 'Bug', '🐞'),
        place('f1-place', 'Bug', 1, [[160, 180]], 'Place the Bug on the **left**, half-way up.'),
        addEvent('f1-created', 'Bug', 'create', 'Add **✨ When created** to the Bug…'),
        blockWith('f1-grav', 'Bug', 'create', 'gravity', { g: 0.35 }, { find: 'gravity', say: '…with **Set gravity** at **0.35**.' }),
        addEvent('f1-tap', 'Bug', 'tapScreen', 'Add **👆 When screen is tapped**…'),
        blockWith('f1-up', 'Bug', 'tapScreen', 'setSpeed', { h: 0, v: -6 }, { find: 'set speed', say: '…with **Set speed**: **→ 0**, **↓ -6** (a flap upward).' }),
        pressPlay('f1-play', '▶ **Play** and tap to stay up!'),
        playCheck('f1-flap', 'Tap the game to flap.', (c) => {
          const b = c.game?.all('Bug')[0];
          return !!b && b.vspeed < -2;
        }, (c) => { const b = c.game?.all('Bug')[0]; if (b) b.vspeed = -6; return 'I flapped once for you.'; }, ['Tap anywhere on the game (a click works too).']),
        stopPlay('f1-stop'),
      ],
    },
    {
      id: 'pipes', title: 'Pipes',
      learned: ['A **⬛ Box** look in any colour and size: no picture needed.', '**Set speed → -3** slides it left; **Destroy this** when it leaves the screen.'],
      steps: [
        newObject('f2-pipe', 'Pipe', '🟩', 'Make an object named **Pipe**.'),
        lookBox('f2-look', 'Pipe', '#3cb043', 'Make its **Look** a **⬛ Box**, and its **Color** green.'),
        sizeStep('f2-size', 'Pipe', 60, 300, 'A tall pipe: **Width 60**, **Height 300**.'),
        addEvent('f2-created', 'Pipe', 'create', 'Add **✨ When created** to Pipe…'),
        blockWith('f2-slide', 'Pipe', 'create', 'setSpeed', { h: -3, v: 0 }, { find: 'set speed', say: '…with **Set speed → -3, ↓ 0** (it slides left).' }),
        addEvent('f2-off', 'Pipe', 'offscreen', 'Add **🚪 When it leaves the screen** to Pipe…'),
        addBlock('f2-gone', 'Pipe', 'offscreen', 'destroySelf', { find: 'destroy this', say: '…with **Destroy this**.' }),
      ],
    },
    {
      id: 'gaps', title: 'Gaps',
      learned: ['**Set gap to random(60, 240)** works the gap’s height out **once**, then three blocks use it: the top pipe, the bottom pipe and the star.', '**game.width + 10**: just off the right edge, whatever the screen.'],
      steps: [
        addEvent('f3-timer', 'Bug', 'timer', 'The Bug makes the pipes: select **Bug** and add **⏱️ Every … seconds**.'),
        setEventParam('f3-secs', 'Bug', 'timer', (v) => Number(v) >= 1.2 && Number(v) <= 2.2, '1.6', 'Set it to **1.6** seconds.'),
        blockWith('f3-gap', 'Bug', 'timer', 'setVar', { name: 'gap', value: 'random(60, 240)' }, { match: ['name'], find: 'set', say: 'Add **Set … to …**: **gap** to **random(60, 240)** — where this gap is.' }),
        blockWith('f3-top', 'Bug', 'timer', 'spawn', { object: 'Pipe', x: 'game.width + 10', y: 'gap - 300' }, {
          match: ['object', 'y'], find: 'create', say: 'Add **Create Pipe** at **x game.width + 10**, **y gap - 300** (the top pipe, ending at the gap).',
        }),
        blockWith('f3-bottom', 'Bug', 'timer', 'spawn', { object: 'Pipe', x: 'game.width + 10', y: 'gap + 140' }, {
          match: ['object', 'y'], find: 'create', say: 'And another **Create Pipe** at **x game.width + 10**, **y gap + 140** (the bottom one: a gap of 140).',
          tip: 'Quick way: open the first Create block, tap ⧉ to copy it, and change the copy’s Y.',
        }),
        pressPlay('f3-play', '▶ **Play**: pipes slide in with a gap.'),
        playCheck('f3-see', 'Watch the pipes come.', (c) => (c.game?.all('Pipe').length ?? 0) >= 2, () => 'They come every 1.6 seconds — keep flapping!', ['Wait a moment, and keep tapping to stay up.']),
        stopPlay('f3-stop'),
      ],
    },
    {
      id: 'stars', title: 'Stars, crashes and a best score',
      learned: ['**⧉ Copy** made the Star from the Pipe: it slides and tidies up the same way.', '**💥 When touching** Pipe ends it; touching a Star scores.', '🏆 **Keep a best score**: the Game tab.'],
      steps: [
        {
          id: 'f4-copy', where: 'assets', obj: 'Pipe',
          say: 'A star in each gap: select **Pipe** and tap **⧉ Copy** (it slides and tidies up already).',
          target: '[data-tut="copy-object"]',
          hints: ['Tap **Pipe** in Assets, then **⧉ Copy** under the list.'],
          check: (c) => !!c.obj('PipeCopy') || !!c.obj('Star'),
          doIt: () => { ensureCopy('Pipe', 'PipeCopy'); return 'I copied Pipe.'; },
        },
        {
          id: 'f4-name', where: 'inspector', obj: 'PipeCopy',
          say: 'Name the copy **Star**…',
          target: '[data-tut="obj-name"]',
          when: (c) => !c.obj('Star'),
          check: (c) => !!c.obj('Star'),
          doIt: () => { ensureCopy('Pipe', 'Star'); return 'I named it **Star**.'; },
        },
        {
          id: 'f4-look', where: 'inspector', obj: 'Star',
          say: '…make its **Look** **😀 Emoji** with ⭐, and its size **30** × **30**.',
          target: (c) => (c.obj('Star')?.sprite.shape !== 'emoji' ? '[data-tut="obj-look"]' : !(c.obj('Star')?.sprite.emoji ?? '').includes('⭐') ? '[data-tut="obj-emoji"]' : c.obj('Star')?.sprite.w !== 30 ? '[data-tut="obj-w"]' : '[data-tut="obj-h"]'),
          hints: ['**Look**: 😀 Emoji. **Emoji**: ⭐. **Width** and **Height**: 30.'],
          check: (c) => { const s = c.obj('Star'); return !!s && s.sprite.shape === 'emoji' && (s.sprite.emoji ?? '').includes('⭐') && s.sprite.w === 30 && s.sprite.h === 30; },
          doIt: () => { const s = ensureObject('Star', '⭐', 30); s.sprite.shape = 'emoji'; changed('all'); return 'I made the Star a 30×30 ⭐.'; },
        },
        blockWith('f4-star', 'Bug', 'timer', 'spawn', { object: 'Star', x: 'game.width + 25', y: 'gap + 55' }, {
          match: ['object'], find: 'create', say: 'In the Bug’s ⏱️ event, one more **Create**: **Star** at **x game.width + 25**, **y gap + 55** (the middle of the gap).',
        }),
        addEvent('f4-crash', 'Bug', 'collision', 'Add **💥 When touching …** to the Bug…'),
        setEventParam('f4-pipe', 'Bug', 'collision', (v) => v === 'Pipe', 'Pipe', '…set to **Pipe**…'),
        addBlock('f4-over', 'Bug', 'collision', 'gameOver', { param: 'Pipe', find: 'game over', say: '…with **Game over …**.' }),
        {
          id: 'f4-grab', where: 'inspector', obj: 'Bug',
          say: 'And another **💥 When touching …** set to **Star**, with **Destroy the thing touched**, **Add … to score** and a **Beep**.',
          target: '[data-tut="add-event"]',
          hints: ['＋ Add event → 💥 When touching …; choose **Star** on its line; then the three blocks.'],
          check: (c) => ['destroyOther', 'addScore'].every((b) => !!c.block('Bug', 'collision', b, 'Star')),
          doIt: () => {
            const o = ensureObject('Bug');
            let ev = o.events.find((e) => e.type === 'collision' && e.param === 'Star');
            if (!ev) { ev = { type: 'collision', param: 'Star', actions: [] }; o.events.push(ev); }
            for (const b of ['destroyOther', 'addScore', 'beep']) if (!ev.actions.some((a) => a.block === b)) ev.actions.push({ block: b, args: b === 'beep' ? { pitch: 880, length: 0.08 } : b === 'addScore' ? { amount: 1 } : {} });
            changed('all');
            return 'I added **💥 When touching Star**: destroy it, add a point, beep.';
          },
        },
        addEvent('f4-edge', 'Bug', 'offscreen', 'Falling off the screen ends it too: add **🚪 When it leaves the screen** to the Bug…'),
        addBlock('f4-edge-o', 'Bug', 'offscreen', 'gameOver', { find: 'game over', say: '…with **Game over …**.' }),
        gameSetting('f4-best', 'set-best', 'On the **⚙️ Game** tab, tick **🏆 Keep a best score**.', (c) => !!c.p.settings.bestScore, () => { state.project.settings.bestScore = true; return 'I ticked 🏆 Keep a best score.'; }),
        pressPlay('f4-play', '▶ **Play**: how many stars can you get?'),
        playCheck('f4-star-got', 'Fly through a gap and grab a ⭐.', (c) => (c.game?.score ?? 0) > 0,
          (c) => { const g = c.game; const b = g?.all('Bug')[0]; const s = g?.all('Star')[0]; if (b && s) { s.x = b.x; s.y = b.y; } else if (g) g.score += 1; return 'I put a star right on the bug.'; },
          ['Tap gently to rise; stop tapping to fall. Aim for the ⭐ in the gap.']),
        stopPlay('f4-stop'),
      ],
    },
  ],
  recap: [
    'Gravity and taps, box shapes, a variable used three times, ⧉ Copy, collisions and a best score.',
    'Try next: make the gap smaller as the score grows (gap + 140 - score), or the pipes faster.',
  ],
};
