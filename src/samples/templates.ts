// samples/templates.ts
// ------------------------------------------------------------
// 🧩 NEW FROM TEMPLATE: small working games to change, not finished ones. Each is a handful of nodes with plain
// blocks (and a little code where code is clearer), so opening any node shows how it works.
//   🏃 Platformer   🏎 Top-down racer   🗼 Tower defense   💎 Match-3   🏃‍♂️ Endless runner   🎯 Twin-stick shooter
// (🛡 Tank battle is in tankBattle.ts.)
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef, Project, TileDef, UiNode } from '../types';
import { blankProject, uid } from '../sample';
import { turretOnHull } from '../points/turretSample';
import { gameShell } from './gameShell';
import { antBag2 } from './antBag2';
import { antBag3d } from './antBag3d';
import { ballDrop } from './ballDrop';
import { pegKnights } from './pegKnights';

const b = (block: string, args: Record<string, string | number> = {}): Action => ({ block, args });
const code = (text: string): Action => ({ block: 'code', args: { code: text } });
/** 🗂 An event in a named group (the events list folds a group to one line). */
const grouped = (group: string, e: EventDef): EventDef => ({ ...e, group });
const ev = (type: string, actions: Action[], param?: string): EventDef => ({ type, actions, ...(param !== undefined ? { param } : {}) });
const node = (id: string, name: string, e: string, size: number, events: EventDef[], extra: Partial<ObjectDef> = {}, facing = 0): ObjectDef =>
  ({ id, name, sprite: { shape: 'emoji', emoji: e, color: '#ffffff', w: size, h: size, ...(facing ? { facing } : {}) }, events, ...extra });
const hidden = (id: string, name: string, events: EventDef[]): ObjectDef => ({ id, name, sprite: { shape: 'none', color: '#ffffff', w: 32, h: 32 }, events });
const at = (objectId: string, x: number, y: number) => ({ id: uid(), objectId, x, y });
/** A line of text pinned to the screen. */
const label = (name: string, text: string, pin: string, x = 0, y = 6, w = 300, size = 18): UiNode =>
  ({ id: uid(), name, kind: 'text', space: 'screen', x, y, w, h: 28, pin, text, size, colour: '#ffffff', font: 'rounded', align: 'center', valign: 'middle', shadow: true } as any);
/** A round on-screen button (an action's UI) with an emoji on it. */
const button = (name: string, emoji: string, pin: string, x: number, y: number, fill: string): UiNode[] => {
  const id = uid();
  return [
    { id, name, kind: 'panel', space: 'screen', x, y, w: 76, h: 76, pin, fill, round: 38 } as any,
    { id: uid(), name: name + 'Label', kind: 'text', space: 'screen', parent: id, x: 0, y: 0, w: 76, h: 76, text: emoji, size: 30, colour: '#ffffff', align: 'center', valign: 'middle' } as any,
  ];
};
const room = (p: Project, name: string, scene: ReturnType<typeof at>[], extra: Record<string, unknown> = {}) => {
  p.rooms = [{ id: uid(), name, scene, ...extra } as any];
  delete p.scene;
};

