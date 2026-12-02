// samples/features.ts
// ------------------------------------------------------------
// 🧪 FEATURE DEMOS: one short room for each of PocketForge's newer features,
// all made of BLOCKS (open any object's events to see how; nothing hidden in
// code). Tap ➡️ for the next room. The line at the top says what to try.
//   1 🔊 sounds & music   2 ⏰ alarms & ✨ particles   3 🛤 paths
//   4 🧩 parent objects   5 🧱 tiles & 🎥 camera (a platformer)
//   6 🧊 a 3D room with ⛰ terrain   7 📋 lists & 🎲 random tables   8 🧩 shapes   9 🔲 grids   10 🎯 aiming
//   11 📊 bars, text and panels   12 🖼 UI made in the UI tool   13 🛒 a shop, settings and templates
//   14 🎒 items, ⚗️ merging and crafting, 💰 currencies   15 ⏲ timers & 🔀 state machines   16 💬 a story
// (➡️ and 🔄 are 📌 on the screen: the camera doesn't carry them away)
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef, Project, Room } from '../types';
import { blankProject, uid } from '../sample';
import { presetWav } from '../sound';
import { BLOCK_MAP, defaultArgs } from '../blocks';

const b = (block: string, args: Record<string, string | number> = {}): Action => ({ block, args });
/** A block with its own starting settings, and these changed. */
const bd = (block: string, args: Record<string, string | number> = {}): Action => ({ block, args: { ...defaultArgs(BLOCK_MAP[block], 'Hero'), ...args } });
const ev = (type: string, actions: Action[], param?: string): EventDef => ({ type, actions, ...(param !== undefined ? { param } : {}) });
const emoji = (id: string, name: string, e: string, size: number, events: EventDef[], extra: Partial<ObjectDef> = {}): ObjectDef =>
  ({ id, name, sprite: { shape: 'emoji', emoji: e, color: '#ffffff', w: size, h: size }, events, ...extra });
const at = (objectId: string, x: number, y: number) => ({ id: uid(), objectId, x, y });

