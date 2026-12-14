// create/genres/rhythm.ts
// ------------------------------------------------------------
// 🎵 RHYTHM / MUSIC, AS DATA: notes fall down 3 or 4 lanes toward a hit line; big coloured pads sit under it. Tap a pad
// when a note in its lane is on the line: close is PERFECT, a little wider is GOOD, and either builds a combo (a higher
// multiplier every 10). A note that slides past the line unhit is a MISS: the combo is lost and so is a bit of energy
// (❤️ lives); every 10 in a row wins one back. Play the whole song and hit at least PASS % of its notes to win; run out
// of energy (or finish under the pass mark) to lose.
//
// The "song" is DATA below (SONGS): a pattern string, one character a half beat -- a lane number is a note, a dot is
// a rest. The tempo question gives the BPM, and the notes fall at a speed tied to it: a note takes four beats to fall
// from the top to the line, so a faster song falls faster. No audio files. All of it lives on one Conductor node and
// on game.vars; the notes are a list there (not nodes) and are drawn by the conductor each frame.
// A phone-friendly portrait room, 430 x 600. GAME TUNING throughout.
// ------------------------------------------------------------
import type { GenreDef } from '../genreKit';
import { own, opt, set, rules, roomAt } from '../genreKit';
import type { Op } from '../../ops/types';
import { filledNumber } from '../../workflows/engine';

/** The room, a phone held upright; the hit line; the pads under it. */
const W = 430;
const H = 600;
const HITY = 470;
const PAD_Y = 548;
const PAD_H = 84;
/** How close to the beat a tap is, in seconds either way: PERFECT, and GOOD (wider). */
const PERFECT = 0.07;
const GOOD = 0.16;
/** The share of the song's notes that must be hit to win (%). */
const PASS = 60;
/** The multiplier grows by one every this many in a row, up to MULT_MAX. */
const COMBO_STEP = 10;
const MULT_MAX = 4;
/** Points for a PERFECT and for a GOOD (times the multiplier). */
const POINTS: [number, number] = [100, 50];
/** Each lane's colour and picture. */
const LANE_COLOURS = ['#e8465f', '#3d8be8', '#3fbf6f', '#f2b134'];
const LANE_ICONS = ['🥁', '🎸', '🎹', '🎺'];

/** A pattern of quarter notes (one note every two half beats) from a string of lanes. */
const quarters = (s: string) => s.split('').map((c) => `${c}.`).join('');
/** Songs: id, how it is offered, its emoji, its pattern (a lane number is a note; a dot is a half beat of rest). */
const SONGS: [string, string, string, string][] = [
  // Twinkle, twinkle, little star: 42 notes, a long one at the end of each line
  ['twinkle', 'Twinkle Twinkle (easy)', '⭐', [
    quarters('0022332') + '..', quarters('2211110') + '..', quarters('2222111') + '..',
    quarters('2222111') + '..', quarters('0022332') + '..', quarters('2211110') + '..',
  ].join('')],
  // a pop beat: eight half beats to a bar, a few syncopated notes: 50 notes
  ['pop', 'Pop beat', '🎤', [
    '0.1.0.2.', '3.2.1.0.', '01.12.23', '3.3.2.1.', '0.12.30.', '12.01.23', '3.21.0.1', '23.12.0.', '0123.321', '0.1.2.3.',
  ].join('')],
  // a fast dance: runs up and down the lanes: 56 notes
  ['dance', 'Fast dance', '💃', [
    '01230123', '32103210', '0102.3.2', '1.31.20.', '01230321', '3231.0.1', '0123.321', '01230123',
  ].join('')],
];
/** Tempos: id, how it is offered, beats a minute. */
const TEMPOS: [string, string, number][] = [
  ['slow', 'slow (relaxed)', 80],
  ['normal', 'normal', 105],
  ['fast', 'fast (a challenge)', 130],
];
/** What the room looks like, by the look chosen: id, how it's offered, emoji, background. */
const LOOKS: [string, string, string, string][] = [
  ['neon', 'neon night', '🌃', '#14102b'],
  ['ocean', 'deep ocean', '🌊', '#0c2f4a'],
  ['sunset', 'sunset', '🌇', '#3b1a2e'],
  ['forest', 'a forest', '🌲', '#12301f'],
];

