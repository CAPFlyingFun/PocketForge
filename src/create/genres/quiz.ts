// create/genres/quiz.ts
// ------------------------------------------------------------
// 🧠 QUIZ / TRIVIA, AS DATA: a question at the top, three big answers to tap. Right: points, a streak (a bonus every third
// right in a row), the next question. Wrong (or out of time): a life, the streak starts over, the right answer is said.
// Won with enough right answers; lost when the lives run out. The questions are DATA below (TOPICS): "question|a|b|c|n"
// -- n is which answer (0, 1 or 2) is right. The game keeps them in a list (🌐 bank), mixes the order, mixes the three
// answers each time, and goes round again if the list is shorter than the goal (so it can always be won).
// A phone-friendly portrait room, 430 x 560. GAME TUNING throughout.
// ------------------------------------------------------------
import type { GenreDef } from '../genreKit';
import { own, opt, set, rules, roomAt } from '../genreKit';
import type { Op } from '../../ops/types';
import { filledNumber } from '../../workflows/engine';

/** The room, a phone held upright. */
const W = 430;
const H = 560;
/** Points for a right answer, and the bonus for every third right in a row. */
const POINTS = 10;
const STREAK_BONUS = 20;

/** A topic's questions: "question|answer|answer|answer|which is right (0, 1 or 2)". */
const q = (text: string, a: string, b: string, c: string, right: 0 | 1 | 2) => `${text}|${a}|${b}|${c}|${right}`;
/** Topics: id, how it's offered, its emoji, its ten questions. */
const TOPICS: [string, string, string, string[]][] = [
  ['animals', 'animals', '🦁', [
    q('Which animal is the tallest?', 'Elephant', 'Giraffe', 'Horse', 1),
    q('How many legs does a spider have?', '6', '8', '10', 1),
    q('What do pandas mostly eat?', 'Bamboo', 'Fish', 'Berries', 0),
    q('Which animal is known as the king of the jungle?', 'Tiger', 'Lion', 'Bear', 1),
    q('A baby kangaroo is called a…', 'Cub', 'Pup', 'Joey', 2),
    q('Which bird cannot fly?', 'Penguin', 'Eagle', 'Owl', 0),
    q('Which is the largest animal in the sea?', 'Shark', 'Blue whale', 'Octopus', 1),
    q('What sound does a cow make?', 'Oink', 'Moo', 'Baa', 1),
    q('Which animal has a long trunk?', 'Rhino', 'Hippo', 'Elephant', 2),
    q('Caterpillars grow up into…', 'Butterflies', 'Beetles', 'Bees', 0),
  ]],
  ['space', 'space', '🚀', [
    q('Which planet do we live on?', 'Mars', 'Earth', 'Venus', 1),
    q('What is the closest star to Earth?', 'The Sun', 'The Moon', 'Sirius', 0),
    q('Which planet has big rings?', 'Jupiter', 'Mars', 'Saturn', 2),
    q('What is the red planet?', 'Mars', 'Neptune', 'Mercury', 0),
    q('What circles the Earth?', 'The Sun', 'The Moon', 'Mars', 1),
    q('How many planets are in our solar system?', '7', '8', '9', 1),
    q('Which is the biggest planet?', 'Saturn', 'Earth', 'Jupiter', 2),
    q('What do we call a space traveller?', 'Astronaut', 'Pilot', 'Sailor', 0),
    q('Which planet is closest to the Sun?', 'Mercury', 'Venus', 'Earth', 0),
    q('What is a shooting star really?', 'A tiny star', 'A space rock burning up', 'A comet tail', 1),
  ]],
  ['food', 'food', '🍕', [
    q('Which fruit is yellow and curved?', 'Apple', 'Banana', 'Grape', 1),
    q('Cheese is made from…', 'Milk', 'Eggs', 'Flour', 0),
    q('Which vegetable makes you cry when you cut it?', 'Carrot', 'Onion', 'Potato', 1),
    q('Sushi comes from which country?', 'Italy', 'Mexico', 'Japan', 2),
    q('Bread is baked from…', 'Rice', 'Dough', 'Jelly', 1),
    q('Which is a citrus fruit?', 'Orange', 'Cherry', 'Melon', 0),
    q('Pizza was invented in…', 'Italy', 'France', 'Spain', 0),
    q('Honey is made by…', 'Ants', 'Bees', 'Wasps', 1),
    q('Which of these is a nut?', 'Pea', 'Almond', 'Bean', 1),
    q('Guacamole is made from…', 'Avocado', 'Pea', 'Lime', 0),
  ]],
  ['world', 'the world', '🌍', [
    q('What is the capital of France?', 'Paris', 'Rome', 'Madrid', 0),
    q('Which is the biggest ocean?', 'Atlantic', 'Pacific', 'Indian', 1),
    q('On which continent is Egypt?', 'Asia', 'Africa', 'Europe', 1),
    q('Which country has a maple leaf on its flag?', 'Canada', 'Brazil', 'Ireland', 0),
    q('What is the longest river in Africa?', 'Nile', 'Amazon', 'Thames', 0),
    q('Which country is shaped like a boot?', 'Spain', 'Italy', 'Greece', 1),
    q('How many continents are there?', '5', '6', '7', 2),
    q('What is the capital of Japan?', 'Tokyo', 'Seoul', 'Beijing', 0),
    q('Which desert is the largest hot desert?', 'Gobi', 'Sahara', 'Kalahari', 1),
    q('Mount Everest is in the…', 'Alps', 'Andes', 'Himalayas', 2),
  ]],
  ['maths', 'maths', '➕', [
    q('What is 7 + 8?', '14', '15', '16', 1),
    q('What is 6 × 7?', '42', '36', '48', 0),
    q('What is 20 − 9?', '10', '11', '12', 1),
    q('How many sides does a triangle have?', '3', '4', '5', 0),
    q('What is 100 ÷ 4?', '20', '25', '30', 1),
    q('What is half of 50?', '20', '25', '30', 1),
    q('What is 9 × 9?', '72', '81', '90', 1),
    q('How many minutes are in an hour?', '30', '60', '100', 1),
    q('What is 15 + 27?', '42', '41', '43', 0),
    q('Which number is even?', '17', '24', '31', 1),
  ]],
];

