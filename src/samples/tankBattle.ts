// samples/tankBattle.ts
// ------------------------------------------------------------
// 🛡 TANK BATTLE: a template to change, not a finished game -- every rule is a small block you can open.
//   🚜 Your tank: 🛡 Tank drive with the LEFT stick (or WASD / arrows) -- point where to go and it turns on the
//      spot and drives; 🧭 the 🧭 button (C) turns the camera with the tank: then up drives, left / right turn.
//      Tyre tracks behind it (👣 trail).
//   🕹 Both joysticks are pieces of UI (🖼 UI tool): move them, resize them, and set what up on each means.
//   🔫 Its turret 🔗 rides on it with its own aim: the RIGHT stick (or I J K L) aims it from the tank's front, 🔥 Fire shoots
//      (Space, the 🔥 button, a controller's RT) -- ⏳ ready every 0.45 s. It follows the tank's turn until
//      it's aimed, and turns back 1.5 s after; 🔐 R (or Y) locks it to the tank, and unlocks it.
//   🛻 Enemy tanks patrol (🐜 wander) until you're close, then 🔀 attack: their turrets aim at you and fire
//      every 2 s. Three hits each; you have eight.
//   🪨 Rocks stop tanks and shells. More enemies roll in every few seconds.
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef, Project } from '../types';
import { blankProject, uid } from '../sample';

const b = (block: string, args: Record<string, string | number> = {}): Action => ({ block, args });
const code = (text: string): Action => ({ block: 'code', args: { code: text } });
const ev = (type: string, actions: Action[], param?: string): EventDef => ({ type, actions, ...(param !== undefined ? { param } : {}) });
const node = (id: string, name: string, e: string, size: number, events: EventDef[], extra: Partial<ObjectDef> = {}, facing = 180): ObjectDef =>
  ({ id, name, sprite: { shape: 'emoji', emoji: e, color: '#ffffff', w: size, h: size, facing }, events, ...extra });
const at = (objectId: string, x: number, y: number) => ({ id: uid(), objectId, x, y });
/** (a tank against a rock: back where it was) */
const blocked = code('// a rock: back to where it was this frame, stopped\nself.x = self.xprevious; self.y = self.yprevious; self.speed = 0;\n');

