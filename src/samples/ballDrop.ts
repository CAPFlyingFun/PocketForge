// samples/ballDrop.ts
// ------------------------------------------------------------
// 🎱 BALL DROP PLAYGROUND: the physics tools in one small game to change (Joshua, 2026-12-03: "make it a generic random
// drop from anywhere to test it, then later, can spawn at the cup or any drop point… can apply to like a marble game
// where it falls down a track like those types you can put on walls or magnetic on refrigerators"). Nothing in it is
// special: every node is ready-made behaviours and plain blocks.
//   Room 1 · Drop       balls fall at random along the top (🏭 Spawner), bounce through 🔵 pegs, through 🔢 gates
//                       (×2, +3, a sliding ×3, a −10 that's used up), down a funnel of two ramps into a 🪣 cup you drag
//                       (🎱 moved cup + ✋ Draggable across only). The cup counts what's in it (👥 how many touch me).
//   Room 2 · Marble run tracks along drawn paths (🛤 a 🎱 Physics body track each), zigzagging down a wall; marbles
//                       dropped at the top-left roll from one to the next into a box.
// Both rooms: walls at the sides; a ball fallen out of the room is gone. ⚙️ Game › 🎱 Physics switches the engine.
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef, Project, UiNode } from '../types';
import type { BehaviourUse, Settings } from '../behaviours/types';
import { blankProject, uid } from '../sample';

const b = (block: string, args: Record<string, string | number> = {}): Action => ({ block, args });
const code = (text: string): Action => ({ block: 'code', args: { code: text } });
const ev = (type: string, actions: Action[], param?: string): EventDef => ({ type, actions, ...(param !== undefined ? { param } : {}) });
const use = (id: string, settings: Settings = {}): BehaviourUse => ({ id, settings });
const at = (objectId: string, x: number, y: number, own?: Record<string, unknown>) => ({ id: uid(), objectId, x, y, ...(own ? { own } : {}) });
const shape = (id: string, name: string, kind: 'rect' | 'circle' | 'emoji' | 'none', w: number, h: number, color: string, extra: Partial<ObjectDef> = {}, emoji = ''): ObjectDef =>
  ({ id, name, sprite: { shape: kind, color, w, h, ...(emoji ? { emoji } : {}) } as ObjectDef['sprite'], events: [], ...extra });

