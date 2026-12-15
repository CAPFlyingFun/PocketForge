// behaviours/scoreCombo.ts
// ------------------------------------------------------------
// 🔥 SCORE COMBO: every score event (a 📨 message like "scored", or the score variable going up) builds a COMBO. Chained
// quickly, the multiplier climbs (x1, x2, x3 … up to a most); wait too long and the combo drops back to nothing.
// Put it on any ONE node (a controller). It draws a combo counter and the multiplier, which pops bigger each hit,
// over the screen; a "+100 x3" floats up from where the event happened; the HIGH SCORE is kept on this device per project.
//
// The events it makes (Custom code):
//   ✨ When created        what it keeps (self.vars._sc) and the high score read back from the device
//   📨 When it gets "scored"   (the message you choose) a hit: points x multiplier are added to the score variable
//   🌇 Every frame, last   (variable mode) a rise of the score variable counts as a hit; the combo times out; popups age
//   🖼 Draw (in the room)  the floating "+100 x3" popups
//   🖼 Draw (on the screen) the combo counter, multiplier and timer
//
// Game variables (names are settings): score, combo (the count), multiplier (the level), highScore.
// What it tells the copy (📨): "combo" (a milestone multiplier was reached; game.vars.comboMilestone says which),
// "comboLost" (the combo timed out).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, q, text } from './make';