// ============================================================
// 🏃 PLATFORMER: run (⬅➡ / the stick), 🦘 Jump (Space, ⬆, W, the button, a controller's A), collect ⭐, stomp 🐌,
// reach the 🏁. Solid tiles are the ground and platforms.
// ============================================================
export function platformer(): Project {
  const p = blankProject('Platformer');
  Object.assign(p.settings, { width: 800, height: 400, background: '#8cc6ec', showScore: true, lives: 3, fit: 'more',
    actions: [{ name: 'Jump', keys: ['Space', 'Up', 'W', 'Pad A'], ui: ['JumpButton'] }] });
  p.tiles = [
    { id: 't-grass', name: 'Grass', color: '#4f9a3c', solid: true },
    { id: 't-dirt', name: 'Dirt', color: '#7a5634', solid: true },
    { id: 't-brick', name: 'Bricks', emoji: '🧱', solid: true },
  ] as TileDef[];
  p.objects = [
    node('hero', 'Hero', '🦊', 36, [
      ev('create', [b('gravity', { g: 0.55 })]),
      ev('step', [
        b('joySpeed', { speed: 3.5, how: 'side' }),
        b('flipToMove', {}),
        code("// fell off the world: lose a life, start the room again (none left: game over)\nif (y > game.height + 100) { game.lives -= 1; if (game.lives > 0) game.restartRoom(); else game.gameOver('Out of lives'); }\n"),
      ]),
      ev('actionPress', [b('jump2d', { power: 11 })], 'Jump'),
      ev('collision', [b('destroyOther', {}), b('addScore', { amount: 10 }), b('burst', { kind: 'stars', emoji: '', count: '', where: 'other' })], 'Star'),
      // (landing on a snail from above stomps it; walking into it costs a life)
      ev('collision', [code("if (self.vspeed > 0 && self.cy < other.cy - 6) {\n  other.burst('dust'); other.destroy();\n  self.vspeed = -8;\n  game.score += 25;\n} else {\n  game.lives -= 1;\n  if (game.lives > 0) game.restartRoom(); else game.gameOver('Out of lives');\n}\n")], 'Snail'),
      ev('collision', [b('youWin', { text: '🏁 You made it! 🎉' })], 'Flag'),
    ], { playable: true, solidTiles: true, layer: 2 }),
    node('star', 'Star', '⭐', 28, []),
    node('snail', 'Snail', '🐌', 32, [
      ev('create', [b('gravity', { g: 0.5 }), b('setSpeed', { h: -1, v: 0 })]),
      // (turns round at a wall)
      ev('step', [code('if (self.onWall) self.hspeed = -self.hspeed || 1;\n'), b('flipToMove', {})]),
    ], { solidTiles: true }, 180),
    node('flag', 'Flag', '🏁', 40, []),
  ];
  const cells: Record<string, string> = {};
  for (let cx = 0; cx < 70; cx++) if (cx < 18 || cx > 21) { cells[`${cx},9`] = 't-grass'; cells[`${cx},10`] = 't-dirt'; }
  for (const [x0, y, n] of [[7, 6, 3], [13, 4, 3], [18, 6, 4], [26, 5, 3], [33, 3, 3], [40, 6, 4], [48, 4, 3], [55, 6, 3]] as const) for (let i = 0; i < n; i++) cells[`${x0 + i},${y}`] = 't-brick';
  for (let cy = 6; cy < 9; cy++) cells[`30,${cy}`] = 't-brick';
  room(p, 'Level 1', [
    at('hero', 60, 300),
    ...[[8, 5], [14, 3], [19, 5], [27, 4], [34, 2], [41, 5], [49, 3], [56, 5], [62, 8]].map(([cx, cy]) => at('star', cx * 40 + 6, cy * 40 + 6)),
    at('snail', 900, 320), at('snail', 1500, 320), at('snail', 2100, 320),
    at('flag', 66 * 40, 8 * 40),
  ], { width: 2800, height: 440, camera: { follow: '@player', smooth: 0.8 }, tiles: { size: 40, cells },
    ui: [...button('JumpButton', '🦘', 'br', 40, 40, '#5c9ded')] });
  return p;
}

