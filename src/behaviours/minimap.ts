// behaviours/minimap.ts
// ------------------------------------------------------------
// 🗺 MINIMAP: a little map of the room in a corner of the screen -- the room's edges, a dot for each kind of thing you
// list ("Ant:#fff, Food:#3c3, Enemy:#e33", a node's name or a tag, then its colour), a brighter dot for the player, and
// (if you like) the rectangle the camera shows. Put it on any one node (a controller). Drawn on the screen, so it stays
// put when the camera moves.
//
// ZOOM 1 shows the whole room; 2 shows half of it (a quarter of its area), following the player (or, with none, the node
// it's on), kept inside the room. SQUARE has the room's shape; ROUND is a circle with the view inside it.
//
// The events it makes:
//   🖼 Draw on the screen    the map: frame, view rectangle, dots
//
// It keeps (self.vars._minimap, not saved): { show } -- set self.vars._minimap.show = false to hide it (a cutscene).
// Cheap per frame: the lists of things are looked up 4 times a second (kept out of what's saved), a frame only reads
// where each is and draws a dot.
// ------------------------------------------------------------
import type { BehaviourDef, SettingDef, Settings } from './types';
import { bool, code, event, lines, lit, num, q, text } from './make';

/** A kind of thing on the map: a node's name (or tag) and the colour of its dot. */
export interface Dot { name: string; colour: string }
const PALETTE = ['#ffffff', '#33cc33', '#ee3333', '#3399ff', '#ffcc33', '#cc66ff', '#ff9933', '#33dddd'];
const colourOk = (c: string) => /^#[0-9a-f]{3,8}$/i.test(c) || /^[a-z]{3,20}$/i.test(c);

/** "Ant:#fff, Food:#3c3, Enemy" (a name or tag, then its colour; none: the next colour of a set of eight) → dots, a name once. */
export function dotList(v: unknown): Dot[] {
  const out: Dot[] = [];
  for (const part of text(v as string).split(',')) {
    const p = part.trim();
    if (!p) continue;
    const i = p.lastIndexOf(':');
    const tail = i >= 0 ? p.slice(i + 1).trim() : '';
    const hasColour = i >= 0 && colourOk(tail);
    const name = (hasColour || (i >= 0 && !tail) ? p.slice(0, i) : p).replace(/\s+/g, ' ').trim();
    if (!name || out.some((o) => o.name === name)) continue;
    out.push({ name, colour: hasColour ? tail : PALETTE[out.length % PALETTE.length] });
  }
  return out;
}

const nameList = (d: SettingDef & { names?: true }): SettingDef => d;
const CORNERS = ['tl', 'tr', 'bl', 'br'];
const cornerOf = (s: Settings) => (CORNERS.includes(text(s.corner)) ? text(s.corner) : 'tr');
const colourOf = (v: unknown, fallback: string) => (colourOk(text(v as string)) ? text(v as string) : fallback);

