// scripts/antMaps.mts
// ------------------------------------------------------------
// 🐜 ANT SCOUT MAPS -> a PocketForge project: one room per Ant Scout map (Backyard, Park, House, Underground), the
// ant, food and water, the nest, props, spiders and beetles, hazards and the doors between rooms -- all with the
// behaviours PocketForge already has (survival, colonyNest, interactable, collectible, health, followAttack, wander,
// topDown). Approximate by design: Ant Scout's pixel-perfect digging is a tile map here, its zap/trap timings are
// touch damage, its unlock gates are plain doors.
//
//   npx tsx scripts/antMaps.mts [/tmp/ws/ant] [out.json]     writes src/templates-data/ant-scout.json
//   import { antScout } from './antMaps.mts'                 the project, built in memory
//
// Numbers (counts, refills, respawns, drains, world sizes) are read from Ant Scout's js/core/config.js when it is
// there, else the values it had on 2026-12-15 are used (GAME TUNING: Ant Scout's own).
// ------------------------------------------------------------
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Action, EventDef, Instance, ObjectDef, Project, Room, TileDef } from '../src/types.ts';
import { blankProject } from '../src/sample.ts';

// ---------- Ant Scout's numbers ----------
interface Theme { food: [number, number, number]; water: [number, number, number]; counts: Record<string, number> }
export interface AntNumbers {
  CELL: number; COLS: number; ROWS: number; surfaceRow: number;
  hungerDrain: number; thirstDrain: number; starve: number; regen: number; regenAt: number; refill: number; nestRadius: number;
  yard: Theme; park: Theme; house: Theme;
  spiderDmg: number; spiderCool: number; beetleDmg: number; beetleCool: number;
  zapDmg: number; trapDmg: number; sugar: number;
}
const DEFAULTS: AntNumbers = {
  CELL: 30, COLS: 70, ROWS: 120, surfaceRow: 10,
  hungerDrain: 0.35, thirstDrain: 0.5, starve: 2, regen: 1.5, regenAt: 40, refill: 8, nestRadius: 2.5,
  yard: { food: [14, 34, 22], water: [8, 30, 18], counts: { rock: 22, twig: 14, flower: 16, tuft: 40 } },
  park: { food: [20, 40, 20], water: [10, 34, 16], counts: { rock: 26, twig: 18, flower: 34, tuft: 50 } },
  house: { food: [10, 50, 26], water: [4, 34, 20], counts: {} },
  spiderDmg: 14, spiderCool: 1.1, beetleDmg: 10, beetleCool: 1.3, zapDmg: 18, trapDmg: 45, sugar: 40,
};
/** The numbers of Ant Scout's config.js (a missing one keeps its default). */
export function readNumbers(dir?: string): AntNumbers {
  const n: AntNumbers = structuredClone(DEFAULTS);
  const file = dir ? `${dir}/js/core/config.js` : '';
  if (!file || !existsSync(file)) return n;
  const src = readFileSync(file, 'utf8');
  const num = (re: RegExp, fb: number) => { const m = re.exec(src); return m ? Number(m[1]) : fb; };
  n.CELL = num(/const CELL\s*=\s*(\d+)/, n.CELL); n.COLS = num(/COLS\s*=\s*(\d+)/, n.COLS); n.ROWS = num(/ROWS\s*=\s*(\d+)/, n.ROWS);
  n.surfaceRow = num(/surfaceRow\s*=\s*(\d+)/, n.surfaceRow);
  n.hungerDrain = num(/foodDrain:\s*([\d.]+)/, n.hungerDrain); n.thirstDrain = num(/waterDrain:\s*([\d.]+)/, n.thirstDrain);
  n.starve = num(/hpStarve:\s*([\d.]+)/, n.starve); n.regen = num(/hpRegen:\s*([\d.]+)/, n.regen);
  n.regenAt = num(/regenThreshold:\s*([\d.]+)/, n.regenAt / 100) * (/regenThreshold/.test(src) ? 100 : 1);
  n.refill = num(/nestRefillFood:\s*([\d.]+)/, n.refill); n.nestRadius = num(/nestRadius:\s*([\d.]+)/, n.nestRadius);
  const theme = (name: string, t: Theme) => {
    const m = new RegExp(`const ${name}_THEME\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(src);
    if (!m) return;
    const b = m[1];
    const f = /food:\s*\{\s*refill:\s*(\d+),\s*respawnSec:\s*(\d+)/.exec(b), w = /water:\s*\{\s*refill:\s*(\d+),\s*respawnSec:\s*(\d+)/.exec(b);
    const c = /counts:\s*\{([^}]*)\}/.exec(b);
    if (c) for (const part of c[1].split(',')) { const kv = /(\w+):\s*(\d+)/.exec(part); if (!kv) continue; if (kv[1] === 'food' && f) t.food = [Number(kv[2]), Number(f[1]), Number(f[2])]; else if (kv[1] === 'water' && w) t.water = [Number(kv[2]), Number(w[1]), Number(w[2])]; else t.counts[kv[1]] = kv[1] === 'tuft' ? Math.min(Number(kv[2]), 60) : Number(kv[2]); }
  };
  theme('SURFACE', n.yard); theme('PARK', n.park); theme('HOUSE', n.house);
  const sp = /spider:\s*\{[\s\S]*?attackDamage:\s*(\d+),[\s\S]*?attackCooldown:\s*([\d.]+)/.exec(src), be = /beetle:\s*\{[\s\S]*?attackDamage:\s*(\d+),[\s\S]*?attackCooldown:\s*([\d.]+)/.exec(src);
  if (sp) { n.spiderDmg = Number(sp[1]); n.spiderCool = Number(sp[2]); }
  if (be) { n.beetleDmg = Number(be[1]); n.beetleCool = Number(be[2]); }
  n.zapDmg = num(/zap:\s*\{[^}]*dmg:\s*(\d+)/, n.zapDmg); n.trapDmg = num(/trap:\s*\{[^}]*dmg:\s*(\d+)/, n.trapDmg);
  n.sugar = num(/sugar:\s*\{\s*refill:\s*(\d+)/, n.sugar);
  return n;
}

// ---------- small helpers ----------
const hash01 = (s: number) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
let seq = 0;
const iid = () => `a${(++seq).toString(36)}`;
const b = (block: string, args: Record<string, string | number> = {}): Action => ({ block, args });
const ev = (type: string, actions: Action[], param?: string): EventDef => ({ type, actions, ...(param !== undefined ? { param } : {}) });
const node = (id: string, name: string, emoji: string, size: number, extra: Partial<ObjectDef> = {}): ObjectDef =>
  ({ id, name, sprite: { shape: 'emoji', emoji, color: '#ffffff', w: size, h: size }, events: [], ...extra });
const put = (objectId: string, cx: number, cy: number, size: number): Instance => ({ id: iid(), objectId, x: Math.round(cx - size / 2), y: Math.round(cy - size / 2) });

/** A door: walk onto it, appear at a spawn mat called `spawn` in `room`. */
const doorUse = (room: string, spawn: string) => ({ id: 'interactable', settings: { kind: 'door', how: 'walk', room, spawn, reach: 0, prompt: '' } });
/** A spawn mat: a place a door sends the player to (it does nothing else: its switch is keyed to a key nobody has). */
const matUse = (here: string) => ({ id: 'interactable', settings: { kind: 'switch', how: 'key', key: 'F13', name: '_mat', here, reach: 0 } });

export function antScout(dir?: string): Project {
  seq = 0;
  const N = readNumbers(dir);
  const p = blankProject('Ant Scout');
  p.settings.width = 800; p.settings.height = 450; p.settings.background = '#4e7a3a'; p.settings.showScore = true; p.settings.scoreLabel = 'Gems';
  p.settings.view3d = 90;
  p.globals = [{ name: 'colonyFood', value: 0 }];
  const YARD_W = 3600, YARD_H = 2400, HOUSE_W = 3000, HOUSE_H = 2000, UG_W = N.COLS * N.CELL, UG_H = N.ROWS * N.CELL;

  // ---------- nodes ----------
  const drain = `hunger ${N.hungerDrain}, thirst ${N.thirstDrain}`;
  const ant = node('ant', 'Ant', '🐜', 34, {
    playable: true, persistent: true, solidTiles: true, layer: 5, vars: [{ name: 'hp', value: 100 }, { name: 'hpMax', value: 100 }],
    behaviours: [
      { id: 'topDown', settings: { speed: 3.4, face: 'auto', solid: true, inside: true } },
      { id: 'health', settings: { name: 'hp', most: 100, touch: `Mousetrap ${N.trapDmg}, Outlet ${N.zapDmg}`, safe: 0.6, end: 'over', over: '💀 The ant starved or was eaten', bar: 'always' } },
      { id: 'survival', settings: { live: true, needs: drain, most: 100, zones: 'Anthill, Nest' /* (refills every need at 5 a second: the checker reads "Nest:*:8" as a node name, so no rate is written) */, reach: Math.round(N.nestRadius * N.CELL), pause: true, health: 'hp', harm: N.starve, regen: N.regen, regenAt: Math.round(N.regenAt) } },
    ],
    events: [ev('step', [b('setHud', { text: '🍖 {self.hunger} · 💧 {self.thirst} · ❤️ {self.hp}' })])],
  });
  const worker = node('worker', 'Worker', '🐜', 22, {
    layer: 2, behaviours: [{ id: 'colony', settings: { job: 'forager', home: 'Anthill', food: 'Food', stockpile: 'colonyFood', speed: 1.6, radius: 320 } }],
  });
  const food = (id: string, name: string, emoji: string, amount: number, respawn: number, size = 26): ObjectDef =>
    node(id, name, emoji, size, { behaviours: [{ id: 'collectible', settings: { gives: 'own', name: 'hunger', amount, respawn, burst: 'sparks', magnet: 0 } }] });
  const objects: ObjectDef[] = [
    ant, worker,
    // ---- the colony: the anthill is the way down AND the nest that refills the ant and hatches workers ----
    node('anthill', 'Anthill', '⛰️', 110, {
      layer: 1, behaviours: [
        doorUse('Underground', 'down'),
        { id: 'colonyNest', settings: { worker: 'Worker', stockpile: 'colonyFood', cost: 5, cooldown: 6, first: 8, maxPop: 8, food: 'Food', foodRespawn: 22, foodArea: 700, foodKeep: 8 } },
      ],
    }),
    node('nest', 'Nest', '🕳️', 150, { layer: -1 }),
    // ---- things to eat and drink ----
    food('food', 'Food', '🌾', N.yard.food[1], N.yard.food[2]),
    food('parkfood', 'Park food', '🍓', N.park.food[1], N.park.food[2], 28),
    food('housefood', 'Crumb', '🍞', N.house.food[1], N.house.food[2], 26),
    food('sugar', 'Sugar', '🍬', N.sugar, 180, 34),
    node('water', 'Water', '💧', 24, { behaviours: [{ id: 'collectible', settings: { gives: 'own', name: 'thirst', amount: N.yard.water[1], respawn: N.yard.water[2], burst: 'sparks' } }] }),
    node('gem', 'Gem', '💎', 38, { behaviours: [{ id: 'collectible', settings: { gives: 'score', amount: 1, burst: 'sparks' } }] }),
    node('pebble', 'Pebble', '🪨', 20, { layer: 1 }),
    // ---- props ----
    node('rock', 'Rock', '🪨', 40), node('twig', 'Twig', '🪵', 38), node('flower', 'Flower', '🌼', 30), node('tuft', 'Grass', '🌿', 28),
    // ---- enemies ----
    node('spider', 'Spider', '🕷️', 40, {
      layer: 3, vars: [{ name: 'hp', value: 3 }], behaviours: [
        { id: 'health', settings: { name: 'hp', most: 3, end: 'destroy', burst: 'explosion', bar: 'hurt' } },
        { id: 'wander', settings: { area: 'home', radius: 220, speed: 0.9, pause: 1.2 } },
        { id: 'followAttack', settings: { target: 'Ant', sight: 210, speed: 1.5, range: 6, every: N.spiderCool, damage: N.spiderDmg, lose: 330, after: 'home' } },
      ],
    }),
    node('beetle', 'Beetle', '🪲', 46, {
      layer: 3, vars: [{ name: 'hp', value: 5 }], behaviours: [
        { id: 'health', settings: { name: 'hp', most: 5, end: 'destroy', burst: 'explosion', bar: 'hurt' } },
        { id: 'wander', settings: { area: 'home', radius: 200, speed: 0.7, pause: 1.5 } },
        { id: 'followAttack', settings: { target: 'Ant', sight: 180, speed: 1, range: 6, every: N.beetleCool, damage: N.beetleDmg, lose: 270, after: 'home' } },
      ],
    }),
    // ---- house hazards (touch damage, set on the ant) ----
    node('outlet', 'Outlet', '⚡', 70, { layer: 1 }),
    node('trap', 'Mousetrap', '🪤', 56, { layer: 1 }),
    node('spill', 'Spill', '💦', 130, { layer: -1 }),
    // ---- doors between rooms, and the mats they send the ant to ----
    node('parkgate', 'Park gate', '🚪', 90, { layer: 1, behaviours: [doorUse('Park', 'fromYard')] }),
    node('housedoor', 'House door', '🚪', 90, { layer: 1, behaviours: [doorUse('House', 'fromYard')] }),
    node('gate', 'Gate home', '🏡', 90, { layer: 1, behaviours: [doorUse('Backyard', 'fromPark')] }),
    node('backdoor', 'Back door', '🚪', 90, { layer: 1, behaviours: [doorUse('Backyard', 'fromHouse')] }),
    node('upshaft', 'Shaft up', '⬆️', 60, { layer: 1, behaviours: [doorUse('Backyard', 'fromHill')] }),
    node('mathill', 'Hill mat', '📍', 16, { behaviours: [matUse('fromHill')] }),
    node('matpark', 'Park mat', '📍', 16, { behaviours: [matUse('fromPark')] }),
    node('mathouse', 'House mat', '📍', 16, { behaviours: [matUse('fromHouse')] }),
    node('matdown', 'Down mat', '📍', 16, { behaviours: [matUse('down')] }),
    node('matyard', 'Yard mat', '📍', 16, { behaviours: [matUse('fromYard')] }),
  ];
  p.objects = objects;

  // ---------- helpers to scatter things deterministically ----------
  const scatter = (scene: Instance[], id: string, n: number, seed: number, w: number, h: number, size: number, keep: { x: number; y: number; r: number }[] = []) => {
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0;
      for (let t = 0; t < 12; t++) {
        x = 80 + hash01(seed + i * 1.37 + t * 0.11) * (w - 160); y = 80 + hash01(seed + i * 2.53 + t * 0.19 + 7) * (h - 160);
        if (!keep.some((k) => Math.hypot(x - k.x, y - k.y) < k.r)) break;
      }
      scene.push(put(id, x, y, size));
    }
  };
  const outdoors = (scene: Instance[], t: Theme, base: number, foodId: string, keep: { x: number; y: number; r: number }[]) => {
    scatter(scene, foodId, t.food[0], base + 100, YARD_W, YARD_H, 28, keep);
    scatter(scene, 'water', t.water[0], base + 200, YARD_W, YARD_H, 24, keep);
    scatter(scene, 'rock', t.counts.rock ?? 20, base + 31, YARD_W, YARD_H, 40);
    scatter(scene, 'twig', t.counts.twig ?? 14, base + 47, YARD_W, YARD_H, 38);
    scatter(scene, 'flower', t.counts.flower ?? 16, base + 59, YARD_W, YARD_H, 30);
    scatter(scene, 'tuft', t.counts.tuft ?? 40, base + 11, YARD_W, YARD_H, 28);
  };

  // ---------- 1. BACKYARD ----------
  const hill = { x: YARD_W * 0.32, y: YARD_H * 0.42 };
  const yard: Instance[] = [];
  outdoors(yard, N.yard, 0, 'food', [{ ...hill, r: N.CELL * 4 }]);
  yard.push(put('nest', hill.x, hill.y, 150), put('anthill', hill.x, hill.y, 110));
  yard.push(put('mathill', hill.x + 40, hill.y + 150, 16));
  const pg = { x: YARD_W * 0.86, y: 120 }, hd = { x: YARD_W - 90, y: YARD_H * 0.62 };
  yard.push(put('parkgate', pg.x, pg.y, 90), put('housedoor', hd.x, hd.y, 90));
  yard.push(put('matpark', pg.x - 20, pg.y + 130, 16), put('mathouse', hd.x - 130, hd.y, 16));
  for (let i = 0; i < 4; i++) yard.push(put('worker', hill.x + 100 * Math.cos(i * 1.57), hill.y + 100 * Math.sin(i * 1.57), 22));
  for (let i = 0; i < 5; i++) {   // spiders spawn outside the anthill's safe radius (5 cells)
    let x = 0, y = 0;
    for (let t = 0; t < 12; t++) { x = 100 + hash01(900 + i * 3.1 + t) * (YARD_W - 200); y = 100 + hash01(950 + i * 2.7 + t) * (YARD_H - 200); if (Math.hypot(x - hill.x, y - hill.y) > N.CELL * 8) break; }
    yard.push(put('spider', x, y, 40));
  }
  yard.push(put('ant', hill.x + 40, hill.y + 150, 34));
  const backyard: Room = { id: 'room-backyard', name: 'Backyard', scene: yard, background: '#4e7a3a', width: YARD_W, height: YARD_H, camera: { follow: 'Ant', zoom: 1, smooth: 0.8 } };

  // ---------- 2. PARK ----------
  const park: Instance[] = [];
  outdoors(park, N.park, 400, 'parkfood', [{ x: YARD_W * 0.5, y: YARD_H - 110, r: 250 }]);
  park.push(put('gate', YARD_W * 0.5, YARD_H - 110, 90), put('matyard', YARD_W * 0.5, YARD_H - 260, 16));
  for (let i = 0; i < 8; i++) { const x = 120 + hash01(1200 + i * 3.1) * (YARD_W - 240), y = 120 + hash01(1250 + i * 2.7) * (YARD_H - 700); park.push(put('spider', x, y, 40)); }
  const parkRoom: Room = { id: 'room-park', name: 'Park', scene: park, background: '#3f6a33', width: YARD_W, height: YARD_H, camera: { follow: 'Ant', zoom: 1, smooth: 0.8 } };

  // ---------- 3. HOUSE ----------
  const house: Instance[] = [];
  const door = { x: 150, y: HOUSE_H - 130 };
  house.push(put('backdoor', door.x, door.y, 90), put('matyard', door.x + 140, door.y, 16));
  const hz = (id: string, fx: number, fy: number, size: number) => house.push(put(id, HOUSE_W * fx, HOUSE_H * fy, size));
  [[0.42, 0.30], [0.62, 0.30], [0.42, 0.62], [0.62, 0.62]].forEach(([fx, fy]) => hz('rock', fx, fy, 100));          // table / chair legs
  hz('spill', 0.22, 0.34, 130); hz('spill', 0.78, 0.72, 130);
  hz('outlet', 0.88, 0.18, 70); hz('outlet', 0.52, 0.88, 70);
  hz('trap', 0.30, 0.76, 56); hz('trap', 0.72, 0.46, 56); hz('trap', 0.90, 0.34, 56);
  house.push(put('housefood', HOUSE_W * 0.30, HOUSE_H * 0.76 - 6, 26), put('housefood', HOUSE_W * 0.72, HOUSE_H * 0.46 - 6, 26), put('housefood', HOUSE_W * 0.9, HOUSE_H * 0.34 - 6, 26));  // bait on the traps
  hz('sugar', 0.93, 0.12, 34);                                                                                      // the grand prize
  scatter(house, 'housefood', N.house.food[0], 1301, HOUSE_W, HOUSE_H, 26, [{ x: door.x, y: door.y, r: N.CELL * 4 }]);
  scatter(house, 'water', N.house.water[0], 1411, HOUSE_W, HOUSE_H, 24, [{ x: door.x, y: door.y, r: N.CELL * 4 }]);
  for (let i = 0; i < 4; i++) house.push(put('beetle', 400 + hash01(1500 + i) * (HOUSE_W - 800), 200 + hash01(1550 + i) * (HOUSE_H - 500), 46));
  for (let i = 0; i < 2; i++) house.push(put('spider', 600 + hash01(1600 + i) * (HOUSE_W - 1000), 300 + hash01(1650 + i) * (HOUSE_H - 600), 40));
  const houseRoom: Room = { id: 'room-house', name: 'House', scene: house, background: '#cfc9b8', width: HOUSE_W, height: HOUSE_H, camera: { follow: 'Ant', zoom: 1, smooth: 0.8 } };

  // ---------- 4. UNDERGROUND: the dig world as a tile map (shaft, chambers, a hidden cavern with the gem) ----------
  const T = 60, cols = Math.ceil(UG_W / T), rows = Math.ceil(UG_H / T), surf = Math.floor(N.surfaceRow * N.CELL / T);
  const tiles: TileDef[] = [
    { id: 't-dirt', name: 'Dirt', emoji: '', color: '#6b4a2b', solid: true },
    { id: 't-grass', name: 'Grass', emoji: '', color: '#4e7a3a', solid: true },
    { id: 't-rock', name: 'Stone', emoji: '', color: '#7a7a80', solid: true },
  ];
  p.tiles = tiles;
  const cells: Record<string, string> = {};
  for (let y = surf; y < rows; y++) for (let x = 0; x < cols; x++) cells[`${x},${y}`] = y === surf ? 't-grass' : (hash01(x * 7 + y * 13) < 0.06 ? 't-rock' : 't-dirt');
  const carve = (cx: number, cy: number, rx: number, ry: number) => {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      if (x < 0 || y <= surf - 1 || x >= cols || y >= rows) continue;
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) delete cells[`${x},${y}`];
    }
  };
  const entCol = Math.floor(cols / 2);
  for (let y = surf; y < surf + 6; y++) { delete cells[`${entCol},${y}`]; delete cells[`${entCol + 1},${y}`]; }
  carve(entCol + 1, surf + 6, 4, 2.5);                                          // the home chamber under the shaft
  const cav = { c: Math.floor(cols * 0.72), r: Math.floor(rows * 0.45) };
  carve(cav.c, cav.r, 5, 3.5); carve(cav.c - 6, cav.r - 3, 2.4, 2); carve(cav.c + 4, cav.r + 4, 2.2, 1.8);
  for (let x = entCol + 2; x <= cav.c - 5; x++) { delete cells[`${x},${surf + 12}`]; delete cells[`${x},${surf + 13}`]; }   // a tunnel the digger would make
  for (let y = surf + 7; y <= surf + 13; y++) { delete cells[`${entCol + 2},${y}`]; delete cells[`${entCol + 3},${y}`]; }
  for (let y = surf + 13; y <= cav.r; y++) { delete cells[`${cav.c - 5},${y}`]; delete cells[`${cav.c - 4},${y}`]; }
  const ug: Instance[] = [];
  const homeX = (entCol + 1) * T, homeY = (surf + 6) * T;
  ug.push(put('nest', homeX, homeY, 150), put('upshaft', entCol * T + T, (surf + 0.2) * T + 20, 60), put('matdown', entCol * T + T, (surf + 2) * T, 16));
  ug.push(put('gem', (cav.c + 0.5) * T, (cav.r + 0.5) * T, 38));
  for (let i = 0; i < 7; i++) ug.push(put('pebble', (entCol + 4 + i * 2.2) * T, (surf + 12.5) * T, 20));
  const underground: Room = {
    id: 'room-underground', name: 'Underground', scene: ug, background: '#3a2a1a', width: cols * T, height: rows * T,
    tiles: { size: T, cells }, camera: { follow: 'Ant', zoom: 1, smooth: 0.8 },
  };

  // a game-wide way to win and lose: the gem is the goal; the ant's health running out (end: over) loses
  p.rules = { win: [{ kind: 'score', value: 1 }], lose: [{ kind: 'time', value: 3600 }], showGoal: true, winText: '💎 You found the gem and brought glory home!', loseText: '⏰ The day is over' };

  p.rooms = [backyard, parkRoom, houseRoom, underground];
  return p;
}

// ---------- command line ----------
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = process.argv[2] && existsSync(process.argv[2]) ? process.argv[2] : '/tmp/ws/ant';
  const out = process.argv[3] ?? fileURLToPath(new URL('../src/templates-data/ant-scout.json', import.meta.url));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(antScout(dir), null, 1));
  console.log(`wrote ${out}`);
}
