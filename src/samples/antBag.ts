// samples/antBag.ts
// ------------------------------------------------------------
// 🐜 ANT BAG BATTLE — a demo in the style of merge-and-defend games (like
// Battle Bag: War Zone): a commander at her base throws ants at waves of
// spiders. Below, the BAG: buy ants with 🛒, drag one onto another of the same
// kind to merge them into a stronger one (🐜 → 🐞 → 🪲 → 🦗 → 🦂). Every ant in
// the bag launches itself at the nearest spider, harder the higher it is.
//
// EASY TO TWEAK: every number is a GAME VARIABLE (Game tab › Game variables):
// coins, prices, waves, spider health and speed, the ant tiers, their damage
// and which way each emoji's art faces. The rules are small blocks, each
// doing one job, in each object's events.
// ------------------------------------------------------------
import type { Action, Project } from '../types';
import { blankProject, uid } from '../sample';

/** A Custom code block (in { } of its own, so each block's names stay its own). */
const code = (text: string): Action => {
  const lines = text.trim().split('\n');
  const head = lines[0].startsWith('//') ? lines.shift()! + '\n' : '';
  return { block: 'code', args: { code: `${head}{\n${lines.map((l) => '  ' + l).join('\n')}\n}` } };
};
/** A block of the palette. */
const block = (id: string, args: Record<string, string | number> = {}): Action => ({ block: id, args });

/** The bag: 2 rows of 6 slots (the same numbers are Game variables). */
const SLOT = { x0: 60, y0: 278, size: 58, gap: 6, cols: 6, rows: 2 };