/** 🎵 Starts the song: the notes made from the pattern (a list on game.vars: lane, time to hit, state), and the tap handler the pads use. */
const START = [
  '// 🎵 THE SONG: each note is { l: lane, T: the second it reaches the line, s: 0 waiting / 1 hit / 2 missed }.',
  '// A note takes four beats to fall from the top to the line, so a faster song falls faster.',
  'const v = game.vars;',
  'const LANES = Math.max(3, Math.min(4, Number(v.lanes) || 4)), BPM = Number(v.bpm) || 100;',
  'const beat = 60 / BPM;',
  'v.lead = 4 * beat; v.speed = ' + HITY + ' / v.lead;',
  'const start = v.lead + 0.8;',
  "const pat = String(v.song || '');",
  'v.notes = [];',
  "for (let i = 0; i < pat.length; i++) { const c = pat[i]; if (c >= '0' && c <= '3') v.notes.push({ l: Number(c) % LANES, T: start + i * beat / 2, s: 0 }); }",
  'v.total = v.notes.length;',
  'v.end = (v.notes.length ? v.notes[v.notes.length - 1].T : start) + 0.6;',
  'v.t = 0; v.hits = 0; v.miss = 0; v.perfect = 0; v.good = 0; v.combo = 0; v.best = 0; v.mult = 1; v.acc = 100; v.score = 0;',
  "v.won = 0; v.lost = 0; v.comboText = ''; v.grade = 'GET READY'; v.gradeT = 1.8;",
  'v.fl0 = 0; v.fl1 = 0; v.fl2 = 0; v.fl3 = 0;',
  'v.maxEnergy = game.lives;',
  '// 👆 A tap on the pad of lane l: the nearest waiting note in that lane, if it is close enough to the line.',
  'game.rhTap = function (l) {',
  '  if (game.isOver || v.won || v.lost) return;',
  "  v['fl' + l] = 0.14;",
  '  let best = null, bd = 1e9;',
  '  for (const n of v.notes) { if (n.s === 0 && n.l === l) { const d = Math.abs(n.T - v.t); if (d < bd) { bd = d; best = n; } } }',
  '  if (!best || bd > ' + GOOD + ') return;   // a stray tap: nothing happens',
  '  best.s = 1; v.hits += 1; v.combo += 1; v.best = Math.max(v.best, v.combo);',
  '  const perfect = bd <= ' + PERFECT + ';',
  '  if (perfect) v.perfect += 1; else v.good += 1;',
  '  const mult = 1 + Math.min(' + (MULT_MAX - 1) + ', Math.floor(v.combo / ' + COMBO_STEP + '));',
  `  game.score += (perfect ? ${POINTS[0]} : ${POINTS[1]}) * mult;`,
  "  v.grade = perfect ? 'PERFECT!' : 'GOOD'; v.gradeT = 0.45;",
  '  game.burst(\'sparks\', (l + 0.5) * ' + W + ' / LANES, ' + HITY + ');',
  '  if (v.combo % ' + COMBO_STEP + ' === 0) {',
  '    if (game.lives < v.maxEnergy) game.lives += 1;',
  "    game.message('🔥 ' + v.combo + ' in a row!', 0.9);",
  '  }',
  '};',
].join('\n');

/** ⏱ Each frame: the song's clock runs, notes that slid past are misses, the numbers on screen are kept, and the end is judged. */
const STEP = [
  '// ⏱ THE CLOCK: a note unhit more than the GOOD window after its time is a MISS (combo gone, a bit of energy gone).',
  'const v = game.vars;',
  'if (game.isOver || v.won || v.lost) return;',
  'const dt = game.dt;',
  'v.t += dt;',
  "for (let i = 0; i < 4; i++) v['fl' + i] = Math.max(0, (v['fl' + i] || 0) - dt);",
  "v.gradeT -= dt; if (v.gradeT <= 0) v.grade = '';",
  'for (const n of v.notes) {',
  '  if (n.s === 0 && v.t - n.T > ' + GOOD + ') { n.s = 2; v.miss += 1; v.combo = 0; game.lives -= 1; v.grade = \'MISS\'; v.gradeT = 0.5; }',
  '}',
  'v.score = Math.floor(game.score);',
  'v.mult = 1 + Math.min(' + (MULT_MAX - 1) + ', Math.floor(v.combo / ' + COMBO_STEP + '));',
  'const done = v.hits + v.miss;',
  'v.acc = done ? Math.round(100 * v.hits / done) : 100;',
  "v.comboText = v.combo > 1 ? v.combo + ' combo   x' + v.mult : '';",
  '// the song is over: enough of it hit wins, too little loses',
  'if (v.t >= v.end && !game.isOver) {',
  '  const pct = Math.round(100 * v.hits / Math.max(1, v.total));',
  '  v.acc = pct;',
  '  if (pct >= ' + PASS + ') { v.won = 1; game.message(\'🎵 Song cleared! \' + pct + \'% of the notes\', 2.5); }',
  '  else { v.lost = 1; game.message(\'Only \' + pct + \'% of the notes. You need ' + PASS + '%\', 2.5); }',
  '}',
].join('\n');

