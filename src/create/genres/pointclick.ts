// create/genres/pointclick.ts
// ------------------------------------------------------------
// 🔑 ESCAPE ROOM / POINT-AND-CLICK, AS DATA: one room with five things to tap (a drawer, a painting, a shelf, a chest and
// a door), drawn as emoji, and a bag of up to four slots at the bottom. Tap a thing to look at it (or to pick something up);
// tap an item in the bag to pick it (it is lit), then tap a thing to USE it. A short chain (2 to 4 locks) leads to the door:
//   2 locks: shelf -> tool; drawer(tool) -> note (the 3-digit code); door(note)
//   3 locks: shelf -> tool; drawer(tool) -> key; chest(key) -> note; door(note)
//   4 locks: shelf -> tool; drawer(tool) -> key; chest(key) -> lever; painting(lever) -> note; door(note)
// Opening the door wins; the clock (minutes; 0 means "no rush": ten hours) running out loses. A 💡 hint says what to do next
// (how many hints you get is a question). State lives on game.vars (sel, opened, hintsUsed, timeLeft, escaped, i1..i4 / s1..s4
// the bag's item ids and emoji); the game's own functions (game.pcTap, game.pcSlot, game.pcHint) are made in the first step.
// A phone-friendly portrait room, 430 x 600. GAME TUNING throughout.
// ------------------------------------------------------------
import type { GenreDef } from '../genreKit';
import { own, opt, set, rules, roomAt } from '../genreKit';
import type { Op } from '../../ops/types';

/** The room, a phone held upright. */
const W = 430;
const H = 600;
/** Ten hours in seconds: what "0 minutes" means (no real limit, but the lose rule still exists). */
const LONG = 36000;

/** A theme: its background, how each thing and item looks and is called, and a few words of its own. */
interface Theme {
  bg: string;
  obj: Record<'Drawer' | 'Painting' | 'Shelf' | 'Chest' | 'Door', [string, string]>;
  item: Record<'tool' | 'key' | 'lever' | 'note', [string, string]>;
  /** The door once open. */
  out: string;
  intro: string;
  shelfFind: string;
  shelfDone: string;
  /** What the painting and the chest say when they are not part of the chain. */
  decor: { Painting: string; Chest: string };
}
const THEMES: [string, string, string, Theme][] = [
  ['study', 'a study', '📚', {
    bg: '#3b2a1e',
    obj: { Drawer: ['🗄️', 'desk drawer'], Painting: ['🖼️', 'old portrait'], Shelf: ['📚', 'bookshelf'], Chest: ['🧳', 'trunk'], Door: ['🚪', 'locked door'] },
    item: { tool: ['🔨', 'hammer'], key: ['🔑', 'brass key'], lever: ['🔘', 'brass knob'], note: ['📝', 'note'] },
    out: '🌄',
    intro: 'You are locked in the study! Tap things to look around.',
    shelfFind: 'Behind some books you find a hammer!',
    shelfDone: 'Just dusty old books.',
    decor: { Painting: 'The portrait’s eyes seem to follow you. Nothing else.', Chest: 'The trunk is empty, just a musty smell.' },
  }],
  ['cellar', 'a cellar', '🍷', {
    bg: '#1d2a2b',
    obj: { Drawer: ['📦', 'wooden crate'], Painting: ['🕯️', 'candle niche'], Shelf: ['🍷', 'wine rack'], Chest: ['🛢️', 'old barrel'], Door: ['🚪', 'cellar door'] },
    item: { tool: ['🪓', 'hatchet'], key: ['🗝️', 'rusty key'], lever: ['⚙️', 'valve wheel'], note: ['📜', 'scroll'] },
    out: '🌙',
    intro: 'You are stuck in a damp cellar! Tap things to look around.',
    shelfFind: 'Behind the bottles you find a hatchet!',
    shelfDone: 'Only dusty bottles.',
    decor: { Painting: 'The candle flickers. Nothing else here.', Chest: 'The barrel is empty and smells of old wine.' },
  }],
  ['ship', 'a spaceship', '🚀', {
    bg: '#0d1430',
    obj: { Drawer: ['🗃️', 'supply locker'], Painting: ['🖥️', 'wall monitor'], Shelf: ['🧰', 'tool rack'], Chest: ['🧊', 'cryo case'], Door: ['🚪', 'airlock'] },
    item: { tool: ['🔧', 'pry bar'], key: ['💳', 'keycard'], lever: ['🔋', 'power cell'], note: ['📟', 'data pad'] },
    out: '🌌',
    intro: 'The airlock is sealed! Tap things to look around.',
    shelfFind: 'On the rack you find a pry bar!',
    shelfDone: 'Nothing else useful on the rack.',
    decor: { Painting: 'The monitor only shows static. Nothing else.', Chest: 'The cryo case is empty and cold.' },
  }],
];

