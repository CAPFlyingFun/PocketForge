// scripts/test-where-used.mts
// ------------------------------------------------------------
// 🔎 Tests for Where used, everywhere (src/whereUsed), without a browser:
//   npx tsx scripts/test-where-used.mts
//
//  1. EVERY KIND IN EVERY PLACE: one game that uses each kind of thing in each place it can be, and every thing's
//     places, exactly (where, in order) -- nodes, sounds, rooms, variables (a node's, the game's), paths, tiles,
//     tables, stories, items, currencies, actions, shapes, behaviours, mechanics, pictures.
//  2. CODE IS A MAYBE: a name written in code is said "in some code: maybe", after the places for sure, never twice
//     at a place found for sure; counted only when asked.
//  3. THE COUNTS AGREE with the places, for every thing; nothing is changed by looking; a broken project is read.
//  4. A RENAME, THEN A LOOK: a node renamed through the ops layer -- the places that follow it, and exactly the ones
//     renameReferences (src/ops/core.ts) leaves behind.
//  5. SPEED: a 100-node, 20-room game counted in under 30 ms (MEASURED).
//  6. THE SHEET (🔎 Where used), on a small stand-in for a page.
// ------------------------------------------------------------
import assert from 'node:assert/strict';
import { register } from 'node:module';
import type { Action, EventDef, ObjectDef, Project } from '../src/types.ts';
import type { MechanicDef } from '../src/mechanics/types.ts';
import { USED_KINDS, countUses, refKey, refName, usesOf, type UsePlace, type UsedRef } from '../src/whereUsed/index.ts';
import { applyOps } from '../src/ops/index.ts';

let passed = 0;
const failures: string[] = [];
/** A failure in words: the whole of what was found against what was wanted, and where. */
const failed = (name: string, err: unknown) => `✖ ${name}\n   ${(err as Error)?.message ?? err}\n   ${(err as Error)?.stack?.split('\n').find((l) => l.includes('test-where-used')) ?? ''}`;
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (err) { failures.push(failed(name, err)); }
}
const b = (block: string, args: Action['args'] = {}, off?: boolean): Action => (off ? { block, args, off } : { block, args });
const ev = (type: string, actions: Action[], param?: string, more: Partial<EventDef> = {}): EventDef => ({ type, ...(param === undefined ? {} : { param }), actions, ...more });
const node = (id: string, name: string, more: Partial<ObjectDef> = {}): ObjectDef => ({ id, name, sprite: { shape: 'emoji', emoji: '⭐', color: '#fff', w: 40, h: 40 }, events: [], ...more });

/** 🧩 A mechanic: chases a node (when it touches it, a sound; and it always makes a Rock). */
const CHASE: MechanicDef = {
  id: 'pf.chase', name: 'Chase', icon: '🏃', version: 1, what: 'It chases.', source: 'mine',
  params: [{ key: 'target', label: 'Target', kind: 'node', default: 'Ship' }, { key: 'snd', label: 'Sound', kind: 'sound', default: 'pop' }],
  makes: { events: [{ type: 'collision', param: '{target}', actions: [{ block: 'playSound', args: { sound: '{snd}' } }, { block: 'spawn', args: { object: 'Rock', x: 0, y: 0 } }] }] },
};