// ============================================================
// 🏎 TOP-DOWN RACER: 🛡 drive (point the left stick / arrows the way to go), 3 laps through the checkpoints, off the road is slow, the
// 🚙 rival follows the racing line (a path).
// ============================================================
export function racer(): Project {
  const p = blankProject('Racer');
  const W = 1600, H = 1000, C = 40;
  Object.assign(p.settings, { width: 800, height: 400, background: '#4c8a3d', showScore: false, minimap: 'tr', fit: 'more' });
  p.tiles = [
    { id: 't-road', name: 'Road', color: '#5b5e66' },
    { id: 't-tyres', name: 'Tyres', emoji: '⚫', solid: true },
  ] as TileDef[];
  // the track: a ring between two ellipses, a wall of tyres round its outside and its inside
  const cells: Record<string, string> = {};
  const cx0 = W / 2, cy0 = H / 2, ax = 640, ay = 380, road = 150;
  const inRing = (x: number, y: number, grow: number) => {
    const o = ((x - cx0) / (ax + grow)) ** 2 + ((y - cy0) / (ay + grow)) ** 2, i = ((x - cx0) / (ax - road - grow)) ** 2 + ((y - cy0) / (ay - road - grow)) ** 2;
    return o <= 1 && i >= 1;
  };
  for (let gy = 0; gy < H / C; gy++) for (let gx = 0; gx < W / C; gx++) {
    const x = gx * C + C / 2, y = gy * C + C / 2;
    if (inRing(x, y, 0)) cells[`${gx},${gy}`] = 't-road';
    else if (inRing(x, y, C)) cells[`${gx},${gy}`] = 't-tyres';
  }
  // the racing line: round the middle of the road
  const line = Array.from({ length: 24 }, (_, k) => { const a = (k / 24) * Math.PI * 2; return { x: Math.round(cx0 + Math.cos(a) * (ax - road / 2)), y: Math.round(cy0 + Math.sin(a) * (ay - road / 2)) }; });
  p.objects = [
    node('car', 'Car', '🏎️', 40, [
      ev('create', [b('setVar', { name: 'next', of: '', value: 0 }), b('setVar', { name: 'lap', of: '', value: 1 })]),
      ev('step', [
        // 🛡 point the stick the way to go (up the screen is up): it turns that way and drives -- whichever way the
        // car is facing. (🚗 Steer's left / right turn it from its own nose, which only feels right with a camera
        // that turns with it.) Joshua's, 2026-12-01: speed 5, turning 6° a frame, auto.
        b('tankDrive', { stick: 'left', speed: 5, turn: 6, mode: 'auto' }),
        b('trail', { mark: '', gap: 16, seconds: 2, size: 0 }),
        // (after the drive, which sets its speed afresh each frame: before it, the grass slowed nothing)
        code("// off the road: the grass slows it down\nif (game.tileAt(self.cx, self.cy) !== 'Road') self.speed *= 0.6;\n"),
      ]),
      // (the checkpoints in order: past the last, a lap)
      ev('collision', [code("if (other.vars.n !== self.vars.next) return;\nself.vars.next = (self.vars.next + 1) % 4;\nif (self.vars.next === 1 && other.vars.n === 0 && self.vars.started) {\n  // (the third lap finished: won, the lap counter left at 3 of 3)\n  if (self.vars.lap >= 3) game.win(`🏁 3 laps in ${Math.round(game.time)} s!`);\n  else { self.vars.lap += 1; game.message(`Lap ${self.vars.lap} of 3`, 1.2); }\n}\nself.vars.started = true;\n")], 'Checkpoint'),
    ], { playable: true, solidTiles: true, layer: 3, vars: [{ name: 'next', value: 0 }, { name: 'lap', value: 1 }] }, 180),
    node('rival', 'Rival', '🚙', 40, [
      ev('create', [b('followPath', { path: 'Racing line', speed: 3.6, mode: 'loop' })]),
      ev('step', [b('angleFromDir', {})]),
    ], { layer: 3 }, 180),
    { ...hidden('check', 'Checkpoint', []), sprite: { shape: 'none', color: '#ffffff', w: 60, h: road + 40 } },
  ];
  // four checkpoints round the track: 0 at the start line (the bottom), then right, top, left
  const cps = [[cx0, cy0 + ay - road / 2], [cx0 + ax - road / 2, cy0], [cx0, cy0 - ay + road / 2], [cx0 - ax + road / 2, cy0]];
  const scene = [
    // (just past the start line: it crosses it at once, which starts lap 1)
    at('car', cx0 + 50, cy0 + ay - road / 2 - 20), at('rival', line[6].x, line[6].y),
    ...cps.map(([x, y]) => at('check', x - 30, y - (road + 40) / 2)),
  ];
  room(p, 'Track', scene, { width: W, height: H, camera: { follow: '@player', smooth: 0.85 }, tiles: { size: C, cells }, paths: [{ id: uid(), name: 'Racing line', points: line, closed: true }],
    ui: [label('Lap', 'Lap {player.lap} of 3', 'tc')] });
  // (each checkpoint's number, set as it's made: placed copies have no variables of their own)
  p.objects.find((o) => o.id === 'check')!.events.push(ev('create', [code("// numbered by where it is round the track: 0 the start line, then 1, 2, 3\nconst a = Math.atan2(self.cy - 500, self.cx - 800);\n// (0 the bottom, then the way the cars go: left 1, top 2, right 3)\nself.vars.n = Math.round(((a - Math.PI / 2 + Math.PI * 4) % (Math.PI * 2)) / (Math.PI / 2)) % 4;\n")]));
  return p;
}