/** The chain for each number of locks: [thing, item it needs, what it gives]. */
const CHAINS = {
  2: [['Drawer', 'tool', 'note'], ['Door', 'note', 'exit']],
  3: [['Drawer', 'tool', 'key'], ['Chest', 'key', 'note'], ['Door', 'note', 'exit']],
  4: [['Drawer', 'tool', 'key'], ['Chest', 'key', 'lever'], ['Painting', 'lever', 'note'], ['Door', 'note', 'exit']],
};
/** The five things: name, middle of it. */
const THINGS: [string, number, number][] = [
  ['Painting', 110, 195], ['Shelf', 320, 195], ['Drawer', 110, 325], ['Chest', 320, 325], ['Door', W / 2, 425],
];
/** The four bag slots (middle x) and their row. */
const SLOT_Y = 553;
const SLOTS = [150, 220, 290, 360];

/** 🔑 Every step: set the room up once (theme, code, clock), then run the clock. Holds the game's own functions. */
const PC_STEP = [
  '// 🔑 Escape room: the first step sets everything up (its themes, chain and the three functions the taps use); after that this just runs the clock.',
  'const v = game.vars;',
  'if (!v.pcReady) {',
  '  v.pcReady = 1;',
  `  const TH = ${JSON.stringify(Object.fromEntries(THEMES.map(([id, , , t]) => [id, t])))};`,
  `  const CH = ${JSON.stringify(CHAINS)};`,
  "  const th = TH['{theme}'] || TH.study, chain = CH[Number('{locks}')] || CH[3];",
  "  const HINTS = '{hints}', MINS = Number('{mins}');",
  `  v.timeLeft = MINS > 0 ? MINS * 60 : ${LONG};`,
  "  v.hintsLeft = HINTS === 'none' ? 0 : HINTS === 'few' ? 3 : 99;",
  "  v.hintLabel = HINTS === 'none' ? '💡 none' : HINTS === 'few' ? '💡 Hint (3)' : '💡 Hint';",
  '  v.code = 100 + irandom(0, 899);',
  "  v.sel = 0; v.opened = 0; v.hintsUsed = 0; v.gotTool = 0; v.escaped = 0; v.msg = th.intro;",
  '  game.pcInv = [];',
  '  const ob = (n) => th.obj[n][1], it = (n) => th.item[n][1];',
  '  for (const n of Object.keys(th.obj)) { const o = game.all(n)[0]; if (o) o.emoji = th.obj[n][0]; v["n" + n] = th.obj[n][1]; }',
  '  const show = () => { for (let i = 1; i <= 4; i++) { const k = game.pcInv[i - 1]; v["i" + i] = k || ""; v["s" + i] = k ? th.item[k][0] : ""; } };',
  '  const give = (k) => { game.pcInv.push(k); show(); };',
  '  const say = (t) => { v.msg = t; };',
  '  // 👆 A tap on a thing: look at it, pick something up, or use the item that is picked from the bag.',
  '  game.pcTap = function (name) {',
  '    if (game.isOver) return;',
  '    const sel = v.sel > 0 ? game.pcInv[v.sel - 1] : "";',
  "    if (name === 'Shelf') {",
  "      if (!v.gotTool) { v.gotTool = 1; give('tool'); say(th.shelfFind); } else say(th.shelfDone);",
  '      return;',
  '    }',
  '    const idx = chain.findIndex((s) => s[0] === name);',
  '    if (idx < 0) { say(th.decor[name] || "Nothing here."); return; }',
  '    if (idx < v.opened) { say("The " + ob(name) + " is already open."); return; }',
  '    const s = chain[idx];',
  "    if (!sel) { say(name === 'Door' ? 'The ' + ob(name) + ' has a 3-digit code lock. It needs a code.' : 'The ' + ob(name) + ' is locked. You need to use something on it.'); return; }",
  '    if (idx === v.opened && sel === s[1]) {',
  '      game.pcInv.splice(v.sel - 1, 1); v.sel = 0; v.opened += 1; show();',
  "      game.burst('sparks', game.width / 2, 300);",
  "      v['n' + name] = ob(name) + ' ✓';",
  "      if (s[2] === 'exit') { v.escaped = 1; const d = game.all('Door')[0]; if (d) d.emoji = th.out; say('You enter ' + v.code + '. Click! The door swings open. You escaped!'); }",
  "      else { give(s[2]); say('You use the ' + it(s[1]) + ' on the ' + ob(name) + '. You get the ' + it(s[2]) + '!' + (s[2] === 'note' ? ' It reads: ' + v.code : '')); }",
  '    } else say("That does not work on the " + ob(name) + ".");',
  '  };',
  '  // 🎒 A tap on a bag slot: pick the item (lit), or put it back; a note is read.',
  '  game.pcSlot = function (n) {',
  '    if (game.isOver) return;',
  '    const k = game.pcInv[n - 1];',
  '    if (!k) { v.sel = 0; return; }',
  '    v.sel = v.sel === n ? 0 : n;',
  "    if (v.sel) say('You hold the ' + it(k) + '.' + (k === 'note' ? ' It reads: ' + v.code : ''));",
  '  };',
  '  // 💡 A hint for the next step (counted; none left says so).',
  '  game.pcHint = function () {',
  '    if (game.isOver) return;',
  "    if (v.hintsLeft <= 0) { say(HINTS === 'none' ? 'This room gives no hints.' : 'No hints left!'); return; }",
  '    v.hintsLeft -= 1; v.hintsUsed += 1;',
  "    if (HINTS === 'few') v.hintLabel = v.hintsLeft > 0 ? '💡 Hint (' + v.hintsLeft + ')' : '💡 none left';",
  '    const s = chain[v.opened];',
  "    if (!v.gotTool) say('💡 Look at the ' + ob('Shelf') + ' for something useful.');",
  "    else if (game.pcInv.indexOf(s[1]) < 0) say('💡 You need the ' + it(s[1]) + ' first.');",
  "    else say('💡 Pick the ' + it(s[1]) + ' in your bag, then tap the ' + ob(s[0]) + '.');",
  '  };',
  '}',
  '// ⏱ the clock (0 minutes: ten hours, shown as no rush)',
  'if (game.isOver) return;',
  'v.timeLeft -= game.dt;',
  "const t = Math.max(0, Math.ceil(v.timeLeft)); v.clock = Number('{mins}') > 0 ? '⏱ ' + Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2) : '⏱ no rush';",
].join('\n');

