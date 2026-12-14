// create/genres.ts
// ------------------------------------------------------------
// ⚡ GENRES, AS DATA: a kind of game -- a platformer, a top-down adventure, a space shooter… -- as the FEW PLAIN
// QUESTIONS it asks (each with a default, just as a workflow's are: workflows/types.ts WorkflowStep), and how its
// starter game is ASSEMBLED from the answers, in order:
//   • 🧭 WORKFLOWS run ⚡ Build for me (workflows/defs/: player controls, collectibles, win & lose…), their answers
//     filled from the genre's own -- a string that is exactly '{step}' takes the answer as it is (a number stays a
//     number), any other has each {step} put in as words;
//   • 🧾 CHANGES OF ITS OWN (ops/types.ts) between them: the room's size and colour, what the score is called, where
//     things are placed, a look, a rule or two -- filled the same way.
// Either may have a `when` (asked or made only when an answer is, or isn't, so), as a workflow's parts do.
// create/assemble.ts puts it together; ⚡ Quick Create (create/quickCreate.ts) asks the questions.
//
// Every genre makes a PLAYABLE game with a GOAL -- won and lost by 🏁 Win & lose rules (Section 7: win, lose and loot
// are already data). Rules are set LAST (a rules.set replaces the whole set). A made game is a game like any other:
// it never needs the assistant, a workflow or a library to play.
//
// The rooms are 800 × 400 (the workflows place things for a room that size), but the merge puzzle's square board.
// scripts/test-create.mts makes every genre with its defaults and with other answers, plays it, and meets its goal.
// ------------------------------------------------------------
import type { Op } from '../ops/types';
import type { WinLoseRules } from '../types';
import type { Condition, WorkflowStep } from '../workflows/types';
import { filledNumber } from '../workflows/engine';

/** 🧭 A workflow run ⚡ Build for me, its answers filled from the genre's ('{step}'). */
export interface GenreWorkflowStep {
  /** The workflow's id ('pf.player-controls'). */
  workflow: string;
  /** Its answers, by its questions' ids: every question it would ask is answered here (assemble.ts refuses a guess). */
  answers: Record<string, unknown>;
  /** Run only when this holds (of the genre's answers). */
  when?: Condition;
}
/** 🧾 Changes of the genre's own. */
export interface GenreOpsStep {
  /** What it makes, in a few words ("Two ledges to jump onto"). May hold {step}s. */
  title: string;
  ops: Op[];
  /** Made only when this holds (of the genre's answers). */
  when?: Condition;
}
/** One step of putting a game together. */
export type GenreStep = GenreWorkflowStep | GenreOpsStep;

/** ⚡ A kind of game, and how a starter one is made. */
export interface GenreDef {
  /** Stable, never reused: 'platformer'. */
  id: string;
  icon: string;
  name: string;
  /** What it is, in a line (its card says it). */
  what: string;
  /** Search words: what a person might call it ("mario jump levels"). */
  words: string;
  /** The made game's name, unless the maker gives one. */
  gameName: string;
  /** How it's won and lost, in a line (its card and its questions say it). */
  goal: string;
  /** Its few questions, each with a default (no node questions: a genre starts from nothing). */
  questions: WorkflowStep[];
  /** How it's put together, in order (rules last). */
  assemble: GenreStep[];
}

/** Is it a workflow step (or changes of its own)? */
export const isWorkflowStep = (s: GenreStep): s is GenreWorkflowStep => typeof (s as GenreWorkflowStep).workflow === 'string';

// ------------------------------------------------------------
// Helpers: a step of each kind, and an option
// ------------------------------------------------------------
/** 🧭 A workflow, run ⚡ Build for me with these answers. */
const run = (workflow: string, answers: Record<string, unknown>, when?: Condition): GenreWorkflowStep => ({ workflow, answers, ...(when ? { when } : {}) });
/** 🧾 Changes of the genre's own, with what they make in words. */
const own = (title: string, ops: Op[], when?: Condition): GenreOpsStep => ({ title, ops, ...(when ? { when } : {}) });
/** An option of a choice. */
const opt = (value: string, label: string, icon?: string) => ({ value, label, ...(icon ? { icon } : {}) });
/** A choice of looks: each an emoji, said as a person would ("a fox"). */
const looks = (...list: [string, string][]) => list.map(([emoji, label]) => opt(emoji, label, emoji));
/** A game setting. */
const set = (key: Extract<Op, { op: 'setting.set' }>['key'], value: string | number | boolean): Op => ({ op: 'setting.set', key, value });
/** The game's own 🏁 rules (a filled '{step}' where a number goes: filledNumber). */
const rules = (r: WinLoseRules): Op => ({ op: 'rules.set', rules: r });

// ============================================================
// 🦘 PLATFORMER
// ============================================================
/** Two ledges over the workflow's floor (its 20 blocks along the bottom, their tops at 360): the first a jump of 120
 *  px up, the second 70 more. GAME TUNING (MEASURED against the 🦘 Platformer character's jump of 130 and more). */
const LEDGES: [number, number][] = [[300, 260], [340, 260], [380, 260], [520, 190], [560, 190], [600, 190]];
/** The flag, standing on the top ledge's last block: both jumps to reach it. */
const FLAG_AT: [number, number] = [600, 150];
/** Six stars: three on the ground, one over each ledge, one between them. */
const PLATFORM_STARS: [number, number][] = [[230, 330], [340, 205], [450, 150], [560, 135], [470, 330], [690, 330]];

