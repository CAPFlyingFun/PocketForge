// say/fixtures/projects.ts
// ------------------------------------------------------------
// 🧪 SMALL GAMES for Say it 2's tests (scripts/test-say.mts), plain Project objects as scripts/test-ops.mts builds them:
//   • benchGame: like the lead's sentence test bench (scripts/test-words.mts) -- Ship (hp, ammo, speed), Rock, Bullet,
//     Coin, Player (playable); sounds pop, hit, music; rooms Room 1, Level 2, Menu; 🌐 gold and a list inventory; a
//     random table Loot; actions Jump and Fire; a tile Grass; a story Intro; a path Track. BENCH_HERE: Ship's Every frame.
//   • spaceGame: a Ship that moves (🏃 Top-down movement, a Move toward block, a speed variable), a Rock that doesn't,
//     a Big Rock, copies with IDs (Ship1, Player_Ship1), sounds, rooms.
//   • fleetGame: two ships (Red Ship, Blue Ship) and no Ship -- "the ship" is unclear there.
// Only the tests import it.
// ------------------------------------------------------------
import type { Project } from '../../types';
import type { Here } from '../types';

const sound = (id: string, name: string) => ({ id, name, mime: 'audio/mpeg', dataUrl: 'data:audio/mpeg;base64,' });

/** The lead's test bench (see the top). */
export function benchGame(): Project {
  return {
    format: 'pocketforge', version: 1, name: 'bench', assets: [sound('a-pop', 'pop'), sound('a-hit', 'hit'), sound('a-music', 'music')],
    settings: { width: 800, height: 600, background: '#000000', showScore: true, actions: [{ name: 'Jump', keys: ['Space'] }, { name: 'Fire', keys: ['F'] }] },
    objects: [
      { id: 'o-ship', name: 'Ship', sprite: { shape: 'emoji', emoji: '🚀', color: '#ffffff', w: 40, h: 40 }, events: [{ type: 'step', actions: [] }], vars: [{ name: 'hp', value: 3 }, { name: 'ammo', value: 10 }, { name: 'speed', value: 4 }] },
      { id: 'o-rock', name: 'Rock', sprite: { shape: 'circle', color: '#888888', w: 50, h: 50 }, events: [] },
      { id: 'o-bullet', name: 'Bullet', sprite: { shape: 'circle', color: '#ffff00', w: 8, h: 8 }, events: [] },
      { id: 'o-coin', name: 'Coin', sprite: { shape: 'emoji', emoji: '🪙', color: '#ffd700', w: 30, h: 30 }, events: [] },
      { id: 'o-player', name: 'Player', playable: true, sprite: { shape: 'emoji', emoji: '🙂', color: '#ffffff', w: 40, h: 40 }, events: [] },
    ],
    rooms: [
      { id: 'r1', name: 'Room 1', scene: [{ id: 'c1', objectId: 'o-ship', name: 'Ship1', x: 100, y: 100 }, { id: 'c2', objectId: 'o-rock', name: 'Rock1', x: 300, y: 200 }], paths: [{ id: 'pa1', name: 'Track', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }] },
      { id: 'r2', name: 'Level 2', scene: [] },
      { id: 'r3', name: 'Menu', scene: [] },
    ],
    tiles: [{ id: 'tl1', name: 'Grass', color: '#33aa66' }],
    stories: [{ id: 'st1', name: 'Intro', lines: [] }],
    globals: [{ name: 'gold', value: 0 }, { name: 'inventory', value: [] }],
    tables: [{ id: 't1', name: 'Loot', rows: [{ value: 'Coin', weight: 3 }, { value: 'Rock', weight: 1 }] }],
  } as Project;
}
/** Where the lead's bench says things: in Ship's Every frame. */
export const BENCH_HERE: Here = { where: 'events', node: 'o-ship', event: { type: 'step' } };

