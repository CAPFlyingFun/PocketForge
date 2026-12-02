// behaviours/bagTotals.ts
// ------------------------------------------------------------
// 📊 TOTALS AND CARD (on a bag: a 🔲 board): the bag's total attack (every
// weapon touching a troop) and HP (every troop touching a weapon), kept in
// game variables for the UI -- and a piece tapped, its CARD: its name, level,
// attack or HP, and whether it's connected, shown in a UI piece.
//
// The events it make (Custom code, each one explained):
//   🌇 Every frame, last         the totals
//   👆 When screen is tapped     a piece of this bag tapped: its card shown (elsewhere: hidden)
//
// The card's words are the game variable named (card): {card.name}, {card.level}, {card.attack}, {card.hp},
// {card.kind} ('Weapon' or 'Troop'), {card.icon}, {card.linked} in the card piece's texts.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, indent, lines, q, text } from './make';
import { PIECE_TESTS, TOTALS_FN } from './bagShared';

const name = (v: unknown, d: string) => (/^[A-Za-z_$][\w$]*$/.test(text(v as string)) ? text(v as string) : d);

function totalsCode(s: Settings): string {
  return lines(
    '// 📊 Totals: weapons touching a troop (their attack), troops touching a weapon (their HP)',
    '{',
    indent(lines(PIECE_TESTS, TOTALS_FN)),
    '  const t = bagTotals(self.grid);',
    `  game.vars[${q(name(s.attack, 'bagAttack'))}] = t.attack;`,
    `  game.vars[${q(name(s.hp, 'bagHp'))}] = t.hp;`,
    '}',
  );
}

function tapCode(s: Settings): string {
  const card = text(s.card);
  const v = name(s.cardVar, 'card');
  return lines(
    '// 📊 Card: a piece of this bag tapped -- its card shown; a tap anywhere else hides it',
    '{',
    indent(lines(
      PIECE_TESTS,
      'const c = self.grid ? self.grid.cellUnder(game.pointer.x, game.pointer.y, self.x, self.y) : null;',
      'const p = c ? self.grid.pieceAt(c.col, c.row) : null;',
      'if (p) {',
      '  const near = self.grid.neighbours(p).map((n) => n.piece);',
      `  game.vars[${q(v)}] = {`,
      "    name: p.name, icon: p.emoji || '', level: p.vars.level || 1,",
      "    kind: isSpawner(p) ? 'Weapon' : isTroop(p) ? 'Troop' : 'Piece',",
      '    attack: Math.round(Number(p.vars.attack) || 0), hp: Math.round(Number(p.vars.hp) || 0),',
      '    linked: isSpawner(p) ? near.some(isTroop) : near.some(isSpawner),',
      '  };',
      card && `  game.ui(${q(card)}).show();`,
      '}',
      card && `else game.ui(${q(card)}).hide();`,
    )),
    '}',
  );
}

export const bagTotals: BehaviourDef = {
  id: 'bagTotals',
  icon: '📊',
  name: 'Totals and card',
  group: '⚔️ Lane battles & bags',
  what: 'On a bag: its total attack and HP in game variables, and a tapped piece’s card in a UI piece.',
  words: 'totals sum attack hp bag stats card info tap piece details power',
  help: [
    'Put it on the BAG (a 🔲 board). Its totals go in two game variables: attack -- every weapon (⏳ Bag spawner) touching a troop -- and HP -- every troop touching a weapon. {bagAttack} and {bagHp} in a text.',
    'A piece tapped: its card -- {card.name}, {card.level}, {card.kind}, {card.attack}, {card.hp}, {card.linked} -- and the card piece (a UI panel) shown. A tap anywhere else hides it.',
  ],
  settings: [
    { key: 'attack', label: 'Total attack goes in', kind: 'text', default: 'bagAttack' },
    { key: 'hp', label: 'Total HP goes in', kind: 'text', default: 'bagHp' },
    { key: 'cardVar', label: 'A tapped piece’s card goes in', kind: 'text', default: 'card' },
    { key: 'card', label: 'Shown in the UI piece', kind: 'text', default: 'Card', blank: 'none' },
  ],
  summary: (s) => `{${name(s.attack, 'bagAttack')}} {${name(s.hp, 'bagHp')}}` + (text(s.card) ? ` · card in ${text(s.card)}` : ''),
  events: (s) => [
    event('stepEnd', [code(totalsCode(s))]),
    event('tapScreen', [code(tapCode(s))]),
  ],
};
