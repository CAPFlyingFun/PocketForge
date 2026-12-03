// samples/pegKnights.ts
// ------------------------------------------------------------
// 🫗⚔️ PEG KNIGHTS: a drop-and-battle game of its own, in the style of the ball-pouring battle games (Joshua,
// 2026-12-03: "Let's create a basic recreation of it (the game idea but different names and stuff) as a demo/tutorial,
// but also, let's focus first on making sure all the tools are in place to make it from scratch"). Nothing in it is
// special: every node is ready-made behaviours and plain blocks (a few Custom code blocks, each commented), so a game
// like it can be made from scratch with what the block picker offers.
//
//   🫗 POUR   Hold your finger in the top half: the pour cup follows it and pours its balls, one at a time. They
//             bounce through 🔵 pegs and 🔢 gates (×2, +3, a sliding ×2) toward the 🪣 bucket sliding along the
//             middle; each ball the bucket catches is ⚡ one power. A ball that misses goes down the drain.
//   ⚔️ FIGHT  Once every ball is poured and gone, a wave of 🐛 grubs comes (🎲 Turn battle waves) and the knights
//             fight it in turns (⚔️ Turn battler): the fastest first; each knight's blow is its attack and ⚡ a
//             quarter of the power poured. The 🛡 knight lunges, the 🏹 ranger shoots, the 🔮 mender heals.
//   🔁        A wave won: the knights standing get a quarter of their hit points back, more balls to pour, the
//             power back to 0, then the next wave (each a quarter stronger).
//             Five waves won: the game is won. The knights all fallen: game over.
// ------------------------------------------------------------
import type { Action, EventDef, ObjectDef, Project } from '../types';
import type { BehaviourUse, Settings } from '../behaviours/types';
import { blankProject, uid } from '../sample';

const b = (block: string, args: Record<string, string | number> = {}): Action => ({ block, args });
const code = (text: string): Action => ({ block: 'code', args: { code: text.replace(/^\n+/, '') } });
const ev = (type: string, actions: Action[], param?: string): EventDef => ({ type, actions, ...(param !== undefined ? { param } : {}) });
const use = (id: string, settings: Settings = {}): BehaviourUse => ({ id, settings });
const at = (objectId: string, x: number, y: number, own?: Record<string, unknown>) => ({ id: uid(), objectId, x, y, ...(own ? { own } : {}) });
const shape = (id: string, name: string, kind: 'rect' | 'circle' | 'emoji' | 'none', w: number, h: number, color: string, extra: Partial<ObjectDef> = {}, emoji = ''): ObjectDef =>
  ({ id, name, sprite: { shape: kind, color, w, h, ...(emoji ? { emoji } : {}) } as ObjectDef['sprite'], events: [], ...extra });

/** Where the pour area ends and the battle field begins (px down the room). */
const FIELD = 600;