export function antBag(): Project {
  const p = blankProject('Ant Bag Battle');
  p.settings.background = '#e9c9b8';
  p.settings.scoreLabel = '🪙 Coins';
  p.globals = [
    // ---- the bag ----
    { name: 'startCoins', value: 15 },
    { name: 'price', value: 5 },
    { name: 'priceStep', value: 1 },
    { name: 'bagCols', value: SLOT.cols },
    { name: 'bagRows', value: SLOT.rows },
    // ---- the ants: one entry a tier, comma between ----
    { name: 'tiers', value: '🐜,🐞,🪲,🦗,🦂' },
    { name: 'damage', value: '1,3,8,20,50' },
    // which way each tier's emoji art faces (0 right, 90 up, 180 left), so it turns to where it flies
    { name: 'tierFacing', value: '180,135,135,180,180' },
    { name: 'shotSpeed', value: 7 },
    // ---- the spiders ----
    { name: 'waves', value: 10 },
    { name: 'base', value: 10 },
    { name: 'spiderHp', value: 2 },
    { name: 'spiderHpPerWave', value: 2 },
    { name: 'spiderSpeed', value: 0.9 },
    { name: 'spidersPerWave', value: 2 },
    { name: 'bossEvery', value: 5 },
    // (the game keeps these as it goes)
    { name: 'wave', value: 0 },
  ];

  const SLOT_AT = `const slotAt = (i) => ({ x: ${SLOT.x0} + (i % game.vars.bagCols) * ${SLOT.size + SLOT.gap}, y: ${SLOT.y0} + Math.floor(i / game.vars.bagCols) * ${SLOT.size + SLOT.gap} });`;
  const LIST = `const list = (v) => String(v).split(',').map((s) => s.trim());`;

  p.objects = [
    {
      id: 'manager', name: 'Manager',
      sprite: { shape: 'rect', color: '#00000000', w: 4, h: 4 },
      events: [
        {
          type: 'create', actions: [
            block('message', { text: 'Buy ants 🛒 · drag one onto another to merge!', seconds: 2.5 }),
            code(`
// starting coins, and the wave counters
game.score = game.vars.startCoins;
game.vars.drag = null;
game.vars.spawnLeft = 0;
game.vars.spawnTimer = 0;
game.vars.waveRest = 2.5;
`),
          ],
        },
        {
          type: 'step', actions: [
            code(`
// 1) PICK UP an ant under your finger, and carry it
const P = game.pointer;
if (P.down && !game.vars.drag) {
  const u = game.all('Unit').find((u) => P.x >= u.x && P.x <= u.x + u.w && P.y >= u.y && P.y <= u.y + u.h);
  if (u) { game.vars.drag = u; u.layer = 10; }
}
const d = game.vars.drag;
if (d && P.down) { d.x = P.x - d.w / 2; d.y = P.y - d.h / 2; }
`),
            code(`
// 2) DROP it: on the same kind = MERGE into the next tier; on another = swap; on an empty slot = move there
${SLOT_AT}
const P = game.pointer, d = game.vars.drag;
if (d && !P.down) {
  game.vars.drag = null;
  d.layer = 1;
  let best = -1, bestDist = ${SLOT.size};
  for (let i = 0; i < game.vars.bagCols * game.vars.bagRows; i++) {
    const s = slotAt(i), dist = Math.hypot(P.x - (s.x + ${SLOT.size / 2}), P.y - (s.y + ${SLOT.size / 2}));
    if (dist < bestDist) { best = i; bestDist = dist; }
  }
  const other = best >= 0 ? game.all('Unit').find((u) => u !== d && u.vars.slot === best) : null;
  const top = String(game.vars.tiers).split(',').length;
  if (other && other.vars.level === d.vars.level && d.vars.level < top) {
    other.vars.level += 1;
    d.destroy();
    game.beep(520 + other.vars.level * 120, 0.12);
    other.flash(0.3);
  } else if (other) { other.vars.slot = d.vars.slot; d.vars.slot = best; }
  else if (best >= 0) d.vars.slot = best;
}
`),
            code(`
// 3) every ant sits in its slot, looking its tier (bigger as it goes up)
${SLOT_AT}
${LIST}
const tiers = list(game.vars.tiers);
for (const u of game.all('Unit')) {
  u.emoji = tiers[u.vars.level - 1] ?? tiers[tiers.length - 1];
  const size = 34 + u.vars.level * 4;
  u.w = u.h = size;
  if (u !== game.vars.drag) { const s = slotAt(u.vars.slot); u.x = s.x + (${SLOT.size} - size) / 2; u.y = s.y + (${SLOT.size} - size) / 2; }
}
`),
            code(`
// 4) WAVES: spiders come one by one; a boss closes every bossEvery-th wave
if (game.vars.spawnLeft > 0) {
  game.vars.spawnTimer -= dt;
  if (game.vars.spawnTimer <= 0) {
    game.vars.spawnTimer = Math.max(0.35, 1.1 - game.vars.wave * 0.06);
    game.vars.spawnLeft -= 1;
    const boss = game.vars.spawnLeft === 0 && game.vars.wave % game.vars.bossEvery === 0;
    const e = game.spawn('Enemy', game.width - 10, random(60, 200));
    e.vars.hp = boss ? 40 + game.vars.wave * 12 : game.vars.spiderHp + game.vars.wave * game.vars.spiderHpPerWave;
    e.vars.speed = (boss ? 0.5 : random(0.8, 1.2) * game.vars.spiderSpeed) + game.vars.wave * 0.05;
    if (boss) { e.emoji = '🦂'; e.facing = 180; e.w = e.h = 64; e.vars.boss = true; }
  }
} else if (game.count('Enemy') === 0) {
  game.vars.waveRest -= dt;
  if (game.vars.waveRest <= 0) {
    if (game.vars.wave >= game.vars.waves) { game.win('All waves beaten! 🐜🏆'); return; }
    game.vars.wave += 1;
    game.vars.spawnLeft = 4 + game.vars.wave * game.vars.spidersPerWave;
    game.vars.waveRest = 2;
    if (game.vars.wave > 1) game.score += 5 + game.vars.wave;   // a wave bonus
    game.message('Wave ' + game.vars.wave + (game.vars.wave % game.vars.bossEvery === 0 ? ' — boss! 🦂' : ''), 1.4);
  }
}
`),
            code(`
// 5) the line at the top
game.hud = 'Wave ' + game.vars.wave + ' / ' + game.vars.waves + '   ·   Base ❤️ ' + game.vars.base + '   ·   🛒 ' + game.vars.price;
`),
          ],
        },
      ],
    },
    {
      id: 'commander', name: 'Commander',
      sprite: { shape: 'emoji', emoji: '🧑‍✈️', color: '#000000', w: 64, h: 64 },
      events: [],
    },
    {
      id: 'base', name: 'Base',
      sprite: { shape: 'emoji', emoji: '🏰', color: '#000000', w: 80, h: 80 },
      events: [
        {
          type: 'collision', param: 'Enemy', actions: [
            code(`// a spider reached the base: a boss hurts 5
game.vars.base -= other.vars.boss ? 5 : 1;`),
            block('destroyOther'),
            block('flash', { seconds: 0.4 }),
            block('beep', { pitch: 140, length: 0.2 }),
            block('ifCompare', { what: 'base', op: '<=', value: 0 }),
            block('gameOver', { text: 'The base fell! 🕷️' }),
          ],
        },
      ],
    },
    {
      id: 'slot', name: 'Slot',
      sprite: { shape: 'rect', color: '#c9a18c', w: SLOT.size, h: SLOT.size },
      events: [],
    },
    {
      id: 'unit', name: 'Unit',
      sprite: { shape: 'emoji', emoji: '🐜', color: '#000000', w: 38, h: 38, facing: 180 },
      vars: [{ name: 'level', value: 1 }, { name: 'slot', value: 0 }],
      layer: 1,
      events: [
        {
          type: 'timer', param: '1', actions: [code(`
// every second (the timer above): throw an ant of this tier at the nearest spider (not while it's being dragged)
${LIST}
if (game.vars.drag === self) return;
const c = game.all('Commander')[0];
const target = game.nearest('Enemy', c ?? self);
if (!target) return;
const b = game.spawn('Shot', c ? c.x + c.w : 80, (c ? c.cy : 120) - 10 + random(-10, 10));
const i = self.vars.level - 1;
b.emoji = self.emoji;
b.facing = Number(list(game.vars.tierFacing)[i] ?? 180);   // so it turns to where it flies
b.vars.damage = Number(list(game.vars.damage)[i] ?? 1);
b.vars.target = target;
`)],
        },
      ],
    },
    {
      id: 'shot', name: 'Shot',
      sprite: { shape: 'emoji', emoji: '🐜', color: '#000000', w: 22, h: 22, facing: 180 },
      events: [
        {
          type: 'step', actions: [
            code(`
// fly at its spider (or the nearest one, if it's gone)
let t = self.vars.target;
if (!t || !t.alive) t = self.vars.target = game.nearest('Enemy', self);
if (!t) { self.destroy(); return; }
self.moveToward(t.cx - self.w / 2, t.cy - self.h / 2, game.vars.shotSpeed);
`),
            block('angleFromDir'),
          ],
        },
        {
          type: 'collision', param: 'Enemy', actions: [
            code(`// hit: the spider loses this ant's damage
other.vars.hp -= self.vars.damage;
other.flash(0.15);
if (other.vars.hp <= 0) { other.destroy(); game.score += other.vars.boss ? 15 : 1; game.beep(880, 0.05); }`),
            block('destroySelf'),
          ],
        },
      ],
    },
    {
      id: 'enemy', name: 'Enemy',
      // (the spider emoji is drawn from above, its head up: "Art faces" Up, so it turns to where it walks)
      sprite: { shape: 'emoji', emoji: '🕷️', color: '#000000', w: 40, h: 40, facing: 90 },
      vars: [{ name: 'hp', value: 3 }, { name: 'speed', value: 1 }, { name: 'boss', value: false }],
      events: [
        {
          type: 'step', actions: [
            code(`// walk to the base
const base = game.all('Base')[0];
if (base) self.moveToward(base.x, base.y + base.h / 2 - self.h / 2, self.vars.speed);`),
            block('angleFromDir'),
          ],
        },
      ],
    },
    {
      id: 'shop', name: 'Shop',
      sprite: { shape: 'emoji', emoji: '🛒', color: '#000000', w: 64, h: 64 },
      events: [
        {
          type: 'tapSelf', actions: [
            code(`
// buy an ant into the first empty slot (its price goes up by priceStep each time)
const n = game.vars.bagCols * game.vars.bagRows;
const used = new Set(game.all('Unit').map((u) => u.vars.slot));
let free = -1;
for (let i = 0; i < n; i++) if (!used.has(i)) { free = i; break; }
if (free < 0) { game.message('The bag is full — merge some ants!', 1.2); return; }
if (game.score < game.vars.price) { game.message('Not enough coins 🪙', 1); return; }
game.score -= game.vars.price;
game.vars.price += game.vars.priceStep;
const u = game.spawn('Unit', 0, 0);
u.vars.slot = free;
u.vars.level = 1;
`),
            block('flash', { seconds: 0.15 }),
            block('beep', { pitch: 660, length: 0.06 }),
          ],
        },
      ],
    },
  ];

  // the battlefield on top, the bag below
  const place = (objectId: string, x: number, y: number) => ({ id: uid(), objectId, x, y });
  const slots = [];
  for (let r = 0; r < SLOT.rows; r++) for (let c = 0; c < SLOT.cols; c++) slots.push(place('slot', SLOT.x0 + c * (SLOT.size + SLOT.gap), SLOT.y0 + r * (SLOT.size + SLOT.gap)));
  p.rooms = [{
    id: 'room-1', name: 'Battle', scene: [
      place('manager', 2, 2),
      place('base', 10, 90),
      place('commander', 88, 100),
      ...slots,
      place('shop', 470, 300),
    ],
    background: '#e9c9b8',
  }];
  delete p.scene;
  return p;
}