/** The three answer buttons: name, middle of it, colour. */
const BUTTONS: [string, number, number, string][] = [
  ['Answer1', W / 2, 290, '#3d5a9e'],
  ['Answer2', W / 2, 380, '#8a4a9e'],
  ['Answer3', W / 2, 470, '#2f8a68'],
];
/** What the room looks like, by the look chosen: background, the question panel. */
const LOOKS: [string, string, string, string][] = [
  ['night', 'a night sky', '#1b1f3b', '#2a3060'],
  ['forest', 'a forest', '#16352a', '#245444'],
  ['sunset', 'a sunset', '#3b1f2f', '#5a2f45'],
  ['light', 'bright and clean', '#e9eefc', '#c9d6f5'],
];

/** 🧠 Starts the quiz: the questions as lists, the order mixed, and the game's own functions (ask, pick) the buttons and the clock use. */
const QUIZ_START = [
  '// 🧠 The quiz: its questions (🌐 bank), mixed in order. quizAsk puts the next question and its three answers up',
  '// (the answers mixed too); quizPick(n) says what a tap on answer n (0: ran out of time) does.',
  "const GOAL = Number('{goal}'), SECS = Number('{secs}');",
  'const v = game.vars;',
  "const rows = v.bank.map((s) => String(s).split('|'));",
  'const order = game.shuffle(rows.map((_, i) => i));',
  "v.right = 0; v.streak = 0; v.pos = 0; v.left = SECS; v.clock = '';",
  'game.quizAsk = function () {',
  '  const r = rows[order[v.pos % order.length]];',
  '  v.pos += 1;',
  '  const mix = game.shuffle([0, 1, 2]);',
  '  v.qtext = r[0];',
  '  v.a1 = r[1 + mix[0]]; v.a2 = r[1 + mix[1]]; v.a3 = r[1 + mix[2]];',
  '  v.ans = mix.indexOf(Number(r[4])) + 1;',
  '  v.left = SECS;',
  '};',
  'game.quizPick = function (n, x, y) {',
  '  if (game.isOver) return;',
  '  if (n === v.ans) {',
  '    v.right += 1; v.streak += 1;',
  `    game.score += ${POINTS} + (v.streak % 3 === 0 ? ${STREAK_BONUS} : 0);`,
  "    game.burst('sparks', x, y);",
  "    if (v.streak % 3 === 0) game.message('🔥 ' + v.streak + ' in a row! Bonus!', 1.2); else game.message('✅ Right!', 0.8);",
  '  } else {',
  '    v.streak = 0;',
  '    game.lives -= 1;',
  "    game.message((n === 0 ? '⏱ Time is up! ' : '❌ Not quite. ') + 'It was: ' + v['a' + v.ans], 2);",
  '  }',
  '  if (v.right < GOAL && game.lives > 0) game.quizAsk();',
  '};',
  'game.quizAsk();',
].join('\n');
/** ⏱ Each step the clock runs down; at nothing it counts as a wrong answer. (No clock: seconds 0.) */
const QUIZ_CLOCK = [
  '// ⏱ The clock: counts down for each question; out of time counts as a wrong answer. 0 seconds: no clock.',
  "const SECS = Number('{secs}');",
  'if (!(SECS > 0) || game.isOver) { game.vars.clock = \'\'; return; }',
  'game.vars.left -= game.dt;',
  "game.vars.clock = '⏱ ' + Math.max(0, Math.ceil(game.vars.left));",
  'if (game.vars.left <= 0) game.quizPick(0, game.width / 2, 160);',
].join('\n');
/** 👆 A tap on answer n. */
const pick = (n: number) => `game.quizPick(${n}, self.cx, self.cy);`;

