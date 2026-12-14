// create/genres/racing.ts
// ------------------------------------------------------------
// 🏎️ RACING: an oval track seen from above, a start line, laps and rivals. The cars drive themselves round the track;
// the player's job is to STEER -- hold the left or right half of the screen to move across the road -- to dodge the
// 🚧 cones (they slow you) and catch the ⚡ boosts (they speed you up). First across the line after the laps wins.
//
// Each car is one number, how far round it has driven (`p`, in radians: a lap is 2π) and one more, how far across the
// road it is (`o`: -1 inner edge, 1 outer edge); where it is drawn comes from those two. That keeps every car on the
// road at every size of screen, and "laps" and "who is ahead" are just comparisons of `p`.
// ------------------------------------------------------------
import type { GenreDef } from '../genreKit';
import { opt, own, rules, set, looks, roomAt } from '../genreKit';
import { filledNumber } from '../../workflows/engine';

/** The room, and the oval: its middle, how wide and tall it is (to the middle of the road), and how far one lane step is. GAME TUNING. */
const W = 430;
const H = 600;
const MID: [number, number] = [215, 300];
const RX = 140;
const RY = 215;
/** The road is this wide from its middle each way; a car's lane `o` of ±1 is this far from the middle. */
const ROAD = 36;
const LANE = 24;
/** How fast a car goes round, radians a second at its slowest and fastest rival, by difficulty (a lap is about 12 seconds). GAME TUNING. */
const SPEEDS: [string, string, number, number][] = [
  ['easy', 'easy (rivals are slow)', 0.40, 0.46],
  ['normal', 'normal', 0.48, 0.54],
  ['hard', 'hard (rivals are quick)', 0.54, 0.60],
];
/** The player's own speed, and what a cone and a boost do to it. GAME TUNING. */
const PLAYER_SPEED = 0.53;
const CONE_SLOW = 0.5;
const BOOST_FAST = 1.5;

/** Where a car is on the track, from how far round it is (p) and how far across (o): the middle of the car. */
const PLACE = [
  `const MX = ${MID[0]}, MY = ${MID[1]}, RX = ${RX}, RY = ${RY}, LANE = ${LANE};`,
  'const placeAt = (p, o) => ({ x: MX + (RX + o * LANE) * Math.cos(p), y: MY + (RY + o * LANE) * Math.sin(p) });',
  '// which way the road runs there (degrees, 0 = right, 90 = up: the car points that way)',
  'const headingAt = (p) => Math.atan2(-(RY * Math.cos(p)), -(RX * Math.sin(p))) * 180 / Math.PI;',
].join('\n');

/** 🏁 The track: draws the road, puts out the cones and boosts, sends the rivals off, counts down 3-2-1, and says how the race is going. */
const TRACK_START = [
  '// 🏁 THE TRACK: cones and boosts put out round the road, the rivals made, and a 3-2-1 before the start.',
  PLACE,
  'const v = game.vars;',
  'v.t = 0; v.go = 0; v.won = 0; v.lost = 0; v.lap = 1; v.place = 1; v.note = \'3\';',
  '// cones and boosts: a few round the track, each in a lane (never at the start line)',
  'const spots = [[0.9, 0.7, \'Cone\'], [1.7, -0.6, \'Boost\'], [2.4, 0.4, \'Cone\'], [3.3, -0.7, \'Cone\'], [3.9, 0.6, \'Boost\'], [4.6, -0.3, \'Cone\'], [5.4, 0.7, \'Cone\']];',
  'if (Number(v.hazards) > 0) for (const [p, o, what] of spots) {',
  '  const at = placeAt(p, o); const n = game.spawn(what, at.x - 18, at.y - 18);',
  '  if (n) { n.vars.p = p; n.vars.o = o; }',
  '}',
  '// the rivals, side by side on the grid behind the player',
  'const lo = Number(v.rivalLow), hi = Number(v.rivalHigh);',
  'for (let i = 0; i < Number(v.rivals); i++) {',
  '  const n = game.spawn(\'Rival\', 0, 0);',
  '  if (n) { n.vars.p = -0.14 * (i + 1); n.vars.o = i % 2 ? -0.6 : 0.6; n.vars.w = lo + (hi - lo) * (Number(v.rivals) > 1 ? i / (Number(v.rivals) - 1) : 0.5); n.vars.k = i + 1; }',
  '}',
].join('\n');

