// create/genres/cards.ts
// ------------------------------------------------------------
// 🃏 CARD BATTLER (turn-based): the genre as data. The deck, the hand and the discard pile are lists kept as the game's
// own variables; code blocks own the shuffle / draw / effects (as the merge genre's do). Cards are tappable nodes.
// ------------------------------------------------------------
import type { GenreDef } from '../genreKit';
import { own, opt, looks, set, rules, roomAt } from '../genreKit';
import type { Op } from '../../ops/types';
import { filledNumber } from '../../workflows/engine';

/** ⚡ Energy a turn, cards in a hand. GAME TUNING. */
const ENERGY = 3;
const HAND = 4;

/** The card kinds: name, picture, energy cost, what it does (k: attack / block / heal / draw), how much (v), and its words (d). */
const CARDS: Record<string, { n: string; e: string; c: number; k: string; v: number; d: string }> = {
  poke: { n: 'Poke', e: '👉', c: 0, k: 'attack', v: 2, d: 'Hit 2' },
  strike: { n: 'Strike', e: '🗡️', c: 1, k: 'attack', v: 6, d: 'Hit 6' },
  heavy: { n: 'Heavy Strike', e: '🔨', c: 2, k: 'attack', v: 11, d: 'Hit 11' },
  fireball: { n: 'Fireball', e: '🔥', c: 3, k: 'attack', v: 16, d: 'Hit 16' },
  defend: { n: 'Defend', e: '🛡️', c: 1, k: 'block', v: 5, d: 'Block 5' },
  wall: { n: 'Iron Wall', e: '🏰', c: 2, k: 'block', v: 11, d: 'Block 11' },
  heal: { n: 'Heal', e: '💚', c: 1, k: 'heal', v: 5, d: 'Heal 5' },
  quick: { n: 'Quick Draw', e: '⚡', c: 0, k: 'draw', v: 1, d: 'Draw 1' },
};
/** The starting decks (10 cards each), by deck style. */
const DECKS: Record<string, string[]> = {
  balanced: ['strike', 'strike', 'strike', 'defend', 'defend', 'heavy', 'heal', 'fireball', 'quick', 'poke'],
  attack: ['strike', 'strike', 'strike', 'heavy', 'heavy', 'fireball', 'poke', 'quick', 'defend', 'heal'],
  defence: ['strike', 'strike', 'defend', 'defend', 'defend', 'wall', 'wall', 'heal', 'heavy', 'quick'],
};
/** The enemies: what they look like, how hard they hit, and how often (in 100) a hurt one heals instead, and by how much. */
const ENEMIES: [string, string, string, number, number, number][] = [
  ['slime', 'a slime', '🟢', 4, 0, 0],
  ['dragon', 'a dragon', '🐉', 8, 0, 0],
  ['robot', 'a robot', '🤖', 6, 6, 25],
  ['ghost', 'a ghost', '👻', 5, 8, 35],
];

/** What every bit of card code shares: the card list, drawing from the deck (reshuffling the discard when it's empty), dealing a hand, picking what the enemy does next. */
const SHARED = [
  `const CARDS = ${JSON.stringify(CARDS)};`,
  'const draw1 = () => {',
  '  if (!global.deck.length) { global.deck = game.shuffle(global.discard.slice()); global.discard = []; }',
  '  return global.deck.length ? global.deck.pop() : null;',
  '};',
  'const deal = () => {',
  '  for (const id of global.hand) if (id) global.discard.push(id);',
  '  global.hand = [];',
  `  for (let i = 0; i < ${HAND}; i++) global.hand.push(draw1());`,
  '};',
  'const pickIntent = () => {',
  '  if (global.ehp < global.emax * 0.6 && global.eheal > 0 && irandom(1, 100) <= global.ehealChance) { global.intent = \'heal\'; global.intentN = global.eheal; global.intentText = \'💚 Heals \' + global.eheal; }',
  '  else { global.intent = \'attack\'; global.intentN = global.edmg + irandom(0, 2); global.intentText = \'⚔️ Attacks \' + global.intentN; }',
  '};',
].join('\n');

/** 🃏 The start: the deck for the chosen style, shuffled; the first hand; what the enemy means to do. */
const SETUP = [
  '// 🃏 SETUP: the deck for the chosen style, shuffled; the first hand; the enemy\'s first plan',
  SHARED,
  `const DECKS = ${JSON.stringify(DECKS)};`,
  'global.deck = game.shuffle((DECKS[\'{deck}\'] || DECKS.balanced).slice());',
  'global.discard = []; global.hand = [];',
  `global.block = 0; global.energy = ${ENERGY}; global.note = 'Play a card, then End turn';`,
  'deal(); pickIntent();',
].join('\n');