/** A game that uses every kind of thing, in every place a thing can be named. */
function game(): Project {
  return {
    format: 'pocketforge', version: 1, name: 'where used test',
    settings: { width: 800, height: 600, background: '#000000', showScore: true, startControl: 'Ship1', actions: [{ name: 'Fire', keys: ['Space'], ui: ['FireBtn'] }, { name: 'Jump' }] },
    assets: [
      { id: 'a-pop', name: 'pop.wav', mime: 'audio/wav', dataUrl: '' },
      { id: 'a-boom', name: 'Boom.mp3', mime: 'audio/mpeg', dataUrl: '' },
      { id: 'a-hero', name: 'hero.png', mime: 'image/png', dataUrl: '' },
      { id: 'a-grass', name: 'grass.png', mime: 'image/png', dataUrl: '' },
      { id: 'a-bg', name: 'bg.png', mime: 'image/png', dataUrl: '' },
      { id: 'a-model', name: 'ant.glb', mime: 'model/gltf-binary', dataUrl: '' },
    ],
    objects: [
      node('ship', 'Ship', {
        sprite: { shape: 'emoji', emoji: '🚀', color: '#fff', w: 40, h: 40 }, playable: true,
        vars: [{ name: 'hp', value: 3 }, { name: 'bag', value: [] }],
        events: [
          ev('create', [
            b('setVar', { name: 'hp', of: '', value: 5 }),                 // 0  Ship's hp
            b('setVar', { name: 'hp', of: 'Rock', value: 1 }),             // 1  Rock, Rock's hp
            b('addGlobal', { name: 'level', amount: 1 }),                  // 2  🌐 level
            b('listAdd', { value: '1', list: 'bag' }),                     // 3  Ship's bag (it has one)
            b('tablePick', { table: 'Loot', into: 'picked' }),             // 4  Loot; 🌐 picked (Ship hasn't one)
            b('earn', { amount: 5, currency: 'gold' }),                    // 5  💰 gold
            b('playSound', { sound: 'POP' }),                              // 6  pop.wav (any case, no ending)
            b('gotoRoom', { room: 'level 2' }),                            // 7  Level 2 (any case)
            b('playStory', { story: 'Intro' }),                            // 8  Intro
            b('followPath', { path: 'Loop' }),                             // 9  both Loops (one in each room)
            b('setTile', { tile: 'Wall' }),                                // 10 Wall
            b('shapeSet', { into: 'piece', shape: 'Bar' }),                // 11 Bar; 🌐 piece
            b('ifAction', { action: 'Fire', how: 'held' }),                // 12 Fire
            b('drawPicture', { name: 'hero.png' }),                        // 13 hero.png
            b('buyItem', { item: '"Sword"', list: 'bag' }),                // 14 Sword; Ship's bag
            b('dropLoot', { from: 'Coin 60, Enemy 2', count: 1 }),         // 15 Coin, Enemy
            b('spawn', { object: 'Rock, Coin', x: 0, y: 0 }),              // 16 Rock, Coin
            b('code', { code: "game.playSound('Boom');\nif (hp > 2) game.spawn('Ghost', 0, 0);\nlevel += 1;\nRock.x = 0;" }), // 17 maybes
            b('setVarOf', { object: 'Enemy', name: 'hp', value: 0 }, true), // 18 ⏸ Enemy, Enemy's hp
          ]),
          ev('collision', [b('addScore', { amount: 1 })], 'Rock'),          // e1 Rock
          ev('actionPress', [], 'Jump'),                                    // e2 Jump
          ev('storyEnd', [], 'Intro'),                                      // e3 Intro
          ev('pathEnd', [], 'Loop'),                                        // e4 both Loops
          ev('tileEnter', [], 'Grass'),                                     // e5 Grass
          ev('step', [b('cameraFollow', { who: '@player' }), b('sendMessage', { message: 'hi', to: 'all' })], undefined, { off: true }), // e6 nothing
        ],
        behaviours: [
          { id: 'health', settings: { shots: 'Bullet 2', touch: 'Enemy 3' } }, // Bullet, Enemy; its hp (its own default)
          { id: 'inventory', settings: { list: 'bag', picks: 'Coin' } },       // its bag; Coin
          { id: 'platformer', settings: { action: 'Jump' } },                  // Jump
        ],
        ui: [{ id: 'sui', name: 'HpText', kind: 'text', space: 'follow', x: 0, y: 0, w: 40, h: 10, text: 'HP {hp}' }], // its hp, maybe
      }),
      node('rock', 'Rock', { sprite: { shape: 'image', assetId: 'a-hero', color: '#fff', w: 40, h: 40 }, vars: [{ name: 'hp', value: 9 }], pieceShape: 'Bar' }),
      node('coin', 'Coin', {
        sprite: { shape: 'emoji', emoji: '🪙', color: '#fff', w: 20, h: 20 },
        behaviours: [
          { id: 'collectible', settings: { gives: 'var', name: 'gold', sound: 'mine', soundName: 'boom' } },
          { id: 'loot', settings: { when: 'tapped', from: 'table', table: 'Loot', needs: 'Sword' } },
        ],
      }),
      node('enemy', 'Enemy', {
        parent: 'ship',
        sprite: { shape: 'model', color: '#fff', w: 40, h: 40, model: { assetId: 'a-model', name: 'ant', elevation: 0, yaw: 0, zoom: 1, light: 1, detail: 'auto', anims: [] } },
        mechanics: [{ id: 'u1', mechanic: 'pf.chase', version: 1, linked: true, params: { target: 'Coin' } }],
        behaviours: [{ id: 'wander', off: true, settings: { avoid: 'Rock' } }],
      }),
      node('bullet', 'Bullet', {
        sprite: { shape: 'sheet', assetId: 'a-bg', color: '#fff', w: 40, h: 40, sheet: { frameW: 8, frameH: 8, cols: 1, rows: 1, directions: 1, anims: [], fps: 8, source: { modelAssetId: 'a-model', settings: {} } } },
        events: [ev('step', [b('moveTowardObject', { object: 'Ship', speed: 1 })], undefined, { from: { use: 'u9', mechanic: 'pf.chase' }, group: 'Chase' })],
        mechanics: [{ id: 'u9', mechanic: 'pf.chase', version: 1, linked: false, params: {} }],
      }),
      node('ghost', 'Ghost', { sprite: { shape: 'emoji', emoji: '👻', color: '#fff', w: 40, h: 40 } }),
    ],
    rooms: [
      {
        id: 'r1', name: 'Level 1', music: 'pop', camera: { follow: 'Ship' },
        scene: [
          { id: 'c-ship1', objectId: 'ship', name: 'Ship1', x: 0, y: 0 },
          { id: 'c-rock1', objectId: 'rock', name: 'Rock1', x: 50, y: 0, own: { vars: { hp: 9 } } },
          { id: 'c-rock2', objectId: 'rock', name: 'Rock2', x: 90, y: 0 },
          { id: 'c-coin1', objectId: 'coin', name: 'Coin1', x: 130, y: 0 },
        ],
        tiles: { size: 32, cells: { '0,0': 't-grass', '1,0': 't-grass', '2,0': 't-wall' } },
        paths: [{ id: 'p-loop', name: 'Loop', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }],
        rules: { win: [{ kind: 'clear', who: 'Enemy' }], lose: [{ kind: 'var', name: 'gold', value: 0, below: true, off: true }] },
        ui: [
          { id: 'ui-fire', name: 'FireBtn', kind: 'button', space: 'screen', x: 0, y: 0, w: 60, h: 60, does: { job: 'action', name: 'Fire' } },
          { id: 'ui-slider', name: 'LevelSlider', kind: 'slider', space: 'screen', x: 0, y: 0, w: 100, h: 20, varName: 'level' },
          { id: 'ui-pic', name: 'Hero', kind: 'image', space: 'screen', x: 0, y: 0, w: 40, h: 40, image: 'hero.png' },
          { id: 'ui-stick', name: 'Stick', kind: 'stick', space: 'screen', x: 0, y: 0, w: 100, h: 100, stick: { binds: [{ part: 'x', to: 'pvar', name: 'hp' }, { part: 'up', to: 'action', name: 'Jump' }, { part: 'y', to: 'var', name: 'level' }] } },
          { id: 'ui-text', name: 'GoldText', kind: 'text', space: 'screen', x: 0, y: 0, w: 100, h: 20, text: 'Gold: {gold}', showIf: 'level > 0' },
        ],
      },
      { id: 'r2', name: 'Level 2', scene: [{ id: 'c-enemy1', objectId: 'enemy', name: 'Enemy1', x: 0, y: 0 }], paths: [{ id: 'p-loop2', name: 'Loop', points: [] }] },
    ],
    rules: { win: [{ kind: 'reach', who: 'Ship', what: 'Coin' }], lose: [{ kind: 'var', name: 'level', value: 0 }] },
    globals: [{ name: 'level', value: 1 }, { name: 'spare', value: 0 }],
    tiles: [{ id: 't-grass', name: 'Grass', assetId: 'a-grass' }, { id: 't-wall', name: 'Wall', solid: true }],
    tables: [{ id: 'tb-loot', name: 'Loot', rows: [{ value: 'Coin', weight: 3 }, { value: 'Sword', weight: 1 }, { value: 'nothing', weight: 2 }] }],
    stories: [{ id: 'st-intro', name: 'Intro', lines: [{ text: 'Hi', speaker: 'Cap', image: 'a-hero', live: 'Ship' }] }],
    items: [
      { id: 'it-sword', name: 'Sword', icon: '🗡', tags: ['weapon'], next: 'Great Sword', object: 'Coin' },
      { id: 'it-great', name: 'Great Sword', shape: 'Bar', price: { gold: 10 }, sell: { gold: 4 } },
    ],
    recipes: [{ id: 'rc-1', name: 'Forge', inputs: [{ item: 'Sword', count: 2 }, { item: '#weapon', count: 1 }], output: 'Great Sword' }],
    currencies: [{ id: 'cu-gold', name: 'gold', start: 0 }, { id: 'cu-gems', name: 'gems', start: 0 }],
    shapes: [{ id: 'sh-bar', name: 'Bar', text: 'XXX' }],
    uiTemplates: [{ id: 'tpl-bar', name: 'Bar', inputs: [], w: 40, h: 8, nodes: [{ id: 'tb1', name: 'HpBar', kind: 'bar', x: 0, y: 0, w: 40, h: 8, value: 'hp', max: '10' }] }],
    // (a copy each game: a rename through the ops layer changes the game's own definition)
    mechanics: [structuredClone(CHASE)],
  } as Project;
}

