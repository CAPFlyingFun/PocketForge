// create/genres/rpgbattle.ts
// ------------------------------------------------------------
// 🧙 RPG BATTLER, AS DATA: a short quest of turn-based fights. A party of two heroes (a fighter, and a mage or a healer)
// stands at the bottom, the enemy at the top. Each living hero takes a turn: ⚔️ Attack, ✨ Skill (costs MP), 🧪 Potion
// (the party's few, shared) or 🛡 Defend (halves the next blow, wins back a little MP). After both, the enemy acts: it hits
// a random hero (with a chance to ☠ poison, which hurts a little each turn for three turns); a boss now and then hits
// everyone. A victory gives XP; enough XP levels the party up (stronger, fully healed). The last battle is a boss.
// Won by beating the boss; lost when both heroes are at 0 ❤️.
// All state is the game's own variables (game.vars); the rules live in three code blocks (setup + the commands, the
// screen's text, and the buttons call game.rpgAct). A portrait room, 430 x 600. GAME TUNING throughout.
// ------------------------------------------------------------
import type { GenreDef } from '../genreKit';
import { own, opt, looks, set, rules, roomAt } from '../genreKit';
import type { Op } from '../../ops/types';
import { filledNumber } from '../../workflows/engine';

const W = 430;
const H = 600;

/** The enemy sets: id, how it's offered, its emoji, then five fighters weak to strong and a boss: "emoji|name". */
const THEMES: [string, string, string, string[]][] = [
  ['goblins', 'goblins and beasts', '👺', ['🐀|Giant Rat', '👺|Goblin', '🐺|Dire Wolf', '👹|Ogre', '🐗|War Boar', '🧌|Goblin King']],
  ['undead', 'the undead', '💀', ['💀|Skeleton', '🧟|Zombie', '👻|Ghost', '🧛|Vampire', '🦇|Bat Swarm', '☠️|Lich King']],
  ['dragons', 'dragons and lizards', '🐉', ['🦎|Lizard', '🐍|Serpent', '🦂|Scorpion', '🐊|Drake', '🦖|Raptor', '🐉|Dragon Lord']],
];

