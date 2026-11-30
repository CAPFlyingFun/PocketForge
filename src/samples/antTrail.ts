// samples/antTrail.ts
// ------------------------------------------------------------
// 🐜 ANT TRAIL: states, wandering, carrying, flocking and smooth random -- all in blocks.
//   🐜 Workers WANDER (state "search") until food is near, PICK IT UP (state "carry"), walk it home and
//      DELIVER it (+1 🍃), then search again.
//   👑 The queen is 🎮 PLAYABLE: the joystick (or arrow keys) walks her.
//   🪲 Guard beetles FLOCK after the player, each drifting its own way.
//   ✨ A firefly drifts by smooth random (noise) -- in code: x = 400 + wobble(-160, 160, 0.15).
// Turn on 🐞 while playing to see each one's state and what it carries over its head.
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef, Project } from '../types';
import { blankProject, uid } from '../sample';

const b = (block: string, args: Record<string, string | number> = {}): Action => ({ block, args });
const ev = (type: string, actions: Action[], param?: string): EventDef => ({ type, actions, ...(param !== undefined ? { param } : {}) });
const node = (id: string, name: string, e: string, size: number, events: EventDef[], extra: Partial<ObjectDef> = {}): ObjectDef =>
  ({ id, name, sprite: { shape: 'emoji', emoji: e, color: '#ffffff', w: size, h: size, facing: 180 }, events, ...extra });
const at = (objectId: string, x: number, y: number) => ({ id: uid(), objectId, x, y });

export function antTrail(): Project {
  const p = blankProject('Ant Trail');
  p.settings.background = '#7a5b3a';
  p.settings.showScore = false;
  p.globals = [{ name: 'food', value: 0 }];
  p.objects = [
    // ---- 🕳️ the anthill: food grows round the garden every few seconds ----
    node('hill', 'Anthill', '🕳️', 44, [
      ev('timer', [
        b('capCopies', { n: 10, object: 'Food' }),
        b('spawn', { object: 'Food', x: 'random(40, game.width - 40)', y: 'random(40, game.height - 40)' }),
      ], '2-4'),
    ]),
    // ---- 🍃 food ----
    node('food', 'Food', '🍃', 18, [], { layer: 2 }),
    // ---- 🐜 a worker: search → carry → deliver → search ----
    node('ant', 'Ant', '🐜', 22, [
      ev('create', [b('setState', { state: 'search' })]),
      ev('stateStep', [
        b('wander', { speed: 1.2, turn: 5, stay: 'room', radius: 200, home: '' }),
        b('angleFromDir', {}),
        b('pickUp', { object: 'Food', range: 26, ahead: '' }),
        b('ifCarrying', { is: 'is', object: 'Food' }),
        b('setState', { state: 'carry' }),
      ], 'search'),
      // (it smells food close by, and heads for it)
      ev('stateStep', [b('ifNear', { object: 'Food', px: 110 }), b('moveTowardObject', { object: 'Food', speed: 1.2 })], 'search'),
      // (its wandering speed stops: now it walks straight home)
      ev('stateEnter', [b('setSpeed', { h: 0, v: 0 })], 'carry'),
      // (what it carried is gone -- another took it, or it was destroyed: back to searching)
      ev('stateStep', [b('ifCarrying', { is: 'not', object: '' }), b('setState', { state: 'search' })], 'carry'),
      ev('stateStep', [
        b('moveTowardObject', { object: 'Anthill', speed: 1.5 }),
        b('angleFromDir', {}),
        b('ifCarrying', { is: 'is', object: 'Food' }),
        b('ifNear', { object: 'Anthill', px: 26 }),
        b('dropIt', { how: 'deliver' }),
        b('addVar', { name: 'food', of: 'global', amount: 1 }),
        b('setState', { state: 'search' }),
      ], 'carry'),
    ], { layer: 3 }),
    // ---- 👑 the queen: 🎮 playable ----
    node('queen', 'Queen', '🐜', 36, [
      ev('step', [b('joystick', { speed: 2.5, stick: 'left', frame: 'screen' }), b('angleFromDir', {}), b('keepInside', {})]),
    ], { playable: true, layer: 4 }),
    // ---- 🪲 guards: flock after the player ----
    node('guard', 'Guard', '🪲', 20, [
      ev('step', [b('flock', { object: 'Guard', toward: 'player', speed: 2.2, spread: 26, turn: 7 }), b('angleFromDir', {})]),
    ], { layer: 3 }),
    // ---- ✨ a firefly: drifting by smooth random (noise), in code ----
    node('fly', 'Firefly', '✨', 16, [
      ev('step', [b('code', { code: '// 🌊 smooth random: each a different lane, so x and y drift apart\nx = game.width / 2 + wobble(-game.width / 3, game.width / 3, 0.15);\ny = 60 + wobble(-30, 30, 0.25, 1);\n' })]),
    ], { layer: 5 }),
  ];
  const scene = [
    at('hill', 380, 180),
    at('ant', 300, 120), at('ant', 460, 260), at('ant', 220, 300), at('ant', 560, 120), at('ant', 380, 320),
    at('food', 120, 80), at('food', 680, 320), at('food', 650, 80), at('food', 140, 330),
    at('queen', 420, 210),
    at('guard', 470, 190), at('guard', 490, 220), at('guard', 450, 240), at('guard', 500, 180),
    at('fly', 400, 60),
  ];
  p.rooms = [{
    id: uid(), name: 'Garden', scene,
    ui: [{ id: uid(), name: 'Food', kind: 'text', space: 'screen', x: 0, y: 6, w: 200, h: 28, pin: 'tc', text: '🍃 {global.food}', size: 20, colour: '#ffffff', font: 'rounded', align: 'center', valign: 'middle', shadow: true } as any],
  }];
  delete p.scene;
  return p;
}