/** A place, short: what it is and where (ids), "maybe" and "off" when they are. */
function sig(pl: UsePlace): string {
  const m = pl.mechanic;
  return [
    pl.spot, pl.node, pl.event !== undefined && `e${pl.event}`, pl.block !== undefined && `b${pl.block}`, pl.box, pl.behaviour, pl.setting,
    m && `${m.use}${m.event !== undefined ? `:e${m.event}` : ''}${m.block !== undefined ? `:b${m.block}` : ''}${m.param ? `{${m.param}}` : ''}`,
    pl.room, pl.copy, pl.rules && `rules:${pl.rules}`, pl.side && `${pl.side}${pl.rule}`, pl.ui && `ui:${pl.ui.in}:${pl.ui.piece}`,
    pl.field, pl.item, pl.recipe, pl.table, pl.story, pl.tile, pl.row !== undefined && `row${pl.row}`, pl.line !== undefined && `line${pl.line}`,
    pl.maybe && 'maybe', pl.off && 'off',
  ].filter(Boolean).join(' ');
}
const sigs = (p: Project, ref: UsedRef) => usesOf(p, ref).map(sig);

// ------------------------------------------------------------
// 1. EVERY KIND IN EVERY PLACE
// ------------------------------------------------------------
/** Every thing of the test game and its places, in the order they're read (each node, each room, the game; then code). */
const EXPECTED: [UsedRef, string[]][] = [
  // ---- 🔷 nodes ----
  [{ kind: 'node', id: 'rock' }, [
    'block ship e0 b1 of', 'block ship e0 b16 object', 'event ship e1 param',
    'mechanic enemy u1:e0:b1', 'behaviour enemy wander avoid off',
    'copies rock r1 c-rock1',
    'block ship e0 b17 code maybe',
  ]],
  [{ kind: 'node', id: 'coin' }, [
    'block ship e0 b15 from', 'block ship e0 b16 object', 'behaviour ship inventory picks',
    'mechanic enemy u1:e0{target}',
    'copies coin r1 c-coin1',
    'rules rules:game win0', 'item object it-sword', 'table tb-loot row0',
  ]],
  [{ kind: 'node', id: 'ship' }, [
    'node enemy parent', 'block bullet e0 b0 object',
    'copies ship r1 c-ship1', 'room r1 camera',
    'rules rules:game win0', 'settings startControl', 'story live st-intro line0',
  ]],
  [{ kind: 'node', id: 'enemy' }, [
    'block ship e0 b15 from', 'block ship e0 b18 object off', 'behaviour ship health touch',
    'rules r1 rules:r1 win0', 'copies enemy r2 c-enemy1',
  ]],
  [{ kind: 'node', id: 'bullet' }, ['behaviour ship health shots']],
  [{ kind: 'node', id: 'ghost' }, ['block ship e0 b17 code maybe']],
  // ---- 🔊 sounds (an asset that's a sound is its sound) ----
  [{ kind: 'sound', id: 'a-pop' }, ['block ship e0 b6 sound', 'mechanic enemy u1:e0:b0{snd}', 'room r1 music']],
  [{ kind: 'asset', id: 'a-pop' }, ['block ship e0 b6 sound', 'mechanic enemy u1:e0:b0{snd}', 'room r1 music']],
  [{ kind: 'sound', id: 'a-boom' }, ['behaviour coin collectible soundName', 'block ship e0 b17 code maybe']],
  // ---- 🚪 rooms ----
  [{ kind: 'room', id: 'r2' }, ['block ship e0 b7 room']],
  [{ kind: 'room', id: 'r1' }, []],
  // ---- 🔢 a node's own variables ----
  [{ kind: 'var', id: 'hp', node: 'ship' }, [
    'block ship e0 b0 name', 'behaviour ship health name', 'ui ui:room:ui-stick bind0',
    'block ship e0 b17 code maybe', 'ui ship ui:node:sui code maybe',
  ]],
  [{ kind: 'var', id: 'hp', node: 'rock' }, ['block ship e0 b1 name', 'copy rock hp r1 c-rock1']],
  [{ kind: 'var', id: 'hp', node: 'enemy' }, ['block ship e0 b18 name off']],
  [{ kind: 'var', id: 'bag', node: 'ship' }, ['block ship e0 b3 list', 'block ship e0 b14 list', 'behaviour ship inventory list']],
  // ---- 🌐 the game's variables, and 💰 currencies (a game variable of its name) ----
  [{ kind: 'global', id: 'level' }, [
    'block ship e0 b2 name', 'ui ui:room:ui-slider varName', 'ui ui:room:ui-stick bind2', 'rules rules:game lose0',
    'block ship e0 b17 code maybe', 'ui ui:room:ui-text code maybe',
  ]],
  [{ kind: 'global', id: 'picked' }, ['block ship e0 b4 into']],
  [{ kind: 'global', id: 'piece' }, ['block ship e0 b11 into']],
  [{ kind: 'global', id: 'spare' }, []],
  [{ kind: 'currency', id: 'cu-gold' }, [
    'block ship e0 b5 currency', 'behaviour coin collectible name', 'rules r1 rules:r1 lose0 off',
    'item price it-great', 'item sell it-great',
    'ui ui:room:ui-text code maybe',
  ]],
  [{ kind: 'currency', id: 'cu-gems' }, []],
  // ---- 🛤 paths (a name means the path of that name in whichever room the game is in) ----
  [{ kind: 'path', id: 'p-loop' }, ['block ship e0 b9 path', 'event ship e4 param']],
  [{ kind: 'path', id: 'p-loop2' }, ['block ship e0 b9 path', 'event ship e4 param']],
  // ---- 🧱 tiles ----
  [{ kind: 'tile', id: 't-wall' }, ['block ship e0 b10 tile', 'room r1 tiles t-wall']],
  [{ kind: 'tile', id: 't-grass' }, ['event ship e5 param', 'room r1 tiles t-grass']],
  // ---- 🎲 tables, 💬 stories ----
  [{ kind: 'table', id: 'tb-loot' }, ['block ship e0 b4 table', 'behaviour coin loot table']],
  [{ kind: 'story', id: 'st-intro' }, ['block ship e0 b8 story', 'event ship e3 param']],
  // ---- 🎒 items ----
  [{ kind: 'item', id: 'it-sword' }, ['block ship e0 b14 item', 'behaviour coin loot needs', 'recipe input rc-1 row0', 'recipe input rc-1 row1', 'table tb-loot row1']],
  [{ kind: 'item', id: 'it-great' }, ['item next it-sword', 'recipe output rc-1']],
  // ---- 🎮 actions ----
  [{ kind: 'action', id: 'Fire' }, ['block ship e0 b12 action', 'ui ui:room:ui-fire does']],
  [{ kind: 'action', id: 'Jump' }, ['event ship e2 param', 'behaviour ship platformer action', 'ui ui:room:ui-stick bind1']],
  // ---- 🧩 shapes ----
  [{ kind: 'shape', id: 'sh-bar' }, ['block ship e0 b11 shape', 'node rock pieceShape', 'item shape it-great']],
  // ---- 🧲 behaviours, 🧩 mechanics ----
  [{ kind: 'behaviour', id: 'health' }, ['behaviour ship health']],
  [{ kind: 'behaviour', id: 'wander' }, ['behaviour enemy wander off']],
  [{ kind: 'behaviour', id: 'flock' }, []],
  [{ kind: 'mechanic', id: 'pf.chase' }, ['mechanic enemy u1', 'mechanic bullet u9']],
  // ---- 🖼 pictures and models ----
  [{ kind: 'asset', id: 'a-hero' }, ['block ship e0 b13 name', 'node rock look', 'ui ui:room:ui-pic image', 'story image st-intro line0']],
  [{ kind: 'asset', id: 'a-model' }, ['node enemy model', 'node bullet sheet']],
  [{ kind: 'asset', id: 'a-bg' }, ['node bullet look']],
  [{ kind: 'asset', id: 'a-grass' }, ['tile t-grass']],
];
for (const [ref, want] of EXPECTED) {
  test(`${ref.kind} ${ref.node ? `${ref.node}’s ` : ''}${ref.id}: ${want.length ? `its ${want.length} place${want.length === 1 ? '' : 's'}, exactly` : 'used nowhere'}`, () => {
    assert.deepEqual(sigs(game(), ref), want);
  });
}
test('every kind of thing is tried', () => {
  const tried = new Set(EXPECTED.map(([r]) => r.kind));
  assert.deepEqual(USED_KINDS.filter((k) => !tried.has(k)), []);
});

