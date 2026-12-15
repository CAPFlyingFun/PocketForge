// behaviours/fogOfWar.ts
// ------------------------------------------------------------
// 🌫 FOG OF WAR: the room is dark except round the hero. Put it on the hero. Where the hero has been stays revealed
// (CLEAR), or stays dim (DIM), or lights up and slowly fades back to dim (FADE).
//
// HOW IT'S DRAWN (cheap): the room is cut into a coarse grid (CELL px; never more than 256 x 256 cells). The fog is ONE
// small picture, a pixel per cell (its colour = the fog's colour, its alpha = how dark that cell is), made again at most
// 20 times a second and only when something changed; a frame is a single drawImage of it, scaled up and smoothed, so
// the edges are soft and a big room costs the same as a small one. Drawn in 'drawGui' (on top of the room and the day
// & night overlay), placed by the camera (x, y, zoom). Not drawn in a 3D room (no flat camera).
//
// WHAT IT KEEPS: self.vars._fc (the grid; not enumerable, so not saved with the node).
//   game.vars._fog              { c, r, cell, s } -- the explored cells as a string of 0/1 (c columns, r rows). Put "_fog" in
//                               💾 Save slots' variable list and the explored map is saved and comes back. Loading a save
//                               (anything that replaces game.vars._fog) is picked up on the next frame. Turn PERSIST off to skip.
//   game.vars.exploredPercent   0..100 of the room's cells seen so far.
// REVEAL RADIUS: the setting, or (if you name a game variable, e.g. "torchRadius", or one on this node) that variable's
//   value while it is a number above 0 -- a torch upgrade changes how far you see.
// 📨 It sends "explored 25", "explored 50"... (the milestones you list) to this node once each, as the percent is reached.
// Works with the room's size (game.width / game.height).
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { bool, code, event, lines, lit, messageEvent, num, text } from './make';

const radiusOf = (s: Settings) => num(s.radius, 160, 8, 4000);
const cellOf = (s: Settings) => num(s.cell, 32, 4, 512);
const darkOf = (s: Settings) => num(s.darkness, 95, 0, 100);
const dimOf = (s: Settings) => num(s.dim, 55, 0, 100);
const softOf = (s: Settings) => num(s.soft, 40, 0, 95);
const fadeOf = (s: Settings) => num(s.fadeSeconds, 6, 0.5, 600);
const MEMORY = ['keep', 'dim', 'fade'];
const memoryOf = (s: Settings) => (MEMORY.includes(text(s.memory)) ? text(s.memory) : 'dim');
/** The fog's colour as a "#rrggbb" (else a near-black blue); returned as [r, g, b]. */
export function fogRgb(s: Settings): [number, number, number] {
  let h = text(s.colour).replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) h = '05060f';
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
/** "25, 50, 75, 100" → [25, 50, 75, 100] (1..100, once each, in order). */
export function milestones(v: unknown): number[] {
  const out: number[] = [];
  for (const p of text(v as string).split(',')) {
    const n = Math.round(Number(p.trim()));
    if (p.trim() && Number.isFinite(n) && n >= 1 && n <= 100 && !out.includes(n)) out.push(n);
  }
  return out.sort((a, b) => a - b);
}
const ident = (v: unknown) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(text(v as string)) ? text(v as string) : '');