const CORNERS = ['tl', 'tr', 'bl', 'br'];
const cornerOf = (s: Settings) => (CORNERS.includes(text(s.corner)) ? text(s.corner) : 'tl');
const TRIGGERS = ['message', 'variable', 'both'];
const triggerOf = (s: Settings) => (TRIGGERS.includes(text(s.trigger)) ? text(s.trigger) : 'message');
const SAFE_COLOUR = /^(#[0-9a-f]{3,8}|[a-z]{3,20})$/i;
const colourOf = (s: Settings) => (SAFE_COLOUR.test(text(s.colour)) ? text(s.colour) : '#ffd166');
const nameOf = (v: unknown, fallback: string) => text(v as string) || fallback;
export const scoreVar = (s: Settings) => nameOf(s.scoreVar, 'score');
export const comboVar = (s: Settings) => nameOf(s.comboVar, 'combo');
export const multVar = (s: Settings) => nameOf(s.multVar, 'multiplier');
export const highVar = (s: Settings) => nameOf(s.highVar, 'highScore');
export const messageOf = (s: Settings) => nameOf(s.message, 'scored');
/** The multipliers that send 📨 combo ("5, 10"), each once, whole and over 1. */
export function milestonesOf(v: unknown): number[] {
  const out = new Set<number>();
  for (const p of text(v as string).split(/[,\s]+/)) { const n = Math.floor(Number(p.replace(/^x/i, ''))); if (Number.isFinite(n) && n > 1 && n <= 1000) out.add(n); }
  return [...out].sort((a, b) => a - b);
}
const pointsOf = (s: Settings) => num(s.points, 100, 0, 1e7);
const stepOf = (s: Settings) => Math.round(num(s.step, 1, 1, 100));
const maxOf = (s: Settings) => Math.round(num(s.maxMult, 10, 1, 1000));
const timeoutOf = (s: Settings) => num(s.timeout, 3, 0.2, 600);
const keyOf = (s: Settings) => `"pocketforge-highscore:" + (game.project && game.project.name ? game.project.name : "game") + ":" + ${q(highVar(s))}`;
const POP_LIFE = 1, POP_RISE = 44, BEAT = 0.3;

const STATE = 'const C = self.vars._sc || (self.vars._sc = { combo: 0, mult: 1, last: -999, beat: -999, seen: null, pops: [], best: 0 });';

/** One hit worth `base` points (an expression), at the event's place. `already`: the score variable already holds the base points. */
function hitCode(s: Settings, base: string, already: boolean): string {
  const sc = q(scoreVar(s)), ms = milestonesOf(s.milestones);
  return lines(
    '{',
    `  ${STATE}`,
    `  if (C.combo > 0 && game.time - C.last > ${lit(timeoutOf(s))}) C.combo = 0; // too slow: it had already run out`,
    '  C.combo++; C.last = game.time; C.beat = game.time;',
    `  const level = Math.min(${maxOf(s)}, 1 + Math.floor((C.combo - 1) / ${stepOf(s)}));`,
    `  const base = ${base};`,
    '  const gain = Math.round(base * level);',
    `  game.vars[${sc}] = (Number(game.vars[${sc}]) || 0) + gain${already ? ' - base' : ''};`,
    `  game.vars[${q(comboVar(s))}] = C.combo; game.vars[${q(multVar(s))}] = level;`,
    "  const from = (typeof other !== 'undefined' && other && typeof other.cx === 'number') ? other : self;",
    bool(s.popups) && `  C.pops.push({ text: '+' + gain + (level > 1 ? ' x' + level : ''), x: from.cx, y: from.y, age: 0, big: level > 1 });`,
    '  if (level > C.mult) {',
    ms.length ? `    if (${JSON.stringify(ms)}.some((m) => m > C.mult && m <= level)) { game.vars.comboMilestone = level; game.send('combo', self); }` : '    // (no milestones listed)',
    '  }',
    '  C.mult = level;',
    '  // 🏆 the high score, kept on this device for this project',
    `  const now = Number(game.vars[${sc}]) || 0;`,
    `  if (now > (Number(game.vars[${q(highVar(s))}]) || 0)) {`,
    `    game.vars[${q(highVar(s))}] = now;`,
    bool(s.persist) ? `    try { localStorage.setItem(${keyOf(s)}, String(now)); } catch (e) { /* not kept */ }` : '    // (not kept on the device)',
    '  }',
    '  C.seen = now;',
    '}',
  );
}

function createCode(s: Settings): string {
  return lines(
    `// 🔥 Score combo: ${scoreVar(s)} / ${comboVar(s)} / ${multVar(s)} / ${highVar(s)}`,
    "self.vars._sc = { combo: 0, mult: 1, last: -999, beat: -999, seen: null, pops: [], best: 0 };",
    `for (const n of ${JSON.stringify([scoreVar(s), comboVar(s), multVar(s), highVar(s)])}) if (typeof game.vars[n] !== 'number') game.vars[n] = 0;`,
    `game.vars[${q(comboVar(s))}] = 0; game.vars[${q(multVar(s))}] = 1;`,
    bool(s.persist) && lines(
      '{',
      `  try { const t = Number(localStorage.getItem(${keyOf(s)})); if (t > (Number(game.vars[${q(highVar(s))}]) || 0)) game.vars[${q(highVar(s))}] = t; } catch (e) { /* none kept */ }`,
      '}',
    ),
  );
}

function stepCode(s: Settings): string {
  const sc = q(scoreVar(s)), byVar = triggerOf(s) !== 'message';
  return lines(
    '// 🔥 Score combo: it times out, the popups age' + (byVar ? ', a rise of the score is a hit' : ''),
    '{',
    `  ${STATE}`,
    byVar && lines(
      `  const cur = Number(game.vars[${sc}]) || 0;`,
      '  if (C.seen === null) C.seen = cur;',
      '  if (cur > C.seen) {',
      '    const d = cur - C.seen;',
      indentBlock(hitCode(s, 'd', true)),
      '  } else C.seen = cur;',
    ),
    `  if (C.combo > 0 && game.time - C.last > ${lit(timeoutOf(s))}) {`,
    '    C.combo = 0; C.mult = 1;',
    `    game.vars[${q(comboVar(s))}] = 0; game.vars[${q(multVar(s))}] = 1;`,
    "    game.send('comboLost', self);",
    '  }',
    `  const dt = game.dt || 0; for (let i = C.pops.length - 1; i >= 0; i--) { C.pops[i].age += dt; if (C.pops[i].age > ${POP_LIFE}) C.pops.splice(i, 1); }`,
    '}',
  );
}
const indentBlock = (c: string) => c.split('\n').map((l) => (l.trim() ? '    ' + l : l)).join('\n');

function popCode(): string {
  return lines(
    '// 🔥 Score combo: the "+100 x3" popups floating up from where it happened',
    '{',
    `  ${STATE}`,
    '  for (const p of C.pops) {',
    `    const k = p.age / ${POP_LIFE};`,
    '    draw.alpha = Math.max(0, 1 - k * k);',
    `    draw.text(p.text, p.x, p.y - k * ${POP_RISE}, { size: p.big ? 20 : 15, colour: p.big ? ${q('#ffd166')} : '#ffffff', align: 'center', valign: 'middle', font: 'rounded', outline: '#000000', outlineW: 3 });`,
    '  }',
    '  draw.alpha = 1;',
    '}',
  );
}

function hudCode(s: Settings): string {
  const corner = cornerOf(s), right = corner[1] === 'r', bottom = corner[0] === 'b', W = 150, H = 76;
  return lines(
    '// 🔥 Score combo: the counter and the multiplier, popping bigger on each hit',
    '{',
    `  ${STATE}`,
    '  if (C.combo > 0) {',
    `    const at = draw.anchor(${q(corner)}, 12, 12, ${W}, ${H});`,
    `    const ax = at.x + ${right ? W : 0}, al = ${q(right ? 'right' : 'left')};`,
    `    const pop = Math.max(0, 1 - (game.time - C.beat) / ${BEAT});`,
    '    const size = 30 * (1 + 0.6 * pop);',
    `    draw.text('x' + C.mult, ax, at.y + ${bottom ? H - 26 : 18}, { size, colour: ${q(colourOf(s))}, align: al, valign: 'middle', font: 'rounded', outline: '#000000', outlineW: 4 });`,
    `    draw.text('COMBO ' + C.combo, ax, at.y + ${bottom ? H - 52 : 44}, { size: 13, colour: '#ffffff', align: al, valign: 'middle', font: 'rounded', outline: '#000000', outlineW: 3 });`,
    `    const left = Math.max(0, 1 - (game.time - C.last) / ${lit(timeoutOf(s))});`,
    `    draw.bar(at.x + ${right ? W - 100 : 0}, at.y + ${bottom ? H - 40 : 58}, 100, 6, left, 1, { kind: 'pill', colour: ${q(colourOf(s))}, back: '#1b1d22', lowAt: 0, trail: false, key: self.id + ':combo', label: 'none' });`,
    '  }',
    '}',
  );
}

export const scoreCombo: BehaviourDef = {
  id: 'scoreCombo',
  icon: '🔥',
  name: 'Score combo',
  group: '🏆 Game flow',
  what: 'Chained scores build a combo multiplier that times out; counter, popups and a saved high score.',
  words: 'score combo multiplier streak chain points popup high score best hud counter arcade x2 x3 milestone',
  help: [
    'Put it on any ONE node (a controller). Each SCORE EVENT is a hit: a 📨 message (like “scored”, sent by anything: game.send) or the score variable going up by itself, as you choose.',
    'Hits close together build the COMBO: the multiplier goes up one level every few hits (up to a most), and each hit adds its points TIMES the multiplier to the score variable. If no hit comes within the timeout the combo drops to nothing (it sends 📨 comboLost).',
    'It draws the combo counter and the multiplier in a corner of the screen (they pop bigger on each hit, with a bar for the time left) and a floating “+100 x3” where the event happened (the sender, if it has one).',
    '🏆 The HIGH SCORE is kept in its own variable and, with “Keep on this device”, remembered per project. At the multipliers you list (“5, 10”) it sends 📨 combo (the number is in the game variable comboMilestone).',
    'The variable names are settings: score, combo (the count), multiplier (the level) and highScore.',
  ],
  settings: [
    { key: 'trigger', label: 'A hit is', kind: 'choice', default: 'message', options: [['message', '📨 a message arriving'], ['variable', '📈 the score variable going up'], ['both', 'both']] },
    { key: 'message', label: 'Message for a hit', kind: 'text', default: 'scored', shown: (s) => triggerOf(s) !== 'variable', hint: 'Send it with game.send(“scored”, node) or a Send message block.' },
    { key: 'points', label: 'Points a hit (message)', kind: 'number', default: 100, min: 0, max: 10000000, shown: (s) => triggerOf(s) !== 'variable' },
    { key: 'step', label: 'Hits for each level', kind: 'number', default: 1, min: 1, max: 100, hint: '1: every hit is a level up; 3: every third hit.' },
    { key: 'maxMult', label: 'Highest multiplier', kind: 'number', default: 10, min: 1, max: 1000 },
    { key: 'timeout', label: 'Combo runs out after (s)', kind: 'number', default: 3, min: 0.2, max: 600 },
    { key: 'milestones', label: 'Send 📨 combo at multipliers', kind: 'text', default: '5, 10', blank: '5, 10', hint: 'Comma list: 5, 10' },
    { key: 'scoreVar', label: 'Score variable', kind: 'text', default: 'score' },
    { key: 'comboVar', label: 'Combo variable', kind: 'text', default: 'combo' },
    { key: 'multVar', label: 'Multiplier variable', kind: 'text', default: 'multiplier' },
    { key: 'highVar', label: 'High score variable', kind: 'text', default: 'highScore' },
    { key: 'persist', label: '💾 Keep the high score on this device', kind: 'bool', default: true },
    { key: 'popups', label: 'Floating +points popups', kind: 'bool', default: true },
    { key: 'hud', label: 'Show the counter on screen', kind: 'bool', default: true },
    { key: 'corner', label: 'Corner', kind: 'choice', default: 'tl', shown: (s) => bool(s.hud), options: [['tl', '↖ top left'], ['tr', '↗ top right'], ['bl', '↙ bottom left'], ['br', '↘ bottom right']] },
    { key: 'colour', label: 'Multiplier colour', kind: 'text', default: '#ffd166', shown: (s) => bool(s.hud) },
  ],
  summary: (s) => [`${scoreVar(s)} x1–x${maxOf(s)}`, `runs out after ${lit(timeoutOf(s))} s`, triggerOf(s) === 'variable' ? 'by the variable' : `on “${messageOf(s)}”`, bool(s.persist) && '💾'].filter(Boolean).join(' · '),
  warn: (s) => {
    const names = [scoreVar(s), comboVar(s), multVar(s), highVar(s)];
    if (new Set(names).size !== names.length) return '🔥 The score, combo, multiplier and high score need four different variable names.';
    return null;
  },
  events: (s) => {
    const out = [event('create', [code(createCode(s))])];
    if (triggerOf(s) !== 'variable') out.push(event('message', [code(lines(`// 🔥 Score combo: got "${messageOf(s)}" -- a hit worth ${lit(pointsOf(s))} points x the multiplier`, hitCode(s, lit(pointsOf(s)), false)))], messageOf(s)));
    out.push(event('stepEnd', [code(stepCode(s))]));
    out.push(event('draw', [code(popCode())]));
    if (bool(s.hud)) out.push(event('drawGui', [code(hudCode(s))]));
    return out;
  },
  optional: [
    { key: 'combo', icon: '🔥', label: 'At a combo milestone', help: 'The multiplier reached one of the listed levels.', make: () => messageEvent('combo', '🔥 Score combo sends "combo" to this copy at each milestone multiplier (game.vars.comboMilestone says which). Your blocks go under this line.') },
    { key: 'comboLost', icon: '💨', label: 'When the combo runs out', help: 'No hit came in time: the combo is back to nothing.', make: () => messageEvent('comboLost', '🔥 Score combo sends "comboLost" to this copy when the combo runs out. Your blocks go under this line.') },
  ],
};