test('each place says where it is in words, its group first', () => {
  const p = game();
  const at = (ref: UsedRef, k: number) => usesOf(p, ref)[k];
  assert.equal(at({ kind: 'sound', id: 'a-pop' }, 0).text, '🚀 Ship › ✨ When created › Play sound POP');
  assert.equal(at({ kind: 'sound', id: 'a-pop' }, 1).text, 'Enemy › from 🧩 Chase › 💥 When touching Coin › Play sound pop');
  assert.equal(at({ kind: 'node', id: 'ship' }, 1).text, 'Bullet › 🧩 Chase › 🔁 Every frame › Move toward Ship  speed 1', 'a copied mechanic’s event is its own, said with its mechanic');
  assert.equal(at({ kind: 'node', id: 'rock' }, 4).text, 'Enemy › ⏸ 🚶 Wander › Keeps off', 'a behaviour switched off: ⏸');
  assert.equal(at({ kind: 'node', id: 'rock' }, 5).text, '🚪 Level 1 › 📍 2 copies placed (Rock1, Rock2)');
  assert.deepEqual(at({ kind: 'node', id: 'rock' }, 5).copies, ['c-rock1', 'c-rock2']);
  assert.equal(at({ kind: 'node', id: 'enemy' }, 1).text, '🚀 Ship › ✨ When created › ⏸ Set hp of every Enemy to 0');
  assert.equal(at({ kind: 'var', id: 'hp', node: 'rock' }, 1).text, '🚪 Level 1 › 📍 Rock1’s own hp: 9');
  assert.equal(at({ kind: 'currency', id: 'cu-gold' }, 3).text, '🎮 The game › 🎒 Item “Great Sword” › it costs 10 gold');
  assert.equal(at({ kind: 'item', id: 'it-sword' }, 3).text, '🎮 The game › ⚗️ Recipe “Forge” › it takes 1 #weapon');
  assert.equal(at({ kind: 'action', id: 'Jump' }, 2).text, '🚪 Level 1 › 🖼 UI “Stick” › its joystick holds the action');
  assert.equal(at({ kind: 'node', id: 'coin' }, 5).text, '🎮 The game › 🏁 Win & lose rules › won when 🏁 Ship reaches Coin');
  assert.equal(at({ kind: 'mechanic', id: 'pf.chase' }, 0).text, 'Enemy › 🧩 Chase (linked, v1)');
  assert.deepEqual(at({ kind: 'mechanic', id: 'pf.chase' }, 0).group, 'node:enemy');
  assert.deepEqual(at({ kind: 'currency', id: 'cu-gold' }, 2).group, 'room:r1');
  assert.deepEqual(at({ kind: 'currency', id: 'cu-gold' }, 3).group, 'game');
});