/** 🧙 The start, and the game's own commands: game.rpgAct('attack' | 'skill' | 'potion' | 'defend'). */
const SETUP = [
  '// 🧙 RPG SETUP: the party, the first enemy, and rpgAct(command): what a button does for the hero whose turn it is',
  'const v = game.vars;',
  "const M = '{difficulty}' === 'easy' ? 0.7 : '{difficulty}' === 'hard' ? 1.35 : 1;",
  "const healer = '{party}' === 'healer';",
  'v.N = Number(\'{battles}\'); v.M = M; v.bi = 0; v.lvl = 1; v.xp = 0; v.potions = Number(\'{potions}\'); v.cur = 0; v.turn = 0; v.won = 0; v.lost = 0;',
  "v.h = [{ n: 'Fighter', cls: 'fighter', hp: 70, mx: 70, mp: 10, mpm: 10, atk: 13, sk: 'Power Strike', cost: 4, psn: 0, guard: false },",
  "  healer ? { n: 'Healer', cls: 'healer', hp: 50, mx: 50, mp: 24, mpm: 24, atk: 8, sk: 'Heal', cost: 5, psn: 0, guard: false }",
  "         : { n: 'Mage', cls: 'mage', hp: 44, mx: 44, mp: 24, mpm: 24, atk: 8, sk: 'Fireball', cost: 6, psn: 0, guard: false }];",
  'const roll = (a) => Math.max(1, a + irandom(-1, 2));',
  'const alive = () => v.h.filter((p) => p.hp > 0);',
  'const weakest = () => { let b = null; for (const p of v.h) if (p.hp > 0 && (!b || p.hp / p.mx < b.hp / b.mx)) b = p; return b; };',
  'const needs = (p) => !!p && (p.hp < p.mx || p.psn > 0);',
  '// the enemy of this battle: tougher each time, the last one a boss',
  'game.rpgFoe = function () {',
  '  const i = v.bi, boss = i === v.N - 1;',
  "  const row = String(v.foes[boss ? 5 : Math.min(i, 4)]).split('|');",
  '  const hp = boss ? 60 + 32 * i : 34 + 24 * i;',
  '  v.foe = { e: row[0], n: row[1], hp: hp, mx: hp, d: Math.round((5 + 2.5 * i) * M * (boss ? 1.4 : 1)), xp: 30 + 20 * i + (boss ? 40 : 0), boss: boss, pc: boss ? 40 : 30 };',
  '};',
  '// the enemy acts: one hero hit (maybe poisoned), or a boss hitting all; then poison hurts; then a new round',
  'const enemyTurn = () => {',
  '  const f = v.foe; v.turn += 1;',
  '  const hit = (p, amt) => { if (p.guard) amt = Math.max(1, Math.floor(amt / 2)); p.hp = Math.max(0, p.hp - amt); return amt; };',
  '  let text = \'\';',
  '  if (f.boss && v.turn % 3 === 0) {',
  '    const amt = Math.round(f.d * 0.7);',
  '    for (const p of alive()) hit(p, amt);',
  "    text = f.n + ' roars: ' + amt + ' to everyone!';",
  '    game.burst(\'sparks\', 110, 290); game.burst(\'sparks\', 320, 290);',
  '  } else {',
  '    const ps = alive(); const p = ps[irandom(0, ps.length - 1)];',
  '    const dealt = hit(p, roll(f.d));',
  "    text = f.n + ' hits ' + p.n + ' for ' + dealt;",
  "    if (p.hp > 0 && p.psn <= 0 && irandom(1, 100) <= f.pc) { p.psn = 3; text += ' ☠ poisoned!'; }",
  '    game.burst(\'sparks\', v.h.indexOf(p) === 0 ? 110 : 320, 290);',
  '  }',
  '  const pd = Math.max(2, Math.round(f.d * 0.3));',
  '  for (const p of v.h) if (p.hp > 0 && p.psn > 0) { p.hp = Math.max(0, p.hp - pd); p.psn -= 1; text += \' ☠-\' + pd; }',
  '  for (const p of v.h) { p.guard = false; if (p.hp <= 0) p.psn = 0; }',
  "  v.log2 = text;",
  "  if (!alive().length) { v.lost = 1; v.log2 = text + ' — your party has fallen!'; return; }",
  '  v.cur = v.h.findIndex((p) => p.hp > 0);',
  '};',
  '// a battle won: XP, maybe a level (stronger, fully healed), a rest, the next enemy; the boss ends the quest',
  'const victory = () => {',
  '  const f = v.foe; v.xp += f.xp;',
  "  let msg = '🏆 ' + f.n + ' beaten! +' + f.xp + ' XP';",
  "  if (v.bi >= v.N - 1) { v.log1 = msg; v.log2 = 'The quest is complete!'; v.won = 1; return; }",
  '  let up = false;',
  '  while (v.xp >= 50 * v.lvl) { v.xp -= 50 * v.lvl; v.lvl += 1; up = true; for (const p of v.h) { p.mx += 12; p.mpm += 4; p.atk += 3; } }',
  '  for (const p of v.h) {',
  '    if (up) { p.hp = p.mx; p.mp = p.mpm; }',
  '    else { p.hp = Math.min(p.mx, p.hp + Math.ceil(p.mx * 0.25)); p.mp = Math.min(p.mpm, p.mp + Math.ceil(p.mpm * 0.3)); }',
  '    p.psn = 0; p.guard = false;',
  '  }',
  "  if (up) { game.message('⬆️ LEVEL UP! Lv ' + v.lvl + ' - the party is fully healed!', 2.5); msg += ' ⬆️ Lv ' + v.lvl + '!'; }",
  '  v.bi += 1; game.rpgFoe(); v.cur = 0;',
  "  v.log1 = msg; v.log2 = 'Next: ' + v.foe.n + ' appears!';",
  '};',
  'const advance = () => {',
  '  if (v.foe.hp <= 0) { v.foe.hp = 0; victory(); return; }',
  '  for (let i = v.cur + 1; i < v.h.length; i++) if (v.h[i].hp > 0) { v.cur = i; return; }',
  '  enemyTurn();',
  '};',
  'game.rpgAct = function (cmd) {',
  '  if (game.isOver || v.won || v.lost) return;',
  '  const me = v.h[v.cur], f = v.foe;',
  '  if (!me || me.hp <= 0) return;',
  "  v.log2 = '';",
  "  if (cmd === 'attack') {",
  "    const d = roll(me.atk); f.hp = Math.max(0, f.hp - d); v.log1 = me.n + ' attacks for ' + d; game.burst('sparks', 215, 125);",
  "  } else if (cmd === 'skill') {",
  "    if (me.mp < me.cost) { v.log1 = 'Not enough MP for ' + me.sk + '!'; return; }",
  "    if (me.cls === 'healer') {",
  "      const t = weakest();",
  "      if (!needs(t)) { v.log1 = 'Nobody needs healing.'; return; }",
  '      me.mp -= me.cost; const amt = 20 + me.atk * 2; const before = t.hp;',
  '      t.hp = Math.min(t.mx, t.hp + amt); t.psn = 0;',
  "      v.log1 = me.n + ' heals ' + t.n + ' +' + (t.hp - before);",
  '    } else {',
  "      me.mp -= me.cost;",
  "      const d = me.cls === 'mage' ? Math.round(me.atk * 3) + 6 + irandom(0, 3) : Math.round(me.atk * 2.2) + irandom(0, 3);",
  "      f.hp = Math.max(0, f.hp - d); v.log1 = me.n + ' uses ' + me.sk + ': ' + d + '!'; game.burst('sparks', 215, 125);",
  '    }',
  "  } else if (cmd === 'potion') {",
  "    if (v.potions <= 0) { v.log1 = 'No potions left!'; return; }",
  '    const t = weakest();',
  "    if (!needs(t)) { v.log1 = 'Nobody needs a potion.'; return; }",
  '    v.potions -= 1; const before = t.hp; t.hp = Math.min(t.mx, t.hp + 40); t.psn = 0;',
  "    v.log1 = '🧪 ' + t.n + ' drinks a potion +' + (t.hp - before);",
  "  } else if (cmd === 'defend') {",
  '    me.guard = true; me.mp = Math.min(me.mpm, me.mp + 3);',
  "    v.log1 = me.n + ' defends (+3 MP)';",
  '  } else return;',
  '  advance();',
  '};',
  'game.rpgFoe();',
  "v.log1 = 'A ' + v.foe.n + ' appears!'; v.log2 = 'Choose a command for the Fighter';",
].join('\n');