/** 🖌 The lanes, the hit line and the falling notes, drawn in the room under the pads each frame. */
const DRAW = [
  '// 🖌 THE HIGHWAY: lane stripes, the hit line, and each note where its time says it is (the line at its time).',
  'const v = game.vars;',
  'const L = Math.max(3, Math.min(4, Number(v.lanes) || 4)), LW = ' + W + ' / L, R = 31;',
  `const cols = ${JSON.stringify(LANE_COLOURS)}, icons = ${JSON.stringify(LANE_ICONS)};`,
  'for (let i = 0; i < L; i++) {',
  "  draw.rect(i * LW, 0, LW, " + H + ", i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.18)');",
  "  if ((v['fl' + i] || 0) > 0) draw.rect(i * LW, " + (HITY - 120) + ", LW, 150, 'rgba(255,255,255,0.14)');",
  "  if (i > 0) draw.line(i * LW, 0, i * LW, " + H + ", 'rgba(255,255,255,0.18)', 2);",
  '}',
  "draw.rect(0, " + (HITY - 2) + ", " + W + ", 4, 'rgba(255,255,255,0.85)');",
  'for (let i = 0; i < L; i++) draw.circle((i + 0.5) * LW, ' + HITY + ', R + 2, cols[i], false);',
  'for (const n of v.notes || []) {',
  '  if (n.s === 1) continue;',
  '  const y = ' + HITY + ' - (n.T - v.t) * v.speed;',
  '  if (y < -R || y > ' + (H + 40) + ') continue;',
  '  const x = (n.l + 0.5) * LW;',
  '  if (n.s === 2) { draw.alpha = 0.35; draw.circle(x, y, R, \'#888\', true); draw.alpha = 1; continue; }',
  '  draw.circle(x, y, R, cols[n.l], true);',
  "  draw.circle(x, y, R, '#ffffff', false);",
  '  draw.icon(icons[n.l], x, y, 30);',
  '}',
].join('\n');

/** The song's progress, a thin line across the very top. */
const PROGRESS = [
  "const v = game.vars;",
  "draw.rect(0, 0, " + W + " * Math.max(0, Math.min(1, v.t / Math.max(1, v.end))), 5, '#ffe38a');",
].join('\n');

/** 👆 A pad: a big coloured square at the bottom of its lane; a tap on it is a tap on that lane. */
const pad = (i: number, lanes: number): Op[] => {
  const name = `Pad${i + 1}`;
  const LW = W / lanes;
  return [
    { op: 'node.ensure', name, look: { shape: 'rect', emoji: '', color: '#00000000', w: Math.round(LW - 10), h: PAD_H } },
    { op: 'block.add', node: { name }, event: { type: 'tapSelf' }, block: 'code', args: { code: `game.rhTap(${i});` } },
    { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'at', x: 'self.x', y: 'self.y', w: 'self.w', h: 'self.h', fill: LANE_COLOURS[i], alpha: `game.vars.fl${i} > 0 ? 100 : 62`, round: 20, border: 4, borderColor: '#ffffff' } },
    { op: 'block.add', node: { name }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: LANE_ICONS[i], where: 'at', x: 'self.cx', y: 'self.cy', size: 38, color: '#ffffff', font: 'rounded', align: 'center', valign: 'middle' } },
    { op: 'copy.ensure', node: { name }, count: 1, at: [roomAt(W, H, (i + 0.5) * LW, PAD_Y)] },
  ];
};