export function tankBattle(): Project {
  const p = blankProject('Tank Battle');
  Object.assign(p.settings, {
    width: 800, height: 400, background: '#6b7a4a', showScore: false, minimap: 'tr', fit: 'more',
    actions: [{ name: 'Fire', keys: ['Space', 'Pad RT', 'Pad A'] }, { name: 'Lock', keys: ['R', 'Pad Y'] }, { name: 'Camera', keys: ['C', 'Pad Back'] }],
  });
  p.objects = [
    // ---- 🚜 your tank ----
    node('body', 'Body', '🚜', 40, [
      ev('create', [b('setVar', { name: 'hp', of: '', value: 8 })]),
      ev('step', [
        // (point the stick where to go: it turns on the spot and drives; with the camera Node up: tank controls)
        b('tankDrive', { stick: 'left', speed: 2.4, turn: 3, mode: 'auto' }),
        b('trail', { mark: '', gap: 12, seconds: 4, size: 0 }),
        code('// stay in the room\nself.keepInside();\n'),
      ]),
      ev('collision', [blocked], 'Rock'),
      ev('collision', [
        b('destroyOther', {}),
        b('addVar', { name: 'hp', of: '', amount: -1 }),
        b('burst', { kind: 'sparks', emoji: '', count: '', where: '' }),
        b('cameraShake', { strength: 6, seconds: 0.25 }),
        code("if (hp <= 0) game.gameOver('💥 Your tank is out!');\n"),
      ], 'EnemyShell'),
    ], { playable: true, layer: 2, vars: [{ name: 'hp', value: 8 }] }),
    // ---- 🔫 its turret: rides on it, aims by the right stick ----
    node('turret', 'Turret', '🔫', 28, [
      // (it follows the tank's turn until the right stick aims it, and turns back 1.5 s after)
      ev('create', [b('attachTo', { object: 'Body', ox: 0, oy: 0, turns: 'follow', back: 1.5, dies: 'yes' })]),
      ev('step', [b('faceJoystick', { turn: 6, smooth: 0, stick: 'right' })]),
      ev('actionHold', [
        b('ifReady', { name: 'fire', seconds: 0.45 }),
        b('shootForward', { object: 'Shell', speed: 10, spread: 2, ahead: 22 }),
      ], 'Fire'),
      // 🧭 C / a controller's Back: the camera north up, or turned with the tank (and the stick turns to tank controls)
      ev('actionPress', [b('cameraTurn', { how: 'toggle' }), code("game.message(game.camera.turn === 'node' ? '🧭 Tank up: up drives, left / right turn' : '🧭 North up: point where to go', 1.4);\n")], 'Camera'),
      // 🔐 R / a controller's Y: lock the turret to the tank (or unlock it)
      ev('actionPress', [b('lockTurn', { how: 'toggle' }), code("game.message(self.attachLock ? '🔐 Turret locked' : '🔓 Turret free', 1);\n")], 'Lock'),
    ], { layer: 3 }),
    node('shell', 'Shell', '🟡', 8, [
      ev('offscreen', [b('destroySelf', {})]),
      ev('collision', [b('burst', { kind: 'dust', emoji: '', count: '', where: '' }), b('destroySelf', {})], 'Rock'),
    ], { layer: 4, minimap: 'hide' }, 0),
    // ---- 🛻 enemy tanks: patrol, then attack when you're close ----
    node('ebody', 'EnemyBody', '🛻', 40, [
      ev('create', [
        b('setVar', { name: 'hp', of: '', value: 3 }),
        b('setState', { state: 'patrol' }),
        code("// its own turret, riding on it (following its turn until it aims)\ngame.spawn('EnemyTurret', self.x, self.y).attachTo(self, 0, 0, 'follow', true, 1.5);\n"),
      ]),
      ev('stateStep', [
        b('wander', { speed: 1.2, turn: 3, stay: 'room', radius: 200, home: '' }),
        b('angleFromDir', {}),
        b('trail', { mark: '', gap: 12, seconds: 4, size: 0 }),
        b('ifNear', { object: 'Body', px: 320 }),
        b('setState', { state: 'attack' }),
      ], 'patrol'),
      ev('stateStep', [
        code("// close in on the player, stop at shooting range, give up when they get away\nconst p = player;\nif (!p) return;\nconst d = self.distanceTo(p);\nself.turnDirToward(self.directionTo(p.cx, p.cy), 2);\nself.speed = d > 220 ? 1.4 : 0;\nif (d > 460) game.setState(self, 'patrol');\n"),
        b('angleFromDir', {}),
        b('trail', { mark: '', gap: 12, seconds: 4, size: 0 }),
      ], 'attack'),
      ev('collision', [blocked], 'Rock'),
      ev('collision', [
        b('destroyOther', {}),
        b('addVar', { name: 'hp', of: '', amount: -1 }),
        b('flash', { seconds: 0.2 }),
        code("if (hp <= 0) {\n  self.burst('explosion');\n  game.score += 100;\n  self.destroy();\n}\n"),
      ], 'Shell'),
    ], { layer: 2, vars: [{ name: 'hp', value: 3 }] }),
    node('eturret', 'EnemyTurret', '🔫', 28, [
      ev('step', [
        b('aimNearest', { object: 'Body', which: 'nearest', turn: 2.5, range: 380, smooth: 0 }),
        b('ifNear', { object: 'Body', px: 380 }),
        b('ifReady', { name: 'fire', seconds: 2 }),
        b('shootForward', { object: 'EnemyShell', speed: 6, spread: 8, ahead: 22 }),
      ]),
    ], { layer: 3 }),
    node('eshell', 'EnemyShell', '🔴', 8, [
      ev('offscreen', [b('destroySelf', {})]),
      ev('collision', [b('burst', { kind: 'dust', emoji: '', count: '', where: '' }), b('destroySelf', {})], 'Rock'),
    ], { layer: 4, minimap: 'hide' }, 0),
    node('rock', 'Rock', '🪨', 48, [], { layer: 1 }, 0),
    // ---- 🎬 more enemies roll in ----
    { id: 'spawner', name: 'Spawner', sprite: { shape: 'none', color: '#ffffff', w: 32, h: 32 }, events: [
      ev('timer', [
        b('capCopies', { n: 4, object: 'EnemyBody' }),
        code("// from a random edge of the room\nconst top = choose(true, false);\ngame.spawn('EnemyBody', random(40, game.width - 80), top ? 20 : game.height - 60);\n"),
      ], '6-9'),
    ] },
  ];
  const scene = [
    at('body', 380, 380), at('turret', 386, 386),
    at('ebody', 1100, 160), at('ebody', 200, 640),
    at('rock', 600, 300), at('rock', 900, 520), at('rock', 300, 200), at('rock', 1200, 600), at('rock', 700, 650), at('rock', 1050, 330),
    at('spawner', 10, 10),
  ];
  const panel = uid(), camBtn = uid();
  p.rooms = [{
    id: uid(), name: 'Battlefield', width: 1400, height: 800, scene,
    camera: { follow: '@player', smooth: 0.85, ahead: 20, zoomMin: 0.6, zoomMax: 2, pinch: true, look: true },
    ui: [
      { id: uid(), name: 'Status', kind: 'text', space: 'screen', x: 0, y: 6, w: 260, h: 28, pin: 'tc', text: '❤️ {player.hp}   ⭐ {score}', size: 18, colour: '#ffffff', font: 'rounded', align: 'center', valign: 'middle', shadow: true } as any,
      // 🕹 the two joysticks: pieces of UI to move, resize and set (🖼 UI tool). Left: up the screen (North up: point
      // where to go; the camera Node up: tank controls). Right: from the tank's front -- the turret aims as the tank turns.
      { id: uid(), name: 'MoveStick', kind: 'stick', space: 'screen', x: 52, y: 22, w: 130, h: 130, pin: 'bl', fill: '#ffffff', colour: '#ffffff', stick: { name: 'left', mode: 'fixed', show: 'always', up: 'screen', dead: 0.15 } } as any,
      { id: uid(), name: 'AimStick', kind: 'stick', space: 'screen', x: 52, y: 22, w: 130, h: 130, pin: 'br', fill: '#ffffff', colour: '#ffffff', stick: { name: 'right', mode: 'fixed', show: 'always', up: 'node', dead: 0.15 } } as any,
      // 🔘 buttons that do their job by themselves: 🔥 holds Fire; 🧭 turns the camera North up ⇄ tank up; 🎯 re-centres it
      { id: panel, name: 'FireButton', kind: 'button', space: 'screen', x: 80, y: 172, w: 76, h: 76, pin: 'br', fill: '#e05d6f', round: 38, text: '🔥', size: 30, colour: '#ffffff', does: { job: 'action', name: 'Fire' } } as any,
      // (in from the corner: clear of a phone's notch held sideways)
      { id: camBtn, name: 'CameraButton', kind: 'button', space: 'screen', x: 56, y: 14, w: 54, h: 54, pin: 'tl', fill: '#3d5a80', round: 27, text: '🧭', size: 24, colour: '#ffffff', does: { job: 'camTurn' } } as any,
      { id: uid(), name: 'RecentreButton', kind: 'button', space: 'screen', x: 120, y: 14, w: 54, h: 54, pin: 'tl', fill: '#3d5a80', round: 27, text: '🎯', size: 24, colour: '#ffffff', does: { job: 'recentre' } } as any,
    ],
  }];
  delete p.scene;
  return p;
}