/** A button: a big box (the node is clear; its panel and its words are drawn over it). */
const button = (name: string, cx: number, cy: number, fill: string, n: number): Op[] => [
  { op: 'node.ensure', name, look: { shape: 'rect', emoji: '', color: '#00000000', w: 380, h: 72 } },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'code', args: { code: pick(n) } },
  { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'at', x: 'self.x', y: 'self.y', w: 'self.w', h: 'self.h', fill, alpha: 100, round: 22, border: 3, borderColor: '#ffffff' } },
  { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: `{game.vars.a${n}}`, where: 'at', x: 'self.cx', y: 'self.cy', size: 24, color: '#ffffff', font: 'rounded', align: 'center', valign: 'middle', wrap: 340 } },
  { op: 'copy.ensure', node: { name }, count: 1, at: [roomAt(W, H, cx, cy)] },
];

/** 🧠 A quiz: a question, three answers to tap; right ones win, wrong ones cost a life. */
export const quizGenre: GenreDef = {
  id: 'quiz',
  icon: '🧠',
  name: 'Quiz / trivia',
  what: 'A question and three big answers to tap. Right answers score and build a streak; wrong ones cost a ❤️.',
  words: 'quiz trivia questions answers knowledge test guess brain who wants to be a millionaire multiple choice',
  gameName: 'My Quiz',
  goal: 'Won by getting enough answers right; lost when the lives run out (a wrong answer, or the time running out, costs one).',
  questions: [
    { id: 'topic', ask: 'What is the quiz about?', kind: 'choice', default: 'animals', options: TOPICS.map(([value, label, icon]) => opt(value, label, icon)) },
    { id: 'goal', ask: 'How many right answers to win?', kind: 'number', default: 8, min: 1, max: 40 },
    { id: 'lives', ask: 'How many lives? (each wrong answer takes one)', kind: 'number', default: 3, min: 1, max: 20 },
    { id: 'secs', ask: 'How many seconds for each question? (0: no timer)', kind: 'number', default: 10, min: 0, max: 60 },
    { id: 'look', ask: 'What does it look like?', kind: 'choice', default: 'night', options: LOOKS.map(([value, label]) => opt(value, label, value === 'night' ? '🌙' : value === 'forest' ? '🌲' : value === 'sunset' ? '🌇' : '☀️')) },
  ],
  assemble: [
    own(`A phone-shaped room (${W} × ${H}) with its right answers, streak and the question kept as the game’s own`, [
      set('width', W), set('height', H), set('lives', filledNumber('{lives}')), set('scoreLabel', '⭐'),
      { op: 'var.set', name: 'right', value: 0 },
      { op: 'var.set', name: 'streak', value: 0 },
      { op: 'var.set', name: 'ans', value: 1 },
      { op: 'var.set', name: 'left', value: 0 },
      { op: 'var.set', name: 'clock', value: '' },
      { op: 'var.set', name: 'qtext', value: '' },
      { op: 'var.set', name: 'a1', value: '' },
      { op: 'var.set', name: 'a2', value: '' },
      { op: 'var.set', name: 'a3', value: '' },
    ]),
    ...LOOKS.map(([value, label, bg]) => own(`The look: ${label}`, [set('background', bg)], { step: 'look', is: value })),
    ...TOPICS.map(([value, label, , list]) => own(`Ten questions about ${label}, each with three answers`, [
      { op: 'var.set', name: 'bank', value: list },
    ], { step: 'topic', is: value })),
    own('The 🧠 quiz: it asks a question, counts the seconds, and says how you’re doing', [
      { op: 'node.ensure', name: 'Quiz', look: { emoji: ' ', w: 4, h: 4 } },
      { op: 'block.add', node: { name: 'Quiz' }, event: { type: 'create' }, block: 'code', args: { code: QUIZ_START } },
      { op: 'block.add', node: { name: 'Quiz' }, event: { type: 'step' }, block: 'code', args: { code: QUIZ_CLOCK } },
      { op: 'block.add', node: { name: 'Quiz' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '✅ {game.vars.right} / {goal}    🔥 {game.vars.streak}    {game.vars.clock}', where: 'pin', pin: 'tc', x: 0, y: 40, size: 20, color: '#ffffff', font: 'rounded' } },
      { op: 'block.add', node: { name: 'Quiz' }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'pin', pin: 'tl', x: 15, y: 82, w: 400, h: 150, fill: '#ffffff', alpha: 18, round: 22, border: 0 } },
      { op: 'block.add', node: { name: 'Quiz' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.qtext}', where: 'pin', pin: 'tc', x: 0, y: 110, size: 26, color: '#ffe38a', font: 'rounded', wrap: 360 } },
      { op: 'copy.ensure', node: { name: 'Quiz' }, count: 1, at: [roomAt(W, H, W / 2, 535)] },
    ]),
    own('Three big answers: tap the right one', BUTTONS.flatMap(([name, cx, cy, fill], i) => button(name, cx, cy, fill, i + 1))),
    own('Won at {goal} right answers; lost when the lives run out', [
      rules({
        win: [{ kind: 'var', name: 'right', value: filledNumber('{goal}') }],
        lose: [{ kind: 'lives' }],
        showGoal: false,
        winText: '🧠 You know your stuff!',
        loseText: '❤️ Out of lives!',
      }),
    ]),
  ],
};