/** 🎒 A bag slot draws itself: a box, lit when its item is the one picked, and the item's emoji. */
const slotDraw = (n: number) => [
  'if (!game.pcInv) return;',
  `const v = game.vars, on = v.sel === ${n}, e = v.s${n};`,
  "draw.panel(self.x, self.y, self.w, self.h, { fill: on ? '#6b5a1e' : '#000000aa', round: 14, borderW: on ? 4 : 2, border: on ? '#ffe38a' : '#ffffff88', image: '', slice: 0 });",
  "if (e) draw.text(e, self.cx, self.cy, { size: 34, colour: '#ffffff', font: 'system', bold: false, italic: false, align: 'center', valign: 'middle', outline: '', outlineW: 0, shadow: '', wrap: 0, angle: 0 });",
].join('\n');

/** A thing to tap: its emoji, its name under it, a tap that calls the game's function. */
const thing = (name: string, cx: number, cy: number): Op[] => [
  { op: 'node.ensure', name, look: { emoji: THEMES[0][3].obj[name as 'Drawer'][0], w: name === 'Door' ? 90 : 80, h: name === 'Door' ? 110 : 80 } },
  { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'code', args: { code: `if (game.pcTap) game.pcTap('${name}');` } },
  { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: `{game.vars.n${name}}`, where: 'at', x: 'self.cx', y: 'self.y + self.h + 3', size: 15, color: '#ffffff', font: 'rounded', align: 'center', valign: 'top', wrap: 150 } },
  { op: 'copy.ensure', node: { name }, count: 1, at: [roomAt(W, H, cx, cy)] },
];
/** A bag slot. */
const slot = (n: number, cx: number): Op[] => [
  { op: 'node.ensure', name: `Slot${n}`, look: { shape: 'rect', emoji: '', color: '#00000000', w: 60, h: 60 } },
  { op: 'block.add', node: { name: `Slot${n}` }, event: { type: 'tapSelf' }, block: 'code', args: { code: `if (game.pcSlot) game.pcSlot(${n});` } },
  { op: 'block.add', node: { name: `Slot${n}` }, event: { type: 'drawGui' }, block: 'code', args: { code: slotDraw(n) } },
  { op: 'copy.ensure', node: { name: `Slot${n}` }, count: 1, at: [roomAt(W, H, cx, SLOT_Y)] },
];