function stepCode(s: Settings): string {
  const ms = milestones(s.milestones), rv = ident(s.radiusVar), mem = memoryOf(s), persist = bool(s.persist);
  const [r, g, b] = fogRgb(s);
  return lines(
    `// 🌫 Fog of war: ${lit(radiusOf(s))} px of sight, cells of ${lit(cellOf(s))} px, explored areas ${mem === 'keep' ? 'stay clear' : mem === 'dim' ? 'stay dim' : 'fade back to dim'}`,
    '{',
    "  if (!('_fc' in self.vars)) Object.defineProperty(self.vars, '_fc', { value: null, enumerable: false, writable: true });",
    '  const W = Math.max(1, game.width), H = Math.max(1, game.height), now = game.time;',
    `  const cell = Math.max(${lit(cellOf(s))}, W / 256, H / 256);`,
    '  const cols = Math.max(1, Math.ceil(W / cell)), rows = Math.max(1, Math.ceil(H / cell));',
    '  let c = self.vars._fc;',
    '  if (!c || c.cols !== cols || c.rows !== rows || c.cell !== cell) {',
    '    c = self.vars._fc = { cols, rows, cell, seen: new Uint8Array(cols * rows), t: new Float32Array(cols * rows), count: 0, dirty: true, sent: {}, ref: null, saveAt: -1, changed: false, at: -9, hx: 0, hy: 0, img: null, off: null };',
    '  }',
    persist ? lines(
      '  // 💾 a saved map was loaded (game.vars._fog replaced): take it',
      '  const fv = game.vars._fog;',
      '  if (fv && fv !== c.ref && fv.c === cols && fv.r === rows && typeof fv.s === \'string\' && fv.s.length === cols * rows) {',
      '    c.count = 0;',
      '    for (let i = 0; i < fv.s.length; i++) { const v = fv.s.charCodeAt(i) === 49 ? 1 : 0; c.seen[i] = v; c.t[i] = v ? -1e9 : 0; c.count += v; }',
      '    c.ref = fv; c.dirty = true;',
      `    for (const m of ${JSON.stringify(ms)}) if (c.count * 100 >= m * cols * rows) c.sent[m] = 1;`,
      '  }',
    ) : '  // (the map is not kept in game.vars._fog)',
    '  const hx = self.x + self.w / 2, hy = self.y + self.h / 2;',
    '  let R = ' + lit(radiusOf(s)) + ';',
    rv ? `  { const rvv = Number(self.vars.${rv} !== undefined ? self.vars.${rv} : game.vars.${rv}); if (rvv > 0 && isFinite(rvv)) R = rvv; }` : '  // (no reveal-radius variable)',
    '  // 👁 reveal the cells within sight (a few times a second, or as soon as it moves to another cell)',
    '  const cx = Math.floor(hx / cell), cy = Math.floor(hy / cell);',
    '  if (cx !== c.hx || cy !== c.hy || c.R !== R || now - c.seenAt >= 0.2 || now < c.seenAt) {',
    '    c.hx = cx; c.hy = cy; c.R = R; c.seenAt = now;',
    '    const x0 = Math.max(0, Math.floor((hx - R) / cell)), x1 = Math.min(cols - 1, Math.floor((hx + R) / cell));',
    '    const y0 = Math.max(0, Math.floor((hy - R) / cell)), y1 = Math.min(rows - 1, Math.floor((hy + R) / cell));',
    '    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {',
    '      const dx = (i + 0.5) * cell - hx, dy = (j + 0.5) * cell - hy;',
    '      if (dx * dx + dy * dy > R * R) continue;',
    '      const k = j * cols + i;',
    '      c.t[k] = now;',
    '      if (!c.seen[k]) { c.seen[k] = 1; c.count++; c.changed = true; }',
    '    }',
    '    c.dirty = true;',
    '  }',
    '  // 📊 how much is explored: the variable, and the 📨 milestones, once each',
    '  const pct = Math.floor(c.count * 100 / (cols * rows));',
    '  game.vars.exploredPercent = pct;',
    ms.length ? lines(
      `  for (const m of ${JSON.stringify(ms)}) if (pct >= m && !c.sent[m]) { c.sent[m] = 1; game.send('explored ' + m, self); }`,
    ) : '  // (no milestones)',
    persist ? lines(
      '  // 💾 keep the map in game.vars._fog (a string of 0/1), at most once a second, only when it changed',
      '  if (c.changed && (c.saveAt < 0 || now < c.saveAt || now - c.saveAt >= 1)) {',
      '    c.saveAt = now; c.changed = false;',
      '    const a = new Array(cols * rows);',
      '    for (let i = 0; i < a.length; i++) a[i] = c.seen[i] ? \'1\' : \'0\';',
      '    c.ref = game.vars._fog = { c: cols, r: rows, cell, s: a.join(\'\') };',
      '  }',
    ) : '',
    '  // 🖼 the fog picture: a pixel a cell, made again (20 a second at most) when something changed' + (mem === 'fade' ? ' or while cells fade' : ''),
    `  if (typeof document !== 'undefined' && (c.dirty || ${mem === 'fade' ? 'true' : 'false'}) && (now - c.at >= 0.05 || now < c.at)) {`,
    '    c.at = now; c.dirty = false;',
    '    if (!c.off) {',
    "      c.off = document.createElement('canvas'); c.off.width = cols; c.off.height = rows;",
    "      c.octx = c.off.getContext('2d'); c.img = c.octx.createImageData(cols, rows);",
    `      for (let i = 0; i < cols * rows; i++) { c.img.data[i * 4] = ${r}; c.img.data[i * 4 + 1] = ${g}; c.img.data[i * 4 + 2] = ${b}; }`,
    '    }',
    '    const d = c.img.data;',
    `    const dark = ${lit(darkOf(s) / 100)}, dim = ${lit(dimOf(s) / 100)}, inner = R * (1 - ${lit(softOf(s) / 100)});`,
    '    const R2 = R * R;',
    '    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {',
    '      const k = j * cols + i;',
    '      let base;',
    mem === 'keep' ? '      base = c.seen[k] ? 0 : dark;'
      : mem === 'dim' ? '      base = c.seen[k] ? dim : dark;'
        : lines(
          '      if (!c.seen[k]) base = dark;',
          `      else base = dim * Math.min(1, Math.max(0, (now - c.t[k]) / ${lit(fadeOf(s))}));`,
        ),
    '      // the live light round the hero: clear at the middle, easing to the base darkness at the edge of its sight',
    '      const dx = (i + 0.5) * cell - hx, dy = (j + 0.5) * cell - hy, q = dx * dx + dy * dy;',
    '      if (q < R2 && base > 0) {',
    '        const e = Math.sqrt(q);',
    '        const f = e <= inner ? 0 : (e - inner) / Math.max(1e-6, R - inner);',
    '        base *= f * f * (3 - 2 * f);',
    '      }',
    '      d[k * 4 + 3] = Math.round(base * 255);',
    '    }',
    '    c.octx.putImageData(c.img, 0, 0);',
    '  }',
    '}',
  );
}

