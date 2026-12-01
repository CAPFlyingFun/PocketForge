// points/turretSample.ts
// ------------------------------------------------------------
// 🔫 TURRET ON A HULL: a template made of blocks only (not a line of code) for 📍 points, 🔗 riding and 🪢 joints.
//   🛡 The Hull drives with the left joystick (or WASD / the arrow keys), leaving tyre tracks. As it's made it
//     makes its Turret and its Trailer.
//   🔫 The Turret 🔗 rides on the hull's "Turret" point by its own aim: its pivot is its ring (not its middle), so
//     it turns round the ring while the hull drives under it. It turns toward the last touch (or the mouse), and
//     while Fire is held (a touch anywhere but the joystick, a click, Space, a controller's RT), once it's lined
//     up, it makes a Shell at its "Muzzle" point, flying the way it faces -- ⏳ every 0.3 s.
//   🛒 The Trailer hangs from the hull's "Hitch" point by a 🪢 rope: towed, its front turned to the hitch.
//   📦 Crates turn up; shoot them.
// Open any node's 📍 Pivot & points to see (and move) its pivot and points.
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef, Project } from '../types';
import { blankProject, uid } from '../sample';
import type { PointFields } from '../points';

const b = (block: string, args: Record<string, string | number> = {}): Action => ({ block, args });
const ev = (type: string, actions: Action[], param?: string): EventDef => ({ type, actions, ...(param !== undefined ? { param } : {}) });
/** A picture drawn in SVG, as a data: URL (kept in the project like any picture). */
const svg = (w: number, h: number, body: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;

/** The hull: tracks top and bottom, its front plate on the right (its art faces right), the turret's seat. */
const HULL = svg(64, 44, '<rect x="2" y="1" width="60" height="10" rx="4" fill="#2b2d2f"/><rect x="2" y="33" width="60" height="10" rx="4" fill="#2b2d2f"/>'
  + '<path d="M6 6h52M6 38h52" stroke="#505457" stroke-width="2" stroke-dasharray="3 3"/>'
  + '<rect x="5" y="8" width="54" height="28" rx="5" fill="#6f7d3c" stroke="#3e4720" stroke-width="2"/>'
  + '<rect x="50" y="12" width="8" height="20" rx="2" fill="#87964c"/><circle cx="28" cy="22" r="11" fill="#5b6630"/>');
/** The turret: its ring on the left (its pivot), the barrel out to the right (its muzzle at the end). */
const TURRET = svg(50, 22, '<rect x="14" y="8" width="33" height="6" rx="2" fill="#3e4720" stroke="#2a3015"/>'
  + '<rect x="44" y="7" width="6" height="8" rx="1" fill="#2a3015"/>'
  + '<circle cx="11" cy="11" r="10" fill="#7f8f45" stroke="#3e4720" stroke-width="2"/><circle cx="8" cy="8" r="3" fill="#9aab58"/>');
/** A shell, its pivot at its back (so it starts at the muzzle and points out of it). */
const SHELL = svg(12, 6, '<rect x="0" y="0.5" width="9" height="5" rx="1.5" fill="#d9a520"/><path d="M8 0.5 L12 3 L8 5.5 Z" fill="#f2c94c"/>');
/** A trailer: a crate on wheels, its tow bar on the right (its front, and its pivot). */
const TRAILER = svg(30, 22, '<rect x="1" y="1" width="21" height="20" rx="3" fill="#8a6a3d" stroke="#4d3a1f" stroke-width="2"/>'
  + '<path d="M5 6h13M5 11h13M5 16h13" stroke="#4d3a1f" stroke-width="1.5"/><rect x="22" y="9.5" width="8" height="3" fill="#3a3a3a"/>');

/** A node drawn as one of those pictures. */
const pictured = (id: string, name: string, asset: string, w: number, hgt: number, events: EventDef[], points: PointFields, extra: Partial<ObjectDef> = {}): ObjectDef =>
  ({ id, name, sprite: { shape: 'image', assetId: asset, color: '#ffffff', w, h: hgt, facing: 0, ...points } as ObjectDef['sprite'], events, ...extra });

export function turretOnHull(): Project {
  const p = blankProject('Turret on a Hull');
  Object.assign(p.settings, {
    width: 800, height: 450, background: '#5d6b45', showScore: true, scoreLabel: 'Crates', fit: 'more',
    // (🔥 Fire: a touch anywhere that isn't a joystick or UI, a click, Space, a controller's RT or A)
    actions: [{ name: 'Fire', keys: ['Space', 'Pad RT', 'Pad A'], tap: true }],
  });
  const art = { hull: uid(), turret: uid(), shell: uid(), trailer: uid() };
  p.assets = [
    { id: art.hull, name: 'hull', mime: 'image/svg+xml', dataUrl: HULL },
    { id: art.turret, name: 'turret', mime: 'image/svg+xml', dataUrl: TURRET },
    { id: art.shell, name: 'shell', mime: 'image/svg+xml', dataUrl: SHELL },
    { id: art.trailer, name: 'trailer', mime: 'image/svg+xml', dataUrl: TRAILER },
  ];
  p.objects = [
    // ---- 🛡 the hull: drives, and makes its turret and its trailer ----
    pictured('hull', 'Hull', art.hull, 64, 44, [
      ev('create', [
        b('spawn', { object: 'Turret', x: 'self.x', y: 'self.y' }),
        b('spawn', { object: 'Trailer', x: 'self.x - 42', y: 'self.y + 11' }),
        b('message', { text: 'Drive: left stick / WASD · Aim + fire: touch or click', seconds: 3 }),
      ]),
      ev('step', [
        b('tankDrive', { stick: 'left', speed: 2.2, turn: 3, mode: 'point' }),
        b('trail', { mark: '', gap: 12, seconds: 4, size: 0 }),
        b('keepInside', {}),
      ]),
    ], {
      // 📍 where the turret sits (a little behind its middle) and where the trailer's rope is tied (its back)
      points: [{ name: 'Turret', x: 0.4375, y: 0.5 }, { name: 'Hitch', x: 0, y: 0.5 }],
    }, { layer: 2, playable: true }),
    // ---- 🔫 the turret: rides on the hull's Turret point by its own aim, fires from its Muzzle ----
    pictured('turret', 'Turret', art.turret, 50, 22, [
      ev('create', [b('attachAtPoint', { object: 'Hull', point: 'Turret', turn: 'own', back: 1.5, scale: 'yes', draw: 'above', dies: 'yes', ahead: 0, left: 0 })]),
      // (it turns toward the last touch -- or the mouse -- 8° a frame, round its ring)
      ev('step', [b('aimFinger', { turn: 8, when: 'last', smooth: 0 })]),
      // (Fire held: once it's lined up on the finger, a shell every 0.3 s from the barrel's end)
      ev('actionHold', [
        b('ifAimed', { target: '', deg: 20, range: 0 }),
        b('ifReady', { name: 'fire', seconds: 0.3 }),
        b('spawnAtPoint', { object: 'Shell', point: 'Muzzle', speed: 10, turn: 0, spread: 2 }),
      ], 'Fire'),
    ], {
      // 📍 its pivot is its ring (it turns round it); its Muzzle is the barrel's end
      pivot: { x: 0.22, y: 0.5 },
      points: [{ name: 'Muzzle', x: 1, y: 0.5 }],
    }),
    // ---- 🟡 a shell ----
    pictured('shell', 'Shell', art.shell, 12, 6, [
      ev('offscreen', [b('destroySelf', {})]),
      ev('collision', [b('destroyOther', {}), b('addScore', { amount: 1 }), b('burst', { kind: 'sparks', emoji: '', count: '', where: '' }), b('destroySelf', {})], 'Crate'),
    ], { pivot: { x: 0, y: 0.5 } }, { layer: 3, minimap: 'hide' }),
    // ---- 🛒 the trailer: towed on a rope from the hull's Hitch ----
    pictured('trailer', 'Trailer', art.trailer, 30, 22, [
      ev('create', [b('joinTo', { object: 'Hull', point: 'Hitch', kind: 'rope', length: '', turn: 'toward', friction: 0.12, stiffness: 0.1, damping: 0.1, dies: 'yes' })]),
    ], { pivot: { x: 1, y: 0.5 } }, { layer: 1 }),
    // ---- 📦 crates to shoot, and what makes them ----
    { id: 'crate', name: 'Crate', sprite: { shape: 'emoji', emoji: '📦', color: '#ffffff', w: 34, h: 34 }, events: [], layer: 1 },
    { id: 'spawner', name: 'Spawner', sprite: { shape: 'none', color: '#ffffff', w: 32, h: 32 }, events: [
      ev('timer', [b('capCopies', { n: 6, object: 'Crate' }), b('spawnRandom', { object: 'Crate' })], '1.5-3'),
    ] },
  ];
  p.rooms = [{ id: uid(), name: 'Yard', scene: [{ id: uid(), objectId: 'hull', x: 368, y: 203 }, { id: uid(), objectId: 'spawner', x: 8, y: 8 }] }];
  delete p.scene;
  return p;
}