/** 🦘 A platformer: up two ledges to the flag (or every star), snails patrolling the ground, hearts to lose. */
export const platformerGenre: GenreDef = {
  id: 'platformer',
  icon: '🦘',
  name: 'Platformer',
  what: 'Run and jump up the ledges, collect ⭐ stars, hop over snails and reach the 🏁 flag at the top.',
  words: 'platformer platform jump jumping run running side scroller mario ledges level hero flag snail stars side view',
  gameName: 'My Platformer',
  goal: 'Won by reaching the 🏁 flag on the top ledge (or collecting every ⭐); lost when the snails take all your hearts.',
  questions: [
    { id: 'hero', ask: 'Who’s the hero?', kind: 'choice', default: '🦊', options: looks(['🦊', 'a fox'], ['🐸', 'a frog'], ['🤖', 'a robot'], ['🐱', 'a cat']) },
    { id: 'goal', ask: 'How is it won?', kind: 'choice', default: 'reach', options: [opt('reach', 'reach the flag', '🏁'), opt('clear', 'collect every star', '⭐')] },
    { id: 'jump', ask: 'How high does the hero jump? (px: 140 is three and a half tiles)', kind: 'number', default: 140, min: 130, max: 300 },
    { id: 'snails', ask: 'Snails to jump over?', kind: 'bool', default: true },
    { id: 'hearts', ask: 'How many hearts does the hero have?', kind: 'number', default: 3, min: 1, max: 20, when: { step: 'snails', is: true } },
  ],
  assemble: [
    own('A sky, and the hero', [
      set('background', '#8cc6ec'), set('scoreLabel', '⭐'),
      { op: 'node.ensure', name: 'Hero', look: { emoji: '{hero}', w: 36, h: 36 } },
    ]),
    run('pf.player-controls', { player: 'Hero', how: 'platformer', speed: 4, jump: '{jump}', jumpWith: 'both', floor: true, camera: false }),
    own('Two ledges to jump up onto, and ⭐ stars along the way', [
      { op: 'copy.ensure', node: { name: 'Ground' }, count: 20 + LEDGES.length, at: LEDGES },
      { op: 'node.ensure', name: 'Star', look: { emoji: '⭐', w: 32, h: 32 } },
      { op: 'copy.ensure', node: { name: 'Star' }, count: PLATFORM_STARS.length, at: PLATFORM_STARS },
    ]),
    run('pf.collectibles', { item: 'Star', by: '', points: 1, sound: 'ding', count: PLATFORM_STARS.length, respawn: 0 }),
    own('A 🏁 flag on the top ledge', [
      { op: 'node.ensure', name: 'Flag', look: { emoji: '🏁', w: 40, h: 40 } },
      { op: 'copy.ensure', node: { name: 'Flag' }, count: 1, at: [FLAG_AT] },
    ], { step: 'goal', is: 'reach' }),
    own('Two snails on the ground', [
      { op: 'node.ensure', name: 'Snail', look: { emoji: '🐌', w: 40, h: 40 } },
      { op: 'copy.ensure', node: { name: 'Snail' }, count: 2, at: [[480, 340], [660, 340]] },
    ], { step: 'snails', is: true }),
    run('pf.enemy-movement', { enemy: 'Snail', how: 'patrol', way: '0', speed: 1, count: 2 }, { step: 'snails', is: true }),
    run('pf.health-damage', { who: 'Hero', most: '{hearts}', hurtBy: 'Snail', hurtHow: 'touch', hit: 1, bar: 'always', end: 'destroy' }, { step: 'snails', is: true }),
    run('pf.win-lose', { where: 'game', win: '{goal}', winReach: 'Flag', winClear: 'Star', lose: 'clear', stars: 'time', fastThree: 20, fastTwo: 40 }),
  ],
};

// ============================================================
// 🗺 TOP-DOWN ADVENTURE
// ============================================================
/** Trees round the meadow, drawn under everything (they don't get in the way). GAME TUNING. */
const TREES: [number, number][] = [[60, 60], [300, 380], [520, 40], [760, 360], [80, 360]];

/** 🗺️ A top-down adventure: walk a meadow for every gem while ghosts wander or chase. */
export const adventureGenre: GenreDef = {
  id: 'adventure',
  icon: '🗺️',
  name: 'Top-down adventure',
  what: 'Walk a meadow seen from above, find every 💎 gem, and keep away from the ghosts.',
  words: 'top down topdown adventure rpg zelda explore exploring quest walk meadow gems treasure ghosts dungeon',
  gameName: 'My Adventure',
  goal: 'Won by finding every 💎; lost when the ghosts take all your hearts.',
  questions: [
    { id: 'hero', ask: 'Who’s the hero?', kind: 'choice', default: '🧝', options: looks(['🧝', 'an elf'], ['🤠', 'a cowboy'], ['🐱', 'a cat'], ['🧙', 'a wizard']) },
    { id: 'gems', ask: 'How many gems to find?', kind: 'number', default: 6, min: 1, max: 12 },
    { id: 'ghosts', ask: 'What do the ghosts do?', kind: 'choice', default: 'wander', options: [opt('wander', 'they wander about', '🚶'), opt('chase', 'they chase you', '🎯')] },
    { id: 'hearts', ask: 'How many hearts does the hero have?', kind: 'number', default: 5, min: 1, max: 20 },
  ],
  assemble: [
    own('A green meadow with trees, and the hero', [
      set('background', '#3f7d3a'), set('scoreLabel', '💎'),
      { op: 'node.ensure', name: 'Hero', look: { emoji: '{hero}', w: 36, h: 36 } },
      { op: 'node.ensure', name: 'Tree', look: { emoji: '🌳', w: 48, h: 48 } },
      { op: 'node.layer', node: { name: 'Tree' }, layer: -1 },
      { op: 'copy.ensure', node: { name: 'Tree' }, count: TREES.length, at: TREES },
      { op: 'node.ensure', name: 'Gem', look: { emoji: '💎', w: 30, h: 30 } },
      { op: 'node.ensure', name: 'Ghost', look: { emoji: '👻', w: 36, h: 36 } },
    ]),
    run('pf.player-controls', { player: 'Hero', how: 'topDown', speed: 4, ways: 'any', camera: false }),
    run('pf.collectibles', { item: 'Gem', by: '', points: 1, sound: 'ding', count: '{gems}', respawn: 0 }),
    run('pf.enemy-movement', { enemy: 'Ghost', how: '{ghosts}', target: '', area: 'room', speed: 1.2, count: 3 }),
    run('pf.health-damage', { who: 'Hero', most: '{hearts}', hurtBy: 'Ghost', hurtHow: 'touch', hit: 1, bar: 'always', end: 'destroy' }),
    run('pf.win-lose', { where: 'game', win: 'clear', winClear: 'Gem', lose: 'clear', stars: 'none' }),
  ],
};

