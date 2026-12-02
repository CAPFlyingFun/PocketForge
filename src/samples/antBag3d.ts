// samples/antBag3d.ts
// ------------------------------------------------------------
// 🐜 ANT BAG BATTLE 3D: Ant Bag Battle 2 with Joshua's 3D creatures on the
// lane -- the bag's pieces stay emoji (it's a grid), the fighters are his
// models, each walking by its own legs:
//   your side   🐜 worker ants, 🌿 aphids (ants farm them), 🪖 majors and a
//               👑 winged queen (her wings folded back, her mandibles working)
//   their side  houseflies, earthworms, ant-mimic spiders, jumping, wolf and
//               black-widow spiders, a huntsman boss, dodos, a Dilophosaurus
//               (it rears up as it meets you, then lunges), and the two giant
//               crocs, Sarcosuchus and Deinosuchus, as the last land bosses
// The models are TRADDOMIUM's bugs and spiders and Beyond Extinction's
// island (public/models), moved by 🐜 Bug motion (six legs, eight, or a
// croc's four), 🦖 built-in moves (the Dilo's, the worm's wriggle) or their
// own clips (the dodo). Every fighter is a 🚶 Lane fighter: its side is a
// setting, so any of them can fight for either side.
// ------------------------------------------------------------
import type { EventDef, ModelLook, ObjectDef, Project } from '../types';
import type { Settings } from '../behaviours/types';
import { uid } from '../sample';
import { here } from '../modelStore';
import { antBag2 } from './antBag2';
import { addBagBattle, BASE_GUNS, type BattleCast } from './bagBattle';

/** Seen from a little above (°) and turned a little toward us (°): the lane's 3D camera (GAME TUNING). */
const LANE_VIEW = { elevation: 16, toCamera: 22 };

/** A creature's look: its file beside PocketForge, seen from the lane's camera. */
const look = (name: string, file: string, extra: Partial<ModelLook> = {}): ModelLook => ({
  name, url: here(`models/${file}`), elevation: LANE_VIEW.elevation, toCamera: LANE_VIEW.toCamera, yaw: 0, zoom: 1, light: 1.25, detail: 'auto', anims: [], ...extra,
});

/** Code: every 3D fighter stands on the lane's ground line by its FEET -- the bottom of what you see of it (its mask:
 *  self.edges), not of its box, which has room under a model -- a little in front or behind. */
const GROUND = `// 🛤 On the lane's ground line by its feet (the bottom of what you see of it), a little in front or behind
// (where it was moves with it: set down isn't walking -- a 3D model faces the way it walks)
if (game.vars.laneY) {
  self.vars._depth ??= random(-6, 6);
  const down = game.vars.laneY + 40 + self.vars._depth - self.edges.bottom;
  self.y += down;
  self.yprevious += down;
}`;
/** Code: a bug or spider bites what it fights (its jaws snap: 🐜 Bug motion). */
const BITES = `// 🐜 Stopped on the lane, fighting: its jaws snap now and then
if (game.vars.phase === 'battle' && Math.abs(self.x - self.xprevious) < 0.01) {
  self.vars._bite = (self.vars._bite ?? 0) - dt;
  if (self.vars._bite <= 0) { self.bite(); self.vars._bite = random(0.7, 1.1); }
}`;
/** Code: the Dilo rears up (Menace) the first time it stops to fight, then lunges at what it fights; walking, its walk. */
const DILO = `// 🦖 The Dilo: walking, its own walk; the first time it stops to fight it rears up (Menace), then it lunges (Lunge)
const D = self.vars._dilo ??= { menaced: false, t: 0 };
if (game.vars.phase !== 'battle' || Math.abs(self.x - self.xprevious) >= 0.01) { if (self.anim) self.anim = ''; D.t = 0; }
else {
  D.t += dt;
  if (!D.menaced) { self.anim = 'Menace'; if (D.t > 2.2) { D.menaced = true; D.t = 0; } }
  else self.anim = D.t % 1.3 < 0.8 ? 'Lunge' : 'Idle';
}`;

