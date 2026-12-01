// behaviours/flock.ts
// ------------------------------------------------------------
// 🐟 FLOCK: it moves as a group with the others of its kind (or of the nodes you name) -- fish, birds, a swarm, a
// squad. Three rules, each as strong as you like (Craig Reynolds' boids):
//   ↔️ keeps apart: away from any nearer than "keeps this far apart"
//   ➡️ lines up:    the way the others it sees are going
//   🫂 keeps together: toward the middle of the others it sees
// and, if you like, it follows a leader (the player, or the nearest of a node): toward it, slowing as it gets near,
// so the flock gathers round it and goes where it goes. With no leader, the flock roams by itself, each one drifting a
// little its own way. It turns back from the room's edges and steers round solid tiles ahead of it (and never steps
// onto one). Its way turns at most 7° a frame and its speed eases, so it swims in curves.
//
// It does what the 🐦 Flock block does (self.flock: the 🐜 Ant Trail's guards), and more: how strong each rule is,
// how far it sees, the room's edges, the walls, a leader to gather round, and facing its way.
//
// The events it makes (all of them Custom code, each one explained):
//   ✨ When created                  it wants to move it (🧠 wander.ts's header: which of them moves it)
//   🔁 Every frame                   the three rules (and its leader, the edges, the walls): its way and speed
//   🌇 Every frame, last             it still wants to; moved by none of them now: it stops
//
// What it keeps about a copy: self.vars._flock (the way it was going when it stopped), and self.vars._ai with the
// others. It moves by its speed (hspeed, vspeed): that's what the others line up with.
// ------------------------------------------------------------
import type { BehaviourDef, Settings } from './types';
import { blank, bool, code, event, indent, lines, lit, num, q, text } from './make';
import { AI_STATE, DROVE, FACE_SETTING, HOME_AFTER_DRAG, MOVE_BY, STOPS, aboveCode, faceCode, keepOffCode, overriddenBy, say } from './wander';

const speedOf = (s: Settings) => num(s.speed, 2, 0.1, 30);
const weight = (v: Settings[string] | undefined) => num(v, 1, 0, 5);
/** (code) How far apart it keeps (blank: a little more than its size). */
const apartCode = (s: Settings) => (blank(s.apart) ? 'Math.max(self.w, self.h) * 1.3' : lit(num(s.apart, 30, 2, 2000)));
/** (code) How far it sees the others (blank: 3 times how far apart it keeps). */
const seesCode = (s: Settings) => (blank(s.sees) ? 'apart * 3' : lit(num(s.sees, 100, 10, 5000)));
/** (code) The nodes it flocks with. */
const othersCode = (s: Settings) => (text(s.others) ? q(text(s.others)) : 'self.name');
const followOf = (s: Settings) => (s.follow === 'player' || s.follow === 'node' ? s.follow : 'none');
/** (code) Its leader now (null: none). */
const leaderCode = (s: Settings) => (followOf(s) === 'player' ? 'game.controlled' : text(s.leader) ? `game.nearest(${q(text(s.leader))}, self)` : 'null');
const leaderWords = (s: Settings) => (followOf(s) === 'player' ? 'the player' : text(s.leader) ? `the nearest ${say(text(s.leader))}` : '');
/** (code) Its own state, made if it isn't there yet: `fl`. */
const FL_STATE = 'const fl = self.vars._flock || (self.vars._flock = { drove: false });';

const createCode = lines(
  '// 🐟 Flock: it wants to move it, from the start (only 🎯 Follow & attack and 🧭 Pathfinding come before it)',
  '{',
  indent(AI_STATE),
  '  ai.want.flock = true;',
  '  self.vars._flock = { drove: false };',
  '}',
);

