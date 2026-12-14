// create/genres/vnovel.ts
// ------------------------------------------------------------
// 📖 VISUAL NOVEL / STORY, AS DATA: a short branching story. A scene (a coloured room, a big scene picture), two
// characters (you on the left, the other one on the right), and a dialogue box at the bottom with the speaker's name.
// Tap anywhere to move to the next line (a tap while it is still being typed finishes the line). At a choice point 2-3
// big buttons appear; each one may add to 💖 kindness and jumps to a branch. A gate node then reads the kindness and
// sends the story to one of three endings: good (won), neutral (the story starts over) or bad (lost).
// The stories are DATA below (STORIES): each a list of nodes written as one line each --
//   "id|S|who|text|next"                          a line said (who: H you, O the other one, N the narrator)
//   "id|C|who|prompt|text|next|set|text|next|set" a choice (2-3 answers; `set` names a variable that goes up by one)
//   "id|G|var|min|id|min|id|else"                 a gate: var >= min goes to the first id, else >= min2 the second, else the third
//   "id|E|kind|who|text"                          an ending (kind: good / neutral / bad)
// The hero's name is written @H in the text and the other character's @O. A phone-friendly portrait room, 430 x 600.
// GAME TUNING throughout.
// ------------------------------------------------------------
import type { GenreDef } from '../genreKit';
import { own, opt, looks, set, rules, roomAt } from '../genreKit';
import type { Op } from '../../ops/types';

/** The room, a phone held upright. */
const W = 430;
const H = 600;
/** Typewriter speed: letters a second. */
const TYPE_SPEED = 45;

/** A story's nodes: the same shape for each, so the choices and endings line up. */
interface Beat { k: [string, string]; r: [string, string] }
interface Story {
  /** The scene's pictures. */
  scene: string;
  /** The other character: emoji and name. */
  other: [string, string];
  /** Three opening lines: narrator, the other, you. */
  intro: [string, string, string];
  /** The three choices: the question, the kind answer and its reply, the unkind answer and its reply. */
  c1: { p: string } & Beat;
  mid: string;
  c2: { p: string } & Beat;
  c3: { p: string } & Beat;
  /** The endings: good, neutral, bad (each said by the narrator). */
  ends: [string, string, string];
}
/** A story written out as its node lines. */
function nodes(s: Story): string[] {
  const ch = (id: string, who: string, p: string, b: Beat, ka: string, kb: string) => `${id}|C|${who}|${p}|${b.k[0]}|${ka}|kind|${b.r[0]}|${kb}|`;
  return [
    `a1|S|N|${s.intro[0]}|a2`,
    `a2|S|O|${s.intro[1]}|a3`,
    `a3|S|H|${s.intro[2]}|c1`,
    ch('c1', 'O', s.c1.p, s.c1, 'b1', 'b2'),
    `b1|S|O|${s.c1.k[1]}|m`,
    `b2|S|O|${s.c1.r[1]}|m`,
    `m|S|N|${s.mid}|c2`,
    ch('c2', 'O', s.c2.p, s.c2, 'd1', 'd2'),
    `d1|S|O|${s.c2.k[1]}|c3`,
    `d2|S|O|${s.c2.r[1]}|c3`,
    ch('c3', 'O', s.c3.p, s.c3, 'f1', 'f2'),
    `f1|S|O|${s.c3.k[1]}|g`,
    `f2|S|O|${s.c3.r[1]}|g`,
    'g|G|kind|3|e1|1|e2|e3',
    `e1|E|good|N|${s.ends[0]}`,
    `e2|E|neutral|N|${s.ends[1]}`,
    `e3|E|bad|N|${s.ends[2]}`,
  ];
}

