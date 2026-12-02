// behaviours/laneFighter.ts
// ------------------------------------------------------------
// 🚶 LANE FIGHTER: walks along a lane toward the other side, stops at the
// first foe in range, and hits it every so often; when its HP is gone it's
// out -- a foe dropping coins that fly to their counter. The player's units go
// right, foes go left: the same preset, the other side.
//
// The events it makes (Custom code, each one explained):
//   ✨ When created          its side, HP, attack (what it was made with wins), what it keeps
//   🔁 Every frame          walk; a foe in range: stop and hit; its HP gone: out (coins, goals)
//   🖌 Draw (in the room)   a small HP bar over it
//
// Who its foes are: the nodes named, or (blank) every lane fighter of the other side. With nobody in range it hits
// what it marches on (the base) when it reaches it. A copy's variables: side ('left' goes right), hp, maxHp, attack,
// item (what sent it -- a foe it kills counts a use of it: 🃏 the collection). ×2 speed and ⏸ a phase that isn't the
// battle are the 🌊 Wave director's. It tells the copy 📨 "hit" each time it's hit, and 📨 "out" as it goes.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, flat, indent, lines, lit, messageEvent, num, q, text } from './make';
import { FAST, FIGHTING } from './bagShared';

const sideOf = (s: Settings) => (s.side === 'right' ? 'right' : 'left');

function createCode(s: Settings): string {
  return lines(
    `// 🚶 Lane fighter: its side (${sideOf(s) === 'left' ? 'the player’s: it walks right' : 'a foe: it walks left'}), HP and attack -- what it was made with wins`,
    `self.vars.side ??= ${q(sideOf(s))};`,
    `self.vars.hp ??= ${lit(num(s.hp, 30, 1))};`,
    'self.vars.maxHp ??= self.vars.hp;',
    `self.vars.attack ??= ${lit(num(s.attack, 5, 0))};`,
    'self.vars._lane = { cd: 0, slow: 0, stun: 0, by: null, out: false };',
    bool(s.flip) && "self.flipX = self.vars.side === 'right';",
  );
}

function stepCode(s: Settings): string {
  const foes = text(s.foes), target = text(s.target), currency = text(s.currency) || 'coins', counter = text(s.counter);
  const coins = num(s.coins, 0, 0);
  return lines(
    '// 🚶 Lane fighter: every frame',
    'if (self.vars._lane) {',
    indent(lines(
      'const L = self.vars._lane;',
      FIGHTING,
      FAST,
      '// its HP gone: out',
      'if (self.vars.hp <= 0 && !L.out) {',
      '  L.out = true;',
      "  if (self.vars.side === 'right') {",
      '    // a foe: its coins, a goal counted, a use of what killed it',
      coins > 0 && `    game.earn(${q(currency)}, ${lit(coins)});`,
      coins > 0 && counter && `    game.fly('🪙', self.cx, self.cy, ${q(counter)}, ${Math.max(1, Math.min(8, Math.round(coins)))});`,
      "    game.goalAdd('defeat', 1);",
      '    if (L.by) game.addUse(L.by, 1);',
      '  }',
      "  self.burst('sparks');",
      "  game.send('out', self);",
      '  self.destroy();',
      '}',
      'if (!L.out && fighting) {',
      '  const dir = self.vars.side === \'right\' ? -1 : 1;',
      '  const k = fast * (L.slow > game.time ? 0.4 : 1);',
      '  // the nearest foe ahead, within reach',
      `  const foes = ${foes ? `game.all(${q(foes)})` : "game.laneFighters.filter((o) => !o.vars._lane.out && o.vars.side !== self.vars.side)"};`,
      '  let foe = null, best = Infinity;',
      '  for (const o of foes) {',
      '    if (o === self || !o.alive || o.vars.side === self.vars.side) continue;',
      '    const gap = (o.cx - self.cx) * dir;',
      `    if (gap > -10 && gap < best && Math.abs(o.cy - self.cy) < ${lit(num(s.lane, 80, 1))}) { best = gap; foe = o; }`,
      '  }',
      '  // its reach is from what you see of it to what you see of the foe: their collision masks\' edges (a precise',
      '  // mask: the art itself, not the empty room round it in its box)',
      '  const me = self.edges;',
      '  const apart = (o) => { const e = o.edges; return Math.max(e.left - me.right, me.left - e.right); };',
      target && lines(
        `  // nobody ahead: what it marches on (${flat(target)}), once it reaches it`,
        `  const aim = game.all(${q(target)}).find((o) => o.alive && apart(o) <= ${lit(num(s.range, 40, 1))});`,
      ),
      `  const hitting = foe && apart(foe) <= ${lit(num(s.range, 40, 1))} ? foe : ${target ? 'aim' : 'null'};`,
      '  if (L.stun > game.time) {',
      '    // stunned: it waits',
      '  } else if (hitting) {',
      '    L.cd -= dt * k;',
      '    if (L.cd <= 0) {',
      `      L.cd = ${lit(num(s.rate, 1, 0.05, 60))};`,
      '      const dmg = Math.max(1, Math.round(Number(self.vars.attack) || 0));',
      '      hitting.vars.hp = (Number(hitting.vars.hp) || 0) - dmg;',
      '      if (hitting.vars._lane) hitting.vars._lane.by = self.vars.item || self.name;',
      "      hitting.flash(0.08);",
      "      game.pop('-' + game.short(dmg), hitting.cx, hitting.y, self.vars.side === 'right' ? '#ff8a8a' : '#ffffff');",
      "      game.send('hit', hitting);",
      '    }',
      '  } else {',
      '    // walk on (never off the room)',
      `    self.x += dir * ${lit(num(s.speed, 1.2, 0, 50))} * 60 * dt * k;`,
      '    if (self.x + self.w > game.width) self.x = game.width - self.w;',
      '    if (self.x < 0) self.x = 0;',
      '  }',
      '}',
    )),
    '}',
  );
}

