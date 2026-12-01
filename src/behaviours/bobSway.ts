// behaviours/bobSway.ts
// ------------------------------------------------------------
// 🎈 BOB & SWAY: it floats gently up and down and/or rocks side to side,
// forever -- a balloon, a ghost, a boat, a pickup that bobs where it lies.
//
// It only changes how it LOOKS, never where it is: what it changes is
// self.look (a shift, a turn), which is drawn and nothing else -- so where it
// touches, collides, is tapped and snaps to a grid stays where it is
// (INTEGRATION.md: "a copy's look"). Every frame starts self.look at nothing
// again; each ✨ look behaviour ADDS its part to it, so they stack (bob + pulse +
// shake on one node) in any order.
//
// The events it makes (all of them Custom code, each one explained):
//   🌇 Every frame, last     where it is in its float, added to its look
//
// What it keeps about a copy: self.vars._bob (its own moment in the float -- so
// a crowd doesn't float in step -- and how much it floats now, 0..1: it eases
// out while it's held still, and back in).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, num, text } from './make';

/** Its numbers, kept between their ends. */
const bobOf = (s: Settings) => num(s.bob, 6, 0, 200);
const sideOf = (s: Settings) => num(s.side, 0, 0, 200);
const rockOf = (s: Settings) => num(s.rock, 4, 0, 90);
const secondsOf = (s: Settings) => num(s.seconds, 2, 0.2, 30);
/** Its "only while" check, as typed (a ; at its end left off). */
const whenOf = (s: Settings) => text(s.when).replace(/;+\s*$/, '').trim();
/** It can be held still: while it's dragged, or while its "only while" check isn't true. */
const canRest = (s: Settings) => bool(s.calm) || !!whenOf(s);

/** What holds it still, in code (true: it floats). */
function onCode(s: Settings): string {
  const parts = [bool(s.calm) && '!self.dragging', whenOf(s) && `(${whenOf(s)})`].filter(Boolean);
  return parts.join(' && ') || 'true';
}

function stepEndCode(s: Settings): string {
  const bob = bobOf(s), side = sideOf(s), rock = rockOf(s), sec = secondsOf(s);
  const what = [bob && `floats up and down ${lit(bob)} px`, side && `drifts left and right ${lit(side)} px`, rock && `rocks ${lit(rock)}°`].filter(Boolean).join(', ') || 'stays as it is (nothing to float by)';
  const rest = canRest(s);
  const why = [bool(s.calm) && 'it holds still while it\'s dragged', whenOf(s) && `it floats only while ${whenOf(s)}`].filter(Boolean).join(', and ');
  const k = rest ? ' * b.k' : '';
  const moves = lines(
    `// where it is in its float: a full float every ${lit(sec)} s`,
    `const t = (game.time / ${lit(sec)} + b.at) * Math.PI * 2;`,
    bob > 0 && lines('// floats up and down', `self.look.y += Math.sin(t) * ${lit(bob)}${k};`),
    side > 0 && lines('// drifts left and right, half as fast (a lazy figure eight)', `self.look.x += Math.sin(t / 2) * ${lit(side)}${k};`),
    rock > 0 && lines('// rocks side to side a quarter of a float behind (as a boat does), round its 📍 pivot', `self.look.turn += Math.cos(t) * ${lit(rock)}${k};`),
  );
  return lines(
    `// 🎈 Bob & sway: ${what} -- drawn only (self.look): where it touches,`,
    '// collides and is tapped stays where it is',
    '{',
    `  // what it keeps: ${bool(s.random) ? 'its own moment in the float (a crowd doesn\'t float in step)' : 'its moment in the float (every copy in step)'}${rest ? ', and how much it floats now (1: all of it)' : ''}`,
    `  const b = self.vars._bob || (self.vars._bob = { at: ${bool(s.random) ? 'Math.random()' : '0'}${rest ? ', k: 1' : ''} });`,
    rest && indent(lines(
      `// ${why}: it eases out, and back in`,
      `const want = ${onCode(s)} ? 1 : 0;`,
      'b.k += (want - b.k) * Math.min(1, game.dt * 10);',
      'if (Math.abs(want - b.k) < 0.01) b.k = want;',
      'if (b.k > 0) {',
      indent(moves),
      '}',
    )),
    !rest && indent(moves),
    '}',
  );
}

export const bobSway: BehaviourDef = {
  id: 'bobSway',
  icon: '🎈',
  name: 'Bob & sway',
  group: '✨ Looks & effects',
  what: 'Floats gently up and down and/or rocks side to side, forever — drawn only, it never moves where it collides.',
  words: 'bob bobbing float floating hover sway swaying rock rocking wobble idle bounce balloon ghost boat wave drift breathe alive juice game feel',
  help: [
    'It floats gently up and down, rocks side to side (round its 📍 pivot: put the pivot at its feet and it sways like a plant), and can drift left and right too. One float takes as many seconds as you say.',
    'Each copy starts at its own moment, so a crowd doesn’t move in step (untick it to have them all together).',
    'It only changes how it LOOKS: where it touches, collides, is tapped and snaps to a grid stays where it is. Stack it with 💓 Pulse, 📳 Shake and the other ✨ looks, in any order.',
    'It holds still while it’s dragged, and — if you give a check — only floats while it’s true (hp < 3, !self.vars.asleep); it eases out and back in. Switched off, it does nothing at all.',
  ],
  settings: [
    { key: 'bob', label: 'Floats up and down by (px)', kind: 'number', default: 6, min: 0, max: 200 },
    { key: 'rock', label: 'Rocks side to side by (°)', kind: 'number', default: 4, min: 0, max: 90, hint: 'It turns round its 📍 pivot (its middle unless you set one).' },
    { key: 'side', label: 'Drifts left and right by (px)', kind: 'number', default: 0, min: 0, max: 200 },
    { key: 'seconds', label: 'One float takes (s)', kind: 'number', default: 2, min: 0.2, max: 30, hint: 'Smaller is faster.' },
    { key: 'random', label: 'Each copy starts at its own moment (a crowd isn’t in step)', kind: 'bool', default: true },
    { key: 'calm', label: 'Holds still while it’s dragged', kind: 'bool', default: true },
    { key: 'when', label: 'Only while', kind: 'expr', default: '', blank: 'always', hint: 'A check, e.g. hp < 3 or !self.vars.asleep. Blank: always.' },
  ],
  summary: (s) => [
    bobOf(s) ? `floats ${lit(bobOf(s))} px` : '',
    rockOf(s) ? `rocks ${lit(rockOf(s))}°` : '',
    sideOf(s) ? `drifts ${lit(sideOf(s))} px` : '',
    `every ${lit(secondsOf(s))} s`,
    whenOf(s) ? `while ${whenOf(s)}` : '',
  ].filter(Boolean).join(' · '),
  warn: (s) => (!bobOf(s) && !rockOf(s) && !sideOf(s) ? 'It doesn’t move: give it a height to float by, a rock or a drift.' : null),
  events: (s) => [event('stepEnd', [code(stepEndCode(s))])],
};