// ============================================================
// 🚀 SPACE SHOOTER
// ============================================================
/** Twinkles in the dark, drawn under everything. GAME TUNING. */
const TWINKLES: [number, number][] = [[90, 40], [250, 330], [410, 70], [600, 360], [720, 30], [330, 200], [520, 160], [40, 260]];

/** 🚀 A space shooter: a ship that fires (by itself, with Space, or at the finger) at aliens coming in from the edges. */
export const shooterGenre: GenreDef = {
  id: 'shooter',
  icon: '🚀',
  name: 'Space shooter',
  what: 'Fly a ship in space and shoot down the 👾 aliens that keep coming in from the edges.',
  words: 'space shooter shoot shooting shmup ship spaceship aliens invaders asteroids lasers blaster arcade galaga',
  gameName: 'My Space Shooter',
  goal: 'Won by stopping enough 👾 aliens; lost when they take all your ship’s hearts.',
  questions: [
    { id: 'ship', ask: 'Which ship?', kind: 'choice', default: '🚀', options: looks(['🚀', 'a rocket'], ['🛸', 'a flying saucer'], ['🛩️', 'a little plane']) },
    {
      id: 'fire', ask: 'How does the ship fire?', kind: 'choice', default: 'auto',
      options: [opt('auto', 'by itself, at the nearest alien', '🔫'), opt('key', 'while Space is held', '⌨️'), opt('tap', 'at your finger, while the screen is held', '👆')],
    },
    { id: 'goal', ask: 'How many aliens to stop to win?', kind: 'number', default: 15, min: 1, max: 500 },
    { id: 'hearts', ask: 'How many hearts does the ship have?', kind: 'number', default: 3, min: 1, max: 20 },
  ],
  assemble: [
    own('Space, and the ship', [
      set('background', '#0b1026'), set('scoreLabel', '👾'),
      { op: 'node.ensure', name: 'Ship', look: { emoji: '{ship}', w: 40, h: 40 } },
      { op: 'node.ensure', name: 'Twinkle', look: { emoji: '✨', w: 16, h: 16 } },
      { op: 'node.layer', node: { name: 'Twinkle' }, layer: -1 },
      { op: 'copy.ensure', node: { name: 'Twinkle' }, count: TWINKLES.length, at: TWINKLES },
      { op: 'node.ensure', name: 'Alien', look: { emoji: '👾', w: 36, h: 36 } },
      { op: 'node.ensure', name: 'Laser', look: { emoji: '🔹', w: 14, h: 14 } },
    ]),
    run('pf.player-controls', { player: 'Ship', how: 'topDown', speed: 5, ways: 'any', camera: false }),
    run('pf.shooting-combat', { shooter: 'Ship', how: '{fire}', key: 'Space', range: 600, bullet: 'Laser', target: 'Alien', hits: 2, speed: 10, every: 0.3, spawnEvery: 1.5, most: 8 }),
    run('pf.enemy-movement', { enemy: 'Alien', how: 'chase', target: '', speed: 1.2, count: 2 }),
    run('pf.health-damage', { who: 'Ship', most: '{hearts}', hurtBy: 'Alien', hurtHow: 'touch', hit: 1, bar: 'always', end: 'destroy' }),
    run('pf.win-lose', { where: 'game', win: 'score', winScore: '{goal}', lose: 'clear', stars: 'none' }),
  ],
};

// ============================================================
// 🧺 COLLECT-A-THON
// ============================================================
/** What can be collected: its name, its look. */
const TREATS: [string, string, string][] = [['Acorn', '🌰', 'acorns'], ['Apple', '🍎', 'apples'], ['Coin', '🪙', 'coins'], ['Star', '⭐', 'stars']];

/** 🧺 A collect-a-thon: pick up every one before the clock runs out. */
export const collectGenre: GenreDef = {
  id: 'collect',
  icon: '🧺',
  name: 'Collect-a-thon',
  what: 'Race the clock to pick up everything scattered round the room.',
  words: 'collect collecting collectathon collect-a-thon pick up gather grab race clock timer coins apples acorns stars treasure hunt',
  gameName: 'My Collect-a-thon',
  goal: 'Won by picking up every one before the time runs out.',
  questions: [
    { id: 'who', ask: 'Who does the collecting?', kind: 'choice', default: '🐿️', options: looks(['🐿️', 'a squirrel'], ['🐝', 'a bee'], ['🐧', 'a penguin'], ['🦔', 'a hedgehog']) },
    { id: 'item', ask: 'What’s collected?', kind: 'choice', default: 'Acorn', options: TREATS.map(([name, emoji, many]) => opt(name, many, emoji)) },
    { id: 'count', ask: 'How many are there?', kind: 'number', default: 10, min: 1, max: 12 },
    { id: 'seconds', ask: 'How many seconds to collect them all?', kind: 'number', default: 40, min: 5, max: 600 },
    {
      id: 'move', ask: 'How does the collector move?', kind: 'choice', default: 'topDown',
      options: [opt('topDown', 'with the joystick or the arrow keys', '🕹️'), opt('tap', 'goes where you tap', '👆'), opt('drag', 'dragged by a finger', '✋')],
    },
  ],
  assemble: [
    own('A grassy field, and the collector', [
      set('background', '#7fb24f'), set('scoreLabel', '{item}s'),
      { op: 'node.ensure', name: 'Player', look: { emoji: '{who}', w: 38, h: 38 } },
    ]),
    ...TREATS.map(([name, emoji, many]) => own(`${emoji} ${many} to collect`, [{ op: 'node.ensure', name, look: { emoji, w: 30, h: 30 } }], { step: 'item', is: name })),
    run('pf.player-controls', { player: 'Player', how: '{move}', speed: 4, ways: 'any', camera: false }),
    run('pf.collectibles', { item: '{item}', by: '', points: 1, sound: 'ding', count: '{count}', respawn: 0 }),
    run('pf.win-lose', { where: 'game', win: 'clear', winClear: '{item}', lose: 'time', loseTime: '{seconds}', stars: 'none' }),
  ],
};