/** 🧙 Each step the screen's words and bar widths are worked out from the party and the enemy. */
const SHOW = [
  '// 🧙 The screen: the text and bar widths for the party, the enemy and the four buttons',
  'const v = game.vars;',
  'if (!v.h || !v.foe) return;',
  "v.hud = '⚔️ Battle ' + (v.bi + 1) + ' / ' + v.N + '   ⭐ Lv ' + v.lvl + '   XP ' + v.xp + '/' + (50 * v.lvl) + '   🧪 ' + v.potions;",
  'for (let i = 0; i < 2; i++) {',
  '  const p = v.h[i], k = i + 1;',
  "  v['n' + k] = (v.cur === i && !game.isOver ? '▼ ' : '') + p.n;",
  "  v['hw' + k] = Math.max(0, 150 * p.hp / p.mx); v['mw' + k] = Math.max(0, 150 * p.mp / p.mpm);",
  "  v['ht' + k] = '❤️ ' + p.hp + ' / ' + p.mx; v['mt' + k] = '🔷 ' + p.mp + ' / ' + p.mpm;",
  "  v['st' + k] = p.hp <= 0 ? 'knocked out' : (p.psn > 0 ? '☠ poisoned ' + p.psn : '') + (p.guard ? ' 🛡' : '');",
  '}',
  "v.en = v.foe.n + (v.foe.boss ? '  👑 BOSS' : '');",
  'v.ew = Math.max(0, 220 * v.foe.hp / v.foe.mx);',
  "v.et = '❤️ ' + v.foe.hp + ' / ' + v.foe.mx;",
  'const me = v.h[v.cur];',
  "v.b1 = '⚔️ Attack';",
  "v.b2 = '✨ ' + me.sk + ' · ' + me.cost;",
  "v.b3 = '🧪 Potion ×' + v.potions;",
  "v.b4 = '🛡 Defend';",
].join('\n');

/** The enemy node shows what it is, dimmed when beaten. */
const ENEMY_STEP = [
  '// 🧙 The enemy looks like the foe of this battle',
  'if (game.vars.foe) { self.emoji = game.vars.foe.e; self.alpha = game.vars.foe.hp > 0 ? 1 : 0.3; }',
].join('\n');
/** A hero's node: dimmed when knocked out. */
const heroStep = (i: number) => `const p = game.vars.h ? game.vars.h[${i}] : null; if (p) self.alpha = p.hp > 0 ? 1 : 0.3;`;

const text = (node: string, t: string, x: string, y: string, size: number, color = '#ffffff', wrap?: number): Op => ({
  op: 'block.add', node: { name: node }, event: { type: 'drawGui' }, block: 'drawTextBox',
  args: { text: t, where: 'at', x, y, size, color, font: 'rounded', align: 'center', valign: 'middle', ...(wrap ? { wrap } : {}) },
});
const bar = (node: string, x: string, y: string, w: string, h: number, fill: string, alpha = 100): Op => ({
  op: 'block.add', node: { name: node }, event: { type: 'drawGui' }, block: 'drawPanel',
  args: { where: 'at', x, y, w, h, fill, alpha, round: 6, border: 0 },
});