function stepCode(s: Settings): string {
  const speed = lit(speedOf(s)), sep = weight(s.apartK), align = weight(s.alignK), together = weight(s.togetherK);
  const lead = followOf(s) !== 'none';
  return lines(
    `// 🐟 Flock with ${say(text(s.others)) || 'the others of its kind'}: keeps apart, lines up, keeps together${lead && leaderWords(s) ? `, follows ${leaderWords(s)}` : ''}`,
    '{',
    indent(AI_STATE),
    indent(FL_STATE),
    `  if (ai.want.flock && !(${aboveCode('flock')}) && !self.dragging && !self.onGrid && !self.isControlled) {`,
    '    fl.drove = true;',
    `    ${DROVE}`,
    indent(keepOffCode({ solid: bool(s.solid), room: bool(s.inside) }), '    '),
    indent(MOVE_BY, '    '),
    indent(faceCode(s.face), '    '),
    '    const f = game.dt * 60;',
    `    const apart = ${apartCode(s)}, sees = ${seesCode(s)};`,
    '    // the others it sees: away from any too near (the nearer, the harder: none at `apart`, as hard as the other rules',
    '    // at half of it, more nearer still), the way they go, and where their middle is -- and a nudge off any it\'s on',
    '    let sx = 0, sy = 0, ax = 0, ay = 0, mx = 0, my = 0, n = 0, ox = 0, oy = 0;',
    `    for (const o of game.all(${othersCode(s)})) {`,
    '      if (o === self) continue;',
    '      const dx = o.cx - self.cx, dy = o.cy - self.cy, d = Math.hypot(dx, dy);',
    '      if (d > sees) continue;',
    '      n++;',
    '      ax += o.hspeed; ay += o.vspeed;',
    '      mx += o.cx; my += o.cy;',
    '      if (d < apart) {',
    '        const push = Math.min(4, apart / Math.max(d, 0.01) - 1);',
    '        if (d > 0.01) { sx -= dx / d * push; sy -= dy / d * push; }',
    '        else sx += self.id % 2 ? 2 : -2; // (right on each other: apart sideways)',
    '      }',
    '      const on = (Math.max(self.w, self.h) + Math.max(o.w, o.h)) * 0.4;',
    '      if (d < on && d > 0.01) { ox -= dx / d * (on - d); oy -= dy / d * (on - d); }',
    '    }',
    `    // what it wants: a way to go (wx, wy) and a speed`,
    `    let wx = 0, wy = 0, want = ${speed};`,
    '    if (n) {',
    sep > 0 && `      // ↔️ keeps apart (×${lit(sep)})`,
    sep > 0 && `      wx += sx * ${lit(2.2 * sep)}; wy += sy * ${lit(2.2 * sep)};`,
    align > 0 && `      // ➡️ lines up: the way the others go (×${lit(align)})`,
    align > 0 && '      const al = Math.hypot(ax, ay);',
    align > 0 && `      if (al > 0.01) { wx += ax / al * ${lit(0.6 * align)}; wy += ay / al * ${lit(0.6 * align)}; }`,
    together > 0 && `      // 🫂 keeps together: toward the middle of the others (×${lit(together)}; gently once it's in among them)`,
    together > 0 && '      const cx = mx / n - self.cx, cy = my / n - self.cy, cl = Math.hypot(cx, cy);',
    together > 0 && `      if (cl > 0.01) { const k = ${lit(0.4 * together)} * Math.min(1, cl / apart); wx += cx / cl * k; wy += cy / cl * k; }`,
    '    }',
    '    // a little drift of its own (each one its own smooth random)',
    '    wx += self.noise(-0.3, 0.3, 0.4, 11);',
    '    wy += self.noise(-0.3, 0.3, 0.4, 12);',
    lead && indent(lines(
      followOf(s) === 'node' && !text(s.leader) ? '// 👑 its leader: (none picked)' : `// 👑 its leader, ${leaderWords(s)}: far off, it heads for it at full speed; near it, it goes its leader's way at`,
      '// its leader\'s pace, so the flock keeps up round it -- and it keeps off it (never in its way, never on it)',
      `const lead = ${leaderCode(s)};`,
      'if (lead && lead !== self) {',
      '  const lx = lead.cx - self.cx, ly = lead.cy - self.cy, ld = Math.hypot(lx, ly);',
      '  // (its leader\'s pace: how far it went since the last frame)',
      '  const same = fl.lead === lead.id, lvx = same ? (lead.cx - fl.lx) / (fl.lf || f) : 0, lvy = same ? (lead.cy - fl.ly) / (fl.lf || f) : 0;',
      '  fl.lead = lead.id; fl.lx = lead.cx; fl.ly = lead.cy; fl.lf = f;',
      '  const lv = Math.min(30, Math.hypot(lvx, lvy));',
      '  // (it keeps `room` off it -- their sizes -- and gathers within `apart` beyond that)',
      '  const room = Math.max(apart, (Math.max(self.w, self.h) + Math.max(lead.w, lead.h)) * 0.75), near = room + apart;',
      '  const pull = Math.max(0, Math.min(1, (ld - near) / near));',
      '  if (ld > 0.01) {',
      '    wx += lx / ld * 2 * pull; wy += ly / ld * 2 * pull;',
      '    if (ld < room) { const k = 2 * Math.min(4, room / ld - 1); wx -= lx / ld * k; wy -= ly / ld * k; }',
      '    if (ld < room * 0.9) { ox -= lx / ld * (room * 0.9 - ld); oy -= ly / ld * (room * 0.9 - ld); }',
      '  }',
      '  if (lv > 0.05) { wx += lvx / lv * 2 * (1 - pull); wy += lvy / lv * 2 * (1 - pull); }',
      `  want = Math.max(${lit(speedOf(s) * 0.15)}, Math.min(${speed}, lv + (${speed} - lv) * pull));`,
      '}',
    ), '    '),
    bool(s.inside) && indent(lines(
      '// 🧱 back from the room\'s edges',
      'const edge = Math.max(30, apart * 2);',
      'if (self.cx < edge) wx += 2 * (edge - self.cx) / edge;',
      'if (self.cx > game.width - edge) wx -= 2 * (self.cx - game.width + edge) / edge;',
      'if (self.cy < edge) wy += 2 * (edge - self.cy) / edge;',
      'if (self.cy > game.height - edge) wy -= 2 * (self.cy - game.height + edge) / edge;',
    ), '    '),
    bool(s.solid) && indent(lines(
      '// 🧱 round solid tiles: it looks ahead (and to each side) the way it\'s going; a wall ahead, it turns to the',
      '// clear side (both clear: the side it wants anyway), or back',
      'const v = Math.hypot(self.hspeed, self.vspeed);',
      'if (v > 0.05 && game.roomTiles) {',
      '  const ux = self.hspeed / v, uy = self.vspeed / v, look = Math.max(self.w, self.h) * 0.75 + v * 10;',
      '  const ahead = (a) => blocked(self.x + (ux * Math.cos(a) - uy * Math.sin(a)) * look, self.y + (ux * Math.sin(a) + uy * Math.cos(a)) * look);',
      '  if (ahead(0)) {',
      '    const right = !ahead(0.8), left = !ahead(-0.8);',
      '    const side = right && left ? (wx * -uy + wy * ux >= 0 ? 1 : -1) : right ? 1 : left ? -1 : 0;',
      '    if (side) { wx += -uy * side * 3; wy += ux * side * 3; } else { wx -= ux * 3; wy -= uy * 3; }',
      '  }',
      '}',
    ), '    '),
    '    // its way turns toward what it wants (at most 7° a frame), its speed eases to what it wants -- the same at any',
    '    // frame rate',
    '    const now = Math.hypot(self.hspeed, self.vspeed);',
    '    let dir = now > 0.01 ? game.pointDirection(0, 0, self.hspeed, self.vspeed) : (fl.dir ?? game.pointDirection(0, 0, wx, wy));',
    '    if (Math.hypot(wx, wy) > 0.05) {',
    '      const turn = ((game.pointDirection(0, 0, wx, wy) - dir) % 360 + 540) % 360 - 180;',
    '      dir += now > 0.01 ? Math.max(-7 * f, Math.min(7 * f, turn)) : turn;',
    '    }',
    '    fl.dir = dir;',
    '    const sp = (now + (want - now) * (1 - Math.pow(0.92, f))) * f;',
    '    // (and off any it\'s on, at most a pixel a frame)',
    '    const ol = Math.hypot(ox, oy), om = ol > 0.01 ? Math.min(ol, f) / ol : 0;',
    '    const went = moveBy(Math.cos(dir * Math.PI / 180) * sp + ox * om, -Math.sin(dir * Math.PI / 180) * sp + oy * om);',
    '    if (went > 0.01) face(game.pointDirection(0, 0, self.hspeed, self.vspeed));',
    '  } else fl.drove = false;',
    '}',
  );
}

