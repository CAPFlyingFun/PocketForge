// create/genres/stealth.ts
// ------------------------------------------------------------
// 🥷 STEALTH: a top-down building seen from above (a portrait room, 430 x 600) with grey walls making four corridors that
// zig-zag from the bottom to the top. Guards patrol fixed routes, each with a drawn vision CONE (a fan of rays, each
// stopped by the first wall it meets). Stay in a cone for one whole second and you're caught: a life is lost and you go
// back to the start. 🌿 Bushes hide you (invisible while you stand in one). Grab the 💎 and walk out of the 🚪.
//
// Everything lives in a few code blocks: the walls are a list of rectangles (WALLS) used to draw, to stop the player and
// to block a guard's sight; guard routes are lists of waypoints (ROUTES). State is on game.vars (seen, grace, loot, note…)
// and on each guard's own vars (k route, i next waypoint, f facing in radians, sees). GAME TUNING throughout.
// ------------------------------------------------------------
import type { GenreDef } from '../genreKit';
import { opt, own, rules, set, looks, roomAt } from '../genreKit';
import { filledNumber } from '../../workflows/engine';

/** The room, a phone held upright. */
const W = 430;
const H = 600;
/** Walls as [x, y, w, h]: three long walls, each with a gap at one end, so the corridors zig-zag up the room. */
const WALLS: [number, number, number, number][] = [[0, 440, 300, 16], [130, 300, 300, 16], [0, 170, 300, 16]];
/** Guard routes (waypoints, a loop back to the first), in the order guards are added: one guard patrols the second corridor. */
const ROUTES: [number, number][][] = [
  [[40, 380], [390, 380]],
  [[40, 240], [390, 240]],
  [[40, 520], [390, 520]],
  [[40, 110], [300, 110]],
];
/** Where the player starts (inside a bush, so a restart is safe), and the loot and the exit. */
const START: [number, number] = [40, 570];
const LOOT_AT: [number, number] = [50, 45];
const EXIT_AT: [number, number] = [395, 50];
/** Bushes: places to hide, a few in every corridor. */
const BUSHES: [number, number][] = [START, [200, 575], [370, 470], [230, 420], [100, 330], [150, 285], [330, 200], [330, 150], [150, 45], [250, 40]];
/** How far a guard sees (px) by the answer, and how fast guards walk (px a second). */
const RANGES: [string, string, number][] = [['short', 'short (80)', 80], ['normal', 'normal (130)', 130], ['long', 'long (190)', 190]];
const SPEEDS: [string, string, number][] = [['slow', 'slow', 45], ['normal', 'normal', 70], ['fast', 'fast', 105]];
/** A cone is this wide each side of where the guard looks (degrees); the player's speed (px a second) and size; seconds seen = caught. */
const HALF_DEG = 35;
const HERO_SPEED = 150;
const HERO_R = 11;
const SEEN_FOR = 1;

/** The walls and the two checks everything shares: is a place inside a wall (or out of the room), and can two places see each other. */
const WORLD = [
  `const WALLS = ${JSON.stringify(WALLS)};`,
  `const solid = (x, y, r) => x < r || y < r || x > ${W} - r || y > ${H} - r || WALLS.some(([a, b, c, d]) => x > a - r && x < a + c + r && y > b - r && y < b + d + r);`,
  'const clear = (x1, y1, x2, y2) => { const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 6); for (let i = 1; i < n; i++) { const t = i / n; if (solid(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 0)) return false; } return true; };',
  'const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };',
].join('\n');