// ============================================================
// 🗼 TOWER DEFENSE: 🐛 bugs walk the road (a path); tap the grass to build a 🗼 (💰 30) that shoots the nearest;
// a bug reaching the end costs a ❤️. Waves get bigger.
// ============================================================
export function towerDefense(): Project {
  const p = blankProject('Tower defense');
  Object.assign(p.settings, { width: 800, height: 400, background: '#6aa84f', showScore: false, fit: 'more' });
  p.globals = [{ name: 'coins', value: 80 }, { name: 'lives', value: 10 }, { name: 'price', value: 30 }, { name: 'wave', value: 0 }];
  const road = [{ x: -30, y: 90 }, { x: 220, y: 90 }, { x: 220, y: 300 }, { x: 480, y: 300 }, { x: 480, y: 110 }, { x: 680, y: 110 }, { x: 680, y: 330 }, { x: 830, y: 330 }];
  p.objects = [
    node('bug', 'Bug', '🐛', 30, [
      ev('create', [b('setVar', { name: 'hp', of: '', value: 'Math.min(12, 2 + global.wave)' }), b('followPath', { path: 'Road', speed: 1.3, mode: 'once' })]),
      ev('step', [b('angleFromDir', {})]),
      ev('pathEnd', [b('addVar', { name: 'lives', of: 'global', amount: -1 }), b('destroySelf', {}), code("if (global.lives <= 0) game.gameOver('🐛 The bugs got through!');\n")], 'Road'),
      ev('collision', [b('destroyOther', {}), b('addVar', { name: 'hp', of: '', amount: -1 }), b('flash', { seconds: 0.15 }),
        code("if (hp <= 0) { self.burst('sparks'); global.coins += 5; self.destroy(); }\n")], 'Dart'),
    ], { vars: [{ name: 'hp', value: 3 }], layer: 2 }, 180),
    // 🗼 a tower: ✋ held for half a second it's picked up and moves cell by cell (🧲 Draggable + Grid snapping);
    // dropped on the 🗑️ bin it's sold, on the road it goes back; tapped, ⭐ upgraded (it fires faster and further)
    node('tower', 'Tower', '🗼', 36, [
      grouped('🔫 Firing', ev('step', [
        b('ifNear', { object: 'Bug', px: 'range' }),
        b('ifReady', { name: 'fire', seconds: 'rate' }),
        code("// a dart at the nearest bug (the tower itself doesn't turn)\nconst t = nearest(Bug);\nconst d = game.spawn('Dart', self.cx - 5, self.cy - 5);\nd.direction = self.directionTo(t.cx, t.cy);\nd.speed = 8;\n"),
      ])),
      grouped('✋ Moving & selling', ev('message', [b('beep', { pitch: 660, length: 0.06 })], 'picked up')),
      grouped('✋ Moving & selling', ev('message', [code("// 🫳 let go on its cell (✋ Draggable sends \"dropped\" once 🧲 Grid snapping has put it there)\nconst d = self.vars._drag;\nif (game.all('Sell').some((bin) => self.touches(bin))) {\n  // on the 🗑️ bin: sold for half what a tower costs\n  const back = Math.floor(global.price / 2);\n  global.coins += back;\n  game.message(`Sold: +${back} 💰`, 1);\n  self.burst('sparks');\n  self.destroy();\n} else {\n  // on the road: back where it was picked up\n  const road = game.pathNamed('Road').points;\n  let near = Infinity;\n  for (let i = 0; i + 1 < road.length; i++) {\n    const a = road[i], b = road[i + 1], dx = b.x - a.x, dy = b.y - a.y;\n    const t = Math.max(0, Math.min(1, ((self.cx - a.x) * dx + (self.cy - a.y) * dy) / (dx * dx + dy * dy)));\n    near = Math.min(near, Math.hypot(self.cx - (a.x + t * dx), self.cy - (a.y + t * dy)));\n  }\n  if (near < 40 && d) { self.glideTo({ x: d.x, y: d.y }, 0.15, 'out'); game.message('Not on the road', 0.8); }\n}\n")], 'dropped')),
      grouped('⭐ Upgrading', ev('releaseSelf', [code("// 👆 tapped -- let go where it was pressed, not moved or picked up -- ⭐ upgrade it: it fires faster and\n// further (💰 20 × its level, up to level 3)\nif (self.vars._drag && self.vars._drag.dropped) return;\nif (Math.hypot(game.drag.x - game.drag.startX, game.drag.y - game.drag.startY) > 12) return;\nif (level >= 3) return game.message('⭐⭐⭐ It\u2019s at its best', 0.8);\nconst cost = 20 * level;\nif (global.coins < cost) return game.message(`💰 ${cost} to upgrade`, 0.8);\nglobal.coins -= cost;\nlevel += 1;\nrange += 30;\nrate *= 0.7;\nself.emoji = level === 2 ? '🏰' : '🏯';\nself.burst('sparks');\ngame.message(`⭐ Level ${level}`, 0.8);\n")])),
    ], {
      layer: 3,
      vars: [{ name: 'level', value: 1 }, { name: 'range', value: 150 }, { name: 'rate', value: 0.7 }],
      behaviours: [
        { id: 'draggable', settings: { start: 'hold', hold: 0.5 } },
        { id: 'gridSnap', settings: { size: 40, drag: true, one: true } },
      ],
    }),
    // 🗑️ drop a tower here to sell it
    node('sell', 'Sell', '🗑️', 44, [], { layer: 1 }),
    node('dart', 'Dart', '🔸', 10, [ev('atTime', [b('destroySelf', {})], '0.6')], { layer: 4, minimap: 'hide' }),
    { ...hidden('builder', 'Builder', [
      // 🖌 the road, drawn under everything (its path)
      ev('drawUnder', [code("const road = game.pathNamed('Road').points;\nfor (let i = 0; i + 1 < road.length; i++) draw.line(road[i].x, road[i].y, road[i + 1].x, road[i + 1].y, '#c9a46b', 46);\nfor (const pt of road) draw.circle(pt.x, pt.y, 23, '#c9a46b');\n")]),
      // (tap the grass: a tower there, if there's the money and it's off the road and not on another tower)
      ev('tapScreen', [code("const x = game.pointer.x, y = game.pointer.y;\nconst road = game.pathNamed('Road').points;\n// how near the road is (to each straight piece of it)\nlet near = Infinity;\nfor (let i = 0; i + 1 < road.length; i++) {\n  const a = road[i], b = road[i + 1], dx = b.x - a.x, dy = b.y - a.y;\n  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));\n  near = Math.min(near, Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy)));\n}\nif (near < 40) return game.message('Not on the road', 0.8);\nif (game.all('Sell').some((bin) => x >= bin.x && x <= bin.x + bin.w && y >= bin.y && y <= bin.y + bin.h)) return;\nif (game.all('Tower').some((t) => Math.hypot(t.cx - x, t.cy - y) < 40)) return;\nif (global.coins < global.price) return game.message(`💰 ${global.price} for a tower`, 0.8);\nglobal.coins -= global.price;\ngame.spawn('Tower', x - 18, y - 18);\n")]),
      // (a wave: more bugs each time)
      ev('timer', [code("global.wave += 1;\ngame.message(`Wave ${global.wave}`, 1);\nself.vars.toCome = 3 + global.wave * 2;\nself.setAlarm(0, 0.1);\n")], '14'),
      ev('create', [code("// the first wave soon\nglobal.wave = 1;\ngame.message('Tap the grass: a 🗼 · tap one: ⭐ · hold one to move it (🗑️ sells)', 3);\nself.vars.toCome = 5;\nself.setAlarm(0, 2);\n")]),
      // (⏰ 0: the next bug of the wave, one every 0.8 s)
      ev('alarm', [b('spawn', { object: 'Bug', x: '-40', y: '75' }), code('self.vars.toCome -= 1;\nif (self.vars.toCome > 0) self.setAlarm(0, 0.8);\n')], '0'),
    ]), layer: -5 },
  ];
  room(p, 'Field', [at('builder', 0, 0), at('tower', 300, 180), at('sell', 12, 344)], {
    paths: [{ id: uid(), name: 'Road', points: road }],
    ui: [label('Stats', '💰 {global.coins}   ❤️ {global.lives}   🌊 {global.wave}', 'tc', 0, 6, 340)],
  });
  return p;
}

