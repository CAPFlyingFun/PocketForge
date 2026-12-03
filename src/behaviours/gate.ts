// behaviours/gate.ts
// ------------------------------------------------------------
// 🔢 GATE: what passes through it is multiplied, added to, taken away or divided -- a ball through a ×3 gate is
// three balls, through a +5 gate six, a −4 gate takes four balls away and is used up, a ÷2 gate keeps one in two.
// Each ball counts ONCE at a gate, and its copies count as having passed it (they're made inside it: without that,
// a ×2 gate would double its own copies forever). (Joshua, 2026-12-03: "you can drop balls and multiply or subtract")
//
// The events it makes:
//   ✨ When created                  what it keeps (self.vars._gate: where it started, how many it has worked for);
//                                    sliding, its speed
//   🤝 When it starts touching …     the sum: game.firstTime(other, self) (each ball once, copies too), then
//                                    game.copyOf(other, …) or other.destroy()
//   🔁 Every frame                   sliding: back the other way at the end of its slide
//   🖌 Draw                          its sum written on it ("×3"), what's left of a − gate's
// It has no body (the balls pass through): give it one by 🎱 Physics body (moved) only if it should push them too.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { code, event, lines, lit, num, q, text } from './make';

const OPS: Record<string, string> = {
  times: '× more: each ball becomes that many',
  plus: '+ more: each ball brings that many more',
  minus: '− fewer: takes that many balls away, then it’s used up',
  divide: '÷ fewer: keeps one ball in that many',
};
const SIGN: Record<string, string> = { times: '×', plus: '+', minus: '−', divide: '÷' };
const opOf = (s: Settings) => (OPS[text(s.op)] ? text(s.op) : 'times');
const amountOf = (s: Settings) => Math.round(num(s.amount, 2, 1, 100));

export const gate: BehaviourDef = {
  id: 'gate',
  icon: '🔢',
  name: 'Gate (× + − ÷)',
  group: '🎱 Physics',
  what: 'What passes through it is multiplied, added to, taken away or divided: a ball through ×3 is three balls. Each ball counts once.',
  words: 'gate gates multiply multiplier times double triple plus add minus subtract take away divide split clone copy copies balls ball cup heroes count crowd runner portal number door wall',
  help: [
    'Pick what passes (your ball’s node) and the sum: ×3 makes each ball three, +5 adds five to each, −4 takes four balls away (then it’s used up), ÷2 keeps one in two.',
    'Each ball counts once at a gate, and the copies it makes count as having passed too — so a ×2 gate doubles each ball once.',
    'Its sum is written on it. It can slide side to side. Balls pass through it (it has no body): the ball should be a 🎱 Physics body (falls), or move by itself.',
    'Made from blocks you can use yourself: 🤝 When it starts touching …, ☝️ Only continue the first time the thing touched does this, 👯 Make … copies of the thing touched.',
  ],
  settings: [
    { key: 'what', label: 'What passes through', kind: 'object', default: '', blank: '(pick a node)' },
    { key: 'op', label: 'Its sum', kind: 'choice', default: 'times', options: Object.entries(OPS) },
    { key: 'amount', label: 'By', kind: 'number', default: 2, min: 1, max: 100 },
    { key: 'uses', label: 'Works for this many balls', kind: 'number', default: 0, min: 0, max: 100000, shown: (s) => opOf(s) !== 'minus', hint: '0: every ball. A − gate works for its number.' },
    { key: 'slide', label: 'Slides side to side (px each way)', kind: 'number', default: 0, min: 0, max: 5000, hint: '0: it stays put.' },
    { key: 'speed', label: 'Sliding speed (px a frame)', kind: 'number', default: 1.5, min: 0.1, max: 40, shown: (s) => num(s.slide, 0) > 0 },
    { key: 'label', label: 'Its sum written on it', kind: 'bool', default: true },
    { key: 'colour', label: 'Writing colour', kind: 'color', default: '#ffffff', shown: (s) => s.label !== false },
  ],
  summary: (s) => `${SIGN[opOf(s)]}${amountOf(s)} · ${text(s.what) || '(pick what passes)'}${num(s.slide, 0) > 0 ? ' · slides' : ''}`,
  warn: (s) => (!text(s.what) ? 'Pick what passes through it (your ball’s node).' : null),
  events: (s) => {
    const op = opOf(s), n = amountOf(s), what = text(s.what), slide = num(s.slide, 0, 0, 5000), speed = num(s.speed, 1.5, 0.1, 40);
    const uses = op === 'minus' ? n : Math.round(num(s.uses, 0, 0, 100000));
    const sum = {
      times: `game.copyOf(other, ${n - 1}, 1.2); // × ${n}: ${n - 1} more`,
      plus: `game.copyOf(other, ${n}, 1.2); // + ${n}: ${n} more`,
      minus: 'other.destroy(); // − : this one gone',
      divide: `if (g.passed % ${n} !== 1 && ${n} > 1) other.destroy(); // ÷ ${n}: one in ${n} kept`,
    }[op];
    const out = [
      event('create', [code(lines(
        `// 🔢 a gate: ${SIGN[op]}${n} for each ${what || 'ball'}`,
        'self.vars._gate = { home: self.x, used: 0, passed: 0 };',
        slide > 0 && `self.hspeed = ${lit(speed)};`,
      ))]),
      event('touchStart', [code(lines(
        `// 🔢 a ${what || 'ball'} comes through: each once (its copies count as having passed)`,
        'const g = self.vars._gate;',
        `if (g && ${uses > 0 ? `g.used < ${uses} && ` : ''}game.firstTime(other, self)) {`,
        '  g.used++; g.passed++;',
        `  ${sum}`,
        '}',
      ))], what),
    ];
    if (slide > 0) out.push(event('step', [code(lines(
      `// 🔢 sliding ${lit(slide)} px each way`,
      'const g = self.vars._gate;',
      `if (g && self.x > g.home + ${lit(slide)}) self.hspeed = -Math.abs(self.hspeed);`,
      `if (g && self.x < g.home - ${lit(slide)}) self.hspeed = Math.abs(self.hspeed);`,
    ))]));
    if (s.label !== false) out.push(event('draw', [code(lines(
      '// 🔢 its sum, written on it (a − gate: what it has left to take)',
      'const g = self.vars._gate;',
      op === 'minus'
        ? `const left = Math.max(0, ${n} - (g ? g.used : 0));\nif (left > 0) draw.text('−' + left, self.cx, self.cy, { size: Math.max(14, Math.min(self.h * 0.6, 40)), colour: ${q(text(s.colour) || '#ffffff')}, align: 'center', valign: 'middle', outline: '#000a' });`
        : `draw.text(${q(`${SIGN[op]}${n}`)}, self.cx, self.cy, { size: Math.max(14, Math.min(self.h * 0.6, 40)), colour: ${q(text(s.colour) || '#ffffff')}, align: 'center', valign: 'middle', outline: '#000a' });`,
    ))]));
    return out;
  },
};