/** Stories: id, how it's offered, its emoji, the story. */
const STORIES: [string, string, string, Story][] = [
  ['robot', 'a lost robot', '🤖', {
    scene: '🌧️🏙️',
    other: ['🤖', 'Bolt'],
    intro: [
      'Rain taps on the old junkyard roof. Something is clanking behind the crates.',
      'Beep... boop... Is somebody there? I think I am lost.',
      'A little robot! Hi, I am @H. Do not be scared.',
    ],
    c1: { p: 'The robot\'s light is flickering. What do you do?', k: ['Offer your raincoat to keep it dry', 'Oh! Warm... I mean, dry! Thank you, @H. My name is Bolt.'], r: ['Poke it to see how it works', 'Zzzt! Ow! Please do not poke. I am Bolt, and I am scared.'] },
    mid: 'Bolt says its home is the Toy Factory, on the far side of town.',
    c2: { p: 'A huge puddle blocks the road. What now?', k: ['Carry Bolt across the puddle', 'Whee! You are strong, @H! I am not even wet.'], r: ['Tell Bolt to jump it alone', 'Jump? I am made of metal! ... Splash! Oh no.'] },
    c3: { p: 'Bolt\'s battery is nearly empty. You have a spare one.', k: ['Share your spare battery', 'Your gift glows! I can walk home on my own now.'], r: ['Keep it for your flashlight', 'Bolt\'s light dims. It sits down in the rain.'] },
    ends: [
      'Lights blink on at the factory. Bolt hugs you: "You are my best friend, @H!" ★ Good ending ★',
      'Bolt reaches the factory, waves politely, and goes inside. ~ Neutral ending ~',
      'Bolt\'s light fades out. You walk home alone through the rain. ✖ Bad ending ✖',
    ],
  }],
  ['haunted', 'the haunted house', '👻', {
    scene: '🏚️🌙',
    other: ['👻', 'Boo'],
    intro: [
      'At midnight you push open the creaky door of the old house on Maple Hill.',
      'Wooooo... Who dares walk into my house?',
      'I am @H! I only wanted to see inside. Are you a ghost?',
    ],
    c1: { p: 'The ghost floats closer, looking sad. What do you say?', k: ['Say hello kindly and smile', 'Oh! Nobody says hello anymore. I am Boo, and this is my home.'], r: ['Shout "BOO!" to scare it', 'Eeek! Rude! ...I am Boo. You are the scary one now.'] },
    mid: 'Boo says its music box was lost, and the house has been silent ever since.',
    c2: { p: 'A dusty staircase leads up into the dark. What now?', k: ['Ask Boo to search with you', 'Together? Really? Come on, the attic first!'], r: ['Run up the stairs alone', 'Creeeak! The stairs wobble. You grab the rail, heart pounding.'] },
    c3: { p: 'You find the music box in the attic. It is cracked.', k: ['Gently fix it and give it back', 'The tune plays again! Boo spins with joy.'], r: ['Take it home as a souvenir', 'The tune stops. Boo goes pale and floats away.'] },
    ends: [
      'The whole house hums a happy tune. Boo invites you back every night. ★ Good ending ★',
      'Boo thanks you with a small wave. The house is quiet, but less scary. ~ Neutral ending ~',
      'The doors slam shut behind you. The house stays cold forever. ✖ Bad ending ✖',
    ],
  }],
  ['dragon', 'the school dragon', '🐲', {
    scene: '🏫🔥',
    other: ['🐲', 'Ember'],
    intro: [
      'Monday morning. A small dragon is sitting in the school hallway, sniffling smoke.',
      '*hic* Sorry! I am Ember. I sneezed and burned my homework.',
      'Hi Ember, I am @H. Everyone will be upset about the smoke!',
    ],
    c1: { p: 'The bell rings. Ember looks very worried.', k: ['Promise to help Ember in class', 'You would? Thank you, @H! I will keep my fire in.'], r: ['Say Ember should just hide', 'Hide? But I want to learn too... *sniff* ...okay.'] },
    mid: 'In science class, Ember has to show a volcano. Ember is so nervous.',
    c2: { p: 'The volcano needs a spark, but Ember might burn it all.', k: ['Teach Ember a slow, calm breath', 'In... out... Look! A tiny, perfect spark!'], r: ['Tell Ember to blast it all', 'FWOOSH! The whole table is black. The teacher gasps.'] },
    c3: { p: 'The principal arrives and asks who is to blame.', k: ['Say it was an accident and help clean', 'The principal smiles: "Honesty and teamwork. Well done."'], r: ['Point at Ember and say "it did it"', 'Ember\'s wings droop. "I thought you were my friend..."'] },
    ends: [
      'Ember becomes the class mascot and your best friend. Lunch is always toasty! ★ Good ending ★',
      'Ember stays at school, but keeps a little distance. Class goes on. ~ Neutral ending ~',
      'Ember flies out the window and never comes back. The hallway feels empty. ✖ Bad ending ✖',
    ],
  }],
];

/** What the room looks like, by the mood chosen: background. */
const MOODS: [string, string, string, string][] = [
  ['dusk', 'a purple dusk', '#3a2a5e', '🌆'],
  ['forest', 'a quiet forest', '#16352a', '🌲'],
  ['sunny', 'a sunny morning', '#4f86c6', '☀️'],
  ['rose', 'a rosy evening', '#6b2f4a', '🌹'],
];