/** 🏢 The level starts: state set, the guards sent out on their routes. */
const LEVEL_START = [
  '// 🏢 THE LEVEL: state kept on game.vars, the guards (as many as were asked for) placed at the start of their routes.',
  `const ROUTES = ${JSON.stringify(ROUTES)};`,
  'const v = game.vars;',
  'v.seen = 0; v.grace = 1; v.loot = 0; v.won = 0; v.note = \'\'; v.noteT = 0;',
  'for (let i = 0; i < Number(v.guards); i++) {',
  '  const r = ROUTES[i % ROUTES.length]; const n = game.spawn(\'Guard\', r[0][0] - 17, r[0][1] - 17);',
  '  if (n) { n.vars.k = i % ROUTES.length; n.vars.i = 1; n.vars.wait = 0; n.vars.sees = 0; n.vars.f = Math.atan2(r[1][1] - r[0][1], r[1][0] - r[0][0]); }',
  '}',
].join('\n');

/** 📊 Each frame: the note's timer, and the line at the top (lives, loot, exit). */
const LEVEL_STEP = [
  '// 📊 The top line and the note that fades after a moment.',
  'const v = game.vars;',
  'if (v.noteT > 0) { v.noteT -= game.dt; if (v.noteT <= 0 && !v.won) v.note = \'\'; }',
  'const open = !Number(v.need) || v.loot;',
  'v.hud = \'❤️ \' + game.lives + \'     💎 \' + (v.loot ? \'got it\' : Number(v.need) ? \'needed\' : \'optional\') + \'     🚪 \' + (open ? \'open\' : \'locked\');',
].join('\n');

/** 🧱 The floor plan and each guard's vision cone, drawn under everything: a fan of rays, each stopped by the first wall. */
const LEVEL_DRAW = [
  '// 🧱 WALLS and 👁 CONES: the walls as grey blocks; each cone a fan of translucent rays that stop at walls (yellow; red when it sees you).',
  WORLD,
  `const HALF = ${HALF_DEG} * Math.PI / 180; const RANGE = Number(game.vars.range);`,
  'for (const [a, b, c, d] of WALLS) { draw.rect(a, b, c, d, \'#5d6372\', true); draw.rect(a, b, c, 4, \'#9aa0b0\', true); }',
  'if (RANGE > 0) for (const gd of game.all(\'Guard\')) {',
  '  const gx = gd.x + gd.w / 2, gy = gd.y + gd.h / 2, f = Number(gd.vars.f);',
  '  const col = gd.vars.sees ? \'rgba(255,70,70,0.24)\' : \'rgba(255,230,90,0.20)\';',
  '  for (let k = 0; k <= 16; k++) {',
  '    const a = f - HALF + (2 * HALF) * k / 16; let d = 0;',
  '    while (d < RANGE && !solid(gx + Math.cos(a) * (d + 6), gy + Math.sin(a) * (d + 6), 0)) d += 6;',
  '    draw.line(gx, gy, gx + Math.cos(a) * d, gy + Math.sin(a) * d, col, 12);',
  '  }',
  '}',
].join('\n');

/** 👁 The alert meter over the player: fills while a guard has you in sight. */
const LEVEL_METER = [
  '// 👁 THE ALERT METER: a little bar over the player that fills while you are being seen.',
  'const v = game.vars; const h = game.all(\'Hero\')[0];',
  'if (h && v.seen > 0.02) { const x = h.x + h.w / 2 - 16, y = h.y - 12; draw.rect(x, y, 32, 6, \'#000000\', true); draw.rect(x + 1, y + 1, 30 * Math.min(1, v.seen / ' + SEEN_FOR + '), 4, \'#ff4d4d\', true); }',
].join('\n');

