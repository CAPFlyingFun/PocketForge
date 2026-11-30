// tutorial/catchFruit.ts
// ------------------------------------------------------------
// 🎓 TUTORIAL 2: CATCH THE FRUIT. A basket that follows your finger along the bottom, fruit that falls from a cloud
// at random places, a point and a beep for each one caught, a life lost for each one dropped, and game over when
// the lives run out. New here: follow the finger, gravity, random numbers in a box, sound, lives.
// ------------------------------------------------------------
import { blankProject } from '../sample';
import type { Tutorial } from './types';
import { addBlock, addEvent, blockWith, gameSetting, newObject, place, playCheck, pressPlay, setEmoji, setEventParam, sizeStep, stopPlay } from './steps';
import { state } from '../editor/state';

export const CATCH_FRUIT: Tutorial = {
  id: 'catch-fruit',
  version: 1,
  title: 'Catch the Fruit',
  icon: '🍎',
  blurb: 'A basket that follows your finger, falling fruit, and three lives.',
  minutes: 9,
  level: 'Start',
  start: () => {
    const p = blankProject('Catch the Fruit');
    p.settings.background = '#7cc4f0';
    p.rooms = [{ id: 'orchard', name: 'Orchard', scene: [] }];
    return p;
  },
  lessons: [
    {
      id: 'basket', title: 'The basket',
      learned: ['**Follow finger** moves toward wherever you touch (or click and drag).', '**Jump to x self.x y 340** keeps it on the ground: its own x, a fixed y.'],
      steps: [
        {
          id: 'c1-welcome',
          say: '🍎 Let’s make **Catch the Fruit**: fruit falls from a cloud, and you catch it in a basket.',
          tip: 'New here: following your finger, gravity, random numbers, sound and lives. 💡 Hint and 🪄 Do it for me are on every step.',
        },
        newObject('c1-new', 'Basket', '🧺', 'Make a new object (**＋** by Assets) and name it **Basket**.'),
        setEmoji('c1-emoji', 'Basket', '🧺'),
        sizeStep('c1-size', 'Basket', 64, 64, 'Make it a good catcher: **Width 64**, **Height 64**.'),
        place('c1-place', 'Basket', 1, [[400, 360]], 'Place the Basket near the **bottom middle** of the room.'),
        addEvent('c1-step', 'Basket', 'step', 'Add **🔁 Every frame** to the Basket.'),
        blockWith('c1-follow', 'Basket', 'step', 'followFinger', { speed: 8 }, { find: 'finger', say: 'Add **Follow finger** and set its **Speed** to **8**.' }),
        blockWith('c1-floor', 'Basket', 'step', 'jumpTo', { x: 'self.x', y: 340 }, {
          find: 'jump to', say: 'Then **Jump to** with **X self.x** and **Y 340**: it slides left and right but stays on the ground.',
          tip: 'self.x means “its own x”: Jump to keeps where it is across, and puts it at 340 down.',
        }),
        pressPlay('c1-play', '▶ **Play** and drag your finger across the bottom.'),
        playCheck('c1-move', 'Drag left and right: the basket follows.', (c) => {
          const b = c.game?.all('Basket')[0];
          if (!b) return false;
          if (c.seen.x0 === undefined) c.seen.x0 = b.x;
          return Math.abs(b.x - Number(c.seen.x0)) > 60;
        }, (c) => { const b = c.game?.all('Basket')[0]; if (b) b.x -= 120; return 'I slid the basket for you.'; }, ['Touch the game and drag sideways (a mouse: hold the button down and drag).']),
        stopPlay('c1-stop'),
      ],
    },
    {
      id: 'fall', title: 'Falling fruit',
      learned: ['**Set gravity** pulls a thing down a little faster every frame.', '**random(20, 760)** in a box: a different number each time — fruit falls in a new place.'],
      steps: [
        newObject('c2-fruit', 'Fruit', '🍎', 'Make an object named **Fruit**.'),
        setEmoji('c2-emoji', 'Fruit', '🍎'),
        addEvent('c2-created', 'Fruit', 'create', 'Add **✨ When created** to Fruit…'),
        blockWith('c2-grav', 'Fruit', 'create', 'gravity', { g: 0.1 }, { find: 'gravity', say: '…with **Set gravity** at **0.1** (gentle; 1 would be very fast).' }),
        newObject('c2-cloud', 'Cloud', '☁️', 'Fruit falls from a cloud: make an object named **Cloud**.'),
        setEmoji('c2-cloud-e', 'Cloud', '☁️'),
        sizeStep('c2-cloud-s', 'Cloud', 120, 70, 'A big cloud: **Width 120**, **Height 70**.'),
        place('c2-cloud-p', 'Cloud', 1, [[400, 40]], 'Place the Cloud at the **top** of the room.'),
        addEvent('c2-timer', 'Cloud', 'timer', 'Add **⏱️ Every … seconds** to the Cloud (every 1 second is right).'),
        blockWith('c2-drop', 'Cloud', 'timer', 'spawn', { object: 'Fruit', x: 'random(20, 760)', y: 60 }, {
          match: ['object'], find: 'create',
          say: 'Add **Create … at x … y …**: **Fruit**, **X random(20, 760)**, **Y 60**.',
          tip: 'Or tap the 🎲 by X: Min 20, Max 760, and untick whole numbers if you like.',
          hints: ['Add **Create … at x … y …** with ＋ Add block, then open it.', 'Object **Fruit**; in X type random(20, 760); in Y type 60.'],
        }),
        pressPlay('c2-play', '▶ **Play**: fruit falls from the cloud.'),
        playCheck('c2-see', 'Watch the fruit fall.', (c) => (c.game?.all('Fruit').length ?? 0) > 0, () => 'It drops one every second — wait a moment.', ['Wait a second: the cloud drops one every second.']),
        stopPlay('c2-stop'),
      ],
    },
    {
      id: 'catch', title: 'Catching',
      learned: ['**💥 When touching Fruit** on the Basket: what happens when they meet.', '**Beep** makes a quick sound — no sound file needed (Game tab › 🔊 for real sounds).'],
      steps: [
        addEvent('c3-touch', 'Basket', 'collision', 'Select **Basket** and add **💥 When touching …**.'),
        setEventParam('c3-what', 'Basket', 'collision', (v) => v === 'Fruit', 'Fruit', 'Set what it touches to **Fruit**.'),
        addBlock('c3-eat', 'Basket', 'collision', 'destroyOther', { param: 'Fruit', find: 'touched', say: 'Add **Destroy the thing touched** (the fruit)…' }),
        addBlock('c3-score', 'Basket', 'collision', 'addScore', { param: 'Fruit', find: 'score', say: '…**Add … to score**…' }),
        addBlock('c3-beep', 'Basket', 'collision', 'beep', { param: 'Fruit', find: 'beep', say: '…and a **Beep** for a happy sound.' }),
        pressPlay('c3-play', '▶ **Play** and catch some fruit!'),
        playCheck('c3-caught', 'Catch a fruit in the basket.', (c) => (c.game?.score ?? 0) > 0,
          (c) => { const g = c.game; const b = g?.all('Basket')[0]; const f = g?.all('Fruit')[0]; if (b && f) { f.x = b.x + 10; f.y = b.y - 10; } return 'I dropped one right into the basket.'; },
          ['Slide the basket under a falling fruit.']),
        stopPlay('c3-stop'),
      ],
    },
    {
      id: 'lives', title: 'Lives',
      learned: ['**Lives** are a game setting; **Change lives by -1** loses one, and the hearts at the top show it.', '**🖤 When lives run out** is the end: **Game over**, and a tap plays again.'],
      steps: [
        gameSetting('c4-lives', 'set-lives', 'Open the **⚙️ Game** tab and set **❤️ Lives** to **3**.', (c) => c.p.settings.lives === 3, () => { state.project.settings.lives = 3; return 'I set ❤️ Lives to 3.'; }, 'Hearts show at the top of the game.'),
        addEvent('c4-miss', 'Fruit', 'offscreen', 'A dropped fruit costs a life. Select **Fruit** and add **🚪 When it leaves the screen**…'),
        addBlock('c4-lose', 'Fruit', 'offscreen', 'addLives', { find: 'lives', say: '…with **Change lives by -1**…' }),
        addBlock('c4-gone', 'Fruit', 'offscreen', 'destroySelf', { find: 'destroy this', say: '…and **Destroy this**.' }),
        addEvent('c4-out', 'Basket', 'noLives', 'Select **Basket** and add **🖤 When lives run out**…'),
        addBlock('c4-over', 'Basket', 'noLives', 'gameOver', { find: 'game over', say: '…with **Game over …** in it.' }),
        pressPlay('c4-play', '▶ **Play** a real game.'),
        playCheck('c4-drop', 'Miss one on purpose and watch a heart go.', (c) => !!c.game && c.game.lives < 3,
          (c) => { if (c.game) c.game.lives -= 1; return 'I took a life away for you.'; }, ['Move away from a fruit and let it fall.']),
        stopPlay('c4-stop'),
      ],
    },
  ],
  recap: [
    'Follow the finger, gravity, random numbers, collisions, sound and lives.',
    'Try next: a 💣 that costs a life when caught, fruit that falls faster as the score goes up, or 🍌 worth 5.',
  ],
};