/** One hero: the picture, a highlight when it is their turn, a name, ❤️ and 🔷 bars, and a status line. */
const heroNode = (i: number, cx: number): Op[] => {
  const name = `Hero${i + 1}`, k = i + 1;
  return [
    { op: 'block.add', node: { name }, event: { type: 'step' }, block: 'code', args: { code: heroStep(i) } },
    { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'at', x: 'self.x - 18', y: 'self.y - 34', w: 'self.w + 36', h: 'self.h + 44', fill: '#ffe38a', alpha: `game.vars.cur === ${i} && !game.isOver ? 22 : 0`, round: 16, border: `game.vars.cur === ${i} && !game.isOver ? 3 : 0`, borderColor: '#ffe38a' } },
    text(name, `{game.vars.n${k}}`, 'self.cx', 'self.y - 18', 17, '#ffe38a'),
    bar(name, 'self.cx - 75', 'self.y + 96', '150', 18, '#000000', 55),
    bar(name, 'self.cx - 75', 'self.y + 96', `game.vars.hw${k}`, 18, '#d9534f'),
    text(name, `{game.vars.ht${k}}`, 'self.cx', 'self.y + 105', 12),
    bar(name, 'self.cx - 75', 'self.y + 118', '150', 14, '#000000', 55),
    bar(name, 'self.cx - 75', 'self.y + 118', `game.vars.mw${k}`, 14, '#4a90e2'),
    text(name, `{game.vars.mt${k}}`, 'self.cx', 'self.y + 125', 11),
    text(name, `{game.vars.st${k}}`, 'self.cx', 'self.y + 144', 13, '#c9a0ff'),
    { op: 'copy.ensure', node: { name }, count: 1, at: [roomAt(W, H, cx, 285)] },
  ];
};

/** A command button: a big rounded panel with its label. */
const button = (name: string, label: string, cx: number, cy: number, fill: string, cmd: string): Op[] => [
  { op: 'node.ensure', name, look: { shape: 'rect', emoji: '', color: '#00000000', w: 190, h: 54 } },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'code', args: { code: `game.rpgAct('${cmd}');` } },
  { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'at', x: 'self.x', y: 'self.y', w: 'self.w', h: 'self.h', fill, alpha: 100, round: 18, border: 3, borderColor: '#ffffff' } },
  text(name, label, 'self.cx', 'self.cy', 20, '#ffffff', 170),
  { op: 'copy.ensure', node: { name }, count: 1, at: [roomAt(W, H, cx, cy)] },
];