// ============================================================
// 💎 MATCH-3: tap a gem, then one beside it to swap; three or more in a row go, the rest fall, new ones drop in.
// The board is one node (Board) whose code keeps a grid of gem copies.
// ============================================================
export function match3(): Project {
  const p = blankProject('Match-3');
  Object.assign(p.settings, { width: 400, height: 520, background: '#2b2140', showScore: true, scoreLabel: '💎' });
  const helpers = `// the board: N × N gems, S px each, from (X0, Y0) -- 📐 sized to fit any screen (game.fit), in its middle
const N = 7, S = game.fit(N, 0.94, 100), X0 = (game.width - N * S) / 2, Y0 = Math.max(70, (game.height - N * S) / 2 + 20);
const KINDS = ['💎', '🔶', '🍀', '🔴', '⭐', '🟣'];
const grid = self.vars.grid;
const at = (c, r) => ({ x: X0 + c * S + 3, y: Y0 + r * S + 3 });
const make = (c, r, kind, from) => {
  const g = game.spawn('Gem', at(c, from ?? r).x, at(c, from ?? r).y);
  g.vars.kind = kind; g.emoji = KINDS[kind]; g.w = g.h = S - 6;
  if (from !== undefined) g.glideTo(at(c, r), 0.25, 'out');
  return g;
};
// every gem in a row of three or more (across or down)
const matches = () => {
  const out = new Set();
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const k = grid[r][c]?.vars.kind;
    if (k === undefined) continue;
    if (c + 2 < N && grid[r][c + 1]?.vars.kind === k && grid[r][c + 2]?.vars.kind === k) [0, 1, 2].forEach((d) => out.add(grid[r][c + d]));
    if (r + 2 < N && grid[r + 1][c]?.vars.kind === k && grid[r + 2][c]?.vars.kind === k) [0, 1, 2].forEach((d) => out.add(grid[r + d][c]));
  }
  return out;
};
`;
  p.objects = [
    node('gem', 'Gem', '💎', 44, [], { layer: 2 }),
    hidden('board', 'Board', [
      ev('create', [code(`${helpers}
// a full board with no rows of three yet
self.vars.grid = Array.from({ length: N }, () => Array(N).fill(null));
for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
  let k;
  do k = irandom(0, KINDS.length - 1);
  while ((c > 1 && self.vars.grid[r][c - 1].vars.kind === k && self.vars.grid[r][c - 2].vars.kind === k) || (r > 1 && self.vars.grid[r - 1][c].vars.kind === k && self.vars.grid[r - 2][c].vars.kind === k));
  self.vars.grid[r][c] = (() => { const g = game.spawn('Gem', X0 + c * S + 3, Y0 + r * S + 3); g.vars.kind = k; g.emoji = KINDS[k]; g.w = g.h = S - 6; return g; })();
}
self.vars.pick = null;
self.vars.busy = false;
`)]),
      ev('tapScreen', [code(`${helpers}
if (self.vars.busy) return;
const c = Math.floor((game.pointer.x - X0) / S), r = Math.floor((game.pointer.y - Y0) / S);
if (c < 0 || r < 0 || c >= N || r >= N) return;
const pick = self.vars.pick;
// the first gem: picked (a little bigger)
if (!pick) { self.vars.pick = { c, r }; grid[r][c].glideTo({ w: 50, h: 50 }, 0.1); return; }
grid[pick.r][pick.c].glideTo({ w: 44, h: 44 }, 0.1);
self.vars.pick = null;
// the second: only a gem beside it swaps
if (Math.abs(pick.c - c) + Math.abs(pick.r - r) !== 1) return;
const a = grid[pick.r][pick.c], b = grid[r][c];
grid[pick.r][pick.c] = b; grid[r][c] = a;
a.glideTo(at(c, r), 0.15); b.glideTo(at(pick.c, pick.r), 0.15);
if (matches().size) { self.vars.busy = true; self.setAlarm(0, 0.2); }
else {
  // no row made: swapped back
  grid[pick.r][pick.c] = a; grid[r][c] = b;
  self.vars.undo = true;
  setTimeout(() => { a.glideTo(at(pick.c, pick.r), 0.15); b.glideTo(at(c, r), 0.15); }, 160);
}
`)]),
      // (⏰ 0: clear the rows, drop what's above, fill from the top -- and again while new rows are made)
      ev('alarm', [code(`${helpers}
const gone = matches();
if (!gone.size) { self.vars.busy = false; return; }
for (const g of gone) { g.burst('sparks'); g.destroy(); }
game.score += gone.size * 10;
for (let c = 0; c < N; c++) {
  // what's left in the column falls to the bottom
  const keep = [];
  for (let r = N - 1; r >= 0; r--) if (grid[r][c] && !gone.has(grid[r][c])) keep.push(grid[r][c]);
  for (let r = N - 1, k = 0; r >= 0; r--, k++) {
    if (k < keep.length) { grid[r][c] = keep[k]; keep[k].glideTo(at(c, r), 0.25, 'out'); }
    else grid[r][c] = make(c, r, irandom(0, KINDS.length - 1), r - N);
  }
}
self.setAlarm(0, 0.35);
`)], '0'),
    ]),
  ];
  room(p, 'Board', [at('board', 0, 0)], { ui: [label('Title', 'Tap a gem, then one beside it', 'tc', 0, 44, 360, 15)] });
  return p;
}

