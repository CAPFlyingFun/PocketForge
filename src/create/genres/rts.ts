// create/genres/rts.ts
// ------------------------------------------------------------
// ⚔️ STRATEGY (a small real-time one): gather gold, train workers and soldiers, defend your castle against raiders
// and march your army on the enemy fort. Made for a phone: workers look after themselves (they walk to the nearest
// mine, carry the gold home and go again), so the player's choices are the ones that matter in a strategy game --
// WHAT to buy (👷 worker: more gold; ⚔️ soldier: more army), WHEN to attack, and where the army waits (tap the map).
//
// Everything is a few `code` blocks on the units' own step events, state on each unit's vars (hp, carry, cooldown) and
// on the game's vars (gold, the army's orders), so a made game can be read, changed and extended with ordinary blocks.
// ------------------------------------------------------------
import type { GenreDef } from '../genreKit';
import type { Op } from '../../ops/types';
import { opt, own, rules, set, roomAt } from '../genreKit';

const W = 430;
const H = 600;
/** Where things stand (middles). GAME TUNING. */
const CASTLE: [number, number] = [215, 470];
const FORT: [number, number] = [215, 80];
const MINES: [number, number][] = [[75, 360], [355, 360], [215, 300]];
/** The row of buttons along the bottom: their middles' height, and the room above them the map may be tapped in. */
const BUTTON_Y = 560;
const MAP_BOTTOM = 520;
/** What things cost, how strong they are. GAME TUNING. */
const WORKER_COST = 40;
const SOLDIER_COST = 60;
const CARRY = 10;

/** Who is who, by theme: [your castle, enemy fort, worker, soldier, raider, mine]. */
const THEMES: [string, string, string[]][] = [
  ['knights', 'knights and goblins', ['🏰', '🏯', '👷', '🛡️', '👹', '💰']],
  ['robots', 'robots and aliens', ['🏭', '🛸', '🤖', '🦾', '👾', '🔋']],
  ['ants', 'ants and beetles', ['🏔️', '🪨', '🐜', '🐝', '🪲', '🍯']],
];

/** Small helpers every unit's code starts with: where things are, how to walk, and who is nearest. */
const HELP = [
  'const dt = game.dt, v = self.vars, g = game.vars;',
  'const dist = (a, b) => Math.hypot(a.cx - b.cx, a.cy - b.cy);',
  'const nearest = (list, from) => { let best = null, d = 1e9; for (const o of list) { if (!o.alive || (o.vars.hp !== undefined && o.vars.hp <= 0)) continue; const k = dist(from, o); if (k < d) { d = k; best = o; } } return best; };',
  'const walk = (tx, ty, sp) => { const dx = tx - self.cx, dy = ty - self.cy, d = Math.hypot(dx, dy); if (d > 1) { const s = Math.min(sp * dt, d); self.x += dx / d * s; self.y += dy / d * s; } return d; };',
  'const hurt = (o, dmg) => { o.vars.hp -= dmg; o.burst(\'sparks\', 4); };',
].join('\n');

/** 💰 A worker: to the nearest mine, back with the gold, and again. */
const WORKER = [
  '// 👷 A WORKER: walks to the nearest mine, takes ' + CARRY + ' gold, carries it to the castle, and starts again.',
  HELP,
  'if (v.hp <= 0) { self.destroy(); return; }',
  'const castle = game.all(\'Castle\')[0];',
  'if (!castle) return;',
  'if (v.carry > 0) {',
  '  if (walk(castle.cx, castle.cy + 20, 70) < 34) { g.gold = Number(g.gold) + v.carry; v.carry = 0; }',
  '} else {',
  '  const mine = nearest(game.all(\'Mine\'), self);',
  '  if (mine && walk(mine.cx, mine.cy + 18, 70) < 22) v.carry = ' + CARRY + ';',
  '}',
].join('\n');

