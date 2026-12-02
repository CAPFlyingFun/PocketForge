// behaviours/mover.ts
// ------------------------------------------------------------
// 🚀 MOVES BY ITSELF: it goes one way at a speed from the moment it's made -- falling rocks, coins, raindrops,
// bullets, clouds, a conveyor's boxes, cars across a road -- and, when it has left the screen, it's destroyed, comes
// back on the other side, bounces, or keeps going. With 🏭 Spawner making it, that's a dodger with no events at all.
// (Found playtesting from a blank project: "falls by itself and goes away off screen" took three Say it events
// and two edited values.)
//
// The events it makes:
//   ✨ When created     its speed: the way it goes and how fast (each copy a little faster or slower when it
//                       "varies"); a ↗ "where it faces" way follows its turn
//   🔁 Every frame      its spin; wrapping or bouncing at the screen's edges
//   🚪 When it leaves the screen   destroyed (it has to have been on it first: one made just outside comes in)
// Speeds are px a frame at 60 frames a second, as Set speed's (the game evens them out at other frame rates).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { block, code, event, lines, lit, num, text } from './make';

/** The ways it can go, and their speeds' signs. */
const WAYS: Record<string, { h: number; v: number; said: string }> = {
  down: { h: 0, v: 1, said: '⬇ down' },
  up: { h: 0, v: -1, said: '⬆ up' },
  left: { h: -1, v: 0, said: '⬅ left' },
  right: { h: 1, v: 0, said: '➡ right' },
};
const wayOf = (s: Settings) => (['down', 'up', 'left', 'right', 'angle', 'facing'].includes(text(s.way)) ? text(s.way) : 'down');
const speedOf = (s: Settings) => num(s.speed, 3, 0, 60);
const varyOf = (s: Settings) => num(s.vary, 0, 0, 100);
const angleOf = (s: Settings) => num(s.angle, 270, -360, 360);
const spinOf = (s: Settings) => num(s.spin, 0, -45, 45);
const offOf = (s: Settings) => (['destroy', 'wrap', 'bounce', 'keep'].includes(text(s.off)) ? text(s.off) : 'destroy');

function createCode(s: Settings): string {
  const way = wayOf(s), sp = speedOf(s), vary = varyOf(s);
  const speed = vary ? `${lit(sp)} * (1 + (Math.random() * 2 - 1) * ${lit(vary / 100)})` : lit(sp);
  const dirs = way === 'angle' ? `const a = ${lit(angleOf(s))} * Math.PI / 180;` : way === 'facing' ? 'const a = self.angle * Math.PI / 180;' : '';
  return lines(
    `// 🚀 Moves by itself: ${way === 'angle' ? `${lit(angleOf(s))}° (0 is ➡, 90 is ⬆)` : way === 'facing' ? 'the way it faces' : WAYS[way].said}, ${lit(sp)} px a frame${vary ? `, each copy up to ${lit(vary)}% faster or slower` : ''}`,
    `const speed = ${speed};`,
    dirs,
    way === 'angle' || way === 'facing'
      ? 'self.hspeed = Math.cos(a) * speed;\nself.vspeed = -Math.sin(a) * speed;'
      : `self.hspeed = ${WAYS[way].h ? `${WAYS[way].h < 0 ? '-' : ''}speed` : '0'};\nself.vspeed = ${WAYS[way].v ? `${WAYS[way].v < 0 ? '-' : ''}speed` : '0'};`,
  );
}

export const mover: BehaviourDef = {
  id: 'mover',
  icon: '🚀',
  name: 'Moves by itself',
  group: '🏃 Moving',
  what: 'Goes one way at a speed from the moment it’s made — falling rocks, coins, bullets, clouds — and is destroyed once it has left the screen (or comes back round, or bounces).',
  words: 'move moves moving by itself fall falls falling drop drops scroll scrolling fly flies drift slide conveyor bullet projectile asteroid rock rain meteor cloud car traffic speed direction straight line constant auto automatic off screen offscreen destroy wrap',
  help: [
    'From the moment it’s made it goes the way you pick: down (falling things), up, left, right, an angle you give, or the way it faces (a bullet made turned).',
    '“Varies” makes each copy a little faster or slower, so a crowd of them doesn’t move in step.',
    'Once it has left the screen it’s destroyed (so they don’t pile up), comes back round on the other side, bounces back, or keeps going. One made just outside the screen comes in first: it’s only destroyed once it has been on the screen and gone.',
    'Make lots of them with 🏭 Spawner on another node (or the room’s controller). Your own events still run: add 💥 When touching to hurt the player, give points…',
  ],
  settings: [
    { key: 'way', label: 'It goes', kind: 'choice', default: 'down', options: [['down', '⬇ down (it falls)'], ['up', '⬆ up'], ['left', '⬅ left'], ['right', '➡ right'], ['angle', '📐 at an angle…'], ['facing', '↗ the way it faces']] },
    { key: 'angle', label: 'Angle (°: 0 is ➡, 90 is ⬆, 270 is ⬇)', kind: 'number', default: 270, min: -360, max: 360, shown: (s) => wayOf(s) === 'angle' },
    { key: 'speed', label: 'Speed (px a frame)', kind: 'number', default: 3, min: 0, max: 60, hint: '3 is a gentle fall; 8 is fast. At 60 frames a second, 3 is 180 px a second.' },
    { key: 'vary', label: 'Each copy varies by (%)', kind: 'number', default: 0, min: 0, max: 100, hint: '20: each one up to 20% faster or slower than the speed. 0: all the same.' },
    { key: 'spin', label: 'Spins (° a frame)', kind: 'number', default: 0, min: -45, max: 45, hint: 'A tumbling rock: 2. Minus spins the other way.' },
    { key: 'off', label: 'Once it has left the screen', kind: 'choice', default: 'destroy', options: [['destroy', '💨 it’s destroyed'], ['wrap', '🔁 it comes back on the other side'], ['bounce', '↩ it bounces back in'], ['keep', '➡ it keeps going']] },
  ],
  summary: (s) => [
    wayOf(s) === 'angle' ? `${lit(angleOf(s))}°` : wayOf(s) === 'facing' ? 'where it faces' : WAYS[wayOf(s)].said,
    `${lit(speedOf(s))} px a frame${varyOf(s) ? ` ±${lit(varyOf(s))}%` : ''}`,
    spinOf(s) ? `spins ${lit(spinOf(s))}°` : '',
    ({ destroy: 'gone off screen', wrap: 'wraps round', bounce: 'bounces', keep: 'keeps going' } as Record<string, string>)[offOf(s)],
  ].filter(Boolean).join(' · '),
  warn: (s) => (!speedOf(s) && !spinOf(s) ? 'It doesn’t move: give it a speed.' : null),
  events: (s) => {
    const out = [event('create', [code(createCode(s))])];
    const spin = spinOf(s), off = offOf(s);
    const step = lines(
      spin ? `// it spins ${lit(spin)}° a frame (drawn turned; where it goes stays as set)\nself.angle += ${lit(spin)} * game.dt * 60;` : '',
      off === 'wrap' ? '// comes back on the other side of the screen' : '',
      off === 'bounce' ? '// bounces back in off the screen’s edges' : '',
    );
    const blocks = [...(step ? [code(step)] : []), ...(off === 'wrap' ? [block('wrapEdges')] : off === 'bounce' ? [block('bounceEdges')] : [])];
    if (blocks.length) out.push(event('step', blocks));
    if (off === 'destroy') out.push(event('offscreen', [block('destroySelf')]));
    return out;
  },
};