// ============================================================
// 🏃‍♂️ ENDLESS RUNNER: always running; 🦘 Jump (tap, Space, the button) over 🌵, grab 🪙. It gets faster.
// ============================================================
export function runner(): Project {
  const p = blankProject('Endless runner');
  Object.assign(p.settings, { width: 800, height: 400, background: '#f4d9a6', showScore: true,
    actions: [{ name: 'Jump', keys: ['Space', 'Up', 'W', 'Pad A'], ui: ['JumpButton'], tap: true }] });
  p.globals = [{ name: 'speed', value: 5 }];
  p.tiles = [{ id: 't-sand', name: 'Sand', color: '#c99a5b', solid: true }] as TileDef[];
  p.objects = [
    node('runner', 'Runner', '🏃', 44, [
      ev('create', [b('gravity', { g: 0.7 }), code('// running to the right (its art faces left)\nself.flipX = true;\n')]),
      ev('actionPress', [b('jump2d', { power: 13 })], 'Jump'),
      // (the run: the score goes up with the distance, and the world goes faster)
      ev('step', [code('game.score += global.speed * dt;\nglobal.speed = Math.min(14, global.speed + 0.12 * dt);\n')]),
      ev('collision', [b('cameraShake', { strength: 8, seconds: 0.3 }), b('gameOver', { text: '🌵 Ouch!' })], 'Cactus'),
      ev('collision', [b('destroyOther', {}), b('addScore', { amount: 25 }), b('burst', { kind: 'stars', emoji: '', count: '', where: 'other' })], 'Coin'),
    ], { playable: true, solidTiles: true, layer: 2 }),
    node('cactus', 'Cactus', '🌵', 40, [
      ev('step', [code('self.hspeed = -global.speed;\n')]),
      ev('offscreen', [b('destroySelf', {})]),
    ]),
    node('coin', 'Coin', '🪙', 26, [
      ev('step', [code('self.hspeed = -global.speed;\n// a gentle bob (smooth random)\ny = self.vars.y0 + wobble(-10, 10, 0.8);\n')]),
      ev('create', [code('self.vars.y0 = y;\n')]),
      ev('offscreen', [b('destroySelf', {})]),
    ]),
    node('cloud', 'Cloud', '☁️', 60, [
      ev('step', [code('self.hspeed = -global.speed * 0.25;\nif (self.x < -80) { self.x = game.width + 40; self.y = random(10, 140); }\n')]),
    ], { layer: -1 }),
    hidden('spawner', 'Spawner', [
      ev('timer', [b('spawn', { object: 'Cactus', x: 'game.width + 20', y: '320' })], '1.1-2.2'),
      ev('timer', [b('spawn', { object: 'Coin', x: 'game.width + 20', y: 'random(170, 260)' })], '1.5-3'),
    ]),
  ];
  const cells: Record<string, string> = {};
  for (let cx = 0; cx < 20; cx++) { cells[`${cx},9`] = 't-sand'; }
  room(p, 'Desert', [at('runner', 120, 300), at('cloud', 200, 40), at('cloud', 560, 90), at('spawner', 0, 0)], {
    tiles: { size: 40, cells }, ui: [...button('JumpButton', '🦘', 'br', 40, 40, '#e08a3c')],
  });
  return p;
}