// ============================================================
// 🏰 TOWER DEFENSE
// ============================================================
/** What comes along the lane: its name, its look. */
const FOES: [string, string, string][] = [['Bug', '🐛', 'bugs'], ['Zombie', '🧟', 'zombies'], ['Robot', '🤖', 'robots']];

/** 🏰 Tower defense: waves along a lane to the castle, towers to build with the money they earn. */
export const towerGenre: GenreDef = {
  id: 'tower',
  icon: '🏰',
  name: 'Tower defense',
  what: 'Waves march at your castle; tap the grass to build towers that shoot them.',
  words: 'tower defense defence td waves castle base protect defend build turrets towers lane money kingdom rush bloons',
  gameName: 'My Tower Defense',
  goal: 'Won when the last wave is over and none are left; lost when the lives run out.',
  questions: [
    { id: 'foe', ask: 'What comes for the castle?', kind: 'choice', default: 'Bug', options: FOES.map(([name, emoji, many]) => opt(name, many, emoji)) },
    { id: 'waves', ask: 'How many waves to win?', kind: 'number', default: 3, min: 1, max: 20 },
    { id: 'lives', ask: 'How many lives? (each that gets to the castle takes one)', kind: 'number', default: 10, min: 1, max: 99 },
    { id: 'cost', ask: 'What does a tower cost? (you start with 💰 30)', kind: 'number', default: 10, min: 0, max: 100 },
  ],
  assemble: [
    own('Green grass round the castle', [set('background', '#4d7a3a'), set('showScore', false)]),
    ...FOES.map(([name, emoji, many]) => own(`${emoji} ${many} on the march`, [{ op: 'node.ensure', name, look: { emoji, w: 36, h: 36 } }], { step: 'foe', is: name })),
    own('The castle and its towers', [
      { op: 'node.ensure', name: 'Castle', look: { emoji: '🏰', w: 56, h: 56 } },
      { op: 'node.ensure', name: 'Tower', look: { emoji: '🗼', w: 40, h: 40 } },
    ]),
    run('pf.tower-defense', { enemy: '{foe}', base: 'Castle', tower: 'Tower', lane: 'straight', hits: 3, speed: 1.5, perWave: 5, waves: '{waves}', lives: '{lives}', cost: '{cost}' }),
    // (the workflow's own rule -- won once 🌐 wavesLeft is 0 and none are left -- is met the moment the LAST wave
    // starts if the field is clear then, before any of it has come: MEASURED, the defaults with every one stopped as
    // it came, won at 31.0 s with 10 of the 15 sent. So the castle counts what's still to come of a wave, 🌐 toCome,
    // and that's in the rule too: won only once the last wave has come in full and none are left.)
    own('Won once the last wave has come in full and none are left; lost when the lives run out', [
      { op: 'var.set', name: 'toCome', value: 0 },
      { op: 'block.add', node: { name: 'Castle' }, event: { type: 'timerDone', param: 'wave' }, block: 'setVar', args: { name: 'toCome', of: 'global', value: 'self.vars.left' }, ensure: { match: ['name'] } },
      { op: 'block.add', node: { name: 'Castle' }, event: { type: 'timerDone', param: 'next' }, block: 'setVar', args: { name: 'toCome', of: 'global', value: 'self.vars.left' }, ensure: { match: ['name'] } },
      rules({
        win: [{ kind: 'var', name: 'wavesLeft', value: 0, below: true }, { kind: 'var', name: 'toCome', value: 0, below: true }, { kind: 'clear', who: '{foe}' }],
        winAll: true,
        lose: [{ kind: 'lives' }],
        // (the castle's own line at the top says the waves left and the money)
        showGoal: false,
      }),
    ]),
  ],
};

// ============================================================
// 🐜 ANT COLONY -- the ant and the plant
// ============================================================
/** 🐜 An ant colony -- the ant and the plant: ants bring food home by themselves; the player drags the plants nearer. */
export const antGenre: GenreDef = {
  id: 'ants',
  icon: '🐜',
  name: 'Ant colony',
  what: 'Your ants fetch food from the plants to the nest by themselves: drag the plants nearer to help them.',
  words: 'ant ants colony anthill nest plant plants leaf leaves food forage gather harvest resource resources collect worker workers sim farm',
  gameName: 'My Ant Colony',
  goal: 'Won when enough food is home; lost if the time runs out first.',
  questions: [
    { id: 'ants', ask: 'How many ants?', kind: 'number', default: 4, min: 1, max: 8 },
    {
      id: 'take', ask: 'Do the ants bite off a leaf, or carry off the whole plant?', kind: 'choice', default: 'piece',
      options: [opt('piece', 'a leaf at a time (the plant stays)', '🍃'), opt('whole', 'the whole plant (new ones grow)', '🌿')],
    },
    { id: 'goal', ask: 'How much food wins?', kind: 'number', default: 20, min: 1, max: 500 },
    { id: 'seconds', ask: 'How many seconds to bring it home?', kind: 'number', default: 120, min: 20, max: 1800 },
  ],
  assemble: [
    own('Brown earth', [set('background', '#8a6b45'), set('showScore', false)]),
    run('pf.resource-collection', { worker: 'Ant', resource: 'Plant', home: 'Nest', take: '{take}', piece: 'Leaf', perTrip: 1, count: 'food', speed: 1.5, workers: '{ants}' }),
    own('Drag a 🌿 nearer the 🪹 to help; a new one grows every 5 s', [
      { op: 'behaviour.ensure', node: { name: 'Plant' }, id: 'draggable', settings: { inside: true, solid: false } },
      { op: 'block.add', node: { name: 'Nest' }, event: { type: 'timer', param: '5' }, block: 'capCopies', args: { n: 6, object: 'Plant' }, ensure: { match: ['object'] } },
      { op: 'block.add', node: { name: 'Nest' }, event: { type: 'timer', param: '5' }, block: 'spawnRandom', args: { object: 'Plant' }, ensure: { match: ['object'] } },
    ]),
    run('pf.win-lose', { where: 'game', win: 'var', winVar: 'food', winVarAt: '{goal}', lose: 'time', loseTime: '{seconds}', stars: 'none' }),
  ],
};