test('whose a variable is: a box that takes its own first is the node’s when it has one, the game’s otherwise', () => {
  const p = game();
  const ship = p.objects[0];
  ship.events[0].actions.push(b('listAdd', { value: 1, list: 'gifts' }));
  assert.deepEqual(sigs(p, { kind: 'global', id: 'gifts' }), ['block ship e0 b19 list'], 'Ship has no gifts: the game’s');
  ship.vars!.push({ name: 'gifts', value: [] });
  assert.deepEqual(sigs(p, { kind: 'global', id: 'gifts' }), []);
  assert.deepEqual(sigs(p, { kind: 'var', id: 'gifts', node: 'ship' }), ['block ship e0 b19 list'], 'now it has one: its own');
});
test('whose a variable is: Set … of nearest(\'Rock\') or of a copy’s ID is Rock’s; of other is nobody’s told', () => {
  const p = game();
  p.objects[0].events[0].actions = [b('setVar', { name: 'hp', of: "nearest('Rock')", value: 1 }), b('addVar', { name: 'hp', of: 'Rock2', amount: 1 }), b('setVar', { name: 'hp', of: 'other', value: 0 }), b('setVar', { name: 'level', of: 'global', value: 2 })];
  assert.deepEqual(sigs(p, { kind: 'var', id: 'hp', node: 'rock' }), ['block ship e0 b0 name', 'block ship e0 b1 name', 'copy rock hp r1 c-rock1']);
  assert.deepEqual(sigs(p, { kind: 'node', id: 'rock' }).slice(0, 2), ['block ship e0 b0 of', 'block ship e0 b1 of']);
  assert.deepEqual(sigs(p, { kind: 'global', id: 'level' })[0], 'block ship e0 b3 name');
});
test('a block’s box never set is its default (as made); a box emptied names nothing', () => {
  const p = game();
  p.objects[0].events[0].actions = [b('listPick', { list: 'bag' }), b('listPick', { list: 'bag', into: '' })];
  assert.deepEqual(sigs(p, { kind: 'global', id: 'picked' }), ['block ship e0 b0 into'], 'the first’s into is picked, as made');
});
test('a name is matched the game’s way: a node exactly (capitals too), a room by any case or its id', () => {
  const p = game();
  p.objects[0].events[0].actions = [b('spawn', { object: 'rock' }), b('gotoRoom', { room: 'r2' }), b('gotoRoom', { room: 'LEVEL 2' })];
  assert.deepEqual(sigs(p, { kind: 'node', id: 'rock' }).filter((s) => s.startsWith('block')), [], '“rock” is no node');
  assert.deepEqual(sigs(p, { kind: 'room', id: 'r2' }), ['block ship e0 b1 room', 'block ship e0 b2 room']);
});
test('a mechanic’s value: a linked use’s own, or its default (Ship, when it says nothing)', () => {
  const p = game();
  p.objects[3].mechanics![0].params = {};
  assert.ok(sigs(p, { kind: 'node', id: 'ship' }).includes('mechanic enemy u1:e0{target}'));
  assert.ok(!sigs(p, { kind: 'node', id: 'coin' }).includes('mechanic enemy u1:e0{target}'));
});
test('a linked use the game doesn’t keep makes nothing (only the use itself is a place)', () => {
  const p = game();
  p.mechanics = [];
  assert.deepEqual(sigs(p, { kind: 'mechanic', id: 'pf.chase' }), ['mechanic enemy u1', 'mechanic bullet u9']);
  assert.ok(!sigs(p, { kind: 'node', id: 'rock' }).some((s) => s.startsWith('mechanic')));
});
test('a picture kept by a node whose look is something else now is a place, switched off', () => {
  const p = game();
  p.objects[1].sprite.shape = 'circle';
  assert.deepEqual(sigs(p, { kind: 'asset', id: 'a-hero' })[1], 'node rock look off');
  assert.match(usesOf(p, { kind: 'asset', id: 'a-hero' })[1].text, /its picture, kept \(its look is now a circle\)/);
});

// ------------------------------------------------------------
// 2. CODE IS A MAYBE
// ------------------------------------------------------------
test('code: a name written there is a maybe, said so, after the places for sure', () => {
  const p = game();
  const got = usesOf(p, { kind: 'node', id: 'rock' });
  const last = got[got.length - 1];
  assert.equal(last.maybe, true);
  assert.equal(last.text, '🚀 Ship › ✨ When created › Custom code › in some code: maybe');
  assert.ok(got.slice(0, -1).every((x) => !x.maybe));
});
test('code: a place that names it for sure isn’t said again as a maybe; one code box is one maybe', () => {
  const p = game();
  p.objects[0].events[0].actions = [b('setVar', { name: 'hp', of: 'Rock', value: 'Rock.hp + nearest("Rock").x' }), b('code', { code: 'Rock.x = 1; Rock.y = 2; game.spawn("Rock")' })];
  const got = sigs(p, { kind: 'node', id: 'rock' });
  assert.equal(got[0], 'block ship e0 b0 of', 'for sure (its Whose box), its value’s code not said again');
  assert.deepEqual(got.filter((s) => s.includes('maybe')), ['block ship e0 b1 code maybe'], 'three mentions in one box: one maybe');
});
test('code: a word means this node’s variable when it has one, else the game’s -- and a sound, a table… only in quotes', () => {
  const p = game();
  p.objects[1].events = [ev('step', [b('code', { code: "hp -= 1; level += 1; game.pickFrom('Loot'); Loot = 2; playSound(pop)" })])];
  assert.deepEqual(sigs(p, { kind: 'var', id: 'hp', node: 'rock' }).at(-1), 'block rock e0 b0 code maybe');
  assert.ok(!sigs(p, { kind: 'var', id: 'hp', node: 'ship' }).includes('block rock e0 b0 code maybe'));
  assert.ok(sigs(p, { kind: 'global', id: 'level' }).includes('block rock e0 b0 code maybe'));
  assert.deepEqual(sigs(p, { kind: 'table', id: 'tb-loot' }).filter((s) => s.includes('maybe')), ['block rock e0 b0 code maybe'], 'once, for the one in quotes');
  assert.ok(!sigs(p, { kind: 'sound', id: 'a-pop' }).some((s) => s.includes('maybe')), 'pop without quotes is a word of code, not a sound');
});
test('code: a 🌐 variable or an 🎮 action only code names is still found when it’s looked for', () => {
  const p = game();
  p.objects[1].events = [ev('step', [b('code', { code: "secret += 1; if (game.action('Dash')) self.x += 4;" })])];
  assert.deepEqual(sigs(p, { kind: 'global', id: 'secret' }), ['block rock e0 b0 code maybe']);
  assert.deepEqual(sigs(p, { kind: 'action', id: 'Dash' }), ['block rock e0 b0 code maybe']);
});
test('code: a drawn text’s {name}s and a piece of UI’s settings are code too', () => {
  const p = game();
  p.objects[1].events = [ev('draw', [b('drawText', { text: 'Level {level}', x: 0, y: 0 })])];
  assert.ok(sigs(p, { kind: 'global', id: 'level' }).includes('block rock e0 b0 text maybe'));
});