export function pegKnights(): Project {
  const p = blankProject('Peg Knights');
  Object.assign(p.settings, { width: 400, height: 800, hold: 'upright', background: '#1a2131', showScore: false });
  p.globals = [{ name: 'phase', value: 'pour' }, { name: 'balls', value: 12 }, { name: 'power', value: 0 }, { name: 'wave', value: 0 }];
  // (a knight: a ⚔️ Turn battler of the heroes, its blow its attack and a quarter of the power poured)
  const knight = (id: string, name: string, emoji: string, s: Settings) => shape(id, name, 'emoji', 38, 38, '#ffffff', {
    behaviours: [use('turnBattler', { team: 'heroes', bonus: 'global.power / 4', down: 'down', ...s })], layer: 4,
  } as Partial<ObjectDef>, emoji);
  p.objects = [
    // ⚪ a ball: falls, bounces, rolls; resting on a peg it's let go
    shape('ball', 'Ball', 'emoji', 14, 14, '#ffffff', {
      behaviours: [use('physicsBody', { kind: 'falls', shape: 'round', bounce: 40, friction: 15 })],
      events: [ev('step', [code('// a ball stuck on a peg is let go\nif (self.resting) self.destroy();\n')])],
      layer: 3,
    } as Partial<ObjectDef>, '⚪'),
    // 🔵 a peg, 🧱 the walls
    shape('peg', 'Peg', 'circle', 12, 12, '#5aa9ff', { behaviours: [use('physicsBody', { kind: 'fixed', shape: 'round', bounce: 55 })] } as Partial<ObjectDef>),
    shape('wall', 'Wall', 'rect', 20, FIELD, '#2c3a55', { behaviours: [use('physicsBody', { kind: 'fixed', shape: 'box', bounce: 20 })] } as Partial<ObjectDef>),
    // 🔢 gates: the balls pass through them
    shape('gate2', 'Gate x2', 'rect', 140, 22, '#2f9e5a88', { behaviours: [use('gate', { what: 'Ball', op: 'times', amount: 2 })], layer: 1 } as Partial<ObjectDef>),
    shape('gate3', 'Gate plus3', 'rect', 140, 22, '#2f7f9e88', { behaviours: [use('gate', { what: 'Ball', op: 'plus', amount: 3 })], layer: 1 } as Partial<ObjectDef>),
    shape('gateSlide', 'Gate x2 sliding', 'rect', 100, 22, '#9e7a2f88', { behaviours: [use('gate', { what: 'Ball', op: 'times', amount: 2, slide: 120, speed: 1.4 })], layer: 1 } as Partial<ObjectDef>),
    // 🪣 the bucket: a cup that slides along by itself; a ball coming into it is ⚡ one power
    shape('bucket', 'Bucket', 'none', 120, 56, '#d9a441', {
      behaviours: [use('physicsBody', { kind: 'moved', shape: 'cup', wall: 9, bounce: 0, friction: 40, draws: true, fill: '#d9a441' })],
      events: [
        ev('step', [code('// 🪣 side to side\nself.x = 140 + Math.sin(game.time * 1.2) * 125;\n')]),
        ev('touchStart', [code("// ⚡ a ball caught: one power\nglobal.power += 1;\ngame.pop('+1', other.cx, other.y, '#ffe066');\nother.destroy();\n")], 'Ball'),
      ],
      layer: 2,
    } as Partial<ObjectDef>),
    // 🕳 the drain: a ball that missed the bucket is gone
    shape('drain', 'Drain', 'rect', 400, 10, '#00000000', { events: [ev('touchStart', [code('other.destroy();\n')], 'Ball')] } as Partial<ObjectDef>),
    // 🫗 the pour cup: held down in the top half, it follows your finger and pours
    shape('pour', 'Pour Cup', 'emoji', 40, 40, '#ffffff', {
      events: [ev('step', [code(`
// 🫗 held down above the field while pouring: follow the finger, a ball every 0.07 s while there are balls left
const held = game.pointer.down && game.pointer.y < ${FIELD - 60};
if (global.phase === 'pour' && held) self.x = Math.max(10, Math.min(game.width - self.w - 10, game.pointer.x - self.w / 2));
self.vars.wait = (self.vars.wait ?? 0) - game.dt;
if (global.phase === 'pour' && held && global.balls > 0 && self.vars.wait <= 0) {
  self.vars.wait = 0.07;
  global.balls -= 1;
  game.spawn('Ball', self.cx - 7 + random(-3, 3), self.y + self.h - 4);
}
`)])],
      layer: 5,
    } as Partial<ObjectDef>, '🫗'),
    // ⚔️ the knights
    knight('knight', 'Knight', '🛡️', { hp: 24, attack: 2, speed: 4, act: 'front', move: 'lunge' }),
    knight('ranger', 'Ranger', '🏹', { hp: 16, attack: 2, speed: 7, act: 'weakest', move: 'shoot', shot: '➶' }),
    knight('mender', 'Mender', '🔮', { hp: 14, attack: 1, speed: 5, act: 'heal', heal: 5, move: 'shoot', shot: '✨' }),
    // 🐛 a grub: what the waves are made of (each wave a third stronger)
    shape('grub', 'Grub', 'emoji', 34, 34, '#ffffff', {
      behaviours: [use('turnBattler', { team: 'foes', hp: 7, attack: 3, speed: 3, act: 'front', move: 'lunge' })], layer: 4,
    } as Partial<ObjectDef>, '🐛'),
    // 🟩 the field the battle is on
    shape('field', 'Field', 'rect', 400, 200, '#25351f', { layer: 0 } as Partial<ObjectDef>),
    // 🎲 the waves: started (and each next one) by the 'fight' message once the pour is done
    shape('director', 'Director', 'none', 32, 32, '#ffffff', {
      behaviours: [use('battleWaves', { foe: 'Grub', waves: '2, 2, 3, 3, 4', grow: 25, x: '232', y: `${FIELD + 92}`, gap: 42, delay: 0.35, start: 'message', startMsg: 'fight', next: 'message', nextMsg: 'fight', end: 'win', lost: 'over' })],
    } as Partial<ObjectDef>),
    // 🎮 the rounds: pour, then fight, then pour again
    shape('controller', 'Controller', 'none', 32, 32, '#ffffff', {
      events: [
        ev('create', [b('message', { text: '🫗 Hold above the field to pour!', seconds: 2.5 })]),
        ev('step', [code(`
// 📋 what's going on, at the top
game.hud = global.phase === 'pour' ? \`🫗 \${global.balls} balls · ⚡ \${global.power} power · wave \${global.wave + 1}\` : \`⚔️ wave \${global.wave} · ⚡ \${global.power} power · round \${game.round}\`;
// 🫗 → ⚔️ every ball poured and gone: the fight
if (global.phase === 'pour' && global.balls <= 0 && game.count('Ball') === 0) {
  global.phase = 'fight';
  game.message('⚔️ Fight! ⚡ +' + Math.round(global.power / 4) + ' a blow', 1.6);
  game.send('fight');
}
`)]),
        // ⚔️ → 🫗 a wave won: more balls, the power back to 0
        ev('message', [code(`
// 🏆 a wave won: the knights still standing get back a quarter of their hit points, then pour again
for (const k of [...game.all('Knight'), ...game.all('Ranger'), ...game.all('Mender')]) {
  if (k.vars.hp > 0) k.vars.hp = Math.min(k.vars.hpMax, Math.round(k.vars.hp + k.vars.hpMax / 4));
}
global.phase = 'pour';
global.balls = 10 + 3 * global.wave;
global.power = 0;
game.message('🫗 Pour again: ' + global.balls + ' balls', 1.6);
`)], 'waveWon'),
      ],
    } as Partial<ObjectDef>),
  ];
  // 🔵 pegs in staggered rows
  const pegs: ReturnType<typeof at>[] = [];
  for (let row = 0; row < 5; row++) for (let k = 0; k < 7; k++) {
    const x = 40 + k * 54 + (row % 2 ? 27 : 0);
    if (x > 365) continue;
    pegs.push(at('peg', x - 6, 120 + row * 44));
  }
  p.rooms = [{
    id: uid(), name: 'Peg Knights',
    scene: [
      at('controller', 0, 0), at('director', 0, 0),
      at('field', 0, FIELD),
      at('wall', -20, 0), at('wall', 400, 0),
      at('pour', 180, 50),
      ...pegs,
      at('gate2', 30, 360), at('gate3', 230, 360), at('gateSlide', 150, 420),
      at('bucket', 140, 500),
      at('drain', 0, FIELD - 30),
      at('knight', 110, FIELD + 86), at('ranger', 60, FIELD + 86), at('mender', 12, FIELD + 86),
    ],
  } as never];
  delete (p as { scene?: unknown }).scene;
  return p;
}