// ============================================================
// 🐦 FLAPPY FLYER (endless)
// ============================================================
/** A flap: up at once, falling after (GAME TUNING: as the 🐦 Flappy Bug lesson's). */
const FLAP: Op[] = [
  { op: 'block.add', node: { name: 'Flyer' }, event: { type: 'tapScreen' }, block: 'gravity', args: { g: 0.35 } },
  { op: 'block.add', node: { name: 'Flyer' }, event: { type: 'tapScreen' }, block: 'setSpeed', args: { h: 0, v: -6.5 } },
  { op: 'block.add', node: { name: 'Flyer' }, event: { type: 'keyPress', param: 'Space' }, block: 'gravity', args: { g: 0.35 } },
  { op: 'block.add', node: { name: 'Flyer' }, event: { type: 'keyPress', param: 'Space' }, block: 'setSpeed', args: { h: 0, v: -6.5 } },
];
/** The first coins, on their way in (more come by themselves). GAME TUNING. */
const FIRST_COINS: [number, number][] = [[560, 150], [760, 260]];
/** Something that flies in from the right, gone once it's off the screen. */
const flyIn = (name: string): Op[] => [
  { op: 'block.add', node: { name }, event: { type: 'create' }, block: 'setSpeed', args: { h: '-{speed}', v: 0 } },
  { op: 'block.add', node: { name }, event: { type: 'offscreen' }, block: 'destroySelf', args: {} },
];

/** 🐦 A flappy flyer: tap to flap, dodge the rocks, grab coins; endless, won by lasting (or by coins). */
export const flappyGenre: GenreDef = {
  id: 'flappy',
  icon: '🐦',
  name: 'Flappy flyer',
  what: 'Tap to flap: dodge the rocks that fly at you and grab the 🪙 coins. It never ends by itself.',
  words: 'flappy flap flappy bird endless runner tap one button fly flying dodge rocks coins arcade survive',
  gameName: 'My Flappy Flyer',
  goal: 'Won by lasting long enough (or grabbing enough 🪙); lost by hitting a rock or flying off the screen.',
  questions: [
    { id: 'flyer', ask: 'Who flies?', kind: 'choice', default: '🐦', options: looks(['🐦', 'a bird'], ['🐝', 'a bee'], ['🦇', 'a bat'], ['🐤', 'a chick']) },
    { id: 'win', ask: 'How is it won?', kind: 'choice', default: 'time', options: [opt('time', 'last long enough', '⏱'), opt('score', 'grab enough coins', '🪙')] },
    { id: 'seconds', ask: 'How many seconds to last?', kind: 'number', default: 30, min: 5, max: 600, when: { step: 'win', is: 'time' } },
    { id: 'coins', ask: 'How many coins to grab?', kind: 'number', default: 10, min: 1, max: 200, when: { step: 'win', is: 'score' } },
    { id: 'speed', ask: 'How fast do the rocks fly at you? (px a frame)', kind: 'number', default: 4, min: 2, max: 12 },
  ],
  assemble: [
    own('A sky, and the flyer: a tap (or Space) flaps', [
      set('background', '#8fd3f4'), set('scoreLabel', '🪙'),
      { op: 'node.ensure', name: 'Flyer', look: { emoji: '{flyer}', w: 36, h: 36 } },
      { op: 'node.flag', node: { name: 'Flyer' }, flag: 'playable', value: true },
      { op: 'block.add', node: { name: 'Flyer' }, event: { type: 'create' }, block: 'message', args: { text: 'Tap to flap!', seconds: 2 } },
      ...FLAP,
      { op: 'block.add', node: { name: 'Flyer' }, event: { type: 'offscreen' }, block: 'destroySelf', args: {} },
      { op: 'copy.ensure', node: { name: 'Flyer' }, count: 1, at: [[160, 180]] },
    ]),
    own('Rocks fly in from the right at {speed} px a frame; hit one and it’s over', [
      { op: 'node.ensure', name: 'Rock', look: { emoji: '🪨', w: 40, h: 40 } },
      ...flyIn('Rock'),
      { op: 'block.add', node: { name: 'Flyer' }, event: { type: 'timer', param: '1-1.8' }, block: 'spawn', args: { object: 'Rock', x: 'game.width + 20', y: 'random(0, game.height - 40)' } },
      { op: 'block.add', node: { name: 'Flyer' }, event: { type: 'collision', param: 'Rock' }, block: 'burst', args: { kind: 'sparks', emoji: '', count: '', where: '' } },
      { op: 'block.add', node: { name: 'Flyer' }, event: { type: 'collision', param: 'Rock' }, block: 'destroySelf', args: {} },
      { op: 'node.ensure', name: 'Coin', look: { emoji: '🪙', w: 30, h: 30 } },
      { op: 'copy.ensure', node: { name: 'Coin' }, count: FIRST_COINS.length, at: FIRST_COINS },
    ]),
    run('pf.collectibles', { item: 'Coin', by: '', points: 1, sound: 'ding', count: FIRST_COINS.length, respawn: 0 }),
    own('Coins fly in too', [
      ...flyIn('Coin'),
      { op: 'block.add', node: { name: 'Flyer' }, event: { type: 'timer', param: '1.5-3' }, block: 'spawn', args: { object: 'Coin', x: 'game.width + 20', y: 'random(40, game.height - 70)' } },
    ]),
    run('pf.win-lose', { where: 'game', win: '{win}', winTime: '{seconds}', winScore: '{coins}', lose: 'clear', stars: 'none' }),
  ],
};