/** ⚔️ A soldier: fights what is near; otherwise marches where the orders say (the fort, or the rally spot). */
const SOLDIER = [
  '// ⚔️ A SOLDIER: fights any raider close by; otherwise does as the orders say -- attack: march on the fort; defend:',
  '// wait at the spot you last tapped on the map.',
  HELP,
  'if (v.hp <= 0) { self.destroy(); return; }',
  'v.cool = Math.max(0, v.cool - dt);',
  'const foe = nearest(game.all(\'Raider\'), self);',
  'const fort = game.all(\'Fort\')[0];',
  'let target = null;',
  'if (foe && dist(self, foe) < 120) target = foe;',
  'else if (g.attack && fort && fort.vars.hp > 0) target = fort;',
  'if (target) {',
  '  if (walk(target.cx, target.cy, 62) < 34 && v.cool <= 0) { hurt(target, 9); v.cool = 0.7; }',
  '} else {',
  '  walk(Number(g.rx), Number(g.ry), 62);',
  '}',
].join('\n');

/** 👹 A raider: goes for what is near, else for your castle. */
const RAIDER = [
  '// 👹 A RAIDER: attacks the nearest of yours that is close; otherwise marches on your castle.',
  HELP,
  'if (v.hp <= 0) { game.score += 5; self.destroy(); return; }',
  'v.cool = Math.max(0, v.cool - dt);',
  'const mine = [...game.all(\'Soldier\'), ...game.all(\'Worker\')];',
  'const near = nearest(mine, self);',
  'const castle = game.all(\'Castle\')[0];',
  'let target = (near && dist(self, near) < 110) ? near : castle;',
  'if (target && walk(target.cx, target.cy, 48) < 36 && v.cool <= 0) { hurt(target, 7); v.cool = 0.9; }',
].join('\n');

/** 🏰 / 🏯 A base: loses when its hp is gone. (The castle also shows its hp bar.) */
const BASE = (who: 'Castle' | 'Fort') => [
  `// ${who === 'Castle' ? '🏰 YOUR CASTLE: if it falls, the game is lost.' : '🏯 THE ENEMY FORT: if it falls, you win.'}`,
  'const g = game.vars;',
  who === 'Castle'
    ? 'if (self.vars.hp <= 0 && !g.won) { self.vars.hp = 0; g.lost = 1; }'
    : 'if (self.vars.hp <= 0 && !g.lost) { self.vars.hp = 0; g.won = 1; game.score += 100; }',
].join('\n');

/** 🩸 A little hp bar over a thing. */
const BAR = (max: string) => [
  `const f = Math.max(0, Math.min(1, self.vars.hp / ${max}));`,
  'draw.rect(self.x, self.y - 8, self.w, 5, \'#401010\', true);',
  'draw.rect(self.x, self.y - 8, self.w * f, 5, f > 0.5 ? \'#3ecf5a\' : f > 0.25 ? \'#e6c74a\' : \'#e24b4a\', true);',
].join('\n');

/** 🌊 The enemy's waves: every so often the fort sends raiders, a few more each time. Also: tapping the map sets where the army waits. */
const WAVES = [
  '// 🌊 THE WAVES: a few raiders leave the fort every so often, one more each time. 🗺 TAP THE MAP: the army waits there.',
  'const g = game.vars;',
  'if (g.won || g.lost) return;',
  'g.t += game.dt;',
  'const gap = Number(g.gap);',
  'if (g.t >= g.nextWave) {',
  '  g.wave += 1; g.nextWave = g.t + gap;',
  '  const fort = game.all(\'Fort\')[0];',
  '  if (fort && fort.vars.hp > 0) for (let i = 0; i < Math.min(8, Number(g.raid) + g.wave - 1); i++) {',
  '    const n = game.spawn(\'Raider\', fort.cx - 16 + (i % 4) * 14 - 24, fort.cy + 40 + Math.floor(i / 4) * 16);',
  '    if (n) n.vars.hp = 30 + g.wave * 3;',
  '  }',
  '  g.note = \'\u{1F30A} Wave \' + g.wave + \' is coming!\'; g.noteAt = g.t;',
  '}',
  'if (g.note && g.t - g.noteAt > 2.5) g.note = \'\';',
].join('\n');
const TAP_MAP = [
  '// 🗺 A tap on the map (above the buttons): the army waits there, in defend mode.',
  'const p = game.pointer;',
  'if (p.y < ' + MAP_BOTTOM + ' && p.y > 120) { game.vars.rx = p.x; game.vars.ry = p.y; game.vars.attack = 0; }',
].join('\n');