/** 🥷 The player: walks toward the finger, hides in bushes, takes the loot, leaves by the door, and is caught after a second in view. */
const HERO_STEP = [
  '// 🥷 YOU: touch (or hold) anywhere and you walk toward your finger, stopped by walls. In a bush you are invisible.',
  '// A guard that has you in its cone for ' + SEEN_FOR + ' second catches you: a life lost, back to the start.',
  WORLD,
  'const v = game.vars, dt = game.dt;',
  'if (v.won) return;',
  'if (v.grace > 0) v.grace -= dt;',
  'let x = self.x + self.w / 2, y = self.y + self.h / 2;',
  'if (game.pointer.down) {',
  '  const dx = game.pointer.x - x, dy = game.pointer.y - y, d = Math.hypot(dx, dy);',
  '  if (d > 3) { const s = Math.min(d, ' + HERO_SPEED + ' * dt); const nx = x + dx / d * s, ny = y + dy / d * s; if (!solid(nx, y, ' + HERO_R + ')) x = nx; if (!solid(x, ny, ' + HERO_R + ')) y = ny; }',
  '}',
  'self.x = x - self.w / 2; self.y = y - self.h / 2;',
  '// hiding: in a bush you cannot be seen',
  'const hid = game.all(\'Bush\').some((b) => Math.hypot(b.x + b.w / 2 - x, b.y + b.h / 2 - y) < 28);',
  'v.hid = hid ? 1 : 0; self.alpha = hid ? 0.45 : 1;',
  '// the loot and the door',
  'for (const l of game.all(\'Loot\')) if (Math.hypot(l.x + l.w / 2 - x, l.y + l.h / 2 - y) < 26) { v.loot = 1; v.note = \'💎 Got it! Now the exit\'; v.noteT = 2; l.burst(\'sparks\'); l.destroy(); }',
  'const open = !Number(v.need) || v.loot;',
  'for (const e of game.all(\'Exit\')) {',
  '  e.alpha = open ? 1 : 0.45;',
  '  if (Math.hypot(e.x + e.w / 2 - x, e.y + e.h / 2 - y) < 30) {',
  '    if (open) { v.won = 1; v.note = \'🚪 You got away!\'; return; }',
  '    if (v.noteT <= 0) { v.note = \'🔒 Get the 💎 first!\'; v.noteT = 1.2; }',
  '  }',
  '}',
  '// sight: a guard sees you when you are in range, inside its cone, not hidden, and no wall is between',
  'const RANGE = Number(v.range), HALF = ' + HALF_DEG + ' * Math.PI / 180;',
  'let seen = false;',
  'for (const gd of game.all(\'Guard\')) {',
  '  const gx = gd.x + gd.w / 2, gy = gd.y + gd.h / 2, d = Math.hypot(x - gx, y - gy);',
  '  let sees = false;',
  '  if (!hid && v.grace <= 0 && RANGE > 0 && d <= RANGE) {',
  '    const df = Math.abs(wrap(Math.atan2(y - gy, x - gx) - Number(gd.vars.f)));',
  '    if ((df <= HALF || d < 24) && clear(gx, gy, x, y)) sees = true;',
  '  }',
  '  gd.vars.sees = sees ? 1 : 0; if (sees) seen = true;',
  '}',
  'v.seen = seen ? v.seen + dt : Math.max(0, v.seen - 1.5 * dt);',
  'if (v.seen >= ' + SEEN_FOR + ') {',
  '  v.seen = 0; v.grace = 1.5; v.note = \'👀 Spotted!\'; v.noteT = 1.5;',
  '  self.x = ' + START[0] + ' - self.w / 2; self.y = ' + START[1] + ' - self.h / 2;',
  '  game.lives -= 1;',
  '}',
].join('\n');

/** 💂 A guard: walks its route, waits a moment at each end, turns to face where it is going next. */
const GUARD_STEP = [
  '// 💂 A GUARD: walks to its next waypoint, waits a moment, turns round and walks to the one after. Its cone is drawn from where it faces.',
  `const ROUTES = ${JSON.stringify(ROUTES)};`,
  'const v = self.vars, g = game.vars, dt = game.dt;',
  'const r = ROUTES[v.k] || ROUTES[0]; const t = r[v.i % r.length];',
  'let x = self.x + self.w / 2, y = self.y + self.h / 2;',
  'const want = Math.atan2(t[1] - y, t[0] - x);',
  'if (v.wait > 0) v.wait -= dt;',
  'else {',
  '  const d = Math.hypot(t[0] - x, t[1] - y), s = Number(g.pspeed) * dt;',
  '  if (d <= s) { x = t[0]; y = t[1]; v.i = (v.i + 1) % r.length; v.wait = 0.6; } else { x += (t[0] - x) / d * s; y += (t[1] - y) / d * s; }',
  '}',
  'self.x = x - self.w / 2; self.y = y - self.h / 2;',
  '// turn toward the way it is going (or the way it will go next, while it waits)',
  'let df = want - v.f; while (df > Math.PI) df -= Math.PI * 2; while (df < -Math.PI) df += Math.PI * 2;',
  'v.f += Math.max(-5 * dt, Math.min(5 * dt, df));',
].join('\n');