/** A game with things that move (see the top). */
export function spaceGame(): Project {
  return {
    format: 'pocketforge', version: 1, name: 'space', assets: [sound('a-pop', 'pop'), sound('a-boom', 'Big Boom.mp3'), { id: 'a-pic', name: 'stars', mime: 'image/png', dataUrl: 'data:image/png;base64,' }],
    settings: { width: 800, height: 600, background: '#000000', showScore: true, actions: [{ name: 'Fire', keys: ['Space'] }] },
    objects: [
      {
        id: 'o-ship', name: 'Ship', sprite: { shape: 'emoji', emoji: '🚀', color: '#ffffff', w: 40, h: 40 },
        events: [
          { type: 'create', actions: [{ block: 'setSpeed', args: { h: 2, v: 0 } }] },
          { type: 'step', actions: [{ block: 'moveTowardObject', args: { object: 'Rock', speed: 2 } }, { block: 'moveBy', args: { dx: 'random(1, 3)', dy: 0 } }] },
          { type: 'tapSelf', actions: [{ block: 'addScore', args: { amount: 1 } }] },
        ],
        vars: [{ name: 'hp', value: 3 }, { name: 'speed', value: 3 }, { name: 'maxHp', value: 5 }],
        behaviours: [{ id: 'topDown', settings: { speed: 4 } }],
      },
      { id: 'o-rock', name: 'Rock', sprite: { shape: 'circle', color: '#888888', w: 50, h: 50 }, events: [], vars: [{ name: 'hp', value: 2 }] },
      { id: 'o-big', name: 'Big Rock', sprite: { shape: 'circle', color: '#666666', w: 120, h: 100 }, events: [] },
      { id: 'o-coin', name: 'Coin', sprite: { shape: 'emoji', emoji: '🪙', color: '#ffd700', w: 30, h: 30 }, events: [{ type: 'collision', param: 'Ship', actions: [] }] },
      { id: 'o-player', name: 'Player', playerPrefix: true, playable: true, sprite: { shape: 'emoji', emoji: '🙂', color: '#ffffff', w: 40, h: 40 }, events: [], behaviours: [{ id: 'platformer', settings: {} }] },
      { id: 'o-wall', name: 'Wall', sprite: { shape: 'rect', color: '#444444', w: 64, h: 64 }, events: [] },
    ],
    rooms: [
      { id: 'r1', name: 'Room 1', scene: [{ id: 'c1', objectId: 'o-ship', name: 'Ship1', x: 100, y: 100 }, { id: 'c2', objectId: 'o-player', name: 'Player_Player1', x: 50, y: 50 }, { id: 'c3', objectId: 'o-rock', name: 'Rock1', x: 400, y: 300 }] },
      { id: 'r2', name: 'Level 2', scene: [] },
    ],
    globals: [{ name: 'gold', value: 0 }, { name: 'level', value: 1 }],
    stories: [{ id: 's1', name: 'Intro', lines: [{ text: 'Hi' }] }],
    tables: [{ id: 't1', name: 'Loot', rows: [{ value: 'Coin', weight: 1 }] }],
  } as Project;
}

/** Two ships and no Ship (see the top). */
export function fleetGame(): Project {
  return {
    format: 'pocketforge', version: 1, name: 'fleet', assets: [sound('a-pop', 'pop')],
    settings: { width: 800, height: 600, background: '#000000', showScore: true },
    objects: [
      { id: 'o-red', name: 'Red Ship', sprite: { shape: 'emoji', emoji: '🚀', color: '#ff0000', w: 40, h: 40 }, events: [], vars: [{ name: 'hp', value: 3 }] },
      { id: 'o-blue', name: 'Blue Ship', sprite: { shape: 'emoji', emoji: '🛸', color: '#0000ff', w: 40, h: 40 }, events: [], vars: [{ name: 'hp', value: 3 }] },
      { id: 'o-rock', name: 'Rock', sprite: { shape: 'circle', color: '#888888', w: 50, h: 50 }, events: [] },
    ],
    rooms: [{ id: 'r1', name: 'Room 1', scene: [] }],
  } as Project;
}