/** 🃏 A card shows what is in its slot of the hand: its name, cost and effect; dimmed when it can't be paid for. */
const showCard = (slot: number) => [
  `// 🃏 Card ${slot + 1}: shows what is in slot ${slot + 1} of the hand`,
  SHARED,
  `const id = global.hand ? global.hand[${slot}] : null;`,
  'const c = id ? CARDS[id] : null;',
  'self.vars.t1 = c ? c.n : \'\';',
  'self.vars.t2 = c ? \'⚡ \' + c.c : \'\';',
  'self.vars.t3 = c ? c.d : \'\';',
  'self.emoji = c ? c.e : \'⬜\';',
  'self.alpha = c ? (global.energy >= c.c ? 1 : 0.45) : 0.2;',
].join('\n');

/** 🃏 Tapping a card plays it if there is energy for it: attack, block, heal or draw; it goes to the discard pile. */
const playCard = (slot: number) => [
  `// 🃏 PLAY the card in slot ${slot + 1}`,
  SHARED,
  'if (game.isOver) return;',
  `const id = global.hand[${slot}];`,
  'if (!id) return;',
  'const c = CARDS[id];',
  'if (global.energy < c.c) { global.note = \'Not enough ⚡ for \' + c.n; return; }',
  `global.energy -= c.c; global.hand[${slot}] = null; global.discard.push(id);`,
  'if (c.k === \'attack\') global.ehp -= c.v;',
  'else if (c.k === \'block\') global.block += c.v;',
  'else if (c.k === \'heal\') global.php = Math.min(global.pmax, global.php + c.v);',
  'else if (c.k === \'draw\') { for (let i = 0; i < c.v; i++) { const s = global.hand.indexOf(null); if (s >= 0) global.hand[s] = draw1(); } }',
  'global.note = c.n + \'!\';',
  'self.burst(\'sparks\');',
].join('\n');

/** ⏭️ End turn: the enemy acts (its blow cut down by block, or a heal); then energy and block start over, a new hand, a new plan. */
const END_TURN = [
  '// ⏭️ END TURN: the enemy acts, then a fresh turn',
  SHARED,
  'if (game.isOver) return;',
  'if (global.intent === \'attack\') {',
  '  const hit = Math.max(0, global.intentN - global.block);',
  '  global.php -= hit;',
  '  global.note = hit > 0 ? \'The enemy hits you for \' + hit : \'You blocked it all!\';',
  '} else {',
  '  global.ehp = Math.min(global.emax, global.ehp + global.intentN);',
  '  global.note = \'The enemy heals \' + global.intentN;',
  '}',
  `global.energy = ${ENERGY}; global.block = 0;`,
  'deal(); pickIntent();',
].join('\n');

/** One line of text drawn over a node (centred), `down` px below its top. */
const line = (node: string, text: string, down: number, size = 14, color = '#ffffff'): Op => ({
  op: 'block.add', node: { name: node }, event: { type: 'drawGui' }, block: 'drawTextBox',
  args: { text, where: 'over', pin: 'tl', x: 0, y: down, size, color, font: 'rounded' },
});

const CARD_W = 90;
const CARD_H = 120;
/** A card node: its slot, what it shows (three lines), what a tap does. */
const cardNode = (slot: number): Op[] => {
  const name = `Card${slot + 1}`;
  return [
    { op: 'node.ensure', name, look: { emoji: '⬜', w: CARD_W, h: CARD_H } },
    { op: 'block.add', node: { name }, event: { type: 'step' }, block: 'code', args: { code: showCard(slot) } },
    { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'code', args: { code: playCard(slot) } },
    line(name, '{self.vars.t1}', 36, 13, '#ffe38a'),
    line(name, '{self.vars.t2}', 62, 15, '#9ad7ff'),
    line(name, '{self.vars.t3}', 114, 14, '#ffffff'),
    { op: 'copy.ensure', node: { name }, count: 1, at: [roomAt(430, 600, 55 + slot * 105, 430)] },
  ];
};