/** 🥷 A stealth game: sneak past patrolling guards, grab the loot and reach the exit. */
export const stealthGenre: GenreDef = {
  id: 'stealth',
  icon: '🥷',
  name: 'Stealth',
  what: 'Sneak past 💂 guards and their vision cones, hide in 🌿 bushes, grab the 💎 and reach the 🚪 exit.',
  words: 'stealth sneak sneaking guard guards spy ninja metal gear hide vision cone thief heist infiltrate',
  gameName: 'My Stealth Game',
  goal: 'Won by reaching the 🚪 exit (after taking the 💎, if it is needed); lost when you have been caught as many times as you have lives.',
  questions: [
    { id: 'hero', ask: 'Who sneaks in?', kind: 'choice', default: '🥷', options: looks(['🥷', 'a ninja'], ['🕵️', 'a spy'], ['🦊', 'a fox'], ['🐱', 'a cat']) },
    { id: 'guards', ask: 'How many guards?', kind: 'number', default: 2, min: 1, max: 4 },
    { id: 'vision', ask: 'How far can the guards see?', kind: 'choice', default: 'normal', options: RANGES.map(([value, label]) => opt(value, label)) },
    { id: 'loot', ask: 'Must you take the 💎 before the exit opens?', kind: 'bool', default: true },
    { id: 'lives', ask: 'How many lives? (each time you are caught takes one)', kind: 'number', default: 3, min: 1, max: 9 },
    { id: 'speed', ask: 'How fast do the guards walk?', kind: 'choice', default: 'normal', options: SPEEDS.map(([value, label]) => opt(value, label)) },
  ],
  assemble: [
    own(`A building seen from above (${W} × ${H}): the guards, how far they see, and how you are doing, kept as the game’s own`, [
      set('width', W), set('height', H), set('background', '#2b2f3a'), set('showScore', false), set('lives', filledNumber('{lives}')),
      { op: 'var.set', name: 'guards', value: '{guards}' },
      { op: 'var.set', name: 'range', value: 130 },
      { op: 'var.set', name: 'pspeed', value: 70 },
      { op: 'var.set', name: 'need', value: 0 },
      { op: 'var.set', name: 'seen', value: 0 },
      { op: 'var.set', name: 'grace', value: 1 },
      { op: 'var.set', name: 'loot', value: 0 },
      { op: 'var.set', name: 'hid', value: 0 },
      { op: 'var.set', name: 'won', value: 0 },
      { op: 'var.set', name: 'note', value: '' },
      { op: 'var.set', name: 'noteT', value: 0 },
      { op: 'var.set', name: 'hud', value: '' },
    ]),
    ...RANGES.map(([value, label, px]) => own(`Guards who see ${label} pixels`, [{ op: 'var.set', name: 'range', value: px }], { step: 'vision', is: value })),
    ...SPEEDS.map(([value, , px]) => own(`Guards who walk ${value}`, [{ op: 'var.set', name: 'pspeed', value: px }], { step: 'speed', is: value })),
    own('The 💎 must be taken before the exit opens', [{ op: 'var.set', name: 'need', value: 1 }], { step: 'loot', is: true }),
    own('Bushes to hide in: stand in one and the guards can’t see you', [
      { op: 'node.ensure', name: 'Bush', look: { emoji: '🌿', w: 46, h: 46 } },
      { op: 'copy.ensure', node: { name: 'Bush' }, count: BUSHES.length, at: BUSHES.map(([x, y]) => roomAt(W, H, x, y)) },
    ]),
    own('The 💎 to take and the 🚪 to leave by', [
      { op: 'node.ensure', name: 'Loot', look: { emoji: '💎', w: 32, h: 32 } },
      { op: 'copy.ensure', node: { name: 'Loot' }, count: 1, at: [roomAt(W, H, LOOT_AT[0], LOOT_AT[1])] },
      { op: 'node.ensure', name: 'Exit', look: { emoji: '🚪', w: 44, h: 44 } },
      { op: 'copy.ensure', node: { name: 'Exit' }, count: 1, at: [roomAt(W, H, EXIT_AT[0], EXIT_AT[1])] },
    ]),
    own('Guards that patrol a fixed route, each with a vision cone', [
      { op: 'node.ensure', name: 'Guard', look: { emoji: '💂', w: 34, h: 34 } },
      { op: 'var.set', node: { name: 'Guard' }, name: 'k', value: 0 },
      { op: 'var.set', node: { name: 'Guard' }, name: 'i', value: 1 },
      { op: 'var.set', node: { name: 'Guard' }, name: 'wait', value: 0 },
      { op: 'var.set', node: { name: 'Guard' }, name: 'f', value: 0 },
      { op: 'var.set', node: { name: 'Guard' }, name: 'sees', value: 0 },
      { op: 'block.add', node: { name: 'Guard' }, event: { type: 'step' }, block: 'code', args: { code: GUARD_STEP } },
    ]),
    own('You: touch the screen and you walk toward your finger; walls stop you, bushes hide you', [
      { op: 'node.ensure', name: 'Hero', look: { emoji: '{hero}', w: 30, h: 30 } },
      { op: 'block.add', node: { name: 'Hero' }, event: { type: 'step' }, block: 'code', args: { code: HERO_STEP } },
      { op: 'copy.ensure', node: { name: 'Hero' }, count: 1, at: [roomAt(W, H, START[0], START[1])] },
    ]),
    own('The level: its walls and vision cones, the guards sent out, and the line at the top', [
      { op: 'node.ensure', name: 'Level', look: { emoji: ' ', w: 4, h: 4 } },
      { op: 'block.add', node: { name: 'Level' }, event: { type: 'create' }, block: 'code', args: { code: LEVEL_START } },
      { op: 'block.add', node: { name: 'Level' }, event: { type: 'step' }, block: 'code', args: { code: LEVEL_STEP } },
      { op: 'block.add', node: { name: 'Level' }, event: { type: 'drawUnder' }, block: 'code', args: { code: LEVEL_DRAW } },
      { op: 'block.add', node: { name: 'Level' }, event: { type: 'draw' }, block: 'code', args: { code: LEVEL_METER } },
      { op: 'block.add', node: { name: 'Level' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.hud}', where: 'pin', pin: 'tc', x: 0, y: 40, size: 20, color: '#ffffff', font: 'rounded' } },
      { op: 'block.add', node: { name: 'Level' }, event: { type: 'drawGui' }, block: 'drawTextBox', args: { text: '{game.vars.note}', where: 'pin', pin: 'tc', x: 0, y: 80, size: 28, color: '#ffe38a', font: 'rounded' } },
      { op: 'copy.ensure', node: { name: 'Level' }, count: 1, at: [roomAt(W, H, 10, 10)] },
    ]),
    own('Won at the exit; lost when you are out of lives', [
      rules({
        showGoal: false,
        win: [{ kind: 'var', name: 'won', value: 1 }],
        lose: [{ kind: 'lives' }],
        winText: '🥷 You got away with it!',
        loseText: '👀 You were caught!',
      }),
    ]),
  ],
};