/** The three choice buttons: name, middle of it, colour. */
const BUTTONS: [string, number, number, string][] = [
  ['Choice1', W / 2, 470, '#3d5a9e'],
  ['Choice2', W / 2, 522, '#8a4a9e'],
  ['Choice3', W / 2, 574, '#2f8a68'],
];

/** 📖 Starts the story: its nodes read into a table, and the game's own functions (go, tap, pick) the taps and the clock use. */
const STORY_START = [
  '// 📖 The story: its nodes (🌐 script) in a table; vnGo(id) shows a node, vnTap() is a tap on the page, vnPick(i) a choice.',
  'const v = game.vars;',
  'const table = {};',
  "v.script.forEach((s) => { const p = String(s).split('|'); table[p[0]] = p; });",
  "const nm = (String(v.hero || '').trim() || 'Alex').slice(0, 14);",
  "const TYPED = '{speed}' === 'type';",
  "const fmt = (t) => String(t).split('@H').join(nm).split('@O').join(String(v.oname));",
  "v.kind = 0; v.won = 0; v.lost = 0; v.mode = 'line'; v.ending = ''; v.next = ''; v.who = 'N';",
  "v.line = ''; v.full = ''; v.shown = 0; v.spk = ''; v.hint = '';",
  'game.vnGo = function (id) {',
  '  let p = table[id];',
  "  while (p && p[1] === 'G') p = table[Number(v[p[2]]) >= Number(p[3]) ? p[4] : Number(v[p[2]]) >= Number(p[5]) ? p[6] : p[7]];",
  '  if (!p) return;',
  "  v.cur = p[0]; v.ending = ''; v.next = ''; v.c1 = ''; v.c2 = ''; v.c3 = ''; v.chSet = []; v.chNext = [];",
  "  let who = 'N', text = '', instant = !TYPED;",
  "  if (p[1] === 'S') { who = p[2]; text = p[3]; v.next = p[4]; v.mode = 'line'; v.hint = '▼'; }",
  "  else if (p[1] === 'C') {",
  "    who = p[2]; text = p[3]; v.mode = 'choice'; v.hint = ''; instant = true;",
  '    for (let i = 4, n = 1; i + 2 < p.length + 1 && p[i]; i += 3, n++) { v[\'c\' + n] = fmt(p[i]); v.chNext.push(p[i + 1]); v.chSet.push(p[i + 2] || \'\'); }',
  '  }',
  "  else { v.ending = p[2]; who = p[3]; text = p[4]; v.mode = 'line'; v.hint = p[2] === 'neutral' ? '▼ tap to try again' : '▼ tap to finish'; }",
  "  v.who = who;",
  "  v.spk = who === 'H' ? nm : who === 'O' ? String(v.oname) : '📖 Story';",
  '  v.full = fmt(text);',
  '  v.shown = instant ? v.full.length : 0;',
  '  v.line = v.full.slice(0, Math.floor(v.shown));',
  '};',
  'game.vnTap = function () {',
  '  if (game.isOver) return;',
  '  if (v.shown < v.full.length) { v.shown = v.full.length; v.line = v.full; return; }',
  "  if (v.mode === 'choice') return;",
  '  if (v.ending) {',
  "    if (v.ending === 'good') v.won = 1;",
  "    else if (v.ending === 'bad') v.lost = 1;",
  "    else { v.kind = 0; game.vnGo('a1'); }",
  '    return;',
  '  }',
  '  game.vnGo(v.next);',
  '};',
  'game.vnPick = function (i) {',
  "  if (game.isOver || v.mode !== 'choice' || !v.chNext[i]) return;",
  '  const s = v.chSet[i];',
  '  if (s) { v[s] = (Number(v[s]) || 0) + 1; game.message(\'💖 +1\', 0.8); }',
  '  game.vnGo(v.chNext[i]);',
  '};',
  "game.vnGo('a1');",
].join('\n');
/** ⌨️ Each step the typewriter types a few more letters. */
const STORY_STEP = [
  '// ⌨️ The typewriter: a few more letters each step, until the line is whole.',
  'const v = game.vars;',
  'if (typeof v.full === \'string\' && v.shown < v.full.length) {',
  `  v.shown = Math.min(v.full.length, v.shown + game.dt * ${TYPE_SPEED});`,
  '  v.line = v.full.slice(0, Math.floor(v.shown));',
  '}',
].join('\n');
/** 👆 A tap on choice n (0, 1 or 2). */
const pick = (i: number) => `game.vnPick(${i});`;
/** A choice button shows only while a choice is up (the rest of the time it waits out of the room, so a tap on the page is the page's). */
const showButton = (n: number) => [
  `// 📖 Choice ${n}: out of the way until a choice is up and this answer is in it`,
  'if (self.vars.hy === undefined) self.vars.hy = self.y;',
  `self.y = (game.vars.mode === 'choice' && game.vars.c${n}) ? self.vars.hy : -1000;`,
].join('\n');