/** A fighter that's a 3D model: its box, its look, a precise mask (the creature, not its box), on the ground line. */
function model(name: string, l: ModelLook, w: number, h: number, extra: string[] = []): () => ObjectDef {
  const steps: EventDef[] = [{ type: 'step', actions: [GROUND, ...extra].map((code) => ({ block: 'code', args: { code: code + '\n' } })) }];
  return () => ({ id: uid(), name, layer: 3, sprite: { shape: 'model', color: '#ffffff', w, h, model: structuredClone(l), mask: { kind: 'preciseAll' } }, events: structuredClone(steps) });
}
const foe = (s: Settings): Settings => ({ side: 'right', range: 3, target: 'Base', currency: 'crumbs', counter: 'Crumbs', ...s });

/** The 3D battle's cast (GAME TUNING: sizes by eye on the lane, numbers after the emoji battle's). */
export const MODEL_CAST: BattleCast = {
  troops: [
    { piece: 'Ant', emoji: '🐜', rarity: 'common', sell: 1, hp: 40, unit: 'Worker Ant', weight: 4 },
    { piece: 'Aphids', emoji: '🌿', rarity: 'common', sell: 1, hp: 28, unit: 'Aphid', weight: 3 },
    { piece: 'Major', emoji: '🪖', rarity: 'rare', sell: 2, hp: 90, unit: 'Major Ant', weight: 2 },
    { piece: 'Queen', emoji: '👑', rarity: 'epic', sell: 4, hp: 160, unit: 'Queen Ant', weight: 1 },
  ],
  fighters: [
    // ---- your side ----
    { name: 'Worker Ant', settings: { side: 'left', range: 3, rate: 0.8, speed: 1.4 }, node: model('Worker Ant', look('Worker ant', 'worker.glb', { bug: { on: true } }), 80, 40, [BITES]) },
    { name: 'Aphid', settings: { side: 'left', range: 3, rate: 0.7, speed: 1.6 }, node: model('Aphid', look('Aphid', 'aphid.glb', { bug: { on: true } }), 58, 38, [BITES]) },
    { name: 'Major Ant', settings: { side: 'left', range: 3, rate: 1.0, speed: 1.1 }, node: model('Major Ant', look('Major ant', 'major.glb', { bug: { on: true, jaws: 1.3 } }), 98, 52, [BITES]) },
    { name: 'Queen Ant', settings: { side: 'left', range: 3, rate: 1.2, speed: 0.9 }, node: model('Queen Ant', look('Winged queen ant', 'queen-winged.glb', { bug: { on: true, wings: 0, jaws: 1.2 } }), 124, 62, [BITES]) },
    // ---- their side ----
    { name: 'Fly', settings: foe({ hp: 18, attack: 4, rate: 0.8, speed: 1.3, coins: 1 }), node: model('Fly', look('Housefly', 'housefly.glb', { bug: { on: true } }), 66, 44, [BITES]) },
    { name: 'Worm', settings: foe({ hp: 40, attack: 4, rate: 1.2, speed: 0.5, coins: 2 }), node: model('Worm', look('Earthworm', 'earthworm.glb', { moves: 'wriggle' }), 90, 28) },
    { name: 'Mimic', settings: foe({ hp: 30, attack: 6, rate: 1, speed: 1.0, coins: 2 }), node: model('Mimic', look('Ant-mimic spider', 'ant-mimic.glb', { bug: { on: true } }), 82, 46, [BITES]) },
    { name: 'Jumping Spider', settings: foe({ hp: 34, attack: 7, rate: 0.9, speed: 1.1, coins: 2 }), node: model('Jumping Spider', look('Jumping spider', 'jumping-spider.glb', { bug: { on: true } }), 86, 54, [BITES]) },
    { name: 'Wolf Spider', settings: foe({ hp: 60, attack: 9, rate: 1.1, speed: 0.9, coins: 3 }), node: model('Wolf Spider', look('Wolf spider', 'wolf-spider.glb', { bug: { on: true } }), 102, 56, [BITES]) },
    { name: 'Black Widow', settings: foe({ hp: 50, attack: 14, rate: 1.4, speed: 0.8, coins: 4 }), node: model('Black Widow', look('Black widow', 'black-widow.glb', { bug: { on: true } }), 98, 58, [BITES]) },
    { name: 'Huntsman', settings: foe({ hp: 380, attack: 22, rate: 1.3, speed: 0.6, range: 4, coins: 20 }), node: model('Huntsman', look('Huntsman spider', 'huntsman.glb', { bug: { on: true } }), 170, 80, [BITES]) },
    { name: 'Dodo', settings: foe({ hp: 90, attack: 8, rate: 1.0, speed: 0.8, coins: 5 }), node: model('Dodo', look('Dodo', 'dodo.glb'), 80, 86) },
    { name: 'Dilo', settings: foe({ hp: 520, attack: 28, rate: 1.3, speed: 0.6, range: 4, coins: 30 }), node: model('Dilo', look('Dilophosaurus', 'dilo.glb', { moves: 'dilo' }), 170, 112, [DILO]) },
    { name: 'Sarcosuchus', settings: foe({ hp: 900, attack: 40, rate: 1.8, speed: 0.4, range: 4, coins: 40 }), node: model('Sarcosuchus', look('Sarcosuchus', 'sarcosuchus.glb', { bug: { on: true, legs: 4, stride: 1.4 } }), 210, 62) },
    { name: 'Deinosuchus', settings: foe({ hp: 1100, attack: 48, rate: 2.0, speed: 0.35, range: 4, coins: 50 }), node: model('Deinosuchus', look('Deinosuchus', 'deinosuchus.glb', { bug: { on: true, legs: 4, stride: 1.4 } }), 210, 70) },
  ],
  waves: 'Fly 3, Worm 2; Mimic 3, Fly 3; Jumping Spider 4, Worm 2!; Wolf Spider 3, Black Widow 2; Jumping Spider 3, Huntsman 1; '
    + 'Dodo 4, Black Widow 2; Wolf Spider 3, Dilo 1!; Dodo 2, Sarcosuchus 1, Deinosuchus 1',
};