// ============================================================
// 🎯 TWIN-STICK SHOOTER: move with the left stick (WASD / arrows), aim with the right (I J K L) -- it fires while
// aimed. 👾 come from the edges and 🐦 flock at you. Space fires where you face.
// ============================================================
export function twinStick(): Project {
  const p = blankProject('Twin-stick shooter');
  Object.assign(p.settings, { width: 800, height: 400, background: '#14172b', showScore: true, showHealth: true, healthMax: 5, fit: 'more',
    actions: [{ name: 'Fire', keys: ['Space', 'Pad RT'] }] });
  p.objects = [
    node('hero', 'Hero', '🚀', 34, [
      ev('step', [
        b('joystick', { speed: 3.5, stick: 'left', frame: 'screen' }),
        b('faceJoystick', { turn: 0, smooth: 0, stick: 'right' }),
        b('keepInside', {}),
        // (the right stick aimed: it fires)
        code("if (Math.hypot(game.joy2.x, game.joy2.y) > 0.35 && self.ready('fire', 0.14)) self.shoot('Bullet', 10, 3, 18);\n"),
      ]),
      ev('actionHold', [b('ifReady', { name: 'fire', seconds: 0.14 }), b('shootForward', { object: 'Bullet', speed: 10, spread: 3, ahead: 18 })], 'Fire'),
      ev('collision', [b('destroyOther', {}), b('addHealth', { n: -1 }), b('flash', { seconds: 0.3 }), b('cameraShake', { strength: 6, seconds: 0.2 })], 'Alien'),
      ev('noHealth', [b('gameOver', { text: '👾 Overrun!' })]),
    ], { playable: true, layer: 3 }, 45),
    node('bullet', 'Bullet', '🔹', 10, [ev('offscreen', [b('destroySelf', {})])], { layer: 4, minimap: 'hide' }),
    node('alien', 'Alien', '👾', 30, [
      ev('step', [b('flock', { object: 'Alien', toward: 'player', speed: 1.6, spread: 30, turn: 5 })]),
      ev('collision', [b('destroyOther', {}), b('burst', { kind: 'sparks', emoji: '', count: '', where: '' }), b('addScore', { amount: 10 }), b('destroySelf', {})], 'Bullet'),
    ], { layer: 2 }),
    hidden('spawner', 'Spawner', [
      // (from a random edge; more as the score goes up)
      ev('timer', [
        b('capCopies', { n: 40, object: 'Alien' }),
        code("const n = 2 + Math.floor(game.score / 150);\nfor (let k = 0; k < n; k++) {\n  const side = irandom(0, 3);\n  const x = side === 0 ? -20 : side === 1 ? game.width + 20 : random(0, game.width);\n  const y = side === 2 ? -20 : side === 3 ? game.height + 20 : random(0, game.height);\n  game.spawn('Alien', x, y);\n}\n"),
      ], '2-3'),
    ]),
  ];
  room(p, 'Arena', [at('hero', 380, 180), at('spawner', 0, 0)]);
  return p;
}