// ------------------------------------------------------------
// 3. THE COUNTS AGREE; NOTHING IS CHANGED; A BROKEN PROJECT IS READ
// ------------------------------------------------------------
test('countUses: every thing’s count is its places for sure; with { maybe } its maybes as well', () => {
  const p = game();
  const sure = countUses(p), all = countUses(p, { maybe: true });
  for (const [ref] of EXPECTED) {
    const places = usesOf(p, ref);
    assert.equal(sure.get(refKey(ref)) ?? 0, places.filter((x) => !x.maybe).length, `${refKey(ref)} for sure`);
    assert.equal(all.get(refKey(ref)) ?? 0, places.length, `${refKey(ref)} with maybes`);
  }
  assert.equal(sure.get('currency:cu-gold'), sure.get('global:gold'), 'a currency under its own key and its variable’s');
  assert.equal(sure.get('asset:a-pop'), sure.get('sound:a-pop'), 'a sound under its asset’s key too');
  assert.equal(sure.get('node:ghost'), undefined, 'used nowhere for sure: missing from the map');
});
test('refKey: a variable’s key says whose', () => {
  assert.equal(refKey({ kind: 'var', id: 'hp', node: 'ship' }), 'var:ship:hp');
  assert.equal(refKey({ kind: 'node', id: 'ship' }), 'node:ship');
});
test('refName: each thing in words', () => {
  const p = game();
  assert.equal(refName(p, { kind: 'node', id: 'ship' }), '🚀 Ship');
  assert.equal(refName(p, { kind: 'var', id: 'hp', node: 'rock' }), 'Rock’s hp');
  assert.equal(refName(p, { kind: 'global', id: 'level' }), '🌐 level');
  assert.equal(refName(p, { kind: 'path', id: 'p-loop2' }), 'Loop');
  assert.equal(refName(p, { kind: 'behaviour', id: 'health' }), '❤️ Health & damage');
  assert.equal(refName(p, { kind: 'mechanic', id: 'pf.chase' }), 'Chase');
  assert.equal(refName(p, { kind: 'sound', id: 'gone' }), 'gone');
});
test('looking changes nothing (an older project’s one scene is read where it is)', () => {
  const p = game();
  const before = JSON.stringify(p);
  for (const [ref] of EXPECTED) usesOf(p, ref);
  countUses(p, { maybe: true });
  assert.equal(JSON.stringify(p), before);
  const old = { ...game(), rooms: undefined, scene: [{ id: 'c1', objectId: 'rock', name: 'Rock1', x: 0, y: 0 }] } as unknown as Project;
  const was = JSON.stringify(old);
  assert.deepEqual(sigs(old, { kind: 'node', id: 'rock' }).filter((s) => s.startsWith('copies')), ['copies rock room-1 c1']);
  assert.equal(JSON.stringify(old), was, 'its scene wasn’t moved into a room');
});
test('a broken project is read as far as it goes (nothing throws)', () => {
  const p = game() as any;
  p.objects.push(null, { id: 'bad', name: 'Bad', sprite: null, events: [null, { type: 'step', actions: [null, { block: 'spawn' }, { block: 'nope', args: {} }] }, { type: 'collision', param: 7, actions: 'x' }], behaviours: [null, { id: 'nope' }, { id: 'health', settings: null }], mechanics: [null, { id: 'm', mechanic: 'none', linked: true }], ui: [null, { id: 'u', kind: 'text', bind: null }] });
  p.rooms.push(null, { id: 'r3', name: 'Broken', scene: [null, { objectId: 'gone' }], tiles: { cells: null }, rules: { win: [null], lose: 'x' }, camera: null });
  p.items.push(null, { id: 'i', name: 'I', price: 'x' });
  p.recipes.push({ id: 'r', name: 'R', inputs: [null] });
  p.tables.push({ id: 't', name: 'T', rows: [null] });
  p.stories.push({ id: 's', name: 'S', lines: [null] });
  p.uiTemplates.push({ id: 'x', name: 'X', nodes: null });
  for (const kind of USED_KINDS) usesOf(p, { kind, id: 'bad', node: 'bad' });
  countUses(p, { maybe: true });
  assert.equal(usesOf(p, { kind: 'node', id: 'rock' }).length, EXPECTED[0][1].length, 'the rest read as before');
  assert.deepEqual(usesOf(null as any, { kind: 'node', id: 'x' }), []);
  assert.deepEqual(usesOf(p, { kind: 'nope' as any, id: 'x' }), []);
});