// ============================================================
// 🧩 MERGE PUZZLE (a grid puzzle)
// ============================================================
/** The board: cells this big, the room this many across and down (the 🧺 basket's cell is the one top left). GAME TUNING. */
const CELL = 80;
const BOARD = 6;
/** What a piece grows into, by theme: the first is what comes in the basket. */
const THEMES: [string, string, string[]][] = [
  ['garden', 'a garden', ['🌱', '🌿', '🌳', '🌸', '🍎', '🏆']],
  ['sweets', 'sweets', ['🍬', '🍭', '🧁', '🍰', '🎂', '👑']],
  ['space', 'space', ['✨', '⭐', '🌙', '🪐', '☀️', '🌌']],
];
/** Where the first pieces go (cell middles). */
const FIRST_PIECES: [number, number][] = [[200, 120], [280, 200], [120, 280], [360, 360], [440, 120], [200, 440]];
/** ✨ Its look, as it's made: what it's grown into. */
const PIECE_LOOK = [
  '// 🧩 Its look: what it has grown into (its level, from 0), from its list of kinds',
  'self.emoji = self.vars.kinds[Math.min(self.vars.kinds.length - 1, self.vars.level)];',
].join('\n');
/** ⚗️ The merge: it was let go on a cell another piece is on (🧲 Grid snapping sends "cell taken"). */
const MERGE = [
  '// ⚗️ MERGE: let go on a cell another piece is on. The same kind: the two grow into the next kind -- points for',
  '// each grow, and the best grown so far is the game\'s 🌐 grown (🏁 the rules read it). Not the same: it goes back.',
  `const S = ${CELL};`,
  'const other = game.all(\'Piece\').find((o) => o !== self && !o.dragging && Math.floor(o.cx / S) === Math.floor(self.cx / S) && Math.floor(o.cy / S) === Math.floor(self.cy / S));',
  'if (other && other.vars.level === self.vars.level && self.vars.level < self.vars.kinds.length - 1) {',
  '  other.vars.level += 1;',
  '  other.emoji = self.vars.kinds[other.vars.level];',
  '  other.burst(\'sparks\');',
  '  game.score += other.vars.level;',
  '  global.grown = Math.max(Number(global.grown) || 0, other.vars.level);',
  '  self.destroy();',
  '}',
].join('\n');
/** 🧺 A new piece on a free cell (not the basket's own). None free: the board is full -- 🌐 full is 1, and it's lost. */
const SEED = [
  '// 🧺 A new piece on a free cell of the board (not the basket\'s own). None free: the board is full --',
  '// the game\'s 🌐 full becomes 1, and 🏁 the rules say it\'s lost.',
  `const S = ${CELL}, cols = Math.floor(game.width / S), rows = Math.floor(game.height / S);`,
  'const mine = (c, r) => Math.floor(self.cx / S) === c && Math.floor(self.cy / S) === r;',
  'const spots = [];',
  'for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {',
  '  const taken = game.all(\'Piece\').some((o) => Math.floor(o.cx / S) === c && Math.floor(o.cy / S) === r);',
  '  if (!taken && !mine(c, r)) spots.push({ x: c * S + S / 2, y: r * S + S / 2 });',
  '}',
  'if (!spots.length) { global.full = 1; return; }',
  'const at = spots[irandom(0, spots.length - 1)];',
  'game.spawn(\'Piece\', at.x - 32, at.y - 32);',
].join('\n');