/** 🧙 A RPG battler: a party of two, commands, MP, potions, poison, levelling, a boss. */
export const rpgbattleGenre: GenreDef = {
  id: 'rpgbattle',
  icon: '🧙',
  name: 'RPG battler',
  what: 'A party of two heroes, turn-based fights with skills, MP, potions and poison, levelling up through a short quest to a boss.',
  words: 'rpg battler turn based party skills magic mana mp level up xp quest boss potion final fantasy pokemon dragon quest jrpg heroes fight',
  gameName: 'My RPG Quest',
  goal: 'Won by beating the boss at the end of the quest; lost when both heroes are at 0 ❤️.',
  questions: [
    { id: 'hero', ask: 'Who is your fighter?', kind: 'choice', default: '🦸', options: looks(['🦸', 'a hero'], ['🤺', 'a fencer'], ['🥷', 'a ninja'], ['🦊', 'a fox knight']) },
    { id: 'party', ask: 'Who goes with the fighter?', kind: 'choice', default: 'mage', options: [opt('mage', 'a mage (fireballs)', '🧙'), opt('healer', 'a healer (heals)', '🧝')] },
    { id: 'battles', ask: 'How many battles in the quest? (the last is a boss)', kind: 'number', default: 3, min: 1, max: 6 },
    { id: 'difficulty', ask: 'How hard do the enemies hit?', kind: 'choice', default: 'normal', options: [opt('easy', 'easy', '🙂'), opt('normal', 'normal', '😐'), opt('hard', 'hard', '😈')] },
    { id: 'potions', ask: 'How many 🧪 potions to start with?', kind: 'number', default: 3, min: 0, max: 9 },
    { id: 'theme', ask: 'Who do you fight?', kind: 'choice', default: 'goblins', options: THEMES.map(([value, label, icon]) => opt(value, label, icon)) },
  ],
  assemble: [
    own(`A phone-shaped room (${W} × ${H}) and the quest kept as the game’s own numbers: the party, the enemy, XP, potions`, [
      set('width', W), set('height', H), set('background', '#241b3a'), set('showScore', false),
      ...['won', 'lost', 'bi', 'lvl', 'xp', 'cur', 'turn', 'potions', 'N', 'M', 'ew'].map((name): Op => ({ op: 'var.set', name, value: 0 })),
      ...['hud', 'log1', 'log2', 'en', 'et', 'b1', 'b2', 'b3', 'b4', 'n1', 'n2', 'ht1', 'ht2', 'mt1', 'mt2', 'st1', 'st2'].map((name): Op => ({ op: 'var.set', name, value: '' })),
      ...['hw1', 'hw2', 'mw1', 'mw2'].map((name): Op => ({ op: 'var.set', name, value: 0 })),
    ]),
    ...THEMES.map(([value, label, , list]) => own(`Enemies: ${label} (five fighters, then a boss)`, [
      { op: 'var.set', name: 'foes', value: list },
    ], { step: 'theme', is: value })),
    own('Your fighter {hero}, and a mage next to them', [
      { op: 'node.ensure', name: 'Hero1', look: { emoji: '{hero}', w: 90, h: 90 } },
      { op: 'node.ensure', name: 'Hero2', look: { emoji: '🧙', w: 90, h: 90 } },
    ], { step: 'party', is: 'mage' }),
    own('Your fighter {hero}, and a healer next to them', [
      { op: 'node.ensure', name: 'Hero1', look: { emoji: '{hero}', w: 90, h: 90 } },
      { op: 'node.ensure', name: 'Hero2', look: { emoji: '🧝', w: 90, h: 90 } },
    ], { step: 'party', is: 'healer' }),
    own('The battle: it sets up the party and the enemy, works the commands, and says what is happening', [
      { op: 'node.ensure', name: 'Battle', look: { emoji: ' ', w: 4, h: 4 } },
      { op: 'block.add', node: { name: 'Battle' }, event: { type: 'create' }, block: 'code', args: { code: SETUP } },
      { op: 'block.add', node: { name: 'Battle' }, event: { type: 'step' }, block: 'code', args: { code: SHOW } },
      { op: 'block.add', node: { name: 'Battle' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.hud}', where: 'pin', pin: 'tc', x: 0, y: 10, size: 16, color: '#ffffff', font: 'rounded' } },
      text('Battle', '{game.vars.log1}', 'game.width / 2', '404', 15, '#ffe38a', 400),
      text('Battle', '{game.vars.log2}', 'game.width / 2', '432', 15, '#ff9a9a', 400),
      { op: 'copy.ensure', node: { name: 'Battle' }, count: 1, at: [roomAt(W, H, 215, 590)] },
    ]),
    own('The enemy at the top, with its name and ❤️ bar', [
      { op: 'node.ensure', name: 'Enemy', look: { emoji: '👺', w: 130, h: 130 } },
      { op: 'block.add', node: { name: 'Enemy' }, event: { type: 'step' }, block: 'code', args: { code: ENEMY_STEP } },
      text('Enemy', '{game.vars.en}', 'self.cx', 'self.y - 16', 18, '#ffe38a'),
      bar('Enemy', 'self.cx - 110', 'self.y + 138', '220', 18, '#000000', 55),
      bar('Enemy', 'self.cx - 110', 'self.y + 138', 'game.vars.ew', 18, '#d9534f'),
      text('Enemy', '{game.vars.et}', 'self.cx', 'self.y + 147', 13),
      { op: 'copy.ensure', node: { name: 'Enemy' }, count: 1, at: [roomAt(W, H, 215, 120)] },
    ]),
    own('Your two heroes with their names, ❤️ and MP bars; the one whose turn it is is lit up', [...heroNode(0, 110), ...heroNode(1, 320)]),
    own('Four commands: Attack, Skill (costs MP), Potion (shared, limited), Defend', [
      ...button('BtnAttack', '{game.vars.b1}', 110, 490, '#8a3d3d', 'attack'),
      ...button('BtnSkill', '{game.vars.b2}', 320, 490, '#3d5a9e', 'skill'),
      ...button('BtnPotion', '{game.vars.b3}', 110, 553, '#2f8a68', 'potion'),
      ...button('BtnDefend', '{game.vars.b4}', 320, 553, '#7a6a2f', 'defend'),
    ]),
    own('Won when the boss is beaten; lost when both heroes are at 0 ❤️', [
      rules({
        showGoal: false,
        win: [{ kind: 'var', name: 'won', value: 1 }],
        lose: [{ kind: 'var', name: 'lost', value: 1 }],
        winText: '🧙 The quest is complete!',
        loseText: '💔 Your party has fallen',
      }),
    ]),
  ],
};