function drawCode(s: Settings): string {
  const dots = dotList(s.dots), round = s.shape === 'round';
  const size = num(s.size, 120, 40, 600), margin = num(s.margin, 8, 0, 200), opacity = num(s.opacity, 80, 0, 100) / 100;
  const zoom = num(s.zoom, 1, 1, 16), dot = num(s.dotSize, 4, 1, 40);
  return lines(
    `// 🗺 Minimap: ${dots.map((d) => d.name).join(', ') || 'no dots yet'} · ${round ? 'round' : 'square'} · ${cornerOf(s)} corner · zoom ${lit(zoom)}`,
    '{',
    '  // what it keeps (self.vars._minimap.show: false hides it) and, out of what is saved, the lists it looked up',
    '  const m = self.vars._minimap || (self.vars._minimap = { show: true });',
    "  if (!('_c' in self.vars)) Object.defineProperty(self.vars, '_c', { value: { at: -1, lists: [], me: null }, enumerable: false, writable: true });",
    '  const c = self.vars._c;',
    '  if (m.show !== false) {',
    `    const dots = ${JSON.stringify(dots)};`,
    '    // 🔎 who is on it: looked up 4 times a second, not every frame',
    '    if (c.at < 0 || game.time < c.at || game.time - c.at >= 0.25) {',
    '      c.at = game.time;',
    '      c.lists = dots.map((d) => game.all(d.name));',
    `      c.me = ${text(s.player) ? `game.all(${q(text(s.player))})[0] || null` : 'game.controlled || null'};`,
    '    }',
    '    const W = Math.max(1, game.width), H = Math.max(1, game.height);',
    `    const zoom = ${lit(zoom)};`,
    '    // 🔭 the part of the room it shows: all of it, or a window round the player (kept inside the room)',
    '    const vw = W / zoom, vh = H / zoom;',
    '    const who = c.me && c.me.alive ? c.me : self;',
    '    const vx = zoom <= 1 ? 0 : Math.max(0, Math.min(W - vw, who.cx - vw / 2));',
    '    const vy = zoom <= 1 ? 0 : Math.max(0, Math.min(H - vh, who.cy - vh / 2));',
    '    // 📐 its box on the screen: the room\'s shape (square) or a circle, and how big a room pixel is on it',
    `    const S = ${lit(size)}, round = ${round ? 'true' : 'false'};`,
    '    const k = round ? S / Math.hypot(vw, vh) : S / Math.max(vw, vh);',
    '    const bw = round ? S : vw * k, bh = round ? S : vh * k;',
    `    const at = draw.anchor(${q(cornerOf(s))}, ${lit(margin)}, ${lit(margin)}, bw, bh);`,
    '    const ox = at.x + (bw - vw * k) / 2, oy = at.y + (bh - vh * k) / 2;',
    '    const mx = at.x + bw / 2, my = at.y + bh / 2, rad = bw / 2;',
    `    draw.alpha = ${lit(opacity)};`,
    '    // 🖼 the frame',
    '    if (round) {',
    `      draw.circle(mx, my, rad, ${q(colourOf(s.back, '#101820'))}, true);`,
    `      draw.rect(ox, oy, vw * k, vh * k, ${q(colourOf(s.room, '#243447'))}, true);`,
    `      draw.circle(mx, my, rad, ${q(colourOf(s.border, '#ffffff'))}, false);`,
    '    } else {',
    `      draw.rect(at.x, at.y, bw, bh, ${q(colourOf(s.back, '#101820'))}, true);`,
    `      draw.rect(at.x, at.y, bw, bh, ${q(colourOf(s.border, '#ffffff'))}, false);`,
    '    }',
    '    // ⚪ a dot for each, inside the view (a round map also keeps them inside its circle)',
    `    const d = ${lit(dot)};`,
    '    for (let i = 0; i < dots.length; i++) {',
    '      const list = c.lists[i];',
    '      for (let j = 0; j < list.length; j++) {',
    '        const o = list[j];',
    '        if (!o.alive) continue;',
    '        const px = ox + (o.cx - vx) * k, py = oy + (o.cy - vy) * k;',
    '        if (px < at.x || py < at.y || px > at.x + bw || py > at.y + bh) continue;',
    '        if (round && (px - mx) * (px - mx) + (py - my) * (py - my) > rad * rad) continue;',
    '        draw.rect(px - d / 2, py - d / 2, d, d, dots[i].colour, true);',
    '      }',
    '    }',
    '    // 👁 what the camera shows (kept inside the map)',
    bool(s.view) ? lines(
      '    {',
      '      const cx0 = Math.max(vx, game.camera.x), cy0 = Math.max(vy, game.camera.y);',
      '      const cx1 = Math.min(vx + vw, game.camera.x + game.camera.width), cy1 = Math.min(vy + vh, game.camera.y + game.camera.height);',
      `      if (cx1 > cx0 && cy1 > cy0) draw.rect(ox + (cx0 - vx) * k, oy + (cy0 - vy) * k, (cx1 - cx0) * k, (cy1 - cy0) * k, ${q(colourOf(s.viewColour, '#ffffff'))}, false);`,
      '    }',
    ) : '    // (the camera rectangle is off)',
    '    // ⭐ the player, last and a little bigger',
    `    ${bool(s.showMe) ? lines(
      'if (c.me && c.me.alive) {',
      '      const px = ox + (c.me.cx - vx) * k, py = oy + (c.me.cy - vy) * k;',
      `      draw.circle(Math.max(at.x, Math.min(at.x + bw, px)), Math.max(at.y, Math.min(at.y + bh, py)), d * 0.8 + 1, ${q(colourOf(s.playerColour, '#ffd400'))}, true);`,
      '    }',
    ) : '// (the player\'s dot is off)'}`,
    '    draw.alpha = 1;',
    '  }',
    '}',
  );
}