/** 🎱 The two rooms' nodes, their rooms and a button to go between them. */
export function ballDrop(): Project {
  const p = blankProject('Ball Drop Playground');
  Object.assign(p.settings, { width: 400, height: 800, hold: 'upright', background: '#1b2333', showScore: false });
  p.objects = [
    // ⚪ the ball: falls, bounces, rolls (gone once it falls out of the room)
    shape('ball', 'Ball', 'emoji', 14, 14, '#ffffff', { behaviours: [use('physicsBody', { kind: 'falls', shape: 'round', bounce: 35, friction: 20 })], layer: 3 } as Partial<ObjectDef>, '⚪'),
    // 🔵 a peg: fixed, round, bouncy
    shape('peg', 'Peg', 'circle', 12, 12, '#5aa9ff', { behaviours: [use('physicsBody', { kind: 'fixed', shape: 'round', bounce: 55 })] } as Partial<ObjectDef>),
    // 🧱 walls and ramps: fixed boxes (a ramp is a wall turned in the room)
    shape('wall', 'Wall', 'rect', 20, 800, '#2c3a55', { behaviours: [use('physicsBody', { kind: 'fixed', shape: 'box', bounce: 20 })] } as Partial<ObjectDef>),
    shape('ramp', 'Ramp', 'rect', 170, 12, '#3f5478', { behaviours: [use('physicsBody', { kind: 'fixed', shape: 'box', bounce: 10, friction: 10 })] } as Partial<ObjectDef>),
    // 🔢 gates: what passes through is multiplied, added to, taken away (balls pass through them: no body)
    shape('gate2', 'Gate x2', 'rect', 150, 22, '#2f9e5a88', { behaviours: [use('gate', { what: 'Ball', op: 'times', amount: 2 })], layer: 1 } as Partial<ObjectDef>),
    shape('gate3', 'Gate plus3', 'rect', 150, 22, '#2f7f9e88', { behaviours: [use('gate', { what: 'Ball', op: 'plus', amount: 3 })], layer: 1 } as Partial<ObjectDef>),
    shape('gateSlide', 'Gate x3 sliding', 'rect', 110, 22, '#9e7a2f88', { behaviours: [use('gate', { what: 'Ball', op: 'times', amount: 3, slide: 110, speed: 1.6 })], layer: 1 } as Partial<ObjectDef>),
    shape('gateMinus', 'Gate minus10', 'rect', 120, 22, '#9e2f3f88', { behaviours: [use('gate', { what: 'Ball', op: 'minus', amount: 10 })], layer: 1 } as Partial<ObjectDef>),
    // 🪣 the cup: moved by you (dragged across), it carries and pushes the balls; it counts what's in it
    shape('cup', 'Cup', 'none', 130, 80, '#d9a441', {
      behaviours: [use('physicsBody', { kind: 'moved', shape: 'cup', wall: 10, bounce: 0, friction: 60, draws: true, fill: '#d9a441' }), use('draggable', { axis: 'x', start: 'now' })],
      events: [ev('step', [b('countTouching', { object: 'Ball', into: 'inCup' })])],
      layer: 2,
    } as Partial<ObjectDef>),
    // 🏭 the dropper: a ball at a random place along the top, every fifth of a second, never more than 250 at once
    shape('dropper', 'Dropper', 'none', 32, 32, '#ffffff', {
      behaviours: [use('spawner', { what: 'Ball', every: '0.2', where: 'top', most: 250 })],
      events: [ev('step', [code("game.hud = `⚪ ${game.count('Ball')} balls · 🪣 ${global.inCup ?? 0} in the cup · drag the cup`;\n")])],
    } as Partial<ObjectDef>),
    // 🛤 a marble run's track: a 🎱 track along a path drawn in the room (one node each: its path)
    ...[1, 2, 3, 4, 5].map((n) => shape(`track${n}`, `Track ${n}`, 'none', 16, 16, '#ffffff', {
      behaviours: [use('physicsBody', { kind: 'fixed', shape: 'path', path: `Run ${n}`, thick: 8, bounce: 10, friction: 15, colour: '#e8c07a' })],
    } as Partial<ObjectDef>)),
    // 🔴 marbles for the run, dropped at the top-left
    shape('marble', 'Marble', 'emoji', 18, 18, '#ffffff', { behaviours: [use('physicsBody', { kind: 'falls', shape: 'round', bounce: 20, friction: 10, weight: 2 })], layer: 3 } as Partial<ObjectDef>, '🔴'),
    shape('marbler', 'Marble Dropper', 'none', 32, 32, '#ffffff', {
      behaviours: [use('spawner', { what: 'Marble', every: '0.8', where: 'here', most: 60 })],
      events: [ev('step', [code("game.hud = `🔴 ${game.count('Marble')} marbles · 📦 ${global.inBox ?? 0} in the box`;\n")])],
    } as Partial<ObjectDef>),
    shape('box', 'Box', 'none', 160, 70, '#7a5a3a', {
      behaviours: [use('physicsBody', { kind: 'fixed', shape: 'cup', wall: 10, bounce: 0, draws: true, fill: '#a0784c' })],
      events: [ev('step', [b('countTouching', { object: 'Marble', into: 'inBox' })])],
    } as Partial<ObjectDef>),
  ];
  p.globals = [{ name: 'inCup', value: 0 }, { name: 'inBox', value: 0 }];
  // 🔵 pegs in staggered rows
  const pegs: ReturnType<typeof at>[] = [];
  for (let row = 0; row < 6; row++) for (let k = 0; k < 7; k++) {
    const x = 40 + k * 52 + (row % 2 ? 26 : 0);
    if (x < 30 || x > 360) continue;
    pegs.push(at('peg', x - 6, 120 + row * 42));
  }
  const walls = [at('wall', -20, 0), at('wall', 400, 0)];
  // (a button to go between the rooms)
  const next = (label: string): UiNode[] => {
    const id = uid();
    return [
      { id, name: 'Next', kind: 'panel', space: 'screen', x: -12, y: 44, w: 150, h: 40, pin: 'tr', fill: '#2d6cdf', round: 20 } as unknown as UiNode,
      { id: uid(), name: 'NextLabel', kind: 'text', space: 'screen', parent: id, x: 0, y: 0, w: 150, h: 40, text: label, size: 16, colour: '#ffffff', align: 'center', valign: 'middle' } as unknown as UiNode,
    ];
  };
  p.rooms = [
    {
      id: uid(), name: 'Drop', ui: next('🛤 Marble run ➡'),
      scene: [
        at('dropper', 0, 0), ...walls, ...pegs,
        at('gate2', 30, 400), at('gate3', 220, 400),
        at('gateSlide', 145, 480), at('gateMinus', 140, 560),
        // (a funnel: two ramps turned toward the middle)
        at('ramp', 10, 640, { angle: -20 }), at('ramp', 220, 640, { angle: 20 }),
        at('cup', 135, 700),
      ],
    } as never,
    {
      id: uid(), name: 'Marble run', ui: next('⚪ Ball drop ➡'),
      paths: [
        { id: uid(), name: 'Run 1', points: [{ x: 20, y: 150 }, { x: 200, y: 185 }, { x: 330, y: 215 }] },
        { id: uid(), name: 'Run 2', points: [{ x: 385, y: 265 }, { x: 220, y: 300 }, { x: 70, y: 335 }] },
        { id: uid(), name: 'Run 3', points: [{ x: 15, y: 385 }, { x: 180, y: 420 }, { x: 330, y: 455 }] },
        { id: uid(), name: 'Run 4', points: [{ x: 385, y: 505 }, { x: 220, y: 540 }, { x: 70, y: 575 }] },
        { id: uid(), name: 'Run 5', points: [{ x: 15, y: 625 }, { x: 150, y: 655 }, { x: 230, y: 670 }] },
      ],
      scene: [
        at('marbler', 30, 70), ...walls,
        at('track1', 12, 142), at('track2', 377, 257), at('track3', 7, 377), at('track4', 377, 497), at('track5', 7, 617),
        at('box', 220, 700),
      ],
    } as never,
  ];
  delete (p as { scene?: unknown }).scene;
  // ➡ the button: the next room
  const ctrl = shape('controller', 'Controller', 'none', 32, 32, '#ffffff', { events: [ev('uiRelease', [code("game.gotoRoom(game.room === 'Drop' ? 'Marble run' : 'Drop', 'fade');\n")], 'Next')] } as Partial<ObjectDef>);
  p.objects.push(ctrl);
  for (const r of p.rooms!) r.scene.unshift(at('controller', 0, 0) as never);
  return p;
}