/** 🛣 The road, drawn under everything each frame: dark circles along the oval, a dashed line down its middle, the start line. */
const TRACK_ROAD = [
  '// 🛣 THE ROAD: a ring of dark circles along the oval, a dashed white middle, and the start line.',
  PLACE,
  'const N = 90;',
  'for (let i = 0; i < N; i++) { const a = placeAt(i / N * Math.PI * 2, 0); draw.circle(a.x, a.y, ' + ROAD + ', \'#3a3f4b\', true); }',
  'for (let i = 0; i < N; i += 3) { const a = placeAt(i / N * Math.PI * 2, 0); draw.circle(a.x, a.y, 2.5, \'#e8e8e8\', true); }',
  'const s0 = placeAt(0, -1.45), s1 = placeAt(0, 1.45);',
  'draw.line(s0.x, s0.y, s1.x, s1.y, \'#ffffff\', 5);',
].join('\n');

/** ⏱ The count-in, and what the race says about it (laps, place), each frame. */
const TRACK_STEP = [
  '// ⏱ 3-2-1-GO, then the race is on; the note at the top says where you are',
  'const v = game.vars;',
  'if (!v.go) {',
  '  v.t += game.dt;',
  '  v.note = v.t < 1 ? \'3\' : v.t < 2 ? \'2\' : v.t < 3 ? \'1\' : \'GO!\';',
  '  if (v.t >= 3) { v.go = 1; v.goAt = 0; }',
  '} else if (v.goAt !== undefined) { v.goAt += game.dt; if (v.goAt > 0.9 && !v.won && !v.lost) { v.note = \'\'; v.goAt = undefined; } }',
].join('\n');

/** 🚗 The player: steers across the road, speeds up and slows down, counts laps, and wins by being first over the line. */
const CAR_STEP = [
  '// 🚗 YOU: hold the right half of the screen to steer right, the left half to steer left (as the driver sees it);',
  '// a cone slows you, a boost speeds you up; first to finish the laps wins.',
  PLACE,
  'const v = self.vars, g = game.vars;',
  'if (!g.go || g.won || g.lost) { const a = placeAt(v.p, v.o); self.x = a.x - self.w / 2; self.y = a.y - self.h / 2; self.angle = headingAt(v.p) + ' + 'Number(self.vars.turn || 0); return; }',
  'const dt = game.dt;',
  'if (game.pointer.down) { const right = game.pointer.x >= game.width / 2; v.o += (right ? -1 : 1) * 1.8 * dt; }',
  'v.o = Math.max(-1, Math.min(1, v.o));',
  'v.slow = Math.max(0, v.slow - dt); v.fast = Math.max(0, v.fast - dt);',
  'const w = ' + PLAYER_SPEED + ' * (v.slow > 0 ? ' + CONE_SLOW + ' : 1) * (v.fast > 0 ? ' + BOOST_FAST + ' : 1);',
  'v.p += w * dt;',
  '// cones and boosts: touching one',
  'const me = placeAt(v.p, v.o);',
  'for (const n of [...game.all(\'Cone\'), ...game.all(\'Boost\')]) {',
  '  const lap = Math.floor(v.p / (Math.PI * 2));',
  '  const at = placeAt(n.vars.p + lap * Math.PI * 2, n.vars.o);',
  '  if (Math.hypot(at.x - me.x, at.y - me.y) < 26) {',
  '    if (n.name === \'Cone\') { v.slow = 1.2; game.message(\'🚧 Ouch!\', 0.6); } else { v.fast = 1.6; game.message(\'⚡ Boost!\', 0.6); }',
  '    n.burst(\'sparks\'); n.destroy();',
  '  }',
  '}',
  'self.x = me.x - self.w / 2; self.y = me.y - self.h / 2; self.angle = headingAt(v.p) + Number(v.turn || 0);',
  '// laps, place, and the finish',
  'const LAPS = Number(g.laps);',
  'g.lap = Math.min(LAPS, Math.max(1, Math.floor(v.p / (Math.PI * 2)) + 1));',
  'g.place = 1 + game.all(\'Rival\').filter((r) => r.vars.p > v.p).length;',
  'if (v.p >= LAPS * Math.PI * 2) { g.won = 1; g.note = \'🏁 You win!\'; game.score += 100; }',
].join('\n');