/** A button: a big rounded panel with its words, tapped for something. */
const button = (name: string, mid: [number, number], fill: string, label: string, tap: string): Op[] => [
  { op: 'node.ensure', name, look: { shape: 'rect', emoji: '', color: '#00000000', w: 124, h: 56 } },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'code', args: { code: tap } },
  { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'at', x: 'self.x', y: 'self.y', w: 'self.w', h: 'self.h', fill, alpha: 100, round: 18, border: 3, borderColor: '#ffffff' } },
  { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: label, where: 'at', x: 'self.cx', y: 'self.cy', size: 15, color: '#ffffff', font: 'rounded', align: 'center', valign: 'middle', wrap: 112 } },
  { op: 'copy.ensure', node: { name }, count: 1, at: [roomAt(W, H, mid[0], mid[1])] },
];

const trainTap = (what: 'Worker' | 'Soldier', cost: number, hp: number, extra = '') => [
  'const g = game.vars;',
  'if (g.won || g.lost) return;',
  `if (Number(g.gold) < ${cost}) { g.note = 'Not enough gold \u{1FA99}'; g.noteAt = g.t; return; }`,
  'const castle = game.all(\'Castle\')[0];',
  'if (!castle) return;',
  `if (game.all('${what}').length >= ${what === 'Worker' ? 'Number(g.maxWorkers)' : '24'}) { g.note = 'That is as many as there is room for'; g.noteAt = g.t; return; }`,
  `g.gold = Number(g.gold) - ${cost};`,
  `const n = game.spawn('${what}', castle.cx - 15 + irandom(-30, 30), castle.cy + 44);`,
  `if (n) { n.vars.hp = ${hp}; ${extra} }`,
].join('\n');