function drawCode(): string {
  return lines(
    '// 🌫 Fog of war: one scaled picture of the fog, over the room (and the day & night overlay)',
    '{',
    '  const c = self.vars._fc;',
    '  if (c && c.off) {',
    '    const cam = game.camera, z = cam.zoom || 1, ctx = draw.ctx;',
    '    ctx.save();',
    '    ctx.imageSmoothingEnabled = true;',
    '    ctx.drawImage(c.off, 0, 0, c.cols, c.rows, -cam.x * z, -cam.y * z, c.cols * c.cell * z, c.rows * c.cell * z);',
    '    ctx.restore();',
    '  }',
    '}',
  );
}

export const fogOfWar: BehaviourDef = {
  id: 'fogOfWar',
  icon: '🌫',
  name: 'Fog of war',
  group: '✨ Looks & effects',
  what: 'The room is dark except round the hero; places the hero has been stay revealed (or dim, or fade back to dim).',
  words: 'fog of war fog dark darkness explore explored reveal revealed map unexplored sight vision radius hidden hide shroud mist minimap exploration percent discovered',
  help: [
    'Put it on the HERO. The room is dark except a soft round of sight round it (RADIUS). Cells it has seen stay revealed: CLEAR (fully lit), DIM (shadowed) or FADE (lit when seen, then slowly dimming).',
    'The fog is a coarse grid (CELL px) drawn as one smoothed picture, so even a big room is cheap. It uses the room’s size.',
    'REVEAL RADIUS VARIABLE: name a game variable (or one on this node) and its value is the radius while it is above 0 — a torch upgrade sees further.',
    'PERSIST keeps the explored map in the game variable _fog: add “_fog” to 💾 Save slots’ variables and it is saved and comes back. The variable exploredPercent holds 0–100.',
    'MILESTONES: it sends 📨 “explored 25”, “explored 50”… to this node, once each, as that much of the room is seen. Not drawn in a 3D room.',
  ],
  settings: [
    { key: 'radius', label: 'Sight radius (px)', kind: 'number', default: 160, min: 8, max: 4000 },
    { key: 'radiusVar', label: 'Radius variable', kind: 'text', default: '', blank: 'e.g. torchRadius', hint: 'A game variable (or one on this node) that sets the radius while it is above 0.' },
    { key: 'cell', label: 'Cell size (px)', kind: 'number', default: 32, min: 4, max: 512, hint: 'Bigger is cheaper and blockier (smoothed). The grid never has more than 256 × 256 cells.' },
    { key: 'soft', label: 'Soft edge (%)', kind: 'number', default: 40, min: 0, max: 95 },
    { key: 'darkness', label: 'Unexplored darkness (%)', kind: 'number', default: 95, min: 0, max: 100 },
    { key: 'memory', label: 'Explored areas', kind: 'choice', default: 'dim', options: [['keep', '💡 stay clear'], ['dim', '🌓 stay dim'], ['fade', '⏳ fade back to dim']] },
    { key: 'dim', label: 'Dim darkness (%)', kind: 'number', default: 55, min: 0, max: 100, shown: (s) => memoryOf(s) !== 'keep' },
    { key: 'fadeSeconds', label: 'Fade time (s)', kind: 'number', default: 6, min: 0.5, max: 600, shown: (s) => memoryOf(s) === 'fade' },
    { key: 'colour', label: 'Fog colour', kind: 'color', default: '#05060f' },
    { key: 'persist', label: 'Keep the map in _fog (for Save slots)', kind: 'bool', default: true },
    { key: 'milestones', label: 'Explored % milestones', kind: 'text', default: '25, 50, 75, 100', blank: 'e.g. 25, 50, 100', hint: 'Each sends 📨 “explored N” once.' },
  ],
  summary: (s) => [
    `sight ${lit(radiusOf(s))} px`,
    memoryOf(s) === 'keep' ? 'explored clear' : memoryOf(s) === 'dim' ? 'explored dim' : 'explored fades',
    bool(s.persist) ? 'saved in _fog' : '',
  ].filter(Boolean).join(' · '),
  warn: (s) => (darkOf(s) <= 0 ? 'The unexplored dark is 0%: there is no fog to see.' : null),
  events: (s) => [
    event('step', [code(stepCode(s))]),
    event('drawGui', [code(drawCode())]),
    ...milestones(s.milestones).map((m) => messageEvent(`explored ${m}`, `Sent once, when ${m}% of the room has been seen.`)),
  ],
};