/** 🎵 A rhythm game: tap the pads as the notes reach the line; hit enough of the song to win. */
export const rhythmGenre: GenreDef = {
  id: 'rhythm',
  icon: '🎵',
  name: 'Rhythm / music',
  what: 'Notes fall down the lanes: tap each pad as its note reaches the line, in time with the beat. Build a combo, keep your energy up and clear the song.',
  words: 'rhythm music beat notes tap timing guitar hero tiles piano dance song',
  gameName: 'My Rhythm Game',
  goal: `Won by playing the whole song and hitting at least ${PASS}% of its notes; lost when the energy runs out (every missed note costs one) or the song ends under ${PASS}%.`,
  questions: [
    { id: 'song', ask: 'Which song?', kind: 'choice', default: 'twinkle', options: SONGS.map(([value, label, icon]) => opt(value, label, icon)) },
    { id: 'tempo', ask: 'How fast is the beat?', kind: 'choice', default: 'normal', options: TEMPOS.map(([value, label]) => opt(value, label)) },
    { id: 'lanes', ask: 'How many lanes?', kind: 'choice', default: '4', options: [opt('3', '3 lanes (easier)'), opt('4', '4 lanes')] },
    { id: 'lives', ask: 'How much energy? (each missed note takes one)', kind: 'number', default: 5, min: 1, max: 10 },
    { id: 'look', ask: 'What does it look like?', kind: 'choice', default: 'neon', options: LOOKS.map(([value, label, icon]) => opt(value, label, icon)) },
  ],
  assemble: [
    own(`A phone-shaped room (${W} × ${H}) with the song’s score, combo and accuracy kept as the game’s own`, [
      set('width', W), set('height', H), set('showScore', false), set('lives', filledNumber('{lives}')),
      { op: 'var.set', name: 'lanes', value: '{lanes}' },
      { op: 'var.set', name: 'bpm', value: 100 },
      { op: 'var.set', name: 'song', value: '' },
      { op: 'var.set', name: 'score', value: 0 },
      { op: 'var.set', name: 'acc', value: 100 },
      { op: 'var.set', name: 'comboText', value: '' },
      { op: 'var.set', name: 'grade', value: '' },
      { op: 'var.set', name: 'won', value: 0 },
      { op: 'var.set', name: 'lost', value: 0 },
      { op: 'var.set', name: 'fl0', value: 0 },
      { op: 'var.set', name: 'fl1', value: 0 },
      { op: 'var.set', name: 'fl2', value: 0 },
      { op: 'var.set', name: 'fl3', value: 0 },
    ]),
    ...LOOKS.map(([value, label, , bg]) => own(`The look: ${label}`, [set('background', bg)], { step: 'look', is: value })),
    ...SONGS.map(([value, label, , pattern]) => own(`The song: ${label}`, [{ op: 'var.set', name: 'song', value: pattern }], { step: 'song', is: value })),
    ...TEMPOS.map(([value, label, bpm]) => own(`A ${label} beat (${bpm} a minute)`, [{ op: 'var.set', name: 'bpm', value: bpm }], { step: 'tempo', is: value })),
    own('The 🎵 conductor: it makes the notes from the song, keeps time, and draws the lanes, the notes and how you are doing', [
      { op: 'node.ensure', name: 'Conductor', look: { emoji: ' ', w: 4, h: 4 } },
      { op: 'block.add', node: { name: 'Conductor' }, event: { type: 'create' }, block: 'code', args: { code: START } },
      { op: 'block.add', node: { name: 'Conductor' }, event: { type: 'step' }, block: 'code', args: { code: STEP } },
      { op: 'block.add', node: { name: 'Conductor' }, event: { type: 'drawUnder' }, block: 'code', args: { code: DRAW } },
      { op: 'block.add', node: { name: 'Conductor' }, event: { type: 'drawGui' }, block: 'drawPanel', args: { where: 'pin', pin: 'tl', x: 0, y: 0, w: W, h: 96, fill: '#000000', alpha: 40, round: 0, border: 0 } },
      { op: 'block.add', node: { name: 'Conductor' }, event: { type: 'drawGui' }, block: 'code', args: { code: PROGRESS } },
      { op: 'block.add', node: { name: 'Conductor' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '⭐ {game.vars.score}', where: 'pin', pin: 'tr', x: 12, y: 8, size: 22, color: '#ffffff', font: 'rounded', align: 'right' } },
      { op: 'block.add', node: { name: 'Conductor' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.comboText}', where: 'pin', pin: 'tc', x: 0, y: 38, size: 22, color: '#ffe38a', font: 'rounded' } },
      { op: 'block.add', node: { name: 'Conductor' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: `🎯 Accuracy {game.vars.acc}%   (need ${PASS}%)`, where: 'pin', pin: 'tc', x: 0, y: 68, size: 17, color: '#cfd8ff', font: 'rounded' } },
      { op: 'block.add', node: { name: 'Conductor' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.grade}', where: 'pin', pin: 'tc', x: 0, y: 380, size: 44, color: '#ffe38a', font: 'rounded' } },
      { op: 'copy.ensure', node: { name: 'Conductor' }, count: 1, at: [roomAt(W, H, 10, 10)] },
    ]),
    own('Four big coloured pads under the line: tap one as its note arrives', [0, 1, 2, 3].flatMap((i) => pad(i, 4)), { step: 'lanes', is: '4' }),
    own('Three big coloured pads under the line: tap one as its note arrives', [0, 1, 2].flatMap((i) => pad(i, 3)), { step: 'lanes', is: '3' }),
    own(`Won by playing the song and hitting ${PASS}% of its notes; lost when the energy runs out`, [
      rules({
        win: [{ kind: 'var', name: 'won', value: 1 }],
        lose: [{ kind: 'lives' }, { kind: 'var', name: 'lost', value: 1 }],
        showGoal: false,
        winText: '🎵 Song cleared!',
        loseText: '💔 The song got away from you',
      }),
    ]),
  ],
};