/** 🧩 A merge puzzle (the grid puzzle): drag a piece onto one the same and they grow; don't let the board fill. */
export const mergeGenre: GenreDef = {
  id: 'merge',
  icon: '🧩',
  name: 'Merge puzzle',
  what: 'A grid puzzle: drag a piece onto one the same and they grow into the next kind. 🌱 → 🌿 → 🌳 → 🌸 → 🍎',
  words: 'merge merging puzzle grid board match combine grow drag drop 2048 cells tiles brain casual',
  gameName: 'My Merge Puzzle',
  goal: 'Won by growing a piece far enough; lost when the board is full.',
  questions: [
    { id: 'theme', ask: 'What do the pieces grow into?', kind: 'choice', default: 'garden', options: THEMES.map(([value, label, kinds]) => opt(value, `${label}: ${kinds.slice(0, 5).join(' → ')}`, kinds[0])) },
    { id: 'goal', ask: 'How many times must a piece grow to win? (4 is the fifth kind)', kind: 'number', default: 4, min: 2, max: 5 },
    {
      id: 'every', ask: 'How often does a new piece come?', kind: 'choice', default: '3',
      options: [opt('2', 'every 2 seconds (busy)', '🐇'), opt('3', 'every 3 seconds', '🙂'), opt('5', 'every 5 seconds (calm)', '🐢')],
    },
  ],
  assemble: [
    own(`A square board, ${BOARD} cells across, and its 🌐 grown and full`, [
      set('width', CELL * BOARD), set('height', CELL * BOARD), set('background', '#2b2140'), set('scoreLabel', '✨'),
      { op: 'var.set', name: 'grown', value: 0 },
      { op: 'var.set', name: 'full', value: 0 },
    ]),
    ...THEMES.map(([value, label, kinds]) => own(`Pieces of ${label}: ${kinds.join(' → ')}`, [
      { op: 'node.ensure', name: 'Piece', look: { emoji: kinds[0], w: 64, h: 64 } },
      { op: 'var.set', node: { name: 'Piece' }, name: 'kinds', value: kinds },
    ], { step: 'theme', is: value })),
    own('Pieces snap to the cells, dragged by a finger; let go on the same kind, they merge', [
      { op: 'var.set', node: { name: 'Piece' }, name: 'level', value: 0 },
      { op: 'node.ensure', name: 'Basket', look: { emoji: '🧺', w: 64, h: 64 } },
      { op: 'behaviour.ensure', node: { name: 'Piece' }, id: 'draggable', settings: { inside: true, solid: false, notOn: 'Basket' } },
      { op: 'behaviour.ensure', node: { name: 'Piece' }, id: 'gridSnap', settings: { size: CELL, one: true } },
      { op: 'block.add', node: { name: 'Piece' }, event: { type: 'create' }, block: 'code', args: { code: PIECE_LOOK } },
      { op: 'block.add', node: { name: 'Piece' }, event: { type: 'message', param: 'cell taken' }, block: 'code', args: { code: MERGE } },
      { op: 'copy.ensure', node: { name: 'Piece' }, count: FIRST_PIECES.length, at: FIRST_PIECES },
    ]),
    own('The 🧺 basket brings a new piece {every}', [
      { op: 'block.add', node: { name: 'Basket' }, event: { type: 'create' }, block: 'message', args: { text: 'Drag a piece onto one the same: they grow!', seconds: 3 } },
      { op: 'block.add', node: { name: 'Basket' }, event: { type: 'timer', param: '{every}' }, block: 'code', args: { code: SEED } },
      { op: 'copy.ensure', node: { name: 'Basket' }, count: 1, at: [[CELL / 2, CELL / 2]] },
    ]),
    own('Won when a piece has grown {goal} times; lost when the board is full', [
      rules({
        win: [{ kind: 'var', name: 'grown', value: filledNumber('{goal}') }],
        lose: [{ kind: 'var', name: 'full', value: 1 }],
        loseText: '🧺 The board is full!',
      }),
    ]),
  ],
};

// ============================================================
// 🪙 IDLE CLICKER (tap to earn, helpers earn for you)
// ============================================================
/** Helper a (price, gain a second) and a bigger one: the second costs this much more and earns this much more. GAME TUNING. */
const BIG_HELPER = { price: 8, gain: 6 };
/** A shop button's label, drawn over it: its name, how many are owned, and the price now. */
const priceTag = (name: string, color = '#ffffff'): Op => ({
  op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawTextBox',
  args: { text: `${name === 'Helper' ? '{helper}' : 'Factory'} ×{self.vars.owned}  —  🪙 {self.vars.cost}`, where: 'over', pin: 'tl', x: 0, y: 0, size: 15, color, font: 'rounded' },
});
/** A button to buy with: pays its price, adds to the income, then costs {growth} times as much. Made of ordinary blocks. */
const buy = (name: string, price: string | number, gain: string | number): Op[] => [
  { op: 'block.add', node: { name }, event: { type: 'create' }, block: 'setVar', args: { name: 'cost', of: 'self', value: price } },
  { op: 'block.add', node: { name }, event: { type: 'create' }, block: 'setVar', args: { name: 'owned', of: 'self', value: 0 } },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'ifThen', args: { what: 'game.vars.coins', op: '>=', value: 'self.vars.cost' } },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'addGlobal', args: { name: 'coins', amount: '-self.vars.cost' } },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'addGlobal', args: { name: 'income', amount: gain } },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'addVar', args: { name: 'owned', of: 'self', amount: 1 } },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'setVar', args: { name: 'cost', of: 'self', value: 'Math.ceil(self.vars.cost * 1.15)' } },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'burst', args: { kind: 'smoke', emoji: '✨', count: '', where: '' } },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'elseThen', args: {} },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'ifReady', args: { name: 'poor', seconds: 1.5 } },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'message', args: { text: 'Not enough coins yet 🪙', seconds: 1.2 } },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'endIf', args: {} },
];