export function antBag3d(): Project {
  const p = antBag2();
  p.name = 'Ant Bag Battle 3D';
  // the emoji battle's room and the nodes only it had go; the 3D battle takes its place (the shell's nodes stay)
  // (the base's guns too: made again, aiming at the 3D foes)
  const emojiOnly = new Set(['Ant', 'Ladybug', 'Beetle', 'Ant Soldier', 'Ladybug Soldier', 'Beetle Soldier', 'Spider', 'Scorpion', 'Battle Manager',
    ...BASE_GUNS.map((g) => `${g.item} Gun`)]);
  p.objects = p.objects.filter((o) => !emojiOnly.has(o.name));
  p.items = (p.items ?? []).filter((i) => !['Ant', 'Ladybug', 'Beetle'].includes(i.name));
  p.tables = (p.tables ?? []).filter((t) => t.name !== 'Bag Pieces');
  const rooms = p.rooms!;
  const at = rooms.findIndex((r) => r.name === 'Battle');
  const [old] = rooms.splice(at, 1);
  const room = addBagBattle(p, { room: 'Battle', results: 'Results', cast: MODEL_CAST });
  // (in the emoji battle's place: before the results)
  rooms.splice(rooms.indexOf(room), 1);
  rooms.splice(at, 0, room);
  room.id = old.id;
  // 8 waves; its own names
  for (const l of p.levels ?? []) l.waves = 8;
  for (const r of rooms) for (const n of r.ui ?? []) {
    if (n.name === 'Logo') { n.text = 'ANT BAG BATTLE 3D'; n.size = 36; }
    if (n.name === 'TitleKicker') n.text = 'ANTS VS EVERYTHING';
  }
  return p;
}