const stepEndCode = lines(
  '// 🐟 Flock: at the end of the frame',
  '{',
  indent(AI_STATE),
  indent(HOME_AFTER_DRAG),
  '  // a flock always wants to move it',
  '  ai.want.flock = true;',
  indent(STOPS),
  '}',
);

export const flock: BehaviourDef = {
  id: 'flock',
  icon: '🐟',
  name: 'Flock',
  group: '🧠 Thinking (AI)',
  what: 'It moves as a group with the others of its kind: keeps apart, lines up, keeps together — and can follow a leader.',
  words: 'flock flocking boids school shoal swarm herd group crowd birds fish bees bats squad formation follow leader together separation alignment cohesion ai',
  help: [
    'It moves as a group with the others of its kind (or of the nodes you name): ↔️ it keeps apart from any too near, ➡️ lines up with the way the others it sees are going, and 🫂 keeps together, toward their middle. Make each rule stronger or weaker (0 switches it off).',
    'It sees the others within a distance (blank: 3 times how far apart it keeps; and that, blank, a little more than its size).',
    'With a leader — the player, or the nearest of a node — it heads for it, slowing as it gets near, so the flock gathers round it and goes where it goes. With none, the flock roams by itself, each one drifting a little its own way.',
    'It turns back from the room’s edges and steers round solid tiles ahead of it (and never steps onto one). Its way turns at most 7° a frame and its speed eases, so it swims in curves.',
    'It’s the 🐦 Flock block (the 🐜 Ant Trail’s guards) with more to set. 🎯 Follow & attack and 🧭 Pathfinding come before it (a shoal of piranhas that spots something chases it, then flocks again); 🚶 Wander waits while it’s on. It stops while it’s dragged (✋ Draggable) and while the player controls it (🎮).',
  ],
  settings: [
    { key: 'others', label: 'Flocks with', kind: 'object', default: '', blank: 'its own kind' },
    { key: 'speed', label: 'Speed (px a frame)', kind: 'number', default: 2, min: 0.1, max: 30 },
    { key: 'apart', label: 'Keeps this far apart (px)', kind: 'number', default: '', blank: 'a little more than its size', min: 2, max: 2000, hint: 'Middle to middle.' },
    { key: 'sees', label: 'Sees the others within (px)', kind: 'number', default: '', blank: '3 times as far as it keeps apart', min: 10, max: 5000 },
    { key: 'apartK', label: '↔️ Keeps apart (0–5)', kind: 'number', default: 1, min: 0, max: 5, hint: '0: not at all · 1: as it should · 3: a lot.' },
    { key: 'alignK', label: '➡️ Lines up with them (0–5)', kind: 'number', default: 1, min: 0, max: 5 },
    { key: 'togetherK', label: '🫂 Keeps together (0–5)', kind: 'number', default: 1, min: 0, max: 5 },
    { key: 'follow', label: 'Follows', kind: 'choice', default: 'none', options: [['none', '🚫 no one: the flock roams by itself'], ['player', '🎮 the player (the one you control)'], ['node', '👑 a leader: the nearest of a node']] },
    { key: 'leader', label: 'Leader', kind: 'object', default: '', blank: 'pick one', shown: (s) => followOf(s) === 'node' },
    { key: 'inside', label: 'Stays in the room', kind: 'bool', default: true },
    { key: 'solid', label: 'Steers round solid tiles', kind: 'bool', default: true },
    FACE_SETTING,
  ],
  summary: (s) => [
    `with ${text(s.others) || 'its own kind'}`,
    `speed ${lit(speedOf(s))}`,
    followOf(s) !== 'none' && leaderWords(s) ? `follows ${leaderWords(s)}` : '',
  ].filter(Boolean).join(' · '),
  warn: (s, obj) =>
    followOf(s) === 'node' && !text(s.leader) ? '👑 Pick its leader (or it follows no one).'
      : weight(s.apartK) === 0 && weight(s.alignK) === 0 && weight(s.togetherK) === 0 ? 'All three rules are at 0: each one just drifts about on its own.'
        : obj.grid ? '🔲 It’s a board: flocking moves the whole board, pieces and all.'
          : overriddenBy('flock', obj),
  events: (s) => [
    event('create', [code(createCode)]),
    event('step', [code(stepCode(s))]),
    event('stepEnd', [code(stepEndCode)]),
  ],
};