/** ⚔️ A strategy game: gold, workers, soldiers, raiders; destroy the enemy fort before it destroys your castle. */
export const rtsGenre: GenreDef = {
  id: 'rts',
  icon: '⚔️',
  name: 'Strategy (RTS)',
  what: 'Mine gold with workers, train soldiers, hold off the raiders and march on the enemy fort. Tap the map to place your army.',
  words: 'rts strategy real time command units army base build train age empires starcraft workers soldiers gold castle fort raiders',
  gameName: 'My Strategy Game',
  goal: 'Won by destroying the enemy fort; lost when your castle is destroyed.',
  questions: [
    { id: 'theme', ask: 'Who is fighting?', kind: 'choice', default: 'knights', options: THEMES.map(([value, label, who]) => opt(value, label, who[2])) },
    { id: 'level', ask: 'How tough is the enemy?', kind: 'choice', default: 'normal', options: [opt('easy', 'easy: small, slow waves', '🙂'), opt('normal', 'normal', '😐'), opt('hard', 'hard: big, fast waves', '😈')] },
    { id: 'gold', ask: 'How much gold to start with?', kind: 'number', default: 100, min: 0, max: 1000 },
    { id: 'mines', ask: 'How many gold mines?', kind: 'number', default: 2, min: 1, max: 3 },
    { id: 'workers', ask: 'How many workers to start?', kind: 'number', default: 2, min: 1, max: 6 },
  ],
  assemble: [
    own(`A map ${W} × ${H}: gold, the orders (defend or attack), and the waves`, [
      set('width', W), set('height', H), set('background', '#34542f'), set('showScore', false),
      { op: 'var.set', name: 'gold', value: '{gold}' },
      { op: 'var.set', name: 'attack', value: 0 },
      { op: 'var.set', name: 'orders', value: '⚔️ Attack!' },
      { op: 'var.set', name: 'rx', value: CASTLE[0] },
      { op: 'var.set', name: 'ry', value: 390 },
      { op: 'var.set', name: 'wave', value: 0 },
      { op: 'var.set', name: 't', value: 0 },
      { op: 'var.set', name: 'nextWave', value: 25 },
      { op: 'var.set', name: 'gap', value: 28 },
      { op: 'var.set', name: 'raid', value: 2 },
      { op: 'var.set', name: 'maxWorkers', value: 10 },
      { op: 'var.set', name: 'note', value: '' },
      { op: 'var.set', name: 'noteAt', value: 0 },
      { op: 'var.set', name: 'won', value: 0 },
      { op: 'var.set', name: 'lost', value: 0 },
    ]),
    own('An easy enemy: smaller waves, a long wait between', [
      { op: 'var.set', name: 'gap', value: 40 }, { op: 'var.set', name: 'raid', value: 1 }, { op: 'var.set', name: 'nextWave', value: 40 },
    ], { step: 'level', is: 'easy' }),
    own('A hard enemy: bigger waves, close together', [
      { op: 'var.set', name: 'gap', value: 20 }, { op: 'var.set', name: 'raid', value: 3 }, { op: 'var.set', name: 'nextWave', value: 18 },
    ], { step: 'level', is: 'hard' }),
    ...THEMES.map(([value, label, who]) => own(`Looks: ${label}`, [
      { op: 'node.ensure', name: 'Castle', look: { emoji: who[0], w: 84, h: 84 } },
      { op: 'node.ensure', name: 'Fort', look: { emoji: who[1], w: 84, h: 84 } },
      { op: 'node.ensure', name: 'Worker', look: { emoji: who[2], w: 30, h: 30 } },
      { op: 'node.ensure', name: 'Soldier', look: { emoji: who[3], w: 32, h: 32 } },
      { op: 'node.ensure', name: 'Raider', look: { emoji: who[4], w: 32, h: 32 } },
      { op: 'node.ensure', name: 'Mine', look: { emoji: who[5], w: 56, h: 56 } },
    ], { step: 'theme', is: value })),
    own('Your castle (it can be destroyed) and the enemy fort (destroy it to win)', [
      { op: 'var.set', node: { name: 'Castle' }, name: 'hp', value: 400 },
      { op: 'block.add', node: { name: 'Castle' }, event: { type: 'step' }, block: 'code', args: { code: BASE('Castle') } },
      { op: 'block.add', node: { name: 'Castle' }, event: { type: 'drawGui' }, block: 'code', args: { code: BAR('400') } },
      { op: 'copy.ensure', node: { name: 'Castle' }, count: 1, at: [roomAt(W, H, CASTLE[0], CASTLE[1])] },
      { op: 'var.set', node: { name: 'Fort' }, name: 'hp', value: 450 },
      { op: 'block.add', node: { name: 'Fort' }, event: { type: 'step' }, block: 'code', args: { code: BASE('Fort') } },
      { op: 'block.add', node: { name: 'Fort' }, event: { type: 'drawGui' }, block: 'code', args: { code: BAR('450') } },
      { op: 'copy.ensure', node: { name: 'Fort' }, count: 1, at: [roomAt(W, H, FORT[0], FORT[1])] },
    ]),
    own('Gold mines, and workers who mine on their own', [
      { op: 'copy.ensure', node: { name: 'Mine' }, count: 1, at: [roomAt(W, H, MINES[0][0], MINES[0][1])] },
      { op: 'var.set', node: { name: 'Worker' }, name: 'hp', value: 30 },
      { op: 'var.set', node: { name: 'Worker' }, name: 'carry', value: 0 },
      { op: 'block.add', node: { name: 'Worker' }, event: { type: 'step' }, block: 'code', args: { code: WORKER } },
      { op: 'block.add', node: { name: 'Worker' }, event: { type: 'drawGui' }, block: 'code', args: { code: BAR('30') } },
    ]),
    own('A second gold mine', [{ op: 'copy.ensure', node: { name: 'Mine' }, count: 2, at: MINES.slice(0, 2).map(([x, y]) => roomAt(W, H, x, y)) }], { step: 'mines', in: [2, 3] }),
    own('A third gold mine', [{ op: 'copy.ensure', node: { name: 'Mine' }, count: 3, at: MINES.map(([x, y]) => roomAt(W, H, x, y)) }], { step: 'mines', is: 3 }),
    own('Soldiers who fight what is near and follow your orders', [
      { op: 'var.set', node: { name: 'Soldier' }, name: 'hp', value: 55 },
      { op: 'var.set', node: { name: 'Soldier' }, name: 'cool', value: 0 },
      { op: 'block.add', node: { name: 'Soldier' }, event: { type: 'step' }, block: 'code', args: { code: SOLDIER } },
      { op: 'block.add', node: { name: 'Soldier' }, event: { type: 'drawGui' }, block: 'code', args: { code: BAR('55') } },
    ]),
    own('Raiders sent by the fort', [
      { op: 'var.set', node: { name: 'Raider' }, name: 'hp', value: 30 },
      { op: 'var.set', node: { name: 'Raider' }, name: 'cool', value: 0 },
      { op: 'block.add', node: { name: 'Raider' }, event: { type: 'step' }, block: 'code', args: { code: RAIDER } },
      { op: 'block.add', node: { name: 'Raider' }, event: { type: 'drawGui' }, block: 'code', args: { code: BAR('45') } },
    ]),
    own('The enemy waves, a tap on the map to place your army, and the top line', [
      { op: 'node.ensure', name: 'Command', look: { emoji: ' ', w: 4, h: 4 } },
      { op: 'block.add', node: { name: 'Command' }, event: { type: 'step' }, block: 'code', args: { code: WAVES } },
      { op: 'block.add', node: { name: 'Command' }, event: { type: 'tapScreen' }, block: 'code', args: { code: TAP_MAP } },
      { op: 'block.add', node: { name: 'Command' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '🪙 {game.vars.gold}      🌊 Wave {game.vars.wave}', where: 'pin', pin: 'tc', x: 0, y: 8, size: 20, color: '#ffffff', font: 'rounded' } },
      { op: 'block.add', node: { name: 'Command' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.note}', where: 'pin', pin: 'tc', x: 0, y: 36, size: 15, color: '#ffe38a', font: 'rounded' } },
      { op: 'copy.ensure', node: { name: 'Command' }, count: 1, at: [roomAt(W, H, 5, 5)] },
    ]),
    own('Three buttons: train a worker, train a soldier, attack or defend', [
      ...button('BtnWorker', [72, BUTTON_Y], '#2f6a8a', `Worker · ${WORKER_COST} 🪙`, trainTap('Worker', WORKER_COST, 30, 'n.vars.carry = 0;')),
      ...button('BtnSoldier', [215, BUTTON_Y], '#8a4a2f', `Soldier · ${SOLDIER_COST} 🪙`, trainTap('Soldier', SOLDIER_COST, 55, 'n.vars.cool = 0;')),
      ...button('BtnOrders', [358, BUTTON_Y], '#6a2f8a', '{game.vars.orders}', [
        'const g = game.vars;',
        'if (g.won || g.lost) return;',
        'g.attack = g.attack ? 0 : 1;',
        'g.orders = g.attack ? "\u{1F6E1} Defend" : "\u2694\uFE0F Attack!";',
        'if (!g.attack) { g.rx = ' + CASTLE[0] + '; g.ry = 390; }',
      ].join('\n')),
    ]),
    own('The starting workers', [
      { op: 'block.add', node: { name: 'Command' }, event: { type: 'create' }, block: 'code', args: { code: [
        '// 👷 the workers you start with, by the castle',
        'const c = game.all(\'Castle\')[0];',
        'for (let i = 0; i < Number(game.vars.startWorkers); i++) { const n = game.spawn(\'Worker\', c.cx - 40 + i * 24, c.cy + 46); if (n) { n.vars.hp = 30; n.vars.carry = 0; } }',
      ].join('\n') } },
      { op: 'var.set', name: 'startWorkers', value: '{workers}' },
    ]),
    own('Won by destroying the fort; lost when your castle falls', [
      rules({
        showGoal: false,
        win: [{ kind: 'var', name: 'won', value: 1 }],
        lose: [{ kind: 'var', name: 'lost', value: 1 }],
        winText: '⚔️ Victory! The fort has fallen',
        loseText: '🏰 Your castle has fallen',
      }),
    ]),
  ],
};
