// samples/antFarm.ts
// ------------------------------------------------------------
// 🐜 ANT FARM: a starter for an ant game. The queen sits in the nest; every
// few seconds, if the colony has the food, she raises a new worker. Workers
// walk to the nearest food, bite off a piece, carry it home and add it to the
// colony's store -- so the colony grows as long as it's fed. Tap the ground
// to drop food. All in blocks (open any object's events).
//
// The ants are TRADDOMIUM's 3D models, walked by 🐜 Bug motion: their six
// legs in an insect's tripod, antennae swaying, jaws biting at the food.
// They move at their own legs' pace (👣 Walk toward: stride × steps a second, so
// their feet never slide) -- running to food, walking home with it.
// It shows off, too: ⏱ the FPS in the corner, ⏬ automatic quality, a cap on
// how many workers (and no new one while the game is slow), and 🖌 a Draw
// event (the crumb a worker carries).
// ------------------------------------------------------------
import type { Action, EventDef, ModelLook, ObjectDef, Project } from '../types';
import { blankProject, uid } from '../sample';
import { here } from '../modelStore';

const b = (block: string, args: Record<string, string | number> = {}): Action => ({ block, args });
const ev = (type: string, actions: Action[], param?: string): EventDef => ({ type, actions, ...(param !== undefined ? { param } : {}) });
const emoji = (id: string, name: string, e: string, size: number, events: EventDef[], extra: Partial<ObjectDef> = {}): ObjectDef =>
  ({ id, name, sprite: { shape: 'emoji', emoji: e, color: '#ffffff', w: size, h: size }, events, ...extra });
const at = (objectId: string, x: number, y: number) => ({ id: uid(), objectId, x, y });

/** A TRADDOMIUM bug, seen from above, walked by its skeleton. */
const bugLook = (name: string, file: string, keptId: string, extra: Partial<ModelLook> = {}): ModelLook => ({
  name, url: here(`models/${file}`), keptId, elevation: 90, yaw: 0, zoom: 1, light: 1.2, detail: 'auto', anims: [],
  bug: { on: true }, ...extra,
});
const model = (id: string, name: string, look: ModelLook, w: number, h: number, events: EventDef[], extra: Partial<ObjectDef> = {}): ObjectDef =>
  ({ id, name, sprite: { shape: 'model', model: look, color: '#c0392b', w, h }, events, ...extra });