// ------------------------------------------------------------
// 4. A RENAME, THEN A LOOK
// ------------------------------------------------------------
/** A game where Rock is named in every place a node's name can be. */
function rockEverywhere(): Project {
  const p = game();
  const ship = p.objects[0];
  ship.events.push(ev('step', [
    b('moveTowardObject', { object: 'Rock', speed: 1 }),        // a node box, Rock alone
    b('ifNearThen', { which: 'nearest', object: 'Rock, Coin', px: 50 }), b('endIf'), // several in one box
    b('setVar', { name: 'hp', of: 'Rock', value: 0 }),          // Whose (an expression)
    b('dropLoot', { from: 'Rock 2, Coin 1' }),                  // a loot list
    b('code', { code: "game.spawn('Rock', 0, 0)" }),            // code
  ]));
  ship.behaviours!.push({ id: 'draggable', settings: { notOn: 'Rock' } });                          // a behaviour's node setting
  ship.behaviours![0].settings.touch = 'Rock 3';                                                     // a list with amounts (names)
  p.objects[2].behaviours![1] = { id: 'loot', settings: { list: 'Rock 50, Coin 50', always: 'Rock' } }; // loot's list and always
  p.rules!.win.push({ kind: 'clear', who: 'Rock' });                                                 // a 🏁 rule
  p.rooms![1].camera = { follow: 'Rock' };                                                           // a 🎥 camera
  p.items![1].object = 'Rock';                                                                       // an item's node
  p.tables![0].rows.push({ value: 'Rock', weight: 1 });                                              // a table's entry
  p.stories![0].lines.push({ text: 'Look', live: 'Rock' });                                          // a story's close up
  p.settings.startControl = 'Rock';                                                                  // who it starts with
  return p;
}
test('a node renamed through the ops layer: what renameReferences reaches follows it; the rest is left behind, exactly', () => {
  const p = rockEverywhere();
  const rock: UsedRef = { kind: 'node', id: 'rock' };
  const before = sigs(p, rock);
  const done = applyOps(p, [{ op: 'node.rename', node: { name: 'Rock' }, to: 'Boulder' }]);
  assert.ok(done.ok);
  const after = sigs(p, rock);
  const left = before.filter((s) => !after.includes(s));
  // (what follows: block boxes naming it alone, a touching event, a behaviour's node settings and lists with amounts,
  // a linked mechanic's definition, a switched-off behaviour, and everything by its id: copies placed, a child's parent)
  assert.deepEqual(after, [
    'event ship e1 param', 'block ship e7 b0 object', 'behaviour ship health touch', 'behaviour ship draggable notOn',
    'mechanic enemy u1:e0:b1', 'behaviour enemy wander avoid off', 'copies rock r1 c-rock1',
  ]);
  // (what renameReferences doesn't reach -- told to the lead: each now names a node that isn't there)
  assert.deepEqual(left, [
    'block ship e0 b1 of',              // Set hp of Rock: a Whose box is an expression
    'block ship e0 b16 object',         // "Rock, Coin": a box naming several
    'block ship e7 b1 object',          // the same, in an If
    'block ship e7 b3 of',              // Set … of Rock
    'block ship e7 b4 from',            // 🎁 Drop loot from "Rock 2, Coin 1"
    'behaviour coin loot list',         // 🎁 loot's list with chances
    'behaviour coin loot always',       // 🎁 loot's Always drops
    'room r2 camera',                   // 🎥 a room's camera
    'rules rules:game win1',            // 🏁 a rule's who / what
    'settings startControl',            // 🎮 who the game starts with
    'item object it-great',             // 🎒 an item's node
    'table tb-loot row3',               // 🎲 a table's entry
    'story live st-intro line1',        // 💬 a story's close up
    'block ship e0 b17 code maybe',     // code (renameInCode is the editor's, not the ops layer's)
    'block ship e7 b5 code maybe',
  ]);
  // (and the boxes left behind still say Rock: a look for Boulder by its new name finds nothing there)
  assert.equal(p.objects[0].events[0].actions[1].args.of, 'Rock');
});

// ------------------------------------------------------------
// 5. SPEED
// ------------------------------------------------------------
/** A big game: 100 nodes (events, behaviours, linked mechanics), 20 rooms with 30 copies each, rules, UI. */
function bigGame(): Project {
  const p = game();
  const kinds = ['health', 'wander', 'collectible', 'bobSway', 'followAttack', 'topDown', 'autoShooter', 'loot'];
  for (let k = 0; p.objects.length < 100; k++) {
    p.objects.push(node(`n${k}`, `Node${k}`, {
      vars: [{ name: 'hp', value: 3 }],
      events: [
        ev('create', [b('setVar', { name: 'speed', value: 2 }), b('setDirSpeed', { dir: 0, speed: 2 }), b('playSound', { sound: 'pop' })]),
        ev('step', [b('ifThen', { what: 'self.x', op: '>', value: 300 }), b('moveTowardObject', { object: `Node${(k + 1) % 94}`, speed: 1 }), b('endIf'), b('keepInside')]),
        ev('collision', [b('addVar', { name: 'hp', amount: -1 }), b('ifVar', { name: 'hp', value: 0 }), b('destroySelf')], 'Ship'),
        ev('timer', [b('spawnRandom', { object: 'Coin' }), b('sendMessage', { message: 'tick', to: `Node${(k + 2) % 94}` })], '2'),
        ev('message', [b('flash', { seconds: 0.2 }), b('listAdd', { value: 1, list: 'bag' })], 'tick'),
        ev('tapSelf', [b('code', { code: "game.score += 1;\nif (self.vars.hp > 2) game.send('tick', self);\nself.vars.hp = 3; level += 1;" })]),
      ],
      behaviours: [{ id: kinds[k % kinds.length], settings: {} }],
      mechanics: k % 10 === 0 ? [{ id: `u${k}`, mechanic: 'pf.chase', version: 1, linked: true, params: {} }] : undefined,
    }));
  }
  p.rooms = Array.from({ length: 20 }, (_, r) => ({
    id: `r${r}`, name: `Room ${r + 1}`, width: 1600, height: 1200, camera: { follow: '@player' }, music: 'pop',
    scene: Array.from({ length: 30 }, (_, k) => ({ id: `c${r}-${k}`, objectId: k === 0 ? 'ship' : `n${(r * 7 + k) % 94}`, name: `C${r}x${k}`, x: k * 20, y: r * 10 })),
    rules: r % 4 === 0 ? { win: [{ kind: 'score', value: 20 }], lose: [{ kind: 'clear' }] } : undefined,
    ui: [{ id: `ui${r}`, name: 'Score', kind: 'text', space: 'screen', x: 0, y: 0, w: 80, h: 20, text: 'Gold {gold}' }],
  }));
  return p;
}
test('speed: a 100-node, 20-room game counted in under 30 ms (MEASURED: the fastest of 15 runs, after the first)', () => {
  const p = bigGame();
  assert.equal(p.objects.length, 100);
  const time = (fn: () => void) => { const times: number[] = []; for (let k = 0; k < 15; k++) { const t0 = performance.now(); fn(); times.push(performance.now() - t0); } return times.sort((a, c) => a - c); };
  let t0 = performance.now();
  const counts = countUses(p);
  const first = performance.now() - t0;
  const sure = time(() => countUses(p));
  const all = time(() => countUses(p, { maybe: true }));
  const one = time(() => usesOf(p, { kind: 'node', id: 'coin' }));
  // (the fastest, not the middle: this machine is shared, and a run another program interrupts says nothing of this)
  console.log(`   🔎 speed: a 100-node, 20-room game counted in ${sure[0].toFixed(1)} ms (the middle of 15: ${sure[7].toFixed(1)}; the first: ${first.toFixed(1)}), its code’s maybes as well in ${all[0].toFixed(1)} ms, one node’s places in ${one[0].toFixed(1)} ms; ${counts.size} things used`);
  assert.ok(sure[0] < 30, `${sure[0].toFixed(1)} ms`);
  assert.ok(all[0] < 30, `with maybes: ${all[0].toFixed(1)} ms`);
  assert.ok(one[0] < 30, `one node: ${one[0].toFixed(1)} ms`);
  assert.equal(counts.get('node:coin'), usesOf(p, { kind: 'node', id: 'coin' }).filter((x) => !x.maybe).length);
});