/** 🤖 A rival: round the track at its own speed, drifting a little between lanes; finishing first loses the race for you. */
const RIVAL_STEP = [
  '// 🤖 A RIVAL: drives round at its own speed, drifting gently across the road; first over the line beats you.',
  PLACE,
  'const v = self.vars, g = game.vars;',
  'if (g.go && !g.won && !g.lost) {',
  '  v.p += v.w * game.dt;',
  '  v.o = Math.max(-1, Math.min(1, v.o + Math.sin(game.time * 0.9 + v.k * 2) * 0.35 * game.dt));',
  '  if (v.p >= Number(g.laps) * Math.PI * 2) { g.lost = 1; g.note = \'🏁 \' + v.name + \' won\'; }',
  '}',
  'const a = placeAt(v.p, v.o);',
  'self.x = a.x - self.w / 2; self.y = a.y - self.h / 2; self.angle = headingAt(v.p) + Number(v.turn || 0);',
].join('\n');

/** 🏎️ A racing game: steer round an oval against rivals; first across the line after the laps wins. */
export const racingGenre: GenreDef = {
  id: 'racing',
  icon: '🏎️',
  name: 'Racing',
  what: 'Race round an oval track against rivals: steer round 🚧 cones, grab ⚡ boosts, and be first over the line after your laps.',
  words: 'racing race racer car cars laps track checkpoints drive driving kart rally speed rivals finish line',
  gameName: 'My Racing Game',
  goal: 'Won by finishing the laps before any rival; lost when a rival finishes first.',
  questions: [
    { id: 'car', ask: 'What do you drive?', kind: 'choice', default: '🏎️', options: looks(['🏎️', 'a racing car'], ['🚓', 'a police car'], ['🚕', 'a taxi'], ['🚙', 'a jeep']) },
    { id: 'laps', ask: 'How many laps?', kind: 'number', default: 3, min: 1, max: 10 },
    { id: 'rivals', ask: 'How many rivals?', kind: 'number', default: 3, min: 1, max: 5 },
    { id: 'level', ask: 'How good are the rivals?', kind: 'choice', default: 'normal', options: SPEEDS.map(([value, label]) => opt(value, label)) },
    { id: 'hazards', ask: 'Cones and boosts on the track?', kind: 'bool', default: true },
  ],
  assemble: [
    own(`A track room (${W} × ${H}) on grass, the race counted: laps, place, and who has won`, [
      set('width', W), set('height', H), set('background', '#2f6b3a'), set('showScore', false),
      { op: 'var.set', name: 'laps', value: '{laps}' },
      { op: 'var.set', name: 'rivals', value: '{rivals}' },
      { op: 'var.set', name: 'hazards', value: 0 },
      { op: 'var.set', name: 'rivalLow', value: 0.4 },
      { op: 'var.set', name: 'rivalHigh', value: 0.5 },
      { op: 'var.set', name: 'lap', value: 1 },
      { op: 'var.set', name: 'place', value: 1 },
      { op: 'var.set', name: 'won', value: 0 },
      { op: 'var.set', name: 'lost', value: 0 },
      { op: 'var.set', name: 'go', value: 0 },
      { op: 'var.set', name: 't', value: 0 },
      { op: 'var.set', name: 'note', value: '3' },
    ]),
    ...SPEEDS.map(([value, , lo, hi]) => own(`Rivals who are ${value}`, [
      { op: 'var.set', name: 'rivalLow', value: lo },
      { op: 'var.set', name: 'rivalHigh', value: hi },
    ], { step: 'level', is: value })),
    own('Cones and boosts put out on the road', [{ op: 'var.set', name: 'hazards', value: 1 }], { step: 'hazards', is: true }),
    own('Cones that slow you and boosts that speed you up', [
      { op: 'node.ensure', name: 'Cone', look: { emoji: '🚧', w: 36, h: 36 } },
      { op: 'node.ensure', name: 'Boost', look: { emoji: '⚡', w: 36, h: 36 } },
    ]),
    own('Rivals: cars that race round on their own', [
      { op: 'node.ensure', name: 'Rival', look: { emoji: '🚗', w: 36, h: 36, facing: 180 } },
      { op: 'var.set', node: { name: 'Rival' }, name: 'p', value: 0 },
      { op: 'var.set', node: { name: 'Rival' }, name: 'o', value: 0 },
      { op: 'var.set', node: { name: 'Rival' }, name: 'w', value: 0.45 },
      { op: 'var.set', node: { name: 'Rival' }, name: 'k', value: 1 },
      { op: 'var.set', node: { name: 'Rival' }, name: 'name', value: 'A rival' },
      { op: 'var.set', node: { name: 'Rival' }, name: 'turn', value: 0 },
      { op: 'block.add', node: { name: 'Rival' }, event: { type: 'step' }, block: 'code', args: { code: RIVAL_STEP } },
    ]),
    own('You: a car you steer across the road by holding the left or right half of the screen', [
      { op: 'node.ensure', name: 'Car', look: { emoji: '{car}', w: 36, h: 36, facing: 180 } },
      { op: 'var.set', node: { name: 'Car' }, name: 'p', value: 0 },
      { op: 'var.set', node: { name: 'Car' }, name: 'o', value: 0 },
      { op: 'var.set', node: { name: 'Car' }, name: 'slow', value: 0 },
      { op: 'var.set', node: { name: 'Car' }, name: 'fast', value: 0 },
      { op: 'var.set', node: { name: 'Car' }, name: 'turn', value: 0 },
      { op: 'block.add', node: { name: 'Car' }, event: { type: 'step' }, block: 'code', args: { code: CAR_STEP } },
      { op: 'copy.ensure', node: { name: 'Car' }, count: 1, at: [roomAt(W, H, MID[0] + RX, MID[1] + 20)] },
    ]),
    own('The track: its road, its start line, a 3-2-1, and how the race is going', [
      { op: 'node.ensure', name: 'Track', look: { emoji: ' ', w: 4, h: 4 } },
      { op: 'block.add', node: { name: 'Track' }, event: { type: 'create' }, block: 'code', args: { code: TRACK_START } },
      { op: 'block.add', node: { name: 'Track' }, event: { type: 'step' }, block: 'code', args: { code: TRACK_STEP } },
      { op: 'block.add', node: { name: 'Track' }, event: { type: 'drawUnder' }, block: 'code', args: { code: TRACK_ROAD } },
      { op: 'block.add', node: { name: 'Track' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '🏁 Lap {game.vars.lap} of {laps}      🥇 Place {game.vars.place}', where: 'pin', pin: 'tc', x: 0, y: 10, size: 20, color: '#ffffff', font: 'rounded' } },
      { op: 'block.add', node: { name: 'Track' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.note}', where: 'pin', pin: 'tc', x: 0, y: 270, size: 56, color: '#ffe38a', font: 'rounded' } },
      { op: 'copy.ensure', node: { name: 'Track' }, count: 1, at: [roomAt(W, H, 10, 10)] },
    ]),
    own('Won by finishing the laps first; lost when a rival does', [
      rules({
        showGoal: false,
        win: [{ kind: 'var', name: 'won', value: 1 }],
        lose: [{ kind: 'var', name: 'lost', value: 1 }],
        winText: '🏁 You won the race!',
        loseText: '🏁 A rival won the race',
      }),
    ]),
  ],
};
// (the question's number of rivals and the number of laps are also kept as game variables, as the code reads them)
void filledNumber;