/** A button: a big box (the node is clear; its panel and its words are drawn over it). */
const button = (name: string, cx: number, cy: number, fill: string, i: number): Op[] => [
  { op: 'node.ensure', name, look: { shape: 'rect', emoji: '', color: '#00000000', w: 390, h: 46 } },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'code', args: { code: pick(i) } },
  { op: 'block.add', node: { name }, event: { type: 'step' }, block: 'code', args: { code: showButton(i + 1) } },
  { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'at', x: 'self.x', y: 'self.y', w: 'self.w', h: 'self.h', fill, alpha: 100, round: 18, border: 3, borderColor: '#ffffff' } },
  { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: `{game.vars.c${i + 1}}`, where: 'at', x: 'self.cx', y: 'self.cy', size: 18, color: '#ffffff', font: 'rounded', align: 'center', valign: 'middle', wrap: 360 } },
  { op: 'copy.ensure', node: { name }, count: 1, at: [roomAt(W, H, cx, cy)] },
];

/** A character: an emoji, dimmed while someone else is speaking. */
const character = (name: string, look: string, who: 'H' | 'O', x: number): Op[] => [
  { op: 'node.ensure', name, look: { emoji: look, w: 110, h: 110 } },
  { op: 'block.add', node: { name }, event: { type: 'step' }, block: 'code', args: {
    code: [
      `// 📖 ${name}: bright while speaking, a little dim otherwise`,
      who === 'O' ? 'if (game.vars.oemo) self.emoji = game.vars.oemo;' : '',
      `self.alpha = game.vars.who === '${who}' ? 1 : game.vars.who === 'N' ? 0.8 : 0.45;`,
    ].filter(Boolean).join('\n'),
  } },
  { op: 'copy.ensure', node: { name }, count: 1, at: [roomAt(W, H, x, 248)] },
];

