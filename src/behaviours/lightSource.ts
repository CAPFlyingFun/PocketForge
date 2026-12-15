// behaviours/lightSource.ts
// ------------------------------------------------------------
// 🔦 LIGHT SOURCE: an object glows with a soft round light -- a torch, a lamp, a campfire, a firefly -- and, while
// the 🌗 day & night overlay is on, it lights up the dark round itself.
//
// HOW IT'S DRAWN, AND THE ONE LIMIT (read this before changing it):
//   The overlay (dayNight.draw) is painted over the room AFTER every 'draw' event and BEFORE every 'drawGui' event
//   (runtime.ts: runDraws('draw') ... dayNight.draw ... drawHud -> runDraws('drawGui')). So a glow drawn in a
//   'draw' event would just be darkened with everything else. This behaviour draws in a 'drawGui' event instead --
//   on top of the overlay -- placing itself by the camera (game.camera x, y, zoom).
//   A TRUE cut-out (erasing the darkness) is impossible there: the overlay is already part of the same picture as
//   the room, and erasing it would erase the room too. So the light is an ADDITIVE radial gradient ('lighter')
//   whose strength follows how dark the overlay is right now (game.dayNight.tint().darkness), in the light's colour:
//   the dark round it is lifted back toward the room's colours, softly, and it is stronger the darker it is. By day
//   (or with the clock off) it is a faint glow, or nothing with "only at night".
//   Not drawn in a 3D room (there is no flat camera to place it by) -- nothing breaks, it just isn't seen.
//
// What it keeps about a copy: self.vars._light (its own flicker moment, so a crowd of torches isn't in step).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, indent, lines, lit, num } from './make';

const radiusOf = (s: Settings) => num(s.radius, 120, 8, 2000);
const strengthOf = (s: Settings) => num(s.strength, 80, 0, 100);
const flickerOf = (s: Settings) => num(s.flicker, 15, 0, 100);
const speedOf = (s: Settings) => num(s.speed, 1, 0.1, 10);
const offsetOf = (s: Settings) => num(s.offsetY, 0, -1000, 1000);
/** The colour as [r, g, b]: a #rgb or #rrggbb, else a warm yellow. */
export function rgbOf(s: Settings): [number, number, number] {
  let h = typeof s.colour === 'string' ? s.colour.trim().replace(/^#/, '') : '';
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) h = 'ffd27a';
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function drawCode(s: Settings): string {
  const [r, g, b] = rgbOf(s);
  const night = bool(s.onlyNight);
  return lines(
    `// 🔦 Light source: a soft light of ${lit(radiusOf(s))} px${night ? ', only at night' : ''} -- drawn on top of the day & night overlay`,
    '// (an additive glow: it lifts the dark round it back toward the room\'s colours; the overlay itself can\'t be erased)',
    '{',
    '  // how dark it is: the overlay\'s own darkness (0..1) while day & night is on, else the isNight variable',
    '  const dn = game.dayNight;',
    '  const dark = dn && dn.enabled ? dn.tint().darkness : (Number(game.vars.isNight) ? 1 : 0);',
    night ? '  if (dark > 0.01) {' : '  {',
    indent(lines(
      '// its own moment in the flicker (a crowd isn\'t in step)',
      'const L = self.vars._light || (self.vars._light = { at: Math.random() * 100 });',
      `const t = game.time * ${lit(speedOf(s))} + L.at;`,
      'const n = 0.5 * Math.sin(t * 13) + 0.3 * Math.sin(t * 7.3 + 1.7) + 0.2 * Math.sin(t * 23 + 4.1);',
      `const flick = 1 - ${lit(flickerOf(s) / 100)} * (0.5 + 0.5 * n);`,
      '// where it is on the screen (the camera: top left in the room, and its zoom)',
      'const cam = game.camera, z = cam.zoom || 1;',
      `const sx = ((self.x + self.w / 2) - cam.x) * z, sy = ((self.y + self.h / 2 + ${lit(offsetOf(s))}) - cam.y) * z;`,
      `const rad = ${lit(radiusOf(s))} * z * (0.96 + 0.04 * flick);`,
      '// by night all of it; by day a faint glow' + (night ? ' (never: only at night)' : ''),
      `const k = ${lit(strengthOf(s) / 100)} * flick * ${night ? 'dark' : '(0.25 + 0.75 * dark)'};`,
      'const ctx = draw.ctx;',
      'if (k > 0.002 && rad > 1 && sx + rad > 0 && sy + rad > 0 && sx - rad < game.viewW && sy - rad < game.viewH) {',
      '  ctx.save();',
      '  ctx.globalCompositeOperation = \'lighter\';',
      '  const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);',
      `  gr.addColorStop(0, 'rgba(${r},${g},${b},' + Math.min(1, k) + ')');`,
      `  gr.addColorStop(0.45, 'rgba(${r},${g},${b},' + Math.min(1, k * 0.45) + ')');`,
      `  gr.addColorStop(1, 'rgba(${r},${g},${b},0)');`,
      '  ctx.fillStyle = gr;',
      '  ctx.fillRect(sx - rad, sy - rad, rad * 2, rad * 2);',
      '  ctx.restore();',
      '}',
    ), '  '),
    '  }',
    '}',
  );
}

export const lightSource: BehaviourDef = {
  id: 'lightSource',
  icon: '🔦',
  name: 'Light source',
  group: '✨ Looks & effects',
  what: 'Glows with a soft round light, and lights up the dark round it while day & night is on — a torch, a lamp, a campfire.',
  words: 'light source lamp torch lantern campfire candle glow flashlight night dark darkness lit radial flicker firefly day night illuminate',
  help: [
    'It glows with a soft round light of the radius and colour you give, with a little flicker if you like (a torch, a candle) or none (a street lamp).',
    'With 🌗 Day & night on, it lifts the dark round it back, more the darker it is. “Only at night” shows it only then (it reads the day & night clock, or the isNight variable).',
    'It is drawn over the dark as a soft additive light: it brightens and warms the dark round it but can’t cut a perfectly clear hole in it. It only draws; where it touches stays the same. Not drawn in a 3D room.',
  ],
  settings: [
    { key: 'radius', label: 'Radius (px)', kind: 'number', default: 120, min: 8, max: 2000 },
    { key: 'colour', label: 'Colour', kind: 'color', default: '#ffd27a' },
    { key: 'strength', label: 'Strength (%)', kind: 'number', default: 80, min: 0, max: 100 },
    { key: 'flicker', label: 'Flicker (%)', kind: 'number', default: 15, min: 0, max: 100, hint: '0: steady, like a street lamp.' },
    { key: 'speed', label: 'Flicker speed', kind: 'number', default: 1, min: 0.1, max: 10, shown: (s) => flickerOf(s) > 0 },
    { key: 'offsetY', label: 'Lower the light by (px)', kind: 'number', default: 0, min: -1000, max: 1000, hint: 'Negative: higher (a lamp on a pole).' },
    { key: 'onlyNight', label: 'Only at night', kind: 'bool', default: true },
  ],
  summary: (s) => [
    `${lit(radiusOf(s))} px light`,
    flickerOf(s) > 0 ? `flickers ${lit(flickerOf(s))}%` : 'steady',
    bool(s.onlyNight) ? 'only at night' : 'always',
  ].join(' · '),
  warn: (s) => (!strengthOf(s) ? 'It gives no light: give it a strength.' : null),
  events: (s) => [event('drawGui', [code(drawCode(s))])],
};