export function antFarm(): Project {
  const p = blankProject('Ant Farm');
  p.settings.background = '#8a6845';
  p.settings.showScore = true;
  p.settings.scoreLabel = 'Food brought';
  p.settings.showFps = true;
  p.settings.autoQuality = true;
  p.settings.view3d = 90;
  p.globals = [{ name: 'food', value: 6 }, { name: 'ants', value: 0 }];
  p.tiles = [
    { id: 't-sprout', name: 'Sprout', emoji: '🌱' },
    { id: 't-pebble', name: 'Pebble', emoji: '🪨' },
    { id: 't-leaf', name: 'Leaf', emoji: '🍂' },
  ];

  p.objects = [
    // ---- the nest: where food is brought ----
    emoji('nest', 'Nest', '🕳️', 110, [], { layer: -1 }),
    // ---- 👑 the queen: raises a worker when the colony has 3 food (at most 30 workers, and not while the game is slow) ----
    model('queen', 'Queen', bugLook('Winged queen ant', 'queen-winged.glb', 'trad-queen', { bug: { on: true, wings: 0, jaws: 1.2 } }), 120, 120, [
      ev('create', [b('bugFeed', { on: 'on' })]),
      ev('step', [
        b('setGlobal', { name: 'ants', value: "game.count('Worker')" }),
        b('setHud', { text: '👑 {ants} ants · 🌾 {food} food · tap the ground to drop food' }),
      ]),
      ev('timer', [
        b('ifCode', { condition: 'food >= 3' }),
        b('capCopies', { n: 30, object: 'Worker' }),
        b('ifFps', { cmp: '>=', n: 40, which: 'fpsAverage' }),
        b('addGlobal', { name: 'food', amount: -3 }),
        b('spawn', { object: 'Worker', x: 'self.cx + random(-30, 30)', y: 'self.cy + random(-30, 30)' }),
        b('burst', { kind: 'hearts', emoji: '', count: 6, where: '' }),
        b('bugBite', {}),
      ], '4'),
      // 🐢 the game slowed down: say so (the queen waits until it's back)
      ev('fpsBelow', [b('message', { text: '🐢 Slow! The queen waits…', seconds: 1.5 })], '35'),
    ]),
    // ---- 🐜 a worker: to the nearest food, a bite, home with it ----
    model('worker', 'Worker', bugLook('Worker ant', 'worker.glb', 'trad-worker'), 56, 56, [
      ev('step', [
        b('ifThen', { what: 'carrying', op: '==', value: 0 }),
        b('walkToward', { object: 'Food', how: 'run' }),
        b('elseThen', {}),
        b('walkToward', { object: 'Nest', how: 'walk' }),
        b('endIf', {}),
      ]),
      ev('collision', [
        b('ifThen', { what: 'carrying', op: '==', value: 0 }),
        b('setVar', { name: 'carrying', value: 1 }),
        b('bugBite', {}),
        b('code', { code: '// the food gets smaller with each bite, and is gone after its last\nother.vars.left -= 1;\nif (other.vars.left <= 0) other.destroy();\nelse other.glideTo({ w: other.w * 0.85, h: other.h * 0.85 }, 0.25, \'out\');\n' }),
        b('endIf', {}),
      ], 'Food'),
      ev('collision', [
        b('ifThen', { what: 'carrying', op: '==', value: 1 }),
        b('setVar', { name: 'carrying', value: 0 }),
        b('addGlobal', { name: 'food', amount: 1 }),
        b('addScore', { amount: 1 }),
        b('endIf', {}),
      ], 'Nest'),
      // 🖌 the crumb it carries, drawn over it
      ev('draw', [
        b('ifThen', { what: 'carrying', op: '==', value: 1 }),
        b('drawText', { text: '🌾', x: 'self.cx - 9', y: 'self.y - 6', color: '#ffffff', size: 18 }),
        b('endIf', {}),
      ]),
    ], { vars: [{ name: 'carrying', value: 0 }], layer: 1 }),
    // ---- 🌾 food: five bites each ----
    emoji('food', 'Food', '🌾', 40, [
      ev('create', [b('code', { code: "self.emoji = ['🌾', '🍓', '🍬', '🍎', '🌻', '🍞'][irandom(0, 5)];\n" }), b('glideSize', { pct: 100, s: 0.4, ease: 'back' })]),
    ], { vars: [{ name: 'left', value: 5 }] }),
    // ---- the garden: food grows on its own, and a tap drops some ----
    emoji('garden', 'Garden', '🌿', 1, [
      ev('create', [b('code', { code: '// the garden itself is never seen\nself.visible = false;\n' })]),
      ev('timer', [
        b('capCopies', { n: 6, object: 'Food' }),
        b('spawn', { object: 'Food', x: 'random(360, game.width - 60)', y: 'random(20, game.height - 60)' }),
      ], '3'),
      ev('tapScreen', [
        b('capCopies', { n: 14, object: 'Food' }),
        b('spawn', { object: 'Food', x: 'game.pointer.x - 20', y: 'game.pointer.y - 20' }),
      ]),
    ]),
  ];

  const scene = [
    at('nest', 55, 145),
    at('queen', 50, 140),
    at('worker', 170, 120), at('worker', 180, 230), at('worker', 140, 300),
    at('food', 520, 90), at('food', 640, 260), at('food', 430, 300), at('food', 700, 60),
    at('garden', 0, 0),
  ];
  // a few sprouts, pebbles and leaves on the ground (tiles that don't block)
  const cells: Record<string, string> = {};
  const deco: [number, number, string][] = [[3, 1, 't-sprout'], [7, 8, 't-pebble'], [11, 2, 't-leaf'], [14, 7, 't-sprout'], [18, 4, 't-pebble'], [9, 5, 't-leaf'], [16, 1, 't-sprout'], [5, 9, 't-leaf']];
  for (const [x, y, t] of deco) cells[`${x},${y}`] = t;
  p.rooms = [{ id: uid(), name: 'Ant farm', scene, tiles: { size: 40, cells } }];
  return p;
}
