// samples/antBag.ts
// ------------------------------------------------------------
// 🐜 ANT BAG BATTLE — a demo in the style of merge-and-defend games (like
// Battle Bag: War Zone): a commander at her base throws ants at waves of
// spiders. Below, the BAG: buy ants with 🛒, drag one onto another of the same
// kind to merge them into a stronger one (🐜 → 🐞 → 🪲 → 🦗 → 🦂). Every ant in
// the bag launches itself at the nearest spider, harder the higher it is.
// Built from ordinary blocks and Custom code, so all of it can be changed.
// ------------------------------------------------------------
import type { Action, Project } from '../types';
import { blankProject, uid } from '../sample';

/** A Custom code block. */
const code = (text: string): Action => ({ block: 'code', args: { code: text.trim() } });

/** The bag: 2 rows of 6 slots (its own numbers in the Manager's code too). */
const SLOT = { x0: 60, y0: 278, size: 58, gap: 6, cols: 6, rows: 2 };

export function antBag(): Project {
  const p = blankProject('Ant Bag Battle');
  p.settings.background = '#e9c9b8';
  p.settings.scoreLabel = '🪙 Coins';
  p.globals = [
    { name: 'wave', value: 0 },
    { name: 'waves', value: 10 },
    { name: 'base', value: 10 },
    { name: 'price', value: 5 },
  ];

  p.objects = [
    {
      id: 'manager', name: 'Manager',
      sprite: { shape: 'rect', color: '#00000000', w: 4, h: 4 },
      events: [
        {
          type: 'create', actions: [code(`
// 🐜 The bag's slots and the ant tiers (change them here)
game.vars.slot = { x0: ${SLOT.x0}, y0: ${SLOT.y0}, size: ${SLOT.size}, gap: ${SLOT.gap}, cols: ${SLOT.cols}, rows: ${SLOT.rows} };
game.vars.tiers = ['🐜', '🐞', '🪲', '🦗', '🦂'];
game.vars.damage = [1, 3, 8, 20, 50];
game.vars.drag = null;
game.score = 15;               // starting coins: enough for three ants
game.vars.spawnLeft = 0;
game.vars.spawnTimer = 0;
game.vars.waveRest = 1.5;
`)],
        },
        {
          type: 'step', actions: [code(`
const S = game.vars.slot;
const slotAt = (i) => ({ x: S.x0 + (i % S.cols) * (S.size + S.gap), y: S.y0 + Math.floor(i / S.cols) * (S.size + S.gap) });
const units = game.all('Unit');
const P = game.pointer;

// ---- dragging ants in the bag ----
if (P.down && !game.vars.drag) {
  const u = units.find((u) => P.x >= u.x && P.x <= u.x + u.w && P.y >= u.y && P.y <= u.y + u.h);
  if (u) { game.vars.drag = u; u.layer = 10; }
}
const d = game.vars.drag;
if (d && P.down) { d.x = P.x - d.w / 2; d.y = P.y - d.h / 2; }
if (d && !P.down) {
  game.vars.drag = null;
  d.layer = 1;
  // the slot under the finger
  let best = -1, bestDist = S.size;
  for (let i = 0; i < S.cols * S.rows; i++) {
    const s = slotAt(i), dist = Math.hypot(P.x - (s.x + S.size / 2), P.y - (s.y + S.size / 2));
    if (dist < bestDist) { best = i; bestDist = dist; }
  }
  const other = best >= 0 ? units.find((u) => u !== d && u.vars.slot === best) : null;
  if (other && other.vars.level === d.vars.level && d.vars.level < game.vars.tiers.length) {
    // MERGE: two of a kind make one of the next
    other.vars.level += 1;
    d.destroy();
    game.beep(520 + other.vars.level * 120, 0.12);
    other.flash(0.3);
  } else if (other) {
    // swap places
    other.vars.slot = d.vars.slot;
    d.vars.slot = best;
  } else if (best >= 0) {
    d.vars.slot = best;
  }
}
// every ant sits in its slot, looking its tier
for (const u of game.all('Unit')) {
  u.emoji = game.vars.tiers[u.vars.level - 1];
  const size = 34 + u.vars.level * 4;
  u.w = u.h = size;
  if (u !== game.vars.drag) { const s = slotAt(u.vars.slot); u.x = s.x + (S.size - size) / 2; u.y = s.y + (S.size - size) / 2; }
}

// ---- waves of spiders ----
const enemies = game.count('Enemy');
if (game.vars.spawnLeft > 0) {
  game.vars.spawnTimer -= dt;
  if (game.vars.spawnTimer <= 0) {
    game.vars.spawnTimer = Math.max(0.35, 1.1 - game.vars.wave * 0.06);
    game.vars.spawnLeft -= 1;
    const boss = game.vars.spawnLeft === 0 && game.vars.wave % 5 === 0;
    const e = game.spawn('Enemy', game.width - 10, random(60, 200));
    e.vars.hp = e.vars.maxHp = boss ? 40 + game.vars.wave * 12 : 2 + game.vars.wave * 2;
    e.vars.speed = boss ? 0.5 : random(0.7, 1.1) + game.vars.wave * 0.05;
    if (boss) { e.emoji = '🦂'; e.w = e.h = 64; }
  }
} else if (enemies === 0) {
  game.vars.waveRest -= dt;
  if (game.vars.waveRest <= 0) {
    if (game.vars.wave >= game.vars.waves) { game.win('All waves beaten! 🐜🏆'); return; }
    game.vars.wave += 1;
    game.vars.spawnLeft = 4 + game.vars.wave * 2;
    game.vars.waveRest = 2;
    if (game.vars.wave > 1) game.score += 5 + game.vars.wave;   // a wave bonus
    game.message('Wave ' + game.vars.wave + (game.vars.wave % 5 === 0 ? ' — boss! 🦂' : ''), 1.4);
  }
}
game.hud = 'Wave ' + game.vars.wave + ' / ' + game.vars.waves + '   ·   Base ❤️ ' + game.vars.base + '   ·   🛒 ' + game.vars.price;
`)],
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
          type: 'collision', param: 'Enemy', actions: [code(`
// a spider reached the base
other.destroy();
game.vars.base -= other.emoji === '🦂' ? 5 : 1;
self.flash(0.4);
game.beep(140, 0.2);
if (game.vars.base <= 0) game.gameOver('The base fell! 🕷️');
`)],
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
      sprite: { shape: 'emoji', emoji: '🐜', color: '#000000', w: 38, h: 38 },
      vars: [{ name: 'level', value: 1 }, { name: 'slot', value: 0 }],
      layer: 1,
      events: [
        {
          type: 'timer', param: '1', actions: [code(`
// launch an ant at the nearest spider (not while it's being dragged)
if (game.vars.drag === self) return;
const target = game.nearest('Enemy', game.all('Commander')[0] ?? self);
if (!target) return;
const c = game.all('Commander')[0];
const b = game.spawn('Shot', (c ? c.x + c.w : 80), (c ? c.cy : 120) - 10 + random(-10, 10));
b.emoji = self.emoji;
b.vars.damage = game.vars.damage[self.vars.level - 1];
b.vars.target = target;
`)],
        },
      ],
    },
    {
      id: 'shot', name: 'Shot',
      sprite: { shape: 'emoji', emoji: '🐜', color: '#000000', w: 22, h: 22 },
      events: [
        {
          type: 'step', actions: [code(`
// fly at its spider (or the nearest one, if it's gone)
let t = self.vars.target;
if (!t || !t.alive) t = self.vars.target = game.nearest('Enemy', self);
if (!t) { self.destroy(); return; }
self.moveToward(t.cx - self.w / 2, t.cy - self.h / 2, 7);
self.angle = game.pointDirection(self.cx, self.cy, t.cx, t.cy);
`)],
        },
        {
          type: 'collision', param: 'Enemy', actions: [code(`
other.vars.hp -= self.vars.damage;
other.flash(0.15);
self.destroy();
if (other.vars.hp <= 0) {
  other.destroy();
  game.score += other.emoji === '🦂' ? 15 : 1;
  game.beep(880, 0.05);
}
`)],
        },
      ],
    },
    {
      id: 'enemy', name: 'Enemy',
      sprite: { shape: 'emoji', emoji: '🕷️', color: '#000000', w: 40, h: 40, facing: 180 },
      vars: [{ name: 'hp', value: 3 }, { name: 'maxHp', value: 3 }, { name: 'speed', value: 1 }],
      events: [
        {
          type: 'step', actions: [code(`
// walk to the base
const base = game.all('Base')[0];
if (base) self.moveToward(base.x, base.y + base.h / 2 - self.h / 2, self.vars.speed);
`)],
        },
      ],
    },
    {
      id: 'shop', name: 'Shop',
      sprite: { shape: 'emoji', emoji: '🛒', color: '#000000', w: 64, h: 64 },
      events: [
        {
          type: 'tapSelf', actions: [code(`
// buy an ant into the first empty slot
const S = game.vars.slot, n = S.cols * S.rows;
const used = new Set(game.all('Unit').map((u) => u.vars.slot));
let free = -1;
for (let i = 0; i < n; i++) if (!used.has(i)) { free = i; break; }
if (free < 0) { game.message('The bag is full — merge some ants!', 1.2); return; }
if (game.score < game.vars.price) { game.message('Not enough coins 🪙', 1); return; }
game.score -= game.vars.price;
game.vars.price += 1;
const u = game.spawn('Unit', 0, 0);
u.vars.slot = free;
u.vars.level = 1;
self.flash(0.15);
game.beep(660, 0.06);
`)],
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