const drawCode = lines(
  '// 🚶 Lane fighter: a small HP bar over it',
  'if (self.vars._lane && self.vars.hp < self.vars.maxHp) {',
  "  draw.bar(self.x, self.y - 7, self.w, 5, self.vars.hp, self.vars.maxHp, self.vars.side === 'right' ? '#ff5f6d' : '#49c07a');",
  '}',
);

export const laneFighter: BehaviourDef = {
  id: 'laneFighter',
  icon: '🚶',
  name: 'Lane fighter',
  group: '⚔️ Lane battles & bags',
  what: 'Walks along the lane, stops at the first foe in range and hits it; out of HP, it’s gone (a foe drops coins).',
  words: 'lane battle fighter unit soldier troop enemy walk attack melee hp tower defense wave foe',
  help: [
    'Walks toward the other side -- the player’s units right, foes left -- and stops at the first foe in reach, hitting it every so often.',
    'Reach is measured from its edge to the foe’s -- by their collision masks (🎯 Shape): with Precise, from the art itself, not its whole box. A few px: close combat, touching; more: it stops short (a spear, a gun).',
    'Its HP, maxHp and attack are variables: made by ⏳ Bag spawner (or the 🌊 Wave director) with their own, else the numbers here. A small bar shows its HP once hit.',
    'With nobody ahead it hits what it marches on (a foe’s target: the Base) once it reaches it.',
    'A foe out of HP drops its coins (flying to the counter named), counts the 📋 goal counter "defeat", and a use of what killed it (🃏 the collection).',
  ],
  settings: [
    { key: 'side', label: 'Side', kind: 'choice', default: 'left', options: [['left', '🟢 the player’s (walks right)'], ['right', '🔴 a foe (walks left)']] },
    { key: 'hp', label: 'HP', kind: 'number', default: 30, min: 1 },
    { key: 'attack', label: 'Attack (a hit)', kind: 'number', default: 5, min: 0 },
    { key: 'rate', label: 'Seconds between hits', kind: 'number', default: 1, min: 0.05, max: 60 },
    { key: 'range', label: 'Reach (px: from its edge to the foe’s, by their collision masks; a few px: they touch)', kind: 'number', default: 40, min: 1 },
    { key: 'speed', label: 'Speed (px a frame)', kind: 'number', default: 1.2, min: 0, max: 50 },
    { key: 'lane', label: 'Lane height (px: foes further up or down are passed by)', kind: 'number', default: 80, min: 1 },
    { key: 'foes', label: 'Foes', kind: 'object', default: '', blank: 'every lane fighter of the other side' },
    { key: 'target', label: 'Marches on (hit when reached)', kind: 'object', default: '', blank: 'nothing' },
    { key: 'coins', label: 'Drops coins (a foe)', kind: 'number', default: 0, min: 0 },
    { key: 'currency', label: 'Currency', kind: 'text', default: 'coins', shown: (s) => num(s.coins, 0, 0) > 0 },
    { key: 'counter', label: 'They fly to (a UI piece)', kind: 'text', default: 'Coins', shown: (s) => num(s.coins, 0, 0) > 0 },
    { key: 'flip', label: 'A foe is drawn facing left (mirrored)', kind: 'bool', default: false },
  ],
  summary: (s) => [sideOf(s) === 'left' ? '🟢 the player’s' : '🔴 a foe', `HP ${lit(num(s.hp, 30, 1))}`, `hits ${lit(num(s.attack, 5, 0))} every ${lit(num(s.rate, 1, 0.05, 60))} s`, text(s.target) ? `→ ${text(s.target)}` : ''].filter(Boolean).join(' · '),
  events: (s) => [
    event('create', [code(createCode(s))]),
    event('step', [code(stepCode(s))]),
    event('draw', [code(drawCode)]),
  ],
  optional: [
    { key: 'hit', icon: '💥', label: 'When it’s hit', help: 'A lane fighter hit it (a sound, a shake).', make: () => messageEvent('hit', '🚶 Lane fighter sends "hit" to a copy each time it hits it. Your blocks go under this line.') },
    { key: 'out', icon: '💀', label: 'When it’s out', help: 'Its HP is gone: it’s going (a sound, loot of your own).', make: () => messageEvent('out', '🚶 Lane fighter sends "out" to this copy as its HP runs out, just before it goes. Your blocks go under this line.') },
  ],
};