export function featureDemos(): Project {
  const p = blankProject('PocketForge feature demos');
  p.settings.background = '#26313a';
  p.settings.showScore = false;
  // 📋 a list to keep things in, and 🎲 a random table to summon from (Game tab)
  // ⭐ a UI template: a health bar with its number, placed on every beetle (each with its own hp)
  p.uiTemplates = [{ id: 'tpl-health', name: 'Health bar', inputs: ['value', 'max'], w: 60, h: 22, nodes: [
    { id: 'hb-bar', name: 'Bar', kind: 'bar', space: 'room', x: 0, y: 12, w: 60, h: 9, value: 'value', max: 'max', bar: { kind: 'pill', colour: '#ff8a3d', back: '#1b1d22', lowAt: 0.3, lowColour: '#e24b4a', trail: true } },
    { id: 'hb-text', name: 'Number', kind: 'text', space: 'room', x: 0, y: 0, w: 60, h: 12, text: '{value}/{max}', size: 11, font: 'rounded', align: 'center', valign: 'middle' },
  ] }];
  // 🎒 item types, ⚗️ recipes, 💰 currencies (room 14)
  p.currencies = [{ id: 'cur-food', name: 'food', icon: '🍖', start: 30, max: 999 }, { id: 'cur-exp', name: 'exp', icon: '⭐', start: 0 }];
  p.items = [
    { id: 'it-ant', name: 'Ant', icon: '🐜', next: 'Beetle', tags: ['bug'], stats: { attack: 1 }, price: { food: 5 }, sell: { food: 2 } },
    { id: 'it-beetle', name: 'Beetle', icon: '🪲', next: 'Scorpion', tags: ['bug'], stats: { attack: 3 }, sell: { food: 6 } },
    { id: 'it-scorpion', name: 'Scorpion', icon: '🦂', tags: ['bug'], stats: { attack: 8 }, sell: { food: 20 } },
    { id: 'it-stick', name: 'Stick', icon: '🪵', tags: ['wood'], price: { food: 2 }, sell: { food: 1 } },
    { id: 'it-leaf', name: 'Leaf', icon: '🍃', tags: ['food'], price: { food: 1 }, sell: { food: 1 } },
    { id: 'it-torch', name: 'Torch', icon: '🔥', tags: ['tool'], stats: { attack: 2 }, sell: { food: 4 } },
    { id: 'it-sword', name: 'Sword', icon: '⚔️', tags: ['weapon'], stats: { attack: 5 }, sell: { food: 12 } },
  ];
  p.recipes = [
    { id: 'rc-torch', name: 'Torch', merge: true, inputs: [{ item: 'Stick', count: 1 }, { item: 'Leaf', count: 1 }], output: 'Torch' },
    { id: 'rc-sword', name: 'Sword', inputs: [{ item: 'Stick', count: 2 }, { item: '#bug', count: 1 }], output: 'Sword' },
  ];
  p.globals = [{ name: 'bag', value: ['🐜'] }, { name: 'picked', value: '' }, { name: 'ants', value: 0 }, { name: 'piece', value: 'XX/X.' }, { name: 'coins', value: 40 }, { name: 'shopItems', value: ['🍖 10', '🛡️ 25', '⚔️ 40', '🧪 15', '🪶 5', '👑 90', '🥚 20', '🍄 8'] }, { name: 'volume', value: 70 }, { name: 'music', value: true }, { name: 'level', value: 'Normal' }, { name: 'inv', value: ['Ant', 'Ant', 'Stick', 'Stick', 'Leaf'] }, { name: 'chosen', value: '' }];
  p.tables = [{ id: uid(), name: 'Pieces', rows: [
    { value: 'Ant piece', weight: 40 }, { value: 'Bite piece', weight: 25 }, { value: 'Acid piece', weight: 20 }, { value: 'Leaf piece', weight: 15 },
  ] }, { id: uid(), name: 'Summon', rows: [
    { value: '🐜', weight: 50 }, { value: '🗡', weight: 25 }, { value: '🧪', weight: 15 }, { value: '🧱', weight: 8 }, { value: '👑', weight: 2 },
  ] }];
  p.assets = [
    { id: 'snd-coin', name: 'Coin', mime: 'audio/wav', dataUrl: presetWav('coin') },
    { id: 'snd-pop', name: 'Pop', mime: 'audio/wav', dataUrl: presetWav('pop') },
    { id: 'snd-win', name: 'Win', mime: 'audio/wav', dataUrl: presetWav('win') },
    { id: 'snd-jump', name: 'Jump', mime: 'audio/wav', dataUrl: presetWav('jump') },
    { id: 'snd-hit', name: 'Hit', mime: 'audio/wav', dataUrl: presetWav('hit') },
  ];
  p.tiles = [
    { id: 't-grass', name: 'Grass', color: '#4f9a3c', solid: true },
    { id: 't-dirt', name: 'Dirt', color: '#7a5634', solid: true },
    { id: 't-brick', name: 'Bricks', emoji: '🧱', solid: true },
    { id: 't-flower', name: 'Flower', emoji: '🌼' },
    { id: 't-ramp', name: 'Ramp', color: '#c9a46b', solid: true, ramp: 'right', height: 1 },
    { id: 't-deck', name: 'Deck', color: '#8d6e63', solid: true, height: 1 },
    { id: 't-step', name: 'Step', color: '#bcaaa4', solid: true, height: 0.25 },
  ];

  p.objects = [
    // ---- in every room: ➡️ next (its first event writes the room's name at the top) ----
    emoji('next', 'Next', '➡️', 44, [
      ev('roomStart', [b('setHud', { text: '{room}' })]),
      ev('tapSelf', [b('playSound', { sound: 'Pop', volume: 100, pitch: 1, loop: '' }), b('nextRoom', { how: '' })]),
    ], { gui: true }),
    emoji('again', 'Again', '↩️', 44, [
      ev('roomStart', [b('setHud', { text: '{room}' })]),
      ev('tapSelf', [b('gotoRoom', { room: '1 · 🔊 Sounds: tap 🔔 for a coin, 🎵 for music, 🔇 to stop it', how: 'iris' })]),
    ], { gui: true }),
    // ---- 1 🔊 sounds ----
    emoji('bell', 'Bell', '🔔', 64, [ev('tapSelf', [b('playSound', { sound: 'Coin', volume: 100, pitch: 1, loop: '' }), b('burst', { kind: 'stars', emoji: '', count: '', where: '' })])]),
    emoji('tune', 'Tune', '🎵', 64, [ev('tapSelf', [b('playMusic', { sound: 'Win', fade: 0.5, volume: 60 }), b('burst', { kind: 'emoji', emoji: '🎶', count: 6, where: '' })])]),
    emoji('hush', 'Hush', '🔇', 64, [ev('tapSelf', [b('stopMusic', { fade: 1 })])]),
    // ---- 2 ⏰ alarms & ✨ particles ----
    emoji('fountain', 'Fountain', '⛲', 80, [
      ev('create', [b('setAlarm', { n: '0', seconds: 1 })]),
      ev('alarm', [b('burst', { kind: 'confetti', emoji: '', count: '', where: '' }), b('setAlarm', { n: '0', seconds: 1 })], '0'),
      ev('atTime', [b('message', { text: '3 seconds in! (⏳ Once, … after it’s made)', seconds: 2 })], '3'),
      ev('tapSelf', [b('burst', { kind: 'explosion', emoji: '', count: '', where: '' }), b('playSound', { sound: 'Hit', volume: 100, pitch: 1, loop: '' }), b('cameraShake', { strength: 10, seconds: 0.4 })]),
    ]),
    // ---- 3 🛤 paths ----
    emoji('bee', 'Bee', '🐝', 44, [
      ev('create', [b('followPath', { path: 'Flower loop', speed: 2.5, mode: 'back' })]),
      ev('step', [b('flipToMove')]),
      ev('pathEnd', [b('burst', { kind: 'hearts', emoji: '', count: '', where: '' }), b('playSound', { sound: 'Pop', volume: 80, pitch: 1.3, loop: '' })], ''),
    ], { sprite: { shape: 'emoji', emoji: '🐝', color: '#fff', w: 44, h: 44, facing: 180 } }),
    // ---- 4 🧩 parents: Enemy's events and "touching Enemy" are its children's too ----
    emoji('enemy', 'Enemy', '👾', 40, [
      ev('create', [b('setSpeed', { h: 'random(-2, 2)', v: 'random(-2, 2)' })]),
      ev('step', [b('bounceEdges')]),
    ]),
    emoji('ladybug', 'Ladybug', '🐞', 40, [], { parent: 'enemy' }),
    emoji('cricket', 'Cricket', '🦗', 40, [], { parent: 'enemy' }),
    emoji('frog', 'Frog', '🐸', 52, [
      ev('step', [b('joySpeed', { speed: 4, how: 'all' }), b('flipToMove')]),
      ev('collision', [b('destroyOther'), b('burst', { kind: 'sparks', emoji: '', count: '', where: 'other' }), b('playSound', { sound: 'Coin', volume: 100, pitch: 1, loop: '' })], 'Enemy'),
    ], { sprite: { shape: 'emoji', emoji: '🐸', color: '#fff', w: 52, h: 52 } }),
    // ---- 5 🧱 tiles & 🎥 camera: a platformer ----
    emoji('hopper', 'Hopper', '🐸', 40, [
      ev('create', [b('gravity', { g: 0.5 })]),
      ev('step', [b('joySpeed', { speed: 3.5, how: 'side' }), b('flipToMove')]),
      ev('tapScreen', [b('jump2d', { power: 10 }), b('playSound', { sound: 'Jump', volume: 70, pitch: 1, loop: '' })]),
      ev('collision', [b('destroyOther'), b('burst', { kind: 'stars', emoji: '', count: '', where: 'other' }), b('playSound', { sound: 'Coin', volume: 100, pitch: 1, loop: '' })], 'Star'),
    ], { solidTiles: true }),
    emoji('star', 'Star', '⭐', 32, []),
    // ---- 6 🧊 3D with ⛰ terrain ----
    emoji('walker', 'Walker', '🐸', 40, [
      ev('step', [b('joySpeed', { speed: 3, how: 'all' }), b('flipToMove')]),
      ev('tapScreen', [b('jump3d', { power: 9 }), b('playSound', { sound: 'Jump', volume: 70, pitch: 1, loop: '' })]),
    ], { solidTiles: true }),
    emoji('turn', 'Turn camera', '🔄', 44, [ev('tapSelf', [b('turnCamera3d', { deg: 45, pitch: '' })])], { gui: true }),
    emoji('tree', 'Tree', '🌳', 70, []),
    // ---- 7 💬 a story ----
    // ---- 7 📋 lists & 🎲 random tables: a summon that picks by weight into a bag (a list) ----
    emoji('gift', 'Summon', '🎁', 64, [
      ev('tapSelf', [
        b('tablePickToList', { table: 'Summon', list: 'bag' }),
        b('playSound', { sound: 'Pop', volume: 100, pitch: 1, loop: '' }),
        b('burst', { kind: 'stars', emoji: '', count: 8, where: '' }),
      ]),
    ]),
    emoji('shuffleBtn', 'Shuffle', '🔀', 56, [ev('tapSelf', [b('listShuffle', { list: 'bag' })])]),
    emoji('sortBtn', 'Sort', '🔤', 56, [ev('tapSelf', [b('listSort', { list: 'bag', order: 'up' })])]),
    emoji('useBtn', 'Use one', '🧺', 56, [
      ev('tapSelf', [
        b('listPick', { list: 'bag', into: 'picked', take: 'take' }),
        b('message', { text: 'Used {picked}', seconds: 1.2 }),
      ]),
    ]),
    emoji('countBtn', 'Count ants', '🔢', 56, [
      ev('tapSelf', [
        b('setGlobal', { name: 'ants', value: 0 }),
        b('forEach', { list: 'bag', item: 'item' }),
        b('ifThen', { what: 'item', op: '==', value: '"🐜"' }),
        b('addGlobal', { name: 'ants', amount: 1 }),
        b('endIf', {}),
        b('endForEach', {}),
        b('message', { text: '{ants} ants in the bag', seconds: 1.5 }),
      ]),
    ]),
    emoji('luckBtn', 'Lucky', '🍀', 56, [
      // a 🍀 makes the queen much likelier (a weight changed while playing)
      ev('tapSelf', [b('tableWeight', { table: 'Summon', value: '👑', weight: 30 }), b('message', { text: '🍀 Queens are likelier now!', seconds: 1.5 })]),
    ]),
    emoji('bagShow', 'Bag line', '📋', 1, [
      ev('create', [b('code', { code: '// (only here to keep the line at the top up to date)\nself.visible = false;\n' })]),
      ev('step', [b('setHud', { text: '7 📋 Bag: {bag}' })]),
    ]),
    // ---- 8 🧩 shapes: a piece drawn by a Draw event, picked at random, turned and flipped ----
    { id: 'board', name: 'Piece board', sprite: { shape: 'rect', color: '#00000000', w: 200, h: 200 }, events: [
      ev('create', [b('shapeRandom', { names: '', into: 'piece' })]),
      ev('step', [b('setHud', { text: '8 🧩 Shape: {piece}' })]),
      ev('draw', [b('drawShape', { shape: '{piece}', x: 'self.x', y: 'self.y', cell: 40, color: '#ffcc33' })]),
    ] },
    emoji('newShape', 'New shape', '🎲', 56, [ev('tapSelf', [b('shapeRandom', { names: '', into: 'piece' }), b('playSound', { sound: 'Pop', volume: 100, pitch: 1, loop: '' })])]),
    emoji('turnShape', 'Turn shape', '🔃', 56, [ev('tapSelf', [b('shapeTurn', { var: 'piece', dir: '1' })])]),
    emoji('flipShape', 'Flip shape', '🪞', 56, [ev('tapSelf', [b('shapeFlip', { var: 'piece', axis: 'x' })])]),
    emoji('bigShape', 'Big ones only', '🐘', 56, [ev('tapSelf', [
      // a new random shape, and a message only when it has 4 cells or more
      b('shapeRandom', { names: '', into: 'piece' }),
      b('ifShapeCells', { var: 'piece', cmp: '>=', n: 4 }),
      b('message', { text: 'A big one: {piece}', seconds: 1.2 }),
    ])]),
    // ---- 9 🔲 grids: a bag board and a holding strip; pieces summoned by a random table, dragged, turned, merged, sold ----
    { id: 'bagBoard', name: 'Bag', sprite: { shape: 'rect', color: '#4f6383', w: 240, h: 192 }, grid: { cols: 5, rows: 4, cell: 48, cells: 'XXXXL/XXXXL/XXXXX/.XXX.', tapTurn: true }, events: [
      ev('cellTapped', [
        b('ifCellIs', { col: 'game.cell.col', row: 'game.cell.row', board: '', state: 'locked' }),
        b('gridSetCell', { col: 'game.cell.col', row: 'game.cell.row', board: '', state: 'open' }),
        b('playSound', { sound: 'Coin', volume: 100, pitch: 1, loop: '' }),
        b('message', { text: '🔓 Unlocked!', seconds: 1 }),
      ]),
      ev('piecePlaced', [b('playSound', { sound: 'Pop', volume: 70, pitch: 1.2, loop: '' })]),
    ] },
    { id: 'holdBoard', name: 'Hold', sprite: { shape: 'rect', color: '#33405a', w: 240, h: 96 }, grid: { cols: 5, rows: 2, cell: 48, tapTurn: true }, events: [] },
    { ...emoji('antPiece', 'Ant piece', '🐜', 54, [
      // dropped on another ant piece: the two become one, a level up (an Item type does this by itself: next)
      ev('droppedOnPiece', [
        b('ifThen', { what: 'other.name', op: '==', value: 'self.name' }),
        b('destroyOther', {}),
        b('addVar', { name: 'level', amount: 1 }),
        b('burst', { kind: 'stars', emoji: '', count: 8, where: '' }),
        b('message', { text: 'Merged! Level {level}', seconds: 1.2 }),
        b('endIf', {}),
      ]),
      ev('draw', [b('drawText', { text: 'Lv {level}', x: 'self.x + 4', y: 'self.y + 2', color: '#ffffff', size: 12 })]),
    ]), pieceShape: '1x2', vars: [{ name: 'level', value: 1 }], sprite: { shape: 'emoji', emoji: '🐜', color: '#7cc6f0', w: 54, h: 54 } },
    { ...emoji('bitePiece', 'Bite piece', '🗡', 54, []), pieceShape: '2x1', sprite: { shape: 'emoji', emoji: '🗡', color: '#6fd36f', w: 54, h: 54 } },
    { ...emoji('acidPiece', 'Acid piece', '🧪', 54, []), pieceShape: 'small L', sprite: { shape: 'emoji', emoji: '🧪', color: '#a6e36f', w: 54, h: 54 } },
    { ...emoji('leafPiece', 'Leaf piece', '🍃', 54, []), pieceShape: '1x1', sprite: { shape: 'emoji', emoji: '🍃', color: '#c9e36f', w: 54, h: 54 } },
    emoji('summonPiece', 'Summon piece', '🎁', 64, [ev('tapSelf', [b('gridSpawnFrom', { table: 'Pieces', board: 'Hold', where: 'first', full: 'The holding strip is full!' })])]),
    emoji('trash', 'Trash', '🗑', 64, [
      ev('pieceDroppedOn', [b('destroyOther', {}), b('addScore', { amount: 2 }), b('playSound', { sound: 'Coin', volume: 100, pitch: 1, loop: '' }), b('message', { text: 'Sold! 🪙 {score}', seconds: 1 })]),
    ]),
    emoji('gridLine', 'Grid line', '🔲', 1, [
      ev('create', [b('code', { code: '// (only here to keep the line at the top up to date)\nself.visible = false;\n' })]),
      ev('step', [b('setHud', { text: '9 🔲 🎁 summon · drag · tap to turn · tap 🔒 · 🗑 sells' })]),
    ]),
    // ---- 10 🎯 aiming: a turret follows the finger and shoots on a tap; a tower aims at the nearest bug in range ----
    { ...emoji('turret', 'Turret', '➡️', 56, [
      ev('step', [b('aimFinger', { turn: 0, when: 'last', smooth: 15 })]),
      ev('tapScreen', [b('shootForward', { object: 'Bullet', speed: 9, spread: 0, ahead: 30 }), b('playSound', { sound: 'Pop', volume: 60, pitch: 1.4, loop: '' })]),
    ]), sprite: { shape: 'emoji', emoji: '➡️', color: '#ffffff', w: 56, h: 56, facing: 0 } },
    { ...emoji('tower', 'Tower', '➡️', 48, [
      ev('step', [b('aimNearest', { object: 'Bug', turn: 5, range: 230, smooth: 0 })]),
      ev('timer', [b('ifAimed', { target: 'Bug', deg: 12, range: 230 }), b('shootForward', { object: 'Bullet', speed: 8, spread: 4, ahead: 24 })], '0.6'),
      // 🖌 its range, a ring round it
      ev('draw', [b('drawCircle', { x: 'self.cx', y: 'self.cy', r: 230, color: 'rgba(255,255,255,0.25)', fill: 'no' })]),
    ]), sprite: { shape: 'emoji', emoji: '➡️', color: '#ffcc66', w: 48, h: 48, facing: 0 } },
    emoji('bullet', 'Bullet', '🔸', 16, [
      ev('collision', [b('destroyOther', {}), b('destroySelf', {}), b('burst', { kind: 'sparks', emoji: '', count: 10, where: '' }), b('addScore', { amount: 1 })], 'Bug'),
      ev('offscreen', [b('destroySelf', {})]),
    ]),
    emoji('bug', 'Bug', '🐞', 36, [
      ev('create', [b('setSpeed', { h: -1.2, v: 0 })]),
      ev('offscreen', [b('destroySelf', {})]),
    ], { sprite: { shape: 'emoji', emoji: '🐞', color: '#ffffff', w: 36, h: 36, facing: 90 }, faceMove: 'upright' } as Partial<ObjectDef>), // (🧭 head first, the way it crawls)
    emoji('bugMaker', 'Bug maker', '🐞', 1, [
      ev('create', [b('code', { code: '// (unseen: it only makes bugs)\nself.visible = false;\n' })]),
      ev('timer', [b('capCopies', { n: 8, object: 'Bug' }), b('spawn', { object: 'Bug', x: 'game.width - 10', y: 'random(30, game.height - 70)' })], '1.2'),
      ev('step', [b('setHud', { text: '10 🎯 Turret: tap to shoot · Tower: aims itself · 🐞 {score}' })]),
    ]),
    // ---- 11 📊 bars, text and panels: a hero that gets hurt (tap it to heal), drawn every way there is ----
    { ...emoji('hero', 'Hero', '🐜', 64, [
      ev('timer', [b('code', { code: '// ouch: hurt a bit every so often (tap the ant to heal)\nhp = Math.max(0, hp - irandom(6, 22));\nif (hp <= 0) hp = maxHp;\ngame.score += 10;\n' }), b('flash', {})], '1.4'),
      ev('tapSelf', [b('code', { code: 'hp = maxHp;\n' }), b('burst', { kind: 'hearts', emoji: '', count: '', where: '' })]),
      ev('step', [b('code', { code: '// stamina goes round and round\nstamina = (stamina + 30 * dt) % 101;\n' })]),
      // 🖌 in the room: a pill bar over it, with a lag trail
      ev('draw', [bd('drawMeter', { style: 'pill', value: 'hp', max: 'maxHp', where: 'over', w: 64, h: 9 })]),
      // 🖼 on the screen, pinned: a panel with a name and hearts top left, a ring top right, the score under it,
      //    a half ring bottom middle, a potion bottom right, a 🧩 shape bottom left
      ev('drawGui', [
        bd('drawPanel', { pin: 'tl', x: 8, y: 8, w: 190, h: 74 }),
        bd('drawTextBox', { text: '🐜 Hero  {hp}/{maxHp}', pin: 'tl', x: 20, y: 16, size: 17, font: 'rounded' }),
        bd('drawMeter', { style: 'segments', value: 'hp', max: 'maxHp', where: 'pin', pin: 'tl', x: 20, y: 44, w: 150, h: 26, count: 5, icon: '❤️', trail: 'no' }),
        bd('drawMeter', { style: 'ring', value: 'stamina', max: 100, where: 'pin', pin: 'tr', x: 14, y: 58, w: 66, h: 66, color: '#4fc3f7', label: 'pct', gap: 70, trail: 'no' }),
        bd('drawTextBox', { text: 'Score {score}', pin: 'tr', x: 14, y: 132, size: 18, color: '#ffd54a' }),
        bd('drawMeter', { style: 'half', value: 'hp', max: 'maxHp', where: 'pin', pin: 'bc', x: 0, y: 10, w: 130, h: 70, color: '#ff8a3d', label: 'value' }),
        bd('drawMeter', { style: 'icon', value: 'hp', max: 'maxHp', where: 'pin', pin: 'br', x: 64, y: 14, w: 48, h: 48, icon: '🧪', trail: 'no' }),
        bd('drawMeter', { style: 'shape', value: 'stamina', max: 100, where: 'pin', pin: 'bl', x: 14, y: 14, w: 66, h: 44, icon: 'XXX/.X.', color: '#9b8cff', trail: 'no' }),
      ]),
    ]), vars: [{ name: 'hp', value: 100 }, { name: 'maxHp', value: 100 }, { name: 'stamina', value: 0 }] },
    // ---- 12 🖼 UI made in the UI tool (no draw blocks at all): each slime's own bar and name, the room's coin panel
    //      pinned top left, and a ⏸ panel that the button shows and hides ----
    { ...emoji('slime', 'Slime', '🟢', 46, [
      ev('timer', [b('code', { code: 'hp = Math.max(0, hp - irandom(3, 12));\nif (hp <= 0) { hp = maxHp; game.vars.coins += 5; }\n' })], '0.8'),
    ]), vars: [{ name: 'hp', value: 60, random: { min: 20, max: 100, whole: true } } as any, { name: 'maxHp', value: 100 }],
      ui: [
        { id: 'slime-bar', name: 'Health', kind: 'bar', space: 'follow', x: 0, y: -2, w: 52, h: 8, value: 'hp', max: 'maxHp', bar: { kind: 'pill', colour: '#3ecf5a', back: '#1b1d22', lowAt: 0.3, lowColour: '#e24b4a', trail: true }, preview: 0.7 },
        { id: 'slime-name', name: 'Name', kind: 'text', space: 'follow', x: 0, y: -12, w: 80, h: 16, text: 'Slime {hp}', size: 13, font: 'rounded', align: 'center', valign: 'middle' },
      ] },
    { ...emoji('pauseBtn', 'Pause button', '⏸️', 48, [ev('tapSelf', [b('uiShow', { how: 'toggle', name: 'Paused', whose: 'room' })])]), gui: true },
    // ---- 13 🛒 a shop (a list repeated in a scroll box; the game waits while it shows), ⚙️ settings (a slider, a
    //      checkbox, a dropdown) and a ⭐ template health bar on each beetle -- all from the UI tool ----
    { ...emoji('beetle', 'Beetle', '🪲', 48, [
      ev('timer', [b('code', { code: 'hp = hp <= 10 ? maxHp : hp - irandom(4, 14);\n' })], '0.7'),
    ]), vars: [{ name: 'hp', value: 80, random: { min: 30, max: 120, whole: true } } as any, { name: 'maxHp', value: 120 }],
      ui: [{ id: 'beetle-hp', name: 'Health', kind: 'use', space: 'follow', x: 0, y: 0, w: 60, h: 22, template: 'tpl-health', inputs: { value: 'hp', max: 'maxHp' } }] },
    { ...emoji('shopBtn', 'Shop button', '🛒', 48, [ev('tapSelf', [b('uiShow', { how: 'toggle', name: 'Shop', whose: 'room' })])]), gui: true },
    emoji('shopEvents', 'Shop events', '⚡', 8, [
      ev('create', [b('code', { code: 'self.visible = false;\n' })]),
      ev('uiRelease', [b('code', { code: '// a slot tapped: game.uiItem is its item ("🍖 10")\nconst [what, price] = String(game.uiItem).split(\' \');\nif (coins >= Number(price)) { coins -= Number(price); game.message(`Bought ${what}!`, 1); }\nelse game.message(`Not enough coins for ${what}`, 1);\n' })], 'Slot'),
      ev('uiRelease', [b('uiShow', { how: 'hide', name: 'Shop', whose: 'room' })], 'Close'),
      ev('uiChange', [b('setVolume', { volume: 'volume' })], 'Volume'),
    ]),
    // ---- 14 🎒 items: a bag of item names shown by the UI, buy, merge, craft, sell -- with food and EXP ----
    emoji('workshop', 'Workshop', '⚒️', 8, [
      ev('create', [b('code', { code: 'self.visible = false;\n' })]),
      ev('uiRelease', [b('code', { code: '// a slot tapped: choose it\nchosen = game.uiIndex;\n' })], 'Inv slot'),
      ev('uiRelease', [b('buyItem', { item: '"Ant"', list: 'inv' })], 'Buy ant'),
      ev('uiRelease', [b('code', { code: '// merge the first two items that merge (two ants → a beetle, a stick and a leaf → a torch)\nfor (let i = 0; i < inv.length; i++) for (let j = i + 1; j < inv.length; j++) {\n  const made = game.mergeOf(inv[i], inv[j]);\n  if (made) { inv.splice(j, 1); inv[i] = made; game.earn("exp", 5); game.message(`⚗️ ${game.itemIcon(made)} ${made}!`, 1); return; }\n}\ngame.message("Nothing merges", 1);\n' })], 'Merge'),
      ev('uiRelease', [b('code', { code: '// a sword needs 2 sticks and any bug (#bug)\nif (!game.canCraft("Sword", inv)) return game.message("⚔️ needs 2 🪵 and a bug", 1);\n' }), b('craftList', { recipe: 'Sword', list: 'inv', fail: 'stop' }), b('earn', { amount: 10, currency: 'exp' }), b('message', { text: '⚔️ Sword made!', seconds: 1 })], 'Craft'),
      ev('uiRelease', [b('code', { code: '// sell the chosen one\nif (chosen === "" || chosen >= inv.length) return game.message("Tap an item first", 1);\ngame.sell(inv[chosen], inv);\nchosen = "";\n' })], 'Sell'),
    ]),
    // ---- 15 ⏲ timers and 🔀 state machines: an egg on the game's ⏳ offline timer (it goes on while the game is closed;
    //      tap: pause / resume), and each bug that hatches going idle → walk → eat → idle ----
    emoji('egg', 'Egg', '🥚', 64, [
      ev('create', [bd('ifTimer', { name: 'Hatch', state: 'idle', whose: 'game' }), bd('timerStart', { name: 'Hatch', seconds: 6, repeat: 'repeat', whose: 'game', offline: 'yes' })]),
      ev('tapSelf', [b('code', { code: "// tap: pause or go on\nconst t = game.timer('Hatch');\nif (t.running) t.pause(); else t.resume();\n" })]),
      ev('timerDone', [
        // (it repeats by itself: started with "it starts again")
        b('capCopies', { n: 6, object: 'Grub' }),
        b('spawn', { object: 'Grub', x: 'self.x + 8', y: 'self.y + 8' }),
        b('burst', { kind: 'sparks', emoji: '', count: '', where: '' }),
      ], 'Hatch'),
      ev('draw', [bd('drawMeter', { style: 'pill', value: "game.timer('Hatch').progress", max: 1, where: 'over', w: 70, h: 10, color: '#ffd54a', trail: 'no', label: 'none' })]),
      ev('step', [b('setHud', { text: '15 ⏲ Egg hatches every 6 s (tap: pause) · 🔀 grub: idle → walk → eat' })]),
    ]),
    emoji('grub', 'Grub', '🐛', 40, [
      ev('create', [bd('setState', { state: 'idle' })]),
      ev('stateEnter', [b('setSpeed', { h: 0, v: 0 }), b('setEmoji', { emoji: '🐛' })], 'idle'),
      ev('stateStep', [bd('ifState', { state: 'idle', for: 1.5 }), bd('setState', { state: 'walk' })], 'idle'),
      ev('stateEnter', [b('setSpeed', { h: 'random(-2.5, 2.5)', v: 'random(-1.5, 1.5)' })], 'walk'),
      ev('stateStep', [bd('ifState', { state: 'walk', for: 2 }), bd('setState', { state: 'eat' })], 'walk'),
      ev('stateEnter', [b('setSpeed', { h: 0, v: 0 }), b('setEmoji', { emoji: '😋' })], 'eat'),
      ev('stateStep', [bd('ifState', { state: 'eat', for: 1 }), bd('setState', { state: 'idle' })], 'eat'),
      ev('stateExit', [b('burst', { kind: 'hearts', emoji: '', count: '', where: '' })], 'eat'),
      ev('draw', [b('code', { code: "// its state over it\ndraw.text('🔀 ' + self.state, self.cx, self.y - 4, { size: 14, colour: '#ffffff', font: 'rounded', align: 'center', valign: 'bottom' });\n" })]),
      ev('offscreen', [bd('setState', { state: 'idle' }), b('code', { code: 'self.x = game.width / 2; self.y = game.height / 2;\n' })]),
    ]),
    emoji('talk', 'Talk', '💬', 64, [
      ev('tapSelf', [b('playStory', { story: 'Hello' })]),
      ev('storyEnd', [b('message', { text: 'The end! ↩️ starts again', seconds: 2.5 }), b('burst', { kind: 'confetti', emoji: '', count: '', where: '' })], 'Hello'),
    ]),
  ];

  p.stories = [{
    id: uid(), name: 'Hello',
    lines: [
      { speaker: 'Frog', text: 'Hi! I’m a story line: a name and the text typing out. A picture or a live 3D character can sit beside it.', colour: '#8fd16a' },
      { speaker: 'Bee', text: 'Tap to go on. A line can show an image, or a live 3D character close up.', colour: '#ffd166', side: 'right' },
      { speaker: 'Frog', text: 'Make your own in the Game tab › 💬 Stories, and play it with the Play story block.', colour: '#8fd16a' },
    ],
  }];

  // ---- the rooms ----
  const rooms: Room[] = [];
  const room = (name: string, scene: ReturnType<typeof at>[], extra: Partial<Room> = {}): Room => ({ id: uid(), name, scene: [at('next', 744, 344), ...scene], ...extra });

  rooms.push(room('1 · 🔊 Sounds: tap 🔔 for a coin, 🎵 for music, 🔇 to stop it', [at('bell', 200, 170), at('tune', 368, 170), at('hush', 536, 170)], { background: '#2b3550' }));
  rooms.push(room('2 ⏰ Alarm + ✨ particles — tap ⛲', [at('fountain', 360, 200)], { background: '#1f3b44' }));
  rooms.push(room('3 🛤 A bee on a path', [at('bee', 140, 300)], {
    background: '#355e3b',
    paths: [{ id: uid(), name: 'Flower loop', points: [{ x: 160, y: 320 }, { x: 260, y: 140 }, { x: 400, y: 260 }, { x: 540, y: 120 }, { x: 650, y: 300 }] }],
    tiles: { size: 40, cells: { '4,3': 't-flower', '6,6': 't-flower', '10,6': 't-flower', '13,2': 't-flower', '16,7': 't-flower' } },
  }));
  rooms.push(room('4 🧩 Parents — 🐸 eats any Enemy', [at('frog', 380, 300), at('enemy', 120, 80), at('ladybug', 300, 120), at('ladybug', 600, 220), at('cricket', 500, 80), at('cricket', 200, 260)], { background: '#2f4a2a' }));

  // 5: a wide room, a floor, platforms and stars; the camera follows
  const cells: Record<string, string> = {};
  for (let cx = 0; cx < 60; cx++) { cells[`${cx},8`] = 't-grass'; cells[`${cx},9`] = 't-dirt'; }
  for (const [x0, y, n] of [[8, 5, 3], [14, 3, 3], [22, 6, 4], [30, 4, 3], [38, 5, 4], [46, 3, 3]] as const) for (let i = 0; i < n; i++) cells[`${x0 + i},${y}`] = 't-brick';
  for (let cy = 5; cy < 8; cy++) cells[`52,${cy}`] = 't-brick';
  rooms.push(room('5 🧱 Tiles + 🎥 camera — ⬅➡, tap: jump', [
    at('hopper', 60, 260), ...[[9, 4], [15, 2], [23, 5], [31, 3], [39, 4], [47, 2]].map(([cx, cy]) => at('star', cx * 40 + 4, cy * 40 + 4)),
  ], { background: '#8cc6ec', width: 2400, camera: { follow: 'Hopper', smooth: 0.8 }, tiles: { size: 40, cells } }));

  // 6: a 3D room: terrain hills and a lake, a step, a ramp onto a deck, trees
  const h: Record<string, number> = {}, g: Record<string, string> = {};
  for (let gy = 0; gy <= 20; gy++) for (let gx = 0; gx <= 30; gx++) {
    const hill = 70 * Math.exp(-((gx - 22) ** 2 + (gy - 5) ** 2) / 10) + 40 * Math.exp(-((gx - 5) ** 2 + (gy - 15) ** 2) / 8);
    const lake = -30 * Math.exp(-((gx - 12) ** 2 + (gy - 14) ** 2) / 6);
    const v = Math.round((hill + lake) * 10) / 10;
    if (Math.abs(v) > 0.5) h[`${gx},${gy}`] = v;
  }
  for (let cy = 0; cy < 20; cy++) for (let cx = 0; cx < 30; cx++) {
    const d = Math.hypot(cx - 12, cy - 14);
    g[`${cx},${cy}`] = d < 3 ? 'water' : d < 4 ? 'sand' : (cx + cy) % 7 === 0 ? 'meadow' : Math.hypot(cx - 22, cy - 5) < 2.5 ? 'rock' : 'grass';
  }
  const cells3: Record<string, string> = { '4,6': 't-step', '4,7': 't-step', '6,6': 't-ramp', '6,7': 't-ramp' };
  for (let cy = 6; cy < 8; cy++) for (let cx = 7; cx < 10; cx++) cells3[`${cx},${cy}`] = 't-deck';
  rooms.push(room('6 🧊 3D + ⛰ terrain — walk, tap: jump, 🔄', [
    at('walker', 80, 260), at('turn', 680, 344), at('tree', 600, 80), at('tree', 820, 300), at('tree', 200, 120), at('tree', 1000, 600),
  ], {
    background: '#5f9e48', width: 1200, height: 800,
    camera: { follow: 'Walker', smooth: 0.8 },
    view3d: { on: true, pitch: 38, distance: 520 },
    terrain: { size: 40, h, p: g },
    tiles: { size: 40, cells: cells3 },
  }));
  rooms.push(room('7 📋 Lists + 🎲 tables — 🎁 summon, 🔀 🔤 🧺 🔢 🍀', [
    at('gift', 368, 90), at('shuffleBtn', 140, 230), at('sortBtn', 250, 230), at('useBtn', 360, 230), at('countBtn', 470, 230), at('luckBtn', 580, 230), at('bagShow', 0, 0),
  ], { background: '#4a3a22' }));
  rooms.push(room('8 🧩 Shapes — 🎲 new, 🔃 turn, 🪞 flip, 🐘 big', [
    at('board', 300, 70), at('newShape', 600, 70), at('turnShape', 600, 150), at('flipShape', 600, 230), at('bigShape', 120, 150),
  ], { background: '#1f3d3a' }));
  rooms.push(room('9 🔲 Grids — a bag and a holding strip', [
    at('bagBoard', 280, 50), at('holdBoard', 280, 266), at('summonPiece', 110, 160), at('trash', 600, 290), at('gridLine', 0, 0),
  ], { background: '#2a2f3a' }));
  rooms.push(room('10 🎯 Aiming — tap to shoot', [at('turret', 120, 170), at('tower', 360, 60), at('bugMaker', 0, 0)], { background: '#203040' }));
  rooms.push(room('11 📊 Bars & text — tap the ant to heal', [at('hero', 360, 190)], { background: '#2b2f3a' }));
  rooms.push(room('12 🖼 UI from the UI tool — tap ⏸', [at('slime', 200, 200), at('slime', 400, 230), at('slime', 590, 190), at('pauseBtn', 14, 336)], {
    background: '#22303a',
    ui: [
      { id: 'coin-panel', name: 'Coins panel', kind: 'panel', space: 'screen', pin: 'tl', x: 12, y: 12, w: 170, h: 56, fill: '#14161c', round: 12, alpha: 0.85, border: '#ffd54a', borderW: 2 },
      { id: 'coin-icon', name: 'Coin', kind: 'image', space: 'screen', parent: 'coin-panel', x: 10, y: 10, w: 36, h: 36, image: '🪙' },
      { id: 'coin-text', name: 'Coins', kind: 'text', space: 'screen', parent: 'coin-panel', x: 54, y: 8, w: 108, h: 40, text: '{coins}', size: 26, colour: '#ffd54a', font: 'rounded', valign: 'middle' },
      { id: 'paused', name: 'Paused', kind: 'panel', space: 'screen', pin: 'mc', x: 0, y: 0, w: 260, h: 120, fill: '#101218', round: 18, alpha: 0.92, hidden: true, layer: 5 },
      { id: 'paused-text', name: 'Paused text', kind: 'text', space: 'screen', parent: 'paused', x: 0, y: 0, w: 260, h: 120, text: '⏸ Paused\nTap ⏸ again', size: 26, font: 'rounded', align: 'center', valign: 'middle' },
    ],
  }));
  rooms.push(room('13 🛒 Shop & settings — tap 🛒', [at('beetle', 160, 230), at('beetle', 420, 260), at('shopBtn', 14, 336), at('shopEvents', 0, 0)], {
    background: '#2a2433',
    ui: [
      { id: 'c13-coins', name: 'Coins', kind: 'text', space: 'screen', pin: 'tl', x: 14, y: 12, w: 160, h: 30, text: '🪙 {coins}', size: 24, colour: '#ffd54a', font: 'rounded', valign: 'middle' },
      // ⚙️ settings, bottom right
      { id: 'set', name: 'Settings', kind: 'panel', space: 'screen', pin: 'br', x: 12, y: 12, w: 230, h: 124, fill: '#14161c', round: 12, alpha: 0.9, layout: 'column', gap: 6, pad: 10 },
      { id: 'set-vol', name: 'Volume', kind: 'slider', space: 'screen', parent: 'set', x: 0, y: 0, w: 210, h: 28, varName: 'volume', min: '0', max: '100', step: 1, colour: '#4fc3f7' },
      { id: 'set-music', name: 'Music', kind: 'check', space: 'screen', parent: 'set', x: 0, y: 0, w: 210, h: 30, varName: 'music', text: 'Music', size: 17, colour: '#4fc3f7' },
      { id: 'set-level', name: 'Level', kind: 'dropdown', space: 'screen', parent: 'set', x: 0, y: 0, w: 210, h: 32, varName: 'level', options: 'Easy, Normal, Hard', size: 16 },
      // 🛒 the shop: pauses the game while it shows; its slots made from the list shopItems
      { id: 'shop', name: 'Shop', kind: 'panel', space: 'screen', pin: 'mc', x: 0, y: -10, w: 380, h: 250, fill: '#101218', round: 18, alpha: 0.96, border: '#ffd54a', borderW: 2, pauses: true, modal: true, layer: 5, hidden: true },
      { id: 'shop-title', name: 'Shop title', kind: 'text', space: 'screen', parent: 'shop', x: 16, y: 10, w: 250, h: 30, text: '🛒 Shop · 🪙 {coins}', size: 22, font: 'rounded', valign: 'middle' },
      { id: 'shop-close', name: 'Close', kind: 'image', space: 'screen', parent: 'shop', x: 336, y: 8, w: 32, h: 32, image: '❌' },
      { id: 'shop-list', name: 'Shop list', kind: 'scroll', space: 'screen', parent: 'shop', x: 12, y: 48, w: 356, h: 190, round: 10, fill: '#1a1d26', repeat: 'shopItems', cellW: 104, cellH: 64, layout: 'grid', gap: 8, pad: 8 },
      { id: 'slot', name: 'Slot', kind: 'panel', space: 'screen', parent: 'shop-list', x: 0, y: 0, w: 104, h: 64, fill: '#2a2f3d', round: 10, border: '#4a5166', borderW: 1 },
      { id: 'slot-text', name: 'Slot text', kind: 'text', space: 'screen', parent: 'slot', x: 0, y: 0, w: 104, h: 64, text: '{item}', size: 18, font: 'rounded', align: 'center', valign: 'middle' },
    ],
  }));
  rooms.push(room('14 🎒 Items: buy, merge, craft, sell', [at('workshop', 0, 0)], {
    background: '#23302a',
    ui: [
      { id: 'w-money', name: 'Money', kind: 'text', space: 'screen', pin: 'tl', x: 14, y: 12, w: 260, h: 30, text: '🍖 {food}   ⭐ {exp}', size: 22, font: 'rounded', colour: '#ffd54a', valign: 'middle' },
      { id: 'w-bag', name: 'Bag', kind: 'scroll', space: 'screen', pin: 'mc', x: 0, y: -24, w: 420, h: 170, fill: '#141a17', round: 14, repeat: 'inv', cellW: 74, cellH: 74, layout: 'grid', gap: 8, pad: 10 },
      { id: 'w-slot', name: 'Inv slot', kind: 'panel', space: 'screen', parent: 'w-bag', x: 0, y: 0, w: 74, h: 74, fill: '#26332c', round: 12, border: '#4a6b57', borderW: 1, bind: { colour: "index === chosen ? '#3d6b52' : '#26332c'" } },
      { id: 'w-icon', name: 'Inv icon', kind: 'text', space: 'screen', parent: 'w-slot', x: 0, y: 4, w: 74, h: 46, text: '', size: 32, align: 'center', valign: 'middle', outlineW: 0, bind: { text: 'game.itemIcon(item)' } },
      { id: 'w-name', name: 'Inv name', kind: 'text', space: 'screen', parent: 'w-slot', x: 0, y: 50, w: 74, h: 18, text: '{item}', size: 11, align: 'center', valign: 'middle', colour: '#cfe8d8' },
      { id: 'w-buttons', name: 'Buttons', kind: 'group', space: 'screen', pin: 'bc', x: 0, y: 12, w: 400, h: 44, layout: 'row', gap: 10, pad: 0 },
      { id: 'w-buy', name: 'Buy ant', kind: 'panel', space: 'screen', parent: 'w-buttons', x: 0, y: 0, w: 92, h: 44, fill: '#2d5d8a', round: 10 },
      { id: 'w-buy-t', name: 'Buy ant text', kind: 'text', space: 'screen', parent: 'w-buy', x: 0, y: 0, w: 92, h: 44, text: '🐜 Buy 5🍖', size: 15, font: 'rounded', align: 'center', valign: 'middle' },
      { id: 'w-merge', name: 'Merge', kind: 'panel', space: 'screen', parent: 'w-buttons', x: 0, y: 0, w: 92, h: 44, fill: '#6b4a8a', round: 10 },
      { id: 'w-merge-t', name: 'Merge text', kind: 'text', space: 'screen', parent: 'w-merge', x: 0, y: 0, w: 92, h: 44, text: '⚗️ Merge', size: 15, font: 'rounded', align: 'center', valign: 'middle' },
      { id: 'w-craft', name: 'Craft', kind: 'panel', space: 'screen', parent: 'w-buttons', x: 0, y: 0, w: 92, h: 44, fill: '#8a5a2d', round: 10 },
      { id: 'w-craft-t', name: 'Craft text', kind: 'text', space: 'screen', parent: 'w-craft', x: 0, y: 0, w: 92, h: 44, text: '⚔️ Craft', size: 15, font: 'rounded', align: 'center', valign: 'middle' },
      { id: 'w-sell', name: 'Sell', kind: 'panel', space: 'screen', parent: 'w-buttons', x: 0, y: 0, w: 92, h: 44, fill: '#7a2d3d', round: 10 },
      { id: 'w-sell-t', name: 'Sell text', kind: 'text', space: 'screen', parent: 'w-sell', x: 0, y: 0, w: 92, h: 44, text: '💸 Sell', size: 15, font: 'rounded', align: 'center', valign: 'middle' },
    ],
  }));
  rooms.push(room('15 ⏲ Timers & 🔀 states — tap the egg', [at('egg', 360, 160)], { background: '#2f2a22' }));
  const last = room('16 💬 Tap 💬 for a story', [at('talk', 368, 170)], { background: '#3a2f4a' });
  last.scene[0] = at('again', 744, 344);
  rooms.push(last);
  p.rooms = rooms;
  delete p.scene;
  return p;
}