// ------------------------------------------------------------
// 6. THE SHEET (🔎 Where used), on a small stand-in for a page
// ------------------------------------------------------------
/** Just enough of a page for ui.ts h(), sheet(), mount() and toast(): elements, text, listeners, attributes. */
class FakeNode { parent: FakeEl | null = null; remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } } }
class FakeText extends FakeNode { constructor(public textContent: string) { super(); } }
class FakeEl extends FakeNode {
  children: FakeNode[] = [];
  attrs: Record<string, string> = {};
  className = '';
  disabled = false;
  style = { setProperty() {} } as Record<string, unknown>;
  classList = { add() {}, remove() {} };
  private on: Record<string, ((e: unknown) => void)[]> = {};
  constructor(public tagName: string) { super(); }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  addEventListener(type: string, fn: (e: unknown) => void) { (this.on[type] ??= []).push(fn); }
  appendChild(c: FakeNode) { c.remove(); c.parent = this; this.children.push(c); return c; }
  replaceChildren() { for (const c of this.children) c.parent = null; this.children = []; }
  get textContent(): string { return this.children.map((c) => (c instanceof FakeText ? c.textContent : (c as FakeEl).textContent)).join(''); }
  click() { for (const fn of this.on.click ?? []) fn({ currentTarget: this, target: this }); }
  /** Every element under it (itself too) with this data-role. */
  find(role: string): FakeEl[] {
    const out: FakeEl[] = [];
    const walk = (e: FakeEl) => { if (e.attrs['data-role'] === role) out.push(e); for (const c of e.children) if (c instanceof FakeEl) walk(c); };
    walk(this);
    return out;
  }
  /** Every element under it. */
  all(): FakeEl[] { const out: FakeEl[] = [this]; for (const c of this.children) if (c instanceof FakeEl) out.push(...c.all()); return out; }
}
const g = globalThis as Record<string, unknown>;
g.Node = FakeNode;
g.requestAnimationFrame = (fn: () => void) => { fn(); return 0; };
const body = new FakeEl('body');
g.document = { body, createElement: (t: string) => new FakeEl(t), createTextNode: (t: string) => new FakeText(String(t)) };
// (a .css import is the bundler's: here it's nothing)
register('data:text/javascript,' + encodeURIComponent('export async function load(url, context, next) { if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true }; return next(url, context); }'), import.meta.url);
const { openWhereUsed } = await import('../src/whereUsed/whereUsedSheet.ts');

const sheetTests: [string, () => void][] = [
  ['🔎 the sheet: its summary, its groups by node and room, the maybes apart, 📍 Go there, ↻ Look again', () => {
    body.replaceChildren();
    const p = game();
    const went: UsePlace[] = [];
    const close = openWhereUsed({ kind: 'node', id: 'rock' }, { project: () => p, goTo: (pl) => went.push(pl) });
    const root = body.find('where-used')[0];
    assert.ok(root, 'the sheet is open');
    assert.equal(root.find('where-used-summary')[0].textContent, 'Used in 6 places · 1 more maybe, in some code');
    assert.deepEqual(root.find('where-used-group').map((x) => x.attrs['data-group']), ['node:ship', 'node:enemy', 'room:r1']);
    assert.match(root.find('where-used-group')[0].textContent, /^🚀 Ship \(3\)/);
    assert.equal(root.find('where-used-maybe').length, 1);
    assert.match(root.find('where-used-maybe')[0].textContent, /🚀 Ship › ✨ When created › Custom codemaybe📍 Go there/);
    assert.equal(root.find('where-used-place').length, 7);
    assert.equal(root.find('where-used-none').length, 0);
    // (every control says what it is)
    for (const el of root.all()) if (el.tagName === 'button') assert.ok(el.attrs['data-role'], `a button without a data-role: ${el.textContent}`);
    // (↻ Look again: a change made elsewhere is seen)
    p.objects[1].events.push(ev('create', [b('spawn', { object: 'Rock' })]));
    root.find('where-used-again')[0].click();
    assert.equal(body.find('where-used-summary')[0].textContent, 'Used in 7 places · 1 more maybe, in some code');
    // (📍 Go there: the sheet closes, the editor goes there)
    body.find('where-used-goto')[0].click();
    assert.equal(went.length, 1);
    assert.equal(sig(went[0]), 'block ship e0 b1 of');
    assert.equal(body.find('where-used').length, 0, 'the sheet closed');
    close();
  }],
  ['🔎 the sheet: not used anywhere says so, with the 🗑 hint', () => {
    body.replaceChildren();
    openWhereUsed({ kind: 'room', id: 'r1' }, { project: game, goTo: () => {} });
    assert.equal(body.find('where-used-summary')[0].textContent, 'Not used anywhere');
    assert.match(body.find('where-used-none')[0].textContent, /^🗑 Nothing in the game names it: it can be deleted/);
    assert.equal(body.find('where-used-place').length, 0);
  }],
  ['🔎 the sheet: used only in code is “not used anywhere for sure”, the code listed to look at', () => {
    body.replaceChildren();
    openWhereUsed({ kind: 'node', id: 'ghost' }, { project: game, goTo: () => {}, name: () => 'The ghost' });
    assert.equal(body.find('where-used-summary')[0].textContent, 'Not used anywhere for sure');
    assert.match(body.find('where-used-none')[0].textContent, /^💻 Its name is written in some code \(1 place, below\)/);
    assert.equal(body.find('where-used-maybe')[0].find('where-used-place').length, 1);
  }],
  ['🔎 the sheet: many places show 30 a group, then the rest', () => {
    body.replaceChildren();
    const p = game();
    p.objects[0].events.push(ev('step', Array.from({ length: 40 }, () => b('spawn', { object: 'Ghost' }))));
    openWhereUsed({ kind: 'node', id: 'ghost' }, { project: () => p, goTo: () => {} });
    assert.equal(body.find('where-used-summary')[0].textContent, 'Used in 40 places · 1 more maybe, in some code');
    assert.equal(body.find('where-used-group')[0].find('where-used-place').length, 30);
    body.find('where-used-more')[0].click();
    assert.equal(body.find('where-used-group')[0].find('where-used-place').length, 40);
  }],
];
for (const [name, fn] of sheetTests) {
  try { fn(); passed++; } catch (err) { failures.push(failed(name, err)); }
}

if (failures.length) {
  console.log(failures.join('\n\n'));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`🔎 where used: all ${passed} tests passed`);
