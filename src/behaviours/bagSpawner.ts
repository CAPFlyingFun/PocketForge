// behaviours/bagSpawner.ts
// ------------------------------------------------------------
// ⏳ BAG SPAWNER (a Battle Bag weapon): a piece in a bag whose timer fills
// while it TOUCHES a troop piece ("Connected!"). Full, it pops +1 and sends a
// unit out from the base, carrying its attack (its level's) and the troop's HP.
//
// The events it makes (Custom code, each one explained):
//   ✨ When created          what it keeps: its timer (self.vars._spawn); level 1
//   🔁 Every frame          touching a troop? filling while the battle is on; full: a unit out
//   🖌 Draw (in the room)   its timer as a small bar along its bottom
//
// Its attack is its own variable `attack` (✨ Merge levels sets it by its level), or the number set here. The unit
// it sends is the node named here -- or, blank, the troop's own `unit` variable (an Ant piece sends Ant Soldiers).
// The shell's 📈 attack stat makes every unit stronger (100: ×1). It tells the copy 📨 "sent" each time.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { blank, bool, code, event, flat, indent, lines, lit, messageEvent, num, q, text } from './make';
import { FAST, FIGHTING, PIECE_TESTS, POWER } from './bagShared';

const secs = (s: Settings) => num(s.seconds, 3, 0.2, 600);

function stepCode(s: Settings): string {
  const troops = text(s.troops), unit = text(s.unit), base = text(s.base), board = text(s.board);
  return lines(
    `// ⏳ Bag spawner: fills in ${lit(secs(s))} s while it touches a troop${board ? ` (only in ${flat(board)})` : ''}, then sends a unit out`,
    '{',
    indent(lines(
      PIECE_TESTS,
      FIGHTING,
      FAST,
      POWER,
      'const sp = (self.vars._spawn ??= { t: 0, linked: false, next: 0 });',
      `if (typeof self.vars.attack !== 'number') self.vars.attack = ${lit(num(s.attack, 10, 0))};`,
      '// the troops touching it, side by side (not the ones only at a corner)',
      `const home = ${board ? `!!self.board && game.isA(self.board, ${q(board)})` : '!!self.board'};`,
      `const troops = home && !self.dragging ? self.neighbours.map((n) => n.piece).filter((p) => ${troops ? `game.isA(p, ${q(troops)})` : 'isTroop(p)'}) : [];`,
      'const was = sp.linked;',
      'sp.linked = troops.length > 0;',
      bool(s.connected) && "if (sp.linked && !was) game.pop('Connected!', self.cx, self.y, '#5ee8c8');",
      'if (!sp.linked) sp.t = 0;',
      'else if (fighting) {',
      '  sp.t += dt * fast;',
      `  if (sp.t >= ${lit(secs(s))}) {`,
      '    sp.t = 0;',
      '    // the troops take turns',
      '    sp.next = (sp.next + 1) % troops.length;',
      '    const troop = troops[sp.next];',
      `    const kind = ${unit ? q(unit) : 'troop.vars.unit || troop.name'};`,
      `    const base = game.all(${q(base || 'Base')})[0];`,
      '    // out from the base\'s front (its right side), somewhere up or down the lane',
      '    const x = base ? base.x + base.w : self.cx, y = base ? base.cy : self.cy;',
      '    const u = game.spawn(kind, x, y);',
      '    if (u) {',
      '      u.y = y - u.h / 2 + random(-14, 14);',
      '      u.vars.attack = Math.max(1, Math.round(self.vars.attack * power));',
      '      u.vars.hp = u.vars.maxHp = Math.max(1, Math.round(Number(troop.vars.hp) || 1));',
      "      u.vars.side = 'left';",
      '      u.vars.item = self.name;',
      "      game.pop('+1', self.cx, self.y, '#ffd34d');",
      "      game.send('sent', self);",
      '    }',
      '  }',
      '}',
    )),
    '}',
  );
}

function drawCode(s: Settings): string {
  return lines(
    '// ⏳ Bag spawner: its timer as a bar along its bottom (only while it touches a troop)',
    'if (self.vars._spawn && self.vars._spawn.linked) {',
    `  draw.bar(self.x + 4, self.y + self.h - 9, self.w - 8, 6, self.vars._spawn.t, ${lit(secs(s))}, ${q(text(s.colour) || '#ffd34d')});`,
    '}',
  );
}

export const bagSpawner: BehaviourDef = {
  id: 'bagSpawner',
  icon: '⏳',
  name: 'Bag spawner',
  group: '⚔️ Lane battles & bags',
  what: 'A bag piece whose timer fills while it touches a troop; full, it sends a unit out from the base.',
  words: 'battle bag weapon spawner timer connected troop unit send lane merge',
  help: [
    'A WEAPON in a bag: while it touches a TROOP piece side by side ("Connected!"), its timer fills; full, it pops +1 and sends a unit out from the base -- the troop’s HP, its own attack.',
    'Its attack is its variable attack (✨ Merge levels sets it by its level), or the number here. The 📈 attack stat (Game tab) makes every unit stronger: 100 is ×1, 120 is ×1.2.',
    'The unit is the node named here, or (blank) the troop’s own variable unit: an Ant piece with unit "Ant Soldier".',
    'It only fills while the battle is on (🌊 Wave director’s phase) and ×2 speed fills it twice as fast.',
  ],
  settings: [
    { key: 'seconds', label: 'Fills in (seconds)', kind: 'number', default: 3, min: 0.2, max: 600 },
    { key: 'attack', label: 'Attack (when it has no attack variable)', kind: 'number', default: 10, min: 0 },
    { key: 'troops', label: 'Troops (blank: any piece with hp)', kind: 'object', default: '', blank: 'any piece with an hp variable' },
    { key: 'unit', label: 'Unit it sends (blank: the troop’s unit variable)', kind: 'object', default: '', blank: 'the troop’s own' },
    { key: 'base', label: 'From', kind: 'object', default: 'Base' },
    { key: 'board', label: 'Only in the board', kind: 'object', default: '', blank: 'any board (a tray too)' },
    { key: 'connected', label: 'Says “Connected!” when it starts touching a troop', kind: 'bool', default: true },
    { key: 'colour', label: 'Bar colour', kind: 'text', default: '#ffd34d' },
  ],
  summary: (s) => [`${lit(secs(s))} s`, text(s.unit) ? `sends ${text(s.unit)}` : 'sends the troop’s unit', text(s.board) ? `in ${text(s.board)}` : ''].filter(Boolean).join(' · '),
  warn: (s) => (blank(s.base) ? 'Name where units come out (From): the base.' : null),
  events: (s) => [
    event('create', [code(lines('// ⏳ Bag spawner: what it keeps (its timer) and its level', 'self.vars._spawn = { t: 0, linked: false, next: 0 };', "if (typeof self.vars.level !== 'number') self.vars.level = 1;"))]),
    event('step', [code(stepCode(s))]),
    event('draw', [code(drawCode(s))]),
  ],
  optional: [
    { key: 'sent', icon: '📤', label: 'When it sends a unit', help: 'Its timer filled and a unit went out (a sound, a flash).', make: () => messageEvent('sent', '⏳ Bag spawner sends "sent" to this copy each time a unit goes out. Your blocks go under this line.') },
  ],
};