/** Every template, for the picker: its name, a line on it, and how to make it. */
export const TEMPLATES: { icon: string; name: string; about: string; make: () => Project }[] = [
  { icon: '🐊', name: 'Ant Bag Battle 3D', about: 'Ant Bag Battle 2 with 3D creatures on the lane: worker, major and winged queen ants and aphids against flies, worms, spiders, a huntsman, dodos, a Dilo and two giant crocs.', make: antBag3d },
  { icon: '🐜', name: 'Ant Bag Battle 2', about: 'The Game Shell with a real battle: merge ants and weapons in a bag, send them down the lane at waves of spiders and a scorpion boss, then upgrade and gear up in the hub.', make: antBag2 },
  { icon: '🐚', name: 'Game Shell', about: 'A menu game to make your own: a title, a hub of five tabs (shop, upgrades, play, base, cards), levels with energy, results, daily goals, idle rewards and one profile save. Held upright or sideways.', make: () => gameShell() },
  { icon: '🎱', name: 'Ball Drop Playground', about: 'Physics to play with: balls drop at random through pegs and × + − gates into a cup you drag; a marble run of tracks along drawn paths. Upright.', make: ballDrop },
  { icon: '🫗', name: 'Peg Knights', about: 'Pour balls through pegs and × + gates into a sliding bucket for power, then your knights fight waves of grubs in turns. A drop-and-battle game made only of ready-made behaviours and blocks. Upright.', make: pegKnights },
  { icon: '🏃', name: 'Platformer', about: 'Run and jump on solid tiles, collect stars, stomp snails, reach the flag.', make: platformer },
  { icon: '🏎', name: 'Top-down racer', about: 'Steer round a track for 3 laps through the checkpoints; a rival follows the racing line.', make: racer },
  { icon: '🗼', name: 'Tower defense', about: 'Bugs walk the road; tap the grass to build towers that shoot them. Waves get bigger.', make: towerDefense },
  { icon: '💎', name: 'Match-3', about: 'Swap gems beside each other to make rows of three; the rest fall and new ones drop in.', make: match3 },
  { icon: '🏃‍♂️', name: 'Endless runner', about: 'Always running: jump over cacti, grab coins. It gets faster.', make: runner },
  { icon: '🎯', name: 'Twin-stick shooter', about: 'Move with one stick, aim and fire with the other; aliens flock at you from the edges.', make: twinStick },
  { icon: '🔫', name: 'Turret on a hull', about: 'Blocks only: a hull drives, its turret rides its Turret point aiming at your finger and fires from its Muzzle; a trailer on a rope.', make: turretOnHull },
];