export const minimap: BehaviourDef = {
  id: 'minimap',
  icon: '🗺',
  name: 'Minimap',
  group: '✨ Looks & effects',
  what: 'A little map of the room in a corner of the screen: dots for the things you list, the player, and the camera’s view.',
  words: 'minimap mini map radar corner room overview hud dots player compass scanner',
  help: [
    'Put it on any ONE node (a controller). It draws on the screen, so it stays in its corner when the camera moves.',
    'DOTS: “Ant:#fff, Food:#3c3, Enemy:#e33” — a node’s name or a tag, then the colour of its dot. No colour: it takes the next one.',
    'The PLAYER gets a brighter dot: name a node, or leave it blank for the one the player controls. ZOOM 1 shows the whole room; 2 shows half of it, following the player. SQUARE has the room’s shape; ROUND is a circle.',
    'It looks things up 4 times a second and each frame only draws dots, so hundreds are fine. self.vars._minimap.show = false hides it (a cutscene).',
  ],
  settings: [
    nameList({ key: 'dots', label: 'Dots (name:colour)', kind: 'text', default: '', blank: 'e.g. Ant:#fff, Food:#3c3, Enemy:#e33', names: true, hint: 'A node’s name or a tag, then its colour. Separated by commas.' }),
    { key: 'player', label: 'Player (node)', kind: 'text', default: '', blank: 'the one you control', hint: 'Its brighter dot, and what a zoomed map follows. Blank: the one the player controls.' },
    { key: 'showMe', label: 'Show the player’s dot', kind: 'bool', default: true },
    { key: 'playerColour', label: 'Player’s colour', kind: 'text', default: '#ffd400', shown: (s) => bool(s.showMe) },
    { key: 'corner', label: 'Corner', kind: 'choice', default: 'tr', options: [['tl', '↖ top left'], ['tr', '↗ top right'], ['bl', '↙ bottom left'], ['br', '↘ bottom right']] },
    { key: 'shape', label: 'Shape', kind: 'choice', default: 'square', options: [['square', '⬛ square (the room’s shape)'], ['round', '⚫ round']] },
    { key: 'size', label: 'Size (px)', kind: 'number', default: 120, min: 40, max: 600 },
    { key: 'margin', label: 'Gap from the edge (px)', kind: 'number', default: 8, min: 0, max: 200 },
    { key: 'opacity', label: 'Opacity (%)', kind: 'number', default: 80, min: 0, max: 100 },
    { key: 'zoom', label: 'Zoom', kind: 'number', default: 1, min: 1, max: 16, hint: '1: the whole room. 2: half of it, following the player.' },
    { key: 'dotSize', label: 'Dot size (px)', kind: 'number', default: 4, min: 1, max: 40 },
    { key: 'view', label: 'Show the camera’s view', kind: 'bool', default: true, hint: 'A rectangle for what the screen shows now.' },
    { key: 'viewColour', label: 'View colour', kind: 'text', default: '#ffffff', shown: (s) => bool(s.view) },
    { key: 'back', label: 'Background colour', kind: 'text', default: '#101820' },
    { key: 'room', label: 'Room colour (round)', kind: 'text', default: '#243447', shown: (s) => s.shape === 'round' },
    { key: 'border', label: 'Border colour', kind: 'text', default: '#ffffff' },
  ],
  summary: (s) => [
    dotList(s.dots).map((d) => d.name).join(', ') || 'no dots',
    s.shape === 'round' ? 'round' : 'square',
    cornerOf(s),
    num(s.zoom, 1, 1, 16) > 1 ? `zoom ${lit(num(s.zoom, 1, 1, 16))}` : '',
  ].filter(Boolean).join(' · '),
  warn: (s) => (dotList(s.dots).length ? null : '🗺 List what to show as dots (Ant:#fff, Food:#3c3).'),
  events: (s) => [event('drawGui', [code(drawCode(s))])],
};