/** 🪙 An idle clicker: tap the big thing to earn; buy helpers that earn every second; start over for ⭐ bonuses. */
export const idleGenre: GenreDef = {
  id: 'idle',
  icon: '🪙',
  name: 'Idle clicker',
  what: 'Tap the big thing to earn 🪙, then buy helpers that earn for you every second. The price of each goes up as you buy.',
  words: 'idle clicker incremental tap click cookie coins upgrades helpers generators prestige tycoon grow',
  gameName: 'My Idle Clicker',
  goal: 'Won by earning enough 🪙. It can’t be lost: it keeps growing while you wait.',
  questions: [
    { id: 'thing', ask: 'What do you tap?', kind: 'choice', default: '🍪', options: looks(['🍪', 'a cookie'], ['🪙', 'a coin'], ['💎', 'a gem'], ['🌱', 'a seed'], ['⭐', 'a star']) },
    { id: 'tap', ask: 'How much does one tap earn?', kind: 'number', default: 1, min: 1, max: 100 },
    { id: 'helper', ask: 'What is the first helper called?', kind: 'choice', default: 'Helper', options: [opt('Helper', 'Helper', '🧑'), opt('Baker', 'Baker', '🧑‍🍳'), opt('Miner', 'Miner', '⛏️'), opt('Farmer', 'Farmer', '🧑‍🌾')] },
    { id: 'price', ask: 'What does the first helper cost?', kind: 'number', default: 10, min: 1, max: 1000 },
    { id: 'gain', ask: 'How much more does it earn every second?', kind: 'number', default: 1, min: 1, max: 100 },
    { id: 'goal', ask: 'How many 🪙 to win?', kind: 'number', default: 1000, min: 50, max: 100000 },
  ],
  assemble: [
    own('A calm room, with 🪙 coins, ⏱ income and ⭐ stars kept as the game’s own numbers', [
      set('background', '#2a2540'), set('showScore', false),
      { op: 'var.set', name: 'coins', value: 0 },
      { op: 'var.set', name: 'income', value: 0 },
      { op: 'var.set', name: 'stars', value: 0 },
    ]),
    own('The big {thing} to tap: each tap earns {tap}', [
      { op: 'node.ensure', name: 'Tapper', look: { emoji: '{thing}', w: 150, h: 150 } },
      { op: 'block.add', node: { name: 'Tapper' }, event: { type: 'create' }, block: 'message', args: { text: 'Tap it! 👆', seconds: 2 } },
      { op: 'block.add', node: { name: 'Tapper' }, event: { type: 'tapSelf' }, block: 'addGlobal', args: { name: 'coins', amount: '{tap}' } },
      { op: 'block.add', node: { name: 'Tapper' }, event: { type: 'tapSelf' }, block: 'burst', args: { kind: 'smoke', emoji: '🪙', count: '', where: '' } },
      { op: 'copy.ensure', node: { name: 'Tapper' }, count: 1, at: [[90, 120]] },
    ]),
    own('Every second it earns what the helpers add, and the top says how you’re doing (🪙 and ⏱)', [
      { op: 'block.add', node: { name: 'Tapper' }, event: { type: 'timer', param: '1' }, block: 'addGlobal', args: { name: 'coins', amount: 'game.vars.income' } },
      { op: 'block.add', node: { name: 'Tapper' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '🪙 {game.vars.coins}   ⏱ +{game.vars.income}/s', where: 'pin', pin: 'tc', x: 0, y: 8, size: 22, color: '#ffffff', font: 'rounded' } },
    ]),
    own('A {helper} to buy: {price} 🪙 at first, then dearer each time; it adds {gain} a second', [
      { op: 'node.ensure', name: 'Helper', look: { emoji: '🧑', w: 64, h: 64 } },
      ...buy('Helper', '{price}', '{gain}'),
      priceTag('Helper'),
      { op: 'copy.ensure', node: { name: 'Helper' }, count: 1, at: [[400, 140]] },
    ]),
    own('A bigger helper that costs more and earns much more', [
      { op: 'node.ensure', name: 'Factory', look: { emoji: '🏭', w: 64, h: 64 } },
      ...buy('Factory', `${BIG_HELPER.price} * {price}`, `${BIG_HELPER.gain} * {gain}`),
      priceTag('Factory'),
      { op: 'copy.ensure', node: { name: 'Factory' }, count: 1, at: [[560, 140]] },
    ]),
    own('A ⭐ button: start over for good bonuses once you have {goal} ÷ 2 🪙', [
      { op: 'node.ensure', name: 'Star', look: { emoji: '🌟', w: 64, h: 64 } },
      { op: 'block.add', node: { name: 'Star' }, event: { type: 'tapSelf' }, block: 'ifThen', args: { what: 'game.vars.coins', op: '>=', value: 'Math.ceil({goal} / 2)' } },
      { op: 'block.add', node: { name: 'Star' }, event: { type: 'tapSelf' }, block: 'addGlobal', args: { name: 'stars', amount: 1 } },
      { op: 'block.add', node: { name: 'Star' }, event: { type: 'tapSelf' }, block: 'setGlobal', args: { name: 'coins', value: 0 } },
      { op: 'block.add', node: { name: 'Star' }, event: { type: 'tapSelf' }, block: 'setGlobal', args: { name: 'income', value: 'game.vars.stars * 2' } },
      { op: 'block.add', node: { name: 'Star' }, event: { type: 'tapSelf' }, block: 'restartRoom', args: {} },
      { op: 'block.add', node: { name: 'Star' }, event: { type: 'tapSelf' }, block: 'elseThen', args: {} },
      { op: 'block.add', node: { name: 'Star' }, event: { type: 'tapSelf' }, block: 'ifReady', args: { name: 'poor', seconds: 1.5 } },
      { op: 'block.add', node: { name: 'Star' }, event: { type: 'tapSelf' }, block: 'message', args: { text: 'Keep earning first ⭐', seconds: 1.2 } },
      { op: 'block.add', node: { name: 'Star' }, event: { type: 'tapSelf' }, block: 'endIf', args: {} },
      { op: 'block.add', node: { name: 'Star' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '⭐ {game.vars.stars}  —  start over', where: 'over', pin: 'tl', x: 0, y: 0, size: 15, color: '#ffe38a', font: 'rounded' } },
      { op: 'copy.ensure', node: { name: 'Star' }, count: 1, at: [[480, 280]] },
    ]),
    own('Won at {goal} 🪙', [
      { op: 'block.add', node: { name: 'Tapper' }, event: { type: 'stepEnd' }, block: 'ifCompare', args: { what: 'game.vars.coins', op: '>=', value: '{goal}' } },
      { op: 'block.add', node: { name: 'Tapper' }, event: { type: 'stepEnd' }, block: 'youWin', args: { text: 'You made it! 🏆' } },
    ]),
  ],
};

// ============================================================
// Every genre
// ============================================================
/** ⚡ Every genre, in the order ⚡ Quick Create offers them. */
export const GENRES: GenreDef[] = [platformerGenre, adventureGenre, shooterGenre, collectGenre, towerGenre, antGenre, flappyGenre, mergeGenre, idleGenre];

/** A genre by its id (null: none). */
export function genreById(id: string): GenreDef | null {
  return GENRES.find((g) => g.id === id) ?? null;
}