/** 📖 A visual novel: a story with characters and choices that change how it ends. */
export const vnovelGenre: GenreDef = {
  id: 'vnovel',
  icon: '📖',
  name: 'Visual novel / story',
  what: 'Read a story with characters and make choices that change how it ends.',
  words: 'visual novel story dialogue choices branching narrative interactive fiction text adventure dating sim',
  gameName: 'My Story',
  goal: 'Won by reaching the good ending (be kind at each choice); lost if the story ends badly. A so-so ending lets you try again.',
  questions: [
    { id: 'story', ask: 'What is the story about?', kind: 'choice', default: 'robot', options: STORIES.map(([value, label, icon]) => opt(value, label, icon)) },
    { id: 'hero', ask: 'What is your hero called?', kind: 'text', default: 'Alex' },
    { id: 'face', ask: 'What does your hero look like?', kind: 'choice', default: '🧒', options: looks(['🧒', 'a kid'], ['👧', 'a girl'], ['👦', 'a boy'], ['🧑‍🚀', 'an astronaut'], ['🦊', 'a fox']) },
    { id: 'speed', ask: 'How does the text appear?', kind: 'choice', default: 'type', options: [opt('type', 'typed out letter by letter', '⌨️'), opt('instant', 'all at once', '⚡')] },
    { id: 'mood', ask: 'What is the mood of the room?', kind: 'choice', default: 'dusk', options: MOODS.map(([value, label, , icon]) => opt(value, label, icon)) },
  ],
  assemble: [
    own(`A phone-shaped room (${W} × ${H}) with the story's place, its kindness count and what is said kept as the game’s own`, [
      set('width', W), set('height', H), set('showScore', false),
      { op: 'var.set', name: 'hero', value: '{hero}' },
      { op: 'var.set', name: 'kind', value: 0 },
      { op: 'var.set', name: 'won', value: 0 },
      { op: 'var.set', name: 'lost', value: 0 },
      { op: 'var.set', name: 'mode', value: 'line' },
      { op: 'var.set', name: 'who', value: 'N' },
      { op: 'var.set', name: 'spk', value: '' },
      { op: 'var.set', name: 'line', value: '' },
      { op: 'var.set', name: 'full', value: '' },
      { op: 'var.set', name: 'shown', value: 0 },
      { op: 'var.set', name: 'hint', value: '' },
      { op: 'var.set', name: 'ending', value: '' },
      { op: 'var.set', name: 'next', value: '' },
      { op: 'var.set', name: 'c1', value: '' },
      { op: 'var.set', name: 'c2', value: '' },
      { op: 'var.set', name: 'c3', value: '' },
    ]),
    ...MOODS.map(([value, label, bg]) => own(`The mood: ${label}`, [set('background', bg)], { step: 'mood', is: value })),
    ...STORIES.map(([value, label, , story]) => own(`The story of ${label}: seventeen scenes, three choices, three endings`, [
      { op: 'var.set', name: 'script', value: nodes(story) },
      { op: 'var.set', name: 'oname', value: story.other[1] },
      { op: 'var.set', name: 'oemo', value: story.other[0] },
      { op: 'var.set', name: 'scene', value: story.scene },
    ], { step: 'story', is: value })),
    own('The 📖 story: it shows each line, types it out, and follows your choices', [
      { op: 'node.ensure', name: 'Story', look: { emoji: ' ', w: 4, h: 4 } },
      { op: 'block.add', node: { name: 'Story' }, event: { type: 'create' }, block: 'code', args: { code: STORY_START } },
      { op: 'block.add', node: { name: 'Story' }, event: { type: 'step' }, block: 'code', args: { code: STORY_STEP } },
      { op: 'block.add', node: { name: 'Story' }, event: { type: 'tapScreen' }, block: 'code', args: { code: 'game.vnTap();' } },
      // the ground the characters stand on, the big scene picture, and how kind you have been
      { op: 'block.add', node: { name: 'Story' }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'pin', pin: 'tl', x: 0, y: 300, w: W, h: 300, fill: '#000000', alpha: 28, round: 0, border: 0 } },
      { op: 'block.add', node: { name: 'Story' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.scene}', where: 'pin', pin: 'tc', x: 0, y: 40, size: 80, color: '#ffffff', font: 'rounded' } },
      { op: 'block.add', node: { name: 'Story' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '💖 {game.vars.kind}', where: 'pin', pin: 'tr', x: 14, y: 10, size: 22, color: '#ffd1e8', font: 'rounded' } },
      // the dialogue box: a name tag, the words, and a hint
      { op: 'block.add', node: { name: 'Story' }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'pin', pin: 'tl', x: 10, y: 350, w: 410, h: 240, fill: '#101423', alpha: 90, round: 22, border: 3, borderColor: '#ffffff' } },
      { op: 'block.add', node: { name: 'Story' }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'pin', pin: 'tl', x: 26, y: 332, w: 170, h: 36, fill: '#e8b64a', alpha: 100, round: 14, border: 2, borderColor: '#ffffff' } },
      { op: 'block.add', node: { name: 'Story' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.spk}', where: 'pin', pin: 'tl', x: 38, y: 339, size: 19, color: '#1b1b1b', font: 'rounded', outlineW: 0, wrap: 150 } },
      { op: 'block.add', node: { name: 'Story' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.line}', where: 'pin', pin: 'tl', x: 30, y: 382, size: 21, color: '#ffffff', font: 'rounded', wrap: 372 } },
      { op: 'block.add', node: { name: 'Story' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.hint}', where: 'pin', pin: 'tr', x: 28, y: 556, size: 19, color: '#ffe38a', font: 'rounded' } },
      { op: 'copy.ensure', node: { name: 'Story' }, count: 1, at: [roomAt(W, H, W / 2, 20)] },
    ]),
    own('You on the left, the other character on the right', [
      ...character('Hero', '{face}', 'H', 100),
      ...character('Other', ' ', 'O', 330),
    ]),
    own('Big answers to tap at each choice', BUTTONS.flatMap(([name, cx, cy, fill], i) => button(name, cx, cy, fill, i))),
    own('Won at the good ending; lost at the bad one', [
      rules({
        win: [{ kind: 'var', name: 'won', value: 1 }],
        lose: [{ kind: 'var', name: 'lost', value: 1 }],
        showGoal: false,
        winText: '📖 Happily ever after!',
        loseText: '💔 A sad ending...',
      }),
    ]),
  ],
};