/** 🃏 A card battler: play cards from a hand of four, spending ⚡ energy, until the enemy or you run out of ❤️. */
export const cardsGenre: GenreDef = {
  id: 'cards',
  icon: '🃏',
  name: 'Card battler',
  what: 'Draw a hand, spend ⚡ energy to play cards that hit, block or heal, then End turn and the enemy strikes back.',
  words: 'card cards deck hand draw battler hearthstone tcg collectible shuffle slay spire deckbuilder turn based energy',
  gameName: 'My Card Battle',
  goal: 'Won by bringing the enemy to 0 ❤️; lost when you are.',
  questions: [
    { id: 'hero', ask: 'Who are you?', kind: 'choice', default: '🧙', options: looks(['🧙', 'a wizard'], ['🦸', 'a hero'], ['🧝', 'an elf'], ['🥷', 'a ninja']) },
    { id: 'enemy', ask: 'Who do you fight?', kind: 'choice', default: 'slime', options: ENEMIES.map(([value, label, emoji]) => opt(value, label, emoji)) },
    { id: 'hp', ask: 'How much ❤️ do you have?', kind: 'number', default: 30, min: 5, max: 200 },
    { id: 'ehp', ask: 'How much ❤️ does the enemy have?', kind: 'number', default: 30, min: 5, max: 300 },
    { id: 'deck', ask: 'What is your deck like?', kind: 'choice', default: 'balanced', options: [opt('balanced', 'balanced', '⚖️'), opt('attack', 'lots of attacks', '⚔️'), opt('defence', 'lots of defence', '🛡️')] },
  ],
  assemble: [
    own('A tall room for a phone, and the battle kept as the game’s own numbers: ❤️ yours, ❤️ the enemy’s, ⚡ energy, 🛡 block', [
      set('width', 430), set('height', 600), set('background', '#241b3a'), set('showScore', false),
      { op: 'var.set', name: 'php', value: filledNumber('{hp}') },
      { op: 'var.set', name: 'pmax', value: filledNumber('{hp}') },
      { op: 'var.set', name: 'ehp', value: filledNumber('{ehp}') },
      { op: 'var.set', name: 'emax', value: filledNumber('{ehp}') },
      { op: 'var.set', name: 'energy', value: ENERGY },
      { op: 'var.set', name: 'block', value: 0 },
      { op: 'var.set', name: 'intentN', value: 0 },
      { op: 'var.set', name: 'intent', value: 'attack' },
      { op: 'var.set', name: 'intentText', value: '' },
      { op: 'var.set', name: 'note', value: '' },
    ]),
    ...ENEMIES.map(([value, label, emoji, dmg, heal, chance]) => own(`${label[0].toUpperCase()}${label.slice(1)} to fight: ${emoji}, hits for about ${dmg}${heal ? `, sometimes heals ${heal}` : ''}`, [
      { op: 'node.ensure', name: 'Enemy', look: { emoji, w: 120, h: 120 } },
      { op: 'var.set', name: 'edmg', value: dmg },
      { op: 'var.set', name: 'eheal', value: heal },
      { op: 'var.set', name: 'ehealChance', value: chance },
    ], { step: 'enemy', is: value })),
    own('The enemy at the top, saying what it means to do next, and {hero} you below it', [
      { op: 'block.add', node: { name: 'Enemy' }, event: { type: 'create' }, block: 'code', args: { code: SETUP } },
      line('Enemy', '{game.vars.intentText}', -20, 20, '#ff9a9a'),
      line('Enemy', '❤️ {game.vars.ehp} / {game.vars.emax}', 150, 18, '#ffffff'),
      { op: 'copy.ensure', node: { name: 'Enemy' }, count: 1, at: [roomAt(430, 600, 215, 130)] },
      { op: 'node.ensure', name: 'Hero', look: { emoji: '{hero}', w: 70, h: 70 } },
      { op: 'block.add', node: { name: 'Hero' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '❤️ {game.vars.php} / {game.vars.pmax}   🛡 {game.vars.block}   ⚡ {game.vars.energy}', where: 'over', pin: 'tl', x: 130, y: 36, size: 18, color: '#ffffff', font: 'rounded' } },
      { op: 'block.add', node: { name: 'Hero' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.note}', where: 'pin', pin: 'tc', x: 0, y: 350, size: 15, color: '#ffe38a', font: 'rounded' } },
      { op: 'copy.ensure', node: { name: 'Hero' }, count: 1, at: [roomAt(430, 600, 45, 300)] },
    ]),
    own(`Four cards: tap one to play it if you have the ⚡ for it (a hand of ${HAND}, drawn from the deck)`, [1, 2, 3, 4].flatMap((n) => cardNode(n - 1))),
    own('An End turn button: the enemy acts, then you get your ⚡ and a new hand', [
      { op: 'node.ensure', name: 'EndTurn', look: { emoji: '⏭️', w: 130, h: 50 } },
      { op: 'block.add', node: { name: 'EndTurn' }, event: { type: 'tapSelf' }, block: 'code', args: { code: END_TURN } },
      line('EndTurn', 'End turn', 34, 17, '#ffffff'),
      { op: 'copy.ensure', node: { name: 'EndTurn' }, count: 1, at: [roomAt(430, 600, 215, 545)] },
    ]),
    own('Won when the enemy is at 0 ❤️; lost when you are', [
      rules({
        showGoal: false,
        win: [{ kind: 'var', name: 'ehp', value: 0, below: true }],
        lose: [{ kind: 'var', name: 'php', value: 0, below: true }],
        winText: '🃏 You won the battle!',
        loseText: '💔 You were defeated',
      }),
    ]),
  ],
};