/** 🔑 An escape room: find things, use them on locks, open the door before the time runs out. */
export const pointclickGenre: GenreDef = {
  id: 'pointclick',
  icon: '🔑',
  name: 'Escape room / point-and-click',
  what: 'Tap things to find items, use them on locked things, and escape the room.',
  words: 'escape room point click puzzle inventory key lock door item hidden object mystery adventure',
  gameName: 'My Escape Room',
  goal: 'Won by opening the door (find the items and use them in order); lost when the time runs out.',
  questions: [
    { id: 'theme', ask: 'Where are you locked in?', kind: 'choice', default: 'study', options: THEMES.map(([value, label, icon]) => opt(value, label, icon)) },
    { id: 'hints', ask: 'How many hints do you get?', kind: 'choice', default: 'few', options: [opt('lots', 'lots of hints', '💡'), opt('few', 'a few hints', '🔦'), opt('none', 'no hints', '🚫')] },
    { id: 'mins', ask: 'How many minutes do you have? (0: no real limit)', kind: 'number', default: 5, min: 0, max: 10 },
    { id: 'locks', ask: 'How many locks to open? (the door counts as one)', kind: 'number', default: 3, min: 2, max: 4 },
  ],
  assemble: [
    own(`A phone-shaped room (${W} × ${H}) with a clock, a bag and the steps so far kept as the game’s own`, [
      set('width', W), set('height', H), set('showScore', false),
      { op: 'var.set', name: 'pcReady', value: 0 },
      { op: 'var.set', name: 'timeLeft', value: LONG },
      { op: 'var.set', name: 'escaped', value: 0 },
      { op: 'var.set', name: 'opened', value: 0 },
      { op: 'var.set', name: 'hintsUsed', value: 0 },
      { op: 'var.set', name: 'hintsLeft', value: 0 },
      { op: 'var.set', name: 'hintLabel', value: '' },
      { op: 'var.set', name: 'sel', value: 0 },
      { op: 'var.set', name: 'gotTool', value: 0 },
      { op: 'var.set', name: 'code', value: 0 },
      { op: 'var.set', name: 'msg', value: '' },
      { op: 'var.set', name: 'clock', value: '' },
      ...[1, 2, 3, 4].flatMap((n): Op[] => [{ op: 'var.set', name: `i${n}`, value: '' }, { op: 'var.set', name: `s${n}`, value: '' }]),
      ...THINGS.map(([name]): Op => ({ op: 'var.set', name: `n${name}`, value: '' })),
    ]),
    ...THEMES.map(([value, label, , t]) => own(`The look: ${label}`, [set('background', t.bg)], { step: 'theme', is: value })),
    own('The 🔑 room: it keeps the clock, the code and what you do, and says how it’s going', [
      { op: 'node.ensure', name: 'Room', look: { emoji: ' ', w: 4, h: 4 } },
      { op: 'block.add', node: { name: 'Room' }, event: { type: 'step' }, block: 'code', args: { code: PC_STEP } },
      { op: 'block.add', node: { name: 'Room' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.clock}    🔓 {game.vars.opened} / {locks}    💡 {game.vars.hintsUsed}', where: 'pin', pin: 'tc', x: 0, y: 22, size: 20, color: '#ffffff', font: 'rounded' } },
      { op: 'block.add', node: { name: 'Room' }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'pin', pin: 'tl', x: 15, y: 54, w: 400, h: 78, fill: '#000000', alpha: 40, round: 18, border: 0 } },
      { op: 'block.add', node: { name: 'Room' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.msg}', where: 'pin', pin: 'tc', x: 0, y: 66, size: 18, color: '#ffe38a', font: 'rounded', wrap: 370 } },
      { op: 'copy.ensure', node: { name: 'Room' }, count: 1, at: [roomAt(W, H, W / 2, 590)] },
    ]),
    own('Five things to tap: a painting, a shelf, a drawer, a chest and the door', THINGS.flatMap(([name, cx, cy]) => thing(name, cx, cy))),
    own('A bag with four slots (tap one to pick the item; tap a thing to use it) and a 💡 hint button', [
      ...SLOTS.flatMap((cx, i) => slot(i + 1, cx)),
      { op: 'node.ensure', name: 'Hint', look: { shape: 'rect', emoji: '', color: '#00000000', w: 100, h: 50 } },
      { op: 'block.add', node: { name: 'Hint' }, event: { type: 'tapSelf' }, block: 'code', args: { code: 'if (game.pcHint) game.pcHint();' } },
      { op: 'block.add', node: { name: 'Hint' }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'at', x: 'self.x', y: 'self.y', w: 'self.w', h: 'self.h', fill: '#3d5a9e', alpha: 100, round: 16, border: 2, borderColor: '#ffffff' } },
      { op: 'block.add', node: { name: 'Hint' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.hintLabel}', where: 'at', x: 'self.cx', y: 'self.cy', size: 16, color: '#ffffff', font: 'rounded', align: 'center', valign: 'middle', wrap: 92 } },
      { op: 'copy.ensure', node: { name: 'Hint' }, count: 1, at: [roomAt(W, H, 58, SLOT_Y)] },
    ]),
    own('Won when the door is open; lost when the time runs out', [
      rules({
        win: [{ kind: 'var', name: 'escaped', value: 1 }],
        lose: [{ kind: 'var', name: 'timeLeft', value: 0, below: true }],
        showGoal: false,
        winText: '🚪 You escaped!',
        loseText: '⏱ Time is up!',
      }),
    ]),
  ],
};
